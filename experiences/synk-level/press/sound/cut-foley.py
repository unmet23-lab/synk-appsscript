# 구운 효과음을 골라 다듬어 한 장의 소리(art/foley.wav)로 묶는다: python -X utf8 cut-foley.py <구운 폴더> <나갈 폴더> [--하나씩 <들어 볼 폴더>]
# 앞의 빈자리를 잘라 손이 닿은 순간에 바로 나게 한다. 휴대폰 스피커는 200Hz 아래를 거의 못 내므로 무게를 300~900Hz에 싣는다.
# 2026-12-25: 이름을 가리고 다른 모델에게 순서를 바꿔 두 번씩 들려주며 골랐다. 유리나 전자음으로 들린 것은 버리고, 고무 패드, 물방울, 나무 조각, 조약돌로 들린 것을 남겼다. 같은 소리도 점수가 2점쯤 흔들리니 한 번 듣고 정하지 않는다.
import json, os, subprocess, sys, wave
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]; ONE = sys.argv[sys.argv.index('--하나씩') + 1] if '--하나씩' in sys.argv else None; SR = 44100


def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{SRC}/{name}.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def band(x, lo=0, hi=20000, slope=2):
    f = np.fft.rfftfreq(len(x) * 2, 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** (2 * slope))
    if hi < 20000: g *= 1 / np.sqrt(1 + (f / hi) ** (2 * slope))
    return np.fft.irfft(np.fft.rfft(x, len(x) * 2) * g)[:len(x)]


def cut(x, ms, at=.10, before=1.5, fade=.35):
    e = np.sqrt(np.convolve(x * x, np.ones(132) / 132, 'same')); on = max(0, int(np.argmax(e > e.max() * at) - before * SR / 1000)); n = int(ms * SR / 1000); y = x[on:on + n]; y = np.pad(y, (0, n - len(y)))
    k = int(n * fade); y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2; a = int(.0008 * SR); y[:a] *= np.linspace(0, 1, a); return y


