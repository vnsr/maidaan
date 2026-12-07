// localStorage wrapper (may be unavailable in some sandboxes)
const KEY = 'maidaan.v1';
let mem = {};
function load() {
  try { const s = localStorage.getItem(KEY); if (s) mem = JSON.parse(s) || {}; } catch (e) { /* ignore */ }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* ignore */ } }
load();

export const DEFAULT_SETTINGS = {
  quality: 'auto', camera: 'broadcast', difficulty: 'pro', sound: true, voice: false, replays: true,
  marker: true, autoRun: false, keys: 'classic', speed: 1, haptics: true, time: 'night', overs: 5, pitch: 'balanced',
  fps: false, radar: true, timingOffset: 0,
};
export const store = {
  get(k, d) { return mem[k] !== undefined ? mem[k] : d; },
  set(k, v) { mem[k] = v; save(); },
  settings() { return { ...DEFAULT_SETTINGS, ...(mem.settings || {}) }; },
  saveSettings(s) { mem.settings = s; save(); },
  records() { return { matches: 0, wins: 0, hs: 0, hsTeam: '', bb: null, sixes: 0, fours: 0, ...(mem.records || {}) }; },
  saveRecords(r) { mem.records = r; save(); },
};
