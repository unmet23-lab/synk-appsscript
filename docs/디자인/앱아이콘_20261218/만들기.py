# SYNK 앱 아이콘 다섯 개(LEVEL, HANGUL 365, PATH, PULSE, Calm)의 SVG 정본을 만든다.
# 문법: 회사 심볼(블레이드 패싯)처럼 굵기가 같은 리본 한 줄을 접는다. 끝은 41도로 자르고,
# 꺾이는 곳마다 접혀 뒷면이 한 톤 깊어진다. 그림자와 광택 없이 평평한 두 톤으로 깊이를 낸다.
# 판은 초타원(n=5) 스쿼클, 1px 테두리, 위쪽에만 옅은 빛. 64px 아래는 획을 20% 굵힌 작은 판을 쓴다.
#   python 만들기.py            -> svg/<앱>/ 에 dark, light, mono 와 fullbleed, small, favicon, layers 를 쓴다
#   (favicon: 작은 판을 점 96개 테두리와 정수 좌표로 줄인 3KB 남짓의 브라우저 탭용. 첫 쪽에 글로 바로 넣을 수 있다)
#   python 만들기.py --measure  -> 앱마다 잉크 면적과 중심을 잰다(9~11%, 중심 512 근처가 기준)
import math, os, json, colorsys, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "svg")
S = 1024
CUT = math.radians(41)

# ---------------------------------------------------------------- geometry
PREC = 2  # 좌표 소수 자리. favicon을 쓸 때만 0으로 낮춘다

def sq_path(cx=512, cy=512, a=512, n=5.0, steps=720):
    pts = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        c, s = math.cos(t), math.sin(t)
        pts.append((cx + a * math.copysign(abs(c) ** (2 / n), c), cy + a * math.copysign(abs(s) ** (2 / n), s)))
    return P(pts)

def P(pts):
    return "M" + " L".join(f"{x:.{PREC}f} {y:.{PREC}f}" for x, y in pts) + " Z"

def norm(v):
    m = math.hypot(*v) or 1
    return (v[0] / m, v[1] / m)

def isect(p, d, q, e):
    den = d[0] * e[1] - d[1] * e[0]
    if abs(den) < 1e-9:
        return p
    t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den
    return (p[0] + d[0] * t, p[1] + d[1] * t)

def folded(points, widths, cut_start=True, cut_end=True):
    """Even-width segments with mitred folds. Returns (polygons, creases)."""
    n = len(points) - 1
    ds = [norm((points[i+1][0] - points[i][0], points[i+1][1] - points[i][1])) for i in range(n)]
    ns = [(-d[1], d[0]) for d in ds]
    def off(i, side):
        w = widths[i] / 2 * side
        return (points[i][0] + ns[i][0] * w, points[i][1] + ns[i][1] * w)
    joints = []
    for i in range(n - 1):
        joints.append((isect(off(i, 1), ds[i], off(i + 1, 1), ds[i + 1]),
                       isect(off(i, -1), ds[i], off(i + 1, -1), ds[i + 1])))
    def endcap(i, at_start):
        p = points[0] if at_start else points[-1]
        d, nn, w = ds[i], ns[i], widths[i] / 2
        sl = w * math.tan(CUT) if (cut_start if at_start else cut_end) else 0
        return ((p[0] + nn[0] * w + d[0] * sl, p[1] + nn[1] * w + d[1] * sl),
                (p[0] - nn[0] * w - d[0] * sl, p[1] - nn[1] * w - d[1] * sl))
    polys = []
    for i in range(n):
        sL, sR = endcap(i, True) if i == 0 else joints[i - 1]
        eL, eR = endcap(i, False) if i == n - 1 else joints[i]
        polys.append([sL, eL, eR, sR])
    return polys, joints

def clip_half(poly, p, dirv, keep, reach):
    def side(q): return dirv[0] * (q[1] - p[1]) - dirv[1] * (q[0] - p[0])
    sk = side(keep)
    def inside(q): return side(q) * sk >= 0 or math.hypot(q[0] - p[0], q[1] - p[1]) > reach
    out = []
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        ia, ib = inside(a), inside(b)
        if ia: out.append(a)
        if ia != ib:
            da, db = side(a), side(b)
            if abs(da - db) > 1e-9:
                t = da / (da - db)
                out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out

