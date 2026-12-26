import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';

export interface ThrowableProp {
  id: number;
  mesh: THREE.Mesh;
  body: RAPIER_NS.RigidBody;
  colliderHandle: number;
  radius: number;
  thrownTimer: number;
  held: boolean;
}

export interface ArenaContext {
  group: THREE.Group;
  halfSize: number;
  wallHeight: number;
  throwables: ThrowableProp[];
  wallHandles: Set<number>;
  pillarPositions: THREE.Vector2[];
  brazierLights: THREE.PointLight[];
  spawnThrowable: (pos: THREE.Vector3, kind?: 'stone' | 'rune') => ThrowableProp;
}

function makeStoneTexture(baseHex: string, mortarHex: string, tiles = 6): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, size, size);

  const cell = size / tiles;
  for (let y = 0; y < tiles; y++) {
    const offset = y % 2 === 0 ? 0 : cell * 0.5;
    for (let x = -1; x <= tiles; x++) {
      const shade = (Math.random() - 0.5) * 18;
      const col = new THREE.Color(baseHex);
      col.offsetHSL(0, 0, shade / 255);
      ctx.fillStyle = `#${col.getHexString()}`;
      ctx.fillRect(x * cell + offset + 2, y * cell + 2, cell - 4, cell - 4);
      // Subtle highlight bevel
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(x * cell + offset + 2, y * cell + 2, cell - 4, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x * cell + offset + 2, y * cell + cell - 5, cell - 4, 3);
    }
  }

  // Stylized painterly grain
  for (let i = 0; i < 650; i++) {
    const gx = Math.random() * size;
    const gy = Math.random() * size;
    const gs = 1 + Math.random() * 2.4;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,240,220,0.035)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(gx, gy, gs, gs);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildArena(
  scene: THREE.Scene,
  RAPIER: typeof RAPIER_NS,
  world: RAPIER_NS.World
): ArenaContext {
  const halfSize = 15;
  const wallHeight = 9.5;
  const group = new THREE.Group();
  const wallHandles = new Set<number>();
  const throwables: ThrowableProp[] = [];
  const brazierLights: THREE.PointLight[] = [];

  // Dark atmospheric stylized mood
  scene.background = new THREE.Color(0x0b0a10);
  scene.fog = new THREE.FogExp2(0x100e18, 0.032);

  // Lighting: cool moonlight key + subtle warm/violet rim
  const hemi = new THREE.HemisphereLight(0x6e7da6, 0x1a141c, 0.78);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xcdd6f5, 0.9);
  dir.position.set(10, 22, 8);
  scene.add(dir);

  // Textures
  const floorTex = makeStoneTexture('#24222c', '#121018', 4);
  floorTex.repeat.set(6, 6);
  const wallTex = makeStoneTexture('#2c2833', '#15121c', 4);
  wallTex.repeat.set(5, 2);
  const pillarTex = makeStoneTexture('#383340', '#191521', 3);
  pillarTex.repeat.set(1, 3);

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.78,
    metalness: 0.14,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.85,
    metalness: 0.1,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    map: pillarTex,
    roughness: 0.72,
    metalness: 0.22,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x6b5134,
    roughness: 0.45,
    metalness: 0.75,
  });

  // Floor
  const floorGeo = new THREE.BoxGeometry(halfSize * 2 + 2, 1, halfSize * 2 + 2);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.5;
  group.add(floorMesh);

  const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(halfSize + 1, 0.5, halfSize + 1).setFriction(0.9), floorBody);

  // Invisible ceiling collider so nothing ever escapes upward
  const ceilBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, wallHeight + 0.5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(halfSize + 1, 0.5, halfSize + 1).setRestitution(0.2), ceilBody);

  // Center ritual floor ring (visual anchor)
  const ritualRing = new THREE.Mesh(
    new THREE.RingGeometry(3.2, 3.6, 36),
    new THREE.MeshBasicMaterial({ color: 0xff6429, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  ritualRing.rotation.x = -Math.PI / 2;
  ritualRing.position.y = 0.02;
  group.add(ritualRing);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(6.8, 7.05, 48),
    new THREE.MeshBasicMaterial({ color: 0x5ef2ff, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.015;
  group.add(outerRing);

  // Walls (N, S, E, W)
  const wallThickness = 1.4;
  const wallDefs: Array<[number, number, number, number]> = [
    [0, -halfSize - wallThickness * 0.5, halfSize * 2 + wallThickness * 2, wallThickness],
    [0, halfSize + wallThickness * 0.5, halfSize * 2 + wallThickness * 2, wallThickness],
    [-halfSize - wallThickness * 0.5, 0, wallThickness, halfSize * 2],
    [halfSize + wallThickness * 0.5, 0, wallThickness, halfSize * 2],
  ];

  wallDefs.forEach(([x, z, w, d]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, wallHeight, d), wallMat);
    mesh.position.set(x, wallHeight * 0.5, z);
    group.add(mesh);

    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, wallHeight * 0.5, z));
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(w * 0.5, wallHeight * 0.5, d * 0.5).setRestitution(0.35),
      body
    );
    wallHandles.add(col.handle);
  });

  // Heavy bronze cornice trim along wall tops
  const trimMat = bronzeMat;
  [-halfSize, halfSize].forEach((z) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(halfSize * 2, 0.35, 0.4), trimMat);
    trim.position.set(0, wallHeight - 1.2, z);
    group.add(trim);
  });
  [-halfSize, halfSize].forEach((x) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, halfSize * 2), trimMat);
    trim.position.set(x, wallHeight - 1.2, 0);
    group.add(trim);
  });

  // Pillars (for slamming enemies into!)
  const pillarPositions = [
    new THREE.Vector2(-6.8, -6.8),
    new THREE.Vector2(6.8, -6.8),
    new THREE.Vector2(-6.8, 6.8),
    new THREE.Vector2(6.8, 6.8),
  ];

  pillarPositions.forEach((p, idx) => {
    const pw = 1.65;
    const ph = wallHeight;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pw), pillarMat);
    pillar.position.set(p.x, ph * 0.5, p.y);
    group.add(pillar);

    // Pedestal & capital
    const base = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.42, 0.55, pw + 0.42), bronzeMat);
    base.position.set(p.x, 0.275, p.y);
    group.add(base);

    // Emissive rune band (contrasts dark stone!)
    const runeColor = idx % 2 === 0 ? 0xff6429 : 0x5ef2ff;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(pw + 0.08, 0.18, pw + 0.08),
      new THREE.MeshBasicMaterial({ color: runeColor })
    );
    band.position.set(p.x, 2.7, p.y);
    group.add(band);

    const pBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, ph * 0.5, p.y));
    const pCol = world.createCollider(
      RAPIER.ColliderDesc.cuboid(pw * 0.5, ph * 0.5, pw * 0.5).setRestitution(0.45),
      pBody
    );
    wallHandles.add(pCol.handle);
  });

  // Corner Braziers with glowing embers and point lights (light budget friendly: 4 lights)
  const corners: Array<[number, number, number]> = [
    [-11.8, -11.8, 0xff6429],
    [11.8, -11.8, 0x5ef2ff],
    [-11.8, 11.8, 0xa65eff],
    [11.8, 11.8, 0xff6429],
  ];

  corners.forEach(([x, z, color]) => {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 2.1, 8), bronzeMat);
    stand.position.set(x, 1.05, z);
    group.add(stand);

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 1),
      new THREE.MeshBasicMaterial({ color })
    );
    orb.position.set(x, 2.48, z);
    group.add(orb);

    const light = new THREE.PointLight(color, 18, 22, 1.4);
    light.position.set(x, 3.0, z);
    group.add(light);
    brazierLights.push(light);
  });

  let nextPropId = 1;
  const stonePropMat = new THREE.MeshStandardMaterial({
    color: 0x625a6b,
    roughness: 0.72,
    metalness: 0.18,
  });
  const runePropMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c4d,
    emissive: 0xa65eff,
    emissiveIntensity: 0.85,
    roughness: 0.4,
    metalness: 0.5,
  });

  const spawnThrowable = (pos: THREE.Vector3, kind: 'stone' | 'rune' = 'stone'): ThrowableProp => {
    const radius = kind === 'rune' ? 0.46 : 0.44;
    const geo = kind === 'rune' ? new THREE.DodecahedronGeometry(radius, 0) : new THREE.BoxGeometry(radius * 1.65, radius * 1.45, radius * 1.65);
    const mesh = new THREE.Mesh(geo, kind === 'rune' ? runePropMat : stonePropMat);
    mesh.position.copy(pos);
    group.add(mesh);

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinearDamping(0.25)
        .setAngularDamping(0.35)
    );
    const col = world.createCollider(
      kind === 'rune'
        ? RAPIER.ColliderDesc.ball(radius).setDensity(2.2).setRestitution(0.45)
        : RAPIER.ColliderDesc.cuboid(radius * 0.82, radius * 0.72, radius * 0.82).setDensity(2.5).setRestitution(0.32),
      body
    );

    const prop: ThrowableProp = {
      id: nextPropId++,
      mesh,
      body,
      colliderHandle: col.handle,
      radius,
      thrownTimer: 0,
      held: false,
    };
    throwables.push(prop);
    return prop;
  };

  // Spawn 5 initial throwable arena props
  spawnThrowable(new THREE.Vector3(-3.8, 0.9, -4.5), 'stone');
  spawnThrowable(new THREE.Vector3(3.8, 0.9, -4.5), 'rune');
  spawnThrowable(new THREE.Vector3(0, 0.9, -8.5), 'stone');
  spawnThrowable(new THREE.Vector3(-9.5, 0.9, 1.5), 'rune');
  spawnThrowable(new THREE.Vector3(9.5, 0.9, 1.5), 'stone');

  scene.add(group);

  return {
    group,
    halfSize,
    wallHeight,
    throwables,
    wallHandles,
    pillarPositions,
    brazierLights,
    spawnThrowable,
  };
}
