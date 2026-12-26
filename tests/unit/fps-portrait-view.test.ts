import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { portraitAimShift, portraitHipOffset, startPitch, titleShot } from '../../src/fps/portraitView';

describe('portrait phone view', () => {
  it('leaves landscape, desktop and square screens centred', () => {
    expect(portraitAimShift(1280, 800)).toBe(0);
    expect(portraitAimShift(844, 390)).toBe(0);
    expect(portraitAimShift(600, 600)).toBe(0);
    expect(portraitAimShift(0, 0)).toBe(0);
    expect(startPitch(1280, 800)).toBe(-0.02);
  });

  it('raises the aim point on a phone, and less on a portrait tablet', () => {
    const phone = portraitAimShift(390, 844);
    const tablet = portraitAimShift(768, 1024);
    expect(phone).toBeGreaterThan(0.1);
    expect(tablet).toBeGreaterThan(0);
    expect(tablet).toBeLessThan(phone);
    expect(startPitch(390, 844)).toBeLessThan(startPitch(844, 390));
  });

  it('brings the held weapon in from the right edge on tall screens only', () => {
    expect(portraitHipOffset(1280, 800)).toEqual({ x: 0, y: 0, z: 0 });
    expect(portraitHipOffset(0, 0)).toEqual({ x: 0, y: 0, z: 0 });
    const phone = portraitHipOffset(390, 844);
    // Hip pose x 0.25, z -0.48 (wave17Combat): the grip has to land inside the phone's narrow half-width
    const camera = new THREE.PerspectiveCamera(74, 390 / 844, 0.08, 110);
    const grip = new THREE.Vector3(0.25 + phone.x, 0, -0.48 + phone.z).project(camera);
    expect(grip.x).toBeGreaterThan(0.1);
    expect(grip.x).toBeLessThan(0.6);
    expect(new THREE.Vector3(0.25, 0, -0.48).project(camera).x).toBeGreaterThan(1);
    expect(portraitHipOffset(768, 1024).x).toBeGreaterThan(phone.x);
  });

  it('puts a point straight ahead of the camera under the raised crosshair', () => {
    const [w, h] = [390, 844];
    const shift = portraitAimShift(w, h);
    const camera = new THREE.PerspectiveCamera(74, w / h, 0.08, 110);
    camera.setViewOffset(w, h, 0, h * shift, w, h);
    camera.updateMatrixWorld();
    const ndc = new THREE.Vector3(0, 0, -8).project(camera);
    expect(-ndc.y * 0.5 + 0.5).toBeCloseTo(0.5 - shift, 5);
    expect(ndc.x).toBeCloseTo(0, 5);
  });

  it('frames the hallway doors, the Eugeneland sign and the near chairs in the phone title', () => {
    const [w, h] = [390, 844];
    for (const elapsed of [0, 9, 26]) {
      const shot = titleShot(w, h, elapsed);
      const camera = new THREE.PerspectiveCamera(shot.fov, w / h, 0.08, 110);
      camera.setViewOffset(w, h, 0, h * portraitAimShift(w, h), w, h);
      camera.position.set(...shot.position);
      camera.lookAt(...shot.target);
      camera.updateMatrixWorld();
      const screen = (x: number, y: number, z: number): { x: number; y: number } => {
        const p = new THREE.Vector3(x, y, z).project(camera);
        return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
      };
      const [doors, sign, chair] = [screen(6.4, 2.3, 17.64), screen(16.6, 2.2, 17.7), screen(4.86, 0.45, 21.44)];
      expect(doors.x).toBeGreaterThan(0.04);
      expect(sign.x).toBeLessThan(0.98);
      // Below the wordmark (it ends about a fifth of the way down)
      expect(Math.min(doors.y, sign.y)).toBeGreaterThan(0.22);
      // A chair in the lower half, above the START button, where there used to be only floor
      expect(chair.x).toBeGreaterThan(0.2);
      expect(chair.x).toBeLessThan(0.8);
      expect(chair.y).toBeGreaterThan(0.5);
      expect(chair.y).toBeLessThan(0.8);
    }
  });
});
