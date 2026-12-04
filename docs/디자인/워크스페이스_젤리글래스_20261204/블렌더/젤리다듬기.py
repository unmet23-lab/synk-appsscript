"""워크스페이스젤리.py가 구운 투명 PNG를 노란 방 화면에 얹을 그림과 움직임으로 다듬는다.

쓰임: python -I 젤리다듬기.py still <굽기 폴더> <나갈 폴더> [id,id…]
        <id>-rest.png · <id>-end.png → <id>-rest.webp · <id>-end.webp(알파 유지)와 밤 바탕용 <id>-rest-n.webp · <id>-end-n.webp
      python -I 젤리다듬기.py clip <굽기 폴더> <나갈 폴더> [id,id…]
        <id>/f_000.png … f_083.png → <id>.webm(VP9 알파, 30fps, 520×600)
                                   + <id>-play.webp(Safari · 아이폰용 애니 WebP, 한 번 재생하고 끝 장에서 멈춤, 312×360, 품질 70)
        첫 장 · 끝 장으로 <id>-rest.webp · <id>-end.webp를 다시 써서 바꿔 끼울 때 튀지 않게 한다.
        같은 프레임으로 밤 바탕용 -n 한 벌(<id>-rest-n.webp · <id>-end-n.webp · <id>-n.webm · <id>-play-n.webp)도 만든다(다시 굽지 않는다).
        확인용 _미리보기_움직임.jpg: 노란 바탕에 프레임 0 · 20 · 42 · 63 · 83(줄) × 오브제 여섯(칸).
      python -I 젤리다듬기.py preview <굽기 폴더> <나갈 폴더>
        미리보기 세 장만 다시 쓴다.
두 모드 모두 카드 머리에 쓰는 방 오브제 미니(<id>-ic.webp, 96px, 그림자 없이)와 확인용 한눈 판 _미리보기_노랑.jpg(#FED027, 갈색 그림자)와 _미리보기_밤.jpg(#161616, -n 검은 그림자)를 쓴다.
위 줄은 쉬는 모습 여섯, 아래 줄은 끝 모습 여섯이다. clip · preview의 미리보기는 몇 개만 다시 다듬어도 늘 굽기 폴더의
여섯 오브제 프레임(<id>/f_*.png)으로 다시 뽑는다(12-04 desk · lounge만 다시 구웠을 때 두 개짜리 판이 되지 않게).

그림자만 있는 화소(알파 < 0.98, 색이 거의 검정)는 노랑 · 종이 바탕용에서 따뜻한 갈색(#5A3F00)으로 바꿔 노란 바탕 위에서 탁한 올리브색이 되지 않게 한다.
밤 바탕용(-n)은 검정 그대로 둔다. 갈색 그림자는 어두운 바탕에서 오브제 밑의 주황빛 번짐으로 보인다(12-04 단계 1 미리보기).
솔리오 몸 · 검은 점처럼 불투명한 검정은 알파가 1이라 그대로고, 그 둘레 3px의 반투명 가장자리도 건드리지 않는다.
그림자 화소만 틀 가장자리 28px 안에서 알파를 0으로 부드럽게 내리고, 알파 1/255 안팎의 옅은 잡티는 지운다.
"""
import shutil, subprocess, sys, tempfile
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

KEYS = ['lab', 'shift', 'pulse', 'path', 'lounge', 'desk']
BROWN = np.array([0x5A, 0x3F, 0x00], np.float32) / 255
BLACK = np.zeros(3, np.float32)
SETS = (('', BROWN), ('-n', BLACK))   # (파일 꼬리, 그림자 색): 노랑 · 종이 바탕용, 밤 바탕용
YELLOW, NIGHT = (0xFE, 0xD0, 0x27), (0x16, 0x16, 0x16)
EDGE = 28                 # 그림자를 틀 가장자리에서 사라지게 하는 폭(px)
FPS = 30
PLAY = (312, 360)         # 애니 WebP 크기: 판(520×600)의 0.6배, 같은 비율이라 쉬는 그림과 바꿔 끼워도 자리가 안 어긋난다
MOTION = (0, 20, 42, 63, 83)


def grow(m, n):
    out = m.copy()
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            if dy * dy + dx * dx <= n * n: out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


