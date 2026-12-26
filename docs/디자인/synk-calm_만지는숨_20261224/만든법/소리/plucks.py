# 국립국악원의 산조가야금 녹음 셋을 줄마다 잘라 앱이 쓰는 한 파일로 묶는다(2분쯤 걸린다).
#   python -I -X utf8 plucks.py <녹음 폴더> <나갈 폴더>
#   ffmpeg -i <나갈 폴더>/plucks.wav -map_metadata -1 -c:a libmp3lame -q:a 4 -write_xing 1 <앱>/assets/strings/plucks.mp3
# 마지막에 찍히는 길이 표를 앱의 sound/gayageum.mjs에 있는 LONG에 옮긴다. 첫 음의 자리(FIRST)는 plucks.wav에서 처음으로 0.1을 넘는 때다.
# 하는 일: 뜯는 순간 바로 앞에서 자른다 -> 방의 잔잡음을 던다 -> 음을 앱의 열두 줄에 맞춘다 -> 귀에 들리는 크기를 고르게 맞춘다 -> 사그라든 데서 끝낸다
import sys, os, json, numpy as np, warnings
from fractions import Fraction
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, sosfilt, resample_poly
from scipy.ndimage import maximum_filter1d, uniform_filter1d
warnings.filterwarnings('ignore')
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
SR, TO = 48000, 32000
HEAD = 14400                    # 첫 음이 파일의 첫머리에 바짝 붙어 있어 앞에 빈 자리를 둔다
NOTES = [98, 130.81, 146.83, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33]
LAYERS = [('soft', 'sanjo_gayageum_sus_qui_01.wav'), ('mid', 'sanjo_gayageum_sus_mid_03.wav'), ('loud', 'sanjo_gayageum_sus_loud_03.wav')]
AT = dict(loud=[.36, 7.16, 15.62, 24.36, 33.34, 41.79, 50.26, 58.49, 66.88, 73.97, 80.31, 86.13], mid=[.18, 7.98, 15.52, 22.82, 30.54, 38.85, 45.96, 52.41, 58.40, 64.80, 70.70, 77.53], soft=[.26, 5.65, 10.80, 16.41, 21.52, 26.74, 31.74, 38.06, 44.36, 50.58, 56.88, 62.96])
LEAD, GAP = .006, .12          # 놓이는 순간 앞에 남길 손끝 소리, 음 사이의 빈 자리(초)
BODY, CREST = .17, 13.6        # 첫 0.35초의 크기, 가장 뾰족한 곳이 그보다 몇 dB까지
SOFTEN = {('soft', 8): 12}     # 곁의 줄보다 유난히 쇳소리가 나는 음 하나는 0.8kHz 위를 이만큼 눌러 준다(dB)
def shelf(x, sr, f0, down):    # 높은 소리만 고르게 낮추는 거르개
    A = 10 ** (-down / 40); w = 2 * np.pi * f0 / sr; al = np.sin(w) / 2 * np.sqrt(2); c = np.cos(w); q = 2 * np.sqrt(A) * al
    b = [A * ((A + 1) + (A - 1) * c + q), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - q)]; a = [(A + 1) - (A - 1) * c + q, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - q]
    return sosfilt(np.array([[*(np.array(b) / a[0]), 1, a[1] / a[0], a[2] / a[0]]]), x)
def kw(x, sr):                 # 귀에 들리는 크기(K 가중)
    f0, G, Q = 1681.974450955533, 3.999843853973347, .7071752369554196; K = np.tan(np.pi * f0 / sr); Vh = 10 ** (G / 20); Vb = Vh ** .4996667741545416; a = 1 + K / Q + K * K
    s1 = [(Vh + Vb * K / Q + K * K) / a, 2 * (K * K - Vh) / a, (Vh - Vb * K / Q + K * K) / a, 1, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a]
    f0, Q = 38.13547087602444, .5003270373238773; K = np.tan(np.pi * f0 / sr); a = 1 + K / Q + K * K
    return sosfilt(np.array([s1, [1, -2, 1, 1, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a]]), x)
rms = lambda x: float(np.sqrt(np.mean(np.square(x)) + 1e-20)); dB = lambda v: 20 * np.log10(v + 1e-12)
def env(x, ms, sr): return np.sqrt(np.maximum(uniform_filter1d(x * x, max(1, int(sr * ms / 1000)), mode='constant'), 0))

