"""구운 목소리에서 귀에 걸리는 것을 고친다(이름을 가리고 들려준 답으로 골랐다)
  python -X utf8 mend-voice.py 이름 <글자 소리 wav 폴더> <나갈 폴더>
  python -X utf8 mend-voice.py 반응 <몽글 반응 wav 폴더> <나갈 폴더>
이름: 「물, 감, 강, 오, 안, 목, 논」은 말끝이 크게 올라가 묻는 말로 들렸다. 물, 강, 오는 옛 앱(mongle-app)에 같은 목소리로 끝이 내려가게 읽은 것이 있어 그것을 쓰고,
      나머지는 같은 목소리의 밤, 반, 곡, 돈에서 홀소리 가운데부터 뒤를 가져와 떨림이 가장 잘 포개지는 곳에서 잇는다.
반응: 「헤헤, 헉, 휴」는 글자를 읽는 것처럼 들렸다. 높이를 휘고, 마디를 잘게 놓고, 숨을 얹어 웃음과 놀람과 한숨으로 만든다."""
import glob, os, shutil, subprocess, sys, wave
import numpy as np

SR, OLD = 24000, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'mongle-app', 'assets', 'voice')
what, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
rnd = np.random.default_rng(3)


def read(p):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)
    e = np.sqrt(np.convolve(x * x, np.ones(192) / 192, 'same')); on, off = np.argmax(e > e.max() * .03), len(e) - np.argmax(e[::-1] > e.max() * .02); return x[max(0, on - 240):off + 480]


def write(name, x):
    with wave.open(f'{out}/{name}.wav', 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x / max(1, np.abs(x).max() / .95), -1, 1) * 32767).astype('<i2').tobytes())


def splice(a, ta, b, tb, long=0.024):
    """a의 ta초 언저리까지와 b의 tb초 언저리부터를, 떨림이 가장 잘 포개지는 곳에서 잇는다"""
    n, found = int(long * SR), (-1, 0, 0)
    for i in range(int((ta - .030) * SR), int((ta + .030) * SR), 12):
        p = a[i - n:i]; w = b[int((tb - .030) * SR) - n:int((tb + .030) * SR)]; c = np.correlate(w, p, 'valid') / (np.linalg.norm(p) * np.sqrt(np.convolve(w * w, np.ones(n), 'valid')) + 1e-9); k = int(np.argmax(c)); found = max(found, (float(c[k]), i, int((tb - .030) * SR) + k))
    near, i, j = found; p, q = a[i - n:i], b[j - n:].copy(); q *= np.sqrt((p ** 2).mean() / ((q[:n] ** 2).mean() + 1e-12)); k = np.linspace(0, 1, n); return np.r_[a[:i - n], p * (1 - k) + q[:n] * k, q[n:]], f'앞 {i / SR:.3f} 뒤 {j / SR:.3f} 포개짐 {near:.2f}'


def bend(x, rates):
    """때마다 다른 빠르기로 읽는다. 높이가 함께 휜다"""
    n, at, pos = len(x), [], 0.0
    while pos < n - 2: at.append(pos); pos += np.interp(pos / n, np.linspace(0, 1, len(rates)), rates)
    return np.interp(np.array(at), np.arange(n), x)


def fade(x, a=.004, b=.03): y = x.copy(); i, j = int(a * SR), int(b * SR); y[:i] *= np.linspace(0, 1, i); y[-j:] *= np.cos(np.linspace(0, np.pi / 2, j)) ** 2; return y


def air(long, lo, hi, soft=1):
    """숨소리: lo~hi 사이만 남긴 잡음. soft가 2면 가장자리가 완만하다"""
    n = int(long * SR); f = np.fft.rfftfreq(n, 1 / SR); g = (1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4)) ** (1 / soft); y = np.fft.irfft(np.fft.rfft(rnd.standard_normal(n)) * g, n); return y / np.abs(y).max()


def hold(x, t, long):
    """t초 언저리의 한 떨림을 되풀이해 홀소리를 long초 늘인다"""
    a = x[int((t - .015) * SR):int((t + .015) * SR)]; a = a - a.mean(); c = np.correlate(a, a, 'full')[len(a) - 1:]; lo = int(SR / 520); T = lo + int(np.argmax(c[lo:int(SR / 140)])); i, n, w = int(t * SR), int(long * SR / T), np.hanning(2 * T + 1)[:2 * T]
    y = np.zeros(i + (n + 1) * T); y[:i - T] = x[:i - T]; y[i - T:i] += x[i - T:i] * w[T:]
    for k in range(n): y[i + (k - 1) * T:i + (k + 1) * T] += x[i - T:i + T] * w
    return y


