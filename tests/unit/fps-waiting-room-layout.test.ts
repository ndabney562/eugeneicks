import { describe, expect, it } from 'vitest';
import layout from '../../src/fps/waitingRoomLayout.json';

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
});
