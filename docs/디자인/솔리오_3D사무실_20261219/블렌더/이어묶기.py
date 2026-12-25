"""두 벌의 굽기를 따라가며, 장 수가 다 찬 몸짓부터 영상으로 묶는다. 다시 돌리면 나갈 폴더에 없거나 장이 더 새것인 몸짓만 한다.

python 이어묶기.py <구운 폴더(final)> <나갈 폴더> [동시에 돌릴 수]
"""
import glob, os, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from 묶기_모형 import one

SETS = ('walnut', 'bakery')
FRIENDS = ('noya', 'mongle', 'yuzu', 'bito', 'solio', 'moru')
FRAMES = dict(work=72, idle=72, alert=48, joy=48, read=48, sleep=48)


def full(d, n):
    """장이 다 있고, 마지막 장을 쓴 지 8초가 지났는가"""
    fs = glob.glob(d + '/*.png')
    return len(fs) == n and time.time() - max(map(os.path.getmtime, fs)) > 8


def old(made, parts):
    """나갈 그림이 하나라도 없거나, 묶은 뒤에 다시 구운 것이 있는가"""
    at = [os.path.getmtime(f) if os.path.exists(f) else 0 for f in made]
    return min(at) < max([os.path.getmtime(f) for d in parts for f in glob.glob(d)] or [1])


if __name__ == '__main__':
    src, out, n = sys.argv[1], sys.argv[2], int((sys.argv + ['2'])[3])
    os.makedirs(out, exist_ok=True)
    left = {(s, c, p) for s in SETS for c in FRIENDS for p in FRAMES
            if old([f'{out}/{c}_{p}.{s}.{e}' for e in ('webm', 'webp')], [f'{src}/{s}/{c}/{p}/*.png'])}
    rooms = {s for s in SETS if old([f'{out}/{k}_{s}.webp' for k in ('room', 'set')], [f'{src}/room_{s}.png'] + [f'{src}/{s}/{c}/work/*.png' for c in FRIENDS])}
    with ProcessPoolExecutor(n) as ex:
        going, tries = {}, {}
        while left or going or rooms:
            for k in sorted(left):
                s, c, p = k
                if len(going) < n and full(f'{src}/{s}/{c}/{p}', FRAMES[p]):
                    left.discard(k)
                    going[ex.submit(one, (f'{src}/{s}', out, c, p, s, 1.0))] = k
            for f in [f for f in going if f.done()]:
                k = going.pop(f)
                try:
                    print(k[0], f.result(), flush=True)
                except OSError as e:            # 영상 도구가 도중에 끊겼다: 세 번까지 다시 묶는다
                    tries[k] = tries.get(k, 0) + 1
                    print('다시', *k, tries[k], e, flush=True)
                    if tries[k] > 3:
                        raise
                    left.add(k)
                    continue
            for s in sorted(rooms):
                if os.path.exists(f'{src}/room_{s}.png') and all(full(f'{src}/{s}/{c}/work', 72) for c in FRIENDS):
                    subprocess.run([sys.executable, '-X', 'utf8', HERE + '/화면그림.py', out, s, f'{src}/room_{s}.png', f'{src}/{s}'], check=True)
                    rooms.discard(s)
            time.sleep(2 if going else 10)
    print('두 벌 모두 묶었다', time.strftime('%H:%M:%S'), flush=True)