# ── 방의 잔잡음 ── 음이 다 사그라든 자리에서 잰다
N, HOP = 2048, 512; WIN = np.hanning(N + 1)[:-1]
def stft(x):
    p = np.pad(x, (N, N + HOP)); n = 1 + (len(p) - N) // HOP; return np.fft.rfft(np.stack([p[i * HOP:i * HOP + N] * WIN for i in range(n)]), axis=1)
def istft(X, n):
    y = np.zeros(len(X) * HOP + N); w = np.zeros_like(y); f = np.fft.irfft(X, axis=1)
    for i in range(len(X)): y[i * HOP:i * HOP + N] += f[i] * WIN; w[i * HOP:i * HOP + N] += WIN ** 2
    return (y / np.maximum(w, 1e-6))[N:N + n]
def clean(x, noise, low=.2):
    X = stft(x); P = np.abs(X) ** 2; q = P.copy()
    q[1:-1] = (P[:-2] + P[1:-1] + P[2:]) / 3; q[:, 1:-1] = (q[:, :-2] + q[:, 1:-1] + q[:, 2:]) / 3
    g = np.clip(1 - 2.2 * noise / np.maximum(q, 1e-20), 0, 1) ** .5; g = np.maximum(g, low)
    for i in range(1, len(g)): g[i] = np.maximum(g[i], g[i - 1] * .72 + low * .28)   # 잡음 문이 덜컥거리지 않게 천천히 닫는다
    return istft(X * g, len(x))

def pitch(x, sr, guess):       # 배음 여러 개의 꼭대기에서 바탕음을 셈한다. 줄이 뻣뻣해서 높은 배음은 조금씩 더 높다
    a, b = int(.05 * sr), min(len(x), int(1.0 * sr)); s = x[a:b] * np.hanning(b - a); M = 1 << 19; X = np.abs(np.fft.rfft(s, M)); d = sr / M; pts = []
    f = guess
    for h in range(1, 11):
        half = guess * .055 * (1 if h == 1 else 1.3); lo, hi = int((f * h - half * min(h, 3)) / d), int((f * h + half * min(h, 3)) / d)
        if hi * d > 5000: break
        k = lo + int(np.argmax(X[lo:hi])); y0, y1, y2 = np.log(X[k - 1:k + 2] + 1e-15); fk = (k + (y0 - y2) / (2 * (y0 - 2 * y1 + y2))) * d; pts.append((h, fk, X[k]))
        if h <= 2: f = np.average([p[1] / p[0] for p in pts], weights=[p[2] for p in pts])
    top = max(p[2] for p in pts); pts = [p for p in pts if p[2] > top * .03]
    h = np.array([p[0] for p in pts], float); r = np.array([(p[1] / p[0]) ** 2 for p in pts]); w = np.sqrt(np.array([p[2] for p in pts]))
    if len(pts) >= 3:
        A = np.stack([np.ones_like(h), h * h], 1) * w[:, None]; c, *_ = np.linalg.lstsq(A, r * w, rcond=None)
        if c[0] > 0 and -1e-5 < c[1] / c[0] < 1e-3: near = np.average(np.sqrt(c[0] + c[1] * h * h), weights=w * w); return float(near)
    return float(np.average(np.sqrt(r), weights=w * w))

def turn(x, ratio):            # 1초의 점 수와 음의 높이를 한 번에 옮긴다
    r = Fraction(ratio).limit_denominator(1200); return resample_poly(x, r.numerator, r.denominator, window=('kaiser', 8.0))

raw = {}; bed = []
for tag, fn in LAYERS:
    sr, s = wavfile.read(f'{src}/{fn}'); assert sr == SR; raw[tag] = sosfiltfilt(butter(2, 42, 'high', fs=SR, output='sos'), np.pad(s.astype(np.float64).mean(1), (HEAD, 0)))
    if tag != 'soft':
        for a in AT[tag][1:]: bed.append(np.abs(stft(raw[tag][HEAD + int((a - .42) * SR):HEAD + int((a - .07) * SR)])[6:-6]) ** 2)
noise = np.median(np.concatenate(bed), 0) / np.log(2)     # 가운데 값에서 평균 힘으로
noise = np.convolve(np.pad(noise, 2, 'edge'), np.ones(5) / 5, 'valid')

