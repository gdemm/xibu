// 霓虹湾原创人物：用 Three.js 程序生成的正常比例卡通人（小头、长腿、大球鞋），蒙皮到 KayKit Rig_Medium 骨架上，
// 所以走、跑、持枪、开车、倒地等动画全部沿用。外形、配色、名字都是原创。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HUMAN_PROP = { head: 1.15, leg: 1.95, arm: 1.12, hip: 0.64, swing: 0.55, elbow: 0.6 };   // swing/elbow: 走跑时腿、小臂的摆幅比例   // hip: 两腿间距缩到原骨架的 64%   // 骨骼缩放：腿 ×2.2、手臂 ×1.3（以骨骼原点为轴），头不缩
const LEG = HUMAN_PROP.leg, ARM = HUMAN_PROP.arm;

// 配色：skin 皮肤 / top 卫衣 / top2 点缀 / bot 宽裤 / shoe 鞋 / sole 鞋底 / glove 手套 / helm 头盔 / visor 护目镜；pony 马尾
export const HUMANS = {
  h_marco: { name: '马科', skin: 0xd9a07a, top: 0x2f6dff, top2: 0xff4d6d, bot: 0x22305e, shoe: 0xffffff, sole: 0xb07aff, glove: 0x2a2a34, helm: 0xe9edf5, visor: 0x1a2440 },
  h_vera:  { name: '维拉', skin: 0xb9785a, top: 0xff5fae, top2: 0x2ad6c8, bot: 0x3a3a58, shoe: 0xfafafa, sole: 0xffd84a, glove: 0xffffff, helm: 0x2ad6c8, visor: 0x2a1840, hair: 0x241615, pony: true, f: true },
  h_p1: { skin: 0xf0c4a0, top: 0xffb03a, top2: 0x2f6dff, bot: 0x2f3a4a, shoe: 0x222230, sole: 0xffffff, glove: 0xffffff, helm: 0x2f3a4a, visor: 0x101820 },
  h_p2: { skin: 0x8a5a40, top: 0x7fe06a, top2: 0xffffff, bot: 0xe8dcc0, shoe: 0xff6a3a, sole: 0xffffff, glove: 0x1a6b3a, helm: 0xffffff, visor: 0x203020 },
  h_p3: { skin: 0xe8b090, top: 0x6ad0ff, top2: 0xff4fa3, bot: 0xffffff, shoe: 0x6ad0ff, sole: 0xffffff, glove: 0xff4fa3, helm: 0xffe14a, visor: 0x182040, hair: 0x6a3a20, pony: true, f: true },
  h_p4: { skin: 0x6a4030, top: 0xffe14a, top2: 0xff4d6d, bot: 0x30304a, shoe: 0xffffff, sole: 0x30304a, glove: 0x30304a, helm: 0xff4d6d, visor: 0x1a1020 },
  h_p5: { skin: 0xc68a62, top: 0xc46aff, top2: 0xffe14a, bot: 0x4a6a3a, shoe: 0xf0f0f0, sole: 0xc46aff, glove: 0xffe14a, helm: 0x2a2a34, visor: 0x3a2050 },
  h_cop: { name: '警察', skin: 0xd9a07a, top: 0x1f3a8a, top2: 0xffd84a, bot: 0x172446, shoe: 0x1a1a22, sole: 0x2a2a34, glove: 0x1a1a22, helm: 0x1f3a8a, visor: 0x0e1426 },
  h_cop2: { name: '警察', skin: 0x8a5a40, top: 0x1f3a8a, top2: 0xffd84a, bot: 0x172446, shoe: 0x1a1a22, sole: 0x2a2a34, glove: 0x1a1a22, helm: 0xffffff, visor: 0x0e1426, hair: 0x241615, pony: true, f: true },
  h_p6: { skin: 0xf3d0b5, top: 0xffffff, top2: 0xff4fa3, bot: 0xff8fb1, shoe: 0xffffff, sole: 0xff8fb1, glove: 0xff8fb1, helm: 0xb07aff, visor: 0x201830, hair: 0xb04a2a, pony: true, f: true },
};

