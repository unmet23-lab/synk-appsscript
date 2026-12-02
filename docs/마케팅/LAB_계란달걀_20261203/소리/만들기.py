# LAB 영어 E60 「계란 · 달걀」 소리 — 갸우뚱 · 달걀 깨는 「톡」 · 놀람 「뾰잉」 · 알았다 반짝 · 까몽 날갯짓 · 끝 줄 퐁을 모두 직접 만든다(남의 음원 없음).
# 바탕 소리는 만들지 않는다(11-27 결정 「바탕 소리는 실제 녹음만」). 프라이팬 지글 소리도 합성 잡음이라 넣지 않는다(올리기 전 검사 ㉔).
# 날갯짓은 0.2초 안에 사그라지는 짧은 바람 둘이다 — 고르게 쉬익거리는 잡음 칸을 만들지 않는다.
# 음악은 보유곡 「밝은_052」 0초부터 편 길이까지(빈 마디 없는 0~29초 안 — 지난 영어 편 E55 Toddler-Kids · E54 Joyful-Happy-Upbeat · E53 시티팝_147 · E52 키즈파티와 다른 곡).
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_계란달걀_20261203/소리/만들기.py
import os
import re
import subprocess

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 48000
여기 = os.path.dirname(os.path.abspath(__file__))
밖 = os.path.join(여기, '..', 'remotion', 'public', 'sfx')
os.makedirs(밖, exist_ok=True)
뿌리 = os.path.abspath(os.path.join(여기, '..', '..', '..', '..'))
rng = np.random.default_rng(1203)
# 편 길이는 remotion data.ts의 FILM에서 읽는다
FILM = float(re.search(r'export const FILM = ([0-9.]+)', open(os.path.join(여기, '..', 'remotion', 'src', 'e60', 'data.ts'), encoding='utf-8').read()).group(1))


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


# 갸우뚱 — 올라가는 짧은 물음 소리
tt = 판(0.45)
쓰기('huh.wav', np.sin(2 * np.pi * (330 + 420 * tt ** 1.5) * tt) * 감쇠(tt, 0.01, 0.16), 0.45)

# 달걀 깨는 「톡」 — 팬 가장자리에 톡 하고 껍질이 갈라지는 짧은 소리(0.1초 안에 사그라짐)
tt = 판(0.25)
tick = 띠(rng.standard_normal(len(tt)), 1800, 5200) * 감쇠(tt, 0.0005, 0.008)
knock = np.sin(2 * np.pi * 520 * tt) * 감쇠(tt, 0.001, 0.03)
쓰기('crack.wav', tick * 1.3 + knock * 0.6, 0.55)

# 놀람 「뾰잉」 — 위로 튀는 짧은 소리
tt = 판(0.5)
쓰기('boing.wav', np.sin(2 * np.pi * (260 + 700 * tt) * tt) * 감쇠(tt, 0.004, 0.18) * (1 + 0.25 * np.sin(2 * np.pi * 18 * tt)), 0.5)

# 알았다 반짝 — 높은 세 음이 천천히
tt = 판(1.2)
x = np.zeros_like(tt)
for a, fq in ((0.0, 1047), (0.16, 1319), (0.32, 1568)):
    s = tt - a
    m = s >= 0
    x[m] += np.sin(2 * np.pi * fq * s[m]) * 감쇠(s[m], 0.004, 0.32)
쓰기('sparkle.wav', x, 0.38)

# 까몽 날갯짓 — 0.2초 안에 사그라지는 짧은 바람 둘(0.18초 간격)
tt = 판(0.5)
x = np.zeros_like(tt)
for a in (0.0, 0.18):
    s = tt - a
    m = s >= 0
    x[m] += 띠(rng.standard_normal(m.sum()), 300, 1400) * np.minimum(s[m] / 0.02, 1) * np.exp(-s[m] / 0.05)
쓰기('flap.wav', x, 0.4)

# 끝 퐁
tt = 판(0.25)
쓰기('pop.wav', np.sin(2 * np.pi * (500 + 900 * tt) * tt) * 감쇠(tt, 0.003, 0.06), 0.6)

# 음악 — 밝은_052 0초부터 편 길이까지, 앞 0.2초 · 끝 0.5초 페이드
bgm = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '밝은_052.wav')
out = os.path.join(여기, '..', 'remotion', 'public', 'bgm.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', bgm, '-t', str(FILM), '-af', f'afade=t=in:d=0.2,afade=t=out:st={FILM - 0.5}:d=0.5', '-ar', '48000', '-ac', '2', out], check=True)
print('소리 만듦:', sorted(os.listdir(밖)), '+ bgm.wav', FILM, '초')
