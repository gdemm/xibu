// Breakable house windows + vaulting (2026-12-17).
// Maps register window panes as { axis:'x'|'z', cx, cy, cz, w, h, floorY, inX, inZ, solid, broken }:
// axis 'x' = wall runs along X (normal is Z), axis 'z' = wall runs along Z (normal is X).
// The pane's Box3 sits in the map solids, so intact glass blocks movement, bullets and LOS;
// breaking shrinks that same box away (nav/ray cells hold the reference, so it updates everywhere).
import * as THREE from 'three';

const CELL = 16;
let mesh = null, edgeMesh = null, cells = new Map(), stamp = new Uint32Array(0), st = 0;
const _ray = new THREE.Ray(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

// glass shards: one instanced pool, reused for every break
const SHARDS = 240;
let shardMesh = null; const shards = []; let shardI = 0;
function initShards(scene) {
  shardMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.075),
    new THREE.MeshBasicMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.92 }), SHARDS);
  shardMesh.frustumCulled = false; shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  _m.makeScale(0, 0, 0);
  for (let i = 0; i < SHARDS; i++) { shardMesh.setMatrixAt(i, _m); shards.push({ p: new THREE.Vector3(0, -50, 0), v: new THREE.Vector3(), r: new THREE.Euler(), spin: new THREE.Vector3(), life: 0, s: 1 }); }
  scene.add(shardMesh);
}
function spawnShards(win, point, dir) {
  if (!shardMesh) return;
  const c = point || new THREE.Vector3(win.cx, win.cy, win.cz);
  for (let k = 0; k < 42; k++) {
    const s = shards[shardI++ % SHARDS];
    // scatter across the pane, spray mostly along the shot direction, some back toward the shooter
    const along = (Math.random() - 0.5) * win.w * 0.9, up = (Math.random() - 0.5) * win.h * 0.9;
    s.p.set(win.cx + (win.axis === 'x' ? along : 0), win.cy + up, win.cz + (win.axis === 'z' ? along : 0));
    const fwd = Math.random() < 0.78 ? 1 : -0.45, sp = (1.2 + Math.random() * 3.4) * fwd;
    s.v.set(dir.x * sp + (Math.random() - 0.5) * 1.6, Math.random() * 2.2 - 0.4, dir.z * sp + (Math.random() - 0.5) * 1.6);
    if (c && k < 10) s.p.lerp(c, 0.55);   // denser burst at the impact point
    s.r.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    s.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    s.life = 0.75 + Math.random() * 0.55; s.s = 0.55 + Math.random() * 1.15;
  }
}
export function updateWindows(dt) {
  if (!shardMesh) return;
  let dirty = false;
  for (let i = 0; i < SHARDS; i++) {
    const s = shards[i]; if (s.life <= 0) continue;
    dirty = true; s.life -= dt;
    if (s.life <= 0) { _m.makeScale(0, 0, 0); shardMesh.setMatrixAt(i, _m); continue; }
    s.v.y -= 9.5 * dt; s.p.addScaledVector(s.v, dt);
    if (s.p.y < 0.04 && s.v.y < 0) { s.p.y = 0.04; s.v.y *= -0.25; s.v.x *= 0.6; s.v.z *= 0.6; }
    s.r.x += s.spin.x * dt; s.r.y += s.spin.y * dt; s.r.z += s.spin.z * dt;
    const sc = s.s * Math.min(1, s.life / 0.25);
    _m.compose(s.p, _q.setFromEuler(s.r), _s.set(sc, sc * 0.45, sc));
    shardMesh.setMatrixAt(i, _m);
  }
  if (dirty) shardMesh.instanceMatrix.needsUpdate = true;
}

export function initWindows(scene, map) {
  const wins = map?.windows || [];
  cells = new Map(); stamp = new Uint32Array(Math.max(1, wins.length)); st = 0;
  wins.forEach((w, i) => {
    w.i = i; w.broken = false; w.sill = w.cy - w.h / 2; w.top = w.cy + w.h / 2;
    const k = Math.floor(w.cx / CELL) + ',' + Math.floor(w.cz / CELL);
    if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i);
  });
  mesh = edgeMesh = null;
  if (wins.length) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({
      color: 0x9fd4ee, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide,
      emissive: 0x2a4a5e }), wins.length);
    edgeMesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({
      color: 0xe8f7ff, transparent: true, opacity: 0.28, wireframe: true, depthWrite: false }), wins.length);
    wins.forEach((w, i) => {
      const sx = w.axis === 'x' ? w.w : 0.07, sz = w.axis === 'x' ? 0.07 : w.w;
      _m.compose(_v.set(w.cx, w.cy, w.cz), _q.identity(), _s.set(sx, w.h, sz));
      mesh.setMatrixAt(i, _m); edgeMesh.setMatrixAt(i, _m);
    });
    mesh.renderOrder = 3; edgeMesh.renderOrder = 4;
    mesh.frustumCulled = false; edgeMesh.frustumCulled = false;   // instances span the whole map
    scene.add(mesh); scene.add(edgeMesh);
  }
  initShards(scene);
  return wins.length;
}

