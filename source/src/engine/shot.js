import { S_STUMPS_Z, STUMPS_HALF_W } from './constants.js';
import { clamp, rand, randn, chance, DEG, pick } from '../core/util.js';

// Timing windows in game-seconds, scaled by difficulty
export const TIMING = { perfect: 0.045, good: 0.09, edge: 0.15 };
export const LEAD = 0.03;
export const DIFF = {
  easy: { win: 1.6, slow: 0.5, marker: true },
  pro: { win: 1.0, slow: 0.66, marker: true },
  legend: { win: 0.72, slow: 0.85, marker: false },
};

// world direction for field angle theta (deg; 0 = straight back past the bowler, +90 = batter's off side)
export function thetaDir(theta, offSign) {
  const r = theta * DEG;
  return { x: offSign * Math.sin(r), z: Math.cos(r) };
}
export function dirTheta(dx, dz, offSign) {
  return Math.atan2(dx * offSign, dz) / DEG;
}

// where the batter meets the ball (z) — front foot for full balls, back foot for short ones
export function contactZ(pitchZ, fullToss) {
  if (fullToss) return { z: -7.95, front: true };
  const d = pitchZ - S_STUMPS_Z;
  if (d < 2.3) return { z: clamp(pitchZ - 0.05, -9.0, -7.95), front: true };
  if (d < 6.7) return { z: -7.95, front: true };
  return { z: -9.1, front: false };
}

export function timingClass(e, win = 1) {
  const a = Math.abs(e);
  if (a <= TIMING.perfect * win) return 'perfect';
  if (a <= TIMING.good * win) return 'good';
  if (a <= TIMING.edge * win) return e < 0 ? 'early' : 'late';
  return e < 0 ? 'tooEarly' : 'tooLate';
}

// ---------- special shots ----------
export const SPECIALS = {
  helicopter: { name: 'helicopter shot', range: [-70, 12] },
  insideOut: { name: 'inside-out loft', range: [18, 58] },
  reverse: { name: 'reverse sweep', range: [72, 122] },
  ramp: { name: 'ramp', range: [122, 158] },
  scoop: { name: 'scoop', range: [162, 198] },
  paddle: { name: 'paddle sweep', range: [-152, -118] },
  slogSweep: { name: 'slog sweep', range: [-108, -62] },
};
// which special a swipe direction means (field angle, + = off side)
export function specialFor(theta, spin) {
  const a = Math.abs(theta);
  if (a > 152) return 'scoop';
  if (theta >= 118) return 'ramp';
  if (theta >= 62) return 'reverse';
  if (theta >= 16) return 'insideOut';
  if (theta >= -62) return 'helicopter';
  if (theta >= -115) return spin ? 'slogSweep' : 'helicopter';
  return 'paddle';
}
// how well a special suits the ball (0..1): h = height at contact, front = pitched up, offDist = line (+ = off side)
export function specialSuit(sp, h, front, offDist, spin) {
  const full = front && h < 0.95, yorker = front && h < 0.3;
  switch (sp) {
    case 'helicopter': return (yorker ? 1 : full ? 0.78 : h < 1.25 ? 0.45 : 0.25) * (offDist < 0.15 ? 1 : offDist < 0.45 ? 0.75 : 0.45);
    case 'scoop': return spin ? 0.3 : (full ? 0.92 : h < 1.4 ? 0.62 : 0.3) * (Math.abs(offDist) < 0.35 ? 1 : 0.6);
    case 'ramp': return spin ? 0.32 : (front ? 0.58 : h < 1.7 ? 0.9 : 0.5) * (offDist > -0.05 ? 1 : 0.6);
    case 'paddle': return (spin ? (front ? 0.92 : 0.6) : (full ? 0.72 : 0.42)) * (offDist < 0.35 ? 1 : 0.55);
    case 'reverse': return (spin ? (front ? 0.92 : 0.65) : (full ? 0.45 : 0.32)) * (offDist > -0.2 ? 1 : 0.6);
    case 'insideOut': return (spin ? (front ? 0.84 : 0.55) : (full ? 0.74 : 0.45)) * (offDist < 0.2 ? 1 : 0.65);
    case 'slogSweep': return (spin ? (front ? 0.8 : 0.5) : (full ? 0.45 : 0.3)) * (offDist < 0.25 ? 1 : 0.6);
    default: return 0.5;
  }
}

