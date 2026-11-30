// 霓虹湾 NEON BAY —— Three.js 原创开放世界小游戏
import * as THREE from 'three';
import { buildCity, updateCity, pushOut, rayWorld, groundY, roadX, roadZ, BLOCK, NX, NZ, ROAD_W, BEACH_ROAD, SEA_X, ZMIN, ZMAX, X0 } from './city.js?v=10';
import { loadActors, Actor, TARGET_H } from './actor.js?v=10';
import { spawnTraffic, parkCar, CAR_TYPES, Car, pushFromCars } from './cars.js?v=10';
import { createWanted } from './wanted.js?v=10';
import { setupToon, updateToon } from './toon.js?v=10';
import { HUMANS } from './humans.js?v=10';
import * as SFX from './sfx.js?v=10';
import { Input } from './input.js?v=10';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
const Q = new URLSearchParams(location.search);
// 设置（存在本机）：画质、帧率上限、显示帧率、灵敏度
const SET = Object.assign({ q: isTouch ? 'mid' : 'high', fps: isTouch ? 60 : 0, show: 0, sens: 1 }, (() => { try { return JSON.parse(localStorage.getItem('neon2_set') || '{}'); } catch (e) { return {}; } })());
const saveSet = () => { try { localStorage.setItem('neon2_set', JSON.stringify(SET)); } catch (e) {} };
const QUALITY = Q.get('q') || SET.q;
const PR = { low: 1, mid: 1.5, high: 2 };

// ---------- 渲染器 ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY !== 'low', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, PR[QUALITY] || 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfe3ff, 90, 330);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200);
const hemi = new THREE.HemisphereLight(0xdff2ff, 0xffd9c2, 1.35); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3dc, 2.1); sun.position.set(-50, 80, 40); scene.add(sun);
const W = buildCity(scene);
const TOON = setupToon(scene, renderer, { sun }, QUALITY);

// ---------- 游戏状态 ----------
const G = window.__game = { state: 'lobby', scene, camera, W, now: 0, cash: 0, kills: 0 };
const IN = new Input(canvas, isTouch);
const LEADS = ['h_marco', 'h_vera'];
const PED_LOOKS = ['h_p1', 'h_p2', 'h_p3', 'h_p4', 'h_p5', 'h_p6'];
const NAMES = ['马科', '维拉'];
let lead = +(localStorage.getItem('neon2_lead') || 0) % 2;

// ---------- 玩家 ----------
const P = { actor: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, camYaw: 0, camPitch: -0.12, hp: 100, car: null, weapon: 'pistol', ammo: 12, reserve: 96, reloadT: 0,
  nextShot: 0, aimT: 0, ground: true, deadT: 0, armed: false };
let peds = [], cars = [], WT = null, clerks = [];
// 双主角：两个人各自的状态，换人时整组换进 P
const CHAR_KEYS = ['actor', 'pos', 'vel', 'yaw', 'hp', 'car', 'ammo', 'reserve', 'reloadT', 'ground', 'deadT'];
const chars = [null, null]; let cur = 0;
G.P = P; G.toggleCar = () => toggleCar(); G.get = () => ({ peds, cars });
const tracers = [], sparks = [];

// 命中停顿 Hit Stop：命中瞬间世界几乎停住几十毫秒
let hitStopEnd = 0, hitStopLast = -1e9;
function hitStop(sec, minor) { const n = performance.now(); if (minor && n - hitStopLast < 200) return; hitStopLast = n; hitStopEnd = Math.max(hitStopEnd, n + sec * 1000); }
G.hitStop = hitStop;
let shake = 0;

