// Pointer (touch + mouse) gestures and keyboard state.
export class Input {
  constructor(game, el) {
    this.g = game; this.el = el; this.keys = new Set(); this.p = null;
    el.addEventListener('pointerdown', (e) => this.down(e), { passive: false });
    window.addEventListener('pointermove', (e) => this.move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(e) {
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    this.p = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: e.timeStamp, fired: false };
    this.g.onPointer('down', this.p, e);
  }
  move(e) {
    const p = this.p;
    if (!p || e.pointerId !== p.id) return;
    p.x = e.clientX; p.y = e.clientY;
    this.g.onPointer('move', p, e);
    const dx = p.x - p.x0, dy = p.y - p.y0, d = Math.hypot(dx, dy);
    if (!p.fired && d > 24) {
      p.fired = true;
      const dt = Math.max(8, e.timeStamp - p.t0);
      this.g.onPointer('swipe', { ...p, dx, dy, speed: (d / dt) * 1000 }, e);
    }
  }
  up(e) {
    const p = this.p;
    if (!p || e.pointerId !== p.id) return;
    this.g.onPointer('up', p, e);
    this.p = null;
  }
  key(e, down) {
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k) && e.target === document.body) e.preventDefault();
    if (down) { if (e.repeat) return; this.keys.add(k); } else this.keys.delete(k);
    this.g.onKey(k, down, e);
  }
  dir() {
    const K = this.keys;
    const kx = (K.has('ArrowRight') || K.has('KeyD') ? 1 : 0) - (K.has('ArrowLeft') || K.has('KeyA') ? 1 : 0);
    const ky = (K.has('ArrowUp') || K.has('KeyW') ? 1 : 0) - (K.has('ArrowDown') || K.has('KeyS') ? 1 : 0);
    return { kx, ky };
  }
}