@lru_cache(maxsize=4)
def edge_ramp(h, w, m=EDGE):
    """가장자리 m px 안에서 0→1로 부드럽게 오르는 판(그림자 끝이 틀에 잘린 줄로 남지 않게)."""
    ry = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / m, 0, 1)
    rx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / m, 0, 1)
    r = np.minimum(ry[:, None], rx[None, :])
    return r * r * (3 - 2 * r)


def split(im):
    """색, 알파, 그림자 몫(0~1)으로 나눈다."""
    a = np.asarray(im.convert('RGBA'), np.float32) / 255
    rgb, al = a[..., :3], a[..., 3]
    lum = rgb.max(axis=2)
    keep = grow((al >= 0.98) & (lum < 0.3), 3)
    return rgb, al, np.clip((0.16 - lum) / 0.10, 0, 1) * (al < 0.98) * (~keep)


def talk(im):
    """라운지 미니: 솔리오에 말풍선을 키워 겹친다. 말풍선을 빼니 검은 공만 남아 메신저로 읽히지 않았고, 방석까지 넣으니 말풍선이 점이 됐다."""
    yy, xx = np.mgrid[0:im.height, 0:im.width]
    a = np.asarray(im).copy(); a[..., 3] = (a[..., 3] * np.clip(90 - np.hypot(xx - 260, yy - 328), 0, 1)).astype(np.uint8)
    out = Image.new('RGBA', (700, 700)); out.alpha_composite(Image.fromarray(a, 'RGBA').crop((169, 237, 351, 419)), (250, 250))
    b = im.crop((0, 0, im.width, 226)); b = b.crop(b.getchannel('A').point(lambda v: 255 * (v > 76)).getbbox())
    b = b.resize((int(b.width * 1.2), int(b.height * 1.2)), Image.LANCZOS)
    rim = Image.new('L', (b.width + 12, b.height + 12)); rim.paste(b.getchannel('A').filter(ImageFilter.MaxFilter(9)), (6, 6))   # 흰 카드 위에서도 말풍선 윤곽이 보이게
    rim = rim.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.2)).point(lambda v: int(v * 0.6))
    line = Image.new('RGBA', rim.size, (70, 48, 10, 0)); line.putalpha(rim)
    out.alpha_composite(line, (300, 186)); out.alpha_composite(b, (306, 190))
    return out


