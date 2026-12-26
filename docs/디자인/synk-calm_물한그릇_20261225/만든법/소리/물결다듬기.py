# 숨을 따라갈 때 들리는 물결 넷을 한 파일로 다듬는다:  python -u -X utf8 물결다듬기.py <받은 폴더> <시안/art>
#   tide.mp3  물결 하나마다 14초. 넷 다 같은 꼴로 차오르고 빠진다: 0초에 가장 낮고(LOW), 5초에 가장 차오르고, 11.5초에 다시 가장 낮아진다. 그 뒤 2초 남짓은 다음 물결에 자리를 내주는 꼬리다
#   꼴을 바꾸면 시안/lib/sound.mjs의 TIDE도 같이 고친다
# 두 가지를 들어 보고 알았다(2026-12-26).
#   높은 쪽을 깎으면 부드러워지지 않고 꿀렁거린다. 남는 띠가 좁을수록 크기가 저절로 들쭉날쭉해져 가까이서 물방울이 튀는 것처럼 들린다. SYNK Calm의 바람 소리처럼 숨결 같은 높은 소리를 남겨 둔다
#   한 판만 쓰면 바로 앞에서 거품이 튄다. 서로 다른 물결 셋을 물마루에서 맞춰 겹치면 거품 하나하나가 묻혀 조금 떨어진 바닷가가 된다
import sys, os, subprocess
import numpy as np
from concurrent.futures import ThreadPoolExecutor
IN, ART = sys.argv[1:3]
SR, SLOT, PEAK, FALL = 44100, 14.0, 5.0, 6.5
CUTS, TOP, LOW = (700, 2800), (-26, -26, -29), (-13, -14, -17)      # 낮은 띠, 가운데 띠, 높은 띠. 물마루에서의 크기(dB)와 가장 낮을 때 거기서 얼마나 여려지는지. 물이 빠지면 높은 소리가 먼저 잦아든다
# 밀려오는 쪽과 빠지는 쪽을 따로 겹쳐 물마루에서 잇는다. (받은 이름, 물마루를 찾을 자리, 몇 배로 느리게). 매끈한 판만 골랐다
TAKES = [
    ([('gil_13', 5, 6.5, 0.92), ('gil_18', 7, 8.5, 0.84), ('hosu_2', 11.4, 12.6, 0.8)], [('gil_6', 3.5, 5, 0.92), ('gil_10', 4, 5.5, 0.84), ('hosu_2', 1.2, 2.4, 0.8)]),
    ([('gil_12', 9.3, 10.5, 0.9), ('gil_0', 8.2, 9.4, 0.84), ('hosu_2', 5.7, 6.9, 0.84)], [('gil_12', 3.4, 4.6, 0.84), ('sum_4', 6, 7, 0.9), ('hosu_2', 11.4, 12.6, 0.84)]),
    ([('sum_2', 10.2, 11.4, 0.9), ('gil_19', 6.2, 7.4, 0.84), ('hosu_2', 17.7, 18.9, 0.8)], [('gil_0', 2.8, 4, 0.8), ('gil_6', 3.5, 5, 0.8), ('hosu_2', 5.7, 6.9, 0.8)]),
    ([('gil_13', 10.6, 11.8, 0.86), ('sum_4', 14.4, 15.6, 0.92), ('hosu_2', 14.8, 16, 0.84)], [('gil_10', 4, 5.5, 0.78), ('sum_3', 9.2, 10.4, 0.9), ('hosu_2', 14.8, 16, 0.84)]),
]
AIR = 0.6                                                  # hosu_2는 높은 숨결만 있는 판이라 조금 여리게 얹는다
t = np.arange(int(SLOT * SR)) / SR


def read(n):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{IN}/{n}.mp3', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def slow(x, k): u = np.arange(int(len(x) / k)) * k; return np.stack([np.interp(u, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)


def mean(e, k):
    a = k // 2; c = np.cumsum(np.concatenate([[0.0], np.full(a, e[0]), e, np.full(k - a - 1, e[-1])]))
    return (c[k:] - c[:-k]) / k


def level(x, sec):
    e = (x ** 2).mean(1)
    for _ in range(3): e = mean(e, int(SR * sec / 1.7))
    return 10 * np.log10(np.maximum(e, 0) + 1e-10)


def want(m):
    """한 옥타브에 담길 힘. SYNK Calm의 커튼 방에서 부는 바람(experiences/synk-calm/assets/curtain/wind.mp3)의 띠에 맞췄다"""
    return m ** -1.0 * 10 ** (np.interp(np.log2(m), np.log2([60, 130, 330, 700, 1400, 2800, 5600, 11000, 16000]), [-22, -15, -5, 0, -1, -3, -6, -13, -20]) / 10)


