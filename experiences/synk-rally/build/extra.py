# 큰 그림에 넣지 않는 둘: 되풀이해 까는 펠트 결(felt.webp)과 먼 서울 한 폭(city.webp).
#   python experiences/synk-rally/build/extra.py <굽기 폴더>
import json, os, sys
import numpy as np
from PIL import Image

SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets'); srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
size = lambda f: print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')
fit = lambda a, w, h: np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((w, h), Image.LANCZOS)) for i in range(a.shape[-1])], -1)
if os.path.exists(os.path.join(SRC, 'felt.npz')):
    z = np.load(os.path.join(SRC, 'felt.npz')); b, l, n = (z[f'0_{k}'].astype(np.float32) for k in ('base', 'light', 'normal')); v = b[..., :3].mean(-1) * (.35 + l[..., 0] / max(1e-3, np.median(l[..., 0])) * .65); T, E = 512, 128; S = T + E
    a = fit(np.stack([v, n[..., 0], n[..., 1]], -1), S, S); w = np.linspace(0, 1, E)[:, None]; w = w * w * (3 - 2 * w)
    a[:E] = a[:E] * w[..., None] + a[T:] * (1 - w[..., None]); a = a[:T]; a[:, :E] = a[:, :E] * w[None] + a[:, T:] * (1 - w[None]); a = a[:, :T]          # 끝과 끝을 겹쳐 이음매를 지운다
    g = a[..., 0]; g = (g - g.mean()) / g.std(); r = np.clip(.5 + g * .17, 0, 1); q = a[..., 1:] - a[..., 1:].mean((0, 1)); q = np.clip(.5 + q * .5 / max(1e-3, np.percentile(np.abs(q), 99)), 0, 1)
    Image.fromarray((np.stack([r, q[..., 0], q[..., 1]], -1) * 255 + .5).astype('u1')).save(os.path.join(OUT, 'felt.webp'), quality=76, method=6); size('felt.webp')
if os.path.exists(os.path.join(SRC, 'city.npz')):
    z = np.load(os.path.join(SRC, 'city.npz')); b, l = z['0_base'].astype(np.float32), z['0_light'].astype(np.float32); W, H = 2048, 352; b, l = fit(b, W, H), fit(l, W, H); a = np.clip(b[..., 3], 0, 1); c = np.clip(b[..., :3], 0, 1); moon = np.array([.30, .43, .78]) * .42
    top = srgb(np.clip(c * l[..., :1] * moon, 0, 1)); win = np.sqrt(np.clip(c * l[..., 2:3] / 3, 0, 1)) * a[..., None]; im = np.zeros((H * 2, W, 4), np.float32); im[:H, :, :3] = top; im[:H, :, 3] = a; im[H:, :, :3] = win; im[H:, :, 3] = 1
    Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(os.path.join(OUT, 'city.webp'), quality=84, method=6, exact=True); size('city.webp')
