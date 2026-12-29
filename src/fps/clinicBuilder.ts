import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createAsphaltTextures,
  createBioSlimeDecalTexture,
  createBiohazardBinTexture,
  createCeilingTextures,
  createContactShadowTexture,
  createCrateStencilTexture,
  createEhrScreenTexture,
  createFabricTexture,
  createFloorTextures,
  createHazardStripeTexture,
  createLightShaftTexture,
  createMagazineTexture,
  createOutbreakTvTexture,
  createPosterTexture,
  createDoorViewTexture,
  createNightStreetTexture,
  createOakTexture,
  createSoftParticleTexture,
  createWaitingCeilingTexture,
  createWaitingWallTextures,
  type DoorViewKind,
  createPressureGaugeTexture,
  createQuarantineMistTexture,
  createSignTexture,
  createWallTextures,
  createWetPuddleTexture,
  createWoodTexture,
  createXrayDisplayTexture,
} from './textures';
import { getGraphicsPreset } from './graphicsPresets';
import { ClinicStatusMonitor, MedCrateRig } from './medCrate';
import { computeCeilingFanSpeed, computeStormLightning } from './tacticalFx';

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
  | 'scribeStation'
  | 'exfilRadio'
  | 'epiStation'
  | 'chemBench';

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

/** What the scanned Waiting Room art takes over once it has loaded (waitingRoomArt.ts). */
export interface WaitingRoomSlots {
  /** The clinic itself, to find kept fittings that stand in this room. */
  root: THREE.Object3D;
  /** Code-made pieces shown until then, and for good if the art can't load. */
  standIns: THREE.Object3D[];
  rig: RoomLightRig;
  oakMats: THREE.MeshStandardMaterial[];
  /** Kept pieces that should reflect the room they stand in. */
  probeMats: THREE.MeshStandardMaterial[];
  screenMat: THREE.MeshStandardMaterial;
  magazineMats: THREE.MeshStandardMaterial[];
  radioPedestal: THREE.Mesh;
  /** Doors off this room: signs and lock lamps hang on them, so they open with the leaves. */
  doors: WaitingDoor[];
  /** Boarded windows whose view is replaced; `lights` are the green lamps behind and in front of the boards. */
  windows: { root: THREE.Group; seesStreet: boolean; lights: THREE.PointLight[] }[];
  /** Lens of the alarm by the hall door; the clinic flashes it. */
  alarmLens: THREE.MeshStandardMaterial;
  chalkMat: THREE.MeshStandardMaterial;
  addCollider: (id: string, cx: number, cz: number, w: number, d: number) => void;
  /** Called each frame after the room's lights have moved. */
  onLight?: () => void;
}

export interface WaitingDoor {
  leaf: THREE.Group;
  frame: THREE.Group;
  /** Which way the room lies along the door's own z. */
  roomSide: 1 | -1;
  leafWidth: number;
  leafDepth: number;
  frameDepth: number;
  label: string;
  cost: number;
  lockLamp: THREE.MeshStandardMaterial;
}

