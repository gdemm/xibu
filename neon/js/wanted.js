// 通缉 + 警察：犯罪会被附近路人或警察看到 → 星级；警车从远处开来追，到了下车开枪；
// 玩家开车时警车会追着撞；一段时间没被警察看到就甩掉了。
import * as THREE from 'three';
import { pushFromCars } from './cars.js?v=10';
import { NX, NZ, roadX, roadZ, ZMIN, ZMAX, X0, BEACH_ROAD, rayWorld, pushOut, groundY } from './city.js?v=10';

const LANE = 3.2;
export function createWanted(ctx) {
  // ctx: { scene, W, P, peds, cars, Actor, Car, hurtPlayer, popMsg, SFX, addTracer, onStars, busted }
  const S = { stars: 0, lostT: 0, units: [], spawnT: 0, seen: false, bustT: 0, flash: 0 };
  const spawnPts = [];
  for (let i = 0; i < NX; i++) for (let z = ZMIN + 10; z < ZMAX - 10; z += 24) { spawnPts.push({ x: roadX(i) - LANE, z, yaw: 0 }, { x: roadX(i) + LANE, z, yaw: Math.PI }); }
  for (let j = 0; j < NZ; j++) for (let x = X0 + 10; x < BEACH_ROAD - 10; x += 24) { spawnPts.push({ x, z: roadZ(j) + LANE, yaw: Math.PI / 2 }, { x, z: roadZ(j) - LANE, yaw: -Math.PI / 2 }); }

  function witnesses(pos) {
    for (const pd of ctx.peds) if (!pd.a.dead && pd.a.root.position.distanceTo(pos) < 40) return true;
    for (const u of S.units) for (const c of u.crew) if (!c.a.dead && c.a.root.position.distanceTo(pos) < 70) return true;
    for (const u of S.units) if (u.car.pos.distanceTo(pos) < 60) return true;
    return false;
  }
  // mode 'max'：至少到这个星级；'add'：再加几颗
  function crime(level, mode = 'add', pos = ctx.P.pos) {
    if (!witnesses(pos) && S.stars === 0) return;
    const before = S.stars;
    S.stars = Math.min(5, mode === 'max' ? Math.max(S.stars, level) : Math.max(1, S.stars + level));
    S.lostT = 0;
    if (S.stars > before) { ctx.popMsg(S.stars === 1 ? '被通缉了' : '通缉升级', 1100); S.flash = 1.5; }
    ctx.onStars(S.stars);
  }
  function clear(msg) {
    if (S.stars === 0) return;
    S.stars = 0; S.lostT = 0; ctx.onStars(0); if (msg) ctx.popMsg(msg, 1600);
    for (const u of S.units) { u.leave = true; u.car.sirenOn = false; }
  }
  function spawnUnit() {
    const P = ctx.P; let pt = null;
    for (let t = 0; t < 30; t++) { const q = spawnPts[Math.floor(Math.random() * spawnPts.length)]; const d = Math.hypot(q.x - P.pos.x, q.z - P.pos.z); if (d > 65 && d < 120) { pt = q; break; } }
    if (!pt) return;
    const car = new ctx.Car('cop', 0xffffff, ctx.scene); car.pos.set(pt.x, 0, pt.z); car.yaw = pt.yaw; car.cop = true; car.sirenOn = true; car.pose(0);
    ctx.cars.push(car);
    const crew = [];
    for (let k = 0; k < 2; k++) { const a = new ctx.Actor(k ? 'h_cop2' : 'h_cop'); a.root.visible = false; ctx.scene.add(a.root); const c = { a, hp: 80, cop: true, inCar: true, unit: null, nextShot: 0, side: k ? -1 : 1 }; crew.push(c); }
    const u = { car, crew, stuck: 0, rev: 0, leave: false, life: 0 };
    crew.forEach(c => { c.unit = u; ctx.peds.push(c); });
    S.units.push(u);
  }
  function removeUnit(u) {
    ctx.scene.remove(u.car.mesh); const i = ctx.cars.indexOf(u.car); if (i >= 0) ctx.cars.splice(i, 1);
    for (const c of u.crew) { ctx.scene.remove(c.a.root); const j = ctx.peds.indexOf(c); if (j >= 0) ctx.peds.splice(j, 1); }
    S.units.splice(S.units.indexOf(u), 1);
  }
  const _f = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function los(a, b) { _o.copy(a); _d.subVectors(b, a); const L = _d.length(); _d.normalize(); return rayWorld(ctx.W, _o, _d, L) >= L - 0.5; }

  function update(dt, now) {
    const P = ctx.P, W = ctx.W;
    const playerCar = P.car;
    S.flash = Math.max(0, S.flash - dt);
    // 需要几辆警车
    if (S.stars > 0) {
      const want = Math.min(4, S.stars);
      const active = S.units.filter(u => !u.leave).length;
      S.spawnT -= dt;
      if (active < want && S.spawnT <= 0) { spawnUnit(); S.spawnT = 5; }
    }
    S.seen = false;
    const pEye = P.pos.clone().setY(P.pos.y + 1.5);
    for (const u of [...S.units]) {
      const car = u.car; u.life += dt;
      const dist = car.pos.distanceTo(P.pos);
      if (u.leave) {   // 不追了：走远或者过一会儿就消失
        if (u.crew.some(c => !c.inCar && !c.a.dead)) { /* 等人上车 */ }
        if (dist > 70 || u.life > 600) { removeUnit(u); continue; }
      }
      const crewIn = u.crew.filter(c => c.inCar && !c.a.dead);
      const crewOut = u.crew.filter(c => !c.inCar && !c.a.dead);
      car.occupied = crewIn.length > 0;
      // ---- 警车开
      if (!car.driver) {
        let thr = 0, steer = 0, brake = false;
        const driving = crewIn.length > 0 && car.hp > 0;
        if (driving) {
          let tgt = P.pos;
          if (u.leave) tgt = car.pos.clone().addScaledVector(car.fwd, 30);
          else { tgt = playerCar ? playerCar.pos.clone().addScaledVector(playerCar.fwd, playerCar.speed * 0.6) : P.pos; if (dist > 22) tgt = route(car.pos, tgt); }
          const dx = tgt.x - car.pos.x, dz = tgt.z - car.pos.z, dd = Math.hypot(dx, dz);
          let diff = Math.atan2(dx, dz) - car.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
          steer = Math.max(-1, Math.min(1, diff * 2.2));
          thr = Math.abs(diff) < 1.4 ? 1 : 0.45;
          if (!playerCar && !u.leave && dd < 14) { thr = 0; brake = true; }
          if (playerCar && dd < 6) thr = 0.6;                 // 贴上去撞
          // 卡住了就倒车
          if (u.rev > 0) { u.rev -= dt; thr = -1; steer = -steer; }
          else if (thr > 0.3 && Math.abs(car.speed) < 1.2 && u.life > 2) { u.stuck += dt; if (u.stuck > 1.1) { u.rev = 1; u.stuck = 0; } } else u.stuck = 0;
        } else brake = true;
        car.drive(dt, { thr, steer, brake }, W, ctx.cars);
        if (car.bump > 8 && playerCar && dist < 7) { ctx.hurtCar?.(car.bump * 0.6); }
        car.bump = 0;
        // 到了：玩家在地上，下车
        if (driving && !u.leave && !playerCar && dist < 16 && Math.abs(car.speed) < 2) for (const c of crewIn) exitCar(c, u);
      }
      // ---- 下车的警察
      for (const c of crewOut) copOnFoot(c, u, dt, now, pEye, playerCar);
      for (const c of u.crew) if (c.a.dead) { c.a.update(dt, {}); }
      if (!S.seen && !u.leave) { if (dist < 55 && los(car.pos.clone().setY(1.4), pEye)) S.seen = true; }
      for (const c of crewOut) if (!S.seen && !u.leave && c.a.root.position.distanceTo(P.pos) < 60 && los(c.a.root.position.clone().setY(c.a.root.position.y + 1.5), pEye)) S.seen = true;
      if (u.crew.every(c => c.a.dead) && dist > 60) removeUnit(u);
    }
    // 甩掉警察：一段时间没被看到
    if (S.stars > 0) {
      const near = S.units.some(u => !u.leave && u.car.pos.distanceTo(P.pos) < 45);
      if (S.seen || near) S.lostT = 0; else S.lostT += dt;
      S.searching = S.lostT > 3;
      if (S.lostT > 12 + S.stars * 5) clear('甩掉警察了');
    }
    // 被捕：低星级时警察贴身 1.5 秒
    let close = false;
    if (S.stars > 0 && S.stars <= 2 && !playerCar && P.hp > 0) for (const u of S.units) for (const c of u.crew) if (!c.inCar && !c.a.dead && c.a.root.position.distanceTo(P.pos) < 2.3) close = true;
    S.bustT = close ? S.bustT + dt : Math.max(0, S.bustT - dt);
    if (S.bustT > 1.5) { S.bustT = 0; ctx.busted(); clear(); }
    return S;
  }
  // 沿路网走：先顺着自己所在的路开到和目标同一行/列的路口，再拐过去
  function nearI(v, n, f) { let bi = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.abs(f(i) - v); if (d < bd) { bd = d; bi = i; } } return [bi, bd]; }
  function route(from, to) {
    const [ci, cdx] = nearI(from.x, NX, roadX), [cj, cdz] = nearI(from.z, NZ, roadZ);
    const [ti] = nearI(to.x, NX, roadX), [tj] = nearI(to.z, NZ, roadZ);
    const onV = cdx < 7, onH = cdz < 7;
    const P2 = (i, j) => new THREE.Vector3(roadX(i), 0, roadZ(j));
    if (onV && onH) {   // 在路口：哪个方向离目标近就往哪拐
      if (ci === ti && cj === tj) return to;
      if (ci === ti) return P2(ci, tj); if (cj === tj) return P2(ti, cj);
      return Math.abs(to.x - from.x) > Math.abs(to.z - from.z) ? P2(ti, cj) : P2(ci, tj);
    }
    if (onV) { if (ci === ti) return new THREE.Vector3(roadX(ci), 0, to.z); return P2(ci, tj); }
    if (onH) { if (cj === tj) return new THREE.Vector3(to.x, 0, roadZ(cj)); return P2(ti, cj); }
    return P2(ci, cj);   // 不在路上：先回最近的路口
  }
  function exitCar(c, u) {
    const car = u.car; c.inCar = false;
    const side = new THREE.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw)).multiplyScalar(c.side * 1.6);
    c.a.root.position.copy(car.pos).add(side); c.a.root.position.y = groundY(c.a.root.position.x, c.a.root.position.z); c.a.root.visible = true; c.a.yaw = car.yaw;
    c.nextShot = 0.6 + Math.random() * 0.6;
  }
  function copOnFoot(c, u, dt, now, pEye, playerCar) {
    const a = c.a, p = a.root.position, P = ctx.P;
    const toP = new THREE.Vector3().subVectors(P.pos, p); toP.y = 0; const d = toP.length();
    // 玩家开车跑远 / 不追了 → 回车上
    if (u.leave || (playerCar && d > 18) || P.hp <= 0) {
      const toC = new THREE.Vector3().subVectors(u.car.pos, p); toC.y = 0; const dc = toC.length();
      if (dc < 2.6) { c.inCar = true; a.root.visible = false; return; }
      toC.normalize(); p.addScaledVector(toC, 6 * dt); pushOut(ctx.W, p, 0.35, false); p.y = groundY(p.x, p.z);
      turn(a, Math.atan2(toC.x, toC.z), dt); a.update(dt, { speed: 6 }); return;
    }
    const see = d < 45 && los(p.clone().setY(p.y + 1.5), pEye);
    let speed = 0;
    const lowStar = S.stars <= 2;
    const stopAt = lowStar ? 1.6 : 9;
    if (d > stopAt || !see) { toP.normalize(); speed = lowStar ? 5.4 : 4.6; p.addScaledVector(toP, speed * dt); pushOut(ctx.W, p, 0.35, false); pushFromCars(p, 0.35, ctx.cars); p.y = groundY(p.x, p.z); }
    turn(a, Math.atan2(P.pos.x - p.x, P.pos.z - p.z), dt);
    // 开枪（低星级时近了就不开枪，只抓人）
    const armed = see && (!lowStar || d > 4) && P.hp > 0;
    a.aimPitch = Math.atan2(P.pos.y + 1.1 - (p.y + 1.45), Math.max(1, d));
    c.nextShot -= dt;
    if (armed && c.nextShot <= 0 && speed < 5) {
      c.nextShot = 0.9 + Math.random() * 0.7;
      const fl = a.gun.userData.flash; fl.visible = true; setTimeout(() => fl.visible = false, 45);
      const from = fl.getWorldPosition(new THREE.Vector3());
      const hitP = Math.random() < Math.max(0.12, 0.55 - d * 0.012) * (playerCar ? 0.7 : 1);
      const to = P.pos.clone().setY(P.pos.y + 1.1); if (!hitP) to.add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3));
      ctx.addTracer(from, to); ctx.SFX.shot(0.35);
      if (hitP) { if (playerCar) ctx.hurtCar(5); else ctx.hurtPlayer(7); }
    }
    a.update(dt, { speed, armed });
  }
  function turn(a, ty, dt) { let dy = ty - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; a.yaw += dy * Math.min(1, dt * 10); }
  function reset() { for (const u of [...S.units]) removeUnit(u); clear(); }
  return { S, crime, clear, update, reset };
}
