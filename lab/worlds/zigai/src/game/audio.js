// 程序化 WebAudio 声景：无素材、无外链。默认关闭；首次点击后启用。
// 星系低频 pad + 尘风 + UI 短音 / 施工 / 警报 / 终局。

const PREF_KEY = 'zigai-sound-v1';

export function createAudio() {
  let ctx = null;
  let master = null;
  let ambienceGain = null;
  let nodes = [];
  let enabled = false;
  let mood = 'title';
  let disposed = false;
  let noiseSource = null;
  let pending = false;

  function loadPref() {
    try { return localStorage.getItem(PREF_KEY) === '1'; } catch { return false; }
  }
  function savePref(v) {
    try { localStorage.setItem(PREF_KEY, v ? '1' : '0'); } catch { /* ignore */ }
  }

  function build() {
    if (ctx || disposed) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);
    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0.55;
    ambienceGain.connect(master);

    // 低频 pad：两个略微失谐的三角波 + 一个很轻的五度
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass'; padFilter.frequency.value = 240; padFilter.Q.value = 0.7;
    padFilter.connect(ambienceGain);
    const padGain = ctx.createGain(); padGain.gain.value = 0.055;
    padGain.connect(padFilter);
    const freqs = mood === 'ending' ? [55, 82.4, 110] : mood === 'game' ? [49, 73.42, 98] : [43.65, 65.4, 87.3];
    for (const [i, f] of freqs.entries()) {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = i === 0 ? 0.5 : 0.22;
      // 慢速呼吸 LFO
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.023;
      const lg = ctx.createGain(); lg.gain.value = i === 0 ? 0.18 : 0.1;
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
      o.connect(g); g.connect(padGain); o.start();
      nodes.push(o, lfo);
    }
    // 尘风：带通白噪
    try {
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      noiseSource = ctx.createBufferSource(); noiseSource.buffer = buf; noiseSource.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 380; nf.Q.value = 0.55;
      const ng = ctx.createGain(); ng.gain.value = 0.09;
      const nlfo = ctx.createOscillator(); nlfo.frequency.value = 0.07;
      const nlg = ctx.createGain(); nlg.gain.value = 0.04;
      nlfo.connect(nlg); nlg.connect(ng.gain); nlfo.start();
      noiseSource.connect(nf); nf.connect(ng); ng.connect(ambienceGain); noiseSource.start();
      nodes.push(nlfo, noiseSource);
    } catch { /* no noise is okay */ }
    return ctx;
  }

  function tone(freq, dur = 0.08, type = 'sine', gain = 0.05, slideTo = null, delay = 0) {
    if (!ctx || !enabled) return;
    try {
      const t0 = ctx.currentTime + delay;
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.015, dur / 3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.03);
    } catch { /* ignore */ }
  }

  async function enable() {
    if (disposed) return false;
    if (pending) return enabled;
    pending = true;
    try {
      build();
      if (!ctx) return false;
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      enabled = true;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(0.55, ctx.currentTime + 0.9);
      savePref(true);
      play('enable');
    } catch { enabled = false; }
    pending = false;
    return enabled;
  }

  function disable() {
    enabled = false;
    savePref(false);
    try {
      if (ctx && master) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      }
    } catch { /* ignore */ }
  }

  async function toggle() {
    if (enabled) { disable(); return false; }
    return enable();
  }

  function setMood(m) {
    mood = m || 'title';
    // 只做轻量处理：已启用时用一次低声部提示切换，不重建图表。
    if (enabled) tone(mood === 'ending' ? 110 : 98, 1.6, 'sine', 0.018);
  }

  function play(kind) {
    if (!enabled || !ctx) return;
    switch (kind) {
      case 'enable': tone(392, 0.22, 'sine', 0.045, 587); tone(587, 0.36, 'sine', 0.025, 784, 0.12); break;
      case 'click': tone(520, 0.045, 'triangle', 0.02); break;
      case 'select': tone(660, 0.055, 'triangle', 0.02); break;
      case 'deny': tone(140, 0.12, 'sawtooth', 0.022, 95); break;
      case 'build': tone(330, 0.09, 'triangle', 0.03, 440); break;
      case 'done': tone(523, 0.12, 'sine', 0.03); tone(659, 0.18, 'sine', 0.025, 784, 0.09); break;
      case 'event': tone(196, 0.55, 'sine', 0.045, 146); tone(294, 0.7, 'sine', 0.025, 220, 0.1); break;
      case 'coin': tone(880, 0.06, 'square', 0.014); tone(1175, 0.12, 'square', 0.012, null, 0.05); break;
      case 'alert': tone(110, 0.22, 'sawtooth', 0.035, 82); tone(110, 0.22, 'sawtooth', 0.035, 82, 0.28); break;
      case 'end': tone(147, 1.4, 'sine', 0.05, 220); tone(220, 1.8, 'sine', 0.035, 294, 0.35); tone(330, 2.2, 'sine', 0.025, 440, 0.7); break;
      default: tone(440, 0.05, 'sine', 0.018);
    }
  }

  function dispose() {
    disposed = true; enabled = false;
    try { for (const n of nodes) { try { n.stop(); } catch { /* ignore */ } } } catch { /* ignore */ }
    nodes = [];
    try { if (ctx) ctx.close(); } catch { /* ignore */ }
    ctx = null;
  }

  return {
    get enabled() { return enabled; },
    get preferred() { return loadPref(); },
    enable, disable, toggle, play, setMood, dispose,
    resumeIfPreferred() { if (loadPref()) return enable(); return Promise.resolve(false); },
  };
}
