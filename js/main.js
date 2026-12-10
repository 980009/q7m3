// 進入點:狀態機(title → select → play ⇄ paused → result)、遊戲迴圈、鏡頭。
import * as THREE from './three.min.js?v=11';
import { createWorld, terrainHeight, pathX, SUN_DIR } from './world.js?v=11';
import { Post } from './post.js?v=11';
import { makePlane, setThrottle } from './models.js?v=11';
import { FX, Ribbon } from './fx.js?v=11';
import { Input } from './input.js?v=11';
import { Sfx } from './audio.js?v=11';
import { Hud, fmtTime } from './hud.js?v=11';
import { Player, Enemy, Weapons } from './entities.js?v=11';
import { AIRCRAFT, WAVES, pickLockTarget, stepLock, scoreRun, LOW_ALT, RADAR_ALT, LOW_BONUS, RESUPPLY, SPAWN_DIST } from './logic.js?v=11';

const $ = (id) => document.getElementById(id);
// 除錯介面只在本機開發時開放;正式網站加 ?debug 也不會啟用(避免外人開無敵、看內部狀態)
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const DEBUG = LOCAL_HOSTS.has(location.hostname) && new URLSearchParams(location.search).has('debug');

// 防點擊劫持:GitHub Pages 不能設 frame-ancestors 標頭,改在這裡偵測是否被別的網站用 iframe 嵌入。
// 被嵌入時先試著跳出成整頁;跳不出去(沙盒 iframe)就不顯示遊戲,只留一個開新分頁的連結。
if (window.top !== window.self && !LOCAL_HOSTS.has(location.hostname)) {
  try { window.top.location.replace(window.self.location.href); } catch { /* 跨網域沙盒,改用下面的遮罩 */ }
  const cover = document.createElement('a');
  cover.href = window.self.location.href; cover.target = '_blank'; cover.rel = 'noopener noreferrer';
  cover.className = 'framed'; cover.textContent = '請在新分頁開啟遊戲';
  document.body.replaceChildren(cover);
  throw new Error('framed');
}
const TOUCH = matchMedia('(pointer: coarse)').matches;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const STORE = 'aircombat.settings';

function fail(msg) {
  $('loading').classList.remove('show');
  if (msg) $('errorMsg').textContent = msg;
  $('error').classList.add('show');
}

// ---------- 渲染器 ----------
const canvas = $('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  fail();
  throw err;
}
let pixelRatio = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.5 : 2);
renderer.setPixelRatio(pixelRatio);
// 沒有後製時(最低畫質)直接用 ACES 色調映射,畫面色調接近
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
const post = new Post(renderer);
// 畫質等級:0 全開;1 關光束;2 關泛光;3 後製降到 0.75 倍解析度;4 不做後製
let tier = 0;
function applyTier(t) {
  tier = Math.max(0, Math.min(4, t));
  post.opts.rays = tier < 1; post.opts.bloom = tier < 2; post.opts.scale = tier >= 3 ? 0.75 : 1;
  resize();
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 1, 20000);
const world = createWorld(scene, renderer);
const fx = new FX(scene);
const sfx = new Sfx();
const hud = new Hud();
const input = new Input(canvas);
const weapons = new Weapons(scene, fx, sfx);

// ---------- 設定 ----------
const settings = { invert: false, sound: true, plane: 'f16v' };
const validPlane = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(AIRCRAFT, id);
// 存檔可能被竄改或來自舊版:只取認得的欄位、型別要對,其餘一律丟掉(也擋掉 __proto__ 之類的鍵)
try {
  const raw = localStorage.getItem(STORE);
  const saved = raw && raw.length < 1000 ? JSON.parse(raw) : null;
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    if (typeof saved.invert === 'boolean') settings.invert = saved.invert;
    if (typeof saved.sound === 'boolean') settings.sound = saved.sound;
    if (validPlane(saved.plane)) settings.plane = saved.plane;
  }
} catch { /* 存檔壞掉就用預設值 */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* 忽略 */ } };
input.invert = settings.invert;
sfx.setOn(settings.sound);
$('optInvert').checked = settings.invert;
$('optSound').checked = settings.sound;

