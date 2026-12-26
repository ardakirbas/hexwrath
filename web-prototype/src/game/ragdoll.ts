import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';

export type EnemyArchetype = 'runner' | 'brute';

interface LimbPart {
  body: RAPIER_NS.RigidBody;
  mesh: THREE.Mesh;
  colliderHandle: number;
  offsetY: number;
}

export interface RagdollEnemy {
  id: number;
  archetype: EnemyArchetype;
  hp: number;
  maxHp: number;
  dead: boolean;
  deadTimer: number;
  stunTimer: number;
  attackCooldown: number;
  windupTimer: number;
  frostTimer: number;
  burnTimer: number;
  voidTimer: number;
  slamCooldown: number;
  prevVel: THREE.Vector3;
  torso: LimbPart;
  head: LimbPart;
  leftArm: LimbPart;
  rightArm: LimbPart;
  leftLeg: LimbPart;
  rightLeg: LimbPart;
  parts: LimbPart[];
  allColliderHandles: Set<number>;
  baseMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshBasicMaterial;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  eyeMesh: THREE.Mesh;
}

let nextEnemyId = 1;

export function createRagdollEnemy(
  scene: THREE.Scene,
  RAPIER: typeof RAPIER_NS,
  world: RAPIER_NS.World,
  pos: THREE.Vector3,
  archetype: EnemyArchetype,
  scaleMult = 1
): RagdollEnemy {
  const isBrute = archetype === 'brute';
  const s = (isBrute ? 1.28 : 0.96) * Math.min(1.35, scaleMult);
  const density = isBrute ? 2.4 : 1.15;

  const baseColor = isBrute ? 0x3a2a33 : 0x2c2838;
  const accentColor = isBrute ? 0xff4500 : 0xa65eff;

  const baseMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: isBrute ? 0.42 : 0.62,
    metalness: isBrute ? 0.65 : 0.28,
  });
  const coreMat = new THREE.MeshBasicMaterial({ color: accentColor });

  const makePart = (
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    colDesc: RAPIER_NS.ColliderDesc,
    worldPos: THREE.Vector3
  ): LimbPart => {
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.copy(worldPos);
    scene.add(mesh);

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(worldPos.x, worldPos.y, worldPos.z)
        .setLinearDamping(0.45)
        .setAngularDamping(0.65)
    );
    const col = world.createCollider(
      colDesc.setDensity(density).setRestitution(0.32).setFriction(0.7),
      body
    );

    return { body, mesh, colliderHandle: col.handle, offsetY: worldPos.y - pos.y };
  };

  // Torso
  const tw = 0.62 * s;
  const th = 0.88 * s;
  const td = 0.38 * s;
  const torsoPos = pos.clone().add(new THREE.Vector3(0, 1.38 * s, 0));
  const torso = makePart(
    new THREE.BoxGeometry(tw, th, td),
    baseMat,
    RAPIER.ColliderDesc.cuboid(tw * 0.5, th * 0.5, td * 0.5),
    torsoPos
  );

  // Head
  const hr = 0.25 * s;
  const headPos = torsoPos.clone().add(new THREE.Vector3(0, th * 0.5 + hr + 0.05 * s, 0));
  const head = makePart(
    new THREE.BoxGeometry(hr * 1.8, hr * 1.8, hr * 1.8),
    baseMat,
    RAPIER.ColliderDesc.ball(hr),
    headPos
  );

  // Glowing visor eye on head
  const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(hr * 1.25, hr * 0.35, 0.08 * s), coreMat);
  eyeMesh.position.set(0, 0, hr * 0.92);
  head.mesh.add(eyeMesh);

  // Arms
  const aw = 0.2 * s;
  const ah = 0.62 * s;
  const leftArmPos = torsoPos.clone().add(new THREE.Vector3(-(tw * 0.5 + aw * 0.72), 0.08 * s, 0));
  const rightArmPos = torsoPos.clone().add(new THREE.Vector3(tw * 0.5 + aw * 0.72, 0.08 * s, 0));
  const leftArm = makePart(
    new THREE.BoxGeometry(aw, ah, aw),
    baseMat,
    RAPIER.ColliderDesc.cuboid(aw * 0.5, ah * 0.5, aw * 0.5),
    leftArmPos
  );
  const rightArm = makePart(
    new THREE.BoxGeometry(aw, ah, aw),
    baseMat,
    RAPIER.ColliderDesc.cuboid(aw * 0.5, ah * 0.5, aw * 0.5),
    rightArmPos
  );

  // Legs
  const lw = 0.22 * s;
  const lh = 0.72 * s;
  const leftLegPos = torsoPos.clone().add(new THREE.Vector3(-tw * 0.26, -(th * 0.5 + lh * 0.52), 0));
  const rightLegPos = torsoPos.clone().add(new THREE.Vector3(tw * 0.26, -(th * 0.5 + lh * 0.52), 0));
  const leftLeg = makePart(
    new THREE.BoxGeometry(lw, lh, lw),
    baseMat,
    RAPIER.ColliderDesc.cuboid(lw * 0.5, lh * 0.5, lw * 0.5),
    leftLegPos
  );
  const rightLeg = makePart(
    new THREE.BoxGeometry(lw, lh, lw),
    baseMat,
    RAPIER.ColliderDesc.cuboid(lw * 0.5, lh * 0.5, lw * 0.5),
    rightLegPos
  );

  // Connect limbs to torso via spherical impulse joints (True multi-part ragdoll!)
  const attachSpherical = (
    a: RAPIER_NS.RigidBody,
    b: RAPIER_NS.RigidBody,
    anchorA: { x: number; y: number; z: number },
    anchorB: { x: number; y: number; z: number }
  ) => {
    world.createImpulseJoint(RAPIER.JointData.spherical(anchorA, anchorB), a, b, true);
  };

  attachSpherical(torso.body, head.body, { x: 0, y: th * 0.52, z: 0 }, { x: 0, y: -hr, z: 0 });
  attachSpherical(
    torso.body,
    leftArm.body,
    { x: -(tw * 0.5 + aw * 0.4), y: th * 0.34, z: 0 },
    { x: 0, y: ah * 0.46, z: 0 }
  );
  attachSpherical(
    torso.body,
    rightArm.body,
    { x: tw * 0.5 + aw * 0.4, y: th * 0.34, z: 0 },
    { x: 0, y: ah * 0.46, z: 0 }
  );
  attachSpherical(
    torso.body,
    leftLeg.body,
    { x: -tw * 0.26, y: -th * 0.5, z: 0 },
    { x: 0, y: lh * 0.48, z: 0 }
  );
  attachSpherical(
    torso.body,
    rightLeg.body,
    { x: tw * 0.26, y: -th * 0.5, z: 0 },
    { x: 0, y: lh * 0.48, z: 0 }
  );

  // Diegetic floating HP bar above head
  const hpBarBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95 * s, 0.11 * s),
    new THREE.MeshBasicMaterial({ color: 0x0b0a10, side: THREE.DoubleSide })
  );
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.89 * s, 0.065 * s),
    new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide })
  );
  hpBarFill.position.z = 0.005;
  hpBarBg.add(hpBarFill);
  scene.add(hpBarBg);

  const parts = [torso, head, leftArm, rightArm, leftLeg, rightLeg];
  const allColliderHandles = new Set(parts.map((p) => p.colliderHandle));
  const maxHp = Math.round((isBrute ? 135 : 68) * scaleMult);

  return {
    id: nextEnemyId++,
    archetype,
    hp: maxHp,
    maxHp,
    dead: false,
    deadTimer: 0,
    stunTimer: 0,
    attackCooldown: 0.9 + Math.random() * 0.6,
    windupTimer: 0,
    frostTimer: 0,
    burnTimer: 0,
    voidTimer: 0,
    slamCooldown: 0,
    prevVel: new THREE.Vector3(),
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    parts,
    allColliderHandles,
    baseMat,
    coreMat,
    hpBarBg,
    hpBarFill,
    eyeMesh,
  };
}

