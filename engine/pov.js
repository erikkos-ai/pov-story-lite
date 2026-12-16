// pov.js — YOU. A first-person camera that walks, breathes and flinches, and your own two hands in the frame
// (five-finger hands with sleeves, poses that blend, props locked to the grip), plus a handheld flashlight
// whose beam really lights the world.
//
//   const you = new Pov(S.cam, { sleeve: '#2f6f73', skin: '#d9a07a' })
//   you.setTracks({ path, look, hands: { L: [...], R: [...] }, fear, bumps })
//   you.update(t)   // before rendering the frame
//
// path : [{t, p:[x,y,z]}]  eye position (y = eye height, 1.5 for a teen). Walking bob comes from the distance moved.
// look : [{t, v:[yawDeg, pitchDeg], over?}]  where you look. over = overshoot for startled turns (1.2..2).
// hands: per hand [{t, pos:[x,y,z], rot:[x,y,z], grip:'relaxed'|'grip'|'point'|'open'|'fist'|'pinch'|'hold', d}] in camera space
//        (x right, y up, z = -forward). d = blend time. Hands lag the head a little (they swing when you turn).
// fear : number or fn(t) 0..1 — faster breathing, a small smooth tremble.
// bumps: [{t, amp}] a single soft camera bump (a slam, a scare). Never a shake loop: Erik's no-jitter rule.
import * as THREE from 'three';
import { toon, ink, flat } from './toon.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, smooth, ramp, lerp, n1, track, deg } from './kit.js';

const GRIPS = {   // per finger [base curl, tip curl] for index, middle, ring, pinky; thumb [curl, across]
  relaxed: { f: [[0.35, 0.35], [0.45, 0.4], [0.55, 0.45], [0.65, 0.5]], th: [0.2, 0.25], spread: 0.08 },
  grip:    { f: [[1.25, 1.2], [1.3, 1.25], [1.3, 1.25], [1.25, 1.2]], th: [0.75, 0.9], spread: 0.0 },
  hold:    { f: [[1.0, 0.9], [1.1, 1.0], [1.15, 1.05], [1.2, 1.1]], th: [0.55, 0.7], spread: 0.02 },
  point:   { f: [[0.0, 0.05], [1.4, 1.3], [1.45, 1.3], [1.4, 1.25]], th: [0.7, 0.8], spread: 0.04 },
  open:    { f: [[0.05, 0.05], [0.0, 0.05], [0.05, 0.05], [0.1, 0.08]], th: [-0.1, 0.05], spread: 0.22 },
  fist:    { f: [[1.6, 1.5], [1.6, 1.5], [1.6, 1.5], [1.6, 1.5]], th: [0.9, 1.0], spread: 0 },
  pinch:   { f: [[0.75, 0.6], [0.9, 0.8], [1.1, 0.9], [1.2, 1.0]], th: [0.55, 0.45], spread: 0.03 },
  card:    { f: [[0.12, 0.1], [0.14, 0.1], [0.22, 0.16], [0.3, 0.22]], th: [0.3, 0.3], spread: 0.04, tb: [-0.5, 0.25, 0.0], tm: [0.15, 0, 0] },   // holding a flat thing (photo, card) by its edge: fingers flat behind, thumb on the front
  claw:    { f: [[0.5, 0.9], [0.5, 0.95], [0.55, 0.95], [0.6, 0.9]], th: [0.3, 0.5], spread: 0.18 },
};
// tb/tm (optional): exact thumb base/tip angles, written for the LEFT hand (mirrored for the right), for grips the [curl, across] pair can't reach (thumb on the front of a held card)
const mixGrip = (a, b, u) => ({ f: a.f.map((x, i) => [lerp(x[0], b.f[i][0], u), lerp(x[1], b.f[i][1], u)]), th: [lerp(a.th[0], b.th[0], u), lerp(a.th[1], b.th[1], u)], spread: lerp(a.spread, b.spread, u),
  tw: lerp(a.tb ? 1 : 0, b.tb ? 1 : 0, u), tb: b.tb || a.tb, tm: b.tm || a.tm });

