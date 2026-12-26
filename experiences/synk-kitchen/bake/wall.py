# 하루를 마친 뒤의 벽: 사진 종이와 나무집게, 빈 집게, 내일의 쪽지, 무명 끈. 사진은 앱이 그 밤의 화면에서 찍어 종이에 얹는다.
#   node experiences/synk-games/bake.mjs <이 파일> -- <나갈 폴더> [--spp 200] [--px 520] [--skin level]
import os, sys, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
import shop as S
L = S.L
R = math.radians
A = sys.argv[sys.argv.index('--') + 1:]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
out, spp, PX = A[0], int(opt('--spp', '200')), int(opt('--px', '520'))
LV = opt('--skin') == 'level'          # 흰 부엌: 까만 집게와 까만 끈, 낮빛
if LV:
    import white as WH
os.makedirs(out, exist_ok=True)

L.reset()
L.setup_render((64, 64), spp, transparent=True)
sc = L.scene()
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.cycles.adaptive_threshold = 0.006
w = bpy.data.worlds.new('W')
sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.78, 0.83, 0.90, 1) if LV else (0.36, 0.44, 0.62, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.42 if LV else 0.34
# 왼쪽 위 앞의 전구와 오른쪽 뒤의 푸른 밤빛
sun = L.lamp('key', 'SUN', 2.05, (1.0, 0.985, 0.96) if LV else (1.0, 0.94, 0.86), loc=(-2.6, -1.9, 2.3), aim=(0, 0, 0), angle=R(10))
near = L.lamp('near', 'AREA', 40 if LV else 46, (1.0, 0.99, 0.97) if LV else (1.0, 0.93, 0.83), loc=(-1.0, -1.9, 0.75), aim=(-0.05, 0, -0.35), size=0.8)
rim = L.lamp('rim', 'SUN', 0.30 if LV else 0.55, (0.9, 0.95, 1.0) if LV else (0.55, 0.70, 1.0), loc=(2.4, 1.0, 1.4), aim=(0, 0, 0), angle=R(20))
cd = bpy.data.cameras.new('CAM')
cam = bpy.data.objects.new('CAM', cd)
L.link(cam)
cd.type = 'ORTHO'
cam.location = (0, -6, 0)
cam.rotation_euler = (R(90), 0, 0)
sc.camera = cam


def shoot(name, box, only=None, hold=()):
    """box: x0, z0, x1, z1 (세상 자리)"""
    x0, z0, x1, z1 = box
    W, H = round((x1 - x0) * PX), round((z1 - z0) * PX)
    sc.render.resolution_x, sc.render.resolution_y = W, H
    cd.ortho_scale = max(x1 - x0, z1 - z0)
    cam.location = ((x0 + x1) / 2, -6, (z0 + z1) / 2)
    for o in bpy.data.objects:
        if o.type in ('MESH', 'CURVE'):
            o.hide_render = only is not None and o not in only and o not in hold
            o.is_holdout = o in hold
    sc.render.filepath = os.path.join(out, name + '.png')
    sc.render.image_settings.color_depth = '16'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name, W, 'x', H, flush=True)


def paper(name, wide, tall, tone, curl=0.040, lift=0.0, seed=3, rough=0.62, fibre=0.10):
    """집게에 물린 종이. 아래로 갈수록 앞으로 말리고 귀퉁이가 조금 뜬다"""
    nx, nz = 48, 64
    V, F = [], []
    rng = np.random.default_rng(seed)
    a, b = rng.random(2) * 6
    for i in range(nz + 1):
        t = i / nz
        for j in range(nx + 1):
            u = j / nx * 2 - 1
            y = -curl * t ** 2.3 - 0.030 * u * u * t ** 1.4 - 0.050 * max(0.0, 0.62 * u + t - 0.98) ** 1.6 + 0.010 * math.sin(2.6 * t + 1.7 * u + a) + 0.004 * math.sin(5.3 * u - 2.4 * t + b) - lift
            V.append((u * wide / 2 * (1 - 0.006 * math.sin(math.pi * t)), y, -t * tall + 0.17 * (-y - curl * 0.4 * t ** 2.3) * t))
    for i in range(nz):
        for j in range(nx):
            p = i * (nx + 1) + j
            F.append((p, p + nx + 1, p + nx + 2, p + 1))
    m, n = L.new_mat(name + '_paper', tone, rough=rough, spec=0.35)
    if n is not None:
        v = n.coord('Object')
        n.to('Normal', n.bump(n.noise(v, 120, 5, 0.7), fibre, 0.0012))
        n.to('Base Color', n.mix(n.noise(v, 2.2, 3, 0.5), L.lin(tone), tuple(x * 0.965 for x in L.lin(tone)[:3])))
    ob = L.mesh(name, V, F, m)
    so = ob.modifiers.new('so', 'SOLIDIFY')
    so.thickness, so.offset = 0.007, 1
    bv = ob.modifiers.new('bv', 'BEVEL')
    bv.width, bv.segments = 0.0022, 2
    return ob


