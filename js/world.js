// 黃昏的中央山脈峽谷:蜿蜒河谷、兩側山壁、夕陽天空、暖色霧、林木、雲。
// terrainHeight 同時供碰撞、生成位置與 AI 閃避使用。
import * as THREE from './three.min.js?v=10';

// 太陽在左前方低空(玩家開局朝 +z 飛);不放正前方,敵機才不會整場逆光成黑影。
export const SUN_DIR = new THREE.Vector3(-0.75, 0.16, 0.64).normalize();
const FOG = new THREE.Color(0xc39a80);      // 地平線的暖色霧,天空在地平線處與它一致
const ZENITH = new THREE.Color(0x22406e);
const SUN_GLOW = new THREE.Color(0xffa04a);
const DUSK = new THREE.Color(0x76678f);     // 背向太陽那一側的紫色天空

// ---- 大氣霧 ----
// 取代 three 內建的霧:高度霧(谷底濃、山頂淡)+ 遠景霾,霧色朝太陽方向偏金橘,和天空地平線用同一個公式,
// 所以山的輪廓會一層層淡進天空。常數直接寫進 shader,所有內建材質(含 InstancedMesh)都自動套用。
const v3 = (c) => (c.isColor ? `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})` : `vec3(${c.x.toFixed(4)}, ${c.y.toFixed(4)}, ${c.z.toFixed(4)})`);
const SKYFN = `
vec3 atmosColor(vec3 dir) {
  float s = max(dot(dir, normalize(${v3(SUN_DIR)})), 0.0);
  return mix(mix(${v3(FOG)}, ${v3(DUSK)}, 0.5 * (1.0 - s)), ${v3(SUN_GLOW)}, pow(s, 6.0) * 0.85);
}`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogWorld;\n#endif';
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 fogW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    fogW = instanceMatrix * fogW;
  #endif
  vFogWorld = (modelMatrix * fogW).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  uniform float fogNear; uniform float fogFar;
  ${SKYFN}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  vec3 fv = vFogWorld - cameraPosition;
  float fd = length(fv);
  vec3 fdir = fv / max(fd, 1.0);
  const float HF = 0.0011;
  float y0 = max(cameraPosition.y, 0.0);
  float hk = abs(fv.y) > 1.0 ? (exp(-HF * y0) - exp(-HF * (y0 + fv.y))) / (HF * fv.y) : exp(-HF * y0);
  float depth = fd * (0.00007 * hk + 0.00003);
  float fogAmt = max(1.0 - exp(-depth), smoothstep(10500.0, 14500.0, fd));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, atmosColor(fdir), fogAmt);
#endif`;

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

