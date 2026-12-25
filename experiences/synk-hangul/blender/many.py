# 한 차례에 여러 스크립트를 이어서 굽는다: many.py -- hero.py fire 200 40 out + cast.py mongle 240 48 out + …
import sys, os, runpy, traceback, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
a = sys.argv[sys.argv.index('--') + 1:]
jobs, cur = [], []
for x in a + ['+']:
    if x == '+':
        if cur:
            jobs.append(cur)
        cur = []
    else:
        cur.append(x)
for j in jobs:
    t = time.time()
    sys.argv = ['blender', '--', *j[1:]]
    print('── 시작', *j[:2], flush=True)
    try:
        runpy.run_path(os.path.join(HERE, j[0]), run_name='__main__')
    except Exception:
        traceback.print_exc()
    print('── 마침', *j[:2], round(time.time() - t), '초', flush=True)
