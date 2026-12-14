"""고해상도 굽기 — 고른 결 하나의 360도 그림을 조각마다 다시 그려 8K로 잇고, 캐릭터를 장면 빛에 맞춰 다시 얹는다(2026-12-13).

  python -I experiences/synk-park/tools/고해상도굽기.py 조각 <원본 360.png> <작업 폴더>
  python -I experiences/synk-park/tools/고해상도굽기.py 잇기 <작업 폴더>
  python -I experiences/synk-park/tools/고해상도굽기.py 원경 <작업 폴더>        (그다음 제미나이조각굽기.js <작업 폴더>/원경 …)
  python -I experiences/synk-park/tools/고해상도굽기.py 원경넣기 <작업 폴더> [--섞음폭 1.2]
  python -I experiences/synk-park/tools/고해상도굽기.py 캐릭터조각 <작업 폴더>
  python -I experiences/synk-park/tools/고해상도굽기.py 합치기 <작업 폴더> [--결 A] [--그림자 해|gpt] [--해방위 -120] [--해고도 48]
  python -I experiences/synk-park/tools/고해상도굽기.py 그림자 <작업 폴더> [--해방위 …] [--떠올림 2.8]   (합치기가 남긴 중간 자료로 그림자와 떠 있는 친구 높이만 다시)
  python -I experiences/synk-park/tools/고해상도굽기.py 상자 <작업 폴더> [--결 A] [--덧 1.5]
  python -I experiences/synk-park/tools/고해상도굽기.py 설명그림 <360 그림> [--위 24.3] [--아래 -42] [--출력 experiences/synk-park/assets/brief]
  python -I experiences/synk-park/tools/고해상도굽기.py 얼굴 <360 그림> [--결 A] [--크기 96]
  python -I experiences/synk-park/tools/고해상도굽기.py 구역그림 <360 그림> [--출력 experiences/synk-park/assets/brief]

왜 이렇게 하나
  GPT 이미지 2.6(마스코트 정본 굽기)은 한 장에 157만 화소라 2:1 파노라마가 1774×887에 그친다. 1440 화면에서 앞을 보면 원본
  한 점이 세 배 가까이 늘어나 흐리다. 업스케일 Space는 먼 도시와 나무를 유화처럼 뭉개고 솔리오의 도트 눈을 덩어리로 만들었다(12-12).
  그래서 배경은 일반 사진 담당인 Gemini 나노바나나 3(한 장 2720×1530)에게 「같은 장면을 선명하게 다시 찍어 달라」고 조각마다
  맡기고, 돌아온 조각을 원래 그림에 맞춰 펴서 8192×4096으로 잇는다. 캐릭터는 마스코트 담당인 GPT 이미지로 따로 다시 굽는다.

단계
  조각       원본을 세로 9:16 조각 여덟 장(가로 시야 60도, 45도마다, 눈높이를 봄 — 위아래 약 45도까지)과 발밑 정사각 한 장(시야 110도)으로
             잘라 「조각/」에 쓴다. 위 45도 너머 하늘은 원본을 키운 그림으로 둔다.
             앞쪽 세 조각의 지시문은 캐릭터와 그 그림자를 지워 빈 광장을 받게 한다(옛 캐릭터가 새 캐릭터 둘레로 비치지 않게).
  잇기       「받음/<조각>.png」(Gemini 원본)를 원래 조각에 맞춘다. 전체 어긋남은 SIFT 호모그래피, 남은 작은 어긋남은 DIS 흐름을
             크게 다듬어 바로잡고, 색과 밝기는 원본의 큰 덩어리(약 3도)에 맞춘다. 8192×4096 위에 펴서, 화소마다 그 점이
             가장 안쪽에 오는 조각을 고르고(가장자리와 오른쪽 아래 워터마크 자리는 쓰지 않는다) 여러 띠로 섞는다(띠가 거칠수록 넓게).
             조각이 못 덮은 곳(맨 위 하늘)은 원본을 키운 그림으로 채운다. → 「판/빈광장_8k.png」
  원경       남산 아래 빌딩 숲은 60도 조각에서 1도가 45화소뿐이라 층과 창이 녹은 세로 줄로 남았다(12-13 카본 맹검 K48 여섯 판).
             빈 광장 판에서 정면 가로 34도를 16:9로 떠 「원경/」에 조각 굽기 꼴로 쓴다(1도 80화소). 굽기는 제미나이조각굽기.js.
  원경넣기   받은 원경을 맞추기 · 색맞추기로 원경 조각에 맞추고, 판 밀도로 줄여 빌딩 자리(원경자리)에만 둘레 1.2도로 섞는다.
             옛 판은 「판/빈광장_8k_원경전.png」로 남기고 늘 그 판에서 다시 시작한다. → 「원경/견줘보기.jpg」
  캐릭터조각 빈 광장에서 캐릭터 자리 세 곳을 3:2(가로 시야 64도)로 잘라 「캐릭터/P?_빈.png」, 옛 그림의 같은 자리를
             「캐릭터/P?_자리.png」로 쓰고 GPT 지시문 「캐릭터/P?.txt」를 쓴다. 굽기는 tools/그림굽기.js로 한다(아래 README).
  합치기     「캐릭터/판/P?_*.png」(GPT)를 빈 조각에 맞추고, 색을 빈 조각의 배경에 맞추고, AI 누끼로 캐릭터 모양을 떠서
             맡은 캐릭터 자리 안만 빈 광장에 얹는다. 떠 있는 솔리오는 떠올림(기본 2.8도)만큼 올려 얹는다. 그림자는 「해」(기본)면 친구마다 높이별 둥근 단면을 해 반대쪽으로 밀어 바닥에 그려
             합치고(아래 4-1절), 「gpt」면 옛 방식대로 GPT 그림과 빈 조각의 밝기 비를 옮긴다. 같은 자리를 다시 합치면 떠 둔 누끼를 다시 쓴다.
             「최종/합치기중간.npz」를 남겨 「그림자」 단계가 그림자만 다시 입힐 수 있다.
             → 「최종/<결>_8k.png」, 「최종/<결>_2k.png」(깊이용), 캐릭터마다 경위도 상자(looks.mjs에 옮긴다)
  상자       「최종/캐릭터상자.json」의 캐릭터 상자를 누르기 쉽게 둘레로 넓혀(기본 1.5도) src/looks.mjs의 그 결 chars에 옮긴다.
             넓힌 상자는 이웃 캐릭터와의 자르는선에서 멈춘다(누르기 판정은 앞 순서 캐릭터가 먼저 잡는다).
  얼굴       looks.mjs의 그 결 chars(넓히기 전 상자로 되돌려)에서 친구마다 머리를 담은 정사각 얼굴 그림을 떠
             assets/looks/<결>/friends/<id>.webp로 쓴다. 폰에서 화면 밖 친구를 짚는 판(park.mjs updatePeeks)이 쓴다.
             넓히기 전 상자로 몽글|솔리오, 유주|비토 빈틈의 가운데 경도를 재어 portrait(폰 세로 화면 첫 틀)로 적는다.
  설명그림   다 된 360도 그림에서 공원 계획 쪽 첫 화면 그림을 메르카토르 투영(가로 160도, 위 24.3도 ~ 아래 -42도)으로 뽑는다.
             세로선이 곧고, 둥근 것은 둥글게 남는다(원통 원근은 눈높이 아래를 세로로 늘렸다). 폰은 가운데 3:2만 보이니 다섯 친구가 가운데 120도 안에 든다.
             위끝은 대문 들보 바로 아래, 아래끝은 친구들 발끝보다 6도쯤 아래다. → park-A.webp(가로 2400, 높이는 위아래 끝에서), park-A-1200.webp
  구역그림   공원 계획 쪽 첫 화면의 네 구역 카드 그림(12-14 새 대표 홈 첫 판의 세로 카드 1040×1604와 같은 비율, 1040×1600)을
             무대, 일터, 한강은 구역 방향의 원근 조각으로, 마을은 친구 셋이 잘리지 않게 등장방형을 그대로 잘라 뜬다.
             눈길은 아래 구역눈길. → land-<구역>.webp, land-<구역>-520.webp

좌표
  경도는 정면 0도에서 오른쪽이 +, 위도는 눈높이 0도에서 위가 +(looks.mjs와 같다). 등장방형 x = (경도/360 + 0.5)·W.
"""
import argparse
import glob
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

뿌리 = Path(__file__).resolve().parents[3]
판크기 = (8192, 4096)
참고폴더 = 뿌리 / 'docs' / '캐릭터' / '오리지널5종_화보_20261208'

# 옛 그림(A360_볕드는공원_213013_1)에서 잰 캐릭터 자리 — looks.mjs의 상자 [왼 경도, 오른 경도, 아래 위도, 위 위도]
옛자리 = {
    'mongle': [-58, -35, -36, -10], 'solio': [-35, -11, -36, -7], 'noya': [-13, 10, -37, 0],
    'yuzu': [13, 33, -37, -3], 'bito': [34, 56, -38, -6],
}
캐릭터글 = {
    'mongle': 'MONGLE: coral wool-felt bell shape, two glossy black bead eyes, wavy hem with cream hand stitches. No mouth, no nose, no arms, no legs.',
    'solio': 'SOLIO: a perfect matte satin-black sphere floating in the air, two small eyes made of warm white LED dots. No mouth, no limbs.',
    'noya': 'NOYA: slender seated cat spirit in midnight-indigo short velvet, half-closed amber glass eyes, tail curled around the body with a cream tip. No mouth drawn.',
    'yuzu': 'YUZU: a small spirit fully covered by a yellow chunky ribbed cashmere knit hood-cape; inside the dark hood, two warm honey-gold crescent eyes glow. No face, no mouth.',
    'bito': 'BITO: small astronaut in matte steel-blue suit, black visor showing two ice-blue rectangular screen eyes, coral capsule backpack, black boots and gloves.',
}
# 캐릭터 조각: 가운데 경도, 맡은 캐릭터(이 조각에서 떠 오는 것), 참고로 함께 보낼 캐릭터(가장자리에 걸치는 것 포함, 그림은 다섯 장까지)
캐릭터조각들 = [
    {'id': 'P1', 'yaw': -36, '맡음': ['mongle', 'solio'], '참고': ['mongle', 'solio', 'noya']},
    {'id': 'P2', 'yaw': 11, '맡음': ['noya', 'yuzu'], '참고': ['noya', 'yuzu', 'solio']},
    {'id': 'P3', 'yaw': 45, '맡음': ['bito'], '참고': ['bito', 'yuzu']},
]
캐릭터조각틀 = {'크기': [1536, 1024], '시야': 64.0, 'pitch': -19.0}

