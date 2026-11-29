// 霓虹湾城市：程序生成（原创）。网格街区 + 海滨大道 + 沙滩和海。
// 坐标：x 向东，z 向南。海在东边（x > SEA_X）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BLOCK = 56;          // 街区间距（路中心到路中心）
export const ROAD_W = 14;         // 路宽（双向四车道）
export const WALK_W = 3.2;        // 人行道宽
export const NX = 7, NZ = 7;      // 南北向路 x 条、东西向路 z 条
export const X0 = -BLOCK * 3.5;   // 第一条南北向路的 x
export const Z0 = -BLOCK * 3;     // 第一条东西向路的 z
export const BEACH_ROAD = X0 + BLOCK * (NX - 1);   // 最东边那条路 = 海滨大道
export const SEA_X = BEACH_ROAD + ROAD_W / 2 + 46; // 海岸线
export const ZMIN = Z0, ZMAX = Z0 + BLOCK * (NZ - 1);
export const roadX = (i) => X0 + i * BLOCK;
export const roadZ = (j) => Z0 + j * BLOCK;

export const STORE_BLOCKS = [[1, 1], [3, 4], [5, 2], [0, 4]];
const PAL = [0xffb3c7, 0xa8e6cf, 0xfff1c1, 0xc9b6ff, 0x9fd8ff, 0xffd0a8, 0xf6f6f2, 0xff9eb5, 0x8fe3d8];
const NEON = [0xff3fa4, 0x34f5ff, 0xffe84a, 0x9b5cff, 0x4dff8a, 0xff7a2f];

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const C = new THREE.Color();

function colorize(g, hex) {
  C.setHex(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = C.r; a[i * 3 + 1] = C.g; a[i * 3 + 2] = C.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function stripUV(g) { const n = g.attributes.position.count; g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g; }
// 一个“窗户单元”的贴图：墙色是白（由顶点色染色），窗玻璃深蓝
function windowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#e6e6ee'; x.fillRect(0, 54, 64, 10);                       // 楼层分隔线
  x.fillStyle = '#3d5b8c'; x.fillRect(14, 12, 36, 34);                      // 玻璃
  x.fillStyle = '#7fa6d9'; x.fillRect(14, 12, 36, 9);                       // 上半反光
  x.fillStyle = '#ffffff'; x.fillRect(31, 12, 2, 34);                       // 窗框
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}
// 楼体：四面贴窗户（UV 以米为单位），屋顶取贴图左下角的墙色
function tower(w, h, d, cx, cz, base = 0) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(cx, base + h / 2, cz);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ny = n.getY(i), nx = n.getX(i);
    if (Math.abs(ny) > 0.5) { uv.setXY(i, 0.02, 0.98); continue; }
    const along = Math.abs(nx) > 0.5 ? p.getZ(i) : p.getX(i);
    uv.setXY(i, along / 4.2, (p.getY(i) - base) / 3.6 + 0.12);
  }
  return g;
}
function plainBox(w, h, d, x, y, z, col) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colorize(stripUV(g), col); }

