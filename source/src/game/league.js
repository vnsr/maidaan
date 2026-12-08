// Franchise league: fictional clubs, a player auction, a round robin, playoffs, and a player career.
import { TEAMS, registerTeam, registerPlayer, playerById, playerRating, SKINS } from '../data/teams.js';
import { simulateMatch } from '../engine/sim.js';
import { store } from '../core/store.js';
import { clamp, rand, pick } from '../core/util.js';
import { fixtureResult } from './modes.js';

export const FRANCHISES = [
  { code: 'CMT', name: 'Coastal Comets', c1: '#0d47a1', c2: '#ffca28', helmet: '#0b3c8a', trouser: '#0b3d8c' },
  { code: 'DFL', name: 'Desert Falcons', c1: '#e65100', c2: '#3e2723', helmet: '#3e2723', trouser: '#b84300' },
  { code: 'HLN', name: 'Highland Lions', c1: '#6a1b9a', c2: '#ffd54f', helmet: '#4a148c', trouser: '#55167d' },
  { code: 'RRG', name: 'River Rangers', c1: '#00897b', c2: '#e0f2f1', helmet: '#00695c', trouser: '#00796b' },
  { code: 'MMV', name: 'Metro Mavericks', c1: '#c62828', c2: '#212121', helmet: '#212121', trouser: '#a61f1f' },
  { code: 'VVP', name: 'Valley Vipers', c1: '#2e7d32', c2: '#c0ca33', helmet: '#1b5e20', trouser: '#256a29' },
  { code: 'CKG', name: 'Capital Kings', c1: '#1a237e', c2: '#e53935', helmet: '#e53935', trouser: '#141b63' },
  { code: 'ITN', name: 'Island Titans', c1: '#00acc1', c2: '#ff7043', helmet: '#00838f', trouser: '#0097a7' },
];
export const SQUAD = 12, PURSE = 100;
export const ROLE_NAME = { BAT: 'Batter', BWL: 'Bowler', AR: 'All-rounder', WK: 'Keeper' };
export const frByCode = (c) => FRANCHISES.find((f) => f.code === c);

// ---------- squads → playable sides ----------
function bestXI(ids) {
  const ps = ids.map(playerById).filter(Boolean);
  const sorted = [...ps].sort((a, b) => playerRating(b) - playerRating(a));
  const xi = [];
  const wk = sorted.find((p) => p.role === 'WK');
  if (wk) xi.push(wk);
  const bowlers = sorted.filter((p) => p.canBowl && p.role !== 'WK' && !xi.includes(p));
  for (const p of bowlers) { if (xi.filter((q) => q.canBowl && q.role !== 'WK').length >= 5) break; xi.push(p); }
  for (const p of sorted) { if (xi.length >= 11) break; if (!xi.includes(p)) xi.push(p); }
  const order = { BAT: 0, WK: 1, AR: 2, BWL: 3 };
  xi.sort((a, b) => order[a.role] - order[b.role] || (a.role === 'BWL' ? a.bat - b.bat : 0) * -1 || playerRating(b) - playerRating(a));
  // wicketkeeper at 5 if possible, career batters keep their slot by role
  return { xi: xi.slice(0, 11), bench: ps.filter((p) => !xi.slice(0, 11).includes(p)) };
}
export function buildSide(code, ids, forceId) {
  const fr = frByCode(code);
  const { xi, bench } = bestXI(ids);
  // the career player always plays: he replaces the weakest team-mate in a similar role
  if (forceId && ids.includes(forceId) && !xi.some((p) => p.id === forceId)) {
    const me = playerById(forceId);
    const same = xi.filter((p) => p.role !== 'WK' && (me.canBowl ? p.canBowl : !p.canBowl));
    const pool = same.length ? same : xi.filter((p) => p.role !== 'WK');
    const out = pool.sort((a, b) => playerRating(a) - playerRating(b))[0];
    xi[xi.indexOf(out)] = me; bench.splice(bench.indexOf(me), 1, out);
  }
  // the career player bats where he gets a game: openers for batters and keepers, No. 3 for all-rounders
  if (forceId) {
    const i = xi.findIndex((p) => p.id === forceId);
    if (i >= 0) { const [me] = xi.splice(i, 1); xi.splice(Math.min({ BAT: 0, WK: 0, AR: 2, BWL: 8 }[me.role] ?? 3, xi.length), 0, me); }
  }
  const top6 = xi.slice(0, 7).map((p) => p.bat).sort((a, b) => b - a).slice(0, 6);
  const bw = xi.map((p) => p.bowl).sort((a, b) => b - a).slice(0, 5);
  const batR = Math.round(top6.reduce((a, b) => a + b, 0) / Math.max(1, top6.length));
  const bowlR = Math.round(bw.reduce((a, b) => a + b, 0) / Math.max(1, bw.length));
  return registerTeam({ ...fr, players: xi, bench, batR, bowlR, ovr: Math.round(batR * 0.5 + bowlR * 0.5), franchise: true });
}

