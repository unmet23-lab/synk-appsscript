# 말이 되는 골목 — 양모 도구: 한 카메라, 빛 나눠 굽기, 쿠션, 실땀, 덩이가 되는 털 (Blender 5.3.1, Cycles)
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Matrix, noise

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(REPO, 'docs', '디자인', '솔리오_3D사무실_20261219', '블렌더'))
sys.path.insert(0, HERE)
import lib3d as L                                     # noqa: E402
from lib3d import lin, NT, sock, setv, new_mat, mat   # noqa: E402

T0 = time.time()


def say(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


# ───────────── 한 카메라: 골목의 모든 그림이 같은 자리에서 찍힌다
PHI = math.radians(10)      # 내려다보는 각
D = 9.0                     # 무대까지의 거리. 화면 단위 u는 무대 자리(y=0)의 길이다
CAM = Vector((0, -D * math.cos(PHI), D * math.sin(PHI)))
UP = Vector((0, math.sin(PHI), math.cos(PHI)))
FWD = Vector((0, math.cos(PHI), -math.sin(PHI)))


def proj(p):
    """세상의 점 → 화면의 (x, y)와 깊이."""
    d = Vector(p) - CAM
    z = d.dot(FWD)
    return d.x * D / z, d.dot(UP) * D / z, z


def view(box, ppu, blur=0.0, focus=(0, 0.1, 0.4), samples=128, transparent=False, bounces=8):
    """box: (x0, x1, y0, y1) 화면 단위의 창. blur: 조리개 지름(u)."""
    x0, x1, y0, y1 = box
    w, h = x1 - x0, y1 - y0
    old = L.scene().camera
    if old:
        bpy.data.objects.remove(old)
    cam = L.camera(CAM, (0, 0, 0), 36 * D / w)
    cd = cam.data
    cd.sensor_fit = 'HORIZONTAL'
    cd.shift_x, cd.shift_y = (x0 + x1) / 2 / w, (y0 + y1) / 2 / w
    if blur:
        cd.dof.use_dof = True
        cd.dof.aperture_fstop = cd.lens / 1000 / blur
        cd.dof.focus_distance = proj(focus)[2]
    L.setup_render((round(w * ppu), round(h * ppu)), samples, transparent, bounces=bounces)
    sc = L.scene()
    sc.cycles.use_denoising = False          # 잡티는 빛마다 따로 합성기에서 지운다
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_light_tree = True
    sc.cycles_curves.shape = 'THICK' if hasattr(sc, 'cycles_curves') else None
    return cam


# ───────────── 빛: 이름을 단 모둠마다 한 장씩. 모두 흰빛으로 굽고 색과 세기는 브라우저가 얹는다
def light(group, kind, energy, loc=None, aim=None, size=None, size_y=None, angle=None, color=(1, 1, 1)):
    ob = L.lamp('LT-' + group, kind, energy, color, loc, aim, size, angle, size_y)
    ob.lightgroup = group
    return ob


def sky(group, strength, top='#ffffff', low='#ffffff'):
    """하늘빛. 카메라에는 보이지 않고 세상만 밝힌다."""
    sc = L.scene()
    w = sc.world or bpy.data.worlds.new('W')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = lin(top)
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    w.lightgroup = group
    w.cycles_visibility.camera = False
    return w


def groups(names):
    vl = L.scene().view_layers[0]
    for n in names:
        if n not in [g.name for g in vl.lightgroups]:
            vl.lightgroups.add(name=n)


def bake(path, names, keep=()):
    """빛 모둠마다 잡티를 지운 선형 그림을 path_<이름>.exr로 남긴다. keep: 함께 남길 다른 통로(Alpha 등)."""
    sc = L.scene()
    vl = sc.view_layers[0]
    vl.cycles.denoising_store_passes = True
    ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree')
    sc.compositing_node_group = ng
    sc.render.use_compositing = True
    rl = ng.nodes.new('CompositorNodeRLayers')
    fo = ng.nodes.new('CompositorNodeOutputFile')
    d, base = os.path.split(os.path.abspath(path))
    os.makedirs(d, exist_ok=True)
    fo.directory = d
    fo.file_name = base
    fo.format.media_type = 'IMAGE'
    fo.format.file_format = 'OPEN_EXR'
    fo.format.color_depth = '16'
    fo.format.exr_codec = 'ZIP'
    fo.format.color_management = 'OVERRIDE'
    try:
        fo.format.linear_colorspace_settings.name = 'Linear Rec.709'
    except Exception as e:
        print('CS', e)
    out = {s.name: s for s in rl.outputs}
    for n in names:
        dn = ng.nodes.new('CompositorNodeDenoise')
        ng.links.new(out['Combined_' + n], dn.inputs['Image'])
        ng.links.new(out['Denoising Albedo'], dn.inputs['Albedo'])
        ng.links.new(out['Denoising Normal'], dn.inputs['Normal'])
        dn.inputs['HDR'].default_value = True
        fo.file_output_items.new('RGBA', '_' + n)
        ng.links.new(dn.outputs[0], fo.inputs['_' + n])
    for k in keep:
        fo.file_output_items.new('RGBA' if k not in ('Alpha', 'Depth') else 'FLOAT', '_' + k)
        ng.links.new(out[k], fo.inputs['_' + k])
    sc.render.filepath = os.path.join(d, base + '_all.png')
    t = time.time()
    bpy.ops.render.render(write_still=False)
    say('구움', base, f'{time.time() - t:.1f}s')
    sc.compositing_node_group = None
    bpy.data.node_groups.remove(ng)


# ───────────── 재질
def felt(name, color, light=None, dark=None, scale=6.0, bump=0.6, fine=170, spec=0.12, sheen=0.25, rnd=0.0):
    """눌러 뭉친 양모 천. rnd: 조각마다(정점 속성 rnd) 밝기를 얼마나 흔드는지."""
    m, n = new_mat(name, color, rough=0.96, spec=spec, sheen=sheen, sheen_tint=light or color, sheen_rough=0.5)
    if n is None:
        return m
    v = n.coord('Object')
    f = n.noise(v, scale, 6, 0.68, 0.7)
    col = n.ramp(f, [(0.28, dark or color), (0.5, color), (0.74, light or color)])
    if rnd:
        a = n.node('ShaderNodeAttribute', attribute_name='rnd')
        k = n.math('MULTIPLY_ADD', sock(a, 'Fac', True), rnd * 2, 1 - rnd)
        h = n.node('ShaderNodeHueSaturation')
        n.link(col, sock(h, 'Color'))
        n.link(k, sock(h, 'Value'))
        col = sock(h, 'Color', True)
    n.to('Base Color', col)
    g = n.noise(v, fine, 7, 0.72)
    c = n.noise(v, fine / 7, 5, 0.6, 1.2)
    h2 = n.math('ADD', n.math('MULTIPLY', g, 0.5), n.math('MULTIPLY', c, 0.8))
    n.to('Normal', n.bump(h2, bump, 0.012))
    return m


def hairmat(name, color, light=None, dark=None, scale=10.0, rnd=0.0):
    m, n = new_mat(name, color, rough=0.75, spec=0.16, sheen=0.2, sheen_tint=light or color, sheen_rough=0.5)
    if n is None:
        return m
    f = n.noise(n.coord('Object'), scale, 4, 0.6, 0.4)
    hi = n.node('ShaderNodeHairInfo')
    col = n.ramp(f, [(0.28, dark or color), (0.5, color), (0.74, light or color)])
    r = n.math('MULTIPLY_ADD', sock(hi, 'Random', True), 0.24, 0.88)
    h = n.node('ShaderNodeHueSaturation')
    n.link(col, sock(h, 'Color'))
    n.link(r, sock(h, 'Value'))
    n.to('Base Color', sock(h, 'Color', True))
    return m


def shade(c, k, warm=0.0):
    """색을 k배 밝히거나 어둡게(선형)."""
    r, g, b = lin(c)[:3]
    return (min(1, r * k * (1 + warm)), min(1, g * k), min(1, b * k * (1 - warm)))


def pair(name, color, amp=0.22, scale=6.0, rnd=0.0, bump=0.6):
    """펠트 천과 그 털의 재질 한 쌍."""
    lt, dk = shade(color, 1 + amp), shade(color, 1 - amp)
    return (felt(name, color, lt, dk, scale, bump=bump, rnd=rnd),
            hairmat(name + '_h', shade(color, 1.12), shade(color, 1.12 * (1 + amp)), shade(color, 1.12 * (1 - amp)), scale * 1.6))


# ───────────── 털: 넓이로 수를 정하고 카메라에 보이는 자리만 심는다
def seen(p, box, near=0.0):
    d = p - np.array(CAM, np.float32)
    z = d @ np.array(FWD, np.float32)
    x, y = d[:, 0] * D / z, (d @ np.array(UP, np.float32)) * D / z
    return (x > box[0] - 0.05) & (x < box[1] + 0.05) & (y > box[2] - 0.05) & (y < box[3] + 0.05) & (z > near)


def fuzz(ob, per, length, radius, material, box=None, lift=0.12, curl=0.9, flow=None, seed=1, steps=5, name='fz', front=True, keep=None, far=True):
    """per: 1u²에 심는 가닥 수. 멀리 있는 자리는 화면에서 작으니 덜 심고 굵게 한다."""
    co, no, tri = L.surface(ob)
    M = np.array(ob.matrix_world, np.float32)
    wc = co @ M[:3, :3].T + M[:3, 3]
    a, b, c = wc[tri[:, 0]], wc[tri[:, 1]], wc[tri[:, 2]]
    ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    mid = (a + b + c) / 3
    w = ar.copy()
    cam = np.array(CAM, np.float32)
    dep = (mid - cam) @ np.array(FWD, np.float32)
    if box is not None:
        w *= seen(mid, box)
    if front:
        fn = np.cross(b - a, c - a)
        w *= ((fn * (cam - mid)).sum(1) > -1e-9)
    if far:
        w *= np.clip((D / np.maximum(dep, 0.5)) ** 2, 0.05, 2.5)
    N = int(w.sum() * per)
    if N < 1:
        return None
    rng = np.random.default_rng(seed)
    idx = rng.choice(len(tri), size=N, p=w / w.sum())
    u, v = rng.random(N), rng.random(N)
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    W = np.stack([1 - u - v, u, v], 1).astype(np.float32)
    if keep is not None:
        p = (co[tri[idx]] * W[:, :, None]).sum(1)
        k = keep(p)
        idx, W = idx[k], W[k]
        N = len(idx)
    fz = Fuzz(ob, tri[idx], W, co, no, length, radius, rng, lift, curl, flow, steps, material, name,
              (np.clip(dep[idx] / D, 0.6, 3.0) if far else None))
    return fz


class Fuzz:
    """겉면을 따라다니는 털. 몸이 덩이로 뭉쳐도 뿌리와 결이 그대로 옮겨 간다."""

    def __init__(self, ob, tri, W, co, no, length, radius, rng, lift, curl, flow, steps, material, name, fat=None):
        N = len(tri)
        self.ob, self.tri, self.W, self.steps, self.N = ob, tri, W, steps, N
        p, F0 = self.frame(co, no)
        n = F0[:, 2]
        r = rng.normal(size=(N, 3)).astype(np.float32)
        if flow is not None:
            r = r * 0.45 + flow(p, n)
        t = r - (r * n).sum(1, keepdims=True) * n
        t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        bt = np.cross(n, t)
        k = fat if fat is not None else 1.0
        Ln = length * (0.45 + 1.1 * rng.random(N) ** 1.5) * k
        ph, cv = rng.random(N) * 6.28, (rng.random(N) - 0.5) * 2 * curl
        li = lift * (0.3 + 1.4 * rng.random(N))
        s = np.linspace(0, 1, steps)
        off = np.empty((N, steps, 3), np.float32)
        for i, q in enumerate(s):
            ang = cv * q * 2.4
            d = t * np.cos(ang)[:, None] + bt * np.sin(ang)[:, None]
            up = n * (Ln * li * (q if lift > 0.6 else math.sin(q * math.pi * 0.8)))[:, None]
            off[:, i] = d * (Ln * q)[:, None] + up + bt * (np.sin(ph + q * 5) * Ln * 0.06 * q)[:, None] - n * (length * 0.05)
        self.local = np.einsum('nij,nsj->nsi', F0, off)           # 뿌리의 틀에서 잰 자리
        rad = np.tile(radius * (1 - 0.72 * s ** 2), N) * np.repeat((0.6 + 0.8 * rng.random(N)) * k, steps)
        cu = bpy.data.hair_curves.new(ob.name + '_' + name)
        cu.add_curves([steps] * N)
        at = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
        at.data.foreach_set('value', rad.astype(np.float32))
        cu.materials.append(material)
        h = bpy.data.objects.new(ob.name + '_' + name, cu)
        L.link(h, ob)
        self.h, self.cu = h, cu
        self.put(p, F0)

    def frame(self, co, no):
        a, b, c = (co[self.tri[:, i]] for i in range(3))
        p = a * self.W[:, :1] + b * self.W[:, 1:2] + c * self.W[:, 2:]
        n = no[self.tri[:, 0]] * self.W[:, :1] + no[self.tri[:, 1]] * self.W[:, 1:2] + no[self.tri[:, 2]] * self.W[:, 2:]
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        e = b - a
        t = e - (e * n).sum(1, keepdims=True) * n
        ln = np.linalg.norm(t, axis=1, keepdims=True)
        alt = np.cross(n, np.array([0.31, 0.77, 0.55], np.float32))
        t = np.where(ln > 1e-7, t / (ln + 1e-9), alt / (np.linalg.norm(alt, axis=1, keepdims=True) + 1e-9))
        return p, np.stack([t, np.cross(n, t), n], 1).astype(np.float32)

    def put(self, p, F, k=1.0):
        q = p[:, None] + np.einsum('nsi,nij->nsj', self.local, F) * k
        self.cu.position_data.foreach_set('vector', q.astype(np.float32).ravel())
        self.cu.update_tag()

    def follow(self, co, no, k=1.0):
        self.put(*self.frame(co, no), k)


# ───────────── 쿠션 조각들: 보도블록, 돌, 벽돌, 널을 한 그물로
def _rr(m=5):
    """둥근 네모의 둘레: 모서리 방향(±1)과 모서리 안의 각."""
    out = []
    for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(m):
            a = math.radians(a0 + 90 * k / (m - 1))
            out.append((sx, sy, math.cos(a), math.sin(a)))
    return np.array(out, np.float32)


def pads(name, cells, material, parent=None, plane='floor', corner=0.025, round_=0.02, dome=0.008, thick=0.06, seed=0, wob=0.0):
    """cells: (가운데 x, 가운데 y, 너비, 높이, 솟은 높이, 기울기 x, 기울기 y, rnd). plane: floor(위가 +z) | wall(앞이 -y)."""
    C = np.array(cells, np.float32)
    rr = _rr()
    K = len(rr)
    rings = [(-1.0, 0.0)] + [(None, a) for a in np.linspace(0, math.pi / 2, 5)] + [(0.62, 2.0), (0.28, 3.0)]
    n = len(C)
    V = []
    for tag, a in rings:
        if tag == -1.0:
            ins, z, sc = 0.0, -thick, 1.0
        elif tag is None:
            ins, z, sc = round_ * (1 - math.cos(a)), -round_ + round_ * math.sin(a), 1.0
        else:
            ins, z, sc = round_, dome * (1 - tag ** 2), tag
        hw, hh = C[:, 2:3] / 2 - ins, C[:, 3:4] / 2 - ins
        cr = np.minimum(np.minimum(corner, hw * 0.98), hh * 0.98)
        x = (rr[:, 0] * (hw - cr) + rr[:, 2] * cr) * sc
        y = (rr[:, 1] * (hh - cr) + rr[:, 3] * cr) * sc
        zz = C[:, 4:5] + z + C[:, 5:6] * x + C[:, 6:7] * y if tag != -1.0 else np.repeat(C[:, 4:5] + z, K, 1)
        V.append(np.stack([C[:, 0:1] + x, C[:, 1:2] + y, zz], 2))
    top = np.stack([C[:, 0], C[:, 1], C[:, 4] + dome], 1)[:, None]
    V = np.concatenate(V + [top], 1)                      # (n, 고리*K+1, 3)
    R = len(rings)
    if wob:
        rng = np.random.default_rng(seed)
        V[:, K:] += rng.normal(size=(n, V.shape[1] - K, 3)).astype(np.float32) * wob
    F = []
    for i in range(R - 1):
        for k in range(K):
            F.append((i * K + k, i * K + (k + 1) % K, (i + 1) * K + (k + 1) % K, (i + 1) * K + k))
    for k in range(K):
        F.append(((R - 1) * K + k, (R - 1) * K + (k + 1) % K, R * K, R * K))
    F = np.array(F, np.int64)
    per = R * K + 1
    faces = (F[None] + (np.arange(n) * per)[:, None, None]).reshape(-1, 4)
    P = V.reshape(-1, 3)
    if plane == 'wall':
        P = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
    fl = [tuple(f[:3]) if f[2] == f[3] else tuple(f) for f in faces.tolist()]
    return L.mesh(name, P, fl, material, parent, attr=np.repeat(C[:, 7], per))


def dashes(name, path, material, on=0.045, off=0.028, r=0.0055, lift=0.004, normal=(0, -1, 0), parent=None, closed=False, jitter=0.12, seed=3):
    """길을 따라 한 땀씩 박은 실. path: 3D 점들."""
    rng = np.random.default_rng(seed)
    P = [Vector(p) for p in path]
    if closed:
        P.append(P[0])
    s = [0.0]
    for a, b in zip(P, P[1:]):
        s.append(s[-1] + (b - a).length)
    nn = Vector(normal)

    def at(t):
        t = min(max(t, 0), s[-1] - 1e-6)
        i = int(np.searchsorted(s, t, 'right') - 1)
        q = (t - s[i]) / max(1e-9, s[i + 1] - s[i])
        return P[i].lerp(P[i + 1], q)
    cnt = max(1, round(s[-1] / (on + off)))
    st = s[-1] / cnt
    k = on / (on + off)
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    for i in range(cnt):
        a = i * st + rng.normal() * jitter * off
        b = a + st * k * (1 + rng.normal() * jitter)
        sp = cu.splines.new('NURBS')
        sp.points.add(4)
        side = Vector(rng.normal(size=3)) * r * 0.35
        for j in range(5):
            q = j / 4
            p = at(a + (b - a) * q) + nn * (math.sin(math.pi * q) * lift * 2.2 - r * 0.35) + side
            sp.points[j].co = (*p, 1)
        sp.order_u = 4
        sp.use_endpoint_u = True
        sp.resolution_u = 4
    ob = bpy.data.objects.new(name, cu)
    L.link(ob, parent)
    cu.materials.append(material)
    return ob


def rr_path(cx, cz, w, h, r, y, m=6):
    """벽(y) 위의 둥근 네모 길."""
    out = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(m):
            a = math.radians(a0 + 90 * k / (m - 1))
            out.append((cx + sx * (w / 2 - r) + r * math.cos(a), y, cz + sz * (h / 2 - r) + r * math.sin(a)))
    return out


# ───────────── 글자: 굵기가 같은 둥근 획으로 빚는다(뒤집어도 같은 글자가 되게)
def stroke(pts, r, n=10):
    """꺾인 획의 모서리를 둥글려 촘촘한 점으로."""
    P = [np.array(p, float) for p in pts]
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        ra = min(r, np.linalg.norm(a - b) * 0.49, np.linalg.norm(c - b) * 0.49)
        s = b + (a - b) / np.linalg.norm(a - b) * ra
        e = b + (c - b) / np.linalg.norm(c - b) * ra
        for k in range(n + 1):
            t = k / n
            out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e)
    out.append(P[-1])
    return out


