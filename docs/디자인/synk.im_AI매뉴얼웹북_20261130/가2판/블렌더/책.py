# 가 「띠지」 2판의 책 사진: 양장본 한 권이 리넨 천 위에 비스듬히 누워 있고, 띠지만 따로 굽는다(2026-11-30).
#   blender -b --factory-startup -P 책.py -- <인쇄면 폴더> <나갈 폴더> <wide|tall> [가로 픽셀] [샘플=256]
#   wide: 첫 화면 가득 까는 16:9(책은 왼쪽, 오른쪽 리넨에 글이 앉는다) · tall: 휴대폰 4:5(책이 가운데)
# 나가는 것: base.png(띠지 없는 책) · band_<watch|change|keep>.png(그 띠지를 두른 책). 넷 다 같은 카메라의 불투명한 사진이다.
# 웹에서는 base 위에 이번 주 사진을 겹치고, 코드를 넣으면 왼쪽(책등)에서 오른쪽으로 걷히듯 드러나 띠지가 둘러진다.
import bpy, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
TEX, OUT = argv[0], argv[1]
SHAPE = argv[2] if len(argv) > 2 else 'tall'
W_PX = int(argv[3]) if len(argv) > 3 else (2400 if SHAPE == 'wide' else 1080)
SPP = int(argv[4]) if len(argv) > 4 else 256
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def lin(hexs):
    h = hexs.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v) + (1.0,)


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def put(b, key, val):
    if key in b.inputs: b.inputs[key].default_value = val


