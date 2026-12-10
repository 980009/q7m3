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
// 低空(離地 LOW_ALT 公尺內)擊落另加分;飛到 RADAR_ALT 以上會被雷達照射(只警告,不扣血)。
export const LOW_ALT = 300;
export const RADAR_ALT = 1800;
export const LOW_BONUS = 50;
export const RESUPPLY = 4;      // 每清除一波補給的飛彈數(不超過起始數量)
export const SPAWN_DIST = 4200; // 敵機出現在前方的距離(公尺),進場時間較長

// 評等只看基本分,低空加分不影響門檻。
export function scoreRun({ kills, bossKilled, hp, maxHp, seconds, won, lowKills = 0 }) {
  const killPts = kills * 100 + (bossKilled ? 500 : 0);
  const hpPts = won ? Math.round((hp / maxHp) * 300) : 0;
  const timePts = won ? Math.max(0, Math.round((240 - seconds) * 2)) : 0;
  const base = killPts + hpPts + timePts;
  const score = base + lowKills * LOW_BONUS;
  let rank = 'C';
  if (won && base >= 1900) rank = 'S';
  else if (won && base >= 1700) rank = 'A';
  else if (won) rank = 'B';
  return { score, rank };
}

// 浮動搖桿:由起點到目前觸點的位移換成 [-1,1],超過半徑飽和,內圈有死區。
export function joystick(dx, dy, radius = 70, dead = 0.08) {
  const m = Math.hypot(dx, dy);
  if (m === 0) return { x: 0, y: 0 };
  const k = Math.min(1, m / radius);
  if (k < dead) return { x: 0, y: 0 };
  return { x: (dx / m) * k, y: (dy / m) * k };
}

// 熱焰彈:開場 FLARES 發,每清除一波補 1 發(不超過起始數量)。
// 釋放時,FLARE_RANGE 內追蹤玩家的敵方飛彈各有 FLARE_CHANCE 機率被騙走。
export const FLARES = 3;
export const FLARE_RANGE = 1800;
export const FLARE_CHANCE = 0.85;
export const FLARE_CD = 1.2;    // 兩次釋放的最短間隔(秒)
export const flareFools = (dist, roll) => dist <= FLARE_RANGE && roll < FLARE_CHANCE;
export const flareResupply = (n) => Math.min(FLARES, n + 1);

// 眼鏡蛇機動(普加喬夫眼鏡蛇):機頭在約一秒內仰到 100 度以上、速度驟降,再放平機頭。
// 飛行方向不變,只有機身姿態變化;k 是 0~1 的進度,回傳要額外加上的仰角(弧度)。
export const COBRA_TIME = 2.6;
export const COBRA_PEAK = 1.88;
export function cobraPitch(k) {
  if (k <= 0 || k >= 1) return 0;
  const ease = (t) => t * t * (3 - 2 * t);
  if (k < 0.32) return COBRA_PEAK * ease(k / 0.32);
  if (k < 0.52) return COBRA_PEAK;
  return COBRA_PEAK * (1 - ease((k - 0.52) / 0.48));
}
