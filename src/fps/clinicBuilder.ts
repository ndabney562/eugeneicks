import * as THREE from 'three';
import {
  createAsphaltTextures,
  createCeilingTextures,
  createFabricTexture,
  createFloorTextures,
  createPosterTexture,
  createSignTexture,
  createWallTextures,
  createWoodTexture,
} from './textures';

/** Kept for compatibility with enemy/weapon stat scaling (1m = 48 logical px). */
export const PX_TO_M = 1 / 48;
/** Realistic urgent-care drop ceiling height for tight CoD: Zombies FPS sightlines. */
export const WALL_HEIGHT = 3.05;
export const PLAYER_EYE_HEIGHT = 1.66;

const WORLD_W = 34.0;
const WORLD_H = 28.0;
const WALL_T = 0.28;

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  active: boolean;
  blocksLos: boolean;
}

export type PerkId = 'vitaminJug' | 'speedScrub' | 'doubleDose' | 'statShot';

export type InteractKind =
  | 'door'
  | 'crate'
  | 'supplyCart'
  | 'compounder'
  | 'perk'
  | 'wallBuy'
  | 'barricade'
  | 'powerSwitch'
  | 'trap'
  | 'eeSwitch'
  | 'scribeStation';

export interface ClinicTrap {
  id: string;
  label: string;
  center: THREE.Vector3;
  halfW: number;
  halfD: number;
  color: number;
  activeTimer: number;
  cooldownTimer: number;
  beamGroup: THREE.Group;
  interactable: Interactable;
}

export interface WindowBarricade {
  id: string;
  roomId: string;
  /** Where germs spawn outside the clinic building. */
  outsidePos: THREE.Vector3;
  /** Where germs stand right outside the frame to rip boards. */
  breachPos: THREE.Vector3;
  /** Where germs step inside the clinic once all planks are torn off. */
  insidePos: THREE.Vector3;
  /** Unit normal pointing into the clinic. */
  normal: THREE.Vector3;
  planks: number;
  maxPlanks: number;
  plankMeshes: THREE.Mesh[];
  glowMat: THREE.MeshStandardMaterial;
  breachSlime: THREE.Mesh;
  interactable: Interactable;
}

export interface Interactable {
  id: string;
  kind: InteractKind;
  position: THREE.Vector3;
  radius: number;
  label: string;
  cost: number;
  opensRoom?: string;
  perkId?: PerkId;
  weaponId?: string;
  barricade?: WindowBarricade;
  used?: boolean;
  mesh: THREE.Object3D;
  doorMesh?: THREE.Object3D;
  doorLed?: THREE.MeshStandardMaterial;
  collider?: BoxCollider;
  openProgress?: number;
  isOpening?: boolean;
  crateRollTimer?: number;
  trap?: ClinicTrap;
  eeIndex?: number;
}

export interface ClinicRoomZone {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  h: number;
  start?: boolean;
  tint: number;
}

export interface RoomLightRig {
  roomId: string;
  lights: THREE.PointLight[];
  emissivePanels: THREE.MeshStandardMaterial[];
  baseIntensity: number;
  flickerPhase: number;
  flickerSpeed: number;
  unlocked: boolean;
}

export interface BuiltClinic {
  group: THREE.Group;
  colliders: BoxCollider[];
  interactables: Interactable[];
  windows: WindowBarricade[];
  traps: ClinicTrap[];
  roomLights: RoomLightRig[];
  rooms: ClinicRoomZone[];
  unlockedRooms: Set<string>;
  playerSpawn: THREE.Vector3;
  isPowerOn: () => boolean;
  setPowerOn: (on: boolean) => void;
  activateTrap: (trapId: string) => boolean;
  resetSystems: () => void;
  unlockRoom: (roomId: string) => void;
  triggerCrateRoll: (crateId: string, durationSec: number) => void;
  getRoomAt: (x: number, z: number) => ClinicRoomZone | null;
  getFloorHeightAt: (x: number, z: number) => number;
  getActiveWindows: () => WindowBarricade[];
  resetBarricades: () => void;
  update: (dt: number, elapsed: number, bossActive: boolean, swarmActive?: boolean) => void;
}

/**
 * Purpose-built 3D CoD: Zombies urgent-care arena directly inspired by Noah's real clinic
 * ground-floor plan (src/data/clinic.ts):
 * - Waiting Room & Reception (start) with Manager's Office & Elevator on the south
 * - 360-degree Hallway Loop wrapping around the central Lab island
 * - Exam Rooms 1-4 along the north corridor, Exam Rooms 5-7 along the east wing
 * - Supply Closet & Bathroom on the west, X-Ray Suite in the southeast corner
 */
const ROOM_ZONES: ClinicRoomZone[] = [
  { id: 'waiting', name: 'Waiting Room & Reception', x: 0, z: 17.5, w: 19.0, h: 10.5, start: true, tint: 0xdcebe8 },
  { id: 'halls', name: 'Central Hallways', x: 6.4, z: 6.8, w: 20.0, h: 10.7, tint: 0xcbe4df },
  { id: 'lab', name: 'Central Lab', x: 9.6, z: 9.8, w: 13.6, h: 5.2, tint: 0xc8c2df },
  { id: 'westWing', name: 'Supply & Restroom', x: 0, z: 6.8, w: 6.4, h: 10.7, tint: 0xbde2f0 },
  { id: 'examNorth', name: 'Exam Wing (Rooms 1-4)', x: 0, z: 0, w: 23.2, h: 6.8, tint: 0xc5e8d9 },
  { id: 'examEast', name: 'Exam Wing (Rooms 5-7)', x: 26.4, z: 0, w: 7.6, h: 17.5, tint: 0xc5e8d9 },
  { id: 'xray', name: 'X-Ray Suite', x: 19.0, z: 17.5, w: 15.0, h: 10.5, tint: 0x9ab0bc },
  { id: 'upstairs', name: 'Upstairs Breakroom & Records', x: -12.4, z: 16.0, w: 6.0, h: 11.6, tint: 0xd9e8d8 },
  { id: 'ambulanceBay', name: 'Ambulance Bay', x: 0, z: 28.0, w: 14.0, h: 7.5, tint: 0x2b343d },
];