조각지시문 = """Image 1 is a soft, low-resolution crop of a 360-degree photograph of a sunny park plaza in Seoul. Recreate this exact view as a sharp, high-resolution real photograph.

Keep the camera position, framing, lens perspective and horizon exactly as they are. Keep every building, roof, gate, tree, railing, bench, paving joint, shadow, the river and the sky in the same place, size, shape and colour. Only add the fine natural detail a real full-frame camera would capture: wood grain, plaster and limestone texture, roof tiles, leaves, the distant city skyline.

Do not add, remove, move or restyle anything. No people, no text, no letters, no signs, no logos, no watermark, no border, no vignette. Same warm late-morning sunlight and soft shadows. Output the whole frame edge to edge."""
지우기글 = """

Also remove the small character figures standing on the paving (a coral felt shape, a black sphere, a dark blue cat, a yellow knitted figure and a small blue astronaut, whichever are in the frame) together with their shadows, and fill those spots with the same stone paving and whatever would be visible behind them, continuing the existing lines naturally."""
발밑지우기글 = """

Also remove any parts of the small character figures cut off at the edges of the frame (a coral felt shape, a black sphere, a dark blue cat, a yellow knitted figure, a small blue astronaut) together with their shadows, and continue the same stone paving there."""
발밑지시문 = """Image 1 is a soft, low-resolution view looking straight down at the stone paving of a sunny park plaza (a crop of a 360-degree photograph). Recreate this exact view as a sharp, high-resolution photograph of the same paving.

Keep every joint line, stone, colour and shadow exactly in place; only add the fine natural texture of the stone. Do not add, remove or move anything. No people, no text, no watermark, no border, no vignette. Output the whole frame edge to edge."""
# 원경: 대문 너머 남산 아래 빌딩 숲. 60도 조각으로는 빌딩이 작아 회색 세로 줄처럼 뭉개졌다(12-13 카본 맹검 K48, 6판 이어짐).
# 가로 36도만 잘라 세 배 넘게 키워 맡기고, 받은 것을 판 밀도로 줄여 빌딩 자리에만 섞는다
원경지시문 = """Image 1 is a soft, upscaled crop of a 360-degree photograph of a sunny park in Seoul: Namsan mountain with N Seoul Tower, and the city's high-rise buildings at the foot of the mountain, seen between trees and hanok roofs. Recreate this exact view as a sharp, high-resolution real photograph taken with a long lens.

Keep the camera position, framing, perspective and horizon exactly as they are. Keep the mountain ridge, the tower, the antenna, every tree, roof and building in the same place, size, outline and colour.

The distant apartment and office towers at the foot of the mountain must read as real buildings seen through light haze: straight vertical edges, distinct floors, window grids and balconies, flat rooftops with a few rooftop details. Never melted, smeared, striped or painted-looking. Add only the fine natural detail a real camera would capture: leaves, roof tiles, the forest texture on the mountain.

Do not add, remove, move or restyle anything. No people, no text, no letters, no signs, no logos, no watermark, no border, no vignette. Same warm late-morning sunlight. Output the whole frame edge to edge."""


# ── 좌표 ──
def 축(yaw, pitch):
    ψ, θ = math.radians(yaw), math.radians(pitch)
    f = np.array([math.cos(θ) * math.sin(ψ), math.sin(θ), math.cos(θ) * math.cos(ψ)])
    r = np.array([math.cos(ψ), 0.0, -math.sin(ψ)])
    u = np.cross(f, r)
    return r, u, f


def 초점(조각):
    return (조각['크기'][0] / 2) / math.tan(math.radians(조각['시야']) / 2)


def 원근경위(조각):
    """조각 화소마다 (경도, 위도) 도 — H×W 두 장."""
    W, H = 조각['크기']
    fpx = 초점(조각)
    r, u, f = 축(조각['yaw'], 조각['pitch'])
    X, Y = np.meshgrid((np.arange(W) + 0.5 - W / 2) / fpx, -(np.arange(H) + 0.5 - H / 2) / fpx)
    d = X[..., None] * r + Y[..., None] * u + f
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    return np.degrees(np.arctan2(d[..., 0], d[..., 2])), np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1)))


def 원근뽑기(eq, 조각, 보간=cv2.INTER_LANCZOS4):
    """등장방형 그림에서 원근 조각을 뽑는다(경도는 감아 이음)."""
    He, We = eq.shape[:2]
    lon, lat = 원근경위(조각)
    P = 8
    덧 = np.concatenate([eq[:, -P:], eq, eq[:, :P]], axis=1)
    mx = ((lon / 360 + 0.5) * We - 0.5 + P).astype(np.float32)
    my = ((0.5 - lat / 180) * He - 0.5).astype(np.float32)
    return cv2.remap(덧, mx, my, 보간, borderMode=cv2.BORDER_REPLICATE)


def 조각좌표(조각, lon, lat):
    """경위도(도) → 조각 화소 (u, v)와 정규 좌표(xn, yn ∈ [-1, 1])와 앞쪽 여부."""
    r, u, f = 축(조각['yaw'], 조각['pitch'])
    lo, la = np.radians(lon), np.radians(lat)
    d = np.stack([np.cos(la) * np.sin(lo), np.sin(la), np.cos(la) * np.cos(lo)], -1)
    X, Y, Z = d @ r, d @ u, d @ f
    앞 = Z > 1e-6
    Zs = np.where(앞, Z, 1.0)
    W, H = 조각['크기']
    fpx = 초점(조각)
    uu = X / Zs * fpx + W / 2 - 0.5
    vv = -Y / Zs * fpx + H / 2 - 0.5
    xn = (uu + 0.5 - W / 2) / (W / 2)
    yn = (vv + 0.5 - H / 2) / (H / 2)
    return uu, vv, xn, yn, 앞


def 발자국(조각, We, He, 거침=16):
    """조각이 덮는 등장방형 범위 — (y0, y1, x0, x1), x는 감기 전 값(0 밖일 수 있다)."""
    ys = np.arange(0, He, 거침) + 거침 / 2
    xs = np.arange(0, We, 거침) + 거침 / 2
    lat = (0.5 - ys / He) * 180
    dlon = (xs / We - 0.5) * 360  # 조각 가운데 기준 상대 경도
    LON, LAT = np.meshgrid(dlon + 조각['yaw'], lat)
    _, _, xn, yn, 앞 = 조각좌표(조각, LON, LAT)
    덮음 = 앞 & (np.abs(xn) <= 1.02) & (np.abs(yn) <= 1.02)
    if not 덮음.any():
        return None
    행 = np.where(덮음.any(1))[0]
    열 = np.where(덮음.any(0))[0]
    cx = (조각['yaw'] / 360 + 0.5) * We
    y0 = max(0, int(ys[행[0]] - 거침 * 1.5)); y1 = min(He, int(ys[행[-1]] + 거침 * 1.5))
    x0 = int(cx + dlon[열[0]] / 360 * We - 거침 * 1.5); x1 = int(cx + dlon[열[-1]] / 360 * We + 거침 * 1.5)
    if x1 - x0 >= We:
        x0, x1 = int(cx - We / 2), int(cx - We / 2) + We
    return y0, y1, x0, x1


def 블록경위(y0, y1, x0, x1, We, He):
    ys = np.arange(y0, y1) + 0.5
    xs = np.arange(x0, x1) + 0.5
    LON, LAT = np.meshgrid((xs / We - 0.5) * 360, (0.5 - ys / He) * 180)
    LON = (LON + 180) % 360 - 180
    return LON, LAT


def 그림읽기(p):
    return np.array(Image.open(p).convert('RGB'))


def 그림쓰기(p, a, **kw):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(p, **kw)


def 키운원본(원본):
    return cv2.resize(그림읽기(원본), 판크기, interpolation=cv2.INTER_LANCZOS4)


# ── 1. 조각 ──
def 계획만들기():
    조각들 = []
    for k in range(8):
        yaw = -180 + 45 * k
        조각들.append({'id': f'r{k}', 'yaw': float(yaw), 'pitch': 0.0, '시야': 60.0, '비율': '9:16', '크기': [1530, 2720],
                     '지우기': yaw in (-45, 0, 45)})
    조각들.append({'id': 'n', 'yaw': 0.0, 'pitch': -90.0, '시야': 110.0, '비율': '1:1', '크기': [2048, 2048], '지우기': True})
    return 조각들


def 단계_조각(a):
    작업 = Path(a.작업); (작업 / '조각').mkdir(parents=True, exist_ok=True)
    원본 = 그림읽기(a.원본)
    조각들 = 계획만들기()
    for 조각 in 조각들:
        그림 = 원근뽑기(원본, 조각)
        그림쓰기(작업 / '조각' / f"{조각['id']}.jpg", 그림, quality=93)
        if 조각['id'] == 'n':
            글 = 발밑지시문 + (발밑지우기글 if 조각['지우기'] else '')
        else:
            글 = 조각지시문 + (지우기글 if 조각['지우기'] else '')
        (작업 / '조각' / f"{조각['id']}.txt").write_text(글, encoding='utf-8')
    (작업 / '계획.json').write_text(json.dumps({'원본': str(Path(a.원본).resolve()), '판': list(판크기), '조각': 조각들},
                                              ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'조각': [c['id'] for c in 조각들], '폴더': str(작업 / '조각')}, ensure_ascii=False))


# ── 2. 잇기 ──
def 회색(a):
    return cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY)


def 옛자리가림(조각, 크기, 왼=4.0, 오른=12.0, 아래=8.0, 위=4.0):
    """조각 화소 가운데 옛 캐릭터와 그 그림자 자리(해가 왼쪽이라 그림자는 오른쪽 · 앞으로 진다)에 드는 곳 — True가 가림.
    지운 조각의 색을 옛 그림에 맞출 때 이 자리를 빼야 옛 그림자가 빈 광장에 유령처럼 남지 않는다."""
    lon, lat = 원근경위({**조각, '크기': 크기})
    m = np.zeros(lon.shape, bool)
    for l0, l1, b0, b1 in 옛자리.values():
        m |= (lon >= l0 - 왼) & (lon <= l1 + 오른) & (lat >= b0 - 아래) & (lat <= b1 + 위)
    return m


