"""구운 조명 그림을 화면이 읽는 회색 webp로 줄인다: python -X utf8 build/pack_stage.py <구운 폴더> <나갈 폴더> [tall,wide] [--보기 <그림.png> 조명=세기,…]

빛의 세기를 그대로 담으면 어두운 곳이 계단처럼 끊기므로 제곱근으로 적는다. 조명마다 가장 밝은 값(peak)은 stage.json에 적어 화면이 되돌린다.
"""
import json, os, struct, subprocess, sys
import numpy as np
from PIL import Image

NAMES = ['amb', 'key', 'slit', 'up1', 'up2', 'up3', 'up4', 'box', 'sky1', 'sky2', 'fog1', 'fog2']


def read(path):
    """EXR 한 장을 밝기로 읽는다(ffmpeg가 푼다)"""
    h = open(path, 'rb').read(4096); i = h.index(b'dataWindow\0box2i\0') + 17; x0, y0, x1, y1 = struct.unpack('<4i', h[i + 4:i + 20]); W, H = x1 - x0 + 1, y1 - y0 + 1
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'], capture_output=True, check=True); g, b, r_ = np.frombuffer(r.stdout, np.float32).reshape(3, H, W)
    return r_ * .2126 + g * .7152 + b * .0722


def tone(x): return np.clip(x * (1 + x / 4) / (1 + x), 0, 1)
def srgb(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)


def main():
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    if '--보기' in sys.argv:                                    # 세기를 바꿔 가며 눈으로 볼 때
        src, view, out = a[0], a[1], a[2]; tot = 0
        for part in a[3].split(','):
            n, g = part.split('='); tot = tot + read(os.path.join(src, f'{view}-{n}.exr')) * float(g)
        Image.fromarray((srgb(tone(tot)) * 255 + .5).astype(np.uint8)).save(out); print(out, tot.shape, '가장 밝은 값', round(float(np.percentile(tot, 99.8)), 3)); return
    src, dst = a[0], a[1]; views = a[2].split(',') if len(a) > 2 else ['tall', 'wide']; os.makedirs(dst, exist_ok=True); path = os.path.join(dst, 'stage.json'); info = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    for v in views:
        info[v] = {}
        for n in NAMES:
            g = read(os.path.join(src, f'{v}-{n}.exr')); g = np.maximum(g - np.percentile(g, 6), 0) if n.startswith('fog') else g; peak = float(np.percentile(g, 99.97));   # 안개는 허공에 고르게 뜬 빛을 빼야 무대 뒤가 검게 남는다
            e = np.sqrt(np.clip(g / peak, 0, 1)); f = os.path.join(dst, f'{v}-{n}.webp')
            Image.fromarray((e * 255 + .5).astype(np.uint8)).convert('RGB').save(f, quality=86, method=6); info[v][n] = round(peak, 5); print(v, n, g.shape, 'peak', round(peak, 4), os.path.getsize(f))
        m = read(os.path.join(src, f'{v}-mask.exr')); f = os.path.join(dst, f'{v}-mask.webp'); Image.fromarray((np.clip(m, 0, 1) * 255 + .5).astype(np.uint8)).convert('RGB').save(f, quality=90, method=6); print(v, 'mask', os.path.getsize(f))
    json.dump(info, open(path, 'w', encoding='utf-8'), indent=1)


main()
