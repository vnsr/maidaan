import { World } from './render/world.js';
import { UI } from './ui/ui.js';
import { Audio } from './audio.js';
import { Game } from './game/game.js';
import { store } from './core/store.js';

export function autoQuality() {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (mobile) return cores >= 6 ? 'med' : 'low';
  return 'high';
}

function boot() {
  const settings = store.settings();
  const q = settings.quality === 'auto' ? autoQuality() : settings.quality;
  const app = document.getElementById('app');
  let world;
  try {
    world = new World(app, { ...settings, quality: q, dynamicRes: settings.quality === 'auto' });
  } catch (e) {
    document.getElementById('boot').innerHTML = '<div style="text-align:center;padding:24px"><div class="logo">Maid<b>aan</b></div><p>This browser could not start 3D graphics (WebGL). Try another browser or turn on hardware acceleration.</p></div>';
    return;
  }
  const ui = new UI(document.getElementById('ui'));
  const audio = new Audio();
  audio.on = settings.sound; audio.voice = settings.voice;
  const game = new Game({ world, ui, audio, settings });
  window.__game = game;
  game.home();
  // installed apps can ask the browser not to evict saved progress
  try {
    if (navigator.storage && navigator.storage.persist && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) navigator.storage.persist().catch(() => {});
  } catch (e) { /* not supported */ }
  let last = performance.now(), frames = 0, t0 = last;
  const loop = (now) => {
    const dt = Math.max(0, (now - last) / 1000); last = now;
    try { game.tick(dt); } catch (e) { console.error(e); }
    frames++;
    if (now - t0 >= 1000) {
      const fps = (frames * 1000) / (now - t0);
      // ignore the gap after the tab was in the background
      if (now - t0 < 2500) { world.onFps(fps); game.onFps(fps); }
      frames = 0; t0 = now;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const b = document.getElementById('boot');
  setTimeout(() => { b.style.opacity = '0'; setTimeout(() => b.remove(), 600); }, 300);
}
boot();