// ---------- 遊戲狀態 ----------
const G = {
  state: 'loading', time: 0, kills: 0, bossKilled: false, wave: -1, waveActive: false,
  player: null, enemies: [], lock: { target: -1, time: 0, locked: false }, lockTarget: null,
  timers: [], ribbons: [], show: null, showAngle: 0, fps: 60, endT: 0, lockBeep: 0, warnBeep: 0, deathT: 0,
};
const camFwd = new THREE.Vector3(0, 0, 1);
const tipA = new THREE.Vector3(); const tipB = new THREE.Vector3();
const tmp = new THREE.Vector3(); const tmp2 = new THREE.Vector3();

const after = (secs, fn) => G.timers.push({ t: secs, fn });

function setScreen(id) {
  for (const s of ['title', 'select', 'pause', 'result', 'loading', 'error']) $(s).classList.toggle('show', s === id);
}

// ---------- 展示用機(標題與選機) ----------
function setShowcase(kind) {
  if (G.show) scene.remove(G.show);
  G.show = makePlane(kind);
  G.show.position.set(pathX(-3000), 300, -3000);
  scene.add(G.show);
}

function updateShowcase(dt) {
  const p = G.show;
  // 沿河谷低空飛行;飛到盡頭就回到起點
  p.position.z += 110 * dt;
  if (p.position.z > 9000) p.position.z = -3000;
  const z = p.position.z;
  p.position.x = pathX(z);
  p.rotation.set(0, Math.atan2(pathX(z + 50) - pathX(z - 50), 100), Math.sin(G.time * 0.6) * 0.12);
  p.position.y = terrainHeight(p.position.x, z) + 230 + Math.sin(G.time * 0.8) * 3;
  setThrottle(p, 0.3, G.time);
  G.showAngle += dt * (G.state === 'select' ? 0.35 : 0.18);
  const r = G.state === 'select' ? 30 : 34;
  // 標題畫面:鏡頭在飛機右後方,順著河谷往前看;選機畫面:繞機旋轉
  const a = G.state === 'select' ? G.showAngle + 0.9 : p.rotation.y + Math.PI + 0.75 + Math.sin(G.time * 0.15) * 0.2;
  // 選機時鏡頭略低於飛機往上看,背景是夕陽天空而不是地面
  camera.position.set(p.position.x + Math.sin(a) * r, p.position.y + (G.state === 'select' ? -7 : 6), p.position.z + Math.cos(a) * r);
  // 選機時讓飛機偏畫面上方,不被卡片擋住
  camera.lookAt(tmp.copy(p.position).add(tmp2.set(0, G.state === 'select' ? -9 : 0, 0)));
  // 標題畫面:鏡頭往左平移,讓飛機落在文字右邊
  if (G.state === 'title' && camera.aspect > 1) camera.translateX(-17);
  camera.up.copy(WORLD_UP);
}

// ---------- 選機卡片 ----------
function renderCards() {
  const wrap = $('cards');
  wrap.replaceChildren();
  for (const a of Object.values(AIRCRAFT)) {
    const b = document.createElement('button');
    b.className = 'card'; b.setAttribute('role', 'radio'); b.dataset.id = a.id;
    b.setAttribute('aria-checked', String(a.id === settings.plane));
    // 用 DOM API 建元素、textContent 放文字,不用 innerHTML 拼字串(資料來源以後改了也不會變成 XSS)
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const pips = (n) => { const s = el('span', 'pips'); for (let i = 1; i <= 5; i++) s.append(el('i', i <= n ? 'on' : '')); return s; };
    const stat = (label, value) => { const d = el('div', 'stat'); d.append(el('span', '', label), value); return d; };
    b.append(el('h3', '', a.name), el('p', '', a.short),
      stat('速度', pips(a.bars.speed)), stat('轉向', pips(a.bars.turn)), stat('裝甲', pips(a.bars.hp)),
      stat('飛彈', el('span', '', `${a.missiles} 枚`)));
    b.addEventListener('click', () => pickPlane(a.id));
    wrap.appendChild(b);
  }
}

function pickPlane(id) {
  if (!validPlane(id)) return;
  settings.plane = id; save();
  for (const c of document.querySelectorAll('.card')) c.setAttribute('aria-checked', String(c.dataset.id === id));
  setShowcase(id);
}

let toastT = null;
function toast(msg, secs = 2.5) {
  const t = $('rotateHint');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), secs * 1000);
}

