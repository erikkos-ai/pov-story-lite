// hud.js — everything written on screen, as HTML over the canvas (sharp at any size). Pure: the story gives a
// list of items every frame and this draws them. Items:
//   {type:'title', text, sub, t0, t1}                      big "POV:" title at the top
//   {type:'part', n, name, t0}                             episode chip, top-left
//   {type:'meter', id, label, value, max, unit, warn, t0}  danger meter top-right (heart rate, battery, distance)
//   {type:'chat', id, user, text, t0, t1, color}           livestream chat bubbles (left side)
//   {type:'card', id, icon, text, t0, t1, y}               a small info card (e.g. "1 NEW MESSAGE")
//   {type:'choice', q, a, b, t0, foot}                     the end choice card (comment 1 or 2)
// Captions: word by word, coloured by speaker (cast colours from script.json "cast": {who: {color}}).
import { clamp, ramp, smooth, outBack, lerp } from './kit.js';

const CSS = `
.hud{position:absolute;inset:0;pointer-events:none;overflow:hidden;font-family:Baloo,Inter,sans-serif;color:#fff}
.cap{position:absolute;left:6%;right:6%;text-align:center;font-family:Baloo,Inter,sans-serif;font-weight:800;line-height:1.02;letter-spacing:.005em;
  -webkit-text-stroke:var(--st) #120d18;paint-order:stroke fill;text-shadow:0 var(--sh) 0 rgba(10,6,14,.55)}
.cap .w{display:inline-block;margin:0 .12em}
.title{position:absolute;left:0;right:0;text-align:center;font-family:Lilita,Inter,sans-serif;line-height:.98;text-transform:uppercase;
  -webkit-text-stroke:var(--st) #120d18;paint-order:stroke fill;text-shadow:0 var(--sh2) 0 rgba(10,6,14,.6)}
.title .pov{display:inline-block;background:#ffcf3f;color:#120d18;-webkit-text-stroke:0;border-radius:.16em;padding:.06em .22em .0em;margin-right:.18em;box-shadow:0 var(--sh) 0 #120d18;transform:rotate(-3deg)}
.chip{position:absolute;display:flex;align-items:center;gap:var(--g);background:rgba(14,10,20,.78);border:var(--bw) solid rgba(255,255,255,.14);border-radius:var(--br);padding:var(--pd);font-family:Lilita,Inter,sans-serif;text-transform:uppercase;letter-spacing:.04em;line-height:1;backdrop-filter:blur(6px)}
.chip .n{background:#ffcf3f;color:#120d18;border-radius:calc(var(--br)*.6);padding:.12em .38em .02em}
.chip small{display:block;color:#ffcf3f;font-size:.62em;letter-spacing:.12em;margin-bottom:.18em}
.meter{position:absolute;background:rgba(14,10,20,.78);border:var(--bw) solid rgba(255,255,255,.14);border-radius:var(--br);padding:var(--pd);font-family:Lilita,Inter,sans-serif;text-transform:uppercase;letter-spacing:.05em;line-height:1;min-width:var(--mw)}
.meter .lab{font-size:.5em;letter-spacing:.14em;opacity:.8;display:flex;align-items:center;gap:.4em}
.meter .val{font-size:1em;margin-top:.12em;display:flex;align-items:baseline;gap:.2em}
.meter .val small{font-size:.5em;opacity:.8}
.meter .bar{height:var(--bh);border-radius:99px;background:rgba(255,255,255,.15);margin-top:.28em;overflow:hidden}
.meter .bar i{display:block;height:100%;border-radius:99px}
.dot{display:inline-block;width:.7em;height:.7em;border-radius:50%}
.chat{position:absolute;left:4.5%;max-width:62%;display:flex;gap:var(--g);align-items:flex-start;font-family:Inter,sans-serif;font-weight:900;line-height:1.12}
.chat .av{flex:none;width:var(--av);height:var(--av);border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:Lilita,Inter,sans-serif;color:#120d18}
.chat .b{background:rgba(14,10,20,.74);border-radius:var(--br);padding:var(--pd2);font-size:var(--fs)}
.chat .u{font-size:.78em;opacity:.75;margin-bottom:.18em;font-family:Lilita,Inter,sans-serif;letter-spacing:.03em}
.card{position:absolute;left:50%;display:flex;align-items:center;gap:var(--g);background:#fff;color:#120d18;border-radius:var(--br);padding:var(--pd);font-family:Lilita,Inter,sans-serif;text-transform:uppercase;letter-spacing:.03em;box-shadow:0 var(--sh) 0 rgba(10,6,14,.5);white-space:nowrap}
.choice{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--g2)}
.choice .q{font-family:Lilita,Inter,sans-serif;text-transform:uppercase;text-align:center;line-height:.98;-webkit-text-stroke:var(--st) #120d18;paint-order:stroke fill;text-shadow:0 var(--sh2) 0 rgba(10,6,14,.6)}
.choice .opt{display:flex;align-items:center;gap:var(--g);width:78%;border-radius:var(--br2);padding:var(--pd3);font-family:Lilita,Inter,sans-serif;text-transform:uppercase;letter-spacing:.02em;line-height:1;box-shadow:0 var(--sh2) 0 #120d18;border:var(--bw2) solid #120d18;color:#120d18}
.choice .opt .k{flex:none;width:1.5em;height:1.5em;border-radius:50%;background:#120d18;color:#fff;display:flex;align-items:center;justify-content:center;font-size:.85em}
.choice .or{font-family:Lilita,Inter,sans-serif;letter-spacing:.2em;opacity:.85}
.choice .foot{font-family:Inter,sans-serif;font-weight:900;opacity:.92;text-align:center;line-height:1.2}
`;

