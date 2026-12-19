// 《金稔纪 · 万穗长明》主屏 3D —— 天光与气息
// 天穹着色器（渐变 + 日盘 + 卷云 + 星）、镰月、云、飞鸟、雨、雪、光尘、炊烟、灶火/烽火。
// 所有粒子与云都不在每帧 new 对象；烟/雪用 JS 更新少量 Float32 缓冲，雨/光尘在顶点着色器里动。
import * as THREE from '../../vendor/three.module.js';
import {
  TAU, clamp, lerp, smoothstep, makeRng, rr, pick,
  createRadialTexture, createMoonTexture, makeCloudTexture, makeSmokeTexture, createPuffMaterial,
} from './farm-utils.js';

const _v = new THREE.Vector3();

// ---------- 天穹 ----------
export function createSky() {
  const geo = new THREE.SphereGeometry(330, 36, 22);
  const uniforms = {
    uTop: { value: new THREE.Color('#5d7f9f') },
    uMid: { value: new THREE.Color('#f7cf8a') },
    uHorizon: { value: new THREE.Color('#ffe0a0') },
    uSunColor: { value: new THREE.Color('#ffd27a') },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.28, -0.62).normalize() },
    uCloud: { value: 0.3 },
    uCloudColor: { value: new THREE.Color('#ffe9c0') },
    uNight: { value: 0.0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform vec3 uTop, uMid, uHorizon, uSunColor, uCloudColor, uSunDir;
      uniform float uCloud, uNight, uTime;
      varying vec3 vDir;

      float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm2(vec2 p) {
        float s = 0.0, a = 0.55;
        for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        // 长明庄是俯视 diorama：把“可见的上缘带”当作虚拟天空来上色（真实地平线在镜头之外）
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.5, -0.34, h));
        col = mix(col, uTop, smoothstep(-0.38, -0.22, h));
        // 靠近远山的地平带添一层暖光
        col += uSunColor * 0.10 * smoothstep(-0.42, -0.26, h) * (1.0 - smoothstep(-0.24, -0.06, h));
        // 日盘与光晕
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 8.0) * 0.3 + pow(sd, 42.0) * 0.55);
        col += uSunColor * smoothstep(0.99945, 0.99982, sd) * 2.1;
        // 卷云（横在远山背后的天带上）
        float az = atan(d.x, d.z);
        vec2 q = vec2(az * 2.4 + uTime * 0.005, h * 5.4 + az * 0.55);
        float n = fbm2(q);
        float band = smoothstep(-0.42, -0.30, h) * (1.0 - smoothstep(-0.24, -0.13, h));
        float cov = smoothstep(0.55 - uCloud * 0.3, 0.79, n + uCloud * 0.12);
        float cloud = cov * band;
        vec3 cc = mix(uCloudColor * 0.82, uCloudColor * 1.12, smoothstep(0.35, 0.8, n));
        col = mix(col, cc, cloud * (0.34 + uCloud * 0.55));
        // 星（夜里 / 夜雨）
        if (uNight > 0.01) {
          vec2 sc = floor(vec2(az * 70.0, h * 110.0));
          float rr = hash21(sc);
          float tw = 0.55 + 0.45 * sin(uTime * 1.6 + rr * 40.0);
          float star = step(0.986, rr) * smoothstep(-0.42, -0.3, h) * tw;
          col += vec3(0.95, 0.92, 0.82) * star * uNight * 1.2;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky-dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, mat, uniforms };
}

