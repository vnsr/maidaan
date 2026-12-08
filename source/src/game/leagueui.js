// Franchise league screens: setup, career player, auction, season hub, squad, and the career match flow.
// Mixed into Game (see the bottom of game.js), so `this` is the Game.
import { teamByCode, playerById, playerRating, SKINS } from '../data/teams.js';
import { BOWL_TYPES } from '../engine/constants.js';
import { simBall } from '../engine/sim.js';
import { esc, pick, clamp, fmtOvers, shortName } from '../core/util.js';
import { badge, seg } from '../ui/ui.js';
import { fixtureResult } from './modes.js';
import {
  FRANCHISES, frByCode, SQUAD, ROLE_NAME, basePrice, nextBidPrice, newAuction, openLot, userBid, closeLot, loadAuction, saveAuction,
  clearAuction, squadNeeds, newCareerPlayer, randomName, loadLeague, saveLeague, clearLeague, restoreSides, leagueTable, nextLeagueFixture,
  leagueSimPending, leagueAdvance, leagueUserAlive, leagueFinishSeason, nextSeasonAuction, leagueFromAuction, careerMatchXP, addCareerXP, priceOf,
} from './league.js';

const cr = (v) => `${(+v).toFixed(1)} cr`;
const statRow = (k, v) => `<div class="stat"><span>${k}</span><div class="bar"><i style="width:${clamp((v - 20) * 1.3, 4, 100)}%"></i></div><b>${v}</b></div>`;
const bowlLabel = (p) => (p.canBowl && p.role !== 'WK' && BOWL_TYPES[p.bowlType] ? BOWL_TYPES[p.bowlType].label : '');
const stageName = (f, L) => (f.stage === 'final' ? 'FINAL' : f.stage === 'semi' ? 'Semi-final' : `League match ${L.fixtures.filter((x) => x.stage === 'group' && (x.a === L.user || x.b === L.user)).indexOf(f) + 1} of 7`);