export interface BuiltClinic {
  waitingSlots: WaitingRoomSlots;
  group: THREE.Group;
  colliders: BoxCollider[];
  interactables: Interactable[];
  windows: WindowBarricade[];
  traps: ClinicTrap[];
  roomLights: RoomLightRig[];
  rooms: ClinicRoomZone[];
  unlockedRooms: Set<string>;
  playerSpawn: THREE.Vector3;
  exfilExtractPos: THREE.Vector3;
  setExfilBeaconActive: (active: boolean) => void;
  isPowerOn: () => boolean;
  setPowerOn: (on: boolean) => void;
  activateTrap: (trapId: string) => boolean;
  resetSystems: () => void;
  unlockRoom: (roomId: string) => void;
  medCrate: MedCrateRig;
  statusMonitor: ClinicStatusMonitor;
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
  { id: 'waiting', name: 'Waiting Room & Reception', x: 0, z: 17.5, w: 19.0, h: 10.5, start: true, tint: 0xffe2b8 },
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
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 320);

  // Soft elliptical chalk dust confined strictly inside canvas bounds (never clips to a rectangular box)
  ctx.save();
  ctx.translate(256, 152);
  ctx.scale(1.0, 0.56);
  const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, 196);
  grad.addColorStop(0, 'rgba(125, 249, 255, 0.14)');
  grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.05)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 196, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Hand-drawn chalk weapon silhouette (shifted cleanly into the centered safe area)
  ctx.save();
  ctx.translate(0, 26);
  ctx.strokeStyle = '#e0f7ff';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 9;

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

  // Chalk lettering with clean bottom margin so shadowBlur never clips
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 32px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 212);
  ctx.fillStyle = '#fde047';
  ctx.font = '900 25px Inter, system-ui, sans-serif';
  ctx.fillText(`$${cost} COPAYS`, 256, 244);
  ctx.restore();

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
  const waitingStandIns: THREE.Object3D[] = [];
  const waitingDoors: WaitingDoor[] = [];
  const waitingWindows: WaitingRoomSlots['windows'] = [];
  let waitingAlarmLens!: THREE.MeshStandardMaterial;
  let waitingChalkMat!: THREE.MeshStandardMaterial;
  /** Marks everything `build` adds to the clinic as a stand-in for the scanned waiting-room art. */
  const asStandIn = (build: () => void): void => {
    const from = group.children.length;
    build();
    waitingStandIns.push(...group.children.slice(from));
  };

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
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.94,
    metalness: 0.04,
  });

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.78 });
  const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x3b4d5c, roughness: 0.38, metalness: 0.62 });
  const doorLeafMat = new THREE.MeshStandardMaterial({ color: 0x4f6878, roughness: 0.44, metalness: 0.26 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e2933, roughness: 0.42, metalness: 0.74 });
  const contactShadowTex = createContactShadowTexture();
  const wetPuddleTex = createWetPuddleTexture();
  const graphicsPreset = getGraphicsPreset(ultraQuality);
  const quarantineMistTex = createQuarantineMistTexture();
  const ehrScreenTex = createEhrScreenTexture();
  const outbreakTvTex = createOutbreakTvTexture();
  const lightShaftTex = createLightShaftTexture();
  const bioSlimeTex = createBioSlimeDecalTexture();
  const hazardStripeTex = createHazardStripeTexture('QUARANTINE');
  const bioBinTex = createBiohazardBinTexture();
  const magUrgentTex = createMagazineTexture('URGENT CARE', '#0284c7');
  const magVirologyTex = createMagazineTexture('VIROLOGY ALERT', '#dc2626');
  const crateStencilTex = createCrateStencilTexture();
  const pressureGaugeTex = createPressureGaugeTexture();
  const xrayDisplayTex = createXrayDisplayTexture();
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
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x263138, roughness: 0.44, metalness: 0.14 });
  const fabricTex = createFabricTexture('#b4552c', 2, 2);
  const chairFabricMat = new THREE.MeshStandardMaterial({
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
    color: 0xb7e4f4,
    emissive: 0x133c4c,
    emissiveIntensity: 0.46,
    roughness: 0.22,
    metalness: 0.18,
    transparent: true,
    opacity: 0.72,
  });

  // Waiting-room palette: honey-oak doors, sunlit planks, painted lift shaft (the other rooms keep the cool set)
  const oakDoorMat = new THREE.MeshStandardMaterial({ map: createOakTexture(), roughness: 0.52, metalness: 0.02 });
  const bronzeFrameMat = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.5, metalness: 0.2 });
  const warmPlankMat = new THREE.MeshStandardMaterial({ map: createOakTexture(), color: 0xd8b48a, roughness: 0.82, metalness: 0 });
  const paintedDuctMat = new THREE.MeshStandardMaterial({ color: 0xc4b594, roughness: 0.75, metalness: 0.05 });
  const nightStreetMat = new THREE.MeshBasicMaterial({ map: createNightStreetTexture() });
  const alcoveBrickMat = new THREE.MeshStandardMaterial({ color: 0x7a5a4a, roughness: 0.95, metalness: 0 });
  /** Doors that open off the waiting room, by the room they lead to, and what shows through their glass. */
  const waitingDoorView = (cx: number, cz: number): DoorViewKind | null => {
    if (cz === 17.5 && cx < 19) return 'corridor';
    if (cx === 0 && cz > 17.5) return 'stairs';
    if (cx === 19 && cz > 17.5) return 'xray';
    return cz > 27 && cx < 19 ? 'bay' : null;
  };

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

  // Helper: outer perimeter wall with real physical window cutouts (sill + header lintel + walk-blocking non-LOS collider)
  const addOuterWallWithOpenings = (
    axis: 'x' | 'z',
    fixedCoord: number,
    start: number,
    end: number,
    openings: Array<{ center: number; width: number; sillH?: number; headY?: number }>,
    baseY: number,
    idPrefix: string,
  ): void => {
    const sorted = [...openings].sort((a, b) => a.center - b.center);
    let cursor = start;
    for (const op of sorted) {
      const oStart = Math.max(start, op.center - op.width / 2);
      const oEnd = Math.min(end, op.center + op.width / 2);
      if (oStart > cursor + 0.02) {
        if (axis === 'x') addWallAtY(cursor, fixedCoord, oStart, fixedCoord + WALL_T, baseY, idPrefix);
        else addWallAtY(fixedCoord, cursor, fixedCoord + WALL_T, oStart, baseY, idPrefix);
      }
      const sillH = op.sillH ?? 0.25;
      const headY = op.headY ?? 2.4;
      const headerH = Math.max(0.1, WALL_HEIGHT - headY);
      const segLen = Math.max(0.1, oEnd - oStart);
      const w = axis === 'x' ? segLen : WALL_T;
      const d = axis === 'x' ? WALL_T : segLen;
      const cx = axis === 'x' ? (oStart + oEnd) / 2 : fixedCoord + WALL_T / 2;
      const cz = axis === 'x' ? fixedCoord + WALL_T / 2 : (oStart + oEnd) / 2;

      const sill = new THREE.Mesh(new THREE.BoxGeometry(w, sillH, d), wallMat);
      sill.position.set(cx, baseY + sillH / 2, cz);
      sill.receiveShadow = true;
      group.add(sill);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(w, headerH, d), wallMat);
      lintel.position.set(cx, baseY + headY + headerH / 2, cz);
      lintel.castShadow = true;
      lintel.receiveShadow = true;
      group.add(lintel);

      // Block player & chasing inside-germs from walking out open windows while allowing LOS, gunfire & breaching microbes through
      colliders.push({
        id: `${idPrefix}_win_${colliders.length}`,
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        active: true,
        blocksLos: false,
      });

      cursor = Math.max(cursor, oEnd);
    }
    if (cursor < end - 0.02) {
      if (axis === 'x') addWallAtY(cursor, fixedCoord, end, fixedCoord + WALL_T, baseY, idPrefix);
      else addWallAtY(fixedCoord, cursor, fixedCoord + WALL_T, end, baseY, idPrefix);
    }
  };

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

    const view = waitingDoorView(cx, cz);
    const doorRoot = new THREE.Group();
    doorRoot.position.set(cx, 0, cz);

    const addBoxGeo = (bucket: THREE.BufferGeometry[], bw: number, bh: number, bd: number, bx: number, by: number, bz: number): void => {
      const geo = new THREE.BoxGeometry(bw, bh, bd);
      geo.translate(bx, by, bz);
      bucket.push(geo);
    };
    const commitMerged = (
      parent: THREE.Group,
      bucket: THREE.BufferGeometry[],
      mat: THREE.Material,
      castShadow = false,
      receiveShadow = false,
    ): void => {
      const merged = mergeGeometries(bucket, false);
      for (const geo of bucket) geo.dispose();
      if (!merged) throw new Error(`Failed to merge door geometry for ${opensRoom}`);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      parent.add(mesh);
    };

    const doorFrameGroup = new THREE.Group();
    doorFrameGroup.rotation.y = horizontal ? 0 : Math.PI / 2;
    const frameDepth = WALL_T + 0.14;
    const frameGeos: THREE.BufferGeometry[] = [];
    const frameSteelGeos: THREE.BufferGeometry[] = [];

    // Sculpted anodized aluminum outer header & jambs with crisp bevel trim strips (batched per material)
    addBoxGeo(frameGeos, width + 0.2, 0.44, frameDepth, 0, WALL_HEIGHT - 0.22, 0);
    addBoxGeo(frameSteelGeos, width + 0.24, 0.04, frameDepth + 0.03, 0, WALL_HEIGHT - 0.44, 0);

    for (const s of [-1, 1]) {
      addBoxGeo(frameGeos, 0.14, WALL_HEIGHT, frameDepth, s * (width * 0.5 - 0.05), WALL_HEIGHT * 0.5, 0);
      addBoxGeo(frameSteelGeos, 0.025, WALL_HEIGHT - 0.42, frameDepth + 0.025, s * (width * 0.5 - 0.115), (WALL_HEIGHT - 0.42) * 0.5, 0);
    }
    commitMerged(doorFrameGroup, frameGeos, view ? bronzeFrameMat : doorFrameMat);
    commitMerged(doorFrameGroup, frameSteelGeos, steelMat);
    doorRoot.add(doorFrameGroup);

    // Dual sculpted hospital door leaves batched by material (9 total meshes/door vs 51 unbatched)
    const leafGroup = new THREE.Group();
    leafGroup.rotation.y = horizontal ? 0 : Math.PI / 2;
    const leafH = WALL_HEIGHT * 0.85;
    const leafDepth = WALL_T * 0.68;
    const clearW = width * 0.92;
    const leafGap = 0.045;
    const singleLeafW = (clearW - leafGap) / 2;
    const faceZ = leafDepth / 2;
    const leafGeos: THREE.BufferGeometry[] = [];
    const leafSteelGeos: THREE.BufferGeometry[] = [];
    const leafDarkGeos: THREE.BufferGeometry[] = [];
    const leafGlassGeos: THREE.BufferGeometry[] = [];

    for (const side of [-1, 1] as const) {
      const lx = side * (singleLeafW / 2 + leafGap / 2);
      addBoxGeo(leafGeos, singleLeafW, leafH, leafDepth, lx, 0, 0);

      // Brushed steel kick-plate mounted proud on both sides at the bottom edge
      addBoxGeo(leafSteelGeos, singleLeafW - 0.06, 0.34, leafDepth + 0.028, lx, -leafH / 2 + 0.19, 0);

      // Framed frosted vision-lite window per leaf (raised cleanly above the door plaque)
      const winW = singleLeafW * 0.66;
      const winH = 0.86;
      const winY = 0.60;
      addBoxGeo(leafGlassGeos, winW, winH, leafDepth + 0.008, lx, winY, 0);
      if (view) {
        // Split one picture across the two leaves so the view carries on behind the door frame (mirrored on the back)
        const uv = leafGlassGeos[leafGlassGeos.length - 1].getAttribute('uv') as THREE.BufferAttribute;
        for (let i = 16; i < 24; i++) {
          const rightHalf = i < 20 ? side === 1 : side === -1;
          uv.setX(i, uv.getX(i) * 0.5 + (rightHalf ? 0.5 : 0));
        }
      }

      const gasketT = 0.05;
      const frameZ = leafDepth + 0.03;
      addBoxGeo(leafDarkGeos, winW + gasketT * 2, gasketT, frameZ, lx, winY + winH / 2 + gasketT / 2 - 0.01, 0);
      addBoxGeo(leafDarkGeos, winW + gasketT * 2, gasketT, frameZ, lx, winY - winH / 2 - gasketT / 2 + 0.01, 0);
      addBoxGeo(leafDarkGeos, gasketT, winH, frameZ, lx - winW / 2 - gasketT / 2 + 0.01, winY, 0);
      addBoxGeo(leafDarkGeos, gasketT, winH, frameZ, lx + winW / 2 + gasketT / 2 - 0.01, winY, 0);
      addBoxGeo(leafSteelGeos, winW + gasketT * 2 + 0.02, 0.02, frameZ + 0.01, lx, winY + winH / 2 + gasketT - 0.005, 0);
      addBoxGeo(leafSteelGeos, winW + gasketT * 2 + 0.02, 0.02, frameZ + 0.01, lx, winY - winH / 2 - gasketT + 0.005, 0);
      addBoxGeo(leafSteelGeos, winW, 0.03, leafDepth + 0.02, lx, winY, 0);

      // Proud horizontal stainless panic crash-bars with latch end-caps & overhead hydraulic closer on BOTH faces
      for (const faceSign of [-1, 1] as const) {
        const barZ = faceSign * (faceZ + 0.054);
        const barW = singleLeafW * 0.8;
        addBoxGeo(leafSteelGeos, barW, 0.072, 0.038, lx, -0.48, barZ);
        for (const endSign of [-1, 1] as const) {
          addBoxGeo(leafDarkGeos, 0.068, 0.11, 0.058, lx + endSign * (barW * 0.44), -0.48, faceSign * (faceZ + 0.029));
        }

        // Brushed steel push-plate on inner stile flanking the glazing cleanly (clear of plaque text)
        addBoxGeo(leafSteelGeos, 0.11, 0.34, 0.016, lx - side * (singleLeafW * 0.4), 0.34, faceSign * (faceZ + 0.012));

        // Overhead hydraulic closer housing
        addBoxGeo(leafDarkGeos, 0.26, 0.065, 0.055, lx + side * (singleLeafW * 0.24), leafH / 2 - 0.14, faceSign * (faceZ + 0.03));
      }
    }

    // Recessed center double-door meeting seam + brushed steel astragal edge strip
    addBoxGeo(leafDarkGeos, leafGap, leafH - 0.02, leafDepth - 0.04, 0, 0, 0);
    addBoxGeo(leafSteelGeos, 0.04, leafH - 0.02, leafDepth + 0.026, 0, 0, 0);

    commitMerged(leafGroup, leafGeos, view ? oakDoorMat : doorLeafMat, true, true);
    commitMerged(leafGroup, leafSteelGeos, steelMat);
    commitMerged(leafGroup, leafDarkGeos, darkMetalMat);
    if (view) {
      const viewTex = createDoorViewTexture(view);
      commitMerged(leafGroup, leafGlassGeos, new THREE.MeshStandardMaterial({
        color: 0x20262a,
        emissive: 0xffffff,
        emissiveMap: viewTex,
        emissiveIntensity: 0.62,
        roughness: 0.16,
        metalness: 0,
        envMapIntensity: 0.5,
      }));
    } else {
      commitMerged(leafGroup, leafGlassGeos, frostedDoorGlassMat);
    }

    // Flush yellow/black quarantine caution threshold floor decal
    const threshPivot = new THREE.Group();
    threshPivot.rotation.y = horizontal ? 0 : Math.PI / 2;
    const threshMat = new THREE.MeshStandardMaterial({
      map: hazardStripeTex,
      roughness: 0.78,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const thresh = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.9, 0.64), threshMat);
    thresh.rotation.x = -Math.PI / 2;
    thresh.position.y = 0.014;
    threshPivot.add(thresh);
    doorRoot.add(threshPivot);

    // Crisp door cost plaque centered cleanly between window bezel (+0.115) and crash-bars (-0.48)
    const plaqueTex = createSignTexture(label, `$${cost} COPAYS`, '#12212b', '#fde047', '#f59e0b');
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      emissive: 0xf59e0b,
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.56,
      roughness: 0.42,
    });
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(clearW * 0.62, 0.34, leafDepth + 0.05),
      plaqueMat,
    );
    plaque.position.y = -0.14;
    leafGroup.add(plaque);

    leafGroup.position.y = WALL_HEIGHT * 0.43;
    doorRoot.add(leafGroup);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.9,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), ledMat);
    led.position.y = WALL_HEIGHT - 0.46;
    doorRoot.add(led);
    if (view) {
      waitingStandIns.push(plaque, led, thresh);
      waitingDoors.push({
        leaf: leafGroup, frame: doorFrameGroup, roomSide: horizontal ? (cz < 20 ? 1 : -1) : cx < 5 ? 1 : -1,
        leafWidth: singleLeafW, leafDepth, frameDepth, label, cost, lockLamp: ledMat,
      });
    }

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

    // Real open window recess with dark exterior breach alcove + transparent additive bio-fog behind planks
    const frameW = 1.9;
    const frameH = 2.15;
    const sillH = 0.25;
    const isCourtyardWin = id === 'front_entrance';
    const isWaiting = roomId === 'waiting';
    const glowMat = new THREE.MeshStandardMaterial({
      map: quarantineMistTex,
      color: 0x10b981,
      emissive: 0x059669,
      emissiveMap: quarantineMistTex,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: isCourtyardWin || isWaiting ? 0.12 : 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(frameW - 0.14, frameH - 0.14), glowMat);
    backing.position.set(0, sillH + frameH / 2, isCourtyardWin ? -0.3 : -2.65);
    root.add(backing);

    if (!isCourtyardWin) {
      const alcoveMat = isWaiting
        ? alcoveBrickMat
        : new THREE.MeshStandardMaterial({ color: 0x0b1216, roughness: 0.94, metalness: 0.06 });
      const alcBack = new THREE.Mesh(new THREE.BoxGeometry(1.96, 2.55, 0.12), alcoveMat);
      alcBack.position.set(0, 1.25, -3.15);
      const alcFloor = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.1, 3.05), alcoveMat);
      alcFloor.position.set(0, 0.02, -1.65);
      const alcCeil = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.1, 3.05), alcoveMat);
      alcCeil.position.set(0, 2.45, -1.65);
      const alcWallL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.55, 3.05), alcoveMat);
      alcWallL.position.set(-0.9, 1.25, -1.65);
      const alcWallR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.55, 3.05), alcoveMat);
      alcWallR.position.set(0.9, 1.25, -1.65);
      root.add(alcBack, alcFloor, alcCeil, alcWallL, alcWallR);
      if (isWaiting) {
        waitingStandIns.push(alcBack, alcFloor, alcCeil, alcWallL, alcWallR);
        const street = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.34), nightStreetMat);
        street.position.set(0, 1.24, -3.08);
        root.add(street);
        waitingStandIns.push(street);
      }
    }

    // Eerie emerald exterior rim backlight silhouetting approaching/tearing microbes + interior floor spill
    const rimLight = new THREE.PointLight(0x10b981, 1.8, 5.5, 1.8);
    rimLight.position.set(0, 1.85, isCourtyardWin ? -1.1 : -1.6);
    root.add(rimLight);
    const breachLight = new THREE.PointLight(0x10b981, isWaiting ? 0.55 : 1.1, 4.8, 2.0);
    breachLight.position.set(0, 1.25, 0.7);
    root.add(breachLight);

    // Volumetric emerald light shaft streaming inward through the real window opening
    const shaftPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.52, 2.45),
      new THREE.MeshBasicMaterial({
        map: lightShaftTex,
        color: 0x10b981,
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    shaftPlane.position.set(0, 1.28, 0.78);
    shaftPlane.rotation.x = -0.46;
    root.add(shaftPlane);
    if (isWaiting) {
      waitingStandIns.push(backing, shaftPlane);
      waitingWindows.push({ root, seesStreet: !isCourtyardWin, lights: [rimLight, breachLight] });
    }

    // Steel window jambs & sill seated flush in the carved wall cutout
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(frameW + 0.14, 0.14, 0.3), darkMetalMat);
    topBar.position.set(0, sillH + frameH - 0.04, -0.02);
    root.add(topBar);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(frameW + 0.14, 0.25, 0.32), darkMetalMat);
    botBar.position.set(0, 0.125, -0.02);
    root.add(botBar);
    for (const sx of [-frameW / 2 + 0.04, frameW / 2 - 0.04]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, frameH, 0.3), darkMetalMat);
      post.position.set(sx, sillH + frameH / 2, -0.02);
      root.add(post);
    }

    // 5 Weathered Wooden Barricade Planks + dark iron nail heads mounted across the open interior face
    const plankMeshes: THREE.Mesh[] = [];
    const plankHeights = [0.55, 0.9, 1.25, 1.6, 1.95];
    const plankTilts = [0.05, -0.04, 0.07, -0.05, 0.03];
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(frameW + 0.06, 0.17, 0.065), isWaiting ? warmPlankMat : plankMat);
      p.position.set(0, plankHeights[i], 0.105 + (i % 2) * 0.022);
      p.rotation.z = plankTilts[i];
      p.castShadow = true;
      for (const nx of [-frameW * 0.44, frameW * 0.44]) {
        const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 6), darkMetalMat);
        nail.rotation.x = Math.PI / 2;
        nail.position.set(nx, 0, 0.04);
        p.add(nail);
      }
      root.add(p);
      plankMeshes.push(p);
    }

    if (roomId === 'waiting') {
      const floorSlime = new THREE.Mesh(
        new THREE.PlaneGeometry(1.85, 1.45),
        new THREE.MeshBasicMaterial({
          map: bioSlimeTex,
          transparent: true,
          opacity: 0.58,
          depthWrite: false,
        }),
      );
      floorSlime.rotation.x = -Math.PI / 2;
      floorSlime.position.set(0, 0.013, 0.78);
      root.add(floorSlime);
      waitingStandIns.push(floorSlime);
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
      new THREE.PlaneGeometry(1.75, 1.1),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        color: 0x22c55e,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    breachSlime.rotation.x = -Math.PI / 2;
    breachSlime.position.set(0, 0.012, 0.72);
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
      emissiveIntensity: 0.58,
      transparent: true,
      roughness: 0.92,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.09), mat);
    if (weaponId === 'bleachSoaker') {
      waitingChalkMat = mat;
      mat.userData.cost = cost;
    }
    mesh.position.set(x, baseY + 1.66, z);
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

  /** Lit panels between the two real troffers. Emissive only: they add no light source. */
  const addLobbyCeilingFixtures = (rig: RoomLightRig): void => {
    const frames: THREE.BufferGeometry[] = [];
    const panels: THREE.BufferGeometry[] = [];
    const glows: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[8.9, 19.35], [12.6, 19.35], [9.5, 26.3]] as const) {
      frames.push(new THREE.BoxGeometry(1.34, 0.05, 0.74).translate(x, WALL_HEIGHT - 0.03, z));
      panels.push(new THREE.PlaneGeometry(1.2, 0.6).rotateX(Math.PI / 2).translate(x, WALL_HEIGHT - 0.058, z));
      glows.push(new THREE.PlaneGeometry(3.6, 2.8).rotateX(Math.PI / 2).translate(x, WALL_HEIGHT - 0.012, z));
    }
    const panelMat = new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: new THREE.Color(0xffdca6).multiplyScalar(2.4), emissiveIntensity: 0.72, roughness: 0.5 });
    rig.emissivePanels.push(panelMat);
    group.add(
      new THREE.Mesh(mergeGeometries(frames, false)!, bronzeFrameMat),
      new THREE.Mesh(mergeGeometries(panels, false)!, panelMat),
      new THREE.Mesh(mergeGeometries(glows, false)!, new THREE.MeshBasicMaterial({
        map: createSoftParticleTexture(),
        color: 0xffc77a,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
  };

  // 1. Floors & Overhead Fluorescent Lighting Rigs per Room
  for (const room of ROOM_ZONES) {
    const cx = room.x + room.w / 2;
    const cz = room.z + room.h / 2;
    const fTex = room.id === 'ambulanceBay'
      ? createAsphaltTextures(4, 3)
      : createFloorTextures(room.tint, Math.max(2, Math.round(room.w / 2.2)), Math.max(2, Math.round(room.h / 2.2)));
    const fMat = new THREE.MeshPhysicalMaterial({
      map: fTex.map,
      roughnessMap: fTex.roughnessMap,
      normalMap: fTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: room.id === 'ambulanceBay' ? 0.68 : 0.56,
      metalness: room.id === 'ambulanceBay' ? 0.10 : 0.14,
      clearcoat: graphicsPreset.clearcoatFloors ? (room.id === 'ambulanceBay' ? 0.92 : 0.85) : 0,
      clearcoatRoughness: room.id === 'ambulanceBay' ? 0.12 : 0.16,
      reflectivity: 0.92,
      envMapIntensity: room.id === 'ambulanceBay' ? 1.5 : 1.4,
    });
    const floorY = room.id === 'upstairs' ? 3.6 : 0;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(room.w, room.h), fMat);
    floorMesh.rotation.x = -Math.PI / 2;
    // Slight y offset for Lab over Halls floor overlap
    floorMesh.position.set(cx, room.id === 'lab' ? 0.004 : floorY, cz);
    floorMesh.receiveShadow = true;
    group.add(floorMesh);
    if (room.id === 'waiting') waitingStandIns.push(floorMesh);

    const unlocked = !!room.start;
    const rig: RoomLightRig = {
      roomId: room.id,
      lights: [],
      emissivePanels: [],
      baseIntensity: room.id === 'xray' ? 2.3 : room.id === 'waiting' ? 4.2 : 2.7,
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

        const trofferGroup = new THREE.Group();
        const crooked = room.id === 'waiting' && r === 0 && c === 1;
        trofferGroup.position.set(lx, floorY + WALL_HEIGHT - (crooked ? 0.18 : 0), lz);
        if (crooked) {
          trofferGroup.rotation.set(-0.025, 0, 0.085);
          for (const cabX of [-0.62, 0.62]) {
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), darkMetalMat);
            cable.position.set(lx + cabX, floorY + WALL_HEIGHT - 0.11, lz);
            group.add(cable);
            waitingStandIns.push(cable);
          }
        }

        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.64), darkMetalMat);
        housing.position.set(0, -0.04, 0);
        trofferGroup.add(housing);

        const panelMat = new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          emissive: room.id === 'xray' ? 0x38bdf8 : 0xbae6fd,
          emissiveIntensity: unlocked ? 0.72 : 0.1,
          roughness: 0.4,
        });
        rig.emissivePanels.push(panelMat);

        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.54, 0.46), panelMat);
        panel.rotation.x = Math.PI / 2;
        panel.position.set(0, -0.082, 0);
        trofferGroup.add(panel);

        // Louvered troffer cross-bars so ceiling lights read like realistic hospital fixtures
        for (const barX of [-0.42, 0, 0.42]) {
          const louver = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.48), darkMetalMat);
          louver.position.set(barX, -0.085, 0);
          trofferGroup.add(louver);
        }
        group.add(trofferGroup);
        if (room.id === 'waiting') waitingStandIns.push(trofferGroup);

        if (room.id === 'waiting' || room.id === 'halls') {
          const hazeCone = new THREE.Mesh(
            new THREE.ConeGeometry(1.45, 2.55, 16, 1, true),
            new THREE.MeshBasicMaterial({
              map: lightShaftTex,
              color: 0xbae6fd,
              transparent: true,
              opacity: 0.055,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          );
          hazeCone.position.set(lx, floorY + WALL_HEIGHT - 1.38, lz);
          group.add(hazeCone);
          if (room.id === 'waiting') waitingStandIns.push(hazeCone);
        }

        const pLight = new THREE.PointLight(
          room.id === 'xray' ? 0x38bdf8 : 0xdbeafe,
          unlocked ? rig.baseIntensity : 0.72,
          16.0,
          1.55,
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
    if (room.id === 'waiting') asStandIn(() => addLobbyCeilingFixtures(rig));
    roomLights.push(rig);
  }

  // 2. Drop Ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W, WORLD_H), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(WORLD_W / 2, WALL_HEIGHT, WORLD_H / 2);
  group.add(ceiling);

  asStandIn(() => addWaitingRoomLining(group));

  // 3. Outer Perimeter Walls with Real Physical Window Cutouts (carved cleanly around every barricade + door)
  addOuterWallWithOpenings(
    'x',
    0,
    0,
    WORLD_W,
    [
      { center: 2.9, width: 1.9 },
      { center: 14.5, width: 1.9 },
      { center: 24.8, width: 1.9 },
    ],
    0,
    'outer_n',
  );
  addWall(0, WORLD_H - WALL_T, 2.4, WORLD_H, 'outer_s_w');
  addDoor(3.6, WORLD_H - WALL_T / 2, 2.4, true, 'AMBULANCE BAY', 'ambulanceBay', 550);
  addOuterWallWithOpenings(
    'x',
    WORLD_H - WALL_T,
    4.8,
    WORLD_W,
    [
      { center: 8.2, width: 1.9 },
      { center: 29.0, width: 1.9 },
    ],
    0,
    'outer_s_e',
  );
  addOuterWallWithOpenings(
    'z',
    0,
    0,
    21.6,
    [
      { center: 14.8, width: 1.9 },
      { center: 20.4, width: 1.9 },
    ],
    0,
    'outer_w_n',
  );
  addDoor(0.0, 22.8, 2.4, false, 'UPSTAIRS WING', 'upstairs', 650);
  addOuterWallWithOpenings('z', 0, 24.0, WORLD_H, [{ center: 25.2, width: 1.9 }], 0, 'outer_w_s');
  addOuterWallWithOpenings(
    'z',
    WORLD_W - WALL_T,
    0,
    WORLD_H,
    [
      { center: 3.0, width: 1.9 },
      { center: 14.6, width: 1.9 },
      { center: 22.8, width: 1.9 },
    ],
    0,
    'outer_e',
  );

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
  addWallBuy('bleachSoaker', 'BLEACH SOAKER', 500, 'soaker', 12.25, 17.655, 0); // Waiting Room north wall, clear of welcome banner!
  addWallBuy('lysolFogger', 'LYSOL FOGGER', 750, 'fogger', 16.4, 9.62, Math.PI); // North Corridor Lab wall
  addWallBuy('uvWand', 'UV-C WAND', 1000, 'uv', 23.38, 12.4, Math.PI / 2); // East Corridor Lab wall
  addWallBuy('gelLauncher', 'GEL LAUNCHER', 1250, 'launcher', 26.58, 9.2, Math.PI / 2); // Exam East interior wall
  addWallBuy('peroxideFoamer', 'PEROXIDE FOAMER', 650, 'fogger', -12.08, 20.0, Math.PI / 2, 3.6); // Upstairs Wing
  addWallBuy('defib', 'DEFIB PADDLES', 900, 'uv', 0.34, 31.8, Math.PI / 2, 0); // Ambulance Bay

  // Ceiling-conduit-mounted Emergency Beacon Fixtures (crimson strobe + wire cage + volumetric cone when power off)
  const emergencyBulbMats: THREE.MeshStandardMaterial[] = [];
  let waitingStrobeLight: THREE.PointLight | null = null;
  for (const [bx, bz] of [[10.2, 17.68], [16.4, 9.62], [24.8, 17.68]] as const) {
    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), darkMetalMat);
    conduit.position.set(bx, WALL_HEIGHT - 0.28, bz);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 12), darkMetalMat);
    cap.position.set(bx, WALL_HEIGHT - 0.52, bz);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
      roughness: 0.22,
    });
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.064, 0.14, 12), bulbMat);
    bulb.position.set(bx, WALL_HEIGHT - 0.62, bz);
    const cageRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.008, 6, 14), darkMetalMat);
    cageRing1.position.set(bx, WALL_HEIGHT - 0.62, bz);
    const cageRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.008, 6, 14), darkMetalMat);
    cageRing2.rotation.y = Math.PI / 2;
    cageRing2.position.set(bx, WALL_HEIGHT - 0.62, bz);
    const strobeCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 1.9, 14, 1, true),
      new THREE.MeshBasicMaterial({
        map: lightShaftTex,
        color: 0xef4444,
        transparent: true,
        opacity: 0.085,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    strobeCone.position.set(bx, WALL_HEIGHT - 1.58, bz + 0.06);
    group.add(conduit, cap, bulb, cageRing1, cageRing2, strobeCone);
    emergencyBulbMats.push(bulbMat);

    if (bx === 10.2) {
      waitingAlarmLens = bulbMat;
      waitingStandIns.push(conduit, cap, bulb, cageRing1, cageRing2, strobeCone);
      waitingStrobeLight = new THREE.PointLight(0xef4444, 1.2, 6.2, 2.0);
      waitingStrobeLight.position.set(bx, WALL_HEIGHT - 0.72, bz + 0.18);
      group.add(waitingStrobeLight);
    }
  }

  // Exposed overhead steel utility pipes, galvanized HVAC duct, corner pilasters & north wall bumper rail
  for (const pz of [18.05, 18.22]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 16.5, 8), darkMetalMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(9.75, WALL_HEIGHT - 0.11, pz);
    group.add(pipe);
    waitingStandIns.push(pipe);
  }
  const hvacDuct = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.24, 0.42), paintedDuctMat);
  hvacDuct.position.set(9.5, WALL_HEIGHT - 0.14, 24.8);
  group.add(hvacDuct);
  waitingStandIns.push(hvacDuct);

  for (const [px, pz] of [[0.32, 17.66], [18.84, 17.66], [0.32, 27.68]] as const) {
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.14, WALL_HEIGHT, 0.14), darkMetalMat);
    pilaster.position.set(px, WALL_HEIGHT / 2, pz);
    group.add(pilaster);
    waitingStandIns.push(pilaster);
  }
  for (const [rx, rw] of [[3.3, 6.0], [14.2, 8.6]] as const) {
    const bumperRail = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.08, 0.06), oakDoorMat);
    bumperRail.position.set(rx, 1.12, 17.65);
    group.add(bumperRail);
    waitingStandIns.push(bumperRail);
  }

  // 7. Clinic Furniture & Landmark Props (grounded, tight, clean kiting lanes)
  // Reception Desk with Glass Sneeze-Guard, Dual EHR Monitors & Warm Lamp
  asStandIn(() => buildReceptionDesk(group, 12.4, 21.6, 3.8, 1.1, {
    woodMat,
    graniteMat,
    steelMat,
    darkMetalMat,
    glassMat,
    ehrScreenTex,
    contactShadowTex,
  }));
  addBoxCollider('reception_desk', 12.4, 21.6, 3.8, 1.1, false);

  // Rolling Stainless IV Stand tucked cleanly on the right flank of Reception Desk (clear of door & welcome sign sightlines)
  const ivStand = new THREE.Group();
  ivStand.position.set(14.85, 0, 21.65);
  for (let spoke = 0; spoke < 5; spoke++) {
    const a = (spoke / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.28), steelMat);
    leg.position.set(Math.sin(a) * 0.13, 0.04, Math.cos(a) * 0.13);
    leg.rotation.y = a;
    ivStand.add(leg);
  }
  const ivPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 1.92, 8), steelMat);
  ivPole.position.y = 0.96;
  const ivHook = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.02), steelMat);
  ivHook.position.set(0, 1.92, 0);
  const ivBag = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.19, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.78 }),
  );
  ivBag.position.set(-0.11, 1.78, 0);
  const ivPump = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.1), darkMetalMat);
  ivPump.position.set(0, 1.18, 0.02);
  const ivLed = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.035),
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf }),
  );
  ivLed.position.set(0, 1.2, 0.072);
  ivStand.add(ivPole, ivHook, ivBag, ivPump, ivLed);
  group.add(ivStand);
  waitingStandIns.push(ivStand);

  // Elevator Bay in south-east Waiting Room (satin dark charcoal + steel doors + OUT OF SERVICE sign)
  const elev = new THREE.Mesh(new THREE.BoxGeometry(2.2, WALL_HEIGHT - 0.08, 2.2), new THREE.MeshStandardMaterial({ color: 0xb39c78, roughness: 0.88, metalness: 0 }));
  elev.position.set(17.4, (WALL_HEIGHT - 0.08) / 2, 26.4);
  group.add(elev);
  waitingStandIns.push(elev);
  const elevDoors = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.2, 1.45), doorLeafMat);
  elevDoors.position.set(16.29, 1.1, 26.4);
  const elevSeam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.04), darkMetalMat);
  elevSeam.position.set(16.28, 1.1, 26.4);
  group.add(elevDoors, elevSeam);
  waitingStandIns.push(elevDoors, elevSeam);
  addBoxCollider('elevator', 17.4, 26.4, 2.2, 2.2, true);
  const elevSignTex = createSignTexture('ELEVATOR', 'OUT OF SERVICE', '#1a1111', '#fda4af', '#ef4444');
  const elevSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.38, 0.08),
    new THREE.MeshStandardMaterial({ map: elevSignTex, emissive: 0xef4444, emissiveMap: elevSignTex, emissiveIntensity: 0.7 }),
  );
  elevSign.position.set(16.25, 2.38, 26.4);
  elevSign.rotation.y = -Math.PI / 2;
  group.add(elevSign);
  waitingStandIns.push(elevSign);

  // Waiting Room Chair Rows (grounded chrome legs + armrests + cushions + contact shadows)
  asStandIn(() => buildChairRow(group, 3.6, 21.4, 3.2, 0.78, { chairFabricMat, steelMat, darkMetalMat, contactShadowTex }));
  addBoxCollider('chairs_1', 3.6, 21.4, 3.2, 0.78, false);
  asStandIn(() => buildChairRow(group, 3.6, 24.4, 3.2, 0.78, { chairFabricMat, steelMat, darkMetalMat, contactShadowTex }));
  addBoxCollider('chairs_2', 3.6, 24.4, 3.2, 0.78, false);
  // Waiting room art furniture & wet-floor sign footprints registered up front so collision is independent of art loading.
  addBoxCollider('waiting_cabinet', 17.9, 17.94, 1.14, 0.5, false);
  addBoxCollider('waiting_chairs_north', 3.15, 17.643 + 0.38, 3.3, 0.76, false);
  addBoxCollider('waiting_reading_chair_n', 5.78, 17.643 + 0.74, 0.74, 1.48, false);
  addBoxCollider('waiting_reading_chair_w', 4.84, 19.36, 0.8, 0.74, false);
  addBoxCollider('waiting_reading_table', 5.74, 19.7, 0.56, 0.46, false);
  addBoxCollider('waiting_wet_sign', 8.75, 20.0, 0.3, 0.26, false);

  const looseFrom = group.children.length;
  // Knocked-over standalone waiting chair + scattered intake clipboards/papers in NW corner (visual storytelling)
  const toppledShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.95),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.65, depthWrite: false }),
  );
  toppledShadow.rotation.x = -Math.PI / 2;
  toppledShadow.position.set(1.85, 0.012, 20.6);
  group.add(toppledShadow);
  const toppledChair = new THREE.Group();
  toppledChair.position.set(1.85, 0.32, 20.6);
  toppledChair.rotation.set(0.12, 0.42, 1.38);
  const tcSeat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.5), chairFabricMat);
  const tcBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.08), chairFabricMat);
  tcBack.position.set(0, 0.25, -0.22);
  toppledChair.add(tcSeat, tcBack);
  for (const [lx, lz] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 6), steelMat);
    leg.position.set(lx, -0.2, lz);
    toppledChair.add(leg);
  }
  group.add(toppledChair);

  const paperMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 });
  for (const [sx, sz, sRot] of [[1.45, 20.1, 0.3], [2.1, 19.8, -0.55], [1.75, 19.55, 1.1]] as const) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), paperMat);
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = sRot;
    sheet.position.set(sx, 0.014, sz);
    group.add(sheet);
  }

  // Upgraded Walnut Magazine Table (slender steel legs + lower shelf + textured magazines + spilled coffee mug)
  const magTableTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 0.68), woodMat);
  magTableTop.position.set(3.6, 0.41, 22.9);
  magTableTop.castShadow = true;
  const magShelf = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.03, 0.54), woodMat);
  magShelf.position.set(3.6, 0.14, 22.9);
  group.add(magTableTop, magShelf);
  for (const [lx, lz] of [[-0.64, -0.27], [0.64, -0.27], [-0.64, 0.27], [0.64, 0.27]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.4, 8), darkMetalMat);
    leg.position.set(3.6 + lx, 0.2, 22.9 + lz);
    group.add(leg);
  }
  const magShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.95),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.65, depthWrite: false }),
  );
  magShadow.rotation.x = -Math.PI / 2;
  magShadow.position.set(3.6, 0.01, 22.9);
  group.add(magShadow);
  for (const [mx, tex, rY] of [[-0.3, magUrgentTex, -0.22], [0.14, magVirologyTex, 0.18]] as const) {
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.016, 0.32),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }),
    );
    mag.position.set(3.6 + mx, 0.445, 22.92);
    mag.rotation.y = rY;
    group.add(mag);
  }
  const coffeeMug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.038, 0.09, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 }),
  );
  coffeeMug.rotation.z = Math.PI / 2;
  coffeeMug.rotation.y = 0.6;
  coffeeMug.position.set(4.06, 0.475, 22.76);
  const coffeeSpill = new THREE.Mesh(
    new THREE.CircleGeometry(0.11, 14),
    new THREE.MeshBasicMaterial({ color: 0x2a1810, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  coffeeSpill.rotation.x = -Math.PI / 2;
  coffeeSpill.position.set(4.12, 0.438, 22.84);
  group.add(coffeeMug, coffeeSpill);

  waitingStandIns.push(...group.children.slice(looseFrom));

  // Wall-mounted Outbreak Alert TV in north-west Waiting Room (clear of posters)
  const tvBezel = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.9, 0.08), darkMetalMat);
  tvBezel.position.set(5.1, 2.05, 17.72);
  const tvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.44, 0.78),
    new THREE.MeshStandardMaterial({ map: outbreakTvTex, emissive: 0xffffff, emissiveMap: outbreakTvTex, emissiveIntensity: 0.68 }),
  );
  tvScreen.position.set(5.1, 2.05, 17.77);
  group.add(tvBezel, tvScreen);
  waitingStandIns.push(tvBezel, tvScreen);

  // Corner Water Cooler + Upgraded Red Biohazard Waste Bin (trefoil symbol, flip lid, foot pedal & contact shadow)
  const coolerBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 0.42), steelMat);
  coolerBase.position.set(15.4, 0.48, 26.8);
  const coolerJug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.46, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.72 }),
  );
  coolerJug.position.set(15.4, 1.19, 26.8);
  group.add(coolerBase, coolerJug);
  waitingStandIns.push(coolerBase, coolerJug);

  const binShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.62),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.68, depthWrite: false }),
  );
  binShadow.rotation.x = -Math.PI / 2;
  binShadow.position.set(1.2, 0.011, 18.6);
  const bioBin = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.68, 0.38),
    new THREE.MeshStandardMaterial({ map: bioBinTex, roughness: 0.42 }),
  );
  bioBin.position.set(1.2, 0.34, 18.6);
  const bioLid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.4), darkMetalMat);
  bioLid.position.set(1.2, 0.7, 18.6);
  bioLid.rotation.x = 0.08;
  const bioPedal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.08), steelMat);
  bioPedal.position.set(1.2, 0.03, 18.82);
  group.add(binShadow, bioBin, bioLid, bioPedal);
  waitingStandIns.push(binShadow, bioBin, bioLid, bioPedal);

  // Welcome Banner above Reception (shifted right so BLEACH SOAKER wall-buy has clean separation)
  const welcomeTex = createSignTexture('EUGENELAND', 'URGENT CARE CLINIC', '#0b252c', '#7fffd4', '#14b8a6');
  const welcomeSign = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.82, 0.1),
    new THREE.MeshStandardMaterial({ map: welcomeTex, emissive: 0x14b8a6, emissiveMap: welcomeTex, emissiveIntensity: 0.78 }),
  );
  welcomeSign.position.set(15.1, 2.42, 17.7);
  group.add(welcomeSign);
  waitingStandIns.push(welcomeSign);

  // Glowing Crimson EXIT Sign above Front Entrance Window
  const exitTex = createSignTexture('EXIT', 'BARRICADE & HOLD', '#2a0505', '#ff4d4d', '#ef4444');
  const exitSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.4, 0.12),
    new THREE.MeshStandardMaterial({ map: exitTex, emissive: 0xff2222, emissiveMap: exitTex, emissiveIntensity: 1.7 }),
  );
  exitSign.position.set(8.2, 2.68, WORLD_H - 0.34);
  group.add(exitSign);
  waitingStandIns.push(exitSign);

  // Exam Tables in Exam Rooms 1-4 & 5-7
  for (const [ex, ez] of [[2.8, 2.4], [14.5, 2.4], [20.4, 2.4], [31.2, 2.8], [31.2, 8.8], [31.2, 14.8]]) {
    buildExamTable(group, ex, ez, steelMat, darkMetalMat, contactShadowTex);
    addBoxCollider(`exam_tbl_${ex}_${ez}`, ex, ez, 1.8, 0.95, false);
  }

  // Lab Benches + CoD Pack-a-Punch Bio-Compounding Station in Central Lab
  const compPos = new THREE.Vector3(16.4, 0, 12.4);
  const compGroup = buildCompoundingStation(steelMat, darkMetalMat, contactShadowTex, pressureGaugeTex, lightShaftTex);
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

  // Hospital Diagnostic X-Ray Gantry Machine & Radiology Monitor in X-Ray Suite
  buildXrayMachine(group, 26.8, 22.8, darkMetalMat, steelMat, contactShadowTex, xrayDisplayTex, lightShaftTex);
  addBoxCollider('xray_machine', 26.8, 22.8, 3.0, 1.6, false);

  // Mystery Med-Crate: one crate that relocates between clinic rooms, plus the hall status monitor that tracks it
  const medCrate = new MedCrateRig(group, colliders, interactables, {
    steel: steelMat,
    dark: darkMetalMat,
    stencil: crateStencilTex,
    shadow: contactShadowTex,
    shaft: lightShaftTex,
    ceilingY: WALL_HEIGHT,
  });
  const statusMonitor = new ClinicStatusMonitor(group, darkMetalMat, 19.3, 1.72, 15.27, 0);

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

  // Upstairs Perimeter Walls (y = 3.6m, real carved west window) & Ceiling (y = 3.6 + WALL_HEIGHT)
  addOuterWallWithOpenings('z', -12.4, 16.0, 27.6, [{ center: 22.8, width: 1.9 }], UP_Y, 'up_w');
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
  addOuterWallWithOpenings('x', 35.5 - WALL_T, 0, 14.0, [{ center: 3.6, width: 1.9 }], 0, 'amb_s');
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

  // Twin tall exterior streetlights with glowing sodium-white lamps & soft volumetric cones
  const coneMat = new THREE.MeshBasicMaterial({
    map: lightShaftTex,
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.065,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const [px, pz] of [[1.2, 34.4], [12.8, 30.4]] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.4, 10), darkMetalMat);
    pole.position.set(px, 2.7, pz);
    group.add(pole);
    const lampHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 2.6 }),
    );
    lampHead.position.set(px + (px < 7 ? 0.35 : -0.35), 5.35, pz);
    group.add(lampHead);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.75, 5.2, 16, 1, true), coneMat);
    cone.position.set(px + (px < 7 ? 0.35 : -0.35), 2.7, pz);
    group.add(cone);
    const stLight = new THREE.PointLight(0xfef3c7, 3.6, 14, 1.6);
    stLight.position.set(px + (px < 7 ? 0.35 : -0.35), 4.9, pz);
    group.add(stLight);
  }

  // Parked AAA Sculpted Type-III Emergency Ambulance with sloped cab, slatted grille, bullbar & alternating red/blue strobes
  const ambGroup = new THREE.Group();
  ambGroup.position.set(9.6, 0, 32.0);
  const ambPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.5,
  });
  const ambBody = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.88, 2.16), ambPaintMat);
  ambBody.position.set(0.4, 1.28, 0);
  ambBody.castShadow = true;
  ambGroup.add(ambBody);
  // Roof HVAC pod + rear chamfered light housing
  const ambRoofPod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 1.28), ambPaintMat);
  ambRoofPod.position.set(0.85, 2.28, 0);
  ambGroup.add(ambRoofPod);

  // Upright cab cabin + sloped aerodynamic hood + front nose grille housing
  const ambCabCabin = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.38, 2.02), ambPaintMat);
  ambCabCabin.position.set(-2.04, 1.06, 0);
  ambCabCabin.castShadow = true;
  const ambHood = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.42, 1.94), ambPaintMat);
  ambHood.position.set(-2.72, 0.92, 0);
  ambHood.rotation.z = 0.22;
  ambHood.castShadow = true;
  const ambLowerNose = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 1.96), ambPaintMat);
  ambLowerNose.position.set(-2.78, 0.58, 0);
  ambGroup.add(ambCabCabin, ambHood, ambLowerNose);

  // Dark chrome slatted radiator grille + heavy front chrome bullbar bumper
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 1.06), darkMetalMat);
  grilleRecess.position.set(-3.12, 0.66, 0);
  ambGroup.add(grilleRecess);
  for (let gs = 0; gs < 4; gs++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.032, 0.98), steelMat);
    slat.position.set(-3.15, 0.52 + gs * 0.095, 0);
    ambGroup.add(slat);
  }
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 2.08), steelMat);
  frontBumper.position.set(-3.2, 0.34, 0);
  const bullbarTop = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.12, 10), steelMat);
  bullbarTop.rotation.x = Math.PI / 2;
  bullbarTop.position.set(-3.32, 0.74, 0);
  ambGroup.add(frontBumper, bullbarTop);
  for (const bz of [-0.52, 0.52]) {
    const bullPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 8), steelMat);
    bullPost.position.set(-3.3, 0.54, bz);
    ambGroup.add(bullPost);
  }

  // Recessed tinted windshield + A-pillars + brow roof visor
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.58, 1.76),
    new THREE.MeshPhysicalMaterial({ color: 0x09131c, roughness: 0.08, metalness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
  );
  windshield.position.set(-2.48, 1.38, 0);
  windshield.rotation.z = 0.34;
  ambGroup.add(windshield);
  for (const pz of [-0.92, 0.92]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.09), darkMetalMat);
    aPillar.position.set(-2.46, 1.38, pz);
    aPillar.rotation.z = 0.34;
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.16), darkMetalMat);
    mirrorArm.position.set(-2.35, 1.18, pz * 1.15);
    const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.12), darkMetalMat);
    mirrorHead.position.set(-2.36, 1.24, pz * 1.24);
    ambGroup.add(aPillar, mirrorArm, mirrorHead);
  }

  // Red reflective side EMS stripe + crisp white medical cross emblem + rear chevron tail
  const ambStripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.45, roughness: 0.24 });
  const ambStripe = new THREE.Mesh(new THREE.BoxGeometry(4.44, 0.24, 2.18), ambStripeMat);
  ambStripe.position.set(0.4, 1.14, 0);
  ambGroup.add(ambStripe);
  for (const sz of [-1.095, 1.095]) {
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.02), ambPaintMat);
    crossV.position.set(0.45, 1.56, sz);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.02), ambPaintMat);
    crossH.position.set(0.45, 1.56, sz);
    ambGroup.add(crossV, crossH);
  }
  const rearChevron = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.56, 1.98),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.28, roughness: 0.3 }),
  );
  rearChevron.position.set(2.61, 0.72, 0);
  ambGroup.add(rearChevron);
  const tailLightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.0 });
  for (const tz of [-0.84, 0.84]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.16), tailLightMat);
    tail.position.set(2.61, 0.86, tz);
    ambGroup.add(tail);
  }

  // Wheel-well fender arches + tires + alloy rims & hubs
  for (const [wx, wz] of [[-2.18, -1.04], [-2.18, 1.04], [1.6, -1.04], [1.6, 1.04]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 16), darkMetalMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.42, wz);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.255, 12), steelMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(wx, 0.42, wz);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.27, 10), darkMetalMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 0.42, wz);
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 0.12), darkMetalMat);
    fender.position.set(wx, 0.88, wz * 1.02);
    ambGroup.add(wheel, rim, hub, fender);
  }

  // Amber roof clearance lights on cab brow
  const amberClearMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 2.2 });
  for (const cz of [-0.28, 0, 0.28]) {
    const cl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.1), amberClearMat);
    cl.position.set(-2.34, 1.79, cz);
    ambGroup.add(cl);
  }

  // Upgraded roof LED lightbar housing with alternating red/blue strobes & live PointLight
  const lightbarHousing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 1.56), darkMetalMat);
  lightbarHousing.position.set(-1.66, 2.25, 0);
  ambGroup.add(lightbarHousing);
  const ambRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.8 });
  const ambBlueMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.8 });
  const barRed = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.68), ambRedMat);
  barRed.position.set(-1.66, 2.28, -0.44);
  const barBlue = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.68), ambBlueMat);
  barBlue.position.set(-1.66, 2.28, 0.44);
  const ambRedFlareMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    map: lightShaftTex,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ambBlueFlareMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    map: lightShaftTex,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const redFlare = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2, 12, 1, true), ambRedFlareMat);
  redFlare.rotation.z = -Math.PI / 2;
  redFlare.position.set(-3.2, 2.28, -0.44);
  const blueFlare = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2, 12, 1, true), ambBlueFlareMat);
  blueFlare.rotation.z = -Math.PI / 2;
  blueFlare.position.set(-3.2, 2.28, 0.44);
  const ambSirenLight = new THREE.PointLight(0xef4444, 2.8, 16, 1.7);
  ambSirenLight.position.set(-1.8, 2.65, 0);
  ambGroup.add(ambSirenLight, redFlare, blueFlare);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 2.16), steelMat);
  rearBumper.position.set(2.68, 0.38, 0);
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfef3c7, emissiveIntensity: 3.6 });
  const headConeMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    map: lightShaftTex,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const hz of [-0.72, 0.72]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.26), headlightMat);
    lamp.position.set(-3.14, 0.68, hz);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.72, 4.2, 14, 1, true), headConeMat);
    cone.rotation.z = -Math.PI / 2;
    cone.position.set(-5.2, 0.62, hz);
    ambGroup.add(lamp, cone);
  }
  ambGroup.add(barRed, barBlue, rearBumper);
  group.add(ambGroup);
  addBoxCollider('parked_ambulance', 9.2, 32.0, 5.8, 2.3, true);

  // Wave 15: Illuminated Clinic EXIT Signs, Fire Extinguishers, AED Cabinets & Doorway Corner Guards
  const exitCanvas = document.createElement('canvas');
  exitCanvas.width = 256;
  exitCanvas.height = 96;
  const exCtx = exitCanvas.getContext('2d');
  if (exCtx) {
    exCtx.fillStyle = '#07130f';
    exCtx.fillRect(0, 0, 256, 96);
    exCtx.strokeStyle = '#10b981';
    exCtx.lineWidth = 6;
    exCtx.strokeRect(6, 6, 244, 84);
    exCtx.fillStyle = '#34d399';
    exCtx.font = '900 58px sans-serif';
    exCtx.textAlign = 'center';
    exCtx.textBaseline = 'middle';
    exCtx.fillText('EXIT', 128, 50);
  }
  const exitSignTex = new THREE.CanvasTexture(exitCanvas);
  const exitFaceMat = new THREE.MeshStandardMaterial({
    map: exitSignTex,
    emissive: 0x10b981,
    emissiveMap: exitSignTex,
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });
  const addExitSign = (x: number, z: number, rotY: number): void => {
    const signGroup = new THREE.Group();
    signGroup.position.set(x, WALL_HEIGHT - 0.34, z);
    signGroup.rotation.y = rotY;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.2, 0.06), darkMetalMat);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.17), exitFaceMat);
    front.position.z = 0.032;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.17), exitFaceMat);
    back.position.z = -0.032;
    back.rotation.y = Math.PI;
    signGroup.add(housing, front, back);
    for (const rx of [-0.18, 0.18]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.28, 6), steelMat);
      rod.position.set(rx, 0.22, 0);
      signGroup.add(rod);
    }
    group.add(signGroup);
  };
  asStandIn(() => {
    addExitSign(8.0, 18.1, 0);
    addExitSign(3.6, 27.65, 0);
    addExitSign(18.65, 24.8, Math.PI / 2);
    addExitSign(0.35, 22.8, Math.PI / 2);
  });

  const extTankMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
  });
  const brassValveMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.85 });
  const addFireExtinguisher = (x: number, z: number, rotY: number): void => {
    const ext = new THREE.Group();
    ext.position.set(x, 1.15, z);
    ext.rotation.y = rotY;
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.04), darkMetalMat);
    bracket.position.set(0, 0, -0.07);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.46, 12), extTankMat);
    tank.position.set(0, -0.02, 0.02);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 8), extTankMat);
    dome.position.set(0, 0.21, 0.02);
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.07, 8), brassValveMat);
    valve.position.set(0, 0.29, 0.02);
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.032, 0.22, 8), darkMetalMat);
    horn.position.set(0.07, 0.16, 0.04);
    horn.rotation.z = -0.25;
    ext.add(bracket, tank, dome, valve, horn);
    group.add(ext);
  };
  asStandIn(() => {
    addFireExtinguisher(6.0, 17.74, 0);
    addFireExtinguisher(18.74, 22.2, -Math.PI / 2);
  });
  addFireExtinguisher(16.4, 15.26, 0);

  const aedCanvas = document.createElement('canvas');
  aedCanvas.width = 160;
  aedCanvas.height = 160;
  const aCtx = aedCanvas.getContext('2d');
  if (aCtx) {
    aCtx.fillStyle = '#f8fafc';
    aCtx.fillRect(0, 0, 160, 160);
    aCtx.fillStyle = '#dc2626';
    aCtx.fillRect(0, 0, 160, 44);
    aCtx.fillStyle = '#ffffff';
    aCtx.font = '900 30px sans-serif';
    aCtx.textAlign = 'center';
    aCtx.fillText('AED', 80, 32);
    aCtx.strokeStyle = '#dc2626';
    aCtx.lineWidth = 8;
    aCtx.strokeRect(18, 60, 124, 82);
    aCtx.fillStyle = '#dc2626';
    aCtx.fillRect(72, 74, 16, 54);
    aCtx.fillRect(53, 93, 54, 16);
  }
  const aedTex = new THREE.CanvasTexture(aedCanvas);
  const aedGlassMat = new THREE.MeshPhysicalMaterial({
    map: aedTex,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
  });
  const aedLedMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 2.2 });
  const addAedCabinet = (x: number, z: number, rotY: number): void => {
    const cab = new THREE.Group();
    cab.position.set(x, 1.42, z);
    cab.rotation.y = rotY;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.16), ambPaintMat);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.38), aedGlassMat);
    door.position.z = 0.082;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), aedLedMat);
    led.position.set(0.16, 0.18, 0.084);
    cab.add(box, door, led);
    group.add(cab);
  };
  asStandIn(() => addAedCabinet(10.4, 17.74, 0));
  addAedCabinet(12.2, 15.26, 0);

  for (const [gx, gz] of [
    [6.42, 17.5],
    [9.58, 17.5],
    [2.42, 27.7],
    [4.78, 27.7],
  ]) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.35, 0.31), steelMat);
    guard.position.set(gx, 1.175, gz);
    group.add(guard);
  }

  // Glossy Reflective Wet Puddle Decals (indoor sanitizer spills + Ambulance Bay rain puddles)
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1620,
    alphaMap: wetPuddleTex,
    transparent: true,
    opacity: 0.85,
    roughness: 0.05,
    metalness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.1,
    depthWrite: false,
  });
  // On the pale waiting-room tiles a dark puddle reads as a hole, so there it is a clear film
  const clearPuddleMat = puddleMat.clone();
  clearPuddleMat.color.setHex(0x5f7d80);
  clearPuddleMat.opacity = 0.34;
  for (const [px, pz, sx, sz] of [
    [4.4, 21.8, 1.9, 1.5],
    [11.2, 23.4, 2.2, 1.6],
    [7.8, 16.2, 2.0, 1.7],
    [16.2, 12.6, 2.1, 1.6],
    [3.8, 30.2, 2.6, 2.1],
    [8.2, 34.0, 2.8, 2.0],
    [1.6, 33.4, 2.2, 1.8],
    [12.4, 30.4, 2.0, 1.6],
  ]) {
    const puddle = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), pz > 17.5 && pz < 28 && px < 19 ? clearPuddleMat : puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(px, 0.012, pz);
    group.add(puddle);
    if (puddle.material === clearPuddleMat) waitingStandIns.push(puddle);
  }

  // Rubber Cove Baseboards & Brushed-Steel Chair-Rail Guards flush against Waiting Room walls (split around doorways)
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.52, metalness: 0.12 });
  for (const [bx, bz, bw, bd] of [
    [1.0, 17.64, 1.8, 0.04],
    [13.4, 17.64, 3.6, 0.04],
    [18.86, 20.45, 0.04, 5.5],
    [18.86, 27.1, 0.04, 1.5],
  ]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, bd), baseMat);
    base.position.set(bx, 0.07, bz);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.045, bd * 1.15), steelMat);
    rail.position.set(bx, 0.96, bz);
    group.add(base, rail);
    waitingStandIns.push(base, rail);
  }

  // Overhead Red Fire-Sprinkler Pipes & Structural Ceiling Cross-Beams
  const sprinklerMat = new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.25, metalness: 0.55, clearcoat: 0.7 });
  // Split at the waiting-room walls so that room's stretch can give way to its tiled ceiling
  for (const [px, z0, z1] of [[3.2, 3, 17.5], [3.2, 17.5, 27], [12.8, 3, 17.5], [12.8, 17.5, 27], [20.8, 3, 27]] as const) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, z1 - z0, 8), sprinklerMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, WALL_HEIGHT - 0.12, (z0 + z1) / 2);
    group.add(pipe);
    if (px < 19 && z0 === 17.5) waitingStandIns.push(pipe);
  }
  for (const [bz, x0, x1] of [[8.0, 2, 30], [15.2, 2, 30], [22.0, 2, 19], [22.0, 19, 30]] as const) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.14, 0.22), darkMetalMat);
    beam.position.set((x0 + x1) / 2, WALL_HEIGHT - 0.07, bz);
    group.add(beam);
    if (x1 === 19) waitingStandIns.push(beam);
  }

  // GTA 6-Style Moonlight, Night Rain, Distant Neon City Skyline & Volumetric Quarantine Fog Wisps
  const moonLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
  moonLight.position.set(-14, 22, 48);
  group.add(moonLight);

  const skylineGroup = new THREE.Group();
  const bldgMat = new THREE.MeshStandardMaterial({ color: 0x060b12, roughness: 0.85, metalness: 0.2 });
  const winGlowCols = [0x38bdf8, 0xfbbf24, 0xf43f5e, 0x2dd4bf];
  for (let i = 0; i < 14; i++) {
    const bx = -22 + i * 4.4;
    const bz = 52 + (i % 3) * 3.2;
    const bw = 2.6 + (i % 3) * 0.9;
    const bh = 10 + ((i * 7) % 14);
    const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), bldgMat);
    bldg.position.set(bx, bh * 0.5 - 1.0, bz);
    skylineGroup.add(bldg);
    const beaconCol = winGlowCols[i % winGlowCols.length];
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(bw * 0.72, 0.24, 0.08),
      new THREE.MeshBasicMaterial({ color: beaconCol }),
    );
    strip.position.set(bx, bh - 1.4, bz - bw * 0.51);
    skylineGroup.add(strip);
  }
  group.add(skylineGroup);

  // Falling Night Rain over the Ambulance Bay (zero-allocation LineSegments)
  const rainCount = graphicsPreset.rainDrops;
  const rainPositions = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = -2 + Math.random() * 18;
    const ry = Math.random() * 8;
    const rz = 28.4 + Math.random() * 9.5;
    rainPositions[i * 6] = rx;
    rainPositions[i * 6 + 1] = ry;
    rainPositions[i * 6 + 2] = rz;
    rainPositions[i * 6 + 3] = rx - 0.05;
    rainPositions[i * 6 + 4] = ry - 0.36;
    rainPositions[i * 6 + 5] = rz;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.34 });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  group.add(rainLines);

  // Low-lying Volumetric Quarantine Fog Wisps drifting across clinic floors
  const fogWisps: Array<{ mesh: THREE.Mesh; baseX: number; speed: number; phase: number }> = [];
  const fogWispMat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    map: quarantineMistTex,
    transparent: true,
    opacity: 0.075,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (let i = 0; i < graphicsPreset.fogWisps; i++) {
    const wisp = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2), fogWispMat);
    wisp.rotation.x = -Math.PI / 2;
    const wx = 2.5 + (i % 6) * 4.6;
    const wz = 4.5 + Math.floor(i / 6) * 5.8;
    wisp.position.set(wx, 0.24 + (i % 3) * 0.08, wz);
    group.add(wisp);
    fogWisps.push({ mesh: wisp, baseX: wx, speed: 0.35 + (i % 4) * 0.12, phase: i * 1.1 });
  }

  // Wave 16: Rotating Industrial Ceiling Ventilation Fans (Waiting Room, Central Lab, Central Hall)
  const ceilingFanRotors: THREE.Group[] = [];
  const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.55 });
  // The Waiting Room fan has worn, pale laminate blades: dark metal read as flat black there.
  const paleBladeMat = new THREE.MeshStandardMaterial({ color: 0xa9a69c, roughness: 0.62, metalness: 0 });
  // Smooth turned parts shared by every fan: a domed canopy, coupler, drum motor housing with a finial cap
  const lathe = (pts: number[][], seg = 40): THREE.LatheGeometry => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const fanCanopyGeo = lathe([[0.0001, -0.07], [0.022, -0.07], [0.05, -0.064], [0.085, -0.045], [0.108, -0.02], [0.116, -0.004], [0.118, 0]]);
  const fanRodGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.17, 16);
  const fanCouplerGeo = lathe([[0.0001, -0.03], [0.024, -0.03], [0.03, -0.022], [0.03, -0.006], [0.022, 0], [0.0001, 0]], 24);
  const fanMotorGeo = lathe([[0.0001, -0.072], [0.05, -0.07], [0.1, -0.06], [0.13, -0.038], [0.14, -0.012], [0.14, 0.012], [0.128, 0.03], [0.09, 0.042], [0.035, 0.046], [0.0001, 0.047]], 48);
  const fanCapGeo = lathe([[0.0001, -0.035], [0.02, -0.032], [0.04, -0.02], [0.05, 0]], 32);
  // Blade irons: a cranked flat bar from the motor rim to the blade root, with two screw heads
  const fanBladesGeo: THREE.BufferGeometry[] = [];
  const fanIronsGeo: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 4; b++) {
    const a = (b * Math.PI) / 2;
    fanBladesGeo.push(new RoundedBoxGeometry(0.76, 0.012, 0.165, 2, 0.005).rotateX(0.14).translate(0.57, -0.022, 0).rotateY(a));
    fanIronsGeo.push(
      new RoundedBoxGeometry(0.16, 0.01, 0.05, 1, 0.004).rotateZ(0.12).translate(0.17, -0.012, 0).rotateY(a),
      new RoundedBoxGeometry(0.08, 0.008, 0.07, 1, 0.003).translate(0.27, -0.012, 0).rotateY(a),
    );
    for (const s of [-1, 1]) fanIronsGeo.push(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 10).translate(0.28, -0.006, s * 0.022).rotateY(a).toNonIndexed());
  }
  const fanBladeSet = mergeGeometries(fanBladesGeo, false)!;
  const fanIronSet = mergeGeometries(fanIronsGeo, false)!;
  // The Waiting Room fan sits off the title shot's sightline, between two lamp rows and clear of the grilles
  for (const [fx, fz] of [[5.0, 24.6], [16.4, 12.4], [14.0, 8.2]] as const) {
    const waitingFan = fz === 24.6;
    const fanMount = new THREE.Group();
    fanMount.position.set(fx, WALL_HEIGHT - 0.005, fz);

    fanMount.add(new THREE.Mesh(fanCanopyGeo, steelMat));
    const downrod = new THREE.Mesh(fanRodGeo, darkMetalMat);
    downrod.position.y = -0.15;
    const coupler = new THREE.Mesh(fanCouplerGeo, steelMat);
    coupler.position.y = -0.232;
    fanMount.add(downrod, coupler);

    const rotor = new THREE.Group();
    rotor.position.y = -0.28;
    const motor = new THREE.Mesh(fanMotorGeo, steelMat);
    const cap = new THREE.Mesh(fanCapGeo, steelMat);
    cap.position.y = -0.072;
    const blades = new THREE.Mesh(fanBladeSet, waitingFan ? paleBladeMat : fanBladeMat);
    const irons = new THREE.Mesh(fanIronSet, darkMetalMat);
    rotor.add(motor, cap, blades, irons);
    fanMount.add(rotor);
    group.add(fanMount);
    ceilingFanRotors.push(rotor);
  }

  // Wave 16: Central Lab Glowing Bio-Containment Specimen Pods (flanking the Compounding Station)
  const bioPodSpecimens: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  const podGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x99f6e4,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  for (const [px, pz, col, phase] of [
    [11.8, 10.65, 0x2dd4bf, 0.0],
    [21.0, 10.65, 0x38bdf8, 1.8],
  ] as const) {
    const pod = new THREE.Group();
    pod.position.set(px, 0, pz);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.36, 16), darkMetalMat);
    base.position.y = 0.18;
    pod.add(base);

    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.39, 0.025, 8, 20),
      new THREE.MeshBasicMaterial({ color: col }),
    );
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.37;
    pod.add(baseRing);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 0.24, 16), darkMetalMat);
    cap.position.y = 2.18;
    pod.add(cap);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.72, 18, 1, true), podGlassMat);
    glass.position.y = 1.22;
    pod.add(glass);

    // 3 brushed-steel containment struts around the glass tank
    for (let s = 0; s < 3; s++) {
      const ang = (s * Math.PI * 2) / 3 + 0.4;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.78, 8), steelMat);
      strut.position.set(Math.cos(ang) * 0.4, 1.24, Math.sin(ang) * 0.4);
      pod.add(strut);
    }

    const specimenMat = new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      iridescence: 0.55,
      iridescenceIOR: 1.38,
    });
    const specimen = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), specimenMat);
    specimen.position.y = 1.24;
    pod.add(specimen);
    bioPodSpecimens.push({ mesh: specimen, baseY: 1.24, phase });

    group.add(pod);
    addBoxCollider(`bio_pod_${px}`, px, pz, 0.82, 0.82, false);
  }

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
  addSupplyCart(group, colliders, interactables, 2.2, 9.2, steelMat, darkMetalMat, contactShadowTex);
  addSupplyCart(group, colliders, interactables, 21.2, 26.4, steelMat, darkMetalMat, contactShadowTex);

  // Suspended Double-Sided Illuminated Hospital Corridor Wayfinding Signs
  const wayfinding: Array<{ x: number; z: number; title: string; sub: string; glow: number; border: string }> = [
    { x: 8.0, z: 18.4, title: 'MAIN HALLWAYS ↑', sub: 'LAB • EXAMS • POWER', glow: 0x14b8a6, border: '#2dd4bf' },
    { x: 8.0, z: 14.5, title: '← SUPPLY & POWER', sub: 'CENTRAL LAB →', glow: 0x38bdf8, border: '#38bdf8' },
    { x: 16.4, z: 7.6, title: 'EXAM ROOMS 1-4 ↑', sub: 'CENTRAL LAB ↓', glow: 0x14b8a6, border: '#2dd4bf' },
    { x: 24.8, z: 12.4, title: 'EXAM 5-7 →', sub: 'X-RAY SUITE ↓', glow: 0x38bdf8, border: '#38bdf8' },
  ];
  for (const wf of wayfinding) {
    const wfGroup = new THREE.Group();
    wfGroup.position.set(wf.x, WALL_HEIGHT - 0.36, wf.z);
    for (const rx of [-0.78, 0.78]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 6), steelMat);
      rod.position.set(rx, 0.22, 0);
      wfGroup.add(rod);
    }
    const signTex = createSignTexture(wf.title, wf.sub, '#071b24', '#e0f2fe', wf.border);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.34, 0.08),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: wf.glow, emissiveMap: signTex, emissiveIntensity: 0.95 }),
    );
    wfGroup.add(panel);
    group.add(wfGroup);
    if (wf.z === 18.4) waitingStandIns.push(wfGroup);
  }

  // Framed Clinic Posters + X-Ray Lightbox
  waitingStandIns.push(...addClinicPosters(group, darkMetalMat));

  // 4 Perk-a-Cola Machines spread across the clinic wings
  addClinicPerkMachines(group, colliders, interactables, steelMat, darkMetalMat, contactShadowTex);

  // Main Power Breaker Panel (Supply Closet), 2 Clinic Traps, 3 Easter Egg Switches & Scribe Drone Dock
  const powerRig = addMainPowerPanel(group, interactables, steelMat, darkMetalMat);
  addClinicTrap(group, interactables, traps, 'trap_uv', 'UV-C HALLWAY STERILIZER', 16.4, 8.2, 2.2, 1.35, 0xa855f7, darkMetalMat);
  addClinicTrap(group, interactables, traps, 'trap_xray', 'X-RAY PULSE GATE', 24.8, 20.4, 2.2, 1.6, 0x38bdf8, darkMetalMat);
  addEasterEggSwitch(group, interactables, 1, 16.25, 25.4, -Math.PI / 2, darkMetalMat);
  addEasterEggSwitch(group, interactables, 2, 21.8, 0.36, 0, darkMetalMat);
  addEasterEggSwitch(group, interactables, 3, 32.0, 27.62, Math.PI, darkMetalMat);
  addScribeDroneDock(group, colliders, interactables, 10.8, 16.7, steelMat, darkMetalMat);

  // Emergency Dispatch Radio (Waiting Room south-east counter) for Ambulance Exfil on Round 5, 10, ...
  const exfilRadioGroup = new THREE.Group();
  exfilRadioGroup.position.set(12.6, 1.05, 25.2);
  const radioPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.05, 0.42), darkMetalMat);
  radioPedestal.position.y = -0.525;
  const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.26), steelMat);
  radioBody.position.y = 0.11;
  const radioGrille = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.12, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
  );
  radioGrille.position.set(0, 0.11, -0.135);
  const radioAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.42, 6), darkMetalMat);
  radioAnt.position.set(0.14, 0.36, 0.06);
  const radioLedMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 2.0 });
  const radioLed = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), radioLedMat);
  radioLed.position.set(-0.12, 0.16, -0.135);
  const radioSignTex = createSignTexture('EMS EXFIL RADIO', 'RD 5 / 10 / 15', '#06281e', '#a7f3d0', '#10b981');
  const radioSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.18),
    new THREE.MeshStandardMaterial({ map: radioSignTex, emissive: 0x10b981, emissiveMap: radioSignTex, emissiveIntensity: 0.85, side: THREE.DoubleSide }),
  );
  radioSign.position.set(0, 0.32, 0);
  exfilRadioGroup.add(radioPedestal, radioBody, radioGrille, radioAnt, radioLed, radioSign);
  waitingStandIns.push(radioBody, radioGrille, radioAnt, radioLed, radioSign);
  group.add(exfilRadioGroup);
  interactables.push({
    id: 'exfil_radio',
    kind: 'exfilRadio',
    position: new THREE.Vector3(12.6, 1.1, 25.2),
    radius: 2.3,
    label: 'CALL AMBULANCE EXFIL',
    cost: 0,
    mesh: exfilRadioGroup,
  });

  // Epi-Revive Dispenser Cabinet (Central Lab) for Last Stand Self-Revive refills
  const epiGroup = new THREE.Group();
  epiGroup.position.set(14.2, 1.2, 14.8);
  const epiPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.36), steelMat);
  epiPedestal.position.y = -0.6;
  const epiBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.56, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 }),
  );
  epiBox.position.y = 0.28;
  const epiVisor = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.5, transparent: true, opacity: 0.85 }),
  );
  epiVisor.position.set(0, 0.32, 0.12);
  const epiSignTex = createSignTexture('EPI-REVIVE', 'SELF-REVIVE $750', '#06281e', '#ecfdf5', '#34d399');
  const epiSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.18),
    new THREE.MeshStandardMaterial({ map: epiSignTex, emissive: 0x10b981, emissiveMap: epiSignTex, emissiveIntensity: 0.9, side: THREE.DoubleSide }),
  );
  epiSign.position.set(0, 0.68, 0);
  epiGroup.add(epiPedestal, epiBox, epiVisor, epiSign);
  group.add(epiGroup);
  interactables.push({
    id: 'epi_station',
    kind: 'epiStation',
    position: new THREE.Vector3(14.2, 1.2, 14.8),
    radius: 2.2,
    label: 'EPI-REVIVE SYRINGE',
    cost: 750,
    mesh: epiGroup,
  });

  // Central Lab Chem-Mod Bench (x = 18.6, z = 14.8) for Cryo / Bio-Shock / Chlorine Burn ammo mods
  const chemGroup = new THREE.Group();
  chemGroup.position.set(18.6, 0, 14.8);
  const chemTable = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.92, 0.56), steelMat);
  chemTable.position.y = 0.46;
  chemGroup.add(chemTable);
  const flaskColors = [0x38bdf8, 0x22d3ee, 0xf59e0b];
  flaskColors.forEach((col, idx) => {
    const flask = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.085, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.55, roughness: 0.15 }),
    );
    flask.position.set((idx - 1) * 0.26, 1.04, 0);
    chemGroup.add(flask);
  });
  const chemSignTex = createSignTexture('CHEM-MOD BENCH', 'AMMO MODS $400', '#081b26', '#e0f2fe', '#38bdf8');
  const chemSignMat = new THREE.MeshStandardMaterial({ map: chemSignTex, emissive: 0x38bdf8, emissiveMap: chemSignTex, emissiveIntensity: 0.9 });
  const chemSignFront = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.24), chemSignMat);
  chemSignFront.position.set(0, 1.38, 0.015);
  const chemSignBack = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.24), chemSignMat);
  chemSignBack.position.set(0, 1.38, -0.015);
  chemSignBack.rotation.y = Math.PI;
  chemGroup.add(chemSignFront, chemSignBack);
  group.add(chemGroup);
  interactables.push({
    id: 'chem_bench',
    kind: 'chemBench',
    position: new THREE.Vector3(18.6, 1.15, 14.8),
    radius: 2.3,
    label: 'APPLY CHEM AMMO MOD',
    cost: 400,
    mesh: chemGroup,
  });

  // Ambulance Bay Extraction Beacon (hidden until Exfil is called)
  const exfilExtractPos = new THREE.Vector3(5.6, 0, 32.0);
  const exfilBeaconGroup = new THREE.Group();
  exfilBeaconGroup.position.copy(exfilExtractPos);
  exfilBeaconGroup.visible = false;
  const exfilRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const exfilRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 36), exfilRingMat);
  exfilRing.rotation.x = -Math.PI / 2;
  exfilRing.position.y = 0.05;
  const exfilPillarMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    map: lightShaftTex,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const exfilPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.35, 11, 16, 1, true), exfilPillarMat);
  exfilPillar.position.y = 5.5;
  const exfilLight = new THREE.PointLight(0x10b981, 2.2, 10, 2);
  exfilLight.position.y = 1.6;
  exfilBeaconGroup.add(exfilRing, exfilPillar, exfilLight);
  group.add(exfilBeaconGroup);

  const setExfilBeaconActive = (active: boolean): void => {
    exfilBeaconGroup.visible = active;
  };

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
    medCrate.moveTo(0);
    setExfilBeaconActive(false);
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

  const waitingSlots: WaitingRoomSlots = {
    root: group,
    standIns: waitingStandIns,
    rig: roomLights.find((r) => r.roomId === 'waiting')!,
    oakMats: [oakDoorMat, warmPlankMat],
    probeMats: [bronzeFrameMat, paleBladeMat],
    screenMat: new THREE.MeshStandardMaterial({ map: ehrScreenTex, emissive: 0xffffff, emissiveMap: ehrScreenTex, emissiveIntensity: 0.75 }),
    magazineMats: [magUrgentTex, magVirologyTex].map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.45 })),
    radioPedestal,
    doors: waitingDoors,
    windows: waitingWindows,
    alarmLens: waitingAlarmLens,
    chalkMat: waitingChalkMat,
    addCollider: addBoxCollider,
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
      if (inter.kind === 'compounder') {
        const coilL = inter.mesh.getObjectByName('papCoilL');
        const coilR = inter.mesh.getObjectByName('papCoilR');
        const papLight = inter.mesh.getObjectByName('papGlowLight') as THREE.PointLight | undefined;
        if (coilL) coilL.rotation.y = elapsed * 2.2;
        if (coilR) coilR.rotation.y = -elapsed * 2.2;
        if (papLight) papLight.intensity = 2.0 + Math.sin(elapsed * 4.2) * 0.45;
      }
    }
    medCrate.update(dt, elapsed);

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

    if (exfilBeaconGroup.visible) {
      const exPulse = 1 + Math.sin(elapsed * 6.5) * 0.08;
      exfilRing.scale.set(exPulse, exPulse, 1);
      exfilPillarMat.opacity = 0.36 + Math.sin(elapsed * 8.2) * 0.12;
      exfilLight.intensity = 2.0 + Math.sin(elapsed * 7.5) * 0.6;
    }

    // Animate GTA 6-style Ambulance Bay night rain & low-lying clinic fog wisps
    const rainPosAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
    const rArr = rainPosAttr.array as Float32Array;
    const dropStep = dt * 15.5;
    for (let i = 0; i < rainCount; i++) {
      rArr[i * 6 + 1] -= dropStep;
      rArr[i * 6 + 4] -= dropStep;
      if (rArr[i * 6 + 1] < 0) {
        const ny = 8.0 + Math.random() * 1.2;
        rArr[i * 6 + 1] = ny;
        rArr[i * 6 + 4] = ny - 0.36;
      }
    }
    rainPosAttr.needsUpdate = true;

    for (const fw of fogWisps) {
      fw.mesh.position.x = fw.baseX + Math.sin(elapsed * fw.speed + fw.phase) * 0.9;
    }

    // Wave 16: Rotating ceiling ventilation fans, Central Lab bio-containment pods & GTA 6 night storm lightning
    const fanSpeed = computeCeilingFanSpeed(powerOn, bossActive);
    for (const rotor of ceilingFanRotors) {
      rotor.rotation.y += dt * fanSpeed;
    }
    for (const sp of bioPodSpecimens) {
      sp.mesh.position.y = sp.baseY + Math.sin(elapsed * 2.1 + sp.phase) * 0.14;
      sp.mesh.rotation.y = elapsed * 0.85 + sp.phase;
      sp.mesh.rotation.x = Math.sin(elapsed * 1.2 + sp.phase) * 0.28;
    }
    const lightning = computeStormLightning(elapsed);
    moonLight.intensity = 0.55 + lightning * 3.1;
    moonLight.color.setHex(lightning > 0.15 ? 0xdbeafe : 0x60a5fa);
    rainMat.opacity = 0.34 + lightning * 0.42;

    const strobe = 0.6 + 2.6 * Math.abs(Math.sin(elapsed * 4.5));
    const ambPulse = Math.sin(elapsed * 9.5) > 0;
    ambRedMat.emissiveIntensity = ambPulse ? 3.8 : 0.45;
    ambBlueMat.emissiveIntensity = ambPulse ? 0.45 : 3.8;
    ambRedFlareMat.opacity = ambPulse ? 0.32 : 0.04;
    ambBlueFlareMat.opacity = ambPulse ? 0.04 : 0.32;
    ambSirenLight.color.setHex(ambPulse ? 0xef4444 : 0x38bdf8);
    ambSirenLight.intensity = 2.2 + 1.4 * Math.abs(Math.sin(elapsed * 9.5));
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
    if (waitingStrobeLight) {
      if (!powerOn) {
        waitingStrobeLight.color.setHex(0xef4444);
        waitingStrobeLight.intensity = 0.35 + strobe * 0.55;
      } else {
        waitingStrobeLight.color.setHex(0x14b8a6);
        waitingStrobeLight.intensity = 0.5;
      }
    }

    for (const rig of roomLights) {
      const powerScale = powerOn ? 1.0 : rig.roomId === 'waiting' ? 0.86 : 0.68;
      const targetIntensity = (rig.unlocked ? rig.baseIntensity : 0.95) * powerScale;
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
          light.color.setHex(rig.roomId === 'waiting' ? 0xffefd2 : 0xfca5a5);
          light.intensity = THREE.MathUtils.lerp(light.intensity, targetIntensity * flicker, Math.min(1, dt * 6));
        } else {
          light.color.setHex(rig.roomId === 'xray' ? 0x38bdf8 : rig.roomId === 'waiting' ? 0xffedcf : 0xdbeafe);
          light.intensity = THREE.MathUtils.lerp(light.intensity, targetIntensity * flicker, Math.min(1, dt * 8));
        }
      }
      for (const mat of rig.emissivePanels) {
        mat.emissiveIntensity = rig.unlocked ? (swarmActive ? 0.55 : powerOn ? 0.95 : 0.36) * flicker : 0.12;
      }
    }
    waitingSlots.onLight?.();
  };

  return {
    waitingSlots,
    group,
    colliders,
    interactables,
    windows,
    traps,
    roomLights,
    rooms: ROOM_ZONES,
    unlockedRooms,
    playerSpawn: new THREE.Vector3(7.6, PLAYER_EYE_HEIGHT, 23.2),
    exfilExtractPos,
    setExfilBeaconActive,
    isPowerOn: () => powerOn,
    setPowerOn,
    activateTrap,
    resetSystems,
    unlockRoom,
    medCrate,
    statusMonitor,
    getRoomAt,
    getFloorHeightAt,
    getActiveWindows,
    resetBarricades,
    update,
  };
}

