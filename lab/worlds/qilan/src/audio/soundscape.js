/**
 * 《栖澜 · 万卷潮》· 程序化声景（src/audio/soundscape.js）
 * ---------------------------------------------------------------------------
 * 零素材、零依赖：青蓝水光 / 风 / 五声风铃 / 远处鸟鸣 / 温柔垫音，全部 WebAudio 现场合成。
 * 太阳朋克 × Frutiger Aero：低通 pad 在 1.2 kHz 下；风铃取 D 大调五声（D E F# A B）的柔和非谐
 * 泛音 + 程序卷积混响长尾；风、水与水光是同一段无缝噪声经滤波与极慢 LFO 塑形；夜里有夜虫。
 *
 * createSoundscape(options = { mood, volume, night, autoVisibility }) 返回：
 *   enable(): Promise<boolean>   只在用户手势里调用；首次才 new AudioContext，失败返回 false
 *   disable(): Promise<boolean>  淡出后 suspend（可再 enable）；toggle(): boolean；isEnabled(): boolean
 *   setMood('title'|'roam'|'idle'|'night'|'ending'): boolean —— 约 1–3 s 平滑过渡
 *   setNight(on): boolean 夜间叠加（压高频 + 夜虫，可与任意 mood 叠加）；setHidden(hidden): boolean
 *   setVolume(0–1): number；getState(): object；dispose(): Promise<boolean>（之后不可再用）
 *   click() / page() / toast() / chime('soft'|'success'|'warning'|'finale'|'curtain'): boolean
 *
 * 自动播放：模块顶层与 createSoundscape() 都不建 AudioContext、不访问 window / document；
 * 只有 enable() 才 new + await resume()。Node / SSR / 无 WebAudio 下所有方法安全 no-op。
 * 另自动监听 visibilitychange：隐藏时淡出挂起、回前台恢复；未启用时所有音效静默返回 false。
 */

export const MOODS = Object.freeze(['title', 'roam', 'idle', 'night', 'ending']);
export const CHIME_KINDS = Object.freeze(['soft', 'success', 'warning', 'finale', 'curtain']);
const VALID_MOODS = new Set(MOODS);
const VALID_CHIMES = new Set(CHIME_KINDS);

const MASTER_LEVEL = 0.2; // 契约上限 ≤0.22；再大就不安静了
const FADE_IN = 1.4;
const FADE_OUT = 0.26;
const SUSPEND_DELAY_MS = 430;
const TICK_MS = 180;
const LOOKAHEAD = 0.7;
const NIGHT_SHELF_DB = -5.5;

/** 五个 mood 的 pad 和弦（全在 D 大调及其下属 G 大调里，跨 mood 滑音不出调）。 */
const CHORDS = {
  title: [146.83, 220.0, 293.66, 369.99, 554.37, 659.25], // D3 A3 D4 F#4 C#5 E5 — Dmaj9，空灵开阔
  roam: [146.83, 220.0, 329.63, 369.99, 493.88, 587.33], // D6/9，明亮流动
  idle: [146.83, 220.0, 293.66, 369.99, 440.0, 587.33], // 开放 D，稀疏安静
  night: [73.42, 110.0, 146.83, 185.0, 220.0, 329.63], // 低八度 D，夜色垫底
  ending: [98.0, 146.83, 196.0, 246.94, 293.66, 392.0], // G2 D3 G3 B3 D4 G4，温暖渐强
};

/** pad 六声部：[波形, 幅度, 分组, 声像, 初始音分]；低 / 中 / 高三分组在 mood 里各自配平。 */
const PAD_VOICES = [
  ['sine', 0.34, 'low', -0.12, -4],
  ['triangle', 0.19, 'low', 0.14, 3],
  ['triangle', 0.22, 'mid', -0.26, -2],
  ['sine', 0.22, 'mid', 0.24, 2],
  ['sine', 0.14, 'open', -0.34, -5],
  ['triangle', 0.1, 'open', 0.36, 5],
];

/** 风铃 / 提音的 D 大调五声音阶（D E F# A B）各音区。 */
const CHIME_SETS = {
  air: [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66], // D5–D6 标题的高空风铃
  bright: [587.33, 739.99, 880.0, 987.77, 1174.66, 1479.98], // 漫游的亮铃
  warm: [293.66, 369.99, 440.0, 587.33, 739.99, 880.0], // 挂机时的暖铃
  low: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33], // 夜里低声的铃
  open: [587.33, 739.99, 880.0, 1174.66, 1318.51, 1479.98], // 结局的开阔
};

/** 钟铃非谐泛音：[倍频, 相对幅度, 时长比, 起音 s]。 */
const BELL_PARTIALS = [
  [1.0, 1.0, 1.0, 0.014],
  [1.0028, 0.3, 0.86, 0.011],
  [2.0, 0.24, 0.52, 0.008],
  [2.76, 0.1, 0.34, 0.006],
  [4.07, 0.04, 0.2, 0.004],
];