export const LeagueUI = {
  // ---------------------------------------------------------------- entry
  leagueHub() {
    this.leaveMatch();
    const A0 = loadAuction();
    if (A0) return this.auctionScreen(A0);
    const L = loadLeague();
    if (!L) return this.leagueSetup();
    restoreSides(L);
    if (L.stage === 'done') leagueFinishSeason(L);
    const T = teamByCode, U = T(L.user);
    const nf = nextLeagueFixture(L);
    const alive = leagueUserAlive(L);
    const sv = this.savedMatch();
    const resumable = sv && nf && sv.m.cfg.mode === 'league' && sv.m.cfg.fixtureId === nf.id;
    const table = leagueTable(L);
    const rows = table.map((r, i) => `<tr class="${r.code === L.user ? 'me' : ''}"><td>${i + 1}. ${esc(T(r.code).name)}</td><td>${r.p}</td><td>${r.w}</td><td>${r.l}</td><td>${r.pts}</td><td>${r.nrr >= 0 ? '+' : ''}${r.nrr.toFixed(2)}</td></tr>`).join('');
    const fxRow = (f) => `<div class="fx ${f.a === L.user || f.b === L.user ? 'me' : ''}"><div><b>${esc(T(f.a).name)} v ${esc(T(f.b).name)}</b><br><span style="color:var(--muted)">${f.stage === 'group' ? `Round ${f.day + 1}` : f.stage === 'semi' ? 'Semi-final' : 'Final'}${f.res ? ` · ${esc(f.res.text)}` : ''}</span></div><div>${f.res ? `${f.res.sa}/${f.res.wa} · ${f.res.sb}/${f.res.wb}` : ''}</div></div>`;
    const ko = L.fixtures.filter((f) => f.stage !== 'group');
    const recent = L.fixtures.filter((f) => f.res && f.stage === 'group').slice(-6).reverse();
    let headline;
    if (L.stage === 'done') {
      const pos = table.findIndex((r) => r.code === L.user) + 1;
      headline = `<div class="trophy">🏆</div><div class="result-big" style="text-align:center">${esc(T(L.champion).name)} are champions${L.champion === L.user ? '!' : ''}</div><p class="note" style="text-align:center">Season ${L.season} · ${esc(U.name)} finished ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'} in the table.</p>`;
    } else if (nf) {
      headline = `<div class="mini"><span>Next match · ${stageName(nf, L)}</span><b>${esc(T(nf.a).name)} v ${esc(T(nf.b).name)}</b><span>${L.overs} overs a side${resumable ? ' · in progress' : ''}</span></div>`;
    } else if (!alive) headline = '<div class="mini"><b>Out of the playoffs</b><span>Simulate the rest to see who wins the title.</span></div>';
    else headline = '<div class="mini"><b>Waiting on other results</b></div>';
    const C = L.career;
    let careerHtml = '';
    if (C) {
      const p = C.player, s = C.stats, need = C.level * 120;
      const srr = s.balls ? ((s.runs * 100) / s.balls).toFixed(0) : '–';
      const ec = s.bb ? ((s.conc * 6) / s.bb).toFixed(1) : '–';
      careerHtml = `<div class="career"><div class="ch"><div><b>${esc(p.name)}</b><span>${ROLE_NAME[p.role]} · ${p.bats === 'L' ? 'left' : 'right'}-handed${bowlLabel(p) ? ` · ${esc(bowlLabel(p).toLowerCase())}` : ''}</span></div><em>Level ${C.level}</em></div>
        <div class="xp" title="Experience"><i style="width:${clamp((C.xp / need) * 100, 2, 100)}%"></i></div><small>${C.xp} / ${need} XP to level ${C.level + 1}</small>
        <div class="cst"><span>Bat <b>${p.bat}</b></span><span>Power <b>${p.pow}</b></span>${p.canBowl ? `<span>Bowl <b>${p.bowl}</b></span>` : ''}<span>Field <b>${p.field}</b></span></div>
        <div class="cst"><span>Matches <b>${s.m}</b></span><span>Runs <b>${s.runs}</b></span><span>HS <b>${s.hs}</b></span><span>SR <b>${srr}</b></span>${s.bb ? `<span>Wkts <b>${s.wkts}</b></span><span>Econ <b>${ec}</b></span>` : ''}</div>
        ${C.last ? `<p class="note" style="margin:6px 0 0">Last match: ${esc(C.last)}</p>` : ''}</div>`;
    }
    const hist = (L.history || []).filter((h) => h.season < L.season || L.closed).slice(-4).reverse();
    const histHtml = hist.length ? `<h4 class="sub">Past seasons</h4>${hist.map((h) => `<div class="fx"><div><b>Season ${h.season}</b><br><span style="color:var(--muted)">Champions: ${esc((T(h.champion) || { name: h.champion }).name)}</span></div><div>${h.user === h.champion ? '🏆' : `${h.pos}${['st', 'nd', 'rd'][h.pos - 1] || 'th'}`}</div></div>`).join('')}` : '';
    let primary;
    if (L.stage === 'done') primary = '<button class="btn pri" data-act="nextSeason">Next season</button>';
    else if (nf) primary = resumable ? '<button class="btn pri" data-act="resume">Resume match</button>' : '<button class="btn pri" data-act="play">Play next match</button>';
    else primary = '<button class="btn pri" data-act="simall">Simulate the rest</button>';
    this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>League · Season ${L.season}</h2>${badge(U)}</div>
      <div class="scr-b">${headline}${careerHtml}
        <h4 class="sub">Table</h4>
        <table class="table-wc"><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="note">Top four reach the semi-finals: 1st v 4th, 2nd v 3rd.</p>
        ${ko.length ? `<h4 class="sub">Playoffs</h4>${ko.map(fxRow).join('')}` : ''}
        ${recent.length ? `<h4 class="sub">Results</h4>${recent.map(fxRow).join('')}` : ''}
        ${histHtml}
      </div>
      <div class="scr-f"><button class="btn" data-act="reset">New league</button><button class="btn" data-act="squad">Squad</button>${primary}</div>`, {
      back: () => this.home(),
      squad: () => this.leagueSquad(L.user),
      resume: () => this.resumeMatch(),
      play: () => this.playLeagueFixture(),
      simall: () => { leagueSimPending(L, true); leagueAdvance(L); if (L.stage === 'done') leagueFinishSeason(L); saveLeague(L); this.leagueHub(); },
      nextSeason: () => {
        const A = nextSeasonAuction(L);
        if (A.career) { leagueFromAuction(A); this.ui.toast(`Season ${L.season + 1}: the auction is done`, 2000); return this.leagueHub(); }
        saveAuction(A); this.auctionScreen(A);
      },
      reset: () => this.ui.modal(`<h3>Start a new league?</h3><div class="cb"><p>This deletes the current season${C ? ` and ${esc(C.player.name)}'s career` : ''}. It can't be undone.</p></div><div class="cf"><button class="btn" data-act="no">Keep it</button><button class="btn red" data-act="yes">Delete and start over</button></div>`, {
        no: () => this.ui.closeModal(),
        yes: () => { this.ui.closeModal(); clearLeague(); clearAuction(); const sv2 = this.savedMatch(); if (sv2 && sv2.m.cfg.mode === 'league') this.clearSave(); this.leagueSetup(); },
      }),
    }, 'solid');
  },

  // ---------------------------------------------------------------- new league
  leagueSetup() {
    this.leaveMatch();
    const S = this.lgSel || (this.lgSel = { mode: 'manager', club: 0, overs: 5, diff: this.s.difficulty || 'pro', name: randomName(), role: 'BAT', bats: 'R', bowl: 'RFM', skin: 2 });
    const render = () => {
      const clubs = FRANCHISES.map((f, i) => `<button class="club ${i === S.club ? 'on' : ''}" data-act="club" data-arg="${i}" style="--c1:${f.c1};--c2:${f.c2}">${badge(f)}<b>${esc(f.name)}</b></button>`).join('');
      const bowls = S.role === 'BWL' || S.role === 'AR';
      const career = S.mode !== 'career' ? '' : `<h4 class="sub">Your player</h4>
        <div class="opts" style="margin-top:4px">
          <div class="opt"><label for="cname">Name</label><input class="txt live" id="cname" maxlength="24" value="${esc(S.name)}" placeholder="Player name" autocomplete="off" autocapitalize="words" spellcheck="false"></div>
          <div class="opt"><label>Role</label>${seg('role', [['BAT', 'Batter'], ['AR', 'All-round'], ['BWL', 'Bowler'], ['WK', 'Keeper']], S.role)}</div>
          <div class="opt"><label>Bats</label>${seg('bats', [['R', 'Right'], ['L', 'Left']], S.bats)}</div>
          ${bowls ? `<div class="opt"><label>Bowls</label>${seg('bowl', [['RF', 'Fast'], ['RFM', 'Fast-med'], ['LF', 'Left fast'], ['OB', 'Off-spin'], ['LB', 'Leg-spin'], ['SLA', 'Left spin']], S.bowl)}</div>` : ''}
          <div class="opt"><label>Skin tone</label><div class="seg skins">${SKINS.map((c, i) => `<button class="${i === S.skin ? 'on' : ''}" data-act="seg" data-arg="skin:${i}" aria-label="Skin tone ${i + 1}"><i style="background:${c}"></i></button>`).join('')}</div></div>
        </div>`;
      this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>Franchise league</h2></div>
        <div class="scr-b">
          <div class="opts" style="margin-top:0">
            <div class="opt"><label>Mode</label>${seg('mode', [['manager', 'Manager'], ['career', 'Career']], S.mode)}</div>
            <div class="opt"><label>Overs</label>${seg('overs', [[5, '5'], [10, '10'], [20, '20']], S.overs)}</div>
            <div class="opt"><label>Difficulty</label>${seg('diff', [['easy', 'Easy'], ['pro', 'Pro'], ['legend', 'Legend']], S.diff)}</div>
          </div>
          <p class="note">${S.mode === 'manager'
    ? 'Eight clubs, one auction. Build a squad of 12 with 100 cr, then captain every match: you bat and bowl for the whole team. Top four make the playoffs.'
    : 'Create a rookie and sign for a club. You play only your own balls; the rest of the match is simulated. Runs, wickets and wins earn XP, and every level raises your ratings.'}</p>
          <h4 class="sub">Your club</h4><div class="clubs">${clubs}</div>
          ${career}
        </div>
        <div class="scr-f"><button class="btn pri live" data-act="go">${S.mode === 'manager' ? 'Go to the auction' : 'Sign and start'}</button></div>`, {
        back: () => this.home(),
        club: (a) => { S.club = +a; this.au.click(); render(); },
        seg: (arg) => { const [k, v] = arg.split(':'); S[k] = isNaN(+v) ? v : +v; this.au.click(); render(); },
        go: () => {
          this.au.init();
          const code = FRANCHISES[S.club].code;
          this.s.difficulty = S.diff; this.saveSettings();
          if (S.mode === 'career') {
            const name = String(S.name || '').replace(/[<>]/g, '').trim() || randomName();
            const C = newCareerPlayer({ name, role: S.role, bats: S.bats, bowlType: S.role === 'BWL' || S.role === 'AR' ? S.bowl : 'RM', skin: SKINS[S.skin] });
            leagueFromAuction(newAuction(code, { career: C, overs: S.overs, diff: S.diff }));
            this.ui.toast(`${C.player.name} signs for ${frByCode(code).name}`, 2400);
            this.lgSel = null;
            return this.leagueHub();
          }
          const A = newAuction(code, { overs: S.overs, diff: S.diff });
          saveAuction(A);
          this.auctionScreen(A);
        },
      }, 'solid');
      const inp = this.ui.scrEl.querySelector('#cname');
      if (inp) {
        inp.addEventListener('input', () => { S.name = inp.value; });
        inp.addEventListener('keydown', (e) => e.stopPropagation());
      }
    };
    render();
  },

  // ---------------------------------------------------------------- auction
  auctionScreen(A) {
    this.leaveMatch();
    if (!A.cur && !openLot(A)) { leagueFromAuction(A); this.ui.toast('Auction complete', 1800); return this.leagueHub(); }
    saveAuction(A);
    const c = A.cur, p = playerById(c.id), me = A.teams[A.user], nd = squadNeeds(A, A.user);
    const nat = teamByCode(p.team) || { c1: '#334', c2: '#fff', code: p.team, name: p.team };
    const lead = c.leader ? frByCode(c.leader) : null;
    const userLeads = c.leader === A.user;
    const nb = nextBidPrice(c);
    const full = nd.n >= SQUAD;
    const canBid = !userLeads && !full && nb <= me.purse;
    const mine = me.squad.map(playerById).filter(Boolean);
    const chip = (ok, txt) => `<span class="nchip ${ok ? 'ok' : ''}">${ok ? '✓' : '•'} ${txt}</span>`;
    const recent = A.log.slice(-4).reverse().map((x) => { const q = playerById(x.id); return `<li><span>${esc(q ? shortName(q.name) : x.id)}</span><b>${esc(x.to)}</b><em>${cr(x.price)}</em></li>`; }).join('');
    const status = full ? 'Your squad is full' : userLeads ? 'You have the highest bid' : lead ? `${esc(lead.name)} lead` : 'No bids yet';
    this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>Auction</h2><span class="purse">Purse <b>${cr(me.purse)}</b> · Squad <b>${nd.n}/${SQUAD}</b></span>${badge(frByCode(A.user))}</div>
      <div class="scr-b"><p class="purse purse2">Purse <b>${cr(me.purse)}</b> · Squad <b>${nd.n}/${SQUAD}</b></p><div class="auc">
        <div class="lot" style="--c1:${nat.c1};--c2:${nat.c2}">
          <div class="lh"><span>Lot ${A.i + 1} of ${A.lots.length}</span>${badge(nat)}</div>
          <div class="ln">${esc(p.name)}</div>
          <div class="lr"><span class="rl r-${p.role}">${ROLE_NAME[p.role]}</span><span>${p.bats === 'L' ? 'Left' : 'Right'}-hand bat${bowlLabel(p) ? ` · ${esc(bowlLabel(p))}` : ''}</span></div>
          <div class="lstats">${statRow('Bat', p.bat)}${statRow('Power', p.pow)}${p.canBowl ? statRow('Bowl', p.bowl) : ''}${statRow('Field', p.field)}</div>
          <div class="lp">Rating <b>${playerRating(p)}</b> · base price <b>${cr(basePrice(p))}</b></div>
        </div>
        <div class="bid">
          <div class="bnow ${userLeads ? 'me' : ''}"><small>${c.leader ? 'Current bid' : 'Opening price'}</small><b>${cr(c.price)}</b><span>${status}</span></div>
          <div class="needs">${chip(nd.wk > 0, 'Keeper')}${chip(nd.bowl >= 5, `Bowlers ${nd.bowl}/5`)}${chip(nd.n >= SQUAD, `Players ${nd.n}/${SQUAD}`)}</div>
          ${mine.length ? `<div class="mysq">${mine.map((q) => `<span class="r-${q.role}">${esc(shortName(q.name))}</span>`).join('')}</div>` : '<p class="note">Your squad is empty. The best players come up first; a keeper and five bowlers are needed.</p>'}
          ${recent ? `<ul class="alog">${recent}</ul>` : ''}
        </div>
      </div></div>
      <div class="scr-f"><button class="btn" data-act="auto">Auto-finish</button>${userLeads || full ? '<button class="btn pri" data-act="next">Next lot</button>' : `<button class="btn" data-act="pass">Pass</button><button class="btn pri" data-act="bid" ${canBid ? '' : 'disabled'}>Bid ${cr(nb)}</button>`}</div>`, {
      back: () => this.home(),
      bid: () => {
        if (!userBid(A)) { this.ui.toast(nb > me.purse ? 'Not enough left in your purse' : 'Squad full', 1500); return; }
        this.au.click(); saveAuction(A); this.auctionScreen(A);
      },
      next: () => this.closeLotUI(A, false),
      pass: () => this.closeLotUI(A, true),
      auto: () => this.ui.modal(`<h3>Finish the auction?</h3><div class="cb"><p>The AI bids for your club on every remaining player, then the season starts. Your current signings stay.</p></div><div class="cf"><button class="btn" data-act="no">Keep bidding</button><button class="btn pri" data-act="yes">Auto-finish</button></div>`, {
        no: () => this.ui.closeModal(),
        yes: () => { this.ui.closeModal(); leagueFromAuction(A); this.ui.toast('Auction complete', 1800); this.leagueHub(); },
      }),
    }, 'solid');
  },
  closeLotUI(A, passed) {
    const c = closeLot(A, passed), p = playerById(c.id);
    this.au.click();
    if (c.leader === A.user) this.ui.toast(`Signed ${p.name} for ${cr(c.price)}`, 1500);
    else if (c.leader) this.ui.toast(`${shortName(p.name)} sold to ${frByCode(c.leader).name} for ${cr(c.price)}`, 1300);
    else this.ui.toast(`${shortName(p.name)} unsold`, 1100);
    saveAuction(A);
    this.auctionScreen(A);
  },

  // ---------------------------------------------------------------- squad
  leagueSquad(code) {
    const L = loadLeague();
    if (!L) return;
    restoreSides(L);
    const t = teamByCode(code);
    const cid = L.career ? L.career.player.id : null;
    const row = (p) => {
      const price = priceOf(L, p.id);
      return `<li class="${p.id === cid ? 'me' : ''}"><span class="nm">${p.id === cid ? '★ ' : ''}${esc(shortName(p.name))}${p.role === 'WK' ? ' †' : ''}</span><span class="rl r-${p.role}">${p.role === 'AR' ? 'ALL' : p.role}</span><span class="tp">${esc(p.id === cid ? 'Career' : p.team)}${price != null ? ` · ${cr(price)}` : ''}</span><b>${playerRating(p)}</b></li>`;
    };
    this.ui.modal(`<h3>${esc(t.name)}</h3><div class="cb"><div class="xis sq" style="grid-template-columns:minmax(0,1fr)">
      <div class="xi" style="--c1:${t.c1};--c2:${t.c2}"><div class="xh">${badge(t)}<b>Playing XI</b><span>batting order</span></div><ol>${t.players.map(row).join('')}</ol></div>
      ${t.bench && t.bench.length ? `<div class="xi" style="--c1:#55607a"><div class="xh"><b>Bench</b></div><ol>${t.bench.map(row).join('')}</ol></div>` : ''}
      </div><p class="note">The strongest XI with a keeper and five bowlers is picked automatically.</p></div>
      <div class="cf"><button class="btn pri" data-act="close">Close</button></div>`, { close: () => this.ui.closeModal() }, true);
  },

  // ---------------------------------------------------------------- matches
  playLeagueFixture() {
    const L = loadLeague();
    if (!L) return this.leagueSetup();
    leagueSimPending(L);
    const f = nextLeagueFixture(L);
    if (!f) return this.leagueHub();
    restoreSides(L);
    const T = teamByCode;
    const teams = f.a === L.user ? [T(f.a), T(f.b)] : [T(f.b), T(f.a)];
    this.startMatch({
      teams, overs: L.overs, userTeam: 0, difficulty: L.diff || this.s.difficulty, pitch: pick(['balanced', 'balanced', 'green', 'dusty', 'flat']),
      time: f.stage === 'final' ? 'night' : pick(['day', 'night', 'sunset', 'night']), mode: 'league', fixtureId: f.id, superOver: true,
      career: L.career ? L.career.player.id : null,
    });
  },
  // called once when a league match finishes; returns the career summary (if any)
  leagueRecord(m) {
    const L = loadLeague();
    if (!L) return null;
    restoreSides(L);
    const f = L.fixtures.find((x) => x.id === m.cfg.fixtureId);
    if (!f || f.res) return null;
    f.res = fixtureResult(m, f.a, f.b);
    let summary = null;
    if (L.career) {
      const { xp, line } = careerMatchXP(L, m);
      const ups = addCareerXP(L, xp, line);
      summary = { xp: Math.round(xp), line, ups, level: L.career.level };
    }
    leagueAdvance(L);
    leagueSimPending(L);
    if (L.stage === 'done') leagueFinishSeason(L);
    saveLeague(L);
    return summary;
  },

  // ---------------------------------------------------------------- career match flow
  // In career mode you play only the balls your player faces or bowls; everything else is simulated here.
  careerSim() {
    const m = this.match, cid = m && m.cfg.career;
    if (!cid || m.result || this.state === 'result') return false;
    const U = m.cfg.userTeam;
    const involved = () => { const i = m.inn; return i.batIdx === U ? i.batters[i.striker].p.id === cid : !!(i.bowler && i.bowler.id === cid); };
    if (involved()) return false;
    const inn0 = m.inn, before = { runs: inn0.runs, wkts: inn0.wkts, balls: inn0.balls };
    const meIn = (i) => i.batters.find((b) => b.p.id === cid);
    const wasIn = !!(meIn(inn0) && meIn(inn0).in && !meIn(inn0).out);
    let ev = null, n = 0;
    while (n < 3000) {
      const i = m.inn;
      if (!i.bowler) { m.setBowler(m.aiPickBowler(i)); if (involved()) break; }
      ev = m.apply(simBall(m)); n++;
      if (ev.matchDone || ev.inningsDone || ev.superOver || ev.soTie) break;
      if (involved()) break;
    }
    if (!n) return false;
    const inn = m.inn;
    this.hud.update(m);
    this.resolving = true; this.play.phase = 'idle';
    const score = `${inn.bat.code} ${inn.runs}/${inn.wkts} (${fmtOvers(inn.balls)} ov)`;
    const me = meIn(inn), p = playerById(cid) || { name: 'You' };
    let msg;
    if (inn.batIdx === U) {
      const dr = inn.runs - before.runs, db = inn.balls - before.balls, dw = inn.wkts - before.wkts;
      const pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
      if (me && me.out && wasIn) msg = `${shortName(p.name)} ${me.out.kind === 'runout' ? 'run out at the other end' : 'is out'} · ${score}`;
      else if (me && me.in && !me.out && !wasIn) msg = `You're in: ${p.name} at No. ${me.order} · ${score}`;
      else msg = `At the other end: ${pl(dr, 'run')} off ${pl(db, 'ball')}${dw ? `, ${pl(dw, 'wicket')}` : ''} · ${score}`;
    } else {
      const ov = (inn.balls - before.balls) / 6;
      msg = involved() ? `${shortName(p.name)} to bowl · ${score}` : `${ov >= 1 ? `${fmtOvers(inn.balls - before.balls)} overs simulated` : 'Simulated'} · ${score}`;
    }
    if (ev && ev.matchDone) { this.clearSave(); this.endMatch(); return true; }
    this.saveMatch();
    if (ev && ev.superOver) { this.superOverIntro(false); return true; }
    if (ev && ev.soTie) { this.superOverIntro(true); return true; }
    if (ev && ev.inningsDone) { this.ui.toast(`Innings over · ${score}`, 1800); this.inningsBreak(); return true; }
    this.ui.toast(msg, 2200);
    const id = this.flow;
    this.wait(0.9, true).then(() => { if (id === this.flow) this.beginOver(); });
    return true;
  },
};
