import test from 'node:test';
import assert from 'node:assert/strict';
import { upFromEuler, screenAngles, shape, TiltControl } from '../js/tilt.js';

const R = Math.PI / 180;

// 由「重力上方向量(手機座標)」反推瀏覽器 deviceorientation 會回報的 beta/gamma(W3C 範圍)。
function euler(u) {
  const l = Math.hypot(u.x, u.y, u.z);
  const x = u.x / l; const y = u.y / l; const z = u.z / l;
  let b = Math.asin(y); let g = Math.atan2(-x, z);
  if (g >= Math.PI / 2 || g < -Math.PI / 2) {
    b = Math.PI - b; g = g >= 0 ? g - Math.PI : g + Math.PI;
    if (b >= Math.PI) b -= 2 * Math.PI;
  }
  return { beta: b / R, gamma: g / R };
}

// 橫放(螢幕角 90:手機頂端朝左)時的握持姿勢 → beta/gamma。
// lean:螢幕往後仰的角度(0 = 直立面向玩家,90 = 平放朝天,超過 90 = 上緣再往下);
// rollRight:右緣比左緣低的角度。
function landscape90(lean, rollRight) {
  const l = lean * R; const r = rollRight * R;
  // 螢幕座標:右 = 手機 -y、上 = 手機 +x、z = 螢幕外
  const sx = -Math.sin(r); const sy = Math.cos(r) * Math.cos(l); const sz = Math.cos(r) * Math.sin(l);
  return euler({ x: sy, y: -sx, z: sz });
}
// 橫放(螢幕角 270:手機頂端朝右)
function landscape270(lean, rollRight) {
  const l = lean * R; const r = rollRight * R;
  const sx = -Math.sin(r); const sy = Math.cos(r) * Math.cos(l); const sz = Math.cos(r) * Math.sin(l);
  return euler({ x: -sy, y: sx, z: sz });
}

function run(ctrl, angle, pose, secs, dt = 1 / 60) {
  let out;
  for (let t = 0; t < secs; t += dt) { ctrl.feed(pose.beta, pose.gamma); out = ctrl.update(dt, angle); }
  return out;
}

test('上方向量:直立的直放手機朝上是 +y', () => {
  const u = upFromEuler(90, 0);
  assert.ok(Math.abs(u.x) < 1e-9 && Math.abs(u.y - 1) < 1e-9 && Math.abs(u.z) < 1e-9);
});

test('Bug 重現:橫放立直越過垂直時,歐拉角跳 180 度,轉向不可跟著跳', () => {
  const a = landscape90(1, 5);
  const b = landscape90(-1, 5);
  assert.ok(Math.abs(a.beta - b.beta) > 150, '前提:瀏覽器數值確實跳了');
  const sa = screenAngles(upFromEuler(a.beta, a.gamma), 90);
  const sb = screenAngles(upFromEuler(b.beta, b.gamma), 90);
  assert.ok(Math.abs(sa.roll - sb.roll) < 0.5, `roll ${sa.roll} vs ${sb.roll}`);
  assert.ok(Math.abs(sa.pitch - sb.pitch) < 3, `pitch ${sa.pitch} vs ${sb.pitch}`);
});

test('Bug 重現:橫放(90)右側往下 = 往右轉', () => {
  const p = landscape90(30, 15);
  const s = screenAngles(upFromEuler(p.beta, p.gamma), 90);
  assert.ok(s.roll > 12 && s.roll < 18, `roll ${s.roll}`);
});

test('另一個橫放方向(270)右側往下也是往右轉', () => {
  const p = landscape270(30, 15);
  const s = screenAngles(upFromEuler(p.beta, p.gamma), 270);
  assert.ok(s.roll > 12 && s.roll < 18, `roll ${s.roll}`);
});

test('左右傾斜量不受前後仰角影響', () => {
  const r1 = screenAngles(upFromEuler(...Object.values(landscape90(10, 12))), 90).roll;
  const r2 = screenAngles(upFromEuler(...Object.values(landscape90(55, 12))), 90).roll;
  assert.ok(Math.abs(r1 - r2) < 0.5, `${r1} vs ${r2}`);
});

test('往後仰更多(上緣拉向自己)= 俯仰角變大', () => {
  const a = screenAngles(upFromEuler(...Object.values(landscape90(20, 0))), 90).pitch;
  const b = screenAngles(upFromEuler(...Object.values(landscape90(40, 0))), 90).pitch;
  assert.ok(b - a > 19 && b - a < 21, `${a} → ${b}`);
});