def mat(name, color, rough=0.6, sheen=0.0, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = principled(m)
    put(b, 'Base Color', lin(color)); put(b, 'Roughness', rough); put(b, 'Sheen Weight', sheen); put(b, 'Metallic', metal)
    return m


def bump(m, scale, strength, kind='noise', distance=0.0006):
    nt = m.node_tree; b = principled(m); co = nt.nodes.new('ShaderNodeTexCoord')
    if kind == 'weave':   # 천의 올: 두 방향 물결을 곱한다
        w1 = nt.nodes.new('ShaderNodeTexWave'); w1.bands_direction = 'X'; w1.inputs['Scale'].default_value = scale
        w2 = nt.nodes.new('ShaderNodeTexWave'); w2.bands_direction = 'Y'; w2.inputs['Scale'].default_value = scale
        for w in (w1, w2): w.inputs['Distortion'].default_value = 1.2; nt.links.new(co.outputs['Object'], w.inputs['Vector'])
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
        nt.links.new(w1.outputs[1], mul.inputs[0]); nt.links.new(w2.outputs[1], mul.inputs[1]); h = mul.outputs[0]
    else:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 6.0
        nt.links.new(co.outputs['Object'], n.inputs['Vector']); h = n.outputs[0]
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = strength; bp.inputs['Distance'].default_value = distance
    nt.links.new(h, bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m


def image_mat(name, path, rough=0.5, alpha_mask=False, foil=False):
    """그림을 입힌 판. foil이면 흰 자리만 금박, 나머지는 투명."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = principled(m)
    img = bpy.data.images.load(path); tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Cubic'
    if foil:
        img.colorspace_settings.name = 'Non-Color'
        put(b, 'Base Color', lin('#C9A24E')); put(b, 'Metallic', 1.0); put(b, 'Roughness', 0.34)
        nt.links.new(tex.outputs['Color'], b.inputs['Alpha'])
        try: m.blend_method = 'HASHED'
        except Exception: pass
    else:
        nt.links.new(tex.outputs['Color'], b.inputs['Base Color']); put(b, 'Roughness', rough); put(b, 'Coat Weight', 0.15); put(b, 'Coat Roughness', 0.35)
    return m


def box(name, size, loc, m, bevel=0.0, seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL'); mod.width = bevel; mod.segments = seg; mod.limit_method = 'ANGLE'
    o.data.materials.append(m); o.parent = book
    return o


def plane(name, sx, sy, loc, rot, m):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = (sx, sy, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m); o.parent = book
    return o


# ── 바닥: 따뜻한 회색 리넨 ──
bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, 0))
floor = bpy.context.active_object; floor.name = 'floor'
floor.data.materials.append(bump(mat('linen', '#BDB5A5', rough=0.9, sheen=0.4), 900.0, 0.18, 'weave', 0.0004))

# ── 책: 가로 x 150 · 세로 y 210 · 두께 z 26mm. 앞표지가 위(+z), 책등이 -x ──
book = bpy.data.objects.new('book', None); col.objects.link(book)
W, H, T = 0.150, 0.210, 0.026
B, SQ = 0.0028, 0.003           # 표지 판 두께 · 판이 종이보다 나온 폭
LIFT = 0.0006                   # 띠지 뒷면이 바닥에 묻히지 않게 조금 띄운다
CLOTH = bump(mat('cloth', '#2E3A2C', rough=0.82, sheen=0.35), 1400.0, 0.10, 'weave', 0.0002)
EDGE = mat('edge', '#26301F', rough=0.8)
PAGE = mat('pages', '#EFE8D8', rough=0.95)
nt = PAGE.node_tree; bp = principled(PAGE); co = nt.nodes.new('ShaderNodeTexCoord')
wv = nt.nodes.new('ShaderNodeTexWave'); wv.bands_direction = 'Z'; wv.inputs['Scale'].default_value = 2600.0; wv.inputs['Distortion'].default_value = 0.6
nt.links.new(co.outputs['Object'], wv.inputs['Vector'])
ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = lin('#D6CDB9'); ramp.color_ramp.elements[1].color = lin('#F3EDE0')
nt.links.new(wv.outputs[0], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], bp.inputs['Base Color'])

box('back', (W, H, B), (0, 0, LIFT + B / 2), CLOTH, 0.0009)
box('front', (W, H, B), (0, 0, LIFT + T - B / 2), CLOTH, 0.0009)
box('spine', (0.0042, H, T), (-W / 2 + 0.0006, 0, LIFT + T / 2), CLOTH, 0.0019, 6)
box('pages', (W - 0.0036 - SQ, H - 2 * SQ, T - 2 * B + 0.0004), ((0.0036 - SQ) / 2 - 0.0002, 0, LIFT + T / 2), PAGE, 0.0006)

# 박: 앞표지 · 책등
plane('cover_foil', W - 0.0016, H - 0.0016, (0, 0, LIFT + T + 0.00012), (0, 0, 0), image_mat('foil', os.path.join(TEX, 'cover_foil.png'), foil=True))
plane('spine_foil', T - 0.004, H - 0.0016, (-W / 2 - 0.0016, 0, LIFT + T / 2), (0, -math.pi / 2, 0), image_mat('sfoil', os.path.join(TEX, 'spine_foil.png'), foil=True))

# ── 띠지: 앞 · 책등 · 앞쪽 판 모서리를 감싼다. 아래 끝은 책 아래 끝과 맞춘다 ──
BH = 0.070
BY = -H / 2 + BH / 2 + 0.0004
BANDS = {}
for key in ('watch', 'change', 'keep'):
    color = {'watch': '#F3C443', 'change': '#EE5A40', 'keep': '#5FA640'}[key]
    root = bpy.data.objects.new('band_' + key, None); col.objects.link(root); root.parent = book
    face = image_mat('band_' + key, os.path.join(TEX, f'band_{key}.png'), rough=0.48)
    bump(face, 2200.0, 0.04, 'noise', 0.0001)
    side = image_mat('bands_' + key, os.path.join(TEX, f'band_{key}_spine.png'), rough=0.48)
    plain = mat('bandp_' + key, color, rough=0.5)
    parts = [
        plane('bf_' + key, W + 0.0012, BH, (0.0004, BY, LIFT + T + 0.00062), (0, 0, 0), face),
        box('bk_' + key, (W + 0.0012, BH, 0.0004), (0.0004, BY, LIFT + T + 0.0004), plain, 0.0001, 2),
        plane('bs_' + key, T + 0.0012, BH, (-W / 2 - 0.0022, BY, LIFT + T / 2), (0, -math.pi / 2, 0), side),
        plane('bt_' + key, B + 0.0012, BH, (W / 2 + 0.00085, BY, LIFT + T - B / 2), (0, math.pi / 2, 0), plain),
        plane('bb_' + key, W + 0.0012, BH, (0.0004, BY, LIFT - 0.0001), (math.pi, 0, 0), plain),
    ]
    for p in parts: p.parent = root
    BANDS[key] = [root] + parts

book.rotation_euler = (0, 0, math.radians(-13))
book.location = (0.004, 0.006, 0)

# ── 빛: 왼쪽 위 창빛(크고 부드럽다), 오른쪽 약한 반사, 뒤쪽 테두리 ──
def area(name, loc, size, power, color=(1, 1, 1), shadow=True, aim=(0, 0, 0.01)):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = 'RECTANGLE'; d.size = size; d.size_y = size * 0.7; d.energy = power; d.color = color
    if not shadow:
        try: d.use_shadow = False
        except Exception: pass
    o = bpy.data.objects.new(name, d); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


area('window', (-0.95, 0.45, 0.95), 0.9, 42, (1.0, 0.965, 0.92))
area('bounce', (0.9, -0.6, 0.35), 1.4, 3, (0.95, 0.97, 1.0), shadow=False)
area('rim', (0.35, 0.95, 0.5), 0.6, 9, (1.0, 0.95, 0.88), shadow=False)
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.95, 0.93, 0.89, 1); bg.inputs['Strength'].default_value = 0.10

# ── 카메라: 왼쪽 앞에서 내려다본다(앞표지 · 책등 · 띠지가 한눈에) ──
AIM = Vector((0.004, -0.006, 0.012))
DIR = Vector((-0.50, -0.62, 1.0)).normalized(); DIST = 1.2 if SHAPE == 'wide' else 0.71
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 72; cam_d.sensor_width = 36; cam_d.sensor_fit = 'AUTO'
cam = bpy.data.objects.new('cam', cam_d); col.objects.link(cam); scene.camera = cam
cam.location = AIM + DIR * DIST
cam.rotation_euler = (AIM - cam.location).to_track_quat('-Z', 'Y').to_euler()
if SHAPE == 'wide': cam_d.shift_x = 0.16   # 책을 왼쪽으로 보내 오른쪽 리넨을 글자리로 비운다
cam_d.dof.use_dof = True; cam_d.dof.focus_distance = DIST; cam_d.dof.aperture_fstop = 8.0

# ── 굽기 설정 ──
r = scene.render; r.engine = 'CYCLES'
r.resolution_x = W_PX; r.resolution_y = int(W_PX * 9 / 16) if SHAPE == 'wide' else int(W_PX * 5 / 4); r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
scene.display_settings.display_device = 'sRGB'
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'; scene.view_settings.exposure = -0.3
c = scene.cycles; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.01; c.max_bounces = 8; c.diffuse_bounces = 2; c.use_denoising = True   # 띠지 색이 바닥에 넓게 번지지 않게
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = backend
            (prefs.refresh_devices if hasattr(prefs, 'refresh_devices') else prefs.get_devices)()
            ok = False
            for d in prefs.devices:
                d.use = d.type == backend; ok = ok or d.use
            if ok: c.device = 'GPU'; print('장치', backend); break
        except Exception:
            continue
except Exception as e:
    print('GPU 못 씀', e)


def show(objs, on):
    for o in objs:
        o.hide_render = not on


# 1) 띠지 없는 책 · 바닥(불투명)
for parts in BANDS.values(): show(parts, False)
r.film_transparent = False
r.filepath = os.path.join(OUT, 'base.png'); bpy.ops.render.render(write_still=True)

# 2) 띠지마다: 그 띠지를 두른 책(같은 카메라 · 불투명)
for key, parts in BANDS.items():
    for k2, p2 in BANDS.items(): show(p2, k2 == key)
    r.filepath = os.path.join(OUT, f'band_{key}.png'); bpy.ops.render.render(write_still=True)
print('굽기 끝', OUT)
