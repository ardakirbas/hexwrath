import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  ESSENCE_MAP,
  SPELL_FORM_MAP,
  canPairEssences,
  createDefaultSave,
  loadRunSave,
  saveRunSave,
  clearRunSave,
  type CraftedSpell,
  type RunSaveData,
} from './data';
import { buildArena, type ArenaContext, type ThrowableProp } from './arena';
import {
  applyKnockbackToRagdoll,
  createRagdollEnemy,
  disposeRagdollEnemy,
  syncRagdollVisuals,
  type RagdollEnemy,
} from './ragdoll';
import { SoundEngine } from './sound';

export interface FloatingTextEvent {
  x: number;
  y: number;
  text: string;
  color: string;
  big?: boolean;
}

export interface RewardOption {
  id: string;
  title: string;
  desc: string;
  accent: string;
  apply: () => void;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  floor: number;
  room: number;
  loopCount: number;
  enemiesAlive: number;
  kills: number;
  leftCooldownRatio: number;
  rightCooldownRatio: number;
  defenseCooldownRatio: number;
  blocking: boolean;
  canGrab: boolean;
  isHolding: boolean;
  bannerText: string;
  damageFlash: number;
  hitMarker: number;
  gameOver: boolean;
  rewardChoices: RewardOption[] | null;
  leftHand: CraftedSpell;
  rightHand: CraftedSpell;
  wheelBroken: boolean;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  spell: CraftedSpell;
  life: number;
  bouncesLeft: number;
  canSplit: boolean;
  hitEnemyIds: Set<number>;
}

interface EnemyOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  reflected: boolean;
}

interface TotemEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  spell: CraftedSpell;
  life: number;
  pulseTimer: number;
}

interface BeamVfx {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface DelayedPulse {
  pos: THREE.Vector3;
  timer: number;
  maxTimer: number;
  radius: number;
  spell: CraftedSpell;
  mesh: THREE.Mesh;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface RingVfx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

export class HexwrathEngine {
  private container: HTMLElement;
  private onHud: (snap: HudSnapshot) => void;
  private onFloatText: (evt: FloatingTextEvent) => void;
  private sound = new SoundEngine();

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.1, 90);
  private renderer!: THREE.WebGLRenderer;
  private world!: RAPIER.World;
  private arena!: ArenaContext;

  private enemies: RagdollEnemy[] = [];
  private projectiles: Projectile[] = [];
  private enemyOrbs: EnemyOrb[] = [];
  private totems: TotemEntity[] = [];
  private beams: BeamVfx[] = [];
  private pulses: DelayedPulse[] = [];
  private particles: Particle[] = [];
  private rings: RingVfx[] = [];

  // Viewmodel hands & shield
  private leftHandGroup = new THREE.Group();
  private rightHandGroup = new THREE.Group();
  private leftGlowMat = new THREE.MeshBasicMaterial({ color: 0x5ef2ff });
  private rightGlowMat = new THREE.MeshBasicMaterial({ color: 0xff6429 });
  private leftRuneOrb!: THREE.Mesh;
  private rightRuneOrb!: THREE.Mesh;
  private blockShieldMesh!: THREE.Mesh;
  private flashLight!: THREE.PointLight;
  private flashLightTimer = 0;

  private leftRecoil = 0;
  private rightRecoil = 0;
  private blockVisual = 0;

  // Player state
  private playerPos = new THREE.Vector3(0, 1.72, 9.5);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private moveX = 0;
  private moveY = 0;
  private bobPhase = 0;

  // Combat & juice state
  private leftCd = 0;
  private leftCdMax = 0.45;
  private rightCd = 0;
  private rightCdMax = 0.56;
  private bashCd = 0;
  private bashTimer = 0;
  private bashDir = new THREE.Vector3();
  private blocking = false;
  private parryWindow = 0;
  private heldProp: ThrowableProp | null = null;

  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private damageFlash = 0;
  private hitMarker = 0;
  private bannerText = '';
  private bannerTimer = 0;

  private save: RunSaveData = createDefaultSave();
  private rewardChoices: RewardOption[] | null = null;
  private roomClearDelay = 0;
  private running = false;
  private paused = false;
  private gameOver = false;
  private rafId = 0;
  private lastTime = 0;
  private hudThrottle = 0;

  private sharedParticleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private sharedRingGeo = new THREE.RingGeometry(0.62, 1.0, 28);

  constructor(
    container: HTMLElement,
    onHud: (snap: HudSnapshot) => void,
    onFloatText: (evt: FloatingTextEvent) => void
  ) {
    this.container = container;
    this.onHud = onHud;
    this.onFloatText = onFloatText;
  }

  async init(): Promise<void> {
    await RAPIER.init();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight
    );
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.container.appendChild(this.renderer.domElement);

    this.camera.aspect = (this.container.clientWidth || 16) / (this.container.clientHeight || 9);
    this.camera.updateProjectionMatrix();
    this.scene.add(this.camera);

    this.flashLight = new THREE.PointLight(0xff9b38, 0, 18, 1.5);
    this.scene.add(this.flashLight);

    this.buildHandViewmodels();

    this.world = new RAPIER.World({ x: 0, y: -19.5, z: 0 });
    this.arena = buildArena(this.scene, RAPIER, this.world);

