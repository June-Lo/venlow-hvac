// The drawn sections: schematics that draw themselves and flow, the heat pump's mode switch, the building's
// zones, the psychrometric chart and the rules timeline. All SVG and HTML, no WebGL.
import { reduced, watch, pauseButton, loop, clamp, lerp } from './util.js';
import { zoneColour, psy, PSY, TREND, trendSim, trendY, trendPath } from '../tools/svg.mjs';

/* [data-draw]: a drawing that draws itself the first time it is seen (site.css holds the two states) */
export function drawings() {
  if (reduced() || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('js-draw');
  const io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-drawn'); io.unobserve(e.target); }
  }, { threshold: 0.35 });
  document.querySelectorAll('[data-draw]').forEach(el => io.observe(el));
}

/* the schematics' dots run only while their frame is on screen, and each frame has a pause button */
export function schematics() {
  document.querySelectorAll('[data-flow]').forEach(host => {
    if (reduced()) return;
    let seen = false, paused = false;
    const set = () => host.classList.toggle('is-running', seen && !paused);
    watch(host, v => { seen = v; set(); });
    pauseButton(host, host.dataset.flow, p => { paused = p; set(); });
  });
  // cooling or heating: the reversing valve swaps the coils
  const cyc = document.querySelector('[data-cycle]');
  if (cyc) {
    const buttons = [...document.querySelectorAll('[data-cycle-mode]')];
    const say = document.querySelector('[data-cycle-say]');
    let swap = 0;
    const set = mode => {
      // the dots fade out, the valve swaps, the dots come back running the other way
      clearTimeout(swap);
      if (reduced() || cyc.dataset.cycle === mode) cyc.dataset.cycle = mode;
      else { cyc.classList.add('is-swap'); swap = setTimeout(() => { cyc.dataset.cycle = mode; cyc.classList.remove('is-swap'); }, 160); }
      const seg = buttons[0] && buttons[0].closest('.seg'); if (seg) seg.dataset.on = mode;
      buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cycleMode === mode)));
      if (say) say.textContent = mode === 'heating'
        ? 'Heating: the indoor coil condenses the refrigerant and gives its heat to the room.'
        : 'Cooling: the indoor coil evaporates the refrigerant and takes heat out of the room.';
    };
    buttons.forEach(b => b.addEventListener('click', () => set(b.dataset.cycleMode)));
  }
}

