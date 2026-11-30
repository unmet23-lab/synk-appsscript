# rec_hd.cjs가 받은 화면 전송 장(frames/ · frames.json의 시각)을 초당 30장 영상으로 잇는다.
# 화면이 안 바뀐 동안은 전송 장이 오지 않으니, 30분의 1초마다 그 시각까지 온 마지막 장을 다시 쓴다(실제 화면 그대로 · 늘이거나 꾸미지 않는다).
#   python -X utf8 장잇기.py <rec 폴더> <시작초> <끝초> <나갈.mp4> [--빠르게 <배수>] [--자르기 x,y,w,h]
#   --빠르게 4 → 그 구간을 4배 빠르게(기다림 빨리 감기). --자르기는 1080×1920 장 기준 px.
#   --장번호 → 시작 · 끝을 장 번호로 읽고 장마다 영상 한 장(rec_step.cjs의 막대 · 돌리기처럼 걸음마다 찍은 구간). --간격 2면 두 장에 하나.
import json, subprocess, sys, argparse
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('rec'); ap.add_argument('a', type=float); ap.add_argument('b', type=float); ap.add_argument('out')
ap.add_argument('--빠르게', type=float, default=1.0); ap.add_argument('--자르기', default='')
ap.add_argument('--fps', type=int, default=30)
ap.add_argument('--장번호', action='store_true'); ap.add_argument('--간격', type=int, default=1)
o = ap.parse_args()
rec = Path(o.rec).resolve()
frames = json.loads((rec / 'frames.json').read_text(encoding='utf-8'))
frames.sort(key=lambda x: x['t'])
if o.장번호:
    lst = [frames[i]['f'] for i in range(int(o.a), int(o.b) + 1, o.간격)]
    n = len(lst)
else:
    n = int(round((o.b - o.a) / o.빠르게 * o.fps))
    lst = []
    j = 0
    for k in range(n):
        t = o.a + k / o.fps * o.빠르게
        while j + 1 < len(frames) and frames[j + 1]['t'] <= t:
            j += 1
        lst.append(frames[j]['f'])
# ffmpeg concat 목록(장마다 1/fps초)
txt = rec / f'_잇기_{Path(o.out).stem}.txt'
with open(txt, 'w', encoding='utf-8') as f:
    for name in lst:
        f.write(f"file '{(rec / 'frames' / name).as_posix()}'\nduration {1 / o.fps:.6f}\n")
    f.write(f"file '{(rec / 'frames' / lst[-1]).as_posix()}'\n")
vf = [f'fps={o.fps}']
if o.자르기:
    x, y, w, h = [int(v) for v in o.자르기.split(',')]
    vf.insert(0, f'crop={w}:{h}:{x}:{y}')
vf.append('scale=trunc(iw/2)*2:trunc(ih/2)*2')
Path(o.out).parent.mkdir(parents=True, exist_ok=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(txt), '-vf', ','.join(vf),
                '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-an', o.out], check=True)
print(json.dumps({'out': o.out, '장': n, '다른장': len(set(lst)), '구간': [o.a, o.b], '빠르게': o.빠르게}, ensure_ascii=False))
