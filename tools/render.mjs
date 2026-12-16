// render.mjs — frame-exact render of a POV episode page with parallel browser workers.
// The page defines window.seek(t) and window.DURATION. Frames are PNGs, then one ffmpeg encode.
//   node tools/render.mjs examples/lighthouse/index.html out/lighthouse.mp4 [--w=1080 --h=1920 --fps=30 --workers=3 --from=0 --to=30]
//   node tools/render.mjs examples/lighthouse/index.html out/still.png --still=12.5 [--w=540 --h=960]
//   node tools/render.mjs examples/lighthouse/index.html out/sheet --every=1 --w=270 --h=480   (contact-sheet frames)
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { mkdirSync, rmSync, existsSync } from 'node:fs';

const [, , inFile, outFile, ...rest] = process.argv;
const opt = Object.fromEntries(rest.map(a => { const s = a.replace(/^--/, ''), i = s.indexOf('='); return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)]; }));
const W = +(opt.w ?? 1080), H = +(opt.h ?? 1920), fps = +(opt.fps ?? 30), workers = +(opt.workers ?? 3);
const url = 'file://' + resolve(inFile) + `?w=${W}&h=${H}` + (opt.lang ? '&lang=' + opt.lang : '') + (opt.q ? '&' + opt.q : '');
const ARGS = ['--allow-file-access-from-files', '--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'];
const t0 = Date.now();

async function open() {
  const b = await chromium.launch({ args: ARGS });
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.error('[page error]', e.message));
  p.on('console', m => { if (m.type() === 'error') console.error('[page]', m.text()); });
  await p.goto(url); await p.waitForFunction(() => typeof window.seek === 'function', null, { timeout: 120000 });
  return { b, p };
}
const shot = async (p, t, path) => { await p.evaluate(t => window.seek(t), t); await p.screenshot({ path, type: 'png' }); };

if (opt.cues !== undefined) {   // dump the story's sound cues + rewinds for tools/sound.py
  const { b, p } = await open(); const d = await p.evaluate(() => ({ dur: window.DURATION, sound: window.SOUND || { cues: window.CUES || [] } }));
  const { writeFileSync } = await import('node:fs'); writeFileSync(outFile, JSON.stringify(d, null, 1)); await b.close(); console.log('sound ->', outFile, (d.sound.cues || []).length); process.exit(0);
}
if (opt.still !== undefined) {
  mkdirSync(dirname(resolve(outFile)), { recursive: true });
  const { b, p } = await open(); await shot(p, +opt.still, outFile); await b.close(); console.log('still ->', outFile); process.exit(0);
}

const probe = await open(); const dur = +(opt.to ?? await probe.p.evaluate(() => window.DURATION)); await probe.b.close();
const from = +(opt.from ?? 0);
if (opt.every) { // sheet frames only
  mkdirSync(outFile, { recursive: true }); const { b, p } = await open();
  for (let t = from, i = 0; t < dur; t += +opt.every, i++) await shot(p, t, join(outFile, `s_${String(i).padStart(3, '0')}.png`));
  await b.close(); console.log('sheet frames ->', outFile); process.exit(0);
}

const N = Math.round((dur - from) * fps), tmp = resolve(outFile + '.frames');
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); mkdirSync(dirname(resolve(outFile)), { recursive: true });
let done = 0;
await Promise.all(Array.from({ length: workers }, async (_, w) => {
  const { b, p } = await open();
  for (let i = w; i < N; i += workers) { await shot(p, from + i / fps, join(tmp, `f_${String(i).padStart(5, '0')}.png`)); if (++done % fps === 0) process.stdout.write(`\r${done}/${N} frames`); }
  await b.close();
}));
// never encode with a hole: a missing frame makes ffmpeg stop there and the film is silently cut short
const fpath = i => join(tmp, `f_${String(i).padStart(5, '0')}.png`);
for (let pass = 0; pass < 3; pass++) {
  const miss = []; for (let i = 0; i < N; i++) if (!existsSync(fpath(i))) miss.push(i);
  if (!miss.length) break;
  console.log(`\nre-rendering ${miss.length} missing frame(s): ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ' ...' : ''}`);
  const { b, p } = await open(); for (const i of miss) await shot(p, from + i / fps, fpath(i)); await b.close();
}
{ const miss = []; for (let i = 0; i < N; i++) if (!existsSync(fpath(i))) miss.push(i); if (miss.length) { console.error(`ERROR: ${miss.length} frames still missing (first ${miss[0]})`); process.exit(1); } }
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f_%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', '-movflags', '+faststart', outFile], { stdio: 'inherit' });
if (r.status !== 0) { console.error('ERROR: ffmpeg encode failed'); process.exit(1); }
rmSync(tmp, { recursive: true, force: true });
console.log(`\r${outFile}: ${N} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s (${workers} workers)`);
