# 손글씨 글꼴에 없는 글자를 같은 펜으로 짓는다: 몽골과 중앙아시아의 키릴 글자, 베트남과 유럽 글자의 부호, 말줄임표.
# 뼈대를 따라 굵기 64의 둥근 펜을 조금씩 흔들리게 긋고, 그 겉선을 글꼴의 곡선으로 옮긴다. font.py가 부른다.
import math
import unicodedata
import numpy as np
from fontTools.cu2qu import curve_to_quadratic
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.ttLib.tables.ttProgram import Program
from shapely import MultiPoint, Point, unary_union
from shapely.affinity import translate
from shapely.geometry.polygon import orient

R = 32.0          # 펜의 반지름. 원래 글자의 획을 재면 57에서 70 사이다
TOP, LOW = (160, 405), (174, 290)          # 큰 글자와 작은 글자의 [바닥, 키](획의 가운데 선)

# 획은 점의 줄이다(가로 0..1, 세로 0..1). 같은 점을 두 번 적으면 거기서 꺾는다. 앞의 수는 큰 글자의 너비다
stem = lambda x, a=1.0, b=0.0: [(x - 0.03, a), (x - 0.035, (a + b) / 2), (x + 0.03, b)]
ring = lambda x, y, rx, ry, t=100: [(x + rx * math.cos(math.radians(t + k * 30)), y + ry * math.sin(math.radians(t + k * 30))) for k in range(13)]
bowl = lambda x, w, h=0.52: [(x, h - 0.03), (x + w * 0.52, h + 0.03), (x + w, h * 0.55), (x + w * 0.60, 0.0), (x + 0.03, 0.03)]
tail = lambda x: [(x - 0.06, 0.03), (x + 0.02, 0.03), (x + 0.02, 0.03), (x, -0.20)]
breve = [(0.30, 1.32), (0.36, 1.20), (0.52, 1.16), (0.67, 1.22), (0.72, 1.34)]
bar = lambda a, b, y, lift=0.03: [(a, y), ((a + b) / 2, y + lift), (b, y + lift * 0.6)]
I_ = [[(0.05, 0.98), (0.03, 0.5), (0.09, 0.03), (0.09, 0.03), (0.48, 0.44), (0.88, 0.97)], stem(0.92, 0.99, 0.0)]
SH = [[(0.03, 0.98), (0.02, 0.5), (0.07, 0.05), (0.07, 0.05), (0.5, 0.02), (0.95, 0.05)], stem(0.49, 0.93, 0.05), stem(0.95, 1.0, 0.02)]
BIG = {
    'Б': (262, [stem(0.08), bowl(0.06, 0.92), bar(0.04, 0.90, 0.97)]), 'Г': (240, [stem(0.08), bar(0.05, 0.98, 0.95)]),
    'Д': (330, [[(0.55, 1.0), (0.40, 0.55), (0.14, 0.09)], [(0.54, 0.98), (0.70, 0.55), (0.82, 0.08)], bar(-0.02, 1.02, 0.07), [(0.01, 0.08), (-0.02, -0.17)], [(0.99, 0.08), (1.02, -0.17)]]),
    'Ж': (420, [stem(0.5, 1.03, -0.02), [(0.04, 0.95), (0.26, 0.66), (0.46, 0.51), (0.46, 0.51), (0.24, 0.27), (0.0, 0.03)], [(0.95, 0.98), (0.74, 0.70), (0.53, 0.52), (0.53, 0.52), (0.78, 0.27), (1.02, 0.02)]]),
    'И': (296, I_), 'Й': (296, [*I_, breve]), 'Л': (310, [[(-0.02, 0.0), (0.16, 0.22), (0.36, 0.72), (0.46, 0.99), (0.46, 0.99), (0.66, 0.55), (0.98, 0.0)]]),
    'П': (300, [stem(0.09, 0.95), stem(0.90, 0.96), bar(0.0, 1.0, 0.95)]), 'У': (300, [[(0.02, 0.98), (0.18, 0.64), (0.48, 0.42)], [(0.96, 1.02), (0.70, 0.58), (0.44, 0.22), (0.14, -0.04)]]),
    'Ф': (350, [ring(0.5, 0.52, 0.50, 0.30), stem(0.5, 1.10, -0.10)]), 'Ц': (310, [[(0.03, 0.98), (0.02, 0.5), (0.07, 0.06), (0.07, 0.06), (0.5, 0.02), (0.90, 0.04)], stem(0.87, 0.99, 0.04), tail(1.0)]),
    'Ч': (260, [[(0.02, 0.98), (0.02, 0.70), (0.26, 0.48), (0.58, 0.47), (0.88, 0.56)], stem(0.92, 1.01, 0.0)]), 'Ш': (410, SH), 'Щ': (410, [*SH, tail(1.05)]),
    'Ъ': (320, [stem(0.30, 0.95), bowl(0.27, 0.70), bar(0.0, 0.28, 0.94, 0.01)]), 'Ы': (370, [stem(0.05), bowl(0.03, 0.56), stem(0.96, 1.0, -0.01)]), 'Ь': (246, [stem(0.08), bowl(0.06, 0.92)]),
    'Э': (262, [[(0.03, 0.82), (0.36, 1.0), (0.76, 0.86), (0.96, 0.50), (0.78, 0.13), (0.38, 0.0), (0.0, 0.14)], bar(0.32, 0.92, 0.49, 0.02)]), 'Ю': (410, [stem(0.05), bar(0.04, 0.38, 0.49, 0.02), ring(0.70, 0.50, 0.30, 0.48)]),
    'Я': (270, [stem(0.93, 0.98), [(0.90, 0.97), (0.46, 1.0), (0.08, 0.76), (0.34, 0.51), (0.90, 0.53)], [(0.52, 0.51), (0.28, 0.24), (-0.02, 0.0)]]), 'Ө': (297, [ring(0.5, 0.5, 0.5, 0.48), bar(0.06, 0.94, 0.49, 0.02)]),
    'В': (262, [stem(0.08), [(0.05, 0.95), (0.50, 1.01), (0.76, 0.78), (0.44, 0.55), (0.08, 0.52), (0.08, 0.52), (0.62, 0.54), (0.96, 0.27), (0.56, 0.0), (0.11, 0.03)]]), 'К': (270, [stem(0.08), [(0.88, 0.98), (0.48, 0.70), (0.09, 0.48), (0.09, 0.48), (0.30, 0.56), (0.62, 0.30), (0.98, 0.02)]]),
    'М': (390, [[(0.03, 0.0), (0.06, 0.5), (0.13, 0.97), (0.13, 0.97), (0.32, 0.55), (0.49, 0.24), (0.49, 0.24), (0.68, 0.62), (0.86, 1.0), (0.86, 1.0), (0.92, 0.5), (0.99, -0.02)]]), 'Н': (290, [stem(0.05), stem(0.95, 1.0, -0.02), bar(0.04, 0.92, 0.48, 0.02)]), 'Т': (300, [stem(0.50, 0.96), bar(0.0, 1.0, 0.94)]),
    'Ә': (285, [[(0.06, 0.80), (0.42, 1.0), (0.88, 0.78), (0.94, 0.34), (0.56, 0.0), (0.12, 0.16), (0.05, 0.48), (0.05, 0.48), (0.5, 0.51), (0.93, 0.50)]]), 'Ғ': (240, [stem(0.12), bar(0.09, 0.98, 0.95), bar(-0.16, 0.56, 0.50, 0.02)]), 'Һ': (270, [stem(0.07, 1.02), [(0.07, 0.40), (0.42, 0.60), (0.84, 0.46), (0.93, 0.0)]]),
    'Ү': (300, [[(0.02, 0.99), (0.24, 0.66), (0.48, 0.44)], [(0.98, 1.03), (0.72, 0.68), (0.48, 0.44), (0.47, 0.2), (0.49, -0.03)]]), 'І': (30, [stem(0.5)]),
}
BIG |= {'Қ': (270, [*BIG['К'][1], [(0.98, 0.02), (1.04, 0.02), (1.04, 0.02), (1.02, -0.20)]]), 'Ң': (290, [*BIG['Н'][1], [(0.98, 0.02), (1.05, 0.02), (1.05, 0.02), (1.03, -0.20)]]), 'Ұ': (300, [*BIG['Ү'][1], bar(0.16, 0.80, 0.20, 0.02)]), 'Ў': (300, [*BIG['У'][1], breve])}
SMALL = {k.lower(): v for k, v in BIG.items() if k not in 'БУҮҰЎІ'} | {
    'б': (258, [[(0.92, 1.52), (0.50, 1.38), (0.14, 0.98), (0.03, 0.46), (0.46, 0.0), (0.94, 0.38), (0.54, 0.82), (0.07, 0.56)]]), 'ү': (270, [[(0.02, 0.98), (0.24, 0.52), (0.48, 0.14)], [(0.98, 1.02), (0.72, 0.56), (0.48, 0.14), (0.46, -0.20), (0.48, -0.55)]]),
    'ф': (330, [ring(0.5, 0.48, 0.50, 0.46), stem(0.5, 1.44, -0.52)]), 'һ': (258, [stem(0.07, 1.50), [(0.07, 0.60), (0.42, 0.98), (0.84, 0.78), (0.93, 0.0)]]), 'і': (30, [stem(0.5, 0.96), bar(-1.4, 2.4, 1.36, 0.05)])}
