"""종이 결과 잉크 얼룩을 굽는다: python -X utf8 make-paper.py <나갈 폴더>
grain.webp  이어 붙는 종이 결. 코튼지의 낮은 굴곡과 드문 섬유를 종이색(#f6f6f4)에 얹었다. 앱이 서기 전부터 CSS가 바로 깐다
ink.webp    자국의 농담(빨강: 넓은 얼룩, 초록: 가장자리를 흔드는 잡음, 파랑: 잉크가 덜 묻은 점)
"""
import io, sys
from pathlib import Path
import numpy as np
from PIL import Image
out = Path(sys.argv[1]); rng = np.random.default_rng(1224)
def field(n, lo, hi, tilt=1.0, seed=None):
    """이어 붙는 잡음: 주파수 lo~hi만 남긴다"""
    r = np.random.default_rng(seed) if seed is not None else rng
    f = np.fft.fft2(r.standard_normal((n, n))); k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
    band = np.exp(-(k / hi) ** 2) * (1 - np.exp(-(k / lo) ** 2)) / np.maximum(k, 1) ** (tilt / 2); band[0, 0] = 0
    v = np.real(np.fft.ifft2(f * band)); return v / v.std()
n = 512
height = field(n, 5, 40, 1.6) * .55 + field(n, 24, 120, .8) * .42 + field(n, 90, 230, .2) * .16
# 섬유: 짧고 휘어진 가는 줄. 되도록 드물게
fib = np.zeros((n, n))
for _ in range(210):
    x, y, a, bend, L = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, 6.283), rng.normal(0, .035), rng.uniform(14, 52)
    s = rng.choice([-1, 1]) * rng.uniform(.4, 1)
    for t in np.arange(0, L, .4):
        xi, yi = x % n, y % n; i, j = int(xi), int(yi); fx, fy = xi - i, yi - j; w = s * np.sin(np.pi * t / L)
        for di, dj, ww in ((0, 0, (1-fx)*(1-fy)), (1, 0, fx*(1-fy)), (0, 1, (1-fx)*fy), (1, 1, fx*fy)): fib[(j+dj) % n, (i+di) % n] += w * ww * .4
        x += np.cos(a) ; y += np.sin(a); a += bend * .4
height += fib * .9
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)); gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0))
light = -(gx * .62 + gy * .78); light /= light.std()
tone = 128 + light * 5.2 + field(n, 1, 7, 1.2) * 1.6
soft = io.BytesIO(); Image.fromarray(np.clip(tone, 0, 255).astype(np.uint8), 'L').save(soft, 'WEBP', quality=52, method=6)  # 한 번 눌러 잔결을 부드럽게 한다
k = (np.asarray(Image.open(soft).convert('L')).astype(float) - 128) * .52
Image.fromarray(np.clip(np.rint(np.array([246, 246, 244]) + k[..., None]), 0, 255).astype(np.uint8)).save(out / 'grain.webp', quality=92, method=6)
r = field(n, 2, 16, 1.4, 5); g = field(n, 60, 200, .1, 6); b = field(n, 30, 160, .3, 7)
rgb = np.stack([128 + r * 34, 128 + g * 40, 128 + b * 40], -1)
Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').resize((256, 256), Image.LANCZOS).save(out / 'ink.webp', quality=70, method=6)
print({p.name: p.stat().st_size for p in out.glob('*.webp')})