async function init() {
  $('loadTxt').textContent = '正在生成人物…';
  await loadActors([...LEADS, ...PED_LOOKS, 'h_cop', 'h_cop2']);
  // 玩家
  // 两个主角：一个在市中心，一个在海边
  const spots = [new THREE.Vector3(roadX(3) + ROAD_W / 2 + 2, 0.22, roadZ(3) + 12), new THREE.Vector3(BEACH_ROAD + ROAD_W / 2 + 10, 0, roadZ(2) + 8)];
  for (const k of [0, 1]) { const a = new Actor(LEADS[k]); scene.add(a.root); const pos = spots[k].clone(); a.root.position.copy(pos);
    chars[k] = { actor: a, pos, vel: new THREE.Vector3(), yaw: k ? -Math.PI / 2 : 0, hp: 100, car: null, ammo: 12, reserve: 96, reloadT: 0, ground: true, deadT: 0 }; a.yaw = chars[k].yaw; }
  cur = lead; Object.assign(P, chars[cur]);
  // 路人：分散在人行道上
  for (let k = 0; k < (QUALITY === 'low' ? 14 : 22); k++) {
    const a = new Actor(PED_LOOKS[k % PED_LOOKS.length]); scene.add(a.root);
    const p = W.walkPts[(k * 13) % W.walkPts.length].clone(); a.root.position.copy(p);
    peds.push({ a, hp: 60, target: p.clone(), idx: (k * 13) % W.walkPts.length, dir: k % 2 ? 1 : -1, flee: 0, speed: 1.2 + Math.random() * 0.5, wait: 0, respawn: 0 });
  }
  cars = spawnTraffic(scene, QUALITY === 'low' ? 12 : 18);
  // 路边停几辆车，玩家出生旁边一辆
  const types = Object.keys(CAR_TYPES).filter(t => !CAR_TYPES[t].cop);
  cars.push(parkCar(scene, 'coupe', 0xff4d8a, roadX(3) + ROAD_W / 2 - 1.15, roadZ(3) + 20, Math.PI));
  for (let k = 0; k < 6; k++) { const i = 1 + (k % 5), j = (k * 2) % (NZ - 1); const t = types[k % types.length];
    cars.push(parkCar(scene, t, CAR_TYPES[t].colors[0], roadX(i) - ROAD_W / 2 + 1.15, roadZ(j) + BLOCK / 2, 0)); }
  // 便利店店员
  for (const st of W.stores) { const a = new Actor(PED_LOOKS[clerks.length % PED_LOOKS.length]); a.root.position.copy(st.cashier); a.yaw = Math.PI; scene.add(a.root);
    const c = { a, hp: 40, clerk: true, store: st, respawn: 0, flee: 0 }; clerks.push(c); peds.push(c); st.clerk = c; st.prog = 0; }
  WT = createWanted({ scene, W, P, peds, cars, Actor, Car, SFX, addTracer, popMsg, hurtPlayer, hurtCar, onStars: showStars, busted });
  G.wanted = WT;
  $('loading').classList.add('hidden');
  G.ready = true;
}
// 路人沿街区人行道绕圈走（每个街区 8 个点，顺序绕一圈），在路口偶尔过马路到对面街区
function nearestIdx(p) { let bi = 0, bd = 1e9; W.walkPts.forEach((q, i) => { const d = q.distanceToSquared(p); if (d < bd) { bd = d; bi = i; } }); return bi; }
function nextWalk(pd) {
  const i = pd.idx ?? nearestIdx(pd.a.root.position), b = Math.floor(i / 8), k = i % 8;
  let n;
  if (k % 2 === 0 && Math.random() < 0.3) {   // 角上：过马路，去最近的别的街区的角
    const p = W.walkPts[i]; let best = -1, bd = 1e9;
    W.walkPts.forEach((q, j) => { if (Math.floor(j / 8) === b || j % 2) return; const d = q.distanceToSquared(p); if (d < bd) { bd = d; best = j; } });
    n = best >= 0 ? best : b * 8 + (k + pd.dir + 8) % 8;
  } else n = b * 8 + (k + pd.dir + 8) % 8;
  pd.idx = n; return W.walkPts[n].clone();
}
function pickWalk(from) { return W.walkPts[nearestIdx(from)].clone(); }

// ---------- 开枪 ----------
const WEAPON = { pistol: { name: '手枪', dmg: 34, rate: 0.22, mag: 12, spread: 0.012, range: 140 } };
const _ray = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _tmp = new THREE.Vector3();
function fire() {
  const w = WEAPON.pistol;
  if (P.car || P.hp <= 0 || P.reloadT > 0) return;
  if (G.now < P.nextShot) return;
  if (P.ammo <= 0) { if (P.reserve > 0) reload(); else SFX.click(); P.nextShot = G.now + 0.3; return; }
  P.nextShot = G.now + w.rate; P.ammo--; P.aimT = 1.6; P.actor.kick = 1;
  // 从镜头中心打出去
  camera.getWorldDirection(_d); _o.copy(camera.position);
  _d.x += (Math.random() - 0.5) * w.spread; _d.y += (Math.random() - 0.5) * w.spread; _d.normalize();
  // 镜头在人背后，先把起点推到人身前，免得打到自己背后的东西
  const skip = camera.position.distanceTo(P.pos) * 0.9; _o.addScaledVector(_d, skip);
  let best = rayWorld(W, _o, _d, w.range), hitPed = null, head = false, hitCar = null;
  for (const pd of peds) { if (pd.a.dead || pd.inCar) continue; for (const s of pd.a.hitSpheres()) { const t = raySphere(_o, _d, s.p, s.r); if (t !== null && t < best) { best = t; hitPed = pd; head = s.head; hitCar = null; } } }
  for (const c of cars) { if (c === P.car) continue; const t = rayCar(_o, _d, c); if (t !== null && t < best) { best = t; hitCar = c; hitPed = null; } }
  const end = _o.clone().addScaledVector(_d, best);
  // 枪口火光 + 弹道
  const fl = P.actor.gun.userData.flash; fl.visible = true; fl.rotation.z = Math.random() * 3; setTimeout(() => fl.visible = false, 45);
  const muzzle = fl.getWorldPosition(new THREE.Vector3());
  addTracer(muzzle, end); SFX.shot();
  shake = Math.max(shake, 0.12);
  if (hitPed) { damagePed(hitPed, head ? 100 : w.dmg, head, _d); addSpark(end, 0xff3a5a); }
  else if (hitCar) { hitCar.hp -= 8; addSpark(end, 0xffe08a); SFX.clank(); if (hitCar.ai) hitCar.ai.stunT = Math.max(hitCar.ai.stunT, 0.4); hitStop(0.03, true); }
  else if (best < w.range) addSpark(end, 0xfff2c0);
  // 附近路人被枪声吓跑
  for (const pd of peds) if (!pd.a.dead && !pd.cop && !pd.clerk && pd.a.root.position.distanceTo(P.pos) < 35) pd.flee = 6;
  WT.crime(1, 'max');   // 当街开枪：至少一星
  hud();
}
function raySphere(o, d, c, r) { _tmp.subVectors(c, o); const t = _tmp.dot(d); if (t < 0) return null; const d2 = _tmp.lengthSq() - t * t; if (d2 > r * r) return null; return t - Math.sqrt(r * r - d2); }
const _box = new THREE.Box3(), _rr = new THREE.Ray();
function rayCar(o, d, c) { _box.setFromObject(c.mesh.children[0]); _rr.set(o, d); const p = _rr.intersectBox(_box, _tmp); return p ? p.distanceTo(o) : null; }
function damagePed(pd, dmg, head, dir) {
  pd.hp -= dmg; pd.a.flinch = 1; if (!pd.cop) pd.flee = 8; SFX.hit(head);
  if (pd.cop && pd.hp > 0) WT.crime(pd.hp < 40 ? 3 : 2, 'max');
  if (pd.hp <= 0) {
    pd.a.die(); pd.respawn = pd.clerk ? 90 : 12; G.kills++; G.cash += pd.cop ? 0 : 20;
    WT.crime(pd.cop ? 1 : 1, 'add', pd.a.root.position);
    hitStop(head ? 0.14 : 0.11); popMsg(head ? '爆头！' : '击倒', 900); SFX.down();
    if (dir) pd.a.root.position.addScaledVector(dir.clone().setY(0).normalize(), 0.25);
  } else { hitStop(head ? 0.07 : 0.045, true); hitMarker(); }
}
function reload() { if (P.reloadT > 0 || P.ammo >= WEAPON.pistol.mag || P.reserve <= 0) return; P.reloadT = 1.1; SFX.reload(); }

