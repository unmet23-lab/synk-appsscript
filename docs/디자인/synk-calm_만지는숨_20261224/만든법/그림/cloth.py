# 커튼의 천 사진을 고르게 한다(잎 그림자는 leaf2.py): python cloth.py <구운 폴더> <나갈 폴더>
import sys, glob
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

src, out = sys.argv[1:3]
for name, cloth in [('ph', 'ph_a_*.png'), ('pc', 'pc_a_*.png')]:
    c = np.asarray(Image.open(sorted(glob.glob(f'{src}/{cloth}'))[-1]).convert('RGB')).astype(np.float32)
    # 큰 주름의 그늘은 남기고 전체 밝기를 고르게, 색은 거의 흰빛으로
    g = c.mean(2, keepdims=True); c = g + (c - g) * .35; low = gaussian_filter(g[..., 0], 60); mean = float(low.mean()); c *= (mean / low)[..., None] ** .35
    c = np.clip((c - mean) * 1.06 + 222, 0, 253); Image.fromarray(c.astype(np.uint8)).save(f'{out}/{name}.webp', quality=88, method=6)
    print(name, *c.shape[1::-1], '천', round(float(c.mean()), 1), round(float(c.min()), 1))