def twisted_wave(x0, x1, cy, amp, W, pinch=0.15, steps=500):
    """One breath: sine ribbon, twists edge-on at the middle, back face after. Ends cut on the blade slant."""
    c = [(x0 + (x1 - x0) * u, cy - amp * math.sin(2 * math.pi * u)) for u in (i / steps for i in range(steps + 1))]
    d0 = norm((c[1][0] - c[0][0], c[1][1] - c[0][1])); d1 = norm((c[-1][0] - c[-2][0], c[-1][1] - c[-2][1]))
    ext = W * 0.55
    head = [(c[0][0] - d0[0] * ext * k / 20, c[0][1] - d0[1] * ext * k / 20) for k in range(20, 0, -1)]
    tail = [(c[-1][0] + d1[0] * ext * k / 20, c[-1][1] + d1[1] * ext * k / 20) for k in range(1, 21)]
    full = head + c + tail; n0 = len(head); n = len(full) - 1
    def wfn(i):
        s = min(max((i - n0) / steps, 0.0), 1.0)
        return W * (pinch + (1 - pinch) * abs(math.cos(math.pi * s)) ** 0.42)
    mid = n0 + steps // 2; halves = []
    for lo, hi in ((0, mid), (mid, n)):
        L, R = [], []
        for i in range(lo, hi + 1):
            p = full[i]; a = full[max(i - 1, 0)]; b = full[min(i + 1, n)]
            d = norm((b[0] - a[0], b[1] - a[1])); nn = (-d[1], d[0]); w = wfn(i) / 2
            L.append((p[0] + nn[0] * w, p[1] + nn[1] * w)); R.append((p[0] - nn[0] * w, p[1] - nn[1] * w))
        halves.append(L + R[::-1])
    t = math.tan(CUT); reach = W * 1.25
    n_s = (-d0[1], d0[0]); halves[0] = clip_half(halves[0], c[0], (n_s[0] + d0[0] * t, n_s[1] + d0[1] * t), c[10], reach)
    n_e = (-d1[1], d1[0]); halves[1] = clip_half(halves[1], c[-1], (n_e[0] + d1[0] * t, n_e[1] + d1[1] * t), c[-10], reach)
    # the twist line, where front meets back
    p = full[mid]; a = full[mid - 1]; b = full[mid + 1]
    d = norm((b[0] - a[0], b[1] - a[1])); nn = (-d[1], d[0]); w = wfn(mid) / 2
    crease = ((p[0] + nn[0] * w, p[1] + nn[1] * w), (p[0] - nn[0] * w, p[1] - nn[1] * w))
    return halves, crease

def shift(parts, dx, dy):
    out = []
    for kind, g in parts:
        if kind == "dot": out.append((kind, (g[0] + dx, g[1] + dy, g[2])))
        elif kind == "crease": out.append((kind, tuple((x + dx, y + dy) for x, y in g)))
        else: out.append((kind, [(x + dx, y + dy) for x, y in g]))
    return out

# ---------------------------------------------------------------- glyphs
# Each returns parts: ("front"|"back", polygon), ("crease", (L, R)), ("dot", (x, y, r)).
# `k` is the stroke multiplier (1 for the main master, heavier for the small master).
def g_level(k=1.0):
    # Step up on the 41-degree line and hold the new level.
    W = 146 * k
    pts = [(204, 604), (380, 604), (584, 427), (820, 427)]
    pol, j = folded(pts, [W] * 3)
    return [("front", pol[0]), ("back", pol[1]), ("front", pol[2]), ("crease", j[0]), ("crease", j[1])]

def g_hangul(k=1.0):
    # ㄱ, the first letter, folded from one ribbon.
    W = 124 * k
    pts = [(306, 312), (716, 312), (716, 726)]
    pol, j = folded(pts, [W, W])
    return [("front", pol[0]), ("back", pol[1]), ("crease", j[0])]

