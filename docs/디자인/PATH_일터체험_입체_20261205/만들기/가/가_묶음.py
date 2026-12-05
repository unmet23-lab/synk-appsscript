# 가 · 하루의 줄(입체): 공용 그래픽카드 줄 한 번 안에서 가_굽기.py를 여러 번 부른다(2026-12-05).
#   PYTHONIOENCODING=utf-8 python -X utf8 C:/Users/q1212/Documents/synk-vendor/_공용차례/차례.py gpu 돌리기 workday-boost 가-<할 일> --상한 20 -- \
#       python -X utf8 <이 파일 절대경로> <가_제크기.json 절대경로> <묶음: pc | phone | close>
# 묶음 하나는 20분 안에 끝난다(제 크기 80spp에서 pc 3.4분, phone 4.1분, close 3분 남짓).
# --out은 자동으로 붙이고, 블렌더 출력은 <시안/가>/logs/<--shot>-<--clip>[-<--tag>].log에 남긴다(가_마감.py가 굽는 시간을 센다).
# 프레임 범위는 가_마감.py의 채움 규칙과 짝이다: 멈춘 프레임은 굽지 않고 마감에서 같은 그림을 복사한다.
import json, os, subprocess, sys, time

B = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
S = os.path.join(os.path.dirname(os.path.abspath(__file__)), '가_굽기.py')
O = 'C:/Users/q1212/Documents/SYNK-보관함/조사/디자인참고_20261106/PATH일터체험_입체_20261205/시안/가'
LOG = os.path.join(O, 'logs'); os.makedirs(LOG, exist_ok=True)

lists = json.load(open(sys.argv[1], encoding='utf-8'))
jobs = lists[sys.argv[2]] if isinstance(lists, dict) else lists
t0 = time.time()
for args in jobs:
    t = time.time()
    p = subprocess.run([B, '-b', '--factory-startup', '-P', S, '--', '--out', O] + args,
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    g = lambda k, d='': args[args.index(k) + 1] if k in args else d
    name = f"{g('--shot')}-{g('--clip', 'rest')}" + (f"-{g('--tag')}" if '--tag' in args else '')
    open(os.path.join(LOG, name + '.log'), 'w', encoding='utf-8').write(p.stdout + '\n--- stderr ---\n' + p.stderr)
    keep = [ln for ln in p.stdout.splitlines() + p.stderr.splitlines()
            if any(k in ln for k in ('굽기', '모두', 'rects', 'Error', 'Traceback', 'File "')) and 'Deprecation' not in ln]
    print('##', ' '.join(args), f'({time.time() - t:.0f}초, 종료 {p.returncode})', flush=True)
    for ln in (keep[:2] + ['   …'] + keep[-4:] if len(keep) > 7 else keep): print('  ', ln[:300], flush=True)
print('## 묶음 끝', f'{time.time() - t0:.0f}초', flush=True)
