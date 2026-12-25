# 숨 하나가 젤리 한 덩이. 속이 비치고 겉에 짧은 윤기가 맺히는 젤리를 까만 바닥에 놓고 경로 추적으로 굽는다.
# 브라우저는 이 그림을 그대로 쓰고, 모양만 말랑하게 휜다. 카메라에 원근이 없고 빛이 옆으로 달라지지 않아서(아주 긴 창과 끝없이 먼 창) 옆으로 흘려도 맞다.
#   blender -b --factory-startup -P bake_jelly.py -- <나갈 폴더> <이름,이름|무리> [샘플] [배율]
# 이름: one-<장면>   한 숨짜리 덩이(첫 화면, 그리고 세션의 처음과 끝)
#       run-<숨칸>   끝없이 이어지는 한 주기(세션). 숨칸 = reset-a, reset-b, focus, recover, sleep
#       hill-<장면>  오른쪽으로 천천히 오르는 덩이(끝 화면)
#       bar-<장면>   옆으로 누운 젤리 막대(소리의 크기)
#       ball-<장면>  흰 구슬(젤리의 빛깔이 아래에 되비친다)
#       ref-<장면>   구슬까지 앉힌 본보기. 화면과 나란히 놓고 맞춰 볼 때 쓴다
# 몸은 b-<이름>.png(투명 바탕), 바닥에 고인 빛은 f-<이름>.png로 따로 나온다.
# 앱은 2026-12-25에 세 방(커튼, 가야금, 노야)으로 바뀌어 이 젤리를 쓰지 않는다. 소개서의 장면을 다시 구울 때만 젤리장면.py가 부른다
import bpy, bmesh, sys, math, os, re, json, time
from mathutils import Vector

ARG = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(ARG[0]); SPP = int(ARG[2]) if len(ARG) > 2 else 128; SCALE = float(ARG[3]) if len(ARG) > 3 else 1.0
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
SRC = open(os.path.join(HERE, 'shape.mjs'), encoding='utf-8').read()
S = json.loads(re.search(r'/\*표\*/(.*?)/\*끝\*/', SRC, re.S).group(1))
os.makedirs(OUT, exist_ok=True)
EL = math.radians(S['elevation']); CE, SE = math.cos(EL), math.sin(EL)
FLOOR_GAIN = 0.8      # 바닥에 고인 빛은 어두워서 조금 밝게 담고, 화면에서 도로 낮춘다. 많이 올리면 제 빛깔이 하얗게 날아간다

#          살빛, 빛이 살 속을 가는 거리(빨강, 초록, 파랑), 노출, 등의 빛깔
SCENES = {
    'reset': ('#4F93A1', (.7, 1.26, 1.44), -3.25, '#EEF9FF'),
    'focus': ('#7C8A94', (1.1, 1.3, 1.4), -3.2, '#EEF9FF'),
    'recover': ('#6E9A8B', (.98, 1.36, 1.22), -3.4, '#EEF9FF'),
    'sleep': ('#99798A', (1.3, 1.2, 1.27), -3.25, '#FAF7F6'),
}
# 옆으로 끝없이 긴 창은 [뒤로, 위로, 폭, 세기, 겨누는 높이]. sky는 머리 위, back은 뒤, front는 앞에서 비춘다.
# pool = 젤리가 딛고 선 바닥에 고인 빛. 속을 지나 올라와 밑동이 맑게 빛나고 비탈의 가장자리에 두께가 드러난다. 진짜 젤리와 불투명한 고무를 가르는 빛이다.
# 먼 창(panes)은 [방향, 가로와 세로의 절반(탄젠트), 세기, 가장자리의 무름]. 가장자리가 부드럽게 스러지는 창 하나가 겉에 짧은 윤기로 맺힌다.
# shine = 윤기가 나타나기 시작하는 높이와 다 나타나는 높이. 봉우리에만 맺히고 골짜기에는 맺히지 않는다.
# 그 밖의 겉은 아무것도 되비추지 않는다. 밑동에 형광등 같은 띠가 서지 않고 속의 빛이 고르게 밝아진다
JELLY = dict(view='Khronos PBR Neutral', rough=.22, trans=.22, sss=.9, coat=(.9, .05), sky=(7, 10, 5, 7000, 1.6), back=(9, 5.5, 2.5, 42000, 1.6), front=(-9, 1.5, 3, 12000, .5), pool=9, sun=0,
             panes=[((-.3, .35, .88), .34, .13, 90, .4)], shine=(1.9, 2.9), floor=(.4, .4))
