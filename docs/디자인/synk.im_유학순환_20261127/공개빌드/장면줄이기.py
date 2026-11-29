# 다섯 쪽 첫 장면(공개본 assets/v11/in-1~5.webp, 1536×1024)에서 학생을 가운데 둔 4:3 조각을 잘라 메뉴 창 크기(400×300) webp로 줄인다.
#   python 장면줄이기.py <공개본 in-N.webp가 있는 폴더>
# 메뉴 창은 가장 넓을 때 176×136px(컴퓨터)이라, 2배 화면에서도 400×300이면 충분하다. 쪽마다 붙는 그림이 약 490KB에서 100KB 안쪽으로 준다.
import sys, os
from PIL import Image
SRC = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
# 학생 몸 가운데(그림 화소, 1536×1024). 둘레 장면이 조금 보이도록 1000×750을 잘라 400×300으로 줄인다
CENTER = {1: (1110, 460), 2: (804, 440), 3: (918, 470), 4: (900, 450), 5: (684, 460)}
W, H = 1000, 750
for n, (cx, cy) in CENTER.items():
    im = Image.open(os.path.join(SRC, f'in-{n}.webp')).convert('RGB')
    x0 = min(max(cx - W // 2, 0), im.width - W)
    y0 = min(max(cy - H // 2, 0), im.height - H)
    out = im.crop((x0, y0, x0 + W, y0 + H)).resize((400, 300), Image.LANCZOS)
    path = os.path.join(HERE, '장면', f's-{n}.webp')
    out.save(path, 'WEBP', quality=78, method=6)
    print(n, 'crop', (x0, y0), 'student-x', round((cx - x0) / W * 100), '%', os.path.getsize(path), 'bytes')
