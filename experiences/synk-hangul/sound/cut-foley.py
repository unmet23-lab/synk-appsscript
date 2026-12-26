# 구운 효과음을 다듬어 한 장의 소리(sound/foley.mp3)와 자리표(sound/foley.json)로 묶는다.
# python -X utf8 cut-foley.py <구운 폴더> <나갈 폴더> [--하나씩 <들어 볼 폴더>]
# PICK은 이름을 가리고 다른 모델에게 두 번씩 들려주며 고른 판 번호다.
import json, os, subprocess, sys, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
ONE = sys.argv[sys.argv.index('--하나씩') + 1] if '--하나씩' in sys.argv else None
SR = 44100
# 이름: (길이 ms, 아래 Hz, 위 Hz, 봉우리 dB, 끝을 줄이는 몫)
SPEC = {
    'pick': (170, 250, 7500, -14, .5), 'peg': (90, 300, 6000, -17, .5), 'seat': (300, 80, 3500, -6, .6), 'pop': (130, 150, 4500, -12, .5), 'tick': (60, 250, 3600, -18, .5), 'latch': (340, 80, 5000, -7, .5),
    'pulley': (1050, 220, 5200, -21, .3), 'twang': (420, 70, 2600, -14, .6), 'turn': (1250, 120, 4200, -21, .3), 'spark': (280, 400, 9000, -13, .5), 'ember': (1100, 200, 7000, -20, .4), 'ignite': (1750, 45, 9500, -5, .45),
    'flare': (1500, 50, 9000, -8, .45), 'lamp': (650, 150, 7000, -15, .5), 'sizzle': (2300, 120, 11000, -8, .6), 'splash': (850, 120, 9000, -11, .5), 'surge': (1500, 60, 7500, -11, .35), 'plank': (820, 80, 5000, -9, .4),
    'open': (1700, 90, 5000, -13, .35), 'shut': (450, 70, 4000, -12, .5), 'plop': (520, 60, 3200, -8, .5), 'stretch': (780, 90, 5000, -14, .4), 'roll': (650, 100, 6000, -12, .4), 'bounce': (380, 70, 4200, -8, .6),
    'step': (120, 90, 2600, -21, .5), 'shiver': (850, 200, 6000, -25, .3), 'gasp': (450, 200, 7000, -14, .4), 'bear': (850, 70, 4500, -12, .4), 'window': (720, 180, 6500, -17, .6), 'crunch': (300, 250, 7000, -10, .5), 'gulp': (520, 90, 4500, -11, .4),
    'drum': (650, 45, 3500, -6, .6), 'coin': (700, 300, 7000, -15, .5), 'brush': (620, 200, 6500, -13, .4), 'gallop': (1050, 150, 5000, -13, .3), 'shimmer': (1300, 400, 8000, -19, .6),
    'chick': (460, 900, 6500, -17, .4), 'moo': (950, 90, 5000, -12, .7), 'neigh': (900, 120, 6000, -12, .4), 'bubble': (1100, 100, 5000, -16, .4), 'dish': (900, 200, 7000, -12, .5), 'rewind': (900, 200, 6000, -15, .5), 'thud': (420, 45, 2500, -8, .6), 'purr': (1700, 95, 4000, -20, .5),
}
LOOP = {'fire': (7.0, 60, 9000, -25), 'water': (7.0, 120, 9000, -27)}      # 끝과 처음을 겹쳐 잇는다(RMS dB)
PICK = {'pick': 5, 'seat': 0, 'pop': 2, 'peg': 1, 'tick': ('peg', 1), 'latch': 1, 'pulley': 4, 'turn': 1, 'twang': 2, 'ember': 1, 'ignite': 1, 'flare': 6, 'sizzle': 4, 'splash': 2, 'surge': 4, 'plank': 0, 'open': 3, 'shut': 2,
        'plop': 1, 'stretch': 6, 'roll': 0, 'window': 2, 'crunch': ('flare', 6), 'coin': ('shimmer', 1), 'brush': ('coin', 2), 'gallop': 2, 'water': 1,
        'bubble': 1, 'chick': 1, 'dish': 1, 'moo': 0, 'purr': 1, 'thud': 2, 'neigh': 0, 'rewind': ('dish', 1)}      # 다른 소리에서 빌리면 (이름, 판)

