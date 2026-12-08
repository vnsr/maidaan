// One delivery, start to dead ball: run-up, release, flight, shot, fielding, running, decisions.
// Pure logic (no rendering). The renderer reads actors/ball state each frame.
import { Ball, predictPath, timeToZ } from './ball.js';
import {
  S_STUMPS_Z, N_STUMPS_Z, S_CREASE_Z, N_CREASE_Z, STUMP_H, STUMPS_HALF_W, BALL_R, G, DRAG_K,
  THROW_SPEED, BOWL_TYPES, boundaryF,
} from './constants.js';
import { makeDelivery, aiDelivery, releasePoint, lengthName } from './delivery.js';
import { resolveShot, aiChooseShot, aiTimingError, contactZ, LEAD, DIFF, thetaDir, regionName } from './shot.js';
import { Actor, makeField, keeperPos, travelTime } from './field.js';
import { clamp, lerp, rand, randn, chance } from '../core/util.js';

const RUN_Z = 11.0;

export class Play {
  constructor() {
    this.ball = new Ball();
    this.fielders = [];
    this.runners = [];
    this.umps = [new Actor(null, 'U'), new Actor(null, 'U')];
    for (const u of this.umps) u.autoAnim = true;
    this.events = [];
    this.phase = 'idle';
    this.t = 0;
    this.trace = [];
  }
  emit(type, data = {}) { this.events.push({ type, t: this.t, ...data }); }
  get striker() { return this.runners[0]; }
  get nonStriker() { return this.runners[1]; }
  get win() { return (DIFF[this.ctx.difficulty] || DIFF.pro).win * (this.ctx.userBats ? 1 : 1); }

  // ---------------------------------------------------------------- setup
  setup(ctx) {
    this.ctx = ctx;
    this.t = 0; this.phase = 'ready'; this.events.length = 0; this.trace.length = 0;
    const b = this.ball; b.reset();
    const st = ctx.striker, ns = ctx.nonStriker, bw = ctx.bowler, wk = ctx.keeper;
    this.hand = st.bats; this.offSign = this.hand === 'R' ? -1 : 1;
    const bt = BOWL_TYPES[bw.bowlType] || BOWL_TYPES.RM;
    this.bt = bt; this.pace = bt.pace;
    Object.assign(this, {
      shot: null, contactDone: false, batContact: false, res: null, del: null, airborne: false,
      wide: false, noBall: false, lbw: null, runs: 0, running: false, queued: false, turned: false,
      chaser: null, icpt: null, planT: 0, needPlan: false, throwInfo: null, deadTimer: 0, liveT: 0,
      wicket: null, boundary: 0, meter: null, plan: null, contactKind: 'none', outcome: null,
      runDecisionAt: Infinity, path: null, boundaryBound: false, wagon: null, dropped: false,
      aiShot: null, aiInputT: Infinity, leaveAnimDone: false, stumpsDown: { S: false, N: false },
      padChecked: false, wideChecked: false, zcState: null, graceUntil: 0, padPending: null, stumpsPending: false, appeal: false, firstField: null, abortedRun: false, walkedIn: false, lbwPendingT: 0,
      charging: false, chargeEarly: false, chargeMoved: false, bowlerRead: false, regainAfter: 0, regainDone: false, throwPref: null,
    });
    const rel = releasePoint(bw.bowlType);
    this.rel = rel;
    this.bodyX = rel.x * 2;
    // fielders
    const pts = makeField(ctx.fieldPreset || 'balanced', bt.pace, this.offSign, ctx.powerplay, ctx.customField, ctx.test);
    const others = ctx.fieldingXI.filter((p) => p !== bw && p !== wk);
    this.fielders = [];
    const sx = -this.offSign * 0.35, sz = -9.35;
    others.slice(0, 9).forEach((p, i) => {
      const a = new Actor(p, 'F');
      a.skill = p.field / 100; a.home = pts[i]; a.posKey = pts[i].key;
      a.place(pts[i].x, pts[i].z); a.lookAt(sx, sz); a.face = Math.atan2(sx - a.x, sz - a.z);
      a.autoAnim = true; a.idleAnim = 'ready'; a.setAnim('idle'); a.state = 'idle'; a.cooldown = 0;
      this.fielders.push(a);
    });
    const kp = keeperPos(bt.pace);
    const K = new Actor(wk, 'WK'); K.skill = wk.field / 100; K.place(kp.x, kp.z, 0); K.home = kp;
    K.autoAnim = true; K.idleAnim = 'keeperStand'; K.setAnim('keeperStand'); K.state = 'idle'; K.cooldown = 0; K.max *= 0.92;
    this.keeper = K; this.fielders.push(K);
    const B = new Actor(bw, 'BWL'); B.skill = bw.field / 100; B.cooldown = 0; B.state = 'bowling';
    this.markZ = bt.pace ? 22.5 : 14.2;
    B.place(this.bodyX * 1.7, this.markZ, Math.PI); B.setAnim('idle'); B.autoAnim = false;
    this.bowlerA = B; this.fielders.push(B);
    // batters
    const S = new Actor(st, 'BAT'); S.place(sx, sz, this.offSign * Math.PI / 2); S.setAnim('stance'); S.regain = null; S.keepFace = false;
    S.end = 'S'; S.max = 6.3 + clamp((st.run - 70) / 25, 0, 1) * 1.5; S.hand = st.bats;
    const nsX = this.bodyX < 0 ? 1.15 : -1.15;
    const N = new Actor(ns, 'NS'); N.place(nsX, 9.75, Math.PI); N.setAnim('idle'); N.end = 'N';
    N.max = 6.3 + clamp((ns.run - 70) / 25, 0, 1) * 1.5; N.hand = ns.bats;
    S.lane = -nsX; N.lane = nsX; S.brake = 14; N.brake = 14;
    this.runners = [S, N];
    // umpires
    const [u0, u1] = this.umps;
    u0.place(this.bodyX < 0 ? 0.25 : -0.25, 11.6, Math.PI); u0.setAnim('idle'); u0.stop();
    const legX = -this.offSign * 24;
    u1.place(legX, S_STUMPS_Z + 1.2, Math.atan2(-legX, 0)); u1.setAnim('idle'); u1.stop();
    if (ctx.userBowls) this.phase = 'ready';
    else this.readyAt = ctx.readyDelay ?? 1.1;
    this.emit('setup');
  }

  // ---------------------------------------------------------------- user/AI bowling
  startBowl(choice) {
    if (this.phase !== 'ready') return false;
    this.plan = { variation: choice.variation, target: { ...choice.target }, quality: null, noBall: false };
    this.beginRunup();
    return true;
  }
  beginRunup() {
    this.phase = 'runup'; this.runT = 0;
    this.runDur = this.pace ? 1.95 : 1.2;
    const B = this.bowlerA;
    this.runStart = { x: B.x, z: B.z };
    if (this.ctx.userBowls) this.meter = { start: this.runDur - 1.0, dur: 1.0, value: null, q: null };
    this.emit('runup', { pace: this.pace });
  }
  meterPos() {
    if (!this.meter || this.phase !== 'runup') return null;
    return (this.runT - this.meter.start) / this.meter.dur;
  }
  meterPress() {
    const m = this.meterPos();
    if (m === null || m < 0 || this.meter.value !== null) return null;
    this.meter.value = m;
    const d = Math.abs(m - 0.72);
    let q;
    if (d <= 0.035) q = 1;
    else if (d <= 0.1) q = 0.9 - (d - 0.035) * 1.6;
    else q = clamp(0.78 - (d - 0.1) * 2.0, 0.12, 0.78);
    this.meter.q = q;
    if (m >= 0.95) this.plan.noBall = true;
    this.emit('meter', { m, q, noBall: m >= 0.95 });
    return { m, q };
  }