function createChalkWallBuyTexture(title: string, cost: number, shape: 'soaker' | 'fogger' | 'uv' | 'launcher'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  // Subtle chalk smudge halo
  const grad = ctx.createRadialGradient(256, 118, 20, 256, 118, 210);
  grad.addColorStop(0, 'rgba(125, 249, 255, 0.22)');
  grad.addColorStop(1, 'rgba(125, 249, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Hand-drawn chalk weapon silhouette
  ctx.strokeStyle = '#e0f7ff';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 14;

  ctx.beginPath();
  if (shape === 'soaker') {
    // Pump rifle silhouette
    ctx.moveTo(75, 130); ctx.lineTo(135, 112); ctx.lineTo(395, 112); ctx.lineTo(425, 102);
    ctx.moveTo(135, 112); ctx.lineTo(118, 165); ctx.lineTo(148, 165); ctx.lineTo(162, 128);
    ctx.rect(205, 84, 105, 28); // pressurized tank
    ctx.rect(235, 124, 95, 20); // pump slide
  } else if (shape === 'fogger') {
    // Wide aerosol fogger
    ctx.rect(120, 86, 150, 74);
    ctx.moveTo(270, 102); ctx.lineTo(390, 86); ctx.lineTo(390, 150); ctx.lineTo(270, 134);
    ctx.moveTo(155, 160); ctx.lineTo(140, 192);
  } else if (shape === 'uv') {
    // Sleek UV-C emitter wand
    ctx.rect(95, 106, 260, 28);
    ctx.moveTo(355, 96); ctx.lineTo(415, 120); ctx.lineTo(355, 144);
    ctx.moveTo(145, 134); ctx.lineTo(130, 176);
  } else {
    // Rotary drum launcher
    ctx.rect(95, 98, 290, 34);
    ctx.arc(235, 132, 38, 0, Math.PI * 2);
    ctx.moveTo(135, 132); ctx.lineTo(118, 182);
  }
  ctx.stroke();

  // Chalk lettering
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 32px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 212);
  ctx.fillStyle = '#fde047';
  ctx.font = '900 26px Inter, system-ui, sans-serif';
  ctx.fillText(`$${cost} COPAYS`, 256, 244);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildClinic3D(scene: THREE.Scene, ultraQuality: boolean): BuiltClinic {
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const interactables: Interactable[] = [];
  const windows: WindowBarricade[] = [];
  const traps: ClinicTrap[] = [];
  const roomLights: RoomLightRig[] = [];
  const unlockedRooms = new Set<string>(['waiting']);
  let powerOn = false;

  // Shared PBR material library
  const wallTex = createWallTextures(2);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map,
    roughnessMap: wallTex.roughnessMap,
    normalMap: wallTex.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.82,
    metalness: 0.05,
  });

  const ceilTex = createCeilingTextures(Math.round(WORLD_W / 2.0), Math.round(WORLD_H / 2.0));
  const ceilMat = new THREE.MeshStandardMaterial({
    map: ceilTex.map,
    roughnessMap: ceilTex.roughnessMap,
    normalMap: ceilTex.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.9,
    metalness: 0.08,
  });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.24, metalness: 0.86 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.34, metalness: 0.82 });
  const woodTex = createWoodTexture(3, 1);
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    roughnessMap: woodTex.roughnessMap,
    normalMap: woodTex.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.62,
    metalness: 0.05,
  });
  const plankMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    color: 0xd6a66a,
    roughness: 0.78,
    metalness: 0.04,
  });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5da, roughness: 0.38, metalness: 0.08 });
  const fabricTex = createFabricTexture('#2a4454', 2, 2);
  const chairBlueMat = new THREE.MeshStandardMaterial({
    map: fabricTex.map,
    roughnessMap: fabricTex.roughnessMap,
    bumpMap: fabricTex.bumpMap,
    bumpScale: 0.015,
    roughness: 0.86,
    metalness: 0.02,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xdff6ff,
    roughness: 0.12,
    metalness: 0.16,
    transparent: true,
    opacity: 0.3,
  });
  const frostedDoorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x99d6ea,
    emissive: 0x0b2a35,
    emissiveIntensity: 0.38,
    roughness: 0.28,
    metalness: 0.14,
    transparent: true,
    opacity: 0.65,
  });

  // Helper: solid wall segment with collider (supports elevated floors via baseY)
  const addWallAtY = (x1: number, z1: number, x2: number, z2: number, baseY: number, idPrefix = 'wall'): void => {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minZ = Math.min(z1, z2);
    const maxZ = Math.max(z1, z2);
    const w = Math.max(WALL_T, maxX - minX);
    const d = Math.max(WALL_T, maxZ - minZ);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_HEIGHT, d), wallMat);
    mesh.position.set(cx, baseY + WALL_HEIGHT / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({
      id: `${idPrefix}_${colliders.length}`,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      active: true,
      blocksLos: true,
    });
  };
  const addWall = (x1: number, z1: number, x2: number, z2: number, idPrefix = 'wall'): void =>
    addWallAtY(x1, z1, x2, z2, 0, idPrefix);

  // Helper: buyable sliding clinic door
  const addDoor = (
    cx: number,
    cz: number,
    width: number,
    horizontal: boolean,
    label: string,
    opensRoom: string,
    cost: number,
  ): void => {
    const w = horizontal ? width : WALL_T;
    const d = horizontal ? WALL_T : width;
    const collider: BoxCollider = {
      id: `door_${opensRoom}_${colliders.length}`,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      active: true,
      blocksLos: true,
    };
    colliders.push(collider);

    const doorRoot = new THREE.Group();
    doorRoot.position.set(cx, 0, cz);

    const header = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.44, d + 0.14), darkMetalMat);
    header.position.y = WALL_HEIGHT - 0.22;
    doorRoot.add(header);

    // 3D architectural side jambs
    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(
        new THREE.BoxGeometry(horizontal ? 0.12 : w + 0.12, WALL_HEIGHT, horizontal ? d + 0.12 : 0.12),
        darkMetalMat,
      );
      jamb.position.set(horizontal ? s * (width * 0.5 - 0.04) : 0, WALL_HEIGHT * 0.5, horizontal ? 0 : s * (width * 0.5 - 0.04));
      doorRoot.add(jamb);
    }

    const leafGroup = new THREE.Group();
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(horizontal ? w * 0.96 : w * 0.72, WALL_HEIGHT * 0.85, horizontal ? d * 0.72 : d * 0.96),
      steelMat,
    );
    leaf.castShadow = true;
    leafGroup.add(leaf);

    const win = new THREE.Mesh(
      new THREE.BoxGeometry(horizontal ? w * 0.64 : w * 0.82, 0.95, horizontal ? d * 0.82 : d * 0.64),
      frostedDoorGlassMat,
    );
    win.position.y = 0.48;
    leafGroup.add(win);

    const plaqueTex = createSignTexture(label, `$${cost} COPAYS`, '#12212b', '#fde047', '#f59e0b');
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      emissive: 0xf59e0b,
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.95,
      roughness: 0.35,
    });
    const faceW = Math.max(w, d) * 0.78;
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(horizontal ? faceW : w * 0.88, 0.4, horizontal ? d * 0.88 : faceW),
      plaqueMat,
    );
    plaque.position.y = -0.12;
    leafGroup.add(plaque);

    leafGroup.position.y = WALL_HEIGHT * 0.43;
    doorRoot.add(leafGroup);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), ledMat);
    led.position.y = WALL_HEIGHT - 0.46;
    doorRoot.add(led);

    group.add(doorRoot);

    interactables.push({
      id: `door_${opensRoom}_${interactables.length}`,
      kind: 'door',
      position: new THREE.Vector3(cx, 1.35, cz),
      radius: 2.9,
      label: `OPEN ${label}`,
      cost,
      opensRoom,
      mesh: doorRoot,
      doorMesh: leafGroup,
      doorLed: ledMat,
      collider,
    });
  };

  // Helper: Barricaded CoD Zombies Entry Window / Clinic Vent!
  const addWindowBarricade = (
    id: string,
    roomId: string,
    x: number,
    z: number,
    side: 'n' | 's' | 'e' | 'w',
    baseY = 0,
  ): void => {
    const normal = new THREE.Vector3(
      side === 'w' ? 1 : side === 'e' ? -1 : 0,
      0,
      side === 'n' ? 1 : side === 's' ? -1 : 0,
    );
    const rotY = side === 'n' ? 0 : side === 's' ? Math.PI : side === 'w' ? Math.PI / 2 : -Math.PI / 2;

    const root = new THREE.Group();
    root.position.set(x, baseY, z);
    root.rotation.y = rotY;

    // Dark recessed exterior frame + bio-fog backing
    const frameW = 1.9;
    const frameH = 2.15;
    const sillH = 0.25;
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x0b2920,
      emissive: 0x10b981,
      emissiveIntensity: 0.45,
      roughness: 0.9,
    });
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(frameW - 0.14, frameH - 0.14), glowMat);
    backing.position.set(0, sillH + frameH / 2, -0.06);
    root.add(backing);

    // Steel window jambs & header
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(frameW + 0.16, 0.14, 0.34), darkMetalMat);
    topBar.position.set(0, sillH + frameH, 0.05);
    root.add(topBar);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(frameW + 0.16, 0.26, 0.36), darkMetalMat);
    botBar.position.set(0, 0.13, 0.05);
    root.add(botBar);
    for (const sx of [-frameW / 2, frameW / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, frameH, 0.34), darkMetalMat);
      post.position.set(sx, sillH + frameH / 2, 0.05);
      root.add(post);
    }

    // 5 Wooden / Caution-Tape Barricade Planks that germs tear off one by one!
    const plankMeshes: THREE.Mesh[] = [];
    const plankHeights = [0.55, 0.9, 1.25, 1.6, 1.95];
    const plankTilts = [0.05, -0.04, 0.07, -0.05, 0.03];
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(frameW + 0.06, 0.18, 0.07), plankMat);
      p.position.set(0, plankHeights[i], 0.17);
      p.rotation.z = plankTilts[i];
      p.castShadow = true;
      root.add(p);
      plankMeshes.push(p);
    }

    group.add(root);

    const basePos = new THREE.Vector3(x, baseY, z);
    const outsidePos = basePos.clone().addScaledVector(normal, -2.9);
    const breachPos = basePos.clone().addScaledVector(normal, -0.78);
    const insidePos = basePos.clone().addScaledVector(normal, 1.05);

    const inter: Interactable = {
      id: `barricade_${id}`,
      kind: 'barricade',
      position: basePos.clone().addScaledVector(normal, 0.65).setY(baseY + 1.2),
      radius: 2.35,
      label: 'REBUILD BARRICADE (+$10)',
      cost: 0,
      mesh: root,
    };

    const breachSlime = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 14),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    breachSlime.rotation.x = -Math.PI / 2;
    breachSlime.position.set(0, 0.012, 0.82);
    breachSlime.visible = false;
    root.add(breachSlime);

    const win: WindowBarricade = {
      id,
      roomId,
      outsidePos,
      breachPos,
      insidePos,
      normal,
      planks: 5,
      maxPlanks: 5,
      plankMeshes,
      glowMat,
      breachSlime,
      interactable: inter,
    };
    inter.barricade = win;
    windows.push(win);
    interactables.push(inter);
  };

  // Helper: Glowing CoD Chalk Wall-Buy Weapon
  const addWallBuy = (
    weaponId: string,
    title: string,
    cost: number,
    shape: 'soaker' | 'fogger' | 'uv' | 'launcher',
    x: number,
    z: number,
    rotY: number,
    baseY = 0,
  ): void => {
    const tex = createChalkWallBuyTexture(title, cost, shape);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0x38bdf8,
      emissiveMap: tex,
      emissiveIntensity: 1.15,
      transparent: true,
      roughness: 0.4,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.88), mat);
    mesh.position.set(x, baseY + 1.52, z);
    mesh.rotation.y = rotY;
    group.add(mesh);

    interactables.push({
      id: `wallbuy_${weaponId}`,
      kind: 'wallBuy',
      weaponId,
      position: new THREE.Vector3(x, baseY + 1.4, z),
      radius: 2.5,
      label: `BUY ${title}`,
      cost,
      mesh,
    });
  };

  // Helper: Prop collider + simple box helper
  const addBoxCollider = (id: string, cx: number, cz: number, w: number, d: number, blocksLos = false): void => {
    colliders.push({
      id,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      active: true,
      blocksLos,
    });
  };

  // 1. Floors & Overhead Fluorescent Lighting Rigs per Room
  for (const room of ROOM_ZONES) {
    const cx = room.x + room.w / 2;
    const cz = room.z + room.h / 2;
    const fTex = room.id === 'ambulanceBay'
      ? createAsphaltTextures(4, 3)
      : createFloorTextures(room.tint, Math.max(2, Math.round(room.w / 2.2)), Math.max(2, Math.round(room.h / 2.2)));
    const fMat = new THREE.MeshStandardMaterial({
      map: fTex.map,
      roughnessMap: fTex.roughnessMap,
      normalMap: fTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: room.id === 'ambulanceBay' ? 0.88 : 0.76,
      metalness: 0.05,
    });
    const floorY = room.id === 'upstairs' ? 3.6 : 0;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(room.w, room.h), fMat);
    floorMesh.rotation.x = -Math.PI / 2;
    // Slight y offset for Lab over Halls floor overlap
    floorMesh.position.set(cx, room.id === 'lab' ? 0.004 : floorY, cz);
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    const unlocked = !!room.start;
    const rig: RoomLightRig = {
      roomId: room.id,
      lights: [],
      emissivePanels: [],
      baseIntensity: room.id === 'xray' ? 2.6 : 3.4,
      flickerPhase: Math.random() * 100,
      flickerSpeed: room.id === 'waiting' ? 4.2 : 3.1,
      unlocked,
    };

    const cols = Math.max(1, Math.min(2, Math.round(room.w / 8.5)));
    const rows = Math.max(1, Math.min(2, Math.round(room.h / 7.5)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lx = room.x + ((c + 0.5) / cols) * room.w;
        const lz = room.z + ((r + 0.5) / rows) * room.h;
        if (room.id === 'halls' && lx > 9.6 && lx < 23.2 && lz > 9.8 && lz < 15.0) continue;

        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.62), darkMetalMat);
        housing.position.set(lx, floorY + WALL_HEIGHT - 0.035, lz);
        group.add(housing);

        const panelMat = new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          emissive: room.id === 'xray' ? 0x38bdf8 : 0xbae6fd,
          emissiveIntensity: unlocked ? 0.95 : 0.14,
          roughness: 0.35,
        });
        rig.emissivePanels.push(panelMat);

        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.48), panelMat);
        panel.rotation.x = Math.PI / 2;
        panel.position.set(lx, floorY + WALL_HEIGHT - 0.075, lz);
        group.add(panel);

        const pLight = new THREE.PointLight(
          room.id === 'xray' ? 0x38bdf8 : 0xdbeafe,
          unlocked ? rig.baseIntensity : 0.7,
          14.5,
          1.85,
        );
        pLight.position.set(lx, floorY + WALL_HEIGHT - 0.3, lz);
        if (ultraQuality && room.id === 'waiting' && r === 0 && c === 0) {
          pLight.castShadow = true;
          pLight.shadow.mapSize.set(1024, 1024);
          pLight.shadow.bias = -0.001;
        }
        group.add(pLight);
        rig.lights.push(pLight);
      }
    }
    roomLights.push(rig);
  }

  // 2. Drop Ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W, WORLD_H), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(WORLD_W / 2, WALL_HEIGHT, WORLD_H / 2);
  group.add(ceiling);

  // 3. Outer Perimeter Walls (solid around the entire 34m x 28m clinic, split on west for Upstairs & south for Ambulance Bay)
  addWall(0, 0, WORLD_W, WALL_T, 'outer_n');
  addWall(0, WORLD_H - WALL_T, 2.4, WORLD_H, 'outer_s_w');
  addDoor(3.6, WORLD_H - WALL_T / 2, 2.4, true, 'AMBULANCE BAY', 'ambulanceBay', 550);
  addWall(4.8, WORLD_H - WALL_T, WORLD_W, WORLD_H, 'outer_s_e');
  addWall(0, 0, WALL_T, 21.6, 'outer_w_n');
  addDoor(0.0, 22.8, 2.4, false, 'UPSTAIRS WING', 'upstairs', 650);
  addWall(0, 24.0, WALL_T, WORLD_H, 'outer_w_s');
  addWall(WORLD_W - WALL_T, 0, WORLD_W, WORLD_H, 'outer_e');

  // 4. Interior Architecture inspired by Noah's Real Clinic Ground Floor
  // --- Waiting Room / South Divider (z = 17.5) ---
  addWall(0, 17.5, 6.4, 17.5, 'div_wait_west'); // separates Waiting from Supply/Restroom
  addDoor(8.0, 17.5, 3.2, true, 'HALLWAYS', 'halls', 250); // Main starter gate!
  addWall(9.6, 17.5, 23.2, 17.5, 'div_wait_hall'); // north wall of Reception / south of Hallway
  addDoor(24.8, 17.5, 3.2, true, 'X-RAY SUITE', 'xray', 600); // East Hall -> X-Ray
  addWall(26.4, 17.5, WORLD_W, 17.5, 'div_east_xray');

  // --- Waiting Room / X-Ray Divider (x = 19.0, z = 17.5..28.0) ---
  addWall(19.0, 17.5, 19.0, 23.4, 'div_rec_xray_n');
  addDoor(19.0, 24.8, 2.8, false, 'X-RAY SUITE', 'xray', 600); // Reception -> X-Ray shortcut!
  addWall(19.0, 26.2, 19.0, WORLD_H, 'div_rec_xray_s');

  // --- West Utility Wing (Supply Closet & Bathroom 2: x = 0..6.4, z = 6.8..17.5) ---
  addWall(6.4, 6.8, 6.4, 10.9, 'div_west_n');
  addDoor(6.4, 12.2, 2.6, false, 'SUPPLY & BATH', 'westWing', 200);
  addWall(6.4, 13.5, 6.4, 17.5, 'div_west_s');
  // Partial divider between Supply Closet & Bathroom
  addWall(0, 12.2, 3.6, 12.2, 'div_sc_bath');

  // --- Central Lab Island (x = 9.6..23.2, z = 9.8..15.0) ---
  addWall(9.6, 9.8, 23.2, 9.8, 'lab_n');
  addWall(9.6, 15.0, 23.2, 15.0, 'lab_s');
  // West Lab Wall with Door
  addWall(9.6, 9.8, 9.6, 11.2, 'lab_w1');
  addDoor(9.6, 12.4, 2.4, false, 'CENTRAL LAB', 'lab', 500);
  addWall(9.6, 13.6, 9.6, 15.0, 'lab_w2');
  // East Lab Wall with Door (both open when Lab is unlocked!)
  addWall(23.2, 9.8, 23.2, 11.2, 'lab_e1');
  addDoor(23.2, 12.4, 2.4, false, 'CENTRAL LAB', 'lab', 500);
  addWall(23.2, 13.6, 23.2, 15.0, 'lab_e2');

  // --- North Exam Wing (Exam Rooms 1-4: x = 0..23.2, z = 0..6.8) ---
  addWall(0, 6.8, 10.2, 6.8, 'examn_s1');
  addDoor(11.6, 6.8, 2.8, true, 'EXAM ROOMS 1-4', 'examNorth', 350);
  addWall(13.0, 6.8, 18.2, 6.8, 'examn_s2');
  addDoor(19.6, 6.8, 2.8, true, 'EXAM ROOMS 1-4', 'examNorth', 350);
  addWall(21.0, 6.8, 23.2, 6.8, 'examn_s3');
  addWall(23.2, 0, 23.2, 6.8, 'examn_e');
  // Interior partitions between EX 1, EX 2, EX 3, EX 4 with 2.2m pass-through gaps
  for (const exX of [5.8, 11.6, 17.4]) {
    addWall(exX, 0, exX, 3.6, `ex_part_${exX}`);
  }

  // --- East Exam Wing (Exam Rooms 5-7: x = 26.4..34.0, z = 0..17.5) ---
  addWall(26.4, 0, 26.4, 4.0, 'exame_w1');
  addDoor(26.4, 5.4, 2.8, false, 'EXAM ROOMS 5-7', 'examEast', 450);
  addWall(26.4, 6.8, 26.4, 12.2, 'exame_w2');
  addDoor(26.4, 13.6, 2.8, false, 'EXAM ROOMS 5-7', 'examEast', 450);
  addWall(26.4, 15.0, 26.4, 17.5, 'exame_w3');
  // Interior dividers for EX 5 / EX 6 / EX 7 with 2.2m pass-through gaps
  addWall(29.2, 5.8, WORLD_W, 5.8, 'ex5_6');
  addWall(29.2, 11.8, WORLD_W, 11.8, 'ex6_7');

  // 5. Barricaded Entry Windows (11 Total across all clinic zones!)
  // Start Room (Waiting Room): 3 windows
  addWindowBarricade('front_entrance', 'waiting', 8.2, WORLD_H - 0.16, 's');
  addWindowBarricade('west_side_door', 'waiting', 0.16, 20.4, 'w');
  addWindowBarricade('west_front_win', 'waiting', 0.16, 25.2, 'w');
  // Central Hallways: 1 north staff door
  addWindowBarricade('staff_north', 'halls', 24.8, 0.16, 'n');
  // West Supply & Bath: 1 exterior vent
  addWindowBarricade('west_utility', 'westWing', 0.16, 14.8, 'w');
  // North Exam Wing: 2 exterior windows
  addWindowBarricade('exam1_north', 'examNorth', 2.9, 0.16, 'n');
  addWindowBarricade('exam3_north', 'examNorth', 14.5, 0.16, 'n');
  // East Exam Wing: 2 exterior windows
  addWindowBarricade('exam5_east', 'examEast', WORLD_W - 0.16, 3.0, 'e');
  addWindowBarricade('exam7_east', 'examEast', WORLD_W - 0.16, 14.6, 'e');
  // X-Ray Suite: 2 exterior doors/windows
  addWindowBarricade('egress_south', 'xray', 29.0, WORLD_H - 0.16, 's');
  addWindowBarricade('xray_east', 'xray', WORLD_W - 0.16, 22.8, 'e');

  // 6. Glowing CoD Chalk Wall-Buy Weapons (6 across the clinic + Upstairs + Ambulance Bay!)
  addWallBuy('bleachSoaker', 'BLEACH SOAKER', 500, 'soaker', 12.4, 17.68, 0); // Waiting Room north wall!
  addWallBuy('lysolFogger', 'LYSOL FOGGER', 750, 'fogger', 16.4, 9.62, Math.PI); // North Corridor Lab wall
  addWallBuy('uvWand', 'UV-C WAND', 1000, 'uv', 23.38, 12.4, Math.PI / 2); // East Corridor Lab wall
  addWallBuy('gelLauncher', 'GEL LAUNCHER', 1250, 'launcher', 26.58, 9.2, Math.PI / 2); // Exam East interior wall
  addWallBuy('peroxideFoamer', 'PEROXIDE FOAMER', 650, 'fogger', -12.08, 20.0, Math.PI / 2, 3.6); // Upstairs Wing
  addWallBuy('defib', 'DEFIB PADDLES', 900, 'uv', 0.34, 31.8, Math.PI / 2, 0); // Ambulance Bay

  // Wall-mounted Emergency Bulkhead Strobes (crimson pulse when Main Power is off, steady teal when on)
  const emergencyBulbMats: THREE.MeshStandardMaterial[] = [];
  for (const [bx, bz] of [[11.8, 17.68], [16.4, 9.62], [24.8, 17.68]] as const) {
    const cage = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.12), darkMetalMat);
    cage.position.set(bx, 2.55, bz);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), bulbMat);
    bulb.position.set(bx, 2.55, bz + 0.05);
    group.add(cage, bulb);
    emergencyBulbMats.push(bulbMat);
  }

  // 7. Clinic Furniture & Landmark Props (grounded, tight, clean kiting lanes)
  // Reception Desk with Glass Sneeze-Guard, EHR Monitor & Warm Lamp
  buildReceptionDesk(group, 12.4, 21.6, 3.8, 1.1, { woodMat, graniteMat, steelMat, darkMetalMat, glassMat });
  addBoxCollider('reception_desk', 12.4, 21.6, 3.8, 1.1, false);

  // Elevator Bay in south-east Waiting Room (iconic from Noah's real floor plan!)
  const elev = new THREE.Mesh(new THREE.BoxGeometry(2.2, WALL_HEIGHT - 0.1, 2.2), steelMat);
  elev.position.set(17.4, (WALL_HEIGHT - 0.1) / 2, 26.4);
  group.add(elev);
  addBoxCollider('elevator', 17.4, 26.4, 2.2, 2.2, true);
  const elevSignTex = createSignTexture('ELEVATOR', 'OUT OF SERVICE', '#1a1111', '#fda4af', '#ef4444');
  const elevSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.38, 0.08),
    new THREE.MeshStandardMaterial({ map: elevSignTex, emissive: 0xef4444, emissiveMap: elevSignTex, emissiveIntensity: 0.7 }),
  );
  elevSign.position.set(16.25, 2.3, 26.4);
  elevSign.rotation.y = -Math.PI / 2;
  group.add(elevSign);

  // Waiting Room Chair Rows (west side, generous kiting loop around them)
  buildChairRow(group, 3.6, 21.4, 3.2, 0.78, { chairBlueMat, steelMat, darkMetalMat });
  addBoxCollider('chairs_1', 3.6, 21.4, 3.2, 0.78, false);
  buildChairRow(group, 3.6, 24.4, 3.2, 0.78, { chairBlueMat, steelMat, darkMetalMat });
  addBoxCollider('chairs_2', 3.6, 24.4, 3.2, 0.78, false);

  // Welcome Banner above Reception
  const welcomeTex = createSignTexture('EUGENELAND', 'URGENT CARE CLINIC', '#0b252c', '#7fffd4', '#14b8a6');
  const welcomeSign = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.9, 0.1),
    new THREE.MeshStandardMaterial({ map: welcomeTex, emissive: 0x14b8a6, emissiveMap: welcomeTex, emissiveIntensity: 0.9 }),
  );
  welcomeSign.position.set(14.8, 2.35, 17.7);
  group.add(welcomeSign);

  // Glowing Crimson EXIT Sign above Front Entrance Window
  const exitTex = createSignTexture('EXIT', 'BARRICADE & HOLD', '#2a0505', '#ff4d4d', '#ef4444');
  const exitSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.4, 0.12),
    new THREE.MeshStandardMaterial({ map: exitTex, emissive: 0xff2222, emissiveMap: exitTex, emissiveIntensity: 1.7 }),
  );
  exitSign.position.set(8.2, 2.68, WORLD_H - 0.34);
  group.add(exitSign);

  // Exam Tables in Exam Rooms 1-4 & 5-7
  for (const [ex, ez] of [[2.8, 2.4], [14.5, 2.4], [20.4, 2.4], [31.2, 2.8], [31.2, 8.8], [31.2, 14.8]]) {
    buildExamTable(group, ex, ez, steelMat);
    addBoxCollider(`exam_tbl_${ex}_${ez}`, ex, ez, 1.8, 0.95, false);
  }

  // Lab Benches + Compounding Station (Pack-a-Punch) in Central Lab
  const compPos = new THREE.Vector3(16.4, 0, 12.4);
  const compGroup = buildCompoundingStation(steelMat, darkMetalMat);
  compGroup.position.copy(compPos);
  group.add(compGroup);
  addBoxCollider('compounder_lab', compPos.x, compPos.z, 1.5, 1.0, false);
  interactables.push({
    id: 'compounder_lab',
    kind: 'compounder',
    position: compPos.clone().setY(1.2),
    radius: 2.9,
    label: 'COMPOUNDING STATION (UPGRADE)',
    cost: 500,
    mesh: compGroup,
  });

  // X-Ray Gantry Machine in X-Ray Suite
  buildXrayMachine(group, 26.8, 22.8, darkMetalMat, steelMat);
  addBoxCollider('xray_machine', 26.8, 22.8, 3.0, 1.6, false);

  // Mystery Supply Crates (3 locations: Central Hallway + East Exam Wing + Upstairs Breakroom)
  addMysteryCrate(group, colliders, interactables, 21.8, 16.4, darkMetalMat);
  addMysteryCrate(group, colliders, interactables, 28.0, 2.2, darkMetalMat);
  addMysteryCrate(group, colliders, interactables, -10.6, 18.2, darkMetalMat, 3.6);

  // ── UPSTAIRS STAIRWELL & BREAKROOM/RECORDS WING (x: -12.4..-6.4, z: 16.0..27.6, y = 3.6m) ──
  const UP_Y = 3.6;
  const STAIR_STEPS = 18;
  const stairStepW = 6.2 / STAIR_STEPS;
  const stairStepH = UP_Y / STAIR_STEPS;
  for (let s = 0; s < STAIR_STEPS; s++) {
    const sx = -0.2 - (s + 0.5) * stairStepW;
    const sy = (s + 0.5) * stairStepH;
    const tread = new THREE.Mesh(
      new THREE.BoxGeometry(stairStepW + 0.04, stairStepH, 2.8),
      s % 2 === 0 ? steelMat : graniteMat,
    );
    tread.position.set(sx, sy, 22.8);
    tread.receiveShadow = true;
    group.add(tread);
  }
  // Sloped stairwell ceiling & warm lighting
  const stairCeil = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 3.0), ceilMat);
  stairCeil.position.set(-3.3, UP_Y / 2 + WALL_HEIGHT + 0.15, 22.8);
  stairCeil.rotation.z = -Math.atan2(UP_Y, 6.2);
  group.add(stairCeil);
  const stairLight = new THREE.PointLight(0xfde68a, 2.2, 10, 1.8);
  stairLight.position.set(-3.3, UP_Y / 2 + 2.4, 22.8);
  group.add(stairLight);

  // Stairwell side guard walls & colliders (z = 21.4 and z = 24.2)
  for (const [gz, idSuffix] of [[21.26, 'n'], [24.34, 's']] as const) {
    const railWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, UP_Y + WALL_HEIGHT, WALL_T), wallMat);
    railWall.position.set(-3.2, (UP_Y + WALL_HEIGHT) / 2, gz);
    group.add(railWall);
    colliders.push({
      id: `stair_wall_${idSuffix}`,
      minX: -6.4,
      maxX: -0.1,
      minZ: gz - WALL_T / 2,
      maxZ: gz + WALL_T / 2,
      active: true,
      blocksLos: true,
    });
  }

  // Upstairs Perimeter Walls (y = 3.6m) & Ceiling (y = 3.6 + WALL_HEIGHT)
  addWallAtY(-12.4, 16.0, -12.4 + WALL_T, 27.6, UP_Y, 'up_w');
  addWallAtY(-12.4, 16.0, -6.4, 16.0 + WALL_T, UP_Y, 'up_n');
  addWallAtY(-12.4, 27.6 - WALL_T, -6.4, 27.6, UP_Y, 'up_s');
  addWallAtY(-6.4 - WALL_T, 16.0, -6.4, 21.4, UP_Y, 'up_e_n');
  addWallAtY(-6.4 - WALL_T, 24.2, -6.4, 27.6, UP_Y, 'up_e_s');

  const upCeil = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 11.8), ceilMat);
  upCeil.rotation.x = Math.PI / 2;
  upCeil.position.set(-9.4, UP_Y + WALL_HEIGHT, 21.8);
  group.add(upCeil);

  // Upstairs Breakroom & Records Props
  const breakTable = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.78, 1.1), woodMat);
  breakTable.position.set(-9.4, UP_Y + 0.39, 25.0);
  group.add(breakTable);
  addBoxCollider('upstairs_table', -9.4, 25.0, 1.8, 1.1, false);

  const recordsCab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 2.2), darkMetalMat);
  recordsCab.position.set(-11.7, UP_Y + 0.75, 25.4);
  group.add(recordsCab);
  addBoxCollider('upstairs_records', -11.7, 25.4, 0.7, 2.2, false);

  const upSignTex = createSignTexture('BREAKROOM & RECORDS', 'UPSTAIRS WING', '#0b252c', '#7fffd4', '#14b8a6');
  const upSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.36, 0.08),
    new THREE.MeshStandardMaterial({ map: upSignTex, emissive: 0x14b8a6, emissiveMap: upSignTex, emissiveIntensity: 0.9 }),
  );
  upSign.position.set(-9.4, UP_Y + 2.35, 16.25);
  group.add(upSign);

  // Upstairs Barricaded Window on west wall
  addWindowBarricade('upstairs_west', 'upstairs', -12.24, 22.8, 'w', UP_Y);

  // ── AMBULANCE BAY OUTDOOR WING (x: 0..14, z: 28..35.5) ──
  addWall(0, 28.0, WALL_T, 35.5, 'amb_w');
  addWall(14.0 - WALL_T, 28.0, 14.0, 35.5, 'amb_e');
  addWall(0, 35.5 - WALL_T, 14.0, 35.5, 'amb_s');
  addWindowBarricade('ambulance_south', 'ambulanceBay', 3.6, 35.34, 's', 0);

  // Exterior night-sky canopy, stars & twin tall parking-lot streetlights with volumetric light cones
  const skyCanopy = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 16),
    new THREE.MeshBasicMaterial({ color: 0x050b14, side: THREE.DoubleSide }),
  );
  skyCanopy.rotation.x = Math.PI / 2;
  skyCanopy.position.set(7.0, 9.5, 32.0);
  group.add(skyCanopy);

  const starMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  for (let s = 0; s < 24; s++) {
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), starMat);
    star.position.set(
      -2 + ((s * 3.7) % 18),
      8.8 + (s % 3) * 0.2,
      28.5 + ((s * 2.3) % 9.5),
    );
    group.add(star);
  }

  // Painted yellow bay parking lines on the asphalt
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.72 });
  for (const lz of [30.2, 33.8]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.14), stripeMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(9.4, 0.015, lz);
    group.add(line);
  }

  // Twin tall exterior streetlights with glowing sodium-white lamps & volumetric cones
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.085,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const [px, pz] of [[1.2, 34.4], [12.8, 29.2]] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.4, 10), darkMetalMat);
    pole.position.set(px, 2.7, pz);
    group.add(pole);
    const lampHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 2.6 }),
    );
    lampHead.position.set(px + (px < 7 ? 0.35 : -0.35), 5.35, pz);
    group.add(lampHead);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.2, 16, 1, true), coneMat);
    cone.position.set(px + (px < 7 ? 0.35 : -0.35), 2.7, pz);
    group.add(cone);
    const stLight = new THREE.PointLight(0xfef3c7, 3.6, 14, 1.6);
    stLight.position.set(px + (px < 7 ? 0.35 : -0.35), 4.9, pz);
    group.add(stLight);
  }

  // Parked 3D Emergency Ambulance with flashing red/blue lightbar
  const ambGroup = new THREE.Group();
  ambGroup.position.set(9.6, 0, 32.0);
  const ambBody = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 1.85, 2.15),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.22 }),
  );
  ambBody.position.set(0.4, 1.25, 0);
  ambBody.castShadow = true;
  ambGroup.add(ambBody);
  const ambCab = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.35, 2.05),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.24 }),
  );
  ambCab.position.set(-2.35, 0.98, 0);
  ambGroup.add(ambCab);
  const ambStripe = new THREE.Mesh(
    new THREE.BoxGeometry(4.44, 0.26, 2.18),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.4 }),
  );
  ambStripe.position.set(0.4, 1.15, 0);
  ambGroup.add(ambStripe);
  for (const [wx, wz] of [[-2.1, -1.05], [-2.1, 1.05], [1.6, -1.05], [1.6, 1.05]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14), darkMetalMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.42, wz);
    ambGroup.add(wheel);
  }
  const ambRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.4 });
  const ambBlueMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.4 });
  const barRed = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.72), ambRedMat);
  barRed.position.set(-1.3, 2.24, -0.45);
  const barBlue = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.72), ambBlueMat);
  barBlue.position.set(-1.3, 2.24, 0.45);
  ambGroup.add(barRed, barBlue);
  group.add(ambGroup);
  addBoxCollider('parked_ambulance', 9.2, 32.0, 5.8, 2.3, true);

  // Wall-mounted clinical sanitizer dispensers & exam IV stands for richer 3D silhouettes
  for (const [sx, sz, rotY] of [[15.5, 17.68, 0], [8.2, 7.05, 0], [23.38, 14.2, Math.PI / 2]] as const) {
    const disp = new THREE.Group();
    disp.position.set(sx, 1.32, sz);
    disp.rotation.y = rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.11), steelMat);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf }),
    );
    led.position.set(0, 0.08, 0.06);
    disp.add(body, led);
    group.add(disp);
  }
  for (const [ix, iz] of [[1.4, 2.0], [13.2, 2.0], [32.6, 2.2]] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 1.85, 8), steelMat);
    pole.position.set(ix, 0.92, iz);
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.22, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.4, transparent: true, opacity: 0.8 }),
    );
    bag.position.set(ix + 0.1, 1.72, iz);
    group.add(pole, bag);
  }

  // Supply Carts (Full Ammo Refill: West Supply Closet + X-Ray Suite)
  addSupplyCart(group, colliders, interactables, 2.2, 9.2, steelMat);
  addSupplyCart(group, colliders, interactables, 21.2, 26.4, steelMat);

  // Framed Clinic Posters + X-Ray Lightbox
  addClinicPosters(group, darkMetalMat);

  // 4 Perk-a-Cola Machines spread across the clinic wings
  addClinicPerkMachines(group, colliders, interactables, steelMat, darkMetalMat);

  // Main Power Breaker Panel (Supply Closet), 2 Clinic Traps, 3 Easter Egg Switches & Scribe Drone Dock
  const powerRig = addMainPowerPanel(group, interactables, steelMat, darkMetalMat);
  addClinicTrap(group, interactables, traps, 'trap_uv', 'UV-C HALLWAY STERILIZER', 16.4, 8.2, 2.2, 1.35, 0xa855f7, darkMetalMat);
  addClinicTrap(group, interactables, traps, 'trap_xray', 'X-RAY PULSE GATE', 24.8, 20.4, 2.2, 1.6, 0x38bdf8, darkMetalMat);
  addEasterEggSwitch(group, interactables, 1, 16.25, 25.4, -Math.PI / 2, darkMetalMat);
  addEasterEggSwitch(group, interactables, 2, 21.8, 0.36, 0, darkMetalMat);
  addEasterEggSwitch(group, interactables, 3, 32.0, 27.62, Math.PI, darkMetalMat);
  addScribeDroneDock(group, colliders, interactables, 10.8, 16.7, steelMat, darkMetalMat);

  scene.add(group);

  const unlockRoom = (roomId: string): void => {
    unlockedRooms.add(roomId);
    for (const rig of roomLights) {
      if (rig.roomId === roomId) rig.unlocked = true;
    }
    for (const inter of interactables) {
      if (inter.kind === 'door' && inter.opensRoom === roomId && !inter.used) {
        inter.used = true;
        inter.isOpening = true;
        inter.openProgress = 0;
        if (inter.collider) {
          inter.collider.active = false;
          inter.collider.blocksLos = false;
        }
        if (inter.doorLed) {
          inter.doorLed.color.setHex(0x22c55e);
          inter.doorLed.emissive.setHex(0x22c55e);
        }
      }
    }
  };

  const getRoomAt = (x: number, z: number): ClinicRoomZone | null => {
    // Check Lab before Halls since Lab sits inside Halls' bounding rect
    for (const id of ['ambulanceBay', 'upstairs', 'lab', 'waiting', 'westWing', 'examNorth', 'examEast', 'xray', 'halls']) {
      const r = ROOM_ZONES.find((z0) => z0.id === id);
      if (r && x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.h) return r;
    }
    return null;
  };

  const getFloorHeightAt = (x: number, z: number): number => {
    if (x <= -6.4 && z >= 15.8 && z <= 27.8) return 3.6;
    if (x < -0.2 && x > -6.4 && z >= 21.2 && z <= 24.4) {
      return Math.max(0, Math.min(3.6, ((-0.2 - x) / 6.2) * 3.6));
    }
    return 0;
  };

  const getActiveWindows = (): WindowBarricade[] => windows.filter((w) => unlockedRooms.has(w.roomId));

  const triggerCrateRoll = (crateId: string, durationSec: number): void => {
    const inter = interactables.find((i) => i.id === crateId && i.kind === 'crate');
    if (inter) inter.crateRollTimer = durationSec;
  };

  const setPowerOn = (on: boolean): void => {
    powerOn = on;
    powerRig.leverPivot.rotation.x = on ? -0.85 : 0.7;
    powerRig.ledMat.color.setHex(on ? 0x22c55e : 0xef4444);
    powerRig.ledMat.emissive.setHex(on ? 0x22c55e : 0xef4444);
    const pInter = interactables.find((i) => i.kind === 'powerSwitch');
    if (pInter) pInter.used = on;
  };

  const activateTrap = (trapId: string): boolean => {
    const t = traps.find((tr) => tr.id === trapId);
    if (!t || t.activeTimer > 0 || t.cooldownTimer > 0) return false;
    t.activeTimer = 10.0;
    t.cooldownTimer = 26.0;
    t.beamGroup.visible = true;
    return true;
  };

  const resetSystems = (): void => {
    setPowerOn(false);
    for (const t of traps) {
      t.activeTimer = 0;
      t.cooldownTimer = 0;
      t.beamGroup.visible = false;
    }
    for (const inter of interactables) {
      if (inter.kind === 'eeSwitch') {
        inter.used = false;
        const led = inter.mesh.getObjectByName('eeLed') as THREE.Mesh | undefined;
        if (led) {
          const m = led.material as THREE.MeshStandardMaterial;
          m.color.setHex(0xf59e0b);
          m.emissive.setHex(0xf59e0b);
        }
      }
    }
  };

  const resetBarricades = (): void => {
    for (const w of windows) {
      w.planks = w.maxPlanks;
      w.breachSlime.visible = false;
      for (const m of w.plankMeshes) m.visible = true;
    }
  };

  const update = (dt: number, elapsed: number, bossActive: boolean, swarmActive = false): void => {
    for (const inter of interactables) {
      if (inter.kind === 'door' && inter.isOpening && inter.doorMesh) {
        inter.openProgress = Math.min(1, (inter.openProgress ?? 0) + dt * 2.4);
        const eased = 1 - Math.pow(1 - inter.openProgress, 3);
        inter.doorMesh.position.y = WALL_HEIGHT * 0.43 + eased * (WALL_HEIGHT * 0.85);
        if (inter.openProgress >= 1) {
          inter.isOpening = false;
          inter.doorMesh.visible = false;
        }
      }
      if (inter.kind === 'crate') {
        const lidLight = inter.mesh.getObjectByName('crateBeacon') as THREE.Mesh | undefined;
        const lidPivot = inter.mesh.getObjectByName('crateLidPivot');
        const holo = inter.mesh.getObjectByName('crateHologram') as THREE.Mesh | undefined;
        const rolling = (inter.crateRollTimer ?? 0) > 0;
        if (rolling) {
          inter.crateRollTimer = Math.max(0, (inter.crateRollTimer ?? 0) - dt);
        }
        if (lidPivot) {
          lidPivot.rotation.x = THREE.MathUtils.lerp(lidPivot.rotation.x, rolling ? -1.45 : 0, Math.min(1, dt * 7));
        }
        if (holo) {
          holo.visible = rolling;
          if (rolling) {
            holo.position.y = 1.25 + Math.sin(elapsed * 8) * 0.14;
            holo.rotation.y = elapsed * 5.2;
            holo.rotation.x = elapsed * 2.4;
            const mat = holo.material as THREE.MeshStandardMaterial;
            const hue = (elapsed * 1.1) % 1;
            mat.color.setHSL(hue, 0.9, 0.62);
            mat.emissive.setHSL(hue, 0.9, 0.55);
          }
        }
        if (lidLight) {
          (lidLight.material as THREE.MeshStandardMaterial).emissiveIntensity = (rolling ? 2.8 : 1.4) + Math.sin(elapsed * (rolling ? 14 : 4.5)) * 0.7;
        }
      }
    }

    for (const w of windows) {
      const openRatio = 1 - w.planks / w.maxPlanks;
      w.glowMat.emissiveIntensity = 0.35 + openRatio * 0.75 + Math.sin(elapsed * 3.2) * 0.12;
      w.breachSlime.visible = w.planks <= 2;
    }

    for (const t of traps) {
      if (t.activeTimer > 0) {
        t.activeTimer = Math.max(0, t.activeTimer - dt);
        t.beamGroup.visible = t.activeTimer > 0;
        t.beamGroup.scale.y = 0.96 + Math.sin(elapsed * 28) * 0.04;
      }
      if (t.cooldownTimer > 0) {
        t.cooldownTimer = Math.max(0, t.cooldownTimer - dt);
      }
    }

    const flash = Math.sin(elapsed * 11) > 0;
    ambRedMat.emissiveIntensity = flash ? 3.2 : 0.25;
    ambBlueMat.emissiveIntensity = flash ? 0.25 : 3.2;

    const strobe = 0.6 + 2.6 * Math.abs(Math.sin(elapsed * 4.5));
    for (const bm of emergencyBulbMats) {
      if (!powerOn) {
        bm.color.setHex(0xef4444);
        bm.emissive.setHex(0xef4444);
        bm.emissiveIntensity = strobe;
      } else {
        bm.color.setHex(0x14b8a6);
        bm.emissive.setHex(0x14b8a6);
        bm.emissiveIntensity = 0.85;
      }
    }

    for (const rig of roomLights) {
      const powerScale = powerOn ? 1.0 : rig.roomId === 'waiting' ? 0.72 : 0.56;
      const targetIntensity = (rig.unlocked ? rig.baseIntensity : 0.65) * powerScale;
      const flicker =
        rig.unlocked && Math.sin(elapsed * rig.flickerSpeed + rig.flickerPhase) > (powerOn ? 0.968 : 0.92) ? 0.42 : 1.0;

      for (const light of rig.lights) {
        if (bossActive && rig.unlocked) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);
          light.color.setRGB(1.0, 0.28 + 0.25 * pulse, 0.28 + 0.25 * pulse);
          light.intensity = targetIntensity * (0.75 + 0.4 * pulse);
        } else if (swarmActive && rig.unlocked) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.4);
          light.color.setRGB(0.22 + 0.14 * pulse, 0.95, 0.48 + 0.22 * pulse);
          light.intensity = targetIntensity * (0.58 + 0.35 * pulse);
        } else if (!powerOn && rig.unlocked) {
          light.color.setHex(rig.roomId === 'waiting' ? 0xfde68a : 0xfca5a5);
          light.intensity = THREE.MathUtils.lerp(light.intensity, targetIntensity * flicker, Math.min(1, dt * 6));
        } else {
          light.color.setHex(rig.roomId === 'xray' ? 0x38bdf8 : 0xdbeafe);
          light.intensity = THREE.MathUtils.lerp(light.intensity, targetIntensity * flicker, Math.min(1, dt * 8));
        }
      }
      for (const mat of rig.emissivePanels) {
        mat.emissiveIntensity = rig.unlocked ? (swarmActive ? 0.55 : powerOn ? 0.95 : 0.36) * flicker : 0.12;
      }
    }
  };

  return {
    group,
    colliders,
    interactables,
    windows,
    traps,
    roomLights,
    rooms: ROOM_ZONES,
    unlockedRooms,
    playerSpawn: new THREE.Vector3(7.6, PLAYER_EYE_HEIGHT, 23.2),
    isPowerOn: () => powerOn,
    setPowerOn,
    activateTrap,
    resetSystems,
    unlockRoom,
    triggerCrateRoll,
    getRoomAt,
    getFloorHeightAt,
    getActiveWindows,
    resetBarricades,
    update,
  };
}

