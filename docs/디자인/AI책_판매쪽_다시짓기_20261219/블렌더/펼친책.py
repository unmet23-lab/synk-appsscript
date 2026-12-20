# 판매 쪽 첫 화면 사진: 밝은 석회석 위에 산호색 표지의 책과, 52쪽과 53쪽이 펼쳐진 같은 책(2026-12-19).
#   blender -b --factory-startup -P 펼친책.py -- <그림 폴더> <나갈 파일.png> <wide|tall> [가로 픽셀] [샘플] [태블릿 화면.png]
# 끝에 태블릿 화면 그림(주간글찍기.cjs가 찍은 것)을 주면 펼친 책 대신 이번 주 글이 켜진 태블릿을 놓는다(2026-12-20, 매주 새 글 1년 시안).
# 그림 폴더에는 cover.png, left.png(52쪽), right.png(53쪽)가 있어야 한다. 모두 보관함의 PDF에서 뽑는다(저장소에 두지 않는다).
import bpy, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
TEX, OUT, SHAPE = argv[0], argv[1], argv[2]
W_PX = int(argv[3]) if len(argv) > 3 else 1440
SPP = int(argv[4]) if len(argv) > 4 else 96
SCREEN = argv[5] if len(argv) > 5 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
W, H = 0.176, 0.250      # B5
INK_CORAL = '#F4705C'


def lin(hexs):
    h = hexs.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v) + (1.0,)


def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(name, color, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = bsdf(m)
    b.inputs['Base Color'].default_value = lin(color); b.inputs['Roughness'].default_value = rough
    return m


def noise_bump(m, scale, strength, dist, detail=8.0):
    nt = m.node_tree; co = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
    nt.links.new(co.outputs['Object'], n.inputs['Vector'])
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = strength; bp.inputs['Distance'].default_value = dist
    nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], bsdf(m).inputs['Normal'])
    return n


def picture(name, file, rough, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = bsdf(m)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, file)); t.interpolation = 'Cubic'; t.extension = 'EXTEND'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.4
    return m


def edge_mat():
    """종이 옆면: 높이 방향의 가는 줄."""
    m = mat('edge', '#EDE8DF', 0.95); nt = m.node_tree
    co = nt.nodes.new('ShaderNodeTexCoord'); w = nt.nodes.new('ShaderNodeTexWave'); w.bands_direction = 'Z'
    w.inputs['Scale'].default_value = 900.0; w.inputs['Distortion'].default_value = 1.5; w.inputs['Detail Scale'].default_value = 40.0
    r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = lin('#CFC8BC'); r.color_ramp.elements[1].color = lin('#F6F2EA')
    nt.links.new(co.outputs['Object'], w.inputs['Vector']); nt.links.new(w.outputs[0], r.inputs['Fac']); nt.links.new(r.outputs['Color'], bsdf(m).inputs['Base Color'])
    return m


def mesh(name, verts, faces, uvs, mats, mat_idx, parent):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    if uvs:
        layer = me.uv_layers.new(name='uv')
        for li, loop in enumerate(me.loops): layer.data[li].uv = uvs[loop.vertex_index]
    for m in mats: me.materials.append(m)
    for i, p in enumerate(me.polygons): p.material_index = mat_idx[i]; p.use_smooth = mat_idx[i] == 0
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = parent
    return o


def profile(u, t, lift):
    """책등에서 u만큼 떨어진 자리의 종이 높이. 책등에서 가파르게 올라와 완만하게 눕는다."""
    s = u / W
    return t * (1 - math.exp(-u / 0.0085)) + 0.0085 * math.exp(-((s - 0.20) / 0.26) ** 2) * (1 - math.exp(-u / 0.012)) + lift * s ** 3


