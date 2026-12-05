# 가 · 하루의 줄(입체): 구운 프레임을 클립과 스틸로 묶고 manifest.json과 확인 그림을 만든다(2026-12-05).
#   python -X utf8 가_마감.py <시안/가 폴더> [--notes "manifest에 넣을 한두 문장"]
# 굽기는 움직이는 프레임만 하고(가_굽기.py --frames 1,4-64), 멈춘 프레임은 여기서 같은 그림을 복사해 채운다.
# 그래서 스틸 = 클립 첫 프레임, 끝 8프레임 이상이 같은 그림이 된다.
import os, sys, json, shutil, subprocess, re, glob, argparse, filecmp
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('--notes', default='')
ap.add_argument('--total-minutes', type=float, default=None,
                help='manifest의 totalMinutes(제 크기 굽기에 그래픽카드를 쓴 시간, 블렌더 시작과 장면 짓기 포함). 없으면 프레임 굽기 초의 합')
A = ap.parse_args()
OUT = A.out; FR = os.path.join(OUT, 'frames')
REPO = 'D:/SYNK-worktrees/SYNK-appsscript/workday-boost-704da3'
FONT = REPO + '/docs/브랜드_폰트/SUIT/SUIT-SemiBold.otf'
OPEN = ['care-home', 'hotel-front', 'duty-free']
COMING = ['medical-coordinator', 'customer-care', 'trade-office']


def fp(name, f): return os.path.join(FR, name, f'{f:04d}.png')


def load(p): return np.asarray(Image.open(p).convert('RGB'), np.int16)


def diff(a, b):
    d = np.abs(load(a) - load(b)); return float(d.mean()), int(d.max())


# ── 클립마다: (프레임 폴더, 길이, 채울 규칙 f -> (폴더, 프레임) 또는 None=구운 그대로) ──
CLIPS = []
for shot in ('pc', 'phone'):
    for job in OPEN:
        def rule(f, shot=shot, job=job):
            if f <= 3: return (f'{shot}-care-home', 1)            # 세 클립 모두 같은 쉬는 그림(= s1 스틸)에서 시작
            if f >= 65: return (f'{shot}-{job}', 64)
            return None
        CLIPS.append(dict(name=f'{shot}-{job}', mp4=f's1-{shot}-{job}.mp4', n=72, rule=rule))
# 맺음은 1, 5~56프레임을 굽는다(2~4는 카드가 아직 그림 위 밖이라 1과 같고, 56프레임부터 멈춘다). 57프레임부터는 56프레임
# (끝 모습, s2-record-end.jpg이자 s2-keep의 첫 장)을 그대로 쓴다(12-05 손글씨 판에서 기록 카드를 통째로 다시 구웠다).
CLIPS.append(dict(name='s2-record', mp4='s2-record.mp4', n=84,
                  rule=lambda f: ('s2-record', 1) if 2 <= f <= 4 else (('s2-record', 56) if f >= 57 else None)))
CLIPS.append(dict(name='s2-keep', mp4='s2-keep.mp4', n=60,
                  rule=lambda f: ('s2-record', 56) if f <= 3 else (('s2-keep', 47) if f >= 48 else None)))
CLIPS.append(dict(name='s4-check', mp4='s4-check.mp4', n=72,                     # 빛 띠는 4~55프레임에만 있다
                  rule=lambda f: ('s4-check', 1) if 2 <= f <= 3 or f >= 56 else None))

report = {'first_frame_vs_rest': {}, 'clips': {}}

# 고름 클립 셋의 첫 프레임(각자 구운 것)이 쉬는 그림과 얼마나 같은지 먼저 잰다(덮어쓰기 전에)
for shot in ('pc', 'phone'):
    for job in OPEN[1:]:
        own = fp(f'{shot}-{job}', 1)
        # 새로 구운 첫 프레임(쉬는 그림을 복사해 둔 것과 다른 것)이면 .own으로 남겨 둔다(다시 구우면 새것으로 바뀐다)
        if os.path.exists(own) and not filecmp.cmp(own, fp(f'{shot}-care-home', 1), shallow=False): shutil.copyfile(own, own + '.own')
        if os.path.exists(own + '.own'):
            report['first_frame_vs_rest'][f'{shot}-{job}'] = diff(own + '.own', fp(f'{shot}-care-home', 1))

