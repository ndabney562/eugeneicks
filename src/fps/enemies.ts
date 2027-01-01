import * as THREE from 'three';
import { GERMS, type GermDef } from '../data/germs';
import { PX_TO_M, type BoxCollider, type WindowBarricade } from './clinicBuilder';
import { WINDOW_TEAR_INTERVAL_SEC } from './balanceConfig';
import { createContactShadowTexture, createOrganicNormalTexture } from './textures';
import { getMicrobeMaterialSpec } from './aaaMaterials';
import type { FpsParticles } from './particles';
import { CRIT_HEADSHOT_MULT } from './wave17Combat';

export type BreachState = 'approachingWindow' | 'tearingBoard' | 'climbingIn' | 'chasing';

export interface Germ3D {
  uid: number;
  def: GermDef;
  mesh: THREE.Group;
  bodyGroup: THREE.Group;
  coreGroup: THREE.Group;
  tendrils: THREE.Object3D[];
  pili: THREE.Object3D[];
  nucleus?: THREE.Object3D;
  bodyMat: THREE.MeshStandardMaterial;
  orbitGroup?: THREE.Group;
  hpBarGroup: THREE.Group;
  hpFillMesh: THREE.Mesh;
  hpFillMat: THREE.MeshBasicMaterial;
  mrsaShieldMesh?: THREE.Mesh;
  adaptedWeaponId: string | null;
  bossAbilityTimer: number;
  bossSecondaryTimer: number;
  tractorActiveTimer: number;
  tractorDamageTaken: number;
  navPath: Array<{ x: number; z: number }>;
  navTimer: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  hitHeight: number;
  hitFlash: number;
  staggerTimer: number;
  slowUntil: number;
  slowFactor: number;
  /** Weapon or hazard behind the latest hit, for the kill feed. */
  lastHitBy: string;
  burnUntil: number;
  burnDps: number;
  cryoUntil: number;
  flippedUntil: number;
  stunUntil: number;
  attackCooldown: number;
  spitWindup: number;
  chargeWindup: number;
  chargeTime: number;
  chargeDir: THREE.Vector3;
  animPhase: number;
  alive: boolean;
  breachState: BreachState;
  window: WindowBarricade | null;
  tearTimer: number;
}

let nextGermUid = 1;

export class EnemyManager {
  private readonly scene: THREE.Scene;
  private readonly normalTex: THREE.CanvasTexture;
  private readonly shadowTex: THREE.CanvasTexture;
  public readonly enemies: Germ3D[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.normalTex = createOrganicNormalTexture();
    this.shadowTex = createContactShadowTexture();
  }

