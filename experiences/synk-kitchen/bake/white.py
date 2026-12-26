# SYNK LEVEL의 옷: 흰 종이 벽, 젖은 잉크 같은 검은 유리 조리대, 흰 법랑 냄비, 우윳빛 젤리 단추, 창으로 드는 낮빛.
# shop.py의 자리와 크기는 그대로 두고 재질과 빛만 갈아입힌다. plate.py와 guests.py가 --skin level일 때 부른다.
import math
import numpy as np
import bpy
from mathutils import Vector
import shop as S
import dress as DR
import food as FD
L = S.L
R = math.radians
YELLOW = '#FED027'


def _m(name, *a, **k):
    return bpy.data.materials.get('MAT-' + name) or L.mat(name, *a, **k)


def ink(name='ink', wave=0.07, rough=0.105):
    """검게 젖은 잉크판: 까만 유리에 얇은 물막. 넓게 일렁여 창이 물결지어 비친다"""
    m, n = L.new_mat(name, '#030304', rough=rough * 1.6, spec=0.20, coat=0.62, coat_rough=rough)
    if n is not None:
        v = n.coord('Object')
        n.to('Normal', n.bump(n.noise(v, 1.5, 2, 0.45, 0.3), wave, 0.09))
        n.to('Roughness', n.math('ADD', rough * 0.7, n.math('MULTIPLY', n.noise(v, 3.0, 4, 0.6), rough * 0.9)))
    return m


def paper(name='paperblock', tone='#F2F2F1', rough=0.80, fibre=0.16):
    """두꺼운 흰 종이: 잔 결이 있고 중성 흰색이다"""
    m, n = L.new_mat(name, tone, rough=rough, spec=0.28)
    if n is not None:
        v = n.coord('Object')
        fine = n.noise(v, 95, 6, 0.72)
        n.to('Normal', n.bump(n.math('ADD', fine, n.math('MULTIPLY', n.noise(v, 9, 4, 0.6), 0.6)), fibre, 0.0022))
        n.to('Base Color', n.mix(n.noise(v, 1.2, 3, 0.5), L.lin(tone), tuple(x * 0.955 for x in L.lin(tone)[:3])))
    return m


def enamel(name, tone, rough=0.085, wave=0.035):
    """법랑: 두껍게 흘러 굳은 유리질. 손으로 바른 듯 아주 조금 울렁인다"""
    m, n = L.new_mat(name, tone, rough=rough, spec=0.5, coat=0.9, coat_rough=0.03)
    if n is not None:
        v = n.coord('Object')
        n.to('Normal', n.bump(n.noise(v, 4.2, 3, 0.5, 0.4), wave, 0.05))
    return m


def porcelain():
    return enamel('porcelain', '#EFEFED', rough=0.12, wave=0.03)


def jelly(name='jelly', glow=False):
    """우윳빛 반투명 젤리. 켜지면 밑동에서부터 노랗게 밝아진다"""
    got = bpy.data.materials.get('MAT-' + name)
    if got:
        return got
    m = L.mat(name, '#F3F3F2', rough=0.15, spec=0.5, coat=0.7, coat_rough=0.05, sss=1.0)
    n = L.NT(m)
    for k, v in (('Subsurface Radius', (0.11, 0.11, 0.12)), ('Subsurface Scale', 1.0)):
        try:
            L.sock(n.b, k).default_value = v
        except Exception as e:
            print('SSS', k, e)
    if glow:
        tc = n.node('ShaderNodeTexCoord')
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(L.sock(tc, 'Generated', True), L.sock(sep, 'Vector'))
        z = L.sock(sep, 'Z', True)
        col = n.ramp(z, [(0.0, YELLOW), (0.45, '#F2BE16'), (1.0, '#8A6A08')])
        e = n.node('ShaderNodeEmission')
        n.link(col, L.sock(e, 'Color'))
        ad = n.node('ShaderNodeAddShader')
        n.link(L.sock(n.b, 'BSDF', True), ad.inputs[0])
        n.link(L.sock(e, 'Emission', True), ad.inputs[1])
        n.link(ad.outputs[0], L.sock(n.out, 'Surface'))
    return m