  // ---------------------------------------------------------------- main update
  update(dt) {
    if (this.phase === 'idle') return;
    this.t += dt;
    switch (this.phase) {
      case 'ready':
        if (!this.ctx.userBowls && this.t >= this.readyAt) {
          const ctx = this.ctx;
          this.plan = aiDelivery(ctx.bowler, {
            hand: this.hand, phase: ctx.phase, freeHit: ctx.freeHit, last: ctx.lastVariation,
            vsUser: ctx.userBats, difficulty: ctx.difficulty,
          });
          this.beginRunup();
        }
        break;
      case 'runup': this.updRunup(dt); break;
      case 'delivery': this.updDelivery(dt); break;
      case 'live': this.updLive(dt); break;
      case 'deadwait': this.deadT += dt; break;
    }
    for (const f of this.fielders) {
      if (f.state !== 'bowling') f.update(dt);
      if (f.faceBall && this.ball.mode !== 'held') f.lookAt(this.ball.p.x, this.ball.p.z);
    }
    for (const r of this.runners) r.update(dt);
    for (const u of this.umps) u.update(dt);
    if (this.ball.mode === 'held' && this.ball.holder) {
      const h = this.ball.holder;
      this.ball.p.x = h.x + Math.sin(h.face) * 0.35; this.ball.p.z = h.z + Math.cos(h.face) * 0.35; this.ball.p.y = 1.05;
    }
  }

  updRunup(dt) {
    this.runT += dt;
    const B = this.bowlerA;
    const u = clamp(this.runT / this.runDur, 0, 1);
    const pu = u ** 1.2;
    const endZ = 9.45;
    B.x = lerp(this.runStart.x, this.bodyX, pu);
    B.z = lerp(this.runStart.z, endZ, pu);
    B.face = Math.PI;
    const spd = ((this.runStart.z - endZ) / this.runDur) * 1.2 * Math.max(0.2, u ** 0.2);
    if (this.runT < this.runDur - 0.42) B.setAnim('run', spd);
    else if (B.anim !== 'bowl') B.setAnim('bowl', this.pace ? 1 : 0, 1.4);
    if (!this.walkedIn && this.runT >= this.runDur - 0.75) {
      this.walkedIn = true;
      for (const f of this.fielders) {
        if (f.role !== 'F') continue;
        const dx = -this.offSign * 0.35 - f.x, dz = -9.35 - f.z, d = Math.hypot(dx, dz);
        const w = Math.min(1.6, d * 0.08);
        f.moveTo(f.x + (dx / d) * w, f.z + (dz / d) * w, 1.7);
      }
    }
    if (this.charging && !this.chargeMoved && this.runT >= this.runDur - 0.3) this.moveCharge();
    if (this.runT >= this.runDur) this.release();
  }

  release() {
    const ctx = this.ctx;
    const plan = this.plan;
    let q = plan.quality;
    if (ctx.userBowls) {
      if (this.meter.value === null) { q = 0.25; this.emit('meter', { m: null, q, late: true }); }
      else q = this.meter.q;
    }
    // a bowler who sees the batter coming drags it shorter or fires it wide
    if (this.chargeEarly && !ctx.userBowls && chance(0.18 + 0.26 * clamp(ctx.bowler.bowl / 100, 0, 1))) {
      const tgt = { ...plan.target };
      if (!this.pace && chance(0.5)) { tgt.x += this.offSign * rand(0.32, 0.55); tgt.z += rand(0.4, 1.2); }
      else tgt.z += this.pace ? rand(2.5, 4) : rand(1.6, 2.6);
      plan.target = tgt; this.bowlerRead = true;
      this.emit('bowlerRead');
    }
    const d = makeDelivery({
      bowler: ctx.bowler, variation: plan.variation, target: plan.target, quality: q,
      hand: this.hand, pitch: ctx.pitch, noBall: plan.noBall,
    });
    this.del = d; this.noBall = d.noBall;
    const b = this.ball;
    b.reset(); b.mode = 'bowled';
    b.p.x = d.rel.x; b.p.y = d.rel.y; b.p.z = d.rel.z;
    b.v.x = d.vel.x; b.v.y = d.vel.y; b.v.z = d.vel.z;
    b.swing = d.swing; b.bounceCfg = d.bounceCfg;
    this.relT = this.t;
    const fullToss = d.target.z < -9.55;
    // attacking AI batters sometimes dance down to spin
    if (!ctx.userBats && !this.charging) {
      const A = ctx.aggression ?? 0.5;
      if (chance(this.pace ? 0.012 * A : 0.04 + 0.11 * A)) { this.charging = true; this.moveCharge(); }
    }
    if (this.charging) { this.moveCharge(); this.setContact(-6.45, true); }
    else { const cz = contactZ(d.target.z, fullToss); this.setContact(cz.z, cz.front); }
    const atS = timeToZ(b, S_STUMPS_Z);
    this.hitsStumps = !!(atS && Math.abs(atS.x) < STUMPS_HALF_W + BALL_R && atS.y < STUMP_H + BALL_R);
    const atBat = timeToZ(b, S_CREASE_Z);
    if (atBat && !atBat.pitched && atBat.y > 1.1) this.noBall = true; // beamer
    if (this.noBall) this.emit('noball');
    if (!ctx.userBats) {
      const fpos = this.fielders.filter((f) => f.role === 'F').map((f) => ({ x: f.x, z: f.z }));
      const choice = aiChooseShot({
        ballAt: this.ballAtC, del: d, front: this.front, bat: ctx.striker, aggression: ctx.aggression ?? 0.5,
        fielders: fpos, hitsStumps: this.hitsStumps, freeHit: ctx.freeHit, test: !!ctx.test,
      });
      if (choice) {
        this.aiShot = choice;
        this.aiInputT = this.tIdeal + aiTimingError({ bat: ctx.striker, del: d, vsUser: ctx.userBowls, difficulty: ctx.difficulty, care: ctx.care || 1 });
      }
    }
    // keeper anticipates line
    const K = this.keeper;
    K.setAnim('keeper', 0, 0); K.idleAnim = 'keeper';
    const atK = timeToZ(b, K.z + 0.4);
    if (atK) K.moveTo(clamp(atK.x, K.x - 1.6, K.x + 1.6), K.z, 4);
    // non-striker backs up
    const N = this.nonStriker; N.moveTo(N.x, 8.55, 2.2); N.setAnim('walk'); N.home2 = false;
    this.phase = 'delivery';
    this.trace.push({ x: b.p.x, y: b.p.y, z: b.p.z });
    this.emit('release', { kmh: d.kmh, variation: d.variation, target: d.target, noBall: this.noBall, tContact: this.tContact });
  }

