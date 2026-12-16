// The Dare — Part 1. A POV horror-mystery episode: you, Jess (filming her livestream) and Milo (terrified)
// spend the night in the old Kessler School. Every move is placed on the voice timeline (tl.B(beat)), so the
// same choreography fits any voice or language.
import * as THREE from 'three';
import { makeStage } from '../../engine/stage.js';
import { makePerson } from '../../engine/cast.js';
import { CAST } from '../../engine/castlib.js';
// the photo in the locker: the three of you, from the front, by flash, five minutes ago (Jess with her phone, you in the middle, Milo)
const US = [
  { skin: CAST.jess.skin, hair: CAST.jess.hair.color, style: 'ponytail', tie: CAST.jess.hair.tie, top: CAST.jess.top.color, inner: CAST.jess.top.inner, phone: '#e8506e', look: 0.5 },
  { skin: '#d39a74', hair: '#2b1a12', style: 'short', top: '#3a3e4c', look: 0.2 },
  { skin: CAST.milo.skin, style: 'beanie', hat: CAST.milo.hair.hat, hat2: CAST.milo.hair.hat2, pom: CAST.milo.hair.pom, top: CAST.milo.top.color, look: -0.4 },
];
import { Pov, flashlight } from '../../engine/pov.js';
import { school, phone, polaroid, dust } from '../../engine/world.js';
import { clamp, ramp, smooth, ease, lerp, n1, track } from '../../engine/kit.js';

const S = await makeStage({ timing: './timing_{lang}.json', fov: 66 });
const { scene, cam, tl, hud } = S;
hud.setCast(S.script.cast);
const B = id => tl.B(id);

// ---------------- world ----------------
scene.background = new THREE.Color('#06070c'); scene.fog = new THREE.FogExp2('#07080f', 0.055);
scene.add(new THREE.HemisphereLight('#4f60a0', '#241c24', 0.95));
const W = school(); scene.add(W.g);
const motes = dust(380); scene.add(motes.pts);
// the locker that "slammed": the right-side locker nearest z = -8.8
const lockId = Object.keys(W.lockers).filter(k => k[0] === 'R').sort((a, b) => Math.abs(W.lockers[a].L.position.z + 5.6) - Math.abs(W.lockers[b].L.position.z + 5.6))[0];
const LK = W.lockers[lockId]; const LKz = LK.L.position.z;
// the locker that SLAMS in the hook: close enough (~3 m) that you see the door swing
const slamId = Object.keys(W.lockers).filter(k => k[0] === 'R').sort((a, b) => Math.abs(W.lockers[a].L.position.z + 2.4) - Math.abs(W.lockers[b].L.position.z + 2.4))[0];
const SL = W.lockers[slamId]; const SLz = SL.L.position.z;
// the photo inside it, and the copy that ends up in your hand
const photoIn = polaroid({ people: US }); LK.L.add(photoIn.g); photoIn.g.position.set(0.0, 1.535, -0.04); photoIn.g.rotation.set(0, 0, 0.05);   // taped to the front edge of the shelf, hanging at eye level, facing out
{ // dress the inside of THE locker so it reads as somebody's open locker: lighter back, books on the shelf, a hook, tape on the photo
  const T = (w, h, d, c, x, y, z, rz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshToonMaterial({ color: c })); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; LK.L.add(m); return m; };
  T(0.37, 1.3, 0.004, '#3c424c', 0, 1.0, -0.458);                                   // back panel, light enough that the photo and the hole read
  T(0.05, 0.2, 0.15, '#a7423c', -0.12, 1.735, -0.3); T(0.04, 0.18, 0.15, '#3d5f7c', -0.075, 1.725, -0.3); T(0.035, 0.16, 0.13, '#d9c27a', 0.11, 1.715, -0.3, 0.25);   // books
  T(0.02, 0.05, 0.04, '#c7ccd3', 0.13, 1.5, -0.44);                                 // coat hook
  T(0.045, 0.014, 0.003, '#f3e9b8', 0.003, 1.59, -0.037, 0.05);                         // tape strip on the photo
}

// ---------------- cast ----------------
const jess = makePerson({ ...CAST.jess, height: 1.06 }), milo = makePerson({ ...CAST.milo, height: 1.0 });
scene.add(jess.root, milo.root);
const ph = phone(); jess.hold(ph.g, 'R', { y: -0.02, z: 0.03, rx: -Math.PI / 2 + 0.25, ry: Math.PI, rz: 0 });

