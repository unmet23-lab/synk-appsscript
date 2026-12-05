# 가 · 하루의 줄(입체) — 흰 회벽 앞의 면 줄, 너도밤나무 집게, 두꺼운 면지 카드를 굽는다(2026-12-05).
#   blender -b --factory-startup -P 가_굽기.py -- --shot pc|phone|s2|s3|s4 --clip rest|<일터 id>|record|keep|check
#           --out <시안/가 폴더> [--scale 0.3] [--spp 80] [--frames 1-72] [--still 72] [--layout]
# 그림: --frames 없이 부르면 한 장(<shot>-<clip>.png, --still이면 그 프레임의 모습), 있으면 frames/<shot>-<clip>/0001.png …(그 범위만).
# --layout: 굽지 않고 물체가 그림의 어디에 오는지(rect)만 적는다(그래픽카드를 쓰지 않는다).
# 크기 단위는 미터. 벽은 y=0 평면이고 카메라는 -y 쪽에 있다. 줄과 카드는 모든 장면에서 벽 5cm 앞에 걸린다(--gap).
# 장면 속 글(일터 이름, 「곧 열려요」, 기록 제목, 이름, 날짜)은 모두 손글씨 PNG(알파가 잉크)를 종이 재질에 잉크로 섞는다.
# 블렌더 FONT 곡선 글자는 쓰지 않는다(12-05 맹검: 화면 기본 고딕이 평평하게 얹힌 합성 티. 브랜드 폰트 정본 §10-4).
import bpy, bmesh, math, os, sys, json, time, argparse
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

REPO = 'D:/SYNK-worktrees/SYNK-appsscript/workday-boost-704da3'
HAND = 'C:/Users/q1212/Documents/SYNK-보관함/조사/디자인참고_20261106/PATH일터체험_입체_20261205/시안/손글씨/이름표'
MM = 0.001

ap = argparse.ArgumentParser()
ap.add_argument('--shot', required=True)
ap.add_argument('--clip', default='rest')
ap.add_argument('--out', required=True)
ap.add_argument('--scale', type=float, default=1.0)
ap.add_argument('--spp', type=int, default=80)
ap.add_argument('--frames', default='')
ap.add_argument('--still', default='')
ap.add_argument('--layout', action='store_true')
ap.add_argument('--view', default='Standard')
ap.add_argument('--exposure', type=float, default=0.0)
ap.add_argument('--tag', default='')
ap.add_argument('--cam', default='')            # 구도 맞추기용: x,y,z,tx,ty,tz,lens
ap.add_argument('--band', type=float, default=0.0085)  # 확인 빛 띠의 가장 센 힘(W): 0.012부터 종이가 하얗게 날아간다(12-05 시험)
# 손글씨 잉크: 밝은 종이 위의 짙은 마커(바탕의 반대 색, 대비 4.5:1 이상)
ap.add_argument('--ink', default='#1F2328')
# 첫 화면: 줄(카드 면)과 벽 사이. 벽을 카드에 붙여 그림자를 짧고 부드럽게(12-05 맹검: 휴대폰의 짙은 네모 그림자가 유령 카드 같았다)
ap.add_argument('--gap', type=float, default=0.050)
# 고른 카드가 앞으로 나오는 거리: 도는 동안 카드 옆 끝(7.5cm)이 벽에 닿지 않게 반 바퀴 전에 다 나온다
ap.add_argument('--fwd', type=float, default=0.045)
# 화소 필터 폭(px): 기본 1.5에서는 PC의 가는 손글씨 획(2.2~2.4px)이 번져 「호텔 프런트」가 4.5:1에 겨우 닿았다. 1.0이면 6.7:1 넘는다(12-05 시험)
ap.add_argument('--filter', type=float, default=1.0)
ap.add_argument('--bold', type=float, default=0.0)     # 잉크를 이만큼(mm) 굵게(손글씨 알파를 둘레 여덟 곳에서 더 읽어 가장 큰 값)
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
BAND_E = A.band
CAM_OVR = [float(v) for v in A.cam.split(',')] if A.cam else None
OUT = A.out; TEX = os.path.join(OUT, 'tex')
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; col = scene.collection
scene.render.fps = 30
LY = json.load(open(os.path.join(TEX, 'layout.json'), encoding='utf-8'))


# ───────────────────────── 재질 ─────────────────────────
def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


def new_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; return m, nt, nt.nodes['Principled BSDF']


def noise(nt, coord, scale, detail=4.0, rough=0.5):
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    nt.links.new(coord, n.inputs['Vector']); return n


def bump(nt, height, strength, distance, normal=None):
    b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = distance
    nt.links.new(height, b.inputs['Height'])
    if normal is not None: nt.links.new(normal, b.inputs['Normal'])
    return b


def math_node(nt, op, a, vb=None, b=None, vc=None):
    m = nt.nodes.new('ShaderNodeMath'); m.operation = op; nt.links.new(a, m.inputs[0])
    if b is not None: nt.links.new(b, m.inputs[1])
    elif vb is not None: m.inputs[1].default_value = vb
    if vc is not None: m.inputs[2].default_value = vc
    return m


def mix_rgb(nt, blend, a, b, fac=1.0):
    m = nt.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend; m.inputs[0].default_value = fac
    for sock, v in ((6, a), (7, b)):
        if isinstance(v, tuple): m.inputs[sock].default_value = v
        else: nt.links.new(v, m.inputs[sock])
    return m


def gray3(nt, val):
    cm = nt.nodes.new('ShaderNodeCombineColor')
    for i in range(3): nt.links.new(val, cm.inputs[i])
    return cm.outputs[0]


def wall_mat():
    """따뜻한 흰 회벽: 흙손 자국 같은 아주 큰 굴곡과 고운 모래 결. 색 얼룩은 ±1.4% 안."""
    m, nt, b = new_mat('wall'); tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    big = noise(nt, tc, 2.2, 6, 0.55)
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[3].default_value = 0.972; mr.inputs[4].default_value = 1.0
    nt.links.new(big.outputs['Fac'], mr.inputs[0])
    tint = mix_rgb(nt, 'MULTIPLY', (*lin('#F3F0EA'), 1), gray3(nt, mr.outputs[0]))
    nt.links.new(tint.outputs[2], b.inputs['Base Color'])
    trowel = noise(nt, tc, 9.0, 8, 0.6); sand = noise(nt, tc, 1400.0, 3, 0.5)
    b1 = bump(nt, trowel.outputs['Fac'], 0.10, 0.0012)
    b2 = bump(nt, sand.outputs['Fac'], 0.07, 0.00025, b1.outputs['Normal'])
    nt.links.new(b2.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = 0.93; b.inputs['Specular IOR Level'].default_value = 0.22
    return m


HAND_IMG = {}


def hand(key):
    """손글씨 PNG(RGB는 검정, 알파가 잉크)와 잉크 자리 재기: 글줄마다 잉크 위아래(위에서 잰 화소)와 잉크 좌우."""
    if key not in HAND_IMG:
        im = bpy.data.images.load(os.path.join(HAND, key + '.png')); im.alpha_mode = 'STRAIGHT'
        w, h = im.size
        a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, 3]      # 블렌더는 아래 줄부터 담는다
        rows = a.max(1) > 0.235; runs, s0 = [], None
        for y, on in enumerate(rows):
            if on and s0 is None: s0 = y
            if not on and s0 is not None: runs.append([s0, y - 1]); s0 = None
        if s0 is not None: runs.append([s0, h - 1])
        lines = []
        for r in runs:
            if lines and r[0] - lines[-1][1] <= 4: lines[-1][1] = r[1]
            else: lines.append(r)
        lines = [r for r in lines if r[1] - r[0] > 8]
        cols = np.where(a.max(0) > 0.235)[0]
        lcols = []                                   # 글줄마다 잉크 좌우
        for r0, r1 in lines:
            cc = np.where(a[r0:r1 + 1].max(0) > 0.235)[0]; lcols.append((int(cc[0]), int(cc[-1])))
        HAND_IMG[key] = dict(img=im, w=w, h=h, lines=lines, cols=(int(cols[0]), int(cols[-1])), lcols=lcols)
    return HAND_IMG[key]