export function shotName(theta, kind, front, spin, special, lofted) {
  const a = Math.abs(theta);
  if (kind === 'special') {
    const n = (SPECIALS[special] || {}).name || 'improvised shot';
    return lofted && (special === 'reverse' || special === 'paddle') ? `lofted ${n}` : n;
  }
  if (kind === 'defend') return front ? 'forward defence' : 'back-foot defence';
  if (kind === 'push') {
    if (theta >= 100) return 'dab';
    if (theta >= 30) return 'push into the off side';
    if (theta >= -30) return 'push down the ground';
    if (theta >= -100) return 'nudge to the leg side';
    return 'tickle fine';
  }
  if (kind === 'loft') {
    if (a > 160) return 'scoop';
    if (theta >= 120) return 'upper cut';
    if (theta >= 70) return 'slash over point';
    if (theta >= 30) return 'lofted cover drive';
    if (theta >= -30) return 'lofted straight drive';
    if (theta >= -75) return front ? 'slog over midwicket' : 'pull';
    if (theta >= -120) return front && spin ? 'slog sweep' : 'hook';
    return 'flick over fine leg';
  }
  if (a > 160) return 'dab';
  if (theta >= 120) return 'late cut';
  if (theta >= 70) return front ? 'square drive' : 'cut';
  if (theta >= 35) return 'cover drive';
  if (theta >= 12) return 'off drive';
  if (theta >= -12) return 'straight drive';
  if (theta >= -40) return 'on drive';
  if (theta >= -75) return front ? 'flick' : 'pull';
  if (theta >= -120) return front && spin ? 'sweep' : 'pull';
  return 'glance';
}

export function regionName(theta) {
  const a = Math.abs(theta);
  if (a > 165) return 'behind the keeper';
  if (theta >= 125) return 'third man';
  if (theta >= 100) return 'gully';
  if (theta >= 75) return 'point';
  if (theta >= 45) return 'cover';
  if (theta >= 25) return 'extra cover';
  if (theta >= 8) return 'mid-off';
  if (theta >= -8) return 'straight';
  if (theta >= -25) return 'mid-on';
  if (theta >= -60) return 'midwicket';
  if (theta >= -105) return 'square leg';
  if (theta >= -140) return 'fine leg';
  return 'fine leg';
}

// how well a shot direction suits the ball (0..1)
export function suitability(theta, kind, offDist, h, front, spin) {
  if (kind === 'defend') return Math.abs(offDist) < 0.35 ? 1 : 0.8;
  if (kind === 'push') return 0.6 + 0.4 * Math.exp(-((offDist - (0.04 + 0.3 * Math.sin(theta * DEG))) ** 2) / (2 * 0.35 * 0.35));
  const r = theta * DEG;
  const pref = 0.04 + 0.33 * Math.sin(r);
  let lat = Math.exp(-((offDist - pref) ** 2) / (2 * 0.27 * 0.27));
  const a = Math.abs(theta);
  let vert;
  if (a < 62) vert = h < 0.95 ? 1 : Math.exp(-((h - 0.95) ** 2) / (2 * 0.22 * 0.22));
  else if (a < 125) vert = !front ? 1 : spin ? 0.85 : h > 0.55 ? 0.75 : 0.5;
  else vert = a > 160 ? (h < 0.9 ? 0.75 : 0.35) : 0.8;
  if (h < 0.16 && front && a < 150) vert *= 0.55; // yorker
  if (h > 1.55) vert *= a > 60 && a < 130 ? 0.8 : 0.45; // head-high
  if (kind === 'loft' && h > 1.2 && theta > 0 && theta < 70) vert *= 0.6;
  return clamp(lat * 0.9 + 0.1, 0, 1) * vert;
}

