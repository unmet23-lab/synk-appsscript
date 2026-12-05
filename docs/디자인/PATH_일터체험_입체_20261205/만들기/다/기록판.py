# -*- coding: utf-8 -*-
"""PATH 일터 체험 입체 시안 「다 · 일터 미니어처」 맺음 · 남긴 기록 · 확인 판을 일터마다 굽는다(2026-12-05).

요양보호사 판(s2-record · s2-keep · s3-records · s4-check)과 움직임, 카메라, 빛이 같고 기록 종이의 글만 그 일터로 바뀐다.
첫 화면 기본이 호텔 프런트가 되어, 호텔 프런트를 고르고 하루를 마쳐도 맺음에 요양보호사 종이가 나오던 어긋남을 없앤다.
- 앞 종이: record-<일터>(제목), learner-name(이름), date-1201(날짜) 손글씨.
- s3 서랍의 뒤 두 장: 그 일터를 뺀 첫 화면 순서 앞쪽 두 일터의 제목만 쓴 종이(가운데가 첫째, 맨 뒤가 둘째).
- 요양보호사가 아닌 판은 맺음 구석 오른쪽 끝의 침대, 커튼, 창(과 화면 밖 침대 옆 탁자, 컵, 안락의자)을 빼고
  벽, 서랍장, 책상, 인쇄기만 남긴다.
일터를 care-home으로 주면 미니어처.py의 요양보호사 판을 그대로 짓는다(지난 판과 같은지 대 보는 데만 쓰고, 폴더 꼬리가 -검사다).
--care-main을 주면 요양보호사 판을 기록묶기.py가 읽는 앞 판 이름(frames/s2-record · s2-keep · s3-records · s4-check)에 굽는다.
12-06 여섯째 굽기: 확인 판의 탁자와 그림 가장자리, 맺음 판 왼쪽 위 구석에 비치는 뒤 바탕을 큰 무대와 같은 페이지 바탕
#f7f7f4(PAGE_HEX)로 바꿨다(그 전 #f2ede4, 미니어처.py CREAM). 물체의 재질(나뭇결, 종이)은 그대로다. 노이즈 제거가 그림 귀퉁이
한두 화소를 바탕색에서 9단계까지 흔들어서(확인 판 실측) 한 변에 OVERSCAN 화소씩 넓혀 굽고(구도는 그대로) 기록묶기.py가 잘라 낸다.
넓힌 화소는 프레임 폴더의 report.json(overscan)에 적는다.
굽기는 공용 그래픽카드 줄 안에서만 부른다(굽기_규격.md):
  blender -b --factory-startup -P 기록판.py -- --out <결과 폴더> [--hw <손글씨 폴더>] [--spp 80] [--scale 100] [--tag <꼬리>] [--care-main]
        --do <일터>:s2:record:<프레임>   기록이 생김(82프레임)      --do <일터>:s2:keep:<프레임>   내 계정에 남김(58프레임)
        --do <일터>:s3:records:0         남긴 기록 스틸             --do <일터>:s4:check:<프레임>  고용주 확인(70프레임)
        (프레임: all · 0,40,81 · 0-81)  [--dry] 굽지 않고 짓기만 · 종이 길과 글 자리를 적는다  [--plan] [--resume] [--set 이름=값]
프레임은 frames/<샷>-<클립>-<일터>[<꼬리>]/에 쌓인다. 크기나 샘플을 줄인 미리 굽기는 앞에 prev-가 붙는다.
요양보호사 판의 frames/s2-record 같은 지난 폴더는 건드리지 않는다. 묶기는 기록묶기.py가 한다.
"""
import sys, os, math, json, time, shutil, importlib.util
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, fn):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod


_argv = sys.argv; sys.argv = [_argv[0]]          # 미니어처.py의 인자 읽기가 이 판의 인자를 보지 않게
M = _load('minia', '미니어처.py')
sys.argv = _argv
PAGE_HEX = '#f7f7f4'      # 페이지 바탕(12-06 여섯째 굽기부터 큰 무대와 같다). 탁자 반사율, 탁자 둘레 빛, 카메라에 보이는 하늘이 이 색을 쓴다
M.CREAM = PAGE_HEX
OVERSCAN = 8              # 한 변에 더 굽는 화소(묶을 때 잘라 낸다)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
A = M.A; A.update({'out': None, 'hw': None, 'spp': 80, 'scale': 100, 'do': [], 'dry': False, 'plan': False, 'resume': False, 'care_main': False})
TAG = ''
_i = 0
while _i < len(argv):
    k = argv[_i]
    if k in ('--out', '--hw'): A[k[2:]] = argv[_i + 1]; _i += 2
    elif k in ('--spp', '--scale'): A[k[2:]] = int(argv[_i + 1]); _i += 2
    elif k == '--do': A['do'].append(argv[_i + 1]); _i += 2
    elif k == '--tag': TAG = argv[_i + 1]; _i += 2
    elif k in ('--dry', '--plan', '--resume'): A[k[2:]] = True; _i += 1
    elif k == '--care-main': A['care_main'] = True; _i += 1
    elif k == '--set': kk, vv = argv[_i + 1].split('='); M.SET[kk] = float(vv); _i += 2
    else: raise SystemExit('모르는 인자: ' + k)
