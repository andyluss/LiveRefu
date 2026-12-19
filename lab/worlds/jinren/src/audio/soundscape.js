/**
 * 《金稔纪 · 万穗长明》 · 程序化声景
 * ---------------------------------------------------------------------------
 * 纯 WebAudio 合成：不加载音频文件、不发网络请求。
 * 模块加载时不创建 AudioContext；只有 enable()（用户手势内）才创建 / 唤醒。
 * 接口与行为约定见 docs/build-contract.md §3。
 *   mood：title / farm / event / ending / none
 *   weather：src/content/world.js 的 WEATHER 键或 null
 *   sfx：SOUND_NAMES 中 12 个名字（<1s，bell 稍长）
 */

export const SOUND_NAMES = [
  'click', 'sow', 'water', 'tend', 'harvest', 'coin',
  'heart', 'event', 'bell', 'confirm', 'error', 'page',
];
export const MOOD_NAMES = ['title', 'farm', 'event', 'ending', 'none'];
export const WEATHER_KEYS = [
  'warmSun', 'drizzle', 'softSun', 'dryWind', 'cloudy',
  'nightRain', 'golden', 'coolRain', 'firstFrost', 'lightSnow',
];

const MASTER = 0.26;       // 主增益（契约建议 0.18–0.32）
const TAU = 0.8;           // 氛围交叉过渡时间常数（秒）
const SUSPEND_DELAY = 160; // disable() 淡出后再 suspend 的延时（毫秒）
const PAD_WEIGHTS = [0.22, 0.19, 0.15, 0.13, 0.11, 0.09, 0.07, 0.04];

/* 每档氛围的基础配比；天气系数再乘到 wind / wheat / rain 上。
 * cut 是 pad 低通截止；chord 是 8 个 pad 声部的频率（D 宫五声，event 压低）。 */
const MOODS = {
  title:  { pad: 0.46, wind: 0.32, wheat: 0.06, rain: 0.10, cut: 820,  chord: [73.42, 110.00, 146.83, 164.81, 185.00, 220.00, 246.94, 293.66] },
  farm:   { pad: 0.17, wind: 0.46, wheat: 0.13, rain: 0.20, cut: 900,  chord: [110.00, 164.81, 220.00, 246.94, 277.18, 329.63, 369.99, 440.00] },
  event:  { pad: 0.32, wind: 0.05, wheat: 0.01, rain: 0.06, cut: 560,  chord: [73.42, 110.00, 146.83, 174.61, 220.00, 261.63, 293.66, 349.23] },
  ending: { pad: 0.56, wind: 0.20, wheat: 0.07, rain: 0.10, cut: 1120, chord: [73.42, 110.00, 146.83, 185.00, 220.00, 246.94, 293.66, 369.99] },
  none:   { pad: 0,    wind: 0,    wheat: 0,    rain: 0,    cut: 860,  chord: null },
};

/* 与 world.js 的 WEATHER 一一对应：风 / 麦浪 / 雨的乘数。
 * dryWind 风声更明显；firstFrost / lightSnow 更安静；雨类加雨声。 */
const WEATHER_FX = {
  warmSun:    { wind: 1.00, wheat: 1.05, rain: 0.00 },
  drizzle:    { wind: 0.80, wheat: 0.80, rain: 0.55 },
  softSun:    { wind: 0.90, wheat: 1.00, rain: 0.00 },
  dryWind:    { wind: 1.70, wheat: 1.30, rain: 0.00 },
  cloudy:     { wind: 0.85, wheat: 0.85, rain: 0.00 },
  nightRain:  { wind: 0.75, wheat: 0.60, rain: 1.00 },
  golden:     { wind: 0.90, wheat: 1.25, rain: 0.00 },
  coolRain:   { wind: 0.85, wheat: 0.60, rain: 0.85 },
  firstFrost: { wind: 0.55, wheat: 0.35, rain: 0.00 },
  lightSnow:  { wind: 0.60, wheat: 0.20, rain: 0.18 },
};
const CALM = { wind: 1, wheat: 1, rain: 0 };

