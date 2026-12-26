# 말이 되는 골목 — 몽글과 가방. 스톱모션처럼 자세를 하나씩 찍는다.
# node <bake.mjs> …/cast.py -- <mongle,bag> <곱기 px/u> <표본> <나갈 폴더> [hair=1]
import sys, os, math, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                            # noqa: E402
import felt as Q                                      # noqa: E402
from felt import L, say                               # noqa: E402
import soft as S                                      # noqa: E402

SCALE = 0.56
# 이름: (고개 돌림, 앞뒤 기울기, 옆 기울기, 너비, 키, 눈)
POSES = [('idle', 14, 0, 0, 1, 1, 'open'), ('blink', 14, 0, 0, 1, 0.995, 'sleep'), ('look', 34, 0, 0, 1, 1.01, 'open'), ('lookblink', 34, 0, 0, 1, 1, 'sleep'),
         ('front', 0, 0, 0, 1, 1, 'open'), ('frontblink', 0, 0, 0, 1, 0.995, 'sleep'), ('up', 28, -13, 0, 0.985, 1.04, 'open'), ('down', 8, 13, 0, 1.01, 0.98, 'open'),
         ('cold', 10, 3, -2.5, 1.02, 0.93, 'sleep'), ('cold2', 10, 3, 2.5, 1.02, 0.93, 'sleep'), ('joy', 14, 0, 0, 1, 1, 'joy'), ('joyfront', 0, 0, 0, 1, 1, 'joy'),
         ('wow', 26, -4, 0, 0.94, 1.12, 'open'), ('cower', 26, 6, -7, 1.10, 0.76, 'open'), ('cowershut', 26, 6, -7, 1.12, 0.73, 'sleep'), ('away', -30, 0, 0, 1, 1, 'open')]


def six():
    S.six_lights(0.30)
    fl = L.mesh('floor', [(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [(0, 1, 2, 3)], L.mat('floorm', '#6E655C', rough=1.0))
    fl.is_holdout = True


def mongle(ppu, sm, out, hair):
    import friends as F
    F.HAIR = hair
    m = F.mongle(None, (0, 0, 0), SCALE)
    box = (-0.36, 0.36, -0.09, 0.70)
    sh = S.Shot(os.path.join(out, 'mongle'), box, ppu, names=['front', 'left', 'top', 'right', 'bot'], samples=sm, focus=(0, 0, 0.3))
    for name, yaw, pitch, roll, sx, sz, eye in POSES:
        m.show(eye)
        m.root.rotation_euler = (math.radians(pitch), math.radians(roll), math.radians(yaw))
        m.root.scale = (SCALE * sx, SCALE * sx, SCALE * sz)
        m.root.location.z = 0
        bpy.context.view_layer.update()
        low = min((o.matrix_world @ v.co).z for o in m.root.children_recursive if o.type == 'MESH' and not o.hide_render for v in o.data.vertices)
        m.root.location.z = 0.006 - low                      # 숙여도 밑단이 땅에 잘리지 않게
        sh.snap()
    sh.save(ids=np.arange(len(POSES)), n=len(POSES), poses=np.array([p[0] for p in POSES]))
    S.contact(os.path.join(out, 'mongle.png'), os.path.join(out, 'mongle'), {'front': ((0.55, 0.62, 0.95), 0.4), 'left': ((0.4, 0.55, 1.0), 0.4), 'top': ((1.0, 0.74, 0.42), 0.55), 'right': ((1.0, 0.45, 0.15), 0.5)})


def bag(ppu, sm, out):
    """겨자색 펠트 책가방. 둘째 장은 불에 귀퉁이가 그을린 것."""
    f, h = Q.pair('bag', '#D9A23A', 0.16, 4.5)
    d, dh = Q.pair('strap', '#8B4A2C', 0.18, 6.0)
    char, chh = Q.pair('char', '#1E1815', 0.3, 9.0)
    body = L.rbox('body', (0.27, 0.15, 0.215), 0.055, f, None, (0, 0, 0.112), segments=8)
    flap = L.rbox('flap', (0.282, 0.168, 0.115), 0.050, f, None, (0, -0.004, 0.176), segments=8)
    for o, s in ((body, 1), (flap, 2)):
        Q.fuzz(o, 70000, 0.017, 0.0005, h, None, front=False, far=False, lift=0.14, seed=s)
        Q.fuzz(o, 2600, 0.032, 0.0007, h, None, front=False, far=False, lift=0.16, curl=1.4, seed=s + 5, name='b')
    for x in (-0.075, 0.075):
        o = L.rbox('st', (0.032, 0.020, 0.150), 0.008, d, None, (x, -0.088, 0.130))
        Q.fuzz(o, 70000, 0.011, 0.0004, dh, None, front=False, far=False, lift=0.12, seed=9)
        L.rbox('bk', (0.042, 0.014, 0.030), 0.005, L.mat('gold', '#C99A45', rough=0.3, metal=0.9), None, (x, -0.098, 0.092))
    L.tube('hd', [(-0.055, 0, 0.225), (-0.050, 0, 0.270), (0, 0, 0.288), (0.050, 0, 0.270), (0.055, 0, 0.225)], 0.0125, d)
    th = L.mat('bagthread', '#F6E8C8', rough=0.8, sheen=0.3)
    Q.dashes('ds', [(x, -0.0895, 0.128 + 0.006 * math.cos(x * 9)) for x in np.linspace(-0.120, 0.120, 9)], th, on=0.020, off=0.013, r=0.0030, seed=2)
    burnt = L.clay('burn', [('ball', (0.130, -0.050, 0.206), (0.027, 0.040, 0.028)), ('ball', (0.110, -0.062, 0.222), (0.022, 0.030, 0.013)), ('ball', (0.139, -0.055, 0.180), (0.011, 0.028, 0.024))], 0.005, 6, char, None, lump=0.006, lump_scale=22)
    bf = Q.fuzz(burnt, 90000, 0.012, 0.0005, chh, None, front=False, far=False, lift=0.4, curl=1.6, seed=3)
    root = L.empty('bagroot')
    for o in list(bpy.data.objects):
        if o.parent is None and o is not root and o.type in ('MESH', 'CURVE') and o.name != 'floor':
            o.parent = root
    root.rotation_euler.z = math.radians(-14)
    sh = S.Shot(os.path.join(out, 'bag'), (-0.20, 0.20, -0.05, 0.33), ppu, names=['front', 'left', 'top', 'right', 'bot'], samples=sm, focus=(0, 0, 0.15))
    for k in (0, 1):
        burnt.hide_render = bf.h.hide_render = k == 0
        sh.snap()
    sh.save(ids=np.arange(2), n=2)
    S.contact(os.path.join(out, 'bag.png'), os.path.join(out, 'bag'), {'front': ((0.55, 0.62, 0.95), 0.4), 'top': ((1.0, 0.74, 0.42), 0.55), 'right': ((1.0, 0.45, 0.15), 0.5)})


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = dict(o.split('=') for o in a if '=' in o)
    for k in a[0].split(','):
        try:
            L.reset()
            six()
            if k == 'mongle':
                mongle(float(a[1]), int(a[2]), a[3], float(opt.get('hair', 1)))
            else:
                bag(float(a[1]), int(a[2]), a[3])
        except Exception:
            traceback.print_exc()
    say('끝')