def place_ink(key, x, y, h, align='LEFT'):
    """손글씨 한 덩이를 카드 면에 둔다(카드 왼쪽 위에서 잰 mm, h는 PNG 높이). PNG 비율 그대로 폭을 정한다.
    boxes는 글줄마다 잉크 상자(mm, 카드 왼쪽 위 기준)로, 글자 높이를 재는 데 쓴다."""
    H = hand(key); w = h * H['w'] / H['h']
    if align == 'CENTER': x -= w / 2
    elif align == 'RIGHT': x -= w
    boxes = [(x + c0 / H['w'] * w, y + r0 / H['h'] * h, x + (c1 + 1) / H['w'] * w, y + (r1 + 1) / H['h'] * h)
             for (r0, r1), (c0, c1) in zip(H['lines'], H['lcols'])]
    return dict(key=key, x=x, y=y, w=w, h=h, boxes=boxes)


def paper_mat(name, img=None, tint='#FAF8F3', rough=0.72, grain=0.035, inks=(), card_mm=(150.0, 100.0)):
    """두꺼운 면지: 고운 섬유 결(범프)과 아주 옅은 얼룩. 그림이 있으면 그 위에 인화한다.
    inks가 있으면 손글씨 PNG의 알파로 종이 색과 잉크 색을 섞는다(종이에 쓴 마커처럼 종이보다 살짝 매트하고, 빛은 내지 않는다)."""
    m, nt, b = new_mat(name); tc = nt.nodes.new('ShaderNodeTexCoord')
    mott = noise(nt, tc.outputs['Object'], 160.0, 4, 0.5)
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[3].default_value = 0.986; mr.inputs[4].default_value = 1.0
    nt.links.new(mott.outputs['Fac'], mr.inputs[0])
    c = mix_rgb(nt, 'MULTIPLY', (*lin(tint), 1), gray3(nt, mr.outputs[0]))
    if img:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(img); t.interpolation = 'Cubic'
        nt.links.new(tc.outputs['UV'], t.inputs['Vector'])
        c = mix_rgb(nt, 'MULTIPLY', c.outputs[2], t.outputs['Color'])
    col_out = c.outputs[2]
    fib = noise(nt, tc.outputs['Object'], 2600.0, 3, 0.55)
    nt.links.new(bump(nt, fib.outputs['Fac'], grain, 0.00012).outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = 0.28
    b.inputs['Sheen Weight'].default_value = 0.18; b.inputs['Sheen Roughness'].default_value = 0.6
    if inks:
        cw, ch = card_mm; amt = None
        taps = [(0.0, 0.0)] + ([(A.bold * math.cos(k * math.pi / 4), A.bold * math.sin(k * math.pi / 4)) for k in range(8)] if A.bold > 0 else [])
        for ink in inks:
            for dx, dy in taps:
                mp = nt.nodes.new('ShaderNodeMapping'); mp.vector_type = 'TEXTURE'     # 카드 UV의 잉크 상자 → PNG 0~1
                mp.inputs['Location'].default_value = ((ink['x'] + dx) / cw, 1 - (ink['y'] + ink['h'] + dy) / ch, 0)
                mp.inputs['Scale'].default_value = (ink['w'] / cw, ink['h'] / ch, 1)
                nt.links.new(tc.outputs['UV'], mp.inputs['Vector'])
                t = nt.nodes.new('ShaderNodeTexImage'); t.image = hand(ink['key'])['img']; t.interpolation = 'Cubic'; t.extension = 'CLIP'
                nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
                amt = t.outputs['Alpha'] if amt is None else math_node(nt, 'MAXIMUM', amt, b=t.outputs['Alpha']).outputs[0]
        k = math_node(nt, 'MULTIPLY', amt, 0.97).outputs[0]
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MIX'
        nt.links.new(k, mx.inputs[0]); nt.links.new(col_out, mx.inputs[6]); mx.inputs[7].default_value = (*lin(A.ink), 1)
        col_out = mx.outputs[2]
        for sock, paper_v, ink_v in (('Roughness', rough, 0.9), ('Specular IOR Level', 0.28, 0.16), ('Sheen Weight', 0.18, 0.04)):
            r = math_node(nt, 'MULTIPLY_ADD', k, ink_v - paper_v, vc=paper_v); nt.links.new(r.outputs[0], b.inputs[sock])
    nt.links.new(col_out, b.inputs['Base Color'])
    return m


def flat_mat(name, hexc, rough, spec=0.4, coat=0.0, sheen=0.0):
    m, nt, b = new_mat(name)
    b.inputs['Base Color'].default_value = (*lin(hexc), 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.25
    if sheen: b.inputs['Sheen Weight'].default_value = sheen
    return m


def wood_mat(name, paint=None):
    """한 조각 너도밤나무: 길이 방향으로 흐르는 고운 결과 옅은 분홍빛 갈색. paint면 그 위에 버터색 칠."""
    m, nt, b = new_mat(name); tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'X'
    wv.inputs['Scale'].default_value = 260.0; wv.inputs['Distortion'].default_value = 7.0
    wv.inputs['Detail'].default_value = 3.0; wv.inputs['Detail Scale'].default_value = 1.5
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 0.35, 0.06)
    nt.links.new(tc, mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], wv.inputs['Vector'])
    fine = noise(nt, tc, 5200.0, 2, 0.5)
    if paint:
        b.inputs['Base Color'].default_value = (*lin(paint), 1); b.inputs['Roughness'].default_value = 0.34
        b.inputs['Coat Weight'].default_value = 0.22; b.inputs['Coat Roughness'].default_value = 0.2
        b.inputs['Specular IOR Level'].default_value = 0.45
        b1 = bump(nt, wv.outputs['Fac'], 0.012, 0.0002); b2 = bump(nt, fine.outputs['Fac'], 0.02, 0.0001, b1.outputs['Normal'])
    else:
        ramp = nt.nodes.new('ShaderNodeValToRGB'); el = ramp.color_ramp.elements
        el[0].position = 0.25; el[0].color = (*lin('#D8B48C'), 1); el[1].position = 0.85; el[1].color = (*lin('#EBD3B2'), 1)
        nt.links.new(wv.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.52; b.inputs['Specular IOR Level'].default_value = 0.38
        b.inputs['Sheen Weight'].default_value = 0.08
        b1 = bump(nt, wv.outputs['Fac'], 0.04, 0.0002); b2 = bump(nt, fine.outputs['Fac'], 0.035, 0.0001, b1.outputs['Normal'])
    nt.links.new(b2.outputs['Normal'], b.inputs['Normal'])
    return m


def cord_mat():
    """세 가닥 면 줄: 가닥마다 비스듬히 꼬인 섬유 결(UV를 따라 비스듬한 물결)과 보풀 같은 결."""
    m, nt, b = new_mat('cord'); tc = nt.nodes.new('ShaderNodeTexCoord')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sp.inputs[0])
    yy = math_node(nt, 'MULTIPLY', sp.outputs['Y'], 9.0)
    ph = math_node(nt, 'MULTIPLY_ADD', sp.outputs['X'], 2.3, b=None, vc=0.0); nt.links.new(yy.outputs[0], ph.inputs[2])
    sn = math_node(nt, 'SINE', math_node(nt, 'MULTIPLY', ph.outputs[0], 6.2832).outputs[0])
    h = math_node(nt, 'MULTIPLY_ADD', sn.outputs[0], 0.5, vc=0.5)
    fz = noise(nt, tc.outputs['Object'], 3800.0, 3, 0.6)
    hh = math_node(nt, 'ADD', h.outputs[0], b=fz.outputs['Fac'])
    nt.links.new(bump(nt, hh.outputs[0], 0.32, 0.00022).outputs['Normal'], b.inputs['Normal'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); el = ramp.color_ramp.elements
    el[0].color = (*lin('#D3C3A2'), 1); el[1].color = (*lin('#E8DCC4'), 1)
    nt.links.new(h.outputs[0], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.96; b.inputs['Specular IOR Level'].default_value = 0.15
    b.inputs['Sheen Weight'].default_value = 0.55; b.inputs['Sheen Roughness'].default_value = 0.45
    return m


MAT = {}


def mats():
    MAT['wall'] = wall_mat(); MAT['cord'] = cord_mat()
    MAT['edge'] = flat_mat('edge', '#E9E2D4', 0.9, 0.2, sheen=0.2)
    MAT['wood'] = wood_mat('beech'); MAT['butter'] = wood_mat('butter', '#f6c744')
    MAT['paper_plain'] = paper_mat('paper_plain')


# ───────────────────────── 카드 ─────────────────────────
def card_bow(xc, v, W, H, b1, b2):
    """살짝 휜 두꺼운 종이: 좌우 끝은 벽 쪽으로 b1, 아래 끝은 앞으로 b2. xc는 카드 가운데부터, v는 윗변부터(아래가 +)."""
    a = b1 * (xc / (W / 2)) ** 2
    t = np.clip((v / H - 0.45) / 0.55, 0, 1)
    return a - b2 * t * t


class Card:
    """줄에 걸린 카드 한 장. 리그(빈 물체)의 원점은 집게가 문 줄의 가운데다. 카드 윗변은 그보다 3.5mm 아래.
    parts는 종이(카드 몸), pegs는 집게다. inks는 앞면에 잉크로 섞은 손글씨(place_ink)다."""

    def __init__(self, name, W, H, T=1.5 * MM, peg_off=0.0, front=None, back=None, kind='open', bow=(0.8 * MM, 0.9 * MM), inks=()):
        self.name, self.W, self.H, self.T, self.off, self.kind = name, W, H, T, peg_off, kind
        self.top = -3.5 * MM; self.b1, self.b2 = bow; self.inks = list(inks)
        self.rig = bpy.data.objects.new('rig_' + name, None); col.objects.link(self.rig); self.rig.empty_display_size = 0.02
        self.parts, self.pegs = [], []
        fm = paper_mat('front_' + name, front, inks=self.inks, card_mm=(W / MM, H / MM)) if (front or self.inks) else MAT['paper_plain']
        bm_ = paper_mat('back_' + name, back) if back else MAT['paper_plain']
        self.card = self._mesh([fm, bm_, MAT['edge']])

    def ink_points(self, box, n=6):
        """잉크 상자(mm, 카드 왼쪽 위 기준)의 둘레 점을 카드 앞면 위의 점(카드 물체 좌표)으로."""
        x0, y0, x1, y1 = box; pts = []
        for t in np.linspace(0, 1, n):
            for (u, v) in ((x0 + (x1 - x0) * t, y0), (x0 + (x1 - x0) * t, y1), (x0, y0 + (y1 - y0) * t), (x1, y0 + (y1 - y0) * t)):
                x = (u * MM - self.W / 2) - self.off; z = self.top - v * MM
                pts.append((x, float(self.surf(x, z, 'front')) - 0.05 * MM, z))
        return pts

    def surf(self, x, z, side):
        xc = np.asarray(x) + self.off; v = self.top - np.asarray(z)
        return card_bow(xc, v, self.W, self.H, self.b1, self.b2) + (-self.T / 2 if side == 'front' else self.T / 2)

    def _mesh(self, mlist, nx=60, nz=40):
        W, H = self.W, self.H
        xs = np.linspace(-W / 2, W / 2, nx + 1) - self.off; zs = np.linspace(self.top, self.top - H, nz + 1)
        X, Z = np.meshgrid(xs, zs)
        Yf = self.surf(X, Z, 'front'); Yb = self.surf(X, Z, 'back')
        nf = (nx + 1) * (nz + 1)
        V = np.concatenate([np.stack([X, Yf, Z], -1).reshape(-1, 3), np.stack([X, Yb, Z], -1).reshape(-1, 3)])
        idx = lambda i, j: i * (nx + 1) + j
        faces, mi = [], []
        for i in range(nz):
            for j in range(nx):
                a, b, c, d = idx(i, j), idx(i, j + 1), idx(i + 1, j + 1), idx(i + 1, j)
                faces.append((a, d, c, b)); mi.append(0)
                faces.append((nf + a, nf + b, nf + c, nf + d)); mi.append(1)
        ring = [idx(0, j) for j in range(nx + 1)] + [idx(i, nx) for i in range(1, nz + 1)] + \
               [idx(nz, j) for j in range(nx - 1, -1, -1)] + [idx(i, 0) for i in range(nz - 1, 0, -1)]
        for k in range(len(ring)):
            p, q = ring[k], ring[(k + 1) % len(ring)]
            faces.append((p, q, nf + q, nf + p)); mi.append(2)
        me = bpy.data.meshes.new('card_' + self.name); me.from_pydata(V.tolist(), [], faces); me.update()
        me.polygons.foreach_set('material_index', np.array(mi, np.int32))
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        uv = me.uv_layers.new(name='UVMap')
        li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
        lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt)
        pm = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', pm)
        lm = np.repeat(pm, lt)
        u = (V[li, 0] + self.off + W / 2) / W; v = (V[li, 2] - (self.top - H)) / H
        u = np.where(lm == 1, 1 - u, u)
        uv.data.foreach_set('uv', np.stack([u, v], -1).astype(np.float32).reshape(-1))
        for m in mlist: me.materials.append(m)
        o = bpy.data.objects.new('card_' + self.name, me); col.objects.link(o); o.parent = self.rig
        self.parts.append(o); return o

    def move_body(self, d, sway_deg=0.0, rock_deg=0.0):
        """카드 몸(종이)만 리그 안에서 옮긴다. 집게는 따로 움직인다."""
        for o in self.parts:
            o.location = d; o.rotation_euler = (math.radians(sway_deg), math.radians(rock_deg), 0)


# ───────────────────────── 집게 ─────────────────────────
PEG_ME = None


def peg_mesh():
    """한 조각 나무 집게(dolly peg): 둥근 머리, 잘록한 목, 몸통, 두 갈래 다리. 쇠 스프링 · 구멍 없음.
    원점은 다리 사이 틈에 문 줄의 가운데. 틈(폭 2.6mm, 끝으로 3.0mm)은 xz 평면이라 카드와 줄을 함께 문다."""
    global PEG_ME
    if PEG_ME: return PEG_ME
    prof = [(-20.5, 0.0), (-20.45, 1.5), (-20.25, 2.5), (-19.8, 3.25), (-19.0, 3.7), (-18.0, 3.92), (-12.0, 4.05), (-4.0, 4.2),
            (3.5, 4.35), (8.0, 4.45), (13.4, 4.5), (14.3, 4.42), (15.1, 4.1), (15.8, 3.55), (16.5, 3.08), (17.3, 2.92),
            (18.5, 2.9), (19.3, 2.95), (19.75, 3.0)]
    R, C = 6.0, 25.0
    ph0 = math.asin((19.75 - C) / R)
    for k in range(1, 15):
        ph = ph0 + (math.pi / 2 - ph0) * k / 14
        prof.append((C + R * math.sin(ph), R * math.cos(ph) if k < 14 else 0.0))
    seg = 40
    verts, faces, rings = [], [], []
    for z, r in prof:
        if r < 1e-6:
            rings.append([len(verts)]); verts.append((0, 0, z * MM)); continue
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg; ring.append(len(verts)); verts.append((r * MM * math.cos(a), r * MM * math.sin(a), z * MM))
        rings.append(ring)
    for ra, rb in zip(rings[:-1], rings[1:]):
        if len(ra) == 1:
            for k in range(seg): faces.append((ra[0], rb[(k + 1) % seg], rb[k]))
        elif len(rb) == 1:
            for k in range(seg): faces.append((ra[k], ra[(k + 1) % seg], rb[0]))
        else:
            for k in range(seg): faces.append((ra[k], ra[(k + 1) % seg], rb[(k + 1) % seg], rb[k]))
    me = bpy.data.meshes.new('peg'); me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    peg = bpy.data.objects.new('peg_src', me); col.objects.link(peg)
    arc = [(1.3 * math.cos(math.pi * k / 12), 2.2 + 1.3 * math.sin(math.pi * k / 12)) for k in range(13)]
    pts = [(-1.5, -23.0)] + arc[::-1] + [(1.5, -23.0)]
    n = len(pts); cv = [(xs * MM, yy * MM, zz * MM) for xs in (-7.0, 7.0) for (yy, zz) in pts]
    cf = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    cme = bpy.data.meshes.new('cut'); cme.from_pydata(cv, [], cf); cme.update()
    bm = bmesh.new(); bm.from_mesh(cme); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(cme); bm.free()
    cut = bpy.data.objects.new('cut', cme); col.objects.link(cut)
    md = peg.modifiers.new('slot', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = cut; md.solver = 'EXACT'
    dg = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(peg.evaluated_get(dg))
    bpy.data.objects.remove(peg); bpy.data.objects.remove(cut)
    out.shade_smooth(); out.set_sharp_from_angle(angle=math.radians(40))
    PEG_ME = out; return out


def add_peg(card, name, mat, x=0.0, z=0.0):
    me = peg_mesh().copy(); me.materials.clear(); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = card.rig; o.location = (x, 0, z)
    card.pegs.append(o); return o


# ───────────────────────── 줄 ─────────────────────────
def cord_path(supports, sag=0.07, step=1.2 * MM):
    """받침점(줄 끝 고정점과 집게 자리)을 잇는 줄. 받침 사이마다 자기 무게로 조금 처진다(포물선)."""
    pts, sup_idx = [], []
    for k in range(len(supports) - 1):
        a, b = np.array(supports[k], float), np.array(supports[k + 1], float)
        L = np.linalg.norm(b - a); n = max(2, int(L / step))
        t = np.linspace(0, 1, n, endpoint=False)
        p = a[None] * (1 - t[:, None]) + b[None] * t[:, None]; p[:, 2] -= sag * L * L * 4 * t * (1 - t)
        sup_idx.append(len(pts)); pts.extend(p.tolist())
    sup_idx.append(len(pts)); pts.append(list(supports[-1]))
    return np.array(pts), sup_idx


def cord_frames(P):
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    up = np.array([0, 0, 1.0]); N = up[None] - (T @ up)[:, None] * T
    bad = np.linalg.norm(N, axis=1) < 1e-4; N[bad] = np.array([0, -1.0, 0])
    N /= np.linalg.norm(N, axis=1, keepdims=True); B = np.cross(T, N)
    return T, N, B


def cord_geom(P, s, rp=1.5 * MM, rc=1.55 * MM, pitch=17 * MM, ring=10):
    """세 가닥 꼰 줄(지름 약 6mm): 가닥마다 둥근 관. s는 줄을 따라 잰 길이(당겨도 꼬임이 같도록 처음 모양의 값)."""
    T, N, B = cord_frames(P)
    out = []
    for k in range(3):
        th = 2 * math.pi * s / pitch + 2 * math.pi * k / 3
        Cc = P + rc * (np.cos(th)[:, None] * N + np.sin(th)[:, None] * B)
        t2, n2, b2 = cord_frames(Cc)
        ph = np.linspace(0, 2 * math.pi, ring, endpoint=False)
        out.append(Cc[:, None, :] + rp * (np.cos(ph)[None, :, None] * n2[:, None, :] + np.sin(ph)[None, :, None] * b2[:, None, :]))
    return out


def cord_mesh(P, s, name='cord', ring=10):
    allV = cord_geom(P, s, ring=ring)
    n = len(P); faces = []
    for k in range(3):
        base = k * n * ring
        for i in range(n - 1):
            for j in range(ring):
                a = base + i * ring + j; b = base + i * ring + (j + 1) % ring
                faces.append((a, b, b + ring, a + ring))
    verts = np.concatenate([V.reshape(-1, 3) for V in allV])
    me = bpy.data.meshes.new(name); me.from_pydata(verts.tolist(), [], faces); me.update()
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
    ii = (li % (n * ring)) // ring; jj = li % ring
    vv = jj / ring
    js = jj.reshape(-1, 4); seam = (js.max(1) == ring - 1) & (js.min(1) == 0)
    vv = vv.reshape(-1, 4); vv[seam] = np.where(js[seam] == 0, 1.0, js[seam] / ring); vv = vv.reshape(-1)
    u = s[ii] / (1.2 * MM)
    uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.stack([u, vv], -1).astype(np.float32).reshape(-1))
    me.shade_smooth(); me.materials.append(MAT['cord'])
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return o


class Line:
    """받침(끝 고정점 둘과 집게 자리)으로 줄을 만든다. add_pull(i)는 i번째 집게 자리를 당긴 모양을 모양 열쇠로 넣는다."""

    def __init__(self, supports, sag=0.07, name='cord', path=None):
        self.sup = supports
        self.P, self.si = path if path is not None else cord_path(supports, sag)
        d = np.linalg.norm(np.diff(self.P, axis=0), axis=1); self.s = np.concatenate([[0], np.cumsum(d)])
        self.obj = cord_mesh(self.P, self.s, name); self.name = name; self.key = None

    @classmethod
    def across(cls, x_pegs, y, zc, x_end=0.95, rise=0.02, dip=1.5 * MM, name='cord', step=1.2 * MM):
        """화면 왼쪽 밖에서 오른쪽 밖까지 한 가닥: 양끝이 rise만큼 높은 아주 완만한 처짐에, 카드 무게만큼 집게 자리가
        dip만큼 부드럽게 더 내려간다(꺾임 없이 매끈하다). 집게는 그 줄 위에 있다(12-05 맹검: PC 줄이 첫 집게에서 공중에 꺾여 보였다)."""
        xs = np.arange(-x_end, x_end + step / 2, step)
        z = zc + rise * (xs / x_end) ** 2
        for xp in x_pegs: z -= dip * np.exp(-((xs - xp) / 0.035) ** 2)
        P = np.stack([xs, np.full_like(xs, y), z], -1)
        si = [0] + [int(np.argmin(np.abs(xs - xp))) for xp in x_pegs] + [len(xs) - 1]
        return cls(None, name=name, path=(P, si))

    def peg_point(self, i): return Vector(self.P[self.si[i + 1]])

    def add_pull(self, i, disp):
        """i번째 집게가 disp만큼 움직일 때의 줄: 이웃 받침까지 곧게 펴진 두 토막."""
        k = self.si[i + 1]; s0 = self.s[k]; sl = self.s[self.si[i]]; sr = self.s[self.si[i + 2]]
        w = np.where(self.s <= s0, (self.s - sl) / (s0 - sl), (sr - self.s) / (sr - s0)); w = np.clip(w, 0, 1)
        P2 = self.P + w[:, None] * np.array(disp)[None]
        V2 = np.concatenate([v.reshape(-1, 3) for v in cord_geom(P2, self.s)])
        if not self.obj.data.shape_keys: self.obj.shape_key_add(name='Basis')
        kb = self.obj.shape_key_add(name='pull', from_mix=False); kb.data.foreach_set('co', V2.astype(np.float32).reshape(-1))
        self.key = kb; return kb


# ───────────────────────── 벽 · 빛 · 카메라 ─────────────────────────
def build_wall(cx=0.4, cz=0.0, w=8.0, h=5.0):
    me = bpy.data.meshes.new('wall')
    me.from_pydata([(cx - w / 2, 0, cz - h / 2), (cx + w / 2, 0, cz - h / 2), (cx + w / 2, 0, cz + h / 2), (cx - w / 2, 0, cz + h / 2)], [], [(0, 3, 2, 1)])
    me.update(); me.materials.append(MAT['wall'])
    o = bpy.data.objects.new('wall', me); col.objects.link(o); return o


def area(name, loc, target, size, energy, color=(1, 1, 1), shape='DISK', size_y=None, spread=None):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = shape; l.size = size; l.energy = energy; l.color = color
    if size_y: l.size_y = size_y
    if spread is not None: l.spread = spread
    o = bpy.data.objects.new(name, l); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False; o.visible_glossy = False
    return o


LIGHT = {}
LIGHT_SCALE = 0.104     # 12-05 첫 시험: 노출 -4에서 벽이 선형 0.24~0.39 → 흰 벽이 0.85 안팎이 되게 줄인 값


def daylight(center, key=1.0, fill=1.0, sky=1.0, kdist=4.2, kh=0.42, kside=0.62, ksize=0.22):
    """왼쪽 화면 밖 큰 창의 낮빛(창 가운데의 밝은 면 + 더 큰 하늘 면)과 오른쪽 약한 채움.
    기본값은 첫 판의 작은 창빛(4.2m 앞 0.22m, 또렷한 그림자)이고, 12-05 손글씨 판은 모든 장면이 FIRST_LIGHT(3m 앞 1.25m)로
    짧고 부드러운 그림자를 만든다."""
    c = Vector(center); LS = LIGHT_SCALE
    kdir = Vector((-math.sin(kside) * math.cos(kh), -math.cos(kside) * math.cos(kh), math.sin(kh)))
    LIGHT['key'] = area('key', c + kdir * kdist, c, ksize, 800 * LS * key * (kdist / 4.2) ** 2, (1.0, 0.975, 0.94))
    LIGHT['sky'] = area('sky', c + Vector((-2.4, -2.4, 1.3)), c, 2.4, 380 * LS * sky, (0.93, 0.96, 1.0), shape='RECTANGLE', size_y=1.8)
    # 채움은 오른쪽 앞에서: 옆으로 너무 돌면 카드의 흐린 그림자가 왼쪽 벽(PC의 조용한 자리)에 번진다(12-05 시험)
    LIGHT['fill'] = area('fill', c + Vector((1.3, -3.1, 0.4)), c, 2.6, 260 * LS * fill, (1.0, 0.98, 0.95))
    w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.92, 0.91, 0.89, 1); bg.inputs['Strength'].default_value = 0.22


