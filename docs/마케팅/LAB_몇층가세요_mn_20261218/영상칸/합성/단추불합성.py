"""Flow 영상(카메라 고정, 단추 불은 그대로)에 손끝이 닿는 순간 단추 불을 얹는다.
- 깨끗한 판: 모든 프레임의 화소 중앙값(팔이 잠깐씩만 지나가므로 단추판만 남는다)
- 단추 자리: 깨끗한 판에서 원 찾기(HoughCircles)
- 불빛: 켜진 단추(이미 켜진 것들)의 고리 부분과 꺼진 단추 고리의 평균 차이(숫자가 있는 안쪽 원은 건드리지 않음)
- 가림: 지금 프레임이 깨끗한 판과 크게 다른 곳(팔 · 손)은 불을 얹지 않는다
인자: 입력 mp4, 출력 mp4, 켜짐표 json ({"번호": 프레임, ...}), 이미 켜진 번호 쉼표목록, 확인그림 출력 jpg, [깨끗한 판 나눔 y], [밝기 배수], [바깥 번짐 반지름 배수(기본 2.1)]
"""
import sys, json, subprocess, numpy as np, cv2

src, dst, table_path, lit_now, dbg = sys.argv[1:6]
table = json.load(open(table_path, encoding='utf-8'))
lit_now = [int(x) for x in lit_now.split(',')]

cap = cv2.VideoCapture(src)
fps = cap.get(cv2.CAP_PROP_FPS)
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    frames.append(f)
F = np.stack(frames).astype(np.float32)
H, W = F.shape[1:3]
# 깨끗한 판: 위쪽 단추는 팔이 아래에 있는 끝 프레임들, 아래쪽 단추는 팔이 위에 있는 첫 프레임들에서 딴다
early = np.median(F[:7], axis=0)
late = np.median(F[-12:], axis=0)
split_y = int(sys.argv[6]) if len(sys.argv) > 6 else H // 2
clean = late.copy()
clean[split_y:] = early[split_y:]

# 단추 원 찾기 — 단추판 부분만
gray = cv2.cvtColor(clean.astype(np.uint8), cv2.COLOR_BGR2GRAY)
gray = cv2.GaussianBlur(gray, (5, 5), 1.5)
circles = cv2.HoughCircles(gray, cv2.HOUGH_GRADIENT, dp=1.2, minDist=60, param1=90, param2=30,
                           minRadius=22, maxRadius=48)
circles = [] if circles is None else circles[0]
# 단추판 가로 범위(왼 · 오 두 줄) 안의 원만
cand = [c for c in circles if 300 < c[0] < 560 and 380 < c[1] < 1180]
cand.sort(key=lambda c: (c[1], c[0]))
xs = sorted(c[0] for c in cand)
left_x = np.median([c[0] for c in cand if c[0] < np.median(xs)])
right_x = np.median([c[0] for c in cand if c[0] >= np.median(xs)])
left = sorted([c for c in cand if abs(c[0] - left_x) < 25], key=lambda c: c[1])
right = sorted([c for c in cand if abs(c[0] - right_x) < 25], key=lambda c: c[1])
print('왼 줄', len(left), '오 줄', len(right), 'x', round(left_x), round(right_x))
# 번호 붙이기: 왼 줄 위에서부터 1~8, 오른 줄 9~15 (열림 · 닫힘 단추는 맨 아래라 숫자 줄 수만큼만 쓴다)
pos = {}
for k, c in enumerate(left[:8]):
    pos[k + 1] = (float(c[0]), float(c[1]), float(c[2]))
for k, c in enumerate(right[:7]):
    pos[k + 9] = (float(c[0]), float(c[1]), float(c[2]))
print('찾은 번호', sorted(pos))
R = float(np.median([p[2] for p in pos.values()]))
print('반지름', round(R, 1))

S = int(R * 2.2)  # 패치 반경
yy, xx = np.mgrid[-S:S + 1, -S:S + 1]
rr = np.sqrt(xx ** 2 + yy ** 2)
OUTER = float(sys.argv[8]) if len(sys.argv) > 8 else 2.1  # 바깥 번짐 끝(반지름 배수). 이웃 단추 테두리가 옮겨 붙으면 줄인다(12-19 u2)
ann = np.clip((rr - R * 0.72) / (R * 0.12), 0, 1) * np.clip((R * OUTER - rr) / (R * 0.5), 0, 1)  # 고리 + 바깥 번짐


def patch(img, n):
    x, y, _ = pos[n]
    x, y = int(round(x)), int(round(y))
    return img[y - S:y + S + 1, x - S:x + S + 1]


lit_mean = np.mean([patch(clean, n) for n in lit_now], axis=0)
unlit = [n for n in pos if n not in lit_now]
unlit_mean = np.mean([patch(clean, n) for n in unlit], axis=0)
gain = float(sys.argv[7]) if len(sys.argv) > 7 else 1.0
delta = (lit_mean - unlit_mean) * ann[..., None] * gain

out = F.copy()
for n_str, f_on in table.items():
    n = int(n_str)
    if n not in pos:
        print('번호 못 찾음', n)
        continue
    x, y, _ = pos[n]
    x, y = int(round(x)), int(round(y))
    for t in range(int(f_on), len(F)):
        ramp = min(1.0, (t - int(f_on) + 1) / 2.0)
        cur = F[t, y - S:y + S + 1, x - S:x + S + 1]
        base = clean[y - S:y + S + 1, x - S:x + S + 1]
        diff = np.abs(cur - base).sum(axis=2)
        vis = np.clip(1.0 - (diff - 24) / 30.0, 0, 1)  # 팔 · 손이 가린 곳은 0
        vis = cv2.GaussianBlur(vis.astype(np.float32), (7, 7), 2)
        out[t, y - S:y + S + 1, x - S:x + S + 1] += delta * (vis * ramp)[..., None]

out = np.clip(out, 0, 255).astype(np.uint8)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(fps),
                      '-i', '-', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                      '-vf', 'scale=out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', dst],
                     stdin=subprocess.PIPE)
p.stdin.write(out.tobytes()); p.stdin.close(); p.wait()
# 확인 그림: 깨끗한 판에 찾은 원과 번호
d = clean.astype(np.uint8).copy()
for n, (x, y, r) in pos.items():
    cv2.circle(d, (int(x), int(y)), int(r), (0, 0, 255), 2)
    cv2.putText(d, str(n), (int(x) + int(r), int(y)), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
open(dbg, 'wb').write(cv2.imencode('.jpg', d)[1].tobytes())
print('ok', dst)
