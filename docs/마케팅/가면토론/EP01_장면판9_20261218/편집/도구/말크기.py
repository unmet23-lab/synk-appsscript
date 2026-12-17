"""완성본에서 말 줄마다 소리 크기(RMS dB)와 앞뒤 말 겹침을 본다. 사용: python -X utf8 말크기.py <편> <영상>"""
import json, subprocess, sys, os, wave
import numpy as np
편, v = sys.argv[1:3]
표 = json.load(open(os.path.join(편, '편집/편집표.json'), encoding='utf8'))
a = np.frombuffer(subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', v, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout, np.int16).astype(float) / 32768
def 크기(s, e):
    x = a[int(s * 16000):int(e * 16000)]; n = 800
    q = sorted(np.sqrt((x[i:i + n] ** 2).mean()) for i in range(0, max(1, len(x) - n), n))
    return 20 * np.log10(np.mean(q[len(q) // 2:]) + 1e-6)
앞 = 0
for s in 표['자막']:
    n = os.path.basename(s['이름']); print(f"{s['from']:6.2f}~{s['to']:6.2f} {크기(s['from'], s['to']):6.1f} dB {n}", '겹침!' if s['from'] < 앞 - .02 else ''); 앞 = s['to']
말 = sorted((s['t'], s['t'] + float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', s['파일'] if os.path.isabs(s['파일']) else os.path.join(편, s['파일'])], capture_output=True, text=True).stdout), s['이름']) for s in 표['소리'] if s['이름'][0] in 'NGEFC' and '틱' not in s['이름'])
for x, y in zip(말, 말[1:]): print(f"{x[2]} {x[0]:.2f}~{x[1]:.2f} → {y[2]} {y[0]:.2f} 사이 {y[0] - x[1]:+.2f}")
