// Procedural Web Audio: crowd bed, bat/ball/stumps, cheers; optional speech commentary.
export class Audio {
  constructor() { this.ctx = null; this.on = true; this.voice = false; this.crowdGain = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.9 : 0; this.master.connect(c.destination);
    // noise buffer
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
    this.noise = buf;
    const wb = c.createBuffer(1, c.sampleRate, c.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = wb;
    // crowd bed
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.crowdGain = c.createGain(); this.crowdGain.gain.value = 0.16;
    src.connect(bp); bp.connect(lp); lp.connect(this.crowdGain); this.crowdGain.connect(this.master);
    src.start();
    this.crowdBP = bp;
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.9 : 0; if (!v && window.speechSynthesis) speechSynthesis.cancel(); }
  t() { return this.ctx ? this.ctx.currentTime : 0; }
  _noise(dur, f, q, gain, type = 'bandpass', white = false, attack = 0.002) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = this.t();
    const s = c.createBufferSource(); s.buffer = white ? this.white : this.noise; s.playbackRate.value = white ? 1 : 1.5;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return { fl, g };
  }
  _tone(f0, f1, dur, gain, type = 'sine') {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = this.t();
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  bat(power = 1) {
    this._noise(0.09, 2200, 1.4, 0.55 * Math.min(1.3, 0.5 + power / 40), 'bandpass', true);
    this._tone(1150, 700, 0.12, 0.35 * Math.min(1, 0.4 + power / 40), 'triangle');
    this._tone(380, 240, 0.08, 0.2);
  }
  edge() { this._noise(0.05, 3800, 3, 0.35, 'bandpass', true); this._tone(1800, 1400, 0.05, 0.12, 'triangle'); }
  pad() { this._noise(0.12, 420, 1, 0.5, 'lowpass'); this._tone(140, 90, 0.1, 0.3); }
  bounce(v = 1) { this._noise(0.06, 500, 1, 0.18 * v, 'lowpass'); this._tone(170, 110, 0.07, 0.15 * v); }
  stumps() { for (let i = 0; i < 4; i++) setTimeout(() => { this._noise(0.07, 1500 + Math.random() * 1500, 4, 0.45, 'bandpass', true); this._tone(900 + Math.random() * 500, 500, 0.06, 0.15, 'square'); }, i * 28); }
  catchSlap() { this._noise(0.05, 1000, 1.2, 0.4, 'bandpass', true); }
  click() { this._tone(1400, 900, 0.04, 0.06, 'triangle'); }
  cheer(level = 1, dur = 2.6) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = this.t();
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(700, t); bp.frequency.linearRampToValueAtTime(1300, t + 0.6); bp.Q.value = 0.6;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * level, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.1);
    // whistles / whoops
    for (let i = 0; i < Math.round(4 * level); i++) {
      const o = c.createOscillator(), og = c.createGain(); const st = t + 0.1 + Math.random() * 0.9; const f = 900 + Math.random() * 900;
      o.type = 'sine'; o.frequency.setValueAtTime(f, st); o.frequency.exponentialRampToValueAtTime(f * (1.3 + Math.random() * 0.4), st + 0.35);
      og.gain.setValueAtTime(0.0001, st); og.gain.exponentialRampToValueAtTime(0.03 * level, st + 0.05); og.gain.exponentialRampToValueAtTime(0.0001, st + 0.45);
      o.connect(og); og.connect(this.master); o.start(st); o.stop(st + 0.5);
    }
  }
  groan() {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = this.t();
    const s = c.createBufferSource(); s.buffer = this.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(800, t); bp.frequency.exponentialRampToValueAtTime(300, t + 1.2); bp.Q.value = 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    s.connect(bp); bp.connect(g); g.connect(this.master); s.start(t); s.stop(t + 1.5);
  }
  crowdLevel(v) { if (this.crowdGain && this.ctx) this.crowdGain.gain.setTargetAtTime(0.1 + v * 0.25, this.t(), 0.4); }
  say(text) {
    if (!this.voice || !this.on || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/!+/g, '!'));
      u.rate = 1.08; u.pitch = 0.95; u.volume = 0.9; u.lang = 'en-GB';
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
}
