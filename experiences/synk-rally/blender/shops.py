# 서울 골목의 가게들. 한 채를 지어 면마다 찍는다.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/shops.py -- <나갈 폴더> <letters.npz> [--빨리] [가게…]
import bpy, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards as C, felt as F, lib3d as L

A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; F.letters(A[1]); QUICK = '--빨리' in A; WANT = [a for a in A[2:] if not a.startswith('--')]
CREAM, WALL = '#F3E6CF', '#E9DCC6'
if QUICK: F.FUZZ = .45


# ───────────── 진열
def bread(p, w, z, y):
    rng = np.random.default_rng(3); o = []
    for r, (zz, n) in enumerate(((z, 5), (z + .72, 6))):
        o.append(F.bar(f'bs{r}', (w, .62, .07), (0, y, zz - .04), 'X', '#9A6A3E'))
        for i in range(n):
            x = -w / 2 + w * (i + .5) / n; c = ['#C98A48', '#B87333', '#D9A05B'][(i + r) % 3]
            if (i + r) % 3 == 0: b = L.ball(f'b{r}{i}', .24, F.wool(c), None, (x, y - .05, zz + .17), (1.1, .9, .78), 28, 18); F.fuzz(b, c, 2600, .03); o.append(b)
            elif (i + r) % 3 == 1:
                b = L.ball(f'b{r}{i}', .2, F.wool(c), None, (x, y, zz + .14), (1.5, .8, .66), 28, 18); F.fuzz(b, c, 2600, .03); o.append(b)
                for k in (-1, 0, 1): o.append(F.rods(f'bk{r}{i}{k}', [((x + k * .13 - .05, y - .15, zz + .23), (x + k * .13 + .05, y - .02, zz + .27))], .022, '#F0D6A0'))
            else:
                for k in range(3): b = L.ball(f'b{r}{i}{k}', .13, F.wool(c), None, (x - .13 + k * .13, y - .02, zz + .1 + .05 * (k % 2)), (1, 1, .9), 20, 14); F.fuzz(b, c, 2400, .03); o.append(b)
    return o


def flowers(p, w, z, y):
    rng = np.random.default_rng(7); o = []; cs = ['#E9869B', '#F4C6C2', '#F2B84B', '#D95F6B', '#B79AD6', '#F7EFE2']
    for i in range(6):
        x = -w / 2 + w * (i + .5) / 6; v = L.cyl(f'v{i}', .17, .42, F.wool('#7FA3A8' if i % 2 else '#D8C7A6'), None, (x, y - .1 * (i % 2), z + .2), bevel=.03, seg=28); o.append(v)
        for k in range(9):
            a = rng.random() * 6.28; d = rng.random() ** .5 * .24; c = cs[(i + (k % 3 == 0)) % 6]; b = L.ball(f'f{i}{k}', .085 + .035 * rng.random(), F.wool(c), None, (x + math.cos(a) * d, y - .1 * (i % 2) + math.sin(a) * d * .7, z + .55 + rng.random() * .30), (1, 1, .85), 18, 12); F.fuzz(b, c, 3600, .035, lift=.7); o.append(b)
        for k in range(5): a = rng.random() * 6.28; b = L.ball(f'l{i}{k}', .1, F.wool('#6F9460'), None, (x + math.cos(a) * .2, y + math.sin(a) * .12, z + .46 + rng.random() * .1), (1.4, .5, .5), 14, 10); b.rotation_euler = (0, 0, a); o.append(b)
    return o


def boxes(p, w, z, y, cs=('#E8EDF0', '#A9C7C9', '#E3A6A0', '#F0D9A8', '#8FB0A0')):
    rng = np.random.default_rng(11); o = []
    for r in range(3):
        zz = z + r * .58; o.append(F.bar(f'xs{r}', (w, .5, .06), (0, y, zz - .03), 'X', '#9A6A3E')); x = -w / 2 + .1
        while x < w / 2 - .2: s = .17 + .16 * rng.random(); h = .24 + .18 * rng.random(); c = cs[int(rng.random() * len(cs))]; o.append(F.box(f'x{r}{x:.1f}', (s, .26, h), (x + s / 2, y - .04, zz + h / 2), c, .03, hair=False, lump=0)); o.append(F.rods(f'xl{r}{x:.1f}', [((x + s * .25, y - .185, zz + h * .55), (x + s * .75, y - .185, zz + h * .55))], .018, '#C8574A')); x += s + .06
    return o


