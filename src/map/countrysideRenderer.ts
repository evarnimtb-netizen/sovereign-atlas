import type { LocationNode, StateNode } from '../types/map.ts';
import type { GlobeCamera } from './globeCamera.ts';

const DEG2RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;
const MAX_ROAD_WAGONS = 340;

export interface CountrysideRoadCorridor {
  points: ReadonlyArray<readonly [number, number]>;
  lengthKm: number;
}

interface RoadWagonTrack {
  lonLat: Array<[number, number]>;
  vecs: Array<[number, number, number]>;
  elevs: number[];
  centerVec: [number, number, number];
  phase: number;
  speed: number;
  isMerchant: boolean;
}

interface CoastalBoatTrack {
  stateId: number;
  vecA: [number, number, number];
  vecB: [number, number, number];
  centerVec: [number, number, number];
  phase: number;
  size: number;
  isMerchant: boolean;
}

function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

function lonLatToVec(lon: number, lat: number): [number, number, number] {
  const latR = lat * DEG2RAD;
  const lonR = lon * DEG2RAD;
  const c = Math.cos(latR);
  return [c * Math.cos(lonR), c * Math.sin(lonR), Math.sin(latR)];
}

function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat * 0.5) * Math.sin(dLat * 0.5) +
    Math.cos(lat1 * DEG2RAD) *
      Math.cos(lat2 * DEG2RAD) *
      Math.sin(dLon * 0.5) *
      Math.sin(dLon * 0.5);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function samplePolylineAtKm(
  pts: ReadonlyArray<readonly [number, number]>,
  cumKm: Float64Array,
  distKm: number,
): { lon: number; lat: number } {
  const n = pts.length;
  if (distKm <= 0) return { lon: pts[0][0], lat: pts[0][1] };
  if (distKm >= cumKm[n - 1]) return { lon: pts[n - 1][0], lat: pts[n - 1][1] };
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumKm[mid + 1] < distKm) lo = mid + 1;
    else hi = mid;
  }
  const segLen = Math.max(1e-6, cumKm[lo + 1] - cumKm[lo]);
  const t = clamp((distKm - cumKm[lo]) / segLen, 0, 1);
  return {
    lon: pts[lo][0] + (pts[lo + 1][0] - pts[lo][0]) * t,
    lat: pts[lo][1] + (pts[lo + 1][1] - pts[lo][1]) * t,
  };
}

/**
 * Living Motion Layer (Wagons & Coastal Sailing Boats):
 * Renders lightweight frustum-culled animated farm wagons & merchant carts along winding
 * 3D road corridors and offshore coastal sailing boats.
 * All static terrain agriculture, farmsteads, mines & forests live natively in WebGL2 3D
 * (zero flat 2D dashed-box pastures or floating stickers fighting 3D mountains/buildings).
 */
export class CountrysideRenderer {
  private readonly states: readonly StateNode[];
  private readonly isInsideLakeFn: ((lon: number, lat: number) => boolean) | null;
  private isOceanFn: ((lon: number, lat: number) => boolean) | null;

  private boatTracks: CoastalBoatTrack[] = [];
  private rawRoadCorridors: ReadonlyArray<CountrysideRoadCorridor> = [];
  private roadWagons: RoadWagonTrack[] = [];

  private roadsideNeedsElevBake = false;
  private elevFactorProbe: ((lon: number, lat: number) => number) | null = null;

  constructor(
    states: StateNode[],
    _locations: LocationNode[],
    isInsideLakeFn?: (lon: number, lat: number) => boolean,
    isOceanFn?: (lon: number, lat: number) => boolean,
  ) {
    this.states = states;
    this.isInsideLakeFn = isInsideLakeFn ?? null;
    this.isOceanFn = isOceanFn ?? null;
    if (this.isOceanFn) {
      this.buildCoastalBoats();
    }
  }

  setDevelopment(_dev: Float32Array | null): void {
    // Development visual scaling is handled natively in WebGL2 3D city & building instances.
  }

  setOceanProbe(isOcean: (lon: number, lat: number) => boolean): void {
    this.isOceanFn = isOcean;
    this.buildCoastalBoats();
    if (this.rawRoadCorridors.length > 0) {
      this.buildRoadWagons();
    }
  }

  setElevationFactorProbe(probe: (lon: number, lat: number) => number): void {
    this.elevFactorProbe = probe;
    if (this.rawRoadCorridors.length > 0) {
      this.buildRoadWagons();
    }
  }