function addTracer(a, b) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.9 }));
  scene.add(l); tracers.push({ l, t: 0.07 });
}
function addSpark(p, color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), new THREE.MeshBasicMaterial({ color, transparent: true }));
  m.position.copy(p); scene.add(m); sparks.push({ m, t: 0.14 });
}

// ---------- 上下车 ----------
function nearestCar(r) { let best = null, bd = r; for (const c of cars) { if (c.driver || c.occupied) continue; const d = c.pos.distanceTo(P.pos); if (d < bd) { bd = d; best = c; } } return best; }
function toggleCar() {
  if (P.hp <= 0) return;
  if (P.car) {   // 下车：放到驾驶座一侧
    const c = P.car; const side = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
    P.pos.copy(c.pos).addScaledVector(side, c.T.wid * 0.5 + 0.9); P.pos.y = groundY(P.pos.x, P.pos.z);
    pushOut(W, P.pos, 0.35, false);
    c.driver = null; P.car = null; P.yaw = c.yaw; P.actor.root.visible = true; scene.attach(P.actor.root);
    P.actor.root.position.copy(P.pos); hud(); return;
  }
  const c = nearestCar(4.2); if (!c || c.hp <= 0 && false) return;
  if (c.ai) {   // 抢车：司机下车跑掉
    c.ai = null; const side = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
    const a = new Actor(PED_LOOKS[Math.floor(Math.random() * PED_LOOKS.length)]); scene.add(a.root);
    a.root.position.copy(c.pos).addScaledVector(side, -2.2); peds.push({ a, hp: 60, target: a.root.position.clone(), dir: 1, flee: 8, speed: 1.4, wait: 0, respawn: 0, temp: true });
    popMsg('抢到一辆车', 900); WT.crime(1, 'max');
  }
  P.car = c; c.driver = 'player'; c.speed *= 0.5;
  // 人坐进车里（作为车的子物体）
  c.mesh.add(P.actor.root); P.actor.root.position.set(c.T.wid * 0.22, Math.min(0.1, 0.35 + c.T.h + c.T.cab[1] - 1.92), c.T.cab[2] + 0.1);   // 矮车把座位放低，头不顶出车顶（坐姿头顶约高 1.86 m） P.actor.root.rotation.set(0, 0, 0);
  hud();
}

