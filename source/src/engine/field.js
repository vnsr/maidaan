import { S_STUMPS_Z, boundaryDist, inCircle } from './constants.js';
import { clamp, DEG } from '../core/util.js';

// position catalogue: [theta (deg, + off side), distance from striker's stumps | 'deep']
const POS = {
  slip1: [171, 12.7], slip2: [163, 13.4], gully: [125, 18], point: [92, 22], cover: [58, 25],
  extraCover: [38, 27], midOff: [13, 25], midOn: [-13, 25], midwicket: [-52, 25], squareLeg: [-92, 22],
  shortFine: [-150, 17], shortThird: [140, 22], thirdMan: [138, 'deep'], deepPoint: [92, 'deep'],
  deepCover: [58, 'deep'], longOff: [12, 'deep'], longOn: [-12, 'deep'], deepMid: [-52, 'deep'],
  deepSquare: [-95, 'deep'], fineLeg: [-150, 'deep'], spinSlip: [158, 3.2], shortLeg: [-80, 5.5],
  sillyPoint: [80, 5.5],
};
export const FIELD_SETS = {
  pace: {
    attack: ['slip1', 'slip2', 'gully', 'point', 'cover', 'midOff', 'midOn', 'squareLeg', 'fineLeg'],
    balanced: ['slip1', 'point', 'cover', 'midOff', 'midwicket', 'longOn', 'deepSquare', 'fineLeg', 'thirdMan'],
    defend: ['point', 'deepCover', 'longOff', 'longOn', 'deepMid', 'deepSquare', 'shortFine', 'shortThird', 'midOff'],
  },
  spin: {
    attack: ['spinSlip', 'shortLeg', 'point', 'cover', 'midOff', 'midOn', 'midwicket', 'deepSquare', 'longOn'],
    balanced: ['point', 'cover', 'midOff', 'midOn', 'longOff', 'longOn', 'deepMid', 'deepSquare', 'shortFine'],
    defend: ['deepPoint', 'deepCover', 'longOff', 'longOn', 'deepMid', 'cover', 'midwicket', 'shortFine', 'point'],
  },
};
export const POS_LABEL = {
  slip1: 'First slip', slip2: 'Second slip', gully: 'Gully', point: 'Point', cover: 'Cover', extraCover: 'Extra cover',
  midOff: 'Mid-off', midOn: 'Mid-on', midwicket: 'Midwicket', squareLeg: 'Square leg', shortFine: 'Short fine leg',
  shortThird: 'Short third man', thirdMan: 'Third man', deepPoint: 'Deep point', deepCover: 'Deep cover',
  longOff: 'Long-off', longOn: 'Long-on', deepMid: 'Deep midwicket', deepSquare: 'Deep square leg', fineLeg: 'Fine leg',
  spinSlip: 'Slip', shortLeg: 'Short leg', sillyPoint: 'Silly point',
};

export function posWorld(key, offSign) {
  const [th, d] = POS[key];
  const r = th * DEG;
  const dx = offSign * Math.sin(r), dz = Math.cos(r);
  let dist = d;
  if (d === 'deep') dist = boundaryDist(0, S_STUMPS_Z, dx, dz) - (Math.abs(th) < 30 ? 6 : 5);
  return { x: dx * dist, z: S_STUMPS_Z + dz * dist, key, deep: d === 'deep' };
}

export function keeperPos(pace) {
  return { x: 0, z: S_STUMPS_Z - (pace ? 13 : 1.25) };
}

// polar helpers for custom fields: th (deg, + = off side) and distance from the striker's stumps
export function toPolar(x, z, offSign) { const dz = z - S_STUMPS_Z; return { th: Math.atan2(x * offSign, dz) / DEG, d: Math.hypot(x, dz) }; }
export function fromPolar(th, d, offSign) {
  const r = th * DEG, dx = offSign * Math.sin(r), dz = Math.cos(r);
  const dist = clamp(d, 4, boundaryDist(0, S_STUMPS_Z, dx, dz) - 2.5);
  return { x: dx * dist, z: S_STUMPS_Z + dz * dist };
}
export function nearestPos(th, d) {
  let best = 'cover', bs = Infinity;
  for (const [k, [pth, pd]] of Object.entries(POS)) {
    const dd = pd === 'deep' ? 58 : pd;
    let da = Math.abs(((th - pth + 540) % 360) - 180);
    const sc = da * 0.9 + Math.abs(d - dd) * 1.2;
    if (sc < bs) { bs = sc; best = k; }
  }
  return best;
}
export const maxOutside = (powerplay, test) => (test ? 9 : powerplay ? 2 : 5); // Tests: no circle restriction