/**
 * Warm paint for the waiting-room side of its walls, 3 mm proud of the shared cool ones, plus its own ceiling.
 * All wall faces merge into one draw call, and the pattern keeps one real-world scale however long the wall is.
 */
function addWaitingRoomLining(parent: THREE.Group): void {
  const GAP = 0.003;
  const [west, east, north, south] = [WALL_T, 19 - WALL_T / 2, 17.5 + WALL_T / 2, WORLD_H - WALL_T];
  const TEX_W = 3.2;
  const geos: THREE.BufferGeometry[] = [];
  // rotY 0 faces +z, PI faces -z, PI/2 faces +x, -PI/2 faces -x
  const face = (a0: number, a1: number, y0: number, y1: number, fixed: number, rotY: number): void => {
    const geo = new THREE.PlaneGeometry(a1 - a0, y1 - y0);
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (a0 + uv.getX(i) * (a1 - a0)) / TEX_W, (y0 + uv.getY(i) * (y1 - y0)) / WALL_HEIGHT);
    }
    geo.rotateY(rotY);
    const mid = (a0 + a1) / 2;
    const alongX = rotY === 0 || rotY === Math.PI;
    geo.translate(alongX ? mid : fixed, (y0 + y1) / 2, alongX ? fixed : mid);
    geos.push(geo);
  };
  const wall = (a0: number, a1: number, fixed: number, rotY: number, windowAt?: number): void => {
    if (windowAt === undefined) {
      face(a0, a1, 0, WALL_HEIGHT, fixed, rotY);
      return;
    }
    const [w0, w1] = [windowAt - 0.95, windowAt + 0.95];
    face(a0, w0, 0, WALL_HEIGHT, fixed, rotY);
    face(w1, a1, 0, WALL_HEIGHT, fixed, rotY);
    face(w0, w1, 0, 0.25, fixed, rotY);
    face(w0, w1, 2.4, WALL_HEIGHT, fixed, rotY);
  };
  wall(west, 6.4, north + GAP, 0);
  wall(9.6, east, north + GAP, 0);
  wall(west, 2.4, south - GAP, Math.PI);
  wall(4.8, east, south - GAP, Math.PI, 8.2);
  wall(north, 21.6, west + GAP, Math.PI / 2, 20.4);
  wall(24.0, south, west + GAP, Math.PI / 2, 25.2);
  wall(north, 23.4, east - GAP, -Math.PI / 2);
  wall(26.2, south, east - GAP, -Math.PI / 2);

  const tex = createWaitingWallTextures();
  const lining = new THREE.Mesh(
    mergeGeometries(geos, false)!,
    new THREE.MeshStandardMaterial({
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.86,
      metalness: 0,
    }),
  );
  for (const geo of geos) geo.dispose();
  lining.receiveShadow = true;
  parent.add(lining);

  const [w, d] = [east - west, south - north];
  const ceilTex = createWaitingCeilingTexture();
  ceilTex.repeat.set(w / 4.88, d / 4.88);
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    // The lamps hang below the tiles, so a little self-light stands in for the light bouncing back up
    new THREE.MeshStandardMaterial({ map: ceilTex, emissive: 0xffdcae, emissiveMap: ceilTex, emissiveIntensity: 0.16, roughness: 0.95, metalness: 0 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set((west + east) / 2, WALL_HEIGHT - 0.005, (north + south) / 2);
  parent.add(ceiling);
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
    ehrScreenTex: THREE.CanvasTexture;
    contactShadowTex: THREE.CanvasTexture;
  },
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 0.65, d + 0.65),
    new THREE.MeshBasicMaterial({ map: mats.contactShadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  g.add(shadow);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.96, d), mats.woodMat);
  body.position.y = 0.54;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const kick = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.1, d - 0.12), mats.darkMetalMat);
  kick.position.y = 0.05;
  g.add(kick);

  const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.08, d + 0.14), mats.graniteMat);
  top.position.y = 1.06;
  g.add(top);

  const shield = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.56, 0.03), mats.glassMat);
  shield.position.set(0, 1.4, d * 0.34);
  g.add(shield);
  for (const sx of [-w * 0.4, 0, w * 0.4]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.58, 8), mats.steelMat);
    post.position.set(sx, 1.4, d * 0.34);
    g.add(post);
  }

  const warmAccent = new THREE.PointLight(0xf59e0b, 1.45, 5.5, 2.0);
  warmAccent.position.set(w * 0.28, 1.55, 0.1);
  g.add(warmAccent);

  // Dual EHR Triage Monitors + Keyboards + Clipboards
  for (const mx of [-w * 0.22, w * 0.08]) {
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.035), mats.darkMetalMat);
    mon.position.set(mx, 1.32, -0.14);
    g.add(mon);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.49, 0.29),
      new THREE.MeshStandardMaterial({
        map: mats.ehrScreenTex,
        emissive: 0xffffff,
        emissiveMap: mats.ehrScreenTex,
        emissiveIntensity: 0.75,
      }),
    );
    screen.position.set(mx, 1.32, -0.12);
    g.add(screen);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.13), mats.darkMetalMat);
    kb.position.set(mx, 1.11, 0.08);
    g.add(kb);
  }

  const clip = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.025, 0.32),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 }),
  );
  clip.position.set(w * 0.34, 1.11, 0.14);
  clip.rotation.y = 0.28;
  g.add(clip);

  parent.add(g);
}

