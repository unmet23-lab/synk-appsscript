# -*- coding: utf-8 -*-
# 「나 · 출근 명찰」 마감: 구운 프레임을 mp4 · jpg로 바꾸고 manifest.json, 상자 확인 그림, 스스로 볼 수치를 만든다(2026-12-05).
#
#   python -X utf8 나_마감.py --out <구운 결과 폴더> [--총분 <분>] [--지우기]
#
#   --총분: manifest의 totalMinutes에 넣을 실제로 걸린 시간(그래픽카드 줄에서 잡고 있던 분). 없으면 블렌더 굽기 시간의 합.
#   --지우기: 인코딩과 점검이 끝난 뒤 frames/ 와 스틸 PNG를 지운다(규격이 허락한 정리, 다시 구우면 같은 그림이 나온다).
import os, sys, json, glob, shutil, subprocess
import numpy as np
from PIL import Image, ImageDraw

a = sys.argv[1:]
OUT = a[a.index('--out') + 1]
CLEAN = '--지우기' in a
OPEN = ['care-home', 'hotel-front', 'duty-free']
COMING = ['medical-coordinator', 'customer-care', 'trade-office']
P = lambda *x: os.path.join(OUT, *x)


def ff(args):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error'] + args, capture_output=True, text=True)
    if p.returncode != 0: raise SystemExit('ffmpeg 실패: ' + p.stderr[-800:])


def mp4(name):
    src = P('frames', name, '%04d.png'); dst = P(name + '.mp4')
    for crf in (21, 23, 25, 27):
        ff(['-y', '-framerate', '30', '-i', src, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', str(crf), '-preset', 'slow',
            '-movflags', '+faststart', '-an', dst])
        if os.path.getsize(dst) < 2.5e6: return crf, os.path.getsize(dst)
    return crf, os.path.getsize(dst)


def jpg(png, name):
    ff(['-y', '-i', png, '-q:v', '3', P(name)])


def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(np.int16)


def frames(name): return sorted(glob.glob(P('frames', name, '*.png')))


