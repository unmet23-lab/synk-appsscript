"""구운 목소리에서 귀에 걸리는 것을 고친다(이름을 가리고 들려준 답으로 골랐다)
  python -X utf8 mend-voice.py 이름 <글자 소리 wav 폴더> <나갈 폴더>
  python -X utf8 mend-voice.py 반응 <몽글 반응 wav 폴더> <나갈 폴더>
  python -X utf8 mend-voice.py 비토 <비토 말 wav 폴더> <나갈 폴더>
  python -X utf8 mend-voice.py 문장 <문장 wav 폴더> <나갈 폴더> <계획 talk.json>
나갈 폴더에는 손대지 않은 것까지 다 모인다. 묶을 때 그 폴더 하나만 주면 된다.
이름: 「물, 감, 강, 오, 안, 목, 논」은 말끝이 크게 올라가 묻는 말로 들렸다. 물, 강, 오는 옛 앱(mongle-app)에 같은 목소리로 끝이 내려가게 읽은 것이 있어 그것을 쓰고,
      나머지는 같은 목소리의 밤, 반, 곡, 돈에서 홀소리 가운데부터 뒤를 가져와 떨림이 가장 잘 포개지는 곳에서 잇는다.
반응: 「헤헤, 헉, 휴」는 글자를 읽는 것처럼 들렸다. 높이를 휘고, 마디를 잘게 놓고, 숨을 얹어 웃음과 놀람과 한숨으로 만든다.
비토: 「이거 말고요!」의 「요」가 아홉 반음 솟아 「말고요?」 하고 되묻는 말로 들렸다. 높이만 바꿔 조금 올랐다가 내려앉게 한다. 세 벌을 네 번 들려주니 되묻는 정도는 6.6점에서 1.9점으로, 장면에 어울리는 정도는 4.4점에서 7.4점으로 바뀌었다.
문장: 마지막 「요」가 골에서 다섯 반음 반 넘게 치솟거나 높은 채로 끝나는 줄은 묻는 말로 들릴 때가 많았다. 같은 말로 끝나면서 내려가는 다른 문장의 말끝을 높이와 떨림과 입 모양이 가장 잘 맞는 곳에서 잇는다."""
import glob, json, os, shutil, subprocess, sys, wave
import numpy as np

SR, OLD = 24000, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'mongle-app', 'assets', 'voice')
what, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
rnd = np.random.default_rng(3)


def read(p):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)
    e = np.sqrt(np.convolve(x * x, np.ones(192) / 192, 'same')); on, off = np.argmax(e > e.max() * .03), len(e) - np.argmax(e[::-1] > e.max() * .02); return x[max(0, on - 240):off + 480]


