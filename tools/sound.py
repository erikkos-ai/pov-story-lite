#!/usr/bin/env python3
"""sound.py — the whole POV soundtrack made in code (no sample files, nothing to license).

    python3 tools/sound.py STORY/sound_en.json STORY/voice_en.wav STORY/mix_en.wav

sound_<lang>.json is dumped from the page (window.SOUND, via tools/render.mjs --cues):
  steps : [{t, side}]                 your footsteps (from the real walking distance of the camera)
  cues  : [{t, k, pan, dist, len}]    story sounds. k = slam | creak | paper | piano | flicker | thud | whoosh | door
  hr    : [bpm every 0.1 s]           the heart-rate meter -> the heartbeat you hear
  heart : [{t, v}]                    how loud the heartbeat is (0..1)
  bed   : [{t, v}]                    the dark drone bed level (0..1), ducked under every voice line
Rules (from the owner's reviews): no sound on text or cards appearing, no gunshot-like hits, no clicky music.
Scares are made of silence + one real sound, not of loud stingers.
"""
import json, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
R = np.random.default_rng(7)

def env_keys(keys, n, default=0.0):
    t = np.arange(n) / SR
    if not keys: return np.full(n, default)
    ks = sorted(keys, key=lambda k: k['t'])
    return np.interp(t, [k['t'] for k in ks], [k['v'] for k in ks])

def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, a, b, o=2): return sosfilt(butter(o, [a, b], 'band', fs=SR, output='sos'), x)
def noise(n): return R.standard_normal(n)
def db(x): return 10 ** (x / 20)
def exp_env(n, tau): return np.exp(-np.arange(n) / SR / tau)

def ir(sec=1.3, damp=3500, seed=3):
    rg = np.random.default_rng(seed); n = int(sec * SR)
    x = rg.standard_normal(n) * np.exp(-np.arange(n) / SR * 6.5 / sec); x = lp(x, damp)
    x[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR)); return x / np.abs(x).sum() * 6
HALL = ir()

def place(out, x, t, gain=1.0, pan=0.0, dist=0.0, wet=0.25):
    """put mono x into stereo out at time t. dist 0..1: quieter, duller, more reverb"""
    dist = min(max(dist, 0.0), 1.0)
    if dist > 0: x = lp(x, 9000 - 7000 * dist)
    wetx = fftconvolve(x, HALL)[: len(x) + len(HALL)] * (wet + dist * 0.6)
    y = np.zeros(len(wetx)); y[:len(x)] += x * (1 - dist * 0.55); y += wetx
    i = int(t * SR); j = min(len(out), i + len(y)); y = y[: j - i] * gain
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    out[i:j, 0] += y * l * 1.41; out[i:j, 1] += y * r * 1.41

# ---------------- the sounds ----------------
def footstep(side):
    n = int(0.22 * SR); t = np.arange(n) / SR
    thump = np.sin(2 * np.pi * (75 - 35 * t / 0.22) * t) * np.exp(-t / 0.035)
    scuff = bp(noise(n), 900 + R.random() * 500, 4200) * np.exp(-t / 0.04) * 0.5
    grit = hp(noise(n), 3500) * np.exp(-((t - 0.03) / 0.02) ** 2) * 0.15
    return (thump * 0.9 + scuff + grit) * (0.8 + R.random() * 0.35)

def heartbeat():
    n = int(0.5 * SR); t = np.arange(n) / SR
    lub = np.sin(2 * np.pi * 52 * t) * np.exp(-t / 0.05) * (t < 0.2)
    t2 = np.clip(t - 0.26, 0, None); dub = np.sin(2 * np.pi * 64 * t2) * np.exp(-t2 / 0.04) * (t >= 0.26) * 0.7
    return lp(lub + dub, 180, 4) * 1.6

def slam():
    n = int(1.4 * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for f, a, d in [(182, 1, 0.45), (417, 0.8, 0.35), (689, 0.6, 0.3), (1121, 0.45, 0.22), (1733, 0.35, 0.15), (2470, 0.25, 0.1)]:
        x += a * np.sin(2 * np.pi * f * t * (1 + 0.002 * np.sin(2 * np.pi * 6 * t))) * np.exp(-t / d)
    x += bp(noise(n), 300, 5000) * np.exp(-t / 0.03) * 2.2
    x += np.sin(2 * np.pi * 60 * t) * np.exp(-t / 0.08) * 1.5
    return x * 0.6

def creak(length=1.4):
    n = int(length * SR); t = np.arange(n) / SR
    rate = 55 + 40 * np.sin(2 * np.pi * 0.7 * t + 1) + 20 * np.sin(2 * np.pi * 2.3 * t)   # stick-slip rate wobbles
    ph = np.cumsum(rate / SR); pulses = (np.diff(np.floor(ph), prepend=0) > 0).astype(float)
    pulses *= 0.6 + 0.4 * R.random(n)
    x = bp(pulses, 380, 900, 2) * 2 + bp(pulses, 1400, 2600, 2)
    e = np.minimum(1, t / 0.15) * np.minimum(1, (length - t) / 0.3) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.9 * t) ** 2)
    return x * e * 3

def paper():
    n = int(0.45 * SR); x = np.zeros(n)
    for k in range(7):
        i = int(R.random() * n * 0.8); m = int(0.03 * SR)
        x[i:i + m] += hp(noise(m), 2500) * np.exp(-np.arange(m) / SR / 0.008) * (0.4 + R.random())
    return x * 0.5

