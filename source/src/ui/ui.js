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

// ---------------- HUD ----------------
export class Hud {
  constructor(ui, game) {
    this.ui = ui; this.g = game;
    const el = ui.hudEl;
    el.innerHTML = `
      <div class="bug live" data-act="card"></div>
      <div class="chase hide"></div>
      <div class="tr"><div class="over"></div><button class="icon live" data-act="pause" aria-label="Pause">II</button></div>
      <div class="speed hide"></div>
      <div class="ticker hide"></div>
      <div class="lctrl"><div class="hint hide"></div></div>
      <div class="chips live hide"></div>
      <div class="meter hide"><span></span><i></i></div>
      <div class="ctrl"></div>
      <div class="replay hide"><span class="tag">REPLAY</span><button class="btn live" data-act="skipReplay">Skip</button></div>
      <div class="hawk hide"></div>
      <div class="review hide"></div>`;
    this.q = (s) => el.querySelector(s);
    this.bugEl = this.q('.bug'); this.chaseEl = this.q('.chase'); this.overEl = this.q('.over');
    this.speedEl = this.q('.speed'); this.tickEl = this.q('.ticker'); this.hintEl = this.q('.hint');
    this.chipsEl = this.q('.chips'); this.meterEl = this.q('.meter'); this.ctrlEl = this.q('.ctrl');
    this.replayEl = this.q('.replay'); this.hawkEl = this.q('.hawk'); this.reviewEl = this.q('.review');
    ui.bind(el, { pause: () => game.pause(), card: () => game.showScorecard(), skipReplay: () => game.skipReplay() });
  }
  show(v) { this.ui.hudEl.classList.toggle('hide', !v); }
  update(m) {
    const inn = m.inn; if (!inn) return;
    const t = inn.bat;
    const s = inn.batters[inn.striker], n = inn.batters[inn.nonStriker];
    const bs = inn.bowler ? inn.bowlers.get(inn.bowler.id) : null;
    const bat = (b, on) => b ? `<span class="${on ? 'on' : ''}">${esc(surname(b.p.name))}</span><span class="r">${b.runs}${b.out ? '' : '*'} <small>(${b.balls})</small></span>` : '';
    const nets = m.cfg.nets;
    this.bugEl.innerHTML = `<div class="top" style="--c1:${t.c1};--c2:${t.c2}"><div class="tm">${esc(t.code)}</div><div class="sc"><b>${inn.runs}/${nets ? inn.netsOuts || 0 : inn.wkts}</b><span>${nets ? `${inn.balls} balls` : `${fmtOvers(inn.balls)} ov`}</span>${inn.freeHit ? '<em>FREE HIT</em>' : m.isPowerplay(inn) && !nets ? '<em>P</em>' : ''}</div></div>
      <div class="pl">${bat(s, true)}${nets ? '' : bat(n, false)}</div>
      ${bs ? `<div class="bw"><span>${esc(surname(inn.bowler.name))}</span><span>${bs.wkts}-${bs.runs} (${fmtOvers(bs.balls)})</span></div>` : ''}`;
    if (inn.target != null && !nets) {
      const need = inn.target - inn.runs, bl = m.ballsLeft(inn);
      this.chaseEl.classList.remove('hide');
      this.chaseEl.innerHTML = need > 0 ? `Need <b>${need}</b> off <b>${bl}</b> · RRR ${m.rrr(inn).toFixed(2)}` : `Target <b>${inn.target}</b> reached`;
    } else if (!nets && inn.balls >= 6) {
      this.chaseEl.classList.remove('hide');
      this.chaseEl.innerHTML = `CRR <b>${m.crr(inn).toFixed(2)}</b>${m.innings.length === 1 ? ` · Proj. <b>${Math.round(inn.runs + m.crr(inn) * m.ballsLeft(inn) / 6)}</b>` : ''}`;
    } else this.chaseEl.classList.add('hide');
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
  hint(html) { if (!html) this.hintEl.classList.add('hide'); else { this.hintEl.classList.remove('hide'); this.hintEl.innerHTML = html; } }
  controls(html, acts) { this.ctrlEl.innerHTML = html; this.ui.bind(this.ctrlEl, acts); this.ctrlEl.querySelectorAll('button').forEach((b) => b.classList.add('live')); }
  chips(list, sel, acts) {
    if (!list) { this.chipsEl.classList.add('hide'); return; }
    this.chipsEl.classList.remove('hide');
    this.chipsEl.innerHTML = list.map((c, i) => `<button class="chip ${c.key === sel ? 'on' : ''}" data-act="chip" data-arg="${c.key}"><span class="kbd" style="margin-right:6px">${i + 1}</span>${esc(c.label)}</button>`).join('');
    this.ui.bind(this.chipsEl, acts);
  }
  meter(v, label) {
    if (v === null) { this.meterEl.classList.add('hide'); return; }
    this.meterEl.classList.remove('hide');
    this.meterEl.querySelector('i').style.left = `${clamp(v, 0, 1) * 100}%`;
    this.meterEl.querySelector('span').textContent = label || 'Tap in the green to release';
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