def write(name, x, sr=SR):
    with wave.open(f'{out}/{name}.wav', 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((np.clip(x / max(1, np.abs(x).max() / .95), -1, 1) * 32767).astype('<i2').tobytes())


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


def settle(name, most):
    """마지막 「요」를 골에서 most반음까지만 올렸다가 골 높이로 내려앉힌다. 길이와 입 모양은 그대로다"""
    import parselmouth; from parselmouth.praat import call
    with wave.open(f'{src}/{name}.wav') as w: sr, x = w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(float) / 32768
    s = parselmouth.Sound(x, sr); p = s.to_pitch_ac(time_step=.005, pitch_floor=100, pitch_ceiling=650, very_accurate=True, octave_jump_cost=.6, voiced_unvoiced_cost=.2); t, f = p.xs(), p.selected_array['frequency']; v = np.nonzero(f)[0]; tail = v[t[v] > t[v[-1]] - .34]; dip = tail[int(np.argmin(f[tail]))]
    m, q = call([s, p], 'To Manipulation'), call('Create PitchTier', 'x', 0, s.duration)
    for k in v: u = (t[k] - t[dip]) / (t[v[-1]] - t[dip]); call(q, 'Add point', float(t[k]), float(f[k] if u <= 0 else f[dip] * 2 ** (most * (np.sin(np.pi * u / 1.4) if u < .7 else (1 + np.cos(np.pi * (u - .7) / .3)) / 2) / 12)))
    call([q, m], 'Replace pitch tier'); return call(m, 'Get resynthesis (overlap-add)').values[0], sr


HOOK = 5.5      # 말끝이 골에서 이만큼(반음) 넘게 치솟으면 묻는 말로 들릴 때가 많다. 이름을 가리고 두 번씩 들려준 마흔 줄의 답과 견줘 정했다
HIGH = 0.5      # 솟지 않아도 문장의 가운데 높이보다 위에서 끝나면 역시 묻는 말로 들린다
CALM = 3.5      # 이보다 덜 솟고 가운데보다 낮게 끝나는 줄에서 말끝을 빌린다
BANDS = [(80, 700), (500, 1200), (1000, 1800), (1600, 2400), (2200, 3100), (2900, 4000), (3800, 5200), (5000, 7000)]      # 입 모양을 견줄 띠. 목소리의 배음보다 넓게 잡아 높이가 달라도 같은 소리는 같게 나온다


class Line:
    """문장 하나: 소리, 마디(5밀리초)마다의 높이와 말끝의 입 모양, 마지막 떨림의 자리"""
    def __init__(self, x, sr):
        import parselmouth
        self.x, self.sr = x, sr; p = parselmouth.Sound(x, sr).to_pitch_ac(time_step=.005, pitch_floor=130, pitch_ceiling=650, very_accurate=True, octave_jump_cost=.6, voiced_unvoiced_cost=.2); self.t, self.f = p.xs(), p.selected_array['frequency']; v = np.nonzero(self.f)[0]; self.mid, self.last = np.median(self.f[v]), v[-1]
        w = np.array([12 * np.log2(self.f[k] / self.mid) if k >= 0 and self.f[k] else np.nan for k in range(self.last - 64, self.last + 1)]); k = int(np.nanargmin(w[:-8])); self.end = float(np.nanmedian(w[-14:])); self.hook = float(np.nanmax(w[max(k, 41):]) - w[k])
        n = int(.02 * sr); self.mouth = {}
        for k in range(max(0, self.last - 96), self.last + 1):
            a = int(self.t[k] * sr) - n // 2
            if a < 0 or a + n > len(x): continue
            S = np.abs(np.fft.rfft(x[a:a + n] * np.hanning(n), 2048)) ** 2; e = np.array([10 * np.log10(S[int(lo / sr * 2048):int(hi / sr * 2048) + 1].sum() + 1e-9) for lo, hi in BANDS]); self.mouth[k] = e - e.mean()

    @classmethod
    def read(cls, path):
        with wave.open(path) as w: return cls(np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float64) / 32768, w.getframerate())


