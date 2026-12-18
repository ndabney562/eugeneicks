import * as THREE from 'three';

export type WaypointKind = 'power' | 'exfil' | 'exfilRadio' | 'triage' | 'compounder';

export interface ProjectedWaypoint {
  id: string;
  kind: WaypointKind;
  label: string;
  distanceM: number;
  xPx: number;
  yPx: number;
  clamped: boolean;
}

export interface WaypointMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const _camPos = new THREE.Vector3();
const _ndc = new THREE.Vector3();

/** Projects a 3D world objective onto viewport pixel coordinates, clamping behind/offscreen targets to screen edges. */
export function projectWaypointToScreen(
  worldPos: { x: number; y: number; z: number },
  playerPos: { x: number; y: number; z: number },
  camera: THREE.Camera,
  viewportW: number,
  viewportH: number,
  margins?: WaypointMargins,
): { xPx: number; yPx: number; clamped: boolean; distanceM: number } {
  const m = margins ?? {
    left: 56,
    right: viewportH <= 460 ? 220 : 56,
    top: 72,
    bottom: viewportH <= 460 ? 108 : 92,
  };
  const distanceM = Math.round(Math.hypot(worldPos.x - playerPos.x, worldPos.z - playerPos.z));

  camera.updateMatrixWorld();
  _camPos.set(worldPos.x, worldPos.y, worldPos.z).applyMatrix4(camera.matrixWorldInverse);

  const behind = _camPos.z >= -0.05;
  let rawX: number;
  let rawY: number;

  if (behind) {
    // Push behind-camera targets to the horizontal/vertical screen border in the direction they lie
    const sx = Math.abs(_camPos.x) > 0.01 ? Math.sign(_camPos.x) : 1;
    rawX = sx > 0 ? viewportW : 0;
    rawY = viewportH * 0.52 - _camPos.y * 40;
  } else {
    _ndc.set(worldPos.x, worldPos.y, worldPos.z).project(camera);
    rawX = (_ndc.x * 0.5 + 0.5) * viewportW;
    rawY = (-_ndc.y * 0.5 + 0.5) * viewportH;
  }

  const maxX = Math.max(m.left, viewportW - m.right);
  const maxY = Math.max(m.top, viewportH - m.bottom);
  const xPx = Math.max(m.left, Math.min(maxX, rawX));
  const yPx = Math.max(m.top, Math.min(maxY, rawY));
  const clamped = behind || rawX < m.left || rawX > maxX || rawY < m.top || rawY > maxY;

  return { xPx, yPx, clamped, distanceM };
}

/** Separates nearby or edge-clamped waypoints vertically so labels never overlap. */
export function separateOverlappingWaypoints(waypoints: ProjectedWaypoint[], viewportH: number): void {
  const minY = 72;
  const maxY = Math.max(minY, viewportH - (viewportH <= 460 ? 108 : 92));
  for (let i = 0; i < waypoints.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = waypoints[j];
      const b = waypoints[i];
      if (Math.abs(a.xPx - b.xPx) < 56 && Math.abs(a.yPx - b.yPx) < 44) {
        const nextY = a.yPx + 46 <= maxY ? a.yPx + 46 : Math.max(minY, a.yPx - 46);
        b.yPx = nextY;
      }
    }
  }
}