SMALL['з'] = (232, [[(0.02, 0.86), (0.36, 1.02), (0.74, 0.86), (0.60, 0.62), (0.28, 0.54), (0.28, 0.54), (0.74, 0.52), (0.92, 0.24), (0.52, -0.02), (0.0, 0.10)]])
SMALL['ұ'] = (270, [*SMALL['ү'][1], bar(0.12, 0.84, -0.14, 0.02)])
SAME = dict(zip('АЕОРСХаеорсху', 'AEOPCXaeopcxy')) | {'З': '3'}          # 라틴 글자와 꼴이 같은 것은 원래 글자를 그대로 쓴다

# 부호: 글자 위의 가운데에서 잰 획(글꼴 단위)
MARK = {
    'grave': [[(-46, 78), (-8, 46), (30, 0)]], 'acute': [[(-34, 0), (6, 44), (46, 84)]], 'circumflex': [[(-70, 0), (0, 74), (0, 74), (72, 2)]], 'caron': [[(-70, 78), (0, 6), (0, 6), (72, 80)]], 'breve': [[(-72, 74), (-46, 18), (4, 2), (52, 22), (74, 80)]],
    'tilde': [[(-88, 12), (-46, 52), (12, 26), (52, 14), (90, 56)]], 'dieresis': [[(-62, 34), (-58, 22)], [(60, 38), (64, 26)]], 'hook': [[(-32, 84), (8, 104), (36, 72), (6, 40), (2, 8)]], 'ring': [ring(0, 44, 44, 42)], 'macron': [bar(-78, 78, 26, 8)], 'dot': [[(-2, 34), (3, 22)]], 'double': [[(-62, 0), (-26, 80)], [(14, 0), (54, 84)]],
}