const _c = new THREE.Color();
// one part: geometry already in bind space; per-vertex colour + bone weights from callbacks
function part(geo, color, bonesOf) {
  geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv');
  const n = geo.attributes.position.count, P = geo.attributes.position;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i);
    _c.set(typeof color === 'function' ? color(v) : color); col.set([_c.r, _c.g, _c.b], i * 3);
    const b = bonesOf(v); si.set([b[0], b[2] ?? 0, 0, 0], i * 4); sw.set([b[1] ?? 1, b[3] ?? 0, 0, 0], i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
const blend = (a, b, t) => { t = Math.min(1, Math.max(0, t)); return t <= 0 ? [a, 1] : t >= 1 ? [b, 1] : [a, 1 - t, b, t]; };
// add a sharp seam at y (two rings 2 mm apart) so a colour change does not smear across a long face
function cut(prof, y) { for (let i = 0; i < prof.length - 1; i++) { const [y0, r0] = prof[i], [y1, r1] = prof[i + 1]; if (y > y0 && y < y1) { const r = r0 + (r1 - r0) * (y - y0) / (y1 - y0); prof.splice(i + 1, 0, [y - 0.002, r], [y + 0.002, r]); return; } } }
// lathe tube along +Y from profile [[y, r], ...]; zs flattens front-back
function tube(prof, seg = 14, zs = 1) { const g = new THREE.LatheGeometry(prof.map(([y, r]) => new THREE.Vector2(Math.max(0.001, r), y)), seg); g.scale(1, 1, zs); return g; }
function ball(r, sx = 1, sy = 1, sz = 1, ws = 14, hs = 10, t0 = 0, tl = Math.PI) { const g = new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, t0, tl); g.scale(sx, sy, sz); return g; }
function box(w, h, d, r = 0) { const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2); if (r) { const P = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const k = 1 - r * (Math.abs(v.x / (w / 2)) * Math.abs(v.y / (h / 2)) * Math.abs(v.z / (d / 2))) ** 0.5 * 0.35; P.setXYZ(i, v.x * k, v.y * k, v.z * k); } } g.computeVertexNormals(); return g; }

