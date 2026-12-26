# 두 길 견주기의 한쪽: 같은 거리와 같은 부품을 통째로 세워 Cycles로 구운 10초. 차는 없다(화면에서 따로 얹는 길이라서).
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/film.py -- <나갈 폴더> <letters.npz> <film.json> [--빨리]
import bpy, json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards as C, felt as F, lib3d as L
from mathutils import Vector

ARG = sys.argv[sys.argv.index('--') + 1:]; OUT = ARG[0]; PLAN = json.load(open(ARG[2], encoding='utf8')); QUICK = '--빨리' in ARG
C.stage = C.street_lamps = lambda *a, **k: None; C.Cards.render = lambda *a, **k: None
import things as T, shops as S
F.FUZZ = .40; PI = math.pi; t0 = time.time(); to = lambda x, y, z: Vector((x, -z, y))          # 화면의 자리를 블렌더의 자리로
L.reset(); L.setup_render((540, 960), 24 if QUICK else 48, exposure=.35); s = L.scene(); s.cycles.denoiser = 'OPTIX'; s.cycles.max_bounces = 5; s.cycles.use_light_tree = True; s.render.use_motion_blur = True; s.render.motion_blur_shutter = .4; s.render.fps = PLAN['fps']
for g in C.GROUPS: bpy.context.view_layer.lightgroups.add(name=g)
w = bpy.data.worlds.new('night'); s.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; tc, sep, ramp = (nt.nodes.new('ShaderNode' + q) for q in ('TexCoord', 'SeparateXYZ', 'ValToRGB'))
nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs[0]); e = ramp.color_ramp.elements; e[0].position, e[0].color = 0, (.0135, .0230, .0620, 1); e[1].position, e[1].color = .6, (.0022, .0042, .0150, 1); bg.inputs[1].default_value = 1.4
m = L.lamp('moon', 'SUN', .55, (.42, .60, 1.0), loc=(0, 0, 10), angle=math.radians(4)); m.rotation_euler = (math.radians(38), math.radians(-24), 0)

# 부품: 한 채씩 지어 묶음에 넣고, 자리마다 묶음을 세운다
mods = {}
for k in sorted({i['type'] for i in PLAN['items']}):
    before = set(s.collection.objects)
    if k in T.THINGS: T.THINGS[k](C.Cards(k))
    elif k in S.SHOPS: S.shop(k)
    else: continue
    col = bpy.data.collections.new('mod-' + k); mods[k] = col
    for o in [o for o in s.collection.objects if o not in before]:
        col.objects.link(o); s.collection.objects.unlink(o)
        if o.type == 'LIGHT': o.data.color = (1, .60, .28) if o.lightgroup == 'lamp' else (1, .74, .46); o.data.energy *= 9 if k == 'lamp' else 1.0
    print('지었다', k, len(col.objects), f'{time.time() - t0:.0f}s', flush=True)
for i in PLAN['items']:
    if i['type'] not in mods: continue
    o = bpy.data.objects.new('at', None); o.instance_type = 'COLLECTION'; o.instance_collection = mods[i['type']]; o.location = to(i['x'], i['y'], i['z']); o.rotation_euler = (0, 0, i['yaw']); o.scale = [i['scale']] * 3; s.collection.objects.link(o)


# 길: 젖은 펠트, 꼰 실 연석, 보도, 꿰맨 가운데 줄
def wet():
    m = bpy.data.materials.new('wet'); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); N = nt.nodes.new; k = nt.links.new
    tc, n1, n2, r1, mixc, bump = (N('ShaderNode' + q) for q in ('TexCoord', 'TexNoise', 'TexNoise', 'MapRange', 'ValToRGB', 'Bump')); n1.inputs['Scale'].default_value = .22; n1.inputs['Detail'].default_value = 3; n2.inputs['Scale'].default_value = 26; n2.inputs['Detail'].default_value = 6
    for n in (n1, n2): k(tc.outputs['Object'], n.inputs['Vector'])
    r1.inputs[1].default_value = .42; r1.inputs[2].default_value = .62; r1.inputs[3].default_value = .10; r1.inputs[4].default_value = .42; k(n1.outputs[0], r1.inputs[0]); k(r1.outputs[0], b.inputs['Roughness'])
    e = mixc.color_ramp.elements; e[0].position, e[0].color = .3, (.010, .013, .026, 1); e[1].position, e[1].color = .7, (.030, .036, .062, 1); k(n2.outputs[0], mixc.inputs[0]); k(mixc.outputs[0], b.inputs['Base Color']); bump.inputs['Strength'].default_value = .16; bump.inputs['Distance'].default_value = .02; k(n2.outputs[0], bump.inputs['Height']); k(bump.outputs[0], b.inputs['Normal']); return m