  // returns true if accepted
  registerShot(shot, tInput) {
    if (this.phase !== 'delivery' || this.shot || this.contactDone) return false;
    if (this.ball.p.z < S_STUMPS_Z - 0.3) return false;
    this.shot = { ...shot, t: tInput ?? this.t };
    const S = this.striker;
    const expect = Math.max(this.shot.t, this.tContact);
    S.setAnim('shot', { theta: shot.theta ?? 0, kind: shot.kind, front: this.front, offSign: this.offSign, special: shot.special }, 1.2);
    S.animT = clamp(0.32 - (expect - this.shot.t), 0, 0.32);
    this.emit('swing', { shot: this.shot });
    if (this.ball.p.z <= this.zc) {
      // late: within the grace window rewind the ball to the contact plane
      if (this.zcState && this.t <= this.graceUntil + 1e-6) {
        const b = this.ball, z = this.zcState;
        b.p.x = z.p.x; b.p.y = z.p.y; b.p.z = z.p.z; b.v.x = z.v.x; b.v.y = z.v.y; b.v.z = z.v.z;
        this.padPending = null; this.stumpsPending = false; this.graceUntil = 0;
      }
      this.resolveContact();
    }
    return true;
  }

  // refine a provisional shot (e.g. a touch that turned into a swipe) before contact
  amendShot(shot) {
    if (!this.shot || this.contactDone || this.phase !== 'delivery') return false;
    this.shot.kind = shot.kind; this.shot.theta = shot.theta; this.shot.special = shot.special; this.shot.loft = shot.loft;
    const S = this.striker;
    const t = S.animT;
    S.setAnim('shot', { theta: shot.theta ?? 0, kind: shot.kind, front: this.front, offSign: this.offSign, special: shot.special }, 1.2);
    S.animT = t;
    return true;
  }

  // ---------------------------------------------------------------- charging down the pitch
  // Allowed until just after release. Changes where bat meets ball; a miss can mean a stumping.
  charge() {
    if (this.charging || this.contactDone || this.shot) return false;
    if (!['ready', 'runup', 'delivery'].includes(this.phase)) return false;
    if (this.phase === 'delivery' && this.t - this.relT > 0.14) return false;
    this.charging = true;
    this.chargeEarly = this.phase !== 'delivery';
    if (this.phase === 'delivery') { this.moveCharge(); this.setContact(-6.45, true); }
    this.emit('charge', { early: this.chargeEarly });
    return true;
  }
  moveCharge() {
    if (this.chargeMoved) return;
    this.chargeMoved = true;
    const S = this.striker;
    S.keepFace = true; S.brake = 9;
    S.moveTo(S.x, -7.55, 5.4);
    S.setAnim('charge', 0, 0.5);
  }
  // where (z) the bat meets the ball, and the ideal input time
  setContact(zc, front) {
    const b = this.ball;
    this.zc = zc; this.front = front;
    const atC = timeToZ(b, zc);
    this.ballAtC = atC || { x: 0, y: 0.5, z: zc, vx: 0, vy: 0, vz: -30 };
    this.tContact = this.t + (atC ? atC.t : 0.5);
    this.tIdeal = this.tContact - LEAD;
  }
  // scramble back after charging: it takes a moment to stop and turn round
  regain(S) {
    if (!S || S.regain || this.running || this.regainDone || S.target) return;
    S.regain = 'S'; S.keepFace = false; S.autoAnim = true; S.idleAnim = 'idle'; S.brake = 14;
    S.stop(); S.regainAt = this.t + (this.batContact ? 0.12 : 0.24);
  }
  updRegain() {
    const S = this.striker;
    if (S && S.regain && S.regainAt && this.t >= S.regainAt) { S.regainAt = 0; S.spd = 0; S.moveTo(S.x, -9.1, S.max); }
  }

  updDelivery(dt) {
    const b = this.ball;
    if (this.aiShot && !this.shot && this.t >= this.aiInputT) this.registerShot(this.aiShot, this.aiInputT);
    if (!this.shot && !this.leaveAnimDone && this.t >= this.tContact - 0.22) {
      this.leaveAnimDone = true;
      this.striker.setAnim('leave', 0, 0.9);
    }
    // beaten after charging: scramble back
    if (this.charging && !this.batContact && b.p.z < this.zc - 0.3) this.regain(this.striker);
    this.updRegain();
    const sub = 6, h = dt / sub;
    for (let i = 0; i < sub && this.phase === 'delivery'; i++) {
      const pz = b.p.z;
      const bo = b.step(h);
      if (bo && b.bounces === 1) this.emit('pitch', { x: b.p.x, z: b.p.z });
      const z = b.p.z;
      if (!this.contactDone && pz > this.zc && z <= this.zc) {
        if (this.shot) { this.resolveContact(); if (this.phase !== 'delivery') return; }
        else { this.zcState = { p: { ...b.p }, v: { ...b.v } }; this.graceUntil = this.t + 0.05; }
      }
      if (!this.batContact) {
        const defer = !this.shot && this.graceUntil > 0 && this.t < this.graceUntil;
        if (this.checkPad(pz, z, defer)) return;
        if (pz > S_STUMPS_Z && z <= S_STUMPS_Z) {
          if (Math.abs(b.p.x) < STUMPS_HALF_W + BALL_R && b.p.y < STUMP_H + BALL_R) {
            if (defer) this.stumpsPending = true; else { this.bowledOut(); return; }
          }
        }
        if (this.graceUntil > 0 && !this.shot && this.t >= this.graceUntil) {
          this.graceUntil = 0;
          if (this.padPending) { const pp = this.padPending; this.padPending = null; this.applyPad(pp.impact, pp.vel, pp.played); return; }
          if (this.stumpsPending) { this.bowledOut(); return; }
        }
        if (!this.wideChecked && pz > -9.3 && z <= -9.3) {
          this.wideChecked = true;
          const od = b.p.x * this.offSign;
          if ((od > 0.92 && !this.charging) || od < -0.62 || b.p.y > 1.95) { this.wide = true; this.emit('wide'); }
        }
        if (z < S_STUMPS_Z - 0.6) { this.toLive(false); return; }
      }
    }
    if (this.trace.length < 400) this.trace.push({ x: b.p.x, y: b.p.y, z: b.p.z });
  }

  resolveContact() {
    this.contactDone = true;
    const b = this.ball, ctx = this.ctx;
    const e = this.shot.t - this.tIdeal;
    const ballAt = { x: b.p.x, y: b.p.y, z: b.p.z, vx: b.v.x, vy: b.v.y, vz: b.v.z };
    const res = resolveShot({ shot: this.shot, e, ballAt, del: this.del, bat: ctx.striker, front: this.front, win: this.win, charged: this.charging });
    this.res = res;
    const kw = this.shot.kind === 'defend' ? 1.6 : this.shot.kind === 'push' ? 1.25 : 1;
    this.emit('timing', { cls: res.timing, e, w: this.win * kw, user: ctx.userBats, special: this.shot.special });
    if (res.type === 'miss') { this.emit('miss', { beaten: res.beaten }); return; }
    b.mode = 'hit'; b.drag = DRAG_K; b.setVel(res.vel.x, res.vel.y, res.vel.z);
    b.bounces = 0; b.pitched = true;
    this.batContact = true; this.airborne = res.vel.y > -0.5 || b.p.y > 0.3; this.contactT = this.t;
    if (this.charging) this.regainAfter = this.t + 0.25;
    this.contactKind = res.type === 'edge' ? 'edge' : 'bat';
    this.emit(res.type === 'edge' ? 'edge' : 'bat', { res, power: Math.hypot(res.vel.x, res.vel.y, res.vel.z) });
    this.toLive(true);
  }