function buildReceptionDesk(
  parent: THREE.Group,
  cx: number,
  cz: number,
  w: number,
  d: number,
  mats: {
    woodMat: THREE.MeshStandardMaterial;
    graniteMat: THREE.MeshStandardMaterial;
    steelMat: THREE.MeshStandardMaterial;
    darkMetalMat: THREE.MeshStandardMaterial;
    glassMat: THREE.MeshStandardMaterial;
  },
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.96, d), mats.woodMat);
  body.position.y = 0.54;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.07, d + 0.12), mats.graniteMat);
  top.position.y = 1.06;
  g.add(top);

  const shield = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.56, 0.03), mats.glassMat);
  shield.position.set(0, 1.4, d * 0.34);
  g.add(shield);

  const warmAccent = new THREE.PointLight(0xfde68a, 1.7, 7.5, 2.0);
  warmAccent.position.set(0, 1.65, 0.3);
  g.add(warmAccent);

  const mon = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 0.035), mats.darkMetalMat);
  mon.position.set(-w * 0.18, 1.32, -0.14);
  g.add(mon);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.47, 0.27),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.9 }),
  );
  screen.position.set(-w * 0.18, 1.32, -0.12);
  g.add(screen);

  parent.add(g);
}

function buildChairRow(
  parent: THREE.Group,
  cx: number,
  cz: number,
  w: number,
  d: number,
  mats: { chairBlueMat: THREE.MeshStandardMaterial; steelMat: THREE.MeshStandardMaterial; darkMetalMat: THREE.MeshStandardMaterial },
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const count = 4;
  const slotW = w / count;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.06, 0.08), mats.darkMetalMat);
  beam.position.set(0, 0.34, 0);
  g.add(beam);

  for (let i = 0; i < count; i++) {
    const lx = -w / 2 + (i + 0.5) * slotW;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(slotW * 0.8, 0.09, d * 0.68), mats.chairBlueMat);
    seat.position.set(lx, 0.44, 0.04);
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(slotW * 0.78, 0.46, 0.08), mats.chairBlueMat);
    back.position.set(lx, 0.72, -d * 0.3);
    back.rotation.x = -0.14;
    g.add(back);
  }
  parent.add(g);
}