  setRoadCorridors(
    corridors: ReadonlyArray<{
      points: ReadonlyArray<readonly [number, number]>;
      lengthKm: number;
    }>,
  ): void {
    this.rawRoadCorridors = corridors;
    this.buildRoadWagons();
  }

  private isWater(lon: number, lat: number): boolean {
    if (this.isInsideLakeFn && this.isInsideLakeFn(lon, lat)) return true;
    if (this.isOceanFn && this.isOceanFn(lon, lat)) return true;
    return false;
  }

  private buildRoadWagons(): void {
    const wagons: RoadWagonTrack[] = [];
    const probe = this.elevFactorProbe;
    this.roadsideNeedsElevBake = probe === null;

    for (let cIdx = 0; cIdx < this.rawRoadCorridors.length && wagons.length < MAX_ROAD_WAGONS; cIdx++) {
      const cor = this.rawRoadCorridors[cIdx];
      const pts = cor.points;
      if (pts.length < 2) continue;

      const cumKm = new Float64Array(pts.length);
      cumKm[0] = 0;
      for (let i = 1; i < pts.length; i++) {
        cumKm[i] = cumKm[i - 1] + haversineKm(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
      }
      const totalKm = Math.max(cor.lengthKm || 0, cumKm[pts.length - 1]);
      if (totalKm < 22) continue;

      const trackEnds = totalKm >= 88 ? [0, 1] : [cIdx & 1];
      for (let eIdx = 0; eIdx < trackEnds.length && wagons.length < MAX_ROAD_WAGONS; eIdx++) {
        const fromEnd = trackEnds[eIdx];
        const wSeed = hash01(cIdx * 523 + eIdx * 79 + 3);
        if (totalKm < 42 && wSeed > 0.65) continue;

        const startOffset = 7.0;
        const endOffset = Math.min(totalKm * 0.48, 28.0 + wSeed * 18.0);
        if (endOffset - startOffset < 10.0) continue;

        const kmA = fromEnd === 0 ? startOffset : totalKm - startOffset;
        const kmB = fromEnd === 0 ? endOffset : totalKm - endOffset;

        const steps = 7;
        const lonLat: Array<[number, number]> = [];
        const vecs: Array<[number, number, number]> = [];
        const elevs: number[] = [];
        let wet = false;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const dKm = kmA + (kmB - kmA) * t;
          const smp = samplePolylineAtKm(pts, cumKm, dKm);
          if (this.isWater(smp.lon, smp.lat)) {
            wet = true;
            break;
          }
          lonLat.push([smp.lon, smp.lat]);
          vecs.push(lonLatToVec(smp.lon, smp.lat));
          elevs.push(probe ? probe(smp.lon, smp.lat) : 0.06);
        }
        if (wet || vecs.length < 2) continue;

        wagons.push({
          lonLat,
          vecs,
          elevs,
          centerVec: vecs[Math.floor(vecs.length * 0.5)],
          phase: hash01(cIdx * 311 + eIdx * 47) * Math.PI * 2,
          speed: 0.065 + hash01(cIdx * 179 + eIdx * 23) * 0.045,
          isMerchant: wSeed > 0.52,
        });
      }
    }

    this.roadWagons = wagons;
  }

