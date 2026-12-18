// The scroll story's 3D half: the unit opens, comes apart along the model's own explode vectors, presents five
// parts one at a time and goes back together. Everything is a function of the scroll progress p (0..1), so it
// runs backwards exactly as it runs forwards. On top of that a held frame keeps breathing: while the stage is on
// screen the camera sways a degree, the fan turns, the coils pulse and the air keeps running. One WebGL context.
import { loadAHU, makeUnit, makeAir, makeStage, Vector3 } from './ahu.js';
import { clamp, lerp, capture, perf, watch, loop, governor } from './util.js';

import { CH, seg, weight } from './timeline.js';

// what each chapter presents: the parts in focus, how far they come forward and how they turn to the camera
const CHAPTERS = [
  { parts: ['damper_outdoor'], move: { damper_outdoor: [0.55, 0, 1.9, 58] }, look: [-2.86, 1.09, 1.9], az: -9, el: 7, hw: 1.5, hh: 1.6 },
  { parts: ['filter_bank'], move: { filter_bank: [0.2, 0, 1.9, 58] }, look: [-1.86, 1.09, 1.9], az: -9, el: 7, hw: 1.5, hh: 1.6 },
  { parts: ['coil_heating', 'coil_cooling'], move: { coil_heating: [-0.2, 0, 2.0, 58], coil_cooling: [0.3, 0, 2.0, 58] }, look: [-0.95, 1.05, 1.9], az: -10, el: 8, hw: 1.75, hh: 1.6 },
  { parts: ['fan_wheel', 'motor', 'fan_housing'], move: { fan_wheel: [-0.1, 0, 1.3, 52] }, look: [0.75, 1.09, 1.3], az: 6, el: 8, hw: 1.7, hh: 1.5 },
  { parts: ['controls_panel'], soft: 0.5, move: { controls_panel: [0, 0, 0.45, 0] }, look: [0.1, 1.35, 0.4], az: 13, el: 12, hw: 4.7, hh: 2.2 },
];
const INTRO = { look: [0.05, 1.05, 0], az: 19, el: 10, hw: 2.9, hh: 1.35 };
const APART = { look: [0.1, 1.5, 0], az: 26, el: 15, hw: 4.5, hh: 2.3 };
// where the controller's wires end (chapter five)
const SIGNALS = ['damper_outdoor', 'filter_bank', 'coil_heating', 'coil_cooling', 'motor', 'supply_collar'];