// ---------- 天空装饰：镰月、星、太阳光晕、云 ----------
export function createSkyProps({ root, camera, glowTex }) {
  // 镰月
  const moonTex = createMoonTexture(256);
  const moonMat = new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0.8, color: '#fff3d8' });
  const moon = new THREE.Sprite(moonMat);
  moon.scale.set(30, 30, 1);
  moon.renderOrder = 9;
  root.add(moon);
  // 星点（夜雨 / 冬暮才亮）
  const starGeo = new THREE.BufferGeometry();
  const srng = makeRng(99);
  const sp = [];
  for (let i = 0; i < 420; i++) {
    const a = srng() * TAU;
    const yy = rr(srng, -130, 48);
    const rr0 = Math.sqrt(Math.max(1, 300 * 300 - yy * yy));
    sp.push(Math.cos(a) * rr0, yy, Math.sin(a) * rr0);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starTex = createRadialTexture(32, [[0, 1], [0.3, 0.75], [1, 0]]);
  const starMat = new THREE.PointsMaterial({ map: starTex, size: 2.2, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false, color: '#fff2d6', blending: THREE.AdditiveBlending, toneMapped: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = 0;
  root.add(stars);
  // 太阳外晕
  const sunMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ffd992', transparent: true, opacity: 0.5, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const sunGlow = new THREE.Sprite(sunMat);
  sunGlow.scale.set(85, 85, 1);
  sunGlow.renderOrder = 0;
  root.add(sunGlow);

  // 云
  const cloudTex = makeCloudTexture(13);
  const cloudDefs = [
    [-46, 8.6, -43, 25, 0.85, 0.0], [-22, 7.2, -40, 20, 0.6, 1.3], [6, 8.4, -44, 22, 0.75, 2.4],
    [30, 9.6, -47, 22, 0.7, 3.6], [-68, 8.2, -41, 22, 0.72, 4.4], [56, 8.8, -45, 21, 0.66, 5.3],
    [-30, 11.4, -55, 25, 0.6, 0.6], [20, 11.0, -53, 23, 0.6, 1.7], [0, 13.2, -63, 28, 0.55, 2.9],
    [41, 12.6, -58, 24, 0.55, 3.9],
  ];
  const clouds = [];
  for (const [x, y, z, sc, op, ph] of cloudDefs) {
    const m = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: op * 0.5, depthWrite: false, fog: false, color: '#fff1d6' });
    const s = new THREE.Sprite(m);
    s.position.set(x, y, z);
    s.scale.set(sc, sc * 0.4, 1);
    s.userData = { baseX: x, baseY: y, baseZ: z, op, speed: 0.28 + ph * 0.09, ph };
    root.add(s);
    clouds.push(s);
  }
  // 山腰薄雾
  const mistDefs = [[8.0, 4.6, -14.2, 18, 0.24], [14.5, 5.4, -15.5, 17, 0.22], [-7.0, 3.6, -16.5, 17, 0.2], [-1.5, 2.8, -16.0, 16, 0.16], [2.4, 7.6, -22, 20, 0.18], [12.6, 7.6, -18.5, 18, 0.2]];
  const mists = [];
  for (const [x, y, z, sc, op] of mistDefs) {
    const m = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: op, depthWrite: false, fog: false, color: '#fff0d4' });
    const s = new THREE.Sprite(m);
    s.position.set(x, y, z);
    s.scale.set(sc, sc * 0.3, 1);
    s.userData = { baseX: x, op, ph: x * 0.4 + z };
    root.add(s);
    mists.push(s);
  }

  function update(t, dt, atmo) {
    // 镰月：挂在天空固定方向（随相机平移）
    const md = atmo.moonDir || [-0.5, 0.46, -0.74];
    _v.set(md[0], md[1], md[2]).normalize().multiplyScalar(310).add(camera.position);
    moon.position.copy(_v);
    moonMat.opacity = Math.min(1, (atmo.moonOpacity ?? 0.7) * 1.25);
    stars.position.copy(camera.position);
    starMat.opacity = atmo.stars ?? 0;
    // 太阳光晕
    const sd = atmo.sunDir;
    _v.set(sd[0], sd[1], sd[2]).normalize().multiplyScalar(300).add(camera.position);
    sunGlow.position.copy(_v);
    sunMat.opacity = atmo.sunGlow ?? 0.45;
    sunMat.color.copy(atmo.sunColor);
    // 云漂移
    for (const c of clouds) {
      const u = c.userData;
      u.baseX += dt * u.speed * (0.5 + (atmo.wind ?? 1) * 0.6);
      if (u.baseX > 100) u.baseX = -100;
      c.position.x = u.baseX + Math.sin(t * 0.05 + u.ph) * 2.0;
      c.position.y = u.baseY + Math.sin(t * 0.07 + u.ph * 1.7) * 0.8;
      c.material.opacity = u.op * (0.28 + (atmo.cloud ?? 0.4) * 0.72);
      c.material.color.copy(atmo.cloudColor);
    }
    for (const s of mists) {
      const u = s.userData;
      s.position.x = u.baseX + Math.sin(t * 0.045 + u.ph) * 2.4;
      s.material.opacity = u.op * (0.5 + (atmo.mist ?? 0.6) * 0.9);
      s.material.color.copy(atmo.mistColor || atmo.fogColor);
    }
  }
  return { moon, stars, sunGlow, clouds, mists, update };
}

