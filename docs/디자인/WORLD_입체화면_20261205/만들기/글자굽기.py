# WORLD 「오늘 한 장」 글자 조형물을 굽는다(2026-12-05).
# 글자마다 빛을 따로 구워 두면, 앱에서 목소리에 맞춰 한 글자씩 켜고 그 빛이 젖은 길까지 번지게 섞을 수 있다.
#   blender -b --factory-startup -P 글자굽기.py -- <설정.json>   (설정은 설정짓기.py가 만든다)
# 굽는 것(passes): amb@시간대(하늘빛만 받은 글자, 투명 바탕) · refl@시간대(젖은 길에 비친 글자) · cov(비친 자리) · shad@시간대(길에 지는 그림자)
#                  each(글자 하나씩 켠 빛: l00 = 글자, f00 = 길) · snoweach(눈길에 퍼지는 빛) · one:3(그 글자만)
import bpy, math, os, sys, json, time
import numpy as np
from mathutils import Vector, Matrix

cfg = json.load(open(sys.argv[sys.argv.index('--') + 1], encoding='utf-8'))
OUT = cfg['out']; os.makedirs(OUT, exist_ok=True)
W, H = cfg['width'], cfg['height']
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; col = scene.collection
font = bpy.data.fonts.load(cfg['font'])
rng = np.random.default_rng(11)
MAT = cfg.get('mat', 'soft')


def lin(hexs):
    h = hexs.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


def sign_glyph(ch, size, name):
    """서울 거리의 간판 글자(12-05 맹검 3회 「부풀린 플라스틱 간판」 뒤): 반듯한 얼굴과 깊은 옆면, 얼굴 둘레에는 얇게 깎은 테.
    얼굴(재질 0)만 앞을 보고, 테 · 옆 · 뒤(재질 1)는 짙은 금속이다. 모서리는 날카롭게 나눠 빛이 가는 선으로만 맺힌다."""
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = ch; cu.size = size; cu.font = font
    cu.extrude = cfg.get('extrude', 0.07) * size; cu.bevel_depth = cfg.get('bevel', 0.009) * size; cu.bevel_resolution = 2; cu.resolution_u = 12; cu.offset = 0.0
    t = bpy.data.objects.new(name + '.c', cu); col.objects.link(t)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(dg)); bpy.data.objects.remove(t)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    me.transform(Matrix.Rotation(math.radians(90), 4, 'X'))
    for p in me.polygons: p.material_index = 0 if p.normal.y < -0.985 else 1
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(cfg.get('sharp', 28)))
    return o


def glyph(ch, size, name):
    """통통하게 부푼 글자. 획 안쪽으로 줄인 뒤 크게 굴려 부풀리고 한 덩어리로 녹인다."""
    if MAT == 'sign': return sign_glyph(ch, size, name)
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = ch; cu.size = size; cu.font = font
    cu.extrude = cfg.get('extrude', 0.085) * size; cu.bevel_depth = cfg.get('bevel', 0.046) * size; cu.bevel_resolution = 6; cu.resolution_u = 20
    cu.offset = cfg.get('offset', -0.034) * size
    t = bpy.data.objects.new(name + '.c', cu); col.objects.link(t)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(dg)); bpy.data.objects.remove(t)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = 0.0075 * size
    s = o.modifiers.new('s', 'SMOOTH'); s.factor = 0.55; s.iterations = cfg.get('smooth', 18)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
    me.transform(Matrix.Rotation(math.radians(90), 4, 'X'))
    for p in me.polygons: p.use_smooth = True
    return o


# ── 글자 쌓기: 줄마다 키를 맞추고 글자 사이를 고르게 띄운 뒤, 정한 폭에 맞춰 아래 줄 위에 얹는다 ──
def bounds(o):
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    return co.min(0), co.max(0)


letters = []
z = 0.0; GAP = cfg.get('gap', 0.012)
for row in reversed(cfg['rows']):
    line = []; size = row['size']
    for ch in row['text'].replace(' ', ''): line.append(glyph(ch, size, f"L{ch}{len(letters)}{len(line)}"))
    tall = max(bounds(o)[1][2] - bounds(o)[0][2] for o in line)
    for o in line:                                   # 키 맞추기(최대 22%까지만 늘린다)
        mn, mx = bounds(o); k = min(1.22, tall / (mx[2] - mn[2])); o.data.transform(Matrix.Translation((-(mn[0] + mx[0]) / 2, 0, -mn[2]))); o.data.transform(Matrix.Diagonal((1, 1, k, 1)))
    ws = [bounds(o)[1][0] - bounds(o)[0][0] for o in line]
    sg = cfg.get('letterGap', 0.075) * size; spaces = [i for i, c in enumerate(row['text']) if c == ' ']
    after = {p - k - 1 for k, p in enumerate(spaces)}   # 이 글자 뒤에 띄어쓰기
    total = sum(ws) + sg * (len(line) - 1) + 0.30 * size * len(after)
    k = row['width'] / total if row.get('width') else 1.0
    x = row['x']
    for i, o in enumerate(line):
        o.data.transform(Matrix.Diagonal((k, k, k, 1)))
        w_ = ws[i] * k; o.location = (x + w_ / 2, 0, z); x += w_ + sg * k + (0.30 * size * k if i in after else 0)
        o.rotation_euler = (0, 0, math.radians(rng.uniform(-1.4, 1.4))); o['ch'] = next(c for j, c in enumerate(row['text'].replace(' ', '')) if j == i); o.data.update()
        o['row'] = len(cfg['rows']) - 1 - len(letters); o['size'] = float(size); o['tall'] = float(tall); o['k'] = float(k)
    z += tall * k + GAP
    letters.append(line)