// build the merged geometry for one look; B = bone index by name, J = bind-space joint positions
// 风格：潮玩公仔滑手 —— 圆头盔+护目镜+耳机、蓬松卫衣、宽松裤、厚底大球鞋、大手套
function buildGeo(D, B, J) {
  const out = [], f = !!D.f, P = (g, c, b) => out.push(part(g, c, b));
  const legTop = J.upperlegl.y, knee = J.lowerlegl.y, ankle = J.footl.y;
  const sY = legTop - (legTop + (legTop - ankle) * (LEG - 1)) / LEG;   // ground in bind space
  const dark = (c, k) => _c.set(c).multiplyScalar(k).getHex();
  // ---- baggy pants (upperleg/lowerleg blend at the knee), chunky sneakers on the foot bone ----
  for (const s of [1, -1]) {
    const x = s * J.upperlegl.x, ul = s > 0 ? B.upperlegl : B.upperlegr, ll = s > 0 ? B.lowerlegl : B.lowerlegr, ft = s > 0 ? B.footl : B.footr;
    const R = (r) => r / LEG;
    const prof = [[ankle - 0.012, R(0.02)], [ankle - 0.008, R(0.115)], [ankle + 0.02, R(0.118)], [knee - 0.05, R(0.125)], [knee + 0.02, R(0.128)], [legTop - 0.06, R(0.138)], [legTop + 0.03, R(0.14)], [legTop + 0.05, R(0.03)]];
    const g = tube(prof, 14); g.translate(x, 0, 0.006);
    P(g, (v) => v.y < ankle + 0.012 ? dark(D.bot, 0.8) : (Math.abs(v.y - (knee - 0.01)) < 0.006 ? dark(D.bot, 0.85) : D.bot), (v) => blend(ll, ul, (v.y - (knee - 0.015)) / 0.03));
    // sneaker upper, toe cap, thick sole, laces stripe
    const up = box(R(0.17), R(0.13), R(0.32), 1.4); up.translate(x, sY + R(0.11), R(0.045)); P(up, (v) => v.z > R(0.12) && v.y > sY + R(0.12) ? D.top2 : D.shoe, () => [ft, 1]);
    const toe = ball(R(0.088), 1, 0.7, 1, 12, 8); toe.translate(x, sY + R(0.085), R(0.17)); P(toe, D.shoe, () => [ft, 1]);
    const sl = box(R(0.185), R(0.06), R(0.37), 1.4); sl.translate(x, sY + R(0.03), R(0.05)); P(sl, (v) => v.y < sY + R(0.018) ? dark(D.sole, 0.7) : D.sole, () => [ft, 1]);
  }
  // ---- hips (unscaled hips bone): the top of the baggy pants + belt ----
  { const g = tube([[J.hips.y + 0.04, 0.03], [J.hips.y + 0.08, 0.15], [J.spine.y + 0.03, 0.165], [J.spine.y + 0.08, 0.17]], 18, 0.72);
    P(g, (v) => v.y > J.spine.y + 0.035 ? dark(D.bot, 0.7) : D.bot, () => [B.hips, 1]); }
  // ---- puffy hoodie: spine -> chest blend, a fat hem band, kangaroo pocket, zip stripe ----
  { const sy = J.spine.y, cy = J.chest.y, hy = J.head.y;
    const prof = [[sy - 0.04, 0.19], [sy + 0.03, 0.2], [sy + 0.06, 0.188], [cy - 0.1, 0.2], [cy + 0.02, 0.215], [J.upperarml.y + 0.01, 0.21], [hy - 0.05, 0.16], [hy - 0.01, 0.07]];
    cut(prof, sy + 0.045);
    const g = tube(prof, 20, 0.78);
    P(g, (v) => {
      if (v.y < sy + 0.045) return dark(D.top, 0.82);                           // ribbed hem
      return D.top;
    }, (v) => blend(B.spine, B.chest, (v.y - (sy + 0.16)) / 0.14));
    for (const s of [1, -1]) { const sh = ball(0.1, 1, 0.95, 0.95, 12, 10); sh.translate(s * (J.upperarml.x - 0.01), J.upperarml.y, 0); P(sh, D.top, () => [B.chest, 1]); }
    const pk = box(0.2, 0.1, 0.03, 1.2); pk.rotateX(-0.12); pk.translate(0, sy + 0.12, 0.17); P(pk, dark(D.top, 0.88), () => [B.spine, 1]);   // kangaroo pocket
    const zp = box(0.016, 0.16, 0.02); zp.rotateX(0.35); zp.translate(0, cy + 0.06, 0.17); P(zp, D.top2, () => [B.chest, 1]);   // zip
    // hood bunched behind the neck
    const hood = new THREE.TorusGeometry(0.11, 0.055, 8, 18); hood.rotateX(Math.PI / 2 - 0.35); hood.translate(0, hy - 0.02, -0.03); P(hood, dark(D.top, 0.92), () => [B.chest, 1]);
    // hoodie strings
    for (const s of [1, -1]) { const st = box(0.012, 0.09, 0.012); st.translate(s * 0.04, hy - 0.08, 0.17); P(st, D.top2, () => [B.chest, 1]); }
  }
  // ---- puffy sleeves along +/-X, cuffs, big gloves ----
  for (const s of [1, -1]) {
    const ua = s > 0 ? B.upperarml : B.upperarmr, la = s > 0 ? B.lowerarml : B.lowerarmr, hd = s > 0 ? B.handl : B.handr;
    const x0 = J.upperarml.x, el = J.lowerarml.x, wr = J.wristl.x, R = (r) => r / ARM, y = J.upperarml.y;
    const prof = [[x0 - 0.02, R(0.04)], [x0 + 0.01, R(0.095)], [el - 0.03, R(0.088)], [el + 0.02, R(0.085)], [wr - 0.06, R(0.08)], [wr - 0.03, R(0.075)], [wr - 0.01, R(0.07)], [wr, R(0.03)]];
    cut(prof, wr - 0.035);
    const g = tube(prof, 12); g.rotateZ(-s * Math.PI / 2); g.translate(0, y, -0.004);
    P(g, (v) => Math.abs(v.x) > wr - 0.035 ? dark(D.top, 0.82) : D.top, (v) => blend(ua, la, (Math.abs(v.x) - (el - 0.015)) / 0.03));
    const gl = box(R(0.15), R(0.16), R(0.12), 1.4); gl.translate(s * (J.handl.x + 0.015), y - 0.01, 0.005); P(gl, D.glove, () => [hd, 1]);
    const th = ball(R(0.04), 1, 1.3, 1, 8, 6); th.translate(s * (J.handl.x - 0.005), y + 0.01, R(0.07)); P(th, D.glove, () => [hd, 1]);
  }
  // ---- head: round helmet shell, goggles visor, headphone cups, a little face under the visor ----
  { const hy = J.head.y, hc = hy + 0.17;
    const nk = tube([[hy - 0.04, 0.06], [hy + 0.05, 0.055]], 10); P(nk, D.skin, () => [B.head, 1]);
    const face = ball(0.15, 0.95, 1.0, 0.95, 18, 14); face.translate(0, hc - 0.01, 0.015); P(face, D.skin, () => [B.head, 1]);
    // mouth + nose under the visor
    const mo = box(0.045, 0.01, 0.012); mo.translate(0, hc - 0.085, 0.145); P(mo, 0x5a2a2a, () => [B.head, 1]);
    const ns = ball(0.02, 1, 0.9, 1, 8, 6); ns.translate(0, hc - 0.045, 0.158); P(ns, dark(D.skin, 0.9), () => [B.head, 1]);
    // helmet: upper shell, slightly larger, with a centre ridge stripe
    const hm = ball(0.168, 1.0, 0.98, 1.02, 22, 14, 0, Math.PI * 0.52); hm.translate(0, hc + 0.0, -0.005);
    P(hm, D.helm, () => [B.head, 1]);
    const rim = new THREE.TorusGeometry(0.16, 0.014, 6, 24); rim.rotateX(Math.PI / 2); rim.translate(0, hc - 0.012, -0.005); P(rim, dark(D.helm, 0.75), () => [B.head, 1]);
    // goggles: wide dark lens with a bright frame
    const lens = box(0.25, 0.075, 0.06, 1.2); lens.translate(0, hc + 0.015, 0.135); P(lens, (v) => v.y > hc + 0.03 && v.x < -0.04 ? 0x5ad8ff : D.visor, () => [B.head, 1]);
    const fr = box(0.27, 0.095, 0.045, 1.2); fr.translate(0, hc + 0.015, 0.122); P(fr, D.top2, () => [B.head, 1]);
    // headphones: cups on both sides + band over the helmet
    for (const s of [1, -1]) { const c = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16); c.rotateZ(Math.PI / 2); c.translate(s * 0.165, hc - 0.02, 0); P(c, (v) => Math.abs(v.x) > 0.185 ? D.top2 : 0x2a2a34, () => [B.head, 1]); }
    const band = new THREE.TorusGeometry(0.175, 0.016, 6, 20, Math.PI); band.translate(0, hc - 0.02, 0); P(band, 0x2a2a34, () => [B.head, 1]);
    if (D.pony) { const p = tube([[0, 0.01], [0.03, 0.05], [0.15, 0.045], [0.24, 0.012]], 10); p.rotateX(Math.PI * 0.8); p.translate(0, hc + 0.02, -0.16); P(p, D.hair, () => [B.head, 1]); }
  }
  const g = mergeGeometries(out, false); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

