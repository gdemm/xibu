// 输入：电脑 WASD + 鼠标；手机 左摇杆 + 右半屏拖动看 + 按钮
export class Input {
  constructor(canvas, touch) {
    this.c = canvas; this.touch = touch; this.k = {}; this.mx = 0; this.my = 0; this.mouseL = false; this.mouseR = false;
    this.joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 }; this.look = { id: null, x: 0, y: 0 }; this.btn = {}; this.once = {}; this.rotated = false; this.sens = 1;
    addEventListener('keydown', (e) => { if (e.repeat) return; this.k[e.code] = true; if (e.code === 'KeyF') this.once.car = true; if (e.code === 'KeyR') this.once.reload = true; if (e.code === 'KeyQ') this.once.swap = true; if (e.code === 'Space') { this.once.jump = true; e.preventDefault(); } });
    addEventListener('keyup', (e) => { this.k[e.code] = false; });
    canvas.addEventListener('mousedown', (e) => { if (this.touch) return; if (document.pointerLockElement !== canvas) { this.lock(); return; } if (e.button === 0) this.mouseL = true; if (e.button === 2) this.mouseR = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseL = false; if (e.button === 2) this.mouseR = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas && Math.abs(e.movementX) < 250 && Math.abs(e.movementY) < 250) { this.mx += e.movementX; this.my += e.movementY; } });
    // 触屏
    const pt = (t) => this.rotated ? { x: t.clientY, y: innerWidth - t.clientX } : { x: t.clientX, y: t.clientY };
    const W = () => this.rotated ? innerHeight : innerWidth;
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    this.c.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) { const p = pt(t);
        if (p.x < W() * 0.4 && this.joy.id === null) { this.joy.id = t.identifier; this.joy.ox = p.x; this.joy.oy = p.y; this.joy.x = this.joy.y = 0; stick.style.left = (p.x - 60) + 'px'; stick.style.top = (p.y - 60) + 'px'; stick.classList.add('on'); }
        else if (this.look.id === null) { this.look.id = t.identifier; this.look.x = p.x; this.look.y = p.y; } }
      e.preventDefault();
    }, { passive: false });
    this.c.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) { const p = pt(t);
        if (t.identifier === this.joy.id) { let dx = p.x - this.joy.ox, dy = p.y - this.joy.oy; const d = Math.hypot(dx, dy), m = 55; if (d > m) { dx *= m / d; dy *= m / d; } this.joy.x = dx / m; this.joy.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; }
        if (t.identifier === this.look.id) { this.mx += (p.x - this.look.x) * 2.2; this.my += (p.y - this.look.y) * 2.2; this.look.x = p.x; this.look.y = p.y; } }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === this.joy.id) { this.joy.id = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; stick.classList.remove('on'); } if (t.identifier === this.look.id) this.look.id = null; } };
    this.c.addEventListener('touchend', end); this.c.addEventListener('touchcancel', end);
    // 按钮：按住型（开火、瞄准、冲刺、刹车）和点一下型（上车、换弹、跳）
    for (const b of document.querySelectorAll('#touch [data-k]')) {
      const k = b.dataset.k;
      const on = (e) => { this.btn[k] = true; this.once[k] = true; b.classList.add('down'); e.preventDefault(); e.stopPropagation();
        // 开火按钮也能拖着转镜头
        if (k === 'fire' && e.changedTouches) { const t = e.changedTouches[0], p = pt(t); this.fireT = { id: t.identifier, x: p.x, y: p.y }; } };
      const off = (e) => { this.btn[k] = false; b.classList.remove('down'); if (k === 'fire') this.fireT = null; e.preventDefault(); };
      b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
      b.addEventListener('touchmove', (e) => { if (k !== 'fire' || !this.fireT) return; for (const t of e.changedTouches) if (t.identifier === this.fireT.id) { const p = pt(t); this.mx += (p.x - this.fireT.x) * 2.2; this.my += (p.y - this.fireT.y) * 2.2; this.fireT.x = p.x; this.fireT.y = p.y; } e.preventDefault(); }, { passive: false });
      b.addEventListener('mousedown', on); b.addEventListener('mouseup', off);
    }
  }
  lock() { if (!this.touch) this.c.requestPointerLock?.(); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  read() {
    const k = this.k;
    let x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), y = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    if (this.joy.id !== null) { x = this.joy.x; y = -this.joy.y; }
    const s = 0.0026 * this.sens;
    const o = { x, y, lookX: this.mx * s, lookY: this.my * s, fire: this.mouseL || !!this.btn.fire, aim: this.mouseR || !!this.btn.aim,
      sprint: !!k.ShiftLeft || (this.joy.id !== null && Math.hypot(this.joy.x, this.joy.y) > 0.92) || !!this.btn.sprint,
      jump: !!this.once.jump || (!!k.Space), car: !!this.once.car, reload: !!this.once.reload, swap: !!this.once.swap, walk: !!(k.ControlLeft || k.AltLeft), analog: this.joy.id !== null };
    if (this.btn.jump) o.jump = true;
    this.mx = this.my = 0; this.once = {};
    return o;
  }
}