def camera(loc, target, lens, w, h, fstop=None, focus=None, shift=(0.0, 0.0)):
    if CAM_OVR: loc, target, lens = CAM_OVR[0:3], CAM_OVR[3:6], CAM_OVR[6]
    cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); col.objects.link(o); scene.camera = o
    cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36.0; cam.lens = lens; cam.shift_x, cam.shift_y = shift
    cam.clip_start = 0.02
    o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if fstop:
        cam.dof.use_dof = True; cam.dof.aperture_fstop = fstop
        cam.dof.focus_distance = focus if focus else (Vector(target) - Vector(loc)).length
    scene.render.resolution_x = int(round(w * A.scale)); scene.render.resolution_y = int(round(h * A.scale))
    scene.render.resolution_percentage = 100
    return o


def render_setup():
    r = scene.render; r.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    cy = scene.cycles; cy.device = 'GPU'; cy.samples = A.spp; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
    try: cy.denoising_use_gpu = True
    except Exception: pass
    cy.use_adaptive_sampling = False; cy.seed = 7; cy.use_animated_seed = False; cy.filter_width = A.filter
    cy.max_bounces = 8; cy.diffuse_bounces = 4; cy.glossy_bounces = 3; cy.transmission_bounces = 2; cy.transparent_max_bounces = 4
    cy.caustics_reflective = False; cy.caustics_refractive = False; cy.blur_glossy = 0.5
    r.use_persistent_data = True
    r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '8'; r.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = A.view; scene.view_settings.look = 'None'; scene.view_settings.exposure = A.exposure
    r.use_motion_blur = True; r.motion_blur_shutter = 0.5
    r.film_transparent = False


