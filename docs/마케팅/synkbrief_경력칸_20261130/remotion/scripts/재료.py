# synkbrief B79 「이력서 경력 칸이 비었다면」 화면 재료 — 2026-11-30 ChatGPT 임시 채팅(휴대폰 크기 430x932 · 배율 2.5 · 어두운 화면)에
# 실제로 보낸 두 대화의 화면에서 잘라 public/img/에 둔다. 원본 화면은 git 밖 %USERPROFILE%/ego/synkbrief-career-20261130/runs/.
#   A1  「카페에서 1년 알바했어. 이력서 경력 칸에 들어갈 세 줄 써 줘.」(그냥 써 줘 — 전)
#   B1  「카페에서 1년 알바했어. 이력서 경력 칸 세 줄을 채우게, 한 번에 하나씩 다섯 번만 물어봐. 내가 말하지 않은 건 쓰지 마.」(다섯 번 묻게 — 후)
# 값과 글은 바꾸지 않는다. 자르기만 한다. 경력은 우리가 정한 가상 경력(동네 카페 아침 알바 1년)이다.
# 쓰는 법: python -I -X utf8 scripts/재료.py  (remotion 폴더에서)
import json, os
from PIL import Image

SRC = os.path.join(os.path.expanduser('~'), 'ego', 'synkbrief-career-20261130', 'runs')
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


# 전(A1) — 보내기 전 입력 칸 · 보낸 말풍선 · 받은 세 줄(글쓰기 칸) · 그 밑 한 줄 「일반적인 카페 업무를 기준으로 작성했으니 …」
a_in = load('A1/f/001_1_보내기전.png')
save('a_compose', a_in.crop((0, 1940, 1075, 2270)))
a_end = load('A1/f/174_1_다받음.png')
save('a_bub', a_end.crop((335, 206, 1040, 393)))
save('a_block', a_end.crop((38, 527, 1038, 1018)))
save('a_note', a_end.crop((30, 1088, 1045, 1228)))
save('a_ans', a_end.crop((30, 527, 1045, 1228)))  # 글쓰기 칸 + 밑 한 줄(같은 자리)

# 후(B1) — 보내기 전 입력 칸(요청) · 질문 1/5와 첫째 답 · 질문 2~5 · 다섯째 답 · 받은 세 줄
b_in = load('B1/f/001_t0_보내기전.png')
save('b_compose', b_in.crop((0, 1880, 1075, 2280)))
f096 = load('B1/f/096_화면_답0.png')
save('b_req', f096.crop((335, 205, 1040, 524)))
save('b_q1', f096.crop((30, 850, 1045, 1040)))
save('b_bub1', f096.crop((335, 1160, 1040, 1349)))
save('b_q2', f096.crop((30, 1440, 1045, 1680)))
f098 = load('B1/f/098_화면_답2.png')
save('b_q3', f098.crop((30, 1350, 1045, 1535)))
save('b_bub2', f098.crop((335, 1070, 1040, 1259)))  # 아래로 단추가 겹치지 않은 화면에서
f099 = load('B1/f/099_화면_답3.png')
save('b_q4', f099.crop((30, 1385, 1045, 1632)))
save('b_bub3', f099.crop((335, 1037, 1040, 1291)))
f100 = load('B1/f/100_화면_답4.png')
save('b_q5', f100.crop((30, 1350, 1045, 1600)))
save('b_bub5', f100.crop((335, 1725, 1040, 1914)))
save('b_bub4', f100.crop((335, 1070, 1040, 1259)))
f095 = load('B1/f/095_세줄_화면.png')
save('b_block', f095.crop((38, 975, 1038, 1529)))
save('b_block1', f095.crop((38, 975, 1038, 1237)))  # 글쓰기 칸 머리와 첫 항목(두 줄)만 — 첫 컷 검사 v3 #66
save('b_ans', f095.crop((30, 975, 1045, 1730)))  # 글쓰기 칸 + 밑 두 줄(「… 말하지 않은 성과나 경험은 추가하지 않았어.」)
save('b_lead', f095.crop((30, 750, 1045, 895)))  # 「말해 준 내용만 바탕으로 … 세 줄로 정리했어.」

# 보내기 단추 가운데(조각 좌표)
sizes['_send_a'] = [967, 2205 - 1940]
sizes['_send_b'] = [970, 2202 - 1880]
sizes['_bg'] = list(f096.getpixel((540, 120)))
with open(os.path.join(HERE, '..', 'src', 'sizes.json'), 'w', encoding='utf-8') as fp:
    json.dump(sizes, fp, ensure_ascii=False, indent=1)
print(json.dumps(sizes, ensure_ascii=False))


# 대화 전체를 한 장으로 — 다 쓴 대화를 위에서 아래로 훑어 찍은 화면(096~101 · 095)을 겹치는 줄로 이어 붙인다(스크롤 칸용).
# 머리 줄(위 130px)과 입력 칸(아래 2050px~)은 뺀다. 이어 붙이는 자리는 앞 화면의 아랫부분과 다음 화면이 같은 줄로 찾는다.
import numpy as np

def chat(rel):
    return np.array(load(rel).crop((0, 130, 1075, 2040)).convert('L')).astype(np.int16)

def offset(a, b):
    # b의 윗부분 200줄이 a의 어디에 있는지(차이가 가장 작은 곳)
    probe = b[40:240]
    best, by = None, None
    for y in range(0, a.shape[0] - 200):
        d = np.abs(a[y:y + 200] - probe).mean()
        if best is None or d < best:
            best, by = d, y
    return by - 40, best

seq = ['B1/f/096_화면_답0.png', 'B1/f/097_화면_답1.png', 'B1/f/098_화면_답2.png', 'B1/f/099_화면_답3.png', 'B1/f/100_화면_답4.png', 'B1/f/101_화면_답5.png']
frames = [chat(r) for r in seq]
tops = [0]
for i in range(1, len(frames)):
    dy, err = offset(frames[i - 1], frames[i])
    tops.append(tops[-1] + dy)
    print('잇기', seq[i], dy, round(float(err), 2))
H = tops[-1] + frames[-1].shape[0]
tall = Image.new('RGB', (1075, H), tuple(sizes['_bg']))
for r, t in zip(seq, tops):
    tall.paste(load(r).crop((0, 130, 1075, 2040)), (0, t))
save('b_chat', tall)
sizes['_chat_tops'] = tops
with open(os.path.join(HERE, '..', 'src', 'sizes.json'), 'w', encoding='utf-8') as fp:
    json.dump(sizes, fp, ensure_ascii=False, indent=1)