// ---------------- you ----------------
const you = new Pov(cam, { sleeve: '#3a3e4c', cuff: '#e9e1cf', skin: '#d39a74' }).add(scene);
const fl = flashlight(); you.aimLight(fl);
{ const q = S.q, n = (k, d) => (q.get(k) || d).split(',').map(Number); const m = n('tm', '0,-0.02,-0.07,0,0.75,0');   // the barrel lies ACROSS the fist (head out by the thumb, tail past the pinky), never along the fingers
  you.hold(fl.g, 'R', { x: m[0], y: m[1], z: m[2], rx: m[3], ry: m[4], rz: m[5] }); you.base.R = n('baseR', '0.25,-0.35,-0.25'); }
const photoHand = polaroid({ people: US }); you.H.L.g.add(photoHand.g); photoHand.g.scale.setScalar(1 / 0.72);   // once grabbed, the photo is part of the left hand: bottom edge between the thumb (front) and the flat fingers (behind)
const PH = globalThis.PH || { pos: [0.025, -0.03, -0.14], rot: [Math.PI / 2, 0, Math.PI] };
photoHand.g.position.set(...PH.pos); photoHand.g.rotation.set(...PH.rot);

// ---------------- timeline ----------------
const t = {}; for (const b of tl.T.beats) t[b.id] = tl.B(b.id);
const E = 1.32;                               // your eye height
const P0 = [0, E, 0.6];
const lockerLook = [0.95, E, LKz + 0.06];   // right in front of the open locker, looking in
const JL = [0.15, LKz - 1.15];   // where Jess waits: ahead-left, out of the locker shot AND out of the line down the hall 
const IN = (() => { const v = new THREE.Vector3(0.0, 1.535, -0.04).applyMatrix4(LK.L.matrixWorld); return [v.x, v.y, v.z]; })();   // look into the open locker, at the photo                 // where Jess waits at the locker (ahead-right, out of the locker shot)       // where you stand to look into the locker
const yawTo = (from, to) => Math.atan2(to[0] - from[0], -(to[2] - from[2])) * 180 / Math.PI;
const pitchTo = (from, to) => Math.atan2(to[1] - from[1], Math.hypot(to[0] - from[0], to[2] - from[2])) * 180 / Math.PI;
const doors = [0, 1.35, -23.9];
// someone standing in the music-room doorway, black against the warm light: there while the piano plays, gone when you look again
const inLamp = new THREE.PointLight('#cfe0ff', 0, 1.6, 1.4); { const v = new THREE.Vector3(0, 1.1, -0.3).applyMatrix4(LK.L.matrixWorld); inLamp.position.copy(v); } scene.add(inLamp);   // a little light so you can see inside the open locker when you reach in
const figure = new THREE.Group(); { const blk = new THREE.MeshBasicMaterial({ color: '#040406' });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.85, 6, 16), blk); body.position.y = 0.75; figure.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), blk); head.position.y = 1.55; figure.add(head);
  for (const sx of [1, -1]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.6, 4, 10), blk); arm.position.set(0.25 * sx, 0.85, 0); arm.rotation.z = 0.08 * sx; figure.add(arm); } }
figure.position.set(0.42, 0, -23.35); figure.visible = false; scene.add(figure);
const exitDir = [-2.2, 1.6, -14.4];

