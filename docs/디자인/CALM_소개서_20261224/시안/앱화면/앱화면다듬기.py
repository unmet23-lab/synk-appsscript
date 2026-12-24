# python 앱화면다듬기.py <앱찍기.cjs가 찍은 폴더>  → ../그림/app-*.webp. 찍은 앱 화면 다섯 장을 쪽에 앉힐 수 있게 다듬는다(그림을 새로 그리지 않는다)
#   숨: 화면을 36px 내리고 위를 바탕색으로 채운다. 큰 한 줄이 설 자리다
#   끝: 바닥 빛이 잘린 자국이 보이지 않게, 자르는 자리의 양옆에서 어두운 빛만 바탕색으로 스며들게 한다
import sys, os
import numpy as np
from PIL import Image
D = os.path.abspath(sys.argv[1]); os.chdir(os.path.dirname(os.path.abspath(__file__)))
BG = (10, 10, 10)
def 내기(im, n): im.save(f'../그림/app-{n}.webp', quality=95, method=6); print(n, im.size)
읽기 = lambda n: Image.open(f'{D}/{n}.png').convert('RGB')
s = 읽기('pc-session-a'); o = Image.new('RGB', s.size, BG); o.paste(s.crop((0, 0, s.width, s.height - 72)), (0, 72)); 내기(o, '숨')
내기(읽기('pc-home-reset'), '첫화면'); 내기(읽기('ph-session'), '휴대폰'); 내기(읽기('pc-records'), '기록')
a = np.asarray(읽기('pc-done-4')).astype(np.float32); x = np.arange(a.shape[1]) / 2
k = np.clip((x - 420) / 44, 0, 1) * np.clip((1272 - x) / 40, 0, 1); k = (k * k * (3 - 2 * k))[None, :, None]
어둠 = a.max(-1, keepdims=True) < 40; 내기(Image.fromarray(np.where(어둠, np.array(BG) + (a - np.array(BG)) * k, a).round().clip(0, 255).astype(np.uint8)), '끝')
