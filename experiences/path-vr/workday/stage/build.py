"""일터 고르기 화면의 큰 무대를 웹에 싣는 크기로 다시 만든다.

    python -X utf8 experiences/path-vr/workday/stage/build.py [--보관함 <구운 판 폴더>] [--다시]

구운 원본(1600×1200 끝 그림 jpg, 클립 mp4, 고르는 칸 물건 png)은 공개 저장소에 두지 않고 보관함에만 둔다
(docs/디자인/PATH_일터체험_입체_20261205/README.md). 이 도구는 보관함 판의 manifest.json(s1)을 읽어
이 폴더에 아래를 만든다.

    manifest.json              화면이 읽는 무대 목록(일터마다 끝 그림, 클립, 물건, 방 상자, 장면이 켜지는 때)
    <일터>-end-1600.webp        불 켠 끝 모습(넓은 화면과 화소가 촘촘한 화면)
    <일터>-end-1200.webp        같은 그림의 작은 판(휴대폰과 보통 PC)
    <일터>-pick.webp            고르는 칸의 물건, 쉬는 모습(288px, 투명 바탕)
    <일터>-pick-lit.webp        고른 모습
    <일터>-1600.mp4, -1200.mp4  고르면 한 번 도는 클립(소리 없음, 처음부터 바로 재생되게 앞에 색인을 둔다)

mp4는 저장소가 받지 않으므로(.gitignore *.mp4) 공개 묶음을 만들 사본마다 이 도구를 한 번 돌린다.
webp와 manifest.json은 저장소에 올린다. 이미 만든 파일은 원본보다 새것이면 건너뛴다(--다시로 모두 다시).
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
VAULT = Path('C:/Users/q1212/Documents/SYNK-보관함/조사/디자인참고_20261106/PATH일터체험_입체_20261205/시안/다')
SIZES = (1600, 1200)
PICK = 288
SCHEMA = 'synk-workday-stage/1'

# 끝 그림을 소리 내어 읽어 줄 때의 말. 구운 끝 모습(불이 켜지고 몽글이 다섯째 자리에 선 모습)을 적는다.
ALT = {
    'hotel-front': '불이 켜진 호텔 프런트 미니어처 방. 남색 프런트 데스크 위에 탁상등과 모니터, 종이 있고, 데스크 옆에 노란 여행 가방, 오른쪽에 로비 소파가 놓여 있다. 몽글이 데스크 앞에 서 있다.',
    'trade-office': '불이 켜진 해외영업과 무역 사무실 미니어처 방. 벽 화면에 크레인이 선 항구가 보이고, 책상 모니터에 뱃길 선이 그어져 있으며, 앞쪽에 둥근 회의 탁자와 의자 둘이 놓여 있다. 몽글이 책상 앞에 서 있다.',
    'care-home': '불이 켜진 요양원 생활실 미니어처 방. 초록 이불을 덮은 침대와 창가의 찻잔, 책상 위의 작은 인쇄기, 안락의자가 있다. 몽글이 침대 앞에 서 있다.',
    'duty-free': '불이 켜진 면세점 화장품 매장 미니어처 방. 화장품이 놓인 진열장과 유리 진열대, 빨간 쇼핑백이 놓인 계산대가 있다. 몽글이 계산대 앞에 서 있다.',
}


# 일터 색: 고른 일터의 장면 줄이 켜질 때 왼쪽 줄을 채우는 색(workday.css의 청금석, 바다, 초록, 산호).
COLOR = {'hotel-front': '#3D6BC9', 'trade-office': '#2A8C82', 'care-home': '#7DB45A', 'duty-free': '#F96859'}


def fresh(target: Path, source: Path, again: bool) -> bool:
    return not again and target.exists() and target.stat().st_mtime >= source.stat().st_mtime


def still(source: Path, target: Path, width: int, again: bool):
    if fresh(target, source, again):
        return
    image = Image.open(source).convert('RGB')
    if image.width != width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    image.save(target, 'WEBP', quality=86, method=6)


def pick(source: Path, target: Path, again: bool):
    if fresh(target, source, again):
        return
    image = Image.open(source).convert('RGBA').resize((PICK, PICK), Image.LANCZOS)
    image.save(target, 'WEBP', quality=88, method=6)


def clip(source: Path, target: Path, width: int, height: int, again: bool):
    if fresh(target, source, again):
        return
    scale = [] if width == 1600 else ['-vf', f'scale={width}:{height}:flags=lanczos']
    temp = target.with_suffix('.part.mp4')
    command = ['ffmpeg', '-v', 'error', '-y', '-i', str(source), '-an', *scale, '-c:v', 'libx264', '-preset', 'slow', '-crf', '22',
               '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', str(temp)]
    subprocess.run(command, check=True)
    os.replace(temp, target)


def main():
    parser = argparse.ArgumentParser(description='일터 고르기 무대를 웹 크기로 만든다')
    parser.add_argument('--보관함', dest='vault', default=str(VAULT))
    parser.add_argument('--다시', dest='again', action='store_true')
    args = parser.parse_args()
    vault = Path(args.vault)
    baked = json.loads((vault / 'manifest.json').read_text(encoding='utf-8'))['s1']
    width, height = baked.get('w', 1600), baked.get('h', 1200)
    rooms = {}
    for job in baked['order']:
        hero, picks = baked['hero'][job], baked['picks'][job]
        for size in SIZES:
            still(vault / hero['end'], HERE / f'{job}-end-{size}.webp', size, args.again)
            clip(vault / hero['clip'], HERE / f'{job}-{size}.mp4', size, round(height * size / width), args.again)
        pick(vault / picks['idle'], HERE / f'{job}-pick.webp', args.again)
        pick(vault / picks['lit'], HERE / f'{job}-pick-lit.webp', args.again)
        rooms[job] = {
            'end': {str(size): f'{job}-end-{size}.webp' for size in SIZES},
            'clip': {str(size): f'{job}-{size}.mp4' for size in SIZES},
            'pick': f'{job}-pick.webp',
            'lit': f'{job}-pick-lit.webp',
            'alt': ALT[job],
            'color': COLOR[job],
            'rect': hero['rect'],
            'dots': hero['dots'],
            **({'act': hero['act']} if hero.get('act') else {}),
        }
    manifest = {'schema': SCHEMA, 'w': width, 'h': height, 'bg': baked.get('bg', '#f7f7f4'), 'rooms': rooms}
    (HERE / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    total = sum(path.stat().st_size for path in HERE.iterdir() if path.suffix in ('.webp', '.mp4'))
    print(f'무대 {len(rooms)}개, 파일 {sum(1 for p in HERE.iterdir() if p.suffix in (".webp", ".mp4"))}개, {total / 1048576:.1f}MB → {HERE}')


if __name__ == '__main__':
    sys.exit(main())