def rj(name):
    p = P('rects', name + '.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else None


report = []
def say(*x):
    s = ' '.join(str(v) for v in x); print(s, flush=True); report.append(s)


# ── 1. 클립 인코딩과 끝 그림 ──
clips = [f's1-{d}-{j}' for d in ('pc', 'phone') for j in OPEN] + ['s2-record', 's2-keep', 's4-check']
for c in clips:
    fs = frames(c)
    if not fs: raise SystemExit(f'프레임 없음: {c}')
    crf, size = mp4(c)
    say(f'{c}.mp4', len(fs), '장', round(len(fs) / 30, 2), '초', 'crf', crf, round(size / 1e6, 2), 'MB')
    jpg(fs[-1], f'{c}-end.jpg')
    if c in ('s2-record', 's4-check'): jpg(fs[0], f'{c}-start.jpg')
for still, name in (('s1-pc.png', 's1-pc.jpg'), ('s1-phone.png', 's1-phone.jpg'), ('s3.png', 's3-records.jpg')):
    jpg(P(still), name)

# ── 2. 스스로 볼 수치: 첫 장 = 스틸, 끝 8장 멈춤, 깜빡임 ──
for c in clips:
    fs = frames(c)
    if c.startswith('s1-'):
        st = load(P(('s1-pc' if '-pc-' in c else 's1-phone') + '.png'))
        d = np.abs(load(fs[0]) - st); say(c, '첫 장과 스틸: 최대 차', int(d.max()), '평균', round(float(d.mean()), 4))
    last = load(fs[-1]); tail = max(int(np.abs(last - load(fs[-k])).max()) for k in range(2, 9))
    steps, prev = [], load(fs[0])
    for f in fs[1:]:
        cur = load(f); steps.append(float(np.abs(cur - prev).mean())); prev = cur
    jumps = [i + 1 for i in range(1, len(steps) - 1) if steps[i] > 2.5 * max(steps[i - 1], steps[i + 1], 0.02) and steps[i] > 0.15]
    say(c, '끝 8장 최대 차', tail, '· 장 사이 평균 차 최대', round(max(steps), 3), '· 튀는 장', jumps or '없음')
d = np.abs(load(frames('s2-record')[-1]) - load(frames('s2-keep')[0]))
say('s2-record 끝 = s2-keep 첫 장: 최대 차', int(d.max()), '평균', round(float(d.mean()), 4))

# ── 3. manifest ──
def shot(kind, w, h):
    r = rj(f's1-{kind}')['rects']; jobs = {}
    for j in OPEN:
        e = rj(f's1-{kind}-{j}')
        jobs[j] = dict(rect=r[j], clip=f's1-{kind}-{j}.mp4', end=f's1-{kind}-{j}-end.jpg', endRect=e['endRect'])
    coming = {j: dict(rect=r[j]) for j in COMING}
    quiet = None
    if kind == 'pc':
        x1 = min(v[0] for v in r.values()) - 0.04
        quiet = [0.03, 0.10, round(x1 - 0.03, 3), 0.80]
    return dict(w=w, h=h, still=f's1-{kind}.jpg', quiet=quiet, jobs=jobs, coming=coming)


times = [json.load(open(p, encoding='utf-8')) for p in glob.glob(P('rects', '*.time.json'))]
pc_clips = [t for t in times if t['name'].startswith('s1-pc-')]          # 한 프레임 시간은 PC 클립 장들의 평균(스틸의 첫 장 준비 시간은 뺀다)
pc_fs = sum(t['frameSeconds'] * t['frames'] for t in pc_clips) / max(1, sum(t['frames'] for t in pc_clips))
total_min = float(a[a.index('--총분') + 1]) if '--총분' in a else round(sum(t['total'] for t in times) / 60, 1)   # 줄에서 잡은 실제 시간을 주면 그 값
man = dict(
    direction='나', title='출근 명찰',
    s1=dict(pc=shot('pc', 1600, 900), phone=shot('phone', 1080, 1440)),
    s2=dict(record=dict(clip='s2-record.mp4', start='s2-record-start.jpg', end='s2-record-end.jpg'),
            keep=dict(clip='s2-keep.mp4', end='s2-keep-end.jpg')),
    s3=dict(still='s3-records.jpg'),
    s4=dict(clip='s4-check.mp4', start='s4-check-start.jpg', end='s4-check-end.jpg'),
    timings=dict(frameSecondsPc=round(pc_fs, 2), totalMinutes=total_min),
    notes='짙은 남색 분체 도장 게시판에 자석으로 뜬 맑은 아크릴 명찰(얇은 새틴 은색 테, 일터 색 띠, 사람 없는 자리 사진, '
          '종이 속지에 짙은 잉크로 쓴 손글씨 직무 이름)이다. 곧 열릴 셋은 짙은 판에 흰 마커 손글씨다. '
          'PC의 quiet 자리는 어두운 남색 판이라 머리글은 밝은 글자로 얹는다.')
json.dump(man, open(P('manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
say('manifest.json', 'frameSecondsPc', man['timings']['frameSecondsPc'], 'totalMinutes', man['timings']['totalMinutes'])

# ── 4. 상자 확인 그림 ──
for kind in ('pc', 'phone'):
    s = man['s1'][kind]; im = Image.open(P(f's1-{kind}.png')).convert('RGB'); W, H = im.size; dr = ImageDraw.Draw(im)
    box = lambda v: (v[0] * W, v[1] * H, (v[0] + v[2]) * W, (v[1] + v[3]) * H)
    for j, e in s['jobs'].items():
        dr.rectangle(box(e['rect']), outline=(255, 214, 64), width=3)
        dr.rectangle(box(e['endRect']), outline=(64, 220, 255), width=2)
        dr.text((e['rect'][0] * W + 4, e['rect'][1] * H - 14), j, fill=(255, 214, 64))
    for j, e in s['coming'].items():
        dr.rectangle(box(e['rect']), outline=(200, 200, 200), width=2)
    if s['quiet']: dr.rectangle(box(s['quiet']), outline=(120, 255, 140), width=3); dr.text((s['quiet'][0] * W + 6, s['quiet'][1] * H + 6), 'quiet', fill=(120, 255, 140))
    im.save(P(f'check-rects-{kind}.png'))
say('check-rects-pc.png, check-rects-phone.png')

open(P('rects', '마감_점검.txt'), 'w', encoding='utf-8').write('\n'.join(report) + '\n')
if CLEAN:
    shutil.rmtree(P('frames'))
    for s in ('s1-pc.png', 's1-phone.png', 's3.png'):
        if os.path.exists(P(s)): os.remove(P(s))
    say('frames/ 와 스틸 PNG를 지웠다')
