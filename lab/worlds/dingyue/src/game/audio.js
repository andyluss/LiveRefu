// 纯 WebAudio 合成声景：没有音频文件，没有第三方依赖。
// 浏览器自动播放策略要求首次用户手势后才能出声；失败时全部静默，不影响游戏。
//
// 电平设计（2026-12-20 修复“听不见”）：
// - 旧版 master 0.34，音效/环境声的 gain 又只有 0.018–0.15，环境底噪实测 RMS ≈ −62 dBFS，
//   且几乎全是 47 Hz 低频，笔记本扬声器基本放不出来。
// - 现在 master 0.9；SFX 走 2.4× 子总线；环境声走 1.8× 子总线并提高包络，
//   另加 500 Hz 左右的气流噪声与 141 Hz 机柜嗡声，让低音量扬声器也能听见；
//   末端轻压缩器防止多声部叠加削波。实际电平可用 measure() 读取（QA / 调试）。
const MASTER_GAIN = 0.9;
const SFX_GAIN = 2.4;
const AMBIENT_GAIN = 1.8;

export function createAudio() {
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let ambientBus = null;
  let analyser = null;
  let enabled = true;
  let ambient = null;
  let ambientStarted = false;
  let noiseBuffer = null;
  let ambientNoise = null;

  // 首尾交叉淡化的循环噪声：避免 1.2s 循环接缝处出现“咔哒”
  function makeLoopNoise(c, seconds = 2.0, fade = 0.3) {
    const sr = c.sampleRate;
    const len = Math.floor(sr * seconds);
    const n = Math.floor(sr * fade);
    const raw = new Float32Array(len + n);
    for (let i = 0; i < raw.length; i++) raw[i] = Math.random() * 2 - 1;
    const data = new Float32Array(len);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      data[i] = raw[i] * t + raw[len + i] * (1 - t);
    }
    for (let i = n; i < len; i++) data[i] = raw[i];
    const buf = c.createBuffer(1, len, sr);
    buf.getChannelData(0).set(data);
    return buf;
  }

  function ensure() {
    if (!enabled) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = MASTER_GAIN;
        // 末端轻压缩：环境声在阈值以下不受影响，多声部叠加时才压一下。
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0;
        master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
        sfxBus = ctx.createGain();
        sfxBus.gain.value = SFX_GAIN;
        sfxBus.connect(master);
        ambientBus = ctx.createGain();
        ambientBus.gain.value = AMBIENT_GAIN;
        ambientBus.connect(master);
        // 1.2s 衰减小噪声，供击打 / 继电器声使用
        noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.2), ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        ambientNoise = makeLoopNoise(ctx, 2.0, 0.35);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch { return null; }
  }

  function osc(freq, dur, { type = 'sine', gain = 0.08, when = 0, slide = 0, attack = 0.005, release = 0.04 } = {}) {
    const c = ensure(); if (!c) return;
    const out = sfxBus || master; if (!out) return;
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
      o.connect(g); g.connect(out);
      o.start(t0); o.stop(t0 + dur + release + 0.03);
    } catch { /* ignore */ }
  }

  function noise(dur, { gain = 0.05, when = 0, freq = 1200, q = 0.8, type = 'bandpass' } = {}) {
    const c = ensure(); if (!c || !noiseBuffer) return;
    const out = sfxBus || master; if (!out) return;
    try {
      const t0 = c.currentTime + Math.max(0, when);
      const src = c.createBufferSource(); src.buffer = noiseBuffer;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(t0); src.stop(t0 + dur + 0.05);
    } catch { /* ignore */ }
  }

  function setEnabled(v) {
    enabled = !!v;
    if (master && ctx) {
      try { master.gain.setTargetAtTime(enabled ? MASTER_GAIN : 0, ctx.currentTime, 0.03); } catch { /* ignore */ }
    }
    if (enabled && ctx) ensure();
    if (!enabled) stopAmbient();
  }

  function startAmbient() {
    if (ambientStarted || !enabled) return;
    const c = ensure(); if (!c) return;
    const out = ambientBus || master; if (!out) return;
    try {
      const g = c.createGain(); g.gain.value = 0.0001; g.connect(out);
      const nodes = [];
      // 低频机组：47 Hz 锯齿 + 94.5 Hz 正弦 + 141 Hz 三角（加一点中频，笔记本喇叭才听得到）
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 47;
      const f1 = c.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = 205; f1.Q.value = 1.1;
      const g1 = c.createGain(); g1.gain.value = 0.075;
      o1.connect(f1); f1.connect(g1); g1.connect(g);
      const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = 94.5;
      const g2 = c.createGain(); g2.gain.value = 0.032;
      o2.connect(g2); g2.connect(g);
      const o3 = c.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 141.5;
      const g3 = c.createGain(); g3.gain.value = 0.011;
      o3.connect(g3); g3.connect(g);
      // 通风气流：带通噪声（约 520 Hz），是可听的环境主体
      const air = c.createBufferSource(); air.buffer = ambientNoise || noiseBuffer; air.loop = true;
      const af = c.createBiquadFilter(); af.type = 'bandpass'; af.frequency.value = 520; af.Q.value = 0.55;
      const ag = c.createGain(); ag.gain.value = 0.11;
      air.connect(af); af.connect(ag); ag.connect(g);
      // 极轻的高频气息，补一点“机器在呼吸”的质感
      const air2 = c.createBufferSource(); air2.buffer = ambientNoise || noiseBuffer; air2.loop = true; air2.playbackRate.value = 1.3;
      const af2 = c.createBiquadFilter(); af2.type = 'bandpass'; af2.frequency.value = 1500; af2.Q.value = 0.7;
      const ag2 = c.createGain(); ag2.gain.value = 0.022;
      air2.connect(af2); af2.connect(ag2); ag2.connect(g);
      // 0.11 Hz 的缓慢呼吸（±约 15%）
      const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.11;
      const lg = c.createGain(); lg.gain.value = 0.058;
      lfo.connect(lg); lg.connect(g.gain);
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 1.4);
      for (const n of [o1, o2, o3, lfo, air, air2]) { n.start(); nodes.push(n); }
      ambient = { g, nodes };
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

  /**
   * 读取一段真实输出电平（只读诊断：QA 断言“听得见”，也便于以后调音）。
   * 返回 RMS / 峰值 / 上下文状态 / 主增益；单位是 WebAudio 的 −1..1 振幅（1 ≈ 0 dBFS）。
   */
  async function measure(ms = 400) {
    const dur = Math.max(80, Math.min(2000, Number(ms) || 400));
    const c = ensure();
    if (!c || !analyser) return { enabled, ambient: ambientStarted, state: c?.state || 'none', rms: 0, peak: 0, samples: 0, duration: 0, master: master?.gain.value ?? 0 };
    if (c.state === 'suspended') { try { await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]); } catch { /* ignore */ } }
    if (c.state !== 'running') return { enabled, ambient: ambientStarted, state: c.state, rms: 0, peak: 0, samples: 0, duration: 0, master: master?.gain.value ?? 0 };
    const buf = new Float32Array(analyser.fftSize);
    const t0 = performance.now();
    let peak = 0, sum = 0, samples = 0;
    await new Promise((resolve) => {
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) { const v = buf[i]; const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; samples++; }
        if (performance.now() - t0 < dur) setTimeout(tick, 20); else resolve();
      };
      tick();
    });
    return { enabled, ambient: ambientStarted, state: c.state, rms: +Math.sqrt(sum / Math.max(1, samples)).toFixed(5), peak: +peak.toFixed(5), samples, duration: dur, master: +(master?.gain.value ?? 0).toFixed(3) };
  }

  return {
    unlock() { ensure(); if (ambientStarted && !enabled) stopAmbient(); },
    setEnabled,
    startAmbient, stopAmbient,
    measure,
    click() { osc(420, 0.045, { type: 'triangle', gain: 0.13 }); noise(0.03, { gain: 0.028, freq: 1800 }); },
    select() { osc(520, 0.07, { type: 'sine', gain: 0.12, slide: 60 }); },
    place() {
      osc(92, 0.12, { type: 'sine', gain: 0.17, slide: -32 });
      noise(0.08, { gain: 0.06, freq: 460, type: 'lowpass' });
      osc(840, 0.035, { type: 'square', gain: 0.03, when: 0.02 });
    },
    belt(n = 1) {
      for (let i = 0; i < Math.min(4, Math.max(1, n)); i++) {
        osc(210 + i * 36, 0.03, { type: 'square', gain: 0.055, when: i * 0.035 });
        noise(0.025, { gain: 0.028, freq: 900 + i * 140, when: i * 0.035 });
      }
    },
    demolish() {
      noise(0.16, { gain: 0.09, freq: 320, type: 'lowpass' });
      osc(180, 0.16, { type: 'sawtooth', gain: 0.06, slide: -110 });
    },
    error() {
      osc(148, 0.11, { type: 'square', gain: 0.1 });
      osc(132, 0.13, { type: 'square', gain: 0.07, when: 0.1 });
    },
    start() {
      osc(440, 0.6, { type: 'sine', gain: 0.11 });
      osc(660, 0.7, { type: 'sine', gain: 0.07, when: 0.05 });
      osc(880, 0.7, { type: 'sine', gain: 0.045, when: 0.1 });
      noise(0.35, { gain: 0.028, freq: 1400, when: 0.05 });
    },
    finish(ok = true) {
      if (ok) {
        osc(523, 0.22, { type: 'sine', gain: 0.09 });
        osc(659, 0.24, { type: 'sine', gain: 0.075, when: 0.13 });
        osc(784, 0.55, { type: 'sine', gain: 0.08, when: 0.26 });
        noise(0.1, { gain: 0.028, freq: 2000, when: 0.25 });
      } else {
        osc(330, 0.26, { type: 'triangle', gain: 0.085 });
        osc(247, 0.36, { type: 'triangle', gain: 0.07, when: 0.18 });
        noise(0.16, { gain: 0.034, freq: 500, type: 'lowpass', when: 0.12 });
      }
    },
    ending() {
      osc(392, 0.5, { type: 'sine', gain: 0.075 });
      osc(523, 0.6, { type: 'sine', gain: 0.055, when: 0.2 });
      osc(659, 0.8, { type: 'sine', gain: 0.042, when: 0.45 });
      noise(0.5, { gain: 0.022, freq: 1300, when: 0.3 });
    },
    dispose() { stopAmbient(); try { if (ctx) ctx.close(); } catch { /* ignore */ } ctx = null; master = null; sfxBus = null; ambientBus = null; analyser = null; },
  };
}