def books(p, w, z, y):
    rng = np.random.default_rng(5); o = []; cs = ['#33466B', '#B4553F', '#D9B25A', '#4F7561', '#7C5574', '#E8DCC4', '#5D86A0']
    for r in range(3):
        zz = z + r * .60; o.append(F.bar(f'ks{r}', (w, .5, .06), (0, y, zz - .03), 'X', '#7A5233')); x = -w / 2 + .06
        while x < w / 2 - .14:
            s = .075 + .07 * rng.random(); h = .34 + .13 * rng.random(); c = cs[int(rng.random() * 7)]
            if rng.random() < .09: x += .16; continue
            b = F.box(f'k{r}{x:.2f}', (s, .3, h), (x + s / 2, y - .03, zz + h / 2), c, .018, hair=False, lump=0); b.rotation_euler = (0, .10 if rng.random() < .1 else 0, 0); o.append(b); x += s + .008
    return o


def cups(p, w, z, y):
    o = [F.bar('cs', (w, .6, .07), (0, y, z - .04), 'X', '#7A5233')]
    for i in range(5):
        x = -w / 2 + w * (i + .5) / 5; c = ['#F4EDE0', '#33466B', '#C96B4B', '#F4EDE0', '#7FA3A8'][i]; k = L.cyl(f'cup{i}', .15, .28, F.wool(c), None, (x, y - .05, z + .16), bevel=.04, seg=32, r2=.19); o.append(k)
        t = L.cyl(f'tea{i}', .165, .02, F.wool('#4A2A1A'), None, (x, y - .05, z + .30), seg=28); o.append(t)
        h = L.tube(f'han{i}', [(x + .17, y - .05, z + .24), (x + .29, y - .05, z + .23), (x + .28, y - .05, z + .10), (x + .15, y - .05, z + .09)], .024, F.wool(c)); o.append(h)
    # 커피 내리는 기계 한 대: 놋쇠와 나무
    m = L.mat('brass', '#C89B4B', rough=.28, metal=1); o += [L.cyl('mk', .34, .62, m, None, (0, y + .25, z + .95), bevel=.06), L.ball('mt', .33, m, None, (0, y + .25, z + 1.26), (1, 1, .5)), F.bar('mb', (.95, .5, .12), (0, y + .25, z + .60), 'X', '#7A5233')]
    return o


def noodles(p, w, z, y):
    o = [F.bar('ns', (w, .6, .07), (0, y, z - .04), 'X', '#7A5233')]; rng = np.random.default_rng(9)
    for i in range(3):
        x = -w / 2 + w * (i + .5) / 3; b = L.lathe(f'nb{i}', [(.40, .30), (.385, .30), (.34, .16), (.2, .03), (.16, 0)], F.wool('#B8322A' if i != 1 else '#2F3E63'), None, (x, y - .05, z), 40); so = b.modifiers.new('s', 'SOLIDIFY'); so.thickness = .03; o.append(b)
        o.append(L.cyl(f'br{i}', .36, .02, L.mat('broth', '#C7702F', rough=.25, coat=.6), None, (x, y - .05, z + .25)))
        S = []
        for k in range(26): a = rng.random() * 6.28; d = rng.random() * .2; q = rng.random() * 6.28; S.append(((x + math.cos(a) * d, y - .05 + math.sin(a) * d, z + .275 + rng.random() * .05), (x + math.cos(a) * d + math.cos(q) * .16, y - .05 + math.sin(a) * d + math.sin(q) * .16, z + .275 + rng.random() * .04)))
        o.append(F.rods(f'nd{i}', S, .021, '#F2CF7A')); e = L.ball(f'eg{i}', .085, F.wool('#FBF3E2'), None, (x + .13, y - .16, z + .31), (1, 1, .55), 20, 12); yk = L.ball(f'yk{i}', .045, F.wool('#F0A02E'), None, (x + .13, y - .17, z + .345), (1, 1, .55), 16, 10); o += [e, yk]
    return o


