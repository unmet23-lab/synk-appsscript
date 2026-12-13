"""깊이 굽기 — VR 테마파크 시안의 장면 한 장에서 깊이를 뽑아, 브라우저가 입체로 세울 깊이 격자와 정보를 만든다(2026-12-12).

  python -I experiences/synk-park/tools/깊이굽기.py <장면.png> <결 폴더> [--파노라마] [--텍스처 <큰 그림.png>] [--큰텍스처]
                                                    [--시야 80] [--눈높이 1.6] [--깊이 <받아 둔 _원본 폴더>]

하는 일
  1. 허깅페이스 공개 스페이스 depth-anything/Depth-Anything-V2(Large)에 그림을 보내 상대 시차를 받는다(이 PC의 PRO 토큰).
     스페이스는 16비트 「원값」(모델 출력을 정수로 자른 것)과 8비트 회색 판(최소~최대 정규화)을 준다. 둘 가운데
     단계가 더 많은 쪽을 쓴다(원값 폭이 256단계를 넘으면 원값, 아니면 8비트 판).
     --파노라마면 360도 그림의 왼쪽 끝과 오른쪽 끝을 서로 4분의 1씩 이어 붙인 넓은 그림을 보낸 뒤 가운데만 잘라,
     뒤쪽 이음매에서도 깊이가 끊기지 않게 한다.
  2. 평평한 광장 바닥으로 미터 배율을 맞춘다. 시차는 역깊이의 일차식(시차 = a·역깊이 + b)이라 보고 바닥 띠에서 a와 b를 푼다.
       정면 그림: 바닥의 역깊이 = (행 - 지평선) / (눈높이 · f)  → 맨 아래 12% 띠(가로 가운데 80%), 지평선은 짜임대로 55%
       파노라마:  바닥의 역깊이 = sin(-위도) / 눈높이          → 위도 -38도 ~ -66도 띠(모든 경도)
     파노라마의 발밑(위도 -58도 아래)은 모델이 약하고 바닥이 평평하니 계산한 바닥 깊이로 서서히 바꾼다.
  3. 역깊이를 near 1 m ~ far 120 m 사이로 정규화해 부호 없는 16비트 작은 끝(little-endian) 격자 depth.bin으로 쓴다
     (0 = far, 65535 = near). 파노라마는 512×256, 정면 그림은 가로 480칸. 사람 눈으로 볼 depth_preview.png도 쓴다.
  4. 장면 그림은 scene.webp로 쓴다. --텍스처를 주면 그 그림(업스케일본)을 쓰고, 파노라마는 4096×2048로 맞춘다.
     --큰텍스처면 8192×4096 scene_8k.webp도 쓴다(데스크톱과 VR 기기가 4K를 먼저 보인 뒤 바꿔 받는 판, 12-13 고해상도굽기.py의 8K 판).
     맞춘 값은 meta.json에 쓴다.

받은 시차 원본은 <결 폴더>/_원본/ 에 둔다(다시 맞출 때 스페이스를 또 부르지 않게 --깊이로 넘긴다).
"""
import argparse
import json
import math
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

NEAR = 1.0
FAR = 120.0
파노라마_격자 = (512, 256)
정면_격자폭 = 480
파노라마_텍스처 = (4096, 2048)


def 시차받기(그림: Path, 받을곳: Path, 파노라마: bool):
    from gradio_client import Client, handle_file
    from huggingface_hub import get_token

    받을곳.mkdir(parents=True, exist_ok=True)
    보낼것 = 그림
    덧폭 = 0
    임시 = None
    원본폭 = Image.open(그림).size[0]
    if 파노라마:
        im = Image.open(그림).convert('RGB')
        W, H = im.size
        덧폭 = W // 4
        넓게 = Image.new('RGB', (W + 2 * 덧폭, H))
        넓게.paste(im.crop((W - 덧폭, 0, W, H)), (0, 0))
        넓게.paste(im, (덧폭, 0))
        넓게.paste(im.crop((0, 0, 덧폭, H)), (덧폭 + W, 0))
        임시 = tempfile.NamedTemporaryFile(suffix='.png', delete=False)
        임시.close()
        넓게.save(임시.name)
        보낼것 = Path(임시.name)
    client = Client('depth-anything/Depth-Anything-V2', token=get_token(), verbose=False, download_files=str(받을곳))
    답 = client.predict(handle_file(str(보낼것)), api_name='/on_submit')
    # 답: [(원본, 색 시차), 회색 판 경로, 16비트 원값 경로]
    shutil.copyfile(Path(답[1]), 받을곳 / '시차_8비트.png')
    shutil.copyfile(Path(답[2]), 받을곳 / '시차_16비트원값.png')
    (받을곳 / '덧폭.json').write_text(json.dumps({'덧폭': 덧폭, '원본폭': 원본폭}), encoding='utf-8')
    if 임시:
        Path(임시.name).unlink(missing_ok=True)
    return 받을곳


