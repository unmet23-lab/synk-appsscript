# 받은 소리를 화면이 쓰는 둘로 다듬는다:  python -u -X utf8 소리다듬기.py <받은 폴더> <시안/art>
#   slosh.mp3  물이 한 번 출렁이는 소리 여섯. 1.9초마다 하나씩이고 가장 센 때가 0.62초에 온다
#   bell.mp3   물이 잔잔해졌을 때의 맑은 한 음
# 큰 셈 꾸러미(scipy)는 붐비는 PC에서 불러오는 데만 1분이 넘어 쓰지 않는다
import sys, subprocess, os
import numpy as np
IN, ART = sys.argv[1:3]
SR = 44100


def read(n):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{IN}/{n}.mp3', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def write(n, x, rate):
    p = f'{ART}/{n}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, p], input=x.astype(np.float32).tobytes(), check=True)
    print(n, f'{len(x) / SR:.1f}초', os.path.getsize(p) // 1024, 'KB', f'가장 큰 값 {np.abs(x).max():.2f}', flush=True)


def mean(e, k):                                           # 앞뒤 k칸의 평균(양 끝은 끝값으로 채운다)
    a = k // 2
    c = np.cumsum(np.concatenate([[0.0], np.full(a, e[0]), e, np.full(k - a - 1, e[-1])]))
    return (c[k:] - c[:-k]) / k


def level(m, sec):
    k, e = max(3, int(SR * sec / 1.7)), m * m
    for _ in range(3):
        e = mean(e, k)
    return np.sqrt(np.maximum(e, 0) + 1e-12)


def cut(x, f, high=True):                                 # 앞뒤가 밀리지 않는 거르개. 양 끝은 거울로 늘려 튀지 않게 한다
    x = x if x.ndim == 2 else x[:, None]
    n = SR // 2
    y = np.vstack([x[n:0:-1], x, x[-2:-n - 2:-1]])
    w = np.fft.rfftfreq(len(y), 1 / SR)
    r = (np.maximum(w, 1e-6) / f) ** 4
    g = r / (1 + r) if high else 1 / (1 + r)
    y = np.fft.irfft(np.fft.rfft(y, axis=0) * g[:, None], len(y), axis=0)[n:n + len(x)]
    return y if y.shape[1] == 2 else y[:, 0]


def soft(x, top):                                         # 짧게 튀는 끝만 눌러 top을 넘지 않게 한다. 둘레 3밀리초를 함께 눌러 소리가 갈라지지 않는다
    k = int(SR * 0.003)
    a = np.pad(np.abs(x).max(1), k, 'edge')
    e = np.lib.stride_tricks.sliding_window_view(a, 2 * k + 1).max(1)
    g = np.minimum(1, top / np.maximum(e, 1e-9))
    return x * np.minimum(mean(g, k), g)[:, None]


# ------------------------------------------------------------------ 물이 한 번 출렁이는 소리들
# 작은 잔을 손에 들고 기울인 소리에서, 저절로 일었다가 저절로 잦아드는 출렁임만 하나씩 떼어 낸다. 크기만 맞추고 결은 건드리지 않는다
# (귀가 있는 모델에게 번호만 보이고 들려주어 고른 것이다. 굴곡을 펴서 이어 붙인 물살은 「세찬 강물」로 들려 버렸다)
H = SR // 100
def lap(n):
    x = cut(read(n), 120)
    m = len(x) // H
    e = np.sqrt((x[:m * H].mean(1).reshape(m, H) ** 2).mean(1))
    k = np.hanning(17); db = 20 * np.log10(np.convolve(e, k / k.sum(), 'same') + 1e-7)
    left, got = db.copy(), []
    left[:30] = left[-60:] = -200
    while left.max() > np.percentile(db, 55):
        p = int(left.argmax())
        left[max(0, p - 55):p + 55] = -200
        a, b = max(0, p - int(PEAK * 100)), min(m, p + 125)
        a, b = a + int(db[a:p + 1].argmin()), p + int(db[p:b].argmin())      # 앞뒤로 가장 고요한 데서 자른다
        if db[p] - db[a] > 24 and db[p] - db[b] > 26 and p - a > 9 and b - p > 38:
            g = x[a * H:b * H].copy()
            w = np.abs(np.fft.rfft(g.mean(1))) ** 2; c = np.cumsum(w) / w.sum()
            got.append((n, p / 100, (p - a) * H, g, np.fft.rfftfreq(len(g), 1 / SR)[np.searchsorted(c, 0.5)], db[p] - np.percentile(db, 90)))
    return got


PEAK, SLOT = 0.62, 1.9
# 출렁임 마흔다섯을 두 번에 나눠 하나씩 들려주어 작은 사기그릇의 물로 들린 여섯만 남겼다. 앞에 있을수록 점수가 높고 화면도 앞의 것을 더 자주 쓴다.
# 물보라, 거품, 욕조로 들린 것은 뺐다
KEEP = [('cup_3', 15.77), ('cup_1', 21.10), ('sway_0', 17.98), ('cup_1', 16.80), ('sway_0', 13.66), ('cup_3', 17.31)]
found = {n: lap(n) for n in {n for n, _ in KEEP}}
laps = [next(g for g in found[n] if abs(g[1] - t) < 0.02) for n, t in KEEP]
out = []
for n, at, up, g, mid, loud in laps:
    f = int(SR * 0.03)
    g[:f] *= np.linspace(0, 1, f)[:, None]; g[-4 * f:] *= np.cos(np.linspace(0, np.pi / 2, 4 * f))[:, None]
    g *= 0.15 / level(g.mean(1), 0.12).max()
    z = np.zeros((int(SR * SLOT), 2)); a = int(SR * PEAK) - up
    g = soft(g, 0.55)[:len(z) - a]; z[a:a + len(g)] = g
    out.append(z)
    print(f'{n} {at:5.2f}초  앞 {up / SR:.2f} 뒤 {len(g) / SR - up / SR:.2f}초  가운데 {mid:4.0f}Hz  세기 {loud:5.1f}dB')
print(len(out), '개')
write('slosh', np.vstack(out), '96k')

# ------------------------------------------------------------------ 맑은 한 음
# 물을 채운 사기그릇을 대나무 막대로 한 번 친 소리. 친 때(0.20초) 바로 앞에서 시작한다
q = cut(read('jal_3'), 300)[int(SR * 0.175):int(SR * 4.6)]
q[:int(SR * 0.01)] *= np.linspace(0, 1, int(SR * 0.01))[:, None]
f = int(SR * 1.6)
q[-f:] *= np.cos(np.linspace(0, np.pi / 2, f))[:, None] ** 2
q *= 0.5 / np.abs(q).max()
write('bell', q, '96k')
