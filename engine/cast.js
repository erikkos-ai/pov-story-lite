// cast.js — 3D toon characters that talk TO YOU (the camera): big readable eyes with lids, brows, a real
// lip-synced mouth, acting poses that blend, walk cycles, and props locked to the hands.
// Built from primitives + code (no model files), so any member can make new people with one JSON line.
//
//   const jess = makePerson({ name: 'jess', skin: '#c98d68', hair: { style: 'ponytail', color: '#2b1a14' },
//                              top: { kind: 'jacket', color: '#3d5a8a', inner: '#f2e6d8' }, legs: '#2a2a35', shoes: '#f2f2f2' })
//   scene.add(jess.root);  jess.update(t, ctx)   // ctx = { cam, tl } — see Person.update
import * as THREE from 'three';
import { toon, ink, flat } from './toon.js';
import { clamp, smooth, ramp, lerp, n1, track, deg } from './kit.js';

const R = 0.165;          // head radius (big cartoon head ~ 1/3.2 of body)
const HY = 1.02;          // head y-stretch
const sph = (r, ws = 28, hs = 20) => new THREE.SphereGeometry(r, ws, hs);
const cap = (r, l, s = 10) => new THREE.CapsuleGeometry(r, l, 6, s * 2);
function mesh(geo, mat, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, shadow = true, noInk = false } = {}) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
  m.castShadow = shadow; m.receiveShadow = true; if (noInk) m.userData.noInk = true; return m;
}
const grp = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };
const faceZ = (x, y, lift = 0) => Math.sqrt(Math.max(0, R * R - x * x - (y / HY) * (y / HY))) + lift;   // point on the head surface

// ---------------- expressions ----------------
// browUp -1..1 (both brows), browIn -1..1 (+ = inner ends up = worried, - = angry), lid 0 wide..1 shut,
// pupil scale, smile -1..1, wide 0..1, open (resting jaw), squint (lower lid)
export const FACES = {
  neutral:   { browUp: 0, browIn: 0, lid: 0.18, pupil: 1, smile: 0.1, wide: 0.45, open: 0 },
  smile:     { browUp: 0.2, browIn: 0, lid: 0.22, pupil: 1, smile: 0.8, wide: 0.6, open: 0.05, squint: 0.3 },
  grin:      { browUp: 0.4, browIn: 0, lid: 0.2, pupil: 1, smile: 1, wide: 0.75, open: 0.35, squint: 0.4 },
  smirk:     { browUp: 0.1, browIn: -0.2, lid: 0.35, pupil: 1, smile: 0.5, wide: 0.5, open: 0, asym: 0.6 },
  worried:   { browUp: 0.35, browIn: 0.8, lid: 0.12, pupil: 0.9, smile: -0.35, wide: 0.4, open: 0.04 },
  scared:    { browUp: 0.75, browIn: 0.9, lid: 0.0, pupil: 0.7, smile: -0.55, wide: 0.55, open: 0.2 },
  terrified: { browUp: 1, browIn: 1, lid: 0.0, pupil: 0.55, smile: -0.7, wide: 0.7, open: 0.55 },
  surprised: { browUp: 1, browIn: 0.2, lid: 0.0, pupil: 0.8, smile: 0, wide: 0.35, open: 0.45 },
  angry:     { browUp: -0.3, browIn: -1, lid: 0.32, pupil: 1, smile: -0.4, wide: 0.6, open: 0.05 },
  determined:{ browUp: -0.1, browIn: -0.55, lid: 0.25, pupil: 1, smile: 0.1, wide: 0.5, open: 0 },
  shh:       { browUp: 0.3, browIn: 0.5, lid: 0.15, pupil: 1, smile: -0.1, wide: 0.2, open: 0 },
  sly:       { browUp: 0.2, browIn: -0.3, lid: 0.4, pupil: 1, smile: 0.55, wide: 0.55, open: 0, asym: 0.4 },
};
const FACE_KEYS = ['browUp', 'browIn', 'lid', 'pupil', 'smile', 'wide', 'open', 'squint', 'asym'];
const mixFace = (a, b, u) => { const o = {}; for (const k of FACE_KEYS) o[k] = lerp(a[k] ?? 0, b[k] ?? 0, u); return o; };