function buildChairRow(
  parent: THREE.Group,
  cx: number,
  cz: number,
  w: number,
  d: number,
  mats: {
    chairFabricMat: THREE.MeshStandardMaterial;
    steelMat: THREE.MeshStandardMaterial;
    darkMetalMat: THREE.MeshStandardMaterial;
    contactShadowTex: THREE.CanvasTexture;
  },
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  const count = 4;
  const slotW = w / count;

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w + 0.35, d + 0.45),
    new THREE.MeshBasicMaterial({ map: mats.contactShadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  g.add(shadow);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.06, 0.08), mats.darkMetalMat);
  beam.position.set(0, 0.34, 0);
  g.add(beam);

  // Grounded chrome legs & rubber floor glides at both ends (fixes floating chairs!)
  for (const lx of [-w / 2 + 0.22, w / 2 - 0.22]) {
    for (const lz of [-0.22, 0.22]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.35, 8), mats.steelMat);
      leg.position.set(lx, 0.175, lz);
      g.add(leg);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.03, 8), mats.darkMetalMat);
      foot.position.set(lx, 0.015, lz);
      g.add(foot);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.48), mats.darkMetalMat);
    cross.position.set(lx, 0.34, 0);
    g.add(cross);
  }

  for (let i = 0; i < count; i++) {
    const lx = -w / 2 + (i + 0.5) * slotW;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(slotW * 0.82, 0.09, d * 0.68), mats.chairFabricMat);
    seat.position.set(lx, 0.44, 0.04);
    seat.castShadow = true;
    g.add(seat);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(slotW * 0.74, 0.04, d * 0.56), mats.chairFabricMat);
    cushion.position.set(lx, 0.485, 0.05);
    g.add(cushion);
    const back = new THREE.Mesh(new THREE.BoxGeometry(slotW * 0.8, 0.46, 0.08), mats.chairFabricMat);
    back.position.set(lx, 0.72, -d * 0.3);
    back.rotation.x = -0.14;
    back.castShadow = true;
    g.add(back);
    if (i < count) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.38), mats.darkMetalMat);
      arm.position.set(lx - slotW * 0.45, 0.62, 0.02);
      const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.035), mats.darkMetalMat);
      armPost.position.set(lx - slotW * 0.45, 0.49, 0.02);
      g.add(arm, armPost);
    }
  }
  const endArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.38), mats.darkMetalMat);
  endArm.position.set(w / 2 - 0.05, 0.62, 0.02);
  const endArmPost = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.035), mats.darkMetalMat);
  endArmPost.position.set(w / 2 - 0.05, 0.49, 0.02);
  g.add(endArm, endArmPost);
  parent.add(g);
}