function buildExamTable(parent: THREE.Group, cx: number, cz: number, steelMat: THREE.MeshStandardMaterial): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.68), steelMat);
  base.position.y = 0.35;
  g.add(base);
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.15, 0.86),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.48 }),
  );
  pad.position.y = 0.78;
  g.add(pad);
  parent.add(g);
}

function buildXrayMachine(
  parent: THREE.Group,
  cx: number,
  cz: number,
  darkMetalMat: THREE.MeshStandardMaterial,
  steelMat: THREE.MeshStandardMaterial,
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const table = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.86, 1.1), darkMetalMat);
  table.position.y = 0.43;
  g.add(table);
  const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.5, 0.42), steelMat);
  col.position.set(-0.9, 1.25, -0.4);
  g.add(col);
  const emitter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.32, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 2.0 }),
  );
  emitter.position.set(0.15, 1.92, 0);
  g.add(emitter);
  parent.add(g);
}

function addMysteryCrate(
  parent: THREE.Group,
  colliders: BoxCollider[],
  interactables: Interactable[],
  cx: number,
  cz: number,
  darkMetalMat: THREE.MeshStandardMaterial,
  baseY = 0,
): void {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.7, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x1e3a4c, roughness: 0.42, metalness: 0.58 }),
  );
  base.position.y = 0.35;
  g.add(base);
  const lidPivot = new THREE.Group();
  lidPivot.name = 'crateLidPivot';
  lidPivot.position.set(0, 0.7, -0.45);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 0.98), darkMetalMat);
  lid.position.set(0, 0.07, 0.45);
  lidPivot.add(lid);
  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.08, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x22d3ee, emissiveIntensity: 1.8 }),
  );
  beacon.name = 'crateBeacon';
  beacon.position.set(0, 0.16, 0.45);
  lidPivot.add(beacon);
  g.add(lidPivot);

  const holo = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xfacc15, emissiveIntensity: 2.2, roughness: 0.15 }),
  );
  holo.name = 'crateHologram';
  holo.position.set(0, 1.15, 0);
  holo.visible = false;
  g.add(holo);
  parent.add(g);

  colliders.push({
    id: `crate_${cx}_${cz}`,
    minX: cx - 0.8,
    maxX: cx + 0.8,
    minZ: cz - 0.5,
    maxZ: cz + 0.5,
    active: true,
    blocksLos: false,
  });
  interactables.push({
    id: `crate_${interactables.length}`,
    kind: 'crate',
    position: new THREE.Vector3(cx, baseY + 1.0, cz),
    radius: 2.6,
    label: 'MYSTERY SUPPLY CRATE',
    cost: 350,
    mesh: g,
  });
}

