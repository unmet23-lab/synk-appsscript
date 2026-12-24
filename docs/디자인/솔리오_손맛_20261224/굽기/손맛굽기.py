# 솔리오 「편지 건네기」 — 몽글과 우편함을 손에 답할 수 있는 조각으로 나눠 굽는다 (Blender 5.3.1, Cycles)
# 방과 빛, 카메라는 3D 사무실의 대본(솔리오_3D사무실_20261219/블렌더/office.py)을 그대로 읽어 쓴다. 그 파일은 고치지 않는다.
#   blender -b --factory-startup -P 손맛굽기.py -- <일> <나갈 폴더> [--k 1.5] [--samples 96]
#     look   <png>  [--yaw 20 --eye 0 --region 왼,위,오,아래]   살펴볼 때
#     plate  다가간 방(몽글 그늘까지), 몽글 없는 자리, 앞에 선 비토
#     desk   몽글 앞에 놓이는 책상 묶음(투명)
#     box    우편함과 놋쇠 덮개가 밀려 열리는 여덟 장, 펠트 깃발(투명)
#     turn   도는 몽글: 6도마다 한 장씩, 눈은 높이 넷마다 따로
#     letter 봉투의 앞뒤(위에서 곧게 본 그림)
#   --part a/b 로 한 일을 b갈래로 나눠 동시에 돌린다
import sys, os, math, json, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOM = os.path.normpath(os.path.join(HERE, '..', '..', '솔리오_3D사무실_20261219', '블렌더'))
ARG = sys.argv[sys.argv.index('--') + 1:]


def arg(k, d=None):
    return ARG[ARG.index(k) + 1] if k in ARG else d


JOB, DEST = ARG[0], ARG[1]
K = float(arg('--k', '1.5'))                      # 사무실 그림(3200x1720)보다 얼마나 촘촘히 굽는가
SRC = (3200, 1720)
sys.path.insert(0, ROOM)
os.makedirs(DEST if not DEST.endswith('.png') else os.path.dirname(DEST), exist_ok=True)

# 사무실 대본의 앞부분(방, 빛, 카메라, 가구, 소품)만 읽어 짓는다
sys.argv = ['blender', '--', 'touch', DEST, '--res', f'{round(SRC[0] * K)}x{round(SRC[1] * K)}', '--samples', arg('--samples', '96')] + (['--eve'] if '--eve' in ARG else [])
code = open(os.path.join(ROOM, 'office.py'), encoding='utf-8').read().split("if DO == 'meta':")[0]
exec(compile(code.replace('os.path.abspath(__file__)', repr(os.path.join(ROOM, 'office.py'))), 'office.py', 'exec'), globals())

sc = L.scene()
W3, H3 = RES
YAWS = list(range(-36, 67, 6))                    # 카메라를 보는 쪽이 0, 오른쪽(책상 쪽)이 +
EYEZ = [0.575, 0.645, 0.715, 0.785]               # 눈의 높이: 아래, 앞, 위, 더 위
MX, MY, MZ, _ = SPOT['mongle']
_c = cam.location
FACE = math.degrees(math.atan2(_c.x - MX, -(_c.y - MY)))      # 카메라를 똑바로 보는 각
RY = 25 - 0.0


def done(*a):
    print('OK', *a, round(time.time() - T0, 1), flush=True)


def part(items):
    a, b = (int(v) for v in arg('--part', '0/1').split('/'))
    return [x for i, x in enumerate(items) if i % b == a]


def pix(p):
    """세계 좌표 → 사무실 그림(3200x1720)의 픽셀"""
    u, v = px(cam, p)
    return u * SRC[0], v * SRC[1]


def region(box):
    """사무실 그림의 픽셀 칸(왼, 위, 오른, 아래)만 굽는다"""
    set_border([round(v * K) for v in box])