# ───────────────────────── 카드 셋 ─────────────────────────
OPEN = ['care-home', 'hotel-front', 'duty-free']
COMING = ['medical-coordinator', 'customer-care', 'trade-office']
PEG_OFF = {'care-home': 0.0, 'hotel-front': 6.0 * MM, 'duty-free': -3.0 * MM}
# 기록 카드의 손글씨: 제목과 날짜(분과 기록 번호는 바뀌는 값이라 장면에 굽지 않고 화면 글로 둔다)
RECORDS = {'care-home': ('record-care-home', 'date-1201'), 'hotel-front': ('record-hotel-front', 'date-1128'),
           'duty-free': ('record-duty-free', 'date-1124')}
COMING_KEY = {'medical-coordinator': 'medical-coordinator-2l', 'customer-care': 'customer-care', 'trade-office': 'trade-office-2l'}


def place(c, loc, rz=0.0, ry=0.0):
    c.rig.location = loc; c.rig.rotation_euler = (0, ry, rz); c.rest = (Vector(loc), rz, ry)
    return c


def open_card(job, loc, rz=0.0, ry=0.0):
    # 즉석 사진 아래 흰 여백(30mm)에 마커로 쓴 이름: PNG 높이 24mm(글자 17~19mm), 가운데 맞춤
    wy = LY['window_mm'][1] + LY['window_mm'][3]
    ink = place_ink(job, 75.0, wy + (100.0 - wy - 24.0) / 2, 24.0, 'CENTER')
    c = Card(job, 0.150, 0.100, peg_off=PEG_OFF[job], front=os.path.join(TEX, f'front_{job}.png'), back=os.path.join(TEX, f'back_{job}.png'),
             inks=[ink])
    add_peg(c, 'peg_' + job, MAT['wood'])
    return place(c, loc, rz, ry)


