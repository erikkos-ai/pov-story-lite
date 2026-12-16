#!/usr/bin/env python3
"""beatsheet.py STORY_DIR [LANG] [--at 0.5] [--w 360]  ->  STORY_DIR/judge_sheet.png
One still from every beat (at fraction --at of the beat), labelled, in one contact sheet. Use it after every change
to SEE the whole episode in one picture before rendering the video."""
import json, subprocess, sys, os, argparse
ap = argparse.ArgumentParser(); ap.add_argument('story'); ap.add_argument('lang', nargs='?', default='en'); ap.add_argument('--at', type=float, default=0.5); ap.add_argument('--w', type=int, default=360); ap.add_argument('--times')
a = ap.parse_args(); here = os.path.dirname(os.path.abspath(__file__)); D = a.story
tm = json.load(open(f'{D}/timing_{a.lang}.json'))
shots = [(float(x), f'{float(x):.1f}s') for x in a.times.split(',')] if a.times else [(b['s'] + (b['e'] - b['s']) * a.at, b['id']) for b in tm['beats']]
os.makedirs(f'{D}/_sheet', exist_ok=True); files = []
for i, (t, lab) in enumerate(shots):
    f = f'{D}/_sheet/{i:02d}.png'
    subprocess.run(['node', f'{here}/render.mjs', f'{D}/index.html', f, f'--still={t:.3f}', f'--w={a.w}', f'--h={a.w * 16 // 9}', f'--lang={a.lang}'], check=True, capture_output=True)
    lf = f'{D}/_sheet/{i:02d}l.png'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-vf', f"drawbox=y=ih-34:h=34:w=iw:color=black@0.7:t=fill,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='{lab} {t:.1f}':fontcolor=white:fontsize=20:x=8:y=h-27", lf], check=True)
    files.append(lf)
cols = min(7, len(files)); rows = (len(files) + cols - 1) // cols
args = sum([['-i', f] for f in files], [])
lay = '|'.join(f'{(i % cols)}*w0_{(i // cols)}*h0'.replace('*w0', f'*{a.w}').replace('*h0', f'*{a.w * 16 // 9}') for i in range(len(files)))
lay = '|'.join(f'{(i % cols) * a.w}_{(i // cols) * (a.w * 16 // 9)}' for i in range(len(files)))
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *args, '-filter_complex', f'xstack=inputs={len(files)}:layout={lay}:fill=black', f'{D}/judge_sheet.png'], check=True)
print(f'{D}/judge_sheet.png')
