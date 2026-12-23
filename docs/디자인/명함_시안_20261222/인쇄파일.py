"""고르신 A(활판)와 M(투명 카드)의 인쇄용 PDF를 만들고, 다시 열어 원고와 맞는지 잰다.
  node render.cjs --인쇄판 --out <판 폴더>  →  python 인쇄파일.py <판 폴더> <저장할 폴더>
글자는 모두 윤곽선이고 색은 검정 100%(K100) 하나다. 층 이름이 찍는 방법을 가리킨다.
진짜 번호가 든 PDF는 공개 저장소에 두지 않는다."""
import os, re, sys
import xml.etree.ElementTree as ET
import numpy as np
import pathops, pymupdf
from PIL import Image
from fontTools.misc.transform import Transform

SRC, DST = sys.argv[1:3]
MM, SVG, HREF = 72 / 25.4, '{http://www.w3.org/2000/svg}', '{http://www.w3.org/1999/xlink}href'
K = 100   # 합치기 계산은 정수에 가까운 큰 눈금에서 해야 가는 획이 안 뭉개진다


def matrix(s):
    m = re.match(r'matrix\(([^)]*)\)', s or '')
    return Transform(*map(float, re.split(r'[ ,]+', m[1].strip()))) if m else Transform()


def trace(d, t):
    """mupdf가 내는 절대 좌표 명령(M L H V C Z)만 읽는다. 다른 명령이 나오면 멈춘다."""
    p = pathops.Path(); q = p.getPen(); x = y = 0; on = False
    for c, a in re.findall(r'([A-Za-z])([^A-Za-z]*)', d):
        v = [float(n) for n in re.findall(r'-?(?:\d+\.?\d*|\.\d+)', a)]
        if c == 'Z': q.closePath(); on = False; continue
        if c == 'H': pts = [(n, y) for n in v]
        elif c == 'V': pts = [(x, n) for n in v]
        elif c in 'MLC': pts = list(zip(v[::2], v[1::2]))
        else: raise SystemExit('모르는 도형 명령 ' + c)
        if c == 'M':
            if on: q.closePath()
            q.moveTo(t.transformPoint(pts[0])); on = True
            for w in pts[1:]: q.lineTo(t.transformPoint(w))
        elif c == 'C':
            for i in range(0, len(pts), 3): q.curveTo(*map(t.transformPoint, pts[i:i + 3]))
        else:
            for w in pts: q.lineTo(t.transformPoint(w))
        x, y = pts[-1]
    if on: q.closePath()
    return p


def outline(name):
    """Chrome이 낸 판 PDF 한 장을 겹침 없는 윤곽선 하나로 바꾼다. 좌표는 pt, 원점은 왼쪽 위."""
    page = pymupdf.open(os.path.join(SRC, name + '.pdf'))[0]
    root = ET.fromstring(page.get_svg_image(text_as_path=True))
    defs = {g.get('id'): g for g in root.iter(SVG + 'g') if g.get('id')}
    out = pathops.Path()

    def draw(el, t):
        t = t.transform(matrix(el.get('transform')))
        if el.tag == SVG + 'path':
            one = trace(el.get('d'), Transform(K, 0, 0, K, 0, 0).transform(t))
            one.simplify(fix_winding=True, clockwise=True); out.addPath(one)
        elif el.tag == SVG + 'use': draw(defs[el.get(HREF)[1:]], t)
        elif el.tag in (SVG + 'g', SVG + 'svg'):
            for c in el: draw(c, t)
    draw(root, Transform())
    out.simplify(fix_winding=True, clockwise=True)
    return out


