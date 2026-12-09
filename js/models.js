// 程式拼出的戰機。機頭朝 +z,上方 +y,左翼在 +x(從機尾往前看時,畫面右側是 -x)。
// 平滑機身 + 蒙皮線貼圖 + 倒角機翼 + 座艙框 + 進氣口 + 噴嘴 + 掛載飛彈 + 航行燈 + 尾翼機號。
import * as THREE from './three.min.js?v=10';

const DS = THREE.DoubleSide;
// 物理材質:搭配天空環境貼圖,機身是半金屬的消光漆面,座艙罩是鍍金反光玻璃。
const phong = (color, extra = {}) => {
  const { shininess, specular, ...rest } = extra;
  return new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: shininess > 60 ? 0.35 : 0.55, envMapIntensity: 0.9, ...rest });
};
const GLASS = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 1.0, roughness: 0.06, transparent: true, opacity: 0.94, envMapIntensity: 1.6 });
const METAL = new THREE.MeshStandardMaterial({ color: 0x6a6c70, metalness: 0.9, roughness: 0.32, side: DS });
const BURNT = new THREE.MeshStandardMaterial({ color: 0x3a3028, metalness: 0.7, roughness: 0.55, side: DS });
const DARK = new THREE.MeshBasicMaterial({ color: 0x07090b, side: DS });
const FLAME = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
const FLAME_CORE = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const NAV_RED = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
const NAV_GREEN = new THREE.MeshBasicMaterial({ color: 0x4dff88 });

// ---- 貼圖 ----
let panelImg = null;
// 蒙皮:淺色底 + 不規則的板塊線與鉚釘,乘上機身顏色後看起來像金屬板拼接。
function panelTexture(repeatU, repeatV) {
  if (!panelImg) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) { // 細微斑駁
      const v = 225 + Math.random() * 30 | 0;
      g.fillStyle = `rgba(${v},${v},${v},0.5)`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 6, 2 + Math.random() * 4);
    }
    g.strokeStyle = 'rgba(40,44,50,0.45)'; g.lineWidth = 1.2;
    const rows = [0, 38, 92, 140, 181, 226];
    for (const y of rows) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(256, y + 0.5); g.stroke(); }
    for (let r = 0; r < rows.length; r++) {
      const y0 = rows[r]; const y1 = rows[r + 1] ?? 256;
      for (let x = (r * 53) % 70; x < 256; x += 60 + (r * 17) % 40) { g.beginPath(); g.moveTo(x + 0.5, y0); g.lineTo(x + 0.5, y1); g.stroke(); }
    }
    g.fillStyle = 'rgba(40,44,50,0.35)';
    for (const y of rows) for (let x = 4; x < 256; x += 8) g.fillRect(x, y + 3, 1.2, 1.2);
    panelImg = c;
  }
  const t = new THREE.CanvasTexture(panelImg);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatU, repeatV);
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
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

// ---- 幾何 ----
// 平面輪廓(span, fwd) → 平放、邊緣倒角的薄板,x 為翼展、z 為前後。
function planform(pts, thick = 0.16) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

// 垂直翼輪廓(fwd, up) → 立起的薄板。
function finform(pts, thick = 0.16) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  g.rotateY(-Math.PI / 2);
  g.translate(thick / 2, 0, 0);
  return g;
}

function mirrored(geo, mat, parent, x = 0, y = 0, z = 0) {
  const a = new THREE.Mesh(geo, mat); a.position.set(x, y, z); parent.add(a);
  const b = new THREE.Mesh(geo, mat); b.position.set(-x, y, z); b.scale.x = -1; parent.add(b);
  return [a, b];
}

// 機身輪廓點用曲線平滑,車削成圓滑機身。
function smoothProfile(profile) {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  return curve.getPoints(44).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
}

// 掛載用的小飛彈(彈體 + 尖頭 + 十字尾翼)
let pylonMissile = null;
function hungMissile(mat) {
  if (!pylonMissile) {
    const body = new THREE.CylinderGeometry(0.11, 0.11, 2.4, 8); body.rotateX(Math.PI / 2);
    const nose = new THREE.ConeGeometry(0.11, 0.45, 8); nose.rotateX(Math.PI / 2); nose.translate(0, 0, 1.42);
    const fin = new THREE.BoxGeometry(0.5, 0.02, 0.3); fin.translate(0, 0, -1.0);
    const fin2 = fin.clone(); fin2.rotateZ(Math.PI / 2);
    pylonMissile = [body, nose, fin, fin2];
  }
  const g = new THREE.Group();
  for (const geo of pylonMissile) g.add(new THREE.Mesh(geo, mat));
  return g;
}

