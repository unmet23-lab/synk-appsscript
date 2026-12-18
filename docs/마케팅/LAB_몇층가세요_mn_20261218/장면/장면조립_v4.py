"""장면 v4 조립(할머니 손바닥 한 방): 넓게 비토 「몇 층 가세요~?」 → 할머니가 씩 웃으며 손을 듦
→ 가깝게 할머니 「다 가자~!」와 손바닥이 단추판을 쓸어내리며 줄마다 불이 켜짐(띵 여덟 번이 오르는 음계)
→ 손이 빠지고 1~15가 다 켜진 판 → 단추판 자리에서 본 굳은 두 승객, 음악 뚝, 다음 층 도착 띵에 눈이 천장으로.
인자: 편 폴더, 출력 mp4, 설정 json
설정: {"A": {"file": "받음/u1_a", "ss": 0, "len": 1.6}, "B": {...}, "C": {...},
       "vito_at": 0.15, "grandma_at": 1.55, "dings": [절대초…], "bgm_from": 절대초, "arrive_at": 절대초}
"""
import sys, json, subprocess, numpy as np

E, out, cfg_path = sys.argv[1:4]
cfg = json.load(open(cfg_path, encoding='utf-8'))
A, B, C = cfg['A'], cfg['B'], cfg['C']
SR = 48000
DUR = A['len'] + B['len'] + C['len']
CUT_C = A['len'] + B['len']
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

# 엘리베이터 바탕 소리(장면 v2 · v3와 같은 웅웅거림), 처음부터 끝까지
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

put(mix, load(f'{E}/remotion/public/vo/s9.wav'), cfg['vito_at'], 1.0)       # 비토 「몇 층 가세요~?」
put(mix, load(f'{E}/remotion/public/vo/s10.wav'), cfg['grandma_at'], 1.0)   # 할머니 「다 가자~!」

# 줄마다 켜지는 단추띵: 장면 v1의 가단조 5음계 일곱 음 + 맨 위 음을 한 옥타브 올린 여덟째 음
dings = [load(f'{E}/장면/소리/단추띵_{i}.wav') for i in range(1, 8)]
top = dings[-1]
dings.append(top[::2].copy())
for i, t in enumerate(cfg['dings']):
    put(mix, dings[min(i, 7)] * 0.8, t, 0.75)

# 배경음: 손바닥이 쓸기 시작하는 박에서 터졌다가 굳은 얼굴로 끊기는 순간 뚝 멎는다
b0 = cfg['bgm_from']
bgm = load(BGM, BGM_START, CUT_C - b0)
f = int(0.03 * SR)
bgm[-f:] *= np.linspace(1, 0, f)[:, None]
put(mix, bgm, b0, 0.42)

put(mix, load(f'{E}/장면/소리/도착띵.wav'), cfg['arrive_at'], 0.8)          # 다음 층 도착 띵 — 층마다 선다

peak = np.abs(mix).max()
if peak > 0.89:
    mix *= 0.89 / peak
wav = out.replace('.mp4', '.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', wav],
               input=mix.tobytes(), check=True)
parts, ins = [], []
for i, s in enumerate((A, B, C)):
    ins += ['-i', f'{E}/영상칸/{s["file"]}.mp4']
    parts.append(f'[{i}:v]trim={s["ss"]}:{s["ss"] + s["len"]},setpts=PTS-STARTPTS,'
                 f'scale=1080:1920:flags=lanczos:out_color_matrix=bt709,setsar=1,fps=24[v{i}]')
vf = ';'.join(parts) + ';[v0][v1][v2]concat=n=3:v=1:a=0[v]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-i', wav,
                '-filter_complex', vf, '-map', '[v]', '-map', '3:a', '-t', str(DUR),
                '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
                '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
                '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out], check=True)
print('ok', out, f'길이 {DUR:.2f}초 · 셋째 컷 {CUT_C:.2f}초부터')