// ---------- 雨（LineSegments，顶点着色器里下落） ----------
export function createRain({ root }) {
  const N = 760;
  const pos = new Float32Array(N * 6), seed = new Float32Array(N * 2), end = new Float32Array(N * 2);
  const rng = makeRng(717);
  for (let i = 0; i < N; i++) {
    const x = rr(rng, -30, 30), y = rr(rng, 0, 22), z = rr(rng, -24, 20);
    const s = rng();
    for (let k = 0; k < 2; k++) {
      pos[i * 6 + k * 3] = x; pos[i * 6 + k * 3 + 1] = y; pos[i * 6 + k * 3 + 2] = z;
      seed[i * 2 + k] = s; end[i * 2 + k] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: {
      uTime: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#c5d8e8') }, uWind: { value: 1.0 },
    },
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uWind;
      attribute float aSeed; attribute float aEnd;
      varying float vA;
      void main() {
        vec3 p = position;
        float sp = 13.0 + aSeed * 7.0;
        p.y = mod(position.y - uTime * sp + 5.0, 22.0) - 1.0;
        p.x += uWind * (22.0 - p.y) * 0.055 + (aSeed - 0.5) * 2.0;
        p.x += aEnd * 0.16 * uWind;
        p.y += aEnd * 0.52;
        vA = 0.3 + aSeed * 0.55;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity; varying float vA;
      void main() {
        gl_FragColor = vec4(uColor, vA * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 5;
  root.add(lines);
  return { lines, mat, update(dt, amount, wind, slow) {
    const a = clamp(amount, 0, 1);
    lines.visible = a > 0.02;
    if (!lines.visible) return;
    mat.uniforms.uTime.value += dt * (slow ? 0.22 : 1) * (0.75 + wind * 0.3);
    mat.uniforms.uOpacity.value = a * 0.62;
    mat.uniforms.uWind.value = 0.6 + wind * 0.7;
  } };
}

// ---------- 雪（Points，JS 更新） ----------
export function createSnow({ root }) {
  const N = 430;
  const rng = makeRng(505);
  const base = new Float32Array(N * 3); const pos = new Float32Array(N * 3);
  const state = [];
  for (let i = 0; i < N; i++) {
    const x = rr(rng, -26, 26), y = rr(rng, 0, 19), z = rr(rng, -20, 18);
    base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    state.push({ x, y, z, sp: rr(rng, 0.7, 1.8), ph: rng() * TAU, sw: rr(rng, 0.3, 1.1) });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = createRadialTexture(48, [[0, 1], [0.32, 0.85], [0.7, 0.28], [1, 0]]);
  const mat = new THREE.PointsMaterial({ map: tex, size: 0.26, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false, color: '#f4f8ff', toneMapped: false, blending: THREE.NormalBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 4;
  root.add(points);
  let relTime = 0;
  return { points, mat, update(dt, amount, wind, slow) {
    const a = clamp(amount, 0, 1);
    points.visible = a > 0.02;
    if (!points.visible) return;
    mat.opacity = a * 0.9;
    if (slow) return;
    const p = geo.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const s = state[i];
      s.y -= dt * s.sp * (0.75 + wind * 0.25);
      s.x += dt * (wind * 0.75 + Math.sin(relTime * 0.9 + s.ph) * 0.45 * s.sw);
      s.z += dt * Math.sin(relTime * 0.6 + s.ph * 1.7) * 0.2;
      if (s.y < 0.05) { s.y += 19; s.x = rr(rng, -26, 26); s.z = rr(rng, -20, 18); }
      if (s.x > 27) s.x -= 53; else if (s.x < -27) s.x += 53;
      p[i * 3] = s.x; p[i * 3 + 1] = s.y; p[i * 3 + 2] = s.z;
    }
    geo.attributes.position.needsUpdate = true;
    relTime += dt;
  } };
}

// ---------- 光尘（顶点着色器） ----------
export function createMotes({ root, pxScale = 1 }) {
  const N = 210;
  const rng = makeRng(313);
  const pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = rr(rng, -17, 17);
    pos[i * 3 + 1] = rr(rng, 0.5, 8.5);
    pos[i * 3 + 2] = rr(rng, -10, 13);
    seed[i] = rng();
    size[i] = rr(rng, 0.8, 2.6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const tex = createRadialTexture(48, [[0, 1], [0.3, 0.62], [0.7, 0.2], [1, 0]]);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.5 }, uTex: { value: tex }, uColor: { value: new THREE.Color('#ffe6a6') }, uPx: { value: pxScale } },
    vertexShader: /* glsl */`
      uniform float uTime, uPx;
      attribute float aSeed, aSize;
      varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime + aSeed * 20.0;
        p.x += sin(t * 0.24 + aSeed * 9.0) * 1.1;
        p.y += sin(t * 0.34 + aSeed * 13.0) * 0.6 + mod(t * 0.15 + aSeed * 2.0, 1.0) * 0.7;
        p.z += cos(t * 0.21 + aSeed * 7.0) * 1.1;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPx * (120.0 / max(4.0, -mv.z));
        vA = 0.45 + 0.55 * sin(t * 1.7 + aSeed * 30.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform vec3 uColor; uniform float uOpacity;
      varying float vA;
      void main() {
        float a = texture2D(uTex, gl_PointCoord).a * vA * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  root.add(points);
  return { points, mat, update(dt, amount, slow) {
    mat.uniforms.uTime.value += dt * (slow ? 0.12 : 1);
    mat.uniforms.uOpacity.value = amount * 0.85;
    points.visible = amount > 0.03;
  } };
}

// ---------- 飞鸟（InstancedMesh，V 形剪影） ----------
export function createBirds({ root }) {
  const n = 9;
  // 一只鸟：两片三角翼 + 小身
  const p = [];
  const tri = (a, b, c) => p.push(...a, ...b, ...c);
  tri([0, 0, 0.16], [-0.62, 0.1, -0.1], [0, 0, -0.12]);
  tri([0, 0, 0.16], [0, 0, -0.12], [0.62, 0.1, -0.1]);
  tri([0, 0.03, 0.2], [-0.06, 0, -0.16], [0.06, 0, -0.16]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ color: '#3a3029', side: THREE.DoubleSide, transparent: true, opacity: 0.82, fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  mesh.name = 'birds';
  root.add(mesh);
  const dummy = new THREE.Object3D();
  const birds = [];
  for (let i = 0; i < n; i++) {
    const inV = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    birds.push({ off: inV, drift: i * 0.06, ph: i * 1.31, flap: 5.2 + (i % 3) * 0.7 });
  }
  function update(t, dt, slow) {
    const tt = slow ? t * 0.15 : t;
    const a0 = tt * 0.042 + 0.4;
    const R = 34, cx = 2, cz = -4;
    for (let i = 0; i < n; i++) {
      const b = birds[i];
      // 一字 / 人字：沿切向错开
      const a = a0 + b.off * 0.045 + b.drift * 0.5;
      const r = R + Math.abs(b.off) * 1.3;
      const x = cx + Math.cos(a) * r * 1.2;
      const z = cz + Math.sin(a) * r * 0.62;
      const y = 17.5 + Math.sin(a * 2.1 + b.ph) * 1.2 + Math.abs(b.off) * 0.22;
      dummy.position.set(x, y, z);
      const vx = -Math.sin(a) * 1.2, vz = Math.cos(a) * 0.62;
      dummy.rotation.set(0, Math.atan2(vx, vz), Math.sin(a * 1.7 + b.ph) * 0.16);
      const fl = 0.42 + 0.62 * Math.abs(Math.sin(tt * b.flap + b.ph));
      dummy.scale.set(1.25, fl * 1.4, 1.25);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}

// ---------- 烟 / 蒸汽 / 火星（Points，自带小粒子池） ----------
export function createPuffPool({ root, origin, count = 24, life = 7, rise = 5, spread = 0.7, wind = 0.6,
  size0 = 2.0, size1 = 7.0, alpha = 0.42, color = '#f3e6d2', additive = false, seed = 1, driftY = 0.2 }) {
  const rng = makeRng(seed);
  const pos = new Float32Array(count * 3);
  const al = new Float32Array(count);
  const sz = new Float32Array(count);
  const parts = [];
  for (let i = 0; i < count; i++) {
    parts.push({ age: rng() * life, ox: rr(rng, -spread, spread) * 0.5, oz: rr(rng, -spread, spread) * 0.5, wph: rng() * TAU, ws: rr(rng, 0.4, 1.1), sz: rr(rng, 0.7, 1.25) });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  const smokeTex = makeSmokeTexture(128);
  const mat = createPuffMaterial(smokeTex, { additive, color });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 7;
  root.add(points);
  let acc = 0;
  return {
    points, mat,
    update(t, dt, active = 1, windMul = 1, slow = false) {
      if (active <= 0.001) { points.visible = false; return; }
      points.visible = true;
      mat.uniforms.uOpacity.value = active;
      const step = slow ? dt * 0.18 : dt;
      for (let i = 0; i < count; i++) {
        const p = parts[i];
        p.age += step;
        if (p.age > life) { p.age -= life; p.ox = rr(rng, -spread, spread) * 0.5; p.oz = rr(rng, -spread, spread) * 0.5; }
        const k = p.age / life;
        const riseY = rise * (k * k * 0.55 + k * 0.45);
        const sway = Math.sin(t * 0.7 + p.wph + k * 4.0) * spread * (0.25 + k * 0.9);
        const wx = wind * windMul * (k * k) * 3.2;
        pos[i * 3] = origin[0] + p.ox + sway + wx;
        pos[i * 3 + 1] = origin[1] + riseY + Math.sin(t * 0.9 + p.wph) * 0.15;
        pos[i * 3 + 2] = origin[2] + p.oz + Math.cos(t * 0.6 + p.wph) * spread * 0.4 + windMul * k * k * 0.8;
        const fadeIn = smoothstep(0.0, 0.12, k);
        const fadeOut = 1 - smoothstep(0.55, 1.0, k);
        al[i] = alpha * fadeIn * fadeOut;
        sz[i] = lerp(size0, size1, Math.pow(k, 0.8)) * p.sz;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
    },
  };
}

// ---------- 灶火 / 烽火（火焰锥 + 光晕 + 点光；war 时变大 + 烟 + 火星） ----------
export function createFire({ root, fire, glowTex }) {
  const grp = new THREE.Group();
  grp.position.set(fire.x, fire.y, fire.z);
  grp.visible = false;
  root.add(grp);
  const flameMatOuter = new THREE.MeshBasicMaterial({ color: '#ff7a27', transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const flameMatInner = new THREE.MeshBasicMaterial({ color: '#ffd56a', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const c1 = new THREE.ConeGeometry(0.36, 1.25, 6, 2, true); c1.translate(0, 0.62, 0);
  const c2 = new THREE.ConeGeometry(0.34, 1.1, 6, 2, true); c2.translate(0, 0.55, 0);
  const o1 = new THREE.Mesh(c1, flameMatOuter);
  const o2 = new THREE.Mesh(c2, flameMatOuter);
  o2.rotation.y = Math.PI / 3;
  const i1 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 5, 2, true).translate(0, 0.4, 0), flameMatInner);
  i1.position.y = 0.03;
  grp.add(o1, o2, i1);
  // 光晕
  const haloMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ff9a3c', transparent: true, opacity: 0.8, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const halo = new THREE.Sprite(haloMat);
  halo.position.y = 0.55;
  halo.scale.set(4.2, 4.2, 1);
  grp.add(halo);
  // 点光（只在 war 时挂进 scene）
  const light = new THREE.PointLight('#ff9a4a', 0, 16, 2);
  light.position.set(fire.x, fire.y + 0.7, fire.z);

  let attached = false;
  function update(t, dt, war) {
    grp.visible = war;
    if (war) {
      if (!attached) { root.add(light); attached = true; }
      const f1 = 0.85 + 0.22 * Math.sin(t * 9.1) + 0.12 * Math.sin(t * 15.7 + 1.2);
      const f2 = 0.9 + 0.2 * Math.sin(t * 7.3 + 2.1);
      grp.scale.set(1.0 + 0.08 * Math.sin(t * 11), f1, 1.0);
      o1.scale.setScalar(f2);
      o2.scale.set(f2 * 0.9, f2 * 1.05, f2 * 0.9);
      i1.scale.setScalar(0.9 + 0.16 * Math.sin(t * 12 + 0.7));
      o1.rotation.y = t * 1.6; o2.rotation.y = -t * 1.2;
      haloMat.opacity = 0.62 + 0.22 * Math.sin(t * 8.3);
      light.intensity = 22 + 9 * Math.sin(t * 7.7) + 5 * Math.sin(t * 13.1);
    } else {
      if (attached) { root.remove(light); attached = false; }
    }
  }
  return { grp, halo, light, update };
}