def cakes(p, w, z, y):
    """떡: 송편과 꿀떡 접시, 켜켜이 쌓은 시루떡"""
    o = [F.bar('rs', (w, .62, .07), (0, y, z - .04), 'X', '#7A5233')]; rng = np.random.default_rng(12); cs = ['#F3EEE2', '#E9A9B6', '#9FBE8A', '#F0CF7E']
    for i in range(4):
        x = -w / 2 + w * (i + .5) / 4; o.append(L.cyl(f'pl{i}', .36, .05, F.wool('#33466B' if i % 2 else '#F6F0E4'), None, (x, y - .06, z + .03), bevel=.02, seg=40))
        if i == 1:
            for k in range(4): o.append(F.box(f'si{k}', (.46, .34, .085), (x, y - .06, z + .11 + k * .10), ['#7C4B45', '#F0E4D4'][k % 2], .03, hair=False, lump=0))
            continue
        for k in range(11):
            a = rng.random() * 6.28; d = rng.random() ** .5 * .22; c = cs[(i + k) % 4 if i != 2 else k % 2]; b = L.ball(f'tk{i}{k}', .088, F.wool(c), None, (x + math.cos(a) * d, y - .06 + math.sin(a) * d * .7, z + .10 + .075 * (k % 3)), (1.25, .85, .80), 20, 12); b.rotation_euler = (0, .3 * rng.random(), a); F.fuzz(b, c, 2600, .022); o.append(b)
    o.append(F.bar('rs2', (w, .5, .06), (0, y + .1, z + .80), 'X', '#7A5233'))
    for i in range(5): x = -w / 2 + w * (i + .5) / 5; o.append(F.box(f'gift{i}', (.46, .3, .24), (x, y + .06, z + .96), ['#C8574A', '#F0D9A8', '#4F7561', '#E9A9B6', '#33466B'][i], .05, lump=0, dens=1800)); o.append(F.rods(f'gb{i}', [((x - .20, y - .10, z + .965), (x + .20, y - .10, z + .965)), ((x, y - .10, z + .86), (x, y - .10, z + 1.07))], .020, CREAM))
    return o


def fruits(p, w, z, y):
    """과일: 나무 궤짝에 수북한 사과와 귤과 배, 위 칸에는 수박과 포도"""
    rng = np.random.default_rng(21); o = []
    for i, (c, r) in enumerate((('#C43B30', .152), ('#EE8A2A', .134), ('#D8B255', .158))):
        x = -w / 2 + w * (i + .5) / 3; cw = w / 3 - .08; o += [F.bar(f'cb{i}', (cw, .62, .05), (x, y, z + .02), 'X', '#9A6A3E'), F.bar(f'cf{i}', (cw, .05, .20), (x, y - .33, z + .12), 'X', '#A97846')]
        for row, (n, dz, dy) in enumerate(((4, .20, -.18), (4, .25, .08), (3, .42, -.06), (2, .58, -.02))):
            for k in range(n):
                xx = x + (k - (n - 1) / 2) * min(r * 2.04, (cw - r * 2) / max(1, n - 1)); b = L.ball(f'fr{i}{row}{k}', r, F.wool(c), None, (xx, y + dy, z + dz), (1, 1, .93), 28, 18); F.fuzz(b, c, 1700, .020); o.append(b)
                if rng.random() < .75: q = L.ball(f'fl{i}{row}{k}', .052, F.wool('#5E8757'), None, (xx + .03, y + dy - .04, z + dz + r * .90), (1.5, .6, .35), 14, 10); q.rotation_euler = (0, .3, rng.random() * 3); o.append(q)
    o.append(F.bar('fs', (w, .5, .06), (0, y + .1, z + .92), 'X', '#9A6A3E'))
    for i in range(5):
        x = -w / 2 + w * (i + .5) / 5
        if i % 2 == 0:
            R_, at = .215, (x, y + .04, z + 1.15); b = L.ball(f'wm{i}', R_, F.wool('#4E8C52'), None, at, (1.12, 1, .95), 32, 22); F.fuzz(b, '#4E8C52', 1500, .018); o.append(b)
            pt = lambda a, t: (at[0] + math.cos(t) * R_ * 1.13, at[1] + math.sin(t) * math.cos(a) * R_ * 1.01, at[2] + math.sin(t) * math.sin(a) * R_ * .96)
            o.append(F.rods(f'ws{i}', [(pt(a + .10 * math.sin(k * 2.1), .35 + k * .30), pt(a + .10 * math.sin(k * 2.1 + 2.1), .35 + (k + 1) * .30)) for a in [j * 6.283 / 9 for j in range(9)] for k in range(8)], .019, '#22482C'))
        else:
            for k, (dx_, dz) in enumerate([(-.14, .34), (-.05, .36), (.05, .36), (.14, .34), (-.10, .24), (0, .25), (.10, .24), (-.05, .15), (.05, .15), (0, .07)]): b = L.ball(f'gp{i}{k}', .070, F.wool('#6B4A8C'), None, (x + dx_, y - .02 - .03 * (k % 2), z + .96 + dz), (1, 1, 1), 20, 14); F.fuzz(b, '#7A5A9C', 1500, .014); o.append(b)
    return o


