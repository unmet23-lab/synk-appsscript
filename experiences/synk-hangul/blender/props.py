# 말이 되는 골목 — 손에 쥐는 것: 자수틀, 양모 낱자, 실땀 자리, 집게, 바지랑대, 김. 화면을 똑바로 보고 굽는다.
# node <bake.mjs> …/props.py -- <hoop,pole,peg,puff,jamo,seat|all> <곱기 px/틀 단위> <표본> <나갈 폴더> [set=ㄱㄴㄹ…]
import sys, os, math, json, time, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                            # noqa: E402
import felt as Q                                      # noqa: E402
from felt import L, say                               # noqa: E402
import soft as S                                      # noqa: E402
import jamo as J                                      # noqa: E402
from mathutils import Vector                          # noqa: E402

FIVE = ['front', 'left', 'top', 'right', 'bot']
LOOK = {'front': ((0.75, 0.80, 1.0), 0.55), 'left': ((0.5, 0.62, 1.0), 0.35), 'top': ((1.0, 0.72, 0.40), 0.75), 'right': ((0.6, 0.6, 0.8), 0.15)}
HALF = 0.36               # 글자 네모의 반너비(틀의 바깥 지름을 1로)
R = 0.031                 # 획의 반지름
TAU = math.pi * 2


def lights():
    Q.groups(FIVE)

    def put(g, off, e, s):
        o = Q.light(g, 'AREA', e, off, (0, 0, 0), size=s)
        o.visible_camera = False
    put('front', (0.0, -5.0, 0.6), 300, 3.2)
    for g, x, z in (('left', -1, 0), ('right', 1, 0), ('top', 0, 1), ('bot', 0, -1)):
        put(g, (x * 3.7, -1.5, z * 3.7), 165, 1.5)
    Q.sky('front', 0.28)


def clear():
    for o in list(bpy.data.objects):
        if o.type not in ('LIGHT', 'CAMERA'):
            bpy.data.objects.remove(o)


def shoot(name, w, h, cx, cz, ppu, samples, out, **extra):
    """(cx, cz)를 가운데로 w×h를 찍는다."""
    root = L.empty('all', (-cx, 0, -cz))
    for o in list(bpy.data.objects):
        if o.parent is None and o is not root and o.type not in ('LIGHT', 'CAMERA'):
            o.parent = root
    bpy.context.view_layer.update()
    S.front_view(w, h, ppu, samples)
    sh = S.Shot(os.path.join(out, name), (cx - w / 2, cx + w / 2, cz - h / 2, cz + h / 2), ppu, names=FIVE, world=False)
    sh.snap()
    sh.save(ids=np.array([0]), n=1, **extra)
    clear()


def hoop(ppu, sm, out):
    """나무 자수틀에 팽팽히 끼운 남색 펠트. 위의 놋쇠 나사가 위아래를 알려 준다."""
    navy, nh = Q.pair('cloth', '#26376A', 0.20, 5.0, bump=0.8)
    N, M = 128, 40
    V, F = [], []
    for i in range(M + 1):
        r = 0.468 * i / M
        for j in range(N):
            a = TAU * j / N
            z = -0.018 * (1 - (r / 0.468) ** 2) + 0.020 * max(0, (r - 0.43) / 0.038) ** 2
            V.append((r * math.cos(a), z, r * math.sin(a)))
    for i in range(M):
        for j in range(N):
            F.append((i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j))
    cl = L.mesh('cloth', V, [f[::-1] for f in F], navy)
    Q.fuzz(cl, 90000, 0.026, 0.0006, nh, None, front=False, far=False, lift=0.10, seed=1)
    Q.fuzz(cl, 3000, 0.070, 0.0011, nh, None, front=False, far=False, lift=0.08, curl=1.4, seed=2, name='b')
    oak = L.oak('X', '#C08A55', 'hoop')
    for r0, r1, y0, y1 in ((0.462, 0.500, -0.040, 0.030), (0.440, 0.459, -0.030, 0.030)):
        prof = []
        for k in range(24):                                  # 모서리가 둥근 띠
            a = TAU * k / 24
            c, s = math.cos(a), math.sin(a)
            e = 0.45
            prof.append(((r0 + r1) / 2 + (r1 - r0) / 2 * abs(c) ** e * (1 if c > 0 else -1), (y0 + y1) / 2 + (y1 - y0) / 2 * abs(s) ** e * (1 if s > 0 else -1)))
        V, F = [], []
        A = 220
        gap = 0.016 if r0 > 0.46 else 0.0
        for i in range(A + (1 if gap else 0)):
            t = (math.pi / 2 + gap) + (TAU - 2 * gap) * i / A
            for r, y in prof:
                V.append((r * math.cos(t), y, r * math.sin(t)))
        K = len(prof)
        for i in range(A):
            for k in range(K):
                b = ((i + 1) % A if not gap else i + 1)
                F.append((i * K + k, b * K + k, b * K + (k + 1) % K, i * K + (k + 1) % K))
        o = L.mesh('ring', V, F, oak)
    brass = L.mat('brass', '#C99A45', rough=0.30, metal=0.9)
    for s in (-1, 1):
        L.rbox('lug', (0.024, 0.044, 0.066), 0.008, brass, None, (s * 0.024, -0.006, 0.512))
    L.cyl('bolt', 0.0105, 0.150, brass, None, (0.018, -0.006, 0.522), (0, math.radians(90), 0), bevel=0.003, seg=24)
    L.cyl('nut', 0.026, 0.026, brass, None, (0.090, -0.006, 0.522), (0, math.radians(90), 0), bevel=0.006, seg=10)
    shoot('hoop', 1.12, 1.12, 0, 0.02, ppu, sm, out)


