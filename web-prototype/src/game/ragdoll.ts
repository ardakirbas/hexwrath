import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';

export type EnemyArchetype = 'runner' | 'brute' | 'caster';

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
  lightTimer: number;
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
  armorMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshBasicMaterial;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  scale: number;
}

let nextEnemyId = 1;
const sharedShadowGeo = new THREE.CircleGeometry(0.9, 18);
const sharedShadowMat = new THREE.MeshBasicMaterial({
  color: 0x050408,
  transparent: true,
  opacity: 0.56,
  depthWrite: false,
});

export function createRagdollEnemy(
  scene: THREE.Scene,
  RAPIER: typeof RAPIER_NS,
  world: RAPIER_NS.World,
  pos: THREE.Vector3,
  archetype: EnemyArchetype,
  scaleMult = 1
): RagdollEnemy {
  const isBrute = archetype === 'brute';
  const isCaster = archetype === 'caster';
  const s = (isBrute ? 1.3 : isCaster ? 1.04 : 0.96) * Math.min(1.28, scaleMult);
  const density = isBrute ? 3.2 : isCaster ? 1.4 : 1.7;

  const baseColor = isBrute ? 0x382832 : isCaster ? 0x261f38 : 0x2d293a;
  const armorColor = isBrute ? 0x6b4e38 : isCaster ? 0x4b3b63 : 0x454054;
  const accentColor = isBrute ? 0xff5a26 : isCaster ? 0xa65eff : 0x5ef2ff;

  const baseMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: isBrute ? 0.42 : 0.62,
    metalness: isBrute ? 0.72 : 0.35,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: armorColor,
    roughness: 0.38,
    metalness: 0.78,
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
        .setLinearDamping(0.85)
        .setAngularDamping(1.35)
    );
    const col = world.createCollider(
      colDesc.setDensity(density).setRestitution(0.22).setFriction(0.88),
      body
    );

    return { body, mesh, colliderHandle: col.handle, offsetY: worldPos.y - pos.y };
  };

  // Torso
  const tw = 0.62 * s;
  const th = 0.88 * s;
  const td = 0.38 * s;
  const torsoPos = pos.clone().add(new THREE.Vector3(0, 1.32 * s, 0));
  const torso = makePart(
    new THREE.BoxGeometry(tw, th, td),
    baseMat,
    RAPIER.ColliderDesc.cuboid(tw * 0.5, th * 0.5, td * 0.5),
    torsoPos
  );

  // Chest rune core
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14 * s, 0), coreMat);
  chestCore.position.set(0, 0.08 * s, td * 0.52);
  torso.mesh.add(chestCore);

  // Pauldrons (bold silhouette!)
  const pauldronGeo = new THREE.BoxGeometry(0.28 * s, 0.22 * s, 0.36 * s);
  const leftPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  leftPauldron.position.set(-(tw * 0.5 + 0.1 * s), th * 0.38, 0);
  torso.mesh.add(leftPauldron);
  const rightPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  rightPauldron.position.set(tw * 0.5 + 0.1 * s, th * 0.38, 0);
  torso.mesh.add(rightPauldron);

  // Head
  const hr = 0.25 * s;
  const headPos = torsoPos.clone().add(new THREE.Vector3(0, th * 0.5 + hr + 0.05 * s, 0));
  const head = makePart(
    new THREE.BoxGeometry(hr * 1.8, hr * 1.8, hr * 1.8),
    armorMat,
    RAPIER.ColliderDesc.ball(hr),
    headPos
  );

  // Glowing visor eye on head
  const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(hr * 1.32, hr * 0.34, 0.08 * s), coreMat);
  eyeMesh.position.set(0, 0.02 * s, hr * 0.92);
  head.mesh.add(eyeMesh);

  // Horns / Hood crown for unmistakable dark-fantasy silhouettes
  const hornGeo = new THREE.ConeGeometry(0.065 * s, (isBrute ? 0.42 : isCaster ? 0.36 : 0.24) * s, 5);
  const hornL = new THREE.Mesh(hornGeo, isCaster ? coreMat : armorMat);
  hornL.position.set(-hr * 0.72, hr * 0.92, 0);
  hornL.rotation.z = 0.35;
  head.mesh.add(hornL);
  const hornR = new THREE.Mesh(hornGeo, isCaster ? coreMat : armorMat);
  hornR.position.set(hr * 0.72, hr * 0.92, 0);
  hornR.rotation.z = -0.35;
  head.mesh.add(hornR);

  // Arms
  const aw = 0.2 * s;
  const ah = 0.62 * s;
  const leftArmPos = torsoPos.clone().add(new THREE.Vector3(-(tw * 0.5 + aw * 0.72), 0.06 * s, 0));
  const rightArmPos = torsoPos.clone().add(new THREE.Vector3(tw * 0.5 + aw * 0.72, 0.06 * s, 0));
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
  const lh = 0.7 * s;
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

  // Spherical impulse joints (True multi-part ragdoll)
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

  // Ground contact shadow (huge 3D readability boost on mobile!)
  const shadowMesh = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.scale.setScalar(s * 0.85);
  shadowMesh.position.set(pos.x, 0.03, pos.z);
  scene.add(shadowMesh);

  const parts = [torso, head, leftArm, rightArm, leftLeg, rightLeg];
  const allColliderHandles = new Set(parts.map((p) => p.colliderHandle));
  const maxHp = Math.round((isBrute ? 155 : isCaster ? 78 : 68) * scaleMult);

  return {
    id: nextEnemyId++,
    archetype,
    hp: maxHp,
    maxHp,
    dead: false,
    deadTimer: 0,
    stunTimer: 0,
    attackCooldown: 1.0 + Math.random() * 0.6,
    windupTimer: 0,
    frostTimer: 0,
    burnTimer: 0,
    voidTimer: 0,
    lightTimer: 0,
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
    armorMat,
    coreMat,
    hpBarBg,
    hpBarFill,
    shadowMesh,
    scale: s,
  };
}