test('曲線:死區內為 0,超過全幅角度為 1,方向保留', () => {
  assert.equal(shape(3, 4, 26), 0);
  assert.equal(shape(-3.9, 4, 26), 0);
  assert.equal(shape(40, 4, 26), 1);
  assert.equal(shape(-40, 4, 26), -1);
  const mid = shape(15, 4, 26);
  assert.ok(mid > 0.2 && mid < 0.7, `mid ${mid}`);
});

test('容錯:握持時 ±3 度的手抖不會讓飛機轉向', () => {
  const c = new TiltControl();
  run(c, 90, landscape90(35, 0), 0.5);
  c.calibrate();
  let maxX = 0; let maxY = 0;
  for (let i = 0; i < 600; i++) {
    const p = landscape90(35 + Math.sin(i * 0.7) * 3, Math.sin(i * 1.3) * 3);
    c.feed(p.beta, p.gamma);
    const o = c.update(1 / 60, 90);
    maxX = Math.max(maxX, Math.abs(o.x)); maxY = Math.max(maxY, Math.abs(o.y));
  }
  assert.equal(maxX, 0);
  assert.equal(maxY, 0);
});

test('容錯:姿勢在 20 秒內慢慢多後仰 8 度,水平基準會跟上,不會一直爬升', () => {
  const c = new TiltControl();
  run(c, 90, landscape90(30, 0), 0.5);
  c.calibrate();
  let o;
  for (let t = 0; t < 20; t += 1 / 60) {
    const p = landscape90(30 + 8 * Math.min(1, t / 20), 0);
    c.feed(p.beta, p.gamma);
    o = c.update(1 / 60, 90);
  }
  o = run(c, 90, landscape90(38, 0), 3);
  assert.ok(Math.abs(o.y) < 0.05, `y ${o.y}`);
});

test('刻意的大角度操作不會被自動校正吃掉', () => {
  const c = new TiltControl();
  run(c, 90, landscape90(30, 0), 0.5);
  c.calibrate();
  const o = run(c, 90, landscape90(8, 20), 3);
  assert.ok(o.y > 0.6, `y ${o.y}`);
  assert.ok(o.x > 0.5, `x ${o.x}`);
});

test('方向:上緣往上翻(螢幕轉向玩家)= 拉高,往下翻 = 俯衝', () => {
  const c = new TiltControl();
  run(c, 90, landscape90(40, 0), 0.5);
  c.calibrate();
  assert.ok(run(c, 90, landscape90(20, 0), 1).y > 0.2, '上緣往上翻要拉高');
  assert.ok(run(c, 90, landscape90(60, 0), 1).y < -0.2, '上緣往下翻要俯衝');
});

test('Bug 重現:接近平放握持時,往上翻和往下翻不可都變成俯衝', () => {
  const c = new TiltControl();
  run(c, 90, landscape90(88, 0), 0.5);
  c.calibrate();
  const up = run(c, 90, landscape90(68, 0), 1);
  const c2 = new TiltControl();
  run(c2, 90, landscape90(88, 0), 0.5);
  c2.calibrate();
  const down = run(c2, 90, landscape90(108, 0), 1);
  assert.ok(up.y > 0.2, `上翻 y ${up.y}`);
  assert.ok(down.y < -0.2, `下翻 y ${down.y}`);
});

test('平放與直立握持時,同樣的翻轉角度得到同樣的輸出', () => {
  const a = new TiltControl(); run(a, 90, landscape90(10, 0), 0.5); a.calibrate();
  const b = new TiltControl(); run(b, 90, landscape90(85, 0), 0.5); b.calibrate();
  const ya = run(a, 90, landscape90(-5, 0), 1).y;
  const yb = run(b, 90, landscape90(70, 0), 1).y;
  assert.ok(Math.abs(ya - yb) < 0.02, `${ya} vs ${yb}`);
});

test('重設水平按很多次也不會越來越偏', () => {
  const c = new TiltControl();
  for (let k = 0; k < 10; k++) {
    run(c, 90, landscape90(40 + (k % 2 ? 2 : -2), 0), 0.3);
    c.calibrate();
  }
  const o = run(c, 90, landscape90(40, 0), 1);
  assert.ok(Math.abs(o.y) < 0.05, `y ${o.y}`);
});

test('在接近垂直的姿勢校正,之後的操作仍正確', () => {
  const c = new TiltControl();
  run(c, 90, landscape90(-1, 0), 0.5);
  c.calibrate();
  const level = run(c, 90, landscape90(1, 0), 1);
  assert.equal(level.y, 0);
  const right = run(c, 90, landscape90(2, 18), 1);
  assert.ok(right.x > 0.3, `x ${right.x}`);
});

test('還沒收到感測資料時輸出 0', () => {
  const c = new TiltControl();
  assert.deepEqual(c.update(1 / 60, 90), { x: 0, y: 0, roll: 0, pitch: 0 });
});