/** mood 配方：每层是相对总线增益，不是最终 dB；gap 是两次发声之间的随机秒数。 */
const MOOD_SPECS = {
  title: {
    pad: { level: 0.36, cutoff: 880, low: 0.86, mid: 0.52, open: 0.92 }, wind: { level: 0.62, cutoff: 620, q: 0.72 },
    water: { level: 0.62, shimmer: 0.52, cutoff: 660, drops: [2.8, 6.4] }, chime: { level: 0.82, gap: [3.6, 8], set: 'air', rest: 0.12, answer: 0.3 },
    bird: { level: 0.55, gap: [7.5, 16] }, cricket: { level: 0, gap: [2, 4.8] }, reverb: 0.62,
  },
  roam: {
    pad: { level: 0.4, cutoff: 1120, low: 0.78, mid: 0.92, open: 0.58 }, wind: { level: 0.52, cutoff: 700, q: 0.66 },
    water: { level: 0.86, shimmer: 0.86, cutoff: 720, drops: [1.9, 4.6] }, chime: { level: 0.72, gap: [2.4, 5.6], set: 'bright', rest: 0.08, answer: 0.28 },
    bird: { level: 0.85, gap: [4.2, 9] }, cricket: { level: 0, gap: [2, 4.8] }, reverb: 0.44,
  },
  idle: {
    pad: { level: 0.27, cutoff: 670, low: 0.86, mid: 0.42, open: 0.34 }, wind: { level: 0.52, cutoff: 500, q: 0.72 },
    water: { level: 0.44, shimmer: 0.24, cutoff: 560, drops: [4.5, 10.5] }, chime: { level: 0.62, gap: [7, 15], set: 'warm', rest: 0.3, answer: 0.16 },
    bird: { level: 0.45, gap: [14, 28] }, cricket: { level: 0, gap: [2, 4.8] }, reverb: 0.52,
  },
  night: {
    pad: { level: 0.36, cutoff: 560, low: 0.94, mid: 0.52, open: 0.16 }, wind: { level: 0.44, cutoff: 390, q: 0.74 },
    water: { level: 0.5, shimmer: 0.1, cutoff: 480, drops: [5, 11] }, chime: { level: 0.55, gap: [8, 17], set: 'low', rest: 0.25, answer: 0.12 },
    bird: { level: 0, gap: [8, 8] }, cricket: { level: 0.95, gap: [1.5, 4] }, reverb: 0.5,
  },
  ending: {
    pad: { level: 0.44, cutoff: 1180, low: 0.94, mid: 0.94, open: 0.86 }, wind: { level: 0.5, cutoff: 560, q: 0.66 },
    water: { level: 0.66, shimmer: 0.5, cutoff: 660, drops: [2.8, 6.2] }, chime: { level: 0.9, gap: [2.4, 5.6], set: 'open', rest: 0.06, answer: 0.34 },
    bird: { level: 0.6, gap: [7, 14] }, cricket: { level: 0, gap: [2, 4.8] }, reverb: 0.64,
  },
};

/** 事件反馈的固定短句：[延迟 s, 频率 Hz, 幅度, 时长 s, 声像]。 */
const CHIME_PHRASES = {
  soft: [[0, 880.0, 0.065, 3.2, 0], [0.32, 1174.66, 0.018, 2.4, 0.2]],
  success: [[0, 587.33, 0.062, 2.4, -0.15], [0.11, 739.99, 0.058, 2.6, 0.05], [0.24, 880.0, 0.062, 3.0, 0.18]],
  warning: [[0, 440.0, 0.06, 1.9, -0.1], [0.2, 369.99, 0.05, 2.3, 0.12]],
  curtain: [[0, 1174.66, 0.056, 3.4, -0.22], [0.38, 880.0, 0.058, 3.6, 0.22], [0.82, 739.99, 0.06, 3.8, -0.22],
    [1.32, 587.33, 0.062, 4.0, 0.22], [1.92, 440.0, 0.056, 4.2, -0.22], [2.6, 293.66, 0.06, 4.6, 0.22]],
};
const FINALE_NOTES = [[0.15, 293.66, 0.062], [0.5, 440.0, 0.056], [0.9, 587.33, 0.062], [1.35, 739.99, 0.056], [1.9, 880.0, 0.06], [2.5, 1174.66, 0.048]];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (a, b) => a + Math.random() * (b - a);

/** 确定性 PRNG（mulberry32）——只喂噪声 / 脉冲；听感调度仍用 Math.random。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 只在 enable() 里调用；Node / SSR 下返回 null，不抛错。 */
function getAudioContextCtor() {
  try {
    const g = typeof globalThis !== 'undefined' ? globalThis : null;
    const C = g && (g.AudioContext || g.webkitAudioContext);
    return typeof C === 'function' ? C : null;
  } catch (_) {
    return null;
  }
}

/** 6 秒立体声无缝噪声（首尾等功率交叉淡化）；风 / 水 / 水光共用，错开起点。 */
function buildNoiseBuffer(ctx, seconds, seed) {
  const sr = ctx.sampleRate || 48000;
  const n = Math.max(1, Math.floor(sr * seconds));
  const fade = Math.min(n >> 2, Math.floor(sr * 0.5));
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(seed + ch * 7919);
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = rnd() * 2 - 1;
    const out = buf.getChannelData(ch);
    out.set(raw);
    for (let i = 0; i < fade; i++) {
      const t = (i + 0.5) / fade;
      out[n - fade + i] = raw[n - fade + i] * Math.cos((t * Math.PI) / 2) + raw[i] * Math.sin((t * Math.PI) / 2);
    }
  }
  return buf;
}

/** 2.8 秒程序卷积脉冲：一阶低通噪声 × 指数衰减（Convolver 默认归一化）。 */
function buildImpulse(ctx, seconds, seed) {
  const sr = ctx.sampleRate || 48000;
  const n = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(seed + ch * 104729);
    const out = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      lp += (rnd() * 2 - 1 - lp) * 0.22;
      out[i] = lp * Math.min(1, t / 0.016) * Math.pow(1 - i / n, 2.1) * Math.exp(-t * 1.7);
    }
  }
  return buf;
}

/**
 * 创建声景控制器。调用本身不建 AudioContext、不访问浏览器全局；Node 里可安全调用。
 * options: { mood, volume(0–1), night, autoVisibility }
 */
