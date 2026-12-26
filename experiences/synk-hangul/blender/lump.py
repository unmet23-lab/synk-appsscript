# 말이 되는 골목 — 아직 말이 되지 못한 덩이의 얼굴. 글자를 놓을 때마다 그 소리를 입으로 말한다: ㅏ는 크게 벌리고, ㅗ ㅜ는 오므리고, ㅁ ㅂ 받침은 다문다.
# node <bake.mjs> …/lump.py -- <eyes,lips,jaw|all> <곱기 px/u> <표본> <나갈 폴더>
import sys, os, math, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                                   # noqa: E402
from mathutils import Matrix                                 # noqa: E402
import felt as Q                                             # noqa: E402
from felt import L, say                                      # noqa: E402
import props as P                                            # noqa: E402
import soft as S                                             # noqa: E402
from things import solid                                     # noqa: E402

CREAM = '#EED9B6'
LIPS = ['rest', 'a', 'o', 'u', 'm', 'l', 'k', 'grin']


def hole(w, h, dark, dh, flat=0.0, bow=0.0, seed=1, top=0.72):
    """펠트에 뚫린 입 구멍. flat이면 윗입술이 곧고, bow면 양 끝이 올라간다."""
    n, rings, V, F, rim = 64, 10, [], [], []
    for a in np.linspace(0, math.tau, n, endpoint=False):
        x, z = math.cos(a), math.sin(a)
        rim.append((w * math.copysign(abs(x) ** 0.88, x), h * (z if z < 0 else top * z * (1 - flat)) + bow * x * x))
    for r in range(rings):
        q = r / (rings - 1)
        for x, z in rim:
            V.append((x * (1 - q * 0.985), 0.004 - 0.016 * math.sqrt(max(0, 1 - (1 - q) ** 2)), z * (1 - q * 0.985)))
    for r in range(rings - 1):
        for j in range(n):
            F.append((r * n + j, r * n + (j + 1) % n, (r + 1) * n + (j + 1) % n, (r + 1) * n + j))
    F.append(tuple(range((rings - 1) * n, rings * n)))
    o = L.mesh('cav', V, F, dark)
    Q.fuzz(o, 90000, 0.008, 0.0004, dh, None, front=False, far=False, lift=0.16, seed=seed)
    return o


def ring(r, t, m, h, squash=1.0, seed=2):
    """오므린 입술: 도톰하게 말린 양모 고리."""
    V, F, N, K = [], [], 56, 20
    for i in range(N):
        a = math.tau * i / N
        for k in range(K):
            b = math.tau * k / K
            q = r + t * math.cos(b)
            V.append((q * math.cos(a), -0.014 - t * 1.15 * math.sin(b), q * math.sin(a) * squash))
    for i in range(N):
        for k in range(K):
            F.append((i * K + k, i * K + (k + 1) % K, ((i + 1) % N) * K + (k + 1) % K, ((i + 1) % N) * K + k))
    o = L.mesh('ring', V, F, m)
    Q.fuzz(o, 120000, 0.010, 0.0004, h, None, front=False, far=False, lift=0.18, seed=seed)
    return o


def tongue(at, r, red, rh):
    t = L.ball('tongue', 1, red, None, at, r, seg=40, rings=26)
    Q.fuzz(t, 110000, 0.008, 0.0004, rh, None, front=False, far=False, lift=0.18, seed=5)


def lips(ppu, sm, out):
    dark, dh = Q.pair('mdark', '#4A1626', 0.20, 8.0)
    red, rh = Q.pair('mred', '#D8564E', 0.14, 8.0)
    pink, ph = Q.pair('mpink', '#E79A86', 0.12, 8.0)
    line, lh = Q.pair('mline', '#5A2A33', 0.16, 8.0)
    W, H, sh = 0.30, 0.30, None

    def rest():
        hole(0.046, 0.011, line, lh, bow=0.016)

    def a_():
        hole(0.076, 0.112, dark, dh, seed=2, top=0.80)
        tongue((0.0, -0.014, -0.070), (0.048, 0.017, 0.036), red, rh)

    def o_():
        hole(0.040, 0.048, dark, dh, seed=3, top=1.0)
        ring(0.044, 0.017, pink, ph, 1.12)

    def u_():
        hole(0.026, 0.024, dark, dh, seed=4, top=1.0)
        ring(0.030, 0.019, pink, ph, 0.92)

    def m_():
        for s, z in ((1, 0.011), (-1, -0.011)):
            V = [(x, -0.010, z * (1 - 0.5 * abs(x) / 0.066) - 0.006 * (x / 0.066) ** 2) for x in np.linspace(-0.066, 0.066, 15)]
            o = solid(L.tube('press', V, 0.0125, pink, radii=[max(0.25, 1 - (abs(x) / 0.066) ** 2.4) for x in np.linspace(-0.066, 0.066, 15)]))
            Q.fuzz(o, 130000, 0.008, 0.0004, ph, None, front=False, far=False, lift=0.18, seed=6 + s)

    def l_():
        hole(0.066, 0.058, dark, dh, seed=5, top=0.70)
        tongue((0.0, -0.016, 0.006), (0.031, 0.018, 0.034), red, rh)

    def k_():
        hole(0.064, 0.054, dark, dh, seed=6, top=0.74)
        tongue((0.0, -0.010, -0.034), (0.040, 0.012, 0.016), red, rh)

    def grin():
        hole(0.092, 0.078, dark, dh, flat=0.85, bow=0.012, seed=7)
        tongue((0.004, -0.014, -0.050), (0.050, 0.016, 0.026), red, rh)

    for name, fn in zip(LIPS, (rest, a_, o_, u_, m_, l_, k_, grin)):
        fn()
        if sh is None:
            S.front_view(W, H, ppu, sm)
            sh = S.Shot(os.path.join(out, 'lips'), (-W / 2, W / 2, -H / 2, H / 2), ppu, names=P.FIVE, world=False)
        sh.snap()
        P.clear()
    sh.save(ids=np.arange(len(LIPS)), n=len(LIPS))
    S.contact(os.path.join(out, 'lips.png'), os.path.join(out, 'lips'), P.LOOK)