def spline(points):
    """꺾는 자리에서 나눠 매끄럽게 잇는다"""
    parts, cur = [], [points[0]]
    for a, b in zip(points, points[1:]):
        if a == b: parts.append(cur); cur = [b]
        else: cur.append(b)
    parts.append(cur); out = []
    for p in parts:
        p = np.array(p, float)
        if len(p) < 2: continue
        q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]) if np.hypot(*(p[0] - p[-1])) > 1 else np.vstack([p[-2], p, p[1]])
        for i in range(1, len(q) - 2):
            n = max(3, int(np.hypot(*(q[i + 1] - q[i])) / 12)); t = np.linspace(0, 1, n, endpoint=i == len(q) - 3)[:, None]
            out.append(0.5 * (2 * q[i] + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t ** 2 + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t ** 3))
    return np.vstack(out)


def draw(strokes, seed, r=R):
    """획마다 굵기와 자리를 조금씩 흔들며 둥근 펜으로 긋는다"""
    rnd = np.random.default_rng(seed); got = []
    for s in strokes:
        p = spline(s); u = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); L = max(u[-1], 1); f, a, b, c = rnd.uniform(0.006, 0.011), *rnd.uniform(0, 6.28, 3); sway = min(1, L / 160)
        p = p + np.stack([np.sin(u * f + a), np.sin(u * f * 1.3 + b)], 1) * 3.2 * sway; w = r * (1 + 0.055 * np.sin(u * f * 1.7 + c) + 0.05 * (u / L < 0.12) - 0.05 * np.clip((u / L - 0.75) * 4, 0, 1))
        dots = [Point(*q).buffer(k, 9) for q, k in zip(p, w)]; got += [MultiPoint([*x.exterior.coords, *y.exterior.coords]).convex_hull for x, y in zip(dots, dots[1:])] or dots
    return unary_union(got).buffer(7).buffer(-13).buffer(6)          # 잉크가 고이듯 안쪽 모서리를 메운다