letters = [o for line in reversed(letters) for o in line]   # 읽는 차례
# 소리 글자(12-05, 학교로 옮기며): 소리가 바뀌는 음절마다 바뀐 글자(정류장의 류 → 뉴)를 그 글자와 같은 줄 크기 · 키 · 배율로 지어
# 제자리 글자의 한가운데, 같은 높이와 기울기에 세운다. 평소에는 숨기고 소리판(ambv · one:<칸>)에서만 제자리 글자 대신 보인다
VAR = []
for v in cfg.get('variants', []):
    src = letters[v['i']]; o = glyph(v['to'], src['size'], f"V{v['to']}{v['cell']}")
    mn, mx = bounds(o); kz = min(1.22, src['tall'] / (mx[2] - mn[2]))
    o.data.transform(Matrix.Translation((-(mn[0] + mx[0]) / 2, 0, -mn[2]))); o.data.transform(Matrix.Diagonal((1, 1, kz, 1)))
    o.data.transform(Matrix.Diagonal((src['k'], src['k'], src['k'], 1)))
    o.location = src.location.copy(); o.rotation_euler = src.rotation_euler.copy(); o.data.update()
    o['ch'] = v['to']; o['of'] = v['i']; o['g'] = v['g']; o['row'] = src['row']; o['size'] = src['size']; o['tall'] = src['tall']; o['k'] = src['k']
    VAR.append(o)
for o in letters + VAR: bpy.context.view_layer.update()
print('글자', ''.join(o['ch'] for o in letters), '키', round(z, 3), '소리 글자', ''.join(o['ch'] for o in VAR))