def coming_card(job, loc, rz=0.0, ry=0.0):
    """곧 열릴 일터: 열린 셋과 같은 인화지와 집게. 사진 칸(136×38mm)은 현상 중이고, 아래 여백(55mm)에 손글씨 이름(긴 이름은
    두 줄, 한 줄에 글자 18~19mm)과 그보다 작은 「곧 열려요」(글자 15.6mm)를 쓴다. 「곧 열려요」는 이름 마지막 줄 끝에서
    8mm 띄워 이어 쓰고 그 줄과 잉크 바닥을 맞춘다(「해외영업과 / 무역 곧 열려요」). 이름과 함께 한 덩어리로 잉크 폭 가운데,
    이름 덩어리는 여백 세로 가운데. 덩어리가 사진 칸 폭(136mm)을 넘으면 띄움만 줄인다."""
    wy = LY['window_coming_mm'][1] + LY['window_coming_mm'][3]; mh = 100.0 - wy
    key = COMING_KEY[job]; nh = 50.0 if key.endswith("-2l") else 24.0; sh = 20.0
    Hn, Hc = hand(key), hand('coming-soon')
    pn, ps = nh / Hn['h'], sh / Hc['h']                        # PNG 한 화소가 몇 mm인가
    n_left, n_right = Hn['cols'][0] * pn, (Hn['cols'][1] + 1) * pn
    last_right = (Hn['lcols'][-1][1] + 1) * pn
    s_ink = (Hc['cols'][1] + 1 - Hc['cols'][0]) * ps
    gap = 8.0
    if max(n_right, last_right + gap + s_ink) - n_left > 136.0: gap = max(5.0, 136.0 - s_ink - (last_right - n_left))
    block_w = max(n_right, last_right + gap + s_ink) - n_left
    nx = 75.0 - block_w / 2 - n_left
    r0, r1 = Hn['lines'][0][0], Hn['lines'][-1][1] + 1
    ny = wy + (mh - (r1 - r0) * pn) / 2 - r0 * pn
    name = place_ink(key, nx, ny, nh)
    bottom = ny + r1 * pn
    soon = place_ink('coming-soon', nx + last_right + gap - Hc['cols'][0] * ps, bottom - (Hc['lines'][-1][1] + 1) * ps, sh)
    c = Card(job, 0.150, 0.100, front=os.path.join(TEX, f'front_{job}.png'), kind='coming', inks=[name, soon])
    add_peg(c, 'peg_' + job, MAT['wood'])
    return place(c, loc, rz, ry)