def gimbap(p, w, z, y):
    """김밥: 썬 조각이 얼굴을 보이며 줄지어 눕고, 위 칸에는 세모김밥"""
    o = [F.bar('gs', (w, .62, .07), (0, y, z - .04), 'X', '#7A5233'), F.bar('gs2', (w, .5, .06), (0, y + .1, z + .86), 'X', '#7A5233')]; cs = ['#E0704F', '#EFC04A', '#6F9460', '#C85A4A', '#8A5A3A']; turn = (math.pi / 2, 0, 0)
    def cut(n, x, zz, yy, r=.190):
        o.append(L.cyl(f'gk{n}', r, .15, F.wool('#1F2A26'), None, (x, yy, zz), turn, .03, 36)); q = L.cyl(f'gr{n}', r * .86, .156, F.wool('#F7F2E6'), None, (x, yy - .012, zz), turn, .02, 32); F.fuzz(q, '#F7F2E6', 1900, .014); o.append(q)
        for k in range(5): a = k * 1.2566 + .4; o.append(L.cyl(f'gf{n}{k}', r * .25, .17, F.wool(cs[k]), None, (x + math.cos(a) * r * .41, yy - .026, zz + math.sin(a) * r * .41), turn, .012, 18))
    for i in range(8): cut(f'a{i}', -w / 2 + .22 + i * (w - .44) / 7, z + .20, y - .18)
    for i in range(7): cut(f'b{i}', -w / 2 + .22 + (i + .5) * (w - .44) / 7, z + .51, y - .05)
    for i in range(6): x = -w / 2 + w * (i + .5) / 6; q = L.cyl(f'tg{i}', .265, .17, F.wool('#F7F2E6'), None, (x, y + .02, z + 1.04), turn, .05, 3); F.fuzz(q, '#F7F2E6', 1700, .016); o += [q, F.box(f'tk{i}', (.20, .19, .19), (x, y + .015, z + 1.00), '#1F2A26', .02, hair=False, lump=0)]
    return o


def shirts(p, w, z, y):
    """옷: 옷걸이에 걸린 웃옷 다섯, 아래에는 개켜 쌓은 옷"""
    o = []; cs = ['#C8574A', '#F0E2CB', '#33466B', '#D9A05B', '#8FB0A0']; top = z + 1.42; iron = L.mat('iron', '#2C2B33', rough=.45, metal=.6); o.append(L.tube('rail', [(-w / 2, y, top), (w / 2, y, top)], .028, L.mat('brass', '#C89B4B', rough=.28, metal=1)))
    for i, c in enumerate(cs):
        x = -w / 2 + w * (i + .5) / 5; hz = top - .13; o.append(F.box(f'sb{i}', (.43, .14, .60), (x, y - .05, hz - .32), c, .07, dens=1700, length=.04, lump=.01)); o.append(L.tube(f'hk{i}', [(x - .03, y, top + .02), (x, y, top + .035), (x + .03, y, top + .01), (x, y - .02, hz)], .012, iron))
        for s in (-1, 1): o.append(F.box(f'ss{i}{s}', (.17, .125, .40), (x + s * .245, y - .05, hz - .21), c, .06, dens=1700, length=.04, lump=0, rot=(0, -s * .42, 0)))
        o.append(L.tube(f'co{i}', [(x + .10 * math.cos(a), y - .125, hz - .03 + .09 * math.sin(a)) for a in np.linspace(math.pi, 2 * math.pi, 9)], .026, F.wool(F.shade(c, .78))))
        if i in (1, 3): o.append(F.rods(f'sl{i}', [q for k in range(4) for q in F.running([(x - .19, y - .125, hz - .24 - k * .10), (x + .19, y - .125, hz - .24 - k * .10)], (0, -1, 0), .30, .02)], .026, '#33466B' if i == 1 else '#7E2B33'))
        else: o.append(F.rods(f'sb_{i}', [((x, y - .135, hz - .18 - k * .11), (x + .001, y - .135, hz - .215 - k * .11)) for k in range(4)], .024, CREAM if i != 1 else '#33466B'))
    o.append(F.bar('fs', (w, .62, .06), (0, y, z - .03), 'X', '#7A5233'))
    for i in range(6): x = -w / 2 + w * (i + .5) / 6; o += [F.box(f'fd{i}{k}', (.42, .40, .115), (x, y - .04, z + .06 + k * .118), cs[(i * 2 + k * 3) % 5], .05, dens=1700, length=.035, lump=0) for k in range(3)]
    return o


