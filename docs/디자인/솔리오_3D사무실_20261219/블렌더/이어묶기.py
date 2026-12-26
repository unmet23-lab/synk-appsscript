"""두 벌의 굽기를 따라가며, 장 수가 다 찬 몸짓부터 영상으로 묶는다. 다시 돌리면 나갈 폴더에 없거나, 장이 더 새것이거나, 장을 지운 몸짓만 한다.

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
    """그림이 다 있고, 마지막 그림을 쓴 지 8초가 지났는가. d는 장이 든 폴더나 방 그림 한 장"""
    fs = glob.glob(d if d.endswith('.png') else d + '/*.png')
    return len(fs) == n and time.time() - max(map(os.path.getmtime, fs)) > 8


def old(made, parts, n):
    """나갈 그림이 하나라도 없거나, 묶은 뒤에 다시 구운 장이 있거나, 다시 구우려고 지운 장이 있는가. n은 있어야 할 장 수"""
    if not all(map(os.path.exists, made)):
        return True
    at = [os.path.getmtime(f) for d in parts for f in glob.glob(d)]
    return len(at) != n or min(map(os.path.getmtime, made)) < max(at)


if __name__ == '__main__':
    src, out, n = sys.argv[1], sys.argv[2], int((sys.argv + ['2'])[3])
    os.makedirs(out, exist_ok=True)
    left = {(s, c, p) for s in SETS for c in FRIENDS for p in FRAMES
            if old([f'{out}/{c}_{p}.{s}.{e}' for e in ('webm', 'webp')], [f'{src}/{s}/{c}/{p}/*.png'], FRAMES[p])}
    rooms = {s for s in SETS if old([f'{out}/{k}_{s}.webp' for k in ('room', 'set')], [f'{src}/room_{s}.png'] + [f'{src}/{s}/{c}/work/*.png' for c in FRIENDS],
                                 1 + len(FRIENDS) * FRAMES['work'])}
    with ProcessPoolExecutor(n) as ex:
        going, tries, told = {}, {}, None
        while left or going or rooms:
            for k in sorted(left):
                s, c, p = k
                if len(going) < n and os.path.exists(f'{src}/room_{s}.npz') and full(f'{src}/{s}/{c}/{p}', FRAMES[p]):      # 그림자의 진하기를 셈할 표가 먼저 있어야 한다
                    left.discard(k)
                    going[ex.submit(one, (f'{src}/{s}', out, c, p, s, 1.0, f'{src}/room_{s}.npz'))] = k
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
                if os.path.exists(f'{src}/room_{s}.npz') and full(f'{src}/room_{s}.png', 1) and all(full(f'{src}/{s}/{c}/work', FRAMES['work']) for c in FRIENDS):
                    subprocess.run([sys.executable, '-X', 'utf8', HERE + '/화면그림.py', out, s, f'{src}/room_{s}.png', f'{src}/{s}', '--그늘', f'{src}/room_{s}.npz'], check=True)
                    rooms.discard(s)
            if not going and (left or rooms) and told != (wait := (len(left), len(rooms))):       # 굽기가 실패해 장이 모자라면 여기서 끝없이 기다린다. 무엇을 기다리는지 보인다
                told = wait
                print('다 구워지기를 기다린다:', *['/'.join(k) for k in sorted(left)][:6], *[f'{s} 방 그림' for s in sorted(rooms)], f'(몸짓 {len(left)})', time.strftime('%H:%M:%S'), flush=True)
            time.sleep(2 if going else 10)
    print('두 벌 모두 묶었다', time.strftime('%H:%M:%S'), flush=True)
