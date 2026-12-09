// 玩家、敵機 AI、機砲與飛彈。
import * as THREE from './three.min.js?v=5';
import { makePlane, setThrottle, makeMissile } from './models.js?v=5';
import { terrainHeight } from './world.js?v=5';
import { AIRCRAFT } from './logic.js?v=5';

const V = THREE.Vector3;
const Z = new V(0, 0, 1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const t1 = new V(); const t2 = new V(); const t3 = new V();

export const ground = (x, z) => Math.max(0, terrainHeight(x, z));

export class Plane {
  constructor(scene, kind) {
    this.obj = makePlane(kind);
    scene.add(this.obj);
    this.pos = this.obj.position;
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.fwd = new V(0, 0, 1); this.right = new V(-1, 0, 0); this.up = new V(0, 1, 0);
    this.vel = new V(); this.speed = 0;
    this.alive = true;
    this.radius = this.obj.userData.radius;
  }

  place(p, yaw, pitch = 0) {
    this.pos.copy(p); this.yaw = yaw; this.pitch = pitch; this.roll = 0; this.orient();
  }

  orient() {
    this.obj.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ');
    const cp = Math.cos(this.pitch);
    this.fwd.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    this.obj.updateMatrixWorld();
    this.right.set(-1, 0, 0).applyQuaternion(this.obj.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(this.obj.quaternion);
  }

  integrate(dt) {
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.pos.addScaledVector(this.vel, dt);
  }

  // 朝向某個方向轉,轉速有上限;同時依轉向帶出滾轉。
  steerToward(dir, dt, yawRate, pitchRate) {
    const dy = Math.atan2(dir.x, dir.z);
    const dp = Math.asin(clamp(dir.y, -1, 1));
    const yr = clamp(wrap(dy - this.yaw) * 2.5, -yawRate, yawRate);
    const pr = clamp((dp - this.pitch) * 2.5, -pitchRate, pitchRate);
    this.yaw += yr * dt;
    this.pitch = clamp(this.pitch + pr * dt, -1.2, 1.2);
    const targetRoll = clamp(-yr / yawRate, -1, 1) * 1.15;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 4);
  }

  wingTips(a, b) {
    const w = this.obj.userData.wingTip;
    a.copy(this.pos).addScaledVector(this.right, w).addScaledVector(this.fwd, -3);
    b.copy(this.pos).addScaledVector(this.right, -w).addScaledVector(this.fwd, -3);
  }

  remove(scene) { scene.remove(this.obj); }
}

export class Player extends Plane {
  constructor(scene, id) {
    super(scene, id);
    this.def = AIRCRAFT[id];
    this.hp = this.maxHp = this.def.hp;
    this.missiles = this.def.missiles;
    this.speed = this.def.speed;
    this.ab = 1; this.boosting = false;
    this.gunCd = 0; this.mslCd = 0; this.gunSide = 1;
    this.invincible = false; this.hurt = 0; this.lowAlt = false; this.g = 0;
  }

  update(dt, inp, time) {
    const d = this.def;
    const boost = inp.boost && this.ab > 0.02;
    this.boosting = boost;
    this.ab = clamp(this.ab + (boost ? -dt / 4 : dt / 7), 0, 1);
    const target = d.speed * (boost ? 1.6 : 1) * (1 - Math.max(0, this.pitch) * 0.15);
    this.speed += (target - this.speed) * Math.min(1, dt * 1.5);

    this.yaw += -inp.x * 0.95 * d.turn * dt;
    this.pitch += inp.y * 0.85 * d.turn * dt;
    if (Math.abs(inp.y) < 0.05) this.pitch -= this.pitch * Math.min(1, dt * 0.6);

    // 低空自動拉起、撞地受損、高度上限
    const gy = ground(this.pos.x, this.pos.z);
    const agl = this.pos.y - gy;
    if (agl < 110) this.pitch = Math.max(this.pitch, ((110 - agl) / 110) * 0.6);
    if (this.pos.y > 3600) this.pitch = Math.min(this.pitch, 0);
    this.pitch = clamp(this.pitch, -1.25, 1.25);
    this.lowAlt = agl < 220 && this.pitch < 0.05;
    let crashed = false;
    if (agl < 6) { this.pos.y = gy + 70; this.pitch = 0.5; crashed = true; }

    const targetRoll = inp.x * 1.15;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 5);
    this.g = Math.abs(inp.x) + Math.abs(inp.y) * 0.6;
    this.orient();
    this.integrate(dt);
    setThrottle(this.obj, boost ? 1 : 0.15, time);
    this.gunCd -= dt; this.mslCd -= dt;
    this.hurt = Math.max(0, this.hurt - dt);
    return crashed;
  }

  damage(n) {
    if (this.invincible || !this.alive) return;
    this.hp = Math.max(0, this.hp - n);
    this.hurt = 0.35;
  }
}

