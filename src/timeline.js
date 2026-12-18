// the scroll story's clock, shared by the words (main.js) and the 3D (story3d.js): five chapters between
// CH.from and CH.from + 5 * CH.len of the scroll progress
export const CH = { from: 0.32, len: 0.102, count: 5 };
const io = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const cl = t => Math.min(1, Math.max(0, t));
export const seg = (p, a, b) => io(cl((p - a) / (b - a)));
/* a soft S for the camera and the parts (close to linear in the middle, so a chapter change is one travelling move),
   a decelerating landing for what arrives and an accelerating leave for what goes */
const sp = t => { const a = Math.pow(t, 1.42), b = Math.pow(1 - t, 1.42); return a / (a + b); };
export const lin = (p, a, b) => cl((p - a) / (b - a));
export const soft = (p, a, b) => sp(lin(p, a, b));
export const land = t => (1 - Math.exp(-3.41 * cl(t))) / (1 - Math.exp(-3.41));
export const leave = t => Math.pow(cl(t), 2.3);
export const inAt = (p, i) => soft(p, CH.from + i * CH.len - 0.028, CH.from + i * CH.len + 0.034);
export const outAt = (p, i) => soft(p, CH.from + (i + 1) * CH.len - 0.028, CH.from + (i + 1) * CH.len + 0.034);
export const weight = (p, i) => inAt(p, i) * (1 - outAt(p, i));
