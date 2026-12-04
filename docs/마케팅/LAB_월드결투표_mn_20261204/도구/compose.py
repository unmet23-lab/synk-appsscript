# 스토리 한 장(1080x1920): 휴대폰 두 대를 나란히 놓는다. 글은 넣지 않는다(질문은 인스타 투표 스티커로).
#   python compose.py <출력.png> <왼쪽 화면.png> <오른쪽 화면.png>
import sys
from PIL import Image, ImageDraw, ImageFilter

W, H = 1080, 1920
SS = 4  # 가장자리를 매끄럽게 하려고 크게 그린 뒤 줄인다
SCR_W = 444
BEZ = 11
TOP = 300
GAP = 44

def rr_mask(w, h, r):
    m = Image.new('L', (w * SS, h * SS), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w * SS - 1, h * SS - 1), r * SS, fill=255)
    return m.resize((w, h), Image.LANCZOS)

def phone(src):
    shot = Image.open(src).convert('RGB')
    sh = round(SCR_W * shot.height / shot.width)
    shot = shot.resize((SCR_W, sh), Image.LANCZOS)
    r_scr = round(47 / 390 * SCR_W)
    pw, ph = SCR_W + 2 * BEZ, sh + 2 * BEZ
    body = Image.new('RGBA', (pw, ph), (0, 0, 0, 0))
    body.paste(Image.new('RGBA', (pw, ph), (17, 17, 19, 255)), (0, 0), rr_mask(pw, ph, r_scr + BEZ))
    body.paste(shot, (BEZ, BEZ), rr_mask(SCR_W, sh, r_scr))
    # 카메라 섬
    k = SCR_W / 390
    iw, ih = round(124 * k), round(36 * k)
    isl = Image.new('RGBA', (iw, ih), (0, 0, 0, 255))
    body.paste(isl, (BEZ + (SCR_W - iw) // 2, BEZ + round(11 * k)), rr_mask(iw, ih, ih // 2))
    # 가장자리의 얇은 금속 빛
    edge = Image.new('RGBA', (pw * SS, ph * SS), (0, 0, 0, 0))
    ImageDraw.Draw(edge).rounded_rectangle((SS, SS, pw * SS - SS - 1, ph * SS - SS - 1), (r_scr + BEZ) * SS, outline=(70, 70, 76, 255), width=2 * SS)
    body = Image.alpha_composite(body, edge.resize((pw, ph), Image.LANCZOS))
    return body

def main(out, left, right):
    bg = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(bg)
    top, bot = (244, 239, 231), (233, 226, 215)
    for y in range(H):
        t = y / (H - 1)
        d.line((0, y, W, y), fill=tuple(round(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    phones = [phone(left), phone(right)]
    pw, ph = phones[0].size
    x0 = (W - (2 * pw + GAP)) // 2
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    for i in range(2):
        x = x0 + i * (pw + GAP)
        sd.rounded_rectangle((x + 6, TOP + 22, x + pw - 6, TOP + ph + 14), 70, fill=(60, 45, 30, 70))
    shadow = shadow.filter(ImageFilter.GaussianBlur(26))
    canvas = Image.alpha_composite(bg.convert('RGBA'), shadow)
    for i, p in enumerate(phones):
        canvas.alpha_composite(p, (x0 + i * (pw + GAP), TOP))
    canvas.convert('RGB').save(out)
    print(out, 'phone', pw, ph, 'x0', x0, 'top', TOP, 'bottom', TOP + ph)

main(*sys.argv[1:4])
