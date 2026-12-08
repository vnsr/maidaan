// Match state: innings, scorecards, overs, bowler rotation, results.
import { FORMAT, BOWL_TYPES } from './constants.js';
import { clamp, randn } from '../core/util.js';

export class Match {
  // cfg: { teams:[A,B], overs, userTeam (0|1|null), difficulty, pitch, time, mode, nets, challenge }
  constructor(cfg) {
    this.cfg = cfg;
    this.teams = cfg.teams;
    this.fmt = FORMAT(cfg.overs);
    // Test match: two innings each inside a time budget (days x overs per day); no powerplay or bowling limits
    if (cfg.test) this.fmt = { ...this.fmt, powerplay: 0, maxBowlerOvers: 999, test: true };
    this.innings = [];
    this.result = null;
    this.tossWinner = null; this.tossChoice = null;
  }
  get inn() { return this.innings[this.innings.length - 1]; }
  get target() { return this.inn?.target ?? null; }

  startInnings(batIdx, opts = {}) {
    const bat = this.teams[batIdx], bowl = this.teams[1 - batIdx];
    const prev = this.innings[0];
    const inn = {
      no: this.innings.length + 1, batIdx, bowlIdx: 1 - batIdx, bat, bowl,
      runs: opts.runs ?? 0, wkts: opts.wkts ?? 0, balls: opts.balls ?? 0,
      overs: opts.overs ?? this.cfg.overs,
      extras: { wd: 0, nb: 0, b: 0, lb: 0 },
      batters: bat.players.map((p, i) => ({ p, runs: 0, balls: 0, fours: 0, sixes: 0, out: null, in: false, order: null })),
      bowlers: new Map(),
      striker: 0, nonStriker: 1, nextIn: 2,
      bowler: null, lastBowler: null,
      overHist: [], thisOver: [], fow: [], part: { runs: 0, balls: 0 },
      freeHit: false, reviews: this.cfg.test ? 3 : this.cfg.overs >= 10 ? 2 : 1, wagon: [],
      target: opts.target ?? (prev && this.innings.length === 1 ? prev.runs + 1 : null),
      catches: new Map(), maidenRuns: 0,
    };
    if (this.cfg.test) {
      inn.target = opts.target ?? null;
      inn.overs = opts.overs ?? Math.max(1, Math.floor(this.ballsLeftMatch() / 6));
      inn.followOn = !!opts.followOn;
    }
    // pre-dismissed batters for challenge scenarios
    for (let k = 0; k < inn.wkts; k++) { const b = inn.batters[k + 2]; if (b) b.out = { kind: 'earlier' }; }
    if (inn.wkts > 0) { inn.nextIn = 2 + inn.wkts; }
    inn.batters[0].in = true; inn.batters[0].order = 1;
    inn.batters[1].in = true; inn.batters[1].order = 2;
    if (opts.striker != null) { inn.striker = opts.striker; inn.nonStriker = opts.nonStriker; }
    this.innings.push(inn);
    return inn;
  }

  phaseOf(inn = this.inn) {
    const over = Math.floor(inn.balls / 6);
    if (this.cfg.test) return over < 10 ? 'pp' : 'mid'; // new ball, then the long middle
    if (over < this.fmt.powerplay) return 'pp';
    if (over >= inn.overs - Math.max(1, Math.round(inn.overs * 0.2))) return 'death';
    return 'mid';
  }
  isPowerplay(inn = this.inn) { return !inn.so && Math.floor(inn.balls / 6) < this.fmt.powerplay; }
  ballsLeft(inn = this.inn) { return inn.overs * 6 - inn.balls; }
  needed(inn = this.inn) { return inn.target != null ? inn.target - inn.runs : null; }
  crr(inn = this.inn) { return inn.balls ? (inn.runs * 6) / inn.balls : 0; }
  rrr(inn = this.inn) { const bl = this.ballsLeft(inn); return inn.target != null && bl > 0 ? ((inn.target - inn.runs) * 6) / bl : 0; }

