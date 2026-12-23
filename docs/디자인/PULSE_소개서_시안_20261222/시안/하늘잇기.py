# 4쪽: 두 팀 장면의 하늘을 위로 이어 세로 쪽 높이(320:720)에 맞춘다. 사람과 땅은 그대로 두고 빈 하늘만 늘린다.
# 사용: python 하늘잇기.py <장면.webp> <나갈 파일.webp>
# 큰 색은 맨 윗줄에서 이어지는 기울기를 차츰 줄여 가며 잇고, 비와 필름 결은 위쪽 255줄을 거울처럼 두 번 접어 잇는다.
import sys
import numpy as np
import cv2
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32)
H, W = a.shape[:2]
늘 = round(W * 720 / 320) - H
흐린 = cv2.GaussianBlur(a, (0, 0), 28, borderType=cv2.BORDER_REPLICATE)
결 = a - 흐린
기울기 = (흐린[120:150].mean(0) - 흐린[0:30].mean(0)) / 120
기울기 = cv2.GaussianBlur(기울기[None], (0, 0), 160, borderType=cv2.BORDER_REPLICATE)[0]
접음 = 늘 // 2
위 = np.empty((늘, W, 3), np.float32)
for d in range(1, 늘 + 1):
    y = d - 1 if d <= 접음 else 2 * 접음 - d
    위[늘 - d] = 흐린[0] - 기울기 * 350 * (1 - np.exp(-d / 350)) + 결[max(0, min(y, H - 1))]
나감 = np.clip(np.concatenate([위, a]), 0, 255)
Image.fromarray((나감 + .5).astype(np.uint8)).save(sys.argv[2], quality=92, method=5)
print(sys.argv[2], 나감.shape[1::-1], '이은 줄', 늘)
