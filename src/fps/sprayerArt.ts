import * as THREE from 'three';

/**
 * The held isopropyl sprayer, gloved hand and coat sleeve, modelled and baked by scripts/waiting-room/sprayer.py.
 * Model space has the bottle's neck at the origin; `SPRAYER_AT` puts it in the viewmodel's space.
 */
export interface SprayerArt {
  parts: Map<string, THREE.BufferGeometry>;
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** Occlusion, roughness, metal in r, g, b. */
  ormMap: THREE.Texture;
  envMap: THREE.Texture;
}

export interface SprayerModel {
  group: THREE.Group;
  /** Turns on its hinge: 0 at rest, negative as it is squeezed. */
  trigger: THREE.Object3D;
}

/** Bottle neck in viewmodel space: the nozzle ends level with the sights. */
const SPRAYER_AT = new THREE.Vector3(0, 0.0135, -0.2);
/** Where the nozzle's mouth sits in viewmodel space, for the flash and the laser. */
export const SPRAYER_MUZZLE_Z = -0.275;
const HINGE = new THREE.Vector3(0, 0.029, -0.033);

/** Liquid level in the bottle; the bake paints its line at the same height (sprayer.py). */
const LEVEL = -0.064;
/** Bottle's outer wall below the level, [radius, height], from sprayer_shapes.py. */
const WALL = [[0.0265, -0.1885], [0.0318, -0.1865], [0.0342, -0.1815], [0.0348, -0.172], [0.0348, -0.104], [0.0343, -0.094], [0.0322, -0.0815], [0.0272, -0.0665], [0.0264, LEVEL]];

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** The bake's occlusion also dims direct lamps: nothing in the hand casts real-time shadows on the rest of it. */
function shadeByOcclusion(mat: THREE.MeshStandardMaterial, kind = '', extra?: (shader: Shader) => void): void {
  mat.onBeforeCompile = (shader) => {
    extra?.(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', /* glsl */ `#include <aomap_fragment>
      float handShade = smoothstep(0.05, 0.85, texture2D(aoMap, vAoMapUv).r);
      reflectedLight.directDiffuse *= handShade;
      reflectedLight.directSpecular *= handShade;`);
  };
  mat.customProgramCacheKey = () => `held-sprayer${kind}`;
}

/**
 * Milky, see-through plastic: only the bottle's own wall lets light through (collar, head and label stay solid),
 * thinner above the liquid, and solid again at grazing angles and under a highlight.
 */
function clearBottle(shader: Shader): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPart;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPart;')
    .replace('#include <opaque_fragment>', /* glsl */ `
      float wall = 1.0 - smoothstep(-0.0062, -0.0044, vPart.y);
      float label = smoothstep(0.03475, 0.0349, length(vPart.xz)) * smoothstep(-0.1692, -0.168, vPart.y) * (1.0 - smoothstep(-0.103, -0.1018, vPart.y));
      wall *= 1.0 - label;
      float filled = 1.0 - smoothstep(${(LEVEL - 0.001).toFixed(4)}, ${(LEVEL + 0.001).toFixed(4)}, vPart.y);
      float ndv = clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
      float thick = mix(0.4, 0.5, filled);
      thick += (1.0 - thick) * 0.75 * pow(1.0 - ndv, 2.2);
      thick = clamp(max(thick, 0.9 * max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b))), 0.0, 1.0);
      diffuseColor.a = mix(1.0, thick, wall);
      #include <opaque_fragment>`);
}

/** What shows through the bottle's wall: the dip tube, the liquid, and the bright line where its surface climbs the plastic. */
function bottleInside(envMap: THREE.Texture, tint: number): THREE.Group {
  const inside = new THREE.Group();
  inside.position.copy(SPRAYER_AT);
  const add = (geo: THREE.BufferGeometry, p: THREE.MeshStandardMaterialParameters, order: number): void => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ envMap, envMapIntensity: 0.9, roughness: 0.08, ...p }));
    mesh.renderOrder = order;
    inside.add(mesh);
  };
  add(new THREE.CylinderGeometry(0.0021, 0.0021, 0.168, 10).rotateX(0.05).translate(0, -0.098, 0.003), { color: 0xe9eef0, roughness: 0.4 }, 0);
  const body = [[0.0001, -0.186], ...WALL.map(([r, y]) => [r * 0.93, Math.max(y, -0.186)])].map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.LatheGeometry(body, 40), { color: tint, transparent: true, opacity: 0.5, depthWrite: false }, 3);
  const rim = 0.0264 * 0.95;
  add(new THREE.CircleGeometry(rim, 40).rotateX(-Math.PI / 2).translate(0, LEVEL, 0), { color: 0xcfeaf5, transparent: true, opacity: 0.5, depthWrite: false }, 3.1);
  add(new THREE.TorusGeometry(rim, 0.0007, 6, 48).rotateX(Math.PI / 2).translate(0, LEVEL + 0.0004, 0), { color: 0xf2fbff, transparent: true, opacity: 0.85, depthWrite: false }, 3.2);
  return inside;
}

