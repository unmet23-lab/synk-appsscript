# -*- coding: utf-8 -*-
"""「다 · 일터 미니어처」 일터별 맺음 · 남긴 기록 · 확인 프레임(기록판.py)을 클립과 스틸로 묶고 manifest의 s2 · s3 · s4를 일터별로 고친다(2026-12-05).

  python -X utf8 기록묶기.py --res <결과 폴더> [--jobs hotel-front,duty-free,trade-office] [--crf 21]
frames/s2-record-<일터> · s2-keep-<일터> · s3-records-<일터> · s4-check-<일터>를 읽어 다음을 쓴다.
  s2-record-<일터>.mp4 · -start.jpg · -end.jpg, s2-keep-<일터>.mp4 · -end.jpg, s3-records-<일터>.jpg, s4-check-<일터>.mp4 · -start.jpg · -end.jpg
  manifest.json의 s2 · s3 · s4(일터별), check-records.png, frames/_check/records-check.json(있던 일터 값에 덧쓴다)
요양보호사(care-home)는 앞 판의 이름을 그대로 쓴다: frames/s2-record · s2-keep · s3-records · s4-check를 읽어 s2-record.mp4 …에 쓴다.
  --jobs care-home으로 앞 판에 구운 프레임을 새 방식으로 다시 묶을 수 있다(제자리에 덮어쓰니 앞 파일은 먼저 지난판_격자/로 옮긴다).
  이때 굽기 시간(timings.records…)은 새로 구운 일터만 센다.
인코딩은 CRF 21(2.5MB 아래)에 끝 멈춤이 클립에서도 화소까지 같게(무대묶기.py encode_still_tail), 스틸은 JPEG -q:v 3. 그래픽카드를 쓰지 않는다.
12-06 여섯째 굽기: 기록판.py가 뒤 바탕을 페이지 바탕 #f7f7f4로 바꾸고 둘레에 화소를 더 구워(프레임 폴더 report.json의 overscan)
묶을 때 잘라 1080×1080으로 만든다. 확인 판(s4)은 큰 무대와 같은 잣대로 스틸 · PNG의 네 귀퉁이 화소와 가장자리 띠 평균이 바탕색 ±2,
풀어낸 클립 첫 · 끝 프레임이 ±3 안인지 잰다. 맺음 판(s2)은 방 안이 그림을 채워 가장자리가 바탕이 아니니 귀퉁이 값만 적는다.
report.json이 있는(이번에 새로 구운) 일터만 굽기 시간에 센다.
"""
import argparse, json, os, subprocess, importlib.util
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, fn):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod


K = _load('bundle_grid', '묶기.py')
ST = _load('bundle_stage', '무대묶기.py')

ORDER = ['hotel-front', 'trade-office', 'care-home', 'duty-free']
NAMES = ST.NAMES
N = {'s2-record': 82, 's2-keep': 58, 's3-records': 1, 's4-check': 70}
LIMIT = 2.5 * 1024 * 1024
OLD = {'s2': {'record': {'clip': 's2-record.mp4', 'start': 's2-record-start.jpg', 'end': 's2-record-end.jpg'},
              'keep': {'clip': 's2-keep.mp4', 'end': 's2-keep-end.jpg'}},
       's3': {'still': 's3-records.jpg', 'cards': ['care-home', 'hotel-front', 'duty-free']},
       's4': {'clip': 's4-check.mp4', 'start': 's4-check-start.jpg', 'end': 's4-check-end.jpg'}}


def back_jobs(job):
    return [j for j in ORDER if j != job][:2]


def fname(base, job):
    """프레임 폴더와 내보낼 파일의 이름 줄기. 요양보호사는 앞 판 이름(일터 꼬리 없음)을 그대로 쓴다."""
    return base if job == 'care-home' else f'{base}-{job}'


def pngs(res, name, n):
    d = os.path.join(res, 'frames', name)
    fs = sorted(f for f in os.listdir(d) if f.endswith('.png')) if os.path.isdir(d) else []
    if fs != [f'{i:04d}.png' for i in range(n)]: raise SystemExit(f'{name}: 프레임이 {n}장이 아니다({len(fs)})')
    return d, [os.path.join(d, f) for f in fs]


