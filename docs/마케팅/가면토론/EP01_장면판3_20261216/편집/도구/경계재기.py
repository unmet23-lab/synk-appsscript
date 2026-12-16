"""완성본의 컷 경계가 편집표 컷 시작(장 번호)과 맞는지 잰다. 사용: python -X utf8 경계재기.py <편> <영상>
컷마다 편집표 t의 앞뒤 0.6초 안에서 장 차이가 가장 큰 장을 찾아 round(t×24)와의 차이(장)를 적는다."""
import json, os, subprocess, sys
import numpy as np
편, v = sys.argv[1:3]
표 = json.load(open(os.path.join(편, '편집', '편집표.json'), encoding='utf8'))
w, h = 160, 90
raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', v, '-vf', f'scale={w}:{h},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
장 = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16)
차 = np.r_[0, np.abs(np.diff(장, axis=0)).mean(axis=(1, 2))]
나쁨 = 0
for c in 표['컷'][1:]:
    k = int(round(c['t'] * 24)); a, b = max(1, k - 14), min(len(차), k + 15)
    m = a + int(np.argmax(차[a:b])); d = m - k
    나쁨 += abs(d) > 1
    print(f"{c['cut']:>4} t {c['t']:6.2f} 기대 {k:5d} 실제 {m:5d} 차이 {d:+d}장 (변화 {차[m]:.1f})")
print('전체 장', len(장), '· 한 장 넘게 어긋난 경계', 나쁨)