# 겉이 곧을수록 같은 창이 흰 줄처럼 길게 늘어난다. 세션의 긴 봉우리와 끝 화면의 비탈에는 좁은 창을 쓰고, 막대에는 창을 옆으로 옮겨 둥근 어깨에만 짧게 맺히게 한다
WAVE = {**JELLY, 'panes': [((-.22, .35, .88), .17, .13, 90, .4)]}
LONG = {**JELLY, 'panes': [((-.17, .35, .88), .15, .13, 90, .4)]}
BAR = {**JELLY, 'sky': (7, 10, 5, 20000, 1.6), 'panes': [((-.62, .1, .78), .3, .18, 90, .4)], 'shine': None}
# 구슬은 만지는 것이라 희고 결이 곱다. 윤기 없이 위에서 고르게 비추고, 젤리를 마주 본 오른쪽 아래에는 젤리의 빛깔이 비쳐 든다(glow)
PEARL = dict(view='Khronos PBR Neutral', ev=-1.35, lamp='#FCFAF8', rough=.3, trans=.3, sss=1.1, coat=(.5, .14), sky=(0, 14, 10, 90000, 1.6), back=(9, 3.5, 3, 16000, 1.0), front=(-9, 3, 4, 16000, 1.6), pool=0, glow=7, sun=2.4, panes=[], shine=None, floor=(.45, .35))
RUNS = {'reset-a': ('reset', 'sigh'), 'reset-b': ('reset', 'even'), 'focus': ('focus', 'focus'), 'recover': ('recover', 'even'), 'sleep': ('sleep', 'sleep')}


def every():
    for s in SCENES: yield f'one-{s}'
    for r in RUNS: yield f'run-{r}'
    for s in SCENES:
        yield f'hill-{s}'; yield f'bar-{s}'; yield f'ball-{s}'


def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v) + (1.0,)


def put(n, k, v):
    if k in n.inputs: n.inputs[k].default_value = v


def bsdf(m): return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def breath(cycle, soft, loop):
    """초 단위 숨의 양. 이음매는 soft초만큼 둥글린다(젤리 화면의 셈과 같다)"""
    L = sum(c[0] for c in cycle); w = [math.exp(-.5 * ((i - 8) / 3) ** 2) for i in range(17)]; ws = sum(w)

    def raw(t):
        if loop: t %= L
        elif t <= 0 or t >= L: return 0.0
        for d, f, e in cycle:
            if t < d: return f + (e - f) * (1 - math.cos(math.pi * t / d)) / 2
            t -= d
        return cycle[-1][2]
    smooth = lambda t: sum(k * raw(t + (i - 8) / 3 * soft) for i, k in enumerate(w)) / ws
    peak = sum(d for d, f, e in cycle if e >= f)                          # 둥글리며 밀린 봉우리를 들숨이 끝나는 초로 되돌린다
    alone, loop = loop, True; late = max((i / 200 - .6 for i in range(241)), key=lambda d: smooth(peak + d)); loop = alone
    ease = lambda k: 0 if k <= 0 else (1 - math.cos(math.pi * k)) / 2
    return lambda t: smooth(t + late * ease(t / peak if t < peak else (L - t) / (L - peak)))