def record_card(job, loc, butter=False, rz=0.0):
    """남긴 기록 한 장: 손글씨 제목, 이름, 날짜 셋만(「일터 체험 기록」 머리글, 분, 기록 번호는 뺐다). 집게 다리 아래에서 왼쪽 맞춤."""
    tk, dk = RECORDS[job]
    inks = [place_ink(tk, 12.0, 21.0, 22.0), place_ink('learner-name', 12.0, 45.0, 24.0), place_ink(dk, 12.0, 72.0, 19.0)]
    c = Card('rec_' + job, 0.150, 0.100, kind='record', inks=inks)
    c.wood = add_peg(c, 'peg_rec_' + job, MAT['wood'])
    c.butter = add_peg(c, 'pegb_rec_' + job, MAT['butter'], x=45 * MM) if butter else None
    return place(c, loc, rz)


# ───────────────────────── 움직임 ─────────────────────────
def clamp01(t): return min(max(t, 0.0), 1.0)


def ease_io(t): t = clamp01(t); return t * t * (3 - 2 * t)


def ease_io5(t): t = clamp01(t); return t * t * t * (t * (6 * t - 15) + 10)


def ease_out(t, p=3): t = clamp01(t); return 1 - (1 - t) ** p


def ease_in(t, p=2.2): t = clamp01(t); return t ** p


def seg(f, a, b): return (f - a) / (b - a)


def pick_state(f):
    """고름(72프레임 = 2.4초): 3프레임 쉼 → 집게를 축으로 앞으로 10° 흔들림 → 세로축으로 한 번 돌아 뒷면 →
    줄보다 4.5cm 앞에서 아주 작게 자리 잡고 64프레임부터 멈춤. (앞으로 흔들림°, 세로축°, 앞으로 m)
    벽이 카드 5cm 뒤라, 앞으로 나오기가 돌기보다 먼저 끝나야 반 바퀴 때 카드 옆 끝(7.5cm)이 벽에서 1.5cm 넘게 떨어진다."""
    swing = -10.0 * ease_out(seg(f, 3, 17), 2) * (1 - ease_io(seg(f, 19, 46)))
    turn = 180.0 * ease_io5(seg(f, 11, 50))
    turn += 2.2 * math.sin(math.pi * clamp01(seg(f, 50, 63)))
    fwd = A.fwd * ease_io(seg(f, 3, 30))
    return swing, turn, fwd


# 집게가 내려오기 전 높이: 집게 끝(0.0205m 아래)이 그림 위 끝(줄 자리에서 약 0.079m) 밖이고,
# 벽에 진 그림자(3cm 남짓 아래)도 그림 위 끝 밖이라 첫 프레임은 빈 그림과 같다.
PEG_Z0 = 0.165


def record_state(f):
    """맺음(84프레임 = 2.8초): 빈 줄 → 집게를 문 카드가 위에서 내려와 줄 1.2cm 앞에 이름 → 줄 쪽으로 물러나 38프레임에 줄에 닿고,
    바로 그 장에 카드를 문 채 3mm 떠 있던 집게가 눌려 줄까지 문다 → 함께 1mm 내려앉았다 돌아오고 아주 작게 흔들림 → 56프레임부터 멈춤.
    카드는 처음부터 집게에 물려 있어 잡히지 않은 장이 없다(12-05 다시 굽기). 끝 모습은 첫 판(카드만 1mm 내려앉음)과 같다."""
    drop = 0.25 * (1 - ease_out(seg(f, 4, 32), 3))
    t = clamp01(seg(f, 4, 36)); sway = 2.4 * math.sin(math.pi * t) * (1 - t)
    front = -0.012 * (1 - ease_io(seg(f, 24, 38)))           # 내려오는 동안 줄 앞을 지나 33프레임쯤 줄 앞면에 닿기 전에 다 내려와 있다
    press = 0.003 * (1 - ease_in(seg(f, 34, 38), 2))          # 집게: 카드를 문 채 3mm 위 → 줄에 닿는 38프레임에 눌려 앉음
    a = seg(f, 38, 46); bounce = 0.0010 * math.sin(math.pi * a) if 0 < a < 1 else 0.0
    settle = -0.0010 * ease_out(seg(f, 38, 48), 2)
    r = clamp01(seg(f, 38, 56)); rock = 1.1 * math.sin(2 * math.pi * r) * (1 - r)
    return dict(drop=drop, sway=sway, front=front, settle=settle, rock=rock,
                card_z=drop + settle - bounce, peg_z=drop + press - bounce)


def keep_state(f):
    """남김(60프레임 = 2초): 버터 집게가 카드 오른쪽 윗변으로 내려와 문다. 그림자는 4프레임, 집게는 8프레임쯤 그림에 들고 47프레임부터 멈춤."""
    pdrop = PEG_Z0 * (1 - ease_out(seg(f, 3, 26), 2.4))
    bounce = 0.0009 * math.sin(math.pi * clamp01(seg(f, 26, 34))) if f >= 26 else 0.0
    r = clamp01(seg(f, 26, 46)); rock = 0.7 * math.sin(2 * math.pi * r) * (1 - r)
    return dict(pdrop=pdrop - bounce, rock=rock)


def check_state(f):
    """확인(72프레임 = 2.4초): 부드러운 빛 띠가 카드 왼쪽 끝에서 오른쪽 끝으로 한 번 지나가며 사라진다.
    3프레임까지와 56프레임부터는 빛이 0이라 쉬는 그림과 같다."""
    t = seg(f, 3, 56)
    land = -0.095 + 0.19 * (0.5 * t + 0.5 * ease_io(t))    # 카드 면에 닿는 띠 가운데: 왼쪽 끝 2cm 밖 → 오른쪽 끝 2cm 밖
    x = land - 0.03                                          # 빛이 오른쪽으로 3cm 비껴 비춘다
    e = math.sin(math.pi * clamp01(t)) ** 0.8 if 0 < t < 1 else 0.0   # 6프레임쯤부터 띠가 카드 왼쪽 끝에 보인다
    return dict(x=x, e=e)


# ───────────────────────── 장면 짓기 ─────────────────────────
mats()


NAT_RZ = [1.6, -2.2, 2.4, -1.4, 2.0, -1.2]
NAT_RY = [0.7, -0.6, 0.5, -0.8, 0.6, -0.4]


# 첫 화면의 큰 창빛: 3m 앞 지름 1.25m. 벽이 카드 5cm 뒤라 그림자는 오른쪽 아래로 2~3cm만 비키고 가장자리가 부드럽다
FIRST_LIGHT = dict(kdist=3.0, kh=0.48, kside=0.40, ksize=1.25)


def peg_xs(centers, jobs):
    """카드 가운데를 고르게 두고, 집게 자리는 카드마다 다른 치우침(PEG_OFF)만큼 옮긴다."""
    return [x + PEG_OFF.get(j, 0.0) for x, j in zip(centers, jobs)]


