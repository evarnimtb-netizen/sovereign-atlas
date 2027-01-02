import type { CampSmokeSource } from './campRenderer.ts';

const DEG2RAD = Math.PI / 180;

export interface AmbientCitySource {
  lon: number;
  lat: number;
  vec3: [number, number, number];
  development: number;
  isIndustrial: boolean;
}

interface CorridorWaypoint {
  lon: number;
  lat: number;
  x: number;
  y: number;
  z: number;
}

interface AmbientCorridor {
  kind: 'ship' | 'caravan';
  waypoints: CorridorWaypoint[];
  segCount: number;
  agentCount: number;
  speed: number;
  seed: number;
}

interface SmokeParticle {
  active: boolean;
  lon: number;
  lat: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  isDark: boolean;
}

function toUnitVec(lonDeg: number, latDeg: number): CorridorWaypoint {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return {
    lon: lonDeg,
    lat: latDeg,
    x: cl * Math.cos(lon),
    y: cl * Math.sin(lon),
    z: Math.sin(lat),
  };
}

function makeCorridor(
  kind: 'ship' | 'caravan',
  coords: ReadonlyArray<readonly [number, number]>,
  agentCount: number,
  speed: number,
  seed: number,
): AmbientCorridor {
  const waypoints = coords.map(([lon, lat]) => toUnitVec(lon, lat));
  return {
    kind,
    waypoints,
    segCount: Math.max(1, waypoints.length - 1),
    agentCount,
    speed,
    seed,
  };
}

// Curated global maritime lanes (stay strictly over open ocean water!)
const MARITIME_CORRIDORS: readonly AmbientCorridor[] = [
  // North Atlantic Merchant Route
  makeCorridor('ship', [[-9.5, 42.0], [-22.0, 44.5], [-40.0, 45.0], [-58.0, 41.5], [-70.5, 40.0]], 3, 0.011, 11),
  // Iberian–Caribbean Treasure Route
  makeCorridor('ship', [[-10.2, 36.2], [-18.5, 29.0], [-36.0, 23.0], [-56.0, 19.5], [-71.0, 18.8]], 3, 0.010, 23),
  // Mediterranean Trunk Lane
  makeCorridor('ship', [[-4.5, 36.0], [4.0, 38.2], [12.8, 37.8], [21.5, 35.8], [30.5, 33.4]], 2, 0.014, 37),
  // North Sea & Baltic Lane
  makeCorridor('ship', [[-2.5, 53.5], [3.5, 55.2], [8.5, 57.6], [14.5, 56.2], [20.5, 57.8]], 2, 0.013, 41),
  // Cape of Good Hope Route
  makeCorridor('ship', [[-14.0, 10.0], [-6.0, -6.0], [8.5, -24.0], [18.5, -36.5], [34.0, -32.0]], 2, 0.009, 53),
  // Indian Ocean Spice Route
  makeCorridor('ship', [[44.5, 11.8], [58.0, 13.5], [70.0, 10.5], [82.0, 5.5], [96.5, 3.8]], 2, 0.011, 67),
  // South China Sea & Japan Lane
  makeCorridor('ship', [[106.0, 2.0], [112.5, 10.5], [118.0, 20.5], [126.0, 28.0], [136.0, 33.5]], 2, 0.012, 79),
  // Manila Galleon Pacific Track
  makeCorridor('ship', [[128.0, 16.5], [150.0, 22.0], [175.0, 26.5], [-160.0, 28.0], [-132.0, 24.0], [-110.0, 19.5]], 2, 0.007, 97),
];