function makeSky(sunK = 1) {
  const geo = new THREE.SphereGeometry(15000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { zen: { value: ZENITH }, hor: { value: FOG }, glow: { value: SUN_GLOW }, dusk: { value: DUSK }, sun: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 zen; uniform vec3 hor; uniform vec3 glow; uniform vec3 dusk; uniform vec3 sun; varying vec3 vP;
      ${SKYFN}
      void main(){
        float s = max(dot(vP, sun), 0.0);
        float h = clamp(vP.y, 0.0, 1.0);
        vec3 horizon = atmosColor(vP);
        vec3 c = mix(horizon, zen, pow(h * 1.4, 0.6) * (1.0 - 0.4 * pow(s, 3.0)));
        c += glow * pow(s, 60.0) * 1.2 + vec3(1.0, 0.85, 0.6) * smoothstep(0.9992, 0.9997, s) * ${(14 * sunK).toFixed(2)};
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
// 由雜訊高度場算出的法線貼圖:低角度夕陽下地表會有細碎的起伏陰影。
function normalTexture(strength, oct) {
  const N = 256; const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let f = 0; let a = 0.5; let fr = 8;
    for (let o = 0; o < oct; o++) { f += a * noise((x / N) * fr, (y / N) * fr + o * 17); a *= 0.5; fr *= 2; }
    h[y * N + x] = f;
  }
  // 讓雜訊可無縫重複:用環繞索引取鄰點
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'); const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * strength * 4;
    const dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * strength * 4;
    const l = Math.hypot(dx, dy, 1); const i = (y * N + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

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
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), normalMap: normalTexture(1.2, 3), normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.96, metalness: 0, envMapIntensity: 0.12 });
  // 谷底平地畫成一格格的田:稻田、菜田、翻過的土,田埂是深色細線,田裡有犁溝。用世界座標在 shader 裡算,不增加面數。
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    {
      vec3 wp = vFogWorld;
      float rx = 900.0 * sin(wp.z / 2600.0) + 380.0 * sin(wp.z / 1150.0 + 1.3);
      float dr = abs(wp.x - rx);
      vec3 fn = normalize(cross(dFdx(wp), dFdy(wp)));
      float farm = smoothstep(0.93, 0.98, abs(fn.y)) * smoothstep(125.0, 170.0, dr) * (1.0 - smoothstep(520.0, 650.0, dr)) * (1.0 - smoothstep(170.0, 215.0, wp.y));
      if (farm > 0.01) {
        vec2 sz = vec2(90.0, 140.0);
        vec2 q = vec2(wp.x - rx, wp.z) / sz;
        vec2 cell = floor(q); vec2 f = fract(q);
        float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
        vec3 fc = h < 0.3 ? vec3(0.36, 0.27, 0.07) : h < 0.55 ? vec3(0.13, 0.2, 0.04) : h < 0.75 ? vec3(0.2, 0.12, 0.07) : vec3(0.24, 0.27, 0.07);
        fc *= 0.88 + 0.12 * sin((h > 0.5 ? f.x * sz.x : f.y * sz.y) * 1.3);
        float edge = min(min(f.x, 1.0 - f.x) * sz.x, min(f.y, 1.0 - f.y) * sz.y);
        fc = mix(vec3(0.05, 0.07, 0.025), fc, smoothstep(1.5, 4.5, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, fc, farm);
      }
    }`);
  };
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
  const nrm = new Float32Array(verts.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  const uv = []; for (let i = 0; i < verts.length; i += 3) uv.push(verts[i] / 45, verts[i + 2] / 45);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const nm = normalTexture(0.9, 5); nm.repeat.set(1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x2c4654, roughness: 0.05, metalness: 0.25, normalMap: nm, normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: 3.0 });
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

// 地形網格上的實際高度(依網格三角形內插),道路和房屋貼著畫出來的地面,不會浮空或埋進去。
function meshHeight(x, z) {
  const I = INNER; const nx = Math.round((I.x1 - I.x0) / 60); const nz = Math.round((I.z1 - I.z0) / 60);
  const cw = (I.x1 - I.x0) / nx; const cd = (I.z1 - I.z0) / nz;
  const gx = (x - I.x0) / cw; const gz = (z - I.z0) / cd;
  const ix = Math.min(nx - 1, Math.max(0, Math.floor(gx))); const iz = Math.min(nz - 1, Math.max(0, Math.floor(gz)));
  const fx = gx - ix; const fz = gz - iz;
  const X0 = I.x0 + ix * cw; const Z0 = I.z0 + iz * cd;
  const ha = terrainHeight(X0, Z0); const hb = terrainHeight(X0, Z0 + cd); const hd = terrainHeight(X0 + cw, Z0);
  if (fx + fz <= 1) return ha + (hd - ha) * fx + (hb - ha) * fz;
  const hc = terrainHeight(X0 + cw, Z0 + cd);
  return hc + (hb - hc) * (1 - fx) + (hd - hc) * (1 - fz);
}

// 道路沿河谷,在河的一側跑,每隔一段換邊,換邊處架橋過河。
const ROAD_OFF = 240;
const roadOffset = (z) => ROAD_OFF * Math.max(-1, Math.min(1, Math.sin(z / 1700) * 3));
const roadX = (z) => pathX(z) + roadOffset(z);
// 每座橋的橋面高度:取兩岸路面的最高點再高一點,橋面平平地跨過河道
const deckCache = new Map();
function deckHeight(z) {
  const k = Math.round(z / (1700 * Math.PI));
  if (!deckCache.has(k)) {
    const zc = k * 1700 * Math.PI; let h = WORLD.river + 16;
    for (let zz = zc - 800; zz <= zc + 800; zz += 8) {
      const x = roadX(zz); const d = Math.abs(x - pathX(zz));
      if (d > 95 && d < 150) h = Math.max(h, meshHeight(x, zz));
    }
    deckCache.set(k, h + 3);
  }
  return deckCache.get(k);
}

function makeRoad() {
  const W = 7; const step = 15;
  const z0 = INNER.z0 + 200; const z1 = INNER.z1 - 200; const N = Math.floor((z1 - z0) / step);
  const pos = []; const col = []; const idx = [];
  const asphalt = [0.05, 0.048, 0.05]; const verge = [0.16, 0.13, 0.1];
  for (let i = 0; i <= N; i++) {
    const z = z0 + i * step; const x = roadX(z);
    const dx = (roadX(z + 1) - roadX(z - 1)) / 2; const l = Math.hypot(dx, 1);
    const px = 1 / l; const pz = -dx / l;           // 垂直道路方向
    for (const [k, c] of [[-1.35, verge], [-1, asphalt], [1, asphalt], [1.35, verge]]) {
      const vx = x + px * W * k; const vz = z + pz * W * k;
      const y = Math.max(meshHeight(vx, vz), Math.abs(vx - pathX(vz)) < 140 ? deckHeight(vz) : -1e9) + 1.2;
      pos.push(vx, y, vz); col.push(...c);
    }
    if (i < N) for (let j = 0; j < 3; j++) { const a = i * 4 + j; idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const road = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));

  // 橋:道路跨河段的橋面、護欄、橋墩
  const g = new THREE.Group(); g.add(road);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const parts = []; const o = new THREE.Object3D();
  const put = (x, y, z, sx, sy, sz, yaw) => { o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); parts.push(o.matrix.clone()); };
  for (let z = z0; z < z1; z += 10) {
    const x = roadX(z);
    if (Math.abs(x - pathX(z)) > 130) continue;
    const yaw = Math.atan2(roadX(z + 1) - roadX(z - 1), 2);
    const DECK = deckHeight(z);
    put(x, DECK - 1.5, z, 18, 3, 10.5, yaw);                       // 橋面
    const nx = Math.cos(yaw); const nz = -Math.sin(yaw);
    put(x + nx * 9, DECK + 1.6, z + nz * 9, 0.6, 1.6, 10.5, yaw);   // 護欄
    put(x - nx * 9, DECK + 1.6, z - nz * 9, 0.6, 1.6, 10.5, yaw);
    if (Math.round(z / 10) % 4 === 0) put(x, (DECK + WORLD.river - 20) / 2, z, 5, DECK - WORLD.river + 20, 5, yaw); // 橋墩
  }
  const bridge = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x8a8278, roughness: 0.85, metalness: 0.1 }), parts.length);
  parts.forEach((m, i) => bridge.setMatrixAt(i, m));
  g.add(bridge);
  return g;
}

// 村落:沿路的房舍,白牆、紅瓦或灰瓦,窗戶亮著暖色燈光(HDR 亮度,後製泛光會讓它發亮)。
function makeVillages() {
  const g = new THREE.Group();
  // 房子:牆 + 兩片斜屋頂,頂點色分出牆與屋頂
  const wall = new THREE.BoxGeometry(1, 0.62, 1).toNonIndexed(); wall.translate(0, 0.31, 0);
  const roofL = new THREE.BoxGeometry(0.62, 0.05, 1.1).toNonIndexed(); roofL.rotateZ(0.55); roofL.translate(-0.25, 0.78, 0);
  const roofR = new THREE.BoxGeometry(0.62, 0.05, 1.1).toNonIndexed(); roofR.rotateZ(-0.55); roofR.translate(0.25, 0.78, 0);
  const gable = new THREE.BufferGeometry();
  gable.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0.62, 0.5, 0.5, 0.62, 0.5, 0, 0.92, 0.5, 0.5, 0.62, -0.5, -0.5, 0.62, -0.5, 0, 0.92, -0.5], 3));
  gable.computeVertexNormals();
  const parts = [[wall, [0.85, 0.8, 0.72]], [gable, [0.85, 0.8, 0.72]], [roofL, [0.32, 0.1, 0.07]], [roofR, [0.32, 0.1, 0.07]]];
  const merged = mergeGeos(parts.map((p) => p[0]));
  const cols = []; for (const [geo, c] of parts) for (let i = 0; i < geo.attributes.position.count; i++) cols.push(...c);
  merged.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const MAXH = 420;
  const houses = new THREE.InstancedMesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }), MAXH);
  const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.6, 0.9), side: THREE.DoubleSide }), MAXH * 2);
  const o = new THREE.Object3D(); const w = new THREE.Object3D(); const c = new THREE.Color();
  let seed = 91; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let n = 0; let nw = 0;
  const centers = [-10800, -8200, -6900, -3900, -1400, 1900, 4300, 6600, 9300, 11200];
  for (const cz of centers) {
    const count = 22 + Math.floor(rnd() * 22);
    for (let k = 0, tries = 0; k < count && tries < count * 6 && n < MAXH; tries++) {
      const z = cz + (rnd() - 0.5) * 700;
      const side = Math.sign(roadOffset(z)) || 1;
      const x = roadX(z) + side * (22 + rnd() * 160) * (rnd() < 0.8 ? 1 : -0.5);
      if (Math.abs(x - pathX(z)) < 140 || Math.abs(x - roadX(z)) < 16) continue;
      const y = meshHeight(x, z);
      const sl = Math.hypot(meshHeight(x + 12, z) - y, meshHeight(x, z + 12) - y) / 12;
      if (sl > 0.18 || y > 260) continue;
      const sx = 9 + rnd() * 8; const sz = 13 + rnd() * 12; const sy = 9 + rnd() * 5;
      const yaw = Math.atan2(roadX(z + 1) - roadX(z - 1), 2) + (rnd() < 0.7 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.2;
      o.position.set(x, y - 1, z); o.rotation.set(0, yaw, 0); o.scale.set(sx, sy, sz); o.updateMatrix();
      houses.setMatrixAt(n, o.matrix);
      const tone = rnd(); c.setRGB(0.9 + tone * 0.1, 0.88 + tone * 0.1, 0.85 + tone * 0.08);
      if (rnd() < 0.35) c.setRGB(0.75, 0.8, 0.9);      // 灰藍瓦
      houses.setColorAt(n, c);
      n++; k++;
      // 兩扇亮燈的窗(長邊外側一點點)
      for (const sgn of [1, -1]) {
        if (rnd() < 0.3) continue;
        w.position.set(sgn * 0.505, 0.33, (rnd() - 0.5) * 0.5); w.rotation.set(0, Math.PI / 2, 0); w.scale.set(0.16, 0.2, 1); w.updateMatrix();
        w.matrix.premultiply(o.matrix);
        win.setMatrixAt(nw++, w.matrix);
      }
    }
  }
  houses.count = n; win.count = nw;
  g.add(houses, win);
  return g;
}

// 把幾何的頂點依方向加一點固定的隨機起伏,輪廓就不會是工整的幾何體。
function roughen(geo, amt, seed) {
  const pos = geo.attributes.position; const v = new THREE.Vector3();
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cache = new Map();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;  // 共用頂點要位移一致,才不會裂開
    if (!cache.has(key)) cache.set(key, [1 + (rnd() - 0.5) * amt, (rnd() - 0.5) * amt * 0.5]);
    const [k, dy] = cache.get(key);
    pos.setXYZ(i, v.x * k, v.y + dy, v.z * k);
  }
  // 平滑法線:同一位置的頂點共用平均後的法線
  geo.computeVertexNormals();
  const nor = geo.attributes.normal; const acc = new Map(); const keys = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`; keys.push(key);
    const n = acc.get(key) || [0, 0, 0]; n[0] += nor.getX(i); n[1] += nor.getY(i); n[2] += nor.getZ(i); acc.set(key, n);
  }
  for (let i = 0; i < pos.count; i++) { const n = acc.get(keys[i]); const l = Math.hypot(n[0], n[1], n[2]) || 1; nor.setXYZ(i, n[0] / l, n[1] / l, n[2] / l); }
  return geo;
}

// 針葉樹:四層參差的樹冠 + 樹幹;闊葉樹:凹凸的圓樹冠;岩石:不規則圓石。顏色逐棵略有差異。
function makeFlora() {
  const g = new THREE.Group();
  const layers = [];
  let ls = 3;
  for (const [r, h, y] of [[1, 0.42, 0.26], [0.82, 0.4, 0.46], [0.62, 0.36, 0.64], [0.4, 0.34, 0.82]]) {
    const c = new THREE.ConeGeometry(r, h, 8, 1, true).toNonIndexed(); c.translate(0, y, 0);
    roughen(c, 0.45, ls += 7); layers.push(c);
  }
  const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.3, 5, 1, true).toNonIndexed(); trunk.translate(0, 0.15, 0); layers.push(trunk);
  const pine = new THREE.InstancedMesh(mergeGeos(layers), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 4600);
  g.add(scatter(pine, 4600, (x, y, z, slope, rnd, col) => {
    if (y < WORLD.river + 25 || y > 1250 || slope > 0.62) return null;
    if (noise(x / 700, z / 700) < 0.32) return null; // 成片的林子,中間留空地
    const k = 0.7 + rnd() * 0.8;
    col.setHSL(0.27 + rnd() * 0.07, 0.28 + rnd() * 0.15, 0.13 + rnd() * 0.07);
    return { w: 11 * k, h: 46 * k, dy: -2 };
  }, 11));

  const crown = roughen(new THREE.IcosahedronGeometry(1, 1), 0.5, 77); crown.scale(1, 0.85, 1); crown.translate(0, 1.15, 0);
  const leafy = new THREE.InstancedMesh(mergeGeos([crown, new THREE.CylinderGeometry(0.1, 0.15, 0.7, 5, 1, true).toNonIndexed().translate(0, 0.35, 0)]),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), 1200);
  g.add(scatter(leafy, 1200, (x, y, z, slope, rnd, col) => {
    if (y < WORLD.river + 12 || y > 420 || slope > 0.4) return null;
    const k = 0.7 + rnd() * 0.7;
    col.setHSL(0.2 + rnd() * 0.07, 0.42, 0.1 + rnd() * 0.05);
    return { w: 11 * k, h: 12 * k, dy: -1 };
  }, 29));

  const rockGeo = roughen(new THREE.IcosahedronGeometry(1, 0), 0.4, 123);
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 1100);
  g.add(scatter(rocks, 1100, (x, y, z, slope, rnd, col) => {
    const nearRiver = Math.abs(x - pathX(z)) < 260;
    if (!(slope > 0.7 || (nearRiver && rnd() < 0.5))) return null;
    const k = nearRiver ? 4 + rnd() * 6 : 8 + rnd() * 22;
    col.setHSL(0.07, 0.1, 0.24 + rnd() * 0.12);
    return { w: k, h: k * (0.45 + rnd() * 0.4), dy: -k * 0.15, tilt: true };
  }, 41));
  return g;
}

