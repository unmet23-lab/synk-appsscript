"""편조립.py를 칸 경계에서 나눠 동시에 돌리고 이어 붙인다 — 전체 한 벌이 1~2분에 나온다.
python -X utf8 나눠조립.py [--원본720] [--출력 mp4] [--칸 h1,x,…](그 칸이 든 토막만 다시 내고 나머지는 앞서 낸 토막을 쓴다)
"""
import argparse, os, pathlib, subprocess, sys
여기 = pathlib.Path(__file__).resolve().parent
ROOT = 여기.parents[1]
FPS = 24
# 토막 경계(프레임) — 편조립.py의 컷 시각과 같은 자리
토막 = {'p1': (0, 62), 'p2': (62, 104), 'p3': (104, 147), 'mb': (147, 229), 'h1': (229, 290), 'nh2': (290, 356), 'x': (356, 390), 't': (390, 447), 'c': (447, 534)}
ap = argparse.ArgumentParser()
ap.add_argument('--원본720', action='store_true')
ap.add_argument('--출력', default=str(ROOT / 'remotion/public/vid/film.mp4'))
ap.add_argument('--칸', default='')
ap.add_argument('--동시', type=int, default=5)
a = ap.parse_args()
방 = pathlib.Path(os.environ['TEMP']) / '층노래' / ('토막720' if a.원본720 else '토막')
방.mkdir(parents=True, exist_ok=True)
고를 = [k for k in 토막 if not a.칸 or k in a.칸.split(',') or not (방 / f'{k}.mp4').exists()]
기본 = [sys.executable, '-X', 'utf8', str(여기 / '편조립.py')] + (['--원본720'] if a.원본720 else [])
일 = [('자리', 기본 + ['--자리만'])] + [(k, 기본 + ['--구간', f'{토막[k][0] / FPS:.6f}', f'{토막[k][1] / FPS:.6f}', '--출력', str(방 / f'{k}.mp4')]) for k in 고를]
돌는 = []
나쁨 = []
while 일 or 돌는:
    while 일 and len(돌는) < a.동시:
        k, cmd = 일.pop(0)
        돌는.append((k, subprocess.Popen(cmd, stdout=open(방 / f'{k}.log', 'w', encoding='utf-8'), stderr=subprocess.STDOUT)))
    k, p = 돌는.pop(0)
    if p.wait():
        나쁨.append(k)
    print(k, 'X' if k in 나쁨 else 'ok', flush=True)
if 나쁨:
    for k in 나쁨:
        print(k, (방 / f'{k}.log').read_text(encoding='utf-8')[-900:])
    raise SystemExit(1)
목록 = 방 / '목록.txt'
목록.write_text(''.join(f"file '{(방 / f'{k}.mp4').as_posix()}'\n" for k in 토막), encoding='utf-8')
pathlib.Path(a.출력).parent.mkdir(parents=True, exist_ok=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(목록), '-c', 'copy', a.출력], check=True)
n = subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', a.출력], capture_output=True, text=True).stdout.strip()
print('ok', a.출력, n, '프레임')
assert n == '534', n
