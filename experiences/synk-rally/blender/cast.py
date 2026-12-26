# 차에 탄 친구들. 정본 모형을 여러 각도에서 찍어, 화면에서는 보는 각도에 맞는 그림을 세운다.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/cast.py -- <나갈 폴더> [--빨리] [이름…]
# 빛은 셋으로 나눈다: R 하늘과 달, G 화면 왼쪽에서 오는 등불, B 화면 오른쪽에서 오는 등불. 달리면 두 등불이 번갈아 스친다.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards as C, lib3d as L
import friends as R
import bpy
from mathutils import Vector

A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; QUICK = '--빨리' in A; WANT = [a for a in A[1:] if not a.startswith('--')]
R.HAIR = .35 if QUICK else 1.0
rad, PITCH = math.radians, math.radians(17)
UP, TO = (0, math.sin(PITCH), math.cos(PITCH)), (0, -math.cos(PITCH), math.sin(PITCH))


def rig():
    """눈의 양옆에서 살짝 뒤쪽으로 비추는 큰 등 둘과 하늘"""
    s = C.stage(128); bpy.data.objects.remove(bpy.data.objects['moon']); m = L.lamp('moon', 'SUN', 1.3, (1, 1, 1), loc=(0, 0, 10), aim=None, angle=rad(24)); m.rotation_euler = (rad(28), rad(-10), 0); m.lightgroup = 'moon'
    for g, x in (('lamp', -1), ('shop', 1)): C.light('AREA', (x * 2.5, .55, 2.2), 150, size=1.2, group=g, aim=(0, 0, .6)); C.light('AREA', (x * 1.8, -2.4, 1.6), 26, size=1.6, group=g, aim=(0, 0, .6))
    return s


def frames(M, f, name, span, mid, ppm, yaws, pose=None):
    for y in yaws:
        def pre(y=y): f.root.rotation_euler = (0, 0, rad(y)); pose and pose(f)
        M.card(f'{name}{y}', Vector((0, 0, mid)), (1, 0, 0), UP, span, span, ppm, 'all', lift=4, depth=9, turn=True, pre=pre)


ALL = [round(i * 11.25, 2) for i in range(32)]; BACK = [180 + i * 11 for i in range(-5, 6)]


def mongle():
    rig(); f = R.mongle(); f.show('open'); M = C.Cards('mongle', 128); M.tag('all', f.root); frames(M, f, 'open', 1.22, .50, 190, ALL)
    frames(M, f, 'joy', 1.22, .50, 190, [0, 15, 30, 45, 315, 330, 345], lambda f: f.show('joy')); M.render(OUT, QUICK)


def yuzu():
    rig(); f = R.yuzu(); f.show('warm'); M = C.Cards('yuzu', 128); M.tag('all', f.root); arm = {s: f.parts[f'arm{s}'] for s in (-1, 1)}; rest = {s: tuple(arm[s].rotation_euler) for s in arm}; head, leaf = tuple(f.head_rest), tuple(f.leaf_rest)
    def set_(arms, h=(0, 0, 0), lean=(0, 0, 0), sink=1.0, stretch=1.0, perk=0):
        def go(f):
            for s in (-1, 1): a = arms.get(s); arm[s].rotation_euler = a if a else rest[s]; arm[s].scale = (1.05, 1.05, stretch if a else 1)
            f.head.rotation_euler = [head[i] + rad(h[i]) for i in range(3)]; f.body.rotation_euler = [rad(v) for v in lean]; f.body.scale = (1 / math.sqrt(sink), 1 / math.sqrt(sink), sink); f.parts['leaf'].rotation_euler = (leaf[0], leaf[1] + rad(perk), leaf[2])
        return go
    side = lambda s: (rad(-6), rad(-s * 74), 0)           # 옆으로 쭉 뻗은 팔. s=1이면 유주의 왼팔이고, 뒤에서 보면 화면 왼쪽이다. 머리보다 아래로 뻗어야 부리처럼 보이지 않는다
    frames(M, f, 'sit', 1.62, .64, 176, ALL, set_({}))
    frames(M, f, 'left', 1.62, .64, 176, BACK, set_({1: side(1)}, h=(0, 7, 44), lean=(0, 9, 0), stretch=1.9, perk=-14))
    frames(M, f, 'right', 1.62, .64, 176, BACK, set_({-1: side(-1)}, h=(0, -7, -44), lean=(0, -9, 0), stretch=1.9, perk=14))
    frames(M, f, 'slow', 1.62, .60, 176, BACK, set_({1: (rad(-24), rad(-62), 0), -1: (rad(-24), rad(62), 0)}, h=(10, 0, 0), sink=.90, stretch=1.45, perk=26))
    frames(M, f, 'fast', 1.62, .68, 176, BACK, set_({1: (rad(-10), rad(-146), 0), -1: (rad(-10), rad(146), 0)}, h=(-8, 0, 0), sink=1.06, stretch=1.7, perk=-22)); M.render(OUT, QUICK)


