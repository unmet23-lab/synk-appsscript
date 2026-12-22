# 명함 세 시안의 실물 사진. render.cjs가 구운 층(잉크, 누름, 유광)을 실제 크기 판에 입혀 찍는다.
#   blender -b --factory-startup -P blender_실물.py -- <면 그림 폴더> <나갈 폴더> <A|B|C> [미리보기=0]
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


def uv_of(x, y): return np.stack([(x + W / 2 + .002) / .094, (y + H / 2 + .002) / .054], -1)


def blur(a, r):
    for ax in (0, 1):
        for _ in range(2):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in (0, 1)], mode='edge'), axis=ax, dtype=np.float64)
            a = ((np.take(c, range(2 * r + 1, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), ax)) / (2 * r + 1)).astype(np.float32)
    return a


def paper(name, m, t, height=None, step=.00008):
    """윗면을 격자로 짠 판. height(그림 크기의 배열, 미터)만큼 내려간다."""
    nx, ny = (int(W / step) + 1, int(H / step) + 1) if height is not None else (2, 2)
    x, y = np.linspace(-W / 2, W / 2, nx), np.linspace(-H / 2, H / 2, ny)
    x, y = np.r_[x[0], x, x[-1]], np.r_[y[0], y, y[-1]]; X, Y = np.meshgrid(x, y); Z = np.zeros_like(X)
    if height is not None:
        h, w = height.shape; u = uv_of(X, Y)
        fx, fy = np.clip(u[..., 0] * w - .5, 0, w - 1.001), np.clip(u[..., 1] * h - .5, 0, h - 1.001)
        ix, iy = fx.astype(int), fy.astype(int); dx, dy = fx - ix, fy - iy
        Z = -(height[iy, ix] * (1 - dx) * (1 - dy) + height[iy, ix + 1] * dx * (1 - dy) + height[iy + 1, ix] * (1 - dx) * dy + height[iy + 1, ix + 1] * dx * dy)
    Z[0], Z[-1], Z[:, 0], Z[:, -1] = -t, -t, -t, -t
    n, k = Z.shape[1], Z.shape[0]; i = np.arange(n * k).reshape(k, n)
    f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1); sm = np.ones(f.shape[:2], bool)
    sm[0], sm[-1], sm[:, 0], sm[:, -1] = False, False, False, False
    o = mesh(name, np.stack([X, Y, Z], -1).reshape(-1, 3), f.reshape(-1, 4), uv_of(X, Y).reshape(-1, 2), sm.ravel(), m)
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
    m = bpy.data.materials.new('glow'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    co, mp, gr = (nt.nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexGradient')); gr.gradient_type = 'QUADRATIC_SPHERE'
    e, mt, out = (nt.nodes.new(k) for k in ('ShaderNodeEmission', 'ShaderNodeMath', 'ShaderNodeOutputMaterial')); mt.operation = 'MULTIPLY'; mt.inputs[1].default_value = 1.5
    mp.inputs['Scale'].default_value = (2.9, 3.6, 1); nt.links.new(co.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], gr.inputs[0]); nt.links.new(gr.outputs['Fac'], mt.inputs[0])
    nt.links.new(mt.outputs[0], e.inputs['Strength']); nt.links.new(e.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=2); o = bpy.context.active_object; o.data.materials.append(m); o.location = GLOW; o.rotation_euler = (-Vector(GLOW)).to_track_quat('Z', 'Y').to_euler()
    o.visible_camera = o.visible_diffuse = o.visible_shadow = False
    camera((0, -.001, 0), .425, 66, 0, focus=(0, 0, 0))

r = S.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = 2400, 1800; r.resolution_percentage = 45 if PREVIEW else 100
S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = {'A': .1, 'B': .15, 'C': .5}[SHOT]
c = S.cycles; c.samples = 64 if PREVIEW else 256; c.use_denoising = True; c.max_bounces = 12; c.transparent_max_bounces = 16
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = d.type == 'OPTIX'
c.device = 'GPU'
r.filepath = os.path.join(OUT, f'{SHOT}{"_p" if PREVIEW else ""}.png'); bpy.ops.render.render(write_still=True); print('끝', r.filepath)