export class Enemy extends Plane {
  constructor(scene, cfg) {
    const boss = cfg.type === 'su35';
    super(scene, boss ? 'su35' : 'bandit');
    this.boss = boss;
    this.label = boss ? 'SU-35' : '敵機';
    this.hp = this.maxHp = boss ? 60 : 8;
    this.baseSpeed = boss ? 152 : cfg.fast ? 138 : 118;
    this.speed = this.baseSpeed;
    this.turn = boss ? 0.95 : cfg.fast ? 0.82 : 0.68;
    this.skill = boss ? 1 : cfg.fast ? 0.8 : 0.55;
    this.gunCd = 1.5 + Math.random() * 2; this.burst = 0; this.shotAcc = 0;
    this.mslCd = 6; this.flares = boss ? 4 : 0;
    this.evade = 0; this.evadeDir = new V();
  }

  startEvade() {
    this.evadeDir.set(Math.random() - 0.5, (Math.random() - 0.35) * 0.6, Math.random() - 0.5).normalize();
    this.evade = 1.2 + Math.random() * 1.6;
  }

  think(dt, player, weapons, time) {
    const to = t1.subVectors(player.pos, this.pos);
    const dist = to.length() || 1;
    to.divideScalar(dist);
    const aspect = this.fwd.dot(to);
    const dir = t2;

    if (this.evade > 0) {
      this.evade -= dt;
      dir.copy(this.evadeDir);
    } else {
      const onTail = player.fwd.dot(t3.subVectors(this.pos, player.pos).normalize()) > 0.94 && dist < 900;
      if (dist < 230 && aspect > 0.2) this.startEvade();
      else if (onTail && Math.random() < dt * 0.6 * this.skill) this.startEvade();
      const lead = Math.min(dist / 600, 2) * 0.6;
      dir.copy(player.pos).addScaledVector(player.vel, lead).sub(this.pos).normalize();
    }
    if (!player.alive) dir.copy(this.fwd).setY(0.1).normalize();

    const gy = ground(this.pos.x, this.pos.z);
    if (this.pos.y - gy < 260) { dir.y = Math.max(dir.y, 0.4); dir.normalize(); }
    if (this.pos.y > 3200) { dir.y = Math.min(dir.y, -0.2); dir.normalize(); }

    this.steerToward(dir, dt, this.turn, this.turn * 0.8);
    const want = this.baseSpeed * (this.evade > 0 ? 1.15 : 1);
    this.speed += (want - this.speed) * Math.min(1, dt);
    this.orient();
    this.integrate(dt);
    if (this.pos.y - gy < 20) this.pos.y = gy + 20;
    setThrottle(this.obj, this.evade > 0 ? 0.8 : 0.25, time);

    if (!player.alive) return;
    // 機砲:對準且夠近才開火,一次連發
    this.gunCd -= dt;
    if (this.gunCd <= 0 && dist < 850 && aspect > Math.cos(0.12)) {
      this.burst = 0.35 + 0.35 * this.skill;
      this.gunCd = 2.4 - this.skill;
    }
    if (this.burst > 0) {
      this.burst -= dt; this.shotAcc += dt;
      while (this.shotAcc > 0.11) { this.shotAcc -= 0.11; weapons.fireBullet(this, 'e', 0.05 * (1.35 - this.skill)); }
    }
    // SU-35:追蹤飛彈
    if (this.boss) {
      this.mslCd -= dt;
      if (this.mslCd <= 0 && dist < 2600 && aspect > 0.6) {
        weapons.fireMissile(this, player, 'e');
        this.mslCd = 9 + Math.random() * 3;
      }
    }
  }
}

function segmentHits(a, b, c, r) {
  const ab = t1.subVectors(b, a);
  const l2 = ab.lengthSq() || 1;
  const t = clamp(t2.subVectors(c, a).dot(ab) / l2, 0, 1);
  return t3.copy(a).addScaledVector(ab, t).distanceToSquared(c) < r * r;
}

export class Weapons {
  constructor(scene, fx, sfx) {
    this.scene = scene; this.fx = fx; this.sfx = sfx;
    this.bullets = Array.from({ length: 320 }, () => ({ on: false, pos: new V(), prev: new V(), vel: new V(), life: 0, team: 'p', pi: 0 }));
    this.missiles = [];
    this._d = new V();
  }

