// Venlow: the page's own scripts. The kit (assets/system.js, motion.js, layout.js) runs the nav, hovers, the
// hero's entrance and the two dealt moments; this adds the scenes the brief asks for.
import { scene, clamp } from '../assets/scenes/lib.js';
import { CH, seg, lin, land, leave } from './timeline.js';
import { reduced, whenNear, capture, isPhone, glOk, mq } from './util.js';
import { drawings, schematics, building, psychro, timeline, titleBlock, trend } from './sections.js';
import { magnetic, smoothScroll } from './ui.js';

const html = document.documentElement;
const idle = fn => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 200));

/* 1. the hero: the three.js chunk loads after the first paint; the still shows until its first frame */
const heroStage = document.querySelector('#hero-stage');
if (heroStage && (!reduced() || capture) && glOk()) {
  idle(() => import('./hero.js').then(m => m.mountHero(heroStage)).catch(e => { console.warn('hero scene:', e.message); heroStage.classList.add('is-still'); }));
} else if (heroStage) {
  heroStage.classList.add('is-still');
}

/* 2. the scroll story: a held stage from the kit's scene library, the words here, the 3D in its own chunk */
const unit = document.querySelector('#unit');
if (unit) {
  const steps = [...unit.querySelectorAll('.unit__step')], lede = unit.querySelector('.unit__lede'), rail = [...unit.querySelectorAll('.unit__rail i')];
  let impl = null, asked = false;
  const words = p => {
    let top = -1, best = 0;
    steps.forEach((el, i) => {
      const s0 = CH.from + i * CH.len, s1 = s0 + CH.len;
      // one step leaves before the next arrives: never two paragraphs on each other
      // it lands decelerating (the fade done in the first half of the rise) and leaves accelerating
      const aL = lin(p, s0 + 0.004, s0 + 0.036), bL = i === steps.length - 1 ? lin(p, s1 - 0.012, s1 + 0.02) : lin(p, s1 - 0.026, s1 + 0.002);
      const a = land(aL), b = leave(bL), o = clamp(aL * 2.2) * (1 - b);
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translate3d(0, ${((1 - a) * 22 - b * 14).toFixed(1)}px, 0)`;
      el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
      if (rail[i]) rail[i].style.setProperty('--f', clamp((p - CH.from - i * CH.len) / CH.len).toFixed(3));
      if (o > best) { best = o; top = i; }
    });
    // the opening line holds the place until the first part arrives, and returns when the unit is whole again
    if (lede) { const o = 1 - seg(p, CH.from - 0.034, CH.from - 0.004) + seg(p, 0.86, 0.9); lede.style.opacity = o.toFixed(3); lede.style.visibility = o < 0.01 ? 'hidden' : 'visible'; }
  };
  const clear = () => { [...steps, lede].forEach(el => { if (el) el.removeAttribute('style'); }); };
  const ctrl = scene(unit, {
    hold: 4, phone: { hold: 4 }, tau: 0.1, minHeight: 560,
    update(p) { words(p); if (impl) impl.draw(p); },
    rest: clear,
  });
  unit.dataset.bigSceneMounted = '1';
  const load = () => {
    if (asked || !ctrl || !ctrl.live || !glOk()) return; asked = true;
    import('./story3d.js').then(m => m.mountStory(unit)).then(r => { impl = r; if (r) r.draw(ctrl.p); }).catch(e => console.warn('story scene:', e.message));
  };
  if (capture === 'story') load(); else whenNear(unit, '120% 0px').then(load);
}

/* 3. the flow field: its own WebGL2 context, mounted when it comes near */
const cfd = document.querySelector('[data-cfd]');
if (cfd && (!reduced() || capture) && glOk()) {
  cfd.dataset.hall = mq('(max-width: 767px), (max-width: 1023px) and (orientation: portrait)').matches ? 'tall' : 'wide';   // a phone, or a tablet held upright
  const go = () => import('./cfd.js').then(m => m.mountCFD(cfd)).catch(e => console.warn('flow field:', e.message));
  if (capture === 'cfd') go(); else whenNear(cfd, '80% 0px').then(go);
} else if (cfd) {
  cfd.classList.add('is-still');
}

/* 4. the drawn sections and the small interactions */
drawings(); schematics(); building(); psychro(); timeline(); titleBlock(); trend();
magnetic();
if (!capture) smoothScroll();
html.classList.add('vl-ready');