const walkEnd = t.milo2.at(0.15);
const GQ = (() => { const q = S.q, n = (k, d) => (q.get(k) || d).split(',').map(Number); return { a: n('ga', '0.0,-0.15,-0.55'), g: n('gg', '0.0,-0.075,-0.73'), r: n('gr', '-1.69,-2.82,0') }; })();
const face = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);   // yaw for a person at a=[x,z] to face b=[x,z]
const Y0 = [P0[0], P0[2]], YL = [lockerLook[0], lockerLook[2]], YE = [0.3, LKz + 0.2];
you.setTracks({
  path: [
    { t: 0, p: P0 }, { t: t.walk.s, p: P0 }, { t: walkEnd, p: [0.35, E, LKz + 3.2] , linear: false }, { t: t.reach.s + 0.1, p: lockerLook },
    { t: t.piano.s, p: lockerLook }, { t: t.nar2.e, p: [0.3, E, LKz + 0.2] }, { t: t.choice.e, p: [0.3, E, LKz + 0.2] },
  ],
  look: [
    { t: 0, v: [yawTo(P0, [-0.1, 1.22, -0.22]), pitchTo(P0, [-0.1, 1.16, -0.22])] },                                                   // Milo, right in your face
    { t: t.slam.s + 0.05, v: [yawTo(P0, [-0.1, 1.22, -0.22]), pitchTo(P0, [-0.1, 1.16, -0.22])] }, { t: t.slam.s + 0.42, v: [yawTo(P0, [1.45, 1.25, SLz]), pitchTo(P0, [1.45, 1.25, SLz])], over: 1.5 },
    { t: t.ctx.s + 0.7, v: [yawTo(P0, [1.45, 1.25, SLz]), -4], move: 0.1 },
    { t: t.ctx.s + 2.0, v: [yawTo(P0, [-0.85, 1.3, -0.75]) + 4, -5] },                                       // to Jess, filming you
    { t: t.jess1.on('music') - 0.1, v: [yawTo(P0, [-0.85, 1.3, -0.75]) + 4, -5], move: 0.1 }, { t: t.jess1.on('music') + 0.7, v: [3, -1] },   // she points down the hall
    { t: t.jess1.e, v: [0, -2] },
    { t: t.walk.s + 0.8, v: [yawTo(P0, [0.7, 1.3, -4.5]), -6] }, { t: t.walk.e + 0.3, v: [14, -4] },       // sweep the lockers left, then right
    { t: t.milo2.s - 0.05, v: [14, -4], move: 0.1 }, { t: t.milo2.s + 0.4, v: [yawTo([0.35, E, LKz + 3.2], [-0.42, 1.25, LKz + 2.45]), -7] }, { t: t.milo2.on('locker') - 0.15, v: [yawTo([0.35, E, LKz + 3.2], [-0.42, 1.25, LKz + 2.45]), -7], move: 0.1 }, { t: t.milo2.on('locker') + 0.35, v: [yawTo([0.35, E, LKz + 3.2], [1.45, 1.2, LKz]), pitchTo([0.35, E, LKz + 3.2], [1.45, 1.0, LKz])], over: 1.25 },  // the open locker
    { t: t.reach.s + 0.1, v: [yawTo(lockerLook, IN), pitchTo(lockerLook, IN) + 2] }, { t: t.reach.s + 0.9, v: [yawTo(lockerLook, IN) + 3, pitchTo(lockerLook, IN) - 4] }, { t: t.reach.e, v: [60, -30] },     // look into it, then down at the photo
    { t: t.jess2.on('someone') - 0.1, v: [60, -30], move: 0.1 }, { t: t.jess2.on('someone') + 0.5, v: [yawTo(lockerLook, [JL[0], 1.3, JL[1]]), -6] },   // up to Jess
    { t: t.milo3.s - 0.05, v: [yawTo(lockerLook, [JL[0], 1.3, JL[1]]), -6], move: 0.1 }, { t: t.milo3.s + 0.45, v: [yawTo(lockerLook, [-0.3, 1.2, LKz + 0.25]), -6] },                        // to Milo
    { t: t.piano.s + 0.05, v: [yawTo(lockerLook, [-0.3, 1.2, LKz + 0.25]), -6], move: 0.05 }, { t: t.piano.s + 0.4, v: [yawTo(lockerLook, doors) - 1, pitchTo(lockerLook, doors)], over: 1.4 },   // whip to the music room
    { t: t.jess3.s + 0.1, v: [yawTo(lockerLook, doors), -1], move: 0.1 }, { t: t.jess3.s + 0.6, v: [yawTo([0.3, E, LKz + 0.2], [-0.6, 1.3, LKz - 0.75]) - 2, -3] },     // Jess, centred for her whole line
    { t: t.jess3.on('who') + 0.3, v: [yawTo([0.3, E, LKz + 0.2], [-0.6, 1.3, LKz - 0.75]) - 1, -3] },

    { t: t.choice.e, v: [yawTo([0.3, E, LKz + 0.2], doors), 1] },
  ],
  hands: {
    R: [   // the flashlight hand
      { t: 0, pos: [0.15, -0.2, -0.34], rot: [0.12, -0.05, 0.05], grip: 'grip' },
      { t: t.slam.s + 0.1, pos: [0.15, -0.2, -0.34], rot: [0.12, -0.05, 0.05], grip: 'grip' }, { t: t.slam.s + 0.45, pos: [0.13, -0.15, -0.38], rot: [0.22, 0.05, 0.05], grip: 'grip', over: 1.3 },
      { t: t.ctx.s + 1.5, pos: [0.16, -0.22, -0.33], rot: [0.05, -0.05, 0.05], grip: 'grip' },
      { t: t.reach.s, pos: [0.16, -0.22, -0.33], rot: [0.05, -0.05, 0.05], grip: 'grip' }, { t: t.reach.s + 0.5, pos: [0.19, -0.25, -0.3], rot: [-0.05, 0.25, 0.08], grip: 'grip' },
      { t: t.piano.s + 0.1, pos: [0.19, -0.25, -0.3], rot: [-0.05, 0.25, 0.08], grip: 'grip' }, { t: t.piano.s + 0.45, pos: [0.14, -0.17, -0.37], rot: [0.18, 0.0, 0.05], grip: 'grip', over: 1.2 },
      { t: t.jess3.s, pos: [0.14, -0.17, -0.37], rot: [0.18, 0.0, 0.05], grip: 'grip' }, { t: t.jess3.s + 0.5, pos: [0.2, -0.27, -0.32], rot: [0.2, 0.05, 0.05], grip: 'grip' },
    ],
    L: [   // the free hand
      { t: 0, pos: [-0.2, -0.34, -0.28], rot: [0.3, 0.1, -0.2], grip: 'relaxed' },
      { t: t.slam.s + 0.05, pos: [-0.2, -0.34, -0.28], rot: [0.3, 0.1, -0.2], grip: 'relaxed' }, { t: t.slam.s + 0.4, pos: [-0.18, -0.24, -0.34], rot: [0.0, 0.15, -0.3], grip: 'open', over: 1.3 },   // flinch
      { t: t.ctx.s + 1.2, pos: [-0.21, -0.36, -0.28], rot: [0.3, 0.1, -0.2], grip: 'relaxed' },
      { t: t.walk.s + 0.2, pos: [-0.21, -0.36, -0.28], rot: [0.3, 0.1, -0.2], grip: 'relaxed' },
      { t: t.walk.s + 0.8, pos: [-0.2, -0.23, -0.4], rot: [-0.1, 0.35, -0.15], grip: 'open' },          // feeling your way down the dark hall
      { t: t.milo2.s + 0.3, pos: [-0.2, -0.24, -0.4], rot: [-0.05, 0.3, -0.12], grip: 'claw' },
      { t: t.reach.s, pos: [-0.21, -0.36, -0.28], rot: [0.3, 0.1, -0.2], grip: 'relaxed' },
      { t: t.reach.s + 0.5, pos: GQ.a, rot: GQ.r, grip: 'open' },          // reach up to the photo on the shelf edge
      { t: t.reach.s + 0.8, pos: GQ.g, rot: GQ.r, grip: 'card', d: 0.15 },   // pinch it: thumb in front, fingers behind
      { t: t.reach.e - 0.15, pos: [0.01, -0.2, -0.3], rot: [-1.69, -2.82, 0], grip: 'card' },            // turn it up to your face
      { t: t.jess2.on('someone') + 0.2, pos: [0.01, -0.2, -0.3], rot: [-1.69, -2.82, 0], grip: 'card' },
      { t: t.jess2.on('someone') + 0.8, pos: [-0.16, -0.62, -0.3], rot: [-1.69, -2.82, 0], grip: 'card' },
      { t: t.piano.s + 0.05, pos: [-0.16, -0.62, -0.3], rot: [-1.69, -2.82, 0], grip: 'card' }, { t: t.piano.s + 0.4, pos: [-0.2, -0.62, -0.32], rot: [-1.69, -2.82, 0], grip: 'card', over: 1.3 },
      { t: t.jess3.s, pos: [-0.2, -0.62, -0.32], rot: [-1.69, -2.82, 0], grip: 'card' }, { t: t.jess3.s + 0.5, pos: [-0.24, -0.66, -0.29], rot: [-1.69, -2.82, 0], grip: 'card' },
    ],
  },
  fear: (x) => clamp(0.25 + ramp(x, t.slam.s, t.slam.s + 0.5) * 0.35 - ramp(x, t.ctx.s + 2, t.jess1.e) * 0.25 + ramp(x, t.milo2.s, t.jess2.e) * 0.35 + ramp(x, t.piano.s, t.piano.s + 0.4) * 0.4),
  bumps: [{ t: t.slam.s + 0.02, amp: 0.7 }, { t: t.piano.s + 0.02, amp: 0.45 }],
});
const photoGrab = t.reach.s + 0.85;

