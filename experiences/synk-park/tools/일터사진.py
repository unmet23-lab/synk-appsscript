"""일터 안내판 사진 — synk.im 실사 VR 일터 카드(experiences/path-vr-hub/assets/cards, 현장 스틸)를 안내판 칸 크기로 줄여 쓴다(2026-12-13).

  python -I experiences/synk-park/tools/일터사진.py

안내판 칸은 넓은 화면에서 가로 약 164px(폰 157px)이라 두 배 밀도인 336×189로 줄여 assets/work/<id>.webp에 쓴다.
원본은 한 장에 36~148KB라 그대로 걸면 안내판을 열 때마다 0.8MB를 받는다. 줄이면 여덟 장이 100KB 안쪽이다.
"""
import sys
from pathlib import Path

from PIL import Image

뿌리 = Path(__file__).resolve().parents[1]
원본 = 뿌리.parent / 'path-vr-hub' / 'assets' / 'cards'
출력 = 뿌리 / 'assets' / 'work'
일터 = ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care']


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    출력.mkdir(parents=True, exist_ok=True)
    합 = 0
    for id_ in 일터:
        im = Image.open(원본 / f'{id_}.webp').convert('RGB')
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
        p = 출력 / f'{id_}.webp'
        im.save(p, 'WEBP', quality=80, method=6)
        합 += p.stat().st_size
        print(f'{id_}: {w}×{h} → 336×189, {p.stat().st_size // 1024}KB')
    print(f'모두 {합 // 1024}KB')


if __name__ == '__main__':
    main()