// Resolve bat-ball contact.
// shot {kind, theta}, e = timing error (s, + late), ballAt {x,y,z,vx,vy,vz}, del (delivery), bat (player), win (difficulty multiplier)
export function resolveShot({ shot, e, ballAt, del, bat, front, win = 1, charged = false }) {
  const offSign = del.offSign;
  const cls = timingClass(e, win * (shot.kind === 'defend' ? 1.6 : shot.kind === 'push' ? 1.25 : 1));
  const offDist = ballAt.x * offSign;
  const h = ballAt.y;
  const skill = clamp(bat.bat / 100, 0.1, 0.99);
  const inSpeed = Math.hypot(ballAt.vx, ballAt.vy, ballAt.vz);
  const spin = !del.pace;
  const kind = shot.kind;
  const theta = shot.theta ?? (kind === 'defend' ? 0 : 0);
  // dancing down smothers the movement; a ball dragged short punishes it
  const mov = (del.movement || 0) * (charged ? 0.5 : 1);
  const cBonus = !charged ? 0 : h < 1.05 ? 0.18 : -0.25;
  if (kind === 'special') return resolveSpecial({ shot, e, cls, ballAt, del, bat, front, win, offDist, h, skill, inSpeed, spin, mov, cBonus });
  const suit = clamp(suitability(theta, kind, offDist, h, front, spin) + (kind === 'loft' || kind === 'ground' ? cBonus : 0), 0, 1);
  const base = { timing: cls, suit, theta, kind, name: shotName(theta, kind, front, spin), offDist, h };

  if (cls === 'tooEarly' || cls === 'tooLate') {
    // a late jab can still find an edge
    if (cls === 'tooLate' && kind !== 'defend' && chance(0.25 + mov * 0.2)) return edgeOut('thin', base);
    return { ...base, type: 'miss' };
  }
  // beaten by movement / poor shot selection
  const pBeat = kind === 'defend' ? 0.012 + mov * 0.04 : kind === 'push' ? 0.02 + mov * 0.05 : (1 - suit) * 0.1 + mov * 0.04 - skill * 0.04;
  if (chance(clamp(pBeat, 0, 0.5))) return { ...base, type: 'miss', beaten: true };
  const baseEdge = { perfect: 0.012, good: 0.03, early: 0.08, late: 0.11 }[cls];
  let pEdge = kind === 'defend' || kind === 'push' ? 0.018 + mov * 0.06 + (cls === 'early' || cls === 'late' ? 0.05 : 0)
    : baseEdge + (1 - suit) * 0.14 + mov * 0.06 - skill * 0.05 + (kind === 'loft' ? 0.02 : 0);
  if (chance(clamp(pEdge, 0.01, 0.6))) {
    let et;
    const legSide = theta < -20;
    if ((kind === 'loft' || (theta < -55 && !front)) && chance(0.55)) et = 'top';
    else if (legSide && offDist > 0.12 && chance(0.5)) et = 'leading';
    else et = pick(['thin', 'thin', 'thick', 'thick', 'inside']);
    return edgeOut(et, base);
  }

  function edgeOut(et, b) {
    let th, spd, el;
    switch (et) {
      case 'thin': th = rand(148, 174); spd = Math.max(14, inSpeed * rand(0.55, 0.8)); el = rand(1, 11); break;
      case 'thick': th = rand(100, 145); spd = rand(11, 23); el = rand(-6, 16); break;
      case 'inside': th = -rand(148, 178); spd = rand(6, 15); el = rand(-15, 5); break;
      case 'top': th = theta + randn() * 25; spd = rand(13, 23); el = rand(58, 80); break;
      default: th = rand(8, 70); spd = rand(9, 16); el = rand(18, 44); // leading edge
    }
    // inside edge onto the stumps
    if (et === 'inside' && Math.abs(ballAt.x) < 0.32 && chance(0.33)) {
      const dz = S_STUMPS_Z - ballAt.z, dx = -ballAt.x * 0.7;
      const L = Math.hypot(dx, dz) || 1;
      return { ...b, type: 'edge', edge: 'playedOn', vel: { x: (dx / L) * 7, y: -0.5, z: (dz / L) * 7 }, quality: 0 };
    }
    const d = thetaDir(th, offSign);
    const c = Math.cos(el * DEG);
    return { ...b, type: 'edge', edge: et, theta: th, vel: { x: d.x * c * spd, y: Math.sin(el * DEG) * spd, z: d.z * c * spd }, quality: 0 };
  }

  const tf = { perfect: 1, good: 0.86, early: 0.62, late: 0.62 }[cls];
  const Q = tf * (0.55 + 0.45 * suit) * (0.85 + 0.15 * skill);
  const pw = clamp((bat.pow ?? bat.bat) / 100, 0.1, 1);
  const P = 0.66 + 0.34 * pw ** 1.5;
  let spd, el;
  let th = theta;
  const W = TIMING.good * win;
  const delta = clamp(e / W, -2.4, 2.4) * 11;
  th += theta >= -8 ? delta : -delta;
  th += randn() * (1 - Q) * 12;
  if (kind === 'defend') {
    spd = rand(2.5, 5.5); el = rand(-14, -3);
    th = clamp(theta, -60, 60) + randn() * 18;
  } else if (kind === 'push') {
    spd = (8 + 9 * Q) * rand(0.88, 1.12); el = rand(-4, 4);
    th = theta + (th - theta) * 0.5;
  } else if (kind === 'ground') {
    spd = (12.5 + 21.5 * Q) * P * rand(0.93, 1.07);
    el = clamp(2 + randn() * 3 + (h - 0.7) * 6, -8, 13);
  } else {
    spd = (21 + 20 * Q) * P * rand(0.92, 1.06);
    el = 30 + randn() * 4 - (1 - Q) * 8;
    if ((cls === 'early' || cls === 'late') && chance(0.32)) { el = rand(55, 72); spd *= 0.62; base.skied = true; }
  }
  const d = thetaDir(th, offSign);
  const c = Math.cos(el * DEG);
  return {
    ...base, type: 'hit', theta: th, quality: Q, power: spd,
    vel: { x: d.x * c * spd, y: Math.sin(el * DEG) * spd, z: d.z * c * spd },
  };
}

