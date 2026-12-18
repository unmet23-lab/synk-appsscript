"""장면 v3 조립: 9칸(띵, 문이 열리고 장바구니 든 할머니, 비토가 꾸벅 「몇 층 가세요~?」, 할머니가 다 켜진 단추판을 보고 씩 웃음)
+ 10칸(넓게, 할머니 「다 가자~!」, 배경음이 다시 터지고 이안 · 하린까지 모두 들썩, 문이 닫힘).
인자: 편 폴더, 출력 mp4, A 판(영상칸 아래 경로, 받음/s9_a), B 판(합성/s10_a_표시창), A 시작초, A 길이, B 시작초, B 길이, 할머니 말 시각(B 안 초), 비토 말 시각(A 안 초)
"""
import sys, subprocess, numpy as np

E, out, A_FILE, B_FILE = sys.argv[1:5]
A_SS, A_LEN, B_SS, B_LEN, G_AT, V_AT = map(float, sys.argv[5:11])
SR = 48000
DUR = A_LEN + B_LEN
BGM = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/홍보물/BGM/퀴즈120_키즈파티_c10ef6f1.wav'
BGM_START = 37.237  # 마디 첫 박


def load(path, ss=None, t=None):
    cmd = ['ffmpeg', '-v', 'error']
    if ss is not None:
        cmd += ['-ss', str(ss)]
    cmd += ['-i', path]
    if t is not None:
        cmd += ['-t', str(t)]
    cmd += ['-ac', '2', '-ar', str(SR), '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def put(mix, clip, t, g):
    s = max(0, int(t * SR))
    e = min(len(mix), s + len(clip))
    if e > s:
        mix[s:e] += clip[:e - s] * g


n = int(DUR * SR)
mix = np.zeros((n, 2), np.float32)

# 엘리베이터 바탕 소리(장면 v2와 같은 웅웅거림), 처음부터 끝까지
rng = np.random.default_rng(1222)
br = np.cumsum(rng.standard_normal(n)).astype(np.float32)
br -= np.convolve(br, np.ones(4801) / 4801, mode='same')
k = np.exp(-np.arange(0, 400) / 60.0); k /= k.sum()
br = np.convolve(br, k, mode='same')
br /= (np.sqrt((br ** 2).mean()) + 1e-9)
tt = np.arange(n) / SR
hum = 0.35 * np.sin(2 * np.pi * 110 * tt) + 0.15 * np.sin(2 * np.pi * 220 * tt)
room = (br * 0.012 + hum * 0.006).astype(np.float32)
mix += np.stack([room, room], 1)

SFX = f'{E}/remotion/public/sfx'
put(mix, load(f'{E}/장면/소리/도착띵.wav'), 0.0, 0.8)           # 도착 띵, 문이 열리기 직전
put(mix, load(f'{SFX}/slide.wav'), max(0.0, 0.2 - A_SS), 0.3)   # 문이 미끄러져 열림(클립 0.2초)
put(mix, load(f'{E}/remotion/public/vo/s9.wav'), V_AT - A_SS, 1.0)   # 비토 「몇 층 가세요~?」
g_at = A_LEN + (G_AT - B_SS)
voice = load(f'{E}/remotion/public/vo/s10.wav')
put(mix, voice, g_at, 1.0)                                       # 할머니 「다 가자~!」
burst = g_at + 0.62                                               # 「자~」를 길게 끄는 순간 배경음이 다시 터짐
bgm = load(BGM, BGM_START, DUR - burst)
f = int(0.25 * SR)
bgm[-f:] *= np.linspace(1, 0, f)[:, None]
put(mix, bgm, burst, 0.5)
put(mix, load(f'{SFX}/slide.wav'), A_LEN + (2.0 - B_SS), 0.22)  # 문이 닫히기 시작(클립 2초)

peak = np.abs(mix).max()
if peak > 0.89:
    mix *= 0.89 / peak
wav = out.replace('.mp4', '.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', wav],
               input=mix.tobytes(), check=True)
vf = (f'[0:v]trim={A_SS}:{A_SS + A_LEN},setpts=PTS-STARTPTS[a];'
      f'[1:v]trim={B_SS}:{B_SS + B_LEN},setpts=PTS-STARTPTS[b];'
      '[a][b]concat=n=2:v=1:a=0,scale=1080:1920:flags=lanczos:out_color_matrix=bt709,setsar=1,fps=24[v]')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{E}/영상칸/{A_FILE}.mp4', '-i', f'{E}/영상칸/{B_FILE}.mp4', '-i', wav,
                '-filter_complex', vf, '-map', '[v]', '-map', '2:a', '-t', str(DUR),
                '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
                '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out], check=True)
print('ok', out, f'할머니 {g_at:.2f}초 · 배경음 {burst:.2f}초 · 길이 {DUR:.2f}초')