    window.addEventListener('resize', this.handleResize);
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildHandViewmodels(): void {
    const gauntletMat = new THREE.MeshStandardMaterial({
      color: 0x2a2533,
      roughness: 0.42,
      metalness: 0.78,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x80603b,
      roughness: 0.36,
      metalness: 0.85,
    });

    const createGauntlet = (glowMat: THREE.MeshBasicMaterial, side: number): { group: THREE.Group; orb: THREE.Mesh } => {
      const g = new THREE.Group();
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.16, 0.56), gauntletMat);
      forearm.position.set(0, 0, -0.1);
      g.add(forearm);

      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.19, 0.1), bronzeMat);
      cuff.position.set(0, 0, -0.02);
      g.add(cuff);

      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.19, 0.15), bronzeMat);
      knuckle.position.set(0, 0.01, -0.39);
      g.add(knuckle);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.32), glowMat);
      plate.position.set(0, 0.088, -0.2);
      g.add(plate);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowMat);
      orb.position.set(0, 0.18, -0.32);
      g.add(orb);

      g.position.set(side * 0.48, -0.36, -0.68);
      return { group: g, orb };
    };

    const left = createGauntlet(this.leftGlowMat, -1);
    const right = createGauntlet(this.rightGlowMat, 1);
    this.leftHandGroup = left.group;
    this.rightHandGroup = right.group;
    this.leftRuneOrb = left.orb;
    this.rightRuneOrb = right.orb;

    // Glowing arcane ward shield on block/parry
    this.blockShieldMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.34, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffd97d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      })
    );
    this.blockShieldMesh.position.set(-0.08, -0.06, -0.78);
    this.camera.add(this.blockShieldMesh);

    this.camera.add(this.leftHandGroup);
    this.camera.add(this.rightHandGroup);
  }

  private syncHandColors(): void {
    this.leftGlowMat.color.set(ESSENCE_MAP[this.save.leftHand.essence].color);
    this.rightGlowMat.color.set(ESSENCE_MAP[this.save.rightHand.essence].color);
  }

  startNewRun(): void {
    this.sound.unlock();
    clearRunSave();
    this.save = createDefaultSave();
    this.beginRunState();
    this.showBanner(`FLOOR ${this.save.floor} · ROOM ${this.save.room}`, 2.1);
  }

  resumeRun(): boolean {
    this.sound.unlock();
    const saved = loadRunSave();
    if (!saved) {
      this.startNewRun();
      return false;
    }
    this.save = saved;
    this.beginRunState();
    this.showBanner(`DEVAM · FLOOR ${this.save.floor} ROOM ${this.save.room}`, 2.1);
    return true;
  }

  private beginRunState(): void {
    this.clearCombatEntities();
    this.playerPos.set(0, 1.72, 9.5);
    this.playerVel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.heldProp = null;
    this.rewardChoices = null;
    this.gameOver = false;
    this.paused = false;
    this.running = true;
    this.roomClearDelay = 0;
    this.syncHandColors();
    this.spawnRoomEnemies();
    saveRunSave(this.save);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  getSaveSnapshot(): RunSaveData {
    return structuredClone(this.save);
  }

  pickReward(id: string): void {
    if (!this.rewardChoices) return;
    const found = this.rewardChoices.find((r) => r.id === id);
    if (!found) return;
    found.apply();
    this.rewardChoices = null;
    this.paused = false;
    this.advanceToNextRoom();
  }

  tryEquipSpell(hand: 'left' | 'right', next: CraftedSpell): { ok: boolean; reason?: string } {
    const other = hand === 'left' ? this.save.rightHand : this.save.leftHand;
    if (!canPairEssences(next.essence, other.essence, this.save.wheelBroken)) {
      return {
        ok: false,
        reason: `${ESSENCE_MAP[next.essence].nameTr} ile ${ESSENCE_MAP[other.essence].nameTr} dairede uyumsuz!`,
      };
    }
    if (hand === 'left') {
      this.save.leftHand = { ...next };
    } else {
      this.save.rightHand = { ...next };
    }
    this.syncHandColors();
    saveRunSave(this.save);
    return { ok: true };
  }

  toggleBreakWheel(): void {
    this.save.wheelBroken = !this.save.wheelBroken;
    this.showBanner(this.save.wheelBroken ? 'LANET: DAİRE KIRILDI' : 'DAİRE YENİDEN MÜHÜRLENDİ', 1.6);
    saveRunSave(this.save);
  }

  setMoveInput(x: number, y: number): void {
    this.moveX = Math.max(-1, Math.min(1, x));
    this.moveY = Math.max(-1, Math.min(1, y));
  }

  addLookDelta(dx: number, dy: number): void {
    if (!this.running || this.paused || this.gameOver) return;
    this.yaw -= dx * 0.0046;
    this.pitch = Math.max(-0.82, Math.min(0.75, this.pitch - dy * 0.0038));
  }

  triggerDefenseDown(): void {
    this.sound.unlock();
    if (!this.running || this.paused || this.gameOver) return;
    if (this.moveY > 0.35 && this.bashCd <= 0) {
      this.bashTimer = 0.22;
      this.bashCd = 1.15;
      this.bashDir.copy(this.getForwardXZ());
      this.sound.playBash();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
      this.showBanner('AĞIR ATILMA!', 0.6);
    } else {
      this.blocking = true;
      this.parryWindow = 0.32;
    }
  }

  triggerDefenseUp(): void {
    this.blocking = false;
  }

  interactThrowable(): void {
    this.sound.unlock();
    if (!this.running || this.paused || this.gameOver) return;

    if (this.heldProp) {
      const p = this.heldProp;
      p.held = false;
      p.thrownTimer = 2.4;
      const dir = this.getAimDirection(true);
      p.body.setGravityScale(1, true);
      p.body.setLinvel({ x: dir.x * 24, y: dir.y * 20 + 2.5, z: dir.z * 24 }, true);
      p.body.setAngvel({ x: 7, y: 4, z: 3 }, true);
      this.heldProp = null;
      this.sound.playThrow();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
      return;
    }

    const target = this.findNearestGrabbable();
    if (target) {
      target.held = true;
      target.body.setGravityScale(0, true);
      this.heldProp = target;
      this.sound.playGrab();
    }
  }

  private findNearestGrabbable(): ThrowableProp | null {
    let best: ThrowableProp | null = null;
    let bestDist = 4.8;
    for (const p of this.arena.throwables) {
      if (p.held) continue;
      const t = p.body.translation();
      const d = Math.hypot(t.x - this.playerPos.x, t.y - this.playerPos.y, t.z - this.playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  castHand(hand: 'left' | 'right'): void {
    this.sound.unlock();
    if (!this.running || this.paused || this.gameOver) return;
    if (hand === 'left' && this.leftCd > 0) return;
    if (hand === 'right' && this.rightCd > 0) return;

    const spell = hand === 'left' ? this.save.leftHand : this.save.rightHand;
    const form = SPELL_FORM_MAP[spell.form];
    const cd = spell.seal === 'heavyMass' ? form.cooldown * 1.15 : form.cooldown;

    if (hand === 'left') {
      this.leftCd = cd;
      this.leftCdMax = cd;
      this.leftRecoil = 1;
    } else {
      this.rightCd = cd;
      this.rightCdMax = cd;
      this.rightRecoil = 1;
    }

    this.sound.playCast(spell.essence, spell.form);
    const dir = this.getAimDirection(true);
    const sideOffset = hand === 'left' ? -0.34 : 0.34;
    const rightVec = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const spawnPos = this.playerPos
      .clone()
      .addScaledVector(rightVec, sideOffset)
      .addScaledVector(dir, 0.95)
      .add(new THREE.Vector3(0, -0.14, 0));

    this.triggerFlashLight(spawnPos, ESSENCE_MAP[spell.essence].emissive, 14, 0.11);

    if (form.id === 'heavyFist') {
      this.performMeleeStrike(spell, dir, false);
      return;
    }
    if (form.id === 'cleaveScythe') {
      this.performMeleeStrike(spell, dir, true);
      return;
    }
    if (form.id === 'shockwave') {
      this.performShockwave(spell, this.playerPos.clone().add(new THREE.Vector3(0, -0.95, 0)), dir);
      return;
    }
    if (form.id === 'totem') {
      this.plantTotem(spell, dir);
      return;
    }

    this.spawnProjectile(spell, spawnPos, dir, spell.seal === 'split');
  }

  private spawnProjectile(spell: CraftedSpell, spawnPos: THREE.Vector3, dir: THREE.Vector3, canSplit: boolean): void {
    const form = SPELL_FORM_MAP[spell.form];
    const isOrb = form.id === 'heavyOrb';
    const isHeavy = spell.seal === 'heavyMass';
    const radius = isOrb ? (isHeavy ? 0.44 : 0.3) : 0.16;
    const speed = isOrb ? (isHeavy ? 22 : 28) : 44;
    const essenceDef = ESSENCE_MAP[spell.essence];

    const geo = isOrb ? new THREE.IcosahedronGeometry(radius, 1) : new THREE.ConeGeometry(radius * 0.9, 1.5, 7);
    const mat = new THREE.MeshBasicMaterial({ color: essenceDef.emissive });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(spawnPos);
    if (!isOrb) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    }
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: spawnPos.clone(),
      vel: dir.clone().multiplyScalar(speed),
      radius,
      spell: { ...spell },
      life: 2.6,
      bouncesLeft: spell.seal === 'ricochet' ? 3 : 0,
      canSplit,
      hitEnemyIds: new Set(),
    });
    this.shakeIntensity = Math.max(this.shakeIntensity, isOrb ? 0.13 : 0.05);
  }

  private plantTotem(spell: CraftedSpell, dir: THREE.Vector3): void {
    const target = this.playerPos.clone().addScaledVector(new THREE.Vector3(dir.x, 0, dir.z).normalize(), 4.2);
    const bound = this.arena.halfSize - 1.5;
    target.x = Math.max(-bound, Math.min(bound, target.x));
    target.z = Math.max(-bound, Math.min(bound, target.z));
    target.y = 0;

    const g = new THREE.Group();
    const color = ESSENCE_MAP[spell.essence].emissive;
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.32, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x262030, roughness: 0.45, metalness: 0.72 })
    );
    pillar.position.y = 1.1;
    g.add(pillar);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color })
    );
    crystal.position.y = 2.45;
    g.add(crystal);

    g.position.copy(target);
    this.scene.add(g);
    this.totems.push({ mesh: g, pos: target, spell: { ...spell }, life: 5.8, pulseTimer: 0.25 });
    this.spawnRing(target.clone().add(new THREE.Vector3(0, 0.12, 0)), color, 4.0, 0.32);
    this.showBanner('RÜN TOTEMİ', 0.7);
  }

  private performMeleeStrike(spell: CraftedSpell, dir: THREE.Vector3, isScythe: boolean): void {
    const form = SPELL_FORM_MAP[spell.form];
    const isHeavy = spell.seal === 'heavyMass';
    const range = isScythe ? 5.6 : isHeavy ? 4.8 : 4.2;
    const minDot = isScythe ? -0.15 : 0.28;
    const origin = this.playerPos.clone();
    const essenceColor = ESSENCE_MAP[spell.essence].emissive;

    this.spawnRing(
      origin.clone().addScaledVector(dir, isScythe ? 2.6 : 2.1),
      essenceColor,
      isScythe ? 4.2 : isHeavy ? 3.2 : 2.4,
      isScythe ? 0.3 : 0.22,
      isScythe ? undefined : dir
    );
    this.triggerFlashLight(origin.clone().addScaledVector(dir, 2.2), essenceColor, 20, 0.14);
    this.shakeIntensity = Math.max(this.shakeIntensity, isScythe ? 0.2 : 0.26);

    let hitAny = false;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const t = enemy.torso.body.translation();
      const toEnemy = new THREE.Vector3(t.x - origin.x, t.y - origin.y, t.z - origin.z);
      const dist = toEnemy.length();
      if (dist > range) continue;
      const n = toEnemy.clone().normalize();
      if (n.dot(dir) < minDot) continue;

      hitAny = true;
      const speed = form.baseForce * this.save.forceMult * (isHeavy ? 1.35 : 1.0);
      const pushDir = spell.seal === 'gravityPull' ? n.multiplyScalar(-1) : n;
      this.applySpellHit(
        enemy,
        spell,
        form.baseDamage * this.save.damageMult * (isHeavy ? 1.3 : 1),
        pushDir,
        speed
      );
    }

    if (hitAny) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
      this.sound.playImpact(1.4);
    }
  }

  private performShockwave(spell: CraftedSpell, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const isHeavy = spell.seal === 'heavyMass';
    const isPull = spell.seal === 'gravityPull';
    const radius = isHeavy ? 9.8 : 8.0;
    const essenceColor = ESSENCE_MAP[spell.essence].emissive;

    this.spawnRing(origin.clone().add(new THREE.Vector3(0, 0.15, 0)), essenceColor, radius, 0.42);
    this.spawnParticles(origin.clone().addScaledVector(dir, 1.4), essenceColor, 18, 9);
    this.triggerFlashLight(origin.clone().add(new THREE.Vector3(0, 1.5, 0)), essenceColor, 26, 0.18);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);

    if (spell.seal === 'echoDelay') {
      this.schedulePulse(origin.clone().addScaledVector(dir, 2.2), radius * 0.9, spell, 0.85);
    }

    let hitAny = false;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const t = enemy.torso.body.translation();
      const delta = new THREE.Vector3(t.x - origin.x, 0, t.z - origin.z);
      const dist = delta.length();
      if (dist > radius || dist < 0.05) continue;
      hitAny = true;
      const pushDir = delta.normalize();
      if (isPull) pushDir.multiplyScalar(-1);
      this.applySpellHit(
        enemy,
        spell,
        24 * this.save.damageMult * (isHeavy ? 1.25 : 1),
        pushDir,
        (isHeavy ? 16.5 : 12.5) * this.save.forceMult
      );
    }

    if (hitAny) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
      this.sound.playImpact(1.25);
    }
  }

  private schedulePulse(pos: THREE.Vector3, radius: number, spell: CraftedSpell, delay: number): void {
    const col = ESSENCE_MAP[spell.essence].emissive;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 12),
      new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.9 })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.pulses.push({ pos: pos.clone(), timer: delay, maxTimer: delay, radius, spell: { ...spell }, mesh });
  }

  private spawnBeam(a: THREE.Vector3, b: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.beams.push({ line, life: 0.22, maxLife: 0.22 });
  }

  private applySpellHit(
    enemy: RagdollEnemy,
    spell: CraftedSpell,
    damage: number,
    dir: THREE.Vector3,
    knockbackSpeed: number,
    allowChain = true
  ): void {
    const t = enemy.torso.body.translation();
    const hitPos = new THREE.Vector3(t.x, t.y, t.z);
    const essDef = ESSENCE_MAP[spell.essence];

    // Check 2 full Exception Reactions: Thermal Shock (Ateş<->Buz) & Eclipse (Işık<->Boşluk)!
    let triggerThermal = false;
    let triggerEclipse = false;

    if (spell.essence === 'fire') {
      if (enemy.frostTimer > 0) {
        triggerThermal = true;
        enemy.frostTimer = 0;
      }
      enemy.burnTimer = 3.2;
    } else if (spell.essence === 'frost') {
      if (enemy.burnTimer > 0) {
        triggerThermal = true;
        enemy.burnTimer = 0;
      }
      enemy.frostTimer = 3.8;
    } else if (spell.essence === 'void') {
      if (enemy.lightTimer > 0) {
        triggerEclipse = true;
        enemy.lightTimer = 0;
      }
      enemy.voidTimer = 3.4;
    } else if (spell.essence === 'light') {
      if (enemy.voidTimer > 0) {
        triggerEclipse = true;
        enemy.voidTimer = 0;
      }
      enemy.lightTimer = 3.4;
    }

    const dmg = Math.round(damage);
    enemy.hp -= dmg;
    enemy.stunTimer = Math.max(enemy.stunTimer, spell.essence === 'frost' ? 1.85 : 1.0);
    enemy.windupTimer = 0;
    this.hitMarker = 1;

    this.emitFloatText(hitPos.clone().add(new THREE.Vector3(0, 0.9, 0)), `${dmg}`, essDef.color, dmg >= 40);
    applyKnockbackToRagdoll(enemy, dir, knockbackSpeed, spell.seal === 'heavyMass' ? 4.4 : 2.8, spell.seal === 'heavyMass' ? 3.2 : 1.6);
    this.spawnParticles(hitPos, essDef.emissive, 10, 7.5);

    // Link Chain seal jumps to a nearby enemy!
    if (allowChain && spell.seal === 'linkChain') {
      for (const other of this.enemies) {
        if (other.dead || other.id === enemy.id) continue;
        const ot = other.torso.body.translation();
        const oPos = new THREE.Vector3(ot.x, ot.y, ot.z);
        if (oPos.distanceTo(hitPos) < 7.5) {
          this.spawnBeam(hitPos, oPos, essDef.emissive);
          this.applySpellHit(other, spell, damage * 0.65, oPos.clone().sub(hitPos).normalize(), knockbackSpeed * 0.7, false);
          break;
        }
      }
    }

    if (triggerThermal) this.executeThermalShock(hitPos);
    if (triggerEclipse) this.executeEclipse(hitPos);

    if (enemy.hp <= 0 && !enemy.dead) this.killEnemy(enemy);
  }

  private executeThermalShock(center: THREE.Vector3): void {
    this.sound.playThermalShock();
    this.showBanner('TERMAL ŞOK!', 1.25);
    this.emitFloatText(center.clone().add(new THREE.Vector3(0, 1.4, 0)), 'TERMAL ŞOK!', '#5ef2ff', true);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.08);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
    this.triggerFlashLight(center, 0x5ef2ff, 34, 0.25);

    this.spawnRing(center, 0x5ef2ff, 8.2, 0.44);
    this.spawnRing(center.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xff6429, 7.2, 0.35);
    this.spawnParticles(center, 0xffffff, 22, 11);
    this.spawnParticles(center, 0xff6429, 16, 10);

    for (const other of this.enemies) {
      if (other.dead) continue;
      const ot = other.torso.body.translation();
      const dVec = new THREE.Vector3(ot.x - center.x, 0, ot.z - center.z);
      if (dVec.length() > 8.5) continue;
      const out = dVec.length() > 0.05 ? dVec.normalize() : new THREE.Vector3(1, 0, 0);
      other.hp -= 55;
      other.stunTimer = 2.1;
      applyKnockbackToRagdoll(other, out, 18.5, 4.8, 3.6);
      if (other.hp <= 0 && !other.dead) this.killEnemy(other);
    }
  }

  private executeEclipse(center: THREE.Vector3): void {
    this.sound.playThermalShock();
    this.showBanner('TUTULMA!', 1.25);
    this.emitFloatText(center.clone().add(new THREE.Vector3(0, 1.4, 0)), 'TUTULMA!', '#ffd97d', true);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.08);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.4);
    this.triggerFlashLight(center, 0xa65eff, 36, 0.28);

    this.spawnRing(center, 0xa65eff, 8.5, 0.45);
    this.spawnRing(center.clone().add(new THREE.Vector3(0, 0.25, 0)), 0xffd97d, 6.2, 0.32);

    for (const other of this.enemies) {
      if (other.dead) continue;
      const ot = other.torso.body.translation();
      const dVec = new THREE.Vector3(center.x - ot.x, 0, center.z - ot.z);
      if (dVec.length() > 9.5) continue;
      const pull = dVec.length() > 0.05 ? dVec.normalize() : new THREE.Vector3(0, 0, 1);
      other.hp -= 52;
      other.stunTimer = 2.0;
      applyKnockbackToRagdoll(other, pull, 15.0, 3.6, 2.8);
      if (other.hp <= 0 && !other.dead) this.killEnemy(other);
    }
  }

  private killEnemy(enemy: RagdollEnemy): void {
    enemy.dead = true;
    enemy.deadTimer = 3.6;
    this.save.kills += 1;
    const t = enemy.torso.body.translation();
    this.spawnParticles(new THREE.Vector3(t.x, t.y, t.z), 0xff4500, 12, 6.5);
  }

  private spawnRoomEnemies(): void {
    const floor = this.save.floor;
    const room = this.save.room;
    const total = Math.min(7, 3 + Math.floor((floor - 1) * 0.7 + room * 0.6));
    const scaleMult = 1 + (floor - 1) * 0.16 + this.save.loopCount * 0.3;

    for (let i = 0; i < total; i++) {
      const angle = (i / total) * Math.PI * 1.35 - Math.PI * 0.675;
      const radius = 5.6 + (i % 2) * 3.4;
      const pos = new THREE.Vector3(Math.sin(angle) * radius, 0.1, -Math.cos(angle) * radius * 0.85 - 2.0);
      const archetype = i % 4 === 3 ? 'brute' : i % 3 === 1 ? 'caster' : 'runner';
      this.enemies.push(createRagdollEnemy(this.scene, RAPIER, this.world, pos, archetype, scaleMult));
    }
  }

  private buildRewardChoices(): RewardOption[] {
    return [
      {
        id: 'dmg',
        title: 'Kor Mührü',
        desc: '+%20 tüm büyü ve melee hasarı',
        accent: '#ff6429',
        apply: () => {
          this.save.damageMult = Number((this.save.damageMult + 0.2).toFixed(2));
        },
      },
      {
        id: 'force',
        title: 'Ağır Kütle',
        desc: '+%20 savurma ve duvar çarpma gücü',
        accent: '#5ef2ff',
        apply: () => {
          this.save.forceMult = Number((this.save.forceMult + 0.2).toFixed(2));
        },
      },
      {
        id: 'heal',
        title: 'Kızıl Sunak',
        desc: '+30 Can & +15 Maksimum Can',
        accent: '#ffd97d',
        apply: () => {
          this.save.maxHp += 15;
          this.save.hp = Math.min(this.save.maxHp, this.save.hp + 30);
        },
      },
    ];
  }

  private advanceToNextRoom(): void {
    this.save.room += 1;
    if (this.save.room > 4) {
      this.save.room = 1;
      this.save.floor += 1;
      if (this.save.floor > 6) this.save.loopCount += 1;
    }
    saveRunSave(this.save);
    this.spawnRoomEnemies();
    this.showBanner(
      this.save.loopCount > 0
        ? `DÖNGÜ ${this.save.loopCount} · F${this.save.floor} R${this.save.room}`
        : `FLOOR ${this.save.floor} · ROOM ${this.save.room}`,
      1.9
    );
  }

  private clearCombatEntities(): void {
    for (const e of this.enemies) disposeRagdollEnemy(this.scene, this.world, e);
    this.enemies = [];
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    for (const o of this.enemyOrbs) this.scene.remove(o.mesh);
    this.enemyOrbs = [];
    for (const to of this.totems) this.scene.remove(to.mesh);
    this.totems = [];
    for (const b of this.beams) this.scene.remove(b.line);
    this.beams = [];
    for (const pu of this.pulses) this.scene.remove(pu.mesh);
    this.pulses = [];
  }

  private getForwardXZ(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  private getAimDirection(useAssist: boolean): THREE.Vector3 {
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')).normalize();
    if (!useAssist) return forward;

    let bestDir: THREE.Vector3 | null = null;
    let bestDot = 0.9;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const t = enemy.torso.body.translation();
      const to = new THREE.Vector3(t.x - this.playerPos.x, t.y - this.playerPos.y, t.z - this.playerPos.z);
      if (to.length() > 24) continue;
      const n = to.normalize();
      const dot = n.dot(forward);
      if (dot > bestDot) {
        bestDot = dot;
        bestDir = n;
      }
    }
    return bestDir ? forward.lerp(bestDir, 0.58).normalize() : forward;
  }

  private emitFloatText(worldPos: THREE.Vector3, text: string, color: string, big = false): void {
    const v = worldPos.clone().project(this.camera);
    if (v.z > 1) return;
    const x = (v.x * 0.5 + 0.5) * (this.container.clientWidth || window.innerWidth);
    const y = (-v.y * 0.5 + 0.5) * (this.container.clientHeight || window.innerHeight);
    this.onFloatText({ x, y, text, color, big });
  }

  private triggerFlashLight(pos: THREE.Vector3, colorHex: number, intensity: number, duration: number): void {
    this.flashLight.position.copy(pos);
    this.flashLight.color.setHex(colorHex);
    this.flashLight.intensity = intensity;
    this.flashLightTimer = duration;
  }

  private spawnParticles(pos: THREE.Vector3, colorHex: number, count: number, speed: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sharedParticleGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(0.5 + Math.random() * 0.9);
      this.scene.add(mesh);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * speed * 1.4,
        Math.random() * speed * 0.7 + 1.2,
        (Math.random() - 0.5) * speed * 1.4
      );
      this.particles.push({ mesh, vel, life: 0.4 + Math.random() * 0.35 });
    }
  }

  private spawnRing(pos: THREE.Vector3, colorHex: number, maxScale: number, maxLife: number, normal?: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
    mesh.position.copy(pos);
    if (normal) mesh.lookAt(pos.clone().add(normal));
    else mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: maxLife, maxLife, maxScale });
  }

  private showBanner(text: string, duration = 1.4): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private stepSimulation(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.leftCd = Math.max(0, this.leftCd - dt);
    this.rightCd = Math.max(0, this.rightCd - dt);
    this.bashCd = Math.max(0, this.bashCd - dt);
    this.parryWindow = Math.max(0, this.parryWindow - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.hitMarker = Math.max(0, this.hitMarker - dt * 4.5);
    this.leftRecoil = Math.max(0, this.leftRecoil - dt * 5.2);
    this.rightRecoil = Math.max(0, this.rightRecoil - dt * 4.8);
    this.blockVisual = THREE.MathUtils.lerp(this.blockVisual, this.blocking ? 1 : 0, dt * 15);
    if (this.flashLightTimer > 0) {
      this.flashLightTimer -= dt;
      if (this.flashLightTimer <= 0) this.flashLight.intensity = 0;
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = '';
    }

    // Player movement
    const forward = this.getForwardXZ();
    const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize();

    if (this.bashTimer > 0) {
      this.bashTimer -= dt;
      this.playerVel.copy(this.bashDir).multiplyScalar(19);
      for (const enemy of this.enemies) {
        if (enemy.dead) continue;
        const t = enemy.torso.body.translation();
        if (Math.hypot(t.x - this.playerPos.x, t.z - this.playerPos.z) < 2.25) {
          enemy.hp -= 24 * this.save.damageMult;
          enemy.stunTimer = Math.max(enemy.stunTimer, 1.4);
          applyKnockbackToRagdoll(enemy, this.bashDir, 16 * this.save.forceMult, 3.6, 2.8);
          this.sound.playImpact(1.3);
          this.hitstopTimer = 0.04;
          if (enemy.hp <= 0 && !enemy.dead) this.killEnemy(enemy);
        }
      }
    } else {
      const moveSpeed = this.blocking ? 4.2 : 7.8;
      const wish = new THREE.Vector3().addScaledVector(right, this.moveX).addScaledVector(forward, this.moveY);
      if (wish.lengthSq() > 1) wish.normalize();
      this.playerVel.lerp(wish.multiplyScalar(moveSpeed), dt * 11);
    }

    this.playerPos.addScaledVector(this.playerVel, dt);
    const bound = this.arena.halfSize - 1.1;
    this.playerPos.x = Math.max(-bound, Math.min(bound, this.playerPos.x));
    this.playerPos.z = Math.max(-bound, Math.min(bound, this.playerPos.z));

    for (const p of this.arena.pillarPositions) {
      const dx = this.playerPos.x - p.x;
      const dz = this.playerPos.z - p.y;
      const minR = 1.45;
      if (Math.abs(dx) < minR && Math.abs(dz) < minR) {
        if (Math.abs(dx) > Math.abs(dz)) this.playerPos.x = p.x + Math.sign(dx || 1) * minR;
        else this.playerPos.z = p.y + Math.sign(dz || 1) * minR;
      }
    }

    if (this.heldProp) {
      const holdPos = this.playerPos.clone().addScaledVector(this.getAimDirection(false), 2.35).add(new THREE.Vector3(0, -0.2, 0));
      const t = this.heldProp.body.translation();
      this.heldProp.body.setLinvel({ x: (holdPos.x - t.x) * 18, y: (holdPos.y - t.y) * 18, z: (holdPos.z - t.z) * 18 }, true);
    }

    this.world.timestep = Math.min(0.033, dt);
    this.world.step();

    // Sync throwables
    for (const prop of this.arena.throwables) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(t.x, Math.min(7.5, t.y), t.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (prop.thrownTimer > 0) {
        prop.thrownTimer -= dt;
        const v = prop.body.linvel();
        if (Math.hypot(v.x, v.y, v.z) > 6.5) {
          for (const enemy of this.enemies) {
            if (enemy.dead) continue;
            const et = enemy.torso.body.translation();
            if (Math.hypot(et.x - t.x, et.y - t.y, et.z - t.z) < 1.35) {
              const dmg = Math.round(48 * this.save.damageMult);
              enemy.hp -= dmg;
              enemy.stunTimer = 1.9;
              applyKnockbackToRagdoll(enemy, new THREE.Vector3(v.x, 0, v.z).normalize(), 16.5, 3.8, 3.4);
              this.emitFloatText(new THREE.Vector3(t.x, t.y + 0.9, t.z), `FIRLAT +${dmg}`, '#a65eff', true);
              this.spawnParticles(new THREE.Vector3(t.x, t.y, t.z), 0xa65eff, 14, 9);
              this.sound.playWallSlam(1.3);
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
              prop.thrownTimer = 0;
              if (enemy.hp <= 0 && !enemy.dead) this.killEnemy(enemy);
              break;
            }
          }
        }
      }
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      proj.pos.addScaledVector(proj.vel, dt);
      proj.mesh.position.copy(proj.pos);

      let remove = proj.life <= 0;
      const wallLimit = this.arena.halfSize - proj.radius;
      let hitWall = false;
      if (Math.abs(proj.pos.x) > wallLimit) {
        proj.pos.x = Math.sign(proj.pos.x) * wallLimit;
        proj.vel.x *= -0.88;
        hitWall = true;
      }
      if (Math.abs(proj.pos.z) > wallLimit) {
        proj.pos.z = Math.sign(proj.pos.z) * wallLimit;
        proj.vel.z *= -0.88;
        hitWall = true;
      }
      if (proj.pos.y < proj.radius + 0.05) {
        proj.pos.y = proj.radius + 0.05;
        proj.vel.y = Math.abs(proj.vel.y) * 0.72;
        hitWall = true;
      }

      if (hitWall) {
        if (proj.bouncesLeft > 0) {
          proj.bouncesLeft -= 1;
          this.spawnParticles(proj.pos, ESSENCE_MAP[proj.spell.essence].emissive, 5, 5);
        } else {
          this.onProjectileDetonate(proj);
          remove = true;
        }
      }

      if (!remove) {
        for (const enemy of this.enemies) {
          if (enemy.dead || proj.hitEnemyIds.has(enemy.id)) continue;
          const et = enemy.torso.body.translation();
          const dist = Math.hypot(et.x - proj.pos.x, et.y - proj.pos.y, et.z - proj.pos.z);
          if (dist < proj.radius + (enemy.archetype === 'brute' ? 1.1 : 0.88)) {
            proj.hitEnemyIds.add(enemy.id);
            const form = SPELL_FORM_MAP[proj.spell.form];
            const isHeavy = proj.spell.seal === 'heavyMass';
            const dir = proj.vel.clone().normalize();
            if (proj.spell.seal === 'gravityPull') dir.multiplyScalar(-1);
            this.applySpellHit(
              enemy,
              proj.spell,
              form.baseDamage * this.save.damageMult * (isHeavy ? 1.28 : 1),
              dir,
              form.baseForce * this.save.forceMult * (isHeavy ? 1.35 : 1)
            );
            this.sound.playImpact(isHeavy ? 1.35 : 0.9);
            this.hitstopTimer = Math.max(this.hitstopTimer, isHeavy ? 0.042 : 0.02);

            if (proj.canSplit) {
              proj.canSplit = false;
              const baseDir = proj.vel.clone().normalize();
              [-0.36, 0.36].forEach((ang) => {
                const fanned = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
                this.spawnProjectile(proj.spell, proj.pos.clone().addScaledVector(fanned, 0.7), fanned, false);
              });
            }

            if (proj.spell.seal === 'gravityPull' || proj.spell.seal === 'echoDelay') {
              this.onProjectileDetonate(proj);
              remove = true;
              break;
            }
            if (proj.bouncesLeft > 0) {
              proj.bouncesLeft -= 1;
              proj.vel.reflect(dir);
            } else {
              this.onProjectileDetonate(proj);
              remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        this.scene.remove(proj.mesh);
        proj.mesh.geometry.dispose();
        (proj.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }

    // Update enemy caster orbs (Parry-reflectable!)
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      const orb = this.enemyOrbs[i];
      orb.life -= dt;
      orb.pos.addScaledVector(orb.vel, dt);
      orb.mesh.position.copy(orb.pos);

      let remove = orb.life <= 0 || Math.abs(orb.pos.x) > this.arena.halfSize || Math.abs(orb.pos.z) > this.arena.halfSize;

      if (!remove && !orb.reflected) {
        const distPlayer = orb.pos.distanceTo(this.playerPos);
        if (distPlayer < 1.35) {
          if (this.blocking && this.parryWindow > 0) {
            orb.reflected = true;
            orb.life = 3.0;
            const aim = this.getAimDirection(true);
            orb.vel.copy(aim).multiplyScalar(32);
            (orb.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xffd97d);
            this.sound.playParry();
            this.hitstopTimer = 0.06;
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
            this.showBanner('YANSITILDI!', 0.85);
          } else {
            const dmg = this.blocking ? 4 : 12;
            this.save.hp = Math.max(0, this.save.hp - dmg);
            if (!this.blocking) {
              this.damageFlash = 0.9;
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.2);
            } else {
              this.sound.playImpact(0.7);
            }
            if (this.save.hp <= 0) this.gameOver = true;
            remove = true;
          }
        }
      } else if (!remove && orb.reflected) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          const et = e.torso.body.translation();
          if (Math.hypot(et.x - orb.pos.x, et.y - orb.pos.y, et.z - orb.pos.z) < 1.25) {
            e.hp -= 65;
            e.stunTimer = 2.0;
            applyKnockbackToRagdoll(e, orb.vel.clone().normalize(), 17, 4.0, 3.0);
            this.emitFloatText(orb.pos.clone(), 'PARRY +65', '#ffd97d', true);
            this.spawnParticles(orb.pos, 0xffd97d, 16, 10);
            this.sound.playImpact(1.4);
            if (e.hp <= 0) this.killEnemy(e);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.scene.remove(orb.mesh);
        orb.mesh.geometry.dispose();
        (orb.mesh.material as THREE.Material).dispose();
        this.enemyOrbs.splice(i, 1);
      }
    }

    // Update planted Totems
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const to = this.totems[i];
      to.life -= dt;
      to.pulseTimer -= dt;
      to.mesh.children[1].rotation.y += dt * 3.5;

      if (to.pulseTimer <= 0) {
        to.pulseTimer = 0.95;
        const col = ESSENCE_MAP[to.spell.essence].emissive;
        this.spawnRing(to.pos.clone().add(new THREE.Vector3(0, 0.2, 0)), col, 6.2, 0.34);
        for (const e of this.enemies) {
          if (e.dead) continue;
          const et = e.torso.body.translation();
          const dVec = new THREE.Vector3(et.x - to.pos.x, 0, et.z - to.pos.z);
          if (dVec.length() > 6.2) continue;
          const dir = to.spell.seal === 'gravityPull' ? dVec.normalize().multiplyScalar(-1) : dVec.normalize();
          this.spawnBeam(to.pos.clone().add(new THREE.Vector3(0, 2.4, 0)), new THREE.Vector3(et.x, et.y, et.z), col);
          this.applySpellHit(e, to.spell, 16 * this.save.damageMult, dir, 8.5, false);
        }
      }

      if (to.life <= 0) {
        this.scene.remove(to.mesh);
        this.totems.splice(i, 1);
      }
    }

    // Update delayed Echo pulses
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pu = this.pulses[i];
      pu.timer -= dt;
      pu.mesh.rotation.y += dt * 4.5;
      const tNorm = 1 - Math.max(0, pu.timer / pu.maxTimer);
      pu.mesh.scale.setScalar(0.8 + tNorm * 1.15);

      if (pu.spell.essence === 'void' || pu.spell.seal === 'gravityPull') {
        for (const enemy of this.enemies) {
          if (enemy.dead) continue;
          const et = enemy.torso.body.translation();
          const delta = new THREE.Vector3(pu.pos.x - et.x, 0, pu.pos.z - et.z);
          if (delta.length() < pu.radius && delta.length() > 0.7) {
            const v = enemy.torso.body.linvel();
            const pull = delta.normalize().multiplyScalar(6.5);
            enemy.torso.body.setLinvel({ x: THREE.MathUtils.lerp(v.x, pull.x, dt * 5), y: v.y, z: THREE.MathUtils.lerp(v.z, pull.z, dt * 5) }, true);
          }
        }
      }

      if (pu.timer <= 0) {
        this.scene.remove(pu.mesh);
        pu.mesh.geometry.dispose();
        const col = ESSENCE_MAP[pu.spell.essence].emissive;
        this.spawnRing(pu.pos, col, pu.radius, 0.36);
        this.spawnParticles(pu.pos, col, 18, 10);
        this.sound.playImpact(1.4);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
        this.triggerFlashLight(pu.pos, col, 24, 0.16);

        for (const enemy of this.enemies) {
          if (enemy.dead) continue;
          const et = enemy.torso.body.translation();
          const dVec = new THREE.Vector3(et.x - pu.pos.x, 0, et.z - pu.pos.z);
          if (dVec.length() > pu.radius) continue;
          const pushDir = dVec.length() > 0.05 ? dVec.normalize() : new THREE.Vector3(1, 0, 0);
          this.applySpellHit(enemy, pu.spell, 38 * this.save.damageMult, pushDir, 15.0 * this.save.forceMult);
        }
        this.pulses.splice(i, 1);
      }
    }

    // Update Active Ragdoll Enemies (GROUNDED, WEIGHTY PHYSICS!)
    let aliveCount = 0;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        e.deadTimer -= dt;
        syncRagdollVisuals(e, this.playerPos);
        if (e.deadTimer <= 0) {
          disposeRagdollEnemy(this.scene, this.world, e);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      aliveCount += 1;
      e.stunTimer = Math.max(0, e.stunTimer - dt);
      e.frostTimer = Math.max(0, e.frostTimer - dt);
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.voidTimer = Math.max(0, e.voidTimer - dt);
      e.lightTimer = Math.max(0, e.lightTimer - dt);
      e.slamCooldown = Math.max(0, e.slamCooldown - dt);
      e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      if (e.burnTimer > 0) {
        e.hp -= 5.5 * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }

      const t = e.torso.body.translation();
      const v = e.torso.body.linvel();
      const curVel = new THREE.Vector3(v.x, v.y, v.z);

      // Wall & Pillar Slam Damage
      const speedDrop = e.prevVel.length() - curVel.length();
      if (speedDrop > 5.8 && e.slamCooldown <= 0 && e.prevVel.length() > 7.5) {
        const nearWall = Math.abs(t.x) > this.arena.halfSize - 1.75 || Math.abs(t.z) > this.arena.halfSize - 1.75;
        let nearPillar = false;
        for (const p of this.arena.pillarPositions) {
          if (Math.hypot(t.x - p.x, t.z - p.y) < 2.0) {
            nearPillar = true;
            break;
          }
        }
        if (nearWall || nearPillar) {
          e.slamCooldown = 0.5;
          const slamDmg = Math.round(speedDrop * 3.0);
          e.hp -= slamDmg;
          e.stunTimer = Math.max(e.stunTimer, 1.15);
          this.sound.playWallSlam(speedDrop / 8);
          this.emitFloatText(new THREE.Vector3(t.x, t.y + 1.0, t.z), `DUVAR +${slamDmg}`, '#ffd97d', true);
          this.spawnParticles(new THREE.Vector3(t.x, t.y, t.z), 0xc9b5a0, 12, 7);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          if (e.hp <= 0) {
            this.killEnemy(e);
            continue;
          }
        }
      }
      e.prevVel.copy(curVel);

      // Grounded upright balance & AI (ZERO sky-rocketing!)
      if (e.stunTimer <= 0) {
        const targetY = e.archetype === 'brute' ? 1.66 : e.archetype === 'caster' ? 1.48 : 1.3;
        const heightErr = targetY - t.y;
        const desiredVy = THREE.MathUtils.clamp(heightErr * 7.5, -5.5, 4.2);

        const toPlayer = new THREE.Vector3(this.playerPos.x - t.x, 0, this.playerPos.z - t.z);
        const dist = toPlayer.length();
        const slow = e.frostTimer > 0 ? 0.35 : 1;

        let desiredVx = v.x * 0.85;
        let desiredVz = v.z * 0.85;

        if (e.archetype === 'caster') {
          if (dist > 11) {
            const sp = 3.2 * slow;
            const n = toPlayer.clone().normalize();
            desiredVx = n.x * sp;
            desiredVz = n.z * sp;
          } else if (dist < 6) {
            const sp = -2.4 * slow;
            const n = toPlayer.clone().normalize();
            desiredVx = n.x * sp;
            desiredVz = n.z * sp;
          }
          if (e.attackCooldown <= 0 && e.windupTimer <= 0) {
            e.windupTimer = 0.72;
          }
        } else {
          if (dist > 1.9 && e.windupTimer <= 0) {
            const sp = (e.archetype === 'brute' ? 3.2 : 5.0) * slow;
            const n = toPlayer.clone().normalize();
            desiredVx = n.x * sp;
            desiredVz = n.z * sp;
          } else if (dist <= 2.4 && e.attackCooldown <= 0 && e.windupTimer <= 0) {
            e.windupTimer = e.archetype === 'brute' ? 0.68 : 0.48;
          }
        }

        e.torso.body.setLinvel(
          {
            x: THREE.MathUtils.lerp(v.x, desiredVx, dt * 8),
            y: THREE.MathUtils.lerp(v.y, desiredVy, dt * 9),
            z: THREE.MathUtils.lerp(v.z, desiredVz, dt * 8),
          },
          true
        );

        // Dampen wild spinning while upright
        const av = e.torso.body.angvel();
        e.torso.body.setAngvel({ x: av.x * 0.78, y: av.y * 0.78, z: av.z * 0.78 }, true);

        if (e.windupTimer > 0) {
          e.windupTimer -= dt;
          if (e.windupTimer <= 0) {
            if (e.archetype === 'caster') {
              e.attackCooldown = 2.6;
              const orbStart = new THREE.Vector3(t.x, t.y + 0.6, t.z);
              const aim = this.playerPos.clone().sub(orbStart).normalize();
              const orbMesh = new THREE.Mesh(
                new THREE.SphereGeometry(0.28, 12, 12),
                new THREE.MeshBasicMaterial({ color: 0xd936ff })
              );
              orbMesh.position.copy(orbStart);
              this.scene.add(orbMesh);
              this.enemyOrbs.push({ mesh: orbMesh, pos: orbStart, vel: aim.multiplyScalar(11.5), life: 4.5, reflected: false });
            } else {
              e.attackCooldown = e.archetype === 'brute' ? 1.85 : 1.3;
              if (dist < 2.95) {
                if (this.blocking && this.parryWindow > 0) {
                  this.sound.playParry();
                  this.hitstopTimer = 0.085;
                  this.shakeIntensity = Math.max(this.shakeIntensity, 0.36);
                  this.showBanner('PARRY!', 0.9);
                  e.stunTimer = 2.4;
                  e.hp -= 24;
                  applyKnockbackToRagdoll(e, toPlayer.normalize().multiplyScalar(-1), 17.5, 3.8, 3.2);
                  this.spawnRing(this.playerPos.clone().addScaledVector(forward, 1.3), 0xffd97d, 5.5, 0.32, forward);
                  if (e.hp <= 0) this.killEnemy(e);
                } else {
                  const rawDmg = e.archetype === 'brute' ? 16 : 9;
                  const finalDmg = this.blocking ? Math.round(rawDmg * 0.25) : rawDmg;
                  this.save.hp = Math.max(0, this.save.hp - finalDmg);
                  if (!this.blocking) {
                    this.damageFlash = 1;
                    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
                  } else {
                    this.sound.playImpact(0.7);
                  }
                  if (this.save.hp <= 0) {
                    this.gameOver = true;
                    this.showBanner('YENİLDİN', 3);
                  }
                }
              }
            }
          }
        }
      }

      syncRagdollVisuals(e, this.playerPos);
    }

    // Room Clear -> Reward Altar choice!
    if (aliveCount === 0 && !this.gameOver && !this.rewardChoices) {
      if (this.roomClearDelay <= 0) {
        this.roomClearDelay = 1.25;
        this.sound.playRoomClear();
        this.showBanner('ODA TEMİZLENDİ!', 1.2);
      } else {
        this.roomClearDelay -= dt;
        if (this.roomClearDelay <= 0) {
          this.rewardChoices = this.buildRewardChoices();
          this.paused = true;
          saveRunSave(this.save);
        }
      }
    }

    // Update particles, rings, beams
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 16 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.multiplyScalar(0.95);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const tNorm = 1 - Math.max(0, r.life / r.maxLife);
      r.mesh.scale.setScalar(0.35 + tNorm * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - tNorm) * 0.85;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, b.life / b.maxLife);
      if (b.life <= 0) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        this.beams.splice(i, 1);
      }
    }
  }

  private onProjectileDetonate(proj: Projectile): void {
    const col = ESSENCE_MAP[proj.spell.essence].emissive;
    if (proj.spell.seal === 'gravityPull') {
      this.schedulePulse(proj.pos, 7.2, proj.spell, 0.85);
      return;
    }
    if (proj.spell.seal === 'echoDelay') {
      this.schedulePulse(proj.pos, 6.8, proj.spell, 0.9);
      return;
    }

    this.spawnRing(proj.pos, col, 4.4, 0.3);
    this.spawnParticles(proj.pos, col, 14, 8.5);
    this.triggerFlashLight(proj.pos, col, 18, 0.12);

    if (proj.spell.form === 'heavyOrb') {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const et = e.torso.body.translation();
        const dVec = new THREE.Vector3(et.x - proj.pos.x, 0, et.z - proj.pos.z);
        if (dVec.length() < 4.5 && dVec.length() > 0.05) {
          applyKnockbackToRagdoll(e, dVec.normalize(), 11.5, 2.8, 2.0);
        }
      }
    }
  }

  private updateCameraAndHands(dt: number): void {
    const speedMag = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (speedMag > 0.4) this.bobPhase += dt * (4 + speedMag * 0.7);
    const bobY = Math.sin(this.bobPhase) * 0.045 * Math.min(1, speedMag / 6);

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.45);
    const sx = (Math.random() - 0.5) * this.shakeIntensity * 0.42;
    const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.42;

    this.camera.position.set(this.playerPos.x + sx, this.playerPos.y + bobY + sy, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    this.leftRuneOrb.rotation.y += dt * 3.0;
    this.rightRuneOrb.rotation.y -= dt * 3.0;

    this.leftHandGroup.position.set(
      -0.48 + this.blockVisual * 0.28,
      -0.36 + this.blockVisual * 0.16 + Math.cos(this.bobPhase) * 0.015,
      -0.68 + this.leftRecoil * 0.18 + this.blockVisual * 0.12
    );
    this.leftHandGroup.rotation.set(this.leftRecoil * 0.35, this.blockVisual * 0.5, 0);

    this.rightHandGroup.position.set(
      0.48,
      -0.36 + Math.sin(this.bobPhase) * 0.015,
      -0.68 + this.rightRecoil * 0.22
    );
    this.rightHandGroup.rotation.set(this.rightRecoil * 0.44, 0, 0);

    (this.blockShieldMesh.material as THREE.MeshBasicMaterial).opacity = this.blockVisual * 0.62;
    this.blockShieldMesh.rotation.z += dt * (this.blocking ? 2.4 : 0.2);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.running && !this.paused) {
      this.stepSimulation(dt);
    }

    const flicker = Math.sin(now * 0.006) * 2.2;
    this.arena.brazierLights.forEach((l, i) => {
      l.intensity = 17 + (i % 2 === 0 ? flicker : -flicker * 0.7);
    });

    this.updateCameraAndHands(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.05) {
      this.hudThrottle = 0;
      const alive = this.enemies.filter((e) => !e.dead).length;
      this.onHud({
        hp: Math.round(this.save.hp),
        maxHp: this.save.maxHp,
        floor: this.save.floor,
        room: this.save.room,
        loopCount: this.save.loopCount,
        enemiesAlive: alive,
        kills: this.save.kills,
        leftCooldownRatio: this.leftCdMax > 0 ? this.leftCd / this.leftCdMax : 0,
        rightCooldownRatio: this.rightCdMax > 0 ? this.rightCd / this.rightCdMax : 0,
        defenseCooldownRatio: this.bashCd / 1.15,
        blocking: this.blocking,
        canGrab: Boolean(!this.heldProp && this.findNearestGrabbable()),
        isHolding: Boolean(this.heldProp),
        bannerText: this.bannerText,
        damageFlash: this.damageFlash,
        hitMarker: this.hitMarker,
        gameOver: this.gameOver,
        rewardChoices: this.rewardChoices,
        leftHand: this.save.leftHand,
        rightHand: this.save.rightHand,
        wheelBroken: this.save.wheelBroken,
      });
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
