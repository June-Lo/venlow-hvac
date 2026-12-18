// small shared helpers: media queries, visibility, pause buttons
export const mq = q => window.matchMedia(q);
export const reduced = () => mq('(prefers-reduced-motion: reduce)').matches;
export const isPhone = () => mq('(max-width: 767px)').matches;
export const finePointer = () => mq('(hover: hover) and (pointer: fine)').matches;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
export const qs = new URLSearchParams(location.search);
export const capture = qs.get('capture');

/* runs fn(visible) when el enters or leaves the viewport (with a margin) */
export function watch(el, fn, margin = '0px') {
  const io = new IntersectionObserver(es => fn(es[es.length - 1].isIntersecting), { rootMargin: margin });
  io.observe(el);
  return io;
}
/* once, when el comes within `margin` of the viewport */
export function whenNear(el, margin = '100% 0px') {
  return new Promise(res => {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); res(); } }, { rootMargin: margin });
    io.observe(el);
  });
}

const ICON_PAUSE = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 2h3v10H3zM8 2h3v10H8z"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 1.8v10.4L12 7z"/></svg>';
/* the kit's pause disc (system.css .loop-pause) on a visual that moves by itself for more than 5 s.
   onChange(paused) is called on every toggle. Returns { paused, el }. */
export function pauseButton(host, what, onChange) {
  let b = host.querySelector(':scope > .loop-pause');
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'loop-pause'; host.appendChild(b); }
  const state = { paused: false, el: b };
  const draw = () => {
    b.innerHTML = state.paused ? ICON_PLAY : ICON_PAUSE;
    b.setAttribute('aria-label', (state.paused ? 'Play ' : 'Pause ') + what);
    b.setAttribute('aria-pressed', String(state.paused));
  };
  b.hidden = false;
  b.addEventListener('click', () => { state.paused = !state.paused; draw(); onChange(state.paused); });
  draw();
  return state;
}

/* what the device has shown it can hold: scenes mounted later start on the tier the earlier ones ended on */
export const perf = { tier: 0 };
/* a governor: feed it every frame's real time (ms). When the average of a window runs over the budget it calls
   onSlow(tier) with 1, then 2: the scene draws less at 1 and rests on its still at 2. */
export function governor(onSlow, { budget = 30, window: n = 50, skip = 12 } = {}) {
  let seen = 0, sum = 0, count = 0, tier = 0;
  return ms => {
    if (tier >= 2 || !ms || ms > 400) return;            // a stall (a tab switch, a GC pause) is not a slow GPU
    if (++seen <= skip) return;
    sum += ms; count++;
    if (count < n) return;
    const avg = sum / count; sum = 0; count = 0; seen = 0;
    if (avg > budget) { tier++; perf.tier = Math.max(perf.tier, tier); onSlow(tier, avg); }
  };
}
/* WebGL only where it is hardware: a software renderer (no GPU, a blocked driver) gets the still instead of a
   slideshow. ?gl=soft lifts it for tests. */
export const softOk = qs.get('gl') === 'soft' || !!capture;
let soft;
export function softwareGL() {
  if (soft !== undefined) return soft;
  soft = false;
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return (soft = true);
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  } catch { soft = true; }
  return soft;
}
export const glOk = () => softOk || !softwareGL();

/* a frame loop that only runs while `on()` is true; call kick() after any change of state */
export function loop(step, on) {
  let raf = 0, last = 0;
  const frame = now => {
    raf = 0;
    if (!on()) { last = 0; return; }
    const raw = last ? now - last : 0;
    const dt = last ? Math.min(0.05, raw / 1000) : 1 / 60; last = now;
    step(dt, now / 1000, raw);
    raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf && on()) raf = requestAnimationFrame(frame); };
  document.addEventListener('visibilitychange', kick);
  return { kick, stop() { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; } };
}
