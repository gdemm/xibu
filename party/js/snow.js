// 寒霜原: Vikendi-style snow BR map (original layout/names). Snowfields, frozen lake, castle,
// pine forest, small towns; every building enterable, PUBG-style floor plans (living/kitchen/bedrooms/bathroom, stairs to 2F), loot per room.
// Same interface as buildNeonBay(): kind 'island', variant 'snow'.
import * as THREE from 'three';
import { navCore, lodUpdate } from './island.js?v=20261217a';
import { Bucket, Grid, mat4, BOX, CYL8, CYL10, CONE7, PLANE, ICO } from './islanddeco.js?v=20261217a';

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

  // PUBG-mobile-style house: ground floor = living room (west, full depth) + kitchen (NE)
  // + bedroom (SE); upstairs = landing + master bedroom (SW, balcony) + 2nd bedroom (SE)
  // + bathroom (NE). Normal 1.0-1.1 m doorways (not wide gaps), staircase along the west
  // wall of the living room rising south->north to the landing. 1-storey variant keeps
  // the same ground-floor plan without stairs. Furniture marks each room's function.
  let rooms = 0, houses = 0; const HOUSES = [];
  function house(cx, cz, w, d, col, roofCol, floors = 2, floorH = 3.15) {
    houses++;
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, t = 0.35;
    const H = floors * floorH + 0.25, FY = floorH + 0.12; // FY = upstairs floor surface
    const px = x0 + w * 0.56, pz = z0 + d * 0.48, mz = z0 + d * 0.40; // partition lines
    const frontX = x0 + w * 0.30, sideZ = z0 + d * 0.74;
    const sx0 = x0 + 0.2, sx1 = x0 + 1.65; // stair strip along west wall
    const pc = 0xf3ead9, frame = 0x8a5a3a, leafC = 0xa9744f;
    // wall along x at fixed z, from xa..xb, yBase..yTop, with door/window gaps {c,w,y0,y1}
    const wallX = (xa, xb, z, yBase, yTop, gaps, c, th) => {
      let x = xa;
      for (const g of gaps.slice().sort((a, b) => a.c - b.c)) {
        if (g.c - g.w / 2 > x) solid(x, yBase, z - th / 2, g.c - g.w / 2, yTop, z + th / 2, c);
        if (g.y0 > yBase) solid(g.c - g.w / 2, yBase, z - th / 2, g.c + g.w / 2, g.y0, z + th / 2, c);
        if (g.y1 < yTop) solid(g.c - g.w / 2, g.y1, z - th / 2, g.c + g.w / 2, yTop, z + th / 2, c);
        x = g.c + g.w / 2;
      }
      if (x < xb) solid(x, yBase, z - th / 2, xb, yTop, z + th / 2, c);
    };
    const wallZ = (za, zb, x, yBase, yTop, gaps, c, th) => {
      let z = za;
      for (const g of gaps.slice().sort((a, b) => a.c - b.c)) {
        if (g.c - g.w / 2 > z) solid(x - th / 2, yBase, z, x + th / 2, yTop, g.c - g.w / 2, c);
        if (g.y0 > yBase) solid(x - th / 2, yBase, g.c - g.w / 2, x + th / 2, g.y0, g.c + g.w / 2, c);
        if (g.y1 < yTop) solid(x - th / 2, g.y1, g.c - g.w / 2, x + th / 2, yTop, g.c + g.w / 2, c);
        z = g.c + g.w / 2;
      }
      if (z < zb) solid(x - th / 2, yBase, z, x + th / 2, yTop, zb, c);
    };
    const door = (c, yBase = 0, wdt = 1.0) => ({ c, w: wdt, y0: yBase, y1: yBase + 2.15 });
    // door frame trim + open leaf flat against the wall (visual only, opening stays clear)
    const frameX = (x, z, yBase) => { vb(x - 0.56, yBase + 1.07, z, 0.12, 2.15, 0.44, frame); vb(x + 0.56, yBase + 1.07, z, 0.12, 2.15, 0.44, frame); vb(x, yBase + 2.2, z, 1.24, 0.12, 0.44, frame); };
    const frameZ = (z, x, yBase) => { vb(x, yBase + 1.07, z - 0.56, 0.44, 2.15, 0.12, frame); vb(x, yBase + 1.07, z + 0.56, 0.44, 2.15, 0.12, frame); vb(x, yBase + 2.2, z, 0.44, 0.12, 1.24, frame); };
    // ---- exterior walls: front door N into living, side door E into bedroom, balcony door S upstairs
    wallX(x0, x1, z0, 0, H, [door(frontX, 0, 1.1)], col, t);
    wallX(x0, x1, z1, 0, H, floors > 1 ? [door(frontX, FY, 1.0)] : [], col, t);
    wallZ(z0, z1, x0, 0, H, [], col, t);
    wallZ(z0, z1, x1, 0, H, [door(sideZ, 0, 1.1)], col, t);
    frameX(frontX, z0, 0); frameZ(sideZ, x1, 0);
    vb(frontX - 1.05, 1.05, z0 + 0.32, 1.0, 2.1, 0.07, leafC); // open front leaf
    vb(x1 - 0.32, 1.05, sideZ - 1.05, 0.07, 2.1, 1.0, leafC); // open side leaf
    if (floors > 1) { frameX(frontX, z1, FY); vb(frontX + 1.0, FY + 1.05, z1 - 0.32, 0.95, 2.1, 0.07, leafC); }
    G_DOORS.push(new THREE.Vector3(frontX, 0, z0), new THREE.Vector3(x1, 0, sideZ));
    // porch step + awning at the front door
    solid(frontX - 1.1, 0, z0 - 1.15, frontX + 1.1, 0.18, z0 - 0.1, 0xb9c6d4);
    box(B(cx, cz), frontX, 2.55, z0 - 0.55, 2.6, 0.12, 1.3, roofCol, 0, 0, -0.32);
    flat(cx, 0.05, cz, w + 0.7, d + 0.7, 0xd7e2ee); // foundation apron in the snow
    // ---- ground-floor partitions (living | kitchen/bedroom), normal doors
    const gTop = floors > 1 ? floorH : H;
    wallZ(z0, z1, px, 0, gTop, [door(z0 + d * 0.24), door(z0 + d * 0.74)], pc, 0.22);
    wallX(px, x1, pz, 0, gTop, [door(x0 + w * 0.78)], pc, 0.22);
    frameZ(z0 + d * 0.24, px, 0); frameZ(z0 + d * 0.74, px, 0); frameX(x0 + w * 0.78, pz, 0);
    vb(px - 0.3, 1.05, z0 + d * 0.24 - 1.0, 0.07, 2.1, 0.95, leafC);
    vb(px - 0.3, 1.05, z0 + d * 0.74 + 1.0, 0.07, 2.1, 0.95, leafC);
    G_DOORS.push(new THREE.Vector3(px, 0, z0 + d * 0.24), new THREE.Vector3(px, 0, z0 + d * 0.74), new THREE.Vector3(x0 + w * 0.78, 0, pz));
    // room floors (colour-coded by function)
    flat((x0 + px) / 2, 0.065, cz, px - x0 - 0.3, d - 0.3, 0xc9a87c);                    // living wood
    flat((px + x1) / 2, 0.065, (z0 + pz) / 2, x1 - px - 0.3, pz - z0 - 0.3, 0xd8dee2);   // kitchen tile
    flat((px + x1) / 2, 0.065, (pz + z1) / 2, x1 - px - 0.3, z1 - pz - 0.3, 0xb7c3cf);   // bedroom carpet
    // ---- furniture helpers (solid, against walls, clear of door lanes)
    const F = (xa, ya, za, xb, yb, zb, c) => solid(xa, ya, za, xb, yb, zb, c);
    const bedZ = (bx, bz, y, blanket) => { // bed head at bz, extends +z 2.2, width 1.6
      F(bx, y, bz, bx + 1.6, y + 0.45, bz + 2.2, 0x8a6a4a);
      F(bx + 0.06, y + 0.45, bz + 0.06, bx + 1.54, y + 0.62, bz + 2.14, 0xf2ede2);
      F(bx + 0.06, y + 0.62, bz + 0.75, bx + 1.54, y + 0.74, bz + 2.14, blanket);
      vb(bx + 0.45, y + 0.7, bz + 0.35, 0.62, 0.16, 0.42, 0xffffff); vb(bx + 1.15, y + 0.7, bz + 0.35, 0.62, 0.16, 0.42, 0xffffff);
      vb(bx + 0.8, y + 0.75, bz - 0.05, 1.7, 1.1, 0.12, 0x74563c);
    };
    const wardrobe = (bx, bz, y, alongX) => { if (alongX) { F(bx, y, bz, bx + 1.8, y + 2.1, bz + 0.6, 0x9a7a56); vb(bx + 0.9, y + 1.05, bz + 0.62, 0.06, 1.9, 0.04, 0x74563c); } else { F(bx, y, bz, bx + 0.6, y + 2.1, bz + 1.8, 0x9a7a56); vb(bx + 0.62, y + 1.05, bz + 0.9, 0.04, 1.9, 0.06, 0x74563c); } };
    const desk = (bx, bz, y) => { F(bx, y + 0.72, bz, bx + 1.4, y + 0.8, bz + 0.65, 0xa8845e); F(bx, y, bz, bx + 0.08, y + 0.72, bz + 0.65, 0x8a6a4a); F(bx + 1.32, y, bz, bx + 1.4, y + 0.72, bz + 0.65, 0x8a6a4a); vb(bx + 0.7, y + 1.05, bz + 0.18, 0.62, 0.42, 0.05, 0x2b3440); };
    const crate = (bx, bz, y) => F(bx, y, bz, bx + 0.85, y + 0.85, bz + 0.85, 0x9a7a52);
    // living room: sofa facing the TV on the partition, coffee table, rug
    const sofaZ = z0 + d * 0.58;
    F(x0 + 2.65, 0, sofaZ - 1.15, x0 + 3.6, 0.55, sofaZ + 1.15, 0x5a7a8c);
    F(x0 + 2.65, 0.55, sofaZ - 1.15, x0 + 3.0, 1.05, sofaZ + 1.15, 0x4d6a7a);
    F(x0 + 2.65, 0.55, sofaZ - 1.15, x0 + 3.6, 0.85, sofaZ - 0.88, 0x4d6a7a);
    F(x0 + 2.65, 0.55, sofaZ + 0.88, x0 + 3.6, 0.85, sofaZ + 1.15, 0x4d6a7a);
    F(x0 + 4.1, 0, sofaZ - 0.75, x0 + 4.9, 0.42, sofaZ + 0.75, 0x8a6a4a); // coffee table
    F(px - 0.55, 0, sofaZ - 1.0, px - 0.15, 0.5, sofaZ + 1.0, 0x74563c);   // TV stand
    vb(px - 0.32, 1.15, sofaZ, 0.09, 1.05, 1.8, 0x222a33);                  // TV
    flat(x0 + 3.8, 0.075, sofaZ, 2.6, 3.1, 0xa85a52);                       // rug
    crate(x0 + 0.45, z0 + 0.45, 0);
    // kitchen: counters along N+E walls, fridge, dining table
    F(px + 0.25, 0, z0 + 0.25, x1 - 0.25, 0.92, z0 + 0.95, 0xe4e8ea);
    F(x1 - 0.95, 0, z0 + 0.95, x1 - 0.25, 0.92, pz - 0.7, 0xe4e8ea);
    vb(px + 0.9, 0.95, z0 + 0.6, 0.85, 0.06, 0.6, 0x3a424c);                 // stove top
    F(px + 0.25, 0, pz - 1.15, px + 1.05, 1.95, pz - 0.3, 0xc8d2da);        // fridge
    F(x0 + w * 0.70, 0.72, z0 + d * 0.28, x0 + w * 0.70 + 1.5, 0.8, z0 + d * 0.28 + 0.95, 0xa8845e); // dining table
    F(x0 + w * 0.70 + 0.05, 0, z0 + d * 0.28 + 0.05, x0 + w * 0.70 + 0.13, 0.72, z0 + d * 0.28 + 0.9, 0x8a6a4a);
    F(x0 + w * 0.70 + 1.37, 0, z0 + d * 0.28 + 0.05, x0 + w * 0.70 + 1.45, 0.72, z0 + d * 0.28 + 0.9, 0x8a6a4a);
    // ground bedroom: bed against S wall, wardrobe, nightstand
    bedZ(x1 - 2.05, z1 - 2.55, 0, 0x6a8caf);
    wardrobe(px + 0.25, pz + 0.3, 0, false);
    F(x1 - 2.75, 0, z1 - 2.5, x1 - 2.2, 0.55, z1 - 1.95, 0x8a6a4a);
    const room = (gx, gz, y, spots, nav) => {
      rooms++;
      if (nav) G_ROOMS.push(new THREE.Vector3(gx, 0, gz));
      for (const [lx, lz] of spots) LOOT.push(new THREE.Vector3(lx, y, lz));
    };
    room((sx1 + px) / 2, cz, 0, [[x0 + w * 0.36, z0 + d * 0.30], [x0 + w * 0.36, z0 + d * 0.82]], true);       // living
    room((px + x1) / 2, (z0 + pz) / 2, 0, [[x0 + w * 0.68, z0 + d * 0.30], [x0 + w * 0.84, z0 + d * 0.40]], true); // kitchen
    room((px + x1) / 2, (pz + z1) / 2, 0, [[x0 + w * 0.68, z0 + d * 0.66], [x0 + w * 0.66, z0 + d * 0.88]], true); // bedroom
    if (floors > 1) {
      // ---- staircase along west wall, bottom S -> top N, solid steps (step-up physics)
      const zTop = z0 + 1.6, zBot = Math.min(z1 - 1.2, zTop + 9.5), N = 11;
      const tread = (zBot - zTop) / N, rise = FY / N;
      for (let i = 0; i < N; i++) {
        const za = zBot - (i + 1) * tread, zb = zBot - i * tread;
        F(sx0, 0, za, sx1, (i + 1) * rise, zb, i % 2 ? 0xb08c62 : 0xa37f57);
      }
      // sloped handrail on the open side
      const railLen = Math.hypot(zBot - zTop, FY), railAng = Math.atan2(FY, zBot - zTop);
      box(B(cx, cz), sx1 + 0.05, FY / 2 + 0.95, (zTop + zBot) / 2, 0.09, 0.09, railLen, frame, 0, 0, railAng);
      // ---- upstairs floor slab with stairwell opening over the stair strip
      F(sx1, FY - 0.24, z0, x1, FY, z1, 0xe6d9c2);
      F(x0, FY - 0.24, z0, sx1, FY, zTop, 0xe6d9c2);          // landing head
      if (zBot < z1) F(x0, FY - 0.24, zBot, sx1, FY, z1, 0xe6d9c2); // master SW corner
      // stairwell railing (gap at the north landing exit)
      F(sx1, FY, zTop + 1.5, sx1 + 0.14, FY + 0.85, zBot, 0x9a7a56);
      vb(sx1 + 0.07, FY + 0.9, (zTop + 1.5 + zBot) / 2, 0.2, 0.09, zBot - zTop - 1.5, frame);
      if (zBot < z1) F(x0, FY, zBot - 0.14, sx1, FY + 0.85, zBot, 0x9a7a56);
      // ---- upstairs partitions: landing/master | bathroom/bedroom2
      wallZ(z0, z1, px, FY, H, [door(z0 + d * 0.24, FY), door(z0 + d * 0.74, FY)], pc, 0.22);
      wallX(px, x1, pz, FY, H, [door(x0 + w * 0.78, FY)], pc, 0.22);
      wallX(sx1, px, mz, FY, H, [door(x0 + w * 0.36, FY)], pc, 0.22);
      frameZ(z0 + d * 0.24, px, FY); frameZ(z0 + d * 0.74, px, FY);
      frameX(x0 + w * 0.78, pz, FY); frameX(x0 + w * 0.36, mz, FY);
      vb(px - 0.3, FY + 1.05, z0 + d * 0.24 - 1.0, 0.07, 2.1, 0.95, leafC);
      vb(x0 + w * 0.36 - 1.0, FY + 1.05, mz + 0.3, 0.95, 2.1, 0.07, leafC);
      // upstairs room floors
      flat((sx1 + px) / 2, FY + 0.02, (z0 + mz) / 2, px - sx1 - 0.3, mz - z0 - 0.3, 0xc9a87c);              // landing
      flat((sx1 + px) / 2, FY + 0.02, (mz + z1) / 2, px - sx1 - 0.3, z1 - mz - 0.3, 0xc4b2a0);              // master
      flat((px + x1) / 2, FY + 0.02, (z0 + pz) / 2, x1 - px - 0.3, pz - z0 - 0.3, 0xcfe0e8);                // bathroom tile
      flat((px + x1) / 2, FY + 0.02, (pz + z1) / 2, x1 - px - 0.3, z1 - pz - 0.3, 0xb7c3cf);                // bedroom2
      // bathroom: tub along N wall, toilet + sink on E wall
      F(px + 0.3, FY, z0 + 0.3, px + 2.3, FY + 0.62, z0 + 1.25, 0xf4f8fa);
      F(px + 0.45, FY + 0.5, z0 + 0.45, px + 2.15, FY + 0.66, z0 + 1.1, 0x9fd4ee);
      F(x1 - 0.85, FY, z0 + 1.7, x1 - 0.25, FY + 0.45, z0 + 2.35, 0xf4f8fa);
      vb(x1 - 0.55, FY + 0.75, z0 + 1.85, 0.6, 0.65, 0.28, 0xe8f0f4);
      F(x1 - 1.0, FY, pz - 1.25, x1 - 0.25, FY + 0.88, pz - 0.3, 0xe4e8ea);
      // master bedroom: double bed S, wardrobe on partition, desk E
      bedZ(px - 1.95, mz + 0.4, FY, 0xb45a52);
      wardrobe(sx1 + 0.35, mz + 0.3, FY, true);
      desk(px - 1.65, z1 - 1.15, FY);
      // bedroom2: bed E, desk S, shelf
      bedZ(x1 - 2.05, pz + 0.45, FY, 0x7a9a6a);
      desk(px + 0.3, z1 - 1.15, FY);
      F(px + 0.25, FY, pz + 0.3, px + 0.85, FY + 1.9, pz + 1.7, 0x9a7a56);
      crate(x0 + w * 0.44, z0 + 0.45, FY); // landing crate
      // balcony off the master (S): slab + railing, loot spot
      F(frontX - 1.7, FY - 0.27, z1, frontX + 1.7, FY, z1 + 1.7, 0xb9c6d4);
      F(frontX - 1.7, FY, z1 + 1.56, frontX + 1.7, FY + 0.85, z1 + 1.7, 0x8a97a5);
      F(frontX - 1.7, FY, z1, frontX - 1.56, FY + 0.85, z1 + 1.7, 0x8a97a5);
      F(frontX + 1.56, FY, z1, frontX + 1.7, FY + 0.85, z1 + 1.7, 0x8a97a5);
      room((sx1 + px) / 2, (z0 + mz) / 2, FY, [[x0 + w * 0.38, z0 + d * 0.20]], false);                        // landing
      room((px + x1) / 2, (z0 + pz) / 2, FY, [[x0 + w * 0.72, z0 + d * 0.32]], false);                         // bathroom
      room((sx1 + px) / 2, (mz + z1) / 2, FY, [[x0 + w * 0.34, z0 + d * 0.62], [frontX, z1 + 0.85]], false);   // master + balcony
      room((px + x1) / 2, (pz + z1) / 2, FY, [[x0 + w * 0.68, z0 + d * 0.68], [x0 + w * 0.84, z0 + d * 0.88]], false); // bedroom2
    }
    solid(x0, H, z0, x1, H + 0.25, z1, col); // ceiling slab (drawn, parachute-safe, seals eaves)
    // pitched roof: ridge along x at cz, eaves overhang z0/z1 (signs verified: ridge high)
    const rh = Math.min(3.2, d * 0.34), half = d / 2 + 0.8, sl = Math.hypot(half, rh), ang = Math.atan2(rh, half);
    box(B(cx, cz), cx, H + rh / 2 + 0.12, cz - half / 2, w + 1.4, 0.24, sl, roofCol, 0, 0, -ang);
    box(B(cx, cz), cx, H + rh / 2 + 0.12, cz + half / 2, w + 1.4, 0.24, sl, roofCol, 0, 0, ang);
    box(B(cx, cz), cx, H + rh / 2 + 0.3, cz - half / 2, w + 1.4, 0.12, sl * 0.78, 0xffffff, 0, 0, -ang);
    box(B(cx, cz), cx, H + rh / 2 + 0.3, cz + half / 2, w + 1.4, 0.12, sl * 0.78, 0xffffff, 0, 0, ang);
    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps, gw = d * (1 - f) + 0.2, gy = H + rh * f;
      vb(x0 + t / 2, gy, cz, t, rh / steps + 0.05, gw, col);
      vb(x1 - t / 2, gy, cz, t, rh / steps + 0.05, gw, col);
    }
    vb(cx, H + rh + 0.24, cz, w + 1.4, 0.2, 0.9, 0xffffff); // ridge snow cap
    vd(cx + w * 0.28, H + rh * 0.75, cz, 0.7, 1.6, 0.7, 0x8a5a4a);
    // windows: framed glass panes, sparse, one row per floor (not a row of planks)
    const winX = (x, z, y) => { vd(x, y, z, 1.05, 1.15, t + 0.12, 0xf6f2e8); vd(x, y, z, 0.88, 0.98, t + 0.16, 0xa8c8e0); vd(x, y, z, 0.07, 0.98, t + 0.2, 0xf6f2e8); vd(x, y, z, 0.88, 0.07, t + 0.2, 0xf6f2e8); vd(x, y - 0.64, z, 1.2, 0.1, t + 0.3, 0xf6f2e8); };
    const winZ = (z, x, y) => { vd(x, y, z, t + 0.12, 1.15, 1.05, 0xf6f2e8); vd(x, y, z, t + 0.16, 0.98, 0.88, 0xa8c8e0); vd(x, y, z, t + 0.2, 0.98, 0.07, 0xf6f2e8); vd(x, y, z, t + 0.2, 0.07, 0.88, 0xf6f2e8); vd(x, y - 0.64, z, t + 0.3, 0.1, 1.2, 0xf6f2e8); };
    winX(x0 + w * 0.47, z0, 1.75); winX(x0 + w * 0.78, z0, 1.75);
    winX(x0 + w * 0.14, z1, 1.75); winX(x0 + w * 0.78, z1, 1.75);
    winZ(z0 + d * 0.26, x1, 1.75); winZ(cz, x0, 1.75);
    if (floors > 1) {
      winX(x0 + w * 0.30, z0, FY + 1.65); winX(x0 + w * 0.78, z0, FY + 1.65);
      winX(x0 + w * 0.47, z1, FY + 1.65); winX(x0 + w * 0.78, z1, FY + 1.65);
      winZ(z0 + d * 0.26, x1, FY + 1.65); winZ(z0 + d * 0.74, x1, FY + 1.65);
      winZ(z0 + d * 0.20, x0, FY + 1.65); winZ(z0 + d * 0.70, x0, FY + 1.65);
    }
    minimapRects.push({ x0, z0, x1, z1, c: '#b08968' });
    BLD.push({ x0, x1, z0, z1 }); HOUSES.push({ cx, cz, x0, x1, z0, z1, w, d, H, frontX });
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
      house(x, z, hw, hd, pick(WALLS), pick(ROOFS), rnd() < 0.78 ? 2 : 1);
    }
  }
  town(-95, 95, 24, 54);      // 雪松镇 SW
  town(118, -78, 20, 48);     // 冰湖镇 NE
  town(-30, -108, 18, 46);    // 矿场镇 N
  town(38, 118, 16, 44);       // 农场 S
  town(-118, -28, 14, 42);     // 车站 W
  // castle NW: keep + 4 towers (enterable keep)
  house(-133, -108, 34, 26, 0xb8bcc4, 0x4a5a72, 2, 3.6); // west of the road, not on it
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
    house(x, z, 12 + rnd() * 6, 10 + rnd() * 5, pick(WALLS), pick(ROOFS), rnd() < 0.45 ? 2 : 1); }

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
    const pineC = [0x2e5a44, 0x2a5240, 0x37684c, 0x24483a][(rnd() * 4) | 0];
    bk.add(CONE7, mat4(x, 3.4 * s, z, 0, rnd() * 3, 0, 2.1 * s, 4.6 * s, 2.1 * s), pineC);
    bk.add(CONE7, mat4(x, 3.05 * s, z, 0, rnd() * 3, 0, 1.38 * s, 0.75 * s, 1.38 * s), 0xe8f2fb); // snow resting on the lower branches
    bk.add(CONE7, mat4(x, 5.6 * s, z, 0, rnd() * 3, 0, 1.4 * s, 3.4 * s, 1.4 * s), pineC);
    bk.add(CONE7, mat4(x, 5.25 * s, z, 0, rnd() * 3, 0, 0.98 * s, 0.65 * s, 0.98 * s), 0xf2f8ff);
    bk.add(CONE7, mat4(x, 7.0 * s, z, 0, 0, 0, 0.8 * s, 1.6 * s, 0.8 * s), 0xeef6ff); // snow tip
    solid(x - 0.35, 0, z - 0.35, x + 0.35, 3, z + 0.35, null);
    if (i % 9 === 0) minimapRects.push({ x0: x - 1.4, z0: z - 1.4, x1: x + 1.4, z1: z + 1.4, c: '#7fae94' });
  }
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 300, z = (rnd() - 0.5) * 300;
    const s = 0.7 + rnd() * 1.8;
    if (blocked(x, z, 1.6) || inHouse(x, z, s + 1) || ROADS.some(([x0, z0, x1, z1]) => x > x0 - s - 2 && x < x1 + s + 2 && z > z0 - s - 2 && z < z1 + s + 2)) continue; // rocks never on roads or in houses
    D(x, z).add(ICO, mat4(x, s * 0.45, z, rnd(), rnd() * 3, 0, s, s * 0.8, s), 0xb9c6d4);
    D(x, z).add(ICO, mat4(x, s * 0.92, z, 0, rnd() * 3, 0, s * 0.72, s * 0.3, s * 0.72), 0xffffff); // snow cap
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

  // ---------- detail pass (2026-12-17, visual only: no solids / nav / loot changes) ----------
  seed = 777; // own sequence: detail scatter never moves houses, trees or loot
  const qk = quality === 'low' ? 0.4 : quality === 'mid' ? 0.7 : 1;
  const patch = (x, z, sx, sz, col, y = 0.045) => paint.add(PLANE, mat4(x, y, z, 0, rnd() * 3.14, 0, sx, 1, sz), col);
  // snowfield variation: wind-polished patches, blue shadow drifts, sparkle flecks
  for (let i = 0; i < 340 * qk; i++) { const x = (rnd() - 0.5) * 316, z = (rnd() - 0.5) * 316;
    if (inHouse(x, z, 0.5) || Math.hypot((x - 62) / 1.25, z - 18) < 50) continue;
    patch(x, z, 3 + rnd() * 9, 2 + rnd() * 5, [0xe4eef9, 0xf7fbff, 0xdbe8f6, 0xeaf3fc][(rnd() * 4) | 0], 0.035 + (i % 3) * 0.004); }
  for (let i = 0; i < 500 * qk; i++) { const x = (rnd() - 0.5) * 310, z = (rnd() - 0.5) * 310;
    if (!inHouse(x, z, 0)) patch(x, z, 0.35 + rnd() * 0.5, 0.12, 0xffffff, 0.06); } // glints
  // roads: twin tyre tracks in the slush, snow-covered centre dashes, ploughed edge banks (flat paint)
  for (const [x0, z0, x1, z1] of ROADS) {
    const horiz = x1 - x0 > z1 - z0, c = horiz ? (z0 + z1) / 2 : (x0 + x1) / 2, a0 = horiz ? x0 : z0, a1 = horiz ? x1 : z1, half = horiz ? (z1 - z0) / 2 : (x1 - x0) / 2;
    const P = (p, o, len, wid, col, y = 0.055) => horiz ? paint.add(PLANE, mat4(p, y, c + o, 0, 0, 0, len, 1, wid), col) : paint.add(PLANE, mat4(c + o, y, p, 0, 0, 0, wid, 1, len), col);
    for (const lane of [-half * 0.45, half * 0.45]) for (const t of [-0.75, 0.75])
      for (let p = a0 + 1; p < a1 - 2; p += 4.2) if (rnd() < 0.85) P(p + 1.6, lane + t, 3.4, 0.5, 0x5f6d84);
    for (let p = a0 + 3; p < a1 - 3; p += 7) P(p, 0, 2.6, 0.3, 0xf2e8c8, 0.06);
    for (const s of [-1, 1]) for (let p = a0 + 1; p < a1 - 2; p += 3.4) P(p + 1.4, s * (half + 0.55), 3.0, 0.9, 0xf4f9ff, 0.05);
    // lamp posts along the road, alternating sides (thin, warm head)
    for (let p = a0 + 18, k = 0; p < a1 - 8; p += 38, k++) {
      const s = k % 2 ? 1 : -1, x = horiz ? p : c + s * (half + 1.6), z = horiz ? c + s * (half + 1.6) : p;
      if (inHouse(x, z, 1.5) || Math.hypot((x - 62) / 1.25, z - 18) < 54) continue;
      const bk = D(x, z);
      bk.add(CYL8, mat4(x, 2.1, z, 0, 0, 0, 0.09, 4.2, 0.09), 0x46525e);
      bk.add(BOX, mat4(x, 4.3, z, 0, 0, 0, 0.42, 0.3, 0.42), 0x36424e);
      bk.add(BOX, mat4(x, 4.22, z, 0, 0, 0, 0.32, 0.16, 0.32), 0xffd98a);
      bk.add(CONE7, mat4(x, 4.58, z, 0, 0, 0, 0.42, 0.28, 0.42), 0xffffff);
    }
  }
  // frozen lake: snow drifts on the ice, fishing holes, reeds at the shore, a plank jetty
  for (let i = 0; i < 60 * qk; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 44;
    patch(62 + Math.cos(a) * r * 1.2, 18 + Math.sin(a) * r * 0.75, 3 + rnd() * 7, 2 + rnd() * 4, rnd() < 0.6 ? 0xf4f9ff : 0xd6ecfa, 0.065); }
  for (let i = 0; i < 14; i++) { const a = rnd() * 6.28, r = 8 + rnd() * 34, x = 62 + Math.cos(a) * r * 1.2, z = 18 + Math.sin(a) * r * 0.75;
    D(x, z).add(CYL10, mat4(x, 0.075, z, 0, 0, 0, 0.55, 0.03, 0.55), 0x2e5a78);
    D(x, z).add(CYL10, mat4(x, 0.08, z, 0, 0, 0, 0.72, 0.02, 0.72), 0xeaf4fc); }
  for (let i = 0; i < 90 * qk; i++) { const a = rnd() * 6.28, x = 62 + Math.cos(a) * 64, z = 18 + Math.sin(a) * 41;
    if (blocked(x, z, 1) || inHouse(x, z) || ROADS.some(([rx0, rz0, rx1, rz1]) => x > rx0 - 2 && x < rx1 + 2 && z > rz0 - 2 && z < rz1 + 2)) continue;
    for (let k = 0; k < 3; k++) D(x, z).add(CONE7, mat4(x + rr2() * 2, 0.5, z + rr2() * 2, rr2(), rnd() * 3, rr2(), 0.07, 1.0 + rnd() * 0.6, 0.07), rnd() < 0.5 ? 0x9a7f52 : 0x7d8a5e); }
  function rr2() { return (rnd() - 0.5) * 0.35; }
  for (let i = 0; i < 9; i++) vd(62, 0.16, 59 - i * 1.15, 2.6, 0.14, 1.05, i % 2 ? 0x9a7a56 : 0x8a6a4a); // jetty planks from the south shore
  for (const [x, z] of [[60.9, 58.5], [63.1, 58.5], [60.9, 50.5], [63.1, 50.5]]) vd(x, 0.35, z, 0.22, 0.9, 0.22, 0x74563c);
  // houses: icicles under the eaves, porch lamp, woodpile, wall drifts, footprints, chimney smoke
  for (const h of HOUSES) {
    const bk = D(h.cx, h.cz);
    for (const zz of [h.z0 - 0.55, h.z1 + 0.55]) for (let x = h.x0 + 0.5; x < h.x1 - 0.3; x += 0.55 + rnd() * 0.5) {
      const len = 0.3 + rnd() * 0.55;
      bk.add(CONE7, mat4(x, h.H + 0.32 - len / 2, zz, Math.PI, 0, 0, 0.055, len, 0.055), 0xd8ecfa);
    }
    bk.add(BOX, mat4(h.frontX + 0.85, 2.45, h.z0 - 0.32, 0, 0, 0, 0.2, 0.28, 0.2), 0x36424e);
    bk.add(BOX, mat4(h.frontX + 0.85, 2.45, h.z0 - 0.36, 0, 0, 0, 0.14, 0.2, 0.14), 0xffd98a); // porch lamp
    // woodpile against the west wall
    const wx = h.x0 - 0.75, wz = h.cz + h.d * 0.18;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - (row === 2 ? 1 : 0); i++)
      bk.add(CYL8, mat4(wx, 0.22 + row * 0.4, wz + (i - 1.5) * 0.44, Math.PI / 2, 0, 0, 0.2, 1.5, 0.2), row % 2 ? 0x8a6a4a : 0x9a7a56);
    bk.add(BOX, mat4(wx, 1.32, wz, 0, 0, 0.1, 1.7, 0.1, 2.1), 0xffffff); // snow on the pile
    // drifts banked against the walls (low, flattened)
    for (const [x, z, sx, sz] of [[h.cx, h.z0 - 0.8, h.w * 0.7, 1.5], [h.cx, h.z1 + 0.8, h.w * 0.6, 1.4], [h.x1 + 0.8, h.cz, 1.4, h.d * 0.55]])
      bk.add(ICO, mat4(x, 0.1, z, 0, rnd() * 3, 0, sx / 2, 0.42, sz / 2), 0xf6faff);
    // footprints from the front door out into the snow
    for (let i = 0; i < 7; i++) patch(h.frontX + (i % 2 ? 0.22 : -0.22), h.z0 - 1.6 - i * 0.62, 0.3, 0.16, 0xd4e2f2, 0.058);
    // chimney smoke puffs (static, soft grey)
    const chx = h.cx + h.w * 0.28, chy = h.H + Math.min(3.2, h.d * 0.34) * 0.75 + 0.9;
    for (let i = 0; i < 3; i++) bk.add(ICO, mat4(chx + i * 0.55, chy + i * 0.75, h.cz - i * 0.2, 0, rnd() * 3, 0, 0.42 + i * 0.3, 0.36 + i * 0.24, 0.42 + i * 0.3), 0xe8edf2);
  }
  // castle: banners + torch glow on the towers
  for (const [tx, tz] of [[-150, -124], [-116, -124], [-150, -92], [-116, -92]]) {
    const bk = D(tx, tz);
    bk.add(BOX, mat4(tx, 9.6, tz + 4.25, 0, 0, 0, 1.5, 3.4, 0.12), 0x7a2e3a);
    bk.add(BOX, mat4(tx, 9.6, tz + 4.33, 0, 0, 0, 0.7, 1.4, 0.06), 0xf2d492);
    bk.add(BOX, mat4(tx + 4.25, 5.2, tz, 0, 0, 0, 0.3, 0.5, 0.3), 0xffb84a);
  }
  // town signposts at the road entries
  for (const [x, z, ry] of [[-58, 8, 0.4], [44, -8, -0.4], [-14, -64, 1.2], [10, 84, 2.6], [-72, -14, 0.9]]) {
    if (inHouse(x, z, 2)) continue;
    const bk = D(x, z);
    bk.add(CYL8, mat4(x, 1.15, z, 0, 0, 0, 0.09, 2.3, 0.09), 0x74563c);
    bk.add(BOX, mat4(x, 1.95, z, 0, ry, 0, 1.7, 0.42, 0.08), 0x8a6a4a);
    bk.add(BOX, mat4(x, 2.2, z, 0, ry, 0, 1.7, 0.1, 0.14), 0xffffff);
  }
  // snowmen get scarves + twig arms
  for (const [x, z] of [[-60, 30], [20, -60], [100, 80], [-130, 60]]) { if (inHouse(x, z, 2)) continue;
    const bk = D(x, z);
    bk.add(CYL10, mat4(x, 1.62, z, 0, 0, 0, 0.6, 0.28, 0.6), 0xc23a4a);
    bk.add(BOX, mat4(x + 0.55, 1.3, z - 0.3, 0, 0, 0.25, 0.26, 0.75, 0.08), 0xc23a4a);
    bk.add(CYL8, mat4(x - 0.85, 1.95, z, 0, 0, 1.05, 0.045, 1.15, 0.045), 0x6a4a32);
    bk.add(CYL8, mat4(x + 0.85, 1.95, z, 0, 0, -1.05, 0.045, 1.15, 0.045), 0x6a4a32);
    bk.add(CYL10, mat4(x, 2.62, z, 0, 0, 0.12, 0.62, 0.09, 0.62), 0x36424e); // hat brim
    bk.add(CYL10, mat4(x, 2.85, z, 0, 0, 0.12, 0.42, 0.42, 0.42), 0x36424e);
  }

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
