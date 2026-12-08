# 사전예약 WORLD 칸: world-rec.cjs가 녹화한 프레임(30fps 8.6초)을 이음매 없는 8초 고리로 잇는다.
# 앞 0.6초(18장)를 뒤 0.6초와 겹쳐 섞고, 글자가 다 켜진 순간(84번째 프레임)부터 시작하게 돌린다.
# 그래서 영상을 받기 전에 보이는 첫 장면(world.webp)이 다 켜진 모습이 된다.
#   python -I experiences/synk-reserve/panels/world-loop.py <프레임 폴더> <고리 폴더> [시작 프레임]
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
L, D = 240, 18
START = int(sys.argv[3]) if len(sys.argv) > 3 else 84
OUT.mkdir(parents=True, exist_ok=True)
for f in OUT.glob("*.png"):
    f.unlink()


def load(i):
    return np.asarray(Image.open(SRC / f"f{i:04d}.png").convert("RGB")).astype(np.float32)


for j in range(L):
    i = (j + START) % L
    if i < D:
        w = i / D
        px = load(L + i) * (1 - w) + load(i) * w
    else:
        px = load(i)
    Image.fromarray(np.clip(px + 0.5, 0, 255).astype(np.uint8)).save(OUT / f"o{j:04d}.png", compress_level=1)
print("고리", L, "프레임, 시작", START)