def around(points, pad=0, step=4):
    q = [pix(p) for p in points]
    a = min(x for x, _ in q) - pad, min(y for _, y in q) - pad, max(x for x, _ in q) + pad, max(y for _, y in q) + pad
    return [math.floor(a[0] / step) * step, math.floor(a[1] / step) * step, math.ceil(a[2] / step) * step, math.ceil(a[3] / step) * step]


def corners(x0, x1, y0, y1, z0, z1):
    return [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]


def clear(on):
    """투명한 바탕에 굽는다"""
    sc.render.film_transparent = on
    sc.render.image_settings.color_mode = 'RGBA' if on else 'RGB'


SOLID = ('MESH', 'CURVE', 'CURVES')


def solids():
    return [o for o in bpy.data.objects if o.type in SOLID]


def only(keep, hold=()):
    """keep만 카메라에 보인다. 나머지는 빛과 그늘로만 남고, hold는 앞을 가리는 자리만 남긴다"""
    keep, hold = set(keep), set(hold)
    for o in solids():
        o.visible_camera = o in keep or o in hold
        o.is_holdout = o in hold


def everyone():
    for o in solids():
        o.visible_camera, o.is_holdout = True, False


def under(*roots):
    out = []
    for r in roots:
        out += [r] + list(r.children_recursive)
    return [o for o in out if o.type in SOLID]


def named(*pre):
    return [o for o in solids() if o.name.startswith(pre)]


# ───────────── 우편함: 조금 키우고 틈을 봉투에 맞게 넓힌다. 놋쇠 덮개와 솟는 펠트 깃발을 단다
BIG = 1.2                                         # 다가간 화면에서 주고받는 것이 또렷이 보이는 크기
BX = P['letter_to'] - Vector((0, -0.31, 0.188))
ROOF = lambda x: 0.185 + 0.135 * math.sin(math.acos(max(-1, min(1, x / 0.150))))


def rebuild_box():
    for o in named('flag', 'mailslot', 'maillip'):
        bpy.data.objects.remove(o)
    ink = L.mat('slotdark', '#17181B', rough=0.7, spec=0.2)
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    L.rbox('box_slot', (0.262, 0.020, 0.044), 0.010, ink, None, BX + Vector((0, -0.1455, 0.186)))
    L.rbox('box_lip', (0.280, 0.018, 0.009), 0.0035, brass, None, BX + Vector((0, -0.1540, 0.2125)))
    # 덮개: 아래 경첩을 축으로 앞으로 열린다. 위에서 내려다보는 카메라에 열린 틈과 덮개 안쪽이 함께 보인다
    hinge = P['flap'] = L.empty('box_hinge', BX + Vector((0, -0.1590, 0.1640)))
    L.rbox('box_flap', (0.258, 0.0062, 0.0440), 0.0028, L.mat('brass_flap', '#CFA65A', rough=0.34, metal=1.0), hinge, (0, 0, 0.0232))
    L.cyl('box_pin', 0.0060, 0.276, brass, hinge, (0, 0, 0), rot=(0, math.pi / 2, 0), bevel=0.0015, seg=20)
    L.ball('box_nub', 0.0062, brass, hinge, (0, -0.0062, 0.0330), seg=24, rings=16)
    # 지붕의 깃대 구멍 테두리
    top = BX + Vector((0.062, 0.03, ROOF(0.062)))
    L.cyl('box_ring', 0.0185, 0.012, brass, None, top + Vector((0, 0, 0.001)), rot=(0, math.asin(0.062 / 0.150) * 0.62, 0), bevel=0.004, seg=40)
    g = P['box'] = L.empty('BOXROOT', BX)
    bpy.context.view_layer.update()
    for o in [o for o in bpy.data.objects if o.parent is None and o.name.startswith(('mailbox', 'box_'))]:
        o.parent = g
        o.matrix_parent_inverse = g.matrix_world.inverted()
    g.scale = (BIG,) * 3
    P['flag_top'] = BX + (top - BX) * BIG


