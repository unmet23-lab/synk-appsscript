# 실사 밤 창(night.webp)을 잘라 애니 밤 창과 같은 자리 · 크기로 보이게 한다.
#   python align.py <애니 그림> <출력.png> agx agy atx aty
#   agx agy = 애니 원본에서 정문 빛 막대 가운데, atx aty = 남산타워 꼭대기(원본 좌표)
# 앱은 .night .ph(390 x 845)에 object-fit:cover · 가운데 맞춤으로 그림을 깐다.
import sys, math
from PIL import Image

PHOTO = 'C:/Users/q1212/Documents/SYNK-appsscript/experiences/world-front/assets/night.webp'
BW, BH = 390.0, 390.0 * 1846 / 852
# 실사 원본 좌표: 정문 빛 막대 가운데, 남산타워 꼭대기, 창 안쪽 가장자리(왼 · 오 · 위)
PG, PT = (467.5, 989.0), (662.0, 766.0)
P_LEFT, P_RIGHT, P_TOP = 34, 742, 30

anim_path, out = sys.argv[1], sys.argv[2]
agx, agy, atx, aty = map(float, sys.argv[3:7])
A = Image.open(anim_path)
s = max(BW / A.width, BH / A.height)
ox, oy = (A.width * s - BW) / 2, (A.height * s - BH) / 2
scr = lambda x, y: (x * s - ox, y * s - oy)
G, T = scr(agx, agy), scr(atx, aty)
print('애니 화면 자리  정문', [round(v, 1) for v in G], ' 타워', [round(v, 1) for v in T])

# 두 점을 맞추는 배율 k(화면 px / 원본 px)와 자르기 시작점
k = math.dist(G, T) / math.dist(PG, PT)
cw = BW / k
ch = cw * BH / BW
# 두 점의 가운데를 맞춘다(배율만, 회전 없음)
mx_p, my_p = (PG[0] + PT[0]) / 2, (PG[1] + PT[1]) / 2
mx_s, my_s = (G[0] + T[0]) / 2, (G[1] + T[1]) / 2
x0, y0 = mx_p - mx_s / k, my_p - my_s / k
print(f'배율 {k / (BW / 852):.3f}배  자르기 x {x0:.0f}~{x0 + cw:.0f}  y {y0:.0f}~{y0 + ch:.0f}')
for nm, (px, py), (sx, sy) in (('정문', PG, G), ('타워', PT, T)):
    print(f'  {nm}: 실사 화면 ({(px - x0) * k:.1f}, {(py - y0) * k:.1f})  애니 화면 ({sx:.1f}, {sy:.1f})')
ok = x0 >= P_LEFT and x0 + cw <= P_RIGHT and y0 >= P_TOP and y0 + ch <= 1846
print('창틀 밖으로 나감' if ok else f'경고: 창틀이 보이거나 그림이 모자람 (왼 {x0:.0f}≥{P_LEFT}, 오 {x0 + cw:.0f}≤{P_RIGHT}, 위 {y0:.0f}≥{P_TOP}, 아래 {y0 + ch:.0f}≤1846)')
P = Image.open(PHOTO).convert('RGB')
crop = P.crop((round(x0), round(y0), round(x0 + cw), round(y0 + ch)))
crop.resize((852, 1846), Image.LANCZOS).save(out)
print(out)