// ---------- 開局 / 波次 ----------
function clearBattle() {
  if (G.player) G.player.remove(scene);
  for (const e of G.enemies) e.remove(scene);
  for (const r of G.ribbons) r.dispose(scene);
  G.player = null; G.enemies = []; G.ribbons = []; G.timers = [];
  weapons.clear(); fx.clear(); hud.hideAll();
  $('grade').classList.remove('bars');
}

function startGame(id = settings.plane) {
  if (!validPlane(id)) id = 'f16v';
  clearBattle();
  if (G.show) { scene.remove(G.show); G.show = null; }
  const p = new Player(scene, id);
  // 從河谷南端出發,機頭順著河谷
  const z0 = -6000;
  p.place(new THREE.Vector3(pathX(z0), terrainHeight(pathX(z0), z0) + 280, z0), Math.atan2(pathX(z0 + 200) - pathX(z0 - 200), 400), 0);
  G.player = p;
  G.ribbons = [new Ribbon(scene, 22, 0.3), new Ribbon(scene, 22, 0.3)];
  p.wingTips(tipA, tipB); G.ribbons[0].reset(tipA); G.ribbons[1].reset(tipB);
  camFwd.copy(p.fwd);
  camera.position.copy(p.pos).addScaledVector(p.fwd, -26).add(tmp.set(0, 6.5, 0));
  Object.assign(G, { time: 0, kills: 0, lowKills: 0, bossKilled: false, wave: -1, waveActive: false, lock: { target: -1, time: 0, locked: false }, lockTarget: null, deathT: 0, endT: 0 });
  input.reset(); input.enabled = true;
  $('hud').classList.remove('hidden');
  setScreen(null);
  G.state = 'play';
  sfx.startEngine();
  hud.banner('起飛!準備接敵', 2);
  after(2.2, () => nextWave());
  if (innerHeight > innerWidth && !G.rotHinted) { G.rotHinted = true; toast('橫放手機視野更大', 3); }
  G.perf = { t: -2, frames: 0, checked: 0 };   // 前 2 秒 shader 編譯會卡,不計入
}

function nextWave() {
  G.wave++;
  const w = WAVES[G.wave];
  const p = G.player;
  const ahead = tmp.set(p.fwd.x, 0, p.fwd.z).normalize();
  const side = tmp2.set(ahead.z, 0, -ahead.x);
  w.enemies.forEach((cfg, i) => {
    const e = new Enemy(scene, cfg);
    const off = (i - (w.enemies.length - 1) / 2) * 260;
    const pos = new THREE.Vector3().copy(p.pos).addScaledVector(ahead, SPAWN_DIST + Math.random() * 400).addScaledVector(side, off);
    // 正前方是山就改到河谷裡,敵機都在谷中低空出現
    if (terrainHeight(pos.x, pos.z) > 450) {
      pos.z = p.pos.z + (ahead.z >= 0 ? 1 : -1) * (SPAWN_DIST + Math.random() * 400);
      pos.x = pathX(pos.z) + off;
    }
    pos.y = terrainHeight(pos.x, pos.z) + 260 + Math.random() * 160;
    e.place(pos, Math.atan2(-ahead.x, -ahead.z), 0);
    G.enemies.push(e);
  });
  G.waveActive = true;
  const boss = w.enemies.some((e) => e.type === 'su35');
  hud.banner(`${w.label}${boss ? '' : ` · 敵機 ${w.enemies.length} 架`}`, 2.5);
  if (boss) { hud.showBoss(8); sfx.warning(); }
  $('grade').classList.add('bars');
  after(2.4, () => $('grade').classList.remove('bars'));
}

