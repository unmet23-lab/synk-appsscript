# LAB 영어 E54 소리 — 꾸벅 퐁 · 입국 줄 박수 · 단계 오름 세 음 · 조용한 교정 「톡」 · 감동 반짝 · 폴짝 · 끝 퐁을 모두 직접 만든다(남의 음원 없음).
# 바탕 소리는 만들지 않는다(11-27 결정 「바탕 소리는 실제 녹음만」 — 공항 · 포장마차 · 카페 바탕은 음악과 효과음만).
# 박수는 고른 잡음이 아니라 손뼉 하나하나(짧은 터짐)를 흩어 놓은 효과음이고 2초 안에 사그라진다.
# 음악은 보유곡 「01_Joyful-Happy-Upbeat」 0~29.7초(빈 마디 없음 · 31초까지 1초마다 −10.7~−12dB — 지난 영어 편 E53 시티팝_147 · 키읔 퀴즈120_키즈파티와 다른 곡).
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_잘하시네요_20261130/소리/만들기.py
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
rng = np.random.default_rng(1130)
FILM = 30.0  # 12-01 편 길이(remotion data.ts FILM)와 같게 — 27초에서 자르면 끝 3초에 음악이 꺼진다(음악층)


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


# 꾸벅 — 작은 퐁(인사)
tt = 판(0.3)
쓰기('bow.wav', np.sin(2 * np.pi * (420 + 500 * tt) * tt) * 감쇠(tt, 0.004, 0.07), 0.55)

# 박수 — 입국 줄 여럿이 치는 손뼉(2.2초, 처음 0.15초에 커지고 1.2초부터 잦아듦). 손뼉 하나는 1~4kHz 짧은 터짐 12ms
tt = 판(2.2)
x = np.zeros((len(tt), 2))
n = 0
for t0 in np.sort(rng.uniform(0.02, 2.0, 95)):
    L = int(0.03 * SR)
    i = int(t0 * SR)
    if i + L >= len(tt):
        continue
    s = np.arange(L) / SR
    burst = 띠(rng.standard_normal(L), rng.uniform(900, 1400), rng.uniform(3000, 4500)) * 감쇠(s, 0.0008, rng.uniform(0.008, 0.014))
    g = min(1, t0 / 0.15) * (1 if t0 < 1.2 else max(0, 1 - (t0 - 1.2) / 0.8)) * rng.uniform(0.5, 1)
    pan = rng.uniform(0.25, 0.75)
    x[i:i + L, 0] += burst * g * (1 - pan) * 2
    x[i:i + L, 1] += burst * g * pan * 2
    n += 1
쓰기('applause.wav', x, 0.7)

# 단계 오름 — 올라가는 세 음(알약이 뜰 때)
tt = 판(0.8)
x = np.zeros_like(tt)
for i, fq in enumerate([523, 659, 784]):
    s = tt - i * 0.09
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.003, 0.22)
쓰기('level.wav', x, 0.55)

# 조용한 교정 — 낮은 「톡」 하나(박수가 없다는 것을 들리게)
tt = 판(0.35)
쓰기('tok.wav', np.sin(2 * np.pi * 180 * tt) * 감쇠(tt, 0.002, 0.05) + 0.3 * 띠(rng.standard_normal(len(tt)), 1500, 3000) * 감쇠(tt, 0.001, 0.01), 0.5)

# 감동 반짝 — 높은 두 음이 천천히
tt = 판(1.2)
x = np.zeros_like(tt)
for a, fq in ((0.0, 1047), (0.18, 1319), (0.36, 1568)):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.004, 0.35)
쓰기('sparkle.wav', x, 0.4)

# 폴짝 — 튀어 오름 둘
tt = 판(0.7)
x = np.zeros_like(tt)
for a in (0.0, 0.32):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * (300 + 600 * s[m]) * s[m]) * 감쇠(s[m], 0.003, 0.08)
쓰기('hops.wav', x, 0.55)

# 끝 퐁
tt = 판(0.25)
쓰기('pop.wav', np.sin(2 * np.pi * (500 + 900 * tt) * tt) * 감쇠(tt, 0.003, 0.06), 0.6)

# 음악 — 01_Joyful-Happy-Upbeat 0초부터 편 길이까지, 끝 0.5초 페이드
bgm = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '01_Joyful-Happy-Upbeat_alex-morgan.mp3')
out = os.path.join(여기, '..', 'remotion', 'public', 'bgm.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', bgm, '-t', str(FILM), '-af', f'afade=t=in:d=0.2,afade=t=out:st={FILM - 0.5}:d=0.5', '-ar', '48000', '-ac', '2', out], check=True)
print('소리 만듦:', sorted(os.listdir(밖)), '+ bgm.wav')
