// 2026-11-26 游戏内开发者控制台: 设置 → 开发者控制台, 电脑按 ` 键. 打开时游戏暂停.
import { spawnVehicles, VTYPES } from './vehicles.js';
import { addCash, refreshWantedHud } from './wanted.js';
import { g7Dev } from './gta7.js';

const $ = (id) => document.getElementById(id);
const HELP = [
  'help — 命令列表', 'money 10000 — 加钱', 'stars 0..6 — 设通缉星级', 'god — 无敌开关', 'heal — 回满血',
  'tp x z | tp lina|yard|bank|safe|spray|shell|wp — 传送（wp=当前 GPS 目标）', 'pos — 当前坐标',
  'car muscle|coupe|convert|pickup|police|moto|jeep|boat|heli — 面前刷车',
  'time noon|dusk|night|dawn — 换天色', 'speed 1|10 — 时间流速', 'weather clear|rain|storm|fog — 换天气（锁定）',
  'chapter 1|2|3 — 开始主线章节', 'skip — 跳过当前章节', 'nos — 装氮气', 'eng 0..3 — 引擎等级',
  'shells | shells reset — 贝壳进度', 'reset — 清空主线/贝壳/改装存档', 'fps — 帧率显示开关', 'clear — 清屏',
];
const QUICK = ['help', 'money 10000', 'stars 0', 'god', 'time night', 'weather rain', 'car muscle', 'tp wp', 'nos', 'pos'];