function buildExamTable(
  parent: THREE.Group,
  cx: number,
  cz: number,
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
  contactShadowTex: THREE.CanvasTexture,
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 1.25),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  g.add(shadow);

  const kick = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.66), darkMetalMat);
  kick.position.y = 0.06;
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.68), steelMat);
  cabinet.position.y = 0.4;
  cabinet.castShadow = true;
  g.add(kick, cabinet);

  for (const dy of [0.22, 0.38, 0.54]) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.018, 0.02), darkMetalMat);
    seam.position.set(0, dy + 0.06, 0.345);
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.03), darkMetalMat);
    pull.position.set(0, dy, 0.355);
    g.add(seam, pull);
  }

  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.48 });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 0.84), cushionMat);
  pad.position.y = 0.74;
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.76), cushionMat);
  headrest.position.set(-0.64, 0.84, 0);
  headrest.rotation.z = 0.24;
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.86 });
  const paperRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.66, 12), paperMat);
  paperRoll.rotation.x = Math.PI / 2;
  paperRoll.position.set(-0.84, 0.73, 0);
  const paperStrip = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.012, 0.64), paperMat);
  paperStrip.position.set(0.06, 0.806, 0);
  g.add(pad, headrest, paperRoll, paperStrip);

  const stoolFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.3), darkMetalMat);
  stoolFrame.position.set(0.25, 0.08, 0.56);
  const stoolTop = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.32), steelMat);
  stoolTop.position.set(0.25, 0.175, 0.56);
  g.add(stoolFrame, stoolTop);
  parent.add(g);
}

