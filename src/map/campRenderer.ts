import type { StateNode } from '../types/map.ts';
import type { CampView } from '../types/worldLife.ts';

const DEG2RAD = Math.PI / 180;
const CAMP_LABEL_FONT = '600 9px "Source Sans 3", system-ui, sans-serif';
const CAMP_BADGE_FONT = '700 8px "Source Code Pro", monospace';

interface CampAnchor {
  view: CampView;
  lon: number;
  lat: number;
  vec3: [number, number, number];
  r: number;
  g: number;
  b: number;
  colorCss: string;
  darkCss: string;
  lightCss: string;
  screenX: number;
  screenY: number;
  hitRadius: number;
  visible: boolean;
}

export interface CampSmokeSource {
  lon: number;
  lat: number;
  vec3: [number, number, number];
  forgeLevel: number;
  isActive: boolean;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 196;
    const g = parseInt(clean[1] + clean[1], 16) || 148;
    const b = parseInt(clean[2] + clean[2], 16) || 72;
    return [r, g, b];
  }
  const n = parseInt(clean.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [196, 148, 72];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function toVec3(lonDeg: number, latDeg: number): [number, number, number] {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cl = Math.cos(lat);
  return [cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)];
}

/**
 * Lightweight, frustum-culled, zero-allocation 3D-projected Upgradeable Camp Diorama renderer.
 * Scales visually across all 6 CampView modules (`modules[0..5]`, each `0..=5`):
 *  - 0 Command Pavilion: central royal yurt/tent growing taller with finial pennant
 *  - 1 Forage & Stables: timber corral, covered wagon & grazing silhouettes
 *  - 2 Mobile Forge: flickering warm amber brazier glow & tiny chimney stack
 *  - 3 Scribe Archive: scholar lantern tent & brass astrolabe tripod
 *  - 4 Merchant Bazaars: colorful striped market awnings & cargo crates
 *  - 5 War Banner: fluttering faction-colored standard scaled by level & renown
 */
export class CampRenderer {
  private readonly stateById: Map<number, StateNode>;
  private readonly anchors: CampAnchor[] = [];
  private readonly smokeSources: CampSmokeSource[] = [];
  private hoveredCountryId = -1;

  constructor(states: readonly StateNode[]) {
    this.stateById = new Map(states.map((s) => [s.id, s]));
  }

  setCamps(camps: readonly CampView[]): void {
    this.anchors.length = 0;
    this.smokeSources.length = 0;
    if (!camps || camps.length === 0) return;

    // Group offsets gently if multiple camps occupy the same host state
    const hostCount = new Map<number, number>();
    for (let i = 0; i < camps.length; i++) {
      const c = camps[i];
      const st = this.stateById.get(c.hostStateId);
      if (!st) continue;

      const slot = hostCount.get(c.hostStateId) ?? 0;
      hostCount.set(c.hostStateId, slot + 1);

      // Deterministic gentle offset away from the state's capital roof
      const seed = (Math.imul(c.countryId | 0, 2654435761) >>> 0) % 360;
      const angle = (seed + slot * 97) * DEG2RAD;
      const distDeg = 0.28 + (slot % 3) * 0.16;
      const cosLat = Math.max(0.32, Math.cos(st.lat * DEG2RAD));
      const lon = st.lon + (Math.cos(angle) * distDeg) / cosLat;
      const lat = Math.max(-82, Math.min(82, st.lat + Math.sin(angle) * distDeg * 0.72));
      const vec3 = toVec3(lon, lat);

      const [r, g, b] = parseHexRgb(c.colorHex || '#c89b4b');
      const colorCss = `rgb(${r},${g},${b})`;
      const darkCss = `rgb(${clamp255(r * 0.56)},${clamp255(g * 0.54)},${clamp255(b * 0.50)})`;
      const lightCss = `rgb(${clamp255(r + (255 - r) * 0.42)},${clamp255(g + (255 - g) * 0.42)},${clamp255(b + (255 - b) * 0.42)})`;

      this.anchors.push({
        view: c,
        lon,
        lat,
        vec3,
        r,
        g,
        b,
        colorCss,
        darkCss,
        lightCss,
        screenX: 0,
        screenY: 0,
        hitRadius: 16,
        visible: false,
      });

      this.smokeSources.push({
        lon,
        lat,
        vec3,
        forgeLevel: Math.max(0, Math.min(5, c.modules[2] ?? 0)),
        isActive: true,
      });
    }
  }

