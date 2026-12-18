// 港口岛 detail pass: purely decorative geometry (no collision, no nav changes) layered over buildIsland().
// Grass tufts, flowers, pebbles, bushes, tree variety, picket fences, window / door / roof trims, barrels,
// street lamps, road markings, beach umbrellas and a foam line where the sea meets the beach.
// Perf: everything is merged into vertex-coloured meshes bucketed on a 4x4 grid (frustum culling per bucket),
// two materials (solid + double-sided grass) plus one for road paint and one for foam: <= ~36 draw calls total,
// usually 10-16 on screen. No textures. Uses its own seeded rng, so the map layout / loot rng is untouched.
import * as THREE from 'three';

let seed = 4242; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const rr = (a, b) => a + rnd() * (b - a);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color();
export const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => _m.clone().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));

// geometry bucket: positions / normals / colours of non-indexed triangles
export class Bucket {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(geo, m, color, color2 = null, y0 = 0, y1 = 1) {   // color2: vertical gradient (local y0 -> y1 goes color -> color2)
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const P0 = g.attributes.position;
    const ys = color2 ? Array.from({ length: P0.count }, (_, i) => P0.getY(i)) : null;
    g.applyMatrix4(m);
    const P = g.attributes.position, N = g.attributes.normal;
    _c.setHex(color); if (color2 != null) _c2.setHex(color2);
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      if (ys) { const k = Math.min(1, Math.max(0, (ys[i] - y0) / (y1 - y0))); this.c.push(_c.r + (_c2.r - _c.r) * k, _c.g + (_c2.g - _c.g) * k, _c.b + (_c2.b - _c.b) * k); }
      else this.c.push(_c.r, _c.g, _c.b);
    }
    g.dispose();
  }
  mesh(mat) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.updateMatrix(); return m;
  }
  get tris() { return this.p.length / 9; }
}
export class Grid {   // buckets keyed by ~70 m cells around (cx, cz)
  constructor(half, n = 4, cx = 0, cz = 0, lodD = 0) { this.half = half; this.n = n; this.cx = cx; this.cz = cz; this.lodD = lodD; this.cells = new Map(); }
  at(x, z) {
    const n = this.n, s = (this.half * 2) / n;
    const i = Math.max(0, Math.min(n - 1, Math.floor((x - this.cx + this.half) / s))), j = Math.max(0, Math.min(n - 1, Math.floor((z - this.cz + this.half) / s)));
    const k = i * n + j; let b = this.cells.get(k); if (!b) this.cells.set(k, b = new Bucket()); return b;
  }
  build(scene, mat, name = '', lods = null) { let tris = 0, calls = 0; for (const b of this.cells.values()) { tris += b.tris; const m = b.mesh(mat); if (m) { m.name = name; if (this.lodD && lods) { m.userData.lodD = this.lodD; lods.push(m); } scene.add(m); calls++; } } return { tris, calls }; }
}

// ---------- unit geometries ----------
function bladeTuft() {           // 5 thin blades fanned around Y, height 1
  const pos = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + (i % 2) * 0.4, ca = Math.cos(a), sa = Math.sin(a), w = 0.07, lean = 0.28 + (i % 3) * 0.08;
    const bx = ca * 0.05, bz = sa * 0.05;
    pos.push(bx - sa * w, 0, bz + ca * w, bx + sa * w, 0, bz - ca * w, bx + ca * lean, 1 - (i % 2) * 0.25, bz + sa * lean);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // grass lit from above: point the normals up so both faces shade like the ground
  const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0);
  return g;
}
export const TUFT = bladeTuft();
const STEM = new THREE.CylinderGeometry(0.012, 0.012, 1, 3, 1, true);
export const PETALS = new THREE.OctahedronGeometry(1, 0);
const PEBBLE = new THREE.IcosahedronGeometry(1, 0);
const BUSH = new THREE.IcosahedronGeometry(1, 0);
export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8);
export const CYL10 = new THREE.CylinderGeometry(1, 1, 1, 10);
export const CONE7 = new THREE.ConeGeometry(1, 1, 7);
export const WEDGES = Array.from({ length: 8 }, (_, k) => new THREE.ConeGeometry(1, 1, 2, 1, true, k * Math.PI / 4, Math.PI / 4));   // umbrella canopy panels
export const ICO = new THREE.IcosahedronGeometry(1, 0);
export const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const FLOWER_COLS = [0xffffff, 0xffe14d, 0xff7aa8, 0xb58cff, 0xff8a3d, 0x7ad7ff];
const LEAF_COLS = [0x3fb54a, 0x4cc44f, 0x2f9e45, 0x5fcf52, 0x7fd34e];
const ROUND_COLS = [0x7fd34e, 0x9bdc4c, 0x66c95a, 0xb7e05a];
const AUTUMN = [0xffa63d, 0xff7b4a, 0xffd04d];
const BARREL_COLS = [0xe8463c, 0x2f7fe0, 0x35b06a, 0xf2b33a];
const SHUTTER_COLS = [0x3f8fd6, 0x2ea86a, 0xe0574f, 0x8a63d2];
export const UMB_COLS = [[0xff4d6d, 0xffffff], [0x2ec4b6, 0xffffff], [0xffbe0b, 0xff6b35], [0x3a86ff, 0xffe14d]];

