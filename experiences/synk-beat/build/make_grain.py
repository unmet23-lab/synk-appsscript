"""이어 붙는 종이 결을 짓는다: python -X utf8 build/make_grain.py <나갈 폴더>
가운데가 128인 회색 512점 한 장(grain.webp). 코튼지의 낮은 굴곡과 드문 섬유, 잉크가 덜 묻는 잔 점까지 한 결에 담는다. synk-level/press/paper/make-paper.py에서 가져와 폭을 넓혔다.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
n = 512; rng = np.random.default_rng(1225)
def field(lo, hi, tilt):
    f = np.fft.fft2(rng.standard_normal((n, n))); k = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)); band = np.exp(-(k / hi) ** 2) * (1 - np.exp(-(k / lo) ** 2)) / np.maximum(k, 1) ** (tilt / 2); band[0, 0] = 0; v = np.real(np.fft.ifft2(f * band)); return v / v.std()
h = field(5, 40, 1.6) * .5 + field(24, 120, .8) * .5 + field(90, 240, .2) * .42; fib = np.zeros((n, n))
for _ in range(260):
    x, y, a, bend, L = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, 6.283), rng.normal(0, .035), rng.uniform(14, 56); s = rng.choice([-1, 1]) * rng.uniform(.4, 1)
    for t in np.arange(0, L, .5):
        i, j = int(x % n), int(y % n); fib[j, i] += s * np.sin(np.pi * t / L) * .9; fib[j, (i + 1) % n] += s * np.sin(np.pi * t / L) * .4; x += np.cos(a) * .5; y += np.sin(a) * .5; a += bend * .25
h += fib * .8; gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0); light = -(gx * .62 + gy * .78); light /= light.std(); v = light * .62 + h / h.std() * .55; v /= v.std()
out = Path(sys.argv[1]) / 'grain.webp'; Image.fromarray(np.clip(128 + v * 36, 0, 255).astype(np.uint8)).convert('RGB').save(out, quality=60, method=6); print(out, out.stat().st_size)