export class Hud {
  constructor(root, W, H) {
    this.W = W; this.H = H; const s = this.s = H / 1920;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.className = 'hud'; this.el.style.width = W + 'px'; this.el.style.height = H + 'px'; root.appendChild(this.el);
    const v = { '--st': `${13 * s}px`, '--sh': `${6 * s}px`, '--sh2': `${9 * s}px`, '--bw': `${3 * s}px`, '--bw2': `${6 * s}px`, '--br': `${20 * s}px`, '--br2': `${30 * s}px`,
      '--pd': `${16 * s}px ${24 * s}px ${12 * s}px`, '--pd2': `${14 * s}px ${20 * s}px`, '--pd3': `${30 * s}px ${34 * s}px ${24 * s}px`, '--g': `${14 * s}px`, '--g2': `${34 * s}px`,
      '--mw': `${250 * s}px`, '--bh': `${12 * s}px`, '--av': `${64 * s}px`, '--fs': `${38 * s}px` };
    for (const k in v) this.el.style.setProperty(k, v[k]);
    this.nodes = {}; this.used = new Set(); this.cast = {};
  }
  node(id, cls) { this.used.add(id); if (this.nodes[id]) return this.nodes[id]; const n = document.createElement('div'); n.className = cls; this.el.appendChild(n); this.nodes[id] = n; return n; }
  setCast(cast) { this.cast = cast || {}; }
  frame(t, items, words, capOpt) {
    const s = this.s; this.used.clear();
    // ---------- captions ----------
    if (capOpt !== false && words && words.length) this.caption(t, words, capOpt || {});
    for (const it of items) {
      if (it.t0 !== undefined && t < it.t0) continue; if (it.t1 !== undefined && t > it.t1 + 0.4) continue;
      const kin = it.t0 !== undefined ? smooth(ramp(t, it.t0, it.t0 + 0.28)) : 1, kout = it.t1 !== undefined ? 1 - smooth(ramp(t, it.t1, it.t1 + 0.3)) : 1, k = Math.min(kin, kout);
      if (it.type === 'title') {
        const n = this.node('title', 'title'); n.style.top = `${(it.y ?? 0.115) * this.H}px`; n.style.fontSize = `${(it.size ?? 96) * s}px`;
        n.innerHTML = `${it.pov === false ? '' : '<span class="pov">POV</span>'}${it.text}${it.sub ? `<div style="font-size:.46em;margin-top:.35em;color:#ffcf3f">${it.sub}</div>` : ''}`;
        n.style.opacity = k; n.style.transform = `translateY(${(1 - kin) * -30 * s}px) scale(${lerp(0.92, 1, outBack(ramp(t, it.t0 ?? 0, (it.t0 ?? 0) + 0.4)))})`;
      }
      if (it.type === 'part') {
        const n = this.node('part', 'chip'); n.style.left = `${4.5 * this.W / 100}px`; n.style.top = `${(it.y ?? 0.055) * this.H}px`; n.style.fontSize = `${40 * s}px`;
        n.innerHTML = `<span class="n">${it.label ?? 'PART'} ${it.n}</span><span>${it.recap ? `<small>${it.recap}</small>` : ''}${it.name}</span>`;
        n.style.opacity = k; n.style.transform = `translateX(${(1 - kin) * -40 * s}px)`;
      }
      if (it.type === 'meter') {
        const n = this.node('m_' + it.id, 'meter'); n.style.right = `${4.5 * this.W / 100}px`; n.style.top = `${(it.y ?? 0.055) * this.H}px`; n.style.fontSize = `${58 * s}px`;
        const f = clamp(it.value / (it.max || 100)), warn = it.warn !== undefined && (it.invert ? it.value <= it.warn : it.value >= it.warn);
        const col = warn ? '#ff4d5e' : (it.color || '#ffcf3f');
        const blink = warn ? (0.55 + 0.45 * Math.cos(t * 2 * Math.PI * (it.blink || 1.6))) : 1;
        n.innerHTML = `<div class="lab"><span class="dot" style="background:${col};opacity:${blink}"></span>${it.label}</div><div class="val" style="color:${warn ? col : '#fff'}">${Math.round(it.value)}<small>${it.unit || ''}</small></div><div class="bar"><i style="width:${f * 100}%;background:${col}"></i></div>`;
        n.style.opacity = k; n.style.transform = `translateX(${(1 - kin) * 40 * s}px) scale(${1 + (warn ? 0.03 * Math.max(0, Math.cos(t * 2 * Math.PI * (it.blink || 1.6))) : 0)})`;
      }
      if (it.type === 'chat') {
        const n = this.node('c_' + it.id, 'chat'); n.style.top = `${(it.y ?? 0.62) * this.H}px`; n.style.fontSize = `${36 * s}px`;
        n.innerHTML = `<div class="av" style="background:${it.color || '#7fd1ff'}">${(it.user || '?')[0].toUpperCase()}</div><div class="b"><div class="u">${it.user}</div>${it.text}</div>`;
        n.style.opacity = k; n.style.transform = `translateY(${(1 - outBack(ramp(t, it.t0, it.t0 + 0.35))) * 40 * s}px)`;
      }
      if (it.type === 'card') {
        const n = this.node('k_' + it.id, 'card'); n.style.top = `${(it.y ?? 0.2) * this.H}px`; n.style.fontSize = `${44 * s}px`;
        n.innerHTML = `${it.icon ? `<span>${it.icon}</span>` : ''}<span>${it.text}</span>`;
        n.style.opacity = k; n.style.transform = `translateX(-50%) scale(${lerp(0.7, 1, outBack(ramp(t, it.t0, it.t0 + 0.35)))})`;
      }
      if (it.type === 'choice') {
        const n = this.node('choice', 'choice');
        const ka = outBack(ramp(t, it.t0 + 0.15, it.t0 + 0.55)), kb = outBack(ramp(t, it.t0 + 0.35, it.t0 + 0.75)), kq = smooth(ramp(t, it.t0, it.t0 + 0.35)), kf = smooth(ramp(t, it.t0 + 0.8, it.t0 + 1.1));
        n.innerHTML = `<div class="q" style="font-size:${92 * s}px;opacity:${kq};transform:translateY(${(1 - kq) * -30 * s}px)">${it.q}</div>
          <div class="opt" style="font-size:${54 * s}px;background:${it.ca || '#ff5d6c'};opacity:${clamp(ka)};transform:scale(${lerp(0.6, 1, ka)})"><span class="k">1</span><span>${it.a}</span></div>
          <div class="or" style="font-size:${34 * s}px;opacity:${kb}">${it.or || 'OR'}</div>
          <div class="opt" style="font-size:${54 * s}px;background:${it.cb || '#5db4ff'};opacity:${clamp(kb)};transform:scale(${lerp(0.6, 1, kb)})"><span class="k">2</span><span>${it.b}</span></div>
          <div class="foot" style="font-size:${60 * s}px;opacity:${kf}">${it.foot || ''}</div>`;
      }
    }
    for (const id in this.nodes) this.nodes[id].style.display = this.used.has(id) ? '' : 'none';
  }
  caption(t, words, { y = 0.6, size = 82, maxWords = 3, maxChars = 16 } = {}) {
    if (!words._chunks) {
      const ch = []; let cur = null;
      for (const w of words) {
        const brk = !cur || cur.who !== w.who || cur.b !== w.b || cur.ws.length >= maxWords || (cur.text + ' ' + w.w).length > maxChars || /[.!?…]$/.test(cur.ws[cur.ws.length - 1].w) || (w.s - cur.e > 0.35);
        if (brk) { cur = { ws: [w], text: w.w, s: w.s, e: w.e, who: w.who, b: w.b }; ch.push(cur); } else { cur.ws.push(w); cur.text += ' ' + w.w; cur.e = w.e; }
      }
      for (let i = 0; i < ch.length; i++) ch[i].until = i + 1 < ch.length ? Math.min(ch[i + 1].s, ch[i].e + 0.5) : ch[i].e + 0.6;
      words._chunks = ch;
    }
    const n = this.node('cap', 'cap'); n.style.top = `${y * this.H}px`; n.style.fontSize = `${size * this.s}px`;
    const c = words._chunks.find(c => t + 0.03 >= c.s && t + 0.03 < c.until);
    if (!c) { n.innerHTML = ''; return; }
    const col = this.cast[c.who]?.color || '#ffffff';
    const k = outBack(ramp(t + 0.03, c.s, c.s + 0.16), 2.2);
    n.style.transform = `scale(${lerp(0.82, 1, k)})`;
    n.innerHTML = c.ws.map(w => { const on = t + 0.03 >= w.s; return `<span class="w" style="color:${col};visibility:${on ? 'visible' : 'hidden'}">${w.w.replace(/[“”"]/g, '')}</span>`; }).join(' ');
  }
}
