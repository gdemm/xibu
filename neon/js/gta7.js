// 2026-11-26 自由模式第五批（全部原创，只借玩法）:
//  1. 昼夜循环 + 动态天气（正午→黄昏→霓虹夜→粉色清晨，夜里常下雨）
//  2. 主线剧情三章（船长莉娜：码头来客 / 仓库账本 / 午夜环线），对话框
//  3. 潜入：货场看守带视野扇区，被看见进度条满就暴露
//  4. 改装铺（原喷漆店）：六种涂装、引擎三级、氮气套件 —— 手机「改装」
//  5. 氮气：情境按钮「氮气」/ 键盘 N
//  6. 收集品：全城 20 枚霓虹贝壳，每 5 枚给奖励
import * as THREE from 'three';
import { addCash, refreshWantedHud } from './wanted.js';
import { createSoldier, animateSoldier } from './critter.js';
import { PED_LOOKS } from './pedmodels.js';
import { wxState, wxSetKind, WEATHERS } from './weather.js';
import { repaintCar } from './vehicles.js';

const $ = (id) => document.getElementById(id);
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const KEY = 'neon_g7';
function load() { const d = { ch: 0, shells: [], eng: 0, nos: false, best: 0 }; try { return Object.assign(d, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return d; } }
function save(S) { try { localStorage.setItem(KEY, JSON.stringify(S.sv)); } catch (e) {} }
function nodeNear(map, x, z) {
  let best = null, bd = 1e9;
  for (const n of map.nodes || []) { if (!n.n?.length || n.inside) continue; const d = (n.p.x - x) ** 2 + (n.p.z - z) ** 2; if (d < bd) { bd = d; best = n.p; } }
  return best ? { x: best.x, z: best.z } : { x, z };
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function npcModel(look) {
  try { const g = createSoldier('player', { char: look[0], look: look[1], hat: 'none' }); return g; }
  catch (e) { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.6, 0.35), new THREE.MeshLambertMaterial({ color: 0x2a6cff })); b.position.y = 0.8; g.add(b); g.userData.box = true; return g; }
}
function walkAnim(m, dt, moving, yaw) {
  if (m.userData.box) return;
  animateSoldier(m, Math.min(dt, 0.1), { moveX: moving ? Math.sin(yaw) : 0, moveZ: moving ? Math.cos(yaw) : 0, speed: moving ? 2.2 : 0, yaw, wep: 'none', cheer: false, firing: false, crouch: false, aim: false, pitch: 0, reload: -1, ground: true, vy: 0 });
}
function ringMark(S, scene, x, z, color, r = 2) {
  const g = new THREE.RingGeometry(r * 0.78, r, 28); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false })); m.position.set(x, 0.08, z); scene.add(m); S.objs.push(m); return m;
}
function beam(S, scene, x, z, color) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 50, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, 25, z); scene.add(m); S.objs.push(m); return m;
}
function drop(S, scene, o) { if (!o) return; scene.remove(o); const i = S.objs.indexOf(o); if (i >= 0) S.objs.splice(i, 1); }

// ================= 1. 昼夜 + 天气 =================
const CYCLE = ['noon', 'dusk', 'night', 'dawn'];
const PHASE_NAME = { noon: '正午', dusk: '黄昏', night: '霓虹夜', dawn: '粉色清晨' };
const PHASE_LEN = 150, BLEND = 30;
const GREY = new THREE.Color(0x8a94a4), FOGW = new THREE.Color(0xd4dae2), NIGHTRAIN = new THREE.Color(0x3a3a5a);
const WXP = { clear: { dark: 1, sunK: 1, amt: 0, near: 1, far: 1 }, rain: { dark: 0.72, sunK: 0.5, amt: 0.45, near: 0.6, far: 0.78 },
  storm: { dark: 0.5, sunK: 0.35, amt: 0.65, near: 0.6, far: 0.62 }, fog: { dark: 0.85, sunK: 0.68, amt: 0.6, near: 0, far: 0.42 } };
