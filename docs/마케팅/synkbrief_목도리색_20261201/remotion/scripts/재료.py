# synkbrief B80 목도리색 재료 — 2026-12-01 ChatGPT 보통 새 채팅 실험 E01(셀카 + 「얼굴은 그대로, 목도리 색만 …」)의 실제 화면과 받은 그림에서 조각을 오린다.
# 원본은 git 밖 C:/Users/q1212/ego/synkbrief-scarf-20261201/runs/E01/. 셀카는 GPT 이미지로 만든 가상 인물이다(편 폴더 시안/셀카_075339.png).
# 받은 그림은 세 칸(베이지 · 버건디 · 네이비)이 흰 줄(585~589 · 1175~1178)로 나뉜다. 얼굴 자리는 칸마다 2px씩 밀려 있어(재료 재기 12-01) 오른쪽 칸일수록 왼쪽에서 덜 자른다.
import json, sys
from PIL import Image
import numpy as np
R = 'C:/Users/q1212/ego/synkbrief-scarf-20261201/runs/E01'
OUT = sys.argv[1]
sizes = {}
def save(im, name):
    im.save(f'{OUT}/public/img/{name}.png'); sizes[name] = list(im.size)
grid = Image.open(f'{R}/E01_1.png').convert('RGB')
save(grid, 'grid')
W = 578
for name, x0 in [('p_beige', 4), ('p_burg', 589 + 2), ('p_navy', 1180 + 0)]:
    save(grid.crop((x0, 0, x0 + W, grid.height)), name)
selfie = Image.open('D:/SYNK-worktrees/SYNK-appsscript/funny-wozniak-7bfa6b/docs/마케팅/synkbrief_목도리색_20261201/시안/셀카_075339.png').convert('RGB')
save(selfie, 'selfie')
comp = Image.open(f'{R}/01_1_보내기전.png').convert('RGB')
c = comp.crop((0, 1580, comp.width, 2282)); save(c, 'compose')
# 보내기 단추 자리(조각 안 좌표) — 오른쪽 아래 흰 동그라미의 가운데
a = np.asarray(c).astype(int); H = a.shape[0]
m = (a.min(axis=2) > 225)
ys, xs = np.where(m[H - 160:, c.width - 200:])
sizes['_send'] = [int(xs.mean() + c.width - 200), int(ys.mean() + H - 160)]
res = Image.open(f'{R}/08_1_받은뒤.png').convert('RGB')
save(res.crop((0, 415, res.width, 1290)), 'chat_result')  # 보낸 말풍선과 받은 그림만(r1 첫 렌더에서 0.7배로 줄인 대화가 작고 아래가 비어, 머리 사진 칸을 빼고 0.93배로)
think = Image.open(f'{R}/02_1_받는중00.png').convert('RGB')
save(think.crop((0, 100, 975, 700)), 'chat_think')  # 오른쪽 스크롤 막대(x 약 990)를 뺀다
sizes['_bg'] = [int(v) for v in np.asarray(res)[5, res.width // 2]]
json.dump(sizes, open(f'{OUT}/src/sizes.json', 'w'), indent=1)
print(sizes)
