#!/usr/bin/env python3
"""voice.py — one POV script, any language -> voice_<lang>.wav + timing_<lang>.json (beats + word times).

POV scripts have several speakers. Each beat may name "who" (a cast key); its voice settings are
voices[lang] merged with voices[lang]["cast"][who]. A beat with no text and a "hold" (seconds) is a
silent action beat (walking, a door creaking, a scare) — it still gets a place on the timeline.

    python3 tools/voice.py stories/the-dare/script.json --lang en            # free voice (edge-tts), default
    python3 tools/voice.py stories/the-dare/script.json --lang id
    python3 tools/voice.py stories/the-dare/script.json --lang id --engine eleven   # ElevenLabs, needs ELEVENLABS_API_KEY
    python3 tools/voice.py stories/the-dare/script.json --lang en --engine gemini   # Gemini TTS (cents per film), needs GEMINI_API_KEY + uv (local Whisper checks every word)
    python3 tools/voice.py stories/the-dare/script.json --lang id --audio my.wav --words my_words.json   # your own recording

script.json: {"voices": {"en": {"engine": "edge", "voice": "en-US-AndrewNeural", "rate": "+6%"},
                         "id": {"engine": "eleven", "voice_id": "...", "model": "eleven_multilingual_v2"}},
              "gap": 0.12,
              "beats": [{"key": "hook", "en": "If you ...", "id": "Kalau kamu ..."}, ...]}

timing_<lang>.json: {"dur": s, "beats": [{"id", "s", "e"}], "words": [{"w", "s", "e", "b"}]}
The story uses beats for the timeline, so the SAME animation stretches to fit every language.
--words accepts [{"w","s","e"}], {"words":[...]} (also "t"/"start"/"end" keys), or an ElevenLabs
"alignment" object with characters + character_start_times_seconds.
"""
import argparse, asyncio, base64, json, os, re, subprocess, sys, tempfile, urllib.request, wave
from pathlib import Path

SR = 44100

def run(*a):
    r = subprocess.run(a, capture_output=True)
    if r.returncode: sys.exit(r.stderr.decode()[-800:])
    return r

def to_wav(src, dst, start=None, end=None):
    a = ['ffmpeg', '-y', '-loglevel', 'error']
    if start is not None: a += ['-ss', f'{max(0, start):.3f}']
    a += ['-i', str(src)]
    if end is not None: a += ['-t', f'{end - max(0, start or 0):.3f}']
    run(*a, '-ac', '1', '-ar', str(SR), '-c:a', 'pcm_s16le', str(dst))

def wav_dur(p):
    with wave.open(str(p)) as w: return w.getnframes() / w.getframerate()

def beat_cfg(cfg, b):
    c = {k: v for k, v in cfg.items() if k != 'cast'}
    c.update(cfg.get('cast', {}).get(b.get('who', ''), {}))
    return c

def silent(b, lang): return not b.get(lang, '').strip()

def silence_wav(dst, secs):
    with wave.open(str(dst), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(b'\x00\x00' * int(secs * SR))

def tokens(text):
    return [t for t in re.split(r'\s+', text.strip()) if re.search(r'[\w\d]', t)]

# ---------------- edge-tts: one clip per beat, trimmed to the words, joined with a short gap ----------------
async def edge_clip(text, voice, rate, pitch, out_mp3):
    import edge_tts
    for attempt in range(4):
        try:
            words = []
            c = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary='WordBoundary')
            with open(out_mp3, 'wb') as f:
                async for ch in c.stream():
                    if ch['type'] == 'audio': f.write(ch['data'])
                    elif ch['type'] == 'WordBoundary':
                        s = ch['offset'] / 1e7; words.append({'w': ch['text'], 's': s, 'e': s + ch['duration'] / 1e7})
            if words: return words
        except Exception as e:
            print('  edge-tts retry', attempt + 1, e, file=sys.stderr)
            await asyncio.sleep(2 + attempt * 3)
    sys.exit('edge-tts failed (network?)')

