// kit.js — time helpers, smooth noise, key tracks and the beat timeline.
// Rule: every function of time is pure. No Math.random, no clocks, no state carried between frames,
// so any frame can be rendered alone, in any order, by any worker.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = x => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };   // min-jerk: no snap at start or end
export const ramp = (t, a, b) => clamp((t - a) / (b - a || 1e-6));
export const ease = (t, a, b) => smooth(ramp(t, a, b));
export const lerp = (a, b, k) => a + (b - a) * k;
export const outBack = (x, s = 1.6) => { x = clamp(x) - 1; return 1 + x * x * ((s + 1) * x + s); };
export const pulse = (t, a, d) => { const k = ramp(t, a, a + d); return Math.sin(k * Math.PI); };
export const deg = THREE.MathUtils.degToRad;
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// smooth 1D value noise (C2), deterministic. n1(t*freq, seed) in [-1, 1]
const H = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
export function n1(x, seed = 0) { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10); return lerp(H(i, seed), H(i + 1, seed), u); }

// A key track: keys [{t, v, ...}] where v is a number or an array of numbers.
// Between keys the value eases with min-jerk (no pops). key.move = seconds: hold the previous value, then move in the
// last `move` seconds before key.t. key.snap = true: jump (a hard cut). key.over = overshoot (startle turns).
export function track(keys) {
  const k = keys.slice().sort((a, b) => a.t - b.t);
  return t => {
    if (t <= k[0].t) return k[0].v;
    let i = 0; while (i < k.length - 1 && t > k[i + 1].t) i++;
    if (i >= k.length - 1) return k[k.length - 1].v;
    const a = k[i], b = k[i + 1];
    if (b.snap) return t >= b.t ? b.v : a.v;
    const t0 = b.move ? Math.max(a.t, b.t - b.move) : a.t;
    let u = ramp(t, t0, b.t);
    u = b.linear ? u : (b.over ? outBack(u, b.over) : smooth(u));
    return Array.isArray(a.v) ? a.v.map((x, j) => lerp(x, b.v[j], u)) : lerp(a.v, b.v, u);
  };
}

// timing.json (tools/voice.py): {dur, beats:[{id,s,e}], words:[{w,s,e,b,who}]}
// B(id) -> {s, e, d, at(u), w(i), on(word)}
export class Timeline {
  constructor(timing, lang = 'en') {
    this.T = timing; this.lang = lang; this.byId = {};
    for (const b of timing.beats) this.byId[b.id] = b;
    this.words = timing.words;
  }
  B(id) {
    const b = this.byId[id]; if (!b) throw new Error('no beat ' + id);
    const ws = this.words.filter(w => w.b === id);
    return { s: b.s, e: b.e, d: b.e - b.s, at: u => b.s + u * (b.e - b.s), words: ws,
      w: i => (ws[Math.max(0, Math.min(ws.length - 1, i < 0 ? ws.length + i : i))] || { s: b.s }).s,
      we: i => (ws[Math.max(0, Math.min(ws.length - 1, i < 0 ? ws.length + i : i))] || { e: b.e }).e,
      on: (key, n = 0) => { const k = String(key).toLowerCase(); const hits = ws.filter(w => w.w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').startsWith(k)); return (hits[n] || hits[0] || { s: b.s }).s; } };
  }
  // words spoken by one cast member (for lip-sync)
  said(who) { return this.words.filter(w => w.who === who); }
  get dur() { return this.T.dur; }
}
