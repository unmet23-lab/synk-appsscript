# 지금 공개판과 시안 캡처를 나란히 붙인 전후 그림을 만든다
import sys
from PIL import Image, ImageDraw, ImageFont
C = sys.argv[1]
F = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 26)
def pair(left, right, out, scale, gap=24, band=56):
    a, b = [Image.open(f'{C}/{n}').convert('RGB') for n in (left, right)]
    a = a.resize((int(a.width * scale), int(a.height * scale)))
    b = b.resize((int(b.width * scale), int(b.height * scale)))
    W = a.width + gap + b.width; H = band + max(a.height, b.height)
    im = Image.new('RGB', (W, H), (245, 245, 245)); d = ImageDraw.Draw(im)
    d.text((4, 12), '지금 공개판', font=F, fill=(110, 110, 110)); d.text((a.width + gap + 4, 12), '새 시안', font=F, fill=(10, 10, 10))
    im.paste(a, (0, band)); im.paste(b, (a.width + gap, band)); im.save(f'{C}/{out}', quality=84); print(out, im.size)
def row(names, labels, out, scale, gap=20, band=56):
    ims = [Image.open(f'{C}/{n}').convert('RGB') for n in names]
    ims = [i.resize((int(i.width * scale), int(i.height * scale))) for i in ims]
    W = sum(i.width for i in ims) + gap * (len(ims) - 1); H = band + max(i.height for i in ims)
    im = Image.new('RGB', (W, H), (245, 245, 245)); d = ImageDraw.Draw(im); x = 0
    for i, l in zip(ims, labels):
        d.text((x + 4, 12), l, font=F, fill=(10, 10, 10) if '시안' in l else (110, 110, 110)); im.paste(i, (x, band)); x += i.width + gap
    im.save(f'{C}/{out}', quality=84); print(out, im.size)
pair('지금_앱오늘_1440.jpg', '시안_앱오늘_1440.jpg', '전후_앱_1440.jpg', 0.62)
pair('지금_홈_1440.jpg', '시안_홈_1440.jpg', '전후_홈_1440.jpg', 0.62)
row(['지금_앱오늘_390.jpg', '시안_앱오늘_390.jpg', '지금_홈_390.jpg', '시안_홈_390.jpg'], ['지금 앱', '새 시안 앱', '지금 홈', '새 시안 홈'], '전후_휴대폰.jpg', 0.5)