FRONT, REAR = [0, 22, 45, 68, 292, 315, 338], [147, 158, 169, 180, 191, 202, 213]          # 우리를 보는 쪽, 운전하는 뒷모습


def noya():
    """길 한복판에서 자다 요째로 비키고, 못 멈추면 차 꽁무니에 올라탄다. 깨면 앉아서 턱을 들고 우리를 보고, 잘 때는 몸을 동그랗게 만다. 모습은 synk.im에 걸린 노야 사진이다"""
    import noya2 as N
    N.SIDE = -1; N.FELT = {k: N.tint(v, (.85, .97, 1.22)) for k, v in N.FELT.items()}          # 꼬리 끝은 사진처럼 왼쪽. 주황 등불 아래에서 갈색으로 뜨지 않게 남색을 더 푸르게 한다(눈과 꼬리 끝은 그대로)
    rig(); f = R.noya(); M = C.Cards('noya', 128); M.tag('all', f.root)
    def pose(curl):
        def go(f):
            f.show('nap' if curl else 'chic')          # 웅크린 몸에는 감은 눈까지 함께 들어 있다
            for k in ('sit', 'curl'):
                for ob in f.parts[k]: R.hide(ob, (k == 'curl') != curl)
            if not curl: f.head.rotation_euler = (rad(-15), 0, rad(6)); N.follow(f)          # 위에서 내려다보는 눈에 얼굴이 바로 보이게 턱을 든다. 머리와 몸이 한 덩어리라 목이 따라 휜다
        return go
    frames(M, f, 'chic', 1.80, .72, 150, FRONT, pose(False)); frames(M, f, 'sleep', 1.44, .30, 150, [0, 22, 338], pose(True)); M.render(OUT, QUICK)


def driver(key, eye, span, mid):
    def go():
        rig(); f = getattr(R, key)(); f.show(eye[0]); M = C.Cards(key, 128); M.tag('all', f.root); frames(M, f, 'drive', span, mid, 150, REAR); frames(M, f, 'front', span, mid, 150, [0, 24, 336], lambda f: f.show(eye[1])); M.render(OUT, QUICK)
    return go


def solio():
    """검은 새틴 구. 양옆 뒤에서 넓게 감은 빛이 가장자리만 그리고, 위에 부드러운 하늘빛이 하나 앉는다. 눈의 작은 등은 늘 켜져 있다"""
    C.stage(128); bpy.data.objects.remove(bpy.data.objects['moon']); C.light('AREA', (-.5, -.9, 4.4), 130, size=3.4, group='moon', aim=(0, 0, .9))
    for g, x in (('lamp', -1), ('shop', 1)): C.light('AREA', (x * 3.0, 1.7, 1.7), 420, size=2.8, group=g, aim=(0, 0, .85)); C.light('AREA', (x * 3.4, -2.2, 2.2), 60, size=3.4, group=g, aim=(0, 0, .85))
    f = R.solio(); f.show('calm'); M = C.Cards('solio', 128); M.tag('all', f.root)
    for n in bpy.data.materials['MAT-solio_satin'].node_tree.nodes:
        if n.type == 'MATH' and n.operation == 'MULTIPLY_ADD' and abs(n.inputs[2].default_value - .28) < 1e-3: n.inputs[2].default_value = .47          # 당구공이 아니라 새틴
    for o in f.root.children_recursive:
        if 'solio_ball' not in o.name and o.type == 'MESH': o.lightgroup = 'moon'
    frames(M, f, 'drive', 1.72, .68, 150, REAR); frames(M, f, 'front', 1.72, .68, 150, [0, 24, 336], lambda f: f.show('joy')); M.render(OUT, QUICK)


CAST = {'mongle': mongle, 'yuzu': yuzu, 'noya': noya, 'bito': driver('bito', ('ready', 'joy'), 1.50, .56), 'solio': solio, 'moru': driver('moru', ('open', 'open'), 1.96, .78)}
if __name__ == '__main__':
    for k in (WANT or CAST): CAST[k]()