def build_pc():
    """PC 첫 화면: 정면에서 본 흰 벽 앞의 한 줄. 줄은 화면 왼쪽 밖에서 오른쪽 밖까지 한 가닥이고 카드 무게만큼만 살짝 처진다.
    여섯 카드는 고른 간격(17.4cm, 사이 2.4cm)으로 그림 가운데 아래에 걸리고, 그 위 왼쪽 벽은 머리글 자리(quiet)로 비운다."""
    y = -A.gap
    order = OPEN + COMING
    line = Line.across(peg_xs([-0.435, -0.261, -0.087, 0.087, 0.261, 0.435], order), y, 0.006, rise=0.022)
    cards = {}
    for i, job in enumerate(order):     # 줄에 건 실물처럼 아주 조금씩 다르게 돌아가 있다(세로축 ±2.5°, 면 안 ±0.8°)
        rz, ry = math.radians(NAT_RZ[i]), math.radians(NAT_RY[i])
        cards[job] = open_card(job, line.peg_point(i), rz, ry) if job in OPEN else coming_card(job, line.peg_point(i), rz, ry)
    build_wall(0.0, 0.0)
    daylight((0.0, y, -0.04), **FIRST_LIGHT)
    D = 1.61                                        # 50mm로 카드 면에서 1mm가 1.38px: 이름 글자가 PC에서 21px 이상
    cam = camera((0.0, y - D, 0.0), (0.0, y, 0.0), 50.0, 1600, 900, fstop=8.0, focus=D - 0.015)
    return dict(lines=[line], line=line, order=order, cards=cards, cam=cam, w=1600, h=900)


def build_phone():
    """휴대폰 첫 화면: 같은 벽의 두 줄. 위 줄에 열린 셋, 아래 줄에 곧 열릴 셋. 바깥 카드는 쉬는 모습에서 가장자리와 60px 넘게,
    골라서 4.5cm 앞으로 나온 끝 모습에서도 30px 넘게 떨어지고, 오른쪽 아래로 비키는 그림자까지 그림 안에 든다.
    그림 세로 0.25~0.75에 모여 휴대폰이 보이는 0.16~0.84 안이다."""
    y = -A.gap; cx = 0.0
    cs = [cx - 0.164, cx, cx + 0.164]
    z1 = 0.147; z2 = z1 - (0.1035 + 0.045 + 0.031)  # 위 카드 아래 끝과 아래 집게 머리 사이 4.5cm
    l1 = Line.across(peg_xs(cs, OPEN), y, z1, rise=0.02, name='cord_up')
    l2 = Line.across(cs, y, z2, rise=0.02, name='cord_lo')
    cards = {}
    for i, job in enumerate(OPEN): cards[job] = open_card(job, l1.peg_point(i), math.radians(NAT_RZ[i]), math.radians(NAT_RY[i]))
    for i, job in enumerate(COMING): cards[job] = coming_card(job, l2.peg_point(i), math.radians(NAT_RZ[i + 3]), math.radians(NAT_RY[i + 3]))
    build_wall(0.0, 0.0)
    daylight((0.0, y, (z1 + z2) / 2 - 0.05), **FIRST_LIGHT)
    D = 0.75                                        # 카드 면에서 1mm가 2.0px: 「곧 열려요」도 30px 이상
    cam = camera((0.0, y - D, 0.0), (0.0, y, 0.0), 50.0, 1080, 1440, fstop=8.0, focus=D - 0.02)
    return dict(lines=[l1, l2], line=l1, order=OPEN, cards=cards, cam=cam, w=1080, h=1440)


def build_close(butter):
    """맺음 · 남김 · 확인: 가까운 시점의 줄 한 토막과 기록 카드 하나(카드가 그림 폭의 60%쯤). 벽과 빛은 첫 화면과 같다
    (벽은 줄 5cm 뒤, 큰 창빛이라 그림자가 짧고 부드럽다. 12-05 손글씨 판)."""
    yc = -A.gap
    line = Line([(-0.60, yc, 0.045), (0.0, yc, 0.0), (0.60, yc, 0.045)], 0.04)
    c = record_card('care-home', line.peg_point(0), butter=butter)
    build_wall(0.0, 0.0)
    daylight((0.0, yc, -0.04), **FIRST_LIGHT)
    tgt = Vector((0.0, yc, -0.046)); d = 0.60
    loc = tgt + d * Vector((-math.sin(math.radians(8)) * math.cos(math.radians(6)), -math.cos(math.radians(8)) * math.cos(math.radians(6)), math.sin(math.radians(6))))
    cam = camera(tuple(loc), tuple(tgt), 85.0, 1080, 1080, fstop=11.0)
    return dict(lines=[line], line=line, order=['rec'], cards={'rec': c}, cam=cam, w=1080, h=1080)


def build_records():
    """남긴 기록 셋: 가운데 앞에 요양보호사(버터 집게). 양옆 카드는 안쪽 끝이 벽 쪽으로 7° 물러나
    가운데 카드 뒤로 4mm쯤 들어가고, 가운데 카드가 1.2cm 낮게 걸려 앞에 선 차례가 보인다."""
    yc = -A.gap
    pegs = [(-0.145, 0.010), (0.0, -0.002), (0.145, 0.010)]
    line = Line([(-0.62, yc, 0.20)] + [(x, yc, z) for x, z in pegs] + [(0.62, yc, 0.20)], 0.05)
    cards = {}
    for i, (job, rz) in enumerate([('hotel-front', math.radians(7)), ('care-home', 0.0), ('duty-free', math.radians(-7))]):
        cards[job] = record_card(job, line.peg_point(i), butter=(job == 'care-home'), rz=rz)
    build_wall(0.0, 0.0)
    daylight((0.0, yc, -0.04), **FIRST_LIGHT)
    cam = camera((-0.03, yc - 0.695, 0.045), (0.0, yc, -0.035), 50.0, 1080, 1080, fstop=11.0)
    return dict(lines=[line], line=line, order=['hotel-front', 'care-home', 'duty-free'], cards=cards, cam=cam, w=1080, h=1080)


if A.shot == 'pc': S = build_pc()
elif A.shot == 'phone': S = build_phone()
elif A.shot == 's2': S = build_close(butter=(A.clip == 'keep'))
elif A.shot == 's4': S = build_close(butter=True)
elif A.shot == 's3': S = build_records()
else: raise SystemExit('shot?')
CARDS = S['cards']; LINE = S['line']

if A.shot == 's4':
    # 확인의 빛 띠: 카드 22cm 앞의 가는 면광. 빛 연결로 카드와 집게만 밝혀 벽에는 띠가 지지 않는다.
    # 빛의 폭(3.5cm)과 퍼짐(10°)이 비슷해 띠의 단면이 가장자리 없이 부드러운 산 모양이 된다.
    yb = -A.gap
    S['band'] = area('band', (-0.125, yb - 0.22, -0.046), (-0.125 + 0.03, yb, -0.046), 0.035, 0.0, (1.0, 0.985, 0.96),
                     shape='RECTANGLE', size_y=0.30, spread=math.radians(10))
    # 반사에는 비치지 않게 한다: 켜 두면 글자 위로 띠가 번들거려 짙은 글자가 회색으로 바랜다(12-05 첫 판 시험)
    S['band'].rotation_euler.rotate_axis('Z', math.radians(8)); S['band'].visible_glossy = False
    recv = bpy.data.collections.new('band_recv')
    for c in CARDS.values():
        for o in c.parts + c.pegs: recv.objects.link(o)
    S['band'].light_linking.receiver_collection = recv
    S['band_e'] = BAND_E

if A.shot in ('pc', 'phone') and A.clip in OPEN:     # 고른 카드가 앞으로 나오면 그 집게가 문 줄도 따라 당겨진다
    LINE.add_pull(S['order'].index(A.clip), (0, -A.fwd, 0))


