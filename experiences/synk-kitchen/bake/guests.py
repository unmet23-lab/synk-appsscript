# 손님을 부분으로 나눠 굽는다: 몸, 얼굴 없는 머리, 눈 모양마다의 얼굴 조각, 잎이나 귀, 팔. 앱이 이어 붙여 움직인다.
#   node experiences/synk-games/bake.mjs <이 파일> -- <나갈 폴더> --who yuzu [--spp 160] [--scale 1] [--hair 1] [--only head,face_joy] [노야만: --neck 19,10,0 --tint 0.50,0.62,1.02 --try]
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
# 노야의 꼬리: 엉덩이 뒤에서 나와 몸 옆으로 솟고, 크림색 끝이 몸 쪽으로 도톰하게 말린다(선반 위로 보인다)
TAIL = [(0.10, 0.205, 0.075, 0.050), (0.215, 0.300, 0.085, 0.0600), (0.350, 0.300, 0.140, 0.0625), (0.450, 0.255, 0.260, 0.0630), (0.495, 0.220, 0.400, 0.0630), (0.505, 0.205, 0.530, 0.0640),
        (0.512, 0.200, 0.640, 0.0670), (0.530, 0.195, 0.740, 0.0690), (0.532, 0.190, 0.830, 0.0660), (0.492, 0.185, 0.898, 0.0585), (0.430, 0.182, 0.905, 0.0480), (0.396, 0.180, 0.862, 0.0350)]
if WH:
    f = WH.phone()
    f.root.location, f.root.scale = SEAT[:3], (SEAT[3],) * 3
elif who == 'noya':
    import noya2 as NY          # 12-25에 유호님이 고르신, 홈페이지에 있는 노야
    NY.HAIR = FR.HAIR
    NY.rest, NY.napping = lambda: TAIL, lambda *a, **k: []          # 자는 몸은 쓰지 않는다
    # 카메라가 27도쯤 위에서 내려다본다. 홈페이지 사진의 얼굴이 같은 각으로 보이게 고개를 그만큼 든다
    UP, TO, SIDE_ = (float(v) for v in opt('--neck', '19,10,0').split(','))
    NY.TOWARD = Matrix.Rotation(R(TO), 3, 'Z') @ Matrix.Rotation(R(-UP), 3, 'X') @ Matrix.Rotation(R(-SIDE_), 3, 'Y')
    k = tuple(float(v) for v in opt('--tint', '0.50,0.62,1.02').split(','))          # 노란 전구 밑에서도 홈페이지의 남색으로 보이게 털을 푸르고 깊게 한다
    NY.FELT = {a: NY.tint(c, k) for a, c in NY.FELT.items()}
    NY.SHEEN = (NY.SHEEN[0], '#9AA6EE', NY.SHEEN[2])
    NY.IRIS, NY.SUNK = (0.92, 0.74, 0.42), 1.25          # 눈은 레몬빛으로 뜨지 않게 호박빛을 깊게
    f = NY.noya(None, SEAT[:3], SEAT[3])
    f.show('chic')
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
GLOW = []          # 스스로 빛나는 것(소켓, 세기). 가게 불빛 장에만 담는다


def shoot(name, show, groups=('base',), pad=0.012, pivot=None, box=None, extra=None, cut=(), on=False, veil=()):
    """show에 든 것만 눈에 보이게 하고 그 둘레만 굽는다. 나머지는 그늘을 드리운다. cut에 든 것은 앞을 가린 만큼 도려낸다. veil에 든 것은 가게 불빛 장에서 그늘도 되비침도 주지 않는다."""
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
        for sk, v in GLOW:
            sk.default_value = v if g == 'base' else 0.0
        for o in veil:
            o.visible_shadow = o.visible_diffuse = g != 'base'
        r.filepath = os.path.join(out, f'{who}_{name}_{g}.exr')
        bpy.ops.render.render(write_still=True)
    for o in veil:
        o.visible_shadow = o.visible_diffuse = True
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


