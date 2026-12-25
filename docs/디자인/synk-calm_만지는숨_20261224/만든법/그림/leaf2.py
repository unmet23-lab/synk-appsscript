# 나뭇잎 그림자를 흐린 정도 셋으로 나눈다: python leaf2.py <굽은 폴더> <나갈 폴더>
# 그림 한 장이 화면보다 사방으로 320씩 넓은 자리를 통째로 덮는다. 천이 부풀어 그림자가 밀려도 가장자리까지 진짜 잎이 있다
import sys, glob
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
src, out = sys.argv[1:3]; PAD = 320
for name, leaf in [('ph', 'leaf2_a_*.png'), ('pc', 'leaf2_pc_*.png')]:
    W, H = Image.open(f'{out}/{name}.webp').size; w, h = W + 2 * PAD, H + 2 * PAD
    im = Image.open(sorted(glob.glob(f'{src}/{leaf}'))[-1]).convert('L'); iw, ih = im.size
    # 비율이 조금 다르면 오른쪽 위를 맞추고 왼쪽 아래를 자른다
    cw, ch = min(iw, ih * w / h), min(ih, iw * h / w); im = im.crop((round(iw - cw), 0, iw, round(ch)))
    m = np.asarray(im).astype(np.float32); dark = np.percentile(m, 1.5); m = np.clip((250 - m) / (250 - dark), 0, 1); m[m < .07] = 0; k0 = im.width / w
    for i, (s, k) in enumerate([(1.5, 2), (9, 4), (30, 8)]):
        b = gaussian_filter(m, s * k0, mode='nearest'); Image.fromarray((255 * b + .5).astype(np.uint8)).resize((w // k, h // k), Image.LANCZOS).save(f'{out}/{name}-leaf{i}.webp', quality=88 if i else 84, method=6)
    print(name, w, h, '그림자 몫', round(float((m > .5).mean()), 3))
