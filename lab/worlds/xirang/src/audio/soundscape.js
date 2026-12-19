/**
 * 《晞壤 · 心潮》· 程序化声景（src/audio/soundscape.js）
 * ---------------------------------------------------------------------------
 * 零素材、零依赖、自包含的原生 WebAudio 声景。所有声音都在浏览器里现场合成：
 *
 *   · 暖色 pad —— Dmaj9 家族（D / A / F# / C# / E）的 sine + triangle 长音，
 *     三个音色组（低音根、暖三度、开阔九度）随 mood 平滑交叉；极慢的 detune 漂移
 *     与分组 LFO 让和弦像呼吸，而不是静止的合成器长音。
 *   · 风与盐尘 —— 程序化生成的无缝立体声噪声，经低通（风）与窄带通（盐尘）过滤，
 *     截止频率与增益随 mood 改变；极慢的阵风 LFO 让风有来有去。
 *   · 五声音阶风铃 / 风弦 —— D 大调五声（D E F# A B）的钟铃（非谐泛音）与
 *     拨弦（triangle + 低通包络），由 lookahead 调度器按 mood 的随机间隔稀疏触发。
 *   · 低鸣 / 心跳 —— D1/A1/D2 的低频正弦床 + 缓慢呼吸式包络（title / town / ending）；
 *     event 换成「咚—咚」的双拍心跳，pad 收敛，把注意力留给文字。
 *   · 程序化卷积混响 —— 现场合成的 2.6 秒低通指数衰减脉冲，给风铃与拨弦留出辽阔的尾巴。
 *
 * 声音气质：干燥、温暖、辽阔的橙色行星，十二旬的黄昏；不科幻、不 8-bit、不刺耳。
 *
 * 契约 API（createSoundscape() 返回）：
 *   enable(): Promise<boolean>   仅在用户手势里调用才创建 / 恢复 AudioContext；可重复
 *   disable(): Promise<boolean>  约 0.3s 淡出后挂起（保留图与上下文，可再次 enable）
 *   toggle(): boolean            返回切换后的 enabled 意图（开启为乐观值；失败后 isEnabled 回 false）
 *   isEnabled(): boolean
 *   setMood(mood): void          'title' | 'town' | 'event' | 'ending'，约 1s 时间常数交叉渐变
 *   sfx(name): boolean           'click' | 'choice' | 'chime' | 'turn' | 'open' | 'close' | 'ending'
 *   dispose(): Promise<void>     停节点、断开连接、关上下文、清定时器；之后不可再用
 *
 * 自动播放策略：模块顶层不触碰 window / AudioContext。只有 enable() 里才 new AudioContext
 * 并 await resume()。若 AudioContext 不存在、构造或 resume 失败，所有方法静默返回
 * false / undefined，绝不抛错（可安全地在 Node 里 import）。
 *
 * 设计上刻意不做的事：没有外部音频文件、没有网络请求、没有第三方库；
 * 没有持续的高频嗡鸣（所有长音都在 1.1kHz 低通以下，风铃 4kHz 以上泛音衰减极快）；
 * 总输出 master = 0.19，末端有 high-pass、低/高搁架与安全限幅器。
 *
 * 主创接入提示：
 *   const audio = createSoundscape();
 *   // 在「进入盐垭」等首次点击里：await audio.enable();（返回 false 不阻塞流程）
 *   // 页面切 mood：audio.setMood('event') / 'town' / 'ending' / 'title'
 *   // 点击、选择、翻页等：audio.sfx('click') 等；未 enable 时全部静默 no-op。
 *   // ending 页：setMood('ending') 自带约 22s 渐强弧线 + 六声钟铃短句；紧接着调 sfx('ending')
 *   //   会自动退成「低音缓起 + 一记低铃」，不会叠成两套钟铃（enterEnding() 的顺序正好）。
 *   // 页面卸载时：audio.dispose()。
 *   // 另：当 document 隐藏时会自动淡出并挂起，回到前台自动恢复（不消耗后台 CPU）。
 * ---------------------------------------------------------------------------
 */

export const MOODS = Object.freeze(['title', 'town', 'event', 'ending']);
export const SFX_NAMES = Object.freeze(['click', 'choice', 'chime', 'turn', 'open', 'close', 'ending']);

const VALID_MOODS = new Set(MOODS);
const VALID_SFX = new Set(SFX_NAMES);

/** 总输出电平（刻意很轻；0.16–0.22 是契约建议区间）。 */
const MASTER_LEVEL = 0.19;
const FADE_IN_SEC = 1.8;
const FADE_OUT_SEC = 0.32;
const SUSPEND_AFTER_FADE_MS = 470;
const LOOKAHEAD_SEC = 0.55;
const TICK_MS = 180;
/** 低鸣「床」的静态增益；呼吸 / 心跳的峰值在此基础上叠加。 */
const HUM_BASE = 0.13;
/** 低鸣总线相对量：spec.hum.level * HUM_BUS_SCALE 才是 humBus 的增益。 */
const HUM_BUS_SCALE = 0.34;
/** 混响返回量相对量：spec.reverb * REVERB_SCALE。 */
const REVERB_SCALE = 0.55;
const WIND_GAIN = 0.52;
const DUST_GAIN = 0.13;

/**
 * 四个 mood 的声学配方。所有增益是「总线 / 分组 / 声部」的相对值，不是最终 dB。
 *  - pad.low / warm / open：三组 pad 声部的分组增益；
 *  - pad.cutoff / q：pad 总线低通；
 *  - wind.level / cutoff / q：风的总线与低通；
 *  - dust：盐尘窄带通的总线；
 *  - hum.level / pulse / attack / decay / peak / gap：低鸣层（gap 是两次脉动之间的随机秒数）；
 *  - chime.level / gap / bell / notes / rest / answer：风铃层的音量、随机间隔、钟/拨弦比例、
 *    音阶组、休止概率、装饰答音概率；
 *  - reverb：卷积混响返回量。
 */
const MOOD_SPECS = {
  title: {
    pad: { low: 0.78, warm: 0.26, open: 0.62, cutoff: 640, q: 0.5, level: 0.8 },
    wind: { level: 0.62, cutoff: 420, q: 0.55 },
    dust: 0.22,
    hum: { level: 0.66, pulse: 'breath', attack: 1.1, decay: 2.4, peak: 0.46, gap: [2.4, 4.2] },
    chime: { level: 0.82, gap: [3.4, 7.4], bell: 0.78, notes: 'air', rest: 0.12, answer: 0.22 },
    reverb: 0.6,
  },
  town: {
    pad: { low: 0.86, warm: 0.78, open: 0.24, cutoff: 900, q: 0.55, level: 0.88 },
    wind: { level: 0.52, cutoff: 600, q: 0.5 },
    dust: 0.4,
    hum: { level: 0.9, pulse: 'breath', attack: 0.7, decay: 1.7, peak: 0.42, gap: [1.5, 2.8] },
    chime: { level: 0.7, gap: [2.8, 6.2], bell: 0.42, notes: 'warm', rest: 0.14, answer: 0.16 },
    reverb: 0.48,
  },
  event: {
    pad: { low: 0.54, warm: 0.14, open: 0.06, cutoff: 360, q: 0.6, level: 0.6 },
    wind: { level: 0.33, cutoff: 290, q: 0.65 },
    dust: 0.05,
    hum: { level: 0.78, pulse: 'heart', gap: [1.0, 1.6] },
    chime: { level: 0.46, gap: [6.0, 11.5], bell: 0.3, notes: 'low', rest: 0.2, answer: 0.05 },
    reverb: 0.4,
  },
  ending: {
    pad: { low: 0.92, warm: 0.72, open: 0.95, cutoff: 1100, q: 0.5, level: 0.85 },
    wind: { level: 0.72, cutoff: 760, q: 0.5 },
    dust: 0.3,
    hum: { level: 0.38, pulse: 'breath', attack: 1.2, decay: 2.6, peak: 0.34, gap: [3.4, 5.4] },
    chime: { level: 0.86, gap: [2.6, 5.8], bell: 0.78, notes: 'open', rest: 0.08, answer: 0.28 },
    reverb: 0.68,
  },
};

