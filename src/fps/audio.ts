import type * as THREE from 'three';

/**
 * Tactical Spatial 3D Web Audio synthesizer for EUGENEICKS 3D FPS.
 * Zero external audio files required — HRTF 3D panning, clinic ambience, crisp & offline-ready.
 */
class FpsAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;

  // Subtle Urgent-Care clinic ambient bed
  private ambGain: GainNode | null = null;
  private ambNodes: AudioNode[] = [];
  private ambActive = false;

  // Adaptive procedural synth score
  private musicTimer = 0;
  private musicStep = 0;
  private musicState: 'off' | 'clinic' | 'swarm' | 'boss' | 'exfil' = 'off';

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.noiseBuf = this.buildNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.ambGain && this.ctx) {
      this.ambGain.gain.setTargetAtTime(m || !this.ambActive ? 0.0001 : 0.016, this.ctx.currentTime, 0.08);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /** Sync Web Audio 3D HRTF listener with the player's camera position and look direction. */
  public updateListener(pos: THREE.Vector3, yaw: number, pitch: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;

    const cosP = Math.cos(pitch);
    const fx = -Math.sin(yaw) * cosP;
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * cosP;

    if (listener.positionX && listener.forwardX) {
      listener.positionX.setValueAtTime(pos.x, now);
      listener.positionY.setValueAtTime(pos.y, now);
      listener.positionZ.setValueAtTime(pos.z, now);
      listener.forwardX.setValueAtTime(fx, now);
      listener.forwardY.setValueAtTime(fy, now);
      listener.forwardZ.setValueAtTime(fz, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    } else if (typeof listener.setPosition === 'function' && typeof listener.setOrientation === 'function') {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  private createSpatialPanner(
    ctx: AudioContext,
    worldPos: THREE.Vector3,
    refDistance = 3.2,
    maxDistance = 28,
  ): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1.45;
    const now = ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, now);
      panner.positionY.setValueAtTime(worldPos.y + 0.8, now);
      panner.positionZ.setValueAtTime(worldPos.z, now);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(worldPos.x, worldPos.y + 0.8, worldPos.z);
    }
    panner.connect(ctx.destination);
    return panner;
  }

  /** Subtle Urgent-Care fluorescent hum + HVAC airbed during active shift. */
  public setAmbienceActive(active: boolean): void {
    this.ambActive = active;
    if (!active) {
      if (this.ambGain && this.ctx) {
        this.ambGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
      }
      return;
    }
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;

    if (!this.ambGain) {
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.connect(ctx.destination);
      this.ambGain = master;

      // Soft 120Hz fluorescent ballast hum
      const hum = ctx.createOscillator();
      hum.type = 'sine';
      hum.frequency.setValueAtTime(118, ctx.currentTime);
      const humGain = ctx.createGain();
      humGain.gain.setValueAtTime(0.35, ctx.currentTime);
      hum.connect(humGain).connect(master);
      hum.start();

      // Soft filtered HVAC airflow
      const air = ctx.createBufferSource();
      air.buffer = this.noiseBuf;
      air.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(280, ctx.currentTime);
      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.65, ctx.currentTime);
      air.connect(lp).connect(airGain).connect(master);
      air.start();

      this.ambNodes = [hum, humGain, air, lp, airGain, master];
    }

    this.ambGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.016, ctx.currentTime, 0.25);
  }

  /** Directional 3D microbe growl/hiss so players hear nearby threats in stereo/HRTF. */
  public playSpatialGermGrowl(worldPos: THREE.Vector3, isBoss = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const panner = this.createSpatialPanner(ctx, worldPos, isBoss ? 6.5 : 3.2, isBoss ? 38 : 22);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isBoss ? 'sawtooth' : 'triangle';
    const baseFreq = isBoss ? 92 : 165 + Math.random() * 90;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (isBoss ? 0.52 : 0.65), now + (isBoss ? 0.42 : 0.22));
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isBoss ? 0.22 : 0.13, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isBoss ? 0.45 : 0.24));
    osc.connect(g).connect(panner);
    osc.start(now);
    osc.stop(now + (isBoss ? 0.48 : 0.26));

    // Bio-hiss breath layer
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isBoss ? 950 : 1900, now);
    bp.Q.value = 3.2;
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(isBoss ? 0.14 : 0.07, now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    hiss.connect(bp).connect(hg).connect(panner);
    hiss.start(now);
    hiss.stop(now + 0.22);
  }

  /** 3D positional gel blast or mucus impact. */
  public playSpatialExplosion(worldPos: THREE.Vector3, isFriendly = true): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const panner = this.createSpatialPanner(ctx, worldPos, 4.5, 32);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFriendly ? 160 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g).connect(panner);
    osc.start(now);
    osc.stop(now + 0.32);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isFriendly ? 1400 : 750, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(lp).connect(ng).connect(panner);
    src.start(now);
    src.stop(now + 0.26);
  }

  /** Directional 3D beacon chime when a power-up drops in the clinic. */
  public playSpatialPowerUpSpawn(worldPos: THREE.Vector3): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const panner = this.createSpatialPanner(ctx, worldPos, 5.0, 34);
    [659.25, 987.77].forEach((freq, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g).connect(panner);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  /** Soft tactical sneaker-on-clinic-tile footstep. */
  public playFootstep(sprinting = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(sprinting ? 480 : 360, now);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.055 : 0.032, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  /** Classic Call of Duty crisp hitmarker tick (and deeper kill confirm). */
  public playHitmarker(kill = false, crit = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(kill ? 2200 : crit ? 1850 : 1450, now);
    osc.frequency.exponentialRampToValueAtTime(kill ? 680 : 420, now + (kill ? 0.075 : 0.045));
    gain.gain.setValueAtTime(kill ? 0.24 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (kill ? 0.08 : 0.05));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    if (crit) {
      // Metallic crunch: two inharmonic square partials over the normal tick.
      for (const freq of [3130, 4370]) {
        const ping = ctx.createOscillator();
        const pGain = ctx.createGain();
        ping.type = 'square';
        ping.frequency.setValueAtTime(freq, now);
        ping.frequency.exponentialRampToValueAtTime(freq * 0.55, now + 0.06);
        pGain.gain.setValueAtTime(0.07, now);
        pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        ping.connect(pGain).connect(ctx.destination);
        ping.start(now);
        ping.stop(now + 0.08);
      }
    }

    if (kill) {
      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(170, now);
      sub.frequency.exponentialRampToValueAtTime(48, now + 0.12);
      sGain.gain.setValueAtTime(0.28, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      sub.connect(sGain).connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.14);
    }
  }

  /** Distinct weapon firing SFX per disinfection tool, with Pack-a-Punch harmonic layer for Tier 1/2. */
  public playWeaponFire(weaponId: string, tier = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;

    if (tier >= 1) {
      const pap = ctx.createOscillator();
      const pg = ctx.createGain();
      pap.type = tier >= 2 ? 'sawtooth' : 'triangle';
      pap.frequency.setValueAtTime(tier >= 2 ? 1280 : 940, now);
      pap.frequency.exponentialRampToValueAtTime(tier >= 2 ? 280 : 340, now + 0.1);
      pg.gain.setValueAtTime(tier >= 2 ? 0.1 : 0.06, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      pap.connect(pg).connect(ctx.destination);
      pap.start(now);
      pap.stop(now + 0.12);
    }

    if (weaponId === 'arcRailgun') {
      // Violet crack, sub thump, then a slow pressurized vent hiss
      const crack = ctx.createOscillator();
      const cg = ctx.createGain();
      crack.type = 'sawtooth';
      crack.frequency.setValueAtTime(2400, now);
      crack.frequency.exponentialRampToValueAtTime(90, now + 0.2);
      cg.gain.setValueAtTime(0.2, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      crack.connect(cg).connect(ctx.destination);
      crack.start(now);
      crack.stop(now + 0.23);
      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.frequency.setValueAtTime(130, now);
      thump.frequency.exponentialRampToValueAtTime(38, now + 0.24);
      tg.gain.setValueAtTime(0.32, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      thump.connect(tg).connect(ctx.destination);
      thump.start(now);
      thump.stop(now + 0.27);
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noiseBuf;
      hiss.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.001, now + 0.16);
      hg.gain.linearRampToValueAtTime(0.09, now + 0.24);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      hiss.connect(hp).connect(hg).connect(ctx.destination);
      hiss.start(now + 0.16);
      hiss.stop(now + 0.76);
      return;
    }

    if (weaponId === 'uvWand' || weaponId === 'ionizer9000') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(weaponId === 'ionizer9000' ? 980 : 720, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    if (weaponId === 'defib') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, now);
      bp.Q.value = 2.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.23);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.2);
      og.gain.setValueAtTime(0.22, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
      return;
    }

    if (weaponId === 'gelLauncher') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
      g.gain.setValueAtTime(0.3, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const isFogger = weaponId === 'lysolFogger';
    const isBleach = weaponId === 'bleachSoaker';
    filter.frequency.setValueAtTime(isFogger ? 1200 : isBleach ? 950 : 3200, now);
    filter.frequency.exponentialRampToValueAtTime(isFogger ? 600 : 1800, now + (isFogger ? 0.16 : 0.08));
    filter.Q.value = isBleach ? 1.8 : 1.1;

    const g = ctx.createGain();
    g.gain.setValueAtTime(isFogger ? 0.24 : isBleach ? 0.2 : 0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isFogger ? 0.17 : 0.09));
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + (isFogger ? 0.18 : 0.1));

    const punch = ctx.createOscillator();
    const pg = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(isBleach ? 240 : 340, now);
    punch.frequency.exponentialRampToValueAtTime(80, now + 0.04);
    pg.gain.setValueAtTime(0.14, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    punch.connect(pg).connect(ctx.destination);
    punch.start(now);
    punch.stop(now + 0.05);
  }

  public playCanisterHiss(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.9), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 3200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }

  public playReload(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.16;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260 + i * 75, t);
      osc.frequency.exponentialRampToValueAtTime(420 + i * 90, t + 0.09);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.11);
    }
  }

  public playSlide(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;

    // Linoleum tactical slide swoosh
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.42);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.46);

    // Subtle low-end knee drop thump
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(115, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.12);
    tg.gain.setValueAtTime(0.18, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thump.connect(tg).connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.14);
  }

  public playDoorUnlock(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [880, 1318.5, 1760];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** Eerie CoD Zombies–inspired medical synth round-start sting. */
  public playRoundStart(isBoss = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = isBoss ? [110, 155.56, 207.65] : [146.83, 220, 261.63];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isBoss ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      g.gain.setValueAtTime(0.001, now + i * 0.12);
      g.gain.linearRampToValueAtTime(0.12, now + i * 0.12 + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + 1.55);
    });
  }

  public playSinusPurge(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.45);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playPlayerDamage(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Shimmering CoD Zombies power-up pickup fanfare. */
  public playPowerUp(isNuke = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isNuke ? [220, 329.63, 440, 659.25] : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isNuke ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
    if (isNuke) {
      const boom = ctx.createOscillator();
      const bg = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(140, now);
      boom.frequency.exponentialRampToValueAtTime(32, now + 0.72);
      bg.gain.setValueAtTime(0.32, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      boom.connect(bg).connect(ctx.destination);
      boom.start(now);
      boom.stop(now + 0.78);
    }
  }

  /** Upbeat retro vending-machine Perk-a-Cola jingle! */
  public playPerkJingle(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [392, 493.88, 587.33, 783.99, 659.25, 783.99];
    melody.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Spatialized wood-crack / thud when a germ tears a barricade plank off a window. */
  public playBoardRip(worldPos: THREE.Vector3): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const panner = this.createSpatialPanner(ctx, worldPos, 4.5, 28);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp).connect(g).connect(panner);
    src.start(now);
    src.stop(now + 0.18);

    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    tg.gain.setValueAtTime(0.24, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    thud.connect(tg).connect(panner);
    thud.start(now);
    thud.stop(now + 0.16);
  }

  /** Crisp plank-slam / hammer thump when rebuilding a barricade window. */
  public playBoardRepair(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.11);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    const chime = ctx.createOscillator();
    const cg = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(1180, now + 0.05);
    cg.gain.setValueAtTime(0.08, now + 0.05);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    chime.connect(cg).connect(ctx.destination);
    chime.start(now + 0.05);
    chime.stop(now + 0.19);
  }

  /** Crisp CoD wall-buy chalk weapon purchase sound. */
  public playWallBuy(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Classic CoD Zombies Mystery Crate rising roulette music-box jingle. */
  public playCrateRoll(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [330, 392, 493.88, 587.33, 659.25, 587.33, 783.99, 987.77, 1174.66];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.2;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /** Two-tone clinic klaxon that spans the 1.5s boss entrance. */
  public playBossAlarm(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.375;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 392 : 294, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.03);
      g.gain.setValueAtTime(0.085, t + 0.28);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.37);
    }
  }

  /** Eerie biohazard outbreak siren sting for Viral Swarm rounds. */
  public playSwarmStart(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.45;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(460, t + 0.22);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.42);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.43);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.44);
    }
  }

  /** Heavy breaker clunk + rising clinical power-up turbine chord. */
  public playPowerOn(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sweep = ctx.createOscillator();
    const sg = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(68, now);
    sweep.frequency.exponentialRampToValueAtTime(440, now + 0.72);
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    sweep.connect(sg).connect(ctx.destination);
    sweep.start(now);
    sweep.stop(now + 0.88);

    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + 0.28 + i * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  /** High-voltage UV-C / X-Ray clinic trap activation buzz. */
  public playTrapActivate(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.25);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.6);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.68);
  }

  /** Spatialized rhythmic lure ping emitted by a thrown Sanitizer Decoy canister. */
  public playDecoyChime(worldPos: THREE.Vector3, pitchBoost = 1.0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const panner = this.createSpatialPanner(ctx, worldPos, 4.0, 28);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880 * pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(1320 * pitchBoost, now + 0.1);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(panner);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Crisp spatial laser zap from the hovering Clinic Scribe Drone. */
  public playScribeZap(worldPos: THREE.Vector3): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const panner = this.createSpatialPanner(ctx, worldPos, 4.0, 24);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(panner);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Resonant harmonic chime for each Clinic Lockdown Easter Egg switch (1..3). */
  public playEasterEggSwitch(step: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = step >= 3
      ? [440, 554.37, 659.25, 880, 1108.73, 1318.5]
      : [440 * Math.pow(1.2, step - 1), 659.25 * Math.pow(1.2, step - 1)];
    notes.forEach((freq, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  /** Crisp sanitizing-wipe melee swoosh + visceral impact thud. */
  public playMeleeWipe(hit = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.exponentialRampToValueAtTime(2600, now + 0.06);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.16);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.18);

    if (hit) {
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(190, now + 0.02);
      thud.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      tg.gain.setValueAtTime(0.32, now + 0.02);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      thud.connect(tg).connect(ctx.destination);
      thud.start(now + 0.02);
      thud.stop(now + 0.16);
    }
  }

  public playTractorBeam(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(138, now);
    osc.frequency.linearRampToValueAtTime(112, now + 0.25);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playShieldAdapt(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const t = now + i * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /** Ascending harmonic chime for rapid multi-kill medals. */
  public playMedalChime(tier: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = 523.25 * Math.pow(1.12, Math.min(4, Math.max(0, tier - 2)));
    [base, base * 1.25, base * 1.5].forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Crisp mechanical tactical flashlight switch click. */
  public playFlashlightClick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1600, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.025);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /** Subtle dual lub-dub low-HP heartbeat pulse. */
  public playHeartbeat(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.22].forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 58 : 48, t);
      osc.frequency.exponentialRampToValueAtTime(32, t + 0.14);
      g.gain.setValueAtTime(idx === 0 ? 0.2 : 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /** Dramatic Last Stand downed sub-drop + brief tinnitus tone. */
  public playDowned(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(130, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.45);
    sg.gain.setValueAtTime(0.3, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.5);

    const ring = ctx.createOscillator();
    const rg = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(1850, now);
    rg.gain.setValueAtTime(0.06, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    ring.connect(rg).connect(ctx.destination);
    ring.start(now);
    ring.stop(now + 0.3);
  }

  /** Epi-Revive syringe injection hiss + ascending triad chime. */
  public playSelfRevive(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(hp).connect(ng).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.17);
    }
    [440, 554.37, 659.25].forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Two-tone EMS dispatch chirp + radio squelch when calling Ambulance Exfil. */
  public playExfilRadio(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [980, 1320].forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now + 0.22);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.1, now + 0.22);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      src.connect(bp).connect(ng).connect(ctx.destination);
      src.start(now + 0.22);
      src.stop(now + 0.35);
    }
  }

  /** Chemical ammo mod proc SFX: Cryo crystalline shimmer, Bio-Shock zap, or Chlorine sizzle. */
  public playAmmoModProc(mod: 'cryo' | 'shock' | 'burn'): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (mod === 'cryo') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2400, now);
      osc.frequency.exponentialRampToValueAtTime(3600, now + 0.11);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (mod === 'shock') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.11);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, now);
      bp.Q.value = 1.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.13);
    }
  }

  /** Soft low-pass landing thud after jumping or dropping down. */
  public playLandThud(intensity = 1): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    g.gain.setValueAtTime(Math.min(0.16, 0.08 * intensity), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Adaptive procedural Web Audio step-sequenced clinic tension / swarm / boss / exfil score. */
  public updateMusic(dt: number, state: 'off' | 'clinic' | 'swarm' | 'boss' | 'exfil'): void {
    if (state !== this.musicState) {
      this.musicState = state;
      this.musicTimer = 0;
    }
    if (state === 'off' || this.muted || !this.ctx || this.ctx.state !== 'running') return;

    const stepSec = state === 'exfil' ? 0.195 : state === 'swarm' ? 0.234 : state === 'boss' ? 0.258 : 0.319;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer += stepSec;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const step = this.musicStep % 16;
    this.musicStep++;

    const clinicBass = [73.42, 0, 73.42, 0, 87.31, 0, 82.41, 0, 73.42, 0, 98.0, 0, 65.41, 0, 69.3, 0];
    const swarmBass = [73.42, 73.42, 146.83, 73.42, 87.31, 87.31, 174.61, 87.31, 65.41, 65.41, 130.81, 65.41, 82.41, 82.41, 164.81, 82.41];
    const bossBass = [61.74, 0, 61.74, 92.5, 65.41, 0, 73.42, 0, 58.27, 0, 58.27, 87.31, 73.42, 65.41, 61.74, 0];

    const exfilBass = [82.41, 82.41, 164.81, 82.41, 98.0, 98.0, 196.0, 98.0, 110.0, 110.0, 220.0, 110.0, 98.0, 123.47, 146.83, 164.81];
    const bassFreq = state === 'exfil' ? exfilBass[step] : state === 'boss' ? bossBass[step] : state === 'swarm' ? swarmBass[step] : clinicBass[step];
    if (bassFreq > 0) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = state === 'clinic' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, now);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(state === 'exfil' ? 680 : state === 'clinic' ? 280 : state === 'swarm' ? 540 : 480, now);
      const peak = state === 'exfil' ? 0.056 : state === 'clinic' ? 0.036 : 0.048;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + stepSec * 0.85);
      osc.connect(lp).connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + stepSec * 0.9);
    }

    if (step % 4 === 0 || (state === 'boss' && step % 2 === 1) || (state === 'exfil' && step % 2 === 0)) {
      const leadNotes = state === 'exfil' ? [329.63, 392.0, 493.88, 659.25] : state === 'boss' ? [246.94, 293.66, 369.99, 329.63] : [293.66, 349.23, 440.0, 392.0];
      const leadFreq = leadNotes[(step >> 2) % leadNotes.length];
      const lead = ctx.createOscillator();
      const lg = ctx.createGain();
      lead.type = state === 'boss' ? 'triangle' : 'sine';
      lead.frequency.setValueAtTime(leadFreq, now);
      lg.gain.setValueAtTime(0.001, now);
      lg.gain.linearRampToValueAtTime(state === 'clinic' ? 0.018 : 0.028, now + 0.02);
      lg.gain.exponentialRampToValueAtTime(0.001, now + stepSec * 1.4);
      lead.connect(lg).connect(ctx.destination);
      lead.start(now);
      lead.stop(now + stepSec * 1.45);
    }
  }

  public dispose(): void {
    this.setAmbienceActive(false);
    this.ambNodes.length = 0;
    this.ambGain = null;
  }
}

export const fpsAudio = new FpsAudio();
