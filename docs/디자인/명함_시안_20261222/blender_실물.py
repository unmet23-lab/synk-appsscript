# 명함 시안의 실물 사진. render.cjs가 구운 층(잉크, 누름, 유광)을 실제 크기 판에 입혀 찍는다.
#   blender -b --factory-startup -P blender_실물.py -- <면 그림 폴더> <나갈 폴더> <A~O 중 하나> [미리보기=0]
# A의 누름은 범프가 아니라 0.08mm 격자를 실제로 0.12mm 내려 만든다. 벽에 진짜 그늘이 진다.
# B는 0.45mm 반투명 판의 윗면에 자음 잉크, 밑면에 모음 잉크를 따로 붙인다. 겹침과 번짐은 빛이 판을 지나며 생긴다.
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
TEX, OUT, SHOT = sys.argv[sys.argv.index('--') + 1:][:3]
PREVIEW = (sys.argv[sys.argv.index('--') + 1:] + ['0'] * 4)[3] == '1'
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; C = S.collection
W, H = .090, .050
FACE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'site', 'img', 'F10', 'hero.webp')   # L 거울에 비칠 PULSE 모델
GLOW = (-.03, .72, 1.12)   # C 화면에 비치는 빛의 자리


def lin(h):
    v = [int(h.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v) + (1,)


def pix(name):
    im = bpy.data.images.load(os.path.join(TEX, name + '.png')); w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[..., 0]


def img(m, name, data=False):
    t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, name + '.png'), check_existing=True)
    t.interpolation = 'Cubic'
    if data: t.image.colorspace_settings.name = 'Non-Color'
    return t


def mat(name, color='#ffffff', rough=.8, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = lin(color); b.inputs['Roughness'].default_value = rough
    for key, v in k.items(): b.inputs[key.replace('_', ' ')].default_value = v
    return m, m.node_tree, b


def grain(nt, b, layers):
    nrm = None
    co = nt.nodes.new('ShaderNodeTexCoord')
    for scale, strength, dist in layers:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 5
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        p = nt.nodes.new('ShaderNodeBump'); p.inputs['Strength'].default_value = strength; p.inputs['Distance'].default_value = dist
        nt.links.new(n.outputs['Fac'], p.inputs['Height'])
        if nrm: nt.links.new(nrm, p.inputs['Normal'])
        nrm = p.outputs['Normal']
    nt.links.new(nrm, b.inputs['Normal'])


def mesh(name, v, f, uv, smooth, m, parent=None):
    me = bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32))
    me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', smooth)
    l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', uv[f.ravel()].astype(np.float32).ravel())
    me.materials.append(m); me.validate(); o = bpy.data.objects.new(name, me); C.objects.link(o)
    if parent: o.parent = parent
    return o


def uv_of(x, y, w=W, h=H): return np.stack([(x + w / 2 + .002) / (w + .004), (y + h / 2 + .002) / (h + .004)], -1)


def blur(a, r):
    for ax in (0, 1):
        for _ in range(2):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in (0, 1)], mode='edge'), axis=ax, dtype=np.float64)
            a = ((np.take(c, range(2 * r + 1, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), ax)) / (2 * r + 1)).astype(np.float32)
    return a


def paper(name, m, t, height=None, step=.00008, w=W, h=H, part=None, torn=0):
    """윗면을 격자로 짠 판. height(그림 크기의 배열, 미터)만큼 내려간다. part는 (왼쪽, 오른쪽) 자리만 잘라 쓰고 torn은 그 끝(-1 왼쪽, 1 오른쪽)을 뜯긴 이로 만든다."""
    x0, x1 = part or (-w / 2, w / 2); cw, ch = w, h
    nx, ny = (int((x1 - x0) / step) + 1, int(h / step) + 1) if height is not None or torn else (2, 2)
    x, y = np.linspace(x0, x1, nx), np.linspace(-h / 2, h / 2, ny)
    x, y = np.r_[x[0], x, x[-1]], np.r_[y[0], y, y[-1]]; X, Y = np.meshgrid(x, y); Z = np.zeros_like(X)
    if torn:
        yy = Y[:, 0]; tooth = (np.modf(yy / .0012 + 50 + .12 * np.sin(yy * 2100))[0] < .24) * (.00016 + .00006 * np.sin(yy * 5300)) + np.sin(yy * 9100) * .00002
        for c in ((-1, -2) if torn > 0 else (0, 1)): X[:, c] += torn * tooth
    if height is not None:
        h, w = height.shape; u = uv_of(X, Y, cw, ch)
        fx, fy = np.clip(u[..., 0] * w - .5, 0, w - 1.001), np.clip(u[..., 1] * h - .5, 0, h - 1.001)
        ix, iy = fx.astype(int), fy.astype(int); dx, dy = fx - ix, fy - iy
        Z = -(height[iy, ix] * (1 - dx) * (1 - dy) + height[iy, ix + 1] * dx * (1 - dy) + height[iy + 1, ix] * (1 - dx) * dy + height[iy + 1, ix + 1] * dx * dy)
    Z[0], Z[-1], Z[:, 0], Z[:, -1] = -t, -t, -t, -t
    n, k = Z.shape[1], Z.shape[0]; i = np.arange(n * k).reshape(k, n)
    f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1); sm = np.ones(f.shape[:2], bool)
    sm[0], sm[-1], sm[:, 0], sm[:, -1] = False, False, False, False
    o = mesh(name, np.stack([X, Y, Z], -1).reshape(-1, 3), f.reshape(-1, 4), uv_of(X, Y, cw, ch).reshape(-1, 2), sm.ravel(), m)
    return o