def 맞추기(ai, 기준, 가림, 기록):
    """ai(받은 조각)를 기준(원본에서 뽑은 같은 조각)에 맞춘다 — 호모그래피 뒤 작은 흐름. 가림(True)은 짝짓기와 흐름에서 뺀다."""
    H, W = 기준.shape[:2]
    s = min(1.0, 720 / max(W, H))  # 긴 변 720 안팎에서 짝을 찾는다(조각 2720 → 0.26, 캐릭터 조각 1536 → 0.47)
    작게 = lambda x: cv2.resize(x, (round(W * s), round(H * s)), interpolation=cv2.INTER_AREA)
    g기준 = 회색(작게(기준)); gai = 회색(작게(ai))
    gai흐림 = cv2.GaussianBlur(gai, (0, 0), 1.2)
    sift = cv2.SIFT_create(nfeatures=6000)
    m기준 = (~cv2.resize(가림.astype(np.uint8), g기준.shape[::-1], interpolation=cv2.INTER_NEAREST).astype(bool)).astype(np.uint8) * 255
    k1, d1 = sift.detectAndCompute(g기준, m기준)
    k2, d2 = sift.detectAndCompute(gai흐림, None)
    Hm = np.eye(3)
    짝수 = 0
    if d1 is not None and d2 is not None and len(k1) > 20 and len(k2) > 20:
        짝 = cv2.BFMatcher(cv2.NORM_L2).knnMatch(d1, d2, k=2)
        좋음 = [m for m, n in (p for p in 짝 if len(p) == 2) if m.distance < 0.75 * n.distance]
        if len(좋음) >= 30:
            p1 = np.float32([k1[m.queryIdx].pt for m in 좋음]); p2 = np.float32([k2[m.trainIdx].pt for m in 좋음])
            h, inl = cv2.findHomography(p2, p1, cv2.RANSAC, 2.0)
            if h is not None and inl is not None and inl.sum() >= 25:
                S = np.diag([s, s, 1.0]); Si = np.diag([1 / s, 1 / s, 1.0])
                Hm = Si @ h @ S
                짝수 = int(inl.sum())
    기록['호모그래피짝'] = 짝수
    기록['호모그래피'] = np.round(Hm, 5).tolist()
    ai1 = cv2.warpPerspective(ai, Hm, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    # 작은 흐름 — 기준은 흐리니 ai도 비슷하게 흐린 판으로 견준다
    g1 = cv2.GaussianBlur(회색(작게(ai1)), (0, 0), 1.2)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    흐름 = dis.calc(g기준, g1, None)  # 기준(x) ≈ ai1(x + 흐름)
    무게 = (m기준 > 0).astype(np.float32)
    무게 *= (np.abs(cv2.Laplacian(g기준, cv2.CV_32F)) > 1.5).astype(np.float32) * 0.9 + 0.1  # 무늬 없는 곳(하늘)은 덜 믿는다
    σ = 10
    분모 = cv2.GaussianBlur(무게, (0, 0), σ) + 1e-4
    for c in range(2):
        흐름[..., c] = cv2.GaussianBlur(흐름[..., c] * 무게, (0, 0), σ) / 분모
    한도 = 40.0 * s  # 원래 크기로 40화소까지만 옮긴다
    크기 = np.linalg.norm(흐름, axis=-1, keepdims=True)
    흐름 *= np.minimum(1.0, 한도 / np.maximum(크기, 1e-6))
    기록['흐름중앙값'] = round(float(np.median(np.linalg.norm(흐름, axis=-1)) / s), 2)
    큰흐름 = cv2.resize(흐름, (W, H), interpolation=cv2.INTER_LINEAR) / s
    gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    return cv2.remap(ai1, gx + 큰흐름[..., 0], gy + 큰흐름[..., 1], cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)


def 색맞추기(ai, 기준, 가림, 기록):
    """밝기와 색을 기준에 맞춘다. 조각 전체에 걸친 매끈한 2차 곡면(로그 비, 색마다 여섯 계수)으로만 맞춘다.
    12-13 첫 판은 약 3도 덩어리마다 비를 쟀더니, 지운 캐릭터 둘레에서 옛 캐릭터 색이 비에 섞여 대문 앞 바닥에 분홍 띠가 생겼다.
    조각 사이의 남은 밝기 차는 띠섞기가 넓은 띠로 푼다."""
    H, W = 기준.shape[:2]
    s = 0.125
    크기 = (round(W * s), round(H * s))
    작게 = lambda x: cv2.resize(x.astype(np.float32), 크기, interpolation=cv2.INTER_AREA)
    m = 작게((~가림).astype(np.float32)) > 0.99
    b = cv2.GaussianBlur(작게(기준), (0, 0), 3)
    g = cv2.GaussianBlur(작게(ai), (0, 0), 3)
    r = np.log((b + 4) / (g + 4))
    h, w = r.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xx = xx / max(1, w - 1) * 2 - 1
    yy = yy / max(1, h - 1) * 2 - 1
    A = np.stack([np.ones_like(xx), xx, yy, xx * xx, xx * yy, yy * yy], -1).reshape(-1, 6)
    rr = r.reshape(-1, 3)
    ok = m.reshape(-1) & (np.abs(rr).max(-1) < 0.35)
    배 = np.zeros_like(r)
    if ok.sum() > 200:
        for c in range(3):
            계수, *_ = np.linalg.lstsq(A[ok], rr[ok, c], rcond=None)
            배[..., c] = (A @ 계수).reshape(h, w)
    배 = np.exp(np.clip(배, -0.3, 0.3)).astype(np.float32)
    기록['색배_중앙값'] = [round(float(v), 3) for v in np.median(배.reshape(-1, 3), 0)]
    기록['색배_범위'] = [round(float(배.min()), 3), round(float(배.max()), 3)]
    return np.clip(ai.astype(np.float32) * cv2.resize(배, (W, H), interpolation=cv2.INTER_CUBIC), 0, 255)


def 라플라스(a, 단계):
    g = [a]
    for _ in range(단계):
        g.append(cv2.pyrDown(g[-1]))
    L = []
    for i in range(단계):
        up = cv2.pyrUp(g[i + 1], dstsize=(g[i].shape[1], g[i].shape[0]))
        L.append(g[i] - up)
    L.append(g[-1])
    return L


def 가우스(a, 단계):
    g = [a]
    for _ in range(단계):
        g.append(cv2.pyrDown(g[-1]))
    return g


def 띠섞기(바탕, 원천들, 단계=7, 덧폭=512):
    """여러 띠 섞기(경도는 감아 이음). 바탕: 판 전체 그림. 원천: (블록 그림, 블록 마스크(0/1), y0, x0) — x0은 감기 전 값."""
    He, We = 바탕.shape[:2]
    def 펴기(판):  # 양옆에 감아 붙인 판
        return np.concatenate([판[:, -덧폭:], 판, 판[:, :덧폭]], axis=1)
    바탕f = 펴기(바탕.astype(np.float32))
    분자 = None; 분모 = None
    합마스크 = np.zeros((He, We + 2 * 덧폭), np.float32)
    목록 = []
    for 그림, 마스크, y0, x0 in 원천들:
        목록.append((그림.astype(np.float32), 마스크.astype(np.float32), y0, x0))
    # 바탕 마스크 = 어떤 원천도 고르지 않은 곳
    for 그림, 마스크, y0, x0 in 목록:
        for 옮김 in (-We, 0, We):
            xa = x0 + 옮김 + 덧폭
            xb = xa + 마스크.shape[1]
            ca, cb = max(0, xa), min(We + 2 * 덧폭, xb)
            if ca >= cb:
                continue
            합마스크[y0:y0 + 마스크.shape[0], ca:cb] += 마스크[:, ca - xa:cb - xa]
    바탕마스크 = (합마스크 <= 0).astype(np.float32)
    전체 = [(None, 바탕마스크, 0, 0)] + 목록
    for 그림, 마스크, y0, x0 in 전체:
        if 그림 is None:
            판그림, 판마스크 = 바탕f, 바탕마스크
        else:
            # 블록 바깥은 바탕 그대로 — 블록 안의 무효 자리(조각 밖 · 워터마크)는 부르는 쪽이 이미 바탕으로 채웠다
            판그림 = 바탕f.copy(); 판마스크 = np.zeros_like(합마스크)
            for 옮김 in (-We, 0, We):
                xa = x0 + 옮김 + 덧폭
                xb = xa + 마스크.shape[1]
                ca, cb = max(0, xa), min(We + 2 * 덧폭, xb)
                if ca >= cb:
                    continue
                판그림[y0:y0 + 그림.shape[0], ca:cb] = 그림[:, ca - xa:cb - xa]
                판마스크[y0:y0 + 마스크.shape[0], ca:cb] = np.maximum(판마스크[y0:y0 + 마스크.shape[0], ca:cb], 마스크[:, ca - xa:cb - xa])
        L = 라플라스(판그림, 단계)
        G = 가우스(판마스크, 단계)
        if 분자 is None:
            분자 = [l * g[..., None] for l, g in zip(L, G)]
            분모 = [g.copy() for g in G]
        else:
            for i in range(단계 + 1):
                분자[i] += L[i] * G[i][..., None]
                분모[i] += G[i]
        del L, G, 판그림
    섞음 = [n / np.maximum(d, 1e-6)[..., None] for n, d in zip(분자, 분모)]
    결과 = 섞음[-1]
    for i in range(단계 - 1, -1, -1):
        결과 = cv2.pyrUp(결과, dstsize=(섞음[i].shape[1], 섞음[i].shape[0])) + 섞음[i]
    return np.clip(결과[:, 덧폭:덧폭 + We], 0, 255)


def 단계_잇기(a):
    작업 = Path(a.작업)
    계획 = json.loads((작업 / '계획.json').read_text(encoding='utf-8'))
    원본 = 그림읽기(계획['원본'])
    We, He = 판크기
    바탕 = 키운원본(계획['원본'])
    점수판 = np.full((He, We), -1.0, np.float32)
    고른 = np.full((He, We), -1, np.int16)
    조각자료 = []
    기록들 = {}
    for i, 조각 in enumerate(계획['조각']):
        # 받음 폴더에는 대화 주소(<id>.conv.txt)와 지울 자리(<id>.뺌.json)도 있다 — 그림만 집는다
        받음 = sorted(p for p in glob.glob(str(작업 / '받음' / f"{조각['id']}.*")) if p.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')))
        if not 받음:
            print(f"  {조각['id']}: 받은 그림 없음 — 원본으로 둔다")
            continue
        ai = 그림읽기(받음[0])
        W, H = 조각['크기']
        기록 = {'받은크기': list(ai.shape[1::-1])}
        if ai.shape[1::-1] != (W, H):
            ai = cv2.resize(ai, (W, H), interpolation=cv2.INTER_LANCZOS4)
        # Gemini가 지시와 달리 더한 것(12-13 r4: 길 끝의 흰 차)은 <id>.뺌.json의 상자([x0, y0, x1, y1], 받은 그림 화소)를 둘레로 메운다
        뺌파일 = 작업 / '받음' / f"{조각['id']}.뺌.json"
        if 뺌파일.exists():
            m = np.zeros((H, W), np.uint8)
            for x0_, y0_, x1_, y1_ in json.loads(뺌파일.read_text(encoding='utf-8')):
                m[max(0, y0_):y1_, max(0, x0_):x1_] = 255
            ai = cv2.cvtColor(cv2.inpaint(cv2.cvtColor(ai, cv2.COLOR_RGB2BGR), m, 9, cv2.INPAINT_TELEA), cv2.COLOR_BGR2RGB)
            기록['뺌'] = int((m > 0).sum())
        기준 = 원근뽑기(원본, 조각)
        가림 = 옛자리가림(조각, (W, H)) if 조각['지우기'] else np.zeros((H, W), bool)
        # 원본 360 그림은 등 뒤(경도 ±180도)에서 끊겨 있다(12-13 나뭇가지 · 버팀목 · 화단 턱이 어긋남). 그 둘레 2.5도는 맞출 기준이
        # 못 되니 짝짓기, 흐름, 색 맞추기에서 뺀다 — 이음을 이어 그려 받은 조각이 원본의 끊김에 다시 끌려가지 않게
        경도_, _ = 원근경위(조각)
        가림 = 가림 | (np.abs((경도_ + 180) % 360 - 180) > 177.5)
        맞춤 = 맞추기(ai, 기준, 가림, 기록)
        맞춤 = 색맞추기(맞춤, 기준, 가림, 기록)
        기록들[조각['id']] = 기록
        print(f"  {조각['id']}: {json.dumps(기록, ensure_ascii=False)[:200]}")
        그림쓰기(작업 / '맞춤' / f"{조각['id']}.jpg", 맞춤, quality=92)
        범위 = 발자국(조각, We, He)
        y0, y1, x0, x1 = 범위
        LON, LAT = 블록경위(y0, y1, x0, x1, We, He)
        uu, vv, xn, yn, 앞 = 조각좌표(조각, LON, LAT)
        점수 = np.where(앞, 1 - np.maximum(np.abs(xn), np.abs(yn)), -1).astype(np.float32)
        # 워터마크(오른쪽 아래 구석)와 가장자리 띠는 쓰지 않는다
        점수[(xn > 0.80) & (yn > 0.88)] = -1
        점수[점수 < 0.015] = -1
        # 몸은 옆 조각에 있고 그림자만 걸친 캐릭터처럼 Gemini가 못 지운 것은 <id>.안씀.json의 상자([x0, y0, x1, y1], 조각 화소)에서
        # 이 조각을 쓰지 않는다 — 그 자리는 옆 조각이나 원본이 채운다(12-13 r6: 비토 그림자 끝이 반쯤 남았다)
        안씀파일 = 작업 / '받음' / f"{조각['id']}.안씀.json"
        if 안씀파일.exists():
            안씀 = np.zeros(점수.shape, bool)
            for bx0, by0, bx1, by1 in json.loads(안씀파일.read_text(encoding='utf-8')):
                안씀 |= (uu >= bx0) & (uu <= bx1) & (vv >= by0) & (vv <= by1)
            점수[안씀] = -1
            기록['안씀'] = int(안씀.sum())
        블록 = cv2.remap(맞춤.astype(np.float32), uu.astype(np.float32), vv.astype(np.float32), cv2.INTER_LANCZOS4,
                       borderMode=cv2.BORDER_REFLECT)
        # 조각 밖과 워터마크 자리는 바탕으로 채워 둔다(띠섞기의 거친 띠가 쓰레기 값을 끌어오지 않게)
        무효 = (~앞) | (np.abs(xn) > 1) | (np.abs(yn) > 1) | ((xn > 0.80) & (yn > 0.88))
        xs = np.arange(x0, x1) % We
        블록[무효] = 바탕[y0:y1][:, xs][무효]
        조각자료.append((i, 블록, 점수, y0, x0))
        # 판 위의 점수 비교(감아서)
        xs = (np.arange(x0, x1)) % We
        지금 = 점수판[y0:y1][:, xs]
        이김 = 점수 > 지금
        지금[이김] = 점수[이김]
        점수판[y0:y1, xs] = 지금
        g = 고른[y0:y1][:, xs]
        g[이김] = i
        고른[y0:y1, xs] = g
    원천들 = []
    for i, 블록, 점수, y0, x0 in 조각자료:
        y1, x1 = y0 + 블록.shape[0], x0 + 블록.shape[1]
        xs = np.arange(x0, x1) % We
        마스크 = (고른[y0:y1][:, xs] == i).astype(np.float32)
        원천들.append((블록, 마스크, y0, x0))
    print(f"  덮음: {float((고른 >= 0).mean()) * 100:.1f}% (나머지는 원본을 키운 그림)")
    판 = 띠섞기(바탕.astype(np.float32), 원천들)
    그림쓰기(작업 / '판' / '빈광장_8k.png', 판)
    그림쓰기(작업 / '판' / '빈광장_미리보기.jpg', cv2.resize(판, (2048, 1024), interpolation=cv2.INTER_AREA), quality=90)
    그림쓰기(작업 / '판' / '고른조각.png', ((고른.astype(np.int32) + 1) * 25).astype(np.uint8)[..., None].repeat(3, -1))
    (작업 / '판' / '잇기기록.json').write_text(json.dumps(기록들, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'판': str(작업 / '판' / '빈광장_8k.png')}, ensure_ascii=False))


# ── 2-1. 원경 다시 굽기 ──
# 남산 아래 빌딩 숲(정면 경도 약 -12 ~ +13도, 위도 +2.5 ~ +12.5도). 판(8192 폭)에서는 1도가 23화소라 Gemini 60도 조각(1도 45화소)으로는
# 빌딩 층과 창이 안 살았다. 가로 34도 조각(1도 80화소)으로 한 번 더 맡기고, 받은 것을 판에 맞춰 빌딩 자리에만 넣는다
원경틀 = {'id': 'w0', 'yaw': 0.5, 'pitch': 7.5, '시야': 34.0, '비율': '16:9', '크기': [2720, 1530], '지우기': False}
원경자리 = (-14.5, 15.5, 1.2, 12.4)  # 왼 경도, 오른 경도, 아래 위도, 위 위도 — 이 안만 바꾸고 둘레 1.2도에서 섞는다(위끝은 남산타워 받침 13.2도 아래)


def 단계_원경(a):
    """빈 광장 판에서 원경 조각을 뽑아 「<작업>/원경/」에 Gemini 조각 굽기 꼴(계획.json · 조각/w0.jpg · w0.txt)로 쓴다."""
    작업 = Path(a.작업); 원경 = 작업 / '원경'
    판 = 그림읽기(작업 / '판' / '빈광장_8k.png')
    그림쓰기(원경 / '조각' / f"{원경틀['id']}.jpg", 원근뽑기(판, 원경틀), quality=94)
    (원경 / '조각' / f"{원경틀['id']}.txt").write_text(원경지시문, encoding='utf-8')
    (원경 / '계획.json').write_text(json.dumps({'원본': str((작업 / '판' / '빈광장_8k.png').resolve()), '조각': [원경틀]},
                                             ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'조각': str(원경 / '조각' / f"{원경틀['id']}.jpg"), '굽기': f'node experiences/synk-park/tools/제미나이조각굽기.js {원경} --이름 <차례 이름> --최대 2'}, ensure_ascii=False))


