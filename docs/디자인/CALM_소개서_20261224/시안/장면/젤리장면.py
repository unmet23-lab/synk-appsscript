# 소개서의 젤리 장면을 굽는다. 재질과 빛과 숨의 모양은 앱의 bake_jelly.py를 그대로 불러 쓰고, 여기서는 비스듬히 봐도 온전한 몸, 카메라, 놓는 자리만 정한다.
#   blender -b --factory-startup -P 젤리장면.py -- <나갈 폴더> <장면,장면…> [샘플] [배율]     장면: 표지, 열여덟, 넷, 소리, 끝
# 장면마다 몸(b-), 자리의 높이(z-), 바닥에 고인 빛(f-), 구슬(o-)이 따로 나온다. 겹치기.py가 앱의 셰이더와 같은 셈으로 한 장으로 겹친다.
# 배율 1이 쪽 크기(1280)다. 소개서에는 2로 굽는다
import bpy, bmesh, sys, os, math, json, time, ctypes
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
if os.name == 'nt': ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x20)   # 보통 우선순위

ARGV = sys.argv[sys.argv.index('--') + 1:]
DEST = os.path.abspath(ARGV[0]); WANT = ARGV[1].split(','); SAMPLES = int(ARGV[2]) if len(ARGV) > 2 else 64; ZOOM = float(ARGV[3]) if len(ARGV) > 3 else 1.0
APP = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../../experiences/synk-calm/blender/bake_jelly.py'))
os.makedirs(DEST, exist_ok=True)
sys.argv = ['x', '--', DEST, '전부', str(SAMPLES), '1']
code = open(APP, encoding='utf-8').read().split('\nnames = []')[0]
G = {'__file__': APP, '__name__': 'bake'}
exec(compile(code, APP, 'exec'), G)
S, SCENES, JELLY, PEARL = (G[k] for k in ('S', 'SCENES', 'JELLY', 'PEARL'))
scene, breath, put, bsdf, lin = (G[k] for k in ('scene', 'breath', 'put', 'bsdf', 'lin'))
TOP = 6.0                                                                 # 높이 그림의 흰색이 뜻하는 단위


def camera(sc, col, at, az, el, dist, lens, W, H, shift=(0, 0), ortho=None):
    """at을 겨누고 az도 옆으로, el도 위에서 본다. lens는 35mm 필름 기준 초점 거리"""
    cam = bpy.data.cameras.new('c'); cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.clip_end = 4000
    if ortho: cam.type = 'ORTHO'; cam.ortho_scale = ortho
    else: cam.lens = lens
    cam.shift_x, cam.shift_y = shift
    c = bpy.data.objects.new('c', cam); col.objects.link(c); a, e = math.radians(az), math.radians(el)
    d = Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); c.location = Vector(at) + d * dist
    c.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); sc.camera = c
    sc.render.resolution_percentage = 100; sc.render.resolution_x = round(W * ZOOM); sc.render.resolution_y = round(H * ZOOM)
    return c