def piano(f0=110.0, length=4.5):
    n = int(length * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for k in range(1, 12):
        fk = f0 * k * np.sqrt(1 + 0.0004 * k * k)              # string stiffness: slightly sharp partials
        x += (0.9 / k ** 1.1) * np.sin(2 * np.pi * fk * t + k) * np.exp(-t / (2.6 / (1 + 0.35 * k)))
    x += bp(noise(n), 800, 4000) * np.exp(-t / 0.01) * 0.3     # the hammer
    x *= np.minimum(1, t / 0.004)
    return x * 0.5

def flicker():
    n = int(0.35 * SR); t = np.arange(n) / SR
    buzz = (np.sign(np.sin(2 * np.pi * 120 * t)) * 0.3 + bp(noise(n), 2000, 6000) * 0.5) * (np.sin(2 * np.pi * 23 * t) > 0.2)
    click = np.zeros(n); click[:int(0.004 * SR)] = noise(int(0.004 * SR))
    return (lp(buzz, 7000) * np.exp(-t / 0.12) * 0.35 + click * 0.5)

def thud():
    n = int(0.6 * SR); t = np.arange(n) / SR
    return np.sin(2 * np.pi * (60 - 25 * t) * t) * np.exp(-t / 0.12) * 1.2 + lp(noise(n), 400) * np.exp(-t / 0.05) * 0.6

def whoosh(length=0.6):
    n = int(length * SR); t = np.arange(n) / SR
    return bp(noise(n), 400, 2500) * np.sin(np.pi * t / length) ** 2 * 0.4

def door(length=2.0): return creak(length) * 0.8 + np.concatenate([thud() * 0.5, np.zeros(max(0, int(length * SR) - int(0.6 * SR)))])[: int(length * SR)]

SOUNDS = {'slam': lambda c: slam(), 'creak': lambda c: creak(c.get('len', 1.4)), 'paper': lambda c: paper(), 'piano': lambda c: piano(c.get('f', 110.0)),
          'flicker': lambda c: flicker(), 'thud': lambda c: thud(), 'whoosh': lambda c: whoosh(c.get('len', 0.6)), 'door': lambda c: door(c.get('len', 2.0))}

def bed(n, level):
    """a dark, slowly moving drone: two detuned lows, a cold air layer and a far, thin high tone"""
    t = np.arange(n) / SR
    low = np.sin(2 * np.pi * 55 * t) + 0.8 * np.sin(2 * np.pi * 55.7 * t + 1) + 0.35 * np.sin(2 * np.pi * 82.5 * t * (1 + 0.003 * np.sin(2 * np.pi * 0.05 * t)))
    air = lp(hp(noise(n), 200), 1200) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * t) ** 2) * 0.6
    high = np.sin(2 * np.pi * 1318 * t + 3 * np.sin(2 * np.pi * 0.3 * t)) * 0.025 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.11 * t))
    x = lp(low, 220) * 0.5 + air * 0.35 + high
    return x * level

def room(n):
    t = np.arange(n) / SR; b = np.cumsum(noise(n)); b = hp(b - b.mean(), 20); b /= np.abs(b).max() + 1e-9
    return lp(b, 300) * 0.5 + bp(noise(n), 60, 120) * 0.05

def main(snd_path, voice_path, out_path):
    S = json.load(open(snd_path)); snd = S.get('sound') or S
    with wave.open(voice_path) as w: v = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768; vsr = w.getframerate()
    if vsr != SR: v = np.interp(np.arange(int(len(v) * SR / vsr)) / SR, np.arange(len(v)) / vsr, v)
    dur = max(S.get('dur', 0), len(v) / SR) + 0.5; n = int(dur * SR)
    out = np.zeros((n, 2))
    # voice envelope -> ducking
    ve = np.abs(v); k = int(0.25 * SR); ve = np.convolve(ve, np.ones(k) / k, 'same'); ve = np.pad(ve, (0, max(0, n - len(ve))))[:n]
    duck = 1 - 0.55 * np.clip(ve / (ve.max() * 0.25 + 1e-9), 0, 1)
    # ambience + bed
    amb = room(n) * db(-30); out[:, 0] += amb; out[:, 1] += amb * 0.95
    bl = env_keys(snd.get('bed'), n, 0.5) * duck
    bd = bed(n, bl) * db(-18); out[:, 0] += bd; out[:, 1] += np.roll(bd, 220)
    # footsteps
    for s in snd.get('steps', []): place(out, footstep(s.get('side', 0)), s['t'], db(-17), pan=-0.15 if s.get('side') else 0.15, wet=0.35)
    # heartbeat follows the meter
    hr = snd.get('hr', []); hv = env_keys(snd.get('heart'), n, 0.3)
    if hr:
        t = 0.3; hb = heartbeat()
        while t < dur - 0.6:
            bpm = hr[min(len(hr) - 1, int(t * 10))]; g = hv[min(n - 1, int(t * SR))]
            if g > 0.02: place(out, hb, t, db(-15) * g, wet=0.05)
            t += 60.0 / max(50, bpm)
    # story sounds
    for c in snd.get('cues', []):
        f = SOUNDS.get(c['k'])
        if f: place(out, f(c), c['t'], db(c.get('db', -8)), pan=c.get('pan', 0), dist=c.get('dist', 0), wet=c.get('wet', 0.25))
    # voice on top, centred, a touch of room so it sits in the space
    vv = np.pad(v, (0, max(0, n - len(v))))[:n]
    vr = fftconvolve(vv, ir(0.5, 4000, 9))[:n] * 0.08
    out[:, 0] += vv + vr; out[:, 1] += vv + vr
    out /= max(1.0, np.abs(out).max() / 0.95)
    with wave.open(out_path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes())
    print('mix ->', out_path, f'{dur:.1f}s')

if __name__ == '__main__': main(*sys.argv[1:4])