def 단계_원경넣기(a):
    """「원경/받음/w0.*」를 원경 조각에 맞추고 색을 맞춰 판의 빌딩 자리(원경자리)에만 섞는다. 옛 판은 빈광장_8k_원경전.png로 남긴다."""
    작업 = Path(a.작업); 원경 = 작업 / '원경'
    받음 = sorted(p for p in glob.glob(str(원경 / '받음' / f"{원경틀['id']}.*")) if p.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')))
    if not 받음:
        raise SystemExit(f'받은 원경 그림이 없다 — {원경 / "받음"}')
    판경로 = 작업 / '판' / '빈광장_8k.png'
    옛판 = 작업 / '판' / '빈광장_8k_원경전.png'
    if not 옛판.exists():
        shutil.copy2(판경로, 옛판)
    판 = 그림읽기(옛판)  # 늘 원경 넣기 전 판에서 시작한다(두 번 돌려도 같은 결과)
    He, We = 판.shape[:2]
    W, H = 원경틀['크기']
    ai = 그림읽기(받음[-1])
    기록 = {'그림': Path(받음[-1]).name, '받은크기': list(ai.shape[1::-1])}
    if ai.shape[1::-1] != (W, H):
        ai = cv2.resize(ai, (W, H), interpolation=cv2.INTER_LANCZOS4)
    기준 = 원근뽑기(판, 원경틀)
    가림 = np.zeros((H, W), bool)
    맞춤 = 맞추기(ai, 기준, 가림, 기록)
    맞춤 = 색맞추기(맞춤, 기준, 가림, 기록)
    그림쓰기(원경 / '맞춤.jpg', 맞춤, quality=92)
    l0, l1, b0, b1 = 원경자리; 덧 = a.섞음폭
    y0 = int((0.5 - (b1 + 덧 + 0.5) / 180) * He); y1 = int(math.ceil((0.5 - (b0 - 덧 - 0.5) / 180) * He))
    x0 = int((l0 - 덧 - 0.5) / 360 * We + We / 2); x1 = int(math.ceil((l1 + 덧 + 0.5) / 360 * We + We / 2))
    LON, LAT = 블록경위(y0, y1, x0, x1, We, He)
    uu, vv, xn, yn, 앞 = 조각좌표(원경틀, LON, LAT)
    # 받은 그림은 판보다 세 배 넘게 촘촘하다. 바로 펴면 줄일 때 들쭉날쭉해지니, 먼저 판 밀도 가까이 줄여 두고 편다
    s = (We / 360) / (W / 원경틀['시야'])
    작은 = cv2.resize(맞춤.astype(np.float32), (round(W * s), round(H * s)), interpolation=cv2.INTER_AREA)
    블록 = cv2.remap(작은, (uu * s).astype(np.float32), (vv * s).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    # 섞음 무게: 원경자리 안은 1, 둘레 덧 도에서 0으로(코사인) — 조각 가장자리 3%는 쓰지 않는다
    안쪽 = np.minimum.reduce([LON - l0, l1 - LON, LAT - b0, b1 - LAT])
    w = np.clip((안쪽 + 덧) / 덧, 0, 1)
    w = 0.5 - 0.5 * np.cos(np.pi * w)
    w *= (앞 & (np.abs(xn) < 0.97) & (np.abs(yn) < 0.97)).astype(np.float32)
    w = w.astype(np.float32)[..., None]
    새 = 판.astype(np.float32).copy()
    새[y0:y1, x0:x1] = 판[y0:y1, x0:x1] * (1 - w) + 블록 * w
    그림쓰기(판경로, 새)
    그림쓰기(작업 / '판' / '빈광장_미리보기.jpg', cv2.resize(새, (2048, 1024), interpolation=cv2.INTER_AREA), quality=90)
    # 견줘 보기: 원경 자리 옛 판 | 새 판(판 밀도 그대로)
    ya, yb = int((0.5 - 22 / 180) * He), int((0.5 + 2 / 180) * He)
    xa, xb = int((-30 / 360 + 0.5) * We), int((30 / 360 + 0.5) * We)
    그림쓰기(원경 / '견줘보기.jpg', np.concatenate([판[ya:yb, xa:xb], 새[ya:yb, xa:xb]], 0), quality=92)
    (원경 / '넣기기록.json').write_text(json.dumps(기록, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'판': str(판경로), '옛판': str(옛판), '견줘보기': str(원경 / '견줘보기.jpg'), **{k: 기록[k] for k in ('호모그래피짝', '흐름중앙값', '색배_중앙값')}}, ensure_ascii=False))


# ── 3. 캐릭터 조각 ──
def 캐릭터틀(p):
    return {'id': p['id'], 'yaw': float(p['yaw']), 'pitch': 캐릭터조각틀['pitch'], '시야': 캐릭터조각틀['시야'], '크기': list(캐릭터조각틀['크기'])}


def 단계_캐릭터조각(a):
    작업 = Path(a.작업)
    계획 = json.loads((작업 / '계획.json').read_text(encoding='utf-8'))
    빈 = 그림읽기(작업 / '판' / '빈광장_8k.png')
    옛 = 그림읽기(계획['원본'])
    (작업 / '캐릭터').mkdir(parents=True, exist_ok=True)
    for p in 캐릭터조각들:
        틀 = 캐릭터틀(p)
        그림쓰기(작업 / '캐릭터' / f"{p['id']}_빈.png", 원근뽑기(빈, 틀))
        그림쓰기(작업 / '캐릭터' / f"{p['id']}_자리.png", 원근뽑기(옛, 틀))
        n = len(p['참고'])
        번호 = {c: k + 3 for k, c in enumerate(p['참고'])}
        맡음 = ', '.join(c.upper() for c in p['맡음'])
        글 = (
            f"Image 1 is a real photograph of an empty, sunny stone plaza. Image 2 shows the same view with the park's character hosts roughly placed in it; "
            f"use Image 2 only for where each character stands and how big it is (its lighting and shadows are wrong).\n\n"
            f"Put the characters into Image 1 at exactly the places and sizes shown in Image 2, so they look physically present in this photograph. "
            f"The main characters here are {맡음}; any character cut off at the frame edge stays cut off the same way.\n\n"
            f"CHARACTERS — Images 3 to {n + 2} show the exact look of each character. Copy only the characters, never the backgrounds of those photos.\n"
            + '\n'.join(f"- Image {번호[c]} {캐릭터글[c]}" for c in p['참고'])
            + "\nKeep each shape, material, colour and eye design exactly as in its reference. Do not add mouths, noses, eyebrows or extra limbs.\n\n"
            "LIGHT — the same warm late-morning sun that lights the plaza falls on the characters: it comes from the left side of the frame, "
            "so their left sides are brighter and their right sides fall into soft shade, with the same colour and softness as the light on the paving and buildings. "
            "Each character casts a real contact shadow on the stone that falls to the right, matching the direction and softness of the other shadows in Image 1. "
            "SOLIO floats, so its shadow lies on the paving below it, a little apart from the sphere. Fabric shows real fibres and a little natural wear; nothing looks pasted on.\n\n"
            "Keep Image 1's camera, framing, perspective, background, paving and sky exactly as they are. No people. No text, letters, numbers, logos or signs.\n\n"
            "Output one 3:2 landscape image (1536x1024) with exactly Image 1's framing."
        )
        (작업 / '캐릭터' / f"{p['id']}.txt").write_text(글, encoding='utf-8')
        참고 = [str(참고폴더 / f'{c}-studio-169.webp') for c in p['참고']]
        (작업 / '캐릭터' / f"{p['id']}.참고.json").write_text(json.dumps(참고, ensure_ascii=False), encoding='utf-8')
        print(json.dumps({'조각': p['id'], '지시문길이': len(글), '참고': [Path(x).name for x in 참고]}, ensure_ascii=False))


# ── 4. 합치기 ──
def 색변환맞추기(src, dst, 마스크):
    """src를 dst에 맞추는 3×3 + 치우침 색 변환(마스크 자리에서 최소제곱)."""
    s = src[마스크].reshape(-1, 3).astype(np.float64)
    d = dst[마스크].reshape(-1, 3).astype(np.float64)
    if len(s) > 200000:
        idx = np.random.default_rng(0).choice(len(s), 200000, replace=False)
        s, d = s[idx], d[idx]
    A = np.hstack([s, np.ones((len(s), 1))])
    M, *_ = np.linalg.lstsq(A, d, rcond=None)
    return M


def 색변환(a, M):
    sh = a.shape
    A = np.hstack([a.reshape(-1, 3).astype(np.float64), np.ones((sh[0] * sh[1], 1))])
    return np.clip(A @ M, 0, 255).reshape(sh).astype(np.float32)


def 구슬채우기(α):
    """솔리오(새틴 검정 구)는 누끼가 테두리만 고리처럼 잡고 속을 반투명으로 둔다(12-13 시험) — 테두리에 타원을 맞춰 속을 채운다."""
    b = cv2.morphologyEx((α > 0.08).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    윤곽, _ = cv2.findContours(b, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not 윤곽:
        return α
    큰 = max(윤곽, key=cv2.contourArea)
    if len(큰) < 20 or cv2.contourArea(큰) < 400:
        return α
    m = np.zeros(α.shape, np.uint8)
    cv2.ellipse(m, cv2.fitEllipse(큰), 1, -1)
    m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.2)
    return np.maximum(α, m)


def 누끼(그림경로, 출력):
    r = subprocess.run([sys.executable, '-I', '-X', 'utf8', str(뿌리 / 'tools' / 'AI누끼.py'), str(그림경로), '--출력', str(출력)],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0 or not Path(출력).exists():
        raise SystemExit(f'AI 누끼 실패: {r.stdout[-400:]} {r.stderr[-400:]}')
    return np.array(Image.open(출력).convert('RGBA'))[..., 3].astype(np.float32) / 255.0


def 경도프로필(lon, lat, 알파, 칸=0.25, 범위=(-80.0, 85.0)):
    """경도 칸마다 캐릭터 띠(위도 -45 ~ +5도) 안 화소 가운데 누끼가 덮은 몫 — 캐릭터 사이 빈틈을 찾는 데 쓴다."""
    띠 = (lat >= -45) & (lat <= 5)
    n = int(round((범위[1] - 범위[0]) / 칸))
    k = np.clip(((lon[띠] - 범위[0]) / 칸).astype(int), 0, n - 1)
    덮음 = np.bincount(k, weights=(알파[띠] > 0.5).astype(np.float64), minlength=n)
    수 = np.bincount(k, minlength=n).astype(np.float64)
    return 덮음, 수


def 자르는선(조각자료, 칸=0.25, 범위=(-80.0, 85.0)):
    """이웃한 두 캐릭터 사이를 가를 경도 — 두 캐릭터를 다 보는 조각들의 누끼를 합쳐, 두 상자 가운데 사이에서 덮인 몫이 가장 적은 경도.
    같은 값이면 두 상자 사이 한가운데에 가까운 쪽. 캐릭터마다 맡는 경도 띠는 이 선들 사이다."""
    덮음 = None; 수 = None
    for d in 조각자료:
        a, b = 경도프로필(d['lon'], d['lat'], d['알파'], 칸, 범위)
        덮음 = a if 덮음 is None else 덮음 + a
        수 = b if 수 is None else 수 + b
    몫 = np.where(수 > 0, 덮음 / np.maximum(수, 1), 1.0)
    가운데 = 범위[0] + (np.arange(len(몫)) + 0.5) * 칸
    순서 = sorted(옛자리, key=lambda c: (옛자리[c][0] + 옛자리[c][1]) / 2)
    선 = {}
    for c1, c2 in zip(순서, 순서[1:]):
        m1 = (옛자리[c1][0] + 옛자리[c1][1]) / 2; m2 = (옛자리[c2][0] + 옛자리[c2][1]) / 2
        사이 = (옛자리[c1][1] + 옛자리[c2][0]) / 2
        고를 = (가운데 > m1) & (가운데 < m2) & (수 > 0)
        if not 고를.any():
            선[(c1, c2)] = 사이; continue
        값 = np.where(고를, 몫 + 0.002 * np.abs(가운데 - 사이), np.inf)
        선[(c1, c2)] = round(float(가운데[int(np.argmin(값))]), 2)
    띠 = {}
    for i, c in enumerate(순서):
        왼 = 선[(순서[i - 1], c)] if i > 0 else 옛자리[c][0] - 10
        오른 = 선[(c, 순서[i + 1])] if i < len(순서) - 1 else 옛자리[c][1] + 14
        띠[c] = (왼, 오른)
    return 띠, {f'{a}|{b}': v for (a, b), v in 선.items()}


def 단계_합치기(a):
    작업 = Path(a.작업)
    빈 = 그림읽기(작업 / '판' / '빈광장_8k.png').astype(np.float32)
    We, He = 판크기
    # ① 조각마다: GPT 그림을 빈 조각에 맞추고 색을 맞추고 누끼를 뜨고 그림자 비를 잰다
    조각자료 = []
    for p in 캐릭터조각들:
        후보 = sorted(glob.glob(str(작업 / '캐릭터' / '판' / f"{p['id']}_*.png")))
        고름 = 작업 / '캐릭터' / f"{p['id']}_고름.txt"
        if 고름.exists():
            후보 = [str(작업 / '캐릭터' / '판' / 고름.read_text(encoding='utf-8').strip())]
        if not 후보:
            raise SystemExit(f"{p['id']}: GPT 그림이 없다 — 캐릭터/판/{p['id']}_*.png")
        틀 = 캐릭터틀(p)
        W, H = 틀['크기']
        gpt = 그림읽기(후보[-1])
        if gpt.shape[1::-1] != (W, H):
            gpt = cv2.resize(gpt, (W, H), interpolation=cv2.INTER_LANCZOS4)
        빈조각 = 그림읽기(작업 / '캐릭터' / f"{p['id']}_빈.png")
        lon, lat = 원근경위(틀)
        캐릭터자리 = np.zeros((H, W), bool)
        for l0, l1, b0, b1 in 옛자리.values():
            캐릭터자리 |= (lon >= l0 - 6) & (lon <= l1 + 10) & (lat >= b0 - 7) & (lat <= b1 + 5)
        기록 = {'그림': Path(후보[-1]).name}
        gpt맞춤 = 맞추기(gpt, 빈조각, 캐릭터자리, 기록)
        M = 색변환맞추기(gpt맞춤, 빈조각, ~캐릭터자리)
        gpt색 = 색변환(gpt맞춤, M)
        그림쓰기(작업 / '캐릭터' / f"{p['id']}_맞춤.png", gpt색)
        # 누끼는 캐릭터마다 그 자리만 잘라서 뜬다 — 조각 전체를 주면 검은 구슬(솔리오)과 가장자리에 걸친 캐릭터를 놓친다(12-13 시험)
        알파들 = {}
        for c, (l0, l1, b0, b1) in 옛자리.items():
            자리 = (lon >= l0 - 5) & (lon <= l1 + 5) & (lat >= b0 - 6) & (lat <= b1 + 6)
            if 자리.sum() < 2000:
                continue
            ys, xs = np.where(자리)
            덧x = int((xs.max() - xs.min()) * 0.08) + 8; 덧y = int((ys.max() - ys.min()) * 0.08) + 8
            ya, yb = max(0, ys.min() - 덧y), min(H, ys.max() + 덧y + 1)
            xa, xb = max(0, xs.min() - 덧x), min(W, xs.max() + 덧x + 1)
            자른 = 작업 / '캐릭터' / '누끼' / f"{p['id']}_{c}.png"
            자른그림 = np.clip(gpt색[ya:yb, xa:xb], 0, 255).astype(np.uint8)
            누끼파일 = 자른.with_name(f"{p['id']}_{c}_누끼.png")
            αc = np.zeros((H, W), np.float32)
            # 같은 자리를 다시 합칠 때(원경 · 그림자만 고친 판)는 자른 그림이 그대로면 떠 둔 누끼를 다시 쓴다
            if 자른.exists() and 누끼파일.exists() and np.array_equal(그림읽기(자른), 자른그림):
                α자른 = np.array(Image.open(누끼파일).convert('RGBA'))[..., 3].astype(np.float32) / 255.0
            else:
                그림쓰기(자른, 자른그림)
                α자른 = 누끼(자른, 누끼파일)
            if c == 'solio':
                α자른 = 구슬채우기(α자른)
            αc[ya:yb, xa:xb] = α자른
            알파들[c] = αc * 자리
        알파 = np.zeros((H, W), np.float32)
        for c in p['맡음']:
            if c in 알파들:
                알파 = np.maximum(알파, 알파들[c])
        모든알파 = np.max(np.stack(list(알파들.values())), 0) if 알파들 else 알파
        기록['누끼'] = {c: round(float((v > 0.5).mean()), 4) for c, v in 알파들.items()}
        # 그림자: GPT와 빈 조각의 밝기 비(색까지). 줄눈 같은 작은 차이는 빼고 0.95 아래로 확실히 내려간 곳만 서서히 쓴다.
        # 흐림은 바닥 화소만으로 하고(캐릭터 몸 색이 둘레 비를 끌어내리지 않게) 몸 밑은 둘레 바닥 비로 메운다 —
        # 몸 둘레를 그림자에서 빼면 누끼 가장자리로 그늘 없는 바닥이 비쳐 흰 테두리가 남았다(12-13 노야 꼬리 · 유주 밑단)
        σ = 8
        바닥 = 1 - cv2.dilate((모든알파 > 0.15).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32)

        def 바닥흐림(x, s):
            return cv2.GaussianBlur(x * 바닥[..., None], (0, 0), s) / np.maximum(cv2.GaussianBlur(바닥, (0, 0), s), 1e-4)[..., None]
        g흐림 = 바닥흐림(gpt색, σ)
        b흐림 = 바닥흐림(빈조각.astype(np.float32), σ)
        덮개 = cv2.GaussianBlur(바닥, (0, 0), σ)
        if (덮개 < 0.05).any():
            t = np.clip(덮개 / 0.05, 0, 1)[..., None]
            g흐림 = g흐림 * t + 바닥흐림(gpt색, σ * 5) * (1 - t)
            b흐림 = b흐림 * t + 바닥흐림(빈조각.astype(np.float32), σ * 5) * (1 - t)
        비 = (g흐림 + 3) / (b흐림 + 3)
        비 = np.clip(비, 0.22, 1.0)
        강도 = np.clip((0.95 - 비.mean(-1)) / 0.15, 0, 1)
        비 = 1 - 강도[..., None] * (1 - 비)
        # 장면의 그늘 결에 맞춘다 — GPT 그림자는 발밑이 볕 든 바닥의 40%까지 내려가 검은 타원을 오려 붙인 것처럼 보였다
        # (12-13 카본 맹검 C096, 같은 판 대문 안 그늘은 85%). 어둡기를 그림자세기만큼 줄이고 그림자바닥 아래로는 내리지 않는다
        비 = np.maximum(1 - a.그림자세기 * (1 - 비), a.그림자바닥)
        조각자료.append({'p': p, '틀': 틀, 'lon': lon, 'lat': lat, '알파': 알파, '색': gpt색, '비': 비, '기록': 기록})
        print(f"  {p['id']}: {json.dumps(기록, ensure_ascii=False)[:200]}")
    # ② 캐릭터 사이 빈틈에서 경도 띠를 나눈다 — 조각마다 맡은 캐릭터의 띠만 얹는다(같은 캐릭터를 두 번 얹지 않고, 몇 도 옆에 그려져도 안 잘리게)
    띠, 선 = 자르는선(조각자료)
    # ③ 판 위에 모은다 — 캐릭터는 띠로 나뉘어 겹치지 않고, 그림자 비는 띠 경계 ±1도에서 섞는다
    y0 = int((0.5 - 25 / 180) * He); y1 = int((0.5 + 70 / 180) * He)
    x0 = int((-85 / 360 + 0.5) * We); x1 = int((90 / 360 + 0.5) * We)
    LON, LAT = 블록경위(y0, y1, x0, x1, We, He)
    블빈 = 빈[y0:y1, x0:x1]
    α합 = np.zeros(LON.shape, np.float32); 색합 = np.zeros(블빈.shape, np.float32)
    그늘합 = np.zeros(블빈.shape, np.float32); 무게합 = np.zeros(LON.shape, np.float32)
    상자들 = {}; 캐릭α = {}
    for d in 조각자료:
        p, 틀 = d['p'], d['틀']
        uu, vv, xn, yn, 앞 = 조각좌표(틀, LON, LAT)
        안 = (앞 & (np.abs(xn) < 0.995) & (np.abs(yn) < 0.995)).astype(np.float32)
        uu = uu.astype(np.float32); vv = vv.astype(np.float32)
        e색 = cv2.remap(d['색'], uu, vv, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
        eα = cv2.remap(d['알파'], uu, vv, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0) * 안
        e비 = cv2.remap(d['비'].astype(np.float32), uu, vv, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        띠무게 = np.zeros(LON.shape, np.float32)
        for c in p['맡음']:
            왼, 오른 = 띠[c]
            l0, l1, b0, b1 = 옛자리[c]
            칸 = (LON >= 왼) & (LON < 오른) & (LAT >= b0 - 10) & (LAT <= b1 + 8)
            αc = eα * 칸
            캐릭α[c] = αc
            α합 += αc
            색합 += e색 * αc[..., None]
            ys, xs = np.where(αc > 0.5)
            if len(xs):
                상자들[c] = [round(float(LON[ys, xs].min()), 1), round(float(LON[ys, xs].max()), 1),
                          round(float(LAT[ys, xs].min()), 1), round(float(LAT[ys, xs].max()), 1)]
            # 그림자 띠 — 경도는 띠 경계 밖 1도까지 줄어드는 무게, 위도는 발밑 둘레
            경무게 = np.clip(1 - np.maximum(왼 - LON, LON - 오른) / 1.0, 0, 1)
            위무게 = np.clip(1 - np.maximum((b0 - 10) - LAT, LAT - (b0 + 12)) / 2.0, 0, 1)
            띠무게 = np.maximum(띠무게, 경무게 * 위무게)
        w = 띠무게 * 안
        그늘합 += e비 * w[..., None]
        무게합 += w
        print(f"  {p['id']}: 맡은 캐릭터 {p['맡음']} 띠 " + ' · '.join(f'{c} {띠[c][0]:.1f}~{띠[c][1]:.1f}' for c in p['맡음']))
    그늘 = np.where(무게합[..., None] > 1e-3, 그늘합 / np.maximum(무게합, 1e-3)[..., None], 1.0)
    # 무게가 옅은 가장자리는 그만큼만 어둡게(합이 1보다 작으면 1 쪽으로)
    그늘 = 1 - np.clip(무게합, 0, 1)[..., None] * (1 - 그늘)
    (작업 / '최종').mkdir(parents=True, exist_ok=True)
    (작업 / '최종' / '캐릭터상자.json').write_text(json.dumps({'상자': 상자들, '자르는선': 선, '띠': {c: list(v) for c, v in 띠.items()}},
                                                         ensure_ascii=False, indent=1), encoding='utf-8')
    # 그림자만 다시 입힐 수 있게 캐릭터 색 · 모양과 GPT 그늘을 남긴다(「그림자」 단계가 읽는다)
    np.savez(작업 / '최종' / '합치기중간.npz', 블록=np.array([y0, y1, x0, x1]), 색합=색합.astype(np.float16),
             그늘=그늘.astype(np.float16), 이름=np.array(list(캐릭α)), **{f'α_{c}': np.round(v * 255).astype(np.uint8) for c, v in 캐릭α.items()})
    print(json.dumps({'캐릭터상자': 상자들, '자르는선': 선}, ensure_ascii=False))
    그림자입히기(a, 빈)


# ── 4-1. 그림자 ──
# 12-13 일곱째 맹검(카본)이 「직사광선과 다른 흐릿한 원형 그림자」로 짚었다 — GPT 그림자를 옮기면 발밑에 둥글게 번진 얼룩이 된다.
# 「해」는 친구를 높이마다 둥근 단면(카메라에서 본 실루엣의 그 높이 폭)으로 보고, 단면마다 해 반대쪽으로 높이 · cot(고도)만큼 밀린 원을
# 바닥에 그려 합친다(물체 그림자 = 단면 그림자의 합). 친구 다섯은 거의 둥근 몸이라 이 근사로 모양이 맞는다.
# 처음에는 실루엣을 해와 수직인 납작한 판으로 세웠는데, 판 끝이 몸 앞으로 비어져 나와 몽글 앞에 그림자 조각이 생겼다(12-13 둘째 시험).
# 반그림자는 가림 높이가 높을수록 넓어지고(해 지름 0.53도), 발이 닿는 곳에는 짧은 접지 그늘을 더한다. 그늘 색은 같은 광장 나무 그늘의 비다.
# 떠 있는 솔리오의 해 그림자는 해 반대쪽(오른쪽 뒤)으로 0.6 남짓 밀려 노야 몸 뒤에 떨어진다. 그래서 바로 밑 바닥이 볕 그대로라
# 구를 오려 붙인 듯 떠 보였다(12-13 여덟째 맹검 C096). 떠 있는 친구는 단면을 밀지 않고 바로 아래로 떨어뜨린 원을 넓게 흐려
# 옅은 그늘(떠그늘)을 더한다. 하늘빛 가림만으로는 2% 남짓이라 보이지 않으므로 사진가가 띄운 물건 밑에 두는 그늘처럼 일부러 짙게 둔다.
# 바로 밑 그늘은 절반이 구 뒤에 가려 구 아래 띠만 보이므로, 0.3에 넓게 흐린 첫 판은 폰 화면에서 여전히 그림자가 없다는 말을 들었다(같은 날 아홉째 맹검).
# 그래서 짙기 0.5, 번짐은 반지름의 0.33배로 또렷하게 둔다
# 그래도 열째 맹검(12-14)은 폰 화면의 솔리오를 「바닥 그림자 없이」 떠 있다고 읽었다. 구 아랫끝이 바닥에서 눈높이의 2%(3cm 남짓)라
# 그늘 한가운데가 구 아랫끝 바로 밑에 붙어 검은 구의 밑동처럼 보였다. 그래서 떠 있는 친구는 판에 얹을 때 떠올림(도)만큼 위로 올려
# 구와 그늘 사이에 볕 든 바닥이 드러나게 한다(뜬 물건을 찍은 사진처럼). 그림자는 올린 자리로 다시 잰다
떠있는캐릭터 = {'solio'}


def 위로(x, n):
    """행을 n칸 위로 민다. 아래에 빈 칸은 0이다."""
    y = np.zeros_like(x)
    y[:-n] = x[n:]
    return y


def 해그림자(LON, LAT, 알파들, 방위, 고도, 판크기_, 블록, 단수=160, 떠흐림=0.33):
    """친구마다 해 그림자 짙기(0~1), 접지 그늘(0~1), 떠 있는 친구 밑 그늘(0~1). LON · LAT는 블록 경위도(도), 알파들은 {이름: 블록 α}. 눈높이를 1로 둔다."""
    We, He = 판크기_
    y0, y1, x0, x1 = 블록
    h, w = LON.shape
    e_ = math.radians(고도)
    mx_, mz_ = math.sin(math.radians(방위)), math.cos(math.radians(방위))  # 해 쪽 수평 방향
    밀림 = 1 / math.tan(e_)
    # 친구마다 발 위도 · 가운데 경도 · 꼭대기 · 폭, 몸 가운데까지의 거리
    자리 = {}
    for c, α in 알파들.items():
        ys, xs = np.where(α > 0.5)
        if len(xs) < 200:
            continue
        lat_ = LAT[ys, xs]; lon_ = LON[ys, xs]
        자리[c] = {'발위도': float(np.percentile(lat_, 0.3)), '경도': float(np.median(lon_)), '위': float(np.percentile(lat_, 99.7)),
                  '폭': float(np.percentile(lon_, 95) - np.percentile(lon_, 5))}
    for c, v in 자리.items():
        # 실루엣 맨 아래는 몸 바닥 원의 카메라 쪽 앞끝이고, 그 원의 양옆은 아래 15% 줄의 가장 넓은 폭(반각 β)이다.
        # 원 가운데 거리 D와 반지름 r = D · sin β, 앞끝 D - r = 앞 → D = 앞 / (1 - sin β).
        # 폭을 몸 전체에서 재니 밑단(몽글 · 유주)이 더 넓어 바닥 원이 몸 앞으로 비어져 나와 앞쪽에 그림자 띠가 생겼다(12-13 셋째 시험)
        앞 = 1.0 / math.tan(math.radians(-v['발위도']))
        α = 알파들[c] > 0.5
        아래줄 = np.flatnonzero(α.any(1) & (LAT[:, 0] < v['발위도'] + 0.15 * (v['위'] - v['발위도'])))
        β = 0.0
        for 줄 in 아래줄:
            xs_ = np.flatnonzero(α[줄])
            β = max(β, (float(LON[줄, xs_[-1]]) - float(LON[줄, xs_[0]])) / 2)
        v['밑반각'] = round(β, 2)
        v['D'] = 앞 / (1 - math.sin(math.radians(β)))
    for c in 자리:
        if c in 떠있는캐릭터:  # 떠 있는 친구는 이웃 둘의 거리에 선다
            이웃 = sorted((abs(v['경도'] - 자리[c]['경도']), v['D']) for k, v in 자리.items() if k != c and k not in 떠있는캐릭터)[:2]
            if 이웃:
                자리[c]['D'] = float(np.mean([d for _, d in 이웃]))
    짙기 = np.zeros((h, w), np.float32)
    접지 = np.zeros((h, w), np.float32)
    떠 = np.zeros((h, w), np.float32)
    # 반그림자: 가림 높이 y에서 바닥까지 광선 길이 t = y / sin(고도), 그림자 가장자리 폭은 t · 0.0093(해 지름).
    # 발 거리(1.4 ~ 2)에서 판 화소로 t · 6화소 안팎 — σ는 그 절반 남짓에 그림 자체의 부드러움 1화소를 더한다
    σ단 = [1.0, 1.8, 2.8, 3.9]
    t경계 = [0.35, 0.7, 1.05]
    각 = np.linspace(0, 2 * np.pi, 41)[:-1]
    for c, v in 자리.items():
        α = 알파들[c] > 0.5
        lc = math.radians(v['경도']); D = v['D']
        Cx, Cz = D * math.sin(lc), D * math.cos(lc)
        rx, rz = math.cos(lc), -math.sin(lc)  # 카메라에서 본 오른쪽
        꼭대기 = 1 + D * math.tan(math.radians(v['위']))
        바닥높이 = max(0.0, 1 + D * math.tan(math.radians(v['발위도']))) if c in 떠있는캐릭터 else 0.0
        통 = [np.zeros((h, w), np.uint8) for _ in σ단]
        밑통 = np.zeros((h, w), np.uint8) if c in 떠있는캐릭터 else None
        원수 = 0
        for yk in np.linspace(바닥높이, 꼭대기, 단수):
            줄 = int(round((0.5 - math.degrees(math.atan2(yk - 1, D)) / 180) * He - 0.5 - y0))
            if not 0 <= 줄 < h:
                continue
            r_ = α[줄].astype(np.int8)
            경계 = np.flatnonzero(np.diff(np.concatenate([[0], r_, [0]])))
            t = yk / math.sin(e_)
            b = int(np.searchsorted(t경계, t))
            for ca, cb in zip(경계[0::2], 경계[1::2]):  # 한 줄에 몸이 여럿으로 나뉘면(귀 둘) 저마다 단면이다
                if cb - ca < 3:
                    continue
                xL = D * math.sin(math.radians(float(LON[줄, ca])) - lc)
                xR = D * math.sin(math.radians(float(LON[줄, cb - 1])) - lc)
                반 = (xR - xL) / 2; 가 = (xL + xR) / 2
                gx = Cx + 가 * rx - yk * 밀림 * mx_
                gz = Cz + 가 * rz - yk * 밀림 * mz_
                px = gx + 반 * np.cos(각); pz = gz + 반 * np.sin(각)
                lon_ = np.degrees(np.arctan2(px, pz)); lat_ = -np.degrees(np.arctan(1 / np.hypot(px, pz)))
                X = (lon_ / 360 + 0.5) * We - 0.5 - x0; Y = (0.5 - lat_ / 180) * He - 0.5 - y0
                cv2.fillPoly(통[b], [np.round(np.stack([X, Y], -1) * 16).astype(np.int32)], 255, lineType=cv2.LINE_8, shift=4)
                원수 += 1
                if 밑통 is not None:  # 같은 단면을 밀지 않고 바로 아래 바닥에
                    px = Cx + 가 * rx + 반 * np.cos(각); pz = Cz + 가 * rz + 반 * np.sin(각)
                    lon_ = np.degrees(np.arctan2(px, pz)); lat_ = -np.degrees(np.arctan(1 / np.hypot(px, pz)))
                    X = (lon_ / 360 + 0.5) * We - 0.5 - x0; Y = (0.5 - lat_ / 180) * He - 0.5 - y0
                    cv2.fillPoly(밑통, [np.round(np.stack([X, Y], -1) * 16).astype(np.int32)], 255, lineType=cv2.LINE_8, shift=4)
        값 = np.zeros((h, w), np.float32)
        for b, g in enumerate(σ단):
            if 통[b].any():
                값 = np.maximum(값, cv2.GaussianBlur(통[b].astype(np.float32) / 255, (0, 0), g))
        짙기 = np.maximum(짙기, 값)
        if 밑통 is not None and 밑통.any():
            # 떠그늘: 바로 아래 원 덩어리를 그 반지름의 떠흐림배 σ로 흐리고 가운데를 1로 맞춘다(가장자리가 보이지 않게)
            반지름 = math.sqrt(float((밑통 > 0).sum()) / math.pi)
            흐림 = cv2.GaussianBlur(밑통.astype(np.float32) / 255, (0, 0), max(4.0, 떠흐림 * 반지름))
            떠 = np.maximum(떠, 흐림 / max(float(흐림.max()), 1e-6))
            v['떠그늘반지름'] = round(반지름, 1)
        if c not in 떠있는캐릭터:
            # 접지 그늘: 실루엣 아래 10%를 부드럽게 퍼뜨린다 — 발이 바닥에 닿은 곳만 짙게(몸 위쪽까지 번지지 않게)
            높이 = v['위'] - v['발위도']
            밑 = 알파들[c] * (LAT < v['발위도'] + 0.10 * 높이)
            접지 = np.maximum(접지, np.clip(cv2.GaussianBlur(밑, (0, 0), 4.0) * 2.4, 0, 1))
        v['단면'] = 원수
        v['그림자화소'] = int((값 > 0.5).sum())
    return 짙기, 접지, 떠, 자리


def 그림자입히기(a, 빈=None):
    작업 = Path(a.작업)
    if 빈 is None:
        빈 = 그림읽기(작업 / '판' / '빈광장_8k.png').astype(np.float32)
    He, We = 빈.shape[:2]
    z = np.load(작업 / '최종' / '합치기중간.npz')
    y0, y1, x0, x1 = [int(v) for v in z['블록']]
    색합 = z['색합'].astype(np.float32)
    알파들 = {str(c): z[f'α_{c}'].astype(np.float32) / 255 for c in z['이름']}
    LON, LAT = 블록경위(y0, y1, x0, x1, We, He)
    # 떠 있는 친구를 떠올림만큼 위로 올린다. 친구들은 경도 띠로 나뉘어 겹치지 않으므로 그 친구 α가 있는 곳의 색합은 그 친구 몫뿐이다
    올림 = int(round(a.떠올림 / 180 * He))
    상자파일 = 작업 / '최종' / '캐릭터상자.json'
    상자자료 = json.loads(상자파일.read_text(encoding='utf-8')) if 상자파일.exists() else None
    for c in sorted(떠있는캐릭터 & set(알파들)):
        if 올림 > 0:
            몫 = 색합 * (알파들[c] > 0)[..., None]
            색합 = 색합 - 몫 + 위로(몫, 올림)
            알파들[c] = 위로(알파들[c], 올림)
        if 상자자료 is not None:  # 올린 자리로 상자를 다시 잰다(올리지 않으면 합치기가 잰 상자로 돌아간다)
            ys, xs = np.where(알파들[c] > 0.5)
            상자자료['상자'][c] = [round(float(LON[ys, xs].min()), 1), round(float(LON[ys, xs].max()), 1),
                              round(float(LAT[ys, xs].min()), 1), round(float(LAT[ys, xs].max()), 1)]
    if 상자자료 is not None:
        상자파일.write_text(json.dumps(상자자료, ensure_ascii=False, indent=1), encoding='utf-8')
    α합 = np.clip(sum(알파들.values()), 0, 1)
    블빈 = 빈[y0:y1, x0:x1]
    기록 = {'방식': a.그림자, '떠올림': a.떠올림}
    if a.그림자 == 'gpt':
        그늘 = z['그늘'].astype(np.float32)
    else:
        짙기, 접지, 떠, 자리 = 해그림자(LON, LAT, 알파들, a.해방위, a.해고도, (We, He), (y0, y1, x0, x1), 떠흐림=a.떠그늘흐림)
        R = np.array(a.그늘색, np.float32)
        그늘 = (1 - 짙기[..., None] * (1 - R)) * (1 - a.접지세기 * 접지[..., None]) * (1 - a.떠그늘 * 떠[..., None])
        그늘 = np.maximum(그늘, a.해바닥)
        기록.update({'해방위': a.해방위, '해고도': a.해고도, '그늘색': [float(x) for x in R], '떠그늘': a.떠그늘, '떠그늘흐림': a.떠그늘흐림, '친구': {c: {k: round(v_, 3) if isinstance(v_, float) else v_ for k, v_ in v.items()} for c, v in 자리.items()}})
    블 = 블빈 * 그늘
    블 = 블 * (1 - α합[..., None]) + 색합
    판 = 빈.copy()
    판[y0:y1, x0:x1] = np.clip(블, 0, 255)
    결 = a.결
    그림쓰기(작업 / '최종' / f'{결}_8k.png', 판)
    그림쓰기(작업 / '최종' / f'{결}_2k.png', cv2.resize(판, (2048, 1024), interpolation=cv2.INTER_AREA))
    # 견줘 보기: 앞 광장(경도 -70 ~ 70, 위도 -45 ~ 0)
    ya, yb = int((0.5 - 2 / 180) * He), int((0.5 + 47 / 180) * He)
    xa, xb = int((-70 / 360 + 0.5) * We), int((70 / 360 + 0.5) * We)
    그림쓰기(작업 / '최종' / '광장_미리보기.jpg', cv2.resize(판[ya:yb, xa:xb], ((xb - xa) // 2, (yb - ya) // 2), interpolation=cv2.INTER_AREA), quality=90)
    (작업 / '최종' / '그림자기록.json').write_text(json.dumps(기록, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps({'최종': str(작업 / '최종' / f'{결}_8k.png'), **기록}, ensure_ascii=False)[:900])


def 단계_그림자(a):
    그림자입히기(a)


def 단계_상자(a):
    import re
    d = json.loads((Path(a.작업) / '최종' / '캐릭터상자.json').read_text(encoding='utf-8'))
    상자, 선 = d['상자'], d.get('자르는선', {})
    순서 = ['mongle', 'solio', 'noya', 'yuzu', 'bito']
    쪽 = []
    for k, c in enumerate(순서):
        l0, l1, b0, b1 = 상자[c]
        v = [l0 - a.덧, l1 + a.덧, b0 - a.덧, b1 + a.덧]
        if k > 0 and f'{순서[k - 1]}|{c}' in 선:
            v[0] = max(v[0], 선[f'{순서[k - 1]}|{c}'])
        if k < len(순서) - 1 and f'{c}|{순서[k + 1]}' in 선:
            v[1] = min(v[1], 선[f'{c}|{순서[k + 1]}'])
        v = [round(x * 2) / 2 for x in v]
        쪽.append(f"{c}: [{', '.join(str(int(x)) if x == int(x) else str(x) for x in v)}]")
    새 = 'chars: { ' + ', '.join(쪽) + ' }'
    # 세로 첫 틀(park.mjs portraitFrame): 넓히기 전 상자로 몽글과 솔리오, 유주와 비토 사이 빈틈의 가운데 경도를 잰다
    def 반(x):
        return round(x * 10) / 10
    틀 = [반((상자['mongle'][1] + 상자['solio'][0]) / 2), 반((상자['yuzu'][1] + 상자['bito'][0]) / 2)]
    틀글 = f"portrait: [{틀[0]}, {틀[1]}]"
    looks = Path(__file__).resolve().parents[1] / 'src' / 'looks.mjs'
    s = looks.read_text(encoding='utf-8')
    a0 = s.index(f"id: '{a.결}'")
    m = re.compile(r"chars: \{[^}]*\}").search(s, a0)
    if not m:
        raise SystemExit(f"looks.mjs에서 {a.결} 결의 chars를 못 찾았다")
    s = s[:m.start()] + 새 + s[m.end():]
    m2 = re.compile(r"portrait: \[[^\]]*\]").search(s, a0)
    끝 = s.find('\n  }', a0)
    if m2 and m2.start() < 끝:
        s = s[:m2.start()] + 틀글 + s[m2.end():]
    else:
        줄끝 = s.index('\n', s.index(새, a0))
        s = s[:줄끝] + '\n    ' + 틀글 + ',' + s[줄끝:]
    looks.write_text(s, encoding='utf-8')
    print(f'{a.결} 결 상자: {새}')
    print(f'{a.결} 결 세로 첫 틀: {틀글}')


def 단계_얼굴(a):
    # 화면 밖 친구를 짚는 판에 붙일 얼굴 그림. 이름만 적은 판은 처음 온 사람이 친구 이름인지 구역 이름인지 몰랐다(12-13 카본 맹검)
    import re
    looks = Path(__file__).resolve().parents[1] / 'src' / 'looks.mjs'
    s = looks.read_text(encoding='utf-8')
    a0 = s.index(f"id: '{a.결}'")
    m = re.compile(r"chars: \{([^}]*)\}").search(s, a0)
    if not m:
        raise SystemExit(f"looks.mjs에서 {a.결} 결의 chars를 못 찾았다")
    상자 = {k: [float(x) for x in v.split(',')] for k, v in re.findall(r"(\w+): \[([^\]]*)\]", m.group(1))}
    im = Image.open(a.그림).convert('RGB')
    We, He = im.size
    o = Path(__file__).resolve().parents[1] / 'assets' / 'looks' / a.결 / 'friends'
    o.mkdir(parents=True, exist_ok=True)
    for c, (l0, l1, b0, b1) in 상자.items():
        # 넓힌 만큼 되돌려 잰 모양에 맞추고, 머리 꼭대기에서 0.8도 위부터 정사각(눈높이 아래는 가로가 1/cos만큼 늘어 있어 그만큼 넓게 뜬다)
        l0, l1, b0, b1 = l0 + 1.5, l1 - 1.5, b0 + 1.5, b1 - 1.5
        위 = b1 + 0.8
        한변 = min((l1 - l0) * math.cos(math.radians((b0 + b1) / 2)), 위 - b0)
        가운데 = (l0 + l1) / 2
        반폭 = 한변 / 2 / math.cos(math.radians(위 - 한변 / 2))
        x0 = (가운데 - 반폭) / 360 + 0.5; x1 = (가운데 + 반폭) / 360 + 0.5
        y0 = 0.5 - 위 / 180; y1 = 0.5 - (위 - 한변) / 180
        t = im.crop((round(x0 * We), round(y0 * He), round(x1 * We), round(y1 * He))).resize((a.크기, a.크기), Image.LANCZOS)
        t.save(o / f'{c}.webp', 'WEBP', quality=82, method=6)
        print(f'얼굴: {o / (c + ".webp")} (경도 {가운데 - 반폭:.1f}~{가운데 + 반폭:.1f}, 위도 {위 - 한변:.1f}~{위:.1f})')


def 단계_설명그림(a):
    eq = 그림읽기(Path(a.그림))
    He, We = eq.shape[:2]
    W, 폭 = 2400, 160.0
    f = W / math.radians(폭)
    # 세로는 메르카토르로 편다 — 원통 원근(tan)은 눈높이 아래를 세로로 늘려 솔리오 구슬이 달걀처럼 보였다(12-13).
    # 메르카토르는 좁은 곳의 모양을 지켜 둥근 것은 둥글게, 선 것은 곧게 남는다
    메 = lambda 도: math.log(math.tan(math.pi / 4 + math.radians(도) / 2))
    # 위끝은 대문 들보 바로 아래(24.3도)다. 28도에서 자르니 들보와 서까래가 반쯤 잘려 흰 바탕에 맞닿았다(12-13 카본 맹검 C014).
    # 지붕(34~37.5도)까지 담으면 그림이 길어져 첫 화면에서 친구들 발이 잘린다.
    # 아래끝은 친구들 발끝(-35.5도 안팎)보다 6도쯤 아래다. 2:1로 -45도까지 담고 넓은 화면에서 위를 잘라 쓰니 남산타워 허리가 잘렸고
    # 첫 화면 아래끝은 발 바로 밑에서 끊겼다(12-13 여덟째 맹검 C021). 이제 그림 높이를 위끝과 아래끝으로 정하고 화면은 자르지 않고 담는다
    위끝, 아래 = a.위, a.아래
    위y = 메(위끝)
    H = int(round((위y - 메(아래)) * f))
    xs = (np.arange(W) + 0.5) / W * 폭 - 폭 / 2
    ys = (np.arange(H) + 0.5)
    lat = np.degrees(2 * np.arctan(np.exp(위y - ys / f)) - math.pi / 2)
    lon, lat = np.meshgrid(xs, lat)
    P = 8
    덧 = np.concatenate([eq[:, -P:], eq, eq[:, :P]], axis=1)
    mx = ((lon / 360 + 0.5) * We - 0.5 + P).astype(np.float32)
    my = ((0.5 - lat / 180) * He - 0.5).astype(np.float32)
    out = cv2.remap(덧, mx, my, cv2.INTER_AREA if We > 6000 else cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    o = Path(a.출력); o.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
    im.save(o / 'park-A.webp', 'WEBP', quality=84, method=6)
    im.resize((1200, round(H / 2)), Image.LANCZOS).save(o / 'park-A-1200.webp', 'WEBP', quality=86, method=6)
    print(f'설명그림: {o / "park-A.webp"} {W}×{H} (위 {위끝:.1f}도 ~ 아래 {아래:.1f}도, 가로 {폭:.0f}도, 가로세로 {W / H:.3f})')


# 설명 쪽 네 구역 카드의 눈길. 카드 글은 대표 홈 첫 판처럼 왼쪽 위(1440 카드의 위 4~22%, 왼쪽 7~64%)에 받침 없이 얹으니,
# 그 자리에 하늘만 남게 골랐다. 카드는 그림 비율(1040×1600) 그대로 보여 어느 폭에서도 그림을 자르지 않는다(brief.css).
# 12-14 카본 맹검 12가 짚은 흠을 여기서 막는다.
# - 한강이 무대 큰 정자의 왼쪽 절반을 함께 담아, 두 카드가 같은 빈 정자 사진을 화각만 바꿔 쓴 것으로 보였다. 한강은 작은 육각 정자
#   (경도 -156 ~ -139)와 강, 건너편 도시를 담고 무대 큰 정자(경도 -128 ~ -65)는 안 드는 눈길로 뜬다. 강가는 큰 나무가 하늘을 덮어
#   글자 자리에 나뭇잎이 없는 눈길을 촘촘히 훑었다(경도 -164, 숙임 33, 시야 66). 숙임 30에서는 나무 꼭대기 잔가지가 설명 글에 닿았다.
#   더 들면 무대 큰 정자의 처마 끝(경도 -133)이 오른쪽 끝 나뭇잎 사이로 조금 드는데, 작은 정자를 끝에서 띄우려면 이 둘 사이가 6도뿐이라 그대로 둔다.
# - 마을은 친구들이 양 끝에서 반쪽씩 잘렸다. 친구 다섯은 3도 남짓한 틈을 두고 붙어 서 있고, 원근 조각은 아래로 갈수록 경도를 덜 담아
#   양 끝을 그 틈에 맞추면 대문 지붕 끝이 원근으로 솟아 설명 글에 걸렸다. 그래서 마을은 등장방형을 그대로 잘라(세로선이 곧다)
#   몽글|솔리오, 유주|비토 틈의 가운데(빈광장 판과 견줘 잰 경도 -34.95, 35.25) 사이를 담는다. 솔리오, 노야, 유주가 다 들고,
#   위끝 위도 65도에서 대문 지붕 윗변(위도 38.5도 안팎)이 카드 위 24.5%로 내려와 설명 글 아래에 남는다. 발밑은 5%쯤 남는다.
# - 휴대폰 두 칸 카드에서는 일터 설명(실사 VR로 미리 겪는 한국의 일터)이 두 줄로 카드 위 30%까지 내려와 나무 꼭대기에 걸렸다.
#   일터는 고개를 28도 들어 그 자리까지 하늘로 비우고, 가게 둘(라운지, 카페)과 그 앞 바닥까지 담는다.
# 항목: (구역, '원근', 경도, 숙임, 가로 시야) 또는 (구역, '등장방형', 왼 경도, 오른 경도, 위끝 위도)
구역눈길 = (('stage', '원근', -96.0, 15.0, 58.0), ('village', '등장방형', -34.95, 35.25, 65.0),
            ('work', '원근', 80.0, 28.0, 64.0), ('river', '원근', -164.0, 33.0, 66.0))


def 등장방형자르기(eq, 왼, 오른, 위, 크기):
    """등장방형 그림에서 경도 왼~오른을 가로로 꽉 채우고, 위도 위끝부터 같은 축척으로 세로 크기만큼 자른다."""
    W, H = 크기
    도 = (오른 - 왼) / W
    He, We = eq.shape[:2]
    줄임 = (360 / 도) / We
    if 줄임 < 1:  # 목표 밀도로 먼저 줄여(넓이 평균) 잔무늬가 깨지지 않게 한다
        eq = cv2.resize(eq, (round(We * 줄임), round(He * 줄임)), interpolation=cv2.INTER_AREA)
        He, We = eq.shape[:2]
    LON, LAT = np.meshgrid(왼 + (np.arange(W) + 0.5) * 도, 위 - (np.arange(H) + 0.5) * 도)
    mx = ((LON / 360 + 0.5) * We - 0.5).astype(np.float32)
    my = ((0.5 - LAT / 180) * He - 0.5).astype(np.float32)
    return cv2.remap(eq, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)


def 단계_구역그림(a):
    eq = 그림읽기(Path(a.그림))
    o = Path(a.출력); o.mkdir(parents=True, exist_ok=True)
    for 이름, 방식, p1, p2, p3 in 구역눈길:
        if 방식 == '등장방형':
            뜬 = 등장방형자르기(eq, p1, p2, p3, (1040, 1600))
            설명 = f'등장방형 경도 {p1:g} ~ {p2:g}, 위끝 위도 {p3:g}'
        else:
            뜬 = 원근뽑기(eq, {'크기': (1040, 1600), '시야': p3, 'yaw': p1, 'pitch': p2}, cv2.INTER_AREA)
            설명 = f'경도 {p1:g}, 숙임 {p2:g}, 시야 {p3:g}'
        im = Image.fromarray(np.clip(뜬, 0, 255).astype(np.uint8))
        im.save(o / f'land-{이름}.webp', 'WEBP', quality=82, method=6)
        im.resize((520, 800), Image.LANCZOS).save(o / f'land-{이름}-520.webp', 'WEBP', quality=84, method=6)
        # 카드 글자 자리 위쪽(위 8%, 왼쪽 70%)의 평균 색. 그림이 뜨기 전 카드 바탕색(--sky)으로 옮긴다
        자리 = np.asarray(im)[: int(1600 * 0.08), : int(1040 * 0.7)].reshape(-1, 3).mean(0)
        print(f'구역그림: {o / f"land-{이름}.webp"} ({설명}) 글자 자리 #{"".join(f"{round(v):02x}" for v in 자리)}')


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='단계', required=True)
    s = sub.add_parser('조각'); s.add_argument('원본'); s.add_argument('작업'); s.set_defaults(fn=단계_조각)
    s = sub.add_parser('잇기'); s.add_argument('작업'); s.set_defaults(fn=단계_잇기)
    s = sub.add_parser('원경'); s.add_argument('작업'); s.set_defaults(fn=단계_원경)
    s = sub.add_parser('원경넣기'); s.add_argument('작업'); s.add_argument('--섞음폭', type=float, default=1.2); s.set_defaults(fn=단계_원경넣기)
    s = sub.add_parser('캐릭터조각'); s.add_argument('작업'); s.set_defaults(fn=단계_캐릭터조각)
    def 그림자인자(s):
        s.add_argument('--그림자', choices=['해', 'gpt'], default='해')
        s.add_argument('--해방위', type=float, default=-120.0, help='해가 있는 방위(도, 정면 0 · 오른쪽 +). 기본은 왼쪽 조금 뒤')
        s.add_argument('--해고도', type=float, default=48.0)
        s.add_argument('--그늘색', type=float, nargs=3, default=[0.56, 0.61, 0.68], help='그림자 속 바닥 / 볕 든 바닥(빨강 초록 파랑) — 같은 광장 나무 그늘에서 잼')
        s.add_argument('--접지세기', type=float, default=0.22)
        s.add_argument('--떠그늘', type=float, default=0.5, help='떠 있는 친구 바로 밑 바닥을 가운데에서 이만큼 어둡게(0이면 없음)')
        s.add_argument('--떠그늘흐림', type=float, default=0.33, help='떠그늘을 흐리는 σ(밑 원 반지름에 대한 배수). 작을수록 또렷하다')
        s.add_argument('--떠올림', type=float, default=2.8, help='떠 있는 친구를 판에 얹을 때 위로 올리는 각(도). 구와 밑 그늘 사이에 바닥이 드러난다(2.8도면 구 아랫끝이 눈높이의 13%%)')
        s.add_argument('--해바닥', type=float, default=0.42, help='그림자와 접지 그늘을 겹쳐도 이보다 어둡게 하지 않는다')
    s = sub.add_parser('합치기'); s.add_argument('작업'); s.add_argument('--결', default='A')
    s.add_argument('--그림자세기', type=float, default=0.72); s.add_argument('--그림자바닥', type=float, default=0.5)
    그림자인자(s)
    s.set_defaults(fn=단계_합치기)
    s = sub.add_parser('그림자'); s.add_argument('작업'); s.add_argument('--결', default='A')
    그림자인자(s)
    s.set_defaults(fn=단계_그림자)
    s = sub.add_parser('상자'); s.add_argument('작업'); s.add_argument('--결', default='A'); s.add_argument('--덧', type=float, default=1.5)
    s.set_defaults(fn=단계_상자)
    s = sub.add_parser('설명그림'); s.add_argument('그림'); s.add_argument("--위", type=float, default=24.3); s.add_argument('--아래', type=float, default=-42.0)
    s.add_argument('--출력', default=str(Path(__file__).resolve().parents[1] / 'assets' / 'brief')); s.set_defaults(fn=단계_설명그림)
    s = sub.add_parser('얼굴'); s.add_argument('그림'); s.add_argument('--결', default='A'); s.add_argument('--크기', type=int, default=96)
    s.set_defaults(fn=단계_얼굴)
    s = sub.add_parser('구역그림'); s.add_argument('그림')
    s.add_argument('--출력', default=str(Path(__file__).resolve().parents[1] / 'assets' / 'brief')); s.set_defaults(fn=단계_구역그림)
    a = ap.parse_args()
    a.fn(a)


if __name__ == '__main__':
    sys.exit(main())
