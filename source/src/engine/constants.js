// World coordinates: metres. Pitch centre at origin, y up.
// Bowler runs in from +z and bowls toward the striker at -z.
// Camera (broadcast) sits behind the bowler looking toward -z, so screen-right = +x.
import { clamp } from '../core/util.js';

export const S_STUMPS_Z = -10.06; // striker's stumps
export const N_STUMPS_Z = 10.06; // bowler's-end stumps
export const S_CREASE_Z = -8.84; // striker's popping crease
export const N_CREASE_Z = 8.84;
export const STUMP_H = 0.711;
export const STUMPS_HALF_W = 0.1143;
export const BALL_R = 0.036;
export const G = 9.81;
export const BOUND_A = 62; // boundary ellipse half-width (square)
export const BOUND_B = 68; // boundary ellipse half-length (straight)
export const CIRCLE_R = 27.43; // 30-yard circle
export const DRAG_K = 0.0040; // quadratic air drag for struck balls
export const THROW_SPEED = 27;

export const boundaryF = (x, z) => (x * x) / (BOUND_A * BOUND_A) + (z * z) / (BOUND_B * BOUND_B);
export function boundaryDist(px, pz, dx, dz) {
  const a2 = BOUND_A * BOUND_A, b2 = BOUND_B * BOUND_B;
  const A = (dx * dx) / a2 + (dz * dz) / b2;
  const B = 2 * ((px * dx) / a2 + (pz * dz) / b2);
  const C = (px * px) / a2 + (pz * pz) / b2 - 1;
  const disc = B * B - 4 * A * C;
  return (-B + Math.sqrt(Math.max(0, disc))) / (2 * A);
}
// inside the 30-yard "stadium" shape (two semicircles joined)
export function inCircle(x, z) {
  const zc = clamp(z, S_STUMPS_Z, N_STUMPS_Z);
  return Math.hypot(x, z - zc) <= CIRCLE_R;
}

export const FORMAT = (overs) => ({
  overs,
  powerplay: overs >= 50 ? 10 : overs >= 20 ? 6 : overs >= 10 ? 3 : overs >= 5 ? 2 : 1,
  maxBowlerOvers: Math.max(1, Math.ceil(overs / 5)),
  maxOutside: (over) => 5,
});

// Bowler types: base speed km/h, arm, spin family
export const BOWL_TYPES = {
  RF: { pace: true, arm: 'R', kmh: 143, label: 'Right-arm fast' },
  RFM: { pace: true, arm: 'R', kmh: 135, label: 'Right-arm fast-medium' },
  RM: { pace: true, arm: 'R', kmh: 125, label: 'Right-arm medium' },
  LF: { pace: true, arm: 'L', kmh: 141, label: 'Left-arm fast' },
  LFM: { pace: true, arm: 'L', kmh: 133, label: 'Left-arm fast-medium' },
  OB: { pace: false, arm: 'R', kmh: 86, spin: 1, label: 'Off-spin' },
  LB: { pace: false, arm: 'R', kmh: 83, spin: -1, label: 'Leg-spin' },
  SLA: { pace: false, arm: 'L', kmh: 88, spin: -1, label: 'Left-arm orthodox' },
  LWS: { pace: false, arm: 'L', kmh: 82, spin: 1, label: 'Left-arm wrist-spin' },
};

export const PACE_VARIATIONS = [
  { key: 'stock', label: 'Seam' },
  { key: 'out', label: 'Out-swing' },
  { key: 'in', label: 'In-swing' },
  { key: 'offcut', label: 'Off-cutter' },
  { key: 'legcut', label: 'Leg-cutter' },
  { key: 'slower', label: 'Slower ball' },
  { key: 'yorker', label: 'Yorker' },
  { key: 'bouncer', label: 'Bouncer' },
];
export const OTHER_NAME = { OB: 'Doosra', LB: 'Googly', SLA: 'Arm ball', LWS: "Wrong'un" };
export function spinVariations(type) {
  return [
    { key: 'stock', label: type === 'OB' ? 'Off-break' : type === 'LB' ? 'Leg-break' : 'Stock' },
    { key: 'other', label: OTHER_NAME[type] || 'Other one' },
    { key: 'top', label: 'Top-spinner' },
    { key: 'flight', label: 'Flighted' },
    { key: 'quick', label: 'Quicker' },
    { key: 'slider', label: 'Slider' },
  ];
}

export const PITCHES = {
  balanced: { label: 'Normal', swing: 1, seam: 1, turn: 1, bounce: 1, pace: 1 },
  green: { label: 'Green', swing: 1.25, seam: 1.5, turn: 0.7, bounce: 1.06, pace: 1.03 },
  dusty: { label: 'Dusty', swing: 0.8, seam: 0.8, turn: 1.6, bounce: 0.95, pace: 0.97 },
  flat: { label: 'Flat', swing: 0.8, seam: 0.7, turn: 0.75, bounce: 0.98, pace: 1.0 },
};

// Test matches: two innings each within a time budget. Totals are about 60% of real Tests (shorter innings),
// so the follow-on margins are scaled down too. par = expected run rate, allOut = overs to bowl a side out.
export const TEST_FORMATS = {
  short: { key: 'short', label: 'Short', days: 2, perDay: 80, followOn: 75, par: 4.6, allOut: 38, big: 330 },
  classic: { key: 'classic', label: 'Classic', days: 3, perDay: 80, followOn: 100, par: 4.6, allOut: 38, big: 330 },
  full: { key: 'full', label: 'Full', days: 5, perDay: 90, followOn: 150, par: 4.6, allOut: 38, big: 360 },
};