def 시차읽기(원본: Path, 크기):
    raw = np.array(Image.open(원본 / '시차_16비트원값.png')).astype(np.float64)
    폭 = float(raw.max() - raw.min())
    if 폭 > 255:
        시차 = raw
        출처 = f'16비트 원값(폭 {폭:.0f}단계)'
    else:
        시차 = np.array(Image.open(원본 / '시차_8비트.png').convert('L')).astype(np.float64)
        출처 = f'8비트 판(원값 폭 {폭:.0f}단계라 8비트가 더 촘촘함)'
    덧 = {'덧폭': 0}
    if (원본 / '덧폭.json').exists():
        덧 = json.loads((원본 / '덧폭.json').read_text(encoding='utf-8'))
    if 덧['덧폭']:
        # 넓힌 그림 기준 시차에서 원본 자리만 잘라낸다
        전체 = 덧['원본폭'] + 2 * 덧['덧폭']
        w = 시차.shape[1]
        시차 = 시차[:, round(w * 덧['덧폭'] / 전체):round(w * (덧['덧폭'] + 덧['원본폭']) / 전체)]
    if 시차.shape[::-1] != tuple(크기):
        시차 = np.array(Image.fromarray(시차.astype(np.float32), mode='F').resize(크기, Image.BICUBIC)).astype(np.float64)
    return 시차, 출처


def 직선맞춤(x, y):
    a, b = np.polyfit(x, y, 1)
    if a <= 0:
        raise SystemExit(f'바닥 띠에서 가까울수록 시차가 커지지 않는다(기울기 {a:.4f}) — 바닥 띠가 비어 있는지 그림을 본다')
    잔차 = y - (a * x + b)
    return float(a), float(b), float(np.sqrt(np.mean(잔차 ** 2)))


def 정면맞춤(시차, 시야도, 눈높이):
    H, W = 시차.shape
    f = (W / 2) / math.tan(math.radians(시야도) / 2)
    시작 = int(H * 0.88)
    행 = np.arange(시작, H).astype(np.float64)
    행값 = np.median(시차[시작:H, int(W * 0.1):int(W * 0.9)], axis=1)
    # 한 직선으로는 지평선과 b를 함께 풀 수 없으니 지평선 행은 짜임(위에서 55%)으로 두고 a와 b를 푼다
    지평선 = H * 0.55
    a, b, rms = 직선맞춤((행 - 지평선) / (눈높이 * f), 행값)
    return (시차 - b) / a, {'a': a, 'b': b, 'rms': rms, '지평선행': 0.55, 'f': f}


def 파노라마맞춤(시차, 눈높이):
    """모델은 360도 그림도 보통 사진처럼 읽어, 바닥 시차가 sin(위도)가 아니라 「지평선 아래 각도」에 곧게 비례한다(12-12 실측:
    위도 -30도~-80도에서 10도마다 82~83씩 고르게 오름). 그래서 바닥 띠에서 시차 = k·(아래 각도) + c 를 풀고,
    어떤 시차든 「같은 시차를 가진 바닥 자리의 수평 거리」로 읽는다. 서 있는 물체는 발 딛은 자리의 거리를 갖는다.
    아주 먼 쪽(아래 각도 5도, 약 18 m 너머)은 시차 0이 무한히 먼 곳이 되도록 역거리를 시차에 비례해 줄인다."""
    H, W = 시차.shape
    위도 = (0.5 - (np.arange(H) + 0.5) / H) * math.pi  # 행마다, 위가 +
    띠 = (위도 <= math.radians(-36)) & (위도 >= math.radians(-66))
    아래각 = np.degrees(-위도[띠])
    k, c, rms = 직선맞춤(아래각, np.median(시차[띠, :], axis=1))
    # 바닥 직선이 시차 0에 닿는 각도보다 넉넉히 아래에서 먼쪽 규칙으로 넘어가야 하늘이 가까이 내려앉지 않는다(B 결은 7.5도에서 0)
    각1 = max(5.0, -c / k + 2.5)
    v1 = k * 각1 + c
    각 = np.clip((시차 - c) / k, 각1, 89.0)
    수평역 = np.tan(np.radians(각)) / 눈높이
    먼쪽 = 시차 < v1
    수평역 = np.where(먼쪽, (math.tan(math.radians(각1)) / 눈높이) * np.clip(시차, 0, None) / max(v1, 1e-6), 수평역)
    # 수직 면이라 보고 수평 거리를 광선 거리로: 광선 역거리 = 수평 역거리 · cos(위도)
    역 = 수평역 * np.cos(위도)[:, None]
    바닥 = np.clip(np.sin(-위도) / 눈높이, 0, None)[:, None] * np.ones((1, W))
    t = np.clip((math.radians(-58) - 위도) / math.radians(10), 0, 1)[:, None]
    역 = 역 * (1 - t) + 바닥 * t
    return 역, {'k_도당': k, 'c': c, 'rms': rms, '시차0각': -c / k, '바닥띠': '위도 -36도 ~ -66도',
               '먼쪽': f'아래 각도 {각1}도(약 {눈높이 / math.tan(math.radians(각1)):.0f} m) 너머는 시차에 비례',
               '발밑': '위도 -58도부터 -68도까지 계산한 바닥으로'}


