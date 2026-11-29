# LAB 영어 E53 소리 — 지하 승강장 바탕 · 계단 통통 · 문 닫힘 알림 · 문 미닫이 · 떠나는 열차 · 찜질방 바탕 · 코골이 · 알람 · 반전 · 퐁을 모두 직접 만든다(남의 음원 없음).
# 서울 지하철의 실제 알림 가락은 쓰지 않는다 — 두 음짜리 일반 알림이다.
# 음악은 보유곡 「시티팝_147」 27~53.4초(곡 안 빈 마디 26.25~27초 뒤 — 지난 영어 편 E52 「ㅋㅋㅋ」 밝은_052와 다른 곡).
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_막차첫차_20261127/소리/만들기.py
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
rng = np.random.default_rng(1202)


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


# 지하 승강장 바탕 — 낮은 환풍 웅웅 + 먼 울림(10초, 칸 1~4 · 7~9에서 되풀이)
t = 판(10)
x = 0.3 * np.sin(2 * np.pi * 50 * t) + 낮게(rng.standard_normal(len(t)), 500) * 0.8
pass  # 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 바탕은 만들지 않는다

# 찜질방 바탕 — 따뜻한 낮은 웅성임(먼 목소리처럼 걸러 낸 잡음) + 옅은 온풍
t = 판(5)
x = 띠(rng.standard_normal(len(t)), 180, 700) * (0.7 + 0.3 * np.sin(2 * np.pi * 0.4 * t)) + 낮게(rng.standard_normal(len(t)), 300) * 0.5
pass  # 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 바탕은 만들지 않는다

# 계단 통통 — 작게 셋
tt = 판(0.6)
x = np.zeros_like(tt)
for a in (0.0, 0.2, 0.4):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * (260 - 100 * s[m]) * s[m]) * 감쇠(s[m], 0.003, 0.06)
쓰기('hops.wav', x, 0.6)

# 문 닫힘 알림 — 두 음(일반 알림, 실제 노선 가락 아님)
tt = 판(0.9)
x = np.zeros_like(tt)
for a, fq in ((0.0, 880), (0.3, 659)):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.004, 0.25)
쓰기('chime.wav', x, 0.6)

# 문 미닫이 — 바람 빠지는 소리 + 탁
tt = 판(0.9)
hiss = 띠(rng.standard_normal(len(tt)), 1500, 7000) * np.exp(-tt * 3) * (tt < 0.7)
thud = np.zeros_like(tt)
m = tt >= 0.7
thud[m] = np.sin(2 * np.pi * 90 * (tt[m] - 0.7)) * 감쇠(tt[m] - 0.7, 0.002, 0.05)
쓰기('door.wav', hiss + 2 * thud, 0.7)

# 떠나는 열차 — 낮은 울림이 커졌다가 멀어짐(2.4초)
tt = 판(2.4)
env = np.sin(np.pi * tt / 2.4) ** 0.8
rumble = 낮게(rng.standard_normal(len(tt)), 250) * 2 + 띠(rng.standard_normal(len(tt)), 800, 2500) * 0.4
clack = np.zeros_like(tt)
for a in np.arange(0.1, 2.3, 0.22):
    s = tt - a
    mm = s >= 0
    clack[mm] += 띠(rng.standard_normal(mm.sum()), 400, 1500) * 감쇠(s[mm], 0.002, 0.03)
쓰기('train.wav', (rumble + clack) * env, 0.8)

# 달리는 열차 안 — 고른 낮은 울림과 덜컹(8초, 이어 붙여도 끊기지 않게 앞뒤를 맞춤)
tt = 판(8)
ride = 낮게(rng.standard_normal(len(tt)), 180) * 2 + 띠(rng.standard_normal(len(tt)), 600, 1800) * 0.25
clk = np.zeros_like(tt)
for a in np.arange(0.3, 7.7, 0.9):
    for d in (0.0, 0.11):
        s = tt - a - d
        mm = s >= 0
        clk[mm] += 띠(rng.standard_normal(mm.sum()), 300, 1200) * 감쇠(s[mm], 0.002, 0.04)
fade = np.minimum(1, np.minimum(tt / 0.05, (8 - tt) / 0.05))
pass  # 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 바탕은 만들지 않는다

# 코골이 — 낮게 두 번
tt = 판(1.8)
x = np.zeros_like(tt)
for a in (0.0, 0.9):
    s = tt - a
    m = (s >= 0) & (s < 0.6)
    x[m] += 띠(rng.standard_normal(m.sum()), 80, 400) * np.sin(np.pi * s[m] / 0.6)
쓰기('snore.wav', x, 0.5)

# 알람 — 삑삑삑
tt = 판(0.9)
x = np.zeros_like(tt)
for a in (0.0, 0.25, 0.5):
    s = tt - a
    m = (s >= 0) & (s < 0.15)
    x[m] += np.sign(np.sin(2 * np.pi * 2000 * s[m])) * 0.5
쓰기('alarm.wav', 띠(x, 1200, 5000), 0.5)

# 반전 — 올라가는 세 음
tt = 판(0.8)
x = np.zeros_like(tt)
for i, fq in enumerate([392, 523, 659]):
    s = tt - i * 0.12
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.004, 0.3)
쓰기('sting.wav', x, 0.65)

# 퐁
tt = 판(0.25)
쓰기('pop.wav', np.sin(2 * np.pi * (500 + 900 * tt) * tt) * 감쇠(tt, 0.003, 0.06), 0.6)

# 음악 — 시티팝_147 27초부터 26.5초, 끝 0.5초 페이드
bgm = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '시티팝_147.wav')
out = os.path.join(여기, '..', 'remotion', 'public', 'bgm.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', '27', '-i', bgm, '-t', '28.0', '-af', 'afade=t=in:d=0.3,afade=t=out:st=27.5:d=0.5', '-ar', '48000', '-ac', '2', out], check=True)
print('소리 만듦:', sorted(os.listdir(밖)), '+ bgm.wav')