// Curated iconic overland caravan corridors (Silk Road, Sahara, Great Plains, Andes, Steppe)
const CARAVAN_CORRIDORS: readonly AmbientCorridor[] = [
  // Silk Road (Persia -> Samarkand -> Tarim -> Chang'an)
  makeCorridor('caravan', [[48.0, 35.8], [58.0, 38.2], [67.0, 39.6], [76.0, 39.4], [87.0, 40.5], [98.0, 39.2], [108.8, 34.4]], 3, 0.0085, 101),
  // Trans-Saharan Salt & Gold Caravan
  makeCorridor('caravan', [[-5.0, 32.0], [-3.0, 25.0], [-1.0, 18.0], [4.5, 15.0], [12.5, 16.5], [19.5, 22.0], [28.0, 26.0]], 2, 0.0075, 113),
  // Anatolian–Mesopotamian Royal Road
  makeCorridor('caravan', [[29.5, 39.8], [34.5, 38.8], [39.5, 36.8], [44.2, 33.4]], 2, 0.011, 127),
  // Eurasian Steppe Trail
  makeCorridor('caravan', [[38.0, 47.8], [49.0, 48.5], [60.0, 49.0], [72.0, 47.8], [84.0, 46.5]], 2, 0.008, 139),
  // Great Plains Bison & Fur Trail
  makeCorridor('caravan', [[-94.0, 38.5], [-99.5, 40.2], [-104.5, 41.0], [-109.0, 42.5]], 2, 0.0095, 149),
  // Andean Qhapaq Ñan
  makeCorridor('caravan', [[-77.0, -4.5], [-76.0, -10.5], [-72.0, -15.5], [-68.0, -21.0], [-67.5, -28.0]], 2, 0.008, 163),
];

const MAX_SMOKE_PARTICLES = 156;
const CLOUD_RIBBON_COUNT = 10;

interface OrbitalCloudWisp {
  lon: number;
  lat: number;
  speedDegPerSec: number;
  rx: number;
  ry: number;
  alpha: number;
  tilt: number;
}

/**
 * Lightweight, strictly frustum-culled, zero-alloc Living 3D World Ambient FX layer:
 *  - Soft rising chimney smoke & camp forge wisps (throttled during fast drag & low quality)
 *  - Roaming trade ship hulls along iconic maritime corridors
 *  - Tiny swaying caravan dots along iconic overland routes (Silk Road, Sahara, Great Plains, Andes)
 *  - Ultra-subtle high-altitude orbital cloud veil (alpha <= 0.11, fading out at close diorama zoom)
 *  - Subtle warm city dusk/night glow dots complementing WebGL2 LANTERN_VS
 */
export class GlobeAmbient {
  private citySources: AmbientCitySource[] = [];
  private campSources: readonly CampSmokeSource[] = [];
  private readonly smokePool: SmokeParticle[];
  private smokeCursor = 0;
  private spawnAccum = 0;
  private readonly cloudWisps: OrbitalCloudWisp[];
  private lastTimeSec = 0;
  private readonly scratchVec: [number, number, number] = [0, 0, 0];

  constructor() {
    this.smokePool = Array.from({ length: MAX_SMOKE_PARTICLES }, () => ({
      active: false,
      lon: 0,
      lat: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1,
      size: 2,
      isDark: false,
    }));

    // Deterministic delicate orbital wisps (ultra-subtle <= 0.10 alpha)
    this.cloudWisps = [];
    for (let i = 0; i < CLOUD_RIBBON_COUNT; i++) {
      this.cloudWisps.push({
        lon: ((i * 73.5) % 360) - 180,
        lat: -48 + ((i * 29.7) % 104),
        speedDegPerSec: 0.42 + (i % 4) * 0.14,
        rx: 28 + (i % 3) * 14,
        ry: 8 + (i % 4) * 3.2,
        alpha: 0.055 + (i % 3) * 0.02,
        tilt: ((i % 5) - 2) * 0.12,
      });
    }
  }

  setCitySources(sources: AmbientCitySource[]): void {
    this.citySources = sources;
  }

  setCampSources(sources: readonly CampSmokeSource[]): void {
    this.campSources = sources;
  }

  private sampleCorridor(
    corridor: AmbientCorridor,
    tRaw: number,
    outLonLat: { lon: number; lat: number },
    outNext: { lon: number; lat: number },
  ): boolean {
    const ping = tRaw % 2;
    const u = ping <= 1 ? ping : 2 - ping;
    const scaled = u * corridor.segCount;
    const idx = Math.min(corridor.segCount - 1, Math.floor(scaled));
    const localT = scaled - idx;
    const a = corridor.waypoints[idx];
    const b = corridor.waypoints[idx + 1];

    // Linear wrap-safe interpolation (antimeridian aware)
    let dLon = b.lon - a.lon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    let lon = a.lon + dLon * localT;
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
    const lat = a.lat + (b.lat - a.lat) * localT;
    outLonLat.lon = lon;
    outLonLat.lat = lat;

    // Slight lookahead for heading tangent
    const dt = ping <= 1 ? 0.015 : -0.015;
    let nLon = lon + dLon * dt;
    if (nLon > 180) nLon -= 360;
    if (nLon < -180) nLon += 360;
    outNext.lon = nLon;
    outNext.lat = lat + (b.lat - a.lat) * dt;

    // Unit vector for cheap frustum check
    const rLon = lon * DEG2RAD;
    const rLat = lat * DEG2RAD;
    const cl = Math.cos(rLat);
    this.scratchVec[0] = cl * Math.cos(rLon);
    this.scratchVec[1] = cl * Math.sin(rLon);
    this.scratchVec[2] = Math.sin(rLat);
    return true;
  }

