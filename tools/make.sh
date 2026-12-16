#!/bin/bash
# make.sh STORY_DIR [LANG] [WORKERS] [W]  ->  STORY_DIR/out_LANG.mp4
# voice (if missing) -> sound cues -> picture (frame-exact) -> sound mix -> final mp4 at -14 LUFS, length-checked
set -e
cd "$(dirname "$0")/.."
D=${1:?story dir}; L=${2:-en}; WK=${3:-3}; WD=${4:-1080}; HD=$((WD * 16 / 9))
{ [ -f "$D/timing_$L.json" ] && [ -f "$D/voice_$L.wav" ]; } || python3 tools/voice.py "$D/script.json" --lang "$L"
node tools/render.mjs "$D/index.html" "$D/sound_$L.json" --cues --lang="$L"
node tools/render.mjs "$D/index.html" "$D/silent_$L.mp4" --lang="$L" --workers="$WK" --w="$WD" --h="$HD"
uv run -q --with numpy --with scipy python3 tools/sound.py "$D/sound_$L.json" "$D/voice_$L.wav" "$D/mix_$L.wav"
FADE_ST=$(python3 -c "import json;print(max(0, json.load(open('$D/timing_$L.json'))['dur'] - 0.6))")
ffmpeg -y -loglevel error -i "$D/silent_$L.mp4" -i "$D/mix_$L.wav" -map 0:v -map 1:a -c:v copy -af loudnorm=I=-14:TP=-1:LRA=11,afade=t=out:st=$FADE_ST:d=0.6 -c:a aac -b:a 192k -ar 44100 -shortest -movflags +faststart "$D/out_$L.mp4"
python3 - "$D/out_$L.mp4" "$D/timing_$L.json" <<'PY'
import json, subprocess, sys
got = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', sys.argv[1]], capture_output=True, text=True).stdout)
want = json.load(open(sys.argv[2]))['dur']
if abs(got - want) > 0.5: sys.exit(f'ERROR: {sys.argv[1]} is {got:.1f}s but the timeline is {want:.1f}s')
print(f'length ok: {got:.1f}s')
PY
echo "done -> $D/out_$L.mp4"