def eyes(ppu, sm, out):
    """구슬 눈 한 쌍: 뜬 눈, 감은 눈, 웃는 눈, 놀란 눈."""
    bead = L.mat('dbead', '#10131A', rough=0.10, spec=0.6, coat=0.6, coat_rough=0.03)
    char, ch = Q.pair('dlid', '#2A2E38', 0.10, 8.0)
    W, H, G, sh = 0.34, 0.16, 0.070, None

    def beads(r):
        for s in (-1, 1):
            L.ball('eye', 1, bead, None, (s * G, -0.010, 0), (r, r * 0.8, r * 1.08), seg=40, rings=28)

    def lids(up):
        for s in (-1, 1):
            xs = np.linspace(-1, 1, 13)
            o = solid(L.tube('lid', [(s * G + u * 0.030, -0.010, up * 0.016 * (0.5 - u * u)) for u in xs], 0.0070, char, radii=[max(0.35, 1 - abs(u) ** 3) for u in xs]))
            Q.fuzz(o, 120000, 0.005, 0.0003, ch, None, front=False, far=False, lift=0.2, seed=3 + s)
    for fn in (lambda: beads(0.026), lambda: lids(-1), lambda: lids(1), lambda: beads(0.034)):
        fn()
        if sh is None:
            S.front_view(W, H, ppu, sm)
            sh = S.Shot(os.path.join(out, 'eyes'), (-W / 2, W / 2, -H / 2, H / 2), ppu, names=P.FIVE, world=False)
        sh.snap()
        P.clear()
    sh.save(ids=np.arange(4), n=4)
    S.contact(os.path.join(out, 'eyes.png'), os.path.join(out, 'eyes'), P.LOOK)


def jaw(ppu, sm, out):
    """옆을 보는 짐승의 입: 아래턱이 경첩에서 벌어진다(왼쪽을 본다). 앞을 보는 입을 옆얼굴에 붙이면 종이처럼 보인다."""
    dark, dh = Q.pair('mdark', '#4A1626', 0.20, 8.0)
    red, rh = Q.pair('mred', '#D8564E', 0.14, 8.0)
    cream, ch = Q.pair('jcream', CREAM, 0.10, 6.0)
    white, wh = Q.pair('mteeth', '#FBF3E2', 0.05, 8.0)
    W, H, sh = 0.30, 0.26, None
    for i, deg in enumerate((3, 14, 26, 38, 50)):
        a = math.radians(deg)
        turn = Matrix.Rotation(-a, 4, 'Y')
        # 벌어진 자리: 경첩에서 턱 끝까지 부채꼴로 어둡다
        n, V, F = 12, [(0.012, -0.004, 0.0)], []
        for k in range(n + 1):
            q = a * k / n
            V.append((-0.098 * math.cos(q), -0.004, 0.004 - 0.098 * math.sin(q)))
        F += [(0, k + 1, k + 2) for k in range(n)]
        o = L.mesh('cav', V, F, dark)
        Q.fuzz(o, 90000, 0.007, 0.0004, dh, None, front=False, far=False, lift=0.16, seed=i + 1)
        low = solid(L.clay('jaw', [('ball', (-0.058, 0, -0.020), (0.056, 0.046, 0.023)), ('ball', (-0.012, 0, -0.012), (0.034, 0.040, 0.026))], 0.005, 5, cream))
        low.data.transform(turn)
        Q.fuzz(low, 100000, 0.012, 0.0005, ch, None, front=False, far=False, lift=0.16, seed=4)
        if deg > 8:
            t = solid(L.ball('tongue', 1, red, None, (-0.050, -0.030, 0.006), (0.040, 0.018, 0.010 + 0.004 * (deg > 20)), seg=40, rings=26))
            t.data.transform(turn)
            Q.fuzz(t, 110000, 0.007, 0.0004, rh, None, front=False, far=False, lift=0.18, seed=5)
            for x in (-0.088, -0.068):
                b = L.rbox('tooth', (0.017, 0.014, 0.018), 0.005, white, None, (x, -0.030, -0.006))
                Q.fuzz(b, 120000, 0.005, 0.00035, wh, None, front=False, far=False, lift=0.16, seed=7)
        root = L.empty('m')
        for x in [x for x in bpy.data.objects if x.parent is None and x is not root and x.type not in ('LIGHT', 'CAMERA')]:
            x.parent = root
        if sh is None:
            S.front_view(W, H, ppu, sm)
            sh = S.Shot(os.path.join(out, 'jaw'), (-W / 2, W / 2, -H / 2, H / 2), ppu, names=P.FIVE, world=False)
        sh.snap()
        P.clear()
    sh.save(ids=np.arange(5), n=5)
    S.contact(os.path.join(out, 'jaw.png'), os.path.join(out, 'jaw'), P.LOOK)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    what, ppu, sm, out = a[0].split(','), float(a[1]), int(a[2]), a[3]
    L.reset()
    P.lights()
    for n, fn in (('lips', lips), ('eyes', eyes), ('jaw', jaw)):
        if n in what or 'all' in what:
            try:
                fn(ppu, sm, out)
            except Exception:
                traceback.print_exc()
    say('끝')
