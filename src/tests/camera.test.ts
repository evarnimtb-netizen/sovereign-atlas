import { describe, expect, it } from 'vitest';
import {
  AUTO_TILT_MAX_RAD,
  DEFAULT_EUROPE_LAT,
  DEFAULT_EUROPE_LON,
  GlobeCamera,
  MAX_PITCH_DEG,
  MAX_TILT_RAD,
  TILT_END_ZOOM,
  TILT_START_ZOOM,
  computeAutoTiltRad,
} from '../map/globeCamera.ts';

function stepFrames(cam: GlobeCamera, frames: number, dt = 1 / 60): void {
  for (let i = 0; i < frames; i++) {
    cam.step(dt);
  }
}

describe('GlobeCamera cinematics & invariants', () => {
  describe('zoom bounds & clamping', () => {
    it('never exceeds minScale or maxScale under extreme wheel bursts', () => {
      const cam = new GlobeCamera(1280, 720);
      const minScale = cam.getMinScale();
      const maxScale = cam.getMaxScale();
      expect(maxScale / cam.getGlobeScale()).toBeCloseTo(TILT_END_ZOOM, 6);
      expect(minScale).toBeLessThan(cam.getGlobeScale());

      // Extreme zoom-in burst
      for (let i = 0; i < 120; i++) {
        cam.zoomAt(640, 360, -240);
        cam.step(1 / 60);
        expect(cam.getScale()).toBeGreaterThanOrEqual(minScale);
        expect(cam.getScale()).toBeLessThanOrEqual(maxScale);
        expect(cam.getTargetScale()).toBeLessThanOrEqual(maxScale);
        expect(Number.isFinite(cam.getScale())).toBe(true);
      }
      stepFrames(cam, 120);
      expect(cam.getScale()).toBeCloseTo(maxScale, 2);

      // Extreme zoom-out burst
      for (let i = 0; i < 160; i++) {
        cam.zoomAt(640, 360, 240);
        cam.step(1 / 60);
        expect(cam.getScale()).toBeGreaterThanOrEqual(minScale);
        expect(cam.getScale()).toBeLessThanOrEqual(maxScale);
        expect(cam.getTargetScale()).toBeGreaterThanOrEqual(minScale);
      }
      stepFrames(cam, 120);
      expect(cam.getScale()).toBeCloseTo(minScale, 2);
    });

    it('clamps setPose, flyTo, and ignores non-finite inputs safely', () => {
      const cam = new GlobeCamera(1280, 720);
      cam.setPose(10, 999, 1e9);
      expect(cam.getScale()).toBe(cam.getMaxScale());
      expect(cam.getLonLat()[1]).toBe(MAX_PITCH_DEG);

      cam.setPose(10, -999, 1);
      expect(cam.getScale()).toBe(cam.getMinScale());
      expect(cam.getLonLat()[1]).toBe(-MAX_PITCH_DEG);

      // Non-finite values must not poison camera state
      cam.zoomAt(Number.NaN, 360, -120);
      cam.zoomAt(640, 360, Number.POSITIVE_INFINITY);
      cam.step(Number.NaN);
      cam.step(-0.1);
      cam.setPose(Number.NaN, 48, Number.NaN);
      expect(Number.isFinite(cam.getScale())).toBe(true);
      expect(Number.isFinite(cam.getTiltRad())).toBe(true);
      expect(Number.isFinite(cam.getYawRad())).toBe(true);
      expect(Number.isFinite(cam.getLonLat()[0])).toBe(true);
      expect(Number.isFinite(cam.getLonLat()[1])).toBe(true);
    });
  });

  describe('smooth critically-damped convergence (no NaN, no overshoot)', () => {
    it('zooms in monotonically without overshoot and settles to idle', () => {
      const cam = new GlobeCamera(1280, 720);
      const startScale = cam.getScale();
      cam.zoomAt(640, 360, -240);
      cam.zoomAt(640, 360, -240);
      const targetScale = cam.getTargetScale();
      expect(targetScale).toBeGreaterThan(startScale);

      let prevScale = startScale;
      for (let i = 0; i < 180; i++) {
        cam.step(1 / 60);
        const cur = cam.getScale();
        expect(Number.isFinite(cur)).toBe(true);
        // Strictly non-decreasing and zero overshoot past target
        expect(cur).toBeGreaterThanOrEqual(prevScale - 1e-9);
        expect(cur).toBeLessThanOrEqual(targetScale + 1e-6);
        prevScale = cur;
      }

      expect(cam.getScale()).toBeCloseTo(targetScale, 3);
      expect(cam.isAnimating()).toBe(false);
    });

    it('zooms out monotonically without overshoot even after mid-glide scroll reversal', () => {
      const cam = new GlobeCamera(1280, 720);
      // Build inward zoom velocity
      cam.zoomAt(640, 360, -240);
      stepFrames(cam, 6);

      // Reverse scroll direction aggressively
      cam.zoomAt(640, 360, 240);
      cam.zoomAt(640, 360, 240);
      const targetScale = cam.getTargetScale();
      expect(targetScale).toBeLessThan(cam.getScale());

      let prevScale = cam.getScale();
      for (let i = 0; i < 180; i++) {
        cam.step(1 / 60);
        const cur = cam.getScale();
        expect(Number.isFinite(cur)).toBe(true);
        expect(cur).toBeLessThanOrEqual(prevScale + 1e-9);
        expect(cur).toBeGreaterThanOrEqual(targetScale - 1e-6);
        prevScale = cur;
      }

      expect(cam.getScale()).toBeCloseTo(targetScale, 3);
      expect(cam.isAnimating()).toBe(false);
    });

    it('decays pan inertia smoothly down to zero without snapping at 68x street-level zoom', () => {
      const cam = new GlobeCamera(1280, 720);
      const scale68 = cam.getGlobeScale() * 68;
      cam.setPose(2.35, 48.85, scale68); // Paris at 68x zoom

      cam.beginDrag();
      for (let i = 0; i < 6; i++) {
        cam.dragBy(18, -10, 1 / 60);
      }
      cam.endDrag();
      expect(cam.isAnimating()).toBe(true);

      let prevStepDistPx = Number.POSITIVE_INFINITY;
      let stepsMoved = 0;
      let lastNonZeroStepPx = 0;

      for (let i = 0; i < 300; i++) {
        const [lon0, lat0] = [cam.getLonLat()[0], cam.getLonLat()[1]];
        const moved = cam.step(1 / 60);
        const [lon1, lat1] = [cam.getLonLat()[0], cam.getLonLat()[1]];
        const cosLat = Math.cos((lat0 * Math.PI) / 180);
        const stepPx =
          Math.hypot((lon1 - lon0) * cosLat, lat1 - lat0) * (Math.PI / 180) * cam.getScale();
        expect(Number.isFinite(stepPx)).toBe(true);
        if (stepPx > 0) {
          expect(stepPx).toBeLessThanOrEqual(prevStepDistPx + 1e-5);
          prevStepDistPx = stepPx;
          lastNonZeroStepPx = stepPx;
          stepsMoved++;
        }
        if (!moved && !cam.isAnimating()) break;
      }

      expect(stepsMoved).toBeGreaterThan(20);
      // Final coasting frame before coming to rest must be sub-pixel (< 0.15 px/frame, zero jarring halt!)
      expect(lastNonZeroStepPx).toBeLessThan(0.15);
      expect(cam.isAnimating()).toBe(false);
    });

    it('flyTo converges cleanly to target coordinates and scale with zero NaN', () => {
      const cam = new GlobeCamera(1280, 720);
      const targetScale = cam.getGlobeScale() * 42;
      cam.flyTo(12.33, 45.44, targetScale, 680); // Venice

      for (let i = 0; i < 120; i++) {
        cam.step(1 / 60);
        expect(Number.isFinite(cam.getScale())).toBe(true);
        expect(Number.isFinite(cam.getTiltRad())).toBe(true);
      }

      const [lon, lat] = cam.getLonLat();
      expect(lon).toBeCloseTo(12.33, 4);
      expect(lat).toBeCloseTo(45.44, 4);
      expect(cam.getScale()).toBeCloseTo(targetScale, 2);
      expect(cam.isAnimating()).toBe(false);
    });
  });

  describe('zero-drift cursor-anchored zoom (orbital -> 68x street-level)', () => {
    it('keeps the exact geographic point under an off-center cursor from 1.2x orbital to 68x zoom', () => {
      const cam = new GlobeCamera(1280, 720);
      cam.setPose(DEFAULT_EUROPE_LON, DEFAULT_EUROPE_LAT, cam.getGlobeScale() * 1.2);

      const cursorX = 835;
      const cursorY = 275;
      const initialGeo = cam.safeInvert(cursorX, cursorY);
      expect(initialGeo).not.toBeNull();
      const [anchorLon, anchorLat] = initialGeo!;

      // Scroll steadily all the way from orbital (1.2x) down to >= 68x street-level zoom
      let safety = 0;
      while (cam.getZoomRatio() < 68 && safety < 140) {
        cam.zoomAt(cursorX, cursorY, -140);
        stepFrames(cam, 3);
        safety++;
      }
      // Let spring + tilt settle completely
      stepFrames(cam, 180);

      expect(cam.getZoomRatio()).toBeGreaterThanOrEqual(68);
      const projected = cam.projectLonLat(anchorLon, anchorLat);
      expect(projected).not.toBeNull();
      const errPx = Math.hypot(projected![0] - cursorX, projected![1] - cursorY);
      expect(errPx).toBeLessThan(0.05);
    });

    it('keeps cursor anchor locked even under steep user tilt and 115° compass yaw', () => {
      const cam = new GlobeCamera(1280, 720);
      cam.setPose(6.8, 46.5, cam.getGlobeScale() * 6.5); // Alps

      // Apply right-drag yaw (~115°) and extra pitch tilt
      cam.beginOrbit();
      cam.orbitBy(385, -45, 0.016);
      cam.endOrbit();
      stepFrames(cam, 120); // settle orbit inertia

      expect(Math.abs(cam.getYawRad())).toBeGreaterThan(1.0);
      expect(cam.getTiltRad()).toBeGreaterThan(0.25);

      const cursorX = 430;
      const cursorY = 480;
      const initialGeo = cam.safeInvert(cursorX, cursorY);
      expect(initialGeo).not.toBeNull();
      const [anchorLon, anchorLat] = initialGeo!;

      // Zoom in to ~68x at non-zero yaw + steep tilt
      for (let i = 0; i < 24; i++) {
        cam.zoomAt(cursorX, cursorY, -140);
        stepFrames(cam, 4);
      }
      stepFrames(cam, 180);

      expect(cam.getZoomRatio()).toBeGreaterThan(50);
      const projected = cam.projectLonLat(anchorLon, anchorLat);
      expect(projected).not.toBeNull();
      const errPx = Math.hypot(projected![0] - cursorX, projected![1] - cursorY);
      expect(errPx).toBeLessThan(0.05);
    });
  });

  describe('progressive diorama tilt curve & user override respect', () => {
    it('is vertical (0 rad) in orbital view and strictly monotonically increasing across (2.2x .. 135x]', () => {
      expect(computeAutoTiltRad(0.88)).toBe(0);
      expect(computeAutoTiltRad(1.0)).toBe(0);
      expect(computeAutoTiltRad(TILT_START_ZOOM)).toBe(0);

      const samples = [2.2, 2.8, 3.2, 5.0, 8.0, 12.0, 20.0, 35.0, 50.0, 68.0, 100.0, 135.0];
      let prev = -1;
      for (let i = 0; i < samples.length; i++) {
        const tilt = computeAutoTiltRad(samples[i]);
        expect(Number.isFinite(tilt)).toBe(true);
        if (i === 0) {
          expect(tilt).toBe(0);
        } else {
          expect(tilt).toBeGreaterThan(prev);
        }
        expect(tilt).toBeLessThanOrEqual(AUTO_TILT_MAX_RAD + 1e-9);
        prev = tilt;
      }

      // Regional campaign angle is gentle (~10°..25°), street-level 68x is sweeping (> 38°)
      expect(computeAutoTiltRad(8.0)).toBeGreaterThan(0.2);
      expect(computeAutoTiltRad(8.0)).toBeLessThan(0.38);
      expect(computeAutoTiltRad(68.0)).toBeGreaterThan(0.68);
      expect(computeAutoTiltRad(135.0)).toBeCloseTo(AUTO_TILT_MAX_RAD, 6);
    });

    it('respects explicit user right-drag tilt overrides without fighting the user', () => {
      const cam = new GlobeCamera(1280, 720);
      cam.setPose(2.35, 48.85, cam.getGlobeScale() * 20);
      const autoTiltBefore = cam.getTiltRad();
      expect(autoTiltBefore).toBeGreaterThan(0.45);

      // User tilts camera flatter (upward mouse drag => dy > 0 => dPitch < 0)
      cam.beginOrbit();
      cam.orbitBy(0, 80, 0.016);
      cam.endOrbit();
      stepFrames(cam, 120);

      const userFlattenedTilt = cam.getTiltRad();
      expect(userFlattenedTilt).toBeLessThan(autoTiltBefore - 0.15);
      const savedOffset = cam.getUserPitchOffset();
      expect(savedOffset).toBeLessThan(-0.15);

      // Stepping idle frames must NEVER snap or fight back toward autoTilt
      stepFrames(cam, 120);
      expect(cam.getUserPitchOffset()).toBeCloseTo(savedOffset, 6);
      expect(cam.getTiltRad()).toBeCloseTo(userFlattenedTilt, 5);

      // Zooming slightly keeps the user's manual pitch offset intact
      cam.zoomAt(640, 360, -100);
      stepFrames(cam, 120);
      expect(cam.getUserPitchOffset()).toBeCloseTo(savedOffset, 6);
      expect(cam.getTiltRad()).toBeLessThan(computeAutoTiltRad(cam.getZoomRatio()) - 0.1);

      // Clamps cleanly to MAX_TILT_RAD on extreme downward tilt drag
      cam.beginOrbit();
      cam.orbitBy(0, -500, 0.016);
      cam.endOrbit();
      stepFrames(cam, 60);
      expect(cam.getTiltRad()).toBeLessThanOrEqual(MAX_TILT_RAD);
      expect(cam.getTiltRad()).toBeGreaterThanOrEqual(0);
    });
  });

  describe('yaw wrapping & orientation reset', () => {
    it('wraps compass yaw strictly into (-PI, PI] across multiple full revolutions', () => {
      const cam = new GlobeCamera(1280, 720);
      cam.beginOrbit();
      for (let i = 0; i < 400; i++) {
        cam.orbitBy(35, 0, 0.016);
        const yaw = cam.getYawRad();
        expect(Number.isFinite(yaw)).toBe(true);
        expect(yaw).toBeGreaterThan(-Math.PI);
        expect(yaw).toBeLessThanOrEqual(Math.PI);
      }
      for (let i = 0; i < 400; i++) {
        cam.orbitBy(-35, 0, 0.016);
        const yaw = cam.getYawRad();
        expect(Number.isFinite(yaw)).toBe(true);
        expect(yaw).toBeGreaterThan(-Math.PI);
        expect(yaw).toBeLessThanOrEqual(Math.PI);
      }
      cam.endOrbit();
    });

    it('resetOrientation glides along the shortest arc back to North-up (yaw = 0, offset = 0)', () => {
      const cam = new GlobeCamera(1280, 720);
      cam.setPose(12, 49, cam.getGlobeScale() * 14);

      // Orbit to +160° (~2.79 rad) and add pitch offset
      cam.beginOrbit();
      cam.orbitBy(536, -40, 0.016);
      cam.endOrbit();
      stepFrames(cam, 120);

      const yawBefore = cam.getYawRad();
      expect(Math.abs(yawBefore)).toBeGreaterThan(1.5);

      cam.resetOrientation(false);
      let prevAbsYaw = Math.abs(cam.getYawRad());
      for (let i = 0; i < 180; i++) {
        cam.step(1 / 60);
        const curAbsYaw = Math.abs(cam.getYawRad());
        expect(curAbsYaw).toBeLessThanOrEqual(prevAbsYaw + 1e-6);
        prevAbsYaw = curAbsYaw;
      }

      expect(cam.getYawRad()).toBe(0);
      expect(cam.getUserPitchOffset()).toBe(0);
      expect(cam.isAnimating()).toBe(false);
    });
  });

  describe('zero-allocation hot path & projection parity', () => {
    it('reuses cached center3d, basis, lonLat, and viewport objects across step() updates', () => {
      const cam = new GlobeCamera(1280, 720);
      const centerRef = cam.getCenter3d();
      const basisRef = cam.getCameraBasis();
      const lonLatRef = cam.getLonLat();
      const vpRef = cam.getViewport();

      cam.zoomAt(720, 310, -200);
      for (let i = 0; i < 30; i++) {
        cam.step(1 / 60);
        expect(cam.getCenter3d()).toBe(centerRef);
        expect(cam.getCameraBasis()).toBe(basisRef);
        expect(cam.getCameraBasis().camF).toBe(centerRef);
        expect(cam.getLonLat()).toBe(lonLatRef);
        expect(cam.getViewport()).toBe(vpRef);
      }

      // Optional out-parameter projection & inverse reuse caller scratch buffers
      const projScratch: [number, number] = [0, 0];
      const invScratch: [number, number] = [0, 0];
      const p = cam.projectLonLat(12, 49, 0, projScratch);
      expect(p).toBe(projScratch);
      const inv = cam.safeInvert(projScratch[0], projScratch[1], invScratch);
      expect(inv).toBe(invScratch);
      expect(inv![0]).toBeCloseTo(12, 4);
      expect(inv![1]).toBeCloseTo(49, 4);
    });

    it('keeps default project3d() calls independent when callers hold two points simultaneously', () => {
      const cam = new GlobeCamera(1280, 720);
      const pA = cam.projectLonLat(2.35, 48.85);
      const pB = cam.projectLonLat(13.4, 52.52);
      expect(pA).not.toBeNull();
      expect(pB).not.toBeNull();
      expect(pA).not.toBe(pB);
      expect(Math.hypot(pB![0] - pA![0], pB![1] - pA![1])).toBeGreaterThan(20);
    });
  });
});
