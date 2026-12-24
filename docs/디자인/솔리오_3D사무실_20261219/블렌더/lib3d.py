# 솔리오 사무실 3D — 공용 도구: 재질, 입체, 털, 니트 코, 굽기 설정 (Blender 5.3.1, Cycles OptiX)
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

FRONT = -math.pi / 2   # 모든 친구의 앞은 -y


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


# ───────────── 색, 노드 도구
def lin(h, a=1.0):
    if not isinstance(h, str):
        return tuple(h) if len(h) == 4 else tuple(h) + (a,)
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (a,)


ALIAS = {'Fac': ('Fac', 'Factor', 'Value'), 'Factor': ('Factor', 'Fac')}


def sock(node, name, out=False, kind=None):
    for nm in ALIAS.get(name, (name,)):
        for s in (node.outputs if out else node.inputs):
            if s.name == nm and (kind is None or s.type == kind):
                return s
    raise KeyError(f'{node.bl_idname}.{name}: ' + ', '.join(s.name for s in (node.outputs if out else node.inputs)))


def setv(node, **kw):
    for k, v in kw.items():
        sock(node, k.replace('_', ' ')).default_value = v


class NT:
    """노드 그래프를 식처럼 쓰는 얇은 도구."""

    def __init__(self, m):
        self.nt = m.node_tree
        self.b = next((n for n in self.nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        self.out = next(n for n in self.nt.nodes if n.type == 'OUTPUT_MATERIAL')

    def node(self, kind, **kw):
        n = self.nt.nodes.new(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]

    def coord(self, kind='Object', scale=None, rot=None):
        t = self.node('ShaderNodeTexCoord')
        o = sock(t, kind, True)
        if scale or rot:
            mp = self.node('ShaderNodeMapping')
            if scale:
                sock(mp, 'Scale').default_value = scale
            if rot:
                sock(mp, 'Rotation').default_value = rot
            self.link(o, sock(mp, 'Vector'))
            return sock(mp, 'Vector', True)
        return o

    def noise(self, vec, scale, detail=4, rough=0.5, distort=0.0):
        n = self.node('ShaderNodeTexNoise')
        setv(n, Scale=scale, Detail=detail, Roughness=rough, Distortion=distort)
        self.link(vec, sock(n, 'Vector'))
        return sock(n, 'Fac', True)

    def ramp(self, fac, stops, interp='LINEAR'):
        r = self.node('ShaderNodeValToRGB')
        cr = r.color_ramp
        cr.interpolation = interp
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for e, (p, c) in zip(cr.elements, stops):
            e.position = p
            e.color = lin(c)
        self.link(fac, sock(r, 'Fac'))
        return sock(r, 'Color', True)

    def mix(self, fac, a, b, mode='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        for nm, v, kind in (('Factor', fac, 'VALUE'), ('A', a, 'RGBA'), ('B', b, 'RGBA')):
            s = sock(n, nm, kind=kind)
            if isinstance(v, (int, float)):
                s.default_value = v
            elif isinstance(v, (str, tuple)):
                s.default_value = lin(v)
            else:
                self.link(v, s)
        return sock(n, 'Result', True, 'RGBA')

    def bump(self, height, strength, dist, normal=None):
        n = self.node('ShaderNodeBump')
        setv(n, Strength=strength, Distance=dist)
        self.link(height, sock(n, 'Height'))
        if normal is not None:
            self.link(normal, sock(n, 'Normal'))
        return sock(n, 'Normal', True)

    def to(self, name, s):
        self.link(s, sock(self.b, name))


MATS = {}


def mat(name, color, rough=0.5, metal=0.0, spec=0.5, coat=0.0, coat_rough=0.1, sheen=0.0, sheen_tint='#FFFFFF',
        sheen_rough=0.5, sss=0.0, sss_radius=(1.0, 0.4, 0.25), sss_scale=0.03, emit=None, estr=0.0, ior=1.45):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new('MAT-' + name)
    m.use_nodes = True
    n = NT(m)
    b = n.b
    setv(b, Base_Color=lin(color), Roughness=rough, Metallic=metal, IOR=ior)
    sock(b, 'Specular IOR Level').default_value = spec
    if coat:
        setv(b, Coat_Weight=coat, Coat_Roughness=coat_rough)
    if sheen:
        setv(b, Sheen_Weight=sheen, Sheen_Roughness=sheen_rough, Sheen_Tint=lin(sheen_tint))
    if sss:
        setv(b, Subsurface_Weight=sss, Subsurface_Radius=sss_radius, Subsurface_Scale=sss_scale)
    if emit:
        setv(b, Emission_Color=lin(emit), Emission_Strength=estr)
    MATS[name] = m
    return m


def new_mat(name, *a, **kw):
    """노드를 더 손볼 재질. 이미 있으면 (재질, None)."""
    if name in MATS:
        return MATS[name], None
    m = mat(name, *a, **kw)
    return m, NT(m)


def glow(name, color, strength, scan=None, scan_depth=0.45):
    """빛나는 면. scan: 가로 스캔라인의 각진동수(Object z)."""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new('MAT-' + name)
    m.use_nodes = True
    n = NT(m)
    n.nt.nodes.remove(n.b)
    e = n.node('ShaderNodeEmission')
    setv(e, Color=lin(color), Strength=strength)
    if scan:
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), sock(sep, 'Vector'))
        s = n.math('SINE', n.math('MULTIPLY', sock(sep, 'Z', True), scan))
        s = n.math('MULTIPLY_ADD', s, scan_depth / 2, 1 - scan_depth / 2)
        n.link(n.math('MULTIPLY', s, strength), sock(e, 'Strength'))
    n.link(sock(e, 'Emission', True), sock(n.out, 'Surface'))
    MATS[name] = m
    return m


def wool(name, color, light=None, dark=None, scale=9.0):
    """펠트 속면과 털가닥이 함께 쓰는 양모 색: 뭉친 결마다 밝기가 다르다."""
    m, n = new_mat(name, color, rough=0.95, spec=0.18, sheen=0.35, sheen_tint=light or color, sheen_rough=0.45)
    if n is None:
        return m
    f = n.noise(n.coord('Object'), scale, 5, 0.65, 0.6)
    n.to('Base Color', n.ramp(f, [(0.28, dark or color), (0.5, color), (0.74, light or color)]))
    g = n.noise(n.coord('Object'), 160, 8, 0.75)
    n.to('Normal', n.bump(g, 0.5, 0.01))
    return m


def fleecy(name, color, light, dark, scale=7.0, through=0.42, lift=0.05, root=None, deep=None):
    """흰 털: 가닥을 뚫고 나온 빛이 속까지 번져 그늘도 회색으로 죽지 않는다."""
    m, n = new_mat(name, color, rough=0.62, spec=0.30)
    if n is None:
        return m
    f = n.noise(n.coord('Object'), scale, 4, 0.6, 0.5)
    col = n.ramp(f, [(0.28, dark), (0.5, color), (0.74, light)])
    if root:      # 뿌리 쪽을 가라앉혀 머리채 사이의 골이 보이게 한다
        hi = n.node('ShaderNodeHairInfo')
        col = n.mix(n.ramp(sock(hi, 'Intercept', True), [(0.0, '#000000'), (0.22, '#FFFFFF')]), root, col)
    if deep:      # 가닥에 적어 둔 그늘(strands의 shade): 0이면 뭉치 속, 1이면 겉
        at = n.node('ShaderNodeAttribute', attribute_name='shade')
        col = n.mix(sock(at, 'Fac', True), deep, col)
    n.to('Base Color', col)
    n.to('Emission Color', col)
    setv(n.b, Emission_Strength=lift)
    tr = n.node('ShaderNodeBsdfTranslucent')
    n.link(col, sock(tr, 'Color'))
    mx = n.node('ShaderNodeMixShader')
    mx.inputs[0].default_value = through
    n.link(sock(n.b, 'BSDF', True), mx.inputs[1])
    n.link(sock(tr, 'BSDF', True), mx.inputs[2])
    n.link(mx.outputs[0], sock(n.out, 'Surface'))
    return m


def plaster(name, color, var=0.07, scale=1.1, rough=0.78, spec=0.4, pores=True):
    """미장 벽과 콘크리트 받침: 큰 얼룩, 흙손 자국, 잔 기포."""
    m, n = new_mat(name, color, rough=rough, spec=spec)
    if n is None:
        return m
    c = lin(color)
    v = n.coord('Object')
    big = n.noise(v, scale, 6, 0.62, 0.8)
    dk = tuple(x * (1 - var * 2.2) for x in c[:3])
    lt = tuple(min(1, x * (1 + var)) for x in c[:3])
    base = n.ramp(big, [(0.3, dk), (0.72, lt)])
    streak = n.noise(n.coord('Object', scale=(0.9, 0.9, 3.5)), scale * 3.2, 7, 0.6)
    base = n.mix(0.35, base, n.ramp(streak, [(0.3, tuple(x * 0.9 for x in c[:3])), (0.75, lt)]))
    h = n.math('ADD', n.math('MULTIPLY', streak, 0.6), n.math('MULTIPLY', n.noise(v, 60, 6, 0.6), 0.25))
    if pores:
        vo = n.node('ShaderNodeTexVoronoi', feature='F1')
        setv(vo, Scale=26.0)
        sock(vo, 'Randomness').default_value = 1.0
        n.link(v, sock(vo, 'Vector'))
        big2 = n.noise(v, 4.0, 2)
        thr = n.math('MULTIPLY', n.math('GREATER_THAN', big2, 0.6), 0.11)
        pore = n.math('LESS_THAN', sock(vo, 'Distance', True), thr)
        base = n.mix(n.math('MULTIPLY', pore, 0.35), base, tuple(x * 0.55 for x in c[:3]))
        h = n.math('SUBTRACT', h, n.math('MULTIPLY', pore, 0.6))
    n.to('Base Color', base)
    n.to('Normal', n.bump(h, 0.22, 0.03))
    return m


def oak(axis='X', tone='#CFAE83', name='oak'):
    """밝은 참나무. 결은 axis를 따라 길게 흐른다."""
    key = f'{name}_{axis}'
    m, n = new_mat(key, tone, rough=0.5, spec=0.4, coat=0.12, coat_rough=0.35)
    if n is None:
        return m
    c = lin(tone)
    long, cross = 0.7, 9.0
    sc = {'X': (long, cross, cross), 'Y': (cross, long, cross), 'Z': (cross, cross, long)}[axis]
    v = n.coord('Object', scale=sc)
    ring = n.noise(v, 1.5, 4, 0.55, 1.4)
    fine = n.noise(n.coord('Object', scale=tuple(s * (1 if s == long else 5) for s in sc)), 2.4, 6, 0.6)
    col = n.ramp(ring, [(0.3, (c[0] * 0.72, c[1] * 0.64, c[2] * 0.52)), (0.5, tone), (0.72, (min(1, c[0] * 1.1), c[1] * 1.08, c[2] * 1.02))])
    col = n.mix(0.35, col, n.ramp(fine, [(0.35, (c[0] * 0.7, c[1] * 0.6, c[2] * 0.46)), (0.62, tone)]), 'MIX')
    n.to('Base Color', col)
    n.to('Normal', n.bump(fine, 0.12, 0.01))
    return m


# ───────────── 물체
def scene():
    return bpy.context.scene


def link(ob, parent=None):
    scene().collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def empty(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    e.rotation_euler = rot
    return link(e, parent)


def mesh(name, verts, faces, material=None, parent=None, loc=(0, 0, 0), smooth=True, subsurf=0, attr=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.update()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if attr is not None:
        a = me.attributes.new('rnd', 'FLOAT', 'POINT')
        a.data.foreach_set('value', np.asarray(attr, dtype=np.float32))
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    link(ob, parent)
    if material:
        me.materials.append(material)
    if subsurf:
        md = ob.modifiers.new('sub', 'SUBSURF')
        md.levels = md.render_levels = subsurf
    return ob


def rbox(name, size, radius, material, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), segments=6):
    sx, sy, sz = size
    v = [(x * sx / 2, y * sy / 2, z * sz / 2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = mesh(name, v, f, material, parent, loc)
    ob.rotation_euler = rot
    bv = ob.modifiers.new('bevel', 'BEVEL')
    bv.width = min(radius, min(size) / 2 * 0.98)
    bv.segments = segments
    bv.limit_method = 'NONE'
    wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
    wn.keep_sharp = False
    return ob


def ball(name, r, material, parent=None, loc=(0, 0, 0), scale=(1, 1, 1), seg=64, rings=40):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.scale = scale
    link(ob, parent)
    if material:
        me.materials.append(material)
    return ob


def cyl(name, r, depth, material, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, seg=64, r2=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = rot
    link(ob, parent)
    if material:
        me.materials.append(material)
    if bevel:
        bv = ob.modifiers.new('bevel', 'BEVEL')
        bv.width = bevel
        bv.segments = 5
        bv.limit_method = 'ANGLE'
    ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
    return ob


def lathe(name, prof, material, parent=None, loc=(0, 0, 0), seg=64, rfun=None, zfun=None, sub=1, cap=True):
    """prof: 위에서 아래로 (r, z). 맨 위가 r=0이면 꼭짓점으로 닫는다."""
    verts, faces = [], []
    top = prof[0][0] == 0
    rings = prof[1:] if top else prof
    if top:
        verts.append((0, 0, prof[0][1]))
    base = len(verts)
    n = len(rings)
    for i, (r, z) in enumerate(rings):
        t = i / (n - 1)
        for j in range(seg):
            th = 2 * math.pi * j / seg
            rr = r * (rfun(th, t) if rfun else 1)
            verts.append((rr * math.cos(th), rr * math.sin(th), z + (zfun(th, t) if zfun else 0)))
    if top:
        faces += [(0, base + j, base + (j + 1) % seg) for j in range(seg)]
    for i in range(n - 1):
        a, b = base + i * seg, base + (i + 1) * seg
        faces += [(a + j, b + j, b + (j + 1) % seg, a + (j + 1) % seg) for j in range(seg)]
    if cap:
        last = base + (n - 1) * seg
        faces.append(tuple(last + j for j in reversed(range(seg))))
    return mesh(name, verts, faces, material, parent, loc, subsurf=sub)


def tube(name, pts, radius, material, parent=None, cyclic=False, radii=None, res=8):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new('NURBS')
    sp.points.add(len(pts) - 1)
    for i, (p, c) in enumerate(zip(sp.points, pts)):
        p.co = (c[0], c[1], c[2], 1)
        p.radius = radii[i] if radii else 1.0
    sp.order_u = 4
    sp.use_endpoint_u = not cyclic
    sp.use_cyclic_u = cyclic
    sp.resolution_u = 8
    ob = bpy.data.objects.new(name, cu)
    link(ob, parent)
    cu.materials.append(material)
    return ob


# ───────────── 덩어리를 이어 빚기(복셀 리메시)
def clay(name, parts, voxel, smooth, material, parent=None, loc=(0, 0, 0), lump=0.0, lump_scale=4.0):
    """parts: ('ball', 중심, (rx,ry,rz)[, 회전행렬]) | ('chain', 점들, 반지름들). 겹친 덩어리를 한 몸으로 잇는다."""
    bm = bmesh.new()

    def add(center, radii, rot=None, sub=4):
        m = Matrix.Translation(Vector(center)) @ (rot.to_4x4() if rot else Matrix.Identity(4)) @ Matrix.Diagonal((*radii, 1))
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1, matrix=m)

    for p in parts:
        if p[0] == 'ball':
            add(p[1], p[2], p[3] if len(p) > 3 else None)
        elif p[0] == 'mesh':
            vs = [bm.verts.new(v) for v in p[1]]
            for f in p[2]:
                bm.faces.new([vs[i] for i in f])
        else:
            pts, rad = [Vector(q) for q in p[1]], p[2]
            for i in range(len(pts) - 1):
                d = (pts[i + 1] - pts[i]).length
                k = max(2, int(d / (min(rad[i], rad[i + 1]) * 0.22)))
                for s in range(k):
                    t = s / k
                    r = rad[i] * (1 - t) + rad[i + 1] * t
                    add(pts[i].lerp(pts[i + 1], t), (r, r, r), sub=3)
            add(pts[-1], (rad[-1],) * 3, sub=3)
    me = bpy.data.meshes.new(name + '_raw')
    bm.to_mesh(me)
    bm.free()
    raw = bpy.data.objects.new(name + '_raw', me)
    link(raw)
    rm = raw.modifiers.new('rm', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = voxel
    sm = raw.modifiers.new('sm', 'SMOOTH')
    sm.factor = 0.5
    sm.iterations = smooth
    dg = bpy.context.evaluated_depsgraph_get()
    ev = raw.evaluated_get(dg)
    out = bpy.data.meshes.new_from_object(ev)
    bpy.data.objects.remove(raw)
    if lump:
        co = np.empty(len(out.vertices) * 3, np.float32)
        no = np.empty(len(out.vertices) * 3, np.float32)
        out.vertices.foreach_get('co', co)
        out.vertices.foreach_get('normal', no)
        co, no = co.reshape(-1, 3), no.reshape(-1, 3)
        d = np.array([noise.noise(Vector(p) * lump_scale) for p in co], np.float32)
        out.vertices.foreach_set('co', (co + no * d[:, None] * lump).ravel())
    out.polygons.foreach_set('use_smooth', [True] * len(out.polygons))
    ob = bpy.data.objects.new(name, out)
    ob.location = loc
    link(ob, parent)
    out.materials.clear()
    out.materials.append(material)
    return ob


# ───────────── 표면 표본, 털
def surface(ob):
    """(점, 법선, 넓이 누적) — 모디파이어까지 반영한 물체 자기 좌표."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3, np.float32)
    no = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    me.vertices.foreach_get('normal', no)
    tri = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', tri)
    ev.to_mesh_clear()
    return co.reshape(-1, 3), no.reshape(-1, 3), tri.reshape(-1, 3)


def sample(ob, n, rng, keep=None):
    co, no, tri = surface(ob)
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    idx = rng.choice(len(tri), size=n, p=area / area.sum())
    u, v = rng.random(n), rng.random(n)
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    w = 1 - u - v
    p = a[idx] * w[:, None] + b[idx] * u[:, None] + c[idx] * v[:, None]
    nn = no[tri[idx, 0]] * w[:, None] + no[tri[idx, 1]] * u[:, None] + no[tri[idx, 2]] * v[:, None]
    nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
    if keep is not None:
        k = keep(p)
        p, nn = p[k], nn[k]
    return p, nn


ROOT = {}      # 털 물체 이름 -> (뿌리 자리, 겉면 방향, 마디 수). 접힌 자리의 그늘을 칠할 때 쓴다


def fur(ob, count, length, radius, material, lift=0.35, curl=0.6, flow=None, seed=1, keep=None, steps=6, jitter=0.5, name='fur'):
    """표면에 눕거나 선 털가닥. lift 0이면 눕고 1이면 선다. flow: (n,3) 방향장 함수(p, n)."""
    rng = np.random.default_rng(seed)
    p, n = sample(ob, count, rng, keep)
    N = len(p)
    r = rng.normal(size=(N, 3))
    if flow is not None:
        r = r * 0.45 + flow(p, n)
    t = r - (r * n).sum(1, keepdims=True) * n
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    bt = np.cross(n, t)
    L = length * (1 - jitter + 2 * jitter * rng.random(N) ** 1.6)
    ph, cv = rng.random(N) * 6.28, (rng.random(N) - 0.5) * 2 * curl
    li = lift * (0.4 + 1.2 * rng.random(N))
    s = np.linspace(0, 1, steps)
    pts = np.empty((N, steps, 3), np.float32)
    for k, q in enumerate(s):
        ang = cv * q * 2.4
        d = t * np.cos(ang)[:, None] + bt * np.sin(ang)[:, None]
        along = d * (L * q)[:, None]
        up = n * (L * li * (q if lift > 0.6 else math.sin(q * math.pi * 0.8)))[:, None]
        wob = bt * (np.sin(ph + q * 5) * L * 0.05 * q)[:, None]
        pts[:, k] = p - n * (length * 0.06) + along + up + wob
    cu = bpy.data.hair_curves.new(f'{ob.name}_{name}')
    cu.add_curves([steps] * N)
    cu.position_data.foreach_set('vector', pts.ravel())
    rad = np.tile(radius * (1 - 0.75 * s ** 2), N) * np.repeat(0.6 + 0.8 * rng.random(N), steps)
    at = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    at.data.foreach_set('value', rad.astype(np.float32))
    cu.materials.append(material)
    h = bpy.data.objects.new(f'{ob.name}_{name}', cu)
    link(h, ob)
    ROOT[h.name] = (p, n, steps)
    return h


def clumps(ob, count, length, radius, material, flow, guides=900, pull=0.75, lift=0.2, wave=0.10, turns=1.4, seed=1, keep=None, steps=9, jitter=0.35, name='clump'):
    """뭉치로 흐르는 긴 털: 가닥 끝이 이웃 길잡이 쪽으로 모이고, 한 뭉치는 같은 결로 물결친다."""
    from mathutils.kdtree import KDTree
    rng = np.random.default_rng(seed)
    p, n = sample(ob, count, rng, keep)
    N = len(p)
    g = rng.choice(N, size=min(guides, N), replace=False)
    kd = KDTree(len(g))
    for i, k in enumerate(g):
        kd.insert(Vector(p[k]), i)
    kd.balance()
    own = np.array([kd.find(Vector(q))[1] for q in p])
    G = len(g)

    def frame(nn, pp, r):
        t = r * 0.22 + flow(pp, nn)
        t = t - (t * nn).sum(1, keepdims=True) * nn
        t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        return t, np.cross(nn, t)
    t, bt = frame(n, p, rng.normal(size=(N, 3)))
    gt, gb = frame(n[g], p[g], rng.normal(size=(G, 3)))
    gl = length * (1 - jitter + 2 * jitter * rng.random(G))
    gph, gcv, gt2 = rng.random(G) * 6.28, (rng.random(G) - 0.5) * 0.9, turns * (0.8 + 0.4 * rng.random(G))
    L = gl[own] * (0.82 + 0.36 * rng.random(N))
    li = lift * (0.6 + 0.8 * rng.random(N))
    s = np.linspace(0, 1, steps)
    pts = np.empty((N, steps, 3), np.float32)
    for k, q in enumerate(s):
        ang = gcv[own] * q
        d = gt[own] * np.cos(ang)[:, None] + gb[own] * np.sin(ang)[:, None]
        up = n * (L * li * math.sin(q * math.pi * 0.72))[:, None]
        w = gb[own] * (np.sin(gph[own] + q * gt2[own] * 6.28) * length * wave * (0.25 + 0.75 * q))[:, None]
        w = w + n[g][own] * (np.cos(gph[own] + q * gt2[own] * 6.28) * length * wave * 0.5 * q)[:, None]
        to = (p[g][own] - p) * (pull * q ** 1.2)
        pts[:, k] = p - n * (length * 0.05) + to + d * (L * q)[:, None] + up + w
    off = np.linalg.norm(p[g][own] - p, axis=1)
    off = off / (np.median(off) * 2.2 + 1e-9)
    tone = 0.10 * (rng.random(G) - 0.5)[own]
    shade = np.clip((0.30 + 0.75 * s[None, :] ** 0.8) - 0.30 * np.clip(off, 0, 1)[:, None] * (1 - 0.6 * s[None, :]) + tone[:, None], 0, 1)
    h = strands(ob, pts, radius, material, rng, name, shade=shade)
    ROOT[h.name] = (p, n, steps)
    return h


def strands(ob, pts, radius, material, rng, name, parent=True, shade=None):
    """(가닥, 마디, 3) 배열을 머리카락 물체로 굳힌다."""
    N, steps = pts.shape[:2]
    s = np.linspace(0, 1, steps)
    nm = f'{ob.name}_{name}'
    cu = bpy.data.hair_curves.new(nm)
    cu.add_curves([steps] * N)
    cu.position_data.foreach_set('vector', pts.astype(np.float32).ravel())
    rad = np.tile(radius * (1 - 0.72 * s ** 2), N) * np.repeat(0.6 + 0.8 * rng.random(N), steps)
    at = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    at.data.foreach_set('value', rad.astype(np.float32))
    if shade is not None:
        sh = cu.attributes.new('shade', 'FLOAT', 'POINT')
        sh.data.foreach_set('value', np.clip(shade, 0, 1).astype(np.float32).ravel())
    cu.materials.append(material)
    h = bpy.data.objects.new(nm, cu)
    link(h, ob if parent else None)
    return h


# ───────────── 면에 붙는 납작한 조각(눈)
def patch(name, outline, project, material, parent=None, rings=6, lift=0.0):
    """outline: 2D 점 목록(중심 기준 별꼴). project(x, z) -> (점, 법선)."""
    cx = sum(p[0] for p in outline) / len(outline)
    cz = sum(p[1] for p in outline) / len(outline)
    V, F = [], []
    n = len(outline)
    q, nn = project(cx, cz)
    V.append(Vector(q) + Vector(nn) * lift)
    for r in range(1, rings + 1):
        f = r / rings
        for (x, z) in outline:
            q, nn = project(cx + (x - cx) * f, cz + (z - cz) * f)
            edge = lift * (1 - max(0, (f - 0.8) / 0.2) ** 2)
            V.append(Vector(q) + Vector(nn) * edge)
    for j in range(n):
        F.append((0, 1 + j, 1 + (j + 1) % n))
    for r in range(rings - 1):
        a, b = 1 + r * n, 1 + (r + 1) * n
        for j in range(n):
            F.append((a + j, b + j, b + (j + 1) % n, a + (j + 1) % n))
    ob = mesh(name, V, F, material, parent)
    return ob


def strip(name, path, half, project, material, parent=None, lift=0.0, taper=0.0):
    """2D 길을 따라 끝이 둥근 띠(초승달, 감은 눈). taper: 끝으로 갈수록 가늘게."""
    V, F = [], []
    W = 7
    m = len(path)
    P = [Vector((x, z, 0)) for x, z in path]
    for i in range(m):
        t = (P[min(i + 1, m - 1)] - P[max(i - 1, 0)]).normalized()
        nr = Vector((-t.y, t.x, 0))
        s = i / (m - 1)
        e = min(s, 1 - s) * 2
        hw = half * (1 - taper * (1 - e) ** 1.5) * math.sqrt(max(0.0, 1 - max(0, 1 - e * (m - 1) / 4) ** 2) + 1e-4)
        for k in range(W):
            u = k / (W - 1) * 2 - 1
            q2 = P[i] + nr * hw * u
            q, nn = project(q2.x, q2.y)
            V.append(Vector(q) + Vector(nn) * lift * (1 - u * u))
    for i in range(m - 1):
        for k in range(W - 1):
            a = i * W + k
            F.append((a, a + W, a + W + 1, a + 1))
    return mesh(name, V, F, material, parent)


def rrect(w, h, r, n=8, rot=0.0, skew=0.0):
    out = []
    for cx, cz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            x = cx * (w / 2 - r) + r * math.cos(a)
            z = cz * (h / 2 - r) + r * math.sin(a)
            z += skew * x
            out.append((x * math.cos(rot) - z * math.sin(rot), x * math.sin(rot) + z * math.cos(rot)))
    return out


def oval(w, h, n=32):
    return [(w / 2 * math.cos(2 * math.pi * k / n), h / 2 * math.sin(2 * math.pi * k / n)) for k in range(n)]


def shift(pts, x, z):
    return [(a + x, b + z) for a, b in pts]


def on_ball(r, center=(0, 0, 0), scale=(1, 1, 1)):
    """앞(-y)에서 본 (x, z)를 타원체 표면으로."""
    c = Vector(center)
    sx, sy, sz = scale

    def f(x, z):
        u, w = (x - c.x) / (r * sx), (z - c.z) / (r * sz)
        q = math.sqrt(max(1e-4, 1 - u * u - w * w))
        p = Vector((x, c.y - r * sy * q, z))
        nn = Vector((u / sx, -q / sy, w / sz)).normalized()
        return p, nn
    return f


def on_mesh(ob):
    """앞(-y)에서 쏜 광선이 닿는 자리(물체의 부모 좌표)."""
    co, _, tri = surface(ob)
    off = np.array(ob.location, np.float32)
    bvh = BVHTree.FromPolygons([tuple(v) for v in (co + off)], [tuple(int(i) for i in t) for t in tri])

    def f(x, z):
        loc, nn, _, _ = bvh.ray_cast(Vector((x, -5, z)), Vector((0, 1, 0)))
        if loc is None:
            loc, nn, _, _ = bvh.find_nearest(Vector((x, -0.5, z)))
        if nn.y > 0:
            nn = -nn
        return loc, nn
    f.bvh = bvh
    return f


# ───────────── 니트: 코 하나가 벼 이삭처럼 기운 실 두 가닥
def _leg():
    """길이 1(로컬 y), 폭 1(x), 두께 1(z)의 통통한 실 조각."""
    L, K = 9, 10
    V, F = [], []
    for i in range(L):
        s = i / (L - 1)
        w = math.sin(math.pi * (0.06 + 0.88 * s)) ** 0.62
        y = s - 0.5
        for k in range(K):
            a = 2 * math.pi * k / K
            V.append((0.5 * w * math.cos(a), y, 0.5 * w * math.sin(a) + 0.10 * math.sin(math.pi * s)))
    for i in range(L - 1):
        for k in range(K):
            a, b = i * K + k, i * K + (k + 1) % K
            F.append((a, b, b + K, a + K))
    F.append(tuple(reversed(range(K))))
    F.append(tuple((L - 1) * K + k for k in range(K)))
    return np.array(V, np.float32), F


LEG_V, LEG_F = _leg()


class Knit:
    """코를 모아 한 그물로 굳힌다."""

    def __init__(self):
        self.V, self.F, self.R, self.n = [], [], [], 0

    def leg(self, c, along, out, length, width, thick, rnd):
        along = Vector(along).normalized()
        out = Vector(out).normalized()
        x = along.cross(out).normalized()
        z = x.cross(along).normalized()
        M = np.array([[x.x * width, along.x * length, z.x * thick],
                      [x.y * width, along.y * length, z.y * thick],
                      [x.z * width, along.z * length, z.z * thick]], np.float32)
        self.V.append(LEG_V @ M.T + np.array(c, np.float32))
        self.F.append((self.n))
        self.R.append(np.full(len(LEG_V), rnd, np.float32))
        self.n += len(LEG_V)

    def stitch(self, c, down, out, w, row, rng, thick=0.75, slant=0.42, fat=0.62):
        """한 코: 아래로 모이는 V."""
        down, out = Vector(down).normalized(), Vector(out).normalized()
        side = down.cross(out).normalized()
        j = rng.normal(size=4)
        for s in (-1, 1):
            d = down - side * s * slant
            p = Vector(c) + side * s * w * 0.235 + out * 0.10 * w + (down * j[2] + side * j[3]) * w * 0.02
            self.leg(p, d, out, row * 1.75 * (1 + 0.05 * j[0]), w * fat * 0.92, w * thick, 0.5 + 0.17 * j[1])

    def build(self, name, material, parent=None):
        V = np.concatenate(self.V)
        F = []
        for o in self.F:
            F += [tuple(i + o for i in f) for f in LEG_F]
        return mesh(name, V, F, material, parent, attr=np.concatenate(self.R))


def yarn(name, color, light, dark):
    m, n = new_mat(name, color, rough=0.9, spec=0.2, sheen=0.45, sheen_tint=light, sheen_rough=0.4, sss=0.12,
                   sss_radius=(1.0, 0.65, 0.25), sss_scale=0.02)
    if n is None:
        return m
    a = n.node('ShaderNodeAttribute', attribute_name='rnd')
    col = n.ramp(sock(a, 'Fac', True), [(0.0, dark), (0.45, color), (1.0, light)])
    n.to('Base Color', col)
    n.to('Normal', n.bump(n.noise(n.coord('Object'), 230, 6, 0.7), 0.35, 0.006))
    return m


# ───────────── 패딩: 솔기에서 잘록하고 주름이 잡히는 통통한 마디
def puff(name, c, rx, ry, h, material, parent=None, pinch=0.84, pleat=0.016, freq=30, lump=0.008, seam=(), seg=288, rings=44, seed=0, r2=None):
    """세로축 둘레의 쿠션 한 마디. 위아래 솔기(pinch)로 갈수록 잔주름이 깊어진다. seam: 세로 솔기의 방위각들. r2: 아래쪽 반지름 배율."""
    V, F = [], []
    cap = 4
    prof = [(-1.0, k / cap) for k in range(1, cap)] + [(math.sin(math.pi / 2 * (2 * i / (rings - 1) - 1)), 1.0) for i in range(rings)] + [(1.0, 1 - k / cap) for k in range(1, cap)]
    S = seed * 7.3
    for v, k in prof:
        w = abs(v)
        rr = (pinch + (1 - pinch) * math.sqrt(max(0.0, 1 - w ** 2.4))) * (1 if r2 is None else (1 + r2) / 2 + (1 - r2) / 2 * v)
        for j in range(seg):
            th = 2 * math.pi * j / seg
            x, y = math.cos(th), math.sin(th)
            d = 0.0
            if k == 1.0:
                a = noise.noise(Vector((x * freq / 3.1, y * freq / 3.1, S + (2.0 if v > 0 else 5.0) + v * 0.9)))
                b = noise.noise(Vector((x * freq / 1.5, y * freq / 1.5, S + 9 + v * 1.7)))
                crease = (1 - abs(a) * 2.6) * 0.62 + (1 - abs(b) * 2.6) * 0.38
                d -= pleat * max(0.0, crease) ** 1.5 * (0.10 + 0.90 * w ** 2.2) * (1 - 0.55 * max(0, (w - 0.93) / 0.07))
                d += lump * noise.noise(Vector((x * 2.2, y * 2.2, S + v * 1.2)))
                for s in seam:
                    q = math.atan2(math.sin(th - s), math.cos(th - s)) * rx
                    d -= 0.013 * math.exp(-(q / 0.0065) ** 2) * (1 - w ** 6)
                    d -= 0.006 * math.exp(-(q / 0.030) ** 2) * (0.5 + 0.5 * math.sin(v * 22 + S))
            V.append((c[0] + (rx * rr + d) * x * k, c[1] + (ry * rr + d) * y * k, c[2] + v * h / 2))
    n = len(prof)
    for i in range(n - 1):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            F.append((a, b, b + seg, a + seg))
    F.append(tuple(reversed(range(seg))))
    F.append(tuple((n - 1) * seg + j for j in range(seg)))
    return mesh(name, V, F, material, parent)


def nylon(name, color, light, dark):
    """바스락거리는 패딩 천: 잔 구김과 은은한 윤기."""
    m, n = new_mat(name, color, rough=0.42, spec=0.42, sheen=0.22, sheen_tint=light, sheen_rough=0.35, coat=0.06, coat_rough=0.35)
    if n is None:
        return m
    v = n.coord('Object')
    crk = n.noise(v, 34, 5, 0.62, 0.9)
    big = n.noise(v, 6, 3, 0.5)
    n.to('Base Color', n.ramp(big, [(0.3, dark), (0.52, color), (0.75, light)]))
    rid = n.math('ABSOLUTE', n.math('SUBTRACT', crk, 0.5))
    n.to('Normal', n.bump(n.math('ADD', n.math('MULTIPLY', rid, -1.6), n.math('MULTIPLY', n.noise(v, 190, 3, 0.6), 0.10)), 0.42, 0.010))
    return m


# ───────────── 굽기
def setup_render(res, samples, transparent=False, look='AgX - Medium High Contrast', exposure=0.0, bounces=8):
    sc = scene()
    sc.render.engine = 'CYCLES'
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'
    pr.get_devices()
    for d in pr.devices:
        d.use = d.type == 'OPTIX'
    cy = sc.cycles
    cy.device = 'GPU'
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.012
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    for k, v in (('denoising_use_gpu', True), ('denoising_prefilter', 'ACCURATE'), ('denoising_input_passes', 'RGB_ALBEDO_NORMAL')):
        try:
            setattr(cy, k, v)
        except Exception as e:
            print('DENOISE', k, e)
    cy.max_bounces = bounces
    cy.diffuse_bounces = 4
    cy.glossy_bounces = 4
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.sample_clamp_indirect = 8
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = look
    except Exception as e:
        print('LOOK', e)
    sc.view_settings.exposure = exposure


def lamp(name, kind, energy, color, loc=None, aim=None, size=None, angle=None, size_y=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if size is not None:
        ld.size = size
        if size_y:
            ld.shape = 'RECTANGLE'
            ld.size_y = size_y
    if angle is not None:
        ld.angle = angle
    ob = bpy.data.objects.new(name, ld)
    link(ob)
    if loc:
        ob.location = loc
    if aim is not None:
        d = Vector(aim) - Vector(loc) if loc else Vector(aim)
        ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob


def camera(loc, target, lens, fstop=None, focus=None):
    cd = bpy.data.cameras.new('CAM')
    cam = bpy.data.objects.new('CAM', cd)
    link(cam)
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cd.lens = lens
    cd.sensor_width = 36
    cd.clip_end = 200
    if fstop:
        cd.dof.use_dof = True
        cd.dof.aperture_fstop = fstop
        cd.dof.focus_distance = (Vector(focus or target) - Vector(loc)).length
    scene().camera = cam
    return cam
