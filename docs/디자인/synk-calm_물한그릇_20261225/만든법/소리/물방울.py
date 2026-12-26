# 물방울을 센다. 물방울은 한 높이에서 짧게 우는 소리라, 시간과 높이로 펼친 그림에서 둘레보다 유난히 밝은 점으로 남는다. 고른 바람 같은 소리에서는 그런 점이 거의 없다
#   python 물방울.py <판이 든 폴더>            판마다 차오를 때와 빠질 때
#   python 물방울.py <파일.wav|mp3> <초 칸>     한 편을 칸으로 나눠. 거품이 터지는 짧은 튐도 띠마다 뾰족함으로 적는다(고른 바람 소리가 3, 물방울이 튀는 물가는 5에서 20)
import sys, glob, os, subprocess, numpy as np
from concurrent.futures import ThreadPoolExecutor
SR = 32000; N, HOP = 768, 192                              # 24밀리초 창
def read(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32).astype(float)
def blur(a, n, ax):
    c = np.cumsum(np.concatenate([np.repeat(np.take(a, [0], ax), n // 2 + 1, ax), a, np.repeat(np.take(a, [-1], ax), n - n // 2 - 1, ax)], ax), ax); L = a.shape[ax]
    return (np.take(c, range(n, n + L), ax) - np.take(c, range(0, L), ax)) / n
def drips(x):
    """초마다 물방울의 수. 둘레(앞뒤 0.2초, 위아래 400Hz)의 평균보다 11dB 넘게 밝은 점을 세고, 우연히 생기는 몫을 뺀다"""
    fr = np.lib.stride_tricks.sliding_window_view(np.pad(x, (N // 2, N)), N)[::HOP] * np.hanning(N); P = np.abs(np.fft.rfft(fr, axis=1)) ** 2; f = np.fft.rfftfreq(N, 1 / SR); P = P[:, (f > 350) & (f < 5000)] + 1e-12
    m = blur(blur(P, 67, 0), 19, 1); r = P / np.maximum(m, 1e-9); hot = r > 12.6; peak = hot.copy()
    for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)): peak &= r >= np.roll(r, d, ax)
    return peak.sum(1), HOP / SR
def peaky(x, a, b):
    """한 띠의 뾰족함. 천천히 커지고 작아지는 것은 0.06초 크기로 나눠 없애고, 천분의 몇 초짜리 튐만 남긴다"""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); y = np.fft.irfft(X * ((f > a) & (f < b)), len(x)); r = np.sqrt(blur((y ** 2)[:, None], 1920, 0)[:, 0] + 1e-14); L = blur((x ** 2)[:, None], 16000, 0)[:, 0]
    return (np.clip(y / r, -12, 12) ** 4)[L > L.max() / 160].mean()
if os.path.isdir(sys.argv[1]):
    def one(f):
        x = read(f); d, dt = drips(x); h = int(0.05 / dt + 0.5); c = np.cumsum(np.concatenate([[0.0], np.pad(x ** 2, SR // 4)])); e = ((c[SR // 2:] - c[:-(SR // 2)]) / (SR // 2))[::HOP][:len(d)]; L = 10 * np.log10(e + 1e-12); out = []
        for i in range(80, len(L) - 80, 1):
            if L[i] == L[max(0, i - int(2 / dt)):i + int(2 / dt)].max() and L[i] > L.max() - 9:
                a, b = max(0, i - int(4.4 / dt)), min(len(d), i + int(5.8 / dt)); out.append((os.path.basename(f)[:-4], i * dt, d[a:i].sum() / max(1, (i - a)) / dt, d[i:b].sum() / max(1, (b - i)) / dt, (i - a) * dt, (b - i) * dt))
        return out
    with ThreadPoolExecutor(6) as ex: R = [r for g in ex.map(one, sorted(glob.glob(sys.argv[1] + '/*.mp3'))) for r in g]
    for title, k, need in (('차오를 때 물방울이 적은 판', 2, 4), ('빠질 때 물방울이 적은 판', 3, 5)):
        print(title); print('  ' + ', '.join(f'{r[0]}@{r[1]:.1f} {r[k]:.1f}' for r in sorted([r for r in R if r[k + 2] >= need - 0.8], key=lambda r: r[k])[:26]))
else:
    sec = float(sys.argv[2]) if len(sys.argv) > 2 else 5; x = read(sys.argv[1]); d, dt = drips(x); n = int(sec / dt); print(os.path.basename(sys.argv[1]), '1초에 물방울', ' '.join(f'{d[i:i + n].sum() / sec:.1f}' for i in range(0, len(d) - n // 2, n)))
    print('  짧은 튐(뾰족함)', ' '.join(f'{a}~{b}Hz {peaky(x, a, b):.2f}' for a, b in ((250, 700), (700, 1600), (1600, 3500), (3500, 8000))))
