// 程式拼出的低面數戰機。機頭朝 +z,上方 +y,左翼在 +x(從機尾往前看時,畫面右側是 -x)。
import * as THREE from './three.min.js?v=7';

const DS = THREE.DoubleSide;
const phong = (color, extra = {}) => new THREE.MeshPhongMaterial({ color, flatShading: true, shininess: 30, ...extra });
const GLASS = phong(0x16283a, { shininess: 120, specular: 0x88aacc });
const METAL = phong(0x3a3d42, { shininess: 60 });
const FLAME = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
const FLAME_CORE = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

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
  return new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true, side: DS, depthWrite: false });
}

// 平面輪廓(span, fwd) → 平放的薄板,x 為翼展、z 為前後。
function planform(pts, thick = 0.25) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

// 垂直翼輪廓(fwd, up) → 立起的薄板。
function finform(pts, thick = 0.22) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  g.rotateY(-Math.PI / 2);
  g.translate(thick / 2, 0, 0);
  return g;
}

function mirrored(geo, mat, parent, x = 0, y = 0, z = 0) {
  const a = new THREE.Mesh(geo, mat); a.position.set(x, y, z); parent.add(a);
  const b = new THREE.Mesh(geo, mat); b.position.set(-x, y, z); b.scale.x = -1; parent.add(b);
  return [a, b];
}

const SPECS = {
  f16v: {
    color: 0x8d99a6, accent: 0x6f7b88, len: 1, width: 1,
    profile: [[0, -7.6], [0.75, -7.5], [1.05, -6], [1.2, -2.5], [1.15, 1.5], [0.95, 4], [0.55, 6.4], [0.12, 8.2], [0, 8.4]],
    wing: [[0.9, 5.2], [1.3, 2.2], [4.8, -1.6], [4.8, -2.9], [0.9, -4.3]],
    stab: [[0.9, -5.2], [3.1, -7.0], [3.1, -7.9], [0.9, -7.7]],
    fin: [[-3.7, 0.9], [-6.4, 4.7], [-7.4, 4.7], [-7.4, 0.9]], fins: 1,
    intake: 'ventral', engines: 1, canopy: [0, 1.0, 3.6], roundel: true,
  },
  m2000: {
    color: 0x8497ad, accent: 0x667a92, len: 1, width: 1,
    profile: [[0, -7.4], [0.75, -7.3], [1.05, -5.8], [1.15, -2], [1.1, 1.5], [0.85, 4], [0.45, 6.6], [0.1, 8.4], [0, 8.6]],
    wing: [[0.9, 3.6], [4.6, -6.0], [4.6, -6.7], [0.9, -6.9]],
    stab: null,
    fin: [[-2.6, 0.9], [-6.6, 4.4], [-7.4, 4.4], [-7.4, 0.9]], fins: 1,
    intake: 'side', engines: 1, canopy: [0, 1.0, 3.8], roundel: true,
  },
  idf: {
    color: 0x8796a4, accent: 0x5f7080, len: 1, width: 1.35,
    profile: [[0, -7.0], [0.8, -6.9], [1.05, -5.5], [1.2, -2], [1.15, 1.5], [0.9, 4], [0.5, 6.2], [0.1, 7.8], [0, 8.0]],
    wing: [[1.2, 4.4], [1.6, 1.6], [4.6, -1.8], [4.6, -3.0], [1.2, -4.0]],
    stab: [[1.2, -4.8], [3.4, -6.6], [3.4, -7.5], [1.2, -7.3]],
    fin: [[-3.5, 0.9], [-6.1, 4.5], [-7.1, 4.5], [-7.1, 0.9]], fins: 1,
    intake: 'side', engines: 2, canopy: [0, 1.0, 3.4], roundel: true,
  },
  su35: {
    color: 0x7a8fa3, accent: 0x4c5d70, len: 1.3, width: 1.6,
    profile: [[0, -7.2], [0.8, -7.1], [1.0, -5.5], [1.15, -2], [1.15, 2], [0.9, 4.5], [0.5, 6.6], [0.1, 8.4], [0, 8.6]],
    wing: [[1.6, 6.0], [2.4, 1.4], [7.4, -3.9], [7.4, -5.1], [1.6, -5.6]],
    stab: [[1.9, -6.8], [4.8, -8.8], [4.8, -9.8], [1.9, -9.6]],
    fin: [[-5.0, 1.0], [-7.8, 4.9], [-8.8, 4.9], [-8.8, 1.0]], fins: 2, finX: 1.9,
    intake: 'under2', engines: 2, canopy: [0, 1.0, 5.0], roundel: false, boss: true,
  },
  bandit: {
    color: 0x5c6168, accent: 0x7a2e2e, len: 1, width: 1.3,
    profile: [[0, -7.0], [0.8, -6.9], [1.05, -5.5], [1.15, -2], [1.1, 1.5], [0.85, 4], [0.45, 6.2], [0.1, 7.8], [0, 8.0]],
    wing: [[1.2, 3.2], [1.5, 1.2], [4.6, -2.6], [4.6, -3.6], [1.2, -4.4]],
    stab: [[1.2, -5.0], [3.2, -6.6], [3.2, -7.4], [1.2, -7.2]],
    fin: [[-3.6, 0.9], [-6.2, 4.1], [-7.0, 4.1], [-7.0, 0.9]], fins: 2, finX: 1.1, finCant: 0.35,
    intake: 'side', engines: 2, canopy: [0, 1.0, 3.4], roundel: false,
  },
};

