# 자는 노야 뒤에 깔 검은 자리: 되풀이 영상의 모든 장에서 늘 몸이 덮는 곳만 모은다. 그 위에 영상을 밝은 쪽만 겹치면 숨 쉬는 테두리까지 살아난다
# python shade.py <나갈 webp> <너비> <그림이나 폴더…>
import sys, os, glob, numpy as np, cv2
from PIL import Image
out, w = sys.argv[1], int(sys.argv[2]); PAD = .35; F = []   # PAD: 왼쪽으로 그늘이 번질 자리(너비의 몫)
for a in sys.argv[3:]: F += sorted(glob.glob(a + '/*.jpg')) if os.path.isdir(a) else [a]
F = F[::max(1, len(F) // 60)]; A = None
def fill(f):
    im = cv2.imdecode(np.fromfile(f, np.uint8), cv2.IMREAD_COLOR); h = round(im.shape[0] * w / im.shape[1]); M = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA).max(2)
    m = (cv2.GaussianBlur(M, (0, 0), 1.2) > 9).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m); m = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
    p = cv2.copyMakeBorder(cv2.copyMakeBorder(m, 2, 2, 2, 0, cv2.BORDER_CONSTANT, value=0), 0, 0, 0, 2, cv2.BORDER_REPLICATE); cv2.floodFill(p, None, (0, 0), 2); return (p != 2)[2:-2, 2:-2]
for f in F: m = fill(f); A = m if A is None else A & m
h = A.shape[0]; pad = round(w * PAD); A = np.pad(A, ((0, 0), (pad, 0))); m = cv2.erode(A.astype(np.uint8), np.ones((3, 3), np.uint8)); a = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.3 * w / 600); d = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)
# 몸이 떨군 그늘은 빛의 반대쪽인 바닥에만 넓게 번진다
ys, xs = np.nonzero(m); y0, y1 = ys.min(), ys.max(); yy = np.mgrid[0:h, 0:w + pad][0]; low = np.clip((yy - (y1 - .30 * (y1 - y0))) / (.30 * (y1 - y0)), 0, 1); a = np.maximum(a, np.exp(-d / (w * .055)) * low * .92); a = np.maximum(a, np.exp(-d / (w * .030)) * .22)
# 줄과 나무는 몸에 가까워질수록 어둠에 잠긴다. 줄이 몸의 테두리에서 뚝 끊겨 보이지 않는다
soft = cv2.GaussianBlur(np.exp(-np.maximum(d - w * .015, 0) / (w * .115)), (0, 0), w * .02) * .86; edge = np.clip(np.mgrid[0:h, 0:w + pad][1] / (pad * .55), 0, 1); top = np.clip(yy / (h * .05), 0, 1); a = 1 - (1 - a) * (1 - soft * edge * top)
a = (np.clip(a, 0, 1) * 255).round().astype(np.uint8); Image.fromarray(np.dstack([np.zeros((h, w + pad, 3), np.uint8), a]), 'RGBA').save(out, quality=80, method=6, alpha_quality=80); print(os.path.basename(out), (w + pad, h), os.path.getsize(out) // 1024, 'KB', len(F), '장', [round(float(v), 3) for v in (xs.min() / w, xs.max() / w, ys.min() / h, ys.max() / h)])
