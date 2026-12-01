# LAB 영어 E55 「방 · 빵 · 팡」 소리 — 열쇠 내밀기 「톡」 · 갸우뚱 · 세게 부는 입김 · 풍선 「펑」 · 빵 쏟아짐 · 행복 반짝 · 끝 줄 퐁을 모두 직접 만든다(남의 음원 없음).
# 바탕 소리는 만들지 않는다(11-27 결정 「바탕 소리는 실제 녹음만」 — 눈 오는 골목 바탕은 음악과 효과음만).
# 풍선 「펑」은 짧은 터짐 하나(0.25초 안에 사그라짐)와 낮은 울림이다 — 고르게 쉬익거리는 잡음 칸을 만들지 않는다(올리기 전 검사 ㉔).
# 입김은 0.35초 안에 사그라지는 짧은 바람 하나다.
# 음악은 보유곡 「05_Toddler-Kids」 0초부터 편 길이까지(빈 마디 없는 0~53초 안 — 지난 영어 편 E54 Joyful-Happy-Upbeat · E53 시티팝_147 · E52 키즈파티와 다른 곡).
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_방빵팡_20261201/소리/만들기.py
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
rng = np.random.default_rng(1201)
FILM = 26.0  # 편 길이(remotion data.ts FILM)와 같게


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


def 감쇠(t, a=0.005, d=0.2):
    return np.minimum(t / a, 1) * np.exp(-t / d)


# 열쇠를 창턱에 내려놓는 「톡」(펠트라 쇳소리 없이 나무에 닿는 소리)
tt = 판(0.3)
쓰기('tok.wav', np.sin(2 * np.pi * 220 * tt) * 감쇠(tt, 0.002, 0.05) + 0.25 * 띠(rng.standard_normal(len(tt)), 1200, 2600) * 감쇠(tt, 0.001, 0.012), 0.5)

# 갸우뚱 — 올라가는 짧은 물음 소리
tt = 판(0.45)
쓰기('huh.wav', np.sin(2 * np.pi * (330 + 420 * tt ** 1.5) * tt) * 감쇠(tt, 0.01, 0.16), 0.45)

# 세게 부는 입김 — 0.35초 짧은 바람(가운데가 높은 띠 · 빨리 사그라짐)
tt = 판(0.4)
x = 띠(rng.standard_normal(len(tt)), 500, 2200) * np.minimum(tt / 0.04, 1) * np.exp(-tt / 0.12)
쓰기('puff.wav', x, 0.5)

# 풍선 「펑」 — 짧은 터짐 하나 + 낮은 울림(0.25초 안에 사그라짐)
tt = 판(0.45)
crack = 띠(rng.standard_normal(len(tt)), 700, 6000) * 감쇠(tt, 0.0005, 0.025)
thump = np.sin(2 * np.pi * (110 - 60 * tt) * tt) * 감쇠(tt, 0.002, 0.09)
쓰기('pang.wav', crack * 1.2 + thump * 0.9, 0.9)

# 빵 쏟아짐 — 말랑한 「퐁」 열두 개가 1.3초에 걸쳐(높이 · 자리가 조금씩 다름)
tt = 판(1.6)
x = np.zeros((len(tt), 2))
for t0 in np.sort(rng.uniform(0.0, 1.3, 12)):
    i = int(t0 * SR)
    L = int(0.12 * SR)
    if i + L >= len(tt):
        continue
    s = np.arange(L) / SR
    f0 = rng.uniform(160, 300)
    b = np.sin(2 * np.pi * (f0 + 120 * s) * s) * 감쇠(s, 0.002, 0.035)
    pan = rng.uniform(0.3, 0.7)
    x[i:i + L, 0] += b * (1 - pan) * 2
    x[i:i + L, 1] += b * pan * 2
쓰기('tumble.wav', x, 0.6)

# 행복 반짝 — 높은 세 음이 천천히
tt = 판(1.2)
x = np.zeros_like(tt)
for a, fq in ((0.0, 1047), (0.16, 1319), (0.32, 1568)):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.004, 0.32)
쓰기('sparkle.wav', x, 0.38)

# 맞음 「딩」 — 두 음 오름(초록 ✓가 뜰 때)
tt = 판(0.6)
x = np.zeros_like(tt)
for a, fq in ((0.0, 784), (0.1, 1175)):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.003, 0.2)
쓰기('ding.wav', x, 0.45)

# 끝 퐁
tt = 판(0.25)
쓰기('pop.wav', np.sin(2 * np.pi * (500 + 900 * tt) * tt) * 감쇠(tt, 0.003, 0.06), 0.6)

# 음악 — 05_Toddler-Kids 0초부터 편 길이까지, 끝 0.5초 페이드
bgm = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '05_Toddler-Kids_alex-morgan.mp3')
out = os.path.join(여기, '..', 'remotion', 'public', 'bgm.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', bgm, '-t', str(FILM), '-af', f'afade=t=in:d=0.2,afade=t=out:st={FILM - 0.5}:d=0.5', '-ar', '48000', '-ac', '2', out], check=True)
print('소리 만듦:', sorted(os.listdir(밖)), '+ bgm.wav')
