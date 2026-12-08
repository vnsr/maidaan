// DOM helpers, screens, modals and the in-match HUD.
import { esc, fmtOvers, sr, econ, shortName, surname, clamp } from '../core/util.js';
import { TEAMS } from '../data/teams.js';

export class UI {
  constructor(root) {
    this.root = root;
    root.innerHTML = '<div id="hud" class="hud hide"></div><div id="fx"></div><div id="scr"></div><div id="modal"></div>';
    this.hudEl = root.querySelector('#hud');
    this.fx = root.querySelector('#fx');
    this.scrEl = root.querySelector('#scr');
    this.modalEl = root.querySelector('#modal');
  }
  bind(el, acts) {
    el.querySelectorAll('[data-act]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const fn = acts[b.dataset.act];
        if (fn) fn(b.dataset.arg, b, e);
      });
    });
  }
  show(html, acts = {}, cls = '') {
    this.scrEl.innerHTML = `<div class="scr ${cls}">${html}</div>`;
    this.bind(this.scrEl, acts);
    return this.scrEl.firstElementChild;
  }
  raw(html, acts = {}) { this.scrEl.innerHTML = html; this.bind(this.scrEl, acts); return this.scrEl.firstElementChild; }
  clear() { this.scrEl.innerHTML = ''; }
  modal(html, acts = {}, wide = false) {
    this.modalEl.innerHTML = `<div class="modal"><div class="card ${wide ? 'wide' : ''}">${html}</div></div>`;
    this.bind(this.modalEl, acts);
    return this.modalEl.querySelector('.card');
  }
  closeModal() { this.modalEl.innerHTML = ''; }
  get modalOpen() { return !!this.modalEl.firstChild; }
  banner(text, sub = '', bg = '') {
    const d = document.createElement('div');
    d.className = 'banner';
    d.innerHTML = `<div style="${bg ? `--bg:${bg}` : ''}">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    this.fx.appendChild(d);
    setTimeout(() => d.remove(), 2300);
  }
  timing(cls) {
    const map = { perfect: ['Perfect', '#2fd47a'], good: ['Good', '#9be15d'], early: ['Early', '#ffd23f'], late: ['Late', '#ffd23f'], tooEarly: ['Too early', '#ff4b55'], tooLate: ['Too late', '#ff4b55'] };
    const [t, c] = map[cls] || ['', '#fff'];
    if (!t) return;
    const d = document.createElement('div');
    d.className = 'timing'; d.style.color = c; d.textContent = t;
    this.fx.appendChild(d);
    setTimeout(() => d.remove(), 950);
  }
  toast(text, ms = 1600) {
    const d = document.createElement('div');
    d.className = 'toast'; d.textContent = text;
    this.fx.appendChild(d);
    setTimeout(() => d.remove(), ms);
  }
}

// ---------- reusable bits ----------
export const badge = (t) => `<span class="badge" style="--c1:${t.c1};--c2:${t.c2}">${esc(t.code)}</span>`;
export function seg(name, options, value) {
  return `<div class="seg" data-seg="${name}">${options.map(([v, l]) => `<button class="${String(v) === String(value) ? 'on' : ''}" data-act="seg" data-arg="${name}:${v}">${esc(l)}</button>`).join('')}</div>`;
}
export function teamCard(t, who, side) {
  const st = (k, v) => `<div class="stat"><span>${k}</span><div class="bar"><i style="width:${clamp((v - 55) * 2.5, 6, 100)}%"></i></div><b>${v}</b></div>`;
  return `<div class="tcard" style="--c1:${t.c1};--c2:${t.c2}">
    <div class="who">${esc(who)}</div>
    <div class="nm">${esc(t.name)}</div>
    <div class="row">
      <button class="arrow" data-act="team" data-arg="${side}:-1" aria-label="Previous team">‹</button>
      <div class="stats">${st('BAT', t.batR)}${st('BOWL', t.bowlR)}${st('OVR', t.ovr)}</div>
      <button class="arrow" data-act="team" data-arg="${side}:1" aria-label="Next team">›</button>
    </div></div>`;
}

export function dismissal(o) {
  if (!o) return 'not out';
  const bw = o.bowler ? surname(o.bowler.name) : '';
  const fd = o.fielder ? surname(o.fielder.name) : '';
  switch (o.kind) {
    case 'bowled': return `b ${bw}`;
    case 'lbw': return `lbw b ${bw}`;
    case 'caught': return o.cb ? `c &amp; b ${bw}` : `c ${o.keeper ? '†' : ''}${fd} b ${bw}`;
    case 'stumped': return `st †${fd} b ${bw}`;
    case 'runout': return `run out${fd ? ` (${fd})` : ''}`;
    case 'earlier': return 'out earlier';
    default: return o.kind;
  }
}

export function scorecardHTML(m, idx) {
  const inn = m.innings[idx];
  if (!inn) return '<p>Yet to bat.</p>';
  const rows = inn.batters.filter((b) => b.in || b.out).sort((a, b) => (a.order || 99) - (b.order || 99)).map((b) => `<tr><td>${esc(shortName(b.p.name))}${b.p.role === 'WK' ? ' †' : ''}<small>${dismissal(b.out)}</small></td><td><b>${b.runs}</b></td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td><td>${sr(b.runs, b.balls)}</td></tr>`).join('');
  const yet = inn.batters.filter((b) => !b.in && !b.out).map((b) => shortName(b.p.name)).join(', ');
  const ex = inn.extras, exT = ex.wd + ex.nb + ex.b + ex.lb;
  const bowl = [...inn.bowlers.values()].filter((s) => s.balls || s.runs).map((s) => `<tr><td>${esc(shortName(s.p.name))}</td><td>${fmtOvers(s.balls)}</td><td>${s.maidens}</td><td>${s.runs}</td><td><b>${s.wkts}</b></td><td>${econ(s.runs, s.balls)}</td></tr>`).join('');
  const fow = inn.fow.map((f) => `${f.runs}-${f.wkts} (${surname(f.p.name)}, ${fmtOvers(f.balls)})`).join(' · ');
  return `<table class="sc"><thead><tr><th>${esc(inn.bat.name)}</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>${rows}
    <tr><td>Extras<small>wd ${ex.wd}, nb ${ex.nb}, b ${ex.b}, lb ${ex.lb}</small></td><td>${exT}</td><td colspan="4"></td></tr>
    <tr class="tot"><td>Total</td><td>${inn.runs}/${inn.wkts}</td><td colspan="4">(${fmtOvers(inn.balls)} ov)</td></tr></tbody></table>
    ${yet ? `<p>Did not bat: ${esc(yet)}</p>` : ''}${fow ? `<p>Fall of wickets: ${esc(fow)}</p>` : ''}
    <table class="sc" style="margin-top:10px"><thead><tr><th>${esc(inn.bowl.name)} bowling</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>${bowl}</tbody></table>`;
}

export function wagonSVG(inn) {
  const s = 100 / 72;
  const lines = (inn ? inn.wagon : []).map((w) => {
    const x = 100 + -w.x * s, y = 100 - (w.z + 10) * s * 0.92;
    const c = w.runs === 6 ? '#b388ff' : w.runs === 4 ? '#4f9bff' : '#e8eefc';
    return `<line x1="100" y1="${100 + 10 * s * 0.92}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${c}" stroke-width="${w.runs >= 4 ? 1.8 : 1}" stroke-linecap="round" opacity=".9"/>`;
  }).join('');
  return `<svg class="wagon" viewBox="0 0 200 200" role="img" aria-label="Wagon wheel"><ellipse cx="100" cy="100" rx="${62 * s}" ry="${68 * s}" fill="#1b5e2a" stroke="#e8eefc" stroke-opacity=".5"/><ellipse cx="100" cy="100" rx="38" ry="44" fill="none" stroke="#fff" stroke-opacity=".25" stroke-dasharray="3 3"/><rect x="97" y="86" width="6" height="28" fill="#c8b386"/>${lines}</svg>`;
}

// ---------------- match charts (Manhattan + worm) ----------------
// Two innings, validated pair on the dark panel surface: blue then orange. Text stays in text inks.
const SER = ['#338ced', '#e76624'];
const SURF = '#0f1f45';
function overSeries(inn) {
  const ov = inn.overHist.map((o) => ({ runs: o.runs, w: o.balls.filter((b) => b.w).length }));
  if (inn.thisOver.length) ov.push({ runs: inn.thisOver.reduce((a, b) => a + b.runs, 0), w: inn.thisOver.filter((b) => b.w).length, part: true });
  return ov;
}
function niceStep(max, ticks = 4) {
  const raw = max / ticks, p = 10 ** Math.floor(Math.log10(raw || 1)), n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function chartInnings(m) {
  const ins = m.innings.filter((i) => !i.so);
  return m.cfg.test && ins.length > 2 ? ins.slice(2, 4) : ins.slice(0, 2); // Tests: second innings pair once it starts
}
function legendHTML(inns) {
  return `<div class="clg">${inns.map((inn, i) => `<span><i style="background:${SER[i]}"></i>${esc(inn.bat.code)} ${inn.runs}/${inn.wkts}</span>`).join('')}<span><i class="wk"></i>wicket</span></div>`;
}
export function manhattanSVG(m) {
  const inns = chartInnings(m);
  const data = inns.map(overSeries);
  const n = Math.max(1, ...data.map((d) => d.length), m.cfg.overs < 1000 ? Math.min(m.cfg.overs, 50) : 1);
  const maxR = Math.max(12, ...data.flat().map((o) => o.runs));
  const step = niceStep(maxR), top = Math.ceil(maxR / step) * step;
  const X0 = 26, X1 = 314, Y0 = 136, Y1 = 12, gw = (X1 - X0) / n;
  const gap = gw > 10 ? 2 : 1;
  const bw = Math.max(1.2, (gw - gap * (inns.length + 1)) / Math.max(1, inns.length));
  const y = (v) => Y0 - ((Y0 - Y1) * v) / top;
  let g = '';
  for (let v = 0; v <= top; v += step) g += `<line x1="${X0}" x2="${X1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#fff" stroke-opacity="${v ? 0.08 : 0.3}"/><text x="${X0 - 5}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${v}</text>`;
  const lblEvery = n <= 10 ? 1 : n <= 20 ? 5 : 10;
  for (let o = 1; o <= n; o++) if (o % lblEvery === 0 || o === 1) g += `<text x="${(X0 + gw * (o - 0.5)).toFixed(1)}" y="${Y0 + 13}" text-anchor="middle" class="ax">${o}</text>`;
  let bars = '';
  data.forEach((d, k) => d.forEach((o, i) => {
    const x = X0 + gw * i + gap + k * (bw + gap);
    const h = Math.max(0.0001, Y0 - y(o.runs));
    const r = Math.min(4, bw / 2, h);
    const yt = Y0 - h;
    // rounded data-end only (top), square at the baseline
    bars += `<path d="M${x.toFixed(1)} ${Y0} V${(yt + r).toFixed(1)} Q${x.toFixed(1)} ${yt.toFixed(1)} ${(x + r).toFixed(1)} ${yt.toFixed(1)} H${(x + bw - r).toFixed(1)} Q${(x + bw).toFixed(1)} ${yt.toFixed(1)} ${(x + bw).toFixed(1)} ${(yt + r).toFixed(1)} V${Y0} Z" fill="${SER[k]}"><title>${esc(inns[k].bat.code)} over ${i + 1}: ${o.runs} run${o.runs === 1 ? '' : 's'}${o.w ? `, ${o.w} wicket${o.w > 1 ? 's' : ''}` : ''}</title></path>`;
    for (let w = 0; w < o.w; w++) bars += `<circle cx="${(x + bw / 2).toFixed(1)}" cy="${(yt - 5 - w * 8).toFixed(1)}" r="3.4" fill="#fff" stroke="${SURF}" stroke-width="2"/>`;
  }));
  return `${legendHTML(inns)}<svg class="chart" viewBox="0 0 320 152" role="img" aria-label="Runs per over (Manhattan)">${g}${bars}</svg><div class="cap">Runs per over · white dots are wickets</div>`;
}
export function wormSVG(m) {
  const inns = chartInnings(m);
  const data = inns.map(overSeries);
  const n = Math.max(1, ...data.map((d) => d.length), m.cfg.overs < 1000 ? Math.min(m.cfg.overs, 50) : 1);
  const cum = data.map((d) => { let c = 0; return [{ o: 0, c: 0, w: 0 }, ...d.map((o, i) => ({ o: i + 1, c: (c += o.runs), w: o.w }))]; });
  const maxC = Math.max(10, ...cum.flat().map((p) => p.c), inns[1] && inns[1].target ? inns[1].target : 0);
  const step = niceStep(maxC), top = Math.ceil(maxC / step) * step;
  const X0 = 30, X1 = 262, Y0 = 136, Y1 = 12;
  const x = (o) => X0 + ((X1 - X0) * o) / n, y = (v) => Y0 - ((Y0 - Y1) * v) / top;
  let g = '';
  for (let v = 0; v <= top; v += step) g += `<line x1="${X0}" x2="${X1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#fff" stroke-opacity="${v ? 0.08 : 0.3}"/><text x="${X0 - 5}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end" class="ax">${v}</text>`;
  const lblEvery = n <= 10 ? 2 : n <= 20 ? 5 : 10;
  for (let o = 0; o <= n; o += lblEvery) g += `<text x="${x(o).toFixed(1)}" y="${Y0 + 13}" text-anchor="middle" class="ax">${o}</text>`;
  let lines = '', marks = '', labels = '';
  cum.forEach((pts, k) => {
    lines += `<polyline points="${pts.map((p) => `${x(p.o).toFixed(1)},${y(p.c).toFixed(1)}`).join(' ')}" fill="none" stroke="${SER[k]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    pts.forEach((p) => {
      if (p.o > 0) marks += `<circle cx="${x(p.o).toFixed(1)}" cy="${y(p.c).toFixed(1)}" r="9" fill="transparent"><title>${esc(inns[k].bat.code)} after ${p.o} over${p.o === 1 ? '' : 's'}: ${p.c}</title></circle>`;
      if (p.w) marks += `<circle cx="${x(p.o).toFixed(1)}" cy="${y(p.c).toFixed(1)}" r="4" fill="#fff" stroke="${SURF}" stroke-width="2"><title>${p.w} wicket${p.w > 1 ? 's' : ''} in over ${p.o}</title></circle>`;
    });
    const last = pts[pts.length - 1];
    labels += `<text x="${(x(last.o) + 5).toFixed(1)}" y="${(y(last.c) + 4 + (k && cum[0] && Math.abs(y(cum[0][cum[0].length - 1].c) - y(last.c)) < 11 ? 11 : 0)).toFixed(1)}" class="lbl">${esc(inns[k].bat.code)} ${last.c}</text>`;
  });
  return `${legendHTML(inns)}<svg class="chart" viewBox="0 0 320 152" role="img" aria-label="Cumulative runs by over (worm)">${g}${lines}${marks}${labels}</svg><div class="cap">Total runs by over · white dots are wickets</div>`;
}
// tabbed chart panel: wagon wheel / Manhattan / worm
export function chartPanel(m, inn, which = 'wagon') {
  const tabs = [['wagon', 'Wagon wheel'], ['man', 'Manhattan'], ['worm', 'Worm']];
  const body = which === 'man' ? manhattanSVG(m) : which === 'worm' ? wormSVG(m) : wagonSVG(inn);
  return `<div class="charts"><div class="ctabs">${tabs.map(([k, l]) => `<button class="${k === which ? 'on' : ''}" data-act="chart" data-arg="${k}">${l}</button>`).join('')}</div><div class="cv">${body}</div></div>`;
}

// ---------------- HUD ----------------
const TZONES = [['#e5484d', 12.5], ['#f5a524', 27.5], ['#7ee08a', 38.75], ['#21d07a', 61.25], ['#7ee08a', 72.5], ['#f5a524', 87.5], ['#e5484d', 100]];
const TLABEL = { perfect: ['Perfect', '#21d07a'], good: ['Good', '#9be15d'], early: ['Early', '#ffd23f'], late: ['Late', '#ffd23f'], tooEarly: ['Too early', '#ff5d64'], tooLate: ['Too late', '#ff5d64'] };
// special-shot sectors by field angle (deg, + = off side)
export const SPECIAL_SECTORS = [
  ['scoop', 152, 208, 'Scoop', '#b388ff'], ['ramp', 118, 152, 'Ramp', '#2bd2ff'], ['reverse', 62, 118, 'Reverse', '#ff8a3d'],
  ['insideOut', 16, 62, 'In-out', '#ffd23f'], ['helicopter', -62, 16, 'Heli', '#ff1fb4'], ['leg', -115, -62, '', '#ff5d64'], ['paddle', -152, -115, 'Paddle', '#2fd47a'],
];

export class Hud {
  constructor(ui, game) {
    this.ui = ui; this.g = game;
    const el = ui.hudEl;
    el.innerHTML = `
      <div class="tl"><div class="bug live" data-act="card"></div><div class="ticker hide"></div><div class="tut hide"></div></div>
      <div class="tr"><div class="trow"><div class="over"></div><button class="icon live" data-act="pause" aria-label="Pause">II</button></div>
        <div class="radar hide live" data-act="radar" aria-label="Field placements"></div><div class="speed hide"></div></div>
      <div class="lctrl"><div class="hint hide"></div><div class="lbtns"></div></div>
      <div class="chips live hide"></div>
      <div class="meter hide"><span></span><div class="mlab"><s style="left:72%">perfect</s><s style="left:97.5%">no ball</s></div><i></i></div>
      <div class="tbar hide"></div>
      <div class="ctrl"></div>
      <div class="replay hide"><span class="tag">REPLAY</span><button class="btn live" data-act="skipReplay">Skip</button></div>
      <div class="hawk hide"></div>
      <div class="review hide"></div>`;
    this.q = (s) => el.querySelector(s);
    this.bugEl = this.q('.bug'); this.overEl = this.q('.over'); this.radarEl = this.q('.radar');
    this.speedEl = this.q('.speed'); this.tickEl = this.q('.ticker'); this.hintEl = this.q('.hint'); this.lbtnEl = this.q('.lbtns');
    this.chipsEl = this.q('.chips'); this.meterEl = this.q('.meter'); this.ctrlEl = this.q('.ctrl'); this.tbarEl = this.q('.tbar');
    this.replayEl = this.q('.replay'); this.hawkEl = this.q('.hawk'); this.reviewEl = this.q('.review');
    this.tutEl = this.q('.tut');
    this.isFocus = false; this.radarBig = false;
    ui.bind(el, {
      pause: () => game.pause(), card: () => game.showScorecard(), skipReplay: () => game.skipReplay(),
      radar: (a, el, e) => {
        if (this.lastRadar && this.lastRadar.editable) { if (e && e.target && e.target.closest && e.target.closest('[data-done]')) game.endFieldEdit(); return; }
        this.radarBig = !this.radarBig; this.radarEl.classList.toggle('big', this.radarBig); if (this.lastRadar) this.radar(this.lastRadar);
      },
    });
    // dragging fielders in the field editor
    const svgPt = (e) => {
      const svg = this.radarEl.querySelector('svg'); if (!svg) return null;
      const m = svg.getScreenCTM(); if (!m) return null;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      const d = this.lastRadar;
      return { x: p.x * d.R.x + p.y * d.F.x, z: p.x * d.R.z + p.y * d.F.z };
    };
    this.radarEl.addEventListener('pointerdown', (e) => {
      const c = e.target.closest && e.target.closest('[data-i]');
      if (!c || !this.lastRadar || !this.lastRadar.editable) return;
      e.preventDefault(); e.stopPropagation();
      this.dragI = +c.dataset.i; try { this.radarEl.setPointerCapture(e.pointerId); } catch (er) { /* */ }
    });
    this.radarEl.addEventListener('pointermove', (e) => {
      if (this.dragI == null) return;
      const w = svgPt(e); if (w) game.onFieldDrag(this.dragI, w.x, w.z, false);
    });
    const up = (e) => { if (this.dragI == null) return; const w = svgPt(e); if (w) game.onFieldDrag(this.dragI, w.x, w.z, true); this.dragI = null; };
    this.radarEl.addEventListener('pointerup', up); this.radarEl.addEventListener('pointercancel', () => { this.dragI = null; });
  }
  show(v) { this.ui.hudEl.classList.toggle('hide', !v); }
  setBig(on) { this.radarBig = on; this.radarEl.classList.toggle('big', on); if (this.lastRadar) this.radar(this.lastRadar); }
  inplay(on) { if (on !== this._inplay) { this._inplay = on; this.ui.hudEl.classList.toggle('inplay', on); } }
  focus(on) {
    if (on === this.isFocus) return;
    this.isFocus = on;
    this.ui.hudEl.classList.toggle('focus', on);
    if (on) { this.tickEl.classList.add('hide'); if (this.radarBig) { this.radarBig = false; this.radarEl.classList.remove('big'); } }
  }
  update(m) {
    const inn = m.inn; if (!inn) return;
    const t = inn.bat;
    const s = inn.batters[inn.striker], n = inn.batters[inn.nonStriker];
    const bs = inn.bowler ? inn.bowlers.get(inn.bowler.id) : null;
    const bat = (b, on) => b ? `<span class="${on ? 'on' : ''}">${esc(surname(b.p.name))}</span><span class="r">${b.runs}${b.out ? '' : '*'} <small>(${b.balls})</small></span>` : '';
    const nets = m.cfg.nets;
    let need = '';
    if (m.cfg.test) {
      const day = m.testDay(), lead = m.lead(inn);
      if (inn.target != null) {
        const nd = inn.target - inn.runs;
        need = nd > 0 ? `<div class="need">Need <b>${nd}</b> to win<span>${fmtOvers(m.ballsLeftMatch())} ov left · day ${day}</span></div>` : `<div class="need">Target <b>${inn.target}</b> reached</div>`;
      } else {
        const lt = lead == null ? `Day <b>${day}</b>` : lead > 0 ? `Lead by <b>${lead}</b>` : lead < 0 ? `Trail by <b>${-lead}</b>` : '<b>Scores level</b>';
        need = `<div class="need ${lead == null || lead >= 0 ? 'dim' : ''}">${lt}<span>${lead == null ? '' : `Day ${day} · `}${fmtOvers(m.ballsLeftToday())} ov left today</span></div>`;
      }
    } else if (inn.target != null && !nets) {
      const nd = inn.target - inn.runs, bl = m.ballsLeft(inn);
      need = nd > 0 ? `<div class="need">Need <b>${nd}</b> off <b>${bl}</b><span>RRR ${m.rrr(inn).toFixed(1)}</span></div>` : `<div class="need">Target <b>${inn.target}</b> reached</div>`;
    } else if (!nets && inn.balls >= 6) {
      need = `<div class="need dim">CRR <b>${m.crr(inn).toFixed(2)}</b>${m.innings.length === 1 ? `<span>Proj. ${Math.round(inn.runs + m.crr(inn) * m.ballsLeft(inn) / 6)}</span>` : ''}</div>`;
    }
    this.bugEl.innerHTML = `<div class="top" style="--c1:${t.c1};--c2:${t.c2}"><div class="tm">${esc(t.code)}</div><div class="sc"><b>${inn.runs}/${nets ? inn.netsOuts || 0 : inn.wkts}</b><span>${nets ? `${inn.balls} balls` : `${fmtOvers(inn.balls)}`}</span>${inn.freeHit ? '<em>FREE HIT</em>' : m.isPowerplay(inn) && !nets ? '<em>P</em>' : ''}</div></div>
      ${need}
      <div class="pl">${bat(s, true)}${nets ? '' : bat(n, false)}</div>
      ${bs ? `<div class="bw"><span>${esc(surname(inn.bowler.name))}</span><span>${bs.wkts}-${bs.runs} (${fmtOvers(bs.balls)})</span></div>` : ''}`;
    const balls = inn.thisOver.map((b) => `<i class="${b.w ? 'w' : b.b === 6 ? 'b6' : b.b === 4 ? 'b4' : /wd|nb/.test(b.code) ? 'x' : ''}">${esc(b.code)}</i>`).join('');
    this.overEl.innerHTML = balls; this.overEl.classList.toggle('hide', !balls);
  }
  speed(kmh, label) {
    this.speedEl.classList.remove('hide');
    this.speedEl.innerHTML = `${esc(label)} · <b>${kmh}</b> km/h`;
  }
  ticker(text) {
    this.tickEl.classList.remove('hide'); this.tickEl.textContent = text;
    clearTimeout(this._tt); this._tt = setTimeout(() => this.tickEl.classList.add('hide'), 5200);
  }
  tutorial(step, n, text, acts) {
    if (step == null) { this.tutEl.classList.add('hide'); this.tutEl.innerHTML = ''; return; }
    this.tutEl.classList.remove('hide');
    this.tutEl.innerHTML = `<div class="tt"><b>Tutorial · ${step + 1}/${n}</b><button class="live" data-act="skipTut">Skip</button></div><p>${text}</p><div class="dots">${Array.from({ length: n }, (_, i) => `<i class="${i < step ? 'done' : i === step ? 'on' : ''}"></i>`).join('')}</div>`;
    this.ui.bind(this.tutEl, acts);
  }
  hint(html) { if (!html) this.hintEl.classList.add('hide'); else { this.hintEl.classList.remove('hide'); this.hintEl.innerHTML = html; } }
  controls(html, acts) { this.ctrlEl.innerHTML = html; this.ui.bind(this.ctrlEl, acts); this.ctrlEl.querySelectorAll('button').forEach((b) => b.classList.add('live')); }
  leftButtons(html, acts) { this.lbtnEl.innerHTML = html || ''; if (html) { this.ui.bind(this.lbtnEl, acts); this.lbtnEl.querySelectorAll('button').forEach((b) => b.classList.add('live')); } }
  chips(list, sel, acts) {
    if (!list) { this.chipsEl.classList.add('hide'); return; }
    this.chipsEl.classList.remove('hide');
    this.chipsEl.innerHTML = list.map((c, i) => `<button class="chip ${c.key === sel ? 'on' : ''}" data-act="chip" data-arg="${c.key}"><span class="kbd" style="margin-right:6px">${i + 1}</span>${esc(c.label)}</button>`).join('');
    this.ui.bind(this.chipsEl, acts);
  }
  meter(v, label, done) {
    if (v === null) { this.meterEl.classList.add('hide'); return; }
    this.meterEl.classList.remove('hide');
    this.meterEl.classList.toggle('done', !!done);
    this.meterEl.querySelector('i').style.left = `${clamp(v, 0, 1) * 100}%`;
    const sp = this.meterEl.querySelector('span');
    const txt = label || 'Tap in the green to release';
    if (sp.textContent !== txt) sp.textContent = txt;
  }
  // after-shot timing read-out. e = error in game seconds (+ late), w = window scale, slow = slow-motion factor
  timingBar(cls, e, w, slow) {
    const half = 0.2 * w;
    const x = clamp(50 + (50 * e) / half, 2.5, 97.5);
    let prev = 0;
    const grad = TZONES.map(([c, to]) => { const seg = `${c} ${prev}% ${to}%`; prev = to; return seg; }).join(',');
    const [label, col] = TLABEL[cls] || ['', '#fff'];
    const ms = Math.round(Math.abs(e) / (slow || 1) * 1000);
    const side = cls === 'perfect' ? `${ms} ms ${e < 0 ? 'early' : 'late'}` : cls === 'tooEarly' || cls === 'tooLate' ? 'missed the window' : `${ms} ms ${e < 0 ? 'early' : 'late'}`;
    this.tbarEl.innerHTML = `<div class="tt"><b style="color:${col}">${esc(label)}</b><span>${esc(side)}</span></div><div class="tz" style="background:linear-gradient(90deg,${grad})"><i style="left:${x.toFixed(1)}%"></i></div><div class="tl2"><span>early</span><span>late</span></div>`;
    this.tbarEl.classList.remove('hide');
    this.tbarEl.classList.remove('out'); void this.tbarEl.offsetWidth; this.tbarEl.classList.add('in');
    clearTimeout(this._tb); this._tb = setTimeout(() => this.tbarEl.classList.add('hide'), 1900);
  }
  // field map, oriented like the batting camera. d = { fielders:[{x,z,deep,wk,key}], bat:{x,z}, ball, R, F, offSign, special, spin }
  radar(d) {
    this.lastRadar = d;
    if (!d) { this.radarEl.classList.add('hide'); return; }
    this.radarEl.classList.remove('hide');
    const U = (x, z) => (x * d.R.x + z * d.R.z), Vv = (x, z) => (x * d.F.x + z * d.F.z);
    const big = this.radarBig;
    const sv = (d.F.z > 0 ? 1 : -1);
    const cz = 10.06 * sv;
    const circle = `M -27.43 ${-cz} A 27.43 27.43 0 0 ${sv > 0 ? 1 : 0} 27.43 ${-cz} L 27.43 ${cz} A 27.43 27.43 0 0 ${sv > 0 ? 1 : 0} -27.43 ${cz} Z`;
    let sectors = '';
    if (d.special) {
      const bu = U(d.bat.x, d.bat.z), bv = Vv(d.bat.x, d.bat.z);
      const P = (th, r) => { const a = th * Math.PI / 180; const wx = d.offSign * Math.sin(a), wz = Math.cos(a); return [bu + U(wx, wz) * r, bv + Vv(wx, wz) * r]; };
      for (const [k, a0, a1, lab0, col] of SPECIAL_SECTORS) {
        const lab = k === 'leg' ? (d.spin ? 'Slog sweep' : '') : lab0;
        const col2 = k === 'leg' && !d.spin ? '#ff1fb4' : col;
        const RR = 58;
        const [x0, y0] = P(a0, RR), [x1, y1] = P(a1, RR), [lx, ly] = P((a0 + a1) / 2, 34);
        sectors += `<path d="M ${bu.toFixed(1)} ${bv.toFixed(1)} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${RR} ${RR} 0 0 ${sweepFlag(d, a0, a1)} ${x1.toFixed(1)} ${y1.toFixed(1)} Z" fill="${col2}" fill-opacity=".42" stroke="${col2}" stroke-width="1"/>`;
        if (big && lab) sectors += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="#fff" font-size="7.5" font-weight="800" text-anchor="middle" dominant-baseline="middle" paint-order="stroke" stroke="#000" stroke-width="2.2">${esc(lab)}</text>`;
      }
    }
    const fl = d.fielders.map((f) => {
      const u = U(f.x, f.z), v = Vv(f.x, f.z);
      const c = f.wk ? '#2bd2ff' : f.deep ? '#ffd23f' : '#ffffff';
      const lab = big && f.label && !d.special ? `<text x="${u.toFixed(1)}" y="${(v + 7.5).toFixed(1)}" fill="#e8eefc" font-size="5" text-anchor="middle" paint-order="stroke" stroke="#000" stroke-width="1.6">${esc(f.label)}</text>` : '';
      const hit = d.editable && f.edit ? `<circle data-i="${f.idx}" cx="${u.toFixed(1)}" cy="${v.toFixed(1)}" r="9" fill="transparent" style="cursor:grab"/>` : '';
      return `<circle cx="${u.toFixed(1)}" cy="${v.toFixed(1)}" r="${big ? (d.editable && f.edit ? 4.2 : 3.4) : 5.2}" fill="${c}" stroke="${d.editable && f.edit ? '#2bd2ff' : '#000'}" stroke-width="1.2"/>${lab}${hit}`;
    }).join('');
    const bu = U(d.bat.x, d.bat.z), bv = Vv(d.bat.x, d.bat.z);
    const ball = d.ball ? `<circle cx="${U(d.ball.x, d.ball.z).toFixed(1)}" cy="${Vv(d.ball.x, d.ball.z).toFixed(1)}" r="${big ? 2.6 : 3.4}" fill="#ff3b3b" stroke="#fff" stroke-width="1"/>` : '';
    this.radarEl.innerHTML = `<svg viewBox="-70 -70 140 140" role="img" aria-label="Field placements"><defs><clipPath id="rclip"><ellipse cx="0" cy="0" rx="${Math.abs(d.R.x) > 0.5 ? 62 : 68}" ry="${Math.abs(d.R.x) > 0.5 ? 68 : 62}"/></clipPath></defs>
      <ellipse cx="0" cy="0" rx="${Math.abs(d.R.x) > 0.5 ? 62 : 68}" ry="${Math.abs(d.R.x) > 0.5 ? 68 : 62}" fill="#1c6b2f" fill-opacity=".8" stroke="#fff" stroke-opacity=".8" stroke-width="1.5"/>
      <path d="${circle}" fill="#2a8a3e" fill-opacity=".45" stroke="#fff" stroke-opacity=".6" stroke-width="1.2" stroke-dasharray="4 3"/>
      <rect x="-1.8" y="-11" width="3.6" height="22" fill="#d8c08a"/>
      <g clip-path="url(#rclip)">${sectors}</g>${fl}
      <circle cx="${bu.toFixed(1)}" cy="${bv.toFixed(1)}" r="${big ? 3 : 4.5}" fill="#ff1fb4" stroke="#fff" stroke-width="1.4"/>${ball}</svg>${d.editable ? `<small>Drag fielders · gold = outside the circle (max ${d.maxOut}) <button class="done" data-done="1">Done</button></small>` : big ? `<small>${d.special ? 'Swipe toward a zone · ' : ''}gold = boundary riders · tap to close</small>` : ''}`;
  }
  replayTag(v) { this.replayEl.classList.toggle('hide', !v); }
  hawk(rows, title) {
    if (!rows) { this.hawkEl.classList.add('hide'); this.hawkEl.innerHTML = ''; return; }
    this.hawkEl.classList.remove('hide');
    this.hawkEl.innerHTML = `<h4>${esc(title || 'DRS')}</h4>` + rows.map(([k, v, c], i) => `<div style="animation-delay:${i * 0.6}s"><span>${esc(k)}</span><em class="${c}">${esc(v)}</em></div>`).join('');
  }
  review(text, acts) {
    if (!text) { this.reviewEl.classList.add('hide'); this.reviewEl.innerHTML = ''; return; }
    this.reviewEl.classList.remove('hide');
    this.reviewEl.innerHTML = `<span>${esc(text)}</span><button class="btn red" data-act="yes">Review</button><button class="btn" data-act="no">Accept</button>`;
    this.ui.bind(this.reviewEl, acts);
  }
}
// SVG arc sweep direction between two field angles, given the map orientation
function sweepFlag(d, a0, a1) {
  const u = (th) => { const a = th * Math.PI / 180; const wx = d.offSign * Math.sin(a), wz = Math.cos(a); return [wx * d.R.x + wz * d.R.z, wx * d.F.x + wz * d.F.z]; };
  const [x0, y0] = u(a0), [x1, y1] = u(a1);
  return x0 * y1 - y0 * x1 > 0 ? 1 : 0;
}