STEEL = {
    'counter': lambda: ink('ink'), 'riser': lambda: paper(), 'dish': lambda: ink('inkwell', wave=0.03), 'cap': lambda: _m('soft_black', '#0C0C0D', rough=0.4, spec=0.4), 'bat': porcelain,
    'pan_in': lambda: enamel('pan_in', '#F1F0EC', rough=0.075, wave=0.03), 'pan_out': lambda: enamel('pan_out', '#ECECEA', rough=0.10), 'grip': lambda: enamel('grip', '#08080A', rough=0.09), 'knobplate': lambda: ink('ink'), 'cup': lambda: paper('papercup', '#F4F4F3', rough=0.62, fibre=0.08),
}
_steel, _rbox, _wool = S.steel, L.rbox, L.wool


def steel(name, *a, **k):
    f = STEEL.get(name)
    return f() if f else _steel(name, *a, **k)


def birch(name='birch', tone=''):
    return paper() if name != 'boardwood' else _m('whiteboard', '#E9E9E7', rough=0.46, spec=0.4)


def pan():
    _pan()
    bpy.data.objects['pan_rim'].data.materials[0] = enamel('pan_black', '#08080A', rough=0.08)


def burner():
    """까만 유리 원반 위에 냄비가 앉는다. 불은 냄비 밑에서 새어 나오는 노란 빛 한 줄이다"""
    x, y = S.PAN['x'], S.PAN['y']
    g = ink('inkwell', wave=0.03)
    L.lathe('well_dish', [(0.682, 0.006), (0.670, 0.010), (0.656, 0.004), (0.640, -0.020), (0.60, -0.030), (0.001, -0.030)], g, None, (x, y, 0), seg=96, sub=1)
    L.lathe('hob', [(0, 0.214), (0.500, 0.214), (0.540, 0.210), (0.560, 0.196), (0.566, 0.172), (0.566, 0.030), (0.575, 0.0), (0.58, -0.02)], _m('hob', '#0A0A0B', rough=0.30, spec=0.45, coat=0.4, coat_rough=0.12), None, (x, y, 0), seg=128, sub=1)


def flames(seed=0, n=0):
    m = bpy.data.materials.get('MAT-hobglow') or L.glow('hobglow', YELLOW, 1.0)
    for q in m.node_tree.nodes:
        if q.type == 'EMISSION':
            L.sock(q, 'Strength').default_value = 7.0
    x, y = S.PAN['x'], S.PAN['y']
    ob = L.lathe('flames', [(0.545, 0.2145), (0.556, 0.2165), (0.561, 0.2215), (0.556, 0.2265), (0.545, 0.2285), (0.52, 0.2285), (0.52, 0.2145)], m, None, (x, y, 0), seg=128, sub=0, cap=False)
    ob.visible_shadow = False
    return ob


def lid(t):
    """재료 통 뚜껑: 봉긋한 우윳빛 젤리 덩이"""
    w, d, x, y = t['w'] - 0.012, t['d'] - 0.012, t['x'], t['y']
    P = [S.rr(w * 0.985, d * 0.985, 0.052, 0.012), S.rr(w, d, 0.056, 0.030), S.rr(w * 0.996, d * 0.996, 0.056, 0.052), S.rr(w * 0.965, d * 0.965, 0.060, 0.078), S.rr(w * 0.90, d * 0.90, 0.068, 0.096)]
    for q in (0.25, 0.5, 0.72, 0.9):
        P.append(S.rr(w * 0.90 * (1 - q), d * 0.90 * (1 - q), 0.068 * (1 - q) + 0.003, 0.096 + 0.020 * math.sin(math.pi / 2 * q)))
    o = S.loft('lid_' + t['name'], P, jelly(), None, (x, y, 0), cap='last')
    return o


