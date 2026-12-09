// 純邏輯:不依賴 three.js 與 DOM,可用 node --test 測試。
// 向量一律用 {x,y,z} 純物件。

export const AIRCRAFT = {
  f16v: {
    id: 'f16v', name: 'F-16V 戰隼', short: '美製多功能戰機，均衡好上手',
    speed: 150, turn: 1.0, hp: 100, missiles: 8, color: 0x8d99a6,
    bars: { speed: 3, turn: 3, hp: 3 },
  },
  m2000: {
    id: 'm2000', name: '幻象 2000-5', short: '法製三角翼，速度快、機身脆',
    speed: 175, turn: 0.85, hp: 80, missiles: 8, color: 0x9aa3ad,
    bars: { speed: 5, turn: 2, hp: 2 },
  },
  idf: {
    id: 'idf', name: 'F-CK-1 經國號', short: '台灣自製，雙引擎、轉向靈活',
    speed: 140, turn: 1.25, hp: 90, missiles: 6, color: 0x7f8f9c,
    bars: { speed: 2, turn: 5, hp: 3 },
  },
};

export const WAVES = [
  { n: 1, label: '第 1 波', enemies: [{ type: 'bandit' }, { type: 'bandit' }, { type: 'bandit' }] },
  { n: 2, label: '第 2 波', enemies: [{ type: 'bandit', fast: true }, { type: 'bandit', fast: true }, { type: 'bandit', fast: true }, { type: 'bandit', fast: true }] },
  { n: 3, label: '第 3 波 · SU-35', enemies: [{ type: 'su35' }, { type: 'bandit' }, { type: 'bandit' }] },
];

export const LOCK_ANGLE = 0.32;   // 弧度,約 18 度
export const LOCK_RANGE = 1800;
export const LOCK_TIME = 0.8;     // 秒

export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a) => Math.hypot(a.x, a.y, a.z);
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export function norm(a) {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

// 目標是否在前方鎖定錐內且在射程內。fwd 需為單位向量。
export function inLockCone(fwd, from, target, maxAngle = LOCK_ANGLE, range = LOCK_RANGE) {
  const d = sub(target, from);
  const dist = len(d);
  if (dist < 1 || dist > range) return false;
  const c = dot(fwd, d) / dist;
  return Math.acos(Math.min(1, Math.max(-1, c))) <= maxAngle;
}

// 從候選中挑最接近準星(夾角最小)的目標,回傳索引,沒有則 -1。
export function pickLockTarget(fwd, from, targets, maxAngle = LOCK_ANGLE, range = LOCK_RANGE) {
  let best = -1;
  let bestAngle = Infinity;
  targets.forEach((t, i) => {
    if (!inLockCone(fwd, from, t, maxAngle, range)) return;
    const d = norm(sub(t, from));
    const a = Math.acos(Math.min(1, Math.max(-1, dot(fwd, d))));
    if (a < bestAngle) { bestAngle = a; best = i; }
  });
  return best;
}

// 鎖定計時:同一目標連續在錐內累積時間,換目標或離開錐就歸零。
export function stepLock(state, targetIndex, dt) {
  if (targetIndex < 0) return { target: -1, time: 0, locked: false };
  const time = state.target === targetIndex ? state.time + dt : dt;
  return { target: targetIndex, time, locked: time >= LOCK_TIME };
}

// 分數 = 擊落分 + 剩餘血量 + 速度獎勵,評等依分數。
export function scoreRun({ kills, bossKilled, hp, maxHp, seconds, won }) {
  const killPts = kills * 100 + (bossKilled ? 500 : 0);
  const hpPts = won ? Math.round((hp / maxHp) * 300) : 0;
  const timePts = won ? Math.max(0, Math.round((240 - seconds) * 2)) : 0;
  const score = killPts + hpPts + timePts;
  let rank = 'C';
  if (won && score >= 1900) rank = 'S';
  else if (won && score >= 1700) rank = 'A';
  else if (won) rank = 'B';
  return { score, rank };
}

// 將 deviceorientation 的 beta/gamma 依螢幕方向換算成 [-1,1] 的 (x 左右轉向, y 俯仰)。
// base 是開啟當下的中立值。
export function tiltToSteer(beta, gamma, angle, base = { beta: 0, gamma: 0 }, range = 25) {
  const b = (beta || 0) - base.beta;
  const g = (gamma || 0) - base.gamma;
  let x; let y;
  switch (((angle % 360) + 360) % 360) {
    case 90: x = b; y = -g; break;
    case 270: x = -b; y = g; break;
    case 180: x = -g; y = -b; break;
    default: x = g; y = b; break;
  }
  const clamp = (v) => Math.max(-1, Math.min(1, v / range));
  return { x: clamp(x), y: clamp(y) };
}

// 預設為橫放持握時的中立值(螢幕朝向玩家、微微後仰)
export function neutralFromOrientation(beta, gamma) {
  return { beta: beta || 0, gamma: gamma || 0 };
}

// 浮動搖桿:由起點到目前觸點的位移換成 [-1,1],超過半徑飽和,內圈有死區。
export function joystick(dx, dy, radius = 70, dead = 0.08) {
  const m = Math.hypot(dx, dy);
  if (m === 0) return { x: 0, y: 0 };
  const k = Math.min(1, m / radius);
  if (k < dead) return { x: 0, y: 0 };
  return { x: (dx / m) * k, y: (dy / m) * k };
}
