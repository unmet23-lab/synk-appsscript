# 다듬은 재료를 화면이 쓰는 가벼운 그림으로 담는다:  python 담기.py <재료 폴더> <시안/art>
import sys, os
from PIL import Image
M, A = sys.argv[1:3]
Image.open(M + '/달_투명.png').resize((896, 896), Image.LANCZOS).save(A + '/moon.webp', quality=90, method=6)
Image.open(M + '/가지.png').convert('RGB').save(A + '/twig.webp', quality=88, method=6)
print([(n, os.path.getsize(f'{A}/{n}') // 1024) for n in sorted(os.listdir(A))])