export function decorateIsland(scene, { solids, HALF: HALF0, B: BD, BLD, TREES, FENCES, ROADS, quality, lods = null }) {
  // bounds: the island may be asymmetric (2026-11 扩图); scatter ranges use bounds, buckets cover it with a 6x6 grid
  BD = BD || { minX: -HALF0, maxX: HALF0, minZ: -HALF0, maxZ: HALF0 };
  const HALF = Math.max(BD.maxX - BD.minX, BD.maxZ - BD.minZ) / 2, CX = (BD.minX + BD.maxX) / 2, CZ = (BD.minZ + BD.maxZ) / 2;
  const RX = (m) => rr(BD.minX + m, BD.maxX - m), RZ = (m) => rr(BD.minZ + m, BD.maxZ - m);
  const areaK = ((BD.maxX - BD.minX) * (BD.maxZ - BD.minZ)) / (280 * 280);
  seed = 4242;
  const q = quality === 'low' ? 0.35 : quality === 'mid' ? 0.75 : 1;
  // 2026-11 帧率: three distance tiers, each in its own grid of small cells (frustum culling works per cell):
  //   trees  -> 'solid' (drawn to the fog), building trims / fences / lamps / bushes / pebbles / umbrellas -> 'det' (hidden beyond DD),
  //   grass tufts / flower stems -> 'grass' (hidden beyond DG). Only the cells near the camera carry the small stuff.
  const DD = { low: 60, mid: 72, high: 130 }[quality] || 72, DG = { low: 40, mid: 50, high: 80 }[quality] || 50;
  const solid = new Grid(HALF + 20, 4, CX, CZ), det = new Grid(HALF + 20, 10, CX, CZ, DD), detG = new Grid(HALF + 20, 10, CX, CZ, DD), grass = new Grid(HALF + 20, 10, CX, CZ, DG), paint = new Bucket();
  const S = (x, z) => det.at(x, z), T = (x, z) => solid.at(x, z), Gr = (x, z) => grass.at(x, z);
  const blockedAt = (x, z, r) => solids.some(b => b.max.y > 0.05 && x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z);
  const onRoad = (x, z, pad = 0.6) => ROADS.some(([x0, z0, x1, z1]) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad);
  const inField = (x, z) => x > BD.minX + 7 && x < BD.maxX - 7 && z > BD.minZ + 7 && z < BD.maxZ - 7;          // the grass plane (sand beyond)
  const stat = {}; const tot = () => { let n = 0; for (const g of [solid, det, detG, grass]) for (const b of g.cells.values()) n += b.tris; return n; }; let last = 0; const mark = (k) => { const n = tot(); stat[k] = Math.round(n - last); last = n; };

  // ---------- trees: two-tier pines and clustered round crowns, varied size / colour ----------
  for (const t of TREES) {
    const k = rr(0.8, 1.2), y = 0;
    if (t.cone) {
      const c = LEAF_COLS[(rnd() * LEAF_COLS.length) | 0], c2 = new THREE.Color(c).multiplyScalar(0.78).getHex();
      T(t.x, t.z).add(CONE7, mat4(t.x, y + 4.2 * k, t.z, 0, rnd() * 6, 0, 2.4 * k, 3.6 * k, 2.4 * k), c2);
      T(t.x, t.z).add(CONE7, mat4(t.x, y + 6.0 * k, t.z, 0, rnd() * 6, 0, 1.75 * k, 3.0 * k, 1.75 * k), c);
      T(t.x, t.z).add(CONE7, mat4(t.x, y + 7.4 * k, t.z, 0, rnd() * 6, 0, 1.0 * k, 1.8 * k, 1.0 * k), new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.12).getHex());
    } else {
      const pal = rnd() < 0.12 ? AUTUMN : ROUND_COLS, c = pal[(rnd() * pal.length) | 0];
      T(t.x, t.z).add(ICO, mat4(t.x, 4.4 * k, t.z, rnd(), rnd() * 6, 0, 2.3 * k, 2.0 * k, 2.3 * k), c);
      for (let i = 0; i < 2; i++) { const a = rnd() * 6.28, d = 1.3 * k; T(t.x, t.z).add(ICO, mat4(t.x + Math.cos(a) * d, (3.9 + rnd() * 1.2) * k, t.z + Math.sin(a) * d, rnd(), rnd() * 6, 0, 1.3 * k, 1.2 * k, 1.3 * k), new THREE.Color(c).multiplyScalar(0.85 + rnd() * 0.25).getHex()); }
    }
    // roots / base tufts
    for (let i = 0; i < 3 * q; i++) { const a = rnd() * 6.28, d = rr(0.5, 1.0); Gr(t.x, t.z).add(TUFT, mat4(t.x + Math.cos(a) * d, 0, t.z + Math.sin(a) * d, 0, rnd() * 6, 0, 0.3, rr(0.25, 0.4), 0.3), 0x3f8f2e, 0x8fd65a); }
  }

  mark('trees');
  // ---------- ground scatter: tufts, flowers, pebbles, bushes ----------
  const sK = Math.min(1.6, areaK), nTuft = Math.round(2600 * q * sK), nFlower = Math.round(110 * q * areaK), nPebble = Math.round(220 * q * sK);
  let placed = 0;
  for (let i = 0; i < nTuft * 2 && placed < nTuft; i++) {
    const x = RX(10), z = RZ(10);
    if (onRoad(x, z) || blockedAt(x, z, 0.3)) continue;
    const h = rr(0.26, 0.46), w = rr(0.32, 0.46);
    const sand = !inField(x, z);
    Gr(x, z).add(TUFT, mat4(x, 0, z, 0, rnd() * 6.28, 0, w, h, w), sand ? 0x9cb653 : 0x5cb840, sand ? 0xd5e08a : (rnd() < 0.5 ? 0xb5ec6a : 0x9fe35c));
    placed++;
  }
  stat.tufts = placed;
  for (let i = 0; i < nFlower; i++) {   // little patches of 3-6 flowers of one colour
    const cx = RX(14), cz = RZ(14); if (onRoad(cx, cz, 2) || blockedAt(cx, cz, 1.5)) continue;
    const col = FLOWER_COLS[(rnd() * FLOWER_COLS.length) | 0], n = 3 + ((rnd() * 4) | 0);
    for (let k = 0; k < n; k++) {
      const x = cx + rr(-0.9, 0.9), z = cz + rr(-0.9, 0.9), h = rr(0.22, 0.38);
      Gr(x, z).add(STEM, mat4(x, h / 2, z, 0, 0, 0, 1, h, 1), 0x3f9b3a);
      S(x, z).add(PETALS, mat4(x, h, z, 0, rnd() * 6, 0, 0.075, 0.03, 0.075), col);
      S(x, z).add(PETALS, mat4(x, h + 0.015, z, 0, 0, 0, 0.025, 0.02, 0.025), col === 0xffe14d ? 0xff8a3d : 0xffe14d);
    }
  }
  for (let i = 0; i < nPebble; i++) {
    const x = RX(4), z = RZ(4); if (onRoad(x, z, 0.2) || blockedAt(x, z, 0.4)) continue;
    const s = rr(0.08, 0.22), g = 0x9a958c + (((rnd() * 3) | 0) * 0x080808);
    S(x, z).add(PEBBLE, mat4(x, s * 0.25, z, rnd(), rnd() * 6, rnd(), s * rr(1, 1.6), s * 0.6, s), g);
  }
  mark('scatter');
  seed = 9009;   // each section has its own sequence, so quality (scatter counts) never moves buildings / props
  // low bushes hugging tree trunks and rocks (never taller than 0.75 m: they never hide a standing player)
  for (const t of TREES) {
    if (rnd() > 0.35 * q + 0.1) continue;
    const a = rnd() * 6.28, d = rr(1.1, 1.6), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (onRoad(x, z, 0.4) || blockedAt(x, z, 0.5)) continue;
    const c = [0x3c9e3f, 0x4cb24a, 0x2f8d3c][(rnd() * 3) | 0];
    for (let k = 0; k < 3; k++) S(x, z).add(BUSH, mat4(x + rr(-0.4, 0.4), 0.3, z + rr(-0.4, 0.4), rnd(), rnd() * 6, 0, rr(0.4, 0.6), rr(0.35, 0.45), rr(0.4, 0.6)), new THREE.Color(c).multiplyScalar(0.9 + rnd() * 0.2).getHex());
  }

  mark('bushes');
  seed = 3003;   // each section has its own sequence, so quality (scatter counts) never moves buildings / props
  // ---------- picket fences (the collision boxes stay exactly as they were) ----------
  for (const [x0, z0, x1, z1] of FENCES) {
    const zc = (z0 + z1) / 2, B = S((x0 + x1) / 2, zc);
    for (let x = x0 + 0.1; x <= x1 - 0.05; x += 0.3) { B.add(BOX, mat4(x, 0.5, zc, 0, 0, 0, 0.12, 1.0, 0.06), 0xffffff); B.add(BOX, mat4(x, 1.02, zc, 0, Math.PI / 4, 0, 0.085, 0.085, 0.085), 0xffffff); }
    for (const y of [0.32, 0.78]) B.add(BOX, mat4((x0 + x1) / 2, y, zc + 0.05, 0, 0, 0, x1 - x0, 0.09, 0.04), 0xe8e2d6);
    for (const x of [x0 + 0.05, x1 - 0.05]) B.add(BOX, mat4(x, 0.58, zc, 0, 0, 0, 0.16, 1.16, 0.16), 0xf4efe6);
  }

  mark('fences');
  seed = 5005;   // each section has its own sequence, so quality (scatter counts) never moves buildings / props
  // ---------- buildings: windows, door frames, roof fascia, plinth, corner posts, barrels ----------
  for (const b of BLD) {
    const { x0, x1, z0, z1, h, t, door, metal } = b, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = S(cx, cz);
    const frame = metal ? 0x3d4a57 : 0xffffff, trim = metal ? 0x2b5f9e : 0xffffff;
    const plinth = metal ? 0x5b6470 : 0xa88a6a, post = metal ? 0x7b8794 : 0xd9c6a5;
    const shut = SHUTTER_COLS[(rnd() * SHUTTER_COLS.length) | 0];
    // walls: [axis, fixed coord, from, to, gaps, outward sign]
    const walls = [['x', z0, x0, x1, b.n, -1], ['x', z1, x0, x1, b.s, 1], ['z', x0, z0, z1, b.w, -1], ['z', x1, z0, z1, b.e, 1]];
    const put = (ax, fixed, along, y, sx, sy, depth, out, col) => {   // box on a wall: along-wall pos, centre height, size, depth, offset outward
      if (ax === 'x') B.add(BOX, mat4(along, y, fixed + out, 0, 0, 0, sx, sy, depth), col);
      else B.add(BOX, mat4(fixed + out, y, along, 0, 0, 0, depth, sy, sx), col);
    };
    for (const [ax, fixed, a0, a1, gaps, sg] of walls) {
      // windows: positions registered by island.js building() (real openings + breakable glass
      // in windows.js); here only the perimeter frame / sill / shutters are drawn, no pane and
      // no centre mullion, so a shot-out window is a clean hole to vault through
      const ww = b.ww ?? (metal ? 2.4 : 1.1), wh = b.wh ?? (metal ? 0.9 : 1.05), wy = b.wy ?? (metal ? h - 1.9 : 1.72);
      for (const v of (b.windows || []).filter(v => v.ax === ax && v.fixed === fixed)) {
        const p = v.p;
        put(ax, fixed, p, wy + wh / 2 + 0.06, ww + 0.24, 0.13, t + 0.14, 0, frame);             // head
        put(ax, fixed, p, wy - wh / 2 - 0.06, ww + 0.24, 0.13, t + 0.14, 0, frame);             // sill rail
        put(ax, fixed, p - ww / 2 - 0.06, wy, 0.13, wh + 0.24, t + 0.14, 0, frame);             // jambs
        put(ax, fixed, p + ww / 2 + 0.06, wy, 0.13, wh + 0.24, t + 0.14, 0, frame);
        const o = sg * (t / 2 + 0.09);
        if (!metal) {
          put(ax, fixed, p, wy - wh / 2 - 0.13, ww + 0.3, 0.08, 0.18, o, 0xf4efe6);                                   // sill
          for (const s of [-1, 1]) put(ax, fixed, p + s * (ww / 2 + 0.32), wy, 0.42, wh + 0.1, 0.05, sg * (t / 2 + 0.04), shut);   // shutters
          if (rnd() < 0.5) {   // flower box
            put(ax, fixed, p, wy - wh / 2 - 0.3, ww * 0.9, 0.24, 0.26, sg * (t / 2 + 0.15), 0x9a6438);
            for (let f = -2; f <= 2; f++) { const fp = p + f * ww * 0.18, fo = sg * (t / 2 + 0.15), fc = FLOWER_COLS[(rnd() * FLOWER_COLS.length) | 0]; if (ax === 'x') B.add(PETALS, mat4(fp, wy - wh / 2 - 0.12, fixed + fo, 0, rnd() * 3, 0, 0.09, 0.07, 0.09), fc); else B.add(PETALS, mat4(fixed + fo, wy - wh / 2 - 0.12, fp, 0, rnd() * 3, 0, 0.09, 0.07, 0.09), fc); }
          }
        }
      }
      // door frames (sit on the wall either side of the gap, never narrow it) + a little step / mat outside
      for (const g of gaps) {
        const dc = metal ? 0xffc23a : 0x8a5a3a;
        for (const s of [-1, 1]) put(ax, fixed, g + s * (door / 2 + 0.07), 1.33, 0.2, 2.66, t + 0.12, 0, dc);   // overhangs the gap 3 cm so no face sits on the wall's end face
        put(ax, fixed, g, 2.71, door + 0.4, 0.26, t + 0.17, 0, dc);   // deeper than the jambs: no coplanar faces
        put(ax, fixed, g, 0.012, door * 0.8, 0.025, 0.9, sg * (t / 2 + 0.5), metal ? 0x4a4f57 : 0xc0563f);
        if (metal) for (let k = -2; k <= 2; k++) put(ax, fixed, g + k * door * 0.2, 2.71, door * 0.1, 0.27, t + 0.22, 0, 0x222222);   // hazard stripes
      }
      // plinth along the wall, split at the doors (outside face only)
      const cuts = [a0 - 0.3, ...gaps.slice().sort((a, c) => a - c).flatMap(g => [g - door / 2 - 0.18, g + door / 2 + 0.18]), a1 + 0.3];
      for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 0.05) put(ax, fixed, (cuts[i] + cuts[i + 1]) / 2, 0.2, cuts[i + 1] - cuts[i], 0.4, 0.06, sg * (t / 2 + 0.03), plinth);
      // roof fascia band (covers the roof slab's edge)
      put(ax, fixed, (a0 + a1) / 2, h + 0.22, a1 - a0 + 0.76, 0.5, 0.08, sg * 0.34, trim);
      if (metal) put(ax, fixed, (a0 + a1) / 2, h - 0.35, a1 - a0, 0.12, 0.08, sg * (t / 2 + 0.04), 0x2b5f9e);   // stripe under the eaves
    }
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) B.add(BOX, mat4(px, h / 2, pz, 0, 0, 0, t + 0.16, h, t + 0.16), post);
    // a cluster of barrels against a door-less stretch of wall (decor only, half a metre deep)
    const tries = metal ? 3 : 1;
    for (let k = 0; k < tries; k++) {
      const [ax, fixed, a0, a1, gaps, sg] = walls[(rnd() * 4) | 0];
      const p = rr(a0 + 1.2, a1 - 1.2); if (gaps.some(g => Math.abs(p - g) < door / 2 + 1.6)) continue;
      const n = 1 + ((rnd() * 3) | 0), col = BARREL_COLS[(rnd() * BARREL_COLS.length) | 0];
      for (let i = 0; i < n; i++) {
        const al = p + (i - (n - 1) / 2) * 0.68, off = fixed + sg * (t / 2 + 0.36);
        const x = ax === 'x' ? al : off, z = ax === 'x' ? off : al;
        if (blockedAt(x, z, 0.3)) continue;
        B.add(CYL10, mat4(x, 0.45, z, 0, 0, 0, 0.3, 0.9, 0.3), col);
        for (const y of [0.2, 0.7]) B.add(CYL10, mat4(x, y, z, 0, 0, 0, 0.315, 0.06, 0.315), 0x3a3a3a);
        B.add(CYL10, mat4(x, 0.905, z, 0, 0, 0, 0.26, 0.01, 0.26), new THREE.Color(col).multiplyScalar(0.7).getHex());
      }
    }
  }

  mark('buildings');
  // ---------- street lamps along the two main roads ----------
  for (let d = -120; d <= 120; d += 24) {
    if (Math.abs(d) < 10) continue;
    for (const [x, z, ax] of [[d, 5.6, 'x'], [-5.6, d, 'z']]) {
      if (blockedAt(x, z, 0.5)) continue;
      const B = S(x, z), dir = ax === 'x' ? [0, -1] : [1, 0];
      B.add(CYL8, mat4(x, 0.15, z, 0, 0, 0, 0.2, 0.3, 0.2), 0x3a4048);
      B.add(CYL8, mat4(x, 2.2, z, 0, 0, 0, 0.07, 4.4, 0.07), 0x4a525c);
      B.add(BOX, mat4(x + dir[0] * 0.55, 4.35, z + dir[1] * 0.55, 0, 0, 0, ax === 'z' ? 1.1 : 0.08, 0.08, ax === 'x' ? 1.1 : 0.08), 0x4a525c);
      B.add(BOX, mat4(x + dir[0] * 1.05, 4.25, z + dir[1] * 1.05, 0, 0, 0, 0.36, 0.14, 0.36), 0x4a525c);
      B.add(BOX, mat4(x + dir[0] * 1.05, 4.15, z + dir[1] * 1.05, 0, 0, 0, 0.28, 0.06, 0.28), 0xfff1a8);
    }
  }

  mark('lamps');
  // ---------- road paint: dashed centre line, edge lines, zebra crossings ----------
  const P = (x, z, w, d, col) => paint.add(PLANE, mat4(x, 0.1, z, 0, 0, 0, w, 1, d), col);
  for (const [x0, z0, x1, z1] of ROADS) {
    const horiz = x1 - x0 > z1 - z0, c = horiz ? (z0 + z1) / 2 : (x0 + x1) / 2, a0 = horiz ? x0 : z0, a1 = horiz ? x1 : z1, half = horiz ? (z1 - z0) / 2 : (x1 - x0) / 2;
    const self = [x0, z0, x1, z1].join(), cross = (p) => ROADS.some(r => r.join() !== self && (horiz ? p > r[0] - 1.5 && p < r[2] + 1.5 && c > r[1] - 4.5 && c < r[3] + 4.5 : p > r[1] - 1.5 && p < r[3] + 1.5 && c > r[0] - 4.5 && c < r[2] + 4.5));
    for (let p = a0 + 2; p < a1 - 3; p += 6) { if (cross(p) || cross(p + 3)) continue; horiz ? P(p + 1.5, c, 3, 0.28, 0xffd84a) : P(c, p + 1.5, 0.28, 3, 0xffd84a); }
    for (const s of [-1, 1]) for (let p = a0 + 0.5; p < a1 - 0.5; p += 4) { if (cross(p) || cross(p + 4)) continue; const o = c + s * (half - 0.4); horiz ? P(p + 2, o, 4.02, 0.3, 0xf4f4f0) : P(o, p + 2, 0.3, 4.02, 0xf4f4f0); }
  }
  for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) { P(s * 6.2, k * 1.05, 2.4, 0.55, 0xf4f4f0); P(k * 1.05, s * 6.2, 0.55, 2.4, 0xf4f4f0); }

  mark('x');
  seed = 7007;   // each section has its own sequence, so quality (scatter counts) never moves buildings / props
  // ---------- beach: umbrellas + towels; foam line on the water ----------
  for (let i = 0; i < 10; i++) {
    const side = (rnd() * 4) | 0, a = side < 2 ? RX(20) : RZ(20), d = rr(-8, 6);
    const x = side < 2 ? a : side === 2 ? BD.maxX + d : BD.minX - d, z = side === 0 ? BD.maxZ + d : side === 1 ? BD.minZ - d : a;
    if (blockedAt(x, z, 2.2) || onRoad(x, z, 2)) continue;
    const [c1, c2] = UMB_COLS[(rnd() * UMB_COLS.length) | 0], B = S(x, z);
    (stat.umbrellas || (stat.umbrellas = [])).push([Math.round(x), Math.round(z)]);
    B.add(CYL8, mat4(x, 1.15, z, 0, 0, -0.12, 0.04, 2.3, 0.04), 0xf4efe6);
    for (let k = 0; k < 8; k++) detG.at(x, z).add(WEDGES[k], mat4(x + 0.14, 2.35, z, 0, 0, 0, 1.25, 0.5, 1.25), k % 2 ? c1 : c2);
    B.add(PETALS, mat4(x + 0.14, 2.62, z, 0, 0, 0, 0.07, 0.07, 0.07), 0xffffff);
    const ry = rnd() * 3; B.add(BOX, mat4(x + Math.cos(ry) * 1.2, 0.015, z + Math.sin(ry) * 1.2, 0, -ry, 0, 1.8, 0.02, 0.8), c1);
  }
  const foam = new Bucket(), W = BD.maxX - BD.minX + 24, D = BD.maxZ - BD.minZ + 24;
  for (const s of [-1, 1]) {
    foam.add(PLANE, mat4(CX, -1.14, CZ + s * (D / 2 + 2.2), 0, 0, 0, W + 9, 1, 4.4), 0xffffff);
    foam.add(PLANE, mat4(CX + s * (W / 2 + 2.2), -1.14, CZ, 0, 0, 0, 4.4, 1, D - 0.2), 0xffffff);
  }

  mark('beach');
  seed = 11011;   // detail pass 2026-12-17 (visual only)
  // ---------- port cranes: cables, spreader and a hanging container ----------
  for (const [x, drop, col] of [[56, 11, 0xff4d6d], [84, 15, 0x3a86ff], [112, 8, 0xffbe0b]]) {
    const B = T(x, 104), top = 24.0, cy = top - drop;
    for (const dz of [-1.1, 1.1]) B.add(CYL8, mat4(x, (top + cy) / 2, 104 + dz, 0, 0, 0, 0.07, drop, 0.07), 0x2c333c);
    B.add(BOX, mat4(x, cy + 0.15, 104, 0, 0, 0, 6.3, 0.3, 2.6), 0xffc23a);            // spreader
    B.add(BOX, mat4(x, cy - 1.3, 104, 0, 0, 0, 6.1, 2.6, 2.45), col);               // hanging container
    for (let k = -2; k <= 2; k++) B.add(BOX, mat4(x + k * 1.2, cy - 1.3, 105.26, 0, 0, 0, 0.18, 2.6, 0.06), new THREE.Color(col).multiplyScalar(0.72).getHex());
    B.add(BOX, mat4(x, 25.9, 96, 0, 0, 0, 1.8, 1.4, 2.2), 0x4a525c);                 // operator cab block
    B.add(BOX, mat4(x, 25.9, 94.85, 0, 0, 0, 1.5, 0.9, 0.1), 0x9fd4ee);
  }
  // container-yard ground markings
  for (let gx = 0; gx < 6; gx++) for (let gz = 0; gz < 7; gz++) {
    const x = 44 + gx * 12, z = 22 + gz * 9;
    paint.add(PLANE, mat4(x, 0.09, z - 3.4, 0, 0, 0, 7.5, 1, 0.28), 0xf4f4f0);
    paint.add(PLANE, mat4(x, 0.09, z + 3.4, 0, 0, 0, 7.5, 1, 0.28), 0xf4f4f0);
  }
  // ---------- boats + buoys in the water around the pier / coast ----------
  const boat = (x, z, ry, hullC, cabC) => {
    const B = T(x, z), c = Math.cos(ry), s = Math.sin(ry), L = (dx, dz) => [x + dx * c - dz * s, z + dx * s + dz * c];
    let [hx, hz] = L(0, 0); B.add(BOX, mat4(hx, -0.25, hz, 0, -ry, 0, 7.5, 1.5, 2.6), hullC);
    [hx, hz] = L(4.3, 0); B.add(CONE7, mat4(hx, -0.25, hz, 0, -ry - Math.PI / 2, Math.PI / 2, 1.3, 2.4, 1.3), hullC);
    [hx, hz] = L(-0.6, 0); B.add(BOX, mat4(hx, 0.95, hz, 0, -ry, 0, 2.6, 1.5, 2.0), cabC);
    [hx, hz] = L(-0.6, 0); B.add(BOX, mat4(hx, 1.85, hz, 0, -ry, 0, 2.9, 0.25, 2.3), 0xf4efe6);
    [hx, hz] = L(2.2, 0); B.add(CYL8, mat4(hx, 2.2, hz, 0, 0, 0, 0.06, 4.6, 0.06), 0x8a6a4a);
    [hx, hz] = L(-3.2, 0); for (let k = 0; k < 3; k++) B.add(BOX, mat4(hx, 0.15 + k * 0.42, hz, 0, -ry, 0, 1.1, 0.4, 1.1), [0xe8463c, 0x2f7fe0, 0xf2b33a][k]);
  };
  boat(-40, 170, 0.3, 0xe0574f, 0xffffff); boat(18, 172, -0.5, 0x2f7fe0, 0xfff1d8); boat(150, 168, 2.8, 0x2ea86a, 0xffffff);
  boat(-212, -40, 1.4, 0xf2b33a, 0xffffff); boat(212, -160, -1.2, 0xe0574f, 0xfff1d8); boat(-90, -272, 0.1, 0x2f7fe0, 0xffffff);
  for (let i = 0; i < 16; i++) {
    const side = (rnd() * 4) | 0, a = rr(-180, 180), d = rr(20, 42);
    const x = side < 2 ? a : side === 2 ? BD.maxX + d : BD.minX - d, z = side === 0 ? BD.maxZ + d : side === 1 ? BD.minZ - d : rr(BD.minZ, BD.maxZ);
    const B = T(x, z);
    B.add(CONE7, mat4(x, -0.55, z, 0, rnd() * 3, 0, 0.75, 1.5, 0.75), i % 2 ? 0xe8463c : 0xf4f4f0);
    B.add(BOX, mat4(x, 0.35, z, 0, 0, 0, 0.3, 0.35, 0.3), 0xffd84a);
  }
  // ---------- village market stalls + clotheslines + chimneys ----------
  for (const [x, z, ry, c1] of [[-77, -66, 0.2, 0xff4d6d], [-66, -88, -0.3, 0x2ec4b6], [-88, -44, 0.9, 0xffbe0b], [-160, 84, 1.57, 0xff8c42]]) {
    if (blockedAt(x, z, 2.4)) continue;
    const B = S(x, z), c = Math.cos(ry), s = Math.sin(ry), L = (dx, dz) => [x + dx * c - dz * s, z + dx * s + dz * c];
    for (const [dx, dz] of [[-1.7, -1.1], [1.7, -1.1], [-1.7, 1.1], [1.7, 1.1]]) { const [px, pz] = L(dx, dz); B.add(CYL8, mat4(px, 1.25, pz, 0, 0, 0, 0.07, 2.5, 0.07), 0x8a6a4a); }
    for (let k = 0; k < 5; k++) { const [px, pz] = L(-1.6 + k * 0.8, 0); B.add(BOX, mat4(px, 2.62, pz, 0.16, -ry, 0, 0.82, 0.08, 2.9), k % 2 ? 0xffffff : c1); }
    const [tx, tz] = L(0, 0); B.add(BOX, mat4(tx, 0.95, tz, 0, -ry, 0, 3.4, 0.14, 1.9), 0xb07a48);
    for (let k = 0; k < 8; k++) { const [px, pz] = L(rr(-1.4, 1.4), rr(-0.6, 0.6)); B.add(PETALS, mat4(px, 1.14, pz, 0, rnd() * 3, 0, 0.17, 0.15, 0.17), FLOWER_COLS[(rnd() * FLOWER_COLS.length) | 0]); }
    for (const dx of [-1.3, 1.3]) { const [px, pz] = L(dx, 1.5); B.add(BOX, mat4(px, 0.4, pz, 0, -ry, 0, 0.8, 0.8, 0.8), 0xd99a4e); }
  }
  for (const b of BLD) {
    const B = S((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    if (b.metal) { // warehouse roof vents + skylight strips
      for (let x = b.x0 + 4; x < b.x1 - 3; x += 7) {
        B.add(CYL10, mat4(x, b.h + 0.85, (b.z0 + b.z1) / 2, 0, 0, 0, 0.55, 0.9, 0.55), 0x8b98a5);
        B.add(CONE7, mat4(x, b.h + 1.5, (b.z0 + b.z1) / 2, 0, 0, 0, 0.8, 0.5, 0.8), 0x5b6470);
      }
      B.add(BOX, mat4((b.x0 + b.x1) / 2, b.h + 0.43, b.z0 + (b.z1 - b.z0) * 0.28, 0, 0, 0, (b.x1 - b.x0) * 0.8, 0.07, 1.6), 0x9fd4ee);
      B.add(BOX, mat4((b.x0 + b.x1) / 2, b.h + 0.43, b.z0 + (b.z1 - b.z0) * 0.72, 0, 0, 0, (b.x1 - b.x0) * 0.8, 0.07, 1.6), 0x9fd4ee);
    } else if (rnd() < 0.75) { // house chimney
      const x = b.x0 + (b.x1 - b.x0) * rr(0.2, 0.8), z = (b.z0 + b.z1) / 2;
      B.add(BOX, mat4(x, b.h + 0.85, z, 0, 0, 0, 0.55, 1.3, 0.55), 0xb06a52);
      B.add(BOX, mat4(x, b.h + 1.55, z, 0, 0, 0, 0.72, 0.14, 0.72), 0x8a4f3c);
    }
  }
  for (let i = 0; i < 9; i++) { // clotheslines in the village / fishing village yards
    const x = i < 6 ? rr(-118, -42) : rr(-166, -148), z = i < 6 ? rr(-112, -38) : rr(34, 122), ry = rnd() * 3.14;
    if (blockedAt(x, z, 2.6) || onRoad(x, z, 2)) continue;
    const B = S(x, z), c = Math.cos(ry), s = Math.sin(ry);
    for (const d of [-2.2, 2.2]) B.add(CYL8, mat4(x + d * c, 1.1, z + d * s, 0, 0, 0, 0.055, 2.2, 0.055), 0x9a7a56);
    B.add(BOX, mat4(x, 2.14, z, 0, -ry, 0, 4.4, 0.03, 0.03), 0xf4f4f0);
    for (let k = 0; k < 4; k++) { const d = -1.65 + k * 1.1; B.add(BOX, mat4(x + d * c, 1.72, z + d * s, 0, -ry, rr(-0.06, 0.06), 0.85, 0.8, 0.04), FLOWER_COLS[(rnd() * FLOWER_COLS.length) | 0]); }
  }
  // ---------- road wear: puddles, manholes, cracks (paint) ----------
  for (const [x0, z0, x1, z1] of ROADS) {
    const horiz = x1 - x0 > z1 - z0, c = horiz ? (z0 + z1) / 2 : (x0 + x1) / 2, a0 = horiz ? x0 : z0, a1 = horiz ? x1 : z1, half = horiz ? (z1 - z0) / 2 : (x1 - x0) / 2;
    for (let p = a0 + 6; p < a1 - 6; p += rr(16, 34)) {
      const o = rr(-half * 0.55, half * 0.55), x = horiz ? p : c + o, z = horiz ? c + o : p, r = rnd();
      if (r < 0.45) paint.add(PLANE, mat4(x, 0.085, z, 0, rnd() * 3, 0, rr(1.6, 3.2), 1, rr(1, 1.8)), 0x8fc8e8);       // puddle
      else if (r < 0.7) det.at(x, z).add(CYL10, mat4(x, 0.1, z, 0, 0, 0, 0.55, 0.03, 0.55), 0x4a4f57);               // manhole
      else paint.add(PLANE, mat4(x, 0.085, z, 0, rnd() * 3, 0, rr(1.4, 2.6), 1, 0.14), 0x4c505c);                    // crack
    }
  }
  // ---------- seagulls over the port and beach (static V shapes) ----------
  for (let i = 0; i < 22 * q; i++) {
    const x = rr(-170, 190), z = rr(60, 175), y = rr(17, 30), ry = rnd() * 6.28, B = T(x, z);
    for (const s of [-1, 1]) B.add(BOX, mat4(x + Math.cos(ry) * s * 0.55, y + 0.18, z + Math.sin(ry) * s * 0.55, 0, -ry, s * 0.5, 1.15, 0.05, 0.3), 0xffffff);
    B.add(BOX, mat4(x, y, z, 0, -ry, 0, 0.55, 0.16, 0.22), 0xf4f4f0);
  }
  mark('detail2');
  // ---------- meshes ----------
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  // thin paint lines alias at grazing angles on phones (no MSAA): when a pixel covers more ground than the line is wide,
  // fade the paint toward the asphalt colour so the far lines go soft grey instead of crawling/flowing while you move
  paintMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 fw = fwidth(vPW.xz); float px = max(max(fw.x, fw.y), 1e-4); float cov = clamp(0.3 / (3.0 * px), 0.0, 1.0); cov = cov * cov * (3.0 - 2.0 * cov); diffuseColor.rgb = mix(vec3(0.149, 0.162, 0.216), diffuseColor.rgb, cov); }');
  };
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
  const a = solid.build(scene, solidMat, 'deco-solid'), b = grass.build(scene, grassMat, 'deco-grass', lods), d1 = det.build(scene, solidMat, 'deco-det', lods), d2 = detG.build(scene, grassMat, 'deco-det', lods);
  const pm = paint.mesh(paintMat); if (pm) { pm.renderOrder = 1; scene.add(pm); }
  const fm = foam.mesh(foamMat); if (fm) scene.add(fm);
  stat.solidTris = Math.round(a.tris); stat.detTris = Math.round(d1.tris + d2.tris); stat.grassTris = Math.round(b.tris); stat.paintTris = Math.round(paint.tris); stat.meshes = a.calls + b.calls + d1.calls + d2.calls + (pm ? 1 : 0) + (fm ? 1 : 0);
  return stat;
}
