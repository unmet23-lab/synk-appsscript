# 꿈 바꾸기의 아이돌 사진(../assets/img/idol.webp, 941×1672)을 지은 원고. 무대 옆에서 본 옛 사진에서 네 사람과 바닥에 비친 자리만 지우고,
# 같은 사진의 객석과 바닥 결로 메운 뒤 데뷔무대짓기.py의 마이크 다섯 대를 그 자리에 세운다. 바깥 서비스는 쓰지 않는다.
#   git show eadd4d177e:experiences/seoul-arrival/assets/img/idol.webp > 일/src.webp      (사람이 서 있는 옛 사진)
#   python 대기석사진짓기.py 지우기 일                                     → 일/stage_empty.png (1분 남짓)
#   blender -b -P 대기석사진짓기.py -- 마이크 일                           → 일/mics.png, 일/mics_flip.png (바닥에 비친 쪽)
#   python 대기석사진짓기.py 얹기 일                                       → 일/idol.webp
# 자리 숫자는 모두 그 옛 사진에서 잰 값이라 다른 사진에는 쓸 수 없다.
import math, sys
from pathlib import Path
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
step, work = argv[0], Path(argv[1]).resolve()


def read(p, how=1):
    import cv2
    return cv2.imdecode(np.fromfile(str(p), np.uint8), how)


def write(p, img, opt=()):
    import cv2
    cv2.imencode(Path(p).suffix, img, list(opt))[1].tofile(str(p))