// ---- 雲 ----
// 柔和的雲團貼圖(2x2 圖集,四種形狀),用面向鏡頭的貼片排成雲堆;朝太陽那側亮金色,背光面偏紫灰。
function cloudAtlas() {
  const S = 128; const c = document.createElement('canvas'); c.width = c.height = S * 2;
  const g = c.getContext('2d');
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * S; const oy = Math.floor(t / 2) * S;
    g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip();
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2; const d = Math.sqrt(rnd()) * S * 0.26;
      const x = ox + S / 2 + Math.cos(a) * d; const y = oy + S * 0.55 + Math.sin(a) * d * 0.6;
      const r = S * (0.1 + rnd() * 0.16);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}

function makeClouds() {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index; geo.attributes.position = quad.attributes.position; geo.attributes.uv = quad.attributes.uv;
  const off = []; const info = [];
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cluster = (cx, cy, cz, n, spread, size) => {
    for (let k = 0; k < n; k++) {
      off.push(cx + (rnd() - 0.5) * spread, cy + (rnd() - 0.3) * size * 0.35, cz + (rnd() - 0.5) * spread * 0.7);
      info.push(size * (0.6 + rnd() * 0.6), Math.floor(rnd() * 4), rnd());
    }
  };
  for (let i = 0; i < 34; i++) cluster((rnd() - 0.5) * 22000, 2800 + rnd() * 900, (rnd() - 0.5) * 22000, 7 + Math.floor(rnd() * 6), 900, 520);
  // 山腰的低雲:幾縷掛在山脊旁,飛行時會從旁邊掠過
  for (let i = 0; i < 26; i++) {
    const z = (rnd() - 0.5) * 22000; const side = rnd() < 0.5 ? -1 : 1;
    const x = pathX(z) + side * (900 + rnd() * 1400);
    cluster(x, Math.max(terrainHeight(x, z) * 0.6, 500) + 300 + rnd() * 400, z, 4 + Math.floor(rnd() * 3), 600, 300);
  }
  geo.setAttribute('offset', new THREE.InstancedBufferAttribute(new Float32Array(off), 3));
  geo.setAttribute('info', new THREE.InstancedBufferAttribute(new Float32Array(info), 3));
  geo.instanceCount = off.length / 3;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: cloudAtlas() } },
    vertexShader: `attribute vec3 offset; attribute vec3 info; varying vec2 vUv; varying vec3 vW; varying float vH; varying float vR;
      void main(){
        vec2 cell = vec2(mod(info.y, 2.0), floor(info.y / 2.0));
        vUv = (uv + cell) * 0.5; vH = uv.y; vR = info.z;
        vec4 mv = modelViewMatrix * vec4(offset, 1.0);
        mv.xy += position.xy * vec2(info.x * 2.2, info.x * 0.85);
        vW = offset + (inverse(mat3(viewMatrix)) * vec3(position.xy * vec2(info.x * 2.2, info.x * 0.85), 0.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vW; varying float vH; varying float vR;
      ${SKYFN}
      void main(){
        float a = texture2D(map, vUv).a;
        if (a < 0.01) discard;
        vec3 fv = vW - cameraPosition; float fd = length(fv); vec3 dir = fv / fd;
        float toSun = max(dot(dir, normalize(${v3(SUN_DIR)})), 0.0);
        vec3 shade = vec3(0.3, 0.25, 0.32);
        vec3 lit = vec3(0.92, 0.6, 0.42);
        vec3 c = mix(shade, lit, clamp(vH * 0.9 + 0.1 + vR * 0.15, 0.0, 1.0));
        c += vec3(1.4, 0.8, 0.4) * pow(toSun, 8.0) * (1.0 - a) * 2.0;   // 逆光時雲邊透出金光
        float fogAmt = max(1.0 - exp(-fd * 0.00011), smoothstep(10500.0, 15000.0, fd)) * 0.85;
        c = mix(c, atmosColor(dir), fogAmt);
        gl_FragColor = vec4(c, min(a * 1.15, 0.9) * (1.0 - smoothstep(12000.0, 16000.0, fd)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}


export function createWorld(scene, renderer) {
  scene.fog = new THREE.Fog(FOG.getHex(), 2600, 10500);
  scene.background = FOG.clone();

  const sky = makeSky();
  scene.add(sky);

  // 環境反射:把天空烘成環境貼圖,金屬機身、座艙罩、河面都會映出夕陽天空
  if (renderer) {
    const envScene = new THREE.Scene(); const envSky = makeSky(0.25); envSky.scale.setScalar(0.1); envScene.add(envSky);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.02, 1, 3000).texture;
    pm.dispose();
  }

  scene.add(new THREE.HemisphereLight(0x8fa3d6, 0x3a2a22, 0.9));
  const sun = new THREE.DirectionalLight(0xffaa66, 4.2);
  sun.position.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sun);

  scene.add(makeTerrain());
  const riverMesh = makeRiver(); scene.add(riverMesh); const riverMat = riverMesh.material;
  scene.add(makeFlora());
  scene.add(makeRoad());
  scene.add(makeVillages());
  scene.add(makeClouds());

  return {
    update(camera) {
      sky.position.copy(camera.position);
      // 河面漣漪慢慢流動
      const nm = riverMat.normalMap; if (nm) nm.offset.set(0, (performance.now() * 0.00004) % 1);
    },
  };
}
