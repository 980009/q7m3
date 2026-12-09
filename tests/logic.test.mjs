import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inLockCone, pickLockTarget, stepLock, scoreRun, tiltToSteer, joystick, WAVES, AIRCRAFT, LOCK_TIME,
} from '../js/logic.js';

const O = { x: 0, y: 0, z: 0 };
const FWD = { x: 0, y: 0, z: -1 };

test('正前方的目標在鎖定錐內', () => {
  assert.equal(inLockCone(FWD, O, { x: 0, y: 0, z: -500 }), true);
});

test('背後的目標不能鎖', () => {
  assert.equal(inLockCone(FWD, O, { x: 0, y: 0, z: 500 }), false);
});

test('超出射程不能鎖', () => {
  assert.equal(inLockCone(FWD, O, { x: 0, y: 0, z: -5000 }), false);
});

test('偏離超過約 18 度不能鎖', () => {
  assert.equal(inLockCone(FWD, O, { x: 500, y: 0, z: -500 }), false);
  assert.equal(inLockCone(FWD, O, { x: 100, y: 0, z: -500 }), true);
});

test('挑最接近準星的目標', () => {
  const ts = [{ x: 150, y: 0, z: -500 }, { x: 20, y: 0, z: -800 }, { x: 0, y: 0, z: 400 }];
  assert.equal(pickLockTarget(FWD, O, ts), 1);
});

test('沒有可鎖目標回傳 -1', () => {
  assert.equal(pickLockTarget(FWD, O, [{ x: 0, y: 0, z: 100 }]), -1);
});

test('鎖定計時累積後達標,換目標歸零', () => {
  let s = { target: -1, time: 0, locked: false };
  s = stepLock(s, 2, LOCK_TIME / 2);
  assert.equal(s.locked, false);
  s = stepLock(s, 2, LOCK_TIME / 2);
  assert.equal(s.locked, true);
  s = stepLock(s, 3, 0.1);
  assert.equal(s.locked, false);
  assert.equal(s.time, 0.1);
  s = stepLock(s, -1, 0.1);
  assert.deepEqual(s, { target: -1, time: 0, locked: false });
});

test('評分:輸了沒有血量與時間獎勵', () => {
  const r = scoreRun({ kills: 4, bossKilled: false, hp: 0, maxHp: 100, seconds: 90, won: false });
  assert.equal(r.score, 400);
  assert.equal(r.rank, 'C');
});

test('評分:全勝高分拿 S', () => {
  const r = scoreRun({ kills: 10, bossKilled: true, hp: 100, maxHp: 100, seconds: 150, won: true });
  assert.equal(r.rank, 'S');
});

test('評分:勝利但慢又殘血是 B', () => {
  const r = scoreRun({ kills: 10, bossKilled: true, hp: 10, maxHp: 100, seconds: 300, won: true });
  assert.equal(r.rank, 'B');
});

test('傾斜換算:橫放與直放的方向', () => {
  assert.deepEqual(tiltToSteer(0, 12.5, 0), { x: 0.5, y: 0 });
  assert.deepEqual(tiltToSteer(12.5, 0, 90), { x: 0.5, y: -0 });
  assert.deepEqual(tiltToSteer(12.5, 0, 270), { x: -0.5, y: 0 });
});

test('傾斜換算:扣掉中立值並限幅', () => {
  const r = tiltToSteer(60, 0, 90, { beta: 40, gamma: 0 });
  assert.equal(r.x, 0.8);
  assert.equal(tiltToSteer(500, 0, 90).x, 1);
});

test('搖桿:死區、飽和、方向', () => {
  assert.deepEqual(joystick(1, 1), { x: 0, y: 0 });
  const r = joystick(200, 0);
  assert.deepEqual(r, { x: 1, y: 0 });
  const h = joystick(35, 0);
  assert.equal(h.x, 0.5);
});

test('波次:3 波,最後一波有 SU-35', () => {
  assert.equal(WAVES.length, 3);
  assert.ok(WAVES[2].enemies.some((e) => e.type === 'su35'));
  assert.equal(WAVES[0].enemies.length, 3);
  assert.equal(WAVES[1].enemies.length, 4);
});

test('三架機型資料完整', () => {
  for (const a of Object.values(AIRCRAFT)) {
    assert.ok(a.name && a.hp > 0 && a.missiles > 0 && a.speed > 0 && a.turn > 0);
  }
  assert.equal(Object.keys(AIRCRAFT).length, 3);
});
