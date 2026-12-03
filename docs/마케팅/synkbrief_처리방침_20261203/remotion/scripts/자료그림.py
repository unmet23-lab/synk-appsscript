# B81 자료그림 — 2026-12-03 실험 화면(1075x2330)을 잘라 자료 PDF용으로 둔다. 앱 이름은 흐리게 가린다(재료.py와 같은 자리).
import glob, os
from PIL import Image, ImageFilter

R = "C:/Users/q1212/ego/synkbrief-policy-20261203/runs"
EP = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = EP + "/게시/자료그림"
os.makedirs(OUT, exist_ok=True)

def one(pat):
    m = sorted(glob.glob(R + "/" + pat))
    assert len(m) == 1, (pat, m)
    return m[0]

def save(src, name, box=None, hide=()):
    im = Image.open(src).convert("RGB")
    for (x0, y0, x1, y1) in hide:
        im.paste(im.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(14)), (x0, y0))
    if box:
        im = im.crop(box)
    im.save(os.path.join(OUT, name), quality=92)
    print(name, im.size)

# 전: 처리방침 + 「요약해 줘.」만 보냈을 때(A1 — 64줄 · 1,735자) — 요약 머리부터
save(one("A1/f/005_*.png"), "전_그냥요약.jpg", (0, 560, 1075, 2050), hide=[(40, 612, 330, 694)])
# 후: 같은 처리방침 + 한 줄(B4 — 세 줄과 원문 문장)
save(one("B4w/ans_0.png"), "후_세줄.jpg", (0, 150, 1075, 1340), hide=[(392, 984, 503, 1046), (112, 1046, 474, 1110)])
# 단계
save(one("policy_m/s00.png"), "단계1_복사.jpg", (0, 112, 1075, 1430))
save(one("B1/f/001_*.png"), "단계2_붙이기.jpg", hide=[(200, 1858, 560, 1915)])
save(one("B1/f/002_*.png"), "단계3_한줄.jpg", hide=[(200, 1728, 560, 1790)])
save(one("B4w/ans_0.png"), "단계4_세줄.jpg", (0, 0, 1075, 1500), hide=[(392, 984, 503, 1046), (112, 1046, 474, 1110)])
save(one("policy_m/us_sentence.png"), "단계5_원문확인.jpg", (0, 860, 1075, 1500))