function addSupplyCart(
  parent: THREE.Group,
  colliders: BoxCollider[],
  interactables: Interactable[],
  cx: number,
  cz: number,
  steelMat: THREE.MeshStandardMaterial,
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.72), steelMat);
  frame.position.y = 0.45;
  g.add(frame);
  const jug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.18, 0.38, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.2 }),
  );
  jug.position.set(0, 1.09, 0);
  g.add(jug);
  parent.add(g);

  colliders.push({
    id: `supply_${cx}_${cz}`,
    minX: cx - 0.65,
    maxX: cx + 0.65,
    minZ: cz - 0.42,
    maxZ: cz + 0.42,
    active: true,
    blocksLos: false,
  });
  interactables.push({
    id: `supply_${interactables.length}`,
    kind: 'supplyCart',
    position: new THREE.Vector3(cx, 1.0, cz),
    radius: 2.6,
    label: 'SUPPLY CART (FULL AMMO)',
    cost: 100,
    mesh: g,
  });
}

function buildCompoundingStation(
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.95), darkMetalMat);
  base.position.y = 0.5;
  g.add(base);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.8), steelMat);
  hood.position.set(0, 1.45, -0.05);
  g.add(hood);
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.68, 16),
    new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xd946ef, emissiveIntensity: 2.2 }),
  );
  core.position.set(0, 1.42, 0.16);
  g.add(core);
  const signTex = createSignTexture('COMPOUNDER', 'PACK-A-PUNCH LAB', '#1f0b2e', '#f0abfc', '#d946ef');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.32, 0.08),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xd946ef, emissiveMap: signTex, emissiveIntensity: 1.1 }),
  );
  sign.position.set(0, 2.1, 0.32);
  g.add(sign);
  return g;
}