def pole(ppu, sm, out):
    wood = L.oak('Z', '#A87A50', 'pole')
    L.cyl('p', 0.030, 1.5, wood, None, (0, 0.05, -0.75), bevel=0.006, seg=40, r2=0.026)
    shoot('pole', 0.12, 1.10, 0, -0.55, ppu * 0.7, sm, out)


def peg(ppu, sm, out):
    wood = L.oak('Z', '#D8AE78', 'peg')
    for s in (-1, 1):
        o = L.rbox('p', (0.021, 0.030, 0.150), 0.006, wood, None, (s * 0.0125, 0, 0.0))
        o.rotation_euler.y = -s * math.radians(2.6)
    st = L.mat('steel', '#B9BDC4', rough=0.28, metal=1.0)
    for k in range(3):
        L.tube('sp', [(-0.026, -0.018 + k * 0.0, 0.018 + k * 0.007), (0, -0.021, 0.020 + k * 0.007), (0.026, -0.018, 0.018 + k * 0.007)], 0.0028, st)
    shoot('peg', 0.10, 0.20, 0, 0, ppu, sm, out)


def puff(ppu, sm, out):
    """김과 솜뭉치: 흰 양모 구름."""
    w, h = Q.pair('puff', '#F4F1EC', 0.08, 5.0)
    rng = np.random.default_rng(4)
    parts = [('ball', (0, 0, 0), (0.15, 0.13, 0.13))]
    for i in range(11):
        a = TAU * i / 11 + rng.normal() * 0.2
        r = 0.105 + 0.03 * rng.random()
        parts.append(('ball', (math.cos(a) * 0.125, rng.normal() * 0.03, math.sin(a) * 0.105), (r * 0.8,) * 3))
    b = L.clay('puff', parts, 0.012, 10, w, None, lump=0.012, lump_scale=6)
    Q.fuzz(b, 110000, 0.030, 0.0005, h, None, front=False, far=False, lift=0.40, curl=1.6, seed=1)
    Q.fuzz(b, 6000, 0.055, 0.0006, h, None, front=False, far=False, lift=0.55, curl=1.9, seed=2, name='b')
    shoot('puff', 0.62, 0.58, 0, 0, ppu * 0.6, sm, out)


