// 觸控搖桿(左半邊)、視角拖曳(右半邊)、按鈕、鍵盤。輸出 x(右正)、y(上正)、gun、boost、missile(單次)。
import { joystick } from './logic.js?v=14';

export class Input {
  constructor(layer) {
    this.x = 0; this.y = 0;
    this.gun = false; this.boost = false; this.missileQueued = false; this.flareQueued = false;
    this.invert = false;
    this.enabled = false;
    this.stickId = null; this.stickOrigin = { x: 0, y: 0 }; this.stickVal = { x: 0, y: 0 };
    this.lookId = null; this.lookLast = { x: 0, y: 0 }; this.look = { x: 0, y: 0 };
    this.keys = new Set();
    this.stickEl = document.getElementById('stick');
    this.knob = this.stickEl.querySelector('i');
    this.layer = layer;

    layer.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e));

    this.holdButton('btnGun', (v) => { this.gun = v; });
    this.holdButton('btnBoost', (v) => { this.boost = v; });
    const msl = document.getElementById('btnMsl');
    msl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.missileQueued = true; msl.classList.add('active'); });
    msl.addEventListener('pointerup', () => msl.classList.remove('active'));
    msl.addEventListener('pointercancel', () => msl.classList.remove('active'));
    const flr = document.getElementById('btnFlare');
    flr.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.flareQueued = true; flr.classList.add('active'); });
    flr.addEventListener('pointerup', () => flr.classList.remove('active'));
    flr.addEventListener('pointercancel', () => flr.classList.remove('active'));

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF' && !e.repeat) this.missileQueued = true;
      if (e.code === 'KeyE' && !e.repeat) this.flareQueued = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('resize', () => { if (this.stickId === null) { const h = this.home(); this.placeStick(h.x, h.y); } });
    window.addEventListener('blur', () => { this.keys.clear(); this.gun = false; this.boost = false; });
  }

  holdButton(id, set) {
    const el = document.getElementById(id);
    const on = (e) => {
      e.preventDefault(); e.stopPropagation(); set(true); el.classList.add('active');
      try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件或不支援時略過 */ }
    };
    const off = () => { set(false); el.classList.remove('active'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('lostpointercapture', off);
  }

  // 按鈕區(含按鈕之間的空隙、外圍一圈)不當成搖桿:手指沒按準按鈕時,不會變成在轉向
  inButtonZone(x, y) {
    const r = document.getElementById('controls').getBoundingClientRect();
    const pad = 18;
    return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  }

  // 搖桿的固定位置:畫面左下
  home() {
    if (!this.probe) {
      this.probe = document.createElement('div');
      this.probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
      document.body.appendChild(this.probe);
    }
    const cs = getComputedStyle(this.probe);
    const sl = parseFloat(cs.paddingLeft) || 0; const sb = parseFloat(cs.paddingBottom) || 0;
    return { x: 96 + sl, y: window.innerHeight - 104 - sb };
  }

  placeStick(x, y) { this.stickEl.style.left = `${x}px`; this.stickEl.style.top = `${y}px`; }

  // 左半邊:搖桿(按在搖桿附近就以搖桿中心為原點,按在別處就把搖桿移到手指下);
  // 右半邊(按鈕以外):拖曳轉視角,放開後鏡頭自己回到機尾
  onDown(e) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType !== 'mouse' && this.inButtonZone(e.clientX, e.clientY)) return;
    if (e.clientX < window.innerWidth / 2) {
      if (this.stickId !== null) return;
      this.stickId = e.pointerId;
      const h = this.home();
      const near = Math.hypot(e.clientX - h.x, e.clientY - h.y) < 110;
      this.stickOrigin = near ? h : { x: e.clientX, y: e.clientY };
      this.placeStick(this.stickOrigin.x, this.stickOrigin.y);
      this.stickEl.classList.add('active');
      this.onMove(e);
    } else {
      if (this.lookId !== null) return;
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
    }
  }

  onMove(e) {
    if (e.pointerId === this.lookId) {
      e.preventDefault();
      const lk = this.look;
      lk.x = Math.max(-2.9, Math.min(2.9, lk.x - (e.clientX - this.lookLast.x) * 0.009));
      lk.y = Math.max(-1.1, Math.min(0.8, lk.y + (e.clientY - this.lookLast.y) * 0.007));   // 往上拖看上方,可以看得比較高
      this.lookLast = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.pointerId !== this.stickId) return;
    e.preventDefault();
    let dx = e.clientX - this.stickOrigin.x;
    let dy = e.clientY - this.stickOrigin.y;
    // 手指拉超過半徑時,中心點跟著手指走:往反方向一拉就立刻反向,不用先拉回原點
    const R = 60; const m = Math.hypot(dx, dy);
    if (m > R) {
      const k = (m - R) / m;
      this.stickOrigin = { x: this.stickOrigin.x + dx * k, y: this.stickOrigin.y + dy * k };
      dx -= dx * k; dy -= dy * k;
      this.placeStick(this.stickOrigin.x, this.stickOrigin.y);
    }
    const j = joystick(dx, dy, R);
    this.stickVal = { x: j.x, y: -j.y };
    this.knob.style.transform = `translate(${j.x * 40}px, ${j.y * 40}px)`;
  }

  onUp(e) {
    if (e.pointerId === this.lookId) { this.lookId = null; return; }
    if (e.pointerId !== this.stickId) return;
    this.stickId = null;
    this.stickVal = { x: 0, y: 0 };
    this.knob.style.transform = '';
    this.stickEl.classList.remove('active');
    const h = this.home(); this.placeStick(h.x, h.y);
  }

  reset() {
    this.gun = false; this.boost = false; this.missileQueued = false; this.flareQueued = false;
    this.stickId = null; this.stickVal = { x: 0, y: 0 };
    this.lookId = null; this.look.x = 0; this.look.y = 0;
    this.knob.style.transform = ''; this.stickEl.classList.remove('active');
    const h = this.home(); this.placeStick(h.x, h.y);
    for (const id of ['btnGun', 'btnBoost', 'btnMsl', 'btnFlare']) document.getElementById(id).classList.remove('active');
  }

  sample(dt = 1 / 60) {
    let x = this.stickVal.x; let y = this.stickVal.y;
    const k = this.keys;
    if (k.has('ArrowLeft') || k.has('KeyA')) x = -1;
    if (k.has('ArrowRight') || k.has('KeyD')) x = 1;
    if (k.has('ArrowUp') || k.has('KeyW')) y = 1;
    if (k.has('ArrowDown') || k.has('KeyS')) y = -1;
    if (this.invert) y = -y;
    this.x = x; this.y = y;
    const gun = this.gun || k.has('Space');
    const boost = this.boost || k.has('ShiftLeft') || k.has('ShiftRight');
    const missile = this.missileQueued;
    this.missileQueued = false;
    const flare = this.flareQueued;
    this.flareQueued = false;
    return { x, y, gun, boost, missile, flare };
  }
}