def g_path(k=1.0):
    # A switchback road seen from where you stand: three runs, each narrower and shorter,
    # closing to a point at the next deadline. The yellow dot is the app's own colour for "now".
    pts = [(296, 790), (720, 525), (440, 350), (610, 244)]
    pol, j = folded(pts, [150 * k, 100 * k, 62 * k])
    pol[-1] = [pol[-1][0], pts[-1], pol[-1][3]]
    d = norm((pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]))
    r = 34 * (1.3 if k > 1 else 1)
    dot = (pts[-1][0] + d[0] * (r + 34), pts[-1][1] + d[1] * (r + 34), r)
    return [("front", pol[0]), ("back", pol[1]), ("front", pol[2]), ("crease", j[0]), ("crease", j[1]), ("dot", dot)]

def g_pulse(k=1.0):
    # One beat as a folded ribbon: flat, up, down, flat.
    W = 88 * k
    pts = [(196, 548), (376, 548), (462, 352), (566, 668), (650, 548), (828, 548)]
    pol, j = folded(pts, [W] * 5)
    parts = [("front", pol[0]), ("back", pol[1]), ("front", pol[2]), ("back", pol[3]), ("front", pol[4])]
    return parts + [("crease", x) for x in j]

def g_calm(k=1.0):
    # The open circle of a quiet mind (enso), folded from one ribbon: six even runs, open at the top right.
    n, R0, W, gap, rot = 6, 224, 94 * k, 46, -50
    a0 = math.radians(rot + gap / 2); a1 = math.radians(rot + 360 - gap / 2)
    cx, cy = 525, 504  # optical centre: the open gap makes the ring look heavier on the lower left
    pts = [(cx + R0 * math.cos(a0 + (a1 - a0) * i / n), cy + R0 * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
    pol, j = folded(pts, [W] * n)
    return [("front" if i % 2 == 0 else "back", p) for i, p in enumerate(pol)]

APPS = {
    "level":      dict(name="SYNK LEVEL",      glyph=g_level,  dark="#8B7BFF", light="#6F5FF0"),
    "hangul-365": dict(name="SYNK HANGUL 365", glyph=g_hangul, dark="#F0664E", light="#E2513A"),
    "path":       dict(name="SYNK PATH",       glyph=g_path,   dark="#FFFFFF", light="#0A0A0A", dot="#FED027", dot_light="#F2A900"),
    "pulse":      dict(name="SYNK PULSE",      glyph=g_pulse,  dark="#E36FA2", light="#CF4A88"),
    "calm":       dict(name="SYNK Calm",       glyph=g_calm,   dark="#6EC4A4", light="#2F9A75"),
}

# ---------------------------------------------------------------- colour
def hx(c): return tuple(int(c[i:i+2], 16) / 255 for i in (1, 3, 5))
def tohex(rgb): return "#" + "".join(f"{round(max(0, min(1, v)) * 255):02X}" for v in rgb)

def shade(c, l_mul=1.0, l_add=0.0, toward_blue=0.0, s_mul=1.0):
    """Darken/lighten in HLS; shadows drift toward blue (240 degrees) by `toward_blue` degrees."""
    h, l, s = colorsys.rgb_to_hls(*hx(c))
    if s > 0.02 and toward_blue:
        hd = h * 360; diff = ((240 - hd + 540) % 360) - 180
        hd += max(-toward_blue, min(toward_blue, diff)); h = (hd % 360) / 360
    l = l * l_mul + l_add
    return tohex(colorsys.hls_to_rgb(h, max(0, min(1, l)), max(0, min(1, s * s_mul))))

def mix(c, o, t):
    a, b = hx(c), hx(o)
    return tohex(tuple(x + (y - x) * t for x, y in zip(a, b)))

def palette(app, variant):
    if variant in ("dark", "mono"):
        tile = dict(bg0="#222225", bg1="#101012", rim="rgba(255,255,255,.17)", hi="rgba(255,255,255,.26)", shadow=".55")
    else:
        tile = dict(bg0="#F6F6F7", bg1="#F6F6F7", rim="rgba(10,10,10,.16)", hi=None, shadow=".16")
    if variant == "dark":
        f = app["dark"]
        if f == "#FFFFFF":
            c = dict(f0="#FFFFFF", f1="#EDEDEE", b0="#9C9CA2", b1="#9C9CA2", crease="rgba(255,255,255,.9)", dot=app.get("dot"))
        else:
            h = colorsys.rgb_to_hls(*hx(f))[0] * 360
            tb = 10 if (h < 60 or h > 300) else (8 if 120 < h < 200 else 0)  # warm shadows cool down; violet keeps its hue
            c = dict(f0=shade(f, l_add=.035), f1=shade(f, l_add=-.01), b0=shade(f, .60, toward_blue=tb, s_mul=.6), b1=shade(f, .48, toward_blue=tb + 2, s_mul=.56),
                     crease=mix(f, "#FFFFFF", .72), dot=None)
    elif variant == "light":
        f = app["light"]
        if f == "#0A0A0A":
            c = dict(f0="#74747B", f1="#68686F", b0="#323237", b1="#323237", crease="rgba(255,255,255,.55)", dot=app.get("dot_light"))
        else:
            h = colorsys.rgb_to_hls(*hx(f))[0] * 360
            tb = 10 if (h < 60 or h > 300) else (8 if 120 < h < 200 else 0)
            c = dict(f0=shade(f, l_add=.03), f1=shade(f, l_add=-.01), b0=shade(f, .70, toward_blue=tb, s_mul=.82),
                     b1=shade(f, .62, toward_blue=tb + 2, s_mul=.8), crease=mix(f, "#FFFFFF", .7), dot=None)
    else:
        c = dict(f0="#FFFFFF", f1="#EDEDEE", b0="#8A8A8F", b1="#8A8A8F", crease="rgba(255,255,255,.9)", dot="#FFFFFF" if app.get("dot") else None)
    c.update(tile)
    return c

# ---------------------------------------------------------------- svg
def build(key, variant, masked=True, layer=None, small=False, lite=False):
    global PREC
    PREC = 0 if lite else 2
    try:
        return _build(key, variant, masked, layer, small, lite)
    finally:
        PREC = 2

def _build(key, variant, masked, layer, small, lite):
    app = APPS[key]; parts = app["glyph"](1.2 if small else 1.0); c = palette(app, variant)
    steps = 96 if lite else 720
    if small:  # small master: glyph a touch larger in the tile, no hairlines that would only blur
        parts = [(k, g) for k, g in parts if k != "crease"]
    shape = sq_path(steps=steps) if masked else f"M0 0 H{S} V{S} H0 Z"
    scale = 1.06 if small else 1.0
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" width="{S}" height="{S}">',
         f'<title>{app["name"]}</title><defs>',
         f'<linearGradient id="bg" x1="0" y1="0" x2=".22" y2="1"><stop offset="0" stop-color="{c["bg0"]}"/><stop offset="1" stop-color="{c["bg1"]}"/></linearGradient>',
         f'<linearGradient id="fr" gradientUnits="userSpaceOnUse" x1="0" y1="250" x2="0" y2="790"><stop offset="0" stop-color="{c["f0"]}"/><stop offset="1" stop-color="{c["f1"]}"/></linearGradient>',
         f'<linearGradient id="hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{c["hi"] or "rgba(0,0,0,0)"}"/><stop offset=".32" stop-color="rgba(255,255,255,0)"/></linearGradient>',
         '' if lite else f'<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="{8 if small else 14}" stdDeviation="{10 if small else 18}" flood-color="#000" flood-opacity="{c["shadow"]}"/></filter>',
         f'<clipPath id="m"><path d="{shape}"/></clipPath>']
    # back faces: each gets its own gradient running along the face, darker as it turns away
    backs = []
    for i, (kind, g) in enumerate(parts):
        if kind == "back":
            xs = [p[0] for p in g]; ys = [p[1] for p in g]
            if len(g) == 4:
                a = ((g[0][0] + g[3][0]) / 2, (g[0][1] + g[3][1]) / 2); b = ((g[1][0] + g[2][0]) / 2, (g[1][1] + g[2][1]) / 2)
            else:
                a = (min(xs), min(ys)); b = (max(xs), max(ys))
            o.append(f'<linearGradient id="bk{i}" gradientUnits="userSpaceOnUse" x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}">'
                     f'<stop offset="0" stop-color="{c["b0"]}"/><stop offset="1" stop-color="{c["b1"]}"/></linearGradient>')
    o.append('</defs>')
    if layer in (None, "background"):
        o.append(f'<path d="{shape}" fill="url(#bg)"/>')
    if layer in (None, "back", "front", "dot", "glyph"):
        o.append('<g clip-path="url(#m)">')
        o.append(f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)"' + '>')
        for i, (kind, g) in enumerate(parts):
            if kind == "back" and layer in (None, "back", "glyph"):
                bc = mix(c["b0"], c["b1"], .5); o.append(f'<path d="{P(g)}" fill="{bc}" stroke="{bc}" stroke-width="2" stroke-linejoin="round"/>')
        for kind, g in parts:
            if kind == "front" and layer in (None, "front", "glyph"):
                o.append(f'<path d="{P(g)}" fill="url(#fr)" stroke="url(#fr)" stroke-width="2" stroke-linejoin="round"/>')
        for kind, g in parts:
            if kind == "crease" and False:
                (x1, y1), (x2, y2) = g
                o.append(f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" stroke="{c["crease"]}" stroke-width="4" stroke-linecap="round" opacity=".8"/>')
            if kind == "dot" and c["dot"] and layer in (None, "dot", "glyph"):
                o.append(f'<circle cx="{g[0]:.1f}" cy="{g[1]:.1f}" r="{g[2]:.1f}" fill="{c["dot"]}"/>')
        o.append('</g></g>')
    if layer is None and masked:
        o.append(f'<path d="{sq_path(a=511, steps=steps)}" fill="none" stroke="{c["rim"]}" stroke-width="2"/>')
        if c["hi"]:
            o.append(f'<path d="{sq_path(a=510, steps=steps)}" fill="none" stroke="url(#hi)" stroke-width="2.5"/>')
    o.append('</svg>')
    return "\n".join(x for x in o if x)

def poly_area(p):
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2

def measure():
    for k, a in APPS.items():
        A = 0; xs = []; ys = []
        for kind, g in a["glyph"]():
            if kind == "crease": continue
            if kind == "dot":
                A += math.pi * g[2] ** 2; xs += [g[0] - g[2], g[0] + g[2]]; ys += [g[1] - g[2], g[1] + g[2]]; continue
            pc = [(min(max(x, 0), S), min(max(y, 0), S)) for x, y in g]
            A += poly_area(pc); xs += [x for x, _ in pc]; ys += [y for _, y in pc]
        print(f"{k:11s} area={A / S**2 * 100:5.1f}%  w={max(xs)-min(xs):4.0f} h={max(ys)-min(ys):4.0f}  centre=({(min(xs)+max(xs))/2:4.0f},{(min(ys)+max(ys))/2:4.0f})")

if __name__ == "__main__":
    if "--measure" in sys.argv:
        measure(); sys.exit()
    os.makedirs(OUT, exist_ok=True)
    for key in APPS:
        d = os.path.join(OUT, key); os.makedirs(os.path.join(d, "layers"), exist_ok=True)
        for v in ("dark", "light", "mono"):
            open(os.path.join(d, f"{key}-{v}.svg"), "w", encoding="utf-8").write(build(key, v))
            open(os.path.join(d, f"{key}-{v}-fullbleed.svg"), "w", encoding="utf-8").write(build(key, v, masked=False))
            open(os.path.join(d, f"{key}-{v}-small.svg"), "w", encoding="utf-8").write(build(key, v, small=True))
        open(os.path.join(d, f"{key}-favicon.svg"), "w", encoding="utf-8").write(build(key, "dark", small=True, lite=True))
        for n, lay in (("1-background", "background"), ("2-back", "back"), ("3-front", "front"), ("4-dot", "dot")):
            if lay == "dot" and not APPS[key].get("dot"): continue
            open(os.path.join(d, "layers", f"{n}.svg"), "w", encoding="utf-8").write(build(key, "dark", masked=False, layer=lay))
    json.dump({k: {kk: vv for kk, vv in v.items() if kk != "glyph"} for k, v in APPS.items()},
              open(os.path.join(OUT, "apps.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("ok", OUT)