function addClinicPosters(parent: THREE.Group, darkMetalMat: THREE.MeshStandardMaterial): void {
  const posters: Array<{ variant: 'hands' | 'pain' | 'copay' | 'xray'; x: number; z: number; rotY: number; emissive: number }> = [
    { variant: 'hands', x: 3.4, z: 17.68, rotY: 0, emissive: 0.12 },
    { variant: 'copay', x: 4.8, z: 17.68, rotY: 0, emissive: 0.12 },
    { variant: 'xray', x: 26.8, z: 17.7, rotY: 0, emissive: 0.95 },
  ];
  for (const spec of posters) {
    const g = new THREE.Group();
    g.position.set(spec.x, 1.75, spec.z);
    g.rotation.y = spec.rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.24, 0.05), darkMetalMat);
    g.add(frame);
    const tex = createPosterTexture(spec.variant);
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 1.16),
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: spec.variant === 'xray' ? 0x38bdf8 : 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: spec.emissive,
      }),
    );
    art.position.z = 0.03;
    g.add(art);
    parent.add(g);
  }

  const roomSigns: Array<{ title: string; sub: string; x: number; z: number; rotY: number; border: string; glow: number }> = [
    { title: 'EXAM 1', sub: 'NORTH WING', x: 2.9, z: 0.34, rotY: 0, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'EXAM 2', sub: 'NORTH WING', x: 8.7, z: 0.34, rotY: 0, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'EXAM 3', sub: 'NORTH WING', x: 14.5, z: 0.34, rotY: 0, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'EXAM 4', sub: 'NORTH WING', x: 20.3, z: 0.34, rotY: 0, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'EXAM 5', sub: 'EAST WING', x: 33.6, z: 2.8, rotY: -Math.PI / 2, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'EXAM 6', sub: 'EAST WING', x: 33.6, z: 8.8, rotY: -Math.PI / 2, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'EXAM 7', sub: 'EAST WING', x: 33.6, z: 14.8, rotY: -Math.PI / 2, border: '#2dd4bf', glow: 0x14b8a6 },
    { title: 'SUPPLY CLOSET', sub: 'AMMO & CART', x: 3.2, z: 7.04, rotY: 0, border: '#38bdf8', glow: 0x0ea5e9 },
    { title: 'RESTROOM', sub: 'WEST WING', x: 3.2, z: 12.42, rotY: 0, border: '#38bdf8', glow: 0x0ea5e9 },
    { title: 'CENTRAL LAB', sub: 'COMPOUNDING', x: 16.4, z: 15.22, rotY: 0, border: '#e879f9', glow: 0xd946ef },
    { title: 'X-RAY SUITE', sub: 'RADIOLOGY', x: 26.8, z: 27.62, rotY: Math.PI, border: '#38bdf8', glow: 0x0ea5e9 },
  ];
  for (const s of roomSigns) {
    const tex = createSignTexture(s.title, s.sub, '#0b1c24', '#e0f2fe', s.border);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.34, 0.06),
      new THREE.MeshStandardMaterial({ map: tex, emissive: s.glow, emissiveMap: tex, emissiveIntensity: 0.72 }),
    );
    sign.position.set(s.x, 2.38, s.z);
    sign.rotation.y = s.rotY;
    parent.add(sign);
  }
}

