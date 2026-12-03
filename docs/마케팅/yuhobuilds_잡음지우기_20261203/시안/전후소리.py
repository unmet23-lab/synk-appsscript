# 화면의 선이 지나가는 순간 넣은 녹음(before) → 도구가 낸 목소리(voice)로 같은 자리에서 넘어가는 소리 조각 둘을 만든다(12-03 Y103).
# 두 파일은 같은 녹음의 같은 시각이라(6.4초 · 48kHz) 자르는 자리만 정하고 30ms로 겹쳐 잇는다. 소리를 고치거나 꾸미지 않는다.
#   hook.wav  : 0 ~ 0.65초 넣은 녹음 → 0.65 ~ 4.15초 도구가 낸 소리(「오늘은 동네 카페에 왔어요」 · 「여보세요? 어, 김 부장!」), 끝 0.15초 줄임
#   again.wav : 0 ~ 0.8초 넣은 녹음 → 0.8 ~ 1.95초 도구가 낸 소리(내 말까지만 — 옆자리 통화 앞에서 끊음), 끝 0.12초 줄임
import os, subprocess
import numpy as np
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
A = os.path.join(EP, 'remotion', 'public', 'aud')
def load(p):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)
def save(p, x):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'pcm_s16le', p], input=x.astype(np.float32).tobytes(), check=True)
b, v = load(os.path.join(A, 'before.wav')), load(os.path.join(A, 'voice.wav'))
def piece(cut, end, fade):
    n, c, x = int(end * SR), int(cut * SR), int(0.03 * SR)
    w = np.ones(n, np.float32); w[c - x // 2:c + x // 2] = np.linspace(1, 0, x); w[c + x // 2:] = 0
    y = b[:n] * w + v[:n] * (1 - w)
    f = int(fade * SR); y[-f:] *= np.linspace(1, 0, f)
    return y
save(os.path.join(A, 'hook.wav'), piece(0.65, 4.15, 0.15))
save(os.path.join(A, 'again.wav'), piece(0.80, 1.95, 0.12))
print('hook.wav · again.wav')