  bowlerStats(inn, p) {
    let s = inn.bowlers.get(p.id);
    if (!s) { s = { p, balls: 0, runs: 0, wkts: 0, maidens: 0, wd: 0, nb: 0, dots: 0 }; inn.bowlers.set(p.id, s); }
    return s;
  }
  oversBowled(inn, p) { const s = inn.bowlers.get(p.id); return s ? Math.floor(s.balls / 6) + (s.balls % 6 ? 1 : 0) : 0; }

  eligibleBowlers(inn = this.inn) {
    const max = this.fmt.maxBowlerOvers;
    return inn.bowl.players.filter((p) => p.canBowl && p.role !== 'WK' && p !== inn.lastBowler && this.oversBowled(inn, p) < max);
  }
  aiPickBowler(inn = this.inn) {
    let pool = this.eligibleBowlers(inn);
    if (!pool.length) pool = inn.bowl.players.filter((p) => p !== inn.lastBowler && p.role !== 'WK');
    const phase = this.phaseOf(inn);
    const overNo = Math.floor(inn.balls / 6);
    const oversLeft = inn.overs - overNo;
    let best = null, bs = -1e9;
    for (const p of pool) {
      const bt = BOWL_TYPES[p.bowlType] || BOWL_TYPES.RM;
      const s = inn.bowlers.get(p.id);
      let score = p.bowl;
      if (bt.pace && (phase === 'pp' || phase === 'death')) score += 9;
      if (!bt.pace && phase === 'mid') score += 8;
      if (s) score += Math.min(8, s.wkts * 4) - Math.max(0, (s.runs / Math.max(1, s.balls / 6)) - 9) * 2;
      // keep overs of the best bowlers for the death
      const used = this.oversBowled(inn, p);
      const left = this.fmt.maxBowlerOvers - used;
      if (phase !== 'death' && bt.pace && p.bowl >= 84 && left <= 1 && oversLeft > 3) score -= 12;
      score += randn() * 4;
      if (this.favor && p.id === this.favor) score += 30; // career bowler gets his overs
      if (this.cfg.test) score -= inn.overHist.slice(-10).filter((o) => o.bowler === p).length * 3.2; // spells, not marathons
      if (score > bs) { bs = score; best = p; }
    }
    return best;
  }
  setBowler(p) { this.inn.bowler = p; this.bowlerStats(this.inn, p); }
  keeper(inn = this.inn) { return inn.bowl.players.find((p) => p.role === 'WK') || inn.bowl.players[4]; }
  strikerP(inn = this.inn) { return inn.batters[inn.striker].p; }
  nonStrikerP(inn = this.inn) { return inn.batters[inn.nonStriker].p; }