def knob(lay, turn=0.0, only=False):
    """불 단추: 젤리 하나. 누르면 납작해지고 속에서 노랗게 켜진다"""
    kx, ky = lay['knob']
    g = L.empty('knob_g', (kx, ky, 0.0))
    t = L.empty('knob_t', (0, 0, 0), g)
    n = 40
    prof = [(0.0, 0.112), (0.030, 0.1115), (0.058, 0.108), (0.080, 0.099), (0.096, 0.083), (0.103, 0.062), (0.102, 0.040), (0.096, 0.020), (0.086, 0.006), (0.074, 0.001)]
    L.lathe('knob_body', prof, jelly('jellylit', True), t, seg=96, sub=1, cap=False)
    del n
    return t


def press(t, k):
    """단추가 눌린 만큼(0~1) 납작해진다"""
    a = math.sin(math.pi * k) * 0.42
    t.scale = (1 + a * 0.26, 1 + a * 0.26, 1 - a)
    bpy.context.view_layer.update()


def bowl(at=None, k=None, tag='bowl'):
    prof = [(0.001, 0.016), (0.10, 0.0165), (0.150, 0.021), (0.192, 0.036), (0.226, 0.064), (0.252, 0.103), (0.268, 0.138), (0.276, 0.1475), (0.285, 0.150), (0.2865, 0.1455), (0.280, 0.137), (0.265, 0.100), (0.240, 0.058), (0.206, 0.028), (0.165, 0.010), (0.160, 0.0), (0.001, 0.0)]
    k, n = k or S.BOWL['k'], 9
    m, rim = paper('paperbowl', '#F4F4F3', rough=0.55, fibre=0.07), enamel('pan_black', '#08080A', rough=0.08)
    g = L.empty(tag, at or (S.BOWL['x'], S.BOWL['y'], S.BOWL['z'] + 0.006))
    L.lathe(tag + '_in', [(r * k, z * k) for r, z in prof[:n]][::-1], m, g, seg=96, sub=2, cap=False)
    L.lathe(tag + '_out', [(r * k, z * k) for r, z in prof[n - 1:]][::-1], m, g, seg=96, sub=2, cap=False)
    del rim
    return g


def cup():
    """국물을 따로 담는 종이컵"""
    g = L.empty('cup', (S.CUP['x'], S.CUP['y'], S.CUP['z']))
    prof = [(0.001, 0.012), (0.098, 0.012), (0.104, 0.018), (0.121, 0.110), (0.132, 0.186), (0.1355, 0.1915), (0.1405, 0.1915), (0.143, 0.186), (0.140, 0.1805), (0.129, 0.110), (0.111, 0.010), (0.106, 0.0), (0.001, 0.0)]
    L.lathe('cup_body', prof[::-1], paper('papercup', '#F4F4F3', rough=0.55, fibre=0.07), g, seg=96, sub=2, cap=False)
    return g


def valance(lay):
    return None


def alley(lay):
    """뒤는 흰 종이 한 장이다. 아래가 둥글게 휘어 바닥으로 이어지고, 창빛이 비스듬히 든다"""
    g = L.empty('alley', (0, 0, 0))
    m = paper('wallpaper', '#F1F1F0', rough=0.86, fibre=0.20)
    V, F = [], []
    X, prof = 6.0, [(1.20, -0.9), (1.62, -0.55), (1.86, -0.18), (1.96, 0.25), (2.0, 0.8), (2.0, 2.0), (2.0, 3.4), (2.0, 5.0)]
    N = 12
    for y, z in prof:
        for j in range(N + 1):
            V.append((-X + 2 * X * j / N, y, z))
    for i in range(len(prof) - 1):
        for j in range(N):
            p = i * (N + 1) + j
            F.append((p, p + 1, p + N + 2, p + N + 1))
    w = L.mesh('wall', V, F, m, g)
    sb = w.modifiers.new('sub', 'SUBSURF')
    sb.levels = sb.render_levels = 2
    return g