# 낱자의 획. 가로 -1~1, 세로 -1~1의 네모 안
JAMO = {
    'ㄱ': [[(-0.86, 0.80), (0.86, 0.80), (0.86, -0.84)]],
    'ㄴ': [[(-0.86, 0.84), (-0.86, -0.80), (0.86, -0.80)]],
    'ㄷ': [[(0.86, 0.80), (-0.86, 0.80), (-0.86, -0.80), (0.86, -0.80)]],
    'ㄹ': [[(-0.86, 0.86), (0.86, 0.86), (0.86, 0.0), (-0.86, 0.0), (-0.86, -0.86), (0.86, -0.86)]],
    'ㅁ': [[(0.0, 0.80), (0.86, 0.80), (0.86, -0.80), (-0.86, -0.80), (-0.86, 0.80), (0.0, 0.80)]],
    'ㅂ': [[(-0.86, 0.86), (-0.86, -0.80), (0.86, -0.80), (0.86, 0.86)], [(-0.86, 0.10), (0.86, 0.10)]],
    'ㅅ': [[(0.0, 0.84), (-0.02, 0.30), (-0.86, -0.82)], [(0.0, 0.30), (0.86, -0.82)]],
    'ㅈ': [[(-0.80, 0.80), (0.80, 0.80)], [(0.0, 0.80), (-0.04, 0.10), (-0.86, -0.82)], [(0.02, 0.10), (0.86, -0.82)]],
    'ㅇ': 'ring',
}