def unit(v): return v / max(1e-9, np.hypot(*v))


def cubic(d, t0, t1, tol, out):
    """점의 줄을 3차 곡선으로 맞춘다. 어긋나면 가장 먼 곳에서 나눈다"""
    n = len(d); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(d, axis=0).T))]); L = max(s[-1], 1e-6); chord = np.hypot(*(d[-1] - d[0])) / 3
    if n < 4: out.append([d[0], d[0] + t0 * chord, d[-1] + t1 * chord, d[-1]]); return
    u = s / L
    for _ in range(6):
        v = 1 - u; b0, b1, b2, b3 = v ** 3, 3 * u * v * v, 3 * u * u * v, u ** 3; A, B = t0 * b1[:, None], t1 * b2[:, None]; rest = d - d[0] * (b0 + b1)[:, None] - d[-1] * (b2 + b3)[:, None]
        aa, ab, bb, x, y = np.sum(A * A), np.sum(A * B), np.sum(B * B), np.sum(A * rest), np.sum(B * rest); det = aa * bb - ab * ab
        a, b = ((x * bb - y * ab) / det, (aa * y - ab * x) / det) if abs(det) > 1e-9 else (chord, chord)
        if not (L * 1e-3 < a < L * 1.5 and L * 1e-3 < b < L * 1.5): a = b = chord
        c = [d[0], d[0] + t0 * a, d[-1] + t1 * b, d[-1]]; q = sum(k[:, None] * p for k, p in zip((b0, b1, b2, b3), c)); e = np.hypot(*(q - d).T)
        if e.max() < tol: out.append(c); return
        d1 = 3 * ((v * v)[:, None] * (c[1] - c[0]) + 2 * (u * v)[:, None] * (c[2] - c[1]) + (u * u)[:, None] * (c[3] - c[2])); u = np.clip(u - np.sum((q - d) * d1, 1) / np.maximum(np.sum(d1 * d1, 1), 1e-9), 0, 1)
    i = int(np.clip(np.argmax(e), 2, n - 3)); t = unit(d[i - 2] - d[i + 2]); cubic(d[:i + 1], t0, t, tol, out); cubic(d[i:], -t, t1, tol, out)