// Jess: filming you, then leading down the hall, then beside you at the locker
const jPos = [-0.85, -0.75], jWalk0 = [0.62, -1.1];
jess.setTracks({
  path: [
    { t: 0, p: jPos, yaw: face(jPos, Y0) }, { t: t.walk.s - 0.3, p: jPos, yaw: face(jPos, Y0) },
    { t: t.walk.s + 0.6, p: [0.75, -3.2], yaw: Math.PI - 0.2, turn: 0.6 }, { t: walkEnd - 0.4, p: [JL[0], JL[1]], yaw: face(JL, YL) },
    { t: t.reach.s - 0.1, p: JL, yaw: face(JL, YL) }, { t: t.jess2.s, p: JL, yaw: face(JL, YL) },
    { t: t.piano.s + 0.2, p: JL, yaw: face(JL, YL) }, { t: t.piano.s + 0.8, p: [-0.5, LKz - 0.45], yaw: 2.9 },
    { t: t.nar2.e, p: [-0.6, LKz - 0.75], yaw: face([-0.6, LKz - 0.75], YE) }, { t: t.choice.e, p: [-0.6, LKz - 0.75], yaw: face([-0.6, LKz - 0.75], YE) },
  ],
  pose: [
    { t: 0, v: 'filming' }, { t: t.slam.s + 0.1, v: 'phoneLow', d: 0.3 }, { t: t.ctx.s + 1.6, v: 'filming', d: 0.5 },
    { t: t.jess1.on('music') - 0.25, v: 'point', d: 0.35 }, { t: t.jess1.e, v: 'filming', d: 0.5 },
    { t: t.walk.s + 0.6, v: 'torch', d: 0.4 },
    { t: t.reach.e - 0.3, v: 'phoneLow', d: 0.4 }, { t: t.jess2.on('someone'), v: 'gasp', d: 0.3 },
    { t: t.milo3.s + 0.6, v: 'phoneLow', d: 0.5 }, { t: t.piano.s + 0.05, v: 'handsUp', d: 0.2 },
    { t: t.nar2.s + 0.8, v: 'nervous', d: 0.5 }, { t: t.jess3.s, v: 'explain', d: 0.4 }, { t: t.jess3.on('exit') - 0.2, v: 'point', d: 0.3 }, { t: t.jess3.on('who') - 0.1, v: 'nervous', d: 0.4 },
  ],
  face: [
    { t: 0, v: 'worried' }, { t: t.ctx.s + 1.6, v: 'sly' }, { t: t.jess1.s, v: 'smirk' }, { t: t.jess1.on('then'), v: 'smile' },
    { t: t.walk.s, v: 'neutral' }, { t: t.milo2.s + 0.4, v: 'worried' }, { t: t.jess2.s, v: 'scared' }, { t: t.jess2.on('someone'), v: 'terrified' },
    { t: t.milo3.s + 0.6, v: 'scared' }, { t: t.piano.s + 0.05, v: 'terrified', d: 0.12 }, { t: t.nar2.s + 1, v: 'scared' }, { t: t.jess3.s, v: 'scared' }, { t: t.jess3.on('who'), v: 'terrified' },
  ],
  look: [
    { t: 0, at: 'cam' }, { t: t.slam.s + 0.15, at: [1.45, 1.25, SLz], d: 0.25 }, { t: t.ctx.s + 1.4, at: 'cam', d: 0.5 },
    { t: t.jess1.on('music') - 0.2, at: [0, 1.4, -20], d: 0.35 }, { t: t.jess1.e - 0.4, at: 'cam' },
    { t: t.walk.s + 0.6, at: [0.5, 1.2, -14], d: 0.5 }, { t: t.milo2.on('locker'), at: [1.45, 1.2, LKz], d: 0.3 },
    { t: t.reach.e - 0.3, at: 'cam', d: 0.4 }, { t: t.piano.s + 0.08, at: doors, d: 0.2 }, { t: t.jess3.s, at: 'cam', d: 0.4 },
    
  ],
  words: tl.said('jess'), fear: x => 0.2 + ramp(x, t.milo2.s, t.jess2.e) * 0.6,
});
// Milo: in your face at the start, then glued to your left side
milo.setTracks({
  path: [
    { t: 0, p: [-0.1, -0.22], yaw: face([-0.1, -0.22], Y0) }, { t: t.slam.s + 0.1, p: [-0.1, -0.22], yaw: face([-0.1, -0.22], Y0) }, { t: t.slam.s + 0.7, p: [-0.6, 0.6], yaw: face([-0.6, 0.6], [0, -0.2]) },
    { t: t.walk.s, p: [-0.6, 0.55], yaw: face([-0.6, 0.55], [0, -0.2]) }, { t: t.walk.s + 0.5, p: [-0.5, -0.4], yaw: Math.PI, turn: 0.4 }, { t: t.milo2.s - 0.2, p: [-0.42, LKz + 2.45], yaw: face([-0.42, LKz + 2.45], [0.35, LKz + 3.2]) },
    { t: t.reach.s + 0.3, p: [-0.15, LKz + 0.4], yaw: face([-0.15, LKz + 0.4], YL) }, { t: t.milo3.s + 0.3, p: [-0.22, LKz + 0.15], yaw: face([-0.22, LKz + 0.15], YL) }, { t: t.milo3.e, p: [-0.45, LKz + 0.3], yaw: face([-0.45, LKz + 0.3], YL) },
    { t: t.piano.s + 0.1, p: [-0.45, LKz + 0.3], yaw: face([-0.45, LKz + 0.3], YL) }, { t: t.nar2.e, p: [-0.3, LKz + 0.6], yaw: face([-0.3, LKz + 0.6], YE) }, { t: t.choice.e, p: [-0.3, LKz + 0.45], yaw: face([-0.3, LKz + 0.45], YE) },
  ],
  pose: [
    { t: 0, v: 'reach' }, { t: t.hook.on('did') - 0.1, v: 'shh', d: 0.3 }, { t: t.slam.s + 0.05, v: 'hug', d: 0.18 }, { t: t.ctx.s + 2, v: 'nervous', d: 0.6 },
    { t: t.milo2.on('locker') - 0.2, v: 'point', d: 0.3 }, { t: t.milo2.on('closed'), v: 'nervous', d: 0.5 },
    { t: t.milo3.s, v: 'handsUp', d: 0.3 }, { t: t.milo3.on('so'), v: 'shrug', d: 0.3 }, { t: t.piano.s + 0.05, v: 'gasp', d: 0.15 }, { t: t.nar2.s + 1.2, v: 'hug', d: 0.5 },
  ],
  face: [
    { t: 0, v: 'scared' }, { t: t.slam.s + 0.05, v: 'terrified', d: 0.1 }, { t: t.ctx.s + 2, v: 'worried' }, { t: t.milo2.s, v: 'scared' },
    { t: t.milo3.s, v: 'terrified' }, { t: t.piano.s + 0.05, v: 'terrified' }, { t: t.nar2.s + 1, v: 'scared' },
  ],
  look: [
    { t: 0, at: 'cam' }, { t: t.slam.s + 0.1, at: [1.45, 1.25, SLz], d: 0.18 }, { t: t.ctx.s + 1.0, at: 'cam', d: 0.5 }, { t: t.walk.s + 0.5, at: [-1, 1.3, -8], d: 0.5 },
    { t: t.milo2.s, at: 'cam', d: 0.3 }, { t: t.milo2.on('locker') - 0.1, at: [1.45, 1.2, LKz], d: 0.3 }, { t: t.milo3.s, at: 'cam', d: 0.3 },
    { t: t.piano.s + 0.06, at: doors, d: 0.18 }, { t: t.choice.s, at: 'cam', d: 0.5 },
  ],
  words: tl.said('milo'), fear: x => 0.6 + ramp(x, t.milo3.s, t.piano.e) * 0.4,
});