def chicken(p, w, z, y):
    """치킨: 줄무늬 통에 수북한 닭다리, 위 칸에는 튀김 접시"""
    o = [F.bar('cs', (w, .62, .07), (0, y, z - .04), 'X', '#7A5233'), F.bar('cs2', (w, .5, .06), (0, y + .12, z + 1.02), 'X', '#7A5233')]; rng = np.random.default_rng(31)
    def piece(n, at, s=1.0, bone=False):
        c = ['#C27A33', '#B86C2A', '#CE8A3E'][int(rng.random() * 3)]; b = L.ball(f'dr{n}', .125 * s, F.wool(c), None, at, (1.05, .92, 1.20), 20, 14); b.rotation_euler = (rng.random() * .8 - .4, rng.random() * .9 - .45, rng.random() * 3); F.fuzz(b, F.shade(c, 1.12), 2600, .030, lift=.85); o.append(b)
        if bone: q = (at[0] + (rng.random() - .5) * .22, at[1] - .06, at[2] + .27 * s); o.append(L.tube(f'bn{n}', [at, q], .030 * s, F.wool('#F7F0E2'))); o.append(L.ball(f'be{n}', .050 * s, F.wool('#F7F0E2'), None, q, (1.2, .8, .8), 16, 10))
    for i in range(3):
        x = -w / 2 + w * (i + .5) / 3; o.append(L.lathe(f'ct{i}', [(.25, 0), (.37, .50), (.352, .50), (.235, .02)], F.wool('#F4E8D4'), None, (x, y - .05, z), 44)); o.append(F.rods(f'cx{i}', [((x + math.cos(a) * .256, y - .05 + math.sin(a) * .256, z + .02), (x + math.cos(a) * .374, y - .05 + math.sin(a) * .374, z + .49)) for a in [k / 12 * 6.283 for k in range(12)]], .044, '#C8402F'))
        for k in range(11): a = k * 2.4; d = math.sqrt(k / 11) * .27; piece(f'{i}{k}', (x + math.cos(a) * d, y - .05 + math.sin(a) * d * .85, z + .64 - d * .42), bone=k % 3 == 0)
    for i in range(4):
        x = -w / 2 + w * (i + .5) / 4; o.append(L.cyl(f'pl{i}', .35, .05, F.wool('#F6F0E4' if i % 2 else '#33466B'), None, (x, y + .06, z + 1.08), bevel=.02, seg=40))
        for k in range(7): a = k * 2.4; d = math.sqrt(k / 7) * .20; piece(f'p{i}{k}', (x + math.cos(a) * d, y + .06 + math.sin(a) * d * .7, z + 1.22 - d * .30), .78)
    return o


SHOPS = {
    'bread': ('빵', '#7E2B33', '#D9818A', '#F7E3D8', '#B0553D', '#F1E3CC', bread, 1.45, 2),
    'flower': ('꽃', '#2E5A47', '#EBB6B4', '#F8EEE3', '#77866A', '#EDE0D2', flowers, 1.45, 1),
    'pharm': ('약국', '#2C6157', '#8DB6AC', '#F4EFE2', '#8E5A46', '#E8E2D2', boxes, 1.30, 1),
    'coffee': ('커피', '#263458', '#7F9CC2', '#F3EADB', '#5C6A86', '#E6D8C4', cups, 1.30, 2),
    'book': ('책', '#4A3560', '#C9A24F', '#F5ECDA', '#6B4B5E', '#EADFCF', books, 1.45, 2),
    'rice': ('떡', '#8A3D5E', '#E7A9BE', '#F8EEE3', '#8E5F46', '#EFE0CC', cakes, 1.45, 1),
    'clinic': ('병원', '#3E6C94', '#A9C4D6', '#F7F3EA', '#56697F', '#EDEAE0', lambda p, w, z, y: boxes(p, w, z, y, ('#F4F1EA', '#9FC0D6', '#F4F1EA', '#E9B7B0', '#BFD6C6')), 1.30, 2),
    'noodle': ('라면', '#8C2A22', '#D8573D', '#F6E6D2', '#4C5870', '#F0DFC6', noodles, 1.30, 1),
    'fruit': ('과일', '#2F6B3F', '#F0A94A', '#FBF0DC', '#9A5A3C', '#EFE2C8', fruits, 1.30, 2),
    'gimbap': ('김밥', '#22332E', '#C8574A', '#F5EAD6', '#5E4A44', '#EADBC2', gimbap, 1.30, 1),
    'clothes': ('옷', '#84466A', '#C6AEDA', '#F6EEE6', '#6A5A78', '#EEE4DC', shirts, 1.45, 2),
    'chicken': ('치킨', '#B5531F', '#E8B23C', '#FBF0DC', '#7C4534', '#F0E0C4', chicken, 1.30, 1),
}