  public spawn(germId: string, pos: THREE.Vector3, roundScale = 1, window: WindowBarricade | null = null): Germ3D {
    const def = GERMS[germId] ?? GERMS.basic;
    const radius = def.boss ? 0.68 : Math.max(0.32, Math.min(0.56, def.radius * PX_TO_M * 1.15));
    const hitHeight = def.boss
      ? 2.25
      : def.shape === 'spiky'
        ? 1.38
        : def.shape === 'shell'
          ? 1.62
          : def.shape === 'mold'
            ? 1.15
            : 1.5;

    const matSpec = getMicrobeMaterialSpec(Boolean(def.boss), def.shape);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: def.color,
      emissive: def.color,
      emissiveIntensity: matSpec.emissiveIntensity,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: matSpec.roughness,
      metalness: matSpec.metalness,
      clearcoat: matSpec.clearcoat,
      clearcoatRoughness: matSpec.clearcoatRoughness,
      sheen: matSpec.sheen,
      sheenColor: new THREE.Color(def.color),
      sheenRoughness: matSpec.sheenRoughness,
      iridescence: matSpec.iridescence,
      iridescenceIOR: matSpec.iridescenceIOR,
      envMapIntensity: 1.45,
    });

    const rig = this.buildMicrobeRig(def, radius, hitHeight, bodyMat);
    const startPos = window ? window.outsidePos.clone() : pos.clone();
    rig.root.position.set(startPos.x, startPos.y, startPos.z);
    this.scene.add(rig.root);

    const maxHp = Math.round(def.hp * roundScale);
    const germ: Germ3D = {
      uid: nextGermUid++,
      def,
      mesh: rig.root,
      bodyGroup: rig.bodyGroup,
      coreGroup: rig.coreGroup,
      tendrils: rig.tendrils,
      pili: rig.pili,
      nucleus: rig.nucleus,
      bodyMat,
      orbitGroup: rig.orbitGroup,
      hpBarGroup: rig.hpBarGroup,
      hpFillMesh: rig.hpFillMesh,
      hpFillMat: rig.hpFillMat,
      mrsaShieldMesh: rig.mrsaShieldMesh,
      adaptedWeaponId: null,
      bossAbilityTimer: def.boss ? 4.5 : 0,
      bossSecondaryTimer: def.boss ? 7.5 : 0,
      tractorActiveTimer: 0,
      tractorDamageTaken: 0,
      navPath: [],
      navTimer: 0,
      position: new THREE.Vector3(startPos.x, startPos.y, startPos.z),
      velocity: new THREE.Vector3(),
      yaw: window ? Math.atan2(window.normal.x, window.normal.z) : 0,
      hp: maxHp,
      maxHp,
      radius,
      hitHeight,
      hitFlash: 0,
      staggerTimer: 0,
      slowUntil: 0,
      slowFactor: 1,
      lastHitBy: '',
      burnUntil: 0,
      burnDps: 0,
      cryoUntil: 0,
      flippedUntil: 0,
      stunUntil: 0,
      attackCooldown: 0,
      spitWindup: 0,
      chargeWindup: 0,
      chargeTime: 0,
      chargeDir: new THREE.Vector3(0, 0, 1),
      animPhase: Math.random() * Math.PI * 2,
      alive: true,
      breachState: window ? 'approachingWindow' : 'chasing',
      window,
      tearTimer: 0.85,
    };

    this.enemies.push(germ);
    return germ;
  }

  /**
   * Pure non-human 3D pathogen / microbe rigs faithful to Eugeneicks' germ taxonomy:
   * - Grounded on animated skittering cilia / flagella tendrils with contact shadows.
   * - Distinct biological silhouettes per species (coccus blob, spiky virion, armored
   *   hex spore pod, droopy sneezer, fused diplococcus, rod bacillus, petri dish, mold).
   * - Exposed glowing top nucleus dome aligned with the 1.5x crit hitbox.
   */
  private buildMicrobeRig(
    def: GermDef,
    radius: number,
    hitHeight: number,
    bodyMat: THREE.MeshStandardMaterial,
  ): {
    root: THREE.Group;
    bodyGroup: THREE.Group;
    coreGroup: THREE.Group;
    tendrils: THREE.Object3D[];
    pili: THREE.Object3D[];
    nucleus?: THREE.Object3D;
    orbitGroup?: THREE.Group;
    hpBarGroup: THREE.Group;
    hpFillMesh: THREE.Mesh;
    hpFillMat: THREE.MeshBasicMaterial;
    mrsaShieldMesh?: THREE.Mesh;
  } {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2.8, radius * 2.8),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    root.add(shadow);

    const coreY = hitHeight * 0.56;
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, coreY, 0);
    bodyGroup.add(coreGroup);

    const tendrils: THREE.Object3D[] = [];
    const pili: THREE.Object3D[] = [];
    let orbitGroup: THREE.Group | undefined;

    const outlineMat = new THREE.MeshStandardMaterial({
      color: def.outline,
      roughness: 0.6,
      metalness: 0.14,
    });
    const slimeMat = new THREE.MeshStandardMaterial({
      color: def.color,
      emissive: def.color,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.28,
      roughness: 0.18,
      metalness: 0.05,
    });
    const eyeGlowMat = new THREE.MeshStandardMaterial({
      color: def.boss ? 0xff0055 : 0xfef08a,
      emissive: def.boss ? 0xff0055 : 0xf59e0b,
      emissiveIntensity: 2.65,
    });
    const nucleusMat = new THREE.MeshStandardMaterial({
      color: def.boss ? 0xff4d8d : 0xd9f99d,
      emissive: def.boss ? 0xff0055 : 0x84cc16,
      emissiveIntensity: 1.85,
      roughness: 0.22,
    });
    const mawMat = new THREE.MeshStandardMaterial({ color: 0x0b1018, roughness: 0.9 });

    const r = radius * 0.94;

    // ─── 1. SPECIES-SPECIFIC MICROBE BODY ───
    if (def.look === 'staph') {
      // Methicillin: golden grape-cluster of armored cocci spheres
      const offsets: Array<[number, number, number, number]> = [
        [0, 0, 0, r * 0.72],
        [-r * 0.55, r * 0.22, r * 0.15, r * 0.5],
        [r * 0.55, r * 0.22, r * 0.15, r * 0.5],
        [-r * 0.42, -r * 0.35, -r * 0.12, r * 0.48],
        [r * 0.42, -r * 0.35, -r * 0.12, r * 0.48],
        [0, r * 0.48, -r * 0.22, r * 0.46],
        [0, -r * 0.12, r * 0.48, r * 0.42],
      ];
      for (const [ox, oy, oz, sr] of offsets) {
        const coccus = new THREE.Mesh(new THREE.IcosahedronGeometry(sr, 2), bodyMat);
        coccus.position.set(ox, oy, oz);
        coccus.castShadow = true;
        coreGroup.add(coccus);
      }
    } else if (def.shape === 'spiky') {
      // Viral Sprinter / Flu Twins / Colony Speck: menacing icosahedral virion with club-tipped spike proteins
      const capsid = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.88, 1), bodyMat);
      capsid.castShadow = true;
      coreGroup.add(capsid);

      const spikeMat = new THREE.MeshStandardMaterial({
        color: def.outline,
        emissive: def.color,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      });
      const spikeCount = def.boss ? 18 : 14;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < spikeCount; i++) {
        const y = 1 - (i / (spikeCount - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * i;
        const dir = new THREE.Vector3(Math.cos(theta) * rad, y, Math.sin(theta) * rad).normalize();
        const spike = new THREE.Group();
        const stalk = new THREE.Mesh(new THREE.ConeGeometry(r * 0.13, r * 0.58, 6), spikeMat);
        stalk.position.y = r * 0.29;
        spike.add(stalk);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(r * 0.11, 7, 7), eyeGlowMat);
        bulb.position.y = r * 0.58;
        spike.add(bulb);
        spike.position.copy(dir).multiplyScalar(r * 0.72);
        spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        coreGroup.add(spike);
      }
    } else if (def.shape === 'shell') {
      // Spore Pod: heavy armored hexagonal endospore with bronze front shield plates & soft glowing back
      const hexShell = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 1.04, r * 1.35, 6), bodyMat);
      hexShell.castShadow = true;
      coreGroup.add(hexShell);

      const plateMat = new THREE.MeshStandardMaterial({
        color: 0x78350f,
        roughness: 0.28,
        metalness: 0.78,
      });
      const frontPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.0, r * 1.1, r * 1.15, 6, 1, false, -Math.PI * 0.38, Math.PI * 0.76),
        plateMat,
      );
      frontPlate.position.z = r * 0.08;
      coreGroup.add(frontPlate);

      // Vulnerable glowing back core (teaches players to flank or use UV/Purge!)
      const weakBack = new THREE.Mesh(new THREE.SphereGeometry(r * 0.44, 10, 8), nucleusMat);
      weakBack.position.set(0, 0, -r * 0.85);
      coreGroup.add(weakBack);
    } else if (def.shape === 'duo') {
      // Diplococcus Duo: two fused coccus cells pinched at the waist
      for (const sx of [-1, 1]) {
        const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.68, 2), bodyMat);
        lobe.position.set(sx * r * 0.46, 0, 0);
        lobe.scale.set(1.0, 1.06, 0.94);
        lobe.castShadow = true;
        coreGroup.add(lobe);
      }
      const membrane = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.72, r * 0.78, 8, 12), slimeMat);
      membrane.rotation.z = Math.PI / 2;
      coreGroup.add(membrane);
    } else if (def.shape === 'rod') {
      // Bacillus Bulldozer: horizontal armored capsule bacillus with twin battering pili horns
      const rod = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.64, r * 1.15, 8, 12), bodyMat);
      rod.rotation.x = Math.PI / 2;
      rod.castShadow = true;
      coreGroup.add(rod);

      const hornMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf97316, emissiveIntensity: 1.35 });
      for (const sx of [-0.42, 0.42]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(r * 0.16, r * 0.62, 7), hornMat);
        horn.rotation.x = Math.PI / 2;
        horn.position.set(sx * r, r * 0.08, r * 1.15);
        coreGroup.add(horn);
      }
    } else if (def.shape === 'dish') {
      // Mother Culture: floating bio-luminescent Petri Dish with pulsing pink agar
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.14,
        metalness: 0.2,
        transparent: true,
        opacity: 0.48,
      });
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.08, r * 0.42, 20, 1, true), glassMat);
      coreGroup.add(rim);
      const agar = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, r * 0.28, 18), bodyMat);
      coreGroup.add(agar);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.18, 8, 8), nucleusMat);
        spot.scale.y = 0.45;
        spot.position.set(Math.cos(a) * r * 0.46, r * 0.16, Math.sin(a) * r * 0.46);
        coreGroup.add(spot);
      }
    } else if (def.shape === 'mold') {
      // Mold Spot: low fuzzy fungal mat with clustered pulsing spore stalks
      const mat = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.25, r * 0.32, 14), bodyMat);
      mat.position.y = -coreY + r * 0.18;
      coreGroup.add(mat);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.12, r * 0.65, 6), outlineMat);
        stalk.position.set(Math.cos(a) * r * 0.55, -coreY + r * 0.55, Math.sin(a) * r * 0.55);
        coreGroup.add(stalk);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 8, 8), nucleusMat);
        cap.position.set(Math.cos(a) * r * 0.55, -coreY + r * 0.92, Math.sin(a) * r * 0.55);
        coreGroup.add(cap);
      }
    } else {
      // Basic Germ / Sneezer / Chonk / Bosses: lumpy organic coccus cell + slime aura + surface blisters
      const mainCell = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.96, 2), bodyMat);
      mainCell.scale.set(1.04, def.shape === 'sneezer' ? 1.12 : 0.96, 1.0);
      mainCell.castShadow = true;
      coreGroup.add(mainCell);

      const slimeHalo = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 1.12, 1), slimeMat);
      coreGroup.add(slimeHalo);

      // Organic surface organelles / pustules
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const pustule = new THREE.Mesh(new THREE.SphereGeometry(r * 0.24, 8, 8), outlineMat);
        pustule.position.set(Math.cos(a) * r * 0.78, (i % 2 === 0 ? 0.22 : -0.25) * r, Math.sin(a) * r * 0.78);
        coreGroup.add(pustule);
      }
    }

    // ─── 2. EXPOSED GLOWING NUCLEUS CROWN (Top Crit-Zone >= 0.72 * hitHeight) ───
    const nucleus = new THREE.Group();
    nucleus.position.set(0, r * 0.96, 0);
    const nucCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(r * (def.boss ? 0.4 : 0.34), 1),
      nucleusMat,
    );
    nucleus.add(nucCore);
    const nucRing = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.42, r * 0.055, 6, 16),
      outlineMat,
    );
    nucRing.rotation.x = Math.PI / 2;
    nucleus.add(nucRing);
    coreGroup.add(nucleus);

    // ─── 3. MENACING NON-HUMAN MICROBE EYES, MAW & SNEEZER PROBOSCIS ───
    const eyeZ = def.shape === 'rod' ? r * 1.08 : r * 0.88;
    const eyeSpread = def.shape === 'duo' ? r * 0.5 : r * 0.36;
    for (const sx of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(r * 0.19, 8, 8), mawMat);
      socket.position.set(sx * eyeSpread, r * 0.2, eyeZ * 0.92);
      coreGroup.add(socket);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.13, 8, 8), eyeGlowMat);
      eye.position.set(sx * eyeSpread, r * 0.22, eyeZ);
      coreGroup.add(eye);
    }

    if (def.shape === 'sneezer') {
      const nose = new THREE.Mesh(
        new THREE.SphereGeometry(r * 0.38, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xff2a55, emissive: 0xe11d48, emissiveIntensity: 1.55 }),
      );
      nose.name = 'sneezerNose';
      nose.position.set(0, -r * 0.04, eyeZ + r * 0.22);
      coreGroup.add(nose);
    } else if (def.shape !== 'dish' && def.shape !== 'mold') {
      const maw = new THREE.Mesh(new THREE.BoxGeometry(r * 0.56, r * 0.18, r * 0.16), mawMat);
      maw.position.set(0, -r * 0.24, eyeZ * 0.95);
      coreGroup.add(maw);
    }

    // ─── 4. GROUNDED SKITTERING CILIA / FLAGELLA TENDRILS (Zero human legs!) ───
    if (def.shape !== 'mold') {
      const tendrilCount = def.boss ? 8 : 6;
      const tendrilLen = Math.max(0.42, coreY * 0.96);
      for (let i = 0; i < tendrilCount; i++) {
        const angle = (i / tendrilCount) * Math.PI * 2 + Math.PI / tendrilCount;
        const pivot = new THREE.Group();
        pivot.position.set(Math.cos(angle) * r * 0.52, -r * 0.52, Math.sin(angle) * r * 0.52);
        pivot.rotation.y = -angle;
        const strand = new THREE.Mesh(
          new THREE.ConeGeometry(r * 0.11, tendrilLen, 6),
          i % 2 === 0 ? outlineMat : bodyMat,
        );
        strand.rotation.x = Math.PI; // Taper downward toward the floor
        strand.rotation.z = -0.24; // Flare slightly outward like biological cilia/flagella
        strand.position.set(r * 0.12, -tendrilLen * 0.45, 0);
        pivot.add(strand);
        coreGroup.add(pivot);
        tendrils.push(pivot);
      }

      // 2 Anterior Lashing Pili (whip/pry wooden barricade planks!)
      for (const sx of [-1, 1]) {
        const pilusPivot = new THREE.Group();
        pilusPivot.position.set(sx * r * 0.62, -r * 0.08, r * 0.45);
        const pilusMesh = new THREE.Mesh(
          new THREE.ConeGeometry(r * 0.1, r * 0.95, 6),
          outlineMat,
        );
        pilusMesh.rotation.x = Math.PI / 2;
        pilusMesh.position.set(0, 0, r * 0.44);
        pilusPivot.add(pilusMesh);
        coreGroup.add(pilusPivot);
        pili.push(pilusPivot);
      }
    }

    // ─── 5. BOSS VIRULENCE ORBIT, FLOOR AURA & METHICILLIN MRSA SHIELD ───
    let mrsaShieldMesh: THREE.Mesh | undefined;
    if (def.boss) {
      orbitGroup = new THREE.Group();
      const shardMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, emissive: 0xe11d48, emissiveIntensity: 1.5 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.22, 0), shardMat);
        shard.position.set(Math.cos(a) * (r * 1.55), Math.sin(a * 2) * 0.2, Math.sin(a) * (r * 1.55));
        orbitGroup.add(shard);
      }
      coreGroup.add(orbitGroup);

      const aura = new THREE.Mesh(
        new THREE.RingGeometry(radius * 1.25, radius * 1.5, 28),
        new THREE.MeshBasicMaterial({ color: 0xff0055, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.025;
      root.add(aura);

      if (def.id === 'methicillin') {
        mrsaShieldMesh = new THREE.Mesh(
          new THREE.TorusGeometry(radius * 1.38, 0.055, 8, 28),
          new THREE.MeshStandardMaterial({
            color: 0xfacc15,
            emissive: 0xeab308,
            emissiveIntensity: 2.2,
            transparent: true,
            opacity: 0.9,
          }),
        );
        mrsaShieldMesh.rotation.x = Math.PI / 2;
        mrsaShieldMesh.visible = false;
        coreGroup.add(mrsaShieldMesh);

        const goldCrown = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.52, 0.05, 8, 18),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.9, roughness: 0.15 }),
        );
        goldCrown.rotation.x = Math.PI / 2;
        goldCrown.position.y = r * 1.38;
        coreGroup.add(goldCrown);
      } else if (def.id === 'diamond') {
        const prism = new THREE.Mesh(
          new THREE.OctahedronGeometry(r * 0.45, 0),
          new THREE.MeshStandardMaterial({ color: 0xfda4af, emissive: 0xe11d48, emissiveIntensity: 2.4, roughness: 0.12 }),
        );
        prism.position.y = r * 1.45;
        coreGroup.add(prism);
      } else if (def.id === 'patientZero') {
        const bioHalo = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.85, 0.04, 8, 24),
          new THREE.MeshStandardMaterial({ color: 0x84cc16, emissive: 0x65a30d, emissiveIntensity: 2.0 }),
        );
        bioHalo.rotation.set(Math.PI / 2.4, 0.3, 0);
        coreGroup.add(bioHalo);
      } else if (def.id === 'fluH' || def.id === 'fluN') {
        const corona = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.92, 0.035, 8, 24),
          new THREE.MeshBasicMaterial({ color: def.id === 'fluH' ? 0x38bdf8 : 0xf43f5e, transparent: true, opacity: 0.8 }),
        );
        corona.rotation.x = Math.PI / 3;
        coreGroup.add(corona);
      }
    }

    // ─── 6. WORLD-SPACE BILLBOARDED 3D HP BAR ───
    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.set(0, hitHeight + 0.34, 0);
    const barW = def.boss ? 1.35 : 0.78;
    const barH = def.boss ? 0.11 : 0.075;
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(barW + 0.05, barH + 0.04),
      new THREE.MeshBasicMaterial({ color: 0x091319, transparent: true, opacity: 0.82, side: THREE.DoubleSide }),
    );
    hpBarGroup.add(hpBg);
    const hpFillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide });
    const hpFillMesh = new THREE.Mesh(new THREE.PlaneGeometry(barW, barH), hpFillMat);
    hpFillMesh.position.z = 0.005;
    hpBarGroup.add(hpFillMesh);
    hpBarGroup.visible = Boolean(def.boss || def.hp >= 40);
    root.add(hpBarGroup);

    return { root, bodyGroup, coreGroup, tendrils, pili, nucleus, orbitGroup, hpBarGroup, hpFillMesh, hpFillMat, mrsaShieldMesh };
  }

  public damageGerm(
    germ: Germ3D,
    baseDamage: number,
    weaponTag: string,
    hitDir: THREE.Vector3,
    knockback: number,
    piercesArmor: boolean,
    nowSec: number,
    isCritZone: boolean,
  ): { dealt: number; killed: boolean; blocked: boolean; crit: boolean } {
    if (!germ.alive) return { dealt: 0, killed: false, blocked: false, crit: false };
    germ.lastHitBy = weaponTag;

    let mult = 1;
    let blocked = false;
    let crit = isCritZone;

    if (germ.def.armor && !piercesArmor && nowSec >= germ.flippedUntil) {
      const forward = new THREE.Vector3(Math.sin(germ.yaw), 0, Math.cos(germ.yaw));
      const incomingFrom = hitDir.clone().negate().setY(0).normalize();
      const dot = forward.dot(incomingFrom);
      const halfArc = Math.cos(((germ.def.armor.frontArcDeg / 2) * Math.PI) / 180);
      if (dot >= halfArc && !isCritZone) {
        mult *= germ.def.armor.front;
        blocked = true;
        crit = false;
      } else if (dot <= -0.35) {
        mult *= germ.def.armor.back;
        crit = true;
      }
    }

    if (germ.def.id === 'methicillin' && germ.adaptedWeaponId && weaponTag === germ.adaptedWeaponId && !piercesArmor) {
      mult *= 0.5;
      blocked = true;
    }

    if (crit) mult *= CRIT_HEADSHOT_MULT; // Crisp 1.5x nucleus critical hit multiplier!
    if (nowSec < germ.stunUntil && germ.def.charge) {
      mult *= germ.def.charge.stunnedDamageTaken;
    }

    const dealt = Math.max(1, Math.round(baseDamage * mult));
    germ.hp -= dealt;
    germ.hitFlash = 1.0;
    germ.staggerTimer = Math.max(germ.staggerTimer, crit ? 0.24 : 0.14);

    if (germ.breachState === 'chasing') {
      const resist = germ.def.knockbackResist ?? 0;
      const kb = (knockback * PX_TO_M * 0.32) * (1 - resist);
      if (kb > 0.01) {
        germ.velocity.x += hitDir.x * kb;
        germ.velocity.z += hitDir.z * kb;
      }
    }

    void weaponTag;

    if (germ.hp <= 0) {
      germ.alive = false;
      return { dealt, killed: true, blocked, crit };
    }
    return { dealt, killed: false, blocked, crit };
  }

  public removeGerm(germ: Germ3D): void {
    this.scene.remove(germ.mesh);
    const idx = this.enemies.indexOf(germ);
    if (idx !== -1) this.enemies.splice(idx, 1);
  }

  public update(
    dt: number,
    nowSec: number,
    playerPos: THREE.Vector3,
    colliders: BoxCollider[],
    particles: FpsParticles,
    onPlayerHit: (damage: number, fromPos: THREE.Vector3, isSneeze: boolean) => void,
    onGermKilledByDot: (germ: Germ3D) => void,
    onBoardRipped?: (window: WindowBarricade) => void,
    decoyPos?: THREE.Vector3 | null,
    unlockedRooms?: Set<string>,
    getFloorHeightAt?: (x: number, z: number) => number,
    speedMult = 1.0,
  ): void {
    const roomsOpen = unlockedRooms ?? new Set<string>(['waiting']);
    const floorAt = getFloorHeightAt ?? (() => 0);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const g = this.enemies[i];
      if (!g.alive) continue;

      g.animPhase += dt * (g.def.speed * 0.062 + 2.2);
      if (g.staggerTimer > 0) g.staggerTimer = Math.max(0, g.staggerTimer - dt);
      if (g.orbitGroup) g.orbitGroup.rotation.y = nowSec * 1.8;
      if (g.mrsaShieldMesh && g.mrsaShieldMesh.visible) {
        g.mrsaShieldMesh.rotation.z = nowSec * 2.6;
      }
      if (g.nucleus) {
        g.nucleus.rotation.y = nowSec * 2.4;
        const pulse = 1 + Math.sin(nowSec * 6 + g.uid) * 0.08;
        g.nucleus.scale.setScalar(pulse);
      }

      // World-space billboarded HP bar update
      const isBossOrElite = Boolean(g.def.boss || g.def.hp >= 40);
      const hpRatio = Math.max(0, Math.min(1, g.hp / Math.max(1, g.maxHp)));
      g.hpBarGroup.visible = isBossOrElite || hpRatio < 0.999;
      if (g.hpBarGroup.visible) {
        const barW = g.def.boss ? 1.35 : 0.78;
        g.hpFillMesh.scale.x = Math.max(0.001, hpRatio);
        g.hpFillMesh.position.x = -barW * (1 - hpRatio) * 0.5;
        g.hpFillMat.color.setHex(hpRatio > 0.55 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444);
        g.hpBarGroup.rotation.y = Math.atan2(playerPos.x - g.position.x, playerPos.z - g.position.z);
      }

      if (g.hitFlash > 0) {
        g.hitFlash = Math.max(0, g.hitFlash - dt * 6.5);
        g.bodyMat.emissive.setHex(g.hitFlash > 0.25 ? 0xffffff : g.def.color);
        g.bodyMat.emissiveIntensity = (g.def.boss ? 0.42 : 0.24) + g.hitFlash * 2.2;
      } else if (nowSec < g.burnUntil && g.burnDps > 0) {
        g.bodyMat.emissive.setHex(0xf97316);
        g.bodyMat.emissiveIntensity = 0.65 + Math.sin(nowSec * 16) * 0.2;
      } else if (nowSec < g.cryoUntil) {
        g.bodyMat.emissive.setHex(0x38bdf8);
        g.bodyMat.emissiveIntensity = 0.55;
      } else {
        g.bodyMat.emissive.setHex(g.def.color);
        g.bodyMat.emissiveIntensity = g.def.boss ? 0.42 : 0.24;
      }

      if (nowSec < g.burnUntil && g.burnDps > 0) {
        g.hp -= g.burnDps * dt;
        if (g.hp <= 0) {
          g.alive = false;
          onGermKilledByDot(g);
          continue;
        }
      }

      // Friendly gel puddles DOT & slow
      for (const pud of particles.puddles) {
        if (!pud.isFriendly) continue;
        const dx = g.position.x - pud.position.x;
        const dz = g.position.z - pud.position.z;
        if (dx * dx + dz * dz <= (pud.radius + g.radius) * (pud.radius + g.radius)) {
          g.slowUntil = Math.max(g.slowUntil, nowSec + 0.25);
          g.slowFactor = Math.min(g.slowFactor, pud.slowFactor);
          g.hp -= pud.dps * dt;
          if (g.hp <= 0) {
            g.alive = false;
            onGermKilledByDot(g);
            break;
          }
        }
      }
      if (!g.alive) continue;

      const staggerSlow = g.staggerTimer > 0 ? 0.35 : 1.0;
      const speedMps = g.def.speed * PX_TO_M * 0.88 * speedMult * (nowSec < g.slowUntil ? g.slowFactor : 1) * staggerSlow;
      if (nowSec >= g.slowUntil) g.slowFactor = 1;

      const isFlipped = nowSec < g.flippedUntil;
      const isStunned = nowSec < g.stunUntil;

      // ─── BARRICADE WINDOW BREACHING STATE MACHINE ───
      if (g.breachState !== 'chasing' && g.window) {
        const win = g.window;
        g.yaw = Math.atan2(win.normal.x, win.normal.z);
        g.bodyGroup.rotation.y = g.yaw;

        if (g.breachState === 'approachingWindow') {
          const toBreach = new THREE.Vector3(win.breachPos.x - g.position.x, 0, win.breachPos.z - g.position.z);
          const d = toBreach.length();
          if (d <= 0.22) {
            g.breachState = win.planks > 0 ? 'tearingBoard' : 'climbingIn';
            g.tearTimer = 0.75;
          } else {
            g.position.addScaledVector(toBreach.divideScalar(d), Math.max(1.3, speedMps) * dt);
          }
        } else if (g.breachState === 'tearingBoard') {
          if (win.planks <= 0) {
            g.breachState = 'climbingIn';
          } else if (!isFlipped && !isStunned) {
            g.tearTimer -= dt;
            if (g.tearTimer <= 0) {
              win.planks = Math.max(0, win.planks - 1);
              if (win.plankMeshes[win.planks]) win.plankMeshes[win.planks].visible = false;
              onBoardRipped?.(win);
              particles.spawnBurst(win.breachPos.clone().setY(1.2), 0xd6a66a, 8, 0.35);
              g.tearTimer = WINDOW_TEAR_INTERVAL_SEC;
              if (win.planks <= 0) g.breachState = 'climbingIn';
            }
          }
        } else if (g.breachState === 'climbingIn') {
          const toIn = new THREE.Vector3(win.insidePos.x - g.position.x, 0, win.insidePos.z - g.position.z);
          const d = toIn.length();
          if (d <= 0.22) {
            g.breachState = 'chasing';
          } else {
            g.position.addScaledVector(toIn.divideScalar(d), Math.max(1.5, speedMps * 0.9) * dt);
          }
        }

        this.animateMicrobe(g, dt, g.breachState === 'tearingBoard');
        continue;
      }

      // ─── CHASING PLAYER (OR ACTIVE BIO-DECOY) INSIDE THE CLINIC ───
      g.bodyGroup.rotation.z = THREE.MathUtils.lerp(g.bodyGroup.rotation.z, isFlipped ? Math.PI : 0, Math.min(1, dt * 10));

      const luredToDecoy = Boolean(decoyPos && g.position.distanceToSquared(decoyPos) <= 9.5 * 9.5);
      const chaseTarget = luredToDecoy && decoyPos ? decoyPos : playerPos;
      const targetFloorY = floorAt(chaseTarget.x, chaseTarget.z);
      const directDist = Math.hypot(chaseTarget.x - g.position.x, chaseTarget.z - g.position.z);
      const needsWaypoints =
        !hasLineOfSightXZ(g.position.x, g.position.z, chaseTarget.x, chaseTarget.z, colliders) ||
        Math.abs(g.position.y - targetFloorY) > 1.1;

      let steerX = chaseTarget.x;
      let steerZ = chaseTarget.z;
      g.navTimer -= dt;
      if (needsWaypoints) {
        if (g.navTimer <= 0 || g.navPath.length === 0) {
          g.navPath = computeClinicPath(g.position.x, g.position.z, chaseTarget.x, chaseTarget.z, roomsOpen);
          g.navTimer = 0.35;
        }
        while (g.navPath.length > 0 && Math.hypot(g.navPath[0].x - g.position.x, g.navPath[0].z - g.position.z) < 0.85) {
          g.navPath.shift();
        }
        if (g.navPath.length > 0) {
          steerX = g.navPath[0].x;
          steerZ = g.navPath[0].z;
        }
      } else {
        g.navPath.length = 0;
      }

      const toSteer = new THREE.Vector3(steerX - g.position.x, 0, steerZ - g.position.z);
      const steerDist = toSteer.length();
      const dirToPlayer = steerDist > 0.001 ? toSteer.clone().divideScalar(steerDist) : new THREE.Vector3(0, 0, 1);
      const dist = directDist;

      const desiredYaw = Math.atan2(dirToPlayer.x, dirToPlayer.z);
      if (!isFlipped && !isStunned) {
        let diff = desiredYaw - g.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (g.def.armor) {
          const maxTurn = ((g.def.armor.turnDegPerSec * Math.PI) / 180) * dt;
          g.yaw += THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
        } else {
          g.yaw += diff * Math.min(1, dt * 7.5);
        }
      }
      g.bodyGroup.rotation.y = g.yaw;

      if (!isFlipped && !isStunned) {
        if (g.def.spit) {
          const keepAwayM = g.def.spit.keepAway * PX_TO_M * 1.1;
          if (g.spitWindup > 0) {
            g.spitWindup -= dt;
            const nose = g.coreGroup.getObjectByName('sneezerNose');
            if (nose) nose.scale.setScalar(1 + Math.sin(nowSec * 30) * 0.3);
            if (g.spitWindup <= 0) {
              if (nose) nose.scale.setScalar(1);
              const start = new THREE.Vector3(g.position.x, g.hitHeight * 0.62, g.position.z);
              const vel = dirToPlayer.clone().multiplyScalar(11.5);
              vel.y = 3.0;
              particles.spawnProjectile(
                {
                  pos: start,
                  vel,
                  isFriendly: false,
                  damage: g.def.spit.damage,
                  blastRadius: 1.2,
                  puddleRadius: g.def.spit.puddleRadius * PX_TO_M * 1.25,
                  puddleMs: g.def.spit.puddleMs,
                  puddleDps: 0,
                  puddleSlow: g.def.spit.puddleSlow,
                },
                0x84cc16,
                0.18,
              );
              g.attackCooldown = 3.0 + Math.random() * 1.1;
            }
          } else {
            if (dist > keepAwayM + 1.2) g.position.addScaledVector(dirToPlayer, speedMps * dt);
            else if (dist < keepAwayM - 1.4) g.position.addScaledVector(dirToPlayer, -speedMps * 0.65 * dt);
            if (g.attackCooldown <= 0 && dist < 13 && hasLineOfSightXZ(g.position.x, g.position.z, playerPos.x, playerPos.z, colliders)) {
              g.spitWindup = g.def.spit.windupMs / 1000;
            }
          }
        } else if (g.def.charge) {
          if (g.chargeTime > 0) {
            g.chargeTime -= dt;
            g.position.addScaledVector(g.chargeDir, g.def.charge.speed * PX_TO_M * 1.2 * dt);
          } else if (g.chargeWindup > 0) {
            g.chargeWindup -= dt;
            const start = new THREE.Vector3(g.position.x, g.hitHeight * 0.55, g.position.z);
            const end = start.clone().addScaledVector(g.chargeDir, 9);
            particles.spawnBeam(start, end, 0xef4444, 0.02, 0.05);
            if (g.chargeWindup <= 0) {
              g.chargeTime = g.def.charge.ms / 1000;
              g.attackCooldown = 3.6;
            }
          } else {
            g.position.addScaledVector(dirToPlayer, speedMps * dt);
            if (g.attackCooldown <= 0 && dist < 10 && hasLineOfSightXZ(g.position.x, g.position.z, playerPos.x, playerPos.z, colliders)) {
              g.chargeDir.copy(dirToPlayer);
              g.chargeWindup = g.def.charge.windupMs / 1000;
            }
          }
        } else {
          g.position.addScaledVector(dirToPlayer, speedMps * dt);
        }
      }

      g.position.addScaledVector(g.velocity, dt);
      g.velocity.multiplyScalar(Math.pow(0.05, dt));

      // Enemy-enemy separation
      for (let j = i - 1; j >= 0; j--) {
        const other = this.enemies[j];
        if (!other.alive || other.breachState !== 'chasing') continue;
        const dx = g.position.x - other.position.x;
        const dz = g.position.z - other.position.z;
        const minD = g.radius + other.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.0001 && d2 < minD * minD) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.45;
          const nx = dx / d;
          const nz = dz / d;
          g.position.x += nx * push;
          g.position.z += nz * push;
          other.position.x -= nx * push;
          other.position.z -= nz * push;
        }
      }

      const prevX = g.position.x;
      const prevZ = g.position.z;
      const hitWall = resolveCircleColliders(g.position, g.radius, colliders);
      if (hitWall) {
        if (g.chargeTime > 0 && g.def.charge) {
          g.chargeTime = 0;
          g.stunUntil = nowSec + g.def.charge.stunMs / 1000;
          particles.spawnBurst(new THREE.Vector3(g.position.x, 1.0, g.position.z), 0xf97316, 10, 0.4);
        } else if (!isFlipped && !isStunned && dist > g.radius + 0.7) {
          const movedSq = (g.position.x - prevX) ** 2 + (g.position.z - prevZ) ** 2;
          if (movedSq < (speedMps * dt * 0.25) ** 2) {
            const side = g.uid % 2 === 0 ? 1 : -1;
            g.position.x += -dirToPlayer.z * side * speedMps * 0.65 * dt;
            g.position.z += dirToPlayer.x * side * speedMps * 0.65 * dt;
            resolveCircleColliders(g.position, g.radius, colliders);
          }
        }
      }

      g.position.y = floorAt(g.position.x, g.position.z);

      g.attackCooldown = Math.max(0, g.attackCooldown - dt);
      if (!isFlipped && !isStunned && !luredToDecoy && g.attackCooldown <= 0) {
        const hitDist = g.radius + 0.62;
        const vertDelta = Math.abs(g.position.y - (playerPos.y - 1.66));
        if (dist <= hitDist && vertDelta < 1.8) {
          const dmg = g.chargeTime > 0 && g.def.charge ? g.def.charge.damage : g.def.contactDamage;
          onPlayerHit(dmg, g.position, false);
          g.attackCooldown = 0.95;
          g.velocity.addScaledVector(dirToPlayer, -2.6);
        }
      }

      this.animateMicrobe(g, dt, false);
    }
  }

  /** Organic skittering cilia, lashing anterior pili, membrane squash-stretch & visceral hit stagger. */
  private animateMicrobe(g: Germ3D, dt: number, tearing: boolean): void {
    g.mesh.position.set(g.position.x, g.position.y, g.position.z);

    // Wriggling cilia / flagella tendrils touching the clinic floor
    for (let t = 0; t < g.tendrils.length; t++) {
      const wave = Math.sin(g.animPhase * 1.45 + t * 1.15);
      g.tendrils[t].rotation.z = wave * 0.34;
      g.tendrils[t].rotation.x = Math.cos(g.animPhase * 1.2 + t) * 0.22;
    }

    // Lashing front pili (whip aggressively when tearing barricade boards!)
    for (let p = 0; p < g.pili.length; p++) {
      const sign = p === 0 ? -1 : 1;
      const lash = Math.sin(g.animPhase * (tearing ? 2.6 : 1.35) + p * Math.PI);
      g.pili[p].rotation.y = sign * (0.18 + lash * (tearing ? 0.48 : 0.2));
      g.pili[p].rotation.x = tearing ? -0.35 + Math.abs(lash) * 0.55 : lash * 0.16;
    }

    // Organic hover/skitter bob + squash-stretch on hit stagger
    const bob = Math.sin(g.animPhase * 1.25) * 0.06;
    g.bodyGroup.position.y = bob;
    const targetPitch = g.staggerTimer > 0 ? -0.38 : tearing ? 0.22 : 0.08;
    g.coreGroup.rotation.x = THREE.MathUtils.lerp(g.coreGroup.rotation.x, targetPitch, Math.min(1, dt * 18));

    const squash = g.staggerTimer > 0 ? 1.16 : 1 + Math.sin(g.animPhase * 1.25) * 0.035;
    const stretch = g.staggerTimer > 0 ? 0.84 : 1 / squash;
    g.coreGroup.scale.set(squash, stretch, squash);
  }

  public clearAll(): void {
    for (const g of this.enemies) {
      this.scene.remove(g.mesh);
    }
    this.enemies.length = 0;
  }
}

