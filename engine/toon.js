// toon.js — the POV look: cel-shaded materials, ink outlines on characters and hands, and one post pass
// (bloom on lights, colour grade, vignette, soft film grain). Everything is code; no textures to license.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 4-step light ramp: deep shadow, shadow, lit, highlight. Soft steps (not razor) read as "premium toon".
function rampTex(steps) {
  const d = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; });
  const t = new THREE.DataTexture(d, steps.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
export const RAMP = rampTex([70, 120, 200, 255]);      // characters: three clear tones
export const RAMP_WORLD = rampTex([60, 110, 170, 215, 255]);

const cache = new Map();
export function toon(color, { world = false, emissive = null, ei = 1, side = THREE.FrontSide, opacity = 1 } = {}) {
  const key = [color, world, emissive, ei, side, opacity].join('|');
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: world ? RAMP_WORLD : RAMP, side });
  if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = ei; }
  if (opacity < 1) { m.transparent = true; m.opacity = opacity; }
  cache.set(key, m); return m;
}
export const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color), ...o });

// Ink outline by inverted hull: a back-face copy pushed out along the normals (in view space, so the line keeps
// the same pixel width near and far). Works on smooth shapes (spheres, capsules). Width is in world units at 1 m.
const INK = new Map();
export function inkMat(width = 0.006, color = '#1d1626') {
  const k = width + color; if (INK.has(k)) return INK.get(k);
  const m = new THREE.ShaderMaterial({
    uniforms: { w: { value: width }, c: { value: new THREE.Color(color) } },
    vertexShader: `uniform float w; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal);
      mv.xyz += n * w * max(0.35, -mv.z) ; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide });
  INK.set(k, m); return m;
}
// add an outline shell to every mesh under obj (skip meshes flagged userData.noInk)
export function ink(obj, width = 0.006, color = '#1d1626') {
  const list = []; obj.traverse(m => { if (m.isMesh && !m.userData.noInk && !m.userData.isInk) list.push(m); });
  for (const m of list) { const s = new THREE.Mesh(m.geometry, inkMat(width, color)); s.userData.isInk = true; s.castShadow = false; s.renderOrder = m.renderOrder; m.add(s); }
  return obj;
}

// ---------------- post: bloom + grade + vignette + grain ----------------
const GRADE = {
  uniforms: { tDiffuse: { value: null }, vig: { value: 0.45 }, grain: { value: 0.035 }, seed: { value: 0 }, lift: { value: new THREE.Color('#0a0c18') },
    tint: { value: new THREE.Color('#ffffff') }, sat: { value: 1.0 }, flash: { value: 0 }, black: { value: 0 }, res: { value: new THREE.Vector2(1080, 1920) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vig, grain, seed, sat, flash, black; uniform vec3 lift, tint; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed * 0.618) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.299, .587, .114)); c = mix(vec3(l), c, sat); c *= tint;
      c = c + lift * (1. - c);                                   // lifted blacks: night stays readable, never crushed
      vec2 q = vUv - .5; q.x *= res.x / res.y; float v = smoothstep(.95, .25, length(q) * 1.25); c *= mix(1. - vig, 1., v);
      float g = hash(floor(vUv * res / 2.)) - .5; c += g * grain * (1. - l * .6);
      c = mix(c, vec3(1.), flash); c = mix(c, vec3(0.), black);
      gl_FragColor = vec4(c, 1.); }` };

export class Post {
  constructor(renderer, scene, cam, W, H) {
    this.c = new EffectComposer(renderer); this.c.setPixelRatio(1); this.c.setSize(W, H);
    this.rp = new RenderPass(scene, cam); this.c.addPass(this.rp);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.55, 0.5, 0.82); this.c.addPass(this.bloom);
    this.out = new OutputPass(); this.c.addPass(this.out);
    this.grade = new ShaderPass(GRADE); this.grade.uniforms.res.value.set(W, H); this.c.addPass(this.grade);
  }
  set(o = {}) {
    const u = this.grade.uniforms;
    for (const k of ['vig', 'grain', 'sat', 'flash', 'black']) if (o[k] !== undefined) u[k].value = o[k];
    if (o.lift) u.lift.value.set(o.lift); if (o.tint) u.tint.value.set(o.tint);
    if (o.bloom !== undefined) this.bloom.strength = o.bloom; if (o.bloomT !== undefined) this.bloom.threshold = o.bloomT;
  }
  render(frame) { this.grade.uniforms.seed.value = frame % 97; this.c.render(); }
}
