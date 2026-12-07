import { BOWL_TYPES, BALL_R, G, PITCHES, S_STUMPS_Z } from './constants.js';
import { clamp, rand, randn, weighted, chance, DEG } from '../core/util.js';

export function releasePoint(bowlType, noBall) {
  const bt = BOWL_TYPES[bowlType] || BOWL_TYPES.RM;
  return { x: bt.arm === 'R' ? -0.3 : 0.3, y: bt.pace ? 2.2 : 1.98, z: noBall ? 8.6 : 9.05 };
}

// Turn a bowling intention into exact launch conditions.
// opts: { bowler, variation, target:{x,z}, quality 0..1, hand ('R'|'L' of batter), pitch, noBall }
export function makeDelivery(opts) {
  const { bowler, variation = 'stock', hand = 'R' } = opts;
  const bt = BOWL_TYPES[bowler.bowlType] || BOWL_TYPES.RM;
  const cond = PITCHES[opts.pitch || 'balanced'] || PITCHES.balanced;
  const skill = clamp((bowler.bowl || 50) / 100, 0.25, 0.99);
  const q = clamp(opts.quality ?? 0.8, 0, 1);
  const offSign = hand === 'R' ? -1 : 1;
  const rel = releasePoint(bowler.bowlType, opts.noBall);
  let kmh = bt.kmh + (skill - 0.8) * (bt.pace ? 22 : 10) + randn() * (bt.pace ? 1.8 : 1.2);
  let swing = 0, cut = 0, turnDeg = 0, eAdj = 0, seam = 0;
  const fric = bt.pace ? 0.88 : 0.8;
  if (bt.pace) {
    seam = (0.25 + 0.5 * skill) * cond.seam;
    const mag = (1.8 + 3.4 * skill) * cond.swing * (0.85 + 0.3 * Math.random());
    switch (variation) {
      case 'out': swing = offSign * mag; kmh *= 0.985; break;
      case 'in': swing = -offSign * mag; kmh *= 0.985; break;
      case 'offcut': cut = -offSign; kmh *= 0.9; seam *= 0.4; break;
      case 'legcut': cut = offSign; kmh *= 0.9; seam *= 0.4; break;
      case 'slower': kmh *= 0.79; seam *= 0.5; break;
      case 'bouncer': kmh *= 1.02; eAdj = 0.03; break;
      case 'yorker': break;
      default: swing = (Math.random() < 0.5 ? 1 : -1) * mag * 0.22;
    }
  } else {
    const dir = bt.spin; // physical turn direction in x
    const base = (1.6 + 4.2 * skill) * cond.turn * (0.8 + 0.4 * Math.random());
    switch (variation) {
      case 'other': turnDeg = -dir * base * 0.85; break;
      case 'top': turnDeg = dir * base * 0.25; eAdj = 0.07; kmh *= 0.97; break;
      case 'flight': turnDeg = dir * base * 1.15; kmh *= 0.86; break;
      case 'quick': turnDeg = dir * base * 0.5; eAdj = -0.03; kmh *= 1.13; break;
      case 'slider': turnDeg = 0; eAdj = -0.06; kmh *= 1.05; break;
      default: turnDeg = dir * base;
    }
    swing = -dir * 0.45; // drift before the turn
  }
  kmh *= 0.955 + 0.06 * q;
  kmh = clamp(kmh, 60, 158);
  // accuracy error
  const sl = 0.12 + (1 - skill) * 0.45 + (1 - q) * 1.25;
  const sx = 0.035 + (1 - skill) * 0.14 + (1 - q) * 0.42;
  const target = {
    x: clamp(opts.target.x + randn() * sx, -2.2, 2.2),
    z: clamp(opts.target.z + randn() * sl, -13.5, 6.5),
  };
  const vz = kmh / 3.6;
  const T = (rel.z - target.z) / vz;
  const vx = (target.x - rel.x - 0.5 * swing * T * T) / T;
  const vy = (BALL_R - rel.y + 0.5 * G * T * T) / T;
  const seamVx = cut ? cut * (0.45 + 0.6 * skill) * cond.seam * (0.8 + 0.4 * Math.random()) : randn() * seam * (bt.pace ? 0.55 : 0.15);
  const e = (bt.pace ? 0.56 : 0.53) * cond.bounce + eAdj;
  const movement = clamp(Math.abs(bt.pace ? swing : 0) / 5 + Math.abs(turnDeg) / 6 + Math.abs(seamVx) / 1.1, 0, 1);
  return {
    rel, vel: { x: vx, y: vy, z: -vz }, swing,
    bounceCfg: { e, fric, turn: turnDeg * DEG, seamVx },
    kmh: Math.round(kmh), target, intended: { ...opts.target }, variation, pace: bt.pace,
    noBall: !!opts.noBall, movement, quality: q, hand, offSign,
  };
}

