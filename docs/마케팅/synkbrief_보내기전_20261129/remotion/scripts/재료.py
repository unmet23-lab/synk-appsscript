# synkbrief B78 「보내기 전에 받는 사람이 되어 읽어 줘」 화면 재료 — 2026-11-29 ChatGPT 임시 채팅(휴대폰 크기 430x932 · 배율 2.5 · 어두운 화면)에
# 실제로 보낸 실험 E06 한 대화의 화면에서 잘라 public/img/에 둔다. 원본 화면은 git 밖 %USERPROFILE%/ego/synkbrief-send-20261129/runs/E06/.
#   f/  보내는 동안 찍은 화면(보내기 전 입력 칸 · 받는 중 · 줄인 한 줄)   g/  다 쓴 대화를 위에서 아래로 훑어 찍은 화면과 글 조각
# 값과 글은 바꾸지 않는다. 자르기와 「보낸 문자 본문만 든 말풍선」(아래 두 줄 「칭찬 말고 …」를 빼고 그 말풍선의 실제 아랫변 줄을 이어 붙임)만 한다.
# 쓰는 법: python -I -X utf8 scripts/재료.py  (remotion 폴더에서)
import json, os
from PIL import Image

SRC = os.path.join(os.path.expanduser('~'), 'ego', 'synkbrief-send-20261129', 'runs', 'E06')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'img')
os.makedirs(OUT, exist_ok=True)
sizes = {}


def save(name, im):
    im = im.convert('RGB')
    im.save(os.path.join(OUT, f'{name}.png'))
    sizes[name] = [im.size[0], im.size[1]]


def load(rel):
    return Image.open(os.path.join(SRC, rel)).convert('RGB')


# 1. 보내기 전 — 입력 칸에 붙여 넣은 긴 문자와 보내기 단추(화면 y 1555~2280)
f001 = load('f/001_1_보내기전.png')
save('compose', f001.crop((0, 1540, 1075, 2290)))
# 보내기 단추 가운데(조각 좌표) — 화면 (968, 2204) → 조각 (968, 664)
SEND = [968, 2204 - 1540]

# 2. 보낸 말풍선 전체(문자 여섯 문장 + 빈 줄 + 붙인 한 줄) — 글 조각 그대로
bub = load('g/조각3_보낸말풍선.png')
save('sent', bub)
# 붙인 한 줄 두 줄(「칭찬 말고, 이걸 받은 사람이 되어 / 첫 느낌을 말해 줘.」)이 시작하는 원본 y
ASK_Y = 1089

# 3. 「전」 — 보낸 문자 본문만 든 말풍선: 본문 열다섯 줄(위~1005) + 그 말풍선의 실제 아랫변(1200~끝)
top = bub.crop((0, 0, bub.size[0], 1005))
bottom = bub.crop((0, 1200, bub.size[0], bub.size[1]))
before = Image.new('RGB', (bub.size[0], top.size[1] + bottom.size[1]), (14, 14, 14))
before.paste(top, (0, 0))
before.paste(bottom, (0, top.size[1]))
save('before', before)

# 4. 받은 첫 느낌 — 다 쓴 대화의 둘째 훑기 화면(스크롤 360)
g1 = load('g/001_훑기_00360.png')
save('ans1', g1.crop((34, 630, 1044, 1110)))  # 좌우 빈 여백을 덜어 글을 크게(첫 컷 검사 v1 「글씨가 작다」)
#  # 「내가 팀장이라면 … 당황스럽고 조금 부담스러울 것 같아.」 · 「속으로는 …」 · 「“아, … 어떻게 답해야 하지?”」
save('ans2', g1.crop((34, 1150, 1044, 1750)))
#  # 「특히 다음 표현에서 …」와 세 줄
# ans2 안에서 둘째 줄(「이런 일이 또 생기면 일할 맛이 안 날 것 같습니다.」 → 경고하거나 압박하는 느낌.)의 위아래(조각 좌표)
WARN = [1425 - 1150, 1552 - 1150]

# 5. 같은 대화에 이어 보낸 한 줄과 받은 한 줄(글쓰기 칸)
save('bub2', load('g/조각2_둘째말풍선.png'))
save('one', load('g/조각2_줄인한줄.png'))

sizes['_bg'] = [14, 14, 14]
sizes['_send'] = SEND
sizes['_askY'] = [ASK_Y, 0]
sizes['_warn'] = WARN
with open(os.path.join(HERE, '..', 'src', 'sizes.json'), 'w', encoding='utf-8') as fp:
    json.dump(sizes, fp, ensure_ascii=False, indent=1)
print(json.dumps(sizes, ensure_ascii=False))