def alley_dress(lay):
    pass


def dress(lay):
    return None


def window(lay):
    """왼쪽 앞의 창: 살이 둘뿐인 큰 창틀. 햇빛이 지나며 벽에 비스듬한 창 그림자를 놓는다"""
    m = _m('frame', '#101011', rough=0.6)
    aim, d = Vector((0.10, 2.0, 1.02 if lay['res'][0] > lay['res'][1] else 1.10)), Vector((-3.0, -3.1, 2.55)).normalized()
    c = aim + d * 3.4
    q = d.to_track_quat('Z', 'Y')
    g = L.empty('window_g', c)
    g.rotation_euler = q.to_euler()
    W, H, b, far = 1.55, 1.16, 0.045, 6.0
    bars = [((0, H / 2 + far / 2, 0), (far * 2 + W, far, 0.05)), ((0, -H / 2 - far / 2, 0), (far * 2 + W, far, 0.05)), ((W / 2 + far / 2, 0, 0), (far, H, 0.05)), ((-W / 2 - far / 2, 0, 0), (far, H, 0.05)), ((0, 0, 0), (b, H, 0.05)), ((0, H * 0.16, 0), (W, b, 0.05))]
    for i, (p, s) in enumerate(bars):
        o = _rbox(f'window{i}', s, 0.004, m, g, p, segments=2)
        o.visible_camera = o.visible_glossy = o.visible_diffuse = False
    return d


def lights(lay, k=None):
    """night: 창밖의 흐린 하늘빛. bulbs: 창으로 드는 햇빛과 길게 비치는 창. flame: 냄비 밑의 노란 빛. fire: 달아오른 전화기의 붉은 빛"""
    k = {**dict(night=1.0, bulbs=1.0, flame=1.0, fire=1.0), **(k or {})}
    Q = S.Lights()
    w = bpy.data.worlds.new('W')
    L.scene().world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = L.lin('#DDE6F2')
    Q.add('night', 'world', w, 0.42 * k['night'])
    top = L.lamp('sky', 'AREA', 1, (0.90, 0.95, 1.0), loc=(0.6, -0.4, 4.6), aim=(0, 0.6, 0.0), size=4.0)
    top.visible_glossy = top.visible_camera = False
    Q.add('night', 'lamp', top, 95 * k['night'])
    d = window(lay)
    sun = L.lamp('sun', 'SUN', 1, (1.0, 0.975, 0.93), loc=tuple(d * 9), aim=(0, 0, 0), angle=R(2.6))
    Q.add('bulbs', 'lamp', sun, 3.6 * k['bulbs'])
    # 길게 비치는 창: 잉크와 법랑과 국물의 윤기는 이 하나에서 온다
    pane = L.lamp('pane', 'AREA', 1, (1.0, 0.985, 0.955), loc=(-1.22, 1.90, 2.55), aim=(-0.62, -1.3, 0.35), size=0.62, size_y=2.2)
    pane.visible_camera = False
    Q.add('bulbs', 'lamp', pane, 78 * k['bulbs'])
    fill = L.lamp('fill', 'AREA', 1, (1.0, 0.99, 0.97), loc=(1.7, -2.6, 3.2), aim=(0, 0.3, 0.1), size=2.8)
    fill.visible_glossy = fill.visible_camera = False
    Q.add('bulbs', 'lamp', fill, 62 * k['bulbs'])
    f = flames()
    Q.add('flame', 'show', f, 1)
    Q.add('flame', 'glow', jelly('jellylit', True), 2.6 * k['flame'])
    for i in range(12):
        a = 2 * math.pi * i / 12
        p = L.lamp(f'gasL{i}', 'POINT', 1, (1.0, 0.63, 0.045), loc=(S.PAN['x'] + 0.625 * math.cos(a), S.PAN['y'] + 0.625 * math.sin(a), 0.165))
        p.data.shadow_soft_size = 0.05
        p.visible_glossy = False
        Q.add('flame', 'lamp', p, 1.25 * k['flame'])
    fr = L.lamp('fireL', 'POINT', 1, (1.0, 0.30, 0.10), loc=(0.06, 1.30, 1.10))
    fr.data.shadow_soft_size = 0.16
    Q.add('fire', 'lamp', fr, 32 * k['fire'])
    return Q