export function resolveCircleColliders(pos: THREE.Vector3, radius: number, colliders: BoxCollider[]): boolean {
  let collided = false;
  for (let pass = 0; pass < 2; pass++) {
    let passHit = false;
    for (const c of colliders) {
      if (!c.active) continue;
      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        collided = true;
        passHit = true;
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        } else {
          const penLeft = Math.abs(pos.x - c.minX);
          const penRight = Math.abs(c.maxX - pos.x);
          const penTop = Math.abs(pos.z - c.minZ);
          const penBottom = Math.abs(c.maxZ - pos.z);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) pos.x = c.minX - radius;
          else if (minPen === penRight) pos.x = c.maxX + radius;
          else if (minPen === penTop) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
    if (!passHit) break;
  }
  return collided;
}

export interface ColliderRayHit {
  dist: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/** Fast 2D XZ ray-AABB intersection against active line-of-sight-blocking wall/door colliders. */
export function raycastCollidersXZ(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  colliders: BoxCollider[],
): ColliderRayHit | null {
  const len = Math.hypot(dx, dz);
  if (len < 1e-6 || maxDist <= 0) return null;
  const ux = dx / len;
  const uz = dz / len;

  let best: ColliderRayHit | null = null;
  for (const c of colliders) {
    if (!c.active || !c.blocksLos) continue;
    let tMin = -Infinity;
    let tMax = Infinity;
    let hitXAxis = true;

    if (Math.abs(ux) < 1e-7) {
      if (ox < c.minX || ox > c.maxX) continue;
    } else {
      const invX = 1 / ux;
      let t1 = (c.minX - ox) * invX;
      let t2 = (c.maxX - ox) * invX;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = t1;
      tMax = t2;
      hitXAxis = true;
    }

    if (Math.abs(uz) < 1e-7) {
      if (oz < c.minZ || oz > c.maxZ) continue;
    } else {
      const invZ = 1 / uz;
      let t1 = (c.minZ - oz) * invZ;
      let t2 = (c.maxZ - oz) * invZ;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) {
        tMin = t1;
        hitXAxis = false;
      }
      tMax = Math.min(tMax, t2);
    }

    if (tMin > tMax || tMin <= 0.001 || tMin > maxDist) continue;
    if (!best || tMin < best.dist) {
      best = {
        dist: tMin,
        x: ox + ux * tMin,
        z: oz + uz * tMin,
        nx: hitXAxis ? (ux > 0 ? -1 : 1) : 0,
        nz: hitXAxis ? 0 : (uz > 0 ? -1 : 1),
      };
    }
  }
  return best;
}

