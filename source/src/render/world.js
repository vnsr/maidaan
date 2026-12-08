// Scene, lights, actors, ball, stumps, cameras, replays, hawk-eye.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Stadium } from './stadium.js';
import { Human, blobMaterial } from './humans.js';
import { S_STUMPS_Z, N_STUMPS_Z, STUMP_H, BALL_R, BOWL_TYPES } from '../engine/constants.js';
import { clamp, lerp, smooth, rand } from '../core/util.js';

const V3 = THREE.Vector3;
const UMP_LOOK = { shirt: '#e9eef5', trouser: '#2a2d33', skin: '#c68a5d', hatColor: '#f4f1e8', shoe: '#111', trim: '#2a2d33' };
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const PR_CAP = { high: 2, med: 1.5, low: 1 };

export class World {
  constructor(container, settings) {
    this.settings = settings;
    const q = settings.quality;
    this.q = q; this.dyn = !!settings.dynamicRes; this.prScale = 1; this.lowN = 0; this.highN = 0; this.fps = 60;
    this.dynHold = performance.now() + 6000; // ignore start-up hitches (shader compiles, uploads)
    // WebKit runs WebGL faster with the default power preference on iPhone
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: isIOS() ? 'default' : 'high-performance' }));
    this.basePR = Math.min(window.devicePixelRatio || 1, PR_CAP[q] || 1.5);
    r.setPixelRatio(this.basePR);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = q !== 'low';
    r.shadowMap.type = THREE.PCFShadowMap;
    container.insertBefore(r.domElement, container.firstChild);
    r.domElement.className = 'gl';
    const scene = (this.scene = new THREE.Scene());
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.3, 1600);
    this.stadium = new Stadium(scene, { quality: q });
    // lights
    this.hemi = new THREE.HemisphereLight('#dfeeff', '#4a6a2a', 1.2);
    scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight('#fff3df', 2.6));
    sun.castShadow = q !== 'low';
    sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 10; sc.far = 260;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun); scene.add(sun.target);
    this.fill = new THREE.DirectionalLight('#9fc3ff', 0.0); this.fill.position.set(-60, 80, -40); scene.add(this.fill);
    scene.fog = new THREE.Fog('#cfe3f7', 220, 900);
    // stumps
    this.stumps = { S: this.makeStumps(S_STUMPS_Z), N: this.makeStumps(N_STUMPS_Z) };
    // ball
    const ballMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.4 });
    this.ballMat = ballMat;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.55, 14, 10), ballMat);
    this.ball.castShadow = true; scene.add(this.ball);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12).rotateX(-Math.PI / 2), blobMaterial());
    scene.add(this.ballShadow);
    const trailMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false });
    this.trail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.008, 1, 8, 1, true).translate(0, -0.5, 0).rotateX(Math.PI / 2), trailMat);
    scene.add(this.trail);
    // pitch marker: magenta ring with a dark outline, drawn on top of everything so it can't be lost
    const onTop = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false });
    this.marker = new THREE.Group();
    const mo = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.33, 40).rotateX(-Math.PI / 2), onTop('#000000', 0.55));
    const mr = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.28, 40).rotateX(-Math.PI / 2), onTop('#ff1fb4'));
    const md = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20).rotateX(-Math.PI / 2), onTop('#ff1fb4'));
    for (const m of [mo, mr, md]) { m.renderOrder = 20; this.marker.add(m); }
    this.marker.position.y = 0.02; this.marker.visible = false; scene.add(this.marker);
    this.target = new THREE.Group();
    const tOut = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.36, 40).rotateX(-Math.PI / 2), onTop('#000000', 0.5));
    const tRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.31, 40).rotateX(-Math.PI / 2), onTop('#00e5ff'));
    const tDot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16).rotateX(-Math.PI / 2), onTop('#00e5ff'));
    for (const m of [tOut, tRing, tDot]) { m.renderOrder = 20; this.target.add(m); }
    this.target.position.y = 0.025; this.target.visible = false; scene.add(this.target);
    // flash where the ball actually pitched
    this.bounceFx = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 32).rotateX(-Math.PI / 2), onTop('#ffffff', 0.9));
    this.bounceFx.renderOrder = 21; this.bounceFx.visible = false; this.bounceT = 9; scene.add(this.bounceFx);
    // blob shadows for every player in one draw call
    this.blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2), blobMaterial(), 40);
    this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.blobs.count = 0; scene.add(this.blobs);
    this._m4 = new THREE.Matrix4();

    // hawkeye group
    this.hawk = new THREE.Group(); scene.add(this.hawk);
    this.models = new Map(); this.umpModels = [new Human(UMP_LOOK), new Human({ ...UMP_LOOK, skin: '#e0ac7e' })];
    for (const u of this.umpModels) { u.setGear('ump'); scene.add(u.root); }
    this.cam = { mode: 'menu', pos: new V3(0, 30, 90), look: new V3(0, 2, 0), fov: 40, t: 0, look2: new V3(), target: null };
    this.replay = { buf: [], playing: false };
    this.t = 0; this.excite = 0; this.wave = -10;
    this.setTime(settings.time || 'day');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  makeStumps(z) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: '#f5f2ea', emissive: '#000000' });
    const parts = [];
    for (const x of [-0.097, 0, 0.097]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, STUMP_H, 8).translate(0, STUMP_H / 2, 0), mat);
      s.position.set(x, 0, z); s.castShadow = true; g.add(s); parts.push({ m: s, x, kind: 'stump' });
    }
    const bm = new THREE.MeshLambertMaterial({ color: '#f5f2ea', emissive: '#000000' });
    for (const x of [-0.05, 0.05]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 6).rotateZ(Math.PI / 2), bm);
      b.position.set(x, STUMP_H + 0.01, z); g.add(b); parts.push({ m: b, x, kind: 'bail' });
    }
    this.scene.add(g);
    return { g, parts, mat, bm, broken: false, t: 0, z };
  }
  resetStumps() {
    for (const k of ['S', 'N']) {
      const s = this.stumps[k];
      s.broken = false; s.t = 0;
      for (const p of s.parts) {
        p.m.position.set(p.x, p.kind === 'bail' ? STUMP_H + 0.01 : 0, s.z); p.m.rotation.set(0, 0, 0); p.v = null;
      }
      s.mat.emissive.set('#000000'); s.bm.emissive.set('#000000');
    }
  }
  breakStumps(end, power = 1) {
    const s = this.stumps[end];
    if (s.broken) return;
    s.broken = true; s.t = 0;
    const dir = end === 'S' ? -1 : 1;
    for (const p of s.parts) {
      if (p.kind === 'bail') p.v = new V3(rand(-2, 2), rand(2.5, 4.5) * power, dir * rand(1.5, 4) * power);
      else p.v = new V3(0, 0, 0), p.rv = new V3(dir * rand(0.6, 1.6) * power * (Math.abs(p.x) < 0.01 ? 1.3 : 0.8), 0, rand(-0.6, 0.6) * power);
      p.av = new V3(rand(-12, 12), rand(-12, 12), rand(-12, 12));
    }
  }
  updStumps(dt) {
    for (const k of ['S', 'N']) {
      const s = this.stumps[k];
      if (!s.broken) continue;
      s.t += dt;
      const flash = Math.sin(s.t * 26) > 0 && s.t < 2 ? '#ff1a1a' : '#300000';
      s.mat.emissive.set(flash); s.bm.emissive.set(flash);
      for (const p of s.parts) {
        if (!p.v) continue;
        if (p.kind === 'bail') {
          p.v.y -= 9.8 * dt;
          p.m.position.addScaledVector(p.v, dt);
          if (p.m.position.y < 0.01) { p.m.position.y = 0.01; p.v.multiplyScalar(0.4); p.v.y = Math.abs(p.v.y) * 0.3; }
          else { p.m.rotation.x += p.av.x * dt; p.m.rotation.y += p.av.y * dt; }
        } else if (p.rv) {
          const lim = 1.1;
          if (Math.abs(p.m.rotation.x) < lim) p.m.rotation.x += p.rv.x * dt * 1.5;
          p.m.rotation.z = clamp(p.m.rotation.z + p.rv.z * dt, -0.5, 0.5);
        }
      }
    }
  }

  // white ball for limited overs, red for Tests, pink for day-night Tests
  setBallColor(kind) {
    const c = { white: ['#ffffff', 0.25], red: ['#c0141c', 0.32], pink: ['#ff3d9a', 0.45] }[kind] || ['#ffffff', 0.25];
    this.ballMat.color.set(c[0]); this.ballMat.emissive.set(c[0]); this.ballMat.emissiveIntensity = c[1];
  }
  setTime(tod) {
    this.tod = tod;
    this.stadium.setTime(tod);
    const r = this.renderer;
    if (tod === 'night') {
      this.hemi.color.set('#9fb4d6'); this.hemi.groundColor.set('#253a1c'); this.hemi.intensity = 0.75;
      this.sun.color.set('#ffffff'); this.sun.intensity = 2.4; this.sun.position.set(25, 70, 35);
      this.fill.intensity = 0.9; this.fill.color.set('#d8e4ff');
      this.scene.fog.color.set('#0d1626'); this.scene.fog.near = 260; this.scene.fog.far = 900;
      r.toneMappingExposure = 1.05;
    } else if (tod === 'sunset') {
      this.hemi.color.set('#ffd7b0'); this.hemi.groundColor.set('#3e5226'); this.hemi.intensity = 0.95;
      this.sun.color.set('#ffb070'); this.sun.intensity = 2.5; this.sun.position.set(-70, 22, -60);
      this.fill.intensity = 0.35; this.fill.color.set('#9bb7ff');
      this.scene.fog.color.set('#e9b98f'); this.scene.fog.near = 200; this.scene.fog.far = 850;
      r.toneMappingExposure = 1.0;
    } else {
      this.hemi.color.set('#dfeeff'); this.hemi.groundColor.set('#4a6a2a'); this.hemi.intensity = 1.15;
      this.sun.color.set('#fff3df'); this.sun.intensity = 2.6; this.sun.position.set(40, 90, 55);
      this.fill.intensity = 0.2;
      this.scene.fog.color.set('#cfe3f7'); this.scene.fog.near = 220; this.scene.fog.far = 900;
      r.toneMappingExposure = 1.0;
    }
  }

  applyQuality(q, dyn) {
    this.q = q; this.dyn = !!dyn; this.prScale = 1; this.lowN = this.highN = 0; this.glowOff = false;
    this.basePR = Math.min(window.devicePixelRatio || 1, PR_CAP[q] || 1.5);
    this.renderer.setPixelRatio(this.basePR);
    this.setShadows(q !== 'low');
    this.resize();
  }
  setShadows(on) { this.renderer.shadowMap.enabled = on; this.sun.castShadow = on; }
  // floodlight glow: a bloom pass for High quality at night only (the first thing dropped if frames slow down)
  wantGlow() { return this.q === 'high' && this.tod === 'night' && !this.glowOff && this.renderer.capabilities.isWebGL2; }
  ensureComposer() {
    if (this.composer) return this.composer;
    const r = this.renderer, sz = r.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(sz.x * r.getPixelRatio(), sz.y * r.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
    const c = (this.composer = new EffectComposer(r, rt));
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(sz.x, sz.y), 0.5, 0.55, 1.05);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    c.setPixelRatio(r.getPixelRatio()); c.setSize(sz.x, sz.y);
    return c;
  }
  // called once a second with the measured frame rate: trade resolution for smoothness when needed
  onFps(fps) {
    this.fps = fps;
    if (!this.dyn || document.hidden || performance.now() < this.dynHold) return;
    if (fps < 45) { this.lowN++; this.highN = 0; } else if (fps > 57) { this.highN++; this.lowN = 0; } else { this.lowN = 0; this.highN = 0; }
    const minS = Math.max(0.55, 0.8 / this.basePR);
    if (this.lowN >= 2) {
      this.lowN = 0;
      if (this.wantGlow()) this.glowOff = true;
      else if (this.prScale > minS + 0.01) { this.prScale = Math.max(minS, this.prScale - 0.15); this.renderer.setPixelRatio(this.basePR * this.prScale); this.resize(); }
      else if (this.renderer.shadowMap.enabled && fps < 38) this.setShadows(false);
    } else if (this.highN >= 8 && this.prScale < 1) {
      this.highN = 0; this.prScale = Math.min(1, this.prScale + 0.1); this.renderer.setPixelRatio(this.basePR * this.prScale); this.resize();
    }
  }
  flashPitch(x, z) { this.bounceFx.position.set(x, 0.02, z); this.bounceT = 0; this.bounceFx.visible = true; }
  resize() {
    const el = this.renderer.domElement.parentElement;
    const w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.aspect = w / h;
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
  }

  // kit: coloured clothing, or Test whites with the team colour on caps, helmets and trim
  setTeams(teams, opts = {}) {
    this.dynHold = performance.now() + 4000;
    for (const m of this.models.values()) { this.scene.remove(m.root); m.mesh.geometry.dispose(); m.mesh.skeleton.dispose(); }
    this.models.clear();
    for (const t of teams) {
      for (const p of t.players) {
        const kit = opts.whites
          ? { shirt: '#f3f0e6', trouser: '#ece7d8', skin: p.skin, helmet: t.helmet, cap: t.helmet, batSticker: t.c2, trim: t.c1, hair: '#17110d' }
          : { shirt: t.c1, trouser: t.trouser, skin: p.skin, helmet: t.helmet, cap: t.c1, batSticker: t.c2, trim: t.c2, hair: '#17110d' };
        const h = new Human(kit);
        h.root.visible = false; h.shadow.visible = false;
        this.scene.add(h.root);
        this.models.set(p.id, h);
      }
    }
    this.teams = teams;
  }

  // ------------------------------------------------------------- per frame
  syncPlay(play, dt) {
    const seen = new Set();
    const put = (a, h, gear, mirror) => {
      seen.add(h);
      h.root.visible = !a.hidden; h.shadow.visible = !a.hidden;
      h.root.position.set(a.x, 0, a.z); h.root.rotation.y = a.face;
      h.setGear(gear);
      h.root.scale.x = mirror ? -1 : 1;
      let side = 1;
      if (a.anim === 'dive' && a.diveDir !== undefined) {
        let d = a.diveDir - a.face; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        side = d > 0 ? -1 : 1;
      }
      h.pose(a.anim, a.animT, a.animP, dt, { diveSide: side });
      h.shadow.position.set(a.x, 0.015, a.z);
    };
    const pace = play.pace;
    for (const a of play.fielders) {
      const h = this.models.get(a.player.id); if (!h) continue;
      const gear = a.role === 'WK' ? (pace ? 'keeper' : 'keeperUp') : a.role === 'BWL' ? 'bowler' : 'field';
      const left = a.role === 'BWL' && (BOWL_TYPES[a.player.bowlType] || {}).arm === 'L';
      put(a, h, gear === 'bowler' ? 'field' : gear, left);
      if (a.role === 'BWL') { h.setPart('cap', false); h.setPart('hair', true); }
    }
    for (const a of play.runners) {
      const h = this.models.get(a.player.id); if (!h) continue;
      put(a, h, 'bat', a.player.bats === 'L');
    }
    play.umps.forEach((u, i) => put(u, this.umpModels[i], 'ump', false));
    for (const h of this.models.values()) if (!seen.has(h)) { h.root.visible = false; h.shadow.visible = false; }
    // ball
    const b = play.ball;
    this.ball.visible = b.mode !== 'held' || play.phase === 'runup' || play.phase === 'ready' ? true : true;
    if (play.phase === 'ready' || play.phase === 'runup') {
      // ball in bowler's hand
      const B = play.bowlerA;
      const h = this.models.get(B.player.id);
      if (h) { h.R.hand.updateWorldMatrix(true, false); const p = new V3(); h.R.hand.getWorldPosition(p); this.ball.position.copy(p); }
    } else this.ball.position.set(b.p.x, b.p.y, b.p.z);
    this.updBallFx(b, dt);
  }

  updBallFx(b, dt) {
    const p = this.ball.position;
    const dc = this.camera.position.distanceTo(p);
    const sc = clamp(dc / 34 * (this.camera.fov / 20), 1, 3.2);
    this.ball.scale.setScalar(sc);
    this.ballShadow.position.set(p.x, 0.012, p.z);
    const s = clamp(1 - p.y / 12, 0.25, 1);
    this.ballShadow.scale.setScalar(s); this.ballShadow.material.opacity = s;
    const v = new V3(b.v.x, b.v.y, b.v.z);
    this.lastBallV = v;
    const sp = v.length();
    if (sp > 9 && b.mode !== 'held') {
      this.trail.visible = true;
      this.trail.position.copy(p);
      const len = clamp(sp * 0.03, 0.2, 1.6);
      this.trail.scale.set(1, 1, len);
      this.trail.lookAt(p.x - v.x, p.y - v.y, p.z - v.z);
    } else this.trail.visible = false;
  }

  // apply a recorded snapshot (replays)
  applySnap(s, dt) {
    const seen = new Set();
    for (const a of s.actors) {
      const h = a.ump != null ? this.umpModels[a.ump] : this.models.get(a.id);
      if (!h) continue;
      seen.add(h);
      h.root.visible = true; h.shadow.visible = true;
      h.root.position.set(a.x, 0, a.z); h.root.rotation.y = a.face; h.root.scale.x = a.mirror ? -1 : 1;
      h.setGear(a.gear);
      h.pose(a.anim, a.animT, a.animP, dt, { diveSide: a.side });
      h.shadow.position.set(a.x, 0.015, a.z);
    }
    for (const h of this.models.values()) if (!seen.has(h)) { h.root.visible = false; h.shadow.visible = false; }
    this.ball.position.set(s.ball[0], s.ball[1], s.ball[2]);
    this.updBallFx({ v: { x: s.ball[3], y: s.ball[4], z: s.ball[5] }, mode: 'x' }, dt);
    for (const k of ['S', 'N']) {
      const st = this.stumps[k];
      if (s.stumps[k] && !st.broken) this.breakStumps(k, 1);
      if (!s.stumps[k] && st.broken) this.resetStumps();
    }
  }
  snapshot(play) {
    const actors = [];
    const add = (a, gear, mirror, ump) => actors.push({ id: a.player?.id, ump, x: a.x, z: a.z, face: a.face, anim: a.anim, animT: a.animT, animP: a.animP, gear, mirror, side: 1 });
    for (const a of play.fielders) add(a, a.role === 'WK' ? (play.pace ? 'keeper' : 'keeperUp') : 'field', a.role === 'BWL' && (BOWL_TYPES[a.player.bowlType] || {}).arm === 'L');
    for (const a of play.runners) add(a, 'bat', a.player.bats === 'L');
    play.umps.forEach((u, i) => add(u, 'ump', false, i));
    const b = this.ball.position;
    return { t: play.t, actors, ball: [b.x, b.y, b.z, play.ball.v.x, play.ball.v.y, play.ball.v.z], stumps: { S: this.stumps.S.broken, N: this.stumps.N.broken } };
  }

  // ------------------------------------------------------------- camera
  setCam(mode, opts = {}) {
    this.cam.mode = mode; this.cam.t = 0; Object.assign(this.cam, opts);
    if (opts.cut) { this.cam.cutNext = true; }
  }
  fovFor(hfov, minV = 9) {
    const v = (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / this.aspect) * 180) / Math.PI;
    return Math.max(minV, v);
  }
  updCam(dt, play) {
    const c = this.cam; c.t += dt;
    let pos, look, fov, k = 3.5;
    const portrait = this.aspect < 1;
    switch (c.mode) {
      case 'menu': {
        const a = c.t * 0.045 + 0.6;
        pos = new V3(Math.sin(a) * 92, 30, Math.cos(a) * 92); look = new V3(0, 1, 0); fov = this.fovFor(60, 30); k = 1.5;
        break;
      }
      case 'flyover': {
        // slow, low sweep around the ground before the toss
        const a = c.t * 0.11 + 2.4;
        const R = 78 - 14 * Math.sin(c.t * 0.21);
        pos = new V3(Math.sin(a) * R, 14 + 7 * Math.sin(c.t * 0.17 + 1), Math.cos(a) * R);
        look = new V3(0, 0.5, 0); fov = this.fovFor(52, 28); k = 2;
        break;
      }
      case 'broadcast': {
        const bat = this.settings.camera === 'batter';
        if (bat) { pos = new V3(0, 1.75, -15.5); look = new V3(0, 1.1, 6); fov = this.fovFor(portrait ? 58 : 66, 34); }
        else { pos = new V3(0, 6.4, 37); look = new V3(0, 1.15, -6.2); fov = this.fovFor(portrait ? 15.5 : 20.5, 9.5); }
        k = 6;
        break;
      }
      case 'follow': {
        const b = this.ball.position;
        const bv = this.lastBallV || new V3();
        const lead = new V3(b.x + bv.x * 0.22, Math.max(0.5, b.y + bv.y * 0.12), b.z + bv.z * 0.22);
        if (c.t < 0.02) c.look2.copy(c.look);
        c.look2.lerp(lead, 1 - Math.exp(-dt * 9));
        const distS = Math.hypot(b.x, b.z + 9);
        pos = new V3(b.x * 0.3, 13 + Math.min(14, distS * 0.12) + Math.min(10, b.y * 0.25), 58);
        if (c.t < 1.2) pos.lerp(new V3(0, 6.4, 37), 1 - smooth(c.t / 1.2));
        look = c.look2.clone();
        const dCam = Math.max(10, pos.distanceTo(look));
        const W = (portrait ? 16 : 26) + distS * (portrait ? 0.3 : 0.45) + Math.min(18, b.y * 0.6);
        const hf = (2 * Math.atan((W / 2) / dCam) * 180) / Math.PI;
        fov = clamp(this.fovFor(hf, 8), 8, 62);
        k = 7;
        break;
      }
      case 'closeup': {
        const tgt = c.target;
        const p = tgt ? new V3(tgt.x, 1.4, tgt.z) : new V3();
        const a = (c.angle ?? 0) + c.t * 0.25;
        pos = new V3(p.x + Math.sin(a) * 6, 2.4, p.z + Math.cos(a) * 6); look = p; fov = this.fovFor(48, 26); k = 2.5;
        break;
      }
      case 'replay': {
        const b = this.ball.position;
        const v = c.view;
        if (v === 'stump') { pos = new V3(2.4, 0.85, S_STUMPS_Z - 5.2); look = new V3(0, 0.75, S_STUMPS_Z + 1.5); fov = this.fovFor(30, 17); k = 30; }
        else if (v === 'side') { pos = new V3(28, 3.2, -4); look = new V3(b.x * 0.5, Math.max(0.8, b.y * 0.7), clamp(b.z, -14, 10)); fov = this.fovFor(34, 18); k = 6; }
        else if (v === 'high') { pos = new V3(b.x * 0.4 + 10, 30, b.z * 0.4 + 30); look = new V3(b.x, b.y * 0.5, b.z); fov = this.fovFor(44, 24); k = 4; }
        else { pos = new V3(0, 7.4, 40); look = new V3(b.x * 0.5, 1.2, Math.min(b.z, -6)); fov = this.fovFor(26, 12); k = 6; }
        break;
      }
      case 'hawk': {
        if (c.view === 'side') { pos = new V3(10, 2.2, -4.5); look = new V3(0, 0.5, -6.5); fov = this.fovFor(58, 32); }
        else { pos = new V3(0, 3.4, 19); look = new V3(0, 0.55, -8.6); fov = this.fovFor(15, 9); }
        k = 3;
        break;
      }
      default: pos = c.pos.clone(); look = c.look.clone(); fov = c.fov;
    }
    if (c.cutNext) { c.pos.copy(pos); c.look.copy(look); c.fov = fov; c.cutNext = false; }
    const f = 1 - Math.exp(-dt * k);
    c.pos.lerp(pos, f); c.look.lerp(look, f); c.fov += (fov - c.fov) * f;
    this.camera.position.copy(c.pos); this.camera.lookAt(c.look);
    if (Math.abs(this.camera.fov - c.fov) > 0.01) { this.camera.fov = c.fov; this.camera.updateProjectionMatrix(); }
  }

  // ------------------------------------------------------------- hawk-eye
  showHawk(lbw) {
    this.clearHawk();
    const pts = (lbw.trace || []).filter((p) => p.z < 7.5).map((p) => new V3(p.x, p.y, p.z));
    pts.push(new V3(lbw.impactPt.x, lbw.impactPt.y, lbw.impactPt.z));
    const mk = (arr, color, op) => {
      if (arr.length < 2) return;
      const curve = new THREE.CatmullRomCurve3(arr);
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(200, arr.length * 2), BALL_R * 1.1, 10), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op }));
      this.hawk.add(m);
    };
    mk(pts, '#ff3b3b', 0.95);
    const proj = [new V3(lbw.impactPt.x, lbw.impactPt.y, lbw.impactPt.z), ...(lbw.path || []).map((p) => new V3(p.x, p.y, p.z))];
    mk(proj, lbw.wickets === 'Missing' ? '#5ab0ff' : '#ff7b2f', 0.55);
    // pitch zone strip
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3f7bff', transparent: true, opacity: 0.25, depthWrite: false }));
    zone.position.set(0, 0.01, 0); this.hawk.add(zone);
    if (lbw.pitchPt) {
      const pm = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: lbw.pitched === 'Outside leg' ? '#ff4d4d' : '#3ddc84' }));
      pm.position.set(lbw.pitchPt.x, 0.02, lbw.pitchPt.z); this.hawk.add(pm);
    }
    this.hawk.visible = true;
  }
  clearHawk() { while (this.hawk.children.length) { const m = this.hawk.children.pop(); m.geometry.dispose(); } this.hawk.visible = false; }

  // ------------------------------------------------------------- render
  frame(dt, play, opts = {}) {
    this.t += dt;
    if (this.hidePlayers) {
      for (const h of this.models.values()) { h.root.visible = false; h.shadow.visible = false; }
      for (const u of this.umpModels) { u.root.visible = false; u.shadow.visible = false; }
      this.ball.visible = false; this.trail.visible = false; this.ballShadow.visible = false;
    } else if (opts.replaySnap) this.applySnap(opts.replaySnap, dt);
    else if (play && play.phase !== 'idle') this.syncPlay(play, dt);
    else {
      for (const h of this.models.values()) { h.root.visible = false; h.shadow.visible = false; }
      for (const u of this.umpModels) { u.root.visible = false; u.shadow.visible = false; }
      this.ball.visible = false; this.trail.visible = false; this.ballShadow.visible = false;
    }
    if (play && play.phase !== 'idle' && !this.hidePlayers) { this.ball.visible = true; this.ballShadow.visible = true; }
    this.updStumps(dt);
    this.updBlobs();
    if (this.marker.visible) { const k = 1 + 0.12 * Math.sin(this.t * 9); this.marker.scale.set(k, 1, k); }
    if (this.bounceFx.visible) {
      this.bounceT += dt; const u = this.bounceT / 0.55;
      if (u >= 1) this.bounceFx.visible = false;
      else { const k = 1 + u * 1.6; this.bounceFx.scale.set(k, 1, k); this.bounceFx.material.opacity = 0.9 * (1 - u); }
    }
    this.excite = Math.max(0, this.excite - dt * 0.35);
    if (this.wave > -9) { this.wave += dt * 0.9; if (this.wave > Math.PI * 2 * 2) this.wave = -10; }
    this.stadium.update(this.t, Math.min(1, this.excite), this.wave);
    this.updCam(dt, play);
    // keep shadow camera centred on action
    const fx = this.cam.look.x * 0.5, fz = clamp(this.cam.look.z * 0.5, -30, 30);
    this.sun.target.position.set(fx, 0, fz);
    const off = this.tod === 'sunset' ? new V3(-70, 22, -60) : this.tod === 'night' ? new V3(25, 70, 35) : new V3(40, 90, 55);
    this.sun.position.set(fx + off.x, off.y, fz + off.z);
    if (this.wantGlow()) this.ensureComposer().render(); else this.renderer.render(this.scene, this.camera);
  }
  updBlobs() {
    let n = 0;
    const m = this._m4, B = this.blobs;
    const add = (h) => {
      if (!h.root.visible || !h.shadow.visible || n >= 40) return;
      m.makeTranslation(h.shadow.position.x, 0.015, h.shadow.position.z); B.setMatrixAt(n++, m);
    };
    for (const h of this.models.values()) add(h);
    for (const u of this.umpModels) add(u);
    B.count = n; B.instanceMatrix.needsUpdate = true;
  }
  // camera axes on the ground (for the field map and swipe mapping)
  groundAxes() {
    const R = new V3().setFromMatrixColumn(this.camera.matrixWorld, 0); R.y = 0; R.normalize();
    const F = new V3().setFromMatrixColumn(this.camera.matrixWorld, 2); F.y = 0; F.normalize();
    return { R, F };
  }
  cheer(level) { this.excite = Math.max(this.excite, level); }
  startWave() { this.wave = 0; }
}
