// 寒霜原: Vikendi-style snow BR map (original layout/names). Snowfields, frozen lake, castle,
// pine forest, small towns; every building enterable, subdivided into small rooms, loot per room.
// Same interface as buildNeonBay(): kind 'island', variant 'snow'.
import * as THREE from 'three';
import { navCore, lodUpdate } from './island.js?v=20261216b';
import { Bucket, Grid, mat4, BOX, CYL8, CYL10, CONE7, PLANE, ICO } from './islanddeco.js';

export const SNOW = { minX: -160, maxX: 160, minZ: -160, maxZ: 160 };
let seed = 42;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = a => a[(rnd() * a.length) | 0];

export function buildSnow(scene, quality) {
  seed = 42;
  const solids = [], minimapRects = [], G_DOORS = [], G_ROOMS = [], LOOT = [], BLD = [];
  const DD = { low: 55, mid: 85, high: 130 }[quality] || 85;
  const big = new Grid(175, 4, 0, 0, 0), det = new Grid(175, 6, 0, 0, DD), paint = new Bucket();
  const B = (x, z) => big.at(x, z), D = (x, z) => det.at(x, z);
  const solid = (x0, y0, z0, x1, y1, z1, col, mm) => {
    solids.push(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)));
    if (mm) minimapRects.push({ x0, z0, x1, z1, c: mm });
    if (col != null) B((x0 + x1) / 2, (z0 + z1) / 2).add(BOX, mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0), col);
  };
  const box = (bk, x, y, z, sx, sy, sz, col, ry = 0, rz = 0, rx = 0) => bk.add(BOX, mat4(x, y, z, rx, ry, rz, sx, sy, sz), col);
  const vb = (x, y, z, sx, sy, sz, col, ry) => box(B(x, z), x, y, z, sx, sy, sz, col, ry);
  const vd = (x, y, z, sx, sy, sz, col) => box(D(x, z), x, y, z, sx, sy, sz, col);
  const flat = (x, y, z, sx, sz, col) => paint.add(PLANE, mat4(x, y, z, 0, 0, 0, sx, 1, sz), col);
  const blocked = (x, z, r) => solids.some(b => b.max.y > 0.05 && b.min.y < 2 && x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z);

  // ground: snow, frozen lake (east-centre), roads
  flat(0, 0, 0, 340, 340, 0xeef4fb);
  minimapRects.push({ x0: -160, z0: -160, x1: 160, z1: 160, c: '#e8f0fa' });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(52, 36), new THREE.MeshLambertMaterial({ color: 0xbfe4f7 }));
  lake.rotation.x = -Math.PI / 2; lake.scale.set(1.25, 0.8, 1); lake.position.set(62, 0.04, 18); scene.add(lake);
  minimapRects.push({ x0: 8, z0: -22, x1: 122, z1: 58, c: '#bfe4f7' });
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, r = rnd() * 42; vd(62 + Math.cos(a) * r * 1.2, 0.07, 18 + Math.sin(a) * r * 0.75, 3 + rnd() * 7, 0.03, 0.14, 0xffffff); } // ice cracks
  const ROADS = [[-160, -6, 160, 6], [-8, -160, 4, 160], [-160, 96, 60, 106], [-110, -160, -100, 40]];
  for (const [x0, z0, x1, z1] of ROADS) { flat((x0 + x1) / 2, 0.03, (z0 + z1) / 2, x1 - x0, z1 - z0, 0x9aa7b8); minimapRects.push({ x0, z0, x1, z1, c: '#9aa7b8' }); }
  // border mountains
  for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2, x = Math.cos(a) * 178, z = Math.sin(a) * 178, h = 26 + rnd() * 30;
    B(x, z).add(CONE7, mat4(x, h / 2 - 2, z, 0, rnd() * 3, 0, 26 + rnd() * 16, h, 26 + rnd() * 16), i % 3 ? 0xdfeaf6 : 0xc9d9ea); }
  solid(-162, 0, -162, 162, 1.2, -158, null); solid(-162, 0, 158, 162, 1.2, 162, null);
  solid(-162, 0, -160, -158, 1.2, 160, null); solid(158, 0, -160, 162, 1.2, 160, null);

  // enterable house: walls + 2 doors, small-room partitions, pitched snowy roof, loot/room
  let rooms = 0, houses = 0;
  function house(cx, cz, w, d, col, roofCol, tall = 3.8) {
    houses++;
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, t = 0.35, door = 2.0, H = tall;
    const nx = Math.max(1, Math.min(5, Math.round(w / 4.4))), nz = Math.max(1, Math.min(5, Math.round(d / 4.4)));
    const colC = Array.from({ length: nx }, (_, i) => x0 + w * (i + 0.5) / nx);
    const rowC = Array.from({ length: nz }, (_, j) => z0 + d * (j + 0.5) / nz);
    const wallX = (z, gaps) => { let x = x0; for (const g of gaps) { if (g - door / 2 > x) solid(x, 0, z - t / 2, g - door / 2, H, z + t / 2, col); solid(g - door / 2, 2.4, z - t / 2, g + door / 2, H, z + t / 2, col); x = g + door / 2; } if (x < x1) solid(x, 0, z - t / 2, x1, H, z + t / 2, col); };
    const wallZ = (x, gaps) => { let z = z0; for (const g of gaps) { if (g - door / 2 > z) solid(x - t / 2, 0, z, x + t / 2, H, g - door / 2, col); solid(x - t / 2, 2.4, g - door / 2, x + t / 2, H, g + door / 2, col); z = g + door / 2; } if (z < z1) solid(x - t / 2, 0, z, x + t / 2, H, z1, col); };
    wallX(z0, [colC[nx >> 1]]); wallX(z1, []); wallZ(x0, []); wallZ(x1, [rowC[nz >> 1]]);
    G_DOORS.push(new THREE.Vector3(colC[nx >> 1], 0, z0), new THREE.Vector3(x1, 0, rowC[nz >> 1]));
    flat(cx, 0.06, cz, w - 0.3, d - 0.3, 0xcbb59a);
    // partitions with doorway gaps: EVERY room pair gets a wide (2.1 m) doorway,
    // centred on the room so the exterior-door lane runs straight through the house.
    // (Alternating gaps made interiors read as solid walls with no visible way through.)
    // Brown door-frame trim (visual only, outside the opening) makes each doorway readable.
    const pc = 0xf3ead9, gap = 2.1, frame = 0x8a5a3a;
    for (let i = 1; i < nx; i++) { const x = x0 + w * i / nx; let z = z0;
      for (const g of rowC) {
        if (g - gap / 2 > z) solid(x - 0.13, 0, z, x + 0.13, H, g - gap / 2, pc); solid(x - 0.13, 2.3, g - gap / 2, x + 0.13, H, g + gap / 2, pc); z = g + gap / 2;
        vb(x, 1.15, g - gap / 2 - 0.09, 0.36, 2.3, 0.18, frame); vb(x, 1.15, g + gap / 2 + 0.09, 0.36, 2.3, 0.18, frame);
        vb(x, 2.39, g, 0.36, 0.18, gap + 0.36, frame); }
      if (z < z1) solid(x - 0.13, 0, z, x + 0.13, H, z1, pc); }
    for (let j = 1; j < nz; j++) { const z = z0 + d * j / nz; let x = x0;
      for (const g of colC) {
        if (g - gap / 2 > x) solid(x, 0, z - 0.13, g - gap / 2, H, z + 0.13, pc); solid(g - gap / 2, 2.3, z - 0.13, g + gap / 2, H, z + 0.13, pc); x = g + gap / 2;
        vb(g - gap / 2 - 0.09, 1.15, z, 0.18, 2.3, 0.36, frame); vb(g + gap / 2 + 0.09, 1.15, z, 0.18, 2.3, 0.36, frame);
        vb(g, 2.39, z, gap + 0.36, 0.18, 0.36, frame); }
      if (x < x1) solid(x, 0, z - 0.13, x1, H, z + 0.13, pc); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      rooms++; G_ROOMS.push(new THREE.Vector3(colC[i], 0, rowC[j]));
      LOOT.push(new THREE.Vector3(colC[i] + (w / nx) * 0.22, 0, rowC[j] + (d / nz) * 0.22));
      // corner furniture: crate + table (solid, clear of door lanes centre)
      const fx = x0 + w * i / nx + 0.75, fz = z0 + d * j / nz + 0.75;
      solid(fx - 0.45, 0, fz - 0.45, fx + 0.45, 0.9, fz + 0.45, 0x9a7a52);
    }
    solid(x0, H, z0, x1, H + 0.25, z1, col); // ceiling slab (drawn, parachute-safe, seals eaves)
    // pitched roof: ridge along x at cz, eaves overhang z0/z1. North slab tilts down
    // toward -z (rx<0), south slab down toward +z (rx>0); signs were inverted before,
    // making a butterfly/valley roof with the ridge sunk below the eaves.
    const rh = Math.min(3.2, d * 0.34), half = d / 2 + 0.8, sl = Math.hypot(half, rh), ang = Math.atan2(rh, half);
    box(B(cx, cz), cx, H + rh / 2 + 0.12, cz - half / 2, w + 1.4, 0.24, sl, roofCol, 0, 0, -ang);
    box(B(cx, cz), cx, H + rh / 2 + 0.12, cz + half / 2, w + 1.4, 0.24, sl, roofCol, 0, 0, ang);
    // snow layer hugging each slope (slightly above roof slab)
    box(B(cx, cz), cx, H + rh / 2 + 0.3, cz - half / 2, w + 1.4, 0.12, sl * 0.78, 0xffffff, 0, 0, -ang);
    box(B(cx, cz), cx, H + rh / 2 + 0.3, cz + half / 2, w + 1.4, 0.12, sl * 0.78, 0xffffff, 0, 0, ang);
    // gable ends: stepped wall fill from H up to the ridge at both x ends (no see-through gap)
    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps, gw = d * (1 - f) + 0.2, gy = H + rh * f;
      vb(x0 + t / 2, gy, cz, t, rh / steps + 0.05, gw, col);
      vb(x1 - t / 2, gy, cz, t, rh / steps + 0.05, gw, col);
    }
    vb(cx, H + rh + 0.24, cz, w + 1.4, 0.2, 0.9, 0xffffff); // ridge snow cap
    vd(cx + w * 0.28, H + rh * 0.75, cz, 0.7, 1.6, 0.7, 0x8a5a4a);
    // windows warm light
    for (let p = x0 + 2.6; p < x1 - 1.6; p += 6.4) { if (Math.abs(p - colC[nx >> 1]) < 2) continue; vd(p, 1.8, z0, 0.95, 0.95, t + 0.1, 0xffd98a); vd(p + 3.2 < x1 - 1.6 ? p + 3.2 : p, 1.8, z1, 0.95, 0.95, t + 0.1, 0xffd98a); } // sparse windows, not a row of planks
    minimapRects.push({ x0, z0, x1, z1, c: '#b08968' });
    BLD.push({ x0, x1, z0, z1 });
  }
  const WALLS = [0xe8dcc8, 0xd9c3a5, 0xc9d6e2, 0xe2c9c9, 0xd6e2c9, 0xf0e6d2];
  const ROOFS = [0x7a4a3a, 0x5a6a7a, 0x8a3a3a, 0x4a5a4a];
  function town(cx, cz, n, spread) {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + rnd() * 0.7, r = (0.35 + rnd() * 0.65) * spread;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const hw = 14 + rnd() * 8, hd = 11 + rnd() * 7;
      if (blocked(x, z, 15) || Math.abs(x) > 148 || Math.abs(z) > 148) continue;
      if (ROADS.some(([rx0, rz0, rx1, rz1]) => x + hw / 2 + 2 > rx0 && x - hw / 2 - 2 < rx1 && z + hd / 2 + 2 > rz0 && z - hd / 2 - 2 < rz1)) continue;
      if (Math.hypot((x - 62) / 1.25, z - 18) < 58) continue; // not on the frozen lake
      house(x, z, hw, hd, pick(WALLS), pick(ROOFS), rnd() < 0.25 ? 7.2 : 3.8);
    }
  }
  town(-95, 95, 24, 54);      // 雪松镇 SW
  town(118, -78, 20, 48);     // 冰湖镇 NE
  town(-30, -108, 18, 46);    // 矿场镇 N
  town(38, 118, 16, 44);       // 农场 S
  town(-118, -28, 14, 42);     // 车站 W
  // castle NW: keep + 4 towers (enterable keep)
  house(-133, -108, 34, 26, 0xb8bcc4, 0x4a5a72, 8.5); // west of the road, not on it
  for (const [tx, tz] of [[-150, -124], [-116, -124], [-150, -92], [-116, -92]]) {
    B(tx, tz).add(CYL10, mat4(tx, 6, tz, 0, 0, 0, 4.2, 12, 4.2), 0xaab0ba);
    B(tx, tz).add(CONE7, mat4(tx, 14.5, tz, 0, 0, 0, 5.2, 5, 5.2), 0x3a4a66);
    solid(tx - 4, 0, tz - 4, tx + 4, 12, tz + 4, null);
    LOOT.push(new THREE.Vector3(tx + 6, 0, tz)); G_ROOMS.push(new THREE.Vector3(tx + 6, 0, tz));
  }
  // scattered cabins
  for (let i = 0; i < 22; i++) { const x = (rnd() - 0.5) * 290, z = (rnd() - 0.5) * 290;
    if (blocked(x, z, 13) || Math.hypot((x - 62) / 1.25, z - 18) < 56) continue;
    if (ROADS.some(([rx0, rz0, rx1, rz1]) => x + 9 > rx0 && x - 9 < rx1 && z + 8 > rz0 && z - 8 < rz1)) continue;
    house(x, z, 12 + rnd() * 6, 10 + rnd() * 5, pick(WALLS), pick(ROOFS)); }

  // pine forest + rocks + snowmen (never inside a house: room centres are far enough
  // from partition solids that blocked() alone let a boulder spawn sealing a room)
  const inHouse = (x, z, m = 1.2) => BLD.some(b => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);
  let pines = 0;
  for (let i = 0; i < 520; i++) {
    const x = (rnd() - 0.5) * 312, z = (rnd() - 0.5) * 312;
    if (blocked(x, z, 2.2) || inHouse(x, z) || Math.hypot((x - 62) / 1.25, z - 18) < 54) continue;
    if (ROADS.some(([x0, z0, x1, z1]) => x > x0 - 2 && x < x1 + 2 && z > z0 - 2 && z < z1 + 2)) continue;
    pines++; const s = 0.8 + rnd() * 0.7, bk = B(x, z);
    bk.add(CYL8, mat4(x, 1.1 * s, z, 0, 0, 0, 0.22 * s, 2.2 * s, 0.22 * s), 0x6a4a32);
    bk.add(CONE7, mat4(x, 3.4 * s, z, 0, rnd() * 3, 0, 2.1 * s, 4.6 * s, 2.1 * s), 0x2e5a44);
    bk.add(CONE7, mat4(x, 5.6 * s, z, 0, rnd() * 3, 0, 1.4 * s, 3.4 * s, 1.4 * s), 0x35684e);
    bk.add(CONE7, mat4(x, 7.0 * s, z, 0, 0, 0, 0.8 * s, 1.6 * s, 0.8 * s), 0xeef6ff); // snow tip
    solid(x - 0.35, 0, z - 0.35, x + 0.35, 3, z + 0.35, null);
    if (i % 9 === 0) minimapRects.push({ x0: x - 1.4, z0: z - 1.4, x1: x + 1.4, z1: z + 1.4, c: '#7fae94' });
  }
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 300, z = (rnd() - 0.5) * 300;
    const s = 0.7 + rnd() * 1.8;
    if (blocked(x, z, 1.6) || inHouse(x, z, s + 1) || ROADS.some(([x0, z0, x1, z1]) => x > x0 - s - 2 && x < x1 + s + 2 && z > z0 - s - 2 && z < z1 + s + 2)) continue; // rocks never on roads or in houses
    D(x, z).add(ICO, mat4(x, s * 0.45, z, rnd(), rnd() * 3, 0, s, s * 0.8, s), 0xb9c6d4);
    solid(x - s * 0.7, 0, z - s * 0.7, x + s * 0.7, s, z + s * 0.7, null); }
  for (const [x, z] of [[-60, 30], [20, -60], [100, 80], [-130, 60]]) { if (inHouse(x, z, 2)) continue;
    const bk = D(x, z);
    bk.add(CYL10, mat4(x, 0.8, z, 0, 0, 0, 0.85, 1.6, 0.85), 0xffffff);
    bk.add(CYL10, mat4(x, 2.0, z, 0, 0, 0, 0.55, 1.1, 0.55), 0xffffff);
    vd(x, 2.05, z - 0.62, 0.14, 0.14, 0.5, 0xff7a2f); solid(x - 0.8, 0, z - 0.8, x + 0.8, 2.4, z + 0.8, null);
    LOOT.push(new THREE.Vector3(x + 2.4, 0, z)); }
  // outdoor loot along roads / lake shore
  for (let i = 0; i < 40; i++) { const x = (rnd() - 0.5) * 280, z = (rnd() - 0.5) * 280;
    if (!blocked(x, z, 1) && !inHouse(x, z, 0)) LOOT.push(new THREE.Vector3(x, 0, z)); }

  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const LODS = [];
  const a = big.build(scene, solidMat, 'snow-big'), b = det.build(scene, solidMat, 'snow-det', LODS);
  const pm = paint.mesh(paintMat); if (pm) { pm.renderOrder = 1; scene.add(pm); }
  const nav = navCore(solids, G_DOORS, G_ROOMS, SNOW);
  const VSPOTS = [['jeep', -60, 9, Math.PI / 2], ['pickup', 30, -9, -Math.PI / 2], ['moto', 110, 9, Math.PI / 2],
    ['coupe', -12, -70, 0], ['jeep', 8, 70, Math.PI], ['pickup', -95, 62, 0], ['moto', 118, -45, Math.PI]];
  return { solids, ...nav, spawns: { blue: [], red: [] }, minimapRects, update: () => {}, walkY: 0,
    bounds: SNOW, center: new THREE.Vector2(0, 0), kind: 'island', variant: 'snow', mmBase: 'rgba(232,240,250,.95)',
    decoStats: { buildings: houses, rooms, pines, lootSpots: LOOT.length, solids: solids.length, bigTris: a.tris, detTris: b.tris },
    roads: ROADS, vehicleSpots: VSPOTS, shops: [], lootSpots: LOOT, lod: cam => lodUpdate(LODS, cam) };
}
