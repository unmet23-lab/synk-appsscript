# B84 자료그림 — 실험 화면(1075x2330)을 그대로 또는 잘라 자료 PDF용으로 둔다.
import glob, os, shutil
from PIL import Image

R = "C:/Users/q1212/ego/synkbrief-todo-20261202/runs"
OUT = "D:/SYNK-worktrees/SYNK-appsscript/determined-hofstadter-8a188f/docs/마케팅/synkbrief_연말할일_20261202/게시/자료그림"
os.makedirs(OUT, exist_ok=True)

def one(pat):
    m = sorted(glob.glob(pat))
    assert len(m) == 1, (pat, m)
    return m[0]

def save(src, name, box=None):
    im = Image.open(src).convert("RGB")
    if box:
        im = im.crop(box)
    im.save(os.path.join(OUT, name), quality=92)
    print(name, im.size)

# 전: 그냥 나눠 달라고 했을 때(A2) — 체크리스트 머리와 칸
save(one(R + "/A2/f/027_*.png"), "전_그냥나눔.jpg", (0, 330, 1075, 1660))
# 후: 하나씩 세 번 묻게 했을 때(B1) — 체크리스트 머리와 칸
save(one(R + "/B1/f/*_표_-140.png"), "후_물어보고나눔.jpg", (0, 470, 1075, 1860))
# 단계
save(one(R + "/입력칸/f/000_B_위.png"), "단계1_붙이기.jpg")
save(one(R + "/입력칸/f/001_B_끝.png"), "단계2_한줄.jpg")
save(one(R + "/B1/f/062_t2_다받음.png"), "단계3_답하기.jpg")
save(one(R + "/B1/f/130_*.png"), "단계4_세칸.jpg")
save(one(R + "/B3/f/005_끝_다받음.png"), "단계5_다음날.jpg")