  fireBullet(shooter, team, spread = 0, aim = null) {
    const b = this.bullets.find((x) => !x.on);
    if (!b) return;
    const d = this._d.copy(aim || shooter.fwd);
    if (spread) d.x += (Math.random() - 0.5) * spread, d.y += (Math.random() - 0.5) * spread, d.z += (Math.random() - 0.5) * spread;
    d.normalize();
    b.on = true; b.team = team; b.life = 1.3;
    b.pos.copy(shooter.pos).addScaledVector(shooter.fwd, 9);
    if (team === 'p') { shooter.gunSide = -shooter.gunSide; b.pos.addScaledVector(shooter.right, 1.1 * shooter.gunSide); }
    b.prev.copy(b.pos);
    b.vel.copy(d).multiplyScalar(950).add(shooter.vel);
    const col = team === 'p' ? [1, 0.85, 0.45] : [1, 0.35, 0.2];
    b.pi = this.fx.tracer.spawn(b.pos, b.vel, { life: 1.3, s0: team === 'p' ? 1.6 : 2.2, a0: 1, color: col });
  }

  fireMissile(shooter, target, team) {
    let m = this.missiles.find((x) => !x.on);
    if (!m) {
      m = { on: false, mesh: makeMissile(team === 'p' ? 0xe6e9ec : 0x9a9fa6), pos: null, dir: new V(), speed: 0, target: null, team, life: 0, lost: false, flareChecked: false, puff: 0 };
      m.pos = m.mesh.position;
      this.missiles.push(m);
    }
    m.on = true; m.team = team; m.target = target; m.lost = !target; m.flareChecked = false;
    m.life = team === 'p' ? 6 : 8;
    m.pos.copy(shooter.pos).addScaledVector(shooter.up, -1.6).addScaledVector(shooter.fwd, 2);
    m.dir.copy(shooter.fwd);
    m.speed = shooter.speed + 30;
    m.mesh.visible = true;
    this.scene.add(m.mesh);
    this.sfx.missile();
    return m;
  }

  incoming() { return this.missiles.filter((m) => m.on && m.team === 'e' && !m.lost); }

  // ev: { enemyHit(e, dmg, missile), playerHit(dmg), flare(e) }
  update(dt, player, enemies, ev) {
    for (const b of this.bullets) {
      if (!b.on) continue;
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0 || b.pos.y < 0) { b.on = false; continue; }
      if (b.team === 'p') {
        for (const e of enemies) {
          if (!e.alive || !segmentHits(b.prev, b.pos, e.pos, e.radius * 1.25)) continue;
          b.on = false; this.fx.tracer.kill(b.pi); this.fx.hit(b.pos);
          ev.enemyHit(e, 1, false);
          break;
        }
      } else if (player.alive && segmentHits(b.prev, b.pos, player.pos, 8)) {
        b.on = false; this.fx.tracer.kill(b.pi); this.fx.hit(b.pos);
        ev.playerHit(2);
      }
    }

    for (const m of this.missiles) {
      if (!m.on) continue;
      const max = m.team === 'p' ? 480 : 330;
      const turn = m.team === 'p' ? 2.6 : 1.05;
      m.speed = Math.min(max, m.speed + 260 * dt);
      const tgt = m.target;
      if (tgt && tgt.alive && !m.lost) {
        const dist = m.pos.distanceTo(tgt.pos);
        const want = t1.copy(tgt.pos).addScaledVector(tgt.vel, (dist / m.speed) * 0.5).sub(m.pos).normalize();
        const ang = m.dir.angleTo(want);
        if (ang > 1.6) m.lost = true;
        else if (ang > 1e-4) {
          const step = Math.min(ang, turn * dt);
          const axis = t2.crossVectors(m.dir, want).normalize();
          m.dir.applyAxisAngle(axis, step).normalize();
        }
        if (tgt.boss && tgt.flares > 0 && !m.flareChecked && dist < 520) {
          m.flareChecked = true;
          if (Math.random() < 0.45) { tgt.flares--; m.lost = true; ev.flare(tgt); }
        }
        if (dist < (m.team === 'p' ? 24 : 16)) {
          this.detonate(m);
          if (m.team === 'p') ev.enemyHit(tgt, 10, true); else ev.playerHit(18);
          continue;
        }
      }
      m.pos.addScaledVector(m.dir, m.speed * dt);
      m.mesh.quaternion.setFromUnitVectors(Z, m.dir);
      m.puff += dt;
      while (m.puff > 0.02) { m.puff -= 0.02; this.fx.trailSmoke(t3.copy(m.pos).addScaledVector(m.dir, -2), m.team === 'e'); }
      m.life -= dt;
      if (m.life <= 0 || m.pos.y < ground(m.pos.x, m.pos.z)) this.detonate(m);
    }
  }

  detonate(m) {
    m.on = false; m.mesh.visible = false; this.scene.remove(m.mesh);
    this.fx.explode(m.pos, false);
  }

  clear() {
    for (const b of this.bullets) b.on = false;
    for (const m of this.missiles) { m.on = false; this.scene.remove(m.mesh); }
  }
}
