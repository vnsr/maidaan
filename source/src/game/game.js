// Game orchestration: menus, match flow, controls, replays, DRS, modes.
import * as THREE from 'three';
import { TEAMS, teamByCode } from '../data/teams.js';
import { Match } from '../engine/match.js';
import { Play } from '../engine/play.js';
import { simulate } from '../engine/sim.js';
import { aiFieldPreset, POS_LABEL, toPolar, nearestPos, maxOutside } from '../engine/field.js';
import { DIFF, dirTheta, regionName, aiChooseShot, specialFor, SPECIALS } from '../engine/shot.js';
import { BOWL_TYPES, PACE_VARIATIONS, spinVariations, PITCHES, S_STUMPS_Z, inCircle, TEST_FORMATS } from '../engine/constants.js';
import { lengthName } from '../engine/delivery.js';
import { commentary, milestoneLine } from '../data/commentary.js';
import { store } from '../core/store.js';
import { esc, fmtOvers, surname, shortName, clamp, chance, pick } from '../core/util.js';
import { Hud, badge, seg, teamCard, scorecardHTML, wagonSVG, dismissal, chartPanel } from '../ui/ui.js';
import { Input } from './input.js';
import { Pad } from './pad.js';
import { CHALLENGES, challengeStars, saveStars, newWorldCup, loadWC, saveWC, clearWC, standings, fixtureResult, nextUserFixture, simPending, advance, userAlive } from './modes.js';
import { loadLeague, loadAuction, restoreSides } from './league.js';
import { LeagueUI } from './leagueui.js';

const V3 = THREE.Vector3;
// guided first session in the nets
const TUT = [
  { touch: 'Swipe <b>down and left</b> as the ball reaches the batter to drive it through the off side. The <b style="color:#ff1fb4">pink ring</b> shows where it will bounce.', keys: 'Hold <span class="kbd">←</span> and press <span class="kbd">Space</span> as the ball reaches the batter. The <b style="color:#ff1fb4">pink ring</b> shows where it will bounce.', ok: (o) => o.contact === 'bat' || o.contact === 'edge' },
  { touch: 'Now time it. Aim for <b>Perfect</b> or <b>Good</b> on the timing bar that appears after your shot.', keys: 'Now time it. Aim for <b>Perfect</b> or <b>Good</b> on the timing bar that appears after your shot.', ok: (o) => o.shot && o.shot.type === 'hit' && (o.shot.timing === 'perfect' || o.shot.timing === 'good') },
  { touch: 'Hit into a gap, then tap <b>RUN</b>. Green means safe, amber is tight, red is risky.', keys: 'Hit into a gap, then press <span class="kbd">R</span> to run. The RUN button turns green, amber or red.', ok: (o) => o.batRuns >= 1 && !o.boundary },
  { touch: 'Tap <b>LOFT</b>, then flick to hit over the top. Check the field map for gold boundary riders first.', keys: 'Press <span class="kbd">Shift</span> to hit over the top. Check the field map for gold boundary riders first.', ok: (o) => o.shot && o.shot.kind === 'loft' && o.shot.type === 'hit' },
  { touch: 'Tap <b>⚡</b>, then swipe toward a coloured zone on the field map to play a special shot.', keys: 'Press <span class="kbd">Z</span> for special shots, aim with the arrows, then press <span class="kbd">V</span>.', ok: (o) => o.shot && !!o.shot.special },
  { touch: 'Swipe <b>up</b> while the bowler runs in to charge down the pitch, then play your shot.', keys: 'Press <span class="kbd">C</span> while the bowler runs in to charge, then play your shot.', ok: (o) => o.charged && o.contact !== 'none' },
];
const STEP = 1 / 120;
const isTouch = () => matchMedia('(pointer: coarse)').matches;
const autoQ = () => (isTouch() ? ((navigator.hardwareConcurrency || 4) >= 6 ? 'med' : 'low') : 'high');
function agoText(t) {
  const d = (Date.now() - t) / 1000;
  if (!t || d < 0) return '';
  if (d < 90) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 172800) return 'yesterday';
  return `${Math.round(d / 86400)} days ago`;
}

