# 「부엌」의 효과음을 원본 녹음에서 다시 만든다.
#   python bake/sound.py            모두 만들고 재어 본다(assets/snd/*.mp3, snd.json, 출처.md)
#   python bake/sound.py chop stir  고른 것만 만든다(장부 두 개는 늘 함께 고쳐 쓴다)
#   python bake/sound.py --점검     만들지 않고 이미 있는 파일만 재어 본다
# 원본은 모두 CC0(저작권을 내려놓은) 실제 녹음이다. .work/snd/src에 없으면 같은 파일을 다시 받아 지문(sha256)을 대 본다.
# 골목 라디오(radio)만 회사 음악 창고(docs/홍보물/BGM)의 노랫말 없는 연주곡이다. 번호 대신 파일 이름을 적는다.
# 필요한 것: ffmpeg, 파이썬(numpy, scipy)
import hashlib, json, os, subprocess, sys, time, urllib.parse, urllib.request
import numpy as np
from scipy import ndimage, signal
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '.work', 'snd', 'src')
OUT = os.path.join(HERE, '..', 'assets', 'snd')
MUSIC = os.path.join(HERE, '..', '..', '..', 'docs', '홍보물', 'BGM')
SR = 48000
dB = lambda v: 20 * np.log10(np.maximum(v, 1e-9))
amp = lambda d: 10 ** (d / 20)


# ───────────── 거르개. 짧은 타격 앞에 울림이 새지 않도록 모두 앞에서 뒤로만 흐르는 것을 쓴다
def biquad(kind, f, g=0.0, q=0.707):
    w, a = 2 * np.pi * f / SR, amp(g / 2)
    c, s = np.cos(w), np.sin(w)
    al = s / (2 * q)
    if kind == 'bell':
        b, d = [1 + al * a, -2 * c, 1 - al * a], [1 + al / a, -2 * c, 1 - al / a]
    elif kind == 'low':
        r = 2 * np.sqrt(a) * al
        b = [a * ((a + 1) - (a - 1) * c + r), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - r)]
        d = [(a + 1) + (a - 1) * c + r, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - r]
    elif kind == 'high':
        r = 2 * np.sqrt(a) * al
        b = [a * ((a + 1) + (a - 1) * c + r), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - r)]
        d = [(a + 1) - (a - 1) * c + r, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - r]
    else:
        raise ValueError(kind)
    return np.array([[*(np.array(b) / d[0]), 1.0, d[1] / d[0], d[2] / d[0]]])


def shape(x, hp=None, lp=None, eq=()):
    if hp:
        x = signal.sosfilt(signal.butter(2, hp, 'hp', fs=SR, output='sos'), x)
    if lp:
        x = signal.sosfilt(signal.butter(2, lp, 'lp', fs=SR, output='sos'), x)
    for e in eq:
        x = signal.sosfilt(biquad(*e), x)
    return x


def denoise(x, noise, amount=1.0, floor=-18):
    """바닥에 깔린 히스를 줄인다. noise는 소리가 없는 자리의 표본. 물소리처럼 일렁이지 않게 시간과 주파수로 고르게 편다"""
    n, h = 1024, 256
    if len(noise) < n * 2:
        noise = np.tile(noise, int(np.ceil(n * 2 / max(1, len(noise)))))
    pad = np.concatenate([np.zeros(n), x, np.zeros(n * 2)])
    _, _, Z = signal.stft(pad, SR, nperseg=n, noverlap=n - h)
    _, _, N = signal.stft(noise, SR, nperseg=n, noverlap=n - h, boundary=None)
    p = (np.abs(N) ** 2).mean(1, keepdims=True) * (1.6 * amount) ** 2
    g = np.sqrt(np.maximum(1 - p / np.maximum(np.abs(Z) ** 2, 1e-16), 0))
    g = signal.convolve2d(g, np.ones((5, 3)) / 15, 'same', 'symm')
    g = np.maximum(g, amp(floor))
    _, y = signal.istft(Z * g, SR, nperseg=n, noverlap=n - h)
    return y[n:n + len(x)]


# ───────────── 크기. 귀에 들리는 무게(ITU-R BS.1770)를 준 뒤 잰다
_K = np.array([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1.0, -1.69065929318241, 0.73248077421585],
               [1.0, -2.0, 1.0, 1.0, -1.99004745483398, 0.99007225036621]])


def ear(x, ms=100):
    """짧은 소리가 얼마나 크게 들리는가: 귀 무게를 준 0.1초 평균의 가장 큰 값(dB)"""
    n = int(SR * ms / 1000)
    y = signal.sosfilt(_K, np.concatenate([x, np.zeros(n)]))
    return float(dB(np.sqrt(np.maximum(signal.oaconvolve(y * y, np.ones(n) / n), 0).max())))


def lufs(x):
    """이어지는 소리의 크기(통합 LUFS, 모노)"""
    y = signal.sosfilt(_K, x) ** 2
    n, h = int(SR * .4), int(SR * .1)
    p = np.array([y[i:i + n].mean() for i in range(0, max(1, len(y) - n), h)]) + 1e-12
    q = -0.691 + 10 * np.log10(p)
    a = p[q > -70]
    b = a[-0.691 + 10 * np.log10(a) > -0.691 + 10 * np.log10(a.mean()) - 10]
    return float(-0.691 + 10 * np.log10(b.mean()))


def soften(x, top=-3.5):
    """가장 큰 값만 1.5ms 앞을 내다보며 눌러 top을 넘지 않게 한다"""
    t = amp(top)
    if np.abs(x).max() <= t:
        return x
    n = int(SR * .0015)
    w = np.hanning(2 * n + 3)[1:-1]
    g = ndimage.minimum_filter1d(np.minimum(1, t / np.maximum(np.abs(x), 1e-9)), 2 * n + 1, mode='nearest')
    return x * ndimage.convolve1d(g, w / w.sum(), mode='nearest')


# ───────────── 원본
def fetch(i):
    """원본을 다시 받는다. 소리 하나의 자리(묶음의 몇 번째 줄인지)는 SOURCES에 적혀 있다"""
    if isinstance(i, str):
        return os.path.join(MUSIC, i)
    s = SOURCES[i]
    f = os.path.join(SRC, s['file'])
    if not os.path.exists(f):
        os.makedirs(SRC, exist_ok=True)
        q = urllib.parse.urlencode(dict(dataset=SET, config='default', split=s['at'][0], offset=s['at'][1], length=1))
        for k in range(6):
            try:
                row = json.load(urllib.request.urlopen('https://datasets-server.huggingface.co/rows?' + q, timeout=120))['rows'][0]['row']
                assert row['freesound_id'] == i and row['license'] == 0, '자리나 라이선스가 다르다'
                b = urllib.request.urlopen(row['audio'][0]['src'], timeout=120).read()
                break
            except OSError as e:
                if k == 5:
                    raise
                print('다시 받는다', i, e)
                time.sleep(4 * (k + 1))
        open(f, 'wb').write(b)
    h = hashlib.sha256(open(f, 'rb').read()).hexdigest()
    if h != s['sha256']:
        raise SystemExit(f'{i}: 원본이 처음 받은 것과 다르다. {f}를 지우고 다시 돌린다')
    return f


_open = {}


