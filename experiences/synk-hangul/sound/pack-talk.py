# 문장 녹음을 한 장(sound/talk.bin)으로 이어 붙이고 자리표(sound/talk.json)를 쓴다: { 문장: [처음 바이트, 바이트 수, 초] }
# python -X utf8 pack-talk.py <계획 talk.json> <녹음 폴더,…> <나갈 폴더> [kbps=32]
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np

plan, dirs, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
kbps = sys.argv[4] if len(sys.argv) > 4 else '32'
SR = 24000
rows = json.load(open(plan, encoding='utf-8'))
rows = next(v for v in rows.values() if isinstance(v, list)) if isinstance(rows, dict) else rows


def find(i):
    for d in dirs:
        for tail in ('.mp3', '.wav'):
            if os.path.exists(f'{d}/{i}{tail}'):
                return f'{d}/{i}{tail}'


def one(row):
    path = find(row['id'])
    if not path:
        return None
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, '<f4').astype(float)
    n = int(SR * .01)
    e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))
    on = np.nonzero(e > e.max() * .025)[0]
    x = x[max(0, on[0] - int(.03 * SR)):on[-1] + int(.12 * SR)]          # 앞뒤의 빈 소리를 덜어 움직임과 함께 시작한다
    loud = np.sqrt((x[np.abs(x) > .01] ** 2).mean())
    x = x * min(10 ** (-19 / 20) / loud, .92 / np.abs(x).max())
    k = int(.03 * SR)
    x[-k:] *= np.linspace(1, 0, k)
    mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], input=x.astype('<f4').tobytes(), capture_output=True, check=True).stdout
    return row['text'].rstrip('.'), mp3, len(x) / SR


with ThreadPoolExecutor(8) as p:
    got = [q for q in p.map(one, rows) if q]
marks, blob = {}, b''
for text, mp3, sec in got:
    marks[text] = [len(blob), len(mp3), round(sec, 2)]
    blob += mp3
open(f'{out}/talk.bin', 'wb').write(blob)
json.dump(marks, open(f'{out}/talk.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print('문장', len(marks), '/', len(rows), '크기', round(len(blob) / 1024), 'KB', '모두', round(sum(m[2] for m in marks.values())), '초')
