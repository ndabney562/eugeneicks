import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { portraitAimShift, portraitHipOffset, startPitch } from '../../src/fps/portraitView';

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
});