def span(ms): return int(ms * SR / 1000)
def unit(x): return x / (np.abs(x).max() + 1e-9)
def norm(x, db): return unit(x) * 10 ** (db / 20)
def drive(x, k): return np.tanh(x * k) / np.tanh(k)
def soften(x, ms): a = span(ms); y = x.copy(); y[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2; return y
def swell(x, up=.22): n = len(x); a = int(n * up); return x * np.concatenate([np.sin(np.linspace(0, np.pi / 2, a)) ** 2, np.cos(np.linspace(0, np.pi / 2, n - a)) ** 3])  # 빨리 커지고 끝까지 천천히 스러진다
def slow(x, r): n = int(len(x) / r); return np.interp(np.arange(n) * r, np.arange(len(x)), x)


def tone(f, ms, tau, drop=0.0, t0=.02, rise=.0012):
    t = np.arange(span(ms)) / SR; y = np.sin(2 * np.pi * np.cumsum(f * (1 + drop * np.exp(-t / t0))) / SR) * np.exp(-t / tau)
    a = max(1, int(rise * SR)); y[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2; k = int(len(y) * .25); y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2; return y


def hiss(ms, lo, hi, tau, rise, seed):
    n = span(ms); y = band(np.random.default_rng(seed).normal(size=n), lo, hi); t = np.arange(n) / SR; return unit(y * np.exp(-t / tau) * np.minimum(1, t / rise))


def lay(*parts):
    n = max(len(p) + o for p, o in parts); y = np.zeros(n)
    for p, o in parts: y[o:o + len(p)] += p
    return y


def thud(base, low, tau, deep, mid, knock, paper, ms, seed, tap=.42):
    """꾹 눌러 찍는 소리: 구운 쿵 + 떨어지는 낮은 울림과 배음 + 단단한 바닥에 닿는 짧은 톡 + 종이가 눌리는 결"""
    return drive(lay((band(base, 70, 5200) * .75, 0), (tone(low, ms, tau, .45, .010) * deep, 0), (tone(low * 2.02, ms, tau * .55, .30, .008) * mid, 0), (tone(low * 3.1, ms, tau * .30, .18, .006) * mid * .55, 0),
                     (tone(knock, 60, .0085, .08, .004, .0006) * tap, 0), (hiss(34, 750, 3000, .0062, .0007, seed) * paper, 0)) * .9, 1.5)


def wood(f=523.25):
    """이어 맞힐 때 한 음씩 오르는 소리. 조약돌이 닿는 소리에 짧은 음을 얇게 얹는다. 순음이 앞에 나오면 전자음으로 들린다"""
    y = lay((unit(band(stone, 240, 3000)), 0), (tone(f, 200, .042, rise=.0012) * .62, 0), (tone(f * 1.006, 200, .026, rise=.0012) * .22, 0), (tone(f * 2.71, 200, .013, rise=.0008) * .20, 0)); return cut(y, 200, at=.001, before=0, fade=.5)


stone = unit(cut(load('stamp-2'), 150))
blop0, blop2 = unit(cut(load('blop-0'), 110)), unit(cut(load('blop-2'), 95))
lift1, slide1 = unit(cut(load('lift-1'), 190, at=.2, fade=.5)), unit(cut(load('slide-1'), 320, at=.25, fade=.6))
clips = {  # 이름: (소리, 봉우리 dB). 가장 자주 나는 누름이 가장 작고, 하루의 도장이 가장 크다
    'squish': (lay((tone(218, 80, .017, .42, .012, .003), 0), (band(blop2, 220, 1700) * .55, 0)), -11),                                   # 도톰한 고무 패드를 꾹
    'lift': (lay((soften(band(slow(cut(load('blop-2'), 120, fade=.5), 1.16), 160, 2200, 3), 3), 0), (swell(band(lift1, 260, 850, 4)) * .16, span(8))), -13),                                     # 말랑한 방울을 톡 떼기
    'snap': (lay((tone(190, 46, .010, .12, .004, .0008), 0), (tone(455, 34, .0055, .05, .003, .0006) * .55, 0), (hiss(16, 700, 2400, .003, .0006, 5) * .2, 0)), -11.5),  # 딱 맞물림
    'stamp': (thud(stone, 118, .036, .50, .62, 460, .74, 150, 7), -3),                                          # 매끈한 조약돌을 종이에 꾹
    'peel': (soften(band(cut(load('peel-0'), 110), 200, 3000, 3), 2.4), -10),
    'bounce': (lay((cut(load('bounce-0'), 130), 0), (tone(210, 150, .034, .5, .02) * .7, 0), (tone(168, 130, .026, .4, .016) * .36, span(105))), -8),
    'land': (lay((soften(band(blop0, 110, 1500), 6), 0), (tone(196, 90, .015, .30, .010, .004) * .45, 0)), -8),                            # 제자리에 폭 내려앉기
    'slide': (swell(band(slide1, 180, 820, 4), .3), -17),                                                                                     # 종이가 밀려 올라옴
    'key': (lay((tone(240, 60, .011, .5, .005), 0), (band(cut(load('squish-2'), 40), 700, 3400) * .4, 0)), -14),
    'blop': (soften(band(cut(load('blop-2'), 130), 120, 3200), 1.4), -13),
    'wood': (wood(), -13),
    'seal': (thud(unit(cut(load('seal-0'), 480, fade=.6)), 94, .058, .40, .72, 380, .85, 420, 9, .62), -1.5),                                  # 두툼한 실리콘을 꾹 눌렀다 뗌
}
gap = int(.02 * SR); at = 0; marks = {}; parts = []; done = {k: norm(x, db) for k, (x, db) in clips.items()}
def write(path, x):
    with wave.open(path, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
for k, v in done.items(): marks[k] = [round(at / SR, 4), round(len(v) / SR, 4)]; parts += [v, np.zeros(gap)]; at += len(v) + gap
os.makedirs(OUT, exist_ok=True); write(f'{OUT}/foley.wav', np.concatenate(parts)); json.dump(marks, open(f'{OUT}/foley.json', 'w'))
if ONE:  # 앱에서처럼 높낮이를 조금씩 흔들어 세 번씩. 이름을 가리고 들려줄 때 쓴다
    os.makedirs(ONE, exist_ok=True)
    for k, (x, _) in clips.items(): write(f'{ONE}/{k}.wav', np.concatenate([np.zeros(span(300))] + [z for r in (1, 1.04, .965) for z in (slow(norm(x, -3), r), np.zeros(span(520)))]))
for k, v in done.items():
    small = band(v, 380, 9000, 3); print(f'{k:7s} {len(v)/SR*1000:4.0f}ms 봉우리 {20*np.log10(np.abs(v).max()):6.1f}dB  작은 스피커에서 남는 크기 {20*np.log10(np.abs(small).max()+1e-9):6.1f}dB')
print('묶음', os.path.getsize(f'{OUT}/foley.wav'), json.dumps(marks))
