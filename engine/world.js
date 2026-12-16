// world.js — set kits built from code. Every kit returns handles the story animates (doors, lights, props).
// Kits: school() — an abandoned school hallway at night (lockers, classroom doors, posters, an EXIT corridor,
// the music room double doors). Plus props: phone(), polaroid(), and canvas text textures.
// Forward = -z. Floor at y = 0. Units = metres.
import * as THREE from 'three';
import { toon, ink, flat } from './toon.js';
import { rng, clamp, n1 } from './kit.js';

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const box = (w, h, d, mat, x = 0, y = 0, z = 0, o = {}) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = o.cast ?? true; m.receiveShadow = true; if (o.ry) m.rotation.y = o.ry; return m; };
const texMat = (tex, color = '#ffffff', o = {}) => { const m = new THREE.MeshToonMaterial({ color, map: tex, gradientMap: toon('#fff', { world: true }).gradientMap, ...o }); return m; };

// ---------------- props ----------------
export function phone({ case: caseCol = '#e8506e', screen = null } = {}) {
  const g = new THREE.Group();
  const body = box(0.072, 0.15, 0.01, toon(caseCol), 0, 0, 0); g.add(body);
  const scrTex = screen || canvasTex(256, 512, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1b2233'); gr.addColorStop(1, '#0b0e16'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ff3b4e'; c.beginPath(); c.roundRect(14, 16, 92, 34, 8); c.fill(); c.fillStyle = '#fff'; c.font = '900 22px Inter'; c.fillText('● LIVE', 22, 41);
    c.fillStyle = 'rgba(255,255,255,.85)'; c.font = '900 20px Inter'; c.fillText('👁 1.2K', 120, 41);
    c.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.roundRect(14, 330 + i * 40, 170 - i * 20, 30, 10); c.fill(); }
  });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.138), new THREE.MeshBasicMaterial({ map: scrTex })); scr.position.z = 0.0052; scr.userData.noInk = true; g.add(scr);
  const camDot = new THREE.Mesh(new THREE.CircleGeometry(0.008, 16), flat('#111')); camDot.position.set(-0.018, 0.055, -0.0052); camDot.rotation.y = Math.PI; camDot.userData.noInk = true; g.add(camDot);
  const led = new THREE.Mesh(new THREE.CircleGeometry(0.005, 12), new THREE.MeshBasicMaterial({ color: '#fffbe8' })); led.position.set(-0.005, 0.055, -0.0053); led.rotation.y = Math.PI; led.userData.noInk = true; g.add(led);
  const light = new THREE.SpotLight('#dfe9ff', 1.2, 5, THREE.MathUtils.degToRad(38), 0.7, 1.8); light.position.set(-0.005, 0.055, -0.01);
  const tgt = new THREE.Object3D(); tgt.position.set(0, 0, -3); g.add(tgt); light.target = tgt; g.add(light);
  ink(body, 0.0025);
  return { g, light, led, screen: scr };
}

