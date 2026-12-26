# 말이 되는 골목 — 마음대로 노는 자리의 물건들. 모두 같은 양모 덩이에서 비틀려 나온다: 어떤 말이든 어떤 말로 바뀔 수 있다.
# node <bake.mjs> …/things.py -- <감,밤,…|all> <변신 곱기> <멎은 곱기> <표본> <나갈 폴더> [look=1 한 장만]
import sys, os, math, time, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                                   # noqa: E402
import felt as Q                                             # noqa: E402
from felt import L, NT, sock, setv, lin, say                 # noqa: E402
import soft as S                                             # noqa: E402
from soft import Soft, Shot, mesh_np, ease                   # noqa: E402
from mathutils import Vector, Matrix, noise                  # noqa: E402

CX, TAU = 0.22, math.pi * 2
RAW = '#E9DFCB'                                              # 아직 아무것도 아닌 양모의 색
LUMP = S.Lump(c=(CX, 0, 0.265), r=(0.275, 0.25, 0.265), seed=1.3, amp=0.08)
LOOK = {'front': ((0.55, 0.62, 0.95), 0.40), 'left': ((0.40, 0.55, 1.0), 0.40), 'top': ((1.0, 0.74, 0.42), 0.60), 'right': ((0.9, 0.55, 0.35), 0.25), 'self': ((1.0, 1.0, 1.0), 0.6)}
# 덩이에서 물건까지 여덟 장: 움츠렸다가, 비틀리며 솟고, 넘쳤다가, 앉는다
BODY = [0, .04, .30, .70, .94, 1.0, 1.0, 1.0]
TALL = [1, .80, .94, 1.13, 1.07, .965, 1.01, 1.0]
TWIST = [1.7, 1.35, .75, .25, .04, 0, 0, 0]
WOOL = [1, .92, .55, .18, 0, 0, 0, 0]
BITS = [0, 0, .02, .25, .75, 1.16, .96, 1.0]


def value(m, name):
    n = m.node_tree.nodes.new('ShaderNodeValue')
    n.name = n.label = name
    return n


def knob(name, v):
    for m in bpy.data.materials:
        if m.use_nodes and name in m.node_tree.nodes:
            m.node_tree.nodes[name].outputs[0].default_value = float(v)


def raw(m):
    """재질의 색을 맨 양모와 섞을 수 있게 한다."""
    if 'raw' in m.node_tree.nodes:                           # 앞의 물건이 이미 지은 재질
        return m
    n = NT(m)
    s = sock(n.b, 'Base Color')
    src = next((q.from_socket for q in m.node_tree.links if q.to_socket == s), None)
    n.to('Base Color', n.mix(value(m, 'raw').outputs[0], src if src else tuple(s.default_value[:3]), lin(RAW)[:3]))
    return m


def P(name, color, amp=0.18, scale=5.0, **k):
    return tuple(raw(m) for m in Q.pair(name, color, amp, scale, **k))


def M(name, color, **k):
    return raw(L.mat(name, color, **k))


