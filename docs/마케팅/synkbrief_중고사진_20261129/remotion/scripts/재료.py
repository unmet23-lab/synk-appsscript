# synkbrief B76 「중고거래 사진 올리기 전에」 재료 — 사진 셋과 ChatGPT 실제 화면 조각을 public/img로, 크기와 자리를 src/sizes.json으로.
# 화면은 2026-11-29 ChatGPT 임시 채팅(휴대폰 크기 430×932 · 배율 2.5 · 어두운 화면)에 실제로 보낸 세 대화다.
#   E05 = 처음 찍은 사진(꾸민 가짜 송장 · 가짜 고지서 · 창밖 간판) · A03 = 세 곳을 모자이크한 같은 사진 · R03 = 커튼 치고 다시 찍은 사진(모두 휴대폰 폭 360)
# 원본 화면은 편 폴더 g/(고른 장)와 git 밖 %USERPROFILE%/ego/synkbrief-usedphoto-20261129/runs/에 있다.
#   python -I -X utf8 scripts/재료.py   (remotion 폴더에서)
import json
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REM = os.path.dirname(HERE)
EP = os.path.dirname(REM)
OUT = os.path.join(REM, 'public', 'img')
os.makedirs(OUT, exist_ok=True)
sizes = {}


def put(name, im):
    im = im.convert('RGB')
    im.save(os.path.join(OUT, name + '.png'))
    sizes[name] = [im.width, im.height]


def load(rel):
    return Image.open(os.path.join(EP, rel))


# 사진 셋(1024×1536) — 같은 크기, 같은 자리에 둔다(전후)
put('photo', load('시안/전_사진.png'))
put('mosaic', load('시안/가린_사진.png'))
put('curtain', load('시안/후_사진.png'))
# 사진 속 단서 자리(사진 좌표) — ChatGPT가 짚은 세 곳 · 가린 뒤 짚은 창밖
sizes['_spots'] = {
    'label': [836, 738, 1020, 862],   # 택배 상자 송장(받는 분 · 도로명 · 동 호수)
    'bill': [0, 660, 192, 782],       # 관리비 고지서(아파트 · 동 호수)
    'sign': [100, 195, 258, 296],     # 창밖 약국 · 상가 간판
    'window': [0, 0, 650, 600],       # 가린 뒤에도 남은 창밖 풍경
}

# 보내기 전 입력 칸(사진 + 한 줄) — 실제 화면 조각(E05 · 휴대폰 폭 360 · 배율 3), 보내기 단추 자리
# 이해 시험 r2에서 셋이 「받은 답 화면의 글이 작다」를 짚어(430 폭 화면), 받은 답 세 칸과 입력 칸을 360 폭으로 다시 보낸 대화(E05 · A03 · R03)로 바꿨다.
put('compose', load('g/E05_입력칸.png'))
sizes['_send'] = [903, 735]

# 받은 답 — E05 「단서가 3곳 있습니다」 + ①②③ · A03 「단서가 여전히 남아 있습니다 … 창밖 풍경」 + 높음 두 줄 · R03 「특정하기는 어렵습니다」 + 낮음 줄
put('ans1', load('g/E05_답.png').crop((54, 440, 1026, 1830)))  # 좌우 여백을 덜어 상자 폭(82~902)에 — 올리기 전 검사 r3 「왼쪽 · 오른쪽 안전선」
# 이해 시험 r4 h · G 「18 · 22초 표의 글자가 작아 다 못 읽는다」 — 가린 사진 · 다시 찍은 사진의 답은 첫 문단만(표는 뺀다). 사진 아래 띠로 둔다
put('ans2', load('g/A03_답.png').crop((54, 440, 1026, 770)))
put('ans3', load('g/R03_답.png').crop((54, 480, 1026, 800)))
d = load('g/E05_답.png')
sizes['_bg'] = list(d.convert('RGB').getpixel((20, 2300)))

json.dump(sizes, open(os.path.join(REM, 'src', 'sizes.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(sizes, ensure_ascii=False))
