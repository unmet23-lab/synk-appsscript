# 판매 쪽에 싣는 미리보기 열 쪽을 책 PDF에서 뽑는다(2026-12-19).
#   python -X utf8 미리보기뽑기.py <책.pdf> <experiences/synk-ai-book/src/ko 폴더>
# 나오는 것: pages/<쪽>.webp(여백을 덜어 낸 쪽 그림), pages/fig_<쪽>.webp(쪽 안의 실제 화면 그림), peek.json(같은 쪽의 글), toc.json(쪽 번호가 있는 전체 목차).
# 글은 손으로 옮겨 적지 않고 PDF의 좌표로 읽는다. 책이 바뀌면 이 스크립트를 다시 돌린다.
# PDF는 보관함에만 있다. 저장소에는 여기서 고른 열 쪽만 들어간다. 부록(80~83쪽)은 독자 코드가 있어 싣지 않는다.
import io, json, os, re, sys
import pymupdf
from PIL import Image

PDF, OUT = sys.argv[1], sys.argv[2]
SPREADS = [(32, 33), (22, 23), (24, 25), (38, 39), (52, 53)]   # 첫 화면 사진에 22, 23쪽이 보이므로 되돌리기 표가 있는 32쪽부터
BANNED = range(80, 85)
W_PX = 1280
doc = pymupdf.open(PDF)
os.makedirs(os.path.join(OUT, 'pages'), exist_ok=True)


def lines_of(p):
    out = []
    for b in doc[p - 1].get_text('dict')['blocks']:
        if b['type'] == 1:
            continue
        for l in b['lines']:
            t = ''.join(s['text'] for s in l['spans']).replace('\u2060', '')
            if t.strip():
                out.append((l['bbox'][0], l['bbox'][1], t))
    return out


CACHE = {}


def T(p, y0, y1=None, x0=0, x1=999):
    """p쪽에서 윗변이 y0~y1이고 왼변이 x0~x1인 줄을 위에서 아래로 이어 한 문단으로."""
    y1 = y0 + 6 if y1 is None else y1
    ls = CACHE.setdefault(p, lines_of(p))
    hit = sorted([(round(y), x, t) for x, y, t in ls if y0 - 2 <= y <= y1 + 2 and x0 - 2 <= x <= x1 + 2])
    if not hit:
        raise SystemExit(f'{p}쪽 {y0}~{y1}에 글이 없다')
    return re.sub(r'\s+', ' ', ' '.join(t.strip() for _, _, t in hit)).strip()


def table(p, rows, cols):
    """rows: [(y0, y1)], cols: [(x0, x1)]"""
    return [[T(p, a, b, *c) for c in cols] for a, b in rows]