function addClinicPerkMachines(
  parent: THREE.Group,
  colliders: BoxCollider[],
  interactables: Interactable[],
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
): void {
  const machines: Array<{
    perkId: PerkId;
    title: string;
    sub: string;
    label: string;
    cost: number;
    x: number;
    z: number;
    rotY: number;
    bodyColor: number;
    glowColor: number;
    bgHex: string;
    fgHex: string;
    borderHex: string;
  }> = [
    {
      perkId: 'vitaminJug',
      title: 'VITAMIN-JUG',
      sub: '+60 MAX HP & REGEN',
      label: 'VITAMIN-JUG (+60 MAX HP)',
      cost: 450,
      x: 8.6,
      z: 0.85,
      rotY: 0,
      bodyColor: 0x991b1b,
      glowColor: 0xf43f5e,
      bgHex: '#2b0910',
      fgHex: '#fda4af',
      borderHex: '#f43f5e',
    },
    {
      perkId: 'speedScrub',
      title: 'SPEED-SCRUB',
      sub: '2× REFILL & +18% SPEED',
      label: 'SPEED-SCRUB (FAST REFILL)',
      cost: 400,
      x: 7.3,
      z: 7.6,
      rotY: Math.PI / 2,
      bodyColor: 0x065f46,
      glowColor: 0x10b981,
      bgHex: '#05291e',
      fgHex: '#6ee7b7',
      borderHex: '#10b981',
    },
    {
      perkId: 'doubleDose',
      title: 'DOUBLE-DOSE',
      sub: '+40% ROF & +35% DMG',
      label: 'DOUBLE-DOSE (+DMG & ROF)',
      cost: 500,
      x: 19.8,
      z: 10.6,
      rotY: 0,
      bodyColor: 0x92400e,
      glowColor: 0xf59e0b,
      bgHex: '#2e1605',
      fgHex: '#fde047',
      borderHex: '#f59e0b',
    },
    {
      perkId: 'statShot',
      title: 'STAT-SHOT',
      sub: '2× PURGE & +30% CRIT',
      label: 'STAT-SHOT (+CRIT & PURGE)',
      cost: 450,
      x: 20.4,
      z: 18.4,
      rotY: 0,
      bodyColor: 0x3b0764,
      glowColor: 0xa855f7,
      bgHex: '#1b0730',
      fgHex: '#e9d5ff',
      borderHex: '#a855f7',
    },
  ];

  for (const m of machines) {
    const g = new THREE.Group();
    g.position.set(m.x, 0, m.z);
    g.rotation.y = m.rotY;

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.98, 0.68),
      new THREE.MeshStandardMaterial({ color: m.bodyColor, roughness: 0.34, metalness: 0.42 }),
    );
    cab.position.y = 0.99;
    g.add(cab);

    for (const side of [-0.5, 0.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.0, 0.7), steelMat);
      rail.position.set(side, 1.0, 0);
      g.add(rail);
    }

    const signTex = createSignTexture(m.title, m.sub, m.bgHex, m.fgHex, m.borderHex);
    const marquee = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.4, 0.08),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: m.glowColor,
        emissiveMap: signTex,
        emissiveIntensity: 1.25,
      }),
    );
    marquee.position.set(0, 1.7, 0.34);
    g.add(marquee);

    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.1), darkMetalMat);
    chute.position.set(0, 0.45, 0.32);
    g.add(chute);

    const glow = new THREE.PointLight(m.glowColor, 2.0, 6.0, 2.0);
    glow.position.set(0, 1.45, 0.72);
    g.add(glow);

    parent.add(g);

    colliders.push({
      id: `perk_${m.perkId}`,
      minX: m.x - 0.58,
      maxX: m.x + 0.58,
      minZ: m.z - 0.46,
      maxZ: m.z + 0.46,
      active: true,
      blocksLos: false,
    });

    interactables.push({
      id: `perk_${m.perkId}`,
      kind: 'perk',
      perkId: m.perkId,
      position: new THREE.Vector3(m.x, 1.2, m.z),
      radius: 2.7,
      label: m.label,
      cost: m.cost,
      mesh: g,
    });
  }
}

