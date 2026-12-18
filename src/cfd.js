// A real-time 2D flow field: a data hall in section. Cold air rises from the floor tiles of the cold aisles,
// the racks draw it through and heat it, the hot aisles lift it to the ceiling return. Stable fluids on the GPU
// (semi-Lagrangian advection, Jacobi pressure solve), temperature carried with the flow, buoyancy on the
// warm air. The pointer stirs it. One WebGL2 context; a still (img) stays under the canvas until the first
// good frame and comes back if a shader or the context fails.
import { reduced, isPhone, watch, pauseButton, loop, capture, governor, softOk } from './util.js';

/* the hall: racks as [x0, x1, direction of the air through them], cold aisles as [x0, x1]; heights are a
   share of the room. Two layouts: four racks on a wide stage, two on a phone. */
export const HALL = {
  wide: { aspect: 2.6, top: 0.6, heat: [1.0, 0.72, 1.18, 0.86], racks: [[0.13, 0.23, -1], [0.33, 0.43, 1], [0.57, 0.67, -1], [0.77, 0.87, 1]], cold: [[0.23, 0.33], [0.67, 0.77]] },
  tall: { aspect: 1.2, top: 0.58, heat: [1.0, 0.8], racks: [[0.16, 0.34, -1], [0.66, 0.84, 1]], cold: [[0.34, 0.66]] },
};

