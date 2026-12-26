# 손님을 부분으로 나눠 굽는다: 몸, 얼굴 없는 머리, 눈 모양마다의 얼굴 조각, 잎이나 귀, 팔. 앱이 이어 붙여 움직인다.
#   node experiences/synk-games/bake.mjs <이 파일> -- <나갈 폴더> --who yuzu [--spp 160] [--scale 1] [--hair 1] [--only head,face_joy] [--lib <noya2.py가 있는 폴더>]
import os, sys, time, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
import shop as S
import friends as FR
L = S.L
R = math.radians
A = sys.argv[sys.argv.index('--') + 1:]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
t0 = time.time()
out, who = A[0], opt('--who', 'yuzu')
spp, scale = int(opt('--spp', '160')), float(opt('--scale', '1'))
only = opt('--only')
only = only.split(',') if only else None
os.makedirs(out, exist_ok=True)
FR.HAIR = float(opt('--hair', '1'))
lay = S.LAY['p']
WH = None
if who == 'phone':          # SYNK LEVEL의 손님은 전화기다. 흰 옷의 자리와 빛에서 굽는다
    import white as WH
    WH.wear()
RES = tuple(int(round(v * scale)) for v in lay['res'])
NIGHT, BULBS = float(opt('--night', '1.0' if WH else '0.45')), float(opt('--bulbs', '1.0' if WH else '1.5'))       # 불이 켜진 가게의 빛 섞임

L.reset()
L.setup_render(RES, spp, transparent=True)
L.scene().cycles.adaptive_threshold = 0.008
S.counter(lay)
S.pan()
lit = S.lights(lay, dict(night=NIGHT, bulbs=BULBS, flame=1.0, fire=1.0))
cam = S.make_camera(lay)
for o in list(bpy.data.objects):
    if o.name.startswith(('bulb', 'sock', 'cord', 'fil', 'flames')) and o.type != 'LIGHT':
        bpy.data.objects.remove(o)
lit.g['flame'] = [x for x in lit.g['flame'] if x[0] != 'show']
lit.g['bulbs'] = [x for x in lit.g['bulbs'] if x[0] != 'glow']
shop = [o for o in bpy.data.objects if o.type in ('MESH', 'CURVE', 'CURVES')]
for o in shop:
    o.visible_camera = False          # 가게는 그늘과 되비침만 준다
# 손님마다 앉는 자리와 크기. 키가 달라도 얼굴이 화면의 같은 높이쯤에 온다
SEAT = dict(yuzu=(0.0, 1.60, -0.215, 1.06), mongle=(0.0, 1.62, -0.215, 1.06), solio=(0.0, 1.62, -0.262, 1.0), noya=(-0.02, 1.62, -0.520, 1.22), bito=(0.0, 1.58, -0.360, 1.30), moru=(0.0, 1.68, -0.360, 0.90), phone=(0.0, 1.20, 0.10, 0.82))[who]
key = L.lamp('face', 'AREA', 0.0 if WH else float(opt('--face', '26')), (1.0, 0.90, 0.76), loc=(0.10, -0.55, 0.95), aim=(0, 1.6, 0.45), size=1.3)
key.visible_camera = False
key.visible_glossy = who not in ('solio', 'bito')          # 매끈한 얼굴 한가운데에 네모난 빛이 비치면 코처럼 보인다
lit.g['bulbs'].append(('lamp', key, key.data.energy))
if who == 'solio':
    # 검은 구에는 부드러운 빛 한 점과 가장자리 빛만 맺힌다. 알전구 둘이 비치면 눈이 넷으로 보인다
    for o in bpy.data.objects:
        if o.type == 'LIGHT' and (o.name.startswith('bulbL') or o.name == 'moon'):
            o.visible_glossy = False
    for o in shop:
        if o.name.startswith(('pan', 'burner', 'counter', 'tray')):
            o.visible_glossy = False
    soft = L.lamp('soft', 'AREA', 15, (1.0, 0.87, 0.69), loc=(-1.27, 2.02, 2.10), aim=(0, 1.62, 0.61), size=1.05)
    soft.visible_camera = soft.visible_diffuse = False
    lit.g['bulbs'].append(('lamp', soft, soft.data.energy))
