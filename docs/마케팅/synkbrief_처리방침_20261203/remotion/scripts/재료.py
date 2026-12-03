# B81 Remotion 그림 조각 — 2026-12-03 ChatGPT 임시 채팅 실험 화면(1075x2330)과 처리방침 웹 쪽(휴대폰 크기 1075x2330)에서 잘라 remotion/public/img/에 둔다.
# 앱 이름(첨부 칸 제목 · 셋째 줄의 앱 이름과 메일 주소)은 흐리게 가린다 — 한 회사를 짚는 편이 아니라 방법을 보이는 편이다. 크기는 src/sizes.json으로.
import glob, json, os
from PIL import Image, ImageFilter

R = "C:/Users/q1212/ego/synkbrief-policy-20261203/runs"
EP = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = EP + "/remotion/public/img"
os.makedirs(OUT, exist_ok=True)

def one(pat):
    m = sorted(glob.glob(R + "/" + pat))
    assert len(m) == 1, (pat, m)
    return m[0]

def hide(im, boxes, r=16):
    for (x0, y0, x1, y1) in boxes:
        reg = im.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(r))
        im.paste(reg, (x0, y0))
    return im

sizes = {}
def cut(src, name, y0, y1, x0=0, x1=1075, boxes=()):
    im = Image.open(src).convert("RGB")
    im = hide(im, boxes)
    im = im.crop((x0, y0, x1, y1))
    im.save(os.path.join(OUT, name + ".png"))
    sizes[name] = [im.size[0], im.size[1]]

CHIP_T1 = (200, 1858, 560, 1915)  # 001 첨부 칸 제목(앱 이름)
CHIP_T2 = (200, 1728, 560, 1790)  # 002 첨부 칸 제목(앱 이름)
cut(one("B1/f/001_*.png"), "composeChip", 1800, 2290, boxes=[CHIP_T1])
cut(one("B1/f/000_*.png"), "composeEmpty", 1800, 2290)  # 붙이기 전 빈 입력 칸(「붙이고」에 첨부 칸으로 바뀐다)
cut(one("B1/f/002_*.png"), "composeLine", 1680, 2290, boxes=[CHIP_T2])
cut(one("B1/f/003_*.png"), "sentThink", 110, 640)
# 받은 세 줄은 B4 대화(B1과 같은 글 · 같은 세 줄)를 원래 폭(B4w, 430)과 좁은 폭(B4n, 360 · 글자가 1.6배)으로 찍은 것
HIDE_W = [(392, 984, 503, 1046), (112, 1046, 474, 1110)]  # 셋째 줄의 앱 이름 · 메일 주소(원래 폭)
HIDE_N = [(470, 1338, 603, 1410), (360, 1414, 876, 1488)]  # 같은 자리(좁은 폭)
cut(one("B4w/ans_0.png"), "answer", 190, 1310, 50, 1050, boxes=HIDE_W)
cut(one("B4n/ans_0.png"), "line1", 235, 790, 70, 1050)
cut(one("B4n/ans_0.png"), "line2", 795, 1335, 70, 1050)
cut(one("B4n/ans_0.png"), "line3", 1335, 1800, 70, 1050, boxes=HIDE_N)
# 처리방침 웹 쪽(휴대폰 크기) — 머리 줄(앱 로고)을 빼고 화면마다. 글 속 앱 이름은 찍을 때 페이지에서 잰 자리(policy_m/brand.json)를 가린다
# (흐림만으로는 2초 칸에서 앱 이름이 읽힌다고 첫 컷 검사 v7이 짚었다)
BR = json.load(open(R + "/policy_m/brand.json", encoding="utf-8"))
for i in range(10):
    k = f"s{i:02d}"
    boxes = [(max(0, x0 - 10), max(0, y0 - 8), min(1075, x1 + 10), min(2330, y1 + 8)) for (x0, y0, x1, y1) in BR.get(k, [])]
    cut(one(f"policy_m/{k}.png"), f"pol{i}", 112, 2330, boxes=boxes)
# 「미국에 소재한」 문장이 든 문단
cut(one("policy_m/us_sentence.png"), "polUS", 990, 1440)
bg = Image.open(one("B4w/ans_0.png")).convert("RGB").getpixel((20, 1100))
sizes["_bg"] = list(bg)
json.dump(sizes, open(EP + "/remotion/src/sizes.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(sizes, ensure_ascii=False))