export function buildCity(scene) {
  seed = 7;
  const world = new THREE.Group(); scene.add(world);
  const colliders = [];                // {minX,maxX,minZ,maxZ,h}
  const W = { colliders, walkPts: [], world, palms: [], lamps: [], stores: [], towers: [] };
  const span = { x0: X0 - BLOCK, x1: SEA_X + 120, z0: Z0 - BLOCK, z1: ZMAX + BLOCK };

  // ---------- 地面：草地 / 沙滩 / 海 ----------
  const ground = [];
  ground.push(plainBox(SEA_X - span.x0, 0.2, span.z1 - span.z0, (span.x0 + SEA_X) / 2, -0.1, (span.z0 + span.z1) / 2, 0xbfe3a0));
  const sand = plainBox(SEA_X - (BEACH_ROAD + ROAD_W / 2 + WALK_W), 0.24, span.z1 - span.z0, (SEA_X + BEACH_ROAD + ROAD_W / 2 + WALK_W) / 2, -0.08, (span.z0 + span.z1) / 2, 0xf7e2b5);
  ground.push(sand);
  const gMesh = new THREE.Mesh(mergeGeometries(ground), new THREE.MeshLambertMaterial({ vertexColors: true }));
  gMesh.receiveShadow = true; world.add(gMesh);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(600, span.z1 - span.z0 + 400), new THREE.MeshLambertMaterial({ color: 0x2fc6d8 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(SEA_X + 300, -0.35, (span.z0 + span.z1) / 2); world.add(sea); W.sea = sea;
  // 浪花线
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(3, span.z1 - span.z0 + 400), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  foam.rotation.x = -Math.PI / 2; foam.position.set(SEA_X + 0.5, -0.2, (span.z0 + span.z1) / 2); world.add(foam); W.foam = foam;

  // ---------- 道路 ----------
  const roads = [], marks = [], walks = [];
  const L = span.z1 - span.z0, LX = BEACH_ROAD - X0 + BLOCK;
  for (let i = 0; i < NX; i++) {
    const x = roadX(i);
    roads.push(plainBox(ROAD_W, 0.06, ZMAX - ZMIN + ROAD_W, x, 0.03, (ZMIN + ZMAX) / 2, 0x6f7088));
    for (let z = ZMIN; z < ZMAX; z += 6) if (Math.abs(((z - ZMIN) % BLOCK)) > ROAD_W / 2 + 2 && Math.abs(((z - ZMIN) % BLOCK) - BLOCK) > ROAD_W / 2 + 2)
      marks.push(plainBox(0.25, 0.02, 3, x, 0.07, z + 1.5, 0xfff6c8));
  }
  for (let j = 0; j < NZ; j++) {
    const z = roadZ(j);
    roads.push(plainBox(BEACH_ROAD - X0 + ROAD_W, 0.06, ROAD_W, (X0 + BEACH_ROAD) / 2, 0.035, z, 0x6f7088));
    for (let x = X0; x < BEACH_ROAD; x += 6) { const r = (x - X0) % BLOCK; if (r > ROAD_W / 2 + 2 && r < BLOCK - ROAD_W / 2 - 2) marks.push(plainBox(3, 0.02, 0.25, x + 1.5, 0.075, z, 0xfff6c8)); }
  }
  // 斑马线
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = roadX(i), z = roadZ(j);
    for (let k = -2; k <= 2; k++) {
      marks.push(plainBox(1.1, 0.02, 2.6, x + k * 2.2, 0.08, z - ROAD_W / 2 - 1.6, 0xffffff));
      marks.push(plainBox(1.1, 0.02, 2.6, x + k * 2.2, 0.08, z + ROAD_W / 2 + 1.6, 0xffffff));
      marks.push(plainBox(2.6, 0.02, 1.1, x - ROAD_W / 2 - 1.6, 0.085, z + k * 2.2, 0xffffff));
      marks.push(plainBox(2.6, 0.02, 1.1, x + ROAD_W / 2 + 1.6, 0.085, z + k * 2.2, 0xffffff));
    }
  }
  const rMesh = new THREE.Mesh(mergeGeometries(roads), new THREE.MeshLambertMaterial({ vertexColors: true })); rMesh.receiveShadow = true; world.add(rMesh);
  const mMesh = new THREE.Mesh(mergeGeometries(marks), new THREE.MeshLambertMaterial({ vertexColors: true })); mMesh.receiveShadow = true; world.add(mMesh);

  // ---------- 街区：人行道 + 楼 ----------
  const towers = [], trims = [], neon = [], extras = [];
  const inner = BLOCK - ROAD_W;               // 街区边长（含人行道）
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) {
    const cx = roadX(i) + BLOCK / 2, cz = roadZ(j) + BLOCK / 2;
    walks.push(plainBox(inner, 0.22, inner, cx, 0.11, cz, 0xf4dcc2));
    // 人行道上的步行点（四个角 + 边中点），给路人用
    const e = inner / 2 - WALK_W / 2;
    for (const [px, pz] of [[-e, -e], [0, -e], [e, -e], [e, 0], [e, e], [0, e], [-e, e], [-e, 0]]) W.walkPts.push(new THREE.Vector3(cx + px, 0.22, cz + pz));
    const lot = inner - WALK_W * 2 - 1;          // 可盖楼的范围
    const park = (i === 2 && j === 3) || (i === 4 && j === 1);
    if (park) {   // 小广场：草地 + 喷泉
      walks.push(plainBox(lot, 0.05, lot, cx, 0.245, cz, 0x9fd98a));
      extras.push(colorize(stripUV(new THREE.CylinderGeometry(4, 4.4, 0.8, 24).translate(cx, 0.6, cz)), 0xf2f2f2));
      extras.push(colorize(stripUV(new THREE.CylinderGeometry(3.4, 3.4, 0.1, 24).translate(cx, 1.0, cz)), 0x5fd4ff));
      extras.push(colorize(stripUV(new THREE.CylinderGeometry(0.4, 0.6, 2.4, 10).translate(cx, 1.8, cz)), 0xf2f2f2));
      colliders.push({ minX: cx - 4.4, maxX: cx + 4.4, minZ: cz - 4.4, maxZ: cz + 4.4, h: 1 });
      W.palms.push([cx - lot / 2 + 3, cz - lot / 2 + 3], [cx + lot / 2 - 3, cz - lot / 2 + 3], [cx - lot / 2 + 3, cz + lot / 2 - 3], [cx + lot / 2 - 3, cz + lot / 2 - 3]);
      continue;
    }
    const beachSide = i === NX - 2;               // 海边那一排：高一点的酒店
    // 分成 1~4 栋
    const split = rnd() < 0.35 ? 1 : rnd() < 0.6 ? 2 : 4;
    const cells = split === 1 ? [[0, 0, 1, 1]] : split === 2 ? (rnd() < 0.5 ? [[-0.25, 0, 0.5, 1], [0.25, 0, 0.5, 1]] : [[0, -0.25, 1, 0.5], [0, 0.25, 1, 0.5]])
      : [[-0.25, -0.25, 0.5, 0.5], [0.25, -0.25, 0.5, 0.5], [-0.25, 0.25, 0.5, 0.5], [0.25, 0.25, 0.5, 0.5]];
    const storeHere = STORE_BLOCKS.some(([a, b]) => a === i && b === j);
    if (storeHere) cells.splice(0, cells.length, [-0.25, -0.25, 0.5, 0.5], [0.25, -0.25, 0.5, 0.5], [0, 0.25, 1, 0.5]);
    for (const [ox, oz, sx, sz] of cells) {
      const w = lot * sx - 2 - rnd() * 3, d = lot * sz - 2 - rnd() * 3;
      const x = cx + ox * lot, z = cz + oz * lot;
      if (storeHere && ox < 0 && oz < 0) { store(W, trims, neon, x, z, lot * sx - 3, lot * sz - 3); continue; }
      const h = beachSide ? 18 + rnd() * 26 : 7 + rnd() * (Math.hypot(i - 2.5, j - 2.5) < 1.6 ? 40 : 18);
      const col = pick(PAL);
      towers.push(colorize(tower(w, h, d, x, z, 0.22), col));
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h });
      W.towers.push({ x, z, w, d, h, col });
      // 阳台：朝南那面每层一块
      if (!beachSide && rnd() < 0.45 && h > 10) for (let y = 0.22 + 7.2; y < h - 1; y += 3.6) {
        trims.push(plainBox(Math.min(w * 0.5, 6), 0.16, 1.1, x, y, z + d / 2 + 0.55, 0xffffff));
        trims.push(plainBox(Math.min(w * 0.5, 6), 0.7, 0.06, x, y + 0.42, z + d / 2 + 1.08, 0xdcdce6));
      }
      if (beachSide) for (let y = 0.22 + 7.2; y < h - 1; y += 3.6) {   // 海景酒店：朝海一面整排阳台
        trims.push(plainBox(1.2, 0.16, d * 0.86, x + w / 2 + 0.6, y, z, 0xffffff));
        trims.push(plainBox(0.06, 0.7, d * 0.86, x + w / 2 + 1.18, y + 0.42, z, 0x8fe3d8));
      }
      // 屋顶空调外机
      for (let k = 0; k < 3; k++) if (rnd() < 0.6) trims.push(plainBox(1.1, 0.8, 1.1, x + (rnd() - 0.5) * (w - 2), 0.22 + h + 0.6 + 0.4, z + (rnd() - 0.5) * (d - 2), 0xb8bcc8));
      // 底层：深色店面带 + 雨棚
      trims.push(plainBox(w + 0.3, 0.5, d + 0.3, x, 0.22 + 3.6, z, 0xffffff));
      trims.push(plainBox(w + 0.4, 0.6, d + 0.4, x, 0.22 + h + 0.3, z, 0xffffff));          // 屋檐
      // 屋顶小屋 / 水塔
      if (rnd() < 0.7) trims.push(plainBox(Math.min(w, 6) * 0.6, 2.2, Math.min(d, 6) * 0.6, x + (rnd() - 0.5) * w * 0.4, 0.22 + h + 1.4, z + (rnd() - 0.5) * d * 0.4, 0xdcdce6));
      // 霓虹招牌：朝街的一面
      const nc = pick(NEON);
      const face = Math.floor(rnd() * 4);
      const sy = 0.22 + 4.6 + rnd() * Math.max(0.5, h - 8);
      const sw = Math.min(6, (face % 2 ? d : w) * 0.6);
      if (face === 0) neon.push(plainBox(sw, 1.3, 0.25, x, sy, z + d / 2 + 0.2, nc));
      if (face === 1) neon.push(plainBox(0.25, 1.3, sw, x + w / 2 + 0.2, sy, z, nc));
      if (face === 2) neon.push(plainBox(sw, 1.3, 0.25, x, sy, z - d / 2 - 0.2, nc));
      if (face === 3) neon.push(plainBox(0.25, 1.3, sw, x - w / 2 - 0.2, sy, z, nc));
      // 竖招牌
      if (h > 16 && rnd() < 0.6) neon.push(plainBox(0.5, Math.min(9, h * 0.4), 1.6, x + w / 2 + 0.5, 0.22 + h * 0.5, z + d * 0.25, pick(NEON)));
      // 雨棚（彩色条纹）
      const aw = pick([0xff5f8a, 0x2ad6c8, 0xffcf4a, 0x7c6cff]);
      trims.push(plainBox(Math.min(w * 0.8, 8), 0.18, 1.6, x, 0.22 + 3.0, z + d / 2 + 0.8, aw));
      trims.push(plainBox(Math.min(w * 0.8, 8), 0.18, 1.6, x, 0.22 + 3.0, z - d / 2 - 0.8, aw));
    }
  }
  // 海滨大道东侧的步行道（粉色地砖）
  walks.push(plainBox(WALK_W + 0.4, 0.22, span.z1 - span.z0, BEACH_ROAD + ROAD_W / 2 + WALK_W / 2 + 0.2, 0.11, (span.z0 + span.z1) / 2, 0xffc9d6));
  const walkMesh = new THREE.Mesh(mergeGeometries(walks), new THREE.MeshLambertMaterial({ vertexColors: true })); walkMesh.receiveShadow = true; world.add(walkMesh);
  const tMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTex() });
  const tMesh = new THREE.Mesh(mergeGeometries(towers), tMat); tMesh.castShadow = tMesh.receiveShadow = true; world.add(tMesh);
  const trMesh = new THREE.Mesh(mergeGeometries([...trims, ...extras]), new THREE.MeshLambertMaterial({ vertexColors: true })); trMesh.castShadow = trMesh.receiveShadow = true; world.add(trMesh);
  const nMesh = new THREE.Mesh(mergeGeometries(neon), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); world.add(nMesh);

  // 海边：沙滩伞、救生塔
  const beach = [];
  for (let z = ZMIN; z < ZMAX; z += 22) {
    const x = BEACH_ROAD + ROAD_W / 2 + 18 + rnd() * 16, uz = z + rnd() * 8;
    beach.push(colorize(stripUV(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6).translate(x, 1.2, uz)), 0xffffff));
    beach.push(colorize(stripUV(new THREE.ConeGeometry(1.6, 0.7, 10).translate(x, 2.5, uz)), pick([0xff5f8a, 0x2ad6c8, 0xffcf4a, 0x9b5cff])));
    beach.push(plainBox(1.8, 0.05, 0.8, x + 1.2, 0.08, uz + 0.6, pick([0xffffff, 0xff9eb5, 0x9fd8ff])));
  }
  for (const z of [ZMIN + 40, (ZMIN + ZMAX) / 2, ZMAX - 40]) {
    const x = SEA_X - 10;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) beach.push(plainBox(0.2, 2.6, 0.2, x + a * 1.1, 1.3, z + b * 1.1, 0xffffff));
    beach.push(plainBox(3, 1.6, 3, x, 3.4, z, 0xff8fb0)); beach.push(plainBox(3.4, 0.3, 3.4, x, 4.35, z, 0x34d0e0));
    colliders.push({ minX: x - 1.4, maxX: x + 1.4, minZ: z - 1.4, maxZ: z + 1.4, h: 4.5 });
  }
  const bMesh = new THREE.Mesh(mergeGeometries(beach), new THREE.MeshLambertMaterial({ vertexColors: true })); bMesh.castShadow = bMesh.receiveShadow = true; world.add(bMesh);

  // ---------- 棕榈树（实例化）：海滨大道两侧 + 几条街 ----------
  for (let z = ZMIN - 20; z < ZMAX + 20; z += 12) { W.palms.push([BEACH_ROAD + ROAD_W / 2 + WALK_W + 1.5, z]); W.palms.push([BEACH_ROAD - ROAD_W / 2 - 1.2, z + 6]); }
  for (let i = 0; i < NX - 1; i++) for (let k = 1; k < 4; k++) { const z = roadZ(3) + ROAD_W / 2 + 1.2, x = roadX(i) + k * BLOCK / 4; W.palms.push([x, z]); }
  palms(world, W);
  // 路灯
  lamps(world, W);

  details(W, world);
  // ---------- 天空：渐变球 ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x3fa2ff) }, mid: { value: new THREE.Color(0x9fd8ff) }, bot: { value: new THREE.Color(0xffd6e8) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top,mid,bot; varying vec3 vP; void main(){ float h=vP.y; vec3 c = h>0.0 ? mix(mid,top,smoothstep(0.0,0.5,h)) : mix(mid,bot,smoothstep(0.0,-0.2,h)); gl_FragColor=vec4(c,1.0); }',
  }));
  sky.renderOrder = -1; scene.add(sky); W.sky = sky;
  // 云：几团白色扁球
  const clouds = [];
  for (let k = 0; k < 14; k++) { const x = (rnd() - 0.5) * 900, z = (rnd() - 0.5) * 900, y = 120 + rnd() * 60;
    for (let m = 0; m < 4; m++) { const g = new THREE.SphereGeometry(10 + rnd() * 10, 10, 6); g.scale(1.6, 0.55, 1); g.translate(x + m * 14 - 20, y + rnd() * 4, z + rnd() * 10); clouds.push(colorize(stripUV(g), 0xffffff)); } }
  const cMesh = new THREE.Mesh(mergeGeometries(clouds), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); scene.add(cMesh); W.clouds = cMesh;

  W.bounds = { minX: X0 - BLOCK / 2, maxX: SEA_X + 40, minZ: ZMIN - BLOCK / 2, maxZ: ZMAX + BLOCK / 2 };
  return W;
}

