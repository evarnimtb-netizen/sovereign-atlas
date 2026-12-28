import { geoOrthographic, type GeoProjection } from 'd3-geo';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export const MAX_PITCH_DEG = 78;
export const DEFAULT_EUROPE_LON = 12;
export const DEFAULT_EUROPE_LAT = 49;
export const DEFAULT_GLOBE_LON = 14;
export const DEFAULT_GLOBE_LAT = 34;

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
  let wrapped = ((lon + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180) wrapped = 180;
  return wrapped;
}

function wrapRad(rad: number): number {
  let w = ((rad + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  if (w === -Math.PI) w = Math.PI;
  return w;
}

function shortestLonDelta(from: number, to: number): number {
  return wrapLon(to - from);
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

/**
 * Free, silky 3D globe & diorama camera:
 * - Exponentially damped cursor-centered wheel zoom
 * - Gentle automatic diorama tilt (0 -> 26.4°) + free user pitch (0°..45°) & compass yaw orbit
 * - Exact closed-form ray-sphere picking (`safeInvert`) at ANY pitch and ANY yaw
 * - Yaw-aware 1:1 pointer dragging with inertial damping & cubic-eased flights
 */
export class GlobeCamera {
  readonly projection: GeoProjection;

  private width = 1280;
  private height = 720;

  private lon = DEFAULT_EUROPE_LON;
  private lat = DEFAULT_EUROPE_LAT;
  private scale = 900;
  private targetScale = 900;

  private minScale = 260;
  private maxScale = 6400;
  private globeScale = 300;
  private europeScale = 1050;

  // Smooth wheel zoom cursor anchor
  private zoomAnchorScreen: [number, number] | null = null;
  private zoomAnchorGeo: [number, number] | null = null;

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

  // Cached camera local orthonormal basis on unit sphere (rotated by yawRad around camF):
  // camF = center outward normal, camR = screen-right, camU = screen-up
  private centerVec: [number, number, number] = [0, 0, 1];
  private camR: [number, number, number] = [0, 1, 0];
  private camU: [number, number, number] = [0, 0, 1];
  private cosConeValue = -0.25;

  // Effective diorama tilt (base automatic curve + userPitchOffset, clamped 0..0.78 rad = 0°..45°)
  private tiltRad = 0;
  private perspFocalPx = 2752;

  // Dirty flag cleared by renderer after drawing
  private dirty = true;

  constructor(width = 1280, height = 720) {
    this.projection = geoOrthographic()
      .clipAngle(90)
      .precision(0.35);
    this.setViewport(width, height, true);
  }

  /** Updates viewport dimensions and recomputes scale bounds. */
  setViewport(width: number, height: number, resetToEurope = false): void {
    const safeW = Math.max(100, width);
    const safeH = Math.max(100, height);
    const prevGlobe = this.globeScale || 1;

    this.width = safeW;
    this.height = safeH;
    const minDim = Math.min(safeW, safeH);

    // Whole globe leaves subtle breathing margin for atmospheric limb halo
    this.globeScale = minDim * 0.43;
    // Frame Europe comfortably from Lisbon to Moscow & Sicily to Stockholm
    this.europeScale = clamp(minDim * 1.38, this.globeScale * 2.1, minDim * 1.68);
    this.minScale = this.globeScale * 0.88;
    // Allow deep miniature diorama inspection of realistic-scale 3D cities, bridges & spinning windmills
    this.maxScale = this.globeScale * 135;

    this.projection.translate([safeW * 0.5, safeH * 0.5]);

    if (resetToEurope) {
      this.lon = DEFAULT_EUROPE_LON;
      this.lat = DEFAULT_EUROPE_LAT;
      this.scale = this.europeScale;
      this.targetScale = this.europeScale;
      this.velLon = 0;
      this.velLat = 0;
      this.yawRad = 0;
      this.userPitchOffset = 0;
      this.velYaw = 0;
      this.velPitch = 0;
      this.resetOrbitActive = false;
      this.zoomAnchorScreen = null;
      this.zoomAnchorGeo = null;
      this.flight = null;
    } else {
      const ratio = this.scale / prevGlobe;
      const targetRatio = this.targetScale / prevGlobe;
      this.scale = clamp(this.globeScale * ratio, this.minScale, this.maxScale);
      this.targetScale = clamp(this.globeScale * targetRatio, this.minScale, this.maxScale);
    }

    this.syncProjection();
    this.dirty = true;
  }

  getViewport(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  getLonLat(): [number, number] {
    return [this.lon, this.lat];
  }

  getScale(): number {
    return this.scale;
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

  /** Effective diorama tilt in radians (automatic 0..0.46 rad + user offset, clamped 0..0.78 rad). */
  getTiltRad(): number {
    return this.tiltRad;
  }

  /** Compass yaw rotation in radians around the view center (`0` = North-up). */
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
    return {
      camR: this.camR,
      camU: this.camU,
      camF: this.centerVec,
    };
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

  /** True while dragging, orbiting, zooming, gliding, or settling inertia. */
  isAnimating(): boolean {
    return (
      this.isDragging ||
      this.isOrbiting ||
      this.flight !== null ||
      this.resetOrbitActive ||
      Math.abs(this.targetScale - this.scale) / Math.max(1, this.scale) > 0.0008 ||
      Math.abs(this.velLon) > 0.15 ||
      Math.abs(this.velLat) > 0.15 ||
      Math.abs(this.velYaw) > 0.004 ||
      Math.abs(this.velPitch) > 0.004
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
   */
  project3d(x: number, y: number, z: number, radialBoost = 0): [number, number] | null {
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
    if (tilt <= 1e-6) {
      return [this.width * 0.5 + relX * this.scale, this.height * 0.5 - relY * this.scale];
    }

    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const tx = relX;
    const ty = relY * ct + relZ * st;
    const tz = -relY * st + relZ * ct;
    const oz = tz * this.scale;
    const persp = 1.0 / clamp(1.0 - oz / this.perspFocalPx, 0.42, 2.35);

    return [
      this.width * 0.5 + tx * this.scale * persp,
      this.height * 0.5 - ty * this.scale * persp,
    ];
  }

  /** Convenience wrapper projecting geographic `(lon, lat)` degrees via `project3d`. */
  projectLonLat(lon: number, lat: number, radialBoost = 0): [number, number] | null {
    const latR = lat * DEG2RAD;
    const lonR = lon * DEG2RAD;
    const cosLat = Math.cos(latR);
    return this.project3d(
      cosLat * Math.cos(lonR),
      cosLat * Math.sin(lonR),
      Math.sin(latR),
      radialBoost,
    );
  }

  beginDrag(): void {
    this.isDragging = true;
    this.flight = null;
    this.zoomAnchorScreen = null;
    this.zoomAnchorGeo = null;
    this.velLon = 0;
    this.velLat = 0;
    this.lastAngularSpeed = 0;
  }

  /**
   * Pans camera by pointer delta (CSS pixels), respecting both tilt and compass yaw
   * so dragging ground left/right/up/down always feels 1:1 with the cursor at ANY angle.
   */
  dragBy(dx: number, dy: number, dtSeconds: number): void {
    if (!this.isDragging) return;
    const invScale = 1 / Math.max(1, this.scale);
    const cosLat = Math.max(0.32, Math.cos(this.lat * DEG2RAD));
    const tiltComp = Math.max(0.55, Math.cos(this.tiltRad));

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

    const safeDt = clamp(dtSeconds, 0.008, 0.08);
    const instVelLon = dLon / safeDt;
    const instVelLat = dLat / safeDt;

    // Exponential smoothing for natural flick release
    this.velLon = this.velLon * 0.45 + instVelLon * 0.55;
    this.velLat = this.velLat * 0.45 + instVelLat * 0.55;
    this.velLon = clamp(this.velLon, -260, 260);
    this.velLat = clamp(this.velLat, -180, 180);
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
    this.zoomAnchorScreen = null;
    this.zoomAnchorGeo = null;
    this.velYaw = 0;
    this.velPitch = 0;
  }

  /** Orbits compass yaw (`dx`) and freely adjusts diorama pitch (`dy`) with smooth inertia. */
  orbitBy(dx: number, dy: number, dtSeconds: number): void {
    if (!this.isOrbiting) return;
    const dYaw = dx * 0.0052;
    const dPitch = -dy * 0.0040;

    this.yawRad = wrapRad(this.yawRad + dYaw);
    this.userPitchOffset = clamp(this.userPitchOffset + dPitch, -0.36, 0.34);

    const safeDt = clamp(dtSeconds, 0.008, 0.08);
    this.velYaw = clamp(this.velYaw * 0.45 + (dYaw / safeDt) * 0.55, -5.5, 5.5);
    this.velPitch = clamp(this.velPitch * 0.45 + (dPitch / safeDt) * 0.55, -3.5, 3.5);

    this.syncProjection();
    this.dirty = true;
  }

  /** Releases user orbit with silky rotational inertial damping. */
  endOrbit(): void {
    this.isOrbiting = false;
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
      this.syncProjection();
    } else {
      this.resetOrbitActive = true;
    }
    this.dirty = true;
  }

  /**
   * Silky exponentially damped cursor-centered wheel zoom:
   * updates `targetScale` and records the geographic anchor beneath the cursor so
   * `update(dt)` glides seamlessly at 60+ FPS with zero rigid wheel snapping.
   */
  zoomAt(clientX: number, clientY: number, deltaY: number): void {
    this.flight = null;
    const before = this.safeInvert(clientX, clientY);
    const factor = Math.exp(-clamp(deltaY, -240, 240) * 0.00145);
    const nextTarget = clamp(this.targetScale * factor, this.minScale, this.maxScale);

    if (Math.abs(nextTarget - this.targetScale) < 0.01 && Math.abs(nextTarget - this.scale) < 0.01) {
      return;
    }

    this.targetScale = nextTarget;
    if (before) {
      this.zoomAnchorScreen = [clientX, clientY];
      this.zoomAnchorGeo = before;
    } else {
      this.zoomAnchorScreen = null;
      this.zoomAnchorGeo = null;
    }

    this.velLon *= 0.85;
    this.velLat *= 0.85;
    this.dirty = true;
  }

  /** Instant snap without animation. */
  setPose(lon: number, lat: number, scale?: number): void {
    this.flight = null;
    this.zoomAnchorScreen = null;
    this.zoomAnchorGeo = null;
    this.velLon = 0;
    this.velLat = 0;
    this.lastAngularSpeed = 0;
    this.lon = wrapLon(lon);
    this.lat = clamp(lat, -MAX_PITCH_DEG, MAX_PITCH_DEG);
    if (scale !== undefined) {
      const clamped = clamp(scale, this.minScale, this.maxScale);
      this.scale = clamped;
      this.targetScale = clamped;
    }
    this.syncProjection();
    this.dirty = true;
  }

  /** Smoothly flies camera to a geographic target over `durationMs`. */
  flyTo(lon: number, lat: number, scale?: number, durationMs = 680): void {
    this.velLon = 0;
    this.velLat = 0;
    this.isDragging = false;
    this.zoomAnchorScreen = null;
    this.zoomAnchorGeo = null;
    const targetScale = scale !== undefined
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
      duration: Math.max(0.12, durationMs / 1000),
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

  /** Advances flight animation, silky zoom damping, orbit settling, and inertial pan. */
  update(dtSeconds: number): boolean {
    const dt = clamp(dtSeconds, 0, 0.05);
    let moved = false;

    // 1. Smooth orientation reset glide (yawRad -> 0, userPitchOffset -> 0)
    if (this.resetOrbitActive) {
      const k = 1 - Math.exp(-10.5 * dt);
      const dYaw = wrapRad(-this.yawRad);
      this.yawRad = wrapRad(this.yawRad + dYaw * k);
      this.userPitchOffset += (0 - this.userPitchOffset) * k;
      if (Math.abs(this.yawRad) < 0.0015 && Math.abs(this.userPitchOffset) < 0.0015) {
        this.yawRad = 0;
        this.userPitchOffset = 0;
        this.resetOrbitActive = false;
      }
      moved = true;
    } else if (!this.isOrbiting) {
      // Silky rotational orbit inertia
      if (Math.abs(this.velYaw) > 0.004 || Math.abs(this.velPitch) > 0.004) {
        this.yawRad = wrapRad(this.yawRad + this.velYaw * dt);
        this.userPitchOffset = clamp(this.userPitchOffset + this.velPitch * dt, -0.36, 0.34);
        const damp = Math.exp(-7.5 * dt);
        this.velYaw *= damp;
        this.velPitch *= damp;
        moved = true;
      } else {
        this.velYaw = 0;
        this.velPitch = 0;
      }
    }

    // 2. Active cubic flight
    if (this.flight) {
      const f = this.flight;
      f.elapsed += dt;
      const rawT = clamp(f.elapsed / f.duration, 0, 1);
      const t = easeOutCubic(rawT);

      const dLon = shortestLonDelta(f.startLon, f.targetLon);
      this.lon = wrapLon(f.startLon + dLon * t);
      this.lat = clamp(f.startLat + (f.targetLat - f.startLat) * t, -MAX_PITCH_DEG, MAX_PITCH_DEG);
      this.scale = clamp(
        Math.exp(Math.log(f.startScale) + (Math.log(f.targetScale) - Math.log(f.startScale)) * t),
        this.minScale,
        this.maxScale,
      );
      this.targetScale = this.scale;

      this.syncProjection();
      this.dirty = true;

      if (rawT >= 1) {
        this.flight = null;
        this.lastAngularSpeed = 0;
      }
      return true;
    }

    // 3. Silky exponential wheel zoom damping keeping hovered geo point pinned beneath cursor
    const relScaleErr = Math.abs(this.targetScale - this.scale) / Math.max(1, this.scale);
    if (relScaleErr > 0.0005) {
      const zoomAlpha = 1 - Math.exp(-13.5 * dt);
      const logCur = Math.log(this.scale);
      const logTgt = Math.log(this.targetScale);
      this.scale = clamp(
        Math.exp(logCur + (logTgt - logCur) * zoomAlpha),
        this.minScale,
        this.maxScale,
      );
      this.syncProjection();

      if (this.zoomAnchorScreen && this.zoomAnchorGeo && !this.isDragging) {
        const after = this.safeInvert(this.zoomAnchorScreen[0], this.zoomAnchorScreen[1]);
        if (after) {
          const dLon = shortestLonDelta(after[0], this.zoomAnchorGeo[0]);
          const dLat = this.zoomAnchorGeo[1] - after[1];
          const zoomWeight = clamp((this.getZoomRatio() - 1.0) / 0.8, 0, 1);
          this.lon = wrapLon(this.lon + dLon * zoomWeight);
          this.lat = clamp(this.lat + dLat * zoomWeight, -MAX_PITCH_DEG, MAX_PITCH_DEG);
        }
      }
      moved = true;
    } else if (this.scale !== this.targetScale) {
      this.scale = this.targetScale;
      this.zoomAnchorScreen = null;
      this.zoomAnchorGeo = null;
      moved = true;
    }

    // 4. Inertial pan damping
    if (!this.isDragging) {
      const speed = Math.hypot(this.velLon, this.velLat);
      if (speed > 0.15) {
        this.lon = wrapLon(this.lon + this.velLon * dt);
        this.lat = clamp(this.lat + this.velLat * dt, -MAX_PITCH_DEG, MAX_PITCH_DEG);

        if (this.lat <= -MAX_PITCH_DEG || this.lat >= MAX_PITCH_DEG) {
          this.velLat = 0;
        }

        const damp = Math.exp(-5.4 * dt);
        this.velLon *= damp;
        this.velLat *= damp;
        this.lastAngularSpeed = speed;
        moved = true;
      } else {
        this.velLon = 0;
        this.velLat = 0;
        this.lastAngularSpeed *= Math.exp(-10 * dt);
      }
    }

    if (moved) {
      this.syncProjection();
      this.dirty = true;
    }
    return moved;
  }

  /**
   * Exact inverse screen-to-(lon, lat) projection at ANY pitch (`0°..45°`) and ANY compass yaw:
   * - Exact unit-sphere orthographic inverse when `tiltRad <= 1e-4` (using rotated `camR`/`camU`).
   * - Exact closed-form 1D quadratic ray-sphere intersection when tilted (`tiltRad > 1e-4`).
   */
  safeInvert(x: number, y: number): [number, number] | null {
    const tilt = this.tiltRad;
    const u = (x - this.width * 0.5) / this.scale;
    const v = -(y - this.height * 0.5) / this.scale;

    const camR = this.camR;
    const camU = this.camU;
    const camF = this.centerVec;

    if (tilt <= 1e-4) {
      const r2 = u * u + v * v;
      if (r2 >= 1.0) return null;
      const relZ1 = Math.sqrt(1.0 - r2);
      const px = u * camR[0] + v * camU[0] + relZ1 * camF[0];
      const py = u * camR[1] + v * camU[1] + relZ1 * camF[1];
      const pz = u * camR[2] + v * camU[2] + relZ1 * camF[2];
      const lon = Math.atan2(py, px) * RAD2DEG;
      const lat = Math.asin(clamp(pz, -1, 1)) * RAD2DEG;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
      return [lon, lat];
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
    if (disc < 0 || A < 1e-12) return null;

    // Near-side root (larger tz = closer to viewer)
    const tz = (-B + Math.sqrt(disc)) / (2.0 * A);
    const relX = a0 + a1 * tz;
    const relY = b0 + b1 * tz;
    const relZ1 = c0 + c1 * tz;
    if (relZ1 <= 0.02) return null;

    const px = relX * camR[0] + relY * camU[0] + relZ1 * camF[0];
    const py = relX * camR[1] + relY * camU[1] + relZ1 * camF[1];
    const pz = relX * camR[2] + relY * camU[2] + relZ1 * camF[2];

    const dotF = px * camF[0] + py * camF[1] + pz * camF[2];
    if (dotF <= 0.02) return null;

    const lon = Math.atan2(py, px) * RAD2DEG;
    const lat = Math.asin(clamp(pz, -1, 1)) * RAD2DEG;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    return [lon, lat];
  }

  private syncProjection(): void {
    this.projection
      .scale(this.scale)
      .rotate([-this.lon, -this.lat, -this.yawRad * RAD2DEG]);

    const latRad = this.lat * DEG2RAD;
    const lonRad = this.lon * DEG2RAD;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    const cosLon = Math.cos(lonRad);
    const sinLon = Math.sin(lonRad);

    // Geographic local orthonormal frame at camera center
    this.centerVec[0] = cosLat * cosLon;
    this.centerVec[1] = cosLat * sinLon;
    this.centerVec[2] = sinLat;

    const east0 = -sinLon;
    const east1 = cosLon;
    const east2 = 0;

    const north0 = -sinLat * cosLon;
    const north1 = -sinLat * sinLon;
    const north2 = cosLat;

    // Rotate (east, north) around camF by compass yawRad
    const cy = Math.cos(this.yawRad);
    const sy = Math.sin(this.yawRad);

    this.camR[0] = cy * east0 + sy * north0;
    this.camR[1] = cy * east1 + sy * north1;
    this.camR[2] = cy * east2 + sy * north2;

    this.camU[0] = -sy * east0 + cy * north0;
    this.camU[1] = -sy * east1 + cy * north1;
    this.camU[2] = -sy * east2 + cy * north2;

    // Gentle automatic diorama tilt (0 at zoomRatio <= 2.6 -> 0.46 rad ≈ 26.4° at >= 9.5)
    // combined with free user pitch offset (clamped 0..0.78 rad = 0°..45°)
    const zr = this.scale / Math.max(1, this.globeScale);
    let baseTilt = 0;
    if (zr > 2.6) {
      const t = clamp((zr - 2.6) / 6.9, 0, 1);
      baseTilt = 0.46 * t * t * (3.0 - 2.0 * t);
    }
    this.tiltRad = clamp(baseTilt + this.userPitchOffset, 0.0, 0.78);
    this.perspFocalPx = Math.max(this.width, this.height) * 2.15;

    // Compute tight visible spherical cone cosine from half-viewport diagonal / scale
    const halfDiag = Math.hypot(this.width * 0.5, this.height * 0.5);
    if (halfDiag >= this.scale) {
      this.cosConeValue = -0.22;
    } else {
      const visibleAngle = Math.asin(clamp(halfDiag / this.scale, 0, 1));
      const paddedAngle = Math.min(Math.PI * 0.58, visibleAngle + 0.28 + this.tiltRad * 0.34);
      this.cosConeValue = Math.cos(paddedAngle);
    }
  }
}
