// 车：程序生成的卡通车（原创造型）+ 街机式驾驶 + 简单车流
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NX, NZ, roadX, roadZ, ROAD_W, ZMIN, ZMAX, X0, BEACH_ROAD, pushOut } from './city.js?v=10';

const TYPES = {
  coupe:  { len: 4.3, wid: 1.9, h: 0.75, cab: [2.0, 0.55, -0.15], max: 34, acc: 13, grip: 7.5, colors: [0xff4d6d, 0xffd84a, 0x2f6dff, 0xffffff] },
  suv:    { len: 4.7, wid: 2.05, h: 1.0, cab: [2.6, 0.75, -0.25], max: 28, acc: 10, grip: 6.5, colors: [0x2ad6c8, 0x3a3a58, 0xf6f6f2, 0x9b5cff] },
  van:    { len: 5.0, wid: 2.1, h: 1.3, cab: [3.4, 0.8, -0.3], max: 24, acc: 8, grip: 6, colors: [0xffb3c7, 0xa8e6cf, 0xffffff] },
  cop:    { len: 4.6, wid: 1.95, h: 0.8, cab: [2.3, 0.6, -0.2], max: 38, acc: 15, grip: 8, colors: [0xffffff], cop: true },
  taxi:   { len: 4.5, wid: 1.95, h: 0.8, cab: [2.3, 0.6, -0.2], max: 30, acc: 11, grip: 7, colors: [0xffcf2a] },
};
const C = new THREE.Color();
function col(g, hex) { C.setHex(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a.set([C.r, C.g, C.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; }
function rbox(w, h, d, x, y, z, hex, taper = 0) {
  const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1); g.translate(x, y, z);
  if (taper) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > y) p.setX(i, p.getX(i) * (1 - taper)); }
  return col(g, hex);
}
function carMesh(type, color) {
  const T = TYPES[type], L = T.len, W = T.wid, H = T.h, parts = [];
  parts.push(rbox(W, H, L, 0, 0.35 + H / 2, 0, color));                                 // 车身
  parts.push(rbox(W * 1.02, 0.22, L * 1.01, 0, 0.42, 0, 0x2a2a34));                      // 底边
  const [cl, ch, cz] = T.cab;
  parts.push(rbox(W * 0.86, ch, cl, 0, 0.35 + H + ch / 2, cz, color, 0.1));              // 车顶
  parts.push(rbox(W * 0.88, ch * 0.78, cl * 0.92, 0, 0.35 + H + ch * 0.45, cz, 0x2b3d66, 0.1));   // 车窗（深色玻璃）
  parts.push(rbox(W * 0.7, 0.16, 0.1, 0, 0.35 + H * 0.7, L / 2 + 0.01, 0x2a2a34));       // 进气格栅
  for (const s of [1, -1]) {
    parts.push(rbox(0.38, 0.16, 0.08, s * W * 0.36, 0.35 + H * 0.72, L / 2 + 0.02, 0xfff7c8));   // 大灯
    parts.push(rbox(0.36, 0.14, 0.08, s * W * 0.36, 0.35 + H * 0.72, -L / 2 - 0.02, 0xff3a4a));  // 尾灯
  }
  if (type === 'taxi') { parts.push(rbox(0.7, 0.22, 0.32, 0, 0.35 + H + ch + 0.11, cz, 0xffffff)); for (let k = -3; k <= 3; k++) parts.push(rbox(0.12, 0.12, 0.02, k * 0.24, 0.35 + H * 0.5, L / 2 + 0.005, k % 2 ? 0x2a2a34 : 0xffffff)); }
  if (T.cop) {   // 警车：黑色车门 + 蓝色腰线
    for (const s of [1, -1]) parts.push(rbox(0.04, H * 0.62, L * 0.42, s * (W / 2 + 0.01), 0.35 + H * 0.5, 0, 0x1a1a24));
    for (const s of [1, -1]) parts.push(rbox(0.05, 0.14, L * 0.98, s * (W / 2 + 0.02), 0.35 + H * 0.86, 0, 0x2f6dff));
    parts.push(rbox(1.3, 0.12, 0.36, 0, 0.35 + H + ch + 0.06, cz, 0x22222c));
  }
  if (type === 'coupe') parts.push(rbox(W * 0.9, 0.06, 0.5, 0, 0.35 + H + 0.25, -L / 2 + 0.3, 0x2a2a34));   // 尾翼
  const body = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  body.castShadow = true; body.receiveShadow = true;
  const g = new THREE.Group(); g.add(body);
  if (T.cop) {   // 警灯：红蓝交替闪
    const [cl, ch, cz] = T.cab, y = 0.35 + H + ch + 0.2;
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: 0xff2040 })); r.position.set(0.33, y, cz);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: 0x2060ff })); b.position.set(-0.33, y, cz);
    body.add(r, b); g.userData.siren = [r, b];
  }
  const wg = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14); wg.rotateZ(Math.PI / 2);
  const wm = new THREE.MeshLambertMaterial({ color: 0x22222c }), hub = new THREE.MeshLambertMaterial({ color: 0xdcdce6 });
  const hg = new THREE.CylinderGeometry(0.18, 0.18, 0.3, 10); hg.rotateZ(Math.PI / 2);
  g.userData.wheels = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const w = new THREE.Group(); const t = new THREE.Mesh(wg, wm), h = new THREE.Mesh(hg, hub); w.add(t, h); t.castShadow = true;
    w.position.set(sx * (W / 2 - 0.1), 0.36, sz * (L / 2 - 0.85)); g.add(w); g.userData.wheels.push(w);
  }
  return g;
}

