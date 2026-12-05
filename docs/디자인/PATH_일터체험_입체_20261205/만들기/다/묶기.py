# -*- coding: utf-8 -*-
"""「다 · 일터 미니어처」 구운 프레임을 클립 · 스틸 · manifest.json · 상자 확인 그림으로 묶는다(2026-12-05).

  python -X utf8 묶기.py --res <결과 폴더> --rects <rects.json>
결과 폴더 안 frames/<샷>-<클립>/####.png 와 times.json 을 읽는다(미니어처.py가 쓴 것).
그래픽카드를 쓰지 않는다(ffmpeg과 Pillow만).
"""
import argparse, json, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

OPEN = ['care-home', 'hotel-front', 'duty-free']
COMING = ['medical-coordinator', 'customer-care', 'trade-office']
NAMES = {'care-home': '요양보호사', 'hotel-front': '호텔 프런트', 'duty-free': '면세점 판매',
         'medical-coordinator': '의료 코디네이터', 'customer-care': '고객상담', 'trade-office': '해외영업과 무역'}
CLIPS = ([(f's1-pc-{j}', f's1-pc-{j}') for j in OPEN] + [(f's1-phone-{j}', f's1-phone-{j}') for j in OPEN]
         + [('s2-record', 's2-record'), ('s2-keep', 's2-keep'), ('s4-check', 's4-check')])
LIMIT = 2.5 * 1024 * 1024
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..', '브랜드_폰트', 'SUIT', 'SUIT-SemiBold.otf'))


def frames(res, name):
    d = os.path.join(res, 'frames', name)
    fs = sorted(f for f in os.listdir(d) if f.endswith('.png'))
    return d, fs


def encode(src_dir, out, crf=21):
    vf = 'scale=out_color_matrix=bt709:out_range=tv'
    cmd = ['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', os.path.join(src_dir, '%04d.png'), '-vf', vf,
           '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', str(crf), '-preset', 'slow',
           '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
           '-movflags', '+faststart', '-an', out]
    subprocess.run(cmd, check=True)
    return os.path.getsize(out)


def jpg(png, out, hq=False):
    """s1(첫 화면) 스틸은 품질 92에 색 솎음 없이(4:4:4)(12-05 둘째 판 맹검: 휴대폰 그림이 화면 글보다 뿌옇다), 나머지는 규격대로 -q:v 3."""
    if hq:
        Image.open(png).convert('RGB').save(out, 'JPEG', quality=92, subsampling=0, optimize=True)
    else:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', png, '-q:v', '3', out], check=True)


PAGE = np.array([0xf2, 0xed, 0xe4], float)


def edge_colors(path):
    """네 가장자리(4화소 띠)의 평균 색(페이지 바탕 #f2ede4와 비교)."""
    im = np.asarray(Image.open(path).convert('RGB'), dtype=float)
    out = {}
    for k, px in (('위', im[:4]), ('아래', im[-4:]), ('왼', im[:, :4]), ('오른', im[:, -4:])):
        out[k] = [round(float(v), 1) for v in px.reshape(-1, 3).mean(0)]
    return out