# ── 재질 ──
def soft_mat(name):
    """말랑한 실리콘 등: 우윳빛 속살, 부드러운 겉. 켜는 세기는 glow 값으로 바꾼다."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; out = nt.nodes['Material Output']
    b.inputs['Base Color'].default_value = (*lin(cfg.get('tint', '#F3E7D3')), 1)
    b.inputs['Roughness'].default_value = 0.42; b.inputs['IOR'].default_value = 1.42; b.inputs['Specular IOR Level'].default_value = 0.42
    b.inputs['Subsurface Weight'].default_value = 1.0; b.inputs['Subsurface Radius'].default_value = (1.0, 0.72, 0.5); b.inputs['Subsurface Scale'].default_value = 0.07
    b.inputs['Coat Weight'].default_value = 0.12; b.inputs['Coat Roughness'].default_value = 0.28
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 60; nz.inputs['Detail'].default_value = 3
    tc = nt.nodes.new('ShaderNodeTexCoord'); bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.05; bp.inputs['Distance'].default_value = 0.004
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector']); nt.links.new(nz.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (1, 1, 1, 1)
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'
    mr.inputs[1].default_value = 0.05; mr.inputs[2].default_value = 0.95; mr.inputs[3].default_value = 1.0; mr.inputs[4].default_value = 0.30
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.name = 'glow'; mu.inputs[1].default_value = 0.0
    ad = nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(lw.outputs['Facing'], mr.inputs[0]); nt.links.new(mr.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], e.inputs['Strength'])
    nt.links.new(b.outputs[0], ad.inputs[0]); nt.links.new(e.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], out.inputs['Surface'])
    return m


def sign_mats(i):
    """간판 글자의 두 재질. 얼굴은 맑은 막을 씌운 우윳빛 아크릴로, 꺼져 있으면 저녁 하늘과 가로등이 비치고
    켜면 속의 등이 얼굴 전체를 고르게 밝힌다(glow). 테와 옆면은 짙은 청동빛 알루미늄이라 빛은 모서리 선으로만 맺힌다."""
    f = bpy.data.materials.new(f'face{i}'); f.use_nodes = True; nt = f.node_tree; b = nt.nodes['Principled BSDF']; out = nt.nodes['Material Output']
    b.inputs['Base Color'].default_value = (*lin(cfg.get('face', '#EDE6DA')), 1)
    b.inputs['Roughness'].default_value = 0.34; b.inputs['IOR'].default_value = 1.49; b.inputs['Specular IOR Level'].default_value = 0.45
    b.inputs['Subsurface Weight'].default_value = 0.4; b.inputs['Subsurface Radius'].default_value = (1.0, 0.78, 0.55); b.inputs['Subsurface Scale'].default_value = 0.015
    b.inputs['Coat Weight'].default_value = cfg.get('coat', 0.55); b.inputs['Coat Roughness'].default_value = 0.05
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (1, 1, 1, 1)
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.name = 'glow'; mu.inputs[0].default_value = 1.0; mu.inputs[1].default_value = 0.0
    ad = nt.nodes.new('ShaderNodeAddShader'); nt.links.new(mu.outputs[0], e.inputs['Strength'])
    nt.links.new(b.outputs[0], ad.inputs[0]); nt.links.new(e.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], out.inputs['Surface'])
    r = bpy.data.materials.new(f'side{i}'); r.use_nodes = True; rb = r.node_tree.nodes['Principled BSDF']
    rb.inputs['Base Color'].default_value = (*lin(cfg.get('side', '#6A5644')), 1); rb.inputs['Metallic'].default_value = 1.0
    rb.inputs['Roughness'].default_value = cfg.get('sideRough', 0.3)
    return f, r


def felt_mat(name, hair):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; out = nt.nodes['Material Output']
    rgb = lin(cfg.get('tint', '#EADBC2'))
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*[c * (0.80 if hair else 0.70) for c in rgb], 1); ramp.color_ramp.elements[1].color = (*[min(1, c * 1.14) for c in rgb], 1)
    b.inputs['Roughness'].default_value = 0.92; b.inputs['Specular IOR Level'].default_value = 0.08
    b.inputs['Sheen Weight'].default_value = 0.4; b.inputs['Sheen Roughness'].default_value = 0.55
    if hair:
        src = nt.nodes.new('ShaderNodeHairInfo').outputs['Random']
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 0.5
        nt.links.new(ramp.outputs['Color'], tr.inputs['Color']); nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); last = mx.outputs[0]
    else:
        tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 34; nz.inputs['Detail'].default_value = 6
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector']); src = nz.outputs['Fac']; last = b.outputs[0]
        b.inputs['Subsurface Weight'].default_value = 0.5; b.inputs['Subsurface Radius'].default_value = (1, 0.7, 0.45); b.inputs['Subsurface Scale'].default_value = 0.05
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (1, 1, 1, 1)
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs[1].default_value = 0.05; mr.inputs[2].default_value = 0.95; mr.inputs[3].default_value = 1.0; mr.inputs[4].default_value = 0.30
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.name = 'glow'; mu.inputs[1].default_value = 0.0
    if hair:
        mr.inputs[0].default_value = 0.0; mr.inputs[3].default_value = 0.8
    else:
        nt.links.new(lw.outputs['Facing'], mr.inputs[0])
    ad = nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(mr.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], e.inputs['Strength'])
    nt.links.new(last, ad.inputs[0]); nt.links.new(e.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], out.inputs['Surface'])
    nt.links.new(src, ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    if hair and hasattr(m, 'cycles'):
        try: m.cycles.emission_sampling = 'NONE'
        except Exception: pass
    return m


def fibers(o, name, mat, count, keys, length, radius, lift, stand, scale):
    me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
    ti = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('vertices', ti); ti = ti.reshape(-1, 3)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    no = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', no); no = no.reshape(-1, 3)
    a, b, c = co[ti[:, 0]], co[ti[:, 1]], co[ti[:, 2]]
    cum = np.cumsum(np.linalg.norm(np.cross(b - a, c - a), axis=1)); cum /= cum[-1]
    k = np.searchsorted(cum, rng.random(count)); u, v = rng.random(count), rng.random(count)
    f = u + v > 1; u[f], v[f] = 1 - u[f], 1 - v[f]; w = 1 - u - v
    P = a[k] * w[:, None] + b[k] * u[:, None] + c[k] * v[:, None]
    N = no[ti[k, 0]] * w[:, None] + no[ti[k, 1]] * u[:, None] + no[ti[k, 2]] * v[:, None]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    R = rng.normal(size=(count, 3)); T = R - N * (R * N).sum(1, keepdims=True); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
    B = np.cross(N, T); L = rng.uniform(*length, count) * scale; ben = rng.uniform(-1.7, 1.7, count); lf = rng.uniform(*lift, count) * scale; st = rng.uniform(*stand, count) * scale
    pos = np.empty((count, keys, 3), np.float32); x = np.zeros(count); y = np.zeros(count)
    for i in range(keys):
        t = i / (keys - 1)
        if i:
            ang = ben * t + 0.6 * np.sin(6.28 * (t + ben)); x = x + L / (keys - 1) * np.cos(ang); y = y + L / (keys - 1) * np.sin(ang)
        sag = (x * x + y * y) / (0.11 * scale)      # 굽은 모서리에서 뜨지 않게 겉으로 눕힌다
        pos[:, i] = P + T * x[:, None] + B * y[:, None] + N * (-0.001 * scale + lf * math.sin(math.pi * t) + st * t - np.minimum(sag, 0.010 * scale))[:, None]
    ra = np.repeat((rng.uniform(*radius, count) * scale)[:, None], keys, 1) * (1 - 0.62 * np.linspace(0, 1, keys) ** 2)
    data = bpy.data.hair_curves.new(name); data.add_curves([keys] * count)
    data.attributes['position'].data.foreach_set('vector', pos.reshape(-1))
    at = data.attributes.get('radius') or data.attributes.new('radius', 'FLOAT', 'POINT'); at.data.foreach_set('value', ra.astype(np.float32).reshape(-1))
    data.materials.append(mat); h = bpy.data.objects.new(name, data); col.objects.link(h); h.parent = o; return h


GLOW = []      # 글자마다 켜는 손잡이
parts = []     # 글자마다 화면에서 숨길 물체
for i, o in enumerate(letters + VAR):
    s = max(o.dimensions)
    if MAT == 'soft':
        m = soft_mat(f'soft{i}'); o.data.materials.append(m); GLOW.append([(m, 1.0)]); parts.append([o])
    elif MAT == 'sign':
        fm_, sm_ = sign_mats(i); o.data.materials.append(fm_); o.data.materials.append(sm_); GLOW.append([(fm_, 1.0)]); parts.append([o])
    else:
        m = felt_mat(f'felt{i}', False); hm = felt_mat(f'hair{i}', True); o.data.materials.append(m)
        a = fibers(o, f'mat{i}', hm, cfg.get('fib', 120000), 6, (0.045, 0.10), (0.0007, 0.0013), (0.0008, 0.0036), (0.0, 0.0012), s)
        b = fibers(o, f'halo{i}', hm, cfg.get('halo', 9000), 5, (0.03, 0.06), (0.0004, 0.0007), (0.002, 0.007), (0.004, 0.016), s)
        GLOW.append([(m, 1.0), (hm, cfg.get('hairglow', 0.5))]); parts.append([o, a, b])


snow_mat = bpy.data.materials.new('cap'); snow_mat.use_nodes = True; _b = snow_mat.node_tree.nodes['Principled BSDF']
_b.inputs['Base Color'].default_value = (0.95, 0.95, 0.96, 1); _b.inputs['Roughness'].default_value = 0.85; _b.inputs['Subsurface Weight'].default_value = 0.7; _b.inputs['Subsurface Scale'].default_value = 0.04
_n = snow_mat.node_tree.nodes.new('ShaderNodeTexNoise'); _n.inputs['Scale'].default_value = 55; _bp = snow_mat.node_tree.nodes.new('ShaderNodeBump'); _bp.inputs['Strength'].default_value = 0.35; _bp.inputs['Distance'].default_value = 0.01
snow_mat.node_tree.links.new(_n.outputs['Fac'], _bp.inputs['Height']); snow_mat.node_tree.links.new(_bp.outputs['Normal'], _b.inputs['Normal'])
CAPS = []


def snow_thick(x, y): return 0.74 + 0.16 * np.sin(x * 9.0 + 1.3) + 0.10 * np.sin(x * 23.0 + y * 11.0)


def snow_push(P, N, thick):
    """위를 보는 면은 위로 부풀고, 나머지는 살짝 들어가 글자 속에 숨는다(앱의 정점 셰이더와 같은 식)."""
    t = np.clip((N[:, 2] - 0.30) / 0.55, 0, 1); w_ = t * t * (3 - 2 * t)
    Q = P - N * (0.012 * (1 - w_))[:, None]; Q[:, 2] += thick * w_ * snow_thick(P[:, 0], P[:, 1]); return Q


SNOWY = any(p.endswith('@snow') or p == 'snoweach' for p in cfg['passes'])
for o in VAR: o['thick'] = float(cfg.get('snowthick', 0.056) * (0.45 + 0.55 * min(1.0, o.dimensions.z / 0.7)))
for i, o in enumerate(letters):
    if not SNOWY:
        o['thick'] = float(cfg.get('snowthick', 0.056) * (0.45 + 0.55 * min(1.0, o.dimensions.z / 0.7))); continue
    me = o.data.copy(); me.materials.clear(); me.materials.append(snow_mat); n = len(me.vertices)
    for p in me.polygons: p.material_index = 0          # 간판 글자는 재질이 둘이라, 눈 덮개는 모두 한 재질로 모은다
    P = np.empty(n * 3, np.float32); N = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', P); me.vertices.foreach_get('normal', N); P = P.reshape(-1, 3); N = N.reshape(-1, 3)
    o['thick'] = float(cfg.get('snowthick', 0.056) * (0.45 + 0.55 * min(1.0, o.dimensions.z / 0.7)))
    me.vertices.foreach_set('co', snow_push(P, N, o['thick']).astype(np.float32).reshape(-1)); me.update()
    cpo = bpy.data.objects.new(f'cap{i}', me); col.objects.link(cpo); cpo.location = o.location; cpo.rotation_euler = o.rotation_euler; cpo.hide_render = True; CAPS.append(cpo)


def glow(i, strength):
    for m, k in GLOW[i]: m.node_tree.nodes['glow'].inputs[1].default_value = strength * k


# ── 바닥(젖은 아스팔트) ──
bpy.ops.mesh.primitive_plane_add(size=80); fl = bpy.context.active_object; fl.name = 'floor'
fm = bpy.data.materials.new('wet'); fm.use_nodes = True; nt = fm.node_tree; fb = nt.nodes['Principled BSDF']
fb.inputs['Base Color'].default_value = (0.03, 0.032, 0.036, 1); fb.inputs['Roughness'].default_value = 0.17; fb.inputs['IOR'].default_value = 1.38
tc = nt.nodes.new('ShaderNodeTexCoord')
n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 1.6; n1.inputs['Detail'].default_value = 6
n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 48; n2.inputs['Detail'].default_value = 3
b1 = nt.nodes.new('ShaderNodeBump'); b1.inputs['Strength'].default_value = 0.18; b1.inputs['Distance'].default_value = 0.06
b2 = nt.nodes.new('ShaderNodeBump'); b2.inputs['Strength'].default_value = 0.10; b2.inputs['Distance'].default_value = 0.006
for n in (n1, n2): nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
nt.links.new(n1.outputs['Fac'], b1.inputs['Height']); nt.links.new(n2.outputs['Fac'], b2.inputs['Height']); nt.links.new(b1.outputs['Normal'], b2.inputs['Normal']); nt.links.new(b2.outputs['Normal'], fb.inputs['Normal'])
fl.data.materials.append(fm)

# ── 하늘과 빛(시간대마다 바꾼다) ──
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; wt = w.node_tree; bg = wt.nodes['Background']
g = wt.nodes.new('ShaderNodeValToRGB'); tcw = wt.nodes.new('ShaderNodeTexCoord'); sp = wt.nodes.new('ShaderNodeSeparateXYZ'); mp = wt.nodes.new('ShaderNodeMapRange')
mp.inputs[1].default_value = -0.25; mp.inputs[2].default_value = 0.9
wt.links.new(tcw.outputs['Generated'], sp.inputs[0]); wt.links.new(sp.outputs['Z'], mp.inputs[0]); wt.links.new(mp.outputs[0], g.inputs['Fac'])
el = g.color_ramp.elements; el[0].position = 0.0; el[1].position = 1.0; e2 = el.new(0.24)
mr2 = wt.nodes.new('ShaderNodeMapRange'); mr2.interpolation_type = 'SMOOTHSTEP'; mr2.inputs[1].default_value = -0.05; mr2.inputs[2].default_value = 0.85; wt.links.new(sp.outputs['Y'], mr2.inputs[0])
ab = wt.nodes.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; wt.links.new(sp.outputs['Z'], ab.inputs[0])
mr3 = wt.nodes.new('ShaderNodeMapRange'); mr3.interpolation_type = 'SMOOTHSTEP'; mr3.inputs[1].default_value = 0.0; mr3.inputs[2].default_value = 0.38; mr3.inputs[3].default_value = 1.0; mr3.inputs[4].default_value = 0.0; wt.links.new(ab.outputs[0], mr3.inputs[0])
mm = wt.nodes.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; wt.links.new(mr2.outputs[0], mm.inputs[0]); wt.links.new(mr3.outputs[0], mm.inputs[1])
mc = wt.nodes.new('ShaderNodeMix'); mc.data_type = 'RGBA'; wt.links.new(mm.outputs[0], mc.inputs[0]); wt.links.new(g.outputs['Color'], mc.inputs[6]); wt.links.new(mc.outputs[2], bg.inputs['Color'])
LIGHTS = []
for a in cfg['lights']:
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = a['size'][0]; l.size_y = a['size'][1]
    o = bpy.data.objects.new('a', l); col.objects.link(o); o.location = a['loc']; o.rotation_euler = (Vector(a['to']) - Vector(a['loc'])).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False; o.visible_glossy = False; LIGHTS.append(o)
sunl = bpy.data.lights.new('sun', 'SUN'); sunl.angle = math.radians(1.2); suno = bpy.data.objects.new('sun', sunl); col.objects.link(suno); suno.visible_glossy = False
NOW = None

# ── 거리 사진을 빛으로(12-05, 맹검 여섯 회차 내내 나온 「사진 위에 얹은 티」): 사진을 카메라 둘레의 하늘로 펼치고(카메라 뒤는 흐린 사진),
#    길에는 사진 속 길을 비춘다. 글자는 사진의 하늘, 창과 정류장 불빛, 길의 주황 반사에서 오는 빛을 받아 사진과 같은 빛 속에 선다 ──
ENV = cfg.get('env') or {}
LIGHTS_BY_TIME = {}


def _lin(v): return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def _blur(a, r):
    """상자 흐림을 세 번(가우스에 가깝다). a는 (높이, 너비, 3)."""
    for _ in range(3):
        for ax in (0, 1):
            b_ = np.moveaxis(a, ax, 0); n_ = b_.shape[0]
            p_ = np.concatenate([np.repeat(b_[:1], r + 1, 0), b_, np.repeat(b_[-1:], r, 0)], 0); s_ = np.cumsum(p_, 0, dtype=np.float64)
            a = np.moveaxis(((s_[2 * r + 1:] - s_[:n_]) / (2 * r + 1)).astype(np.float32), 0, ax)
    return a


def _samp(img, x, y):
    h_, w_ = img.shape[:2]; x = np.clip(x - 0.5, 0, w_ - 1.001); y = np.clip(y - 0.5, 0, h_ - 1.001)
    x0 = x.astype(np.int32); y0 = y.astype(np.int32); fx = (x - x0)[..., None]; fy = (y - y0)[..., None]
    return (img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx) * (1 - fy) + (img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx) * fy


def _fimg(name, a):
    """위에서 아래로 쌓인 (높이, 너비, 3) 배열을 블렌더의 실수 그림으로 만든다(블렌더는 아래 줄부터 센다)."""
    h_, w_ = a.shape[:2]; im = bpy.data.images.new(name, w_, h_, alpha=True, float_buffer=True)
    px_ = np.ones((h_, w_, 4), np.float32); px_[..., :3] = a[::-1]; im.pixels.foreach_set(px_.ravel()); im.update(); return im


def plate_light(tm):
    """시간대 사진을 빛의 세기로 되돌리고(앱이 사진에 쓰는 ex와 같은 식) 사방 하늘 그림과 길 그림 둘을 짓는다.
    카메라 앞쪽은 사진 그대로, 뒤쪽은 거리가 이어진다고 보고 같은 사진을 흐리게, 사진 밖(옆과 하늘 꼭대기)은 더 흐린 사진과 하늘 꼭대기 색으로 잇는다."""
    src = bpy.data.images.load(ENV[tm]); w_, h_ = src.size; a = np.empty(w_ * h_ * 4, np.float32); src.pixels.foreach_get(a)
    a = a.reshape(h_, w_, 4)[::-1, :, :3]; bpy.data.images.remove(src)
    R = (-np.log(np.maximum(1.0 - _lin(a), 1e-3))).astype(np.float32)
    B = _blur(R, max(2, w_ // 45)); S = _blur(B, max(2, w_ // 25))
    cm = cfg['cam']; f = cm['f'] * h_ / cm['plateH']; hz, vx = cm['horizon'], cm['vpx']
    zen = np.median(R[:max(2, h_ // 14)].reshape(-1, 3), 0)
    EW, EH = 2048, 1024; az = ((np.arange(EW) + 0.5) / EW - 0.5) * 2 * np.pi; elv = ((np.arange(EH) + 0.5) / EH - 0.5) * np.pi
    AZ, EL = np.meshgrid(az, elv[::-1])                         # 첫 줄이 하늘 꼭대기
    dx, dy, dz = np.sin(AZ) * np.cos(EL), np.cos(AZ) * np.cos(EL), np.sin(EL); ady = np.maximum(np.abs(dy), 1e-3)
    X = vx * w_ + f * dx / ady; Y = hz * h_ - f * dz / ady
    out_ = np.clip(np.maximum(-X, X - w_) / (0.3 * w_), 0, 1)[..., None]; top = np.clip(-Y / (0.35 * h_), 0, 1)[..., None]
    front = _samp(R, X, Y) * (1 - out_) + _samp(S, X, Y) * out_; back = _samp(B, X, Y) * (1 - out_) + _samp(S, X, Y) * out_
    front = front * (1 - top) + zen * top
    # 카메라 뒤: 노을은 해 쪽에만 있으니 뒤 하늘에 그대로 비추면 글자 얼굴이 분홍빛으로 물든다(일곱째 시험). 지평선 가까이는 흐린 거리의 빛을
    # 색을 덜어 남기고(창과 정류장 불빛은 옅은 따뜻함으로), 위로 갈수록 사진 맨 위 하늘색으로 잇는다
    lum = (back * np.array([0.2126, 0.7152, 0.0722], np.float32)).sum(-1, keepdims=True)
    back = lum + (back - lum) * cfg.get('envBackChroma', 0.4)
    t_ = np.clip(EL[..., None] / 0.6, 0, 1); sky = zen * (1 + 0.3 * (1 - t_))
    wsky = np.clip((EL[..., None] - 0.03) / 0.27, 0, 1); wsky = wsky * wsky * (3 - 2 * wsky)
    back = back * (1 - wsky) + sky * wsky
    k = np.clip((dy[..., None] + 0.12) / 0.24, 0, 1); k = k * k * (3 - 2 * k)
    env = front * k + back * (1 - k) * cfg.get('envBackBy', {}).get(tm, cfg.get('envBack', 0.85))   # 저녁만 뒤 하늘을 따로 줄인다(여덟째)
    print('사진 빛', tm, w_, 'x', h_, '하늘 꼭대기', np.round(zen, 3), '평균', np.round(env.reshape(-1, 3).mean(0), 3), flush=True)
    # 카메라 뒤 길도 앞 길 사진을 흐리게 비춘 것이라 노을빛이 그대로 남아 얼굴을 분홍으로 물들인다. 글자 바로 앞 길(사진 속 진짜 길)의 따뜻함만 남기고 뒤 길은 색을 덜어 낸다
    lb = (B * np.array([0.2126, 0.7152, 0.0722], np.float32)).sum(-1, keepdims=True)
    Bb = (lb + (B - lb) * cfg.get('envRoadBackChroma', 1.0)).astype(np.float32)
    return _fimg('env_' + tm, env.astype(np.float32)), _fimg('road_' + tm, R), _fimg('roadb_' + tm, Bb)


if ENV:
    def _m(t, op, a, b=None):
        n_ = t.nodes.new('ShaderNodeMath'); n_.operation = op
        for k_, x_ in enumerate((a, b)):
            if x_ is None: continue
            if isinstance(x_, (int, float)): n_.inputs[k_].default_value = float(x_)
            else: t.links.new(x_, n_.inputs[k_])
        return n_.outputs[0]
    # 하늘: 방향을 (방위, 높이)로 바꿔 펼친 사진에서 읽는다. 앞(+Y)이 가운데
    nv = wt.nodes.new('ShaderNodeVectorMath'); nv.operation = 'NORMALIZE'; wt.links.new(tcw.outputs['Generated'], nv.inputs[0])
    sv = wt.nodes.new('ShaderNodeSeparateXYZ'); wt.links.new(nv.outputs[0], sv.inputs[0])
    eu = _m(wt, 'ADD', _m(wt, 'MULTIPLY', _m(wt, 'ARCTAN2', sv.outputs['X'], sv.outputs['Y']), 0.5 / math.pi), 0.5)
    ev = _m(wt, 'ADD', _m(wt, 'MULTIPLY', _m(wt, 'ARCSINE', sv.outputs['Z']), 1.0 / math.pi), 0.5)
    cv = wt.nodes.new('ShaderNodeCombineXYZ'); wt.links.new(eu, cv.inputs[0]); wt.links.new(ev, cv.inputs[1])
    ENVTEX = wt.nodes.new('ShaderNodeTexImage'); ENVTEX.interpolation = 'Linear'; ENVTEX.extension = 'REPEAT'; wt.links.new(cv.outputs[0], ENVTEX.inputs['Vector'])
    ENVMIX = wt.nodes.new('ShaderNodeMix'); ENVMIX.data_type = 'RGBA'; ENVMIX.inputs[0].default_value = 0.0
    for ln in list(bg.inputs['Color'].links): wt.links.remove(ln)
    wt.links.new(mc.outputs[2], ENVMIX.inputs[6]); wt.links.new(ENVTEX.outputs['Color'], ENVMIX.inputs[7]); wt.links.new(ENVMIX.outputs[2], bg.inputs['Color'])
    # 길: 바닥의 점을 카메라에 비춰 사진 속 그 자리의 길빛을 낸다. 카메라 뒤의 바닥은 흐린 사진에서 같은 식으로 읽는다
    roadm = bpy.data.materials.new('road'); roadm.use_nodes = True; rt = roadm.node_tree; rt.nodes.remove(rt.nodes['Principled BSDF'])
    cm_ = cfg['cam']; pw_, ph_ = cfg['plate']; f_ = cm_['f'] * ph_ / cm_['plateH']
    gp = rt.nodes.new('ShaderNodeNewGeometry'); sp2 = rt.nodes.new('ShaderNodeSeparateXYZ'); rt.links.new(gp.outputs['Position'], sp2.inputs[0])
    D0 = _m(rt, 'ADD', sp2.outputs['Y'], cm_['d']); ROADTEX = []
    for sgn in (1.0, -1.0):
        Dk = _m(rt, 'MAXIMUM', _m(rt, 'MULTIPLY', D0, sgn), 0.02)
        uu = _m(rt, 'ADD', _m(rt, 'MULTIPLY', _m(rt, 'DIVIDE', sp2.outputs['X'], Dk), f_ / pw_), cm_['vpx'])
        vv = _m(rt, 'SUBTRACT', 1.0, _m(rt, 'ADD', _m(rt, 'MULTIPLY', _m(rt, 'DIVIDE', cm_['h'], Dk), f_ / ph_), cm_['horizon']))
        cc = rt.nodes.new('ShaderNodeCombineXYZ'); rt.links.new(uu, cc.inputs[0]); rt.links.new(vv, cc.inputs[1])
        tx = rt.nodes.new('ShaderNodeTexImage'); tx.interpolation = 'Linear'; tx.extension = 'EXTEND'; rt.links.new(cc.outputs[0], tx.inputs['Vector']); ROADTEX.append(tx)
    rmx = rt.nodes.new('ShaderNodeMix'); rmx.data_type = 'RGBA'; rt.links.new(_m(rt, 'GREATER_THAN', D0, 0.0), rmx.inputs[0])
    rt.links.new(ROADTEX[1].outputs['Color'], rmx.inputs[6]); rt.links.new(ROADTEX[0].outputs['Color'], rmx.inputs[7])
    ROADEM = rt.nodes.new('ShaderNodeEmission'); rt.links.new(rmx.outputs[2], ROADEM.inputs['Color']); rt.links.new(ROADEM.outputs[0], rt.nodes['Material Output'].inputs['Surface'])
    NEED = {p_.partition('@')[2] for p_ in cfg['passes'] if '@' in p_}
    for tm_ in ENV:
        if tm_ in NEED: LIGHTS_BY_TIME[tm_] = plate_light(tm_)


def use_time(name):
    """시간대의 하늘색, 옆빛, 해를 건다. 이름이 없으면 모두 끈다. 사진 빛(env)이 있는 시간대는 펼친 사진을 하늘로 쓴다."""
    global NOW
    NOW = cfg['times'].get(name) if name else None
    if not NOW:
        bg.inputs['Strength'].default_value = 0.0; sunl.energy = 0.0
        for o in LIGHTS: o.data.energy = 0.0
        return
    el[0].color = (*NOW['ground'], 1); e2.color = (*NOW['horizon'], 1); el[2 if len(el) > 2 else 1].color = (*NOW['top'], 1)
    mc.inputs[7].default_value = (*NOW.get('glow', NOW['horizon']), 1); bg.inputs['Strength'].default_value = NOW['strength']
    lk = [1.0] * len(LIGHTS)
    if ENV:
        on = name in LIGHTS_BY_TIME; ENVMIX.inputs[0].default_value = 1.0 if on else 0.0
        if on:
            ENVTEX.image, ROADTEX[0].image, ROADTEX[1].image = LIGHTS_BY_TIME[name]
            gain = cfg.get('envGain', 1.0) * NOW.get('envGain', 1.0); bg.inputs['Strength'].default_value = gain; ROADEM.inputs['Strength'].default_value = gain
            lk = NOW.get('envLamps', cfg.get('envLamps', lk))
    for o, (p, c_), k_ in zip(LIGHTS, NOW['lights'], lk): o.data.energy = p * k_; o.data.color = c_
    s_ = NOW.get('sun'); sunl.energy = s_['power'] * (NOW.get('envSun', 1.0) if ENV and name in LIGHTS_BY_TIME else 1.0) if s_ else 0.0
    if s_: sunl.color = s_['color']; suno.rotation_euler = (-Vector(s_['from'])).to_track_quat('-Z', 'Y').to_euler()


def snow_on(v):
    for o in CAPS: o.hide_render = not v


# ── 카메라: 배경 사진의 지평선과 소실점에 맞춘다(수평, 렌즈 이동) ──
c = cfg['cam']; cam = bpy.data.cameras.new('c'); cobj = bpy.data.objects.new('c', cam); col.objects.link(cobj); scene.camera = cobj
cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 36.0; cam.lens = 36.0 * c['f'] / c['plateH']
cobj.location = (c.get('x', 0.0), -c['d'], c['h']); cobj.rotation_euler = (math.radians(90), 0, 0)
cam.shift_y = (c['horizon'] - 0.5) * 1.0        # 지평선이 화면 위에서 horizon 비율에 온다
cam.shift_x = (0.5 - c['vpx']) * W / H
if c.get('fstop'):
    cam.dof.use_dof = True; cam.dof.focus_distance = c['d'] - 0.1; cam.dof.aperture_fstop = c['fstop']

r = scene.render; r.engine = 'CYCLES'; r.resolution_x = W; r.resolution_y = H
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
for d in p.devices: d.use = d.type == 'OPTIX'
cy = scene.cycles; cy.device = 'GPU'; cy.samples = cfg['spp']; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
try: cy.denoising_use_gpu = True
except Exception: pass
cy.max_bounces = 8; cy.diffuse_bounces = 4; cy.glossy_bounces = 4; cy.transmission_bounces = 4
r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '16'; r.use_persistent_data = True
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'


def res(big):
    r.resolution_percentage = 100 if big else int(cfg.get('restScale', 100)); cy.samples = cfg['spp'] if big else int(cfg.get('sppRest', cfg['spp']))


def shoot(name, exposure=0.0, alpha=False):
    scene.view_settings.exposure = exposure
    r.film_transparent = alpha; r.image_settings.color_mode = 'RGBA' if alpha else 'RGB'
    r.filepath = os.path.join(OUT, name + '.png'); t = time.time(); bpy.ops.render.render(write_still=True); print('굽기', name, round(time.time() - t, 1), '초', flush=True)


def show_letters(v):
    for ps in parts:
        for o in ps: o.visible_camera = v


LIT = cfg.get('lit', 2.0)
ALL = range(len(letters)); CELLS = range(len(letters) + len(VAR))
snowm = bpy.data.materials.new('snowfloor'); snowm.use_nodes = True; sb_ = snowm.node_tree.nodes['Principled BSDF']
sb_.inputs['Base Color'].default_value = (0.86, 0.88, 0.92, 1); sb_.inputs['Roughness'].default_value = 0.9
whitem = bpy.data.materials.new('whitefloor'); whitem.use_nodes = True; wb_ = whitem.node_tree.nodes['Principled BSDF']; wb_.inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1); wb_.inputs['Roughness'].default_value = 1.0; wb_.inputs['Specular IOR Level'].default_value = 0.0


def floor_mat(m): fl.data.materials[0] = m


SWAP = False


def vis():
    swapped = {o['of'] for o in VAR} if SWAP else set()
    for i, q in enumerate(parts):
        for o in q: o.hide_render = (i in swapped) if i < len(letters) else not SWAP


def use_swap(v):
    global SWAP
    SWAP = v; vis()


def hide_letters(v):
    for q in parts:
        for o in q: o.hide_render = v
    if not v: vis()


def one(i, tag_l, tag_f):
    [glow(k, LIT if k == i else 0) for k in CELLS]
    fl.visible_camera = False; show_letters(True); shoot(f'{tag_l}{i:02d}', -2.0)
    fl.visible_camera = True; show_letters(False); shoot(f'{tag_f}{i:02d}', -2.0); glow(i, 0)


vis()
for ps in cfg['passes']:
    kind, _, tm = ps.partition('@')
    [glow(i, 0) for i in CELLS]; floor_mat(fm); snow_on(False); res(kind in ('amb', 'ambv'))
    if kind in ('amb', 'ambv'):
        use_swap(kind == 'ambv')
        use_time(tm); snow_on(tm == 'snow'); floor_mat(roadm if tm in LIGHTS_BY_TIME else snowm if tm == 'snow' else fm)   # 사진 빛이면 길은 사진 속 길빛을 낸다
        for o in LIGHTS: o.visible_glossy = bool(cfg.get('glossyLamps'))      # 간판 글자는 가로등이 금속 옆면과 얼굴 막에 맺혀야 산다
        fl.visible_camera = False; show_letters(True); shoot(kind + '_' + tm, 0.0, True)
        for o in LIGHTS: o.visible_glossy = False
        use_swap(False)
    elif kind == 'refl' and tm in LIGHTS_BY_TIME:
        # 사진 빛(12-05): 하늘을 가리지 않고 그대로 굽는다. 길에 비친 하늘은 묶기.py가 비친 자리(cov)를 곱해 덜어 내고 글자만 남긴다.
        # 하늘을 빛길로 가리면 금속 옆면과 얼굴 막이 비추던 하늘까지 꺼져 길에 비친 글자가 실제보다 어둡게 나온다
        use_time(tm); fl.visible_camera = True; show_letters(False)
        keep = fb.inputs['Base Color'].default_value[:]; fb.inputs['Base Color'].default_value = (0, 0, 0, 1)
        shoot('refl_' + tm); fb.inputs['Base Color'].default_value = keep
    elif kind == 'refl':
        use_time(tm); fl.visible_camera = True; show_letters(False)
        lp = wt.nodes.new('ShaderNodeLightPath'); mu = wt.nodes.new('ShaderNodeMath'); mu.operation = 'SUBTRACT'; mu.inputs[0].default_value = 1.0
        m2 = wt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; m2.inputs[1].default_value = NOW['strength']
        mxr = wt.nodes.new('ShaderNodeMath'); mxr.operation = 'MAXIMUM'
        wt.links.new(lp.outputs['Is Glossy Ray'], mxr.inputs[0]); wt.links.new(lp.outputs['Is Camera Ray'], mxr.inputs[1])
        wt.links.new(mxr.outputs[0], mu.inputs[1]); wt.links.new(mu.outputs[0], m2.inputs[0]); wt.links.new(m2.outputs[0], bg.inputs['Strength'])
        keep = fb.inputs['Base Color'].default_value[:]; fb.inputs['Base Color'].default_value = (0, 0, 0, 1)
        shoot('refl_' + tm); fb.inputs['Base Color'].default_value = keep
        for ln in list(bg.inputs['Strength'].links): wt.links.remove(ln)
    elif kind == 'cov':
        use_time(None); white = bpy.data.materials.new('white'); white.use_nodes = True; e = white.node_tree.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = 1.0
        white.node_tree.links.new(e.outputs[0], white.node_tree.nodes['Material Output'].inputs['Surface'])
        old = []
        for q in parts:
            for o in q:
                for k_, m_ in enumerate(o.data.materials): old.append((o, k_, m_)); o.data.materials[k_] = white
        fl.visible_camera = True; show_letters(False); fb.inputs['Metallic'].default_value = 1.0; keep = fb.inputs['Base Color'].default_value[:]; fb.inputs['Base Color'].default_value = (1, 1, 1, 1)
        shoot('cov'); fb.inputs['Metallic'].default_value = 0.0; fb.inputs['Base Color'].default_value = keep
        for o, k_, m in old: o.data.materials[k_] = m
    elif kind == 'shad':        # 글자가 있을 때와 없을 때의 흰 바닥: 둘을 나누면 그림자다
        use_time(tm); floor_mat(whitem); fl.visible_camera = True; show_letters(False); shoot('shadA_' + tm)
        hide_letters(True); shoot('shadB_' + tm); hide_letters(False)
    elif kind == 'each':
        use_time(None); [one(i, 'l', 'f') for i in ALL]
    elif kind == 'snoweach':
        use_time(None); floor_mat(snowm)
        for i in ALL:
            [glow(k, LIT if k == i else 0) for k in ALL]
            fl.visible_camera = True; show_letters(False); shoot(f's{i:02d}', -2.0)
    elif kind.startswith('one:'):
        c_ = int(kind[4:]); use_swap(c_ >= len(letters)); use_time(None); one(c_, 'l', 'f'); use_swap(False)
from bpy_extras.object_utils import world_to_camera_view
cells = []
ALLOBJ = letters + VAR
for o in ALLOBJ:
    mw = o.matrix_world; pts = [world_to_camera_view(scene, cobj, mw @ Vector(v)) for v in o.bound_box]
    xs = [p.x for p in pts]; ys = [1 - p.y for p in pts]
    front = [p for p, v in zip(pts, o.bound_box) if v[1] < 0]
    cells.append({'ch': o['ch'], 'box': [round(min(xs), 5), round(min(ys), 5), round(max(xs), 5), round(max(ys), 5)],
                  'front': [round(min(p.x for p in front), 5), round(min(1 - p.y for p in front), 5), round(max(p.x for p in front), 5), round(max(1 - p.y for p in front), 5)],
                  'row': int(o['row']), **({'of': int(o['of']), 'g': int(o['g'])} if 'of' in o else {})})
if cfg.get('mesh'):      # 앱이 쓰는 가벼운 입체 모양(점마다 16바이트): 자리 int16 · 겉 방향과 재질 int8 · 눈 덮개용 고른 방향 int8, 잇는 차례 uint16
    allP, allN, allS, allM, allI, meta = [], [], [], [], [], []; vo = io_ = 0
    for o, cell in zip(ALLOBJ, cells):
        d_ = o.modifiers.new('d', 'DECIMATE'); o.data.calc_loop_triangles(); d_.ratio = min(1.0, cfg['mesh'] / len(o.data.loop_triangles))
        ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = bpy.data.meshes.new_from_object(ev); o.modifiers.clear(); me.calc_loop_triangles()
        nv = len(me.vertices); Pv = np.empty(nv * 3, np.float32); Sv = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', Pv); me.vertices.foreach_get('normal', Sv)
        Pv = Pv.reshape(-1, 3); Sv = Sv.reshape(-1, 3); nt_ = len(me.loop_triangles)
        TL = np.empty(nt_ * 3, np.int32); TV = np.empty(nt_ * 3, np.int32); TP = np.empty(nt_, np.int32)
        me.loop_triangles.foreach_get('loops', TL); me.loop_triangles.foreach_get('vertices', TV); me.loop_triangles.foreach_get('polygon_index', TP)
        CN = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', CN); CN = CN.reshape(-1, 3)[TL]
        PM = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', PM); MT = PM[TP].repeat(3)
        # 자리 · 날카로운 겉 방향 · 재질이 모두 같은 모서리만 한 점으로 묶는다. 각진 모서리에서는 점이 갈라져 면마다 제 방향을 갖는다
        key = np.concatenate([TV[:, None], np.round(CN * 127).astype(np.int32), MT[:, None]], 1)
        uk, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        M = np.array(o.matrix_world); Ri = np.linalg.inv(M[:3, :3])
        P = Pv[uk[:, 0]] @ M[:3, :3].T + M[:3, 3]; N = CN[first] @ Ri; S = Sv[uk[:, 0]] @ Ri; T = np.asarray(inv).reshape(-1).astype(np.int32)
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; S /= np.linalg.norm(S, axis=1, keepdims=True) + 1e-9
        n = len(P); assert n < 65536
        allP.append(P); allN.append(N); allS.append(S); allM.append(uk[:, 4]); allI.append(T)
        cell.update(v=[vo, n], i=[io_, len(T)], thick=round(o['thick'], 4), foot=[round(float(v), 4) for v in (o.location.x, o.location.y, o.location.z)],
                    size=[round(float(v), 4) for v in o.dimensions]); vo += n; io_ += len(T)
    P = np.concatenate(allP); N = np.concatenate(allN); S = np.concatenate(allS); MM = np.concatenate(allM); I = np.concatenate(allI); lo = P.min(0); hi = P.max(0)
    q = np.round((P - lo) / (hi - lo) * 65535 - 32768).astype('<i2'); nn = np.zeros((len(N), 4), np.int8); nn[:, :3] = np.round(N * 127); nn[:, 3] = MM
    ns = np.zeros((len(S), 4), np.int8); ns[:, :3] = np.round(S * 127)
    ST_ = int(cfg.get('stride', 16))      # 16: 눈 덮개용 고른 방향까지 · 12: 저녁만 굽는 학교 판(눈이 없다)
    with open(os.path.join(OUT, 'letters.bin'), 'wb') as f:
        f.write(np.concatenate([q, np.zeros((len(q), 1), '<i2')], 1).tobytes()); f.write(nn.tobytes())
        if ST_ == 16: f.write(ns.tobytes())
        f.write(I.astype('<u2').tobytes())
    meta = {'lo': [round(float(v), 5) for v in lo], 'hi': [round(float(v), 5) for v in hi], 'verts': int(len(P)), 'index': int(len(I)), 'stride': ST_}
    print('입체', len(P), '점', len(I) // 3, '면')
else: meta = None
json.dump({'width': W, 'height': H, 'plate': cfg.get('plate'), 'cam': c, 'mesh': meta, 'n': len(letters), 'letters': cells}, open(os.path.join(OUT, 'letters.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
