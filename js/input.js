// 觸控浮動搖桿、按鈕、鍵盤。輸出 x(右正)、y(上正)、gun、boost、missile(單次)。
import { joystick } from './logic.js?v=12';

export class Input {
  constructor(layer) {
    this.x = 0; this.y = 0;
    this.gun = false; this.boost = false; this.missileQueued = false; this.flareQueued = false;
    this.invert = false;
    this.enabled = false;
    this.stickId = null; this.stickOrigin = { x: 0, y: 0 }; this.stickVal = { x: 0, y: 0 };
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

  onDown(e) {
    if (!this.enabled || this.stickId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.stickId = e.pointerId;
    this.stickOrigin = { x: e.clientX, y: e.clientY };
    this.stickVal = { x: 0, y: 0 };
    this.stickEl.style.left = `${e.clientX}px`;
    this.stickEl.style.top = `${e.clientY}px`;
    this.knob.style.transform = '';
    this.stickEl.classList.remove('hidden');
  }

  onMove(e) {
    if (e.pointerId !== this.stickId) return;
    e.preventDefault();
    const dx = e.clientX - this.stickOrigin.x;
    const dy = e.clientY - this.stickOrigin.y;
    const j = joystick(dx, dy, 60);
    this.stickVal = { x: j.x, y: -j.y };
    this.knob.style.transform = `translate(${j.x * 40}px, ${j.y * 40}px)`;
  }

  onUp(e) {
    if (e.pointerId !== this.stickId) return;
    this.stickId = null;
    this.stickVal = { x: 0, y: 0 };
    this.stickEl.classList.add('hidden');
  }

  reset() {
    this.gun = false; this.boost = false; this.missileQueued = false; this.flareQueued = false;
    this.stickId = null; this.stickVal = { x: 0, y: 0 }; this.stickEl.classList.add('hidden');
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