def measure_glyphs(png, glyphs):
    """구운 쉬는 모습 그림에서 이름판 · 입간판마다 음절 높이(화소)를 잰다.
    미니어처.py가 준 잉크 상자(화면 비율)를 잘라, 판 밝기와 잉크 밝기의 가운데보다 어두운 정도로 잉크를 가르고, 손글씨 PNG에서 잰
    음절 자르는 자리(잉크 상자 폭에 대한 비율)마다 위아래 끝(어둠 0.5를 넘는 곳, 화소 사이는 선형 보간)을 재어 가운데값을 낸다."""
    im = np.asarray(Image.open(png).convert('L'), dtype=np.float32); H, W = im.shape
    out = []
    for g in glyphs:
        x, y, w, h = g['box']; bx0, by0, bw, bh = x * W, y * H, w * W, h * H
        pad = 0.10 * bh   # 판 여백(음절 높이의 0.2배 이상) 안에 머문다
        cx0, cx1 = int(np.floor(bx0 - pad)), int(np.ceil(bx0 + bw + pad))
        cy0, cy1 = int(np.floor(by0 - pad)), int(np.ceil(by0 + bh + pad))
        crop = im[cy0:cy1, cx0:cx1]
        paper, ink = np.percentile(crop, 95), np.percentile(crop, 3)
        dark = np.clip((paper - crop) / max(1.0, paper - ink), 0.0, 1.0)
        hs = []
        for f0, f1 in g['cuts']:
            c0 = int(round(bx0 + f0 * bw - cx0)) + 1; c1 = int(round(bx0 + f1 * bw - cx0)) - 1
            if c1 - c0 < 2: continue
            prof = dark[:, c0:c1].max(1); on = np.where(prof >= 0.5)[0]
            if not len(on): continue
            i, j = int(on[0]), int(on[-1])
            t = i - ((prof[i] - 0.5) / (prof[i] - prof[i - 1]) if i > 0 and prof[i] > prof[i - 1] else 0.0)
            b = j + ((prof[j] - 0.5) / (prof[j] - prof[j + 1]) if j + 1 < len(prof) and prof[j] > prof[j + 1] else 0.0)
            hs.append(b - t)
        out.append({'room': g['room'], 'key': g['key'], 'px': round(float(np.median(hs)), 2) if hs else None,
                    'syllables': [round(float(v), 2) for v in hs], 'expectPx': g['expectPx'],
                    'crop': [cx0, cy0, cx1, cy1], 'paper': round(float(paper), 1), 'ink': round(float(ink), 1)})
    return out


def glyph_sheet(png, meas, out):
    """잰 판들을 잘라 세 배로 키워 한 장에 모은다(칸마다 철자를 1:1로 보는 확인 그림)."""
    im = Image.open(png).convert('RGB')
    try: ft = ImageFont.truetype(FONT, 22)
    except Exception: ft = ImageFont.load_default()
    tiles = []
    for m in meas:
        x0, y0, x1, y1 = m['crop']; c = im.crop((x0, y0, x1, y1)); c = c.resize((c.width * 3, c.height * 3), Image.NEAREST)
        lab = f"{m['room']} / {m['key']}: {m['px']}px"
        t = Image.new('RGB', (max(c.width, 520), c.height + 34), (40, 40, 44)); t.paste(c, (0, 34))
        ImageDraw.Draw(t).text((6, 4), lab, fill=(240, 240, 240), font=ft); tiles.append(t)
    Wt = max(t.width for t in tiles); Ht = sum(t.height + 8 for t in tiles)
    sheet = Image.new('RGB', (Wt, Ht), (24, 24, 26)); yy = 0
    for t in tiles: sheet.paste(t, (0, yy)); yy += t.height + 8
    sheet.save(out)


def first_frame_of(mp4):
    fd, tmp = tempfile.mkstemp(suffix='.png'); os.close(fd)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp4, '-frames:v', '1', tmp], check=True)
    im = Image.open(tmp).convert('RGB'); im.load(); os.remove(tmp)
    return im


def mad(a, b):
    """두 그림의 평균 절대 차(0~255)와 최대 차."""
    d = ImageChops.difference(a.convert('RGB'), b.convert('RGB'))
    st = ImageStat.Stat(d)
    return sum(st.mean) / 3, max(x[1] for x in d.getextrema())


def clip_checks(res, name):
    d, fs = frames(res, name)
    ims = [Image.open(os.path.join(d, f)).convert('RGB') for f in fs]
    steps = [mad(a, b)[0] for a, b in zip(ims[:-1], ims[1:])]
    tail = [mad(ims[-8], x) for x in ims[-7:]]
    first_move = next((i + 1 for i, s in enumerate(steps) if s > 0.05), None)
    return {'n': len(ims), 'firstMoveFrame': first_move, 'tailMaxMean': round(max(t[0] for t in tail), 3),
            'tailMaxPixel': max(t[1] for t in tail), 'stepMax': round(max(steps), 3),
            'stepMaxAt': steps.index(max(steps)) + 1, 'steps': [round(s, 3) for s in steps]}


