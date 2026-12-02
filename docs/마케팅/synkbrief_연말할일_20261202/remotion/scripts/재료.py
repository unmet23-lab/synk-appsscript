# B84 Remotion 그림 조각 — 2026-12-02 ChatGPT 임시 채팅 실험 화면(1075x2330)에서 잘라 remotion/public/img/에 둔다. 크기는 src/sizes.json으로.
import glob, json, os, shutil
from PIL import Image

R = "C:/Users/q1212/ego/synkbrief-todo-20261202/runs"
EP = "D:/SYNK-worktrees/SYNK-appsscript/determined-hofstadter-8a188f/docs/마케팅/synkbrief_연말할일_20261202"
OUT = EP + "/remotion/public/img"
os.makedirs(OUT, exist_ok=True)

def one(pat):
    m = sorted(glob.glob(R + "/" + pat))
    assert len(m) == 1, (pat, m)
    return m[0]

sizes = {}
def cut(src, name, y0, y1, x0=0, x1=1075):
    im = Image.open(src).convert("RGB").crop((x0, y0, x1, y1))
    im.save(os.path.join(OUT, name + ".png"))
    sizes[name] = [im.size[0], im.size[1]]

cut(one("입력칸/f/003_A_끝.png"), "composeA", 1610, 2245)
cut(one("입력칸/f/001_B_끝.png"), "composeB", 1610, 2245)
cut(one("A2/f/027_*.png"), "headA", 540, 1880)
cut(one("B1/f/*_표_-140.png"), "headB", 560, 1860)
cut(one("B1/f/062_t2_다받음.png"), "q1", 470, 1218)
cut(one("B1/f/062_t2_다받음.png"), "q2q", 1345, 1600)
cut(one("B1/f/130_*.png"), "q2a", 95, 360)
cut(one("B1/f/130_*.png"), "q3", 480, 1052)
# 바탕색(ChatGPT 어두운 화면) — 한 점
bg = Image.open(one("B1/f/130_*.png")).convert("RGB").getpixel((20, 1100))
sizes["_bg"] = list(bg)
json.dump(sizes, open(EP + "/remotion/src/sizes.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(sizes, ensure_ascii=False))