export function createSoundscape(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  let mood = VALID_MOODS.has(opts.mood) ? opts.mood : 'title';
  let volume = Number.isFinite(Number(opts.volume)) ? clamp(Number(opts.volume), 0, 1) : 1;
  let nightFlag = !!opts.night;
  const autoVisibility = opts.autoVisibility !== false;

  /* ---- 状态 ---- */
  let ctx = null, graph = null, disposed = false, enabled = false;
  let opGen = 0, enablePromise = null, disablePromise = null, schedulerId = null;
  let hiddenExplicit = false, docHidden = false, appliedHidden = false, visibilityHandler = null;
  let endingStartedAt = 0;
  let padOscs = [];
  const endingVoices = new Set(), allNodes = new Set(), voices = new Set(), timers = new Set();
  let nextChimeAt = 0, nextBirdAt = 0, nextDropAt = 0, nextCricketAt = 0;

  const isHidden = () => hiddenExplicit || docHidden;
  const nightOn = () => nightFlag || mood === 'night';
  const live = () => !disposed && enabled && !!ctx && !!graph && ctx.state === 'running' && !isHidden();

  /* ---- 参数 / 定时 / 连线小工具 ---- */
  function holdParam(param, t) {
    if (!param) return;
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(t);
        return;
      }
    } catch (_) {}
    try {
      const v = param.value;
      param.cancelScheduledValues(t);
      param.setValueAtTime(v, t);
    } catch (_) {}
  }
  function glideParam(param, value, tc, immediate) {
    if (!param || !ctx) return;
    try {
      holdParam(param, ctx.currentTime);
      if (immediate) param.setValueAtTime(value, ctx.currentTime);
      else param.setTargetAtTime(value, ctx.currentTime, tc);
    } catch (_) {
      try { param.value = value; } catch (_) {}
    }
  }
  function rampParam(param, value, seconds) {
    if (!param || !ctx) return;
    try {
      holdParam(param, ctx.currentTime);
      param.linearRampToValueAtTime(Math.max(0.0001, value), ctx.currentTime + Math.max(0.01, seconds));
    } catch (_) {}
  }
  function later(fn, ms) {
    const id = setTimeout(() => { timers.delete(id); try { fn(); } catch (_) {} }, ms);
    timers.add(id);
    return id;
  }
  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  }
  function track(node) { if (node) allNodes.add(node); return node; }
  function gainNode(v) { const n = track(ctx.createGain()); if (v != null) n.gain.value = v; return n; }
  function oscNode(type, f) { const n = track(ctx.createOscillator()); n.type = type; if (f != null) n.frequency.value = f; return n; }
  function bqNode(type, f, q) { const n = track(ctx.createBiquadFilter()); n.type = type; if (f != null) n.frequency.value = f; if (q != null) n.Q.value = q; return n; }
  function panNode(pan) {
    if (!pan || typeof ctx.createStereoPanner !== 'function') return null;
    const p = track(ctx.createStereoPanner());
    p.pan.value = clamp(pan, -1, 1);
    return p;
  }
  /** 把一串节点前后接起来，返回最后一个（便于链式布线）。 */
  function wire(...ns) {
    for (let i = 1; i < ns.length; i++) ns[i - 1].connect(ns[i]);
    return ns[ns.length - 1];
  }
  /** 极慢 LFO → 目标 AudioParam；返回深度增益节点（mood 需要时可改深度）。 */
  function lfo(rate, depth, target) {
    const l = oscNode('sine', rate), d = gainNode(depth);
    l.connect(d); d.connect(target); l.start();
    return d;
  }
  /** 声部输出：有 pan 就过 StereoPanner，否则直连；节点记入 nodes 供回收。 */
  function outTo(node, pan, dest, nodes) {
    const p = panNode(pan || 0);
    if (p) { nodes.push(p); node.connect(p); p.connect(dest); } else node.connect(dest);
  }

  /** 登记瞬态声部：最长音结束后自动断开并移出 allNodes，长挂机不泄漏。 */
  function finishVoice(nodes, endNode) {
    const v = { nodes, dead: false, out: null };
    voices.add(v);
    for (const n of nodes) allNodes.add(n);
    if (endNode) {
      try { endNode.onended = () => releaseVoice(v); } catch (_) {}
    }
    return v;
  }
  function releaseVoice(v) {
    if (!v || v.dead) return;
    v.dead = true;
    voices.delete(v); endingVoices.delete(v);
    for (const n of v.nodes) {
      try { n.disconnect(); } catch (_) {}
      allNodes.delete(n);
    }
  }
  function fadeOutVoices(set) {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const v of set) {
      if (!v || v.dead || !v.out) continue;
      try { holdParam(v.out.gain, t); v.out.gain.setTargetAtTime(0.0001, t, 0.12); } catch (_) {}
    }
    set.clear();
  }

  /* ---- 常驻节点图：mix → HP → lowShelf → airShelf → arc → duck → master → limiter → out ---- */
  function buildGraph() {
    const g = {};
    const mix = gainNode(1), hpf = bqNode('highpass', 30, 0.6), lowShelf = bqNode('lowshelf', 120, 0);
    const airShelf = bqNode('highshelf', 3600, 0), arc = gainNode(1), duck = gainNode(1), master = gainNode(0.0001);
    lowShelf.gain.value = 1.5;
    const limiter = track(ctx.createDynamicsCompressor());
    limiter.threshold.value = -10; limiter.knee.value = 8; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.25;
    wire(mix, hpf, lowShelf, airShelf, arc, duck, master, limiter, ctx.destination);

    g.noise = buildNoiseBuffer(ctx, 6, 0x71a9c0de);
    let reverbIn = null;
    g.reverbReturn = null;
    try {
      if (typeof ctx.createConvolver === 'function') {
        const conv = track(ctx.createConvolver());
        conv.buffer = buildImpulse(ctx, 2.8, 0x0a11ab1e);
        reverbIn = gainNode(1); g.reverbReturn = gainNode(0.0001);
        wire(reverbIn, conv, g.reverbReturn, mix);
      }
    } catch (_) { reverbIn = null; g.reverbReturn = null; }
    const send = (node, amount) => { if (reverbIn) wire(node, gainNode(amount), reverbIn); };
    const noiseSrc = (offset) => { const s = track(ctx.createBufferSource()); s.buffer = g.noise; s.loop = true; s.start(0, offset); return s; };

    // 垫音：六声部 → 三分组 → 低通 → padBus
    const padBus = gainNode(1), padFilter = bqNode('lowpass', 880, 0.35), padLow = gainNode(0.86), padMid = gainNode(0.52), padOpen = gainNode(0.92);
    padBus.connect(mix); send(padBus, 0.16); padFilter.connect(padBus);
    wire(padLow, padFilter); wire(padMid, padFilter); wire(padOpen, padFilter);
    const groups = { low: padLow, mid: padMid, open: padOpen };
    const detuneLfo = oscNode('sine', 0.021), detuneDepth = gainNode(4.5);
    detuneLfo.connect(detuneDepth); detuneLfo.start();
    for (let i = 0; i < PAD_VOICES.length; i++) {
      const [type, amp, group, pan, cents] = PAD_VOICES[i];
      const o = oscNode(type, CHORDS[mood][i]);
      o.detune.value = cents; detuneDepth.connect(o.detune);
      const vg = gainNode(amp); o.connect(vg);
      const p = panNode(pan);
      if (p) wire(vg, p, groups[group]); else vg.connect(groups[group]);
      o.start(); padOscs.push(o);
    }
    lfo(0.033, 0.045, padLow.gain); lfo(0.047, 0.038, padMid.gain); lfo(0.061, 0.03, padOpen.gain);
    lfo(0.027, 70, padFilter.frequency);

    // 风：低通噪声 + 阵风 LFO + 截止摇摆
    const windBus = gainNode(1), windFilter = bqNode('lowpass', 600, 0.72), windGain = gainNode(0.85);
    windBus.connect(mix); wire(noiseSrc(0.9), windFilter, windGain, windBus);
    lfo(0.047, 0.18, windGain.gain);
    const windCut1 = lfo(0.031, 110, windFilter.frequency), windCut2 = lfo(0.083, 40, windFilter.frequency);

    // 水：带通噪声的缓慢「拍岸」+ 高一点的窄带水光
    const waterBus = gainNode(1), waterBP = bqNode('bandpass', 660, 0.85), waterLP = bqNode('lowpass', 1900, 0.4), waterGain = gainNode(0.85);
    waterBus.connect(mix); send(waterBus, 0.16); wire(noiseSrc(0.25), waterBP, waterLP, waterGain, waterBus);
    lfo(0.115, 0.2, waterGain.gain); lfo(0.043, 0.07, waterGain.gain); lfo(0.061, 70, waterBP.frequency);
    const shimmerBus = gainNode(0.5), shimmerGain = gainNode(0.28);
    shimmerBus.connect(mix); send(shimmerBus, 0.12);
    wire(noiseSrc(2.3), bqNode('highpass', 1400, 0.5), bqNode('bandpass', 2700, 1.15), shimmerGain, shimmerBus);
    lfo(0.074, 0.08, shimmerGain.gain);

    // 风铃 / 鸟鸣 / 夜虫 / UI 反馈总线
    const chimeBus = gainNode(1), chimeLP = bqNode('lowpass', 3200, 0.4);
    wire(chimeBus, chimeLP, mix); send(chimeLP, 0.55);
    const birdBus = gainNode(1), birdLP = bqNode('lowpass', 3600, 0.5);
    wire(birdBus, bqNode('highpass', 1100, 0.5), birdLP, mix); send(birdLP, 0.8);
    const cricketBus = gainNode(0); cricketBus.connect(mix); send(cricketBus, 0.08);
    const sfxBus = gainNode(0.95), sfxLP = bqNode('lowpass', 4200, 0.4);
    wire(sfxBus, sfxLP, mix); send(sfxLP, 0.32);

    Object.assign(g, {
      mix, airShelf, arc, duck, master, limiter, padBus, padFilter, padLow, padMid, padOpen,
      windBus, windFilter, windCut1, windCut2, waterBus, waterFilter: waterBP, shimmerBus,
      chimeBus, birdBus, cricketBus, sfxBus,
    });
    graph = g;
    applyMood(mood, true);
  }

  /** 把 mood（与夜旗）的目标值平滑写入常驻节点；immediate 只在挂起 / 建图时用。 */
  function applyMood(name, immediate) {
    const spec = MOOD_SPECS[name];
    if (!spec || !graph || !ctx) return;
    const set = (p, v) => glideParam(p, v, 1.1, immediate);
    const night = nightFlag || name === 'night';
    set(graph.padLow.gain, spec.pad.low); set(graph.padMid.gain, spec.pad.mid); set(graph.padOpen.gain, spec.pad.open);
    set(graph.padFilter.frequency, spec.pad.cutoff); set(graph.padBus.gain, spec.pad.level);
    set(graph.windFilter.frequency, spec.wind.cutoff); set(graph.windFilter.Q, spec.wind.q); set(graph.windBus.gain, spec.wind.level);
    set(graph.windCut1.gain, spec.wind.cutoff * 0.22); set(graph.windCut2.gain, spec.wind.cutoff * 0.08);
    set(graph.waterFilter.frequency, spec.water.cutoff); set(graph.waterBus.gain, spec.water.level);
    set(graph.shimmerBus.gain, spec.water.shimmer * (night ? 0.42 : 1));
    set(graph.chimeBus.gain, spec.chime.level * (night ? 0.85 : 1));
    set(graph.birdBus.gain, spec.bird.level);
    set(graph.cricketBus.gain, night ? (name === 'night' ? spec.cricket.level : 0.62) : 0);
    set(graph.airShelf.gain, night ? NIGHT_SHELF_DB : 0);
    set(graph.reverbReturn && graph.reverbReturn.gain, spec.reverb);
  }

  /* ---- 瞬态声部 ---- */

  /** 钟铃：非谐泛音 × 快起指数衰减；整组进入 out 增益（便于 resetEnding 淡出）。 */
  function bell(when, freq, o = {}) {
    const { amp = 0.06, dur = 3.2, pan = 0, dest = graph.sfxBus } = o;
    const nodes = [], out = gainNode(1);
    nodes.push(out); outTo(out, pan, dest, nodes);
    let last = null, lastEnd = 0;
    for (const [mul, pa, pd, atk] of BELL_PARTIALS) {
      const osc = oscNode('sine', freq * mul), env = gainNode(0.0001);
      nodes.push(osc, env);
      const end = when + Math.max(0.18, dur * pd);
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(Math.max(0.0005, amp * pa), when + atk);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      wire(osc, env, out);
      osc.start(when); osc.stop(end + 0.06);
      if (end > lastEnd) { lastEnd = end; last = osc; }
    }
    const v = finishVoice(nodes, last);
    v.out = out;
    return v;
  }

  /** 纯音：正弦 / 三角 + 快起慢落；可选滑音、声像与目标总线。 */
  function tone(when, freq, o = {}) {
    const { to = 0, dur = 0.2, type = 'sine', amp = 0.05, attack = 0.008, dest = graph.sfxBus, pan = 0 } = o;
    const osc = oscNode(type, freq), env = gainNode(0.0001), nodes = [osc, env];
    if (to) {
      osc.frequency.setValueAtTime(Math.max(20, freq), when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + (o.glide || dur * 0.72));
    }
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, amp), when + Math.min(attack, dur * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(env); outTo(env, pan, dest, nodes);
    osc.start(when); osc.stop(when + dur + 0.06);
    return finishVoice(nodes, osc);
  }

  /** 滤过的噪声点：翻页 / 轻点 / 水花。 */
  function noiseHit(when, o = {}) {
    const { dur = 0.15, amp = 0.04, type = 'bandpass', freq = 1400, q = 0.8, attack = 0.01, pan = 0, dest = graph.sfxBus, to = 0 } = o;
    const src = track(ctx.createBufferSource()); src.buffer = graph.noise; src.loop = true;
    const f = bqNode(type, freq, q), env = gainNode(0.0001), nodes = [src, f, env];
    if (to) { f.frequency.setValueAtTime(freq, when); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), when + dur * 0.9); }
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(Math.max(0.0005, amp), when + Math.min(attack, dur * 0.5));
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    wire(src, f, env); outTo(env, pan, dest, nodes);
    src.start(when, rand(0, 4.2)); src.stop(when + dur + 0.1);
    return finishVoice(nodes, src);
  }

  /** 夜虫：带脉冲包络的高频正弦经窄带通，变成「唧唧」而不是蜂鸣。 */
  function cricketChirp(when, freq, pan, pulses, amp, period) {
    const osc = oscNode('sine', freq), f = bqNode('bandpass', freq, 4.5), env = gainNode(0.0001), nodes = [osc, f, env];
    wire(osc, f, env); outTo(env, pan, graph.cricketBus, nodes);
    const end = when + (pulses - 1) * period + period * 0.68;
    env.gain.setValueAtTime(0.0001, when);
    for (let i = 0; i < pulses; i++) {
      const t0 = when + i * period;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(amp, t0 + period * 0.28);
      env.gain.linearRampToValueAtTime(0.0001, t0 + period * 0.64);
    }
    osc.frequency.setValueAtTime(freq, when); osc.frequency.linearRampToValueAtTime(freq * 1.012, end);
    osc.start(when); osc.stop(end + 0.06);
    return finishVoice(nodes, osc);
  }

  /* ---- 听感调度：每 180ms 向前看 0.7s ---- */

  function chimeGap() {
    const c = MOOD_SPECS[mood].chime;
    let g = rand(c.gap[0], c.gap[1]);
    if (Math.random() < c.rest) g += rand(2.5, 6);
    return g;
  }
  function cricketGap() {
    const c = MOOD_SPECS[mood].cricket;
    return mood === 'night' ? rand(c.gap[0], c.gap[1]) : rand(1.8, 4.6);
  }

  function scheduleChime(when) {
    const c = MOOD_SPECS[mood].chime, set = CHIME_SETS[c.set] || CHIME_SETS.air;
    const i = (Math.random() * set.length) | 0, amp = rand(0.052, 0.078), pan = rand(-0.55, 0.55);
    bell(when, set[i] * rand(0.9985, 1.0015), { amp, dur: rand(3, 4.8), pan, dest: graph.chimeBus });
    if (Math.random() < c.answer) {
      const j = (i + 2 + ((Math.random() * (set.length - 2)) | 0)) % set.length;
      bell(when + rand(0.32, 0.85), set[j], { amp: amp * rand(0.5, 0.7), dur: rand(2.4, 3.6), pan: rand(-0.6, 0.6), dest: graph.chimeBus });
    }
  }

  function scheduleBird(when) {
    const b = MOOD_SPECS[mood].bird, pan = rand(-0.75, 0.75), lvl = b.level * rand(0.75, 1), k = Math.random();
    const chirp = (dt, f0, f1, dur, amp, p) =>
      tone(when + dt, f0, { to: f1, dur, amp, attack: 0.018, glide: dur * 0.85, pan: p, dest: graph.birdBus });
    if (k < 0.4) {
      const base = rand(2300, 2800); // 两音问答
      chirp(0, base, base * 1.22, 0.12, 0.04 * lvl, pan); chirp(0.19, base * 1.08, base * 0.9, 0.16, 0.034 * lvl, pan);
    } else if (k < 0.72) {
      const base = rand(2650, 3150); // 三连轻啼
      for (let i = 0; i < 3; i++) chirp(i * 0.1, base * (i % 2 ? 0.92 : 1), base * (i % 2 ? 1.06 : 1.16), 0.075, 0.028 * lvl, pan);
    } else {
      const base = rand(2150, 2600); // 一声远啭
      chirp(0, base, base * 1.32, 0.17, 0.04 * lvl, pan); chirp(0.25, base * 1.22, base * 0.96, 0.2, 0.03 * lvl, pan + 0.12);
    }
  }

  function scheduleDrop(when) {
    const f = rand(760, 1500), amp = rand(0.05, 0.085), pan = rand(-0.7, 0.7);
    tone(when, f, { to: f * 1.9, glide: 0.055, dur: 0.3, amp, attack: 0.006, pan, dest: graph.waterBus });
    noiseHit(when, { dur: 0.035, amp: amp * 0.4, freq: 2600, q: 1, attack: 0.002, pan, dest: graph.waterBus });
  }

  function scheduleCricket(when) {
    const spots = [[4150, -0.55], [4460, 0.1], [4780, 0.62]];
    const [f, pan] = spots[(Math.random() * spots.length) | 0];
    const pulses = 3 + ((Math.random() * 3) | 0), amp = rand(0.05, 0.075), period = rand(0.038, 0.05);
    cricketChirp(when, f * rand(0.985, 1.015), pan, pulses, amp, period);
    if (Math.random() < 0.32) cricketChirp(when + rand(0.34, 0.62), f * rand(0.99, 1.02), pan + rand(-0.15, 0.15), Math.max(2, pulses - 1), amp * 0.7, period);
  }

  function tick() {
    try {
      if (!live()) return;
      const now = ctx.currentTime, horizon = now + LOOKAHEAD;
      if (nextChimeAt < now - 0.5) nextChimeAt = now + 0.1;
      if (nextBirdAt < now - 0.5) nextBirdAt = now + 0.1;
      if (nextDropAt < now - 0.5) nextDropAt = now + 0.1;
      if (nextCricketAt < now - 0.5) nextCricketAt = now + 0.1;
      let g = 0;
      while (nextChimeAt < horizon && g++ < 4) {
        const w = Math.max(nextChimeAt, now + 0.02);
        try { scheduleChime(w); } catch (_) {}
        nextChimeAt = w + chimeGap();
      }
      if (MOOD_SPECS[mood].bird.level > 0) {
        g = 0;
        while (nextBirdAt < horizon && g++ < 8) {
          const w = Math.max(nextBirdAt, now + 0.02);
          try { scheduleBird(w); } catch (_) {}
          const bg = MOOD_SPECS[mood].bird.gap;
          nextBirdAt = w + Math.max(2.5, rand(bg[0], bg[1]));
        }
      } else nextBirdAt = now + 1;
      g = 0;
      while (nextDropAt < horizon && g++ < 8) {
        const w = Math.max(nextDropAt, now + 0.02);
        try { scheduleDrop(w); } catch (_) {}
        const dg = MOOD_SPECS[mood].water.drops;
        nextDropAt = w + rand(dg[0], dg[1]);
      }
      if (nightOn()) {
        g = 0;
        while (nextCricketAt < horizon && g++ < 12) {
          const w = Math.max(nextCricketAt, now + 0.02);
          try { scheduleCricket(w); } catch (_) {}
          nextCricketAt = w + cricketGap();
        }
      } else nextCricketAt = now + 0.6;
    } catch (_) {}
  }

  function startScheduler() {
    if (!ctx || !graph || schedulerId != null) return;
    const now = ctx.currentTime;
    nextChimeAt = now + rand(0.9, 2.2); nextBirdAt = now + rand(2.6, 6.5);
    nextDropAt = now + rand(1.0, 3.0); nextCricketAt = now + rand(0.5, 1.8);
    schedulerId = setInterval(tick, TICK_MS);
    tick();
  }
  function stopScheduler() {
    if (schedulerId != null) { clearInterval(schedulerId); schedulerId = null; }
  }

  /* ---- ending：约 26 s 的温暖渐强弧线 + 下行五声短句 ---- */

  function startEnding() {
    if (!ctx || !graph || disposed || ctx.state !== 'running' || isHidden()) return;
    const t = ctx.currentTime;
    endingStartedAt = t;
    try {
      const a = graph.arc.gain;
      holdParam(a, t);
      a.linearRampToValueAtTime(1.04, t + 0.5);
      a.linearRampToValueAtTime(1.34, t + 8.0);
      a.linearRampToValueAtTime(1.3, t + 14.0);
      a.linearRampToValueAtTime(1.12, t + 26.0);
      a.setTargetAtTime(1.05, t + 26.0, 4.0);
    } catch (_) {}
    const phrase = [[0.8, 293.66, 0.065], [2.3, 440.0, 0.058], [4.0, 587.33, 0.062], [6.0, 739.99, 0.055], [8.2, 880.0, 0.05], [10.8, 659.25, 0.048]];
    for (const [dt, f, a] of phrase) {
      try {
        const v = bell(t + dt, f, { amp: a, dur: rand(3.6, 4.8), pan: rand(-0.35, 0.35), dest: graph.chimeBus });
        if (v) endingVoices.add(v);
      } catch (_) {}
    }
    try { tone(t, 73.42, { amp: 0.05, attack: 1.8, dur: 7.5, dest: graph.sfxBus }); } catch (_) {}
  }

  function resetEnding() {
    endingStartedAt = 0;
    fadeOutVoices(endingVoices);
    if (!ctx || !graph) return;
    try {
      holdParam(graph.arc.gain, ctx.currentTime);
      graph.arc.gain.setTargetAtTime(1, ctx.currentTime, 0.7);
    } catch (_) {}
  }
  function resetArcNow() {
    if (!ctx || !graph) return;
    try { holdParam(graph.arc.gain, ctx.currentTime); graph.arc.gain.setValueAtTime(1, ctx.currentTime); } catch (_) {}
  }

  /* ---- 可见性：切后台淡出挂起，回前台恢复（不占后台 CPU） ---- */

  function attachVisibility() {
    if (!autoVisibility || visibilityHandler || typeof document === 'undefined' || !document.addEventListener) return;
    try { docHidden = !!(document.hidden || document.visibilityState === 'hidden'); } catch (_) { docHidden = false; }
    visibilityHandler = () => {
      try {
        docHidden = !!(document.hidden || document.visibilityState === 'hidden');
        handleHiddenChange();
      } catch (_) {}
    };
    try { document.addEventListener('visibilitychange', visibilityHandler); } catch (_) { visibilityHandler = null; }
  }
  function detachVisibility() {
    if (visibilityHandler && typeof document !== 'undefined' && document.removeEventListener) {
      try { document.removeEventListener('visibilitychange', visibilityHandler); } catch (_) {}
    }
    visibilityHandler = null;
  }

  function wake() {
    if (!ctx || !graph) return;
    const up = () => {
      if (disposed || !enabled || isHidden() || !ctx || !graph || ctx.state !== 'running') return;
      rampParam(graph.duck.gain, 1, 0.5);
      try {
        holdParam(graph.master.gain, ctx.currentTime);
        graph.master.gain.setTargetAtTime(Math.max(0.0001, MASTER_LEVEL * volume), ctx.currentTime, 0.1);
      } catch (_) {}
      if (schedulerId == null) startScheduler();
      if (mood === 'ending' && !endingStartedAt) startEnding();
    };
    if (ctx.state === 'running') return up();
    awaitResume(ctx, 2000).then((ok) => { if (ok) up(); });
  }

  function handleHiddenChange() {
    const nowHidden = isHidden();
    if (nowHidden === appliedHidden) return;
    if (!ctx || !graph) { appliedHidden = nowHidden; return; }
    appliedHidden = nowHidden;
    if (nowHidden) {
      stopScheduler();
      rampParam(graph.duck.gain, 0.0001, 0.25);
      later(() => {
        if (disposed || !ctx || !isHidden()) return;
        try {
          if (ctx.state === 'running' && typeof ctx.suspend === 'function') {
            const p = ctx.suspend();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } catch (_) {}
      }, 420);
    } else if (enabled) wake();
    else rampParam(graph.duck.gain, 1, 0.2);
  }

  /* ---- 启停 ---- */

  function awaitResume(c, ms) {
    return new Promise((resolve) => {
      let done = false, timer = null;
      const finish = (v) => { if (done) return; done = true; if (timer) clearTimeout(timer); resolve(v); };
      timer = setTimeout(() => finish(false), ms);
      try {
        if (typeof c.resume !== 'function') return finish(true);
        Promise.resolve(c.resume()).then(() => finish(true), () => finish(false));
      } catch (_) { finish(false); }
    });
  }

  function fadeIn() {
    if (!ctx || !graph) return;
    const t = ctx.currentTime;
    try {
      holdParam(graph.master.gain, t);
      graph.master.gain.linearRampToValueAtTime(Math.max(0.0001, MASTER_LEVEL * volume), t + FADE_IN);
      holdParam(graph.duck.gain, t);
      if (isHidden()) { graph.duck.gain.setValueAtTime(0.0001, t); appliedHidden = true; }
      else { graph.duck.gain.linearRampToValueAtTime(1, t + 0.35); appliedHidden = false; }
    } catch (_) {}
  }

  async function doEnable(gen) {
    let building = false;
    try {
      if (ctx && ctx.state === 'closed') { try { hardTeardown(); } catch (_) {} }
      if (!ctx) {
        const AC = getAudioContextCtor();
        if (!AC) { if (gen === opGen) enabled = false; return false; }
        building = true;
        try { ctx = new AC({ latencyHint: 'playback' }); } catch (_) { ctx = new AC(); }
        buildGraph();
        attachVisibility();
        building = false;
      }
      if (typeof ctx.resume === 'function') await awaitResume(ctx, 2500);
      if (disposed || gen !== opGen || !enabled) return false;
      if (ctx.state !== 'running') { enabled = false; stopScheduler(); return false; }
      if (isHidden()) {
        appliedHidden = true;
        try {
          const t = ctx.currentTime;
          holdParam(graph.duck.gain, t); graph.duck.gain.setValueAtTime(0.0001, t);
        } catch (_) {}
      } else {
        appliedHidden = false;
        rampParam(graph.duck.gain, 1, 0.3);
        startScheduler();
        if (mood === 'ending' && !endingStartedAt) startEnding();
      }
      fadeIn();
      return true;
    } catch (_) {
      if (building) { try { hardTeardown(); } catch (_) {} } else stopScheduler();
      if (gen === opGen) enabled = false;
      return false;
    }
  }

  function enable() {
    try {
      if (disposed) return Promise.resolve(false);
      if (enablePromise) return enablePromise;
      if (enabled && ctx && ctx.state === 'running') {
        if (!isHidden() && schedulerId == null) startScheduler();
        return Promise.resolve(true);
      }
      if (!ctx && !getAudioContextCtor()) return Promise.resolve(false);
      disablePromise = null;
      enabled = true;
      const gen = ++opGen, p = doEnable(gen);
      enablePromise = p;
      p.then(() => { if (enablePromise === p) enablePromise = null; }, () => { if (enablePromise === p) enablePromise = null; });
      return p;
    } catch (_) {
      enabled = false;
      return Promise.resolve(false);
    }
  }

  function disable() {
    try {
      if (disposed) return Promise.resolve(false);
      enablePromise = null;
      if (disablePromise) return disablePromise;
      if (!enabled && (!ctx || ctx.state !== 'running')) return Promise.resolve(true);
      enabled = false;
      const gen = ++opGen;
      stopScheduler();
      if (!ctx || !graph) return Promise.resolve(true);
      const c = ctx;
      rampParam(graph.master.gain, 0.0001, FADE_OUT);
      const p = new Promise((resolve) => {
        later(() => {
          if (disposed || gen !== opGen || enabled) return resolve(false);
          try {
            if (c.state === 'running' && typeof c.suspend === 'function') {
              Promise.resolve(c.suspend()).then(() => resolve(true), () => resolve(true));
            } else resolve(true);
          } catch (_) { resolve(true); }
        }, SUSPEND_DELAY_MS);
      });
      disablePromise = p;
      p.then(() => { if (disablePromise === p) disablePromise = null; }, () => { if (disablePromise === p) disablePromise = null; });
      return p;
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function toggle() {
    try {
      if (disposed) return false;
      if (enabled) { void disable(); return false; }
      void enable();
      return enabled;
    } catch (_) { return false; }
  }
  function isEnabled() { return !!enabled && !disposed; }

  /* ---- mood / 夜间 / 隐藏 / 音量 ---- */

  function setMood(next) {
    try {
      if (disposed || !VALID_MOODS.has(next)) return false;
      if (next === mood) return true;
      const prev = mood;
      mood = next;
      if (!ctx || !graph) return true;
      const running = live();
      applyMood(next, !running);
      if (prev === 'ending' && next !== 'ending') resetEnding();
      if (next === 'ending') {
        if (running) { if (!endingStartedAt) startEnding(); }
        else { endingStartedAt = 0; resetArcNow(); }
      }
      if (running) {
        const t = ctx.currentTime;
        nextChimeAt = t + rand(0.7, 2.2); nextBirdAt = t + rand(1.8, 5.5);
        nextDropAt = t + rand(0.8, 2.5); nextCricketAt = t + rand(0.4, 1.5);
      }
      return true;
    } catch (_) { return false; }
  }

  function setNight(on) {
    try {
      if (disposed) return false;
      nightFlag = !!on;
      if (ctx && graph) applyMood(mood, !live());
      return nightFlag;
    } catch (_) { return false; }
  }

  function setHidden(hidden) {
    try {
      if (disposed) return false;
      hiddenExplicit = !!hidden;
      handleHiddenChange();
      return isHidden();
    } catch (_) { return false; }
  }

  function setVolume(v) {
    try {
      const n = Number(v);
      if (!Number.isFinite(n)) return volume;
      volume = clamp(n, 0, 1);
      if (ctx && graph && enabled && ctx.state === 'running') {
        holdParam(graph.master.gain, ctx.currentTime);
        graph.master.gain.setTargetAtTime(Math.max(0.0001, MASTER_LEVEL * volume), ctx.currentTime, 0.08);
      }
      return volume;
    } catch (_) { return volume; }
  }

  /* ---- 轻反馈：click / page / toast / chime ---- */

  function click() {
    try {
      if (!live()) return false;
      const t = ctx.currentTime + 0.015;
      tone(t, 660, { to: 480, dur: 0.075, amp: 0.11, attack: 0.004, pan: -0.04 });
      noiseHit(t, { dur: 0.045, amp: 0.035, freq: 1700, q: 1.2, attack: 0.003 });
      return true;
    } catch (_) { return false; }
  }

  function page() {
    try {
      if (!live()) return false;
      const t = ctx.currentTime + 0.015;
      noiseHit(t, { dur: 0.26, amp: 0.06, freq: 1900, to: 780, q: 0.6, attack: 0.055, pan: 0.12 });
      tone(t + 0.03, 880, { amp: 0.028, attack: 0.025, dur: 1.2, pan: -0.1 });
      return true;
    } catch (_) { return false; }
  }

  function toast() {
    try {
      if (!live()) return false;
      const t = ctx.currentTime + 0.015;
      bell(t, 739.99, { amp: 0.06, dur: 1.8, pan: 0.14 });
      bell(t + 0.09, 987.77, { amp: 0.045, dur: 2.0, pan: -0.12 });
      tone(t, 369.99, { amp: 0.03, attack: 0.02, dur: 0.5 });
      return true;
    } catch (_) { return false; }
  }

  function chime(kind) {
    try {
      if (!live()) return false;
      const k = VALID_CHIMES.has(String(kind)) ? String(kind) : 'soft';
      const t = ctx.currentTime + 0.02, D = graph.sfxBus;
      const B = (dt, f, amp, dur, pan) => bell(t + dt, f, { amp, dur, pan: pan || 0, dest: D });
      if (k === 'finale') {
        const hot = mood === 'ending' && endingStartedAt > 0 && ctx.currentTime - endingStartedAt < 12;
        tone(t, 73.42, { amp: 0.06, attack: 1.5, dur: 7.5, dest: D });
        tone(t + 0.1, 110.0, { amp: 0.038, attack: 1.7, dur: 6.8, dest: D });
        if (hot) { B(0.3, 293.66, 0.055, 4.2, -0.12); B(1.1, 587.33, 0.045, 4.2, 0.15); }
        else FINALE_NOTES.forEach(([dt, f, a], i) => B(dt, f, a, 4.2, i % 2 ? 0.2 : -0.2));
        return true;
      }
      for (const [dt, f, amp, dur, pan] of CHIME_PHRASES[k]) B(dt, f, amp, dur, pan);
      if (k === 'warning') tone(t, 196.0, { amp: 0.055, attack: 0.03, dur: 0.9, type: 'triangle', dest: D });
      if (k === 'curtain') tone(t, 146.83, { amp: 0.055, attack: 1.4, dur: 7.2, dest: D });
      return true;
    } catch (_) { return false; }
  }

  /* ---- 状态 / 销毁 ---- */

  function getState() {
    return {
      enabled: !!enabled && !disposed, disposed, mood, night: nightFlag, nightActive: nightOn(),
      hidden: isHidden(), volume, contextState: ctx ? ctx.state : disposed ? 'closed' : 'none',
      scheduler: schedulerId != null, arc: graph ? +graph.arc.gain.value.toFixed(3) : 1, voices: voices.size,
    };
  }

  function hardTeardown() {
    stopScheduler(); clearTimers(); detachVisibility();
    for (const v of voices) v.dead = true;
    voices.clear(); endingVoices.clear(); padOscs = [];
    const c = ctx;
    for (const n of allNodes) { try { if (typeof n.stop === 'function') n.stop(0); } catch (_) {} }
    for (const n of allNodes) { try { n.disconnect(); } catch (_) {} }
    allNodes.clear();
    graph = null; ctx = null;
    nextChimeAt = nextBirdAt = nextDropAt = nextCricketAt = 0;
    endingStartedAt = 0;
    let p = null;
    if (c) { try { if (c.state !== 'closed' && typeof c.close === 'function') p = c.close(); } catch (_) {} }
    return p;
  }

  function dispose() {
    try {
      if (disposed) return Promise.resolve(true);
      disposed = true; enabled = false; ++opGen;
      enablePromise = null; disablePromise = null;
      let p = null;
      try { p = hardTeardown(); } catch (_) {}
      return Promise.resolve(p).then(() => true, () => true);
    } catch (_) { return Promise.resolve(false); }
  }

  return { enable, disable, toggle, isEnabled, setMood, setNight, setHidden, setVolume, click, page, chime, toast, getState, dispose };
}

export default createSoundscape;