// replace the loaded KayKit meshes in `sc` with the procedural body for look `id`
export function buildHuman(id, sc) {
  const D = HUMANS[id]; if (!D) return;
  sc.updateMatrixWorld(true);
  const old = []; sc.traverse(o => { if (o.isSkinnedMesh) old.push(o); });
  const ref = old[0]; const sk = ref.skeleton;
  const B = {}; sk.bones.forEach((b, i) => { B[b.name] = i; });
  for (const n of ['upperlegl', 'upperlegr']) sk.bones[B[n]].position.multiplyScalar(HUMAN_PROP.hip);
  sc.updateMatrixWorld(true); sk.calculateInverses();
  const inv = new THREE.Matrix4().copy(ref.matrixWorld).invert(), J = {};
  for (const b of sk.bones) J[b.name] = b.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  const geo = buildGeo(D, B, J);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat.name = 'HumanVC';
  const m = new THREE.SkinnedMesh(geo, mat); m.name = 'Human_' + id;
  m.position.copy(ref.position); m.quaternion.copy(ref.quaternion); m.scale.copy(ref.scale);
  ref.parent.add(m); m.bind(sk, ref.bindMatrix);
  const rig = []; sc.traverse(o => { if (o.isMesh && o !== m) rig.push(o); });   // 原模型的蒙皮和挂件（雪茄等）全部拿掉
  for (const o of rig) o.parent.remove(o);
}