export async function mountStory(root, onFail) {
  const host = root.querySelector('.unit__gl'), canvas = host.querySelector('canvas');
  const leader = host.querySelector('.unit__leader'), dot = host.querySelector('.unit__dot');
  const wires = [...host.querySelectorAll('.unit__signals path')];
  const steps = [...root.querySelectorAll('.unit__step')];
  let dead = false;
  const phone = window.innerWidth < 768;
  const low = perf.tier > 0;
  const stage = makeStage(canvas, { phone, low, onFail: () => { dead = true; root.classList.remove('gl-on'); onFail && onFail(); } });
  if (!stage || dead) return null;
  const gltf = await loadAHU();
  const unit = makeUnit(gltf);
  unit.fan.rotation.order = 'YXZ';
  stage.scene.add(unit.root);
  const air = makeAir(phone || low ? { points: 1600, trails: 700 } : { points: 4200, trails: 1800 });
  stage.scene.add(air.group);

  let W = 0, H = 0, side = true, kx = 0.62, ky = 0.8, scale = 0.8, lastP = 0, idle = 0, maxDpr = low ? 1 : phone ? 1.5 : 2;
  const size = () => {
    if (!stage.resize(maxDpr)) return false;
    W = canvas.clientWidth; H = canvas.clientHeight;
    side = W >= 1024;
    if (capture) { kx = 0.94; ky = 0.86; }
    else if (side) { stage.camera.setViewOffset(W, H, -0.17 * W, 0, W, H); kx = 0.6; ky = 0.74; }
    else { stage.camera.setViewOffset(W, H, 0, 0.07 * H, W, H); kx = 0.92; ky = 0.46; }
    scale = side ? 0.8 : 0.72;
    air.uniforms.uSize.value = (phone ? 30 : 38) * (H / 900) * stage.renderer.getPixelRatio() * (phone ? 1.6 : 1);
    return true;
  };

  const v = new Vector3(), look = new Vector3();
  const project = (pos, out) => { v.copy(pos).project(stage.camera); out.x = (v.x * 0.5 + 0.5) * W; out.y = (-v.y * 0.5 + 0.5) * H; return out; };
  const A = { x: 0, y: 0 }, B = { x: 0, y: 0 };

  const draw = p => {
    if (dead || !W) return;
    lastP = p;
    const a0 = seg(p, 0.04, 0.13) - seg(p, 0.925, 0.985);
    const a1 = seg(p, 0.10, 0.20) - seg(p, 0.89, 0.955);
    const a2 = seg(p, 0.14, 0.28) - seg(p, 0.84, 0.92);
    unit.explode(a0, a1, a2, scale);

    const w = CHAPTERS.map((_, i) => weight(p, i));
    const sum = Math.min(1, w.reduce((s, x) => s + x, 0));
    // the camera: the opening and the whole unit apart, then each chapter's own view
    const base = { look: INTRO.look.map((x, i) => lerp(x, APART.look[i], a2)), az: lerp(INTRO.az, APART.az, a2), el: lerp(INTRO.el, APART.el, a2), hw: lerp(INTRO.hw, APART.hw, a2), hh: lerp(INTRO.hh, APART.hh, a2) };
    let lx = base.look[0] * (1 - sum), ly = base.look[1] * (1 - sum), lz = base.look[2] * (1 - sum);
    let az = base.az * (1 - sum), el = base.el * (1 - sum);
    let d = stage.fit(base.hw / kx, base.hh / ky) * (1 - sum);
    CHAPTERS.forEach((c, i) => {
      if (!w[i]) return;
      lx += c.look[0] * w[i]; ly += c.look[1] * w[i]; lz += c.look[2] * w[i];
      az += c.az * w[i]; el += c.el * w[i];
      d += stage.fit(c.hw / kx, c.hh / ky) * w[i];
    });
    stage.target.set(lx, ly, lz);
    stage.orbit(az + 0.9 * Math.sin(idle * 0.42), el + 0.4 * Math.sin(idle * 0.31 + 1), d);

    // the parts: the ones in focus come forward and turn, the rest step back into the dark
    for (const part of Object.values(unit.parts)) {
      let dim = 0, mx = 0, my = 0, mz = 0, ry = 0;
      CHAPTERS.forEach((c, i) => {
        if (!w[i]) return;
        const m = c.move[part.name];
        if (m) { mx += m[0] * w[i]; my += m[1] * w[i]; mz += m[2] * w[i]; ry += m[3] * w[i]; }
        if (!c.parts.includes(part.name)) dim += w[i] * (c.soft ?? 1);
      });
      part.node.position.x += mx; part.node.position.y += my; part.node.position.z += mz;
      part.node.rotation.y = ry * Math.PI / 180;
      unit.dim(part.name, Math.round(clamp(dim) * 100) / 100);
    }
    const c1 = CH.from, c4 = CH.from + 3 * CH.len;
    unit.dampers(lerp(0.75, 0.1 + 0.9 * clamp((p - c1) / CH.len), w[0]), 0.6);
    unit.coilGlow(w[2] * (0.86 + 0.14 * Math.sin(idle * 2.2)));
    unit.fan.rotation.x = p * 260 + w[3] * clamp((p - c4) / CH.len) * 40 + idle * (1.1 + 5 * w[3]);
    const run = (1 - seg(p, 0.0, 0.05)) + seg(p, 0.955, 1.0);
    air.group.visible = run > 0.001;
    air.uniforms.uFade.value = run;
    air.uniforms.uTime.value = p * 240 + idle;
    stage.floor.material.uniforms.uFade.value = 1 - 0.75 * a2;
    stage.render();
    if (dead) return;

    // the drawn overlay: a leader from the words to the part in focus, and the controller's wires
    let top = -1, best = 0.02;
    w.forEach((x, i) => { if (x > best) { best = x; top = i; } });
    if (top >= 0 && top < 4 && steps[top]) {
      const r = steps[top].getBoundingClientRect(), hr = host.getBoundingClientRect();
      unit.at(CHAPTERS[top].parts[0], look); project(look, B);
      if (side) { A.x = r.right - hr.left + 20; A.y = r.top - hr.top + 12; leader.setAttribute('d', `M${A.x.toFixed(1)} ${A.y.toFixed(1)}H${(A.x + 36).toFixed(1)}L${B.x.toFixed(1)} ${B.y.toFixed(1)}`); }
      else { A.x = r.left - hr.left + 8; A.y = r.top - hr.top - 14; leader.setAttribute('d', `M${A.x.toFixed(1)} ${A.y.toFixed(1)}V${(A.y - 20).toFixed(1)}L${B.x.toFixed(1)} ${B.y.toFixed(1)}`); }
      dot.setAttribute('cx', B.x.toFixed(1)); dot.setAttribute('cy', B.y.toFixed(1));
      leader.style.opacity = dot.style.opacity = String(best);
    } else { leader.style.opacity = dot.style.opacity = '0'; }
    const sw = w[4];
    if (sw > 0.01) {
      unit.at('controls_panel', look); project(look, A);
      SIGNALS.forEach((name, i) => {
        unit.at(name, look); project(look, B);
        const mx = (A.x + B.x) / 2, my = Math.min(A.y, B.y) - (0.1 + 0.02 * i) * H;
        wires[i].setAttribute('d', `M${A.x.toFixed(1)} ${A.y.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${B.x.toFixed(1)} ${B.y.toFixed(1)}`);
        wires[i].style.strokeDashoffset = String(-(p * 9000 + i * 23 + idle * 60));
        wires[i].style.opacity = String(sw);
      });
    } else for (const el of wires) el.style.opacity = '0';
  };

  if (!size()) return null;
  draw(0);
  if (dead) { stage.destroy(); return null; }
  root.classList.add('gl-on');
  new ResizeObserver(() => { if (size()) draw(lastP); }).observe(canvas);
  if (capture) window.__storyShot = (p, centred) => {
    if (centred) { stage.camera.clearViewOffset(); kx = 0.94; ky = 0.86; host.querySelector('.unit__lines').style.display = 'none'; }
    draw(p); return canvas.toDataURL('image/webp', 0.92);
  };
  // the breathing loop: while it runs it is the only renderer, and the scroll only hands it the new p
  let seen = false, stopped = !!capture;
  const live = () => seen && !stopped && !dead && !document.hidden;
  const slow = governor(tier => {
    if (tier === 1) { stage.pixelCap = 1.2e6; maxDpr = 1; if (size()) draw(lastP); }
    else stopped = true;                                            // too slow to breathe: draw on scroll only, as before
  });
  const frames = loop((dt, now, raw) => { idle += dt; draw(lastP); slow(raw); }, live);
  watch(root, v => { seen = v; frames.kick(); });
  return { draw(p) { if (live()) { lastP = p; frames.kick(); } else draw(p); }, refresh() { if (size()) draw(lastP); } };
}
