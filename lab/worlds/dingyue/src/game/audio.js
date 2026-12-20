// 纯 WebAudio 合成声景：没有音频文件，没有第三方依赖。
// 浏览器自动播放策略要求首次用户手势后才能出声；失败时全部静默，不影响游戏。
export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;
  let ambient = null;
  let ambientStarted = false;
  let noiseBuffer = null;

  function ensure() {
    if (!enabled) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.34;
        master.connect(ctx.destination);
        // 1.2s 衰减小噪声，供击打/继电器声使用
        noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.2), ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch { return null; }
  }

  function osc(freq, dur, { type = 'sine', gain = 0.08, when = 0, slide = 0, attack = 0.005, release = 0.04 } = {}) {
    const c = ensure(); if (!c) return;
    try {
      const t0 = c.currentTime + Math.max(0, when);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + release);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + release + 0.03);
    } catch { /* ignore */ }
  }

  function noise(dur, { gain = 0.05, when = 0, freq = 1200, q = 0.8, type = 'bandpass' } = {}) {
    const c = ensure(); if (!c || !noiseBuffer) return;
    try {
      const t0 = c.currentTime + Math.max(0, when);
      const src = c.createBufferSource(); src.buffer = noiseBuffer;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.05);
    } catch { /* ignore */ }
  }

  function setEnabled(v) {
    enabled = !!v;
    if (master && ctx) {
      try { master.gain.setTargetAtTime(enabled ? 0.34 : 0, ctx.currentTime, 0.03); } catch { /* ignore */ }
    }
    if (enabled && ctx) ensure();
    if (!enabled) stopAmbient();
  }

  function startAmbient() {
    if (ambientStarted || !enabled) return;
    const c = ensure(); if (!c) return;
    try {
      const g = c.createGain(); g.gain.value = 0.0001; g.connect(master);
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 47;
      const f1 = c.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = 170; f1.Q.value = 1.2;
      const g1 = c.createGain(); g1.gain.value = 0.08;
      o1.connect(f1); f1.connect(g1); g1.connect(g);
      const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = 94.5;
      const g2 = c.createGain(); g2.gain.value = 0.038;
      o2.connect(g2); g2.connect(g);
      const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.13;
      const lg = c.createGain(); lg.gain.value = 0.014;
      lfo.connect(lg); lg.connect(g.gain);
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.052, c.currentTime + 1.4);
      o1.start(); o2.start(); lfo.start();
      ambient = { g, nodes: [o1, o2, lfo] };
      ambientStarted = true;
    } catch { /* ignore */ }
  }

  function stopAmbient() {
    if (!ambientStarted) return;
    ambientStarted = false;
    try {
      const c = ctx; const a = ambient; ambient = null;
      if (c && a) {
        a.g.gain.cancelScheduledValues(c.currentTime);
        a.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.12);
        setTimeout(() => { try { a.nodes.forEach((n) => n.stop()); a.g.disconnect(); } catch { /* ignore */ } }, 500);
      }
    } catch { /* ignore */ }
  }

  return {
    unlock() { ensure(); if (ambientStarted && !enabled) stopAmbient(); },
    setEnabled,
    startAmbient, stopAmbient,
    click() { osc(420, 0.035, { type: 'triangle', gain: 0.045 }); noise(0.03, { gain: 0.015, freq: 1800 }); },
    select() { osc(520, 0.05, { type: 'sine', gain: 0.04, slide: 60 }); },
    place() {
      osc(92, 0.12, { type: 'sine', gain: 0.15, slide: -32 });
      noise(0.08, { gain: 0.06, freq: 460, type: 'lowpass' });
      osc(840, 0.035, { type: 'square', gain: 0.025, when: 0.02 });
    },
    belt(n = 1) {
      for (let i = 0; i < Math.min(4, Math.max(1, n)); i++) {
        osc(210 + i * 36, 0.03, { type: 'square', gain: 0.028, when: i * 0.035 });
        noise(0.025, { gain: 0.025, freq: 900 + i * 140, when: i * 0.035 });
      }
    },
    demolish() {
      noise(0.16, { gain: 0.09, freq: 320, type: 'lowpass' });
      osc(180, 0.16, { type: 'sawtooth', gain: 0.05, slide: -110 });
    },
    error() {
      osc(148, 0.11, { type: 'square', gain: 0.045 });
      osc(132, 0.13, { type: 'square', gain: 0.035, when: 0.1 });
    },
    start() {
      osc(440, 0.6, { type: 'sine', gain: 0.09 });
      osc(660, 0.7, { type: 'sine', gain: 0.055, when: 0.05 });
      osc(880, 0.7, { type: 'sine', gain: 0.035, when: 0.1 });
      noise(0.35, { gain: 0.025, freq: 1400, when: 0.05 });
    },
    finish(ok = true) {
      if (ok) {
        osc(523, 0.22, { type: 'sine', gain: 0.075 });
        osc(659, 0.24, { type: 'sine', gain: 0.065, when: 0.13 });
        osc(784, 0.55, { type: 'sine', gain: 0.07, when: 0.26 });
        noise(0.1, { gain: 0.025, freq: 2000, when: 0.25 });
      } else {
        osc(330, 0.26, { type: 'triangle', gain: 0.07 });
        osc(247, 0.36, { type: 'triangle', gain: 0.06, when: 0.18 });
        noise(0.16, { gain: 0.03, freq: 500, type: 'lowpass', when: 0.12 });
      }
    },
    ending() {
      osc(392, 0.5, { type: 'sine', gain: 0.06 });
      osc(523, 0.6, { type: 'sine', gain: 0.045, when: 0.2 });
      osc(659, 0.8, { type: 'sine', gain: 0.035, when: 0.45 });
      noise(0.5, { gain: 0.018, freq: 1300, when: 0.3 });
    },
    dispose() { stopAmbient(); try { if (ctx) ctx.close(); } catch { /* ignore */ } ctx = null; },
  };
}