/**
 * Kütle-bağımsız, yere sağlam basan ragdoll fırlatma!
 * Düşmanları gökyüzüne roket gibi değil, tok bir hızla duvara/sütuna çarptırır.
 */
export function applyKnockbackToRagdoll(
  enemy: RagdollEnemy,
  dir: THREE.Vector3,
  targetSpeed: number,
  liftSpeed = 3.2,
  spin = 1.8
): void {
  const massMult = enemy.archetype === 'brute' ? 0.78 : 1.0;
  const speed = Math.min(20, targetSpeed * massMult);
  const up = Math.min(5.6, Math.max(0.8, liftSpeed * massMult));

  const horiz = new THREE.Vector3(dir.x, 0, dir.z);
  if (horiz.lengthSq() > 0.0001) horiz.normalize();
  const desired = { x: horiz.x * speed, y: up, z: horiz.z * speed };

  enemy.torso.body.setLinvel(desired, true);
  enemy.head.body.setLinvel({ x: desired.x * 0.9, y: desired.y * 0.85, z: desired.z * 0.9 }, true);
  enemy.leftArm.body.setLinvel({ x: desired.x * 1.05, y: desired.y * 0.7, z: desired.z * 1.05 }, true);
  enemy.rightArm.body.setLinvel({ x: desired.x * 1.05, y: desired.y * 0.7, z: desired.z * 1.05 }, true);

  const m = Math.max(0.15, enemy.torso.body.mass());
  enemy.torso.body.applyTorqueImpulse(
    {
      x: (Math.random() - 0.5) * spin * m,
      y: (Math.random() - 0.5) * spin * m,
      z: (Math.random() - 0.5) * spin * m,
    },
    true
  );
}

export function syncRagdollVisuals(enemy: RagdollEnemy, cameraPos: THREE.Vector3): void {
  for (const part of enemy.parts) {
    const t = part.body.translation();
    // Hard safety clamp so no limb ever escapes skyward
    if (t.y > 7.8) {
      part.body.setTranslation({ x: t.x, y: 7.8, z: t.z }, true);
      const v = part.body.linvel();
      if (v.y > 0) part.body.setLinvel({ x: v.x, y: -1.5, z: v.z }, true);
    }
    const r = part.body.rotation();
    part.mesh.position.set(t.x, Math.min(7.8, t.y), t.z);
    part.mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }

  const tt = enemy.torso.body.translation();
  enemy.shadowMesh.position.set(tt.x, 0.03, tt.z);
  const heightFade = Math.max(0.15, 1 - Math.max(0, tt.y - 1.2) * 0.16);
  enemy.shadowMesh.scale.setScalar(enemy.scale * 0.85 * heightFade);

  if (enemy.dead) {
    enemy.baseMat.color.setHex(0x18161e);
    enemy.armorMat.color.setHex(0x23202a);
    enemy.coreMat.color.setHex(0x3a3540);
    enemy.hpBarBg.visible = false;
    return;
  }

  const defaultBase = enemy.archetype === 'brute' ? 0x382832 : enemy.archetype === 'caster' ? 0x261f38 : 0x2d293a;
  const defaultCore = enemy.archetype === 'brute' ? 0xff5a26 : enemy.archetype === 'caster' ? 0xa65eff : 0x5ef2ff;

  if (enemy.frostTimer > 0) {
    enemy.baseMat.color.setHex(0x2c7894);
    enemy.coreMat.color.setHex(0x5ef2ff);
  } else if (enemy.burnTimer > 0) {
    enemy.baseMat.color.setHex(0x82301a);
    enemy.coreMat.color.setHex(0xff842b);
  } else if (enemy.voidTimer > 0) {
    enemy.baseMat.color.setHex(0x4d227a);
    enemy.coreMat.color.setHex(0xc88fff);
  } else if (enemy.lightTimer > 0) {
    enemy.baseMat.color.setHex(0x8c7335);
    enemy.coreMat.color.setHex(0xffea8a);
  } else if (enemy.windupTimer > 0) {
    enemy.baseMat.color.setHex(0x70202b);
    enemy.coreMat.color.setHex(0xffe966);
  } else {
    enemy.baseMat.color.setHex(defaultBase);
    enemy.coreMat.color.setHex(defaultCore);
  }

  const ratio = Math.max(0, enemy.hp / enemy.maxHp);
  enemy.hpBarFill.scale.x = Math.max(0.001, ratio);
  enemy.hpBarFill.position.x = -(1 - ratio) * 0.44 * enemy.scale;

  const hpPos = enemy.head.mesh.position;
  enemy.hpBarBg.position.set(hpPos.x, hpPos.y + 0.62 * enemy.scale, hpPos.z);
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
  scene.remove(enemy.shadowMesh);
  enemy.baseMat.dispose();
  enemy.armorMat.dispose();
  enemy.coreMat.dispose();
}