const _a = new THREE.Color(), _b = new THREE.Color(), _c = new THREE.Color();
function lerpHex(out, h1, h2, k) { return out.setHex(h1).lerp(_c.setHex(h2), k); }
function setupSky(G, S) {
  const E = G.env; if (!E?.mia) return;
  let i = CYCLE.indexOf(E.start); if (i < 0) i = 0;
  const wx = wxState();
  S.sky = { i, t: 0, wx: wx?.kind || 'clear', s: wx && wx.kind !== 'clear' ? 1 : 0, want: wx?.kind || 'clear', rainA: null, lastMsg: '' };
}
function nextWeather(phase) {
  const r = Math.random();
  if (phase === 'night') return r < 0.4 ? 'rain' : r < 0.6 ? 'storm' : 'clear';
  if (phase === 'dawn') return r < 0.3 ? 'fog' : r < 0.45 ? 'rain' : 'clear';
  return r < 0.72 ? 'clear' : r < 0.9 ? 'rain' : 'fog';
}
function updateSky(G, dt, h) {
  const S = G.g7, K = S.sky, E = G.env; if (!K || !E) return;
  K.t += dt * (S.timeScale || 1);
  if (K.t >= PHASE_LEN) {
    K.t -= PHASE_LEN; K.i = (K.i + 1) % 4; const ph = CYCLE[K.i];
    if (!S.lockWx) K.want = nextWeather(ph);
    h.HUD.centerMsg(`${PHASE_NAME[ph]}${K.want !== 'clear' ? ' · ' + WEATHERS[K.want] : ''}`, 1800);
  }
  // weather strength: fade the old kind out, swap, fade the new one in (20 s each way)
  if (K.want !== K.wx) { K.s = Math.max(0, K.s - dt / 10); if (K.s <= 0) { K.wx = K.want; wxSetKind(K.wx); K.rainA = null; } }
  else if (K.wx !== 'clear') K.s = Math.min(1, K.s + dt / 20); else K.s = 0;
  const A = E.pals[CYCLE[K.i]], B = E.pals[CYCLE[(K.i + 1) % 4]];
  let k = K.t > PHASE_LEN - BLEND ? (K.t - (PHASE_LEN - BLEND)) / BLEND : 0; k = k * k * (3 - 2 * k);
  const P = WXP[K.wx] || WXP.clear, s = K.s, dark = 1 - (1 - P.dark) * s, amt = P.amt * s, mixTo = K.wx === 'fog' ? FOGW : GREY;
  const hemi = E.hemi, sun = E.sun, W = wxState();
  lerpHex(hemi.color, A.hs, B.hs, k); lerpHex(hemi.groundColor, A.hg, B.hg, k);
  lerpHex(sun.color, A.sun, B.sun, k); sun.position.y = A.sy + (B.sy - A.sy) * k;
  const hi = (A.hi + (B.hi - A.hi) * k) * dark, si = (A.si + (B.si - A.si) * k) * (1 - (1 - P.sunK) * s);
  if (W) { W.hi = hi; W.si = si; } if (!(W?.flash > 0)) { hemi.intensity = hi; sun.intensity = si; }
  const sc = h.scene;
  if (sc.fog) { lerpHex(sc.fog.color, A.fog, B.fog, k).lerp(mixTo, amt);
    sc.fog.near = E.near * (1 - (1 - P.near) * s) + (K.wx === 'fog' ? 6 * s : 0); sc.fog.far = E.far * (1 - (1 - P.far) * s); }
  const u = G.sky?.material?.uniforms;
  if (u) for (const key of ['top', 'mid', 'bot']) lerpHex(u[key].value, A.sky[key], B.sky[key], k).lerp(mixTo, key === 'top' ? amt * 0.9 : amt);
  if (sc.background?.isColor) lerpHex(sc.background, A.sky.mid, B.sky.mid, k).lerp(mixTo, amt);
  const cl = G.sky?.userData?.clouds; if (cl?.length) { const m = cl[0].material; lerpHex(m.color, A.sky.cloud, B.sky.cloud, k).lerp(GREY, amt * 0.8); if (m.emissive) lerpHex(m.emissive, A.sky.cloudE, B.sky.cloudE, k).lerp(GREY, amt * 0.8); }
  const sea = sc.userData.sea; if (sea) lerpHex(sea.material.color, A.sea, B.sea, k);
  if (W?.rain) { const ua = W.rain.material.uniforms.a; if (K.rainA == null) K.rainA = ua.value; ua.value = K.rainA * s; }
}
export function g7Clock(G) { const K = G.g7?.sky; if (!K) return ''; const mins = ((K.i * PHASE_LEN + K.t) / (PHASE_LEN * 4)) * 1440 + 12 * 60; const m = Math.floor(mins) % 1440; return `${String((m / 60) | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }

// ================= 2/3. 主线 + 潜入 =================
const CH = [
  { name: '第一章 · 码头来客', pay: 1500, desc: '船长莉娜刚靠岸，要你开车送她去城里赴约（限时）' },
  { name: '第二章 · 仓库账本', pay: 3000, desc: '潜进货场偷出走私账本：避开看守的视野光扇，蹲下更难被发现' },
  { name: '第三章 · 午夜环线', pay: 5000, desc: '和码头车队赛一圈环城检查点，跑赢他们的成绩' },
];
const TALK = [
  [['莉娜', '你就是新来的司机？我叫莉娜，跑船的。'], ['莉娜', '城里有人约我谈生意，迟到他就走了。'], ['你', '上车吧，系好安全带。']],
  [['莉娜', '那个约我的人是骗子，他在南边货场藏了一本账。'], ['莉娜', '账本上全是码头的走私记录，拿到它我们就安全了。'], ['莉娜', '看守的手电光照到你就完了。蹲着走，躲在货箱后面。']],
  [['莉娜', '账本到手，码头车队急了，要跟你赛一圈。'], ['莉娜', '赢了，他们以后不敢再找我们麻烦。'], ['你', '那就开快点。']],
];
const DONE = [[['莉娜', '准时！这是车费，以后有活还找你。']], [['莉娜', '漂亮，账本我收下了。']], [['莉娜', '车队认输了。这座城，现在是我们的。']]];

function dialog(G, lines, done) {
  let d = $('g7Talk'); if (d) d.remove();
  d = document.createElement('div'); d.id = 'g7Talk';
  d.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:72;width:min(560px,80vw);background:rgba(10,8,24,.9);border:2px solid #6ad1ff;border-radius:14px;padding:10px 14px 8px;color:#fff;font:15px system-ui;cursor:pointer';
  let i = 0;
  const show = () => { const [who, t] = lines[i]; d.innerHTML = `<b style="color:${who === '你' ? '#ffd24a' : '#6ad1ff'}">${who}</b><div style="margin:4px 0 2px">${t}</div><div style="text-align:right;font-size:11px;opacity:.6">点一下继续 ${i + 1}/${lines.length}</div>`; };
  ['pointerdown', 'touchstart'].forEach(ev => d.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
  d.addEventListener('click', (e) => { e.stopPropagation(); i++; if (i >= lines.length) { d.remove(); G.g7 && (G.g7.talking = false); done?.(); } else show(); });
  show(); document.body.appendChild(d); if (G.g7) G.g7.talking = true;
}
function storyInfo(G) { const st = G.g7?.story; return st ? { name: CH[st.ch].name, txt: st.txt, tgt: st.tgt } : null; }
export { storyInfo as g7StoryInfo };

export function g7StartStory(G, h, ch) {
  const S = G.g7; if (!S || S.story || G.g6?.heist || G.life?.job) return false;
  ch = ch ?? S.sv.ch; if (ch >= CH.length) return false;
  const scene = h.scene;
  const lina = npcModel(PED_LOOKS[1] || ['Protagonist_B', '']); lina.position.set(S.lina.x, 0, S.lina.z); lina.rotation.y = Math.PI; scene.add(lina); S.objs.push(lina);
  S.story = { ch, stage: 'meet', t: 0, lina, tgt: { x: S.lina.x, z: S.lina.z }, txt: '去码头找莉娜（看 GPS）', ring: ringMark(S, scene, S.lina.x, S.lina.z, 0x6ad1ff), beam: beam(S, scene, S.lina.x, S.lina.z, 0x6ad1ff) };
  h.HUD.centerMsg('主线：' + CH[ch].name, 1800); return true;
}
export function g7QuitStory(G, h, ok) {
  const S = G.g7, st = S?.story; if (!st) return;
  const sc = h.scene;
  for (const o of [st.lina, st.ring, st.beam, st.ledger, ...(st.cps || []).map(c => c.ring), ...(st.cps || []).map(c => c.beam)]) drop(S, sc, o);
  if (st.yard) removeYard(G, h, st.yard);
  S.story = null; $('g7Talk')?.remove(); S.talking = false;
  const gp = $('gpsTag'); if (gp) gp.style.display = 'none';
  if (!ok) h.HUD.centerMsg(st.failMsg || '主线任务失败 · 手机「剧情」里重试', 2000);
}
function finishChapter(G, h) {
  const S = G.g7, st = S.story; st.stage = 'end'; st.txt = '和莉娜说话';
  dialog(G, DONE[st.ch], () => { addCash(G, CH[st.ch].pay); h.HUD.centerMsg(`${CH[st.ch].name} 完成 · +${money(CH[st.ch].pay)}`, 2400);
    S.sv.ch = Math.max(S.sv.ch, st.ch + 1); save(S); import('./gta6.js').then(m => m.g6Event?.(G, 'heist')); g7QuitStory(G, h, true); });
}
function follow(m, tx, tz, dt, run = 5) {
  const dx = tx - m.position.x, dz = tz - m.position.z, d = Math.hypot(dx, dz);
  if (d > 14) m.position.set(tx, 0, tz); else if (d > 0.4) { const s = Math.min(d, run * dt) / d; m.position.x += dx * s; m.position.z += dz * s; }
  const mv = d > 0.6, y = mv ? Math.atan2(dx, dz) : m.rotation.y; m.rotation.set(0, y, 0); walkAnim(m, dt, mv, y);
}
// ----- yard (chapter 2) -----
function buildYard(G, h, c) {
  const scene = h.scene, map = G.map, Y = { objs: [], solids: [], crates: [], guards: [], c };
  const mat = new THREE.MeshLambertMaterial({ color: 0x8a5a2c }), mat2 = new THREE.MeshLambertMaterial({ color: 0x2c6a8a });
  const r = rng(77);
  // crates: two rings of cover around the ledger
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + r() * 0.3, rad = i % 2 ? 7 : 13, w = 1.8 + r() * 1.2, d = 1.8 + r() * 0.8, hgt = 1.6 + r() * 0.8;
    const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), i % 3 ? mat : mat2); m.position.set(x, hgt / 2, z); m.rotation.y = 0; scene.add(m); Y.objs.push(m);
    const b = new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, hgt, z + d / 2)); map.solids.push(b); Y.solids.push(b); Y.crates.push(b);
  }
  // fence posts (visual)
  const pm = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 });
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; if (i === 0 || i === 1) continue; const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 0.12), pm); p.position.set(c.x + Math.cos(a) * 19, 0.65, c.z + Math.sin(a) * 19); scene.add(p); Y.objs.push(p); }
  // guards
  const routes = [[[-10, -10], [10, -10]], [[10, 10], [-10, 10]], [[-16, 2], [-16, -8]]];
  for (let i = 0; i < 3; i++) {
    const g = npcModel(PED_LOOKS[5] || ['Survivalist', '']); const [a, b] = routes[i];
    g.position.set(c.x + a[0], 0, c.z + a[1]); scene.add(g); Y.objs.push(g);
    // flashlight wedge: a translucent slice (0 → 1.3 m tall) so it reads from the low third-person camera
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.3, 14, 1, false, -0.6, 1.2).translate(0, 0.65, 0), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    cone.renderOrder = 3; scene.add(cone); Y.objs.push(cone);
    Y.guards.push({ m: g, cone, pts: [{ x: c.x + a[0], z: c.z + a[1] }, { x: c.x + b[0], z: c.z + b[1] }], k: 1, wait: 0, yaw: 0 });
  }
  return Y;
}
function removeYard(G, h, Y) {
  for (const o of Y.objs) h.scene.remove(o);
  for (const b of Y.solids) { const i = G.map.solids.indexOf(b); if (i >= 0) G.map.solids.splice(i, 1); }
}
function segBox(ax, az, bx, bz, b) {   // 2D segment vs box (slab test)
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, b.min.x, b.max.x], [az, dz, b.min.z, b.max.z]]) {
    if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return false; continue; }
    let u = (lo - p) / d, v = (hi - p) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false;
  }
  return true;
}
function updateYard(G, dt, h, st) {
  const Y = st.yard, p = G.player, crouch = !!p.crouch; let seen = 0;
  for (const g of Y.guards) {
    const T = g.pts[g.k], dx = T.x - g.m.position.x, dz = T.z - g.m.position.z, d = Math.hypot(dx, dz);
    if (g.wait > 0) { g.wait -= dt; g.yaw += Math.sin(G.now * 1.5) * dt * 1.2; walkAnim(g.m, dt, false, g.yaw); }
    else if (d < 0.3) { g.k = 1 - g.k; g.wait = 2; }
    else { const s = Math.min(d, 1.7 * dt) / d; g.m.position.x += dx * s; g.m.position.z += dz * s; g.yaw = Math.atan2(dx, dz); walkAnim(g.m, dt, true, g.yaw); }
    g.m.rotation.set(0, g.yaw, 0);
    const range = crouch ? 6 : 10.5;
    g.cone.position.x = g.m.position.x; g.cone.position.z = g.m.position.z; g.cone.scale.set(range, 1, range); g.cone.rotation.y = g.yaw;
    // can he see the player?
    const px = p.pos.x - g.m.position.x, pz = p.pos.z - g.m.position.z, pd = Math.hypot(px, pz);
    let hit = false;
    if (pd < range && p.alive) { let a = Math.atan2(px, pz) - g.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) < 0.6 && !Y.crates.some(b => segBox(g.m.position.x, g.m.position.z, p.pos.x, p.pos.z, b))) hit = true; }
    if (pd < 1.6) hit = true;
    g.cone.material.color.setHex(hit ? 0xff2a2a : 0xffb020);
    if (hit) seen = Math.max(seen, 1.7 - pd / range);
  }
  st.det = Math.max(0, Math.min(1, (st.det || 0) + (seen ? seen * dt * 0.9 : -dt * 0.35)));
  return st.det;
}
function updateStory(G, dt, h) {
  const S = G.g7, st = S.story; if (!st) return;
  const p = G.player, car = h.inCar?.(), here = car ? car.pos : p.pos;
  st.t += dt;
  if (!p.alive) { st.failMsg = '你倒下了 · 主线失败'; return g7QuitStory(G, h, false); }
  const d = Math.hypot(here.x - st.tgt.x, here.z - st.tgt.z);
  if (st.stage === 'meet') {
    if (d < 3.2 && !S.talking) { st.stage = 'talk'; st.txt = '和莉娜说话'; dialog(G, TALK[st.ch], () => beginChapter(G, h)); }
  } else if (st.ch === 0 && st.stage === 'ride') {
    st.left -= dt; const L = st.lina;
    if (!car) { L.visible = true; const y = p.yaw || 0; follow(L, p.pos.x + Math.cos(y) * 1.6, p.pos.z - Math.sin(y) * 1.6, dt); st.txt = `上车，带莉娜去约定地点 · 剩 ${Math.ceil(st.left)} 秒`; }
    else { L.visible = false; L.position.set(car.pos.x, 0, car.pos.z); st.txt = `送莉娜到约定地点 · 剩 ${Math.ceil(st.left)} 秒`; }
    if (st.left <= 0) { st.failMsg = '迟到了，对方走了 · 主线失败'; return g7QuitStory(G, h, false); }
    if (d < 6 && car) { drop(S, h.scene, st.beam); drop(S, h.scene, st.ring); L.visible = true; L.position.set(here.x + 2, 0, here.z); finishChapter(G, h); }
  } else if (st.ch === 1 && (st.stage === 'sneak' || st.stage === 'out')) {
    const Y = st.yard, yd = Math.hypot(p.pos.x - Y.c.x, p.pos.z - Y.c.z);
    if (car && yd < 30) { st.txt = '下车，步行潜入货场'; }
    const det = yd < 26 && !car ? updateYard(G, dt, h, st) : (st.det = Math.max(0, (st.det || 0) - dt * 0.5));
    if (det >= 1) { st.failMsg = '被看守发现了！主线失败'; import('./freeroam.js').then(m => m.crime(G, h, 2, '闯入货场', { x: p.pos.x, z: p.pos.z }, true)); return g7QuitStory(G, h, false); }
    const dm = det > 0.02 ? ` · 被发现 ${Math.round(det * 100)}%` : '';
    if (st.stage === 'sneak') {
      const ld = Math.hypot(p.pos.x - Y.c.x, p.pos.z - Y.c.z);
      if (ld < 1.8 && !car) { st.hold += dt; st.txt = `拿账本中 ${Math.min(100, Math.round(st.hold / 2 * 100))}%${dm}`;
        if (st.hold >= 2) { st.stage = 'out'; drop(S, h.scene, st.ledger); st.ledger = null; h.HUD.centerMsg('账本到手！悄悄离开货场', 1800); } }
      else { st.hold = 0; if (!car || yd >= 30) st.txt = (yd < 26 ? '摸到中间拿账本（蹲下更安全）' : '去货场') + dm; }
      if (st.ledger) st.ledger.rotation.y += dt * 2;
    } else {
      st.txt = '离开货场（出了围栏就安全）' + dm;
      if (yd > 24) { st.stage = 'back'; removeYard(G, h, Y); st.yard = null; st.tgt = { x: S.lina.x, z: S.lina.z }; st.ring = ringMark(S, h.scene, st.tgt.x, st.tgt.z, 0x6ad1ff); st.beam = beam(S, h.scene, st.tgt.x, st.tgt.z, 0x6ad1ff); h.HUD.centerMsg('甩开了！把账本带回码头', 1800); }
    }
  } else if (st.ch === 1 && st.stage === 'back') {
    st.txt = '把账本带回码头给莉娜';
    if (d < 3.5) { drop(S, h.scene, st.beam); drop(S, h.scene, st.ring); finishChapter(G, h); }
  } else if (st.ch === 2 && st.stage === 'race') {
    if (st.count > 0) { st.count -= dt; st.txt = car ? `准备… ${Math.ceil(st.count)}` : '先上车，到起点'; if (!car) st.count = 3.99; else h.HUD.centerMsg(st.count > 0 ? String(Math.ceil(st.count)) : '出发！', 400); return; }
    st.left -= dt; const cp = st.cps[st.k];
    st.txt = `检查点 ${st.k + 1}/${st.cps.length} · 剩 ${st.left.toFixed(1)} 秒（车队成绩 ${st.rival.toFixed(1)} 秒）`;
    if (st.left <= 0) { st.failMsg = '没跑赢车队 · 主线失败'; return g7QuitStory(G, h, false); }
    if (Math.hypot(here.x - cp.x, here.z - cp.z) < 8) {
      drop(S, h.scene, cp.ring); drop(S, h.scene, cp.beam); st.k++; h.sfx?.reload?.();
      if (st.k >= st.cps.length) { const tt = st.rival - st.left; S.sv.best = S.sv.best ? Math.min(S.sv.best, tt) : tt; save(S); h.HUD.centerMsg(`冲线！用时 ${tt.toFixed(1)} 秒`, 2000); st.tgt = { x: here.x, z: here.z }; st.lina.position.set(here.x + 3, 0, here.z); st.lina.visible = true; finishChapter(G, h); }
      else { const n = st.cps[st.k]; st.tgt = { x: n.x, z: n.z }; n.ring.material.opacity = 0.9; n.beam.visible = true; }
    }
  }
  if (st.lina.visible && st.stage !== 'ride') walkAnim(st.lina, dt, false, st.lina.rotation.y);
  const gp = $('gpsTag'); if (gp) { gp.style.display = 'block'; gp.textContent = `📍 ${CH[st.ch].name}：${st.txt} · ${Math.round(Math.hypot(here.x - st.tgt.x, here.z - st.tgt.z))} 米`; }
}
function beginChapter(G, h) {
  const S = G.g7, st = S.story; if (!st) return; const scene = h.scene, map = G.map, B = map.bounds;
  drop(S, scene, st.ring); drop(S, scene, st.beam); st.ring = st.beam = null;
  if (st.ch === 0) {
    let best = null, bd = 0; for (let i = 0; i < 30; i++) { const c = nodeNear(map, B.minX + (B.maxX - B.minX) * Math.random(), B.minZ + (B.maxZ - B.minZ) * Math.random()); const dd = Math.hypot(c.x - S.lina.x, c.z - S.lina.z); if (dd > bd && dd < 260) { bd = dd; best = c; } }
    st.tgt = best; st.ring = ringMark(S, scene, best.x, best.z, 0xffd24a, 3); st.beam = beam(S, scene, best.x, best.z, 0xffd24a);
    st.left = Math.round(bd / 9 + 35); st.stage = 'ride'; h.HUD.centerMsg(`限时 ${st.left} 秒，找辆车送莉娜！`, 2000);
  } else if (st.ch === 1) {
    st.yard = buildYard(G, h, S.yardAt); st.tgt = { x: S.yardAt.x, z: S.yardAt.z }; st.stage = 'sneak'; st.hold = 0; st.det = 0;
    const lg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.7), new THREE.MeshBasicMaterial({ color: 0xffe066 })); lg.position.set(S.yardAt.x, 1.0, S.yardAt.z); scene.add(lg); S.objs.push(lg); st.ledger = lg;
    st.lina.visible = true; h.HUD.centerMsg('去南边货场，拿到中间的账本', 2000);
  } else {
    const cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2, rx = (B.maxX - B.minX) * 0.36, rz = (B.maxZ - B.minZ) * 0.36;
    const a0 = Math.atan2(S.lina.z - cz, S.lina.x - cx); st.cps = []; let dist = 0, px = S.lina.x, pz = S.lina.z;
    for (let i = 1; i <= 7; i++) { const a = a0 + i / 7 * Math.PI * 2, c = i === 7 ? { x: S.lina.x, z: S.lina.z } : nodeNear(map, cx + Math.cos(a) * rx, cz + Math.sin(a) * rz);
      dist += Math.hypot(c.x - px, c.z - pz); px = c.x; pz = c.z;
      const ring = ringMark(S, scene, c.x, c.z, 0xff2bd6, 5); ring.material.opacity = i === 1 ? 0.9 : 0.25; const bm = beam(S, scene, c.x, c.z, 0xff2bd6); bm.visible = i === 1;
      st.cps.push({ x: c.x, z: c.z, ring, beam: bm }); }
    st.rival = Math.round(dist * 1.35 / 22 + 12); st.left = st.rival; st.k = 0; st.count = 3.99; st.tgt = { x: st.cps[0].x, z: st.cps[0].z }; st.stage = 'race';
    h.HUD.centerMsg(`车队成绩 ${st.rival} 秒 · 上车准备`, 2000);
  }
}

// ================= 4/5. 改装 + 氮气 =================
const PAINTS = [['霓虹粉', 0xff3fb4], ['薄荷绿', 0x3fe0a8], ['日落橙', 0xff8a3c], ['深海蓝', 0x2a5cff], ['珍珠白', 0xf2f0ea], ['哑光黑', 0x2a2a30]];
const ENG = [[0, 1], [1500, 1.12], [4000, 1.24], [8000, 1.38]];
const NOS_PRICE = 2500;
function atShop(G, h) { const F = G.freeState, car = h.inCar?.(); return !!(F?.spray && car && !car.T.water && !car.T.fly && Math.hypot(car.pos.x - F.spray.x, car.pos.z - F.spray.z) < 5); }
function pay(G, h, n) { const W = G.wanted; if (!W || W.cash < n) { h.HUD.centerMsg(`现金不够：需要 ${money(n)}`, 1400); return false; } W.cash -= n; refreshWantedHud(G); return true; }
export function g7Nos(G) {
  const S = G.g7, N = S?.nos; if (!S || !S.sv.nos || !S.h) return;
  const car = S.h.inCar?.(); if (!car || car.T.water || car.T.fly) return;
  if (N.on > 0) return; if (N.tank < 0.3) { S.h.HUD.centerMsg('氮气还在充', 700); return; }
  N.on = Math.min(3, N.tank * 3); N.tank = 0; S.h.sfx?.reload?.();
}
function updateNos(G, dt, h) {
  const S = G.g7, N = S.nos, car = h.inCar?.(), ok = car && !car.T.water && !car.T.fly;
  if (S.lastCar && S.lastCar !== car) { S.lastCar.nos = false; S.lastCar.tuneM = 1; }
  S.lastCar = ok ? car : null;
  if (ok) car.tuneM = ENG[S.sv.eng][1];
  if (N.on > 0) { N.on -= dt; if (!ok) N.on = 0; }
  else N.tank = Math.min(1, N.tank + dt / 12);
  if (ok) car.nos = N.on > 0;
  const b = $('bNos'); if (b) { const show = ok && S.sv.nos && G.player?.alive; b.classList.toggle('hidden', !show); if (show) { const t = N.on > 0 ? '喷射中' : `氮气<br>${Math.round(N.tank * 100)}%`; if (b._t !== t) { b.innerHTML = t; b._t = t; } b.classList.toggle('on', N.on > 0); } }
  // flame
  const f = S.flame; f.visible = ok && N.on > 0;
  if (f.visible) { const y = car.yaw, L = car.T.len + 0.15; f.position.set(car.pos.x + Math.sin(y) * L, 0.55 + (car.alt || 0), car.pos.z + Math.cos(y) * L); f.rotation.set(0, y, 0); f.scale.z = 0.8 + Math.random() * 0.5; }
  // shop hint
  const at = atShop(G, h); if (at && !S.shopIn) h.HUD.centerMsg('改装铺 · 打开手机「改装」', 1800); S.shopIn = at;
}

// ================= 6. 霓虹贝壳 =================
const SHELLS = 20;
function setupShells(G, S, scene) {
  const map = G.map, nodes = (map.nodes || []).filter(n => n.n?.length && !n.inside), r = rng(20261126), pts = [];
  for (let t = 0; pts.length < SHELLS && t < 4000; t++) { const n = nodes[(r() * nodes.length) | 0]; if (!n) break; if (pts.every(q => Math.hypot(q.x - n.p.x, q.z - n.p.z) > 35)) pts.push({ x: n.p.x + (r() - 0.5) * 3, z: n.p.z + (r() - 0.5) * 3 }); }
  S.shells = pts;
  const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0xff5ad6 }), pts.length);
  im.frustumCulled = false; scene.add(im); S.objs.push(im); S.shellMesh = im;
  const halo = new THREE.InstancedMesh(new THREE.RingGeometry(0.55, 0.75, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6af0ff, transparent: true, opacity: 0.7, depthWrite: false }), pts.length);
  halo.frustumCulled = false; scene.add(halo); S.objs.push(halo); S.shellHalo = halo;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
function updateShells(G, dt, h, here) {
  const S = G.g7, got = S.sv.shells, t = G.now;
  for (let i = 0; i < S.shells.length; i++) {
    const c = S.shells[i], has = got.includes(i);
    if (!has && Math.hypot(here.x - c.x, here.z - c.z) < 2.6) {
      got.push(i); save(S); const n = got.length; h.sfx?.reload?.();
      let msg = `霓虹贝壳 ${n}/${S.shells.length}`;
      if (n === S.shells.length) { addCash(G, 10000); msg += ' · 全部集齐！+$10,000'; } else if (n % 5 === 0) { addCash(G, 1000); msg += ' · 奖励 +$1,000'; }
      h.HUD.centerMsg(msg, 1800);
    }
    _s.setScalar(got.includes(i) ? 0 : 1);
    _p.set(c.x, 1.1 + Math.sin(t * 2 + i) * 0.2, c.z); _q.setFromEuler(_e.set(0, t * 1.8 + i, 0)); S.shellMesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    _p.y = 0.1; _q.identity(); S.shellHalo.setMatrixAt(i, _m.compose(_p, _q, _s));
  }
  S.shellMesh.instanceMatrix.needsUpdate = true; S.shellHalo.instanceMatrix.needsUpdate = true;
}

// ================= wiring =================
export function cleanupG7(G, scene) {
  const S = G.g7; if (!S) return;
  if (S.story) { if (S.story.yard) removeYard(G, { scene }, S.story.yard); }
  for (const o of S.objs) scene.remove(o);
  $('g7Talk')?.remove(); const b = $('bNos'); if (b) b.classList.add('hidden');
  if (S.lastCar) { S.lastCar.nos = false; S.lastCar.tuneM = 1; }
  G.onNos = null; G.g7 = null;
}
export function setupG7(G, h) {
  const scene = h.scene, map = G.map, B = map.bounds;
  cleanupG7(G, scene);
  const S = G.g7 = { objs: [], sv: load(), story: null, nos: { tank: 1, on: 0 }, h, talking: false };
  const W = B.maxX - B.minX, D = B.maxZ - B.minZ;
  S.lina = nodeNear(map, B.minX + W * 0.92, B.minZ + D * 0.55);
  S.yardAt = nodeNear(map, B.minX + W * 0.45, B.minZ + D * 0.93);
  S.linaMark = ringMark(S, scene, S.lina.x, S.lina.z, 0x6ad1ff, 1.6);
  S.flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.3, 10).rotateX(Math.PI / 2).translate(0, 0, 0.65), new THREE.MeshBasicMaterial({ color: 0x5ad0ff, transparent: true, opacity: 0.85, depthWrite: false }));
  S.flame.visible = false; scene.add(S.flame); S.objs.push(S.flame);
  setupSky(G, S); setupShells(G, S, scene);
  G.onNos = () => g7Nos(G);
}
export function updateG7(G, dt, h) {
  const S = G.g7; if (!S) return; S.h = h;
  updateSky(G, dt, h);
  const p = G.player, car = h.inCar?.(), here = car ? car.pos : p.pos;
  if (p?.alive) updateShells(G, dt, h, here);
  updateNos(G, dt, h);
  updateStory(G, dt, h);
  S.linaMark.visible = !S.story && S.sv.ch < CH.length;
}
export function g7PhoneTab(G, tab) {
  const S = G.g7; if (!S) return null;
  if (tab === 'story') {
    const st = S.story, K = S.sky;
    return `<div class="phPost"><b>🕗 ${g7Clock(G)} · ${K ? PHASE_NAME[CYCLE[K.i]] : ''} · ${WEATHERS[K?.wx || 'clear']}</b><p>天色每 10 分钟走完一天，夜里常下雨</p></div>` +
      (st ? `<div class="phPost cur"><b>进行中：${CH[st.ch].name}</b><p>${st.txt}</p><button data-g7="quit">放弃</button></div>` : '') +
      CH.map((c, i) => { const done = S.sv.ch > i, can = S.sv.ch === i && !st;
        return `<div class="phPost"><b>${done ? '✅ ' : i > S.sv.ch ? '🔒 ' : ''}${c.name} · ${money(c.pay)}</b><p>${c.desc}</p>${can ? `<button data-g7="story:${i}">开始</button>` : done ? `<button data-g7="story:${i}" ${st ? 'disabled' : ''}>重玩</button>` : ''}</div>`; }).join('') +
      (S.sv.ch >= CH.length ? '<div class="phPost"><b>主线完成</b><p>新的章节以后更新</p></div>' : '') +
      `<div class="phPost"><b>✨ 霓虹贝壳 ${S.sv.shells.length}/${S.shells.length}</b><p>藏在全城路边，每 5 枚 $1,000，集齐 $10,000。小地图上近处会闪粉点</p></div>`;
  }
  if (tab === 'tune') {
    const at = atShop(G, S.h), car = S.h?.inCar?.(), dis = at ? '' : 'disabled', eng = S.sv.eng;
    return `<div class="phPost cur"><b>改装铺（喷漆店）</b><p>${at ? '车已开进改装铺' : '把车开进地图上紫色的喷漆店才能改'}</p></div>` +
      `<div class="phPost"><b>🎨 涂装 · $300</b><p>${PAINTS.map(([n, c], i) => `<button data-g7="paint:${i}" ${dis} style="margin:2px;background:#${c.toString(16).padStart(6, '0')};color:${i >= 3 && i !== 4 ? '#fff' : '#000'}">${n}</button>`).join('')}</p></div>` +
      `<div class="phPost"><b>🔧 引擎 Lv${eng}/3</b><p>对你开的所有车生效，极速和加速 ×${ENG[eng][1]}</p>${eng < 3 ? `<button data-g7="eng" ${dis}>升到 Lv${eng + 1} · ${money(ENG[eng + 1][0])}</button>` : '<small>已满级</small>'}</div>` +
      `<div class="phPost"><b>🔥 氮气套件 ${S.sv.nos ? '· 已装' : '· ' + money(NOS_PRICE)}</b><p>开车时点「氮气」按钮（电脑按 N）爆发加速，12 秒充满</p>${S.sv.nos ? '' : `<button data-g7="nos" ${dis}>安装</button>`}</div>` +
      (car && !at ? '' : '');
  }
  return null;
}
export function g7PhoneClick(G, h, btn) {
  const S = G.g7; if (!S || !btn.dataset.g7) return false;
  const [k, a] = btn.dataset.g7.split(':'); let tab = 'tune';
  if (k === 'story') { tab = 'story'; if (g7StartStory(G, h, +a)) { $('lifePhone')?.classList.add('hidden'); return true; } }
  else if (k === 'quit') { tab = 'story'; g7QuitStory(G, h, false); }
  else if (k === 'paint' && atShop(G, h)) { const [n, c] = PAINTS[+a]; if (pay(G, h, 300)) { repaintCar(h.inCar(), c); const W = G.wanted; if (W?.traits) { W.traits.car = false; W.carRef = null; } h.HUD.centerMsg(`喷成${n} · 车辆特征清除`, 1500); } }
  else if (k === 'eng' && atShop(G, h) && S.sv.eng < 3) { const c = ENG[S.sv.eng + 1][0]; if (pay(G, h, c)) { S.sv.eng++; save(S); h.HUD.centerMsg(`引擎升到 Lv${S.sv.eng}`, 1500); } }
  else if (k === 'nos' && atShop(G, h) && !S.sv.nos) { if (pay(G, h, NOS_PRICE)) { S.sv.nos = true; save(S); h.HUD.centerMsg('氮气套件装好了 · 点「氮气」爆发加速', 2000); } }
  const body = $('lifePhone')?.querySelector('.phBody'); if (body) body.innerHTML = g7PhoneTab(G, tab);
  return true;
}
export function g7Minimap(G, ctx, mx, mz) {
  const S = G.g7; if (!S) return; const p = G.player.pos;
  ctx.save();
  if (!S.story && S.sv.ch < CH.length) { ctx.fillStyle = '#6ad1ff'; ctx.beginPath(); ctx.arc(mx(S.lina.x), mz(S.lina.z), 3.5, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke(); }
  const blink = (G.now * 2 | 0) % 2;
  if (blink) { ctx.fillStyle = '#ff5ad6'; S.shells.forEach((c, i) => { if (!S.sv.shells.includes(i) && Math.hypot(c.x - p.x, c.z - p.z) < 70) ctx.fillRect(mx(c.x) - 1.5, mz(c.z) - 1.5, 3, 3); }); }
  const st = S.story; if (st?.cps) { ctx.fillStyle = '#ff2bd6'; st.cps.forEach((c, i) => { if (i >= st.k) { ctx.beginPath(); ctx.arc(mx(c.x), mz(c.z), i === st.k ? 4 : 2.5, 0, 7); ctx.fill(); } }); }
  ctx.restore();
}
// dev console helpers
export function g7Dev(G, h, cmd, arg) {
  const S = G.g7; if (!S) return '只在自由模式可用';
  if (cmd === 'time') { const i = CYCLE.indexOf(arg); if (i < 0 || !S.sky) return '用法: time noon|dusk|night|dawn'; S.sky.i = i; S.sky.t = 0; return '天色 → ' + PHASE_NAME[arg]; }
  if (cmd === 'speed') { S.timeScale = Math.max(0, +arg || 1); return '时间流速 ×' + S.timeScale; }
  if (cmd === 'weather') { if (!WEATHERS[arg] || !S.sky) return '用法: weather clear|rain|storm|fog'; S.sky.want = arg; S.lockWx = true; S.sky.wx = arg; wxSetKind(arg); S.sky.rainA = null; S.sky.s = arg === 'clear' ? 0 : 1; return '天气 → ' + WEATHERS[arg] + '（已锁定）'; }
  if (cmd === 'chapter') { const n = (+arg || 1) - 1; if (n < 0 || n >= CH.length) return '用法: chapter 1|2|3'; if (S.story) g7QuitStory(G, h, true); S.sv.ch = Math.max(S.sv.ch, n); save(S); g7StartStory(G, h, n); return '开始 ' + CH[n].name; }
  if (cmd === 'skip') { const st = S.story; if (!st) return '没有进行中的主线'; finishChapter(G, h); return '跳过本章'; }
  if (cmd === 'nos') { S.sv.nos = true; S.nos.tank = 1; save(S); return '氮气套件已装'; }
  if (cmd === 'eng') { S.sv.eng = Math.max(0, Math.min(3, +arg || 0)); save(S); return '引擎 Lv' + S.sv.eng; }
  if (cmd === 'shells') { if (arg === 'reset') { S.sv.shells = []; save(S); return '贝壳进度清零'; } return `贝壳 ${S.sv.shells.length}/${S.shells.length}`; }
  if (cmd === 'reset') { S.sv = { ch: 0, shells: [], eng: 0, nos: false, best: 0 }; save(S); return '主线/贝壳/改装进度清零'; }
  if (cmd === 'where') { const nx = S.shells.map((c, i) => ({ c, i })).filter(o => !S.sv.shells.includes(o.i)); return { lina: S.lina, yard: S.yardAt, shell: nx[0]?.c }; }
  return null;
}