def draw_rects(still, side, out):
    im = Image.open(still).convert('RGB'); W, H = im.size
    dr = ImageDraw.Draw(im, 'RGBA')
    try: ft = ImageFont.truetype(FONT, max(14, W // 70))
    except Exception: ft = ImageFont.load_default()
    def box(r, col, width=3, dash=False, label=None):
        x, y, w, h = r[0] * W, r[1] * H, r[2] * W, r[3] * H
        if dash:
            step = 12
            for xx in range(int(x), int(x + w), step * 2):
                dr.line([(xx, y), (min(xx + step, x + w), y)], fill=col, width=width)
                dr.line([(xx, y + h), (min(xx + step, x + w), y + h)], fill=col, width=width)
            for yy in range(int(y), int(y + h), step * 2):
                dr.line([(x, yy), (x, min(yy + step, y + h))], fill=col, width=width)
                dr.line([(x + w, yy), (x + w, min(yy + step, y + h))], fill=col, width=width)
        else:
            dr.rectangle([x, y, x + w, y + h], outline=col, width=width)
        if label: dr.text((x + 6, y + 4), label, fill=col, font=ft)
    if side.get('quiet'):
        q = side['quiet']; dr.rectangle([q[0] * W, q[1] * H, (q[0] + q[2]) * W, (q[1] + q[3]) * H], fill=(61, 107, 201, 40), outline=(61, 107, 201, 255), width=3)
        dr.text((q[0] * W + 8, q[1] * H + 6), 'quiet', fill=(61, 107, 201, 255), font=ft)
    for j, v in side['jobs'].items():
        box(v['rect'], (249, 104, 89, 255), 3, False, NAMES[j])
        box(v['endRect'], (125, 180, 90, 255), 2, True)
    for j, v in side['coming'].items():
        box(v['rect'], (99, 99, 106, 255), 2, False, NAMES[j])
    im.save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--res', required=True); ap.add_argument('--rects', required=True)
    ap.add_argument('--skip-encode', action='store_true')
    a = ap.parse_args(); res = a.res
    rects = json.load(open(a.rects, encoding='utf-8'))
    report = {'clips': {}, 'stills': {}, 'sizes': {}}
    old_rep = os.path.join(res, 'frames', 'check-report.json')
    old_sizes = json.load(open(old_rep, encoding='utf-8')).get('sizes', {}) if os.path.exists(old_rep) else {}

    # 1) 클립. s1 고름 클립은 CRF 18(12-05 둘째 판 맹검: 휴대폰 그림이 뿌옇다), 나머지는 규격대로 21에서 2.5MB 아래까지
    for name, src in CLIPS:
        d, fs = frames(res, src)
        out = os.path.join(res, name + '.mp4')
        if not a.skip_encode:
            crf = 18 if name.startswith('s1-') else 21
            size = encode(d, out, crf)
            while size > LIMIT and crf < 28 and not name.startswith('s1-'):
                crf += 1; size = encode(d, out, crf)
            if size > LIMIT: print(f'주의: {name}.mp4가 CRF {crf}에서 {size / 1048576:.2f}MB다(2.5MB 넘음)')
            report['sizes'][name] = {'bytes': size, 'crf': crf}
        elif name in old_sizes:                     # 인코딩을 건너뛰면 앞서 잰 크기와 crf를 그대로 둔다
            report['sizes'][name] = old_sizes[name]
        report['clips'][name] = clip_checks(res, src)

    # 2) 스틸
    def last(src):
        d, fs = frames(res, src); return os.path.join(d, fs[-1])
    def first(src):
        d, fs = frames(res, src); return os.path.join(d, fs[0])
    stills = {'s1-pc.jpg': first('s1-pc-care-home'), 's1-phone.jpg': first('s1-phone-care-home'),
              's2-record-start.jpg': first('s2-record'), 's2-record-end.jpg': last('s2-record'),
              's2-keep-end.jpg': last('s2-keep'), 's3-records.jpg': first('s3-records'),
              's4-check-start.jpg': first('s4-check'), 's4-check-end.jpg': last('s4-check')}
    for j in OPEN:
        stills[f's1-pc-{j}-end.jpg'] = last(f's1-pc-{j}')
        stills[f's1-phone-{j}-end.jpg'] = last(f's1-phone-{j}')
    for k, v in stills.items():
        jpg(v, os.path.join(res, k), hq=k.startswith('s1-'))

    # 2-1) 첫 화면 스스로 보기: 이름판 · 입간판 글자 높이 실측(쉬는 모습 PNG), 칸별 확인 그림, 가장자리 색
    report['glyphs'] = {}; report['edges'] = {}; report['gaps'] = {}
    for kind in ('pc', 'phone'):
        if 'glyphs' not in rects[kind]: continue
        rest = first(f's1-{kind}-care-home')
        meas = measure_glyphs(rest, rects[kind]['glyphs'])
        names = [m['px'] for m in meas if m['key'] != 'coming-soon']; soon = [m['px'] for m in meas if m['key'] == 'coming-soon']
        report['glyphs'][kind] = {'names': {m['room']: m['px'] for m in meas if m['key'] != 'coming-soon'},
                                  'soon': {m['room']: m['px'] for m in meas if m['key'] == 'coming-soon'},
                                  'nameMin': min(names), 'nameMax': max(names), 'nameRatio': round(max(names) / min(names), 3),
                                  'soonMin': min(soon), 'soonMax': max(soon), 'detail': meas}
        glyph_sheet(rest, meas, os.path.join(res, 'frames', f'check-glyphs-{kind}.png'))
        report['gaps'][kind] = rects[kind].get('gaps')
    for k in ('s1-pc.jpg', 's1-phone.jpg') + tuple(f's1-{kd}-{j}-end.jpg' for kd in ('pc', 'phone') for j in OPEN):
        report['edges'][k] = edge_colors(os.path.join(res, k))

    # 3) 이어짐 확인: 고름 클립 첫 프레임 = 쉬는 스틸, keep 첫 프레임 = record 끝
    cont = {}
    for kind in ('pc', 'phone'):
        base = Image.open(first(f's1-{kind}-care-home')).convert('RGB')
        for j in OPEN:
            cont[f's1-{kind}-{j} f0 대 s1-{kind}'] = mad(base, Image.open(first(f's1-{kind}-{j}')))
    cont['s2-keep f0 대 s2-record 끝'] = mad(Image.open(last('s2-record')), Image.open(first('s2-keep')))
    for name, src in CLIPS:
        mp4 = os.path.join(res, name + '.mp4')
        if os.path.exists(mp4):
            stj = {'s1-pc-': 's1-pc.jpg', 's1-phone-': 's1-phone.jpg'}
            ref = next((v for k, v in stj.items() if name.startswith(k)), None)
            ref = ref or {'s2-record': 's2-record-start.jpg', 's2-keep': 's2-record-end.jpg', 's4-check': 's4-check-start.jpg'}[name]
            cont[f'{name}.mp4 첫 프레임 대 {ref}'] = mad(first_frame_of(mp4), Image.open(os.path.join(res, ref)))
    report['continuity'] = {k: [round(v[0], 3), v[1]] for k, v in cont.items()}

    # 4) manifest
    def side(kind, w, h, still, quiet):
        r = rects[kind]
        return {'w': w, 'h': h, 'still': still, 'quiet': quiet,
                'jobs': {j: {'rect': r['jobs'][j]['rect'], 'clip': f's1-{kind}-{j}.mp4', 'end': f's1-{kind}-{j}-end.jpg',
                             'endRect': r['jobs'][j]['endRect']} for j in OPEN},
                'coming': {j: {'rect': r['coming'][j]['rect']} for j in COMING}}
    allpc = rects['pc']['all']
    # 조용한 자리(머리글 자리): 오른쪽 끝은 쉬는 모습의 물체에서 3% 띄우고, 고름 클립 끝에서 장면이 넓어져도 0.5% 남게.
    # 세로는 머리글이 묶음 높이 가운데에 오게 둔다. 쪽은 quiet의 y를 머리글 윗변으로 쓰고, 1440 폭에서 머리글 덩어리는
    # 무대 높이의 약 29%(235px)다(12-05 둘째 판 맹검: 머리글 아래 왼쪽이 크게 비었다).
    qx1 = round(min(allpc[0] - 0.03, min(rects['pc']['jobs'][j]['endAll'][0] for j in OPEN) - 0.005), 3)
    QH = 0.29; bcy = allpc[1] + allpc[3] / 2
    quiet = [0.03, round(bcy - QH / 2, 3), round(qx1 - 0.03, 3), QH]
    times = {}; copies = {}
    for name, src in CLIPS + [('s3-records', 's3-records')]:
        latest = {}
        for line in open(os.path.join(res, 'frames', src, 'frames.jsonl'), encoding='utf-8'):
            row = json.loads(line)
            if row['scale'] == 100: latest[row['f']] = row        # 같은 프레임을 다시 구웠으면 마지막 것
        times[src] = [r['sec'] for r in latest.values() if r['how'] == '굽기']
        copies[src] = sum(1 for r in latest.values() if r['how'] == '복사')
    pc = [s for j in OPEN for s in times[f's1-pc-{j}']]
    total = sum(sum(v) for v in times.values())
    man = {
        'direction': '다', 'title': '일터 미니어처',
        's1': {'pc': side('pc', 1600, 900, 's1-pc.jpg', quiet), 'phone': side('phone', 1290, 1720, 's1-phone.jpg', None)},
        's2': {'record': {'clip': 's2-record.mp4', 'start': 's2-record-start.jpg', 'end': 's2-record-end.jpg'},
               'keep': {'clip': 's2-keep.mp4', 'end': 's2-keep-end.jpg'}},
        's3': {'still': 's3-records.jpg'},
        's4': {'clip': 's4-check.mp4', 'start': 's4-check-start.jpg', 'end': 's4-check-end.jpg'},
        'timings': {'frameSecondsPc': round(sum(pc) / max(1, len(pc)), 2), 'totalMinutes': round(total / 60, 1)},
        'notes': ('페이지 바탕색(#f2ede4)과 같은 무광 탁자 위에 벽 구성이 똑같은 단면 미니어처 방 여섯을 Cycles로 구웠다. 첫 화면은 직교 카메라라 '
                  '여섯 방이 같은 각도와 크기로 보이고, 방 사이에 탁자가 보이게 띄웠다(PC는 열린 셋이 윗줄인 3열 2줄, 휴대폰은 2열 3줄). '
                  '장면 속 글은 모두 그림 엔진 손글씨이고 여섯 이름의 글자 높이가 같다. 고르면 그 방의 천장 등이 켜지고 그 방 쪽으로 6% 다가가며 바닥의 빛 판 다섯이 하루 순서로 밝아진다. '
                  '맺음은 작은 인쇄기에서 기록(제목, 이름, 날짜)이 나와 「내 계정」 서랍으로 들어가고, 확인은 종이 둘레에 맑은 빛이 한 번 돈다.'),
    }
    with open(os.path.join(res, 'manifest.json'), 'w', encoding='utf-8') as fp:
        json.dump(man, fp, ensure_ascii=False, indent=2)
    report['timings'] = {k: {'초': round(sum(v), 1), '구운 프레임': len(v), '복사 프레임': copies[k],
                             '한 프레임 평균 초': round(sum(v) / max(1, len(v)), 2)} for k, v in times.items()}
    report['timings']['total_min'] = round(total / 60, 2)

    # 5) 상자 확인 그림
    draw_rects(os.path.join(res, 's1-pc.jpg'), man['s1']['pc'], os.path.join(res, 'check-rects-pc.png'))
    draw_rects(os.path.join(res, 's1-phone.jpg'), man['s1']['phone'], os.path.join(res, 'check-rects-phone.png'))

    with open(os.path.join(res, 'frames', 'check-report.json'), 'w', encoding='utf-8') as fp:
        json.dump(report, fp, ensure_ascii=False, indent=1)
    for k, v in report['clips'].items():
        print(f"{k}: n {v['n']} · 처음 움직임 f{v['firstMoveFrame']} · 끝 8프레임 최대 평균차 {v['tailMaxMean']} (화소 최대 {v['tailMaxPixel']}) · 한 걸음 최대 {v['stepMax']} @f{v['stepMaxAt']}")
    for k, v in report['sizes'].items(): print(f'{k}.mp4 {v["bytes"] / 1048576:.2f} MB (crf {v["crf"]})')
    for k, v in report['continuity'].items(): print(f'{k}: 평균차 {v[0]} · 최대 {v[1]}')
    for kind, g in report['glyphs'].items():
        print(f'[{kind}] 이름 음절 높이 실측(px):', ', '.join(f'{NAMES[r]} {v}' for r, v in g['names'].items()),
              f'| 가장 작은 값 {g["nameMin"]} · 가장 큰 값 {g["nameMax"]} (비 {g["nameRatio"]})',
              f'| 곧 열려요 {g["soonMin"]}~{g["soonMax"]}')
    for k, v in report['edges'].items(): print(f'가장자리 {k}:', v)
    print('굽기 시간', report['timings'])


if __name__ == '__main__':
    main()