P_ = M.P_

ORDER = ['hotel-front', 'trade-office', 'care-home', 'duty-free']   # 첫 화면 순서(열린 넷)
JOB = {'now': 'care-home'}
# 기록 종이 손글씨(제목, 날짜). 새 판은 모두 12월 1일이다. 요양보호사 판을 지을 때는 지난 판 그대로(뒤 두 장 11월 28일 · 11월 24일)다.
REC_OLD = dict(M.REC_HW)
REC_NEW = {**REC_OLD, **{_j: (f'record-{_j}', 'date-1201') for _j in ORDER if _j != 'care-home'}}
# 요양보호사 방에만 맞는 살림(맺음 구석 오른쪽 끝의 침대 · 커튼 · 창, 화면 밖의 침대 옆 탁자 · 컵 · 안락의자).
# 벽 띠(care:wainscot-*)와 벽 손잡이 줄(care:rail)은 벽이라 남긴다. 침대 난간은 care-home:rail이다.
CARE_ONLY = ['care-home:' + n for n in ('bed-frame', 'bed-legs', 'mattress', 'headboard', 'footboard', 'rail', 'pillow', 'blanket',
                                        'blanket-fold', 'win-frame', 'win-pane', 'win-mull', 'cur-box', 'side-table', 'side-groove',
                                        'chair-seat', 'chair-back', 'chair-armF', 'chair-armB')] + ['care:curL', 'care:curR', 'care:cup']
CLIP_N = {'record': M.CLIP_N['record'], 'keep': M.CLIP_N['keep'], 'records': 1, 'check': M.CLIP_N['check']}


def back_jobs(job):
    """서랍 뒤 두 장: 그 일터를 뺀 첫 화면 순서 앞쪽 두 일터(앞 종이에 가까운 것부터)."""
    return [j for j in ORDER if j != job][:2]


def cards_of(job):
    """서랍 앞에서 뒤로 놓인 종이의 일터(manifest의 s3 cards). 요양보호사 지난 판은 호텔 프런트 · 면세점 판매였다."""
    return [job] + (['hotel-front', 'duty-free'] if job == 'care-home' else back_jobs(job))


def make_title_card(key, name):
    """제목 손글씨만 쓴 기록 종이(서랍 뒤 두 장). 꼴과 제목 자리는 미니어처.py의 make_record 첫 줄과 같다."""
    pm, im, gm = M.paper_mats(key)
    root = bpy.data.objects.new(name, None); M.link(root)
    paper = M.box(f'{name}:paper', -M.PW / 2, M.PW / 2, -M.PT / 2, M.PT / 2, 0.0, M.PL, [pm], bevel=0.0, origin=(0, 0, 0))
    paper.parent = root
    t_k = M.REC_HW[key][0]
    mg = P_('recMargin', 0.0015); x0 = -M.PW / 2 + mg; wmax = M.PW - 2 * mg
    asp = M.hw_aspect(t_k); ih = min(P_('recTitleH', 0.0036), wmax / asp); w_ = ih * asp
    z = M.PL - P_('recTop', 0.0020) - ih
    layers = [(t_k, x0 - M.hw_ink_left(t_k) * w_, z, w_, ih)]
    M.add_ink(pm, layers)
    paper['ink'] = json.dumps(layers)
    return root, paper, (pm, im, gm)


# 미니어처.py의 s2 · s3 · s4는 앞 종이를 'care-home'으로, 서랍 뒤 두 장을 호텔 프런트 · 면세점 판매로 짓는다.
# 지금 굽는 일터로 바꿔 끼운다(요양보호사 판을 지을 때는 원래 것을 그대로 쓴다).
_make_record, _place_old = M.make_record, M.place_old_records


def make_record(key, name):
    return _make_record(JOB['now'] if key == 'care-home' else key, name)


