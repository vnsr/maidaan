// World Cup tournament + challenge scenarios.
import { TEAMS, teamByCode } from '../data/teams.js';
import { simulateMatch } from '../engine/sim.js';
import { store } from '../core/store.js';

export const CHALLENGES = [
  { id: 'last-over', title: 'Last-over thriller', desc: 'Need 16 off the final over with 3 wickets left.', role: 'bat', overs: 1, target: 16, wkts: 7, opp: 'AUS',
    stars: (r) => (r.won ? (r.ballsLeft >= 2 ? 3 : r.ballsLeft >= 1 ? 2 : 1) : 0), goal: 'Win with balls to spare for 3 stars' },
  { id: 'defend-10', title: 'Defend 10', desc: 'Bowl the last over. They need 10 to win.', role: 'bowl', overs: 1, target: 10, wkts: 6, opp: 'ENG',
    stars: (r) => (r.won ? (r.conceded <= 4 ? 3 : r.conceded <= 7 ? 2 : 1) : 0), goal: 'Concede 4 or fewer for 3 stars' },
  { id: 'six-hitter', title: 'Six hitter', desc: 'Hit as many sixes as you can in one over.', role: 'bat', overs: 1, wkts: 8, opp: 'PAK', free: true,
    stars: (r) => (r.sixes >= 4 ? 3 : r.sixes >= 3 ? 2 : r.sixes >= 2 ? 1 : 0), goal: '2 sixes = 1 star · 3 = 2 · 4 = 3' },
  { id: 'blitz', title: 'Powerplay blitz', desc: 'Chase 45 in 3 overs. Full batting line-up.', role: 'bat', overs: 3, target: 45, wkts: 0, opp: 'RSA',
    stars: (r) => (r.won ? (r.ballsLeft >= 4 ? 3 : r.wktsLost <= 1 ? 2 : 1) : 0), goal: 'Win with 4 balls left for 3 stars' },
  { id: 'death', title: 'Death-over defence', desc: 'Defend 20 in the last 2 overs. They have 4 wickets.', role: 'bowl', overs: 2, target: 20, wkts: 6, opp: 'WI',
    stars: (r) => (r.won ? (r.wktsTaken >= 3 ? 3 : r.conceded <= 12 ? 2 : 1) : 0), goal: 'Take 3 wickets or concede 12 or fewer' },
  { id: 'spin-test', title: 'Spin test', desc: 'Score 22 off 2 overs of spin on a dust bowl.', role: 'bat', overs: 2, target: 22, wkts: 7, opp: 'AFG', pitch: 'dusty', spinOnly: true,
    stars: (r) => (r.won ? (r.ballsLeft >= 3 ? 3 : 2) : r.runs >= 15 ? 1 : 0), goal: 'Win with 3 balls left for 3 stars' },
  { id: 'super-over', title: 'Super Over', desc: 'Bat six balls, then defend your total. Two wickets each.', role: 'super', overs: 1, wkts: 8, opp: 'NZ',
    stars: (r) => (r.won ? (r.margin >= 6 ? 3 : r.margin >= 3 ? 2 : 1) : 0), goal: 'Win by 6+ for 3 stars' },
  { id: 'survive', title: 'Survive the storm', desc: 'Two overs of hostile pace on a green top. Keep your wickets.', role: 'bat', overs: 2, wkts: 8, opp: 'AUS', pitch: 'green', free: true, paceOnly: true,
    stars: (r) => (r.wktsLost === 0 ? (r.runs >= 12 ? 3 : 2) : r.wktsLost === 1 ? 1 : 0), goal: 'No wickets + 12 runs for 3 stars' },
];

export function challengeStars() { return store.get('stars', {}); }
export function saveStars(id, n) { const s = challengeStars(); if ((s[id] || 0) < n) { s[id] = n; store.set('stars', s); } }

// ---------------- World Cup ----------------
export function newWorldCup(userCode, overs) {
  const user = teamByCode(userCode);
  const others = TEAMS.filter((t) => t.code !== userCode).sort((a, b) => b.ovr - a.ovr).slice(0, 7);
  const pool = [user, ...others];
  const sh = others.slice().sort(() => Math.random() - 0.5);
  const A = [user.code, sh[0].code, sh[1].code, sh[2].code];
  const B = sh.slice(3, 7).map((t) => t.code);
  const fixtures = [];
  let id = 0;
  const rr = (g, codes) => {
    const pairs = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]];
    pairs.forEach((p, day) => {
      fixtures.push({ id: id++, stage: 'group', g, day, a: codes[p[0]], b: codes[p[1]], res: null });
      fixtures.push({ id: id++, stage: 'group', g, day, a: codes[p[2]], b: codes[p[3]], res: null });
    });
  };
  rr('A', A); rr('B', B);
  fixtures.sort((x, y) => x.day - y.day || x.g.localeCompare(y.g));
  const wc = { overs, user: userCode, groups: { A, B }, fixtures, stage: 'group', champion: null, teams: pool.map((t) => t.code) };
  saveWC(wc);
  return wc;
}
export const loadWC = () => store.get('wc', null);
export const saveWC = (wc) => store.set('wc', wc);
export const clearWC = () => store.set('wc', null);