def edge(script, lang, cfg, outdir):
    gap = script.get('gap', 0.12)
    tmp = Path(tempfile.mkdtemp())
    pieces, beats, words, t = [], [], [], 0.0
    for i, b in enumerate(script['beats']):
        if silent(b, lang):
            wv = tmp / f'b{i}.wav'; silence_wav(wv, b.get('hold', 1.0))
            beats.append({'id': b['key'], 's': round(t, 3)}); pieces.append(wv); t += b.get('hold', 1.0) + b.get('gap', gap)
            print(f'  {b["key"]:<14} {b.get("hold", 1.0):5.2f}s  (silent)'); continue
        text = b[lang]; bc = beat_cfg(cfg, b)
        mp3 = tmp / f'b{i}.mp3'
        ws = asyncio.run(edge_clip(text, bc.get('voice', 'en-US-AndrewNeural'), bc.get('rate', '+0%'), bc.get('pitch', '+0Hz'), mp3))
        a, z = max(0, ws[0]['s'] - 0.03), ws[-1]['e'] + 0.09
        wv = tmp / f'b{i}.wav'; to_wav(mp3, wv, a, z)
        d = wav_dur(wv)
        # edge splits punctuation-free words; map them back onto the script's own tokens (keeps commas/periods for captions)
        toks = tokens(text)
        mapped = align_tokens(toks, ws)
        for w in mapped: words.append({'w': w['w'], 's': round(t + w['s'] - a, 3), 'e': round(t + w['e'] - a, 3), 'b': b['key'], 'who': b.get('who', '')})
        beats.append({'id': b['key'], 's': round(t, 3)})
        pieces.append(wv); t += d + (b.get('gap', gap))
        print(f'  {b["key"]:<14} {d:5.2f}s  {text[:70]}')
    for i, b in enumerate(beats): b['e'] = beats[i + 1]['s'] if i + 1 < len(beats) else round(t, 3)
    out = outdir / f'voice_{lang}.wav'
    concat(pieces, [script['beats'][i].get('gap', gap) for i in range(len(pieces))], out)
    return beats, words, wav_dur(out)

def align_tokens(toks, ws):
    """script tokens (with punctuation) <- engine words (timed), via a letter timeline.
    Engines sometimes merge two words into one boundary ("Add road") or split one; mapping letters keeps every
    script word on its own sound instead of shifting the rest of the beat."""
    norm = lambda s: re.sub(r'[^\w]', '', s.lower())
    letters = []                      # (start, end) per letter of the engine stream
    for w in ws:
        n = norm(w['w']) or ' '
        d = (w['e'] - w['s']) / len(n)
        for k in range(len(n)): letters.append((w['s'] + k * d, w['s'] + (k + 1) * d))
    out, i = [], 0
    for tk in toks:
        n = max(1, len(norm(tk)))
        if i >= len(letters): s0 = e0 = (out[-1]['e'] if out else 0)
        else:
            s0 = letters[i][0]; e0 = letters[min(len(letters) - 1, i + n - 1)][1]
        out.append({'w': tk, 's': s0, 'e': e0}); i += n
    return out

def concat(pieces, gaps, out):
    import array
    data = array.array('h')
    for p, g in zip(pieces, gaps):
        with wave.open(str(p)) as w: data.frombytes(w.readframes(w.getnframes()))
        data.extend([0] * int(g * SR))
    with wave.open(str(out), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())