# 실시간 음식이 받는 빛 셋: 창, 천장에 튄 빛, 앞에서 채우는 빛
BULBS = [(-1.22, 1.90, 2.55, 74), (0.6, -0.4, 3.4, 40), (1.3, -2.1, 2.7, 26)]
WARM = (1.0, 0.975, 0.93)


def phone():
    """다이얼 없는 까만 전화기. 말할 때마다 수화기가 들썩이고, 불이 켜지면 노란 점 하나가 밝아진다"""
    class P:
        pass
    f = P()
    bk = enamel('bakelite_phone', '#060607', rough=0.11, wave=0.012)
    f.root = L.empty('phone', (0, 0, 0))
    f.base = L.empty('phone_base', (0, 0, 0), f.root)
    # 몸통: 아래가 넓고 위로 좁아지는 둥근 받침
    loops = []
    for z, w, d, y, r in ((0.0, 0.66, 0.60, 0.0, 0.10), (0.018, 0.69, 0.63, 0.0, 0.115), (0.060, 0.685, 0.625, 0.0, 0.12), (0.130, 0.62, 0.555, 0.012, 0.13), (0.215, 0.535, 0.455, 0.034, 0.13), (0.300, 0.470, 0.350, 0.060, 0.12), (0.345, 0.445, 0.285, 0.075, 0.10), (0.362, 0.41, 0.24, 0.078, 0.08)):
        loops.append([(a, b + y, c) for a, b, c in S.rr(w, d, r, z)])
    S.loft('phone_body', loops, bk, f.base, cap='last', sub=1)
    # 앞의 매끈한 판과 불 하나
    n = Vector((0, -0.80, 0.60)).normalized()
    pl = L.empty('phone_face', (0, -0.205, 0.205), f.base)
    pl.rotation_euler = n.to_track_quat('Z', 'Y').to_euler()
    L.lathe('phone_disc', [(0, 0.030), (0.128, 0.030), (0.143, 0.027), (0.150, 0.018), (0.152, -0.03)], _m('disc', '#F1F1EF', rough=0.30, spec=0.5, coat=0.6, coat_rough=0.06), pl, seg=96, sub=1)
    # 받침대 뿔 넷
    for sx in (-1, 1):
        for sy, h in ((-1, 0.070), (1, 0.105)):
            L.clay if False else None
            q = L.rbox(f'horn{sx}{sy}', (0.085, 0.040, 0.10), 0.018, bk, f.base, (sx * 0.165, 0.078 + sy * 0.088, 0.355 + h * 0.4), rot=(R(sy * -8), 0, 0), segments=6)
            del q
    f.lamp = L.empty('phone_lamp', (0, 0, 0.032), pl)
    f.eyes = {}
    for nm, col, st in (('off', '#3A3208', 0.0), ('on', YELLOW, 6.0), ('dim', YELLOW, 1.6), ('red', '#FF3A16', 5.0)):
        g = L.empty('eye_' + nm, (0, 0, 0), f.lamp)
        mt = L.glow('lamp_' + nm, col, st) if st else _m('lamp_off', '#4A4010', rough=0.12, spec=0.5, coat=1.0, coat_rough=0.02)
        L.ball('lampball_' + nm, 0.036, mt, g, (0, 0, 0.0), (1, 1, 0.52), seg=48, rings=24)
        f.eyes[nm] = g
    # 수화기: 양 끝이 둥근 아령. 받침대에 가로로 놓인다
    f.hand = L.empty('handset', (0, 0.078, 0.425), f.root)
    L.tube('hs_bar', [(-0.300, 0, 0.020), (-0.215, 0, 0.062), (-0.09, 0, 0.082), (0.09, 0, 0.082), (0.215, 0, 0.062), (0.300, 0, 0.020)], 0.050, bk, f.hand, radii=[1.12, 0.98, 0.86, 0.86, 0.98, 1.12], res=12)
    for s in (-1, 1):
        o = L.lathe(f'hs_cup{s}', [(0, 0.095), (0.050, 0.092), (0.085, 0.074), (0.104, 0.040), (0.110, 0.0), (0.108, -0.030), (0.098, -0.044), (0.070, -0.050), (0, -0.050)], bk, f.hand, seg=72, sub=1)
        o.location = (s * 0.318, 0, -0.012)
        o.rotation_euler = (0, R(s * 13), 0)
    # 선: 매끈한 한 줄이 뒤로 돌아 나간다
    L.tube('phone_cord', [(-0.40, 0.080, 0.36), (-0.47, 0.10, 0.20), (-0.44, 0.13, 0.03), (-0.30, 0.20, 0.016), (-0.10, 0.27, 0.016)], 0.0135, _m('softcord', '#0A0A0B', rough=0.35, spec=0.45), f.base, res=8)
    return f