def plane(name, z, m, parent, w=W, h=H):
    v = np.array([[-w / 2, -h / 2, z], [w / 2, -h / 2, z], [w / 2, h / 2, z], [-w / 2, h / 2, z]])
    return mesh(name, v, np.array([[0, 1, 2, 3]]), uv_of(v[:, 0], v[:, 1]), np.array([False]), m, parent)


def floor(color, rough=.9, layers=((26, .10, .002), (900, .22, .0002))):
    m, nt, b = mat('floor', color, rough); grain(nt, b, layers)
    bpy.ops.mesh.primitive_plane_add(size=4); o = bpy.context.active_object; o.data.materials.append(m); return o


def sun(az, el, power, angle=1.2, color=(1, .98, .955)):
    d = bpy.data.lights.new('sun', 'SUN'); d.energy = power; d.angle = math.radians(angle); d.color = color
    o = bpy.data.objects.new('sun', d); C.objects.link(o); a, e = math.radians(az), math.radians(el)
    v = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))); o.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()


def area(loc, aim, size, power, color=(1, 1, 1)):
    d = bpy.data.lights.new('area', 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y = size; d.energy = power; d.color = color
    o = bpy.data.objects.new('area', d); C.objects.link(o); o.location = loc; o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o


def sky(v, color=(.94, .97, 1)):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
    b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs[0].default_value = (*color, 1); b.inputs[1].default_value = v


def camera(aim, dist, el, az, lens=90, f=16, focus=None):
    d = bpy.data.cameras.new('cam'); d.lens = lens; o = bpy.data.objects.new('cam', d); C.objects.link(o); S.camera = o
    a, e, aim = math.radians(az), math.radians(el), Vector(aim)
    o.location = aim + dist * Vector((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
    o.rotation_euler = (aim - o.location).to_track_quat('-Z', 'Y').to_euler()
    d.dof.use_dof = True; d.dof.aperture_fstop = f; d.dof.focus_distance = (Vector(focus or aim) - o.location).length


def window(az, el, cx, cy, w, h, rot, t=.5):
    """해와 바닥 사이에 네모난 창을 낸 가림판을 둔다. 바닥에 w×h 크기의 빛이 떨어진다."""
    a, e = math.radians(az), math.radians(el); d = Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * t
    c, n = math.cos(math.radians(rot)), math.sin(math.radians(rot)); L = 3; m, _, _ = mat('flag', '#000000', 1)
    for x0, x1, y0, y1 in ((-L, -w / 2, -L, L), (w / 2, L, -L, L), (-w / 2, w / 2, h / 2, L), (-w / 2, w / 2, -L, -h / 2)):
        v = np.array([[cx + x * c - y * n + d.x, cy + x * n + y * c + d.y, d.z] for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
        o = mesh('flag', v, np.array([[0, 1, 2, 3]]), v[:, :2], np.array([False]), m); o.visible_camera = False; o.visible_glossy = False; o.visible_diffuse = False


def glow(loc, power, scale, base=0):
    m = bpy.data.materials.new('glow'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    co, mp, gr = (nt.nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexGradient')); gr.gradient_type = 'QUADRATIC_SPHERE'
    e, mt, out = (nt.nodes.new(k) for k in ('ShaderNodeEmission', 'ShaderNodeMath', 'ShaderNodeOutputMaterial')); mt.operation = 'MULTIPLY_ADD'; mt.inputs[1].default_value = power; mt.inputs[2].default_value = base
    mp.inputs['Scale'].default_value = scale; nt.links.new(co.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], gr.inputs[0]); nt.links.new(gr.outputs['Fac'], mt.inputs[0])
    nt.links.new(mt.outputs[0], e.inputs['Strength']); nt.links.new(e.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=2); o = bpy.context.active_object; o.data.materials.append(m); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('Z', 'Y').to_euler()
    o.visible_camera = o.visible_diffuse = o.visible_shadow = False


def flat(face, rough=.85, spec=.22, layers=((260, .16, .00012), (900, .30, .00006), (2600, .28, .00004)), look='proof'):
    """평면 그림을 그대로 종이에 인쇄한 재질"""
    m, nt, b = mat(face, rough=rough, Specular_IOR_Level=spec); t = img(m, f'{face}-{look}'); nt.links.new(t.outputs['Color'], b.inputs['Base Color']); grain(nt, b, layers); return m, nt, b


def leaf(face, side, u0, sgn, foil=0):
    """문짝 한 면(50×90mm). 접는 선이 x=0에 있고 z가 위다. u0에서 sgn 쪽으로 그림을 읽고 side(-1 앞, 1 뒤)를 본다."""
    m, nt, b = flat(face, .86, .18, ((420, .30, .0002), (1400, .42, .00008))); h = None
    if foil:
        k = img(m, face + '-foil', True); nt.links.new(k.outputs['Color'], b.inputs['Metallic']); r = nt.nodes.new('ShaderNodeMapRange'); r.inputs[3].default_value, r.inputs[4].default_value = .8, .24
        nt.links.new(k.outputs['Color'], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Roughness']); h = blur(pix(face + '-foil'), 3)
    n, k = (421, 751) if foil else (2, 2); X, Z = np.meshgrid(np.linspace(0, .05, n), np.linspace(0, .09, k)); U, V = (.052 + sgn * X) / .104, (Z + .002) / .094
    D = np.zeros_like(X) if h is None else h[np.clip((V * h.shape[0]).astype(int), 0, h.shape[0] - 1), np.clip((U * h.shape[1]).astype(int), 0, h.shape[1] - 1)] * .00012
    i = np.arange(n * k).reshape(k, n); f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return mesh(face, np.stack([X, side * (.00025 + D), Z], -1).reshape(-1, 3), f if side < 0 else f[:, ::-1], np.stack([U, V], -1).reshape(-1, 2), np.ones(len(f), bool), m)


def cyclorama(color, front=-2):
    """바닥이 둥글게 말려 벽이 되는 배경. front는 바닥이 끝나는 앞쪽 자리"""
    m, nt, b = mat('wall', color, .92); grain(nt, b, ((26, .10, .002), (900, .22, .0002)))
    a = np.linspace(0, math.pi / 2, 24); py, pz = np.r_[front, .16 + .25 * np.sin(a), .41], np.r_[0, .25 - .25 * np.cos(a), 2]; k = len(py)
    v = np.array([(x, py[i], pz[i]) for i in range(k) for x in (-2, 2)]); mesh('wall', v, np.array([[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(k - 1)]), v[:, :2], np.ones(k - 1, bool), m)


def door(x, y, turn, open_):
    """받침 장은 서 있고 앞장이 open_도만큼 열린 문"""
    for o, a in ((leaf('H-in', -1, 0, 1), 0), (leaf('H-out', 1, 0, -1), 0), (leaf('H-out', -1, 0, 1, 1), -open_), (leaf('H-in', 1, 0, -1, 1), -open_)):
        o.location = (x, y, 0); o.rotation_euler = (0, 0, math.radians(turn + a))
    for a in (0, -open_):   # 종이 두께
        v = np.array([(p, q, r) for r in (0, .09) for p, q in ((0, -.00024), (.05, -.00024), (.05, .00024), (0, .00024))]); o = mesh('core', v, np.array([[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]), v[:, :2], np.zeros(5, bool), mat('core', '#e9ebe8', .9)[0])
        o.location = (x, y, 0); o.rotation_euler = (0, 0, math.radians(turn + a))


def cutout(name, face, m, t, height=None, step=.00008):
    """face-cut 그림의 흰 자리만 남긴 판. 가장자리 점을 윤곽선 위로 옮겨 매끈하게 오린다."""
    a = blur(pix(face + '-cut'), 4); h, w = a.shape; gy, gx = np.gradient(a); px = .094 / w
    x, y = np.arange(-.047, .047, step), np.arange(-.027, .027, step); X, Y = np.meshgrid(x, y)
    def at(g, X, Y): return g[np.clip(((Y + .027) / px).astype(int), 0, h - 1), np.clip(((X + .047) / px).astype(int), 0, w - 1)]
    inn = at(a, X, Y) > .5; f = inn[:-1, :-1] & inn[:-1, 1:] & inn[1:, 1:] & inn[1:, :-1]
    n = X.shape[1]; i = np.arange(X.size).reshape(X.shape); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1)[f]
    e = np.concatenate([q[:, [k, (k + 1) % 4]] for k in range(4)]); key = e[:, 0].astype(np.int64) * X.size + e[:, 1]; rev = e[:, 1].astype(np.int64) * X.size + e[:, 0]
    rim = e[~np.isin(key, rev)]; vs = np.unique(rim); P = np.stack([X.ravel(), Y.ravel()], -1).astype(np.float64)
    for _ in range(12):   # 가장자리 점을 밝기 0.5 선으로 끌어온다
        d, u, v = (at(g, P[vs, 0], P[vs, 1]) for g in (a, gx, gy)); s = np.clip((.5 - d) / np.maximum(u * u + v * v, 1e-6), -3, 3) * .6; P[vs, 0] += s * u * px; P[vs, 1] += s * v * px
    nb = {}
    for p0, p1 in rim: nb.setdefault(p0, []).append(p1); nb.setdefault(p1, []).append(p0)
    ix = np.array([nb[k][:2] for k in vs])
    for _ in range(6): P[vs] = .5 * P[vs] + .25 * (P[ix[:, 0]] + P[ix[:, 1]])
    Z = np.zeros(len(P)) if height is None else -height[np.clip(((P[:, 1] + .027) / px).astype(int), 0, h - 1), np.clip(((P[:, 0] + .047) / px).astype(int), 0, w - 1)]
    V = np.c_[P, Z]; N = len(V); top = V[rim.ravel()].copy(); top[:, 2] = 0; bot = top.copy(); bot[:, 2] = -t
    ids = {k: j for j, k in enumerate(vs)}; r0 = np.array([ids[k] for k in rim[:, 0]]); r1 = np.array([ids[k] for k in rim[:, 1]])
    T0, T1 = np.c_[P[vs], np.zeros(len(vs))], np.c_[P[vs], np.full(len(vs), -t)]; V = np.r_[V, T0, T1]; k = len(vs)
    wall = np.stack([N + r1, N + r0, N + k + r0, N + k + r1], -1); F = np.r_[q, wall]
    return mesh(name, V, F, np.stack([(V[:, 0] + .047) / .094, (V[:, 1] + .027) / .054], -1), np.ones(len(F), bool), m)


def inked(name, paper_, layers, rough=.88, spec=.2, g=((260, .16, .00012), (900, .34, .00006), (2600, .30, .00004)), press=(1, .8)):
    """종이 색 위에 (층 그림, 잉크 색, 얼룩 0~1)을 차례로 얹는다"""
    m, nt, b = mat(name, paper_, rough, Specular_IOR_Level=spec); last = None
    for look, color, mottle in layers:
        t = img(m, look, True); f = t.outputs['Color']
        if mottle:   # 고무 도장은 덜 묻은 자리가 있다
            co = nt.nodes.new('ShaderNodeTexCoord'); ns = nt.nodes.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 330; ns.inputs['Detail'].default_value = 9; ns.inputs['Roughness'].default_value = .78
            rp = nt.nodes.new('ShaderNodeMapRange'); rp.inputs[1].default_value, rp.inputs[2].default_value, rp.inputs[3].default_value, rp.inputs[4].default_value = .33, .47, 1 - mottle, 1
            mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; nt.links.new(co.outputs['Object'], ns.inputs['Vector']); nt.links.new(ns.outputs['Fac'], rp.inputs[0]); nt.links.new(rp.outputs[0], mu.inputs[0]); nt.links.new(f, mu.inputs[1]); f = mu.outputs[0]
            sp, sl, m2 = nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeMapRange'), nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; sl.inputs[1].default_value, sl.inputs[2].default_value, sl.inputs[3].default_value, sl.inputs[4].default_value = -.012, .012, *press
            nt.links.new(co.outputs['Object'], sp.inputs[0]); nt.links.new(sp.outputs['Y'], sl.inputs[0]); nt.links.new(sl.outputs[0], m2.inputs[0]); nt.links.new(f, m2.inputs[1]); f = m2.outputs[0]
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = lin(paper_); mx.inputs[7].default_value = lin(color); nt.links.new(f, mx.inputs[0])
        if last: nt.links.new(last, mx.inputs[6])
        last = mx.outputs[2]
    if last: nt.links.new(last, b.inputs['Base Color'])
    grain(nt, b, g); return m


def place(o, x, y, z, rz, rx=0): o.location = (x, y, z); o.rotation_euler = (math.radians(rx), 0, math.radians(rz))


if SHOT == 'A':
    T = .0009; floor('#a4a4a2', .93, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def cotton(face):
        m, nt, b = mat(face, rough=.88, Specular_IOR_Level=.25)
        t = img(m, face + '-ink'); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        grain(nt, b, ((260, .16, .00012), (900, .34, .00006), (2600, .30, .00004)))
        h = blur(pix(face + '-press'), 3) * .00012 + blur(1 - pix(face + '-ink'), 2) * .00006
        return paper(face, m, T, h)
    place(cotton('A-front'), -.012, .0285, T, 7); place(cotton('A-back'), .012, -.0315, T, 7)
    sun(158, 24, 4.0, 3.2); window(158, 24, .004, -.006, .27, .158, 24); sky(.34); camera((0, -.001, 0), .425, 68, 0, focus=(0, 0, 0))
elif SHOT == 'B':
    floor('#d2d2d0', .9)
    T = .00045
    def shadow_tint(nt, b, color, mask=None):
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); lp = nt.nodes.new('ShaderNodeLightPath')
        tr = nt.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = color; mx = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(lp.outputs['Is Shadow Ray'], mx.inputs[0]); nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2])
        last = mx
        if mask:
            clear = nt.nodes.new('ShaderNodeBsdfTransparent'); last = nt.nodes.new('ShaderNodeMixShader')
            nt.links.new(mask.outputs['Color'], last.inputs[0]); nt.links.new(mx.outputs[0], last.inputs[1]); nt.links.new(clear.outputs[0], last.inputs[2])
        nt.links.new(last.outputs[0], out.inputs['Surface'])
    pm, pn, pb = mat('pp', '#f4f8f8', .42, IOR=1.46, Transmission_Weight=.86); shadow_tint(pn, pb, (.80, .82, .82, 1))
    km, kn, kb = mat('black', '#050505', .6, Specular_IOR_Level=.15); shadow_tint(kn, kb, (.02, .02, .02, 1), img(km, 'B-front-con', True))
    ym, yn, yb = mat('yellow', '#ffd426', .5, Transmission_Weight=.30); shadow_tint(yn, yb, (1.0, .74, .06, 1), img(ym, 'B-front-vow', True))
    def pp(name):
        o = paper(name, pm, T); plane(name + 'u', -T, pm, o); plane(name + 'k', .000004, km, o); plane(name + 'y', -T - .000004, ym, o); return o
    # 앞면 카드는 낮은 받침에 세워 뒤에서 드는 햇빛이 지나가게 하고, 뒷면 카드는 옆에 돌려 세운다
    place(pp('B1'), -.022, 0, .0265, 6, 80); place(pp('B2'), .070, .050, .0265, 156, 80)
    sm, sn, sb = mat('stand', '#8f8f8d', .8)
    for x, y, r in ((-.022, 0, 6), (.070, .050, -24)):
        bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.active_object; o.scale = (.058, .011, .0042); o.location = (x, y + .0, .0021); o.rotation_euler.z = math.radians(r)
        v = o.modifiers.new('b', 'BEVEL'); v.width = .0005; v.segments = 3; o.data.materials.append(sm)
    sun(66, 36, 4.0, .6); sky(.30); camera((.017, .004, .018), .505, 27, -4, f=20, focus=(-.022, 0, .026))
elif SHOT == 'C':
    floor('#6c6c6c', .9, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    T = .0008
    def black(face):
        m, nt, b = mat(face, '#0b0b0b', .7, Specular_IOR_Level=.12)
        f = img(m, face + '-foil', True); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = lin('#0b0b0b'); mx.inputs[7].default_value = lin('#ffffff')
        nt.links.new(f.outputs['Color'], mx.inputs[0]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        if face == 'C-front':   # 화면 자리만 투명 유광
            g = img(m, 'C-front-gloss', True); nt.links.new(g.outputs['Color'], b.inputs['Coat Weight']); b.inputs['Coat Roughness'].default_value = .035
        grain(nt, b, ((900, .10, .00005), (2600, .22, .00004)))
        return paper(face, m, T)
    place(black('C-front'), -.012, .0285, T, 7); place(black('C-back'), .012, -.0315, T, 7)
    sun(152, 30, 3.4, .8); window(152, 30, -.012, .002, .25, .135, 16); sky(.10)
    # 유광 화면에만 비치는 둥근 빛. 가장자리 없이 스러져 화면이 스스로 밝은 것처럼 보인다
    glow(GLOW, 1.5, (2.9, 3.6, 1))
    camera((0, -.001, 0), .425, 66, 0, focus=(0, 0, 0))

elif SHOT == 'D':   # 흰 종이에 화면을 0.35mm 눌러 낸다. 뒷면은 같은 자리가 올라온다
    T = .0012; floor('#b9b8b4', .93, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def pressed(face, d):
        m, nt, b = mat(face, rough=.9, Specular_IOR_Level=.22)
        t = img(m, face + '-ink'); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        grain(nt, b, ((260, .18, .00012), (900, .36, .00006), (2600, .30, .00004)))
        return paper(face, m, T, blur(pix(face + '-press'), 2) * d + blur(1 - pix(face + '-ink'), 2) * .00004)
    place(pressed('D-front', .00038), -.010, .030, T, -6); place(pressed('D-back', -.00030), .012, -.032, T, -6)
    sun(142, 21, 4.2, 1.6); window(142, 21, .0, .0, .30, .17, 14); sky(.32); camera((0, -.001, 0), .43, 62, 0, focus=(0, 0, 0))
elif SHOT == 'E':   # 앞면 넷은 모두 다른 장면, 뒷면은 하나
    T = .0006; floor('#a3a29e', .92, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def photo(face):
        m, nt, b = mat(face, rough=.55, Specular_IOR_Level=.3); t = img(m, face + '-proof'); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        grain(nt, b, ((2600, .10, .00003),)); return paper(face, m, T)
    a = math.radians(-9); ca, sa = math.cos(a), math.sin(a)
    for face, x, y in (('E-1', -.0475, .0545), ('E-2', .0475, .0545), ('E-3', -.0475, 0), ('E-4', .0475, 0), ('E-back', 0, -.0545)):
        place(photo(face), x * ca - y * sa, x * sa + y * ca, T, -9)
    sun(128, 42, 2.9, 1.0); sky(.42); camera((0, .0, 0), .60, 74, 0, focus=(0, 0, 0))
elif SHOT == 'F':   # 검정 종이에 투명 유광 글자. 낮은 자리에서 봐야 빛이 글자에만 걸린다
    T = .0009; floor('#4b4b4b', .9, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def clear(face):
        m, nt, b = mat(face, '#0b0b0b', .75, Specular_IOR_Level=.10)
        f = img(m, face + '-foil', True); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = lin('#0b0b0b'); mx.inputs[7].default_value = lin('#ffffff')
        nt.links.new(f.outputs['Color'], mx.inputs[0]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        g = img(m, face + '-gloss', True); nt.links.new(g.outputs['Color'], b.inputs['Coat Weight']); b.inputs['Coat Roughness'].default_value = .05; b.inputs['Coat IOR'].default_value = 1.6
        grain(nt, b, ((900, .10, .00005), (2600, .22, .00004))); return paper(face, m, T, -blur(pix(face + '-gloss'), 2) * .00005)
    place(clear('F-front'), -.012, .032, T, 8); place(clear('F-back'), .012, -.034, T, 8)
    glow((.09, .92, 1.10), 5.0, (1.75, 3.2, 1)); sun(150, 32, 2.6, 1); window(150, 32, 0, 0, .27, .15, 16); sky(.10); camera((0, .001, 0), .43, 50, 0, focus=(0, 0, 0))
elif SHOT == 'G':   # 회색 판지에 검정 잉크 활판
    T = .0012; floor('#efeeea', .92, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def board(face):
        m, nt, b = mat(face, rough=.92, Specular_IOR_Level=.2)
        t = img(m, face + '-ink', True); nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1500; nz.inputs['Detail'].default_value = 8; nz.inputs['Roughness'].default_value = .7
        co = nt.nodes.new('ShaderNodeTexCoord'); mpn = nt.nodes.new('ShaderNodeMapping'); mpn.inputs['Scale'].default_value = (1, 1.3, 1); nt.links.new(co.outputs['Object'], mpn.inputs[0]); nt.links.new(mpn.outputs[0], nz.inputs['Vector'])
        rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = .32, .66; rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = lin('#b3b3b0'), lin('#c6c6c3')
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = lin('#101010')
        nt.links.new(nz.outputs['Fac'], rp.inputs[0]); nt.links.new(t.outputs['Color'], mx.inputs[0]); nt.links.new(rp.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        grain(nt, b, ((260, .22, .00014), (900, .36, .00007), (2600, .30, .00004))); return paper(face, m, T, blur(1 - pix(face + '-ink'), 2) * .00009)
    place(board('G-front'), -.016, .030, T, -7); place(board('G-back'), .016, -.032, T, -7)
    sun(148, 27, 3.6, .8); window(148, 27, .01, -.004, .29, .17, 20); sky(.36); camera((0, -.001, 0), .43, 66, 0, focus=(0, 0, 0))
elif SHOT == 'H':   # 문처럼 서는 접지 명함. 하나는 살짝, 하나는 활짝 열려 있다
    cyclorama('#d0a598')
    door(-.086, .004, 4, 16); door(.034, .012, -6, 118)
    sun(-118, 50, 2.5, 4); sky(.36, (1, .98, .95)); camera((.002, 0, .042), .50, 13, 4, 85, f=22, focus=(0, -.01, .045))
elif SHOT == 'I':   # 원고지
    T = .0007; floor('#9fa3a3', .93, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def sheet(face): return paper(face, flat(face, .9, .18)[0], T, blur(1 - pix(face + '-ink'), 2) * .00005)
    place(sheet('I-front'), -.010, .030, T, 5); place(sheet('I-back'), .012, -.031, T, 5)
    sun(140, 30, 3.5, 1.2); window(140, 30, .0, .0, .29, .165, 20); sky(.36); camera((0, -.001, 0), .42, 70, 0, focus=(0, 0, 0))
elif SHOT == 'J':   # 스물네 장 가운데 여덟 장과 뒷면
    T = .0006; floor('#2b2b2b', .9, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    a = math.radians(-6); ca, sa = math.cos(a), math.sin(a)
    # 옆으로 어긋나게 겹쳐 「호」만 줄지어 보인다. 아래 왼쪽은 스물네 장 한 벌, 오른쪽은 뒷면
    def one(face, x, y, z, r=0): place(paper(face, flat(face, .6, .28, ((260, .10, .0001), (2600, .10, .00003)))[0], T), x * ca - y * sa, x * sa + y * ca, z, -6 + r)
    for row, names in enumerate((('J-01', 'J-05', 'J-06', 'J-08'), ('J-12', 'J-18', 'J-20', 'J-24'))):
        for i, face in enumerate(names): one(face, -.0485 + i * .0318, .058 - row * .056, T * (4 - i))
    for i in range(24): one('J-01' if i == 23 else 'J-24', .0469 + .00012 * math.sin(i * 2.3), -.055 + .00012 * math.cos(i * 3.1), T * (i + 1), .08 * math.sin(i * 1.7))
    one('J-back', -.0495, -.054, T)
    sun(130, 46, 2.8, 2.2); sky(.36); camera((0, .001, 0), .74, 70, 0, f=22, focus=(0, 0, 0))
elif SHOT == 'K':   # 오른쪽 조각을 뗀 것과 안 뗀 것
    T = .0007; floor('#e4e3df', .92, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    def tick(face, look='proof', **k): return paper(face, flat(face, .88, .2, look=look)[0], T, blur(1 - pix(face + '-ink'), 2) * .00006, **k)
    place(tick('K-front', 'torn', part=(-.045, .017), torn=1), -.017, .030, T, 6); place(tick('K-front', 'torn', part=(.017, .045), torn=-1), -.008, .029, T + .0004, -5)
    place(tick('K-back'), .010, -.032, T, 6)
    sun(146, 30, 3.5, .9); window(146, 30, .0, .0, .30, .17, 18); sky(.38); camera((0, -.001, 0), .43, 66, 0, focus=(0, 0, 0))
elif SHOT == 'L':   # 거울 종이를 탁자에 세운다. 앞에 앉은 사람과 탁자, 눕힌 뒷면이 함께 비친다
    T = .0008; LEAN = 7
    cyclorama('#7d2327', -.235)
    m, nt, b = mat('mirror', rough=.7, Specular_IOR_Level=.15); t = img(m, 'L-front-foil', True); pr = img(m, 'L-front-proof')   # 검정 종이 위쪽에만 거울 박을 붙인다
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[7].default_value = lin('#eef1f3'); nt.links.new(t.outputs['Color'], mx.inputs[0]); nt.links.new(pr.outputs['Color'], mx.inputs[6]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    nt.links.new(t.outputs['Color'], b.inputs['Metallic']); rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs[3].default_value, rr.inputs[4].default_value = .7, .012; nt.links.new(t.outputs['Color'], rr.inputs[0]); nt.links.new(rr.outputs[0], b.inputs['Roughness'])
    grain(nt, b, ((16, .03, .001),))
    def stand(o, x, y, rz): place(o, x, y + .045 * math.sin(math.radians(LEAN)), .045 * math.cos(math.radians(LEAN)) + .0004, rz, 90 - LEAN)
    stand(paper('L-front', m, T, w=.05, h=.09), -.036, .02, 0); back = flat('L-back', .7, .15)[0]
    stand(paper('L-back', back, T, w=.05, h=.09), .036, .02, 0); place(paper('L-back2', back, T, w=.05, h=.09), -.044, -.118, T, 6)
    fm = bpy.data.materials.new('face'); fm.use_nodes = True; fn = fm.node_tree; fn.nodes.clear(); fi = fn.nodes.new('ShaderNodeTexImage'); fi.image = bpy.data.images.load(FACE); em = fn.nodes.new('ShaderNodeEmission'); em.inputs[1].default_value = .8; ou = fn.nodes.new('ShaderNodeOutputMaterial')
    co, gr, mp, rp, tp, ms = (fn.nodes.new('ShaderNode' + k) for k in ('TexCoord', 'TexGradient', 'Mapping', 'MapRange', 'BsdfTransparent', 'MixShader')); gr.gradient_type = 'SPHERICAL'; mp.inputs['Location'].default_value = (-1, -.92, 0); mp.inputs['Scale'].default_value = (2, 1.84, 1); rp.inputs[1].default_value, rp.inputs[2].default_value = -1, -.9
    fn.links.new(co.outputs['UV'], mp.inputs[0]); fn.links.new(mp.outputs[0], gr.inputs[0]); fn.links.new(gr.outputs['Fac'], rp.inputs[0]); fn.links.new(rp.outputs[0], ms.inputs[0]); fn.links.new(tp.outputs[0], ms.inputs[1]); fn.links.new(em.outputs[0], ms.inputs[2])   # 가장자리는 하늘로 스러진다
    fn.links.new(fi.outputs[0], em.inputs[0]); fn.links.new(ms.outputs[0], ou.inputs[0])
    hw, hh, px, py, pz = .0465, .062, -.059, -.34, .017
    o = mesh('you', np.array([[px - hw, py, pz - hh], [px + hw, py, pz - hh], [px + hw, py, pz + hh], [px - hw, py, pz + hh]]), np.array([[0, 1, 2, 3]]), np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float), np.array([False]), fm)
    o.visible_camera = o.visible_diffuse = o.visible_shadow = False
    sun(-50, 56, 2.8, 4); sky(.42); camera((.0, .004, .040), .48, 25, 0, 85, f=30, focus=(0, .02, .05)); S.camera.data.shift_y = .06

elif SHOT == 'M':   # 투명 카드(86x54, 둥근 모서리) 두 판을 밝은 책상에 눕힌다. 왼쪽은 자막만(흰 잉크), 오른쪽은 검은 띠. 인쇄파일.py가 PDF에서 뽑은 판을 쓴다
    w, h, T = .086, .054, .0003; floor('#d9d7d1', .75, ((30, .06, .001), (900, .16, .0001)))
    # 0.3mm 판은 굴절이 안 보인다. 빛은 95%씩 지나가고 겉만 살짝 비치는 막으로 둔다
    cm = bpy.data.materials.new('pet'); cm.use_nodes = True; nt = cm.node_tree; nt.nodes.clear()
    tr, gl, mx, out = (nt.nodes.new(k) for k in ('ShaderNodeBsdfTransparent', 'ShaderNodeBsdfGlossy', 'ShaderNodeMixShader', 'ShaderNodeOutputMaterial'))
    mx.inputs[0].default_value = .035; tr.inputs[0].default_value = (.975, .98, .978, 1); gl.inputs['Roughness'].default_value = .03
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(gl.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs['Surface'])
    def ink(name, color):
        im, it, ib = mat(name, color, .55); t = img(im, name, True); tr = it.nodes.new('ShaderNodeBsdfTransparent'); mx = it.nodes.new('ShaderNodeMixShader')
        it.links.new(t.outputs['Color'], mx.inputs[0]); it.links.new(ib.outputs[0], mx.inputs[1]); it.links.new(tr.outputs[0], mx.inputs[2]); it.links.new(mx.outputs[0], next(n for n in it.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface']); return im
    # 잉크 면도 카드 모양대로 자른다
    def card(kind, x, y, z, rz):
        a = [(sx * (w / 2 - .003) + .003 * math.cos(math.radians(d)), sy * (h / 2 - .003) + .003 * math.sin(math.radians(d))) for sx, sy, d0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for d in np.linspace(d0, d0 + 90, 13)]
        me = bpy.data.meshes.new('card'); n = len(a); me.from_pydata([(*q, 0) for q in a] + [(*q, -T) for q in a], [], [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [[i, i + n, (i + 1) % n + n, (i + 1) % n] for i in range(n)])
        me.materials.append(cm); o = bpy.data.objects.new('card', me); C.objects.link(o)
        for i, (layer, color) in enumerate((('ink', '#0c0c0d'), ('white', '#f4f4f1'))):
            if not os.path.exists(os.path.join(TEX, f'M-{kind}-{layer}.png')): continue
            q = bpy.data.meshes.new(layer); q.from_pydata([(*v, -T - .00001 * (i + 1)) for v in a], [], [list(range(n))]); l = q.uv_layers.new(); u = uv_of(np.array(a)[:, 0], np.array(a)[:, 1], w, h)
            for k in q.loops: l.data[k.index].uv = u[k.vertex_index]
            q.materials.append(ink(f'M-{kind}-{layer}', color)); j = bpy.data.objects.new(layer, q); C.objects.link(j); j.parent = o
        place(o, x, y, z + T + .0003, rz)
    card('card', -.049, .012, 0, 5); card('bar', .049, -.012, 0, 5)
    sun(140, 38, 2.0, 1.6); area((-.5, .5, .7), (0, 0, 0), (.5, .5), 3); sky(.30); camera((.002, 0, 0), .54, 66, 0, focus=(0, 0, 0))
elif SHOT == 'N':   # 이름 모양으로 오린 두꺼운 파란 종이. 한 벌 쌓은 것과 앞뒤 한 장씩
    T = .0011; floor('#dcdbd7', .92, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    BLUE, G = '#2746d2', ((420, .55, .00025), (1300, .55, .00012), (3200, .4, .00005)); fm = inked('nf', BLUE, (('N-front-press', '#12258f', 0), ('N-front-ink', '#ffffff', 0)), .97, .08, G); bm, sm = inked('nb', BLUE, (('N-back-ink', '#ffffff', 0),), .97, .08, G), inked('ns', BLUE, (), .97, .08, G)
    top = cutout('nfront', 'N-front', fm, T, blur(pix('N-front-press'), 3) * .00042); body = cutout('nbody', 'N-front', sm, T); back = cutout('nback', 'N-back', bm, T)
    def put(o, x, y, z, rz): place(o, x, y, z, rz); return o
    def copy(o): c = o.copy(); C.objects.link(c); return c
    for i in range(17): put(copy(body), -.004 + .00016 * math.sin(i * 2.3), .034 + .00016 * math.cos(i * 3.1), (T + .00004) * (i + 1), 14 + .16 * math.sin(i * 1.7))
    put(copy(top), -.004, .034, (T + .00004) * 18, 14); put(back, .046, -.031, T, -9); body.hide_render = True; put(top, -.046, -.036, T, 9)
    sun(150, 33, 3.5, 1.4); sky(.40); camera((0, -.002, .006), .50, 50, 0, 90, f=22, focus=(0, 0, .012))
elif SHOT == 'O':   # 날짜마다 다른 앞면과 뒷면, 날짜를 찍는 고무 도장
    T = .0007; floor('#c9c6bf', .92, ((14, .12, .004), (420, .30, .0004), (2600, .25, .0001)))
    PINK, RED = '#f2b9c5', '#d3261b'
    def dated(f, press): return paper(f, inked(f, PINK, ((f + '-stamp', RED, .45), (f + '-ink', '#17100f', 0)), press=press), T)
    place(dated('O-1', (1, .84)), -.034, .034, T * 2, 6); place(dated('O-2', (.8, 1)), .060, .038, T, 6); place(paper('O-back', flat('O-back', .88, .2)[0], T), -.030, -.030, T, 6)
    # 숫자를 한 칸씩 갈아 끼우는 고무 도장. 글자가 거꾸로 솟아 있고 붉은 잉크가 묻어 있다
    rm = inked('rubber', '#8c4a42', (('O-plate-stamp', '#b3221a', .35), ('O-plate-ink', '#1c0c0a', 0)), .85, .12, ((420, .35, .0001), (1800, .35, .00005)))
    o = paper('rubber', rm, .002, blur(pix('O-plate-ink'), 2) * .0012 - blur(pix('O-plate-stamp'), 3) * .0018, part=(-.043, .043)); o.scale = (-1, .62, 1); place(o, .068, -.030, .0145, 12)
    wm, wn, wb = mat('block', '#c79a68', .62); co, mp, nz, rp = (wn.nodes.new('ShaderNode' + k) for k in ('TexCoord', 'Mapping', 'TexNoise', 'ValToRGB')); mp.inputs['Scale'].default_value = (2.2, 26, 26); nz.inputs['Scale'].default_value = 2.2; nz.inputs['Detail'].default_value = 8
    rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = .3, .72; rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = lin('#a87a4b'), lin('#d9b384'); wn.links.new(co.outputs['Object'], mp.inputs[0]); wn.links.new(mp.outputs[0], nz.inputs['Vector']); wn.links.new(nz.outputs['Fac'], rp.inputs[0]); wn.links.new(rp.outputs[0], wb.inputs['Base Color'])
    bpy.ops.mesh.primitive_cube_add(size=1); d = bpy.context.active_object; d.scale = (.090, .035, .0125); place(d, .068, -.030, .00625, 12); v = d.modifiers.new('b', 'BEVEL'); v.width = .0012; v.segments = 4; d.data.materials.append(wm)
    sun(146, 34, 3.4, 1.0); sky(.38); camera((.014, -.001, 0), .57, 66, 0, focus=(0, 0, 0))

r = S.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = 2400, 1800; r.resolution_percentage = 45 if PREVIEW else 100
S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = {'A': .1, 'B': .15, 'C': .5, 'D': .05, 'E': .25, 'F': .5, 'G': -.05, 'H': .05, 'I': .12, 'J': .02, 'K': 0, 'L': .1, 'M': .16, 'N': 0, 'O': 0}[SHOT]
c = S.cycles; c.samples = 64 if PREVIEW else 256; c.use_denoising = True; c.max_bounces = 12; c.transparent_max_bounces = 16
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = d.type == 'OPTIX'
c.device = 'GPU'
r.filepath = os.path.join(OUT, f'{SHOT}{"_p" if PREVIEW else ""}.png'); bpy.ops.render.render(write_still=True); print('끝', r.filepath)
