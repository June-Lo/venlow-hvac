// The hero: the unit on a dark ground, its front as glass, air running through it by temperature.
// One WebGL context. The still (img.unit-still) stays under the canvas until the first good frame, and comes
// back if the context or a shader fails.
import { loadAHU, makeUnit, makeAir, makeStage } from './ahu.js';
import { reduced, isPhone, finePointer, watch, pauseButton, loop, capture, lerp, smooth, clamp, governor, perf } from './util.js';

export async function mountHero(host) {
  const canvas = host.querySelector('canvas');
  if (!canvas || (reduced() && !capture)) return null;
  const phone = isPhone();
  let dead = false;
  const still = () => { dead = true; host.classList.remove('is-live'); host.classList.add('is-still'); };
  const stage = makeStage(canvas, { phone, onFail: still });
  if (!stage || dead) { still(); return null; }

  const gltf = await loadAHU();
  const unit = makeUnit(gltf);
  unit.glassFront(0.06);
  unit.dampers(0.78, 0.62);
  stage.scene.add(unit.root);
  const air = makeAir(phone ? { points: 2200, trails: 900 } : { points: 7500, trails: 3400 });
  stage.scene.add(air.group);

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let t = capture ? 40 : Math.random() * 20, born = 0, visible = true, paused = false, dist = 8;
  const frame = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    air.uniforms.uSize.value = (phone ? 34 : 44) * (h / 566) * stage.renderer.getPixelRatio() * (phone ? 1.5 : 1);
    stage.target.set(0.05, 0.98, 0);
    // a wide stage shows the whole air path; a narrow one fits the unit and lets the air run off the sides
    dist = w / h > 1.7 ? stage.fit(3.55, 1.6) : stage.fit(2.8, 1.5);
  };
  let maxDpr = phone ? 1.5 : 2;
  const size = () => { if (stage.resize(maxDpr)) frame(); };
  size();
  new ResizeObserver(() => { size(); if (!run()) draw(0); }).observe(canvas);

  const draw = dt => {
    t += dt; born += dt;
    pointer.x = lerp(pointer.x, pointer.tx, 1 - Math.exp(-dt * 3.5));
    pointer.y = lerp(pointer.y, pointer.ty, 1 - Math.exp(-dt * 3.5));
    // the unit arrives a little oversize and turned, and settles decelerating (most of the travel in the first third)
    const enter = capture ? 1 : (1 - Math.exp(-3.41 * clamp(born / 1.5))) / (1 - Math.exp(-3.41));
    air.uniforms.uTime.value = t;
    air.uniforms.uFade.value = capture ? 1 : smooth(clamp((born - 0.15) / 1.6));
    unit.fan.rotation.x = t * 7.5;
    const az = 17 + 5 * Math.sin(t * 0.21) + pointer.x * 5 + 9 * (1 - enter);
    const el = 9.5 + 1.5 * Math.sin(t * 0.17 + 1) - pointer.y * 2.5;
    stage.orbit(az, el, dist * (1 - 0.09 * (1 - enter)));
    return stage.render();
  };
  const run = () => visible && !paused && !dead && !document.hidden;
  // a GPU that cannot hold the scene: first less of it (fewer pixels, a third of the air), then the still
  const slow = governor(tier => {
    if (tier === 1) { stage.pixelCap = 1.2e6; maxDpr = 1; air.thin(0.35); size(); }
    else { frames.stop(); still(); pause.el.hidden = true; stage.destroy(); }
  });
  const frames = loop((dt, now, raw) => { draw(dt); slow(raw); }, run);

  // first frame: only then does the still give way
  if (!draw(0) || dead) { still(); stage.destroy(); return null; }
  host.classList.add('is-live');
  if (capture) {
    window.__heroShot = (time = 40) => { t = time; born = 99; draw(0); return canvas.toDataURL('image/webp', 0.92); };
    return null;
  }
  const pause = pauseButton(host, 'the airflow animation', p => { paused = p; frames.kick(); });
  watch(host, v => { visible = v; frames.kick(); }, '0px');
  if (finePointer()) {
    window.addEventListener('pointermove', e => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });
  }
  frames.kick();
  return { stage, unit };
}