  private buildCoastalBoats(): void {
    const isOcean = this.isOceanFn;
    if (!isOcean) {
      this.boatTracks = [];
      return;
    }

    const tracks: CoastalBoatTrack[] = [];
    for (let i = 0; i < this.states.length; i++) {
      const st = this.states[i];
      if (!st.coastal) continue;
      const cosLat = Math.max(0.32, Math.cos(st.lat * DEG2RAD));
      const baseSeed = hash01(st.id * 1301 + 7);
      const boatCount = st.harborQuality >= 0.78 ? 2 : 1;

      const foundOffshore: Array<[number, number, number]> = [];
      for (let step = 0; step < 12; step++) {
        const ang = (step / 12) * Math.PI * 2 + baseSeed * 0.5;
        for (const dist of [0.18, 0.30, 0.44]) {
          const plon = st.lon + (Math.cos(ang) * dist) / cosLat;
          const plat = st.lat + Math.sin(ang) * dist;
          if (isOcean(plon, plat)) {
            foundOffshore.push([plon, plat, ang]);
            break;
          }
        }
      }
      if (foundOffshore.length === 0) continue;

      for (let b = 0; b < boatCount && b < foundOffshore.length; b++) {
        const pick = foundOffshore[(b * 3) % foundOffshore.length];
        const [lon0, lat0, seaAng] = pick;
        const tang = seaAng + Math.PI * 0.5;
        const glideDist = 0.14 + hash01(st.id * 41 + b * 19) * 0.12;
        const lonA = lon0 - (Math.cos(tang) * glideDist) / cosLat;
        const latA = lat0 - Math.sin(tang) * glideDist;
        const lonB = lon0 + (Math.cos(tang) * glideDist) / cosLat;
        const latB = lat0 + Math.sin(tang) * glideDist;
        if (!isOcean(lonA, latA) || !isOcean(lonB, latB)) continue;

        tracks.push({
          stateId: st.id,
          vecA: lonLatToVec(lonA, latA),
          vecB: lonLatToVec(lonB, latB),
          centerVec: lonLatToVec(0.5 * (lonA + lonB), 0.5 * (latA + latB)),
          phase: hash01(st.id * 173 + b * 59) * Math.PI * 2,
          size: 0.85 + hash01(st.id * 89 + b * 23) * 0.45,
          isMerchant: b === 0 && st.harborQuality >= 0.72,
        });
      }
    }
    this.boatTracks = tracks;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camera: GlobeCamera,
    mapStyle: number,
    animTimeSec: number,
    elevationBoostFn?: (lon: number, lat: number) => number,
    fastSpin = false,
  ): void {
    const zoomRatio = camera.getZoomRatio();
    if (zoomRatio < 3.8 || fastSpin) return;

    const fade = clamp((zoomRatio - 3.8) / 2.0, 0, 1);
    const modeAlpha = mapStyle === 2 ? 0.28 : 1.0;
    const alpha = fade * modeAlpha;
    if (alpha <= 0.03) return;

    const { width, height } = camera.getViewport();
    const camF = camera.getCenter3d();
    const cosCone = camera.getCosCone();
    const scaleFactor = clamp((zoomRatio - 3.2) / 6.8, 0.52, 1.35);

    const tiltT = smoothstep(0.04, 0.48, camera.getTiltRad());
    const reliefAmp = 0.0055 + tiltT * 0.0060;

    if (this.roadsideNeedsElevBake) {
      if (this.elevFactorProbe) {
        this.buildRoadWagons();
      } else if (elevationBoostFn && this.rawRoadCorridors.length > 0) {
        const invAmp = 1 / Math.max(1e-5, reliefAmp);
        this.elevFactorProbe = (lon: number, lat: number): number =>
          elevationBoostFn(lon, lat) * invAmp;
        this.buildRoadWagons();
      }
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Living Farm Wagons & Merchant Carts gliding along winding road corridors
    if (this.roadWagons.length > 0 && zoomRatio >= 5.2) {
      ctx.globalAlpha = alpha * clamp((zoomRatio - 5.2) / 1.0, 0, 1);
      for (let i = 0; i < this.roadWagons.length; i++) {
        const w = this.roadWagons[i];
        const dot =
          w.centerVec[0] * camF[0] + w.centerVec[1] * camF[1] + w.centerVec[2] * camF[2];
        if (dot < cosCone) continue;

        const osc = animTimeSec * w.speed + w.phase;
        const u = 0.5 + 0.46 * Math.sin(osc);
        const dir = Math.cos(osc) >= 0 ? 1 : -1;

        const last = w.vecs.length - 1;
        const fIdx = clamp(u * last, 0, last - 1e-4);
        const seg = Math.floor(fIdx);
        const frac = fIdx - seg;

        const v0 = w.vecs[seg];
        const v1 = w.vecs[seg + 1];
        const vx = v0[0] + (v1[0] - v0[0]) * frac;
        const vy = v0[1] + (v1[1] - v0[1]) * frac;
        const vz = v0[2] + (v1[2] - v0[2]) * frac;
        const el = w.elevs[seg] + (w.elevs[seg + 1] - w.elevs[seg]) * frac;
        const boost = el * reliefAmp + 0.00052;

        const pos = camera.project3d(vx, vy, vz, boost);
        if (!pos) continue;
        if (pos[0] < -16 || pos[0] > width + 16 || pos[1] < -16 || pos[1] > height + 16) continue;

        const pA = camera.project3d(v0[0], v0[1], v0[2], w.elevs[seg] * reliefAmp + 0.00052);
        const pB = camera.project3d(v1[0], v1[1], v1[2], w.elevs[seg + 1] * reliefAmp + 0.00052);
        const ang =
          pA && pB ? Math.atan2((pB[1] - pA[1]) * dir, (pB[0] - pA[0]) * dir) : 0;

        this.drawWagon(ctx, pos[0], pos[1], ang, scaleFactor * 0.82, w.isMerchant);
      }
      ctx.globalAlpha = alpha;
    }

    // 2. Coastal Sailing / Fishing Boats gliding offshore
    for (let i = 0; i < this.boatTracks.length; i++) {
      const b = this.boatTracks[i];
      const dot =
        b.centerVec[0] * camF[0] + b.centerVec[1] * camF[1] + b.centerVec[2] * camF[2];
      if (dot < cosCone) continue;

      const pA = camera.project3d(b.vecA[0], b.vecA[1], b.vecA[2], 0.0004);
      const pB = camera.project3d(b.vecB[0], b.vecB[1], b.vecB[2], 0.0004);
      if (!pA || !pB) continue;

      const wave = Math.sin(animTimeSec * 0.14 + b.phase);
      const u = 0.5 + 0.46 * wave;
      const dir = Math.cos(animTimeSec * 0.14 + b.phase) >= 0 ? 1 : -1;
      const bx = pA[0] + (pB[0] - pA[0]) * u;
      const by = pA[1] + (pB[1] - pA[1]) * u;
      if (bx < -24 || bx > width + 24 || by < -24 || by > height + 24) continue;

      const heading = Math.atan2((pB[1] - pA[1]) * dir, (pB[0] - pA[0]) * dir);
      this.drawCoastalBoat(
        ctx,
        bx,
        by,
        heading,
        scaleFactor * b.size,
        b.isMerchant,
        animTimeSec + b.phase,
      );
    }

    ctx.restore();
  }

  private drawWagon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    s: number,
    isMerchant: boolean,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const wLen = (isMerchant ? 3.5 : 2.9) * s;
    const wWid = (isMerchant ? 1.9 : 1.65) * s;
    ctx.fillStyle = 'rgba(24, 18, 12, 0.30)';
    ctx.fillRect(-wLen * 0.5 + 0.35 * s, -wWid * 0.4 + 0.45 * s, wLen, wWid);
    ctx.fillStyle = '#5a3a22';
    ctx.beginPath();
    ctx.ellipse(wLen * 0.68, 0, 0.8 * s, 0.48 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isMerchant ? '#eed9a4' : '#f4ecd8';
    ctx.strokeStyle = '#5a432c';
    ctx.lineWidth = 0.55;
    ctx.fillRect(-wLen * 0.5, -wWid * 0.5, wLen, wWid);
    ctx.strokeRect(-wLen * 0.5, -wWid * 0.5, wLen, wWid);
    ctx.restore();
  }

  private drawCoastalBoat(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    heading: number,
    s: number,
    isMerchant: boolean,
    t: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    const wakeLen = (isMerchant ? 6.5 : 4.8) * s;
    const dx = -Math.cos(heading);
    const dy = -Math.sin(heading);
    const px = -dy;
    const py = dx;
    ctx.strokeStyle = 'rgba(210, 238, 246, 0.42)';
    ctx.lineWidth = Math.max(0.55, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dx * wakeLen + px * 1.9 * s, dy * wakeLen + py * 1.9 * s);
    ctx.moveTo(0, 0);
    ctx.lineTo(dx * wakeLen - px * 1.9 * s, dy * wakeLen - py * 1.9 * s);
    ctx.stroke();

    const bob = Math.sin(t * 2.1) * 0.45 * s;
    ctx.translate(0, bob);

    const hullHalf = (isMerchant ? 3.2 : 2.3) * s;
    ctx.fillStyle = '#4e3320';
    ctx.beginPath();
    ctx.moveTo(-hullHalf, 0);
    ctx.lineTo(hullHalf, 0);
    ctx.lineTo(hullHalf * 0.68, 1.6 * s);
    ctx.lineTo(-hullHalf * 0.68, 1.6 * s);
    ctx.closePath();
    ctx.fill();

    const sailH = (isMerchant ? 5.6 : 4.2) * s;
    ctx.fillStyle = '#f8f2e2';
    ctx.strokeStyle = 'rgba(72, 58, 42, 0.55)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(0, -sailH);
    ctx.quadraticCurveTo(2.6 * s, -sailH * 0.45, 0.5 * s, -0.3 * s);
    ctx.lineTo(-1.2 * s, -0.3 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}