for c in CLIPS:
    for f in range(1, c['n'] + 1):
        src = c['rule'](f)
        if src is None:
            assert os.path.exists(fp(c['name'], f)), f'구운 프레임이 없다: {fp(c["name"], f)}'
            continue
        s = fp(*src)
        if os.path.abspath(s) != os.path.abspath(fp(c['name'], f)): shutil.copyfile(s, fp(c['name'], f))

# ── 인코딩: 규격 명령에 BT.709 변환과 표시만 더했다(스틸 JPG와 클립 첫 프레임의 색이 브라우저에서 같게) ──
def encode(c):
    out = os.path.join(OUT, c['mp4'])
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', os.path.join(FR, c['name'], '%04d.png'),
                    '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21',
                    '-preset', 'slow', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                    '-movflags', '+faststart', '-an', out], check=True)
    return out


def jpg(src, name):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-q:v', '3', os.path.join(OUT, name)], check=True)


for c in CLIPS:
    p = encode(c); c['bytes'] = os.path.getsize(p)

jpg(fp('pc-care-home', 1), 's1-pc.jpg'); jpg(fp('phone-care-home', 1), 's1-phone.jpg')
for shot in ('pc', 'phone'):
    for job in OPEN: jpg(fp(f'{shot}-{job}', 72), f's1-{shot}-{job}-end.jpg')
jpg(fp('s2-record', 1), 's2-record-start.jpg'); jpg(fp('s2-record', 84), 's2-record-end.jpg')
jpg(fp('s2-keep', 60), 's2-keep-end.jpg')
jpg(os.path.join(OUT, 's3-rest.png'), 's3-records.jpg')
jpg(fp('s4-check', 1), 's4-check-start.jpg'); jpg(fp('s4-check', 72), 's4-check-end.jpg')


# ── 스스로 보기(숫자): 첫 프레임 = 스틸, 끝 8프레임 멈춤, 움직이지 않는 자리의 깜빡임 ──
def mp4_first(mp4):
    tmp = os.path.join(OUT, '_first.png')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mp4, '-vframes', '1', tmp], check=True)
    return tmp


# 깜빡임은 움직임이 닿지 않는 자리(PC 위 36%의 빈 벽, 휴대폰 아래 18%, 가까운 장면 아래 12%)에서 프레임 사이 차이로 본다
STILL_AREA = {'pc-': (0.0, 0.0, 1.0, 0.36), 'phone-': (0.0, 0.82, 1.0, 1.0), 's2-': (0.0, 0.88, 1.0, 1.0), 's4-': (0.0, 0.88, 1.0, 1.0)}
for c in CLIPS:
    n = c['n']; name = c['name']
    x0, y0, x1, y1 = next(v for k, v in STILL_AREA.items() if name.startswith(k))
    first = load(fp(name, 1)); H, W = first.shape[:2]
    cut = lambda a: a[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)]
    flick = []
    prev = cut(first)
    for f in range(2, n + 1):
        cur = cut(load(fp(name, f))); flick.append(float(np.abs(cur - prev).mean())); prev = cur
    tail_same = all(diff(fp(name, f), fp(name, n))[1] == 0 for f in range(n - 7, n + 1))
    start_jpg = {'pc-care-home': 's1-pc.jpg', 'phone-care-home': 's1-phone.jpg', 's2-record': 's2-record-start.jpg',
                 's4-check': 's4-check-start.jpg', 's2-keep': 's2-record-end.jpg'}.get(name, 's1-pc.jpg' if name.startswith('pc') else 's1-phone.jpg')
    f1 = mp4_first(os.path.join(OUT, c['mp4']))
    first_vs_still = diff(f1, os.path.join(OUT, start_jpg))
    jump = None
    if name.startswith(('pc-', 'phone-')) and not name.endswith('care-home'):
        jump = diff(fp(name, 3), fp(name, 4))
    report['clips'][c['mp4']] = {'MB': round(c['bytes'] / 1e6, 2), 'last8_identical': tail_same,
                                 'still_area_max_mean_step': round(max(flick), 3),
                                 'mp4_first_vs_still_jpg_mean_max': [round(first_vs_still[0], 2), first_vs_still[1]],
                                 'own_f3_to_f4_mean_max': jump}
if os.path.exists(os.path.join(OUT, '_first.png')): os.remove(os.path.join(OUT, '_first.png'))


# ── manifest ──
def rj(shot, clip, f):
    return json.load(open(os.path.join(OUT, f'rects_{shot}_{clip}_f{f}.json'), encoding='utf-8'))


def r4(v): return [round(x, 4) for x in v]


