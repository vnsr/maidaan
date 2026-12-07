// Small math + random helpers shared by engine, renderer and UI.
export const DEG = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - (1 - clamp(t, 0, 1)) ** 2;
export const easeIn = (t) => clamp(t, 0, 1) ** 2;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const chance = (p) => Math.random() < p;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
// items: [[value, weight], ...]
export function weighted(items) {
  let tot = 0;
  for (const it of items) tot += Math.max(0, it[1]);
  let r = Math.random() * tot;
  for (const it of items) { r -= Math.max(0, it[1]); if (r <= 0) return it[0]; }
  return items[items.length - 1][0];
}
export const hyp = Math.hypot;
export function angDiff(a, b) { // smallest signed difference a-b in radians
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
export function approachAngle(cur, target, maxStep) {
  const d = angDiff(target, cur);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
export const fmtOvers = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const sr = (r, b) => (b ? ((r * 100) / b).toFixed(1) : '0.0');
export const econ = (r, balls) => (balls ? ((r * 6) / balls).toFixed(2) : '0.00');
export const rr = (r, balls) => (balls ? ((r * 6) / balls).toFixed(2) : '0.00');
// deterministic hash for stable per-name choices
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function shortName(full) {
  const p = full.split(' ');
  return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : full;
}
export function surname(full) { const p = full.split(' '); return p[p.length - 1]; }
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
