import { describe, expect, it } from 'vitest';
import layout from '../../src/fps/waitingRoomLayout.json';
import { CLINIC_CANISTER_SPECS } from '../../src/fps/wave17Combat';

const { room, atlas, props } = layout;

describe('waiting room art layout', () => {
  it('keeps every prop inside the room', () => {
    for (const [name, places] of Object.entries(props)) {
      for (const [x, y, z] of places) {
        expect(x, name).toBeGreaterThan(room.west);
        expect(x, name).toBeLessThan(room.east);
        expect(z, name).toBeGreaterThan(room.north);
        expect(z, name).toBeLessThan(room.south);
        expect(y, name).toBeLessThan(room.height);
      }
    }
  });

  it('gives each lightmap face its own patch', () => {
    const { size, ...faces } = atlas;
    const rects = Object.values(faces);
    rects.forEach(([x, y, w, h], i) => {
      expect(x + w).toBeLessThanOrEqual(size[0]);
      expect(y + h).toBeLessThanOrEqual(size[1]);
      for (const [x2, y2, w2, h2] of rects.slice(i + 1)) {
        expect(x < x2 + w2 && x2 < x + w && y < y2 + h2 && y2 < y + h).toBe(false);
      }
    });
  });

  it('hangs both extinguishers on a wall, clear of the hallway doors', () => {
    for (const [x, y, z] of props.korean_fire_extinguisher_01) {
      expect(y).toBeGreaterThan(0.3);
      expect(Math.min(z - room.north, room.east - x)).toBeLessThan(0.15);
      expect(x > 6.4 && x < 9.6).toBe(false);
    }
  });

  it('stands the oxygen cylinder against the north wall, out of the doorway', () => {
    const tank = CLINIC_CANISTER_SPECS.find((b) => b.id === 'canister_waiting_o2')!;
    expect(tank.x).toBeGreaterThan(9.6 + 0.5);
    expect(tank.z - room.north).toBeLessThan(0.5);
  });

  it('leaves a clear lane from the hallway doors to the south side of the room', () => {
    const floorProps = Object.values(props).flat().filter(([, y]) => y < 0.1);
    for (const [x, , z] of floorProps) expect(x > 6.4 && x < 9.6 && z > room.north && z < room.south, `${x}, ${z}`).toBe(false);
  });
});
