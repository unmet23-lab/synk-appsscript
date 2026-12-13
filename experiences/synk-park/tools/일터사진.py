"""일터 안내판 사진 — synk.im 실사 VR 일터마다 그 체험에서 마주 보는 사람의 첫 장면을 안내판 칸 크기로 잘라 쓴다(2026-12-13).

  python -I experiences/synk-park/tools/일터사진.py

안내판 본문은 「손님과 동료를 마주 보고 응대해 봅니다」라서 사진도 카운터 너머 그 사람을 보여 준다. 두 번 고친 끝에 정한 길이다.
- 처음의 허브 카드(experiences/path-vr-hub/assets/cards)는 직원 한 사람이 정면을 보고 선 비슷한 얼굴이 여덟 칸에 되풀이됐다(12-13 여덟째 카본 맹검 C065).
- 사람 없는 현장 사진으로 바꾸니 본문의 「마주 보고」와 어긋나고 면접 한 칸만 사람이라 결이 깨졌다(같은 날 아홉째 맹검 C023).
그래서 체험마다 네 사람(poster_<이름>) 가운데 나이, 성별, 머리 모양, 옷차림이 옆 칸과 겹치지 않는 한 사람을 고르고(호텔은 체크아웃하는 어르신,
면접은 면접관 세 사람), 얼굴이 칸에서 읽히도록 사람 둘레를 16:9로 잘라 336×189 webp로 assets/work/<id>.webp에 쓴다.

안내판 칸은 넓은 화면에서 가로 약 164px(폰 157px)이라 두 배 밀도인 336×189로 줄인다. 원본은 한 장에 100KB 남짓이라
그대로 걸면 안내판을 열 때마다 1MB 가까이 받는다. 줄이면 여덟 장이 100KB 안쪽이다.
"""
import sys
from pathlib import Path

from PIL import Image

뿌리 = Path(__file__).resolve().parents[1]
체험 = 뿌리.parent
출력 = 뿌리 / 'assets' / 'work'
# 일터마다 (원본, (사람 가운데 x, 머리 y, 자를 폭 비율)). 비율은 원본 너비에 대한 것이고, 머리가 잘린 판의 위에서 30% 자리에 오게 자른다.
# 안내판은 두 칸씩 놓이므로 옆 칸과 성별이나 생김새가 겹치지 않게 골랐다
원본 = {
    'hotel': (체험 / 'path-vr' / 'workday' / 'jobs' / 'hotel-front' / 'places' / 'front-checkout.jpg', (0.7, 0.30, 0.66)),
    'cafe': (체험 / 'path-cafe-vr' / 'assets' / 'cinema' / 'poster_karin.webp', (0.52, 0.25, 0.66)),
    'airport': (체험 / 'path-airport-vr' / 'assets' / 'cinema' / 'poster_yuchan.webp', (0.57, 0.28, 0.66)),
    'startup': (체험 / 'path-startup-vr' / 'assets' / 'cinema' / 'poster_boni.webp', (0.55, 0.32, 0.66)),
    'medical': (체험 / 'path-medical-vr' / 'assets' / 'cinema' / 'poster_hangyeol.webp', (0.53, 0.33, 0.66)),
    'care': (체험 / 'path-vr-hub' / 'assets' / 'cards' / 'care.webp', (0.5, 0.36, 0.86)),
    'trade': (체험 / 'path-trade-vr' / 'assets' / 'cinema' / 'poster_minjae.webp', (0.5, 0.18, 0.66)),
    'kbeauty': (체험 / 'path-kbeauty-vr' / 'assets' / 'cinema' / 'poster_yunseul.webp', (0.53, 0.30, 0.66)),
}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    출력.mkdir(parents=True, exist_ok=True)
    합 = 0
    for id_, (p, (cx, hy, r)) in 원본.items():
        im = Image.open(p).convert('RGB')
        W, H = im.size
        w = round(W * r)
        h = round(w * 9 / 16)
        x0 = min(max(0, round(cx * W - w / 2)), W - w)
        y0 = min(max(0, round(hy * H - 0.3 * h)), H - h)
        im = im.crop((x0, y0, x0 + w, y0 + h)).resize((336, 189), Image.LANCZOS)
        q = 출력 / f'{id_}.webp'
        im.save(q, 'WEBP', quality=80, method=6)
        합 += q.stat().st_size
        print(f'{id_}: {p.relative_to(체험).as_posix()} {W}×{H}에서 {w}×{h} → 336×189, {q.stat().st_size // 1024}KB')
    print(f'모두 {합 // 1024}KB')


if __name__ == '__main__':
    main()
