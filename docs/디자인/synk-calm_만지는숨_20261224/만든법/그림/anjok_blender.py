# 가야금의 안족 열두 개를 깎아 줄의 자리에 세운다. 두 발은 줄을 가로질러 벌어진다(진짜 악기의 방향)
# blender -b --factory-startup -P anjok_blender.py -- <줄의 자리 json> <이름: ph|pc> <나갈 폴더> [표본 수] [내려다보는 각] [비켜 선 각] [확대: 200]
# 나오는 것: <이름>-anjok.exr(미리 곱한 RGBA. 안족과, 나무에 떨어진 그림자가 함께 들어 있다)
import bpy, bmesh, sys, json, math, time
from mathutils import Vector, Matrix
T0 = time.time()
arg = sys.argv[sys.argv.index('--') + 1:]
src, name, out = arg[:3]
spp, el, az, big = (float(v) for v in (arg[3:] + ['256', '69', '0', '200'][len(arg) - 3:])[:4])
d = json.load(open(src, encoding='utf-8'))
d = d.get(name, d)
W, H = d['size']
U = .01                                   # 그림의 한 점 = 0.01
TOP = 1.36                                # 줄이 얹히는 높이. 길이의 단위는 줄 사이의 간격이다

# 카메라: 연주자가 악기를 내려다보는 눈. 줄은 그림에서 늘 반듯이 가로로 놓인다
E, A = math.radians(el), math.radians(az)
view = Vector((math.sin(A) * math.cos(E), math.cos(A) * math.cos(E), -math.sin(E)))
right = (Vector((1, 0, 0)) - view * view.x).normalized()
up = right.cross(view)

y_at = lambda i, x: sum(c * (x / W) ** (3 - k) for k, c in enumerate(d['lines'][i]))
bx = d['bridge']
yb = [y_at(i, bx[i]) for i in range(12)]
raw = [yb[i + 1] - yb[i] for i in range(11)]; raw.append(raw[-1])
n = len(raw); mx = (n - 1) / 2; my = sum(raw) / n
sl = sum((i - mx) * (g - my) for i, g in enumerate(raw)) / sum((i - mx) ** 2 for i in range(n))
gap = [my + sl * (i - mx) for i in range(12)]  # 줄 사이 간격은 가까울수록 조금씩 넓다

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def curve(pts, k=14):
    # 점들을 부드러운 곡선으로 잇는다
    P = [pts[0]] + list(pts) + [pts[-1]]; o = []
    for i in range(len(pts) - 1):
        a, b, c, e = P[i:i + 4]
        for j in range(k):
            f = j / k; o.append(tuple(.5 * (2 * q + (r - p) * f + (2 * p - 5 * q + 4 * r - s) * f * f + (3 * q - p - 3 * r + s) * f ** 3) for p, q, r, s in zip(a, b, c, e)))
    return o + [pts[-1]]


