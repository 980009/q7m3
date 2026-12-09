// 傾斜操控:用重力方向(不用歐拉角)換算左右與前後,並加上死區、平滑與緩慢跟隨的水平基準。
// 純邏輯,不碰 DOM,可用 node --test 測試。

const D = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapDeg = (a) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };

// deviceorientation 的 beta/gamma(度)→ 世界「上方」在手機座標中的單位向量。
// alpha(指北)會漂移且與重力無關,刻意不用。這個向量在任何握法下都連續,沒有歐拉角的 ±90 度死角。
export function upFromEuler(beta, gamma) {
  const b = (beta || 0) * D; const g = (gamma || 0) * D;
  return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) };
}

// 把上方向量換到螢幕座標(依螢幕旋轉角),得到:
// roll  右緣比左緣低的角度(度,右低為正),以重力為準,不需校正;直立握(方向盤)或平放握(端盤子)都適用。
// pitch 螢幕在上下平面裡的後仰角度(度):0 = 直立面向玩家,90 = 平放朝天,再往後超過 90。
//       用 atan2 而不是 asin:asin 在平放時是最大值,往兩邊翻都會變小,兩個方向會被誤判成同一個。
export function screenAngles(u, angle) {
  const a = ((((angle || 0) % 360) + 360) % 360) * D;
  const ux = u.x * Math.cos(a) - u.y * Math.sin(a);
  const uy = u.x * Math.sin(a) + u.y * Math.cos(a);
  return {
    roll: Math.asin(clamp(-ux, -1, 1)) / D,
    pitch: Math.atan2(u.z, uy) / D,
  };
}

// 角度 → [-1, 1]:dead 度以內為 0,full 度飽和;中段前緩後陡,微調精準、大動作夠力。
export function shape(deg, dead = 4, full = 26) {
  const m = Math.abs(deg);
  if (m <= dead) return 0;
  const t = Math.min(1, (m - dead) / (full - dead));
  return Math.sign(deg) * (0.4 * t + 0.6 * t * t);
}

export class TiltControl {
  constructor({ dead = 4, full = 26, smooth = 0.07, adapt = 4, adaptZone = 9 } = {}) {
    Object.assign(this, { dead, full, smooth, adapt, adaptZone });
    this.u = null;          // 最新原始樣本
    this.roll = 0; this.pitch = 0;
    this.pitch0 = null;     // 前後的水平基準
    this.started = false;
    this.wantCalib = true;
  }

  feed(beta, gamma) {
    if (beta == null || gamma == null) return;
    this.u = upFromEuler(beta, gamma);
  }

  // 以目前(已平滑)的握持角度為水平。還沒有資料時,等第一筆資料再校正。
  calibrate() {
    if (this.started) { this.pitch0 = this.pitch; this.wantCalib = false; } else this.wantCalib = true;
  }

  update(dt, angle) {
    if (!this.u) return { x: 0, y: 0, roll: 0, pitch: 0 };
    const s = screenAngles(this.u, angle);
    if (!this.started) {
      this.roll = s.roll; this.pitch = s.pitch; this.started = true;
    } else {
      const k = 1 - Math.exp(-dt / this.smooth);
      this.roll += (s.roll - this.roll) * k;
      this.pitch = wrapDeg(this.pitch + wrapDeg(s.pitch - this.pitch) * k);
    }
    if (this.wantCalib || this.pitch0 === null) { this.pitch0 = this.pitch; this.wantCalib = false; }

    let dp = wrapDeg(this.pitch - this.pitch0);
    // 小幅度、長時間的偏移視為姿勢改變,水平基準慢慢跟上;大動作不跟,避免吃掉刻意操作。
    if (Math.abs(dp) < this.adaptZone) {
      this.pitch0 = wrapDeg(this.pitch0 + dp * (1 - Math.exp(-dt / this.adapt)));
      dp = wrapDeg(this.pitch - this.pitch0);
    }
    // 上緣往上翻(後仰角變小)= 拉高,所以取負號。
    return {
      x: shape(this.roll, this.dead, this.full),
      y: shape(-dp, this.dead, this.full),
      roll: this.roll,
      pitch: -dp,
    };
  }
}