def form(kind, key):
    """덩이의 왼쪽 끝, 오른쪽 끝, 높이, 끝을 둥글리는 식, 앞뒤 두께, 화면에 담을 가로"""
    side = S['frame']['side']; base = S['base']
    if kind == 'bar':
        d = S['bar']
        return 0.0, d['length'], (lambda x: d['height']), (d['cap'], d['capRound']), d['depth'], (-d['side'], d['length'] + d['side'])
    amp = S['amp']; ends = (S['cap'], S['capRound'])
    if kind == 'hill':
        s = S['slope']; W = S['left'] + S['span'] + S['right']

        def climb(x):                                                    # shape.mjs의 slopeValue와 같은 셈
            up = x < s['to']; k = min(1, max(0, (x - s['from']) / (s['to'] - s['from']) if up else (s['end'] - x) / (s['end'] - s['to']))); low = s['low'] if up else s['skirt']
            return low + (s['low'] + s['rise'] - low) * k * k * (3 - 2 * k)
        w = [math.exp(-.5 * (i / 3) ** 2) for i in range(-8, 9)]; h = lambda x: base + amp * sum(k * climb(x + i / 3 * s['soft']) for i, k in zip(range(-8, 9), w)) / sum(w)
        return 0.0, W, h, ends, S['depth'], (-side, W + side)
    cyc = S['cycles'][RUNS[key][1] if kind == 'run' else S['scenes'][key]]; sec = sum(s[0] for s in cyc)
    k = S['run'] if kind == 'run' else S['span'] / sec; L = sec * k
    v = breath(cyc, S['soft'], kind == 'run'); h = lambda x: base + amp * v(x / k)
    if kind == 'run': return -L, 2 * L, h, None, S['depth'], (0.0, L)
    return -S['left'], L + S['right'], h, ends, S['depth'], (-S['left'] - side, L + S['right'] + side)


def body_mesh(xa, xb, high, ends, depth, dent=None):
    p = S['round']; waist, hip, curl = S['belly']; NA = 160; ring = []
    for j in range(NA):
        th = 2 * math.pi * j / NA; c, s = math.cos(th), math.sin(th)
        ring.append((math.copysign(abs(c) ** (2 / p), c), math.copysign(abs(s) ** (2 / p), s)))
    n = 560 if ends else 1100; xs = []
    if ends:                                                             # 끝으로 갈수록 촘촘하게
        cap = ends[0]; m = 64
        xs += [xa + cap * (i / m) ** 2 for i in range(m)]; inner = n - 2 * m
        xs += [xa + cap + (xb - xa - 2 * cap) * i / inner for i in range(inner)] if xb - xa > 2 * cap + 1e-6 else []
        xs += [xb - cap * (1 - i / m) ** 2 for i in range(m + 1)]
    else: xs = [xa + (xb - xa) * i / n for i in range(n + 1)]

    def round_off(x):
        if not ends: return 1.0
        out = 1.0
        for s in ((xa + ends[0] - x) / ends[0], (x - xb + ends[0]) / ends[0]):
            if s > 0: out = min(out, max(0.0, 1 - s ** ends[1]) ** (1 / ends[1]))
        return max(out, 1e-3)
    vs = []; fs = []
    for x in xs:
        k = round_off(x); h = high(x) * k; zc = min(waist, hip * h)
        for cy, sy in ring:
            z = zc + (h - zc) * sy if sy >= 0 else zc + zc * curl * sy
            y = depth / 2 * cy * k; z = max(z, 0.0)
            vs.append((x, y, z - (dent(x, y) * max(0.0, min(1.0, (z / h - .45) / .4)) if dent else 0)))
    N = len(xs) - 1
    for i in range(N):
        for j in range(NA):
            q = i * NA + j; r = i * NA + (j + 1) % NA; fs.append((q, r, r + NA, q + NA))
    fs.append(tuple(reversed(range(NA)))); fs.append(tuple(range(N * NA, N * NA + NA)))
    me = bpy.data.meshes.new('body'); me.from_pydata(vs, [], fs); me.update(); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for q in me.polygons: q.use_smooth = True
    return me


