// Micro-interactions the kit's motion layer does not have: magnetic primary buttons and smooth wheel scroll.
import Lenis from 'lenis';
import { reduced, finePointer } from './util.js';

/* a primary button leans a few pixels toward a fine pointer near it (the CSS `translate` property, so the
   kit's own hover and press transforms keep working) */
export function magnetic() {
  if (reduced() || !finePointer()) return;
  const R = 70, PULL = 0.22;
  document.querySelectorAll('.btn--primary').forEach(b => {
    if (b.closest('.nav')) return;
    let on = false;
    const move = e => {
      const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy;
      const near = Math.abs(dx) < r.width / 2 + R && Math.abs(dy) < r.height / 2 + R;
      if (near) { b.style.translate = `${(dx * PULL * Math.min(1, 60 / (r.width / 2))).toFixed(1)}px ${(dy * PULL).toFixed(1)}px`; on = true; }
      else if (on) { b.style.translate = ''; on = false; }
    };
    window.addEventListener('pointermove', move, { passive: true });
  });
}

/* Lenis on desktop wheels only: touch and trackpad-native devices keep the browser's own scroll, and
   reduced motion never gets it. window.lenis lets the kit's checks drive the page. */
export function smoothScroll() {
  if (reduced() || !finePointer() || window.innerWidth < 1024) return null;
  const lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1, smoothWheel: true, syncTouch: false, anchors: true });
  window.lenis = lenis;
  const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  return lenis;
}