// ---------- auction ----------
export const basePrice = (p) => Math.max(0.5, Math.round(clamp((playerRating(p) - 62) * 0.32, 0, 12) * 2) / 2);
const inc = (price) => (price < 5 ? 0.5 : price < 10 ? 1 : 2);
function needs(t) {
  const ps = t.squad.map(playerById);
  return { wk: ps.filter((p) => p.role === 'WK').length, bowl: ps.filter((p) => p.canBowl && p.role !== 'WK').length, n: ps.length };
}
// what an AI club would pay at most
function valuation(t, p, A) {
  const nd = needs(t);
  if (nd.n >= SQUAD) return 0;
  const slots = SQUAD - nd.n;
  let v = basePrice(p) * (1.15 + t.style * 0.9) * (0.85 + Math.random() * 0.4);
  if (p.role === 'WK') v *= nd.wk === 0 ? 1.6 : 0.35;
  if (p.canBowl && p.role !== 'WK' && nd.bowl < 5) v *= 1.3;
  if (!p.canBowl && nd.bowl < 5 && slots <= 5 - nd.bowl) v *= 0.2;
  if (nd.wk === 0 && slots <= 1 && p.role !== 'WK') v = 0;
  const reserve = (slots - 1) * 0.5;
  return Math.max(0, Math.min(v, t.purse - reserve));
}
export function newAuction(userCode, opts = {}) {
  const pool = TEAMS.flatMap((t) => t.players).filter((p) => !String(p.id).startsWith('CAR'));
  const lots = pool.sort((a, b) => playerRating(b) - playerRating(a)).map((p) => p.id);
  const teams = {};
  for (const f of FRANCHISES) teams[f.code] = { code: f.code, purse: PURSE, squad: [], style: Math.random() };
  const A = { v: 1, user: userCode, lots, i: 0, teams, cur: null, log: [], career: opts.career || null, overs: opts.overs || 5, diff: opts.diff || 'pro', season: opts.season || 0, history: opts.history || [] };
  // the career player is signed before the auction (rookie contract)
  if (A.career) { registerPlayer(A.career.player); teams[userCode].squad.push(A.career.player.id); teams[userCode].purse -= 1; }
  return A;
}
export const loadAuction = () => store.get('auction', null);
export const saveAuction = (A) => store.set('auction', A);
export const clearAuction = () => store.set('auction', null);
export const squadNeeds = (A, code) => needs(A.teams[code]);
// open the next lot: AI interest decides the opening price and who leads
export function openLot(A) {
  while (A.i < A.lots.length) {
    const p = playerById(A.lots[A.i]);
    const open = Object.values(A.teams).some((t) => needs(t).n < SQUAD);
    if (!open) return null;
    const vals = Object.values(A.teams).filter((t) => t.code !== A.user || A.career).map((t) => ({ code: t.code, v: valuation(t, p, A) })).filter((x) => x.v >= basePrice(p)).sort((a, b) => b.v - a.v);
    A.cur = { id: p.id, price: basePrice(p), leader: vals[0] ? vals[0].code : null, vals };
    return A.cur;
  }
  return null;
}
// the user bids: AI clubs answer while they still value the player above the new price
export const nextBidPrice = (c) => (c.leader ? c.price + inc(c.price) : c.price);
export function userBid(A) {
  const c = A.cur, u = A.teams[A.user];
  const next = c.leader ? c.price + inc(c.price) : c.price;
  if (next > u.purse || needs(u).n >= SQUAD) return false;
  c.price = next; c.leader = A.user;
  const rival = c.vals.find((x) => x.v >= c.price + inc(c.price) && A.teams[x.code].purse >= c.price + inc(c.price));
  if (rival) { c.price += inc(c.price); c.leader = rival.code; }
  return true;
}
// AI clubs bid among themselves: the top valuation wins at just above the second
function settleAI(c, p) {
  if (!c.vals.length) return;
  if (c.leader && c.leader !== c.vals[0].code) return;
  const second = c.vals[1] ? c.vals[1].v : basePrice(p);
  c.price = Math.max(c.price, Math.min(c.vals[0].v, second + 0.5));
  c.price = Math.round(c.price * 2) / 2;
  c.leader = c.vals[0].code;
}
export function closeLot(A, userPassed) {
  const c = A.cur, p = playerById(c.id);
  if (userPassed && c.leader !== A.user) settleAI(c, p);
  if (c.leader) {
    const t = A.teams[c.leader];
    t.purse = Math.round((t.purse - c.price) * 10) / 10; t.squad.push(c.id);
    A.log.push({ id: c.id, to: c.leader, price: c.price });
  }
  A.i++; A.cur = null;
  return c;
}
// auto-pick for the user's club (and to finish quickly)
export function autoLot(A) {
  const c = A.cur, p = playerById(c.id), u = A.teams[A.user];
  const v = valuation(u, p, A);
  if (v >= c.price && (!c.vals[0] || v > c.vals[0].v)) { c.price = Math.min(v, c.vals[0] ? c.vals[0].v + 0.5 : c.price); c.price = Math.max(basePrice(p), Math.round(c.price * 2) / 2); c.leader = A.user; return closeLot(A, false); }
  return closeLot(A, true);
}
// fill gaps with the cheapest unsold players so every club can field an XI with a keeper and five bowlers
export function finishAuction(A) {
  while (openLot(A)) { if (A.career) closeLot(A, true); else autoLot(A); }
  const sold = new Set(Object.values(A.teams).flatMap((t) => t.squad));
  const left = TEAMS.flatMap((t) => t.players).filter((p) => !sold.has(p.id)).sort((a, b) => playerRating(b) - playerRating(a));
  for (const t of Object.values(A.teams)) {
    const take = (pred) => { const i = left.findIndex(pred); if (i < 0) return false; t.squad.push(left[i].id); left.splice(i, 1); t.purse = Math.max(0, t.purse - 0.5); return true; };
    if (!needs(t).wk) take((p) => p.role === 'WK');
    while (needs(t).bowl < 5 && needs(t).n < SQUAD) if (!take((p) => p.canBowl && p.role !== 'WK')) break;
    while (needs(t).n < SQUAD) if (!take(() => true)) break;
  }
  return A;
}