def erase(src):
    """네 사람 자리를 메운다. 여러 배율로 내려갔다 올라오며 빈자리의 조각마다 성한 자리에서 가장 닮은 조각을 찾아 겹쳐 섞는다(높이가 다른 줄에서는 가져오기 어렵게 한다)"""
    import cv2
    from scipy.sparse import csr_matrix
    from scipy.sparse.linalg import splu
    from scipy.spatial import cKDTree
    X0, Y0, X1, Y1 = 330, 800, 941, 1200          # 일할 자리
    zone = src[Y0:Y1, X0:X1].copy()
    H, W = zone.shape[:2]
    K = 2.5                                        # 확대해 본 그림(380,820 원점, 2.5배)에서 읽은 자리
    def pt(x, y): return [380 + x / K - X0, 820 + y / K - Y0]
    hole = np.zeros((H, W), np.uint8)
    def poly(ps): cv2.fillPoly(hole, [np.round(np.array([pt(*p) for p in ps])).astype(np.int32)], 255)
    # 사람 넷(팔과 머리카락까지 넉넉히)
    poly([(214,150),(268,146),(298,180),(306,232),(330,246),(352,250),(352,276),(318,338),(304,350),(304,470),(294,612),(240,612),(198,584),(196,520),(212,470),(192,350),(196,324),(146,304),(142,272),(172,268),(186,232),(198,190)])
    poly([(430,178),(500,176),(506,240),(546,310),(546,352),(524,372),(516,470),(522,598),(490,616),(428,614),(410,560),(410,390),(376,338),(372,306),(414,300),(422,252),(428,220)])
    poly([(628,150),(660,130),(694,140),(704,196),(720,204),(748,262),(744,284),(722,330),(718,360),(700,460),(702,556),(686,584),(630,584),(606,470),(606,384),(594,364),(602,222),(624,198)])
    poly([(862,170),(890,150),(930,158),(946,220),(972,236),(1020,232),(1036,246),(1032,268),(966,292),(950,312),(956,400),(1004,560),(1002,594),(930,594),(906,500),(880,590),(800,574),(802,548),(856,470),(866,330),(816,318),(816,286),(846,280),(846,240)])
    # 바닥에 비친 세로 빛(흰 옷이 비친 줄)
    poly([(192,596),(306,596),(306,716),(260,740),(192,720)])
    poly([(404,600),(540,600),(548,946),(404,946)])
    poly([(594,570),(732,570),(740,946),(594,946)])
    poly([(812,580),(1012,580),(1012,700),(960,756),(850,760),(846,946),(824,946),(824,760)])
    hole = cv2.dilate(hole, np.ones((3, 3), np.uint8))
    # 가져오면 안 되는 자리: 무대 앞 검은 장비, 왼쪽 큰 조명
    ban = np.zeros((H, W), np.uint8)
    def rect(x0, y0, x1, y1): a, b = pt(x0, y0), pt(x1, y1); ban[max(0, int(a[1])):int(b[1]) + 1, max(0, int(a[0])):int(b[0]) + 1] = 255
    rect(-130, 430, 138, 1000); rect(-130, 700, 440, 1000); rect(846, 850, 1403, 1000); rect(1205, 580, 1403, 1000)
    rect(-130, 936, 1403, 1000)
    P = 9; R_ = P // 2
    def patches(img):
        h, w = img.shape[:2]
        out = np.empty((h, w, P * P * 3), np.float32)
        pad = cv2.copyMakeBorder(img, R_, R_, R_, R_, cv2.BORDER_REFLECT_101)
        i = 0
        for dy in range(P):
            for dx in range(P):
                out[..., i:i + 3] = pad[dy:dy + h, dx:dx + w]; i += 3
        return out
    g1 = cv2.getGaussianKernel(P, P / 3.2).astype(np.float32); G = (g1 @ g1.T).ravel(); G3 = np.repeat(np.sqrt(G / G.max()), 3)
    levels = [.16, .22, .31, .43, .6, .8, 1.]
    cur = None
    rng = np.random.default_rng(3)
    for li, sc in enumerate(levels):
        h, w = round(H * sc), round(W * sc)
        z = cv2.resize(zone, (w, h), interpolation=cv2.INTER_AREA)
        m = cv2.resize(hole, (w, h), interpolation=cv2.INTER_AREA) > 24
        b = cv2.resize(ban, (w, h), interpolation=cv2.INTER_AREA) > 24
        if cur is None:
            cur = cv2.inpaint(np.clip(z, 0, 255).astype(np.uint8), m.astype(np.uint8) * 255, 3, cv2.INPAINT_TELEA).astype(np.float32)
        else:
            cur = cv2.resize(cur, (w, h), interpolation=cv2.INTER_CUBIC)
        cur[~m] = z[~m]
        near = cv2.dilate(m.astype(np.uint8), np.ones((P, P), np.uint8)) > 0
        ok = ~near & ~b                                    # 조각 전체가 성한 자리만
        ok[:R_] = ok[-R_:] = False; ok[:, :R_] = ok[:, -R_:] = False
        ty, tx = np.where(near)
        sy, sx = np.where(ok)
        yw = 5.5 / sc * (P * P * 3) ** .5 * .16            # 높이 벌점: 같은 줄에서 가져온다
        A = patches(z)[sy, sx] * G3
        mu = A.mean(0); _, _, V = np.linalg.svd((A[rng.choice(len(A), min(len(A), 6000), False)] - mu), full_matrices=False)
        V = V[:20]
        xw = yw * .045                                      # 바닥빛은 왼쪽이 따뜻하고 오른쪽이 보라라, 가까운 줄에서 먼저 가져온다
        fa = np.concatenate([(A - mu) @ V.T, sy[:, None] * yw, sx[:, None] * xw], 1).astype(np.float32)
        tree = cKDTree(fa)
        for it in range(10 if li < 3 else 6 if li < 6 else 4):
            B = patches(cur)[ty, tx] * G3
            fb = np.concatenate([(B - mu) @ V.T, ty[:, None] * yw, tx[:, None] * xw], 1).astype(np.float32)
            d, j = tree.query(fb, k=1, workers=-1)
            s2 = np.percentile(d, 75) ** 2 + 1e-3
            wt = np.exp(-d ** 2 / (2 * s2))
            acc = np.zeros((h + 2 * R_, w + 2 * R_, 3), np.float64); wsum = np.zeros((h + 2 * R_, w + 2 * R_), np.float64)
            zp = cv2.copyMakeBorder(z, R_, R_, R_, R_, cv2.BORDER_REFLECT_101)
            k = 0
            last = li == len(levels) - 1 and it >= 2
            for dy in range(P):
                for dx in range(P):
                    g = G[k] ** (2.2 if last else 1.); k += 1
                    v = zp[sy[j] + dy, sx[j] + dx]
                    np.add.at(acc, (ty + dy, tx + dx), v * (wt * g)[:, None]); np.add.at(wsum, (ty + dy, tx + dx), wt * g)
            res = acc[R_:-R_, R_:-R_] / np.maximum(wsum[R_:-R_, R_:-R_], 1e-9)[..., None]
            cur[m] = res[m]
        print(sc, 'd', round(float(np.median(d)), 1), len(ty), len(sy), flush=True)
    # 둘레 색에 맞춘다: 메운 자리의 결(기울기)은 그대로 두고 색만 성한 둘레에서 고르게 번지게 푼다
    hm = cv2.dilate(hole, np.ones((3, 3), np.uint8)) > 0
    hm[0] = hm[-1] = False; hm[:, 0] = hm[:, -1] = False
    idx = -np.ones(hm.shape, int); yy, xx = np.where(hm); idx[yy, xx] = np.arange(len(yy))
    rows, cols, vals = [], [], []; rhs = np.zeros((len(yy), 3))
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = yy + dy, xx + dx; q = idx[ny, nx]; inn = q >= 0
        rows.append(np.arange(len(yy))[inn]); cols.append(q[inn]); vals.append(-np.ones(inn.sum()))
        gr = cur[yy, xx] - cur[ny, nx]
        lim = 34.                                           # 이음매에서 생긴 큰 단은 옮기지 않는다
        rhs += np.clip(gr, -lim * 3, lim * 3)
        rhs[~inn] += zone[ny, nx][~inn]
    rows.append(np.arange(len(yy))); cols.append(np.arange(len(yy))); vals.append(np.full(len(yy), 4.))
    M = csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(len(yy),) * 2)
    fixed = zone.copy()
    lu = splu(M.tocsc())
    for c in range(3): fixed[yy, xx, c] = lu.solve(rhs[:, c])
    # 객석의 또렷한 불빛은 그대로, 바닥은 색 맞춘 것을 쓴다
    t = np.clip((np.arange(H)[:, None, None] - (pt(0, 470)[1])) / 8, 0, 1)
    mixed = cur * (1 - t) * .35 + fixed * (t + (1 - t) * .65)
    a = cv2.GaussianBlur((hole > 0).astype(np.float32), (0, 0), 1.2)[..., None]
    out = src.copy(); out[Y0:Y1, X0:X1] = zone * (1 - a) + mixed * a
    return np.clip(out, 0, 255).astype(np.uint8).astype(np.float32), hole