  hasCamps(): boolean {
    return this.anchors.length > 0;
  }

  getCampCount(): number {
    return this.anchors.length;
  }

  getSmokeSources(): readonly CampSmokeSource[] {
    return this.smokeSources;
  }

  setHoveredCountryId(countryId: number): void {
    this.hoveredCountryId = countryId;
  }

  /** Non-blocking screen-space hit test against last-drawn visible camps. */
  hitTestCamp(screenX: number, screenY: number): CampView | null {
    let best: CampAnchor | null = null;
    let bestDist2 = Infinity;
    for (let i = 0; i < this.anchors.length; i++) {
      const a = this.anchors[i];
      if (!a.visible) continue;
      const dx = screenX - a.screenX;
      const dy = screenY - (a.screenY - a.hitRadius * 0.35);
      const d2 = dx * dx + dy * dy;
      const r2 = a.hitRadius * a.hitRadius;
      if (d2 <= r2 && d2 < bestDist2) {
        bestDist2 = d2;
        best = a;
      }
    }
    return best ? best.view : null;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camVec: readonly [number, number, number],
    cosCone: number,
    zoomRatio: number,
    width: number,
    height: number,
    timeSec: number,
    lensActive: boolean,
    projectLonLat: (lon: number, lat: number) => [number, number] | null,
    fastSpin: boolean,
    dayNightPhase: number,
  ): void {
    const anchors = this.anchors;
    if (anchors.length === 0 || lensActive) {
      for (let i = 0; i < anchors.length; i++) anchors[i].visible = false;
      return;
    }

    const cx = camVec[0];
    const cy = camVec[1];
    const cz = camVec[2];
    const nightBoost = Math.max(0, Math.min(1, (dayNightPhase - 0.15) * 1.4));
    const isFar = zoomRatio < 2.2;
    const isMid = !isFar && zoomRatio < 4.5;
    const scale = isFar
      ? Math.max(0.68, Math.min(0.95, 0.58 + zoomRatio * 0.16))
      : isMid
        ? Math.max(0.75, Math.min(1.05, 0.62 + zoomRatio * 0.10))
        : Math.max(0.85, Math.min(1.48, 0.72 + zoomRatio * 0.055));

    ctx.save();
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const dot = a.vec3[0] * cx + a.vec3[1] * cy + a.vec3[2] * cz;
      if (dot < cosCone) {
        a.visible = false;
        continue;
      }
      const pt = projectLonLat(a.lon, a.lat);
      if (!pt) {
        a.visible = false;
        continue;
      }
      const sx = pt[0];
      const sy = pt[1];
      if (sx < -42 || sx > width + 42 || sy < -48 || sy > height + 42) {
        a.visible = false;
        continue;
      }

      a.screenX = sx;
      a.screenY = sy;
      a.visible = true;
      a.hitRadius = isFar ? 11 : isMid ? 15 : Math.round(22 * scale);

      const hovered = a.view.countryId === this.hoveredCountryId;

      if (isFar) {
        this.drawFarMarker(ctx, sx, sy, a, scale, hovered, timeSec, fastSpin);
      } else if (isMid) {
        this.drawMidCamp(ctx, sx, sy, a, scale, hovered, timeSec, fastSpin, nightBoost);
      } else {
        this.drawDioramaCamp(ctx, sx, sy, a, scale, hovered, timeSec, fastSpin, nightBoost, zoomRatio);
      }
    }
    ctx.restore();
  }

  private drawFarMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    a: CampAnchor,
    scale: number,
    hovered: boolean,
    timeSec: number,
    fastSpin: boolean,
  ): void {
    const r = (hovered ? 7.8 : 6.4) * scale;
    const pulse = fastSpin ? 0 : Math.sin(timeSec * 2.4 + a.view.countryId) * 0.5 + 0.5;

    ctx.save();
    ctx.translate(x, y);

    // Subtle ground ring
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.2 + pulse * 1.4, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${a.r},${a.g},${a.b},${hovered ? 0.34 : 0.16})`;
    ctx.fill();

    // Circular medallion
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1510';
    ctx.fill();
    ctx.lineWidth = hovered ? 2.0 : 1.4;
    ctx.strokeStyle = a.lightCss;
    ctx.stroke();

    // Tiny iconic tent silhouette inside medallion
    ctx.fillStyle = '#f2e6cf';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.58);
    ctx.lineTo(r * 0.56, r * 0.42);
    ctx.lineTo(-r * 0.56, r * 0.42);
    ctx.closePath();
    ctx.fill();

    // Tiny dark doorway
    ctx.fillStyle = a.darkCss;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.05);
    ctx.lineTo(r * 0.18, r * 0.42);
    ctx.lineTo(-r * 0.18, r * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawMidCamp(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    a: CampAnchor,
    scale: number,
    hovered: boolean,
    timeSec: number,
    fastSpin: boolean,
    nightBoost: number,
  ): void {
    const mods = a.view.modules;
    const pavLv = mods[0] ?? 0;
    const forgeLv = mods[2] ?? 0;
    const banLv = mods[5] ?? 0;

    ctx.save();
    ctx.translate(x, y);

    // Contact shadow ellipse
    ctx.beginPath();
    ctx.ellipse(0, 2 * scale, 12.5 * scale, 5.2 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = hovered ? 'rgba(242, 208, 122, 0.34)' : 'rgba(18, 12, 8, 0.42)';
    ctx.fill();

    // Forge amber glow if built
    if (forgeLv > 0) {
      const flick = fastSpin ? 0.85 : 0.72 + Math.sin(timeSec * 8.5 + a.view.countryId * 1.7) * 0.22;
      const gr = (5.0 + forgeLv * 0.8) * scale;
      ctx.fillStyle = `rgba(255, 146, 48, ${(0.34 + nightBoost * 0.42) * flick})`;
      ctx.beginPath();
      ctx.arc(6.5 * scale, 0.2 * scale, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Secondary flank tents
    if ((mods[1] ?? 0) > 0 || (mods[3] ?? 0) > 0) {
      ctx.fillStyle = '#ddd0b7';
      ctx.beginPath();
      ctx.moveTo(-6.5 * scale, -5.2 * scale);
      ctx.lineTo(-2.5 * scale, 1.5 * scale);
      ctx.lineTo(-10.5 * scale, 1.5 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(26, 18, 12, 0.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Central pavilion silhouette
    const h = (8.5 + pavLv * 1.1) * scale;
    const w = (6.8 + pavLv * 0.55) * scale;
    ctx.fillStyle = '#efe2c7';
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(w, 2 * scale);
    ctx.lineTo(-w, 2 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#241911';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Colored faction awning trim
    ctx.fillStyle = a.colorCss;
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(w * 0.56, -h * 0.36);
    ctx.lineTo(-w * 0.56, -h * 0.36);
    ctx.closePath();
    ctx.fill();

    // Waving war banner
    const poleH = (13.5 + banLv * 1.5) * scale;
    const wave = fastSpin ? 0 : Math.sin(timeSec * 4.4 + x * 0.04) * 1.4 * scale;
    ctx.strokeStyle = '#3b2818';
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(3.5 * scale, 1 * scale);
    ctx.lineTo(3.5 * scale, -poleH);
    ctx.stroke();

    const fw = (7.5 + banLv * 1.1) * scale;
    const fh = (4.6 + banLv * 0.5) * scale;
    ctx.fillStyle = a.colorCss;
    ctx.beginPath();
    ctx.moveTo(3.5 * scale, -poleH + 1 * scale);
    ctx.quadraticCurveTo(3.5 * scale + fw * 0.5, -poleH + wave, 3.5 * scale + fw, -poleH + fh * 0.15 + wave * 0.8);
    ctx.lineTo(3.5 * scale + fw * 0.78, -poleH + fh * 0.5 + wave * 0.5);
    ctx.lineTo(3.5 * scale + fw, -poleH + fh + wave * 0.8);
    ctx.lineTo(3.5 * scale, -poleH + fh + 0.8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 14, 10, 0.8)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    if (hovered) {
      this.drawCampLabel(ctx, 0, -poleH - 9 * scale, a, 1.0);
    }

    ctx.restore();
  }

  private drawDioramaCamp(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    a: CampAnchor,
    scale: number,
    hovered: boolean,
    timeSec: number,
    fastSpin: boolean,
    nightBoost: number,
    zoomRatio: number,
  ): void {
    const mods = a.view.modules;
    const pavLv = Math.max(0, Math.min(5, mods[0] ?? 0));
    const stableLv = Math.max(0, Math.min(5, mods[1] ?? 0));
    const forgeLv = Math.max(0, Math.min(5, mods[2] ?? 0));
    const scribeLv = Math.max(0, Math.min(5, mods[3] ?? 0));
    const bazaarLv = Math.max(0, Math.min(5, mods[4] ?? 0));
    const banLv = Math.max(0, Math.min(5, mods[5] ?? 0));
    const s = scale;

    ctx.save();
    ctx.translate(x, y);

    // 1. Seated earthen camp clearing & contact shadow ellipse
    const groundR = (17 + (pavLv + stableLv + bazaarLv) * 0.9) * s;
    ctx.beginPath();
    ctx.ellipse(0, 2.5 * s, groundR, groundR * 0.44, 0, 0, Math.PI * 2);
    ctx.fillStyle = hovered ? 'rgba(235, 200, 118, 0.30)' : 'rgba(66, 52, 34, 0.36)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 2.5 * s, groundR * 0.82, groundR * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 14, 9, 0.28)';
    ctx.fill();

    // 2. Module 1 — Forage & Stables (left-rear timber corral, wagons & grazing dots)
    if (stableLv > 0) {
      const cx0 = -12.5 * s;
      const cy0 = -3.8 * s;
      const cw = (7.2 + stableLv * 1.1) * s;
      const ch = (3.6 + stableLv * 0.35) * s;

      // Timber corral rail
      ctx.strokeStyle = '#5c3e24';
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.ellipse(cx0, cy0, cw * 0.55, ch * 0.58, -0.1, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny grazing horse/pack silhouette cluster
      const horseCount = Math.min(4, 1 + Math.floor((stableLv + 1) * 0.65));
      ctx.fillStyle = '#3b2819';
      for (let h = 0; h < horseCount; h++) {
        const hx = cx0 + ((h - (horseCount - 1) * 0.5) * 2.3) * s;
        const hy = cy0 + ((h % 2) * 1.0 - 0.3) * s;
        ctx.beginPath();
        ctx.ellipse(hx, hy, 1.35 * s, 0.85 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Covered supply wagon when level >= 2
      if (stableLv >= 2) {
        const wx = cx0 - 2.6 * s;
        const wy = cy0 + 2.8 * s;
        ctx.fillStyle = '#5a3b20';
        ctx.fillRect(wx - 2.8 * s, wy - 1.1 * s, 5.6 * s, 2.0 * s);
        ctx.fillStyle = '#e7dac2';
        ctx.beginPath();
        ctx.arc(wx, wy - 1.1 * s, 2.7 * s, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = '#2d2015';
        ctx.lineWidth = 0.65 * s;
        ctx.stroke();
      }
    }

    // 3. Module 2 — Mobile Forge (right-rear chimney + warm flickering brazier glow)
    if (forgeLv > 0) {
      const fx = 11.8 * s;
      const fy = -2.8 * s;
      const flick = fastSpin ? 0.88 : 0.72 + Math.sin(timeSec * 9.3 + a.view.countryId * 2.1) * 0.24;

      // Ambient warm firelight pool on turf
      const glowR = (5.8 + forgeLv * 1.15) * s;
      ctx.fillStyle = `rgba(255, 134, 36, ${(0.28 + nightBoost * 0.42) * flick})`;
      ctx.beginPath();
      ctx.arc(fx, fy + 0.5 * s, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Stone forge base & tiny chimney growing with level
      const chH = (4.8 + forgeLv * 1.05) * s;
      ctx.fillStyle = '#48423d';
      ctx.fillRect(fx - 2.6 * s, fy - 2.6 * s, 5.2 * s, 3.6 * s);
      ctx.fillStyle = '#332f2b';
      ctx.fillRect(fx + 0.3 * s, fy - chH, 2.0 * s, chH - 0.5 * s);

      // Glowing hearth ember core
      ctx.fillStyle = flick > 0.82 ? '#ffd26b' : '#ff8c2c';
      ctx.beginPath();
      ctx.arc(fx - 0.8 * s, fy - 0.8 * s, (1.45 + forgeLv * 0.16) * s, 0, Math.PI * 2);
      ctx.fill();

      // Dark canvas awning over smithy when level >= 3
      if (forgeLv >= 3) {
        ctx.fillStyle = '#6c3424';
        ctx.beginPath();
        ctx.moveTo(fx - 3.6 * s, fy - 2.5 * s);
        ctx.lineTo(fx + 0.6 * s, fy - 4.4 * s);
        ctx.lineTo(fx + 1.1 * s, fy - 2.3 * s);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 4. Module 0 — Central Command Pavilion (ornate royal yurt/tent growing taller with finial pennant)
    const pW = (7.4 + pavLv * 0.72) * s;
    const pH = (9.6 + pavLv * 1.55) * s;
    const wallH = (2.8 + pavLv * 0.55) * s;

    // Shadow offset slightly SE
    ctx.beginPath();
    ctx.ellipse(1.8 * s, 2.4 * s, pW * 1.04, pW * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 10, 6, 0.36)';
    ctx.fill();

    // Drum / base walls (yurt wall cylinder)
    ctx.fillStyle = '#e7d9bd';
    ctx.beginPath();
    ctx.moveTo(-pW * 0.88, -wallH);
    ctx.lineTo(pW * 0.88, -wallH);
    ctx.lineTo(pW * 0.92, 1.8 * s);
    ctx.quadraticCurveTo(0, 4.4 * s, -pW * 0.92, 1.8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2d2015';
    ctx.lineWidth = 0.85 * s;
    ctx.stroke();

    // Decorative belly band in faction color
    ctx.fillStyle = a.colorCss;
    ctx.fillRect(-pW * 0.88, -wallH * 0.52, pW * 1.76, Math.max(1.2, 1.45 * s));

    // Dark recessed doorway arch
    ctx.fillStyle = '#2b1c12';
    ctx.beginPath();
    ctx.roundRect(-1.7 * s, -wallH * 0.82, 3.4 * s, wallH + 1.2 * s, 1.1 * s);
    ctx.fill();

    // Conical ornate tent canopy with shaded right facet
    ctx.fillStyle = '#f5ebda';
    ctx.beginPath();
    ctx.moveTo(0, -pH);
    ctx.quadraticCurveTo(pW * 0.52, -wallH * 1.85, pW * 1.04, -wallH);
    ctx.quadraticCurveTo(0, -wallH * 0.42, -pW * 1.04, -wallH);
    ctx.quadraticCurveTo(-pW * 0.52, -wallH * 1.85, 0, -pH);
    ctx.closePath();
    ctx.fill();

    // Faction-colored heraldic canopy stripes
    ctx.fillStyle = a.colorCss;
    ctx.beginPath();
    ctx.moveTo(0, -pH);
    ctx.lineTo(pW * 0.36, -wallH * 0.72);
    ctx.lineTo(-pW * 0.36, -wallH * 0.72);
    ctx.closePath();
    ctx.fill();

    // Right shadow facet for crisp 3D miniature shading
    ctx.fillStyle = 'rgba(30, 22, 16, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, -pH);
    ctx.quadraticCurveTo(pW * 0.52, -wallH * 1.85, pW * 1.04, -wallH);
    ctx.quadraticCurveTo(pW * 0.46, -wallH * 0.65, 0, -wallH * 0.68);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#24180f';
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.moveTo(0, -pH);
    ctx.quadraticCurveTo(pW * 0.52, -wallH * 1.85, pW * 1.04, -wallH);
    ctx.quadraticCurveTo(0, -wallH * 0.42, -pW * 1.04, -wallH);
    ctx.quadraticCurveTo(-pW * 0.52, -wallH * 1.85, 0, -pH);
    ctx.stroke();

    // Gold finial & tiny royal pennant at level >= 2
    ctx.fillStyle = '#e7be5d';
    ctx.beginPath();
    ctx.arc(0, -pH - 1.0 * s, (1.2 + pavLv * 0.14) * s, 0, Math.PI * 2);
    ctx.fill();
    if (pavLv >= 2) {
      const pw = fastSpin ? 0 : Math.sin(timeSec * 5.0 + a.view.countryId) * 1.0 * s;
      ctx.fillStyle = a.colorCss;
      ctx.beginPath();
      ctx.moveTo(0, -pH - 1.8 * s);
      ctx.lineTo(5.6 * s, -pH - 2.6 * s + pw);
      ctx.lineTo(4.0 * s, -pH - 0.8 * s + pw * 0.6);
      ctx.lineTo(0, -pH - 0.4 * s);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Module 3 — Scribe Archive (front-left scholar lantern tent + astrolabe tripod)
    if (scribeLv > 0) {
      const sx0 = -9.6 * s;
      const sy0 = 3.8 * s;
      const sw = (4.2 + scribeLv * 0.35) * s;
      const sh = (5.4 + scribeLv * 0.65) * s;

      ctx.fillStyle = '#314b6a';
      ctx.beginPath();
      ctx.moveTo(sx0, sy0 - sh);
      ctx.lineTo(sx0 + sw, sy0 + 0.6 * s);
      ctx.lineTo(sx0 - sw, sy0 + 0.6 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#192434';
      ctx.lineWidth = 0.75 * s;
      ctx.stroke();

      // Warm scholar lantern glow
      ctx.fillStyle = `rgba(255, 214, 118, ${0.42 + nightBoost * 0.46})`;
      ctx.beginPath();
      ctx.arc(sx0, sy0 - 0.5 * s, (1.4 + nightBoost * 1.6) * s, 0, Math.PI * 2);
      ctx.fill();

      // Tiny brass astrolabe tripod at level >= 2
      if (scribeLv >= 2) {
        const ax = sx0 - 4.2 * s;
        const ay = sy0 + 0.8 * s;
        ctx.strokeStyle = '#d8ae52';
        ctx.lineWidth = 0.85 * s;
        ctx.beginPath();
        ctx.moveTo(ax - 1.2 * s, ay + 1.0 * s);
        ctx.lineTo(ax, ay - 2.6 * s);
        ctx.lineTo(ax + 1.2 * s, ay + 1.0 * s);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ax, ay - 3.2 * s, 1.45 * s, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 6. Module 4 — Merchant Bazaars (front-right colorful striped market awnings & crates)
    if (bazaarLv > 0) {
      const bx0 = 8.4 * s;
      const by0 = 3.8 * s;
      const stallCount = bazaarLv >= 4 ? 2 : 1;
      for (let st = 0; st < stallCount; st++) {
        const ox = bx0 + st * 5.2 * s;
        const oy = by0 + st * 1.0 * s;
        // Timber posts
        ctx.strokeStyle = '#4e3520';
        ctx.lineWidth = 0.8 * s;
        ctx.beginPath();
        ctx.moveTo(ox - 2.6 * s, oy - 3.2 * s);
        ctx.lineTo(ox - 2.6 * s, oy + 1.0 * s);
        ctx.moveTo(ox + 2.6 * s, oy - 3.2 * s);
        ctx.lineTo(ox + 2.6 * s, oy + 1.0 * s);
        ctx.stroke();
        // Striped market awning
        ctx.fillStyle = st === 0 ? '#c85038' : '#d2a23b';
        ctx.fillRect(ox - 3.0 * s, oy - 4.0 * s, 6.0 * s, 2.0 * s);
        ctx.fillStyle = '#f5ead2';
        ctx.fillRect(ox - 1.2 * s, oy - 4.0 * s, 1.3 * s, 2.0 * s);
        ctx.fillRect(ox + 1.1 * s, oy - 4.0 * s, 1.1 * s, 2.0 * s);
        // Tiny wooden cargo crates
        ctx.fillStyle = '#8b6336';
        ctx.fillRect(ox - 1.9 * s, oy - 0.8 * s, 1.8 * s, 1.6 * s);
        ctx.fillStyle = '#a47944';
        ctx.fillRect(ox + 0.1 * s, oy - 0.5 * s, 1.6 * s, 1.3 * s);
      }
    }

    // 7. Module 5 — War Banner (tall waving faction-colored standard scaled by level & renown)
    const renownFactor = Math.max(0.75, Math.min(1.25, 0.78 + (a.view.renown / 100) * 0.45));
    const poleH = (16 + banLv * 2.1) * s * renownFactor;
    const bx = 4.8 * s;
    const by = 1.6 * s;
    const wave1 = fastSpin ? 0 : Math.sin(timeSec * 4.3 + x * 0.05) * 1.6 * s;
    const wave2 = fastSpin ? 0 : Math.cos(timeSec * 3.7 + y * 0.05) * 1.2 * s;
    const fw = (8.8 + banLv * 1.6) * s * renownFactor;
    const fh = (5.4 + banLv * 0.7) * s;

    ctx.strokeStyle = '#382415';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx, -poleH);
    ctx.stroke();

    ctx.fillStyle = '#ecc566';
    ctx.beginPath();
    ctx.arc(bx, -poleH - 1.1 * s, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(bx, -poleH + 1.0 * s);
    ctx.quadraticCurveTo(bx + fw * 0.5, -poleH + wave1, bx + fw, -poleH + wave2);
    ctx.lineTo(bx + fw * 0.80, -poleH + fh * 0.5 + wave1 * 0.5);
    ctx.lineTo(bx + fw, -poleH + fh + wave2);
    ctx.quadraticCurveTo(bx + fw * 0.5, -poleH + fh + wave1, bx, -poleH + fh);
    ctx.closePath();
    ctx.fillStyle = a.colorCss;
    ctx.fill();
    ctx.strokeStyle = banLv >= 4 ? '#f2cb6c' : 'rgba(22, 14, 9, 0.86)';
    ctx.lineWidth = banLv >= 4 ? 1.15 : 0.8;
    ctx.stroke();

    // Small warning dot if provisions or morale are critically low
    if (a.view.provisions < 20 || a.view.morale < 25) {
      ctx.fillStyle = '#e85b48';
      ctx.beginPath();
      ctx.arc(-pW * 0.72, -pH * 0.86, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1b120d';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Crisp compact camp label pill at close zoom or hover
    if (hovered || zoomRatio >= 6.4) {
      this.drawCampLabel(ctx, 0, -Math.max(poleH, pH) - 10 * s, a, hovered ? 1.0 : 0.88);
    }

    ctx.restore();
  }

  private drawCampLabel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    a: CampAnchor,
    alpha: number,
  ): void {
    const label = a.view.name;
    const totalLv =
      (a.view.modules[0] ?? 0) +
      (a.view.modules[1] ?? 0) +
      (a.view.modules[2] ?? 0) +
      (a.view.modules[3] ?? 0) +
      (a.view.modules[4] ?? 0) +
      (a.view.modules[5] ?? 0);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = CAMP_LABEL_FONT;
    const nameW = ctx.measureText(label).width;
    ctx.font = CAMP_BADGE_FONT;
    const lvText = `T${totalLv}`;
    const lvW = ctx.measureText(lvText).width;
    const padX = 5;
    const pillW = nameW + lvW + padX * 2 + 7;
    const pillH = 14;
    const px = x - pillW * 0.5;
    const py = y - pillH * 0.5;

    ctx.fillStyle = 'rgba(22, 17, 13, 0.82)';
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 4);
    ctx.fill();
    ctx.strokeStyle = a.lightCss;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.font = CAMP_LABEL_FONT;
    ctx.fillStyle = '#f4ead6';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, px + padX, y + 0.5);

    ctx.font = CAMP_BADGE_FONT;
    ctx.fillStyle = '#f2c96b';
    ctx.textAlign = 'right';
    ctx.fillText(lvText, px + pillW - padX, y + 0.5);
    ctx.restore();
  }
}