function palms(world, W) {
  const n = W.palms.length;
  const trunkG = new THREE.CylinderGeometry(0.16, 0.26, 7, 7); trunkG.translate(0, 3.5, 0);
  // 树干稍微弯一点
  const p = trunkG.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + 0.012 * y * y); }
  trunkG.computeVertexNormals();
  const leaves = [];
  for (let k = 0; k < 7; k++) {
    const g = new THREE.BoxGeometry(0.7, 0.06, 3.4); g.translate(0, 0, 1.7);
    const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const z = q.getZ(i); q.setY(i, q.getY(i) - 0.09 * z * z); q.setX(i, q.getX(i) * (1 - z / 4.2)); }
    g.rotateY(k / 7 * Math.PI * 2); g.translate(0.58, 7, 0); leaves.push(g);
  }
  const leafG = mergeGeometries(leaves); leafG.computeVertexNormals();
  const tr = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0xb58a5c }), n);
  const lf = new THREE.InstancedMesh(leafG, new THREE.MeshLambertMaterial({ color: 0x3fbf6a, side: THREE.DoubleSide }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  W.palms.forEach(([x, z], i) => { const sc = 0.85 + rnd() * 0.35; q.setFromEuler(new THREE.Euler(0, rnd() * 6.28, 0)); s.set(sc, sc, sc); m.compose(new THREE.Vector3(x, 0.2, z), q, s); tr.setMatrixAt(i, m); lf.setMatrixAt(i, m);
    W.colliders.push({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3, h: 7, small: true }); });
  tr.castShadow = lf.castShadow = true; world.add(tr, lf);
}
function lamps(world, W) {
  const pts = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ - 1; j++) pts.push([roadX(i) + ROAD_W / 2 + 0.8, roadZ(j) + BLOCK / 2]);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX - 1; i++) pts.push([roadX(i) + BLOCK / 2, roadZ(j) - ROAD_W / 2 - 0.8]);
  const g = [new THREE.CylinderGeometry(0.08, 0.1, 5.2, 6).translate(0, 2.6, 0), new THREE.BoxGeometry(1.4, 0.1, 0.12).translate(-0.6, 5.2, 0)];
  const pole = mergeGeometries(g.map(stripUV));
  const lm = new THREE.InstancedMesh(pole, new THREE.MeshLambertMaterial({ color: 0x3a3a50 }), pts.length);
  const bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.12, 0.3).translate(-1.15, 5.12, 0), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), pts.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  pts.forEach(([x, z], i) => { const vertical = (i < NX * (NZ - 1)); q.setFromEuler(new THREE.Euler(0, vertical ? 0 : Math.PI / 2, 0)); m.compose(new THREE.Vector3(x, 0.22, z), q, one); lm.setMatrixAt(i, m); bulb.setMatrixAt(i, m);
    W.colliders.push({ minX: x - 0.15, maxX: x + 0.15, minZ: z - 0.15, maxZ: z + 0.15, h: 5, small: true }); });
  lm.castShadow = true; world.add(lm, bulb);
}