# ---------------- Gemini TTS: one take per beat, checked word by word with local Whisper, retaken if it drifts ----------------
GEM_NOTES = """### DIRECTOR'S NOTES
Style: {style}
Pace: {pace}

#### TRANSCRIPT
"""
def gemini_take(text, cfg, out_wav):
    key = os.environ.get('GEMINI_API_KEY')
    if not key: sys.exit('set GEMINI_API_KEY (or use --engine edge)')
    prompt = GEM_NOTES.format(style=cfg.get('style', 'a friendly YouTube narrator explaining how big things are built to one friend. Natural, warm, confident, a hint of a smile. Not hyped, not flat, not a newsreader.'),
                              pace=cfg.get('pace', 'calm and unhurried, about 150 words per minute, like explaining to a friend across the table; sentences flow into each other with short breaths. Read the transcript exactly once.')) + text
    body = {'contents': [{'parts': [{'text': prompt}]}], 'generationConfig': {'responseModalities': ['AUDIO'],
            'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': cfg.get('voice', 'Achird')}}}}}
    req = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{cfg.get('model', 'gemini-3.8-flash-tts')}:generateContent",
                                 data=json.dumps(body).encode(), headers={'x-goog-api-key': key, 'Content-Type': 'application/json'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=300) as r: res = json.loads(r.read()); break
        except Exception as e:
            print('  gemini retry', attempt + 1, e, file=sys.stderr); import time; time.sleep(8 + attempt * 10)
    else: sys.exit('gemini failed')
    pcm = base64.b64decode(res['candidates'][0]['content']['parts'][0]['inlineData']['data'])
    with wave.open(str(out_wav), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
    return res.get('usageMetadata', {}).get('candidatesTokenCount', 0)

def whisper(files):
    here = Path(__file__).parent
    r = subprocess.run(['uv', 'run', '-q', '-p', '3.12', '--with', 'faster-whisper', '--with', 'av<14', 'python3', str(here / 'whisper_words.py'), *map(str, files)], capture_output=True, text=True)
    if r.returncode: sys.exit('whisper failed: ' + r.stderr[-800:])
    return json.loads(r.stdout.strip().splitlines()[-1])

def match_take(toks, ws):
    """find ONE clean read of the script tokens inside a take (TTS sometimes adds 'Okay, so' or reads the text twice).
    Returns (i0, i1, err): whisper word range of the read and the share of script words not heard."""
    import difflib
    norm = lambda x: re.sub(r'[^\w]', '', x.lower())
    eq = lambda a, b: a == b or any(c.isdigit() for c in a + b) or difflib.SequenceMatcher(None, a, b).ratio() > 0.7 or a.startswith(b) or b.startswith(a)
    a, w = [norm(t) for t in toks], [norm(x['w']) for x in ws]
    best = (0, len(w) - 1, 1.0)
    for st in range(len(w)):   # anywhere in the take: TTS sometimes reads the director's notes or adds a few words first
        if not eq(a[0], w[st]): continue
        j, hit, last = st, 0, st
        for tk in a:
            for k in range(j, min(j + 3, len(w))):
                if eq(tk, w[k]) or (tk + w[min(k + 1, len(w) - 1)]).startswith(w[k]) and len(tk) > len(w[k]) and eq(tk, w[k] + w[min(k + 1, len(w) - 1)]):
                    hit += 1; last = k; j = k + 1; break
        err = 1 - hit / len(a)
        if err < best[2]: best = (st, last, err)
    return best

def _quiet(x, sr):
    """per-10 ms flags: True where the audio is near-silent (20 ms RMS under ~-36 dB of the take's peak)"""
    import numpy as np
    hop, win = int(0.01 * sr), int(0.02 * sr); thr = 0.0032 * (np.abs(x).max() + 1e-9)   # -50 dB under the peak: a soft final /s/ sits at -28..-34
    n = max(1, (len(x) - win) // hop + 1)
    return np.array([np.sqrt(np.mean(x[i * hop:i * hop + win] ** 2)) < thr for i in range(n)]), hop / sr

def snap_end(x, sr, t, limit):
    """Whisper puts word ENDS early (it clipped 'Congratulations' and 'lighthouse' at the end of the lighthouse film):
    walk forward from its end time until the audio has really gone quiet for 40 ms, never past `limit`"""
    q, step = _quiet(x, sr); i = int(t / step); last = min(len(q), int(limit / step))
    need = 12   # 120 ms of real silence: the 40 ms stop gap inside "lighthou|se" ended the word too soon (v12 judge)
    while i < last - need:
        if q[i:i + need].all(): return i * step
        i += 1
    return min(limit, len(x) / sr)

def snap_start(x, sr, t, limit):
    """walk back from Whisper's word start to where the sound really begins (not before `limit`)"""
    q, step = _quiet(x, sr); i = min(len(q) - 1, int(t / step)); first = max(0, int(limit / step))
    need = 25   # 250 ms of real silence: Whisper can put a first word's start AFTER the word ("Midnight." was cut off the dare
                # narration because a 30 ms dip inside it counted as the start). Short dips inside a word are skipped.
    while i > first + need:
        if q[i - need:i].all(): return i * step
        i -= 1
    return max(limit, 0)

def tighten(x, sr, ws, max_gap=0.32, keep=0.22):
    """cut pauses between words longer than max_gap down to keep (the format has almost no air).
    The pause is measured on the AUDIO (snap_end/snap_start), not on Whisper's word times, so no word tail is cut."""
    import numpy as np
    cuts = []
    for a, b in zip(ws, ws[1:]):
        e = snap_end(x, sr, a['e'], b['s']); s0 = snap_start(x, sr, b['s'], e)
        if s0 - e > max_gap: cuts.append((e + keep / 2, s0 - keep / 2))
    if not cuts: return x, ws
    parts, last = [], 0
    for c0, c1 in cuts: parts.append(x[last:int(c0 * sr)]); last = int(c1 * sr)
    parts.append(x[last:])
    def shift(t):
        return t - sum(min(c1, t) - c0 for c0, c1 in cuts if t > c0)
    fade = int(0.006 * sr)
    for p in parts[1:]:
        if len(p) > fade: p[:fade] = p[:fade] * np.linspace(0, 1, fade)
    for p in parts[:-1]:
        if len(p) > fade: p[-fade:] = p[-fade:] * np.linspace(1, 0, fade)
    return np.concatenate(parts), [{**w, 's': shift(w['s']), 'e': shift(w['e'])} for w in ws]

def gemini(script, lang, cfg, outdir):
    import numpy as np
    gap = script.get('gap', 0.1); tmp = Path(tempfile.mkdtemp()); toks_all = [tokens(b.get(lang, '')) for b in script['beats']]
    takes = outdir / 'takes'; takes.mkdir(exist_ok=True)   # kept: a re-run only re-voices beats whose text changed or failed
    raw = [takes / f'{b["key"]}_{lang}.wav' for b in script['beats']]; spent = 0; words, errs = {}, {}
    todo = []
    for i, b in enumerate(script['beats']):
        j = takes / f'{b["key"]}.json'
        if silent(b, lang): continue
        d = json.loads(j.read_text()) if (raw[i].exists() and j.exists()) else None
        if d and d['text'] == b[lang] and d.get('cfg', beat_cfg(cfg, b)) == beat_cfg(cfg, b):
            if d['err'] > 0.08 and d.get('all'):        # re-match the full take (a clean read may sit after junk)
                i0, i1, err = match_take(toks_all[i], d['all']); d.update(words=d['all'][i0:i1 + 1], err=err); j.write_text(json.dumps(d))
            if d['err'] <= 0.08: words[i] = d['words']; errs[i] = d['err']; continue
        todo.append(i)
    for rnd in range(3):
        if not todo: break
        for i in todo: spent += gemini_take(script['beats'][i][lang], beat_cfg(cfg, script['beats'][i]), raw[i])
        got = whisper([raw[i] for i in todo])
        for i in todo:
            ws = got[str(raw[i])]; i0, i1, err = match_take(toks_all[i], ws) if ws else (0, 0, 1)
            words[i] = ws[i0:i1 + 1]; errs[i] = err
            (takes / f'{script["beats"][i]["key"]}.json').write_text(json.dumps({'text': script['beats'][i][lang], 'cfg': beat_cfg(cfg, script['beats'][i]), 'words': words[i], 'err': err, 'all': ws}))
        todo = [i for i in todo if errs[i] > 0.08]
        if not todo: break
        print('  retake (words drifted):', [script['beats'][i]['key'] for i in todo])
    print(f'  gemini audio tokens: {spent} (~${spent * 9e-6:.3f})')
    pieces, beats, out_words, t = [], [], [], 0.0
    for i, b in enumerate(script['beats']):
        if silent(b, lang):
            wv = tmp / f'b{i}.wav'; silence_wav(wv, b.get('hold', 1.0))
            beats.append({'id': b['key'], 's': round(t, 3)}); pieces.append(wv); t += b.get('hold', 1.0) + b.get('gap', gap)
            print(f'  {b["key"]:<14} {b.get("hold", 1.0):5.2f}s  (silent)'); continue
        ws = words[i]; bcfg = beat_cfg(cfg, b)
        full = tmp / f'f{i}.wav'; to_wav(raw[i], full)
        with wave.open(str(full)) as w: xf = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32)
        a = max(0, snap_start(xf, SR, ws[0]['s'], ws[0]['s'] - 1.2) - 0.04)
        z = snap_end(xf, SR, ws[-1]['e'], ws[-1]['e'] + 0.8) + 0.06   # the last word's real tail (+ a breath), not Whisper's early end; stops before any glitch after the read
        wv = tmp / f'b{i}.wav'; to_wav(raw[i], wv, a, z)
        with wave.open(str(wv)) as w: x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32)
        ws = [{**w, 's': w['s'] - a, 'e': w['e'] - a} for w in ws]
        x, ws = tighten(x, SR, ws, max_gap=bcfg.get('max_gap', 0.45), keep=bcfg.get('keep', 0.3))
        fo = int(0.04 * SR); x[-fo:] *= np.linspace(1, 0, fo)   # every line ends on a 40 ms fade, never a cut to digital zero
        with wave.open(str(wv), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(np.clip(x, -32767, 32767).astype(np.int16).tobytes())
        tempo = bcfg.get('tempo', 1.0)   # TTS often reads fast: 0.9 = 10 % slower, pitch kept (ffmpeg atempo)
        if abs(tempo - 1) > 0.001:
            ws2 = tmp / f'b{i}_t.wav'; run('ffmpeg', '-y', '-loglevel', 'error', '-i', str(wv), '-filter:a', f'atempo={tempo}', '-ar', str(SR), '-ac', '1', '-c:a', 'pcm_s16le', str(ws2)); ws2.replace(wv)
            ws = [{**w, 's': w['s'] / tempo, 'e': w['e'] / tempo} for w in ws]
        d = wav_dur(wv)
        for w in align_tokens(toks_all[i], ws): out_words.append({'w': w['w'], 's': round(t + w['s'], 3), 'e': round(t + w['e'], 3), 'b': b['key'], 'who': b.get('who', '')})
        beats.append({'id': b['key'], 's': round(t, 3)}); pieces.append(wv); t += d + b.get('gap', gap)
        print(f'  {b["key"]:<14} {d:5.2f}s  {len(toks_all[i]) / d:.2f} w/s  {b[lang][:60]}')
    for i, b in enumerate(beats): b['e'] = beats[i + 1]['s'] if i + 1 < len(beats) else round(t, 3)
    out = outdir / f'voice_{lang}.wav'
    concat(pieces, [script['beats'][i].get('gap', gap) for i in range(len(pieces))], out)
    return beats, words_fix(out_words), wav_dur(out)

def words_fix(ws): return ws

def retime(wav, beats, words):
    """Captions must sit on the sound. The per-take timings are shifted, cut and tightened, and small Whisper models put
    word starts up to a second off. So the FINISHED voice file is heard once more (WHISPER_RETIME, default medium.en) and every
    beat's words are re-timed from it; a beat is kept as it was if what was heard does not match the script (letters off > 12 %).
    Then each start is snapped forward off silence, so a word never shows before its sound."""
    import numpy as np
    model = os.environ.get('WHISPER_RETIME', 'medium.en')
    here = Path(__file__).parent
    r = subprocess.run(['uv', 'run', '-q', '-p', '3.12', '--with', 'faster-whisper', '--with', 'av<14', 'python3', str(here / 'whisper_words.py'), str(wav)],
                       capture_output=True, text=True, env={**os.environ, 'WHISPER_MODEL': model})
    if r.returncode: print('  retime skipped (whisper failed)'); return words
    heard = list(json.loads(r.stdout).values())[0]
    with wave.open(str(wav)) as w: x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32)
    q, step = _quiet(x, SR)
    norm = lambda s: re.sub(r'[^\w]', '', s.lower())
    out, fixed = [], 0
    for b in beats:
        mine = [w for w in words if w['b'] == b['id']]
        if not mine: continue
        hw = [h for h in heard if b['s'] - 0.15 <= (h['s'] + h['e']) / 2 < b['e']]
        a, c = sum(len(norm(w['w'])) for w in mine), sum(len(norm(h['w'])) for h in hw)
        if hw and abs(a - c) <= 0.12 * a:
            new = align_tokens([w['w'] for w in mine], hw)
            for w, n in zip(mine, new): out.append({**w, 's': round(n['s'], 3), 'e': round(n['e'], 3)})
            fixed += 1
        else: out.extend(mine); print(f'  retime: kept {b["id"]} (heard {c} letters, script {a})')
    for w in out:   # snap forward off silence (Whisper stretches a word's start back into the pause before it)
        i, last = int(w['s'] / step), int(w['e'] / step)
        while i < min(last, len(q) - 1) and q[i]: i += 1
        w['s'] = round(min(i * step, w['e'] - 0.05), 3)
    print(f'  retime: {fixed}/{len(beats)} beats re-timed on the final voice ({model})')
    return out

