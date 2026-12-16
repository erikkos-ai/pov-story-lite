// stage.js — one page = one episode. Sets up renderer, scene, the first-person camera, the post look,
// the HUD and the timeline, and exposes window.seek(t) / window.DURATION for the frame-exact renderer.
//   const S = await makeStage({ timing: './timing_{lang}.json' });
//   ... build world + cast into S.scene ...
//   S.run(t => ({ post: {...}, hud: [...items] }))
import * as THREE from 'three';
import { Post } from './toon.js';
import { Hud } from './hud.js';
import { Timeline } from './kit.js';

export async function makeStage({ timing = null, lang = null, fov = 68 } = {}) {
  const q = new URLSearchParams(location.search);
  const W = +(q.get('w') || 1080), H = +(q.get('h') || 1920);
  lang = lang ?? q.get('lang') ?? 'en';
  await Promise.all(['800 100px Baloo', '400 100px Lilita', '900 100px Inter'].map(f => document.fonts.load(f).catch(() => {})));
  const root = document.getElementById('root'); root.style.cssText = `position:relative;width:${W}px;height:${H}px;overflow:hidden`;
  const canvas = document.createElement('canvas'); root.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(fov, W / H, 0.03, 300);
  const post = new Post(renderer, scene, cam, W, H);
  const hud = new Hud(root, W, H);
  let script = null; try { script = await (await fetch(q.get('script') || './script.json')).json(); } catch (e) {}
  let tl = null;
  if (timing) { try { tl = new Timeline(await (await fetch(timing.replace('{lang}', lang))).json(), lang); } catch (e) { console.error('no timing file', e); } }
  const S = { W, H, lang, q, script, renderer, scene, cam, post, hud, tl,
    T: (k) => script?.text?.[k]?.[lang] ?? script?.text?.[k]?.en ?? k,
    run(fn, duration) {
      window.DURATION = duration ?? (tl ? tl.dur : 10);
      window.seek = (t) => {
        const r = fn(t) || {};
        post.set(r.post || {});
        post.render(Math.round(t * 30));
        hud.frame(t, r.hud || [], tl ? tl.words : [], r.caption ?? {});
        window.QA = r.qa || null;
      };
      window.seek(+(q.get('t') || 0));
      if (q.get('play')) { const t0 = performance.now(); const loop = () => { window.seek(((performance.now() - t0) / 1000) % window.DURATION); requestAnimationFrame(loop); }; loop(); }
    },
  };
  return S;
}
