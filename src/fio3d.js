/*
 * O fio em 3D: milhares de pontos que formam um nó em volta da foto da Tainara
 * (o ciclo que sempre volta). Ao rolar, o nó se desfaz numa fita solta; no fim
 * da página os pontos se reúnem num círculo calmo em volta do botão final.
 *
 * Build: npm run build (esbuild empacota só as partes do three.js usadas).
 */
import {
  WebGLRenderer, Scene, OrthographicCamera, BufferGeometry,
  BufferAttribute, ShaderMaterial, Points, Color, NormalBlending
} from 'three';

const vert = /* glsl */`
  attribute float aT;
  attribute vec3 aRnd;
  uniform float uTime, uKnot, uRing, uSize, uR, uRingR, uDpr;
  uniform vec2 uKnotC, uRingC, uMouse, uTilt, uView;
  uniform vec4 uOccA, uOccB, uTagA, uTagB; // foto e botão: o fio passa por trás deles
  varying float vT, vA;

  const float PI = 3.14159265;

  vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
  vec3 rotX(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }

  // nó tórico (2,5): voltas que passam sempre pelos mesmos lugares
  vec3 knot(float t){
    float a = t * 2.0 * PI;
    float r = 0.62 + 0.26 * cos(5.0 * a);
    return vec3(r * cos(2.0 * a), r * sin(2.0 * a) * 1.18, 0.34 * sin(5.0 * a));
  }

  void main(){
    vT = aT;
    // espessura do fio: os pontos se espalham um pouco em volta da curva
    vec3 jit = (aRnd - 0.5) * 0.05;

    // 1) nó em volta da foto
    vec3 k = knot(aT) + jit;
    k = rotY(k, uTime * 0.12 + uTilt.x * 0.6);
    k = rotX(k, 0.35 + uTilt.y * 0.4);
    vec3 pK = vec3(uKnotC + k.xy * uR, k.z * uR);

    // 2) o nó se solta: vira uma fita que atravessa a tela
    float x = (aT - 0.5) * uView.x * 1.5;
    float w = sin(aT * PI * 3.0 + uTime * 0.35) * uR * 0.38 + sin(aT * PI * 7.0 - uTime * 0.5) * uR * 0.08;
    float fy = mix(uKnotC.y, uView.y * 0.5, smoothstep(0.0, 1.0, uKnot));
    vec3 pF = vec3(uView.x * 0.5 + x, fy + w, cos(aT * PI * 3.0) * uR * 0.4) + jit * uR * 1.4;

    // 3) recomeço: um círculo tranquilo em volta do botão
    float ang = aT * 2.0 * PI * 3.0 + uTime * 0.18;
    float lap = floor(aT * 3.0);
    float rr = uRingR * (1.0 + lap * 0.12) + sin(aT * 40.0 + uTime) * 3.0;
    vec3 pR = vec3(uRingC + vec2(cos(ang) * rr * (uView.x < 700.0 ? 2.5 : 2.2), sin(ang) * rr * 0.8 + cos(ang) * rr * 0.12), sin(ang) * rr) + jit * 50.0;

    float u = smoothstep(0.0, 1.0, uKnot);
    // cada ponto se solta num tempo um pouco diferente: o nó desfaz em onda
    float stag = clamp(u * 1.6 - aRnd.x * 0.6, 0.0, 1.0);
    vec3 p = mix(pK, pF, stag);
    float v = clamp(uRing * 1.5 - aRnd.y * 0.5, 0.0, 1.0);
    p = mix(p, pR, smoothstep(0.0, 1.0, v));

    // o mouse afasta os pontos, como passar a mão num fio
    vec2 d = p.xy - uMouse;
    float l = length(d);
    p.xy += normalize(d + 0.0001) * max(0.0, 120.0 - l) * 0.55;

    float sv = smoothstep(0.0, 1.0, v);
    float depth = clamp(p.z / mix(uR + 1.0, uRingR + 1.0, sv), -1.0, 1.0);
    vA = 0.6 + 0.4 * depth;
    // atrás da foto (no nó) ou do botão (no círculo), o ponto some: o fio dá a volta neles
    vec2 qa = abs(p.xy - uOccA.xy) - uOccA.zw;
    vec2 qb = abs(p.xy - uOccB.xy) - uOccB.zw;
    float behindA = step(p.z, 0.0) * step(max(qa.x, qa.y), 0.0) * step(stag, 0.5) * step(sv, 0.5);
    float behindB = step(p.z, 0.0) * step(max(qb.x, qb.y), 0.0) * step(0.5, sv);
    vA *= 1.0 - max(behindA, behindB);
    // os selos sobre a foto ficam sempre limpos
    vec2 ta = abs(p.xy - uTagA.xy) - uTagA.zw, tb = abs(p.xy - uTagB.xy) - uTagB.zw;
    vA *= 1.0 - step(min(max(ta.x, ta.y), max(tb.x, tb.y)), 0.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p.xy, 0.0, 1.0);
    gl_PointSize = uSize * uDpr * (0.55 + aRnd.z * 0.9) * (1.0 + depth * 0.35);
  }
`;