def spot(ob, P, pad=0.006):
    """점들을 모두 담는 화면의 네모"""
    Q = [uv(world(ob, p)) for p in P]
    return (min(q[0] for q in Q) - pad, min(q[1] for q in Q) - pad * 0.46, max(q[0] for q in Q) + pad, max(q[1] for q in Q) + pad * 0.46)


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
    if '--try' in A:
        shoot('all', tree(f.root))
        raise SystemExit
    # 몸과 머리가 한 겉면이다. 머리를 둘러싼 공 모양으로 목을 갈라, 머리 장은 목을 따라 서서히 옅어지고 몸 장은 턱 밑까지 이어진다.
    # 겹친 자리의 빛이 같아 가만히 있을 때는 한 장과 똑같고, 고개를 까딱여도 이음매가 보이지 않는다
    K, BALLS = SEAT[3], f.parts['balls']
    mid, axis = world(f.body, NY.HEAD), world(f.body, (0.026, 0.016, 0.640))
    IN, OUT, STUB = 0.268 * K, 0.345 * K, 0.232 * K          # 머리 장이 또렷한 데까지, 다 옅어지는 데, 몸 장이 시작되는 데

    def split(h):
        """털을 뿌리 자리로 넷(머리, 목, 몸, 목 뒤편)으로 나눈다. 안 보이는 털 수백 올을 빛이 뚫고 가다 까맣게 막히거나, 투명해진 목 너머로 뒤편이 비치지 않게 한다"""
        p, n, steps = L.ROOT[h.name]
        co = np.empty(len(h.data.points) * 3, np.float32)
        h.data.position_data.foreach_get('vector', co)
        r = np.empty(len(h.data.points), np.float32)
        h.data.attributes['radius'].data.foreach_get('value', r)
        co, r = co.reshape(-1, steps, 3), r.reshape(-1, steps)
        d = np.linalg.norm(p - np.array(NY.HEAD), axis=1)
        side = np.hypot(p[:, 0] - 0.026, p[:, 1] - 0.016)
        face_ = (p[:, 2] > NY.HEAD.z - 0.09) | (d < 0.212) | ((p[:, 2] > 0.52) & (side > np.interp(p[:, 2], (0.52, 0.66), (0.245, 0.190))))
        eye_ = np.array(f.body.matrix_world.inverted() @ cam.location) - p
        away_ = (n * eye_).sum(1) / np.linalg.norm(eye_, axis=1) < -0.30
        zone = np.where(face_, 0, np.where(d < 0.372, np.where(away_, 3, 1), 2))
        res = []
        for z in range(4):
            k = zone == z
            cu = bpy.data.hair_curves.new(f'{h.name}_{z}')
            cu.add_curves([steps] * int(k.sum()))
            cu.position_data.foreach_set('vector', co[k].ravel())
            (cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')).data.foreach_set('value', r[k].ravel())
            cu.materials.append(h.data.materials[0])
            o = bpy.data.objects.new(f'{h.name}_{z}', cu)
            L.link(o, h.parent)
            res.append(o)
        bpy.data.objects.remove(h)
        return res
    coat = [split(h) for h in f.parts['fur']]
    top, neck, low = ({c[z] for c in coat} for z in range(3))
    MODE = []
    for nm in ('noya_felt', 'noya_yarn', 'noya_lint'):          # 눈에만 비치게 한다. 그늘과 되비침은 그대로다
        nt = bpy.data.materials['MAT-' + nm].node_tree
        o = next(q for q in nt.nodes if q.type == 'OUTPUT_MATERIAL')
        last = o.inputs['Surface'].links[0].from_socket

        def M(op, a, b=None, clamp=False):
            q = nt.nodes.new('ShaderNodeMath')
            q.operation, q.use_clamp = op, clamp
            for sk, v in zip(q.inputs, (a, b)):
                if v is None:
                    continue
                if isinstance(v, (int, float)):
                    sk.default_value = v
                else:
                    nt.links.new(v, sk)
            return q.outputs[0]
        geo, away_, sep = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath'), nt.nodes.new('ShaderNodeSeparateXYZ')
        away_.operation = 'DISTANCE'
        away_.inputs[1].default_value = mid
        nt.links.new(geo.outputs['Position'], away_.inputs[0])
        nt.links.new(geo.outputs['Position'], sep.inputs[0])
        d, high = away_.outputs['Value'], M('GREATER_THAN', sep.outputs['Z'], mid.z)
        ramp = nt.nodes.new('ShaderNodeMapRange')
        ramp.interpolation_type = 'SMOOTHERSTEP'
        for k, v in (('From Min', IN), ('From Max', OUT), ('To Min', 1.0), ('To Max', 0.0)):
            ramp.inputs[k].default_value = v
        nt.links.new(d, ramp.inputs['Value'])
        mode = nt.nodes.new('ShaderNodeValue')
        mode.outputs[0].default_value = 0.0
        MODE.append(mode)
        head_ = M('MULTIPLY', M('MAXIMUM', ramp.outputs['Result'], high), M('SUBTRACT', 1.0, geo.outputs['Backfacing']))          # 투명해진 앞면 너머로 안쪽이 비치지 않게
        flat, side = nt.nodes.new('ShaderNodeCombineXYZ'), nt.nodes.new('ShaderNodeVectorMath')          # 목의 한가운데에서 옆으로 잰 거리. 뺨과 귀 조각이 몸 장에 남지 않게 한다
        side.operation = 'DISTANCE'
        side.inputs[1].default_value = (axis.x, axis.y, 0.0)
        for ax in 'XY':
            nt.links.new(sep.outputs[ax], flat.inputs[ax])
        nt.links.new(flat.outputs[0], side.inputs[0])
        wide, low_ = nt.nodes.new('ShaderNodeMapRange'), axis.z - 0.12 * K          # 목은 위로 갈수록 가늘다
        for k, v in (('From Min', low_), ('From Max', axis.z + 0.02 * K), ('To Min', 0.245 * K), ('To Max', 0.190 * K)):
            wide.inputs[k].default_value = v
        nt.links.new(sep.outputs['Z'], wide.inputs['Value'])
        cheek = M('MULTIPLY', M('GREATER_THAN', side.outputs['Value'], wide.outputs['Result']), M('GREATER_THAN', sep.outputs['Z'], low_))
        nape = M('GREATER_THAN', sep.outputs['Z'], mid.z - 0.10 * K)
        body_ = M('SUBTRACT', 1.0, M('MAXIMUM', M('MAXIMUM', nape, cheek), M('LESS_THAN', d, STUB)))
        see = M('ADD', M('MULTIPLY', M('COMPARE', mode.outputs[0], 1.0), head_), M('MULTIPLY', M('COMPARE', mode.outputs[0], 2.0), body_), True)
        see = M('ADD', see, M('COMPARE', mode.outputs[0], 0.0), True)
        cam_ = nt.nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray']
        mx, tr = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeBsdfTransparent')
        nt.links.new(M('MULTIPLY', cam_, M('SUBTRACT', 1.0, see)), mx.inputs[0])
        # 몸 장에서 갈라진 목 안쪽은 턱 밑의 그늘진 털색으로 채운다. 고개를 까딱일 때 까만 구멍이 비치지 않는다
        ins, shade = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeEmission')
        shade.inputs['Color'].default_value, shade.inputs['Strength'].default_value = (0.46, 0.44, 1.0, 1.0), 0.062
        nt.links.new(M('MULTIPLY', M('MULTIPLY', cam_, geo.outputs['Backfacing']), M('COMPARE', mode.outputs[0], 2.0)), ins.inputs[0])
        nt.links.new(last, ins.inputs[1])
        nt.links.new(shade.outputs[0], ins.inputs[2])
        nt.links.new(ins.outputs[0], mx.inputs[1])
        nt.links.new(tr.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], o.inputs['Surface'])
    L.scene().cycles.transparent_max_bounces = 64
    for m in bpy.data.materials:
        if m.name.startswith('MAT-noya_iris'):
            nt, b = m.node_tree, next(q for q in m.node_tree.nodes if q.type == 'BSDF_PRINCIPLED')
            q, sk = nt.nodes.new('ShaderNodeMath'), b.inputs['Emission Strength']
            q.operation = 'MULTIPLY'
            nt.links.new(sk.links[0].from_socket, q.inputs[0])
            nt.links.new(q.outputs[0], sk)
            GLOW.append((q.inputs[1], 1.0))
        elif m.name == 'MAT-noya_shine':
            e = next(q for q in m.node_tree.nodes if q.type == 'EMISSION').inputs['Strength']
            GLOW.append((e, e.default_value))

    def part(v):
        for m in MODE:
            m.outputs[0].default_value = v
    META.update(map=dict(warm='chic', joy='sleep', wow='alert', droop='sleep', line='chic', wink='chic'), blink='sleep')
    tail = tree(*f.parts['tail'])
    skin = lambda k: tree(f.eyes[k])
    pivot = world(f.body, (0.022, 0.016, 0.640))
    veil = {o for o in bpy.data.objects if o.type == 'MESH' and o not in tree(f.root)}          # 조리대와 통. 붉은 고추장 빛이 가슴에 얼룩지고 그늘이 각지게 지지 않게 한다
    shoot('tail', tail, pivot=world(f.body, (0.470, 0.25, 0.300)), veil=veil)
    part(2.0)
    trunk = dict(box=spot(f.body, [(x, y, z) for x in (-0.36, 0.36) for y in (-0.36, 0.36) for z in (0.0, 0.76)]))
    hide_ = {o for o in skin('chic') if o.type == 'MESH'}
    shoot('body', hide_ | neck | low, **trunk)
    shoot('body_open', hide_ | neck | low, veil=veil, **trunk)
    META['open'] = 0.90          # 조리대의 그늘은 아랫배에 조금만 남긴다
    META['mend'] = 0.30          # 묶을 때 목 속의 까만 자리를 둘레의 털빛으로 메운다
    META.update(tuck=1, ruddy=1.6, seat=-0.13)          # 목이 길어 머리도 늘 조리대 뒤에 있고, 털이 짙어 매울 때 붉은빛을 더 얹는다. 꼬리가 오른쪽으로 나와 있으니 조금 왼쪽에 앉는다
    part(1.0)
    HM = NY.lean()
    at = lambda q: NY.HEAD + HM @ Vector(q)
    whole = spot(f.body, [at((x, y, z)) for x in (-0.30, 0.30) for y in (-0.24, 0.22) for z in (-0.20, 0.36)] + [(x, y, 0.56) for x in (-0.22, 0.24) for y in (-0.22, 0.24)])
    eyes_ = spot(f.body, [at((s * NY.EYE[0] + a, NY.EYE[1] - 0.05, NY.EYE[2] + b)) for s in (-1, 1) for a in (-0.128, 0.128) for b in (-0.128, 0.128)])
    c, e, t, b = uv(world(f.body, at((0, 0, 0)))), uv(world(f.body, at((NY.AX, 0, 0)))), uv(world(f.body, at((0, 0, NY.UPZ)))), uv(world(f.body, at((0, 0, -NY.DNZ))))
    ball = dict(ball=[c[0], (t[1] + b[1]) / 2, abs(e[0] - c[0]) * 1.06, abs(t[1] - b[1]) / 2 * 1.04])
    show = lambda k: skin(k) | tree(BALLS[k]) | top | neck
    f.show('chic')
    shoot('head', show('chic'), ('base', 'fire'), pivot=pivot, extra=ball, box=whole, veil=veil)
    META['faces'] = list(f.eyes)
    for k in f.eyes:
        f.show(k)
        shoot('face_' + k, show(k), box=eyes_, veil=veil)
    f.show('chic')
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