export function setupConsole({ G, P, WH, toonify, showFps }) {
  if ($('devCon')) return;
  const d = document.createElement('div'); d.id = 'devCon'; d.className = 'hidden';
  d.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:90;width:min(720px,92vw);background:rgba(6,8,14,.94);border:1px solid #3c4a5c;border-radius:10px;color:#cfe;font:12px ui-monospace,Menlo,Consolas,monospace;padding:8px';
  d.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="color:#7fd">开发者控制台</b><button data-x style="background:#c0563a;color:#fff;border:0;border-radius:6px;padding:3px 10px">关闭</button></div>' +
    '<div id="dcLog" style="max-height:34vh;overflow:auto;white-space:pre-wrap;line-height:1.35"></div>' +
    '<div id="dcQuick" style="display:flex;flex-wrap:wrap;gap:4px;margin:6px 0">' + QUICK.map(q => `<button data-q="${q}" style="background:#1d2633;color:#9fe;border:1px solid #33445a;border-radius:6px;padding:4px 7px;font:inherit">${q}</button>`).join('') + '</div>' +
    '<div style="display:flex;gap:6px"><span style="color:#7fd;align-self:center">&gt;</span><input id="dcIn" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;background:#0d121a;color:#fff;border:1px solid #33445a;border-radius:6px;padding:6px;font:inherit"><button data-run style="background:#2c7a5a;color:#fff;border:0;border-radius:6px;padding:4px 12px">执行</button></div>';
  document.body.appendChild(d);
  const log = $('dcLog'), inp = $('dcIn'), hist = []; let hi = 0, wasPaused = false;
  const out = (t, c = '#cfe') => { const l = document.createElement('div'); l.style.color = c; l.textContent = t; log.appendChild(l); log.scrollTop = 1e9; };
  const open = () => { d.classList.remove('hidden'); wasPaused = G.paused; G.paused = true; if (document.pointerLockElement) document.exitPointerLock(); if (!log.childNodes.length) out('输入 help 看命令。打开时游戏暂停。', '#8ab'); };
  const close = () => { d.classList.add('hidden'); G.paused = wasPaused; inp.blur(); };
  const toggle = () => d.classList.contains('hidden') ? open() : close();
  G.devConsole = { open, close, toggle, run: (s) => run(s) };
  const here = () => { const c = WH.inCar?.(); return c ? c.pos : G.player?.pos; };
  function tp(x, z) {
    const c = WH.inCar?.(); if (c) { c.pos.x = x; c.pos.z = z; c.speed = 0; } else if (G.player) { G.player.pos.x = x; G.player.pos.z = z; G.player.pos.y = 0; G.player.vy = 0; }
    return `传送到 ${x.toFixed(1)}, ${z.toFixed(1)}`;
  }
  function run(line) {
    line = String(line || '').trim(); if (!line) return; out('> ' + line, '#7fd'); hist.push(line); hi = hist.length;
    const [cmd, ...a] = line.split(/\s+/); const A = a[0];
    try {
      if (G.state !== 'playing' && !['help', 'clear', 'fps'].includes(cmd)) return out('先开一局再用', '#fa8');
      if (cmd === 'help') return HELP.forEach(l => out(l));
      if (cmd === 'clear') { log.innerHTML = ''; return; }
      if (cmd === 'fps') { const on = showFps(); return out('帧率显示 ' + (on ? '开' : '关')); }
      if (cmd === 'money') { const n = Math.round(+A || 10000); if (!G.wanted) return out('这个模式没有现金', '#fa8'); addCash(G, n); return out(`现金 +$${n}，现在 $${G.wanted.cash}`); }
      if (cmd === 'stars') { const W = G.wanted; if (!W) return out('这个模式没有通缉', '#fa8'); W.stars = Math.max(0, Math.min(6, +A || 0)); if (!W.stars) { W.heat = 0; W.lostT = 0; } refreshWantedHud(G); return out('通缉 ' + W.stars + ' 星'); }
      if (cmd === 'god') { G.god = !G.god; return out('无敌 ' + (G.god ? '开' : '关')); }
      if (cmd === 'heal') { if (G.player) G.player.hp = 100; return out('满血'); }
      if (cmd === 'pos') { const p = here(); return out(p ? `x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}` : '无'); }
      if (cmd === 'tp') {
        if (a.length >= 2 && isFinite(+a[0]) && isFinite(+a[1])) return out(tp(+a[0], +a[1]));
        const F = G.freeState, w = g7Dev(G, WH, 'where'), g6 = G.g6, life = G.life;
        const spots = { lina: w?.lina, yard: w?.yard, shell: w?.shell, bank: g6?.bank, safe: F?.safe, spray: F?.spray,
          wp: life?.job?.tgt || (g6?.heist && g6.heist.tgt) || G.g7?.story?.tgt };
        const s = spots[A]; if (!s) return out('没有这个地点（或当前没有目标）', '#fa8'); return out(A === 'shell' ? tp(s.x, s.z) : tp(s.x + 2, s.z + 2));
      }
      if (cmd === 'car') {
        const type = A || 'muscle'; if (!VTYPES[type]) return out('车型: ' + Object.keys(VTYPES).join(' '), '#fa8');
        const p = G.player.pos, y = G.player.yaw || 0, x = p.x - Math.sin(y) * 4, z = p.z - Math.cos(y) * 4;
        const [v] = spawnVehicles(WH.scene, { kind: 'island', vehicleSpots: [[type, x, z, y]] }); if (!v) return out('刷车失败', '#f88');
        toonify?.(v.mesh); (G.vehicles = G.vehicles || []).push(v); return out(`刷出 ${VTYPES[type].name || type}`);
      }
      const r = g7Dev(G, WH, cmd, A);
      if (r != null) return out(typeof r === 'string' ? r : JSON.stringify(r));
      out('未知命令：' + cmd + '（输入 help）', '#fa8');
    } catch (e) { out('出错：' + e.message, '#f88'); }
  }
  ['pointerdown', 'touchstart', 'mousedown'].forEach(ev => d.addEventListener(ev, e => e.stopPropagation(), { passive: true }));
  d.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.x != null) close(); else if (b.dataset.run != null) { run(inp.value); inp.value = ''; } else if (b.dataset.q) run(b.dataset.q); });
  inp.addEventListener('keydown', (e) => { e.stopPropagation();
    if (e.key === 'Enter') { run(inp.value); inp.value = ''; }
    else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); inp.value = hist[hi] || ''; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { hi = Math.min(hist.length, hi + 1); inp.value = hist[hi] || ''; e.preventDefault(); }
    else if (e.key === 'Escape' || e.key === '`') { e.preventDefault(); close(); } });
  inp.addEventListener('keyup', e => e.stopPropagation());
  addEventListener('keydown', (e) => { if (e.code === 'Backquote' && !e.repeat && document.activeElement !== inp && G.state === 'playing') { e.preventDefault(); toggle(); if (!d.classList.contains('hidden')) setTimeout(() => inp.focus(), 0); } });
}
