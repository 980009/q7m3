// 黃昏的中央山脈峽谷:蜿蜒河谷、兩側山壁、夕陽天空、暖色霧、林木、雲。
// terrainHeight 同時供碰撞、生成位置與 AI 閃避使用。
import * as THREE from './three.min.js?v=9';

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
  let h = floor + (peaks - floor) * wall + 70 * fbm(x / 260, z / 260, 2) * wall + 22 * fbm(x / 95, z / 95, 2) * (0.25 + wall);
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
        c += glow * pow(s, 60.0) * 1.2 + vec3(1.0, 0.85, 0.6) * smoothstep(0.9992, 0.9997, s) * 14.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -1;
  return sky;
}

// 地表細節貼圖:斑塊 + 細顆粒,以世界座標重複,近看不再是一整片純色。
function detailTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const v = 190 + Math.random() * 65 | 0; const r = 6 + Math.random() * 26;
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, r, r * (0.4 + Math.random() * 0.6), Math.random() * 3, 0, Math.PI * 2); g.fill();
  }
  const img = g.getImageData(0, 0, 256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 34;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const meadow = new THREE.Color(0x7d8f45); const forest = new THREE.Color(0x3b5a33); const moss = new THREE.Color(0x56703a);
const rock = new THREE.Color(0x7d6a5c); const crag = new THREE.Color(0xb59f88); const bank = new THREE.Color(0x9a8a6a);
function groundColor(c, x, y, z, slope) {
  const v = hash(x * 0.013, z * 0.013) * 0.1 + noise(x / 400, z / 400) * 0.1;
  if (y < WORLD.river + 10) c.copy(bank);
  else if (slope > 0.8) c.copy(rock).lerp(crag, Math.min(1, Math.max(0, (y - 500) / 900)));
  else if (slope > 0.55) c.copy(moss).lerp(rock, (slope - 0.55) / 0.25);
  else if (y < 260 && slope < 0.3) c.copy(meadow).lerp(moss, noise(x / 300, z / 300) * 0.6);
  else c.copy(forest).lerp(rock, Math.min(1, Math.max(0, (y - 900) / 600) + slope * 0.25));
  c.offsetHSL(0, 0, v - 0.08);
}

// 一塊地形網格。cell 越小越精細;hole 內的頂點壓低,讓位給高解析度的內圈。
function terrainPatch(x0, z0, w, d, cell, mat, hole) {
  const nx = Math.round(w / cell); const nz = Math.round(d / cell);
  const geo = new THREE.PlaneGeometry(w, d, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate(x0 + w / 2, 0, z0 + d / 2);
  const pos = geo.attributes.position;
  const H = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) H[i] = terrainHeight(pos.getX(i), pos.getZ(i));
  const colors = new Float32Array(pos.count * 3);
  const uv = geo.attributes.uv;
  const c = new THREE.Color();
  const row = nx + 1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const z = pos.getZ(i); let y = H[i];
    const ix = i % row; const iz = (i / row) | 0;
    const hx = H[iz * row + Math.min(nx, ix + 1)] - H[iz * row + Math.max(0, ix - 1)];
    const hz = H[Math.min(nz, iz + 1) * row + ix] - H[Math.max(0, iz - 1) * row + ix];
    const slope = Math.hypot(hx, hz) / (2 * cell);
    groundColor(c, x, y, z, slope);
    if (hole && x > hole.x0 + cell && x < hole.x1 - cell && z > hole.z0 + cell && z < hole.z1 - cell) y -= 60;
    pos.setY(i, y);
    uv.setXY(i, x / 70, z / 70);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

// 內圈:沿河谷的高解析度地形(約 50 公尺一格);外圈:大範圍的遠景山脈。
export const INNER = { x0: -4800, x1: 4800, z0: -12500, z1: 12500 };
function makeTerrain() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTexture() });
  const g = new THREE.Group();
  const I = INNER;
  g.add(terrainPatch(I.x0, I.z0, I.x1 - I.x0, I.z1 - I.z0, 60, mat, null));
  const S = WORLD.size;
  g.add(terrainPatch(-S / 2, -S / 2, S, S, 160, mat, I));
  return g;
}