// 圆（x,z,r）推出所有碰撞盒；返回是否碰到
export function pushOut(W, pos, r, skipSmall) {
  let hit = false;
  for (const c of W.colliders) {
    if (skipSmall && c.small) continue;
    if (pos.y > c.h + 0.2) continue;
    const nx = Math.max(c.minX, Math.min(pos.x, c.maxX)), nz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
    const dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    hit = true;
    if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; pos.x += dx * k; pos.z += dz * k; }
    else {   // 圆心在盒子里：从最近的边推出去
      const l = pos.x - c.minX, rr = c.maxX - pos.x, t = pos.z - c.minZ, b = c.maxZ - pos.z, m = Math.min(l, rr, t, b);
      if (m === l) pos.x = c.minX - r; else if (m === rr) pos.x = c.maxX + r; else if (m === t) pos.z = c.minZ - r; else pos.z = c.maxZ + r;
    }
  }
  const B = W.bounds; pos.x = Math.max(B.minX, Math.min(B.maxX, pos.x)); pos.z = Math.max(B.minZ, Math.min(B.maxZ, pos.z));
  return hit;
}
// 射线打楼：返回最近距离（没打到 = Infinity）
const _r = new THREE.Ray(), _b = new THREE.Box3(), _v = new THREE.Vector3();
export function rayWorld(W, o, d, max) {
  _r.origin.copy(o); _r.direction.copy(d); let best = max;
  for (const c of W.colliders) { _b.min.set(c.minX, 0, c.minZ); _b.max.set(c.maxX, c.h, c.maxZ); const p = _r.intersectBox(_b, _v); if (p) { const t = p.distanceTo(o); if (t < best) best = t; } }
  if (d.y < 0) { const t = -o.y / d.y; if (t < best) best = t; }
  return best;
}
// 地面高度（人行道 0.22，路 0）
export function groundY(x, z) {
  if (x > BEACH_ROAD + ROAD_W / 2 && x < BEACH_ROAD + ROAD_W / 2 + WALK_W + 0.4) return 0.22;
  for (let i = 0; i < NX - 1; i++) { const cx = roadX(i) + BLOCK / 2; if (Math.abs(x - cx) > (BLOCK - ROAD_W) / 2) continue;
    for (let j = 0; j < NZ - 1; j++) { const cz = roadZ(j) + BLOCK / 2; if (Math.abs(z - cz) <= (BLOCK - ROAD_W) / 2) return 0.22; } }
  return 0;
}

