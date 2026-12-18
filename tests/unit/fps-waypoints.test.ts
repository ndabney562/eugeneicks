import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { projectWaypointToScreen, separateOverlappingWaypoints, type ProjectedWaypoint } from '../../src/fps/waypoints';

describe('Wave 12 3D Objective Waypoints', () => {
  it('projects a target straight ahead near viewport center with accurate distance', () => {
    const cam = new THREE.PerspectiveCamera(74, 1280 / 720, 0.1, 100);
    cam.position.set(0, 1.66, 0);
    cam.lookAt(0, 1.66, -10);
    cam.updateMatrixWorld();

    const res = projectWaypointToScreen(
      { x: 0, y: 1.66, z: -12 },
      { x: 0, y: 1.66, z: 0 },
      cam,
      1280,
      720,
    );
    expect(res.clamped).toBe(false);
    expect(res.distanceM).toBe(12);
    expect(res.xPx).toBeCloseTo(640, 0);
    expect(res.yPx).toBeCloseTo(360, 0);
  });

  it('clamps targets behind the camera to the screen edge without inverting to center', () => {
    const cam = new THREE.PerspectiveCamera(74, 1280 / 720, 0.1, 100);
    cam.position.set(0, 1.66, 0);
    cam.lookAt(0, 1.66, -10);
    cam.updateMatrixWorld();

    const res = projectWaypointToScreen(
      { x: 3, y: 1.66, z: 10 },
      { x: 0, y: 1.66, z: 0 },
      cam,
      1280,
      720,
    );
    expect(res.clamped).toBe(true);
    expect(res.xPx).toBeGreaterThanOrEqual(1280 - 56 - 1);
  });

  it('keeps clamped mobile waypoints left of the right touch-button arc', () => {
    const cam = new THREE.PerspectiveCamera(74, 844 / 390, 0.1, 100);
    cam.position.set(0, 1.66, 0);
    cam.lookAt(0, 1.66, -10);
    cam.updateMatrixWorld();

    const res = projectWaypointToScreen(
      { x: 15, y: 1.66, z: 2 },
      { x: 0, y: 1.66, z: 0 },
      cam,
      844,
      390,
    );
    expect(res.clamped).toBe(true);
    expect(res.xPx).toBeLessThanOrEqual(844 - 184);
  });

  it('separates multiple waypoints clamped to the same edge vertically', () => {
    const wps: ProjectedWaypoint[] = [
      { id: 'a', kind: 'power', label: 'POWER', distanceM: 18, xPx: 1224, yPx: 374, clamped: true },
      { id: 'b', kind: 'exfilRadio', label: 'EXFIL RADIO', distanceM: 8, xPx: 1224, yPx: 375, clamped: true },
    ];
    separateOverlappingWaypoints(wps, 720);
    expect(Math.abs(wps[0].yPx - wps[1].yPx)).toBeGreaterThanOrEqual(44);
  });

  it('separates three overlapping waypoints near the bottom edge without cycling back', () => {
    const wps: ProjectedWaypoint[] = [
      { id: 'a', kind: 'power', label: 'POWER', distanceM: 18, xPx: 1224, yPx: 600, clamped: true },
      { id: 'b', kind: 'exfilRadio', label: 'EXFIL RADIO', distanceM: 8, xPx: 1224, yPx: 600, clamped: true },
      { id: 'c', kind: 'triage', label: 'TRIAGE', distanceM: 12, xPx: 1224, yPx: 600, clamped: true },
    ];
    separateOverlappingWaypoints(wps, 720);
    expect(Math.abs(wps[0].yPx - wps[1].yPx)).toBeGreaterThanOrEqual(44);
    expect(Math.abs(wps[0].yPx - wps[2].yPx)).toBeGreaterThanOrEqual(44);
    expect(Math.abs(wps[1].yPx - wps[2].yPx)).toBeGreaterThanOrEqual(44);
  });

  it('separates horizontally offset wide labels whose bounds would overlap', () => {
    const wps: ProjectedWaypoint[] = [
      { id: 'a', kind: 'exfilRadio', label: 'EXFIL RADIO', distanceM: 8, xPx: 500, yPx: 300, clamped: false },
      { id: 'b', kind: 'power', label: 'POWER', distanceM: 18, xPx: 560, yPx: 300, clamped: false },
    ];
    separateOverlappingWaypoints(wps, 720);
    expect(Math.abs(wps[0].yPx - wps[1].yPx)).toBeGreaterThanOrEqual(44);
  });
});