def arr(p):
    return np.asarray(Image.open(p).convert('RGB'), dtype=np.int16)


def crop_of(d):
    """프레임 폴더 report.json의 overscan(기록판.py가 둘레에 더 구운 화소)으로 자를 상자 (x, y, 너비, 높이). 없으면 None."""
    p = os.path.join(d, 'report.json')
    if not os.path.exists(p): return None
    r = json.load(open(p, encoding='utf-8')); mx, my = r.get('overscan') or [0, 0]
    if not (mx or my): return None
    w, h = r['size']; return (mx, my, w, h)


def load(p, box):
    im = Image.open(p).convert('RGB')
    return im.crop((box[0], box[1], box[0] + box[2], box[1] + box[3])) if box else im


def jpg_still(png, out, box):
    """스틸 JPEG(규격대로 ffmpeg -q:v 3). 둘레를 더 구운 프레임은 잘라서."""
    if not box: return K.jpg(png, out)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', png, '-vf', f'crop={box[2]}:{box[3]}:{box[0]}:{box[1]}', '-q:v', '3', out], check=True)


def farr(im):
    return np.asarray(im.convert('RGB') if isinstance(im, Image.Image) else im, dtype=float)


def bake_seconds(d):
    latest = {}
    p = os.path.join(d, 'frames.jsonl')
    if not os.path.exists(p): return 0.0, 0, 0
    for line in open(p, encoding='utf-8'):
        r = json.loads(line)
        if r['scale'] == 100: latest[r['f']] = r
    baked = [r['sec'] for r in latest.values() if r['how'] == '굽기']
    return round(sum(baked), 1), len(baked), sum(1 for r in latest.values() if r['how'] == '복사')