// ---------- 便利店（可以抢）：三面墙 + 屋顶，正面朝北开口 ----------
function store(W, trims, neon, x, z, w, d) {
  w = Math.min(w, 13); d = Math.min(d, 11);
  const y0 = 0.22, H = 4.4, T = 0.3, col = 0xfff6ea;
  trims.push(plainBox(w, H, T, x, y0 + H / 2, z + d / 2, col));                      // 后墙
  trims.push(plainBox(T, H, d, x - w / 2, y0 + H / 2, z, col));                      // 左墙
  trims.push(plainBox(T, H, d, x + w / 2, y0 + H / 2, z, col));                      // 右墙
  trims.push(plainBox(w + 0.6, 0.4, d + 0.6, x, y0 + H + 0.2, z, 0xffffff));          // 屋顶
  trims.push(plainBox(w, 1.0, 0.25, x, y0 + H - 0.5, z - d / 2, 0x2ad6c8));          // 门头
  trims.push(plainBox(w - 0.2, 0.04, d - 0.2, x, y0 + 0.03, z, 0xe8f6ff));           // 地砖
  trims.push(plainBox(5, 1.1, 1.0, x, y0 + 0.55, z + d / 2 - 2.4, 0xff6fa8));         // 收银台
  trims.push(plainBox(1.2, 0.5, 0.6, x - 1.4, y0 + 1.35, z + d / 2 - 2.4, 0x3a3a50));   // 收银机
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {                             // 两侧货架
    trims.push(plainBox(0.8, 2.0, 2.4, x + s * (w / 2 - 0.8), y0 + 1.0, z - d / 2 + 2 + k * 2.6, 0xdcdce6));
    for (let m = 0; m < 3; m++) trims.push(plainBox(0.7, 0.4, 2.2, x + s * (w / 2 - 0.85), y0 + 0.5 + m * 0.6, z - d / 2 + 2 + k * 2.6, [0xff4d6d, 0xffd84a, 0x4dff8a, 0x34a8ff][(k + m) % 4]));
  }
  neon.push(plainBox(w, 0.12, 0.2, x, y0 + H - 1.05, z - d / 2 - 0.14, 0xff3fa4));   // 招牌下的霓虹灯条
  const st = adTex('24H 便利店', '', ['#2ad6c8', '#2ad6c8'], '#ffffff');
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }));
  sign.position.set(x, y0 + H - 0.5, z - d / 2 - 0.15); sign.rotation.y = Math.PI; W.world.add(sign);
  const c = W.colliders;
  c.push({ minX: x - w / 2 - 0.2, maxX: x + w / 2 + 0.2, minZ: z + d / 2 - 0.2, maxZ: z + d / 2 + 0.2, h: H });
  c.push({ minX: x - w / 2 - 0.2, maxX: x - w / 2 + 0.2, minZ: z - d / 2, maxZ: z + d / 2, h: H });
  c.push({ minX: x + w / 2 - 0.2, maxX: x + w / 2 + 0.2, minZ: z - d / 2, maxZ: z + d / 2, h: H });
  c.push({ minX: x - 2.5, maxX: x + 2.5, minZ: z + d / 2 - 2.9, maxZ: z + d / 2 - 1.9, h: 1.1, small: true });
  W.stores.push({ x, z, w, d, cashier: new THREE.Vector3(x + 0.6, y0, z + d / 2 - 1.2), counter: new THREE.Vector3(x, y0, z + d / 2 - 2.4), door: new THREE.Vector3(x, y0, z - d / 2 - 1.5), cool: 0 });
}

