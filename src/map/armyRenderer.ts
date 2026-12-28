import { getRegimeFlagSpec, type FlagSpec } from '../data/flags.ts';
import type { StateNode } from '../types/map.ts';
import type { BookmarkId, WarRoomView } from '../types/sim.ts';
import { getCountryById } from './mapModes.ts';

export interface CompactCountryMilitary {
  countryId: number;
  militaryPower?: number;
  population?: number;
  gdp?: number;
}

interface GarrisonAnchor {
  countryId: number;
  stateId: number;
  lon: number;
  lat: number;
  centroid3d: [number, number, number];
  coastal: boolean;
  shipLon: number;
  shipLat: number;
}

function fmtTroops(strength: number): string {
  const men = Math.max(1000, Math.round(strength * 140));
  if (men >= 1000000) return `${(men / 1000000).toFixed(1)}M`;
  return `${Math.round(men / 1000)}k`;
}

/**
 * Lightweight, frustum-culled 3D-projected Living Military & Naval Renderer:
 *  - Peacetime Capital Garrisons: miniature heraldic regimental standards & compact strength shields.
 *  - Coastal Naval Squadrons: era-aware tall-ship frigates (1667) or ironclad steamers (1836+) offshore.
 *  - Active Wartime Field Armies: opposing regimental camps, live supply micro-bars, animated
 *    crossed-swords clash, rising black-powder cannon smoke puffs, and warm muzzle flashes!
 */
export class ArmyRenderer {
  private readonly stateById: Map<number, StateNode>;
  private readonly oceanProbe: ((lon: number, lat: number) => boolean) | null;
  private bookmark: BookmarkId = '1667';
  private techLevel = 0;
  private warRoom: WarRoomView | null = null;
  private powerByCountry: Map<number, number> = new Map();
  private govByCountry: Map<number, number> = new Map();
  private garrisons: GarrisonAnchor[] = [];

  constructor(
    states: readonly StateNode[],
    oceanProbe: ((lon: number, lat: number) => boolean) | null = null,
  ) {
    this.stateById = new Map(states.map((s) => [s.id, s]));
    this.oceanProbe = oceanProbe;
  }

  setBookmark(bookmark: BookmarkId): void {
    this.bookmark = bookmark;
  }

  setEra(techLevel: number): void {
    this.techLevel = techLevel;
  }

  setGovernanceOverrides(overrides: ReadonlyMap<number, number>): void {
    this.govByCountry = new Map(overrides);
  }

  setCapitals(capitalStateIds: ReadonlySet<number>, owners: Int32Array): void {
    const seen = new Set<number>();
    const list: GarrisonAnchor[] = [];

    for (const sid of capitalStateIds) {
      const st = this.stateById.get(sid);
      if (!st) continue;
      const cid = owners[sid] ?? -1;
      if (cid < 0 || seen.has(cid)) continue;
      seen.add(cid);

      // Offset garrison slightly SE of the capital core so it stands proudly beside the city rather than on top of its roof
      const gLon = st.lon + 0.24;
      const gLat = st.lat - 0.14;

      // For coastal maritime capitals, probe nearby water point for a floating naval squadron
      let shipLon = st.lon;
      let shipLat = st.lat;
      let hasCoastalWater = false;
      if (st.coastal && this.oceanProbe) {
        const dirs: Array<[number, number]> = [
          [-0.42, -0.18],
          [0.42, -0.22],
          [-0.36, 0.26],
          [0.36, 0.26],
          [0, -0.45],
          [0, 0.45],
          [-0.65, 0],
          [0.65, 0],
        ];
        for (const [dlon, dlat] of dirs) {
          const testLon = st.lon + dlon;
          const testLat = st.lat + dlat;
          if (this.oceanProbe(testLon, testLat)) {
            shipLon = testLon;
            shipLat = testLat;
            hasCoastalWater = true;
            break;
          }
        }
      }

      list.push({
        countryId: cid,
        stateId: sid,
        lon: gLon,
        lat: gLat,
        centroid3d: st.centroid3d,
        coastal: hasCoastalWater,
        shipLon,
        shipLat,
      });
    }

    this.garrisons = list;
  }