/* twelve zones, each with its own load and its own VAV box on a PI loop; the fan follows the boxes */
export function building() {
  const host = document.querySelector('[data-building]');
  if (!host) return;
  const N = 12, SP = 72;
  const q = (cls, i) => host.querySelector(`.${cls}[data-z="${i}"]`);
  const Z = Array.from({ length: N }, (_, i) => ({
    i, f: Math.floor(i / 3), east: i % 3 === 2, t: parseFloat(q('zt', i).textContent), occ: 0.25 + 0.5 * Math.random(), flow: 0.5, integ: 0.2,
    rect: q('zone', i), label: q('zt', i), vav: q('vav-fill', i), jet: q('throw', i), ppl: [...q('ppl', i).children],
  }));
  const mains = [...host.querySelectorAll('.flow.main')], riser = host.querySelector('.flow.riser'), sunEl = host.querySelector('.sun');
  const fanOut = document.querySelector('[data-fan]'), fanBar = document.querySelector('[data-fan-bar]');
  let sun = 0, sunTo = 0, next = 2, shown = 0, off = [0, 0, 0, 0], offR = 0, fan = 0.5;
  const paint = () => {
    for (const z of Z) {
      z.rect.style.fill = zoneColour(z.t);
      z.label.textContent = z.t.toFixed(1) + '°';
      z.vav.style.transform = `scaleX(${z.flow.toFixed(2)})`;
      z.jet.style.setProperty('--a', z.flow.toFixed(2));
      const n = Math.round(z.occ * 5);
      z.ppl.forEach((c, k) => { c.style.opacity = k < n ? 1 : 0; });
    }
    sunEl.style.opacity = String(0.25 + 0.75 * sun);
    if (fanOut) fanOut.textContent = Math.round(fan * 100) + '%';
    if (fanBar) fanBar.style.transform = `scaleX(${fan.toFixed(3)})`;
  };
  const step = dt => {
    next -= dt;
    if (next <= 0) { const z = Z[Math.floor(Math.random() * N)]; z.occ = Math.random() < 0.5 ? 0.1 + 0.2 * Math.random() : 0.6 + 0.4 * Math.random(); next = 2.5 + 3 * Math.random(); }
    sun = lerp(sun, sunTo, 1 - Math.exp(-dt * 0.8));
    let sum = 0;
    for (const z of Z) {
      let gain = 0.1 + 0.62 * z.occ + (z.east ? 0.42 * sun : 0.08 * sun);
      if (z.t < SP - 1.6) gain += 0.3;                               // reheat keeps an empty room from overcooling
      z.t += dt * (gain - 1.2 * z.flow) * 1.15;
      const err = z.t - SP;
      z.integ = clamp(z.integ + err * dt * 0.22, -0.1, 0.8);
      z.flow = lerp(z.flow, clamp(0.2 + 0.42 * err + z.integ, 0.2, 1), 1 - Math.exp(-dt * 4));
      sum += z.flow;
    }
    fan = sum / N;
    for (let f = 0; f < 4; f++) { off[f] -= dt * 60 * (0.25 + (Z[f * 3].flow + Z[f * 3 + 1].flow + Z[f * 3 + 2].flow) / 3); mains[f].style.strokeDashoffset = off[f].toFixed(1); }
    offR -= dt * 60 * (0.3 + fan); riser.style.strokeDashoffset = offR.toFixed(1);
    shown += dt; if (shown > 0.12) { shown = 0; paint(); }
  };
  let sunOff = 0;
  document.querySelectorAll('[data-bld]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.bld;
    if (k === 'fill') Z.forEach(z => { if (z.f === 0) z.occ = 1; });
    if (k === 'sun') { clearTimeout(sunOff); const on = b.getAttribute('aria-pressed') !== 'true'; sunTo = on ? 1 : 0; b.setAttribute('aria-pressed', String(on)); if (on) sunOff = setTimeout(() => { sunTo = 0; b.setAttribute('aria-pressed', 'false'); }, 14000); }
    if (k === 'empty') Z.forEach(z => { z.occ = 0.04; });
    if (reduced()) { for (let i = 0; i < 600; i++) step(1 / 30); paint(); }   // no motion: show where it settles
  }));
  if (reduced()) return;
  let seen = false, paused = false;
  const frames = loop(step, () => seen && !paused);
  watch(host, v => { seen = v; host.classList.toggle('is-running', seen && !paused); frames.kick(); });
  pauseButton(host, 'the building simulation', p => { paused = p; host.classList.toggle('is-running', seen && !paused); frames.kick(); });
}

/* the psychrometric chart reads out the air state under the pointer, and runs its process once when seen */
export function psychro() {
  const host = document.querySelector('[data-psy]');
  if (!host) return;
  const svg = host.querySelector('svg'), cross = svg.querySelector('.cross'), read = host.querySelector('.psy__read');
  const v = cross.querySelector('.cross-v'), h = cross.querySelector('.cross-h'), dot = cross.querySelector('.cross-dot');
  const move = e => {
    const r = svg.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 800, y = (e.clientY - r.top) / r.height * 540;
    x = clamp(x, PSY.x0, PSY.x1); y = clamp(y, PSY.y1, PSY.y0);
    const t = PSY.t0 + (x - PSY.x0) / (PSY.x1 - PSY.x0) * (PSY.t1 - PSY.t0);
    let w = PSY.w0 + (y - PSY.y0) / (PSY.y1 - PSY.y0) * (PSY.w1 - PSY.w0);
    const ws = psy.w(t, 1);
    if (w > ws) { w = ws; y = psy.y(w); }
    const pw = w * PSY.P / (0.62198 + w), rh = clamp(pw / psy.pws(t));
    v.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}V${PSY.y0}`); h.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}H${PSY.x1}`);
    dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', y.toFixed(1));
    cross.style.opacity = '1';
    read.textContent = `${Math.round(t)}°F dry bulb, ${Math.round(rh * 100)}% RH, ${Math.round(w * 7000)} gr/lb`;
    read.classList.add('is-on');
  };
  svg.addEventListener('pointermove', move, { passive: true });
  svg.addEventListener('pointerdown', move, { passive: true });
  svg.addEventListener('pointerleave', () => { cross.style.opacity = '0'; read.classList.remove('is-on'); });
  if (reduced()) return;
  const pathEl = svg.querySelector('#psy-path'), run = svg.querySelector('.pt-run');
  const len = pathEl.getTotalLength();
  let t0 = 0, raf = 0;
  const play = () => {
    if (t0 && performance.now() - t0 < 4000) return;                  // a pointer crossing back in does not restart it
    cancelAnimationFrame(raf); t0 = performance.now(); run.style.opacity = '1';
    const f = now => {
      const k = clamp((now - t0) / 2600), e = k * k * (3 - 2 * k), p = pathEl.getPointAtLength(len * e);
      run.setAttribute('cx', p.x.toFixed(1)); run.setAttribute('cy', p.y.toFixed(1));
      if (k < 1) raf = requestAnimationFrame(f); else run.style.opacity = '0';
    };
    raf = requestAnimationFrame(f);
  };
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); setTimeout(play, 900); } }, { threshold: 0.5 });
  io.observe(host);
  svg.addEventListener('pointerenter', play);
}