def place_old_records(n_old, gap=None):
    if JOB['now'] == 'care-home': return _place_old(n_old, gap)
    out = []; dr = M.OBJ['drawer']
    for j, k in enumerate(back_jobs(JOB['now'])[:n_old]):
        # 이름은 rec-back…으로: 앞 종이 이름(rec-care-home, 미니어처.py가 붙인다)과 겹치면 블렌더가 .001을 붙여 종이 길 검사가 엉뚱한 종이를 본다
        root, paper, mats = make_title_card(k, f'rec-back{j + 1}-{k}')
        root.parent = dr
        root.location = (0.0, 0.0020 + M.FRONT_SLOT_Y + (P_('recGap', 0.006) if gap is None else gap) * (j + 1), 0.0016)
        root.rotation_euler = (math.radians(-P_('drawerLean', 26.0)), 0, 0)
        out.append(root)
    return out


M.make_record = make_record; M.place_old_records = place_old_records


def hide_care_only():
    if JOB['now'] == 'care-home': return []
    objs = {o.name: o for o in M.S.objects}
    miss = [n for n in CARE_ONLY if n not in objs]
    if miss: raise SystemExit('뺄 물체를 못 찾음(미니어처.py 이름이 바뀌었나): ' + ', '.join(miss))
    for n in CARE_ONLY: objs[n].hide_render = True
    return CARE_ONLY


def overscan():
    """한 변에 OVERSCAN 화소씩 넓혀 굽는다(무대.py overscan과 같다). 렌즈는 그대로 두고 센서 폭을 넓힌 만큼 늘리고 이동(shift)은
    줄여서, 가운데 1080×1080은 화소 하나까지 넓히기 전 구도와 같다. 센서 1mm에 드는 화소 수가 그대로라 흐림(조리개)도 같다."""
    S = M.S; cam = S.camera.data
    ad = cam.animation_data; act = ad.action if ad else None; fcs = []
    if act is not None:   # 블렌더 5는 층 있는 동작(layers → strips → channelbags)이다
        fcs = list(act.fcurves) if hasattr(act, 'fcurves') else [fc for ly in act.layers for st in ly.strips for cb in st.channelbags for fc in cb.fcurves]
    moving = [fc.data_path for fc in fcs if fc.data_path in ('lens', 'sensor_width', 'shift_x', 'shift_y')]
    if moving: raise SystemExit('카메라 렌즈나 이동이 움직이는 판은 둘레를 넓히지 않는다: ' + ', '.join(moving))
    W, H = S.render.resolution_x, S.render.resolution_y; mx = OVERSCAN; my = mx * H // W
    if my * W != mx * H: raise SystemExit('둘레 화소가 그림 비와 맞지 않는다')
    k = W / (W + 2 * mx)
    cam.sensor_width = cam.sensor_width / k; cam.shift_x *= k; cam.shift_y *= k
    S.render.resolution_x, S.render.resolution_y = W + 2 * mx, H + 2 * my
    return [mx, my], [W, H]


def frame_dir(job, shot, clip, prev_bake):
    """프레임 폴더 이름. 요양보호사 판은 --care-main이면 앞 판 이름(일터 꼬리 없음), 아니면 꼬리 -검사(대 보기용)다."""
    if job == 'care-home' and A['care_main'] and not TAG: base = f'{shot}-{clip}'
    else: base = f'{shot}-{clip}-{job}' + (TAG or ('-검사' if job == 'care-home' else ''))
    return ('prev-' if prev_bake else '') + base