// ---------------- story state as functions of time ----------------
const slamOpen = track([{ t: 0, v: 1.25 }, { t: t.slam.s, v: 1.25 }, { t: t.slam.s + 0.08, v: 0.0, linear: true }, { t: t.slam.s + 0.42, v: 0.0 }, { t: t.slam.s + 0.55, v: 1.1 }, { t: t.slam.s + 0.68, v: 0.0, linear: true }, { t: t.slam.s + 0.82, v: 0.6 }, { t: t.slam.s + 0.94, v: 0.0, linear: true }, { t: t.slam.s + 1.05, v: 0.1 }, { t: t.slam.s + 1.15, v: 0.0 }]);   // bangs open, swings, stays ajar
const lockerOpen = track([{ t: 0, v: 0.0 }, { t: t.walk.s, v: 0.0 }, { t: t.walk.s + 0.6, v: 1.95 }]);   // wide open, flat out into the hall   // the photo locker: opened while nobody was looking
const doorCrack = track([{ t: 0, v: 0 }, { t: t.piano.s, v: 0 }, { t: t.piano.s + 0.14, v: 0.85, linear: true }, { t: t.piano.s + 0.45, v: 0.75 }, { t: t.nar2.s + 0.9, v: 0.75 }, { t: t.nar2.s + 3.1, v: 1.15 }, { t: t.choice.e, v: 1.2 }]);   // the chord blows the music-room doors open; then they creak wide: you SEE the piano
const musicGlow = track([{ t: 0, v: 0.5 }, { t: t.piano.s, v: 0.5 }, { t: t.piano.s + 0.15, v: 2.4, linear: true }, { t: t.piano.s + 1.4, v: 1.3 }, { t: t.choice.e, v: 1.6 }]);
const hr = track([{ t: 0, v: 108 }, { t: t.slam.s, v: 110 }, { t: t.slam.s + 0.6, v: 126 }, { t: t.jess1.e, v: 128 }, { t: t.milo2.s, v: 131 }, { t: t.jess2.e, v: 138 }, { t: t.piano.s, v: 140 }, { t: t.piano.s + 2.0, v: 162 }, { t: t.choice.e, v: 171 }]);
const battery = track([{ t: 0, v: 31 }, { t: t.nar2.on('flashlight') - 0.2, v: 23 }, { t: t.nar2.e + 0.3, v: 4 }, { t: t.choice.e, v: 2 }]);
const flick = (x) => {      // flashlight intensity 0..1: steady, then dying flickers after "flashlight"
  const f0 = t.nar2.on('flashlight');
  if (x < f0) return 1;
  const k = ramp(x, f0, f0 + 2.5), base = lerp(1, 0.22, k);
  const cut = (a, d) => (x >= a && x < a + d) ? 0 : 1;
  return base * cut(f0 + 0.15, 0.12) * cut(f0 + 0.42, 0.07) * cut(f0 + 0.9, 0.3) * cut(f0 + 1.35, 0.1) * cut(f0 + 1.9, 0.22) * cut(t.jess3.e - 0.2, 0.07) * (0.92 + 0.08 * n1(x * 9, 3));
};

