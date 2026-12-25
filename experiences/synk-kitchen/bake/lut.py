# 블렌더의 AgX 색감을 그대로 담은 색 표를 만든다. 블렌더에 든 파이썬으로 부른다:
#   D:/SYNK_tools/blender-5.3.1-windows-x64/5.3/python/bin/python.exe lut.py <나갈 .bin> "AgX - Medium High Contrast" [크기]
# 입력은 로그로 접은 선형 빛(2^-11 ~ 2^4.5), 출력은 화면에 그대로 쓰는 sRGB 값이다
import sys, os
import numpy as np
import PyOpenColorIO as O
out, look, n = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 32
cfg = O.Config.CreateFromFile(os.path.join(os.path.dirname(sys.executable), '..', '..', 'datafiles', 'colormanagement', 'config.ocio'))
if out == 'list':
    print([d for d in cfg.getDisplays()]); print([v for v in cfg.getViews('sRGB')]); print([l.getName() for l in cfg.getLooks()]); sys.exit()
LO, HI = -11.0, 4.5
g = np.exp2(LO + (HI - LO) * np.arange(n) / (n - 1)).astype(np.float32)
g[0] = 0
b, gg, r = np.meshgrid(g, g, g, indexing='ij')
rgb = np.stack([r, gg, b], -1).reshape(-1, 3).astype(np.float32).copy()
t = O.LookTransform(src='Linear Rec.709', dst='Linear Rec.709', looks=look) if False else None
grp = O.GroupTransform()
dv = O.DisplayViewTransform(src='Linear Rec.709', display='sRGB', view='AgX')
vp = O.LegacyViewingPipeline()
vp.setDisplayViewTransform(dv)
if look != 'None':
    vp.setLooksOverrideEnabled(True)
    vp.setLooksOverride(look)
cpu = vp.getProcessor(cfg).getDefaultCPUProcessor()
cpu.applyRGB(rgb)
v = np.clip(rgb, 0, 1)
np.round(v * 255).astype(np.uint8).tofile(out)
probe = np.array([[.18, .18, .18], [1, 1, 1], [.5, .05, .01], [.02, .03, .08]], np.float32)
cpu.applyRGB(probe)
print(look, n, np.round(probe, 3).tolist(), os.path.getsize(out))
