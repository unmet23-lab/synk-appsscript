# LAB 영어 E61 「들어가면 연락해」 소리 — 드라마 「두둥」 · 지하철 안내 「띵동」 · 폰 진동 「부르르」는 직접 만들고(남의 음원 없음),
# 반짝 · 띠용 · 휘익 · 덜컹 · 퐁 · 톡 · 알아챔은 M73 「택시」 편이 만든 효과음(공용 작업본 같은 자리, git 밖)을 그대로 가져온다.
# 바탕 소리는 만들지 않는다(11-27 결정 「바탕 소리는 실제 녹음만」 — 비 · 지하철 · 길거리 잡음은 합성 잡음이라 넣지 않는다, 올리기 전 검사 ㉔).
# 음악은 보유곡 「따뜻_118」 0초부터 편 길이까지(지난 영어 편 E60 「밝은_052」와 다른 곡), 끝 1.5초 페이드.
# 만들기(저장소 뿌리에서): python -X utf8 docs/마케팅/LAB_들어가면연락해_20261206/소리/만들기.py
import os
import re
import shutil
import subprocess

import numpy as np
from scipy.io import wavfile

SR = 48000
여기 = os.path.dirname(os.path.abspath(__file__))
공개 = os.path.join(여기, '..', 'remotion', 'public')
밖 = os.path.join(공개, 'sfx')
os.makedirs(밖, exist_ok=True)
뿌리 = os.path.abspath(os.path.join(여기, '..', '..', '..', '..'))
공용 = 'C:/Users/q1212/Documents/SYNK-appsscript'
FILM = float(re.search(r'export const FILM = ([0-9.]+)', open(os.path.join(여기, '..', 'remotion', 'src', 'e61', 'data.ts'), encoding='utf-8').read()).group(1))


def 쓰기(이름, x, peak=0.85):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = x / (np.max(np.abs(x)) or 1) * peak
    wavfile.write(os.path.join(밖, 이름), SR, (x * 32767).astype(np.int16))


def 판(sec):
    return np.linspace(0, sec, int(sec * SR), endpoint=False)


def 감쇠(t, a=0.005, d=0.2):
    return np.minimum(t / a, 1) * np.exp(-t / d)


# 드라마 「두둥」 — 낮은 단조 화음 두 번(0.0초 · 0.35초), 끝은 길게 울림
tt = 판(1.6)
화음 = lambda f0: sum(np.sin(2 * np.pi * f * tt) * g for f, g in [(f0, 1.0), (f0 * 1.2, 0.6), (f0 * 1.5, 0.5), (f0 * 2, 0.3)])
첫 = 화음(110) * 감쇠(tt, 0.004, 0.25)
둘 = np.zeros_like(tt)
k = int(0.35 * SR)
둘[k:] = (화음(98)[: len(tt) - k]) * 감쇠(tt[: len(tt) - k], 0.004, 0.6)
쓰기('drama.wav', 첫 + 둘 * 1.1, 0.7)

# 지하철 안내 「띵동」 — 맑은 두 음(위 → 아래)
tt = 판(1.1)
띵 = np.sin(2 * np.pi * 1047 * tt) * 감쇠(tt, 0.003, 0.35)
동 = np.zeros_like(tt)
k = int(0.32 * SR)
동[k:] = np.sin(2 * np.pi * 831 * tt[: len(tt) - k]) * 감쇠(tt[: len(tt) - k], 0.003, 0.45)
쓰기('chime.wav', (띵 + 동) * (1 + 0.3 * np.sin(2 * np.pi * 2 * tt)), 0.5)

# 폰 진동 「부르르」 — 0.25초 진동 셋(170Hz 낮은 울림, 사이 0.1초 쉼)
tt = 판(1.05)
진 = np.sign(np.sin(2 * np.pi * 170 * tt)) * 0.4 + np.sin(2 * np.pi * 170 * tt) * 0.6
창 = np.zeros_like(tt)
for s in (0.0, 0.35, 0.7):
    a, b = int(s * SR), int((s + 0.25) * SR)
    n = b - a
    창[a:b] = np.minimum(np.linspace(0, 1, n) * 20, 1) * np.minimum(np.linspace(1, 0, n) * 20, 1)
쓰기('buzz.wav', 진 * 창, 0.55)

# 택시 편에서 가져오는 효과음
for 이름 in ['sparkle.wav', 'boing.wav', 'whoosh.wav', 'thunk.wav', 'plop.wav', 'pop.wav', 'sting.wav']:
    src = os.path.join(공용, 'docs', '마케팅', 'LAB_택시_mn_20261205', 'remotion', 'public', 'sfx', 이름)
    shutil.copyfile(src, os.path.join(밖, 이름))

# 음악 — 따뜻_118 0초부터 편 길이까지, 끝 1.5초 페이드
곡 = os.path.join(뿌리, 'docs', '홍보물', 'BGM', '따뜻_118.wav')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', 곡, '-t', f'{FILM:.2f}', '-af', f'afade=t=out:st={FILM - 1.5:.2f}:d=1.5', '-ar', str(SR), '-ac', '2', os.path.join(공개, 'bgm.wav')], check=True)
print('소리 만듦 · 편', FILM, '초')