function buildXrayMachine(
  parent: THREE.Group,
  cx: number,
  cz: number,
  darkMetalMat: THREE.MeshStandardMaterial,
  steelMat: THREE.MeshStandardMaterial,
  contactShadowTex: THREE.CanvasTexture,
  xrayDisplayTex: THREE.CanvasTexture,
  lightShaftTex: THREE.CanvasTexture,
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.0),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.74, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  g.add(shadow);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.76, 1.05), darkMetalMat);
  chassis.position.y = 0.38;
  chassis.castShadow = true;
  const tablePad = new THREE.Mesh(
    new THREE.BoxGeometry(2.62, 0.12, 1.12),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.44 }),
  );
  tablePad.position.y = 0.82;
  g.add(chassis, tablePad);

  // Dual telescoping columns + overhead gantry bridge track
  for (const colX of [-1.05, 1.05]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.65, 0.28), steelMat);
    col.position.set(colX, 1.325, -0.52);
    g.add(col);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.18, 0.36), darkMetalMat);
  bridge.position.set(0, 2.65, -0.35);
  const carriageArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.62, 0.28), steelMat);
  carriageArm.position.set(0.15, 2.3, -0.05);
  g.add(bridge, carriageArm);

  // Collimator emitter head with radiation hazard trim + cyan laser crosshair & volumetric beam
  const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.36, 14), darkMetalMat);
  emitter.position.set(0.15, 1.88, 0);
  const radCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.07, 16),
    new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0xca8a04, emissiveIntensity: 0.55 }),
  );
  radCollar.position.set(0.15, 1.98, 0);
  const emitterLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.04, 14),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 2.2 }),
  );
  emitterLens.position.set(0.15, 1.7, 0);
  const xrayCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.5, 0.9, 14, 1, true),
    new THREE.MeshBasicMaterial({
      map: lightShaftTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  xrayCone.position.set(0.15, 1.28, 0);
  g.add(emitter, radCollar, emitterLens, xrayCone);

  // Projected cyan laser alignment crosshair on table pad
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const [w, d] of [[0.85, 0.024], [0.024, 0.65]] as const) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, d), laserMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(0.15, 0.89, 0);
    g.add(bar);
  }

  // Side Radiology Display Workstation
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.96, 0.45), darkMetalMat);
  stand.position.set(1.45, 0.48, -0.5);
  const monBezel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.06), darkMetalMat);
  monBezel.position.set(1.45, 1.26, -0.5);
  monBezel.rotation.y = -0.38;
  const monScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.42),
    new THREE.MeshStandardMaterial({ map: xrayDisplayTex, emissive: 0xffffff, emissiveMap: xrayDisplayTex, emissiveIntensity: 0.85 }),
  );
  monScreen.position.set(1.45, 1.26, -0.5);
  monScreen.rotation.y = -0.38;
  monScreen.translateZ(0.032);
  g.add(stand, monBezel, monScreen);
  parent.add(g);
}