def over(*parts):
    """[소리, 놓는 초, 크기]를 겹쳐 놓는다"""
    z = np.zeros(max(int(t * SR) + len(p) for p, t, _ in parts)); [z.__setitem__(slice(int(t * SR), int(t * SR) + len(p)), z[int(t * SR):int(t * SR) + len(p)] + p * g) for p, t, g in parts]; return z


def laugh(gap, *notes):
    """[마디, 처음 빠르기, 끝 빠르기, 길이, 크기]를 gap초마다 놓는다. 마디마다 앞에 숨을 짧게 얹는다. 사이를 벌리고 높이를 낮출수록 글자를 읽는 소리로 돌아간다(세 번 들려준 답)"""
    out = []
    for i, (s, r0, r1, long, g) in enumerate(notes): y = bend(s, [r0, r1]); y = fade(y[:int(long * SR)], .006, .045); out += [(fade(air(.035, 900, 4200, 2), .006, .020), i * gap, .33 * np.abs(y).max() * g), (y, i * gap + .018, g)]
    return over(*out)


os.makedirs(out, exist_ok=True)
for f in glob.glob(f'{src}/*.wav'): shutil.copy(f, out)
if what == '이름':
    for name, file in (('물', '10zg'), ('강', 'xzp'), ('오', '1350')): write(name, read(f'{OLD}/{file}.mp3')); print(name, '옛 앱의', file)
    for name, ta, tail, tb in (('감', .160, '밤', .100), ('안', .115, '반', .075), ('목', .150, '곡', .115), ('논', .115, '돈', .095)):
        y, how = splice(read(f'{src}/{name}.wav'), ta, read(f'{src}/{tail}.wav'), tb); write(name, y); print(name, '+', tail, how, f'길이 {len(y) / SR:.2f}')
else:
    h, g, p = (read(f'{src}/{k}.wav') for k in ('m-haha', 'm-gasp', 'm-phew')); e = np.sqrt(np.convolve(h * h, np.ones(240) / 240, 'same')); n = len(h); cut = int(n * .3) + int(np.argmin(e[int(n * .3):int(n * .65)])); he, hae = h[:cut], h[cut:]
    write('m-haha', laugh(.112, (hae, 1.50, 1.36, .11, .7), (hae, 1.60, 1.42, .11, 1), (hae, 1.46, 1.28, .11, .85), (hae, 1.30, 1.14, .11, .6), (hae, 1.14, 1.0, .14, .4)))      # 까르르
    write('m-haha-2', laugh(.135, (he, 1.30, 1.22, .13, .9), (hae, 1.42, 1.28, .13, 1), (he, 1.30, 1.12, .13, .72), (hae, 1.12, .96, .16, .5)))      # 킥킥
    inn = fade(air(.17, 1300, 5200, 2) * np.linspace(.15, 1, int(.17 * SR)) ** 1.5, .02, .02); write('m-gasp', over((inn, 0, .31 * np.abs(g).max()), (fade(bend(g, [1.05, 1.42]), .004, .03), .13, 1)))      # 숨을 들이켜고 헉
    k = np.linspace(0, 1, int(.95 * SR)); sigh = fade(air(.95, 600, 3000, 2) * np.sin(np.pi * np.minimum(1, k / .12) / 2) * (1 - k) ** 1.6, .02, .12); q = hold(p, .17, .55); q *= np.linspace(1, 0, len(q)) ** .9
    write('m-phew', over((sigh, 0, .40 * np.abs(p).max()), (fade(bend(q, [1.12, 1.02, .90, .80, .72]), .02, .25), .04, .9)))      # 홀소리를 늘여 처지게 하고 숨을 깐다. 늘이지 않으면 「흥」으로 들린다
    print('헤헤 마디', round(len(he) / SR, 3), round(len(hae) / SR, 3), '휴', round(len(p) / SR, 3), '→', round(len(q) / SR, 3))
