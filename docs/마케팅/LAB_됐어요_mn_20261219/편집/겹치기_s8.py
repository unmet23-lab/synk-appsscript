# 9칸(s8_b)에서 쓸 토막을 한 파일로 만든다. 크레딧을 더 쓰지 않고 받은 판의 깨끗한 구간만 쓰는 방법이다.
#   앞 1.0초(24장)  받은 판 그대로 — 점원이 영수증을 들고 고개를 갸웃한다
#   뒤 22장         계산대 선에서 위아래로 겹친다. 위(점원)는 고개를 들고 영수증을 거두는 1.67~2.54초,
#                   아래(몽글 · 봉투 · 바닥)는 눈이 둘로 깨끗한 2.0~2.88초
# 받은 판은 1.0~1.95초에 몽글이 돌면서 눈이 셋으로 보여, 그 구간의 아래쪽은 쓰지 않는다. 카메라가 고정이라 선이 보이지 않는다.
# 쓰기: python -X utf8 겹치기_s8.py <받은 판(720p나 4K)> <나올 영상>
import json, subprocess, sys
import numpy as np

src, out = sys.argv[1], sys.argv[2]
SEAM, SOFT = 0.5838, 0.0013       # 겹치는 선(높이 비율)과 번짐 반폭 — 점원 손과 몽글 정수리 사이의 계산대 앞면
APPLY = list(range(0, 24))
PAIRS = [(40 + i, 48 + i) for i in range(22)]  # (점원 장, 몽글 장)

r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', src],
                   capture_output=True, text=True, encoding='utf-8')
s = json.loads(r.stdout)['streams'][0]
W, H, RATE = s['width'], s['height'], s['r_frame_rate']
N = W * H * 3
need = max(max(a, b) for a, b in PAIRS)
keep = {}
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-fps_mode', 'passthrough', '-'], stdout=subprocess.PIPE)
e = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', RATE, '-i', '-',
                      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '10',
                      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
y = (np.arange(H) + 0.5) / H
m = np.clip((y - (SEAM - SOFT)) / (2 * SOFT), 0, 1).astype(np.float32)[:, None, None]  # 0이면 위(점원), 1이면 아래(몽글)
i, todo = 0, list(PAIRS)
while True:
    b = p.stdout.read(N)
    if len(b) < N:
        break
    if i in APPLY:
        e.stdin.write(b)
    elif any(i in q for q in todo):
        keep[i] = np.frombuffer(b, np.uint8).reshape(H, W, 3)
    while todo and todo[0][0] in keep and todo[0][1] in keep:
        a, c = todo.pop(0)
        e.stdin.write((keep[a] * (1 - m) + keep[c] * m + 0.5).astype(np.uint8).tobytes())
        for k in [k for k in keep if all(k not in q for q in todo)]:
            del keep[k]
    i += 1
p.stdout.close(); p.wait(); e.stdin.close(); e.wait()
if todo:
    sys.exit(f'장이 모자라 {len(todo)}장을 못 만들었다(받은 판 {i}장, 마지막으로 필요한 장 {need})')
print(out, f'{W}x{H}', len(APPLY) + len(PAIRS), '장')
