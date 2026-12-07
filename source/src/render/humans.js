// Procedural low-poly cricketers with FK animation + 2-bone IK for batting.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/util.js';

const V3 = THREE.Vector3;
const DOWN = new V3(0, -1, 0);
let GEO = null;
function geos() {
  if (GEO) return GEO;
  const cap = (r, h, rs = 8) => new THREE.CapsuleGeometry(r, h, 3, rs);
  const hang = (g, d) => { g.translate(0, -d, 0); return g; };
  const helmet = new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const brim = new THREE.CylinderGeometry(0.13, 0.13, 0.012, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  GEO = {
    torso: cap(0.15, 0.3, 10).scale(1.22, 1, 0.76),
    pelvis: cap(0.13, 0.1, 10).scale(1.22, 1, 0.86),
    neck: new THREE.CylinderGeometry(0.048, 0.055, 0.12, 8),
    head: new THREE.SphereGeometry(0.104, 14, 12),
    hair: new THREE.SphereGeometry(0.109, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    upper: hang(cap(0.047, 0.2), 0.145),
    fore: hang(cap(0.04, 0.18), 0.13),
    hand: new THREE.SphereGeometry(0.046, 8, 6),
    glove: new THREE.BoxGeometry(0.1, 0.11, 0.085),
    kglove: new THREE.BoxGeometry(0.15, 0.16, 0.1),
    thigh: hang(cap(0.076, 0.3), 0.22),
    shin: hang(cap(0.057, 0.31), 0.215),
    foot: new THREE.BoxGeometry(0.1, 0.075, 0.26).translate(0, -0.02, 0.055),
    pad: new THREE.BoxGeometry(0.155, 0.5, 0.12).translate(0, -0.2, 0.05),
    helmet, helmetBrim: brim,
    grille: new THREE.CylinderGeometry(0.125, 0.115, 0.13, 12, 3, true, -Math.PI * 0.42, Math.PI * 0.84),
    cap: new THREE.SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    capBrim: new THREE.BoxGeometry(0.17, 0.012, 0.11).translate(0, 0, 0.12),
    hat: new THREE.CylinderGeometry(0.19, 0.19, 0.012, 16),
    hatTop: new THREE.CylinderGeometry(0.1, 0.11, 0.1, 14),
    handle: new THREE.CylinderGeometry(0.017, 0.019, 0.3, 8).translate(0, -0.15, 0),
    blade: new THREE.BoxGeometry(0.106, 0.6, 0.042).translate(0, -0.6, 0),
    bladeBack: new THREE.BoxGeometry(0.05, 0.42, 0.03).translate(0, -0.6, -0.03),
    sticker: new THREE.BoxGeometry(0.108, 0.08, 0.044).translate(0, -0.36, 0.001),
    shadow: new THREE.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2),
  };
  return GEO;
}

const matCache = new Map();
function lam(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}
let shadowTex = null;
export function blobMaterial() {
  if (!shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    shadowTex = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
}

// ---------- IK ----------
const _d = new V3(), _n = new V3(), _u = new V3(), _e = new V3(), _l = new V3(), _q = new THREE.Quaternion();
function ik(j1, j2, l1, l2, target, pole) {
  const s = j1.position;
  _d.copy(target).sub(s);
  let L = _d.length();
  L = clamp(L, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002);
  _d.normalize();
  const A = Math.acos(clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1));
  _n.copy(_d).cross(pole);
  if (_n.lengthSq() < 1e-8) _n.set(1, 0, 0);
  _n.normalize();
  _u.copy(_d).applyAxisAngle(_n, A);
  j1.quaternion.setFromUnitVectors(DOWN, _u);
  _e.copy(s).addScaledVector(_u, l1);
  _l.copy(s).addScaledVector(_d, L).sub(_e).normalize();
  _q.copy(j1.quaternion).invert();
  _l.applyQuaternion(_q);
  j2.quaternion.setFromUnitVectors(DOWN, _l);
}

const nrm = (x, y, z) => new V3(x, y, z).normalize();
// Bat keyframes in chest frame (+x toward bowler/front shoulder, +z facing (off side), y up)
const KF = {
  stance: { H: new V3(0.05, 0.1, 0.28), D: nrm(-0.25, -1, 0.15), F: new V3(1, 0, 0) },
  back: { H: new V3(-0.12, 0.38, 0.2), D: nrm(-0.4, 0.85, -0.25), F: new V3(0, 0.25, 1) },
  leave: { H: new V3(-0.02, 0.5, 0.16), D: nrm(-0.15, 0.95, 0.2), F: new V3(0, 0, 1) },
  raise: { H: new V3(0.15, 0.62, 0.12), D: nrm(0.15, 0.95, 0.1), F: new V3(0, 0, 1) },
};
const FAM = {
  drive: { c: { H: new V3(0.3, -0.02, 0.32), D: nrm(0.25, -1, 0.12) }, f: { H: new V3(0.22, 0.45, 0.14), D: nrm(-0.35, 0.7, -0.6) } },
  defend: { c: { H: new V3(0.32, -0.04, 0.3), D: nrm(-0.25, -1, 0.02) }, f: { H: new V3(0.32, -0.04, 0.3), D: nrm(-0.25, -1, 0.02) } },
  cut: { b: { H: new V3(-0.05, 0.45, 0.25), D: nrm(0, 0.9, 0.4) }, c: { H: new V3(0.05, 0.12, 0.45), D: nrm(0.3, -0.3, 0.9) }, f: { H: new V3(0.12, 0.05, 0.3), D: nrm(0.75, -0.35, -0.55) } },
  pull: { b: { H: new V3(-0.1, 0.45, 0.22), D: nrm(-0.2, 0.85, 0.5) }, c: { H: new V3(0.15, 0.15, 0.35), D: nrm(0.65, -0.1, 0.75) }, f: { H: new V3(-0.15, 0.35, -0.05), D: nrm(-0.8, 0.3, -0.4) } },
  loft: { c: { H: new V3(0.28, 0.0, 0.33), D: nrm(0.35, -1, 0.1) }, f: { H: new V3(0.06, 0.55, 0.04), D: nrm(-0.6, 0.6, -0.5) } },
  scoop: { b: { H: new V3(0.05, 0.25, 0.3), D: nrm(0.2, -0.9, 0.3) }, c: { H: new V3(0.2, 0.2, 0.35), D: nrm(0.8, 0.4, 0.4) }, f: { H: new V3(-0.05, 0.45, 0.2), D: nrm(-0.3, 0.9, 0.3) } },
};
const rotY = (v, a) => v.clone().applyAxisAngle(new V3(0, 1, 0), a);
function shotPlan(p) {
  const th = p.theta ?? 0, kind = p.kind;
  const a = Math.abs(th);
  let fam, rot = 0, front = p.front;
  if (kind === 'defend') { fam = FAM.defend; rot = -clamp(th, -40, 40) * 0.5 * Math.PI / 180; }
  else if (a > 152 && kind === 'loft') { fam = FAM.scoop; front = true; }
  else if (th >= 62) { fam = FAM.cut; rot = -(th - 90) * 0.4 * Math.PI / 180; front = front && th < 85 ? front : false; }
  else if (th <= -62 && (!front || kind === 'loft')) { fam = FAM.pull; rot = -(th + 90) * 0.4 * Math.PI / 180; }
  else { fam = kind === 'loft' ? FAM.loft : FAM.drive; rot = -clamp(th, -110, 60) * 0.55 * Math.PI / 180; }
  const sc = kind === 'push' ? 0.55 : kind === 'defend' ? 0.2 : 1;
  const b = fam.b || KF.back;
  const mk = (k) => ({ H: rotY(k.H, rot), D: rotY(k.D, rot) });
  const plan = { b: { H: KF.stance.H.clone().lerp(b.H, sc), D: KF.stance.D.clone().lerp(b.D, sc).normalize() }, c: mk(fam.c), f: mk(fam.f) };
  plan.f.H.lerp(plan.c.H, 1 - sc); plan.f.D.lerp(plan.c.D, 1 - sc).normalize();
  const shotDir = new V3(Math.cos(th * Math.PI / 180), 0, Math.sin(th * Math.PI / 180));
  plan.F = shotDir;
  plan.front = front; plan.fam = fam; plan.th = th;
  plan.twist = fam === FAM.pull ? 0.7 : fam === FAM.cut ? -0.35 : -clamp(th, -60, 60) * 0.006;
  plan.lean = fam === FAM.scoop ? 0.6 : front ? 0.45 : 0.2;
  plan.hipsY = fam === FAM.scoop ? 0.6 : front ? 0.8 : 0.9;
  plan.hipsX = front ? 0.25 : -0.12;
  const sideZ = Math.sin(th * Math.PI / 180) * 0.25;
  plan.ff = front ? new V3(0.82, 0, 0.12 + Math.max(-0.1, sideZ)) : new V3(0.08, 0, 0.06);
  plan.bf = front ? new V3(-0.28, 0, -0.02) : new V3(-0.48, 0, fam === FAM.cut ? 0.28 : 0.12);
  return plan;
}

const STANCE_FF = new V3(0.27, 0, 0.0), STANCE_BF = new V3(-0.27, 0, 0.02);
const _t1 = new V3(), _t2 = new V3(), _H = new V3(), _D = new V3(), _F = new V3(), _X = new V3(), _Y = new V3(), _M = new THREE.Matrix4();

export class Human {
  constructor(look) {
    const g = geos();
    this.look = look;
    const root = (this.root = new THREE.Group());
    const add = (parent, geo, mat, pos) => { const m = new THREE.Mesh(geo, mat); if (pos) m.position.set(...pos); m.castShadow = true; parent.add(m); return m; };
    const J = (parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
    this.mShirt = lam(look.shirt); this.mTrouser = lam(look.trouser); this.mSkin = lam(look.skin);
    this.mShoe = lam(look.shoe || '#1d1d1f'); this.mWhite = lam('#f3f3ee');
    this.hips = J(root, 0, 0.95, 0);
    add(this.hips, g.pelvis, this.mTrouser, [0, 0.02, 0]);
    this.spine = J(this.hips, 0, 0.1, 0);
    add(this.spine, g.torso, this.mShirt, [0, 0.25, 0]);
    this.neck = J(this.spine, 0, 0.53, 0);
    add(this.neck, g.neck, this.mSkin, [0, 0.02, 0]);
    this.head = J(this.neck, 0, 0.13, 0);
    add(this.head, g.head, this.mSkin);
    this.hair = add(this.head, g.hair, lam(look.hair || '#1b1512'), [0, 0.015, -0.008]);
    // helmet
    this.helmet = J(this.head, 0, 0.01, 0);
    const hm = new THREE.MeshStandardMaterial({ color: look.helmet || '#14213d', roughness: 0.35, metalness: 0.15 });
    add(this.helmet, g.helmet, hm, [0, 0.0, -0.01]);
    add(this.helmet, g.helmetBrim, hm, [0, 0.0, 0.0]);
    add(this.helmet, g.grille, new THREE.MeshLambertMaterial({ color: '#9aa1a8', wireframe: true }), [0, -0.075, 0.012]);
    // cap
    this.cap = J(this.head, 0, 0.02, 0);
    const cm = lam(look.cap || look.shirt);
    add(this.cap, g.cap, cm); add(this.cap, g.capBrim, cm);
    // umpire hat
    this.hat = J(this.head, 0, 0.07, 0);
    const hatM = lam(look.hatColor || '#f4f1e8');
    add(this.hat, g.hat, hatM); add(this.hat, g.hatTop, hatM, [0, 0.05, 0]);
    // arms
    const arm = (side) => {
      const sh = J(this.spine, 0.205 * side, 0.44, 0);
      add(sh, g.upper, this.mShirt);
      const el = J(sh, 0, -0.29, 0);
      add(el, g.fore, this.mSkin);
      const hand = J(el, 0, -0.27, 0);
      const hm2 = add(hand, g.hand, this.mSkin);
      const gl = add(hand, g.glove, this.mWhite); gl.visible = false;
      const kg = add(hand, g.kglove, lam('#e8e2c8')); kg.visible = false;
      return { sh, el, hand, handMesh: hm2, glove: gl, kglove: kg };
    };
    this.L = arm(1); this.R = arm(-1);
    const leg = (side) => {
      const hip = J(this.hips, 0.1 * side, -0.06, 0);
      add(hip, g.thigh, this.mTrouser);
      const knee = J(hip, 0, -0.45, 0);
      add(knee, g.shin, this.mTrouser);
      const pad = add(knee, g.pad, this.mWhite); pad.visible = false;
      const ank = J(knee, 0, -0.43, 0);
      add(ank, g.foot, this.mShoe);
      return { hip, knee, ank, pad };
    };
    this.LL = leg(1); this.RL = leg(-1);
    // bat
    this.bat = new THREE.Group();
    const willow = lam('#e7cf9b');
    add(this.bat, g.handle, lam('#222222'));
    add(this.bat, g.blade, willow);
    add(this.bat, g.bladeBack, lam('#d8bd84'));
    add(this.bat, g.sticker, lam(look.batSticker || look.shirt));
    this.bat.visible = false;
    this.spine.add(this.bat);
    this.batParent = 'spine';
    // shadow
    this.shadow = new THREE.Mesh(g.shadow, blobMaterial());
    this.shadow.renderOrder = 1;
    this.joints = [this.hips, this.spine, this.neck, this.L.sh, this.L.el, this.R.sh, this.R.el, this.LL.hip, this.LL.knee, this.RL.hip, this.RL.knee, this.LL.ank, this.RL.ank, this.bat];
    this.prev = this.joints.map(() => new THREE.Quaternion());
    this.prevHips = new V3(); this.prevBat = new V3();
    this.blend = 1; this.curAnim = ''; this.phase = 0; this.mirror = false;
    this.setGear('field');
  }

  setGear(kind) {
    // kind: 'bat' | 'field' | 'keeper' | 'keeperUp' | 'ump' | 'bowler'
    if (this.gear === kind) return;
    this.gear = kind;
    const bat = kind === 'bat';
    const keep = kind === 'keeper' || kind === 'keeperUp';
    this.helmet.visible = bat || kind === 'keeperUp';
    this.cap.visible = kind === 'field' || kind === 'keeper';
    this.hat.visible = kind === 'ump';
    this.hair.visible = !this.hat.visible;
    this.LL.pad.visible = this.RL.pad.visible = bat || keep;
    for (const s of [this.L, this.R]) {
      s.glove.visible = bat; s.kglove.visible = keep; s.handMesh.visible = !bat && !keep;
    }
    this.bat.visible = bat;
  }
  setKit(look) {
    this.mShirt = lam(look.shirt); this.mTrouser = lam(look.trouser);
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.k === 'shirt') o.material = this.mShirt;
    });
  }

  parentBat(where) {
    if (this.batParent === where) return;
    this.batParent = where;
    if (where === 'spine') { this.spine.add(this.bat); }
    else { this.R.hand.add(this.bat); this.bat.position.set(0, -0.02, 0.01); this.bat.quaternion.setFromEuler(new THREE.Euler(-0.5, 0, 0)); }
  }

  reset() {
    this.hips.position.set(0, 0.95, 0); this.hips.rotation.set(0, 0, 0);
    this.spine.rotation.set(0, 0, 0); this.neck.rotation.set(0, 0, 0);
    this.L.sh.rotation.set(0, 0, 0.1); this.R.sh.rotation.set(0, 0, -0.1);
    this.L.el.rotation.set(-0.15, 0, 0); this.R.el.rotation.set(-0.15, 0, 0);
    this.LL.hip.rotation.set(0, 0, 0.03); this.RL.hip.rotation.set(0, 0, -0.03);
    this.LL.knee.rotation.set(0.05, 0, 0); this.RL.knee.rotation.set(0.05, 0, 0);
    this.LL.ank.rotation.set(0, 0, 0); this.RL.ank.rotation.set(0, 0, 0);
    this.root.rotation.z = 0; this.root.rotation.x = 0;
  }

  // main entry: anim name, time in anim, param, dt (real) for cycles, extra
  pose(anim, t, p, dt, extra = {}) {
    const key = anim === 'run' || anim === 'jog' ? 'locomote' : anim;
    if (key !== this.curAnim) {
      // snapshot current for blending
      this.joints.forEach((j, i) => this.prev[i].copy(j.quaternion));
      this.prevHips.copy(this.hips.position); this.prevBat.copy(this.bat.position);
      this.blend = 0; this.curAnim = key;
    }
    this.reset();
    const fn = ANIMS[anim] || ANIMS.idle;
    fn(this, t, p, dt, extra);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 0.16);
      const w = smooth(this.blend);
      this.joints.forEach((j, i) => j.quaternion.slerpQuaternions(this.prev[i], j.quaternion.clone(), w));
      this.hips.position.lerpVectors(this.prevHips, this.hips.position.clone(), w);
    }
  }

  // ---- batting helpers (chest-frame bat & IK hands)
  batPose(H, D, F) {
    this.parentBat('spine');
    _F.copy(F).addScaledVector(D, -F.dot(D)).normalize();
    _Y.copy(D).negate();
    _X.crossVectors(_Y, _F).normalize();
    _M.makeBasis(_X, _Y, _F);
    this.bat.quaternion.setFromRotationMatrix(_M);
    this.bat.position.copy(H);
    _t1.copy(H).addScaledVector(D, 0.03);
    _t2.copy(H).addScaledVector(D, 0.15);
    ik(this.L.sh, this.L.el, 0.29, 0.27, _t1, _poleL);
    ik(this.R.sh, this.R.el, 0.29, 0.27, _t2, _poleR);
  }
  feet(ff, bf, hx, hy, hz = 0) {
    this.hips.position.set(hx, hy, hz);
    // feet targets (root frame) → hip-local (hips not rotated in batting poses except y)
    const ry = this.hips.rotation.y;
    const toLocal = (v, out) => out.set(v.x - hx, v.y + 0.07 - hy, v.z - hz).applyAxisAngle(_yAxis, -ry);
    ik(this.LL.hip, this.LL.knee, 0.45, 0.43, toLocal(ff, _t1), _poleK);
    ik(this.RL.hip, this.RL.knee, 0.45, 0.43, toLocal(bf, _t2), _poleK);
    // keep feet flat-ish
    this.LL.ank.quaternion.copy(this.LL.knee.quaternion).premultiply(this.LL.hip.quaternion).invert();
    this.RL.ank.quaternion.copy(this.RL.knee.quaternion).premultiply(this.RL.hip.quaternion).invert();
  }
}
const _poleL = new V3(0.35, -1, -0.15).normalize(), _poleR = new V3(-0.35, -1, -0.15).normalize();
const _poleK = new V3(0, 0.1, 1).normalize(), _yAxis = new V3(0, 1, 0);