def solid(ob):
    """모디파이어와 자리까지 굳혀 세상 좌표의 그물로 만든다."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    me.transform(ob.matrix_world)
    if ob.matrix_world.determinant() < 0:
        me.flip_normals()
    mats = [s.material for s in ob.material_slots]
    out = bpy.data.objects.new(ob.name + '_s', me)
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    L.link(out)
    bpy.data.objects.remove(ob, do_unlink=True)
    return out


def blade(name, path, widths, material, thick=0.010, up=(0, -1, 0), cup=0.0, n=14):
    """납작한 잎, 꽃잎, 띠: 길을 따라 놓은 납작한 고리."""
    pts = [Vector(p) for p in path]
    m = len(pts)
    V, F = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(Vector(up)).normalized()
        nn = side.cross(t).normalized()
        w = widths[i] if isinstance(widths, (list, tuple, np.ndarray)) else widths(i / (m - 1)) if callable(widths) else widths
        for k in range(n):
            a = TAU * k / n
            c = math.cos(a)
            V.append(p + side * (w * c) + nn * (min(thick, w) * math.sin(a) + cup * w * c * c))
    for i in range(m - 1):
        for k in range(n):
            F.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    F.append(tuple(reversed(range(n))))
    F.append(tuple((m - 1) * n + k for k in range(n)))
    return L.mesh(name, V, F, material)


def arc(a, b, bow, n=12):
    """a에서 b로 bow만큼 휜 길."""
    a, b, c = Vector(a), Vector(b), Vector(bow)
    return [a.lerp(b, i / (n - 1)) + c * math.sin(math.pi * i / (n - 1)) for i in range(n)]


def petal(s):
    return max(0.0006, math.sin(math.pi * min(1, s * 0.94 + 0.05) ** 0.75))


class Thing:
    def __init__(self):
        self.mass, self.bits, self.poses, self.rest = [], [], [('a', None)], None
        self.own = set(bpy.data.objects)

    def body(self, ob, hair=None, per=60000, ln=0.024, r=0.0006, lift=0.14, curl=0.9, long=3200, seed=1, **k):
        so = Soft(solid(ob))
        if hair and per:
            so.fuzz(per, ln, r, hair, lift=lift, curl=curl, seed=seed, name='a', **k)
        if hair and long:
            so.fuzz(long, ln * 1.9, r * 1.5, hair, lift=lift * 1.2, curl=curl * 1.6, seed=seed + 50, name='b', **k)
        self.mass.append(so)
        return so

    def bit(self, ob, at, hair=None, per=70000, ln=0.014, r=0.0005, lift=0.16, curl=0.9, seed=3, late=0, **k):
        """나중에 톡 돋는 작은 것. at: 붙은 자리."""
        obs = ob if isinstance(ob, (list, tuple)) else [ob]
        e = L.empty('bit', tuple(at))
        for i, o in enumerate(obs):
            o = solid(o)
            if hair and per:
                Q.fuzz(o, per, ln, r, hair[i] if isinstance(hair, (list, tuple)) else hair, None, front=False, far=False, lift=lift, curl=curl, seed=seed + i, **k)
            o.parent = e
            o.location = tuple(-Vector(at))
        self.bits.append((e, Vector(at), late))
        return e

    def ready(self):
        P_ = np.concatenate([s.rest for s in self.mass])
        lo, hi = P_.min(0), P_.max(0)
        self.src = ((lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-3))
        self.obs = [o for o in bpy.data.objects if o not in self.own]

    def _warp(self, p, i, inner=0.0):
        b, q, tw = BODY[i], TALL[i], TWIST[i]
        s = LUMP.of(p, self.src, inner)
        # 비틀림: 위로 갈수록 더 돌아가 있다
        a = tw * (0.4 + 1.2 * np.clip(p[:, 2:3] / max(0.2, self.src[0][2] * 2), 0, 1))
        d = s - LUMP.c
        s = LUMP.c + np.concatenate([d[:, :1] * np.cos(a) - d[:, 1:2] * np.sin(a), d[:, :1] * np.sin(a) + d[:, 1:2] * np.cos(a), d[:, 2:]], 1)
        o = s * (1 - b) + p * b
        w = 1 / math.sqrt(q)
        return np.concatenate([CX + (o[:, :1] - CX) * w, o[:, 1:2] * w, o[:, 2:] * q], 1)

    def frame(self, i):
        knob('raw', WOOL[i])
        for so in self.mass:
            so.set(self._warp(so.rest, i) if i < 7 else so.rest)
        for e, at, late in self.bits:
            j = max(0, i - late) if i < 7 else 7
            e.location = Vector(self._warp(np.array([at], np.float32), i, 0.25)[0]) if i < 7 else at
            k = BITS[j]
            e.scale = (max(1e-3, k),) * 3
            for o in e.children_recursive:
                o.hide_render = k < 0.01

    def box(self, frames=(1, 2, 3, 4, 5, 6, 7), pad=0.045, after=()):
        pad = getattr(self, 'pad', pad)
        lo, hi = np.array([9., 9.]), np.array([-9., -9.])
        for i, fn in [(i, None) for i in frames] + [(7, q) for q in after]:
            self.frame(i)
            if fn:
                fn()
            bpy.context.view_layer.update()
            pts = [so.co[::7] for so in self.mass] + [np.array([tuple(o.matrix_world @ Vector(c)) for c in o.bound_box]) for o in ([o for e, _, _ in self.bits for o in e.children_recursive if BITS[i] > 0] if fn is None else self.obs) if o.type == 'MESH' and not o.hide_render]
            A = np.concatenate(pts)
            d = A - np.array(Q.CAM)
            z = d @ np.array(Q.FWD)
            x, y = d[:, 0] * Q.D / z, (d @ np.array(Q.UP)) * Q.D / z
            lo, hi = np.minimum(lo, [x.min(), y.min()]), np.maximum(hi, [x.max(), y.max()])
        return tuple(float(round(v, 3)) for v in (lo[0] - pad, hi[0] + pad, lo[1] - pad, hi[1] + pad))

    def drop(self):
        for o in self.obs:
            try:
                bpy.data.objects.remove(o, do_unlink=True)
            except ReferenceError:
                pass


# ───────────── 먹을 것
def bowl(t, f, h, r=0.27, z=0.0, tall=0.25, foot=0.12, line=None):
    prof = [(r * 0.86, z + tall * 0.80), (r * 0.90, z + tall * 0.96), (r * 0.955, z + tall), (r, z + tall * 0.97), (r * 0.995, z + tall * 0.80), (r * 0.93, z + tall * 0.50), (r * 0.76, z + tall * 0.24), (foot * 1.15, z + tall * 0.10), (foot, z + tall * 0.07), (foot, z + 0.004)]
    t.body(L.lathe('bowl', prof, f, None, (CX, 0, 0), seg=96), h, ln=0.016, long=1600)


def guk():
    """뚝배기에 담긴 뽀얀 국. 파와 두부가 떠 있다."""
    t = Thing()
    clayf, clayh = P('ttuk', '#4A3730', 0.24, 6.0)
    bowl(t, clayf, clayh, 0.300, 0.045, 0.27, 0.17)
    for s in (-1, 1):
        t.bit(L.tube('ear', arc((CX + s * 0.285, -0.01, 0.262), (CX + s * 0.285, -0.01, 0.175), (s * 0.060, 0, 0.0)), 0.021, clayf), (CX + s * 0.29, 0, 0.22), clayh, seed=5)
    wf, wh = P('mat_', '#C08A52', 0.14, 9.0)
    t.body(L.lathe('tray', [(0, 0.044), (0.24, 0.046), (0.275, 0.040), (0.285, 0.024), (0.270, 0.006), (0.25, 0.002)], wf, None, (CX, 0, 0), seg=72), wh, ln=0.010, long=0)
    bf, bh = P('broth', '#EFD49A', 0.10, 7.0)
    br = t.body(L.lathe('broth', [(0, 0.318), (0.09, 0.316), (0.17, 0.309), (0.225, 0.298), (0.250, 0.286), (0.25, 0.27)], bf, None, (CX, 0, 0), seg=72, zfun=lambda a, q: 0.006 * math.sin(a * 5 + q * 9) * q), bh, ln=0.012, long=900)
    gf, gh = P('scallion', '#5FA145', 0.22, 9.0)
    top = []
    for i, (x, y, a) in enumerate(((-0.11, -0.10, 0.2), (0.02, -0.15, 1.0), (0.13, -0.07, 2.0), (-0.02, -0.02, 0.7), (0.07, 0.07, 1.6), (-0.13, 0.05, 2.6))):
        top += [t.bit(L.cyl('pa', 0.026, 0.026, gf, None, (CX + x, y, 0.330), (0.35 * math.cos(a), 0.35 * math.sin(a), a), 0.007, 24), (CX + x, y, 0.315), gh, ln=0.009, late=i % 2, seed=9 + i)]
    df, dh = P('tofu', '#FBF4E2', 0.06, 9.0)
    for i, (x, y, a) in enumerate(((-0.055, -0.055, 0.5), (0.085, -0.005, 1.1))):
        top += [t.bit(L.rbox('tofu', (0.085, 0.080, 0.062), 0.014, df, None, (CX + x, y, 0.337), (0.12, 0.10, a)), (CX + x, y, 0.31), dh, ln=0.009, seed=20 + i)]
    dome = lambda u: (0.172 * math.sin(u * math.pi / 2) ** 0.9, 0.285 + 0.150 * math.cos(u * math.pi / 2))
    rice = [grains(dome, 700, 6, 0.03), L.lathe('ricein', [(0, dome(0)[1] - 0.004)] + [(dome(u)[0], dome(u)[1] - 0.004) for u in np.linspace(0.12, 1, 10)], P('rice', '#FFFBEF', 0.05, 9.0)[0], None, (CX, 0.03, 0), seg=48)]

    def show(on):
        br.hide(False)
        for o in rice:
            o.hide_render = not on
        for o in left:
            o.hide_render = True

    def empty():
        show(False)
        br.hide(True)
        for o in [q for e in top for q in e.children_recursive]:
            o.hide_render = True
        for o in left:
            o.hide_render = False
    left = [L.lathe('bottom', [(0, 0.120), (0.10, 0.122), (0.16, 0.135), (0.20, 0.170)], P('ttukin', '#2C1F1B', 0.24, 6.0)[0], None, (CX, 0, 0), seg=48), L.lathe('sip', [(0, 0.150), (0.10, 0.148), (0.150, 0.140)], bf, None, (CX + 0.02, 0.05, 0), seg=48)]
    t.plain = lambda: show(False)
    t.poses = [('a', lambda: show(False)), ('b', lambda: show(True)), ('c', empty)]      # 셋째 장은 다 먹은 뚝배기
    return t


def grains(dome, N, seed, cy=0.0, k=1.0):
    """둥근 밥 위에 흩어 붙인 밥알. dome(u): 가운데(0)에서 가장자리(1)까지의 (반지름, 높이)."""
    rng, V, F = np.random.default_rng(seed), [], []
    K, base = 8, []
    for i in range(6):
        q = i / 5
        rr = 0.0098 * k * math.sqrt(max(0.02, 1 - (2 * q - 1) ** 2))
        for j in range(K):
            base.append((rr * math.cos(TAU * j / K), rr * math.sin(TAU * j / K), (q - 0.5) * 0.034 * k))
    base = np.array(base, np.float32)
    fc = [(i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j) for i in range(5) for j in range(K)] + [tuple(reversed(range(K))), tuple(5 * K + j for j in range(K))]
    for g in range(N):
        u, a = math.sqrt(rng.random()), rng.random() * TAU
        r, z = dome(u)
        n = Vector((math.cos(a) * math.sin(u * math.pi / 2), math.sin(a) * math.sin(u * math.pi / 2), math.cos(u * math.pi / 2) + 0.15)).normalized()
        d = Vector(rng.normal(size=3))
        d = (d - n * d.dot(n) * 0.85).normalized()
        R = d.to_track_quat('Z', 'Y').to_matrix()
        p = base @ np.array(R, np.float32).T + np.array((CX + r * math.cos(a), cy + r * math.sin(a), z), np.float32) + np.array(n) * 0.004
        b = len(V) * len(base)
        V.append(p)
        F += [tuple(b + j for j in q) for q in fc]
    return mesh_np('grain', np.concatenate(V), F, M('grain', '#FFFDF4', rough=0.45, spec=0.35, sheen=0.2))


def bap():
    """고봉밥 한 그릇."""
    t = Thing()
    f, h = P('riceb', '#9CC7B4', 0.10, 6.0)
    bowl(t, f, h, 0.275, 0.0, 0.235, 0.125)
    nf, nh = P('navy', '#2D4E86', 0.18, 9.0)
    ring = [(CX + 0.2785 * math.cos(a), 0.2785 * math.sin(a), 0.185) for a in np.linspace(0, TAU, 65)[:-1]]
    t.body(L.tube('line', ring, 0.0085, nf, cyclic=True), nh, ln=0.007, long=0)
    rf, rh = P('rice', '#FFFBEF', 0.05, 9.0)
    dome = lambda u: (0.246 * math.sin(u * math.pi / 2) ** 0.9, 0.205 + 0.235 * math.cos(u * math.pi / 2))
    t.body(L.lathe('dome', [(0, dome(0)[1])] + [dome(u) for u in np.linspace(0.12, 1, 12)], rf, None, (CX, 0, 0), seg=64), rh, ln=0.010, long=0)
    t.body(grains(dome, 1100, 4))
    return t


def gam():
    """감."""
    t = Thing()
    f, h = P('gam', '#E4631C', 0.15, 3.5)
    prof = [(0, 0.335), (0.05, 0.345), (0.12, 0.372), (0.19, 0.368), (0.245, 0.322), (0.274, 0.24), (0.262, 0.145), (0.215, 0.062), (0.14, 0.020), (0.06, 0.006)]
    t.body(L.lathe('gam', prof, f, None, (CX, 0, 0), seg=96, rfun=lambda a, q: 1 + 0.040 * math.cos(4 * a + 0.8) * math.sin(math.pi * min(1, q * 1.2))), h, ln=0.015, long=1500)
    gf, gh = P('calyx', '#6E8A3C', 0.25, 7.0)
    for i in range(4):
        a = TAU * i / 4 + 0.45
        d = Vector((math.cos(a), math.sin(a), 0))
        path = [Vector((CX, 0, 0.352)) + d * (0.155 * s) + Vector((0, 0, 0.035 * math.sin(s * 2.4) + 0.020 * s * s)) for s in np.linspace(0, 1, 9)]
        t.bit(blade('cal', path, lambda s: 0.066 * petal(s), gf, 0.009, (0, 0, 1)), (CX, 0, 0.355), gh, ln=0.012, seed=5 + i)
    t.bit(L.tube('stem', [(CX, 0, 0.35), (CX + 0.004, 0, 0.40), (CX + 0.022, -0.004, 0.438)], 0.017, P('stem', '#6B4A2C', 0.2)[0]), (CX, 0, 0.36))
    return t


def bam():
    """밤 두 톨. 둘째 장은 불에 구워져 껍질이 벌어진 군밤."""
    t = Thing()
    f, h = P('bam', '#6E3820', 0.24, 2.6)
    bf, bh = P('bambase', '#D6B283', 0.14, 9.0)

    def nut(x, y, k, rz, tilt):
        def shape(a, q):
            return 1 + 0.05 * math.cos(2 * a)
        prof = [(0, 0.415), (0.022, 0.400), (0.060, 0.372), (0.130, 0.330), (0.195, 0.265), (0.226, 0.190), (0.222, 0.115), (0.185, 0.050), (0.120, 0.012), (0.05, 0.002)]
        T = Matrix.Translation((CX + x, y, 0)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'Y') @ Matrix.Diagonal((k, k * 0.74, k, 1))
        o = L.lathe('nut', prof, f, None, (0, 0, 0), seg=80, rfun=shape)
        o.matrix_world = T
        so = t.body(o, h, per=52000, ln=0.011, r=0.0005, long=900, seed=int(k * 10))
        o = L.lathe('hil', [(0, 0.118), (0.10, 0.117), (0.2285, 0.105), (0.231, 0.095), (0.192, 0.046), (0.125, 0.008), (0.05, -0.003)], bf, None, (0, 0, 0), seg=80, rfun=shape, zfun=lambda a, q: 0.012 * math.sin(a * 2) * (q < 0.5))
        o.matrix_world = T
        t.body(o, bh, per=60000, ln=0.011, long=900, seed=int(k * 20))
        for j in range(5):
            o = blade('tip', arc((0, 0, 0.405), (0.030 * math.cos(j * 1.3), 0.030 * math.sin(j * 1.3), 0.462), (0, 0, 0)), lambda s: 0.0075 * (1 - s * 0.7), bf, 0.004)
            o.matrix_world = T
            t.bit(o, tuple(T @ Vector((0, 0, 0.40))), bh, ln=0.010, seed=j)
        return T
    T = nut(-0.045, -0.06, 1.0, 0.0, 0.10)
    nut(0.205, 0.10, 0.74, 0.5, 0.45)
    # 벌어진 속: 노란 살과 말려 올라간 껍질
    yf, yh = P('bamin', '#F7C64A', 0.10, 6.0)
    o = L.ball('flesh', 1, yf, None, (0, -0.108, 0.235), (0.098, 0.128, 0.132), seg=48, rings=32)
    bpy.context.view_layer.update()
    o.matrix_world = T @ o.matrix_world
    flesh = solid(o)
    fz = Q.fuzz(flesh, 60000, 0.012, 0.0005, yh, None, front=False, far=False, lift=0.2, seed=4)
    peel = []
    for a in (0.75, 2.35, 3.9, 5.5):
        d = Vector((math.cos(a), 0, math.sin(a)))
        path = [Vector((0, -0.215, 0.235)) + d * (0.092 + 0.052 * s) + Vector((0, 0.045 * (1 - s) - 0.050 * s * s, 0)) for s in np.linspace(0, 1, 8)]
        o = blade('peel', path, lambda s: 0.072 * (1 - 0.9 * s), f, 0.012, (0, -1, 0))
        o.matrix_world = T
        o = solid(o)
        peel += [o, Q.fuzz(o, 60000, 0.012, 0.0005, h, None, front=False, far=False, lift=0.2, seed=5).h]
    roast = [flesh, fz.h] + peel

    def show(on):
        for o in roast:
            o.hide_render = not on
    t.plain = lambda: show(False)
    t.poses = [('a', lambda: show(False)), ('b', lambda: show(True))]
    return t


def mu():
    """무: 하얀 몸, 푸른 어깨, 무성한 무청."""
    t = Thing()
    f, h = P('mu', '#F6F2E4', 0.06, 5.0)
    for m in (f, h):                                        # 어깨로 갈수록 푸르다
        n = NT(m)
        s = sock(n.b, 'Base Color')
        src = next(q.from_socket for q in m.node_tree.links if q.to_socket == s)
        z = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), z.inputs[0])
        k = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, m.node_tree.nodes['raw'].outputs[0]), n.math('MULTIPLY', n.math('SUBTRACT', z.outputs[2], 0.40), 7.0, clamp=True), clamp=True)
        n.to('Base Color', n.mix(k, src, '#B9D07F'))
    prof = [(0, 0.560), (0.05, 0.558), (0.105, 0.545), (0.150, 0.510), (0.172, 0.44), (0.182, 0.34), (0.176, 0.24), (0.150, 0.150), (0.105, 0.075), (0.052, 0.026), (0.020, 0.004)]
    t.body(L.lathe('mu', prof, f, None, (CX, 0, 0), seg=80, rfun=lambda a, q: 1 + 0.02 * math.sin(3 * a + q * 7)), h, ln=0.014, long=1400)
    gf, gh = P('mucheong', '#5C9440', 0.28, 6.0)
    rng = np.random.default_rng(3)
    for i in range(9):
        a = TAU * i / 9 + 0.2
        d = Vector((math.cos(a), math.sin(a) * 0.8, 0))
        hgt, out = 0.30 + 0.13 * rng.random(), 0.12 + 0.13 * rng.random()
        path = [Vector((CX, 0, 0.545)) + d * (out * s ** 1.4) + Vector((0, 0, hgt * math.sin(min(1, s) * 1.9) / math.sin(1.9 if s > 0 else 1.9) * (1 if s < 0.8 else 1) - 0.0)) for s in np.linspace(0, 1, 16)]
        lobes = lambda s: (0.011 + 0.052 * max(0, math.sin(math.pi * max(0, (s - 0.22) / 0.78)) ** 0.7) * (0.72 + 0.28 * abs(math.sin(s * 15)))) if s < 0.995 else 0.004
        t.bit(blade('leaf', path, lobes, gf, 0.008, tuple(d * 0.9 + Vector((0, -0.5, 0.35))), 0.12), (CX, 0, 0.55), gh, ln=0.013, seed=10 + i, late=i % 2)
    t.bit(L.tube('root', [(CX, 0, 0.02), (CX + 0.01, -0.02, -0.005), (CX + 0.05, -0.05, 0.004)], 0.007, f, radii=[1, .7, .3]), (CX, 0, 0.02))
    return t


# ───────────── 하늘과 땅
def nun():
    """눈: 소복한 눈더미. 두 눈을 깜박인다."""
    t = Thing()
    f, h = P('snow', '#F3F8FC', 0.05, 3.5)
    ob = L.clay('snow', [('ball', (CX, 0, 0.12), (0.40, 0.30, 0.17)), ('ball', (CX - 0.05, 0.0, 0.27), (0.245, 0.215, 0.20)), ('ball', (CX + 0.24, 0.03, 0.13), (0.19, 0.18, 0.13)), ('ball', (CX - 0.28, -0.02, 0.08), (0.17, 0.16, 0.10)), ('ball', (CX + 0.05, -0.14, 0.07), (0.24, 0.16, 0.085))], 0.010, 14, f, lump=0.008, lump_scale=6.0)
    t.body(ob, h, per=70000, ln=0.017, long=2600)
    hit = L.on_mesh(t.mass[0].ob)
    bead = M('nunbead', '#10131A', rough=0.10, spec=0.6, coat=0.6, coat_rough=0.03)
    char = L.wool('nunlid', '#2A2E38')
    eyes, lids = [], []
    for x in (-0.128, 0.028):
        q = Vector(hit(CX + x, 0.30)[0])
        eyes.append(t.bit(L.ball('eye', 0.032, bead, None, tuple(q + Vector((0, -0.008, 0))), seg=32, rings=22), q))
        path = [(CX + x + u * 0.036, 0.296 - 0.020 * (1 - u * u)) for u in np.linspace(-1, 1, 13)]
        lids.append(L.strip('lid', path, 0.0090, hit, char, None, lift=0.024, taper=0.25))

    def look(shut):
        for e in eyes:
            for o in e.children_recursive:
                o.hide_render = shut
        for o in lids:
            o.hide_render = not shut
    def bare():
        look(False)
        for e in eyes:
            for o in e.children_recursive:
                o.hide_render = True
    t.plain = lambda: (bare(), [setattr(o, 'hide_render', True) for o in lids])
    t.poses = [('a', lambda: look(False)), ('b', lambda: look(True)), ('c', bare)]      # 처음 내릴 때는 그냥 눈(雪)이다. 셋째 장. 눈(目)은 나중에 뜬다
    return t


def dung():
    """덩이: 아직 말이 되지 못한 날양모. 정수리에 꼬불한 털 한 올이 섰다. 눈과 입은 lump.py가 따로 굽는다."""
    t = Thing()
    f, h = P('dung', RAW, 0.10, 4.0)
    so = t.body(L.clay('dung', [('ball', tuple(LUMP.c), tuple(LUMP.r))], 0.010, 8, f), h, per=66000, ln=0.024, long=3600)
    so.rest = LUMP.of(so.rest)
    so.set(so.rest)
    x, z = CX + 0.012, 0.515
    t.bit(L.tube('curl', [(x, 0, z - 0.02), (x + 0.004, 0, z + 0.045), (x + 0.042, 0, z + 0.082), (x + 0.078, 0, z + 0.058), (x + 0.066, 0, z + 0.026), (x + 0.040, 0, z + 0.034)], 0.0135, f, radii=[1.1, 1, .9, .8, .65, .4]), (x, 0, z), h, ln=0.016)
    return t


def puffed(name, outline, thick, material, rings=9, y=0.0):
    """평평한 윤곽을 쿠션처럼 부풀린다(앞은 -y). outline: (x, z) 목록."""
    n = len(outline)
    c = np.array(outline, float)
    # 가운데 줄기를 향해 오므린다
    V, F = [], []
    mid = c.mean(0)
    for side in (-1, 1):
        for r in range(rings):
            q = r / (rings - 1) * 0.985
            for p in c:
                V.append((mid[0] + (p[0] - mid[0]) * (1 - q), y + side * thick * math.sqrt(max(0, 1 - (1 - q) ** 2.6)), mid[1] + (p[1] - mid[1]) * (1 - q)))
    for s in (0, 1):
        for r in range(rings - 1):
            a, b = (s * rings + r) * n, (s * rings + r + 1) * n
            for k in range(n):
                f = (a + k, a + (k + 1) % n, b + (k + 1) % n, b + k)
                F.append(f if s == 0 else f[::-1])
    return L.mesh(name, V, F, material)


def dal():
    """달: 실에 매달려 내려온 초승달. 스스로 은은하게 빛난다."""
    t = Thing()
    f, h = P('dal', '#FBE08A', 0.10, 4.0)
    for m, e in ((f, 1.15), (h, 1.0)):
        n = NT(m)
        setv(n.b, Emission_Color=lin('#FFD97A'))
        n.to('Emission Strength', n.math('MULTIPLY', n.math('SUBTRACT', 1.0, m.node_tree.nodes['raw'].outputs[0]), e))
    cz, R = 0.66, 0.30
    pts, rad = [], []
    for s in np.linspace(-1, 1, 41):
        a = s * 2.12 + math.pi + 0.42
        w = 0.086 * max(0.02, (1 - abs(s) ** 2.1)) ** 0.85 + 0.010
        pts.append((CX + 0.10 + math.cos(a) * (R - w * 0.35), 0, cz + math.sin(a) * (R - w * 0.35)))
        rad.append(w)
    o = L.clay('dal', [('chain', pts, rad)], 0.0085, 10, f)
    for v in o.data.vertices:
        v.co.y *= 0.72
    b = t.body(o, h, per=62000, ln=0.020, long=2800)
    b.ob.lightgroup = 'self'
    for q in b.hair:
        q.h.lightgroup = 'self'
    th = M('dalthread', '#EADFC4', rough=0.8)
    t.bit(L.tube('string', [(CX + 0.055, 0, cz + R - 0.03), (CX + 0.055, 0, cz + R + 0.35), (CX + 0.055, 0, cz + R + 0.70)], 0.0042, th), (CX + 0.055, 0, cz + R - 0.02))
    star = []
    for k in range(10):
        a, r = TAU * k / 10 + math.pi / 2, 0.056 if k % 2 == 0 else 0.026
        star.append((CX + 0.215 + r * math.cos(a), 0.66 + r * math.sin(a)))
    so = t.bit(puffed('star', star, 0.020, f), (CX + 0.215, 0, 0.66), h, ln=0.010)
    for o in so.children_recursive:
        o.lightgroup = 'self'
    t.bit(L.tube('string2', [(CX + 0.215, 0, 0.71), (CX + 0.215, 0, 1.0), (CX + 0.215, 0, cz + R + 0.70)], 0.0034, th), (CX + 0.215, 0, 0.72))
    return t


def flower(t, x, y, z, k, f, h, cf, ch, face=0.9, i=0):
    d = Vector((0.0, -math.sin(face), math.cos(face)))
    u = Vector((1, 0, 0))
    w = d.cross(u).normalized()
    c = Vector((x, y, z))
    obs, hs = [], []
    for j in range(5):
        a = TAU * j / 5 + 0.3 + i
        v = u * math.cos(a) + w * math.sin(a)
        obs.append(blade('petal', [c + v * (0.012 + 0.066 * s) * k + d * (0.016 * math.sin(s * 2.2)) * k for s in np.linspace(0, 1, 9)], lambda s: 0.036 * k * petal(s), f, 0.008 * k, tuple(d)))
        hs.append(h)
    obs.append(L.ball('core', 0.022 * k, cf, None, tuple(c + d * 0.010 * k), seg=24, rings=16))
    hs.append(ch)
    t.bit(obs, c, hs, per=60000, ln=0.010, seed=30 + i, late=i % 3)


def bom():
    """봄: 돌 틈에서 솟은 풀과 꽃."""
    t = Thing()
    t.pad = 0.15  # 풀이 길어 옆으로 많이 뻗는다
    f, h = P('grass', '#6FA548', 0.25, 5.0)
    ob = L.clay('mound', [('ball', (CX, 0, 0.05), (0.34, 0.22, 0.12)), ('ball', (CX - 0.18, -0.02, 0.04), (0.20, 0.17, 0.09)), ('ball', (CX + 0.20, 0.0, 0.05), (0.19, 0.16, 0.10))], 0.010, 10, f, lump=0.008)
    up = lambda p, n: np.tile(np.array([0, 0, 1.6], np.float32), (len(p), 1))
    t.body(ob, h, per=42000, ln=0.050, r=0.0009, lift=0.9, curl=0.5, long=2600, flow=up)
    pk, yl, wt = P('pk', '#F07F9F', 0.14), P('yl', '#F6C53A', 0.12), P('wt', '#FFF6EA', 0.05)
    sf, sh = P('stalk', '#4F8A3A', 0.2)
    for i, (x, y, z, k, c, q) in enumerate(((-0.02, -0.02, 0.50, 1.35, pk, yl), (-0.20, -0.03, 0.36, 1.15, yl, pk), (0.17, -0.02, 0.40, 1.2, wt, yl), (0.29, 0.0, 0.25, 0.95, pk, yl), (-0.31, 0.02, 0.22, 0.90, wt, yl), (0.07, -0.13, 0.26, 1.0, yl, wt))):
        t.bit(L.tube('stalk', arc((CX + x * 0.7, y, 0.08), (CX + x, y, z - 0.01), (0.02 * (-1) ** i, 0, 0)), 0.0095, sf), (CX + x * 0.7, y, 0.09), sh, ln=0.009, late=i % 3)
        flower(t, CX + x, y - 0.012, z, k, *c, *q, face=1.15, i=i)
        for s in (-1, 1):
            if z > 0.3:
                b0 = Vector((CX + x * 0.85, y, z * 0.52))
                t.bit(blade('lf', arc(b0, b0 + Vector((s * 0.085, -0.01, 0.055)), (0, 0, 0.018)), lambda q_: 0.024 * petal(q_), sf, 0.006, (0, -0.8, 0.6)), b0, sh, ln=0.010, late=1)
    return t


def san():
    """산. 둘째 장은 눈 덮인 산."""
    t = Thing()
    f, h = P('san', '#5B8C4B', 0.28, 3.0)

    def peak(name, x, y, r, z, m, seed, lo=0.0):
        prof = [(0, z)] + [(r * q ** 0.92, lo + (z - lo) * (1 - q) ** 1.12) for q in np.linspace(0.06, 1, 13)]
        return L.lathe(name, prof, m, None, (CX + x, y, 0), seg=80, rfun=lambda a, q: 1 + 0.10 * math.sin(3 * a + seed) + 0.05 * math.sin(7 * a + seed * 2))
    t.body(peak('p1', -0.03, 0.05, 0.42, 0.92, f, 0.4), h, ln=0.024, long=2600, seed=1)
    t.body(peak('p2', 0.29, 0.0, 0.30, 0.58, f, 2.1), h, ln=0.024, long=2600, seed=2)
    t.body(peak('p3', -0.31, -0.02, 0.26, 0.44, f, 4.0), h, ln=0.024, long=2600, seed=3)
    tf, th = P('tree', '#2F6A40', 0.25, 6.0)
    for i, (x, y, z, k) in enumerate(((-0.16, -0.24, 0.10, 1.0), (0.06, -0.27, 0.06, 1.25), (0.33, -0.22, 0.09, 1.0), (-0.33, -0.18, 0.09, 0.85), (0.20, -0.18, 0.24, 0.80), (-0.06, -0.21, 0.30, 0.80))):
        t.bit(L.lathe('tree', [(0, z + 0.19 * k), (0.022 * k, z + 0.155 * k), (0.052 * k, z + 0.075 * k), (0.066 * k, z + 0.020 * k), (0.058 * k, z)], tf, None, (CX + x, y, 0), seg=36), (CX + x, y, z), th, ln=0.018, lift=0.3, late=i % 2)
    sf, sh = P('sancap', '#F4F8FB', 0.05, 5.0)
    cap = []
    for x, y, r, z, lo, sd in ((-0.03, 0.05, 0.42, 0.92, 0.0, 0.4), (0.29, 0.0, 0.30, 0.58, 0.0, 2.1), (-0.31, -0.02, 0.26, 0.44, 0.0, 4.0)):
        prof = [(0, z + 0.022)] + [(r * q ** 0.92 + 0.016, lo + (z - lo) * (1 - q) ** 1.12 + 0.014) for q in np.linspace(0.05, 0.44, 8)]
        o = solid(L.lathe('cap', prof, sf, None, (CX + x, y, 0), seg=80, cap=False, rfun=lambda a, q, sd=sd: 1 + 0.10 * math.sin(3 * a + sd) + 0.05 * math.sin(7 * a + sd * 2) + 0.16 * q * math.sin(9 * a + sd), zfun=lambda a, q, sd=sd: -0.055 * q * (1 + math.sin(9 * a + sd))))
        cap += [o, Q.fuzz(o, 60000, 0.020, 0.0006, sh, None, front=False, far=False, lift=0.2, seed=8).h]
    show = lambda on: [setattr(o, 'hide_render', not on) for o in cap]
    t.plain = lambda: show(False)
    t.poses = [('a', lambda: show(False)), ('b', lambda: show(True))]
    return t


def dol():
    """돌: 이끼 낀 큰 돌과 작은 돌 둘."""
    t = Thing()
    f, h = P('dol', '#8E8E8C', 0.20, 7.0, bump=0.8)
    big = L.clay('dol', [('ball', (CX - 0.03, 0.02, 0.17), (0.27, 0.21, 0.185)), ('ball', (CX + 0.09, 0.0, 0.215), (0.185, 0.17, 0.165)), ('ball', (CX - 0.14, -0.02, 0.13), (0.18, 0.17, 0.14))], 0.010, 7, f, lump=0.020, lump_scale=7.0)
    t.body(big, h, per=60000, ln=0.011, long=1200)
    for i, (x, y, k) in enumerate(((0.31, -0.09, 0.085), (-0.27, -0.15, 0.065))):
        t.bit(L.clay('peb', [('ball', (CX + x, y, k * 0.78), (k * 1.25, k * 1.0, k * 0.85))], 0.007, 5, f, lump=0.010, lump_scale=14), (CX + x, y, 0.02), h, ln=0.010, seed=6 + i, late=i)
    mf, mh = P('moss', '#7FA044', 0.25, 8.0)
    t.bit(L.clay('moss', [('ball', (CX + 0.055, -0.03, 0.372), (0.105, 0.085, 0.022)), ('ball', (CX - 0.045, -0.05, 0.350), (0.070, 0.060, 0.022)), ('ball', (CX + 0.150, -0.075, 0.325), (0.055, 0.045, 0.030))], 0.007, 5, mf), (CX + 0.05, 0, 0.35), mh, per=50000, ln=0.020, lift=0.6)
    return t


# ───────────── 손에 쥐는 것과 몸
def buk():
    """북. 둘째 장은 가죽이 쑥 들어간 순간."""
    t = Thing()
    f, h = P('buk', '#A63B26', 0.18, 5.0)
    cz, R, dp = 0.40, 0.300, 0.26
    prof = [(R * 0.93, -dp / 2), (R * 1.0, -dp / 2 + 0.03), (R * 1.09, 0), (R * 1.0, dp / 2 - 0.03), (R * 0.93, dp / 2)]
    o = L.lathe('barrel', prof[::-1], f, None, (0, 0, 0), seg=96)
    o.matrix_world = Matrix.Translation((CX, 0.02, cz)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    t.body(o, h, ln=0.014, long=1400)
    # 가죽과 삼태극
    NR, NA = 40, 192
    V, F, C = [(CX, 0, cz)], [], [0]
    for i in range(1, NR + 1):
        for j in range(NA):
            r, a = R * 0.965 * i / NR, TAU * j / NA
            V.append((CX + r * math.cos(a), 0, cz + r * math.sin(a)))
            q = r / 0.165
            C.append(0 if q > 1 else 1 + int(((a + 2.3 * q) / (TAU / 3)) % 3))
    for j in range(NA):
        F.append((0, 1 + (j + 1) % NA, 1 + j))
        for i in range(NR - 1):
            a, b = 1 + i * NA, 1 + (i + 1) * NA
            F.append((a + j, a + (j + 1) % NA, b + (j + 1) % NA, b + j))
    V = np.array(V, np.float32)
    rr = np.hypot(V[:, 0] - CX, V[:, 2] - cz) / (R * 0.965)
    y0 = -dp / 2 + 0.018 - 0.030 * np.sqrt(np.clip(1 - rr ** 2.6, 0, 1))
    V[:, 1] = y0
    lf, lh = P('skin', '#EFE0BE', 0.08, 5.0)
    for m in (lf, lh):
        n = NT(m)
        s = sock(n.b, 'Base Color')
        src = next(q.from_socket for q in m.node_tree.links if q.to_socket == s)
        at = n.node('ShaderNodeAttribute', attribute_name='tae')
        v = sock(at, 'Fac', True)
        cr = n.ramp(n.math('DIVIDE', v, 3.0), [(0.0, '#EFE0BE'), (0.17, '#C93A2B'), (0.50, '#2C58A6'), (0.84, '#EDB52F')], 'CONSTANT')
        k = n.math('MULTIPLY', n.math('GREATER_THAN', v, 0.5), n.math('SUBTRACT', 1.0, m.node_tree.nodes['raw'].outputs[0]))
        n.to('Base Color', n.mix(k, src, cr))
    skin = mesh_np('skin', V, F, lf, {'tae': np.array(C)})
    so = Soft(skin)
    for per, ln in ((60000, 0.010),):
        fz = so.fuzz(per, ln, 0.0005, lh, lift=0.12, seed=4, name='a')
        S.paint_hair(fz, 'tae', np.array(C, np.float32))
    t.mass.append(so)
    gold = M('stud', '#D9A441', rough=0.28, metal=0.9)
    t.bit([L.ball('stud', 0.017, gold, None, (CX + R * 0.985 * math.cos(a), -dp / 2 - 0.002, cz + R * 0.985 * math.sin(a)), (1, 0.7, 1), 20, 14) for a in np.linspace(0, TAU, 13)[:-1]], (CX, -dp / 2, cz))
    wf, wh = P('bukwood', '#7A4B2B', 0.18, 7.0)
    legs = [L.tube('leg', [(CX + s * 0.27, y, 0.02), (CX + s * 0.20, y, 0.12), (CX + s * 0.14, y, 0.20)], 0.024, wf) for s in (-1, 1) for y in (-0.09, 0.12)]
    t.bit(legs + [L.tube('bar', [(CX - 0.25, -0.09, 0.055), (CX, -0.09, 0.055), (CX + 0.25, -0.09, 0.055)], 0.018, wf)], (CX, 0, 0.03), wh, ln=0.010)
    base, hitv = so.rest.copy(), so.rest.copy()
    hitv[:, 1] = -dp / 2 + 0.018 + 0.050 * np.cos(np.clip(rr, 0, 1) * math.pi / 2) - 0.012 * np.sin(rr * 9) * (1 - rr)
    t.poses = [('a', lambda: so.set(base)), ('b', lambda: so.set(hitv))]
    return t


SKIN = '#F5AC80'                                            # 살구색 양모. 진짜 살색이면 털 난 사람 손처럼 보인다


def seam(parts, inset, start, step=0.012, soft=0.016, most=900):
    """둥근 토막을 이어 붙인 꼴의 앞모습 둘레에서 inset만큼 안쪽을 한 바퀴 따라간 길 [(x, z)…]. 봉제선이 지나갈 자리다. parts: [(길 [(x, z)…], 굵기 […])]"""
    segs = [(np.array(p[i], float), np.array(p[i + 1], float), r[i], r[i + 1]) for p, r in parts for i in range(len(p) - 1)]

    def far(q):
        d = []
        for a, b, ra, rb in segs:
            v = b - a
            t = min(1.0, max(0.0, float((q - a) @ v) / max(1e-9, float(v @ v))))
            d.append(float(np.linalg.norm(q - a - v * t)) - (ra + (rb - ra) * t))
        d = np.array(d)
        return -soft * math.log(np.exp(-(d - d.min()) / soft).sum()) + d.min() + inset

    def slope(q, e=0.0015):
        return np.array([far(q + (e, 0)) - far(q - (e, 0)), far(q + (0, e)) - far(q - (0, e))]) / (2 * e)

    def settle(q, n=5):
        for _ in range(n):
            g = slope(q)
            q = q - g * far(q) / max(1e-6, float(g @ g))
        return q
    p = first = settle(np.array(start, float), 12)
    out = [tuple(p)]
    for i in range(most):
        g = slope(p)
        p = settle(p + np.array([-g[1], g[0]]) / max(1e-6, float(np.linalg.norm(g))) * step, 2)
        if i > 8 and float(np.linalg.norm(p - first)) < step:
            break
        out.append(tuple(p))
    return out


def son():
    """손: 색동 소매에서 쑥 나온 봉제 손. 앞뒤 두 장을 크림색 실로 둘러 꿰매고 손금도 실로 떴다. 긴 털을 심으면 사람 털로 보여서 짧은 보풀만 심는다."""
    t = Thing()
    f, h = P('sonfelt', SKIN, 0.20, 5.5)
    tips = ((-0.082, -0.168, 0.655, 0.048), (-0.030, -0.060, 0.742, 0.053), (0.030, 0.060, 0.728, 0.053), (0.082, 0.165, 0.640, 0.047))
    P_ = [('ball', (CX, 0, 0.400), (0.158, 0.088, 0.150)), ('chain', [(CX, 0, 0.16), (CX, 0, 0.34)], [0.092, 0.110])]
    flat = [([(CX, 0.399), (CX, 0.401)], [0.152, 0.152]), ([(CX, 0.02), (CX, 0.34)], [0.092, 0.110])]
    for x0, x1, top, r in tips:
        P_.append(('chain', [(CX + x0, 0, 0.47), (CX + (x0 + x1) / 2, -0.010, (0.47 + top) / 2), (CX + x1, 0.0, top)], [r, r * 1.03, r * 1.04]))
        flat.append(([(CX + x0, 0.47), (CX + x1, top)], [r, r * 1.04]))
    P_.append(('chain', [(CX - 0.085, -0.012, 0.335), (CX - 0.190, -0.030, 0.405), (CX - 0.246, -0.032, 0.492)], [0.066, 0.059, 0.053]))
    flat.append(([(CX - 0.085, 0.335), (CX - 0.190, 0.405), (CX - 0.246, 0.492)], [0.066, 0.059, 0.053]))
    palm = t.body(L.clay('hand', P_, 0.0085, 9, f), h, per=90000, ln=0.0125, lift=0.10, curl=1.3, long=0)
    thread = M('sonthread', '#FFF3D2', rough=0.62)
    line = M('sonline', '#C9603F', rough=0.62)
    hit = L.on_mesh(palm.ob)
    on = lambda x, z, up=0.004: tuple(Vector(hit(x, z)[0]) + Vector(hit(x, z)[1]) * up)
    edge = [on(x, z) for x, z in seam(flat, 0.021, (CX + 0.150, 0.40)) if z > 0.20]
    k = max(range(len(edge)), key=lambda i: (Vector(edge[i]) - Vector(edge[i - 1])).length)      # 소매 속에서 끊긴 자리부터 잇는다
    t.bit(Q.dashes('stitch', edge[k:] + edge[:k], thread, 0.030, 0.021, 0.0048, 0.003), (CX, -0.05, 0.40), late=1)
    curve = lambda a, b, c: [on((1 - q) ** 2 * a[0] + 2 * q * (1 - q) * b[0] + q * q * c[0] + CX, (1 - q) ** 2 * a[1] + 2 * q * (1 - q) * b[1] + q * q * c[1]) for q in np.linspace(0, 1, 15)]
    t.bit([Q.dashes('line', curve(*c), line, 0.026, 0.010, 0.0046, 0.003, seed=9 + i) for i, c in enumerate((((-0.085, 0.455), (0.005, 0.410), (0.098, 0.470)), ((-0.098, 0.415), (0.010, 0.385), (0.060, 0.315)), ((-0.072, 0.402), (-0.010, 0.350), (-0.040, 0.290))))], (CX, -0.08, 0.38), late=1)
    cols = ('#C93A2B', '#F0B93A', '#2F6FB0', '#F7F1E3', '#4C9152')
    for i, c in enumerate(cols):
        sf, sh = P('sd' + str(i), c, 0.10, 7.0)
        z0, z1 = 0.012 + i * 0.043, 0.012 + (i + 1) * 0.043
        r0, r1 = 0.178 - i * 0.0085, 0.178 - (i + 1) * 0.0085
        t.body(L.lathe('cuff', [(r1 - 0.030, z1), (r1 - 0.006, z1 + 0.001), (r1, z1 - 0.006), ((r0 + r1) / 2 + 0.004, (z0 + z1) / 2), (r0, z0 + 0.005), (r0 - 0.010, z0)], sf, None, (CX, 0, 0), seg=72, rfun=None), sh, ln=0.012, long=900, seed=i)
        t.mass[-1].rest[:, 1] *= 0.78
        t.mass[-1].set(t.mass[-1].rest)
    return t


def bal():
    """발: 색동 바짓단에서 쑥 나온 봉제 발. 손과 한 벌이다. 발등과 발바닥을 크림색 실로 꿰맸고, 앞코에는 동글동글한 발가락 다섯이 붙었다. 발톱은 산호색 펠트 조각이다."""
    t = Thing()
    f, h = P('sonfelt', SKIN, 0.20, 5.5)
    P_ = [('chain', [(CX + 0.135, 0, 0.56), (CX + 0.135, 0, 0.40), (CX + 0.128, 0, 0.27), (CX + 0.118, 0, 0.152)], [0.116, 0.117, 0.127, 0.149]),      # 다리에서 뒤꿈치까지 한 줄기
          ('chain', [(CX + 0.118, 0, 0.149), (CX - 0.030, 0, 0.136), (CX - 0.160, -0.005, 0.138)], [0.147, 0.127, 0.138]),      # 발바닥
          ('chain', [(CX + 0.085, 0, 0.262), (CX - 0.030, 0, 0.215), (CX - 0.140, -0.005, 0.170)], [0.120, 0.118, 0.122])]      # 발등
    toes = []
    for deg, r, y in ((-8, 0.084, -0.052), (31, 0.056, -0.004), (54, 0.050, 0.030), (75, 0.044, 0.058), (94, 0.038, 0.080)):
        c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        x0, z0, x1, z1 = -0.160 - 0.090 * c, 0.138 + 0.090 * q, -0.160 - 0.186 * c, 0.138 + 0.186 * q
        toes.append((x0, z0, x1, z1, r, y))
        P_.append(('chain', [(CX + x0, y * 0.7, z0), (CX + x1, y, z1)], [r * 0.92, r]))
    foot = t.body(L.clay('foot', P_, 0.0085, 8, f), h, per=90000, ln=0.0125, lift=0.10, curl=1.3, long=0)
    nf, nh = P('balnail', '#E2664A', 0.16, 8.0)
    for i, (x0, z0, x1, z1, r, y) in enumerate(toes):
        d = Vector((x1 - x0, 0, z1 - z0)).normalized()
        n = (d * 0.42 + Vector((0, -0.92, 0.12))).normalized()
        c = Vector((CX + x1, y, z1)) + n * r * 0.99
        o = L.ball('nail' + str(i), 1, nf, None, tuple(c), (r * 0.44, r * 0.13, r * 0.52), seg=28, rings=18)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Matrix((d.cross(n).normalized(), -n, d)).transposed().to_quaternion()
        t.bit(o, tuple(c), nh, per=90000, ln=0.007, late=1)
    thread = M('sonthread', '#FFF3D2', rough=0.62)
    hit = L.on_mesh(foot.ob)
    on = lambda x, z, up=0.004: tuple(Vector(hit(CX + x, z)[0]) + Vector(hit(CX + x, z)[1]) * up)
    way = [Vector((x, z, 0)) for x, z in ((0.224, 0.485), (0.228, 0.34), (0.240, 0.215), (0.233, 0.135), (0.190, 0.086), (0.100, 0.079), (-0.020, 0.098), (-0.150, 0.088), (-0.245, 0.062), (-0.310, 0.066))]      # 발목 뒤에서 뒤꿈치를 돌아 발바닥을 따라 엄지까지 한 줄로 꿰맨다
    line = []
    for i in range(len(way) - 1):
        p0, p1, p2, p3 = way[max(0, i - 1)], way[i], way[i + 1], way[min(len(way) - 1, i + 2)]
        line += [p1 + (p2 - p0) * 0.5 * q + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * 0.5 * q * q + (p1 * 3 - p0 - p2 * 3 + p3) * 0.5 * q ** 3 for q in np.linspace(0, 1, 9)[:-1]]
    t.bit(Q.dashes('stitch', [on(p.x, p.y) for p in line], thread, 0.034, 0.023, 0.0052, 0.003, seed=4), (CX, -0.10, 0.10), late=1)
    cols = ('#F7F1E3', '#2F6FB0', '#F0B93A', '#C93A2B', '#4C9152')
    for i, c in enumerate(cols):
        sf, sh = P('bd' + str(i), c, 0.10, 7.0)
        z0, z1 = 0.500 + i * 0.056, 0.500 + (i + 1) * 0.056
        r0, r1 = 0.154 + i * 0.0075, 0.154 + (i + 1) * 0.0075
        top = [(0.0, z1 + 0.004), (r1 - 0.040, z1 + 0.003)] if i == 4 else [(r1 - 0.030, z1)]
        t.body(L.lathe('cuff', top + [(r1 - 0.006, z1 + 0.001), (r1, z1 - 0.006), ((r0 + r1) / 2 + 0.004, (z0 + z1) / 2), (r0, z0 + 0.005), (r0 - 0.010, z0), (r0 - 0.045, z0 + 0.004)], sf, None, (CX + 0.14, 0, 0), seg=72, rfun=None), sh, ln=0.012, long=900, seed=i)
    return t


def but():
    """붓."""
    t = Thing()
    a, b = Vector((CX - 0.075, 0, 0.030)), Vector((CX + 0.200, 0, 1.02))
    d = (b - a).normalized()
    T = Matrix.Translation(a) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()

    def put(o):
        o.matrix_world = T
        return o
    f, h = P('butsul', '#EFE7D8', 0.10, 6.0)
    for m in (f, h):                                         # 먹을 머금은 끝
        n = NT(m)
        s = sock(n.b, 'Base Color')
        src = next(q.from_socket for q in m.node_tree.links if q.to_socket == s)
        z = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), z.inputs[0])
        nz = n.math('ADD', z.outputs[2], n.math('MULTIPLY', n.noise(n.coord('Object'), 26, 4, 0.6), 0.08))
        k = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, m.node_tree.nodes['raw'].outputs[0]), n.math('MULTIPLY', n.math('SUBTRACT', 0.235, nz), 26.0, clamp=True), clamp=True)
        n.to('Base Color', n.mix(k, src, '#17171C'))
    down = lambda p, n: np.tile(np.array(-d, np.float32) * 2.2, (len(p), 1))
    t.body(put(L.lathe('tip', [(0.062, 0.345), (0.078, 0.315), (0.092, 0.260), (0.090, 0.205), (0.070, 0.130), (0.040, 0.060), (0.014, 0.012), (0.003, 0.0)], f, None, seg=64)), h, per=60000, ln=0.050, r=0.0007, lift=0.05, curl=0.25, long=2200, flow=down)
    wf, wh = P('butwood', '#B98A4E', 0.16, 8.0)
    prof = [(0.018, 1.03), (0.031, 1.025), (0.033, 1.0)]
    for z in (0.86, 0.68, 0.52):
        prof += [(0.031, z + 0.012), (0.037, z), (0.031, z - 0.012)]
    prof += [(0.034, 0.44), (0.050, 0.405), (0.066, 0.375), (0.068, 0.345), (0.060, 0.330)]
    t.body(put(L.lathe('handle', prof, wf, None, seg=48)), wh, per=52000, ln=0.008, long=600)
    rf, rh = P('butcord', '#B8322A', 0.15, 8.0)
    top = T @ Vector((0, 0, 1.03))
    loop = [tuple(top + Vector((0.058 * math.sin(q) * (1 + 0.3 * math.cos(q)), 0, 0.075 - 0.075 * math.cos(q)))) for q in np.linspace(0, TAU, 25)[:-1]]
    t.bit(L.tube('loop', loop, 0.0085, rf, cyclic=True), top, rh, ln=0.008)
    return t


def gat():
    """갓. 다른 물건의 머리에도 얹는다."""
    t = Thing()
    f, h = P('gat', '#1C1A20', 0.35, 6.0)
    prof = [(0, 0.292), (0.08, 0.292), (0.138, 0.286), (0.150, 0.270), (0.156, 0.18), (0.166, 0.075), (0.180, 0.050), (0.26, 0.040), (0.36, 0.024), (0.432, 0.010), (0.440, 0.002), (0.432, -0.004), (0.36, 0.008), (0.25, 0.024), (0.17, 0.030)]
    t.body(L.lathe('gat', prof, f, None, (CX, 0, 0.012), seg=112, cap=False), h, per=66000, ln=0.012, r=0.0005, long=1400)
    bf, bh = P('gatband', '#5B3A8C', 0.18, 8.0)
    ring = [(CX + 0.1655 * math.cos(a), 0.1655 * math.sin(a), 0.105) for a in np.linspace(0, TAU, 49)[:-1]]
    t.body(L.tube('band', ring, 0.015, bf, cyclic=True), bh, ln=0.009, long=0)
    return t


def ot():
    """옷: 옷걸이에 걸린 노란 저고리."""
    t = Thing()
    f, h = P('ot', '#F1BE45', 0.10, 4.0)
    top, bot = 0.90, 0.40
    half = [(0.055, top), (0.120, top - 0.006), (0.225, top - 0.045), (0.345, top - 0.130), (0.445, top - 0.245), (0.478, top - 0.320), (0.450, top - 0.372), (0.395, top - 0.385), (0.330, top - 0.335), (0.262, top - 0.268), (0.222, top - 0.250), (0.236, top - 0.36), (0.246, bot + 0.015), (0.225, bot - 0.004), (0.12, bot - 0.018), (0.0, bot - 0.022)]
    out = [(CX + x, z) for x, z in half] + [(CX - x, z) for x, z in reversed(half[:-1])]
    dense = []
    for a, b in zip(out, out[1:] + out[:1]):
        k = max(1, int(math.hypot(a[0] - b[0], a[1] - b[1]) / 0.02))
        dense += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    # 소매가 끊기지 않게 겹친 덩이로 빚는다
    parts = []
    for z in np.linspace(bot + 0.02, top - 0.04, 14):
        w = 0.245 - 0.020 * math.sin((z - bot) / (top - bot) * math.pi) if z < top - 0.12 else 0.225 - (z - top + 0.12) * 1.15
        for x in np.linspace(-w + 0.045, w - 0.045, 9):
            parts.append(('ball', (CX + x, 0, z), (0.050, 0.044 * (1 - 0.25 * abs(x) / w), 0.040)))
    for s in (-1, 1):
        parts.append(('chain', [(CX + s * 0.14, 0, top - 0.085), (CX + s * 0.265, 0, top - 0.150), (CX + s * 0.365, 0, top - 0.245), (CX + s * 0.415, 0, top - 0.320)], [0.075, 0.078, 0.070, 0.062]))
    o = L.clay('jacket', parts, 0.0095, 9, f)
    for v in o.data.vertices:
        v.co.y *= 0.82
    t.body(o, h, per=60000, ln=0.018, long=1900)
    pf, ph = P('otcuff', '#E2607E', 0.12, 6.0)
    for s in (-1, 1):
        a = Vector((CX + s * 0.390, 0, top - 0.285))
        d = Vector((s * 0.55, 0, -0.83)).normalized()
        o = L.lathe('cuff', [(0.040, 0.052), (0.070, 0.050), (0.074, 0.030), (0.074, -0.020), (0.068, -0.034), (0.05, -0.036)], pf, None, seg=48)
        o.matrix_world = Matrix.Translation(a + d * 0.030) @ d.to_track_quat('-Z', 'Y').to_matrix().to_4x4() @ Matrix.Diagonal((1.0, 0.80, 1, 1))
        t.body(o, ph, ln=0.014, long=900)
    wf, wh = P('otcollar', '#FFF9EE', 0.04, 6.0)
    hit = L.on_mesh(t.mass[0].ob)
    on = lambda x, z, l=0.010: tuple(Vector(hit(CX + x, z)[0]) + Vector((0, -l, 0)))
    t.bit(blade('col1', [on(x, z) for x, z in ((-0.066, top - 0.025), (-0.050, top - 0.075), (-0.010, top - 0.150), (0.050, top - 0.225))], 0.021, wf, 0.010), (CX, -0.05, top - 0.1), wh, ln=0.009)
    t.bit(blade('col2', [on(x, z, 0.014) for x, z in ((0.066, top - 0.025), (0.050, top - 0.075), (0.012, top - 0.145), (-0.020, top - 0.190))], 0.021, wf, 0.010), (CX, -0.05, top - 0.1), wh, ln=0.009)
    rf, rh = P('otribbon', '#C93A3A', 0.12, 6.0)
    for x1, z1, b in ((-0.035, bot - 0.10, -0.02), (0.075, bot - 0.02, 0.03)):
        t.bit(blade('rib', arc(on(0.035, top - 0.240, 0.022), (CX + x1, -0.075, z1), (b, -0.012, 0)), 0.021, rf, 0.007), on(0.035, top - 0.24), rh, ln=0.010, late=1)
    t.bit(blade('loop', arc(on(0.040, top - 0.235, 0.030), (CX + 0.165, -0.085, top - 0.215), (0, -0.01, 0.045)), lambda q: 0.012 + 0.018 * petal(q), rf, 0.010), on(0.035, top - 0.24), rh, ln=0.010, late=1)
    gf, gh = P('hanger', '#8A5A34', 0.16, 8.0)
    stand = t.bit([L.tube('pole', [(CX, 0.02, 0.02), (CX, 0.02, 0.5), (CX, 0.02, 1.0)], 0.017, gf), L.tube('hook', arc((CX - 0.19, 0.01, top - 0.055), (CX + 0.19, 0.01, top - 0.055), (0, 0, 0.055)), 0.015, gf), L.ball('knob', 0.030, gf, None, (CX, 0.02, 1.01), seg=28, rings=18), L.lathe('foot', [(0, 0.050), (0.05, 0.047), (0.115, 0.032), (0.130, 0.012), (0.120, 0.002)], gf, None, (CX, 0.02, 0), seg=48)], (CX, 0.02, 0.04), gh, ln=0.009)

    def bare(on):
        for o in stand.children_recursive:
            o.hide_render = on
    t.plain = lambda: bare(False)
    t.poses = [('a', lambda: bare(False)), ('b', lambda: bare(True))]
    return t


def som():
    """솜: 목화 한 송이."""
    t = Thing()
    f, h = P('som', '#FBF9F4', 0.04, 5.0)
    ob = L.clay('som', [('ball', (CX - 0.165, 0.0, 0.335), (0.150, 0.150, 0.150)), ('ball', (CX + 0.165, 0.0, 0.345), (0.150, 0.150, 0.150)), ('ball', (CX + 0.01, -0.085, 0.265), (0.140, 0.135, 0.130)), ('ball', (CX - 0.01, 0.02, 0.490), (0.150, 0.150, 0.140)), ('ball', (CX, 0.0, 0.345), (0.13, 0.11, 0.13))], 0.009, 3, f, lump=0.010, lump_scale=9)
    t.body(ob, h, per=90000, ln=0.026, r=0.0005, lift=0.42, curl=2.4, long=3000)
    bf, bh = P('boll', '#7A5232', 0.22, 6.0)
    for i in range(5):
        a = TAU * i / 5 + 0.9
        d = Vector((math.cos(a), math.sin(a) * 0.8, 0))
        path = [Vector((CX, -0.02, 0.105)) + d * (0.300 * s) + Vector((0, 0, 0.150 * s ** 1.6)) for s in np.linspace(0, 1, 11)]
        t.bit(blade('sep', path, lambda s: 0.078 * petal(s), bf, 0.012, tuple(d * 0.4 + Vector((0, 0, -1)))), (CX, 0, 0.12), bh, ln=0.012, seed=i)
    t.bit(L.tube('stem', [(CX, 0, 0.12), (CX + 0.012, 0, 0.06), (CX + 0.035, -0.01, 0.0)], 0.022, bf), (CX, 0, 0.11), bh, ln=0.010)
    return t


# ───────────── 사는 것
def eyes(t, so, spots, r=0.024, name='eye', lid=None):
    hit = L.on_mesh(so.ob)
    bead = M(name + 'bead', '#0C0A0A', rough=0.10, spec=0.6, coat=0.6, coat_rough=0.03)
    out = []
    for x, z in spots:
        q = Vector(hit(x, z)[0])
        out.append(t.bit(L.ball(name, r, bead, None, tuple(q + Vector((0, -r * 0.30, 0))), seg=32, rings=22), q))
    if lid:                                                  # 둘째 장은 눈을 감는다
        char = L.wool('lidwool', '#2A2320')
        lids = [L.strip('lid', [(x + u * r * 1.35, z - r * 0.62 * (1 - u * u) + r * 0.2) for u in np.linspace(-1, 1, 13)], r * 0.32, hit, char, None, lift=lid, taper=0.25) for x, z in spots]

        def look(shut):
            for e in out:
                for o in e.children_recursive:
                    o.hide_render = shut
            for o in lids:
                o.hide_render = not shut
        t.plain = lambda: [setattr(o, 'hide_render', True) for o in lids]
        t.poses = [('a', lambda: look(False)), ('b', lambda: look(True))]
    return out


def mal():
    """말: 갈기 까만 조랑말. 왼쪽을 본다."""
    t = Thing()
    f, h = P('mal', '#B9763F', 0.18, 4.0)
    c = CX + 0.04
    leg = lambda x, y, k: ('chain', [(c + x, y, 0.34), (c + x + k * 0.3, y, 0.19), (c + x + k, y, 0.055)], [0.072, 0.046, 0.043])
    body = [('ball', (c + 0.07, 0, 0.44), (0.265, 0.145, 0.155)), ('ball', (c - 0.10, 0, 0.455), (0.150, 0.138, 0.155)), ('ball', (c + 0.22, 0, 0.45), (0.140, 0.140, 0.150)),
            ('chain', [(c - 0.17, 0, 0.50), (c - 0.235, 0, 0.62), (c - 0.270, 0, 0.735)], [0.118, 0.092, 0.080]), ('chain', [(c - 0.270, 0, 0.750), (c - 0.355, 0, 0.690), (c - 0.425, 0, 0.625)], [0.090, 0.074, 0.062]),
            leg(-0.135, -0.065, -0.015), leg(-0.125, 0.075, 0.035), leg(0.235, -0.065, 0.010), leg(0.225, 0.075, 0.060)]
    so = t.body(L.clay('mal', body, 0.0095, 9, f), h, per=60000, ln=0.020, long=2000)
    cf, ch = P('malm', '#EED9B6', 0.10, 6.0)
    t.bit(L.ball('muz', 1, cf, None, (c - 0.445, 0, 0.612), (0.062, 0.070, 0.058), seg=40, rings=28), (c - 0.43, 0, 0.62), ch, ln=0.014)
    dk = M('malnos', '#3A241A', rough=0.6)
    t.bit(L.ball('nos', 0.0105, dk, None, (c - 0.478, -0.052, 0.622), seg=16, rings=12), (c - 0.46, -0.05, 0.62), late=1)
    hf, hh = P('hoof', '#2E2320', 0.25, 7.0)
    for x, y in ((-0.150, -0.065), (-0.090, 0.075), (0.245, -0.065), (0.285, 0.075)):
        t.bit(L.lathe('hoof', [(0.030, 0.062), (0.046, 0.058), (0.054, 0.012), (0.050, 0.002)], hf, None, (c + x, y, 0), seg=32), (c + x, y, 0.05), hh, ln=0.008)
    mf, mh = P('mane', '#2B1D18', 0.35, 8.0)
    crest = [(c - 0.345, 0.795), (c - 0.290, 0.835), (c - 0.225, 0.800), (c - 0.175, 0.730), (c - 0.130, 0.650), (c - 0.080, 0.590)]
    for i in range(5):
        x, z = crest[i][0] * 0.4 + crest[i + 1][0] * 0.6, crest[i][1] * 0.4 + crest[i + 1][1] * 0.6
        t.bit(L.clay('mane', [('chain', [(x, 0.01, z), (x + 0.030, -0.075, z - 0.020), (x + 0.048, -0.115, z - 0.085)], [0.048, 0.042, 0.018])], 0.008, 4, mf), (x, 0, z), mh, per=52000, ln=0.036, lift=0.35, curl=1.1, late=i % 2, seed=i)
    t.bit(L.clay('bang', [('chain', [(c - 0.300, -0.02, 0.835), (c - 0.355, -0.055, 0.800), (c - 0.385, -0.072, 0.755)], [0.042, 0.032, 0.012])], 0.008, 4, mf), (c - 0.30, 0, 0.83), mh, per=52000, ln=0.028, lift=0.35)
    for y in (-0.050, 0.050):
        t.bit(blade('ear', arc((c - 0.262, y, 0.815), (c - 0.245, y * 1.3, 0.925), (0.012, 0, 0)), lambda s: 0.034 * petal(s * 0.8 + 0.15), f, 0.012), (c - 0.26, y, 0.82), h, ln=0.012)
    t.bit(L.clay('tail', [('chain', [(c + 0.345, 0, 0.520), (c + 0.425, 0, 0.480), (c + 0.448, 0, 0.360), (c + 0.425, 0, 0.225)], [0.036, 0.050, 0.055, 0.022])], 0.008, 4, mf), (c + 0.34, 0, 0.52), mh, per=52000, ln=0.044, lift=0.25)
    eyes(t, so, ((c - 0.318, 0.742),), 0.023, 'maleye', 0.020)
    return t


def so_():
    """소: 방울을 단 누렁소. 왼쪽을 보다가 이쪽을 돌아본다."""
    t = Thing()
    f, h = P('so', '#C58A4A', 0.16, 4.0)
    c = CX + 0.05
    leg = lambda x, y: ('chain', [(c + x, y, 0.28), (c + x, y, 0.15), (c + x, y, 0.055)], [0.080, 0.058, 0.053])
    body = [('ball', (c + 0.09, 0.03, 0.375), (0.300, 0.185, 0.190)), ('ball', (c + 0.24, 0.03, 0.385), (0.165, 0.170, 0.180)), ('ball', (c - 0.10, 0.02, 0.400), (0.180, 0.170, 0.180)),
            leg(-0.110, -0.080), leg(-0.070, 0.105), leg(0.270, -0.080), leg(0.300, 0.105), ('chain', [(c - 0.13, 0, 0.43), (c - 0.22, -0.07, 0.475)], [0.150, 0.130])]
    so = t.body(L.clay('so', body, 0.0098, 10, f), h, per=60000, ln=0.021, long=2100)
    hx, hy, hz = c - 0.245, -0.150, 0.500
    head = t.body(L.clay('sohead', [('ball', (hx, hy, hz), (0.135, 0.120, 0.130)), ('ball', (hx, hy - 0.045, hz - 0.075), (0.112, 0.100, 0.092))], 0.0085, 8, f), h, per=62000, ln=0.018, long=1700, seed=5)
    cf, ch = P('som_', '#EED7AE', 0.10, 6.0)
    t.bit(L.ball('muz', 1, cf, None, (hx, hy - 0.100, hz - 0.098), (0.098, 0.068, 0.062), seg=44, rings=30), (hx, hy - 0.08, hz - 0.09), ch, ln=0.013)
    dk = M('sonos', '#4A2C20', rough=0.6)
    t.bit([L.ball('nos', 0.0125, dk, None, (hx + s * 0.038, hy - 0.160, hz - 0.082), (1, 0.6, 0.8), seg=18, rings=12) for s in (-1, 1)], (hx, hy - 0.15, hz - 0.08), late=1)
    gf, gh = P('horn', '#E9DDC2', 0.12, 7.0)
    for s in (-1, 1):
        t.bit(L.tube('horn', [(hx + s * 0.070, hy, hz + 0.105), (hx + s * 0.135, hy, hz + 0.135), (hx + s * 0.165, hy, hz + 0.205), (hx + s * 0.140, hy, hz + 0.255)], 0.024, gf, radii=[1, 1, .7, .25]), (hx + s * 0.07, hy, hz + 0.10), gh, ln=0.007)
        t.bit(blade('ear', arc((hx + s * 0.110, hy, hz + 0.055), (hx + s * 0.245, hy - 0.02, hz + 0.015), (0, 0, 0.018)), lambda q: 0.042 * petal(q * 0.86 + 0.1), f, 0.014), (hx + s * 0.11, hy, hz + 0.055), h, ln=0.013)
    bf, bh = P('sohoof', '#33261F', 0.25, 7.0)
    for x, y in ((-0.110, -0.080), (-0.070, 0.105), (0.270, -0.080), (0.300, 0.105)):
        t.bit(L.lathe('hoof', [(0.040, 0.062), (0.057, 0.058), (0.064, 0.012), (0.060, 0.002)], bf, None, (c + x, y, 0), seg=32), (c + x, y, 0.05), bh, ln=0.008)
    gold = M('bell', '#DDAA3E', rough=0.25, metal=0.95)
    t.bit([L.lathe('bell', [(0, 0.070), (0.018, 0.066), (0.030, 0.045), (0.040, 0.010), (0.046, 0.0), (0.040, -0.004)], gold, None, (hx + 0.01, hy - 0.115, hz - 0.265), seg=40), L.ball('clap', 0.013, gold, None, (hx + 0.01, hy - 0.115, hz - 0.268), seg=18, rings=12)], (hx, hy - 0.10, hz - 0.20), late=1)
    rf, rh = P('bellband', '#C23B32', 0.14, 8.0)
    t.bit(L.tube('band', [(hx - 0.105, hy - 0.02, hz - 0.135), (hx - 0.055, hy - 0.100, hz - 0.190), (hx + 0.01, hy - 0.115, hz - 0.200), (hx + 0.075, hy - 0.095, hz - 0.185), (hx + 0.130, hy + 0.0, hz - 0.135)], 0.014, rf), (hx, hy - 0.08, hz - 0.19), rh, ln=0.008)
    t.bit(L.clay('tail', [('chain', [(c + 0.385, 0.03, 0.470), (c + 0.440, 0.02, 0.400), (c + 0.440, 0.0, 0.270)], [0.020, 0.018, 0.016]), ('ball', (c + 0.437, 0, 0.235), (0.032, 0.030, 0.050))], 0.007, 4, f), (c + 0.38, 0.03, 0.47), h, ln=0.022)
    eyes(t, head, ((hx - 0.062, hz + 0.030), (hx + 0.062, hz + 0.030)), 0.024, 'soeye', 0.020)
    return t


def al():
    """알. 금이 가고, 병아리가 고개를 내민다."""
    t = Thing()
    f, h = P('al', '#F6E9D2', 0.06, 5.0)
    prof = [(0, 0.545), (0.045, 0.538), (0.098, 0.505), (0.142, 0.445), (0.172, 0.365), (0.184, 0.280), (0.174, 0.195), (0.140, 0.125), (0.090, 0.085), (0.04, 0.072)]
    egg = t.body(L.lathe('al', prof, f, None, (CX, 0, 0), seg=88), h, per=62000, ln=0.012, long=1200)
    nf, nh = P('nest', '#C79A55', 0.25, 9.0)
    rng = np.random.default_rng(8)
    ring = []
    for k in range(30):
        a, r, z = rng.random() * TAU, 0.205 + 0.035 * rng.random(), 0.035 + 0.075 * rng.random()
        ring.append(L.tube('straw', [(CX + r * 1.02 * math.cos(a + q), r * 0.80 * math.sin(a + q), z + 0.012 * math.sin(q * 5 + k)) for q in np.linspace(0, 1.3, 7)], 0.0105, nf))
    t.bit(ring, (CX, 0, 0.05), nh, per=30000, ln=0.012)
    dk = M('crack', '#6B4A34', rough=0.9)
    hit = L.on_mesh(egg.ob)
    zig = [(-0.165, 0.335), (-0.115, 0.372), (-0.070, 0.325), (-0.020, 0.378), (0.030, 0.322), (0.078, 0.372), (0.120, 0.330), (0.165, 0.360)]
    crack = L.tube('crack', [tuple(Vector(hit(CX + x, z)[0]) + Vector((0, -0.003, 0))) for x, z in zig], 0.0062, dk)
    crack.data.splines[0].order_u = 2
    # 갈라진 두 쪽과 병아리
    co = egg.rest.copy()
    a = np.arctan2(co[:, 1], co[:, 0] - CX)
    cut = 0.300 + 0.024 * np.sign(np.sin(a * 9)) * np.abs(np.sin(a * 9)) ** 0.6
    low, top = co.copy(), co.copy()
    low[:, 2] = np.minimum(co[:, 2], cut)
    yf, yh = P('chick', '#F8CE3E', 0.10, 5.0)
    ch = [solid(L.ball('chick', 1, yf, None, (CX, -0.005, 0.418), (0.146, 0.138, 0.142), seg=56, rings=38))]
    ch += [Q.fuzz(ch[0], 62000, 0.028, 0.0006, yh, None, front=False, far=False, lift=0.4, curl=1.2, seed=2).h, Q.fuzz(ch[0], 2600, 0.050, 0.0009, yh, None, front=False, far=False, lift=0.5, curl=1.6, seed=3, name='b').h]
    bead = L.mat('chickbead', '#0C0A0A', rough=0.1, spec=0.6, coat=0.6, coat_rough=0.03)
    ch += [L.ball('ceye', 0.0185, bead, None, (CX + x, -0.130, 0.462), seg=28, rings=18) for x in (-0.054, 0.054)]
    ch += [L.lathe('beak', [(0, 0.040), (0.010, 0.026), (0.022, 0.0), (0.016, -0.006)], L.wool('beak', '#EE7F2B'), None, (0, 0, 0), seg=28)]
    ch[-1].matrix_world = Matrix.Translation((CX, -0.143, 0.424)) @ Matrix.Rotation(math.radians(100), 4, 'X')
    capv = [(x, y, z) for x, y, z in ((0, 0.0, 0.0),)]
    hatprof = [(0, 0.245), (0.045, 0.238), (0.098, 0.205), (0.142, 0.145), (0.172, 0.065), (0.176, 0.050)]
    hat = solid(L.lathe('hat', hatprof, f, None, (0, 0, 0), seg=88, cap=False, zfun=lambda a_, q: 0.030 * (q > 0.85) * (1 if math.sin(a_ * 9) > 0 else -1)))
    hat.matrix_world = Matrix.Translation((CX + 0.020, 0.010, 0.462)) @ Matrix.Rotation(math.radians(13), 4, 'Y')
    hatz = [hat, Q.fuzz(hat, 62000, 0.012, 0.0006, h, None, front=False, far=False, lift=0.14, seed=6).h]

    def show(k):
        egg.set(co if k < 2 else low)
        crack.hide_render = k != 1
        for o in ch + hatz:
            o.hide_render = k != 2
    t.plain = lambda: show(0)
    t.poses = [('a', lambda: show(0)), ('b', lambda: show(1)), ('c', lambda: show(2))]
    return t


# ───────────── 집 안의 것
def bang():
    """방: 앞이 트인 작은 방. 이불이 깔려 있고 등이 켜져 있다."""
    t = Thing()
    f, h = P('bang', '#8C5A36', 0.16, 6.0)
    W, H, D_ = 0.92, 0.70, 0.42
    wall = lambda name, size, at, m=f: L.rbox(name, size, 0.018, m, None, at)
    for i, (s, p) in enumerate((((W, D_, 0.050), (CX, 0.05, 0.026)), ((W, D_, 0.046), (CX, 0.05, H)), ((0.046, D_, H), (CX - W / 2 + 0.02, 0.05, H / 2)), ((0.046, D_, H), (CX + W / 2 - 0.02, 0.05, H / 2)))):
        t.body(wall('w', s, p), h, ln=0.012, long=900, seed=i)
    pf, ph = P('paper', '#E9DDBD', 0.06, 4.0)
    t.body(wall('back', (W - 0.04, 0.03, H - 0.03), (CX, 0.235, H / 2), pf), ph, ln=0.010, long=400)
    # 요, 이불, 베개
    q1, q1h = P('yo', '#F6EFE0', 0.05, 5.0)
    q2, q2h = P('ibul', '#D9566B', 0.12, 4.0)
    q3, q3h = P('ibul2', '#F2C75A', 0.10, 5.0)
    t.bit(L.rbox('yo', (0.62, 0.27, 0.060), 0.028, q1, None, (CX - 0.05, 0.02, 0.082)), (CX, 0, 0.06), q1h, ln=0.012)
    t.bit(L.clay('ibul', [('ball', (CX + x, y, 0.118 + 0.012 * math.sin(x * 30)), (0.085, 0.085, 0.045)) for x in np.linspace(-0.13, 0.20, 7) for y in (-0.05, 0.03, 0.09)], 0.010, 8, q2), (CX, 0, 0.1), q2h, ln=0.016)
    t.bit(L.clay('fold', [('ball', (CX - 0.170, y, 0.128), (0.045, 0.060, 0.036)) for y in (-0.07, -0.01, 0.05, 0.10)], 0.009, 6, q3), (CX - 0.15, 0, 0.12), q3h, ln=0.014)
    t.bit(L.rbox('pil', (0.115, 0.19, 0.066), 0.030, q1, None, (CX - 0.275, 0.02, 0.140), (0, -0.12, 0)), (CX - 0.27, 0, 0.12), q1h, ln=0.012, late=1)
    # 창문과 달빛
    wf, wh = P('frame', '#A9713F', 0.14, 7.0)
    x0, z0 = CX + 0.17, 0.455
    glow = L.new_mat('winpane', '#2A3C6E')[0]
    fr = [L.rbox('fr', s, 0.006, wf, None, p) for s, p in (((0.225, 0.022, 0.020), (x0, 0.212, z0 + 0.095)), ((0.225, 0.022, 0.020), (x0, 0.212, z0 - 0.095)), ((0.020, 0.022, 0.21), (x0 - 0.105, 0.212, z0)), ((0.020, 0.022, 0.21), (x0 + 0.105, 0.212, z0)), ((0.012, 0.018, 0.19), (x0, 0.212, z0)), ((0.21, 0.018, 0.012), (x0, 0.212, z0)))]
    t.bit([L.rbox('pane', (0.20, 0.010, 0.18), 0.004, glow, None, (x0, 0.217, z0))] + fr, (x0, 0.21, z0), late=1)
    # 등
    lampm = L.new_mat('banglamp', '#FFE7B0')[0]
    b = NT(lampm)
    sock(b.b, 'Emission Color').default_value = (*lin('#FFD892')[:3], 1.0)
    setv(b.b, Emission_Strength=3.2)
    lm = L.ball('lamp', 0.052, lampm, None, (CX - 0.17, 0.04, 0.545), (1, 1, 0.86), seg=36, rings=24)
    lm.lightgroup = 'self'
    e = t.bit([lm, L.tube('cord', [(CX - 0.17, 0.04, 0.68), (CX - 0.17, 0.04, 0.59)], 0.005, L.wool('cord', '#2A2320'))], (CX - 0.17, 0.04, 0.66), late=1)
    for o in e.children_recursive:
        if o.name.startswith('lamp'):
            o.lightgroup = 'self'
    d = bpy.data.lights.new('banglight', 'POINT')
    d.energy, d.shadow_soft_size, d.color = 5.0, 0.05, lin('#FFC27A')[:3]
    lo = bpy.data.objects.new('banglight', d)
    lo.location = (CX - 0.15, -0.03, 0.470)
    lo.lightgroup = 'self'
    bpy.context.scene.collection.objects.link(lo)
    t.light = lo
    base = t.frame

    def frame(i):
        base(i)
        lo.hide_render = i < 5
    t.frame = frame
    return t


def sang():
    """상: 다리가 휜 소반."""
    t = Thing()
    f, h = P('sang', '#8F4A2A', 0.20, 5.0)
    out = L.rrect(0.80, 0.44, 0.12, 8)
    n = len(out)
    V, F = [], []
    rings = [(0.00, 0.292), (0.90, 0.292), (0.935, 0.296), (0.955, 0.318), (0.985, 0.322), (1.0, 0.310), (1.0, 0.272), (0.975, 0.262), (0.0, 0.262)]
    for k, z in rings:
        V += [(CX + x * k, y * k, z) for x, y in out]
    for r in range(len(rings) - 1):
        for k in range(n):
            F.append((r * n + k, (r + 1) * n + k, (r + 1) * n + (k + 1) % n, r * n + (k + 1) % n))
    t.body(L.mesh('top', V, F, f), h, per=56000, ln=0.010, long=900)
    legs = []
    for sx in (-1, 1):
        for y in (-0.135, 0.135):
            legs.append(L.tube('leg', [(CX + sx * 0.270, y, 0.262), (CX + sx * 0.335, y * 1.10, 0.190), (CX + sx * 0.305, y * 1.05, 0.090), (CX + sx * 0.355, y * 1.15, 0.014)], 0.026, f, radii=[1.25, 1.05, .8, 1.05]))
    t.bit(legs + [L.tube('apron', arc((CX - 0.265, -0.150, 0.250), (CX + 0.265, -0.150, 0.250), (0, 0, -0.030)), 0.014, f)], (CX, 0, 0.26), h, ln=0.010)
    return t


def don():
    """돈: 금빛 동전 더미와 원 글자를 수놓은 큰 동전."""
    t = Thing()
    f, h = P('don', '#E3B037', 0.14, 6.0)

    def coin(x, y, z, r, th, rot=(0, 0, 0), sd=1):
        o = L.cyl('coin', r, th, f, None, (CX + x, y, z), rot, th * 0.32, 56)
        return t.body(o, h, per=56000, ln=0.009, r=0.0005, long=700, seed=sd)
    for i in range(3):
        coin(-0.205 + 0.008 * math.sin(i * 2), 0.03, 0.034 + i * 0.058, 0.120, 0.054, sd=i)
    for i in range(2):
        coin(0.235 - 0.008 * i, -0.02, 0.034 + i * 0.058, 0.120, 0.054, sd=10 + i)
    tilt = math.radians(78)
    big = coin(0.0, -0.03, 0.292, 0.262, 0.070, (tilt, 0, 0.05), 20)
    hit = L.on_mesh(big.ob)
    th = M('donthread', '#FFF6DC', rough=0.8)
    on = lambda x, z: tuple(Vector(hit(CX + x, z)[0]) + Vector((0, -0.006, 0)))
    zc = 0.300
    marks = [[(-0.125, 0.085), (-0.070, -0.085), (0.0, 0.055), (0.070, -0.085), (0.125, 0.085)], [(-0.150, 0.022), (0.150, 0.022)], [(-0.150, -0.022), (0.150, -0.022)]]
    obs = []
    for m in marks:
        pts = []
        for a, b in zip(m, m[1:]):
            pts += [on(a[0] + (b[0] - a[0]) * q, zc + a[1] + (b[1] - a[1]) * q) for q in np.linspace(0, 1, 9)[:-1]]
        pts.append(on(m[-1][0], zc + m[-1][1]))
        o = L.tube('won', pts, 0.0115, th)
        o.data.splines[0].order_u = 2
        obs.append(o)
    t.bit(obs, (CX, -0.07, zc), late=1)
    rim = [on(0.222 * math.cos(a), zc - 0.006 + 0.222 * math.sin(a)) for a in np.linspace(0, TAU, 41)[:-1]]
    t.bit(Q.dashes('rim', rim, th, on=0.034, off=0.024, r=0.0052, closed=True), (CX, -0.07, zc), late=1)
    return t


def gul():
    """굴: 아늑한 돌굴."""
    t = Thing()
    f, h = P('gul', '#857A70', 0.22, 6.0, bump=0.8)
    parts = []
    for a in np.linspace(0.02, math.pi - 0.02, 11):
        x, z = 0.355 * math.cos(a), 0.420 * math.sin(a) + 0.05
        parts.append(('ball', (CX + x, 0.05, z), (0.135 + 0.02 * math.sin(a * 7), 0.21, 0.130 + 0.02 * math.cos(a * 5))))
    parts += [('ball', (CX - 0.10, 0.10, 0.52), (0.18, 0.18, 0.13)), ('ball', (CX + 0.18, 0.10, 0.45), (0.18, 0.18, 0.14)), ('ball', (CX, 0.30, 0.25), (0.36, 0.10, 0.28))]
    t.body(L.clay('gul', parts, 0.0105, 7, f, lump=0.020, lump_scale=7), h, per=56000, ln=0.014, long=1400)
    df, dh = P('gulin', '#2A2320', 0.2, 6.0)
    t.body(L.mesh('dark', [(CX - 0.30, 0.17, 0.0), (CX + 0.30, 0.17, 0.0), (CX + 0.30, 0.19, 0.48), (CX - 0.30, 0.19, 0.48)], [(0, 1, 2, 3)], df))
    gf, gh = P('gulmoss', '#6E9A46', 0.25, 7.0)
    t.bit(L.clay('moss', [('ball', (CX - 0.10, 0.02, 0.625), (0.150, 0.110, 0.030)), ('ball', (CX + 0.07, 0.0, 0.605), (0.110, 0.095, 0.030)), ('ball', (CX - 0.24, -0.04, 0.520), (0.075, 0.075, 0.034))], 0.008, 5, gf), (CX, 0, 0.6), gh, per=44000, ln=0.030, lift=0.7)
    for i, x in enumerate((-0.12, 0.02, 0.10)):
        t.bit(blade('vine', arc((CX + x, -0.115, 0.585 - 0.03 * i), (CX + x + 0.02, -0.150, 0.435 - 0.02 * i), (0.01, -0.02, 0)), lambda q: 0.012 + 0.016 * abs(math.sin(q * 9)), gf, 0.006), (CX + x, -0.12, 0.58), gh, ln=0.012, late=1)
    return t


def non():
    """논: 국그릇을 엎으면 나오는 무논. 물에 하늘이 비치고 모가 줄지어 선다."""
    t = Thing()
    f, h = P('levee', '#7C6A45', 0.20, 5.0)
    W_, D_ = 0.335, 0.200
    ring = [(CX + W_ * math.copysign(abs(math.cos(a)) ** 0.42, math.cos(a)), D_ * math.copysign(abs(math.sin(a)) ** 0.42, math.sin(a)), 0.050 + 0.006 * math.sin(a * 7)) for a in np.linspace(0, TAU, 65)]
    t.body(L.clay('levee', [('chain', ring, [0.052 + 0.007 * math.sin(i * 1.9) for i in range(65)])], 0.0085, 8, f, lump=0.006, lump_scale=9.0), h, per=60000, ln=0.016, long=1500)
    gf, gh = P('leveegrass', '#6E9B3E', 0.24, 7.0)
    t.bit([L.clay('tuft', [('chain', [(CX + W_ * math.cos(a) * 0.98, D_ * math.sin(a) * 1.05, 0.092) for a in np.linspace(a0, a0 + 0.8, 8)], [0.018 + 0.010 * math.sin(math.pi * i / 7) for i in range(8)])], 0.007, 4, gf) for a0 in (2.3, 3.7, 5.2, 0.2)], (CX, 0, 0.08), gh, per=52000, ln=0.030, lift=0.75)
    wm = M('nonwater', '#55707C', rough=0.06, spec=0.5, coat=0.6, coat_rough=0.03)
    n = 48
    V = [(CX, 0, 0.060)] + [(CX + W_ * 0.99 * math.copysign(abs(math.cos(a)) ** 0.42, math.cos(a)), D_ * 0.99 * math.copysign(abs(math.sin(a)) ** 0.42, math.sin(a)), 0.060) for a in np.linspace(0, TAU, n, endpoint=False)]
    t.body(L.mesh('nonw', V, [(0, i + 1, (i + 1) % n + 1) for i in range(n)], wm))
    sf, sh = P('mo', '#7DB73F', 0.24, 7.0)
    rng = np.random.default_rng(12)
    for r in range(3):
        y = 0.115 - 0.110 * r
        for c in range(6):
            x = -0.255 + 0.102 * c + 0.012 * rng.normal()
            obs = []
            for b in range(5):
                a = TAU * b / 5 + rng.random()
                hgt, out = 0.150 + 0.045 * rng.random(), 0.045 + 0.030 * rng.random()
                path = [(CX + x + out * math.cos(a) * q ** 1.6, y + out * math.sin(a) * q ** 1.6, 0.056 + hgt * math.sin(q * 1.45) / math.sin(1.45)) for q in np.linspace(0, 1, 9)]
                obs.append(blade('mo', path, lambda q: 0.0092 * (1 - q) ** 0.6 + 0.0012, sf, 0.0045, (0.2, -1, 0.1), n=8))
            t.bit(obs, (CX + x, y, 0.058), sh, per=40000, ln=0.008, late=(r + c) % 2, seed=r * 7 + c)
    return t


def fish():
    """물고기: 비늘을 하나씩 덧댄 통통한 펠트 물고기. 왼쪽을 보고 지느러미로 선다."""
    t = Thing()
    f, h = P('fish', '#2F8398', 0.16, 4.0)
    yaw = Matrix.Translation((CX, 0, 0)) @ Matrix.Rotation(math.radians(20), 4, 'Z')
    at = lambda q: tuple(yaw @ Vector(q))

    def put(o):
        bpy.context.view_layer.update()
        o.matrix_world = yaw @ o.matrix_world
        return o
    body = put(L.clay('fish', [('ball', (-0.01, 0, 0.375), (0.275, 0.165, 0.215)), ('ball', (-0.165, 0, 0.365), (0.170, 0.150, 0.168)), ('chain', [(0.15, 0, 0.385), (0.265, 0, 0.405), (0.345, 0, 0.415)], [0.135, 0.076, 0.046])], 0.0095, 12, f))
    so = t.body(body, h, per=60000, ln=0.017, long=1700)
    hit = L.on_mesh(so.ob)
    bf, bh = P('fishbelly', '#F6E6C8', 0.08, 5.0)
    t.body(put(L.clay('belly', [('ball', (-0.02, -0.012, 0.268), (0.215, 0.150, 0.115)), ('ball', (-0.16, -0.012, 0.268), (0.120, 0.128, 0.090))], 0.0085, 10, bf)), bh, per=60000, ln=0.014, long=1100, seed=4)
    # 비늘: 꼬리 쪽부터 겹쳐 붙인다
    tones = [P('scale%d' % i, c, 0.12, 8.0) for i, c in enumerate(('#5DB0BF', '#86CBD2', '#3F97AB'))]
    k = 0
    for c in range(6):
        x = 0.215 - 0.062 * c
        for r in range(5 if c % 2 else 4):
            z = 0.335 + 0.056 * r + (0 if c % 2 else 0.028) + 0.010 * (1 - c / 5)
            if z > 0.560 - 0.35 * max(0, x - 0.05):
                continue
            q = yaw @ Vector((x, 0, 0))
            p, nn = hit(q.x, z)
            o = L.ball('scale', 1, tones[(c + r) % 3][0], None, tuple(Vector(p) - Vector(nn) * 0.0015), (0.043, 0.0105, 0.040), seg=28, rings=18)
            o.rotation_mode = 'QUATERNION'
            o.rotation_quaternion = Vector(nn).to_track_quat('-Y', 'Z')
            t.bit(o, tuple(p), tones[(c + r) % 3][1], per=60000, ln=0.009, late=k % 2, seed=k)
            k += 1
    # 지느러미와 꼬리
    cf, ch = P('fin', '#EC7A56', 0.16, 6.0)
    fin = lambda name, pts, w, late=0, up=(0, -1, 0): t.bit(put(blade(name, pts, w, cf, 0.014, up)), at(pts[0]), ch, ln=0.012, late=late)
    for z1, b in ((0.640, 0.035), (0.205, -0.035)):
        fin('tail', arc((0.325, 0, 0.415), (0.520, 0, z1), (0.03, 0, b), 14), lambda q: 0.026 + 0.066 * math.sin(math.pi * min(1, q * 0.86 + 0.07)) ** 0.8, 1)
    for i, (x, dz, w) in enumerate(((-0.085, 0.105, 0.040), (-0.005, 0.135, 0.044), (0.080, 0.115, 0.040), (0.155, 0.075, 0.032))):
        fin('dor', arc((x, 0, 0.560 - 0.10 * max(0, x)), (x + 0.075, 0, 0.560 + dz), (-0.012, 0, 0.012), 10), lambda q, w=w: w * petal(q * 0.84 + 0.14), i % 2)
    for x, y, d in ((-0.105, -0.085, 0.0), (0.085, -0.075, 0.02), (-0.075, 0.085, 0.0), (0.115, 0.075, 0.02)):
        fin('foot', arc((x, y * 0.7, 0.215), (x + 0.075, y * 1.7, 0.012), (0.03, 0, 0.0), 10), lambda q: 0.026 + 0.032 * q, 0, (0.4, -1, 0))
    fin('arm', arc((-0.055, -0.150, 0.345), (0.085, -0.225, 0.285), (0, -0.02, 0.03), 10), lambda q: 0.060 * petal(q * 0.86 + 0.12), 1, (0, -1, 0.3))
    lf, lh = P('lips', '#EC7A56', 0.12, 8.0)
    t.bit(put(L.clay('lips', [('chain', [(-0.322, -0.052, 0.362), (-0.338, -0.018, 0.372), (-0.338, 0.018, 0.372), (-0.322, 0.052, 0.362)], [0.018, 0.022, 0.022, 0.018]), ('chain', [(-0.318, -0.046, 0.332), (-0.330, -0.016, 0.324), (-0.330, 0.016, 0.324), (-0.318, 0.046, 0.332)], [0.015, 0.019, 0.019, 0.015])], 0.006, 5, lf)), at((-0.32, 0, 0.35)), lh, ln=0.008)
    wf, wh = P('fisheye', '#FFFBF1', 0.03, 8.0)
    q = yaw @ Vector((-0.190, 0, 0))
    p, nn = hit(q.x, 0.432)
    w = L.ball('white', 1, wf, None, tuple(p), (0.058, 0.020, 0.058), seg=40, rings=26)
    w.rotation_mode = 'QUATERNION'
    w.rotation_quaternion = Vector(nn).to_track_quat('-Y', 'Z')
    t.bit(w, tuple(p), wh, ln=0.008)
    bead = M('fishbead', '#0C0A0A', rough=0.10, spec=0.6, coat=0.6, coat_rough=0.03)
    t.bit(L.ball('bead', 0.0315, bead, None, tuple(Vector(p) + Vector(nn) * 0.013 + Vector((-0.010, 0, 0.004))), seg=36, rings=24), tuple(p), late=1)
    return t


def bowl_only():
    """그릇: 엎어 쌓는 밥그릇 하나."""
    t = Thing()
    f, h = P('riceb', '#9CC7B4', 0.10, 6.0)
    prof = [(0, 0.150), (0.060, 0.151), (0.080, 0.160), (0.090, 0.152), (0.098, 0.138), (0.150, 0.104), (0.180, 0.054), (0.189, 0.014), (0.185, 0.002), (0.170, 0.000)]
    t.body(L.lathe('bowl', prof, f, None, (CX, 0, 0), seg=96), h, ln=0.012, long=900)
    nf, nh = P('navy', '#2D4E86', 0.18, 9.0)
    t.body(L.tube('line', [(CX + 0.1885 * math.cos(a), 0.1885 * math.sin(a), 0.034) for a in np.linspace(0, TAU, 65)[:-1]], 0.0070, nf, cyclic=True), nh, ln=0.006, long=0)
    return t


def petals():
    """꽃 한 송이: 봄이 닿은 것마다 돋는다. 분홍, 노랑, 하양 석 장."""
    t = Thing()
    pk, yl, wt = P('pk', '#F07F9F', 0.14), P('yl', '#F6C53A', 0.12), P('wt', '#FFF6EA', 0.05)
    t.body(L.ball('seed', 0.004, pk[0], None, (CX, 0.05, 0.30)), None)
    for c, q in ((pk, yl), (yl, pk), (wt, yl)):
        flower(t, CX, 0, 0.30, 1.6, *c, *q, face=1.35, i=0)
    e = [b[0] for b in t.bits]

    def only(k):
        for i, x in enumerate(e):
            for o in x.children_recursive:
                o.hide_render = i != k
    t.plain = lambda: only(0)
    t.poses = [('a', lambda: only(0)), ('b', lambda: only(1)), ('c', lambda: only(2))]
    return t


def chorong():
    """초롱: 휘어진 장대 끝에 매달린 종이 등. 길 놀이의 길가 등과 같은 꼴이라 계단의 초롱이 그 길로 이어져 보인다. 등만 스스로 빛난다(빛깔은 그릴 때 준다)."""
    t = Thing()
    wf, wh = P('pole', '#6E4229', 0.18, 7.0)
    x0, xl, cz, R, hh = CX - 0.105, CX + 0.075, 0.455, 0.112, 0.112
    t.body(L.tube('pole', [(x0, 0, 0.0), (x0, 0, 0.20), (x0 + 0.002, 0, 0.42), (x0 + 0.014, 0, 0.58), (x0 + 0.062, 0, 0.685), (xl - 0.045, 0, 0.705), (xl + 0.012, 0, 0.672), (xl + 0.022, 0, 0.640)], 0.0165, wf, radii=[1.25, 1.1, 1.0, 1.0, 0.95, 0.85, 0.7, 0.6]), wh, ln=0.008, long=260)
    t.body(L.lathe('foot', [(0, 0.052), (0.030, 0.050), (0.056, 0.036), (0.066, 0.014), (0.062, 0.0)], wf, None, (x0, 0, 0), seg=64), wh, ln=0.008, long=160, seed=2)
    f, h = P('hanji', '#F4E6CC', 0.05, 5.0)
    for m, e in ((f, 1.9), (h, 1.2)):
        n = NT(m)
        setv(n.b, Emission_Color=lin('#FFF0DA'))
        w = sock(n.node('ShaderNodeLayerWeight'), 'Facing', True)              # 가운데가 더 환하다: 속에 촛불이 있다
        n.to('Emission Strength', n.math('ADD', 0.35, n.math('MULTIPLY', n.math('POWER', n.math('SUBTRACT', 1.0, w), 1.6), e)))
    prof = []
    for i in range(97):
        q = i / 96
        prof.append((R * (0.60 + 0.40 * math.sin(math.pi * q) ** 0.62) * (1 + 0.030 * math.cos(TAU * 8 * q)), hh * (1 - 2 * q)))
    b = t.body(L.lathe('paper', prof, f, None, (xl, 0, cz), seg=112), h, per=52000, ln=0.007, long=700)
    b.ob.lightgroup = 'self'
    for q in b.hair:
        q.h.lightgroup = 'self'
    cf, ch = P('chorongcap', '#B5392C', 0.15, 7.0)
    cap = lambda z, s: L.lathe('cap', [(0, 0.017 * s), (0.044, 0.017 * s), (0.071, 0.009 * s), (0.075, -0.004 * s), (0.068, -0.011 * s)][::s], cf, None, (xl, 0, z), seg=72)
    t.bit([cap(cz + hh + 0.004, 1), cap(cz - hh - 0.004, -1)], (xl, 0, cz), ch, ln=0.007)
    gf, gh = P('chorongtassel', '#E3A02F', 0.12, 7.0)
    top, low = cz + hh + 0.018, cz - hh - 0.018
    t.bit([L.ball('knot', 0.0165, gf, None, (xl, 0, low - 0.012), (1, 1, 0.9), 24, 16)] + [L.tube('thread', [(xl + 0.4 * dx, dy * 0.4, low - 0.022), (xl + dx, dy, low - 0.055), (xl + dx * 1.15, dy, low - 0.088)], 0.0052, gf) for dx, dy in ((-0.012, 0), (0.012, 0.002), (0.0, -0.009), (0.004, 0.009))], (xl, 0, low), gh, ln=0.006)
    t.bit(L.tube('loop', [(xl, 0, top - 0.004), (xl + 0.004, 0, top + 0.024), (xl + 0.021, 0, 0.648)], 0.0050, M('chorongcord', '#2B2A33', rough=0.8)), (xl, 0, top))
    return t


def notes():
    """음표 둘: 하나짜리와 이어진 것. 북소리를 따라 창으로 날아든다."""
    t = Thing()
    f, h = P('notewool', '#F3BE45', 0.12, 5.0)
    for m, e in ((f, 0.55), (h, 0.45)):
        n = NT(m)
        setv(n.b, Emission_Color=lin('#FFD98A'), Emission_Strength=e)
    t.body(L.ball('seed', 0.004, f, None, (CX - 0.10, 0, 0.258)), None)      # 두 음표의 머리가 겹치는 자리에 숨는다
    lean = Matrix.Rotation(math.radians(-24), 3, 'Y')
    head = lambda x, z: ('ball', (x, 0, z), (0.082, 0.052, 0.060), lean)
    one = L.clay('one', [head(CX - 0.055, 0.265), ('chain', [(CX + 0.016, 0, 0.285), (CX + 0.016, 0, 0.42), (CX + 0.016, 0, 0.575)], [0.0175, 0.0175, 0.0195]), ('chain', [(CX + 0.016, 0, 0.575), (CX + 0.048, 0, 0.520), (CX + 0.092, 0, 0.470), (CX + 0.112, 0, 0.405), (CX + 0.092, 0, 0.345)], [0.0205, 0.0250, 0.0230, 0.0170, 0.0090])], 0.0052, 8, f)
    two = L.clay('two', [head(CX - 0.140, 0.250), head(CX + 0.075, 0.285), ('chain', [(CX - 0.070, 0, 0.27), (CX - 0.070, 0, 0.535)], [0.0170, 0.0185]), ('chain', [(CX + 0.145, 0, 0.305), (CX + 0.145, 0, 0.570)], [0.0170, 0.0185]), ('chain', [(CX - 0.070, 0, 0.528), (CX + 0.145, 0, 0.563)], [0.0290, 0.0290])], 0.0052, 8, f)
    e = [t.bit(o, (CX, 0, 0.40), h, per=60000, ln=0.011, seed=i + 1) for i, o in enumerate((one, two))]
    for x in e:
        for o in x.children_recursive:
            o.lightgroup = 'self'

    def only(k):
        for i, x in enumerate(e):
            for o in x.children_recursive:
                o.hide_render = i != k
    t.plain = lambda: only(0)
    t.poses = [('a', lambda: only(0)), ('b', lambda: only(1))]
    return t


def tteok():
    """떡: 부엌의 통에 담긴 것과 같은 하얀 가래떡 셋. 비취색 접시에 쌓았다."""
    t = Thing()
    pf, ph = P('riceb', '#9CC7B4', 0.10, 6.0)
    t.body(L.lathe('dish', [(0, 0.044), (0.150, 0.046), (0.215, 0.060), (0.262, 0.084), (0.274, 0.082), (0.268, 0.066), (0.215, 0.034), (0.130, 0.016), (0.120, 0.002)], pf, None, (CX, 0, 0), seg=96), ph, ln=0.011, long=700)
    f, h = P('tteok', '#FCF7EA', 0.05, 6.0)
    for i, (x, y, z, a, half) in enumerate(((0.0, -0.075, 0.118, 0.05, 0.150), (0.012, 0.078, 0.120, -0.06, 0.150), (-0.010, 0.000, 0.222, 0.16, 0.146))):
        ca, sa = math.cos(a), math.sin(a)
        t.body(L.clay('stick', [('chain', [(CX + x + s * half * ca, y + s * half * sa, z + 0.012 * s * (i == 2)) for s in (-1, -0.5, 0, 0.5, 1)], [0.058, 0.0635, 0.0650, 0.0635, 0.058])], 0.0060, 8, f), h, ln=0.009, long=500, seed=i + 1)
    return t


def ramyeon():
    """라면: 노란 그릇에 담긴 꼬불꼬불한 면. 계란 반 개와 파가 올라앉았다."""
    t = Thing()
    bf, bh = P('rambowl', '#D9502F', 0.14, 6.0)
    bowl(t, bf, bh, 0.285, 0.0, 0.235, 0.13)
    wf, wh = P('ramline', '#FBF1DC', 0.06, 9.0)
    t.body(L.tube('line', [(CX + 0.2835 * math.cos(a), 0.2835 * math.sin(a), 0.196) for a in np.linspace(0, TAU, 65)[:-1]], 0.0080, wf, cyclic=True), wh, ln=0.006, long=0)
    sf, sh = P('ramsoup', '#D8652B', 0.12, 7.0)
    t.body(L.lathe('soup', [(0, 0.232), (0.12, 0.230), (0.20, 0.222), (0.245, 0.210), (0.245, 0.19)], sf, None, (CX, 0, 0), seg=72), sh, ln=0.009, long=500)
    nf, nh = P('noodle', '#F6CF67', 0.10, 8.0)
    rng, curls = np.random.default_rng(4), []
    for i in range(46):                                      # 꼬불꼬불한 가닥: 물결치는 길을 둥근 더미 위에 감는다
        a, r, turn, wave, n = rng.random() * TAU, 0.175 * math.sqrt(rng.random()), rng.random() * TAU, 0.0115 + 0.004 * rng.random(), 15
        long, pts = 0.17 + 0.10 * rng.random(), []
        for k in range(n):
            u = (k / (n - 1) - 0.5) * long
            side = wave * math.sin(k * math.pi / 1.55 + i)
            bow = turn + u * 3.4
            x, y = r * math.cos(a) + u * math.cos(bow) - side * math.sin(bow), r * math.sin(a) + u * math.sin(bow) + side * math.cos(bow)
            d = min(1.0, math.hypot(x, y) / 0.215)
            x, y = x * min(1.0, 0.215 / max(1e-6, math.hypot(x, y))), y * min(1.0, 0.215 / max(1e-6, math.hypot(x, y)))
            pts.append((CX + x, y, 0.222 + 0.098 * math.cos(d * math.pi / 2) ** 0.8 + 0.010 * rng.random() + 0.006 * math.cos(k * math.pi / 1.55 + i)))
        curls.append(L.tube('noodle', pts, 0.0092, nf, res=4))
    t.bit(curls, (CX, 0, 0.24), nh, per=30000, ln=0.005)
    ef, eh = P('eggwhite', '#FFFBF1', 0.04, 8.0)
    yf, yh = P('eggyolk', '#F5A623', 0.10, 8.0)
    tilt = Matrix.Rotation(math.radians(38), 3, 'X') @ Matrix.Rotation(math.radians(-14), 3, 'Y')
    at = Vector((CX - 0.070, -0.090, 0.338))
    t.bit(L.clay('egg', [('ball', tuple(at), (0.076, 0.062, 0.030), tilt)], 0.0050, 6, ef), tuple(at), eh, ln=0.007, seed=5)
    t.bit(L.clay('yolk', [('ball', tuple(at + tilt @ Vector((0.004, 0, 0.022))), (0.040, 0.037, 0.018), tilt)], 0.0040, 5, yf), tuple(at), yh, ln=0.006, seed=6)
    gf, gh = P('scallion', '#5FA145', 0.22, 9.0)
    for i, (x, y, z, a) in enumerate(((0.085, -0.120, 0.322, 0.4), (0.135, -0.040, 0.318, 1.5), (0.045, -0.040, 0.348, 2.4), (0.060, 0.080, 0.340, 0.9), (-0.045, 0.060, 0.346, 2.0))):
        t.bit(L.cyl('pa', 0.023, 0.022, gf, None, (CX + x, y, z), (0.5 * math.cos(a) + 0.35, 0.4 * math.sin(a), a), 0.006, 24), (CX + x, y, z), gh, ln=0.008, seed=9 + i)
    return t


# ───────────── 그림만 서는 말: 부탁에는 나오지 않지만, 만들면 덩이가 아니라 제 모습으로 나타나 제 장난을 하는 것
def later(ob, hair=None, per=60000, ln=0.012, lift=0.16, seed=3):
    """둘째 장부터 나타나는 것: 굳혀서 털을 심고, 함께 껐다 켤 것들을 돌려준다."""
    o = solid(ob)
    return [o] + ([Q.fuzz(o, per, ln, 0.0005, hair, None, front=False, far=False, lift=lift, seed=seed).h] if hair else [])


def shown(obs, on):
    for o in obs:
        o.hide_render = not on


def shell(name, prof, thick, m_out, m_in, n=48):
    """돌림 꼴의 앞쪽 절반만 남긴 껍데기. 갈라진 면이 앞(-y)을 보고, 속은 패어 있다. (겉, 속)을 돌려준다."""
    prof = [(max(r, 0.0), z) for r, z in prof]
    k = len(prof)
    V, F = [], []
    for r, z in prof:
        V += [(r * math.cos(math.pi * j / (n - 1)), r * math.sin(math.pi * j / (n - 1)), z) for j in range(n)]
    for i in range(k - 1):
        F += [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for j in range(n - 1)]
    out = L.mesh(name, V, F, m_out)
    zs = [z for _, z in prof]
    mid, half = (max(zs) + min(zs)) / 2, (max(zs) - min(zs)) / 2
    inn = [(max(0.0, r - thick), mid + (z - mid) * (1 - thick / half)) for r, z in prof]
    V, F = [], []
    for r, z in inn:
        V += [(r * math.cos(math.pi * j / (n - 1)), r * math.sin(math.pi * j / (n - 1)) * 0.92, z) for j in range(n)]
    for i in range(k - 1):
        F += [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for j in range(n - 1)]
    b = len(V)                                               # 두께가 보이는 테두리
    for s in (1, -1):
        for (r0, z0), (r1, z1) in zip(prof, inn):
            V += [(s * r0, 0, z0), (s * (r0 + r1) / 2, -0.012, (z0 + z1) / 2), (s * r1, 0, z1)]
    for q in range(2):
        for i in range(k - 1):
            a = b + q * 3 * k + i * 3
            for e in range(2):
                f = (a + e, a + e + 1, a + e + 4, a + e + 3)
                F.append(f if q == 0 else f[::-1])
    return out, L.mesh(name + 'in', V, F, m_in)


def bak():
    """박: 지붕에서 여문 조롱박. 둘째 장은 쩍 갈라져 금돈이 쏟아진다(흥부의 박)."""
    t = Thing()
    f, h = P('bak', '#D9D88E', 0.13, 2.6)
    prof = [(0, 0.745), (0.040, 0.742), (0.092, 0.720), (0.130, 0.678), (0.142, 0.628), (0.130, 0.575), (0.110, 0.532), (0.116, 0.490), (0.172, 0.440), (0.238, 0.370), (0.270, 0.285), (0.263, 0.190), (0.220, 0.100), (0.140, 0.034), (0.06, 0.008)]
    whole = t.body(L.lathe('bak', prof, f, None, (CX, 0, 0), seg=96, rfun=lambda a, q: 1 + 0.012 * math.sin(3 * a + q * 5)), h, ln=0.013, long=1300)
    gf, gh = P('bakvine', '#6C9A44', 0.26, 7.0)
    t.bit(L.tube('stem', [(CX, 0, 0.735), (CX + 0.004, 0, 0.785), (CX + 0.030, -0.004, 0.830), (CX + 0.075, -0.008, 0.848)], 0.0175, gf, radii=[1.25, 1, .9, .75]), (CX, 0, 0.74), gh, ln=0.009)
    curl = [(CX - 0.012 - 0.030 * q + 0.034 * math.sin(q * 9.0) * (0.35 + 0.65 * q), -0.030, 0.775 + 0.120 * q + 0.030 * math.cos(q * 9.0) * q) for q in np.linspace(0, 1, 15)]
    t.bit(L.tube('curl', curl, 0.0068, gf), (CX - 0.01, -0.02, 0.775), gh, ln=0.007, late=1)
    for x1, z1, w, up in ((0.235, 0.735, 0.078, (0.15, -0.9, 0.45)), (-0.170, 0.700, 0.062, (-0.15, -0.9, 0.45))):
        a = Vector((CX + 0.012 * (1 if x1 > 0 else -1), -0.030, 0.785))
        t.bit(blade('leaf', arc(a, (CX + x1, -0.110, z1), (0, -0.015, 0.050), 14), lambda s, w=w: w * petal(s) * (0.86 + 0.14 * abs(math.cos(s * 11))), gf, 0.009, up, 0.10), tuple(a), gh, ln=0.013, late=1, seed=8)
    stems = [o for e, _, _ in t.bits for o in e.children_recursive]
    # 갈라진 두 쪽과 쏟아진 금돈
    cf, ch = P('bakin', '#FBF1D3', 0.06, 5.0)
    halves = []
    for s in (-1, 1):
        T = Matrix.Translation((CX + s * 0.262, 0.070, 0.0)) @ Matrix.Rotation(s * math.radians(17), 4, 'Y') @ Matrix.Rotation(s * math.radians(-24), 4, 'Z') @ Matrix.Rotation(math.radians(-10), 4, 'X') @ Matrix.Diagonal((0.86, 0.86, 0.86, 1))
        for o, hh, sd in zip(shell('bakhalf', prof, 0.050, f, cf), (h, ch), (1, 2)):
            o.matrix_world = T
            halves += later(o, hh, ln=0.012, seed=sd)
    df, dh = P('don', '#E3B037', 0.14, 6.0)
    rng = np.random.default_rng(5)
    coins = []
    for i in range(34):
        q = i / 33
        a, r = rng.random() * TAU, 0.265 * math.sqrt(q)
        z = 0.022 + 0.200 * (1 - q) ** 0.85
        tilt = (rng.normal() * 0.34 - 0.30, rng.normal() * 0.34, rng.random() * 3)
        coins.append(L.cyl('coin', 0.058, 0.022, df, None, (CX + r * math.cos(a) * 1.10, -0.050 + r * math.sin(a) * 0.55 - 0.045 * (1 - q), z), tilt, 0.007, 28))
    for s in (-1, 1):
        coins += [L.cyl('coin', 0.054, 0.022, df, None, (CX + s * x, y, z), (1.05 + 0.28 * rng.normal(), 0.30 * rng.normal(), 3 * rng.random()), 0.007, 28) for x, y, z in ((0.178, -0.045, 0.040), (0.205, -0.030, 0.085), (0.262, -0.026, 0.066), (0.322, -0.020, 0.092), (0.240, 0.006, 0.128), (0.298, 0.010, 0.146), (0.268, 0.030, 0.196))]
    for o in coins:
        halves += later(o, dh, per=30000, ln=0.007)

    def cut(on):
        whole.hide(on)
        shown(stems, not on)
        shown(halves, on)
    t.plain = lambda: cut(False)
    t.poses = [('a', lambda: cut(False)), ('b', lambda: cut(True))]
    return t


def ribbon(name, path, half, hit, material, lift=0.006, n=13):
    """땅의 겉에 붙은 띠(강). path: (가로, 세로), half: 자리마다의 반너비."""
    m = len(path)
    P_ = [Vector((x, z)) for x, z in path]
    V, F = [], []
    for i in range(m):
        d = (P_[min(i + 1, m - 1)] - P_[max(i - 1, 0)]).normalized()
        side = Vector((-d.y, d.x))
        for k in range(n):
            u = k / (n - 1) * 2 - 1
            q = P_[i] + side * half[i] * u
            p, nn = hit(q.x, q.y)
            V.append(Vector(p) + Vector(nn) * lift * (1 - u ** 6))
    for i in range(m - 1):
        F += [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for k in range(n - 1)]
    return L.mesh(name, V, F, material)


def gang():
    """강: 푸른 언덕을 굽이굽이 내려오는 강과 종이배. 세 장을 돌리면 물살이 흐른다."""
    t = Thing()
    f, h = P('gangland', '#74A84E', 0.26, 4.0)
    land = t.body(L.clay('land', [('ball', (CX + 0.02, 0.16, 0.10), (0.43, 0.30, 0.48)), ('ball', (CX - 0.27, 0.02, 0.06), (0.25, 0.24, 0.24)), ('ball', (CX + 0.30, 0.02, 0.05), (0.24, 0.23, 0.21)), ('ball', (CX, -0.10, -0.01), (0.47, 0.23, 0.10))], 0.0105, 14, f, lump=0.006, lump_scale=5.0), h, per=52000, ln=0.019, long=1500)
    hit = L.on_mesh(land.ob)
    knots = [(0.030, 0.545), (0.120, 0.470), (0.060, 0.385), (-0.095, 0.315), (-0.120, 0.235), (0.030, 0.165), (0.150, 0.105), (0.080, 0.030)]
    wide = [0.012, 0.024, 0.036, 0.050, 0.062, 0.078, 0.100, 0.150]
    path, half = [], []
    for i in range(len(knots) - 1):                          # 매듭을 잇는 부드러운 물길
        p = [Vector(knots[max(0, min(len(knots) - 1, i + j))]) for j in (-1, 0, 1, 2)]
        for s in np.linspace(0, 1, 11)[:-1]:
            q = 0.5 * ((2 * p[1]) + (-p[0] + p[2]) * s + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * s * s + (-p[0] + 3 * p[1] - 3 * p[2] + p[3]) * s ** 3)
            path.append((CX + q.x, q.y))
            half.append(wide[i] + (wide[i + 1] - wide[i]) * s)
    bed = M('gangbed', '#EADBB2', rough=0.9)
    t.body(ribbon('bed', path, [w + 0.016 for w in half], hit, bed, 0.004))
    water = M('gangwater', '#3E93CF', rough=0.20, spec=0.5, coat=0.55, coat_rough=0.08)
    t.body(ribbon('water', path, half, hit, water, 0.012))
    foam = M('gangfoam', '#F4FBFF', rough=0.7)
    flows = []
    for ph in range(3):
        obs = []
        for lane, off in ((-0.55, 0.0), (0.05, 0.45), (0.58, 0.2)):
            for k in range(8):
                s0 = (k + off + ph / 3) / 8
                pts = []
                for q in np.linspace(0, 0.052, 7):
                    s = s0 + q
                    if s > 0.985:
                        break
                    i = s * (len(path) - 1)
                    j = int(i)
                    a, b = Vector(path[j]), Vector(path[min(j + 1, len(path) - 1)])
                    d = (b - a).normalized()
                    c = a.lerp(b, i - j) + Vector((-d.y, d.x)) * half[j] * (lane + 0.10 * math.sin(s * 40 + lane * 5))
                    p, nn = hit(c.x, c.y)
                    pts.append(tuple(Vector(p) + Vector(nn) * 0.014))
                if len(pts) == 7:
                    obs.append(L.tube('foam', pts, 0.0034 + 0.0036 * s0, foam, radii=[.2, .8, 1, 1, 1, .8, .2]))
        flows.append([solid(o) for o in obs])
    tf, th = P('tree', '#2F6A40', 0.25, 6.0)
    for i, (x, y, z, k) in enumerate(((-0.30, -0.10, 0.225, 1.05), (-0.20, -0.02, 0.335, 0.80), (0.335, -0.10, 0.180, 1.10), (0.235, 0.02, 0.345, 0.85), (-0.41, -0.14, 0.085, 0.85), (0.20, 0.16, 0.500, 0.60))):
        p, _ = hit(CX + x, z)
        x0, y0, z0 = CX + x, p[1] if hasattr(p, '__getitem__') else y, p[2]
        t.bit(L.lathe('tree', [(0, z0 + 0.170 * k), (0.022 * k, z0 + 0.135 * k), (0.050 * k, z0 + 0.060 * k), (0.060 * k, z0 + 0.010 * k), (0.052 * k, z0 - 0.012)], tf, None, (x0, y0 + 0.02, 0), seg=36), (x0, y0, z0), th, ln=0.016, lift=0.3, late=i % 2)
    # 종이배
    wm = M('paper', '#FFFDF6', rough=0.75)
    q = path[int(len(path) * 0.80)]
    p, _ = hit(q[0], q[1])
    c = Vector(p) + Vector((-0.010, -0.045, 0.030))
    tri = lambda *v: v
    fc = [tri((-0.105, 0, 0.062), (0, -0.046, 0.034), (0.050, 0, -0.004), (-0.050, 0, -0.004)), tri((0.105, 0, 0.062), (0.050, 0, -0.004), (0, -0.046, 0.034)), tri((-0.105, 0, 0.062), (-0.050, 0, -0.004), (0.050, 0, -0.004), (0, 0.046, 0.034)), tri((0.105, 0, 0.062), (0, 0.046, 0.034), (0.050, 0, -0.004)), tri((-0.044, -0.004, 0.036), (0.044, -0.004, 0.036), (0, -0.004, 0.128)), tri((-0.044, 0.004, 0.036), (0, 0.004, 0.128), (0.044, 0.004, 0.036))]
    V, F = [], []
    for g in fc:
        F.append(tuple(range(len(V), len(V) + len(g))))
        V += g
    boat = t.bit(L.mesh('boat', V, F, wm, smooth=False), (0, 0, 0))
    boat.location = c
    t.bits[-1] = (boat, c, 1)
    kid = boat.children_recursive

    def flow(k):
        for i, obs in enumerate(flows):
            shown(obs, i == k)
        for o in kid:
            o.rotation_euler = (0, (0.0, 0.10, -0.08)[k], 0.45)
    t.plain = lambda: [shown(obs, False) for obs in flows]
    t.poses = [('a', lambda: flow(0)), ('b', lambda: flow(1)), ('c', lambda: flow(2))]
    return t


def roof(name, w, d, z, tall, rw, m, up=0.050, n=26):
    """기와지붕: 네 귀가 살짝 들리고 가운데가 오목하게 흐른다. w, d 처마의 반너비와 반깊이, rw 용마루의 반너비."""
    edge = []                                                # 처마를 한 바퀴: (가로, 깊이, 귀에 가까운 정도)
    for (x0, y0), (x1, y1) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        for k in range(n):
            s = k / n
            x, y = x0 + (x1 - x0) * s, y0 + (y1 - y0) * s
            edge.append((x, y, min(abs(x), abs(y))))
    N = len(edge)
    V, F = [], []
    rows = [(0.0, -0.030, 0.93), (0.0, -0.024, 1.0), (0.0, 0.0, 1.0)] + [(q, None, 1.0) for q in np.linspace(0.08, 1, 12)]
    for q, dz, k in rows:
        for x, y, c in edge:
            X, Y = (w + (rw - w) * q) * k, (d + (0.004 - d) * q) * k
            V.append((x * X, y * Y, z + (dz if dz is not None else tall * q ** 1.55) + up * c ** 5 * (1 - q) ** 2))
    for i in range(len(rows) - 1):
        F += [(i * N + k, i * N + (k + 1) % N, (i + 1) * N + (k + 1) % N, (i + 1) * N + k) for k in range(N)]
    F.append(tuple(reversed(range(N))))
    return L.mesh(name, V, F, m)


def roofpoint(w, d, z, tall, rw, x, q, up=0.050):
    """지붕 앞면의 점. x: 처마에서의 자리(-1~1), q: 처마 0에서 용마루 1."""
    return (x * (w + (rw - w) * q), -(d + (0.004 - d) * q), z + tall * q ** 1.55 + up * abs(x) ** 5 * (1 - q) ** 2)


def gung():
    """궁: 불 켜진 두 겹 지붕의 대궐."""
    t = Thing()
    t.pad = 0.06
    sf, sh = P('gungstone', '#CFC6B4', 0.14, 6.0)
    t.body(L.rbox('base', (0.96, 0.56, 0.060), 0.016, sf, None, (CX, 0.05, 0.030)), sh, ln=0.010, long=500)
    t.body(L.rbox('base2', (0.84, 0.46, 0.046), 0.014, sf, None, (CX, 0.05, 0.080)), sh, ln=0.010, long=400, seed=2)
    t.bit([L.rbox('step', (0.200, 0.075, 0.030 + 0.026 * i), 0.008, sf, None, (CX, -0.270 + 0.045 * i, 0.015 + 0.013 * i)) for i in range(3)], (CX, -0.2, 0.03), sh, ln=0.008)
    rf, rh = P('gungred', '#B4382B', 0.15, 6.0)
    df, dh = P('dancheong', '#2F8C79', 0.16, 7.0)
    kf, kh = P('giwa', '#3C4A5C', 0.20, 6.0)
    wf, wh = P('yongmaru', '#EDE6D6', 0.08, 6.0)
    pane = L.new_mat('gungpane', '#FFE6B4')[0]
    b = NT(pane)
    sock(b.b, 'Emission Color').default_value = (*lin('#FFD086')[:3], 1.0)
    setv(b.b, Emission_Strength=2.4)
    lit = []

    def storey(w, d, z0, z1, posts, k):
        t.body(L.rbox('hall', (w * 2 - 0.03, d * 2 - 0.03, z1 - z0), 0.010, rf, None, (CX, 0.05, (z0 + z1) / 2)), rh, ln=0.008, long=300, seed=k)
        t.body(L.rbox('beam', (w * 2 + 0.030, d * 2 + 0.030, 0.034), 0.010, df, None, (CX, 0.05, z1 - 0.010)), dh, ln=0.008, long=200, seed=k + 1)
        xs = np.linspace(-w, w, posts)
        t.bit([L.cyl('post', 0.0185, z1 - z0, rf, None, (CX + x, 0.05 - d - 0.004, (z0 + z1) / 2), (0, 0, 0), 0.004, 24) for x in xs], (CX, -d, z0), rh, ln=0.007, seed=k + 2)
        lights = []
        for a, c in zip(xs, xs[1:]):
            ww, zc, hh = (c - a) - 0.052, (z0 + z1) / 2 - 0.008, z1 - z0 - 0.050
            o = L.rbox('pane', (ww, 0.012, hh), 0.005, pane, None, (CX + (a + c) / 2, 0.05 - d + 0.010, zc))
            lights += [o] + [L.rbox('bar', (0.006, 0.010, hh), 0.002, rf, None, (CX + (a + c) / 2 + ww * u, 0.05 - d + 0.002, zc)) for u in (-0.25, 0, 0.25)] + [L.rbox('bar', (ww, 0.010, 0.006), 0.002, rf, None, (CX + (a + c) / 2, 0.05 - d + 0.002, zc + hh * u)) for u in (-0.2, 0.2)]
        e = t.bit(lights, (CX, -d, zc), late=1)
        for o in e.children_recursive:
            if o.name.startswith('pane'):
                o.lightgroup = 'self'
                lit.append(o)

    def cover(w, d, z, tall, rw, ribs, k):
        move = Matrix.Translation((CX, 0.05, 0))
        o = roof('roof', w, d, z, tall, rw, kf)
        o.matrix_world = move
        t.body(o, kh, ln=0.010, long=700, seed=k)
        at = lambda x, q, l=0.004: tuple(move @ (Vector(roofpoint(w, d, z, tall, rw, x, q)) + Vector((0, -l, l))))
        t.bit([L.tube('rib', [at(x, q) for q in np.linspace(-0.0, 0.97, 8)], 0.0088, kf) for x in np.linspace(-0.90, 0.90, ribs)], (CX, 0, z + tall * 0.5), kh, per=40000, ln=0.007, seed=k + 3)
        t.bit([L.ball('cap', 0.0125, wf, None, at(x, 0.0, 0.006), (1, 0.6, 1), 14, 10) for x in np.linspace(-0.90, 0.90, ribs)], (CX, -d, z), None, late=1)
        hips = [L.tube('hip', [at(s, q, 0.010) for q in np.linspace(0.0, 1.0, 9)], 0.0165, wf) for s in (-1, 1)]
        ridge = [L.tube('ridge', [tuple(move @ Vector((rw * u, 0, z + tall + 0.012 + 0.022 * u ** 4))) for u in np.linspace(-1.06, 1.06, 11)], 0.023, wf)]
        t.bit(hips + ridge, (CX, 0.05, z + tall), wh, ln=0.009, seed=k + 5)
        return at
    storey(0.330, 0.150, 0.100, 0.290, 5, 1)
    cover(0.485, 0.290, 0.300, 0.150, 0.250, 15, 11)
    storey(0.205, 0.090, 0.400, 0.520, 4, 21)
    cover(0.350, 0.215, 0.530, 0.215, 0.165, 11, 31)
    # 현판
    pf = M('gungsign', '#1E2430', rough=0.8)
    gm = M('gungsigngold', '#E8BE57', rough=0.35, metal=0.7)
    t.bit([L.rbox('sign', (0.110, 0.014, 0.064), 0.004, pf, None, (CX, 0.05 - 0.090 - 0.030, 0.505), (0.22, 0, 0)), L.rbox('frame', (0.126, 0.010, 0.080), 0.005, gm, None, (CX, 0.05 - 0.090 - 0.022, 0.505), (0.22, 0, 0))], (CX, -0.05, 0.5), late=1)
    return t


STROKES = {'ㅂ': [[(-1, 1), (-1, -1)], [(1, 1), (1, -1)], [(-1, 0.05), (1, 0.05)], [(-1, -1), (1, -1)]], 'ㅗ': [[(0, 1), (0, -0.9)], [(-1.55, -0.9), (1.55, -0.9)]], 'ㄱ': [[(-1.05, 0.8), (1.05, 0.8), (1.05, -1)]]}


def bok():
    """복: 금실로 「복」을 수놓은 복주머니."""
    t = Thing()
    f, h = P('bok', '#D0303A', 0.15, 4.0)
    neck = lambda q: math.exp(-((q - 0.20) / 0.16) ** 2)
    prof = [(0.020, 0.520), (0.080, 0.560), (0.128, 0.612), (0.150, 0.628), (0.156, 0.606), (0.122, 0.555), (0.084, 0.508), (0.098, 0.470), (0.180, 0.428), (0.258, 0.350), (0.288, 0.255), (0.272, 0.155), (0.208, 0.070), (0.115, 0.022), (0.04, 0.006)]
    pouch = t.body(L.lathe('bok', prof, f, None, (CX, 0, 0), seg=160, rfun=lambda a, q: 1 + 0.085 * math.cos(15 * a) * neck(q) + 0.012 * math.cos(15 * a) * max(0, 0.6 - q), zfun=lambda a, q: 0.012 * math.cos(15 * a) * (q < 0.32)), h, ln=0.013, long=1300)
    gf, gh = P('bokcord', '#F0B93A', 0.13, 7.0)
    ring = [(CX + 0.094 * math.cos(a), 0.094 * math.sin(a), 0.507) for a in np.linspace(0, TAU, 33)[:-1]]
    t.body(L.tube('cord', ring, 0.0155, gf, cyclic=True), gh, ln=0.008, long=0)
    k0 = Vector((CX + 0.012, -0.112, 0.505))
    bow = []
    for s in (-1, 1):
        bow.append(L.tube('loop', [tuple(k0 + Vector((s * 0.110 * math.sin(q) * (1 + 0.15 * math.cos(q)), -0.012 - 0.020 * math.sin(q), 0.050 - 0.058 * math.cos(q) - 0.012 * math.sin(q)))) for q in np.linspace(0.25, TAU - 0.25, 17)], 0.0105, gf))
        x1, z1 = s * 0.176 + 0.006, 0.372 - 0.016 * s
        bow.append(L.tube('tail', [tuple(k0), tuple(k0 + Vector((s * 0.060, -0.040, -0.018))), (CX + x1 * 0.90, -0.196, z1 + 0.062), (CX + x1, -0.224, z1)], 0.0098, gf))
    bow.append(L.ball('knot', 0.026, gf, None, tuple(k0 + Vector((0, -0.012, 0))), (1.15, 0.8, 1), 24, 16))
    t.bit(bow, tuple(k0), gh, ln=0.007, seed=6)
    for s in (-1, 1):                                        # 술
        x1, z1 = CX + s * 0.176 + 0.006, 0.372 - 0.016 * s
        cone = L.lathe('tassel', [(0, 0.030), (0.016, 0.026), (0.021, 0.010), (0.018, 0.0), (0.024, -0.030), (0.029, -0.072), (0.026, -0.080)], gf, None, (x1, -0.236, z1), seg=36, rfun=lambda a, q: 1 + 0.08 * math.cos(12 * a) * (q > 0.4))
        t.bit(cone, (x1, -0.235, z1), gh, ln=0.012, late=1, seed=7)
    hit = L.on_mesh(pouch.ob)
    th = M('bokthread', '#F7CE5B', rough=0.42, metal=0.35)
    on = lambda x, z: tuple(Vector(hit(CX + x, z)[0]) + Vector(hit(CX + x, z)[1]) * 0.006)
    obs = []
    for ch, (cx, cz, sx, sz) in (('ㅂ', (0, 0.300, 0.058, 0.040)), ('ㅗ', (0, 0.222, 0.058, 0.026)), ('ㄱ', (0, 0.145, 0.055, 0.032))):
        for st in STROKES[ch]:
            pts = []
            for a, b_ in zip(st, st[1:]):
                pts += [on(cx + sx * (a[0] + (b_[0] - a[0]) * q), cz + sz * (a[1] + (b_[1] - a[1]) * q)) for q in np.linspace(0, 1, 7)[:-1]]
            pts.append(on(cx + sx * st[-1][0], cz + sz * st[-1][1]))
            o = L.tube('sew', pts, 0.0115, th)
            o.data.splines[0].order_u = 2
            obs.append(o)
    t.bit(obs, (CX, -0.27, 0.22), late=1)
    dots = [on(0.172 * math.cos(a) * 0.94, 0.222 + 0.142 * math.sin(a)) for a in np.linspace(0, TAU, 45)[:-1]]
    t.bit(Q.dashes('halo', dots, th, on=0.026, off=0.020, r=0.0050, closed=True), (CX, -0.27, 0.22), late=1)
    return t


def gol():
    """골: 축구 골대. 둘째 장은 공이 꽂혀 그물이 출렁인 순간."""
    t = Thing()
    pf, ph = P('golpost', '#F7F4EC', 0.05, 6.0)
    W, H_, y0, y1 = 0.415, 0.600, -0.115, 0.270
    post = [(CX - W, y0, 0.012), (CX - W, y0, H_ * 0.5), (CX - W, y0, H_ - 0.05), (CX - W + 0.016, y0, H_ - 0.012), (CX - W + 0.055, y0, H_), (CX, y0, H_), (CX + W - 0.055, y0, H_), (CX + W - 0.016, y0, H_ - 0.012), (CX + W, y0, H_ - 0.05), (CX + W, y0, H_ * 0.5), (CX + W, y0, 0.012)]
    t.body(L.tube('post', post, 0.0265, pf, res=10), ph, ln=0.011, long=900)
    t.bit([L.tube('back', [(CX - W, y0, 0.020), (CX - W, y1, 0.020), (CX + W, y1, 0.020), (CX + W, y0, 0.020)], 0.0125, pf)] , (CX, 0.1, 0.02), ph, ln=0.008)
    grass, gh = P('golgrass', '#69A045', 0.25, 5.0)
    out = L.rrect(1.02, 0.56, 0.18, 8)
    pad = L.mesh('pad', [(CX + x * k, 0.075 + y * k, z) for k, z in ((1.0, 0.002), (1.0, 0.012), (0.97, 0.018), (0.5, 0.019)) for x, y in out], [(r * len(out) + k, r * len(out) + (k + 1) % len(out), (r + 1) * len(out) + (k + 1) % len(out), (r + 1) * len(out) + k) for r in range(3) for k in range(len(out))] + [tuple(3 * len(out) + k for k in range(len(out)))], grass)
    t.body(pad, gh, per=46000, ln=0.024, lift=0.7, long=1400)
    nm = M('golnet', '#EDF1F4', rough=0.8)

    def net(u, v, push):
        x, y, z = W * u, y0 + (y1 - y0) * min(1, (v * 1.75)) ** 0.8, H_ * (1 - max(0, v - 0.12) / 0.88) ** 0.92
        if push:
            du, dv = u - 0.18, v - 0.52
            k = math.exp(-(du * du / 0.13 + dv * dv / 0.055))
            x, y, z = x + du * 0.42 * k * W, y + 0.20 * k, z - dv * 0.55 * k * H_ + 0.045 * k
        return (CX + x, y, max(0.016, z))
    nets = []
    for push in (False, True):
        obs = [L.tube('n', [net(u, v, push) for v in np.linspace(0.0, 1, 17)], 0.0046, nm, res=3) for u in np.linspace(-1, 1, 17)]
        obs += [L.tube('n', [net(u, v, push) for u in np.linspace(-1, 1, 25)], 0.0046, nm, res=3) for v in np.linspace(0.10, 0.96, 9)]
        for s in (-1, 1):                                    # 옆 그물
            obs += [L.tube('n', [(CX + s * W, y0 + (net(s, v, False)[1] - y0) * q, net(s, v, False)[2]) for q in np.linspace(0, 1, 5)], 0.0044, nm, res=3) for v in np.linspace(0.10, 0.96, 9)]
        nets.append(obs)
    e = t.bit(nets[0], (CX, 0.1, 0.30), late=1)
    calm = list(e.children_recursive)
    wild = [solid(o) for o in nets[1]]

    def push(on):
        shown(calm, not on)
        shown(wild, on)
    t.plain = lambda: push(False)
    t.poses = [('a', lambda: push(False)), ('b', lambda: push(True))]
    return t


def dam():
    """담: 기와를 얹은 돌담."""
    t = Thing()
    mf, mh = P('dammud', '#D8C39C', 0.12, 5.0)
    t.body(L.rbox('mud', (0.90, 0.175, 0.420), 0.030, mf, None, (CX, 0.02, 0.212)), mh, ln=0.011, long=700)
    rng = np.random.default_rng(11)
    tones = [P('damstone%d' % i, c, 0.16, 9.0) for i, c in enumerate(('#A59C8E', '#BDB3A2', '#8F8A82', '#B79F86'))]
    k = 0
    for r, (z, tall) in enumerate(((0.062, 0.092), (0.168, 0.088), (0.270, 0.088), (0.366, 0.076))):
        x = -0.445 + (0.0 if r % 2 else 0.028)
        while x < 0.415:
            w = min(0.105 + 0.075 * rng.random(), 0.440 - x)
            if w < 0.050:
                break
            f, h = tones[int(rng.integers(0, 4))]
            o = L.rbox('st', (w - 0.018, 0.075, tall - 0.014), 0.030, f, None, (CX + x + w / 2, -0.062 - 0.010 * rng.random(), z + 0.004 * rng.normal()), (0, 0.05 * rng.normal(), 0))
            t.bit(o, (CX + x + w / 2, -0.06, z), h, per=52000, ln=0.010, late=k % 2, seed=k)
            x += w
            k += 1
    kf, kh = P('giwa', '#3C4A5C', 0.20, 6.0)
    wf, wh = P('yongmaru', '#EDE6D6', 0.08, 6.0)
    X = 0.500
    sec = [(-0.185, 0.418), (-0.185, 0.436), (-0.100, 0.482), (0.020, 0.548), (0.140, 0.482), (0.225, 0.436), (0.225, 0.418)]      # 앞뒤로 흐르는 지붕의 단면(깊이, 높이)
    m = len(sec)
    xs = np.linspace(-X, X, 21)
    V = [(CX + x, y, z + 0.010 * (abs(x) / X) ** 4) for x in xs for y, z in sec]
    F = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(20) for j in range(m)] + [tuple(range(m))[::-1], tuple(20 * m + j for j in range(m))]
    t.body(L.mesh('cover', V, F, kf), kh, ln=0.010, long=700, seed=3)
    line = [(-0.192, 0.442), (-0.145, 0.466), (-0.095, 0.494), (-0.040, 0.524), (0.010, 0.556)]
    cols = np.linspace(-0.468, 0.468, 15)
    t.bit([L.tube('tile', [(CX + x, y, z) for y, z in line], 0.0215, kf) for x in cols], (CX, -0.05, 0.47), kh, ln=0.008, seed=5)
    t.bit([L.ball('end', 0.0215, wf, None, (CX + x, -0.200, 0.441), (1, 0.35, 1), 20, 12) for x in cols], (CX, -0.19, 0.44), None, late=1)
    t.bit(L.tube('ridge', [(CX + X * u, 0.018, 0.572 + 0.016 * u ** 4) for u in np.linspace(-1.02, 1.02, 11)], 0.030, wf), (CX, 0.02, 0.56), wh, ln=0.010, seed=6)
    vf, vh = P('damvine', '#5F9440', 0.26, 7.0)              # 담을 타고 넘어온 넝쿨
    vine = [(CX + 0.330, -0.080, 0.565), (CX + 0.345, -0.215, 0.500), (CX + 0.330, -0.225, 0.400), (CX + 0.290, -0.130, 0.310), (CX + 0.305, -0.130, 0.200)]
    t.bit(L.tube('vine', vine, 0.0085, vf), (CX + 0.33, -0.1, 0.55), vh, ln=0.009, late=1)
    for i, (x, y, z, s) in enumerate(((0.365, -0.235, 0.475, 1), (0.300, -0.240, 0.425, -1), (0.330, -0.150, 0.345, 1), (0.262, -0.145, 0.285, -1), (0.330, -0.145, 0.225, 1))):
        a = Vector((CX + x, y, z))
        t.bit(blade('lf', arc(a, a + Vector((s * 0.070, -0.020, -0.034)), (0, -0.004, 0.014), 10), lambda q: 0.034 * petal(q), vf, 0.007, (0, -1, 0.35)), tuple(a), vh, ln=0.011, late=1, seed=20 + i)
    return t


def sol():
    """솔: 그림 속 십장생처럼 굽은 소나무. 바늘잎이 구름처럼 얹혔다."""
    t = Thing()
    t.pad = 0.09
    bf, bh = P('solbark', '#8E5236', 0.28, 6.0)
    trunk = [('chain', [(CX + 0.085, 0, 0.00), (CX + 0.030, 0, 0.130), (CX - 0.045, 0, 0.255), (CX + 0.010, 0, 0.385), (CX + 0.075, 0, 0.500), (CX + 0.020, 0, 0.640)], [0.088, 0.062, 0.055, 0.050, 0.044, 0.032]),
             ('chain', [(CX - 0.040, 0, 0.270), (CX - 0.140, -0.02, 0.330), (CX - 0.245, -0.02, 0.400)], [0.042, 0.034, 0.026]), ('chain', [(CX + 0.050, 0, 0.450), (CX + 0.170, -0.02, 0.480), (CX + 0.270, -0.02, 0.535)], [0.038, 0.032, 0.024]),
             ('chain', [(CX + 0.080, 0, 0.03), (CX + 0.190, -0.03, 0.008)], [0.060, 0.026]), ('chain', [(CX + 0.080, 0, 0.03), (CX - 0.040, -0.04, 0.008)], [0.060, 0.026])]
    t.body(L.clay('trunk', trunk, 0.0085, 5, bf, lump=0.010, lump_scale=12.0), bh, per=56000, ln=0.010, long=900)
    nf, nh = P('solneedle', '#2F7046', 0.30, 5.0)
    up = lambda p, n: np.concatenate([np.zeros((len(p), 2), np.float32), np.full((len(p), 1), 0.9, np.float32)], 1)
    for i, (x, y, z, rx, rz) in enumerate(((0.000, 0.00, 0.745, 0.225, 0.088), (-0.275, -0.03, 0.465, 0.175, 0.072), (0.315, -0.03, 0.600, 0.170, 0.070), (0.205, -0.09, 0.345, 0.120, 0.052))):
        parts = [('ball', (CX + x, y, z), (rx, rx * 0.72, rz)), ('ball', (CX + x - rx * 0.48, y - 0.02, z + rz * 0.35), (rx * 0.52, rx * 0.46, rz * 0.90)), ('ball', (CX + x + rx * 0.45, y - 0.02, z + rz * 0.30), (rx * 0.54, rx * 0.46, rz * 0.86)), ('ball', (CX + x, y - 0.03, z + rz * 0.62), (rx * 0.56, rx * 0.46, rz * 0.95))]
        t.body(L.clay('needle', parts, 0.0095, 5, nf, lump=0.008, lump_scale=9.0), nh, per=56000, ln=0.036, r=0.0007, lift=0.75, curl=0.35, long=2600, flow=up, seed=30 + i)
    if True:
        t.bit(L.tube('twig', [(CX + 0.030, 0, 0.300), (CX + 0.110, -0.05, 0.315), (CX + 0.190, -0.09, 0.340)], 0.016, bf), (CX + 0.03, 0, 0.3), bh, ln=0.008)
    cf, ch = P('solcone', '#7C4A2A', 0.26, 9.0)
    for i, (x, y, z) in enumerate(((-0.205, -0.140, 0.385), (0.300, -0.130, 0.515))):
        cone = [(0, 0.044), (0.016, 0.040)] + [(0.032 * math.sin(0.5 + 2.2 * q) + (0.006 if j % 2 else 0), 0.030 - 0.090 * q) for j, q in enumerate(np.linspace(0, 1, 11))] + [(0.004, -0.066)]
        t.bit(L.lathe('cone', cone, cf, None, (CX + x, y, z), seg=40, rfun=lambda a, q: 1 + 0.12 * math.cos(9 * a + q * 14)), (CX + x, y, z + 0.04), ch, ln=0.007, late=1, seed=40 + i)
    return t


def muk():
    """묵: 접시에 담긴 탱글탱글한 도토리묵."""
    t = Thing()
    pf, ph = P('mukplate', '#E7EFEA', 0.06, 5.0)
    t.body(L.lathe('plate', [(0, 0.046), (0.23, 0.048), (0.300, 0.060), (0.352, 0.086), (0.366, 0.086), (0.366, 0.074), (0.310, 0.036), (0.215, 0.010), (0.19, 0.002)], pf, None, (CX, 0, 0), seg=112), ph, ln=0.011, long=900)
    nf, nh = P('navy', '#2D4E86', 0.18, 9.0)
    t.body(L.tube('line', [(CX + 0.336 * math.cos(a), 0.336 * math.sin(a), 0.0835) for a in np.linspace(0, TAU, 81)[:-1]], 0.0070, nf, cyclic=True), nh, ln=0.006, long=0)
    m, n = L.new_mat('muk', '#A98466', rough=0.20, spec=0.45, coat=0.55, coat_rough=0.09, sss=0.75, sss_radius=(1.0, 0.62, 0.38), sss_scale=0.10)
    if n is not None:
        raw(m)
    out = L.rrect(0.400, 0.290, 0.050, 8)
    N = len(out)
    rows = [(0.90, 0.052), (0.975, 0.058), (1.0, 0.078), (0.985, 0.150), (0.955, 0.232), (0.935, 0.252), (0.900, 0.263), (0.840, 0.266), (0.45, 0.268), (0.12, 0.268)]
    V = [(CX + x * k, y * k - (0.0060 * math.sin(x * 105) if y < -0.10 and 1 < i < 8 else 0), z + (0.0060 * math.sin(x * 105) if i > 6 else 0)) for i, (k, z) in enumerate(rows) for x, y in out]
    F = [(r * N + k, r * N + (k + 1) % N, (r + 1) * N + (k + 1) % N, (r + 1) * N + k) for r in range(len(rows) - 1) for k in range(N)] + [tuple(range(N))[::-1], tuple((len(rows) - 1) * N + k for k in range(N))]
    block = L.mesh('muk', V, F, m, subsurf=1)
    t.body(block)
    sauce = M('muksauce', '#7A3418', rough=0.18, spec=0.5, coat=0.6, coat_rough=0.06)
    t.bit(L.clay('sauce', [('ball', (CX - 0.040, -0.030, 0.270), (0.092, 0.070, 0.011)), ('ball', (CX + 0.070, -0.010, 0.269), (0.082, 0.062, 0.010)), ('chain', [(CX - 0.070, -0.085, 0.268), (CX - 0.078, -0.136, 0.250), (CX - 0.080, -0.146, 0.222)], [0.015, 0.013, 0.012])], 0.0055, 8, sauce), (CX, -0.02, 0.26))
    gf, gh = P('scallion', '#5FA145', 0.22, 9.0)
    rf, rh = P('mukpepper', '#D7402C', 0.14, 9.0)
    rng = np.random.default_rng(2)
    for i in range(9):
        a, r = rng.random() * TAU, 0.105 * math.sqrt(rng.random())
        x, y = CX + 0.010 + r * math.cos(a) * 1.25, -0.022 + r * math.sin(a) * 0.80
        f, h = (gf, gh) if i % 3 else (rf, rh)
        t.bit(L.cyl('top', 0.0165, 0.013, f, None, (x, y, 0.292 + 0.004 * (i % 3)), (0.5 * rng.normal(), 0.5 * rng.normal(), 0), 0.004, 20), (x, y, 0.28), h, ln=0.006, late=1, seed=i)
    sm = M('sesame', '#F3E3B8', rough=0.6)
    t.bit([L.ball('ses', 0.0068, sm, None, (CX + 0.150 * (rng.random() * 2 - 1), 0.095 * (rng.random() * 2 - 1) - 0.01, 0.281), (1.3, 0.8, 0.6), 12, 8) for _ in range(16)], (CX, 0, 0.27), late=1)
    return t


def nat():
    """낫: 놓고 보면 기역 자. 벼 한 단이 곁에 서 있다."""
    t = Thing()
    wf, wh = P('natwood', '#B9854B', 0.18, 8.0)
    x0 = CX + 0.075
    t.body(L.tube('handle', [(x0 + 0.012, -0.06, 0.010), (x0 + 0.004, -0.06, 0.160), (x0 - 0.004, -0.06, 0.340), (x0, -0.06, 0.560)], 0.031, wf, radii=[1.12, 1.0, 0.94, 0.94]), wh, ln=0.010, long=700)
    t.body(L.tube('ferrule', [(x0 - 0.002, -0.06, 0.500), (x0, -0.06, 0.575)], 0.0345, M('natring', '#8C949C', rough=0.35, metal=0.8)))
    # 날: 가로로 뻗다가 끝이 살짝 숙은 초승달. 바깥 등은 두껍고 안쪽 날은 얇고 밝다
    m = 40
    back = [(x0 + 0.016 - 0.500 * q, 0.612 + 0.075 * math.sin(math.pi * (0.12 + 0.66 * q)) - 0.150 * q ** 2.6) for q in np.linspace(0, 1, m)]
    wid = [0.082 * (1 - q ** 3.2) ** 0.75 + 0.002 for q in np.linspace(0, 1, m)]
    V, F, K = [], [], 7
    prof = [(0.0, -0.013), (0.08, -0.016), (0.45, -0.010), (1.0, 0.0), (0.45, 0.010), (0.08, 0.016), (0.0, 0.013)]
    for i in range(m):
        a, b = Vector(back[max(0, i - 1)]), Vector(back[min(m - 1, i + 1)])
        d = (b - a).normalized()
        nn = Vector((-d.y, d.x))
        nn = nn if nn.y < 0 else -nn
        for u, y in prof:
            p = Vector(back[i]) + nn * wid[i] * u
            V.append((p.x, -0.06 + y, p.y))
    F = [(i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j) for i in range(m - 1) for j in range(K)] + [tuple(range(K))[::-1], tuple((m - 1) * K + j for j in range(K))]
    steel = raw(L.mat('natsteel', '#B9C3CB', rough=0.30, metal=0.55, spec=0.5))
    t.body(L.mesh('edge', V, F, steel, subsurf=1))
    ef, eh = P('natcord', '#C23B32', 0.14, 8.0)
    t.bit([L.tube('wrap', [(x0 + 0.036 * math.cos(a), -0.06 + 0.036 * math.sin(a), 0.110 + 0.026 * k) for a in np.linspace(0, TAU, 17)[:-1]], 0.0125, ef, cyclic=True) for k in range(4)], (x0, -0.06, 0.15), eh, ln=0.007)
    # 볏단
    sf, sh = P('byeo', '#E0B04A', 0.22, 8.0)
    rng = np.random.default_rng(6)
    bx, by = CX + 0.315, 0.060
    straws = []
    for i in range(46):
        a, r = rng.random() * TAU, math.sqrt(rng.random())
        c, s = math.cos(a) * r, math.sin(a) * r
        top = 0.500 + 0.090 * rng.random()
        out = 0.150 * c
        p = [(bx + 0.100 * c, by + 0.075 * s, 0.006), (bx + 0.052 * c, by + 0.045 * s, 0.200), (bx + 0.060 * c, by + 0.050 * s, 0.290), (bx + 0.115 * c, by + 0.090 * s, top - 0.080), (bx + out + 0.045 * (1 if c > 0 else -1), by + 0.120 * s, top), (bx + out * 1.35 + 0.080 * (1 if c > 0 else -1), by + 0.130 * s, top - 0.075)]
        straws.append(L.tube('straw', p, 0.0092, sf, radii=[1, 1, 1, .9, 1.7, 1.1]))
    for k in range(4):
        t.bit(straws[k::4], (bx, by, 0.10), sh, per=26000, ln=0.011, seed=50 + k, late=k % 2)
    t.bit([L.tube('tie', [(bx + 0.066 * math.cos(a), by + 0.058 * math.sin(a), 0.235 + 0.020 * k) for a in np.linspace(0, TAU, 21)[:-1]], 0.0135, ef, cyclic=True) for k in range(2)], (bx, by, 0.24), eh, ln=0.007, late=1)
    return t


ALL = {'국': ('guk', guk), '밥': ('bap', bap), '감': ('gam', gam), '밤': ('bam', bam), '무': ('mu', mu), '눈': ('nun', nun), '달': ('dal', dal), '봄': ('bom', bom), '산': ('san', san), '돌': ('dol', dol),
       '북': ('buk', buk), '손': ('son', son), '발': ('bal', bal), '붓': ('but', but), '갓': ('gat', gat), '옷': ('ot', ot), '솜': ('som', som), '말': ('mal', mal), '소': ('so', so_), '알': ('al', al),
       '방': ('bang', bang), '상': ('sang', sang), '돈': ('don', don), '굴': ('gul', gul), '논': ('non', non), '물고기': ('fish', fish), '그릇': ('bowl', bowl_only), '꽃': ('flower', petals), '덩이': ('dung', dung),
       '초롱': ('chorong', chorong), '음표': ('note', notes), '떡': ('tteok', tteok), '라면': ('ramyeon', ramyeon),
       '박': ('bak', bak), '강': ('gang', gang), '궁': ('gung', gung), '복': ('bok', bok), '골': ('gol', gol), '담': ('dam', dam), '솔': ('sol', sol), '묵': ('muk', muk), '낫': ('nat', nat)}
STILL = ('그릇', '꽃', '덩이', '초롱', '음표', '떡', '라면')                                            # 덩이에서 나오지 않는 것


def run(names, ppu, ppu2, sm, out, look=False, still=False):
    for w in names:
        name, make = ALL[w]
        t0, had = time.time(), set(bpy.data.objects)
        try:
            t = make()
            t.ready()
            getattr(t, 'plain', lambda: None)()
            b = t.box()
            say(w, '지음', f'{time.time() - t0:.1f}초', b)
            t1 = time.time()
            if not look and not still and w not in STILL:
                sh = Shot(os.path.join(out, name + '_in'), b, ppu, samples=sm)
                for i in range(1, 8):
                    t.frame(i)
                    getattr(t, 'plain', lambda: None)()
                    sh.snap()
                sh.save(ids=np.arange(7), n=7)
                S.contact(os.path.join(out, name + '_in.png'), os.path.join(out, name + '_in'), LOOK, cols=7)
            t.frame(7)
            sh = Shot(os.path.join(out, name), t.box((7,), after=[fn for _, fn in t.poses if fn]), ppu2, samples=sm)
            t.frame(7)
            for _, fn in t.poses:
                if fn:
                    fn()
                sh.snap()
            sh.save(ids=np.arange(len(t.poses)), n=len(t.poses))
            S.contact(os.path.join(out, name + '.png'), os.path.join(out, name), LOOK)
            say(w, '구움', f'{time.time() - t1:.1f}초')
        except Exception:
            traceback.print_exc()
        for o in [o for o in bpy.data.objects if o not in had and o.type not in ('CAMERA',)]:
            bpy.data.objects.remove(o, do_unlink=True)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = dict(o.split('=') for o in a if '=' in o)
    L.reset()
    S.six_lights(0.45, floor=True)
    fl = L.mesh('floor', [(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [(0, 1, 2, 3)], L.mat('floorm', '#6E655C', rough=1.0))
    fl.is_holdout = True
    run(list(ALL) if a[0] == 'all' else a[0].split(','), float(a[1]), float(a[2]), int(a[3]), a[4], 'look' in opt, 'still' in opt)
    say('끝')