  checkPad(pz, z, defer) {
    const b = this.ball;
    if (this.padChecked) return false;
    const played = this.shot && this.shot.kind !== 'leave';
    const fwd = played && this.front;
    const S = this.striker;
    const padX = S.x + this.offSign * (fwd ? 0.25 : 0.05);
    const padZ = S.z + (fwd ? 1.0 : 0.15);
    if (!(pz > padZ && z <= padZ)) return false;
    this.padChecked = true;
    const dx = Math.abs(b.p.x - padX);
    if (dx < 0.14 + BALL_R && b.p.y < 0.6) {
      const impact = { x: b.p.x, y: b.p.y, z: b.p.z };
      const vel = { x: b.v.x, y: b.v.y, z: b.v.z };
      if (defer) { this.padPending = { impact, vel, played }; return false; }
      return this.applyPad(impact, vel, played);
    }
    if (dx < 0.24 && b.p.y >= 0.62 && b.p.y < 1.75) {
      if (defer) return false;
      // body blow
      this.contactKind = 'body';
      b.mode = 'loose'; b.setVel(b.v.x * 0.2 + randn() * 0.8, rand(0.2, 1.2), -b.v.z * 0.08);
      this.emit('body');
      this.toLive(false);
      return true;
    }
    return false;
  }

  applyPad(impact, vel, played) {
    const b = this.ball;
    {
      b.p.x = impact.x; b.p.y = impact.y; b.p.z = impact.z;
      this.lbw = this.evalLBW(impact, vel, played);
      this.contactKind = 'pad';
      b.mode = 'loose'; b.setVel(b.v.x * 0.15 + randn() * 0.7, rand(0.6, 1.8), -b.v.z * 0.1);
      b.bounces = 0;
      this.emit('pad', { lbw: this.lbw });
      if (this.lbw.appeal) { this.appeal = true; this.emit('appeal', { kind: 'lbw' }); }
      this.toLive(false);
      if (this.lbw.appeal) this.lbwPendingT = this.t + 0.9;
      return true;
    }
  }

  evalLBW(impact, vel, played) {
    const o = this.offSign, legDir = -o, lim = STUMPS_HALF_W + BALL_R;
    const pp = this.ball.pitchPt;
    const pitchedLeg = pp ? pp.x * legDir > lim : false;
    const impLeg = impact.x * legDir > lim;
    const impOff = impact.x * o > lim;
    const inLine = !impLeg && !(impOff && played);
    const proj = new Ball();
    proj.mode = 'bowled'; proj.pitched = this.ball.pitched; proj.bounceCfg = this.ball.bounceCfg; proj.swing = this.ball.swing;
    proj.p = { ...impact }; proj.v = { ...vel };
    const path = [];
    let atS = null;
    for (let i = 0; i < 400; i++) {
      const pz = proj.p.z;
      proj.step(1 / 600);
      if (i % 3 === 0) path.push({ x: proj.p.x, y: proj.p.y, z: proj.p.z });
      if (pz > S_STUMPS_Z && proj.p.z <= S_STUMPS_Z) { atS = { x: proj.p.x, y: proj.p.y }; break; }
    }
    let wickets = 'missing';
    if (atS) {
      const ax = Math.abs(atS.x);
      if (ax <= lim && atS.y <= STUMP_H + BALL_R) wickets = ax <= STUMPS_HALF_W - 0.015 && atS.y <= STUMP_H - 0.025 ? 'hitting' : 'umpire';
    }
    const trueOut = !pitchedLeg && inLine && wickets !== 'missing';
    const clear = trueOut && wickets === 'hitting' && Math.abs(impact.x) < STUMPS_HALF_W;
    const near = atS && Math.abs(atS.x) < 0.22 && atS.y < 0.85;
    const far = impact.z - S_STUMPS_Z;
    const pOut = (clear ? 0.78 : trueOut ? 0.32 : near && !pitchedLeg ? 0.05 : 0.01) * (far > 3 ? 0.25 : far > 2.4 ? 0.55 : 1);
    const appeal = trueOut || near;
    const onFieldOut = appeal && chance(pOut);
    return {
      pitched: pitchedLeg ? 'Outside leg' : pp && pp.x * o > lim ? 'Outside off' : pp ? 'In line' : 'Full toss',
      impact: inLine ? 'In line' : impLeg ? 'Outside leg' : 'Outside off',
      wickets: wickets === 'hitting' ? 'Hitting' : wickets === 'umpire' ? "Umpire's call" : 'Missing',
      trueOut, clear, umpiresCall: wickets === 'umpire', onFieldOut, appeal, atS, impactPt: impact, pitchPt: pp,
      pitchedLeg, inLine, path, trace: this.trace.slice(),
    };
  }

  bowledOut() {
    const b = this.ball;
    this.stumpsDown.S = true;
    this.emit('stumps', { end: 'S', how: 'bowled' });
    b.setVel(b.v.x * 0.2, 0.6, -b.v.z * 0.08); b.mode = 'loose';
    if (!this.ctx.freeHit && !this.noBall) this.wicket = { kind: 'bowled', batter: this.ctx.striker };
    this.finish();
  }

  toLive(fromBat) {
    this.phase = 'live'; this.liveT = 0;
    if (this.ball.mode === 'bowled') { this.ball.mode = 'loose'; this.ball.drag = 0; }
    const B = this.bowlerA; B.state = 'idle'; B.autoAnim = true; B.idleAnim = 'idle';
    B.moveTo(this.bodyX * 1.6, 5.2, 3.5);
    this.plan_(true);
    this.runDecisionAt = this.t + (fromBat ? 0.32 : 0.45);
    for (const f of this.fielders) f.faceBall = true;
  }

  // ---------------------------------------------------------------- live ball
  updLive(dt) {
    this.liveT += dt;
    const b = this.ball;
    const S = this.striker;
    if (this.charging && (!this.batContact || (this.regainAfter && this.t >= this.regainAfter))) this.regain(S);
    this.updRegain();
    const N = this.nonStriker;
    if (!this.running && !N.target && !N.home2 && this.liveT > 0.3 && N.z < N_CREASE_Z + 0.25) { N.home2 = true; N.moveTo(N.x, N_CREASE_Z + 0.6, 4.5); }
    if (S.regain && S.z <= S_CREASE_Z - 0.2) { S.regain = null; this.regainDone = true; }
    if (this.lbwPendingT && this.t >= this.lbwPendingT) {
      this.lbwPendingT = 0;
      if (this.lbw.onFieldOut && !this.ctx.freeHit && !this.noBall) {
        this.wicket = { kind: 'lbw', batter: this.ctx.striker };
        this.emit('decision', { out: true });
        this.finish(); return;
      }
      this.emit('decision', { out: false });
    }
    if (b.mode === 'hit' || b.mode === 'loose' || b.mode === 'throw') {
      const sub = 3, h = dt / sub;
      for (let i = 0; i < sub; i++) {
        const pz = b.p.z;
        const bo = b.step(h);
        if (bo) {
          if (this.airborne) { this.airborne = false; this.emit('land', { x: b.p.x, z: b.p.z }); }
          else if (b.bounces < 4) this.emit('bounce');
        }
        if (this.checkStumps(pz)) return;
        if (boundaryF(b.p.x, b.p.z) >= 1) { this.crossBoundary(); return; }
      }
      if (b.mode === 'throw' && this.throwInfo && this.t > this.throwInfo.arriveT + 0.25) {
        b.mode = 'loose'; this.throwInfo = null; this.needPlan = true; b.drag = DRAG_K;
        this.emit('overthrow');
      }
    }
    this.updFielding(dt);
    if (this.phase !== 'live') return;
    this.updRunning(dt);
    if (this.phase !== 'live') return;
    this.checkDead(dt);
  }