def shot_block(shot, w, h, still):
    rest = rj(shot, 'care-home', 1)
    jobs = {}
    for job in OPEN:
        end = rj(shot, job, 64)
        jobs[job] = {'rect': r4(rest['rects'][job]), 'clip': f's1-{shot}-{job}.mp4', 'end': f's1-{shot}-{job}-end.jpg',
                     'endRect': r4(end['rects'][job])}
    coming = {job: {'rect': r4(rest['rects'][job])} for job in COMING}
    quiet = None
    if shot == 'pc':
        # 줄이 화면 왼쪽 밖에서 오른쪽 밖까지 가로지르므로(12-05 손글씨 판) 조용한 자리는 줄과 집게 머리 위의 왼쪽 벽이다.
        # 가장 높은 집게 머리나 줄에서 4% 띄운다(위쪽 벽에는 물체도 그림자 경계도 없다).
        top = min([v[1] for v in rest['rects'].values()] + [c['ymin_in'] for c in rest['cords']])
        quiet = [0.03, 0.05, 0.50, round(top - 0.04 - 0.05, 4)]
    return {'w': w, 'h': h, 'still': still, 'quiet': quiet, 'jobs': jobs, 'coming': coming}


# 굽는 시간: 제 크기 굽기의 블렌더 기록(logs/<이름>.log)에서 프레임마다 걸린 초를 모은다.
per = {}
for name in [c['name'] for c in CLIPS] + ['s3-rest']:
    p = os.path.join(OUT, 'logs', name + '.log')
    if not os.path.exists(p): continue
    secs = [float(m.group(1)) for m in re.finditer(r'굽기 \S+(?: \d+)? ([\d.]+) 초', open(p, encoding='utf-8').read())]
    per[name] = secs
pc = [s for n, v in per.items() if n.startswith('pc-') for s in v]
tim = {'frameSecondsPc': round(sum(pc) / len(pc), 2) if pc else 0.0,
       'totalMinutes': A.total_minutes if A.total_minutes is not None else round(sum(sum(v) for v in per.values()) / 60, 1)}
report['frame_render_minutes_sum'] = round(sum(sum(v) for v in per.values()) / 60, 1)
report['timings'] = {n: {'frames': len(v), 'seconds': round(sum(v), 1)} for n, v in per.items()}
man = {
    'direction': '가', 'title': '하루의 줄(입체)',
    's1': {'pc': shot_block('pc', 1600, 900, 's1-pc.jpg'), 'phone': shot_block('phone', 1080, 1440, 's1-phone.jpg')},
    's2': {'record': {'clip': 's2-record.mp4', 'start': 's2-record-start.jpg', 'end': 's2-record-end.jpg'},
           'keep': {'clip': 's2-keep.mp4', 'end': 's2-keep-end.jpg'}},
    's3': {'still': 's3-records.jpg'},
    's4': {'clip': 's4-check.mp4', 'start': 's4-check-start.jpg', 'end': 's4-check-end.jpg'},
    'timings': {'frameSecondsPc': tim.get('frameSecondsPc', 0.0), 'totalMinutes': tim.get('totalMinutes', 0.0)},
    'notes': A.notes,
}
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


# ── 확인 그림: manifest 상자를 스틸 위에 ──
def check_img(shot):
    blk = man['s1'][shot]; im = Image.open(os.path.join(OUT, blk['still'])).convert('RGB'); W, H = im.size
    d = ImageDraw.Draw(im); ft = ImageFont.truetype(FONT, max(14, W // 70))

    def box(r, col, wd, label, dy=0):
        x, y, w, h = r[0] * W, r[1] * H, r[2] * W, r[3] * H
        d.rectangle([x, y, x + w, y + h], outline=col, width=wd)
        d.text((x + 4, y + 2 + dy), label, fill=col, font=ft)

    if blk['quiet']: box(blk['quiet'], (61, 107, 201), 3, 'quiet')
    for job, v in blk['jobs'].items():
        box(v['endRect'], (249, 104, 89), 2, f'{job} end', dy=-ft.size - 4)
        box(v['rect'], (60, 150, 70), 3, job)
    for job, v in blk['coming'].items(): box(v['rect'], (120, 120, 120), 2, job)
    im.save(os.path.join(OUT, f'check-rects-{shot}.png'))


check_img('pc'); check_img('phone')
json.dump(report, open(os.path.join(OUT, 'self-check.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(report, ensure_ascii=False, indent=1))
print('manifest ok')
