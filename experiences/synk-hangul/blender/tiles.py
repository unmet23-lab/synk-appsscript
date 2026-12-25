# 말이 되는 골목 — 두 주 뒤와 4급의 손거리: 천에 도려 붙인 낱말 조각과, 무엇에든 얹는 펠트 입. 화면을 똑바로 보고 굽는다.
# node <bake.mjs> …/tiles.py -- <tile,mouth|all> <곱기 px/u> <표본> <나갈 폴더> [set=곰+이+…]
import sys, os, math, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                            # noqa: E402
import felt as Q                                      # noqa: E402
from felt import L, say                               # noqa: E402
import soft as S                                      # noqa: E402
import props as P                                     # noqa: E402
from things import solid                              # noqa: E402

FONT = os.path.join(Q.REPO, 'desktop', 'assets', 'shortform', 'SUIT-SemiBold.otf')      # 더 굵으면 「물」과 「를」의 속이 메워진다
H, TALL = 0.210, 0.152                                # 조각의 키와 글자의 크기(골목의 길이로)
# 천: 이름씨는 크림, 하는 쪽을 가리키는 이·가는 산호, 당하는 쪽을 가리키는 을·를은 바다, 하는 말은 쪽빛, 4급의 꼬리는 겨자
CLOTH = {'noun': ('#EADFC8', '#26376A', '#B7A888'), 'subj': ('#D9604C', '#FBF1DF', '#F6D9C6'), 'obj': ('#2F7F92', '#FBF1DF', '#CFE6E4'), 'verb': ('#2A3C74', '#F6EAD2', '#C9D0E6'), 'end': ('#DDA63C', '#26376A', '#8A6420')}
TILES = {'곰': ('w_gom', 'noun'), '물고기': ('w_fish', 'noun'), '무': ('w_mu', 'noun'), '달': ('w_dal', 'noun'), '소': ('w_so', 'noun'), '감': ('w_gam', 'noun'), '비토': ('w_bito', 'noun'),
         '이': ('p_i', 'subj'), '가': ('p_ga', 'subj'), '을': ('p_eul', 'obj'), '를': ('p_reul', 'obj'), '먹어요': ('v_eat', 'verb'), '업어요': ('v_carry', 'verb'), '넘어': ('v_fall', 'verb'),
         '졌어요': ('e_did', 'end'), '질 뻔했어요': ('e_almost', 'end'), '진 척했어요': ('e_sham', 'end')}


def slab(name, w, h, r, thick, material):
    """모서리가 둥근 천 조각(앞은 -y)."""
    out = [(x, z) for x, z in L.rrect(w, h, r, n=8)]
    V, F = [], []
    rows = [(0.985, 0.0), (1.0, 0.25), (1.0, 0.75), (0.985, 1.0)]
    n = len(out)
    for k, q in rows:
        V += [(x * (1 - (1 - k) * h / w), -thick / 2 + thick * q, z * k) for x, z in out]
    for i in range(len(rows) - 1):
        F += [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for j in range(n)]
    F += [tuple(reversed(range(n))), tuple((len(rows) - 1) * n + j for j in range(n))]
    ob = L.mesh(name, V, F, material)
    rm = ob.modifiers.new('r', 'REMESH')
    rm.mode, rm.voxel_size = 'VOXEL', 0.0042
    sm = ob.modifiers.new('s', 'SMOOTH')
    sm.factor, sm.iterations = 0.5, 3
    return solid(ob)


def letters(text, material):
    """도려낸 양모 글자. 모서리를 둥글려 가위로 자른 천처럼 도톰하다."""
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.font, cu.size = text, bpy.data.fonts.load(FONT, check_existing=True), TALL
    cu.align_x, cu.align_y, cu.extrude, cu.space_character = 'CENTER', 'CENTER', 0.0085, 1.02
    ob = bpy.data.objects.new('t', cu)
    L.link(ob, None)
    ob.rotation_euler.x = math.radians(90)
    bpy.context.view_layer.update()
    ob = solid(ob)
    ob.data.materials.clear()
    ob.data.materials.append(material)
    rm = ob.modifiers.new('r', 'REMESH')
    rm.mode, rm.voxel_size = 'VOXEL', 0.00145
    sm = ob.modifiers.new('s', 'SMOOTH')
    sm.factor, sm.iterations = 0.5, 4
    ob = solid(ob)
    co = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    mid = (co.min(0) + co.max(0)) / 2
    co -= np.array([mid[0], 0, mid[2]], np.float32)
    ob.data.vertices.foreach_set('co', co.ravel())
    ob.data.update()
    return ob, float(co[:, 0].max() - co[:, 0].min())


