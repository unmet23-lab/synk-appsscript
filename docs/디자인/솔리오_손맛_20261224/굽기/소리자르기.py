# 받은 후보에서 고른 자리만 잘라 소리 한 파일과 자리표로 묶는다
#   python -X utf8 소리자르기.py <받은 폴더>   → ../소리/종이와우편함.flac, ../소리/자리.json
# 이름을 가리고 들려 본 결과가 가장 좋은 판에서 골랐다(README 「소리」). 시작점(at)은 부딪는 순간이다
import sys, os, json, subprocess, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '소리'); RAW = sys.argv[1]; SR = 48000
# 이름: [(파일, 처음ms, 끝ms, 부딪는 때ms, 들어가는 ms, 나가는 ms)…]
CUT = {   # 낱낱이 좋은 짧은 조각만 이으면 나무 조각이 구르는 소리로 들린다. 종이는 스치는 결이 있는 긴 조각을 쓴다
    'pick': [('pick_2', 122, 404, 122, 6, 70), ('pick_3', 96, 330, 96, 10, 90), ('pick_4', 140, 400, 140, 14, 80)],
    'fold': [('fold_4', 150, 305, 240, 30, 40), ('fold_3', 215, 350, 278, 30, 50), ('pick_1', 225, 374, 300, 40, 40)],
    'felt': [('pat_5', 94, 290, 112, 8, 100)],
    'toss': [('toss_1', 142, 372, 150, 36, 100), ('toss_3', 236, 388, 240, 16, 70)],
    'slot': [('slot_1', 205, 400, 332, 50, 40), ('slot_3', 300, 465, 410, 50, 40), ('slot_2', 100, 296, 205, 40, 40)],
    'box': [('box_5', 2, 152, 24, 2, 35), ('box_1', 10, 195, 20, 3, 70)],
    'drop': [('drop_0', 214, 350, 224, 4, 60), ('drop_4', 309, 475, 317, 2, 80)],
    'lid': [('lid_4', 44, 134, 62, 5, 35)],
    'flag': [('flag_1', 46, 235, 54, 6, 70), ('flag_5', 92, 265, 106, 10, 70)],
    'note': [('note_2', 0, 1000, 0, 0, 420)],
    'pat': [('pat_3', 38, 255, 90, 22, 90), ('pat_4', 36, 200, 100, 14, 60)],
    'press': [('press_3', 30, 122, 41, 6, 45), ('press_3', 184, 264, 198, 6, 35), ('press_3', 504, 588, 515, 6, 40)],
}
load = lambda n: np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RAW}/{n}.mp3', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)
S = lambda ms: int(round(ms * SR / 1000))
def rms(x, w):   # 창 w의 세기. 길게 겹쳐 셈하지 않고 쌓은 합의 차로 구한다
    c = np.concatenate([[0], np.cumsum(x * x)]); i = np.arange(len(x)); lo, hi = np.maximum(0, i - w // 2), np.minimum(len(x), i + w - w // 2)
    return np.sqrt((c[hi] - c[lo]) / w + 1e-14)
have = {}


def cut(f, a, b, at, i, o):
    x = have.setdefault(f, load(f)); x = x[S(a):S(b)].copy()
    x -= x.mean()
    if i: x[:S(i)] *= np.sin(np.linspace(0, np.pi / 2, S(i))) ** 2
    if o: x[-S(o):] *= np.cos(np.linspace(0, np.pi / 2, S(o))) ** 2
    x *= 10 ** (-19 / 20) / rms(x, S(25)).max()   # 가장 센 25ms를 -19dB로 맞춘다. 크기는 부르는 쪽에서 정한다
    k, top = 0.3, 0.52; big = np.abs(x) > k         # 튀는 알갱이를 부드럽게 눕힌다. 그대로 두면 나무를 두드리는 소리로 들린다
    x[big] = np.sign(x[big]) * (k + (top - k) * np.tanh((np.abs(x[big]) - k) / (top - k)))
    return x


def rub():   # 손에 들린 종이의 스침: 크고 작은 결을 고르게 펴서 이어지게
    x = np.concatenate([have.setdefault('air_1', load('air_1')), have.setdefault('air_2', load('air_2'))]); e = rms(x, S(70)); mid = np.median(e)
    x = x / np.maximum(e, mid * 0.5) ** 0.82
    n = S(130); w = np.linspace(0, 1, n); y = x[S(60):S(60) + S(5200)]
    y[:n] = y[:n] * np.sqrt(w) + y[-n:] * np.sqrt(1 - w); y = y[:-n]
    for _ in range(2):   # 튀는 알갱이를 눌러 이어지는 스침만 남긴다
        y *= 10 ** (-25 / 20) / np.sqrt((y * y).mean()); y = np.where(np.abs(y) > 0.12, np.sign(y) * (0.12 + 0.12 * np.tanh((np.abs(y) - 0.12) / 0.12)), y)
    return y


gap, parts, at, pos = np.zeros(S(40)), [np.zeros(S(40))], {}, S(40)
for name, L in CUT.items():
    at[name] = []
    for c in L:
        x = cut(*c); at[name].append([round(pos / SR, 5), round(len(x) / SR, 5), round((c[3] - c[1]) / 1000, 4)])
        parts += [x, gap]; pos += len(x) + len(gap)
x = rub(); at['rub'] = [[round(pos / SR, 5), round(len(x) / SR, 5), 0]]; parts += [x, gap]
y = np.concatenate(parts); os.makedirs(OUT, exist_ok=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'flac', '-compression_level', '12', f'{OUT}/종이와우편함.flac'], input=(np.clip(y, -1, 1) * 32767).astype('<i2').tobytes(), check=True)
json.dump(at, open(f'{OUT}/자리.json', 'w', encoding='utf-8'), separators=(',', ':'))
print('길이 %.2f초, %dKB, 봉우리 %.2f' % (len(y) / SR, os.path.getsize(f'{OUT}/종이와우편함.flac') // 1024, np.abs(y).max()))