def panes(world, table):
    """끝없이 먼 곳에 떠 있는 네모난 창들. 가까운 등과 달리 젤리의 어느 자리에서나 같은 모양으로 맺힌다"""
    nt = world.node_tree; N = nt.nodes; K = nt.links; where = N.new('ShaderNodeTexCoord').outputs['Generated']; total = None

    def mth(op, *v):
        q = N.new('ShaderNodeMath'); q.operation = op
        for i, x in enumerate(v):
            if isinstance(x, (int, float)): q.inputs[i].default_value = x
            else: K.new(x, q.inputs[i])
        return q.outputs[0]

    def dot(v):
        q = N.new('ShaderNodeVectorMath'); q.operation = 'DOT_PRODUCT'; K.new(where, q.inputs[0]); q.inputs[1].default_value = v; return q.outputs['Value']
    for at, wide, high, power, soft in table:
        c = Vector(at).normalized(); u = Vector((1, 0, 0)); u = (u - c * u.dot(c)).normalized(); w = c.cross(u)
        ahead = dot(c); f = mth('MAXIMUM', ahead, .05)
        p = mth('POWER', mth('ABSOLUTE', mth('DIVIDE', dot(u), mth('MULTIPLY', f, wide))), 5.0); q = mth('POWER', mth('ABSOLUTE', mth('DIVIDE', dot(w), mth('MULTIPLY', f, high))), 5.0)
        m = N.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; K.new(mth('POWER', mth('ADD', p, q), .2), m.inputs['Value'])
        for k, v in {'From Min': 1 + soft, 'From Max': 1 - soft, 'To Min': 0, 'To Max': power}.items(): m.inputs[k].default_value = v
        one = mth('MULTIPLY', m.outputs['Result'], mth('GREATER_THAN', ahead, .05)); total = one if total is None else mth('ADD', total, one)
    path = N.new('ShaderNodeLightPath')                                   # 겉에 비친 창만 보이고 속을 지나온 빛에는 없다
    return mth('MULTIPLY', total, mth('MULTIPLY', path.outputs['Is Glossy Ray'], mth('LESS_THAN', path.outputs['Transmission Depth'], .5)))


def climb(nt, z, a, b, low, high):
    """높이 a에서 b로 오르는 동안 low에서 high로 부드럽게 바뀌는 값"""
    m = nt.nodes.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; nt.links.new(z, m.inputs['Value'])
    for k, v in {'From Min': a, 'From Max': b, 'To Min': low, 'To Max': high}.items(): m.inputs[k].default_value = v
    return m.outputs['Result']