def tile(text, ppu, sm, out):
    name, kind = TILES[text]
    cloth, ink, thread = CLOTH[kind]
    f, h = Q.pair('c_' + kind, cloth, 0.12, 6.0)
    g, gh = Q.pair('i_' + kind, ink, 0.12, 9.0)
    t, wide = letters(text, g)
    small = kind in ('subj', 'obj')
    w = wide + (0.066 if small else 0.088)
    b = slab('b', w, H, 0.034, 0.024, f)
    Q.fuzz(b, 90000, 0.013, 0.0004, h, None, front=False, far=False, lift=0.12, seed=len(text) + 3)
    Q.fuzz(b, 3200, 0.028, 0.0006, h, None, front=False, far=False, lift=0.14, curl=1.4, seed=9, name='b')
    t.location = (0, -0.0165, 0)
    Q.fuzz(t, 260000, 0.0042, 0.00026, gh, None, front=False, far=False, lift=0.22, seed=4)
    Q.dashes('d', Q.rr_path(0, 0, w - 0.026, H - 0.026, 0.024, -0.0128), L.mat('th_' + kind, thread, rough=0.8, sheen=0.4), on=0.017, off=0.012, r=0.0027, lift=0.002, closed=True, seed=3)
    m = 0.030
    P.shoot(name, w + m, H + m, 0, 0, ppu, sm, out, wide=np.array(w), text=np.array(text), kind=np.array(kind))


def mouth(ppu, sm, out):
    """펠트 입 여섯 장: 다문 입 → 활짝 벌린 입. 스톱모션의 갈아 끼우는 입이다."""
    dark, dh = Q.pair('mdark', '#4A1626', 0.20, 8.0)
    red, rh = Q.pair('mred', '#D8564E', 0.14, 8.0)
    cream, ch = Q.pair('mteeth', '#FBF3E2', 0.05, 8.0)
    W, HH = 0.40, 0.36
    sh = None
    for i, k in enumerate((0.0, 0.22, 0.48, 0.76, 1.0, 1.12)):
        w, h = 0.075 + 0.085 * min(1, k * 1.15), 0.012 + 0.125 * k
        n = 64
        rim = []
        for a in np.linspace(0, math.tau, n, endpoint=False):
            x, z = math.cos(a), math.sin(a)
            rim.append((w * math.copysign(abs(x) ** 0.86, x), h * (z if z < 0 else 0.62 * z) + (0.022 * (x * x) if k < 0.1 else 0.0)))
        V, F, rings = [], [], 10
        for r in range(rings):
            q = r / (rings - 1)
            for x, z in rim:
                V.append((x * (1 - q * 0.985), 0.004 - 0.016 * math.sqrt(max(0, 1 - (1 - q) ** 2)), z * (1 - q * 0.985)))
        for r in range(rings - 1):
            for j in range(n):
                F.append((r * n + j, r * n + (j + 1) % n, (r + 1) * n + (j + 1) % n, (r + 1) * n + j))
        F.append(tuple(range((rings - 1) * n, rings * n)))
        o = L.mesh('cav', V, F, dark)
        Q.fuzz(o, 90000, 0.010, 0.0004, dh, None, front=False, far=False, lift=0.16, seed=i + 1)
        if k > 0.3:
            t = L.ball('tongue', 1, red, None, (0.004, -0.014, -h * 0.60), (w * 0.60, 0.016, h * 0.36), seg=40, rings=26)
            Q.fuzz(t, 110000, 0.009, 0.0004, rh, None, front=False, far=False, lift=0.18, seed=5)
        if k > 0.15:
            for s in (-1, 1):
                b = L.rbox('tooth', (0.040, 0.014, 0.020 + 0.022 * min(1, k)), 0.0065, cream, None, (s * 0.024, -0.018, h * 0.60 - 0.010 - 0.011 * min(1, k)))
                Q.fuzz(b, 120000, 0.006, 0.00035, ch, None, front=False, far=False, lift=0.16, seed=7)
        root = L.empty('m')
        obs = [x for x in bpy.data.objects if x.parent is None and x is not root and x.type not in ('LIGHT', 'CAMERA')]
        for x in obs:
            x.parent = root
        if sh is None:
            S.front_view(W, HH, ppu, sm)
            sh = S.Shot(os.path.join(out, 'mouth'), (-W / 2, W / 2, -HH / 2, HH / 2), ppu, names=P.FIVE, world=False)
        sh.snap()
        P.clear()
    sh.save(ids=np.arange(6), n=6)
    S.contact(os.path.join(out, 'mouth.png'), os.path.join(out, 'mouth'), P.LOOK)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = dict(o.split('=') for o in a if '=' in o)
    what, ppu, sm, out = a[0].split(','), float(a[1]), int(a[2]), a[3]
    L.reset()
    P.lights()
    if 'mouth' in what or 'all' in what:
        try:
            mouth(ppu, sm, out)
        except Exception:
            traceback.print_exc()
    if 'tile' in what or 'all' in what:
        for t in (opt['set'].split('+') if 'set' in opt else TILES):
            try:
                tile(t, ppu, sm, out)
            except Exception:
                traceback.print_exc()
    say('끝')
