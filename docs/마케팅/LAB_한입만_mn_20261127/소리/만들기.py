# LAB 몽골 M85 소리 — 방 바탕 · 후루룩 · 꿀꺽 · 반전 · 휴대폰 두드림 · 띵동 · 상자 밂 · 와구와구 · 퐁 · 통통을 모두 직접 만든다(남의 음원 없음).
# 음악은 보유곡 「밝은_052」 0~27초(곡 안 빈 마디 29~30초 앞이라 안 듦 — 지난 몽골 편 드세요 「따뜻_118」과 다른 곡).
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_한입만_mn_20261127/소리/만들기.py
import os
import subprocess

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 48000
여기 = os.path.dirname(os.path.abspath(__file__))
밖 = os.path.join(여기, '..', 'remotion', 'public', 'sfx')
os.makedirs(밖, exist_ok=True)
뿌리 = os.path.abspath(os.path.join(여기, '..', '..', '..', '..'))
rng = np.random.default_rng(1127)


def 쓰기(이름, x, peak=0.85):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = x / (np.max(np.abs(x)) or 1) * peak
    wavfile.write(os.path.join(밖, 이름), SR, (x * 32767).astype(np.int16))


def 판(sec):
    return np.linspace(0, sec, int(sec * SR), endpoint=False)


def 띠(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'bp', fs=SR, output='sos'), x)


def 낮게(x, hi, order=2):
    return sosfilt(butter(order, hi, 'lp', fs=SR, output='sos'), x)


def 감쇠(t, a=0.005, d=0.2):
    return np.minimum(t / a, 1) * np.exp(-t / d)


# 방 바탕 — 조용한 밤 방, 낮은 냉장고 웅웅 + 아주 옅은 바람(29초)
t = 판(29)
hum = 0.25 * np.sin(2 * np.pi * 60 * t) + 0.12 * np.sin(2 * np.pi * 120 * t)
air = 낮게(rng.standard_normal(len(t)), 900) * 0.6
# 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 방 바탕은 쓰지 않는다(파일을 만들지 않음)

# 후루룩 — 띠를 위로 쓸어 올리는 잡음 세 번
def 후루룩(sec=0.9):
    tt = 판(sec)
    n = rng.standard_normal(len(tt))
    out = np.zeros_like(tt)
    for k, (a, b) in enumerate([(0.0, 0.3), (0.28, 0.6), (0.55, sec)]):
        m = (tt >= a) & (tt < b)
        seg = n[m]
        lo = 700 + 900 * k
        out[m] = 띠(seg, lo, lo + 2200) * np.sin(np.pi * (tt[m] - a) / (b - a)) ** 1.5
    return out
쓰기('slurp.wav', 후루룩())

# 꿀꺽 — 낮은 음이 아래로 미끄러지는 한 번
tt = 판(0.35)
f = 220 * np.exp(-tt * 4)
쓰기('gulp.wav', np.sin(2 * np.pi * np.cumsum(f) / SR) * 감쇠(tt, 0.01, 0.12))

# 반전 — 세 음이 내려가는 짧은 울림(빈 냄비)
tt = 판(0.9)
x = np.zeros_like(tt)
for i, fq in enumerate([660, 523, 392]):
    s = tt - i * 0.18
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.005, 0.35)
쓰기('sting.wav', x, 0.7)

# 휴대폰 두드림 — 작은 딸깍 두 번
tt = 판(0.4)
x = np.zeros_like(tt)
for a in (0.0, 0.18):
    s = tt - a
    m = s >= 0
    x[m] += 띠(rng.standard_normal(m.sum()), 2500, 6000) * 감쇠(s[m], 0.001, 0.015)
쓰기('tap.wav', x, 0.6)

# 띵동 — 문 초인종 두 음
tt = 판(1.2)
x = np.zeros_like(tt)
for a, fq in ((0.0, 784), (0.4, 622)):
    s = tt - a
    m = s >= 0
    x[m] += (np.sin(2 * np.pi * fq * s[m]) + 0.3 * np.sin(2 * np.pi * fq * 2 * s[m])) * 감쇠(s[m], 0.004, 0.5)
쓰기('bell.wav', x, 0.7)

# 상자 밂 — 종이 상자가 나무 상을 스치는 소리
tt = 판(0.5)
쓰기('slide.wav', 띠(rng.standard_normal(len(tt)), 300, 2500) * np.sin(np.pi * tt / 0.5), 0.6)

# 와구와구 — 짧은 씹는 소리 다섯
tt = 판(1.0)
x = np.zeros_like(tt)
for i in range(5):
    s = tt - i * 0.17
    m = s >= 0
    x[m] += 띠(rng.standard_normal(m.sum()), 400, 3000) * 감쇠(s[m], 0.004, 0.05)
쓰기('munch.wav', x, 0.7)

# 퐁 · 통통
tt = 판(0.25)
쓰기('pop.wav', np.sin(2 * np.pi * (500 + 900 * tt) * tt) * 감쇠(tt, 0.003, 0.06), 0.6)
tt = 판(0.5)
x = np.zeros_like(tt)
for a in (0.0, 0.2):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * (300 - 120 * s[m]) * s[m]) * 감쇠(s[m], 0.004, 0.08)
쓰기('boing.wav', x, 0.6)

# 텅 — 빈 알루미늄 냄비(맞지 않는 배음 셋이 길게 울림)
tt = 판(0.9)
x = sum(np.sin(2 * np.pi * f * tt) * g for f, g in ((620, 1.0), (1517, 0.5), (2731, 0.25))) * 감쇠(tt, 0.002, 0.28)
쓰기('empty.wav', x, 0.6)

# 음악 — 밝은_052 0~30.2초, 끝 0.5초 페이드
bgm = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '밝은_052.wav')
out = os.path.join(여기, '..', 'remotion', 'public', 'bgm.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', bgm, '-t', '30.2', '-af', 'afade=t=out:st=29.7:d=0.5', '-ar', '48000', '-ac', '2', out], check=True)
print('소리 만듦:', sorted(os.listdir(밖)), '+ bgm.wav')
