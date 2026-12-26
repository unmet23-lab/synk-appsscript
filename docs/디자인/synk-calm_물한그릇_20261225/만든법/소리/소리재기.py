# 받은 소리를 귀 대신 숫자로 먼저 고른다:  python 소리재기.py <폴더>
# 고른 크기(되풀이할 때 튀지 않나), 밝기의 가운데(물은 낮고 부드러워야), 튀는 소리의 수(방울과 부딪힘), 앞뒤 이음, 맑은 음의 높이를 적는다
import sys, glob, os, subprocess
import numpy as np
d = sys.argv[1]
SR = 44100
for f in sorted(glob.glob(d + '/*.mp3')):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2)
    m = x.mean(1)
    n = SR // 20
    env = np.sqrt((m[:len(m) // n * n].reshape(-1, n) ** 2).mean(1) + 1e-12)
    db = 20 * np.log10(env)
    S = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2
    fr = np.fft.rfftfreq(len(m), 1 / SR)
    cen = (S * fr).sum() / S.sum()
    band = lambda a, b: 10 * np.log10(S[(fr >= a) & (fr < b)].sum() / S.sum() + 1e-12)
    med = np.median(env)
    peaks = int(((env[1:-1] > env[:-2]) & (env[1:-1] > env[2:]) & (env[1:-1] > 2.8 * med)).sum())
    name = os.path.basename(f)[:-4]
    top = fr[np.argsort(S)[::-1][:1]][0]
    print(f'{name:9s} {len(m) / SR:5.1f}초 크기 {20 * np.log10(np.sqrt((m ** 2).mean()) + 1e-9):6.1f}dB 가장 큰 값 {np.abs(x).max():.2f} 흔들림 {np.std(db):4.1f}dB 튀는 소리 {peaks:3d} 밝기 {cen:6.0f}Hz | 150아래 {band(20, 150):5.1f} 150~800 {band(150, 800):5.1f} 800~3천 {band(800, 3000):5.1f} 3천~8천 {band(3000, 8000):5.1f} 8천위 {band(8000, 20000):5.1f} | 가장 센 음 {top:6.0f}Hz')