def rebuild_letters():
    """책상의 봉투 더미도 같은 봉투로 바꾼다"""
    at = [(bpy.data.objects[f'pile{i}'].location.copy(), bpy.data.objects[f'pile{i}'].rotation_euler.z) for i in range(4)]
    for r in [bpy.data.objects[f'pile{i}'] for i in range(4)] + [P['letter']]:
        for o in list(r.children_recursive) + [r]:
            bpy.data.objects.remove(o)
    z = Z0 + 0.40
    for i, (p, r) in enumerate(at):
        letter3d(f'pile{i}', (p.x + 0.005, p.y - 0.015, z + 0.0082 + 0.0168 * i), r * 1.25)


def letter3d(name, loc=(0, 0, 0), rot=0.0, w=0.30, h=0.206, th=0.015):
    """봉투의 뒷면: 옆과 아래에서 접힌 종이, 뾰족하게 내려온 뚜껑, 몽글의 두 눈을 찍은 산호 봉랍"""
    g = L.empty(name, loc, None, rot=(0, 0, rot))
    paper = L.mat('letter_paper', '#F6F0E4', rough=0.82, spec=0.22)
    inner = L.mat('letter_fold', '#F3ECDE', rough=0.84, spec=0.20)
    L.rbox(name + '_b', (w, h, th), 0.0045, paper, g, (0, 0, 0))
    X, Y, zt = w / 2 - 0.0035, h / 2 - 0.0035, th / 2

    def leaf(tag, pts, z, lift, mat_, thick=0.0016):
        """조금 들린 종이 한 겹. pts는 겉 테두리, lift는 끝이 들린 높이"""
        n = len(pts)
        c = [sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n]
        V, F = [], []
        for s in (0, 1):
            for (x, y, k) in pts:
                V.append((x, y, z + lift * k + s * thick))
        F.append(tuple(range(n, 2 * n)))
        F.append(tuple(reversed(range(n))))
        F += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        m = L.mesh(f'{name}_{tag}', V, F, mat_, g, smooth=False)
        b = m.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method = 0.0006, 2, 'ANGLE'
        return m

    def tip(a, b, c, r, n=7):
        """b에서 둥글린 모서리"""
        a, b, c = np.array(a, float), np.array(b, float), np.array(c, float)
        p0, p1 = b + (a - b) / np.linalg.norm(a - b) * r, b + (c - b) / np.linalg.norm(c - b) * r
        return [tuple((1 - t) ** 2 * p0 + 2 * t * (1 - t) * b + t * t * p1) for t in np.linspace(0, 1, n)]
    # 옆 두 장, 아래 한 장, 위 뚜껑
    for s in (-1, 1):
        q = [(s * X, Y - 0.010), *tip((s * X, Y - 0.010), (s * 0.012, 0.004), (s * X, -Y + 0.010), 0.014), (s * X, -Y + 0.010)]
        q = q if s < 0 else q[::-1]
        leaf(f's{s}', [(x, y, 0) for x, y in q][::-1], zt - 0.0004, 0, inner)
    q = [(-X + 0.004, -Y), (X - 0.004, -Y), *tip((X, -Y), (0, 0.014), (-X, -Y), 0.020)]
    leaf('dn', [(x, y, max(0, (y + Y) / (Y + 0.014))) for x, y in q], zt + 0.0011, 0.0010, inner)
    q = [(X - 0.002, Y), (-X + 0.002, Y), *tip((-X, Y), (0, -0.026), (X, Y), 0.026)]
    leaf('up', [(x, y, max(0, (Y - y) / (Y + 0.026))) for x, y in q], zt + 0.0026, 0.0016, paper)
    seal(name, g, (0, -0.010, zt + 0.0058))
    return g


