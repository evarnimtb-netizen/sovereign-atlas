import { geoOrthographic, type GeoProjection } from 'd3-geo';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

export const MAX_PITCH_DEG = 89.2;
export const DEFAULT_EUROPE_LON = 12;
export const DEFAULT_EUROPE_LAT = 49;
export const DEFAULT_GLOBE_LON = 14;
export const DEFAULT_GLOBE_LAT = 34;

/** Zoom ratio below which the camera holds a pure vertical orbital view (0° tilt). */
export const TILT_START_ZOOM = 2.2;
/** Zoom ratio at which the automatic progressive diorama tilt reaches `AUTO_TILT_MAX_RAD`. */
export const TILT_END_ZOOM = 135;
/** Maximum automatic diorama tilt at ultra-close street-level zoom (~43.5°). */
export const AUTO_TILT_MAX_RAD = 0.76;
/** Hard ceiling for combined automatic + user right-drag diorama tilt (~51.6°). */
export const MAX_TILT_RAD = 0.9;

const INV_LOG_TILT_SPAN = 1 / Math.log(TILT_END_ZOOM / TILT_START_ZOOM);

// Critically-damped spring angular frequencies (rad/s) for AAA TW:WH3 / Vic3 feel
const ZOOM_SPRING_OMEGA = 14.5;
const TILT_SPRING_OMEGA = 13.5;
const ORIENT_RESET_OMEGA = 11.5;

// Convergence & settling thresholds (matched 1:1 between `update()` and `isAnimating()`)
const SCALE_SETTLE_REL = 1e-5;
const LOG_SCALE_VEL_SETTLE = 1e-4;
const TILT_SETTLE_RAD = 1e-4;
const TILT_VEL_SETTLE = 1e-3;
const YAW_RESET_SETTLE_RAD = 1e-3;
const ORBIT_VEL_SETTLE = 0.0012;
const PAN_STOP_PX_PER_SEC = 2.5;
const PAN_STOP_MAX_DEG_PER_SEC = 0.15;

// Orthographic/tilted cutoff aligned with WebGLGlobe's `uTiltRad <= 0.0005`
const TILT_ZERO_SNAP = 0.0005;

export interface CameraFlight {
  startLon: number;
  startLat: number;
  startScale: number;
  targetLon: number;
  targetLat: number;
  targetScale: number;
  elapsed: number;
  duration: number;
}

