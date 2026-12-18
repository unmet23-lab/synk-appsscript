"""손바닥이 단추판을 쓸어내리는 Flow 영상에서 단추마다 손이 처음 덮는 프레임을 재어 켜짐표를 만든다.
단추불합성.py와 같은 방법으로 깨끗한 판(손이 빠진 끝 프레임들의 중앙값)에서 단추 원을 찾고,
단추 고리 안쪽이 깨끗한 판과 크게 달라지는 첫 프레임(손이 덮은 순간)을 그 단추가 눌린 프레임으로 본다.
인자: 입력 mp4, 출력 켜짐표 json, 이미 켜진 번호 쉼표목록, [끝 몇 프레임을 깨끗한 판으로 쓸지(기본 12)]
"""
import sys, json, numpy as np, cv2

src, dst, lit_now = sys.argv[1:4]
tail = int(sys.argv[4]) if len(sys.argv) > 4 else 12
lit_now = [int(x) for x in lit_now.split(',')]

cap = cv2.VideoCapture(src)
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    frames.append(f)
F = np.stack(frames).astype(np.float32)
clean = np.median(F[-tail:], axis=0)

gray = cv2.GaussianBlur(cv2.cvtColor(clean.astype(np.uint8), cv2.COLOR_BGR2GRAY), (5, 5), 1.5)
circles = cv2.HoughCircles(gray, cv2.HOUGH_GRADIENT, dp=1.2, minDist=60, param1=90, param2=30, minRadius=22, maxRadius=48)
circles = [] if circles is None else circles[0]
cand = [c for c in circles if 300 < c[0] < 560 and 380 < c[1] < 1180]
xs = sorted(c[0] for c in cand)
left_x = np.median([c[0] for c in cand if c[0] < np.median(xs)])
right_x = np.median([c[0] for c in cand if c[0] >= np.median(xs)])
left = sorted([c for c in cand if abs(c[0] - left_x) < 25], key=lambda c: c[1])
right = sorted([c for c in cand if abs(c[0] - right_x) < 25], key=lambda c: c[1])
pos = {k + 1: c for k, c in enumerate(left[:8])}
pos.update({k + 9: c for k, c in enumerate(right[:7])})
print('찾은 번호', sorted(pos))

table = {}
for n, (x, y, r) in pos.items():
    if n in lit_now:
        continue
    x, y, r = int(x), int(y), int(r * 0.8)
    ref = clean[y - r:y + r, x - r:x + r]
    d = [float(np.abs(F[t, y - r:y + r, x - r:x + r] - ref).mean()) for t in range(len(F))]
    hit = [t for t, v in enumerate(d) if v > 28]
    if not hit:
        print('손이 안 덮음', n)
        continue
    table[str(n)] = hit[0]
    print(n, '덮임', hit[0], '~', hit[-1])
json.dump(dict(sorted(table.items(), key=lambda kv: kv[1])), open(dst, 'w', encoding='utf-8'), ensure_ascii=False)
print('ok', dst)