const SPECS = {
  f16v: {
    color: 0x8d99a6, accent: 0x6f7b88, len: 1, width: 1, number: '6601',
    profile: [[0, -7.6], [0.72, -7.5], [1.02, -6.2], [1.18, -3], [1.18, 1], [1.0, 3.6], [0.72, 5.6], [0.36, 7.2], [0.08, 8.3], [0, 8.4]],
    wing: [[0.9, 5.2], [1.3, 2.2], [4.8, -1.6], [4.8, -2.9], [0.9, -4.3]],
    stab: [[0.9, -5.2], [3.1, -7.0], [3.1, -7.9], [0.9, -7.7]],
    fin: [[-3.7, 0.9], [-6.4, 4.7], [-7.4, 4.7], [-7.4, 0.9]], fins: 1,
    intake: 'ventral', engines: 1, canopy: [0, 1.0, 3.6], roundel: true, tipRails: true, ventral: true,
  },
  m2000: {
    color: 0x8497ad, accent: 0x667a92, len: 1, width: 1, number: '2001',
    profile: [[0, -7.4], [0.72, -7.3], [1.02, -6], [1.15, -2.5], [1.12, 1.2], [0.92, 3.8], [0.6, 6], [0.28, 7.6], [0.06, 8.5], [0, 8.6]],
    wing: [[0.9, 3.6], [4.6, -6.0], [4.6, -6.7], [0.9, -6.9]],
    stab: null,
    fin: [[-2.6, 0.9], [-6.6, 4.4], [-7.4, 4.4], [-7.4, 0.9]], fins: 1,
    intake: 'side', engines: 1, canopy: [0, 1.0, 3.8], roundel: true,
  },
  idf: {
    color: 0x8796a4, accent: 0x5f7080, len: 1, width: 1.35, number: '1401',
    profile: [[0, -7.0], [0.78, -6.9], [1.04, -5.6], [1.2, -2.2], [1.16, 1.2], [0.96, 3.7], [0.64, 5.6], [0.3, 7], [0.06, 7.9], [0, 8.0]],
    wing: [[1.2, 4.4], [1.6, 1.6], [4.6, -1.8], [4.6, -3.0], [1.2, -4.0]],
    stab: [[1.2, -4.8], [3.4, -6.6], [3.4, -7.5], [1.2, -7.3]],
    fin: [[-3.5, 0.9], [-6.1, 4.5], [-7.1, 4.5], [-7.1, 0.9]], fins: 1,
    intake: 'side', engines: 2, canopy: [0, 1.0, 3.4], roundel: true, tipRails: true, ventral: true,
  },
  su35: {
    color: 0x7a8fa3, accent: 0x4c5d70, len: 1.3, width: 1.6, number: '01',
    profile: [[0, -7.2], [0.78, -7.1], [1.0, -5.6], [1.15, -2], [1.15, 2], [0.95, 4.4], [0.64, 6.2], [0.3, 7.7], [0.06, 8.5], [0, 8.6]],
    wing: [[1.6, 6.0], [2.4, 1.4], [7.4, -3.9], [7.4, -5.1], [1.6, -5.6]],
    stab: [[1.9, -6.8], [4.8, -8.8], [4.8, -9.8], [1.9, -9.6]],
    fin: [[-5.0, 1.0], [-7.8, 4.9], [-8.8, 4.9], [-8.8, 1.0]], fins: 2, finX: 1.9,
    intake: 'under2', engines: 2, canopy: [0, 1.0, 5.0], roundel: false, boss: true,
  },
  bandit: {
    color: 0x5c6168, accent: 0x7a2e2e, len: 1, width: 1.3, number: '27',
    profile: [[0, -7.0], [0.78, -6.9], [1.04, -5.6], [1.14, -2], [1.1, 1.2], [0.9, 3.8], [0.6, 5.6], [0.28, 7], [0.06, 7.9], [0, 8.0]],
    wing: [[1.2, 3.2], [1.5, 1.2], [4.6, -2.6], [4.6, -3.6], [1.2, -4.4]],
    stab: [[1.2, -5.0], [3.2, -6.6], [3.2, -7.4], [1.2, -7.2]],
    fin: [[-3.6, 0.9], [-6.2, 4.1], [-7.0, 4.1], [-7.0, 0.9]], fins: 2, finX: 1.1, finCant: 0.35,
    intake: 'side', engines: 2, canopy: [0, 1.0, 3.4], roundel: false,
  },
};

