# 부위(등, 머리, 꼬리)가 만나는 가장자리까지의 거리를 부위 지도의 파란 자리에 적는다. 쓰다듬은 자국이 가장자리에서 잦아들게 하는 데 쓴다
# python -X utf8 edge.py <art 폴더>
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as far
for n in ('ph', 'pc'):
    f = f'{sys.argv[1]}/{n}-who.webp'; a = np.asarray(Image.open(f).convert('RGB')).copy(); k = np.round(a[..., 0] / 60).astype(int); d = np.full(k.shape, 99.)
    for v in (1, 2, 3): other = (k != v) & (k > 0); d = np.where(k == v, far(~other), d)
    a[..., 2] = np.where(k > 0, np.clip((d - .5) / 9, 0, 1) * 255, 0).round(); Image.fromarray(a).save(f, lossless=True, quality=100, method=6); print(n, a.shape, '가장자리', int(((a[..., 2] < 255) & (k > 0)).sum()))