export function applyImpulseToRagdoll(enemy: RagdollEnemy, impulse: THREE.Vector3, torqueAmount = 2.6): void {
  enemy.torso.body.applyImpulse(impulse, true);
  enemy.head.body.applyImpulse(
    { x: impulse.x * 0.35, y: impulse.y * 0.45, z: impulse.z * 0.35 },
    true
  );
  enemy.leftArm.body.applyImpulse(
    { x: impulse.x * 0.2, y: impulse.y * 0.25, z: impulse.z * 0.2 },
    true
  );
  enemy.rightArm.body.applyImpulse(
    { x: impulse.x * 0.2, y: impulse.y * 0.25, z: impulse.z * 0.2 },
    true
  );
  enemy.torso.body.applyTorqueImpulse(
    {
      x: (Math.random() - 0.5) * torqueAmount,
      y: (Math.random() - 0.5) * torqueAmount,
      z: (Math.random() - 0.5) * torqueAmount,
    },
    true
  );
}

export function syncRagdollVisuals(enemy: RagdollEnemy, cameraPos: THREE.Vector3): void {
  for (const part of enemy.parts) {
    const t = part.body.translation();
    const r = part.body.rotation();
    part.mesh.position.set(t.x, t.y, t.z);
    part.mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }

  // Update visual tint for Frost / Burn / Void / Windup
  if (enemy.dead) {
    enemy.baseMat.color.setHex(0x1a1820);
    enemy.coreMat.color.setHex(0x3a3540);
    enemy.hpBarBg.visible = false;
    return;
  }

  if (enemy.frostTimer > 0) {
    enemy.baseMat.color.setHex(0x337c94);
    enemy.coreMat.color.setHex(0x5ef2ff);
  } else if (enemy.burnTimer > 0) {
    enemy.baseMat.color.setHex(0x7d321c);
    enemy.coreMat.color.setHex(0xff842b);
  } else if (enemy.voidTimer > 0) {
    enemy.baseMat.color.setHex(0x4b2475);
    enemy.coreMat.color.setHex(0xc88fff);
  } else if (enemy.windupTimer > 0) {
    enemy.baseMat.color.setHex(0x6b2029);
    enemy.coreMat.color.setHex(0xffea70); // Parry telegraph!
  } else {
    enemy.baseMat.color.setHex(enemy.archetype === 'brute' ? 0x3a2a33 : 0x2c2838);
    enemy.coreMat.color.setHex(enemy.archetype === 'brute' ? 0xff4500 : 0xa65eff);
  }

  const ratio = Math.max(0, enemy.hp / enemy.maxHp);
  enemy.hpBarFill.scale.x = Math.max(0.001, ratio);
  enemy.hpBarFill.position.x = -(1 - ratio) * 0.44 * (enemy.archetype === 'brute' ? 1.28 : 0.96);

  const hpPos = enemy.head.mesh.position;
  enemy.hpBarBg.position.set(hpPos.x, hpPos.y + (enemy.archetype === 'brute' ? 0.68 : 0.56), hpPos.z);
  enemy.hpBarBg.lookAt(cameraPos);
  enemy.hpBarBg.visible = true;
}

export function disposeRagdollEnemy(scene: THREE.Scene, world: RAPIER_NS.World, enemy: RagdollEnemy): void {
  for (const part of enemy.parts) {
    scene.remove(part.mesh);
    part.mesh.geometry.dispose();
    world.removeRigidBody(part.body);
  }
  scene.remove(enemy.hpBarBg);
  enemy.baseMat.dispose();
  enemy.coreMat.dispose();
}