def run_one(spec):
    parts = spec.split(':')
    if len(parts) != 4: raise SystemExit('--do는 <일터>:<샷>:<클립>:<프레임>: ' + spec)
    job, shot, clip, fr = parts
    if job not in ORDER: raise SystemExit('모르는 일터 ' + job)
    if (shot, clip) not in (('s2', 'record'), ('s2', 'keep'), ('s3', 'records'), ('s4', 'check')):
        raise SystemExit(f'모르는 샷 {shot}:{clip}')
    JOB['now'] = job; M.CUR['shot'] = shot
    M.REC_HW.clear(); M.REC_HW.update(REC_OLD if job == 'care-home' else REC_NEW)
    M.build_scene('pc')
    hidden = hide_care_only()
    n = M.shot_s2(clip) if shot == 's2' else M.shot_s3() if shot == 's3' else M.shot_s4()
    assert n == CLIP_N[clip], (n, clip)
    S = M.S; S.frame_start = 0; S.frame_end = max(0, n - 1)
    ov, size0 = overscan()
    if A['dry']:
        print('짓기만', spec, '프레임', n, '뺀 물체', len(hidden), '둘레', ov, '그림', [S.render.resolution_x, S.render.resolution_y],
              '바탕', PAGE_HEX, '탁자 반사율', [round(x, 4) for x in M.table_albedo()], flush=True)
        for o in sorted(S.objects, key=lambda o: o.name):
            if o.name.startswith('rec-') and o.name.endswith(':paper'):
                print('  종이', o.name, [(l[0], round(l[4] * 1000, 2)) for l in json.loads(o['ink'])], flush=True)
        if shot == 's2': M.check_paper_path(n)
        return
    if not A['plan']: M.gpu()
    prev_bake = A['scale'] != 100 or A['spp'] != 80
    # 요양보호사 판은 --care-main이 없으면 지난 판과 대 보는 데만 굽는다(꼬리 -검사). 결과 파일은 지난 판 그대로다.
    name = frame_dir(job, shot, clip, prev_bake)
    od = os.path.join(A['out'], 'frames', name); os.makedirs(od, exist_ok=True)
    if not A['plan']:
        with open(os.path.join(od, 'report.json'), 'w', encoding='utf-8') as fp:
            json.dump({'do': spec, 'overscan': ov, 'size': size0, 'render': [S.render.resolution_x, S.render.resolution_y],
                       'page': PAGE_HEX, 'spp': A['spp'], 'scale': A['scale']}, fp, ensure_ascii=False)
    times = []; copied = []
    # 멈춘 구간은 한 번 굽고 복사한다(미니어처.py _run과 같다). keep의 처음 멈춘 프레임은 같은 일터 record 끝 그림을 그대로 쓴다.
    sigs = {}

    def sig(f):
        if f not in sigs: S.frame_set(f); sigs[f] = M.state_sig()
        return sigs[f]
    mb = S.render.use_motion_blur
    lead = None
    if shot == 's2' and clip == 'keep':
        cand = os.path.join(A['out'], 'frames', frame_dir(job, 's2', 'record', prev_bake), f'{CLIP_N["record"] - 1:04d}.png')
        if os.path.exists(cand): lead = cand
        else: print('주의: record 끝 그림이 없어 keep 첫 프레임을 새로 굽는다', cand, flush=True)
    prev = None

    def log(f, sec, how):
        if A['plan']: return
        with open(os.path.join(od, 'frames.jsonl'), 'a', encoding='utf-8') as fp:
            fp.write(json.dumps({'do': spec, 'scale': A['scale'], 'spp': S.cycles.samples, 'f': f, 'sec': round(sec, 2), 'how': how},
                                ensure_ascii=False) + '\n')
    for f in M.frames_of(fr, n):
        path = os.path.join(od, f'{f:04d}.png')
        if A['resume'] and os.path.exists(path):
            prev = (f, path); print(f'굽기 {name} {f:04d} 있음', flush=True); continue
        still = (not mb) or f + 1 >= n or sig(f + 1) == sig(f)
        src = None
        if lead and still and sig(f) == sig(0) and (f == 0 or prev == (f - 1, lead)):
            src = lead
        elif prev and prev[0] == f - 1 and still and sig(f) == sig(f - 1) and (not mb or (f >= 2 and sig(f - 2) == sig(f - 1))):
            src = prev[1]
        if src:
            if not A['plan']: shutil.copyfile(src, path)
            times.append(0.0); copied.append(f); log(f, 0.0, '복사')
            prev = (f, lead if src == lead else path)
            print(f'굽기 {name} {f:04d} 복사', flush=True); continue
        S.frame_set(f); S.render.filepath = path
        t = time.time()
        if not A['plan']: bpy.ops.render.render(write_still=True)
        times.append(time.time() - t); log(f, times[-1], '굽기')
        prev = (f, path)
        print(f'굽기 {name} {f:04d} {times[-1]:.1f}초', flush=True)
    if A['plan']:
        print('계획', spec, '굽기', n - len(copied), '복사', copied, flush=True); return
    with open(os.path.join(od, 'times.json'), 'a', encoding='utf-8') as fp:
        fp.write(json.dumps({'do': spec, 'scale': A['scale'], 'spp': A['spp'], 'n': len(times), 'sec': [round(x, 2) for x in times],
                             'copied': copied, 'hidden': hidden, 'cards': cards_of(job) if shot in ('s2', 's3') else [job]},
                            ensure_ascii=False) + '\n')


if __name__ == '__main__':
    if not A['out']: raise SystemExit('--out이 필요하다')
    os.makedirs(A['out'], exist_ok=True)
    M.HW_DIR = A['hw'] or os.path.join(os.path.dirname(os.path.normpath(A['out'])), '손글씨', '이름표')
    if not os.path.isdir(M.HW_DIR): raise SystemExit('손글씨 폴더가 없다: ' + M.HW_DIR)
    for j in ORDER:
        for k_ in (REC_NEW[j][0], 'learner-name', 'date-1201'):
            if not os.path.exists(os.path.join(M.HW_DIR, k_ + '.png')): raise SystemExit('손글씨가 없다: ' + k_)
    T0 = time.time()
    for d in A['do']: run_one(d)
    print('모두', round(time.time() - T0, 1), '초', flush=True)
