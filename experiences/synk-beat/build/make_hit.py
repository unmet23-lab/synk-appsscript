"""글자를 치는 소리를 지어 손맛 소리 한 장(art/foley.wav)의 끝에 붙인다: python -X utf8 build/make_hit.py <art 폴더> [--하나씩 <들어 볼 폴더>]
조약돌 하나를 나무 책상 위 종이에 톡 놓는 소리다. 울림 넷(612, 1490, 2810, 4550Hz)이 저마다 다르게 스러지고, 종이가 눌리는 결과 이미 있는 도장 소리의 낮은 몸이 함께 난다.
2026-12-25에 후보 여섯을 노래 위에 얹어 이름을 가리고 들려주고 골랐다. 앞서 쓰던 낮은 도장 소리는 노래에 묻혀 들리지 않았다(들림 2, 이 소리는 9). 노래가 지나가는 300~2500Hz에서 노래보다 조금 커야 손맛이 산다.
게임은 이 소리를 그 글자가 불리는 음에 맞춰 높이거나 낮춰 낸다.
"""
import json, os, sys, wave
import numpy as np
SR = 44100; ART = sys.argv[1]; ONE = sys.argv[sys.argv.index('--하나씩') + 1] if '--하나씩' in sys.argv else None; rng = np.random.default_rng(3)
span = lambda ms: int(ms * SR / 1000)
unit = lambda x: x / (np.abs(x).max() + 1e-9)


def band(x, lo=0, hi=20000, slope=2):
    f = np.fft.rfftfreq(len(x) * 2, 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** (2 * slope))
    if hi < 20000: g *= 1 / np.sqrt(1 + (f / hi) ** (2 * slope))
    return np.fft.irfft(np.fft.rfft(x, len(x) * 2) * g)[:len(x)]


def ring(f, tau, ms=160, rise=.4, turn=0):
    t = np.arange(span(ms)) / SR; y = np.sin(2 * np.pi * f * t + turn) * np.exp(-t / tau); a = max(1, span(rise)); y[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2; return y


def rub(lo, hi, tau, ms=80, rise=.25):
    t = np.arange(span(ms)) / SR; return unit(band(rng.normal(size=span(ms)), lo, hi) * np.exp(-t / tau) * np.minimum(1, t / (rise / 1000)))


def write(path, x):
    with wave.open(path, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


with wave.open(os.path.join(ART, 'foley.wav')) as w: old = np.frombuffer(w.readframes(w.getnframes()), np.int16) / 32768
marks = json.load(open(os.path.join(ART, 'foley.json')))
if 'hit' in marks: old = old[:int(marks.pop('hit')[0] * SR)]
stone = unit(old[int(marks['stamp'][0] * SR):int(sum(marks['stamp']) * SR)])
parts = [(ring(612, .020, rise=.3), .80), (ring(1490, .0085, rise=.2, turn=.6), .62), (ring(2810, .0045, rise=.12, turn=1.1), .50), (ring(4550, .0022, rise=.08), .34), (rub(1800, 7000, .0022), .42), (rub(700, 2600, .010), .22), (band(stone, 90, 500), .45)]
y = np.zeros(max(len(p) for p, _ in parts))
for p, g in parts: y[:len(p)] += p * g
y = np.tanh(unit(y) * .95 * 1.25) / np.tanh(1.25); k = span(30); y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2; y = unit(y) * .94
marks['hit'] = [round(len(old) / SR, 4), round(len(y) / SR, 4)]; write(os.path.join(ART, 'foley.wav'), np.concatenate([old, y, np.zeros(span(20))])); json.dump(marks, open(os.path.join(ART, 'foley.json'), 'w'))
if ONE: os.makedirs(ONE, exist_ok=True); write(os.path.join(ONE, 'hit.wav'), np.concatenate([np.zeros(span(300))] + [z for r in (1, 1.12, .89) for z in (np.interp(np.arange(int(len(y) / r)) * r, np.arange(len(y)), y) * .75, np.zeros(span(520)))]))
print(marks)