// ---------- season ----------
function roundRobin(codes) {
  const n = codes.length, arr = [...codes], out = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) out.push({ day: r, a: arr[i], b: arr[n - 1 - i] });
    arr.splice(1, 0, arr.pop());
  }
  return out;
}
export function newLeague(userCode, A, opts = {}) {
  const codes = FRANCHISES.map((f) => f.code);
  const fixtures = roundRobin(codes.sort(() => Math.random() - 0.5)).map((f, id) => ({ ...f, id, stage: 'group', g: 'L', res: null }));
  const L = {
    v: 1, season: (opts.season || 0) + 1, overs: opts.overs || 10, user: userCode, career: opts.career || null, diff: opts.diff || 'pro', history: opts.history || [],
    squads: Object.fromEntries(Object.values(A.teams).map((t) => [t.code, t.squad])), purses: Object.fromEntries(Object.values(A.teams).map((t) => [t.code, t.purse])),
    fixtures, stage: 'group', champion: null, groups: { L: codes }, log: A.log.slice(-200),
  };
  restoreSides(L);
  saveLeague(L);
  return L;
}
export const loadLeague = () => store.get('league', null);
export const saveLeague = (L) => store.set('league', L);
export const clearLeague = () => store.set('league', null);
export function restoreSides(L) {
  if (!L) return;
  if (L.career && L.career.player) registerPlayer(L.career.player);
  for (const [code, ids] of Object.entries(L.squads)) buildSide(code, ids, L.career && code === L.user ? L.career.player.id : null);
}
export function leagueTable(L) {
  const rows = Object.fromEntries(L.groups.L.map((c) => [c, { code: c, p: 0, w: 0, l: 0, t: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0 }]));
  for (const f of L.fixtures) {
    if (f.stage !== 'group' || !f.res) continue;
    const ra = rows[f.a], rb = rows[f.b], res = f.res;
    ra.p++; rb.p++;
    if (res.winner === f.a) { ra.w++; rb.l++; ra.pts += 2; } else if (res.winner === f.b) { rb.w++; ra.l++; rb.pts += 2; } else { ra.t++; rb.t++; ra.pts++; rb.pts++; }
    ra.rf += res.sa; ra.bf += res.ba; ra.ra += res.sb; ra.bb += res.bb;
    rb.rf += res.sb; rb.bf += res.bb; rb.ra += res.sa; rb.bb += res.ba;
  }
  const list = Object.values(rows);
  for (const r of list) r.nrr = (r.bf ? (r.rf * 6) / r.bf : 0) - (r.bb ? (r.ra * 6) / r.bb : 0);
  return list.sort((x, y) => y.pts - x.pts || y.nrr - x.nrr);
}
export const nextLeagueFixture = (L) => L.fixtures.find((f) => !f.res && (f.a === L.user || f.b === L.user));
export function leagueAdvance(L) {
  const pend = (st) => L.fixtures.filter((f) => f.stage === st && !f.res);
  if (L.stage === 'group' && !pend('group').length) {
    const t = leagueTable(L);
    L.fixtures.push({ id: 900, stage: 'semi', a: t[0].code, b: t[3].code, res: null }, { id: 901, stage: 'semi', a: t[1].code, b: t[2].code, res: null });
    L.stage = 'semi';
  }
  if (L.stage === 'semi' && !pend('semi').length) {
    const w = L.fixtures.filter((f) => f.stage === 'semi').map((f) => f.res.winner);
    L.fixtures.push({ id: 950, stage: 'final', a: w[0], b: w[1], res: null });
    L.stage = 'final';
  }
  if (L.stage === 'final') { const f = L.fixtures.find((x) => x.stage === 'final'); if (f && f.res) { L.stage = 'done'; L.champion = f.res.winner; } }
}
export function leagueSimPending(L, all = false) {
  const nf = nextLeagueFixture(L);
  for (let guard = 0; guard < 80; guard++) {
    const f = L.fixtures.find((x) => !x.res);
    if (!f) break;
    if (!all && nf && f === nf) break;
    if (!all && (f.a === L.user || f.b === L.user)) break;
    const cid = L.career ? L.career.player.id : null;
    const sideA = buildSide(f.a, L.squads[f.a], cid), sideB = buildSide(f.b, L.squads[f.b], cid);
    const m = simulateMatch(sideA, sideB, L.overs);
    f.res = fixtureResult(m, f.a, f.b);
    if (L.career) creditCareerSim(L, m);
    leagueAdvance(L);
  }
  leagueAdvance(L);
  saveLeague(L);
}
export function leagueUserAlive(L) {
  if (L.stage === 'group') return true;
  const ko = L.fixtures.filter((f) => f.stage !== 'group' && (f.a === L.user || f.b === L.user));
  return ko.length > 0 && ko.every((f) => !f.res || f.res.winner === L.user);
}

