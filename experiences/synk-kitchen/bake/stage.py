# 무대를 굽는다. 부르는 법:
#   node experiences/synk-games/bake.mjs <이 파일> -- look <나갈 폴더> --lay p --scale 0.34 --spp 48 [--who yuzu]
# look: 모든 빛을 켠 어림 그림(눈으로 고를 때). 진짜 층은 plate.py가 굽는다
import os, sys, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import shop as S
import food as FD
import dress as DR
L = S.L

A = sys.argv[sys.argv.index('--') + 1:]


def opt(k, d=None):
    return A[A.index(k) + 1] if k in A else d


t0 = time.time()
mode, out = A[0], A[1]
os.makedirs(out, exist_ok=True)
lay = S.LAY[opt('--lay', 'p')]
WH = None
if opt('--skin') == 'level':          # 흰 종이와 검은 잉크의 옷(SYNK LEVEL)
    import white as WH
    WH.wear()
scale, spp = float(opt('--scale', '0.34')), int(opt('--spp', '48'))
L.reset()
L.setup_render(tuple(int(v * scale) for v in lay['res']), spp, look='AgX - ' + opt('--look', 'Medium High Contrast'), exposure=float(opt('--ev', '0')))
S.counter(lay)
S.burner()
S.pan()
st = S.steel('bat', '#C3C6CA', rough=0.22, axis='Y', brush=0.15, smudge=0.10)
for t in lay['trays']:
    S.bat('bat_' + t['name'], t['w'], t['d'], 0.24, t['x'], t['y'], st)
    if '--empty' not in A:
        FD.fill(t)
DR.dress(lay)
S.knob(lay)
S.valance(lay)
S.alley(lay)
lit = S.lights(lay)
cam = S.make_camera(lay)
who = opt('--who')
if who == 'phone':
    f = WH.phone()
    f.root.location, f.root.scale = (-0.17, 1.20, 0.10), (0.82,) * 3
    for k, g in f.eyes.items():
        for o in g.children_recursive:
            o.hide_render = k != 'on'
    a = S.bowl(), S.cup()
elif who:
    import friends as FR
    FR.HAIR = float(opt('--hair', '0.5'))
    f = FR.MAKE[who](None, (0, 1.62, -0.30), 1.12)
    f.show(list(f.eyes)[0])
    if f.head:
        r = f.head_rest if hasattr(f, 'head_rest') else (0, 0, 0)
        f.head.rotation_euler = (r[0] - S.R(20), r[1], r[2])
print('BUILT', round(time.time() - t0, 1), flush=True)
groups = opt('--groups', 'all').split('+')
for g in groups:
    lit.only(*([] if g == 'all' else g.split(',')))
    L.scene().render.filepath = os.path.join(out, f"look_{opt('--skin', '')}{opt('--lay', 'p')}_{g.replace(',', '-')}.png")
    bpy.ops.render.render(write_still=True)
    print('RENDERED', g, round(time.time() - t0, 1), flush=True)