def one_job(res, job, crf):
    out = {'s2': {}, 's3': {}, 's4': {}}; chk = {'clips': {}, 'continuity': {}, 'bake': {}, 'page': {}, 'corners': {}}
    clips = {'s2-record': ('s2', 'record'), 's2-keep': ('s2', 'keep'), 's4-check': ('s4', None)}
    for base, (sec, sub) in clips.items():
        name = fname(base, job); d, fs = pngs(res, name, N[base])
        # 끝에 멈춘 구간이 클립을 풀어도 화소까지 같게 굽는다(무대묶기.py encode_still_tail: B 프레임 끔, 멈춘 뒤 잔차 0)
        mp4 = name + '.mp4'; c = crf; box = crop_of(d)
        size, still_from = ST.encode_still_tail(d, os.path.join(res, mp4), c, N[base], crop=box)
        while size > LIMIT and c < 28:
            c += 1; size, still_from = ST.encode_still_tail(d, os.path.join(res, mp4), c, N[base], crop=box)
        e = {'clip': mp4}
        if base != 's2-keep':
            jpg_still(fs[0], os.path.join(res, f'{name}-start.jpg'), box); e['start'] = f'{name}-start.jpg'
        jpg_still(fs[-1], os.path.join(res, f'{name}-end.jpg'), box); e['end'] = f'{name}-end.jpg'
        if sub: out[sec][sub] = e
        else: out[sec] = e
        tail = [arr(p) for p in fs[-8:]]
        cc = K.clip_checks(res, name)
        w_, h_ = (box[2], box[3]) if box else Image.open(fs[0]).size; n_ = N[base]
        dec = ST.decode(os.path.join(res, mp4), n_ - 8, n_ - 1, w_, h_)
        chk['clips'][name] = {'bytes': size, 'crf': c, 'n': cc['n'], 'firstMoveFrame': cc['firstMoveFrame'], 'stillFrom': still_from,
                              'tailPixelSame': all(np.array_equal(tail[0], t) for t in tail[1:]),
                              'tailClipSame': len(dec) == 8 and all(np.array_equal(dec[0], t) for t in dec[1:]), 'stepMax': cc['stepMax']}
        f0 = Image.fromarray(ST.decode(os.path.join(res, mp4), 0, 0, w_, h_)[0])   # 정확한 bt709 되돌림(무대묶기.py decode)
        ref = e.get('start') or out['s2']['record']['end']
        chk['continuity'][f'{mp4} 첫 프레임 대 {ref}'] = [round(v, 3) for v in K.mad(f0, Image.open(os.path.join(res, ref)))]
        chk['bake'][name] = bake_seconds(d)
        # 바탕색: 파일마다 네 귀퉁이 화소(스틸 · 구운 PNG · 풀어낸 클립 첫 · 끝). 확인 판은 큰 무대와 같은 잣대(±2, 클립 ±3)로 잰다
        imgs = {'pngFirst': farr(load(fs[0], box)), 'pngLast': farr(load(fs[-1], box)),
                'clipFirst': farr(f0), 'clipLast': farr(dec[-1])}
        if 'start' in e: imgs['jpgStart'] = farr(Image.open(os.path.join(res, e['start'])))
        imgs['jpgEnd'] = farr(Image.open(os.path.join(res, e['end'])))
        chk['corners'][name] = {k: ST.corners(v, 1) for k, v in imgs.items()}
        chk['clips'][name]['overscan'] = list(box[:2]) if box else None
        if base == 's4-check':
            pg = {k: ST.page_check(v, ST.CLIP_TOL if k.startswith('clip') else ST.EDGE_TOL) for k, v in imgs.items()}
            chk['page'][name] = pg
            bad = [k for k, v in pg.items() if not v['ok']]
            if bad: raise SystemExit(f'{name}: 바탕색이 맞지 않는다 {bad} ' + json.dumps({k: (pg[k]['cornerDev'], pg[k]['bandDev']) for k in bad}, ensure_ascii=False))
    # keep 첫 프레임 = record 끝(구운 PNG끼리 화소까지)
    _, rf = pngs(res, fname('s2-record', job), N['s2-record']); _, kf = pngs(res, fname('s2-keep', job), N['s2-keep'])
    chk['continuity']['keep 0 = record 끝(PNG)'] = bool(np.array_equal(arr(rf[-1]), arr(kf[0])))
    n3 = fname('s3-records', job); d3, f3 = pngs(res, n3, 1)
    K.jpg(f3[0], os.path.join(res, f'{n3}.jpg'))
    # 요양보호사 서랍은 앞 판에 구운 그대로(뒤 두 장이 호텔 프런트와 면세점 판매)
    out['s3'] = {'still': f'{n3}.jpg', 'cards': list(OLD['s3']['cards']) if job == 'care-home' else [job] + back_jobs(job)}
    chk['bake'][n3] = bake_seconds(d3)
    return out, chk


def regression(res):
    """기록판.py로 요양보호사 판을 다시 구운 프레임(…-care-home-검사)이 있으면 지난 판 같은 프레임과 대 본다."""
    out = {}
    fr = os.path.join(res, 'frames')
    if not os.path.isdir(fr): return out
    for d in sorted(os.listdir(fr)):
        if not (d.endswith('-care-home-검사') and not d.startswith('prev-')): continue
        old = os.path.join(fr, d[:-len('-care-home-검사')])
        for f in sorted(os.listdir(os.path.join(fr, d))):
            if f.endswith('.png') and os.path.exists(os.path.join(old, f)):
                a, b = arr(os.path.join(fr, d, f)).astype(float), arr(os.path.join(old, f)).astype(float)
                out[f'{d}/{f}'] = [round(float(np.abs(a - b).mean()), 3), int(np.abs(a - b).max())]
    return out