  checkStumps(pz) {
    const b = this.ball;
    for (const end of ['S', 'N']) {
      const sz = end === 'S' ? S_STUMPS_Z : N_STUMPS_Z;
      const crossed = (pz - sz) * (b.p.z - sz) <= 0 && pz !== b.p.z;
      if (!crossed || this.stumpsDown[end]) continue;
      if (Math.abs(b.p.x) < STUMPS_HALF_W + BALL_R && b.p.y < STUMP_H + BALL_R) {
        if (b.mode === 'throw' || (b.mode === 'loose' && this.throwInfo)) {
          this.emit('directHit', { end });
          b.setVel(b.v.x * 0.3, 0.5, -b.v.z * 0.15); b.mode = 'loose';
          this.breakStumps(end, this.throwInfo?.from);
          if (this.phase === 'live') { this.needPlan = true; this.throwInfo = null; }
          return this.phase !== 'live';
        }
        if (end === 'S' && this.contactKind === 'edge' && this.res && this.res.edge === 'playedOn' && b.mode === 'hit') {
          this.stumpsDown.S = true;
          this.emit('stumps', { end: 'S', how: 'playedOn' });
          if (!this.ctx.freeHit && !this.noBall) this.wicket = { kind: 'bowled', batter: this.ctx.striker, playedOn: true };
          b.setVel(0, 0.3, -1); b.mode = 'loose';
          this.finish();
          return true;
        }
      }
    }
    return false;
  }

  crossBoundary() {
    const b = this.ball;
    const off = this.batContact;
    const six = this.airborne && off;
    this.boundary = six ? 6 : 4;
    this.wagon = { x: b.p.x, z: b.p.z };
    this.emit(six ? 'six' : 'four', { x: b.p.x, z: b.p.z, byes: !off });
    b.mode = 'dead';
    this.finish();
  }

  plan_(initial) {
    this.planT = this.t; this.needPlan = false;
    const b = this.ball;
    if (b.mode === 'held') return;
    const path = predictPath(b, 7, 1 / 30);
    this.path = path;
    let best = null, second = null;
    for (const f of this.fielders) {
      if (f.cooldown > 0.25 || f.state === 'gather' || f.state === 'windup') continue;
      if (f.role === 'BWL' && initial && this.t - this.relT < 0.35) { /* still in follow-through */ }
      const react = initial ? (f.role === 'WK' ? 0.08 : 0.2 + (1 - f.skill) * 0.16) : 0.04;
      const ic = this.intercept(f, path, react);
      if (!ic) continue;
      if (!best || ic.t < best.t) { second = best; best = { f, ...ic }; }
      else if (!second || ic.t < second.t) second = { f, ...ic };
    }
    this.boundaryBound = !!(path.boundary && (!best || best.t > this.t + path.boundary.t));
    for (const f of this.fielders) if (f.state === 'chase' || f.state === 'backup') f.state = 'idle';
    this.chaser = null; this.icpt = null;
    if (best && !this.boundaryBound) {
      this.chaser = best.f; this.icpt = best;
      best.f.state = 'chase'; best.f.diving = best.dive; best.f.moveTo(best.x, best.z);
    } else if (path.boundary) {
      // nobody can stop it: nearest fielder gives chase anyway
      const bp = path.boundary;
      let near = null, nd = 1e9;
      for (const f of this.fielders) { const d = Math.hypot(f.x - bp.x, f.z - bp.z); if (d < nd && f.role === 'F') { nd = d; near = f; } }
      if (near) { near.state = 'chase'; near.moveTo(bp.x * 0.97, bp.z * 0.97); this.chaser = near; }
    } else if (b.stopped || path.end) {
      // stationary/slow ball: nearest goes to it
      let near = null, nd = 1e9;
      const e = path.end;
      for (const f of this.fielders) { const d = Math.hypot(f.x - e.x, f.z - e.z); if (d < nd && f.cooldown <= 0) { nd = d; near = f; } }
      if (near) { near.state = 'chase'; near.moveTo(e.x, e.z); this.chaser = near; this.icpt = { t: this.t + travelTime(near, nd), x: e.x, z: e.z, f: near }; }
    }
    if (second && second.f !== this.chaser && second.f.role === 'F') {
      second.f.state = 'backup';
      const e = path.end;
      second.f.moveTo(lerp(second.f.x, e.x, 0.6), lerp(second.f.z, e.z, 0.6), second.f.max * 0.75);
    }
    const K = this.keeper, B = this.bowlerA;
    if (K !== this.chaser && K.state !== 'hold' && K.state !== 'breaking') { K.state = 'receive'; K.moveTo(0.25, S_STUMPS_Z - 0.55, K.max); K.idleAnim = 'keeperStand'; }
    if (B !== this.chaser && B.state !== 'hold' && B.state !== 'breaking') { B.state = 'receive'; B.moveTo(-0.25, N_STUMPS_Z + 0.55, B.max); }
  }

  intercept(f, path, react) {
    const maxH = f.role === 'WK' ? 2.3 : 2.45;
    let dive = null;
    for (const pt of path.pts) {
      if (pt.t < 0.06) continue;
      if (pt.y > maxH) continue;
      const d = Math.hypot(pt.x - f.x, pt.z - f.z);
      const tNeed = react + travelTime(f, Math.max(0, d - 0.95));
      if (tNeed <= pt.t) {
        if (dive && pt.t - dive.rel > 0.9) return dive;
        return { t: this.t + pt.t, rel: pt.t, x: pt.x, z: pt.z, y: pt.y, dive: false };
      }
      if (!dive && pt.y < 1.9 && d > 0.7 && d < 6) {
        const tD = react + travelTime(f, Math.max(0, d - 2.0)) + 0.12;
        if (tD <= pt.t) dive = { t: this.t + pt.t, rel: pt.t, x: pt.x, z: pt.z, y: pt.y, dive: true };
      }
    }
    return dive;
  }

