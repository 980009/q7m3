// 後製:場景先畫進 HDR 緩衝,再做泛光、太陽光束,最後色調映射、調色、暗角、輕微色差與底片顆粒。
// 只用 three 核心(不需要 EffectComposer)。效能不足時由 main.js 逐級關閉:光束 → 泛光 → 降解析度 → 不做後製。
import * as THREE from './three.min.js?v=13';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const BRIGHT = `
uniform sampler2D tSrc; uniform vec2 texel; uniform float thresh; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= smoothstep(thresh, thresh * 1.8, l);
  c *= min(1.0, 4.0 / max(l, 1e-4));            // 壓住極亮的單點(反光),避免泛光出現方塊殘影
  gl_FragColor = vec4(c, 1.0);
}`;

const BLUR = `
uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + dir * 1.38).rgb + texture2D(tSrc, vUv - dir * 1.38).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + dir * 3.23).rgb + texture2D(tSrc, vUv - dir * 3.23).rgb) * 0.070;
  gl_FragColor = vec4(c, 1.0);
}`;

// 太陽光束:沿著像素到太陽的方向取樣亮部,被山擋住的地方自然沒有光束。
const RAYS = `
uniform sampler2D tSrc; uniform vec2 sun; varying vec2 vUv;
void main(){
  vec2 d = sun - vUv; float L = length(d);
  d = d / max(L, 1e-4) * min(L, 0.6) / 28.0;      // 步長有上限,遠處的亮點不會被拉成一串殘影
  vec2 p = vUv; float w = 1.0; vec3 c = vec3(0.0);
  for (int i = 0; i < 28; i++) {
    p += d;
    float near = smoothstep(0.35, 0.0, distance(p, sun));   // 只取太陽附近的亮部(天空),火焰、爆炸不參與
    c += texture2D(tSrc, p).rgb * w * near; w *= 0.93;
  }
  gl_FragColor = vec4(c / 9.0, 1.0);
}`;

const COMP = `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tRays;
uniform float exposure; uniform float bloomK; uniform float raysK; uniform float time; uniform vec2 res;
varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 dc = vUv - 0.5; float r2 = dot(dc, dc);
  vec2 ca = dc * r2 * 0.012;                       // 邊緣輕微色差
  vec3 col = vec3(texture2D(tScene, vUv - ca).r, texture2D(tScene, vUv).g, texture2D(tScene, vUv + ca).b);
  col += texture2D(tBloom, vUv).rgb * bloomK;
  col += texture2D(tRays, vUv).rgb * raysK * vec3(1.0, 0.78, 0.55);
  col = aces(col * exposure);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * vec3(0.9, 0.98, 1.1), (1.0 - l) * 0.35);   // 暗部偏冷
  col = mix(col, col * vec3(1.07, 1.0, 0.9), l * 0.3);            // 亮部偏暖
  col = max(mix(vec3(l), col, 1.0), 0.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);              // S 曲線加對比
  col *= mix(1.0, smoothstep(0.95, 0.2, length(dc * vec2(1.0, 0.8))), 0.5);  // 暗角
  col = toSRGB(col);
  col += (hash(vUv * res + fract(time) * 97.0) - 0.5) * 0.03;      // 底片顆粒
  gl_FragColor = vec4(col, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const ext = renderer.extensions;
    this.hdr = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
    const type = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4 });
    const q = { type, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(4, 4, q);
    this.b = new THREE.WebGLRenderTarget(4, 4, q);
    this.c = new THREE.WebGLRenderTarget(4, 4, q);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    this.mBright = mk(BRIGHT, { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, thresh: { value: this.hdr ? 1.5 : 0.88 } });
    this.mBlur = mk(BLUR, { tSrc: { value: null }, dir: { value: new THREE.Vector2() } });
    this.mRays = mk(RAYS, { tSrc: { value: null }, sun: { value: new THREE.Vector2() } });
    this.mComp = mk(COMP, {
      tScene: { value: null }, tBloom: { value: null }, tRays: { value: null },
      exposure: { value: 1.0 }, bloomK: { value: 0.7 }, raysK: { value: 0.55 }, time: { value: 0 }, res: { value: new THREE.Vector2() },
    });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.opts = { bloom: true, rays: true, scale: 1 };
    this.w = 4; this.h = 4;
  }

  setSize(w, h, pr) {
    const s = this.opts.scale;
    this.w = Math.max(4, Math.round(w * pr * s)); this.h = Math.max(4, Math.round(h * pr * s));
    this.scene.setSize(this.w, this.h);
    const qw = Math.max(4, this.w >> 2); const qh = Math.max(4, this.h >> 2);
    this.a.setSize(qw, qh); this.b.setSize(qw, qh); this.c.setSize(qw, qh);
    this.mBright.uniforms.texel.value.set(0.5 / this.w, 0.5 / this.h);
    this.mComp.uniforms.res.value.set(this.w, this.h);
    this.qw = qw; this.qh = qh;
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.qs, this.cam);
  }

  // sun:太陽在螢幕上的 uv(0..1),在鏡頭後方時傳 null。
  render(scene, camera, sun, time) {
    const r = this.r; const o = this.opts;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    let bloom = this.black; let rays = this.black;
    if (o.bloom || o.rays) {
      this.mBright.uniforms.tSrc.value = this.scene.texture;
      this.pass(this.mBright, this.a);
      if (o.rays && sun) {
        this.mRays.uniforms.tSrc.value = this.a.texture;
        this.mRays.uniforms.sun.value.set(sun.x, sun.y);
        this.pass(this.mRays, this.c);
        rays = this.c.texture;
      }
      if (o.bloom) {
        // 兩輪小步長的橫直模糊:擴散得夠開又不會把亮點複製成一格一格
        for (const k of [1, 2]) {
          this.mBlur.uniforms.tSrc.value = this.a.texture; this.mBlur.uniforms.dir.value.set(k / this.qw, 0);
          this.pass(this.mBlur, this.b);
          this.mBlur.uniforms.tSrc.value = this.b.texture; this.mBlur.uniforms.dir.value.set(0, k / this.qh);
          this.pass(this.mBlur, this.a);
        }
        bloom = this.a.texture;
      }
    }
    const u = this.mComp.uniforms;
    u.tScene.value = this.scene.texture; u.tBloom.value = bloom; u.tRays.value = rays; u.time.value = time;
    this.pass(this.mComp, null);
  }
}