// nearest intact pane along a ray (for bullets / arrows: glass stops the shot and breaks)
export function rayWindow(map, origin, dir, maxD) {
  const wins = map?.windows; if (!wins?.length) return null;
  _ray.set(origin, dir); let best = maxD, hitWin = null; st++;
  const step = CELL / 2, n = Math.ceil(maxD / step) + 1;
  for (let s = 0; s <= n; s++) {
    const t = Math.min(best, s * step), x = origin.x + dir.x * t, z = origin.z + dir.z * t;
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const a = cells.get((Math.floor(x / CELL) + ox) + ',' + (Math.floor(z / CELL) + oz)); if (!a) continue;
      for (const i of a) {
        if (stamp[i] === st) continue; stamp[i] = st;
        const w = wins[i]; if (w.broken) continue;
        const hit = _ray.intersectBox(w.solid, _v);
        if (hit) { const d = hit.distanceTo(origin); if (d < best) { best = d; hitWin = w; } }
      }
    }
    if (s * step > best) break;
  }
  return hitWin ? { win: hitWin, d: best, point: origin.clone().addScaledVector(dir, best) } : null;
}

export function breakWindow(win, point, dir, sfx, vol = 1) {
  if (!win || win.broken) return false;
  win.broken = true;
  // withdraw the collision/ray box in place: every index holding this reference sees it gone
  win.solid.min.set(0, -100, 0); win.solid.max.set(0, -99, 0);
  if (mesh) { _m.makeScale(0, 0, 0); mesh.setMatrixAt(win.i, _m); mesh.instanceMatrix.needsUpdate = true; }
  if (edgeMesh) { _m.makeScale(0, 0, 0); edgeMesh.setMatrixAt(win.i, _m); edgeMesh.instanceMatrix.needsUpdate = true; }
  spawnShards(win, point, dir || new THREE.Vector3(0, 0, -1));
  sfx?.glass?.(vol);
  return true;
}

// a broken, reachable window the player is facing -> vault plan { win, dir, to } or null
export function findVault(map, pos, yaw, solidsNear) {
  const wins = map?.windows; if (!wins?.length) return null;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let best = null, bd = 1e9;
  for (const w of wins) {
    if (!w.broken) continue;
    const sillRel = w.sill - pos.y;
    if (sillRel < 0.4 || sillRel > 1.6 || w.top - pos.y < 1.3) continue;   // sill must be climbable from here
    const dx = w.cx - pos.x, dz = w.cz - pos.z, d = Math.hypot(dx, dz);
    if (d > 1.85 || d < 0.05) continue;
    if ((dx * fx + dz * fz) / d < 0.22) continue;                          // facing the window
    // normal pointing at the player; vault goes the other way, through the opening
    const nx = w.axis === 'z' ? Math.sign(pos.x - w.cx) || 1 : 0;
    const nz = w.axis === 'x' ? Math.sign(pos.z - w.cz) || 1 : 0;
    const along = w.axis === 'x' ? Math.abs(pos.x - w.cx) : Math.abs(pos.z - w.cz);
    const out = w.axis === 'x' ? Math.abs(pos.z - w.cz) : Math.abs(pos.x - w.cx);
    if (along > w.w / 2 + 0.5 || out > 1.6) continue;
    if (d < bd) { bd = d; best = { win: w, dir: new THREE.Vector3(-nx, 0, -nz) }; }
  }
  if (!best) return null;
  const w = best.win, dir = best.dir;
  const tx = w.axis === 'x' ? 1 : 0, tz = w.axis === 'x' ? 0 : 1;   // tangent along the wall
  const free = (x, z) => {
    const y = w.floorY || 0;
    return solidsNear({ x, z }).every(b => !(x + 0.34 > b.min.x && x - 0.34 < b.max.x &&
      z + 0.34 > b.min.z && z - 0.34 < b.max.z && y + 1.45 > b.min.y && y < b.max.y - 0.001));
  };
  // landing spot on the far side: prefer straight through, then further / offset (furniture, stairs)
  for (const dist of [1.18, 1.5, 1.85, 2.25]) for (const off of [0, 0.75, -0.75, 1.25, -1.25]) {
    const x = w.cx + dir.x * dist + tx * off, z = w.cz + dir.z * dist + tz * off;
    if (free(x, z)) { best.to = new THREE.Vector3(x, w.floorY || 0, z); return best; }
  }
  return null;
}
