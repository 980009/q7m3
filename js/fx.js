// 粒子(煙、火、曳光彈)與機翼尾跡。全部預先配置,遊戲中不新增物件。
import * as THREE from './three.min.js?v=11';

const PVS = `
attribute float psize; attribute float palpha; attribute vec3 pcolor;
varying float vA; varying vec3 vC;
uniform float scale; uniform float boost;
void main() {
  vA = palpha; vC = pow(pcolor, vec3(2.2)) * boost;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(psize * scale / max(1.0, -mv.z), 400.0);
  gl_Position = projectionMatrix * mv;
}`;
const PFS = `
varying float vA; varying vec3 vC;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.15, d));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Particles {
  constructor(scene, count, additive) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.s0 = new Float32Array(count); this.s1 = new Float32Array(count);
    this.a0 = new Float32Array(count);
    this.drag = new Float32Array(count); this.rise = new Float32Array(count);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 500 }, boost: { value: additive ? 2.6 : 1 } }, vertexShader: PVS, fragmentShader: PFS,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    this.geo = g;
    scene.add(this.points);
  }

  // o: { life, s0, s1, a0, color:[r,g,b], drag, rise }
  spawn(p, v, o) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    const k = i * 3;
    this.pos[k] = p.x; this.pos[k + 1] = p.y; this.pos[k + 2] = p.z;
    this.vel[k] = v ? v.x : 0; this.vel[k + 1] = v ? v.y : 0; this.vel[k + 2] = v ? v.z : 0;
    this.col[k] = o.color[0]; this.col[k + 1] = o.color[1]; this.col[k + 2] = o.color[2];
    this.max[i] = this.life[i] = o.life;
    this.s0[i] = o.s0; this.s1[i] = o.s1 ?? o.s0; this.a0[i] = o.a0 ?? 1;
    this.drag[i] = o.drag ?? 0; this.rise[i] = o.rise ?? 0;
    this.size[i] = o.s0; this.alpha[i] = this.a0[i];
    return i;
  }

  kill(i) { this.life[i] = 0; this.alpha[i] = 0; this.size[i] = 0; }

  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      const k = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[k] *= dr; this.vel[k + 1] = this.vel[k + 1] * dr + this.rise[i] * dt; this.vel[k + 2] *= dr;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = 1 - this.life[i] / this.max[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = this.a0[i] * (1 - t) * (t < 0.1 ? t * 10 : 1);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.psize.needsUpdate = true;
    this.geo.attributes.palpha.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
  }

  setScale(s) { this.mat.uniforms.scale.value = s; }

  clear() { this.life.fill(0); this.alpha.fill(0); this.size.fill(0); }
}

// 尾跡帶:一串點,每點左右各一頂點,往後淡出。
const RVS = `
attribute float ra; varying float vA;
void main() { vA = ra; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RFS = `
uniform vec3 color; uniform float opacity; varying float vA;
void main() { gl_FragColor = vec4(color, vA * opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Ribbon {
  constructor(scene, n = 36, width = 0.7, color = 0xffffff) {
    this.n = n; this.width = width;
    this.pts = Array.from({ length: n }, () => new THREE.Vector3());
    this.side = new THREE.Vector3(1, 0, 0);
    this.pos = new Float32Array(n * 2 * 3);
    const a = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const f = 1 - i / (n - 1); a[i * 2] = a[i * 2 + 1] = f * f; }
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const j = i * 2; idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('ra', new THREE.BufferAttribute(a, 1));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: 0 } },
      vertexShader: RVS, fragmentShader: RFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.geo = g; this.acc = 0;
    scene.add(this.mesh);
  }

  reset(p) { for (const v of this.pts) v.copy(p); }

  // p:目前尖端位置;side:機翼方向(單位);op:目標不透明度
  update(dt, p, side, op) {
    this.acc += dt;
    if (this.acc > 0.025) {
      this.acc = 0;
      for (let i = this.n - 1; i > 0; i--) this.pts[i].copy(this.pts[i - 1]);
    }
    this.pts[0].copy(p);
    const o = this.mat.uniforms.opacity;
    o.value += (op - o.value) * Math.min(1, dt * 4);
    const w = this.width;
    for (let i = 0; i < this.n; i++) {
      const v = this.pts[i]; const k = i * 6;
      const ww = w * (1 + i * 0.05);
      this.pos[k] = v.x + side.x * ww; this.pos[k + 1] = v.y + side.y * ww; this.pos[k + 2] = v.z + side.z * ww;
      this.pos[k + 3] = v.x - side.x * ww; this.pos[k + 4] = v.y - side.y * ww; this.pos[k + 5] = v.z - side.z * ww;
    }
    this.geo.attributes.position.needsUpdate = true;
  }

  dispose(scene) { scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}

// 共用特效介面
export class FX {
  constructor(scene) {
    this.smoke = new Particles(scene, 1400, false);
    this.fire = new Particles(scene, 900, true);
    this.tracer = new Particles(scene, 400, true);
    this.shake = 0;
    this._v = new THREE.Vector3();
  }

  setScale(s) { this.smoke.setScale(s); this.fire.setScale(s); this.tracer.setScale(s); }

  explode(p, big = false) {
    const v = this._v; const k = big ? 1.8 : 1;
    this.fire.spawn(p, null, { life: 0.2, s0: 30 * k, s1: 70 * k, a0: 0.9, color: [1, 0.9, 0.7] });
    for (let i = 0; i < 26 * k; i++) {
      v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(30 + Math.random() * 70 * k);
      this.fire.spawn(p, v, { life: 0.5 + Math.random() * 0.6, s0: 9 * k, s1: 26 * k, a0: 0.9, color: [1, 0.45 + Math.random() * 0.3, 0.12], drag: 2.5 });
    }
    for (let i = 0; i < 18 * k; i++) {
      v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(15 + Math.random() * 40);
      const g = 0.15 + Math.random() * 0.15;
      this.smoke.spawn(p, v, { life: 2 + Math.random() * 1.5, s0: 14 * k, s1: 55 * k, a0: 0.7, color: [g, g, g], drag: 1.5, rise: 4 });
    }
  }

  hit(p) {
    this.fire.spawn(p, null, { life: 0.15, s0: 6, s1: 14, a0: 1, color: [1, 0.85, 0.5] });
  }

  trailSmoke(p, big = false) {
    const g = 0.82 + Math.random() * 0.1;
    this.smoke.spawn(p, null, { life: big ? 2.2 : 1.6, s0: big ? 5 : 3, s1: big ? 22 : 14, a0: 0.55, color: [g, g, g], rise: 2 });
  }

  update(dt) { this.smoke.update(dt); this.fire.update(dt); this.tracer.update(dt); this.shake = Math.max(0, this.shake - dt * 2.5); }

  clear() { this.smoke.clear(); this.fire.clear(); this.tracer.clear(); this.shake = 0; }
}
