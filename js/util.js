// Small helpers that do not need three.js, so the page's words can appear before the 3D arrives.
export const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const ease = t => 1 - (1 - clamp(t, 0, 1)) ** 3;
export const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

export function el(tag, text, attrs = {}) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Pointer position from -1 to 1, eased, also written to --mx and --my for page elements (parallax)
export const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; }
}, { passive: true });
export function parallax(dt) {
  if (still) return;
  ptr.x = damp(ptr.x, ptr.tx, 4, dt); ptr.y = damp(ptr.y, ptr.ty, 4, dt);
  const d = document.documentElement.style;
  d.setProperty('--mx', ptr.x.toFixed(3)); d.setProperty('--my', ptr.y.toFixed(3)); d.setProperty('--sy', Math.round(scrollY));
}
