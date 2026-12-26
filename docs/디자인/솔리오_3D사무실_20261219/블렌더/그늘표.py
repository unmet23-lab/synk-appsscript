"""그림자가 화면에서 얼마나 어두워야 하는지 적은 표를 만든다. 블렌더의 색 변환을 그대로 써야 해서 블렌더로 돌린다.

blender -b --factory-startup --python-exit-code 1 -P 그늘표.py -- <방.exr> <나갈 표.npz>

방.exr은 굽기.sh plate에 --linear를 붙여 구운 방이다. 블렌더는 그림자의 진하기를 빛의 양으로 낸다. 빛이 반으로 줄어도 화면의 색은 반까지 어두워지지 않는데,
그 값을 투명도로 그대로 얹으면 친구의 그림자만 방의 다른 그림자보다 훨씬 진하고 잿빛으로 뜬다.
표에는 방의 자리마다 빛이 0, 1/20, 2/20, …만큼 줄었을 때 화면의 빨강, 초록, 파랑이 저마다 몇 배가 되는지(ratio), 그늘이 없을 때의 화면 색(base),
잿빛의 밝기가 화면에서 어떤 값이 되는지(curve)가 담긴다. 묶기_모형.py가 --그늘로 읽는다."""
import os, sys
import bpy
import numpy as np
import PyOpenColorIO as O

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
EV, LOOK, N, W = 0.28, 'AgX - Medium High Contrast', 20, 960          # office.py의 --ev와 --look의 바탕값과 같아야 한다
im = bpy.data.images.load(src)
w, h = im.size
a = np.empty(w * h * 4, np.float32)
im.pixels.foreach_get(a)
a = a.reshape(h, w, 4)[::-1]
k = w // W
a = a[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k, 4).mean((1, 3))            # 표는 방 그림의 넷에 하나 크기면 넉넉하다
c = O.Config.CreateFromFile(os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'colormanagement', 'config.ocio'))
t = O.LegacyViewingPipeline()
t.setDisplayViewTransform(O.DisplayViewTransform(src=O.ROLE_SCENE_LINEAR, display='sRGB', view='AgX'))
t.setLooksOverrideEnabled(True)
t.setLooksOverride(LOOK)
cpu = t.getProcessor(c).getDefaultCPUProcessor()


def show(x):
    y = np.ascontiguousarray(x * 2 ** EV, np.float32).reshape(-1, 3)
    cpu.applyRGB(y)
    return y.reshape(x.shape).clip(0, 1)


L = a[..., :3] / np.maximum(a[..., 3:], 1e-3) * (a[..., 3:] > 0.5)
base = show(L)
R = np.stack([np.where(base > 0.004, show(L * (1 - i / N)) / np.maximum(base, 0.004), 1 - i / N) for i in range(N + 1)])
gx = 2 ** (np.arange(4096) * 22 / 4096 - 14) - 2.0 ** -14                              # 0부터 256까지, 어두울수록 촘촘하게
curve = show(np.repeat(gx[:, None], 3, 1).astype(np.float32)).mean(1)
np.savez_compressed(out, curve=np.maximum.accumulate(curve).astype(np.float32), ratio=(R.clip(0, 1) * 255).round().astype(np.uint8), base=(base * 255).round().astype(np.uint8), on=a[..., 3] > 0.5)
print('TABLE', out, R.shape, '밝은 마루에서 빛이 반이면', [round(float(v), 2) for v in np.median(R[N // 2][base.mean(2) > 0.6], 0)] if (base.mean(2) > 0.6).any() else '', '전체', [round(float(v), 2) for v in np.median(R[N // 2][a[..., 3] > 0.5], 0)])
