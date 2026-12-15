// 霓虹湾 (真实地图并入派对吃鸡): the standalone neon/ city (neon/js/city.js) ported into the BR pipeline,
// uniformly scaled SC=0.7 horizontally (457x392 -> ~310x264 bounds, Miami-sized) with heights kept near-full
// (x0.85) and door/room heights unscaled so every building stays enterable.
// Same layout, same seed=7 random sequence: BLOCK=56*SC, ROAD_W=14*SC, 7x7 road grid, X0=-196*SC, Z0=-168*SC,
// 海滨大道 x=140*SC, 海岸线 SEA_X=193*SC (sea east), 6x6 blocks, pastel towers (beach hotels, taller centre),
// 2 fountain parks (2,3)(4,1), 4 enterable 24H stores STORE_BLOCKS [[1,1],[3,4],[5,2],[0,4]], beach umbrellas /
// lifeguard towers, palms, street lamps, traffic lights, rooftop billboards, benches / bus stops. Daytime pastel.
// BR adaptation: every tower's ground floor is enterable (2 exterior door gaps) and subdivided into small
// rooms filling the whole footprint (~4 m cells, 2..6 per axis by actual building size, partition walls with
// a doorway gap between every pair of rooms, corner furniture clear of the door lanes, one loot spot per
// room in map.lootSpots, G_ROOMS per room for bots), capped by a 3.6 m ceiling slab;
// the upper tower keeps the city window texture and is a solid box, roof slab solid on top so parachutes
// land on roofs instead of falling inside.
// Same interface as buildIsland()/buildMiami() (kind 'island', variant 'neon').
// Perf: vertex-coloured geometry merged into Grid chunk meshes (big / leaf / neon drawn to the fog, detail hidden
// beyond ~70-120 m), roads+paint+ground in ONE bucket mesh, all tower uppers in ONE window-textured mesh,
// traffic-light bulbs in 4 unlit meshes, billboards 5 textured planes; collision boxes carry no geometry.
import * as THREE from 'three';
import { navCore, lodUpdate } from './island.js';
import { Bucket, Grid, mat4, BOX, CYL8, CYL10, CONE7, PLANE } from './islanddeco.js';
import { PropSet, propSize, hasProps } from './props.js';

// ---- city constants, identical to neon/js/city.js, horizontally scaled by SC ----
const SC = 0.7;
const BLOCK = 56 * SC, ROAD_W = 14 * SC, WALK_W = 3.2 * SC, NX = 7, NZ = 7;
const X0 = -BLOCK * 3.5, Z0 = -BLOCK * 3;                    // -137.2, -117.6
const BEACH_ROAD = X0 + BLOCK * (NX - 1);                    // 98 海滨大道
const SEA_X = BEACH_ROAD + ROAD_W / 2 + 46 * SC;             // 135.1 海岸线
const ZMIN = Z0, ZMAX = Z0 + BLOCK * (NZ - 1);               // -117.6, 117.6
const roadX = (i) => X0 + i * BLOCK, roadZ = (j) => Z0 + j * BLOCK;
const STORE_BLOCKS = [[1, 1], [3, 4], [5, 2], [0, 4]];
const PAL = [0xffb3c7, 0xa8e6cf, 0xfff1c1, 0xc9b6ff, 0x9fd8ff, 0xffd0a8, 0xf6f6f2, 0xff9eb5, 0x8fe3d8];
const NEON = [0xff3fa4, 0x34f5ff, 0xffe84a, 0x9b5cff, 0x4dff8a, 0xff7a2f];

export const NEONBAY = { minX: -152, maxX: 158, minZ: -132, maxZ: 132 };   // 310 x 264
const CENTER = { x: (X0 + BEACH_ROAD) / 2, z: 0 };           // city centre (-28, 0), zone centre
// roads [x0, z0, x1, z1]: 7 north-south (incl. 海滨大道) + 7 east-west, 14 m wide like the standalone
const ROADS = [
  ...Array.from({ length: NX }, (_, i) => [roadX(i) - ROAD_W / 2, ZMIN - ROAD_W / 2, roadX(i) + ROAD_W / 2, ZMAX + ROAD_W / 2]),
  ...Array.from({ length: NZ }, (_, j) => [X0 - ROAD_W / 2, roadZ(j) - ROAD_W / 2, BEACH_ROAD + ROAD_W / 2, roadZ(j) + ROAD_W / 2]),
];
// vehicles parked at the kerbs of the real roads: [type, x, z, yaw] (yaw 0 = facing -z)
const BC = (j) => roadZ(j) + BLOCK / 2;   // block-centre z (clear of junctions)
const VSPOTS = [
  ['convert', BEACH_ROAD + 3.4, BC(0), 0], ['coupe', BEACH_ROAD - 3.4, BC(1), Math.PI], ['muscle', BEACH_ROAD + 3.4, BC(2), Math.PI],
  ['police', BEACH_ROAD - 3.4, BC(3), 0], ['convert', BEACH_ROAD + 3.4, BC(4), 0], ['bus', BEACH_ROAD - 3.4, BC(5), Math.PI],
  ['coupe', roadX(5) + 3.4, BC(1), 0], ['moto', roadX(5) - 3.4, BC(4), Math.PI], ['pickup', roadX(4) - 3.4, BC(2), 0],
  ['convert', roadX(4) + 3.4, BC(5), Math.PI], ['muscle', roadX(3) + 3.4, BC(0), Math.PI], ['bike', roadX(3) - 3.4, BC(3), 0],
  ['coupe', roadX(2) - 3.4, BC(4), 0], ['pickup', roadX(2) + 3.4, BC(2), Math.PI], ['moto', roadX(1) + 3.4, BC(5), 0],
  ['convert', roadX(1) - 3.4, BC(1), Math.PI], ['jeep', roadX(0) + 3.4, BC(3), 0], ['muscle', roadX(0) - 3.4, BC(2), Math.PI],
  ['coupe', roadX(1) + BLOCK / 2, roadZ(2) + 3.4, Math.PI / 2], ['convert', roadX(3) + BLOCK / 2, roadZ(4) - 3.4, -Math.PI / 2],
  ['pickup', roadX(2) + BLOCK / 2, roadZ(5) + 3.4, Math.PI / 2], ['moto', roadX(4) + BLOCK / 2, roadZ(1) - 3.4, -Math.PI / 2],
  ['heli', SEA_X - 16, BC(0), 0],   // on the sand
];

// seed=7 rng, identical to neon/js/city.js so the building sequence matches the standalone map
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
// separate rng for BR-only dressing (furniture) so it never perturbs the city sequence
let fseed = 99; const frand = () => (fseed = (fseed * 16807) % 2147483647) / 2147483647;
const fpick = (a) => a[(frand() * a.length) | 0];