P = {
    # 22쪽은 글로 읽을 때 실제 작업 화면이 먼저 보이게 순서만 바꾼다
    22: [('fig', [55, 277, 399, 492]), ('note', T(22, 501, 513)), ('p', T(22, 546, 600)), ('cap', T(22, 71)),
         ('h4', T(22, 96, x1=200)), ('ul', [T(22, y, x0=60, x1=200) for y in (112, 127, 142, 156, 170, 183, 197, 211)]),
         ('h4', T(22, 96, x0=240)), ('ul', [T(22, 112, x0=250), T(22, 128, x0=250), T(22, 142, 154, x0=250), T(22, 170, x0=250), T(22, 184, x0=250), T(22, 198, 211, x0=250), T(22, 226, x0=250)]),
         ('note', T(22, 255))],
    23: [('k', T(23, 79)), ('h2', T(23, 106, 145)), ('p', T(23, 207, 283)), ('p', T(23, 302, 359)), ('h3', T(23, 403)),
         ('step', T(23, 437)), ('p', T(23, 457, 534)), ('step', T(23, 563)), ('p', T(23, 583, 604))],
    24: [('p', T(24, 64, 160)), ('box', [T(24, 199).replace('출발선평소', '출발선. 평소'), T(24, 217, 268), T(24, 288, 340)]), ('step', T(24, 378)), ('p', T(24, 397, 418)),
         ('ul', [T(24, 443), T(24, 467, 507), T(24, 531, 551)]), ('p', T(24, 576, 596))],
    25: [('ul', [T(25, 64), T(25, 89, 110), T(25, 132)]), ('p', T(25, 159, 178)), ('cap', T(25, 218)),
         ('h4', T(25, 242, x1=200)), ('ul', [T(25, y, x0=78, x1=200) for y in (259, 274, 288, 302, 316, 331)] + [T(25, 346, 358, x0=78, x1=200)]),
         ('h4', T(25, 242, x0=250)), ('ul', [T(25, 259, 272, x0=270)] + [T(25, y, x0=270) for y in (286, 301)] + [T(25, 316, 329, x0=270), T(25, 343, x0=270)]),
         ('p', T(25, 385)), ('note', T(25, 414, 427))],
    32: [('h3', T(32, 63, 80)), ('p', T(32, 97, 157)), ('p', T(32, 174, 234)), ('cap', T(32, 264)),
         ('rows', table(32, [(320, 376), (400, 442), (467, 495), (519, 547), (571, 600)], [(56, 140), (150, 320), (326, 440)]))],
    33: [('note', T(33, 63, 92)), ('cap', T(33, 127)), ('h4', T(33, 150)), ('ul', [T(33, 167)]), ('h4', T(33, 194)),
         ('ul', [T(33, 211, 225), T(33, 238), T(33, 252)]), ('h4', T(33, 279, 294)), ('ul', [T(33, 309)]), ('note', T(33, 338)),
         ('fig', [71, 362, 415, 577]), ('note', T(33, 585))],
    38: [('k', T(38, 79)), ('h2', T(38, 106, 178)), ('p', T(38, 240, 298)), ('p', T(38, 316, 355)), ('h3', T(38, 398, 425)), ('p', T(38, 455, 514))],
    39: [('cap', T(39, 63, 78)),
         ('rows', table(39, [(119, 148), (172, 187), (210, 238), (262, 277), (300, 316)], [(74, 235), (238, 440)])),
         ('h3', T(39, 360, 386)), ('p', T(39, 417, 494))],
    52: [('k', T(52, 79)), ('h2', T(52, 106, 178)), ('note', T(52, 250, 318)), ('p', T(52, 356, 451)), ('h3', T(52, 494)), ('p', T(52, 528, 606))],
    53: [('p', T(53, 64, 84)), ('cap', T(53, 114)),
         ('rows', [[T(53, 158, x1=200), T(53, 172, 187, x1=200)], [T(53, 211, x1=200), T(53, 225, 239, x1=200)],
                   [T(53, 158, x0=250), T(53, 172, 187, x0=250)], [T(53, 211, x0=250), T(53, 225, 239, x0=250)]]),
         ('p', T(53, 265, 304)), ('cap', T(53, 343)), ('p', T(53, 362)),
         ('rows', [[T(53, 388, 402, x1=150), T(53, 388, 402, x0=180)], [T(53, 426, 441, x1=150), T(53, 427, 456, x0=180)], [T(53, 480, 495, x1=150), T(53, 481, 496, x0=180)]]),
         ('note', T(53, 528))],
}

pages = {}
for a, b in SPREADS:
    for p in (a, b):
        assert p not in BANNED
        left = p % 2 == 0
        x0 = 24 if left else 29           # 바깥 여백만 덜어 내고 글 둘레는 남긴다
        clip = pymupdf.Rect(x0, 38, x0 + 446, 688)
        z = W_PX / clip.width
        pm = doc[p - 1].get_pixmap(matrix=pymupdf.Matrix(z, z), clip=clip)
        im = Image.open(io.BytesIO(pm.tobytes('png'))).convert('RGB')
        im.save(os.path.join(OUT, 'pages', f'{p}.webp'), quality=80, method=6)
        blocks = []
        for kind, v in P[p]:
            if kind == 'fig':
                f = doc[p - 1].get_pixmap(matrix=pymupdf.Matrix(3, 3), clip=pymupdf.Rect(*v))
                g = Image.open(io.BytesIO(f.tobytes('png'))).convert('RGB')
                g.save(os.path.join(OUT, 'pages', f'fig_{p}.webp'), quality=80, method=6)
                blocks.append({'t': 'fig', 'src': f'pages/fig_{p}.webp', 'w': g.width, 'h': g.height})
            else:
                blocks.append({'t': kind, 'v': v})
        pages[p] = {'w': im.width, 'h': im.height, 'blocks': blocks}

json.dump({'total': doc.page_count, 'spreads': SPREADS, 'pages': pages}, open(os.path.join(OUT, 'peek.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
toc = []
for level, title, page in doc.get_toc():
    title = title.replace('\u2060', '')
    if level == 1:
        toc.append({'title': title, 'page': page, 'chapters': []})
    else:
        toc[-1]['chapters'].append({'title': title, 'page': page})
json.dump(toc, open(os.path.join(OUT, 'toc.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
print('쪽', len(pages), '그림', {f: os.path.getsize(os.path.join(OUT, 'pages', f)) // 1024 for f in sorted(os.listdir(os.path.join(OUT, 'pages')))})