def half(side, t, top, parent, lift=0.0, base=0.0012, inset=0.0, skirt=True, dz=0.0):
    """펼친 책의 한쪽. 윗면은 쪽 그림, 옆면은 종이 결."""
    nu, nv = 72, 2
    w, h = W - inset, H
    v, uv = [], []
    for i in range(nu + 1):
        u = w * (i / nu) ** 1.35
        for j in range(nv + 1):
            y = -h / 2 + h * j / nv
            v.append((side * u, y, base + dz + profile(u, t, lift)))
            uv.append(((u / W) if side > 0 else 1 - u / W, j / nv))
    f, mi = [], []
    idx = lambda i, j: i * (nv + 1) + j
    for i in range(nu):
        for j in range(nv):
            q = (idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1))
            f.append(q if side > 0 else q[::-1]); mi.append(0)
    if skirt:
        n0 = len(v)
        for i in range(nu + 1):
            for j in (0, nv):
                x, y, _ = v[idx(i, j)]; v.append((x, y, base)); uv.append((0, 0))
        low = lambda i, e: n0 + i * 2 + e
        for i in range(nu):
            a = (idx(i, 0), low(i, 0), low(i + 1, 0), idx(i + 1, 0)); f.append(a if side > 0 else a[::-1]); mi.append(1)
            b = (idx(i, nv), idx(i + 1, nv), low(i + 1, 1), low(i, 1)); f.append(b if side > 0 else b[::-1]); mi.append(1)
        c = [idx(nu, 0), low(nu, 0), low(nu, 1), idx(nu, nv)]
        f.append(tuple(c) if side > 0 else tuple(c[::-1])); mi.append(1)
    return mesh(f'half{side}', v, f, uv, [top, EDGE], mi, parent)


def slab(name, size, loc, m, parent, bevel=0.0004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4
    o.data.materials.append(m); o.parent = parent
    return o


# ── 바닥: 고운 석회석. 색은 거의 무채색으로 두고 얼룩만 아주 옅게 ──
bpy.ops.mesh.primitive_plane_add(size=6); floor = bpy.context.active_object
STONE = mat('stone', '#D6D5D2', 0.82); noise_bump(STONE, 260.0, 0.22, 0.0006)
nt = STONE.node_tree; co = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 7.0; n.inputs['Detail'].default_value = 9.0
rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position = 0.36; rp.color_ramp.elements[1].position = 0.66
# 바닥이 구름처럼 보이지 않게 얼룩을 거의 없앤다. 세로판은 먼 바닥이 글 바로 뒤에 와서 더 옅다
rp.color_ramp.elements[0].color = lin('#D3D2CF' if SHAPE == 'wide' else '#D5D4D1'); rp.color_ramp.elements[1].color = lin('#D7D6D4' if SHAPE == 'wide' else '#D7D6D3')
nt.links.new(co.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs[0], rp.inputs['Fac']); nt.links.new(rp.outputs['Color'], bsdf(STONE).inputs['Base Color'])
floor.data.materials.append(STONE)

EDGE = edge_mat()
CORAL = mat('coral', INK_CORAL, 0.5)
PAPER = mat('paper', '#FAF7F1', 0.9)
LEFT, RIGHT, COVER = picture('left', 'left.png', 0.88), picture('right', 'right.png', 0.88), picture('cover', 'cover.png', 0.46, 0.12)

# ── 펼친 책 ──
opened = bpy.data.objects.new('opened', None); col.objects.link(opened)
slab('wrap', (2 * W + 0.005, H + 0.004, 0.0011), (0, 0, 0.00055), CORAL, opened, 0.0003)
half(-1, 0.0046, LEFT, opened)
half(1, 0.0062, RIGHT, opened, lift=0.0)
# 오른쪽 끝에서 살짝 벌어진 낱장 둘: 같은 종이, 끝이 조금 안쪽
half(1, 0.0056, PAPER, opened, inset=-0.0006, skirt=False, dz=-0.0004)

# ── 덮은 책 ──
closed = bpy.data.objects.new('closed', None); col.objects.link(closed)
T = 0.0086
slab('c_back', (W + 0.001, H + 0.001, 0.0007), (0, 0, 0.00035), CORAL, closed, 0.0002)
slab('c_block', (W - 0.0012, H - 0.0008, T - 0.0014), (0.0006, 0, T / 2), EDGE, closed, 0.0001)
slab('c_spine', (0.0009, H + 0.001, T), (-W / 2, 0, T / 2), CORAL, closed, 0.0004)
slab('c_front', (W + 0.001, H + 0.001, 0.0007), (0, 0, T - 0.00035), CORAL, closed, 0.0002)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, T + 0.00006)); c = bpy.context.active_object
c.scale = (W + 0.0004, H + 0.0004, 1); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
c.data.materials.append(COVER); c.parent = closed

# ── 태블릿: 구매자 전용 웹 페이지의 이번 주 글 ──
tablet = bpy.data.objects.new('tablet', None); col.objects.link(tablet)


