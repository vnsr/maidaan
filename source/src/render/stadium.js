// Static stadium: grass, pitch, markings, rope, LED boards, stands + crowd, lights, sky, screen.
import * as THREE from 'three';
import { BOUND_A, BOUND_B, CIRCLE_R, S_STUMPS_Z, N_STUMPS_Z } from '../engine/constants.js';

const ellR = (phi, a, b) => 1 / Math.sqrt((Math.sin(phi) / a) ** 2 + (Math.cos(phi) / b) ** 2);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function glowTex() {
  const c = canvas(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 63);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,245,220,.75)'); gr.addColorStop(0.5, 'rgba(255,235,200,.18)'); gr.addColorStop(1, 'rgba(255,235,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function pitchTexture() {
  const W = 256, H = 2048, c = canvas(W, H), g = c.getContext('2d');
  const mx = W / 3.66, mz = H / 26; // px per metre
  const X = (x) => W / 2 + x * mx, Z = (z) => H / 2 - z * mz;
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#b9a274'); grd.addColorStop(0.5, '#c8b386'); grd.addColorStop(1, '#b9a274');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // grass fringe at edges
  g.fillStyle = 'rgba(110,140,70,0.35)'; g.fillRect(0, 0, 14, H); g.fillRect(W - 14, 0, 14, H);
  // speckle noise
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
  g.putImageData(id, 0, 0);
  // worn areas near creases
  for (const end of [-1, 1]) {
    const zc = end * 9.4;
    const rg = g.createRadialGradient(X(0), Z(zc), 4, X(0), Z(zc), 110);
    rg.addColorStop(0, 'rgba(120,92,58,0.45)'); rg.addColorStop(1, 'rgba(120,92,58,0)');
    g.fillStyle = rg; g.fillRect(0, Z(zc) - 120, W, 240);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(95,72,45,${0.15 + Math.random() * 0.2})`; g.beginPath(); g.ellipse(X((Math.random() - 0.5) * 2.2), Z(zc + (Math.random() - 0.5) * 3), 3 + Math.random() * 5, 5 + Math.random() * 8, 0, 0, Math.PI * 2); g.fill(); }
  }
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 0.05 * mx; g.lineCap = 'butt';
  const line = (x1, z1, x2, z2) => { g.beginPath(); g.moveTo(X(x1), Z(z1)); g.lineTo(X(x2), Z(z2)); g.stroke(); };
  for (const s of [-1, 1]) {
    line(-1.83, s * 8.84, 1.83, s * 8.84); // popping crease
    line(-1.32, s * 10.06, 1.32, s * 10.06); // bowling crease
    for (const x of [-1.32, 1.32]) line(x, s * 8.84, x, s * 11.5); // return creases
    for (const x of [-0.89, 0.89]) line(x, s * 8.84, x, s * 8.2); // wide guides
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function grassMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uA = { value: BOUND_A }; sh.uniforms.uB = { value: BOUND_B };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform float uA; uniform float uB;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
vec2 p = vW.xz;
float band = mod(floor((p.y + 400.0) / 5.5), 2.0);
float band2 = mod(floor((p.x + 400.0) / 11.0), 2.0);
float ef = (p.x*p.x)/(uA*uA) + (p.y*p.y)/(uB*uB);
vec3 g1 = vec3(0.235, 0.47, 0.17), g2 = vec3(0.30, 0.56, 0.21);
vec3 col = mix(g1, g2, band);
col *= 0.96 + 0.06 * band2;
float n = vn(p * 0.35) * 0.6 + vn(p * 2.1) * 0.3 + vn(p * 9.0) * 0.1;
col *= 0.86 + 0.26 * n;
// worn area around pitch square
float sq = smoothstep(16.0, 6.0, length(vec2(p.x * 1.6, p.y * 0.55)));
col = mix(col, col * vec3(1.05, 0.98, 0.82), sq * 0.35);
// outside the rope
col = mix(col, vec3(0.20, 0.40, 0.15) * (0.9 + 0.2 * n), smoothstep(1.0, 1.02, ef));
// 30-yard circle (dashed)
float zc = clamp(p.y, ${S_STUMPS_Z.toFixed(2)}, ${N_STUMPS_Z.toFixed(2)});
float dc = abs(length(vec2(p.x, p.y - zc)) - ${CIRCLE_R.toFixed(2)});
float ang = atan(p.x, p.y - zc) * ${CIRCLE_R.toFixed(2)} + p.y;
float dash = step(0.5, fract(ang / 1.6));
col = mix(col, vec3(0.95), (1.0 - smoothstep(0.06, 0.12, dc)) * dash * 0.9);
vec4 diffuseColor = vec4(col, opacity);`);
  };
  return m;
}