export function createSoundscape() {
  let ctx = null, doc = null, noiseBuf = null;
  let enabled = false, disposed = false, mood = 'title', weather = null;

  // 总线与氛围层（build() 里创建）
  let master, gate, ambience, sfxBus, ornamentBus;
  let padFilter, padGain, windGain, windMod, windFreqMod, wheatGain, wheatMod, rainGain, rainMod;
  const padOscs = [];

  // 定时器 / 监听器
  let tickTimer = null, nextOrnament = 0, suspendTimer = null, visHandler = null;
  const pageHidden = () => !!doc && doc.visibilityState === 'hidden';

  // 建图小工具：所有节点都挂在当前 ctx 上
  const gain = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const osc = (type, freq) => { const n = ctx.createOscillator(); n.type = type; n.frequency.value = freq; return n; };
  const filter = (type, freq, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = q; return n; };
  const chain = (...ns) => { for (let i = 0; i + 1 < ns.length; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; };
  // 慢 LFO → gain(depth) → AudioParam；返回 depth 以便 applyMix 调深度
  const lfo = (freq, depth, param) => { const o = osc('sine', freq), d = gain(depth); chain(o, d, param); o.start(); return d; };
  const noiseSource = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; };
  /* 1. 建图：一次建好，之后只改 AudioParam（setTargetAtTime 平滑过渡） */
  function build() {
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (typeof AC !== 'function') return false;
      ctx = new AC();
      doc = typeof document !== 'undefined' ? document : null;

      master = gain(MASTER); chain(master, ctx.destination);
      gate = gain(0); chain(gate, master);
      ambience = gain(1); chain(ambience, gate);
      sfxBus = gain(1.5); chain(sfxBus, gate); // 短音效支路略抬高：峰值约 -24 dBFS，压得住氛围又不刺耳
      ornamentBus = gain(0); chain(ornamentBus, gate);

      // 3 秒白噪循环：风、麦浪、雨共用
      const sr = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, Math.floor(sr * 3), sr);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      // pad：8 个声部（低音正弦 + 三角）过低通，每声部一条慢呼吸
      padFilter = filter('lowpass', MOODS.title.cut, 0.4);
      padGain = gain(0); chain(padFilter, padGain, ambience);
      PAD_WEIGHTS.forEach((w, i) => {
        const o = osc(i < 2 ? 'sine' : 'triangle', MOODS.title.chord[i]);
        o.detune.value = i % 2 ? 4 : -4;
        const g = gain(w);
        chain(o, g, padFilter);
        lfo(0.05 + i * 0.013, w * 0.35, g.gain);
        o.start();
        padOscs.push(o);
      });

      // 风：带通白噪 + 慢阵风（增益 / 中心频率都被 LFO 轻推）
      const windBP = filter('bandpass', 430, 0.55);
      windGain = gain(0);
      chain(noiseSource(), filter('highpass', 90), windBP, windGain, ambience);
      windMod = lfo(0.085, 0, windGain.gain);
      windFreqMod = lfo(0.043, 0, windBP.frequency);

      // 麦浪 / 草叶：高频白噪 + 慢起伏
      wheatGain = gain(0);
      chain(noiseSource(), filter('highpass', 1800), filter('lowpass', 7000), wheatGain, ambience);
      wheatMod = lfo(0.16, 0, wheatGain.gain);

      // 雨：高通白噪，细密；雨量 = mood.rain × weather.rain
      rainGain = gain(0);
      chain(noiseSource(), filter('highpass', 1600), filter('lowpass', 6500), rainGain, ambience);
      rainMod = lfo(0.13, 0, rainGain.gain);
      return true;
    } catch (err) {
      try { if (ctx) ctx.close(); } catch (e) { /* 静默降级 */ }
      ctx = null; padOscs.length = 0;
      return false;
    }
  }

  /** 把当前 mood / weather 的配比以平滑曲线写到各层。 */
  function applyMix() {
    if (!ctx) return;
    const m = MOODS[mood], w = weather ? WEATHER_FX[weather] : CALM, t = ctx.currentTime;
    const wind = m.wind * w.wind, wheat = m.wheat * w.wheat, rain = m.rain * w.rain;
    const fade = mood === 'none' ? 0.45 : TAU; // 静场收得快一点，但仍平滑
    const set = (param, v) => param.setTargetAtTime(v, t, fade);
    set(padGain.gain, m.pad); set(padFilter.frequency, m.cut);
    set(windGain.gain, wind); set(windMod.gain, wind * 0.42); set(windFreqMod.gain, Math.min(160, wind * 260));
    set(wheatGain.gain, wheat); set(wheatMod.gain, wheat * 0.65);
    set(rainGain.gain, rain); set(rainMod.gain, rain * 0.22);
    ornamentBus.gain.setTargetAtTime(mood === 'none' ? 0 : 1, t, 0.25);
    if (m.chord) padOscs.forEach((o, i) => o.frequency.setTargetAtTime(m.chord[i], t, 0.55));
  }
  /* 2. 合成小件：包络都从 0.0001 起落，所有增益走渐变，避免爆音 */
  function tone(type, f0, t, dur, peak, opts = {}) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur * 0.9);
    if (opts.detune) o.detune.value = opts.detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + (opts.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let tail = o;
    if (opts.lp) { tail = filter('lowpass', opts.lp); o.connect(tail); }
    chain(tail, g, opts.bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(t, dur, peak, opts = {}) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type || 'bandpass';
    f.frequency.setValueAtTime(opts.f0 || 1200, t);
    if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    f.Q.value = opts.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + (opts.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    chain(s, f, g, opts.bus || sfxBus);
    s.start(t, Math.random() * 2.4);
    s.stop(t + dur + 0.04);
  }

  const CHIME_RATIOS = [1, 2, 2.76, 4.07, 5.4, 6.7];
  const CHIME_AMPS = [1, 0.32, 0.16, 0.07, 0.035, 0.02];

  /** 钟 / 风铃：非谐泛音 + 快起缓落。默认走短音效总线。 */
  function chime(freq, t, dur = 1.2, peak = 0.08, bus = sfxBus, ratios = CHIME_RATIOS) {
    ratios.forEach((r, i) => {
      const o = osc('sine', freq * r);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * (CHIME_AMPS[i] ?? 0.02), t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1 - i * 0.12));
      chain(o, g, bus);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  /** 拨弦：三角波主体 + 轻二倍音 + 一点拨片噪声。 */
  function pluck(freq, t, dur = 0.5, peak = 0.14, bus = sfxBus) {
    tone('triangle', freq, t, dur, peak, { attack: 0.003, lp: 2600, bus });
    tone('sine', freq * 2, t, dur * 0.5, peak * 0.22, { attack: 0.002, bus });
    noise(t, 0.02, peak * 0.16, { type: 'bandpass', f0: 2600, q: 1.5, attack: 0.001, bus });
  }

  /** 木鱼：短促、音高微降的木质「笃」。 */
  function woodblock(t, peak = 0.2, bus = sfxBus) {
    tone('sine', 370, t, 0.12, peak, { to: 250, attack: 0.002, bus });
    noise(t, 0.022, peak * 0.3, { type: 'bandpass', f0: 1400, q: 1.4, attack: 0.001, bus });
  }

  /** 偶发鸟鸣：两到四声短促的上滑音。 */
  function birdChirp(t) {
    const n = 2 + ((Math.random() * 3) | 0), base = 1900 + Math.random() * 900;
    for (let i = 0; i < n; i++) {
      const s = t + i * (0.085 + Math.random() * 0.035), f = base * (0.88 + Math.random() * 0.3);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f, s);
      o.frequency.exponentialRampToValueAtTime(f * 1.45, s + 0.045);
      o.frequency.exponentialRampToValueAtTime(f * 1.12, s + 0.085);
      const g = gain(0);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.07 + Math.random() * 0.025, s + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.09);
      chain(o, g, ornamentBus);
      o.start(s); o.stop(s + 0.12);
    }
  }
  /* 3. 氛围点缀：风铃、鸟、木鱼 / 拨弦；由间隔计时器按当前 mood 触发 */
  function playOrnament() {
    if (!ctx || mood === 'none') return;
    const t = ctx.currentTime + 0.04;
    const rainy = weather === 'drizzle' || weather === 'nightRain' || weather === 'coolRain';
    const cold = weather === 'firstFrost' || weather === 'lightSnow';
    if (mood === 'title' || mood === 'ending') {
      const scale = mood === 'ending'
        ? [293.66, 440.00, 587.33, 659.25, 739.99, 880.00, 987.77]
        : [587.33, 659.25, 739.99, 880.00, 987.77, 1174.66];
      const count = Math.random() < 0.3 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const f = scale[(Math.random() * scale.length) | 0];
        const peak = (mood === 'ending' ? 0.075 : 0.05) * (0.7 + Math.random() * 0.6);
        chime(f, t + i * (0.2 + Math.random() * 0.25), (mood === 'ending' ? 1.9 : 1.4) + Math.random() * 0.5, peak, ornamentBus);
      }
    } else if (mood === 'farm') {
      if (!rainy && !cold && Math.random() < 0.85) birdChirp(t);
      else if (Math.random() < 0.35) chime(880 + Math.random() * 300, t, 1.2, 0.03, ornamentBus);
    } else if (mood === 'event') {
      const r = Math.random();
      if (r < 0.38) woodblock(t, 0.07, ornamentBus);
      else if (r < 0.7) pluck([146.83, 174.61, 220.00][(Math.random() * 3) | 0], t, 0.8, 0.07, ornamentBus);
      else chime([293.66, 349.23, 440.00][(Math.random() * 3) | 0], t, 1.5, 0.045, ornamentBus);
    }
  }

  function startClock() {
    if (tickTimer || !ctx) return;
    nextOrnament = ctx.currentTime + 2.2 + Math.random() * 2.2;
    tickTimer = setInterval(() => {
      if (!ctx || !enabled || disposed || ctx.state !== 'running') return;
      if (ctx.currentTime < nextOrnament) return;
      nextOrnament = ctx.currentTime + 2.6 + Math.random() * 3.4;
      try { playOrnament(); } catch (err) { /* 静默 */ }
    }, 650);
  }

  function stopClock() { if (tickTimer) clearInterval(tickTimer); tickTimer = null; }
  /* 4. 十二个短音效：种子落土、水闸、镰刀谷粒、秤砣、木鱼拨弦、铜钟…… */
  const SFX = {
    click(t) {                                   // 木扣轻点
      noise(t, 0.03, 0.10, { type: 'bandpass', f0: 1900, q: 1.4, attack: 0.001 });
      tone('sine', 860, t, 0.055, 0.15, { to: 600, attack: 0.002 });
    },
    sow(t) {                                     // 三粒种子落土 + 松土
      noise(t, 0.2, 0.09, { type: 'lowpass', f0: 520, attack: 0.02 });
      [0.03, 0.10, 0.18].forEach((d, i) => noise(t + d, 0.028, 0.13 - i * 0.025, { type: 'bandpass', f0: 1500 + i * 900, q: 2, attack: 0.001 }));
      tone('sine', 150, t + 0.2, 0.12, 0.10, { to: 92, attack: 0.003 });
    },
    water(t) {                                   // 木闸抬起，水流涌出
      tone('sine', 120, t, 0.16, 0.14, { to: 70, attack: 0.004 });
      noise(t + 0.02, 0.58, 0.20, { type: 'bandpass', f0: 480, to: 1500, q: 0.9, attack: 0.07 });
      noise(t + 0.28, 0.32, 0.08, { type: 'bandpass', f0: 1300, to: 620, q: 1.2, attack: 0.04 });
      [[0.12, 420, 660, 0.075], [0.23, 540, 820, 0.055], [0.36, 380, 560, 0.05]]
        .forEach(([d, f0, f1, p]) => tone('sine', f0, t + d, 0.09, p, { to: f1, attack: 0.006 }));
    },
    tend(t) {                                    // 两阵草叶沙沙
      noise(t, 0.32, 0.10, { type: 'highpass', f0: 2500, attack: 0.08 });
      noise(t + 0.1, 0.34, 0.08, { type: 'bandpass', f0: 2400, to: 3800, q: 0.7, attack: 0.07 });
      noise(t + 0.26, 0.2, 0.05, { type: 'highpass', f0: 3200, attack: 0.05 });
    },
    harvest(t) {                                 // 镰刀一掠 + 谷粒簌簌落下
      noise(t, 0.14, 0.16, { type: 'bandpass', f0: 3200, to: 750, q: 1.1, attack: 0.015 });
      tone('sine', 175, t + 0.03, 0.13, 0.14, { to: 104, attack: 0.003 });
      [0.16, 0.21, 0.25, 0.30, 0.35, 0.40].forEach((d, i) =>
        noise(t + d, 0.026, 0.075 - i * 0.006, { type: 'bandpass', f0: 3100 + (i % 3) * 800, q: 2.2, attack: 0.001 }));
      noise(t + 0.2, 0.3, 0.035, { type: 'highpass', f0: 3000, attack: 0.08 });
    },
    coin(t) {                                    // 秤砣一沉，两枚穗券轻碰
      tone('sine', 130, t, 0.16, 0.16, { to: 86, attack: 0.003 });
      chime(1568, t + 0.03, 0.26, 0.06, sfxBus, [1, 2.02, 3.1]);
      chime(2093, t + 0.10, 0.24, 0.045, sfxBus, [1, 2.02, 3.1]);
      noise(t, 0.025, 0.05, { type: 'highpass', f0: 3000, attack: 0.001 });
    },
    heart(t) {                                   // 木鱼一声，柔拨弦
      woodblock(t, 0.22);
      pluck(220, t + 0.16, 0.55, 0.12);
      pluck(329.63, t + 0.17, 0.5, 0.05);
    },
    event(t) {                                   // 轻鼓 + 两枚小铃
      tone('sine', 96, t, 0.36, 0.26, { to: 56, attack: 0.005 });
      noise(t, 0.12, 0.06, { type: 'lowpass', f0: 280, attack: 0.004 });
      chime(659.25, t + 0.07, 0.7, 0.075);
      chime(987.77, t + 0.24, 0.55, 0.04);
    },
    bell(t) {                                    // 铜钟：一记低钟，余音约 1.7s
      noise(t, 0.035, 0.08, { type: 'highpass', f0: 2200, attack: 0.002 });
      tone('sine', 98, t, 1.65, 0.16, { attack: 0.02 });
      chime(196, t, 1.65, 0.22, sfxBus, [1, 2.0, 2.76, 4.07, 5.4, 6.7]);
    },
    confirm(t) {                                 // 上行两音：D5 → A5
      pluck(587.33, t, 0.3, 0.14);
      pluck(880, t + 0.09, 0.42, 0.13);
      chime(1174.66, t + 0.09, 0.55, 0.025);
    },
    error(t) {                                   // 低沉两记闷响，不刺耳
      tone('sine', 146.83, t, 0.24, 0.22, { to: 98, attack: 0.004, lp: 520 });
      tone('triangle', 196, t + 0.11, 0.3, 0.16, { to: 146.83, attack: 0.004, lp: 600 });
      noise(t, 0.16, 0.045, { type: 'lowpass', f0: 320, attack: 0.004 });
    },
    page(t) {                                    // 纸页轻响
      noise(t, 0.2, 0.13, { type: 'bandpass', f0: 900, to: 2400, q: 0.7, attack: 0.03 });
      noise(t + 0.06, 0.16, 0.07, { type: 'highpass', f0: 1800, attack: 0.025 });
    },
  };

  /* 5. 生命周期 / 可见性 / 公开接口 */
  async function tryResume(c) {
    try {
      await Promise.race([
        Promise.resolve(c.resume()).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    } catch (err) { /* 静默：等下一次用户手势 */ }
  }

  function onVisibility() {
    if (!ctx || disposed) return;
    try {
      if (pageHidden()) {
        if (ctx.state === 'running') Promise.resolve(ctx.suspend()).catch(() => {});
      } else if (enabled && ctx.state !== 'running') {
        Promise.resolve(ctx.resume()).catch(() => {});
      }
    } catch (err) { /* 静默 */ }
  }

  function attachVisibility() {
    if (!doc || visHandler) return;
    visHandler = onVisibility;
    doc.addEventListener('visibilitychange', visHandler);
  }

  async function enable() {
    if (disposed) return false;
    try {
      if (!ctx) {
        if (!build()) return false;
        attachVisibility();
      }
      clearTimeout(suspendTimer); suspendTimer = null;
      enabled = true;
      gate.gain.setTargetAtTime(1, ctx.currentTime, 0.07);
      applyMix();
      startClock();
      if (ctx.state !== 'running' && !pageHidden()) await tryResume(ctx);
      return enabled;
    } catch (err) {
      enabled = false;
      return false;
    }
  }

  function disable() {
    enabled = false;
    stopClock();
    if (!ctx) return false;
    try {
      gate.gain.setTargetAtTime(0, ctx.currentTime, 0.045);
      clearTimeout(suspendTimer);
      const c = ctx;
      suspendTimer = setTimeout(() => {
        suspendTimer = null;
        try {
          if (c === ctx && !enabled && c.state === 'running') Promise.resolve(c.suspend()).catch(() => {});
        } catch (err) { /* 静默 */ }
      }, SUSPEND_DELAY);
    } catch (err) { /* 静默 */ }
    return false;
  }

  async function toggle() {
    if (disposed) return false;
    if (enabled) { disable(); return false; }
    await enable();
    return enabled;
  }

  function setMood(next) {
    if (disposed || !MOOD_NAMES.includes(next)) return;
    mood = next;
    if (!ctx) return;
    applyMix();
    if (mood !== 'none') nextOrnament = Math.min(nextOrnament || Infinity, ctx.currentTime + 0.9 + Math.random() * 1.2);
  }

  function setWeather(key) {
    if (disposed) return;
    if (key == null) weather = null;
    else if (WEATHER_KEYS.includes(key)) weather = key;
    else return;
    if (ctx) applyMix();
  }

  function play(name) {
    if (disposed || !enabled || !ctx || pageHidden()) return false;
    const fn = SFX[name];
    if (typeof fn !== 'function') return false;
    try { fn(ctx.currentTime + 0.02); return true; } catch (err) { return false; }
  }

  function dispose() {
    if (disposed) return;
    disposed = true; enabled = false;
    stopClock();
    clearTimeout(suspendTimer); suspendTimer = null;
    if (doc && visHandler) {
      try { doc.removeEventListener('visibilitychange', visHandler); } catch (err) { /* 静默 */ }
    }
    visHandler = null;
    const c = ctx; ctx = null;
    if (c) { try { Promise.resolve(c.close()).catch(() => {}); } catch (err) { /* 静默 */ } }
  }

  return {
    get enabled() { return enabled; },
    get state() {
      if (!ctx || disposed) return 'off';
      if (!enabled) return 'suspended';
      return ctx.state === 'running' ? 'running' : 'suspended';
    },
    enable, disable, toggle, setMood, setWeather, play, dispose,
  };
}
