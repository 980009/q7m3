// 程式拼出的戰機。機頭朝 +z,上方 +y,左翼在 +x(從機尾往前看時,畫面右側是 -x)。
// 尺寸以公尺為單位建模(依各機型公開的長度、翼展、後掠角),最後乘上 U 換成遊戲單位。
// 機身用「斷面放樣」:沿機身每個站位給寬度、上緣、下緣與方圓程度,做出扁平機腹與翼身融合;
// 機翼與尾翼用 NACA 對稱翼型放樣,翼根厚、翼尖薄。各機的進氣口、座艙罩、尾翼配置照實機特徵。
import * as THREE from './three.min.js?v=12';

const U = 1.07;            // 公尺 → 遊戲單位(F-16 全長 15 公尺 ≈ 16 單位,與舊模型同大小)
const DS = THREE.DoubleSide;

// ---- 材質 ----
const GLASS_GOLD = new THREE.MeshStandardMaterial({ color: 0xb08a48, metalness: 1.0, roughness: 0.05, transparent: true, opacity: 0.72, envMapIntensity: 1.8, side: DS, depthWrite: false });
const GLASS_SMOKE = new THREE.MeshStandardMaterial({ color: 0x5d6d80, metalness: 0.9, roughness: 0.05, transparent: true, opacity: 0.6, envMapIntensity: 1.8, side: DS, depthWrite: false });
const COCKPIT = new THREE.MeshStandardMaterial({ color: 0x1d2126, metalness: 0.2, roughness: 0.8 });
const HELMET = new THREE.MeshStandardMaterial({ color: 0xd8d6cc, metalness: 0.1, roughness: 0.5 });
const METAL = new THREE.MeshStandardMaterial({ color: 0x75777b, metalness: 0.9, roughness: 0.3, side: DS });
const BURNT = new THREE.MeshStandardMaterial({ color: 0x4a3c30, metalness: 0.8, roughness: 0.45, side: DS });
const DARK = new THREE.MeshBasicMaterial({ color: 0x07090b, side: DS });
const RUBBER = new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.2, roughness: 0.7, side: DS });
const STORE = new THREE.MeshStandardMaterial({ color: 0xdcdfe2, metalness: 0.3, roughness: 0.4, side: DS });
const FLAME = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
const FLAME_CORE = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const NAV_RED = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
const NAV_GREEN = new THREE.MeshBasicMaterial({ color: 0x4dff88 });