function standsGeometry(N, gaps) {
  // profile in (r offset from rope, y)
  const prof = [[8.5, 0], [8.5, 1.8], [26, 11.5], [28.5, 11.5], [28.5, 13], [44, 25.5], [44, 29.5], [47, 29.5], [47, 0]];
  const pos = [], col = [], idx = [];
  const C = [new THREE.Color('#5f6b78'), new THREE.Color('#4a5563'), new THREE.Color('#6d7a86'), new THREE.Color('#3b434e')];
  let vi = 0;
  for (let i = 0; i < N; i++) {
    const p0 = (i / N) * Math.PI * 2, p1 = ((i + 1) / N) * Math.PI * 2;
    const pm = (p0 + p1) / 2;
    if (gaps.some(([c, w]) => Math.abs(Math.atan2(Math.sin(pm - c), Math.cos(pm - c))) < w)) continue;
    const sector = Math.floor(i / 6) % 2;
    for (let k = 0; k < prof.length - 1; k++) {
      const [ra, ya] = prof[k], [rb, yb] = prof[k + 1];
      const quad = [[p0, ra, ya], [p1, ra, ya], [p1, rb, yb], [p0, rb, yb]];
      const c = k === 2 || k === 5 ? C[sector] : k === 7 ? C[3] : C[2];
      for (const [ph, r, y] of quad) {
        const R = ellR(ph, BOUND_A, BOUND_B) + r;
        pos.push(Math.sin(ph) * R, y, Math.cos(ph) * R);
        col.push(c.r, c.g, c.b);
      }
      idx.push(vi, vi + 2, vi + 1, vi, vi + 3, vi + 2);
      vi += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function crowdMesh(count, gaps, palette) {
  // only the faces the pitch can see: +x, -x, +y and the front (+z); saves a third of the triangles
  const visible = (g) => {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name).array, sz = 18;
      const keep = new Float32Array(sz * 4);
      keep.set(a.subarray(0, sz * 3), 0); keep.set(a.subarray(sz * 4, sz * 5), sz * 3);
      out.setAttribute(name, new THREE.BufferAttribute(keep, 3));
    }
    return out;
  };
  const body = visible(new THREE.BoxGeometry(0.46, 0.5, 0.3).translate(0, 0.25, 0).toNonIndexed());
  const head = visible(new THREE.BoxGeometry(0.2, 0.22, 0.2).translate(0, 0.63, 0.02).toNonIndexed());
  const geo = new THREE.BufferGeometry();
  const merge = (name) => { const a = body.getAttribute(name).array, b = head.getAttribute(name).array; const out = new Float32Array(a.length + b.length); out.set(a); out.set(b, a.length); return out; };
  geo.setAttribute('position', new THREE.BufferAttribute(merge('position'), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(merge('normal'), 3));
  const nb = body.getAttribute('position').count, nh = head.getAttribute('position').count;
  const isHead = new Float32Array(nb + nh); isHead.fill(1, nb);
  geo.setAttribute('aHead', new THREE.BufferAttribute(isHead, 1));
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0 }, uWave: { value: -10 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPh; attribute float aAng; attribute float aHead; uniform float uTime; uniform float uExcite; uniform float uWave;')
      .replace('#include <color_vertex>', `#include <color_vertex>
vec3 skin = mix(vec3(0.93,0.76,0.6), vec3(0.36,0.23,0.14), fract(aPh * 7.31));
vColor.rgb = mix(vColor.rgb, skin, aHead);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float bob = uExcite * max(0.0, sin(uTime * 11.0 + aPh * 6.283)) * 0.42;
float dw = atan(sin(aAng - uWave), cos(aAng - uWave));
float wave = exp(-dw * dw * 60.0) * 0.9;
transformed.y += bob + wave + 0.03 * sin(uTime * 1.3 + aPh * 20.0);
if (wave > 0.3) transformed.y += transformed.y * 0.2;`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const ph = new Float32Array(count), ang = new Float32Array(count);
  const tiers = [[8.9, 1.9, 25.6, 11.3], [28.9, 13.1, 43.6, 25.3]];
  let n = 0, guard = 0;
  while (n < count && guard++ < count * 5) {
    const phi = Math.random() * Math.PI * 2;
    if (gaps.some(([cc, w]) => Math.abs(Math.atan2(Math.sin(phi - cc), Math.cos(phi - cc))) < w + 0.02)) continue;
    const t = Math.random() < 0.6 ? tiers[0] : tiers[1];
    const u = Math.random();
    const row = Math.floor(u * 14) / 14 + 0.035;
    const r = ellR(phi, BOUND_A, BOUND_B) + t[0] + (t[2] - t[0]) * row;
    const y = t[1] + (t[3] - t[1]) * row;
    p.set(Math.sin(phi) * r, y, Math.cos(phi) * r);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), phi + Math.PI);
    const sc = 0.85 + Math.random() * 0.3;
    s.set(sc, sc, sc);
    m4.compose(p, q, s);
    mesh.setMatrixAt(n, m4);
    c.set(palette[Math.floor(Math.random() * palette.length)]).multiplyScalar(0.75 + Math.random() * 0.4);
    mesh.setColorAt(n, c);
    ph[n] = Math.random(); ang[n] = phi;
    n++;
  }
  mesh.count = n;
  geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
  geo.setAttribute('aAng', new THREE.InstancedBufferAttribute(ang, 1));
  mesh.userData.uniforms = uniforms;
  return mesh;
}

function ropeGeometry(a, b, r) {
  const pts = [];
  for (let i = 0; i <= 256; i++) { const t = (i / 256) * Math.PI * 2; pts.push(new THREE.Vector3(Math.sin(t) * a, r, Math.cos(t) * b)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 256, r, 6, true);
}

function ringStrip(a, b, h, y0, N = 256) {
  const pos = [], uv = [], idx = [];
  let L = 0, prev = null;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const p = new THREE.Vector3(Math.sin(t) * a, 0, Math.cos(t) * b);
    if (prev) L += p.distanceTo(prev);
    prev = p; pts.push([p, L]);
  }
  pts.forEach(([p, l], i) => {
    pos.push(p.x, y0, p.z, p.x, y0 + h, p.z);
    uv.push(-l / 24, 0, -l / 24, 1);
    if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export class Stadium {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const q = opts.quality || 'high';
    const root = (this.root = new THREE.Group());
    scene.add(root);
    // ground
    const ground = new THREE.Mesh(new THREE.CircleGeometry(140, 96).rotateX(-Math.PI / 2), grassMaterial());
    ground.receiveShadow = true; root.add(ground);
    // pitch
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.66, 26).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: pitchTexture() }));
    pitch.position.y = 0.006; pitch.receiveShadow = true; root.add(pitch);
    // rope
    const rope = new THREE.Mesh(ropeGeometry(BOUND_A, BOUND_B, 0.075), new THREE.MeshLambertMaterial({ color: '#f4f4f4' }));
    root.add(rope);
    // LED boards
    this.adCanvas = canvas(2048, 64);
    this.adTex = new THREE.CanvasTexture(this.adCanvas);
    this.adTex.wrapS = THREE.RepeatWrapping; this.adTex.colorSpace = THREE.SRGBColorSpace;
    this.drawAds();
    const boards = new THREE.Mesh(ringStrip(BOUND_A + 3.2, BOUND_B + 3.2, 0.95, 0.0), new THREE.MeshBasicMaterial({ map: this.adTex, side: THREE.DoubleSide, toneMapped: false }));
    root.add(boards);
    this.boards = boards;
    // stands
    const gaps = [[0, 0.17], [Math.PI, 0.17]];
    this.dimMats = [];
    const standMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.dimMats.push(standMat);
    const stands = new THREE.Mesh(standsGeometry(q === 'low' ? 72 : 120, gaps), standMat);
    stands.receiveShadow = q === 'high';
    root.add(stands);
    // roofs over side stands
    const roofG = new THREE.BufferGeometry();
    {
      const pos = [], idx = []; let vi = 0;
      for (const [c0, c1] of [[0.55, Math.PI - 0.55], [Math.PI + 0.55, 2 * Math.PI - 0.55]]) {
        const N = 40;
        for (let i = 0; i < N; i++) {
          const p0 = c0 + ((c1 - c0) * i) / N, p1 = c0 + ((c1 - c0) * (i + 1)) / N;
          for (const [ph, r, y] of [[p0, 27, 34.5], [p1, 27, 34.5], [p1, 48, 31], [p0, 48, 31]]) {
            const R = ellR(ph, BOUND_A, BOUND_B) + r; pos.push(Math.sin(ph) * R, y, Math.cos(ph) * R);
          }
          idx.push(vi, vi + 2, vi + 1, vi, vi + 3, vi + 2); vi += 4;
        }
      }
      roofG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); roofG.setIndex(idx); roofG.computeVertexNormals();
    }
    const roofMat = new THREE.MeshLambertMaterial({ color: '#c9ced6', side: THREE.DoubleSide });
    roofMat.userData.base = '#c9ced6'; this.dimMats.push(roofMat);
    const roof = new THREE.Mesh(roofG, roofMat);
    root.add(roof);
    // crowd
    const pal = opts.crowdColors || ['#1f4fb8', '#ff8c1a', '#f2c230', '#0b5d3b', '#ffffff', '#d8d8d8', '#222222', '#e0303f', '#3a7bd5', '#f5e6c8'];
    this.crowd = crowdMesh(q === 'low' ? 2400 : q === 'med' ? 5200 : 9500, gaps, pal);
    root.add(this.crowd);
    this.dimMats.push(this.crowd.material);
    // sight screens
    for (const s of [1, -1]) {
      const R = BOUND_B + 7.5;
      const ss = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.6), new THREE.MeshLambertMaterial({ color: '#101214' }));
      ss.position.set(0, 3.5, s * R); root.add(ss);
    }
    // pavilions fill the end gaps
    for (const s of [1, -1]) {
      const R = BOUND_B + 14;
      const pav = new THREE.Group();
      const pm = new THREE.MeshLambertMaterial({ color: '#d9d2c3' }); pm.userData.base = '#d9d2c3'; this.dimMats.push(pm);
      const body = new THREE.Mesh(new THREE.BoxGeometry(40, 16, 14), pm);
      body.position.set(0, 8, s * (R + 9)); pav.add(body);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(36, 4.5, 0.3), new THREE.MeshLambertMaterial({ color: '#27384d', emissive: '#0b1522' }));
      glass.position.set(0, 11, s * (R + 1.9)); pav.add(glass);
      const roofP = new THREE.Mesh(new THREE.BoxGeometry(44, 1.2, 18), new THREE.MeshLambertMaterial({ color: '#8f1d21' }));
      roofP.position.set(0, 16.6, s * (R + 9)); pav.add(roofP);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(36, 0.6, 5), new THREE.MeshLambertMaterial({ color: '#efe9dc' }));
      deck.position.set(0, 7, s * (R + 0.5)); pav.add(deck);
      root.add(pav);
    }
    // floodlight towers
    this.lightHeads = [];
    const headTex = (() => {
      const c = canvas(128, 64), g = c.getContext('2d');
      g.fillStyle = '#2a2d33'; g.fillRect(0, 0, 128, 64);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
        const gr = g.createRadialGradient(8 + x * 16, 8 + y * 16, 1, 8 + x * 16, 8 + y * 16, 7);
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#b9c2cc'); g.fillStyle = gr;
        g.beginPath(); g.arc(8 + x * 16, 8 + y * 16, 6, 0, Math.PI * 2); g.fill();
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    this.headMat = new THREE.MeshBasicMaterial({ map: headTex, toneMapped: false, color: '#8a8f96' });
    for (const ph of [0.72, Math.PI - 0.72, Math.PI + 0.72, 2 * Math.PI - 0.72]) {
      const R = ellR(ph, BOUND_A, BOUND_B) + 56;
      const x = Math.sin(ph) * R, z = Math.cos(ph) * R;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.6, 58, 8), new THREE.MeshLambertMaterial({ color: '#7d838c' }));
      pole.position.set(x, 29, z); root.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 0.8), [this.headMat, this.headMat, this.headMat, this.headMat, this.headMat, new THREE.MeshLambertMaterial({ color: '#3a3f46' })]);
      head.position.set(x, 60, z); head.lookAt(0, 0, 0); root.add(head);
      this.lightHeads.push(head);
      const glow = new THREE.Sprite(this.glowMat || (this.glowMat = new THREE.SpriteMaterial({ map: glowTex(), color: '#fff6e0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
      glow.position.set(x * 0.985, 60, z * 0.985); glow.scale.set(46, 34, 1); glow.visible = false; root.add(glow);
      (this.glows || (this.glows = [])).push(glow);
    }
    // big screen
    this.screenCanvas = canvas(512, 288);
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas); this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const sph = Math.PI + 0.5;
    const SR = ellR(sph, BOUND_A, BOUND_B) + 44;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(19, 10.7), new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false }));
    screen.position.set(Math.sin(sph) * SR, 37, Math.cos(sph) * SR); screen.lookAt(0, 12, 0); root.add(screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(20, 11.6, 0.6), new THREE.MeshLambertMaterial({ color: '#1b1e23' }));
    frame.position.copy(screen.position); frame.quaternion.copy(screen.quaternion); frame.translateZ(-0.35); root.add(frame);
    this.drawScreen({ title: 'MAIDAAN', line1: 'Cricket', line2: '' });
    // sky
    this.skyU = { top: { value: new THREE.Color('#2f6fd6') }, bot: { value: new THREE.Color('#cfe3f7') }, sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() }, sunCol: { value: new THREE.Color('#fff4d6') }, stars: { value: 0 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vD; uniform vec3 top; uniform vec3 bot; uniform vec3 sunDir; uniform vec3 sunCol; uniform float stars;
float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
void main(){ float y = max(vD.y, 0.0); vec3 c = mix(bot, top, pow(y, 0.55));
 float s = max(dot(normalize(vD), sunDir), 0.0); c += sunCol * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.25);
 if (stars > 0.0) { vec3 q = floor(vD * 420.0); float st = step(0.9975, h(q)) * smoothstep(0.05, 0.3, vD.y); c += vec3(st) * stars; }
 gl_FragColor = vec4(c, 1.0); }`,
    }));
    sky.renderOrder = -1;
    root.add(sky);
    this.sky = sky;
  }

  drawAds(flash) {
    const c = this.adCanvas, g = c.getContext('2d');
    const W = c.width, H = c.height;
    if (flash) {
      g.fillStyle = flash.bg; g.fillRect(0, 0, W, H);
      g.font = '900 44px "Arial Black", Impact, sans-serif'; g.textBaseline = 'middle';
      for (let x = 0; x < W; x += 256) { g.fillStyle = flash.fg; g.fillText(flash.text, x + 16, H / 2 + 2); }
    } else {
      const panels = [['#0b1d3a', '#ffd23f', 'MAIDAAN'], ['#e2412b', '#ffffff', 'CRICKET'], ['#0f7a4a', '#ffffff', 'HOWZAT'], ['#ffd23f', '#14213d', 'SUPER OVER'], ['#1b1b1b', '#5ee6c9', 'FREE HIT'], ['#5b2a86', '#ffffff', 'BOUNDARY'], ['#f4f4f4', '#d62839', 'NO BALL'], ['#14213d', '#ffffff', 'MAIDAAN']];
      const pw = W / panels.length;
      panels.forEach(([bg, fg, txt], i) => {
        g.fillStyle = bg; g.fillRect(i * pw, 0, pw, H);
        g.fillStyle = fg; g.font = '900 34px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(txt, i * pw + pw / 2, H / 2 + 2);
      });
      g.textAlign = 'left';
    }
    this.adTex.needsUpdate = true;
  }
  flashBoards(kind, color) {
    const map = { four: { text: 'FOUR', bg: '#0d47a1', fg: '#ffffff' }, six: { text: 'SIX!', bg: '#ffb300', fg: '#1a1a1a' }, out: { text: 'WICKET', bg: '#c62828', fg: '#ffffff' }, free: { text: 'FREE HIT', bg: '#00897b', fg: '#ffffff' } };
    this.drawAds(map[kind]);
    clearTimeout(this._adT);
    this._adT = setTimeout(() => this.drawAds(), 3500);
  }
  drawScreen({ title, line1, line2, color = '#ffd23f' }) {
    const c = this.screenCanvas, g = c.getContext('2d');
    g.fillStyle = '#05070c'; g.fillRect(0, 0, c.width, c.height);
    const gr = g.createLinearGradient(0, 0, c.width, 0); gr.addColorStop(0, '#10233f'); gr.addColorStop(1, '#0a1220');
    g.fillStyle = gr; g.fillRect(8, 8, c.width - 16, c.height - 16);
    g.fillStyle = color; g.fillRect(8, 8, c.width - 16, 10);
    g.textAlign = 'center'; g.fillStyle = '#ffffff';
    g.font = '900 64px "Arial Black", Impact, sans-serif'; g.fillText(title, c.width / 2, 110);
    g.font = '700 40px Arial, sans-serif'; g.fillStyle = '#cfe0ff'; g.fillText(line1 || '', c.width / 2, 180);
    g.font = '700 30px Arial, sans-serif'; g.fillStyle = color; g.fillText(line2 || '', c.width / 2, 236);
    this.screenTex.needsUpdate = true;
  }
  setTime(tod) {
    const U = this.skyU;
    const dim = tod === 'night' ? 0.2 : tod === 'sunset' ? 0.7 : 1;
    for (const m of this.dimMats || []) { m.color.set(m.userData.base || '#ffffff').multiplyScalar(dim); }
    if (tod === 'night') {
      U.top.value.set('#03060f'); U.bot.value.set('#0f1a2e'); U.sunCol.value.set('#000000'); U.stars.value = 0.9;
      this.headMat.color.set('#ffffff');
      for (const g of this.glows || []) g.visible = true;
    } else if (tod === 'sunset') {
      U.top.value.set('#2b3f7a'); U.bot.value.set('#ffb36b'); U.sunCol.value.set('#ffcf8a'); U.stars.value = 0;
      U.sunDir.value.set(-0.75, 0.12, -0.65).normalize(); this.headMat.color.set('#cfd5db');
      for (const g of this.glows || []) g.visible = false;
    } else {
      U.top.value.set('#2a6ad4'); U.bot.value.set('#cfe4f8'); U.sunCol.value.set('#fff4d6'); U.stars.value = 0;
      U.sunDir.value.set(0.45, 0.75, 0.5).normalize(); this.headMat.color.set('#8a8f96');
      for (const g of this.glows || []) g.visible = false;
    }
  }
  update(t, excite, wave) {
    const u = this.crowd.userData.uniforms;
    u.uTime.value = t; u.uExcite.value = excite; u.uWave.value = wave;
    this.adTex.offset.x = (t * 0.02) % 1;
  }
}
