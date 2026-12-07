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

export function shotName(theta, kind, front, spin) {
  const a = Math.abs(theta);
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
export function resolveShot({ shot, e, ballAt, del, bat, front, win = 1 }) {
  const offSign = del.offSign;
  const cls = timingClass(e, win * (shot.kind === 'defend' ? 1.6 : shot.kind === 'push' ? 1.25 : 1));
  const offDist = ballAt.x * offSign;
  const h = ballAt.y;
  const skill = clamp(bat.bat / 100, 0.1, 0.99);
  const inSpeed = Math.hypot(ballAt.vx, ballAt.vy, ballAt.vz);
  const spin = !del.pace;
  const kind = shot.kind;
  const theta = shot.theta ?? (kind === 'defend' ? 0 : 0);
  const suit = suitability(theta, kind, offDist, h, front, spin);
  const mov = del.movement || 0;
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

export function aiChooseShot({ ballAt, del, front, bat, aggression, fielders, hitsStumps, freeHit }) {
  const offSign = del.offSign;
  const skill = clamp(bat.bat / 100, 0.1, 0.99);
  const noise = 0.03 + 0.07 * (1 - skill);
  const offDist = ballAt.x * offSign + randn() * noise;
  const h = ballAt.y + randn() * noise;
  const A = clamp(aggression + (freeHit ? 0.35 : 0), 0, 1);
  const spin = !del.pace;
  if (!hitsStumps && offDist > 0.55 && chance(0.4 * (1 - A))) return null;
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
  let r = Math.random() * (w.defend + w.push + w.ground + w.loft);
  let kind = 'loft';
  for (const k of ['defend', 'push', 'ground']) { if ((r -= w[k]) <= 0) { kind = k; break; } }
  if (kind !== 'defend') theta = gapAdjust(theta, fielders, offSign, kind === 'loft');
  return { kind, theta };
}

// AI timing error distribution
export function aiTimingError({ bat, del, vsUser, difficulty }) {
  const skill = clamp(bat.bat / 100, 0.1, 0.99);
  let sigma = 0.045 + 0.075 * (1 - skill);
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
