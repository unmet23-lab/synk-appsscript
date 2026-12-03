# 녹화 장(frames/ · frames.json의 찍은 시각)을 실제 시간대로 이어 30fps 영상 조각으로 — Y100 장잇기.py에 「첫 장 머묾」을 더한 판(12-03 Y103).
#   python -I -X utf8 장잇기.py <녹화 폴더> <나갈 mp4> <처음 장> <끝 장> <x> <y> <w> <h> [첫 장 머묾 초]
# 첫 장(파일을 고르기 전)과 다음 장 사이에는 녹화 스크립트가 자리를 재느라 쉰 틈이 있어, 첫 장은 머묾 초만큼만 둔다.
import json, subprocess, sys, pathlib, tempfile
R, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
a, b, x, y, w, h = map(int, sys.argv[3:9])
hold = float(sys.argv[9]) if len(sys.argv) > 9 else None
fr = json.loads((R / 'frames.json').read_text(encoding='utf-8'))
lines = []
for i in range(a, b + 1):
    d = (fr[i + 1]['t'] - fr[i]['t']) if i + 1 < len(fr) else 0.1
    if i == a and hold is not None: d = hold
    lines.append(f"file '{(R / 'frames' / fr[i]['f']).resolve().as_posix()}'\nduration {max(d, 0.034):.3f}")
lines.append(f"file '{(R / 'frames' / fr[b]['f']).resolve().as_posix()}'")
with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, encoding='utf-8') as f:
    f.write('\n'.join(lines)); lst = f.name
OUT.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-vf', f'crop={w}:{h}:{x}:{y},fps=30,format=yuv420p',
                '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', str(OUT)], check=True)
dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(OUT)], capture_output=True, text=True).stdout.strip()
print(OUT.name, f'{a}~{b}', f'{fr[a]["t"]}~{fr[b]["t"]}초', '→', dur)