const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform vec4 uRack[4]; uniform vec2 uCold[2]; uniform int uRacks, uColds; uniform float uTop;
float rackHeat = 1.0;
float inRack(vec2 p, out float dir) {
  dir = 0.0;
  for (int i = 0; i < 4; i++) { if (i >= uRacks) break; if (p.x > uRack[i].x && p.x < uRack[i].y && p.y < uTop) { dir = uRack[i].z; rackHeat = uRack[i].w; return 1.0; } }
  return 0.0;
}
float inCold(float x) {
  for (int i = 0; i < 2; i++) { if (i >= uColds) break; if (x > uCold[i].x && x < uCold[i].y) return 1.0; }
  return 0.0;
}
/* the ceiling is open (a return grille) above every hot aisle: wherever there is neither a rack nor a cold aisle */
float openTop(float x) { float d; return (inCold(x) > 0.5 || inRack(vec2(x, 0.0), d) > 0.5) ? 0.0 : 1.0; }
`;
const ADVECT_V = HEAD + `
uniform sampler2D uVel; uniform float uDt, uInvA;
void main() { vec2 v = texture(uVel, vUv).xy; o = vec4(texture(uVel, vUv - uDt * v * vec2(uInvA, 1.0)).xy * 0.999, 0.0, 1.0); }`;
const FORCE = HEAD + `
uniform sampler2D uVel, uTemp; uniform float uDt, uInvA, uTime; uniform vec2 uPoint, uPush, uTexel;
void main() {
  vec2 v = texture(uVel, vUv).xy; float T = texture(uTemp, vUv).r;
  v.y += uDt * 0.55 * (T - 0.42);
  v.x += uDt * 0.07 * smoothstep(uTop, 1.0, vUv.y) * sin(uTime * 0.19 + vUv.x * 4.7) * sin(uTime * 0.071 + 1.3);
  float dir; if (inRack(vUv, dir) > 0.5) v = mix(v, vec2(dir * 0.05, 0.0), 0.35);
  vec2 d = (vUv - uPoint) * vec2(1.0 / uInvA, 1.0);
  v += uPush * exp(-dot(d, d) / 0.004);
  if (vUv.x < uTexel.x * 1.5 || vUv.x > 1.0 - uTexel.x * 1.5) v.x = 0.0;
  if (vUv.y < uTexel.y * 2.5) v = inCold(vUv.x) > 0.5 ? vec2(0.0, 0.34) : vec2(v.x * 0.5, 0.0);
  if (vUv.y > 1.0 - uTexel.y * 1.5 && openTop(vUv.x) < 0.5) v.y = min(v.y, 0.0);
  o = vec4(clamp(v, -1.5, 1.5), 0.0, 1.0);
}`;
const DIVERGE = HEAD + `
uniform sampler2D uVel; uniform vec2 uTexel;
void main() {
  float l = texture(uVel, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uVel, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uVel, vUv - vec2(0.0, uTexel.y)).y, t = texture(uVel, vUv + vec2(0.0, uTexel.y)).y;
  if (vUv.x - uTexel.x < 0.0) l = 0.0; if (vUv.x + uTexel.x > 1.0) r = 0.0;
  if (vUv.y - uTexel.y < 0.0) b = inCold(vUv.x) > 0.5 ? 0.34 : 0.0;
  o = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`;
const JACOBI = HEAD + `
uniform sampler2D uP, uDiv; uniform vec2 uTexel;
void main() {
  float l = texture(uP, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uP, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uP, vUv - vec2(0.0, uTexel.y)).x, t = texture(uP, vUv + vec2(0.0, uTexel.y)).x;
  if (vUv.y + uTexel.y > 1.0 && openTop(vUv.x) > 0.5) t = 0.0;
  o = vec4((l + r + b + t - texture(uDiv, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`;
const PROJECT = HEAD + `
uniform sampler2D uP, uVel; uniform vec2 uTexel;
void main() {
  float l = texture(uP, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uP, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uP, vUv - vec2(0.0, uTexel.y)).x, t = texture(uP, vUv + vec2(0.0, uTexel.y)).x;
  if (vUv.y + uTexel.y > 1.0 && openTop(vUv.x) > 0.5) t = 0.0;
  vec2 v = texture(uVel, vUv).xy - 0.5 * vec2(r - l, t - b);
  if (vUv.x < uTexel.x * 1.5 || vUv.x > 1.0 - uTexel.x * 1.5) v.x = 0.0;
  if (vUv.y < uTexel.y * 1.5) v = inCold(vUv.x) > 0.5 ? vec2(0.0, 0.34) : vec2(v.x, 0.0);
  o = vec4(v, 0.0, 1.0);
}`;
const ADVECT_T = HEAD + `
uniform sampler2D uVel, uTemp; uniform float uDt, uInvA, uTime; uniform vec2 uRes;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 v = texture(uVel, vUv).xy;
  vec2 s = texture(uTemp, vUv - uDt * v * vec2(uInvA, 1.0)).rg;
  float T = mix(s.r, 0.45, uDt * 0.2);
  float dir; if (inRack(vUv, dir) > 0.5) T = min(1.0, T + uDt * 0.42 * rackHeat);
  if (vUv.y < 0.05 && inCold(vUv.x) > 0.5) T = mix(T, 0.0, 0.5);
  float n = hash(floor(vUv * uRes) + floor(uTime * 30.0) * 7.13);
  o = vec4(T, mix(s.g, n, 0.034), 0.0, 1.0);
}`;
const SHOW = HEAD + `
uniform sampler2D uVel, uTemp; uniform vec3 uGround;
vec3 ramp(float t) {
  vec3 c0 = vec3(0.10, 0.46, 1.0), c1 = vec3(0.42, 0.74, 1.0), c2 = vec3(0.86, 0.88, 0.92), c3 = vec3(1.0, 0.66, 0.28), c4 = vec3(1.0, 0.30, 0.10);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.3, t));
  c = mix(c, c2, smoothstep(0.3, 0.5, t));
  c = mix(c, c3, smoothstep(0.5, 0.75, t));
  return mix(c, c4, smoothstep(0.75, 1.0, t));
}
void main() {
  vec2 s = texture(uTemp, vUv).rg; float sp = length(texture(uVel, vUv).xy);
  float streak = smoothstep(0.41, 0.60, s.g);
  float off = smoothstep(0.02, 0.46, abs(s.r - 0.45));
  float move = smoothstep(0.0, 0.16, sp);
  vec3 tint = ramp(s.r);
  float k = (0.06 + 0.94 * off) * (0.22 + 0.78 * streak) * (0.4 + 0.6 * move);
  vec3 c = uGround + tint * k * 0.92;
  c += tint * off * off * 0.10;
  c += vec3(0.55, 0.6, 0.7) * (1.0 - off) * streak * move * 0.07;
  float dir; if (inRack(vUv, dir) > 0.5) c = mix(uGround * 0.85, c, 0.42);
  o = vec4(c, 1.0);
}`;

export function mountCFD(host) {
  const canvas = host.querySelector('canvas');
  if (!canvas || (reduced() && !capture)) return null;
  const hall = host.dataset.hall === 'tall' ? HALL.tall : HALL.wide;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !softOk });
  let dead = false;
  const fail = () => { dead = true; host.classList.remove('is-live'); host.classList.add('is-still'); };
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { fail(); return null; }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail(); });

  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { fail(); return null; } return s; };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const program = fs => {
    const f = compile(gl.FRAGMENT_SHADER, fs); if (!vs || !f) return null;
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { fail(); return null; }
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  const P = { advV: program(ADVECT_V), force: program(FORCE), div: program(DIVERGE), jac: program(JACOBI), proj: program(PROJECT), advT: program(ADVECT_T), show: program(SHOW) };
  if (dead) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const phone = isPhone();
  const NY = phone ? 80 : 104, NX = Math.round(NY * hall.aspect);
  const TY = phone ? 220 : 400, TX = Math.round(TY * hall.aspect);
  const target = (w, h, init) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) fail();
    gl.viewport(0, 0, w, h); gl.clearColor(...init); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  };
  const pair = (w, h, init) => { let a = target(w, h, init), b = target(w, h, init); return { get read() { return a; }, get write() { return b; }, swap() { [a, b] = [b, a]; } }; };
  const vel = pair(NX, NY, [0, 0, 0, 1]), prs = pair(NX, NY, [0, 0, 0, 1]), tmp = pair(TX, TY, [0.45, 0.5, 0, 1]);
  const div = target(NX, NY, [0, 0, 0, 1]);
  if (dead) return null;

  const racks = new Float32Array(16); hall.racks.forEach((r, i) => racks.set([r[0], r[1], r[2], hall.heat[i]], i * 4));
  const colds = new Float32Array(4); hall.cold.forEach((c, i) => colds.set(c, i * 2));
  const ground = (getComputedStyle(host).getPropertyValue('--cfd-ground') || '').trim();
  const g = /^#[0-9a-f]{6}$/i.test(ground) ? [1, 3, 5].map(i => parseInt(ground.slice(i, i + 2), 16) / 255) : [0.085, 0.085, 0.09];
  let time = 0;
  const pass = (prog, out, set) => {
    gl.useProgram(prog.p);
    const u = prog.u;
    gl.uniform4fv(u.uRack, racks); gl.uniform2fv(u.uCold, colds); gl.uniform1i(u.uRacks, hall.racks.length); gl.uniform1i(u.uColds, hall.cold.length); gl.uniform1f(u.uTop, hall.top);
    if (u.uTexel) gl.uniform2f(u.uTexel, 1 / NX, 1 / NY);
    if (u.uInvA) gl.uniform1f(u.uInvA, 1 / hall.aspect);
    let unit = 0;
    const tex = (loc, t) => { if (!loc) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(loc, unit++); };
    set(u, tex);
    if (out) { gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.viewport(0, 0, out.w, out.h); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const point = { x: 0.5, y: 0.5, px: 0, py: 0 };
  let ITER = phone ? 16 : 26;
  const step = dt => {
    time += dt;
    pass(P.advV, vel.write, (u, tex) => { tex(u.uVel, vel.read); gl.uniform1f(u.uDt, dt); }); vel.swap();
    pass(P.force, vel.write, (u, tex) => { tex(u.uVel, vel.read); tex(u.uTemp, tmp.read); gl.uniform1f(u.uDt, dt); gl.uniform1f(u.uTime, time); gl.uniform2f(u.uPoint, point.x, point.y); gl.uniform2f(u.uPush, point.px, point.py); }); vel.swap();
    point.px *= 0.6; point.py *= 0.6;
    pass(P.div, div, (u, tex) => { tex(u.uVel, vel.read); });
    for (let i = 0; i < ITER; i++) { pass(P.jac, prs.write, (u, tex) => { tex(u.uP, prs.read); tex(u.uDiv, div); }); prs.swap(); }
    pass(P.proj, vel.write, (u, tex) => { tex(u.uP, prs.read); tex(u.uVel, vel.read); }); vel.swap();
    pass(P.advT, tmp.write, (u, tex) => { tex(u.uVel, vel.read); tex(u.uTemp, tmp.read); gl.uniform1f(u.uDt, dt); gl.uniform1f(u.uTime, time); gl.uniform2f(u.uRes, TX, TY); }); tmp.swap();
  };
  const show = () => pass(P.show, null, (u, tex) => { tex(u.uVel, vel.read); tex(u.uTemp, tmp.read); gl.uniform3f(u.uGround, g[0], g[1], g[2]); });
  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
  };

  // the hall has been running for a while when it is first seen
  for (let i = 0; i < (capture ? 900 : 260); i++) step(1 / 60);
  size(); show();
  if (dead || gl.getError() !== gl.NO_ERROR) { fail(); return null; }
  host.classList.add('is-live');
  if (capture) { window.__cfdShot = () => { show(); return canvas.toDataURL('image/webp', 0.9); }; return null; }

  let visible = false, paused = false;
  // a GPU that cannot hold the solver: first a cheaper pressure solve, then the still
  const slow = governor(tier => {
    if (tier === 1) ITER = 10;
    else { frames.stop(); fail(); try { gl.getExtension('WEBGL_lose_context').loseContext(); } catch { /* gone */ } }
  });
  const frames = loop((dt, now, raw) => { step(Math.min(dt, 1 / 40)); show(); slow(raw); }, () => visible && !paused && !dead && !document.hidden);
  new ResizeObserver(() => { size(); show(); }).observe(canvas);
  watch(host, v => { visible = v; frames.kick(); });
  pauseButton(host, 'the airflow simulation', p => { paused = p; frames.kick(); });
  let last = null;
  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
    if (last) { point.px = Math.max(-1, Math.min(1, (x - last.x) * hall.aspect * 9)); point.py = Math.max(-1, Math.min(1, (y - last.y) * 9)); }
    point.x = x; point.y = y; last = { x, y };
  }, { passive: true });
  canvas.addEventListener('pointerleave', () => { last = null; });
  return { step, show };
}