def snap(sc, path, alpha):
    sc.render.film_transparent = alpha; sc.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'; sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def heightmap(sc, objs, path):
    """겉의 자리마다 바닥에서 잰 높이. 앱이 봉우리를 깊게 하는 셈에 쓴다"""
    m = bpy.data.materials.new('z'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new
    geo, cut, div, em, out = N('ShaderNodeNewGeometry'), N('ShaderNodeSeparateXYZ'), N('ShaderNodeMath'), N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial')
    div.operation = 'DIVIDE'; div.inputs[1].default_value = TOP; L = nt.links.new
    L(geo.outputs['Position'], cut.inputs[0]); L(cut.outputs['Z'], div.inputs[0]); L(div.outputs[0], em.inputs['Color']); L(em.outputs[0], out.inputs['Surface'])
    keep = [(q, q.material_slots[0].material) for q in objs]
    for q, _ in keep: q.material_slots[0].material = m
    v = sc.view_settings; old = (v.view_transform, v.exposure, sc.cycles.samples, sc.cycles.use_denoising); v.view_transform = 'Raw'; v.exposure = 0; sc.cycles.samples = 12; sc.cycles.use_denoising = False
    snap(sc, path, True); v.view_transform, v.exposure, sc.cycles.samples, sc.cycles.use_denoising = old
    for q, k in keep: q.material_slots[0].material = k


# ------------------------------------------------------------------ 몸
def lump(cyc, n=1, per=None, left=None, right=None):
    """같은 숨을 n번 이은 덩이. (왼쪽 끝, 오른쪽 끝, 높이)"""
    c = S['cycles'][cyc] if isinstance(cyc, str) else cyc; sec = sum(q[0] for q in c); per = per or S['span'] / sec; L = sec * per * n
    v = breath(c, S['soft'], n > 1); base, amp = S['base'], S['amp']; left = S['left'] if left is None else left; right = S['right'] if right is None else right
    if n == 1: high = lambda x: base + amp * v(x / per)
    else: high = lambda x: base + (amp * v(x / per % sec) if 0 < x < L else 0)
    return -left, L + right, high


def flesh(xa, xb, high, depth, dent=None, cap=None, step=.02, NA=160):
    """앱의 몸과 같되 양 끝을 바닥이 아니라 허리 높이로 오므린다. 옆에서 봐도 끝이 통통하다"""
    p = S['round']; waist, hip, curl = S['belly']; capW, capR = cap or (S['cap'], S['capRound']); capR = max(2.0, capR); ring = []
    for j in range(NA):
        th = 2 * math.pi * j / NA; c, s = math.cos(th), math.sin(th); ring.append((math.copysign(abs(c) ** (2 / p), c), math.copysign(abs(s) ** (2 / p), s)))
    m = 72; ang = [1 - math.cos(math.pi / 2 * i / m) for i in range(m)]; inner = max(8, int((xb - xa - 2 * capW) / step))
    xs = [xa + capW * q for q in ang] + [xa + capW + (xb - xa - 2 * capW) * i / inner for i in range(inner)] + [xb - capW * q for q in reversed(ang)]
    vs = []; fs = []
    for x in xs:
        s = max((xa + capW - x) / capW, (x - xb + capW) / capW, 0.0); k = max(1e-3, (1 - min(1.0, s) ** capR) ** (1 / capR)); h = high(min(xb - capW * .2, max(xa + capW * .2, x))); zc = min(waist, hip * h)
        for cy, sy in ring:
            z = zc + ((h - zc) * sy if sy >= 0 else zc * curl * sy) * k; y = depth / 2 * cy * k; z = max(z, 0.0)
            vs.append((x, y, z - (dent(x, y) * max(0.0, min(1.0, (z / h - .45) / .4)) if dent else 0)))
    N = len(xs) - 1
    for i in range(N):
        for j in range(NA):
            q = i * NA + j; r = i * NA + (j + 1) % NA; fs.append((q, r, r + NA, q + NA))
    fs.append(tuple(reversed(range(NA)))); fs.append(tuple(range(N * NA, N * NA + NA)))
    me = bpy.data.meshes.new('body'); me.from_pydata(vs, [], fs); me.update(); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for q in me.polygons: q.use_smooth = True
    return me


def seat_of(high, bx, R):
    sink = .3 * R

    def dent(x, y):
        r2 = ((x - bx) ** 2 + y * y) / (1.55 * R) ** 2; return sink * 1.02 * (1 - .35 * r2) * math.exp(-r2)
    return high(bx) - sink + R, dent


def ride(high, bx, R):
    """비탈 위의 구슬. 옆에서 본 윤곽에 살짝 파묻히게 얹고, 닿은 자리를 눌러 준다"""
    sink = .3 * R; r = R - sink; z, cx = max((high(x) + math.sqrt(max(0.0, r * r - (bx - x) ** 2)), x) for x in (bx + r * i / 200 for i in range(-200, 201)))

    def dent(x, y):
        r2 = ((x - cx) ** 2 + y * y) / (1.55 * R) ** 2; return sink * 1.02 * (1 - .35 * r2) * math.exp(-r2)
    return z, dent


def bake(name, key, cam, shapes, ball=None, rig=JELLY, floor_gain=.8, ev=0.0, parts='bzfo', depth=None, marks=None, cap=None, step=.02, rest=seat_of):
    """까만 쪽의 장면 하나. shapes = [((왼쪽 끝, 오른쪽 끝, 높이), 옮길 길이)]. ball = (자리, 반지름). marks = 쪽에서의 자리를 알고 싶은 점들"""
    t0 = time.time(); depth = depth or S['depth']
    for part in parts:
        if part == 'z' or part == 'o' and not ball: continue
        r = PEARL if part == 'o' else rig
        bpy.ops.wm.read_factory_settings(use_empty=True); dent = None; b3 = None
        if ball: z, dent = rest(shapes[0][0][2], ball[0], ball[1]); b3 = (ball[0] + shapes[0][1], z, ball[1])
        skin, radius, exposure, lamp = SCENES[key]; bm = bmesh.new()
        for i, ((xa, xb, high), dx) in enumerate(shapes):
            me = flesh(xa, xb, high, depth, dent if i == 0 else None, cap=cap, step=step); me.transform(Matrix.Translation((dx, 0, 0))); bm.from_mesh(me)
        me = bpy.data.meshes.new('all'); bm.to_mesh(me); bm.free()
        for q in me.polygons: q.use_smooth = True
        mid = sum(v.co.x for v in me.vertices) / len(me.vertices)
        sc, col, o, fo, table = scene(skin, radius, r.get('ev', exposure) + ev, r.get('lamp', lamp), me, mid, b3, r)
        sc.cycles.samples = SAMPLES; s = bpy.data.objects.get('ball'); c = camera(sc, col, **cam)
        if marks and part == 'b':
            bpy.context.view_layer.update(); W, H = cam['W'], cam['H']
            json.dump({k: [round(W * q.x, 1), round(H * (1 - q.y), 1)] for k, q in ((k, world_to_camera_view(sc, c, Vector(v))) for k, v in marks.items())}, open(f'{DEST}/m-{name}.json', 'w', encoding='utf-8'), ensure_ascii=False)
        if part == 'b':
            fo.visible_camera = False
            if s: s.visible_camera = False
            snap(sc, f'{DEST}/b-{name}.png', True)
            if 'z' in parts: heightmap(sc, [o], f'{DEST}/z-{name}.png')
        elif part == 'f':                                                  # 바닥에는 젤리의 빛만 남긴다. 겉에 맺히던 먼 창은 끈다
            table(0); o.visible_camera = False; sc.view_settings.exposure += floor_gain; sc.cycles.samples = max(24, SAMPLES // 2)
            n = next(x for x in sc.world.node_tree.nodes if x.type == 'BACKGROUND')
            for l in list(n.inputs[1].links): sc.world.node_tree.links.remove(l)
            n.inputs[1].default_value = 0
            if s: s.hide_render = True                                     # 흰 구슬이 바닥에 비치면 까만 쪽에서 흙빛 얼룩으로 보인다
            snap(sc, f'{DEST}/f-{name}.png', False)
        else:
            fo.visible_camera = False; o.is_holdout = True; snap(sc, f'{DEST}/o-{name}.png', True)
    print('구움', name, round(time.time() - t0, 1), flush=True)


PAGE = dict(W=1280, H=720)
HERO = (S['seat'], S['ball'])
# 비스듬히 볼 때의 빛. 앱의 빛에서 뒤와 위를 조금 더 밝히고, 넓고 옅은 창을 하나 더해 겉이 촉촉하게 보이게 한다
WET = {**JELLY, 'back': (9, 5.5, 2.5, 90000, 1.6), 'sky': (7, 10, 5, 11000, 1.6), 'floor': (.24, .5)}


def cover():
    """구슬이 왼쪽 어깨에서 오르기 직전"""
    bake('표지', 'reset', dict(at=(1.9, 0, 1.6), az=30, el=13, dist=27, lens=77, shift=(-.108, .0227), **PAGE), [(lump('sigh'), 0)], HERO, {**WET, 'panes': [((-.30, .16, .94), .26, .17, 84, .5), ((-.75, -.1, .66), .62, .4, 5, .75)], 'shine': (.5, 1.7)})


def last():
    """표지의 짝. 구슬이 언덕을 넘어 오른쪽 어깨에 내려와 쉰다"""
    bake('끝', 'reset', dict(at=(3.2, 0, 1.6), az=-30, el=13, dist=27, lens=66, shift=(.167, .0333), **PAGE), [(lump('sigh', right=1.9), 0)], (S['span'] + .74, S['ball']), {**WET, 'panes': [((-.35, .1, .93), .2, .14, 84, .45), ((.75, -.1, .66), .62, .4, 4, .75)], 'shine': (.9, 2.4)})


def eighteen(per=.5, gap=.9, pad=1.3):
    """과열 식히기 3분. 한숨 네 번, 느린 숨 열한 번, 마무리 세 번을 저마다 한 덩이로 이어 앞에서 뒤로 세운다.
    카메라를 멀리 물려(dist) 원근을 누그러뜨린다. 가까이 두면 뒤쪽 숨이 앞쪽의 5분의 1로 줄어 시간이 짧아 보인다"""
    parts = [('한숨', [[2, 0, .74], [1, .74, 1], [6, 1, 0]], 4), ('느린', [[5, 0, 1], [5, 1, 0]], 11), ('마무리', [[4.5, 0, 1], [5.5, 1, 0]], 3)]; out = []; at = {}; x = 0
    for name, cyc, n in parts:
        q = lump(cyc, n, per, pad, pad); out.append((q, x - q[0])); W = q[1] - q[0]; at[name] = (x, -S['depth'] / 2, 0); at[name + ' 끝'] = (x + W, -S['depth'] / 2, 0); x += W + gap
    bake('열여덟', 'reset', dict(at=(44, 0, 0), az=58, el=12, dist=125, lens=76.3, shift=(-0.0906, -0.0484), **PAGE), out, None, {**JELLY, 'floor': (.24, .5), 'panes': [((-.30, .16, .94), .2, .13, 84, .45), ((-.75, -.1, .66), .62, .4, 3.4, .7)], 'shine': (1.4, 2.8)}, marks=at, step=.05)


PER, PPU = S['span'] / 10.5, 31.0                                         # 네 장면에서 1초의 길이(단위)와 1단위의 폭(px)
RIG4 = {**JELLY, 'floor': (.24, .5), 'panes': [((-.30, .16, .94), .26, .17, 84, .5), ((-.75, -.1, .66), .62, .4, 5, .75)], 'shine': (1.4, 2.6)}   # 윤기는 봉우리에만 맺힌다
WHEN = [None, 2.9, 5.0, 8.3]                                              # 구슬이 있는 때(초). 첫 젤리는 시작하기 전이라 왼쪽 어깨에 앉는다


def four(only=None):
    """네 장면을 앱처럼 옆에서 보고 나란히 세운다. 1초의 폭이 넷에서 같아 너비가 곧 숨의 길이다. 구슬은 왼쪽부터 차례로 앉고, 오르고, 넘고, 내려온다"""
    for i, k in enumerate(SCENES):
        if only not in (None, i): continue
        bx = S['seat'] if WHEN[i] is None else WHEN[i] * PER
        bake(f'넷-{i}', k, dict(at=(-S['left'], 0, 0), az=0, el=20, dist=160, lens=50, ortho=1280 / PPU, W=1280, H=602, shift=(.475 - .24375 * i, .0164)), [(lump(S['scenes'][k], 1, PER), 0)], (bx, S['ball']), RIG4, rest=ride)


MIX = [.54, .22, .18, .24, .38, .54]                                      # 「밤의 전환」을 처음 열었을 때 여섯 소리의 크기 그대로
FULL, ROW, WIDE, TALL, SPAN = 16.0, 84, 720, 590, 18.6                    # 크기 100의 길이(단위), 줄 사이(px), 그림의 가로와 세로(px), 가로에 담는 단위


def sounds(only=None):
    """소리 막대. 여섯이 한꺼번에 서니 윤기를 빼고, 겹칠 때 바닥 빛도 약하게 둔다"""
    d = S['bar']; R = .53
    for i, v in enumerate(MIX):
        if only not in (None, i): continue
        L = v * FULL; bake(f'소리-{i}', 'sleep', dict(at=(SPAN / 2 - 1.1, 0, .5), az=0, el=20, dist=160, lens=50, ortho=SPAN, W=WIDE, H=TALL, shift=(0, -(TALL / 2 - 88 - i * ROW) / WIDE)), [((0.0, L, lambda x: d['height']), 0)], (L - R, R), {**G['BAR'], 'floor': (.24, .5), 'panes': []}, depth=d['depth'], cap=(d['cap'], d['capRound']), marks={'왼': (0, 0, .5), '오': (L, 0, .5), '가득': (FULL, 0, .5)})


for w in WANT:                                                            # 「소리-4」처럼 번호를 붙이면 그 막대 하나만 다시 굽는다
    k, _, i = w.partition('-')
    {'표지': cover, '열여덟': eighteen, '넷': four, '소리': sounds, '끝': last}[k](*([int(i)] if i else []))