// ---------- 主循环 ----------
let last = performance.now();
let lastFrame = 0, frames = 0, fpsT = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  if (SET.fps > 0 && ts - lastFrame < 1000 / SET.fps - 1.5) return;
  lastFrame = ts; frames++;
  if (ts - fpsT >= 1000) { if (SET.show) $('fps').textContent = Math.round(frames * 1000 / (ts - fpsT)) + ' FPS'; frames = 0; fpsT = ts; }
  const dtR = Math.min(0.05, (ts - last) / 1000); last = ts;
  const dt = ts < hitStopEnd ? dtR * 0.04 : dtR;
  if (!G.ready) { renderer.render(scene, camera); return; }
  if (G.state === 'lobby') lobbyCam(dtR);
  if (G.state === 'playing' && !G.paused) step(dt, dtR);
  // 路人和车流在大厅里也会动
  if (G.state === 'lobby') { stepWorld(dt); updateCity(W, dt, ts / 1000); }
  for (const t of tracers) { t.t -= dtR; t.l.material.opacity = Math.max(0, t.t / 0.07); }
  for (let i = tracers.length - 1; i >= 0; i--) if (tracers[i].t <= 0) { scene.remove(tracers[i].l); tracers[i].l.geometry.dispose(); tracers.splice(i, 1); }
  for (const s of sparks) { s.t -= dtR; s.m.scale.setScalar(1 + (0.14 - s.t) * 8); s.m.material.opacity = Math.max(0, s.t / 0.14); }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t <= 0) { scene.remove(sparks[i].m); sparks.splice(i, 1); }
  W.foam.material.opacity = 0.55 + Math.sin(ts / 700) * 0.25;
  updateToon(TOON, dtR, P.car ? P.car.pos : P.pos);
  renderer.render(scene, camera);
}
function step(dt, dtR) {
  G.now += dt;
  const inp = IN.read();
  P.camYaw -= inp.lookX; P.camPitch = Math.max(-0.9, Math.min(0.55, P.camPitch - inp.lookY));
  if (inp.car) toggleCar();
  if (inp.swap) switchChar();
  WT.update(dt, G.now); updateCity(W, dt, G.now);
  robStep(dt);
  idleOther(dt);
  SFX.siren(WT.S.stars > 0 && WT.S.units.some(u => !u.leave && u.car.pos.distanceTo(P.pos) < 90));
  if (inp.reload) reload();
  if (P.reloadT > 0) { P.reloadT -= dt; if (P.reloadT <= 0) { const n = Math.min(WEAPON.pistol.mag - P.ammo, P.reserve); P.ammo += n; P.reserve -= n; hud(); } }
  if (P.hp <= 0) { P.deadT += dt; if (P.deadT > 3) respawnPlayer(); }
  else if (P.car) driveStep(dt, inp);
  else footStep(dt, inp);
  if (inp.fire && !P.car && P.hp > 0) fire();
  stepWorld(dt);
  camStep(dtR, inp);
  if (P.car) $('speed').textContent = Math.round(Math.abs(P.car.speed) * 3.6) + ' km/h';
  drawMap();
}
function footStep(dt, inp) {
  const a = P.actor;
  const f = new THREE.Vector3(-Math.sin(P.camYaw), 0, -Math.cos(P.camYaw)), r = new THREE.Vector3(-f.z, 0, f.x);   // 镜头朝向
  const mv = new THREE.Vector3().addScaledVector(f, inp.y).addScaledVector(r, inp.x);
  const mag = Math.min(1, mv.length());
  P.aimT = Math.max(0, P.aimT - dt); if (inp.aim || inp.fire) P.aimT = Math.max(P.aimT, 0.4);
  const aiming = P.aimT > 0;
  // 摇杆推一半是走路，推满是小跑，按住冲刺（或摇杆推到边）是快跑；键盘默认小跑，Ctrl 慢走
  const walkOnly = inp.walk || (inp.analog && mag < 0.65);
  const run = aiming ? 2.6 : inp.sprint ? 7.2 : walkOnly ? 1.8 : 4.8;
  const target = mv.lengthSq() > 1e-4 ? mv.normalize().multiplyScalar(run * (walkOnly || inp.analog ? Math.min(1, mag / (walkOnly ? 0.65 : 1)) : 1)) : mv.set(0, 0, 0);
  P.vel.x += (target.x - P.vel.x) * Math.min(1, dt * 10); P.vel.z += (target.z - P.vel.z) * Math.min(1, dt * 10);
  if (inp.jump && P.ground) { P.vel.y = 5.2; P.ground = false; SFX.jump(); }
  P.vel.y -= 16 * dt;
  P.pos.addScaledVector(P.vel, dt);
  const gy = groundY(P.pos.x, P.pos.z);
  if (P.pos.y <= gy) { P.pos.y = gy; if (!P.ground && P.vel.y < -6) shake = 0.15; P.vel.y = 0; P.ground = true; }
  else if (P.pos.y > gy + 0.05 && P.ground && P.vel.y <= 0) { P.pos.y = gy; }   // 台阶（人行道）
  pushOut(W, P.pos, 0.35, false); pushFromCars(P.pos, 0.38, cars, P.car);   // 不穿进车里
  if (P.pos.x > SEA_X + 6) P.pos.x = SEA_X + 6;    // 不进深海
  // 被车撞
  for (const c of cars) { if (c === P.car || Math.abs(c.speed) < 5) continue; if (c.pos.distanceTo(P.pos) < c.T.len * 0.45) { hurtPlayer(Math.abs(c.speed) * 2); P.vel.addScaledVector(c.fwd, c.speed * 0.6); P.vel.y = 4; P.ground = false; } }
  // 朝向：瞄准时朝镜头方向，否则朝移动方向
  const sp = Math.hypot(P.vel.x, P.vel.z);
  let ty = P.yaw; if (aiming) ty = Math.atan2(f.x, f.z); else if (sp > 0.12) ty = Math.atan2(P.vel.x, P.vel.z);   // 摇杆轻推慢走也要转身，否则像倒着走
  let dy = ty - P.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
  P.yaw += dy * Math.min(1, dt * (aiming ? 20 : 12));
  a.yaw = P.yaw; a.aimPitch = aiming ? P.camPitch * 0.9 + 0.04 : 0; a.kick = Math.max(0, a.kick - dt * 8);
  a.root.position.copy(P.pos);
  a.update(dt, { speed: sp, armed: aiming, air: !P.ground && P.pos.y > gy + 0.4 });
}
function driveStep(dt, inp) {
  const c = P.car;
  c.drive(dt, { thr: inp.y, steer: -inp.x, brake: inp.jump }, W, cars);
  P.pos.copy(c.pos);
  if (c.bump > 8) { shake = Math.min(0.5, c.bump * 0.02); SFX.crash(); hitStop(0.05, true); } c.bump = 0;
  // 撞路人
  for (const pd of peds) { if (pd.a.dead || pd.inCar) continue; const p = pd.a.root.position; if (Math.abs(c.speed) > 4 && c.pos.distanceTo(p) < c.T.len * 0.5) { damagePed(pd, Math.abs(c.speed) * 6, false, c.fwd); p.addScaledVector(c.fwd, 2); } }
  const a = P.actor; a.yaw = 0; a.steer = c.steer; a.update(dt, { speed: 0, seat: true });
}
function stepWorld(dt) {
  for (const c of cars) { if (c.driver || c.cop) continue; if (c.ai) c.aiStep(dt, W, cars, [P.actor, ...peds.map(p => p.a)].filter(Boolean)); else if (Math.abs(c.speed) > 0.05) { c.speed *= 0.97; c.move(dt, W, cars); } }
  for (let i = peds.length - 1; i >= 0; i--) {
    const pd = peds[i], a = pd.a, p = a.root.position;
    if (pd.cop || pd.clerk) continue;     // 警察归通缉系统管，店员归便利店管
    if (a.dead) { a.update(dt, {}); pd.respawn -= dt; if (pd.respawn <= 0) {
        if (pd.temp) { scene.remove(a.root); peds.splice(i, 1); continue; }
        // 远离玩家的地方复活
        let q; for (let t = 0; t < 10; t++) { q = W.walkPts[Math.floor(Math.random() * W.walkPts.length)]; if (q.distanceTo(P.pos) > 60) break; }
        p.copy(q); a.revive(); pd.hp = 60; pd.flee = 0; pd.idx = undefined; pd.target = p.clone(); }
      continue; }
    pd.flee = Math.max(0, pd.flee - dt);
    if (pd.wait > 0 && !pd.flee) { pd.wait -= dt; a.update(dt, { speed: 0 }); continue; }
    let to = _tmp.subVectors(pd.target, p); to.y = 0;
    if (pd.flee) { to = _tmp.subVectors(p, P.pos); to.y = 0; if (to.lengthSq() < 1e-3) to.set(1, 0, 0); }
    if (!pd.flee && to.length() < 1) { pd.target = nextWalk(pd); pd.wait = Math.random() < 0.3 ? 1 + Math.random() * 3 : 0; continue; }
    to.normalize(); const sp = pd.flee ? 5.6 : pd.speed;
    p.addScaledVector(to, sp * dt); p.y = groundY(p.x, p.z); pushOut(W, p, 0.35, false); pushFromCars(p, 0.35, cars);
    let dy = Math.atan2(to.x, to.z) - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; a.yaw += dy * Math.min(1, dt * 8);
    if (pd.flee) pd.idx = undefined, pd.target.copy(p);   // 逃跑结束后从最近的点接着走
    a.update(dt, { speed: sp });
  }
}
function hurtPlayer(d) {
  if (P.hp <= 0 || G.now < (P.hurtCool || 0)) return; P.hurtCool = G.now + 0.6;
  P.hp = Math.max(0, P.hp - d); P.actor.flinch = 1; hitStop(0.05, true); flashDmg(); SFX.hurt();
  if (P.hp <= 0) { if (P.car) toggleCar(); P.actor.die(); P.deadT = 0; popMsg('你倒下了', 2500); WT.clear(); }
  hud();
}
function hurtCar(d) {
  const c = P.car; if (!c) return;
  c.hp -= d; if (c.hp <= 0 && !c.broke) { c.broke = true; popMsg('车坏了，快下车', 1500); }
  if (c.hp < -40) hurtPlayer(6);
}
function respawnPlayer() {   // 送去医院：扣一点钱
  P.hp = 100; P.actor.revive(); P.pos.copy(W.walkPts[(cur * 37 + 5) % W.walkPts.length]); P.vel.set(0, 0, 0); P.ammo = 12; P.reserve = Math.max(P.reserve, 48);
  const fee = Math.min(G.cash, 100); G.cash -= fee; popMsg(fee ? `医院出院 -$${fee}` : '医院出院', 1600); hud();
}
function busted() {
  if (P.car) toggleCar();
  const fine = Math.min(G.cash, 200); G.cash -= fine; popMsg(fine ? `被捕了 罚款 $${fine}` : '被捕了', 2200);
  P.pos.copy(W.walkPts[(cur * 53 + 11) % W.walkPts.length]); P.vel.set(0, 0, 0); P.reserve = Math.min(P.reserve, 48); P.aimT = 0; hud();
}
function showStars(n) { const e = $('stars'); e.innerHTML = '<b>' + '★'.repeat(n) + '</b>' + '★'.repeat(5 - n); e.classList.toggle('on', n > 0); }