def finish(job):
    """X의 말끝을 빌려줄 줄들 가운데 가장 잘 이어지는 것의 말끝으로 바꾼다. 떨림이 포개지고, 이은 뒤 0.11초의 입 모양이 같은 흐름이어야 한다. 아니면 소리가 하나 빠진다(「됐어요」가 「됐어」로 들렸다)"""
    text, X, groups = job; half = int(.012 * X.sr)
    for least, far in ((.9, 3.1), (.86, 3.1), (.8, 2.6)):
        for donors in groups:
            found = (-9,)
            for name, D in donors:
                for i in range(X.last - 72, X.last - 20):
                    if i < 0 or not X.f[i]: continue
                    for j in range(max(0, D.last - (X.last - i) - 16), min(D.last - 16, D.last - (X.last - i) + 17)):
                        if not D.f[j] or abs(st := 12 * np.log2(D.f[j] / X.f[i])) > .7: continue
                        off = [np.abs(X.mouth[i + u] - D.mouth[j + u]).mean() for u in range(-3, 23) if i + u in X.mouth and j + u in D.mouth]
                        if len(off) < 16 or (gap := float(np.mean(off))) > far: continue
                        a, b, r = int(X.t[i] * X.sr), int(D.t[j] * D.sr), int(X.sr / X.f[i] / 2); p, w = X.x[a - half:a + half], D.x[b - half - r:b + half + r]
                        if len(w) < 2 * (half + r): continue
                        c = np.correlate(w, p, 'valid') / (np.linalg.norm(p) * np.sqrt(np.convolve(w * w, np.ones(len(p)), 'valid')) + 1e-9); k = int(np.argmax(c)); loud = abs(np.log(np.linalg.norm(p) / (np.linalg.norm(w[k:k + len(p)]) + 1e-9)))
                        if c[k] >= least: found = max(found, (float(c[k]) - .02 * abs(st) - .04 * loud - .02 * gap, float(c[k]), gap, name, a, b - r + k, D), key=lambda q: q[0])
            if len(found) < 2: continue
            _, near, gap, name, a, b, D = found; p, q = X.x[a - half:a + half], D.x[b - half:].copy(); q *= np.linalg.norm(p) / np.linalg.norm(q[:2 * half]); k = np.linspace(0, 1, 2 * half); Y = Line(np.r_[X.x[:a - half], p * (1 - k) + q[:2 * half] * k, q[2 * half:]], X.sr)
            if Y.hook < 4.6 and Y.end < 0: return text, Y.x, f'치솟음 {X.hook:.1f} → {Y.hook:.1f}, 끝 {X.end:+.1f} → {Y.end:+.1f}, 「{name}」의 끝 {(len(q) - half) / D.sr:.2f}초, 떨림 {near:.2f}, 입 모양 차이 {gap:.1f}dB'
    return text, None, '이을 끝을 못 찾음'


def sentences(plan):
    """치솟은 문장마다 같은 두 소리로 끝나고 내려가는 문장들에서 말끝을 빌린다. 없으면 끝에서 둘째 소리의 홀소리가 같은 문장까지 본다"""
    from concurrent.futures import ProcessPoolExecutor
    ids = {r['text'].rstrip('.'): r['id'] for r in json.load(open(plan, encoding='utf-8'))['lines']}; vowel = lambda t: (ord(t[-2]) - 0xAC00) % 588
    with ProcessPoolExecutor(4) as pool:
        L = dict(zip(ids, pool.map(Line.read, [f'{src}/{i}.wav' for i in ids.values()], chunksize=24))); mid = np.median([D.mid for D in L.values()])
        calm = {t: D for t, D in L.items() if D.hook < CALM and -9 < 12 * np.log2(np.median(D.f[D.last - 10:D.last - 2]) / mid + 1e-9) < -2.5}; high = sorted((t for t in L if L[t].hook >= HOOK or L[t].end > HIGH), key=lambda t: -L[t].hook); print('치솟거나 높게 끝나는 줄', len(high), '/', len(L), ', 빌려줄 줄', len(calm)); fixed = 0
        jobs = [(t, L[t], [[(d, D) for d, D in calm.items() if like(d)] for like in (lambda d: d[-3:] == t[-3:], lambda d: d[-2:] == t[-2:], lambda d: vowel(d) == vowel(t))]) for t in high]
        for t, y, how in pool.map(finish, jobs):
            print(f'{t}: {how}')
            if y is None: continue
            fixed += 1
            with wave.open(f'{out}/{ids[t]}.wav', 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(L[t].sr); w.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())
    print('고친 줄', fixed)


if __name__ == '__main__':      # 나눠 도는 일꾼은 위의 셈만 가져간다
    os.makedirs(out, exist_ok=True)
    if os.path.samefile(src, out): sys.exit('녹음 폴더와 나갈 폴더가 같으면 산 녹음을 덮는다')
    for f in glob.glob(f'{src}/*.wav'): shutil.copy(f, out)
    if what == '문장': sentences(sys.argv[4])
    elif what == '비토': write('b-no', *settle('b-no', 4))
    elif what == '이름':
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
