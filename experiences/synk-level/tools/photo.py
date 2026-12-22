# 문의 사진 다섯 장(겨울, 4월, 5월, 7월, 10월)과 공부 화면의 장소 사진(room-<이름>)을 화면용 두 크기로 짓는다. 원본은 tools/photo/, 결과는 img/.
#   python -X utf8 experiences/synk-level/tools/photo.py [결과 폴더]
# 장소 사진은 왼쪽 위(가로 60%, 세로 48%)가 밝고 잔잔한 벽이어야 한다. 이름은 lib/stage.mjs의 ROOMS에 있는 것만 쓴다.
# 다섯 장은 같은 자리에서 찍은 한 구도다(지붕선, 오른쪽 나무의 자리는 lib/stage.mjs). 구도가 다른 사진을 더하면 그 값도 고친다.
# 하늘에는 검은 글이 선다. 글이 설 자리가 어두우면 짓지 않고 멈춘다(LIFT로 하늘빛만 흰빛 쪽으로 옮긴다).
import os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT = os.path.join(HERE, 'photo'), sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'img')
SIZE = (2048, 1536)
LIFT = {'winter': 0.0, 'april': 0.0, 'may': 0.0, 'july': 0.0, 'october': 0.0}
CROP = {'room-classroom': (.02, .08, .92), 'room-department': (.0, .075, .925), 'room-hallway': (.03, .075, .925)}   # 천장 선이 위 띠와 엇갈려 보이는 방은 그 아래에서 자른다(왼쪽, 위, 남길 만큼)
BRIGHT = {'room-professor': .90, 'room-library': .94, 'room-hallway': .97}   # 벽 구석이 어두운 방은 사진 전체를 이만큼 밝힌다(1보다 작을수록 밝다)
INK = 0.003                                   # #0a0a0a의 밝기


def light(A):
    """사람 눈의 밝기(0~1)"""
    c = A / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return c @ np.array([.2126, .7152, .0722])


def lift(A, k):
    """하늘빛만 흰빛 쪽으로 옮긴다. 지붕선으로 내려갈수록 덜 옮겨 이음매가 없다"""
    if not k:
        return A
    y = np.linspace(0, 1, A.shape[0])[:, None, None]
    fall = np.clip((.56 - y) / .22, 0, 1)
    blue = np.clip((A[..., 2:] - A[..., :1]) / 40, 0, 1)      # 파란 곳(하늘)만. 벽돌과 잎은 그대로 둔다
    return A + (np.array([237., 246., 255.]) - A) * k * fall * blue


def one(name):
    im = Image.open(os.path.join(SRC, f'{name}.webp')).convert('RGB')
    assert im.size == SIZE, f'{name}: {im.size}'
    if name in CROP:
        x, y, k = CROP[name]
        im = im.crop((round(x * SIZE[0]), round(y * SIZE[1]), round((x + k) * SIZE[0]), round((y + k) * SIZE[1]))).resize(SIZE, Image.LANCZOS)
    A = np.clip(lift(np.asarray(im, float), LIFT.get(name, 0.0)), 0, 255)
    A = 255 * (A / 255) ** BRIGHT.get(name, 1.0)
    sky = light(A[int(SIZE[1] * .06):int(SIZE[1] * .47), :int(SIZE[0] * .62)])
    least = (np.percentile(sky, 1) + .05) / (INK + .05)
    assert least >= 4.5, f'{name}: 글이 설 하늘이 어둡다(대비 {least:.1f})'
    big, sizes = Image.fromarray(np.rint(A).astype(np.uint8)), []
    for w, q in ((2048, 80), (1200, 80)):
        small = big if w == SIZE[0] else big.resize((w, w * SIZE[1] // SIZE[0]), Image.LANCZOS)
        path = os.path.join(OUT, f'{name}-{w}.webp')
        small.save(path, 'WEBP', quality=q, method=6)
        sizes.append(f'{w} {os.path.getsize(path) // 1000}KB')
    return f'{name}: {", ".join(sizes)}, 글 자리의 대비 {least:.1f}'


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name in [*LIFT, *sorted(f[:-5] for f in os.listdir(SRC) if f.startswith('room-') and f.endswith('.webp'))]:
        print(one(name))
