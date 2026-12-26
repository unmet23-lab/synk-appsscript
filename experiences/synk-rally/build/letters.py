# 간판 글자의 본: 글자마다 「가장자리까지의 거리」를 재어 둔다. 블렌더가 이것으로 도톰한 양털 글자를 빚는다.
#   python experiences/synk-rally/build/letters.py <나갈 letters.npz> <SUIT 가변 글꼴> 글자 글자 …
import io, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter

EM, PAD, UP = 220, 40, 3


def outline(font, text, weight=800, gap=.02, round_=.040):
    """한 em을 220칸으로 본 거리 그림(안쪽이 음수, 단위는 em)과 글자의 폭"""
    f = ImageFont.truetype(font, EM * UP); f.set_variation_by_axes([weight]); x = PAD * UP; im = Image.new('L', (int(EM * UP * (len(text) + 1)), int(EM * UP * 1.5)), 0); d = ImageDraw.Draw(im)
    for ch in text: d.text((x, EM * UP * .2), ch, font=f, fill=255); x += f.getlength(ch) + gap * EM * UP
    a = np.asarray(im) > 127; ys, xs = np.nonzero(a); p = PAD * UP; a = a[max(0, ys.min() - p):ys.max() + p, max(0, xs.min() - p):xs.max() + p]
    r = round_ * EM * UP; core = edt(a) > r; s = edt(~core) - edt(core) - r                                             # 획을 한 번 깎았다가 다시 불려 끝을 둥글린다
    s = gaussian_filter(s[:s.shape[0] // UP * UP, :s.shape[1] // UP * UP], UP * 1.2)
    return (s.reshape(s.shape[0] // UP, UP, -1, UP).mean((1, 3)) / (EM * UP)).astype(np.float32)[::-1]


if __name__ == '__main__':
    out, font, *words = sys.argv[1:]; got = dict(np.load(out)) if os.path.exists(out) else {}
    for w in words:
        got[w] = outline(font, w); print(w, got[w].shape, '가장 굵은 획', round(float(-got[w].min() * 2), 3), 'em')
    np.savez_compressed(out, em=EM, **{k: v for k, v in got.items() if k != 'em'})
