# 앱의 작은 얼굴(desktop/assets/friends). 정본 표정 다섯(1 기본, 2 기쁨, 3 놀람, 4 졸림, 5 몰두)을 크림빛 스튜디오에서 굽는다
# blender -b --factory-startup -P 얼굴.py -- <친구> <나갈 폴더> [samples] [번호만] [face|full]
# 얼굴은 128점, 온몸(_full)은 320점 webp로 줄여 앱에 넣는다(줄이기는 묶기가 아니라 Pillow 한 줄이면 된다)
import math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import lib3d as L
import friends as FR

a = sys.argv[sys.argv.index('--') + 1:]
cid, out = a[0], a[1]
samples = int(a[2]) if len(a) > 2 else 128
only = [int(n) for n in a[3].split('+')] if len(a) > 3 and a[3] != '-' else [1, 2, 3, 4, 5]
views = [a[4]] if len(a) > 4 else ['face', 'full']
t0 = time.time()
L.reset()
L.setup_render((640, 640), samples)
paper = L.plaster('paper', '#E7E2DA')
L.rbox('floor', (30, 30, 0.2), 0.02, paper, None, (0, 0, -0.1))
L.rbox('back', (30, 0.2, 14), 0.02, paper, None, (0, 5.4, 6))
w = bpy.data.worlds.new('W')
L.scene().world = w
w.use_nodes = True
bg = w.node_tree.nodes['Background']
bg.inputs[0].default_value = L.lin('#DDE1E6')
bg.inputs[1].default_value = 0.62
L.lamp('sun', 'SUN', 3.6, (1.0, 0.90, 0.78), aim=(0.78, 0.42, -0.60), angle=math.radians(5))
L.lamp('win', 'AREA', 210, (0.95, 0.97, 1.0), loc=(-4.2, -3.0, 3.0), aim=(0, 0, 0.6), size=3.6)
f = FR.MAKE[cid]()
R = math.radians
home = f.body.location.copy()


def body(z=0.0, sq=1.0, rx=0.0, ry=0.0):
    f.body.location = home + Vector((0, 0, z))
    f.body.scale = (1 / math.sqrt(sq), 1 / math.sqrt(sq), sq)
    f.body.rotation_euler = (R(rx), R(ry), 0)


def head(nod=0.0, roll=0.0, turn=0.0):
    r = f.head_rest
    f.head.rotation_euler = (r[0] + R(nod), r[1] + R(roll), r[2] + R(turn))


def yuzu(n):
    def arm(s, fwd, inn=0): f.parts[f'arm{s}'].rotation_euler = (R(-fwd), 0, R(-s * inn))
    def leaf(up):
        p, q, r = f.leaf_rest
        f.parts['leaf'].rotation_euler = (p, q - R(up), r)
        f.parts['stem'].rotation_euler = (0, R(7 - 0.12 * up), 0)
    body(*{2: (0.05, 1.03), 4: (0, 0.97)}.get(n, (0, 1)))
    head(*{1: (0, 3, 0), 2: (-4, -4, 0), 3: (-3, 4, 0), 4: (14, 8, 0), 5: (9, -3, 4)}[n])
    leaf({1: 0, 2: 22, 3: 40, 4: -58, 5: -6}[n])
    for s in (-1, 1):
        arm(s, *{1: (10, 0), 2: (120, -52), 3: (116, -56) if s > 0 else (14, 0), 4: (8, 0), 5: (72, 22)}[n])
    return 'warm'


def bito(n):
    def arm(s, fwd, o=0, inn=0): f.parts[f'arm{s}'].rotation_euler = (R(-fwd), R(-s * o), R(-inn * s))
    body(*{2: (0.06, 1.0)}.get(n, (0, 1)))
    head(*{1: (0, 3, 0), 2: (-5, -5, 0), 3: (-3, 6, 0), 4: (13, 9, 0), 5: (7, -4, 4)}[n])
    for s in (-1, 1):
        arm(s, *{1: (6, 26), 2: (0, 124), 3: (8, 124) if s > 0 else (10, 28), 4: (8, 20), 5: (70, 2, 12)}[n])
    return {1: 'ready', 2: 'wink', 3: 'alert', 4: 'sleep', 5: 'focus'}[n]


def moru(n):
    look = {1: (-32, 2), 2: (0, 6), 3: (4, 4), 4: (0, 0), 5: (30, -12)}[n]
    f.look(*look)
    body(*{2: (0.03, 1.02), 4: (0, 0.965)}.get(n, (0, 1)))
    head(*{1: (0, -3, -3), 2: (-4, 5, 0), 3: (-1, -4, 0), 4: (16, 4, 0), 5: (5, -5, 10)}[n])
    P = {1: [(-.152, -.560, .755), (.152, -.560, .755)], 2: [(-.285, -.500, .775), (.285, -.500, .775)],
         3: [(-.235, -.560, .745), (.150, -.545, .985)], 4: [(-.152, -.572, .650), (.152, -.572, .650)], 5: [(-.140, -.560, .735), (.155, -.575, .705)]}[n]
    bpy.context.view_layer.update()
    for s, p in zip((-1, 1), P):
        f.reach(s, Vector(p), None)
    f.crease()
    return 'sleep' if n == 4 else 'open'


# 친구마다: 얼굴 틀(가운데 높이, 보이는 폭), 온몸 틀(가운데 높이, 보이는 폭)
SET = dict(yuzu=(yuzu, (0.85, 1.12), (0.66, 1.80)), bito=(bito, (0.80, 0.88), (0.57, 1.75)), moru=(moru, (1.04, 1.36), (0.74, 2.15)))
fn, near, far = SET[cid]
DIST, MM = 7.0, 36.0
for n in only:
    f.show(fn(n))
    f.root.rotation_euler = (0, 0, R({1: -10, 2: -4, 3: 6, 4: -8, 5: -14}[n]))
    for v in views:
        cz, width = near if v == 'face' else far
        dz = {4: -0.06}.get(n, 0) if v == 'face' else 0
        for o in [o for o in bpy.data.objects if o.type == 'CAMERA']:
            bpy.data.objects.remove(o)
        L.camera((0.0, -DIST, cz + 0.55), (0, 0, cz + dz), MM * DIST / width, fstop=2.8 if v == 'face' else 4.0, focus=(0, -0.35, cz))
        L.scene().render.filepath = f'{out}/{cid}_{n}{"_full" if v == "full" else ""}.png'
        bpy.ops.render.render(write_still=True)
        print('FACE', cid, n, v, round(time.time() - t0, 1), flush=True)
print('DONE')
