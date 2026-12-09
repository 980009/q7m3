// 戰機 HUD:準星、目標框、鎖定、畫面外箭頭、雷達、速度高度。用 2D canvas 疊在 3D 上。
import * as THREE from './three.min.js?v=8';

const GREEN = '#9dffb4';
const RED = '#ff5a4f';
const AMBER = '#ffb547';
const $ = (id) => document.getElementById(id);
const v = new THREE.Vector3();
const aimPt = new THREE.Vector3();
const camDir = new THREE.Vector3();

export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Hud {
  constructor() {
    this.cv = $('hudCanvas');
    this.g = this.cv.getContext('2d');
    this.dpr = 1; this.w = 0; this.h = 0;
    this.el = {
      wave: $('hudWave'), kills: $('hudKills'), time: $('hudTime'), msl: $('hudMsl'),
      hp: $('hpBar'), ab: $('abBar'), banner: $('banner'), warn: $('warn'), boss: $('bossCard'), btnMsl: $('btnMsl'),
    };
    this.last = {};
    this.bannerT = 0; this.bossT = 0;
  }

  resize(w, h) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!this.probe) {
      this.probe = document.createElement('div');
      this.probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px)';
      document.body.appendChild(this.probe);
    }
    this.safeL = parseFloat(getComputedStyle(this.probe).paddingLeft) || 0;
  }

  clear() { this.g.clearRect(0, 0, this.w, this.h); }

  setText(key, el, val) { if (this.last[key] !== val) { this.last[key] = val; el.textContent = val; } }

  banner(text, secs = 2.5) { this.el.banner.textContent = text; this.el.banner.classList.add('show'); this.bannerT = secs; }

  showBoss(secs = 8) { this.el.boss.classList.add('show'); this.bossT = secs; }

  hideAll() {
    this.el.banner.classList.remove('show'); this.el.boss.classList.remove('show');
    this.el.warn.className = 'warn'; this.bannerT = 0; this.bossT = 0; this.last = {};
    this.clear();
  }

  tick(dt) {
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.el.banner.classList.remove('show');
    if (this.bossT > 0 && (this.bossT -= dt) <= 0) this.el.boss.classList.remove('show');
  }

  warn(kind) {
    const text = kind === 'missile' ? 'MISSILE 飛彈來襲' : kind === 'pull' ? 'PULL UP 拉高' : kind === 'radar' ? 'RADAR 雷達照射 · 降低高度' : '';
    const cls = kind === 'missile' ? 'warn show' : kind ? 'warn show caution' : 'warn';
    if (this.last.warn !== cls + text) { this.last.warn = cls + text; this.el.warn.className = cls; this.el.warn.textContent = text; }
  }

  // 世界座標 → 螢幕;回傳 {x, y, front}
  project(p, cam) {
    camDir.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const front = v.copy(p).sub(cam.position).dot(camDir) > 0;
    v.copy(p).project(cam);
    return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, nx: v.x, ny: v.y, front };
  }

  edgeArrow(s, color) {
    const g = this.g; const cx = this.w / 2; const cy = this.h / 2;
    let dx = s.nx; let dy = -s.ny;
    if (!s.front) { dx = -dx; dy = -dy; }
    if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) dy = 1;
    const a = Math.atan2(dy, dx);
    const rx = this.w * 0.42; const ry = this.h * 0.38;
    const x = cx + Math.cos(a) * rx; const y = cy + Math.sin(a) * ry;
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = color; g.beginPath(); g.moveTo(12, 0); g.lineTo(-6, -8); g.lineTo(-2, 0); g.lineTo(-6, 8); g.closePath(); g.fill();
    g.restore();
  }

  // 速度線:低空或加力時從畫面中心往外拉的細線。sun:太陽光暈(螢幕座標,被山擋住時 on=false)。
  speedFx(dt, k, sun) {
    const g = this.g; const W = this.w; const H = this.h;
    if (!this.streaks) this.streaks = [];
    const st = this.streaks;
    if (k > 0.05 && st.length < 40 * k) {
      for (let i = 0; i < 3; i++) st.push({ a: Math.random() * Math.PI * 2, r: 0.25 + Math.random() * 0.3, v: 1.2 + Math.random() * 1.4, l: 0.06 + Math.random() * 0.1 });
    }
    const R = Math.hypot(W, H) / 2;
    g.lineWidth = 1.4; g.lineCap = 'round';
    for (let i = st.length - 1; i >= 0; i--) {
      const s = st[i];
      s.r += s.v * dt;
      if (s.r > 1.05) { st.splice(i, 1); continue; }
      const c = Math.cos(s.a); const n = Math.sin(s.a);
      g.strokeStyle = `rgba(255,236,214,${(0.32 * k * Math.min(1, (s.r - 0.25) * 4)).toFixed(3)})`;
      g.beginPath(); g.moveTo(W / 2 + c * s.r * R, H / 2 + n * s.r * R); g.lineTo(W / 2 + c * (s.r + s.l) * R, H / 2 + n * (s.r + s.l) * R); g.stroke();
    }
    if (sun && sun.on) {
      const big = Math.max(W, H);
      const grd = g.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, big * 0.35);
      grd.addColorStop(0, 'rgba(255,220,160,0.45)'); grd.addColorStop(0.25, 'rgba(255,170,90,0.14)'); grd.addColorStop(1, 'rgba(255,150,80,0)');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      // 鏡頭光斑:沿太陽到畫面中心的連線排列
      const dx = W / 2 - sun.x; const dy = H / 2 - sun.y;
      for (const [t, r, a] of [[0.55, 0.03, 0.18], [0.9, 0.055, 0.1], [1.35, 0.02, 0.2], [1.7, 0.08, 0.07]]) {
        g.fillStyle = `rgba(255,${190 + 40 * t | 0},150,${a})`;
        g.beginPath(); g.arc(sun.x + dx * t, sun.y + dy * t, big * r, 0, Math.PI * 2); g.fill();
      }
    }
  }

  draw(ctx) {
    const { player, enemies, cam, lock, lockTarget, incoming, state } = ctx;
    const g = this.g; const W = this.w; const H = this.h;
    this.clear();
    const s = Math.min(W, H) / 400;
    g.lineWidth = Math.max(1.5, 1.5 * s);
    g.font = `600 ${Math.round(11 * Math.max(1, s))}px ui-monospace, Consolas, monospace`;
    g.textBaseline = 'middle';

    // 受損紅暈
    if (player.hurt > 0) {
      const a = player.hurt / 0.35 * 0.35;
      const grd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      grd.addColorStop(0, 'rgba(255,40,30,0)'); grd.addColorStop(1, `rgba(255,40,30,${a})`);
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
    }
    if (ctx.dt) this.speedFx(ctx.dt, ctx.speedK || 0, ctx.sun);
    if (!player.alive || state !== 'play') return;

    // 機砲準星
    const pip = this.project(aimPt.copy(player.pos).addScaledVector(player.fwd, 600), cam);
    const px = pip.x; const py = pip.y;
    g.strokeStyle = GREEN; g.fillStyle = GREEN;
    g.beginPath(); g.arc(px, py, 14 * s, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(px - 24 * s, py); g.lineTo(px - 16 * s, py); g.moveTo(px + 16 * s, py); g.lineTo(px + 24 * s, py);
    g.moveTo(px, py - 24 * s); g.lineTo(px, py - 16 * s); g.stroke();
    g.fillRect(px - 1.5, py - 1.5, 3, 3);

    // 速度 / 高度(準星左右)
    const kmh = Math.round(player.speed * 3.6);
    const alt = Math.round(player.pos.y);
    g.textAlign = 'right'; g.fillText(`${kmh}`, W * 0.3, H / 2);
    g.font = `600 ${Math.round(9 * Math.max(1, s))}px ui-monospace, Consolas, monospace`;
    g.fillText('SPD km/h', W * 0.3, H / 2 + 14 * s);
    g.textAlign = 'left'; g.fillText('ALT m', W * 0.7, H / 2 + 14 * s);
    g.font = `600 ${Math.round(11 * Math.max(1, s))}px ui-monospace, Consolas, monospace`;
    g.fillText(`${alt}`, W * 0.7, H / 2);

    // 敵機框與箭頭
    for (const e of enemies) {
      if (!e.alive) continue;
      const sp = this.project(e.pos, cam);
      const dist = e.pos.distanceTo(player.pos);
      const isT = e === lockTarget;
      const col = isT && lock.locked ? RED : e.boss ? AMBER : GREEN;
      const on = sp.front && sp.x > 0 && sp.x < W && sp.y > 0 && sp.y < H;
      if (!on) { this.edgeArrow(sp, e.boss ? AMBER : RED); continue; }
      const r = Math.max(10 * s, Math.min(40 * s, 9000 / dist));
      g.strokeStyle = col; g.fillStyle = col;
      const c = r * 0.45;
      g.beginPath();
      g.moveTo(sp.x - r, sp.y - r + c); g.lineTo(sp.x - r, sp.y - r); g.lineTo(sp.x - r + c, sp.y - r);
      g.moveTo(sp.x + r - c, sp.y - r); g.lineTo(sp.x + r, sp.y - r); g.lineTo(sp.x + r, sp.y - r + c);
      g.moveTo(sp.x + r, sp.y + r - c); g.lineTo(sp.x + r, sp.y + r); g.lineTo(sp.x + r - c, sp.y + r);
      g.moveTo(sp.x - r + c, sp.y + r); g.lineTo(sp.x - r, sp.y + r); g.lineTo(sp.x - r, sp.y + r - c);
      g.stroke();
      g.textAlign = 'left';
      g.fillText(e.boss ? `SU-35 ${(dist / 1000).toFixed(1)}km` : `${(dist / 1000).toFixed(1)}`, sp.x + r + 4, sp.y - r + 6);
      if (e.boss) {
        g.fillStyle = 'rgba(255,181,71,.25)'; g.fillRect(sp.x - r, sp.y + r + 4, r * 2, 3);
        g.fillStyle = AMBER; g.fillRect(sp.x - r, sp.y + r + 4, r * 2 * (e.hp / e.maxHp), 3);
      }
      if (isT) {
        const k = lock.locked ? 1 : Math.min(1, lock.time / 0.8);
        const rr = r + (1 - k) * 30 * s;
        g.strokeStyle = lock.locked ? RED : GREEN;
        g.save(); g.translate(sp.x, sp.y); g.rotate(Math.PI / 4);
        g.strokeRect(-rr, -rr, rr * 2, rr * 2);
        g.restore();
        if (lock.locked) { g.fillStyle = RED; g.textAlign = 'center'; g.fillText('LOCK', sp.x, sp.y + r + 18 * s); }
      }
    }

    // 來襲飛彈方向
    for (const m of incoming) {
      const sp = this.project(m.pos, cam);
      const on = sp.front && sp.x > 0 && sp.x < W && sp.y > 0 && sp.y < H;
      if (on) { g.strokeStyle = RED; g.beginPath(); g.arc(sp.x, sp.y, 8 * s, 0, Math.PI * 2); g.stroke(); }
      else this.edgeArrow(sp, RED);
    }

    this.radar(player, enemies, incoming, s);
  }

  radar(player, enemies, incoming, s) {
    const g = this.g; const R = 44 * Math.max(1, s * 0.9);
    const cx = R + 14 + this.safeL;
    const cy = R + 14;
    g.fillStyle = 'rgba(4,14,10,.45)'; g.strokeStyle = 'rgba(157,255,180,.45)';
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(cx, cy, R / 2, 0, Math.PI * 2); g.stroke();
    const range = 3500;
    const cs = Math.cos(player.yaw); const sn = Math.sin(player.yaw);
    const dot = (p, col, size) => {
      const dx = p.x - player.pos.x; const dz = p.z - player.pos.z;
      // 旋轉到機頭朝上:前方 = 畫面上方,右方(-x)= 畫面右
      const fx = dx * sn + dz * cs; const rx = -(dx * cs - dz * sn);
      let x = rx / range * R; let y = -fx / range * R;
      const m = Math.hypot(x, y); if (m > R - 3) { x *= (R - 3) / m; y *= (R - 3) / m; }
      g.fillStyle = col; g.fillRect(cx + x - size / 2, cy + y - size / 2, size, size);
    };
    for (const e of enemies) if (e.alive) dot(e.pos, e.boss ? AMBER : RED, e.boss ? 6 : 4);
    for (const m of incoming) dot(m.pos, '#ffffff', 3);
    g.fillStyle = GREEN; g.beginPath(); g.moveTo(cx, cy - 6); g.lineTo(cx - 4, cy + 4); g.lineTo(cx + 4, cy + 4); g.closePath(); g.fill();
  }

  status(p, wave, kills, time) {
    const e = this.el;
    this.setText('wave', e.wave, wave);
    this.setText('kills', e.kills, String(kills));
    this.setText('time', e.time, fmtTime(time));
    this.setText('msl', e.msl, String(p.missiles));
    const hp = p.hp / p.maxHp;
    const hpKey = Math.round(hp * 100);
    if (this.last.hp !== hpKey) { this.last.hp = hpKey; e.hp.style.transform = `scaleX(${hp})`; e.hp.classList.toggle('low', hp < 0.3); }
    const abKey = Math.round(p.ab * 50);
    if (this.last.ab !== abKey) { this.last.ab = abKey; e.ab.style.transform = `scaleX(${p.ab})`; }
  }

  missileReady(v2) { if (this.last.mr !== v2) { this.last.mr = v2; this.el.btnMsl.classList.toggle('ready', v2); } }
}
