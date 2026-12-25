# EXR을 numpy로 푼다. 블렌더에 든 파이썬으로 부른다(pack.py가 알아서 부른다): python exr.py <폴더>
import glob, os, sys
import numpy as np
import OpenImageIO as oiio
for p in glob.glob(os.path.join(sys.argv[1], '*.exr')):
    q = p[:-4] + '.npy'
    if os.path.exists(q) and os.path.getmtime(q) >= os.path.getmtime(p):
        continue
    i = oiio.ImageInput.open(p)
    s = i.spec()
    a = i.read_image(oiio.FLOAT)
    i.close()
    names = [n.split('.')[-1] for n in s.channelnames]
    order = [names.index(c) for c in ('R', 'G', 'B', 'A') if c in names]
    a = np.asarray(a).reshape(s.height, s.width, -1)[..., order]
    # 네모로 잘라 구운 것도 그 네모만 담는다
    np.save(q, a.astype(np.float16))