// ---------- 双主角切换 ----------
function switchChar() {
  if (WT.S.stars > 0) { popMsg('被通缉时不能换人', 1200); return; }
  if (P.hp <= 0) return;
  const save = {}; for (const k of CHAR_KEYS) save[k] = P[k]; chars[cur] = save;
  cur = 1 - cur; Object.assign(P, chars[cur]); P.aimT = 0; P.firing = false;
  // 镜头：先拉到高空再落到另一个人身上
  const at = P.car ? P.car.pos : P.pos; camPos.set(at.x, at.y + 70, at.z + 8); camLook.copy(at);
  P.camYaw = (P.car ? P.car.yaw : P.yaw) + Math.PI; P.camPitch = -0.15;
  popMsg('切换到 ' + NAMES[cur], 1200); SFX.swap(); hud();
}
function idleOther(dt) {
  const o = chars[1 - cur]; if (!o) return;
  if (o.car) o.actor.update(dt, { speed: 0, seat: true });
  else { o.actor.root.position.copy(o.pos); o.actor.yaw = o.yaw; o.actor.update(dt, { speed: 0 }); }
}

// ---------- 便利店抢劫：进店拿枪指着店员 ----------
function robStep(dt) {
  let show = null;
  for (const st of W.stores) {
    const c = st.clerk; st.cool = Math.max(0, st.cool - dt);
    if (c.a.dead) { st.prog = 0; c.a.update(dt, {}); c.respawn -= dt; if (c.respawn <= 0) { c.a.revive(); c.hp = 40; c.a.root.position.copy(st.cashier); c.a.yaw = Math.PI; } continue; }
    const inside = !P.car && P.hp > 0 && Math.abs(P.pos.x - st.x) < st.w / 2 && P.pos.z > st.z - st.d / 2 - 3 && P.pos.z < st.z + st.d / 2;
    const to = _tmp.subVectors(c.a.root.position, P.pos); to.y = 0; const d = to.length();
    let ang = Math.atan2(to.x, to.z) - P.yaw; while (ang > Math.PI) ang -= Math.PI * 2; while (ang < -Math.PI) ang += Math.PI * 2;
    const pointing = inside && P.aimT > 0 && d < 10 && Math.abs(ang) < 0.5;
    if (pointing && st.cool <= 0) {
      if (st.prog === 0) popMsg('抢劫！别让他报警', 1000);
      st.prog = Math.min(1, st.prog + dt / 3.5); show = st;
      if (st.prog >= 1) {
        const cash = 300 + Math.floor(Math.random() * 9) * 50; G.cash += cash; st.cool = 150; st.prog = 0;
        popMsg(`抢到 $${cash}`, 1600); SFX.cash(); WT.crime(2, 'add', st.counter); hud();
      }
    } else if (st.prog > 0) { st.prog = Math.max(0, st.prog - dt * 0.4); show = st; if (st.prog === 0 && inside) WT.crime(1, 'max', st.counter); }
    else if (inside && st.cool > 0 && P.aimT > 0) show = { cool: st.cool };
    c.handsUp = st.prog > 0;
    // 店员看着玩家
    if (inside) { let dy = Math.atan2(-to.x, -to.z) - c.a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; c.a.yaw += dy * Math.min(1, dt * 5); }
    c.a.update(dt, { speed: 0, handsUp: c.handsUp });
  }
  const bar = $('rob');
  if (show && show.cool) { bar.classList.add('on'); bar.dataset.t = `店里刚被抢过（${Math.ceil(show.cool)} 秒后再来）`; $('robFill').style.width = '0%'; }
  else if (show) { bar.classList.add('on'); bar.dataset.t = '抢劫中…'; $('robFill').style.width = (show.prog * 100) + '%'; }
  else bar.classList.remove('on');
}

