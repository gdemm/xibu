// 自动驾驶 (2026-11): the player's car follows the road network (center lines of the axis-aligned road strips: 环岛路,
// coast roads, spurs) toward a destination (the next safe zone's centre), then leaves the road for the last stretch.
// Pure pursuit on the route + three look-ahead rays for obstacles + a stuck/reverse fallback. Output = the same
// throttle / steer a thumb would give, so driveVehicle() and collisions are unchanged. Any manual input cancels it (main.js).

let GRAPH = null, GRAPH_ROADS = null;
function buildGraph(roads) {
  const lines = roads.map(([x0, z0, x1, z1]) => (x1 - x0 >= z1 - z0) ? { h: true, c: (z0 + z1) / 2, a: x0, b: x1, w: z1 - z0 } : { h: false, c: (x0 + x1) / 2, a: z0, b: z1, w: x1 - x0 });
  const nodes = [], key = new Map();
  const node = (x, z) => { const k = Math.round(x) + ',' + Math.round(z); let i = key.get(k); if (i == null) { i = nodes.length; key.set(k, i); nodes.push({ x, z, n: [] }); } return i; };
  const onLine = lines.map(() => []);
  lines.forEach((L, i) => { onLine[i].push([L.a + 2, node(...(L.h ? [L.a + 2, L.c] : [L.c, L.a + 2]))], [L.b - 2, node(...(L.h ? [L.b - 2, L.c] : [L.c, L.b - 2]))]); });
  for (let i = 0; i < lines.length; i++) for (let j = 0; j < lines.length; j++) {
    const A = lines[i], B = lines[j]; if (!A.h || B.h) continue;            // horizontal x vertical crossings
    const pad = Math.max(A.w, B.w) / 2 + 1;
    if (B.c >= A.a - pad && B.c <= A.b + pad && A.c >= B.a - pad && A.c <= B.b + pad) { const k = node(B.c, A.c); onLine[i].push([B.c, k]); onLine[j].push([A.c, k]); }
  }
  // parallel strips that overlap (the short joiner pieces): link their nearest end nodes
  lines.forEach((L, i) => {
    const pts = onLine[i].sort((p, q) => p[0] - q[0]);
    for (let k = 1; k < pts.length; k++) { const a = pts[k - 1][1], b = pts[k][1]; if (a !== b) { const d = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z); nodes[a].n.push([b, d]); nodes[b].n.push([a, d]); } }
  });
  return { nodes, lines };
}
function nearestOnRoads(G, x, z) {
  let best = null, bd = 1e9;
  G.lines.forEach((L, i) => {
    const t = Math.max(L.a + 2, Math.min(L.b - 2, L.h ? x : z)), px = L.h ? t : L.c, pz = L.h ? L.c : t, d = Math.hypot(px - x, pz - z);
    if (d < bd) { bd = d; best = { i, x: px, z: pz, d }; }
  });
  return best;
}
// node ids on line i (sorted along it)
function lineNodes(G, i) { const L = G.lines[i]; return G.nodes.map((n, k) => [k, n]).filter(([, n]) => L.h ? Math.abs(n.z - L.c) < 0.6 && n.x >= L.a - 4 && n.x <= L.b + 4 : Math.abs(n.x - L.c) < 0.6 && n.z >= L.a - 4 && n.z <= L.b + 4).map(([k]) => k); }
function route(G, sx, sz, tx, tz) {
  const s = nearestOnRoads(G, sx, sz), t = nearestOnRoads(G, tx, tz);
  if (!s || !t) return [{ x: tx, z: tz }];
  const pts = [];
  if (s.d > 3) pts.push({ x: s.x, z: s.z, road: 1 });
  if (s.i === t.i) { pts.push({ x: t.x, z: t.z, road: 1 }); }
  else {
    // Dijkstra from the start projection (virtual node) over the graph to the target projection
    const N = G.nodes, dist = new Float64Array(N.length).fill(1e9), prev = new Int32Array(N.length).fill(-1), done = new Uint8Array(N.length);
    for (const k of lineNodes(G, s.i)) dist[k] = Math.hypot(N[k].x - s.x, N[k].z - s.z);
    const goal = new Set(lineNodes(G, t.i)); let end = -1, endD = 1e9;
    for (;;) {
      let c = -1, cd = 1e9; for (let k = 0; k < N.length; k++) if (!done[k] && dist[k] < cd) { cd = dist[k]; c = k; }
      if (c < 0) break; done[c] = 1;
      if (goal.has(c)) { const tot = cd + Math.hypot(N[c].x - t.x, N[c].z - t.z); if (tot < endD) { endD = tot; end = c; } }
      for (const [nb, w] of N[c].n) if (cd + w < dist[nb]) { dist[nb] = cd + w; prev[nb] = c; }
    }
    const chain = []; for (let k = end; k >= 0; k = prev[k]) chain.unshift({ x: N[k].x, z: N[k].z, road: 1 });
    pts.push(...chain, { x: t.x, z: t.z, road: 1 });
  }
  pts.push({ x: tx, z: tz });
  return pts;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// returns { thr, st, done, msg } for this frame. A = per-car autopilot state (v.auto)
export function autoDrive(v, dt, map, vehicles, dest, opt = {}) {
  if (!map.roads?.length) return { thr: 0, st: 0, done: true, msg: '这张地图没有道路' };
  if (GRAPH_ROADS !== map.roads) { GRAPH = buildGraph(map.roads); GRAPH_ROADS = map.roads; }
  if (!Number.isFinite(v.pos.x) || !Number.isFinite(v.pos.z)) return { thr: 0, st: 0, done: false };
  v.stillT = Math.abs(v.speed) < 0.5 ? (v.stillT || 0) + dt : 0;
  const A = v.auto || (v.auto = {});
  if (!A.path || Math.hypot(A.dest.x - dest.x, A.dest.z - dest.z) > 15 || (A.repath -= dt) < 0) {
    A.path = route(GRAPH, v.pos.x, v.pos.z, dest.x, dest.z); A.dest = { x: dest.x, z: dest.z }; A.repath = 6; A.wp = 0;
  }
  const P = A.path;
  // advance past waypoints we've reached (or that are behind us on the way to the next one)
  while (A.wp < P.length - 1) { const w = P[A.wp]; if (Math.hypot(w.x - v.pos.x, w.z - v.pos.z) < 5 + Math.abs(v.speed) * 0.25) A.wp++; else break; }
  const last = P[P.length - 1], toEnd = Math.hypot(last.x - v.pos.x, last.z - v.pos.z);
  if (toEnd < (opt.arrive || 6)) return { thr: v.speed > 0.5 ? -1 : 0, st: 0, done: Math.abs(v.speed) < 0.6, msg: opt.arriveMsg || '已到达安全区，自动驾驶结束' };
  const w = P[A.wp], fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
  // keep to the right-hand lane on road legs (target shifted 1.7 m right of the leg's direction)
  // pure pursuit: aim at a point ~9 m (+ speed) ahead along the current leg, shifted into the lane
  let wx = w.x, wz = w.z; const pw = A.wp > 0 ? P[A.wp - 1] : null;
  if (w.road && pw && pw.road) {
    const lx = w.x - pw.x, lz = w.z - pw.z, ll = Math.hypot(lx, lz) || 1, ux = lx / ll, uz = lz / ll;
    const along = Math.min(ll, Math.max(0, (v.pos.x - pw.x) * ux + (v.pos.z - pw.z) * uz) + 9 + Math.abs(v.speed) * 0.4);
    wx = pw.x + ux * along - uz * 1.7; wz = pw.z + uz * along + ux * 1.7;
  }
  // bypass: a stopped / slow car sits in our way -> drive to a point beside and past it, then rejoin the lane
  const Lx = -Math.cos(v.yaw), Lz = Math.sin(v.yaw);                    // left of our heading
  A.bypT = (A.bypT || 0) - dt; A.badT = (A.badT || 0) - dt;
  if (!(A.bypT > 0)) {
    A.byp = null; let blk = null, bd = 10 + Math.abs(v.speed) * 0.9;
    for (const o of vehicles) { if (o === v || Math.abs(o.speed || 0) > 2.5 || !o.T) continue;
      if (!opt.eager && o.civ && !((o.stillT || 0) > 2.5)) continue;   // traffic queues behind cars that only paused; it overtakes cars that stay stopped
      const ox = o.pos.x - v.pos.x, oz = o.pos.z - v.pos.z, al = ox * fx + oz * fz, lat = ox * Lx + oz * Lz;
      if (al > 0 && al < bd && Math.abs(lat) < o.T.wid + v.T.wid + 0.7) { bd = al; blk = { o, lat }; } }
    if (blk) {
      const o = blk.o, clear = o.T.wid + v.T.wid + 1.9, eye = { x: v.pos.x, y: 0.9, z: v.pos.z };
      // near lateral point (not far past it): steep enough angle to actually get beside the blocker
      const cand = [1, -1].map(sd => { const bx = o.pos.x + Lx * sd * clear + fx * (o.T.len + 0.5), bz = o.pos.z + Lz * sd * clear + fz * (o.T.len + 0.5), dx = bx - v.pos.x, dz = bz - v.pos.z, dl = Math.hypot(dx, dz) || 1;
        const free = map.rayWorld(eye, { x: dx / dl, y: 0, z: dz / dl }, dl) >= dl - 0.5; return { sd, bx, bz, free, pref: (sd > 0 ? 0.5 : 0) - sd * blk.lat - (A.badT > 0 && A.bad === sd ? 6 : 0) }; });
      const pick = cand.filter(c => c.free).sort((a, b) => b.pref - a.pref)[0] || cand.sort((a, b) => b.pref - a.pref)[0];
      A.byp = { x: pick.bx, z: pick.bz, sd: pick.sd, ox: o.pos.x, oz: o.pos.z, clear }; A.bypT = 4.5;
    }
  }
  if (A.byp) { const ax = A.byp.x - v.pos.x, az = A.byp.z - v.pos.z; if (Math.hypot(ax, az) < 3 || ax * fx + az * fz < 0) { A.byp = null; A.bypT = 0.4; }
    else { // until we're actually beside the blocker, aim diagonally (far-point pursuit is too shallow and clips it)
      const relx = v.pos.x - A.byp.ox, relz = v.pos.z - A.byp.oz, latNow = relx * Lx + relz * Lz;
      if (Math.abs(latNow) < A.byp.clear - 0.4) { wx = v.pos.x + fx * 3.2 + Lx * A.byp.sd * 3.6; wz = v.pos.z + fz * 3.2 + Lz * A.byp.sd * 3.6; }
      else { wx = A.byp.x; wz = A.byp.z; } } }
  let want = Math.atan2(-(wx - v.pos.x), -(wz - v.pos.z));
  // next corner: slow down for it
  const nx = P[Math.min(P.length - 1, A.wp + 1)], turnAhead = Math.abs(wrap(Math.atan2(-(nx.x - w.x), -(nx.z - w.z)) - want));
  const dW = Math.hypot(w.x - v.pos.x, w.z - v.pos.z);
  // obstacles: three probes ahead (walls / props via the ray grid, other cars via the footprint test)
  const look = 7 + Math.abs(v.speed) * 0.7, eye = { x: v.pos.x, y: 0.9, z: v.pos.z };
  const probe = (a) => { const d = { x: -Math.sin(v.yaw + a), y: 0, z: -Math.cos(v.yaw + a) }; let r = map.rayWorld(eye, d, look);
    for (const o of vehicles) { if (o === v) continue; const ox = o.pos.x - v.pos.x, oz = o.pos.z - v.pos.z, al = ox * d.x + oz * d.z; if (al > 0 && al < r && Math.abs(ox * -d.z + oz * d.x) < o.T.wid + v.T.wid + 0.4) r = Math.max(0, al - o.T.len); }
    return r; };
  A.pT = (A.pT || 0) - dt;
  if (A.pT <= 0) { A.pT = 0.1; A.pc = probe(0); A.pl = probe(0.2); A.pr = probe(-0.2); A.pll = probe(0.55); A.prr = probe(-0.55); A.pb = probe(Math.PI); }   // 10 Hz is plenty at these speeds
  let avoid = 0; if (A.pc < look * 0.95 || A.pl < look * 0.4 || A.pr < look * 0.4) avoid = (A.pl + A.pll * 0.7 > A.pr + A.prr * 0.7 ? 1 : -1) * (1 - Math.min(A.pc, A.pl, A.pr) / look);
  want += avoid * (A.byp ? 0.15 : 0.9);   // bypass target already picks the side; probes must not fight it
  const err = wrap(want - v.yaw);
  const cruise = opt.cruise ? Math.min(v.T.max * 0.85, opt.cruise) : Math.min(v.T.max * 0.6, 14);
  let tgt = cruise * (1 - Math.min(0.6, Math.abs(err) * 0.6));
  if (dW < 18 && turnAhead > 0.6) tgt = Math.min(tgt, 7);
  if (A.pc < look * 0.6) tgt = Math.min(tgt, A.byp ? Math.max(4, 3 + A.pc * 0.5) : 3 + A.pc * 0.5);
  if (A.byp) tgt = Math.min(tgt, 4.5);
  tgt = Math.min(tgt, 3 + toEnd * 0.6);

  // ---- obstacle escape / detour start (2026-12-16): obstacle dead ahead used to mean drive into it,
  // reverse straight, drive into it again forever. Now: pick the clearer side (wide probes + waypoint
  // side), reverse with the wheel turned so the nose swings toward that side, then drive to a searched
  // free detour point beside/past the obstacle, then rejoin the route. Retries go wider / other side.
  const pointFree = (x, z) => {
    const list = map.near ? map.near({ x, z }) : map.solids, pad = v.T.wid + 0.5;
    for (const b of list) { if (b.max.y < 0.6 || b.min.y > 1.6) continue; if (x + pad > b.min.x && x - pad < b.max.x && z + pad > b.min.z && z - pad < b.max.z) return false; }
    for (const o of vehicles) { if (o !== v && o.T && Math.hypot(o.pos.x - x, o.pos.z - z) < o.T.len + v.T.wid + 1.6) return false; }
    const B = map.bounds; return !B || (x > B.minX - 4 && x < B.maxX + 4 && z > B.minZ - 4 && z < B.maxZ + 4);
  };
  const pickSide = () => {
    let sl = A.pl + A.pll * 0.7, sr = A.pr + A.prr * 0.7;
    if (err > 0.15) sl += 2.5; else if (err < -0.15) sr += 2.5;              // waypoint side first
    if (A.badT > 0) { if (A.bad > 0) sl -= 7; else sr -= 7; }               // side that just failed
    return sl >= sr ? 1 : -1;                                                // +1 = left
  };
  const detourPoint = (sd, tries) => {
    let best = null, bs = -1e9;
    for (const s of [sd, -sd]) for (const lat of [4.2, 6, 8, 10.5, 13.5]) for (const fwd of [A.pc + 4, A.pc + 7, 3, 0.5]) {
      const x = v.pos.x + Lx * s * (lat + tries * 1.6) + fx * fwd, z = v.pos.z + Lz * s * (lat + tries * 1.6) + fz * fwd;
      if (!pointFree(x, z)) continue;
      const dx = x - v.pos.x, dz = z - v.pos.z, dl = Math.hypot(dx, dz) || 1;
      const clear = map.rayWorld(eye, { x: dx / dl, y: 0, z: dz / dl }, dl) >= dl - 0.6;
      const score = (s === sd ? 6 : 0) + (clear ? 8 : 0) - lat * 0.55 - Math.abs(fwd - (A.pc + 4)) * 0.3;
      if (score > bs) { bs = score; best = { x, z, sd: s }; }
    }
    return best || { x: v.pos.x + Lx * sd * 6, z: v.pos.z + Lz * sd * 6, sd };
  };
  const revThr = () => Math.max(-0.85, Math.min(0.6, (-4.5 - v.speed) / 2.5));   // escape reverse capped ~16 km/h
  const startEscape = () => {
    const sd = pickSide();
    A.esc = { sd, phase: ((A.pb > 2.2 && A.pc < v.T.len + 2.2) || ((A.escTries || 0) > 0 && A.pb > 1.6)) ? 'rev' : 'fwd', t: 0, sx: v.pos.x, sz: v.pos.z, tries: A.escTries || 0, tgt: null };
    if (A.esc.phase === 'fwd') A.esc.tgt = detourPoint(sd, A.esc.tries);
    A.stuck = 0; A.progT = 0; A.byp = null; A.bypT = 0.4;
  };
  A.escCd = Math.max(0, (A.escCd || 0) - dt);
  if (A.esc) {
    const E = A.esc; E.t += dt;
    if (E.phase === 'rev') {
      const backed = Math.hypot(v.pos.x - E.sx, v.pos.z - E.sz);
      // reverse until there's room to arc around (or rear closes in / timeout), nose swinging to E.sd:
      // reversing, steer +E.sd turns the nose toward E.sd (sign flips vs forward).
      if ((E.t > 0.8 && (A.pc > v.T.len + 4.6 || backed > 5)) || E.t > 2.4 || (E.t > 0.4 && A.pb < 1.4)) {
        E.phase = 'fwd'; E.t = 0; E.tgt = detourPoint(E.sd, E.tries);
      } else return { thr: revThr(), st: E.sd, done: false };
    }
    if (E.phase === 'fwd') {
      const dx = E.tgt.x - v.pos.x, dz = E.tgt.z - v.pos.z, dd = Math.hypot(dx, dz);
      const e2 = wrap(Math.atan2(-dx, -dz) - v.yaw);
      if (dd < 2.6 || (E.t > 1.2 && dx * fx + dz * fz < -1) || E.t > 7) {
        A.esc = null; A.escCd = 1.6; A.escTries = 0; A.path = null; A.progT = 0;   // rejoin route fresh
      } else {
        if (A.pc < v.T.len + 2.4 && Math.abs(v.speed) < 1 && E.t > 1) {   // detour still blocked: wider / other side
          A.bad = E.tgt.sd; A.badT = 6; A.escTries = (A.escTries || 0) + 1; A.esc = null; startEscape();
          return { thr: -0.4, st: 0, done: false };
        }
        const t2 = Math.min(6, 2.5 + dd * 0.5) * (1 - Math.min(0.55, Math.abs(e2) * 0.55));
        return { thr: Math.max(-1, Math.min(1, (t2 - v.speed) / 2.5)), st: Math.max(-1, Math.min(1, -e2 * 2.4)), done: false };
      }
    }
  }
  // triggers: nose-close obstacle at low speed (don't drive into it in the first place), a plain stuck
  // timer, and a progress watchdog (collision bounce can keep |speed| up while going nowhere).
  const noseClose = A.pc < v.T.len + 2.4 && Math.abs(v.speed) < 5 && (!A.byp || A.pc < v.T.len + 0.9);   // vehicle bypass already steering around: let it work
  if (Math.abs(v.speed) < 0.8 && tgt > 2) A.stuck = (A.stuck || 0) + dt; else A.stuck = 0;
  A.progT = (A.progT || 0) + dt;
  if (A.progT > 1.4) { const moved = Math.hypot(v.pos.x - (A.progX ?? v.pos.x), v.pos.z - (A.progZ ?? v.pos.z));
    A.progX = v.pos.x; A.progZ = v.pos.z; A.progT = 0; A.noProg = (tgt > 2.5 && moved < 0.6 && toEnd > 8) ? (A.noProg || 0) + 1 : 0; }
  if (!A.escCd && toEnd > 8 && (noseClose || A.stuck > 0.8 || A.noProg >= 2)) {
    if (A.pb < 2.2 && A.pc > v.T.len + 1 && A.stuck < 2.5 && !A.noProg) return { thr: v.speed > 0.3 ? -1 : 0, st: 0, done: false }; // boxed in: wait, don't ram either way
    startEscape();
    const E = A.esc;
    return E.phase === 'rev' ? { thr: revThr(), st: E.sd, done: false }
      : { thr: 0.5, st: Math.max(-1, Math.min(1, -wrap(Math.atan2(-(E.tgt.x - v.pos.x), -(E.tgt.z - v.pos.z)) - v.yaw) * 2.4)), done: false };
  }
  if (noseClose) tgt = Math.min(tgt, 2.2);   // creep, never charge a close obstacle
  const st = Math.max(-1, Math.min(1, -err * 2.2));
  const thr = Math.max(-1, Math.min(1, (tgt - v.speed) / 3));
  return { thr, st, done: false };
}
// GPS route (road waypoints then the target) for the minimap / on-foot auto-path
export function routePath(map, sx, sz, tx, tz) {
  if (!map.roads?.length) return [{ x: tx, z: tz }];
  if (GRAPH_ROADS !== map.roads) { GRAPH = buildGraph(map.roads); GRAPH_ROADS = map.roads; }
  return route(GRAPH, sx, sz, tx, tz);
}
export function resetAuto(v) { if (v) v.auto = null; }