def box(x0, y0, x1, y1):
    p = pathops.Path(); q = p.getPen(); a = [(x * MM * K, y * MM * K) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    q.moveTo(a[0]); [q.lineTo(v) for v in a[1:]]; q.closePath(); return p


def bars(size, height, text):
    """위아래 띠에서 글자를 뚫은 검정 판과, 그 뒤에 받치는 흰 판(창 쪽만 0.3mm 물린다)."""
    w, h = size; black, white = pathops.Path(), pathops.Path()
    for o, c in ((black, 0), (white, .3)): o.addPath(box(0, 0, w, height - c)); o.addPath(box(0, h - height + c, w, h))
    return pathops.op(black, text, pathops.PathOp.DIFFERENCE, fix_winding=True), white


def ops(path, h, ox=0, oy=0):
    """윤곽선을 PDF 그리기 명령으로 쓴다. PDF는 원점이 왼쪽 아래다."""
    f = lambda p: f'{p[0] / K + ox:.4f} {h - p[1] / K + oy:.4f}'
    r, cur = [], (0, 0)
    for verb, pts in path.segments:
        if verb == 'moveTo': r.append(f(pts[0]) + ' m')
        elif verb == 'lineTo': r.append(f(pts[0]) + ' l')
        elif verb == 'curveTo': r.append(' '.join(map(f, pts)) + ' c')
        elif verb == 'qCurveTo':
            *off, end = pts
            for i, q in enumerate(off):
                e = end if i == len(off) - 1 else tuple((a + b) / 2 for a, b in zip(q, off[i + 1]))
                r.append(' '.join(map(f, ([a + 2 / 3 * (b - a) for a, b in zip(cur, q)], [a + 2 / 3 * (b - a) for a, b in zip(e, q)], e))) + ' c'); cur = e
        else: r.append('h')
        if pts: cur = pts[-1]
    return '0 0 0 1 k\n' + '\n'.join(r) + '\nf\n'


def write(file, title, pages, size, margin=0):
    """pages: [{층 이름: 윤곽선}]. margin을 주면 판 바깥에 재단 표시를 넣는다."""
    w, h, m, b = size[0] * MM, size[1] * MM, margin * MM, 2 * MM
    names = list(dict.fromkeys(n for p in pages for n in p)); objs = ['', '', '']
    text = lambda s: '<FEFF' + s.encode('utf-16-be').hex().upper() + '>'
    ocg = {n: len(objs) + i + 1 for i, n in enumerate(names)}; objs += [f'<< /Type /OCG /Name {text(n)} >>' for n in names]
    marks = ''
    if m:
        L = 4 * MM; W, H = w + 2 * m, h + 2 * m; x0, x1, y0, y1 = m + b, m + w - b, m + b, m + h - b
        marks = '0 0 0 1 K .25 w\n' + ''.join(f'{x:.4f} {a:.4f} m {x:.4f} {a + L:.4f} l S\n' for x in (x0, x1) for a in (0, H - L)) + ''.join(f'{a:.4f} {y:.4f} m {a + L:.4f} {y:.4f} l S\n' for y in (y0, y1) for a in (0, W - L))
    kids = []
    for p in pages:
        body = marks + ''.join(f'/OC /L{ocg[n]} BDC\n{ops(o, h, m, m)}EMC\n' for n, o in p.items())
        objs.append(f'<< /Length {len(body)} >>\nstream\n{body}endstream'); c = len(objs)
        box = lambda d: '[' + ' '.join(f'{v:.4f}' for v in (m + d, m + d, m + w - d, m + h - d)) + ']'
        props = ' '.join(f'/L{ocg[n]} {ocg[n]} 0 R' for n in p)
        objs.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w + 2 * m:.4f} {h + 2 * m:.4f}] /BleedBox {box(0)} /TrimBox {box(b)} /Contents {c} 0 R /Resources << /ProcSet [/PDF] /Properties << {props} >> >> >>'); kids.append(len(objs))
    ref = ' '.join(f'{v} 0 R' for v in ocg.values())
    objs[0] = f'<< /Type /Catalog /Pages 2 0 R /PageMode /UseOC /OCProperties << /OCGs [{ref}] /D << /Name (Layers) /Order [{ref}] /ON [{ref}] >> >> >>'
    objs[1] = f'<< /Type /Pages /Kids [{" ".join(f"{k} 0 R" for k in kids)}] /Count {len(kids)} >>'
    objs[2] = f'<< /Title {text(title)} /Trapped /False >>'
    out, at = b'%PDF-1.6\n%\xe2\xe3\xcf\xd3\n', []
    for i, o in enumerate(objs, 1): at.append(len(out)); out += f'{i} 0 obj\n{o}\nendobj\n'.encode('latin-1')
    x = len(out); out += (f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n' + ''.join(f'{a:010d} 00000 n \n' for a in at) + f'trailer << /Size {len(objs) + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n{x}\n%%EOF\n').encode()
    open(os.path.join(DST, file), 'wb').write(out)


def raster(page, clip=None, dpi=1200):
    q = page.get_pixmap(matrix=pymupdf.Matrix(dpi / 72, dpi / 72), colorspace=pymupdf.csGRAY, clip=clip)
    return np.frombuffer(q.samples, np.uint8).reshape(q.h, q.stride)[:, :q.w]


def grow(m): return sum(np.roll(m, (y, x), (0, 1)).astype(np.uint8) for y in (-1, 0, 1) for x in (-1, 0, 1)) > 0


def check(file, src, size, knocked=None):
    """만든 PDF를 다시 연다: 크기, 남은 글꼴과 그림, 색, 층, 원고 판과 한 픽셀(0.02mm) 넘게 다른 점, 글자에서 재단선까지의 거리."""
    d = pymupdf.open(os.path.join(DST, file)); raw = open(os.path.join(DST, file), 'rb').read(); e = 25.4 / 1200
    mm = lambda r: f'{r.width / MM:.2f}x{r.height / MM:.2f}'
    print(f'{file}: {len(d)}쪽, 작업 {mm(d[0].bleedbox)}, 재단 {mm(d[0].trimbox)}, 층 {[o["name"] for o in d.get_ocgs().values()]}, 글꼴 {sum(len(p.get_fonts()) for p in d)}개, 그림 {sum(len(p.get_images()) for p in d)}개, 색 {[c.decode() for c in sorted(set(re.findall(rb"^([0-9. ]+ k)$", raw, re.M)))]}, {d.metadata["format"]}')
    if knocked: o = {v['name']: x for x, v in d.get_ocgs().items()}; d.set_layer(-1, on=[o['인쇄']], off=[o['화이트']]); d = pymupdf.open('pdf', d.tobytes())
    for p, names in zip(d, src):
        a = raster(p, p.bleedbox) < 128; b = np.zeros_like(a)
        for n in names: v = raster(pymupdf.open(os.path.join(SRC, n + '.pdf'))[0]) < 128; b[:min(len(b), len(v)), :min(b.shape[1], v.shape[1])] |= v[:len(b), :b.shape[1]]
        if knocked: t = int(14 / e); a[t - 3:-t + 3] = True; a = ~a; a[:2] = a[-2:] = False; a[:, :2] = a[:, -2:] = False
        ys, xs = np.nonzero(a); edge = [xs.min() * e - 2, size[0] - 2 - xs.max() * e, ys.min() * e - 2, size[1] - 2 - ys.max() * e]
        print(f'  {"+".join(names)}: 원고와 다른 점 {int((a & ~grow(b)).sum() + (b & ~grow(a)).sum())}개, 글자에서 재단선까지 왼 {edge[0]:.1f} 오른 {edge[1]:.1f} 위 {edge[2]:.1f} 아래 {edge[3]:.1f}mm')


def plates(file, names):
    """확인용 사진은 원고가 아니라 이 PDF를 다시 연 그림으로 만든다. 찍히는 자리가 검정이다."""
    d = pymupdf.open(os.path.join(DST, file)); o = {v['name']: x for x, v in d.get_ocgs().items()}
    for layer, name in names.items():
        d.set_layer(-1, on=[o[layer]], off=[x for x in o.values() if x != o[layer]]); q = pymupdf.open('pdf', d.tobytes())
        a = raster(q[0], q[0].bleedbox, 600).astype(float); lo = a.min()   # K100은 화면에서 짙은 회색으로 열리므로 0으로 당긴다
        Image.fromarray(((a - lo) * 255 / (255 - lo)).clip(0, 255).astype(np.uint8)).save(os.path.join(SRC, name + '.png'), dpi=(600, 600))


if __name__ == '__main__':
    os.makedirs(DST, exist_ok=True); INK, PRESS, S = '먹 1도', '누름 (잉크 없음)', (90, 58)
    P = {n: outline(n) for n in ('A-front-p-ink', 'A-front-p-press', 'A-back-p-ink', 'A-back-p-press', 'M-card-p-white', 'M-bar-p-white')}
    A = [{INK: P['A-front-p-ink'], PRESS: P['A-front-p-press']}, {INK: P['A-back-p-ink'], PRESS: P['A-back-p-press']}]; black, white = bars(S, 14, P['M-bar-p-white'])
    write('명함A_활판_층.pdf', '양유호 명함 A 활판, 1쪽 앞 2쪽 뒤', A, (94, 54))
    write('명함A_활판_판따로.pdf', '양유호 명함 A 활판, 앞 먹, 앞 누름, 뒤 먹, 뒤 누름', [{n: o} for p in A for n, o in p.items()], (94, 54), 6)
    write('명함M_투명카드_자막만.pdf', '양유호 명함 M 투명 카드, 흰 잉크 단면', [{'화이트': P['M-card-p-white']}], S)
    write('명함M_투명카드_검은띠.pdf', '양유호 명함 M 투명 카드, 흰 잉크와 검정 단면', [{'화이트': white, '인쇄': black}], S)
    plates('명함M_투명카드_자막만.pdf', {'화이트': 'M-card-white'}); plates('명함M_투명카드_검은띠.pdf', {'화이트': 'M-bar-white', '인쇄': 'M-bar-ink'})
    check('명함A_활판_층.pdf', [['A-front-p-ink', 'A-front-p-press'], ['A-back-p-ink', 'A-back-p-press']], (94, 54))
    check('명함A_활판_판따로.pdf', [['A-front-p-ink'], ['A-front-p-press'], ['A-back-p-ink'], ['A-back-p-press']], (94, 54))
    check('명함M_투명카드_자막만.pdf', [['M-card-p-white']], S)
    check('명함M_투명카드_검은띠.pdf', [['M-bar-p-white']], S, black)
