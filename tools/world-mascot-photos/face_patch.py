# 얼굴처럼 작은 자리만 고친다: 그 둘레를 크게 키워 다시 구운 조각을 원래 사진에 맞춰(ECC), 정한 자리만 끼운다. 그 밖의 화소는 원본 그대로 남는다.
# 사용: python face_patch.py <원본> <구운 조각> <출력.png> <조각 자리 x0,y0,x1,y1> <끼울 타원 cx,cy,rx,ry[;타원…]> [번짐]   (좌표는 원본 화소)
# 다른 도구에서는 from face_patch import align, put 으로 부른다. 장면 전체를 구웠으면 scene_patch.py를 쓴다.
import sys
import numpy as np, cv2
from PIL import Image


def load(p):
    return np.asarray(Image.open(p).convert('RGB')).astype(np.float32)


def gray(a):
    return cv2.cvtColor(np.clip(a, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255


def align(src, box, board, hole, scale=1, model='affine'):
    """board를 src의 box 자리에 맞춘다. hole(원본 좌표의 참/거짓 판)은 그림이 달라지는 자리라 맞춤에서 뺀다."""
    x0, y0, x1, y1 = box
    w, h = (x1 - x0) * scale, (y1 - y0) * scale
    base = cv2.resize(src[y0:y1, x0:x1], (w, h), interpolation=cv2.INTER_CUBIC)
    b = load(board)
    b = cv2.resize(b, (w, h), interpolation=cv2.INTER_AREA if b.shape[1] > w else cv2.INTER_CUBIC)
    m = cv2.resize((~hole[y0:y1, x0:x1]).astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST)
    W = np.eye(2, 3, dtype=np.float32)
    kind = {'affine': cv2.MOTION_AFFINE, 'shift': cv2.MOTION_TRANSLATION, 'euclid': cv2.MOTION_EUCLIDEAN}[model]
    cc, W = cv2.findTransformECC(gray(base), gray(b), W, kind,
                                 (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-6), m, 5)
    a = cv2.warpAffine(b, W, (w, h), flags=cv2.INTER_CUBIC + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
    out = src.copy()
    out[y0:y1, x0:x1] = cv2.resize(a, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    return np.clip(out, 0, 255), float(cc), W


def poly(shape, pts):
    m = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 1)
    return m > 0


def ell(shape, cx, cy, rx, ry, ang=0):
    m = np.zeros(shape[:2], np.uint8)
    cv2.ellipse(m, (int(cx), int(cy)), (int(rx), int(ry)), ang, 0, 360, 1, -1)
    return m > 0


def grow(m, px):
    if px == 0:
        return m
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * abs(px) + 1,) * 2)
    f = cv2.dilate if px > 0 else cv2.erode
    return f(m.astype(np.uint8), k) > 0


def fill(m):
    c, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    o = np.zeros(m.shape, np.uint8)
    cv2.drawContours(o, c, -1, 1, -1)
    return o > 0


def biggest(m, n=1):
    k, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    if k <= 1:
        return m
    order = np.argsort(-st[1:, cv2.CC_STAT_AREA])[:n] + 1
    return np.isin(lab, order)


def tone(src, new, mask, width=14, lim=.12):
    """자리 둘레의 고리에서 채널별 밝기 차이를 재어 맞춘다."""
    ring = grow(mask, width) & ~grow(mask, 3)
    g = np.clip((src[ring].mean(0) + 1) / (new[ring].mean(0) + 1), 1 - lim, 1 + lim)
    return np.clip(new * g, 0, 255), g, float(np.abs(src - new)[ring].mean())


def put(src, new, mask, feather=2.0, gain=True):
    info = {}
    if gain:
        new, g, d = tone(src, new, mask)
        info = {'밝기': np.round(g, 3).tolist(), '둘레 차이': round(d, 2)}
    a = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), feather) if feather else mask.astype(np.float32)
    a[~grow(mask, int(np.ceil(feather * 3)))] = 0
    a[a < 1 / 255] = 0
    out = src * (1 - a[..., None]) + new * a[..., None]
    out[a == 0] = src[a == 0]
    info['바뀐 넓이%'] = round(float((a > 0).mean() * 100), 2)
    return np.clip(out, 0, 255), a, info


def save(a, p):
    Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8)).save(p)


if __name__ == '__main__':
    src = load(sys.argv[1])
    box = tuple(int(v) for v in sys.argv[4].split(','))
    zones = [ell(src.shape, *map(float, z.split(','))) for z in sys.argv[5].split(';')]
    feather = float(sys.argv[6]) if len(sys.argv) > 6 else 3.0
    new, cc, _ = align(src, box, sys.argv[2], grow(np.any(zones, 0), 6))
    out, seen = src, np.zeros(src.shape[:2])
    for z in zones:
        out, a, info = put(out, new, z, feather)
        seen = np.maximum(seen, a)
        print(info)
    save(out, sys.argv[3])
    print('맞춤 %.4f' % cc, '자리 밖에서 바뀐 화소', int((np.abs(out - src).max(2)[seen == 0] > 0).sum()))