/** The first two fingertips ride the trigger in as it turns, so the squeeze is the hand's and not the plastic's alone. */
function pressFingers(squeeze: THREE.IUniform<number>): (shader: Shader) => void {
  return (shader) => {
    shader.uniforms.uSqueeze = squeeze;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSqueeze;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        float onTrigger = (1.0 - smoothstep(-0.052, -0.022, position.z)) * smoothstep(-0.036, -0.026, position.y) * (1.0 - smoothstep(0.03, 0.044, position.x));
        transformed.z += onTrigger * sin(uSqueeze) * (${HINGE.y.toFixed(3)} - position.y);`);
  };
}

/**
 * The bake leaves a sliver of bare wrist between the glove's cuff and the coat sleeve. A nitrile cuff, tapered
 * along the forearm from the glove's wrist into the sleeve, covers it. Model-space numbers come from the baked hand
 * and sleeve: the wrist centre sits near (0.085, -0.055, 0.115), the sleeve opening near (0.17, -0.135, 0.245).
 */
function gloveCuff(envMap: THREE.Texture): THREE.Mesh {
  const from = new THREE.Vector3(0.088, -0.058, 0.118);
  const to = new THREE.Vector3(0.172, -0.137, 0.262);
  const len = from.distanceTo(to);
  // Smooth taper from the wrist, slightly rolled lip at the sleeve end
  const profile = [[0.026, 0], [0.029, 0.25], [0.033, 0.6], [0.037, 0.92], [0.039, 0.97], [0.036, 1]].map(([r, t]) => new THREE.Vector2(r, t * len));
  const geo = new THREE.LatheGeometry(profile, 24);
  geo.translate(0, -len / 2, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  const mat = new THREE.MeshStandardMaterial({ color: 0x4c6fcf, roughness: 0.46, metalness: 0, envMap, envMapIntensity: 0.7, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).add(to).multiplyScalar(0.5).add(SPRAYER_AT);
  return mesh;
}

export function buildSprayer(art: SprayerArt, glow: { color: number; emissive: number; intensity: number } | null): SprayerModel {
  const skin = (tinted: boolean, side: THREE.Side = THREE.FrontSide, gloss = false, kind = '', extra?: (shader: Shader) => void): THREE.MeshStandardMaterial => {
    const params: THREE.MeshPhysicalMaterialParameters = {
      map: art.map, normalMap: art.normalMap, normalMapType: THREE.ObjectSpaceNormalMap,
      aoMap: art.ormMap, roughnessMap: art.ormMap, metalnessMap: art.ormMap,
      roughness: 1, metalness: 1, envMap: art.envMap, envMapIntensity: 1.1, side,
    };
    // The bottle gets a wet clearcoat and a faint blue tint over the bake: polished HDPE, not chalk
    const mat = gloss
      ? new THREE.MeshPhysicalMaterial({ ...params, color: 0xe9f3ff, clearcoat: 0.75, clearcoatRoughness: 0.09, envMapIntensity: 1.3 })
      : new THREE.MeshStandardMaterial(params);
    if (tinted && glow) {
      mat.color.setHex(glow.color).lerp(new THREE.Color(1, 1, 1), 0.35);
      mat.emissive.setHex(glow.emissive);
      mat.emissiveIntensity = glow.intensity * 0.35;
    }
    shadeByOcclusion(mat, kind, extra);
    return mat;
  };
  const group = new THREE.Group();
  const add = (name: string, mat: THREE.MeshStandardMaterial): THREE.Mesh => {
    const mesh = new THREE.Mesh(art.parts.get(name)!, mat);
    mesh.position.copy(SPRAYER_AT);
    group.add(mesh);
    return mesh;
  };
  const squeeze = { value: 0 };
  const hand = add('sprayer_hand', skin(false, THREE.FrontSide, false, '-hand', pressFingers(squeeze)));
  const clear = skin(true, THREE.FrontSide, true, '-clear', clearBottle);
  clear.transparent = true;
  // After the liquid inside it, so that shows through the wall
  add('sprayer_body', clear).renderOrder = 4;
  group.add(bottleInside(art.envMap, glow ? glow.color : 0x4fa9d6));
  add('sprayer_sleeve', skin(false, THREE.DoubleSide));
  group.add(gloveCuff(art.envMap));
  const trigger = add('sprayer_trigger', skin(true, THREE.FrontSide, true));
  const hinge = new THREE.Group();
  hinge.position.copy(SPRAYER_AT).add(HINGE);
  trigger.position.copy(HINGE).negate();
  hinge.add(trigger);
  group.add(hinge);
  hand.onBeforeRender = () => {
    squeeze.value = -hinge.rotation.x;
  };
  return { group, trigger: hinge };
}
