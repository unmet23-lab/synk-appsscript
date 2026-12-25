# 빗긴 털 한 올 한 올을 열여섯 방향으로 심은 그림을 짓는다(이어 붙는 256칸 타일 4x4): python -X utf8 comb.py <나갈.webp> [보기.jpg]
# 사진 속 노야의 털과 같은 길이와 굵기(그림 픽셀로 길이 11~23, 굵기 1쯤)로 심는다. 뿌리는 어둡고 끝으로 갈수록 밝다. 밝기는 평균 1에 맞추고 2.9에서 자른 뒤 제곱근으로 적는다
import sys, numpy as np
from PIL import Image
N, D, HAIRS, SS = 256, 16, 10500, 2
rng = np.random.default_rng(1225); M = N * SS
root = rng.random((HAIRS, 2)) * M; lng = (11 + 12 * rng.random(HAIRS) ** 1.3) * SS; tilt = rng.normal(0, .10, HAIRS); curl = rng.normal(0, .16, HAIRS); shade = .46 + .54 * rng.random(HAIRS) ** 1.9; wide = (.36 + .22 * rng.random(HAIRS)) * SS
# 올이 몇 가닥씩 뭉쳐 같은 쪽으로 눕는다: 넓게 물결치는 기울기와 밝기
def field(cells, seed):
    r = np.random.default_rng(seed); g = r.normal(0, 1, (cells, cells)); f = np.fft.fft2(np.kron(g, np.ones((M // cells, M // cells)))); k = np.fft.fftfreq(M)[:, None] ** 2 + np.fft.fftfreq(M)[None, :] ** 2; s = M / cells * .42; v = np.fft.ifft2(f * np.exp(-2 * np.pi ** 2 * s * s * k)).real; return v / v.std()
lean, clump = field(8, 5), field(16, 9); ri = root.astype(int) % M; tilt = tilt + lean[ri[:, 1], ri[:, 0]] * .11; shade = np.clip(shade * (1 + .22 * clump[ri[:, 1], ri[:, 0]]), .12, 1.15)
T = np.linspace(0, 1, 44); tiles = []
for d in range(D):
    a = d * 2 * np.pi / D + tilt[:, None] + curl[:, None] * (T[None] - .35); step = lng[:, None] / (len(T) - 1); dx, dy = np.cos(a) * step, -np.sin(a) * step
    x = root[:, :1] + np.concatenate([np.zeros((HAIRS, 1)), np.cumsum(dx[:, 1:], 1)], 1) - np.cos(d * 2 * np.pi / D) * lng[:, None] * .5; y = root[:, 1:] + np.concatenate([np.zeros((HAIRS, 1)), np.cumsum(dy[:, 1:], 1)], 1) + np.sin(d * 2 * np.pi / D) * lng[:, None] * .5
    body = np.clip(T / .22, 0, 1) * np.clip((1 - T) / .30, 0, 1) ** .6; val = shade[:, None] * (.30 + .70 * T[None] ** .8) * body[None]; w = wide[:, None] * (1 - .55 * T[None]); out = np.zeros(M * M)
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    for ox in range(-2, 3):
        for oy in range(-2, 3):
            r2 = (ix + ox + .5 - x) ** 2 + (iy + oy + .5 - y) ** 2; v = val * np.exp(-r2 / (w * w * 1.1)); np.maximum.at(out, (((iy + oy) % M) * M + (ix + ox) % M).ravel(), v.ravel())
    t = out.reshape(M, M).reshape(N, SS, N, SS).mean((1, 3)); tiles.append(t)
A = np.stack(tiles); A = A / A.mean((1, 2), keepdims=True); print('평균 1로 맞춘 뒤 흩어짐', round(float(A.std()), 3), '가장 밝은 1%', round(float(np.percentile(A, 99)), 2))
TOP = 2.9; V = np.sqrt(np.clip(A / TOP, 0, 1)); sheet = np.concatenate([np.concatenate(list(V[r * 4:r * 4 + 4]), 1) for r in range(4)], 0); im = Image.fromarray((sheet * 255 + .5).astype(np.uint8)); im.save(sys.argv[1], quality=82, method=6); print(im.size, TOP)
if len(sys.argv) > 2: im.crop((0, 0, 512, 512)).resize((1024, 1024), Image.LANCZOS).save(sys.argv[2], quality=92)