export interface CameraStateSnapshot {
  lon: number;
  lat: number;
  scale: number;
  zoomRatio: number;
  center3d: [number, number, number];
  cosCone: number;
  tiltRad: number;
  yawRad: number;
  perspFocalPx: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function wrapLon(lon: number): number {
  let wrapped = (((lon + 180) % 360) + 360) % 360 - 180;
  if (wrapped === -180) wrapped = 180;
  return wrapped;
}

function wrapRad(rad: number): number {
  let w = (((rad + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI - Math.PI;
  if (w === -Math.PI) w = Math.PI;
  return w;
}

function shortestLonDelta(from: number, to: number): number {
  return wrapLon(to - from);
}

/**
 * C2-smooth departure/arrival deceleration curve for cinematic strategy `flyTo` glides:
 * brisk immediate response with silky zero-jerk settling.
 */
function easeOutCinematic(t: number): number {
  const inv = 1 - t;
  const inv2 = inv * inv;
  return 1 - inv2 * inv * Math.sqrt(inv);
}

/**
 * Progressive C1-smooth diorama tilt curve in logarithmic zoom space:
 * - Orbital space view (`zr <= 2.2`): `0°` vertical globe
 * - Europe overview (`zr ≈ 3.2`): `~2.3°` crisp strategic framing
 * - National / campaign table (`zr ≈ 6..12`): `~10°..21°` gentle angled war table
 * - City / street-level diorama (`zr ≈ 24..68..135`): `~31°..41.3°..43.5°` sweeping vista
 */
export function computeAutoTiltRad(zoomRatio: number): number {
  if (!Number.isFinite(zoomRatio) || zoomRatio <= TILT_START_ZOOM) return 0;
  const u = clamp(Math.log(zoomRatio / TILT_START_ZOOM) * INV_LOG_TILT_SPAN, 0, 1);
  const s = Math.pow(u, 0.82);
  return AUTO_TILT_MAX_RAD * s * s * (3 - 2 * s);
}

/**
 * AAA Grand Strategy 3D Globe & Diorama Camera (TW:WH3 / Victoria 3 feel):
 * - Exact closed-form critically-damped log-scale zoom, tilt, and orientation springs (zero overshoot)
 * - Progressive log-space diorama tilt curve (0° orbital -> ~43.5° street diorama) respecting user pitch overrides
 * - Multi-iteration exact cursor-anchored zoom (0.00 px drift from orbital to 68x+ street-level zoom)
 * - Zoom-invariant screen-space pan inertia (zero abrupt halt or micro-jitter at 68x zoom)
 * - Zero-allocation per-frame `update()` / `step()` / `getCenter3d()` hot path
 */
export class GlobeCamera {
  private readonly _projection: GeoProjection;
  private projectionDirty = true;

  private width = 1280;
  private height = 720;

  private lon = DEFAULT_EUROPE_LON;
  private lat = DEFAULT_EUROPE_LAT;
  private scale = 900;
  private targetScale = 900;
  private logScaleVel = 0;

  private minScale = 260;
  private maxScale = 6400;
  private globeScale = 300;
  private europeScale = 1050;

  // Zero-allocation cursor-anchor zoom state
  private hasZoomAnchor = false;
  private zoomAnchorScreenX = 0;
  private zoomAnchorScreenY = 0;
  private zoomAnchorLon = 0;
  private zoomAnchorLat = 0;

  // Inertia velocity (degrees per second for pan; rad/s for orbit)
  private velLon = 0;
  private velLat = 0;
  private isDragging = false;
  private lastAngularSpeed = 0;

  // Free user orbit state (compass yaw + pitch offset)
  private yawRad = 0;
  private userPitchOffset = 0;
  private velYaw = 0;
  private velPitch = 0;
  private isOrbiting = false;
  private resetOrbitActive = false;

  // Active flight animation
  private flight: CameraFlight | null = null;

  // Pre-allocated zero-GC scratch & cached return containers
  private readonly centerVec: [number, number, number] = [0, 0, 1];
  private readonly camR: [number, number, number] = [0, 1, 0];
  private readonly camU: [number, number, number] = [0, 0, 1];
  private readonly lonLatCache: [number, number] = [DEFAULT_EUROPE_LON, DEFAULT_EUROPE_LAT];
  private readonly viewportCache: { width: number; height: number } = { width: 1280, height: 720 };
  private readonly basisCache: {
    camR: [number, number, number];
    camU: [number, number, number];
    camF: [number, number, number];
  };
  private readonly rotateTuple: [number, number, number] = [0, 0, 0];
  private readonly translateTuple: [number, number] = [640, 360];
  private readonly invertScratch: [number, number] = [0, 0];

  private cosConeValue = -0.25;

  // Smoothly interpolated diorama tilt (tracks `targetTiltRad = clamp(autoTilt + userPitchOffset, 0, MAX_TILT_RAD)`)
  private tiltRad = 0;
  private targetTiltRad = 0;
  private tiltVel = 0;
  private perspFocalPx = 2752;

  // Dirty flag cleared by renderer after drawing
  private dirty = true;

  constructor(width = 1280, height = 720) {
    this._projection = geoOrthographic().clipAngle(90).precision(0.35);
    this.basisCache = {
      camR: this.camR,
      camU: this.camU,
      camF: this.centerVec,
    };
    this.setViewport(width, height, true);
  }

  /** Lazily synced d3-geo orthographic projection (zero per-frame closure allocations unless read). */
  get projection(): GeoProjection {
    if (this.projectionDirty) {
      this.translateTuple[0] = this.width * 0.5;
      this.translateTuple[1] = this.height * 0.5;
      this.rotateTuple[0] = -this.lon;
      this.rotateTuple[1] = -this.lat;
      this.rotateTuple[2] = -this.yawRad * RAD2DEG;
      this._projection
        .translate(this.translateTuple)
        .scale(this.scale)
        .rotate(this.rotateTuple);
      this.projectionDirty = false;
    }
    return this._projection;
  }

  /** Updates viewport dimensions and recomputes scale bounds. */
  setViewport(width: number, height: number, resetToEurope = false): void {
    const safeW = Number.isFinite(width) ? Math.max(100, width) : 1280;
    const safeH = Number.isFinite(height) ? Math.max(100, height) : 720;
    const prevGlobe = this.globeScale || 1;

    this.width = safeW;
    this.height = safeH;
    this.viewportCache.width = safeW;
    this.viewportCache.height = safeH;
    const minDim = Math.min(safeW, safeH);

    // Whole globe leaves subtle breathing margin for atmospheric limb halo
    this.globeScale = minDim * 0.43;
    // Frame Europe comfortably from Lisbon to Moscow & Sicily to Stockholm
    this.europeScale = clamp(minDim * 1.38, this.globeScale * 2.1, minDim * 1.68);
    this.minScale = this.globeScale * 0.88;
    // Allow deep miniature diorama inspection of realistic-scale 3D cities, bridges & spinning windmills
    this.maxScale = this.globeScale * TILT_END_ZOOM;

    if (resetToEurope) {
      this.lon = DEFAULT_EUROPE_LON;
      this.lat = DEFAULT_EUROPE_LAT;
      this.scale = this.europeScale;
      this.targetScale = this.europeScale;
      this.logScaleVel = 0;
      this.velLon = 0;
      this.velLat = 0;
      this.yawRad = 0;
      this.userPitchOffset = 0;
      this.velYaw = 0;
      this.velPitch = 0;
      this.resetOrbitActive = false;
      this.hasZoomAnchor = false;
      this.flight = null;
      this.targetTiltRad = this.computeTargetTilt();
      this.tiltRad = this.targetTiltRad < TILT_ZERO_SNAP ? 0 : this.targetTiltRad;
      this.tiltVel = 0;
    } else {
      const ratio = this.scale / prevGlobe;
      const targetRatio = this.targetScale / prevGlobe;
      this.scale = clamp(this.globeScale * ratio, this.minScale, this.maxScale);
      this.targetScale = clamp(this.globeScale * targetRatio, this.minScale, this.maxScale);
      this.targetTiltRad = this.computeTargetTilt();
      this.tiltRad = clamp(this.tiltRad, 0, MAX_TILT_RAD);
    }

    this.syncProjection();
    this.dirty = true;
  }

  getViewport(): { width: number; height: number } {
    return this.viewportCache;
  }

  getLonLat(): [number, number] {
    this.lonLatCache[0] = this.lon;
    this.lonLatCache[1] = this.lat;
    return this.lonLatCache;
  }

  getScale(): number {
    return this.scale;
  }

  getMinScale(): number {
    return this.minScale;
  }

  getMaxScale(): number {
    return this.maxScale;
  }

  getTargetScale(): number {
    return this.targetScale;
  }

  getGlobeScale(): number {
    return this.globeScale;
  }

  getEuropeScale(): number {
    return this.europeScale;
  }

  /** Relative zoom factor: 1.0 = whole globe, ~3.2 = Europe view, >10 = tight regional zoom. */
  getZoomRatio(): number {
    return this.scale / Math.max(1, this.globeScale);
  }

  /** Effective diorama tilt in radians (smoothly interpolated 0..MAX_TILT_RAD). */
  getTiltRad(): number {
    return this.tiltRad;
  }

  /** Target diorama tilt in radians (`clamp(autoTilt + userPitchOffset, 0, MAX_TILT_RAD)`). */
  getTargetTiltRad(): number {
    return this.targetTiltRad;
  }

  /** Active user right-drag pitch offset in radians. */
  getUserPitchOffset(): number {
    return this.userPitchOffset;
  }

  /** Compass yaw rotation in radians around the view center (`0` = North-up, wrapped to `(-PI, PI]`). */
  getYawRad(): number {
    return this.yawRad;
  }

  /** Perspective focal length in CSS pixels for the tilted diorama projection. */
  getPerspFocalPx(): number {
    return this.perspFocalPx;
  }

  getCenter3d(): [number, number, number] {
    return this.centerVec;
  }

  /** Cached local orthonormal basis (Screen-Right, Screen-Up, Forward/Outward) at camera center. */
  getCameraBasis(): {
    camR: [number, number, number];
    camU: [number, number, number];
    camF: [number, number, number];
  } {
    return this.basisCache;
  }

  /** Cosine threshold for 3D dot-product cone culling (includes safety margin for wide states). */
  getCosCone(): number {
    return this.cosConeValue;
  }

  /** Radius in CSS pixels of the projected globe sphere disk. */
  getSphereRadiusPx(): number {
    return this.scale;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  markClean(): void {
    this.dirty = false;
  }

  markDirty(): void {
    this.dirty = true;
  }

  /** True while dragging, orbiting, zooming, gliding, tilting, or settling inertia. */
  isAnimating(): boolean {
    return (
      this.isDragging ||
      this.isOrbiting ||
      this.flight !== null ||
      this.resetOrbitActive ||
      Math.abs(this.targetScale - this.scale) / Math.max(1, this.scale) > SCALE_SETTLE_REL ||
      Math.abs(this.logScaleVel) > LOG_SCALE_VEL_SETTLE ||
      Math.abs(this.targetTiltRad - this.tiltRad) > TILT_SETTLE_RAD ||
      Math.abs(this.tiltVel) > TILT_VEL_SETTLE ||
      this.hasPanMomentum() ||
      Math.abs(this.velYaw) > ORBIT_VEL_SETTLE ||
      Math.abs(this.velPitch) > ORBIT_VEL_SETTLE
    );
  }

  /** True while panning/spinning quickly enough that simplified LOD gives smoother motion. */
  isFastSpinning(): boolean {
    if (this.flight !== null) return true;
    if (this.lastAngularSpeed > 26) return true;
    const speed = Math.hypot(this.velLon, this.velLat);
    return speed > 22;
  }

  snapshot(): CameraStateSnapshot {
    return {
      lon: this.lon,
      lat: this.lat,
      scale: this.scale,
      zoomRatio: this.getZoomRatio(),
      center3d: [this.centerVec[0], this.centerVec[1], this.centerVec[2]],
      cosCone: this.cosConeValue,
      tiltRad: this.tiltRad,
      yawRad: this.yawRad,
      perspFocalPx: this.perspFocalPx,
    };
  }

  /**
   * Projects a unit-sphere 3D point `(x, y, z)` (optionally radially boosted by `radialBoost`)
   * using the exact tilted & yawed diorama formula mirrored in WebGL2 shaders.
   * Pass optional `out` tuple for zero-allocation calls.
   */
  project3d(
    x: number,
    y: number,
    z: number,
    radialBoost = 0,
    out?: [number, number],
  ): [number, number] | null {
    const r = 1.0 + radialBoost;
    const px = x * r;
    const py = y * r;
    const pz = z * r;

    const camF = this.centerVec;
    const dotF = px * camF[0] + py * camF[1] + pz * camF[2];
    if (dotF < 0.02) return null;

    const camR = this.camR;
    const camU = this.camU;
    const relX = px * camR[0] + py * camR[1] + pz * camR[2];
    const relY = px * camU[0] + py * camU[1] + pz * camU[2];
    const relZ = dotF - 1.0;

    const tilt = this.tiltRad;
    let sx: number;
    let sy: number;
    if (tilt <= TILT_ZERO_SNAP) {
      sx = this.width * 0.5 + relX * this.scale;
      sy = this.height * 0.5 - relY * this.scale;
    } else {
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const tx = relX;
      const ty = relY * ct + relZ * st;
      const tz = -relY * st + relZ * ct;
      const oz = tz * this.scale;
      const persp = 1.0 / clamp(1.0 - oz / this.perspFocalPx, 0.42, 2.35);
      sx = this.width * 0.5 + tx * this.scale * persp;
      sy = this.height * 0.5 - ty * this.scale * persp;
    }

    if (out) {
      out[0] = sx;
      out[1] = sy;
      return out;
    }
    return [sx, sy];
  }

  /** Convenience wrapper projecting geographic `(lon, lat)` degrees via `project3d`. */
  projectLonLat(
    lon: number,
    lat: number,
    radialBoost = 0,
    out?: [number, number],
  ): [number, number] | null {
    const latR = lat * DEG2RAD;
    const lonR = lon * DEG2RAD;
    const cosLat = Math.cos(latR);
    return this.project3d(
      cosLat * Math.cos(lonR),
      cosLat * Math.sin(lonR),
      Math.sin(latR),
      radialBoost,
      out,
    );
  }

  beginDrag(): void {
    this.isDragging = true;
    this.flight = null;
    this.hasZoomAnchor = false;
    this.velLon = 0;
    this.velLat = 0;
    this.lastAngularSpeed = 0;
  }

  /**
   * Pans camera by pointer delta (CSS pixels), respecting both tilt and compass yaw
   * so dragging ground left/right/up/down always feels 1:1 with the cursor at ANY angle.
   */
  dragBy(dx: number, dy: number, dtSeconds: number): void {
    if (!this.isDragging || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const invScale = 1 / Math.max(1, this.scale);
    const cosLat = Math.max(0.08, Math.cos(this.lat * DEG2RAD));
    const tiltComp = Math.max(0.45, Math.cos(this.tiltRad));

    // Screen-plane displacements along rotated (camR, camU)
    const stepR = -(dx * invScale);
    const stepU = (dy * invScale) / tiltComp;

    // Rotate screen-plane step back into geographic (East, North)
    const cy = Math.cos(this.yawRad);
    const sy = Math.sin(this.yawRad);
    const stepEast = stepR * cy - stepU * sy;
    const stepNorth = stepR * sy + stepU * cy;

    const dLon = (stepEast * RAD2DEG) / cosLat;
    const dLat = stepNorth * RAD2DEG;

    this.lon = wrapLon(this.lon + dLon);
    this.lat = clamp(this.lat + dLat, -MAX_PITCH_DEG, MAX_PITCH_DEG);

    const safeDt = Number.isFinite(dtSeconds) ? clamp(dtSeconds, 0.004, 0.08) : 0.016;
    const instVelLon = dLon / safeDt;
    const instVelLat = dLat / safeDt;

    // Frame-rate independent exponential smoothing (consistent flick feel on 60Hz/120Hz/240Hz)
    const blend = 1 - Math.exp(-safeDt / 0.026);
    const maxDegPerSec = Math.min(260, 2600 / Math.max(1e-3, this.scale * DEG2RAD));
    this.velLon = clamp(
      this.velLon + (instVelLon - this.velLon) * blend,
      -maxDegPerSec / cosLat,
      maxDegPerSec / cosLat,
    );
    this.velLat = clamp(
      this.velLat + (instVelLat - this.velLat) * blend,
      -Math.min(180, maxDegPerSec),
      Math.min(180, maxDegPerSec),
    );
    this.lastAngularSpeed = Math.hypot(dLon, dLat) / safeDt;

    this.syncProjection();
    this.dirty = true;
  }

  endDrag(): void {
    this.isDragging = false;
    this.lastAngularSpeed *= 0.6;
  }

  /** Begins free user compass yaw & diorama pitch orbiting. */
  beginOrbit(): void {
    this.isOrbiting = true;
    this.flight = null;
    this.resetOrbitActive = false;
    this.hasZoomAnchor = false;
    this.velYaw = 0;
    this.velPitch = 0;
    this.tiltVel = 0;
  }

  /** Orbits compass yaw (`dx`) and freely adjusts diorama pitch (`dy`) with smooth inertia. */
  orbitBy(dx: number, dy: number, dtSeconds: number): void {
    if (!this.isOrbiting || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const dYaw = dx * 0.0052;
    const dPitch = -dy * 0.004;

    this.yawRad = wrapRad(this.yawRad + dYaw);

    // Clamp userPitchOffset directly against active auto-tilt headroom so there is zero dead-zone
    const baseTilt = computeAutoTiltRad(this.getZoomRatio());
    const minOffset = -baseTilt;
    const maxOffset = MAX_TILT_RAD - baseTilt;
    const prevOffset = this.userPitchOffset;
    this.userPitchOffset = clamp(this.userPitchOffset + dPitch, minOffset, maxOffset);
    const appliedPitch = this.userPitchOffset - prevOffset;

    this.targetTiltRad = clamp(baseTilt + this.userPitchOffset, 0, MAX_TILT_RAD);
    this.tiltRad = this.targetTiltRad < TILT_ZERO_SNAP ? 0 : this.targetTiltRad;
    this.tiltVel = 0;

    const safeDt = Number.isFinite(dtSeconds) ? clamp(dtSeconds, 0.004, 0.08) : 0.016;
    const blend = 1 - Math.exp(-safeDt / 0.026);
    this.velYaw = clamp(this.velYaw + (dYaw / safeDt - this.velYaw) * blend, -5.5, 5.5);
    this.velPitch = clamp(
      this.velPitch + (appliedPitch / safeDt - this.velPitch) * blend,
      -3.5,
      3.5,
    );

    this.syncProjection();
    this.dirty = true;
  }

  /** Releases user orbit and smoothly glides back to the default North-up diorama angle. */
  endOrbit(springBack = true): void {
    this.isOrbiting = false;
    if (springBack) {
      this.velYaw = 0;
      this.velPitch = 0;
      if (Math.abs(this.yawRad) > YAW_RESET_SETTLE_RAD || Math.abs(this.userPitchOffset) > TILT_SETTLE_RAD) {
        this.resetOrbitActive = true;
        this.dirty = true;
      }
    }
  }

  /** Resets compass yaw and user pitch offset back to natural North-up view. */
  resetOrientation(instant = false): void {
    this.isOrbiting = false;
    this.velYaw = 0;
    this.velPitch = 0;
    if (instant) {
      this.yawRad = 0;
      this.userPitchOffset = 0;
      this.resetOrbitActive = false;
      this.targetTiltRad = this.computeTargetTilt();
      this.tiltRad = this.targetTiltRad < TILT_ZERO_SNAP ? 0 : this.targetTiltRad;
      this.tiltVel = 0;
      this.syncProjection();
    } else {
      this.resetOrbitActive = true;
    }
    this.dirty = true;
  }

  /**
   * Silky critically-damped cursor-centered wheel zoom:
   * updates `targetScale` and locks the exact geographic coordinate beneath the cursor
   * so `update(dt)` glides seamlessly at 60+ FPS with zero drift from orbital to 68x+ zoom.
   */
  zoomAt(clientX: number, clientY: number, deltaY: number): void {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY) || !Number.isFinite(deltaY)) {
      return;
    }
    this.flight = null;
    const factor = Math.exp(-clamp(deltaY, -240, 240) * 0.00145);
    const nextTarget = clamp(this.targetScale * factor, this.minScale, this.maxScale);

    if (
      Math.abs(nextTarget - this.targetScale) < 1e-4 &&
      Math.abs(nextTarget - this.scale) < 1e-4
    ) {
      return;
    }

    // Attenuate opposing log-scale velocity on rapid scroll reversal for razor-sharp zero-overshoot response
    const logDir = nextTarget - this.scale;
    if (logDir * this.logScaleVel < 0) {
      this.logScaleVel = 0;
    }

    // Preserve exact original geographic anchor while cursor stays stationary across rapid wheel ticks
    const cursorMoved =
      !this.hasZoomAnchor ||
      Math.hypot(clientX - this.zoomAnchorScreenX, clientY - this.zoomAnchorScreenY) > 1.5;

    if (cursorMoved) {
      if (this.safeInvertInto(clientX, clientY, this.invertScratch)) {
        this.hasZoomAnchor = true;
        this.zoomAnchorScreenX = clientX;
        this.zoomAnchorScreenY = clientY;
        this.zoomAnchorLon = this.invertScratch[0];
        this.zoomAnchorLat = this.invertScratch[1];
      } else {
        this.hasZoomAnchor = false;
      }
    }

    this.targetScale = nextTarget;
    this.velLon *= 0.85;
    this.velLat *= 0.85;
    this.dirty = true;
  }

  /** Instant snap without animation. */
  setPose(lon: number, lat: number, scale?: number): void {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
    this.flight = null;
    this.hasZoomAnchor = false;
    this.velLon = 0;
    this.velLat = 0;
    this.logScaleVel = 0;
    this.lastAngularSpeed = 0;
    this.lon = wrapLon(lon);
    this.lat = clamp(lat, -MAX_PITCH_DEG, MAX_PITCH_DEG);
    if (scale !== undefined && Number.isFinite(scale)) {
      const clamped = clamp(scale, this.minScale, this.maxScale);
      this.scale = clamped;
      this.targetScale = clamped;
    }
    this.targetTiltRad = this.computeTargetTilt();
    this.tiltRad = this.targetTiltRad < TILT_ZERO_SNAP ? 0 : this.targetTiltRad;
    this.tiltVel = 0;
    this.syncProjection();
    this.dirty = true;
  }

  /** Smoothly flies camera to a geographic target over `durationMs`. */
  flyTo(lon: number, lat: number, scale?: number, durationMs = 680): void {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
    this.velLon = 0;
    this.velLat = 0;
    this.logScaleVel = 0;
    this.isDragging = false;
    this.hasZoomAnchor = false;
    const targetScale =
      scale !== undefined && Number.isFinite(scale)
        ? clamp(scale, this.minScale, this.maxScale)
        : this.targetScale;
    this.targetScale = targetScale;

    this.flight = {
      startLon: this.lon,
      startLat: this.lat,
      startScale: this.scale,
      targetLon: wrapLon(lon),
      targetLat: clamp(lat, -MAX_PITCH_DEG, MAX_PITCH_DEG),
      targetScale,
      elapsed: 0,
      duration: Math.max(0.12, (Number.isFinite(durationMs) ? durationMs : 680) / 1000),
    };
    this.dirty = true;
  }

  focusEurope(instant = false): void {
    if (instant) {
      this.resetOrientation(true);
      this.setPose(DEFAULT_EUROPE_LON, DEFAULT_EUROPE_LAT, this.europeScale);
    } else {
      this.resetOrientation(false);
      this.flyTo(DEFAULT_EUROPE_LON, DEFAULT_EUROPE_LAT, this.europeScale, 700);
    }
  }

  focusGlobe(instant = false): void {
    if (instant) {
      this.resetOrientation(true);
      this.setPose(DEFAULT_GLOBE_LON, DEFAULT_GLOBE_LAT, this.globeScale);
    } else {
      this.resetOrientation(false);
      this.flyTo(DEFAULT_GLOBE_LON, DEFAULT_GLOBE_LAT, this.globeScale, 760);
    }
  }

  /** Zero-allocation alias for `update(dtSeconds)`. */
  step(dtSeconds: number): boolean {
    return this.update(dtSeconds);
  }

  /** Advances flight animation, critically-damped zoom & tilt springs, orbit settling, and inertial pan. */
  update(dtSeconds: number): boolean {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return false;
    const dt = clamp(dtSeconds, 0, 0.05);
    let moved = false;

    // 1. Smooth orientation reset glide (yawRad -> 0 along shortest arc, userPitchOffset -> 0)
    if (this.resetOrbitActive) {
      const e = Math.exp(-ORIENT_RESET_OMEGA * dt);

      // Critically-damped shortest-arc yaw return to 0
      const yawErr = wrapRad(this.yawRad);
      const yawTemp = (this.velYaw + ORIENT_RESET_OMEGA * yawErr) * dt;
      let nextYaw = (yawErr + yawTemp) * e;
      let nextVelYaw = (this.velYaw - ORIENT_RESET_OMEGA * yawTemp) * e;
      if (yawErr * nextYaw < 0) {
        nextYaw = 0;
        nextVelYaw = 0;
      }
      this.yawRad = wrapRad(nextYaw);
      this.velYaw = nextVelYaw;

      // Critically-damped user pitch offset return to 0
      const pitchErr = this.userPitchOffset;
      const pitchTemp = (this.velPitch + ORIENT_RESET_OMEGA * pitchErr) * dt;
      let nextPitch = (pitchErr + pitchTemp) * e;
      let nextVelPitch = (this.velPitch - ORIENT_RESET_OMEGA * pitchTemp) * e;
      if (pitchErr * nextPitch < 0) {
        nextPitch = 0;
        nextVelPitch = 0;
      }
      this.userPitchOffset = nextPitch;
      this.velPitch = nextVelPitch;

      if (
        Math.abs(this.yawRad) < YAW_RESET_SETTLE_RAD &&
        Math.abs(this.userPitchOffset) < TILT_SETTLE_RAD &&
        Math.abs(this.velYaw) < ORBIT_VEL_SETTLE &&
        Math.abs(this.velPitch) < ORBIT_VEL_SETTLE
      ) {
        this.yawRad = 0;
        this.userPitchOffset = 0;
        this.velYaw = 0;
        this.velPitch = 0;
        this.resetOrbitActive = false;
      }
      moved = true;
    } else if (!this.isOrbiting) {
      // Silky rotational orbit inertia
      if (Math.abs(this.velYaw) > ORBIT_VEL_SETTLE || Math.abs(this.velPitch) > ORBIT_VEL_SETTLE) {
        this.yawRad = wrapRad(this.yawRad + this.velYaw * dt);
        const baseTilt = computeAutoTiltRad(this.getZoomRatio());
        const nextOffset = clamp(
          this.userPitchOffset + this.velPitch * dt,
          -baseTilt,
          MAX_TILT_RAD - baseTilt,
        );
        if (nextOffset === -baseTilt || nextOffset === MAX_TILT_RAD - baseTilt) {
          this.velPitch = 0;
        }
        this.userPitchOffset = nextOffset;
        const damp = Math.exp(-7.2 * dt);
        this.velYaw *= damp;
        this.velPitch *= damp;
        moved = true;
      } else {
        this.velYaw = 0;
        this.velPitch = 0;
      }
    }

    // 2. Active cinematic flight
    if (this.flight) {
      const f = this.flight;
      f.elapsed += dt;
      const rawT = clamp(f.elapsed / f.duration, 0, 1);
      const t = easeOutCinematic(rawT);

      const dLon = shortestLonDelta(f.startLon, f.targetLon);
      this.lon = wrapLon(f.startLon + dLon * t);
      this.lat = clamp(f.startLat + (f.targetLat - f.startLat) * t, -MAX_PITCH_DEG, MAX_PITCH_DEG);
      this.scale = clamp(
        Math.exp(Math.log(f.startScale) + (Math.log(f.targetScale) - Math.log(f.startScale)) * t),
        this.minScale,
        this.maxScale,
      );
      this.targetScale = this.scale;
      this.logScaleVel = 0;

      // Smoothly advance diorama tilt alongside the flight
      this.stepTiltSpring(dt);

      if (rawT >= 1) {
        this.lon = f.targetLon;
        this.lat = f.targetLat;
        this.scale = f.targetScale;
        this.targetScale = f.targetScale;
        this.flight = null;
        this.lastAngularSpeed = 0;
      }

      this.syncProjection();
      this.dirty = true;
      return true;
    }

    // 3. Critically-damped log-scale wheel zoom + smooth diorama tilt + exact cursor-anchor lock
    const relScaleErr = Math.abs(this.targetScale - this.scale) / Math.max(1, this.scale);
    let zoomOrTiltMoved = false;

    if (relScaleErr > SCALE_SETTLE_REL || Math.abs(this.logScaleVel) > LOG_SCALE_VEL_SETTLE) {
      const logCur = Math.log(this.scale);
      const logTgt = Math.log(this.targetScale);
      const logDelta = logCur - logTgt;
      const e = Math.exp(-ZOOM_SPRING_OMEGA * dt);
      const temp = (this.logScaleVel + ZOOM_SPRING_OMEGA * logDelta) * dt;
      let nextLog = logTgt + (logDelta + temp) * e;
      let nextLogVel = (this.logScaleVel - ZOOM_SPRING_OMEGA * temp) * e;

      // Guarantee zero overshoot across targetScale
      if (logDelta !== 0 && (nextLog - logTgt) * logDelta < 0) {
        nextLog = logTgt;
        nextLogVel = 0;
      }

      const nextScale = clamp(Math.exp(nextLog), this.minScale, this.maxScale);
      if (nextScale === this.minScale || nextScale === this.maxScale) {
        nextLogVel = 0;
      }
      this.scale = nextScale;
      this.logScaleVel = nextLogVel;
      zoomOrTiltMoved = true;
      moved = true;
    } else if (this.scale !== this.targetScale || this.logScaleVel !== 0) {
      this.scale = this.targetScale;
      this.logScaleVel = 0;
      zoomOrTiltMoved = true;
      moved = true;
    }

    if (this.stepTiltSpring(dt)) {
      zoomOrTiltMoved = true;
      moved = true;
    }

    // Exact multi-iteration cursor-anchor solve at the newly updated `(scale, tiltRad)`
    if (zoomOrTiltMoved && this.hasZoomAnchor && !this.isDragging && !this.isOrbiting) {
      this.lockZoomAnchor();
    }

    // Release zoom anchor only after both scale AND tilt have completely settled
    if (
      this.hasZoomAnchor &&
      this.scale === this.targetScale &&
      this.logScaleVel === 0 &&
      Math.abs(this.targetTiltRad - this.tiltRad) <= TILT_SETTLE_RAD &&
      Math.abs(this.tiltVel) <= TILT_VEL_SETTLE
    ) {
      this.hasZoomAnchor = false;
    }

    // 4. Zoom-invariant screen-space inertial pan damping (zero snap/jitter at 68x zoom!)
    if (!this.isDragging) {
      if (this.hasPanMomentum()) {
        this.lon = wrapLon(this.lon + this.velLon * dt);
        this.lat = clamp(this.lat + this.velLat * dt, -MAX_PITCH_DEG, MAX_PITCH_DEG);

        if (this.lat <= -MAX_PITCH_DEG || this.lat >= MAX_PITCH_DEG) {
          this.velLat = 0;
        }

        const damp = Math.exp(-5.4 * dt);
        this.velLon *= damp;
        this.velLat *= damp;
        this.lastAngularSpeed = Math.hypot(this.velLon, this.velLat);
        moved = true;
      } else {
        this.velLon = 0;
        this.velLat = 0;
        this.lastAngularSpeed *= Math.exp(-10 * dt);
        if (this.lastAngularSpeed < 0.05) this.lastAngularSpeed = 0;
      }
    }

    if (moved) {
      this.syncProjection();
      this.dirty = true;
    }
    return moved;
  }

  /**
   * Exact inverse screen-to-(lon, lat) projection at ANY pitch (`0°..51.6°`) and ANY compass yaw:
   * - Exact unit-sphere orthographic inverse when `tiltRad <= 0.0005` (using rotated `camR`/`camU`).
   * - Exact closed-form 1D quadratic ray-sphere intersection when tilted (`tiltRad > 0.0005`).
   * Pass optional `out` tuple for zero-allocation calls.
   */
  safeInvert(x: number, y: number, out?: [number, number]): [number, number] | null {
    const target: [number, number] = out ?? [0, 0];
    return this.safeInvertInto(x, y, target) ? target : null;
  }

  private safeInvertInto(x: number, y: number, out: [number, number]): boolean {
    const tilt = this.tiltRad;
    const u = (x - this.width * 0.5) / this.scale;
    const v = -(y - this.height * 0.5) / this.scale;

    const camR = this.camR;
    const camU = this.camU;
    const camF = this.centerVec;

    if (tilt <= TILT_ZERO_SNAP) {
      const r2 = u * u + v * v;
      if (r2 >= 1.0) return false;
      const relZ1 = Math.sqrt(1.0 - r2);
      const px = u * camR[0] + v * camU[0] + relZ1 * camF[0];
      const py = u * camR[1] + v * camU[1] + relZ1 * camF[1];
      const pz = u * camR[2] + v * camU[2] + relZ1 * camF[2];
      const lon = Math.atan2(py, px) * RAD2DEG;
      const lat = Math.asin(clamp(pz, -1, 1)) * RAD2DEG;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
      out[0] = lon;
      out[1] = lat;
      return true;
    }

    const k = this.scale / Math.max(1, this.perspFocalPx);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);

    const a0 = u;
    const a1 = -u * k;
    const b0 = v * ct;
    const b1 = -(v * k * ct + st);
    const c0 = v * st + 1.0;
    const c1 = -v * k * st + ct;

    const A = a1 * a1 + b1 * b1 + c1 * c1;
    const B = 2.0 * (a0 * a1 + b0 * b1 + c0 * c1);
    const C = a0 * a0 + b0 * b0 + c0 * c0 - 1.0;

    const disc = B * B - 4.0 * A * C;
    if (disc < 0 || A < 1e-12) return false;

    // Near-side root (larger tz = closer to viewer)
    const tz = (-B + Math.sqrt(disc)) / (2.0 * A);
    const relX = a0 + a1 * tz;
    const relY = b0 + b1 * tz;
    const relZ1 = c0 + c1 * tz;
    if (relZ1 <= 0.02) return false;

    const px = relX * camR[0] + relY * camU[0] + relZ1 * camF[0];
    const py = relX * camR[1] + relY * camU[1] + relZ1 * camF[1];
    const pz = relX * camR[2] + relY * camU[2] + relZ1 * camF[2];

    const dotF = px * camF[0] + py * camF[1] + pz * camF[2];
    if (dotF <= 0.02) return false;

    const lon = Math.atan2(py, px) * RAD2DEG;
    const lat = Math.asin(clamp(pz, -1, 1)) * RAD2DEG;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
    out[0] = lon;
    out[1] = lat;
    return true;
  }

  private computeTargetTilt(): number {
    const baseTilt = computeAutoTiltRad(this.getZoomRatio());
    return clamp(baseTilt + this.userPitchOffset, 0, MAX_TILT_RAD);
  }

  /**
   * Advances `tiltRad` toward `targetTiltRad` with an exact critically-damped spring.
   * Returns true if `tiltRad` changed.
   */
  private stepTiltSpring(dt: number): boolean {
    const nextTarget = this.computeTargetTilt();
    this.targetTiltRad = nextTarget;

    if (this.isOrbiting) {
      const snapped = nextTarget < TILT_ZERO_SNAP ? 0 : nextTarget;
      const changed = snapped !== this.tiltRad;
      this.tiltRad = snapped;
      this.tiltVel = 0;
      return changed;
    }

    const delta = this.tiltRad - nextTarget;
    if (Math.abs(delta) <= TILT_SETTLE_RAD && Math.abs(this.tiltVel) <= TILT_VEL_SETTLE) {
      const finalTilt = nextTarget < TILT_ZERO_SNAP ? 0 : nextTarget;
      const changed = this.tiltRad !== finalTilt || this.tiltVel !== 0;
      this.tiltRad = finalTilt;
      this.tiltVel = 0;
      return changed;
    }

    const e = Math.exp(-TILT_SPRING_OMEGA * dt);
    const temp = (this.tiltVel + TILT_SPRING_OMEGA * delta) * dt;
    let nextTilt = nextTarget + (delta + temp) * e;
    let nextVel = (this.tiltVel - TILT_SPRING_OMEGA * temp) * e;

    // Prevent overshoot past targetTiltRad
    if (delta !== 0 && (nextTilt - nextTarget) * delta < 0) {
      nextTilt = nextTarget;
      nextVel = 0;
    }

    nextTilt = clamp(nextTilt, 0, MAX_TILT_RAD);
    if (nextTilt === 0 || nextTilt === MAX_TILT_RAD) {
      nextVel = 0;
    }
    if (nextTarget < TILT_ZERO_SNAP && nextTilt < TILT_ZERO_SNAP) {
      nextTilt = 0;
      nextVel = 0;
    }

    const changed = nextTilt !== this.tiltRad || nextVel !== this.tiltVel;
    this.tiltRad = nextTilt;
    this.tiltVel = nextVel;
    return changed;
  }

  /**
   * Zero-allocation multi-iteration fixed-point solver locking `(zoomAnchorLon, zoomAnchorLat)`
   * strictly beneath `(zoomAnchorScreenX, zoomAnchorScreenY)` across arbitrary zoom, tilt, and yaw.
   */
  private lockZoomAnchor(): void {
    this.perspFocalPx = Math.max(this.width, this.height) * 2.15;
    this.updateBasisOnly();

    const sx = this.zoomAnchorScreenX;
    const sy = this.zoomAnchorScreenY;
    const anchorLon = this.zoomAnchorLon;
    const anchorLat = this.zoomAnchorLat;

    for (let iter = 0; iter < 4; iter++) {
      if (!this.safeInvertInto(sx, sy, this.invertScratch)) {
        break;
      }
      const dLon = shortestLonDelta(this.invertScratch[0], anchorLon);
      const dLat = anchorLat - this.invertScratch[1];
      if (Math.abs(dLon) < 1e-7 && Math.abs(dLat) < 1e-7) {
        break;
      }

      const prevLon = this.lon;
      const prevLat = this.lat;
      // Guard against longitude singularity whip when cursor straddles ±90° pole
      if (Math.max(Math.abs(prevLat), Math.abs(anchorLat)) > 82 && Math.abs(dLon) > 35) {
        break;
      }
      const nextLon = wrapLon(prevLon + dLon);
      const nextLat = clamp(prevLat + dLat, -MAX_PITCH_DEG, MAX_PITCH_DEG);

      this.lon = nextLon;
      this.lat = nextLat;
      this.updateBasisOnly();

      // Safety check: if the step pushed the screen pixel off the globe limb, revert cleanly
      if (!this.safeInvertInto(sx, sy, this.invertScratch)) {
        this.lon = prevLon;
        this.lat = prevLat;
        this.updateBasisOnly();
        break;
      }

      if (nextLat === prevLat && Math.abs(dLon) < 1e-7) {
        break;
      }
    }
  }

  /** True while pan inertia is above a zoom-invariant screen-pixel velocity floor. */
  private hasPanMomentum(): boolean {
    if (this.velLon === 0 && this.velLat === 0) return false;
    const cosLat = Math.max(0.08, Math.cos(this.lat * DEG2RAD));
    const degSpeed = Math.hypot(this.velLon * cosLat, this.velLat);
    const minDegSpeed = Math.min(
      PAN_STOP_MAX_DEG_PER_SEC,
      PAN_STOP_PX_PER_SEC / Math.max(1e-3, this.scale * DEG2RAD),
    );
    return degSpeed > minDegSpeed;
  }

  /** Recomputes orthonormal camera basis `(centerVec, camR, camU)` in-place with zero allocations. */
  private updateBasisOnly(): void {
    const latRad = this.lat * DEG2RAD;
    const lonRad = this.lon * DEG2RAD;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    const cosLon = Math.cos(lonRad);
    const sinLon = Math.sin(lonRad);

    this.centerVec[0] = cosLat * cosLon;
    this.centerVec[1] = cosLat * sinLon;
    this.centerVec[2] = sinLat;

    const east0 = -sinLon;
    const east1 = cosLon;

    const north0 = -sinLat * cosLon;
    const north1 = -sinLat * sinLon;
    const north2 = cosLat;

    const cy = Math.cos(this.yawRad);
    const sy = Math.sin(this.yawRad);

    this.camR[0] = cy * east0 + sy * north0;
    this.camR[1] = cy * east1 + sy * north1;
    this.camR[2] = sy * north2;

    this.camU[0] = -sy * east0 + cy * north0;
    this.camU[1] = -sy * east1 + cy * north1;
    this.camU[2] = cy * north2;
  }

  private syncProjection(): void {
    this.projectionDirty = true;
    this.lonLatCache[0] = this.lon;
    this.lonLatCache[1] = this.lat;

    this.updateBasisOnly();

    this.perspFocalPx = Math.max(this.width, this.height) * 2.15;

    // Compute tight visible spherical cone cosine accounting for tilt foreshortening
    const tiltSpread = 1 / Math.max(0.55, Math.cos(this.tiltRad));
    const halfDiag = Math.hypot(this.width * 0.5, this.height * 0.5 * tiltSpread);
    if (halfDiag >= this.scale) {
      this.cosConeValue = -0.22;
    } else {
      const visibleAngle = Math.asin(clamp(halfDiag / this.scale, 0, 1));
      const paddedAngle = Math.min(Math.PI * 0.58, visibleAngle + 0.28 + this.tiltRad * 0.34);
      this.cosConeValue = Math.cos(paddedAngle);
    }
  }
}
