// 赤蕤 · 野潮 —— 纯 WebAudio 声景（风、潮、根鸣、木铃与短音效，无外部音频素材）
const CHORDS = {
  title: [130.81, 196.0, 261.63, 329.63, 392.0],
  dispatch: [146.83, 196.0, 220.0, 293.66, 369.99],
  canopy: [164.81, 246.94, 329.63, 392.0, 493.88],
  salt: [146.83, 220.0, 293.66, 369.99, 440.0],
  drowned: [110.0, 164.81, 220.0, 261.63, 329.63],
  ending: [130.81, 196.0, 246.94, 329.63, 392.0],
};
const CHIMES = {
  title: [523.25, 587.33, 659.25, 783.99, 880.0],
  dispatch: [440.0, 523.25, 587.33, 659.25, 783.99],
  canopy: [587.33, 659.25, 783.99, 880.0, 1046.5],
  salt: [523.25, 587.33, 739.99, 880.0, 987.77],
  drowned: [329.63, 392.0, 493.88, 587.33, 659.25],
  ending: [392.0, 523.25, 587.33, 659.25, 783.99],
};

export class Soundscape {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this.master = null;
    this.started = false;
    this.mood = 'title';
    this.padOscs = [];
    this.timer = 0;
    this.chimeTimer = 0;
    this._tick = this._tick.bind(this);
  }

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch {} }
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);
      this._buildAmbient();
      this._applyMood(true);
      if (this.enabled) { try { await this.ctx.resume(); } catch {} }
      this.timer = setInterval(this._tick, 260);
    } catch (e) {
      this.ctx = null;
    }
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.enabled ? 0.5 : 0, t, 0.12);
      if (this.enabled && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch {} }
    }
  }

  setMood(mood) {
    if (!CHORDS[mood]) mood = 'title';
    this.mood = mood;
    if (this.ctx) this._applyMood(false);
  }

  _noiseBuffer(seconds = 3) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  _buildAmbient() {
    const ctx = this.ctx;
    const master = this.master;
    // 风
    const wind = ctx.createBufferSource();
    wind.buffer = this._noiseBuffer(4); wind.loop = true;
    const windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 460; windF.Q.value = 0.65;
    const windG = ctx.createGain(); windG.gain.value = 0.2;
    wind.connect(windF); windF.connect(windG); windG.connect(master);
    wind.start();
    const windLfo = ctx.createOscillator(); windLfo.frequency.value = 0.075;
    const windLfoG = ctx.createGain(); windLfoG.gain.value = 0.09;
    windLfo.connect(windLfoG); windLfoG.connect(windG.gain); windLfo.start();
    this.windGain = windG;

    // 潮
    const sea = ctx.createBufferSource();
    sea.buffer = this._noiseBuffer(5); sea.loop = true;
    const seaF = ctx.createBiquadFilter(); seaF.type = 'lowpass'; seaF.frequency.value = 300; seaF.Q.value = 0.35;
    const seaG = ctx.createGain(); seaG.gain.value = 0.28;
    sea.connect(seaF); seaF.connect(seaG); seaG.connect(master);
    sea.start();
    const seaLfo = ctx.createOscillator(); seaLfo.frequency.value = 0.105;
    const seaLfoG = ctx.createGain(); seaLfoG.gain.value = 0.12;
    seaLfo.connect(seaLfoG); seaLfoG.connect(seaG.gain); seaLfo.start();
    this.seaGain = seaG;

    // 根鸣：很低的锯齿轮廓 pad
    const padBus = ctx.createGain(); padBus.gain.value = 0.075;
    const padF = ctx.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 760; padF.Q.value = 0.45;
    padBus.connect(padF); padF.connect(master);
    this.padBus = padBus;
    this.padFilter = padF;
    const chord = CHORDS[this.mood] || CHORDS.title;
    for (let i = 0; i < 5; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 ? 'triangle' : 'sine';
      osc.frequency.value = chord[i] || 220;
      osc.detune.value = (i - 2) * 4;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.5 : i === 4 ? 0.35 : 0.26;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.045 + i * 0.018;
      const lg = ctx.createGain(); lg.gain.value = 0.14;
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
      osc.connect(g); g.connect(padBus); osc.start();
      this.padOscs.push({ osc, gain: g, base: i === 0 ? 0.5 : i === 4 ? 0.35 : 0.26 });
    }
    this.started = true;
  }

  _applyMood(immediate = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const chord = CHORDS[this.mood] || CHORDS.title;
    this.padOscs.forEach((p, i) => {
      const f = chord[i] || chord[0] * (i + 1);
      try {
        p.osc.frequency.cancelScheduledValues(t);
        p.osc.frequency.setTargetAtTime(f, t, immediate ? 0.01 : 0.7);
      } catch {}
    });
    const moodCfg = {
      title: { wind: 0.2, sea: 0.28, pad: 0.075, cut: 760 },
      dispatch: { wind: 0.15, sea: 0.24, pad: 0.065, cut: 700 },
      canopy: { wind: 0.23, sea: 0.22, pad: 0.075, cut: 860 },
      salt: { wind: 0.36, sea: 0.26, pad: 0.06, cut: 800 },
      drowned: { wind: 0.28, sea: 0.36, pad: 0.085, cut: 620 },
      ending: { wind: 0.16, sea: 0.3, pad: 0.09, cut: 720 },
    }[this.mood] || { wind: 0.2, sea: 0.28, pad: 0.075, cut: 760 };
    try {
      this.windGain.gain.setTargetAtTime(moodCfg.wind, t, 0.8);
      this.seaGain.gain.setTargetAtTime(moodCfg.sea, t, 1.2);
      this.padBus.gain.setTargetAtTime(moodCfg.pad, t, 0.9);
      this.padFilter.frequency.setTargetAtTime(moodCfg.cut, t, 0.8);
    } catch {}
  }

  _tick() {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    this.chimeTimer -= 0.26;
    if (this.chimeTimer <= 0) {
      this.chimeTimer = 2.6 + Math.random() * 4.8;
      const notes = CHIMES[this.mood] || CHIMES.title;
      const f = notes[Math.floor(Math.random() * notes.length)];
      this._chime(f, 0.035 + Math.random() * 0.025, 1.6 + Math.random() * 1.2);
      if (Math.random() < 0.32) this._chime(f * 1.5, 0.018, 1.2, 0.35);
    }
  }

  _chime(freq, gain = 0.04, dur = 1.6, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.01;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.master);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  _tone({ freq = 440, to = null, dur = 0.2, type = 'sine', gain = 0.08, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _noise({ dur = 0.2, gain = 0.08, type = 'bandpass', freq = 800, to = null, q = 1, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer(Math.max(0.3, dur + 0.1));
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.08);
  }

  play(name) {
    if (!this.ctx || !this.enabled) return;
    if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch {} }
    switch (name) {
      case 'jump': this._tone({ freq: 280, to: 520, dur: 0.13, type: 'triangle', gain: 0.075 }); break;
      case 'doubleJump': this._tone({ freq: 520, to: 900, dur: 0.18, type: 'triangle', gain: 0.065 }); this._tone({ freq: 1040, dur: 0.16, gain: 0.025, delay: 0.03 }); break;
      case 'dash': this._noise({ dur: 0.2, gain: 0.09, freq: 1100, to: 240, q: 0.8 }); break;
      case 'land': this._tone({ freq: 120, to: 52, dur: 0.13, type: 'sine', gain: 0.12 }); this._noise({ dur: 0.1, gain: 0.035, type: 'lowpass', freq: 380 }); break;
      case 'wallStart': this._noise({ dur: 0.14, gain: 0.055, type: 'bandpass', freq: 1500, to: 900, q: 1.4 }); break;
      case 'wallJump': this._tone({ freq: 380, to: 760, dur: 0.16, type: 'triangle', gain: 0.07 }); break;
      case 'spring': this._tone({ freq: 220, to: 700, dur: 0.32, type: 'sine', gain: 0.1 }); this._tone({ freq: 440, to: 1200, dur: 0.3, gain: 0.035, delay: 0.04 }); break;
      case 'swingStart': this._noise({ dur: 0.26, gain: 0.06, freq: 500, to: 1400, q: 1.2 }); break;
      case 'swingRelease': this._noise({ dur: 0.24, gain: 0.075, freq: 700, to: 1900, q: 0.9 }); this._tone({ freq: 500, to: 900, dur: 0.2, gain: 0.045 }); break;
      case 'dew':
      case 'echo': {
        const base = name === 'echo' ? 329.63 : 880;
        this._chime(base, name === 'echo' ? 0.07 : 0.06, name === 'echo' ? 2.4 : 0.9);
        if (name === 'dew') this._chime(base * 1.5, 0.035, 0.7, 0.06);
        if (name === 'echo') { this._chime(164.81, 0.055, 3.0, 0.12); this._chime(493.88, 0.03, 2.2, 0.25); }
        break;
      }
      case 'checkpoint': [523.25, 659.25, 783.99].forEach((f, i) => this._chime(f, 0.055, 1.0, i * 0.08)); break;
      case 'finish': [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this._chime(f, 0.065, 1.8, i * 0.11)); this._noise({ dur: 0.9, gain: 0.03, freq: 2200, q: 0.5 }); break;
      case 'fall': this._noise({ dur: 0.36, gain: 0.13, type: 'lowpass', freq: 900, to: 150, q: 0.4 }); this._tone({ freq: 180, to: 70, dur: 0.3, gain: 0.055 }); break;
      case 'splash': this._noise({ dur: 0.28, gain: 0.09, type: 'lowpass', freq: 1300, to: 250, q: 0.5 }); break;
      case 'start': this._chime(440, 0.05, 1.2); this._chime(659.25, 0.04, 1.3, 0.12); break;
      case 'finishLocked': this._tone({ freq: 240, to: 190, dur: 0.18, type: 'triangle', gain: 0.05 }); break;
      case 'ui': this._tone({ freq: 620, dur: 0.055, type: 'sine', gain: 0.03 }); break;
      case 'uiOpen': this._tone({ freq: 420, to: 620, dur: 0.12, type: 'sine', gain: 0.035 }); break;
      case 'uiClose': this._tone({ freq: 520, to: 340, dur: 0.1, type: 'sine', gain: 0.03 }); break;
      case 'choice': this._chime(392, 0.05, 1.3); this._chime(587.33, 0.04, 1.2, 0.14); break;
      case 'dawn': [261.63, 329.63, 392, 523.25, 659.25].forEach((f, i) => this._chime(f, 0.055, 2.4, i * 0.16)); break;
      default: break;
    }
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    try { this.ctx?.close?.(); } catch {}
    this.ctx = null;
  }
}

export default Soundscape;