# 노야의 꼬리: 엉덩이 뒤에서 나와 어깨 옆으로 솟았다가 끝이 바깥으로 말린다(크림색 끝이 선반 위로 보인다)
TAIL = [(0.270, 0.345, 0.100, 0.040), (0.385, 0.330, 0.150, 0.040), (0.470, 0.290, 0.290, 0.038), (0.500, 0.260, 0.460, 0.036), (0.470, 0.245, 0.620, 0.0345), (0.424, 0.240, 0.760, 0.0330),
        (0.430, 0.235, 0.890, 0.0315), (0.494, 0.230, 0.975, 0.0290), (0.562, 0.225, 0.972, 0.0240), (0.592, 0.222, 0.915, 0.0130)]
if WH:
    f = WH.phone()
    f.root.location, f.root.scale = SEAT[:3], (SEAT[3],) * 3
elif who == 'noya':
    if opt('--lib'):
        sys.path.append(opt('--lib'))
    import noya2 as NY          # 12-25에 유호님이 고르신 날렵한 노야
    NY.HAIR = FR.HAIR
    f = NY.noya(None, SEAT[:3], SEAT[3], tail=TAIL, nap=False)
else:
    f = FR.MAKE[who](None, SEAT[:3], SEAT[3])


def tree(*obs):
    s = set()
    for o in obs:
        s |= {o} | set(o.children_recursive)
    return s


# ───────────── 유주의 다른 눈: 갈색 실을 꼬아 붙인다(정본의 여섯 표정)
def yuzu_eyes(f):
    brown = L.yarn('yuzu_brown', '#6E3D1F', '#8A5230', '#532B13')
    HB = 0.40
    face_y = lambda x, z: -0.442 * math.sqrt(max(0.02, 1 - (x / 0.452) ** 2 - ((z - 0.70) / 0.405) ** 2)) + 0.040

    def strand(g, name, pts, seed, closed=False):
        rng = np.random.default_rng(seed)
        P = [Vector((x, face_y(x, z) - 0.008, z - HB)) for x, z in pts]
        L.tube(name + '_core', P, 0.0085, brown, g, res=5)
        K = L.Knit()
        ln = [0.0]
        for a, b in zip(P, P[1:]):
            ln.append(ln[-1] + (b - a).length)
        n = max(2, int(ln[-1] / 0.0125))
        for k in range(n + 1):
            q = ln[-1] * k / n
            i = min(len(P) - 2, max(0, int(np.searchsorted(ln, q)) - 1))
            w = (q - ln[i]) / (ln[i + 1] - ln[i])
            K.stitch(P[i].lerp(P[i + 1], w) + Vector((0, -0.006, 0)), (P[i + 1] - P[i]).normalized(), (0, -1, 0.05), 0.0235, 0.0130, rng, thick=0.85, slant=0.42)
        K.build(name, brown, g)
    line = lambda a, b, n=9: [(a[0] + (b[0] - a[0]) * i / (n - 1), a[1] + (b[1] - a[1]) * i / (n - 1)) for i in range(n)]
    X, Z = 0.138, 0.636
    g = f.eye('joy', f.head)            # > <
    for s in (-1, 1):
        strand(g, f'j{s}a', line((s * (X + 0.058), Z + 0.046), (s * (X - 0.046), Z)), 71 + s)
        strand(g, f'j{s}b', line((s * (X - 0.046), Z), (s * (X + 0.058), Z - 0.046)), 81 + s)
    g = f.eye('wow', f.head)            # 동그란 눈: 실로 꽉 채운다. 가운데를 비우면 고리나 구멍으로 보인다
    cream = L.yarn('yuzu_glint', '#FFF6E6', '#FFFFFF', '#EFE2CC')
    for s in (-1, 1):
        L.ball(f'wb{s}', 0.040, brown, g, (s * X, face_y(s * X, Z) + 0.010, Z - HB), (1, 0.55, 1.16), seg=32, rings=20)
        for k in range(5):                 # 안을 가로로 채우고, 같은 실로 둥근 테를 둘러 끝을 감춘다
            z = (k - 2) * 0.0150
            w = 0.032 * math.sqrt(max(0.05, 1 - (z / 0.041) ** 2))
            strand(g, f'w{s}{k}', line((s * X - w, Z + z), (s * X + w, Z + z), 7), 91 + s + 7 * k)
        strand(g, f'wr{s}', [(s * X + 0.039 * math.cos(a), Z + 0.046 * math.sin(a)) for a in np.linspace(-1.2, -1.2 + 2 * math.pi, 27)], 61 + s)
        strand(g, f'wg{s}', line((s * X - 0.020, Z + 0.024), (s * X - 0.008, Z + 0.027), 3), 131 + s)
        for o in g.children:
            if o.name.startswith(f'wg{s}'):
                o.data.materials.clear()
                o.data.materials.append(cream)
                o.location.y -= 0.013
    g = f.eye('droop', f.head)          # 아래로 휜 눈
    for s in (-1, 1):
        strand(g, f'd{s}', [(s * X + u * 0.064, Z - 0.022 + 0.034 * u * u) for u in np.linspace(-1, 1, 15)], 101 + s)
    g = f.eye('line', f.head)           # 한 줄 눈
    for s in (-1, 1):
        strand(g, f'l{s}', line((s * (X + 0.060), Z + 0.010), (s * (X - 0.056), Z - 0.004)), 111 + s)
    g = f.eye('wink', f.head)           # 왼눈은 웃고 오른눈은 찡긋
    strand(g, 'k0', [(-X + u * 0.068, 0.628 + 0.042 * (1 - u * u) - 0.014) for u in np.linspace(-1, 1, 15)], 121)
    strand(g, 'k1a', line((X + 0.060, Z + 0.030), (X - 0.048, Z - 0.004)), 122)
    strand(g, 'k1b', line((X - 0.048, Z - 0.004), (X + 0.052, Z - 0.034)), 123)


