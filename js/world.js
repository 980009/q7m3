// 黃昏的中央山脈峽谷:蜿蜒河谷、兩側山壁、夕陽天空、暖色霧、林木、雲。
// terrainHeight 同時供碰撞、生成位置與 AI 閃避使用。
import * as THREE from './three.min.js?v=7';

// 太陽在左前方低空(玩家開局朝 +z 飛);不放正前方,敵機才不會整場逆光成黑影。
export const SUN_DIR = new THREE.Vector3(-0.75, 0.16, 0.64).normalize();
const FOG = new THREE.Color(0xcf9a82);      // 地平線的暖色霧,天空在地平線處與它一致
const ZENITH = new THREE.Color(0x1f3765);
const SUN_GLOW = new THREE.Color(0xffb35c);
const DUSK = new THREE.Color(0x8a7398);     // 背向太陽那一側的紫色天空

export const WORLD = { size: 32000, river: 42 };

// ---- 2D value noise ----
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x, z) {
  const xi = Math.floor(x); const zi = Math.floor(z);
  const xf = x - xi; const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf); const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi); const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1); const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 4) {
  let f = 0; let amp = 0.5; let fr = 1;
  for (let i = 0; i < oct; i++) { f += amp * noise(x * fr, z * fr); amp *= 0.5; fr *= 2.03; }
  return f;
}
// 脊狀雜訊:山稜線尖、山谷圓,像被切割過的山脈。
function ridged(x, z) {
  let f = 0; let amp = 0.55; let fr = 1;
  for (let i = 0; i < 4; i++) { const n = 1 - Math.abs(noise(x * fr, z * fr) * 2 - 1); f += amp * n * n; amp *= 0.5; fr *= 2.1; }
  return f;
}
const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

// 主河谷中心線(沿 z 蜿蜒)。
export function pathX(z) { return 900 * Math.sin(z / 2600) + 380 * Math.sin(z / 1150 + 1.3); }

export function terrainHeight(x, z) {
  const d = Math.abs(x - pathX(z));
  const half = 620 + 260 * noise(z / 3000, 4.2);                // 谷底半寬
  const floor = 70 + 45 * fbm(x / 800, z / 800, 3);
  const peaks = 520 + 1250 * ridged(x / 2400 + 7, z / 2400);     // 山體
  const wall = smooth(half * 0.55, half * 2.1, d);               // 谷底 → 山壁
  let h = floor + (peaks - floor) * wall + 70 * fbm(x / 260, z / 260, 2) * wall;
  if (d < 95) h = Math.min(h, WORLD.river - 10 + d * 0.25);       // 河道
  return h;
}

