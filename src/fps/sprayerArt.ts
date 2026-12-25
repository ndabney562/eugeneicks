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

/** The bake's occlusion also dims direct lamps: nothing in the hand casts real-time shadows on the rest of it. */
function shadeByOcclusion(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', /* glsl */ `#include <aomap_fragment>
      float handShade = smoothstep(0.05, 0.85, texture2D(aoMap, vAoMapUv).r);
      reflectedLight.directDiffuse *= handShade;
      reflectedLight.directSpecular *= handShade;`);
  };
  mat.customProgramCacheKey = () => 'held-sprayer';
}

export function buildSprayer(art: SprayerArt, glow: { color: number; emissive: number; intensity: number } | null): SprayerModel {
  const skin = (tinted: boolean, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      map: art.map, normalMap: art.normalMap, normalMapType: THREE.ObjectSpaceNormalMap,
      aoMap: art.ormMap, roughnessMap: art.ormMap, metalnessMap: art.ormMap,
      roughness: 1, metalness: 1, envMap: art.envMap, envMapIntensity: 1.1, side,
    });
    if (tinted && glow) {
      mat.color.setHex(glow.color).lerp(new THREE.Color(1, 1, 1), 0.35);
      mat.emissive.setHex(glow.emissive);
      mat.emissiveIntensity = glow.intensity * 0.35;
    }
    shadeByOcclusion(mat);
    return mat;
  };
  const group = new THREE.Group();
  const add = (name: string, mat: THREE.MeshStandardMaterial): THREE.Mesh => {
    const mesh = new THREE.Mesh(art.parts.get(name)!, mat);
    mesh.position.copy(SPRAYER_AT);
    group.add(mesh);
    return mesh;
  };
  const body = skin(true);
  add('sprayer_hand', skin(false));
  add('sprayer_body', body);
  add('sprayer_sleeve', skin(false, THREE.DoubleSide));
  const trigger = add('sprayer_trigger', body);
  const hinge = new THREE.Group();
  hinge.position.copy(SPRAYER_AT).add(HINGE);
  trigger.position.copy(HINGE).negate();
  hinge.add(trigger);
  group.add(hinge);
  return { group, trigger: hinge };
}