const events = {
  enemyHit(e, dmg) {
    if (!e.alive) return;
    e.hp -= dmg;
    if (e.hp <= 0) {
      e.alive = false;
      fx.explode(e.pos, e.boss); fx.shake = Math.max(fx.shake, e.pos.distanceTo(G.player.pos) < 600 ? 0.6 : 0.2);
      sfx.boom(e.boss);
      G.kills++;
      if (e.boss) G.bossKilled = true;
      const pl = G.player;
      if (pl && pl.alive && pl.pos.y - terrainHeight(pl.pos.x, pl.pos.z) < LOW_ALT) {
        G.lowKills++;
        if (!e.boss) hud.banner(`低空擊落 +${LOW_BONUS}`, 1.1);
      }
      e.remove(scene);
      if (e.boss) hud.banner('SU-35 擊落!', 2.5);
    }
  },
  playerHit(dmg) {
    const p = G.player;
    if (!p.alive) return;
    p.damage(dmg); sfx.hurt();
    fx.shake = Math.max(fx.shake, dmg > 10 ? 0.8 : 0.25);
    if (p.hp <= 0) killPlayer();
  },
  flare(e) {
    for (let i = 0; i < 8; i++) {
      tmp.copy(e.fwd).multiplyScalar(-40).add(tmp2.set((Math.random() - 0.5) * 60, -20 - Math.random() * 30, (Math.random() - 0.5) * 60));
      fx.fire.spawn(e.pos, tmp, { life: 1.6, s0: 10, s1: 4, a0: 1, color: [1, 0.9, 0.6], drag: 0.8 });
    }
    hud.banner('SU-35 釋放熱焰彈!', 1.5);
  },
};

function killPlayer() {
  const p = G.player;
  p.alive = false;
  fx.explode(p.pos, true); fx.shake = 1; sfx.boom(true); sfx.stopEngine();
  p.obj.visible = false;
  input.enabled = false;
  after(2.2, () => finish(false));
}

function finish(won) {
  if (G.state !== 'play') return;
  const p = G.player;
  G.state = 'result';
  input.enabled = false;
  sfx.stopEngine();
  const r = scoreRun({ kills: G.kills, bossKilled: G.bossKilled, hp: p.hp, maxHp: p.maxHp, seconds: G.time, won, lowKills: G.lowKills });
  $('resultPlane').textContent = p.def.name;
  $('resultTitle').textContent = won ? '任務完成' : '遭到擊落';
  $('resultRank').textContent = r.rank;
  $('rKills').textContent = String(G.kills);
  $('rTime').textContent = fmtTime(G.time);
  $('rScore').textContent = String(r.score);
  $('rLow').textContent = String(G.lowKills);
  document.querySelector('.panel.result').classList.toggle('lose', !won);
  $('hud').classList.add('hidden');
  hud.hideAll();
  setScreen('result');
  $('btnAgain').focus();
  G.result = { won, ...r };
}