function buildHand(side, skinM, sleeveM, cuffM) {
  // local frame: wrist at origin, fingers point to -z (forward), back of the hand up (+y), thumb to the inside.
  const s = side === 'R' ? 1 : -1;          // thumb side: right hand thumb points to -x (inside), left to +x
  const g = new THREE.Group(); const fingers = []; let thumb;
  const m = (geo, mat, o = {}) => { const x = new THREE.Mesh(geo, mat); Object.assign(x.position, { x: o.x || 0, y: o.y || 0, z: o.z || 0 }); if (o.s) x.scale.set(...o.s); if (o.r) x.rotation.set(...o.r); x.castShadow = true; return x; };
  // palm: a soft slab
  g.add(m(new RoundedBoxGeometry(0.084, 0.03, 0.092, 4, 0.013), skinM, { y: 0.0, z: -0.046 }));
  g.add(m(new THREE.SphereGeometry(0.03, 18, 12), skinM, { x: 0.022 * (side === 'R' ? 1 : -1) * -1, y: -0.006, z: -0.03, s: [0.9, 0.6, 1.3] }));   // thumb muscle, soft
  // sleeve + cuff going back from the wrist toward the bottom of the frame
  // the forearm leaves the wrist back, down and OUT toward the frame corner (seen from your eyes it comes in diagonally)
  const out = side === 'R' ? 1 : -1, v = new THREE.Vector3(0.42 * out, -0.5, 0.75).normalize();
  const fq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
  const fa = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.06, 6, 16), skinM); fa.position.copy(v).multiplyScalar(0.035); fa.quaternion.copy(fq); fa.castShadow = true; g.add(fa);   // bare wrist
  const sl = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.42, 6, 18), sleeveM); sl.position.copy(v).multiplyScalar(0.29); sl.quaternion.copy(fq); sl.castShadow = true; g.add(sl);
  const cf = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.018, 22), cuffM); cf.position.copy(v).multiplyScalar(0.035); cf.quaternion.copy(fq); g.add(cf);
  const L1 = [0.03, 0.034, 0.032, 0.026], L2 = [0.025, 0.028, 0.026, 0.021], X = [0.033, 0.011, -0.011, -0.031];
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group(); base.position.set(X[i] * -s, 0.0, -0.088 + Math.abs(i - 1.3) * 0.004); g.add(base);
    const r = i === 3 ? 0.0082 : 0.0093;
    base.add(m(new THREE.CapsuleGeometry(r, L1[i], 4, 12), skinM, { z: -L1[i] / 2, r: [Math.PI / 2, 0, 0] }));
    const mid = new THREE.Group(); mid.position.z = -L1[i]; base.add(mid);
    mid.add(m(new THREE.CapsuleGeometry(r * 0.95, L2[i], 4, 12), skinM, { z: -L2[i] / 2, r: [Math.PI / 2, 0, 0] }));
    // nail: a flat pale disc on the back of the tip
    mid.add(m(new THREE.SphereGeometry(r * 0.75, 12, 8), toon('#f3d6c8'), { y: r * 0.6, z: -L2[i] * 0.95, s: [1, 0.35, 1.2] }));
    fingers.push({ base, mid });
  }
  // thumb: from the inner side of the palm, angled forward and down
  const tb = new THREE.Group(); tb.position.set(0.04 * -s, -0.008, -0.03); tb.rotation.set(0, 0.7 * -s, 0); g.add(tb);
  tb.add(m(new THREE.CapsuleGeometry(0.0105, 0.03, 4, 12), skinM, { z: -0.018, r: [Math.PI / 2, 0, 0] }));
  const tm = new THREE.Group(); tm.position.z = -0.034; tb.add(tm);
  tm.add(m(new THREE.CapsuleGeometry(0.0098, 0.022, 4, 12), skinM, { z: -0.012, r: [Math.PI / 2, 0, 0] }));
  thumb = { base: tb, mid: tm, s };
  const grip = new THREE.Group(); grip.position.set(0, -0.032, -0.06); g.add(grip);   // where held props attach (inside the curled fingers)
  ink(g, 0.0022);
  g.scale.setScalar(0.72);
  return { g, fingers, thumb, grip, s };
}
function poseHand(H, G) {
  H.fingers.forEach((f, i) => { const sp = (i - 1.5) * G.spread * 0.5 * H.s; f.base.rotation.set(-G.f[i][0], sp, 0); f.mid.rotation.set(-G.f[i][1], 0, 0); });
  const b = [-G.th[0] * 0.6, 0.7 * -H.s + G.th[1] * 0.6 * H.s, G.th[0] * 0.5 * H.s], m2 = [-G.th[1] * 0.9, 0, 0], w = G.tw || 0;
  if (w > 0) { const k = -H.s; b[0] = lerp(b[0], G.tb[0], w); b[1] = lerp(b[1], G.tb[1] * k, w); b[2] = lerp(b[2], G.tb[2] * k, w); m2[0] = lerp(m2[0], G.tm[0], w); m2[1] = lerp(m2[1], G.tm[1] * k, w); m2[2] = lerp(m2[2], G.tm[2] * k, w); }
  H.thumb.base.rotation.set(...b); H.thumb.mid.rotation.set(...m2);
}