function addSupplyCart(
  parent: THREE.Group,
  colliders: BoxCollider[],
  interactables: Interactable[],
  cx: number,
  cz: number,
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
  contactShadowTex: THREE.CanvasTexture,
): void {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.05),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.68, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  g.add(shadow);

  // 4 caster wheels + 4 corner upright posts + 3 stainless shelves
  for (const sx of [-0.54, 0.54]) {
    for (const sz of [-0.31, 0.31]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 10), darkMetalMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.05, sz);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 8), steelMat);
      post.position.set(sx, 0.48, sz);
      g.add(wheel, post);
    }
  }
  for (const sy of [0.16, 0.52, 0.88]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.04, 0.68), steelMat);
    shelf.position.y = sy;
    g.add(shelf);
  }
  const pushHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.68, 8), darkMetalMat);
  pushHandle.rotation.x = Math.PI / 2;
  pushHandle.position.set(0.66, 0.94, 0);
  g.add(pushHandle);

  // Twin glowing blue isopropyl jugs + olive tactical ammo boxes
  const jugMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.05 });
  for (const jx of [-0.3, -0.02]) {
    const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.3, 12), jugMat);
    jug.position.set(jx, 1.05, -0.08);
    g.add(jug);
  }
  const ammoMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.55 });
  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.22), ammoMat);
  ammoBox.position.set(0.3, 0.99, 0.06);
  const lowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.3), ammoMat);
  lowerBox.position.set(-0.15, 0.64, 0);
  const signTex = createSignTexture('FULL AMMO', '$100 REFILL', '#07222b', '#7dd3fc', '#0ea5e9');
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.22, 0.03),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0x0ea5e9, emissiveMap: signTex, emissiveIntensity: 0.75 }),
  );
  plaque.position.set(0, 0.7, 0.35);
  g.add(ammoBox, lowerBox, plaque);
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
  contactShadowTex: THREE.CanvasTexture,
  pressureGaugeTex: THREE.CanvasTexture,
  lightShaftTex: THREE.CanvasTexture,
): THREE.Group {
  const g = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.55),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.014;
  g.add(shadow);

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.92, 1.0), darkMetalMat);
  base.position.y = 0.46;
  base.castShadow = true;
  const consoleLip = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 1.12), steelMat);
  consoleLip.position.set(0, 0.94, 0.04);
  g.add(base, consoleLip);

  // Recessed illuminated weapon intake bay with steel feed rails
  const bayFloor = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.06, 0.56),
    new THREE.MeshStandardMaterial({ color: 0xf0abfc, emissive: 0xd946ef, emissiveIntensity: 1.3 }),
  );
  bayFloor.position.set(0, 1.0, 0.08);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.85, 0.24), darkMetalMat);
  backWall.position.set(0, 1.4, -0.32);
  g.add(bayFloor, backWall);
  for (const sx of [-0.58, 0.58]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.82, 0.76), steelMat);
    pillar.position.set(sx, 1.38, 0);
    g.add(pillar);
  }
  for (const rz of [0.02, 0.2]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.96, 8), steelMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 1.08, rz);
    g.add(rail);
  }

  // Twin counter-rotating Pack-a-Punch centrifuge coils mounted clear of hood & sign
  const coilMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x06b6d4, emissiveIntensity: 1.9 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xf0abfc, emissive: 0xe879f9, emissiveIntensity: 2.3 });
  for (const [cx, name] of [[-0.78, 'papCoilL'], [0.78, 'papCoilR']] as const) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.14), steelMat);
    strut.position.set(cx * 0.9, 1.88, 0.02);
    g.add(strut);
    const coil = new THREE.Group();
    coil.name = name;
    coil.position.set(cx, 1.95, 0.02);
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 8, 16), coilMat);
    torus.rotation.x = Math.PI / 2;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), coreMat);
    coil.add(torus, core);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const vane = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.04), steelMat);
      vane.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16);
      vane.rotation.y = a;
      coil.add(vane);
    }
    g.add(coil);
  }

  // Overhead hood + marquee + mounted analog PSI gauge
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.22, 0.88), steelMat);
  hood.position.set(0, 1.88, -0.02);
  g.add(hood);
  const gaugeBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16), darkMetalMat);
  gaugeBezel.rotation.x = Math.PI / 2;
  gaugeBezel.position.set(-0.56, 0.72, 0.51);
  const gaugeDial = new THREE.Mesh(
    new THREE.CircleGeometry(0.075, 16),
    new THREE.MeshStandardMaterial({ map: pressureGaugeTex, roughness: 0.3 }),
  );
  gaugeDial.position.set(-0.56, 0.72, 0.532);
  g.add(gaugeBezel, gaugeDial);

  const signTex = createSignTexture('COMPOUNDER', 'PACK-A-PUNCH LAB', '#1f0b2e', '#f0abfc', '#d946ef');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.34, 0.08),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xd946ef, emissiveMap: signTex, emissiveIntensity: 1.15 }),
  );
  sign.position.set(0, 2.15, 0.34);
  g.add(sign);

  const papLight = new THREE.PointLight(0xd946ef, 2.2, 7.5, 2.0);
  papLight.name = 'papGlowLight';
  papLight.position.set(0, 1.45, 0.65);
  const papCone = new THREE.Mesh(
    new THREE.ConeGeometry(1.35, 2.2, 16, 1, true),
    new THREE.MeshBasicMaterial({
      map: lightShaftTex,
      color: 0xe879f9,
      transparent: true,
      opacity: 0.09,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  papCone.position.set(0, 1.15, 0.15);
  g.add(papLight, papCone);
  return g;
}

/** Returns the ones that hang in the Waiting Room. */
function addClinicPosters(parent: THREE.Group, darkMetalMat: THREE.MeshStandardMaterial): THREE.Object3D[] {
  const waiting: THREE.Object3D[] = [];
  const posters: Array<{ variant: 'hands' | 'pain' | 'copay' | 'xray'; x: number; z: number; rotY: number; emissive: number }> = [
    { variant: 'hands', x: 1.6, z: 17.68, rotY: 0, emissive: 0.12 },
    { variant: 'copay', x: 3.0, z: 17.68, rotY: 0, emissive: 0.12 },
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
    if (spec.x < 19) waiting.push(g);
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
  return waiting;
}

function addClinicPerkMachines(
  parent: THREE.Group,
  colliders: BoxCollider[],
  interactables: Interactable[],
  steelMat: THREE.MeshStandardMaterial,
  darkMetalMat: THREE.MeshStandardMaterial,
  contactShadowTex: THREE.CanvasTexture,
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

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 1.15),
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    g.add(shadow);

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