def 이음매다듬기(그림: Image.Image, 비율=0.01, 결=0.012, 한도=14.0):
    """360도 그림의 왼쪽 끝과 오른쪽 끝 색이 어긋나면 등 뒤에 세로 금이 보인다. 두 끝을 한가운데 색으로 모으고,
    그 차이를 가로 폭의 1%(4096폭이면 41칸)에 걸쳐 서서히 풀어 준다. 모양이 어긋난 것은 고치지 못하고 색만 잇는다.
    차이는 끝 몇 칸을 평균한 뒤 위아래로 흐려(높이의 1.2%) 큰 덩어리 색만 남기고, 한 칸에 14단계까지만 옮긴다 —
    줄마다 날 차이를 그대로 옮기면 모양이 다른 자리(한쪽은 가지, 한쪽은 하늘)에 반투명 네모가 남는다(12-13 Fable 검수)."""
    a = np.asarray(그림).astype(np.float64)
    He, W = a.shape[:2]
    n = max(8, int(W * 비율))
    k = max(2, W // 2048)
    d = (a[:, :k].mean(axis=1) - a[:, -k:].mean(axis=1)) / 2.0
    σ = max(2.0, He * 결)
    r = int(σ * 3)
    커널 = np.exp(-0.5 * (np.arange(-r, r + 1) / σ) ** 2)
    커널 /= 커널.sum()
    채움 = np.pad(d, ((r, r), (0, 0)), mode='edge')
    d = np.stack([np.convolve(채움[:, c], 커널, mode='valid') for c in range(d.shape[1])], axis=1)
    d = np.clip(d, -한도, 한도)
    for k in range(n):
        w = 1.0 - k / n
        a[:, k] -= d * w
        a[:, W - 1 - k] += d * w
    a = 이음띠풀기(a)
    return Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8), 'RGB')


def 이음띠풀기(a, 비율=0.004, 한도=60.0):
    """큰 색을 맞춘 뒤에도 남는 한 칸짜리 세로 금(12-13 Gemini가 이어 그린 등 뒤 조각도 옛 끊김 자리에 옅은 줄이 남았다)을
    기울기로 지운다. 두 끝이 만나는 한 칸의 가로 기울기를 양옆 기울기의 평균으로 바꾸고, 이음 둘레 띠(가로 폭의 0.4%씩)
    안에서 포아송 방정식을 풀어 그 차이를 위아래 · 좌우로 고르게 나눈다. 띠 바깥과 맨 위 · 맨 아래 줄은 그대로 둔다."""
    from scipy.fft import dstn, idstn
    He, W = a.shape[:2]
    b = max(8, int(W * 비율))
    띠 = np.concatenate([a[:, W - b - 1:], a[:, :b + 1]], axis=1)  # 0과 2b+1 칸은 고정, 이음은 b와 b+1 칸 사이
    gx = 띠[:, 1:] - 띠[:, :-1]
    δ = np.clip(0.5 * (gx[:, b - 1] + gx[:, b + 1]) - gx[:, b], -한도, 한도)
    ny, nx = He - 2, 2 * b
    ky = np.arange(1, ny + 1)[:, None]
    kx = np.arange(1, nx + 1)[None, :]
    분모 = (2 * np.cos(np.pi * ky / (ny + 1)) - 2) + (2 * np.cos(np.pi * kx / (nx + 1)) - 2)
    for ch in range(띠.shape[2]):
        f = np.zeros((ny, nx))
        f[:, b - 1] = δ[1:-1, ch]
        f[:, b] = -δ[1:-1, ch]
        v = idstn(dstn(f, type=1) / 분모, type=1)
        띠[1:-1, 1:-1, ch] += v
    a = a.copy()
    a[:, W - b - 1:] = 띠[:, :b + 1]
    a[:, :b + 1] = 띠[:, b + 1:]
    return a