window.SOUND = {
  steps: you.steps(tl.dur),
  cues: [
    { t: t.slam.s, k: 'slam', pan: 0.5, dist: 0.8 }, { t: t.slam.s + 0.68, k: 'slam', pan: 0.5, dist: 0.8, db: -14 }, { t: t.slam.s + 0.94, k: 'slam', pan: 0.5, dist: 0.9, db: -19 },
    { t: t.milo2.on('locker') + 0.3, k: 'creak', pan: 0.4, dist: 0.3, len: 1.0 },
    { t: photoGrab, k: 'paper', pan: 0 },
    { t: t.piano.s + 0.02, k: 'piano', pan: 0, dist: 0.9 }, { t: t.nar2.s + 0.9, k: 'creak', pan: 0, dist: 0.9, len: 2.2 },
    { t: t.nar2.on('flashlight') + 0.15, k: 'flicker' }, { t: t.nar2.on('flashlight') + 0.9, k: 'flicker' }, { t: t.jess3.e - 0.2, k: 'flicker' },
  ],
  hr: Array.from({ length: Math.ceil(tl.dur * 10) }, (_, i) => Math.round(hr(i / 10))),
  bed: [{ t: 0, v: 0.55 }, { t: t.piano.s, v: 0.5 }, { t: t.piano.s + 0.1, v: 0.0 }, { t: t.nar2.s + 0.6, v: 0.85 }, { t: t.choice.s, v: 1 }, { t: t.choice.e, v: 0.2 }],
  // when the heartbeat is audible
  heart: [{ t: 0, v: 0.25 }, { t: t.slam.s, v: 0.6 }, { t: t.jess1.e, v: 0.2 }, { t: t.jess2.s, v: 0.5 }, { t: t.piano.s + 0.4, v: 0.9 }, { t: t.choice.s, v: 1 }],
};