  updFielding(dt) {
    const b = this.ball;
    if ((b.mode === 'hit' || b.mode === 'loose') && (this.needPlan || this.t - this.planT > 0.45)) this.plan_(false);
    for (const f of this.fielders) {
      f.cooldown = Math.max(0, (f.cooldown || 0) - dt);
      if (f.state === 'gather') { f.gatherT -= dt; if (f.gatherT <= 0) this.afterGather(f); }
      else if (f.state === 'windup') { f.windT -= dt; if (f.windT <= 0) this.releaseThrow(f); }
      else if (f.state === 'breaking') { f.breakT -= dt; if (f.breakT <= 0) { f.state = 'hold'; this.breakStumps(f.breakEnd, f); if (this.phase !== 'live') return; } }
      else if (f.state === 'hold' && b.holder === f && this.runnersRunning() && !f.reconsidered) {
        f.reconsidered = true; f.gatherT = 0.05; f.state = 'gather';
      }
    }
    if (b.mode === 'hit' || b.mode === 'loose' || b.mode === 'throw') this.captureChecks();
  }

  captureChecks() {
    const b = this.ball;
    for (const f of this.fielders) {
      if (f.cooldown > 0 || f.state === 'gather' || f.state === 'windup' || f.state === 'bowling') continue;
      const maxH = f.role === 'WK' ? 2.3 : 2.45;
      if (b.p.y > maxH) continue;
      const dh = Math.hypot(b.p.x - f.x, b.p.z - f.z);
      if (b.mode === 'throw') {
        const ti = this.throwInfo;
        if (!ti || f !== ti.receiver || dh > 1.3) continue;
        this.receiveThrow(f); return;
      }
      if (f.role === 'BWL' && this.t - this.relT < 0.5 && dh > 0.6) continue;
      const reach = f === this.chaser ? (f.diving ? 2.1 : 1.05) : f.role === 'WK' ? 1.15 : 0.8;
      if (dh > reach) continue;
      if (this.t - (this.contactT || 0) < 0.05 && f.role !== 'WK') continue;
      this.attemptCapture(f, dh > 1.1);
      return;
    }
  }

  attemptCapture(f, dive) {
    const b = this.ball, ctx = this.ctx;
    const hs = b.hspeed();
    const sk = f.skill;
    const isCatch = this.batContact && this.airborne && b.mode === 'hit';
    if (!this.firstField) this.firstField = { x: b.p.x, z: b.p.z };
    if (isCatch) {
      let p = f.role === 'WK' ? 0.82 + 0.16 * sk : 0.66 + 0.32 * sk;
      if (dive) p -= 0.26;
      if (hs > 26) p -= 0.1;
      if (hs > 34) p -= 0.1;
      if (hs < 13 && !dive) p += 0.1;
      p += ctx.catchBias || 0;
      p = clamp(p, 0.05, 0.97);
      f.setAnim(dive ? 'dive' : 'catch', b.p.y, 1.0);
      if (dive) f.diveDir = Math.atan2(b.p.x - f.x, b.p.z - f.z);
      if (chance(p)) {
        this.hold(f);
        f.state = 'hold';
        this.emit('catch', { fielder: f.player, dive, keeper: f.role === 'WK' });
        if (!ctx.freeHit && !this.noBall) {
          this.wicket = { kind: 'caught', batter: ctx.striker, fielder: f.player, keeper: f.role === 'WK', cb: f.role === 'BWL' };
          this.finish();
        } else { this.airborne = false; }
        return;
      }
      this.emit('drop', { fielder: f.player, dive });
      this.airborne = false; this.dropped = true;
      b.mode = 'loose'; b.setVel(b.v.x * rand(-0.3, 0.2) + randn(), rand(1, 3), b.v.z * rand(-0.3, 0.2) + randn());
      b.bounces = 1;
      f.cooldown = 1.0; this.needPlan = true;
      return;
    }
    let p = 0.93 + 0.06 * sk - (dive ? 0.22 : 0) - (hs > 24 ? 0.12 : 0) - (hs > 32 ? 0.1 : 0) + (f.role === 'WK' ? 0.04 : 0);
    if (chance(clamp(p, 0.3, 0.995))) {
      this.hold(f);
      f.state = 'gather';
      f.gatherT = dive ? 0.8 : this.gatherTime(f);
      f.setAnim(dive ? 'dive' : b.p.y < 0.45 ? 'pickup' : 'catch', b.p.y, f.gatherT + 0.15);
      if (dive) f.diveDir = Math.atan2(b.p.x - f.x, b.p.z - f.z);
      this.emit('field', { fielder: f.player, dive, keeper: f.role === 'WK' });
      if (f.role === 'WK' && !this.batContact) this.keeperTook = true;
    } else {
      this.emit('misfield', { fielder: f.player });
      b.v.x = b.v.x * 0.45 + randn() * 1.5; b.v.z = b.v.z * 0.45 + randn() * 1.5;
      f.cooldown = 0.8; this.needPlan = true;
    }
  }

  hold(f) {
    const b = this.ball;
    b.mode = 'held'; b.holder = f; b.v.x = b.v.y = b.v.z = 0; b.rolling = false; b.stopped = false;
    f.stop();
    if (!this.wagon) this.wagon = { x: f.x, z: f.z };
    this.chaser = null; this.icpt = null; this.boundaryBound = false;
    for (const o of this.fielders) if (o.state === 'chase' || o.state === 'backup') { o.state = 'idle'; o.moveTo(lerp(o.x, o.home.x, 0.3), lerp(o.z, o.home.z, 0.3), 2); }
  }

  afterGather(f) {
    f.state = 'hold'; f.reconsidered = !this.runnersRunning() ? false : true;
    const dec = this.throwDecision(f);
    if (dec.kind === 'break') { f.state = 'breaking'; f.breakEnd = dec.end; f.breakT = 0.1; f.setAnim('break', 0, 0.5); return; }
    if (dec.kind === 'throw') {
      f.state = 'windup'; f.windT = f.role === 'WK' || f.role === 'BWL' ? 0.2 : 0.3; f.throwTarget = dec;
      f.setAnim('throw', 0, 0.75);
      f.face = Math.atan2(0 - f.x, (dec.end === 'S' ? S_STUMPS_Z : N_STUMPS_Z) - f.z);
    }
  }