// ---- 貼圖 ----
// 蒙皮:淺色底 + 板塊線與鉚釘。camo 不為空時先畫碎片迷彩(Su-35 的灰藍碎片迷彩)。
function skinCanvas(camo) {
  const S = camo ? 512 : 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = camo ? camo[0] : '#f2f2f2'; g.fillRect(0, 0, S, S);
  if (camo) {
    for (let i = 0; i < 46; i++) {           // 有稜角的碎片色塊
      g.fillStyle = camo[1 + (i % (camo.length - 1))];
      const cx = rnd() * S, cy = rnd() * S, r = 30 + rnd() * 70;
      g.beginPath();
      const k = 4 + (rnd() * 3 | 0);
      for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2 + rnd() * 0.8; const rr = r * (0.5 + rnd() * 0.7); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 1.6); }
      g.closePath(); g.fill();
    }
  }
  for (let i = 0; i < (camo ? S * 2 : S * 5); i++) {         // 細微斑駁
    const v = 200 + rnd() * 55 | 0;
    g.fillStyle = `rgba(${v},${v},${v},${camo ? 0.08 : 0.18})`;
    g.fillRect(rnd() * S, rnd() * S, 3 + rnd() * 6, 2 + rnd() * 4);
  }
  g.strokeStyle = 'rgba(30,34,40,0.42)'; g.lineWidth = S / 220;
  const rows = [0, 0.15, 0.36, 0.55, 0.71, 0.88].map((v) => v * S);
  for (const y of rows) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(S, y + 0.5); g.stroke(); }
  for (let r = 0; r < rows.length; r++) {
    const y0 = rows[r]; const y1 = rows[r + 1] ?? S;
    for (let x = ((r * 53) % 70) * S / 256; x < S; x += (60 + (r * 17) % 40) * S / 256) { g.beginPath(); g.moveTo(x + 0.5, y0); g.lineTo(x + 0.5, y1); g.stroke(); }
  }
  g.fillStyle = 'rgba(30,34,40,0.3)';
  for (const y of rows) for (let x = 4; x < S; x += 8) g.fillRect(x, y + 3, 1.2, 1.2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 中華民國空軍機徽:藍底白日。
let roundelTex = null;
function roundelMaterial() {
  if (!roundelTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.translate(64, 64);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 62, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b3d8f'; g.beginPath(); g.arc(0, 0, 56, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 50 : 30;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath(); g.fill();
    g.fillStyle = '#1b3d8f'; g.beginPath(); g.arc(0, 0, 27, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 23, 0, Math.PI * 2); g.fill();
    roundelTex = new THREE.CanvasTexture(c);
    roundelTex.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, side: DS, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

// 尾翼機號(示意編號)
function numberMaterial(text, color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color; g.font = 'bold 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, side: DS, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

// ---- 幾何工具 ----
const sgnpow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
// 站位之間用 Catmull-Rom 平滑內插,每段切 sub 份。
function resample(rows, sub) {
  const out = []; const n = rows.length;
  for (let i = 0; i < n - 1; i++) {
    const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(n - 1, i + 2)];
    for (let k = 0; k < sub; k++) out.push(b.map((_, j) => cr(a[j], b[j], c[j], d[j], k / sub)));
  }
  out.push(rows[n - 1].slice());
  return out;
}

// 斷面放樣。站位由機頭往機尾排:[z, 半寬, 上緣 y, 下緣 y, 上半方圓指數, 下半方圓指數, 最寬處 y, 中心 x]
// 指數 2 = 橢圓,越大越方(扁平機腹、翼身融合的稜線)。
function loft(stations, { M = 24, sub = 4, uv = 'wrap', uvs = 7, uu = uvs, shear = 0 } = {}) {
  const rows = stations.map(([z, hw, top, bot, n = 2, nb = n, w = (top + bot) / 2, x0 = 0]) => [z, hw, top, bot, n, nb, w, x0]);
  const S = resample(rows, sub);
  const pos = [], uv2 = [], idx = [];
  const z0 = S[0][0];
  for (const [z, hw, top, bot, n, nb, w, x0] of S) {
    const h = Math.max(hw, 0.001);
    for (let i = 0; i <= M; i++) {
      const th = -Math.PI / 2 + (2 * Math.PI * i) / M;
      const c = Math.cos(th), s = Math.sin(th);
      const x = x0 + h * sgnpow(c, 2 / Math.max(n, 1));
      const y = s >= 0 ? w + Math.max(top - w, 0.001) * sgnpow(s, 2 / Math.max(n, 1)) : w + Math.max(w - bot, 0.001) * sgnpow(s, 2 / Math.max(nb, 1));
      // shear:進氣口斜切,上唇比下唇前伸(只作用在最前面的斷面)
      const zz = shear && z === z0 ? z + (y - w) * shear : z;
      pos.push(x, y, zz);
      if (uv === 'wrap') uv2.push((i / M) * uu, z / uvs); else uv2.push(x / uvs + 0.5, z / uvs + 0.5);
    }
  }
  const R = M + 1;
  for (let r = 0; r < S.length - 1; r++) for (let i = 0; i < M; i++) {
    const a = r * R + i, b = a + 1, c = a + R, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// NACA 四位數對稱翼型的半厚度分佈(後緣閉合版本)
const naca = (s, t) => 5 * t * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1036 * s ** 4);

// 翼面放樣:sections = [{ x 展向位置, le 前緣 z, te 後緣 z, y 高度, t 厚度比 }],由翼根往翼尖排。
function wing(sections, { N = 8, uvs = 7, uv = 'plan' } = {}) {
  const pos = [], uv2 = [], idx = [];
  const ring = [];
  for (let k = N; k >= 0; k--) ring.push([(1 - Math.cos((Math.PI * k) / N)) / 2, 1]);
  for (let k = 1; k <= N; k++) ring.push([(1 - Math.cos((Math.PI * k) / N)) / 2, -1]);
  const R = ring.length;
  for (const { x, le, te, y = 0, t = 0.05 } of sections) {
    const ch = le - te;
    for (const [s, side] of ring) {
      const z = le - s * ch;
      pos.push(x, y + side * naca(s, t) * ch, z);
      uv2.push(uv === 'plan' ? x / uvs + 0.5 : z / uvs, z / uvs + 0.5);
    }
  }
  for (let r = 0; r < sections.length - 1; r++) for (let i = 0; i < R - 1; i++) {
    const a = r * R + i, b = a + 1, c = a + R, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  // 翼根與翼尖封口
  for (const r of [0, sections.length - 1]) {
    for (let i = 0; i < N; i++) {
      const up = r * R + i, lo = r * R + (R - 1 - i);
      idx.push(up, lo, up + 1, up + 1, lo, lo - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 垂直翼:sections 的 x 是離翼根的高度;做好後轉成直立(展向變成 +y,厚度方向變成 x)。
function fin(sections, opts) {
  const g = wing(sections, { ...opts, uv: 'side' });
  g.rotateZ(Math.PI / 2);
  return g;
}

// 翼面某一點的上表面高度(貼機徽、機號用)
function surfaceAt(sections, x, frac) {
  let i = 0; while (i < sections.length - 2 && sections[i + 1].x < x) i++;
  const a = sections[i], b = sections[i + 1];
  const k = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
  const L = (p, q) => p + (q - p) * k;
  const le = L(a.le, b.le), te = L(a.te, b.te), y = L(a.y ?? 0, b.y ?? 0), t = L(a.t ?? 0.05, b.t ?? 0.05);
  const ch = le - te;
  return { y: y + naca(frac, t) * ch, z: le - frac * ch, half: naca(frac, t) * ch };
}

// 依法線上下塗兩種顏色:上方深、機腹淺(真實空軍的反陰影塗裝)。
const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function paint(geo, top, belly = top) {
  const n = geo.attributes.normal; const cnt = n.count;
  const col = new Float32Array(cnt * 3);
  tmpA.setHex(top); tmpB.setHex(belly);
  for (let i = 0; i < cnt; i++) {
    const k = THREE.MathUtils.smoothstep(n.getY(i), -0.45, 0.25);
    col[i * 3] = tmpB.r + (tmpA.r - tmpB.r) * k;
    col[i * 3 + 1] = tmpB.g + (tmpA.g - tmpB.g) * k;
    col[i * 3 + 2] = tmpB.b + (tmpA.b - tmpB.b) * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function put(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
}
// 左右對稱的一對零件(右側用 scale.x = -1 鏡像)
function pair(parent, geo, mat, x = 0, y = 0, z = 0, rz = 0) {
  const a = put(parent, geo, mat, x, y, z); a.rotation.z = rz;
  const b = put(parent, geo, mat, -x, y, z); b.scale.x = -1; b.rotation.z = -rz;
  return [a, b];
}

// ---- 共用零件 ----
// 座艙:罩內深色座艙、彈射椅與飛行員頭盔,外面一層玻璃;frames 是座艙框的位置。
function cockpit(parent, st, glass, frames = []) {
  put(parent, loft(st, { M: 18, sub: 3 }), glass);
  const inner = st.map(([z, hw, top, bot, n]) => [z, hw * 0.9, bot + (top - bot) * 0.5, bot - 0.02, n]);
  put(parent, loft(inner, { M: 12, sub: 2 }), COCKPIT);
  let hi = st[0]; for (const s of st) if (s[2] > hi[2]) hi = s;
  const hz = hi[0] - 0.3;
  put(parent, new THREE.SphereGeometry(0.15, 10, 8), HELMET, 0, hi[2] - 0.34, hz);
  put(parent, new THREE.BoxGeometry(0.42, 0.6, 0.16), COCKPIT, 0, hi[2] - 0.45, hz - 0.3);
  for (const z of frames) {
    let s = st[0]; for (const q of st) if (Math.abs(q[0] - z) < Math.abs(s[0] - z)) s = q;
    const f = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 5, 16, Math.PI), METAL);
    f.scale.set(s[1] * 1.02, (s[2] - s[3]) * 1.02, 1); f.position.set(0, s[3], z); parent.add(f);
  }
}

// 尾噴管:外管 + 鋸齒狀噴嘴瓣 + 內管與渦輪面;加力火焰放進 flames。
function nozzle(parent, x, y, z, r, len, flames, { petals = 16, tv = false } = {}) {
  const prof = [[r * 1.04, 0], [r * 1.0, -len * 0.45], [r * 0.92, -len]].map(([a, b]) => new THREE.Vector2(a, b));
  const outer = new THREE.LatheGeometry(prof, 24); outer.rotateX(-Math.PI / 2);
  put(parent, outer, tv ? BURNT : METAL, x, y, z);
  const pet = new THREE.CylinderGeometry(r * 0.86, r * 0.92, len * 0.5, petals * 2, 1, true);
  const p = pet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.04 * Math.sign(Math.sin(a * petals));
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  pet.computeVertexNormals(); pet.rotateX(Math.PI / 2);
  put(parent, pet, BURNT, x, y, z - len * 1.2);
  const inner = new THREE.CylinderGeometry(r * 0.8, r * 0.8, len * 1.2, 16, 1, true); inner.rotateX(Math.PI / 2);
  put(parent, inner, RUBBER, x, y, z - len * 0.5);
  const face = new THREE.CircleGeometry(r * 0.8, 16); face.rotateY(Math.PI);
  put(parent, face, DARK, x, y, z + 0.05);
  const f = new THREE.Group();
  const o = new THREE.Mesh(new THREE.ConeGeometry(r * 0.78, 4, 14, 1, true), FLAME);
  o.rotation.x = -Math.PI / 2; o.position.z = -2;
  const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, 2.2, 10, 1, true), FLAME_CORE);
  c.rotation.x = -Math.PI / 2; c.position.z = -1.1;
  f.add(o, c); f.position.set(x, y, z - len * 1.4);
  parent.add(f); flames.push(f);
}

// 進氣口開口:深色凹口(內壁往後縮,底部全黑)。
function mouth(parent, x, y, z, hw, hh, n = 2.2, tilt = 0) {
  const st = [[0, hw, hh, -hh, n], [-0.8, hw * 0.8, hh * 0.8, -hh * 0.8, n]];
  const g = new THREE.Group();
  put(g, loft(st, { M: 16, sub: 1 }), RUBBER);
  const back = new THREE.CircleGeometry(1, 16); back.scale(hw * 0.8, hh * 0.8, 1);
  put(g, back, DARK, 0, 0, -0.8);
  g.position.set(x, y, z); g.rotation.x = tilt; parent.add(g);
}

// 飛彈:彈體、彈頭、前翼、尾翼(X 形)。
const MISSILES = {
  aim9: { len: 2.9, r: 0.064, front: [1.05, 0.28, 0.16], tail: [-1.25, 0.32, 0.3], seeker: true },
  aim120: { len: 3.65, r: 0.089, front: [0.25, 0.26, 0.32], tail: [-1.6, 0.31, 0.22] },
  mica: { len: 3.1, r: 0.08, front: [0.2, 0.14, 1.0], tail: [-1.35, 0.28, 0.25] },
  r77: { len: 3.6, r: 0.1, front: [0.3, 0.2, 0.3], tail: [-1.7, 0.33, 0.1] },
  r73: { len: 2.9, r: 0.085, front: [1.05, 0.26, 0.2], tail: [-1.25, 0.3, 0.28], seeker: true },
};
function missile(kind) {
  const d = MISSILES[kind]; const g = new THREE.Group();
  const body = new THREE.CylinderGeometry(d.r, d.r, d.len * 0.85, 10); body.rotateX(Math.PI / 2); body.translate(0, 0, -d.len * 0.075);
  g.add(new THREE.Mesh(body, STORE));
  const nose = new THREE.LatheGeometry([[0, d.len * 0.5], [d.r * 0.6, d.len * 0.46], [d.r, d.len * 0.35]].map(([a, b]) => new THREE.Vector2(a, b)), 10);
  nose.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(nose, d.seeker ? RUBBER : STORE));
  for (const [z, span, chord] of [d.front, d.tail]) {
    for (const rot of [0, Math.PI / 2]) {
      const f = new THREE.BoxGeometry(span * 2, 0.012, chord);
      f.rotateZ(rot + Math.PI / 4); f.translate(0, 0, z);
      g.add(new THREE.Mesh(f, STORE));
    }
  }
  return g;
}
// 掛架(或翼尖發射軌)+ 飛彈
// 目前正在建的機型的蒙皮材質與機腹色(掛架、發射軌漆成機身顏色)
const CUR = { skin: null, belly: 0x999999 };
function hang(parent, kind, x, y, z, { rail = false, pylonH = 0.3 } = {}) {
  const d = MISSILES[kind];
  const py = new THREE.BoxGeometry(rail ? 0.1 : 0.08, pylonH, rail ? d.len * 0.8 : 1.3);
  put(parent, paint(py.toNonIndexed(), CUR.belly), CUR.skin, x, y - pylonH / 2, z);
  const m = missile(kind); m.position.set(x, y - pylonH - d.r, z + 0.2); parent.add(m);
}

// 刀形天線
function blade(parent, x, y, z, h, down = false) {
  const g = new THREE.BoxGeometry(0.03, h, 0.32); g.translate(0, down ? -h / 2 : h / 2, 0);
  const m = put(parent, g, METAL, x, y, z); m.rotation.x = down ? 0.35 : -0.35;
}
// 細管(空速管、加油管):從 z 往前伸 len
function rod(parent, x, y, z, len, r = 0.03, mat = METAL) {
  const g = new THREE.CylinderGeometry(r * 0.4, r, len, 6); g.rotateX(Math.PI / 2);
  return put(parent, g, mat, x, y, z + len / 2);
}

// ---- 各機型 ----
// 每個建構函式在 body 裡用公尺建模,回傳 { tipX 翼尖 x, flames, wing 主翼斷面, finSec 單垂尾斷面 }。

// F-16V Block 70(中華民國空軍 F-16 升級型):機腹下顎進氣口、無框水滴座艙罩、
// 延伸到座艙旁的前緣邊條、40° 後掠的切尖三角翼、下反的全動水平尾翼、單垂尾 + 減速傘艙、兩片腹鰭、翼尖飛彈軌。
function buildF16(b, skin, P) {
  const flames = [];
  const fus = [
    [7.55, 0.02, 0.06, -0.02, 2], [7.1, 0.2, 0.22, -0.16, 2], [6.2, 0.42, 0.44, -0.38, 2],
    [5.3, 0.55, 0.6, -0.52, 2.2], [4.4, 0.62, 0.72, -0.6, 2.5], [3.3, 0.66, 0.74, -0.62, 2.8],
    [2.0, 0.74, 0.78, -0.66, 3, 3, -0.05], [0.8, 0.96, 0.94, -0.72, 3.4, 3, -0.08], [-1.0, 1.05, 0.96, -0.8, 3.6, 3, -0.1],
    [-3.0, 1.0, 0.88, -0.8, 3.4, 3, -0.1], [-4.8, 0.82, 0.72, -0.72, 2.8, 2.6], [-6.2, 0.66, 0.6, -0.6, 2.3], [-7.0, 0.6, 0.55, -0.55, 2.1],
  ];
  put(b, loft(fus.slice(0, 4)), radomeMat(P.radome));
  put(b, paint(loft(fus.slice(3), { M: 28 }), P.top, P.belly), skin);
  // 下顎進氣道:前唇在座艙下方,截面是略扁的 D 形,下唇比上唇前伸,往後融入機腹
  const duct = [[2.55, 0.56, -0.36, -1.32, 2.6, 2.2], [1.6, 0.62, -0.3, -1.33, 2.8, 2.3], [0.2, 0.8, -0.25, -1.2, 3.2, 2.6], [-1.6, 0.92, -0.25, -1.02, 3.4, 2.8], [-3.4, 0.9, -0.25, -0.86, 3.4, 3], [-5.0, 0.7, -0.25, -0.74, 3]];
  put(b, paint(loft(duct, { M: 22, sub: 3, shear: -0.25 }), P.belly), skin);
  mouth(b, 0, -0.87, 2.6, 0.48, 0.4, 2.6);
  // 機翼:弧形邊條 → 40° 後掠主翼
  const W = [
    { x: 0.55, le: 4.6, te: -2.74, y: -0.04, t: 0.03 }, { x: 0.8, le: 3.4, te: -2.74, y: -0.04, t: 0.035 },
    { x: 1.1, le: 2.0, te: -2.74, y: -0.04, t: 0.042 }, { x: 1.45, le: 1.1, te: -2.74, y: -0.04, t: 0.045 },
    { x: 4.72, le: -1.62, te: -2.74, y: -0.02, t: 0.035 },
  ];
  pair(b, paint(wing(W), P.top, P.belly), skin);
  // 全動水平尾翼:約 10° 下反
  pair(b, paint(wing([{ x: 0.7, le: -4.75, te: -6.95, y: -0.08, t: 0.04 }, { x: 2.85, le: -6.45, te: -7.3, y: -0.44, t: 0.035 }]), P.top, P.belly), skin);
  // 垂直尾翼(含背鰭)
  const F = [{ x: 0.5, le: -1.4, te: -6.55, t: 0.03 }, { x: 0.85, le: -2.9, te: -6.55, t: 0.04 }, { x: 3.35, le: -5.35, te: -6.6, t: 0.035 }];
  put(b, paint(fin(F), P.top), skin);
  // 減速傘艙(尾翼根部後方的短筒,中華民國空軍的 F-16 有裝)
  put(b, paint(loft([[-5.4, 0.08, 0.9, 0.6], [-5.9, 0.24, 1.02, 0.58], [-7.35, 0.24, 1.02, 0.58, 3], [-7.5, 0.18, 0.96, 0.64, 3]], { M: 12, sub: 2 }), P.top), skin);
  // 腹鰭(向外傾斜)
  const vg = fin([{ x: 0, le: -4.3, te: -5.5, t: 0.04 }, { x: 0.65, le: -5.0, te: -5.6, t: 0.04 }]); vg.rotateZ(Math.PI); paint(vg, P.belly);
  pair(b, vg, skin, 0.5, -0.62, 0, -0.3);
  cockpit(b, [[4.75, 0.05, 0.7, 0.68], [4.35, 0.36, 1.02, 0.66], [3.6, 0.5, 1.34, 0.64], [2.7, 0.52, 1.44, 0.64], [1.8, 0.48, 1.38, 0.66], [1.0, 0.32, 1.12, 0.72], [0.6, 0.08, 0.96, 0.8]], GLASS_GOLD, [0.85]);
  nozzle(b, 0, 0, -7.0, 0.56, 0.85, flames, { petals: 15 });
  rod(b, 0, 0.04, 7.45, 0.75, 0.035);
  blade(b, 0, 0.94, -0.6, 0.3); blade(b, 0, -1.2, 1.2, 0.25, true);
  // 掛載:翼尖 AIM-9,翼下兩枚 AIM-120
  for (const s of [1, -1]) {
    hang(b, 'aim9', s * 4.82, 0.08, -2.0, { rail: true, pylonH: 0.12 });
    hang(b, 'aim120', s * 3.55, -0.08, -1.3, { pylonH: 0.32 });
    hang(b, 'aim120', s * 2.45, -0.1, -0.7, { pylonH: 0.38 });
  }
  return { tipX: 4.9, flames, wing: W, finSec: F };
}

// 幻象 2000-5:無水平尾翼的 58° 三角翼、半圓形側進氣口與半錐形中央錐、進氣口上方小邊條、
// 有框座艙罩、風擋右前方的固定式空中加油管、長機鼻與空速管。
function buildM2000(b, skin, P) {
  const flames = [];
  const fus = [
    [7.15, 0.02, 0.05, -0.03, 2], [6.6, 0.2, 0.2, -0.2, 2], [5.6, 0.42, 0.42, -0.42, 2], [4.7, 0.55, 0.58, -0.52, 2.1],
    [3.6, 0.62, 0.72, -0.58, 2.3], [2.4, 0.66, 0.78, -0.62, 2.5], [1.0, 0.7, 0.82, -0.68, 2.7], [-0.8, 0.72, 0.84, -0.72, 2.8],
    [-2.8, 0.76, 0.8, -0.74, 2.7], [-4.8, 0.7, 0.68, -0.66, 2.4], [-6.3, 0.58, 0.55, -0.55, 2.1], [-6.9, 0.54, 0.52, -0.52, 2],
  ];
  put(b, loft(fus.slice(0, 4)), radomeMat(P.radome));
  put(b, paint(loft(fus.slice(3), { M: 26 }), P.top, P.belly), skin);
  // 半圓形進氣口:貼在機身兩側,口內有半錐形中央錐(俗稱「老鼠」)
  const it = [[1.9, 0.5, 0.42, -0.5], [1.2, 0.52, 0.44, -0.52], [-0.8, 0.5, 0.4, -0.5], [-2.8, 0.3, 0.3, -0.36]].map((s) => [...s, 2.2, 2.2, -0.05, 0.62]);
  pair(b, paint(loft(it, { M: 18, sub: 3 }), P.top, P.belly), skin);
  for (const s of [1, -1]) {
    mouth(b, s * 0.74, -0.05, 1.92, 0.38, 0.4, 2);
    const cone = new THREE.ConeGeometry(0.28, 0.9, 12, 1, false, 0, Math.PI); cone.rotateX(Math.PI / 2); cone.rotateZ(s > 0 ? Math.PI / 2 : -Math.PI / 2);
    put(b, cone, METAL, s * 0.66, -0.05, 2.0);
  }
  // 進氣口上方的小邊條
  pair(b, paint(wing([{ x: 0.95, le: 1.0, te: -0.4, y: 0.34, t: 0.03 }, { x: 1.35, le: -0.2, te: -0.45, y: 0.34, t: 0.03 }]), P.top, P.belly), skin);
  // 58° 三角翼,翼尖切平
  const W = [{ x: 0.7, le: 2.5, te: -5.55, y: -0.3, t: 0.04 }, { x: 1.2, le: 1.7, te: -5.5, y: -0.3, t: 0.04 }, { x: 4.55, le: -3.7, te: -4.4, y: -0.22, t: 0.032 }];
  pair(b, paint(wing(W), P.top, P.belly), skin);
  const F = [{ x: 0.5, le: -1.9, te: -6.6, t: 0.03 }, { x: 0.9, le: -2.8, te: -6.6, t: 0.04 }, { x: 3.55, le: -5.75, te: -6.75, t: 0.034 }];
  put(b, paint(fin(F), P.top), skin);
  cockpit(b, [[4.55, 0.05, 0.62, 0.6], [4.15, 0.38, 0.98, 0.58], [3.5, 0.52, 1.24, 0.58], [2.6, 0.52, 1.3, 0.6], [1.7, 0.42, 1.18, 0.66], [1.0, 0.16, 0.95, 0.76]], GLASS_SMOKE, [4.15, 1.8]);
  // 空中加油管:風擋右前方(右側為 -x),往前上方伸出
  rod(b, -0.42, 0.72, 4.0, 1.9, 0.05).rotation.x = -0.08;
  nozzle(b, 0, 0, -6.9, 0.5, 1.0, flames, { petals: 14 });
  rod(b, 0, 0.03, 7.05, 1.1, 0.03);
  blade(b, 0, 0.84, -1.4, 0.28); blade(b, 0, -0.74, 0.8, 0.25, true);
  // 掛載:機腹兩枚、翼下各一枚 MICA
  for (const s of [1, -1]) {
    hang(b, 'mica', s * 0.55, -0.68, -2.4, { pylonH: 0.2 });
    hang(b, 'mica', s * 3.1, -0.3, -2.9, { pylonH: 0.32 });
  }
  return { tipX: 4.55, flames, wing: W, finSec: F };
}

// F-CK-1 經國號:雙發動機、兩噴嘴靠得很近、前緣邊條下方的橢圓側進氣口、
// 單垂尾、水平尾翼、兩片腹鰭、翼尖天劍一型發射軌、單片式座艙罩。
function buildIDF(b, skin, P) {
  const flames = [];
  const fus = [
    [7.1, 0.02, 0.05, -0.02, 2], [6.6, 0.2, 0.2, -0.18, 2], [5.6, 0.42, 0.42, -0.4, 2], [4.7, 0.55, 0.58, -0.52, 2.2],
    [3.6, 0.64, 0.74, -0.58, 2.6], [2.2, 0.76, 0.8, -0.62, 3, 3, -0.05], [0.6, 1.08, 0.9, -0.7, 3.6, 3.4, -0.1], [-1.4, 1.2, 0.92, -0.76, 4, 3.6, -0.1],
    [-3.6, 1.18, 0.84, -0.74, 4, 3.4, -0.1], [-5.4, 1.08, 0.7, -0.66, 3.6, 3], [-6.6, 1.0, 0.56, -0.56, 3.2],
  ];
  put(b, loft(fus.slice(0, 4)), radomeMat(P.radome));
  put(b, paint(loft(fus.slice(3), { M: 28 }), P.top, P.belly), skin);
  // 側進氣口:在邊條正下方,橢圓口,上唇略前
  const it = [[2.15, 0.36, 0.0, -0.86], [1.3, 0.4, 0.0, -0.9], [-0.6, 0.44, -0.04, -0.86], [-2.6, 0.32, -0.1, -0.7]].map((s) => [...s, 2.4, 2.4, -0.43, 0.95]);
  pair(b, paint(loft(it, { M: 18, sub: 3, shear: 0.35 }), P.top, P.belly), skin);
  for (const s of [1, -1]) mouth(b, s * 0.95, -0.43, 2.12, 0.32, 0.4, 2.3);
  const W = [
    { x: 0.6, le: 4.0, te: -3.3, y: 0.05, t: 0.03 }, { x: 0.95, le: 2.7, te: -3.3, y: 0.05, t: 0.035 },
    { x: 1.3, le: 1.5, te: -3.3, y: 0.05, t: 0.04 }, { x: 1.6, le: 0.9, te: -3.3, y: 0.05, t: 0.045 },
    { x: 4.55, le: -1.25, te: -2.55, y: 0.05, t: 0.035 },
  ];
  pair(b, paint(wing(W), P.top, P.belly), skin);
  pair(b, paint(wing([{ x: 0.95, le: -4.35, te: -6.6, y: 0, t: 0.04 }, { x: 3.0, le: -5.85, te: -6.85, y: 0, t: 0.035 }]), P.top, P.belly), skin);
  const F = [{ x: 0.5, le: -1.6, te: -6.25, t: 0.03 }, { x: 0.9, le: -2.9, te: -6.25, t: 0.04 }, { x: 3.0, le: -5.05, te: -6.3, t: 0.035 }];
  put(b, paint(fin(F), P.top), skin);
  const vg = fin([{ x: 0, le: -4.4, te: -5.5, t: 0.04 }, { x: 0.55, le: -5.0, te: -5.55, t: 0.04 }]); vg.rotateZ(Math.PI); paint(vg, P.belly);
  pair(b, vg, skin, 0.75, -0.62, 0, -0.25);
  cockpit(b, [[4.75, 0.05, 0.72, 0.7], [4.3, 0.38, 1.04, 0.68], [3.6, 0.52, 1.32, 0.66], [2.7, 0.54, 1.4, 0.66], [1.8, 0.48, 1.32, 0.7], [1.0, 0.24, 1.08, 0.78]], GLASS_SMOKE, [4.3]);
  for (const s of [1, -1]) nozzle(b, s * 0.52, -0.02, -6.55, 0.42, 0.7, flames, { petals: 12 });
  // 兩噴嘴之間的尾錐
  put(b, paint(loft([[-6.4, 0.2, 0.5, -0.3], [-7.2, 0.12, 0.42, -0.1], [-7.5, 0.02, 0.3, 0.1]], { M: 10, sub: 2 }), P.top, P.belly), skin);
  rod(b, 0, 0.03, 7.0, 0.8, 0.035);
  blade(b, 0, 0.92, -0.9, 0.28); blade(b, 0, -0.76, 0.3, 0.25, true);
  for (const s of [1, -1]) {
    hang(b, 'aim9', s * 4.65, 0.12, -1.6, { rail: true, pylonH: 0.12 });
    hang(b, 'aim120', s * 2.9, 0.0, -0.9, { pylonH: 0.35 });
  }
  hang(b, 'aim120', 0, -0.72, -1.2, { pylonH: 0.15 });
  return { tipX: 4.75, flames, wing: W, finSec: F };
}

// Su-35S:兩具分得很開的發動機艙、中間是扁平的升力機身、大型前緣邊條下方的方形斜切進氣口、
// 兩噴嘴之間的尾錐、裝在外側尾樑上的雙垂尾與水平尾翼、座艙前右側的紅外線搜索球、翼尖電戰莢艙、
// 推力向量噴嘴、灰藍碎片迷彩與淺色雷達罩。
function buildSu35(b, skin, P) {
  const flames = [];
  const fus = [
    [10.6, 0.02, 0.06, -0.04, 2], [9.9, 0.3, 0.3, -0.28, 2], [8.6, 0.6, 0.56, -0.56, 2], [7.5, 0.72, 0.72, -0.66, 2.1],
    [6.0, 0.8, 0.9, -0.7, 2.3], [4.6, 0.86, 0.98, -0.72, 2.5], [3.0, 1.0, 1.0, -0.6, 3, 3, 0.05], [1.0, 1.25, 0.96, -0.42, 4, 4, 0.1],
    [-2.0, 1.3, 0.9, -0.38, 4.5, 4, 0.1], [-5.0, 1.1, 0.7, -0.34, 4, 3.6, 0.05], [-7.5, 0.5, 0.45, -0.2, 2.6], [-9.6, 0.34, 0.32, -0.08, 2.2], [-10.6, 0.04, 0.16, 0.02, 2],
  ];
  const pl = { uvs: 12, uu: 2 };
  put(b, loft(fus.slice(0, 4), { M: 26 }), radomeMat(P.radome));
  put(b, paint(loft(fus.slice(3), { M: 30, ...pl }), P.top, P.belly), skin);
  // 發動機艙(左右各一,在機身下方外側),前端是方形斜切進氣口
  const nac = [[3.4, 0.6, -0.05, -1.3, 6, 6], [2.0, 0.62, -0.05, -1.32, 6, 5], [0, 0.7, 0.0, -1.3, 4, 3.4], [-3.0, 0.72, 0.0, -1.24, 3, 2.6], [-6.0, 0.68, 0.02, -1.12, 2.4, 2.2], [-7.9, 0.62, 0.04, -1.04, 2.1, 2.1]].map((s) => [...s, -0.6, 1.45]);
  pair(b, paint(loft(nac, { M: 22, sub: 3, shear: -0.55, ...pl }), P.top, P.belly), skin);
  for (const s of [1, -1]) mouth(b, s * 1.45, -0.62, 3.38, 0.54, 0.58, 6, -0.5);
  // 大型邊條 + 42° 後掠主翼
  const W = [
    { x: 0.8, le: 6.2, te: -5.0, y: 0.25, t: 0.025 }, { x: 1.3, le: 4.0, te: -5.0, y: 0.25, t: 0.03 },
    { x: 1.9, le: 2.3, te: -5.0, y: 0.22, t: 0.035 }, { x: 2.6, le: 0.9, te: -5.0, y: 0.2, t: 0.04 },
    { x: 7.35, le: -3.6, te: -5.25, y: 0.1, t: 0.035 },
  ];
  pair(b, paint(wing(W, { uvs: 12 }), P.top, P.belly), skin);
  // 尾樑(發動機艙外側往後伸,承載垂尾與平尾)
  const boom = [[-3.2, 0.02, 0.12, 0.0, 2], [-4.2, 0.32, 0.36, -0.25, 2.4], [-7.2, 0.32, 0.36, -0.3, 2.4], [-8.9, 0.2, 0.2, -0.16, 2]].map((s) => [...s, s[4], 0.05, 2.35]);
  pair(b, paint(loft(boom, { M: 14, sub: 3, ...pl }), P.top, P.belly), skin);
  pair(b, paint(wing([{ x: 2.3, le: -5.9, te: -8.6, y: 0.05, t: 0.04 }, { x: 4.95, le: -8.1, te: -9.15, y: 0.05, t: 0.035 }], { uvs: 12 }), P.top, P.belly), skin);
  const F = [{ x: 0.3, le: -4.0, te: -7.8, t: 0.035 }, { x: 0.8, le: -4.7, te: -7.8, t: 0.04 }, { x: 3.7, le: -7.3, te: -8.45, t: 0.035 }];
  pair(b, paint(fin(F, { uvs: 12 }), P.top), skin, 2.35, 0.2, 0, -0.03);
  // 腹鰭(發動機艙下方外側)
  const vg = fin([{ x: 0, le: -4.2, te: -5.9, t: 0.04 }, { x: 0.85, le: -5.2, te: -6.0, t: 0.04 }]); vg.rotateZ(Math.PI); paint(vg, P.belly);
  pair(b, vg, skin, 2.0, -0.95, 0, -0.12);
  // 翼尖電戰莢艙
  pair(b, paint(loft([[-1.2, 0.02, 0.02, -0.02], [-1.8, 0.17, 0.17, -0.17], [-5.6, 0.17, 0.17, -0.17], [-6.6, 0.03, 0.03, -0.03]], { M: 12, sub: 2, ...pl }), P.top), skin, 7.5, 0.1, 0);
  cockpit(b, [[7.35, 0.05, 0.78, 0.76], [6.9, 0.44, 1.14, 0.74], [6.0, 0.6, 1.48, 0.72], [4.9, 0.62, 1.58, 0.74], [3.8, 0.56, 1.5, 0.8], [2.8, 0.3, 1.24, 0.9]], GLASS_SMOKE, [6.9, 4.4]);
  // 機背隆起(座艙後方往後延伸)
  put(b, paint(loft([[3.4, 0.05, 1.0, 0.8], [2.6, 0.5, 1.28, 0.8, 2.4], [0, 0.66, 1.22, 0.8, 2.6], [-3.0, 0.6, 1.08, 0.75, 2.6], [-5.6, 0.2, 0.75, 0.6]], { M: 16, sub: 3, ...pl }), P.top), skin);
  // 紅外線搜索追蹤球:風擋前方偏右(右側為 -x)
  put(b, new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), GLASS_SMOKE, -0.32, 0.74, 7.55);
  for (const s of [1, -1]) nozzle(b, s * 1.45, -0.55, -7.9, 0.6, 1.0, flames, { petals: 16, tv: true });
  rod(b, 0, 0.04, 10.55, 0.6, 0.04);
  rod(b, 0.5, -0.1, 9.0, 0.5, 0.025); rod(b, -0.5, -0.1, 9.0, 0.5, 0.025);
  // 掛載:R-77 與 R-73
  for (const s of [1, -1]) {
    hang(b, 'r77', s * 1.45, -1.3, -1.6, { pylonH: 0.15 });
    hang(b, 'r77', s * 4.2, 0.1, -2.4, { pylonH: 0.4 });
    hang(b, 'r73', s * 5.8, 0.06, -3.2, { pylonH: 0.36 });
  }
  return { tipX: 7.6, flames, wing: W };
}

// 一般敵機(不特指某一型):單座雙發、雙垂尾向外傾、方形側進氣口、梯形翼。
// 比 Su-35 小且輪廓不同,玩家才分得出誰是 Boss。
function buildBandit(b, skin, P) {
  const flames = [];
  const fus = [
    [7.4, 0.02, 0.05, -0.02, 2], [6.8, 0.22, 0.22, -0.2, 2], [5.8, 0.44, 0.44, -0.42, 2], [4.8, 0.56, 0.6, -0.52, 2.2],
    [3.6, 0.64, 0.76, -0.56, 2.6], [2.2, 0.8, 0.82, -0.6, 3, 3, -0.04], [0.4, 1.1, 0.86, -0.64, 4, 3.6, -0.06],
    [-2.0, 1.2, 0.82, -0.7, 4.4, 3.6, -0.08], [-4.6, 1.15, 0.7, -0.66, 4, 3.2, -0.06], [-6.4, 1.05, 0.56, -0.56, 3.4],
  ];
  put(b, loft(fus.slice(0, 4)), radomeMat(P.radome));
  put(b, paint(loft(fus.slice(3), { M: 28 }), P.top, P.belly), skin);
  const it = [[2.5, 0.42, 0.1, -0.86, 5, 5], [1.4, 0.44, 0.1, -0.88, 5, 4], [-0.8, 0.46, 0.05, -0.82, 3.4, 3], [-2.8, 0.3, -0.05, -0.66, 2.6, 2.6]].map((s) => [...s, -0.38, 1.0]);
  pair(b, paint(loft(it, { M: 18, sub: 3, shear: -0.4 }), P.top, P.belly), skin);
  for (const s of [1, -1]) mouth(b, s * 1.0, -0.38, 2.45, 0.36, 0.44, 5, -0.4);
  const W = [
    { x: 0.6, le: 4.4, te: -3.6, y: 0.0, t: 0.03 }, { x: 1.1, le: 2.4, te: -3.6, y: 0.0, t: 0.035 },
    { x: 1.5, le: 1.2, te: -3.6, y: 0.0, t: 0.045 }, { x: 4.6, le: -1.8, te: -3.2, y: 0.0, t: 0.035 },
  ];
  pair(b, paint(wing(W), P.top, P.belly), skin);
  pair(b, paint(wing([{ x: 1.0, le: -4.6, te: -6.9, y: 0, t: 0.04 }, { x: 3.1, le: -6.2, te: -7.2, y: -0.05, t: 0.035 }]), P.top, P.belly), skin);
  const F = [{ x: 0.3, le: -2.8, te: -6.3, t: 0.035 }, { x: 0.7, le: -3.4, te: -6.3, t: 0.04 }, { x: 2.9, le: -5.4, te: -6.45, t: 0.035 }];
  pair(b, paint(fin(F), P.accent), skin, 1.0, 0.55, 0, -0.38);
  cockpit(b, [[4.95, 0.05, 0.72, 0.7], [4.5, 0.38, 1.04, 0.68], [3.8, 0.52, 1.3, 0.66], [2.9, 0.52, 1.36, 0.66], [2.0, 0.44, 1.26, 0.72], [1.3, 0.16, 1.02, 0.8]], GLASS_SMOKE, [4.5]);
  for (const s of [1, -1]) nozzle(b, s * 0.6, -0.02, -6.35, 0.46, 0.8, flames, { petals: 12 });
  rod(b, 0, 0.03, 7.3, 0.7, 0.035);
  for (const s of [1, -1]) hang(b, 'r73', s * 3.2, -0.05, -1.8, { pylonH: 0.34 });
  return { tipX: 4.6, flames, wing: W };
}

// 各機塗裝:上方 / 機腹 / 雷達罩;len 決定碰撞半徑(沿用舊版數值,難度不變)。
const TYPES = {
  f16v: { build: buildF16, len: 1, top: 0x7c858f, belly: 0x9da5ae, radome: 0x6b7279, number: '6601', roundel: true },
  m2000: { build: buildM2000, len: 1, top: 0x7a8ea6, belly: 0xa2b2c4, radome: 0x5d6c7c, number: '2001', roundel: true },
  idf: { build: buildIDF, len: 1, top: 0x808a95, belly: 0xa4adb7, radome: 0x5a6068, number: '1401', roundel: true },
  su35: { build: buildSu35, len: 1.3, top: 0xffffff, belly: 0xd6e2ee, radome: 0xb3b9bf, camo: ['#a6b4c2', '#5c6a7a', '#7d8c9c'], boss: true },
  bandit: { build: buildBandit, len: 1, top: 0x5a6068, belly: 0x80878f, radome: 0x3e4349, accent: 0x5a3a39 },
};

// 把機身上不會動的零件依材質合併成一個網格,繪製次數從一百多次降到十幾次。
// 鏡像零件(行列式為負)合併時要把三角形頂點順序反過來,否則正反面會顛倒。
function bakeStatic(body, keep) {
  body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
  const groups = new Map();
  const skip = new Set();
  for (const f of keep) f.traverse((o) => skip.add(o));
  body.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(m);
    if (m.determinant() < 0) {
      for (const name of ['position', 'normal', 'uv', 'color']) {
        const at = g.attributes[name]; if (!at) continue;
        const k = at.itemSize; const arr = at.array;
        for (let i = 0; i < at.count; i += 3) for (let c = 0; c < k; c++) { const t = arr[(i + 1) * k + c]; arr[(i + 1) * k + c] = arr[(i + 2) * k + c]; arr[(i + 2) * k + c] = t; }
      }
    }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push(g);
  });
  for (const c of [...body.children]) if (!keep.includes(c)) body.remove(c);
  for (const [mat, list] of groups) {
    const withColor = list.some((g) => g.attributes.color);
    if (withColor) for (const g of list) if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const out = new THREE.BufferGeometry();
    const attrs = [['position', 3], ['normal', 3], ['uv', 2]]; if (withColor) attrs.push(['color', 3]);
    for (const [name, size] of attrs) {
      const arr = new Float32Array(n * size); let o = 0;
      for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    out.computeBoundingSphere();
    body.add(new THREE.Mesh(out, mat));
  }
}

// 雷達罩:不透電波的複合材料,單色、較霧
const radomeCache = new Map();
function radomeMat(c) {
  if (!radomeCache.has(c)) radomeCache.set(c, new THREE.MeshStandardMaterial({ color: c, metalness: 0.1, roughness: 0.5, envMapIntensity: 0.8 }));
  return radomeCache.get(c);
}

// 每種機型一個蒙皮材質(所有塗裝零件共用,顏色存在頂點上)
const skinCache = new Map();
function skinMaterial(kind, T) {
  if (!skinCache.has(kind)) {
    skinCache.set(kind, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: skinCanvas(T.camo), metalness: 0.3, roughness: 0.58, envMapIntensity: 0.9, side: DS }));
  }
  return skinCache.get(kind);
}

export function makePlane(kind) {
  const T = TYPES[kind];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  CUR.skin = skinMaterial(kind, T); CUR.belly = T.belly;
  const info = T.build(body, CUR.skin, T);

  // 機徽:左翼上方與右翼下方
  if (T.roundel) {
    const rm = roundelMaterial();
    const W = info.wing; const x = W[W.length - 1].x * 0.62;
    const s = surfaceAt(W, x, 0.45);
    const g = new THREE.PlaneGeometry(1.15, 1.15);
    const top = put(body, g, rm, x, s.y + 0.02, s.z); top.rotation.x = -Math.PI / 2;
    const bot = put(body, g, rm, -x, s.y - 2 * s.half - 0.02, s.z); bot.rotation.x = Math.PI / 2;
  }
  // 尾翼機號
  if (T.number && info.finSec) {
    const F = info.finSec; const h = F[F.length - 1].x * 0.55;
    const s = surfaceAt(F, h, 0.55);
    const nm = numberMaterial(T.number, '#1c2632');
    for (const side of [1, -1]) {
      const d = put(body, new THREE.PlaneGeometry(1.2, 0.6), nm, side * (s.half + 0.02), h, s.z);
      d.rotation.y = side * Math.PI / 2;
    }
  }
  // 航行燈:左紅右綠(+x 是左翼)。Boss 另有較大的紅燈方便辨認。
  const tipW = info.wing[info.wing.length - 1];
  const lampGeo = new THREE.SphereGeometry(T.boss ? 0.33 : 0.1, 8, 6);
  const lz = T.boss ? tipW.te - 1.2 : tipW.le - 0.1;
  put(body, lampGeo, NAV_RED, info.tipX, tipW.y ?? 0, lz);
  put(body, lampGeo, T.boss ? NAV_RED : NAV_GREEN, -info.tipX, tipW.y ?? 0, lz);

  bakeStatic(body, info.flames);
  body.scale.setScalar(U);
  root.userData.flames = info.flames;
  root.userData.radius = 9 * T.len;
  root.userData.wingTip = info.tipX * U;
  return root;
}

// 火焰長度:0 = 巡航,1 = 加力全開。
export function setThrottle(plane, t, time) {
  const flick = 0.9 + Math.sin(time * 60) * 0.06 + Math.sin(time * 37) * 0.04;
  for (const f of plane.userData.flames) {
    f.scale.set(0.8 + t * 0.4, 0.8 + t * 0.4, (0.35 + t * 1.1) * flick);
  }
}

// 飛行中的飛彈(比掛載的大一些,遠處才看得到)
export function makeMissile(color = 0xdfe4e8) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.35 });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.6, 10), m);
  tube.rotation.x = Math.PI / 2; g.add(tube);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 10), m);
  nose.rotation.x = Math.PI / 2; nose.position.z = 1.55; g.add(nose);
  for (const a of [0, Math.PI / 2]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.4), m);
    fin.rotation.z = a; fin.position.z = -1.1; g.add(fin);
  }
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), FLAME_CORE);
  glow.position.z = -1.4; g.add(glow);
  return g;
}