// 沿河谷中心線的一條水面帶,反射夕陽。
function makeRiver() {
  const L = WORLD.size; const N = 1200; const W = 110;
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
  const mat = new THREE.MeshPhongMaterial({ color: 0x46667e, specular: 0xffc58a, shininess: 90, emissive: 0x2a3042 });
  return new THREE.Mesh(geo, mat);
}

// 把幾個非索引幾何合併成一個(樹冠分層用)。
function mergeGeos(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

function scatter(mesh, count, pick, seed) {
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
  const col = new THREE.Color();
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let n = 0;
  for (let tries = 0; n < count && tries < count * 10; tries++) {
    const z = INNER.z0 + rnd() * (INNER.z1 - INNER.z0);
    const x = pathX(z) + (rnd() - 0.5) * 7000;
    if (x < INNER.x0 || x > INNER.x1) continue;
    const y = terrainHeight(x, z);
    const slope = Math.hypot(terrainHeight(x + 30, z) - y, terrainHeight(x, z + 30) - y) / 30;
    const r = pick(x, y, z, slope, rnd, col);
    if (!r) continue;
    p.set(x, y + r.dy, z); s.set(r.w, r.h, r.w);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * 6.28);
    if (r.tilt) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() - 0.5, 0, rnd() - 0.5)));
    m.compose(p, q, s);
    mesh.setMatrixAt(n, m); mesh.setColorAt(n, col);
    n++;
  }
  mesh.count = n;
  return mesh;
}

// 針葉樹:三層樹冠 + 樹幹;闊葉樹:圓樹冠;岩石:不規則多面體。顏色逐棵略有差異。
function makeFlora() {
  const g = new THREE.Group();
  const layers = [];
  for (const [r, h, y] of [[1, 0.5, 0.3], [0.78, 0.45, 0.55], [0.52, 0.42, 0.78]]) {
    const c = new THREE.ConeGeometry(r, h, 7, 1, true); c.translate(0, y, 0); layers.push(c);
  }
  const trunk = new THREE.CylinderGeometry(0.08, 0.1, 0.32, 5, 1, true); trunk.translate(0, 0.16, 0); layers.push(trunk);
  const pine = new THREE.InstancedMesh(mergeGeos(layers), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 5500);
  g.add(scatter(pine, 5500, (x, y, z, slope, rnd, col) => {
    if (y < WORLD.river + 25 || y > 1250 || slope > 0.62) return null;
    if (noise(x / 700, z / 700) < 0.32) return null; // 成片的林子,中間留空地
    const k = 0.7 + rnd() * 0.8;
    col.setHSL(0.3 + rnd() * 0.06, 0.35 + rnd() * 0.15, 0.17 + rnd() * 0.08);
    return { w: 12 * k, h: 44 * k, dy: -2 };
  }, 11));

  const leafy = new THREE.InstancedMesh(mergeGeos([new THREE.IcosahedronGeometry(1, 0).translate(0, 1.1, 0), new THREE.CylinderGeometry(0.12, 0.16, 0.7, 5, 1, true).translate(0, 0.35, 0)]),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), 2200);
  g.add(scatter(leafy, 2200, (x, y, z, slope, rnd, col) => {
    if (y < WORLD.river + 12 || y > 420 || slope > 0.4) return null;
    const k = 0.7 + rnd() * 0.7;
    col.setHSL(0.2 + rnd() * 0.08, 0.4, 0.22 + rnd() * 0.1);
    return { w: 11 * k, h: 12 * k, dy: -1 };
  }, 29));

  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 1400);
  g.add(scatter(rocks, 1400, (x, y, z, slope, rnd, col) => {
    const nearRiver = Math.abs(x - pathX(z)) < 260;
    if (!(slope > 0.7 || (nearRiver && rnd() < 0.5))) return null;
    const k = nearRiver ? 4 + rnd() * 6 : 8 + rnd() * 22;
    col.setHSL(0.07, 0.12, 0.34 + rnd() * 0.18);
    return { w: k, h: k * (0.5 + rnd() * 0.5), dy: 0, tilt: true };
  }, 41));
  return g;
}

function makeClouds() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffe3cf, emissive: 0xd98f78, emissiveIntensity: 0.55 });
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
  scene.add(makeFlora());
  scene.add(makeClouds());

  return {
    update(camera) { sky.position.copy(camera.position); },
  };
}
