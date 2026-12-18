import { describe, expect, it } from 'vitest';
import type { BoxCollider } from '../../src/fps/clinicBuilder';
import { raycastCollidersXZ } from '../../src/fps/enemies';

describe('raycastCollidersXZ', () => {
  const colliders: BoxCollider[] = [
    { id: 'wall_east', minX: 5, maxX: 5.5, minZ: -3, maxZ: 3, active: true, blocksLos: true },
    { id: 'wall_far', minX: 9, maxX: 9.5, minZ: -3, maxZ: 3, active: true, blocksLos: true },
    { id: 'window_open', minX: 2.5, maxX: 2.8, minZ: -2, maxZ: 2, active: true, blocksLos: false },
    { id: 'door_open', minX: 1.5, maxX: 1.8, minZ: -2, maxZ: 2, active: false, blocksLos: true },
    { id: 'wall_north', minX: -3, maxX: 3, minZ: -6, maxZ: -5.5, active: true, blocksLos: true },
  ];

  it('hits the nearest active blocksLos collider and returns distance, point, and normal', () => {
    const hit = raycastCollidersXZ(0, 0, 1, 0, 12, colliders);
    expect(hit).not.toBeNull();
    expect(hit?.dist).toBeCloseTo(5, 5);
    expect(hit?.x).toBeCloseTo(5, 5);
    expect(hit?.z).toBeCloseTo(0, 5);
    expect(hit?.nx).toBe(-1);
    expect(hit?.nz).toBe(0);
  });

  it('ignores non-LOS colliders (open barricaded windows) and inactive colliders (open doors)', () => {
    const hit = raycastCollidersXZ(0, 0, 0.5, 0, 6, colliders);
    expect(hit?.x).toBeCloseTo(5, 5);
  });

  it('returns correct Z-axis outward normal with unnormalized directions', () => {
    const hit = raycastCollidersXZ(0, 0, 0, -0.4, 10, colliders);
    expect(hit).not.toBeNull();
    expect(hit?.dist).toBeCloseTo(5.5, 5);
    expect(hit?.nx).toBe(0);
    expect(hit?.nz).toBe(1);
  });

  it('returns null when ray points away or collider exceeds maxDist', () => {
    expect(raycastCollidersXZ(0, 0, -1, 0, 12, colliders)).toBeNull();
    expect(raycastCollidersXZ(0, 0, 1, 0, 4.5, colliders)).toBeNull();
  });
});
