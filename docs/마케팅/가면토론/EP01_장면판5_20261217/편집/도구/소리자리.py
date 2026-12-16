"""완성본 안의 컷 소리가 그 컷 영상과 같은 자리에 놓였는지 잰다. 사용: python -X utf8 소리자리.py <편> <영상> <컷…>
컷 영상이 완성본 장 round(t×24)에서 원본 장 round(in×24)를 보여 주므로, 원본 소리도 같은 차이만큼 밀려 있어야 한다.
원본 소리와 완성본 소리의 20ms 음량 곡선을 맞대어 실제 밀림(초)을 낸다. 0에 가까우면 입과 소리가 원본 그대로다."""
import json, os, subprocess, sys
import numpy as np
편, v, *컷들 = sys.argv[1:]
표 = json.load(open(os.path.join(편, '편집', '편집표.json'), encoding='utf8'))
def 소리(f, ss=None, t=None):
    c = ['ffmpeg', '-nostdin', '-v', 'error'] + (['-ss', str(ss)] if ss is not None else []) + ['-i', f] + (['-t', str(t)] if t else []) + ['-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-']
    a = np.frombuffer(subprocess.run(c, capture_output=True).stdout, np.int16).astype(float) / 32768
    n = 320
    return np.array([np.sqrt((a[i:i + n] ** 2).mean() + 1e-12) for i in range(0, len(a) - n, n)])
전체 = 소리(v)
for c in 표['컷']:
    if c['cut'] not in 컷들: continue
    원 = 소리(os.path.join(편, c['영상']))
    밀 = round(c['t'] * 24) / 24 - round(c['in'] * 24) / 24      # 원본 초 + 밀 = 완성본 초
    a0 = int(round(round(c['in'] * 24) / 24 / .02)); 길 = int(c['dur'] / .02)
    조각 = np.log(원[a0:a0 + 길] + 1e-4)
    best = None
    for d in range(-30, 31):                          # ±0.6초
        s = int(round((round(c['in'] * 24) / 24 + 밀) / .02)) + d
        y = np.log(전체[s:s + 길] + 1e-4)
        if len(y) < 길: continue
        r = np.corrcoef(조각, y)[0, 1]
        if best is None or r > best[1]: best = (d * .02, r)
    print(f"{c['cut']}: 완성본 소리가 영상보다 {best[0]:+.2f}초 (상관 {best[1]:.2f})")
