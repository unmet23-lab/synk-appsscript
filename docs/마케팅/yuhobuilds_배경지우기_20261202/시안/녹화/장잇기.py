# 녹화 장(frames/ · frames.json의 찍은 시각)을 실제 시간대로 이어 30fps 영상 조각으로 — 잘라 낼 자리(1080×1920 장 기준 px)를 준다(12-01).
#   python -I -X utf8 장잇기.py <녹화 폴더> <나갈 mp4> <처음 장> <끝 장> <x> <y> <w> <h>
import json, subprocess, sys, pathlib, tempfile
R, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
a, b, x, y, w, h = map(int, sys.argv[3:9])
fr = json.loads((R / 'frames.json').read_text(encoding='utf-8'))
lines = []
for i in range(a, b + 1):
    d = (fr[i + 1]['t'] - fr[i]['t']) if i + 1 < len(fr) else 0.1
    lines.append(f"file '{(R / 'frames' / fr[i]['f']).resolve().as_posix()}'\nduration {max(d, 0.034):.3f}")
lines.append(f"file '{(R / 'frames' / fr[b]['f']).resolve().as_posix()}'")
with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, encoding='utf-8') as f:
    f.write('\n'.join(lines)); lst = f.name
OUT.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-vf', f'crop={w}:{h}:{x}:{y},fps=30,format=yuv420p',
                '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', str(OUT)], check=True)
dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(OUT)], capture_output=True, text=True).stdout.strip()
print(OUT.name, f'{a}~{b}', f'{fr[a]["t"]}~{fr[b]["t"]}초', '→', dur)
