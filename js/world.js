// 天空、海、島嶼地形、雲。地形高度函式也供碰撞使用。
import * as THREE from './three.min.js?v=5';

const HORIZON = new THREE.Color(0xb9d3e6);
const ZENITH = new THREE.Color(0x2f6fae);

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
function fbm(x, z) {
  let f = 0; let amp = 0.5; let fr = 1;
  for (let i = 0; i < 4; i++) { f += amp * noise(x * fr, z * fr); amp *= 0.5; fr *= 2.03; }
  return f;
}

// 島嶼:南北狹長的橢圓,中央有山脈脊線(類似台灣的意象)。
const ISLAND = { cx: -3600, cz: 1500, rx: 2300, rz: 6200 };
export function terrainHeight(x, z) {
  const dx = (x - ISLAND.cx) / ISLAND.rx;
  const dz = (z - ISLAND.cz) / ISLAND.rz;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > 1.15) return -60;
  const mask = Math.max(0, 1 - d * d);
  const ridge = Math.exp(-Math.pow((dx + 0.15) * 2.2, 2));
  const n = fbm(x / 900, z / 900);
  return mask * (ridge * 1500 * (0.55 + n) + n * 260) - 60 * (1 - mask);
}

function makeSky() {
  const geo = new THREE.SphereGeometry(14000, 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: ZENITH }, bottom: { value: HORIZON } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0); }',
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -1;
  return sky;
}

function makeSea() {
  const geo = new THREE.PlaneGeometry(60000, 60000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshPhongMaterial({ color: 0x1d4a6e, specular: 0x557799, shininess: 60 });
  const sea = new THREE.Mesh(geo, mat);
  sea.position.y = 0;
  return sea;
}

function makeTerrain() {
  const w = ISLAND.rx * 2.5; const h = ISLAND.rz * 2.5;
  const geo = new THREE.PlaneGeometry(w, h, 80, 170);
  geo.rotateX(-Math.PI / 2);
  geo.translate(ISLAND.cx, 0, ISLAND.cz);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const sand = new THREE.Color(0xc8b98a); const grass = new THREE.Color(0x4f7d3a);
  const forest = new THREE.Color(0x2f5a2c); const rock = new THREE.Color(0x7b766c); const snow = new THREE.Color(0xe8eef2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    if (y < 25) c.copy(sand);
    else if (y < 350) c.copy(grass).lerp(forest, y / 350);
    else if (y < 1100) c.copy(forest).lerp(rock, (y - 350) / 750);
    else c.copy(rock).lerp(snow, Math.min(1, (y - 1100) / 400));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  return new THREE.Mesh(geo, mat);
}

function makeClouds() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xc4d2e0, emissiveIntensity: 0.7, flatShading: true });
  const COUNT = 260;
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
  let i = 0;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  while (i < COUNT) {
    const cx = (rnd() - 0.5) * 16000; const cz = (rnd() - 0.5) * 16000; const cy = 1700 + rnd() * 900;
    const puffs = 4 + Math.floor(rnd() * 5);
    for (let k = 0; k < puffs && i < COUNT; k++, i++) {
      p.set(cx + (rnd() - 0.5) * 260, cy + (rnd() - 0.5) * 50, cz + (rnd() - 0.5) * 180);
      const r = 60 + rnd() * 90;
      s.set(r * 1.4, r * 0.7, r);
      q.setFromEuler(new THREE.Euler(0, rnd() * 3, 0));
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    }
  }
  return mesh;
}

export function createWorld(scene) {
  scene.fog = new THREE.Fog(HORIZON.getHex(), 1800, 9000);
  scene.background = HORIZON.clone();

  const sky = makeSky();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x2a3a2a, 1.4);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-0.4, 1, 0.3).multiplyScalar(1000);
  scene.add(sun);

  scene.add(makeSea());
  scene.add(makeTerrain());
  scene.add(makeClouds());

  return {
    update(camera) { sky.position.copy(camera.position); },
  };
}