BACK = {'rewind'}      # 거꾸로 돌려 되감기는 소리로 쓴다


CACHE = {}


def load(name):
    if name not in CACHE:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-threads', '1', '-i', f'{SRC}/{name}.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
        CACHE[name] = np.frombuffer(raw, np.float32).astype(np.float64)
    return CACHE[name]


def warm(names):
    """여러 파일을 한꺼번에 푼다."""
    with ThreadPoolExecutor(6) as p:
        list(p.map(load, names))


def band(x, lo, hi, slope=2):
    f = np.fft.rfftfreq(len(x) * 2, 1 / SR)
    g = 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** (2 * slope)) / np.sqrt(1 + (f / hi) ** (2 * slope))
    return np.fft.irfft(np.fft.rfft(x, len(x) * 2) * g)[:len(x)]


def env(x, ms=3):
    n = int(SR * ms / 1000)
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))


def cut(x, ms, fade, at=.10, before=2.0):
    e = env(x)
    on = max(0, int(np.argmax(e > e.max() * at) - before * SR / 1000))
    n = int(ms * SR / 1000)
    y = x[on:on + n]
    y = np.pad(y, (0, n - len(y)))
    k, a = int(n * fade), int(.0012 * SR)
    y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    y[:a] *= np.linspace(0, 1, a)
    return y


def loop(x, sec, cross=1.2):
    n, c = int(sec * SR), int(cross * SR)
    s = int(.35 * SR)
    a, b = x[s:s + n].copy(), x[s + n:s + n + c]
    c = min(c, len(b))
    w = np.linspace(0, 1, c)
    a[:c] = a[:c] * np.sqrt(w) + b[:c] * np.sqrt(1 - w)
    return a


def source(name, take=None):
    t = PICK.get(name, 0) if take is None else take
    return f'{t[0]}-{t[1]}' if isinstance(t, tuple) else f'{name}-{t}'


def shape(name, take=None):
    x = load(source(name, take))
    if name in LOOP:
        sec, lo, hi, db = LOOP[name]
        y = loop(band(x, lo, hi), sec)
        return y / (np.sqrt((y * y).mean()) + 1e-9) * 10 ** (db / 20)
    ms, lo, hi, db, fade = SPEC[name]
    y = cut(band(x, lo, hi), ms, fade)
    y = y[::-1] if name in BACK else y
    return y / (np.abs(y).max() + 1e-9) * 10 ** (db / 20)


def write(path, x):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


if ONE:
    have = {n: sorted(int(f[len(n) + 1:-4]) for f in os.listdir(SRC) if f.startswith(n + '-') and f.endswith('.mp3')) for n in [*SPEC, *LOOP]}
    warm([f'{n}-{t}' for n, q in have.items() for t in q])
    os.makedirs(ONE, exist_ok=True)
    for name, takes in have.items():
        for t in takes:
            y = shape(name, t)
            y = y / np.abs(y).max() * .6
            if name in LOOP:                                  # 되풀이하는 소리는 이음매가 들리게 두 바퀴
                y = np.concatenate([y, y[:int(3 * SR)]])
            write(f'{ONE}/{name}-{t}.wav', np.concatenate([np.zeros(int(.25 * SR))] + [z for _ in range(1 if name in LOOP else 3 if len(y) < SR else 2) for z in (y, np.zeros(int(.45 * SR)))]))
    sys.exit()
warm([source(n) for n in [*SPEC, *LOOP]])
os.makedirs(OUT, exist_ok=True)
parts, marks, at = [np.zeros(int(.06 * SR))], {}, int(.06 * SR)
parts[0][int(.02 * SR)] = .9                              # 앞 빈자리를 찾는 딱 소리
gap = int(.03 * SR)
for name in [*SPEC, *LOOP]:
    y = shape(name)
    marks[name] = [round(at / SR, 4), round(len(y) / SR, 4)]
    parts += [y, np.zeros(gap)]
    at += len(y) + gap
raw = (np.clip(np.concatenate(parts), -1, 1) * 32767).astype('<i2').tobytes()
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', f'{OUT}/foley.mp3'], input=raw, check=True)
json.dump(marks, open(f'{OUT}/foley.json', 'w', newline='\n'), separators=(',', ':'))
print('묶음', round(at / SR, 1), '초', round(os.path.getsize(f'{OUT}/foley.mp3') / 1024), 'KB')