// ---------- 遊戲中每格 ----------
function updatePlay(dt) {
  const p = G.player;
  G.time += dt;
  const inp = input.sample(dt);

  if (p.alive) {
    if (p.update(dt, inp, G.time)) { events.playerHit(30); hud.banner('撞擊地面!', 1.2); }

    // 鎖定
    const alive = G.enemies.filter((e) => e.alive);
    const idx = pickLockTarget(p.fwd, p.pos, alive.map((e) => e.pos));
    const was = G.lock.locked;
    G.lock = stepLock(G.lock, idx, dt);
    G.lockTarget = idx >= 0 ? alive[idx] : null;
    G.lockBeep -= dt;
    if (G.lock.locked && !was) { sfx.lockTone(true); G.lockBeep = 0.5; }
    else if (G.lockTarget && G.lockBeep <= 0) { sfx.lockTone(G.lock.locked); G.lockBeep = G.lock.locked ? 0.5 : 0.18; }
    hud.missileReady(G.lock.locked && p.missiles > 0);

    // 機砲(準星附近有敵機時微幅修正彈道)
    if (inp.gun && p.gunCd <= 0) {
      p.gunCd = 1 / 14;
      let aim = null;
      let best = 0.09;
      for (const e of alive) {
        const d = e.pos.distanceTo(p.pos);
        if (d > 1000) continue;
        const lead = tmp.copy(e.pos).addScaledVector(e.vel, d / (950 + p.speed)).sub(p.pos).normalize();
        const ang = lead.angleTo(p.fwd);
        if (ang < best) { best = ang; aim = tmp2.copy(lead); }
      }
      weapons.fireBullet(p, 'p', 0.012, aim);
      sfx.gun();
    }
    // 飛彈
    if (inp.missile) {
      if (p.missiles > 0 && p.mslCd <= 0) {
        weapons.fireMissile(p, G.lock.locked ? G.lockTarget : null, 'p');
        p.missiles--; p.mslCd = 0.45;
      } else if (p.missiles <= 0) hud.banner('飛彈用完了 · 清除這一波可補 4 枚', 1.6);
    }
    sfx.setEngine(1, p.boosting);
  }

  for (const e of G.enemies) if (e.alive) e.think(dt, p, weapons, G.time);
  weapons.update(dt, p, G.enemies, events);
  G.enemies = G.enemies.filter((e) => e.alive);

  // 警告
  const incoming = weapons.incoming();
  G.warnBeep -= dt;
  if (p.alive && incoming.length) {
    hud.warn('missile');
    if (G.warnBeep <= 0) { sfx.warning(); G.warnBeep = 0.8; }
  } else if (p.alive && p.lowAlt) hud.warn('pull');
  else if (p.alive && p.pos.y > RADAR_ALT) hud.warn('radar');
  else hud.warn(null);

  // 波次推進
  if (G.waveActive && G.enemies.length === 0 && p.alive) {
    G.waveActive = false;
    if (G.wave >= WAVES.length - 1) {
      hud.banner('任務完成', 2.5);
      after(2.5, () => finish(true));
    } else {
      const got = Math.min(p.def.missiles, p.missiles + RESUPPLY) - p.missiles;
      p.missiles += got;
      p.hp = Math.min(p.maxHp, p.hp + 30);
      hud.banner(`${WAVES[G.wave].label} 清除 · 補給:飛彈 +${got}、機體 +30`, 3);
      after(5, () => nextWave());
    }
  }

  // 尾跡:轉向越猛越明顯
  if (p.alive) {
    p.wingTips(tipA, tipB);
    const op = Math.min(0.42, 0.05 + p.g * 0.3 + (p.boosting ? 0.1 : 0));
    G.ribbons[0].update(dt, tipA, p.up, op);
    G.ribbons[1].update(dt, tipB, p.up, op);
  } else {
    G.ribbons[0].update(dt, tipA, p.up, 0);
    G.ribbons[1].update(dt, tipB, p.up, 0);
  }

  hud.status(p, WAVES[Math.max(0, G.wave)].label, G.kills, G.time);
  updateChaseCam(dt);
  // 速度感:離地越近、加力時越強;貼地時機身輕微抖動
  const agl = p.pos.y - terrainHeight(p.pos.x, p.pos.z);
  const speedK = p.alive ? Math.min(1, Math.max(0, (420 - agl) / 320) * 0.8 + (p.boosting ? 0.45 : 0)) : 0;
  if (p.alive && agl < 160) fx.shake = Math.max(fx.shake, 0.12 * (1 - agl / 160) + 0.05);
  hud.draw({ player: p, enemies: G.enemies, cam: camera, lock: G.lock, lockTarget: G.lockTarget, incoming, state: G.state, dt, speedK });
}


function updateChaseCam(dt) {
  const p = G.player;
  if (p.alive) {
    camFwd.lerp(p.fwd, 1 - Math.exp(-dt * 5)).normalize();
    const back = p.boosting ? 30 : 26;
    const upMix = tmp2.copy(WORLD_UP).lerp(p.up, 0.3).normalize();
    camera.position.copy(p.pos).addScaledVector(camFwd, -back).addScaledVector(upMix, 6.5);
    camera.up.copy(upMix);
    camera.lookAt(tmp.copy(p.pos).addScaledVector(p.fwd, 30).addScaledVector(upMix, 2));
  } else {
    camera.lookAt(p.pos);
  }
  const base = camera.aspect < 1 ? 82 : 68;
  const fov = base + (p.alive && p.boosting ? 10 : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  if (fx.shake > 0) {
    const s = fx.shake * 1.4;
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s;
  }
}

// ---------- 自動降畫質 ----------
function perfCheck(dt) {
  const pf = G.perf;
  if (!pf || pf.checked >= 2) return;
  pf.t += dt; if (pf.t < 0) return; pf.frames++;
  if (pf.t < 3) return;
  const fps = pf.frames / pf.t;
  pf.t = 0; pf.frames = 0; pf.checked++;
  // 太慢就逐級降畫質,每 3 秒檢查一次,最多降到不做後製、再降解析度
  if (fps < 40) {
    pf.checked = Math.min(pf.checked, 1);
    if (tier < 4) applyTier(tier + 1);
    else if (pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.5); renderer.setPixelRatio(pixelRatio); resize(); }
    else pf.checked = 2;
  }
}

// ---------- 迴圈 ----------
let lastT = performance.now();
let fpsAcc = 0; let fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 1) { G.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  tick(dt);
  renderScene();
}

function renderScene() {
  world.update(camera);
  if (tier < 4) post.render(scene, camera, sunUV(), G.time);
  else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
}