def load(i, ch='mix'):
    if (i, ch) in _open:
        return _open[i, ch]
    f = fetch(i)
    n = int(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', f], capture_output=True, text=True, check=True).stdout.strip().split(',')[0])
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-map', '0:a:0', '-f', 'f32le', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, n).astype(np.float64)
    x = x[:, 0] if n == 1 or ch == 'L' else (x[:, 1] if ch == 'R' else x[:, :2].mean(1))
    _open[i, ch] = x
    return x


# ───────────── 한 번짜리
def piece(id, t, ch='mix', hp=70, lp=None, eq=(), den=None, noise=None, rate=1.0, g=0.0, fi=1.0, fo=30.0, bend=None):
    """녹음 하나에서 한 조각. t=(시작, 끝)초. den은 히스를 줄이는 세기, noise는 히스만 있는 자리(시작, 끝)
    fi와 fo는 앞뒤로 스며들고 사라지는 길이(ms), rate는 테이프를 빠르게(1보다 크게) 돌리는 정도, bend는 (초, dB) 점을 잇는 크기 곡선"""
    x = load(id, ch)
    a, b = int(t[0] * SR), int(t[1] * SR)
    lead = min(a, int(.05 * SR))
    y = x[a - lead:b].copy()
    if den:
        n = x[int(noise[0] * SR):int(noise[1] * SR)]
        y = denoise(y, n, den)
    y = shape(y, hp, lp, eq)[lead:]
    if rate != 1:
        m = int(len(y) / rate)
        up, dn = 1000, int(round(1000 * rate))
        y = signal.resample_poly(y, up, dn)[:m]
    if bend:
        k = np.arange(len(y)) / SR
        y = y * amp(np.interp(k, [p[0] for p in bend], [p[1] for p in bend]))
    i, o = min(len(y), max(1, int(fi / 1000 * SR))), min(len(y), max(1, int(fo / 1000 * SR)))
    y[:i] *= np.sin(np.linspace(0, np.pi / 2, i)) ** 2
    y[-o:] *= np.cos(np.linspace(0, np.pi / 2, o)) ** 2
    return y * amp(g)


def one(parts, lv=-18.0, top=-3.5):
    """조각들을 제 자리(at, 초)에 겹쳐 한 소리로 만들고 들리는 크기를 lv에 맞춘다"""
    P = [(int(p.get('at', 0) * SR), piece(**{k: v for k, v in p.items() if k != 'at'})) for p in ([parts] if isinstance(parts, dict) else parts)]
    y = np.zeros(max(a + len(p) for a, p in P))
    for a, p in P:
        y[a:a + len(p)] += p
    lead = int(np.argmax(np.abs(y) > np.abs(y).max() * .012))      # 앞의 빈 자리는 3ms만 남긴다
    y = y[max(0, lead - int(.003 * SR)):]
    m = min(len(y), int(.0015 * SR))
    y[:m] *= np.linspace(0, 1, m)
    for _ in range(3):
        y = soften(y * amp(lv - ear(y)), top)
    return y


# ───────────── 되풀이되는 소리
def ring(id, t, sec, x=.6, ch='mix', hp=60, lp=None, eq=(), den=None, noise=None, g=0.0, bend=None):
    """녹음의 t초부터 sec초를 한 바퀴로 만든다. 끝에 이어지는 x초를 처음과 녹여 붙이므로 끝에서 처음으로 이어질 때 끊기지 않는다"""
    s = load(id, ch)
    n, m, lead = int(sec * SR), int(x * SR), int(.25 * SR)
    a = int(t * SR)
    lead = min(lead, a)
    y = s[a - lead:a + n + m].copy()
    if len(y) < lead + n + m:
        raise SystemExit(f'{id}: 녹음이 짧다')
    if den:
        y = denoise(y, s[int(noise[0] * SR):int(noise[1] * SR)], den)
    y = shape(y, hp, lp, eq)[lead:]
    w = np.linspace(0, np.pi / 2, m)
    r = y[:n].copy()
    r[:m] = y[:m] * np.sin(w) + y[n:n + m] * np.cos(w)
    if bend:
        k = np.arange(n) / SR
        r *= amp(np.interp(k, [p[0] for p in bend], [p[1] for p in bend]))
    return r * amp(g)


PRE, POST = .12, .20      # 한 바퀴의 앞뒤에 덧대는 같은 소리의 자락(초). 푸는 쪽이 앞을 조금 다르게 잘라도 되풀이 자리가 자락 안에 남는다


def loop(parts, sec, even=0.0, lv=-30.0, top=-12.0):
    """층을 겹쳐 한 바퀴를 만든다. t가 숫자면 처음부터 끝까지 도는 층, (시작, 끝)이면 한 바퀴에 한 번 at초에 놓는 조각이다
    even은 유난히 큰 대목을 고르게 누르는 정도(0에서 1). 같은 대목이 돌아올 때마다 귀에 걸리는 것을 줄인다"""
    n = int(sec * SR)
    y = np.zeros(n)
    for p in [parts] if isinstance(parts, dict) else parts:
        p = dict(p)
        off = int(p.pop('at', 0) * SR)
        r = np.zeros(n)
        if isinstance(p['t'], tuple):
            q = piece(**p)
            assert len(q) <= n, '조각이 한 바퀴보다 길다'
            r[:len(q)] = q
        else:
            r = ring(sec=sec, **p)
        y += np.roll(r, off)
    around = lambda v, w: np.convolve(np.concatenate([v[-len(w):], v, v[:len(w)]]), w / w.sum(), 'same')[len(w):-len(w)]
    if even:
        e = np.sqrt(around(y * y, np.hanning(int(.18 * SR))))
        y = y * (np.median(e) / np.maximum(e, np.median(e) * .5)) ** even
    # 바퀴의 처음을 가장 잔잔하고 앞뒤 크기가 닮은 자리로 옮긴다. 한 바퀴는 둥글게 이어져 있어 어디서 시작해도 같은 소리다
    k = int(.05 * SR)
    e = dB(np.sqrt(np.maximum(around(y * y, np.ones(k)), 0)))
    before, after = np.roll(e, k // 2), np.roll(e, -(k // 2))
    y = np.roll(y, -int(np.argmin(np.abs(before - after) + .4 * np.maximum(before, after) + 200 * np.abs(y - np.roll(y, 1)) / np.abs(y).max())))
    y3 = np.tile(y, 3)
    y = soften(y3 * amp(lv - lufs(y3)), top)[n:2 * n]
    return np.concatenate([y[-int(PRE * SR):], y, y[:int(POST * SR)]])


def write(f, x, kbps):
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-id3v2_version', '0', f], input=np.asarray(x, np.float32).tobytes(), check=True)


def read(f):
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)


# ───────────── 무엇을 어디에서 잘라 어떻게 겹치는가
# 이름: (앱에서 낼 크기, [벌, …]). 벌은 조각 하나이거나 겹치는 조각의 목록이다. t는 원본에서 자른 자리(초), g는 dB, at은 겹치는 자리(초), fi와 fo는 앞뒤 자락(ms)
ONE = {
    'bulb': (0.75, [
        dict(id=536185, t=(5.84, 6.17), hp=90, eq=[('high', 6000, -2)], fi=2, fo=110)]),
    'gas_click': (0.7, [
        dict(id=543477, t=(1.5, 1.82), hp=90, eq=[('high', 4500, -6)], fi=2, fo=110),
        [dict(id=543477, t=(2.465, 2.78), g=8, hp=90, eq=[('high', 4500, -6)], fi=2, fo=110),
         dict(id=262582, t=(0.12, 0.4), at=0.03, g=4.9, hp=300, lp=6000, fi=2, fo=120)]]),
    'plop': (0.9, [
        dict(id=164591, t=(0.885, 1.25), rate=1.0, hp=60, eq=[('high', 4000, -6)], fi=2, fo=230),
        [dict(id=50623, t=(1.751, 2.112), g=8, rate=0.74, hp=70, eq=[('low', 260, 4), ('high', 4500, -5)], fi=1.5, fo=190),
         dict(id=164591, t=(0.885, 1.1), at=0.004, g=-9, hp=60, lp=900, fi=2, fo=130)],
        dict(id=164593, t=(0.1, 0.45), rate=1.0, hp=60, eq=[('high', 4000, -6)], fi=2, fo=230),
        dict(id=609947, t=(0.13, 0.5), rate=1.05, hp=60, eq=[('high', 4000, -6)], fi=2, fo=230),
        [dict(id=50623, t=(12.026, 12.392), g=8, rate=0.7, hp=70, eq=[('low', 260, 4), ('high', 4500, -5)], fi=1.5, fo=190),
         dict(id=164591, t=(0.885, 1.1), at=0.004, g=-8, hp=60, lp=900, fi=2, fo=130)],
        dict(id=164591, t=(0.885, 1.25), rate=1.1, hp=60, eq=[('high', 4000, -6)], fi=2, fo=230),
        dict(id=609951, t=(0.13, 0.48), rate=0.95, hp=60, eq=[('high', 4000, -6)], fi=2, fo=230),
        [dict(id=50623, t=(8.684, 9.053), g=8, rate=0.77, hp=70, eq=[('low', 260, 4), ('high', 4500, -5)], fi=1.5, fo=190),
         dict(id=164593, t=(0.105, 0.32), at=0.004, g=-10, hp=60, lp=900, fi=2, fo=130)]]),
    'pick': (0.55, [
        dict(id=181915, t=(2.045, 2.22), hp=150, eq=[('high', 3000, -6)], fi=2, fo=80),
        dict(id=181915, t=(2.285, 2.48), hp=150, eq=[('high', 3000, -6)], fi=2, fo=80),
        dict(id=181915, t=(2.53, 2.72), hp=150, eq=[('high', 3000, -6)], fi=2, fo=80),
        dict(id=181915, t=(3.215, 3.42), hp=150, eq=[('high', 3000, -6)], fi=2, fo=80)]),
    'chop': (1, [
        [dict(id=574177, t=(0.846, 1.09), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(3.519, 3.7), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)],
        [dict(id=574177, t=(1.816, 2.06), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(3.853, 4.02), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)],
        [dict(id=574177, t=(2.726, 2.97), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(4.78, 4.95), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)],
        [dict(id=574177, t=(3.676, 3.92), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(6.015, 6.18), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)],
        [dict(id=574177, t=(4.556, 4.8), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(6.326, 6.5), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)],
        [dict(id=574177, t=(5.646, 5.89), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(7.14, 7.3), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)],
        [dict(id=574177, t=(6.636, 6.88), at=0.016, hp=90, eq=[('high', 5000, -3)], fi=1.5, fo=130),
         dict(id=504650, t=(7.995, 8.16), g=-5, hp=500, eq=[('high', 6000, -6)], fi=3, fo=60)]]),
    'sweep': (0.9, [
        [dict(id=444308, t=(1.55, 2.02), g=-5, hp=230, lp=3000, eq=[('high', 1800, -5)], fi=25, fo=160),
         dict(id=631643, t=(22.7, 23.62), at=0.12, g=-3, hp=90, lp=2600, eq=[('high', 1600, -6)], fi=20, fo=420)],
        [dict(id=444308, t=(6.13, 6.62), g=-3, hp=230, lp=3000, eq=[('high', 1800, -5)], fi=25, fo=160),
         dict(id=631643, t=(4.95, 5.8), at=0.14, g=-3, hp=90, lp=2600, eq=[('high', 1600, -6)], fi=20, fo=380)]]),
    'scoop': (0.7, [
        dict(id=336697, t=(31.93, 32.3), hp=100, lp=1700, eq=[('high', 1300, -4)], fi=20, fo=150),
        dict(id=336697, t=(7.62, 7.95), hp=100, lp=1700, eq=[('high', 1300, -4)], fi=20, fo=150),
        dict(id=336697, t=(23.03, 23.45), hp=100, lp=1700, eq=[('high', 1300, -4)], fi=20, fo=150)]),
    'blob': (0.85, [
        [dict(id=223967, t=(0.126, 0.5), g=-4, hp=120, lp=4200, eq=[('high', 2400, -6)], fi=2, fo=170),
         dict(id=164593, t=(0.1, 0.4), at=0.008, g=-3, hp=80, lp=3500, fi=2, fo=180)],
        [dict(id=460867, t=(0.02, 0.15), g=-2, rate=0.50, hp=90, lp=2800, eq=[('high', 1500, -5)], fi=3, fo=110),
         dict(id=164591, t=(0.885, 1.1), at=0.004, g=-5, hp=60, lp=700, fi=2, fo=130),
         dict(id=336699, t=(12.17, 12.5), at=0.05, g=4, hp=110, lp=2600, eq=[('high', 1800, -5)], fi=20, fo=160)],
        [dict(id=460868, t=(0.02, 0.15), g=-2, rate=0.52, hp=90, lp=2800, eq=[('high', 1500, -5)], fi=3, fo=110),
         dict(id=164593, t=(0.1, 0.36), at=0.004, g=-4, hp=60, lp=700, fi=2, fo=130)]]),
    'flop': (0.85, [
        [dict(id=460866, t=(0.03, 0.15), g=-7, rate=0.70, hp=150, lp=2600, eq=[('high', 1800, -5)], fi=2, fo=80),
         dict(id=609951, t=(0.13, 0.50), at=0.004, g=1, rate=0.90, hp=80, lp=4600, fi=2, fo=230)],
        [dict(id=460868, t=(0.02, 0.15), g=-7, rate=0.80, hp=150, lp=2600, eq=[('high', 1800, -5)], fi=2, fo=80),
         dict(id=164593, t=(0.1, 0.50), at=0.004, g=0, rate=0.88, hp=80, lp=4600, fi=2, fo=230)],
        [dict(id=460867, t=(0.03, 0.15), g=-7, rate=0.74, hp=150, lp=2600, eq=[('high', 1800, -5)], fi=2, fo=80),
         dict(id=609947, t=(0.13, 0.50), at=0.004, g=0, rate=0.86, hp=80, lp=4600, fi=2, fo=230)]]),
    'stir': (0.7, [
        dict(id=627655, t=(10.0, 11.1), rate=0.88, hp=90, lp=2600, eq=[('high', 1500, -5), ('low', 300, 3)], fi=70, fo=340),
        dict(id=627655, t=(30.1, 31.1), rate=0.88, hp=90, lp=2600, eq=[('high', 1500, -5), ('low', 300, 3)], fi=70, fo=340),
        dict(id=627655, t=(26.1, 27.1), rate=0.88, hp=90, lp=2400, eq=[('high', 1500, -5), ('low', 300, 3)], fi=70, fo=340)]),
    'clink': (0.45, [
        dict(id=418518, t=(2.60, 3.0), hp=160, lp=6000, eq=[('high', 3000, -5)], fi=2, fo=240),
        dict(id=377041, t=(17.67, 18.0), rate=0.85, hp=160, lp=5000, eq=[('high', 2600, -5)], fi=2, fo=220)]),
    'pour': (0.8, [
        dict(id=188430, t=(0.275, 1.52), hp=120, lp=6800, eq=[('high', 3600, -4)], fi=30, fo=300)]),
    'ladle': (0.8, [
        dict(id=431119, t=(0.03, 1.03), hp=110, lp=4200, eq=[('high', 2600, -5)], fi=12, fo=520),
        dict(id=575229, t=(0.30, 1.50), hp=110, lp=4200, eq=[('high', 2600, -5)], fi=12, fo=560),
        dict(id=579752, t=(0.34, 1.49), hp=110, lp=4200, eq=[('high', 2600, -5)], fi=12, fo=560)]),
    'bowl': (0.8, [
        dict(id=528894, t=(1.8, 2.3), hp=90, fi=2, fo=200),
        dict(id=528894, t=(4.865, 5.38), hp=90, fi=2, fo=200)]),
    'lid': (0.6, [
        dict(id=476758, t=(2.18, 2.95), hp=90, eq=[('high', 3500, -6)], fi=2, fo=300),
        dict(id=476758, t=(6.15, 6.75), hp=90, eq=[('high', 3500, -6)], fi=2, fo=300)]),
    'fire': (0.9, [
        dict(id=166553, t=(6.75, 7.7), hp=70, eq=[('high', 5000, -3)], fi=30, fo=420)]),
    'steam_hiss': (0.6, [
        [dict(id=165195, t=(0.86, 2.65), g=6.8, rate=0.9, hp=250, lp=5200, eq=[('high', 2800, -6)], fi=6, fo=1300),
         dict(id=352845, t=(0.22, 2), g=-2.2, rate=0.9, hp=250, lp=6500, eq=[('high', 4000, -6)], fi=6, fo=1400)]]),
    'gulp': (0.7, [
        dict(id=267932, t=(0.6, 0.94), hp=110, eq=[('high', 4000, -2)], fi=6, fo=130),
        dict(id=267932, t=(1.8, 2.1), hp=110, eq=[('high', 4000, -2)], fi=6, fo=130)]),
    'munch': (0.75, [
        [dict(id=482823, t=(0.13, 0.3), rate=0.9, hp=140, lp=3000, eq=[('high', 2400, -4)], fi=3, fo=70),
         dict(id=181723, t=(67.55, 67.81), g=-7, rate=0.92, hp=130, lp=1500, eq=[('high', 1200, -4)], fi=8, fo=120)],
        [dict(id=482823, t=(4.36, 4.51), rate=0.9, hp=140, lp=3000, eq=[('high', 2400, -4)], fi=3, fo=70),
         dict(id=181723, t=(27.32, 27.58), g=-7, rate=0.92, hp=130, lp=1500, eq=[('high', 1200, -4)], fi=8, fo=120)],
        [dict(id=482823, t=(9.42, 9.55), rate=0.9, hp=140, lp=3000, eq=[('high', 2400, -4)], fi=3, fo=70),
         dict(id=181723, t=(60.55, 60.81), g=-7, rate=0.92, hp=130, lp=1500, eq=[('high', 1200, -4)], fi=8, fo=120)],
        [dict(id=482823, t=(3.74, 3.89), rate=0.9, hp=140, lp=3000, eq=[('high', 2400, -4)], fi=3, fo=70),
         dict(id=181723, t=(14.72, 14.98), g=-7, rate=0.92, hp=130, lp=1500, eq=[('high', 1200, -4)], fi=8, fo=120)]]),
    'chew': (0.5, [
        dict(id=459552, t=(8.31, 8.48), g=0, hp=120, lp=2200, eq=[('high', 1800, -3)], fi=4, fo=90),
        dict(id=459552, t=(5.88, 6.05), g=2, hp=120, lp=2200, eq=[('high', 1800, -3)], fi=4, fo=90),
        dict(id=459552, t=(14.9, 15.1), g=0, hp=120, lp=2200, eq=[('high', 1800, -3)], fi=4, fo=90),
        dict(id=459552, t=(21.79, 22.01), g=2, hp=120, lp=2200, eq=[('high', 1800, -3)], fi=4, fo=90),
        dict(id=459552, t=(5.31, 5.45), g=1, hp=120, lp=2200, eq=[('high', 1800, -3)], fi=4, fo=90),
        dict(id=459552, t=(18.27, 18.52), g=2, hp=120, lp=2200, eq=[('high', 1800, -3)], fi=4, fo=90)]),
    'cloth': (0.45, [
        dict(id=435291, t=(15.6, 16.1), hp=140, eq=[('high', 5000, -5)], fi=45, fo=170),
        dict(id=435291, t=(27.53, 28.03), hp=140, eq=[('high', 5000, -5)], fi=45, fo=170),
        dict(id=435291, t=(28.69, 29.18), hp=140, eq=[('high', 5000, -5)], fi=45, fo=170)]),
    'noodle': (0.85, [
        [dict(id=414310, t=(4.77, 5.2), g=4.5, hp=90, eq=[('high', 4200, -10)], fi=2, fo=200),
         dict(id=418331, t=(5.35, 5.594), g=13.6, hp=90, lp=1800, fi=1.5, fo=150),
         dict(id=460800, t=(9.72, 10.32), at=0.02, g=8, hp=140, lp=4000, fi=15, fo=180),
         dict(id=414310, t=(10.1, 10.55), at=0.07, g=2, hp=90, eq=[('high', 4200, -10)], fi=2, fo=380)]]),
    'egg': (0.85, [
        [dict(id=539488, t=(0.12, 0.5), g=13.9, hp=110, eq=[('high', 3500, -9)], fi=1.5, fo=160),
         dict(id=150479, t=(0.04, 0.45), at=0.17, g=-6.7, hp=110, eq=[('high', 4500, -6)], fi=1.5, fo=160)]]),
    'clip': (0.6, [
        [dict(id=465053, t=(0.66, 1.32), g=15.4, hp=130, eq=[('high', 4500, -4)], fi=6, fo=110),
         dict(id=624484, t=(0.745, 1.015), at=0.3, g=5.7, hp=90, eq=[('high', 4500, -7), ('bell', 900, 4, 0.8)], fi=1, fo=130)]]),
    'ignite': (0.8, [
        [dict(id=543477, t=(1.5, 1.8), hp=90, eq=[('high', 4500, -7)], fi=2, fo=100),
         dict(id=543477, t=(2.465, 2.75), at=0.26, hp=90, eq=[('high', 4500, -7)], fi=2, fo=100),
         dict(id=181578, t=(1.6, 2.75), at=0.38, g=-6.3, hp=70, fi=20, fo=500)]]),
    'cup': (0.65, [
        dict(id=584993, t=(0.07, 0.53), hp=80, eq=[('high', 4000, -5)], fi=2, fo=140),
        dict(id=584994, t=(0.165, 0.64), hp=80, eq=[('high', 4000, -5)], fi=2, fo=140)]),
    'board': (0.7, [
        dict(id=596484, t=(0.655, 1), hp=80, eq=[('high', 4000, -5)], fi=2, fo=140),
        dict(id=596484, t=(1.03, 1.33), hp=80, eq=[('high', 4000, -5)], fi=2, fo=140)]),
    'slide': (0.5, [
        dict(id=507955, t=(2.25, 2.95), hp=130, eq=[('high', 5000, -4)], fi=25, fo=180),
        dict(id=507955, t=(4.98, 5.55), hp=130, eq=[('high', 5000, -4)], fi=25, fo=180)]),
    'sign': (0.6, [
        dict(id=465053, t=(0.66, 1.32), hp=90, eq=[('high', 4000, -6)], fi=6, fo=180)]),
    'drip': (0.5, [
        dict(id=50623, t=(12.3, 12.46), rate=0.9, hp=180, lp=1500, eq=[('high', 1100, -6)], fi=4, fo=70),
        dict(id=50623, t=(14.23, 14.38), rate=1.0, hp=180, lp=1500, eq=[('high', 1100, -6)], fi=4, fo=70),
        dict(id=50623, t=(2.06, 2.2), rate=0.95, hp=180, lp=1500, eq=[('high', 1100, -6)], fi=4, fo=70),
        dict(id=50623, t=(7.215, 7.33), rate=1.15, hp=180, lp=1500, eq=[('high', 1100, -6)], fi=4, fo=70)]),
    'plunge': (1, [
        [dict(id=50623, t=(12.026, 12.392), g=6.9, rate=0.78, hp=90, fi=1.5, fo=170),
         dict(id=538143, t=(1.515, 2.05), at=0.06, g=7.2, rate=0.85, hp=250, fi=2, fo=260),
         dict(id=164596, t=(0.5, 0.7), at=0.065, g=3.8, hp=70, lp=700, fi=2, fo=90)],
        [dict(id=50623, t=(1.751, 2.112), g=7.8, rate=0.78, hp=90, fi=1.5, fo=170),
         dict(id=538143, t=(1.4, 1.8), at=0.06, g=7.2, rate=0.85, hp=250, fi=2, fo=180),
         dict(id=164593, t=(0.09, 0.3), at=0.065, g=-3.2, hp=70, lp=700, fi=2, fo=120)]]),
    'tap': (0.5, [
        dict(id=523293, t=(3.99, 4.42), hp=90, lp=1100, fi=2, fo=120),
        dict(id=523293, t=(12.99, 13.42), hp=90, lp=1100, fi=2, fo=120)]),
    'ring': (0.55, [
        dict(id=406235, t=(4.9251, 6.18), rate=0.8, hp=150, lp=4200, eq=[('high', 1800, -8), ('bell', 520, 3, 0.8)], fi=3, fo=480),
        dict(id=406235, t=(3.4451, 4.44), rate=0.8, hp=150, lp=4200, eq=[('high', 1800, -8), ('bell', 520, 3, 0.8)], fi=3, fo=480)]),
    'pickup': (0.65, [
        dict(id=269378, t=(23.17, 23.62), hp=130, eq=[('high', 4500, -4)], fi=3, fo=120),
        dict(id=269378, t=(10.12, 10.66), hp=130, eq=[('high', 4500, -4)], fi=3, fo=120)]),
    'hangup': (0.7, [
        dict(id=269378, t=(21.52, 22.02), hp=130, eq=[('high', 4500, -4)], fi=3, fo=120),
        dict(id=269378, t=(28.48, 28.98), hp=130, eq=[('high', 4500, -4)], fi=3, fo=120)]),
    'stamp': (0.7, [
        [dict(id=362622, t=(0.044, 0.3), g=4.4, hp=90, eq=[('bell', 340, 4, 0.8), ('high', 3500, -6)], fi=2, fo=130),
         dict(id=418331, t=(5.35, 5.594), at=0.004, g=13.6, hp=90, lp=1800, fi=1.5, fo=150)],
        [dict(id=362623, t=(0.019, 0.28), g=3.5, hp=90, eq=[('bell', 340, 4, 0.8), ('high', 3500, -6)], fi=2, fo=130),
         dict(id=418331, t=(5.35, 5.594), at=0.004, g=13.4, rate=0.94, hp=90, lp=1800, fi=1.5, fo=150)],
        [dict(id=362624, t=(0.04, 0.3), g=-0.3, hp=90, eq=[('bell', 340, 4, 0.8), ('high', 3500, -6)], fi=2, fo=130),
         dict(id=418331, t=(5.35, 5.594), at=0.03, g=13.9, rate=1.06, hp=90, lp=1800, fi=1.5, fo=150)]]),
    'paperbowl': (0.75, [
        dict(id=542571, t=(16.198, 16.46), hp=130, eq=[('high', 4500, -3)], fi=2, fo=130),
        dict(id=542571, t=(19.008, 19.28), hp=130, eq=[('high', 4500, -3)], fi=2, fo=130)]),
}
# 이름: (앱에서 낼 크기, [층, …], 한 바퀴의 초, 큰 대목을 고르게 누르는 정도). t가 숫자면 그 초부터 한 바퀴를 도는 층이다
LOOP = {
    'gas_loop': (0.5, [
        dict(id=569332, t=4.75, hp=70, lp=3000, eq=[('low', 250, 4)]),
        dict(id=569332, t=8.75, hp=70, lp=3000, eq=[('low', 250, 4)]),
        dict(id=569332, t=12.75, hp=70, lp=3000, eq=[('low', 250, 4)])], 4, 0.8),
    'boil_low': (0.8, [
        dict(id=613742, t=0.55, hp=130, eq=[('high', 4500, -5)], den=0.45, noise=(15.75, 16.1), x=1),
        dict(id=613742, t=10.55, at=3.3, g=-1, hp=130, eq=[('high', 4500, -5)], den=0.45, noise=(15.75, 16.1), x=1)], 7.3, 0.5),
    'boil_high': (0.9, [
        dict(id=456382, t=3.75, hp=80, eq=[('high', 4000, -4)], x=0.8),
        dict(id=232894, t=(0.02, 6.75), g=-21, hp=60, fi=60, fo=250)], 8, 0.6),
    'night_loop': (0.5, [
        dict(id=581438, t=42.4, hp=90, lp=5200, eq=[('high', 2600, -5), ('low', 220, 2)], x=2),
        dict(id=562218, t=38, g=2, hp=70, lp=2600, eq=[('high', 1200, -4)], x=2)], 16, 0.35),
    'radio': (0.5, [
        dict(id='따뜻_118.wav', t=9.993, hp=270, lp=3600, eq=[('bell', 1300, 3, 0.8), ('low', 420, -3)], x=0.69)], 33.119, 0.25),
    'day': (0.5, [
        dict(id=202952, t=3, g=-6, hp=900, lp=8000, eq=[('high', 5000, -4)]),
        dict(id=577311, t=27, g=-2, hp=100, lp=1800, eq=[('high', 900, -5)])], 10, 0.3),
}
# 앱이 다른 이름으로도 부르는 소리: (같은 파일을 쓰는 이름, 크기)
ALIAS = {
    'gas': ('gas_loop', 0.5),
    'night': ('night_loop', 0.5),
    'hiss': ('steam_hiss', 0.6),
    'sizzle': ('steam_hiss', 0.3),
    'knob': ('gas_click', 0.7),
    'fill': ('ladle', 0.8),
    'dip': ('stir', 0.45),
}
# 파일의 촘촘함(kbps). 손맛이 중요한 것은 더 촘촘하게, 낮게 깔리는 바탕은 성기게. 나머지는 96
KBPS = {'chop': 128, 'bulb': 112, 'plop': 112, 'stir': 112, 'gas_loop': 64, 'night_loop': 64, 'day': 64, 'radio': 48}
# 출처.md에 적는 설명
WHAT = {
    'bulb': '낡은 스위치를 딸깍 켠다',
    'gas_click': '가스레인지 점화 손잡이가 딸깍거린다(둘째는 파지직 불꽃이 옅게 섞임)',
    'plop': '떡 한 덩이가 국물에 퐁당',
    'pick': '재료를 말랑하게 집어 올린다',
    'chop': '나무 도마에서 대파를 사각 하고 탁 썬다',
    'sweep': '썬 채소를 칼로 쓸어 냄비에 쏟는다',
    'blob': '되직한 고추장 덩이가 국물에 툭 떨어진다',
    'flop': '얇고 젖은 어묵이 국물에 찰박 내려앉는다',
    'stir': '국자로 걸쭉한 국물을 젓는다(쇠가 냄비 바닥을 살짝 스친다)',
    'clink': '쇠 국자가 냄비 벽에 살짝 닿는다',
    'pour': '빈 냄비에 육수를 쪼르르 붓는다',
    'ladle': '국자로 떠서 그릇에 붓는다',
    'bowl': '그릇을 나무 선반에 놓는다',
    'lid': '스테인리스 뚜껑을 연다',
    'fire': '입에서 불을 화르르 뿜는다',
    'steam_hiss': '치익 하고 김이 빠진다',
    'gulp': '물을 꿀꺽 삼킨다',
    'munch': '말랑한 것이 털실 속으로 뾱 들어간다',
    'chew': '말랑한 떡을 오물오물 씹는다',
    'cloth': '털실 인형이 움직이며 천이 스친다',
    'noodle': '마른 라면 사리가 바삭하게 툭 떨어진다',
    'egg': '계란을 톡 깬다',
    'clip': '종이를 집게로 집어 건다',
    'scoop': '되직한 장을 숟갈로 푹 뜬다',
    'gas_loop': '은은한 가스 불',
    'night_loop': '눈 오는 밤, 먼 거리와 바람',
    'radio': '골목 어디선가 작게 들리는 라디오. 회사 음악 창고의 노랫말 없는 연주곡',
    'boil_low': '맑은 국물이 잔잔히 끓는다',
    'boil_high': '되직한 국물이 보글보글 끓는다',
    'ignite': '가스레인지를 켠다(딸깍 딸깍 훅)',
    'cup': '컵을 탁자에 내려놓는다',
    'board': '도마를 내놓는다',
    'slide': '그릇을 나무 위로 민다',
    'sign': '종이를 들어 보인다',
    'drip': '작은 방울이 국물에 떨어진다',
    'plunge': '큰 덩이가 국물에 풍덩',
    'tap': '인형이 폭신한 손을 탁자에 얹는다',
    'ring': '까만 유선 전화기의 벨이 따르릉 울린다(같은 전화기의 서로 다른 두 번)',
    'pickup': '수화기를 들어 올린다',
    'hangup': '수화기를 턱 내려놓는다',
    'stamp': '도장을 종이에 꾹 찍는다',
    'paperbowl': '종이 그릇을 상판에 톡 놓는다',
    'day': '낮의 조용한 부엌 바탕 소리(먼 거리와 옅은 새소리)',
}
# 원본의 자리. 묶음의 몇 번째 줄인지와 처음 받은 파일의 지문을 함께 적어, 어디서 다시 만들어도 같은 녹음을 쓴다
SET = 'benjamin-paine/freesound-laion-640k'
SOURCES = {
    50623: dict(file='50623.flac', at=('test', 12146), sha256='6cf5ab228387e972924b5e6d305e0ec7c15eb5d6023aef5c5d834c584bc2e59c',
        title='water splash 10shots', by='vibe_crc'),
    150479: dict(file='150479.flac', at=('train', 251930), sha256='7455a0111b99749103ac5ffc4bded87173b3358777c95cb7bf7bf9cc3851b1c0',
        title='Egg Crack', by='davdud101'),
    164591: dict(file='164591.flac', at=('train', 205540), sha256='ec1ec594ee3ac00132acb5304158309bf157facb863ed1ecf8f2bcbcc91ad93d',
        title='Water splash 4.', by='deleted_user_2104797'),
    164593: dict(file='164593.flac', at=('train', 80986), sha256='b9815bfd5a3bd4d862e195df18e405df78659e75f9601057f5c740511a579463',
        title='Water splash 2', by='deleted_user_2104797'),
    164596: dict(file='164596.flac', at=('train', 127997), sha256='5314333a695ae174a25d50f59b36c0965319d35e33ea64862cd71bda298e3877',
        title='Water splash 5', by='deleted_user_2104797'),
    165195: dict(file='165195.flac', at=('train', 127154), sha256='0d46cba9e43b1b3481563aeeb74c566a23f80f7cbb5bb59e554b2a5abe0a9d6f',
        title='2012-09-19 Steam 09', by='lukebacon'),
    166553: dict(file='166553.flac', at=('train', 120442), sha256='a74c3add5ad9a13802b93b976b1c85245682601b563351a1f7bf04fac491d84d',
        title='spray fire bursts 1', by='Nic3_one'),
    181578: dict(file='181578.flac', at=('train', 78546), sha256='ad9737a7c37d3f72f0a84dc43db493b874c0c955fc65e31ce265303ea038fd78',
        title='Whoosh02', by='kingsrow'),
    181723: dict(file='181723.flac', at=('train', 243323), sha256='b6daa9cf9002bcb2a83b7c5178f4c9be114dadf4a41d11d20f407a881ac6296c',
        title='Banana Munching.', by='qubodup'),
    181915: dict(file='181915.flac', at=('train', 16516), sha256='a36009825bde2f6693597d59da32b4581246fc963bfcad255b588bec4eab31e4',
        title='Jelly Wobbling in Egg Cup 2', by='lolamadeus'),
    188430: dict(file='188430.flac', at=('test', 45698), sha256='5a13327cb4a6510e18f4e4f43a45efc1e20ef5a4f60a53b3afec23c8c3b62be1',
        title='Pouring Water Saucepan', by='qubodup'),
    202952: dict(file='202952.flac', at=('test', 3141), sha256='bc98f2464ea9d3ddba99104371b9d92b7455c2c9aea8203207e6ad67349d95d6',
        title='Backyard Birds-001', by='skyko'),
    223967: dict(file='223967.flac', at=('train', 305170), sha256='1e7ced4fafdbb60aba4f221d790f9169d473d40c5911122e886a2c2cbe54b0a0',
        title='d0 Meatslap on Glass  1.', by='dav0r'),
    232894: dict(file='232894.flac', at=('train', 300701), sha256='19d15ac84e38075cff2e3bf78e0768cd5d412d30e629ea04b7cd442dd2fc4d36',
        title='boiling pudding', by='laggyluk'),
    262582: dict(file='262582.flac', at=('test', 39601), sha256='5405f8d6ac9046bbc28da275626b806aa792e40997b22380aac8081e293263d1',
        title='electric-gas-stove-ignite', by='Squidocto'),
    267932: dict(file='267932.flac', at=('train', 162657), sha256='a3f14d5a9ed0bc4f9a276e930e8d6da6f851f1853488471569cc71ceb96902b0',
        title='swallow water', by='anagar'),
    269378: dict(file='269378.flac', at=('train', 116354), sha256='c079ec1b262c50fd851b2750f6b4d0eabdee3861d4243d59c687724b8a319e9f',
        title='rotary phone pick up put down 1', by='lwdickens'),
    336697: dict(file='336697.flac', at=('train', 5022), sha256='69dbcea090b6c5835533e426ce7a8496fd9598bc98b987ecf00a1265d5b0bed3',
        title='Stirring with Wooden Spoon and Wet Smacking.', by='fordps3'),
    336699: dict(file='336699.flac', at=('test', 29293), sha256='69964fca8a9ac9d3e786a3068bb3fc39d989ea422cd733b5fd4fbeed8088aeee',
        title='Moist Stirring Noise.', by='fordps3'),
    352845: dict(file='352845.flac', at=('train', 416615), sha256='6c94ca13b41f17826f2ba6a09e5097b96378f74c8c70e9c33566caab9fd9a66b',
        title='Pour Water On Hot Pan', by='Kinoton'),
    362622: dict(file='362622.flac', at=('train', 443061), sha256='de8bc8ae439d001ffda27e829fcb0c6a464ff4fb19f4d7a8e000f7a00d24473d',
        title='Stamp', by='kermite607'),
    362623: dict(file='362623.flac', at=('train', 31018), sha256='a0f334810bcf684ec9cd0e19db4c6bc71b4bf3c235fbe1008f7943b963624c28',
        title='Stamp', by='kermite607'),
    362624: dict(file='362624.flac', at=('train', 413700), sha256='e49411e37f4fb166770a98888a4c8bae8dd2f063852234a0af2a6658a71f2f9f',
        title='Stamp', by='kermite607'),
    377041: dict(file='377041.flac', at=('train', 167055), sha256='f9ba2bc5d8e15117ab270fad516642b1c5b4bfd3171a6e9a345702a19bcea84e',
        title='Eating soup.', by='MilanKovanda'),
    382685: dict(file='382685.flac', at=('test', 5409), sha256='b705c719b45a356983d35c16459e82b45be06466287229a0d6cd7d5703f1db79',
        title='Mac n Cheese being stirred.', by='16coreyn'),
    406235: dict(file='406235.flac', at=('train', 82885), sha256='cf39a00e431f1f58ce2bab4fc5f06e770e488e5ba909d523e12e48ac603b2c38',
        title='Telephone ring mono near', by='_stubb'),
    414310: dict(file='414310.flac', at=('train', 161193), sha256='99bf26b30d321a6bb8e61e21a37b7390e2254422350b1443671204a621b73fa9',
        title='Graham Cracker Steps', by='newagesoup'),
    418331: dict(file='418331.flac', at=('train', 316379), sha256='8ebc722a3f21110ece5acd1bd12d86d59b5d54453741eceabdb625fa186f3659',
        title='clipboard slaps', by='cambrianman'),
    418518: dict(file='418518.flac', at=('train', 126572), sha256='599fabe686a94170852fd13197e2fb60880062857b0d1591a7f0523ed2bc022d',
        title='mixing a soup.', by='14FPanskaKremenakova_Marie'),
    431119: dict(file='431119.flac', at=('train', 17840), sha256='b8550a5013cfe3f744b20d3ef9a750fa6c11f1ae111e20ce4e0a500991a5ab7c',
        title='Pouring Water In Bowl', by='BillyOftenWilliamPalmer'),
    435291: dict(file='435291.flac', at=('test', 4335), sha256='361fba98e106bd6985b903386f92850ab68482163680c93b0302ee128a7194f5',
        title='Cloth Rustle 1', by='sunnyflower'),
    444308: dict(file='444308.flac', at=('train', 354796), sha256='2a8e60c9da403de64a7fe208f1cb54d5caec6652e853820afd76c101a06c5c34',
        title='cutting board 02', by='allanox'),
    456382: dict(file='456382.flac', at=('test', 5328), sha256='2a2a363dd0a1e91988035dfb58753f6450ae446f736a61eb239cad4d2eca1b16',
        title='Boiling Pot of Water', by='monsterthing'),
    459552: dict(file='459552.flac', at=('train', 153329), sha256='e6c7628336be682a322ac968389014c9c13a902b8f3b972b8a603c9e4564182f',
        title='Mac&cheese', by='wmaresco'),
    460800: dict(file='460800.flac', at=('test', 7941), sha256='3257564d68dee8d7feb3b69ee7091d616329fcc16ba0eb574293ffdb10727454',
        title='trowel, mortar, clay and sand, scrape off, throw (soft), spread and flatten a few times', by='be_a_hero_not_a_patriot'),
    460866: dict(file='460866.flac', at=('train', 249559), sha256='bbb8ba7095c3e43635ddcac059c6cfd649d1359eddae9b080bb6ed14ed279ab6',
        title='splat04.', by='moshang'),
    460867: dict(file='460867.flac', at=('train', 379894), sha256='085272a5df48082ebd2ed415e9724ee90505880489c097dff8d3e4fd4ddeb1f0',
        title='splat03.', by='moshang'),
    460868: dict(file='460868.flac', at=('test', 2276), sha256='b646448647d2504b1643323993f1a939e7362d83da089391de18c9eeb518344b',
        title='splat02.', by='moshang'),
    465053: dict(file='465053.flac', at=('train', 168830), sha256='4c36d804b6a68a1a21bc2e12b75613e1e47d9a6d6749020b8123e3285d2b9407',
        title='Handling Paper and flapping it', by='usamah'),
    476758: dict(file='476758.flac', at=('test', 18900), sha256='71f2fcb3746c7e9e517c2a9f2fcf0b4277c7f90a1b53f3a68081386d72e01b81',
        title='Cooking Pot Lid Open Close', by='Sheyvan'),
    482823: dict(file='482823.flac', at=('train', 300844), sha256='d19b7f59b5b04abfe1628853404716cd0113ea3d86aa61e37399beb2840affbd',
        title='R15-28-Chewing Sounds.', by='craigsmith'),
    504650: dict(file='504650.flac', at=('train', 2452), sha256='e9281959220c3362baa12878f47b259bac8f11eca99adaf55e3d7796a73393d8',
        title='Cắt Hành Lá', by='SieuAmThanh'),
    507955: dict(file='507955.flac', at=('train', 142152), sha256='d2b309da7d825e8d2c75e5286e1752992faf0a25f9f140cb030015b35e7ee2e3',
        title='PlateSliding', by='marcaronni'),
    523293: dict(file='523293.flac', at=('train', 66752), sha256='828d594e0080c389e16300c3bd3d8a0cacab2b30d9cef6426f59eab6f4bae9fd',
        title='Impact: Wet Rag', by='Sheyvan'),
    528894: dict(file='528894.flac', at=('train', 74738), sha256='427db5e0a8278b7c52dcad178033b088acd0a64b898f462649690b9b2258d7b1',
        title='Bowl Put Down On Table', by='Jae-Aye'),
    536185: dict(file='536185.flac', at=('train', 61921), sha256='98dc00d32a01d4e1494d3a01422b6d4fa85c41d092b40c900c3ae82d5c5ac5ed',
        title='Light switch', by='IENBA'),
    538143: dict(file='538143.flac', at=('train', 311444), sha256='6f35f680e74224d98cb11d22d9d9b51c7ecce23e7bcdbf0a328419617ab29a9b',
        title='Quick Splash (dropping grapes into a glass of water)', by='asherkaye2'),
    539488: dict(file='539488.flac', at=('train', 374682), sha256='7a205741b8ee5fec97c49fb67881d36c8a89fb86c54013936e1c539cf09fcec0',
        title='Natalie Godinez - egg crack', by='nataliedg'),
    542571: dict(file='542571.flac', at=('train', 409909), sha256='1ff4a83e599b6fce94c75d7003316c031d70b6ca3e8d79830e914a9b20e8fe47',
        title='putting to go coffee cup down', by='sidequesting'),
    543477: dict(file='543477.flac', at=('train', 60126), sha256='cc5ae301992574d0c60950b867365cfaee175cfbe87f5335bdd4b51c05efd10b',
        title='200088 RossJuterbock Mini gas stove ignition MSH-6', by='RossJuterbock'),
    562218: dict(file='562218.flac', at=('train', 392434), sha256='e3b179cc449cbdd17eef49fb196ac7613ceeb5923989cfbecabb3d5b84af070d',
        title='City skyline night wind -  - Stereo Out.', by='Lydmakeren'),
    569332: dict(file='569332.flac', at=('train', 75932), sha256='0c3fa75d04d90a272e012d8ab9ba7171f14523e281452894aca5b9e471146aff',
        title='Gas burner 01', by='PegasusCZ'),
    574177: dict(file='574177.flac', at=('train', 160695), sha256='ccec99204d62dd043eab78aa473f3ceeca7d50ec6c2c534ed52625548d134ad6',
        title='Cutting Cucumber.', by='MWsfx'),
    575229: dict(file='575229.flac', at=('test', 6453), sha256='c857f09b05996b40feda411bfc0edd5bbd50489c37c8ef4f71a0bea9bcca078f',
        title='Pouring water (long version)', by='studiorekker'),
    577311: dict(file='577311.flac', at=('train', 110394), sha256='5408ea07fcc0b80d85bf776f70390fc1b92a788026e96814c1ef9fd1dd79a287',
        title='Suburban morning, cars passing, kitchen, machinery, PETERBOUROUGH, 2011', by='TRP'),
    579752: dict(file='579752.flac', at=('train', 126745), sha256='dee81fc08a1858f66a26b4e8b1d3d2526dccf345abf896f31df54a2a6c4f9fea',
        title='Pouring water in a glass', by='Denys'),
    581438: dict(file='581438.flac', at=('train', 407259), sha256='1d65ee77c4edc6312b541b1c755b100edab0d03de675b69527fa9daa9837208b',
        title='night ambience Moscow suburb.', by='hard_dealer'),
    584993: dict(file='584993.flac', at=('train', 96628), sha256='ac9f44c41257ddcc37aa7a45e60c5fec7bca34c8842c726e94b813ed09f8c461',
        title='Cup Sit 4', by='flamingostrich'),
    584994: dict(file='584994.flac', at=('train', 16296), sha256='a3e30df7178d05b25b94ff30a8a524136d3337c50e83f75059f6f576c601bea5',
        title='Cup Sit 3', by='flamingostrich'),
    596484: dict(file='596484.flac', at=('train', 222020), sha256='753767ea583de1bdf0ce691749ee8fec7dddb7f8ccb24dca7d79ff5826dc7f51',
        title='Planks Dropped', by='EugeneEverett'),
    609947: dict(file='609947.flac', at=('train', 222796), sha256='c78cfc0800ae798b9f2184a36e1e12562b70401aec73fb7599aafbcd182f5d51',
        title='Rock Splash 6.', by='deadrobotmusic'),
    609951: dict(file='609951.flac', at=('train', 44999), sha256='b54bd1e84d827247a2126fe2b02eb779ebcbc6a2b43bbe7db5f4694e58d9c94d',
        title='Rock Splash 9.', by='deadrobotmusic'),
    613742: dict(file='613742.flac', at=('train', 36188), sha256='05766eedb6dac886da2dd263cd5381decd120011c928505f85d0198f71fc445f',
        title='boiling water', by='sr_paquito'),
    624484: dict(file='624484.flac', at=('train', 438365), sha256='c9a0422a863e0f3e5fd4d5c7c96f9973228a330ee47b1f6f4cf37c30da5c1715',
        title='Clothespin - snap - wood - close', by='ValentinPetiteau'),
    627655: dict(file='627655.flac', at=('train', 392555), sha256='abdfd35dcec1b7c5aaa6f1f86f692e2817fad605c5fe123643655499e843fce9',
        title='Cooking Pasta stirred with sauce.', by='Mar.Sounds'),
    631643: dict(file='631643.flac', at=('train', 359155), sha256='760ae8c1709e5f15a75082f1d3a25eda993677b972e2c226197b7df80d446fab',
        title='Dropping Carrots into Ceramic Bowl', by='krgeorge'),
}
HEAD = """
# 「부엌」 효과음의 출처

골목 라디오(`radio.mp3`)만 회사 음악 창고의 연주곡이고, 나머지는 모두 실제 물건을 녹음한 것이다. 녹음의 원본은 모두 CC0 1.0(만든 이가 저작권을 내려놓은 것)이다. 합성음은 하나도 쓰지 않았다. 표에서 원본이 둘 이상인 소리는 진짜 녹음 여럿을 한 동작에 맞춰 겹친 것이다.

- 다시 만들기: `python bake/sound.py`. 고른 것만은 `python bake/sound.py chop stir`, 재기만은 `python bake/sound.py --점검`. 원본의 자리와 지문은 그 대본에 적혀 있다.
- 되풀이되는 소리는 파일 전체가 아니라 `snd.json`의 `loop` 두 값(시작 초와 끝 초) 사이만 돌린다. 앞뒤에는 같은 소리의 자락이 붙어 있어, 푸는 기기가 앞을 조금 다르게 잘라도 이음매가 끊기지 않는다.
- `gain`은 앱에서 낼 바탕 크기다. 파일은 한 번짜리끼리, 되풀이끼리 들리는 크기를 맞춰 두었다.
"""


# ───────────── 만들기
def build(names):
    os.makedirs(OUT, exist_ok=True)
    for name, (gain, takes) in ONE.items():
        for k, t in enumerate(takes, 1):
            f = name if len(takes) == 1 else f'{name}{k}'
            if names and name not in names and f not in names:
                continue
            write(os.path.join(OUT, f + '.mp3'), one(t), KBPS.get(name, 96))
            print('만듦', f)
    for name, (gain, parts, sec, even) in LOOP.items():
        if names and name not in names:
            continue
        write(os.path.join(OUT, name + '.mp3'), loop(parts, sec, even), KBPS.get(name, 96))
        print('만듦', name)


def ledger():
    """앱이 읽는 장부. 되풀이되는 소리는 loop=[시작, 끝]초 사이만 돌린다"""
    J = {}
    for name, (gain, takes) in ONE.items():
        J[name] = dict(files=[f'{name}.mp3'] if len(takes) == 1 else [f'{name}{k}.mp3' for k in range(1, len(takes) + 1)], gain=gain)
    for name, (gain, parts, sec, _) in LOOP.items():
        J[name] = dict(file=f'{name}.mp3', files=[f'{name}.mp3'], loop=[PRE, round(PRE + sec, 3)], gain=gain)
    for new, (old, gain) in ALIAS.items():
        J[new] = {**J[old], 'gain': gain}
    return J


def used(t):
    """소리 하나에 들어간 원본의 번호와 쓴 자리"""
    P = [t] if isinstance(t, dict) else t
    return [(p['id'], p['t']) for p in P]


def write_books():
    J = ledger()
    rows = [f'  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}' for k, v in J.items()]
    open(os.path.join(OUT, 'snd.json'), 'w', encoding='utf-8', newline='\n').write('{\n' + ',\n'.join(rows) + '\n}\n')
    say = lambda t: f'{t[0]:g}~{t[1]:g}초' if isinstance(t, tuple) else f'{t:g}초부터'
    L = [HEAD.strip(), '', '| 소리 | 파일 | 원본(번호와 쓴 자리) |', '| --- | --- | --- |']
    for name, (gain, takes) in ONE.items():
        for f, t in zip(J[name]['files'], takes):
            L.append(f'| {WHAT[name]} | `{f}` | ' + ', '.join(f'{i} {say(q)}' for i, q in used(t)) + ' |')
    for name, (gain, parts, sec, _) in LOOP.items():
        a, b = J[name]['loop']
        L.append(f'| {WHAT[name]} | `{name}.mp3` 되풀이 {a:g}~{b:g}초 | ' + ', '.join(f'{i} {say(q)}' for i, q in used(parts)) + ' |')
    ids = sorted({i for _, takes in ONE.values() for t in takes for i, _ in used(t)} | {i for _, parts, *_ in LOOP.values() for i, _ in used(parts) if isinstance(i, int)})
    L += ['', '## 원본 녹음', '', '번호가 있는 것은 모두 CC0 1.0이다.', '', '| 번호 | 제목 | 만든 이 | 주소 | 이용 허락 |', '| --- | --- | --- | --- | --- |']
    L += [f'| {i} | {SOURCES[i]["title"].replace("|", "/")} | {SOURCES[i]["by"]} | https://freesound.org/s/{i}/ | CC0 1.0 |' for i in ids]
    open(os.path.join(OUT, '출처.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(L) + '\n')


# ───────────── 재기
def seam(x, a, b):
    """풀어 낸 파일을 되풀이 자리대로 두 바퀴 이어 이음매를 잰다: (앞뒤 50ms 크기 차이 dB, 표본값 뜀, 평소 이웃 표본 차이의 99.9%, 이음매 고역이 평소보다 솟는 정도 dB)"""
    r = x[int(round(a * SR)):int(round(b * SR))]
    y = np.concatenate([r, r])
    n, k = len(r), int(.05 * SR)
    rms = lambda v: dB(np.sqrt((v ** 2).mean()))
    h = signal.sosfiltfilt(signal.butter(4, 6000, 'hp', fs=SR, output='sos'), y)
    m = int(.004 * SR)
    e = np.sqrt(np.convolve(h * h, np.ones(m) / m, 'same'))
    w = [float(rms(y[i - k:i]) - rms(y[i:i + k])) for i in range(k, n - k, k)]
    return dict(차이=float(rms(y[n - k:n]) - rms(y[n:n + k])), 평소차이=float(np.percentile(np.abs(w), 90)), 뜀=float(abs(y[n] - y[n - 1])), 평소뜀=float(np.percentile(np.abs(np.diff(r)), 99.9)),
                고역=float(dB(e[n - m:n + m].max()) - dB(np.percentile(e, 95))))


def lead(x):
    """들리기 시작할 때까지의 빈 자리(ms): 가장 큰 값보다 40dB 작은 크기를 처음 넘는 자리"""
    return 1000 * int(np.argmax(np.abs(x) > np.abs(x).max() * .01)) / SR


def check():
    """이미 있는 파일을 모두 풀어 재고, 기준을 벗어난 것을 적어 돌려준다"""
    J = json.load(open(os.path.join(OUT, 'snd.json'), encoding='utf-8'))
    bad, total, done = [], 0, set()
    print(f'{"파일":<18}{"길이":>7}{"앞빈자리":>8}{"크기":>8}{"최고":>7}{"KB":>7}')
    for name, m in J.items():
        for f in m['files']:
            if f in done:
                continue
            done.add(f)
            p = os.path.join(OUT, f)
            x = read(p)
            size = os.path.getsize(p)
            total += size
            pk = float(dB(np.abs(x).max()))
            if 'loop' in m:
                a, b = m['loop']
                r = x[int(a * SR):int(b * SR)]
                v, s = lufs(np.tile(r, 3)), seam(x, a, b)
                print(f'{f:<18}{b - a:6.2f}s{"":>8}{v:7.1f}L{pk:7.1f}{size / 1024:7.1f}  이음매 앞뒤 {s["차이"]:+.1f}dB(평소 {s["평소차이"]:.1f}) 뜀 {s["뜀"]:.4f}(평소 {s["평소뜀"]:.4f}) 고역 {s["고역"]:+.1f}dB')
                if abs(v + 30) > 1:
                    bad.append(f'{f}: 크기 {v:.1f} LUFS')
                if abs(s['차이']) > max(3, s['평소차이'] * 1.5) or s['뜀'] > s['평소뜀'] or s['고역'] > 6:
                    bad.append(f'{f}: 이음매가 튄다 {s}')
                if len(x) / SR < b + .1:
                    bad.append(f'{f}: 되풀이 자리 뒤가 짧다')
            else:
                v, q = ear(x), lead(x)
                print(f'{f:<18}{len(x) / SR:6.2f}s{q:6.1f}ms{v:7.1f} {pk:7.1f}{size / 1024:7.1f}')
                if q > 5:
                    bad.append(f'{f}: 앞이 {q:.1f}ms 비었다')
                if pk > -2.9:
                    bad.append(f'{f}: 최고값 {pk:.1f}dBFS')
    stray = [f for f in os.listdir(OUT) if f.endswith('.mp3') and f not in done]
    if stray:
        bad.append('장부에 없는 파일: ' + ', '.join(stray))
    print(f'파일 {len(done)}개, 모두 {total / 1024:.0f}KB')
    if total > 1.3e6:
        bad.append(f'모두 합쳐 {total / 1e6:.2f}MB로 1.3MB를 넘는다')
    print('\n'.join(['기준을 벗어난 것'] + ['  ' + b for b in bad]) if bad else '기준을 벗어난 것 없음')
    return bad


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    args = sys.argv[1:]
    if '--점검' not in args:
        build(args)
        write_books()
    sys.exit(1 if check() else 0)