def shop(key):
    text, sign, c1, c2, tile, wall, goods, size, floors = SHOPS[key]; UP = 3.35 if floors == 2 else 0
    C.stage(110); C.street_lamps(9.0, -3.2, 5.2, 760); M = C.Cards(key, 110); W, H, D = 6.8, 3.55, 4.4; flip = 1 if len(text) == 1 else -1
    wx, ww, wz, wh = -.85 * flip, 3.7, 1.62, 1.72; dx = 2.32 * flip; t = .34
    # 벽: 창과 문의 자리를 비워 두고 네 덩이를 잇는다
    zlo, zhi = wz - wh / 2, wz + wh / 2; L_, R_ = wx - ww / 2, wx + ww / 2; da, db = dx - .52, dx + .52
    wl = []
    def piece(n, a, b, z0, z1): wl.append(F.box(f'w-{n}', (b - a, t, z1 - z0), ((a + b) / 2, 0, (z0 + z1) / 2), wall, .07))
    if flip > 0: piece('a', -W / 2, L_, 0, H); piece('b', R_, da, 0, H); piece('c', db, W / 2, 0, H)
    else: piece('a', -W / 2, da, 0, H); piece('b', db, L_, 0, H); piece('c', R_, W / 2, 0, H)
    piece('d', L_, R_, 0, zlo); piece('e', L_, R_, zhi, H); piece('f', da, db, 2.42, H)
    M.tag('front', *wl, *F.window('win', ww, wh, (wx, -.12, wz), nx=3, nz=1), *F.window('door', .92, 2.26, (dx, -.10, 1.18), nx=1, nz=1, tone='#6E4527'))
    M.tag('front', F.bar('dr', (.9, .10, .92), (dx, -.05, .52), 'Z', '#7A4E2C'), *F.window('dw', .62, .98, (dx, -.08, 1.62), nx=1, nz=2, tone='#7A4E2C', t=.10), F.warm('door', .62, .98, (dx, .02, 1.62), 1.5), L.ball('knob', .06, L.mat('brass', '#C89B4B', rough=.28, metal=1), None, (dx + .34 * -flip, -.16, 1.02)))
    M.tag('front', *F.stones('base', W + .1, .34, (0, -.12, 0), depth=.42))
    # 안: 진열대와 뒷벽, 따뜻한 불
    M.tag('inside', F.box('back', (ww + 1.2, .1, 2.6), (wx, 1.55, 1.7), '#E8B982', .03, hair=False, lump=0), F.box('floor', (ww + 1.2, 1.7, .08), (wx, .8, zlo - .12), '#A9743F', .02, hair=False, lump=0), F.box('cl', (ww + 1.2, 1.7, .08), (wx, .8, zhi + .30), '#E8C9A0', .02, hair=False, lump=0), F.box('sl', (.08, 1.7, 2.6), (wx - ww / 2 - .5, .8, 1.7), '#E8B982', .02, hair=False, lump=0), F.box('sr', (.08, 1.7, 2.6), (wx + ww / 2 + .5, .8, 1.7), '#E8B982', .02, hair=False, lump=0))
    gs = goods(None, ww - .2, zlo + .06, .72); piv = L.empty('goods', (wx, 0, 0)); [setattr(o, 'parent', piv) for o in gs if o.parent is None]; M.tag('inside', piv)
    bulb = L.ball('bulb', .13, L.glow('bulb', '#FFD9A0', 14), None, (wx + .9, .45, zhi - .10)); bulb.lightgroup = 'shop'; M.tag('inside', bulb)
    C.light('AREA', (wx, .55, zhi + .20), 95, size=2.4, aim=(wx, .75, 0)); C.light('POINT', (wx - .8, .35, zhi - .2), 34, size=.25); C.light('AREA', (wx, .30, wz), 46, size=2.0, aim=(wx, -4, -.6))
    # 차양, 간판, 간판을 비추는 작은 등
    M.tag('awn', *F.awning('aw', ww + .8, 1.15, .52, (wx, -.20, zhi + .62), c1, c2, 8))
    sw = 3.2 if len(text) == 1 else 4.3; sx, sy, sz, sh = 0, -.42, H + .55, 1.62
    board = F.box('board', (sw, .34, sh), (sx, sy, sz), sign, .15, dens=3000); M.tag('sign', board, F.rods('st', F.running(F.frame_path(sw - .30, sh - .30, .16, sy - .185, sz), (0, -1, 0)), .022, CREAM), F.word('txt', text, size, (sx, sy - .235, sz), CREAM, .13))
    for x in (-sw * .30, sw * .30):
        C.light('AREA', (sx + x, sy - .95, sz + sh / 2 + .40), 26, size=.5, aim=(sx + x * .6, sy, sz - .15))
        M.tag('sign', L.tube(f'neck{x:.1f}', [(sx + x, sy, sz + sh / 2 - .05), (sx + x, sy - .1, sz + sh / 2 + .34), (sx + x, sy - .52, sz + sh / 2 + .40)], .028, L.mat('iron', '#2C2B33', rough=.45, metal=.6)), L.cyl(f'cap{x:.1f}', .15, .13, L.mat('iron', '#2C2B33', rough=.45, metal=.6), None, (sx + x, sy - .56, sz + sh / 2 + .36), (math.radians(-28), 0, 0), .02, 28, .07))
    # 이층: 불 켜진 창 둘과 처마 밑 나무 띠
    if UP:
        M.tag('up', F.box('w-up', (W, t, UP), (0, 0, H + UP / 2 - .02), wall, .07), F.bar('belt', (W + .12, .20, .16), (0, -.16, H + UP - .10), 'X', '#7A4E2C'))
        for x in (-1.95, 1.95): M.tag('up', *F.window(f'uw{x:.0f}', 1.25, 1.12, (x, -.16, H + 2.32), nx=2, nz=2), F.warm(f'up{x:.0f}', 1.25, 1.12, (x, -.175, H + 2.32), 1.35), *F.bush(f'ub{x:.0f}', (x, -.40, H + 1.66), .26, '#6F9460', 6, flat=.3), F.box(f'ut{x:.0f}', (1.35, .30, .24), (x, -.40, H + 1.60), '#9C5D3C', .05))
        C.light('AREA', (0, -1.3, H + 1.5), 10, size=2.4, aim=(0, 0, H + 2.7))
    # 지붕과 옆벽
    top = H + UP; M.tag('roof', *F.roof('rf', W + .7, 1.25, 1.75, (0, -.12, top + .02), tile, 11))
    M.tag('side', F.box('sideL', (t, D, top), (-W / 2 + t / 2, D / 2 - .1, top / 2), wall, .07)); g = [(-.10, top - .12), (1.62, top + 1.16), (D - .12, top - .12)]
    gable = L.mesh('gable', [(-W / 2 + dx_, y, z) for dx_ in (0, t) for y, z in g], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], F.wool(wall), smooth=False); F.fuzz(gable, wall); M.tag('side', gable, *F.window('gw', .42, .42, (0, 0, 0), nx=1, nz=1, t=.09)); q = L.empty('gwin', (-W / 2 - .05, 1.62, top + .34)); q.rotation_euler = (0, 0, -math.pi / 2); [setattr(o, 'parent', q) for o in bpy.data.objects if o.name.startswith('gw-')]
    # 튀어나온 간판: 달려오는 눈을 마주 본다. 앞뒤가 같다
    n_ = len(text); bh = 1.36 if n_ == 1 else 2.30; bx, by, bz = -W / 2 + .42, -1.16, H + (.62 if n_ == 1 else 1.02)
    M.tag('blade', F.box('bl', (.20, 1.36, bh), (bx, by, bz), F.shade(sign, 1.10), .10, dens=3000), F.rods('bst', F.running([(bx - .115, by + a, bz + b) for a, b in [(x_, z_) for x_, _, z_ in F.frame_path(1.36 - .20, bh - .20, .12, 0, 0)]], (-1, 0, 0), .11, .075), .017, CREAM))
    for i, ch in enumerate(text): M.tag('blade', F.word(f'bt{i}', ch, .98 if n_ == 1 else .92, (bx - .125, by, bz + (0 if n_ == 1 else (.50 - i) * 1.02)), CREAM, .11, rot=(0, 0, -math.pi / 2)))
    for dz in (-bh * .34, bh * .34): M.tag('blade', L.tube(f'arm{dz:.1f}', [(bx, -.10, bz + dz), (bx, -.55, bz + dz)], .030, L.mat('iron', '#2C2B33', rough=.45, metal=.6)))
    C.light('AREA', (bx - 1.15, by - .25, bz + bh * .55), 15, size=.6, aim=(bx, by, bz - .1))
    pane = F.warm('side', .82, .95, (0, 0, 0), 1.5); pane.rotation_euler = (0, 0, -math.pi / 2); pane.location = (-W / 2 - .02, 1.75, 1.75); fr = L.empty('sw', (-W / 2 - .06, 1.75, 1.75)); fr.rotation_euler = (0, 0, -math.pi / 2); [setattr(o, 'parent', fr) for o in F.window('sw', .82, .95, (0, 0, 0), nx=2, nz=2)]; M.tag('side', pane, fr)
    # 문 옆 화분
    px_ = R_ + .34 if flip > 0 else L_ - .34; M.tag('pot', L.cyl('pot', .24, .42, F.wool('#B5654A'), None, (px_, -.62, .22), bevel=.05, r2=.30), *F.bush('pb', (px_, -.62, .40), .36, '#5E8757', 8))
    px = 92
    M.card('front', (0, -.18, H / 2 + .05), (1, 0, 0), (0, 0, 1), W + .5, H + .30, px, 'front', depth=1.2)
    if UP: M.card('up', (0, -.20, H + UP / 2 + .02), (1, 0, 0), (0, 0, 1), W + .5, UP + .14, 84, 'up', depth=1.2)
    M.card('inside', (wx, .30, wz + .02), (1, 0, 0), (0, 0, 1), ww + .5, wh + .3, px, 'inside', lift=.5, depth=3, box=.46)
    n = math.hypot(1.15, .52); M.card('awtop', (wx, -.20 - .575, zhi + .62 - .26 + .06), (1, 0, 0), (0, .575 * 2 / n, .26 * 2 / n), ww + 1.0, n + .10, 70, 'awn', depth=1)
    M.card('awlip', (wx, -1.40, zhi + .62 - .52 - .20), (1, 0, 0), (0, 0, 1), ww + 1.0, .62, px, 'awn', lift=1, depth=1.05)
    M.card('awend', (wx - (ww + .8) / 2, -.78, zhi + .20), (0, -1, 0), (0, 0, 1), 1.35, 1.35, 60, 'awn', lift=1, depth=.7, mirror=wx)
    M.card('sign', (sx, sy - .18, sz + .16), (1, 0, 0), (0, 0, 1), sw + .3, sh + .75, 104, 'sign', depth=2)
    M.card('signend', (sx - sw / 2, sy, sz), (0, -1, 0), (0, 0, 1), .56, sh + .2, 70, 'sign', lift=1, depth=.5, mirror=sx)
    rn = math.hypot(1.25, 1.75); M.card('roof', (0, -.12 + .875, top + .02 + .625 + .22), (1, 0, 0), (0, 1.75 / rn, 1.25 / rn), W + .95, rn + .30, 54, 'roof', depth=2)
    M.card('side', (-W / 2 - .02, D / 2 - .30, top / 2 + .80), (0, -1, 0), (0, 0, 1), D + .6, top + 1.70, 58, ['side', 'roof'], lift=1, depth=1, mirror=0)
    M.card('blade', (bx - .11, by + .15, bz), (0, -1, 0), (0, 0, 1), 1.72, bh + .14, 104, 'blade', lift=.8, depth=.5, twin=.22)
    M.card('pot', (px_, -.62, .56), (1, 0, 0), (0, 0, 1), 1.15, 1.2, 80, 'pot', lift=1.2, depth=3, turn=True)
    M.render(OUT, QUICK)


if __name__ == '__main__':
    for k in (WANT or SHOPS): shop(k)