function addMainPowerPanel(
  parent: THREE.Group,
  interactables: Interactable[],
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
): { leverPivot: THREE.Group; ledMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  g.position.set(1.8, 1.45, 7.05);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.0, 0.22), darkMetalMat);
  g.add(box);
  const signTex = createSignTexture('MAIN POWER', 'FLIP BREAKER', '#2a0909', '#fde047', '#ef4444');
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.26),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xef4444, emissiveMap: signTex, emissiveIntensity: 1.1 }),
  );
  sign.position.set(0, 0.3, 0.12);
  g.add(sign);

  const ledMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), ledMat);
  led.position.set(0.22, -0.05, 0.13);
  g.add(led);

  const leverPivot = new THREE.Group();
  leverPivot.position.set(-0.08, -0.15, 0.12);
  leverPivot.rotation.x = 0.7;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 8), steelMat);
  arm.position.y = 0.16;
  leverPivot.add(arm);
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }),
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.y = 0.34;
  leverPivot.add(handle);
  g.add(leverPivot);

  const glow = new THREE.PointLight(0xf59e0b, 1.6, 5.5, 2.0);
  glow.position.set(0, 0.1, 0.5);
  g.add(glow);
  parent.add(g);

  interactables.push({
    id: 'main_power_switch',
    kind: 'powerSwitch',
    position: new THREE.Vector3(1.8, 1.35, 7.25),
    radius: 2.6,
    label: 'RESTORE MAIN CLINIC POWER',
    cost: 0,
    mesh: g,
  });
  return { leverPivot, ledMat };
}

function addClinicTrap(
  parent: THREE.Group,
  interactables: Interactable[],
  traps: ClinicTrap[],
  id: string,
  label: string,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  color: number,
  darkMetalMat: THREE.MeshStandardMaterial,
): void {
  const root = new THREE.Group();
  root.position.set(cx, 0, cz);

  const emitter = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.6, 0.16, 0.24), darkMetalMat);
  emitter.position.set(0, WALL_HEIGHT - 0.16, 0);
  root.add(emitter);

  const beamGroup = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = -2; i <= 2; i++) {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, WALL_HEIGHT - 0.2, 8), beamMat);
    beam.position.set((i / 2) * (halfW * 0.7), (WALL_HEIGHT - 0.2) / 2, 0);
    beamGroup.add(beam);
  }
  const floorPad = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 1.8, halfD * 1.6), beamMat);
  floorPad.rotation.x = -Math.PI / 2;
  floorPad.position.y = 0.025;
  beamGroup.add(floorPad);
  beamGroup.visible = false;
  root.add(beamGroup);

  // Control switch pedestal on the edge of the trap zone
  const sw = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.16), darkMetalMat);
  sw.position.set(-halfW * 0.85, 1.35, halfD * 0.85);
  root.add(sw);
  const swLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.0 }),
  );
  swLed.position.set(-halfW * 0.85, 1.46, halfD * 0.85 + 0.09);
  root.add(swLed);

  parent.add(root);

  const inter: Interactable = {
    id,
    kind: 'trap',
    position: new THREE.Vector3(cx - halfW * 0.85, 1.3, cz + halfD * 0.85),
    radius: 2.8,
    label: `ACTIVATE ${label}`,
    cost: 250,
    mesh: root,
  };
  const trap: ClinicTrap = {
    id,
    label,
    center: new THREE.Vector3(cx, 0, cz),
    halfW,
    halfD,
    color,
    activeTimer: 0,
    cooldownTimer: 0,
    beamGroup,
    interactable: inter,
  };
  inter.trap = trap;
  traps.push(trap);
  interactables.push(inter);
}

function addEasterEggSwitch(
  parent: THREE.Group,
  interactables: Interactable[],
  index: number,
  x: number,
  z: number,
  rotY: number,
  darkMetalMat: THREE.MeshStandardMaterial,
): void {
  const g = new THREE.Group();
  g.position.set(x, 1.45, z);
  g.rotation.y = rotY;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.14), darkMetalMat);
  g.add(box);
  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 2.0 }),
  );
  led.name = 'eeLed';
  led.position.set(0, 0.08, 0.09);
  g.add(led);
  parent.add(g);

  interactables.push({
    id: `ee_switch_${index}`,
    kind: 'eeSwitch',
    eeIndex: index,
    position: new THREE.Vector3(x, 1.35, z),
    radius: 2.5,
    label: `OVERRIDE LOCKDOWN SWITCH ${index}/3`,
    cost: 0,
    mesh: g,
  });
}

function addScribeDroneDock(
  parent: THREE.Group,
  colliders: BoxCollider[],
  interactables: Interactable[],
  cx: number,
  cz: number,
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.95, 14), darkMetalMat);
  ped.position.y = 0.48;
  g.add(ped);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14), steelMat);
  pad.position.y = 0.98;
  g.add(pad);
  const holo = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 1.8, transparent: true, opacity: 0.72 }),
  );
  holo.position.y = 1.32;
  g.add(holo);
  const signTex = createSignTexture('SCRIBE DRONE', '$750 AUTO-SPRAY', '#072226', '#7fffd4', '#14b8a6');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.28, 0.06),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0x14b8a6, emissiveMap: signTex, emissiveIntensity: 0.9 }),
  );
  sign.position.set(0, 1.85, 0);
  g.add(sign);
  parent.add(g);

  colliders.push({
    id: 'scribe_dock',
    minX: cx - 0.48,
    maxX: cx + 0.48,
    minZ: cz - 0.48,
    maxZ: cz + 0.48,
    active: true,
    blocksLos: false,
  });
  interactables.push({
    id: 'scribe_dock',
    kind: 'scribeStation',
    position: new THREE.Vector3(cx, 1.2, cz),
    radius: 2.6,
    label: 'DEPLOY AI SCRIBE DRONE (45s)',
    cost: 750,
    mesh: g,
  });
}