def seal(name, g, at, r=0.0225):
    wax = L.mat('wax', '#DE6249', rough=0.36, spec=0.5, coat=0.35, coat_rough=0.22, sss=0.0) if False else L.mat('wax', '#DE6249', rough=0.36, spec=0.5, coat=0.35, coat_rough=0.22)
    rr = lambda a: r * (1 + 0.035 * math.sin(3 * a + 0.7) + 0.028 * math.sin(5 * a + 2.1) + 0.016 * math.sin(9 * a))
    rings, n = [(1.0, -0.0032), (1.03, -0.0010), (0.985, 0.0014), (0.90, 0.0024), (0.80, 0.0022), (0.74, 0.0010), (0.70, 0.0005), (0.35, 0.0005), (0.0, 0.0005)], 72
    V, F = [], []
    for k, z in rings:
        V += [(rr(2 * math.pi * i / n) * k * math.cos(2 * math.pi * i / n), rr(2 * math.pi * i / n) * k * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    for j in range(len(rings) - 1):
        F += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for i in range(n)]
    L.mesh(name + '_wax', V, F, wax, g, at, subsurf=1)
    dark = L.mat('waxdot', '#8E2F22', rough=0.5)
    for s in (-1, 1):
        L.ball(f'{name}_dot{s}', 0.0030, dark, g, (at[0] + s * 0.0068, at[1] + 0.0004, at[2] + 0.0006), scale=(1, 1.05, 0.5), seg=24, rings=16)


def build_flag():
    """깃대와 산호 펠트 깃발. 가장자리에 몽글의 밑단과 같은 크림 실땀을 두른다"""
    g = P['flag'] = L.empty('FLAG', P['flag_top'])
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    L.cyl('flag_pole', 0.0072, 0.250, brass, g, (0, 0, 0.125), bevel=0.002, seg=24)
    L.ball('flag_knob', 0.0125, brass, g, (0, 0, 0.253), seg=32, rings=20)
    felt = L.wool('flag_felt', '#E0644D', light='#EC8268', dark='#CF5540', scale=14)
    hair = L.wool('flag_hair', '#EC7F66', light='#F6A48D', dark='#DE6B54', scale=18)
    # 살짝 물결진 펠트 한 장
    w, h, nx_, nz_, th = 0.150, 0.098, 40, 26, 0.0075
    x0, zc = 0.006, 0.192
    V, F = [], []
    wave = lambda u, v: 0.010 * math.sin(u * 4.4 + 0.5 * v) * u
    for side in (-1, 1):
        for j in range(nz_ + 1):
            for i in range(nx_ + 1):
                u, v = i / nx_, j / nz_
                V.append((x0 + w * u, wave(u, v) + side * th / 2, zc + h * (v - 0.5) - 0.006 * u * u))
    n1 = (nx_ + 1) * (nz_ + 1)
    at = lambda s, i, j: s * n1 + j * (nx_ + 1) + i
    for j in range(nz_):
        for i in range(nx_):
            F.append((at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j + 1)))
            F.append((at(1, i, j), at(1, i, j + 1), at(1, i + 1, j + 1), at(1, i + 1, j)))
    rim = [(i, 0) for i in range(nx_)] + [(nx_, j) for j in range(nz_)] + [(i, nz_) for i in range(nx_, 0, -1)] + [(0, j) for j in range(nz_, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        F.append((at(0, *a), at(1, *a), at(1, *b), at(0, *b)))
    m = L.mesh('flag_cloth', V, F, felt, g)
    bv = m.modifiers.new('b', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.0030, 3, 'ANGLE'
    L.fur(m, int(9000 * FR.HAIR), 0.013, 0.00036, hair, lift=0.25, curl=1.1, seed=21, name='nap')
    thread = L.mat('mongle_thread', '#F3E6CF', rough=0.75, sheen=0.4)
    mx, mz = 0.105, 0.14
    line = []
    for a, b in (((mx, mz), (1 - mx, mz)), ((1 - mx, mz), (1 - mx, 1 - mz)), ((1 - mx, 1 - mz), (mx, 1 - mz)), ((mx, 1 - mz), (mx, mz))):
        length = math.hypot((b[0] - a[0]) * w, (b[1] - a[1]) * h)
        n = max(2, round(length / 0.0205))
        for k in range(n):
            q0, q1 = (k + 0.14) / n, (k + 0.80) / n
            pts = []
            for q in np.linspace(q0, q1, 5):
                u, v = a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q
                lift = 0.0016 * math.sin(math.pi * (q - q0) / (q1 - q0)) + 0.0022
                pts.append(Vector((x0 + w * u, wave(u, v) - th / 2 - lift, zc + h * (v - 0.5) - 0.006 * u * u)))
            line.append(L.tube(f'flag_st{len(line)}', pts, 0.0020, thread, g, res=4))
    # 깃대를 감싼 접힌 자리
    L.cyl('flag_sleeve', 0.0112, h * 0.98, felt, g, (0, 0, zc), bevel=0.003, seg=28)
    g.scale = (1.12,) * 3
    return g


def shut_flag(hidden=True):
    for o in under(P['flag']):
        o.hide_render = hidden


# ───────────── 도는 몽글: 눈이 앉을 자리만 바꿔 심는다
class Doll:
    """털을 한 번만 심고, 눈의 자리마다 그 둘레의 털만 걷는다. 그래서 눈 둘레 말고는 한 올도 달라지지 않는다"""

    def __init__(self):
        keep_fur = L.fur
        self.furs = []

        def full(ob, *a, **kw):
            kw.pop('keep', None)
            h = keep_fur(ob, *a, **kw)
            if kw.get('name') in ('lay', 'fly'):
                self.furs.append(h)
            return h
        L.fur = full
        f = self.f = FR.MAKE['mongle'](None, (MX, MY, MZ), 1.0)
        L.fur = keep_fur
        f.show('open')
        for k in ('joy', 'sleep'):
            for o in list(f.eyes[k].children_recursive):
                bpy.data.objects.remove(o)
        self.hit = L.on_mesh(f.parts['skin'])
        self.beads = sorted([o for o in f.eyes['open'].children_recursive if o.type == 'MESH'], key=lambda o: o.location.x)
        self.root, self.rad = [], []
        for h in self.furs:
            p, n, steps = L.ROOT[h.name]
            d = h.data
            r = np.empty(len(d.points), np.float32)
            d.attributes['radius'].data.foreach_get('value', r)
            self.root.append((p, steps))
            self.rad.append(r)
        self.turn(0)

    def turn(self, yaw):
        self.f.root.rotation_euler = (0, 0, math.radians(FACE + yaw))

    def spots(self, z):
        """눈 둘이 앉는 자리(몸 좌표). 위로 갈수록 몸이 좁아지는 만큼 사이도 좁아진다"""
        half = 0.172 * min(1.0, self.radius(z) / self.radius(0.645)) ** 0.6
        return [self.hit(s * half, z) for s in (-1, 1)]

    def radius(self, z):
        return float(np.hypot(*self.hit(0.0, z)[0][:2]))

    def eyes(self, z):
        on = z is not None
        for b in self.beads:
            b.hide_render = not on
        E = [np.array(p) for p, _ in self.spots(z)] if on else []
        if on:
            for b, (p, n) in zip(self.beads, self.spots(z)):
                b.location = p + n * 0.002
        for h, (p, steps), r in zip(self.furs, self.root, self.rad):
            m = np.ones(len(p), bool)
            for e in E:
                m &= np.linalg.norm(p - e, axis=1) > 0.054
            h.data.attributes['radius'].data.foreach_set('value', (r * np.repeat(m, steps)).astype(np.float32))
            h.data.update_tag()
        return E

    def world(self, p):
        return self.f.root.matrix_world @ Vector(p)


rebuild_box()
rebuild_letters()
build_flag()
shut_flag(True)
rest_props(P)
bpy.context.view_layer.update()
DESK = lambda: named('mtable', 'pile', 'phone', 'handset')
BOX = lambda: named('mailbox', 'box_')
MBOX = [536, 480, 960, 936]                       # 몽글이 도는 칸(털끝까지)
NEAR = [0, 0, 2304, 1720]                         # 다가간 화면이 닿는 자리


LENS_, SENSOR_ = cam.data.lens, cam.data.sensor_width


def close_lens(k=2.0, near=0.0):
    """다가갔을 때의 초점. 보는 자리와 폭은 그대로 두고 조리개만 연다. 렌즈와 판을 함께 키우면 같은 그림에서 흐림만 커진다.
    near는 초점을 카메라 쪽으로 당기는 만큼이다. 몽글과 같은 깊이에 앉은 유주까지 흐리게 할 때 쓴다"""
    cam.data.lens, cam.data.sensor_width = LENS_ * k, SENSOR_ * k
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 0.1
    ax = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    cam.data.dof.focus_distance = (Vector((-1.95, 0.86, 0.80)) - cam.location).dot(ax) - near


def neighbours(names, at=None):
    out = {}
    for c in names:
        f = out[c] = make(c, P)
        own_props(c, P)
        pose(f, P, *(at or {}).get(c, ('idle', 0.30)))
    return out

# ───────────── 일
CX, CY = by('mongle', 0.92, 0.03)                 # 몽글 책상의 가운데
FLAPS = [0, 12, 24, 36, 48, 60, 72, 84]
CUTS = dict(
    turn=MBOX, near=NEAR, far=[1040, 0, 2304, 1160], bare=[440, 640, 1120, 1040], bito=[400, 720, 1640, 1720], foot=[500, 784, 1004, 964],
    desk=around(corners(CX - 0.50, CX + 0.50, CY - 0.38, CY + 0.36, Z0, Z0 + 0.66), 8),
    box=around(corners(BX.x - 0.22, BX.x + 0.22, BX.y - 0.27, BX.y + 0.20, BX.z - 0.02, BX.z + 0.40), 6),
    flag=around(corners(P['flag_top'].x - 0.03, P['flag_top'].x + 0.20, P['flag_top'].y - 0.03, P['flag_top'].y + 0.03, P['flag_top'].z - 0.02, P['flag_top'].z + 0.31), 6),
)
if JOB == 'plate':
    # 방(초점은 몽글과 책상에), 앞에 선 비토. 책상 묶음과 우편함, 몽글은 그늘만 남기고 따로 굽는다
    pals = neighbours(['yuzu', 'moru', 'noya', 'solio', 'bito'])
    d = Doll()
    d.eyes(None)
    close_lens()
    front = under(pals['bito'].root)
    todo = part(['near', 'far', 'bare', 'bito'])
    done('BUILT', todo)
    hidden = DESK() + BOX() + under(d.f.root) + front
    if 'near' in todo:
        only([o for o in solids() if o not in hidden])
        region(NEAR)
        render(DEST + '/near.png')
    if 'far' in todo:                             # 옆 친구들까지 흐린 같은 방. 오른쪽에만 섞는다
        close_lens(2.0, 1.7)
        only([o for o in solids() if o not in hidden])
        region(CUTS['far'])
        render(DEST + '/far.png')
    if 'bare' in todo:                            # 몽글의 그늘이 없는 같은 자리. 몽글이 뛰어오르면 이쪽으로 옅어진다
        only([o for o in solids() if o not in hidden])
        for o in under(d.f.root):
            o.hide_render = True
        region(CUTS['bare'])
        render(DEST + '/bare.png')
    if 'bito' in todo:
        for o in under(d.f.root):
            o.hide_render = False
        clear(True)
        only(front)
        region(CUTS['bito'])
        render(DEST + '/bito.png')
    done('PLATE')
if JOB == 'foot':
    # 몽글이 도는 방향마다 밑단 아래의 바닥 그늘. 물결치는 밑단이 어디서 뜨는지가 방향마다 다르다
    pals = neighbours(['yuzu', 'moru', 'noya', 'solio', 'bito'])
    d = Doll()
    d.eyes(None)
    close_lens()
    hidden = DESK() + BOX() + under(d.f.root) + under(pals['bito'].root)
    only([o for o in solids() if o not in hidden])
    region(CUTS['foot'])
    done('BUILT')
    for i, y in part(list(enumerate(YAWS))):
        d.turn(y)
        render(f'{DEST}/foot_{i:02d}.png')
        done('FOOT', y)
if JOB == 'desk':
    d = Doll()
    d.eyes(None)
    cam.data.dof.use_dof = False
    clear(True)
    only(DESK())
    region(CUTS['desk'])
    render(DEST + '/desk.png')
    done('DESK')
if JOB == 'box':
    d = Doll()
    d.eyes(None)
    cam.data.dof.use_dof = False
    clear(True)
    only(BOX())
    region(CUTS['box'])
    for i, a in part(list(enumerate(FLAPS))):
        P['flap'].rotation_euler = (math.radians(a), 0, 0)
        render(f'{DEST}/box_{i}.png')
    if arg('--part', '0/1').startswith('0/'):
        shut_flag(False)
        only(under(P['flag']))
        region(CUTS['flag'])
        render(DEST + '/flag.png')
    done('BOX')
if JOB == 'turn':
    d = Doll()
    cam.data.dof.use_dof = False
    clear(True)
    only(under(d.f.root))
    region(MBOX)
    done('BUILT')
    for i, y in part(list(enumerate(YAWS))):
        d.turn(y)
        for j, z in [(-1, None)] + list(enumerate(EYEZ)):
            name = f'{DEST}/turn_{i:02d}.png' if j < 0 else f'{DEST}/eye_{i:02d}_{j}.png'
            if os.path.exists(name):
                continue
            d.eyes(z)
            render(name)
        done('YAW', y)
if JOB == 'letter':
    # 봉투를 위에서 곧게 본 그림. 색과 접힌 자리만 담고, 방의 빛은 화면이 입힌다
    keep = under(letter3d('SHEET', (60, 60, 60)))
    for o in bpy.data.objects:
        if o.type == 'LIGHT':
            o.hide_render = True
    for o in solids():
        o.hide_render = o not in keep
    bg = sc.world.node_tree.nodes['Background']
    bg.inputs[0].default_value, bg.inputs[1].default_value = (1, 1, 1, 1), 0.72
    sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = 'Standard', 'None', 0
    L.lamp('relief', 'SUN', 1.65, (1.0, 1.0, 1.0), aim=(0.66, -0.56, -0.50), angle=math.radians(10))
    cd = bpy.data.cameras.new('TOP')
    top = bpy.data.objects.new('TOP', cd)
    L.link(top)
    top.location = (60, 60, 62)
    cd.type, cd.ortho_scale = 'ORTHO', 0.318
    sc.camera = top
    sc.render.resolution_x, sc.render.resolution_y = 954, 672
    sc.render.use_border = False
    clear(True)
    render(DEST + '/letter.png')
    done('LETTER')
if JOB == 'meta':
    # 화면이 셈에 쓰는 자리: 카메라, 눈이 앉은 점, 몸이 1도 돌 때 겉면이 옮겨 가는 만큼, 넣는 틈과 깃대
    d = Doll()
    m = dict(size=SRC, k=K, face=FACE, yaws=YAWS, eyez=EYEZ, flaps=FLAPS, cuts=CUTS)
    R = np.array(cam.matrix_world.to_3x3()).T
    fx = cam.data.lens / cam.data.sensor_width * SRC[0]
    m['cam'] = dict(at=list(cam.location), rot=R.tolist(), f=fx, cx=SRC[0] * (0.5 - cam.data.shift_x), cy=SRC[1] * 0.5 + SRC[0] * cam.data.shift_y)

    def mine(p):
        v = R @ (np.array(p) - np.array(cam.location))
        return m['cam']['cx'] + fx * v[0] / -v[2], m['cam']['cy'] - fx * v[1] / -v[2]
    worst = max(math.dist(mine(q), pix(q)) for q in corners(-3, 2, -1, 2, 0, 2))
    eyes = []
    for y in YAWS:
        d.turn(y)
        bpy.context.view_layer.update()
        eyes.append([[list(pix(d.world(p + n * 0.02))) for p, n in d.spots(z)] for z in EYEZ])
    m['eyes'] = eyes
    d.turn(0)
    bpy.context.view_layer.update()
    # 겉면이 옮겨 가는 만큼(사무실 그림의 픽셀, 1도에)
    M = d.f.body.matrix_world
    Mi = M.inverted()
    x0, y0, x1, y1 = MBOX
    nx_, ny_ = 106, 114
    D = np.full((ny_, nx_, 2), np.nan)
    eye = cam.matrix_world.translation
    for j in range(ny_):
        for i in range(nx_):
            sx, sy = x0 + (i + 0.5) * (x1 - x0) / nx_, y0 + (j + 0.5) * (y1 - y0) / ny_
            v = np.array([(sx - m['cam']['cx']) / fx, -(sy - m['cam']['cy']) / fx, -1.0])
            w = Vector(R.T @ v).normalized()
            loc, *_ = d.hit.bvh.ray_cast(Mi @ eye, (Mi.to_3x3() @ w).normalized())
            if loc is None:
                continue
            a = M @ loc
            r = math.radians(1.0)
            b = Vector((MX + (a.x - MX) * math.cos(r) - (a.y - MY) * math.sin(r), MY + (a.x - MX) * math.sin(r) + (a.y - MY) * math.cos(r), a.z))
            pa, pb = pix(a), pix(b)
            D[j, i] = pb[0] - pa[0], pb[1] - pa[1]
    # 몸 밖은 가까운 겉면의 값으로 넓힌다. 윤곽에서는 거의 0이라 털끝이 흔들리지 않는다
    for _ in range(60):
        hole = np.isnan(D[..., 0])
        if not hole.any():
            break
        P_ = np.pad(D, ((1, 1), (1, 1), (0, 0)), constant_values=np.nan)
        near = np.stack([P_[1 + dy:ny_ + 1 + dy, 1 + dx:nx_ + 1 + dx] for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1))])
        ok = ~np.isnan(near[..., 0])
        cnt = ok.sum(0)
        avg = np.where(ok[..., None], near, 0).sum(0) / np.maximum(cnt, 1)[..., None]
        fill = hole & (cnt > 0)
        D[fill] = avg[fill] * 0.92
    np.save(DEST + '/drift.npy', np.nan_to_num(D).astype(np.float32))
    top = [pix((MX, MY, MZ + z)) for z in (0, 0.4, 0.645, 0.9, 1.0)]
    m['doll'] = dict(at=[MX, MY, MZ], height=1.0, axis=top)
    m['slot'] = dict(at=[BX.x, BX.y - 0.1590 * BIG, BX.z + 0.186 * BIG], half=0.131 * BIG)
    m['boxfoot'] = list(pix((BX.x, BX.y - 0.15 * BIG, BX.z)))
    m['flagfoot'] = list(pix(P['flag_top']))
    m['flagat'] = list(P['flag_top'])
    m['letter'] = dict(w=0.30, h=0.206)
    json.dump(m, open(DEST + '/meta.json', 'w', encoding='utf-8'), indent=1)
    done('META', 'worst', worst, 'drift', float(np.nanmax(np.abs(D))), CUTS)
if JOB == 'look':
    d = Doll()
    d.turn(float(arg('--yaw', '0')))
    e = arg('--eye', '1')
    d.eyes(None if e == 'none' else EYEZ[int(e)])
    if '--flag' in ARG:
        shut_flag(False)
    P['flap'].rotation_euler = (math.radians(float(arg('--flap', '0'))), 0, 0)
    if '--alone' in ARG:
        clear(True)
        only(under(d.f.root))
    if '--nodof' in ARG:
        cam.data.dof.use_dof = False
    done('BUILT')
    region([float(v) for v in arg('--region', ','.join(map(str, MBOX))).split(',')])
    render(DEST)
    done(DEST, 'FACE', round(FACE, 2), 'MBOX', MBOX)