// ---------------- poses (joint rotations in radians, x = bend forward, z = out to the side) ----------------
// joints: spine, chest, neck, head, sL/sR (shoulder: arm raise), eL/eR (elbow), wL/wR (wrist), hL/hR (hip), kL/kR (knee)
const P = (o) => o;
export const POSES = {
  idle:    P({ sL: [0.05, 0, 0.12], sR: [0.05, 0, -0.12], eL: [-0.25, 0, 0], eR: [-0.25, 0, 0] }),
  // hands together at chest, nervous
  nervous: P({ chest: [0.08, 0, 0], sL: [0.55, 0.35, 0.2], sR: [0.55, -0.35, -0.2], eL: [-1.65, 0, 0], eR: [-1.65, 0, 0], wL: [0, 0, 0.3], wR: [0, 0, -0.3], neck: [0.12, 0, 0] }),
  // arms hugging self, shoulders up
  hug:     P({ chest: [0.12, 0, 0], sL: [0.9, 0.55, 0.15], sR: [0.9, -0.55, -0.15], eL: [-1.9, 0.2, 0], eR: [-1.9, -0.2, 0], neck: [0.15, 0, 0] }),
  // right hand up holding a phone at face height, filming forward
  filming: P({ sR: [1.25, -0.25, -0.15], eR: [-1.25, 0, 0], wR: [0.35, 0, 0], sL: [0.1, 0, 0.12], eL: [-0.35, 0, 0] }),
  // phone held low, looking down at the screen
  phoneLow:P({ sR: [0.55, -0.15, -0.1], eR: [-1.45, 0, 0], wR: [0.6, 0, 0], sL: [0.5, 0.2, 0.1], eL: [-1.45, 0, 0], neck: [0.35, 0, 0], head: [0.2, 0, 0] }),
  // pointing forward with the right arm
  point:   P({ sR: [1.45, -0.05, -0.05], eR: [-0.08, 0, 0], wR: [0, 0, 0], sL: [0.05, 0, 0.12], eL: [-0.3, 0, 0], chest: [0, -0.15, 0] }),
  // "come on" wave with the left hand, body half turned
  beckon:  P({ sL: [1.0, 0.2, 0.25], eL: [-1.1, 0, 0], wL: [-0.6, 0, 0], sR: [0.05, 0, -0.12], eR: [-0.3, 0, 0], chest: [0, 0.2, 0] }),
  // both palms up, shrug
  shrug:   P({ sL: [0.35, 0.3, 0.45], sR: [0.35, -0.3, -0.45], eL: [-1.35, -0.4, 0], eR: [-1.35, 0.4, 0], wL: [0, 0, -0.5], wR: [0, 0, 0.5], neck: [0, 0, 0.12] }),
  // both hands up, palms out (scared / "whoa")
  handsUp: P({ chest: [-0.1, 0, 0], sL: [1.2, 0.2, 0.6], sR: [1.2, -0.2, -0.6], eL: [-1.5, 0, 0], eR: [-1.5, 0, 0], wL: [-0.5, 0, 0], wR: [-0.5, 0, 0], neck: [-0.08, 0, 0] }),
  // a finger to the lips: "shhh"
  shh:     P({ sR: [1.0, -0.55, -0.1], eR: [-2.2, 0, 0], wR: [0.2, 0, 0], sL: [0.05, 0, 0.12], eL: [-0.3, 0, 0], neck: [0.05, 0, 0] }),
  // grab the viewer's sleeve: right arm forward, low
  reach:   P({ chest: [0.18, 0, 0], sR: [1.15, -0.1, -0.05], eR: [-0.35, 0, 0], wR: [0.2, 0, 0], sL: [0.35, 0.1, 0.1], eL: [-0.9, 0, 0] }),
  // cover the mouth with both hands
  gasp:    P({ chest: [-0.06, 0, 0], sL: [1.0, 0.6, 0.1], sR: [1.0, -0.6, -0.1], eL: [-2.15, 0, 0], eR: [-2.15, 0, 0], wL: [0.2, 0, 0], wR: [0.2, 0, 0], neck: [-0.06, 0, 0] }),
  // crouched, looking through something
  lean:    P({ spine: [0.25, 0, 0], chest: [0.15, 0, 0], neck: [-0.2, 0, 0], sL: [0.6, 0.1, 0.1], sR: [0.6, -0.1, -0.1], eL: [-1.0, 0, 0], eR: [-1.0, 0, 0] }),
  // flashlight / torch held forward with the right hand, left hand on it too
  torch:   P({ sR: [1.15, -0.2, -0.05], eR: [-0.45, 0, 0], sL: [1.0, 0.45, 0.05], eL: [-0.8, 0, 0], chest: [0.05, 0, 0] }),
  // explaining, hands open in front
  explain: P({ sL: [0.6, 0.25, 0.25], sR: [0.6, -0.25, -0.25], eL: [-1.2, -0.3, 0], eR: [-1.2, 0.3, 0], wL: [0, 0, -0.35], wR: [0, 0, 0.35] }),
};
const JOINTS = ['spine', 'chest', 'neck', 'head', 'sL', 'sR', 'eL', 'eR', 'wL', 'wR', 'hL', 'hR', 'kL', 'kR'];
const Z3 = [0, 0, 0];
function poseOf(p) { const o = {}; for (const j of JOINTS) o[j] = (p && p[j]) || Z3; return o; }
function mixPose(a, b, u) { const o = {}; for (const j of JOINTS) o[j] = [lerp(a[j][0], b[j][0], u), lerp(a[j][1], b[j][1], u), lerp(a[j][2], b[j][2], u)]; return o; }