export function lengthName(pitchZ) {
  const d = pitchZ - S_STUMPS_Z;
  if (d < 0) return 'full toss';
  if (d < 2.0) return 'yorker';
  if (d < 4.2) return 'full';
  if (d < 6.2) return 'good length';
  if (d < 8.5) return 'short of a length';
  return 'short';
}

const PACE_W = {
  pp: { stock: 30, out: 22, in: 14, slower: 6, bouncer: 8, yorker: 5, offcut: 6, legcut: 6 },
  mid: { stock: 30, out: 10, in: 8, offcut: 12, legcut: 12, slower: 12, bouncer: 9, yorker: 7 },
  death: { stock: 12, slower: 22, yorker: 30, bouncer: 12, offcut: 10, legcut: 8, out: 3, in: 3 },
};
const SPIN_W = { stock: 46, other: 14, top: 11, flight: 12, quick: 10, slider: 7 };

// AI bowler: choose variation + target + execution quality
export function aiDelivery(bowler, ctx) {
  const bt = BOWL_TYPES[bowler.bowlType] || BOWL_TYPES.RM;
  const offSign = ctx.hand === 'R' ? -1 : 1;
  const skill = clamp(bowler.bowl / 100, 0.25, 0.99);
  let variation;
  if (bt.pace) {
    const w = { ...PACE_W[ctx.phase || 'mid'] };
    if (ctx.freeHit) { w.yorker += 30; w.slower += 10; w.bouncer = 2; }
    if (ctx.last === 'bouncer') w.bouncer = 1;
    variation = weighted(Object.entries(w));
  } else {
    variation = weighted(Object.entries(SPIN_W));
  }
  const S = S_STUMPS_Z;
  let tz, tx;
  if (bt.pace) {
    switch (variation) {
      case 'yorker': tz = S + rand(1.25, 1.9); tx = chance(0.28) ? offSign * rand(0.5, 0.72) : offSign * rand(-0.05, 0.12); break;
      case 'bouncer': tz = S + rand(10.5, 12.5); tx = -offSign * rand(-0.05, 0.25); break;
      case 'slower': tz = S + rand(4.3, 6.6); tx = offSign * rand(0.0, 0.4); break;
      case 'in': tz = S + rand(5.0, 7.4); tx = offSign * rand(-0.02, 0.2); break;
      default: tz = S + rand(5.2, 7.6); tx = offSign * rand(0.06, 0.36);
    }
  } else {
    const intoBat = Math.sign(bt.spin) === -offSign; // stock turns toward batter's leg side
    tz = S + (variation === 'flight' ? rand(3.1, 4.6) : variation === 'quick' ? rand(4.5, 6.0) : rand(3.7, 5.6));
    tx = intoBat ? offSign * rand(0.12, 0.42) : offSign * rand(-0.08, 0.16);
  }
  let q = 0.6 + 0.36 * skill + randn() * 0.09;
  if (ctx.vsUser) q += ({ easy: -0.16, pro: -0.02, legend: 0.06 })[ctx.difficulty] ?? 0;
  if (chance(ctx.vsUser && ctx.difficulty === 'easy' ? 0.1 : 0.05)) q = rand(0.1, 0.35); // loose one
  const noBall = chance(0.006);
  return { variation, target: { x: tx, z: tz }, quality: clamp(q, 0.05, 1), noBall };
}