def face(k):
    for n, g in f.eyes.items():
        g.location = (0, 0, 0) if n == k else (0, 0, 60)
    bpy.context.view_layer.update()


def world(ob, p):
    bpy.context.view_layer.update()
    return ob.matrix_world @ Vector(p)


def uv(p):
    q = world_to_camera_view(L.scene(), cam, Vector(p))
    return (q[0], q[1])


META = dict(who=who, parts={}, faces=[], light=[NIGHT, BULBS])
mp = os.path.join(out, f'{who}.json')
if os.path.exists(mp):
    META = json.load(open(mp, encoding='utf-8'))


ledge = bpy.data.objects['ledge']


def shoot(name, show, groups=('base',), pad=0.012, pivot=None, box=None, extra=None, cut=(), on=False):
    """show에 든 것만 눈에 보이게 하고 그 둘레만 굽는다. 나머지는 그늘을 드리운다. cut에 든 것은 앞을 가린 만큼 도려낸다."""
    if only and name not in only:
        return
    allv = [o for o in tree(f.root) if o.type in ('MESH', 'CURVE', 'CURVES')]
    ledge.visible_camera = ledge.is_holdout = on          # 선반에 얹은 손: 선반 밑으로 들어간 데는 도려낸다
    for o in allv:
        o.visible_camera = o in show or o in cut
        o.is_holdout = o in cut
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    if box is None:
        lo, hi = [9, 9], [-9, -9]
        for o in show:
            if o.type not in ('MESH', 'CURVE', 'CURVES') or o.hide_render:
                continue
            e = o.evaluated_get(dg)
            for c in e.bound_box:
                q = uv(e.matrix_world @ Vector(c))
                lo, hi = [min(a, b) for a, b in zip(lo, q)], [max(a, b) for a, b in zip(hi, q)]
        box = (lo[0] - pad, lo[1] - pad * 0.46, hi[0] + pad, hi[1] + pad * 0.46)
    # 화소에 딱 맞춘다
    W, H = RES
    px = [int(math.floor(box[0] * W)), int(math.floor(box[1] * H)), int(math.ceil(box[2] * W)), int(math.ceil(box[3] * H))]
    px = [max(0, px[0]), max(0, px[1]), min(W, px[2]), min(H, px[3])]
    box = (px[0] / W, px[1] / H, px[2] / W, px[3] / H)
    r = L.scene().render
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = box
    r.image_settings.file_format = 'OPEN_EXR'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '16'
    for g in groups:
        lit.only(*(('night', 'bulbs') if g == 'base' else (g,)))
        r.filepath = os.path.join(out, f'{who}_{name}_{g}.exr')
        bpy.ops.render.render(write_still=True)
    m = dict(box=box, groups=list(groups))
    if pivot is not None:
        m['pivot'] = uv(pivot)
        m['depth'] = round((Vector(pivot) - cam.location).length, 4)
    if extra:
        m.update(extra)
    META['parts'][name] = m
    json.dump(META, open(mp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('RENDERED', name, px[2] - px[0], 'x', px[3] - px[1], round(time.time() - t0, 1), flush=True)


def ball_of(ob, c, rx, rz, y=0.0):
    """머리의 둥근 테두리(화면 자리). 앱이 고개를 돌릴 때 쓰는 타원"""
    m, e = uv(world(ob, c)), uv(world(ob, (c[0] + rx, c[1], c[2])))
    t, b = uv(world(ob, (c[0], c[1] + y, c[2] + rz))), uv(world(ob, (c[0], c[1] - y, c[2] - rz)))
    return dict(ball=[m[0], (t[1] + b[1]) / 2, e[0] - m[0], (t[1] - b[1]) / 2])


def box_of(ob, x, y, z0, z1):
    P = [uv(world(ob, (a, y, b))) for a in (-x, x) for b in (z0, z1)]
    return (min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P))


def away(*obs):
    """몸과 머리를 구울 때 팔을 멀리 치운다. 팔의 그늘이 몸에 구워지면 팔을 들 때 까만 자국이 남는다"""
    for o in obs:
        o.location.z += 60
    bpy.context.view_layer.update()


def alone(name, show, hide, **k):
    """그릇을 든 손: 머리와 몸을 치우고 손만 온전히 굽는다. 파고든 자리를 도려내면 톱니가 남고, 그대로 두면 까맣게 구워진다"""
    was = {o: o.hide_render for o in hide}
    for o in hide:
        o.hide_render = True
    shoot(name, show, **k)
    for o, v in was.items():
        o.hide_render = v
    bpy.context.view_layer.update()


def torso(body, head, arms):
    """몸 한 장. 팔은 치우고, 머리와 조리대의 그늘은 있는 것과 없는 것 두 장을 구워 묶을 때 섞는다. 그늘만 구우면 몸이 튀어 오를 때 까만 구멍이 보인다"""
    away(*arms)
    shoot('body', body)
    veil = head | {o for o in bpy.data.objects if o.type == 'MESH' and o not in tree(f.root)}
    for o in veil:
        o.visible_shadow = False
    shoot('body_open', body)
    for o in veil:
        o.visible_shadow = True
    for o in arms:
        o.location.z -= 60
    bpy.context.view_layer.update()


def heads(head, pivot, ball, box, first, pose=None, cut=()):
    """얼굴 없는 머리 한 장과 눈 모양마다의 얼굴 조각. pose(k)가 있으면 눈알을 굴리는 따위의 자세를 잡는다"""
    pose = pose or face
    names = list(pose.names) if hasattr(pose, 'names') else list(f.eyes)
    eyes = set().union(*[tree(g) for g in f.eyes.values()])
    pose(first)
    shoot('head', head | eyes, ('base', 'fire'), pivot=pivot, extra=ball, cut=cut)
    META['faces'] = names
    for k in names:
        pose(k)
        shoot('face_' + k, head | eyes, box=box, cut=cut)
    pose(first)


def mongle_eyes(f):
    """정본의 표정 가운데 모형에 없던 셋: 놀라 커진 구슬 눈, 한 줄 눈, 찡긋"""
    hit = L.on_mesh(f.parts['skin'])
    bead, char = bpy.data.materials['MAT-bead'], bpy.data.materials['MAT-mongle_charcoal']

    def felt(g, name, arc):
        s = L.strip(name, arc, 0.0165, hit, char, g, lift=0.02, taper=0.25)
        L.fur(s, int(260 * FR.HAIR), 0.02, 0.0009, char, lift=0.5, seed=5, name='f')
    g = f.eye('wow', f.body)
    for x in (-0.172, 0.172):
        p, nn = hit(x, 0.650)
        L.ball(f'mongle_big{x}', 0.076, bead, g, p - nn * 0.004, seg=48, rings=32)
    g = f.eye('line', f.body)
    for x in (-0.172, 0.172):
        felt(g, f'mongle_line{x}', [(x + u * 0.062, 0.642) for u in np.linspace(-1, 1, 13)])
    g = f.eye('wink', f.body)
    p, nn = hit(-0.172, 0.645)
    L.ball('mongle_winkbead', 0.055, bead, g, p + nn * 0.002, seg=48, rings=32)
    felt(g, 'mongle_wink', [(0.172 + u * 0.066, 0.625 + 0.052 * (1 - u * u)) for u in np.linspace(-1, 1, 17)])


print('BUILT', round(time.time() - t0, 1), flush=True)
if who == 'phone':
    # 몸은 뒤로 도는 선, 머리는 전화기, 잎은 수화기다. 수화기가 말마다 들썩인다
    META.update(map=dict(warm='off', joy='on', wow='on', droop='dim', line='red', wink='on'), still=1)
    cable = {bpy.data.objects['phone_cord']}
    eyes = set().union(*[tree(g) for g in f.eyes.values()])
    hand = tree(f.hand)
    base = tree(f.base) - eyes - cable
    face('off')
    ledge.visible_camera = False
    shoot('body', cable, cut=base)
    heads(base, world(f.base, (0, 0.03, 0.02)), ball_of(f.base, (0, -0.18, 0.20), 0.34, 0.20), box_of(f.base, 0.165, -0.235, 0.085, 0.330), 'off', cut=set())
    shoot('leaf', hand, ('base', 'fire'), pivot=world(f.hand, (0, 0, -0.06)))
elif who == 'mongle':
    # 팔이 없는 펠트 덩이. 온몸이 머리다. 선반 뒤에 늘 머문다
    mongle_eyes(f)
    f.body.rotation_euler = (R(-11), 0, 0)
    META.update(behind=1, map=dict(warm='open', joy='joy', wow='wow', droop='sleep', line='line', wink='wink'), blink='sleep')
    heads(tree(f.root) - set().union(*[tree(g) for g in f.eyes.values()]), world(f.body, (0, 0, 0.32)), ball_of(f.body, (0, -0.10, 0.62), 0.44, 0.36), box_of(f.body, 0.31, -0.42, 0.535, 0.765), 'open')
elif who == 'solio':
    # 떠 있는 검은 구. 불빛 눈
    f.body.rotation_euler = (R(-13), 0, 0)
    META.update(map=dict(warm='calm', joy='joy', wow='alert', droop='sleep', line='focus', wink='joy'), blink='sleep', float=1)
    heads(tree(f.root) - set().union(*[tree(g) for g in f.eyes.values()]), world(f.body, (0, 0, -0.30)), ball_of(f.body, (0, 0, 0), 0.475, 0.475), box_of(f.body, 0.235, -0.45, -0.085, 0.155), 'calm')
elif who == 'noya':
    f.head.rotation_euler = (R(-12), R(-7), 0)
    eyes = set().union(*[tree(g) for g in f.eyes.values()])
    tail = tree(*f.parts['tail'])
    head = tree(f.head) - eyes
    META.update(map=dict(warm='chic', joy='sleep', wow='alert', droop='sleep', line='chic', wink='chic'), blink='sleep')
    face('chic')
    shoot('tail', tail, pivot=world(f.body, (0.480, 0.26, 0.400)))
    shoot('body', tree(f.root) - tree(f.head) - tail)
    heads(head, world(f.body, (0.0, -0.01, 0.80)), ball_of(f.head, (0, 0, 0.075), 0.22, 0.17), box_of(f.head, 0.245, -0.16, -0.065, 0.165), 'chic')
elif who == 'bito':
    f.head.rotation_euler = (R(1) - R(21), R(-5), 0)
    eyes = set().union(*[tree(g) for g in f.eyes.values()])
    head = tree(f.head) - eyes
    arms = {s: tree(f.parts[f'arm{s}']) for s in (-1, 1)}
    body = tree(f.root) - tree(f.head) - arms[-1] - arms[1]
    META.update(map=dict(warm='ready', joy='joy', wow='alert', droop='sleep', line='focus', wink='wink'), blink='sleep')

    def arm(s, rx, ry, rz):
        f.parts[f'arm{s}'].rotation_euler = (R(rx), R(ry), R(rz))
    sh = [f.parts['arm-1'], f.parts['arm1']]
    away(*sh)
    face('ready')
    shoot('body', body)
    heads(head, world(f.head, (0, 0, 0.03)), ball_of(f.head, (0, 0, 0.258), 0.356, 0.272), box_of(f.head, 0.235, -0.30, 0.050, 0.275), 'ready')
    for o in sh:
        o.location.z -= 60
    for s in (-1, 1):
        arm(s, -87, 0, -s * 10)
    for s in (-1, 1):
        n = 'l' if s < 0 else 'r'
        root = lambda: world(f.parts[f'arm{s}'], (0, 0, 0))
        shoot('rest_' + n, arms[s], pivot=root(), on=True, cut=body)
        arm(s, -138, 0, s * 36)
        shoot('up_' + n, arms[s], pivot=root(), cut=head | eyes | body)
        arm(s, -112, 0, -s * 24)
        alone('hold_' + n, arms[s], head | eyes | body, pivot=root())
        META['hold'] = [round(abs(v), 4) for v in world(f.parts[f'arm{s}'], (0, 0, -0.20))]
        arm(s, -87, 0, -s * 10)
elif who == 'moru':
    f.head.rotation_euler = (R(2) - R(13), R(-4), 0)
    eyes = set().union(*[tree(g) for g in f.eyes.values()])
    head = tree(f.head) - eyes
    arms = {s: tree(f.parts[f'up{s}'], f.parts[f'lo{s}']) for s in (-1, 1)}
    body = tree(f.root) - tree(f.head) - arms[-1] - arms[1]
    META.update(map=dict(warm='front', joy='up', wow='up', droop='sleep', line='side', wink='side'), blink='sleep')
    AT = dict(rest=(0.225, -0.45, 0.640), up=(0.640, -0.26, 1.300), hold=(0.310, -0.52, 0.850), hide=(0.150, -0.590, 1.000), sign=(0.430, -0.62, 0.650))
    MOVE = dict(sign=-0.105)          # 팻말은 그릇을 비켜 왼쪽으로 든다

    def put(k):
        for s in (-1, 1):
            tip = f.reach(s, (s * AT[k][0] + MOVE.get(k, 0),) + AT[k][1:])
            if k == 'hold':
                bpy.context.view_layer.update()
                META['hold'] = [round(abs(v), 4) for v in world(f.body, tuple(tip))]
        f.crease()

    def look(k):
        face('sleep' if k == 'sleep' else 'open')
        f.look(dict(front=0, side=-32, up=0).get(k, 0), dict(front=2, side=2, up=9).get(k, 0))
        bpy.context.view_layer.update()
    look.names = ['front', 'side', 'up', 'sleep']
    limbs = [f.parts[f'{k}{s}'] for s in (-1, 1) for k in ('up', 'lo')]
    put('rest')
    away(*limbs)
    f.crease()
    look('front')
    shoot('body', body)
    heads(head, world(f.head, (0, 0, -0.25)), ball_of(f.head, (0, -0.10, 0.045), 0.40, 0.42), box_of(f.head, 0.300, -0.44, -0.100, 0.205), 'front', look, cut=body)
    # 골판지 팻말: 목소리 대신 글로 주문한다. 눈만 팻말 위로 빼꼼 내민다
    m, n = L.new_mat('cardboard', '#C39A6B', rough=0.82, spec=0.25)
    if n:
        v = n.coord('Object')
        fine = n.noise(v, 46, 4, 0.65)
        n.to('Base Color', n.ramp(n.math('ADD', n.math('MULTIPLY', fine, 0.55), n.math('MULTIPLY', n.noise(v, 5, 3, 0.5), 0.45)), [(0.30, '#AD8254'), (0.55, '#C39A6B'), (0.75, '#D2AE82')]))
        n.to('Normal', n.bump(fine, 0.10, 0.004))
    sw, sh = 0.96, 0.455
    rng = np.random.default_rng(8)
    ring = []
    for (x0, z0), (x1, z1) in zip([(-1, -1), (1, -1), (1, 1), (-1, 1)], [(1, -1), (1, 1), (-1, 1), (-1, -1)]):
        for i in range(14):
            t = i / 14
            ring.append((sw / 2 * (x0 + (x1 - x0) * t) + rng.normal() * 0.0022, sh / 2 * (z0 + (z1 - z0) * t) + rng.normal() * 0.0022))
    bow = lambda x: 0.020 * (1 - (x / (sw / 2)) ** 2)
    V, F, nx, nz = [], [], 24, 10
    N = len(ring)
    for y in (-0.006, 0.006):
        V += [(x, y - bow(x), z) for x, z in ring]
    F += [(i, (i + 1) % N, N + (i + 1) % N, N + i) for i in range(N)]
    board = L.empty('sign', (-0.105, -0.715, 0.800), f.body, rot=(R(-26), R(-1.8), R(1.6)))
    L.mesh('sign_edge', V, F, m, board)
    for y in (-0.006, 0.006):
        P = [(sw / 2 * (2 * i / nx - 1), y - bow(sw / 2 * (2 * i / nx - 1)), sh / 2 * (2 * j / nz - 1)) for j in range(nz + 1) for i in range(nx + 1)]
        L.mesh(f'sign{y}', P, [((nx + 1) * j + i, (nx + 1) * j + i + 1, (nx + 1) * (j + 1) + i + 1, (nx + 1) * (j + 1) + i) for j in range(nz) for i in range(nx)], m, board)
    put('sign')
    shoot('sign', tree(board), pivot=world(board, (0, 0, -sh / 2)), extra=dict(quad=[uv(world(board, (sw / 2 * a, -0.012, sh / 2 * b))) for a, b in ((-0.90, 0.84), (0.90, 0.84), (0.90, -0.84), (-0.90, -0.84))]))
    board.location.z += 60
    for k in ('rest', 'up', 'hold', 'hide', 'sign'):
        put(k)
        for s in (-1, 1):
            shoot(f"{k}_{'l' if s < 0 else 'r'}", arms[s], pivot=world(f.body, tuple(f.sh[s])), on=k == 'rest', cut=body if k == 'rest' else head | eyes | body)
    put('rest')
elif who == 'yuzu':
    yuzu_eyes(f)
    HB = 0.40
    f.head.rotation_euler = (R(1) - R(17), 0, 0)       # 카메라를 올려다본다
    leaf, stem = f.parts['leaf'], f.parts['stem']
    top = tree(stem)
    eyes = set().union(*[tree(g) for g in f.eyes.values()])
    head = tree(f.head) - top - eyes
    arms = {s: tree(f.parts[f'arm{s}']) for s in (-1, 1)}
    body = tree(f.root) - tree(f.head) - arms[-1] - arms[1]

    def arm(s, rx, ry, rz):
        f.parts[f'arm{s}'].rotation_euler = (R(rx), R(ry), R(rz))
    for s in (-1, 1):
        arm(s, -86, 0, -s * 14)                      # 선반에 얹은 팔
    neck = world(f.head, (0, 0, 0.02))
    # 머리의 동그란 테두리: 앱이 고개를 돌릴 때 쓰는 타원
    c = uv(world(f.head, (0, 0, 0.715 - HB)))
    e = uv(world(f.head, (0.44, 0, 0.715 - HB)))
    t = uv(world(f.head, (0, 0, 1.06 - HB)))
    b = uv(world(f.head, (0, -0.10, 0.40 - HB)))
    ball = dict(ball=[c[0], (t[1] + b[1]) / 2, e[0] - c[0], (t[1] - b[1]) / 2])
    face('warm')
    torso(body, tree(f.head), [f.parts['arm-1'], f.parts['arm1']])
    shoot('head', head | tree(f.eyes['warm']), ('base', 'fire'), pivot=neck, extra=ball)
    P = [uv(world(f.head, (x, -0.42, z - HB))) for x in (-0.245, 0.245) for z in (0.535, 0.745)]
    fb = (min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P))
    META['faces'] = [k for k in f.eyes]
    for k in f.eyes:
        face(k)
        shoot('face_' + k, head | tree(f.eyes[k]), box=fb)
    face('warm')
    shoot('leaf', top, ('base', 'fire'), pivot=world(stem, (0, 0, 0)), cut=head)
    for s in (-1, 1):
        n = 'l' if s < 0 else 'r'
        root = lambda: world(f.parts[f'arm{s}'], (0, 0, 0))
        shoot('rest_' + n, arms[s], pivot=root(), on=True)
        arm(s, -132, 0, -s * -34)                    # 번쩍 든 팔
        shoot('up_' + n, arms[s], pivot=root(), cut=head | body)
        arm(s, -118, 0, -s * 30)                     # 얼굴 앞으로 가져온 팔
        alone('hold_' + n, arms[s], tree(f.head) | body, pivot=root(), extra=dict(tip=uv(world(f.parts[f'arm{s}'], (0, 0, -0.25)))))
        arm(s, -86, 0, -s * 14)
print('DONE', round(time.time() - t0, 1))