# ---------------- ElevenLabs: the whole script in one take, with character timestamps ----------------
def eleven(script, lang, cfg, outdir):
    key = os.environ.get('ELEVENLABS_API_KEY') or os.environ.get('ELEVEN_API_KEY')
    if not key: sys.exit('set ELEVENLABS_API_KEY (or use --engine edge)')
    text = ' '.join(b[lang].strip() for b in script['beats'])
    body = {'text': text, 'model_id': cfg.get('model', 'eleven_multilingual_v2'),
            'voice_settings': cfg.get('settings', {'stability': 0.45, 'similarity_boost': 0.8, 'style': 0.15, 'speed': cfg.get('speed', 1.05)})}
    if cfg.get('language_code'): body['language_code'] = cfg['language_code']
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{cfg['voice_id']}/with-timestamps?output_format=mp3_44100_128",
                                 data=json.dumps(body).encode(), headers={'xi-api-key': key, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=300) as r: res = json.loads(r.read())
    mp3 = outdir / f'voice_{lang}.mp3'; mp3.write_bytes(base64.b64decode(res['audio_base64']))
    out = outdir / f'voice_{lang}.wav'; to_wav(mp3, out)
    ws = chars_to_words(res.get('normalized_alignment') or res['alignment'])
    return from_words(script, lang, ws, wav_dur(out))