R = PLAN['road']; side = lambda p, x, h=0: to(p[0] + math.cos(p[3]) * x, p[1] + h, p[2] + math.sin(p[3]) * x)
def strip(name, xs, mat, only=lambda p: True):
    V, Q = [], []
    for i, p in enumerate(R):
        V += [side(p, x, h) for x, h in xs]; n = len(xs)
        if i and only(p) and only(R[i - 1]): Q += [((i - 1) * n + j, (i - 1) * n + j + 1, i * n + j + 1, i * n + j) for j in range(n - 1)]
    return L.mesh(name, V, Q, mat)


strip('road', [(x, 0) for x in (-6, -3, 0, 3, 6)], wet()); out = lambda p: p[4] != 1
for q in (-1, 1): strip(f'walk{q}', [(q * x, h) for x, h in ((6.0, .02), (6.25, .30), (10, .30), (18, .1), (40, -6))], F.wool('#5C5A66'), out); L.tube(f'curb{q}', [side(p, q * 6.05, .16) for p in R], .20, F.wool('#D9CDB6'), res=6)
D = [(side(R[i], 0, .03), side(R[i + 1], 0, .03)) for i in range(0, len(R) - 1, 3)]; F.rods('dash', D, .07, '#F3E6CF', thread=False)
arc = [(math.cos(PI * i / 24) * 7.2, 1.05 + math.sin(PI * i / 24) * 7.2) for i in range(25)]; strip('bore', [(7.2, 0), *arc, (-7.2, 0)], F.wool('#3A4668'), lambda p: p[4] == 1)
T_ = [p for p in R if p[4] == 1]; bulb = L.glow('tun', '#FFBE74', 9)
for i in range(0, len(T_), 5):
    for x in (-4.9, 4.9): p = side(T_[i], x, 6.5); L.ball('tb', .24, bulb, None, p, (1, 1, 1), 20, 12); l = L.lamp('tl', 'POINT', 130, (1, .62, .30), loc=p + Vector((0, 0, -.5))); l.data.shadow_soft_size = .3; l.visible_camera = False
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam; cam.data.sensor_fit = 'VERTICAL'; cam.rotation_mode = 'QUATERNION'; last = None
for f, c in enumerate(PLAN['cams'], 1):
    e, a = to(*c['eye']), to(*c['aim']); cam.location = e; q = (a - e).to_track_quat('-Z', 'Y'); q = q if last is None or last.dot(q) >= 0 else -q; last = q.copy(); cam.rotation_quaternion = q; cam.data.angle_y = math.radians(c['fov']); cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_quaternion', frame=f); cam.data.keyframe_insert('lens', frame=f)
s.frame_start, s.frame_end = 1, len(PLAN['cams']); d = os.path.join(OUT, 'film'); os.makedirs(d, exist_ok=True); s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = 96; print('세웠다', f'{time.time() - t0:.0f}s', len(PLAN['items']), flush=True)
for f in (range(1, s.frame_end + 1, 60) if '--네장' in ARG else range(1, s.frame_end + 1)):
    s.frame_set(f); s.render.filepath = os.path.join(d, f'{f:04d}.jpg'); t1 = time.time(); bpy.ops.render.render(write_still=True)
    if f % 20 == 1: print('장', f, f'{time.time() - t1:.1f}s', f'{time.time() - t0:.0f}s', flush=True)
print('다 구웠다', f'{time.time() - t0:.0f}s', flush=True)