// polaroid({ people, stamp }) — a camera-flash photo. people: front-facing toon portraits drawn from the cast colours,
// left to right: [{ skin, hair, style: 'short'|'ponytail'|'beanie', hat, pom, tie, top, inner, phone }]. With no people: an empty hallway.
export function polaroid({ people = [], stamp = '12:07 AM', seed = 5 } = {}) {
  const Rr = rng(seed);
  const tex = canvasTex(512, 600, (c, w, h) => {
    c.fillStyle = '#f2eee4'; c.fillRect(0, 0, w, h);
    const x0 = 34, y0 = 34, pw = w - 68, ph = 440;
    c.save(); c.beginPath(); c.rect(x0, y0, pw, ph); c.clip();
    // the hallway behind them, lit by the flash: dark at the edges, lockers on both sides
    const gr = c.createRadialGradient(x0 + pw * 0.5, y0 + ph * 0.45, 30, x0 + pw * 0.5, y0 + ph * 0.5, 340); gr.addColorStop(0, '#8d8a7c'); gr.addColorStop(0.55, '#3c4148'); gr.addColorStop(1, '#0e1014');
    c.fillStyle = gr; c.fillRect(x0, y0, pw, ph);
    c.fillStyle = '#5c625e'; c.beginPath(); c.moveTo(x0, y0 + ph); c.lineTo(x0 + pw * 0.4, y0 + ph * 0.5); c.lineTo(x0 + pw * 0.6, y0 + ph * 0.5); c.lineTo(x0 + pw, y0 + ph); c.fill();
    const lk = ['#a7423c', '#3d5f7c', '#c9a23f'];
    for (let i = 0; i < 5; i++) { const k = 1 - i * 0.17; c.fillStyle = lk[i % 3]; c.globalAlpha = 0.55 + 0.45 * k; c.fillRect(x0 + i * 26, y0 + 60 + i * 26, 24, 330 * k); c.fillStyle = lk[(i + 1) % 3]; c.fillRect(x0 + pw - 24 - i * 26, y0 + 60 + i * 26, 24, 330 * k); } c.globalAlpha = 1;
    const n = people.length;
    people.forEach((P, i) => {
      const cx = x0 + pw * (n === 1 ? 0.5 : 0.2 + 0.6 * i / (n - 1)), s = 1.0, hy = y0 + 205, r = 50 * s;
      // body: shoulders + top
      c.fillStyle = P.top; c.beginPath(); c.roundRect(cx - 72 * s, hy + 52 * s, 144 * s, 220 * s, 44 * s); c.fill();
      if (P.inner) { c.fillStyle = P.inner; c.beginPath(); c.moveTo(cx - 16, hy + 56); c.lineTo(cx + 16, hy + 56); c.lineTo(cx, hy + 120); c.fill(); }
      c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(cx - 4, hy + 60, 8, 200);
      // neck + head
      c.fillStyle = P.skin; c.fillRect(cx - 14, hy + 30, 28, 32);
      if (P.style === 'ponytail') { c.fillStyle = P.hair; c.beginPath(); c.ellipse(cx + 44, hy + 30, 16, 44, -0.25, 0, 7); c.fill(); }
      c.fillStyle = P.skin; c.beginPath(); c.arc(cx, hy, r, 0, 7); c.fill();
      // hair / hat
      if (P.style === 'beanie') {
        c.fillStyle = P.hat; c.beginPath(); c.arc(cx, hy - 6, r + 4, Math.PI * 1.02, Math.PI * 1.98); c.lineTo(cx + r + 4, hy - 10); c.lineTo(cx - r - 4, hy - 10); c.fill();
        c.fillStyle = P.hat2 || P.hat; c.fillRect(cx - r - 6, hy - 22, 2 * r + 12, 16);
        c.fillStyle = P.pom || '#f4ead8'; c.beginPath(); c.arc(cx, hy - r - 12, 11, 0, 7); c.fill();
      } else {
        c.fillStyle = P.hair; c.beginPath(); c.arc(cx, hy - 4, r + 3, Math.PI * 1.0, Math.PI * 2.0); c.quadraticCurveTo(cx + r * 0.4, hy - r * 0.55, cx - r * 0.1, hy - r * 0.35); c.quadraticCurveTo(cx - r * 0.6, hy - r * 0.2, cx - r - 3, hy - 4); c.fill();
        if (P.tie) { c.fillStyle = P.tie; c.beginPath(); c.arc(cx + 40, hy - 26, 7, 0, 7); c.fill(); }
      }
      // face: big eyes looking a little off to the side (they did not know the camera was there), small worried mouth
      const look = P.look ?? 0.35;
      for (const ex of [-1, 1]) { const x = cx + ex * 19, y = hy + 6; c.fillStyle = '#fbf7ef'; c.beginPath(); c.ellipse(x, y, 13, 15, 0, 0, 7); c.fill();
        c.fillStyle = P.eye || '#2a1d14'; c.beginPath(); c.arc(x + look * 6, y + 2, 8, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x + look * 6 + 3, y - 2, 2.6, 0, 7); c.fill(); }
      c.fillStyle = 'rgba(232,110,110,.35)'; c.beginPath(); c.arc(cx - 32, hy + 24, 8, 0, 7); c.arc(cx + 32, hy + 24, 8, 0, 7); c.fill();
      c.strokeStyle = '#3a1f1a'; c.lineWidth = 3.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx - 9, hy + 32); c.quadraticCurveTo(cx, hy + 28, cx + 9, hy + 32); c.stroke();
      if (P.phone) { c.fillStyle = P.phone; c.save(); c.translate(cx - 58, hy + 88); c.rotate(-0.3); c.beginPath(); c.roundRect(-13, -24, 26, 48, 5); c.fill(); c.restore(); c.fillStyle = P.skin; c.beginPath(); c.arc(cx - 52, hy + 108, 13, 0, 7); c.fill(); }
    });
    // flash: a hot spot + hard falloff, film grain
    const fl = c.createRadialGradient(x0 + pw * 0.5, y0 + ph * 0.42, 10, x0 + pw * 0.5, y0 + ph * 0.42, 260); fl.addColorStop(0, 'rgba(255,255,240,.22)'); fl.addColorStop(1, 'rgba(255,255,240,0)'); c.fillStyle = fl; c.fillRect(x0, y0, pw, ph);
    c.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 900; i++) c.fillRect(x0 + Rr() * pw, y0 + Rr() * ph, 1.5, 1.5);
    c.restore();
    c.fillStyle = '#3a3330'; c.font = '700 34px Baloo'; c.fillText(stamp, x0 + 6, y0 + ph + 70);
  });
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.103, 0.0015), [toon('#efebe2'), toon('#efebe2'), toon('#efebe2'), toon('#efebe2'), new THREE.MeshToonMaterial({ map: tex, gradientMap: toon('#fff').gradientMap, emissive: new THREE.Color('#ffffff'), emissiveMap: tex, emissiveIntensity: 0.45 }), toon('#e7e2d8')]);
  m.castShadow = true; g.add(m); return { g, tex };
}