function makeSky() {
  const geo = new THREE.SphereGeometry(15000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zen: { value: ZENITH }, hor: { value: FOG }, glow: { value: SUN_GLOW }, dusk: { value: DUSK }, sun: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 zen; uniform vec3 hor; uniform vec3 glow; uniform vec3 dusk; uniform vec3 sun; varying vec3 vP;
      void main(){
        float s = max(dot(vP, sun), 0.0);
        float h = clamp(vP.y, 0.0, 1.0);
        vec3 horizon = mix(mix(hor, dusk, 0.55 * (1.0 - s)), glow, pow(s, 6.0) * 0.8);
        vec3 c = mix(horizon, zen, pow(h * 1.6, 0.55) * (1.0 - 0.35 * pow(s, 3.0)));
        if (vP.y < 0.0) c = hor;
        c += glow * pow(s, 60.0) * 0.6 + vec3(1.0, 0.92, 0.75) * smoothstep(0.9993, 0.9997, s) * 1.4;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -1;
  return sky;
}

function makeTerrain() {
  const S = WORLD.size; const N = 210;
  const geo = new THREE.PlaneGeometry(S, S, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const meadow = new THREE.Color(0x7d8f45); const forest = new THREE.Color(0x3b5a33);
  const rock = new THREE.Color(0x7d6a5c); const crag = new THREE.Color(0xb59f88); const bank = new THREE.Color(0x9a8a6a);
  const e = S / N;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    const slope = Math.hypot(terrainHeight(x + e, z) - y, terrainHeight(x, z + e) - y) / e;
    const v = hash(x * 0.01, z * 0.01) * 0.12;
    if (y < WORLD.river + 8) c.copy(bank);
    else if (slope > 0.75) c.copy(rock).lerp(crag, Math.min(1, (y - 600) / 900));
    else if (y < 260 && slope < 0.3) c.copy(meadow);
    else c.copy(forest).lerp(rock, Math.min(1, Math.max(0, (y - 900) / 600) + slope * 0.3));
    c.offsetHSL(0, 0, v - 0.06);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  return new THREE.Mesh(geo, mat);
}

// 沿河谷中心線的一條水面帶,反射夕陽。
function makeRiver() {
  const L = WORLD.size; const N = 400; const W = 120;
  const verts = []; const idx = [];
  for (let i = 0; i <= N; i++) {
    const z = -L / 2 + (L * i) / N;
    const x = pathX(z);
    verts.push(x - W, WORLD.river, z, x + W, WORLD.river, z);
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhongMaterial({ color: 0x2a4a63, specular: 0xffc58a, shininess: 90, emissive: 0x1a2232 });
  return new THREE.Mesh(geo, mat);
}

// 林木:低多邊形針葉樹,放在緩坡與中低海拔,貼地飛時提供速度參考。
function makeTrees() {
  const geo = new THREE.ConeGeometry(1, 1, 5);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0x2c4a2e, flatShading: true });
  const COUNT = 2600;
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let n = 0;
  for (let tries = 0; n < COUNT && tries < COUNT * 8; tries++) {
    const z = (rnd() - 0.5) * 22000;
    const x = pathX(z) + (rnd() - 0.5) * 5200;
    const y = terrainHeight(x, z);
    if (y < WORLD.river + 20 || y > 1150) continue;
    const slope = Math.abs(terrainHeight(x + 40, z) - y) / 40;
    if (slope > 0.6) continue;
    const k = 0.7 + rnd() * 0.8;
    p.set(x, y - 3, z); s.set(13 * k, 42 * k, 13 * k);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * 6);
    m.compose(p, q, s);
    mesh.setMatrixAt(n++, m);
  }
  mesh.count = n;
  return mesh;
}

function makeClouds() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffe3cf, emissive: 0xd98f78, emissiveIntensity: 0.55, flatShading: true });
  const COUNT = 170;
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
  let i = 0;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  while (i < COUNT) {
    const cx = (rnd() - 0.5) * 20000; const cz = (rnd() - 0.5) * 20000; const cy = 2700 + rnd() * 900;
    const puffs = 4 + Math.floor(rnd() * 5);
    for (let k = 0; k < puffs && i < COUNT; k++, i++) {
      p.set(cx + (rnd() - 0.5) * 380, cy + (rnd() - 0.5) * 40, cz + (rnd() - 0.5) * 240);
      const r = 80 + rnd() * 110;
      s.set(r * 1.8, r * 0.45, r);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * 3);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    }
  }
  return mesh;
}

// 谷底薄霧:幾片半透明的扁平團塊,貼在河谷上方。
function makeMist() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xf2c7a8, transparent: true, opacity: 0.07, depthWrite: false });
  const COUNT = 46;
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
  let seed = 23;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < COUNT; i++) {
    const z = (rnd() - 0.5) * 20000;
    p.set(pathX(z) + (rnd() - 0.5) * 500, 120 + rnd() * 60, z);
    s.set(380 + rnd() * 300, 28, 520 + rnd() * 400);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.renderOrder = 2;
  return mesh;
}

export function createWorld(scene) {
  scene.fog = new THREE.Fog(FOG.getHex(), 2600, 10500);
  scene.background = FOG.clone();

  const sky = makeSky();
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xb8c4ea, 0x6e4c3c, 1.75));
  const sun = new THREE.DirectionalLight(0xffb878, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sun);

  scene.add(makeTerrain());
  scene.add(makeRiver());
  scene.add(makeTrees());
  scene.add(makeClouds());
  scene.add(makeMist());

  return {
    update(camera) { sky.position.copy(camera.position); },
  };
}
