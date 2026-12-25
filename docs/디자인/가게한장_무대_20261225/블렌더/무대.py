# 가게 한 장 화면(synk.im/ai/owners/sheet/)의 무대: 종이로 오린 세 가지(말풍선 답장, 네 폭 광고 대본, 앞을 접어 세운 명패)
# 부르기: blender.exe -b --factory-startup -P 무대.py -- <나갈 폴더> <가로> <샘플> <이름> [값=…]
#   화면에 쓰는 그림은 넷이다: 2000 240 무대, 2000 240 무대-talk only=talk, 무대-strip only=strip, 무대-tent only=tent. 한 장에 1분쯤 걸린다.
#   이어서 웹으로.py가 webp로 줄이고 style.css에 붙일 글 자리(matrix3d)를 셈한다.
# 1 단위 = 1cm. x 오른쪽, y 안쪽, z 위. 글은 화면에서 얹으니 모든 면은 비워 굽고 면 모서리의 화면 좌표를 json으로 낸다.
import bpy, sys, os, json, math
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, W, SPP, NAME = argv[0], int(argv[1]), int(argv[2]), argv[3]
opt = dict(a.split('=', 1) for a in argv[4:])
F = lambda k, d: float(opt.get(k, d))
RW, RH = (int(x) for x in opt.get('ratio', '4:5').split(':'))
H = round(W * RH / RW)

for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene

def paper(name, base, rough=.8):
    """두꺼운 면지. 가까이 보면 섬유 결이 있고, 뒤에서 빛이 들면 아주 조금 비친다"""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = .22
    b.inputs['Subsurface Weight'].default_value = .12; b.inputs['Subsurface Radius'].default_value = (.12, .11, .1); b.inputs['Subsurface Scale'].default_value = 1
    co = nt.nodes.new('ShaderNodeTexCoord')
    fib = nt.nodes.new('ShaderNodeTexNoise'); fib.inputs['Scale'].default_value = 5.5; fib.inputs['Detail'].default_value = 14; fib.inputs['Roughness'].default_value = .78
    tone = nt.nodes.new('ShaderNodeTexNoise'); tone.inputs['Scale'].default_value = 1.1; tone.inputs['Detail'].default_value = 5
    ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['To Min'].default_value = .955; ramp.inputs['To Max'].default_value = 1.03
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1; mul.inputs[6].default_value = (*base, 1)
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .3; bp.inputs['Distance'].default_value = .03
    L = nt.links.new
    L(co.outputs['Object'], fib.inputs['Vector']); L(co.outputs['Object'], tone.inputs['Vector'])
    L(tone.outputs['Fac'], ramp.inputs['Value']); L(ramp.outputs['Result'], mul.inputs[7]); L(mul.outputs[2], b.inputs['Base Color'])
    L(fib.outputs['Fac'], bp.inputs['Height']); L(bp.outputs['Normal'], b.inputs['Normal'])
    return m
white = paper('white', (F('white', .7),) * 3)
grey = paper('grey', (F('ask', .46),) * 3)
yellow = paper('yellow', (1., .655, .028))   # 노랑은 하나, 제목이 말하는 광고 대본에만

# 바탕: 바닥에서 벽까지 이어진 검은 종이 한 장(배경지)
bg = bpy.data.materials.new('bg'); bg.use_nodes = True; b = bg.node_tree.nodes['Principled BSDF']
v = F('bg', .003); b.inputs['Base Color'].default_value = (v, v, v * 1.02, 1); b.inputs['Roughness'].default_value = F('floor', .42); b.inputs['Specular IOR Level'].default_value = F('shine', .2)
WALL, R = 9.4, 9.
prof = [(-140, 0), (WALL - R, 0)] + [(WALL - R + R * math.sin(a), R - R * math.cos(a)) for a in (math.radians(90 * i / 32) for i in range(1, 33))] + [(WALL, 140)]
me = bpy.data.meshes.new('sweep'); n = len(prof)
me.from_pydata([(x, y, z) for x in (-160, 160) for y, z in prof], [], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]); me.update()
for p in me.polygons: p.use_smooth = True
o = bpy.data.objects.new('sweep', me); sc.collection.objects.link(o); me.materials.append(bg)

def solid(name, verts, faces, m, thick, bevel, smooth=40):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(m)
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick; s.offset = -1
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(smooth)
    return o