// ---------------- school ----------------
export function school({ seed = 7 } = {}) {
  const R = rng(seed); const g = new THREE.Group(); const H = 3.0, W = 3.4, Z0 = 3, Z1 = -24;
  const handles = { lockers: {}, lamps: [], g };
  // floor: worn checker tiles
  const Rt = rng(3);
  const tiles = canvasTex(1024, 1024, (c, w, h) => {
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? '#bdb8a6' : '#6f7a72'; c.fillRect(i * s, j * s, s, s); }
    c.strokeStyle = 'rgba(30,30,30,.35)'; c.lineWidth = 3; for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * s, 0); c.lineTo(i * s, h); c.moveTo(0, i * s); c.lineTo(w, i * s); c.stroke(); }
    for (let k = 0; k < 40; k++) { const x = Rt() * w, y = Rt() * h, r = 30 + Rt() * 120; const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(40,35,25,.22)'); gr.addColorStop(1, 'rgba(40,35,25,0)'); c.fillStyle = gr; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
  });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(W / 2.4, (Z0 - Z1) / 2.4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, Z0 - Z1), texMat(tiles, '#ffffff', {})); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (Z0 + Z1) / 2); floor.receiveShadow = true; g.add(floor);
  // walls: painted lower half + cream upper + chair rail
  const wallLow = toon('#3e6b66', { world: true }), wallUp = toon('#cfc6ad', { world: true }), rail = toon('#2c3f3c', { world: true }), ceilM = toon('#8d8a7c', { world: true });
  for (const sx of [-1, 1]) {
    // gap in the left wall for the EXIT corridor (z -13.2 .. -15.6)
    const segs = sx < 0 ? [[Z0, -13.2], [-15.6, Z1]] : [[Z0, Z1]];
    for (const [a, b] of segs) {
      const L = a - b, zc = (a + b) / 2;
      g.add(box(0.1, 1.2, L, wallLow, sx * W / 2, 0.6, zc, { cast: false }));
      g.add(box(0.1, H - 1.2, L, wallUp, sx * W / 2, 1.2 + (H - 1.2) / 2, zc, { cast: false }));
      g.add(box(0.06, 0.06, L, rail, sx * (W / 2 - 0.05), 1.2, zc, { cast: false }));
      g.add(box(0.05, 0.14, L, rail, sx * (W / 2 - 0.04), 0.07, zc, { cast: false }));
    }
  }
  g.add(box(W, 0.1, Z0 - Z1, ceilM, 0, H + 0.05, (Z0 + Z1) / 2, { cast: false }));
  g.add(box(W, H, 0.1, wallUp, 0, H / 2, Z0, { cast: false }));
  // ceiling light panels (dead), one flickers
  for (let z = 1; z > Z1 + 1; z -= 3.2) {
    const pm = new THREE.MeshToonMaterial({ color: '#d9dccf', emissive: new THREE.Color('#cfe3ff'), emissiveIntensity: 0, gradientMap: toon('#fff').gradientMap });
    const p = box(0.6, 0.05, 1.2, pm, 0, H - 0.02, z, { cast: false }); g.add(p); g.add(box(0.7, 0.03, 1.3, rail, 0, H - 0.005, z, { cast: false }));
    handles.lamps.push({ mesh: p, mat: pm, z });
  }
  // lockers
  const lockerCol = ['#b8433a', '#3f6f98', '#c9a23f'];
  const vent = flat('#20242a');
  function locker(x, z, side, col, id) {
    const L = new THREE.Group(); L.position.set(x, 0, z); L.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(L);
    const m = toon(col, { world: true }), dark = toon('#1a1c20', { world: true });
    // a HOLLOW shell (sides, top, floor, back), so an open locker shows a real inside, not a painted face
    const inner = toon(new THREE.Color(col).multiplyScalar(0.42).getStyle(), { world: true });
    L.add(box(0.44, 0.12, 0.48, dark, 0, 0.06, -0.24));                                   // plinth
    for (const sx of [-1, 1]) L.add(box(0.025, 1.9, 0.47, m, sx * 0.2075, 1.07, -0.245)); // sides
    L.add(box(0.44, 0.05, 0.47, m, 0, 1.995, -0.245)); L.add(box(0.39, 0.03, 0.46, inner, 0, 0.135, -0.24, { cast: false }));   // top, floor
    L.add(box(0.44, 1.9, 0.02, dark, 0, 1.07, -0.47, { cast: false }));                   // back
    for (const sx of [-1, 1]) L.add(box(0.004, 1.84, 0.44, inner, sx * 0.193, 1.07, -0.245, { cast: false }));   // inner side walls (dark paint)
    L.add(box(0.39, 0.02, 0.44, inner, 0, 1.62, -0.25, { cast: false }));                // the top shelf
    const pivot = new THREE.Group(); pivot.position.set(-0.2, 0, 0.005); L.add(pivot);
    const door = box(0.4, 1.8, 0.025, m, 0.2, 1.07, 0); pivot.add(door);
    for (let i = 0; i < 5; i++) { const v = box(0.22, 0.012, 0.004, vent, 0.2, 1.75 + i * 0.035, 0.014, { cast: false }); pivot.add(v); }
    for (let i = 0; i < 3; i++) { const v = box(0.22, 0.012, 0.004, vent, 0.2, 0.35 + i * 0.035, 0.014, { cast: false }); pivot.add(v); }
    pivot.add(box(0.03, 0.14, 0.03, toon('#c7ccd3', { world: true }), 0.34, 1.12, 0.025));
    pivot.add(box(0.06, 0.04, 0.01, toon('#e8e2cf', { world: true }), 0.2, 1.55, 0.015));   // number plate
    handles.lockers[id] = { L, pivot, door, inside: new THREE.Vector3() };
    L.updateMatrixWorld(true); handles.lockers[id].inside.set(0, 1.25, -0.2).applyMatrix4(L.matrixWorld);
    return L;
  }
  let id = 0;
  for (const side of [-1, 1]) {
    for (let z = 1.6; z > -12.6; z -= 0.45) {
      const zz = +z.toFixed(2);
      if ((side < 0 && zz < -3.8 && zz > -6.4) || (side > 0 && zz < -1.8 && zz > -4.4) || (side > 0 && zz < -10.4 && zz > -12.0) || (side > 0 && zz < -6.35 && zz > -8.45)) continue;   // gaps for doors / board / trophy case
      locker(side * (W / 2 - 0.24 - 0.0), zz, side, lockerCol[Math.floor(R() * 2.2)], `${side > 0 ? 'R' : 'L'}${id++}`);
    }
  }
  // classroom doors with dark windows
  function classDoor(side, z, num) {
    const D = new THREE.Group(); D.position.set(side * (W / 2 - 0.02), 0, z); D.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(D);
    const fr = toon('#4b3a2e', { world: true }), dm = toon('#8a6a4a', { world: true });
    D.add(box(1.2, 2.3, 0.08, fr, 0, 1.15, 0.0)); D.add(box(1.0, 2.15, 0.07, dm, 0, 1.08, 0.03));
    D.add(box(0.36, 0.6, 0.02, new THREE.MeshToonMaterial({ color: '#0f1726', emissive: new THREE.Color('#0a1222'), emissiveIntensity: 1, gradientMap: toon('#fff').gradientMap }), 0.15, 1.55, 0.07, { cast: false }));
    D.add(box(0.06, 0.06, 0.08, toon('#c7ccd3', { world: true }), -0.38, 1.05, 0.08));
    const plate = canvasTex(256, 128, (c, w, h) => { c.fillStyle = '#e9e2cc'; c.fillRect(0, 0, w, h); c.fillStyle = '#2c3f3c'; c.font = '700 84px Lilita'; c.textAlign = 'center'; c.fillText(num, w / 2, 98); });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), texMat(plate)); pl.position.set(0, 2.45, 0.05); D.add(pl);
  }
  classDoor(-1, -5.1, '104'); classDoor(1, -3.1, '105'); classDoor(1, -11.2, '107');
  // bulletin board with posters
  {
    const B = new THREE.Group(); B.position.set(1.66, 0, -16.5); B.rotation.y = -Math.PI / 2; g.add(B);
    B.add(box(2.4, 1.3, 0.04, toon('#a8784a', { world: true }), 0, 1.75, 0));
    const posters = [
      ['SPRING DANCE', "MAY 22 · 1998", '#e8506e', '#fff3d6'], ['LOST CAT', 'ANSWERS TO "BISCUIT"', '#f2e9d0', '#2a2a2a'], ['BAND TRYOUTS', 'MUSIC ROOM · 3PM', '#3f6f98', '#ffe9a8'], ['NO RUNNING', 'IN THE HALLS', '#ffcf3f', '#1e1a14'],
    ];
    posters.forEach(([a, b, bg, fg], i) => {
      const t = canvasTex(300, 400, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.textAlign = 'center'; c.font = '400 52px Lilita'; a.split(' ').forEach((s, k) => c.fillText(s, w / 2, 110 + k * 58)); c.font = '800 26px Baloo'; c.fillText(b, w / 2, 330);
        c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, h - 30, w, 30); });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), texMat(t)); p.position.set(-0.8 + i * 0.53, 1.75 + (i % 2 ? 0.08 : -0.06), 0.03); p.rotation.z = (R() - 0.5) * 0.12; B.add(p);
    });
  }
  // the EXIT corridor on the left (z -13.2 .. -15.6): a short dark corridor, red sign glowing at its end
  {
    const zc = -14.4, cw = 2.4, cl = 6;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(cl, cw), texMat(tiles)); fl.rotation.x = -Math.PI / 2; fl.position.set(-W / 2 - cl / 2, 0, zc); fl.receiveShadow = true; g.add(fl);
    g.add(box(cl, H, 0.1, wallUp, -W / 2 - cl / 2, H / 2, zc - cw / 2, { cast: false })); g.add(box(cl, H, 0.1, wallUp, -W / 2 - cl / 2, H / 2, zc + cw / 2, { cast: false }));
    g.add(box(cl, 0.1, cw, ceilM, -W / 2 - cl / 2, H + 0.05, zc, { cast: false }));
    // glass exit doors with moonlight
    const glass = new THREE.MeshToonMaterial({ color: '#7aa0d8', emissive: new THREE.Color('#5b82c4'), emissiveIntensity: 0.6, gradientMap: toon('#fff').gradientMap });
    g.add(box(0.1, H, cw, wallUp, -W / 2 - cl, H / 2, zc, { cast: false }));
    g.add(box(0.06, 2.2, 0.9, glass, -W / 2 - cl + 0.06, 1.1, zc - 0.48, { cast: false })); g.add(box(0.06, 2.2, 0.9, glass, -W / 2 - cl + 0.06, 1.1, zc + 0.48, { cast: false }));
    g.add(box(0.08, 0.06, 0.7, toon('#c7ccd3', { world: true }), -W / 2 - cl + 0.12, 1.05, zc));
    const exitTex = canvasTex(256, 110, (c, w, h) => { c.fillStyle = '#1a0606'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff3a3a'; c.font = '400 86px Lilita'; c.textAlign = 'center'; c.fillText('EXIT', w / 2, 88); });
    const ex = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.46), [flat('#2a0b0b'), new THREE.MeshBasicMaterial({ map: exitTex, color: '#ffffff' }), flat('#2a0b0b'), flat('#2a0b0b'), flat('#2a0b0b'), flat('#2a0b0b')]);
    ex.position.set(-W / 2 - cl + 0.1, 2.55, zc); ex.userData.noInk = true; g.add(ex);
    const red = new THREE.PointLight('#ff2a2a', 4, 7, 1.6); red.position.set(-W / 2 - cl + 0.5, 2.4, zc); g.add(red);
    const moon = new THREE.PointLight('#6f93d6', 3, 6, 1.6); moon.position.set(-W / 2 - cl + 0.6, 1.4, zc); g.add(moon);
    // a hanging sign over the hallway entrance to the corridor, so the choice is visible from far away
    const hs = canvasTex(512, 110, (c, w, h) => { c.fillStyle = '#1a0606'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff3a3a'; c.font = '400 80px Lilita'; c.textAlign = 'center'; c.fillText('◀ EXIT', w / 2, 84); });
    const hang = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.05), [flat('#2a0b0b'), flat('#2a0b0b'), flat('#2a0b0b'), flat('#2a0b0b'), new THREE.MeshBasicMaterial({ map: hs }), new THREE.MeshBasicMaterial({ map: hs })]);
    hang.position.set(-W / 2 + 0.55, 2.62, -12.95); hang.userData.noInk = true; g.add(hang);
    const red2 = new THREE.PointLight('#ff2a2a', 0.5, 2.5, 2); red2.position.set(-W / 2 + 0.55, 2.45, -12.7); g.add(red2);
    handles.exit = new THREE.Vector3(-W / 2 - cl + 0.5, 1.4, zc); handles.exitTurn = new THREE.Vector3(-W / 2, 1.4, zc);
  }
  // the music room double doors at the end, warm light leaking through the round windows and under the door
  {
    const zD = Z1 + 0.06, M = new THREE.Group(); M.position.set(0, 0, zD); g.add(M);
    // the end wall, with the doorway cut out (x -1.05..1.05, y 0..2.5), and the door frame around it
    const dw = 1.05, dh = 2.5, fr = toon('#4b3a2e', { world: true });
    for (const sx of [-1, 1]) g.add(box(W / 2 - dw, H, 0.1, wallUp, sx * (dw + (W / 2 - dw) / 2), H / 2, Z1, { cast: false }));
    g.add(box(2 * dw, H - dh, 0.1, wallUp, 0, dh + (H - dh) / 2, Z1, { cast: false }));
    for (const sx of [-1, 1]) M.add(box(0.08, dh, 0.14, fr, sx * (dw + 0.04), dh / 2, 0.02)); M.add(box(2 * dw + 0.16, 0.08, 0.14, fr, 0, dh + 0.04, 0.02));
    // the music room behind the doors: warm and lit, an upright piano against the far wall facing you, a lamp on it, chairs and stands
    const RZ = Z1 - 0.05, RD = 5.2, RW = 5.4, wood = toon('#6e4a30', { world: true }), roomWall = toon('#b07a4c', { world: true });
    const rf = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), toon('#5a3b26', { world: true })); rf.rotation.x = -Math.PI / 2; rf.position.set(0, 0.001, RZ - RD / 2); rf.receiveShadow = true; g.add(rf);
    g.add(box(RW, H, 0.1, roomWall, 0, H / 2, RZ - RD, { cast: false }));
    for (const sx of [-1, 1]) g.add(box(0.1, H, RD, roomWall, sx * RW / 2, H / 2, RZ - RD / 2, { cast: false }));
    g.add(box(RW, 0.1, RD, toon('#4a3020', { world: true }), 0, H + 0.05, RZ - RD / 2, { cast: false }));
    const piano = new THREE.Group(); piano.position.set(-0.3, 0, RZ - RD + 0.42); g.add(piano);
    { const pb = toon('#5a3020', { world: true }), keysT = canvasTex(512, 64, (c, w, h) => { c.fillStyle = '#f4efe2'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a2420';
        for (let i = 0; i <= 36; i++) c.fillRect(i * w / 36, 0, 2, h); for (let i = 0; i < 36; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) c.fillRect(i * w / 36 + w / 36 * 0.62, 0, w / 36 * 0.62, h * 0.6); });
      piano.add(box(1.5, 1.25, 0.32, pb, 0, 0.625 + 0.05, -0.12));                     // case
      piano.add(box(1.56, 0.06, 0.4, pb, 0, 1.33, -0.1));                                // lid
      piano.add(box(1.5, 0.1, 0.3, pb, 0, 0.68, 0.17));                                  // key bed
      const k = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.2), texMat(keysT)); k.rotation.x = -Math.PI / 2; k.position.set(0, 0.735, 0.2); k.userData.noInk = true; piano.add(k);
      piano.add(box(0.08, 0.68, 0.36, pb, -0.73, 0.34, 0.12)); piano.add(box(0.08, 0.68, 0.36, pb, 0.73, 0.34, 0.12));   // cheeks
      const sheet = canvasTex(128, 96, (c, w, h) => { c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a3330'; c.lineWidth = 1; for (let r = 0; r < 4; r++) for (let l = 0; l < 5; l++) { c.beginPath(); c.moveTo(6, 12 + r * 21 + l * 3); c.lineTo(w - 6, 12 + r * 21 + l * 3); c.stroke(); } });
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), texMat(sheet)); sh.position.set(-0.05, 1.0, 0.045); sh.rotation.x = -0.15; piano.add(sh);
      piano.add(box(0.7, 0.06, 0.34, wood, 0, 0.48, 0.75)); for (const [x, z] of [[-0.3, 0.62], [0.3, 0.62], [-0.3, 0.88], [0.3, 0.88]]) piano.add(box(0.04, 0.46, 0.04, wood, x, 0.23, z));   // bench
      const lampM = new THREE.MeshToonMaterial({ color: '#ffe0a0', emissive: new THREE.Color('#ffb54a'), emissiveIntensity: 1.6, gradientMap: toon('#fff').gradientMap });
      piano.add(box(0.04, 0.3, 0.04, toon('#b08a4a', { world: true }), 0.55, 1.5, -0.1)); const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.16, 18), lampM); shade.position.set(0.55, 1.68, -0.1); shade.userData.noInk = true; piano.add(shade);
      const pl = new THREE.PointLight('#ffc070', 2.2, 2.6, 1.6); pl.position.set(0.3, 1.5, 0.45); piano.add(pl); }
    const room = new THREE.PointLight('#ffb35a', 6, 7, 1.5); room.position.set(0.6, 1.9, RZ - RD + 1.0); g.add(room);
    for (const [x, z, r] of [[-1.7, RZ - 2.2, 0.4], [-1.2, RZ - 3.4, -0.2], [1.8, RZ - 2.6, -0.5]]) { const ch = new THREE.Group(); ch.position.set(x, 0, z); ch.rotation.y = r; g.add(ch);
      ch.add(box(0.42, 0.04, 0.4, wood, 0, 0.45, 0)); ch.add(box(0.42, 0.4, 0.04, wood, 0, 0.67, -0.19)); for (const [a, b] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) ch.add(box(0.03, 0.45, 0.03, toon('#3a2a20', { world: true }), a, 0.225, b)); }
    for (const [x, z] of [[-0.9, RZ - 2.0], [1.3, RZ - 1.8]]) { g.add(box(0.03, 1.1, 0.03, toon('#2b2b30', { world: true }), x, 0.55, z)); g.add(box(0.4, 0.28, 0.02, toon('#2b2b30', { world: true }), x, 1.15, z, { ry: 0.1 })); }
    const warm = new THREE.MeshToonMaterial({ color: '#ffcf7a', emissive: new THREE.Color('#ffb54a'), emissiveIntensity: 1.4, gradientMap: toon('#fff').gradientMap });
    const doors = [];
    for (const sx of [-1, 1]) {
      const pv = new THREE.Group(); pv.position.set(sx * 0.95, 0, 0.07); M.add(pv);
      const d = box(0.92, 2.35, 0.06, toon('#7b2f2a', { world: true }), -sx * 0.47, 1.18, 0); pv.add(d);
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.15, 28), warm); win.position.set(-sx * 0.47, 1.65, 0.035); win.userData.noInk = true; pv.add(win);
      { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 8, 28), toon('#c7ccd3', { world: true })); ring.position.set(-sx * 0.47, 1.65, 0.04); pv.add(ring); }   // (add() returns the parent: never chain .position on it)
      pv.add(box(0.05, 0.3, 0.05, toon('#c7ccd3', { world: true }), -sx * 0.1, 1.1, 0.06));
      doors.push(pv);
    }
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.035), new THREE.MeshBasicMaterial({ color: '#ffb54a' })); gap.position.set(0, 0.02, 0.11); gap.userData.noInk = true; M.add(gap);
    const plate = canvasTex(512, 128, (c, w, h) => { c.fillStyle = '#e9e2cc'; c.fillRect(0, 0, w, h); c.fillStyle = '#2c3f3c'; c.font = '400 76px Lilita'; c.textAlign = 'center'; c.fillText('MUSIC ROOM', w / 2, 92); });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), texMat(plate)); pl.position.set(0, 2.68, 0.08); M.add(pl);
    const glow = new THREE.PointLight('#ffb04a', 3.5, 6, 1.7); glow.position.set(0, 0.5, zD + 0.6); g.add(glow);
    handles.music = { doors, glow, warm, gap, room, piano, pos: new THREE.Vector3(0, 1.5, zD) };
  }
  // the trophy case (right wall, z -7)
  {
    const T = new THREE.Group(); T.position.set(W / 2 - 0.25, 0, -7.4); T.rotation.y = -Math.PI / 2; g.add(T);
    T.add(box(1.8, 0.8, 0.45, toon('#5a3f2c', { world: true }), 0, 0.4, 0)); T.add(box(1.8, 1.2, 0.04, new THREE.MeshToonMaterial({ color: '#9fb6c8', transparent: true, opacity: 0.25, gradientMap: toon('#fff').gradientMap }), 0, 1.4, 0.2, { cast: false }));
    T.add(box(1.8, 0.05, 0.45, toon('#5a3f2c', { world: true }), 0, 2.02, 0));
    for (let i = 0; i < 5; i++) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.03, 0.18, 16), toon('#d9b24a', { world: true })); cup.position.set(-0.7 + i * 0.35, 0.95, 0); cup.castShadow = true; T.add(cup); T.add(box(0.1, 0.08, 0.1, toon('#3a2a20', { world: true }), -0.7 + i * 0.35, 0.84, 0)); }
  }
  // floor clutter: papers + a fallen chair
  const paper = toon('#e9e4d4', { world: true });
  for (let i = 0; i < 26; i++) { const p = box(0.21, 0.002, 0.29, paper, (R() - 0.5) * 2.8, 0.002, 1 - R() * 22, { cast: false }); p.rotation.y = R() * 3; g.add(p); }
  {
    const C = new THREE.Group(); C.position.set(-0.9, 0.22, -8.8); C.rotation.set(Math.PI / 2, 0, 0.5); g.add(C);
    const cm = toon('#2f6a8a', { world: true }), leg = toon('#8a8f98', { world: true });
    C.add(box(0.42, 0.03, 0.4, cm, 0, 0, 0)); C.add(box(0.42, 0.36, 0.03, cm, 0, 0.2, -0.2));
    for (const [x, z] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) C.add(box(0.025, 0.42, 0.025, leg, x, -0.21, z));
  }
  ink(g, 0.0018, '#151018');
  // the ink pass on the world is thin: remove it from big flat surfaces (walls/floor) where it only adds noise
  g.traverse(m => { if (m.userData.isInk && m.parent && m.parent.geometry && m.parent.geometry.type === 'PlaneGeometry') m.visible = false; });
  handles.dims = { W, H, Z0, Z1 };
  return handles;
}

// dust motes floating in the air (shown where light hits them). Deterministic in t.
export function dust(n = 500, area = [3.2, 2.8, 26], z0 = 3) {
  const geo = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3); const R = rng(11);
  const base = []; for (let i = 0; i < n; i++) base.push([(R() - 0.5) * area[0], 0.2 + R() * area[1], z0 - R() * area[2], R() * 10]);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: '#fff0cf', size: 0.007, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.userData.noInk = true; pts.frustumCulled = false;
  return { pts, update(t) { for (let i = 0; i < n; i++) { const b = base[i]; pos[i * 3] = b[0] + n1(t * 0.1 + b[3], i) * 0.25; pos[i * 3 + 1] = b[1] + n1(t * 0.08 + b[3], i + 99) * 0.2; pos[i * 3 + 2] = b[2] + n1(t * 0.09 + b[3], i + 199) * 0.25; } geo.attributes.position.needsUpdate = true; } };
}
