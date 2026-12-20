# 장면 한 장: 친구만 바꿔 구운 판을 원본에 맞춰(ECC) 친구 둘레 상자만 되끼운다. 글판 · 간판 자리는 원본 화소 그대로 남는다.
# 사용: python scene_patch.py <구운 판.png> <원본 webp> <출력 webp> <상자 x0,y0,x1,y1(그림 비율)[;상자…]> [webp 품질]
# 동네 지도처럼 원본의 한 조각만 구운 판은 town_patch.py를 쓴다.
import sys, numpy as np, cv2
from PIL import Image
board, src, dst = sys.argv[1:4]
boxes = [[float(v) for v in b.split(',')] for b in sys.argv[4].split(';')]
quality = int(sys.argv[5]) if len(sys.argv) > 5 else 88
orig = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
h, w = orig.shape[:2]
R = np.asarray(Image.open(board).convert('RGB').resize((w, h), Image.LANCZOS)).astype(np.float32)
gray = lambda a: cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
m = np.ones((h, w), np.uint8)
mask = np.zeros((h, w), np.float32)
for x0, y0, x1, y1 in boxes:
    a, b, c, d = int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)
    m[max(0, b - 30):d + 30, max(0, a - 30):c + 30] = 0
    mask[b:d, a:c] = 1
W = np.eye(2, 3, dtype=np.float32)
_, W = cv2.findTransformECC(gray(orig), gray(R), W, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), m, 5)
A = cv2.warpAffine(R, W, (w, h), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT)
mask = cv2.GaussianBlur(mask, (0, 0), 7, borderType=cv2.BORDER_REFLECT)
ring = (cv2.dilate((mask > .02).astype(np.uint8), np.ones((25, 25))) > 0) & (mask < .02)
gain = np.clip((orig[ring].mean(0) + 1) / (A[ring].mean(0) + 1), .95, 1.05)
A = np.clip(A * gain, 0, 255)
out = orig * (1 - mask[..., None]) + A * mask[..., None]
Image.fromarray(out.astype(np.uint8)).save(dst, 'WEBP', quality=quality, method=6)
print(dst, '맞춤', np.round(W, 3).tolist(), '둘레 차이', round(float(np.abs(orig - A)[ring].mean()), 1), '밝기', np.round(gain, 3).tolist())