// ---------- career ----------
const FIRST = ['Arjun', 'Kabir', 'Leo', 'Sam', 'Noah', 'Ravi', 'Ethan', 'Zane', 'Omar', 'Finn', 'Dev', 'Luca'];
const LAST = ['Rana', 'Hart', 'Mendis', 'Clarke', 'Nkosi', 'Doyle', 'Sethi', 'Moreau', 'Baig', 'Walsh', 'Tandon', 'Reyes'];
export const randomName = () => `${pick(FIRST)} ${pick(LAST)}`;
export function newCareerPlayer({ name, role, bats, bowlType, skin }) {
  const base = { BAT: [68, 30], BWL: [32, 68], AR: [62, 62], WK: [66, 0] }[role] || [64, 40];
  const p = {
    id: 'CAR-0', idx: 0, team: 'CAR', name: (name || randomName()).slice(0, 24), role, bats,
    bat: base[0], bowl: base[1], bowlType: role === 'WK' ? 'RM' : bowlType || 'RFM', field: 74,
    pow: Math.round(base[0] * 0.9), run: 82, skin: skin || SKINS[2], num: 23, canBowl: base[1] >= 45,
  };
  return { player: p, xp: 0, level: 1, seasons: [], stats: { m: 0, runs: 0, balls: 0, hs: 0, wkts: 0, conc: 0, bb: 0, fifties: 0 } };
}
// level-ups: every 120 XP the player's main skills improve
export function addCareerXP(L, xp, line) {
  const C = L.career; if (!C) return [];
  C.xp += Math.max(0, Math.round(xp));
  const ups = [];
  while (C.xp >= C.level * 120) {
    C.xp -= C.level * 120; C.level++;
    const p = C.player;
    const up = (k, n) => { const before = p[k]; p[k] = Math.min(96, p[k] + n); if (p[k] > before) ups.push(`${k === 'bat' ? 'Batting' : k === 'bowl' ? 'Bowling' : k === 'pow' ? 'Power' : 'Fielding'} ${p[k]}`); };
    if (p.role !== 'BWL') { up('bat', 2); up('pow', 2); }
    if (p.role === 'BWL' || p.role === 'AR') up('bowl', 2);
    up('field', 1);
    p.canBowl = p.bowl >= 45;
  }
  registerPlayer(C.player);
  if (line) C.last = line;
  return ups;
}
// credit simulated matches (when the career side's game is simulated)
function creditCareerSim(L, m) {
  const pid = L.career.player.id;
  for (const inn of m.innings) {
    const b = inn.batters.find((x) => x.p.id === pid);
    if (b && b.in) { const s = L.career.stats; s.runs += b.runs; s.balls += b.balls; s.hs = Math.max(s.hs, b.runs); if (b.runs >= 50) s.fifties++; }
    const bw = inn.bowlers.get(pid);
    if (bw) { const s = L.career.stats; s.wkts += bw.wkts; s.conc += bw.runs; s.bb += bw.balls; }
  }
  if (m.teams.some((t) => t.code === L.user)) L.career.stats.m++;
}
export function careerMatchXP(L, m) {
  const pid = L.career.player.id;
  let runs = 0, wkts = 0, balls = 0, conc = 0, bb = 0, out = false, batted = false;
  for (const inn of m.innings) {
    const b = inn.batters.find((x) => x.p.id === pid);
    if (b && b.in) { batted = true; runs += b.runs; balls += b.balls; out = out || !!b.out; }
    const bw = inn.bowlers.get(pid);
    if (bw) { wkts += bw.wkts; conc += bw.runs; bb += bw.balls; }
  }
  const s = L.career.stats;
  s.m++; s.runs += runs; s.balls += balls; s.hs = Math.max(s.hs, runs); if (runs >= 50) s.fifties++; s.wkts += wkts; s.conc += conc; s.bb += bb;
  const won = m.result && m.result.winner != null && m.teams[m.result.winner].code === L.user;
  const xp = runs * 1.2 + wkts * 25 + (won ? 15 : 5) + (runs >= 50 ? 25 : 0) + (wkts >= 3 ? 25 : 0);
  const bat = batted ? `${runs}${out ? '' : '*'} (${balls})` : 'did not bat';
  const bowl = bb ? ` · ${wkts}/${conc} (${Math.floor(bb / 6)}${bb % 6 ? `.${bb % 6}` : ''} ov)` : '';
  return { xp, line: bat + bowl };
}