export class Game {
  constructor({ world, ui, audio, settings }) {
    this.w = world; this.ui = ui; this.au = audio; this.s = settings;
    this.play = new Play();
    this.state = 'menu';
    this.timers = []; this.acc = 0; this.paused = false; this.flow = 0;
    this.loftOn = false; this.specialOn = false; this.fieldPreset = 'auto'; this.radarT = 0;
    this.bowlSel = { variation: 'stock', target: { x: 0, z: -4 } };
    this.rec = []; this.recT = 0; this.curTs = 1; this.lastTickPerf = performance.now();
    this.hud = new Hud(ui, this);
    this.input = new Input(this, world.renderer.domElement);
    this.pad = new Pad(this);
    this.ray = new THREE.Raycaster(); this.plane = new THREE.Plane(new V3(0, 1, 0), 0);
    this.sel = { a: store.get('team', 0), b: 1, overs: settings.overs, diff: settings.difficulty, time: settings.time, pitch: settings.pitch, fmt: 'limited', tlen: 'short' };
    if (this.sel.b === this.sel.a) this.sel.b = (this.sel.a + 1) % TEAMS.length;
    this.ballsSeen = 0;
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'match' && !this.paused) this.pause(); });
    this.showFps(!!settings.fps);
  }

  // ------------------------------------------------------------ helpers
  get m() { return this.match; }
  userBats() {
    const m = this.match;
    if (!m || !m.inn) return false;
    if (m.cfg.twoPlayer) return true;
    if (m.cfg.userTeam == null || m.inn.batIdx !== m.cfg.userTeam) return false;
    return !m.cfg.career || m.strikerP().id === m.cfg.career; // career: only when your player is on strike
  }
  userBowls() {
    const m = this.match;
    if (!m || !m.inn) return false;
    if (m.cfg.twoPlayer) return true;
    if (m.cfg.userTeam == null || m.inn.bowlIdx !== m.cfg.userTeam) return false;
    return !m.cfg.career || !!(m.inn.bowler && m.inn.bowler.id === m.cfg.career); // career: only your own overs
  }
  // whose controls are live right now (2 players share one screen: bowler until release, then batter)
  bowlTurn() { const p = this.play; return this.userBowls() && (!this.userBats() || p.phase === 'ready' || p.phase === 'runup'); }
  pName(idx) { const m = this.match; return m && m.cfg.twoPlayer ? `P${idx + 1}` : ''; }
  wait(sec, skippable = true) { return new Promise((res) => this.timers.push({ t: sec, res, skippable })); }
  get waiting() { return this.timers.some((t) => t.skippable); }
  skipWait() { for (const t of this.timers) if (t.skippable) t.t = 0; }
  runTimers(dt) {
    if (!this.timers.length) return;
    for (const t of this.timers) t.t -= dt;
    const done = this.timers.filter((t) => t.t <= 0);
    this.timers = this.timers.filter((t) => t.t > 0);
    done.forEach((t) => t.res());
  }
  gameTimeAt(ts) {
    const dtReal = (ts - this.lastTickPerf) / 1000 + (this.s.timingOffset || 0) / 1000;
    return this.play.t + clamp(dtReal, -0.3, 0.3) * this.curTs;
  }
  // recent timing errors (real ms, + late) for calibration
  logTiming(eGame) {
    const slow = (DIFF[this.match.cfg.difficulty] || DIFF.pro).slow;
    const ms = (eGame / slow) * 1000;
    if (Math.abs(ms) > 260) return;
    const log = store.get('tlog', []);
    log.push(Math.round(ms)); while (log.length > 24) log.shift();
    store.set('tlog', log);
  }
  timingAdvice() {
    const log = store.get('tlog', []);
    if (log.length < 8) return null;
    const sorted = [...log].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    return { n: log.length, med, suggest: clamp(Math.round(((this.s.timingOffset || 0) - med) / 10) * 10, -120, 120) };
  }
  saveSettings() { store.saveSettings(this.s); }
  onFps(fps) {
    if (!this.fpsEl) return;
    const r = this.w.renderer;
    this.fpsEl.textContent = `${Math.round(fps)} fps · ${r.info.render.calls} draws · ${(r.getPixelRatio()).toFixed(2)}x${r.shadowMap.enabled ? '' : ' · no shadows'}`;
  }
  showFps(on) {
    if (on && !this.fpsEl) { this.fpsEl = document.createElement('div'); this.fpsEl.className = 'fps'; this.ui.root.appendChild(this.fpsEl); }
    if (!on && this.fpsEl) { this.fpsEl.remove(); this.fpsEl = null; }
  }

  // ------------------------------------------------------------ loop
  tick(dtReal) {
    this.pad.poll(performance.now());
    dtReal = Math.min(dtReal, 0.05) * (this.debugSpeed || 1);
    let snap = null;
    if (!this.paused) this.runTimers(dtReal);
    if (this.state === 'replay' && !this.paused) snap = this.stepReplay(dtReal);
    let animDt = dtReal;
    if ((this.state === 'match' || this.state === 'hawk') && !this.paused) {
      const ts = this.timeScale();
      this.curTs = ts;
      this.acc += dtReal * ts;
      let n = 0;
      while (this.acc >= STEP && n < 60) { this.play.update(STEP); this.acc -= STEP; n++; this.drain(); if (this.debugAuto) this.autoPlay(); }
      this.lastTickPerf = performance.now();
      animDt = dtReal * ts;
      this.record();
      this.frameHud();
      if (this.play.phase === 'deadwait' && !this.resolving && this.state === 'match') this.onDead();
    } else if (this.paused) animDt = 0;
    if (this.state === 'replay') animDt = dtReal * (this.replay ? this.replay.speed : 1);
    this.w.frame(animDt, this.state === 'menu' ? null : this.play, { replaySnap: snap });
  }
  timeScale() {
    const p = this.play;
    let ts = 1;
    if (this.userBats() && (p.phase === 'delivery')) ts *= (DIFF[this.match.cfg.difficulty] || DIFF.pro).slow;
    if (this.match && this.match.cfg.userTeam == null && this.fast) ts *= 3;
    return ts;
  }

  // test/demo helper: plays the user's side automatically
  autoPlay() {
    const p = this.play;
    if (this.paused || this.ui.modalOpen) return;
    if (this.userBats()) {
      if (this.debugCharge && p.phase === 'runup' && !p.charging && !this._dc) { this._dc = true; if (Math.random() < this.debugCharge) p.charge(); }
      if (p.phase !== 'runup') this._dc = false;
      if (p.phase === 'delivery' && !p.shot) {
        if (this._ae === undefined) {
          const sd = this.debugSkill ?? 0.035;
          let r = 0; for (let k = 0; k < 6; k++) r += Math.random(); this._ae = (r - 3) * sd * 1.41;
          const fpos = p.fielders.filter((f) => f.role === 'F').map((f) => ({ x: f.x, z: f.z }));
          this._as = aiChooseShot({ ballAt: p.ballAtC, del: p.del, front: p.front, bat: p.ctx.striker, aggression: this.debugAggr ?? 0.55, fielders: fpos, hitsStumps: p.hitsStumps, freeHit: p.ctx.freeHit }) || null;
        }
        if (p.t >= p.tIdeal + this._ae) {
          if (this._as) p.registerShot(this._as, p.t);
          this._ae = undefined;
        }
      }
      if (p.phase === 'live' && !p.running && !p.outcome && p.runMargin() > 0.4 && p.t - (this._lastRun || 0) > 0.3) { this._lastRun = p.t; p.callRun(); }
    } else if (this.userBowls()) {
      if (p.phase === 'ready' && p.t > 0.4) {
        const v = this.vars ? this.vars[Math.floor(Math.random() * this.vars.length)].key : 'stock';
        this.selectVariation(v);
        this.bowlPress();
      } else if (p.phase === 'runup' && p.meter && p.meter.value === null) {
        const m = p.meterPos();
        if (this._mt === undefined) this._mt = 0.6 + Math.random() * 0.25;
        if (m >= this._mt) { this.meterPress(); this._mt = undefined; }
      }
    }
  }

  drain() {
    const p = this.play;
    for (const e of p.events) {
      switch (e.type) {
        case 'release': {
          const d = p.del;
          const lbl = d.pace ? (PACE_VARIATIONS.find((v) => v.key === d.variation) || {}).label : (spinVariations(p.ctx.bowler.bowlType).find((v) => v.key === d.variation) || {}).label;
          this.hud.speed(d.kmh, lbl || 'Delivery');
          this.w.target.visible = false;
          const showMarker = this.userBats() && this.s.marker && (DIFF[this.match.cfg.difficulty] || DIFF.pro).marker;
          if (showMarker && d.target.z > -9.6) { this.w.marker.position.set(d.target.x, 0.02, d.target.z); this.w.marker.visible = true; }
          if (this.userBowls()) this.hud.meter(null);
          if (this.userBowls() && !this.match.cfg.twoPlayer) {
            const pick = (end) => { this.play.setThrow(end); this.au.click(); this.hud.ctrlEl.querySelectorAll('[data-act^=t]').forEach((b) => b.classList.toggle('on', b.dataset.act === `t${end}`)); };
            this.hud.controls(`<div class="crow"><button class="cbtn sm throw" data-act="tS">Keeper<small>throw to</small></button><button class="cbtn sm throw" data-act="tN">Bowler<small>throw to</small></button></div>`, { tS: () => pick('S'), tN: () => pick('N') });
          }
          this.updateRadar(false);
          break;
        }
        case 'pitch': this.au.bounce(0.5); if (this.userBats() || this.match.cfg.userTeam == null) this.w.flashPitch(e.x, e.z); break;
        case 'charge': if (this.userBats() && this.s.haptics && navigator.vibrate) try { navigator.vibrate(12); } catch (er) { /* */ } break;
        case 'bowlerRead': if (this.userBats()) this.ui.toast('The bowler saw you coming!', 1300); break;
        case 'bat':
          this.au.bat(e.power); this.w.marker.visible = false; this.w.setCam('follow');
          if (this.userBats() && this.s.haptics && navigator.vibrate) try { navigator.vibrate(18); } catch (er) { /* */ }
          break;
        case 'edge': this.au.edge(); this.w.marker.visible = false; this.w.setCam('follow'); break;
        case 'timing': if (e.user) { this.hud.timingBar(e.cls, e.e, e.w, (DIFF[this.match.cfg.difficulty] || DIFF.pro).slow); this.logTiming(e.e); } break;
        case 'pad': case 'body': this.au.pad(); this.w.marker.visible = false; break;
        case 'appeal': this.au.cheer(0.5, 1.2); break;
        case 'stumps': this.au.stumps(); this.w.breakStumps(e.end, e.how === 'runout' ? 0.7 : 1); break;
        case 'catch': this.au.catchSlap(); break;
        case 'field': if (e.dive) this.au.catchSlap(); break;
        case 'drop': this.au.groan(); this.ui.toast('Dropped!'); break;
        case 'four': this.w.cheer(0.8); this.w.stadium.flashBoards('four'); this.au.cheer(0.8); break;
        case 'six': this.w.cheer(1.2); this.w.stadium.flashBoards('six'); this.au.cheer(1.3, 3.4); if (chance(0.35)) this.w.startWave(); break;
        case 'noball': this.ui.toast('No ball! Free hit next'); break;
        case 'meter': {
          if (e.late) this.ui.toast('Late release — wayward!');
          else if (e.noBall) this.ui.toast('Overstepped — NO BALL');
          else this.ui.toast(e.q >= 0.97 ? 'Perfect release' : e.q >= 0.8 ? 'Good release' : 'Loose release', 900);
          break;
        }
        case 'bounce': if (p.ball.mode !== 'held') this.au.bounce(0.3); break;
        default: break;
      }
    }
    p.events.length = 0;
  }

  record() {
    const p = this.play;
    if (!['runup', 'delivery', 'live', 'deadwait'].includes(p.phase)) return;
    if (p.phase === 'runup' && p.runT < p.runDur - 0.7) return;
    if (p.phase === 'deadwait' && p.deadT > 2.2) return;
    if (p.t - this.recT < 1 / 40) return;
    this.recT = p.t;
    if (this.rec.length < 700) this.rec.push(this.w.snapshot(p));
  }

  frameHud() {
    const p = this.play;
    const bats = this.userBats(), bowls = this.userBowls();
    const pre = p.phase === 'ready' || p.phase === 'runup';
    if (this.match && this.match.cfg.twoPlayer && this.state === 'match') { const mode = this.bowlTurn() ? 'bowl' : 'bat'; if (mode !== this.ctl2p) { this.ctl2p = mode; this.setupControls(); } }
    this.hud.focus(this.state === 'match' && ((bats && (p.phase === 'runup' || p.phase === 'delivery')) || (!bowls && p.phase === 'delivery')));
    this.hud.inplay(p.phase === 'live' || p.phase === 'deadwait');
    this.ui.hudEl.classList.toggle('bowling', bowls && (p.phase === 'ready'));
    if (p.phase === 'live' && this.s.radar && p.t - this.radarT > 0.1) { this.radarT = p.t; this.updateRadar(true); }
    if (bowls) {
      if (p.phase === 'runup' && p.meter) {
        if (p.meter.value !== null) {
          const q = p.meter.q;
          this.hud.meter(p.meter.value, p.meter.value >= 0.95 ? 'No ball!' : q >= 0.97 ? 'Perfect!' : q >= 0.8 ? 'Good release' : 'Loose', true);
        } else {
          const v = p.meterPos();
          this.hud.meter(v === null ? null : Math.max(0, v), 'Tap in the green to release');
        }
      }
    }
    if (this.chargeBtn) {
      const can = !p.charging && (pre || (p.phase === 'delivery' && p.t - p.relT < 0.14 && !p.shot));
      this.chargeBtn.disabled = !can;
      this.chargeBtn.classList.toggle('on', !!p.charging && p.phase !== 'live');
      this.chargeBtn.classList.toggle('hide', !(pre || p.phase === 'delivery'));
    }
    if (this.userBats() && this.runBtn) {
      const live = p.phase === 'live' && !p.outcome;
      this.runBtn.disabled = !live;
      if (live) {
        const m = p.runMargin();
        this.runBtn.classList.toggle('risky', m < 0);
        this.runBtn.classList.toggle('amber', m >= 0 && m < 0.6);
      } else { this.runBtn.classList.remove('risky', 'amber'); }
      if (this.backBtn) this.backBtn.disabled = !(live && p.running && !p.turned);
    }
  }

  // field map oriented like the batting camera (screen-right = map-right)
  updateRadar(withBall) {
    const p = this.play;
    if (!this.s.radar || !this.match || !p.fielders.length || this.state !== 'match') { this.hud.radar(null); return; }
    const behind = this.s.camera === 'batter' && (this.userBats() || this.match.cfg.userTeam == null);
    const R = behind ? { x: -1, z: 0 } : { x: 1, z: 0 }, F = behind ? { x: 0, z: -1 } : { x: 0, z: 1 };
    const fielders = p.fielders.map((f, idx) => ({ f, idx })).filter(({ f }) => f.role !== 'BWL').map(({ f, idx }) => ({ idx, edit: f.role === 'F', x: f.x, z: f.z, deep: f.role === 'F' && !inCircle(f.x, f.z), wk: f.role === 'WK', label: f.role === 'WK' ? 'Keeper' : POS_LABEL[f.posKey] || '' }));
    const S = p.striker;
    const b = p.ball;
    this.hud.radar({
      fielders, bat: { x: S ? S.x : 0, z: S ? S.z : -9.35 }, R, F, offSign: p.offSign,
      ball: withBall && b.mode !== 'held' ? { x: b.p.x, z: b.p.z } : withBall && b.holder ? { x: b.holder.x, z: b.holder.z } : null,
      special: this.userBats() && this.specialOn && p.phase !== 'live', spin: !p.pace,
      editable: !!this.editingField && p.phase === 'ready', maxOut: maxOutside(this.match.isPowerplay(), !!this.match.cfg.test),
    });
  }

  // ------------------------------------------------------------ save & resume
  saveMatch() {
    const m = this.match;
    if (!m || m.cfg.nets || m.cfg.userTeam == null || m.result || m.cfg.mode === 'watch') return;
    try { store.set('live', { v: 1, at: Date.now(), m: m.toSave() }); } catch (e) { /* storage full or blocked */ }
  }
  clearSave() { if (store.get('live', null)) store.set('live', null); }
  savedMatch() {
    const s = store.get('live', null);
    if (!s || s.v !== 1 || !s.m) return null;
    return s;
  }
  savedSummary(s) {
    const c = s.m.cfg, inn = s.m.innings[s.m.innings.length - 1];
    if (!inn) return `${c.teams[0]} v ${c.teams[1]}`;
    return `${c.test ? 'Test · ' : ''}${c.teams[inn.batIdx]} ${inn.runs}/${inn.wkts} (${fmtOvers(inn.balls)} ov) v ${c.teams[1 - inn.batIdx]}`;
  }
  // kit and ball for the format: whites and a red ball (pink under lights) in Tests
  applyKit(cfg) {
    this.w.setTeams(cfg.teams, { whites: !!cfg.test });
    this.w.setTime(cfg.time || 'day');
    this.w.setBallColor(cfg.test ? (cfg.time === 'night' ? 'pink' : 'red') : 'white');
  }
  resumeMatch() {
    const s = this.savedMatch();
    if (s && s.m.cfg.mode === 'league') { const L = loadLeague(); if (L) restoreSides(L); }
    const m = s && Match.fromSave(s.m, teamByCode, (id) => CHALLENGES.find((c) => c.id === id));
    if (!m) { this.clearSave(); this.ui.toast('Saved match could not be loaded'); return this.home(); }
    this.flow++;
    this.au.init();
    this.match = m;
    const cfg = m.cfg;
    m.favor = cfg.career || null;
    this.fast = false; this.fieldPreset = 'auto';
    this.applyKit(cfg);
    this.ui.clear(); this.ui.closeModal();
    this.hud.show(true); this.hud.update(m);
    this.state = 'pre'; this.play.phase = 'idle';
    this.w.setCam('broadcast', { cut: true });
    this.ui.toast('Match resumed', 1400);
    const inn = m.inn;
    if (cfg.test) {
      if (m.result) return this.endMatch();
      if (m.inningsOver(inn)) { if (!inn.closed) m.closeTestInnings({}); return m.result ? this.endMatch() : this.inningsBreak(); }
    } else if (m.inningsOver(inn)) {
      if (inn.so) return inn.target == null ? this.inningsBreak() : this.superOverIntro(true);
      if (m.innings.length >= 2 || inn.target != null || (cfg.challenge && cfg.challenge.single)) {
        const res = m.finishMatch();
        if (res.tie && cfg.superOver && !cfg.challenge) { m.result = null; return this.superOverIntro(false); }
        return this.endMatch();
      }
      return this.inningsBreak();
    }
    this.w.stadium.drawScreen({ title: `${inn.bat.code} ${inn.runs}/${inn.wkts}`, line1: cfg.test ? `Day ${m.testDay()}` : inn.target ? `Target ${inn.target}` : `${cfg.overs} overs`, line2: inn.bowl.name });
    this.beginOver();
  }

  // ------------------------------------------------------------ menus
  leaveMatch() {
    this.flow++; this.state = 'menu'; this.match = null; this.paused = false; this.timers = [];
    this.play.phase = 'idle'; this.replay = null;
    this.hud.show(false); this.hud.replayTag(false); this.ui.hudEl.classList.remove('replaying'); this.w.hidePlayers = false; this.hud.review(null); this.hud.hawk(null); this.ui.closeModal();
    this.hud.controls('', {}); this.hud.leftButtons(''); this.hud.hint(''); this.hud.radar(null); this.hud.setBig(false); this.hud.focus(false);
    this.tut = null; this.hud.tutorial(null); this.editingField = false; this.hud.radarEl.classList.remove('edit');
    this.w.setCam('menu'); this.w.clearHawk(); this.w.marker.visible = false; this.w.target.visible = false;
  }
  home() {
    this.leaveMatch();
    const r = store.records();
    const wc = loadWC(), lg = loadLeague();
    const stars = Object.values(challengeStars()).reduce((a, b) => a + b, 0);
    const sv = this.savedMatch();
    const ago = sv ? agoText(sv.at) : '';
    this.ui.raw(`<div class="scr home" style="background:linear-gradient(100deg, rgba(3,9,24,.9), rgba(3,9,24,.55) 55%, rgba(3,9,24,.1))">
      <div><div class="logo">Maid<b>aan</b><small>3D cricket · phone &amp; PC</small></div>
      <div class="recs" style="margin-top:14px"><span>Played <b>${r.matches}</b></span><span>Won <b>${r.wins}</b></span><span>Best <b>${r.hs}</b></span><span>Sixes <b>${r.sixes}</b></span></div>
      ${isTouch() && innerHeight > innerWidth ? '<p class="recs" style="margin:10px 0 0">Tip: turn your phone sideways for the best view.</p>' : ''}
      ${document.fullscreenEnabled && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ? '<button class="btn live" data-act="fs" style="margin-top:12px;min-height:40px;font-size:16px">⛶ Full screen</button>' : ''}</div>
      <div class="tiles">
        ${sv ? `<button class="tile big resume live" data-act="resume"><b>Resume match</b><span>${esc(this.savedSummary(sv))}${ago ? ` · saved ${esc(ago)}` : ''}</span></button>` : ''}
        <button class="tile ${sv ? '' : 'big'} live" data-act="quick" ${sv ? 'style="--c:#ffd23f"' : ''}><b>Play match</b><span>${sv ? 'Starts fresh; replaces the saved match' : 'Limited overs or a Test · pick two nations'}</span></button>
        <button class="tile live" data-act="wc" style="--c:#ffd23f"><b>World Cup</b><span>${wc && wc.stage !== 'done' ? 'Continue tournament' : '8 nations, groups to final'}</span></button>
        <button class="tile live" data-act="league" style="--c:#ff8a3d"><b>League</b><span>${lg ? (lg.stage === 'done' ? `Season ${lg.season} finished` : `Season ${lg.season}${lg.career ? ' · career' : ''} · continue`) : loadAuction() ? 'Auction in progress' : 'Auction, season &amp; career'}</span></button>
        <button class="tile live" data-act="chal" style="--c:#ff4b55"><b>Challenges</b><span>${stars}/${CHALLENGES.length * 3} stars</span></button>
        <button class="tile live" data-act="nets" style="--c:#2fd47a"><b>Nets</b><span>Practise your timing</span></button>
        <button class="tile live" data-act="two" style="--c:#ff1fb4"><b>2 players</b><span>Bat and bowl against a friend</span></button>
        <button class="tile live" data-act="watch" style="--c:#2bd2ff"><b>Watch AI</b><span>Spectate a full match</span></button>
        <button class="tile live" data-act="settings" style="--c:#a8b6d8"><b>Settings</b><span>Graphics, camera, sound</span></button>
        ${store.get('tutDone', false) ? '<button class="tile live" data-act="help" style="--c:#b388ff"><b>How to play</b><span>Controls, tips &amp; tutorial</span></button>' : '<button class="tile live" data-act="tut" style="--c:#b388ff"><b>Tutorial</b><span>New here? Learn to bat in two minutes</span></button>'}
      </div></div>`, {
      fs: () => { try { const el = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); } catch (e) { /* not allowed here */ } },
      quick: () => this.teamSetup('quick'), wc: () => this.worldCupHub(), league: () => this.leagueHub(), chal: () => this.challengesScreen(), resume: () => this.resumeMatch(),
      nets: () => this.teamSetup('nets'), watch: () => this.teamSetup('watch'), two: () => this.teamSetup('2p'), settings: () => this.settingsScreen(), help: () => this.helpScreen(), tut: () => this.startTutorial(),
    });
  }

  teamSetup(kind) {
    if (this.match) this.leaveMatch();
    const S = this.sel;
    const render = () => {
      const A = TEAMS[S.a], B = TEAMS[S.b];
      const title = kind === 'nets' ? 'Nets session' : kind === 'watch' ? 'Watch AI vs AI' : kind === 'wc' ? 'World Cup — pick your nation' : kind === '2p' ? '2 players, one screen' : 'Play match';
      const one = kind === 'wc' || kind === 'nets';
      const canTest = kind === 'quick' || kind === 'watch' || kind === '2p';
      const test = canTest && S.fmt === 'test';
      const TF = TEST_FORMATS[S.tlen] || TEST_FORMATS.short;
      const optHtml = `<div class="opts">
        ${canTest ? `<div class="opt"><label>Format</label>${seg('fmt', [['limited', 'Limited overs'], ['test', 'Test match']], S.fmt)}</div>` : ''}
        ${test ? `<div class="opt"><label>Test length</label>${seg('tlen', Object.values(TEST_FORMATS).map((f) => [f.key, `${f.days} days`]), S.tlen)}</div>` : ''}
        ${kind !== 'nets' && !test ? `<div class="opt"><label>Overs</label>${seg('overs', [[2, '2'], [5, '5'], [10, '10'], [20, '20']], S.overs)}</div>` : ''}
        ${kind !== 'watch' ? `<div class="opt"><label>Difficulty</label>${seg('diff', [['easy', 'Easy'], ['pro', 'Pro'], ['legend', 'Legend']], S.diff)}</div>` : ''}
        ${kind === 'nets' ? `<div class="opt"><label>Bowling</label>${seg('nb', [['pace', 'Pace'], ['spin', 'Spin'], ['mix', 'Mixed']], S.nb || 'pace')}</div>` : ''}
        <div class="opt"><label>Time</label>${seg('time', [['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night']], S.time)}</div>
        ${kind !== 'wc' ? `<div class="opt"><label>Pitch</label>${seg('pitch', Object.entries(PITCHES).map(([k, v]) => [k, v.label]), S.pitch)}</div>` : ''}
      </div>`;
      this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>${esc(title)}</h2></div>
        <div class="scr-b"><div class="vs" style="${one ? 'grid-template-columns:minmax(0,1fr)' : ''}">${teamCard(A, kind === 'watch' ? 'Team 1' : kind === '2p' ? 'Player 1' : 'Your team', 'a')}${one ? '' : `<i>vs</i>${teamCard(B, kind === 'watch' ? 'Team 2' : kind === '2p' ? 'Player 2' : 'Opponent', 'b')}`}</div>${optHtml}${test ? `<p class="note">${TF.days} days of ${TF.perDay} overs. Two innings each: bowl the other side out twice to win, or it's a draw when time runs out. Follow-on at ${TF.followOn}. Declare from the pause menu. Red ball and whites (pink ball at night).</p>` : ''}${kind === '2p' ? '<p style="color:var(--muted);margin-top:12px">Share one screen: the bowler sets up the ball and releases it, then the batter plays the shot. On a computer one player can use the keyboard and the other the mouse or a controller.</p>' : ''}</div>
        <div class="scr-f"><button class="btn pri live" data-act="go">${kind === 'wc' ? 'Start tournament' : kind === 'nets' ? 'Start nets' : 'Play'}</button></div>`, {
        back: () => (kind === 'wc' ? this.worldCupHub() : this.home()),
        team: (arg) => {
          const [side, d] = arg.split(':');
          const k = side === 'a' ? 'a' : 'b', other = k === 'a' ? 'b' : 'a';
          let v = (S[k] + +d + TEAMS.length) % TEAMS.length;
          if (!one && v === S[other]) v = (v + +d + TEAMS.length) % TEAMS.length;
          S[k] = v; this.au.click(); render();
        },
        seg: (arg) => { const [k, v] = arg.split(':'); S[k] = isNaN(+v) ? v : +v; this.au.click(); render(); },
        go: () => {
          this.au.init();
          store.set('team', S.a);
          this.s.overs = S.overs; this.s.difficulty = S.diff; this.s.time = S.time; this.s.pitch = S.pitch; this.saveSettings();
          if (kind === 'wc') { const wc = newWorldCup(TEAMS[S.a].code, S.overs); this.s.wcDiff = S.diff; this.saveSettings(); this.worldCupHub(); return; }
          if (kind === 'nets') return this.startNets();
          const tf = canTest && S.fmt === 'test' ? { ...(TEST_FORMATS[S.tlen] || TEST_FORMATS.short) } : null;
          this.startMatch({ teams: [TEAMS[S.a], TEAMS[S.b]], overs: tf ? 9999 : S.overs, userTeam: kind === 'watch' ? null : 0, difficulty: S.diff, pitch: S.pitch, time: S.time, mode: kind, superOver: !tf, twoPlayer: kind === '2p', test: tf });
        },
      }, 'solid');
    };
    render();
  }

  settingsScreen(fromPause) {
    const s = this.s;
    const snapOff = (v) => [-60, -30, 0, 30, 60].reduce((a, b) => (Math.abs(b - (v || 0)) < Math.abs(a - (v || 0)) ? b : a), 0);
    const render = () => {
      const adv = this.timingAdvice();
      this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>Settings</h2></div>
        <div class="scr-b"><div class="opts">
          <div class="opt"><label>Graphics</label>${seg('quality', [['auto', 'Auto'], ['low', 'Low'], ['med', 'Med'], ['high', 'High']], s.quality)}</div>
          <div class="opt"><label>Batting camera</label>${seg('camera', [['broadcast', 'Broadcast'], ['batter', 'Behind bat']], s.camera)}</div>
          <div class="opt"><label>Sound</label>${seg('sound', [['true', 'On'], ['false', 'Off']], String(s.sound))}</div>
          <div class="opt"><label>Voice commentary</label>${seg('voice', [['true', 'On'], ['false', 'Off']], String(s.voice))}</div>
          <div class="opt"><label>Replays</label>${seg('replays', [['true', 'Auto'], ['false', 'Off']], String(s.replays))}</div>
          <div class="opt"><label>Pitch marker (batting aid)</label>${seg('marker', [['true', 'Show'], ['false', 'Hide']], String(s.marker))}</div>
          <div class="opt"><label>Running</label>${seg('autoRun', [['false', 'Manual'], ['true', 'Auto']], String(s.autoRun))}</div>
          <div class="opt"><label>Arrow keys</label>${seg('keys', [['classic', '↑ = straight'], ['screen', '↑ = behind']], s.keys)}</div>
          <div class="opt"><label>Field map</label>${seg('radar', [['true', 'Show'], ['false', 'Hide']], String(s.radar))}</div>
          <div class="opt"><label>FPS counter</label>${seg('fps', [['false', 'Off'], ['true', 'On']], String(s.fps))}</div>
          <div class="opt"><label>Timing offset (if shots always feel early or late)</label>${seg('timingOffset', [[-60, '−60'], [-30, '−30'], [0, '0 ms'], [30, '+30'], [60, '+60']], String(snapOff(s.timingOffset)))}
            <p style="color:var(--muted);font-size:14px;margin:6px 0 0">${adv ? `Your last ${adv.n} shots were <b style="color:#fff">${Math.abs(adv.med)} ms ${adv.med < 0 ? 'early' : 'late'}</b> on average. ${Math.abs(adv.suggest - (s.timingOffset || 0)) >= 10 ? `<button class="btn live" data-act="calib" style="min-height:34px;font-size:15px;padding:0 12px;margin-left:6px">Set ${adv.suggest > 0 ? '+' : ''}${adv.suggest} ms</button>` : 'Your offset already matches.'}` : 'Play a few balls in the nets and this will suggest a setting.'}${s.timingOffset && ![-60, -30, 0, 30, 60].includes(s.timingOffset) ? ` Current: ${s.timingOffset > 0 ? '+' : ''}${s.timingOffset} ms.` : ''}</p></div>
        </div><p style="color:var(--muted);margin-top:14px">Auto graphics lowers the resolution by itself if the game starts to stutter. Settings and progress are saved on this device.</p></div>`, {
        back: () => (fromPause ? (this.ui.clear(), this.pause()) : this.home()),
        calib: () => { const a = this.timingAdvice(); if (a) { s.timingOffset = a.suggest; store.set('tlog', []); this.saveSettings(); this.au.click(); this.ui.toast(`Timing offset set to ${a.suggest > 0 ? '+' : ''}${a.suggest} ms`); render(); } },
        seg: (arg) => {
          const [k, v] = arg.split(':');
          s[k] = v === 'true' ? true : v === 'false' ? false : k === 'timingOffset' ? +v : v;
          if (k === 'timingOffset') store.set('tlog', []);
          if (k === 'sound') this.au.setOn(s.sound);
          if (k === 'voice') this.au.voice = s.voice;
          if (k === 'quality') this.w.applyQuality(s.quality === 'auto' ? autoQ() : s.quality, s.quality === 'auto');
          if (k === 'fps') this.showFps(s.fps);
          this.w.settings.camera = s.camera;
          this.saveSettings(); this.au.click(); render();
        },
      }, 'solid');
    };
    render();
  }

  helpScreen() {
    const touch = isTouch();
    this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>How to play</h2><button class="btn pri live" data-act="tut" style="min-height:40px;font-size:16px">Tutorial</button></div>
      <div class="scr-b"><div class="help">
        <section><h4>Batting · touch</h4>
          <svg class="swipe-demo" viewBox="0 0 240 120" aria-hidden="true"><rect x="0" y="0" width="240" height="120" rx="12" fill="#12306b"/><rect x="112" y="16" width="16" height="70" fill="#c8b386"/><circle cx="120" cy="30" r="6" fill="#fff"/>
          <path d="M120 40 L70 100" stroke="#ffd23f" stroke-width="5" stroke-linecap="round"/><path d="M120 40 L120 108" stroke="#ffd23f" stroke-width="5" stroke-linecap="round" opacity=".6"/><path d="M120 40 L190 70" stroke="#ffd23f" stroke-width="5" stroke-linecap="round" opacity=".6"/>
          <text x="40" y="112" fill="#fff" font-size="12">cover</text><text x="124" y="114" fill="#fff" font-size="12">straight</text><text x="186" y="64" fill="#fff" font-size="12">leg</text></svg>
          <ul><li><b>Swipe</b> where you want the ball to go, starting as the ball arrives. Down-left is a cover drive, straight down goes back past the bowler, right goes to the leg side.</li>
          <li><b>Flick fast</b> to drive. <b>Stroke gently</b> to push for a single. <b>Tap</b> to block.</li>
          <li>Turn on <b>LOFT</b> to hit in the air. It's high risk and high reward.</li></ul></section>
        <section><h4>Batting · keyboard</h4><ul>
          <li><span class="kbd">←</span><span class="kbd">↑</span><span class="kbd">→</span><span class="kbd">↓</span> or WASD to aim (↑ = straight drive)</li>
          <li><span class="kbd">Space</span> drive · <span class="kbd">Shift</span> loft · <span class="kbd">Q</span> push · <span class="kbd">E</span> block</li>
          <li><span class="kbd">R</span> run · <span class="kbd">F</span> send back · <span class="kbd">L</span> toggle loft · <span class="kbd">Esc</span> pause</li>
          <li>The mouse works like touch: click and drag to swipe.</li></ul></section>
        <section><h4>Special shots &amp; charging</h4><ul>
          <li>Tap <b>⚡</b>${touch ? '' : ' (or <span class="kbd">Z</span>)'} to switch special shots on. The field map shows coloured zones: swipe toward one to play it.</li>
          <li><b>Helicopter</b> (straight to leg) loves yorkers. <b>Scoop</b> (over the keeper) and <b>ramp</b> (over the slips) use the bowler's pace.</li>
          <li><b>Reverse sweep</b>, <b>paddle</b>, <b>slog sweep</b> and the <b>inside-out loft</b> are for spinners. Pick the wrong ball and you'll miss or skew it up.</li>
          <li>Swipe <b>up</b> during the run-up${touch ? '' : ', press <span class="kbd">C</span>,'} or tap <b>Charge</b> to dance down the pitch. Good-length balls become half-volleys, but miss and the keeper can stump you. Bowlers may spot it and bowl wider or shorter.</li>
          ${touch ? '' : '<li><span class="kbd">V</span> plays the special shot in the direction you are aiming.</li>'}</ul></section>
        <section><h4>Timing</h4><ul><li>Play as the ball reaches the batter. After each shot the timing bar shows how early or late you were, in milliseconds.</li>
          <li>The <b style="color:#ff1fb4">pink ring</b> shows where the ball will pitch (Easy and Pro). A white flash shows where it actually landed.</li>
          <li>Early shots go toward the leg side and late shots squarer on the off side. Badly mistimed shots find edges.</li>
          <li>Pick the right shot for the ball: drive full balls, cut and pull short ones, and leave wide ones alone.</li></ul></section>
        <section><h4>Controller</h4><ul>
          <li>Left stick aims. <b>A</b> drive · <b>X</b> loft · <b>B</b> block · <b>LT</b> push · <b>Y</b> special shot.</li>
          <li><b>RB</b> run · <b>LB</b> send back · <b>RT</b> or <b>D-pad ↑</b> charge · <b>D-pad ↓</b> loft on/off · <b>View</b> special shots on/off.</li>
          <li>Bowling: stick or D-pad moves the marker, <b>LB</b>/<b>RB</b> change the delivery, <b>A</b> bowls and releases.</li>
          <li>In menus, the D-pad moves between buttons, <b>A</b> selects and <b>B</b> goes back. <b>Menu</b> pauses.</li></ul></section>
        <section><h4>Running</h4><ul><li>Press <b>RUN</b> once the ball is hit. Press it again mid-run to come back for another. <b>BACK</b> cancels a run before halfway.</li>
          <li>The RUN button turns <b>green</b> when a run is safe, <b>amber</b> when it's tight and <b>red</b> when it's risky.</li></ul></section>
        <section><h4>Bowling</h4><ul><li>Pick a delivery (keys <span class="kbd">1</span>–<span class="kbd">8</span>), then ${touch ? 'drag the cyan marker on the pitch' : 'move the marker with the mouse or arrow keys'} to choose line and length.</li>
          <li>Press <b>BOWL</b> (<span class="kbd">Space</span>), then tap again while the needle is in the <b>green</b> zone. Stop it in the red and it's a no-ball.</li>
          <li>Good length on off stump is your bread and butter. Use yorkers at the death and bouncers as a surprise.</li></ul></section>
        <section><h4>Fielding side</h4><ul><li>Tap <b>Field</b> to cycle presets: auto, attack, balanced, defend and <b>custom</b>. Custom opens the field map: drag fielders where you want them, then tap <b>Done</b>. Your layouts for pace and spin are remembered.</li>
          <li>Only five fielders may stand outside the circle (two in the powerplay); gold dots are outside.</li>
          <li>When the batters run, tap <b>Keeper</b> or <b>Bowler</b> to choose which end the throw goes to.</li></ul></section>
        <section><h4>Test matches</h4><ul><li>In <b>Play match</b>, set Format to <b>Test match</b> and pick 2, 3 or 5 days. Each side bats twice; bowl the other side out twice to win, or the match is drawn when time runs out.</li>
          <li>Trail by more than the follow-on mark after the first innings and the leading side can make you bat again straight away.</li>
          <li>Pause to <b>declare</b>, or to simulate to stumps. Leave balls outside off stump and the bowlers have to come to you. Red ball and whites by day, pink ball under lights.</li></ul></section>
        <section><h4>League &amp; career</h4><ul><li><b>Manager:</b> bid for players in the auction (100 cr for 12 players; you need a keeper and five bowlers), then captain every match of a 7-game season. The top four reach the semi-finals.</li>
          <li><b>Career:</b> create a rookie and sign for a club. You play only your own balls, batting and bowling; the rest is simulated. Runs, wickets and wins earn XP, and each level raises your ratings. Seasons carry on.</li></ul></section>
        <section><h4>2 players</h4><ul><li>One screen, two players: the bowler sets up and releases the ball, then hands over to the batter for the shot.</li>
          <li>On a computer, one player can bowl with the keyboard while the other bats with the mouse or a controller.</li></ul></section>
        <section><h4>Tips</h4><ul><li>The field map (top right) shows every fielder. Gold dots are on the boundary. Tap it between balls for a bigger view.</li><li>Tap the score bar for the full scorecard.</li><li>Your match is saved after every ball. Close the game whenever you like and resume from the home screen.</li><li>LBW decisions can be reviewed with DRS when you have reviews left.</li><li>Tap the screen to skip pauses between balls.</li></ul></section>
      </div></div>`, { back: () => this.home(), tut: () => this.startTutorial() }, 'solid');
  }

  // ------------------------------------------------------------ match flow
  startMatch(cfg, opts = {}) {
    const id = ++this.flow;
    this.au.init();
    this.match = new Match(cfg);
    this.match.favor = cfg.career || null;
    this.fast = false; this.fieldPreset = 'auto'; this.specialOn = false;
    this.applyKit(cfg);
    this.w.stadium.drawScreen({ title: `${cfg.teams[0].code} v ${cfg.teams[1].code}`, line1: cfg.test ? `${cfg.test.days}-day Test` : cfg.mode === 'wc' ? 'World Cup' : cfg.mode === 'challenge' ? 'Challenge' : `${cfg.overs}-over match`, line2: 'Maidaan' });
    this.ui.clear(); this.ui.closeModal();
    this.hud.show(false);
    this.state = 'pre';
    this.play.phase = 'idle';
    this.w.setCam('menu');
    if (opts.skipToss) return this.beginInnings(opts.batFirst ?? 0, opts.inningsOpts);
    this.w.setCam('flyover', { cut: true });
    this.lineups(id, () => {
      if (cfg.userTeam == null || cfg.career) {
        const bat = Math.random() < 0.5 ? 0 : 1;
        this.ui.toast(`${cfg.teams[1 - bat].name} won the toss and chose to bowl`, 2200);
        this.wait(1.2, false).then(() => id === this.flow && this.beginInnings(bat));
        return;
      }
      this.toss(id);
    });
  }

  // team sheets while the camera sweeps the ground
  lineups(id, next) {
    const m = this.match;
    const role = { BAT: 'BAT', AR: 'ALL', WK: 'WK', BWL: 'BWL' };
    const col = (t, who) => `<div class="xi" style="--c1:${t.c1};--c2:${t.c2}"><div class="xh">${badge(t)}<b>${esc(t.name)}</b><span>${esc(who)}</span></div>
      <ol>${t.players.map((p) => {
        const bt = BOWL_TYPES[p.bowlType];
        const skill = p.role === 'BWL' ? p.bowl : p.role === 'AR' ? Math.round((p.bat + p.bowl) / 2) : p.bat;
        return `<li class="${p.id === m.cfg.career ? 'me' : ''}"><span class="nm">${p.id === m.cfg.career ? '★ ' : ''}${esc(shortName(p.name))}${p.role === 'WK' ? ' †' : ''}${p.bats === 'L' ? ' <small>LHB</small>' : ''}</span><span class="rl r-${p.role}">${role[p.role] || p.role}</span><span class="tp">${p.canBowl && p.role !== 'WK' && bt ? esc(bt.label.replace('Right-arm ', 'R ').replace('Left-arm ', 'L ')) : ''}</span><b>${skill}</b></li>`;
      }).join('')}</ol></div>`;
    const U = m.cfg.userTeam;
    const who = (i) => (U == null ? `Team ${i + 1}` : i === U ? (m.cfg.career ? 'Your club' : 'Your XI') : 'Opposition');
    let done = false;
    const go = () => { if (done || id !== this.flow) return; done = true; this.ui.closeModal(); next(); };
    this.ui.modal(`<h3>Line-ups</h3><div class="cb"><div class="xis">${col(m.teams[0], who(0))}${col(m.teams[1], who(1))}</div>${m.cfg.career ? '<p class="note">★ is you. You play only your own balls; everything else is simulated.</p>' : ''}</div>
      <div class="cf"><button class="btn pri" data-act="go">${U == null || m.cfg.career ? 'Start' : 'To the toss'}</button></div>`, { go }, true);
    if (U == null) this.wait(6, false).then(go);
  }

  toss(id) {
    const m = this.match, U = m.teams[m.cfg.userTeam], O = m.teams[1 - m.cfg.userTeam];
    const card = this.ui.modal(`<h3>The toss</h3><div class="cb"><div class="toss" style="height:auto">
      <div class="coin" id="coin">${badge(U)}</div><p>${m.cfg.twoPlayer ? `Player 1 (${esc(U.name)}), make the call.` : `${esc(U.name)} captain, make the call.`}</p>
      <div class="row2"><button class="btn pri" data-act="call" data-arg="H">Heads</button><button class="btn pri" data-act="call" data-arg="T">Tails</button></div></div></div>`, {
      call: async (c) => {
        this.au.click();
        const coin = card.querySelector('#coin');
        coin.classList.add('spin');
        const res = Math.random() < 0.5 ? 'H' : 'T';
        await this.wait(1.4, false);
        if (id !== this.flow) return;
        coin.textContent = res === 'H' ? 'H' : 'T';
        const won = c === res;
        const body = card.querySelector('.toss');
        if (won) {
          body.innerHTML = `<div class="coin">${res}</div><h3>You won the toss!</h3><p>What will you do first?</p><div class="row2"><button class="btn go" data-act="choose" data-arg="bat">Bat</button><button class="btn pri" data-act="choose" data-arg="bowl">Bowl</button></div>`;
          this.ui.bind(body, { choose: (ch) => { this.ui.closeModal(); this.beginInnings(ch === 'bat' ? m.cfg.userTeam : 1 - m.cfg.userTeam); } });
        } else if (m.cfg.twoPlayer) {
          body.innerHTML = `<div class="coin">${res}</div><h3>Player 2 won the toss</h3><p>${esc(O.name)}, what will you do first?</p><div class="row2"><button class="btn go" data-act="choose" data-arg="bat">Bat</button><button class="btn pri" data-act="choose" data-arg="bowl">Bowl</button></div>`;
          this.ui.bind(body, { choose: (ch) => { this.ui.closeModal(); this.beginInnings(ch === 'bat' ? 1 - m.cfg.userTeam : m.cfg.userTeam); } });
        } else {
          const aiBat = Math.random() < 0.4;
          body.innerHTML = `<div class="coin">${res}</div><h3>${esc(O.name)} won the toss</h3><p>They have chosen to ${aiBat ? 'bat' : 'bowl'} first.</p><div class="row2"><button class="btn go" data-act="ok">Let's play</button></div>`;
          this.ui.bind(body, { ok: () => { this.ui.closeModal(); this.beginInnings(aiBat ? 1 - m.cfg.userTeam : m.cfg.userTeam); } });
        }
      },
    });
  }

  beginInnings(batIdx, opts = {}) {
    this.match.startInnings(batIdx, opts);
    this.inningsStarted();
  }
  inningsStarted() {
    const m = this.match;
    this.hud.show(true);
    this.hud.update(m);
    const inn = m.inn;
    if (m.cfg.twoPlayer) this.ui.toast(`${this.pName(inn.batIdx)} (${inn.bat.code}) bats · ${this.pName(inn.bowlIdx)} (${inn.bowl.code}) bowls${inn.target != null ? ` · target ${inn.target}` : ''}`, 2800);
    else if (inn.target != null && !m.cfg.challenge && !m.cfg.test) this.ui.toast(`${inn.bat.name} need ${inn.target} to win${inn.so ? ' (Super Over)' : ''}`, 2400);
    if (m.cfg.test && !m.cfg.twoPlayer) this.ui.toast(`Day ${m.testDay()} · ${inn.bat.name} ${['1st', '2nd', '3rd', '4th'][m.innings.length - 1]} innings${inn.followOn ? ' (follow-on)' : ''}${inn.target != null ? ` · need ${inn.target} to win` : ''}`, 2600);
    this.w.stadium.drawScreen({ title: `${inn.bat.code} ${inn.runs}/${inn.wkts}`, line1: inn.so ? 'SUPER OVER' : m.cfg.test ? `Day ${m.testDay()}` : inn.target ? `Target ${inn.target}` : `${m.cfg.overs} overs`, line2: inn.bowl.name });
    this.beginOver();
  }

  beginOver() {
    const m = this.match, inn = m.inn;
    if (this.careerSim()) return;
    if (!inn.bowler) {
      const ch = m.cfg.challenge;
      const filt = (list) => {
        if (ch && ch.spinOnly) return list.filter((p) => !(BOWL_TYPES[p.bowlType] || {}).pace);
        if ((ch && ch.paceOnly) || m.cfg.netsType === 'pace') return list.filter((p) => (BOWL_TYPES[p.bowlType] || {}).pace);
        if (m.cfg.netsType === 'spin') return list.filter((p) => !(BOWL_TYPES[p.bowlType] || {}).pace);
        return list;
      };
      if (this.userBowls()) return this.bowlerPicker();
      let pool = filt(m.eligibleBowlers(inn));
      if (!pool.length) pool = filt(inn.bowl.players.filter((p) => p.canBowl && p !== inn.lastBowler));
      if (!pool.length) pool = inn.bowl.players.filter((p) => p.canBowl);
      const sugg = m.aiPickBowler(inn);
      m.setBowler(pool.includes(sugg) ? sugg : pool.sort((a, b) => b.bowl - a.bowl)[0]);
    }
    this.nextBall();
  }

  bowlerPicker() {
    const m = this.match, inn = m.inn;
    const max = m.fmt.maxBowlerOvers;
    const sugg = m.aiPickBowler(inn);
    const list = inn.bowl.players.filter((p) => p.canBowl && p.role !== 'WK');
    const items = list.map((p) => {
      const s = inn.bowlers.get(p.id);
      const ov = m.oversBowled(inn, p);
      const ok = p !== inn.lastBowler && ov < max;
      const bt = BOWL_TYPES[p.bowlType];
      return `<button class="li ${p === sugg ? 'on' : ''}" data-act="pick" data-arg="${p.id}" ${ok ? '' : 'disabled'}><div><b>${esc(p.name)}</b><br><span>${esc(bt.label)} · rating ${p.bowl}</span></div><div class="r">${s ? `${s.wkts}-${s.runs}` : '0-0'}<br><span>${fmtOvers(s ? s.balls : 0)}${max < 999 ? `/${max}` : ''} ov</span></div></button>`;
    }).join('');
    this.ui.modal(`<h3>Choose your bowler</h3><div class="cb"><p>${m.cfg.test ? `Over ${Math.floor(inn.balls / 6) + 1} · day ${m.testDay()}. Rest bowlers between spells.` : `Over ${Math.floor(inn.balls / 6) + 1} of ${inn.overs}.`} The suggested bowler is highlighted.</p><div class="list">${items}</div></div>`, {
      pick: (id) => {
        const p = list.find((x) => x.id === id);
        if (!p) return;
        this.ui.closeModal(); m.setBowler(p); this.au.click(); this.nextBall();
      },
    });
  }

  nextBall() {
    const m = this.match, inn = m.inn;
    if (this.careerSim()) return;
    this.resolving = false;
    this.w.resetStumps(); this.w.clearHawk(); this.w.marker.visible = false; this.hud.hawk(null);
    const userBats = this.userBats(), userBowls = this.userBowls();
    const phase = m.phaseOf();
    const bt = BOWL_TYPES[inn.bowler.bowlType] || BOWL_TYPES.RM;
    const rrDiff = inn.target != null ? m.rrr() - m.crr() : 0;
    const preset = userBowls && this.fieldPreset !== 'auto' ? this.fieldPreset : aiFieldPreset(phase, inn.wkts, rrDiff, bt.pace);
    const diff = m.cfg.difficulty || 'pro';
    const ctx = {
      striker: m.strikerP(), nonStriker: m.nonStrikerP(), bowler: inn.bowler, keeper: m.keeper(), fieldingXI: inn.bowl.players,
      userBats, userBowls, autoRun: !userBats || this.s.autoRun, difficulty: diff, pitch: m.cfg.pitch || 'balanced',
      powerplay: m.isPowerplay(), phase, fieldPreset: preset, freeHit: inn.freeHit, aggression: m.aggression(),
      runAggression: userBats ? 0.5 : clamp(m.aggression(), 0.2, 0.9), readyDelay: userBats ? 1.0 : m.cfg.userTeam == null ? 0.7 : 0.9,
      lastVariation: this.lastVar, test: !!m.cfg.test, care: m.cfg.test ? 0.7 : 1,
      customField: userBowls && this.fieldPreset === 'custom' ? (store.get('customField', {})[bt.pace ? 'pace' : 'spin'] || null) : null,
      catchBias: m.cfg.twoPlayer ? 0 : userBats ? ({ easy: -0.1, pro: -0.02, legend: 0.02 })[diff] : userBowls ? ({ easy: 0.06, pro: 0.02, legend: 0 })[diff] : 0,
    };
    this.play.setup(ctx);
    this.rec = []; this.recT = -1;
    this.w.setCam('broadcast', { cut: true });
    this.hud.update(m);
    this.state = 'match';
    this.setupControls();
    this.updateRadar(false);
    this.ballsSeen++;
    this.saveMatch();
  }

  setupControls() {
    const p = this.play;
    this.runBtn = null; this.backBtn = null; this.chargeBtn = null;
    this.hud.chips(null); this.hud.meter(null); this.w.target.visible = false; this.hud.leftButtons('');
    const twoP = this.match && this.match.cfg.twoPlayer;
    this.ctl2p = twoP ? (this.bowlTurn() ? 'bowl' : 'bat') : null;
    if (this.userBats() && !this.bowlTurn()) {
      const sp = this.specialOn;
      this.hud.controls(`<div class="crow"><button class="cbtn sm spec ${sp ? 'on' : ''}" data-act="spec" aria-label="Special shots">⚡<small>${sp ? 'special' : 'special'}</small></button><button class="cbtn sm loft ${this.loftOn ? 'on' : ''}" data-act="loft">Loft<small>${this.loftOn ? 'on' : 'off'}</small></button></div>
        <div class="crow"><button class="cbtn back2" data-act="back">Back</button><button class="cbtn run" data-act="run">Run</button></div>`, {
        loft: () => { this.loftOn = !this.loftOn; this.au.click(); this.setupControls(); },
        spec: () => this.toggleSpecial(),
        run: () => this.play.callRun(), back: () => this.play.sendBack(),
      });
      this.runBtn = this.hud.ctrlEl.querySelector('.run'); this.backBtn = this.hud.ctrlEl.querySelector('.back2');
      this.hud.leftButtons(`<button class="cbtn sm charge" data-act="charge" aria-label="Charge down the pitch">⇡ Charge</button>`, { charge: () => this.doCharge() });
      this.chargeBtn = this.hud.lbtnEl.querySelector('.charge');
      const showHint = this.ballsSeen < 8;
      this.hud.hint(!showHint ? '' : isTouch()
        ? (sp ? '<b>⚡ on:</b> swipe toward a coloured zone on the field map' : '<b>Swipe</b> where you want to hit · swipe <b>up</b> during the run-up to charge')
        : '<span class="kbd">←↑→↓</span> aim · <span class="kbd">Space</span> drive · <span class="kbd">Shift</span> loft · <span class="kbd">V</span> special · <span class="kbd">C</span> charge · <span class="kbd">R</span> run');
    } else if (this.userBowls()) {
      const bw = this.match.inn.bowler;
      const bt = BOWL_TYPES[bw.bowlType] || BOWL_TYPES.RM;
      const vars = bt.pace ? PACE_VARIATIONS : spinVariations(bw.bowlType);
      if (!vars.find((v) => v.key === this.bowlSel.variation)) this.bowlSel.variation = 'stock';
      if (!this.bowlSel.target || this.bowlSel.bowler !== bw.id || this.bowlSel.hand !== p.hand) {
        this.bowlSel.target = { x: p.offSign * 0.18, z: S_STUMPS_Z + (bt.pace ? 6.2 : 4.6) };
        this.bowlSel.bowler = bw.id; this.bowlSel.hand = p.hand;
      }
      this.vars = vars;
      this.hud.chips(vars, this.bowlSel.variation, { chip: (k) => this.selectVariation(k) });
      this.setMarker(this.bowlSel.target.x, this.bowlSel.target.z);
      this.hud.controls(`<button class="cbtn" data-act="field">Field<small>${this.fieldPreset}</small></button><button class="cbtn run" data-act="bowl">Bowl</button>`, {
        field: () => {
          const order = ['auto', 'attack', 'balanced', 'defend', 'custom'];
          this.fieldPreset = order[(order.indexOf(this.fieldPreset) + 1) % order.length]; this.au.click();
          if (this.fieldPreset === 'custom') { this.startFieldEdit(); this.setupControls(); return; }
          this.ui.toast(`Field: ${this.fieldPreset} (from next ball)`); this.setupControls();
        },
        bowl: () => this.bowlPress(),
      });
      this.hud.hint((twoP ? `<b>${this.pName(this.match.inn.bowlIdx)} bowling:</b> ` : '') + (isTouch() ? '<b>Drag</b> the marker · pick a ball · <b>BOWL</b> · tap in the <b>green</b>' : '<span class="kbd">1-8</span> ball · mouse/arrows place marker · <span class="kbd">Space</span> bowl, then again in the green'));
      if (twoP) { this.hud.leftButtons('<button class="cbtn sm charge" data-act="charge" aria-label="Batter: charge down the pitch">⇡ Charge</button>', { charge: () => this.doCharge() }); this.chargeBtn = this.hud.lbtnEl.querySelector('.charge'); }
    } else {
      this.hud.hint('');
      this.hud.controls(`<button class="cbtn ${this.fast ? 'run' : ''}" data-act="fast">${this.fast ? '3×' : '1×'}<small>speed</small></button>`, {
        fast: () => { this.fast = !this.fast; this.setupControls(); },
      });
    }
  }

  toggleSpecial() {
    this.specialOn = !this.specialOn; this.au.click();
    this.setupControls(); this.updateRadar(false);
    // show the zones large until the bowler runs in
    if (this.s.radar) this.hud.setBig(this.specialOn && (this.play.phase === 'ready' || this.play.phase === 'deadwait'));
    if (this.specialOn && !store.get('seenSpecial', false)) {
      store.set('seenSpecial', true);
      this.ui.toast('⚡ Special shots: swipe toward a zone on the field map', 2600);
    }
  }
  doCharge() {
    const p = this.play;
    if (!this.userBats()) return;
    if (this.match.cfg.twoPlayer && !['ready', 'runup', 'delivery'].includes(p.phase)) return;
    if (p.charge()) { this.au.click(); }
  }
  // ---- field editor (bowling side, between balls)
  startFieldEdit() {
    const p = this.play;
    if (!this.userBowls() || p.phase !== 'ready') return;
    const key = p.pace ? 'pace' : 'spin';
    const all = store.get('customField', {});
    if (!all[key]) { all[key] = p.fielders.filter((f) => f.role === 'F').map((f) => toPolar(f.x, f.z, p.offSign)); store.set('customField', all); }
    else {
      // apply the saved layout to this ball straight away
      const F = p.fielders.filter((f) => f.role === 'F');
      all[key].forEach((pt, i) => { const f = F[i]; if (!f) return; const r = pt.th * Math.PI / 180; const dx = p.offSign * Math.sin(r), dz = Math.cos(r); p.moveFielder(f, dx * pt.d, S_STUMPS_Z + dz * pt.d); f.posKey = nearestPos(pt.th, pt.d); });
    }
    this.editingField = true;
    this.hud.setBig(true); this.hud.radarEl.classList.add('edit');
    this.updateRadar(false);
    this.hud.hint('<b>Drag fielders</b> on the map, then tap <b>Done</b>');
  }
  endFieldEdit() {
    this.editingField = false;
    this.hud.radarEl.classList.remove('edit'); this.hud.setBig(false);
    this.updateRadar(false);
    this.hud.hint('');
    this.ui.toast('Custom field saved', 1200);
  }
  onFieldDrag(i, x, z, final) {
    const p = this.play, f = p.fielders[i];
    if (!f || f.role !== 'F' || p.phase !== 'ready') return;
    // keep inside the rope and off the pitch
    const bf = (x * x) / (62 * 62) + (z * z) / (68 * 68);
    if (bf > 0.88) { const k = Math.sqrt(0.88 / bf); x *= k; z *= k; }
    if (Math.abs(x) < 2.2 && Math.abs(z) < 12.5) x = (x < 0 ? -1 : 1) * 2.2;
    const out = !inCircle(x, z);
    const others = p.fielders.filter((o) => o.role === 'F' && o !== f && !inCircle(o.x, o.z)).length;
    const lim = maxOutside(this.match.isPowerplay(), !!this.match.cfg.test);
    if (out && others >= lim) { if (final) this.ui.toast(`Only ${lim} fielders allowed outside the circle${lim === 2 ? ' in the powerplay' : ''}`, 1600); return; }
    p.moveFielder(f, x, z);
    const pol = toPolar(x, z, p.offSign);
    f.posKey = nearestPos(pol.th, pol.d);
    if (final) {
      const key = p.pace ? 'pace' : 'spin';
      const all = store.get('customField', {});
      all[key] = p.fielders.filter((o) => o.role === 'F').map((o) => toPolar(o.x, o.z, p.offSign));
      store.set('customField', all);
    }
    this.updateRadar(false);
  }
  selectVariation(k) {
    this.bowlSel.variation = k; this.au.click();
    const p = this.play;
    if (k === 'yorker') this.setMarker(p.offSign * 0.05, S_STUMPS_Z + 1.5);
    if (k === 'bouncer') this.setMarker(-p.offSign * 0.1, S_STUMPS_Z + 11.2);
    this.hud.chips(this.vars, k, { chip: (kk) => this.selectVariation(kk) });
  }
  setMarker(x, z) {
    x = clamp(x, -1.5, 1.5); z = clamp(z, S_STUMPS_Z - 0.2, 3.2);
    this.bowlSel.target = { x, z };
    this.w.target.position.set(x, 0.025, z); this.w.target.visible = true;
    const p = this.play;
    const od = x * p.offSign;
    const line = od > 0.55 ? 'wide outside off' : od > 0.14 ? 'outside off' : od > -0.14 ? 'at the stumps' : od > -0.4 ? 'leg stump' : 'down leg';
    this.hud.hint(`<b>${esc(lengthName(z))}</b>, ${line}`);
  }
  bowlPress() {
    const p = this.play;
    if (p.phase === 'ready') {
      if (this.editingField) this.endFieldEdit();
      this.au.init();
      this.lastVar = this.bowlSel.variation;
      p.startBowl({ variation: this.bowlSel.variation, target: this.bowlSel.target });
      this.hud.chips(null); this.hud.hint('');
      this.hud.controls(`<button class="cbtn run" data-act="rel">Release</button>`, { rel: () => this.meterPress() });
    } else if (p.phase === 'runup') this.meterPress();
  }
  meterPress() { const r = this.play.meterPress(); if (r) this.hud.controls('', {}); }

  // ------------------------------------------------------------ input
  swipeDir(dx, dy) {
    const cam = this.w.camera;
    const R = new V3().setFromMatrixColumn(cam.matrixWorld, 0); R.y = 0; R.normalize();
    const F = new V3().setFromMatrixColumn(cam.matrixWorld, 2); F.y = 0; F.normalize();
    return R.multiplyScalar(dx).add(F.multiplyScalar(dy));
  }
  keyDir() {
    const { kx, ky } = this.input.dir();
    if (!kx && !ky) return null;
    const cam = this.w.camera;
    const R = new V3().setFromMatrixColumn(cam.matrixWorld, 0); R.y = 0; R.normalize();
    if (this.s.keys === 'screen') { const F = new V3().setFromMatrixColumn(cam.matrixWorld, 2); F.y = 0; F.normalize(); return R.multiplyScalar(kx).add(F.multiplyScalar(-ky)); }
    return R.multiplyScalar(kx).add(new V3(0, 0, ky));
  }
  groundAt(cx, cy) {
    const el = this.w.renderer.domElement, r = el.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.w.camera);
    const out = new V3();
    return this.ray.ray.intersectPlane(this.plane, out) ? out : null;
  }
  shoot(kind, dir, ts) {
    const p = this.play;
    const theta = dir ? dirTheta(dir.x, dir.z, p.offSign) : 0;
    const shot = { kind, theta: kind === 'defend' ? clamp(theta, -40, 40) : theta };
    if (kind === 'special') { shot.special = specialFor(theta, !p.pace); shot.loft = this.loftOn; }
    if (p.shot && this.provisional) { if (p.amendShot(shot)) { this.provisional = false; return; } }
    if (p.phase !== 'delivery' || p.shot) return;
    p.registerShot(shot, this.gameTimeAt(ts));
    this.provisional = false;
  }
  onPointer(type, pt, e) {
    this.au.init();
    if (this.state === 'replay' && type === 'down') { this.skipReplay(); return; }
    if (type === 'down' && this.waiting && this.state === 'match' && this.play.phase === 'deadwait') { this.skipWait(); return; }
    if (this.state !== 'match' || this.paused || this.ui.modalOpen) return;
    const p = this.play;
    if (this.userBats() && !this.bowlTurn()) {
      const early = p.phase === 'ready' || p.phase === 'runup';
      if (type === 'swipe' && (early || (p.phase === 'delivery' && !p.shot && p.t - p.relT < 0.1))) {
        // swipe up before the ball arrives = dance down the pitch
        if (-pt.dy > Math.abs(pt.dx) * 1.2) { this.doCharge(); return; }
        if (early) return;
      }
      if (type === 'down' && p.phase === 'delivery' && !p.shot) {
        if (p.registerShot({ kind: 'defend', theta: 0 }, this.gameTimeAt(pt.t0))) this.provisional = true;
      } else if (type === 'swipe') {
        const dir = this.swipeDir(pt.dx, pt.dy);
        const kind = this.specialOn ? 'special' : pt.speed > 380 ? (this.loftOn ? 'loft' : 'ground') : 'push';
        this.shoot(kind, dir, pt.t0);
      }
      return;
    }
    if (this.userBowls()) {
      if (p.phase === 'ready' && (type === 'down' || type === 'move')) {
        const g = this.groundAt(pt.x, pt.y);
        if (g && Math.abs(g.x) < 2.2 && g.z > S_STUMPS_Z - 1.5 && g.z < 5) this.setMarker(g.x, g.z);
      } else if (p.phase === 'runup' && type === 'down') this.meterPress();
    }
  }
  onKey(code, down, e) {
    if (!down) return;
    this.au.init();
    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'replay') return this.skipReplay();
      if (this.ui.modalOpen && this.paused) { this.resume(); return; }
      if (this.state === 'match') this.pause();
      return;
    }
    if (this.state === 'replay' && (code === 'Space' || code === 'Enter')) return this.skipReplay();
    if (this.state !== 'match' || this.paused || this.ui.modalOpen) return;
    const p = this.play;
    if (this.play.phase === 'deadwait' && this.waiting && (code === 'Space' || code === 'Enter')) { this.skipWait(); return; }
    if (this.match.cfg.twoPlayer && this.bowlTurn() && code === 'KeyC') { this.doCharge(); return; }
    if (this.userBats() && !this.bowlTurn()) {
      const kinds = { Space: 'ground', ShiftLeft: 'loft', ShiftRight: 'loft', KeyQ: 'push', KeyE: 'defend', KeyJ: 'defend', KeyK: 'ground', KeyX: 'loft', KeyV: 'special' };
      if (kinds[code]) { if (p.phase === 'delivery') this.shoot(kinds[code], this.keyDir(), e.timeStamp); return; }
      if (code === 'KeyC') { this.doCharge(); return; }
      if (code === 'KeyZ') { this.toggleSpecial(); return; }
      if (code === 'KeyR' || code === 'Enter') p.callRun();
      if (code === 'KeyF' || code === 'Backspace') p.sendBack();
      if (code === 'KeyL') { this.loftOn = !this.loftOn; this.setupControls(); }
      return;
    }
    if (this.userBowls()) {
      const n = code.startsWith('Digit') ? +code.slice(5) : 0;
      if (n && this.vars && this.vars[n - 1] && p.phase === 'ready') this.selectVariation(this.vars[n - 1].key);
      if (p.phase === 'ready') {
        const t = this.bowlSel.target, st = 0.12;
        const R = new V3().setFromMatrixColumn(this.w.camera.matrixWorld, 0);
        if (code === 'ArrowLeft' || code === 'KeyA') this.setMarker(t.x - Math.sign(R.x || 1) * st, t.z);
        if (code === 'ArrowRight' || code === 'KeyD') this.setMarker(t.x + Math.sign(R.x || 1) * st, t.z);
        if (code === 'ArrowUp' || code === 'KeyW') this.setMarker(t.x, t.z - 0.4);
        if (code === 'ArrowDown' || code === 'KeyS') this.setMarker(t.x, t.z + 0.4);
      }
      if (code === 'Space' || code === 'Enter') this.bowlPress();
      if (code === 'KeyF') this.hud.ctrlEl.querySelector('[data-act=field]')?.click();
    }
  }

  // controller input during play (menus are handled by Pad itself)
  onPad(pressed, dpad, stick, ts) {
    this.au.init();
    const p = this.play;
    if (this.state === 'replay') { if (pressed(0) || pressed(1)) this.skipReplay(); return; }
    if (this.state !== 'match' || this.paused) return;
    if (p.phase === 'deadwait' && this.waiting && pressed(0)) { this.skipWait(); return; }
    const rev = this.hud.reviewEl;
    if (!rev.classList.contains('hide')) { if (pressed(0)) rev.querySelector('[data-act=yes]')?.click(); if (pressed(1)) rev.querySelector('[data-act=no]')?.click(); return; }
    if (this.userBats() && !this.bowlTurn()) {
      const dir = stick.x || stick.y ? this.swipeDir(stick.x, stick.y) : this.keyDir();
      if (p.phase === 'delivery') {
        const kind = pressed(0) ? 'ground' : pressed(2) ? 'loft' : pressed(1) ? 'defend' : pressed(6) ? 'push' : pressed(3) ? 'special' : null;
        if (kind) this.shoot(kind, dir, ts);
      }
      if (dpad.up || pressed(7)) this.doCharge();
      if (pressed(5)) p.callRun();
      if (pressed(4)) p.sendBack();
      if (pressed(8)) this.toggleSpecial();
      if (dpad.down) { this.loftOn = !this.loftOn; this.au.click(); this.setupControls(); }
      return;
    }
    if (this.userBowls()) {
      if (p.phase === 'ready') {
        const t = this.bowlSel.target;
        const sx = Math.sign(this.w.groundAxes().R.x || 1);
        if (stick.x || stick.y) this.setMarker(t.x + stick.x * sx * 0.025, t.z + stick.y * 0.09);
        if (dpad.left || dpad.right) this.setMarker(t.x + (dpad.right ? 1 : -1) * sx * 0.12, t.z);
        if (dpad.up || dpad.down) this.setMarker(t.x, t.z + (dpad.down ? 0.4 : -0.4));
        if ((pressed(4) || pressed(5)) && this.vars) {
          const i = this.vars.findIndex((v) => v.key === this.bowlSel.variation);
          this.selectVariation(this.vars[(i + (pressed(5) ? 1 : this.vars.length - 1)) % this.vars.length].key);
        }
        if (pressed(3)) this.hud.ctrlEl.querySelector('[data-act=field]')?.click();
        if (pressed(0)) this.bowlPress();
      } else if (p.phase === 'runup' && pressed(0)) this.meterPress();
      return;
    }
    if (pressed(0)) { this.fast = !this.fast; this.setupControls(); }
  }

  // ------------------------------------------------------------ dead ball
  async onDead() {
    this.resolving = true;
    const id = this.flow;
    const m = this.match, inn = m.inn, p = this.play;
    const o = p.outcome;
    const batter = m.strikerP(), bowler = inn.bowler;
    const userSide = m.cfg.userTeam;
    this.hud.meter(null); this.hud.chips(null);
    if (o.lbw && o.lbw.appeal && !o.noBall && !inn.freeHit) { await this.lbwFlow(o); if (id !== this.flow) return; }
    const runsBefore = inn.runs;
    const ev = m.apply(o);
    this.hud.update(m);
    if (!ev.matchDone) this.saveMatch(); else this.clearSave();
    if (this.tut) this.tutCheck(o);
    const fieldWon = o.wicket ? inn.bowlIdx === userSide : null;
    // banners & sound
    const nets = m.cfg.nets;
    if (o.wicket) {
      const b = inn.batters.find((x) => x.p === o.wicket.batter);
      this.ui.banner('OUT', `${surname(o.wicket.batter.name)} ${b ? b.runs : ''} · ${dismissal({ ...o.wicket, bowler }).replace('&amp;', '&')}`, 'linear-gradient(90deg, transparent, rgba(198,40,40,.95) 15%, rgba(198,40,40,.95) 85%, transparent)');
      this.w.stadium.flashBoards('out'); this.w.cheer(1);
      if (userSide == null || fieldWon) this.au.cheer(1, 3); else this.au.groan();
    } else if (o.boundary === 6) this.ui.banner('SIX', `${surname(batter.name)} · ${o.shot ? o.shot.name : ''}`, 'linear-gradient(90deg, transparent, rgba(122,60,255,.95) 15%, rgba(122,60,255,.95) 85%, transparent)');
    else if (o.boundary === 4) this.ui.banner('FOUR', `${surname(batter.name)} · ${o.shot ? o.shot.name : ''}`);
    else if (o.wide) this.ui.toast('Wide');
    if (ev.freeHitNext) this.w.stadium.flashBoards('free');
    const line = commentary(o, { batter, bowler, dive: false });
    if (!this.tut) this.hud.ticker(line);
    if (o.wicket || o.boundary) this.au.say(line);
    for (const ms of ev.milestones) {
      this.ui.toast(milestoneLine(ms), 2600);
      if (ms.kind === 'bat') { const r = p.runners.find((x) => x.player === ms.p); if (r) r.setAnim('raiseBat', 0, 3); this.au.cheer(1, 3); }
    }
    this.w.stadium.drawScreen({ title: `${inn.bat.code} ${inn.runs}/${inn.wkts}`, line1: `${fmtOvers(inn.balls)} overs`, line2: o.wicket ? 'WICKET' : o.boundary === 6 ? 'SIX!' : o.boundary === 4 ? 'FOUR!' : inn.target ? `Need ${Math.max(0, inn.target - inn.runs)}` : '' });
    this.trackRecords(o, batter);
    const watchFast = userSide == null && this.fast;
    const big = o.wicket || o.boundary;
    await this.wait(nets ? 0.9 : big ? 2.0 : watchFast ? 0.4 : 1.2);
    if (id !== this.flow) return;
    if (big && this.s.replays && !watchFast && !nets && this.rec.length > 10) { await this.playReplay(o); if (id !== this.flow) return; }
    if (ev.matchDone) return this.endMatch();
    if (ev.superOver) return this.superOverIntro(false);
    if (ev.soTie) return this.superOverIntro(true);
    if (ev.inningsDone) return this.inningsBreak();
    if (m.cfg.test) {
      if (ev.dayDone) {
        this.ui.banner('Stumps', `Day ${ev.dayDone} · ${inn.bat.code} ${inn.runs}/${inn.wkts}`, 'linear-gradient(90deg, transparent, rgba(120,84,30,.95) 15%, rgba(120,84,30,.95) 85%, transparent)');
        this.w.stadium.drawScreen({ title: 'STUMPS', line1: `Day ${ev.dayDone}`, line2: `${inn.bat.code} ${inn.runs}/${inn.wkts}` });
        await this.wait(2.4);
        if (id !== this.flow) return;
        this.ui.toast(`Day ${m.testDay()} · ${fmtOvers(m.ballsLeftToday())} overs today`, 1800);
      }
      const aiBats = userSide == null || (inn.batIdx !== userSide && !m.cfg.twoPlayer);
      if (ev.overDone && aiBats && m.aiShouldDeclare()) {
        const dev = m.declare();
        this.hud.update(m);
        this.ui.banner('Declared', `${inn.bat.name} ${inn.runs}/${inn.wkts}d`, 'linear-gradient(90deg, transparent, rgba(0,105,92,.95) 15%, rgba(0,105,92,.95) 85%, transparent)');
        await this.wait(2.4);
        if (id !== this.flow) return;
        if (dev.matchDone) { this.clearSave(); return this.endMatch(); }
        return this.inningsBreak();
      }
      const lead = m.lead(inn), left = m.ballsLeftMatch() / 6;
      if (ev.overDone && !aiBats && m.innings.length === 3 && !inn.followOn && !inn.declHint && lead > 0 && lead >= left * m.cfg.test.par * 0.9) {
        inn.declHint = true;
        this.ui.toast(`Lead ${lead} with ${Math.floor(left)} overs left: you can declare from the pause menu`, 3200);
      }
    }
    if (ev.overDone) {
      const last = inn.overHist[inn.overHist.length - 1];
      if (!nets) this.ui.toast(`End of over ${inn.balls / 6}: ${last.runs} run${last.runs === 1 ? '' : 's'} · ${inn.bat.code} ${inn.runs}/${inn.wkts}`, 1800);
      await this.wait(nets ? 0.3 : 0.9);
      if (id !== this.flow) return;
      return this.beginOver();
    }
    this.nextBall();
  }

  trackRecords(o, batter) {
    const m = this.match;
    if (m.cfg.userTeam == null || m.cfg.twoPlayer) return;
    const r = store.records();
    const inn = m.inn;
    if (inn.batIdx === m.cfg.userTeam) {
      if (o.boundary === 6) r.sixes++;
      if (o.boundary === 4) r.fours++;
      const b = inn.batters.find((x) => x.p === batter);
      if (b && b.runs > r.hs) { r.hs = b.runs; r.hsName = batter.name; }
    }
    store.saveRecords(r);
  }

  async lbwFlow(o) {
    const L = o.lbw, m = this.match, inn = m.inn;
    const out = !!(o.wicket && o.wicket.kind === 'lbw');
    this.ui.toast(out ? 'OUT — LBW' : 'NOT OUT', 1400);
    inn.revBat = inn.revBat ?? inn.reviews; inn.revBowl = inn.revBowl ?? inn.reviews;
    const batUser = this.userBats(), bowlUser = this.userBowls();
    let review = false;
    if (out && inn.revBat > 0) {
      if (batUser) review = await this.askReview(`Out LBW · ${inn.revBat} review${inn.revBat > 1 ? 's' : ''} left`);
      else review = !L.trueOut ? chance(0.8) : L.umpiresCall ? chance(0.3) : chance(0.08);
    } else if (!out && inn.revBowl > 0) {
      if (bowlUser) review = await this.askReview(`Not out · ${inn.revBowl} review${inn.revBowl > 1 ? 's' : ''} left`);
      else review = L.clear ? chance(0.8) : L.trueOut ? chance(0.35) : chance(0.04);
    }
    if (!review) return;
    await this.hawkEye(L, out);
    let overturn;
    if (out) overturn = !L.trueOut;
    else overturn = L.trueOut && !L.umpiresCall && L.impact === 'In line' && L.wickets === 'Hitting';
    const stays = !overturn;
    if (overturn) {
      if (out) { o.wicket = null; } else { o.wicket = { kind: 'lbw', batter: this.match.strikerP() }; o.lb = 0; o.runs = 0; o.byes = 0; }
      this.ui.banner('Overturned', out ? 'Not out' : 'Out', 'linear-gradient(90deg, transparent, rgba(0,137,123,.95) 15%, rgba(0,137,123,.95) 85%, transparent)');
    } else this.ui.banner('Umpire stays', out ? 'Out' : 'Not out', 'linear-gradient(90deg, transparent, rgba(60,60,60,.95) 15%, rgba(60,60,60,.95) 85%, transparent)');
    if (stays && !L.umpiresCall) { if (out) inn.revBat--; else inn.revBowl--; }
    await this.wait(1.6);
  }
  askReview(text) {
    return new Promise((res) => {
      const done = (v) => { this.hud.review(null); clearTimeout(tm); res(v); };
      const tm = setTimeout(() => done(false), 7000);
      this.hud.review(text, { yes: () => done(true), no: () => done(false) });
    });
  }
  async hawkEye(L, out) {
    const prev = this.state;
    this.state = 'hawk';
    this.w.hidePlayers = true;
    this.hud.ui.hudEl.classList.add('replaying');
    this.w.showHawk(L);
    this.w.setCam('hawk', { view: 'back', cut: true });
    const cls = (v) => (v === 'In line' || v === 'Hitting' ? 'ok' : v === "Umpire's call" ? 'uc' : 'no');
    this.hud.hawk([['Pitching', L.pitched, cls(L.pitched === 'Outside off' || L.pitched === 'Full toss' ? 'In line' : L.pitched)], ['Impact', L.impact, cls(L.impact)], ['Wickets', L.wickets, cls(L.wickets)]], `DRS · ${out ? 'Out' : 'Not out'} on field`);
    await this.wait(2.6, false);
    this.w.setCam('hawk', { view: 'side' });
    await this.wait(2.6, false);
    this.hud.hawk(null); this.w.clearHawk();
    this.w.hidePlayers = false;
    this.hud.ui.hudEl.classList.remove('replaying');
    this.w.setCam('broadcast', { cut: true });
    this.state = prev;
  }

  // ------------------------------------------------------------ replay
  playReplay(o) {
    return new Promise((res) => {
      const frames = this.rec.slice();
      if (frames.length < 5) return res();
      const contactIdx = frames.findIndex((f, i) => i > 0 && Math.hypot(f.ball[3], f.ball[5]) > 0 && f.ball[5] > 0.5);
      const wk = o.wicket;
      const first = wk && (wk.kind === 'bowled' || wk.kind === 'lbw') ? 'stump' : 'side';
      const second = wk && wk.kind === 'runout' ? 'high' : 'follow';
      this.replay = { frames, i: 0, t: frames[0].t, speed: 0.42, res, first, second, contactT: contactIdx > 0 ? frames[contactIdx].t : frames[Math.floor(frames.length / 3)].t, end: frames[frames.length - 1].t };
      this.state = 'replay';
      this.w.resetStumps();
      this.w.setCam('replay', { view: first, cut: true });
      this.hud.replayTag(true);
      this.ui.hudEl.classList.add('replaying');
    });
  }
  stepReplay(dt) {
    const R = this.replay;
    if (!R) return null;
    R.t += dt * R.speed;
    if (R.t >= R.end) { this.endReplay(); return null; }
    const F = R.frames;
    while (R.i < F.length - 2 && F[R.i + 1].t <= R.t) R.i++;
    const a = F[R.i], b = F[R.i + 1] || a;
    const u = b.t > a.t ? clamp((R.t - a.t) / (b.t - a.t), 0, 1) : 0;
    if (!R.switched && R.t > R.contactT + 0.25) { R.switched = true; this.w.setCam(R.second === 'follow' ? 'follow' : 'replay', { view: R.second, cut: true }); }
    const actors = a.actors.map((x, k) => {
      const y = b.actors[k] && b.actors[k].id === x.id && b.actors[k].ump === x.ump ? b.actors[k] : x;
      let df = y.face - x.face; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI;
      return { ...x, x: x.x + (y.x - x.x) * u, z: x.z + (y.z - x.z) * u, face: x.face + df * u, animT: y.anim === x.anim ? x.animT + (y.animT - x.animT) * u : x.animT };
    });
    const ball = a.ball.map((v, k) => v + (b.ball[k] - v) * u);
    return { actors, ball, stumps: u > 0.5 ? b.stumps : a.stumps };
  }
  skipReplay() { if (this.state === 'replay') this.endReplay(); }
  endReplay() {
    const R = this.replay;
    this.replay = null;
    this.state = 'match';
    this.hud.replayTag(false);
    this.ui.hudEl.classList.remove('replaying');
    this.w.setCam('broadcast', { cut: true });
    if (R) R.res();
  }

  // ------------------------------------------------------------ breaks & results
  // tied match (or tied Super Over): one more over each
  superOverIntro(again, redraw) {
    const m = this.match;
    this.state = 'break';
    this.breakFn = () => this.superOverIntro(again, true);
    this.saveMatch();
    const last = m.inn;
    // ICC: the side that batted second bats first in the Super Over
    const batFirst = last.batIdx;
    const T = m.teams[batFirst];
    const auto = m.cfg.userTeam == null;
    const go = () => { this.ui.closeModal(); m.startSuperOver(batFirst); this.inningsStarted(); };
    if (!redraw) {
      this.w.cheer(1.2); this.au.cheer(1.2, 2.5);
      this.ui.banner(again ? 'Tied again!' : 'Tied!', again ? 'Another Super Over' : 'Super Over', 'linear-gradient(90deg, transparent, rgba(255,140,0,.95) 15%, rgba(255,140,0,.95) 85%, transparent)');
    }
    const userBatsFirst = m.cfg.userTeam === batFirst;
    this.ui.modal(`<h3>${again ? 'Super Over tied' : 'Match tied'}</h3><div class="cb">
      <p style="font-size:19px;color:#fff">${again ? 'Still level. Another Super Over decides it.' : 'Scores are level. A Super Over decides the winner.'}</p>
      <p>One over each, two wickets. ${esc(T.name)} bat first.${m.cfg.userTeam != null ? (userBatsFirst ? ' Your three best hitters are padded up.' : ' Your best death bowler has the ball.') : ''}</p></div>
      <div class="cf"><button class="btn" data-act="card">Scorecard</button><button class="btn pri" data-act="go">Play Super Over</button></div>`, {
      card: () => this.showScorecard(true),
      go,
    });
    if (auto && !redraw) { const id = this.flow; this.wait(2.5, false).then(() => { if (id === this.flow && this.ui.modalOpen && this.state === 'break') go(); }); }
  }

  inningsBreak() {
    if (this.match.cfg.test) return this.testBreak();
    const m = this.match;
    const i1 = m.innings[0];
    this.state = 'break';
    this.breakFn = () => this.inningsBreak();
    this.saveMatch();
    if (m.inn.so && m.inn.target == null) {
      const s1 = m.inn;
      const chaseUser = m.cfg.userTeam != null && s1.bowlIdx === m.cfg.userTeam;
      this.ui.modal(`<h3>Super Over</h3><div class="cb">
        <div class="mini"><b>${esc(s1.bat.name)} ${s1.runs}/${s1.wkts}</b><span>${fmtOvers(s1.balls)} overs</span></div>
        <p style="font-size:20px;color:#fff;margin-top:12px">${esc(s1.bowl.name)} need <b style="color:var(--gold)">${s1.runs + 1}</b> off 6 balls.</p></div>
        <div class="cf"><button class="btn" data-act="card">Scorecard</button><button class="btn pri" data-act="go">${chaseUser ? 'Chase it' : m.cfg.userTeam == null ? 'Continue' : 'Defend it'}</button></div>`, {
        card: () => this.showScorecard(true),
        go: () => { this.ui.closeModal(); m.startSuperOver(s1.bowlIdx, s1.runs + 1); this.inningsStarted(); },
      });
      if (m.cfg.userTeam == null) { const id = this.flow; this.wait(2.5, false).then(() => { if (id === this.flow && this.ui.modalOpen && this.state === 'break') { this.ui.closeModal(); m.startSuperOver(s1.bowlIdx, s1.runs + 1); this.inningsStarted(); } }); }
      return;
    }
    if (m.cfg.challenge && m.cfg.challenge.role !== 'super') return this.endMatch();
    const userChase = m.cfg.userTeam != null && i1.bowlIdx === m.cfg.userTeam;
    this.ui.modal(`<h3>Innings break</h3><div class="cb">
      <div class="mini"><b>${esc(i1.bat.name)} ${i1.runs}/${i1.wkts}</b><span>${fmtOvers(i1.balls)} overs · run rate ${m.crr(i1).toFixed(2)}</span></div>
      <p style="font-size:20px;color:#fff;margin-top:12px">${esc(i1.bowl.name)} need <b style="color:var(--gold)">${i1.runs + 1}</b> to win from ${i1.overs * 6} balls.</p>
      ${chartPanel(m, i1, this.chartTab || 'wagon')}</div>
      <div class="cf"><button class="btn" data-act="card">Scorecard</button><button class="btn pri" data-act="go">${userChase ? 'Start the chase' : m.cfg.userTeam == null ? 'Continue' : 'Defend it'}</button></div>`, {
      card: () => this.showScorecard(true),
      chart: (k) => { this.chartTab = k; this.au.click(); this.inningsBreak(); },
      go: () => { this.ui.closeModal(); this.beginInnings(1 - i1.batIdx, m.cfg.challenge ? { wkts: m.cfg.challenge.wkts } : {}); },
    });
  }

  // Test match: between innings (follow-on choice, targets, time left)
  testBreak() {
    const m = this.match, I = m.innings, n = I.length, last = I[n - 1], T = m.cfg.test;
    this.state = 'break';
    this.breakFn = () => this.inningsBreak();
    this.saveMatch();
    const nx = m.nextTestInnings();
    const U = m.cfg.userTeam, twoP = m.cfg.twoPlayer;
    const ord = ['1st', '2nd', '3rd', '4th'];
    const nm = (i) => esc(m.teams[i].name);
    const cards = I.map((inn, k) => `<div class="mini"><b>${esc(inn.bat.code)} ${inn.runs}${inn.wkts >= 10 ? '' : `/${inn.wkts}${inn.declared ? 'd' : ''}`}</b><span>${ord[k]} innings · ${fmtOvers(inn.balls)} ov${inn.followOn ? ' · follow-on' : ''}</span></div>`).join('');
    let status = '', choice = null;
    if (n === 1) status = `${nm(nx.batIdx)} reply to ${last.runs}${last.wkts >= 10 ? '' : `/${last.wkts}d`}.`;
    else if (n === 2) {
      const ld = I[0].batIdx, lead = I[0].runs - last.runs;
      status = lead > 0 ? `${nm(ld)} lead by <b>${lead}</b> on first innings.` : lead < 0 ? `${nm(1 - ld)} lead by <b>${-lead}</b> on first innings.` : 'First-innings scores are level.';
      if (nx.followOnOption) {
        if (twoP || (U != null && ld === U)) choice = ld;
        else {
          if (m.foDecision == null) m.foDecision = m.aiEnforceFollowOn();
          status += m.foDecision ? ` They enforce the follow-on: ${nm(1 - ld)} bat again.` : ' They choose to bat again.';
        }
      }
    } else status = `${nm(nx.batIdx)} need <b>${nx.target}</b> to win.`;
    const enforce = choice == null && !!(nx.followOnOption && m.foDecision);
    const nextBat = enforce ? 1 - nx.batIdx : nx.batIdx;
    const userNext = U != null && !twoP ? (nextBat === U ? 'bat' : 'bowl') : null;
    const go = (fo) => { if (this.ui.modalOpen) this.ui.closeModal(); m.startTestInnings(nx, fo); this.inningsStarted(); };
    const btns = choice != null
      ? `<button class="btn" data-act="go" data-arg="bat">Bat again</button><button class="btn pri" data-act="go" data-arg="fo">Enforce follow-on</button>`
      : `<button class="btn pri" data-act="go">${userNext === 'bat' ? (n === 3 ? 'Start the chase' : 'Bat') : userNext === 'bowl' ? 'Bowl' : 'Continue'}</button>`;
    this.ui.modal(`<h3>${n === 1 ? 'End of the 1st innings' : n === 2 ? 'End of the first innings' : n === 3 ? 'Final innings' : 'Innings break'}</h3><div class="cb">
      <div class="inn2">${cards}</div>
      <p style="font-size:20px;color:#fff;margin-top:12px">${status}</p>
      ${choice != null ? `<p>${nm(choice)} lead by ${nx.followOnOption.lead}, past the follow-on mark of ${T.followOn}. Make them bat again straight away, or bat yourselves and set a target?</p>` : ''}
      <p>Day ${m.testDay()} of ${T.days} · ${Math.floor(m.ballsLeftMatch() / 6)} overs left in the match</p>
      ${chartPanel(m, last, this.chartTab || 'wagon')}</div>
      <div class="cf"><button class="btn" data-act="card">Scorecard</button>${btns}</div>`, {
      card: () => this.showScorecard(true),
      chart: (k) => { this.chartTab = k; this.au.click(); this.testBreak(); },
      go: (arg) => go(choice != null ? arg === 'fo' : enforce),
    }, true);
    if (U == null) { const id = this.flow; this.wait(3, false).then(() => { if (id === this.flow && this.state === 'break' && this.ui.modalOpen) go(enforce); }); }
  }

  endMatch() {
    const m = this.match;
    this.state = 'result';
    this.hud.hint(''); this.hud.controls('', {});
    const res = m.result || m.finishMatch();
    const ch = m.cfg.challenge;
    const userIdx = m.cfg.userTeam;
    const won = userIdx != null && res.winner === userIdx;
    let starsN = 0;
    if (ch) starsN = ch.stars(this.challengeResult(m, ch));
    this.clearSave();
    if (!m.booked) {
      m.booked = true;
      if (userIdx != null && !m.cfg.nets && !m.cfg.twoPlayer) { const r = store.records(); r.matches++; if (won) r.wins++; store.saveRecords(r); }
      if (won || userIdx == null) { this.w.cheer(1.4); this.w.startWave(); this.au.cheer(1.3, 4); }
      if (ch) saveStars(ch.id, starsN);
      if (m.cfg.mode === 'wc') {
        const wc = loadWC();
        const f = wc && wc.fixtures.find((x) => x.id === m.cfg.fixtureId);
        if (f && !f.res) { f.res = fixtureResult(m, f.a, f.b); advance(wc); simPending(wc); saveWC(wc); }
      }
      if (m.cfg.mode === 'league') m.careerSummary = this.leagueRecord(m);
    }
    const cs = m.careerSummary;
    let starsHtml = '';
    if (ch) starsHtml = `<div class="stars" style="font-size:42px;text-align:center">${'★'.repeat(starsN)}<i>${'★'.repeat(3 - starsN)}</i></div><p style="text-align:center">${esc(ch.goal)}</p>`;
    const wcBtn = m.cfg.mode === 'wc' || m.cfg.mode === 'league' ? '<button class="btn pri" data-act="wc">Continue</button>' : '';
    const title = ch ? (ch.stars(this.challengeResult(m, ch)) > 0 ? 'Challenge complete' : 'Challenge failed')
      : res.soPlayed ? `${m.teams[res.winner].name} win` : res.tie ? 'Match tied' : res.draw ? 'Match drawn' : res.winner == null ? 'No result' : `${m.teams[res.winner].name} win`;
    const motm = res.motm;
    const innHtml = m.innings.map((inn, k) => `<div class="mini"><b>${inn.so ? '<small style="color:var(--gold)">SUPER OVER</small> ' : ''}${esc(inn.bat.code)} ${inn.runs}/${inn.wkts}${inn.declared ? 'd' : ''}</b><span>${m.cfg.test ? `${['1st', '2nd', '3rd', '4th'][k]} inns · ` : ''}${fmtOvers(inn.balls)} ov${inn.followOn ? ' · follow-on' : ''}</span></div>`).join('');
    const userInn = m.innings.find((i) => i.batIdx === (userIdx ?? 0)) || m.innings[0];
    this.ui.modal(`<h3>${esc(title)}</h3><div class="cb">
      ${starsHtml}
      ${res.text && res.text.toLowerCase() !== String(title).toLowerCase() ? `<div class="result-big" style="font-size:22px;color:var(--muted)">${esc(res.text)}</div>` : ''}
      <div class="inn2">${innHtml}</div>
      ${motm && !ch ? `<div class="motm"><div><span>Player of the match</span><b>${esc(motm.p.name)}</b><span>${esc(motm.team.name)} · ${esc(motm.line)}</span></div></div>` : ''}
      ${cs ? `<div class="motm cs"><div><span>Your career · ${esc(cs.line)}</span><b>+${cs.xp} XP${cs.ups.length ? ` · level ${cs.level}!` : ''}</b>${cs.ups.length ? `<span>${esc(cs.ups.join(' · '))}</span>` : ''}</div></div>` : ''}
      ${chartPanel(m, userInn, this.chartTab || 'wagon')}</div>
      <div class="cf"><button class="btn" data-act="card">Scorecard</button>${ch ? '<button class="btn" data-act="retry">Retry</button><button class="btn pri" data-act="chal">Challenges</button>' : wcBtn || '<button class="btn" data-act="menu">Menu</button><button class="btn pri" data-act="again">Rematch</button>'}</div>`, {
      card: () => this.showScorecard(true),
      chart: (k) => { this.chartTab = k; this.au.click(); this.endMatch(); },
      menu: () => this.home(),
      again: () => this.startMatch({ ...m.cfg }),
      retry: () => this.startChallenge(ch),
      chal: () => this.challengesScreen(),
      wc: () => (m.cfg.mode === 'league' ? this.leagueHub() : this.worldCupHub()),
    }, true);
  }

  challengeResult(m, ch) {
    const userIdx = m.cfg.userTeam;
    if (ch.role === 'super') {
      const res = m.result;
      const [a, b] = m.innings;
      const won = res && res.winner === userIdx;
      return { won, margin: a && b ? Math.abs(a.runs - b.runs) : 0 };
    }
    const inn = m.innings[0];
    const sixes = inn.batters.reduce((s, b) => s + b.sixes, 0);
    const ballsLeft = inn.overs * 6 - inn.balls;
    if (ch.role === 'bat') {
      const won = ch.target ? inn.runs >= ch.target : true;
      return { won, runs: inn.runs, ballsLeft: won ? ballsLeft : 0, wktsLost: inn.wkts - ch.wkts, sixes };
    }
    const won = inn.runs < ch.target;
    return { won, conceded: inn.runs, wktsTaken: inn.wkts - ch.wkts };
  }

  showScorecard(stack) {
    const m = this.match; if (!m) return;
    const wasPaused = this.paused;
    if (this.state === 'match' && !stack && !this.paused) { this.paused = true; }
    let idx = m.innings.length - 1;
    const prevHtml = stack ? this.ui.modalEl.innerHTML : null;
    const render = () => {
      this.ui.modal(`<h3>Scorecard</h3><div class="tabs">${m.innings.map((inn, i) => `<button class="${i === idx ? 'on' : ''}" data-act="tab" data-arg="${i}">${inn.so ? 'SO ' : ''}${esc(inn.bat.code)} ${inn.runs}/${inn.wkts}</button>`).join('')}</div>
        <div class="cb">${scorecardHTML(m, idx)}</div><div class="cf"><button class="btn pri" data-act="close">Close</button></div>`, {
        tab: (a) => { idx = +a; render(); },
        close: () => {
          if (prevHtml) { this.ui.modalEl.innerHTML = prevHtml; this.rebindAfterStack(); }
          else { this.ui.closeModal(); if (!wasPaused) this.paused = false; }
        },
      }, true);
    };
    render();
  }
  rebindAfterStack() {
    // simplest: re-open the relevant break/result modal
    const m = this.match;
    if (this.state === 'result') this.endMatch();
    else if (this.state === 'break') (this.breakFn || (() => this.inningsBreak()))();
    else this.pause();
  }

  pause() {
    if (!this.match || this.state === 'result' || this.state === 'menu') return;
    this.paused = true;
    const m = this.match;
    const canSim = !m.cfg.challenge && !m.cfg.nets;
    const canDeclare = m.cfg.test && m.innings.length < 4 && !m.inn.closed && (m.cfg.twoPlayer || m.inn.batIdx === m.cfg.userTeam) && this.state === 'match';
    this.ui.modal(`<h3>Paused</h3><div class="cb"><div class="list two">
      <button class="li" data-act="resume"><b>Resume</b><span class="r">Esc</span></button>
      <button class="li" data-act="card"><b>Scorecard</b></button>
      <button class="li" data-act="cam"><b>Camera: ${this.s.camera === 'batter' ? 'Behind bat' : 'Broadcast'}</b><span class="r">switch</span></button>
      <button class="li" data-act="snd"><b>Sound: ${this.s.sound ? 'On' : 'Off'}</b><span class="r">switch</span></button>
      ${canDeclare ? `<button class="li" data-act="declare"><b>Declare innings</b><span class="r">${m.inn.runs}/${m.inn.wkts}</span></button>` : ''}
      ${canSim ? `<button class="li" data-act="simOver"><b>Simulate to end of over</b></button>${m.cfg.test ? '<button class="li" data-act="simDay"><b>Simulate to stumps</b></button>' : ''}<button class="li" data-act="simInn"><b>Simulate this innings</b></button>` : ''}
      ${m.cfg.nets ? '<button class="li" data-act="quit"><b>End nets session</b></button>'
    : m.cfg.userTeam == null ? '<button class="li" data-act="quit"><b>Quit to menu</b></button>'
      : '<button class="li" data-act="quit"><b>Save &amp; exit</b><span class="r">resume any time</span></button><button class="li" data-act="abandon"><b>Abandon match</b><span class="r">deletes the save</span></button>'}
      </div></div>`, {
      resume: () => this.resume(),
      card: () => this.showScorecardFromPause(),
      cam: () => { this.s.camera = this.s.camera === 'batter' ? 'broadcast' : 'batter'; this.w.settings.camera = this.s.camera; this.saveSettings(); this.pause(); },
      snd: () => { this.s.sound = !this.s.sound; this.au.setOn(this.s.sound); this.saveSettings(); this.pause(); },
      simOver: () => this.simNow(true),
      simDay: () => this.simNow('day'),
      simInn: () => this.simNow(false),
      declare: () => {
        const lead = m.lead(), left = Math.floor(m.ballsLeftMatch() / 6);
        this.ui.modal(`<h3>Declare?</h3><div class="cb"><p>${esc(m.inn.bat.name)} declare at <b style="color:#fff">${m.inn.runs}/${m.inn.wkts}</b>${lead != null ? `, ${lead >= 0 ? `leading by ${lead}` : `trailing by ${-lead}`}` : ''}, with ${left} overs left in the match. This can't be undone.</p></div><div class="cf"><button class="btn" data-act="no">Keep batting</button><button class="btn pri" data-act="yes">Declare</button></div>`, {
          no: () => this.pause(),
          yes: () => {
            this.ui.closeModal(); this.paused = false; this.flow++;
            this.resolving = true; this.play.phase = 'idle';
            const dev = m.declare();
            this.hud.update(m);
            this.ui.banner('Declared', `${m.inn.bat.name} ${m.inn.runs}/${m.inn.wkts}d`, 'linear-gradient(90deg, transparent, rgba(0,105,92,.95) 15%, rgba(0,105,92,.95) 85%, transparent)');
            if (dev.matchDone) { this.clearSave(); return this.endMatch(); }
            this.inningsBreak();
          },
        });
      },
      quit: () => { this.paused = false; if (m.cfg.mode === 'wc') this.worldCupHub(); else if (m.cfg.mode === 'league') this.leagueHub(); else this.home(); },
      abandon: () => {
        this.ui.modal(`<h3>Abandon match?</h3><div class="cb"><p>The saved progress for this match will be deleted.${m.cfg.mode === 'wc' ? ' Your World Cup fixture stays unplayed.' : m.cfg.mode === 'league' ? ' Your league fixture stays unplayed.' : ''}</p></div><div class="cf"><button class="btn" data-act="no">Keep playing</button><button class="btn red" data-act="yes">Abandon</button></div>`, {
          no: () => this.pause(),
          yes: () => { this.clearSave(); this.paused = false; if (m.cfg.mode === 'wc') this.worldCupHub(); else if (m.cfg.mode === 'league') this.leagueHub(); else this.home(); },
        });
      },
    });
  }
  showScorecardFromPause() {
    const m = this.match;
    let idx = m.innings.length - 1;
    const render = () => this.ui.modal(`<h3>Scorecard</h3><div class="tabs">${m.innings.map((inn, i) => `<button class="${i === idx ? 'on' : ''}" data-act="tab" data-arg="${i}">${inn.so ? 'SO ' : ''}${esc(inn.bat.code)} ${inn.runs}/${inn.wkts}</button>`).join('')}</div><div class="cb">${scorecardHTML(m, idx)}</div><div class="cf"><button class="btn pri" data-act="close">Back</button></div>`, { tab: (a) => { idx = +a; render(); }, close: () => this.pause() }, true);
    render();
  }
  resume() { this.ui.closeModal(); this.paused = false; this.lastTickPerf = performance.now(); }

  simNow(untilOver) {
    const m = this.match;
    this.ui.closeModal(); this.paused = false;
    this.flow++;
    if (this.play.phase !== 'deadwait' && m.inn.thisOver.length === 0 && !untilOver && false) { /* noop */ }
    // discard the ball in progress
    const ev = simulate(m, { untilOverEnd: untilOver === true, untilDayEnd: untilOver === 'day' });
    this.hud.update(m);
    if (ev && ev.matchDone) this.clearSave(); else this.saveMatch();
    this.resolving = true;
    this.play.phase = 'idle';
    if (ev && ev.matchDone) return this.endMatch();
    if (ev && ev.superOver) return this.superOverIntro(false);
    if (ev && ev.soTie) return this.superOverIntro(true);
    if (ev && ev.inningsDone) return this.inningsBreak();
    this.beginOver();
  }

  // ------------------------------------------------------------ tutorial
  startTutorial() {
    const user = TEAMS[store.get('team', 0)];
    const opp = TEAMS.filter((t) => t !== user).sort((a, b) => a.bowlR - b.bowlR)[0];
    this.startMatch({ teams: [user, opp], overs: 9999, userTeam: 0, difficulty: 'easy', pitch: 'flat', time: 'day', mode: 'nets', nets: true, netsType: 'pace', tutorial: true }, { skipToss: true, batFirst: 0 });
    this.tut = { i: 0 };
    this.loftOn = false; this.specialOn = false;
    this.showTut();
  }
  showTut() {
    const t = this.tut; if (!t) return;
    const step = TUT[t.i];
    this.hud.tutorial(t.i, TUT.length, isTouch() ? step.touch : step.keys, { skipTut: () => this.endTutorial(true) });
  }
  tutCheck(o) {
    const t = this.tut; if (!t) return;
    if (!TUT[t.i].ok(o)) return;
    t.i++;
    this.au.cheer(0.6, 1);
    if (t.i >= TUT.length) return this.endTutorial(false);
    this.ui.toast('✓ Nice!', 1100);
    this.showTut();
  }
  endTutorial(skipped) {
    store.set('tutDone', true);
    this.tut = null; this.hud.tutorial(null);
    if (skipped) return this.home();
    this.paused = true;
    this.ui.modal(`<h3>You're ready</h3><div class="cb"><p style="font-size:19px;color:#fff">That's batting covered: timing, running, lofted and special shots, and charging.</p>
      <p>To bowl: pick a delivery, drag the cyan marker for line and length, press <b>BOWL</b>, then tap while the needle is in the bright green.</p></div>
      <div class="cf"><button class="btn" data-act="menu">Menu</button><button class="btn" data-act="nets">Keep practising</button><button class="btn pri" data-act="play">Play a match</button></div>`, {
      menu: () => this.home(),
      nets: () => { this.ui.closeModal(); this.paused = false; },
      play: () => this.teamSetup('quick'),
    });
  }

  // ------------------------------------------------------------ modes
  startNets() {
    const S = this.sel;
    const user = TEAMS[S.a];
    const opp = TEAMS.filter((t) => t !== user).sort((a, b) => b.bowlR - a.bowlR)[0];
    this.startMatch({ teams: [user, opp], overs: 9999, userTeam: 0, difficulty: S.diff, pitch: S.pitch, time: S.time, mode: 'nets', nets: true, netsType: S.nb || 'pace' }, { skipToss: true, batFirst: 0 });
  }

  challengesScreen() {
    this.leaveMatch();
    const stars = challengeStars();
    const team = TEAMS[store.get('team', 0)];
    this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>Challenges</h2><span style="color:var(--muted)">Playing as ${badge(team)}</span></div>
      <div class="scr-b"><div class="list">${CHALLENGES.map((c) => `<button class="li" data-act="go" data-arg="${c.id}"><div><b>${esc(c.title)}</b><br><span>${esc(c.desc)}</span><br><span style="color:#d8e1f5">${esc(c.goal)}</span></div><div class="r stars">${'★'.repeat(stars[c.id] || 0)}<i>${'★'.repeat(3 - (stars[c.id] || 0))}</i></div></button>`).join('')}</div></div>`, {
      back: () => this.home(),
      go: (id) => this.startChallenge(CHALLENGES.find((c) => c.id === id)),
    }, 'solid');
  }
  startChallenge(ch) {
    const user = TEAMS[store.get('team', 0)];
    let opp = teamByCode(ch.opp); if (opp === user) opp = TEAMS.find((t) => t !== user);
    const cfg = { teams: [user, opp], overs: ch.overs, userTeam: 0, difficulty: this.s.difficulty, pitch: ch.pitch || 'balanced', time: 'night', mode: 'challenge', challenge: { ...ch, single: ch.role !== 'super' } };
    if (ch.role === 'super') return this.startMatch(cfg, { skipToss: true, batFirst: 0, inningsOpts: { wkts: ch.wkts } });
    const batFirst = ch.role === 'bat' ? 0 : 1;
    this.startMatch(cfg, { skipToss: true, batFirst, inningsOpts: { wkts: ch.wkts, target: ch.target ?? null } });
  }

  worldCupHub() {
    this.leaveMatch();
    const wc = loadWC();
    if (!wc) return this.teamSetup('wc');
    const T = (c) => teamByCode(c);
    const table = (g) => `<div class="grp"><h4>Group ${g}</h4><table class="table-wc"><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr></thead><tbody>${standings(wc, g).map((r, i) => `<tr class="${r.code === wc.user ? 'me' : ''}"><td>${i + 1}. ${esc(T(r.code).name)}</td><td>${r.p}</td><td>${r.w}</td><td>${r.l}</td><td>${r.pts}</td><td>${r.nrr >= 0 ? '+' : ''}${r.nrr.toFixed(2)}</td></tr>`).join('')}</tbody></table></div>`;
    const nf = nextUserFixture(wc);
    const alive = userAlive(wc);
    const sv = this.savedMatch();
    const resumable = sv && nf && sv.m.cfg.mode === 'wc' && sv.m.cfg.fixtureId === nf.id;
    const fxRow = (f) => `<div class="fx ${f.a === wc.user || f.b === wc.user ? 'me' : ''}"><div><b>${esc(T(f.a).name)} v ${esc(T(f.b).name)}</b><br><span style="color:var(--muted)">${f.stage === 'group' ? `Group ${f.g}` : f.stage === 'semi' ? 'Semi-final' : 'Final'}${f.res ? ` · ${esc(f.res.text)}` : ''}</span></div><div>${f.res ? `${f.res.sa}/${f.res.wa} · ${f.res.sb}/${f.res.wb}` : ''}</div></div>`;
    const ko = wc.fixtures.filter((f) => f.stage !== 'group');
    const recent = wc.fixtures.filter((f) => f.res && f.stage === 'group').slice(-6).reverse();
    let headline;
    if (wc.stage === 'done') headline = `<div class="trophy">🏆</div><div class="result-big" style="text-align:center">${esc(T(wc.champion).name)} are world champions${wc.champion === wc.user ? '!' : ''}</div>`;
    else if (nf) headline = `<div class="mini"><span>Next match · ${nf.stage === 'group' ? `Group ${nf.g}` : nf.stage === 'semi' ? 'Semi-final' : 'FINAL'}</span><b>${esc(T(nf.a).name)} v ${esc(T(nf.b).name)}</b><span>${wc.overs} overs a side</span></div>`;
    else if (!alive) headline = '<div class="mini"><b>Knocked out</b><span>Simulate the rest to see who lifts the trophy.</span></div>';
    else headline = '<div class="mini"><b>Waiting on other results</b></div>';
    this.ui.show(`<div class="scr-h"><button class="back live" data-act="back" aria-label="Back">‹</button><h2>World Cup</h2>${badge(T(wc.user))}</div>
      <div class="scr-b">${headline}
        <div class="inn2" style="margin-top:12px"><div>${table('A')}</div><div>${table('B')}</div></div>
        ${ko.length ? `<h4 style="margin:6px 0;letter-spacing:.2em;color:var(--muted)">KNOCKOUTS</h4>${ko.map(fxRow).join('')}` : ''}
        ${recent.length ? `<h4 style="margin:12px 0 6px;letter-spacing:.2em;color:var(--muted)">RESULTS</h4>${recent.map(fxRow).join('')}` : ''}
      </div>
      <div class="scr-f"><button class="btn" data-act="reset">New tournament</button>${wc.stage !== 'done' ? (nf ? (resumable ? '<button class="btn pri" data-act="resume">Resume match</button>' : '<button class="btn pri" data-act="play">Play next match</button>') : '<button class="btn pri" data-act="simall">Simulate the rest</button>') : ''}</div>`, {
      back: () => this.home(),
      resume: () => this.resumeMatch(),
      reset: () => { clearWC(); if (this.savedMatch() && this.savedMatch().m.cfg.mode === 'wc') this.clearSave(); this.teamSetup('wc'); },
      simall: () => { simPending(wc, true); for (let k = 0; k < 4; k++) { advance(wc); simPending(wc, true); } saveWC(wc); this.worldCupHub(); },
      play: () => {
        simPending(wc);
        const f = nextUserFixture(wc);
        if (!f) return this.worldCupHub();
        const userFirst = f.a === wc.user;
        const teams = userFirst ? [T(f.a), T(f.b)] : [T(f.b), T(f.a)];
        this.startMatch({ teams, overs: wc.overs, userTeam: 0, difficulty: this.s.wcDiff || this.s.difficulty, pitch: pick(['balanced', 'balanced', 'green', 'dusty', 'flat']), time: f.stage === 'final' ? 'night' : pick(['day', 'night', 'sunset']), mode: 'wc', fixtureId: f.id, superOver: true });
      },
    }, 'solid');
  }
}
Object.assign(Game.prototype, LeagueUI);