def scene(skin, radius, exposure, lamp, mesh, middle, ball=None, rig=JELLY):
    sc = bpy.context.scene; col = sc.collection
    o = bpy.data.objects.new('body', mesh); col.objects.link(o); o.location.z = .004
    m = bpy.data.materials.new('jelly'); m.use_nodes = True; b = bsdf(m)
    for k, v in {'Base Color': lin(skin), 'Roughness': rig['rough'], 'Coat Weight': rig['coat'][0], 'Coat Roughness': rig['coat'][1], 'Subsurface Weight': 1.0, 'Subsurface Radius': radius, 'Subsurface Scale': rig['sss'], 'Subsurface Anisotropy': .3, 'IOR': 1.38, 'Emission Color': lin(skin), 'Emission Strength': rig.get('glow', 0)}.items(): put(b, k, v)
    b.subsurface_method = 'RANDOM_WALK'; mesh.materials.append(m); nt = m.node_tree
    if not rig['sun']: b.inputs['Specular IOR Level'].default_value = 0
    if rig['shine']:
        cut = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Position'], cut.inputs[0]); z = cut.outputs['Z']
        nt.links.new(climb(nt, z, *rig['shine'], 0, rig['coat'][0]), b.inputs['Coat Weight'])
    if rig['trans']:                                                      # 속이 비치는 몫. 들어갈 때는 꺾이기만 해 겉에 아무것도 비치지 않고, 속에서는 되비쳐 윤곽 안쪽에 두께가 보이는 밝은 줄이 돈다
        def lens(kind):
            g = nt.nodes.new(kind); g.inputs['Color'].default_value = tuple(math.sqrt(c) for c in lin(skin)); g.inputs['Roughness'].default_value = rig['rough']; g.inputs['IOR'].default_value = 1.38; return g.outputs[0]

        def blend(k, p, q):
            x = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(p, x.inputs[1]); nt.links.new(q, x.inputs[2])
            if isinstance(k, float): x.inputs[0].default_value = k
            else: nt.links.new(k, x.inputs[0])
            return x.outputs[0]
        clear = blend(nt.nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], lens('ShaderNodeBsdfRefraction'), lens('ShaderNodeBsdfGlass'))
        nt.links.new(blend(rig['trans'], b.outputs[0], clear), next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    lit = bpy.data.collections.new('lit'); lit.objects.link(o); s = None
    if ball:
        x, z, r = ball; bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=160, v_segments=80, radius=r); bmo = bpy.data.meshes.new('ball'); bm.to_mesh(bmo); bm.free()
        for q in bmo.polygons: q.use_smooth = True
        s = bpy.data.objects.new('ball', bmo); col.objects.link(s); s.location = (x, 0, z); lit.objects.link(s)
        m = bpy.data.materials.new('ball'); m.use_nodes = True; b = bsdf(m); bmo.materials.append(m)
        for k, v in {'Base Color': lin('#F6F5F2'), 'Roughness': .4, 'Subsurface Weight': 1.0, 'Subsurface Radius': (r * .9, r * .86, r * .82), 'Subsurface Scale': .8, 'Coat Weight': .3, 'Coat Roughness': .22}.items(): put(b, k, v)
    fl = bpy.data.meshes.new('floor'); W = 200; fl.from_pydata([(-W, -W, 0), (W, -W, 0), (W, W, 0), (-W, W, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('floor', fl); col.objects.link(fo)
    m = bpy.data.materials.new('floor'); m.use_nodes = True; ground = bsdf(m); put(ground, 'Base Color', lin('#060606')); put(ground, 'Roughness', rig['floor'][0]); put(ground, 'Specular IOR Level', rig['floor'][1]); fl.materials.append(m)

    def table(pool):
        """몸을 구울 때는 젤리가 딛고 선 바닥에 빛이 고여 있어 밑동까지 속이 맑다. 바닥 빛을 구울 때는 꺼서 까만 바닥에 젤리의 빛만 남긴다"""
        own = lin(skin); put(ground, 'Emission Color', tuple(c * math.sqrt(v / max(own[:3])) for c, v in zip(lin(lamp)[:3], own)) + (1,)); put(ground, 'Emission Strength', pool)
    table(rig['pool'])

    def window(name, y, z, size, watt, at):                               # 옆으로 아주 긴 창
        l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size = 240; l.size_y = size; l.energy = watt; l.color = lin(lamp)[:3]
        w = bpy.data.objects.new(name, l); col.objects.link(w); w.location = (middle, y, z); w.visible_camera = False; w.visible_glossy = False
        w.rotation_euler = (Vector((middle, 0, at)) - Vector((middle, y, z))).to_track_quat('-Z', 'Y').to_euler(); w.light_linking.receiver_collection = lit
    for k in ('sky', 'back', 'front'):
        if rig.get(k): window(k, *rig[k])
    if rig['sun']:                                                        # 왼쪽 위 앞의 아주 먼 둥근 등
        d = bpy.data.lights.new('sun', 'SUN'); d.angle = math.radians(42); d.energy = rig['sun']; d.color = lin('#EEF9FF')[:3]
        u = bpy.data.objects.new('sun', d); col.objects.link(u); u.rotation_euler = Vector((.95, 1.05, -1.25)).to_track_quat('-Z', 'Y').to_euler(); u.light_linking.receiver_collection = lit
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
    n = next(x for x in wd.node_tree.nodes if x.type == 'BACKGROUND'); n.inputs[0].default_value = lin('#F4FAFF'); n.inputs[1].default_value = 0
    if rig['panes']: wd.node_tree.links.new(panes(wd, rig['panes']), n.inputs[1])
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for q in pr.devices: q.use = q.type == 'OPTIX'
    cy = sc.cycles; cy.device = 'GPU'; cy.samples = SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .008; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 24; cy.transmission_bounces = 16; cy.diffuse_bounces = 5; cy.glossy_bounces = 6; cy.caustics_refractive = True; cy.caustics_reflective = False; cy.sample_clamp_indirect = 8
    sc.view_settings.view_transform = rig['view']; sc.view_settings.look = 'AgX - Medium High Contrast' if rig['view'] == 'AgX' else 'None'; sc.view_settings.exposure = exposure
    sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '16'
    return sc, col, o, fo, table


def shoot(sc, col, x0, x1, y0, y1, W, path, alpha):
    """화면의 [x0, x1] x [y0, y1](단위)를 가로 W점으로 찍는다"""
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = x1 - x0; cam.clip_end = 400
    c = bpy.data.objects.new('c', cam); col.objects.link(c); at = Vector(((x0 + x1) / 2, 0, (y0 + y1) / 2 / CE))
    c.location = at + Vector((0, -CE * 60, SE * 60)); c.rotation_euler = (math.radians(90) - EL, 0, 0); sc.camera = c
    sc.render.resolution_percentage = 100; sc.render.resolution_x = W; sc.render.resolution_y = max(8, round(W * (y1 - y0) / (x1 - x0)))
    sc.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'; sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def run(name):
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); name, *tune = name.split('@'); kind, key = name.split('-', 1); F = S['frame']
    if tune:      # 색 겨루기: ref-sleep@1@8F5F78@1.5/.9/1.2@-.9  (번호, 살빛, 빛이 가는 거리, 노출)
        SCENES[key] = ('#' + tune[1], tuple(float(v) for v in tune[2].split('/')), float(tune[3]), SCENES[key][3]); name += '@' + tune[0]
    if kind in ('ball', 'ref'):
        xa, xb, high, ends, depth, (x0, x1) = form('one', key); R = S['ball']; bx = S['seat']; sink = .3 * R

        def dent(x, y):
            r2 = ((x - bx) ** 2 + y * y) / (1.55 * R) ** 2; return sink * 1.02 * (1 - .35 * r2) * math.exp(-r2)
        z = high(bx) - sink + R; skin, radius, ev, lamp = SCENES[key]; rig = PEARL if kind == 'ball' else JELLY
        sc, col, o, fo, table = scene(skin, radius, rig.get('ev', ev), rig.get('lamp', lamp), body_mesh(xa, xb, high, ends, depth, dent), (xa + xb) / 2, (bx, z, R), rig)
        if kind == 'ball':
            o.visible_camera = False; fo.visible_camera = False; q = R * 1.06; mid = z * CE
            shoot(sc, col, bx - q, bx + q, mid - q, mid + q, 320, os.path.join(OUT, f'b-{name}.png'), True)
        else:
            sc.render.film_transparent = False; shoot(sc, col, x0, x1, F['floorBottom'], F['top'], round(S['pixels'] * SCALE), os.path.join(OUT, f'{name}.png'), False)
    else:
        W = round((S['bar'] if kind == 'bar' else S)['pixels'] * SCALE)
        xa, xb, high, ends, depth, (x0, x1) = form(kind, key); look = SCENES[RUNS[key][0] if kind == 'run' else key]
        sc, col, o, fo, table = scene(*look, body_mesh(xa, xb, high, ends, depth), (xa + xb) / 2, rig={'run': WAVE, 'hill': LONG, 'bar': BAR}.get(kind, JELLY))
        fo.visible_camera = False
        shoot(sc, col, x0, x1, F['bottom'], F['top'], W, os.path.join(OUT, f'b-{name}.png'), True)
        table(0); fo.visible_camera = True; o.visible_camera = False; sc.view_settings.exposure += FLOOR_GAIN; sc.cycles.samples = max(32, SPP // 2)
        shoot(sc, col, x0, x1, F['floorBottom'], F['floorTop'], W // 2, os.path.join(OUT, f'f-{name}.png'), False)
    print('구움', name, round(time.time() - t0, 1), flush=True)


names = []
for n in ARG[1].split(','): names += list(every()) if n == '전부' else [k for k in every() if n.endswith('*') and k.startswith(n[:-1])] or [n]
for n in names: run(n)
