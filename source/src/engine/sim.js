// Fast probabilistic ball-by-ball simulation (AI vs AI, "simulate to end").
import { Match } from './match.js';
import { BOWL_TYPES, BOUND_A, BOUND_B, S_STUMPS_Z } from './constants.js';
import { clamp, chance, weighted, pick, rand } from '../core/util.js';

function wagonPoint(runs) {
  const a = rand(0, Math.PI * 2);
  if (runs >= 4) return { x: Math.sin(a) * BOUND_A * 0.99, z: Math.cos(a) * BOUND_B * 0.99 };
  const d = runs === 1 ? rand(15, 32) : rand(35, 58);
  return { x: Math.sin(a) * d, z: S_STUMPS_Z + Math.cos(a) * d };
}

export function simBall(match) {
  const inn = match.inn;
  const st = match.strikerP(inn), ns = match.nonStrikerP(inn), bw = inn.bowler;
  const phase = match.phaseOf(inn);
  const aggr = match.aggression(inn);
  const base = { batRuns: 0, byes: 0, lb: 0, wide: false, noBall: false, legal: true, wicket: null, boundary: 0, atS: st, atN: ns, wagon: null };
  if (chance(0.032)) return { ...base, wide: true, legal: false, byes: chance(0.05) ? 4 : 0 };
  const noBall = chance(0.007) || (inn.freeHit && false);
  const d = (st.bat - bw.bowl) / 100;
  const fmtW = match.cfg.overs >= 50 ? 0.75 : 1;
  let pW = 0.05 * (1 - d * 1.2) * (0.7 + aggr * 0.7) * (phase === 'death' ? 1.25 : 1) * (st.bat < 45 ? 1.8 : 1) * fmtW;
  if (inn.freeHit || noBall) pW = 0.004;
  let p6 = 0.035 * (1 + d * 1.5) * (0.4 + aggr * 1.4) * (phase === 'death' ? 1.4 : phase === 'pp' ? 0.85 : 1);
  let p4 = 0.12 * (1 + d * 1.2) * (0.6 + aggr * 0.7) * (phase === 'pp' ? 1.25 : 1);
  let p2 = 0.08 * (0.8 + aggr * 0.4);
  let p1 = 0.43 * (0.9 + (1 - aggr) * 0.15);
  const p3 = 0.006;
  if (match.cfg.test) { pW *= 1.0; p1 *= 0.72; p2 *= 0.7; p4 *= 0.68; p6 *= 0.4; } // Test tempo
  const pDot = Math.max(0.05, 1 - (pW + p6 + p4 + p3 + p2 + p1));
  const r = weighted([['W', clamp(pW, 0.005, 0.35)], [6, clamp(p6, 0.001, 0.3)], [4, clamp(p4, 0.01, 0.35)], [3, p3], [2, p2], [1, p1], [0, pDot]]);
  const o = { ...base, noBall, legal: !noBall };
  if (r === 'W') {
    const bt = BOWL_TYPES[bw.bowlType] || BOWL_TYPES.RM;
    const kind = weighted([['caught', 58], ['bowled', 18], ['lbw', 13], ['runout', 8], [bt.pace ? 'caught' : 'stumped', 3]]);
    const fielders = inn.bowl.players.filter((p) => p !== bw);
    const keeper = match.keeper(inn);
    let fielder = null, keeperCatch = false;
    if (kind === 'caught') { keeperCatch = bt.pace && chance(0.25); fielder = keeperCatch ? keeper : pick(fielders); }
    if (kind === 'stumped') fielder = keeper;
    if (kind === 'runout') {
      fielder = pick(fielders);
      const victim = chance(0.6) ? st : ns;
      const ran = chance(0.5) ? 1 : 0;
      o.batRuns = ran;
      o.wicket = { kind, batter: victim, fielder };
      if (ran % 2) { o.atS = ns; o.atN = st; }
      return o;
    }
    o.wicket = { kind: kind === 'stumped' ? 'stumped' : kind, batter: st, fielder, keeper: keeperCatch || kind === 'stumped' };
    return o;
  }
  o.batRuns = r;
  if (r === 4 || r === 6) o.boundary = r;
  if (r > 0) o.wagon = wagonPoint(r);
  if (r % 2 === 1) { o.atS = ns; o.atN = st; }
  return o;
}

// Simulate until innings end (or the end of the current over if untilOverEnd)
export function simulate(match, { untilOverEnd = false, untilDayEnd = false, maxBalls = 1e9 } = {}) {
  let n = 0, ev = null;
  while (n < maxBalls) {
    const inn = match.inn;
    if (!inn.bowler) match.setBowler(match.aiPickBowler(inn));
    ev = match.apply(simBall(match));
    n++;
    if (ev.inningsDone || ev.matchDone) break;
    // Test: an AI captain may declare at the end of an over
    if (match.cfg.test && ev.overDone && match.inn.batIdx !== match.cfg.userTeam && match.aiShouldDeclare()) { ev = { ...match.declare(), overDone: true }; break; }
    if (untilOverEnd && ev.overDone) break;
    if (untilDayEnd && ev.dayDone) break;
  }
  return ev;
}

export function simulateMatch(teamA, teamB, overs) {
  const m = new Match({ teams: [teamA, teamB], overs, userTeam: null });
  const first = chance(0.5) ? 0 : 1;
  m.startInnings(first);
  simulate(m);
  if (!m.result) { m.startInnings(1 - first); simulate(m); }
  if (!m.result) m.finishMatch();
  if (m.result.tie) m.result.superOver = chance(0.5) ? 0 : 1;
  return m;
}