// ---------- 镜头 ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function camStep(dt, inp) {
  let target, dist, h, yaw, pitch;
  if (P.car) {
    const c = P.car; target = c.pos.clone().setY(1.5);
    // 开车：没人拖镜头时慢慢回到车尾
    if (inp.lookX === 0 && inp.lookY === 0 && Math.abs(c.speed) > 2) { let dy = (c.yaw + Math.PI) - P.camYaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; P.camYaw += dy * Math.min(1, dt * 2.5); P.camPitch += (-0.18 - P.camPitch) * Math.min(1, dt * 2); }
    dist = 8.5 + Math.abs(c.speed) * 0.06; h = 0;
  } else {
    target = P.pos.clone().setY(P.pos.y + TARGET_H * 0.88);
    const aiming = P.aimT > 0; dist = aiming ? 2.7 : 4.3;
    // 越肩：瞄准时镜头往右肩偏
    const off = aiming ? 0.55 : 0.25; target.x += Math.cos(P.camYaw) * off; target.z -= Math.sin(P.camYaw) * off;
  }
  yaw = P.camYaw; pitch = P.camPitch;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  // 镜头别穿墙
  const hit = rayWorld(W, target, dir, dist); const d = Math.max(0.8, Math.min(dist, hit - 0.3));
  const want = target.clone().addScaledVector(dir, d); want.y = Math.max(want.y, 0.4);
  camPos.lerp(want, Math.min(1, dt * (P.car ? 10 : 18))); camLook.lerp(target, Math.min(1, dt * 20));
  if (camPos.lengthSq() === 0 || camPos.distanceTo(want) > 30) { camPos.copy(want); camLook.copy(target); }
  camera.position.copy(camPos);
  if (shake > 0) { shake = Math.max(0, shake - dt * 1.8); camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
  camera.lookAt(camLook);
  const fovT = P.car ? 66 + Math.min(14, Math.abs(P.car.speed) * 0.4) : P.aimT > 0 ? 55 : 62;
  camera.fov += (fovT - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
}
let lobT = 0;
function lobbyCam(dt) {
  lobT += dt * 0.06;
  const cx = BEACH_ROAD - 20, cz = (ZMIN + ZMAX) / 2;
  camera.position.set(cx + Math.cos(lobT) * 70, 34, cz + Math.sin(lobT) * 70); camera.lookAt(cx, 6, cz);
  camera.fov = 55; camera.updateProjectionMatrix();
}

// ---------- 小地图 ----------
const mapC = $('minimap'), mx = mapC.getContext('2d');
function drawMap() {
  const s = mapC.width, sc = 0.55, cx = P.pos.x, cz = P.pos.z, rot = P.car ? -P.car.yaw + Math.PI : P.camYaw;
  mx.save(); mx.clearRect(0, 0, s, s); mx.beginPath(); mx.arc(s / 2, s / 2, s / 2 - 2, 0, 7); mx.clip();
  mx.fillStyle = '#bfe3a0'; mx.fillRect(0, 0, s, s);
  mx.translate(s / 2, s / 2); mx.rotate(rot); mx.scale(sc, sc); mx.translate(-cx, -cz);
  mx.fillStyle = '#2fc6d8'; mx.fillRect(SEA_X, ZMIN - 200, 600, 900);
  mx.fillStyle = '#f7e2b5'; mx.fillRect(BEACH_ROAD + 7, ZMIN - 200, SEA_X - BEACH_ROAD - 7, 900);
  mx.fillStyle = '#ffffff';
  for (let i = 0; i < NX; i++) mx.fillRect(roadX(i) - ROAD_W / 2, ZMIN - ROAD_W / 2, ROAD_W, ZMAX - ZMIN + ROAD_W);
  for (let j = 0; j < NZ; j++) mx.fillRect(X0 - ROAD_W / 2, roadZ(j) - ROAD_W / 2, BEACH_ROAD - X0 + ROAD_W, ROAD_W);
  mx.fillStyle = '#c9b6ff'; for (const c of W.colliders) if (!c.small) mx.fillRect(c.minX, c.minZ, c.maxX - c.minX, c.maxZ - c.minZ);
  mx.fillStyle = '#3a3a58'; for (const c of cars) if (c !== P.car && !c.cop) mx.fillRect(c.pos.x - 2, c.pos.z - 2, 4, 4);
  for (const c of cars) if (c.cop) { mx.fillStyle = Math.floor(performance.now() / 200) % 2 ? '#ff2040' : '#2060ff'; mx.beginPath(); mx.arc(c.pos.x, c.pos.z, 5, 0, 7); mx.fill(); }
  for (const st of W.stores) { mx.fillStyle = st.cool > 0 ? '#9a9aa8' : '#22c55e'; mx.beginPath(); mx.arc(st.door.x, st.door.z, 7, 0, 7); mx.fill(); mx.fillStyle = '#fff'; mx.font = 'bold 12px sans-serif'; mx.textAlign = 'center'; mx.fillText('$', st.door.x, st.door.z + 4); }
  { const o = chars[1 - cur]; if (o) { const q = o.car ? o.car.pos : o.pos; mx.fillStyle = cur ? '#2f6dff' : '#ff5fae'; mx.beginPath(); mx.arc(q.x, q.z, 6, 0, 7); mx.fill(); mx.strokeStyle = '#fff'; mx.lineWidth = 2; mx.stroke(); } }
  mx.restore();
  // 玩家箭头
  mx.save(); mx.translate(s / 2, s / 2); const py = P.car ? P.car.yaw : P.yaw; mx.rotate(rot + Math.PI - py);
  mx.fillStyle = '#ff3fa4'; mx.strokeStyle = '#fff'; mx.lineWidth = 2; mx.beginPath(); mx.moveTo(0, -8); mx.lineTo(6, 6); mx.lineTo(0, 3); mx.lineTo(-6, 6); mx.closePath(); mx.fill(); mx.stroke(); mx.restore();
  mx.strokeStyle = 'rgba(255,255,255,.9)'; mx.lineWidth = 3; mx.beginPath(); mx.arc(s / 2, s / 2, s / 2 - 2, 0, 7); mx.stroke();
}

// ---------- HUD ----------
function hud() {
  $('hpBar').style.width = P.hp + '%'; $('ammo').textContent = P.reloadT > 0 ? '换弹中' : `${P.ammo} / ${P.reserve}`;
  $('cash').textContent = '$ ' + G.cash; document.body.classList.toggle('inCar', !!P.car);
  $('bCar').textContent = P.car ? '下车' : '上车'; $('who').textContent = NAMES[cur];
}
let msgT = 0;
function popMsg(t, ms) { const e = $('msg'); e.textContent = t; e.classList.add('on'); clearTimeout(msgT); msgT = setTimeout(() => e.classList.remove('on'), ms); }
function hitMarker() { const e = $('hitm'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function flashDmg() { const e = $('dmg'); e.style.opacity = 1; setTimeout(() => e.style.opacity = 0, 160); }
setInterval(() => { if (G.state !== 'playing') return; const c = P.car ? null : nearestCar(4.2); $('bCar').classList.toggle('dim', !P.car && !c); }, 200);

// ---------- 大厅 / 开始 ----------
function syncLead() { document.querySelectorAll('#leads button').forEach((b, i) => b.classList.toggle('on', i === lead)); }
document.querySelectorAll('#leads button').forEach((b, i) => b.addEventListener('click', () => { lead = i; localStorage.setItem('neon2_lead', i); syncLead();
  if (P.actor && G.ready) { const old = P.actor; scene.remove(old.root); P.actor = new Actor(LEADS[lead]); scene.add(P.actor.root); P.actor.root.position.copy(P.pos); } }));
syncLead();
$('btnStart').addEventListener('click', () => {
  if (!G.ready) return;
  SFX.unlock(); G.state = 'playing'; $('lobby').classList.add('hidden'); $('hud').classList.remove('hidden');
  P.camYaw = Math.PI; camPos.set(0, 0, 0); hud(); IN.lock();
});
$('bPause').addEventListener('click', () => openSet());
$('pResume').addEventListener('click', () => { const play = G.state === 'playing'; G.paused = false; $('pause').classList.add('hidden'); if (play) IN.lock(); });
$('pHome').addEventListener('click', () => { G.paused = false; G.state = 'lobby'; $('pause').classList.add('hidden'); $('hud').classList.add('hidden'); $('lobby').classList.remove('hidden'); if (P.car) toggleCar(); });
$('pFull').addEventListener('click', () => { window.__noAutoFull = true; try { document.exitFullscreen?.(); screen.orientation?.unlock?.(); } catch (e) {} });
function openSet() { syncSet(); $('pTitle').textContent = G.state === 'playing' ? '已暂停 · 设置' : '设置'; $('pHome').classList.toggle('hidden', G.state !== 'playing'); $('pResume').textContent = G.state === 'playing' ? '继续' : '确定';
  if (G.state === 'playing') G.paused = true; $('pause').classList.remove('hidden'); IN.unlock(); }
addEventListener('keydown', (e) => {
  if ((e.code === 'Escape' || e.code === 'F1') && $('pause').classList.contains('hidden') && G.ready) { e.preventDefault(); openSet(); }
  if (e.code === 'F3') { e.preventDefault(); SET.show = SET.show ? 0 : 1; saveSet(); syncSet(); }
});
function syncSet() {
  document.querySelectorAll('#pause .seg').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(SET[g.dataset.s]) === b.dataset.v)));
  $('sens').value = SET.sens; $('sensV').textContent = (+SET.sens).toFixed(1); IN.sens = +SET.sens; $('fps').classList.toggle('on', !!SET.show);
  $('setNote').style.visibility = SET.q !== QUALITY ? 'visible' : 'hidden';
}
document.querySelectorAll('#pause .seg').forEach(g => g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const k = g.dataset.s;
  SET[k] = k === 'q' ? b.dataset.v : +b.dataset.v; saveSet();
  if (k === 'q') { renderer.setPixelRatio(Math.min(devicePixelRatio, PR[SET.q])); onResize(); }   // 分辨率马上变，阴影下次进入生效
  syncSet(); }));
$('sens').addEventListener('input', () => { SET.sens = +$('sens').value; saveSet(); syncSet(); });
$('btnSet').addEventListener('click', openSet);
syncSet();

// ---------- 横屏 + 全屏 ----------
function onResize() {
  const rot = isTouch && innerHeight > innerWidth;   // 竖着拿：整个页面转 90°
  document.body.classList.toggle('rot', rot); IN.rotated = rot;
  const w = rot ? innerHeight : innerWidth, h = rot ? innerWidth : innerHeight;
  renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', onResize); onResize();
const goFull = () => {
  if (window.__noAutoFull || !isTouch || document.fullscreenElement) return;
  const el = document.documentElement; const p = el.requestFullscreen?.({ navigationUI: 'hide' }) || el.webkitRequestFullscreen?.();
  Promise.resolve(p).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
};
addEventListener('pointerup', goFull, true);

init().catch(e => { $('loadTxt').textContent = '加载失败：' + e.message; console.error(e); });
requestAnimationFrame(loop);
