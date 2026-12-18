"""장면 v2 조립: 7칸(가림 → 비켜섬 → 다 켜진 단추판, 이안 굳음, 비토 「삐빅! 다 눌렀어요!」) + 8칸(텅 빈 복도, 이안 축 처짐).
소리: 0~1.04초 키즈파티 곡과 가려진 단추띵(8분음표) → 1.04초 음악 뚝 → 1.95초 비토 목소리 → 3.6초 컷과 함께 도착 띵.
인자: 편 폴더, 출력 mp4
"""
import sys, subprocess, numpy as np

E, out = sys.argv[1], sys.argv[2]
SR = 48000
A_LEN, B_SS, B_LEN = 2.1, 0.0, 3.9
DUR = A_LEN + B_LEN
STOP = 1.04
VOICE_AT = 2.12  # 대사는 넓은 8칸 안에서 시작해 끝난다(12-18 첫 컷 검사 #10)
DING_AT = 3.62  # 8칸 문이 열리기 시작하는 1.5초(전체 3.6초)
B_FILE = 's8_d'
BGM = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/홍보물/BGM/퀴즈120_키즈파티_c10ef6f1.wav'
BGM_START = 37.237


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
    s = int(t * SR)
    e = min(len(mix), s + len(clip))
    mix[s:e] += clip[:e - s] * g


n = int(DUR * SR)
mix = np.zeros((n, 2), np.float32)
bgm = load(BGM, BGM_START, STOP)
f = int(0.012 * SR)
bgm[-f:] *= np.linspace(1, 0, f)[:, None]  # 뚝 끊김(딸깍 소리만 막는 12ms)
put(mix, bgm, 0, 0.42)
# 가려진 손은 누름이 안 보여 띵을 뺀다(12-18 첫 컷 검사 편별 #20)
put(mix, load(f'{E}/remotion/public/vo/s7.wav'), VOICE_AT, 1.0)
put(mix, load(f'{E}/장면/소리/도착띵.wav'), DING_AT, 0.8)

# 바탕 소리(12-18 첫 컷 검사 #36: 음악이 끊긴 뒤와 끝에 소리가 비었다)
# 엘리베이터 웅웅거림: 낮게 거른 갈색 잡음 + 아주 옅은 110Hz 울림, 처음부터 끝까지
rng = np.random.default_rng(1222)
br = np.cumsum(rng.standard_normal(n)).astype(np.float32)
br -= np.convolve(br, np.ones(4801) / 4801, mode='same')  # 느린 표류 제거
k = np.exp(-np.arange(0, 400) / 60.0); k /= k.sum()
br = np.convolve(br, k, mode='same')
br /= (np.sqrt((br ** 2).mean()) + 1e-9)
tt = np.arange(n) / SR
hum = 0.35 * np.sin(2 * np.pi * 110 * tt) + 0.15 * np.sin(2 * np.pi * 220 * tt)
room = (br * 0.012 + hum * 0.006).astype(np.float32)
mix += np.stack([room, room], 1)
SFX = f'{E}/remotion/public/sfx'
put(mix, load(f'{SFX}/whoosh.wav'), 1.08, 0.28)   # 비토가 돌아서며 내려섬
put(mix, load(f'{SFX}/tok.wav'), 1.62, 0.32)      # 바닥에 톡 내려앉음
put(mix, load(f'{SFX}/slide.wav'), DING_AT + 0.08, 0.3)  # 문이 미끄러져 열림
for t in (4.3, 4.55, 4.8, 5.05):                 # 비토가 문간으로 걷는 발소리
    put(mix, load(f'{SFX}/tok.wav'), t, 0.18)

peak = np.abs(mix).max()
if peak > 0.89:
    mix *= 0.89 / peak
wav = out.replace('.mp4', '.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', wav],
               input=mix.tobytes(), check=True)
vf = (f'[0:v]trim=0:{A_LEN},setpts=PTS-STARTPTS[a];'
      f'[1:v]trim={B_SS}:{B_SS + B_LEN},setpts=PTS-STARTPTS[b];'
      '[a][b]concat=n=2:v=1:a=0,scale=1080:1920:flags=lanczos:out_color_matrix=bt709,setsar=1,fps=24[v]')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{E}/영상칸/합성/s7_a_문단추.mp4', '-i', f'{E}/영상칸/합성/{B_FILE}_문단추.mp4', '-i', wav,
                '-filter_complex', vf, '-map', '[v]', '-map', '2:a', '-t', str(DUR),
                '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
                '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out], check=True)
print('ok', out)
