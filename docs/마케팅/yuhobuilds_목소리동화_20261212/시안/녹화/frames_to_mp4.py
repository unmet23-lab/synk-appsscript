# 화면 송출 프레임(frames/*.jpg + frames.json의 시각)을 30fps 고정 영상으로 잇는다 — python -X utf8 frames_to_mp4.py <녹화 폴더> <나갈.mp4>
# 프레임마다 다음 프레임 시각까지 그대로 둔다(화면이 안 바뀌면 크롬이 프레임을 보내지 않는다). 시각 0은 events.json의 기준(t0)과 같다.
import json, subprocess, sys
from pathlib import Path
d = Path(sys.argv[1]); out = sys.argv[2]
fr = json.loads((d / 'frames.json').read_text(encoding='utf8'))
ev = json.loads((d / 'events.json').read_text(encoding='utf8'))
end = max(e['t'] for e in ev) + 0.5
lines = []
for i, f in enumerate(fr):
    nxt = fr[i + 1]['t'] if i + 1 < len(fr) else end
    if i == 0 and f['t'] > 0:
        lines.append(f"file 'frames/{f['file']}'\nduration {f['t']:.3f}")
    lines.append(f"file 'frames/{f['file']}'\nduration {max(0.001, nxt - f['t']):.3f}")
lines.append(f"file 'frames/{fr[-1]['file']}'")
(d / 'frames.txt').write_text('\n'.join(lines) + '\n', encoding='utf8')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(d / 'frames.txt'), '-vf', 'scale=1080:1920:flags=lanczos,fps=30', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', out], check=True)
print(len(fr), 'frames →', out)