clips, table = {}, {}
for tag, _ in LAYERS:
    x = raw[tag]; clips[tag] = []; table[tag] = []
    for k, a in enumerate(AT[tag]):
        a = HEAD + int(a * SR); end = HEAD + int(AT[tag][k + 1] * SR) - int(.09 * SR) if k < 11 else len(x) - int(.02 * SR)
        z = x[a - 9600:min(end, a + int(6.5 * SR))]; y = clean(z, noise)
        e = env(y, 2, SR); p = 9600 + int(np.argmax(e[9600 - 1200:9600 + 3400])) - 1200
        q = np.where(e[:p] < e[p] * .22)[0][-1]                   # 줄이 손끝에서 놓이는 순간
        cut = q - int(LEAD * SR); y = y[cut:]; f = pitch(y, SR, NOTES[k])
        low = sosfiltfilt(butter(3, max(45, NOTES[k] * .55), 'high', fs=SR, output='sos'), y); m = np.clip((np.arange(len(y)) / SR - .12) / .3, 0, 1); y = y * (1 - m) + low * m; y = turn(y, TO / SR * f / NOTES[k])
        if (tag, k) in SOFTEN: y = shelf(y, TO, 800, SOFTEN[tag, k])
        n = int(.004 * TO); y[:n] *= .5 - .5 * np.cos(np.pi * np.arange(n) / n)
        look = int(.35 * TO); y *= BODY / rms(kw(y, TO)[:look])
        # 뜯는 순간의 뾰족한 곳만 둥글린다
        top = BODY * 10 ** (CREST / 20); w = int(.0015 * TO); pk = maximum_filter1d(np.abs(y), 2 * w + 1)[:int(.25 * TO)]; g = np.minimum(1, top / np.maximum(pk, 1e-9)); 
        for i in range(len(g) - 2, -1, -1): g[i] = min(g[i], g[i + 1] + 1 / w)
        for i in range(1, len(g)): g[i] = min(g[i], g[i - 1] + 1 / (.03 * TO))
        h = np.hanning(2 * w + 1); g = np.convolve(np.pad(g, w, 'edge'), h / h.sum(), 'valid'); y[:len(g)] *= g; y *= BODY / rms(kw(y, TO)[:look])
        # 여리게 뜯은 음일수록 작게 울리니 일찍 끝내도 들리지 않는다. 끝 셋째 토막은 저절로 사라지게 한다
        d = dB(env(kw(y, TO), 40, TO)); t0 = d[:int(.1 * TO)].max(); low = np.where(d[int(.2 * TO):] < t0 - dict(soft=37, mid=43, loud=47)[tag])[0]; end = int(.2 * TO) + low[0] if len(low) else len(y); end = min(end + int(.12 * TO), len(y)); y = y[:end]
        n = int(len(y) * .38); y[-n:] *= .5 + .5 * np.cos(np.pi * np.arange(n) / n)
        clips[tag].append(y); after = pitch(y, TO, NOTES[k])
        r = dict(cents=1200 * np.log2(f / NOTES[k]), left=1200 * np.log2(after / NOTES[k]), secs=len(y) / TO, peak=np.abs(y).max(), start=(cut + a - 9600 - HEAD) / SR); table[tag].append(r)
        print(f"{tag:4s} {k:2d} 벗어난 음 {r['cents']:6.1f} -> {r['left']:5.2f} | 길이 {r['secs']:.2f}초 가장 큰 곳 {r['peak']:.2f} 놓이는 순간까지 {(np.argmax(env(y, 2, TO)[:int(.1*TO)]) / TO * 1000):4.1f}ms")
# ── 한 줄로 잇기 ──
line, secs, at = [np.zeros(int(GAP * TO))], [], GAP
for tag, _ in LAYERS:
    row = []
    for y in clips[tag]:
        n = int(np.ceil(len(y) / TO * 100)) * TO // 100; line += [np.pad(y, (0, n - len(y))), np.zeros(int(GAP * TO))]; row.append(round(n / TO, 2)); at += n / TO + GAP
    secs.append(row)
all_ = np.concatenate(line).astype(np.float32); wavfile.write(f'{out}/plucks.wav', TO, all_)
json.dump(dict(gap=GAP, secs=secs, table=table), open(f'{out}/plucks.json', 'w'), indent=1)
print('모두', round(len(all_) / TO, 1), '초, 층마다', [round(sum(r), 1) for r in secs], '가장 큰 곳', round(float(np.abs(all_).max()), 3)); print(json.dumps(secs))