def outline(shape, pen, tol=2.2):
    for poly in getattr(shape, 'geoms', [shape]):
        for line in [orient(poly, -1).exterior, *orient(poly, -1).interiors]:
            p = np.array(line.segmentize(6).coords)[:-1]; a = unit(p[1] - p[-1]); out = []; k = int(np.argmin(p[:, 1])); p = np.roll(p, -k, 0); p = np.vstack([p, p[:1]]); a = unit(p[1] - p[-2]); cubic(p, a, -a, tol, out); pen.moveTo(tuple(out[0][0]))
            for c in out: pen.qCurveTo(*curve_to_quadratic([tuple(x) for x in c], 1.0)[1:])
            pen.closePath()


def add(font):
    """글꼴에 없는 글자를 더한다. 답: 더한 글자들"""
    glyf, hmtx, order = font['glyf'], font['hmtx'], font.getGlyphOrder(); cmap = font.getBestCmap(); made = {}
    def put(name, glyph, width=None, left=32, right=26):
        glyph.recalcBounds(glyf) if not glyph.isComposite() else None; order.append(name) if name not in order else None; font.setGlyphOrder(order); glyf[name] = glyph; glyph.recalcBounds(glyf); hmtx[name] = (width if width is not None else round(glyph.xMax + right), glyph.xMin)
    def ink(name, strokes, seed, left=32, right=26, anchor=False, r=R):
        s = draw(strokes, seed, r); dx = 0 if anchor else left - s.bounds[0]; pen = TTGlyphPen(None)
        outline(translate(s, dx, 0), pen); put(name, pen.glyph(dropImpliedOnCurves=True), 0 if anchor else None, left, right)
    def both(name, parts, width):
        pen = TTGlyphPen({g: None for g in order})
        for g, x, y in parts: pen.addComponent(g, (1, 0, 0, 1, round(x), round(y)))
        put(name, pen.glyph(), width)
    for table, (y0, tall), thin in ((BIG, TOP, 1), (SMALL, LOW, 0.90)):
        for ch, (w, strokes) in table.items():
            if ch in SAME: continue
            seed = ord(ch); jump = np.random.default_rng(seed + 7).uniform(-7, 7); name = f'uni{ord(ch):04X}'; ink(name, [[(x * w * thin, y0 + jump + y * tall) for x, y in s] for s in strokes], seed); made[ch] = name
    for ch, src in SAME.items(): made[ch] = cmap[ord(src)]
    # 라틴 글자 위아래에 부호를 얹는다
    for k, s in MARK.items(): ink(f'mark.{k}', s, len(k) * 31 + ord(k[0]), anchor=True, r=R * (1.18 if k in ('dieresis', 'dot') else 0.92))
    ink('mark.under', [[(-3, 4), (3, -8)]], 5, anchor=True, r=R * 1.22); ink('mark.cedilla', [[(0, 14), (14, -30), (2, -74), (-40, -92)]], 6, anchor=True, r=R * 0.86); ink('mark.ogonek', [[(0, 10), (-26, -40), (4, -78), (38, -70)]], 8, anchor=True, r=R * 0.86); ink('mark.horn', [[(0, 0), (34, 26), (42, 84)]], 9, anchor=True, r=R * 0.86); ink('mark.bar', [bar(-96, 96, 0, 6)], 10, anchor=True, r=R * 0.90); ink('mark.slash', [[(-150, -150), (0, 6), (150, 160)]], 11, anchor=True, r=R * 0.86)
    # 점 없는 i: 두 덩이 가운데 아래 것만 남긴다
    xy, ends, flags = glyf[cmap[ord('i')]].getCoordinates(glyf); a, b = min(zip([0, *[e + 1 for e in ends[:-1]]], [e + 1 for e in ends]), key=lambda s: max(y for _, y in xy[s[0]:s[1]])); g = Glyph(); g.numberOfContours = 1; g.endPtsOfContours = [b - a - 1]; g.coordinates = GlyphCoordinates(xy[a:b]); g.flags = flags[a:b]; g.program = Program(); g.program.fromBytecode([]); put('idotless', g, hmtx[cmap[ord('i')]][0]); made['ı'] = 'idotless'
    TONE = {'̀': 'grave', '́': 'acute', '̂': 'circumflex', '̃': 'tilde', '̄': 'macron', '̆': 'breve', '̇': 'dot', '̈': 'dieresis', '̉': 'hook', '̊': 'ring', '̋': 'double', '̌': 'caron'}; LOWER = {'̣': 'under', '̧': 'cedilla', '̨': 'ogonek', '̛': 'horn', '̦': 'cedilla'}
    box = lambda g: (glyf[g].xMin, glyf[g].yMin, glyf[g].xMax, glyf[g].yMax); own = lambda c: cmap.get(ord(c)) or made.get(c)
    for code in [*range(0xC0, 0x180), 0x1A0, 0x1A1, 0x1AF, 0x1B0, 0x218, 0x219, 0x21A, 0x21B, *range(0x1EA0, 0x1EFA), 0x401, 0x451, 0x45E, 0x4EE, 0x4EF]:
        ch = chr(code); d = unicodedata.normalize('NFD', ch); base, marks = d[0], d[1:]
        if ch in 'Đđ': b = own('D' if ch == 'Đ' else 'd'); x0, y0, x1, y1 = box(b); both(f'uni{code:04X}', [(b, 0, 0), ('mark.bar', *((x0 + 46, (y0 + y1) / 2) if ch == 'Đ' else (x1 - 44, y1 - 92)))], hmtx[b][0]); made[ch] = f'uni{code:04X}'; continue
        if ch in 'Øø': b = own('O' if ch == 'Ø' else 'o'); x0, y0, x1, y1 = box(b); both(f'uni{code:04X}', [(b, 0, 0), ('mark.slash', (x0 + x1) / 2, (y0 + y1) / 2)], hmtx[b][0]); made[ch] = f'uni{code:04X}'; continue
        if ch in 'Łł': b = own('L' if ch == 'Ł' else 'l'); x0, y0, x1, y1 = box(b); both(f'uni{code:04X}', [(b, 0, 0), ('mark.acute', (x0 + 60) if ch == 'Ł' else (x0 + x1) / 2, (y0 + y1) / 2 - 20)], hmtx[b][0]); made[ch] = f'uni{code:04X}'; continue
        if not marks or own(base) is None or any(m not in TONE and m not in LOWER for m in marks): continue
        b = 'idotless' if base == 'i' and any(m in TONE for m in marks) else own(base); x0, y0, x1, y1 = box(b); mid = (x0 + x1) / 2 + (6 if base.isupper() else 0); y = y1 + 46; parts = [(b, 0, 0)]; stack = 0
        for m in marks:
            if m == '̛': parts.append(('mark.horn', x1 - 26, y1 - 44)); continue
            if m in LOWER: g = 'mark.' + LOWER[m]; parts.append((g, mid + (8 if m == '̨' else 0), y0 - (58 if m == '̣' else 4))); continue
            g = 'mark.' + TONE[m]
            if stack: parts.append((g, mid + 78 if parts[-1][0] == 'mark.circumflex' else mid + 6, y + (58 if parts[-1][0] == 'mark.circumflex' else 104)))
            else: parts.append((g, mid, y))
            stack += 1
        both(f'uni{code:04X}', parts, hmtx[b][0]); made[ch] = f'uni{code:04X}'
    # 말줄임표: 마침표 셋을 조금씩 어긋나게 찍는다
    dot = cmap[ord('.')]; x0, _, x1, _ = box(dot); step = round((x1 - x0) * 1.9); both('uni2026', [(dot, 0, 0), (dot, step, 7), (dot, 2 * step, -3)], 2 * step + hmtx[dot][0]); made['…'] = 'uni2026'
    for t in font['cmap'].tables:
        if t.isUnicode(): t.cmap.update({ord(c): g for c, g in made.items() if ord(c) not in t.cmap})
    font['maxp'].numGlyphs = len(order); return made