// 车道：每条路两个方向各一条车道（靠右行驶，车道中心距路中心 3.2m）
const LANE = 3.2;
export class Car {
  constructor(type, color, scene) {
    this.type = type; this.T = TYPES[type]; this.mesh = carMesh(type, color); scene.add(this.mesh);
    this.pos = this.mesh.position; this.yaw = 0; this.speed = 0; this.steer = 0; this.driver = null; this.hp = 100; this.ai = null;
    this.smoke = null; this.honk = 0;
  }
  get fwd() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  // 玩家驾驶。inp: {thr -1..1, steer -1..1, brake}
  drive(dt, inp, W, cars) {
    const T = this.T;
    const dead = this.hp <= 0;
    let thr = dead ? 0 : inp.thr;
    if (thr > 0) this.speed += (this.speed < 0 ? T.acc * 2.2 : T.acc * (1 - Math.max(0, this.speed) / T.max)) * thr * dt;
    else if (thr < 0) this.speed += (this.speed > 0 ? -T.acc * 2.4 : -T.acc * 0.6 * (1 + this.speed / (T.max * 0.35))) * -thr * dt;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 4 * dt);
    if (inp.brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 22 * dt);
    this.steer += ((inp.steer || 0) - this.steer) * Math.min(1, dt * 8);
    const sf = 1 / (1 + Math.abs(this.speed) * 0.05);                       // 高速时方向更稳
    this.yaw += this.steer * 2.1 * sf * dt * Math.max(-1, Math.min(1, this.speed / 5)) * (inp.brake ? 1.5 : 1);
    this.move(dt, W, cars);
  }
  move(dt, W, cars) {
    const f = this.fwd;
    const old = this.pos.clone();
    this.pos.addScaledVector(f, this.speed * dt);
    const p = this.pos.clone(); const hit = pushOut(W, p, this.T.wid * 0.55, false);
    // 前后两个圆也检查一下（车是长的）
    const fr = this.pos.clone().addScaledVector(f, this.T.len * 0.32), bk = this.pos.clone().addScaledVector(f, -this.T.len * 0.32);
    const f0 = fr.clone(), b0 = bk.clone(); const h2 = pushOut(W, fr, this.T.wid * 0.5, false), h3 = pushOut(W, bk, this.T.wid * 0.5, false);
    if (hit || h2 || h3) {
      const corr = p.sub(this.pos).add(fr.sub(f0)).add(bk.sub(b0));
      this.pos.add(corr);
      if (Math.abs(this.speed) > 6) { this.hp -= Math.abs(this.speed) * 0.6; this.bump = Math.abs(this.speed); }
      this.speed *= -0.25;
    }
    for (const c of cars) {   // 车和车：每辆车前后两个圆
      if (c === this || Math.abs(this.pos.x - c.pos.x) > 7 || Math.abs(this.pos.z - c.pos.z) > 7) continue;
      const r = (this.T.wid + c.T.wid) * 0.5; let hitC = false;
      for (const sa of [-0.27, 0.27]) for (const sb of [-0.27, 0.27]) {
        const ax = this.pos.x + Math.sin(this.yaw) * this.T.len * sa, az = this.pos.z + Math.cos(this.yaw) * this.T.len * sa;
        const bx = c.pos.x + Math.sin(c.yaw) * c.T.len * sb, bz = c.pos.z + Math.cos(c.yaw) * c.T.len * sb;
        const dx = ax - bx, dz = az - bz, d2 = dx * dx + dz * dz;
        if (d2 < r * r && d2 > 1e-4) { const d = Math.sqrt(d2), k = (r - d) / d * 0.5; this.pos.x += dx * k; this.pos.z += dz * k; c.pos.x -= dx * k; c.pos.z -= dz * k; hitC = true; }
      }
      if (hitC) { const rel = Math.abs(this.speed - c.speed); if (rel > 5) { this.hp -= rel * 0.4; c.hp -= rel * 0.4; this.bump = rel; } const s = this.speed; this.speed = c.speed * 0.5 + s * 0.3; c.speed = s * 0.5; if (c.ai) c.ai.stunT = 1.2; c.pose(0); }
    }
    this.pose(dt);
  }
  pose(dt) {
    this.mesh.rotation.y = this.yaw;
    const sr = this.mesh.userData.siren; if (sr) { const on = this.sirenOn && Math.floor(performance.now() / 160) % 2; sr[0].material.color.setHex(this.sirenOn && !on ? 0xff2040 : 0x501018); sr[1].material.color.setHex(this.sirenOn && on ? 0x40a0ff : 0x101850); }
    const roll = this.wroll = (this.wroll || 0) + this.speed * dt / 0.36;
    this.mesh.userData.wheels.forEach((w, i) => { w.rotation.x = roll; if (i < 2) w.rotation.y = this.steer * 0.45; });
    // 车身随加速/转弯轻微倾斜
    const body = this.mesh.children[0]; const lean = -(this.steer || 0) * Math.min(1, Math.abs(this.speed) / 15) * 0.06;
    body.rotation.z += (lean - body.rotation.z) * Math.min(1, dt * 6);
  }
  // 车流：沿车道开，路口随机转弯，前面有东西就停
  aiStep(dt, W, cars, actors) {
    const a = this.ai; if (!a) return;
    if (this.hp <= 0) { this.speed *= 0.95; this.move(dt, W, cars); return; }
    if (a.stunT > 0) { a.stunT -= dt; this.speed *= 0.96; this.move(dt, W, cars); return; }
    const f = this.fwd;
    // 前方 10m 内有车或人 → 刹车
    let block = false;
    for (const c of cars) { if (c === this) continue; const dx = c.pos.x - this.pos.x, dz = c.pos.z - this.pos.z; const ahead = dx * f.x + dz * f.z, side = Math.abs(dx * f.z - dz * f.x); if (ahead > 0 && ahead < 9 + this.speed * 0.4 && side < 2.2) { block = true; break; } }
    if (!block) for (const p of actors) { if (p.dead) continue; const dx = p.root.position.x - this.pos.x, dz = p.root.position.z - this.pos.z; const ahead = dx * f.x + dz * f.z, side = Math.abs(dx * f.z - dz * f.x); if (ahead > 0 && ahead < 7 + this.speed * 0.3 && side < 1.8) { block = true; this.honk = 1; break; } }
    // 红绿灯：自己这个方向不是绿灯，且快到停止线 → 停
    if (!block && !a.turn && W.lights) {
      const along = a.axis === 'z' ? this.pos.z : this.pos.x, cross = nearestLine(along, a.axis), ahead = (cross.v - along) * a.dir;
      const st = a.axis === 'z' ? W.lights.ns : W.lights.ew;
      if (st !== 'g' && ahead > ROAD_W / 2 + 1.5 && ahead < ROAD_W / 2 + 9) block = true;
    }
    const target = block ? 0 : a.cruise;
    this.speed += Math.max(-14 * dt, Math.min(6 * dt, target - this.speed));
    // 车道跟随
    const ax = a.axis;    // 'z' = 沿 z 方向开（在南北向路上）
    if (a.turn) {   // 正在路口转弯：插值朝向
      a.turn.t += dt * Math.max(2, this.speed) / a.turn.len;
      const t = Math.min(1, a.turn.t);
      this.yaw = a.turn.y0 + (a.turn.y1 - a.turn.y0) * t;
      if (t >= 1) { a.axis = a.turn.axis; a.dir = a.turn.dir; a.line = a.turn.line; this.yaw = a.turn.y1; a.turn = null; a.cool = 1.5; }
    } else {
      this.yaw = a.axis === 'z' ? (a.dir > 0 ? 0 : Math.PI) : (a.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      // 横向拉回车道中心
      if (a.axis === 'z') this.pos.x += ((a.line - LANE * a.dir) - this.pos.x) * Math.min(1, dt * 3);
      else this.pos.z += ((a.line + LANE * a.dir) - this.pos.z) * Math.min(1, dt * 3);
      a.cool -= dt;
      // 进入路口中心附近 → 决定方向
      const along = a.axis === 'z' ? this.pos.z : this.pos.x;
      const cross = a.axis === 'z' ? nearestLine(along, 'z') : nearestLine(along, 'x');
      const ahead = (cross.v - along) * a.dir;
      if (a.cool <= 0 && ahead > 0 && ahead < 4) {
        a.cool = 3;
        const opts = [];
        const atEnd = (v, min, max) => v + a.dir * 10 > max || v + a.dir * 10 < min;
        const straightOk = a.axis === 'z' ? !atEnd(cross.v, ZMIN, ZMAX) : !atEnd(cross.v, X0, BEACH_ROAD);
        if (straightOk) opts.push('s', 's');
        // 左/右转：新路的 axis 是另一个
        for (const t of ['l', 'r']) {
          const nd = turnDir(a.axis, a.dir, t); const nAxis = a.axis === 'z' ? 'x' : 'z';
          const lineNew = cross.v;   // 新路的线 = 当前所在路口那条横路
          const curLine = a.line;
          const okEnd = nAxis === 'x' ? (curLine + nd * 10 <= BEACH_ROAD + 1 && curLine + nd * 10 >= X0 - 1) : (curLine + nd * 10 <= ZMAX + 1 && curLine + nd * 10 >= ZMIN - 1);
          if (okEnd) opts.push(t);
        }
        const ch = opts[Math.floor(Math.random() * opts.length)] || 'u';
        if (ch !== 's') {
          const nAxis = a.axis === 'z' ? 'x' : 'z';
          const nd = ch === 'u' ? -a.dir : turnDir(a.axis, a.dir, ch);
          const y1 = nAxis === 'z' ? (nd > 0 ? 0 : Math.PI) : (nd > 0 ? Math.PI / 2 : -Math.PI / 2);
          let y0 = this.yaw; let dy = y1 - y0; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
          if (ch === 'u') a.turn = { t: 0, len: 9, y0, y1: y0 + Math.PI, axis: a.axis, dir: nd, line: a.line };
          else a.turn = { t: 0, len: ch === 'r' ? 6 : 12, y0, y1: y0 + dy, axis: nAxis, dir: nd, line: cross.v };
        }
      }
    }
    this.move(dt, W, cars);
  }
}
function nearestLine(v, axis) {   // axis 'z'：找最近的东西向路的 z；'x'：最近南北向路的 x
  let best = null;
  if (axis === 'z') for (let j = 0; j < NZ; j++) { const z = roadZ(j); if (!best || Math.abs(z - v) < Math.abs(best.v - v)) best = { v: z }; }
  else for (let i = 0; i < NX; i++) { const x = roadX(i); if (!best || Math.abs(x - v) < Math.abs(best.v - v)) best = { v: x }; }
  return best;
}
// 朝向：axis z dir +1 = 朝南（+z）。右转/左转之后的新方向
function turnDir(axis, dir, t) {
  // 朝 +z 时右手边是 -x
  if (axis === 'z') return (t === 'r' ? -1 : 1) * dir;
  return (t === 'r' ? 1 : -1) * dir;
}
export function spawnTraffic(scene, n) {
  const cars = []; const types = Object.keys(TYPES).filter(t => !TYPES[t].cop);
  for (let k = 0; k < n; k++) {
    const type = types[k % types.length], T = TYPES[type];
    const c = new Car(type, T.colors[k % T.colors.length], scene);
    const vertical = k % 2 === 0;
    if (vertical) { const i = k % NX, x = roadX(i), dir = k % 4 === 0 ? 1 : -1; c.ai = { axis: 'z', dir, line: x, cruise: 9 + Math.random() * 5, cool: 0, stunT: 0 }; c.pos.set(x - LANE * dir, 0, ZMIN + 20 + ((k * 37) % (ZMAX - ZMIN - 40))); c.yaw = dir > 0 ? 0 : Math.PI; }
    else { const j = k % NZ, z = roadZ(j), dir = k % 4 === 1 ? 1 : -1; c.ai = { axis: 'x', dir, line: z, cruise: 9 + Math.random() * 5, cool: 0, stunT: 0 }; c.pos.set(X0 + 20 + ((k * 53) % (BEACH_ROAD - X0 - 40)), 0, z + LANE * dir); c.yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
    // 避开路口
    c.pose(0); cars.push(c);
  }
  return cars;
}
// 停着的车（路边）
export function parkCar(scene, type, color, x, z, yaw) { const c = new Car(type, color, scene); c.pos.set(x, 0, z); c.yaw = yaw; c.pose(0); return c; }
export const CAR_TYPES = TYPES;

// 人和车：把人（圆）从车身（转了角度的长方形）里推出去
export function pushFromCars(pos, r, cars, skip) {
  let hit = null;
  for (const c of cars) {
    if (c === skip) continue;
    const dx = pos.x - c.pos.x, dz = pos.z - c.pos.z; if (dx * dx + dz * dz > 30) continue;
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw);
    let lx = dx * co - dz * s, lz = dx * s + dz * co;            // 车自己的坐标：x 横向，z 前后
    const hx = c.T.wid / 2, hz = c.T.len / 2;
    const nx = Math.max(-hx, Math.min(hx, lx)), nz = Math.max(-hz, Math.min(hz, lz));
    let ox = lx - nx, oz = lz - nz, d2 = ox * ox + oz * oz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; lx += ox * k; lz += oz * k; }
    else { const ex = hx - Math.abs(lx), ez = hz - Math.abs(lz); if (ex < ez) lx = Math.sign(lx || 1) * (hx + r); else lz = Math.sign(lz || 1) * (hz + r); }
    pos.x = c.pos.x + lx * co + lz * s; pos.z = c.pos.z - lx * s + lz * co; hit = c;
  }
  return hit;
}
