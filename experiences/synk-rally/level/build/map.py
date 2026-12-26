# 끝 화면의 지도를 흑백과 노란 불로 옮긴다. 밤의 서울 지도(assets/map-*.webp)에서 색을 걷고, 불이 든 창과 등에만 노랑을 남긴다.
#   python experiences/synk-rally/level/build/map.py
import os
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); FROM = os.path.join(HERE, '../../assets'); OUT = os.path.join(HERE, '../assets'); GRAY = np.array([.32, .56, .12], np.float32); GOLD = np.array([.991, .631, .020], np.float32)
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-9, None) ** (1 / 2.4) - .055)
ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def read(name): a = np.asarray(Image.open(os.path.join(FROM, f'map-{name}.webp')).convert('RGBA'), np.float32) / 255; return lin(a[..., :3]), a[..., 3]
def save(name, rgb, a, q=80):
    # 투명한 데의 색은 가까운 색으로 메워, 가장자리에 푸른 점이나 검은 점이 남지 않게 한다
    im = Image.fromarray((np.clip(np.dstack([srgb(np.clip(rgb, 0, 1)), a]), 0, 1) * 255 + .5).astype('u1'), 'RGBA'); p = os.path.join(OUT, f'map-{name}.webp'); im.save(p, quality=q, method=6, alpha_quality=90); print(name, im.size, os.path.getsize(p))
def solid(a): return ease(.30, .85, a)          # 구운 가장자리의 부스러기를 다듬는다


night, na = read('night'); day, da = read('lit'); n, d = night @ GRAY, day @ GRAY
window = ease(7, 18, d / (n + .004)) * ease(.10, .32, d); window = np.asarray(Image.fromarray((window * 255).astype('u1')).filter(ImageFilter.GaussianBlur(.8)), np.float32) / 255
base = np.clip(n * 1.25, 0, 1); save('night', np.repeat(base[..., None], 3, -1), solid(na))
halo = np.asarray(Image.fromarray((np.clip(window, 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(11)), np.float32) / 255          # 창불이 둘레의 천에 번진다
gray = np.clip(d * 1.05 * (1 - window), 0, 1)[..., None] * (1 + halo[..., None] * 1.6 * (GOLD / .66 - 1) * .55); fire = GOLD * 1.0 + np.array([.0, .16, .22], np.float32) * ease(.45, .85, d)[..., None]
save('lit', gray + fire * window[..., None], solid(da))
on, a = read('on'); v = on @ GRAY; k = ease(.06, .40, v)[..., None]; save('on', (GOLD + np.array([.0, .25, .42], np.float32) * ease(.35, .80, v)[..., None]) * k + v[..., None] * (1 - k), a, 88)
off = np.clip(v, 0, 1) ** .8 * .115 + .010; save('off', np.repeat(off[..., None], 3, -1), a, 88)          # 꺼진 등은 같은 한지 등을 밤빛으로 본 것이다
st, a = read('stitch'); v = st @ GRAY; v = v / np.percentile(v[a > .5], 95); save('stitch', np.repeat((v * .80)[..., None], 3, -1), a, 88); save('gold', np.clip(GOLD * v[..., None] * 1.02, 0, 1), a, 88)
hand = Image.open(os.path.join(OUT, 'hand.webp')).convert('RGBA'); w = 150; hand = hand.resize((w, round(hand.height * w / hand.width)), Image.LANCZOS); p = os.path.join(OUT, 'map-car.webp'); hand.save(p, quality=88, method=6); print('car', hand.size, os.path.getsize(p))          # 지도 위를 달리는 것은 젤리 한 알이다