// ---------- 街道细节：红绿灯、长椅、垃圾桶、消防栓、公交站、屋顶广告牌 ----------
function adTex(t1, t2, bg, fg) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 256, 128); g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.fillStyle = fg; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.fillText(t1, 128, t2 ? 64 : 80);
  x.font = 'bold 22px sans-serif'; x.fillText(t2, 128, 100);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function details(W, world) {
  const furn = [], poles = [];
  // 每个街区：两张长椅、两个垃圾桶、一个消防栓
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) {
    const cx = roadX(i) + BLOCK / 2, cz = roadZ(j) + BLOCK / 2, e = (BLOCK - ROAD_W) / 2 - 0.9;
    for (const [bx, bz, rot] of [[cx - 8, cz - e, 0], [cx + 8, cz + e, 1]]) {
      const g1 = new THREE.BoxGeometry(2.2, 0.12, 0.6).translate(0, 0.62, 0), g2 = new THREE.BoxGeometry(2.2, 0.5, 0.1).translate(0, 0.95, rot ? -0.28 : 0.28);
      const l1 = new THREE.BoxGeometry(0.1, 0.5, 0.5).translate(-0.9, 0.42, 0), l2 = new THREE.BoxGeometry(0.1, 0.5, 0.5).translate(0.9, 0.42, 0);
      const parts = [colorize(stripUV(g1), 0xffa94d), colorize(stripUV(g2), 0xffa94d), colorize(stripUV(l1), 0x3a3a50), colorize(stripUV(l2), 0x3a3a50)];
      for (const g of parts) { g.translate(bx, 0, bz); furn.push(g); }
      W.colliders.push({ minX: bx - 1.1, maxX: bx + 1.1, minZ: bz - 0.3, maxZ: bz + 0.3, h: 1, small: true });
    }
    for (const [tx, tz] of [[cx - e, cz - 4], [cx + e, cz + 4]]) {
      furn.push(colorize(stripUV(new THREE.CylinderGeometry(0.32, 0.28, 0.9, 10).translate(tx, 0.67, tz)), 0x2ad6c8));
      furn.push(colorize(stripUV(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 10).translate(tx, 1.14, tz)), 0x1f8c84));
    }
    furn.push(colorize(stripUV(new THREE.CylinderGeometry(0.16, 0.18, 0.6, 8).translate(cx + e, 0.52, cz - e + 2)), 0xff3a4a));
    furn.push(colorize(stripUV(new THREE.SphereGeometry(0.17, 8, 5).translate(cx + e, 0.84, cz - e + 2)), 0xff3a4a));
  }
  // 公交站：海滨大道和中间那条横街
  for (const [x, z, r] of [[BEACH_ROAD - ROAD_W / 2 - 1.7, roadZ(2) + 20, 0], [BEACH_ROAD - ROAD_W / 2 - 1.7, roadZ(4) + 20, 0], [roadX(2) + 20, roadZ(3) - ROAD_W / 2 - 1.7, 1], [roadX(4) + 20, roadZ(3) - ROAD_W / 2 - 1.7, 1]]) {
    const parts = [new THREE.BoxGeometry(0.12, 2.6, 0.12).translate(-1.8, 1.3, 0.8), new THREE.BoxGeometry(0.12, 2.6, 0.12).translate(1.8, 1.3, 0.8),
      new THREE.BoxGeometry(0.12, 2.6, 0.12).translate(-1.8, 1.3, -0.8), new THREE.BoxGeometry(0.12, 2.6, 0.12).translate(1.8, 1.3, -0.8)].map(g => colorize(stripUV(g), 0x3a3a50));
    parts.push(colorize(stripUV(new THREE.BoxGeometry(4.2, 0.14, 2.0).translate(0, 2.65, 0)), 0xff5fae));
    parts.push(colorize(stripUV(new THREE.BoxGeometry(3.6, 0.1, 0.5).translate(0, 0.6, 0.5)), 0xffffff));
    parts.push(colorize(stripUV(new THREE.BoxGeometry(3.6, 1.6, 0.06).translate(0, 1.5, 0.82)), 0xbfe9ff));
    for (const g of parts) { if (r) g.rotateY(Math.PI / 2); g.translate(x, 0.22, z); furn.push(g); }
    W.colliders.push({ minX: x - (r ? 1 : 2.1), maxX: x + (r ? 1 : 2.1), minZ: z - (r ? 2.1 : 1), maxZ: z + (r ? 2.1 : 1), h: 2.7, small: true });
  }
  const fm = new THREE.Mesh(mergeGeometries(furn), new THREE.MeshLambertMaterial({ vertexColors: true })); fm.castShadow = fm.receiveShadow = true; world.add(fm);

  // 红绿灯：每个路口两根灯杆（东北、西南角），灯头朝两条路各一组
  const L = W.lights = { t: 0, ns: 'g', mats: {} };
  const mk = (c) => new THREE.MeshBasicMaterial({ color: c });
  L.mats = { nsR: mk(0x401010), nsG: mk(0x0f3a1a), ewR: mk(0x401010), ewG: mk(0x0f3a1a) };
  const lampG = { nsR: [], nsG: [], ewR: [], ewG: [] }, heads = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = roadX(i), z = roadZ(j);
    for (const [sx, sz] of [[1, -1], [-1, 1]]) {
      const px = x + sx * (ROAD_W / 2 + 0.7), pz = z + sz * (ROAD_W / 2 + 0.7);
      poles.push(colorize(stripUV(new THREE.CylinderGeometry(0.09, 0.11, 4.6, 6).translate(px, 2.3 + 0.22, pz)), 0x2a2a38));
      // 朝南北向车流的灯头（挂在横臂上伸到路上方）
      poles.push(colorize(stripUV(new THREE.BoxGeometry(0.1, 0.1, 3).translate(px, 4.6, pz - sz * 1.5)), 0x2a2a38));
      heads.push(colorize(stripUV(new THREE.BoxGeometry(0.5, 1.1, 0.4).translate(px, 4.1, pz - sz * 2.9)), 0x22222c));
      lampG.nsR.push(new THREE.BoxGeometry(0.3, 0.26, 0.06).translate(px, 4.38, pz - sz * 2.9 - sz * 0.22));
      lampG.nsG.push(new THREE.BoxGeometry(0.3, 0.26, 0.06).translate(px, 3.82, pz - sz * 2.9 - sz * 0.22));
      // 朝东西向车流
      poles.push(colorize(stripUV(new THREE.BoxGeometry(3, 0.1, 0.1).translate(px - sx * 1.5, 4.9, pz)), 0x2a2a38));
      heads.push(colorize(stripUV(new THREE.BoxGeometry(0.4, 1.1, 0.5).translate(px - sx * 2.9, 4.4, pz)), 0x22222c));
      lampG.ewR.push(new THREE.BoxGeometry(0.06, 0.26, 0.3).translate(px - sx * 2.9 - sx * 0.22, 4.68, pz));
      lampG.ewG.push(new THREE.BoxGeometry(0.06, 0.26, 0.3).translate(px - sx * 2.9 - sx * 0.22, 4.12, pz));
      W.colliders.push({ minX: px - 0.15, maxX: px + 0.15, minZ: pz - 0.15, maxZ: pz + 0.15, h: 5, small: true });
    }
  }
  const pm = new THREE.Mesh(mergeGeometries([...poles, ...heads]), new THREE.MeshLambertMaterial({ vertexColors: true })); pm.castShadow = true; world.add(pm);
  for (const k in lampG) world.add(new THREE.Mesh(mergeGeometries(lampG[k]), L.mats[k]));

  // 屋顶广告牌：最高的几栋楼
  const ads = [['霓虹湾冲浪节', 'SURF FEST · 周末', ['#ff5fae', '#ffb35f'], '#ffffff'], ['粉粉汽水', 'PINKY SODA', ['#7c6cff', '#ff5fae'], '#ffffff'],
    ['海鸥电台 88.8', '整夜放歌', ['#2ad6c8', '#2f6dff'], '#ffffff'], ['棕榈车行', '新车上市', ['#ffe84a', '#ff7a2f'], '#2a2a34'], ['夕阳冰淇淋', '买一送一', ['#ff9eb5', '#fff1c1'], '#7a2bff']];
  const tall = [...W.towers].sort((a, b) => b.h - a.h).slice(0, ads.length);
  tall.forEach((t, k) => {
    const [a, b, bg, fg] = ads[k]; const g = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: adTex(a, b, bg, fg), side: THREE.DoubleSide, toneMapped: false }));
    panel.position.set(0, 3.4, 0);
    const legs = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.2, 3, 0.2).translate(-3, 1.5, 0.2), new THREE.BoxGeometry(0.2, 3, 0.2).translate(3, 1.5, 0.2), new THREE.BoxGeometry(9.4, 0.2, 0.3).translate(0, 1.1, 0.15)]), new THREE.MeshLambertMaterial({ color: 0x3a3a50 }));
    g.add(panel, legs); g.position.set(t.x, 0.22 + t.h + 0.6, t.z); g.rotation.y = k % 2 ? Math.PI / 2 : 0; world.add(g);
  });
  // 第二道浪花（来回涌动）
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1000), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
  f2.rotation.x = -Math.PI / 2; f2.position.set(SEA_X + 5, -0.25, 0); world.add(f2); W.foam2 = f2;
}
// 红绿灯循环：南北绿 9 秒 → 黄 2 秒 → 东西绿 9 秒 → 黄 2 秒
export function updateCity(W, dt, t) {
  const L = W.lights; L.t = (L.t + dt) % 22;
  const ph = L.t < 9 ? 'nsG' : L.t < 11 ? 'nsY' : L.t < 20 ? 'ewG' : 'ewY';
  L.ns = ph === 'nsG' ? 'g' : ph === 'nsY' ? 'y' : 'r'; L.ew = ph === 'ewG' ? 'g' : ph === 'ewY' ? 'y' : 'r';
  const blink = Math.floor(t * 4) % 2;
  L.mats.nsR.color.setHex(L.ns === 'r' ? 0xff3030 : 0x401010); L.mats.ewR.color.setHex(L.ew === 'r' ? 0xff3030 : 0x401010);
  L.mats.nsG.color.setHex(L.ns === 'g' ? 0x3dff6a : L.ns === 'y' && blink ? 0xffd040 : 0x0f3a1a);
  L.mats.ewG.color.setHex(L.ew === 'g' ? 0x3dff6a : L.ew === 'y' && blink ? 0xffd040 : 0x0f3a1a);
  W.foam2.position.x = SEA_X + 4 + Math.sin(t * 0.8) * 3.5; W.foam2.material.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.8 + 1.2));
}