def floor(a, o, hole0):
    """바닥에 비친 흰 세로줄을 걷고, 사람에 가려졌던 빛줄기를 잇는다"""
    import cv2
    from scipy.sparse import csr_matrix
    from scipy.sparse.linalg import splu
    K = 2.5; Z = lambda x, y: (380 + x / K, 820 + y / K)
    H, W = a.shape[:2]
    rng = np.random.default_rng(5)
    # ── 바닥: 성한 좌우 끝의 색을 가로로 잇고, 성한 줄의 잔결을 얹는다 ──
    def lerp(p, y):      # 줄마다 달라지는 가장자리
        ys, xs = zip(*p); return np.interp(y, ys, xs)
    cols = [  # (왼 가장자리, 오른 가장자리) — 확대 그림 자리 [높이, 가로]
        ([(496, 186), (600, 190), (720, 196), (745, 250)], [(496, 312), (716, 318), (745, 262)], 496, 742, (330, 402)),
        ([(496, 396), (940, 398)], [(496, 548), (600, 552), (940, 556)], 496, 934, (560, 592)),
        ([(496, 590), (940, 588)], [(496, 738), (600, 744), (940, 748)], 496, 934, (560, 592)),
        ([(496, 800), (700, 806), (760, 820), (940, 822)], [(496, 1024), (700, 1024), (760, 985), (800, 1000), (862, 1010)], 496, 860, (1040, 1160)),
    ]
    base = o.copy()
    hf = o - cv2.GaussianBlur(o, (0, 0), 5); hf = np.clip(hf, -16, 16); hf = cv2.GaussianBlur(hf, (0, 0), sigmaX=2.4, sigmaY=.01)
    for L, R, y0, y1, tex in cols:
        for y in range(int(Z(0, y0)[1]) + 1, int(Z(0, y1)[1]) + 1):
            zy = (y - 820) * K
            l, r = Z(lerp(L, zy), 0)[0], Z(lerp(R, zy), 0)[0]
            li, ri = int(round(l)), int(round(r))
            if ri - li < 2: continue
            cl = np.median(o[y, li - 8:li - 1], axis=0); cr = np.median(o[y, ri + 2:ri + 9], axis=0)
            # 바로 위아래 줄까지 조금 섞어 줄무늬가 튀지 않게
            t = np.linspace(0, 1, ri - li + 1)[:, None]; t = t * t * (3 - 2 * t)
            line = cl * (1 - t) + cr * t
            tx0, tx1 = int(Z(tex[0], 0)[0]), int(Z(tex[1], 0)[0])
            n = ri - li + 1; seq = np.concatenate([np.arange(tx0, tx1), np.arange(tx1 - 1, tx0 - 1, -1)]); pick = seq[(np.arange(n) + 7) % len(seq)]
            base[y, li:ri + 1] = line + hf[y, pick] * .55 + rng.normal(0, 1.6, (n, 1))
    m = np.zeros((H, W), np.float32)
    for L, R, y0, y1, tex in cols:
        for y in range(int(Z(0, y0)[1]) + 1, int(Z(0, y1)[1]) + 1):
            zy = (y - 820) * K; m[y, int(round(Z(lerp(L, zy), 0)[0])):int(round(Z(lerp(R, zy), 0)[0])) + 1] = 1
    m2 = cv2.GaussianBlur(m, (0, 0), 1.3)[..., None]
    smooth = cv2.GaussianBlur(base, (0, 0), sigmaX=2.2, sigmaY=.6)
    base = base * .55 + smooth * .45
    hz = np.zeros((H, W), bool); hz[800:1200, 330:941] = hole0 > 0
    hz = cv2.dilate(hz.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0; hz[int(Z(0, 509)[1]):] = False
    ok = (~hz).astype(np.float32)[..., None]
    ok[int(Z(0, 506)[1]):] = 0       # 바닥의 밝은 빛이 객석 발치로 새지 않게
    s_ = 7.
    low_o = cv2.GaussianBlur(o * ok, (0, 0), s_) / np.maximum(cv2.GaussianBlur(ok[..., 0], (0, 0), s_), 1e-3)[..., None]
    low_a = cv2.GaussianBlur(a, (0, 0), s_)
    ys, xs = np.where(hz); idx = -np.ones(hz.shape, int); idx[ys, xs] = np.arange(len(ys))
    rr, cc, vv = [np.arange(len(ys))], [np.arange(len(ys))], [np.zeros(len(ys))]; rhs = np.zeros((len(ys), 3))
    for dy, dx, w_ in ((0, 1, 1.), (0, -1, 1.), (1, 0, .12), (-1, 0, .12)):       # 가로로 더 잘 번진다: 객석은 가로 줄이다
        q = idx[ys + dy, xs + dx]; inn = q >= 0
        rr.append(np.arange(len(ys))[inn]); cc.append(q[inn]); vv.append(np.full(inn.sum(), -w_)); vv[0] += w_
        rhs[~inn] += w_ * low_o[ys + dy, xs + dx][~inn]
    lu = splu(csr_matrix((np.concatenate(vv), (np.concatenate(rr), np.concatenate(cc))), shape=(len(ys),) * 2).tocsc())
    low = low_o.copy()
    for c in range(3): low[ys, xs, c] = lu.solve(rhs[:, c])
    fixed = low + (a - low_a)
    mz = cv2.GaussianBlur(hz.astype(np.float32), (0, 0), 1.2)[..., None]
    a = np.where(mz > 0, o * (1 - mz) + fixed * mz, a)
    out = a.copy()
    floor_top = int(Z(0, 496)[1])
    fl = np.zeros((H, W, 1), np.float32); fl[floor_top + 1:] = 1; fl = cv2.GaussianBlur(fl, (0, 0), .8)[..., None]
    # 바닥은 원본에서 다시 시작한다(사람 발과 비친 줄만 덮는다)
    body = np.clip(np.abs(a - o).max(2, keepdims=True) / 6, 0, 1)
    out = a * (1 - fl) + (o * (1 - m2) + base * m2) * fl
    # 무대 앞 끝의 가는 밝은 줄과 그 아래는 원본 그대로
    rim = int(Z(0, 934)[1]); out[rim:] = o[rim:]
    # 발이 남은 자리(바닥에 걸친 신발)가 마스크 밖에 있으면 메운 판을 쓴다
    # ── 빛줄기 ── 아래 조명에서 위로. 사람에 가려졌던 구간만 얹는다
    hm = np.zeros((H, W), np.float32); hm[800:1200, 330:941] = (hole0 > 0); hm = cv2.GaussianBlur(hm, (0, 0), 1.5)
    hm[floor_top:] = 0
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    def beam(p0, p1, w0, w1, bgr, amp0, amp1):
        nonlocal out
        (x0, y0), (x1, y1) = Z(*p0), Z(*p1)
        dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy
        t = ((xx - x0) * dx + (yy - y0) * dy) / L2
        d = np.abs((xx - x0) * dy - (yy - y0) * dx) / L2 ** .5
        w = (w0 + (w1 - w0) * t) / K
        g = np.exp(-(d / np.maximum(w, .5)) ** 4) * ((t > 0) & (t < 1)) * (amp0 + (amp1 - amp0) * t) * hm
        out = out * (1 - g[..., None]) + np.array(bgr, np.float32) * g[..., None]
    def tone(x, y, r=2):
        u, v = Z(x, y); u, v = int(u), int(v); c = o[v - r:v + r + 1, u - r:u + r + 1].reshape(-1, 3).mean(0); return c
    beam((362, 408), (604, 0), 6, 14, tone(514, 152), .38, .95)          # 왼쪽 파란 빛
    beam((552, 420), (862, 0), 7, 40, tone(722, 150), .75, .85)         # 가운데 보랏빛
    beam((928, 372), (1100, 0), 6, 19, tone(996, 214), .35, 1.1)        # 오른쪽 보랏빛
    out = np.clip(out, 0, 255)
    return out.astype(np.uint8)


def mics(out, flip):
    """빈 무대 사진의 원근에 맞춘 마이크 다섯 대(투명 바탕). 눈높이 1.6m, 지평선 884줄, 14m 앞에서 1m가 107픽셀"""
    import bpy
    from mathutils import Matrix
    src = (Path(__file__).resolve().parent / '데뷔무대짓기.py').read_text(encoding='utf-8')
    g = {'__name__': '마이크', '__file__': __file__}
    sys.argv = [sys.argv[0], '--', out, '', '256', '941']
    def part(n):
        a, b = (f'# [함께 쓰는 자리 {n} {w}]' for w in ('시작', '끝'))
        if src.count(a) != 1 or src.count(b) != 1: raise SystemExit(f'데뷔무대짓기.py에 「{a}」와 「{b}」 표시가 하나씩 있어야 한다')
        return src[src.index(a) + len(a):src.index(b)]
    exec(compile(part(1) + part(2), '데뷔무대짓기', 'exec'), g)
    mic, col, aim, scene, Vector = g['mic'], g['col'], g['aim'], g['scene'], g['Vector']
    F = 1498.
    before = set(bpy.data.objects)
    for x, d in ((452, 13.7), (546, 14.15), (640, 14.35), (734, 14.15), (828, 13.7)):
        mic((x - 470.5) / F * d, d, 1.46)
    for o in list(bpy.data.objects):
        if o.name.startswith('자리 표시'): bpy.data.objects.remove(o)
        elif flip: o.matrix_world = Matrix.Scale(-1, 4, (0, 0, 1)) @ o.matrix_world
    bpy.context.view_layer.update()
    def area(name, at, to, sx, sy, watt, color):
        l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y, l.energy, l.color = sx, sy, watt, color
        o = bpy.data.objects.new(name, l); col.objects.link(o); o.location = at; aim(o, to)
    k = -1 if flip else 1
    area('위에서 오는 흰빛', (0, 15.5, 7 * k), (0, 14, .9 * k), 7, 2, 1500, (1, .97, .93))
    area('왼쪽 노란 조명', (-5.2, 14.8, .7 * k), (0, 14, .9 * k), .6, .6, 520, (1, .86, .66))
    area('오른쪽 보랏빛', (6, 17, 2.5 * k), (0, 14, 1 * k), 2, 2, 620, (.62, .5, 1))
    area('뒤편 어둠 쪽 약한 빛', (1, 4, 3 * k), (0, 14, 1 * k), 4, 2, 110, (.8, .82, 1))
    w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
    bg = next(q for q in w.node_tree.nodes if q.type == 'BACKGROUND'); bg.inputs[0].default_value = (.30, .27, .36, 1); bg.inputs[1].default_value = .10
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); col.objects.link(co); scene.camera = co
    cam.sensor_fit, cam.sensor_height, cam.lens, cam.shift_y = 'VERTICAL', 36, F / 1672 * 36, 48 / 1672
    co.location = (0, 0, 1.6); co.rotation_euler = (math.pi / 2, 0, 0)
    scene.render.engine = 'CYCLES'
    pref = bpy.context.preferences.addons['cycles'].preferences; pref.compute_device_type = 'OPTIX'; pref.get_devices()
    for d in pref.devices: d.use = d.type == 'OPTIX'
    C = scene.cycles; C.device = 'GPU'; C.samples = 160; C.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 941 * 3, 1672 * 3, 100
    scene.render.use_border = True; scene.render.use_crop_to_border = False
    scene.render.border_min_x, scene.render.border_max_x = .42, .94
    scene.render.border_min_y, scene.render.border_max_y = 1 - 1250 / 1672, 1 - 860 / 1672
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
    I = scene.render.image_settings; I.file_format, I.color_mode, I.color_depth = 'PNG', 'RGBA', '8'
    scene.render.filepath = out; bpy.ops.render.render(write_still=True); print('구웠다', out)


