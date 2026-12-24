"""구운 장이 온전한지 끝까지 풀어 본다. python 깨진장.py <구운 폴더> [벌/친구 …]: 깨진 장의 이름만 적는다"""
import glob, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image


def bad(f):
    try:
        with Image.open(f) as im:
            im.load()
            return None if im.mode in ('RGBA', 'RGB') else (f, im.mode)
    except Exception as e:
        return f, str(e)[:60]


if __name__ == '__main__':
    fs = [f for s in (sys.argv[2:] or ['*/*']) for f in sorted(glob.glob(f'{sys.argv[1]}/{s}/*/*.png'))]
    with ThreadPoolExecutor(6) as ex:
        out = [r for r in ex.map(bad, fs, chunksize=16) if r]
    for r in out:
        print(*r)
    print(len(fs), '장 가운데 깨진 장', len(out))