function edgeVel(th, spd, el, offSign) {
  const d = thetaDir(th, offSign), c = Math.cos(el * DEG);
  return { x: d.x * c * spd, y: Math.sin(el * DEG) * spd, z: d.z * c * spd };
}

// Special shots: big reward when the ball suits them, real danger when it doesn't.
function resolveSpecial({ shot, e, cls, ballAt, del, bat, front, win, offDist, h, skill, inSpeed, spin, mov, cBonus = 0 }) {
  const sp = shot.special;
  const offSign = del.offSign;
  const S = SPECIALS[sp] || SPECIALS.helicopter;
  const big = sp === 'helicopter' || sp === 'insideOut' || sp === 'slogSweep';
  const suit = clamp(specialSuit(sp, h, front, offDist, spin) + (skill - 0.75) * 0.25 + (big ? cBonus * 0.5 : Math.min(0, cBonus)), 0.05, 1);
  let theta = clamp(shot.theta ?? (S.range[0] + S.range[1]) / 2, S.range[0], S.range[1]);
  if (sp === 'scoop') theta = shot.theta < 0 ? clamp(-Math.abs(shot.theta), -198, -162) : clamp(Math.abs(shot.theta), 162, 198);
  const lofted = !!shot.loft;
  const base = { timing: cls, suit, theta, kind: 'special', special: sp, name: shotName(theta, 'special', front, spin, sp, lofted), offDist, h };
  if (cls === 'tooEarly' || cls === 'tooLate') {
    if (chance(0.22 + mov * 0.2)) return specialEdge('top');
    return { ...base, type: 'miss', beaten: true };
  }
  const pBeat = (1 - suit) * 0.24 + mov * 0.05 - skill * 0.03 + (cls === 'early' || cls === 'late' ? 0.06 : 0);
  if (chance(clamp(pBeat, 0.02, 0.55))) return { ...base, type: 'miss', beaten: true };
  const pEdge = ({ perfect: 0.03, good: 0.07, early: 0.16, late: 0.18 })[cls] + (1 - suit) * 0.22 + mov * 0.05 - skill * 0.04;
  if (chance(clamp(pEdge, 0.02, 0.6))) {
    const et = sp === 'scoop' || sp === 'ramp' || sp === 'paddle' ? pick(['thin', 'top', 'top']) : sp === 'reverse' ? pick(['thick', 'top']) : pick(['top', 'top', 'thick']);
    return specialEdge(et);
  }
  function specialEdge(et) {
    let th, spd, el;
    if (et === 'top') {
      th = sp === 'scoop' ? rand(170, 190) * (Math.random() < 0.5 ? 1 : -1) : sp === 'reverse' || sp === 'ramp' ? rand(110, 165) : sp === 'paddle' ? -rand(130, 175) : theta + randn() * 22;
      spd = rand(12, 21); el = rand(55, 78);
    } else if (et === 'thin') { th = (sp === 'paddle' ? -1 : 1) * rand(150, 176); spd = Math.max(13, inSpeed * rand(0.5, 0.75)); el = rand(4, 22); }
    else { th = rand(100, 150); spd = rand(10, 20); el = rand(-4, 18); }
    return { ...base, type: 'edge', edge: et, theta: th, vel: edgeVel(th, spd, el, offSign), quality: 0, skied: et === 'top' };
  }
  const tf = { perfect: 1, good: 0.86, early: 0.6, late: 0.6 }[cls];
  const Q = tf * (0.5 + 0.5 * suit) * (0.85 + 0.15 * skill);
  const pw = clamp((bat.pow ?? bat.bat) / 100, 0.1, 1);
  const P = 0.66 + 0.34 * pw ** 1.5;
  const W = TIMING.good * win;
  let th = theta + clamp(e / W, -2.4, 2.4) * 8 * (theta >= -8 ? 1 : -1) + randn() * (1 - Q) * 10;
  let spd, el;
  switch (sp) {
    case 'helicopter': spd = (21 + 20 * Q) * P * rand(0.92, 1.06); el = 30 + randn() * 4 - (1 - Q) * 8; break;
    case 'insideOut': spd = (20.5 + 19.5 * Q) * P * rand(0.92, 1.06); el = 28 + randn() * 4 - (1 - Q) * 8; break;
    case 'slogSweep': spd = (20 + 19 * Q) * P * rand(0.92, 1.06); el = 28 + randn() * 4 - (1 - Q) * 9; break;
    case 'scoop': spd = (spin ? 13 : inSpeed * (0.55 + 0.3 * Q)) * rand(0.92, 1.06); el = 34 + randn() * 5 - (1 - Q) * 12; break;
    case 'ramp': spd = (spin ? 13 : inSpeed * (0.7 + 0.3 * Q)) * rand(0.92, 1.06); el = 27 + randn() * 4 - (1 - Q) * 8; break;
    case 'paddle': spd = (spin ? 13 + 11 * Q : inSpeed * (0.45 + 0.3 * Q) + 4) * rand(0.9, 1.08); el = lofted ? 26 + randn() * 4 : clamp(2 + randn() * 3, -4, 9); break;
    case 'reverse': spd = (13 + 16 * Q) * (lofted ? P * 1.22 : 1) * rand(0.9, 1.08); el = lofted ? 27 + randn() * 4 - (1 - Q) * 7 : clamp(2 + randn() * 3, -4, 9); break;
    default: spd = 18; el = 20;
  }
  if ((cls === 'early' || cls === 'late') && el > 20 && chance(0.3)) { el = rand(55, 72); spd *= 0.6; base.skied = true; }
  th = clamp(th, -200, 200);
  return { ...base, type: 'hit', theta: th, quality: Q, power: spd, vel: edgeVel(th, spd, el, offSign) };
}