// one window-unit texture, same drawing as city.js (white wall tinted by vertex colour, deep-blue glass)
function windowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#e6e6ee'; x.fillRect(0, 54, 64, 10);
  x.fillStyle = '#3d5b8c'; x.fillRect(14, 12, 36, 34);
  x.fillStyle = '#7fa6d9'; x.fillRect(14, 12, 36, 9);
  x.fillStyle = '#ffffff'; x.fillRect(31, 12, 2, 34);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}
function adTex(t1, t2, bg, fg) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 256, 128); g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.fillStyle = fg; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.fillText(t1, 128, t2 ? 64 : 80);
  x.font = 'bold 22px sans-serif'; x.fillText(t2, 128, 100);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildNeonBay(scene, quality, seaCol = 0x2fc6d8) {
  seed = 7; fseed = 99;
  const solids = [], minimapRects = [], G_DOORS = [], G_ROOMS = [], LOOT_SPOTS = [], BLD = [], SHOPS = [], TOWERS = [], PALMS = [];
  const DD = { low: 55, mid: 80, high: 130 }[quality] || 80;
  const HALF = 175, GC = { x: 3, z: 0 };
  const big = new Grid(HALF, 4, GC.x, GC.z, 0), leaf = new Grid(HALF, 4, GC.x, GC.z, 0),
    det = new Grid(HALF, 6, GC.x, GC.z, DD), neon = new Grid(HALF, 4, GC.x, GC.z, 0), paint = new Bucket();
  const IN = new PropSet(24, quality === 'high' ? 50 : 32, 'indoor');   // finer chunks: small-room furniture culls sooner
  const B = (x, z) => big.at(x, z), D = (x, z) => det.at(x, z), N = (x, z) => neon.at(x, z);
  const solid = (x0, y0, z0, x1, y1, z1, col, mm, bucket) => {
    solids.push(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)));
    if (mm) minimapRects.push({ x0, z0, x1, z1, c: mm });
    if (col != null) (bucket || B((x0 + x1) / 2, (z0 + z1) / 2)).add(BOX, mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0), col);
  };
  const box = (bk, x, y, z, sx, sy, sz, col, ry = 0) => bk.add(BOX, mat4(x, y, z, 0, ry, 0, sx, sy, sz), col);
  const vb = (x, y, z, sx, sy, sz, col) => box(B(x, z), x, y, z, sx, sy, sz, col);          // visual box, big grid
  const vd = (x, y, z, sx, sy, sz, col) => box(D(x, z), x, y, z, sx, sy, sz, col);          // visual box, detail grid
  const flat = (x, y, z, sx, sz, col) => paint.add(PLANE, mat4(x, y, z, 0, 0, 0, sx, 1, sz), col);
  const blocked = (x0, z0, x1, z1, pad = 0) => solids.some(b => b.max.y > 0.05 && b.min.y < 2 && x1 + pad > b.min.x && x0 - pad < b.max.x && z1 + pad > b.min.z && z0 - pad < b.max.z);
  const props = hasProps();
  let furniture = 0, partitions = 0, towerRooms = 0, cellMin = 1e9, cellMax = 0;
  const put = (k, x, z, ry, s, solidH) => {
    if (!props) return false;
    const sz = propSize(k), w = sz.x * s, d = sz.z * s, c = Math.abs(Math.cos(ry)), si = Math.abs(Math.sin(ry)), hx = (c * w + si * d) / 2, hz = (si * w + c * d) / 2;
    if (solidH && blocked(x - hx, z - hz, x + hx, z + hz, 0.05)) return false;
    IN.add(k, x, 0, z, ry, s);
    if (solidH) solid(x - hx * 0.92, 0, z - hz * 0.92, x + hx * 0.92, solidH, z + hz * 0.92, null);
    furniture++; return true;
  };

  // ---------- sea, sand, grass (city colours; sea east of SEA_X) ----------
  const span = { x0: X0 - BLOCK, x1: SEA_X + 120, z0: Z0 - BLOCK, z1: ZMAX + BLOCK };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(500, 650), new THREE.MeshLambertMaterial({ color: 0x2fc6d8 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(SEA_X + 250, -0.35, 0); scene.add(sea);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(3, 500), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  foam.rotation.x = -Math.PI / 2; foam.position.set(SEA_X + 0.5, -0.2, 0); scene.add(foam);
  const foam2 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 500), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
  foam2.rotation.x = -Math.PI / 2; foam2.position.set(SEA_X + 5, -0.25, 0); scene.add(foam2);
  flat((span.x0 + SEA_X) / 2, 0, 0, SEA_X - span.x0, span.z1 - span.z0, 0xbfe3a0);                                   // grass
  flat((SEA_X + BEACH_ROAD + ROAD_W / 2 + WALK_W) / 2, 0.012, 0, SEA_X - (BEACH_ROAD + ROAD_W / 2 + WALK_W), span.z1 - span.z0, 0xf7e2b5);   // sand
  minimapRects.push({ x0: NEONBAY.minX, z0: NEONBAY.minZ, x1: BEACH_ROAD + ROAD_W / 2 + WALK_W, z1: NEONBAY.maxZ, c: '#bfe3a0' },
    { x0: BEACH_ROAD + ROAD_W / 2 + WALK_W, z0: NEONBAY.minZ, x1: SEA_X, z1: NEONBAY.maxZ, c: '#f7e2b5' },
    { x0: SEA_X, z0: NEONBAY.minZ, x1: NEONBAY.maxX, z1: NEONBAY.maxZ, c: '#2fc6d8' });
  // low boundary wall (BR edge, like Miami's sea wall): white with a pink cap
  { const { minX, maxX, minZ, maxZ } = NEONBAY;
    solid(minX - 0.6, 0, minZ - 0.6, maxX + 0.6, 1.4, minZ + 0.6, 0xfff6ea); solid(minX - 0.6, 0, maxZ - 0.6, maxX + 0.6, 1.4, maxZ + 0.6, 0xfff6ea);
    solid(minX - 0.6, 0, minZ, minX + 0.6, 1.4, maxZ, 0xfff6ea); solid(maxX - 0.6, 0, minZ, maxX + 0.6, 1.4, maxZ, 0xfff6ea);
    vb(3, 1.48, minZ, maxX - minX + 1.6, 0.16, 1.6, 0xff9eb5); vb(3, 1.48, maxZ, maxX - minX + 1.6, 0.16, 1.6, 0xff9eb5);
    vb(minX, 1.48, 0, 1.6, 0.16, maxZ - minZ + 1.6, 0xff9eb5); vb(maxX, 1.48, 0, 1.6, 0.16, maxZ - minZ + 1.6, 0xff9eb5); }

  // ---------- roads + markings + crosswalks (city layout) ----------
  for (let i = 0; i < NX; i++) {
    const x = roadX(i);
    flat(x, 0.03, 0, ROAD_W, ZMAX - ZMIN + ROAD_W, 0x6f7088);
    for (let z = ZMIN; z < ZMAX; z += 4.2) if (Math.abs(((z - ZMIN) % BLOCK)) > ROAD_W / 2 + 1.4 && Math.abs(((z - ZMIN) % BLOCK) - BLOCK) > ROAD_W / 2 + 1.4)
      flat(x, 0.055, z + 1.1, 0.22, 2.2, 0xfff6c8);
  }
  for (let j = 0; j < NZ; j++) {
    const z = roadZ(j);
    flat((X0 + BEACH_ROAD) / 2, 0.035, z, BEACH_ROAD - X0 + ROAD_W, ROAD_W, 0x6f7088);
    for (let x = X0; x < BEACH_ROAD; x += 4.2) { const r = (x - X0) % BLOCK; if (r > ROAD_W / 2 + 1.4 && r < BLOCK - ROAD_W / 2 - 1.4) flat(x + 1.1, 0.06, z, 2.2, 0.22, 0xfff6c8); }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = roadX(i), z = roadZ(j);
    for (let k = -2; k <= 2; k++) {
      flat(x + k * 1.8, 0.065, z - ROAD_W / 2 - 1.2, 0.9, 2.0, 0xffffff);
      flat(x + k * 1.8, 0.065, z + ROAD_W / 2 + 1.2, 0.9, 2.0, 0xffffff);
      flat(x - ROAD_W / 2 - 1.2, 0.07, z + k * 1.8, 2.0, 0.9, 0xffffff);
      flat(x + ROAD_W / 2 + 1.2, 0.07, z + k * 1.8, 2.0, 0.9, 0xffffff);
    }
  }
  for (const [x0, z0, x1, z1] of ROADS) minimapRects.push({ x0, z0, x1, z1, c: '#6f7088' });

  // ---------- tower uppers: one window-textured merged mesh (city tower() UVs, base at the ceiling) ----------
  const TW = { p: [], n: [], uv: [], c: [] }, _col = new THREE.Color();
  const GF = 3.6;   // ground-floor height / ceiling slab level
  function towerUpper(w, h, d, cx, cz, col) {
    const uh = h - GF; if (uh <= 0.1) return;
    const g = new THREE.BoxGeometry(w, uh, d).toNonIndexed(); g.translate(cx, GF + uh / 2, cz);
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    _col.setHex(col);
    for (let i = 0; i < p.count; i++) {
      const ny = n.getY(i), nx = n.getX(i);
      if (Math.abs(ny) > 0.5) uv.setXY(i, 0.02, 0.98);
      else { const along = Math.abs(nx) > 0.5 ? p.getZ(i) : p.getX(i); uv.setXY(i, along / 4.2, p.getY(i) / 3.6 + 0.12); }
      TW.p.push(p.getX(i), p.getY(i), p.getZ(i)); TW.n.push(n.getX(i), n.getY(i), n.getZ(i));
      TW.uv.push(uv.getX(i), uv.getY(i)); TW.c.push(_col.r, _col.g, _col.b);
    }
    g.dispose();
  }

  // ---------- enterable ground floor: exterior doors + compact room grid (partition doorways, loot per room) ----------
  function groundFloor(cx, cz, w, d, col, doorFaces) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, t = 0.4, door = 2.4;
    // small rooms filling the footprint: ~4 m cells by actual size (2..6 per axis; a 21x23 m hall is
    // 5x6 rooms of ~4 m, a 9x10 m tower 2x3), no leftover open floor; a cell that would exceed 4.8 m
    // gets one more division instead of leaving a wide room (cells land ~3.2-4.8 m, most 3.5-4.5)
    const cellsFor = (len) => { let n = Math.max(2, Math.min(6, Math.round(len / 4.0))); if (len / n > 4.8 && n < 6) n++; return n; };
    const nx = cellsFor(w), nz = cellsFor(d);
    towerRooms += nx * nz; cellMin = Math.min(cellMin, w / nx, d / nz); cellMax = Math.max(cellMax, w / nx, d / nz);
    const colC = Array.from({ length: nx }, (_, i) => x0 + w * (i + 0.5) / nx);
    const rowC = Array.from({ length: nz }, (_, j) => z0 + d * (j + 0.5) / nz);
    const midC = colC[nx >> 1], midR = rowC[nz >> 1];   // exterior doors open into a room, never into a partition
    const n = doorFaces.includes('n') ? [midC] : [], s = doorFaces.includes('s') ? [midC] : [],
      we = doorFaces.includes('w') ? [midR] : [], e = doorFaces.includes('e') ? [midR] : [];
    const wallX = (z, gaps) => { let x = x0; for (const gc of gaps) { if (gc - door / 2 > x) solid(x, 0, z - t / 2, gc - door / 2, GF, z + t / 2, col); solid(gc - door / 2, 2.6, z - t / 2, gc + door / 2, GF, z + t / 2, col); x = gc + door / 2; } if (x < x1) solid(x, 0, z - t / 2, x1, GF, z + t / 2, col); };
    const wallZ = (x, gaps) => { let z = z0; for (const gc of gaps) { if (gc - door / 2 > z) solid(x - t / 2, 0, z, x + t / 2, GF, gc - door / 2, col); solid(x - t / 2, 2.6, gc - door / 2, x + t / 2, GF, gc + door / 2, col); z = gc + door / 2; } if (z < z1) solid(x - t / 2, 0, z, x + t / 2, GF, z1, col); };
    wallX(z0, n); wallX(z1, s); wallZ(x0, we); wallZ(x1, e);
    solid(x0, GF, z0, x1, GF + 0.25, z1, null);                       // ceiling slab (visual: white band below)
    flat(cx, 0.075, cz, w - 0.4, d - 0.4, 0xfdf3e3);                  // interior floor
    // ground-floor windows (blue glass through the wall, white sill), skipping the doors
    const walls = [['x', z0, x0, x1, n], ['x', z1, x0, x1, s], ['z', x0, z0, z1, we], ['z', x1, z0, z1, e]];
    for (const [ax, fixed, a0, a1, gaps] of walls) {
      for (let p = a0 + 2.0; p <= a1 - 2.0; p += 3.4) {
        if (gaps.some(g => Math.abs(p - g) < door / 2 + 1.2)) continue;
        if (ax === 'x') { vd(p, 1.85, fixed, 1.4, 1.4, t + 0.08, 0x3d5b8c); vd(p, 2.38, fixed, 1.4, 0.36, t + 0.1, 0x7fa6d9); vd(p, 1.08, fixed, 1.6, 0.12, t + 0.24, 0xffffff); }
        else { vd(fixed, 1.85, p, t + 0.08, 1.4, 1.4, 0x3d5b8c); vd(fixed, 2.38, p, t + 0.1, 0.36, 1.4, 0x7fa6d9); vd(fixed, 1.08, p, t + 0.24, 0.12, 1.6, 0xffffff); }
      }
      for (const g of gaps) {   // white door frame
        for (const sd of [-1, 1]) ax === 'x' ? vd(g + sd * (door / 2 + 0.09), 1.3, fixed, 0.18, 2.6, t + 0.14, 0xffffff) : vd(fixed, 1.3, g + sd * (door / 2 + 0.09), t + 0.14, 2.6, 0.18, 0xffffff);
        ax === 'x' ? vd(g, 2.72, fixed, door + 0.5, 0.24, t + 0.16, 0xffffff) : vd(fixed, 2.72, g, t + 0.16, 0.24, door + 0.5, 0xffffff);
      }
    }
    // partition grid: a doorway gap (1.7 m wide, 2.4 m lintel) between every pair of neighbouring rooms
    const pc = 0xfdf6ec, gapW = 1.7, gaps = [];
    const partWall = (vertical, fixed, a0, a1, centres) => {
      partitions++;
      let a = a0;
      for (const gc of centres) {
        if (gc - gapW / 2 > a) vertical ? solid(fixed - 0.14, 0, a, fixed + 0.14, GF, gc - gapW / 2, pc) : solid(a, 0, fixed - 0.14, gc - gapW / 2, GF, fixed + 0.14, pc);
        vertical ? solid(fixed - 0.14, 2.4, gc - gapW / 2, fixed + 0.14, GF, gc + gapW / 2, pc) : solid(gc - gapW / 2, 2.4, fixed - 0.14, gc + gapW / 2, GF, fixed + 0.14, pc);
        gaps.push(vertical ? [fixed, gc] : [gc, fixed]);
        a = gc + gapW / 2;
      }
      if (a < a1) vertical ? solid(fixed - 0.14, 0, a, fixed + 0.14, GF, a1, pc) : solid(a, 0, fixed - 0.14, a1, GF, fixed + 0.14, pc);
    };
    for (let i = 1; i < nx; i++) partWall(true, x0 + w * i / nx, z0 + t / 2, z1 - t / 2, rowC);
    for (let j = 1; j < nz; j++) partWall(false, z0 + d * j / nz, x0 + t / 2, x1 - t / 2, colC);
    // one G_ROOMS point + one loot spot per room (loot spot offset from centre, away from the doorway cross)
    const rooms = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const rx0 = x0 + w * i / nx, rx1 = x0 + w * (i + 1) / nx, rz0 = z0 + d * j / nz, rz1 = z0 + d * (j + 1) / nz;
      G_ROOMS.push(new THREE.Vector3(colC[i], 0, rowC[j]));
      const sx = (i + j) % 2 ? 1 : -1, sz = (i * 2 + j) % 2 ? 1 : -1;
      const lx = colC[i] + sx * w / nx * 0.22, lz = rowC[j] + sz * d / nz * 0.22;
      rooms.push({ x0: rx0, x1: rx1, z0: rz0, z1: rz1, cx: colC[i], cz: rowC[j], loot: [lx, lz] });
      LOOT_SPOTS.push(new THREE.Vector3(lx, 0, lz));
    }
    for (const g of n) G_DOORS.push(new THREE.Vector3(g, 0, z0)); for (const g of s) G_DOORS.push(new THREE.Vector3(g, 0, z1));
    for (const g of we) G_DOORS.push(new THREE.Vector3(x0, 0, g)); for (const g of e) G_DOORS.push(new THREE.Vector3(x1, 0, g));
    BLD.push({ x0, x1, z0, z1, t, door, n, s, w: we, e, rooms, gaps });
  }

  // ---------- 24H convenience store (city store(), enterable front, counter + shelves) ----------
  function store(x, z, w, d) {
    w = Math.min(w, 10); d = Math.min(d, 9);
    const H = 4.4, T = 0.3, col = 0xfff6ea, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    solid(x0, 0, z1 - T / 2, x1, H, z1 + T / 2, col);                       // back wall
    solid(x0 - T / 2, 0, z0, x0 + T / 2, H, z1, col);                       // left wall
    solid(x1 - T / 2, 0, z0, x1 + T / 2, H, z1, col);                       // right wall
    solid(x0, 0, z0 - T / 2, x - 2.2, H, z0 + T / 2, col);                  // front segments (wide entrance)
    solid(x + 2.2, 0, z0 - T / 2, x1, H, z0 + T / 2, col);
    solid(x - 2.2, 3.0, z0 - T / 2, x + 2.2, H, z0 + T / 2, col);           // entrance lintel
    solid(x0 - 0.3, H, z0 - 0.3, x1 + 0.3, H + 0.4, z1 + 0.3, 0xffffff);    // roof slab (solid: parachute-safe)
    vb(x, H - 0.5, z0 - 0.05, w, 1.0, 0.35, 0x2ad6c8);                      // 门头 band
    flat(x, 0.075, z, w - 0.2, d - 0.2, 0xe8f6ff);                          // floor tiles
    for (const sx of [-1, 1]) vd(x + sx * (2.2 + (w / 2 - 2.2) / 2), 1.7, z0, w / 2 - 2.6, 2.2, T + 0.08, 0x9fd8ff);   // shopfront glass
    solid(x - 2.2, 0, z1 - 2.7, x + 2.2, 1.1, z1 - 1.7, 0xff6fa8);          // counter
    vd(x - 1.2, 1.35, z1 - 2.2, 1.2, 0.5, 0.6, 0x3a3a50);                   // register
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {                  // shelves + goods
      const sz = z0 + 1.7 + k * 2.1;
      solid(x + s * (w / 2 - 0.8) - 0.4, 0, sz - 1.0, x + s * (w / 2 - 0.8) + 0.4, 2.0, sz + 1.0, 0xdcdce6);
      for (let m = 0; m < 3; m++) vd(x + s * (w / 2 - 0.85), 0.5 + m * 0.6, sz, 0.7, 0.4, 1.9, [0xff4d6d, 0xffd84a, 0x4dff8a, 0x34a8ff][(k + m) % 4]);
    }
    box(N(x, z), x, H - 1.05, z0 - 0.24, w, 0.12, 0.2, 0xff3fa4);           // neon strip under the sign
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.9), new THREE.MeshBasicMaterial({ map: adTex('24H 便利店', '', ['#2ad6c8', '#2ad6c8'], '#ffffff'), toneMapped: false }));
    sign.position.set(x, H - 0.5, z0 - 0.26); sign.rotation.y = Math.PI; scene.add(sign);
    minimapRects.push({ x0, z0, x1, z1, c: '#2ad6c8' });
    G_DOORS.push(new THREE.Vector3(x, 0, z0));
    G_ROOMS.push(new THREE.Vector3(x, 0, z - 0.5));
    LOOT_SPOTS.push(new THREE.Vector3(x - 1.6, 0, z - 1.2), new THREE.Vector3(x + 1.6, 0, z - 0.2), new THREE.Vector3(x, 0, z1 - 3.6));
    BLD.push({ x0, x1, z0, z1, t: T, door: 4.4, n: [x], s: [], w: [], e: [], shop: true });
    SHOPS.push({ x, z: z1 - 3.6, b: { x0, x1, z0, z1 } });                  // rob/loot point in front of the counter
  }

  // ---------- blocks: sidewalks + towers / parks / stores (city sequence, seed=7) ----------
  const inner = BLOCK - ROAD_W;               // 29.4, block incl. sidewalk
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) {
    const cx = roadX(i) + BLOCK / 2, cz = roadZ(j) + BLOCK / 2;
    flat(cx, 0.045, cz, inner, inner, 0xf4dcc2);                             // sidewalk slab
    const lot = inner - WALK_W * 2 - SC;                                    // 24.2 buildable
    const park = (i === 2 && j === 3) || (i === 4 && j === 1);
    if (park) {   // 小广场: lawn + fountain
      flat(cx, 0.06, cz, lot, lot, 0x9fd98a);
      minimapRects.push({ x0: cx - lot / 2, z0: cz - lot / 2, x1: cx + lot / 2, z1: cz + lot / 2, c: '#9fd98a' });
      const bk = B(cx, cz);
      bk.add(CYL10, mat4(cx, 0.4, cz, 0, 0, 0, 3.0, 0.8, 3.0), 0xf2f2f2);
      bk.add(CYL10, mat4(cx, 0.82, cz, 0, 0, 0, 2.4, 0.1, 2.4), 0x5fd4ff);
      bk.add(CYL10, mat4(cx, 1.6, cz, 0, 0, 0, 0.5, 2.4, 0.5), 0xf2f2f2);
      bk.add(CYL10, mat4(cx, 2.9, cz, 0, 0, 0, 1.1, 0.25, 1.1), 0x5fd4ff);
      solid(cx - 3.1, 0, cz - 3.1, cx + 3.1, 1.0, cz + 3.1, null);
      PALMS.push([cx - lot / 2 + 2.2, cz - lot / 2 + 2.2], [cx + lot / 2 - 2.2, cz - lot / 2 + 2.2], [cx - lot / 2 + 2.2, cz + lot / 2 - 2.2], [cx + lot / 2 - 2.2, cz + lot / 2 - 2.2]);
      G_ROOMS.push(new THREE.Vector3(cx - 7, 0, cz - 7), new THREE.Vector3(cx + 7, 0, cz + 7));   // park loot spots
      LOOT_SPOTS.push(new THREE.Vector3(cx - 7, 0, cz - 7), new THREE.Vector3(cx + 7, 0, cz + 7), new THREE.Vector3(cx - 7, 0, cz + 7), new THREE.Vector3(cx + 7, 0, cz - 7));
      continue;
    }
    const beachSide = i === NX - 2;               // 海边那一排: taller hotels
    const split = rnd() < 0.35 ? 1 : rnd() < 0.6 ? 2 : 4;
    const cells = split === 1 ? [[0, 0, 1, 1]] : split === 2 ? (rnd() < 0.5 ? [[-0.25, 0, 0.5, 1], [0.25, 0, 0.5, 1]] : [[0, -0.25, 1, 0.5], [0, 0.25, 1, 0.5]])
      : [[-0.25, -0.25, 0.5, 0.5], [0.25, -0.25, 0.5, 0.5], [-0.25, 0.25, 0.5, 0.5], [0.25, 0.25, 0.5, 0.5]];
    const storeHere = STORE_BLOCKS.some(([a, b]) => a === i && b === j);
    if (storeHere) cells.splice(0, cells.length, [-0.25, -0.25, 0.5, 0.5], [0.25, -0.25, 0.5, 0.5], [0, 0.25, 1, 0.5]);
    for (const [ox, oz, sx, sz] of cells) {
      const w = lot * sx - 1.4 - rnd() * 2.1, d = lot * sz - 1.4 - rnd() * 2.1;
      const x = cx + ox * lot, z = cz + oz * lot;
      if (storeHere && ox < 0 && oz < 0) { store(x, z, lot * sx - 2.1, lot * sz - 2.1); continue; }
      const h = (beachSide ? 18 + rnd() * 26 : 7 + rnd() * (Math.hypot(i - 2.5, j - 2.5) < 1.6 ? 40 : 18)) * 0.85;   // heights near-full
      const col = pick(PAL);
      // enterable ground floor + textured upper tower + solids (upper box + roof slab)
      const doorFaces = beachSide ? ['e', 'w'] : (TOWERS.length % 2 ? ['s', 'e'] : ['s', 'w']);
      groundFloor(x, z, w, d, col, doorFaces);
      towerUpper(w, h, d, x, z, col);
      solid(x - w / 2, GF, z - d / 2, x + w / 2, h, z + d / 2, null);                    // upper tower collision
      solid(x - w / 2 - 0.2, h, z - d / 2 - 0.2, x + w / 2 + 0.2, h + 0.6, z + d / 2 + 0.2, 0xffffff);   // 屋檐 / roof slab
      minimapRects.push({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, c: '#' + new THREE.Color(col).multiplyScalar(0.85).getHexString() });
      TOWERS.push({ x, z, w, d, h, col });
      // balconies: south face (inland) / sea face (beach hotels), city rules + rng
      if (!beachSide && rnd() < 0.45 && h > 9) for (let y = 6.1; y < h - 1; y += 3.06) {
        vd(x, y, z + d / 2 + 0.5, Math.min(w * 0.5, 5), 0.16, 1.0, 0xffffff);
        vd(x, y + 0.42, z + d / 2 + 0.98, Math.min(w * 0.5, 5), 0.7, 0.06, 0xdcdce6);
      }
      if (beachSide) for (let y = 6.1; y < h - 1; y += 3.06) {
        vd(x + w / 2 + 0.55, y, z, 1.1, 0.16, d * 0.86, 0xffffff);
        vd(x + w / 2 + 1.08, y + 0.42, z, 0.06, 0.7, d * 0.86, 0x8fe3d8);
      }
      for (let k = 0; k < 3; k++) if (rnd() < 0.6) vd(x + (rnd() - 0.5) * (w - 2), h + 1.0, z + (rnd() - 0.5) * (d - 2), 1.1, 0.8, 1.1, 0xb8bcc8);   // rooftop AC
      vb(x, GF, z, w + 0.3, 0.5, d + 0.3, 0xffffff);                                      // storefront band
      if (rnd() < 0.7) vb(x + (rnd() - 0.5) * w * 0.4, h + 1.7, z + (rnd() - 0.5) * d * 0.4, Math.min(w, 6) * 0.6, 2.2, Math.min(d, 6) * 0.6, 0xdcdce6);   // rooftop hut
      const nc = pick(NEON), face = Math.floor(rnd() * 4);
      const sy = 4.4 + rnd() * Math.max(0.5, h - 7), sw = Math.min(5, (face % 2 ? d : w) * 0.6), nb = N(x, z);
      if (face === 0) box(nb, x, sy, z + d / 2 + 0.2, sw, 1.3, 0.25, nc);
      if (face === 1) box(nb, x + w / 2 + 0.2, sy, z, 0.25, 1.3, sw, nc);
      if (face === 2) box(nb, x, sy, z - d / 2 - 0.2, sw, 1.3, 0.25, nc);
      if (face === 3) box(nb, x - w / 2 - 0.2, sy, z, 0.25, 1.3, sw, nc);
      if (h > 14 && rnd() < 0.6) box(nb, x + w / 2 + 0.45, h * 0.5, z + d * 0.25, 0.45, Math.min(8, h * 0.4), 1.4, pick(NEON));   // vertical sign
      const aw = pick([0xff5f8a, 0x2ad6c8, 0xffcf4a, 0x7c6cff]);                        // awnings N/S
      vd(x, 3.0, z + d / 2 + 0.65, Math.min(w * 0.8, 6.5), 0.18, 1.3, aw);
      vd(x, 3.0, z - d / 2 - 0.65, Math.min(w * 0.8, 6.5), 0.18, 1.3, aw);
    }
  }
  // pink promenade east of 海滨大道
  flat(BEACH_ROAD + ROAD_W / 2 + WALK_W / 2 + 0.2, 0.045, 0, WALK_W + 0.4, span.z1 - span.z0, 0xffc9d6);
  minimapRects.push({ x0: BEACH_ROAD + ROAD_W / 2, z0: NEONBAY.minZ, x1: BEACH_ROAD + ROAD_W / 2 + WALK_W + 0.4, z1: NEONBAY.maxZ, c: '#ffc9d6' });

  // ---------- beach: umbrellas + lifeguard towers (city sequence) ----------
  for (let z = ZMIN; z < ZMAX; z += 15.4) {
    const x = BEACH_ROAD + ROAD_W / 2 + (16 + rnd() * 14) * SC, uz = z + rnd() * 5.6, bk = D(x, uz);
    bk.add(CYL8, mat4(x, 1.2, uz, 0, 0, 0, 0.06, 2.4, 0.06), 0xffffff);
    bk.add(CONE7, mat4(x, 2.5, uz, 0, 0, 0, 1.6, 0.7, 1.6), pick([0xff5f8a, 0x2ad6c8, 0xffcf4a, 0x9b5cff]));
    vd(x + 1.2, 0.06, uz + 0.6, 1.8, 0.05, 0.8, pick([0xffffff, 0xff9eb5, 0x9fd8ff]));
  }
  for (const z of [ZMIN + 28, 0, ZMAX - 28]) {
    const x = SEA_X - 7;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vb(x + a * 1.1, 1.3, z + b * 1.1, 0.2, 2.6, 0.2, 0xffffff);
    vb(x, 3.4, z, 3, 1.6, 3, 0xff8fb0); vb(x, 4.35, z, 3.4, 0.3, 3.4, 0x34d0e0);
    solid(x - 1.4, 0, z - 1.4, x + 1.4, 4.5, z + 1.4, null);
    minimapRects.push({ x0: x - 1.5, z0: z - 1.5, x1: x + 1.5, z1: z + 1.5, c: '#ff8fb0' });
  }

  // ---------- palms: 海滨大道 both sides + middle street + park corners (city positions) ----------
  for (let z = ZMIN - 14; z < ZMAX + 14; z += 8.4) { PALMS.push([BEACH_ROAD + ROAD_W / 2 + WALK_W + 1.1, z]); PALMS.push([BEACH_ROAD - ROAD_W / 2 - 0.9, z + 4.2]); }
  for (let i = 0; i < NX - 1; i++) for (let k = 1; k < 4; k++) PALMS.push([roadX(i) + k * BLOCK / 4, roadZ(3) + ROAD_W / 2 + 0.9]);
  for (const [x, z] of PALMS) {
    const sc = 0.85 + rnd() * 0.35, rot = rnd() * 6.28;                 // city palms() rng: scale + rotation
    const h = 6.2 * sc, lean = Math.cos(rot) * 0.5, leanZ = Math.sin(rot) * 0.5;
    solid(x - 0.3, 0, z - 0.3, x + 0.3, h, z + 0.3, null);
    const bk = B(x, z);
    bk.add(CYL8, mat4(x + lean / 2, h / 2, z + leanZ / 2, leanZ / h, 0, -lean / h, 0.22 * sc, h, 0.22 * sc), 0xb58a5c);
    const tx = x + lean, tz = z + leanZ;
    for (let k = 0; k < 7; k++) { const a = rot + k / 7 * Math.PI * 2;
      leaf.at(x, z).add(FROND, mat4(tx + Math.cos(a) * 1.3 * sc, h - 0.35 * sc, tz + Math.sin(a) * 1.3 * sc, 0, -a, -0.42, 2.8 * sc, sc, sc), k % 2 ? 0x2fae57 : 0x3fbf6a); }
    minimapRects.push({ x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1, c: '#3e8f3a' });
  }

  // ---------- street lamps (city positions) ----------
  const lampPts = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ - 1; j++) lampPts.push([roadX(i) + ROAD_W / 2 + 0.6, roadZ(j) + BLOCK / 2, 0]);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX - 1; i++) lampPts.push([roadX(i) + BLOCK / 2, roadZ(j) - ROAD_W / 2 - 0.6, 1]);
  for (const [x, z, horiz] of lampPts) {
    const bk = D(x, z);
    bk.add(CYL8, mat4(x, 2.6, z, 0, 0, 0, 0.09, 5.2, 0.09), 0x3a3a50);
    if (horiz) { vd(x, 5.2, z + 0.6, 0.12, 0.1, 1.4, 0x3a3a50); box(N(x, z), x, 5.12, z + 1.15, 0.3, 0.12, 0.5, 0xfff2b0); }
    else { vd(x - 0.6, 5.2, z, 1.4, 0.1, 0.12, 0x3a3a50); box(N(x, z), x - 1.15, 5.12, z, 0.5, 0.12, 0.3, 0xfff2b0); }
    solid(x - 0.15, 0, z - 0.15, x + 0.15, 5, z + 0.15, null);
  }

  // ---------- street detail: benches, bins, hydrants, bus stops (city details()) ----------
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) {
    const cx = roadX(i) + BLOCK / 2, cz = roadZ(j) + BLOCK / 2, e = (BLOCK - ROAD_W) / 2 - 0.7;
    for (const [bx, bz, rot] of [[cx - 5.6, cz - e, 0], [cx + 5.6, cz + e, 1]]) {
      vd(bx, 0.62, bz, 2.2, 0.12, 0.6, 0xffa94d); vd(bx, 0.95, bz + (rot ? -0.28 : 0.28), 2.2, 0.5, 0.1, 0xffa94d);
      vd(bx - 0.9, 0.42, bz, 0.1, 0.5, 0.5, 0x3a3a50); vd(bx + 0.9, 0.42, bz, 0.1, 0.5, 0.5, 0x3a3a50);
      solid(bx - 1.1, 0, bz - 0.3, bx + 1.1, 1, bz + 0.3, null);
    }
    for (const [tx, tz] of [[cx - e, cz - 4], [cx + e, cz + 4]]) {
      D(tx, tz).add(CYL10, mat4(tx, 0.45, tz, 0, 0, 0, 0.32, 0.9, 0.32), 0x2ad6c8);
      D(tx, tz).add(CYL10, mat4(tx, 0.94, tz, 0, 0, 0, 0.35, 0.08, 0.35), 0x1f8c84);
    }
    D(cx + e, cz - e + 2).add(CYL8, mat4(cx + e, 0.3, cz - e + 2, 0, 0, 0, 0.17, 0.6, 0.17), 0xff3a4a);
  }
  for (const [x, z, r] of [[BEACH_ROAD - ROAD_W / 2 - 1.4, roadZ(2) + 14, 0], [BEACH_ROAD - ROAD_W / 2 - 1.4, roadZ(4) + 14, 0],
    [roadX(2) + 14, roadZ(3) - ROAD_W / 2 - 1.4, 1], [roadX(4) + 14, roadZ(3) - ROAD_W / 2 - 1.4, 1]]) {
    const P = (lx, ly, lz, sx, sy, sz, col) => r ? vd(x + lz, ly, z + lx, sz, sy, sx, col) : vd(x + lx, ly, z + lz, sx, sy, sz, col);
    for (const [lx, lz] of [[-1.8, 0.8], [1.8, 0.8], [-1.8, -0.8], [1.8, -0.8]]) P(lx, 1.3, lz, 0.12, 2.6, 0.12, 0x3a3a50);
    P(0, 2.65, 0, 4.2, 0.14, 2.0, 0xff5fae); P(0, 0.6, 0.5, 3.6, 0.1, 0.5, 0xffffff); P(0, 1.5, 0.82, 3.6, 1.6, 0.06, 0xbfe9ff);
    solid(x - (r ? 1 : 2.1), 0, z - (r ? 2.1 : 1), x + (r ? 1 : 2.1), 2.7, z + (r ? 2.1 : 1), null);
  }

  // ---------- traffic lights: 2 poles per junction, animated bulbs (city cycle) ----------
  const bulbB = { nsR: new Bucket(), nsG: new Bucket(), ewR: new Bucket(), ewG: new Bucket() };
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = roadX(i), z = roadZ(j);
    for (const [sx, sz] of [[1, -1], [-1, 1]]) {
      const px = x + sx * (ROAD_W / 2 + 0.6), pz = z + sz * (ROAD_W / 2 + 0.6), bk = D(px, pz);
      bk.add(CYL8, mat4(px, 2.3, pz, 0, 0, 0, 0.1, 4.6, 0.1), 0x2a2a38);
      vd(px, 4.6, pz - sz * 1.2, 0.1, 0.1, 2.4, 0x2a2a38); vd(px, 4.1, pz - sz * 2.3, 0.5, 1.1, 0.4, 0x22222c);
      bulbB.nsR.add(BOX, mat4(px, 4.38, pz - sz * 2.52, 0, 0, 0, 0.3, 0.26, 0.06), 0xffffff);
      bulbB.nsG.add(BOX, mat4(px, 3.82, pz - sz * 2.52, 0, 0, 0, 0.3, 0.26, 0.06), 0xffffff);
      vd(px - sx * 1.2, 4.9, pz, 2.4, 0.1, 0.1, 0x2a2a38); vd(px - sx * 2.3, 4.4, pz, 0.4, 1.1, 0.5, 0x22222c);
      bulbB.ewR.add(BOX, mat4(px - sx * 2.52, 4.68, pz, 0, 0, 0, 0.06, 0.26, 0.3), 0xffffff);
      bulbB.ewG.add(BOX, mat4(px - sx * 2.52, 4.12, pz, 0, 0, 0, 0.06, 0.26, 0.3), 0xffffff);
      solid(px - 0.15, 0, pz - 0.15, px + 0.15, 5, pz + 0.15, null);
    }
  }
  const bulbMats = {};
  for (const k in bulbB) { bulbMats[k] = new THREE.MeshBasicMaterial({ color: 0x401010 }); const m = bulbB[k].mesh(bulbMats[k]); if (m) scene.add(m); }

  // ---------- rooftop billboards on the 5 tallest towers (city ads) ----------
  const ADS = [['霓虹湾冲浪节', 'SURF FEST · 周末', ['#ff5fae', '#ffb35f'], '#ffffff'], ['粉粉汽水', 'PINKY SODA', ['#7c6cff', '#ff5fae'], '#ffffff'],
    ['海鸥电台 88.8', '整夜放歌', ['#2ad6c8', '#2f6dff'], '#ffffff'], ['棕榈车行', '新车上市', ['#ffe84a', '#ff7a2f'], '#2a2a34'], ['夕阳冰淇淋', '买一送一', ['#ff9eb5', '#fff1c1'], '#7a2bff']];
  [...TOWERS].sort((a, b) => b.h - a.h).slice(0, ADS.length).forEach((t, k) => {
    const [a, b, bg, fg] = ADS[k], g = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 3.75), new THREE.MeshBasicMaterial({ map: adTex(a, b, bg, fg), side: THREE.DoubleSide, toneMapped: false }));
    panel.position.set(0, 3.0, 0);
    const legs = new Bucket();
    legs.add(BOX, mat4(-2.5, 1.5, 0.2, 0, 0, 0, 0.2, 3, 0.2), 0x3a3a50); legs.add(BOX, mat4(2.5, 1.5, 0.2, 0, 0, 0, 0.2, 3, 0.2), 0x3a3a50);
    legs.add(BOX, mat4(0, 1.1, 0.15, 0, 0, 0, 7.9, 0.2, 0.3), 0x3a3a50);
    g.add(panel, legs.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    g.position.set(t.x, t.h + 0.6, t.z); g.rotation.y = k % 2 ? Math.PI / 2 : 0; scene.add(g);
  });

  // ---------- indoor furniture: 1-2 pieces per small room, tucked in corners; a piece is only placed if its
  // footprint stays out of every doorway centre lane into the room (0.9 m wide, 1.6 m deep) and clear of
  // the room's loot spot, so doors stay walkable and loot stays reachable. Retries fall back to smaller
  // pieces, so even a 3.6 m room gets dressed without blocking its doors. ----------
  const FS = 1.25;
  for (const b of BLD) {
    if (!props || b.shop || !b.rooms) continue;
    const doors = [...b.n.map(x => [x, b.z0]), ...b.s.map(x => [x, b.z1]), ...b.w.map(z => [b.x0, z]), ...b.e.map(z => [b.x1, z]), ...(b.gaps || [])];
    // weighted toward low-tri pieces (books/bed are the expensive ones) - rooms doubled, keep indoor tris sane
    const keys = ['f_sofa', 'f_tround', 'f_side', 'f_kcab', 'f_plant', 'f_plant', 'f_side', 'f_kcab', 'f_tround', 'f_sofa', 'f_plant', 'f_side', 'f_kcab', 'f_books'];
    for (const r of b.rooms) {
      const lanes = [];
      for (const [dx, dz] of doors) {
        if (Math.abs(dz - r.z0) < 0.01 && dx > r.x0 && dx < r.x1) lanes.push([dx - 0.45, r.z0, dx + 0.45, r.z0 + 1.6]);
        else if (Math.abs(dz - r.z1) < 0.01 && dx > r.x0 && dx < r.x1) lanes.push([dx - 0.45, r.z1 - 1.6, dx + 0.45, r.z1]);
        else if (Math.abs(dx - r.x0) < 0.01 && dz > r.z0 && dz < r.z1) lanes.push([r.x0, dz - 0.45, r.x0 + 1.6, dz + 0.45]);
        else if (Math.abs(dx - r.x1) < 0.01 && dz > r.z0 && dz < r.z1) lanes.push([r.x1 - 1.6, dz - 0.45, r.x1, dz + 0.45]);
      }
      const want = frand() < 0.3 ? 2 : 1;
      for (let k = 0; k < want; k++) {
        for (let a = 0; a < 12; a++) {
          const key = fpick(keys), sz = propSize(key), rot = frand() < 0.5;
          const ww = (rot ? sz.z : sz.x) * FS, dd = (rot ? sz.x : sz.z) * FS;
          if (ww > (r.x1 - r.x0) - 1.0 || dd > (r.z1 - r.z0) - 1.0) continue;
          const corner = (frand() * 4) | 0, west = corner % 2 === 0, north = corner < 2;
          const x0 = west ? r.x0 + 0.28 : r.x1 - 0.28 - ww, z0 = north ? r.z0 + 0.28 : r.z1 - 0.28 - dd;
          const x1 = x0 + ww, z1 = z0 + dd;
          if (lanes.some(([lx0, lz0, lx1, lz1]) => x1 > lx0 && x0 < lx1 && z1 > lz0 && z0 < lz1)) continue;
          if (r.loot && Math.hypot(Math.max(x0 - r.loot[0], 0, r.loot[0] - x1), Math.max(z0 - r.loot[1], 0, r.loot[1] - z1)) < 0.5) continue;
          if (put(key, (x0 + x1) / 2, (z0 + z1) / 2, rot ? Math.PI / 2 : (north ? 0 : Math.PI), FS, 0.95)) break;
        }
      }
    }
  }

  // ---------- meshes ----------
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true }), neonMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const LODS = [];
  const lf = leaf.build(scene, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'neo-leaf'),
    a = big.build(scene, solidMat, 'neo-big'), b = det.build(scene, solidMat, 'neo-det', LODS), c = neon.build(scene, neonMat, 'neo-neon');
  const pm = paint.mesh(paintMat); if (pm) { pm.renderOrder = 1; scene.add(pm); }
  let towerTris = 0;
  if (TW.p.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(TW.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(TW.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(TW.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(TW.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTex() })); m.name = 'neo-towers'; scene.add(m);
    towerTris = TW.p.length / 9;
  }
  const ins = IN.build(scene);
  const decoStats = { bigTris: a.tris, detTris: b.tris, neonTris: c.tris, towerTris,
    calls: lf.calls + a.calls + b.calls + c.calls + ins.calls + 12, indoorTris: ins.tris,
    buildings: TOWERS.length, shops: SHOPS.length, doors: G_DOORS.length, rooms: G_ROOMS.length,
    partitions, furniture, lootSpots: LOOT_SPOTS.length, towerRooms, cellMin: +cellMin.toFixed(2), cellMax: +cellMax.toFixed(2),
    palms: PALMS.length, lamps: lampPts.length, solids: solids.length };

  // traffic-light cycle + surf, city updateCity() timing (t = match seconds)
  function update(t) {
    const lt = t % 22, ph = lt < 9 ? 'nsG' : lt < 11 ? 'nsY' : lt < 20 ? 'ewG' : 'ewY';
    const ns = ph === 'nsG' ? 'g' : ph === 'nsY' ? 'y' : 'r', ew = ph === 'ewG' ? 'g' : ph === 'ewY' ? 'y' : 'r';
    const blink = Math.floor(t * 4) % 2;
    bulbMats.nsR.color.setHex(ns === 'r' ? 0xff3030 : 0x401010); bulbMats.ewR.color.setHex(ew === 'r' ? 0xff3030 : 0x401010);
    bulbMats.nsG.color.setHex(ns === 'g' ? 0x3dff6a : ns === 'y' && blink ? 0xffd040 : 0x0f3a1a);
    bulbMats.ewG.color.setHex(ew === 'g' ? 0x3dff6a : ew === 'y' && blink ? 0xffd040 : 0x0f3a1a);
    foam2.position.x = SEA_X + 4 + Math.sin(t * 0.8) * 3.5;
    foam2.material.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.8 + 1.2));
  }

  const nav = navCore(solids, G_DOORS, G_ROOMS, NEONBAY);
  decoStats.nodes = nav.nodes.length; decoStats.insideNodes = nav.nodes.filter(n => n.inside && n.n.length).length;
  return { solids, ...nav, spawns: { blue: [], red: [] }, minimapRects, update, walkY: 0, bounds: NEONBAY,
    center: new THREE.Vector2(CENTER.x, CENTER.z), kind: 'island', variant: 'neon', mmBase: 'rgba(191,227,160,.9)',
    decoStats, roads: ROADS, vehicleSpots: VSPOTS, shops: SHOPS, lootSpots: LOOT_SPOTS, lod: (cam) => { IN.lod(cam); lodUpdate(LODS, cam); } };
}
// a palm frond: a long flat leaf drooping outward from its base (local +x = outward), 1 unit long
const FROND = (() => { const p = [], n = 3; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, w = (t) => 0.35 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.08)), y = (t) => -0.9 * t * t;
  const a = [t0 - 0.5, y(t0), -w(t0)], b = [t1 - 0.5, y(t1), -w(t1)], c = [t1 - 0.5, y(t1), w(t1)], d = [t0 - 0.5, y(t0), w(t0)], mid0 = [t0 - 0.5, y(t0) + 0.06, 0], mid1 = [t1 - 0.5, y(t1) + 0.06, 0];
  p.push(...a, ...mid0, ...mid1, ...a, ...mid1, ...b, ...mid0, ...d, ...c, ...mid0, ...c, ...mid1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); const Nn = g.attributes.normal; for (let i = 0; i < Nn.count; i++) Nn.setXYZ(i, 0, 1, 0); return g; })();