export function makeField(preset, pace, offSign, powerplay, custom, test) {
  if (preset === 'custom' && custom && custom.length === 9) {
    return custom.map((p) => { const w = fromPolar(p.th, p.d, offSign); return { ...w, key: nearestPos(p.th, p.d), deep: !inCircle(w.x, w.z) }; })
      .map((p, i, arr) => p).filter(Boolean).reduce((acc, p) => {
        const out = acc.filter((q) => !inCircle(q.x, q.z)).length;
        if (!inCircle(p.x, p.z) && out >= maxOutside(powerplay, test)) {
          const L = Math.hypot(p.x, p.z - S_STUMPS_Z), k = 24 / L;
          acc.push({ ...p, x: p.x * k, z: S_STUMPS_Z + (p.z - S_STUMPS_Z) * k, deep: false });
        } else acc.push(p);
        return acc;
      }, []);
  }
  let set = FIELD_SETS[pace ? 'pace' : 'spin'][preset] || FIELD_SETS.pace.balanced;
  let pts = set.map((k) => posWorld(k, offSign));
  // fielding restrictions: max 2 outside the circle in powerplay, 5 otherwise
  const maxOut = powerplay ? 2 : 5;
  let outside = pts.filter((p) => !inCircle(p.x, p.z));
  while (outside.length > maxOut) {
    const p = outside.pop();
    const L = Math.hypot(p.x, p.z - S_STUMPS_Z);
    const k = 24 / L;
    p.x *= k; p.z = S_STUMPS_Z + (p.z - S_STUMPS_Z) * k; p.deep = false;
  }
  return pts;
}

export function aiFieldPreset(phase, wkts, rrDiff, pace) {
  if (wkts >= 7) return 'attack';
  if (phase === 'pp') return rrDiff > 2 ? 'balanced' : 'attack';
  if (phase === 'death') return 'defend';
  return rrDiff > 1.5 ? 'defend' : 'balanced';
}

// ---------- moving entities ----------
export class Actor {
  constructor(player, role) {
    this.player = player; this.role = role;
    this.x = 0; this.z = 0; this.y = 0; this.face = 0;
    this.vx = 0; this.vz = 0; this.spd = 0;
    this.tx = null; this.tz = null; this.arrive = true;
    const f = player ? (player.field ?? 75) : 75;
    this.max = 6.3 + clamp((f - 60) / 40, 0, 1) * 1.7;
    this.acc = 9.5;
    this.anim = 'idle'; this.animT = 0; this.animP = 0; this.animLock = 0;
    this.faceTarget = null; this.hidden = false;
    this.home = { x: 0, z: 0 };
  }
  place(x, z, face) { this.x = x; this.z = z; this.vx = this.vz = this.spd = 0; this.tx = null; if (face !== undefined) this.face = face; }
  moveTo(x, z, maxSpd) { this.tx = x; this.tz = z; this.limit = maxSpd ?? this.max; }
  stop() { this.tx = null; }
  setAnim(name, p = 0, lock = 0) {
    if (this.anim !== name || lock) { this.anim = name; this.animT = 0; }
    this.animP = p; if (lock) this.animLock = lock;
  }
  lookAt(x, z) { this.faceTarget = { x, z }; }
  update(dt) {
    this.animT += dt;
    if (this.animLock > 0) this.animLock -= dt;
    let moving = false;
    if (this.tx !== null) {
      const dx = this.tx - this.x, dz = this.tz - this.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) { this.spd = 0; this.tx = null; }
      else {
        const lim = this.limit ?? this.max;
        const want = Math.min(lim, Math.sqrt(2 * (this.brake || 7) * d) + 0.2);
        if (this.spd < want) this.spd = Math.min(want, this.spd + this.acc * dt);
        else this.spd = Math.max(want, this.spd - 12 * dt);
        const step = Math.min(d, this.spd * dt);
        this.vx = (dx / d) * this.spd; this.vz = (dz / d) * this.spd;
        this.x += (dx / d) * step; this.z += (dz / d) * step;
        moving = true;
        if (this.spd > 0.6 && !this.keepFace) this.face = turnToward(this.face, Math.atan2(dx, dz), 9 * dt);
      }
    } else { this.spd = Math.max(0, this.spd - 14 * dt); this.vx = this.vz = 0; }
    if ((!moving || this.spd < 0.6) && !this.keepFace) {
      if (this.faceTarget) {
        const a = Math.atan2(this.faceTarget.x - this.x, this.faceTarget.z - this.z);
        this.face = turnToward(this.face, a, 6 * dt);
      }
    }
    if (this.animLock <= 0 && this.autoAnim) {
      if (this.spd > 0.4) this.setAnim(this.spd > 3.2 ? 'run' : 'jog', this.spd);
      else if (this.anim === 'run' || this.anim === 'jog') this.setAnim(this.idleAnim || 'idle');
      if (this.anim === 'run' || this.anim === 'jog') this.animP = this.spd;
    }
  }
}
function turnToward(a, b, step) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  if (Math.abs(d) <= step) return b;
  return a + Math.sign(d) * step;
}

// time for an actor to cover distance d starting from current speed
export function travelTime(a, d) {
  if (d <= 0) return 0;
  const v = a.max, acc = a.acc;
  const t0 = Math.max(0, (v - a.spd) / acc);
  const d0 = a.spd * t0 + 0.5 * acc * t0 * t0;
  if (d <= d0) return (-a.spd + Math.sqrt(a.spd * a.spd + 2 * acc * d)) / acc;
  return t0 + (d - d0) / v;
}