/** D 大调五声音阶（D E F# A B）的四个音区片段——所有风铃 / 风弦只用这些音。 */
const CHIME_SETS = {
  air: [587.33, 659.25, 739.99, 880.0, 987.77], // D5 E5 F#5 A5 B5：标题的高空风铃
  warm: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33], // D4–D5：城镇的暖拨弦
  low: [293.66, 369.99, 440.0, 587.33], // 少而低：旬事时只偶尔一声
  open: [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66], // D5–D6：结局的开阔
};

/**
 * 暖色 pad 声部表。每项是 [频率 Hz, 波形, 相对幅度, 分组, pan, 初始 detune 音分]。
 * 分组：low = 根音/五度低音层；warm = 大三度 + 大七度；open = 九度与高八度。
 * 振幅经过估算：三组全开时 pad 的 RMS 约 0.17（pre-master），远低于削波。
 */
const PAD_VOICES = [
  [73.416, 'sine', 0.15, 'low', 0.0, 0],
  [110.0, 'sine', 0.1, 'low', 0.12, 2],
  [146.83, 'triangle', 0.09, 'low', -0.18, -4],
  [220.0, 'triangle', 0.07, 'low', 0.22, 5],
  [184.997, 'triangle', 0.075, 'warm', 0.28, 3],
  [369.994, 'sine', 0.045, 'warm', -0.32, -5],
  [277.183, 'sine', 0.04, 'warm', 0.34, 4],
  [293.665, 'sine', 0.048, 'open', -0.28, -3],
  [329.628, 'sine', 0.045, 'open', 0.32, 4],
  [440.0, 'sine', 0.026, 'open', 0.08, -2],
  [587.33, 'sine', 0.016, 'open', -0.38, 3],
  [739.989, 'sine', 0.008, 'open', 0.42, -2],
];

/* ------------------------------------------------------------------------- */
/* 纯工具                                                                      */
/* ------------------------------------------------------------------------- */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

/** 小型确定性 PRNG（mulberry32）——只用于生成噪声缓冲，不用于听感调度。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getAudioContextCtor() {
  try {
    const g = typeof globalThis !== 'undefined' ? globalThis : null;
    if (!g) return null;
    const Ctor = g.AudioContext || g.webkitAudioContext || null;
    return typeof Ctor === 'function' ? Ctor : null;
  } catch (_) {
    return null;
  }
}

/**
 * 生成 7 秒无缝循环的立体声白噪声（两个声道独立、首尾 0.55s 等功率交叉淡化）。
 * 之后由 BiquadFilter 塑形成风 / 盐尘——噪声本身不是最终听感。
 */
function buildNoiseBuffer(ctx, seconds = 7, seed = 0x51a7c0de) {
  const sr = ctx.sampleRate || 48000;
  const n = Math.max(1, Math.floor(sr * seconds));
  const fade = Math.min(n >> 2, Math.floor(sr * 0.55));
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(seed + ch * 7919);
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = rnd() * 2 - 1;
    const out = buf.getChannelData(ch);
    out.set(raw);
    // 把尾巴交叉淡化进开头：循环接缝处不会出现咔哒声。
    for (let i = 0; i < fade; i++) {
      const t = (i + 0.5) / fade;
      const a = Math.cos((t * Math.PI) / 2);
      const b = Math.sin((t * Math.PI) / 2);
      out[n - fade + i] = raw[n - fade + i] * a + raw[i] * b;
    }
  }
  return buf;
}

/**
 * 现场合成一段 2.6 秒的卷积混响脉冲：低通噪声 × 指数衰减。
 * ConvolverNode 默认会归一化，所以这里只需要形状正确。
 */
function buildImpulse(ctx, seconds = 2.6, seed = 0x7a11ab1e) {
  const sr = ctx.sampleRate || 48000;
  const n = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(seed + ch * 104729);
    const out = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const x = rnd() * 2 - 1;
      lp += (x - lp) * 0.2; // 一阶低通：把混响尾巴压暖，避免金属感
      const attack = Math.min(1, t / 0.014);
      const env = Math.pow(1 - i / n, 1.7) * Math.exp(-t * 1.8);
      out[i] = lp * attack * env;
    }
  }
  return buf;
}

/* ------------------------------------------------------------------------- */
/* 工厂                                                                        */
/* ------------------------------------------------------------------------- */

/**
 * 创建声景控制器。可重复调用，每次返回彼此独立的声景（通常全页只 create 一次）。
 * 调用本身不创建 AudioContext，也不会访问任何浏览器全局对象。
 */