/** Fast 2D XZ slab intersection against active wall/door colliders that block line of sight. */
export function hasLineOfSightXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  colliders: BoxCollider[],
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const c of colliders) {
    if (!c.active || !c.blocksLos) continue;
    let tMin = 0;
    let tMax = 1;
    if (Math.abs(dx) < 1e-6) {
      if (ax < c.minX || ax > c.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (c.minX - ax) * inv;
      let t2 = (c.maxX - ax) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }
    if (Math.abs(dz) < 1e-6) {
      if (az < c.minZ || az > c.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (c.minZ - az) * inv;
      let t2 = (c.maxZ - az) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }
    if (tMax >= 0.02 && tMin <= 0.98) return false;
  }
  return true;
}

interface NavNode {
  id: string;
  x: number;
  z: number;
  roomId: string;
}

const NAV_NODES: NavNode[] = [
  { id: 'wait_c', x: 7.6, z: 22.8, roomId: 'waiting' },
  { id: 'wait_w', x: 2.0, z: 22.8, roomId: 'waiting' },
  { id: 'door_amb', x: 3.6, z: 28.0, roomId: 'ambulanceBay' },
  { id: 'amb_c', x: 3.6, z: 32.0, roomId: 'ambulanceBay' },
  { id: 'door_upstairs', x: 0.0, z: 22.8, roomId: 'upstairs' },
  { id: 'stairs_mid', x: -3.2, z: 22.8, roomId: 'upstairs' },
  { id: 'upstairs_c', x: -9.4, z: 22.8, roomId: 'upstairs' },
  { id: 'door_halls', x: 8.0, z: 17.5, roomId: 'halls' },
  { id: 'halls_s', x: 8.0, z: 16.0, roomId: 'halls' },
  { id: 'halls_w', x: 8.0, z: 12.2, roomId: 'halls' },
  { id: 'door_west', x: 6.4, z: 12.2, roomId: 'westWing' },
  { id: 'west_c', x: 3.6, z: 10.5, roomId: 'westWing' },
  { id: 'halls_nw', x: 8.0, z: 8.2, roomId: 'halls' },
  { id: 'halls_n', x: 16.0, z: 8.2, roomId: 'halls' },
  { id: 'halls_e', x: 24.8, z: 12.4, roomId: 'halls' },
  { id: 'halls_se', x: 24.8, z: 16.2, roomId: 'halls' },
  { id: 'door_lab_w', x: 9.6, z: 12.4, roomId: 'lab' },
  { id: 'lab_c', x: 16.4, z: 12.4, roomId: 'lab' },
  { id: 'door_lab_e', x: 23.2, z: 12.4, roomId: 'lab' },
  { id: 'door_examn_w', x: 11.6, z: 6.8, roomId: 'examNorth' },
  { id: 'door_examn_e', x: 19.6, z: 6.8, roomId: 'examNorth' },
  { id: 'examn_c', x: 14.5, z: 4.2, roomId: 'examNorth' },
  { id: 'door_exame_n', x: 26.4, z: 5.4, roomId: 'examEast' },
  { id: 'door_exame_s', x: 26.4, z: 13.6, roomId: 'examEast' },
  { id: 'exame_c', x: 28.2, z: 9.2, roomId: 'examEast' },
  { id: 'door_xray_s', x: 19.0, z: 24.8, roomId: 'xray' },
  { id: 'door_xray_e', x: 24.8, z: 17.5, roomId: 'xray' },
  { id: 'xray_c', x: 23.5, z: 22.8, roomId: 'xray' },
];

const NAV_EDGES: Array<[string, string]> = [
  ['wait_c', 'wait_w'],
  ['wait_c', 'door_amb'],
  ['door_amb', 'amb_c'],
  ['wait_w', 'door_upstairs'],
  ['door_upstairs', 'stairs_mid'],
  ['stairs_mid', 'upstairs_c'],
  ['wait_c', 'door_halls'],
  ['wait_c', 'door_xray_s'],
  ['door_halls', 'halls_s'],
  ['halls_s', 'halls_w'],
  ['halls_w', 'halls_nw'],
  ['halls_w', 'door_west'],
  ['door_west', 'west_c'],
  ['halls_w', 'door_lab_w'],
  ['door_lab_w', 'lab_c'],
  ['lab_c', 'door_lab_e'],
  ['door_lab_e', 'halls_e'],
  ['halls_nw', 'halls_n'],
  ['halls_n', 'door_examn_w'],
  ['halls_n', 'door_examn_e'],
  ['door_examn_w', 'examn_c'],
  ['door_examn_e', 'examn_c'],
  ['halls_n', 'halls_e'],
  ['halls_e', 'halls_se'],
  ['halls_se', 'door_xray_e'],
  ['halls_e', 'door_exame_n'],
  ['halls_e', 'door_exame_s'],
  ['door_exame_n', 'exame_c'],
  ['door_exame_s', 'exame_c'],
  ['door_xray_s', 'xray_c'],
  ['door_xray_e', 'xray_c'],
];

const NAV_ADJ = new Map<string, string[]>();
for (const n of NAV_NODES) NAV_ADJ.set(n.id, []);
for (const [a, b] of NAV_EDGES) {
  NAV_ADJ.get(a)?.push(b);
  NAV_ADJ.get(b)?.push(a);
}

function nearestNavNode(x: number, z: number, unlockedRooms: Set<string>): NavNode {
  let best = NAV_NODES[0];
  let bestD2 = Infinity;
  for (const n of NAV_NODES) {
    if (!unlockedRooms.has(n.roomId)) continue;
    const d2 = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = n;
    }
  }
  return best;
}

function computeClinicPath(
  sx: number,
  sz: number,
  tx: number,
  tz: number,
  unlockedRooms: Set<string>,
): Array<{ x: number; z: number }> {
  const start = nearestNavNode(sx, sz, unlockedRooms);
  const goal = nearestNavNode(tx, tz, unlockedRooms);
  if (start.id === goal.id) return [{ x: tx, z: tz }];

  const parent = new Map<string, string | null>([[start.id, null]]);
  const queue: string[] = [start.id];
  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === goal.id) {
      found = true;
      break;
    }
    for (const nxt of NAV_ADJ.get(cur) ?? []) {
      if (parent.has(nxt)) continue;
      const node = NAV_NODES.find((n) => n.id === nxt);
      if (!node || !unlockedRooms.has(node.roomId)) continue;
      parent.set(nxt, cur);
      queue.push(nxt);
    }
  }
  if (!found) return [{ x: tx, z: tz }];

  const path: Array<{ x: number; z: number }> = [];
  let cur: string | null = goal.id;
  while (cur) {
    const node = NAV_NODES.find((n) => n.id === cur)!;
    path.unshift({ x: node.x, z: node.z });
    cur = parent.get(cur) ?? null;
  }
  path.push({ x: tx, z: tz });
  return path;
}