// ---------------- lip-sync: words -> mouth (open, wide) ----------------
// letters are spread over the word (vowels get more time); the mouth eases between letter shapes. Slower and
// smaller than real speech reads better in cartoons (judge notes): we sample 3 points and average.
const VIS = (c) => {
  if ('aá'.includes(c)) return [0.85, 0.6]; if ('oó'.includes(c)) return [0.7, 0.3]; if ('eé'.includes(c)) return [0.5, 0.8];
  if ('iíy'.includes(c)) return [0.35, 0.9]; if ('uúw'.includes(c)) return [0.4, 0.15]; if ('mbp'.includes(c)) return [0, 0.45];
  if ('fv'.includes(c)) return [0.12, 0.6]; if ('lnrdt'.includes(c)) return [0.28, 0.55]; return [0.22, 0.5];
};
function wordShape(w, t) {
  const letters = w.w.toLowerCase().replace(/[^a-záéíóúäöü']/g, '');
  if (!letters.length) return [0.3, 0.5];
  const wt = [...letters].map(c => ('aeiouyáéíóú'.includes(c) ? 2.2 : 1)); const sum = wt.reduce((a, b) => a + b, 0);
  const u = clamp((t - w.s) / Math.max(0.05, w.e - w.s)) * sum; let acc = 0;
  for (let i = 0; i < letters.length; i++) { acc += wt[i]; if (u <= acc) return VIS(letters[i]); }
  return VIS(letters[letters.length - 1]);
}
export function mouthAt(words, t) {
  const at = (tt) => {
    for (let i = 0; i < words.length; i++) {
      const w = words[i]; if (tt < w.s - 0.03) return null; if (tt <= w.e + 0.02) return wordShape(w, tt);
    }
    return null;
  };
  let o = 0, wd = 0, n = 0;
  for (const dt of [-0.045, 0, 0.045]) { const s = at(t + dt); if (s) { o += s[0]; wd += s[1]; } else { wd += 0.45; } n++; }
  return { open: o / n * 0.82, wide: wd / n, talking: o > 0 };
}

// ---------------- build ----------------
export function makePerson(spec) {
  const S = { skin: '#d9a07a', eye: '#3b2a20', hair: { style: 'short', color: '#2b1d16' }, top: { kind: 'tee', color: '#cc4b3c' },
    legs: '#2b3040', shoes: '#efefef', height: 1, width: 1, blush: true, ...spec };
  const skin = toon(S.skin, { emissive: S.skin, ei: S.skinGlow ?? 0.22 }), topM = toon(S.top.color), legM = toon(S.legs), shoeM = toon(S.shoes), hairM = toon(S.hair.color);
  const root = grp(); root.name = S.name;
  const body = grp(); body.scale.setScalar(S.height); root.add(body);
  const hips = grp(0, 0.6, 0); body.add(hips);
  const J = {};
  // legs
  for (const [k, sx] of [['L', 1], ['R', -1]]) {
    const hip = grp(0.085 * sx, 0, 0); hips.add(hip); J['h' + k] = hip;
    hip.add(mesh(cap(0.064, 0.17), legM, { y: -0.13 }));
    const knee = grp(0, -0.28, 0); hip.add(knee); J['k' + k] = knee;
    knee.add(mesh(cap(0.057, 0.17), legM, { y: -0.12 }));
    knee.add(mesh(sph(0.07), shoeM, { y: -0.27, z: 0.04, sx: 0.85, sy: 0.6, sz: 1.45 }));
  }
  // torso
  const spine = grp(0, 0.02, 0); hips.add(spine); J.spine = spine;
  spine.add(mesh(sph(0.16), legM, { y: 0.02, sx: 1.05 * S.width, sy: 0.55, sz: 0.85 }));      // pelvis/belt area
  const chest = grp(0, 0.17, 0); spine.add(chest); J.chest = chest;
  const torsoGeo = cap(0.155, 0.16);
  chest.add(mesh(torsoGeo, topM, { y: 0.02, sx: 1.08 * S.width, sz: 0.82 }));
  if (S.top.kind === 'jacket') {     // open jacket: inner shirt panel in front + collar
    chest.add(mesh(cap(0.06, 0.2), toon(S.top.inner || '#eee'), { y: 0.03, z: 0.085, sx: 1.0, sz: 0.6 }));
    for (const sx of [1, -1]) chest.add(mesh(new THREE.BoxGeometry(0.03, 0.3, 0.03), topM, { x: 0.062 * sx, y: 0.05, z: 0.122, rz: -0.12 * sx }));
    chest.add(mesh(new THREE.TorusGeometry(0.095, 0.03, 10, 24), topM, { y: 0.21, rx: Math.PI / 2, sx: 1.15, sy: 0.95 }));
  }
  if (S.top.kind === 'hoodie') {     // hood behind the neck + strings + pocket
    chest.add(mesh(sph(0.12), topM, { y: 0.2, z: -0.08, sx: 1.25, sy: 0.75, sz: 0.8 }));
    for (const sx of [1, -1]) chest.add(mesh(cap(0.008, 0.08), toon('#f4f0e8'), { x: 0.04 * sx, y: 0.1, z: 0.135, noInk: true }));
    chest.add(mesh(sph(0.1), toon(S.top.pocket || S.top.color), { y: -0.08, z: 0.1, sx: 1.2, sy: 0.45, sz: 0.4 }));
  }
  if (S.backpack) chest.add(mesh(new THREE.BoxGeometry(0.24, 0.3, 0.12, 2, 2, 2), toon(S.backpack), { y: 0.02, z: -0.16 }));
  // arms
  for (const [k, sx] of [['L', 1], ['R', -1]]) {
    const sh = grp(0.165 * sx * S.width, 0.125, 0); chest.add(sh); J['s' + k] = sh;
    sh.add(mesh(sph(0.056), topM, { shadow: false }));
    sh.add(mesh(cap(0.05, 0.13), topM, { y: -0.1, shadow: false }));
    const el = grp(0, -0.2, 0); sh.add(el); J['e' + k] = el;
    el.add(mesh(cap(0.045, 0.12), S.top.short ? skin : topM, { y: -0.085, shadow: false }));
    const wr = grp(0, -0.185, 0); el.add(wr); J['w' + k] = wr;
    // mitten hand + thumb
    wr.add(mesh(sph(0.052), skin, { y: -0.045, sx: 0.9, sy: 1.05, sz: 0.6, shadow: false }));
    wr.add(mesh(cap(0.019, 0.035), skin, { x: 0.035 * sx, y: -0.03, z: 0.02, rz: 0.6 * sx, shadow: false }));
    const holdPt = grp(0, -0.06, 0.03); wr.add(holdPt); J['grip' + k] = holdPt;
  }
  // head
  const neck = grp(0, 0.235, 0); chest.add(neck); J.neck = neck;
  neck.add(mesh(cap(0.06, 0.03), skin, { y: 0.015 }));
  const head = grp(0, 0.035 + R * HY, 0.0); neck.add(head); J.head = head;
  head.add(mesh(sph(R, 40, 30), skin, { sy: HY }));
  for (const sx of [1, -1]) head.add(mesh(sph(0.035), skin, { x: (R - 0.005) * sx, y: -0.01, sx: 0.5, sz: 0.8 }));   // ears
  head.add(mesh(sph(0.026), skin, { y: -0.03, z: faceZ(0, -0.03, -0.012), sx: 1.05, sy: 0.85, sz: 0.85 }));       // nose
  // eyes
  const eyes = [];
  for (const sx of [1, -1]) {
    const ex = 0.06 * sx, ey = 0.008, ez = faceZ(ex, ey, -0.022);
    const e = grp(ex, ey, ez); e.rotation.y = 0.32 * sx * 0.55; head.add(e);
    const sc = grp(); sc.scale.set(1, 1.18, 0.55); e.add(sc);
    const white = mesh(sph(0.048, 32, 24), toon('#f7f3ec', { emissive: '#f7f3ec', ei: (S.skinGlow ?? 0.22) + 0.12 }), { shadow: false }); white.userData.noInk = false; sc.add(white);
    const lid = mesh(new THREE.SphereGeometry(0.0515, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), skin, { shadow: false }); sc.add(lid);
    const low = mesh(new THREE.SphereGeometry(0.0512, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin, { shadow: false, noInk: true }); sc.add(low);
    const pup = grp(); e.add(pup);
    const iris = mesh(new THREE.CircleGeometry(0.023, 28), toon(S.eye, { emissive: S.eye, ei: 0.35 }), { shadow: false, noInk: true }); pup.add(iris);   // lit like the face, so irises never glow in the dark
    const pupil = mesh(new THREE.CircleGeometry(0.0135, 24), flat('#0d0a0c'), { z: 0.0006, shadow: false, noInk: true }); pup.add(pupil);
    const hi = mesh(new THREE.CircleGeometry(0.0065, 16), flat('#ffffff'), { x: 0.008, y: 0.009, z: 0.0012, shadow: false, noInk: true }); pup.add(hi);
    const hi2 = mesh(new THREE.CircleGeometry(0.003, 12), flat('#ffffff'), { x: -0.007, y: -0.008, z: 0.0012, shadow: false, noInk: true }); pup.add(hi2);
    const brow = mesh(cap(0.011, 0.05), hairM, { shadow: false, rz: Math.PI / 2 }); brow.renderOrder = 2; head.add(brow);
    eyes.push({ e, sc, lid, low, pup, pupil, iris, brow, sx, ex, ey });
  }
  // blush
  if (S.blush) for (const sx of [1, -1]) { const b = mesh(new THREE.CircleGeometry(0.022, 20), new THREE.MeshBasicMaterial({ color: '#ff7d7d', transparent: true, opacity: 0.22, depthWrite: false }), { x: 0.092 * sx, y: -0.045, z: faceZ(0.092, -0.045, 0.002), ry: 0.6 * sx, shadow: false, noInk: true }); head.add(b); }
  // mouth (rebuilt every frame)
  const mouthG = grp(); head.add(mouthG);
  const mInside = new THREE.Mesh(new THREE.BufferGeometry(), flat('#4a1620')); mInside.userData.noInk = true; mouthG.add(mInside);
  const mTeeth = new THREE.Mesh(new THREE.BufferGeometry(), toon('#f2ede4')); mTeeth.userData.noInk = true; mouthG.add(mTeeth);
  const mTongue = new THREE.Mesh(new THREE.BufferGeometry(), flat('#d8606a')); mTongue.userData.noInk = true; mouthG.add(mTongue);
  const mLine = new THREE.Mesh(new THREE.BufferGeometry(), flat('#2a1418')); mLine.userData.noInk = true; mouthG.add(mLine);
  // hair
  buildHair(head, S.hair, hairM, S);
  if (S.glasses) {
    for (const sx of [1, -1]) head.add(mesh(new THREE.TorusGeometry(0.05, 0.007, 8, 28), toon(S.glasses), { x: 0.06 * sx, y: 0.018, z: faceZ(0.06, 0.018, 0.02), ry: 0.18 * sx, shadow: false, noInk: true }));
    head.add(mesh(cap(0.005, 0.025), toon(S.glasses), { y: 0.02, z: faceZ(0, 0.02, 0.022), rz: Math.PI / 2, shadow: false, noInk: true }));
  }
  ink(root, 0.0032);
  // eyes/mouth parts are drawn without ink lines: the whites get a thin line from their own shell above
  return new Person(S, root, J, eyes, { mInside, mTeeth, mTongue, mLine }, head);
}

function buildHair(head, H, m, S) {
  const st = H.style;
  const capGeo = (k = 0.56) => new THREE.SphereGeometry(R * 1.075, 36, 20, 0, Math.PI * 2, 0, Math.PI * k);
  if (st !== 'bald' && st !== 'beanie') { head.add(mesh(capGeo(0.45), m, { rx: -0.42, sy: HY, y: 0.012 })); head.add(mesh(sph(R * 1.04), m, { y: -0.005, z: -0.045, sx: 1.0, sy: HY * 0.98, sz: 0.85 })); }
  if (st === 'ponytail' || st === 'bun') {
    for (let i = 0; i < 5; i++) head.add(mesh(sph(0.046), m, { x: -0.09 + i * 0.045, y: 0.15 - Math.abs(i - 2) * 0.008, z: 0.085, sx: 1.15, sy: 0.6, sz: 0.65, rz: (i - 2) * 0.2 }));   // bangs
    for (const sx of [1, -1]) head.add(mesh(cap(0.03, 0.11), m, { x: 0.135 * sx, y: 0.02, z: 0.04, rz: 0.12 * sx }));   // side locks
    const tail = grp(0, 0.06, -0.17); tail.name = 'tail'; head.add(tail);
    if (st === 'ponytail') {
      tail.add(mesh(new THREE.TorusGeometry(0.03, 0.012, 8, 16), toon(H.tie || '#d94f6a'), { rx: Math.PI / 2 }));
      for (let i = 0; i < 4; i++) tail.add(mesh(sph(0.055 - i * 0.008), m, { y: -0.05 - i * 0.06, z: -0.03 - i * 0.012, sx: 0.85, sz: 0.85 }));
    } else tail.add(mesh(sph(0.07), m, { y: 0.07, z: 0.02 }));
  }
  if (st === 'curly' || st === 'afro') {
    const n = st === 'afro' ? 26 : 18, r0 = st === 'afro' ? 0.068 : 0.052;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 * 2.3, el = 0.15 + (i / n) * 1.0;
      const x = Math.cos(a) * Math.cos(el) * R * 1.02, z = Math.sin(a) * Math.cos(el) * R * 1.02 - 0.02, y = Math.sin(el) * R * 1.02 + 0.02;
      if (z > 0.09 && y < 0.11) continue;   // keep the face clear
      head.add(mesh(sph(r0, 16, 12), m, { x, y, z }));
    }
  }
  if (st === 'short' || st === 'spiky') for (let i = 0; i < 4; i++) head.add(mesh(sph(0.045), m, { x: -0.07 + i * 0.047, y: 0.152, z: 0.083, sx: 1.1, sy: 0.6, sz: 0.6, rz: (i - 1.5) * 0.15 }));
  if (st === 'long') { head.add(mesh(sph(0.15), m, { y: -0.06, z: -0.07, sx: 1.12, sy: 1.25, sz: 0.75 })); for (let i = 0; i < 5; i++) head.add(mesh(sph(0.046), m, { x: -0.09 + i * 0.045, y: 0.15, z: 0.085, sx: 1.1, sy: 0.65, sz: 0.6 })); }
  if (st === 'beanie') {
    head.add(mesh(new THREE.SphereGeometry(R * 1.09, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(H.hat || '#c4473a'), { rx: -0.38, y: 0.06, sy: 1.05 }));
    head.add(mesh(new THREE.TorusGeometry(R * 1.05, 0.028, 10, 40), toon(H.hat2 || H.hat || '#a63a30'), { rx: Math.PI / 2 - 0.38, y: 0.065, z: -0.005 }));
    head.add(mesh(sph(0.04), toon(H.pom || '#f2ece0'), { y: R * 1.1 + 0.05, z: -0.07 }));
    for (let i = 0; i < 3; i++) head.add(mesh(sph(0.035), m, { x: -0.11 + i * 0.11 + (i === 1 ? 0.02 : 0), y: 0.105, z: 0.115 - Math.abs(i - 1) * 0.04, sx: 1, sy: 0.5, sz: 0.6 }));
  }
}

const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4();

export class Person {
  constructor(S, root, J, eyes, mouth, head) {
    this.S = S; this.root = root; this.J = J; this.eyes = eyes; this.mouth = mouth; this.head = head;
    this.name = S.name; this.seed = [...S.name].reduce((a, c) => a + c.charCodeAt(0), 0);
    this.props = [];   // props never cast shadows onto faces

    this.setTracks({});
  }
  // tracks: path [{t, p:[x,z], yaw}] ; pose [{t, v:'name', d: blendSeconds}] ; face [{t, v:'name', d}] ;
  // look [{t, at:'cam'|[x,y,z]|null}] ; turn speed for look changes is the key's d (default 0.35 s)
  setTracks({ path, pose, face, look, words, y = 0, fear = 0 }) {
    this.path = path || [{ t: 0, p: [0, 0], yaw: 0 }];
    this.poseKeys = (pose || [{ t: 0, v: 'idle' }]).slice().sort((a, b) => a.t - b.t);
    this.faceKeys = (face || [{ t: 0, v: 'neutral' }]).slice().sort((a, b) => a.t - b.t);
    this.lookKeys = (look || [{ t: 0, at: 'cam' }]).slice().sort((a, b) => a.t - b.t);
    this.words = words || [];
    this.fearT = typeof fear === 'function' ? fear : () => fear;
    this.posT = track(this.path.map(k => ({ t: k.t, v: [k.p[0], k.p[1]], move: k.move, linear: k.linear, snap: k.snap })));
    this.yawT = track(this.path.map(k => ({ t: k.t, v: k.yaw ?? 0, move: k.turn ?? k.move, snap: k.snap })));
    this.baseY = y;
    return this;
  }
  hold(prop, hand = 'R', { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
    prop.position.set(x, y, z); prop.rotation.set(rx, ry, rz); prop.traverse(m => { if (m.isMesh) m.castShadow = false; }); this.J['grip' + hand].add(prop); this.props.push(prop); return prop;
  }
  // blended named-key value at t (keys {t, v, d}): returns [a, b, u]
  keysAt(keys, t, dflt = 0.35) {
    let i = 0; while (i < keys.length - 1 && t >= keys[i + 1].t) i++;
    const cur = keys[i], prev = keys[i - 1];
    if (!prev || t < cur.t) return [cur.v, cur.v, 1];
    const u = smooth(ramp(t, cur.t, cur.t + (cur.d ?? dflt)));
    // blend from what was showing just before this key started (prev, possibly itself mid-blend: approximated by prev.v)
    return [prev.v, cur.v, u];
  }
  walkDist(t) {   // distance travelled up to t (pure: sampled integral)
    let d = 0, last = this.posT(0); const n = Math.ceil(t * 20);
    for (let i = 1; i <= n; i++) { const p = this.posT((i / n) * t); d += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; }
    return d;
  }
  update(t, ctx = {}) {
    const J = this.J, sd = this.seed, fear = this.fearT(t);
    // ---- place + walk ----
    const p = this.posT(t), yaw = this.yawT(t);
    const p2 = this.posT(t + 0.05), speed = Math.hypot(p2[0] - p[0], p2[1] - p[1]) / 0.05;
    const walk = clamp(speed / 0.9);
    const dist = this.walkDist(t), ph = dist / 0.62 * Math.PI;      // one step per 0.62 m
    this.root.position.set(p[0], this.baseY + Math.abs(Math.sin(ph)) * 0.025 * walk, p[1]);
    this.root.rotation.y = yaw;
    // ---- pose ----
    const [pa, pb, pu] = this.keysAt(this.poseKeys, t);
    const pose = mixPose(poseOf(POSES[pa]), poseOf(POSES[pb]), pu);
    // walk layer: legs + arm swing (arm swing fades when the pose uses the arms)
    const sw = Math.sin(ph) * walk;
    pose.hL = [pose.hL[0] + sw * 0.5, pose.hL[1], pose.hL[2]]; pose.hR = [pose.hR[0] - sw * 0.5, pose.hR[1], pose.hR[2]];
    pose.kL = [pose.kL[0] - Math.max(0, -sw) * 0.75 * walk, 0, 0]; pose.kR = [pose.kR[0] - Math.max(0, sw) * 0.75 * walk, 0, 0];
    const armFree = (pa === 'idle' ? 1 : 0) * (1 - pu) + (pb === 'idle' ? 1 : 0) * pu;
    pose.sL = [pose.sL[0] - sw * 0.35 * armFree, pose.sL[1], pose.sL[2]]; pose.sR = [pose.sR[0] + sw * 0.35 * armFree, pose.sR[1], pose.sR[2]];
    // breathing + idle life (slow, small: no jitter) + fear tremble (still smooth: 3 Hz noise, tiny)
    const br = Math.sin(t * (1.6 + fear * 1.6) + sd) * (0.012 + fear * 0.01);
    pose.chest = [pose.chest[0] + br, pose.chest[1] + n1(t * 0.35, sd) * 0.04, pose.chest[2] + n1(t * 0.3, sd + 3) * 0.02];
    pose.spine = [pose.spine[0], pose.spine[1], pose.spine[2] + n1(t * 0.25, sd + 9) * 0.02];
    const trem = fear > 0.5 ? (fear - 0.5) * 0.02 : 0;
    // ---- head look ----
    const [la, lb, lu] = this.lookAt(t);
    const look = this.lookAngles(la, lb, lu, ctx);
    pose.neck = [pose.neck[0] + look[1] * 0.4, pose.neck[1] + look[0] * 0.45, pose.neck[2]];
    pose.head = [pose.head[0] + look[1] * 0.6 + n1(t * 0.5, sd + 5) * 0.03 + n1(t * 3, sd) * trem, pose.head[1] + look[0] * 0.55 + n1(t * 0.4, sd + 7) * 0.04, pose.head[2] + n1(t * 0.33, sd + 11) * 0.04];
    // talking: small nods on stressed words
    const m = mouthAt(this.words, t);
    if (m.talking) pose.head[0] += Math.sin(t * 7.5 + sd) * 0.02;
    for (const j of JOINTS) {
      const o = J[j]; if (!o) continue; const r = pose[j], c = j[0];
      if (c === 'e') o.rotation.set(r[0], r[1], r[2]);                         // elbow: -x bends the forearm forward
      else if (c === 'k') o.rotation.set(-r[0], 0, 0);                          // knee: shin folds back
      else if (c === 's') o.rotation.set(-r[0], r[1], r[2] + (j === 'sL' ? 0.05 : -0.05));   // shoulder: +x raises forward
      else if (c === 'h' && j !== 'head') o.rotation.set(-r[0], r[1], r[2]);    // hip: +x swings forward
      else if (c === 'w') o.rotation.set(-r[0], r[1], r[2]);
      else o.rotation.set(r[0], r[1], r[2]);                                    // spine/chest/neck/head: +x leans/nods forward
    }
    // ---- face ----
    const [fa, fb, fu] = this.keysAt(this.faceKeys, t, 0.25);
    const F = mixFace({ ...FACES.neutral, ...FACES[fa] }, { ...FACES.neutral, ...FACES[fb] }, fu);
    // blinks: every 2.5-4.5 s, 0.16 s, plus a blink at most face changes
    let blink = 0; { const per = 3.4; const k = Math.floor((t + sd * 0.37) / per); const off = 1.2 + n1(k * 1.7, sd) * 1.0; const bt = k * per - sd * 0.37 + off + 1.2; blink = Math.max(pulse01(t, bt, 0.17), pulse01(t, bt - per, 0.17)); }
    const fk = this.faceKeys.find(k => k.t <= t && t < k.t + 0.2 && k.t > 0.1); if (fk) blink = Math.max(blink, pulse01(t, fk.t, 0.18) * 0.9);
    const lid = clamp(F.lid + (1 - F.lid) * blink);
    for (const E of this.eyes) {
      E.lid.rotation.x = lerp(-1.25, 1.62, lid);
      E.low.rotation.x = lerp(1.5, 0.35, clamp((F.squint || 0) * 0.6 + blink * 0.0));
      // gaze: pupils move on the eye front; look target drives them ahead of the head
      const gx = clamp(look[0] * 0.9 + n1(t * 0.9, sd + E.sx) * 0.08, -0.6, 0.6), gy = clamp(-look[1] * 0.8, -0.5, 0.5);
      const px = gx * 0.02, py = gy * 0.018 + 0.0, rr = 0.048, zf = 0.55 * rr * Math.sqrt(Math.max(0, 1 - (px * px + (py / 1.18) * (py / 1.18)) / (rr * rr))) + 0.0012;
      E.pup.position.set(px, py, zf); E.pup.scale.setScalar(1);
      E.pupil.scale.setScalar(F.pupil * (1 + fear * 0.05));
      // brows: up/down + inner tilt (sx: +1 = left eye on the character)
      const by = 0.088 + F.browUp * 0.014 + blink * -0.004, bx = E.ex * 1.0;
      const inner = F.browIn;
      E.brow.position.set(bx, by + Math.abs(inner) * 0.004, faceZ(bx, by, 0.004));
      E.brow.rotation.set(-0.25, E.sx * 0.35, Math.PI / 2 + E.sx * inner * 0.32 + (F.asym || 0) * (E.sx > 0 ? 0.25 : 0));
    }
    // ---- mouth ----
    const open = clamp(Math.max(F.open, m.open) * (m.talking ? 1 : 1)), wide = m.talking ? lerp(m.wide, F.wide, 0.3) : F.wide;
    this.drawMouth(open, wide, F.smile, F.asym || 0);
    // ponytail sway
    const tail = this.head.getObjectByName('tail'); if (tail) tail.rotation.set(0.15 + Math.sin(ph) * 0.12 * walk, n1(t * 0.8, sd) * 0.15, Math.sin(ph * 0.5) * 0.2 * walk);
  }
  lookAt(t) {
    const k = this.lookKeys; let i = 0; while (i < k.length - 1 && t >= k[i + 1].t) i++;
    const cur = k[i], prev = k[i - 1];
    if (!prev || t < cur.t) return [cur.at, cur.at, 1];
    return [prev.at, cur.at, smooth(ramp(t, cur.t, cur.t + (cur.d ?? 0.4)))];
  }
  lookAngles(a, b, u, ctx) {
    const ang = (target) => {
      if (target == null) return [0, 0];
      if (Array.isArray(target) && target.length === 2) return target;   // [yaw, pitch] in radians, relative
      let w;
      if (target === 'cam') w = ctx.cam ? ctx.cam.position : null; else w = tmpV.set(...target);
      if (!w) return [0, 0];
      // into the character's frame (root yaw), from the head position
      const hp = new THREE.Vector3(); this.J.neck.getWorldPosition(hp); hp.y += 0.2;
      const d = w.clone().sub(hp); const yaw = Math.atan2(d.x, d.z) - this.root.rotation.y;
      const yy = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      const pit = Math.atan2(d.y, Math.hypot(d.x, d.z));
      return [clamp(yy, -1.3, 1.3), clamp(pit, -0.7, 0.7)];
    };
    const A = ang(a), B = ang(b);
    return [lerp(A[0], B[0], u), -lerp(A[1], B[1], u)];
  }
  drawMouth(open, wide, smile, asym) {
    const N = 14, w = lerp(0.026, 0.05, wide) * (1 + open * 0.08), y0 = -0.083, lift = 0.0035;
    const cy = (s) => smile * 0.011 + (s > 0 ? asym * 0.006 : -asym * 0.002);
    const up = [], lo = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = lerp(-w, w, u), bell = Math.sin(u * Math.PI), c = lerp(cy(-1), cy(1), u);
      const curve = -smile * 0.012 * bell;                         // a smile bends the lips into a U
      up.push([x, y0 + c * (1 - bell) + curve + open * 0.006 * bell]);
      lo.push([x, y0 + c * (1 - bell) + curve - open * 0.05 * Math.pow(bell, 0.8)]);
    }
    const make = (ptsTop, ptsBot, z) => {
      const sh = new THREE.Shape(); sh.moveTo(...ptsTop[0]); for (const q of ptsTop.slice(1)) sh.lineTo(...q);
      for (const q of ptsBot.slice().reverse()) sh.lineTo(...q);
      const g = new THREE.ShapeGeometry(sh); const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) pa.setZ(i, faceZ(pa.getX(i), pa.getY(i), z));
      g.computeVertexNormals(); return g;
    };
    const M = this.mouth; for (const k of ['mInside', 'mTeeth', 'mTongue', 'mLine']) M[k].geometry.dispose();
    if (open > 0.085) {
      M.mInside.geometry = make(up, lo, lift);
      const th = Math.min(0.012, open * 0.03); const teethBot = up.map(([x, y], i) => [x, Math.max(lo[i][1], y - th * Math.sin((i / N) * Math.PI) ** 0.3)]);
      M.mTeeth.geometry = make(up, teethBot, lift + 0.0006);
      const tg = lo.map(([x, y], i) => [x * 0.7, y + 0.002]), tt = lo.map(([x, y], i) => [x * 0.7, y + open * 0.018 * Math.sin((i / N) * Math.PI)]);
      M.mTongue.geometry = open > 0.25 ? make(tt, tg, lift + 0.0006) : new THREE.BufferGeometry();
      // lip line around the opening
      const o = 0.0028; M.mLine.geometry = make(up.map(([x, y]) => [x * 1.06, y + o]), lo.map(([x, y]) => [x * 1.06, y - o]), lift - 0.0004);
    } else {
      M.mInside.geometry = new THREE.BufferGeometry(); M.mTeeth.geometry = new THREE.BufferGeometry(); M.mTongue.geometry = new THREE.BufferGeometry();
      const th = 0.0032; M.mLine.geometry = make(up.map(([x, y], i) => [x, y + th * Math.sin((i / N) * Math.PI) * 0.6 + 0.0012]), lo.map(([x, y], i) => [x, y - th * Math.sin((i / N) * Math.PI) - 0.0008]), lift);
    }
  }
}
const pulse01 = (t, a, d) => (t < a || t > a + d) ? 0 : Math.sin(((t - a) / d) * Math.PI);