def rounded(w, h, r, z, seg=14):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg); pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return pts


def plate(name, w, h, r, z0, z1, m, bevel=0.0):
    lo, hi = rounded(w, h, r, z0), rounded(w, h, r, z1); n = len(lo)
    f = [tuple(range(n, 2 * n)), tuple(reversed(range(n)))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(lo + hi, [], f); me.update(); me.materials.append(m)
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = tablet
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 5; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(50)
    for q in me.polygons: q.use_smooth = len(q.vertices) == 4
    return o


if SCREEN:
    img = bpy.data.images.load(os.path.abspath(SCREEN)); ratio = img.size[1] / img.size[0]
    SW = 0.152; SH = SW * ratio; BZ = 0.0075; TH = 0.0062
    METAL = mat('metal', '#3A3A3C', 0.34); bsdf(METAL).inputs['Metallic'].default_value = 0.9
    GLASS = mat('glass', '#050505', 0.09)
    plate('body', SW + 2 * BZ, SH + 2 * BZ, 0.0125, 0.0, TH, METAL, 0.0011)
    plate('front', SW + 2 * BZ - 0.0016, SH + 2 * BZ - 0.0016, 0.0118, TH - 0.0002, TH + 0.00012, GLASS)
    pts = rounded(SW, SH, 0.0052, TH + 0.0002); me = bpy.data.meshes.new('screen'); me.from_pydata(pts, [], [tuple(range(len(pts)))]); me.update()
    uv = me.uv_layers.new(name='uv')
    for li, lp in enumerate(me.loops):
        v = me.vertices[lp.vertex_index].co; uv.data[li].uv = (v.x / SW + 0.5, v.y / SH + 0.5)
    sm = bpy.data.materials.new('screen'); sm.use_nodes = True; nt = sm.node_tree; b = bsdf(sm)
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; tx.interpolation = 'Cubic'; tx.extension = 'EXTEND'
    nt.links.new(tx.outputs['Color'], b.inputs['Emission Color'])
    # 화면 밝기: 방의 빛보다 살짝 밝은 정도로 두고, 빛이 오는 왼쪽 위가 조금 더 밝다. 더 올리면 화면만 떠 보인다
    uvn = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uvn.outputs['UV'], sep.inputs[0])
    mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MULTIPLY'; mx.inputs[1].default_value = -0.07; nt.links.new(sep.outputs['X'], mx.inputs[0])
    my = nt.nodes.new('ShaderNodeMath'); my.operation = 'MULTIPLY_ADD'; my.inputs[1].default_value = 0.09; my.inputs[2].default_value = 0.66
    nt.links.new(sep.outputs['Y'], my.inputs[0])
    ad = nt.nodes.new('ShaderNodeMath'); ad.operation = 'ADD'; nt.links.new(mx.outputs[0], ad.inputs[0]); nt.links.new(my.outputs[0], ad.inputs[1])
    nt.links.new(ad.outputs[0], b.inputs['Emission Strength'])
    b.inputs['Base Color'].default_value = (0.004, 0.004, 0.004, 1); b.inputs['Roughness'].default_value = 0.07; b.inputs['Specular IOR Level'].default_value = 0.62
    me.materials.append(sm); so = bpy.data.objects.new('screen', me); col.objects.link(so); so.parent = tablet

if SCREEN:
    for o in list(opened.children): bpy.data.objects.remove(o)
    closed.rotation_euler = (0, 0, math.radians(8)); tablet.rotation_euler = (0, 0, math.radians(-5))
    if SHAPE == 'wide':
        closed.location = (0.094, 0.040, 0.0); tablet.location = (0.254, -0.022, 0.0088)
        AIM, DIST, LENS = Vector((0.018, 0.008, 0.0)), 1.50, 70
    else:
        closed.location = (-0.062, 0.100, 0.0); tablet.location = (0.062, 0.010, 0.0090)
        AIM, DIST, LENS = Vector((0.006, 0.064, 0.0)), 0.87, 85
elif SHAPE == 'wide':
    closed.location = (0.044, 0.104, 0.0); closed.rotation_euler = (0, 0, math.radians(9))
    opened.location = (0.250, -0.058, 0.0088); opened.rotation_euler = (0, 0, math.radians(-6))
    AIM, DIST, LENS = Vector((0.018, 0.008, 0.0)), 1.81, 70
