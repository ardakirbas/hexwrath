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
  type EssenceId,
  type RunSaveData,
} from './data';
import { buildArena, type ArenaContext, type ThrowableProp } from './arena';
import {
  applyImpulseToRagdoll,
  createRagdollEnemy,
  disposeRagdollEnemy,
  syncRagdollVisuals,
  type RagdollEnemy,
} from './ragdoll';
import { SoundEngine } from './sound';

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
  hitEnemyIds: Set<number>;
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
  maxLife: number;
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
  private sound = new SoundEngine();

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 90);
  private renderer!: THREE.WebGLRenderer;
  private world!: RAPIER.World;
  private arena!: ArenaContext;

  private enemies: RagdollEnemy[] = [];
  private projectiles: Projectile[] = [];
  private pulses: DelayedPulse[] = [];
  private particles: Particle[] = [];
  private rings: RingVfx[] = [];

  // Viewmodel hands
  private leftHandGroup = new THREE.Group();
  private rightHandGroup = new THREE.Group();
  private leftGlowMat = new THREE.MeshBasicMaterial({ color: 0x5ef2ff });
  private rightGlowMat = new THREE.MeshBasicMaterial({ color: 0xff6429 });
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
  private rightCdMax = 0.62;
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
  private roomClearDelay = 0;
  private running = false;
  private paused = false;
  private gameOver = false;
  private rafId = 0;
  private lastTime = 0;
  private hudThrottle = 0;

  private sharedParticleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private sharedRingGeo = new THREE.RingGeometry(0.65, 1.0, 28);

  constructor(container: HTMLElement, onHud: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHud = onHud;
  }

  async init(): Promise<void> {
    await RAPIER.init();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.container.appendChild(this.renderer.domElement);

    this.camera.aspect = (this.container.clientWidth || 16) / (this.container.clientHeight || 9);
    this.camera.updateProjectionMatrix();
    this.scene.add(this.camera);

    this.buildHandViewmodels();

    this.world = new RAPIER.World({ x: 0, y: -18.5, z: 0 });
    this.arena = buildArena(this.scene, RAPIER, this.world);

    window.addEventListener('resize', this.handleResize);
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private buildHandViewmodels(): void {
    const gauntletMat = new THREE.MeshStandardMaterial({
      color: 0x2a2533,
      roughness: 0.45,
      metalness: 0.72,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x735636,
      roughness: 0.4,
      metalness: 0.8,
    });

    const createGauntlet = (glowMat: THREE.MeshBasicMaterial, side: number): THREE.Group => {
      const g = new THREE.Group();
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.56), gauntletMat);
      forearm.position.set(0, 0, -0.1);
      g.add(forearm);

      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.14), bronzeMat);
      knuckle.position.set(0, 0.01, -0.38);
      g.add(knuckle);

      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowMat);
      core.position.set(0, 0.1, -0.26);
      g.add(core);

      g.position.set(side * 0.46, -0.36, -0.68);
      return g;
    };

    this.leftHandGroup = createGauntlet(this.leftGlowMat, -1);
    this.rightHandGroup = createGauntlet(this.rightGlowMat, 1);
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
    if (this.save.wheelBroken) {
      this.showBanner('LANET: DAİRE KIRILDI', 1.8);
    } else {
      this.showBanner('DAİRE YENİDEN MÜHÜRLENDİ', 1.6);
    }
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

  /** Tek Tuş Hibrit: İleri yürürken dokun -> Ağır Atılma (Bash); dururken/geri giderken -> Blok/Parry */
  triggerDefenseDown(): void {
    this.sound.unlock();
    if (!this.running || this.paused || this.gameOver) return;
    if (this.moveY > 0.35 && this.bashCd <= 0) {
      this.bashTimer = 0.22;
      this.bashCd = 1.25;
      const forward = this.getForwardXZ();
      this.bashDir.copy(forward);
      this.sound.playBash();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.2);
      this.showBanner('AĞIR ATILMA!', 0.65);
    } else {
      this.blocking = true;
      this.parryWindow = 0.28;
    }
  }

  triggerDefenseUp(): void {
    this.blocking = false;
  }

  interactThrowable(): void {
    this.sound.unlock();
    if (!this.running || this.paused || this.gameOver) return;

    if (this.heldProp) {
      // Throw held object forward!
      const p = this.heldProp;
      p.held = false;
      p.thrownTimer = 2.4;
      const dir = this.getAimDirection(true);
      p.body.setGravityScale(1, true);
      p.body.setLinvel({ x: dir.x * 26, y: dir.y * 26 + 3.5, z: dir.z * 26 }, true);
      p.body.setAngvel({ x: 8, y: 5, z: 3 }, true);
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
    let bestDist = 4.6;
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
    const cd = spell.seal === 'heavyMass' ? form.cooldown * 1.18 : form.cooldown;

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
      .add(new THREE.Vector3(0, -0.15, 0));

    if (form.id === 'heavyFist') {
      this.performMeleeStrike(spell, dir);
      return;
    }

    if (form.id === 'shockwave') {
      this.performShockwave(spell, this.playerPos.clone().add(new THREE.Vector3(0, -0.9, 0)), dir);
      return;
    }

    // Ranged projectile (heavyOrb / thinSpear)
    const isOrb = form.id === 'heavyOrb';
    const isHeavy = spell.seal === 'heavyMass';
    const radius = isOrb ? (isHeavy ? 0.44 : 0.3) : 0.16;
    const speed = isOrb ? (isHeavy ? 21 : 27) : 42;
    const essenceDef = ESSENCE_MAP[spell.essence];

    const geo = isOrb
      ? new THREE.IcosahedronGeometry(radius, 1)
      : new THREE.ConeGeometry(radius * 0.9, 1.45, 7);
    const mat = new THREE.MeshBasicMaterial({ color: essenceDef.emissive });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(spawnPos);
    if (!isOrb) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    }
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: spawnPos,
      vel: dir.clone().multiplyScalar(speed),
      radius,
      spell: { ...spell },
      life: 2.8,
      bouncesLeft: spell.seal === 'ricochet' ? 3 : 0,
      hitEnemyIds: new Set(),
    });

    this.shakeIntensity = Math.max(this.shakeIntensity, isOrb ? 0.12 : 0.05);
  }

  private performMeleeStrike(spell: CraftedSpell, dir: THREE.Vector3): void {
    const form = SPELL_FORM_MAP[spell.form];
    const isHeavy = spell.seal === 'heavyMass';
    const range = isHeavy ? 4.8 : 4.0;
    const origin = this.playerPos.clone();
    const essenceColor = ESSENCE_MAP[spell.essence].emissive;

    this.spawnRing(origin.clone().addScaledVector(dir, 2.1), essenceColor, isHeavy ? 3.2 : 2.3, 0.24, dir);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);

    let hitAny = false;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const t = enemy.torso.body.translation();
      const toEnemy = new THREE.Vector3(t.x - origin.x, t.y - origin.y, t.z - origin.z);
      const dist = toEnemy.length();
      if (dist > range) continue;
      const dot = toEnemy.clone().normalize().dot(dir);
      if (dot < 0.28) continue;

      hitAny = true;
      const force = form.baseForce * (isHeavy ? 1.55 : 1.0);
      const impulseDir = spell.seal === 'gravityPull' ? toEnemy.normalize().multiplyScalar(-1) : toEnemy.normalize();
      this.applySpellHit(enemy, spell, form.baseDamage * (isHeavy ? 1.35 : 1), impulseDir, force);
    }

    if (hitAny) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.05);
      this.sound.playImpact(1.45);
    }
  }

  private performShockwave(spell: CraftedSpell, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const isHeavy = spell.seal === 'heavyMass';
    const isPull = spell.seal === 'gravityPull';
    const radius = isHeavy ? 9.5 : 7.8;
    const essenceColor = ESSENCE_MAP[spell.essence].emissive;

    this.spawnRing(origin.clone().add(new THREE.Vector3(0, 0.15, 0)), essenceColor, radius, 0.42);
    this.spawnParticles(origin.clone().addScaledVector(dir, 1.4), essenceColor, 18, 9);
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
      pushDir.y = 0.48;
      pushDir.normalize();
      this.applySpellHit(enemy, spell, 22 * (isHeavy ? 1.3 : 1), pushDir, (isHeavy ? 42 : 28));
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

    this.pulses.push({
      pos: pos.clone(),
      timer: delay,
      maxTimer: delay,
      radius,
      spell: { ...spell },
      mesh,
    });
  }

  private applySpellHit(
    enemy: RagdollEnemy,
    spell: CraftedSpell,
    damage: number,
    dir: THREE.Vector3,
    force: number
  ): void {
    const t = enemy.torso.body.translation();
    const hitPos = new THREE.Vector3(t.x, t.y, t.z);
    const essenceColor = ESSENCE_MAP[spell.essence].emissive;

    // Status application & Thermal Shock check (Ateş <-> Buz!)
    let triggerThermalShock = false;
    if (spell.essence === 'fire') {
      if (enemy.frostTimer > 0) {
        triggerThermalShock = true;
        enemy.frostTimer = 0;
      }
      enemy.burnTimer = 3.2;
    } else if (spell.essence === 'frost') {
      if (enemy.burnTimer > 0) {
        triggerThermalShock = true;
        enemy.burnTimer = 0;
      }
      enemy.frostTimer = 3.8;
    } else if (spell.essence === 'void') {
      enemy.voidTimer = 3.0;
    }

    enemy.hp -= damage;
    enemy.stunTimer = Math.max(enemy.stunTimer, spell.essence === 'frost' ? 1.9 : 1.15);
    enemy.windupTimer = 0;
    this.hitMarker = 1;

    const impulseVec = dir.clone().multiplyScalar(force);
    impulseVec.y = Math.max(impulseVec.y, spell.seal === 'heavyMass' ? 8.5 : 5.2);
    applyImpulseToRagdoll(enemy, impulseVec, spell.seal === 'heavyMass' ? 5.2 : 2.8);

    this.spawnParticles(hitPos, essenceColor, 10, 8);

    if (triggerThermalShock) {
      this.executeThermalShock(hitPos);
    }

    if (enemy.hp <= 0 && !enemy.dead) {
      this.killEnemy(enemy);
    }
  }

  private executeThermalShock(center: THREE.Vector3): void {
    this.sound.playThermalShock();
    this.showBanner('TERMAL ŞOK!', 1.25);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.08);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.45);

    this.spawnRing(center, 0x5ef2ff, 8.2, 0.45);
    this.spawnRing(center.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xff6429, 7.2, 0.36);
    this.spawnParticles(center, 0xffffff, 26, 14);
    this.spawnParticles(center, 0xff6429, 18, 13);

    for (const other of this.enemies) {
      if (other.dead) continue;
      const ot = other.torso.body.translation();
      const dVec = new THREE.Vector3(ot.x - center.x, ot.y - center.y, ot.z - center.z);
      const dist = dVec.length();
      if (dist > 8.5) continue;
      const out = dist > 0.05 ? dVec.normalize() : new THREE.Vector3(0, 1, 0);
      out.y = 0.6;
      out.normalize();
      other.hp -= 55;
      other.stunTimer = 2.4;
      applyImpulseToRagdoll(other, out.multiplyScalar(48), 6.2);
      if (other.hp <= 0 && !other.dead) {
        this.killEnemy(other);
      }
    }
  }

  private killEnemy(enemy: RagdollEnemy): void {
    enemy.dead = true;
    enemy.deadTimer = 4.2;
    this.save.kills += 1;
    const t = enemy.torso.body.translation();
    this.spawnParticles(new THREE.Vector3(t.x, t.y, t.z), 0xff4500, 14, 7.5);
  }

  private spawnRoomEnemies(): void {
    const floor = this.save.floor;
    const room = this.save.room;
    const total = Math.min(7, 2 + Math.floor((floor - 1) * 0.8 + room * 0.7));
    const scaleMult = 1 + (floor - 1) * 0.2 + this.save.loopCount * 0.35;

    for (let i = 0; i < total; i++) {
      const angle = (i / total) * Math.PI * 1.4 - Math.PI * 0.7;
      const radius = 5.5 + (i % 2) * 3.8;
      const pos = new THREE.Vector3(Math.sin(angle) * radius, 0.2, -Math.cos(angle) * radius * 0.85 - 2.2);
      const archetype = i % 3 === 2 ? 'brute' : 'runner';
      this.enemies.push(createRagdollEnemy(this.scene, RAPIER, this.world, pos, archetype, scaleMult));
    }
  }

  private clearCombatEntities(): void {
    for (const e of this.enemies) disposeRagdollEnemy(this.scene, this.world, e);
    this.enemies = [];

    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];

    for (const pu of this.pulses) this.scene.remove(pu.mesh);
    this.pulses = [];
  }

  private getForwardXZ(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  private getAimDirection(useAssist: boolean): THREE.Vector3 {
    const forward = new THREE.Vector3(0, 0, -1);
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    forward.applyEuler(euler).normalize();

    if (!useAssist) return forward;

    // Soft Aim-Assist for comfortable mobile FP combat
    let bestDir: THREE.Vector3 | null = null;
    let bestDot = 0.91;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const t = enemy.torso.body.translation();
      const to = new THREE.Vector3(t.x - this.playerPos.x, t.y - this.playerPos.y, t.z - this.playerPos.z);
      const dist = to.length();
      if (dist > 22) continue;
      const n = to.normalize();
      const dot = n.dot(forward);
      if (dot > bestDot) {
        bestDot = dot;
        bestDir = n;
      }
    }
    return bestDir ? forward.lerp(bestDir, 0.55).normalize() : forward;
  }

  private spawnParticles(pos: THREE.Vector3, colorHex: number, count: number, speed: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sharedParticleGeo, mat);
      mesh.position.copy(pos);
      const s = 0.5 + Math.random() * 0.9;
      mesh.scale.setScalar(s);
      this.scene.add(mesh);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * speed * 1.4,
        Math.random() * speed * 0.9 + 1.5,
        (Math.random() - 0.5) * speed * 1.4
      );
      this.particles.push({ mesh, vel, life: 0.45 + Math.random() * 0.35, maxLife: 0.8 });
    }
  }

  private spawnRing(
    pos: THREE.Vector3,
    colorHex: number,
    maxScale: number,
    maxLife: number,
    normal?: THREE.Vector3
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
    mesh.position.copy(pos);
    if (normal) {
      mesh.lookAt(pos.clone().add(normal));
    } else {
      mesh.rotation.x = -Math.PI / 2;
    }
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: maxLife, maxLife, maxScale });
  }

  private showBanner(text: string, duration = 1.4): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private stepSimulation(dt: number): void {
    // Hitstop freeze-frame juice
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    // Cooldowns & timers
    this.leftCd = Math.max(0, this.leftCd - dt);
    this.rightCd = Math.max(0, this.rightCd - dt);
    this.bashCd = Math.max(0, this.bashCd - dt);
    this.parryWindow = Math.max(0, this.parryWindow - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.hitMarker = Math.max(0, this.hitMarker - dt * 4.5);
    this.leftRecoil = Math.max(0, this.leftRecoil - dt * 5.2);
    this.rightRecoil = Math.max(0, this.rightRecoil - dt * 4.8);
    this.blockVisual = THREE.MathUtils.lerp(this.blockVisual, this.blocking ? 1 : 0, dt * 14);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = '';
    }

    // Player movement
    const forward = this.getForwardXZ();
    const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize();

    if (this.bashTimer > 0) {
      this.bashTimer -= dt;
      this.playerVel.copy(this.bashDir).multiplyScalar(19.5);
      // Heavy Bash slams enemies in front of the player!
      for (const enemy of this.enemies) {
        if (enemy.dead) continue;
        const t = enemy.torso.body.translation();
        const dist = Math.hypot(t.x - this.playerPos.x, t.z - this.playerPos.z);
        if (dist < 2.2) {
          enemy.hp -= 24;
          enemy.stunTimer = Math.max(enemy.stunTimer, 1.5);
          const dir = this.bashDir.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
          applyImpulseToRagdoll(enemy, dir.multiplyScalar(38), 4.5);
          this.sound.playImpact(1.3);
          this.hitstopTimer = 0.04;
          if (enemy.hp <= 0 && !enemy.dead) this.killEnemy(enemy);
        }
      }
    } else {
      const moveSpeed = this.blocking ? 4.2 : 7.8;
      const wish = new THREE.Vector3()
        .addScaledVector(right, this.moveX)
        .addScaledVector(forward, this.moveY);
      if (wish.lengthSq() > 1) wish.normalize();
      this.playerVel.lerp(wish.multiplyScalar(moveSpeed), dt * 11);
    }

    this.playerPos.addScaledVector(this.playerVel, dt);
    const bound = this.arena.halfSize - 1.1;
    this.playerPos.x = Math.max(-bound, Math.min(bound, this.playerPos.x));
    this.playerPos.z = Math.max(-bound, Math.min(bound, this.playerPos.z));

    // Simple pillar push-out for player
    for (const p of this.arena.pillarPositions) {
      const dx = this.playerPos.x - p.x;
      const dz = this.playerPos.z - p.y;
      const minR = 1.45;
      if (Math.abs(dx) < minR && Math.abs(dz) < minR) {
        if (Math.abs(dx) > Math.abs(dz)) {
          this.playerPos.x = p.x + Math.sign(dx || 1) * minR;
        } else {
          this.playerPos.z = p.y + Math.sign(dz || 1) * minR;
        }
      }
    }

    // Hold object in front of camera
    if (this.heldProp) {
      const holdPos = this.playerPos
        .clone()
        .addScaledVector(this.getAimDirection(false), 2.35)
        .add(new THREE.Vector3(0, -0.2, 0));
      const t = this.heldProp.body.translation();
      this.heldProp.body.setLinvel(
        {
          x: (holdPos.x - t.x) * 18,
          y: (holdPos.y - t.y) * 18,
          z: (holdPos.z - t.z) * 18,
        },
        true
      );
    }

    // Step Rapier physics
    this.world.timestep = Math.min(0.033, dt);
    this.world.step();

    // Sync throwables & check thrown impacts on enemies
    for (const prop of this.arena.throwables) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(t.x, t.y, t.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (prop.thrownTimer > 0) {
        prop.thrownTimer -= dt;
        const v = prop.body.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        if (speed > 7) {
          for (const enemy of this.enemies) {
            if (enemy.dead) continue;
            const et = enemy.torso.body.translation();
            const dist = Math.hypot(et.x - t.x, et.y - t.y, et.z - t.z);
            if (dist < 1.35) {
              enemy.hp -= 44;
              enemy.stunTimer = 2.0;
              const dir = new THREE.Vector3(v.x, 0.5, v.z).normalize();
              applyImpulseToRagdoll(enemy, dir.multiplyScalar(42), 5.5);
              this.spawnParticles(new THREE.Vector3(t.x, t.y, t.z), 0xa65eff, 14, 10);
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

      // Wall/floor bounce or impact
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

      // Enemy hit check
      if (!remove) {
        for (const enemy of this.enemies) {
          if (enemy.dead || proj.hitEnemyIds.has(enemy.id)) continue;
          const et = enemy.torso.body.translation();
          const dist = Math.hypot(et.x - proj.pos.x, et.y - proj.pos.y, et.z - proj.pos.z);
          if (dist < proj.radius + (enemy.archetype === 'brute' ? 1.05 : 0.85)) {
            proj.hitEnemyIds.add(enemy.id);
            const form = SPELL_FORM_MAP[proj.spell.form];
            const isHeavy = proj.spell.seal === 'heavyMass';
            const dir = proj.vel.clone().normalize();
            if (proj.spell.seal === 'gravityPull') dir.multiplyScalar(-1);
            this.applySpellHit(enemy, proj.spell, form.baseDamage * (isHeavy ? 1.3 : 1), dir, form.baseForce * (isHeavy ? 1.55 : 1));
            this.sound.playImpact(isHeavy ? 1.4 : 0.9);
            this.hitstopTimer = Math.max(this.hitstopTimer, isHeavy ? 0.045 : 0.02);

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

    // Update delayed Echo pulses
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pu = this.pulses[i];
      pu.timer -= dt;
      pu.mesh.rotation.y += dt * 4.5;
      const tNorm = 1 - Math.max(0, pu.timer / pu.maxTimer);
      pu.mesh.scale.setScalar(0.8 + tNorm * 1.15);

      // Gravity pull during delay if paired with pull/void
      if (pu.spell.essence === 'void' || pu.spell.seal === 'gravityPull') {
        for (const enemy of this.enemies) {
          if (enemy.dead) continue;
          const et = enemy.torso.body.translation();
          const delta = new THREE.Vector3(pu.pos.x - et.x, 0, pu.pos.z - et.z);
          const dist = delta.length();
          if (dist < pu.radius && dist > 0.6) {
            const pull = delta.normalize().multiplyScalar(28 * dt);
            enemy.torso.body.applyImpulse({ x: pull.x, y: 0, z: pull.z }, true);
          }
        }
      }

      if (pu.timer <= 0) {
        this.scene.remove(pu.mesh);
        pu.mesh.geometry.dispose();
        this.spawnRing(pu.pos, ESSENCE_MAP[pu.spell.essence].emissive, pu.radius, 0.38);
        this.spawnParticles(pu.pos, ESSENCE_MAP[pu.spell.essence].emissive, 20, 12);
        this.sound.playImpact(1.5);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);

        for (const enemy of this.enemies) {
          if (enemy.dead) continue;
          const et = enemy.torso.body.translation();
          const dVec = new THREE.Vector3(et.x - pu.pos.x, 0, et.z - pu.pos.z);
          const dist = dVec.length();
          if (dist > pu.radius) continue;
          const pushDir = dist > 0.05 ? dVec.normalize() : new THREE.Vector3(0, 1, 0);
          pushDir.y = 0.52;
          pushDir.normalize();
          this.applySpellHit(enemy, pu.spell, 38, pushDir, 36);
        }
        this.pulses.splice(i, 1);
      }
    }

    // Update Active Ragdoll Enemies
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

      // Wall & Pillar Slam Damage detection!
      const speedDrop = e.prevVel.length() - curVel.length();
      if (speedDrop > 7.5 && e.slamCooldown <= 0 && e.prevVel.length() > 9.5) {
        const nearWall = Math.abs(t.x) > this.arena.halfSize - 1.65 || Math.abs(t.z) > this.arena.halfSize - 1.65;
        let nearPillar = false;
        for (const p of this.arena.pillarPositions) {
          if (Math.hypot(t.x - p.x, t.z - p.y) < 1.95) {
            nearPillar = true;
            break;
          }
        }
        if (nearWall || nearPillar) {
          e.slamCooldown = 0.55;
          const slamDmg = Math.round(speedDrop * 2.1);
          e.hp -= slamDmg;
          e.stunTimer = Math.max(e.stunTimer, 1.3);
          this.sound.playWallSlam(speedDrop / 10);
          this.spawnParticles(new THREE.Vector3(t.x, t.y, t.z), 0xc9b5a0, 12, 8);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          this.showBanner(`DUVAR ÇARPMASI +${slamDmg}`, 0.75);
          if (e.hp <= 0) {
            this.killEnemy(e);
            continue;
          }
        }
      }
      e.prevVel.copy(curVel);

      // Upright Active Ragdoll balance & AI chase when not stunned
      if (e.stunTimer <= 0) {
        const targetY = (e.archetype === 'brute' ? 1.72 : 1.34);
        const heightErr = targetY - t.y;
        const uprightImpulse = heightErr * (e.archetype === 'brute' ? 42 : 20) - v.y * (e.archetype === 'brute' ? 6 : 3);
        e.torso.body.applyImpulse({ x: 0, y: Math.max(-18, Math.min(28, uprightImpulse)) * dt * 10, z: 0 }, true);

        // Keep head roughly above torso
        const ht = e.head.body.translation();
        e.head.body.applyImpulse({ x: (t.x - ht.x) * 4 * dt, y: 11 * dt, z: (t.z - ht.z) * 4 * dt }, true);

        const toPlayer = new THREE.Vector3(this.playerPos.x - t.x, 0, this.playerPos.z - t.z);
        const dist = toPlayer.length();
        const slow = e.frostTimer > 0 ? 0.35 : 1;

        if (dist > 1.85 && e.windupTimer <= 0) {
          const speed = (e.archetype === 'brute' ? 3.2 : 5.0) * slow;
          const desired = toPlayer.normalize().multiplyScalar(speed);
          e.torso.body.setLinvel({ x: THREE.MathUtils.lerp(v.x, desired.x, dt * 6), y: v.y, z: THREE.MathUtils.lerp(v.z, desired.z, dt * 6) }, true);
        } else if (dist <= 2.4 && e.attackCooldown <= 0 && e.windupTimer <= 0) {
          e.windupTimer = e.archetype === 'brute' ? 0.68 : 0.48; // Parry window telegraph!
        }

        if (e.windupTimer > 0) {
          e.windupTimer -= dt;
          if (e.windupTimer <= 0) {
            e.attackCooldown = e.archetype === 'brute' ? 1.85 : 1.3;
            if (dist < 2.95) {
              if (this.blocking && this.parryWindow > 0) {
                // Successful PARRY!
                this.sound.playParry();
                this.hitstopTimer = 0.085;
                this.shakeIntensity = Math.max(this.shakeIntensity, 0.36);
                this.showBanner('PARRY!', 0.9);
                e.stunTimer = 2.6;
                e.hp -= 22;
                const push = toPlayer.normalize().multiplyScalar(-44);
                push.y = 10;
                applyImpulseToRagdoll(e, push, 6);
                this.spawnRing(this.playerPos.clone().addScaledVector(forward, 1.3), 0xffd97d, 5.5, 0.32, forward);
                if (e.hp <= 0) this.killEnemy(e);
              } else {
                const rawDmg = e.archetype === 'brute' ? 16 : 9;
                const finalDmg = this.blocking ? Math.round(rawDmg * 0.25) : rawDmg;
                this.save.hp = Math.max(0, this.save.hp - finalDmg);
                if (!this.blocking) {
                  this.damageFlash = 1;
                  this.shakeIntensity = Math.max(this.shakeIntensity, 0.26);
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

      syncRagdollVisuals(e, this.playerPos);
    }

    // Room cleared -> advance Room / Floor & Auto-Save!
    if (aliveCount === 0 && !this.gameOver) {
      if (this.roomClearDelay <= 0) {
        this.roomClearDelay = 1.8;
        this.sound.playRoomClear();
        this.save.hp = Math.min(this.save.maxHp, this.save.hp + 15);
        this.showBanner('ODA TEMİZLENDİ · +15 CAN', 1.6);
      } else {
        this.roomClearDelay -= dt;
        if (this.roomClearDelay <= 0) {
          this.save.room += 1;
          if (this.save.room > 4) {
            this.save.room = 1;
            this.save.floor += 1;
            if (this.save.floor > 6) {
              this.save.loopCount += 1;
            }
          }
          saveRunSave(this.save);
          this.spawnRoomEnemies();
          this.showBanner(
            this.save.loopCount > 0
              ? `DÖNGÜ ${this.save.loopCount} · FLOOR ${this.save.floor} ROOM ${this.save.room}`
              : `FLOOR ${this.save.floor} · ROOM ${this.save.room}`,
            1.9
          );
        }
      }
    }

    // Update particles & rings
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 18 * dt;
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
  }

  private onProjectileDetonate(proj: Projectile): void {
    const col = ESSENCE_MAP[proj.spell.essence].emissive;
    if (proj.spell.seal === 'gravityPull') {
      this.schedulePulse(proj.pos, 7.2, proj.spell, 0.9);
      return;
    }
    if (proj.spell.seal === 'echoDelay') {
      this.schedulePulse(proj.pos, 6.8, proj.spell, 0.95);
      return;
    }

    this.spawnRing(proj.pos, col, 4.4, 0.3);
    this.spawnParticles(proj.pos, col, 14, 10);

    // Small splash push on heavy orb impact
    if (proj.spell.form === 'heavyOrb') {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const et = e.torso.body.translation();
        const dVec = new THREE.Vector3(et.x - proj.pos.x, 0, et.z - proj.pos.z);
        const dist = dVec.length();
        if (dist < 4.5 && dist > 0.05) {
          const out = dVec.normalize();
          out.y = 0.45;
          applyImpulseToRagdoll(e, out.normalize().multiplyScalar(22), 2.5);
        }
      }
    }
  }

  private updateCameraAndHands(dt: number): void {
    const speedMag = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (speedMag > 0.4) this.bobPhase += dt * (4 + speedMag * 0.7);
    const bobY = Math.sin(this.bobPhase) * 0.045 * Math.min(1, speedMag / 6);

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.45);
    const sx = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
    const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.45;

    this.camera.position.set(this.playerPos.x + sx, this.playerPos.y + bobY + sy, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Gauntlet viewmodel motion
    this.leftHandGroup.position.set(
      -0.46 + this.blockVisual * 0.24,
      -0.36 + this.blockVisual * 0.14 + Math.cos(this.bobPhase) * 0.015,
      -0.68 + this.leftRecoil * 0.18 + this.blockVisual * 0.12
    );
    this.leftHandGroup.rotation.set(this.leftRecoil * 0.35, this.blockVisual * 0.45, 0);

    this.rightHandGroup.position.set(
      0.46,
      -0.36 + Math.sin(this.bobPhase) * 0.015,
      -0.68 + this.rightRecoil * 0.22
    );
    this.rightHandGroup.rotation.set(this.rightRecoil * 0.42, 0, 0);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.running && !this.paused) {
      this.stepSimulation(dt);
    }

    // Subtle brazier flicker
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
        defenseCooldownRatio: this.bashCd / 1.25,
        blocking: this.blocking,
        canGrab: Boolean(!this.heldProp && this.findNearestGrabbable()),
        isHolding: Boolean(this.heldProp),
        bannerText: this.bannerText,
        damageFlash: this.damageFlash,
        hitMarker: this.hitMarker,
        gameOver: this.gameOver,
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