def tteok():
    """한낮의 떡: 밤의 떡은 불빛이 속까지 스며 보드랍지만, 흰빛 아래에서는 속이 비쳐 실리콘처럼 보인다. 스밈을 줄이고 겉을 촉촉하게 한다"""
    m, n = L.new_mat('tteok', '#F8F6F0', rough=0.36, spec=0.5, sss=0.30, sss_radius=(1.0, 0.86, 0.70), sss_scale=0.016, coat=0.40, coat_rough=0.13)
    if n is not None:
        v = n.coord('Object')
        n.to('Base Color', n.ramp(n.noise(v, 9, 5, 0.6, 0.4), [(0.3, '#F1ECE1'), (0.55, '#F9F6F0'), (0.8, '#FDFBF7')]))
        n.to('Normal', n.bump(n.noise(v, 42, 5, 0.6), 0.10, 0.004))
    return m


def gochu():
    """고추장: 한낮의 흰빛에서는 잔주름마다 하늘이 비쳐 날고기처럼 보인다. 주름을 눅이고 주황 기를 더해 되직한 장으로 읽히게 한다"""
    m, n = L.new_mat('gochu', '#981905', rough=0.40, spec=0.38, sss=0.30, sss_radius=(1.0, 0.16, 0.04), sss_scale=0.022, coat=0.30, coat_rough=0.17)
    if n is None:
        return m
    v = n.coord('Object')
    n.to('Base Color', n.ramp(n.noise(v, 5, 4, 0.55, 0.5), [(0.3, '#841203'), (0.55, '#A01C06'), (0.8, '#B52A0A')]))
    n.to('Normal', n.bump(n.noise(v, 22, 4, 0.55), 0.16, 0.004))
    return m


def paste(*a, **k):
    return _paste(*a, **{**k, 'amp': 0.021, 'grain': 0.42, 'ring': (58, 2.6)})


def wear():
    """shop과 dress의 만드는 법을 흰 옷으로 바꾼다"""
    global _pan, _paste
    _pan, _paste = S.pan, FD.paste
    S.steel, S.birch, S.pan, S.burner, S.flames, S.lid, S.knob, S.bowl, S.cup, S.valance, S.alley, S.alley_dress, S.lights = steel, birch, pan, burner, flames, lid, knob, bowl, cup, valance, alley, alley_dress, lights
    S.WARM = WARM
    DR.dress = dress
    FD.tteok_mat, FD.gochu_mat, FD.paste = tteok, gochu, paste
    for lay in S.LAY.values():
        lay['bulbs'] = BULBS
        lay['fgtop'] = 1.0
        lay['bgbottom'] = 0.30
