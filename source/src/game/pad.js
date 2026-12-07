// Game controller support (standard mapping): batting, bowling and menu navigation.
// A drive · X loft · B block · LT push · Y special · RB run · LB back · RT or D-pad up charge
// D-pad down toggles loft · View/Select toggles special shots · Menu/Start pauses
export class Pad {
  constructor(game) {
    this.g = game; this.idx = null; this.prev = []; this.focus = null; this.navT = 0;
    window.addEventListener('gamepadconnected', (e) => {
      if (this.idx == null) this.idx = e.gamepad.index;
      game.ui.toast('Controller connected', 1600);
    });
    window.addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index === this.idx) this.idx = null; this.clearFocus(); });
  }
  get active() { return this.idx != null; }
  poll(now) {
    if (this.idx == null || !navigator.getGamepads) return;
    const gp = navigator.getGamepads()[this.idx];
    if (!gp) return;
    const b = gp.buttons.map((x) => x.pressed || x.value > 0.5);
    const prev = this.prev;
    this.prev = b;
    const pressed = (i) => !!b[i] && !prev[i];
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    const stick = { x: Math.abs(ax) > 0.28 ? ax : 0, y: Math.abs(ay) > 0.28 ? ay : 0 };
    const dpad = { up: pressed(12), down: pressed(13), left: pressed(14), right: pressed(15) };
    const ts = gp.timestamp && Math.abs(gp.timestamp - now) < 200 ? gp.timestamp : now;
    const G = this.g;
    const inMenu = G.ui.modalOpen || !['match', 'replay', 'hawk'].includes(G.state);
    if (inMenu) { this.menu(pressed, dpad, stick, now); return; }
    this.clearFocus();
    if (pressed(9)) { G.pause(); return; }
    G.onPad(pressed, dpad, stick, ts);
  }
  clearFocus() { if (this.focus) { this.focus.classList.remove('padfocus'); this.focus = null; } }
  setFocus(el) {
    if (this.focus === el) return;
    this.clearFocus(); this.focus = el;
    el.classList.add('padfocus');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* old browsers */ }
  }
  menu(pressed, dpad, stick, now) {
    const ui = this.g.ui;
    const root = ui.modalOpen ? ui.modalEl : ui.scrEl;
    const btns = [...root.querySelectorAll('button')].filter((el) => el.offsetParent !== null && !el.disabled);
    if (!btns.length) return;
    if (!btns.includes(this.focus)) this.setFocus(btns.find((x) => x.classList.contains('pri') || x.classList.contains('big')) || btns[0]);
    let dir = dpad.up ? [0, -1] : dpad.down ? [0, 1] : dpad.left ? [-1, 0] : dpad.right ? [1, 0] : null;
    if (!dir && (Math.abs(stick.x) > 0.6 || Math.abs(stick.y) > 0.6) && now - this.navT > 230) {
      dir = Math.abs(stick.x) > Math.abs(stick.y) ? [Math.sign(stick.x), 0] : [0, Math.sign(stick.y)];
    }
    if (dir) {
      this.navT = now;
      const r0 = this.focus.getBoundingClientRect();
      const c0 = [r0.left + r0.width / 2, r0.top + r0.height / 2];
      let best = null, bs = Infinity;
      for (const el of btns) {
        if (el === this.focus) continue;
        const r = el.getBoundingClientRect();
        const dx = r.left + r.width / 2 - c0[0], dy = r.top + r.height / 2 - c0[1];
        const along = dx * dir[0] + dy * dir[1];
        if (along <= 4) continue;
        const across = Math.abs(dx * dir[1] - dy * dir[0]);
        const score = along + across * 2.2;
        if (score < bs) { bs = score; best = el; }
      }
      if (best) this.setFocus(best);
    }
    if (pressed(0)) { const f = this.focus; this.clearFocus(); f.click(); return; }
    if (pressed(1) || pressed(9)) {
      const back = root.querySelector('[data-act=back], [data-act=resume], [data-act=close], [data-act=no]');
      if (back) { this.clearFocus(); back.click(); }
    }
  }
}
