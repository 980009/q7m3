// Web Audio 即時合成音效,不用音檔。unlock() 必須在使用者點擊內呼叫。
export class Sfx {
  constructor() { this.ctx = null; this.on = true; this.engine = null; this.noiseBuf = null; this.lastGun = 0; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.on ? 0.6 : 0;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.6 : 0; }

  noise(dur, freq, gain, type = 'lowpass', q = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.5 + Math.random();
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
    return f;
  }

  tone(freq, dur, gain = 0.15, type = 'square') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  gun() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGun < 0.07) return;
    this.lastGun = now;
    this.noise(0.07, 2400, 0.35, 'bandpass', 0.8);
  }

  missile() {
    const f = this.noise(1.2, 900, 0.5, 'bandpass', 0.6);
    if (f) f.frequency.exponentialRampToValueAtTime(300, this.ctx.currentTime + 1.2);
  }

  boom(big = false) {
    this.noise(big ? 2.2 : 1.3, big ? 500 : 700, big ? 1 : 0.8, 'lowpass', 0.7);
  }

  // 熱焰彈:連續幾聲短促的爆裂聲
  flare() { for (let i = 0; i < 4; i++) setTimeout(() => this.noise(0.09, 2600 + i * 300, 0.32, 'highpass'), i * 80); }

  hurt() { this.noise(0.15, 1500, 0.4, 'highpass'); }

  lockTone(locked) { this.tone(locked ? 1320 : 880, locked ? 0.09 : 0.05, 0.08); }

  warning() { this.tone(1000, 0.12, 0.12, 'square'); setTimeout(() => this.tone(760, 0.12, 0.12, 'square'), 140); }

  startEngine() {
    if (!this.ctx || this.engine) return;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = this.ctx.createGain(); g.gain.value = 0;
    const ng = this.ctx.createGain(); ng.gain.value = 0.5;
    o.connect(f); src.connect(ng).connect(f); f.connect(g).connect(this.master);
    o.start(); src.start();
    this.engine = { o, src, f, g };
  }

  setEngine(level, boost) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.g.gain.setTargetAtTime(level * (boost ? 0.22 : 0.12), t, 0.1);
    this.engine.f.frequency.setTargetAtTime(boost ? 1100 : 450, t, 0.2);
    this.engine.o.frequency.setTargetAtTime(boost ? 75 : 55, t, 0.2);
  }

  stopEngine() {
    if (!this.engine) return;
    const { o, src, g } = this.engine;
    g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => { try { o.stop(); src.stop(); } catch { /* 已停止 */ } }, 300);
    this.engine = null;
  }
}