def wisp(ppu, sm, out):
    """김과 연기: 손으로 성기게 뜯어낸 솜 한 줌. 뒤가 비치고, 부풀며 말려 오르다 올올이 풀어진다(열 장)."""
    f = [.0, .06, .14, .24, .36, .50, .64, .77, .88, .96]
    # 덩이 여섯: [태어난 자리, 다 자란 자리, 처음 크기, 다 자란 크기]
    lobes = [((0, 0, -.015), (.010, 0, .045), .062, .140), ((-.022, .01, -.03), (-.100, .02, .000), .042, .104), ((.026, -.01, -.015), (.104, -.02, .050), .038, .098),
             ((.008, 0, .022), (.032, 0, .142), .034, .092), ((-.014, 0, .014), (-.064, -.01, .104), .030, .082), ((-.006, 0, -.045), (-.022, 0, -.120), .026, .060)]
    m = bpy.data.materials.new('MAT-wispvol')
    m.use_nodes = True
    n = L.NT(m)
    n.nt.nodes.remove(n.b)
    v = n.coord('Object')
    val = {}

    def num(k):
        q = n.node('ShaderNodeValue')
        val[k] = q.outputs[0]
        return q.outputs[0]

    def vec(k):
        q = n.node('ShaderNodeCombineXYZ')
        val[k] = q
        return q.outputs[0]

    def vm(op, a_, b_=None, scale=None):
        q = n.node('ShaderNodeVectorMath', operation=op)
        n.link(a_, q.inputs[0])
        if b_ is not None:
            if isinstance(b_, tuple):
                q.inputs[1].default_value = b_
            else:
                n.link(b_, q.inputs[1])
        if scale is not None:
            q.inputs[3].default_value = scale
        return q.outputs[1] if op in ('LENGTH', 'DISTANCE') else q.outputs[0]

    def cloud(at, scale, detail, rough, seed, color=False):
        q = n.node('ShaderNodeTexNoise', noise_dimensions='4D')
        L.setv(q, Scale=scale, Detail=detail, Roughness=rough)
        n.link(n.math('ADD', num(f'w{seed}'), float(seed)), L.sock(q, 'W'))
        n.link(at, L.sock(q, 'Vector'))
        return q.outputs[1] if color else L.sock(q, 'Fac', True)
    # 결을 따라 휘감기게 자리를 먼저 비튼다
    warp = vm('SCALE', vm('SUBTRACT', cloud(v, 7.0, 2, 0.5, 1, True), (0.5, 0.5, 0.5)), scale=0.115)
    p_ = vm('ADD', v, warp)
    sum_ = None
    for i in range(len(lobes)):
        d = n.math('DIVIDE', vm('DISTANCE', p_, vec(f'c{i}')), num(f'r{i}'))
        g = n.math('EXPONENT', n.math('MULTIPLY', n.math('MULTIPLY', d, d), -1.15))
        sum_ = g if sum_ is None else n.math('ADD', sum_, g)
    lump = cloud(p_, 17.0, 6, 0.62, 2)
    st = n.node('ShaderNodeMapping')
    st.inputs['Scale'].default_value = (1.0, 1.0, 0.26)
    st.inputs['Rotation'].default_value = (0.3, 0.5, 0.2)
    n.link(vm('ADD', p_, vm('SCALE', vm('SUBTRACT', cloud(v, 15.0, 2, 0.5, 3, True), (0.5, 0.5, 0.5)), scale=0.10)), st.inputs['Vector'])
    fib = cloud(st.outputs[0], 92.0, 4, 0.72, 4)
    body = n.math('SUBTRACT', n.math('ADD', sum_, n.math('MULTIPLY', n.math('SUBTRACT', lump, 0.5), 2.3)), num('cut'))
    body = n.math('MULTIPLY', body, num('edge'), clamp=True)
    body = n.math('MULTIPLY', body, n.math('SUBTRACT', n.math('MULTIPLY', sum_, 5.0), 0.35, clamp=True))      # 덩이에서 먼 곳의 부스러기는 지운다
    hairy = n.math('MULTIPLY', n.math('SUBTRACT', fib, num('comb')), 5.5, clamp=True)
    dens = n.math('MULTIPLY', n.math('MULTIPLY', body, n.math('ADD', n.math('MULTIPLY', hairy, 0.86), 0.14)), num('thick'))
    vol = n.node('ShaderNodeVolumePrincipled')
    L.setv(vol, Color=(0.97, 0.965, 0.955, 1), Anisotropy=0.15)
    vol.inputs['Density Attribute'].default_value = ''
    n.link(dens, vol.inputs['Density'])
    n.link(vol.outputs[0], n.out.inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=0.80)
    box = bpy.context.object
    box.scale = (1, 0.62, 1)
    bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
    box.data.materials.append(m)
    w, h = 0.76, 0.84
    S.front_view(w, h, ppu * 0.45, sm)
    sc = L.scene()
    sc.cycles.volume_bounces, sc.cycles.max_bounces = 10, 12
    sc.cycles.use_adaptive_sampling = False
    sh = S.Shot(os.path.join(out, 'wisp'), (-w / 2, w / 2, -h / 2, h / 2), ppu * 0.45, names=FIVE, world=False)
    for q in f:
        e = 1 - (1 - q) ** 2.2
        for i, (c0, c1, r0, r1) in enumerate(lobes):
            for k in range(3):
                val[f'c{i}'].inputs[k].default_value = c0[k] + (c1[k] - c0[k]) * e
            val[f'r{i}'].default_value = r0 + (r1 - r0) * e
        for k, sp in ((1, 0.55), (2, 0.85), (3, 0.5), (4, 0.35)):
            val[f'w{k}'].default_value = q * sp
        val['cut'].default_value = 0.30 + 0.62 * q ** 1.7
        val['edge'].default_value = 3.0 - 1.7 * q
        val['comb'].default_value = 0.36 + 0.16 * q
        val['thick'].default_value = 120 * (1 - q) ** 1.1 + 34
        sh.snap()
    sh.save(ids=np.arange(len(f)), n=len(f))
    S.contact(os.path.join(out, 'wisp.png'), os.path.join(out, 'wisp'), LOOK)
    clear()