// 太陽在畫面上的 uv;在鏡頭後方時回傳 null(不畫光束)
const sunTmp = new THREE.Vector3();
function sunUV() {
  const camDir = tmp2.set(0, 0, -1).applyQuaternion(camera.quaternion);
  if (camDir.dot(SUN_DIR) < 0.05) return null;
  sunTmp.copy(camera.position).addScaledVector(SUN_DIR, 6000).project(camera);
  const u = (sunTmp.x + 1) / 2; const v = (sunTmp.y + 1) / 2;
  if (u < -0.35 || u > 1.35 || v < -0.35 || v > 1.35) return null;
  return { x: u, y: v };
}

function tick(dt) {
  if (G.state !== 'paused') {
    for (const t of G.timers) t.t -= dt;
    const due = G.timers.filter((t) => t.t <= 0);
    G.timers = G.timers.filter((t) => t.t > 0);
    due.forEach((t) => t.fn());
  }

  if (G.state === 'title' || G.state === 'select') { G.time += dt; updateShowcase(dt); }
  else if (G.state === 'play') { updatePlay(dt); perfCheck(dt); }

  if (G.state !== 'paused') { fx.update(dt); hud.tick(dt); }
  const ph = tier < 4 ? post.h : renderer.domElement.height;
  fx.setScale(ph / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
}

function resize() {
  const w = window.innerWidth; const h = window.innerHeight;
  renderer.setSize(w, h, false);
  post.setSize(w, h, pixelRatio);
  camera.aspect = w / h;
  camera.fov = w < h ? 82 : 68;
  camera.updateProjectionMatrix();
  hud.resize(w, h);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// ---------- 按鈕 ----------
function pause() {
  if (G.state !== 'play' || !G.player.alive) return;
  G.state = 'paused'; input.enabled = false; input.reset(); sfx.setEngine(0, false);
  setScreen('pause'); $('btnResume').focus();
}
function resume() {
  if (G.state !== 'paused') return;
  G.state = 'play'; input.enabled = true; input.reset(); setScreen(null);
  lastT = performance.now();
}
function toSelect() {
  clearBattle();
  sfx.stopEngine();
  $('hud').classList.add('hidden');
  G.state = 'select'; setShowcase(settings.plane); renderCards();
  setScreen('select');
}

$('btnStart').addEventListener('click', () => { sfx.unlock(); toSelect(); });
$('btnBack').addEventListener('click', () => { G.state = 'title'; setScreen('title'); });
$('btnFly').addEventListener('click', () => { sfx.unlock(); startGame(); });
$('btnPause').addEventListener('click', pause);
$('btnResume').addEventListener('click', resume);
$('btnQuit').addEventListener('click', toSelect);
$('btnAgain').addEventListener('click', () => { sfx.unlock(); startGame(); });
$('btnChange').addEventListener('click', toSelect);
$('optInvert').addEventListener('change', (e) => { settings.invert = input.invert = e.target.checked; save(); });
$('optSound').addEventListener('change', (e) => { settings.sound = e.target.checked; sfx.setOn(settings.sound); save(); });
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyP' || e.code === 'Escape') { if (G.state === 'play') pause(); else if (G.state === 'paused') resume(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- 啟動 ----------
resize();
renderCards();
setShowcase(settings.plane);
G.state = 'title';
setScreen('title');
requestAnimationFrame(frame);

// ---------- 除錯介面(?debug) ----------
if (DEBUG) {
  window.__game = {
    G, camera, renderer, settings, input, scene,
    render() { renderScene(); },
    setTier(t) { applyTier(t); },
    get tier() { return tier; },
    start(id = 'f16v') { sfx.unlock(); startGame(id); },
    killWave() { for (const e of [...G.enemies]) { e.hp = 1; events.enemyHit(e, 99); } },
    setInvincible(v = true) { if (G.player) G.player.invincible = v; },
    damagePlayer(n) { events.playerHit(n); },
    // 不靠畫面更新,直接快轉模擬 secs 秒(背景分頁也能測)
    terrainHeight,
    sim(secs, dt = 1 / 60) { for (let t = 0; t < secs; t += dt) tick(dt); return G.state; },
    get state() { return G.state; },
    get fps() { return G.fps; },
    get pixelRatio() { return pixelRatio; },
  };
}