export function flashlight({ body = '#8b95a8', ring = '#b9bec9', beam = true } = {}) {
  const g = new THREE.Group();
  const B = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.017, 0.15, 20), toon(body, { emissive: body, ei: 0.25 })); B.rotation.x = Math.PI / 2; B.position.z = -0.02; g.add(B);
  const Hd = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.021, 0.05, 24), toon(body)); Hd.rotation.x = Math.PI / 2; Hd.position.z = -0.115; g.add(Hd);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.022, 20), toon('#f2c230')); band.rotation.x = Math.PI / 2; band.position.z = 0.03; g.add(band);   // yellow grip band: reads as a flashlight, not a lump
  const btn = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), toon('#c9463d')); btn.position.set(0, 0.018, -0.03); g.add(btn);
  const lensM = new THREE.MeshBasicMaterial({ color: '#fff6dd' }); const lens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 24), lensM); lens.rotation.y = Math.PI; lens.position.z = -0.1405; lens.userData.noInk = true; g.add(lens);
  ink(g, 0.0024);
  const spot = new THREE.SpotLight('#ffe9c4', 2.4, 20, deg(26), 0.6, 1.0);   // decay 1: close faces don't blow out, far walls still get light
  spot.position.set(0, 0, -0.15); spot.castShadow = false;   // shadows from a light at your eye only add noise
  spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.camera.near = 0.1; spot.shadow.normalBias = 0.02;
  const tgt = new THREE.Object3D(); tgt.position.set(0, 0, -6); g.add(tgt); spot.target = tgt; g.add(spot);
  // fake volumetric beam: an additive cone that fades along its length and at its edges
  let cone = null;
  if (beam) {
    const geo = new THREE.ConeGeometry(1.25, 5.2, 40, 1, true); geo.translate(0, -2.6, 0); geo.rotateX(-Math.PI / 2); geo.rotateX(Math.PI);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { k: { value: 0.06 }, col: { value: new THREE.Color('#ffe2b0') } },
      vertexShader: `varying float vz; varying vec3 vN; varying vec3 vV; void main(){ vz = -position.z / 5.2; vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float k; uniform vec3 col; varying float vz; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); float a = k * edge * pow(1. - clamp(vz, 0., 1.), 1.7) * smoothstep(0., .06, vz); gl_FragColor = vec4(col * a, a); }` });
    cone = new THREE.Mesh(geo, mat); cone.position.z = -0.145; cone.userData.noInk = true; cone.renderOrder = 10; g.add(cone);
  }
  return { g, spot, lens, lensM, cone, base: 9 };
}