export function makePlane(kind) {
  const sp = SPECS[kind];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = phong(sp.color);
  const trim = phong(sp.accent);
  const wingMat = phong(sp.color, { side: DS });

  // 機身(繞 y 軸車削後轉成沿 z 軸)
  const lathe = new THREE.LatheGeometry(sp.profile.map(([r, y]) => new THREE.Vector2(r, y)), 10);
  lathe.rotateX(Math.PI / 2);
  const fus = new THREE.Mesh(lathe, skin);
  fus.scale.set(sp.width, 1, 1);
  body.add(fus);

  // 座艙罩
  const can = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), GLASS);
  can.scale.set(1, 0.85, 2.6);
  can.position.set(...sp.canopy);
  body.add(can);

  // 主翼、水平尾翼
  mirrored(planform(sp.wing), wingMat, body, 0, -0.15, 0);
  if (sp.stab) mirrored(planform(sp.stab, 0.18), wingMat, body, 0, -0.05, 0);

  // 垂直尾翼
  const finGeo = finform(sp.fin);
  if (sp.fins === 1) {
    body.add(new THREE.Mesh(finGeo, trim));
  } else {
    const [a, b] = mirrored(finGeo, trim, body, sp.finX, 0, 0);
    a.rotation.z = -(sp.finCant || 0); b.rotation.z = sp.finCant || 0;
  }

  // 進氣道
  if (sp.intake === 'ventral') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 4.2), trim);
    box.position.set(0, -1.05, 1.0); body.add(box);
  } else if (sp.intake === 'side') {
    const g = new THREE.BoxGeometry(0.7, 1.0, 3.6);
    mirrored(g, trim, body, 1.05 * sp.width, -0.25, 1.4);
  } else {
    const g = new THREE.BoxGeometry(1.1, 0.9, 4.6);
    mirrored(g, trim, body, 1.0, -0.9, 1.2);
  }

  // 尾噴管與加力火焰
  const flames = [];
  const ex = sp.engines === 2 ? [0.75 * sp.width * 0.8, -0.75 * sp.width * 0.8] : [0];
  const tailZ = sp.profile[0][1];
  for (const x of ex) {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.58, 1.4, 10, 1, true), METAL);
    noz.rotation.x = Math.PI / 2; noz.position.set(x, 0, tailZ - 0.2); body.add(noz);
    const f = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.55, 4, 10, 1, true), FLAME);
    outer.rotation.x = -Math.PI / 2; outer.position.z = -2;
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.3, 2.2, 8, 1, true), FLAME_CORE);
    core.rotation.x = -Math.PI / 2; core.position.z = -1.1;
    f.add(outer, core);
    f.position.set(x, 0, tailZ - 0.9);
    body.add(f); flames.push(f);
  }

  // 機徽(左右翼上表面)
  if (sp.roundel) {
    const rm = roundelMaterial();
    const geo = new THREE.PlaneGeometry(1.5, 1.5); geo.rotateX(-Math.PI / 2);
    const wx = sp.wing[2][0] * 0.62;
    const wz = (sp.wing[2][1] + sp.wing[sp.wing.length - 1][1]) / 2 + 0.6;
    mirrored(geo, rm, body, wx, 0.14, wz);
  }

  // Boss 翼尖紅色航行燈,方便辨認
  if (sp.boss) {
    const lamp = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    mirrored(new THREE.SphereGeometry(0.35, 6, 4), lamp, body, sp.wing[2][0], -0.1, sp.wing[2][1] - 0.4);
  }

  body.scale.setScalar(sp.len);
  root.userData.flames = flames;
  root.userData.radius = 9 * sp.len;
  root.userData.wingTip = sp.wing[2][0] * sp.len;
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
  const m = phong(color);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.6, 6), m);
  tube.rotation.x = Math.PI / 2; g.add(tube);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 6), m);
  nose.rotation.x = Math.PI / 2; nose.position.z = 1.55; g.add(nose);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.35, 6, 4), FLAME_CORE);
  glow.position.z = -1.4; g.add(glow);
  return g;
}