const frag = /* glsl */`
  uniform vec3 uC1, uC2, uC3;
  uniform float uOpacity;
  varying float vT, vA;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if(d > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, d);
    vec3 col = mix(uC1, uC2, smoothstep(0.0, 0.6, vT));
    col = mix(col, uC3, smoothstep(0.6, 1.0, vT));
    gl_FragColor = vec4(col, soft * vA * uOpacity);
  }
`;

export function start(opts){
  const { canvas, getState, mobile } = opts;
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  } catch (e) { return null; }

  const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const cam = new OrthographicCamera(0, 1, 0, 1, -1000, 1000);

  const N = mobile ? 3200 : 9000;
  const t = new Float32Array(N), rnd = new Float32Array(N * 3), pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    t[i] = i / N;
    rnd[i * 3] = Math.random(); rnd[i * 3 + 1] = Math.random(); rnd[i * 3 + 2] = Math.random();
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aT', new BufferAttribute(t, 1));
  geo.setAttribute('aRnd', new BufferAttribute(rnd, 3));
  geo.boundingSphere = null;

  const u = {
    uTime: { value: 0 }, uKnot: { value: 0 }, uRing: { value: 0 },
    uSize: { value: mobile ? 3.2 : 3.8 }, uR: { value: 300 }, uRingR: { value: 80 }, uDpr: { value: dpr },
    uKnotC: { value: [0, 0] }, uRingC: { value: [0, 0] }, uMouse: { value: [-9999, -9999] },
    uTilt: { value: [0, 0] }, uOccA: { value: [0, 0, 0, 0] }, uOccB: { value: [0, 0, 0, 0] }, uTagA: { value: [0, 0, 0, 0] }, uTagB: { value: [0, 0, 0, 0] }, uView: { value: [1, 1] }, uOpacity: { value: 1 },
    uC1: { value: new Color('#57142A') }, uC2: { value: new Color('#85586A') }, uC3: { value: new Color('#C98E9A') }
  };
  const mat = new ShaderMaterial({
    uniforms: u, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthTest: false, depthWrite: false, blending: NormalBlending
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  let W = 0, H = 0;
  function size(){
    W = window.innerWidth; H = window.innerHeight;
    renderer.setSize(W, H, false);
    // coordenadas em pixels da tela, com y para baixo
    cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = H; cam.updateProjectionMatrix();
    u.uView.value = [W, H];
  }
  size();
  window.addEventListener('resize', size);

  // mouse com inércia
  let mx = -9999, my = -9999, sx = -9999, sy = -9999, tx = 0, ty = 0, stx = 0, sty = 0;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mx = e.clientX; my = e.clientY;
    tx = e.clientX / W - 0.5; ty = e.clientY / H - 0.5;
  }, { passive: true });
  document.addEventListener('mouseleave', () => { mx = my = -9999; });
  // no celular, o dedo também afasta os pontos e inclina o nó
  const touch = (e) => {
    const p = e.touches[0];
    mx = p.clientX; my = p.clientY;
    tx = mx / W - 0.5; ty = my / H - 0.5;
  };
  const release = () => { mx = my = -9999; tx = ty = 0; };
  window.addEventListener('touchstart', touch, { passive: true });
  window.addEventListener('touchmove', touch, { passive: true });
  window.addEventListener('touchend', release);
  window.addEventListener('touchcancel', release);

  let running = true, last = performance.now(), time = 0, raf = 0;
  function frame(now){
    raf = requestAnimationFrame(frame);
    const dt = Math.min(50, now - last); last = now;
    const s = getState();
    u.uOpacity.value += (s.opacity - u.uOpacity.value) * 0.12;
    if (u.uOpacity.value < 0.01 && s.opacity < 0.01) { if (running) { renderer.clear(); running = false; } return; }
    running = true;
    time += dt / 1000;
    u.uTime.value = time;
    u.uKnot.value += (s.knot - u.uKnot.value) * 0.09;
    u.uRing.value += (s.ring - u.uRing.value) * 0.07;
    u.uKnotC.value = s.knotC; u.uRingC.value = s.ringC;
    u.uR.value = s.r; u.uRingR.value = s.ringR;
    u.uOccA.value = s.occA; u.uOccB.value = s.occB; u.uTagA.value = s.tagA; u.uTagB.value = s.tagB;
    if (mx < -1000) { sx = sy = -9999; }
    else if (sx < -1000) { sx = mx; sy = my; }
    else { sx += (mx - sx) * 0.15; sy += (my - sy) * 0.15; }
    u.uMouse.value = [sx, sy];
    stx += (tx - stx) * 0.05; sty += (ty - sty) * 0.05;
    u.uTilt.value = [stx, sty];
    renderer.render(scene, cam);
  }
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else { last = performance.now(); raf = requestAnimationFrame(frame); }
  });
  return { renderer };
}
