"""박수 소리 하나(clap)를 진짜 박수에서 떠서 손맛 소리 한 장(art/foley.wav)의 끝에 붙인다: python -X utf8 build/make_clap.py <art 폴더> <박수.mp3> [--하나씩 <들어 볼 폴더>]
여럿이 한꺼번에 치는 「짝」이다. 회의실 박수에서 손뼉이 또렷이 솟는 토막 다섯을 골라 0.012초 안에 겹친다. 하나만 쓰면 혼자 치는 마른 소리고, 넓게 흩뜨리면 다시 웅성거림이 된다.
박수는 이 저장소의 experiences/seoul-arrival/assets/snd/sfx_applause.mp3(상업용으로 다시 구운 효과음)를 쓴다.
"""
import json, os, subprocess, sys, wave
import numpy as np
SR = 44100; ART, SRC = sys.argv[1:3]; ONE = sys.argv[sys.argv.index('--하나씩') + 1] if '--하나씩' in sys.argv else None
x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', SRC, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
unit = lambda y: y / (np.abs(y).max() + 1e-9)


def band(y, lo, hi, slope=2):
    n = len(y) * 2; f = np.fft.rfftfreq(n, 1 / SR); g = 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** (2 * slope)) / np.sqrt(1 + (f / hi) ** (2 * slope)); return np.fft.irfft(np.fft.rfft(y, n) * g, n)[:len(y)]


# 손뼉이 솟는 자리: 짧은 크기가 앞 0.02초의 바닥보다 가장 크게 뛰는 데서 고른다
h = 64; e = np.sqrt(np.convolve(band(x, 700, 9000) ** 2, np.ones(h) / h, 'same'))[::h]; back = int(.020 * SR / h); rise = np.array([e[i] / (np.median(e[max(0, i - back):i - 1]) + .004) for i in range(back, len(e) - 40)]); picks = []
for i in np.argsort(-rise):
    at = (i + back) * h
    if e[i + back:i + back + 12].max() > e.max() * .35 and all(abs(at - p) > .12 * SR for p in picks): picks.append(at)
    if len(picks) == 5: break
long = int(.150 * SR); y = np.zeros(long + int(.02 * SR)); t = np.arange(long) / SR
for k, (at, late, gain) in enumerate(zip(picks, (0, .0032, .0061, .0088, .0118), (1, .82, .74, .62, .5))):
    a = at - int(.0012 * SR); g = unit(band(x[a:a + long], 420, 11000)) * np.exp(-t / (.026 + .004 * k)); g[:40] *= np.linspace(0, 1, 40); i = int(late * SR); y[i:i + long] += g * gain
y = np.tanh(unit(y) * 1.5); y = unit(band(y, 380, 12000)) * .86; tail = int(.03 * SR); y[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail)) ** 2


def write(path, z):
    with wave.open(path, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(z, -1, 1) * 32767).astype('<i2').tobytes())


if ONE: os.makedirs(ONE, exist_ok=True); write(os.path.join(ONE, 'clap.wav'), np.concatenate([np.zeros(2000), y, np.zeros(9000)]))
with wave.open(os.path.join(ART, 'foley.wav')) as w: old = np.frombuffer(w.readframes(w.getnframes()), np.int16) / 32768
marks = json.load(open(os.path.join(ART, 'foley.json')))
if 'clap' in marks: old = old[:int(marks.pop('clap')[0] * SR)]
marks['clap'] = [round(len(old) / SR, 4), round(len(y) / SR, 3)]; write(os.path.join(ART, 'foley.wav'), np.concatenate([old, y, np.zeros(int(.03 * SR))])); json.dump(marks, open(os.path.join(ART, 'foley.json'), 'w'))
print('고른 자리', [round(float(p) / SR, 2) for p in picks], '길이', len(y) / SR, os.path.getsize(os.path.join(ART, 'foley.wav')))
