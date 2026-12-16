---
name: pov-story-lite
description: (Free starter version) Make 30-50 s vertical 3D "POV" story Shorts where the viewer IS the main character - first-person camera with your own hands and a flashlight, cartoon friends who talk to you with lip-sync, a heart-rate/flashlight HUD, speaker-coloured captions and a "Comment 1 or 2" choice at the end. Free voice (edge-tts), sound made in code, three.js rendered frame-exact with Playwright + ffmpeg. Use when someone wants a POV Short, a choose-your-fate story, or says "use the POV story skill".
---

# POV Story (free starter)

This is the free starter version. The full skill (studio voices per character, more cast, face/hand test sheets,
the judge and every update) is in the AI Creator Engine community: erikkos.com

`SKILL` = this folder. Read `references/FORMAT.md` first. Example: `stories/the-dare/`.

## 0. Setup (first time only)
```bash
cd SKILL && npm install && npx playwright install chromium && pip install edge-tts
```
Also needs `ffmpeg` and `uv` (Mac: `brew install ffmpeg uv`; Windows: `winget install ffmpeg astral-sh.uv`).
Test: `bash tools/make.sh stories/the-dare en 3 540` -> `stories/the-dare/out_en.mp4`.

## 1. Script
Copy `stories/the-dare/` to `stories/<name>/`. Edit `script.json`:
- `cast`: each speaker + caption colour. `nar` = narrator talking to YOU ("you", second person).
- `beats`: spoken `{"key","who","en"}` or silent `{"key","hold": seconds}` for actions (a slam, a walk, a reach).
- Shape: friend's scary line in your face (0-2 s) -> the scare -> ONE narrator context line -> explore -> find an
  object -> twist -> things get worse -> a friend says two options -> "Comment 1 or 2". 90-130 words.

## 2. Voice
`python3 tools/voice.py stories/<name>/script.json --lang en` -> `voice_en.wav` + `timing_en.json` (word times).

## 3. Story (story.js)
Keep the-dare's structure and change the tracks. Time everything from the voice: `t.<beat>.on('word')`.
- `you.setTracks({path, look, hands})`: where you stand, where you look (yaw, pitch; `over: 1.4` = startled whip),
  what each hand does (grips: relaxed grip hold point open fist pinch claw).
- `makePerson(CAST.jess)` + `setTracks({path, pose, face, look, words})`: friends who walk, act and lip-sync.
- `school()` = the world (lockers that open, doors, EXIT corridor, music room). `window.SOUND` = sound cues.
- Faces lit and in frame when talking; nobody between you and what you look at; your hands always busy.
- A found object is added to your hand (`you.H.L.g.add(...)`) when grabbed, never floating on its own track. The
  flashlight lies across the fist (see the-dare). If a line says "open" or names a place, SHOW it: doors wide, inside
  lit, the thing you grab at the front where your hand can reach. A photo of the friends shows their faces.

## 4. Render
- Still: `node tools/render.mjs stories/<name>/index.html out.png --still=10 --w=540 --h=960 --lang=en`
- Sheet: `python3 tools/beatsheet.py stories/<name> en --w 300`
- Film: `bash tools/make.sh stories/<name> en 4 1080`. Check length with ffprobe and look at the last 2 s.