  // Apply a delivery outcome. Returns a summary of events for UI.
  apply(o) {
    const inn = this.inn;
    const ev = { milestones: [], overDone: false, inningsDone: false, matchDone: false, wicket: null, freeHitNext: false };
    const day0 = this.cfg.test ? this.testDay() : 0;
    const strikerIdx = inn.striker;
    const st = inn.batters[strikerIdx];
    const bs = this.bowlerStats(inn, inn.bowler);
    const runsBefore = st.runs;
    let total = 0;
    const prevNO = inn.batters[inn.nonStriker];
    // extras + runs
    if (o.wide) {
      const w = 1 + (o.byes || 0) + (o.batRuns || 0);
      inn.extras.wd += w; bs.runs += w; bs.wd++; total = w;
    } else {
      if (o.noBall) { inn.extras.nb += 1; bs.runs += 1; bs.nb++; total += 1; }
      st.runs += o.batRuns; total += o.batRuns; bs.runs += o.batRuns;
      if (o.boundary === 4 && o.batRuns === 4) st.fours++;
      if (o.boundary === 6) st.sixes++;
      inn.extras.b += o.byes || 0; inn.extras.lb += o.lb || 0; total += (o.byes || 0) + (o.lb || 0);
      st.balls++;
    }
    inn.runs += total;
    inn.part.runs += total;
    if (o.legal) { inn.balls++; bs.balls++; inn.part.balls++; if (total === 0) bs.dots++; }
    // ball code for over strip
    let code;
    if (o.wicket) code = 'W';
    else if (o.wide) code = total > 1 ? `${total - 1}wd` : 'wd';
    else if (o.noBall) code = o.batRuns ? `${o.batRuns}nb` : 'nb';
    else if (o.byes) code = `${o.byes}b`;
    else if (o.lb) code = `${o.lb}lb`;
    else code = o.batRuns ? String(o.batRuns) : '•';
    inn.thisOver.push({ code, runs: total, w: !!o.wicket, b: o.boundary });
    if (o.wagon && o.batRuns > 0) inn.wagon.push({ x: o.wagon.x, z: o.wagon.z, runs: o.batRuns, p: st.p.id });
    // free hit for next ball
    const fh = o.noBall && !this.cfg.test;
    // positions: who is at which end now
    const idxOf = (pl) => inn.batters.findIndex((b) => b.p === pl);
    let sIdx = idxOf(o.atS), nIdx = idxOf(o.atN);
    if (sIdx < 0 || nIdx < 0) { sIdx = strikerIdx; nIdx = inn.nonStriker; }
    // wicket
    if (o.wicket) {
      const outIdx = idxOf(o.wicket.batter);
      const ob = inn.batters[outIdx];
      ob.out = { kind: o.wicket.kind, bowler: inn.bowler, fielder: o.wicket.fielder || null, keeper: o.wicket.keeper, cb: o.wicket.cb };
      inn.wkts++;
      if (o.wicket.kind !== 'runout') bs.wkts++;
      if (o.wicket.fielder) inn.catches.set(o.wicket.fielder.id, (inn.catches.get(o.wicket.fielder.id) || 0) + 1);
      inn.fow.push({ runs: inn.runs, wkts: inn.wkts, p: ob.p, balls: inn.balls });
      inn.part = { runs: 0, balls: 0 };
      ev.wicket = { ...o.wicket, batterStats: { runs: ob.runs, balls: ob.balls } };
      if (this.cfg.nets) {
        ob.out = null; inn.wkts--; inn.netsOuts = (inn.netsOuts || 0) + 1;
      } else if (inn.wkts < (inn.maxWkts ?? 10) && inn.nextIn < 11) {
        const ni = inn.nextIn++;
        inn.batters[ni].in = true; inn.batters[ni].order = ni + 1;
        if (o.wicket.kind === 'caught') {
          // new batter on strike
          const notOut = outIdx === sIdx ? nIdx : sIdx;
          sIdx = ni; nIdx = notOut;
        } else if (outIdx === sIdx) sIdx = ni; else nIdx = ni;
      }
    }
    inn.striker = sIdx; inn.nonStriker = nIdx;
    // milestones
    const sAfter = inn.batters[strikerIdx];
    for (const m of [50, 100, 150, 200]) if (runsBefore < m && sAfter.runs >= m) ev.milestones.push({ kind: 'bat', p: sAfter.p, runs: m });
    if (o.wicket && o.wicket.kind !== 'runout') {
      if (bs.wkts === 3 || bs.wkts === 5) ev.milestones.push({ kind: 'bowl', p: inn.bowler, wkts: bs.wkts });
      const recent = inn.thisOver.slice(-3);
      const prevOver = inn.overHist.length ? inn.overHist[inn.overHist.length - 1] : null;
      if (isHatTrick(inn, inn.bowler)) ev.milestones.push({ kind: 'hattrick', p: inn.bowler });
    }
    // end of over
    if (o.legal && inn.balls % 6 === 0 && inn.balls > 0) {
      ev.overDone = true;
      const runsInOver = inn.thisOver.reduce((a, b) => a + b.runs, 0);
      if (runsInOver === 0 && inn.thisOver.filter((b) => b.code !== 'wd' && !b.code.endsWith('nb')).length >= 6) bs.maidens++;
      inn.overHist.push({ bowler: inn.bowler, balls: inn.thisOver, runs: runsInOver });
      inn.thisOver = [];
      inn.lastBowler = inn.bowler; inn.bowler = null;
      [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    }
    inn.freeHit = fh;
    ev.freeHitNext = fh;
    // innings over?
    if (this.cfg.test) {
      const allOut = inn.wkts >= 10, timeUp = inn.balls >= inn.overs * 6, chased = inn.target != null && inn.runs >= inn.target;
      if (allOut || timeUp || chased) { ev.inningsDone = true; this.closeTestInnings(ev); }
      if (!ev.matchDone && this.testDay() !== day0) ev.dayDone = day0;
    } else if (!this.cfg.nets) {
      const allOut = inn.wkts >= (inn.maxWkts ?? 10);
      if (allOut || inn.balls >= inn.overs * 6 || (inn.target != null && inn.runs >= inn.target)) {
        ev.inningsDone = true;
        if (inn.so) {
          if (inn.target != null) {
            if (inn.runs >= inn.target) this.finishSuperOver(inn.batIdx);
            else if (inn.runs < inn.target - 1) this.finishSuperOver(inn.bowlIdx);
            else if (this.so >= 4) this.finishSuperOver(this.soBoundaryWinner());
            else ev.soTie = true;
            if (this.result) ev.matchDone = true;
          }
        } else if (this.innings.length >= 2 || inn.target != null || this.cfg.challenge?.single) {
          const res = this.finishMatch();
          if (res.tie && this.cfg.superOver && !this.cfg.challenge) { this.result = null; ev.superOver = true; }
          else ev.matchDone = true;
        }
      }
    }
    ev.total = total;
    return ev;
  }

  // ---------- Super Over (ICC style: one over, two wickets, repeat if tied) ----------
  startSuperOver(batIdx, target = null) {
    if (target == null) this.so = (this.so || 0) + 1;
    const inn = this.startInnings(batIdx, { overs: 1, target });
    const pow = (p) => (p.pow ?? p.bat) * 0.6 + p.bat * 0.4;
    inn.batters = [...inn.batters].sort((a, b) => pow(b.p) - pow(a.p)).map((b) => ({ ...b, in: false, order: null, out: null }));
    inn.batters[0].in = true; inn.batters[0].order = 1; inn.batters[1].in = true; inn.batters[1].order = 2;
    inn.striker = 0; inn.nonStriker = 1; inn.nextIn = 2; inn.wkts = 0;
    inn.maxWkts = 2; inn.so = this.so; inn.reviews = 1;
    return inn;
  }
  soBoundaryWinner() {
    const b = [0, 0];
    for (const inn of this.innings) for (const x of inn.batters) b[inn.batIdx] += x.fours + x.sixes;
    return b[0] === b[1] ? (Math.random() < 0.5 ? 0 : 1) : b[0] > b[1] ? 0 : 1;
  }
  finishSuperOver(w) {
    const res = this.finishMatch();
    res.winner = w; res.superOver = w; res.tie = true; res.soPlayed = true;
    res.text = `Match tied · ${this.teams[w].name} won the Super Over${this.so > 1 ? ` (after ${this.so} Super Overs)` : ''}`;
    res.motm = this.playerOfMatch(w);
    this.result = res;
    return res;
  }

  finishMatch() {
    if (this.cfg.test) {
      const res = this.testResult() || { winner: null, draw: true, text: 'Match drawn' };
      res.motm = this.playerOfMatch(res.winner);
      this.result = res;
      return res;
    }
    const [i1, i2] = this.innings;
    let res;
    if (this.cfg.challenge?.single || !i2) {
      const inn = i2 || i1;
      const ok = inn.target != null ? inn.runs >= inn.target : true;
      res = { winner: ok ? inn.batIdx : inn.bowlIdx, text: '' };
    } else if (i2.runs >= i2.target) {
      const w = 10 - i2.wkts;
      const bl = i2.overs * 6 - i2.balls;
      res = { winner: i2.batIdx, by: 'wickets', margin: w, text: `${i2.bat.name} won by ${w} wicket${w === 1 ? '' : 's'}${bl ? ` (${bl} ball${bl === 1 ? '' : 's'} left)` : ''}` };
    } else if (i2.runs === i2.target - 1) {
      res = { winner: null, tie: true, text: 'Match tied' };
    } else {
      const m = i2.target - 1 - i2.runs;
      res = { winner: i1.batIdx, by: 'runs', margin: m, text: `${i1.bat.name} won by ${m} run${m === 1 ? '' : 's'}` };
    }
    res.motm = this.playerOfMatch(res.winner);
    this.result = res;
    return res;
  }

  playerOfMatch(winner) {
    let best = null, bs = -1e9;
    for (const inn of this.innings) {
      for (const b of inn.batters) {
        if (!b.in) continue;
        const sc = b.runs * 1.0 + (b.runs >= 50 ? 12 : 0) + (b.balls ? (b.runs / b.balls - 1.2) * 8 : 0) + (inn.batIdx === winner ? 8 : 0);
        if (sc > bs) { bs = sc; best = { p: b.p, team: inn.bat, line: `${b.runs}${b.out ? '' : '*'} (${b.balls})` }; }
      }
      for (const s of inn.bowlers.values()) {
        const sc = s.wkts * 22 + Math.max(0, s.balls * 1.35 - s.runs) * 0.6 + (inn.bowlIdx === winner ? 8 : 0);
        if (sc > bs) { bs = sc; best = { p: s.p, team: inn.bowl, line: `${s.wkts}/${s.runs} (${Math.floor(s.balls / 6)}.${s.balls % 6})` }; }
      }
    }
    return best;
  }

  // ---------- save / resume ----------
  // Plain JSON: players and teams are stored by id/code and re-linked on load.
  toSave() {
    const id = (p) => (p ? p.id : null);
    const c = this.cfg;
    return {
      v: 1,
      cfg: { ...c, teams: c.teams.map((t) => t.code), challenge: c.challenge ? { id: c.challenge.id, single: !!c.challenge.single } : null },
      innings: this.innings.map((I) => ({
        ...I, bat: undefined, bowl: undefined,
        batters: I.batters.map((b) => ({ ...b, p: b.p.id, out: b.out ? { ...b.out, bowler: id(b.out.bowler), fielder: id(b.out.fielder) } : null })),
        bowlers: [...I.bowlers.values()].map((st) => ({ ...st, p: st.p.id })),
        bowler: id(I.bowler), lastBowler: id(I.lastBowler),
        overHist: I.overHist.map((o) => ({ ...o, bowler: id(o.bowler) })),
        fow: I.fow.map((f) => ({ ...f, p: id(f.p) })),
        catches: [...I.catches.entries()],
      })),
      tossWinner: this.tossWinner, tossChoice: this.tossChoice, so: this.so || 0,
    };
  }
  static fromSave(s, byCode, challengeById) {
    const teams = s.cfg.teams.map(byCode);
    if (teams.some((t) => !t)) return null;
    const cfg = { ...s.cfg, teams };
    if (s.cfg.challenge) {
      const ch = challengeById(s.cfg.challenge.id);
      if (!ch) return null;
      cfg.challenge = { ...ch, single: s.cfg.challenge.single };
    } else delete cfg.challenge;
    const m = new Match(cfg);
    const P = new Map();
    for (const t of teams) for (const p of t.players) P.set(p.id, p);
    const pl = (i) => (i == null ? null : P.get(i) || null);
    m.innings = s.innings.map((I) => ({
      ...I, bat: teams[I.batIdx], bowl: teams[I.bowlIdx],
      batters: I.batters.map((b) => ({ ...b, p: pl(b.p), out: b.out ? { ...b.out, bowler: pl(b.out.bowler), fielder: pl(b.out.fielder) } : null })),
      bowlers: new Map(I.bowlers.map((st) => [st.p, { ...st, p: pl(st.p) }])),
      bowler: pl(I.bowler), lastBowler: pl(I.lastBowler),
      overHist: I.overHist.map((o) => ({ ...o, bowler: pl(o.bowler) })),
      fow: I.fow.map((f) => ({ ...f, p: pl(f.p) })),
      catches: new Map(I.catches || []),
    }));
    if (m.innings.some((I) => I.batters.some((b) => !b.p))) return null;
    m.tossWinner = s.tossWinner ?? null; m.tossChoice = s.tossChoice ?? null; m.so = s.so || 0;
    return m;
  }
  inningsOver(inn = this.inn) {
    if (this.cfg.nets) return false;
    if (this.cfg.test) return !!(inn.closed || inn.declared || inn.wkts >= 10 || inn.balls >= inn.overs * 6 || (inn.target != null && inn.runs >= inn.target));
    return inn.wkts >= (inn.maxWkts ?? 10) || inn.balls >= inn.overs * 6 || (inn.target != null && inn.runs >= inn.target);
  }

  // ---------- Test matches ----------
  testBalls() { return this.cfg.test.days * this.cfg.test.perDay * 6; }
  // balls of match time used: a finished innings uses up the rest of its last over
  usedBalls() { return this.innings.reduce((u, I) => u + (I.closed ? Math.ceil(I.balls / 6) * 6 : I.balls), 0); }
  ballsLeftMatch() { return Math.max(0, this.testBalls() - this.usedBalls()); }
  testDay() { return Math.min(this.cfg.test.days, Math.floor(this.usedBalls() / (this.cfg.test.perDay * 6)) + 1); }
  ballsLeftToday() { const pd = this.cfg.test.perDay * 6, u = this.usedBalls(); return this.testDay() >= this.cfg.test.days && u >= this.testBalls() ? 0 : pd - (u % pd); }
  agg(idx) { return this.innings.filter((I) => I.batIdx === idx && !I.so).reduce((a, I) => a + I.runs, 0); }
  // runs the batting side leads by (negative = trails); null before the other side has batted
  lead(inn = this.inn) { return this.innings.some((I) => I.batIdx !== inn.batIdx) ? this.agg(inn.batIdx) - this.agg(1 - inn.batIdx) : null; }
  closeTestInnings(ev) {
    const inn = this.inn;
    inn.closed = true;
    const r = this.testResult();
    if (r) { r.motm = this.playerOfMatch(r.winner); this.result = r; ev.matchDone = true; } else ev.next = this.nextTestInnings();
    return ev;
  }
  testResult() {
    const I = this.innings, n = I.length, inn = I[n - 1];
    if (!inn) return null;
    const done = inn.wkts >= 10 || inn.declared, chased = inn.target != null && inn.runs >= inn.target;
    const A = inn.batIdx, B = 1 - A, nm = (i) => this.teams[i].name, pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    if (n >= 4) {
      if (chased) return { winner: A, by: 'wickets', margin: 10 - inn.wkts, text: `${nm(A)} won by ${pl(10 - inn.wkts, 'wicket')}` };
      if (done) {
        const short = inn.target - 1 - inn.runs;
        return short <= 0 ? { winner: null, tie: true, text: 'Match tied' } : { winner: B, by: 'runs', margin: short, text: `${nm(B)} won by ${pl(short, 'run')}` };
      }
    }
    if (n === 3 && done && this.agg(A) < this.agg(B)) {
      const mg = this.agg(B) - this.agg(A);
      return { winner: B, by: 'innings', margin: mg, text: `${nm(B)} won by an innings and ${pl(mg, 'run')}` };
    }
    if (inn.closed && this.ballsLeftMatch() <= 0) return { winner: null, draw: true, text: 'Match drawn' };
    if (n >= 4 && inn.closed) return { winner: null, draw: true, text: 'Match drawn' };
    return null;
  }
  // who bats next (and the follow-on option after the second innings)
  nextTestInnings() {
    const I = this.innings, n = I.length, last = I[n - 1];
    if (n === 1) return { batIdx: 1 - last.batIdx };
    if (n === 2) {
      const lead = I[0].runs - last.runs;
      return { batIdx: I[0].batIdx, followOnOption: lead >= this.cfg.test.followOn ? { by: I[0].batIdx, lead } : null };
    }
    const bat = 1 - last.batIdx;
    return { batIdx: bat, target: this.agg(1 - bat) - this.agg(bat) + 1 };
  }
  startTestInnings(next, enforceFollowOn = false) {
    const batIdx = enforceFollowOn ? 1 - next.batIdx : next.batIdx;
    return this.startInnings(batIdx, { target: next.target ?? null, followOn: enforceFollowOn });
  }
  declare() {
    const inn = this.inn;
    if (!this.cfg.test || inn.closed || this.innings.length >= 4) return null;
    inn.declared = true;
    if (inn.thisOver.length) { inn.overHist.push({ bowler: inn.bowler, balls: inn.thisOver, runs: inn.thisOver.reduce((a, b) => a + b.runs, 0) }); inn.thisOver = []; inn.lastBowler = inn.bowler; inn.bowler = null; }
    return this.closeTestInnings({ milestones: [], inningsDone: true, matchDone: false, declared: true });
  }
  // AI captain: declare to set a target (third innings) or after a huge first innings
  aiShouldDeclare() {
    const T = this.cfg.test, inn = this.inn, n = this.innings.length;
    if (!T || inn.closed || n >= 4 || inn.wkts >= 9) return false;
    const left = this.ballsLeftMatch() / 6, par = T.par || 4.6, allOut = T.allOut || 38;
    if (n === 3 && !inn.followOn) {
      const lead = this.lead(inn);
      return lead > 0 && left >= allOut * 0.8 && lead >= left * par * 1.05;
    }
    if (n <= 2) return inn.runs >= T.big && left < this.testBalls() / 6 * 0.62 && (n === 1 || (this.lead(inn) || 0) > T.big * 0.4);
    return false;
  }
  // AI captain: enforce the follow-on when there is time to bowl the other side out twice
  aiEnforceFollowOn() { const T = this.cfg.test; return this.ballsLeftMatch() / 6 >= (T.allOut || 38) * 1.6; }

  // AI aggression for the batting side (0..1)
  aggression(inn = this.inn) {
    if (this.cfg.test) {
      const T = this.cfg.test, par = T.par || 4.6, left = this.ballsLeftMatch() / 6, n = this.innings.length;
      let a = 0.22;
      if (inn.target != null) {
        const rrr = (inn.target - inn.runs) / Math.max(0.5, left);
        a = rrr > par * 1.6 ? 0.1 : clamp(0.14 + (rrr - par * 0.5) / (par * 1.8), 0.12, 0.85);
      } else if (n === 3) {
        const lead = this.lead(inn) ?? 0;
        if (inn.followOn || lead < 0) a = left < (T.allOut || 38) * 1.3 ? 0.12 : 0.2;
        else a = 0.34 + clamp(lead / 400, 0, 0.25);
      }
      if (inn.wkts >= 8) a -= 0.05;
      return clamp(a, 0.06, 0.9);
    }
    const bl = this.ballsLeft(inn);
    const wl = 10 - inn.wkts;
    const phase = this.phaseOf(inn);
    let a = phase === 'pp' ? 0.55 : phase === 'death' ? 0.78 : 0.45;
    if (this.cfg.overs >= 50) a -= 0.15;
    if (this.cfg.overs <= 5) a += 0.15;
    if (inn.target != null) {
      const rrr = this.rrr(inn);
      const par = this.cfg.overs >= 50 ? 6 : 8.5;
      a += clamp((rrr - par) / 10, -0.3, 0.45);
    }
    if (wl <= 3) a -= 0.15;
    if (wl <= 2 && bl > 12) a -= 0.15;
    return clamp(a, 0.08, 0.98);
  }
}

function isHatTrick(inn, bowler) {
  // last three legal deliveries by this bowler all wickets (across overs)
  const seq = [];
  for (const ov of inn.overHist) if (ov.bowler === bowler) seq.push(...ov.balls);
  if (inn.bowler === bowler) seq.push(...inn.thisOver);
  const legal = seq.filter((b) => b.code !== 'wd' && !b.code.endsWith('nb'));
  const last3 = legal.slice(-3);
  return last3.length === 3 && last3.every((b) => b.w);
}