  dangerRunner(end) {
    const zc = end === 'S' ? S_CREASE_Z : N_CREASE_Z;
    let best = null, bd = 1e9;
    for (const r of this.runners) {
      if (r.out) continue;
      if (r.target === end) return r;
      const d = Math.abs(r.z - zc);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  inGround(r, end) {
    const slide = r.target === end || r.regain === end ? 0.55 : 0.15;
    return end === 'S' ? r.z <= S_CREASE_Z + slide : r.z >= N_CREASE_Z - slide;
  }
  timeToGround(r, end) {
    if (this.inGround(r, end)) return 0;
    const zc = end === 'S' ? S_CREASE_Z + 0.55 : N_CREASE_Z - 0.55;
    const d = Math.abs(r.z - zc);
    if (r.regain === end) return Math.max(0, (r.regainAt || 0) - this.t) + travelTime(r, d);
    if (r.target !== end) return 99;
    return (r.startDelay > 0 ? r.startDelay : 0) + travelTime(r, d);
  }
  runnersRunning() { return this.running || this.runners.some((r) => r.target); }

  throwDecision(f) {
    const ends = ['S', 'N'].map((end) => {
      const sz = end === 'S' ? S_STUMPS_Z : N_STUMPS_Z;
      const d = Math.hypot(f.x, f.z - sz);
      const tBall = d < 2.6 ? 0.1 : 0.24 + d / THROW_SPEED + 0.12;
      const r = this.dangerRunner(end);
      const tRun = r ? this.timeToGround(r, end) : 0;
      return { end, d, margin: tRun - tBall };
    });
    const near = ends.find((e) => e.d < 2.6);
    if (near && near.margin > 0 && !this.inGround(this.dangerRunner(near.end), near.end)) return { kind: 'break', end: near.end };
    if (!this.runnersRunning()) {
      if (f.role === 'WK' || f.role === 'BWL' || near) return { kind: 'hold' };
      return { kind: 'throw', end: ends[0].d < ends[1].d * 1.6 ? 'S' : 'N', ret: true };
    }
    if (near) return { kind: 'hold' };
    if (this.throwPref) return { kind: 'throw', end: this.throwPref };
    const best = ends[0].margin >= ends[1].margin ? ends[0] : ends[1];
    return { kind: 'throw', end: best.end, margin: best.margin };
  }

  releaseThrow(f) {
    const b = this.ball;
    const tgt = f.throwTarget;
    const sz = tgt.end === 'S' ? S_STUMPS_Z : N_STUMPS_Z;
    const recv = tgt.end === 'S' ? this.keeper : this.bowlerA;
    const recvAt = recv && recv !== f && Math.hypot(recv.x, recv.z - sz) < 3.0 && recv.state !== 'chase';
    let ax = 0, ay = recvAt ? 0.9 : 0.42, az = sz + (recvAt ? (tgt.end === 'S' ? -0.35 : 0.35) : 0);
    if (recvAt) { ax = recv.x; az = recv.z; }
    const dist0 = Math.hypot(ax - f.x, az - f.z);
    const err = 0.08 + (1 - f.skill) * 0.45 + dist0 * 0.005;
    ax += randn() * err; ay += Math.abs(randn()) * err * 0.35; az += randn() * err * 0.3;
    b.mode = 'throw'; b.holder = null; b.drag = 0; b.bounces = 0; b.rolling = false; b.stopped = false;
    b.p.x = f.x; b.p.y = 1.9; b.p.z = f.z;
    const dx = ax - f.x, dz = az - f.z, d = Math.hypot(dx, dz);
    const s = THROW_SPEED * (0.86 + 0.24 * f.skill) * (tgt.ret ? 0.75 : 1);
    const T = Math.max(0.12, d / s);
    b.setVel(dx / T, (ay - 1.9 + 0.5 * G * T * T) / T, dz / T);
    this.throwInfo = { end: tgt.end, receiver: recvAt ? recv : null, from: f, arriveT: this.t + T };
    f.state = 'idle'; f.cooldown = 0.6;
    this.emit('throw', { end: tgt.end, from: f.player });
  }

  receiveThrow(f) {
    const b = this.ball;
    if (!chance(0.965)) {
      this.emit('misfield', { fielder: f.player });
      b.mode = 'loose'; b.v.x *= 0.3; b.v.z *= 0.3; b.v.y = 1; f.cooldown = 0.7; this.throwInfo = null; this.needPlan = true;
      return;
    }
    const end = this.throwInfo.end;
    this.throwInfo = null;
    this.hold(f);
    f.setAnim('catch', 1, 0.4);
    const r = this.dangerRunner(end);
    if (r && !this.inGround(r, end) && !this.stumpsDown[end]) { f.state = 'breaking'; f.breakEnd = end; f.breakT = 0.1; }
    else f.state = 'hold';
  }

  breakStumps(end, by) {
    if (this.stumpsDown[end]) return;
    const r = this.dangerRunner(end);
    let out = r && !this.inGround(r, end);
    // keeper breaks the wicket with the batter out of his ground and not attempting a run: stumped
    const stumped = out && end === 'S' && r === this.striker && !this.batContact && !r.target && by && by.role === 'WK';
    if (stumped && (this.noBall || this.ctx.freeHit)) out = false;
    this.stumpsDown[end] = true;
    this.emit('stumps', { end, how: stumped ? 'stumped' : 'runout', out: !!out });
    if (out) {
      r.out = true;
      this.wicket = stumped
        ? { kind: 'stumped', batter: r.player, fielder: by.player, keeper: true }
        : { kind: 'runout', batter: r.player, fielder: by ? by.player : null, end };
      this.finish();
    } else this.emit('safe', { end });
  }

  // fielding side (user) picks which end the next throw goes to
  setThrow(end) {
    this.throwPref = end;
    const b = this.ball, f = b.holder;
    if (this.phase === 'live' && b.mode === 'held' && f && f.state === 'hold' && f.role === 'F' && this.runnersRunning()) {
      f.state = 'windup'; f.windT = 0.22; f.throwTarget = { kind: 'throw', end };
      f.setAnim('throw', 0, 0.75);
      f.face = Math.atan2(0 - f.x, (end === 'S' ? S_STUMPS_Z : N_STUMPS_Z) - f.z);
    }
  }
  // place a fielder (field editor)
  moveFielder(f, x, z) { f.place(x, z); f.home = { x, z }; f.lookAt(-this.offSign * 0.35, -9.35); f.face = Math.atan2(-this.offSign * 0.35 - x, -9.35 - z); }

  // ---------------------------------------------------------------- running
  userRuns() { return this.ctx.userBats && !this.ctx.autoRun; }
  callRun() {
    if (this.phase !== 'live' || this.outcome) return false;
    if (this.running) { this.queued = true; return true; }
    this.running = true; this.turned = false; this.regainAfter = 0;
    for (const r of this.runners) {
      r.regain = null; r.keepFace = false;
      r.from = r.end; r.target = r.end === 'S' ? 'N' : 'S'; r.made = false;
      r.startDelay = r.role === 'BAT' && this.contactT && this.t - this.contactT < 0.3 ? 0.3 - (this.t - this.contactT) : 0.06;
      r.autoAnim = true; r.idleAnim = 'idle';
    }
    this.emit('callRun');
    return true;
  }
  sendBack() {
    if (!this.running || this.turned) return false;
    const prog = Math.max(...this.runners.map((r) => Math.abs(r.z - (r.from === 'S' ? -RUN_Z : RUN_Z)) / (2 * RUN_Z)));
    if (prog > 0.5) return false;
    for (const r of this.runners) { r.target = r.from; r.made = false; }
    this.turned = true; this.queued = false;
    this.emit('sendBack');
    return true;
  }
  gatherTime(f) { return f.role === 'WK' ? 0.14 : 0.32 + (1 - f.skill) * 0.25 + Math.min(0.2, f.spd * 0.025); }
  throwTime(f, x, z, end) {
    const sz = end === 'S' ? S_STUMPS_Z : N_STUMPS_Z;
    const d = Math.hypot(x, z - sz);
    if (d < 2.6) return 0.1;
    return (f.role === 'WK' || f.role === 'BWL' ? 0.2 : 0.3) + d / (THROW_SPEED * (0.86 + 0.24 * f.skill)) + 0.1;
  }
  runMargin() {
    let worst = Infinity;
    for (const r of this.runners) {
      const end = r.target || (r.end === 'S' ? 'N' : 'S');
      const zc = end === 'S' ? S_CREASE_Z + 0.55 : N_CREASE_Z - 0.55;
      const d = Math.abs(r.z - zc);
      let tRun;
      if (r.target) tRun = Math.max(0, r.startDelay || 0) + travelTime(r, d);
      else { const sp = r.spd; r.spd = 0; tRun = 0.08 + (sp > 2 ? 0.25 : 0) + travelTime(r, d); r.spd = sp; }
      worst = Math.min(worst, this.ballETA(end) - tRun);
    }
    return worst;
  }
  ballETA(end) {
    const b = this.ball;
    if (b.mode === 'held' && b.holder) {
      const f = b.holder;
      return (f.state === 'gather' ? Math.max(0, f.gatherT) : 0) + (f.state === 'windup' ? Math.max(0, f.windT) - 0.3 : 0) + this.throwTime(f, f.x, f.z, end);
    }
    if (b.mode === 'throw' && this.throwInfo) {
      const rem = Math.max(0, this.throwInfo.arriveT - this.t);
      return this.throwInfo.end === end ? rem + 0.1 : rem + 1.6;
    }
    if (this.boundaryBound) return 99;
    if (this.icpt && this.icpt.f) {
      const f = this.icpt.f;
      const tI = Math.max(0, this.icpt.t - this.t);
      return tI + this.gatherTime(f) + this.throwTime(f, this.icpt.x, this.icpt.z, end);
    }
    return 99;
  }
  updRunning(dt) {
    const rs = this.runners;
    if (this.running) {
      for (const r of rs) {
        if (!r.target) continue;
        if (r.startDelay > 0) { r.startDelay -= dt; continue; }
        const tz = r.target === 'S' ? -RUN_Z : RUN_Z;
        if (r.tx === null || Math.abs((r.tz ?? 0) - tz) > 0.01) r.moveTo(r.lane, tz, r.max);
        if (!r.made && (r.target === 'S' ? r.z <= S_CREASE_Z : r.z >= N_CREASE_Z)) r.made = true;
      }
      if (rs.every((r) => r.made)) {
        if (!this.turned) { this.runs++; this.emit('run', { runs: this.runs }); }
        for (const r of rs) { r.end = r.target; r.target = null; r.made = false; }
        this.running = false; this.turned = false;
        if (this.queued) { this.queued = false; this.callRun(); }
        else if (!this.userRuns()) this.runDecisionAt = this.t + 0.12;
      }
    }
    // AI running
    if (!this.userRuns() && this.t >= this.runDecisionAt) {
      if (!this.running) {
        this.runDecisionAt = Infinity;
        const aggr = this.ctx.runAggression ?? 0.5;
        const m = this.runMargin(); this.lastMargin = m;
        const need = (0.4 - 0.34 * aggr) + (this.abortedRun ? 1.2 : 0);
        if ((this.boundaryBound && this.ball.mode !== 'held') || m > need) {
          this.callRun();
          this.runDecisionAt = this.t + 0.25;
        }
      } else {
        // abort if it now looks hopeless and still early
        const m = this.runMargin();
        if (m < -0.35 && !this.turned && this.sendBack()) this.abortedRun = true;
        this.runDecisionAt = this.t + 0.2;
      }
    }
  }

  checkDead(dt) {
    const b = this.ball;
    const settled = !this.running && this.runners.every((r) => !r.target);
    if (b.mode === 'held' && settled) {
      const h = b.holder;
      const atStumps = h && (h.role === 'WK' || h.role === 'BWL' || Math.abs(h.z) > 7 && Math.abs(h.x) < 4);
      this.deadTimer += dt;
      const wait = this.userRuns() ? (atStumps ? 0.55 : 1.1) : 0.45;
      if (this.deadTimer > wait) this.finish();
    } else this.deadTimer = 0;
    if (this.liveT > 25) this.finish();
  }

  // ---------------------------------------------------------------- end of ball
  finish() {
    if (this.phase === 'deadwait') return;
    this.phase = 'deadwait'; this.deadT = 0;
    this.running = false;
    for (const r of this.runners) { r.target = null; r.stop(); r.regain = null; r.keepFace = false; }
    const o = this.buildOutcome();
    this.outcome = o;
    this.celebrate(o);
    this.emit('dead', { outcome: o });
  }

  buildOutcome() {
    const ctx = this.ctx;
    const wide = this.wide && !this.batContact;
    const nb = this.noBall;
    let runs = this.boundary || this.runs;
    let batRuns = 0, byes = 0, lb = 0;
    if (this.batContact) batRuns = runs;
    else if (this.contactKind === 'pad' || this.contactKind === 'body') { if (!wide) lb = runs; else byes = runs; }
    else byes = runs;
    let wicket = this.wicket;
    if (wicket && wicket.kind !== 'runout' && (ctx.freeHit || nb)) wicket = null;
    if (wicket && wicket.kind === 'caught') { batRuns = 0; byes = 0; lb = 0; runs = 0; }
    const [r0, r1] = this.runners;
    const zr0 = r0.z, zr1 = r1.z;
    const atS = zr0 <= zr1 ? r0.player : r1.player;
    const atN = zr0 <= zr1 ? r1.player : r0.player;
    const res = this.res;
    return {
      batRuns, byes, lb, wide, noBall: nb, legal: !wide && !nb, wicket, boundary: wicket && wicket.kind === 'caught' ? 0 : this.boundary,
      runs, atS, atN, shot: res ? { name: res.name, timing: res.timing, theta: res.theta, kind: res.kind, type: res.type, edge: res.edge, skied: res.skied, special: res.special || null, region: regionName(res.theta ?? 0) } : null,
      charged: this.charging, bowlerRead: this.bowlerRead,
      contact: this.contactKind, kmh: this.del?.kmh, variation: this.del?.variation, length: this.del ? lengthName(this.del.target.z) : '',
      pitchPt: this.del?.target, lbw: this.lbw, wagon: this.wagon || this.firstField, dropped: this.dropped,
      beaten: res && res.type === 'miss', left: !this.shot, bowledVariation: this.plan?.variation,
    };
  }

  celebrate(o) {
    const u0 = this.umps[0];
    if (o.boundary === 6) u0.setAnim('u6', 0, 2.2);
    else if (o.boundary === 4) u0.setAnim('u4', 0, 2.2);
    else if (o.wide) u0.setAnim('uWide', 0, 2);
    else if (o.noBall) u0.setAnim('uNB', 0, 2);
    if (o.wicket) {
      if (o.wicket.kind === 'lbw' || o.wicket.kind === 'caught') u0.setAnim('uOut', 0, 2.2);
      const B = this.bowlerA;
      if (o.wicket.kind !== 'runout') { B.setAnim('celebrate', 0, 3); B.stop(); }
      for (const f of this.fielders) {
        const d = Math.hypot(f.x - B.x, f.z - B.z);
        if (f === B) continue;
        if (d < 40) { f.moveTo(B.x + rand(-2.5, 2.5), B.z + rand(-2.5, 2.5), 5); f.celebrateAt = true; }
      }
      const victim = this.runners.find((r) => r.player === o.wicket.batter);
      if (victim) { victim.moveTo(victim.x - this.offSign * -14, victim.z - 6, 1.4); victim.autoAnim = true; victim.idleAnim = 'idle'; victim.walkOff = true; }
    }
    for (const r of this.runners) if (!r.walkOff) { r.autoAnim = true; r.idleAnim = 'idle'; }
  }
}