// ---------- locomotion ----------
function locomote(h, speed, dt, carry) {
  const k = clamp(speed / 7, 0.12, 1.15);
  h.phase += dt * (speed * 2.65 + 1.2);
  const s = Math.sin(h.phase), c = Math.cos(h.phase);
  const amp = 0.25 + 0.55 * k;
  h.LL.hip.rotation.x = -s * amp; h.RL.hip.rotation.x = s * amp;
  h.LL.knee.rotation.x = 0.15 + Math.max(0, -c) * (0.35 + 1.0 * k) + Math.max(0, s) * 0.2 * k;
  h.RL.knee.rotation.x = 0.15 + Math.max(0, c) * (0.35 + 1.0 * k) + Math.max(0, -s) * 0.2 * k;
  h.L.sh.rotation.x = s * (0.25 + 0.6 * k); h.R.sh.rotation.x = -s * (0.25 + 0.6 * k);
  h.L.el.rotation.x = -(0.3 + 0.9 * k); h.R.el.rotation.x = -(0.3 + 0.9 * k);
  h.spine.rotation.x = 0.05 + 0.15 * k; h.spine.rotation.y = s * 0.12 * k;
  h.hips.position.y = 0.95 - 0.04 * k + Math.abs(c) * 0.05 * k;
  if (carry) { h.R.sh.rotation.x = -0.25 - s * 0.3; h.R.el.rotation.x = -0.9; }
}

