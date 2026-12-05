# -*- coding: utf-8 -*-
# 「나 · 출근 명찰」 굽기 실행기: 공용 그래픽카드 줄의 한 차례 안에서 블렌더를 차례로 부른다(2026-12-05).
#
#   PYTHONIOENCODING=utf-8 python -X utf8 C:/Users/q1212/Documents/synk-vendor/_공용차례/차례.py gpu 돌리기 workday-boost 나-<할 일> --상한 20 -- \
#       python -X utf8 <이 파일> --out <폴더> [--pct 30] [--spp 24] <장면:클립[:장]> …
#
#   예: s1-pc:still  s1-phone:care-home  s2:record:1,40,78
#   한 차례는 20분 안에 끝나게 나눠 부른다(클립 하나나 스틸 몇 장).
import os, sys, subprocess, time

BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
SCENE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '나_장면.py')
a = sys.argv[1:]


def take(k, d=None):
    if k in a:
        i = a.index(k); v = a[i + 1]; del a[i:i + 2]; return v
    return d


out = take('--out'); pct = take('--pct', '100'); spp = take('--spp', '80'); extra = take('--extra', '')
# 같은 장면의 클립이 잇달아 오면 블렌더 하나에서 차례로 굽는다(still+care-home+…). 블렌더를 새로 띄울 때마다 GPU 렌더가
# 두 가지 결 가운데 하나로 갈려, 따로 띄우면 클립 첫 장이 스틸과(맺음 끝이 남기기 첫 장과) 어긋날 수 있다.
jobs = []
for job in a:
    shot, clip, *fr = job.split(':')
    if jobs and not fr and not jobs[-1][2] and jobs[-1][0] == shot: jobs[-1][1] += '+' + clip
    else: jobs.append([shot, clip, fr])
t0 = time.time()
for shot, clip, fr in jobs:
    job = ':'.join([shot, clip] + fr)
    cmd = [BLENDER, '-b', '--factory-startup', '-P', SCENE, '--', '--shot', shot, '--clip', clip, '--out', out, '--pct', pct, '--spp', spp]
    if fr: cmd += ['--frames', fr[0]]
    if extra: cmd += extra.split()
    t = time.time(); print('▶', job, flush=True)
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace')
    keep = [ln for ln in p.stdout.splitlines() if ln.startswith(('굽기', '끝', 'Error', 'Traceback', '  File', 'RuntimeError', 'AttributeError', 'KeyError', 'TypeError', 'ValueError', 'NameError'))]
    print('\n'.join(keep[-12:]), flush=True)
    print('■', job, '코드', p.returncode, round(time.time() - t, 1), '초', flush=True)
    if p.returncode != 0:
        print(p.stdout[-3000:]); sys.exit(p.returncode)
print('모두', round(time.time() - t0, 1), '초')