def bubble(name, w, h, r, tail, m, loc, tilt, thick=.16, curl=.55, cols=96):
    """앞(-y)을 보는 말풍선. tail: 'l' 왼쪽 아래, 'r' 오른쪽 아래. 가운데가 벽에 붙고 양 끝이 살짝 들린다"""
    T, TL = .62, 1.3   # 꼬리 길이와 너비
    def top(x):
        e = max(0, abs(x) - (w/2 - r)); return h/2 - r + math.sqrt(max(0, r*r - e*e))
    def bot(x):
        side = -1 if tail == 'l' else 1
        if x * side > 0 and x * side >= w/2 - TL: return -h/2 - T * (x * side - (w/2 - TL)) / TL
        e = max(0, abs(x) - (w/2 - r)); return -h/2 + r - math.sqrt(max(0, r*r - e*e))
    # 모서리의 둥근 끝을 곱게: 끝으로 갈수록 촘촘한 열
    xs = sorted({round(-w/2 * math.cos(math.pi * i / cols), 5) for i in range(cols + 1)} | {round((-1 if tail == 'l' else 1) * (w/2 - TL), 5)})
    vs, fs = [], []
    for x in xs:
        y = -curl * (2 * x / w) ** 2; vs += [(x, y, top(x)), (x, y, bot(x))]
    for i in range(len(xs) - 1): fs.append((2*i, 2*i+1, 2*i+3, 2*i+2))
    o = solid(name, vs, fs, m, thick, .03, 60)
    for p in o.data.polygons: p.use_smooth = True
    if o.data.polygons[0].normal.y > 0: o.data.flip_normals()
    o.modifiers.new('wn', 'WEIGHTED_NORMAL').keep_sharp = True
    o.location = loc; o.rotation_euler = (0, math.radians(tilt), 0)
    return o
def quad_on(o, w, h):
    M = o.matrix_world; return [M @ Vector((x, 0, z)) for x, z in ((-w/2, h/2), (w/2, h/2), (w/2, -h/2), (-w/2, -h/2))]

faces = {}
BY = WALL - F('off', .75)
AW, AH = 11.6, 3.0
ask = bubble('ask', AW, AH, 1.15, 'l', grey, (-3.55, BY, F('askz', 18.2)), F('askr', 0))
PW, PH = 16.6, 7.5
rep = bubble('reply', PW, PH, 1.35, 'r', white, (1.05, BY, F('repz', 11.95)), F('repr', 0))

rep.visible_diffuse = False; rep.visible_glossy = False

# 광고 대본: 네 폭으로 접어 세운 종이. 폭마다 한 장면(9:16)
SW, SH, FOLD = 4.95, 8.8, math.radians(F('fold', 23))
dx, dy = SW * math.cos(FOLD), SW * math.sin(FOLD); x0, yb = -2 * dx + F('sx', 0), F('sy', 2.7)
plan = [(x0 + i * dx, yb - (dy if i % 2 else 0)) for i in range(5)]
strip = solid('strip', [(x, y, 0) for x, y in plan] + [(x, y, SH) for x, y in plan], [(i, i + 1, 5 + i + 1, 5 + i) for i in range(4)], yellow, .055, .012, 12)
# 노란빛이 검은 바닥에 번지면 황토색 얼룩으로 보인다. 바닥에는 같은 모양의 흰 종이가 비치게 해 종이가 바닥에 닿아 보이게 한다
strip.visible_diffuse = False; strip.visible_glossy = False
echo = strip.copy(); echo.data = strip.data.copy(); sc.collection.objects.link(echo); echo.name = 'echo'
echo.data.materials[0] = paper('echo', (F('echo', .6),) * 3); echo.location.y -= .04; echo.visible_camera = False; echo.visible_shadow = False; echo.visible_diffuse = True; echo.visible_glossy = True

# 명패: 종이 한 장의 아래를 앞으로 접어 세우고 뒤로 조금 눕혔다. 원점은 접은 발의 한가운데
TW, TH, LEAN = F('tw', 13.2), F('th', 4.5), math.radians(F('lean', 14))
BW, BD, BH = TW + F('bw', 0), F('bd', 1.7), F('bh', .1)
stone = paper('stone', (F('stone', .66),) * 3, .7)
up = Vector((0, math.sin(LEAN), math.cos(LEAN)))
def at(u, v):   # 접은 자리에서 v만큼 올라온 앞면 위의 자리
    return Vector((u, 0, BH)) + up * v