def peg(name, x=0.0, tone='#D8B07A', tilt=5.0):
    """작은 나무집게. 앞쪽 나무, 뒤쪽 나무, 가운데를 감은 철사"""
    g = L.empty(name, (x, 0, 0))
    wood = WH.enamel('pegblack', '#060607', rough=0.12, wave=0.010) if LV else L.oak('Z', tone, 'pegwood')
    st = L.mat('pegwire', '#B9BCC0', rough=0.22, metal=1.0)
    P = []
    for s, nm in ((-1, 'f'), (1, 'b')):
        # 옆에서 본 꼴: 물리는 끝은 도톰하고 손잡이 끝은 앞으로 벌어지며 얇아진다
        prof = [(-0.118, 0.010, 0.030), (-0.110, 0.004, 0.044), (-0.060, 0.004, 0.050), (0.030, 0.004, 0.050), (0.048, 0.008, 0.044), (0.066, 0.008, 0.044), (0.084, 0.005, 0.050), (0.180, 0.018, 0.058), (0.262, 0.034, 0.060), (0.276, 0.040, 0.055)]
        V, F, w2, n = [], [], 0.046, 6
        for z, a, b in prof:
            for q in ((-w2, a), (w2, a), (w2, b), (-w2, b)):
                V.append((q[0], s * q[1], z))
        for i in range(len(prof) - 1):
            for k in range(4):
                p, q = i * 4 + k, i * 4 + (k + 1) % 4
                F.append((p, q, q + 4, p + 4) if s > 0 else (p, p + 4, q + 4, q))
        F.append((0, 3, 2, 1) if s > 0 else (0, 1, 2, 3))
        e = (len(prof) - 1) * 4
        F.append((e, e + 1, e + 2, e + 3) if s > 0 else (e, e + 3, e + 2, e + 1))
        ob = L.mesh(f'{name}_{nm}', V, F, wood, g, smooth=True)
        bv = ob.modifiers.new('bv', 'BEVEL')
        bv.width, bv.segments, bv.limit_method, bv.angle_limit = 0.0062, 4, 'ANGLE', R(40)
        ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        P.append(ob)
    # 철사: 앞나무의 홈을 가로질러 옆에서 돌돌 말린다
    P.append(L.tube(name + '_w1', [(-0.062, 0.010, 0.054), (-0.058, -0.038, 0.056), (-0.040, -0.0505, 0.057), (0.0, -0.0505, 0.057), (0.040, -0.0505, 0.057), (0.058, -0.038, 0.056), (0.062, 0.010, 0.054)], 0.0062, st, g, res=6))
    for s in (-1, 1):
        for k in range(3):
            c = L.tube(f'{name}_c{s}{k}', [(s * (0.054 + 0.008 * k), 0.020 * math.cos(t * math.pi / 4), 0.050 + 0.020 * math.sin(t * math.pi / 4)) for t in range(8)], 0.0052, st, g, cyclic=True, res=4)
            P.append(c)
    g.rotation_euler = (R(tilt * 0.25), 0, 0)
    return P


card = paper('card', 1.0, 1.24, '#FAFAF9', curl=0.105)
note = paper('note', 0.86, 0.92, '#FED027' if LV else '#FFDC55', curl=0.150, seed=8, rough=0.7, fibre=0.16)
pg = peg('peg')
# 사진 자리의 윤기: 전구가 길게 비친 자리만 뽑아 사진 위에 더한다
PIC = (-0.445, -0.965, 0.445, -0.075)
gm, gn = L.new_mat('print', '#000000', rough=0.16, spec=0.55, coat=0.0)
if gn is not None:
    gn.to('Normal', gn.bump(gn.noise(gn.coord('Object'), 2.6, 3, 0.5), 0.10, 0.05))
nx = 24
V, F = [], []
for i in range(nx + 1):
    for j in range(nx + 1):
        u, t = PIC[0] + (PIC[2] - PIC[0]) * j / nx, -(PIC[3] + (PIC[1] - PIC[3]) * i / nx) / 1.24
        V.append((u, 0, -t * 1.24))
for i in range(nx):
    for j in range(nx):
        p = i * (nx + 1) + j
        F.append((p, p + nx + 1, p + nx + 2, p + 1))
gloss = L.mesh('gloss', V, F, gm)
fit = gloss.modifiers.new('fit', 'SHRINKWRAP')          # 종이 면에 붙인다
fit.target, fit.wrap_method, fit.use_project_y, fit.use_negative_direction, fit.use_positive_direction, fit.offset = card, 'PROJECT', True, True, True, 0.0
for v in gloss.data.vertices:
    v.co.y = -0.6
fit.use_negative_direction = False
fit.offset = 0.004
softbox = L.lamp('softbox', 'AREA', 30, (1.0, 0.93, 0.82), loc=(-1.9, -3.6, 1.5), aim=(0.0, 0, -0.45), size=0.5, size_y=2.6)
softbox.visible_diffuse = softbox.visible_camera = False
# 무명 끈: 세 가닥을 꼬았다. 길이 2에 스물다섯 번 감겨 이어 붙일 수 있다
cot = L.mat('cotton', '#121214' if LV else '#DAD8D2', rough=0.85, spec=0.2, sheen=0.4)
cord = []
for s in range(3):
    pts = [(-2.2 + 4.4 * i / 1100, 0.0072 * math.cos(2 * math.pi * (25 * (4.4 * i / 1100) / 2 + s / 3)), 0.0072 * math.sin(2 * math.pi * (25 * (4.4 * i / 1100) / 2 + s / 3))) for i in range(1101)]
    cord.append(L.tube(f'cord{s}', pts, 0.0086, cot, res=5))

box = (-0.53, -1.32, 0.53, 0.30)
shoot('card', box, [card, *pg])
shoot('gloss', box, [gloss], hold=[card, *pg])
shoot('note', box, [note, *pg])
shoot('peg', box, pg)
shoot('cord', (-1.0, -0.03, 1.0, 0.03), cord)
json.dump(dict(px=PX, box=box, pic=PIC, tall=1.24, note=[0.86, 0.92], cord=[2.0, 0.06]), open(os.path.join(out, 'wall.json'), 'w'))
print('DONE', flush=True)