export class Pov {
  // frame: hands are placed in camera space; 9:16 is narrow, so x is squeezed to keep both hands in the lower corners.
  constructor(cam, { sleeve = '#2f6f73', cuff = null, skin = '#d9a07a', eye = 1.5, frame = [0.56, 0.82, 1], fill = 0.35 } = {}) {
    this.cam = cam; this.eye = eye; this.frame = frame;
    this.base = { L: [0.12, -0.32, 0], R: [0.12, 0.4, 0] };   // each hand's resting turn, added to its keys' rot (holdTorch() changes R)
    // a soft warm fill that travels with you (the bounce of your flashlight): faces near you always read
    this.fill = new THREE.PointLight('#ffd6ad', fill, 4, 2); this.fill.position.set(0.0, 0.35, 0.45); cam.add(this.fill);
    const skinM = toon(skin), sleeveM = toon(sleeve), cuffM = toon(cuff || new THREE.Color(sleeve).multiplyScalar(0.75).getStyle());
    this.rig = new THREE.Group();       // follows the camera, hands live in it
    this.H = { L: buildHand('L', skinM, sleeveM, cuffM), R: buildHand('R', skinM, sleeveM, cuffM) };
    this.H.L.g.scale.set(1, 1, 1); this.H.R.g.scale.set(1, 1, 1);
    this.rig.add(this.H.L.g, this.H.R.g);
    this.setTracks({});
  }
  add(scene) { scene.add(this.rig); scene.add(this.cam); return this; }
  hold(prop, hand = 'R', { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) { prop.position.set(x, y, z); prop.rotation.set(rx, ry, rz); this.H[hand].grip.add(prop); return prop; }
  // a flashlight held in a hand lights what you LOOK at (the hand is angled for the picture, the beam is not)
  aimLight(f, dist = 7) { this.aim = { f, tgt: new THREE.Object3D() }; this.aim.tgt.position.set(0, 0.35, -dist); this.rig.add(this.aim.tgt); f.spot.target = this.aim.tgt; return f; }
  setTracks({ path, look, hands, fear = 0, bumps = [], stepLen = 0.72 }) {
    path = path || [{ t: 0, p: [0, this.eye, 0] }]; look = look || [{ t: 0, v: [0, 0] }];
    this.pathT = track(path.map(k => ({ t: k.t, v: k.p, move: k.move, linear: k.linear, snap: k.snap })));
    this.lookT = track(look.map(k => ({ t: k.t, v: k.v, move: k.move, over: k.over, snap: k.snap, linear: k.linear })));
    this.handT = {}; this.gripK = {};
    for (const side of ['L', 'R']) {
      const ks = (hands && hands[side]) || [{ t: 0, pos: side === 'R' ? [0.17, -0.2, -0.36] : [-0.19, -0.26, -0.34], rot: [0, 0, 0], grip: 'relaxed' }];
      this.handT[side] = { pos: track(ks.map(k => ({ t: k.t, v: k.pos, move: k.move, over: k.over, snap: k.snap }))), rot: track(ks.map(k => ({ t: k.t, v: k.rot || [0, 0, 0], move: k.move, over: k.over, snap: k.snap }))) };
      this.gripK[side] = ks.map(k => ({ t: k.t, v: k.grip || 'relaxed', d: k.d ?? 0.3 }));
      this.handT[side].vis = track(ks.map(k => ({ t: k.t, v: k.hide ? 1 : 0, move: k.move, snap: k.snap })));
    }
    this.fearT = typeof fear === 'function' ? fear : () => fear;
    this.bumps = bumps; this.stepLen = stepLen; this._steps = null;
    return this;
  }
  dist(t) { let d = 0, last = this.pathT(0); const n = Math.max(1, Math.ceil(t * 30)); for (let i = 1; i <= n; i++) { const p = this.pathT((i / n) * t); d += Math.hypot(p[0] - last[0], p[2] - last[2]); last = p; } return d; }
  // footstep times (for the sound mix): every time the step phase passes a whole step
  steps(dur) {
    if (this._steps) return this._steps; const out = []; let last = 0, d = 0, prev = this.pathT(0);
    for (let t = 1 / 60; t < dur; t += 1 / 60) { const p = this.pathT(t); d += Math.hypot(p[0] - prev[0], p[2] - prev[2]); prev = p; const k = Math.floor(d / this.stepLen); if (k > last) { out.push({ t: +t.toFixed(3), side: k % 2 }); last = k; } }
    return (this._steps = out);
  }
  update(t) {
    const cam = this.cam, fear = this.fearT(t);
    const p = this.pathT(t), p2 = this.pathT(t + 0.06); const speed = Math.hypot(p2[0] - p[0], p2[2] - p[2]) / 0.06;
    const walk = clamp(speed / 1.0), d = this.dist(t), ph = (d / this.stepLen) * Math.PI;
    // bob: a soft vertical dip each step + a slow sway; amplitude grows with walking speed. All smooth.
    const bobY = -Math.abs(Math.sin(ph)) * 0.028 * walk + 0.014 * walk, bobX = Math.sin(ph * 0.5) * 0.014 * walk;
    const breath = Math.sin(t * (1.5 + fear * 1.7)) * (0.004 + fear * 0.004);
    let [yaw, pitch] = this.lookT(t);
    yaw += n1(t * 0.23, 3) * 0.9 + n1(t * 2.2, 7) * fear * 0.35; pitch += n1(t * 0.19, 5) * 0.6 + breath * 30 + n1(t * 2.4, 9) * fear * 0.3;
    let roll = Math.sin(ph * 0.5) * 0.5 * walk + n1(t * 0.2, 11) * 0.4;
    let bump = 0; for (const b of this.bumps) { const k = t - b.t; if (k >= 0 && k < 0.45) bump += Math.sin(k * 26) * Math.exp(-k * 9) * b.amp; }
    pitch += bump * 2.2; roll += bump * 1.2;
    cam.position.set(p[0] + Math.cos(deg(yaw)) * bobX, p[1] + bobY + breath, p[2] + Math.sin(deg(yaw)) * bobX);
    cam.rotation.set(0, 0, 0); cam.rotation.order = 'YXZ'; cam.rotation.set(deg(pitch), deg(-yaw), deg(roll));   // yaw: + = turn right
    cam.updateMatrixWorld(true);
    // the hand rig follows the camera with a little lag (hands swing when the head turns)
    const [yawL, pitchL] = this.lookT(t - 0.09); const lagYaw = clamp((yaw - yawL) * 0.25, -6, 6), lagPit = clamp((pitch - pitchL) * 0.25, -5, 5);
    this.rig.position.copy(cam.position); this.rig.rotation.order = 'YXZ';
    this.rig.rotation.set(deg(pitch - lagPit), deg(-(yaw - lagYaw)), deg(roll * 0.6));
    for (const side of ['L', 'R']) {
      const H = this.H[side], T = this.handT[side];
      const pos = T.pos(t), rot = T.rot(t), s = side === 'R' ? 1 : -1;
      const sw = Math.sin(ph + (side === 'R' ? 0 : Math.PI)) * 0.012 * walk;
      const F = this.frame; H.g.position.set(pos[0] * F[0] + sw * 0.4, pos[1] * F[1] + Math.abs(Math.cos(ph)) * 0.01 * walk + breath * 1.5 + n1(t * 0.5, s * 13) * 0.004 + n1(t * 3, s * 17) * fear * 0.003, pos[2] * F[2] + sw);
      const bs = this.base[side]; H.g.rotation.set(rot[0] + bs[0], rot[1] + bs[1], rot[2] + bs[2]);   // base: hands turned a little inward
      H.g.visible = T.vis(t) < 0.5;
      // grip blend
      const ks = this.gripK[side]; let i = 0; while (i < ks.length - 1 && t >= ks[i + 1].t) i++;
      const cur = ks[i], prev = ks[i - 1]; const u = prev && t >= cur.t ? smooth(ramp(t, cur.t, cur.t + cur.d)) : 1;
      poseHand(H, mixGrip(GRIPS[prev ? prev.v : cur.v], GRIPS[cur.v], u));
    }
    this.rig.updateMatrixWorld(true);
    if (this.aim && this.aim.f.cone) { const c = this.aim.f.cone, w = new THREE.Vector3(); this.aim.tgt.getWorldPosition(w); c.parent.updateMatrixWorld(true);
      const lp = c.parent.worldToLocal(w.clone()); const from = c.position.clone(); const dir = lp.sub(from).normalize(); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir); }
    return { yaw, pitch, walk };
  }
}