def tone(x, p):
    """물마루 둘레의 결을 모두 한 바닷가로 들리게 맞춘다"""
    n = int(SR * 3.2); w = x[max(0, p - n // 2):p + n // 2]; f = np.fft.rfftfreq(len(w), 1 / SR); P = (np.abs(np.fft.rfft(w * np.hanning(len(w))[:, None], axis=0)) ** 2).mean(1)
    bands = np.geomspace(60, 15000, 26); mid = np.sqrt(bands[1:] * bands[:-1]); own = np.array([P[(f >= a) & (f < b)].mean() for a, b in zip(bands[:-1], bands[1:])])
    g = 5 * np.log10(want(mid) / own); hear = (mid > 250) & (mid < 5000); g -= g[hear].mean(); g = np.clip(np.convolve(np.pad(g, 1, 'edge'), [0.25, 0.5, 0.25], 'valid'), -14, 9)
    F = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(np.fft.rfft(x, axis=0) * (10 ** (np.interp(np.log(np.maximum(F, 1)), np.log(mid), g) / 20))[:, None], len(x), axis=0)


def split(x):
    """부드럽게 넘어가는 세 띠로 가른다. 다 더하면 처음 소리다. 휴대폰에서 들리지 않는 60Hz 아래는 덜어 낸다"""
    F = np.fft.rfft(x, axis=0); f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1e-3); r = (f / 60) ** 4; out, was = [], 0
    for edge in [1 / (1 + (f / c) ** 6) for c in CUTS] + [np.ones_like(f)]: out.append(np.fft.irfft(F * ((edge - was) * r / (1 + r))[:, None], len(x), axis=0)); was = edge
    return out


def swell(low): return low * (0.5 + 0.5 * np.cos(np.pi * np.where(t < PEAK, np.clip(t / PEAK, 0, 1), 1 - np.clip((t - PEAK) / FALL, 0, 1))))      # 물결의 꼴(dB). 천천히 일어 물마루에서 둥글게 넘어가고 천천히 빠진다
def ride(y, to): return y * (10 ** (mean(np.clip(to - level(y, 0.7), -40, 40), int(SR * 0.4)) / 20))[:, None]


def layer(name, a, b, k):                                  # 물마루를 5초에 맞춘 한 겹
    x = slow(read(name), k); L = level(x, 0.7); p = int(a / k * SR) + int(np.argmax(L[int(a / k * SR):int(b / k * SR)])); x = tone(x, p); L = level(x, 0.7)
    n = len(t); s = p - int(PEAK * SR); lo, hi = max(0, s), min(len(x), s + n); e = np.ones(hi - lo); q = int(SR * 0.8); e[:q] *= np.linspace(0, 1, q) ** 2; e[-q:] *= np.linspace(1, 0, q) ** 2
    out = np.zeros((n, 2)); out[lo - s:hi - s] = x[lo:hi] * e[:, None] * 10 ** ((-20 - L[p]) / 20); M = np.full(n, -90.0); M[lo - s:hi - s] = L[lo:hi] - L[p]
    return out * (10 ** (mean(np.clip(swell(-10) - M, -12, 12), int(SR * 0.4)) / 20))[:, None] * (AIR if name.startswith('hosu') else 1)


def pile(job):                                             # 겹겹이 쌓고 띠마다 정한 꼴로 크기를 맞춘다. 한 겹 걸러 왼쪽과 오른쪽을 바꿔 넓게 편다
    x = sum(y[:, ::-1] if j % 2 else y for j, y in enumerate(layer(*w) for w in job)); return sum(ride(y, swell(low) + top) for y, top, low in zip(split(x), TOP, LOW))


def one(job):
    come, go = pile(job[0]), pile(job[1]); k = np.clip((t - (PEAK - 0.9)) / 1.8, 0, 1) * np.pi / 2; out = come * np.cos(k)[:, None] + go * np.sin(k)[:, None]      # 결이 서로 다른 두 소리라 힘이 고르게 넘어간다
    head, tail = int(SR * 0.3), int(SR * 1.2); out[:head] *= np.linspace(0, 1, head)[:, None]; out[-tail:] *= np.linspace(1, 0, tail)[:, None] ** 2; return out


def rough(x):
    """5밀리초마다의 크기가 둘레에서 얼마나 흔들리나(dB). 앱의 바람 소리가 1.59, 셈으로 지은 고른 소리가 1.02다"""
    f = np.fft.rfftfreq(len(x), 1 / SR); y = np.fft.irfft(np.fft.rfft(x[:, 0]) * ((f > 400) & (f < 6000)), len(x)); h = SR // 200; m = len(y) // h; e = (y[:m * h].reshape(m, h) ** 2).mean(1) + 1e-12
    d = 10 * np.log10(e / mean(e, 60)); L = 10 * np.log10(mean(e, 200)); d = d[L > L.max() - 13]; return d.std(), np.percentile(d, 99.5)


with ThreadPoolExecutor(4) as ex: got = list(ex.map(one, TAKES))
for i, x in enumerate(got): L = level(x, 0.7); a, b = rough(x); print(f'물결 {i}: 물마루 {L[int(PEAK * SR)]:.1f}dB, 1초에 {L[SR]:.1f}dB, 11초에 {L[11 * SR]:.1f}dB, 거침 {a:.2f}dB, 튐 {b:.1f}dB, 가장 큰 값 {np.abs(x).max():.2f}')
x = np.vstack(got); m = np.abs(x).max()
if m > 0.9: x *= 0.9 / m; print(f'가장 큰 값을 맞추려 전체를 {0.9 / m:.2f}배')
p = f'{ART}/tide.mp3'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-ar', '32000', '-c:a', 'libmp3lame', '-b:a', '80k', p], input=x.astype(np.float32).tobytes(), check=True)
print('tide', f'{len(x) / SR:.0f}초', os.path.getsize(p) // 1024, 'KB')