/* the contact section's title block fills in from the form, a cell at a time */
export function titleBlock() {
  const block = document.querySelector('.tblock'), form = document.querySelector('#contact form');
  if (!block || !form) return;
  const d = new Date(), date = block.querySelector('[data-tb="date"]');
  if (date) date.textContent = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const show = el => {
    const cell = block.querySelector('[data-tb="' + el.name + '"]');
    if (!cell) return;
    let v = String(el.value || '').trim();
    if (el.name === 'size' && /^[\d,.\s]+$/.test(v)) { const n = Number(v.replace(/[,\s]/g, '')); if (isFinite(n) && n > 0) v = n.toLocaleString('en-US'); }
    if (cell.textContent === v) return;
    const was = cell.textContent; cell.textContent = v;
    if (!was && v) { cell.classList.remove('is-new'); void cell.offsetWidth; cell.classList.add('is-new'); }
  };
  form.addEventListener('input', e => show(e.target));
  form.addEventListener('change', e => show(e.target));
}

/* the timeline's "today" line, from the visitor's own date */
export function timeline() {
  const tl = document.querySelector('.tl');
  if (!tl) return;
  const A = Date.UTC(2024, 0, 1), B = Date.UTC(2029, 0, 1), now = Date.now();
  if (now > A && now < B) tl.style.setProperty('--today', ((now - A) / (B - A) * 100).toFixed(1) + '%');
  else tl.classList.add('tl--no-today');
}

/* the closing band's trend log keeps running: load changes knock the zone off its setpoint, the loop answers */
export function trend() {
  const host = document.querySelector('[data-trend]');
  if (!host || reduced()) return;
  const line = host.querySelector('.tr-line'), head = host.querySelector('.trend__head'), out = host.querySelector('[data-trend-now]'), tagBox = host.querySelector('.trend__tags');
  const sim = trendSim((Date.now() & 0xffff) | 1), pts = [], tags = [], DT = 1 / 60;
  for (let i = 0; i < TREND.n; i++) { sim.step(DT); pts.push(sim.st.t); }
  let acc = 0, shown = 0, w = host.clientWidth;
  new ResizeObserver(() => { w = host.clientWidth; }).observe(host);
  const step = dt => {
    acc += dt;
    while (acc >= DT) {
      acc -= DT; sim.step(DT); pts.push(sim.st.t); pts.shift();
      for (const t of tags) t.i--;
      if (sim.st.ev) {
        const el = tags.length > 3 ? tags.shift().el : document.createElement('span');
        el.innerHTML = '<b></b>'; el.firstChild.textContent = sim.st.ev; el.className = 'trend__tag'; if (!el.parentNode) tagBox.appendChild(el);
        tags.push({ el, i: TREND.n - 1 });
      }
    }
    line.setAttribute('d', trendPath(pts));
    head.style.setProperty('--y', (trendY(pts[pts.length - 1]) / TREND.H * 100).toFixed(2));
    for (const t of tags) {
      const k = t.i / (TREND.n - 1);
      t.el.style.transform = `translate3d(${(k * TREND.head * w).toFixed(1)}px, 0, 0) translateX(-100%)`;
      t.el.style.opacity = clamp(Math.min((TREND.n - 1 - t.i) / 18, (k - 0.2) / 0.1)).toFixed(2);
    }
    shown += dt; if (shown > 0.25) { shown = 0; out.textContent = pts[pts.length - 1].toFixed(1) + '°F'; }
  };
  let seen = false, paused = false;
  const frames = loop(step, () => seen && !paused);
  watch(host, v => { seen = v; frames.kick(); });
  pauseButton(host, 'the temperature trace', p => { paused = p; frames.kick(); });
}