const ANIMS = {
  idle(h, t) {
    h.spine.rotation.x = 0.03 + Math.sin(t * 1.6) * 0.012;
    h.L.el.rotation.x = -0.25; h.R.el.rotation.x = -0.25;
    if (h.gear === 'bat') { h.parentBat('hand'); h.R.sh.rotation.x = -0.2; h.R.el.rotation.x = -0.5; }
  },
  ready(h, t) {
    h.hips.position.y = 0.86; h.spine.rotation.x = 0.42;
    h.LL.hip.rotation.x = -0.38; h.RL.hip.rotation.x = -0.38; h.LL.hip.rotation.z = 0.12; h.RL.hip.rotation.z = -0.12;
    h.LL.knee.rotation.x = 0.62; h.RL.knee.rotation.x = 0.62;
    h.L.sh.rotation.x = -0.55; h.R.sh.rotation.x = -0.55; h.L.el.rotation.x = -0.7; h.R.el.rotation.x = -0.7;
    h.neck.rotation.x = -0.35;
  },
  walk(h, t, p, dt) { locomote(h, 1.6, dt, h.gear === 'bat'); if (h.gear === 'bat') h.parentBat('hand'); },
  jog(h, t, p, dt) { locomote(h, p || 3, dt, h.gear === 'bat'); if (h.gear === 'bat') h.parentBat('hand'); },
  run(h, t, p, dt) { locomote(h, p || 7, dt, h.gear === 'bat'); if (h.gear === 'bat') h.parentBat('hand'); },
  stance(h, t) {
    h.feet(STANCE_FF, STANCE_BF, 0, 0.9, 0);
    h.spine.rotation.x = 0.28; h.neck.rotation.set(-0.12, 1.15, 0);
    const tap = Math.max(0, Math.sin(t * 2.2)) * 0.025;
    _H.copy(KF.stance.H); _H.y += tap;
    h.batPose(_H, KF.stance.D, KF.stance.F);
  },
  leave(h, t) {
    const w = smooth(t / 0.25);
    h.feet(STANCE_FF, STANCE_BF, 0, lerp(0.9, 0.93, w), 0);
    h.spine.rotation.x = lerp(0.28, 0.12, w); h.neck.rotation.set(-0.12, lerp(1.15, 0.7, w), 0);
    _H.lerpVectors(KF.stance.H, KF.leave.H, w); _D.lerpVectors(KF.stance.D, KF.leave.D, w).normalize(); _F.lerpVectors(KF.stance.F, KF.leave.F, w);
    h.batPose(_H, _D, _F);
  },
  shot(h, t, p) {
    if (!p || typeof p !== 'object') p = { theta: 0, kind: 'ground', front: true };
    if (!h._plan || h._planP !== p) { h._plan = shotPlan(p); h._planP = p; }
    const P = h._plan;
    const u = clamp(t / 0.8, 0, 1);
    // footwork done by contact
    const fw = smooth(u / 0.38);
    _t1.lerpVectors(STANCE_FF, P.ff, fw); _t2.lerpVectors(STANCE_BF, P.bf, fw);
    h.feet(_t1, _t2, lerp(0, P.hipsX, fw), lerp(0.9, P.hipsY, fw), 0);
    h.spine.rotation.x = lerp(0.28, P.lean, fw);
    h.neck.rotation.set(-0.1, lerp(1.15, 0.55, fw), 0);
    let A, B, w;
    const S = KF.stance;
    if (u < 0.25) { A = S; B = P.b; w = smooth(u / 0.25); }
    else if (u < 0.4) { A = P.b; B = P.c; w = (u - 0.25) / 0.15; }
    else if (u < 0.72) { A = P.c; B = P.f; w = smooth((u - 0.4) / 0.32); }
    else { A = P.f; B = P.f; w = 1; }
    _H.lerpVectors(A.H, B.H, w); _D.lerpVectors(A.D, B.D, w).normalize();
    const fw2 = u < 0.4 ? smooth(u / 0.4) : 1;
    _F.lerpVectors(S.F, P.F, fw2);
    const twist = u < 0.4 ? lerp(-0.15, 0, smooth(u / 0.4)) : lerp(0, P.twist, smooth((u - 0.4) / 0.3));
    h.spine.rotation.y = twist;
    h.batPose(_H, _D, _F);
  },
  raiseBat(h, t) {
    h.parentBat('spine');
    h.feet(STANCE_FF, STANCE_BF, 0, 0.95, 0);
    const w = smooth(t / 0.4);
    _H.lerpVectors(KF.stance.H, KF.raise.H, w); _D.lerpVectors(KF.stance.D, KF.raise.D, w).normalize();
    h.batPose(_H, _D, KF.raise.F);
    h.neck.rotation.set(-0.3 * w, 0.6, 0);
  },
  bowl(h, t, p) {
    const u = clamp(t / 0.78, 0, 1);
    const pace = p !== 0;
    // gather/jump
    const jump = u < 0.32 ? Math.sin((u / 0.32) * Math.PI) * (pace ? 0.2 : 0.08) : 0;
    h.hips.position.y = 0.95 + jump - (u > 0.4 && u < 0.75 ? 0.08 : 0);
    // bowling arm (right): windmill from back (+1.0) over the top to front-down
    let ra;
    if (u < 0.32) ra = lerp(0.2, 1.4, smooth(u / 0.32));
    else if (u < 0.55) ra = lerp(1.4, 3.65, (u - 0.32) / 0.23);
    else ra = lerp(3.65, 6.0, smooth((u - 0.55) / 0.45));
    h.R.sh.rotation.x = ra; h.R.el.rotation.x = -0.05;
    // front arm up then pull down
    const la = u < 0.32 ? lerp(-0.2, -2.9, smooth(u / 0.32)) : u < 0.58 ? lerp(-2.9, 0.6, (u - 0.32) / 0.26) : 0.6;
    h.L.sh.rotation.x = la; h.L.el.rotation.x = -0.2;
    h.spine.rotation.x = u < 0.4 ? lerp(0.0, -0.28, smooth(u / 0.4)) : lerp(-0.28, 0.6, smooth((u - 0.4) / 0.3));
    h.spine.rotation.y = u < 0.45 ? lerp(0, 0.55, smooth(u / 0.45)) : lerp(0.55, -0.4, smooth((u - 0.45) / 0.35));
    // legs: front leg braced at delivery
    const s = u < 0.4 ? Math.sin(u * 14) : 0;
    h.LL.hip.rotation.x = u < 0.35 ? -0.6 * s : lerp(-0.7, -0.2, smooth((u - 0.45) / 0.4));
    h.LL.knee.rotation.x = u < 0.35 ? 0.4 : 0.12;
    h.RL.hip.rotation.x = u < 0.35 ? 0.6 * s : lerp(0.5, -0.9, smooth((u - 0.5) / 0.4));
    h.RL.knee.rotation.x = u < 0.5 ? 0.9 : 0.5;
  },
  keeper(h, t) {
    h.hips.position.y = 0.52;
    h.LL.hip.rotation.set(-1.35, 0, 0.35); h.RL.hip.rotation.set(-1.35, 0, -0.35);
    h.LL.knee.rotation.x = 2.0; h.RL.knee.rotation.x = 2.0;
    h.LL.ank.rotation.x = -0.6; h.RL.ank.rotation.x = -0.6;
    h.spine.rotation.x = 0.55; h.neck.rotation.x = -0.5;
    h.L.sh.rotation.set(-0.9, 0, -0.25); h.R.sh.rotation.set(-0.9, 0, 0.25);
    h.L.el.rotation.x = -0.4; h.R.el.rotation.x = -0.4;
  },
  keeperStand(h, t) {
    h.hips.position.y = 0.84; h.spine.rotation.x = 0.55;
    h.LL.hip.rotation.set(-0.45, 0, 0.18); h.RL.hip.rotation.set(-0.45, 0, -0.18);
    h.LL.knee.rotation.x = 0.75; h.RL.knee.rotation.x = 0.75;
    h.L.sh.rotation.set(-0.5, 0, -0.1); h.R.sh.rotation.set(-0.5, 0, 0.1);
    h.L.el.rotation.x = -0.3; h.R.el.rotation.x = -0.3; h.neck.rotation.x = -0.45;
  },
  catch(h, t, p) {
    const ht = clamp(p ?? 1, 0, 2.4);
    const a = -(1.0 + ht * 0.72);
    const w = smooth(t / 0.15);
    h.L.sh.rotation.set(a * w, 0, -0.28 * w); h.R.sh.rotation.set(a * w, 0, 0.28 * w);
    h.L.el.rotation.x = -0.35; h.R.el.rotation.x = -0.35;
    h.spine.rotation.x = ht < 0.6 ? 0.6 : 0.1;
    h.hips.position.y = ht < 0.6 ? 0.78 : 0.95;
    if (ht < 0.6) { h.LL.knee.rotation.x = 0.7; h.RL.knee.rotation.x = 0.7; h.LL.hip.rotation.x = -0.4; h.RL.hip.rotation.x = -0.4; }
    h.neck.rotation.x = -0.2 - ht * 0.15;
  },
  dive(h, t, p, dt, ex) {
    const w = smooth(t / 0.28);
    const side = ex.diveSide || 1;
    h.root.rotation.z = -side * 1.35 * w;
    h.hips.position.y = lerp(0.95, 0.32, w);
    h.L.sh.rotation.set(-3.0 * w, 0, 0); h.R.sh.rotation.set(-3.0 * w, 0, 0);
    h.LL.hip.rotation.x = -0.3 * w; h.RL.hip.rotation.x = 0.3 * w;
    if (t > 0.75) { const r = smooth((t - 0.75) / 0.4); h.root.rotation.z *= 1 - r; h.hips.position.y = lerp(0.32, 0.95, r); }
  },
  pickup(h, t) {
    const w = t < 0.35 ? smooth(t / 0.18) : 1 - smooth((t - 0.35) / 0.25);
    h.hips.position.y = lerp(0.95, 0.66, w); h.spine.rotation.x = lerp(0.05, 1.05, w);
    h.LL.hip.rotation.x = -0.9 * w; h.LL.knee.rotation.x = 1.2 * w; h.RL.hip.rotation.x = -0.2 * w; h.RL.knee.rotation.x = 0.6 * w;
    h.R.sh.rotation.x = -0.6 * w - 0.2; h.L.sh.rotation.x = -0.3 * w;
  },
  throw(h, t) {
    const u = clamp(t / 0.6, 0, 1);
    let ra, re;
    if (u < 0.4) { ra = lerp(0, 2.3, smooth(u / 0.4)); re = lerp(-0.2, -1.4, smooth(u / 0.4)); }
    else if (u < 0.55) { ra = lerp(2.3, -1.2, (u - 0.4) / 0.15); re = lerp(-1.4, -0.1, (u - 0.4) / 0.15); }
    else { ra = lerp(-1.2, -0.4, smooth((u - 0.55) / 0.45)); re = -0.2; }
    h.R.sh.rotation.set(ra, 0, -0.35); h.R.el.rotation.x = re;
    h.L.sh.rotation.set(-1.4 * (u < 0.55 ? 1 : 1 - (u - 0.55) * 2), 0, 0.2);
    h.spine.rotation.y = u < 0.4 ? -0.5 * smooth(u / 0.4) : lerp(-0.5, 0.5, smooth((u - 0.4) / 0.3));
    h.spine.rotation.x = u < 0.4 ? -0.05 : 0.3;
    h.LL.hip.rotation.x = -0.5; h.LL.knee.rotation.x = 0.2; h.RL.hip.rotation.x = 0.3; h.RL.knee.rotation.x = 0.3;
  },
  break(h, t) {
    const w = clamp(t / 0.2, 0, 1);
    h.R.sh.rotation.x = lerp(-2.4, -0.4, w); h.spine.rotation.x = 0.35 * w;
    h.hips.position.y = 0.88;
  },
  celebrate(h, t) {
    const j = Math.abs(Math.sin(t * 7)) * 0.12;
    h.hips.position.y = 0.95 + j;
    h.L.sh.rotation.set(-2.85, 0, 0.35); h.R.sh.rotation.set(-2.85, 0, -0.35);
    h.L.el.rotation.x = -0.25; h.R.el.rotation.x = -0.25;
    h.neck.rotation.x = -0.35;
    h.LL.knee.rotation.x = 0.3 + j; h.RL.knee.rotation.x = 0.3 + j;
  },
  appeal(h, t) {
    h.L.sh.rotation.set(-2.6, 0, 0.6); h.R.sh.rotation.set(-3.0, 0, -0.2);
    h.spine.rotation.x = -0.25; h.neck.rotation.x = -0.4;
  },
  uOut(h, t) { const w = smooth(t / 0.4); h.R.sh.rotation.set(-3.05 * w, 0, -0.08); h.R.el.rotation.x = -0.02; },
  u6(h, t) { const w = smooth(t / 0.4); h.L.sh.rotation.set(-3.0 * w, 0, 0.1); h.R.sh.rotation.set(-3.0 * w, 0, -0.1); },
  uWide(h, t) { const w = smooth(t / 0.4); h.L.sh.rotation.z = 1.55 * w; h.R.sh.rotation.z = -1.55 * w; h.L.el.rotation.x = 0; h.R.el.rotation.x = 0; },
  uNB(h, t) { const w = smooth(t / 0.4); h.R.sh.rotation.z = -1.55 * w; h.R.el.rotation.x = 0; },
  u4(h, t) {
    const w = smooth(t / 0.3);
    const s = Math.sin(t * 9);
    h.R.sh.rotation.set((-1.4 + s * 0.15) * w, 0, (-0.2 + s * 0.6) * w);
    h.R.el.rotation.x = -0.1;
  },
};
ANIMS.walkin = ANIMS.ready;
ANIMS.locomote = ANIMS.run;
