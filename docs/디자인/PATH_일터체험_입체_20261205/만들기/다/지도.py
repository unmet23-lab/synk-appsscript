# -*- coding: utf-8 -*-
"""해외영업과 무역 방의 모니터 화면에 쓰는 지도 그림 둘을 만든다(2026-12-05 첫 화면 넷째 판 「무대」, 12-06 여섯째 굽기에서 새로 그림).

  python -X utf8 지도.py <나갈 폴더>

- screen-land.png  모니터 화면의 태평양 지도(L, 1024×640, 흰색이 땅). 태평양을 가운데 둔 메르카토르로 경도 95~290, 위도 -8~74를 담아
                   왼쪽에 동아시아와 일본, 오른쪽에 북아메리카(멕시코만, 플로리다, 허드슨만까지)가 선다.
- screen-ink.png   화면 위에 그려지는 것(R: 뱃길 선과 양 끝의 꽉 찬 항구 점, G: 선을 따라 0→1로 가는 자리값,
                   B: 뱃길 위에 얹힌 작은 컨테이너선 실루엣). 선은 부산에서 동해를 건너 일본 북쪽 해협 언저리를 지나
                   북태평양을 한 번 크게 돌아 LA로 가는 부드러운 한 호다(굽이 없는 3차 베지어).
12-06 다섯째 맹검 「모니터의 흰 선이 의미 없는 물결선」 뒤: 옛 화면(screen-map.png, screen-route.png, 경도 100~260 · 위도 -25~75
등장방형)은 땅과 바다의 밝기 차가 작고 일본이 없으며, 북태평양만 크게 담아 대륙 모양을 알아보기 어려웠다. 이제 땅이 밝고
(무대_방.py screen_mat), 대륙 모양이 알아보이게 넓게 담고, 선이 조금 굵고 한 호로 휜다. 옛 벽화(world-map.png)는 12-05 넷째 맹검 뒤로 쓰지 않는다.
점으로 찍은 지도는 쓰지 않는다(빽빽한 점 금지). 작은 섬은 흐려 없애고 큰 땅덩이만 둔다. 글자는 없다.
12-06 여섯째 맹검(「작은 의자 앞의 거대한 모니터 지도가 얼룩처럼 뭉개졌다」) 뒤 일곱째 굽기: 모니터를 27인치쯤(화면 2.0 × 1.15cm)으로
줄여 그림 비를 1.6에서 1.739(1024×589)로 맞추고, 담는 범위를 경도 114~252 · 위도 -13~55로 좁혔다. 왼쪽에 한반도와 일본,
위에 캄차카와 알래스카, 오른쪽에 북아메리카 서쪽 해안이 서고 가운데가 트인 바다다(위를 55도에서 잘라 베링 해 언저리의 땅이
바다를 둘러막아 보이지 않게 했다. 보르네오 · 뉴기니처럼 그림 끝에 걸리던 작은 섬은 뺐다). 흐림을 0.8도에서 0.35도로,
문턱 띠를 0.16에서 0.10으로 줄여 윤곽이 또렷하고, 뱃길은 그림 폭의 2.4%, 항구 점은 반지름 2.4%, 배는 폭 10%로 키웠다.
무대 폭 900px에서 화면이 105px 안팎이라 이 굵기에서도 선과 배가 2~3px 넘게 남는다(make_preview가 그 크기로 줄여 본다).
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# 손으로 줄인 대륙 윤곽(경도, 위도). 흐림과 문턱으로 다듬으므로 거칠어도 된다.
LAND = {
    'north-america': [(-168, 66), (-162, 70), (-150, 71), (-140, 70), (-128, 70), (-115, 68), (-100, 68), (-95, 72), (-85, 70), (-80, 64),
                      (-90, 58), (-94, 57), (-85, 55), (-80, 52), (-78, 58), (-72, 61), (-64, 60), (-60, 55), (-56, 52), (-60, 47), (-66, 44),
                      (-70, 42), (-74, 40), (-76, 35), (-81, 31), (-80, 26), (-82, 26), (-84, 30), (-89, 30), (-94, 29), (-97, 26), (-97, 22),
                      (-94, 18), (-90, 21), (-87, 21), (-88, 16), (-84, 15), (-83, 10), (-79, 9), (-78, 8), (-80, 7), (-84, 9), (-86, 12),
                      (-92, 14), (-96, 16), (-105, 20), (-110, 23), (-115, 30), (-117, 33), (-121, 35), (-124, 40), (-124, 46), (-125, 49),
                      (-130, 54), (-136, 58), (-142, 60), (-150, 60), (-158, 57), (-164, 55), (-158, 59), (-164, 62), (-166, 65)],
    'greenland': [(-73, 78), (-60, 82), (-35, 83), (-20, 81), (-18, 75), (-22, 70), (-30, 68), (-40, 65), (-43, 60), (-48, 61), (-52, 64),
                  (-54, 67), (-56, 72), (-66, 76)],
    'south-america': [(-80, 9), (-77, 8), (-72, 12), (-64, 10), (-60, 8), (-52, 5), (-50, 0), (-44, -2), (-35, -5), (-35, -9), (-39, -14),
                      (-40, -20), (-44, -23), (-48, -26), (-53, -34), (-58, -38), (-62, -39), (-65, -42), (-65, -47), (-69, -51), (-68, -55),
                      (-72, -54), (-75, -48), (-74, -40), (-72, -30), (-71, -18), (-76, -14), (-81, -6), (-80, -1), (-78, 2), (-79, 6)],
    'eurasia': [(-9, 43), (-9, 37), (-6, 36), (-2, 37), (0, 39), (3, 42), (6, 43), (9, 44), (12, 42), (16, 38), (18, 40), (14, 45), (19, 42),
                (22, 37), (26, 38), (28, 41), (36, 36), (35, 33), (34, 31), (35, 28), (38, 24), (42, 16), (44, 12.5), (50, 14), (55, 17),
                (59, 22), (56, 26.5), (52, 24), (49, 28), (48, 30), (52, 27.5), (57, 26), (62, 25), (66, 25), (68, 23), (70, 21), (73, 18),
                (73, 13), (77, 8), (80, 10), (80, 15), (82, 17), (87, 21), (90, 22), (92, 21), (94, 17), (98, 16), (98, 10), (100, 6),
                (103, 1.5), (104, 2), (102, 6), (101, 13), (104, 10), (106, 9), (109, 12), (108, 16), (106, 20), (108, 21), (112, 21),
                (117, 23), (120, 26), (122, 30), (121, 32), (120, 35), (122, 37), (119, 38), (118, 39), (121, 40), (122, 39), (125, 40),
                (127, 38), (126, 35), (129, 35), (129, 37), (130, 42), (135, 44), (140, 48), (141, 53), (137, 55), (140, 58), (148, 59),
                (155, 59), (156, 52), (160, 54), (163, 58), (160, 61), (170, 60), (178, 64), (180, 66), (180, 69), (170, 70), (160, 70),
                (150, 72), (140, 73), (130, 72), (120, 73), (113, 74), (110, 77), (100, 78), (95, 76), (88, 75), (80, 73), (75, 72),
                (70, 73), (67, 70), (60, 69), (55, 68), (45, 68), (42, 66), (40, 67), (35, 69), (28, 71), (22, 70), (15, 69), (12, 66),
                (8, 63), (5, 62), (6, 58), (8, 58), (10, 59), (12, 56), (10, 54), (9, 55), (8, 54), (5, 53), (4, 52), (2, 51), (-2, 49),
                (-5, 48), (-2, 47), (-1, 45), (-2, 43.5)],
    'britain': [(-5, 50), (1.5, 51), (0, 53), (-2, 56), (-3, 58.5), (-6, 58), (-5, 55), (-3, 54), (-4.5, 52)],
    'africa': [(-17, 21), (-16, 26), (-13, 28), (-10, 30), (-9, 33), (-6, 35.8), (0, 36), (10, 37), (11, 35), (10, 33), (15, 32), (20, 31),
               (25, 32), (30, 31), (32, 31), (34, 28), (33, 25), (35, 24), (37, 20), (39, 16), (42, 13), (43, 11.5), (51, 12), (49, 8),
               (46, 3), (43, -2), (40, -5), (39, -10), (40, -15), (36, -19), (35, -24), (33, -27), (30, -31), (26, -34), (20, -35),
               (18, -32), (15, -27), (12, -18), (13, -12), (9, -1), (9, 4), (6, 4.5), (3, 6), (-2, 5), (-8, 4.5), (-13, 8), (-15, 11),
               (-17, 15)],
    'madagascar': [(44, -25), (47, -25), (50, -15), (49, -12), (44, -17)],
    'borneo': [(109, 1), (111, -3), (116, -4), (118, 1), (119, 5), (117, 7), (114, 4)],
    'sumatra': [(95, 5.5), (98, 4), (104, -2), (106, -6), (102, -4), (97, 1)],
    'new-guinea': [(131, -1), (138, -2), (144, -4), (150, -10), (145, -9), (141, -9), (137, -5), (132, -4)],
    'australia': [(114, -22), (114, -34), (118, -35), (124, -34), (129, -32), (134, -33), (138, -35), (141, -38), (146, -39), (150, -37),
                  (153, -31), (153, -25), (146, -19), (143, -11), (141, -13), (136, -12), (130, -12), (126, -14), (122, -17)],
}
# 부산(129E 35N)에서 일본 남쪽을 돌아 태평양을 건너 LA(118W 34N = 242)까지. 북쪽으로 부드럽게 휘는 한 줄.
ROUTE = [(129.3, 34.6), (131.5, 32.4), (136, 31.6), (142, 33.5), (155, 39.5), (170, 44), (185, 45.5), (200, 44.5), (215, 41),
         (228, 37), (237, 34.6), (241.8, 33.8)]


def land_mask(lon0, lon1, lat0, lat1, W, H, blur_deg, ss=4):
    """경도 lon0~lon1 · 위도 lat0~lat1 그림에 땅을 그리고(경도 ±360도 되풀이), 흐린 뒤 문턱으로 둥근 가장자리를 만든다."""
    Ws, Hs = W * ss, H * ss
    im = Image.new('L', (Ws, Hs), 0); dr = ImageDraw.Draw(im)
    def px(lon, lat): return ((lon - lon0) / (lon1 - lon0) * Ws, (lat1 - lat) / (lat1 - lat0) * Hs)
    for pts in LAND.values():
        for sh in (-360, 0, 360):
            dr.polygon([px(lo + sh, la) for lo, la in pts], fill=255)
    im = im.resize((W, H), Image.LANCZOS)
    r = blur_deg / (lon1 - lon0) * W
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255.0
    t = np.clip((a - 0.42) / 0.16, 0.0, 1.0); t = t * t * (3 - 2 * t)          # 문턱 둘레만 부드럽게
    return Image.fromarray((t * 255 + 0.5).astype(np.uint8), 'L')


def catmull(pts, n=1600):
    P = np.array(pts, dtype=np.float64); P = np.vstack([P[0], P, P[-1]]); out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n // (len(P) - 3), endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2]); return np.array(out)


def route_image(lon0, lon1, lat0, lat1, W, H, width_frac=0.013, dot_frac=0.024):
    """R: 선과 두 끝점(꽉 찬 둥근 점)의 잉크(가장자리 부드럽게), G: 선을 따라 0→1 자리값(선 둘레 화소는 가장 가까운 선 위 점의 값)."""
    curve = catmull(ROUTE)
    xy = np.stack([(curve[:, 0] - lon0) / (lon1 - lon0) * W, (lat1 - curve[:, 1]) / (lat1 - lat0) * H], 1)
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]; prm = seg / seg[-1]
    # 자리값: 선 둘레 R 화소 안의 화소마다 가장 가까운 곡선 점의 값
    R = int(dot_frac * W) + 6
    best = np.full((H, W), 1e9, np.float32); val = np.zeros((H, W), np.float32)
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
    for (x, y), v in zip(xy, prm):
        cx, cy = int(round(x)), int(round(y))
        x0, x1, y0, y1 = max(0, cx - R), min(W, cx + R + 1), max(0, cy - R), min(H, cy + R + 1)
        if x0 >= x1 or y0 >= y1: continue
        d = (xx[(y0 - cy + R):(y1 - cy + R), (x0 - cx + R):(x1 - cx + R)] + cx - x) ** 2 + (yy[(y0 - cy + R):(y1 - cy + R), (x0 - cx + R):(x1 - cx + R)] + cy - y) ** 2
        sub = best[y0:y1, x0:x1]; m = d < sub
        sub[m] = d[m]; val[y0:y1, x0:x1][m] = v
    # 끝 점 둘레는 끝값으로(점이 한꺼번에 나타나게)
    for p, v in ((xy[0], 0.0), (xy[-1], 1.0)):
        r = dot_frac * W + 2
        gy_, gx_ = np.mgrid[0:H, 0:W]
        m = (gx_ - p[0]) ** 2 + (gy_ - p[1]) ** 2 < r * r
        val[m] = v
    # 잉크: 곡선까지의 거리로 그린 둥근 선(화소 하나 폭으로 부드러운 가장자리)과 두 끝의 꽉 찬 점
    d = np.sqrt(best); hw = width_frac * W / 2
    ink = np.clip(hw + 0.5 - d, 0.0, 1.0)
    gy, gx = np.mgrid[0:H, 0:W]
    for p in (xy[0], xy[-1]):
        ink = np.maximum(ink, np.clip(dot_frac * W + 0.5 - np.hypot(gx - p[0], gy - p[1]), 0.0, 1.0))
    ink = ink * 255
    rgb = np.zeros((H, W, 3), np.uint8)
    rgb[..., 0] = (ink + 0.5).clip(0, 255).astype(np.uint8); rgb[..., 1] = (val * 255 + 0.5).astype(np.uint8)
    return Image.fromarray(rgb, 'RGB')


# ───────────── 12-06 여섯째 굽기의 모니터 화면(태평양 가운데 메르카토르) ─────────────
# 일본(혼슈 · 시코쿠 · 규슈를 한 덩이로, 홋카이도). 손으로 줄인 윤곽이고 흐림과 문턱으로 다듬는다.
JAPAN = {
    'honshu': [(130.2, 31.2), (130.7, 31.0), (131.4, 31.4), (131.7, 32.6), (132.1, 33.2), (132.8, 32.8), (133.9, 33.3), (134.3, 33.25),
               (134.7, 34.0), (135.2, 33.9), (135.8, 33.45), (136.9, 34.3), (137.2, 34.6), (138.2, 34.6), (138.8, 34.7), (139.2, 35.0),
               (139.8, 34.9), (140.0, 35.3), (140.8, 35.7), (141.0, 37.0), (141.6, 38.3), (142.05, 39.5), (141.5, 40.5), (141.4, 41.3),
               (140.9, 41.1), (140.3, 41.1), (139.9, 40.6), (140.0, 39.5), (139.6, 38.5), (138.6, 37.6), (137.3, 36.9), (136.8, 37.2),
               (136.0, 35.9), (135.2, 35.7), (134.0, 35.5), (132.6, 35.4), (131.4, 34.6), (130.9, 34.0), (130.4, 33.9), (129.7, 33.4),
               (129.6, 32.8), (130.1, 32.1)],
    'hokkaido': [(140.0, 41.45), (140.9, 41.8), (141.2, 42.3), (142.2, 42.15), (143.3, 41.95), (144.4, 42.9), (145.8, 43.3), (145.2, 44.1),
                 (144.0, 44.15), (142.0, 45.5), (141.6, 45.2), (141.3, 43.7), (140.4, 43.3), (140.0, 42.6), (139.8, 42.1)],
}
SCREEN6 = {'lon0': 114.0, 'lon1': 252.0, 'lat0': -13.1, 'W': 1024, 'H': 589}  # 위 위도는 화면 비(1.739)로 정한다(약 55도). 12-06 일곱째 굽기
LAND_KEYS = ('eurasia', 'north-america')    # 일곱째 굽기부터 그리는 큰 땅덩이(일본은 JAPAN)
# 뱃길: 부산(129.1E 35.1N)에서 LA(118.4W 33.9N = 241.6)까지 (경도, 메르카토르 높이) 공간의 3차 베지어 한 호.
# 가운데 조절점 둘은 부산에서 북동으로 오르다 날짜 변경선 언저리(46도 안팎)에서 꼭대기를 지나 LA로 내려오게 둔다.
ROUTE6 = {'p0': (129.1, 35.1), 'c1': (162.0, 61.0), 'c2': (204.0, 53.0), 'p3': (241.6, 33.9)}   # c1 · c2의 둘째 값은 메르카토르 높이(도)
SHIP6 = (0.62, 104, 38)           # 컨테이너선 실루엣: 뱃길 위 자리(부산에서 LA까지 길이의 비), 폭과 높이 단위(화소). 뱃머리가 동쪽(LA)을 본다
# 옆에서 본 컨테이너선(폭 0~1, 높이 0~1 단위): 선체, 실은 컨테이너 한 덩이(뱃머리 쪽이 한 단 낮다), 고물의 선교. 한 색 실루엣이다
SHIP_PARTS = [
    [(0.0, 0.36), (0.025, 0.06), (0.07, 0.0), (0.86, 0.0), (0.94, 0.10), (1.0, 0.38), (0.0, 0.38)],
    [(0.24, 0.36), (0.80, 0.36), (0.80, 0.64), (0.24, 0.64)],
    [(0.80, 0.36), (0.88, 0.36), (0.88, 0.54), (0.80, 0.54)],
    [(0.08, 0.36), (0.19, 0.36), (0.19, 0.82), (0.08, 0.82)],
    [(0.05, 0.80), (0.22, 0.80), (0.22, 0.90), (0.05, 0.90)],
]


def merc(lat):
    return math.degrees(math.log(math.tan(math.radians(45.0 + lat / 2.0))))


def screen_frame(c=SCREEN6):
    """(경도, 위도) → 화면 그림 화소(x 오른쪽, y 아래쪽). 위 위도는 폭 대 높이 1.6에서 정한다."""
    W, H = c['W'], c['H']; y0 = merc(c['lat0']); y1 = y0 + (c['lon1'] - c['lon0']) * H / W
    def px(lon, lat): return ((lon - c['lon0']) / (c['lon1'] - c['lon0']) * W, (y1 - merc(lat)) / (y1 - y0) * H)
    return px, W, H


def screen_land(blur_deg=0.35, ss=4):
    """태평양 땅 그림(L). 대륙 윤곽과 일본을 그리고(경도 ±360도 되풀이), 흐린 뒤 문턱으로 둥근 가장자리를 만든다."""
    px, W, H = screen_frame(); Ws, Hs = W * ss, H * ss
    im = Image.new('L', (Ws, Hs), 0); dr = ImageDraw.Draw(im)
    for pts in [LAND[k] for k in LAND_KEYS] + list(JAPAN.values()):
        for sh in (-360, 0, 360):
            dr.polygon([(px(lo + sh, la)[0] * ss, px(lo + sh, la)[1] * ss) for lo, la in pts if -89 < la < 89], fill=255)
    im = im.resize((W, H), Image.LANCZOS)
    r = blur_deg / (SCREEN6['lon1'] - SCREEN6['lon0']) * W
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255.0
    t = np.clip((a - 0.45) / 0.10, 0.0, 1.0); t = t * t * (3 - 2 * t)
    return Image.fromarray((t * 255 + 0.5).astype(np.uint8), 'L')


def screen_ink(width_frac=0.024, dot_frac=0.024):
    """R: 뱃길 선(폭 width_frac × 그림 폭)과 양 끝의 꽉 찬 둥근 항구 점(반지름 dot_frac × 그림 폭), 가장자리는 화소 하나 폭으로 부드럽게.
    G: 선을 따라 0→1 자리값(선 둘레 화소는 가장 가까운 선 위 점의 값, 출발 점은 0, 도착 점과 배는 1).
    B: 컨테이너선 실루엣. 뱃길 위 SHIP6 자리에 선체 밑이 선 가운데에 얹히고 그 자리 선의 기울기만큼 기운다(선은 배 밑으로 지나간다).
    12-06 일곱째 굽기 미리보기: 배를 도착 쪽 뱃길 아래 바다에 따로 두니 뱃길과 상관없는 흰 점처럼 떠 보여 뱃길 위로 올렸다."""
    from scipy.spatial import cKDTree
    px, W, H = screen_frame()
    y0 = merc(SCREEN6['lat0']); y1 = y0 + (SCREEN6['lon1'] - SCREEN6['lon0']) * H / W
    def pxm(lon, my): return ((lon - SCREEN6['lon0']) / (SCREEN6['lon1'] - SCREEN6['lon0']) * W, (y1 - my) / (y1 - y0) * H)
    P = [np.array(px(*ROUTE6['p0'])), np.array(pxm(*ROUTE6['c1'])), np.array(pxm(*ROUTE6['c2'])), np.array(px(*ROUTE6['p3']))]
    t = np.linspace(0.0, 1.0, 4000)[:, None]
    curve = (1 - t) ** 3 * P[0] + 3 * (1 - t) ** 2 * t * P[1] + 3 * (1 - t) * t ** 2 * P[2] + t ** 3 * P[3]
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(curve, axis=0).T))]; prm = seg / seg[-1]
    gy, gx = np.mgrid[0:H, 0:W]; pts = np.stack([gx.ravel() + 0.5, gy.ravel() + 0.5], 1)
    dist, idx = cKDTree(curve).query(pts); dist = dist.reshape(H, W); val = prm[idx].reshape(H, W).astype(np.float32)
    hw = width_frac * W / 2; rd = dot_frac * W
    ink = np.clip(hw + 0.5 - dist, 0.0, 1.0)
    d0 = np.hypot(gx + 0.5 - curve[0][0], gy + 0.5 - curve[0][1]); d1 = np.hypot(gx + 0.5 - curve[-1][0], gy + 0.5 - curve[-1][1])
    for dd in (d0, d1): ink = np.maximum(ink, np.clip(rd + 0.5 - dd, 0.0, 1.0))
    val[d0 < rd + 2] = 0.0; val[d1 < rd + 2] = 1.0
    # 배: 뱃길 위 SHIP6 자리(길이 비)에 선체 밑 가운데를 두고 그 자리 선의 기울기만큼 돌려 4배로 그려 줄인다
    at, wpx, hpx = SHIP6; i0 = int(np.searchsorted(prm, at)); cx, cy = (float(v) for v in curve[i0]); ss = 4
    tx, ty = curve[min(i0 + 25, len(curve) - 1)] - curve[max(i0 - 25, 0)]; ang = math.atan2(float(ty), float(tx))
    ca, sa = math.cos(ang), math.sin(ang)
    def place(u, v):
        x, y = (u - 0.5) * wpx, -v * hpx          # 선체 밑 가운데가 원점이고 위가 -y
        return (cx + x * ca - y * sa) * ss, (cy + x * sa + y * ca) * ss
    sm = Image.new('L', (W * ss, H * ss), 0); dr = ImageDraw.Draw(sm)
    for part in SHIP_PARTS: dr.polygon([place(u, v) for u, v in part], fill=255)
    ship = np.asarray(sm.resize((W, H), Image.LANCZOS), dtype=np.float32) / 255.0
    near = np.minimum(d0, d1) < rd + 6
    if (ship[near] > 0.02).any(): raise SystemExit('배가 항구 점에 닿는다')
    val[ship > 0.0] = np.minimum(val[ship > 0.0], float(prm[i0]))
    rgb = np.zeros((H, W, 3), np.uint8)
    rgb[..., 0] = (ink * 255 + 0.5).astype(np.uint8); rgb[..., 1] = (val * 255 + 0.5).astype(np.uint8)
    rgb[..., 2] = (ship * 255 + 0.5).clip(0, 255).astype(np.uint8)
    info = {'start': [round(float(v), 1) for v in curve[0]], 'end': [round(float(v), 1) for v in curve[-1]], 'ship': [round(cx, 1), round(cy, 1)],
            'shipAt': at, 'shipTilt': round(math.degrees(ang), 1),
            'lineWidthPx': round(2 * hw, 1), 'dotRadiusPx': round(rd, 1)}
    # 선의 꼭대기 위도(메르카토르를 거꾸로)
    top = y1 - curve[:, 1].min() / H * (y1 - y0); info['apexLat'] = round(math.degrees(2 * math.atan(math.exp(math.radians(top)))) - 90, 1)
    return Image.fromarray(rgb, 'RGB'), info


def make_preview(land, ink, show=None):
    """화면에 나올 색(바다, 땅, 다 그은 뱃길과 배)으로 칠한 그림과, 무대 폭 900px에서의 화면 크기(105px)로 줄였다 키운 그림."""
    show = show or {'sea': '#13223A', 'land': '#DCCFAD', 'route': '#52D9C3', 'ship': '#F2F4F1'}
    def rgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    L = np.asarray(land, np.float32)[..., None] / 255.0; I = np.asarray(ink, np.float32) / 255.0
    c = rgb(show['sea']) * (1 - L) + rgb(show['land']) * L
    c = c * (1 - I[..., :1]) + rgb(show['route']) * I[..., :1]
    c = c * (1 - I[..., 2:3]) + rgb(show['ship']) * I[..., 2:3]
    full = Image.fromarray(c.clip(0, 255).astype(np.uint8), 'RGB')
    w = 105; h = round(w * full.height / full.width)
    small = full.resize((w, h), Image.LANCZOS).resize((w * 4, h * 4), Image.NEAREST)
    return full, small


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    os.makedirs(out, exist_ok=True)
    ink, info = screen_ink(); land = screen_land()
    land.save(os.path.join(out, 'screen-land.png'))
    ink.save(os.path.join(out, 'screen-ink.png'))
    full, small = make_preview(land, ink)
    full.save(os.path.join(out, '_화면.png')); small.save(os.path.join(out, '_화면_900px.png'))
    print('모니터 지도 둘 →', out, info, land.size)


if __name__ == '__main__':
    main()