def chars_to_words(al):
    ch, st, en = al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']
    words, cur = [], None
    for c, s, e in zip(ch, st, en):
        if c.isspace():
            if cur: words.append(cur); cur = None
            continue
        if cur is None: cur = {'w': c, 's': s, 'e': e}
        else: cur['w'] += c; cur['e'] = e
    if cur: words.append(cur)
    return [w for w in words if re.search(r'[\w\d]', w['w'])]

def load_words(p):
    d = json.loads(Path(p).read_text())
    if isinstance(d, dict) and 'characters' in d: return chars_to_words(d)
    if isinstance(d, dict) and 'alignment' in d: return chars_to_words(d['alignment'])
    if isinstance(d, dict): d = d.get('words', d)
    out = []
    for w in d:
        out.append({'w': w.get('w') or w.get('word') or w.get('text'), 's': float(w.get('s', w.get('t', w.get('start', 0)))), 'e': float(w.get('e', w.get('end', 0)))})
    return out

def from_words(script, lang, ws, dur):
    """assign timed words to beats in order (by script token counts) -> beats + words"""
    words, beats, j = [], [], 0
    for b in script['beats']:
        toks = tokens(b[lang]); seg = ws[j:j + len(toks)]; j += len(toks)
        if not seg: sys.exit(f'ran out of words at beat {b["key"]}: check the recording matches the script')
        mapped = [{'w': tk, 's': w['s'], 'e': w['e']} for tk, w in zip(toks, seg)]
        for w in mapped: words.append({**w, 'b': b['key'], 's': round(w['s'], 3), 'e': round(w['e'], 3)})
        beats.append({'id': b['key'], 's': round(max(0, seg[0]['s'] - 0.05), 3)})
    beats[0]['s'] = 0
    for i, b in enumerate(beats): b['e'] = beats[i + 1]['s'] if i + 1 < len(beats) else round(dur, 3)
    return beats, words, dur

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('script'); ap.add_argument('--lang', default='en')
    ap.add_argument('--engine'); ap.add_argument('--cfg', help='voice settings key in script.json voices (default = --lang), e.g. en_free'); ap.add_argument('--audio'); ap.add_argument('--words'); ap.add_argument('--tail', type=float, default=0.5)
    a = ap.parse_args()
    sp = Path(a.script); script = json.loads(sp.read_text()); outdir = sp.parent
    cfg = script.get('voices', {}).get(a.cfg or a.lang, {})
    engine = 'file' if a.audio else (a.engine or cfg.get('engine', 'edge'))
    print(f'voice: {engine} / {a.lang}')
    if engine == 'file':
        out = outdir / f'voice_{a.lang}.wav'; to_wav(a.audio, out)
        beats, words, dur = from_words(script, a.lang, load_words(a.words), wav_dur(out))
    elif engine == 'eleven': beats, words, dur = eleven(script, a.lang, cfg, outdir)
    elif engine == 'gemini': beats, words, dur = gemini(script, a.lang, cfg, outdir)
    else: beats, words, dur = edge(script, a.lang, cfg, outdir)
    if engine == 'gemini' and os.environ.get('WHISPER_RETIME') != 'off': words = retime(outdir / f'voice_{a.lang}.wav', beats, words)
    if script.get('tail') is not None and '--tail' not in sys.argv: a.tail = float(script['tail'])   # a held ending after the last word (script.json "tail")
    beats[-1]['e'] = round(dur + a.tail, 3)
    for i, w in enumerate(words):   # a zero-length word (aligner squeezed it) flashes as a 1-frame caption: give it >= 0.25 s, up to the next word
        nxt = words[i + 1]['s'] if i + 1 < len(words) else dur + a.tail
        if w['e'] - w['s'] < 0.25: w['e'] = round(max(w['e'], min(w['s'] + 0.25, nxt)), 3)
    timing = {'lang': a.lang, 'dur': round(dur + a.tail, 3), 'beats': beats, 'words': words}
    (outdir / f'timing_{a.lang}.json').write_text(json.dumps(timing, ensure_ascii=False, indent=0))
    n = len(words); print(f'-> {outdir}/voice_{a.lang}.wav  {dur:.1f}s, {n} words, {n / dur:.2f} words/s, {len(beats)} beats')

if __name__ == '__main__': main()