# 판자를 人 모양으로 켠다: 머리는 작고, 목은 가늘고, 두 발은 휘어 나가 바닥에 앉는다. 점 하나는 (줄을 가로지르는 쪽, 높이)
side = curve([(0, 1.420), (.085, 1.408), (.128, 1.34), (.118, 1.24), (.098, 1.12), (.108, 1.00), (.165, .84), (.270, .62), (.405, .40), (.560, .205), (.730, .085), (.860, .035)])
foot = [(.875, 0), (.640, 0)]
arch = curve([(.600, .012), (.490, .110), (.350, .270), (.205, .420), (0, .490)])
half = side + foot + arch
ring = half + [(-y, z) for y, z in reversed(half[1:-1])]
bm = bmesh.new()
for x in (-1, 1): [bm.verts.new((x * .2, y, z)) for y, z in ring]
bm.verts.ensure_lookup_table(); m = len(ring)
bm.faces.new([bm.verts[i] for i in range(m)][::-1]); bm.faces.new([bm.verts[m + i] for i in range(m)])
for i in range(m): j = (i + 1) % m; bm.faces.new((bm.verts[i], bm.verts[j], bm.verts[m + j], bm.verts[m + i]))
bmesh.ops.triangulate(bm, faces=bm.faces[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
me = bpy.data.meshes.new('anjok'); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('anjok', me); sc.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)


def apply(kind, **kw):
    print(kind, round(time.time() - T0, 1), '초', len(ob.data.vertices), flush=True)
    m = ob.modifiers.new(kind, kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


apply('REMESH', mode='VOXEL', voxel_size=.013)
THICK = [(0, .186), (.08, .192), (.40, .160), (.80, .122), (1.10, .106), (1.42, .122)]  # 높이마다의 두께 반. 발이 두툼하고 목이 가늘다
def thick(z):
    for (a, p), (b, q) in zip(THICK, THICK[1:]):
        if z <= b: return p + (q - p) * max(0, (z - a) / (b - a))
    return THICK[-1][1]
for v in ob.data.vertices:
    v.co.x *= thick(v.co.z) / .2
apply('REMESH', mode='VOXEL', voxel_size=.010)
apply('SMOOTH', factor=.5, iterations=44)  # 모서리를 사포로 문지른다
bpy.ops.mesh.primitive_cylinder_add(radius=.034, depth=2, location=(0, 0, TOP + .026), rotation=(0, math.pi / 2, 0)); cut = bpy.context.object  # 줄이 앉는 홈
bpy.context.view_layer.objects.active = ob; apply('BOOLEAN', object=cut, operation='DIFFERENCE', solver='MANIFOLD'); bpy.data.objects.remove(cut)
apply('REMESH', mode='VOXEL', voxel_size=.008); apply('SMOOTH', factor=.45, iterations=4)
for p in ob.data.polygons: p.use_smooth = True
zs = [v.co.z for v in ob.data.vertices]; print('안족 점', len(zs), '높이', round(min(zs), 3), round(max(zs), 3), flush=True)

# 나무: 오래 손을 탄 짙은 나무. 결은 머리에서 발로 흐르고, 닳은 모서리는 조금 밝다
mt = bpy.data.materials.new('wood'); mt.use_nodes = True; nt = mt.node_tree; N = nt.nodes; Lk = nt.links; b = N['Principled BSDF']
tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (24, 2.6, 1.9)
no = N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1.5; no.inputs['Detail'].default_value = 7; no.inputs['Roughness'].default_value = .6
oi = N.new('ShaderNodeObjectInfo'); ad = N.new('ShaderNodeVectorMath'); ad.operation = 'ADD'
sv = N.new('ShaderNodeVectorMath'); sv.operation = 'SCALE'; sv.inputs[0].default_value = (7.3, 3.1, 11.7)
cr = N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = .30; cr.color_ramp.elements[0].color = (.130, .070, .035, 1); cr.color_ramp.elements[1].position = .72; cr.color_ramp.elements[1].color = (.345, .205, .112, 1)
hv = N.new('ShaderNodeHueSaturation'); hv.inputs['Saturation'].default_value = .92; ma = N.new('ShaderNodeMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = .24; ma.inputs[2].default_value = .88
bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .07; bp.inputs['Distance'].default_value = .02
Lk.new(oi.outputs['Random'], sv.inputs['Scale']); Lk.new(tc.outputs['Object'], ad.inputs[0]); Lk.new(sv.outputs[0], ad.inputs[1]); Lk.new(ad.outputs[0], mp.inputs[0]); Lk.new(mp.outputs[0], no.inputs['Vector'])
Lk.new(no.outputs['Fac'], cr.inputs[0]); Lk.new(cr.outputs[0], hv.inputs['Color']); Lk.new(oi.outputs['Random'], ma.inputs[0]); Lk.new(ma.outputs[0], hv.inputs['Value']); 
ge = N.new('ShaderNodeNewGeometry'); wr = N.new('ShaderNodeMapRange'); wr.inputs['From Min'].default_value = .505; wr.inputs['From Max'].default_value = .575; wr.inputs['To Min'].default_value = 1; wr.inputs['To Max'].default_value = 1.75
mx2 = N.new('ShaderNodeVectorMath'); mx2.operation = 'SCALE'; Lk.new(ge.outputs['Pointiness'], wr.inputs['Value']); Lk.new(hv.outputs[0], mx2.inputs[0]); Lk.new(wr.outputs[0], mx2.inputs['Scale']); Lk.new(mx2.outputs[0], b.inputs['Base Color'])
Lk.new(no.outputs['Fac'], bp.inputs['Height']); Lk.new(bp.outputs[0], b.inputs['Normal']); b.inputs['Roughness'].default_value = .38
b.inputs['Coat Weight'].default_value = .55; b.inputs['Coat Roughness'].default_value = .24
ob.data.materials.clear(); ob.data.materials.append(mt)
for p in ob.data.polygons: p.material_index = 0

TURN = [1.6, -2.1, .7, 2.4, -1.2, -.4, 1.9, -1.8, .3, 1.1, -2.3, .9]  # 손으로 세운 것이라 저마다 조금씩 다르다
for i in range(12):
    o = ob if i == 0 else bpy.data.objects.new(f'anjok{i}', ob.data)
    if i: sc.collection.objects.link(o)
    k = gap[i] * U / up.y                 # 줄 사이 간격이 화면에서 gap만큼 보이게
    px, py, zt = (bx[i] - W / 2) * U, (H / 2 - yb[i]) * U, TOP * k
    Y = (py - up.z * zt) / up.y; X = (px - right.y * Y - right.z * zt) / right.x
    o.scale = (k, k, k); o.location = (X, Y, 0); o.rotation_euler = (0, 0, math.radians(TURN[i]))

# 나무판은 그림자만 받는다
bpy.ops.mesh.primitive_plane_add(size=300); fl = bpy.context.object; fl.is_shadow_catcher = True
fm = bpy.data.materials.new('board'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.055, .046, .040, 1); fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .9; fl.data.materials.append(fm)

# 빛: 왼쪽 위 창 하나. 그림자가 오른쪽 아래로 눕는다
v = Vector((.65, -.29, -.70)).normalized()
su = bpy.data.lights.new('window', 'SUN'); su.energy = 4.2; su.angle = math.radians(8); su.color = (1, .97, .925); so = bpy.data.objects.new('window', su); so.rotation_euler = v.to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(so)
wd = bpy.data.worlds.new('room'); wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.60, .68, .82, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .23; sc.world = wd

cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = max(W, H) * U; cam.clip_end = 400; co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
m = Matrix((right, up, -view)).transposed().to_4x4(); m.translation = -view * 80; co.matrix_world = m
r = sc.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, int(big); r.film_transparent = True
r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '32'; sc.view_settings.view_transform = 'Raw'
cy = sc.cycles; cy.samples = int(spp); cy.use_denoising = True; cy.max_bounces = 5; cy.device = 'GPU'
pr = bpy.context.preferences.addons['cycles'].preferences
try:
    pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for x in pr.devices: x.use = x.type == 'OPTIX'
    print('장치', [x.name for x in pr.devices if x.use])
except Exception as e:
    print('CPU로', e); cy.device = 'CPU'
r.filepath = f'{out}/{name}-anjok.exr'; bpy.ops.render.render(write_still=True); print('끝', name, W, H, round(time.time() - T0, 1), '초')