def glyph(name, strokes, w, h, r, material, parent=None, loc=(0, 0, 0), flat=0.8, voxel=None, lump=0.10, seed=0, corner=0.10, ring=None):
    """벽을 보고 선 양모 글자(앞은 -y). w, h: 획 가운데 선의 너비와 높이. r: 획의 반지름."""
    parts = []
    sh = Vector((seed * 3.1, seed * 1.7, 0))
    if ring:
        N = 40
        lines = [[(ring[0] * math.cos(2 * math.pi * k / N), ring[1] * math.sin(2 * math.pi * k / N)) for k in range(N + 1)]]
    else:
        lines = [stroke([(x * w / 2, z * h / 2) for x, z in st], corner) for st in strokes]
    for ln in lines:
        pts, seg = [Vector((x, 0, z)) for x, z in ln], []
        for a, b in zip(pts, pts[1:]):
            k = max(1, int((b - a).length / (r * 0.30)))
            seg += [a.lerp(b, i / k) for i in range(k)]
        seg.append(pts[-1])
        for p in seg:
            j = noise.noise(p * (0.55 / r) + sh)
            parts.append(('ball', p, (r * (1 + lump * j), r * flat * (1 + lump * j), r * (1 + lump * j))))
    ob = L.clay(name, parts, voxel or r * 0.16, 6, material, parent, loc, lump=r * 0.10, lump_scale=0.9 / r)
    return ob