else:
    closed.location = (-0.075, 0.170, 0.0); closed.rotation_euler = (0, 0, math.radians(8))
    opened.location = (0.030, -0.060, 0.0088); opened.rotation_euler = (0, 0, math.radians(-6))
    AIM, DIST, LENS = Vector((0.004, 0.034, 0.0)), 1.22, 85
# 펼친 책이 덮은 책 위에 걸치므로 아주 조금 기운다
opened.rotation_euler[1] = math.radians(0.0)


def area(name, loc, sx, sy, power, color, aim=(0.1, 0, 0)):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = 'RECTANGLE'; d.size = sx; d.size_y = sy; d.energy = power; d.color = color
    o = bpy.data.objects.new(name, d); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


if SCREEN:
    # 유리에 비치는 창: 카메라가 유리에 튕겨 보는 쪽에 흰 판을 두고 반사에만 보이게 한다. 판 끝이 화면을 비스듬히 지나며 옅은 빛 띠가 된다
    el_ = math.radians(62 if SHAPE == 'wide' else 66); eye = AIM + Vector((0, -math.cos(el_), math.sin(el_))) * DIST
    hit = tablet.location + Vector((0.122, 0.118, TH)); d = (hit - eye).normalized(); up = Vector((d.x, d.y, -d.z))
    gl = bpy.data.materials.new('glow'); gl.use_nodes = True; e = gl.node_tree.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value = 3.0
    gl.node_tree.links.new(e.outputs[0], next(x for x in gl.node_tree.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0])
    far = 0.9; k = (eye - hit).length; sc = (k + far) / k
    bpy.ops.mesh.primitive_plane_add(size=1, location=hit + up * far); c = bpy.context.active_object
    c.scale = (0.085 * sc, 0.42 * sc, 1); c.rotation_euler = up.to_track_quat('Z', 'Y').to_euler(); c.rotation_euler.rotate_axis('Z', math.radians(-32)); c.data.materials.append(gl)
    c.visible_camera = c.visible_diffuse = c.visible_shadow = c.visible_transmission = False


# 왼쪽 뒤의 큰 창 하나가 주광이고, 오른쪽에서 약하게 되비친다
area('window', (-1.25, 0.95, 0.95), 0.75, 0.95, 30, (1.0, 0.985, 0.965))
area('fill', (1.4, -0.5, 0.9), 1.6, 1.2, 4.5, (0.97, 0.985, 1.0))
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.36

cd = bpy.data.cameras.new('cam'); cd.lens = LENS; cd.sensor_width = 36; cd.sensor_fit = 'HORIZONTAL'
cam = bpy.data.objects.new('cam', cd); col.objects.link(cam); scene.camera = cam
el = math.radians(62 if SHAPE == 'wide' else 66)
cam.location = AIM + Vector((0, -math.cos(el), math.sin(el))) * DIST
cam.rotation_euler = (AIM - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.dof.use_dof = True; cd.dof.focus_distance = DIST; cd.dof.aperture_fstop = 9.0
# 가로판은 1440×780 구도를 가운데 두고 좌우 돌바닥을 2560 폭까지 넓힌다. 넓은 모니터에서도 책 크기와 자리가 같다.
if SHAPE == 'wide':
    cd.lens *= 1440 / 2560; cd.dof.aperture_fstop *= 1440 / 2560

r = scene.render; r.engine = 'CYCLES'; r.resolution_x = W_PX
r.resolution_y = round(W_PX * 780 / 2560) if SHAPE == 'wide' else round(W_PX * 960 / 390)
if SHAPE == 'tall':
    cd.shift_y = 0.72   # 휴대폰은 위쪽을 글 자리로 비우고 책을 아래에 둔다
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'; scene.view_settings.exposure = 0.22
cy = scene.cycles; cy.samples = SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.01; cy.max_bounces = 6; cy.use_denoising = True
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'OPTIX'
    (prefs.refresh_devices if hasattr(prefs, 'refresh_devices') else prefs.get_devices)()
    for d in prefs.devices: d.use = d.type == 'OPTIX'
    cy.device = 'GPU'
except Exception as e:
    print('GPU 못 씀', e)
r.filepath = os.path.abspath(OUT); bpy.ops.render.render(write_still=True); print('굽기 끝', OUT)
