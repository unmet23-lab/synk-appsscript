# 사전예약 판 그림(2026-12-01 유호님 「그림 그려놓고 흐리게 처리하고 (2027.2 출시, 현재 사전예약중)」).
#   python -X utf8 experiences/synk-ai-manual/art.py book <블렌더 tall base.png> <나갈 webp>
#       책 사진(가2판/블렌더/책.py tall)의 바닥을 강의장 화면색으로 고르게 맞추고 흐리게 한다. 책 모양은 보이고 제목은 읽히지 않는다.
#   python -X utf8 experiences/synk-ai-manual/art.py peek <예시 화면 png> <나갈 webp> [가로 픽셀] [흐림 나눗수=160]
#       시험 자료로 연 웹북을 찍은 그림을 흐리게 한다(qa/엿보기.mjs가 찍는다). 글은 읽히지 않고 짜임만 보인다.
# 흐림은 파일에 굽는다. CSS로 흐리면 주소로 원본이 그대로 받아진다.
import sys

from PIL import Image, ImageFilter

SCREEN = (252, 239, 223)   # 강의장 그림 화면색(src/assets/hall.webp 화면 칸 실측)


def book(src, out):
    im = Image.open(src).convert('RGB')
    w, h = im.size
    # 바닥은 왼쪽 위가 밝고 오른쪽 아래가 어둡다. 네 귀퉁이 바닥색을 이어 만든 면으로 나눠 화면색에 맞춘다(책은 같은 비율로 밝아진다).
    def patch(fx, fy):
        box = im.crop((int(w * fx) - 8, int(h * fy) - 8, int(w * fx) + 8, int(h * fy) + 8)).resize((1, 1), Image.BOX)
        return box.getpixel((0, 0))
    tl, tr, bl, br = patch(.03, .03), patch(.97, .03), patch(.03, .97), patch(.97, .97)
    small = Image.new('RGB', (2, 2))
    small.putdata([tl, tr, bl, br])
    field = small.resize((w, h), Image.BILINEAR)
    px, fp = im.load(), field.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            fr, fg, fb = fp[x, y]
            px[x, y] = (min(255, round(r * SCREEN[0] / fr)), min(255, round(g * SCREEN[1] / fg)), min(255, round(b * SCREEN[2] / fb)))
    im = im.filter(ImageFilter.GaussianBlur(w / 110))
    im = im.resize((720, round(720 * h / w)), Image.LANCZOS)
    im.save(out, 'WEBP', quality=82, method=6)
    print(out, im.size)


def peek(src, out, width=1200, div=160):
    # 흐림 반지름 = 찍은 그림 너비 / div. 휴대폰 폭은 2배로 찍어 글자가 커서 더 세게 흐린다(qa/엿보기.mjs가 정한다)
    im = Image.open(src).convert('RGB')
    w, h = im.size
    im = im.filter(ImageFilter.GaussianBlur(w / div))
    im = im.resize((width, round(width * h / w)), Image.LANCZOS)
    im.save(out, 'WEBP', quality=78, method=6)
    print(out, im.size)


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'book':
        book(sys.argv[2], sys.argv[3])
    elif cmd == 'peek':
        peek(sys.argv[2], sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else 1200, float(sys.argv[5]) if len(sys.argv) > 5 else 160)
    else:
        raise SystemExit('book | peek')