def icon(im, k):
    """카드 머리와 사람 줄에 쓰는 미니: 그림자를 걷고 오브제만 네모 칸에 꽉 채운다."""
    rgb, al, w = split(im)
    b = al * (1 - w)
    b = np.asarray(Image.fromarray((np.clip(b, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(7)), np.float32) / 255 * (b > 0)   # 바닥 줄에 남은 점
    out = Image.fromarray(np.clip(np.dstack([rgb, b]) * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA')
    if k == 'lounge': out = talk(out)
    ys, xs = np.where(np.asarray(out)[..., 3] > 76)
    n = int(max(ys.max() - ys.min(), xs.max() - xs.min()) * 1.04) + 2
    l, t = round((xs.min() + xs.max() - n) / 2), round((ys.min() + ys.max() - n) / 2)
    return out.crop((l, t, l + n, t + n)).resize((96, 96), Image.LANCZOS)


def shade(im, shadow=BROWN):
    """그림자 화소의 검정을 shadow 색으로 바꾸고, 그림자의 옅은 얼룩과 틀 가장자리만 알파를 줄인다."""
    rgb, al, w = split(im)
    rgb = rgb * (1 - w[..., None]) + shadow * w[..., None]
    fade = edge_ramp(*al.shape) * np.clip((al - 0.004) / 0.012, 0, 1)   # 알파 1/255 안팎의 잡티와 틀 가장자리
    al = al * (1 - w * (1 - fade))
    out = np.concatenate([rgb, al[..., None]], axis=2)
    return Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA')


def webp(im, path):
    im.save(path, 'WEBP', quality=92, alpha_quality=100, method=6)


def webm(frames, path):
    tmp = Path(tempfile.mkdtemp())
    try:
        for i, im in enumerate(frames): im.save(tmp / f'{i:03d}.png', compress_level=1)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', str(tmp / '%03d.png'), '-c:v', 'libvpx-vp9',
                        '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '32', '-auto-alt-ref', '0', '-an', str(path)], check=True)
    finally:
        shutil.rmtree(tmp)


def play(frames, path):
    """Safari · 아이폰용: 한 번 재생하고(loop 1) 끝 장에서 멈추는 애니 WebP. 프레임 길이는 33 · 34ms를 섞어 2.8초에 맞춘다."""
    small = [im.convert('RGBa').resize(PLAY, Image.LANCZOS).convert('RGBA') for im in frames]   # 미리 곱한 알파로 줄여 가장자리 테가 안 생기게
    dur = [round((i + 1) * 1000 / FPS) - round(i * 1000 / FPS) for i in range(len(small))]
    small[0].save(path, 'WEBP', save_all=True, append_images=small[1:], duration=dur, loop=1, background=(0, 0, 0, 0),
                  quality=70, alpha_quality=90, method=4)   # method 6은 8배 느리고 크기는 4%만 준다(12-04 30장 시험)


def board(rows, bg, scale=1.0, labels=None):
    w, h = rows[0][0].size
    w, h = int(w * scale), int(h * scale)
    out = Image.new('RGBA', (w * len(rows[0]), h * len(rows)), bg + (255,))
    for j, row in enumerate(rows):
        for i, im in enumerate(row):
            out.alpha_composite(im if scale == 1.0 else im.convert('RGBa').resize((w, h), Image.LANCZOS).convert('RGBA'), (i * w, j * h))
    if labels:
        d = ImageDraw.Draw(out); font = ImageFont.load_default(size=22)
        for j, t in enumerate(labels): d.text((12, j * h + 10), t, fill=(0x5A, 0x3F, 0x00, 255), font=font)
    return out.convert('RGB')


def previews(rest, end):
    board([rest[''], end['']], YELLOW).save(DEST / '_미리보기_노랑.jpg', quality=90)
    board([rest['-n'], end['-n']], NIGHT).save(DEST / '_미리보기_밤.jpg', quality=90)


def clip_previews():
    """굽기 폴더에 있는 여섯 오브제의 첫 장 · 끝 장 · 움직임 프레임으로 미리보기 세 장을 쓴다."""
    rest, end, motion = {s: [] for s, _ in SETS}, {s: [] for s, _ in SETS}, []
    for k in KEYS:
        fs = sorted((SRC / k).glob('f_*.png'))
        if not fs:
            print(k, '프레임 없음: 미리보기에서 빠짐'); continue
        for suf, col in SETS:
            rest[suf].append(shade(Image.open(fs[0]), col)); end[suf].append(shade(Image.open(fs[-1]), col))
        motion.append([shade(Image.open(fs[min(i, len(fs) - 1)])) for i in MOTION])
    previews(rest, end)
    board([list(r) for r in zip(*motion)], YELLOW, 0.5, [f'f{i}' for i in MOTION]).save(DEST / '_미리보기_움직임.jpg', quality=90)


mode, SRC, DEST = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
DEST.mkdir(parents=True, exist_ok=True)
ids = [k for k in sys.argv[4].split(',') if k] if len(sys.argv) > 4 else KEYS
rest, end = {s: [] for s, _ in SETS}, {s: [] for s, _ in SETS}

if mode == 'still':
    for k in ids:
        for suf, col in SETS:
            for tag, got in (('rest', rest), ('end', end)):
                im = shade(Image.open(SRC / f'{k}-{tag}.png'), col); webp(im, DEST / f'{k}-{tag}{suf}.webp'); got[suf].append(im)
        webp(icon(Image.open(SRC / f'{k}-rest.png'), k), DEST / f'{k}-ic.webp')
    previews(rest, end)
elif mode == 'clip':
    for k in ids:
        raw = [Image.open(p).convert('RGBA') for p in sorted((SRC / k).glob('f_*.png'))]
        webp(icon(raw[0], k), DEST / f'{k}-ic.webp')
        for suf, col in SETS:
            fr = [shade(im, col) for im in raw]
            webp(fr[0], DEST / f'{k}-rest{suf}.webp'); webp(fr[-1], DEST / f'{k}-end{suf}.webp')
            webm(fr, DEST / f'{k}{suf}.webm'); play(fr, DEST / f'{k}-play{suf}.webp')
        print(k, len(raw), '프레임 다듬음', flush=True)
    clip_previews()
elif mode == 'preview':
    clip_previews()
for p in sorted(DEST.iterdir()):
    if p.is_file(): print(p.name, p.stat().st_size)