// 把機身上不會動的零件依材質合併成一個網格,繪製次數從約 60 次降到 10 次左右。
// 鏡像零件(scale.x = -1)合併時要把三角形頂點順序反過來,否則正反面會顛倒。
function bakeStatic(body, keep) {
  body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
  const groups = new Map();
  const skip = new Set();
  for (const f of keep) f.traverse((o) => skip.add(o));
  body.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(m);
    if (m.determinant() < 0) {
      for (const name of ['position', 'normal', 'uv']) {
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
    let n = 0; for (const g of list) n += g.attributes.position.count;
    const out = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const arr = new Float32Array(n * size); let o = 0;
      for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    out.computeBoundingSphere();
    body.add(new THREE.Mesh(out, mat));
  }
}

export function makePlane(kind) {
  const sp = SPECS[kind];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = phong(sp.color, { map: panelTexture(3, 4) });
  const wingMat = phong(sp.color, { map: panelTexture(0.22, 0.22), side: DS });
  const trim = phong(sp.accent, { map: panelTexture(0.3, 0.3), side: DS });
  const store = phong(0xdfe3e6, { shininess: 60 });

  // 機身(繞 y 軸車削後轉成沿 z 軸)
  const pts = smoothProfile(sp.profile);
  const lathe = new THREE.LatheGeometry(pts, 26);
  lathe.rotateX(Math.PI / 2);
  const fus = new THREE.Mesh(lathe, skin);
  fus.scale.set(sp.width, 1, 1);
  body.add(fus);
  const noseZ = sp.profile[sp.profile.length - 1][1];
  const tailZ = sp.profile[0][1];

  // 雷達罩(機鼻前段深色)與空速管
  const radome = new THREE.Mesh(new THREE.LatheGeometry(pts.filter((p) => p.y > noseZ - 1.6), 26), phong(0x4d545c, { shininess: 70 }));
  radome.geometry.rotateX(Math.PI / 2);
  radome.scale.set(sp.width * 1.01, 1.01, 1);
  body.add(radome);
  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5), METAL);
  pitot.rotation.x = Math.PI / 2; pitot.position.z = noseZ + 0.55; body.add(pitot);

  // 機背脊線,讓機身上緣更立體
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 6.5, 12, 1), skin);
  spine.rotation.x = Math.PI / 2; spine.scale.set(sp.width * 0.9, 0.7, 1);
  spine.position.set(0, 0.65, sp.canopy[2] - 4.6); body.add(spine);

  // 座艙罩與座艙框
  const can = new THREE.Mesh(new THREE.SphereGeometry(0.62, 22, 14), GLASS);
  can.scale.set(1, 0.85, 2.6);
  can.position.set(...sp.canopy);
  body.add(can);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 6, 22, Math.PI), METAL);
  frame.scale.set(0.8, 0.68, 1);
  frame.position.set(sp.canopy[0], sp.canopy[1], sp.canopy[2] + 1.0);
  body.add(frame);

  // 主翼、水平尾翼
  mirrored(planform(sp.wing), wingMat, body, 0, -0.15, 0);
  if (sp.stab) mirrored(planform(sp.stab, 0.12), wingMat, body, 0, -0.05, 0);

  // 垂直尾翼
  const finGeo = finform(sp.fin);
  if (sp.fins === 1) {
    body.add(new THREE.Mesh(finGeo, trim));
    // 尾翼兩側機號
    const fz = (sp.fin[1][0] + sp.fin[3][0]) / 2 - 0.2; const fy = sp.fin[1][1] * 0.62;
    const nm = numberMaterial(sp.number, '#1c2a3a');
    for (const s of [1, -1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), nm);
      d.rotation.y = s * Math.PI / 2; d.position.set(s * 0.14, fy, fz);
      body.add(d);
    }
  } else {
    const [a, b] = mirrored(finGeo, trim, body, sp.finX, 0, 0);
    a.rotation.z = -(sp.finCant || 0); b.rotation.z = sp.finCant || 0;
  }
  // 腹鰭
  if (sp.ventral) {
    const vg = finform([[-4.6, 0], [-5.8, 0], [-6.1, -0.9], [-5.0, -0.9]], 0.08);
    const [a, b] = mirrored(vg, trim, body, 0.55, -0.6, 0);
    a.rotation.z = 0.5; b.rotation.z = -0.5;
  }

  // 進氣道:圓滑外殼 + 深色進氣口
  const intake = (r, sx, sy, len, x, y, z) => {
    const shell = new THREE.CylinderGeometry(r, r * 0.9, len, 18, 1, false);
    shell.rotateX(Math.PI / 2);
    const mouth = new THREE.CircleGeometry(r * 0.86, 18);
    mouth.translate(0, 0, len / 2 + 0.01);
    const parts = [new THREE.Mesh(shell, trim), new THREE.Mesh(mouth, DARK)];
    const g = new THREE.Group(); g.add(...parts); g.scale.set(sx, sy, 1); g.position.set(x, y, z);
    return g;
  };
  if (sp.intake === 'ventral') body.add(intake(0.72, 1, 0.66, 4.2, 0, -1.0, 1.0));
  else if (sp.intake === 'side') {
    for (const s of [1, -1]) body.add(intake(0.5, 0.75, 1.1, 3.6, s * 1.05 * sp.width, -0.25, 1.4));
  } else {
    for (const s of [1, -1]) body.add(intake(0.56, 1, 0.8, 4.6, s * 1.0, -0.9, 1.2));
  }

  // 尾噴管:外管 + 燒黑的噴嘴瓣 + 深色內部,以及加力火焰
  const flames = [];
  const ex = sp.engines === 2 ? [0.75 * sp.width * 0.8, -0.75 * sp.width * 0.8] : [0];
  for (const x of ex) {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.62, 1.3, 20, 1, true), METAL);
    noz.rotation.x = Math.PI / 2; noz.position.set(x, 0, tailZ - 0.1); body.add(noz);
    const pet = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.6, 16, 1, true), BURNT);
    pet.rotation.x = Math.PI / 2; pet.position.set(x, 0, tailZ - 1.0); body.add(pet);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16), DARK);
    inner.rotation.y = Math.PI; inner.position.set(x, 0, tailZ - 0.6); body.add(inner);
    const f = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.52, 4, 14, 1, true), FLAME);
    outer.rotation.x = -Math.PI / 2; outer.position.z = -2;
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 10, 1, true), FLAME_CORE);
    core.rotation.x = -Math.PI / 2; core.position.z = -1.1;
    f.add(outer, core);
    f.position.set(x, 0, tailZ - 1.2);
    body.add(f); flames.push(f);
  }

  // 翼下掛載(每側兩枚),F-16 / IDF 另有翼尖飛彈
  const tipX = sp.wing[2][0]; const tipZ = (sp.wing[2][1] + sp.wing[3][1]) / 2;
  const rootZ = (sp.wing[0][1] + sp.wing[sp.wing.length - 1][1]) / 2;
  for (const k of [0.42, 0.68]) {
    const x = sp.wing[0][0] + (tipX - sp.wing[0][0]) * k;
    const z = rootZ + (tipZ - rootZ) * k + 0.3;
    for (const s of [1, -1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 1.4), trim);
      pylon.position.set(s * x, -0.32, z); body.add(pylon);
      const m = hungMissile(store); m.position.set(s * x, -0.58, z); body.add(m);
    }
  }
  if (sp.tipRails) {
    for (const s of [1, -1]) { const m = hungMissile(store); m.position.set(s * (tipX + 0.12), -0.1, tipZ + 0.2); body.add(m); }
  }

  // 機徽(左右翼上表面)
  if (sp.roundel) {
    const rm = roundelMaterial();
    const geo = new THREE.PlaneGeometry(1.5, 1.5); geo.rotateX(-Math.PI / 2);
    const wx = tipX * 0.62;
    const wz = (sp.wing[2][1] + sp.wing[sp.wing.length - 1][1]) / 2 + 0.6;
    mirrored(geo, rm, body, wx, 0.08, wz);
  }

  // 航行燈:左紅右綠(+x 是左翼)。Boss 另有較大的紅燈方便辨認。
  const lampGeo = new THREE.SphereGeometry(sp.boss ? 0.35 : 0.14, 8, 6);
  const l = new THREE.Mesh(lampGeo, NAV_RED); l.position.set(tipX, -0.1, sp.wing[2][1] - 0.3); body.add(l);
  const r = new THREE.Mesh(lampGeo, sp.boss ? NAV_RED : NAV_GREEN); r.position.set(-tipX, -0.1, sp.wing[2][1] - 0.3); body.add(r);

  bakeStatic(body, flames);
  body.scale.setScalar(sp.len);
  root.userData.flames = flames;
  root.userData.radius = 9 * sp.len;
  root.userData.wingTip = tipX * sp.len;
  return root;
}

// 火焰長度:0 = 巡航,1 = 加力全開。
export function setThrottle(plane, t, time) {
  const flick = 0.9 + Math.sin(time * 60) * 0.06 + Math.sin(time * 37) * 0.04;
  for (const f of plane.userData.flames) {
    f.scale.set(0.8 + t * 0.4, 0.8 + t * 0.4, (0.35 + t * 1.1) * flick);
  }
}

export function makeMissile(color = 0xdfe4e8) {
  const g = new THREE.Group();
  const m = phong(color, { shininess: 60 });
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