// the lamp over the slammed locker buzzes on for a moment, so you SEE the door swing
const slamLamp = new THREE.PointLight('#d8e6ff', 0, 3.2, 1.2); slamLamp.position.set(0.75, 1.9, SLz + 0.2); scene.add(slamLamp);
const slamOn = (x) => { const u = ramp(x, t.slam.s, t.slam.s + 0.05) * (1 - ramp(x, t.slam.s + 1.3, t.slam.s + 1.7)); const d = x - t.slam.s; return u * ((d > 0.1 && d < 0.18) || (d > 0.32 && d < 0.38) ? 0.25 : 1); };   // two quick blinks, no strobe

if (S.q.get('bright')) scene.add(new THREE.AmbientLight('#ffffff', 2.5));
S.run((x) => {
  slamLamp.intensity = Math.max(1.6 * slamOn(x), 0.55 * (1 - ramp(x, t.ctx.s + 2.0, t.ctx.s + 3.0)) * ramp(x, t.slam.s, t.slam.s + 0.3));   // the hall stays readable on "Midnight" (no dip to black)
  inLamp.intensity = 0.45 * ramp(x, t.walk.e - 0.5, t.milo2.on('locker')) * (1 - ramp(x, t.jess2.s, t.jess2.s + 0.5));   // the open locker glows a little: the one thing lit in the dark hall
  // slow zoom onto the figure in the doorway (a lens push, the head stays still)
  const zf = 66 - 38 * smooth(ramp(x, t.piano.s + 0.9, t.nar2.e - 0.3)) * (1 - smooth(ramp(x, t.jess3.s - 0.1, t.jess3.s + 0.4)));
  if (Math.abs(cam.fov - zf) > 0.01) { cam.fov = zf; cam.updateProjectionMatrix(); }
  you.update(x);
  if (S.q.get('cam')) { const c = S.q.get('cam').split(',').map(Number); cam.position.set(c[0], c[1], c[2] + LKz); cam.lookAt(c[3], c[4], c[5] + LKz); cam.updateMatrixWorld(true); }   // debug view (z relative to the photo locker)
  { const tr = 0.004 * ramp(x, t.piano.s + 0.6, t.nar2.s + 0.5) * (1 - ramp(x, t.nar2.e - 0.3, t.jess3.s));   // your hands shake once the piano starts
    you.H.R.g.position.x += tr * n1(x * 11, 5); you.H.R.g.position.y += tr * n1(x * 13, 6); you.H.L.g.position.x += tr * n1(x * 12, 7); you.H.L.g.position.y += tr * n1(x * 10, 8); }
  // the flashlight: flicker + the beam
  const fi = flick(x); fl.spot.intensity = 1.7 * fi * lerp(0.35, 1, ramp(x, t.slam.s, t.slam.s + 0.3)) * (1 - 0.7 * ramp(x, t.reach.s - 0.6, t.reach.s) * (1 - ramp(x, t.jess2.on('someone'), t.jess2.on('someone') + 0.6)));   // up close in the locker the beam would blow it out fl.lensM.color.setScalar(0.25 + fi * 0.75); if (fl.cone) fl.cone.material.uniforms.k.value = 0.06 * fi;
  jess.update(x, { cam }); milo.update(x, { cam });
  ph.light.intensity = 0.25 + (x > t.piano.s ? 0.2 : 0);
  LK.pivot.rotation.y = -lockerOpen(x); SL.pivot.rotation.y = -slamOpen(x);
  photoIn.g.visible = x < photoGrab; photoHand.g.visible = x >= photoGrab;
  const dc = doorCrack(x); W.music.doors[0].rotation.y = dc; W.music.doors[1].rotation.y = -dc * 0.85; W.music.room.intensity = 8 * musicGlow(x) * (x > t.nar2.on('flashlight') ? lerp(0.6, 1, flick(x)) : 1);
  figure.visible = x > t.piano.s + 0.9 && x < t.jess3.s + 0.2;
  { const st = smooth(ramp(x, t.nar2.on('flashlight') + 0.9, t.nar2.on('flashlight') + 1.4)); figure.position.z = -23.35 + 1.3 * st; figure.children[1].rotation.z = 0.25 * st; figure.children[1].position.x = 0.04 * st; }   // it takes one step toward you while the light is out
  const mg = musicGlow(x); W.music.glow.intensity = 6 * mg * (x > t.nar2.on('flashlight') ? lerp(0.55, 1, fi) : 1); W.music.warm.emissiveIntensity = 1.4 * mg;
  // the hallway lamp nearest the music room flickers faintly after the piano note
  for (const L of W.lamps) L.mat.emissiveIntensity = 0;
  const far = W.lamps[W.lamps.length - 1]; if (x > t.piano.s + 0.3) far.mat.emissiveIntensity = 0.5 * Math.max(0, n1(x * 6, 2)) ;
  motes.update(x);
  // ---------------- HUD ----------------
  const hudItems = [
    { type: 'title', text: S.T('title'), t0: -0.6, t1: Math.min(t.slam.s + 1.2, t.ctx.s + 0.6), y: 0.09, size: 92 },
    { type: 'part', n: 1, name: S.T('part'), t0: t.ctx.s + 0.4, t1: t.choice.s - 0.2 },
    { type: 'meter', id: 'hr', label: S.T('meterHR'), value: hr(x), max: 180, unit: 'bpm', warn: 130, t0: t.ctx.s + 0.7, t1: t.choice.s - 0.2, y: 0.055, blink: hr(x) / 60 },
    { type: 'meter', id: 'bat', label: S.T('meterBat'), value: battery(x), max: 100, unit: '%', warn: 10, invert: true, t0: t.ctx.s + 1.0, t1: t.choice.s - 0.2, y: 0.135, color: '#9df0a8' },
    { type: 'choice', q: S.T('q'), a: S.T('a'), b: S.T('b'), foot: S.T('foot'), t0: t.choice.s + 0.05 },
  ];
  const choiceK = smooth(ramp(x, t.choice.s, t.choice.s + 0.6));
  return {
    post: { vig: 0.55 + choiceK * 0.2, grain: 0.04, sat: 0.95 - choiceK * 0.4, black: Math.max(choiceK * 0.5, ramp(x, t.nar2.on('flashlight'), t.nar2.e + 0.5) * 0.3 + (x > t.nar2.on('flashlight') && x < t.jess3.s ? (1 - fi) * 0.35 : 0)), bloom: 0.45, bloomT: 0.9, lift: '#07080f' },
    hud: hudItems, caption: x > t.choice.s ? false : { y: (x > t.reach.e - 0.4 && x < t.jess2.on('someone') + 0.7) ? 0.34 : 0.7 },
  };
});
