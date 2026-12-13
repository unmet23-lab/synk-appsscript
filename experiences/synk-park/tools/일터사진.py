"""일터 안내판 사진 — synk.im 실사 VR 일터마다 그 체험 안의 현장 사진을 안내판 칸 크기로 줄여 쓴다(2026-12-13).

  python -I experiences/synk-park/tools/일터사진.py

처음에는 실사 VR 일터 카드(experiences/path-vr-hub/assets/cards)를 썼는데, 카드마다 직원 한 사람이 책상 뒤에서 정면을 보고 서 있어
여덟 칸이 같은 얼굴처럼 보였다(12-13 여덟째 카본 맹검 C065). 그래서 일곱 곳은 그 체험의 사람 없는 현장 사진(VR 방의 벽 그림,
호텔은 프런트 장소 그림)을 쓰고, 면접은 면접관 세 사람이 마주 앉은 것이 곧 현장이라 카드 그대로 둔다.

안내판 칸은 넓은 화면에서 가로 약 164px(폰 157px)이라 두 배 밀도인 336×189로 줄여 assets/work/<id>.webp에 쓴다.
원본은 한 장에 100KB 남짓이라 그대로 걸면 안내판을 열 때마다 1MB 가까이 받는다. 줄이면 여덟 장이 100KB 안쪽이다.
"""
import sys
from pathlib import Path

from PIL import Image

뿌리 = Path(__file__).resolve().parents[1]
체험 = 뿌리.parent
출력 = 뿌리 / 'assets' / 'work'
# 일터마다 그 일터의 주된 일자리(카운터, 책상, 진열대)가 보이는 현장 사진
원본 = {
    'hotel': 체험 / 'path-vr' / 'workday' / 'jobs' / 'hotel-front' / 'places' / 'front.jpg',
    'cafe': 체험 / 'path-cafe-vr' / 'assets' / 'cinema' / 'wall_rear.webp',
    'airport': 체험 / 'path-airport-vr' / 'assets' / 'cinema' / 'wall_right.webp',
    'startup': 체험 / 'path-startup-vr' / 'assets' / 'cinema' / 'wall_right.webp',
    'medical': 체험 / 'path-medical-vr' / 'assets' / 'cinema' / 'wall_rear.webp',
    'care': 체험 / 'path-vr-hub' / 'assets' / 'cards' / 'care.webp',
    'trade': 체험 / 'path-trade-vr' / 'assets' / 'cinema' / 'wall_rear.webp',
    'kbeauty': 체험 / 'path-kbeauty-vr' / 'assets' / 'cinema' / 'wall_rear.webp',
}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    출력.mkdir(parents=True, exist_ok=True)
    합 = 0
    for id_, p in 원본.items():
        im = Image.open(p).convert('RGB')
        w, h = im.size
        # 16:9가 아닌 원본은 가운데를 16:9로 자른다
        if abs(w / h - 16 / 9) > 0.01:
            nh = round(w * 9 / 16)
            if nh <= h:
                im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
            else:
                nw = round(h * 16 / 9)
                im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        im = im.resize((336, 189), Image.LANCZOS)
        q = 출력 / f'{id_}.webp'
        im.save(q, 'WEBP', quality=80, method=6)
        합 += q.stat().st_size
        print(f'{id_}: {p.relative_to(체험).as_posix()} {w}×{h} → 336×189, {q.stat().st_size // 1024}KB')
    print(f'모두 {합 // 1024}KB')


if __name__ == '__main__':
    main()