  private readonly tmpA = { lon: 0, lat: 0 };
  private readonly tmpB = { lon: 0, lat: 0 };

  draw(
    ctx: CanvasRenderingContext2D,
    camVec: readonly [number, number, number],
    cosCone: number,
    zoomRatio: number,
    width: number,
    height: number,
    timeSec: number,
    dayNightPhase: number,
    techLevel: number,
    lensActive: boolean,
    fastSpin: boolean,
    ambientLevel: 'off' | 'light' | 'full',
    projectLonLat: (lon: number, lat: number) => [number, number] | null,
  ): void {
    const dt = this.lastTimeSec > 0 ? Math.min(0.12, Math.max(0, timeSec - this.lastTimeSec)) : 0.016;
    this.lastTimeSec = timeSec;

    if (ambientLevel === 'off' || lensActive) return;

    const cx = camVec[0];
    const cy = camVec[1];
    const cz = camVec[2];
    const isFull = ambientLevel === 'full';
    const nightT = Math.max(0, Math.min(1, (dayNightPhase - 0.16) * 1.45));

    // 1. Subtle drifting high-altitude orbital cloud veil (strictly overview/orbital zoom, alpha <= 0.11)
    if (zoomRatio < 3.6 && !fastSpin) {
      const fadeOut = Math.max(0, Math.min(1, 1 - (zoomRatio - 1.8) / 1.7));
      if (fadeOut > 0.04) {
        const count = isFull ? this.cloudWisps.length : Math.ceil(this.cloudWisps.length * 0.5);
        ctx.save();
        for (let i = 0; i < count; i++) {
          const cw = this.cloudWisps[i];
          const lon = (((cw.lon + timeSec * cw.speedDegPerSec + 180) % 360) + 360) % 360 - 180;
          const rLon = lon * DEG2RAD;
          const rLat = cw.lat * DEG2RAD;
          const cl = Math.cos(rLat);
          const dot = cl * Math.cos(rLon) * cx + cl * Math.sin(rLon) * cy + Math.sin(rLat) * cz;
          if (dot < cosCone) continue;
          const pt = projectLonLat(lon, cw.lat);
          if (!pt) continue;
          const rx = cw.rx * zoomRatio * 1.45;
          const ry = cw.ry * zoomRatio * 1.45;
          if (pt[0] + rx < 0 || pt[0] - rx > width || pt[1] + ry < 0 || pt[1] - ry > height) continue;

          const a = Math.min(0.11, cw.alpha * fadeOut * (1 - nightT * 0.48));
          ctx.save();
          ctx.translate(pt[0], pt[1]);
          ctx.rotate(cw.tilt);
          ctx.fillStyle = nightT > 0.45
            ? `rgba(178, 198, 228, ${a})`
            : `rgba(246, 249, 252, ${a})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(rx * 0.34, -ry * 0.22, rx * 0.58, ry * 0.66, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // 2. Warm glowing city dusk/night ambient lanterns (complements WebGL2 LANTERN_VS worldwide!)
    if (nightT > 0.06 && zoomRatio >= 1.6 && this.citySources.length > 0 && !fastSpin) {
      const limit = isFull ? this.citySources.length : Math.min(60, this.citySources.length);
      const glowR = zoomRatio < 3.5 ? 4.2 : Math.min(8.5, 3.0 + zoomRatio * 0.42);
      ctx.save();
      for (let i = 0; i < limit; i++) {
        const s = this.citySources[i];
        const dot = s.vec3[0] * cx + s.vec3[1] * cy + s.vec3[2] * cz;
        if (dot < cosCone) continue;
        const pt = projectLonLat(s.lon, s.lat);
        if (!pt || pt[0] < -12 || pt[0] > width + 12 || pt[1] < -12 || pt[1] > height + 12) continue;

        const devBoost = Math.max(0.45, Math.min(1.25, 0.55 + s.development * 0.22));
        const a = nightT * 0.34 * devBoost;
        ctx.fillStyle = `rgba(255, 184, 78, ${a * 0.42})`;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], glowR * devBoost, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 232, 162, ${Math.min(0.88, a * 1.45)})`;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], Math.max(1.2, glowR * 0.28 * devBoost), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Roaming trade ships & desert/steppe caravans (frustum-culled, tiny crisp icons!)
    if (!fastSpin && zoomRatio >= 1.4) {
      const isSteam = techLevel >= 2;
      ctx.save();
      this.drawCorridors(ctx, MARITIME_CORRIDORS, cx, cy, cz, cosCone, zoomRatio, width, height, timeSec, isFull, isSteam, projectLonLat);
      if (zoomRatio >= 1.75) {
        this.drawCorridors(ctx, CARAVAN_CORRIDORS, cx, cy, cz, cosCone, zoomRatio, width, height, timeSec, isFull, false, projectLonLat);
      }
      ctx.restore();
    }

    // 4. Rising chimney smoke & camp forge wisps (skipped during fast drag & far zoom!)
    if (!fastSpin && zoomRatio >= 3.4) {
      this.updateAndDrawSmoke(ctx, cx, cy, cz, cosCone, zoomRatio, width, height, dt, isFull, nightT, projectLonLat);
    }
  }

  private drawCorridors(
    ctx: CanvasRenderingContext2D,
    corridors: readonly AmbientCorridor[],
    cx: number,
    cy: number,
    cz: number,
    cosCone: number,
    zoomRatio: number,
    width: number,
    height: number,
    timeSec: number,
    isFull: boolean,
    isSteam: boolean,
    projectLonLat: (lon: number, lat: number) => [number, number] | null,
  ): void {
    const scale = Math.max(0.72, Math.min(1.38, 0.68 + zoomRatio * 0.085));
    for (let c = 0; c < corridors.length; c++) {
      const cor = corridors[c];
      const nAgents = isFull ? cor.agentCount : Math.max(1, cor.agentCount - 1);
      for (let a = 0; a < nAgents; a++) {
        const phase = (a / nAgents) + (cor.seed * 0.13) + timeSec * cor.speed;
        this.sampleCorridor(cor, phase, this.tmpA, this.tmpB);
        const sv = this.scratchVec;
        if (sv[0] * cx + sv[1] * cy + sv[2] * cz < cosCone) continue;
        const p0 = projectLonLat(this.tmpA.lon, this.tmpA.lat);
        if (!p0 || p0[0] < -16 || p0[0] > width + 16 || p0[1] < -16 || p0[1] > height + 16) continue;
        const p1 = projectLonLat(this.tmpB.lon, this.tmpB.lat);
        const ang = p1 ? Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) : 0;

        ctx.save();
        ctx.translate(p0[0], p0[1]);
        ctx.rotate(ang);

        if (cor.kind === 'ship') {
          // Delicate white foam wake V-line
          ctx.strokeStyle = 'rgba(226, 242, 248, 0.42)';
          ctx.lineWidth = 0.85 * scale;
          ctx.beginPath();
          ctx.moveTo(-2.2 * scale, 0);
          ctx.lineTo(-8.5 * scale, -2.6 * scale);
          ctx.moveTo(-2.2 * scale, 0);
          ctx.lineTo(-8.5 * scale, 2.6 * scale);
          ctx.stroke();

          // Tiny crisp wooden hull
          ctx.fillStyle = isSteam ? '#2e343c' : '#583820';
          ctx.beginPath();
          ctx.moveTo(4.6 * scale, 0);
          ctx.lineTo(1.4 * scale, 1.8 * scale);
          ctx.lineTo(-4.0 * scale, 1.4 * scale);
          ctx.lineTo(-4.0 * scale, -1.4 * scale);
          ctx.lineTo(1.4 * scale, -1.8 * scale);
          ctx.closePath();
          ctx.fill();

          if (isSteam) {
            // Subtle ironclad steamer funnel & puff
            ctx.fillStyle = '#c85a3b';
            ctx.fillRect(-1.2 * scale, -1.0 * scale, 2.2 * scale, 2.0 * scale);
            ctx.fillStyle = 'rgba(218, 224, 232, 0.45)';
            ctx.beginPath();
            ctx.arc(-4.2 * scale, 0, 1.6 * scale, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Billowing cream triangular canvas sail
            ctx.fillStyle = '#f6eedb';
            ctx.beginPath();
            ctx.moveTo(1.5 * scale, 0);
            ctx.quadraticCurveTo(0.2 * scale, -4.4 * scale, -2.0 * scale, -3.4 * scale);
            ctx.lineTo(-1.2 * scale, 0);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          // Tiny overland caravan train (3 swaying pack dots + shadow)
          for (let d = 0; d < 3; d++) {
            const ox = (1 - d) * 3.1 * scale;
            const oy = Math.sin(timeSec * 3.4 + d * 1.4 + cor.seed) * 0.45 * scale;
            ctx.fillStyle = 'rgba(26, 18, 12, 0.34)';
            ctx.beginPath();
            ctx.ellipse(ox, oy + 0.9 * scale, 1.35 * scale, 0.7 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = d === 0 ? '#d8b46e' : '#f1e5cb';
            ctx.beginPath();
            ctx.arc(ox, oy, (d === 0 ? 1.35 : 1.05) * scale, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }
  }

  private updateAndDrawSmoke(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    cz: number,
    cosCone: number,
    zoomRatio: number,
    width: number,
    height: number,
    dt: number,
    isFull: boolean,
    nightT: number,
    projectLonLat: (lon: number, lat: number) => [number, number] | null,
  ): void {
    const pool = this.smokePool;
    const spawnRate = isFull ? 10 : 5;
    this.spawnAccum += dt * spawnRate;

    // Spawn wisps over visible camps (highest priority!) & high-dev cities
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1;
      let spawned = false;

      if (this.campSources.length > 0 && (this.smokeCursor & 1) === 0) {
        const cs = this.campSources[this.smokeCursor % this.campSources.length];
        if (cs.isActive && cs.vec3[0] * cx + cs.vec3[1] * cy + cs.vec3[2] * cz >= cosCone) {
          this.emitSmoke(cs.lon, cs.lat, cs.forgeLevel > 0 ? 2.4 + cs.forgeLevel * 0.35 : 2.1, cs.forgeLevel >= 3);
          spawned = true;
        }
      }
      if (!spawned && this.citySources.length > 0) {
        const startIdx = (this.smokeCursor * 7) % this.citySources.length;
        for (let k = 0; k < 6; k++) {
          const s = this.citySources[(startIdx + k) % this.citySources.length];
          if (s.vec3[0] * cx + s.vec3[1] * cy + s.vec3[2] * cz < cosCone) continue;
          this.emitSmoke(s.lon, s.lat, s.isIndustrial ? 2.8 : 2.0, s.isIndustrial);
          break;
        }
      }
      this.smokeCursor = (this.smokeCursor + 1) % 10000;
    }

    const alphaZoom = Math.max(0, Math.min(1, (zoomRatio - 3.4) / 2.6));
    const zoomScale = Math.max(0.75, Math.min(1.65, 0.72 + zoomRatio * 0.055));

    ctx.save();
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const u = p.age / p.life;
      const pt = projectLonLat(p.lon, p.lat);
      if (!pt) continue;
      const sx = pt[0] + p.vx * p.age * 9.0 * zoomScale;
      const sy = pt[1] - p.vy * p.age * 13.5 * zoomScale;
      if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;

      const fade = Math.sin(u * Math.PI) * (1 - u * 0.35) * alphaZoom;
      const r = (p.size + u * 4.6) * zoomScale;
      const alpha = fade * (p.isDark ? 0.24 : 0.20) * (1 - nightT * 0.32);
      if (alpha < 0.015) continue;

      ctx.fillStyle = p.isDark
        ? `rgba(74, 72, 70, ${alpha})`
        : nightT > 0.45
          ? `rgba(182, 186, 198, ${alpha})`
          : `rgba(238, 234, 224, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private emitSmoke(lon: number, lat: number, size: number, isDark: boolean): void {
    const p = this.smokePool[this.smokeCursor % this.smokePool.length];
    p.active = true;
    p.lon = lon;
    p.lat = lat;
    p.vx = 0.28 + ((this.smokeCursor * 17) % 10) * 0.045;
    p.vy = 0.85 + ((this.smokeCursor * 29) % 10) * 0.06;
    p.vz = 0;
    p.age = 0;
    p.life = 2.6 + ((this.smokeCursor * 13) % 10) * 0.18;
    p.size = size;
    p.isDark = isDark;
  }
}