export function createSoundscape() {
  /* ---- 状态 ------------------------------------------------------------- */
  let ctx = null;
  let graph = null;
  let disposed = false;
  let enabled = false; // 用户意图 / 已成功启动；enable pending 时也为 true
  let mood = 'title';
  let opGen = 0; // 每次 enable / disable / dispose 递增，用来丢弃过期的异步结果
  let enablePromise = null;
  let hidden = false;
  let endingStartedAt = 0;
  let endingSfxAt = 0; // 上一次 sfx('ending') 的音频时间，避免与 setMood('ending') 的短句叠成一片
  let allNodes = new Set();
  let activeVoices = new Set();
  let endingVoices = new Set();
  let schedulerId = null;
  let nextChimeAt = 0;
  let nextPulseAt = 0;
  let lastPulseEnd = 0;
  let timers = new Set();
  let visibilityHandler = null;

  /* ---- 节点与参数小工具 -------------------------------------------------- */
  function track(node) {
    if (node) allNodes.add(node);
    return node;
  }

  function makeGain(value = 1) {
    const n = track(ctx.createGain());
    n.gain.value = value;
    return n;
  }

  function makeOsc(type, freq) {
    const n = track(ctx.createOscillator());
    n.type = type;
    if (typeof freq === 'number') n.frequency.value = freq;
    return n;
  }

  function makeFilter(type, freq, q) {
    const n = track(ctx.createBiquadFilter());
    n.type = type;
    if (typeof freq === 'number') n.frequency.value = freq;
    if (typeof q === 'number') n.Q.value = q;
    return n;
  }

  /** StereoPanner 在很老的浏览器里不存在；退化成直通的 GainNode。 */
  function makePan(pan = 0) {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = track(ctx.createStereoPanner());
      p.pan.value = clamp(pan, -1, 1);
      return p;
    }
    return makeGain(1);
  }

  function setPan(node, pan) {
    try {
      if (node && node.pan) node.pan.value = clamp(pan, -1, 1);
    } catch (_) {}
  }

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
      if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(t);
      if (typeof param.setValueAtTime === 'function') param.setValueAtTime(v, t);
    } catch (_) {}
  }

  /** 平滑滑向目标值（setTargetAtTime，时间常数 tc 秒）；immediate 时直接落到目标。 */
  function glideParam(param, value, tc = 1.0, immediate = false) {
    if (!param || !ctx) return;
    const now = ctx.currentTime;
    try {
      holdParam(param, now);
      if (immediate) param.setValueAtTime(value, now);
      else param.setTargetAtTime(value, now, tc);
    } catch (_) {
      try {
        param.value = value;
      } catch (_) {}
    }
  }

  /** 线性渐变（用于 master / duck 的淡入淡出，必须有明确的终点）。 */
  function rampParam(param, value, seconds) {
    if (!param || !ctx) return;
    const now = ctx.currentTime;
    try {
      holdParam(param, now);
      param.linearRampToValueAtTime(value, now + Math.max(0.01, seconds));
    } catch (_) {
      try {
        param.value = value;
      } catch (_) {}
    }
  }

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      try {
        fn();
      } catch (_) {}
    }, ms);
    timers.add(id);
    return id;
  }

  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  }

  /* ---- 节点图 ------------------------------------------------------------ */

  /**
   * 一次性搭好常驻图（所有常驻振荡器一直跑，靠总线与总增益开关）：
   *   各层 → mix → highpass(26Hz) → lowShelf(+1.2dB@130) → highShelf(−3dB@4.6k)
   *       → endingArc → duck → master(0.19) → limiter → destination
   * 另外三层 send → convolver → reverbReturn → mix。
   * 任何一步抛错都会由调用方 hardTeardown 收尾。
   */
  function buildGraph() {
    const g = {};

    /* —— 总链 —— */
    const mix = makeGain(1);
    const hpf = makeFilter('highpass', 26, 0.6);
    const lowShelf = track(ctx.createBiquadFilter());
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 130;
    lowShelf.gain.value = 1.2;
    const highShelf = track(ctx.createBiquadFilter());
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 4600;
    highShelf.gain.value = -3;
    const arc = makeGain(1);
    const duck = makeGain(1);
    const master = makeGain(0.0001);
    const limiter = track(ctx.createDynamicsCompressor());
    limiter.threshold.value = -12; // dBFS：平时完全不碰，只防爆音
    limiter.knee.value = 4;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;

    mix.connect(hpf);
    hpf.connect(lowShelf);
    lowShelf.connect(highShelf);
    highShelf.connect(arc);
    arc.connect(duck);
    duck.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);

    g.mix = mix;
    g.hpf = hpf;
    g.lowShelf = lowShelf;
    g.highShelf = highShelf;
    g.arc = arc;
    g.duck = duck;
    g.master = master;
    g.limiter = limiter;

    /* —— 噪声源（风 / 盐尘共用同一段 7s 无缝缓冲，不同起点） —— */
    g.noiseBuffer = buildNoiseBuffer(ctx, 7);

    /* —— 层总线的第一次建立（gain 先给 1，applyMood 会设定真实值） —— */
    const padBus = makeGain(1);
    const windBus = makeGain(1);
    const dustBus = makeGain(1);
    const humBus = makeGain(1);
    const chimeBus = makeGain(1);
    const sfxBus = makeGain(0.95);
    padBus.connect(mix);
    windBus.connect(mix);
    dustBus.connect(mix);
    humBus.connect(mix);
    chimeBus.connect(mix);
    sfxBus.connect(mix);
    g.padBus = padBus;
    g.windBus = windBus;
    g.dustBus = dustBus;
    g.humBus = humBus;
    g.chimeBus = chimeBus;
    g.sfxBus = sfxBus;

    /* —— 程序化卷积混响（失败则静默退化成无混响） —— */
    try {
      if (typeof ctx.createConvolver === 'function') {
        const convolver = track(ctx.createConvolver());
        convolver.buffer = buildImpulse(ctx, 2.6);
        const reverbReturn = makeGain(0.3);
        convolver.connect(reverbReturn);
        reverbReturn.connect(mix);
        const padSend = makeGain(0.2);
        padBus.connect(padSend);
        padSend.connect(convolver);
        const chimeSend = makeGain(0.55);
        chimeBus.connect(chimeSend);
        chimeSend.connect(convolver);
        const sfxSend = makeGain(0.28);
        sfxBus.connect(sfxSend);
        sfxSend.connect(convolver);
        g.convolver = convolver;
        g.reverbReturn = reverbReturn;
        g.padSend = padSend;
        g.chimeSend = chimeSend;
        g.sfxSend = sfxSend;
      }
    } catch (_) {
      g.convolver = null;
      g.reverbReturn = null;
    }

    /* —— 暖色 pad —— */
    const padFilter = makeFilter('lowpass', 640, 0.5);
    padFilter.connect(padBus);
    const padLow = makeGain(0.78);
    const padWarm = makeGain(0.26);
    const padOpen = makeGain(0.62);
    padLow.connect(padFilter);
    padWarm.connect(padFilter);
    padOpen.connect(padFilter);
    const groups = { low: padLow, warm: padWarm, open: padOpen };

    const detuneLfo = makeOsc('sine', 0.027);
    const detuneDepth = makeGain(3.2); // ±3.2 音分的极慢漂移
    detuneLfo.connect(detuneDepth);
    detuneLfo.start();

    for (const [freq, type, amp, group, pan, detune] of PAD_VOICES) {
      const osc = makeOsc(type, freq);
      osc.detune.value = detune;
      const vg = makeGain(amp);
      const panner = makePan(pan);
      osc.connect(vg);
      vg.connect(panner);
      panner.connect(groups[group]);
      detuneDepth.connect(osc.detune);
      osc.start();
    }

    // 三组极慢的分组呼吸（±0.02–0.028）：比整条 pad 同步颤动更像活物。
    const padLfos = [
      [0.041, 0.028, padLow],
      [0.029, 0.026, padWarm],
      [0.053, 0.02, padOpen],
    ];
    for (const [rate, depth, target] of padLfos) {
      const lfo = makeOsc('sine', rate);
      const d = makeGain(depth);
      lfo.connect(d);
      d.connect(target.gain);
      lfo.start();
    }
    g.padFilter = padFilter;
    g.padLow = padLow;
    g.padWarm = padWarm;
    g.padOpen = padOpen;

    /* —— 风：低通噪声，带阵风振幅 LFO + 截止频率摇摆 LFO —— */
    const windSrc = track(ctx.createBufferSource());
    windSrc.buffer = g.noiseBuffer;
    windSrc.loop = true;
    windSrc.loopEnd = g.noiseBuffer.duration;
    const windFilter = makeFilter('lowpass', 420, 0.55);
    const windGain = makeGain(WIND_GAIN);
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(windBus);
    windSrc.start(0, 0.0);

    const gustLfo = makeOsc('sine', 0.047);
    const gustDepth = makeGain(0.16);
    gustLfo.connect(gustDepth);
    gustDepth.connect(windGain.gain);
    gustLfo.start();

    const windCutLfo = makeOsc('sine', 0.031);
    const windCutDepth = makeGain(126);
    windCutLfo.connect(windCutDepth);
    windCutDepth.connect(windFilter.frequency);
    windCutLfo.start();

    const windCutLfo2 = makeOsc('triangle', 0.083);
    const windCutDepth2 = makeGain(34);
    windCutLfo2.connect(windCutDepth2);
    windCutDepth2.connect(windFilter.frequency);
    windCutLfo2.start();

    g.windSrc = windSrc;
    g.windFilter = windFilter;
    g.windGain = windGain;
    g.windCutDepth = windCutDepth;
    g.windCutDepth2 = windCutDepth2;

    /* —— 盐尘：窄带通噪声，非常轻，有缓慢的来去 —— */
    const dustSrc = track(ctx.createBufferSource());
    dustSrc.buffer = g.noiseBuffer;
    dustSrc.loop = true;
    dustSrc.loopEnd = g.noiseBuffer.duration;
    const dustFilter = makeFilter('bandpass', 1900, 1.1);
    const dustGain = makeGain(DUST_GAIN);
    dustSrc.connect(dustFilter);
    dustFilter.connect(dustGain);
    dustGain.connect(dustBus);
    dustSrc.start(0, 1.3);

    const dustLfo = makeOsc('sine', 0.058);
    const dustLfoDepth = makeGain(0.045);
    dustLfo.connect(dustLfoDepth);
    dustLfoDepth.connect(dustGain.gain);
    dustLfo.start();

    g.dustSrc = dustSrc;
    g.dustFilter = dustFilter;
    g.dustGain = dustGain;

    /* —— 低鸣 / 心跳 —— */
    const humFilter = makeFilter('lowpass', 160, 0.45);
    const humPulse = makeGain(HUM_BASE);
    const humBreath = makeGain(0.9);
    humFilter.connect(humPulse);
    humPulse.connect(humBreath);
    humBreath.connect(humBus);

    const breathLfo = makeOsc('sine', 0.052);
    const breathDepth = makeGain(0.07);
    breathLfo.connect(breathDepth);
    breathDepth.connect(humBreath.gain);
    breathLfo.start();

    const humSpec = [
      [36.71, 0.55], // D1：20–40Hz 的「低鸣」本体，小音箱上主要靠体感
      [55.0, 0.85], // A1：在笔记本扬声器上也能听见
      [73.42, 0.3], // D2
    ];
    for (const [freq, amp] of humSpec) {
      const osc = makeOsc('sine', freq);
      const vg = makeGain(amp);
      osc.connect(vg);
      vg.connect(humFilter);
      osc.start();
    }
    g.humFilter = humFilter;
    g.humPulse = humPulse;
    g.humBreath = humBreath;

    /* —— 风铃总线的低通（避免 3k 以上的刺耳泛音） —— */
    const chimeFilter = makeFilter('lowpass', 3000, 0.45);
    chimeFilter.connect(chimeBus);
    g.chimeFilter = chimeFilter;

    graph = g;
    applyMood(mood, true);
  }

  /** 把 graph 里所有节点停掉、断开，关闭并清空上下文（供 dispose 与建图失败时使用）。 */
  function hardTeardown() {
    stopScheduler();
    clearTimers();
    detachVisibility();
    const c = ctx;
    for (const n of allNodes) {
      try {
        if (typeof n.stop === 'function') n.stop(0);
      } catch (_) {}
    }
    for (const n of allNodes) {
      try {
        n.disconnect();
      } catch (_) {}
    }
    allNodes.clear();
    activeVoices.clear();
    endingVoices.clear();
    graph = null;
    ctx = null;
    nextChimeAt = 0;
    nextPulseAt = 0;
    lastPulseEnd = 0;
    endingStartedAt = 0;
    endingSfxAt = 0;
    if (c) {
      try {
        if (c.state !== 'closed') {
          const p = c.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (_) {}
    }
  }

  /* ---- mood 应用 --------------------------------------------------------- */

  function applyMood(name, immediate = false) {
    const spec = MOOD_SPECS[name];
    if (!spec || !graph || !ctx) return;
    const tc = 1.0; // 约 1s 时间常数 → 2–3s 基本完成，属于「平滑交叉渐变」
    const set = (param, value) => glideParam(param, value, tc, immediate);

    set(graph.padLow.gain, spec.pad.low);
    set(graph.padWarm.gain, spec.pad.warm);
    set(graph.padOpen.gain, spec.pad.open);
    set(graph.padFilter.frequency, spec.pad.cutoff);
    set(graph.padFilter.Q, spec.pad.q);
    set(graph.padBus.gain, spec.pad.level);

    set(graph.windFilter.frequency, spec.wind.cutoff);
    set(graph.windFilter.Q, spec.wind.q);
    set(graph.windBus.gain, spec.wind.level);
    set(graph.windCutDepth.gain, spec.wind.cutoff * 0.3);
    set(graph.windCutDepth2.gain, spec.wind.cutoff * 0.08);
    set(graph.dustBus.gain, spec.dust);

    set(graph.humBus.gain, spec.hum.level * HUM_BUS_SCALE);
    set(graph.chimeBus.gain, spec.chime.level);
    if (graph.reverbReturn) set(graph.reverbReturn.gain, spec.reverb * REVERB_SCALE);
  }

  /* ---- 风铃 / 风弦 / 噪声扫频 / 纯音 等瞬态声部 -------------------------- */

  /** 登记一个瞬态声部：endNode 结束时自动断开并移出 allNodes，防止长会话泄漏。 */
  function finishVoice(nodes, endNode) {
    const voice = { nodes, dead: false };
    activeVoices.add(voice);
    try {
      endNode.onended = () => {
        releaseVoice(voice);
      };
    } catch (_) {}
    return voice;
  }

  function releaseVoice(voice) {
    if (!voice || voice.dead) return;
    voice.dead = true;
    activeVoices.delete(voice);
    endingVoices.delete(voice);
    for (const n of voice.nodes) {
      try {
        n.disconnect();
      } catch (_) {}
      allNodes.delete(n);
    }
  }

  /** 立刻掐掉一个尚未自然结束的声部（只用于离开 ending 时撤掉已排队的钟铃短句）。 */
  function stopVoiceNow(voice) {
    if (!voice || voice.dead) return;
    for (const n of voice.nodes) {
      try {
        if (typeof n.stop === 'function') n.stop(0);
      } catch (_) {}
    }
    releaseVoice(voice);
  }

  /**
   * 钟铃：非谐泛音叠加（1, 1.0018, 2.004, 2.76, 4.07）× 快起指数衰减。
   * 1.0018 的轻微失谐造成约 1Hz 的缓慢拍频，像风里互相碰到的两只铃。
   */
  function playBell(when, freq, opts = {}) {
    const amp = opts.amp ?? 0.075;
    const dur = opts.dur ?? 3.0;
    const dest = opts.dest || graph.sfxBus;
    const nodes = [];
    const out = makeGain(1);
    nodes.push(out);
    if (typeof ctx.createStereoPanner === 'function') {
      const p = track(ctx.createStereoPanner());
      p.pan.value = clamp(opts.pan ?? 0, -1, 1);
      out.connect(p);
      p.connect(dest);
      nodes.push(p);
    } else {
      out.connect(dest);
    }
    const partials = [
      [1, 1.0, 1.0],
      [1.0018, 0.32, 0.84],
      [2.004, 0.24, 0.5],
      [2.76, 0.11, 0.36],
      [4.07, 0.038, 0.22],
    ];
    let endNode = null;
    let endAt = 0;
    for (const [mul, pa, pd] of partials) {
      const osc = makeOsc('sine', freq * mul);
      const env = makeGain(0.0001);
      const peak = Math.max(0.0002, amp * pa);
      const attack = mul === 1 ? 0.014 : 0.008;
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + attack);
      const tEnd = when + Math.max(0.15, dur * pd);
      env.gain.exponentialRampToValueAtTime(0.0001, tEnd);
      osc.connect(env);
      env.connect(out);
      osc.start(when);
      osc.stop(tEnd + 0.05);
      nodes.push(osc, env);
      if (tEnd > endAt) {
        endAt = tEnd;
        endNode = osc;
      }
    }
    return endNode ? finishVoice(nodes, endNode) : null;
  }

  /**
   * 风弦拨奏：triangle 经带包络的低通（起音稍亮、迅速收暗）+ 很轻的八度正弦；
   * 起音略高 0.4% 再落回音高，像拨了一下被风吹紧的弦。
   */
  function playPluck(when, freq, opts = {}) {
    const amp = opts.amp ?? 0.055;
    const dur = opts.dur ?? 1.9;
    const dest = opts.dest || graph.sfxBus;
    const nodes = [];
    const out = makeGain(1);
    nodes.push(out);
    if (typeof ctx.createStereoPanner === 'function') {
      const p = track(ctx.createStereoPanner());
      p.pan.value = clamp(opts.pan ?? 0, -1, 1);
      out.connect(p);
      p.connect(dest);
      nodes.push(p);
    } else {
      out.connect(dest);
    }

    const osc = makeOsc('triangle', freq);
    osc.frequency.setValueAtTime(freq * 1.004, when);
    osc.frequency.exponentialRampToValueAtTime(freq, when + 0.16);
    const filt = track(ctx.createBiquadFilter());
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(2400, Math.max(900, freq * 3.6)), when);
    filt.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 1.15), when + Math.min(1.4, dur * 0.8));
    filt.Q.value = 0.8;
    const env = makeGain(0.0001);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(amp, when + 0.016);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(filt);
    filt.connect(env);
    env.connect(out);
    osc.start(when);
    osc.stop(when + dur + 0.05);
    nodes.push(osc, filt, env);

    const osc2 = makeOsc('sine', freq * 2.002);
    const env2 = makeGain(0.0001);
    env2.gain.setValueAtTime(0.0001, when);
    env2.gain.linearRampToValueAtTime(amp * 0.2, when + 0.02);
    env2.gain.exponentialRampToValueAtTime(0.0001, when + dur * 0.62);
    osc2.connect(env2);
    env2.connect(out);
    osc2.start(when);
    osc2.stop(when + dur + 0.05);
    nodes.push(osc2, env2);

    finishVoice(nodes, osc);
  }

  /** 带通 / 低通噪声扫频（open / close / turn / ending 的气声层）。 */
  function playNoiseSweep(when, opts = {}) {
    const dur = opts.dur ?? 0.4;
    const amp = opts.amp ?? 0.03;
    const from = opts.from ?? 400;
    const to = opts.to ?? 1200;
    const q = opts.q ?? 0.8;
    const type = opts.type || 'bandpass';
    const attack = opts.attack ?? Math.min(0.08, dur * 0.3);
    const dest = opts.dest || graph.sfxBus;
    const src = track(ctx.createBufferSource());
    src.buffer = graph.noiseBuffer;
    src.loop = true;
    const f = track(ctx.createBiquadFilter());
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(40, from), when);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, to), when + dur * 0.85);
    const env = makeGain(0.0001);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(amp, when + Math.max(0.005, attack));
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f);
    f.connect(env);
    env.connect(dest);
    const offset = Math.random() * Math.max(0.1, graph.noiseBuffer.duration - dur - 0.5);
    src.start(when, offset);
    src.stop(when + dur + 0.05);
    finishVoice([src, f, env], src);
  }

  /** 单个正弦声部（带可选滑音与 hold）：用于低鸣式的大鼓、底音、click 的小木点。 */
  function playTone(when, freq, opts = {}) {
    const amp = opts.amp ?? 0.06;
    const attack = Math.max(0.002, opts.attack ?? 0.02);
    const dur = Math.max(attack + 0.03, opts.dur ?? 0.5);
    const hold = Math.max(0, opts.hold ?? 0);
    const dest = opts.dest || graph.sfxBus;
    const nodes = [];
    const pan = makePan(opts.pan ?? 0);
    // makePan 总是返回节点（可能是 GainNode / StereoPannerNode）；统一当尾巴用。
    nodes.push(pan);
    pan.connect(dest);
    const osc = makeOsc(opts.type || 'sine', freq);
    if (typeof opts.to === 'number' && opts.to > 0) {
      osc.frequency.setValueAtTime(freq, when);
      osc.frequency.exponentialRampToValueAtTime(opts.to, when + (opts.glide ?? dur * 0.6));
    }
    const env = makeGain(0.0001);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(amp, when + attack);
    const holdEnd = Math.min(when + dur - 0.03, when + attack + hold);
    if (holdEnd > when + attack) env.gain.setValueAtTime(amp, holdEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(env);
    env.connect(pan);
    osc.start(when);
    osc.stop(when + dur + 0.05);
    nodes.push(osc, env);
    finishVoice(nodes, osc);
  }

  /* ---- 调度器 ----------------------------------------------------------- */

  function chimeGap() {
    const c = MOOD_SPECS[mood].chime;
    if (mood === 'ending' && endingStartedAt > 0 && ctx) {
      const e = ctx.currentTime - endingStartedAt;
      // ending 的钟铃短句已经提供了「渐强」的骨架；随机风铃只做点缀，保持稀疏。
      if (e < 12) return rand(2.8, 4.6);
      if (e < 24) return rand(3.2, 5.8);
      return rand(5.0, 8.5); // 落回安静：更稀
    }
    return rand(c.gap[0], c.gap[1]);
  }

  function pulseGap() {
    const h = MOOD_SPECS[mood].hum;
    return rand(h.gap[0], h.gap[1]);
  }

  function initialChimeDelay() {
    switch (mood) {
      case 'town':
        return rand(1.2, 2.1);
      case 'event':
        return rand(3.0, 4.5);
      case 'ending':
        return rand(2.2, 3.4);
      default:
        return rand(1.4, 2.2);
    }
  }

  function scheduleChime(when) {
    const c = MOOD_SPECS[mood].chime;
    if (Math.random() < c.rest) return; // 偶尔空一拍，让稀疏感更自然
    const notes = CHIME_SETS[c.notes] || CHIME_SETS.air;
    const isBell = Math.random() < c.bell;
    const f = pick(notes);
    const pan = rand(-0.55, 0.55);
    const amp = (isBell ? 0.075 : 0.058) * rand(0.74, 1.12);
    if (isBell) playBell(when, f, { amp, dur: rand(2.6, 4.0), pan, dest: graph.chimeFilter });
    else playPluck(when, f, { amp: amp * 0.92, dur: rand(1.5, 2.4), pan, dest: graph.chimeFilter });
    if (Math.random() < c.answer) {
      const f2 = pick(notes);
      const dt = rand(0.28, 0.55);
      if (isBell) playBell(when + dt, f2, { amp: amp * 0.55, dur: rand(2.2, 3.4), pan: -pan * 0.7, dest: graph.chimeFilter });
      else playPluck(when + dt, f2, { amp: amp * 0.55, dur: rand(1.2, 1.9), pan: -pan * 0.7, dest: graph.chimeFilter });
    }
  }

  /**
   * 低鸣脉动。两种形状：
   *   breath  —— 慢起慢落的一口气（title / town / ending）；
   *   heart   —— 「咚—咚」双拍心跳（event），突出旬事时的专注与脉搏。
   * 返回本次包络结束的音频时间，调度器据此排下一次。
   */
  function schedulePulse(when) {
    const h = MOOD_SPECS[mood].hum;
    const gp = graph.humPulse.gain;
    holdParam(gp, when);
    gp.setValueAtTime(HUM_BASE, when);
    if (h.pulse === 'heart') {
      const p1 = HUM_BASE + 0.62;
      gp.linearRampToValueAtTime(p1, when + 0.05);
      gp.exponentialRampToValueAtTime(HUM_BASE, when + 0.3);
      const t2 = when + 0.33;
      gp.setValueAtTime(HUM_BASE, t2);
      gp.linearRampToValueAtTime(HUM_BASE + 0.36, t2 + 0.05);
      gp.exponentialRampToValueAtTime(HUM_BASE, t2 + 0.34);
      return t2 + 0.34;
    }
    gp.linearRampToValueAtTime(h.peak, when + h.attack);
    gp.exponentialRampToValueAtTime(HUM_BASE, when + h.attack + h.decay);
    return when + h.attack + h.decay;
  }

  function tick() {
    try {
      if (!ctx || !graph || disposed || !enabled || hidden) return;
      if (ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (nextChimeAt < now - 0.5) nextChimeAt = now + 0.1;
      if (nextPulseAt < now - 0.5) nextPulseAt = now + 0.1;
      let guard = 0;
      while (nextChimeAt < now + LOOKAHEAD_SEC && guard++ < 6) {
        const w = Math.max(nextChimeAt, now + 0.02);
        try {
          scheduleChime(w);
        } catch (_) {}
        nextChimeAt = w + chimeGap();
      }
      guard = 0;
      while (nextPulseAt < now + LOOKAHEAD_SEC && guard++ < 6) {
        const w = Math.max(nextPulseAt, now + 0.02);
        try {
          const end = schedulePulse(w);
          lastPulseEnd = Math.max(lastPulseEnd, end);
          nextPulseAt = end + pulseGap();
        } catch (_) {
          nextPulseAt = w + 1.0;
        }
      }
    } catch (_) {}
  }

  function startScheduler() {
    if (!ctx || schedulerId != null) return;
    const now = ctx.currentTime;
    nextChimeAt = now + initialChimeDelay();
    nextPulseAt = now + (mood === 'event' ? 0.7 : 0.45);
    lastPulseEnd = 0;
    schedulerId = setInterval(tick, TICK_MS);
    tick();
  }

  function stopScheduler() {
    if (schedulerId != null) {
      clearInterval(schedulerId);
      schedulerId = null;
    }
  }

  /* ---- ending 的「渐强后落回安静」弧线 ----------------------------------- */

  function startEnding() {
    if (!ctx || !graph || disposed) return;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    endingStartedAt = now + 0.01;
    try {
      const a = graph.arc.gain;
      holdParam(a, now);
      a.linearRampToValueAtTime(1.04, now + 0.5);
      a.linearRampToValueAtTime(1.38, now + 6.5);
      a.linearRampToValueAtTime(1.28, now + 11.0);
      a.linearRampToValueAtTime(0.9, now + 22.0);
      a.setTargetAtTime(0.86, now + 22.0, 3.0);
    } catch (_) {}

    // 若调用方刚刚已经放了 sfx('ending') 的整套钟铃短句，就不再叠第二套；渐强弧线照常。
    if (endingSfxAt > 0 && now - endingSfxAt < 3) return;

    // 一段下行的五声钟铃短句：把「开阔」先亮出来，然后交给随机风铃慢慢落回去。
    const phrase = [
      [0.8, 293.66, 0.07, -0.2],
      [2.2, 440.0, 0.062, 0.2],
      [3.8, 587.33, 0.068, -0.1],
      [5.7, 739.99, 0.062, 0.25],
      [7.7, 880.0, 0.052, 0.0],
      [10.0, 659.25, 0.05, -0.25],
    ];
    for (const [dt, f, a, pan] of phrase) {
      try {
        const v = playBell(now + dt, f, { amp: a, dur: rand(3.4, 4.4), pan, dest: graph.chimeFilter });
        if (v) endingVoices.add(v);
      } catch (_) {}
    }
  }

  function resetEnding() {
    endingStartedAt = 0;
    for (const v of endingVoices) stopVoiceNow(v);
    endingVoices.clear();
    if (!ctx || !graph) return;
    const now = ctx.currentTime;
    try {
      const a = graph.arc.gain;
      holdParam(a, now);
      if (ctx.state === 'running') a.setTargetAtTime(1, now, 0.5);
      else a.setValueAtTime(1, now);
    } catch (_) {}
  }

  /* ---- 可见性：切后台淡出并挂起，回前台恢复（不占后台 CPU） ---------------- */

  function attachVisibility() {
    if (visibilityHandler || typeof document === 'undefined' || !document.addEventListener) return;
    try {
      hidden = !!(document.hidden || document.visibilityState === 'hidden');
    } catch (_) {
      hidden = false;
    }
    visibilityHandler = () => {
      try {
        handleVisibility();
      } catch (_) {}
    };
    try {
      document.addEventListener('visibilitychange', visibilityHandler);
    } catch (_) {
      visibilityHandler = null;
    }
  }

  function detachVisibility() {
    if (visibilityHandler && typeof document !== 'undefined' && document.removeEventListener) {
      try {
        document.removeEventListener('visibilitychange', visibilityHandler);
      } catch (_) {}
    }
    visibilityHandler = null;
  }

  function handleVisibility() {
    if (disposed || !ctx || !graph) return;
    let isHidden = false;
    try {
      isHidden = !!(document.hidden || document.visibilityState === 'hidden');
    } catch (_) {}
    if (isHidden === hidden) return;
    hidden = isHidden;
    const now = ctx.currentTime;
    if (hidden) {
      stopScheduler();
      rampParam(graph.duck.gain, 0.0001, 0.3);
      later(() => {
        // 若这期间又回到前台（hidden=false）或已被重新 enable，就不要再挂起。
        if (!hidden && enabled) return;
        if (disposed || !ctx) return;
        try {
          if (ctx.state === 'running' && typeof ctx.suspend === 'function') {
            const p = ctx.suspend();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } catch (_) {}
      }, 380);
    } else if (enabled) {
      let p = null;
      try {
        p = ctx.state === 'running' ? Promise.resolve() : Promise.resolve(ctx.resume());
      } catch (_) {
        p = Promise.resolve();
      }
      Promise.resolve(p)
        .then(() => {
          if (disposed || !enabled || hidden || !ctx || !graph) return;
          rampParam(graph.duck.gain, 1, 0.6);
          if (schedulerId == null) {
            const t = ctx.currentTime;
            nextChimeAt = t + initialChimeDelay();
            nextPulseAt = t + 0.45;
            lastPulseEnd = 0;
            schedulerId = setInterval(tick, TICK_MS);
            tick();
          }
          if (mood === 'ending' && !endingStartedAt) startEnding();
        })
        .catch(() => {});
    } else {
      rampParam(graph.duck.gain, 1, 0.2);
    }
    void now;
  }

  /* ---- 启停 ------------------------------------------------------------- */

  function fadeIn() {
    if (!ctx || !graph) return;
    const now = ctx.currentTime;
    try {
      holdParam(graph.master.gain, now);
      graph.master.gain.linearRampToValueAtTime(MASTER_LEVEL, now + FADE_IN_SEC);
    } catch (_) {}
    try {
      holdParam(graph.duck.gain, now);
      graph.duck.gain.linearRampToValueAtTime(hidden ? 0.0001 : 1, now + 0.35);
    } catch (_) {}
  }

  /**
   * await resume()，但加一个 2s 超时兜底。
   * 若 enable() 被放在非用户手势里调用，某些浏览器会让 resume() 一直 pending；
   * 此时我们按「失败」处理（返回 false），而不是让调用方永远等下去。
   */
  function awaitResume(c, ms = 2000) {
    return new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = (v) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        resolve(v);
      };
      timer = setTimeout(() => finish(false), ms);
      try {
        if (typeof c.resume !== 'function') {
          finish(true);
          return;
        }
        Promise.resolve(c.resume()).then(
          () => finish(true),
          () => finish(false)
        );
      } catch (_) {
        finish(false);
      }
    });
  }

  async function doEnable(gen, AC) {
    let phase = 'resume';
    try {
      if (!ctx) {
        phase = 'build';
        const Ctor = AC || getAudioContextCtor();
        if (!Ctor) {
          if (gen === opGen) enabled = false;
          return false;
        }
        try {
          ctx = new Ctor({ latencyHint: 'playback' });
        } catch (_) {
          ctx = new Ctor();
        }
        buildGraph();
        attachVisibility();
        phase = 'resume';
      }
      // 按契约始终在 enable() 内 await resume()（即使构造后已是 running，也等它落定）。
      // awaitResume 带 2s 超时：非手势调用时 resume 可能永远 pending，不能把调用方卡死。
      if (typeof ctx.resume === 'function') await awaitResume(ctx, 2000);
      if (disposed || gen !== opGen || !enabled) return false;
      if (ctx.state !== 'running') {
        if (gen === opGen) enabled = false;
        stopScheduler();
        return false;
      }
      if (!hidden) startScheduler();
      fadeIn();
      if (mood === 'ending' && !endingStartedAt) startEnding();
      return true;
    } catch (_) {
      if (phase === 'build') hardTeardown();
      if (gen === opGen) enabled = false;
      try {
        stopScheduler();
      } catch (_) {}
      return false;
    }
  }

  function enable() {
    try {
      if (disposed) return Promise.resolve(false);
      if (enablePromise) return enablePromise;
      if (enabled && ctx && ctx.state === 'running' && schedulerId != null) return Promise.resolve(true);
      const AC = ctx ? null : getAudioContextCtor();
      if (!ctx && !AC) return Promise.resolve(false);
      enabled = true;
      const gen = ++opGen;
      const p = doEnable(gen, AC);
      enablePromise = p;
      // 无论成功失败都清掉 in-flight 标记；用 then 接住 rejection，避免 unhandledrejection。
      p.then(
        () => {
          if (enablePromise === p) enablePromise = null;
        },
        () => {
          if (enablePromise === p) enablePromise = null;
        }
      );
      return p;
    } catch (_) {
      enabled = false;
      return Promise.resolve(false);
    }
  }

  function disable() {
    try {
      if (disposed) return Promise.resolve(false);
      if (!enabled && (!ctx || ctx.state !== 'running')) return Promise.resolve(false);
      enabled = false;
      const gen = ++opGen;
      stopScheduler();
      const c = ctx;
      if (c && graph) rampParam(graph.master.gain, 0.0001, FADE_OUT_SEC);
      return new Promise((resolve) => {
        later(() => {
          if (disposed || gen !== opGen || enabled) {
            resolve(false);
            return;
          }
          if (!c) {
            resolve(true);
            return;
          }
          try {
            if (c.state === 'running' && typeof c.suspend === 'function') {
              Promise.resolve(c.suspend()).then(
                () => resolve(true),
                () => resolve(true)
              );
            } else {
              resolve(true);
            }
          } catch (_) {
            resolve(true);
          }
        }, SUSPEND_AFTER_FADE_MS);
      });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function toggle() {
    try {
      if (disposed) return false;
      if (enabled) {
        void disable().catch(() => {});
        return false;
      }
      void enable().catch(() => {});
      return enabled; // enable() 在同步阶段已把意图置 true（除非 AudioContext 不可用）
    } catch (_) {
      return false;
    }
  }

  function isEnabled() {
    return !!enabled && !disposed;
  }

  function setMood(next) {
    try {
      if (disposed || !VALID_MOODS.has(next)) return;
      if (next === mood) return;
      const prev = mood;
      mood = next;
      if (!ctx || !graph) return;
      const running = ctx.state === 'running' && enabled && !hidden;
      if (running) {
        applyMood(next, false);
        if (prev === 'ending' && next !== 'ending') resetEnding();
        if (next === 'ending') startEnding();
        const now = ctx.currentTime;
        // 让新 mood 的风铃 / 脉动尽快露面，而不是等旧 mood 的长间隔走完。
        nextChimeAt = now + Math.max(0.6, Math.min(chimeGap(), 2.4));
        nextPulseAt = Math.max(now + 0.25, lastPulseEnd + 0.2);
      } else {
        // 挂起 / 未启用时直接落值，等 enable 时从正确的 mood 开始。
        applyMood(next, true);
        if (prev === 'ending' && next !== 'ending') resetEnding();
        else if (next === 'ending') endingStartedAt = 0;
        try {
          if (graph.arc) {
            holdParam(graph.arc.gain, ctx.currentTime);
            graph.arc.gain.setValueAtTime(1, ctx.currentTime);
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  /* ---- 短音效 ----------------------------------------------------------- */

  function sfxClick(t) {
    // 指尖敲在夯土 / 木头上：一个很短的小木点 + 一点滤过的噪声。
    playTone(t, 340, { amp: 0.095, attack: 0.004, dur: 0.085, to: 210, glide: 0.06 });
    playNoiseSweep(t, { from: 1700, to: 1100, dur: 0.045, amp: 0.032, q: 1.4, attack: 0.004 });
  }

  function sfxChoice(t) {
    // 两个上行的暖拨弦 + 一声几乎听不见的高铃：像在心里点了一下头。
    playPluck(t, 293.66, { amp: 0.1, dur: 0.9, pan: -0.12, dest: graph.sfxBus });
    playPluck(t + 0.11, 440.0, { amp: 0.09, dur: 1.0, pan: 0.14, dest: graph.sfxBus });
    playBell(t + 0.12, 587.33, { amp: 0.034, dur: 1.7, pan: 0.08, dest: graph.sfxBus });
  }

  function sfxChime(t) {
    playBell(t, pick(CHIME_SETS.air), { amp: 0.1, dur: 3.1, pan: rand(-0.25, 0.25), dest: graph.sfxBus });
  }

  function sfxTurn(t) {
    // 换旬：低沉的小磬 + 一口气 + 一声铃。不用锣那种大动静，慢一点。
    playTone(t, 146.83, { amp: 0.105, attack: 0.05, dur: 2.6, to: 142.0, glide: 2.4 });
    playTone(t, 220.0, { amp: 0.06, attack: 0.07, dur: 2.2, to: 214.0, glide: 2.0 });
    playTone(t, 293.66, { amp: 0.035, attack: 0.09, dur: 1.8 });
    playNoiseSweep(t, { from: 280, to: 720, dur: 1.5, amp: 0.045, q: 0.7, attack: 0.35 });
    playBell(t + 0.24, 587.33, { amp: 0.055, dur: 3.0, pan: 0.12, dest: graph.sfxBus });
    playBell(t + 0.9, 739.99, { amp: 0.028, dur: 2.6, pan: -0.2, dest: graph.sfxBus });
  }

  function sfxOpen(t) {
    // 打开面板：往上走的空气 + 一声短拨弦。
    playNoiseSweep(t, { from: 360, to: 1350, dur: 0.36, amp: 0.05, q: 0.8, attack: 0.12 });
    playPluck(t + 0.02, 440.0, { amp: 0.058, dur: 0.85, pan: 0.1, dest: graph.sfxBus });
    playBell(t + 0.12, 659.25, { amp: 0.036, dur: 1.6, pan: -0.12, dest: graph.sfxBus });
  }

  function sfxClose(t) {
    // 合上：往下收的空气 + 低一点的拨弦。
    playNoiseSweep(t, { from: 1150, to: 330, dur: 0.3, amp: 0.042, q: 0.8, attack: 0.05 });
    playPluck(t, 293.66, { amp: 0.06, dur: 0.8, pan: -0.08, dest: graph.sfxBus });
    playTone(t, 146.83, { amp: 0.05, attack: 0.02, dur: 0.5 });
  }

  function sfxEnding(t) {
    // 结局：低音缓起 + 六声五声钟铃。这是全作里唯一允许「开阔」的短音效。
    // 主创的接入顺序是 syncMood()（mood 已切到 ending）→ playSfx('ending')：
    // mood 已经自带六声短句与 22 秒渐强，这里只补一层低音与一记低铃，避免两套钟铃叠成一片。
    const arcActive = mood === 'ending' && endingStartedAt > 0 && ctx && ctx.currentTime - endingStartedAt < 12;
    if (arcActive) {
      // 低音用 2.5s 左右的慢起，融进 mood 的渐强里，而不是在开头砸出一个比峰值还响的鼓包。
      playTone(t, 73.42, { amp: 0.035, attack: 2.6, hold: 0.5, dur: 7.2 });
      playTone(t + 0.12, 110.0, { amp: 0.022, attack: 2.8, hold: 0.4, dur: 6.8 });
      playTone(t + 0.25, 146.83, { amp: 0.013, attack: 3.0, hold: 0.3, dur: 6.0 });
      playNoiseSweep(t, { from: 260, to: 700, dur: 6.0, amp: 0.012, q: 0.6, attack: 3.0 });
      playBell(t + 0.5, 293.66, { amp: 0.045, dur: 4.4, pan: -0.1, dest: graph.sfxBus });
      return;
    }
    endingSfxAt = ctx ? ctx.currentTime : 0;
    playTone(t, 73.42, { amp: 0.17, attack: 1.5, hold: 1.4, dur: 7.5 });
    playTone(t + 0.15, 110.0, { amp: 0.11, attack: 1.6, hold: 1.2, dur: 7.0 });
    playTone(t + 0.3, 146.83, { amp: 0.07, attack: 1.8, hold: 1.0, dur: 6.0 });
    playTone(t + 0.45, 184.997, { amp: 0.048, attack: 2.0, hold: 0.8, dur: 5.5 });
    playNoiseSweep(t, { from: 260, to: 700, dur: 6.5, amp: 0.04, q: 0.6, attack: 2.4 });
    const phrase = [
      [0.25, 587.33, 0.095],
      [0.95, 880.0, 0.075],
      [1.75, 739.99, 0.08],
      [2.75, 659.25, 0.068],
      [4.0, 587.33, 0.062],
      [5.7, 880.0, 0.046],
    ];
    for (const [dt, f, a] of phrase) {
      playBell(t + dt, f, { amp: a, dur: 4.2, pan: rand(-0.2, 0.2), dest: graph.sfxBus });
    }
  }

  const SFX_PLAYERS = {
    click: sfxClick,
    choice: sfxChoice,
    chime: sfxChime,
    turn: sfxTurn,
    open: sfxOpen,
    close: sfxClose,
    ending: sfxEnding,
  };

  function sfx(name) {
    try {
      if (disposed || !enabled || !ctx || !graph) return false;
      if (!VALID_SFX.has(name)) return false;
      if (ctx.state !== 'running') return false;
      const player = SFX_PLAYERS[name];
      if (!player) return false;
      player(ctx.currentTime + 0.018);
      return true;
    } catch (_) {
      return false;
    }
  }

  /* ---- 释放 ------------------------------------------------------------- */

  function dispose() {
    try {
      if (disposed) return Promise.resolve();
      disposed = true;
      enabled = false;
      opGen++;
      enablePromise = null;
      hardTeardown();
    } catch (_) {
      /* dispose() 契约：永不抛错；即便收尾中途出错也要把状态钉在 disposed。 */
      disposed = true;
      enabled = false;
    }
    return Promise.resolve();
  }

  /* ---- 契约 API ---------------------------------------------------------- */
  return {
    enable,
    disable,
    toggle,
    isEnabled,
    setMood,
    sfx,
    dispose,
  };
}

export default createSoundscape;
