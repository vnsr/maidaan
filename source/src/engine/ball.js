import { G, BALL_R, boundaryF } from './constants.js';

// Ball physics: gravity, optional quadratic drag, swing (pre-pitch lateral accel),
// pitch bounce with seam/turn, outfield bounces and rolling friction.
export class Ball {
  constructor() {
    this.p = { x: 0, y: 2, z: 9 };
    this.v = { x: 0, y: 0, z: 0 };
    this.reset();
  }
  reset() {
    this.mode = 'held';
    this.p.x = 0; this.p.y = 2; this.p.z = 9;
    this.v.x = 0; this.v.y = 0; this.v.z = 0;
    this.swing = 0; this.drag = 0;
    this.pitched = false; this.pitchPt = null; this.bounceCfg = null;
    this.rolling = false; this.stopped = false;
    this.bounces = 0; // bounces since last contact (bat / fielder)
    this.holder = null;
  }
  copyFrom(b) {
    this.mode = b.mode;
    this.p.x = b.p.x; this.p.y = b.p.y; this.p.z = b.p.z;
    this.v.x = b.v.x; this.v.y = b.v.y; this.v.z = b.v.z;
    this.swing = b.swing; this.drag = b.drag;
    this.pitched = b.pitched; this.pitchPt = b.pitchPt; this.bounceCfg = b.bounceCfg;
    this.rolling = b.rolling; this.stopped = b.stopped; this.bounces = b.bounces;
    return this;
  }
  speed() { return Math.hypot(this.v.x, this.v.y, this.v.z); }
  hspeed() { return Math.hypot(this.v.x, this.v.z); }
  setVel(x, y, z) { this.v.x = x; this.v.y = y; this.v.z = z; this.rolling = false; this.stopped = false; }

  // returns 1 if the ball bounced this step
  step(dt) {
    if (this.mode === 'held' || this.mode === 'dead' || this.stopped) return 0;
    const p = this.p, v = this.v;
    let ax = 0, ay = -G, az = 0;
    if (this.mode === 'bowled' && !this.pitched) ax += this.swing;
    if (this.drag > 0) {
      const s = Math.hypot(v.x, v.y, v.z);
      ax -= this.drag * s * v.x; ay -= this.drag * s * v.y; az -= this.drag * s * v.z;
    }
    if (this.rolling) {
      p.y = BALL_R; v.y = 0;
      const hs = Math.hypot(v.x, v.z);
      const dec = (3.4 + 0.06 * hs) * dt;
      if (hs <= dec) { v.x = 0; v.z = 0; this.stopped = true; return 0; }
      const k = (hs - dec) / hs; v.x *= k; v.z *= k;
      p.x += v.x * dt; p.z += v.z * dt;
      return 0;
    }
    v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    if (p.y <= BALL_R && v.y < 0) {
      p.y = BALL_R;
      this.bounce();
      return 1;
    }
    return 0;
  }

  bounce() {
    const v = this.v;
    this.bounces++;
    if (this.mode === 'bowled' && !this.pitched) {
      this.pitched = true;
      this.pitchPt = { x: this.p.x, z: this.p.z };
      const c = this.bounceCfg || { e: 0.55, fric: 0.88, turn: 0, seamVx: 0 };
      v.y = -v.y * c.e;
      v.x *= c.fric; v.z *= c.fric;
      if (c.turn) {
        const cs = Math.cos(c.turn), sn = Math.sin(c.turn);
        const x = v.x * cs - v.z * sn, z = v.x * sn + v.z * cs;
        v.x = x; v.z = z;
      }
      v.x += c.seamVx || 0;
      return;
    }
    const onPitch = Math.abs(this.p.x) < 1.6 && Math.abs(this.p.z) < 11.5;
    const imp = Math.min(1, -v.y / 9);
    const e = onPitch ? 0.48 : 0.36;
    const f = 1 - (onPitch ? 0.18 : 0.3) * imp;
    if (-v.y < 1.1) { v.y = 0; this.rolling = true; this.p.y = BALL_R; }
    else v.y = -v.y * e;
    v.x *= f; v.z *= f;
  }
}

const tmp = new Ball();
// Predict a path from the current state. Stops at boundary crossing or rest.
export function predictPath(ball, maxT = 8, dt = 1 / 60) {
  tmp.copyFrom(ball);
  const pts = [];
  let t = 0, boundary = null;
  pts.push({ t: 0, x: tmp.p.x, y: tmp.p.y, z: tmp.p.z, b: tmp.bounces });
  const sub = 4, h = dt / sub;
  while (t < maxT) {
    for (let i = 0; i < sub; i++) tmp.step(h);
    t += dt;
    pts.push({ t, x: tmp.p.x, y: tmp.p.y, z: tmp.p.z, b: tmp.bounces });
    if (boundaryF(tmp.p.x, tmp.p.z) >= 1) {
      boundary = { t, x: tmp.p.x, y: tmp.p.y, z: tmp.p.z, bounced: tmp.bounces > 0 };
      break;
    }
    if (tmp.stopped) break;
  }
  return { pts, boundary, end: pts[pts.length - 1] };
}

// Step a copy until z drops below zTarget (delivery heading to -z). Returns {t, x, y, z, pitched, v}
export function timeToZ(ball, zTarget, maxT = 3, dt = 1 / 480) {
  tmp.copyFrom(ball);
  let t = 0;
  while (t < maxT) {
    const pz = tmp.p.z;
    tmp.step(dt); t += dt;
    if (pz > zTarget && tmp.p.z <= zTarget) {
      const f = (pz - zTarget) / (pz - tmp.p.z || 1);
      return { t: t - dt + f * dt, x: tmp.p.x, y: tmp.p.y, z: zTarget, pitched: tmp.pitched, vx: tmp.v.x, vy: tmp.v.y, vz: tmp.v.z, pitchPt: tmp.pitchPt };
    }
  }
  return null;
}