// ---------- AI batting ----------
// fielders: [{x,z,deep}] world positions; striker stumps origin for angles
function gapAdjust(theta, fielders, offSign, lofted) {
  const angs = [];
  for (const f of fielders) {
    const dx = f.x, dz = f.z - S_STUMPS_Z;
    const d = Math.hypot(dx, dz);
    if (lofted ? d < 40 : d > 48) continue;
    angs.push(Math.atan2(dx * offSign, dz) / DEG);
  }
  let best = theta, bestScore = -1;
  for (let k = -24; k <= 24; k += 4) {
    const t = theta + k;
    let m = 180;
    for (const a of angs) m = Math.min(m, Math.abs(((t - a + 540) % 360) - 180));
    const score = m - Math.abs(k) * 0.35;
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}

function weightedPick(list) {
  let t = list.reduce((a, [, w]) => a + w, 0) * Math.random();
  for (const [k, w] of list) { if ((t -= w) <= 0) return k; }
  return list[0][0];
}

export function aiChooseShot({ ballAt, del, front, bat, aggression, fielders, hitsStumps, freeHit, test }) {
  const offSign = del.offSign;
  const skill = clamp(bat.bat / 100, 0.1, 0.99);
  const noise = 0.03 + 0.07 * (1 - skill);
  const offDist = ballAt.x * offSign + randn() * noise;
  const h = ballAt.y + randn() * noise;
  const A = clamp(aggression + (freeHit ? 0.35 : 0), 0, 1);
  const spin = !del.pace;
  // Test batters leave more outside off stump
  if (!hitsStumps && offDist > (test ? 0.4 : 0.55) && chance((test ? 0.7 : 0.4) * (1 - A))) return null;
  if (h > 1.65 && !hitsStumps && chance(0.5 * (1 - A))) return null;
  let theta;
  if (!front) theta = offDist > 0.22 ? rand(70, 110) : -rand(55, 100);
  else if (offDist > 0.22) theta = rand(32, 72);
  else if (offDist < -0.06) theta = -rand(25, 80);
  else theta = rand(-18, 18);
  if (spin && front && chance(0.1 + A * 0.15)) theta = -rand(75, 105);
  const yorker = front && h < 0.18;
  const slot = (front && h < 0.8 && !yorker) || (!front && h > 0.75 && h < 1.5);
  const good = front && h > 0.25 && h < 0.95 && Math.abs(offDist) < 0.25;
  const w = {
    defend: (good ? 0.2 : 0.06) * (1 - A) + (yorker ? 0.3 : 0),
    push: 0.55 * (1 - A) + 0.14,
    ground: 0.22 + 0.25 * A + (slot ? 0.1 : 0),
    loft: A * A * (slot ? 0.85 : 0.35) * (0.6 + 0.4 * skill) + (freeHit ? 0.5 : 0),
  };
  if (yorker) { w.loft *= 0.3; w.ground *= 0.6; }
  // the occasional improvised shot from attacking batters
  const death = A > 0.7;
  const pSpecial = spin ? (front ? 0.03 + 0.06 * A : 0.006) : death ? (yorker ? 0.12 : front && h < 0.9 ? 0.04 : 0.02) * A : 0.008 * A;
  if (!freeHit && chance(pSpecial * (0.6 + 0.6 * skill) * (test ? 0.25 : 1))) {
    let sp;
    if (spin) sp = weightedPick([['slogSweep', 4], ['reverse', 3], ['paddle', 2], ['insideOut', 3]]);
    else sp = yorker ? weightedPick([['helicopter', 4], ['scoop', 2]]) : weightedPick([['scoop', 2], ['ramp', !front ? 3 : 1], ['helicopter', front ? 2 : 0.3], ['paddle', 1]]);
    const R = SPECIALS[sp].range;
    return { kind: 'special', special: sp, theta: rand(R[0], R[1]), loft: chance(0.3) };
  }
  let r = Math.random() * (w.defend + w.push + w.ground + w.loft);
  let kind = 'loft';
  for (const k of ['defend', 'push', 'ground']) { if ((r -= w[k]) <= 0) { kind = k; break; } }
  if (kind !== 'defend') theta = gapAdjust(theta, fielders, offSign, kind === 'loft');
  return { kind, theta };
}

// AI timing error distribution
export function aiTimingError({ bat, del, vsUser, difficulty, care = 1 }) {
  const skill = clamp(bat.bat / 100, 0.1, 0.99);
  let sigma = (0.045 + 0.075 * (1 - skill)) * care; // care < 1: Test batters watching the ball
  let mean = -0.005;
  if (del.variation === 'slower') { mean -= 0.035 * (1.1 - skill); sigma *= 1.2; }
  if (del.variation === 'yorker') sigma *= 1.25;
  if (del.variation === 'bouncer') sigma *= 1.15;
  if (del.variation === 'quick' || del.variation === 'slider') sigma *= 1.12;
  sigma *= 0.92 + del.movement * 0.25;
  sigma *= 1.12 - del.quality * 0.15;
  if (vsUser) sigma *= ({ easy: 1.5, pro: 1.2, legend: 1.0 })[difficulty] ?? 1;
  return clamp(mean + randn() * sigma, -0.22, 0.072);
}