  setWarRoom(
    warRoom: WarRoomView | null,
    countriesCompact?: readonly CompactCountryMilitary[] | null,
  ): void {
    this.warRoom = warRoom;
    if (countriesCompact && countriesCompact.length > 0) {
      const next = new Map<number, number>();
      for (let i = 0; i < countriesCompact.length; i++) {
        const c = countriesCompact[i];
        const p =
          typeof c.militaryPower === 'number' && c.militaryPower > 0
            ? c.militaryPower
            : Math.max(12, Math.sqrt((c.population ?? 1200000) / 1400));
        next.set(c.countryId, p);
      }
      this.powerByCountry = next;
    }
  }

  hasActiveWars(): boolean {
    return Boolean(this.warRoom && (this.warRoom.theaters.length > 0 || this.warRoom.activeWars.length > 0));
  }

  private flagForCountry(countryId: number): FlagSpec {
    const seed = getCountryById(countryId);
    const gov = this.govByCountry.get(countryId) ?? seed?.laws[0] ?? 0;
    const econ = seed?.laws[2] ?? 1;
    return getRegimeFlagSpec(seed?.key ?? 'france', gov, this.bookmark, econ);
  }

  private drawMiniatureBanner(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    spec: FlagSpec,
    label: string,
    timeSec: number,
    scale: number,
    supplyRatio?: number,
    facingLeft = false,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    const poleH = 19 * scale;
    const flagW = 14 * scale;
    const flagH = 9 * scale;
    const dir = facingLeft ? -1 : 1;

    // Grounded contact shadow oval beneath the regiment
    ctx.beginPath();
    ctx.ellipse(0, 1.5 * scale, 8.5 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18, 12, 8, 0.42)';
    ctx.fill();

    // Miniature 3-soldier silhouette cluster (tricorn/shako & coat in national primary color)
    const coatColor = spec.colors[0] === '#f6f1e1' || spec.colors[0] === '#f5f2ea' ? spec.colors[2] : spec.colors[0];
    const offsets: Array<[number, number]> = [
      [-4.2 * scale, 0.2 * scale],
      [3.8 * scale, 0.5 * scale],
      [0, -0.4 * scale],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy] = offsets[i];
      // Torso
      ctx.fillStyle = coatColor;
      ctx.beginPath();
      ctx.roundRect(ox - 1.6 * scale, oy - 5.6 * scale, 3.2 * scale, 5.2 * scale, 1.1 * scale);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 14, 10, 0.85)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      // Head / hat
      ctx.fillStyle = '#241b15';
      ctx.beginPath();
      ctx.arc(ox, oy - 6.8 * scale, 1.45 * scale, 0, Math.PI * 2);
      ctx.fill();
      // Glinting musket bayonet
      ctx.strokeStyle = '#dcd4c4';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(ox + dir * 1.4 * scale, oy - 4.0 * scale);
      ctx.lineTo(ox + dir * 2.5 * scale, oy - 11.0 * scale);
      ctx.stroke();
    }

    // Standard pole & brass finial
    ctx.strokeStyle = '#3a2819';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -poleH);
    ctx.stroke();

    ctx.fillStyle = '#e5be62';
    ctx.beginPath();
    ctx.arc(0, -poleH - 1.0 * scale, 1.5 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Fluttering heraldic banner cloth
    const wave1 = Math.sin(timeSec * 4.2 + x * 0.05) * 1.6 * scale;
    const wave2 = Math.cos(timeSec * 3.6 + y * 0.05) * 1.2 * scale;
    const fx0 = 0;
    const fy0 = -poleH + 1.2 * scale;
    const fx1 = dir * flagW;

    ctx.beginPath();
    ctx.moveTo(fx0, fy0);
    ctx.quadraticCurveTo(dir * flagW * 0.5, fy0 + wave1, fx1, fy0 + wave2);
    ctx.lineTo(fx1, fy0 + flagH + wave2);
    ctx.quadraticCurveTo(dir * flagW * 0.5, fy0 + flagH + wave1, fx0, fy0 + flagH);
    ctx.closePath();
    ctx.fillStyle = spec.colors[0];
    ctx.fill();

    // Secondary heraldic stripe or cross accent
    ctx.save();
    ctx.clip();
    if (spec.pattern === 'v-tricolor' || spec.pattern === 'v-bicolor') {
      ctx.fillStyle = spec.colors[1];
      ctx.fillRect(Math.min(fx0, fx1) + flagW * 0.33, fy0 - 3, flagW * 0.34, flagH + 6);
      if (spec.pattern === 'v-tricolor') {
        ctx.fillStyle = spec.colors[2];
        ctx.fillRect(Math.min(fx0, fx1) + flagW * 0.67, fy0 - 3, flagW * 0.34, flagH + 6);
      }
    } else if (spec.pattern === 'cross' || spec.pattern === 'nordic-cross' || spec.pattern === 'greek-cross') {
      ctx.fillStyle = spec.colors[1];
      ctx.fillRect(Math.min(fx0, fx1) + flagW * 0.36, fy0 - 3, flagW * 0.22, flagH + 6);
      ctx.fillRect(Math.min(fx0, fx1) - 1, fy0 + flagH * 0.36, flagW + 2, flagH * 0.28);
    } else if (spec.pattern === 'h-tricolor' || spec.pattern === 'fess' || spec.pattern === 'h-bicolor') {
      ctx.fillStyle = spec.colors[1];
      ctx.fillRect(Math.min(fx0, fx1) - 1, fy0 + flagH * 0.35, flagW + 2, flagH * 0.34);
      if (spec.pattern !== 'h-bicolor') {
        ctx.fillStyle = spec.colors[2];
        ctx.fillRect(Math.min(fx0, fx1) - 1, fy0 + flagH * 0.68, flagW + 2, flagH * 0.38);
      }
    } else if (spec.emblem !== 'none') {
      ctx.fillStyle = spec.emblemColor;
      ctx.beginPath();
      ctx.arc(dir * flagW * 0.5, fy0 + flagH * 0.5 + wave1 * 0.5, 2.0 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(26, 17, 10, 0.82)';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Compact brass-rimmed strength shield tag beneath regiment
    const pillW = Math.max(24, label.length * 5.6 + 8);
    const pillH = 12.5;
    const py = 4.5 * scale;
    ctx.fillStyle = 'rgba(28, 20, 14, 0.86)';
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, py, pillW, pillH, 2.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(208, 170, 92, 0.85)';
    ctx.lineWidth = 0.95;
    ctx.stroke();

    ctx.fillStyle = '#f6ecd2';
    ctx.font = '700 8.5px "Source Code Pro", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, py + pillH * 0.52);

    // Optional live wartime supply micro-bar
    if (supplyRatio !== undefined) {
      const barY = py + pillH + 2;
      const sClamped = Math.max(0, Math.min(1, supplyRatio));
      ctx.fillStyle = 'rgba(20, 14, 10, 0.85)';
      ctx.fillRect(-pillW * 0.5, barY, pillW, 3);
      ctx.fillStyle = sClamped >= 0.72 ? '#59b879' : sClamped >= 0.42 ? '#df9c38' : '#d65045';
      ctx.fillRect(-pillW * 0.5, barY, pillW * sClamped, 3);
    }

    ctx.restore();
  }

  private drawNavalSquadron(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    spec: FlagSpec,
    timeSec: number,
    scale: number,
  ): void {
    ctx.save();
    const bob = Math.sin(timeSec * 2.1 + x * 0.04) * 1.4 * scale;
    ctx.translate(x, y + bob);

    // Soft foaming wake ellipse on coastal water
    ctx.strokeStyle = 'rgba(225, 242, 246, 0.48)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.ellipse(0, 2.2 * scale, 9.5 * scale, 2.8 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Hull
    ctx.fillStyle = this.techLevel >= 3 ? '#4c545c' : '#5f3b22';
    ctx.beginPath();
    ctx.moveTo(-7.2 * scale, -0.5 * scale);
    ctx.lineTo(7.8 * scale, -0.8 * scale);
    ctx.lineTo(5.6 * scale, 2.8 * scale);
    ctx.lineTo(-5.4 * scale, 2.8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1f140c';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    if (this.techLevel >= 3) {
      // Industrial steam ironclad twin smokestacks + coal wisp
      ctx.fillStyle = '#2d3136';
      ctx.fillRect(-2.8 * scale, -6.5 * scale, 2.2 * scale, 5.8 * scale);
      ctx.fillRect(1.2 * scale, -6.0 * scale, 2.2 * scale, 5.2 * scale);
      ctx.fillStyle = 'rgba(215, 215, 210, 0.42)';
      const drift = (timeSec * 6) % 7;
      ctx.beginPath();
      ctx.arc(-2.5 * scale - drift * 0.7, -8.0 * scale - drift * 0.5, 2.2 * scale, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Billowing tall-ship square sails (1667–1835 age of sail)
      ctx.strokeStyle = '#3c2514';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-1.2 * scale, -0.5 * scale);
      ctx.lineTo(-1.2 * scale, -11.5 * scale);
      ctx.moveTo(3.0 * scale, -0.5 * scale);
      ctx.lineTo(3.0 * scale, -9.2 * scale);
      ctx.stroke();

      ctx.fillStyle = '#f5efe1';
      ctx.beginPath();
      ctx.moveTo(-4.8 * scale, -9.6 * scale);
      ctx.quadraticCurveTo(-0.2 * scale, -10.4 * scale, 1.8 * scale, -9.4 * scale);
      ctx.quadraticCurveTo(0.4 * scale, -5.6 * scale, 1.4 * scale, -2.5 * scale);
      ctx.quadraticCurveTo(-2.2 * scale, -3.2 * scale, -4.6 * scale, -2.6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 56, 42, 0.65)';
      ctx.lineWidth = 0.65;
      ctx.stroke();

      // Fore-sail
      ctx.beginPath();
      ctx.moveTo(1.2 * scale, -7.8 * scale);
      ctx.quadraticCurveTo(4.2 * scale, -8.3 * scale, 5.8 * scale, -7.4 * scale);
      ctx.quadraticCurveTo(4.8 * scale, -4.6 * scale, 5.4 * scale, -2.6 * scale);
      ctx.quadraticCurveTo(3.0 * scale, -3.0 * scale, 1.4 * scale, -2.6 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Tiny national ensign pennant on mainmast
    ctx.fillStyle = spec.colors[0] === '#f6f1e1' ? spec.colors[2] : spec.colors[0];
    ctx.fillRect(-1.2 * scale, -12.4 * scale, 4.2 * scale, 2.2 * scale);

    ctx.restore();
  }

  private drawBattleClashFx(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    timeSec: number,
    scale: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    // Rising translucent black-powder cannon smoke puffs
    for (let i = 0; i < 4; i++) {
      const phase = (timeSec * 0.55 + i * 0.25) % 1;
      const sx = Math.sin(i * 2.3 + timeSec * 0.9) * 6.5 * scale + (phase * 7 - 3.5) * scale;
      const sy = -phase * 22 * scale - 2 * scale;
      const rad = (3.4 + phase * 6.2) * scale;
      const alpha = Math.sin(phase * Math.PI) * 0.42;
      ctx.fillStyle = `rgba(218, 212, 202, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Intermittent warm artillery muzzle flash spark
    const flash = Math.pow(Math.max(0, Math.sin(timeSec * 7.4 + x * 0.13)), 10);
    if (flash > 0.08) {
      const grad = ctx.createRadialGradient(0, -3 * scale, 0.5, 0, -3 * scale, 10 * scale);
      grad.addColorStop(0, `rgba(255, 232, 148, ${(flash * 0.92).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(235, 112, 42, ${(flash * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(235, 112, 42, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -3 * scale, 10 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated crimson & brass crossed-swords battle emblem
    const pulse = 1 + Math.sin(timeSec * 5.2) * 0.08;
    ctx.scale(pulse * scale, pulse * scale);

    ctx.fillStyle = 'rgba(138, 28, 24, 0.92)';
    ctx.beginPath();
    ctx.arc(0, -4, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f2cc6e';
    ctx.lineWidth = 1.35;
    ctx.stroke();

    // Crossed blades
    ctx.strokeStyle = '#f8f2e2';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.2, 0.2);
    ctx.lineTo(4.2, -8.2);
    ctx.moveTo(4.2, 0.2);
    ctx.lineTo(-4.2, -8.2);
    ctx.stroke();

    // Crossguards
    ctx.strokeStyle = '#e5be62';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-3.8, -1.6);
    ctx.lineTo(-1.4, 0.8);
    ctx.moveTo(3.8, -1.6);
    ctx.lineTo(1.4, 0.8);
    ctx.stroke();

    ctx.restore();
  }

  draw(
    ctx: CanvasRenderingContext2D,
    camVec: [number, number, number],
    cosCone: number,
    zoomRatio: number,
    width: number,
    height: number,
    timeSec: number,
    lensActive: boolean,
    projectLonLat: (lon: number, lat: number) => [number, number] | null,
    fastSpin = false,
  ): void {
    if (lensActive || fastSpin) return;

    // 1. Active Wartime Theaters (always visible from macro zoomRatio >= 1.3 so wars stand out immediately!)
    const theaters = this.warRoom?.theaters ?? [];
    const activeTheaterStates = new Set<number>();
    if (theaters.length > 0 && zoomRatio >= 1.25) {
      const warScale = Math.max(0.88, Math.min(1.25, 0.78 + zoomRatio * 0.065));
      for (let i = 0; i < theaters.length; i++) {
        const th = theaters[i];
        const st = this.stateById.get(th.focusStateId);
        if (!st) continue;
        activeTheaterStates.add(th.focusStateId);
        const dot =
          st.centroid3d[0] * camVec[0] +
          st.centroid3d[1] * camVec[1] +
          st.centroid3d[2] * camVec[2];
        if (dot < cosCone) continue;

        const pt = projectLonLat(st.lon, st.lat);
        if (!pt) continue;
        if (pt[0] < -40 || pt[0] > width + 40 || pt[1] < -40 || pt[1] > height + 40) continue;

        const spreadPx = Math.max(24, Math.min(44, 18 + zoomRatio * 3.4));
        const shiftPx = (th.frontProgress - 0.5) * 14;
        const atkSpec = this.flagForCountry(th.attackerId);
        const defSpec = this.flagForCountry(th.defenderId);

        // Frontline dashed engagement line between opposing field armies
        ctx.save();
        ctx.strokeStyle = 'rgba(214, 72, 58, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(pt[0] - spreadPx + shiftPx, pt[1]);
        ctx.lineTo(pt[0] + spreadPx + shiftPx, pt[1]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Attacker field army (west flank)
        this.drawMiniatureBanner(
          ctx,
          pt[0] - spreadPx + shiftPx,
          pt[1],
          atkSpec,
          fmtTroops(Math.max(10, th.attackerStrength)),
          timeSec,
          warScale,
          th.attackerSupply,
          false,
        );

        // Defender field army (east flank)
        this.drawMiniatureBanner(
          ctx,
          pt[0] + spreadPx + shiftPx,
          pt[1],
          defSpec,
          fmtTroops(Math.max(10, th.defenderStrength)),
          timeSec + 0.8,
          warScale,
          th.defenderSupply,
          true,
        );

        // Crossed swords + rising black-powder cannon smoke at frontline center
        this.drawBattleClashFx(ctx, pt[0] + shiftPx, pt[1] - 4, timeSec, warScale);
      }
    }

    // 2. Peacetime Capital Garrisons & Coastal Naval Squadrons (cleanly scaled at regional/close zoom)
    if (zoomRatio < 2.4 || this.garrisons.length === 0) return;

    const garrisonAlpha = Math.min(0.96, (zoomRatio - 2.4) / 1.1);
    const scale = Math.max(0.76, Math.min(1.12, 0.68 + zoomRatio * 0.045));
    const showFleets = zoomRatio >= 2.8;

    ctx.save();
    ctx.globalAlpha = garrisonAlpha;

    for (let i = 0; i < this.garrisons.length; i++) {
      const g = this.garrisons[i];
      if (activeTheaterStates.has(g.stateId)) continue;
      const dot =
        g.centroid3d[0] * camVec[0] +
        g.centroid3d[1] * camVec[1] +
        g.centroid3d[2] * camVec[2];
      if (dot < cosCone) continue;

      const pt = projectLonLat(g.lon, g.lat);
      if (pt && pt[0] >= 12 && pt[0] <= width - 12 && pt[1] >= 12 && pt[1] <= height - 12) {
        const power = this.powerByCountry.get(g.countryId) ?? 45;
        const spec = this.flagForCountry(g.countryId);
        this.drawMiniatureBanner(
          ctx,
          pt[0],
          pt[1],
          spec,
          fmtTroops(power),
          timeSec + i * 0.43,
          scale,
        );
      }

      if (showFleets && g.coastal) {
        const spt = projectLonLat(g.shipLon, g.shipLat);
        if (spt && spt[0] >= 12 && spt[0] <= width - 12 && spt[1] >= 12 && spt[1] <= height - 12) {
          const spec = this.flagForCountry(g.countryId);
          this.drawNavalSquadron(ctx, spt[0], spt[1], spec, timeSec + i * 0.71, scale);
        }
      }
    }

    ctx.restore();
  }
}