tent = solid('tent', [tuple(at(*p)) for p in ((-TW/2, -.6), (TW/2, -.6), (TW/2, TH), (-TW/2, TH))], [(0, 1, 2, 3)], white, F('tk', .16), .035, 30)
bpy.ops.mesh.primitive_cube_add(size=1); base = bpy.context.object; base.name = 'base'; base.scale = (BW, BD, BH); base.location = (0, 0, BH/2)
bpy.ops.object.transform_apply(location=True, scale=True); base.data.materials.append(stone)
bv = base.modifiers.new('b', 'BEVEL'); bv.width = F('br', .03); bv.segments = 4
M = __import__('mathutils').Matrix.Translation((F('tx', 1.2), F('ty', -10.6), 0)) @ __import__('mathutils').Matrix.Rotation(math.radians(F('yaw', -6)), 4, 'Z')
for o in (tent, base): o.matrix_world = M
bpy.context.view_layer.update()
TM = M.copy()

# only=talk|strip|tent 이면 그 종이만 무대에 남긴다(화면에서 한 줄씩 물을 때 쓰는 그림)
KEEP = {'talk': (ask, rep), 'strip': (strip, echo), 'tent': (tent, base)}
if opt.get('only'):
    for k, os_ in KEEP.items():
        for o in os_: o.hide_render = k != opt['only']

def area(name, loc, target, sx, sy, power, col=(1, 1, 1), spread=180):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = power; l.color = col; l.spread = math.radians(spread)
    o = bpy.data.objects.new(name, l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.visible_glossy = False; return o
k = F('key', .36)
area('key', (-30, -26, 44), (0, 2, 8), 13, 13, 30000 * k, spread=95)
area('front', (16, -60, 26), (0, 0, 8), 30, 30, 11000 * F('fill', .14))
area('side', (38, -34, F('sz', 20)), (2, 1, 5), 18, 18, 9000 * F('side', .34), spread=70)
area('top', (0, 4, 48), (0, 3, 6), 24, 10, 3600 * F('top', .14), spread=110)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)

cam = bpy.data.cameras.new('cam'); c = bpy.data.objects.new('cam', cam); sc.collection.objects.link(c); sc.camera = c
cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.lens = F('lens', 90)
EL, D = math.radians(F('el', 27)), F('dist', 66); look = Vector((F('lx', 0), 0, F('lz', 7.25)))
c.location = look + Vector((0, -math.cos(EL) * D, math.sin(EL) * D)); c.rotation_euler = (look - c.location).to_track_quat('-Z', 'Y').to_euler()

r = sc.render; r.engine = 'CYCLES'; r.resolution_x = W; r.resolution_y = H; r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '16'
cy = sc.cycles; cy.samples = SPP; cy.use_denoising = True; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .01; cy.max_bounces = 6
try:
    pf = bpy.context.preferences.addons['cycles'].preferences; pf.compute_device_type = 'OPTIX'; pf.get_devices()
    for dv in pf.devices: dv.use = dv.type == 'OPTIX'
    cy.device = 'GPU'; cy.denoiser = 'OPTIX'
except Exception as e: print('GPU 없음', e)
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.view_settings.exposure = F('ev', .14)

bpy.context.view_layer.update()
def proj(pts): return [[round(p.x, 6), round(1 - p.y, 6)] for p in (world_to_camera_view(sc, c, Vector(q)) for q in pts)]
q = {'ask': proj(quad_on(ask, AW, AH)), 'reply': proj(quad_on(rep, PW, PH)),
     **{f's{i+1}': proj([(*plan[i], SH), (*plan[i+1], SH), (*plan[i+1], 0), (*plan[i], 0)]) for i in range(4)},
     'tent': proj([TM @ at(u, v) for u, v in ((-TW/2, TH), (TW/2, TH), (TW/2, 0), (-TW/2, 0))]),
     'base': proj([TM @ Vector(v) for v in ((-BW/2, BD/2, BH), (BW/2, BD/2, BH), (BW/2, -BD/2, 0), (-BW/2, -BD/2, 0))]),
     'size': {'ask': [AW, AH], 'reply': [PW, PH], 's': [SW, SH], 'tent': [TW, TH]}}
os.makedirs(OUT, exist_ok=True); json.dump(q, open(os.path.join(OUT, NAME + '.json'), 'w'), indent=1)
r.filepath = os.path.join(OUT, NAME + '.png'); bpy.ops.render.render(write_still=True)
print('DONE', r.filepath)