def check_sheet(res, man, out):
    """줄마다 일터 하나(요양보호사 지난 판 포함): 기록이 생김 끝 · 남김 끝 · 남긴 기록 · 확인 끝."""
    tw = 300; gap = 10; lab = 28; ft = ST.font(17)
    cols = [('s2', 'record', 'end', '기록이 생김 끝'), ('s2', 'keep', 'end', '남김 끝'), ('s3', None, 'still', '남긴 기록'), ('s4', None, 'end', '확인 끝')]
    jobs = [j for j in ORDER if j in man['s2']]
    sheet = Image.new('RGB', (gap + len(cols) * (tw + gap) + 150, 50 + len(jobs) * (tw + lab + gap)), (34, 34, 38))
    dr = ImageDraw.Draw(sheet); dr.text((gap, 12), '맺음, 남긴 기록, 확인(일터별, 1080×1080을 줄여 보임)', fill=(235, 235, 235), font=ST.font(20))
    y = 50
    for j in jobs:
        dr.text((gap, y + tw // 2), NAMES[j], fill=(235, 235, 235), font=ft)
        for c, (s, sub, key, label) in enumerate(cols):
            e = man[s][j][sub] if sub else man[s][j]
            x = 150 + c * (tw + gap)
            sheet.paste(Image.open(os.path.join(res, e[key])).convert('RGB').resize((tw, tw), Image.LANCZOS), (x, y + lab))
            dr.text((x, y + 4), label, fill=(220, 220, 220), font=ft)
        y += tw + lab + gap
    sheet.save(out)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--res', required=True)
    ap.add_argument('--jobs', default='hotel-front,duty-free,trade-office'); ap.add_argument('--crf', type=int, default=21)
    a = ap.parse_args(); res = a.res; jobs = [j for j in a.jobs.split(',') if j]
    for j in jobs:
        if j not in ORDER: raise SystemExit('묶을 수 없는 일터: ' + j)
    p = os.path.join(res, 'manifest.json'); man = json.load(open(p, encoding='utf-8'))
    # 지난 모양(일터 없이 s2.record …)이면 요양보호사 판으로 옮겨 담는다
    for k in ('s2', 's3', 's4'):
        v = man.get(k, {})
        legacy = ('record' in v) if k == 's2' else ('still' in v) if k == 's3' else ('clip' in v)
        man[k] = {'care-home': OLD[k]} if legacy or not v else dict(v)
        if 'care-home' in man[k] and k == 's3': man[k]['care-home'].setdefault('cards', OLD['s3']['cards'])
    checks = {}
    for j in jobs:
        e, c = one_job(res, j, a.crf); checks[j] = c
        man['s2'][j] = e['s2']; man['s3'][j] = e['s3']; man['s4'][j] = e['s4']
        print(j, json.dumps(c, ensure_ascii=False), flush=True)
    for k in ('s2', 's3', 's4'):
        man[k] = {j: man[k][j] for j in ORDER if j in man[k]}
    # 이번에 새로 구운 일터(기록판.py가 report.json을 남긴 판)만 굽기 시간에 센다. 앞 판 프레임을 다시 묶기만 한 일터는 빼고
    new = [j for j in jobs if crop_of(os.path.join(res, 'frames', fname('s2-record', j))) is not None]
    t = man.get('timings', {})
    if new:
        sec = sum(v[0] for j in new for v in checks[j]['bake'].values())
        t['recordsPerJobMinutes'] = round(sec / 60.0 / len(new), 1); t['recordsTotalMinutes'] = round(sec / 60.0, 1)
    man['timings'] = t
    man['notes'] = ST.notes_text(man, t.get('s1ClipSeconds', 2.4))
    with open(p, 'w', encoding='utf-8') as fp: json.dump(man, fp, ensure_ascii=False, indent=1)
    check_sheet(res, man, os.path.join(res, 'check-records.png'))
    checks['regression'] = regression(res)
    ck = os.path.join(res, 'frames', '_check'); os.makedirs(ck, exist_ok=True)
    cp = os.path.join(ck, 'records-check.json')
    allc = json.load(open(cp, encoding='utf-8')) if os.path.exists(cp) else {}
    allc.update(checks)   # 이번에 묶지 않은 일터의 값은 그대로 둔다
    with open(cp, 'w', encoding='utf-8') as fp: json.dump(allc, fp, ensure_ascii=False, indent=1)
    print('지난 판 대조', json.dumps(checks['regression'], ensure_ascii=False))
    print('굽기 분', t.get('recordsTotalMinutes'))


if __name__ == '__main__':
    main()
