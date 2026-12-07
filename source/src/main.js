import { World } from './render/world.js';
import { UI } from './ui/ui.js';
import { Audio } from './audio.js';
import { Game } from './game/game.js';
import { store } from './core/store.js';

function autoQuality() {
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
    world = new World(app, { ...settings, quality: q });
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
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.max(0, (now - last) / 1000); last = now;
    try { game.tick(dt); } catch (e) { console.error(e); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const b = document.getElementById('boot');
  setTimeout(() => { b.style.opacity = '0'; setTimeout(() => b.remove(), 600); }, 300);
}
boot();
