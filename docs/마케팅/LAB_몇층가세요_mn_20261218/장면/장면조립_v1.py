"""장면 v1 조립: 불 얹은 5칸 영상 앞 N초 + 키즈파티 배경음(마디 첫 박에서 시작) + 불 켜지는 순간마다 단추띵.
인자: 편 폴더, 출력 mp4, 길이(초)
"""
import sys, json, subprocess, numpy as np

E, out, dur = sys.argv[1], sys.argv[2], float(sys.argv[3])
SR = 48000
BGM = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/홍보물/BGM/퀴즈120_키즈파티_c10ef6f1.wav'
BGM_START = 37.237  # 마디 첫 박(0.272 + 2박 + 마디 18개)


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


n = int(dur * SR)
mix = np.zeros((n, 2), np.float32)
bgm = load(BGM, BGM_START, dur)[:n]
fade = int(0.25 * SR)
bgm[-fade:] *= np.linspace(1, 0, fade)[:, None]
mix[:len(bgm)] += bgm * 0.42

table = json.load(open(f'{E}/영상칸/합성/s5_e_켜짐표.json', encoding='utf-8'))
times = sorted(int(f) / 24.0 for f in table.values())
for k, t in enumerate(times):
    d = load(f'{E}/장면/소리/단추띵_{k + 1}.wav') * 0.85
    s = int(t * SR)
    e = min(n, s + len(d))
    mix[s:e] += d[:e - s]
print('띵 시각', [round(t, 3) for t in times])

peak = np.abs(mix).max()
if peak > 0.89:
    mix *= 0.89 / peak
wav = out.replace('.mp4', '.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', wav],
               input=mix.tobytes(), check=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{E}/영상칸/합성/s5_e_불.mp4', '-i', wav,
                '-t', str(dur), '-vf', 'scale=1080:1920:flags=lanczos,setsar=1',
                '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
                '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', out], check=True)
print('ok', out)
