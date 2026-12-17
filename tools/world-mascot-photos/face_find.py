# 12-17 표정 판마다 얼굴(눈) 자리를 찾는다: 큰 표정 변화(잔잔감음·놀람·기쁨·민망)의 차이 덩어리를 합쳐 그 둘레를 타원으로 잡는다.
# 사용: python face_find.py <판 이름>... → 판마다 --face=cx,cy,rx,ry(칸 비율) 한 줄
import os, sys, json
import numpy as np, cv2
ROOT = os.path.dirname(os.path.abspath(__file__))

def gutters(profile, n, length):
    cuts = [0]
    for k in range(1, n):
        guess = int(length * k / n)
        lo, hi = guess - length // (n * 4), guess + length // (n * 4)
        seg = profile[lo:hi]
        white = np.where(seg > .9)[0]
        if len(white):
            runs, start = [], white[0]
            for a, b in zip(white, white[1:]):
                if b != a + 1:
                    runs.append((start, a)); start = b
            runs.append((start, white[-1]))
            s, e = max(runs, key=lambda r: r[1] - r[0])
            cuts.append((lo + s, lo + e))
        else:
            cuts.append((guess - 1, guess + 1))
    cuts.append(length)
    spans = []
    for k in range(n):
        a = 0 if k == 0 else cuts[k][1] + 1
        b = length if k == n - 1 else cuts[k + 1][0]
        spans.append((a, b))
    return spans

def cells_of(name, cols=3, rows=2):
    board = cv2.imdecode(np.fromfile(os.path.join(ROOT, 'boards', name + '.png'), np.uint8), cv2.IMREAD_COLOR)
    H, W = board.shape[:2]
    gray = cv2.cvtColor(board, cv2.COLOR_BGR2GRAY)
    xs, ys = gutters((gray >= 235).mean(axis=0), cols, W), gutters((gray >= 235).mean(axis=1), rows, H)
    cells = []
    for r in range(rows):
        for c in range(cols):
            (x0, x1), (y0, y1) = xs[c], ys[r]
            cells.append(board[y0:y1, x0:x1][2:-2, 2:-2])
    h = min(c.shape[0] for c in cells); w = min(c.shape[1] for c in cells)
    return [cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA) if c.shape[:2] != (h, w) else c for c in cells], w, h

out = {}
for name in sys.argv[1:]:
    cells, w, h = cells_of(name)
    base = cells[0]
    g0 = cv2.cvtColor(base, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    union = np.zeros((h, w), np.uint8)
    for i in (1, 2, 3, 5):  # 잔잔감음 · 놀람 · 기쁨 · 민망: 눈이 크게 바뀌는 칸
        g1 = cv2.cvtColor(cells[i], cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
        warp = np.eye(2, 3, dtype=np.float32)
        try:
            _, warp = cv2.findTransformECC(cv2.GaussianBlur(g0, (0, 0), 2), cv2.GaussianBlur(g1, (0, 0), 2), warp,
                                           cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
        except cv2.error:
            pass
        aligned = cv2.warpAffine(cells[i], warp, (w, h), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
        d = cv2.absdiff(cv2.GaussianBlur(aligned, (0, 0), 3), cv2.GaussianBlur(base, (0, 0), 3)).astype(np.float32).max(axis=2)
        m = (d > 40).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
        if n > 1:
            k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            # 가장 큰 덩어리와 그 근처(눈 두 개)
            cx, cy = stats[k, cv2.CC_STAT_LEFT] + stats[k, cv2.CC_STAT_WIDTH] / 2, stats[k, cv2.CC_STAT_TOP] + stats[k, cv2.CC_STAT_HEIGHT] / 2
            for j in range(1, n):
                sx = stats[j, cv2.CC_STAT_LEFT] + stats[j, cv2.CC_STAT_WIDTH] / 2; sy = stats[j, cv2.CC_STAT_TOP] + stats[j, cv2.CC_STAT_HEIGHT] / 2
                if stats[j, cv2.CC_STAT_AREA] >= w * h * 0.0008 and abs(sx - cx) < w * .3 and abs(sy - cy) < h * .15:
                    union[lab == j] = 1
    ys, xs = np.where(union > 0)
    if not len(xs):
        print(name, '찾지 못함'); continue
    x0, x1, y0, y1 = np.percentile(xs, 2), np.percentile(xs, 98), np.percentile(ys, 2), np.percentile(ys, 98)
    cx, cy = (x0 + x1) / 2 / w, (y0 + y1) / 2 / h
    rx, ry = max(.06, (x1 - x0) / 2 / w * 1.25 + .02), max(.045, (y1 - y0) / 2 / h * 1.35 + .02)
    out[name] = [round(cx, 3), round(cy, 3), round(rx, 3), round(ry, 3)]
    print(name, '--face=%s' % ','.join(str(v) for v in out[name]))
json.dump(out, open(os.path.join(ROOT, 'faces.json'), 'w'), indent=1)