def place(base):
    """마이크와 바닥 비침, 발치 그늘을 얹고 사진의 부드러움에 맞춘다"""
    import cv2
    base = base.astype(np.float32); H, W = base.shape[:2]
    def load(n):
        i = read(n, cv2.IMREAD_UNCHANGED).astype(np.float32)
        a = i[..., 3:] / 255; rgb = i[..., :3] * a                 # 알파를 곱한 뒤 줄인다
        return cv2.resize(rgb, (W, H), interpolation=cv2.INTER_AREA), cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA)[..., None]
    m, ma = load(work / 'mics.png'); f, fa = load(work / 'mics_flip.png')
    # 바닥 비침: 아래로 갈수록 흐려지고 옅어진다. 검은 장비 앞(1197줄 아래, 오른쪽 장비)에는 비치지 않는다
    yy = np.arange(H)[:, None, None].astype(np.float32)
    f2, fa2 = cv2.GaussianBlur(f, (0, 0), sigmaX=1.5, sigmaY=3), cv2.GaussianBlur(fa, (0, 0), sigmaX=1.5, sigmaY=3)[..., None]
    fade = np.clip(1 - (yy - 1052) / 120, 0, 1) * (yy < 1194) * .42
    dark = np.ones((H, W, 1), np.float32); dark[1163:, 722:] = 0
    out = base * (1 - fa2 * fade * dark) + f2 * fade * dark
    # 발치의 옅은 그늘
    sh = cv2.GaussianBlur((ma[..., 0] * (np.arange(H)[:, None] > 1048)).astype(np.float32), (0, 0), sigmaX=7, sigmaY=1.8)[..., None]
    out = out * (1 - np.clip(sh * .9, 0, .34))
    out = out * (1 - ma) + m
    # 사진과 같은 부드러움과 입자
    e = cv2.GaussianBlur(out, (0, 0), .45); near = cv2.dilate((ma[..., 0] > .02).astype(np.uint8), np.ones((3, 3), np.uint8))[..., None]
    out = np.where(near > 0, e, out)
    out = np.clip(out, 0, 255).astype(np.uint8)
    return out


if step == '지우기':
    src = read(work / 'src.webp').astype(np.float32)
    empty, hole = erase(src)
    write(work / 'stage_empty.png', floor(empty, src, hole))
elif step == '마이크':
    mics(str(work / 'mics.png'), False)
    mics(str(work / 'mics_flip.png'), True)
elif step == '얹기':
    from PIL import Image
    Image.fromarray(place(read(work / 'stage_empty.png'))[..., ::-1]).save(str(work / 'idol.webp'), quality=90, method=6)