# ───────────────────────── 상태 걸기 ─────────────────────────
def set_pick(job, f):
    c = CARDS[job]; loc, rz, ry = c.rest
    sw, tu, fw = pick_state(f)
    k = 1 - ease_io(seg(f, 11, 50))          # 돌면서 쉬던 기울기는 풀려 끝 모습은 반듯하다
    c.rig.location = loc + Vector((0, -fw, 0))
    c.rig.rotation_euler = (math.radians(sw), ry * k, rz * k + math.radians(tu))
    if LINE.key is not None: LINE.key.value = fw / A.fwd


def set_close(f):
    c = CARDS['rec']
    st = record_state(f if A.shot == 's2' and A.clip in ('record', 'rest') else 84)
    rock = st['rock']
    if c.butter is not None:
        if A.shot == 's2' and A.clip == 'keep':
            ks = keep_state(f); c.butter.location = (45 * MM, 0, ks['pdrop']); rock += ks['rock']
        else:
            c.butter.location = (45 * MM, 0, 0)
    c.move_body(Vector((0, st['front'], st['card_z'])), -st['sway'] * 0.6, rock)
    # 나무 집게는 카드와 한 몸으로 내려오고 흔들린다(남김의 버터 집게 흔들림은 카드에만, 첫 판과 같게)
    c.wood.location = (0, st['front'], st['peg_z'])
    c.wood.rotation_euler = (math.radians(-st['sway'] * 0.6), math.radians(st['rock']), 0)
    if 'band' in S:
        ck = check_state(f); S['band'].location.x = ck['x']; S['band'].data.energy = S['band_e'] * ck['e']


def apply(f):
    if A.shot in ('pc', 'phone') and A.clip in OPEN: set_pick(A.clip, f)
    elif A.shot in ('s2', 's4'): set_close(f)


# ───────────────────────── rect(그림 크기 비율 [x, y, w, h]) ─────────────────────────
cam_o = S['cam']


def project(objs):
    dg = bpy.context.evaluated_depsgraph_get(); xs, ys = [], []
    for o in objs:
        ev = o.evaluated_get(dg); me = ev.to_mesh(); M = np.array(ev.matrix_world)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        co = co[::max(1, len(co) // 5000)] @ M[:3, :3].T + M[:3, 3]
        for v in co:
            p = world_to_camera_view(scene, cam_o, Vector(v)); xs.append(p.x); ys.append(1 - p.y)
        ev.to_mesh_clear()
    return np.array(xs), np.array(ys)


def rect_of(objs):
    xs, ys = project(objs)
    return [round(float(xs.min()), 4), round(float(ys.min()), 4), round(float(xs.max() - xs.min()), 4), round(float(ys.max() - ys.min()), 4)]


def ink_rects(c):
    """카드 앞면 손글씨의 글줄마다 그림 위 상자. 앞면이 카메라를 보지 않으면(돌아서 뒷면) 뺀다."""
    dg = bpy.context.evaluated_depsgraph_get(); Mw = c.card.evaluated_get(dg).matrix_world
    nrm = (Mw.to_3x3() @ Vector((0, -1, 0))).normalized(); out = []
    for ink in c.inks:
        for box in ink['boxes']:
            P = [Mw @ Vector(p) for p in c.ink_points(box)]
            if nrm.dot((cam_o.matrix_world.translation - P[0]).normalized()) < 0.2: continue
            q = [world_to_camera_view(scene, cam_o, p) for p in P]; xs = [v.x for v in q]; ys = [1 - v.y for v in q]
            out.append({'key': ink['key'], 'rect': [round(min(xs), 4), round(min(ys), 4), round(max(xs) - min(xs), 4), round(max(ys) - min(ys), 4)]})
    return out


def write_rects(tag):
    bpy.context.view_layer.update()
    out = {job: rect_of(c.parts + c.pegs) for job, c in CARDS.items()}
    cords = []
    for ln in S['lines']:
        xs, ys = project([ln.obj]); inside = (xs >= 0) & (xs <= 1) & (ys >= 0) & (ys <= 1)
        cords.append({'xmin_in': round(float(xs[inside].min()), 4), 'xmax_in': round(float(xs[inside].max()), 4),
                      'ymin_in': round(float(ys[inside].min()), 4), 'ymax_in': round(float(ys[inside].max()), 4)})
    names = {job: ink_rects(c) for job, c in CARDS.items() if c.inks}      # 손글씨 글줄마다 잉크 상자
    path = os.path.join(OUT, f'rects_{A.shot}_{A.clip}_{tag}.json')
    json.dump({'shot': A.shot, 'clip': A.clip, 'tag': tag, 'w': S['w'], 'h': S['h'], 'rects': out, 'cords': cords, 'names': names},
              open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('rects', tag, json.dumps(out, ensure_ascii=False), json.dumps(cords), flush=True)
    if names:   # 글줄마다 [글자 높이 px, 너비 px]
        print('names', tag, json.dumps({k: [[n['key'], round(n['rect'][3] * S['h'], 1), round(n['rect'][2] * S['w'], 1)] for n in v]
                                         for k, v in names.items()}, ensure_ascii=False), flush=True)


def wall_clearance(frames):
    """고름 동안 고른 카드(종이와 집게)가 벽(y=0)에 가장 가까이 간 거리(mm)와 그 프레임."""
    c = CARDS[A.clip]; best = (1e9, None)
    for f in frames:
        apply(f); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
        for o in c.parts + c.pegs:
            ev = o.evaluated_get(dg); me = ev.to_mesh(); M = np.array(ev.matrix_world)
            co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
            y = (co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])[:, 1].max(); ev.to_mesh_clear()
            if -y < best[0]: best = (-y, f)
    print('wall_clearance', A.clip, round(best[0] * 1000, 1), 'mm at f', best[1], flush=True)


FR = []
if A.frames:                                    # 예: 1,4-64 (멈춘 프레임은 가_마감.py가 같은 그림으로 채운다)
    for part in A.frames.split(','):
        if '-' in part: a_, b_ = part.split('-'); FR += list(range(int(a_), int(b_) + 1))
        else: FR.append(int(part))
    FR = sorted(set(FR))
first = FR[0] if FR else (int(A.still) if A.still else 1)
apply(first)
if A.layout:
    write_rects(f'f{first}')
    if FR: apply(FR[-1]); write_rects(f'f{FR[-1]}')
    if FR and A.shot in ('pc', 'phone') and A.clip in OPEN: wall_clearance(range(1, 73))
    raise SystemExit(0)

render_setup()
name = f'{A.shot}-{A.clip}' + (f'-{A.tag}' if A.tag else '')
if not FR:
    scene.frame_set(1); apply(first)
    scene.render.filepath = os.path.join(OUT, name + '.png'); t = time.time()
    bpy.ops.render.render(write_still=True); print('굽기', name, round(time.time() - t, 1), '초', flush=True)
    write_rects(f'f{first}')
else:
    # 움직임은 프레임마다 값을 박아(앞 · 뒤 한 프레임 더) 모션 블러가 걸리게 한다
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    for f in range(FR[0] - 1, FR[-1] + 2):
        apply(f)
        for c in CARDS.values():
            c.rig.keyframe_insert('location', frame=f); c.rig.keyframe_insert('rotation_euler', frame=f)
            for o in c.parts + c.pegs:
                o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_euler', frame=f)
        if LINE.key is not None: LINE.key.keyframe_insert('value', frame=f)
        if 'band' in S: S['band'].keyframe_insert('location', frame=f); S['band'].data.keyframe_insert('energy', frame=f)
    fd = os.path.join(OUT, 'frames', name); os.makedirs(fd, exist_ok=True)
    t0 = time.time()
    for f in FR:
        scene.frame_set(f); scene.render.filepath = os.path.join(fd, f'{f:04d}.png'); t = time.time()
        bpy.ops.render.render(write_still=True); print('굽기', name, f, round(time.time() - t, 2), '초', flush=True)
    print('모두', name, len(FR), '장', round(time.time() - t0, 1), '초', flush=True)
    scene.frame_set(FR[-1]); write_rects(f'f{FR[-1]}')