NAMES = {'ㄱ': 'g', 'ㄴ': 'n', 'ㄷ': 'd', 'ㄹ': 'r', 'ㅁ': 'm', 'ㅂ': 'b', 'ㅅ': 's', 'ㅇ': 'ng', 'ㅈ': 'j', 'ㅏ': 'a', 'ㅓ': 'eo', 'ㅗ': 'o', 'ㅜ': 'u', 'ㅡ': 'eu', 'ㅣ': 'i'}


def extent(j, seat='top'):
    """낱자의 (너비, 높이): 획 가운데 선으로 잰다."""
    if j in 'ㅏㅓㅗㅜㅡㅣ':
        st = J.vowel_strokes(j)
        xs, zs = [p[0] for s in st for p in s], [p[1] for s in st for p in s]
        return (max(xs) - min(xs)) * HALF, (max(zs) - min(zs)) * HALF
    _, _, w, h = J.SEAT[seat]
    if j == 'ㅇ':
        return min(w * 0.74, h * 1.12) * HALF, h * 1.02 * HALF
    return w * HALF, h * HALF


def letter(j, ppu, sm, out, seat='top'):
    cream = Q.felt('cream', '#F1E5CF', '#FBF3E3', '#DCCDB3', 9, bump=0.7)
    ch = Q.hairmat('cream_h', '#F8F0E0', '#FFFAF0', '#E6D8C0')
    ob, _ = J.piece(j, 'vow' if j in 'ㅏㅓㅗㅜㅡㅣ' else seat, HALF, R, 'jm', cream, seed=ord(j) % 17, voxel=0.0036)
    ob.location = (0, 0, 0)
    Q.fuzz(ob, 260000, 0.0125, 0.00042, ch, None, front=False, far=False, lift=0.24, seed=1)
    Q.fuzz(ob, 9000, 0.027, 0.0006, ch, None, front=False, far=False, lift=0.26, curl=1.4, seed=2, name='b')
    w, h = extent(j, seat)
    m = 2 * (R + 0.022)
    shoot(('l_' if seat == 'ltop' else 'j_') + NAMES[j], w + m, h + m, 0, 0, ppu, sm, out)


def seat(j, ppu, sm, out, seat='top'):
    """낱자가 앉을 자리: 실 한 줄로 쓴 글자."""
    th = L.mat('seatthread', '#EFE3CC', rough=0.8, sheen=0.4)
    if j in 'ㅏㅓㅗㅜㅡㅣ':
        st = J.vowel_strokes(j)
        xs, zs = [p[0] for s in st for p in s], [p[1] for s in st for p in s]
        cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
        lines = [[((x - cx) * HALF, (z - cz) * HALF) for x, z in s] for s in st]
    elif j == 'ㅇ':
        w, h = extent(j, seat)
        lines = [[(w / 2 * math.cos(a), h / 2 * math.sin(a)) for a in np.linspace(0, TAU, 41)]]
    else:
        _, _, w, h = J.SEAT[seat]
        lines = [Q.stroke([(x * w * HALF / 0.86 / 2, z * h * HALF / 0.82 / 2) for x, z in s], R * 1.5) for s in Q.JAMO[j]]
    for i, ln in enumerate(lines):
        Q.dashes(f'st{i}', [(x, 0, z) for x, z in ln], th, on=0.030, off=0.019, r=0.0062, lift=0.006, seed=i + 2)
    w, h = extent(j, seat)
    m = 2 * (R + 0.022)
    shoot(('sl_' if seat == 'ltop' else 's_') + NAMES[j], w + m, h + m, 0, 0, ppu, sm, out)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = dict(o.split('=') for o in a if '=' in o)
    what, ppu, sm, out = a[0].split(','), float(a[1]), int(a[2]), a[3]
    L.reset()
    lights()
    chars = opt.get('set', 'ㅂㅜㄹㅁㄴㄱㅗㅇㅏㅅㄷ')
    for k, fn in (('hoop', hoop), ('pole', pole), ('peg', peg), ('puff', puff), ('wisp', wisp)):
        if k in what or what == ['all']:
            try:
                fn(ppu, sm, out)
            except Exception:
                traceback.print_exc()
    for k, fn in (('jamo', letter), ('seat', seat)):
        if k in what or what == ['all']:
            for j in chars:
                for st in ('top',) if j in 'ㅏㅓㅗㅜㅡㅣ' or 'low' in opt else ('top', 'ltop'):
                    try:
                        fn(j, ppu, sm if k == 'jamo' else max(24, sm // 2), out, st)
                    except Exception:
                        traceback.print_exc()
    say('끝')