function blankRow(code) { return { code, p: 0, w: 0, l: 0, t: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0 }; }
export function standings(wc, g) {
  const rows = Object.fromEntries(wc.groups[g].map((c) => [c, blankRow(c)]));
  for (const f of wc.fixtures) {
    if (f.stage !== 'group' || f.g !== g || !f.res) continue;
    const { a, b, res } = f;
    const ra = rows[a], rb = rows[b];
    ra.p++; rb.p++;
    if (res.winner === a) { ra.w++; rb.l++; ra.pts += 2; } else if (res.winner === b) { rb.w++; ra.l++; rb.pts += 2; } else { ra.t++; rb.t++; ra.pts++; rb.pts++; }
    ra.rf += res.sa; ra.bf += res.ba; ra.ra += res.sb; ra.bb += res.bb;
    rb.rf += res.sb; rb.bf += res.bb; rb.ra += res.sa; rb.bb += res.ba;
  }
  const list = Object.values(rows);
  for (const r of list) r.nrr = (r.bf ? (r.rf * 6) / r.bf : 0) - (r.bb ? (r.ra * 6) / r.bb : 0);
  list.sort((x, y) => y.pts - x.pts || y.nrr - x.nrr);
  return list;
}

// summarise a finished Match for the fixture record. balls count full quota if all out (NRR rule)
export function fixtureResult(m, codeA, codeB) {
  const r = m.result;
  const byCode = {};
  for (const inn of m.innings) {
    if (inn.so) continue;
    const balls = inn.wkts >= 10 ? inn.overs * 6 : inn.balls;
    byCode[inn.bat.code] = { runs: inn.runs, balls, wkts: inn.wkts };
  }
  let winner = r.winner == null ? null : m.teams[r.winner].code;
  if (r.tie) winner = m.teams[r.superOver ?? (Math.random() < 0.5 ? 0 : 1)].code;
  const A = byCode[codeA] || { runs: 0, balls: 0, wkts: 0 }, B = byCode[codeB] || { runs: 0, balls: 0, wkts: 0 };
  return { winner, text: r.text + (r.tie && !r.soPlayed ? ` (${teamByCode(winner).name} win the Super Over)` : ''), sa: A.runs, ba: A.balls, wa: A.wkts, sb: B.runs, bb: B.balls, wb: B.wkts };
}

export function nextUserFixture(wc) { return wc.fixtures.find((f) => !f.res && (f.a === wc.user || f.b === wc.user)); }

// simulate every unplayed fixture that comes before the user's next one (or all if user has none left)
export function simPending(wc, all = false) {
  const nf = nextUserFixture(wc);
  for (const f of wc.fixtures) {
    if (f.res) continue;
    if (!all && nf && f === nf) break;
    if (f.a === wc.user || f.b === wc.user) { if (!all) break; }
    const m = simulateMatch(teamByCode(f.a), teamByCode(f.b), wc.overs);
    f.res = fixtureResult(m, f.a, f.b);
  }
  advance(wc);
  saveWC(wc);
}

export function advance(wc) {
  const pend = (st) => wc.fixtures.filter((f) => f.stage === st && !f.res);
  if (wc.stage === 'group' && !pend('group').length && !wc.fixtures.some((f) => f.stage === 'semi')) {
    const A = standings(wc, 'A'), B = standings(wc, 'B');
    let id = 100;
    wc.fixtures.push({ id: id++, stage: 'semi', a: A[0].code, b: B[1].code, res: null });
    wc.fixtures.push({ id: id++, stage: 'semi', a: B[0].code, b: A[1].code, res: null });
    wc.stage = 'semi';
  }
  if (wc.stage === 'semi' && !pend('semi').length && !wc.fixtures.some((f) => f.stage === 'final')) {
    const w = wc.fixtures.filter((f) => f.stage === 'semi').map((f) => f.res.winner);
    wc.fixtures.push({ id: 200, stage: 'final', a: w[0], b: w[1], res: null });
    wc.stage = 'final';
  }
  if (wc.stage === 'final') {
    const f = wc.fixtures.find((x) => x.stage === 'final');
    if (f && f.res) { wc.stage = 'done'; wc.champion = f.res.winner; }
  }
}
export function userAlive(wc) {
  if (wc.stage === 'group') return true;
  const ko = wc.fixtures.filter((f) => f.stage !== 'group' && (f.a === wc.user || f.b === wc.user));
  if (!ko.length) return false;
  return ko.every((f) => !f.res || f.res.winner === wc.user);
}