def main():
    p = argparse.ArgumentParser()
    p.add_argument('장면')
    p.add_argument('결폴더')
    p.add_argument('--파노라마', action='store_true')
    p.add_argument('--텍스처')
    p.add_argument('--시야', type=float, default=80.0)
    p.add_argument('--눈높이', type=float, default=1.6)
    p.add_argument('--깊이', help='받아 둔 시차 폴더(_원본) — 주면 스페이스를 부르지 않는다')
    p.add_argument('--큰텍스처', action='store_true', help='가로 8192 이상의 --텍스처로 scene_8k.webp도 쓴다(파노라마만)')
    a = p.parse_args()

    장면 = Path(a.장면)
    결 = Path(a.결폴더)
    결.mkdir(parents=True, exist_ok=True)
    원본 = Path(a.깊이) if a.깊이 else 시차받기(장면, 결 / '_원본', a.파노라마)

    그림 = Image.open(장면).convert('RGB')
    W, H = 그림.size
    시차, 출처 = 시차읽기(원본, (W, H))
    시차 = np.array(Image.fromarray(시차.astype(np.float32), mode='F').filter(ImageFilter.MedianFilter(5))).astype(np.float64)

    if a.파노라마:
        역깊이, 맞춤 = 파노라마맞춤(시차, a.눈높이)
        격자 = 파노라마_격자
    else:
        역깊이, 맞춤 = 정면맞춤(시차, a.시야, a.눈높이)
        격자 = (정면_격자폭, round(H * 정면_격자폭 / W))
    역깊이 = np.clip(역깊이, 1.0 / FAR, 1.0 / NEAR)

    작게 = np.array(Image.fromarray(역깊이.astype(np.float32), mode='F').resize(격자, Image.BOX)).astype(np.float64)
    정규 = (작게 - 1.0 / FAR) / (1.0 / NEAR - 1.0 / FAR)
    q = np.clip(np.round(정규 * 65535), 0, 65535).astype('<u2')
    (결 / 'depth.bin').write_bytes(q.tobytes())
    Image.fromarray(np.clip(정규 ** 0.5 * 255, 0, 255).astype(np.uint8), 'L').save(결 / 'depth_preview.png', optimize=True)

    # 업스케일 Space(12-12 시험)는 솔리오의 11도트 LED 눈을 덩어리로 뭉갰다. 정본 눈을 지키려고 원본을 Lanczos로 키우고
    # 살짝만 날을 세운다. --텍스처는 눈을 지키는 업스케일본이 생길 때만 쓴다
    텍스처 = Image.open(a.텍스처).convert('RGB') if a.텍스처 else 그림
    if a.파노라마 and 텍스처.size != 파노라마_텍스처:
        키움 = 텍스처.size[0] < 파노라마_텍스처[0]
        텍스처 = 텍스처.resize(파노라마_텍스처, Image.LANCZOS)
        if 키움:
            텍스처 = 텍스처.filter(ImageFilter.UnsharpMask(radius=2.2, percent=55, threshold=3))
    if a.파노라마:
        텍스처 = 이음매다듬기(텍스처)
    텍스처.save(결 / 'scene.webp', 'WEBP', quality=88, method=6)
    큰판 = None
    if a.파노라마 and a.큰텍스처:
        큰 = Image.open(a.텍스처).convert('RGB') if a.텍스처 else 그림
        if 큰.size[0] < 8192:
            raise SystemExit('--큰텍스처는 가로 8192 이상의 --텍스처가 있어야 한다')
        if 큰.size != (8192, 4096):
            큰 = 큰.resize((8192, 4096), Image.LANCZOS)
        큰 = 이음매다듬기(큰)
        큰.save(결 / 'scene_8k.webp', 'WEBP', quality=84, method=6)
        큰판 = list(큰.size)
    (결 / 'depth.png').unlink(missing_ok=True)

    깊이m = 1.0 / 역깊이
    meta = {
        'projection': 'equirect' if a.파노라마 else 'perspective',
        'image': [W, H],
        'texture': list(텍스처.size),
        'textureHi': 큰판,
        'grid': list(격자),
        'hfovDeg': None if a.파노라마 else a.시야,
        'eyeHeight': a.눈높이,
        'near': NEAR, 'far': FAR,
        'depthEncoding': 'uint16 little-endian, 정규 역깊이(0 = far, 65535 = near), 행은 위에서 아래',
        'source': 출처,
        'fit': {k: (round(v, 6) if isinstance(v, float) else v) for k, v in 맞춤.items()},
        'depthMeters': {
            'p05': round(float(np.percentile(깊이m, 5)), 2),
            'median': round(float(np.median(깊이m)), 2),
            'p95': round(float(np.percentile(깊이m, 95)), 2),
        },
    }
    (결 / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    sys.exit(main())