// ---------- seasons ----------
export function leagueFinishSeason(L) {
  if (L.stage !== 'done' || L.closed) return;
  L.closed = true;
  const table = leagueTable(L);
  const pos = table.findIndex((r) => r.code === L.user) + 1;
  L.history = [...(L.history || []), { season: L.season, champion: L.champion, pos, user: L.user }].slice(-20);
  if (L.career) {
    const C = L.career, s = C.stats, b = C.seasonStart || { m: 0, runs: 0, wkts: 0 };
    C.seasons = [...(C.seasons || []), { season: L.season, team: L.user, m: s.m - b.m, runs: s.runs - b.runs, wkts: s.wkts - b.wkts, champion: L.champion === L.user }].slice(-20);
  }
  saveLeague(L);
}
// next season: same club and settings, fresh auction (the career player stays signed)
export function nextSeasonAuction(L) {
  const A = newAuction(L.user, { career: L.career, overs: L.overs, diff: L.diff, season: L.season, history: L.history });
  if (L.career) L.career.seasonStart = { m: L.career.stats.m, runs: L.career.stats.runs, wkts: L.career.stats.wkts };
  return A;
}
export function leagueFromAuction(A) {
  finishAuction(A);
  const L = newLeague(A.user, A, { season: A.season, overs: A.overs, career: A.career, diff: A.diff, history: A.history });
  if (L.career && !L.career.seasonStart) L.career.seasonStart = { m: L.career.stats.m, runs: L.career.stats.runs, wkts: L.career.stats.wkts };
  clearAuction();
  saveLeague(L);
  return L;
}
// what a sold player cost (for the squad screen)
export const priceOf = (L, id) => { const e = (L.log || []).find((x) => x.id === id); return e ? e.price : null; };
