"""젤리 오브제를 차례로 눌렀을 때의 모습을 한 편의 짧은 영상으로 묶는다(유호님께 움직임을 보여 드리는 용도).

쓰임: python -I 미리보기.py <다듬은 폴더> <글꼴.otf> <나갈 mp4>
화면과 같은 규칙으로 합친다: 누른 오브제의 움직이는 자리에 그 영상이 겹치고, 나머지 오브제는 흐린 검정 막이 58%로 덮는다.
"""
import json, subprocess, sys, tempfile, shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ART, FONT, OUTP = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
P = json.loads((ART / '판.json').read_text('utf8'))
KS = ['study', 'ai', 'ads', 'company']; NAME = ['한국 유학', 'AI 강의', '광고', '회사']
W, H = P['w'], P['h']
base = np.asarray(Image.open(ART / 'base.webp').convert('RGB'), dtype=np.float32)


def frames(k):
    tmp = Path(tempfile.mkdtemp())
    subprocess.run(['ffmpeg', '-v', 'error', '-i', str(ART / f'{k}.mp4'), str(tmp / '%03d.png')], check=True)
    fs = [np.asarray(Image.open(p).convert('RGB'), dtype=np.float32) for p in sorted(tmp.glob('*.png'))]
    shutil.rmtree(tmp); return fs


CLIP = {k: frames(k) for k in KS}


def hmask(k):
    """그 오브제 영상 자리 안의 가로 가림(0~1)."""
    r0, r1 = P['clip'][k]; a, b, c, d = P['mask'][k]
    x = np.arange(r1 - r0, dtype=np.float32)
    m = np.clip((x - a) / max(1, b - a), 0, 1) * np.clip((d - x) / max(1, d - c), 0, 1)
    return m[None, :, None]


def dmask(k):
    from PIL import ImageFilter
    ox0, oy0, ox1, oy1 = P['obj'][k]; g = 6
    im = Image.new('L', (W, H), 0); ImageDraw.Draw(im).rounded_rectangle((ox0 - g, oy0 - g, ox1 + g, oy1 + g), 40, fill=255)
    return (np.asarray(im.filter(ImageFilter.GaussianBlur(14 * W / 540)), dtype=np.float32) / 255)[:, :, None]


HM = {k: hmask(k) for k in KS}; DM = {k: dmask(k) for k in KS}
LAB = 120   # 이름 줄 높이
font = ImageFont.truetype(FONT, 30)
OUTW = 1200


def compose(sel, t_sel, prev, t_prev):
    """sel: 고른 사업(없으면 None), t_sel: 고른 뒤 지난 초. prev: 앞서 고른 사업, t_prev: 앞서 고른 것이 꺼지기 시작한 뒤 지난 초."""
    im = base.copy()
    def lay(k, fr, alpha):
        r0, r1 = P['clip'][k]; m = HM[k] * alpha
        im[:, r0:r1] = im[:, r0:r1] * (1 - m) + fr * m
    if prev and prev != sel and t_prev < 0.3:
        lay(prev, CLIP[prev][-1], 1 - t_prev / 0.3)
    if sel:
        lay(sel, CLIP[sel][min(len(CLIP[sel]) - 1, int(t_sel * 30))], 1.0)
    for k in KS:
            if k != sel: im *= (1 - 0.58 * min(1.0, t_sel / 0.45) * DM[k])
    pic = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8))
    can = Image.new('RGB', (W, H + LAB), (0, 0, 0)); can.paste(pic, (0, 0))
    dr = ImageDraw.Draw(can)
    for i, k in enumerate(KS):
        cx = (P['obj'][k][0] + P['obj'][k][2]) / 2
        on = k == sel
        dr.text((cx, H + 40), NAME[i], font=font, fill=(255, 255, 255) if on else (150, 150, 150), anchor='mm')
        if on:
            tw = dr.textlength(NAME[i], font=font); dr.rounded_rectangle((cx - tw / 2 - 22, H + 28, cx - tw / 2 - 17, H + 52), 2, fill=(249, 104, 89))
    return can.resize((OUTW, round((H + LAB) * OUTW / W) // 2 * 2), Image.LANCZOS)


tmp = Path(tempfile.mkdtemp()); n = 0
def emit(img):
    global n; img.save(tmp / f'{n:04d}.png'); n += 1

for f in range(18): emit(compose(None, 0, None, 9))
prev = None
for k in KS:
    for f in range(P['frames'] + 24): emit(compose(k, f / 30, prev, f / 30))
    prev = k
for f in range(30): emit(compose(None, 0, prev, f / 30))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', str(tmp / '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', str(OUTP)], check=True)
shutil.rmtree(tmp); print(OUTP, OUTP.stat().st_size)
