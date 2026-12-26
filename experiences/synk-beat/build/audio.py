"""떼어 낸 목소리와 반주를 게임이 트는 MP3 둘로 만든다. 맨 앞 0.1초에 짧은 표시음을, 0.3초부터 노래를 둔다. 게임은 표시음을 찾아 인코더가 앞에 붙인 빈 소리를 뺀다.

python -X utf8 build/audio.py <곡 폴더> --목소리 <wav> --반주 <wav> [--말 <나레이션굽기가 낸 폴더>] [--박수 <박수.mp3>]

song.src.json에서 넷을 읽는다. 모두 소리 파일에 구워 두므로 게임은 따로 할 일이 없다.
  gain  {voice, back} 목소리와 반주를 저마다 키우거나 줄이는 만큼(dB). 노래마다 크기가 달라 치는 소리가 묻히거나 튀지 않게 맞춘다. 지금 구운 반주는 초록 -19.3, 알아요 -19.5, 긴급회의 -21.2 LUFS다.
        목소리는 두 귀를 하나로 합쳐 굽는다. 코러스가 두 귀로 퍼진 노래는 합치며 작아지니(긴급회의 0.6dB) 그만큼 voice를 덜 줄인다
  skip  [[앞, 뒤], …] 앞 박에서 뒤 박으로 건너뛴다(손이 오래 노는 간주를 줄인다). 앞뒤 울림이 닮은 박을 고르고, 마디 수로 떨어지게 한다
  talk  말로 먼저 들려주고 노래로 받아 부르는 자리. 말은 반주에(늘 들린다) 얹고, 이어서 가수가 그 대목을 부르는 목소리를 후렴에서 옮겨 온다(친 만큼만 들린다).
        bar와 sing.bar는 건너뛴 뒤의 마디 번호(한 박은 .25), bed는 그동안 반주를 낮추는 만큼(dB)이다. 자리는 talk.json에 적는다
  crowd [{from, to, gain}, …] 그 마디 동안 회의실의 박수를 반주 밑에 깐다. gain은 그 자리 반주보다 얼마나 작은지(dB)다
말소리는 라디오에서 나오는 결로 만들고 그동안 반주에 뚜껑을 덮는다. 마른 말소리를 그냥 얹으면 안내 방송으로 들린다(이름을 가린 듣기에서 4점, 이 짜임은 8점, 2026-12-25).
"""
import argparse, json, os, subprocess, tempfile, wave
import numpy as np

MARK, LEAD, HEAD, FADE = .1, .2, .008, .012      # 표시음, 그 뒤 빈 자리, 이어 붙일 때 박보다 먼저 들어가는 만큼, 겹치는 길이(초)
db = lambda x: 10 ** (x / 20)


def load(path, sr=None):
    if sr is None:
        w = wave.open(path); sr = w.getframerate(); return np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768, sr
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout; return np.frombuffer(r, np.float32).copy(), sr


def filt(x, sr, lo, hi, order=1):
    n = 1 << int(np.ceil(np.log2(len(x) + sr))); f = np.fft.rfftfreq(n, 1 / sr); p = 2 * order; h = 1 / np.sqrt(1 + (f / hi) ** (2 * p)); h *= f ** p / (f ** p + lo ** p) if lo else 1; return np.fft.irfft(np.fft.rfft(x, n) * h, n)[:len(x)]


def onset(x, sr):
    """말이 박에 얹히는 자리(초). ㅅ이나 ㅍ의 숨소리가 아니라 홀소리가 솟는 때다"""
    n = int(sr * .010); e = np.sqrt(np.convolve(filt(x, sr, 250, 2600, 2) ** 2, np.ones(n) / n, 'same')); return float(np.argmax(e > e[:int(sr * .30)].max() * .5)) / sr


def level(x): return np.sqrt((x[np.abs(x) > np.abs(x).max() * .06] ** 2).mean())


def press(x, sr, ratio=3, win=.010):
    w = int(sr * win); e = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, 'same') + 1e-9); return x * np.minimum(1.6, (e / level(x)) ** (1 / ratio - 1))


def hall(x, sr, wet, decay):
    """같은 방의 울림을 달아 두 귀로 편다"""
    out = []
    for ch in range(2):
        m = int(sr * 1.8); t = np.arange(m) / sr; ir = filt(np.random.default_rng(5 + ch).standard_normal(m) * np.exp(-t / decay) * (t > .02), sr, 260, 5200); ir /= np.sqrt((ir ** 2).sum()); y = np.concatenate([x, np.zeros(m)]); n = 1 << int(np.ceil(np.log2(len(y) + m))); out.append(y + wet * np.fft.irfft(np.fft.rfft(y, n) * np.fft.rfft(ir, n), n)[:len(y)])
    return np.stack(out, 1)


def under(back, sr, a, b, hi, close=.18, up=.06):
    """a에서 b까지 반주에 뚜껑을 덮는다. 닫는 것은 천천히, 여는 것은 빠르게"""
    i, j = int((a - close) * sr), int((b + up) * sr); low = np.stack([filt(back[max(0, i - sr):j + sr, c], sr, 0, hi, 2)[min(i, sr):][:j - i] for c in range(2)], 1); w = np.ones(j - i); n, m = int(close * sr), int(up * 2 * sr); w[:n] = np.sin(np.linspace(0, np.pi / 2, n)) ** 2; w[-m:] = np.cos(np.linspace(0, np.pi / 2, m)) ** 2; back[i:j] = back[i:j] * (1 - w)[:, None] + low * w[:, None]


def bed(back, sr, a, b, gain, ramp=.35):
    i, j, n = int((a - ramp) * sr), int((b + ramp) * sr), int(ramp * 2 * sr); w = np.full(j - i, db(gain)); w[:n] = db(np.linspace(0, gain, n)); w[-n:] = db(np.linspace(gain, 0, n)); back[i:j] *= w[:, None]


def add(track, x, sr, at): i = int(round(at * sr)); j = max(0, -i); n = min(len(x), len(track) - i); track[i + j:i + n] += x[j:n]


def lift(voice, sr, notes, beats, lead, line, text, bar):
    """후렴에서 그 대목을 부르는 목소리를 떼어 bar 마디로 옮긴다. 마디 안의 자리는 후렴 그대로다. 반 박 먼저 들어오는 대목은 다음 마디의 것으로 친다"""
    own = [n for n in notes if n['line'] == line]; ko = ''.join(n['ko'] for n in own); assert text in ko, f'{line}번 줄에 「{text}」가 없다'; run = own[ko.index(text):][:len(text)]; after = next((n['t'] for n in notes if n['t'] > run[-1]['t']), 1e9)
    a, z = run[0]['t'] - .055, min(run[-1]['t'] + run[-1]['dur'] + .10, after - .045); x = voice[int(a * sr):int(z * sr)].copy(); u, d = int(.018 * sr), int(.085 * sr); x[:u] *= np.linspace(0, 1, u); x[-d:] *= np.cos(np.linspace(0, np.pi / 2, d)) ** 2
    move = beats[bar] - beats[lead + 4 * int((np.interp(run[0]['t'], beats, np.arange(len(beats))) - lead) / 4 + .2)]; return x, a + move, [[round(n['t'] - n['off'] / 2 + move, 4), n['dur'], n['midi']] for n in run]


def talk(voice, back, sr, src, notes, beats, lead, folder):
    """말하고, 그 끝말이 박마다 멀어지며 메아리치는 사이에 가수가 들어온다"""
    out, song = [], voice[:, 0].copy()
    for q in src:
        x, _ = load(os.path.join(folder, q['say'] + '.wav'), sr); told = json.load(open(os.path.join(folder, q['say'] + '.json'), encoding='utf-8')); said = told['words']; bare = lambda s: ''.join(c for c in s if c.isalnum())
        assert bare(told['text']) == bare(''.join(w['text'] for w in said)) == bare(''.join(q['words'])), f"{q['say']}: 녹음한 말은 「{told['text']}」인데 노래에는 「{' '.join(q['words'])}」라고 적혀 있다. 말소리를 다시 굽거나 적은 말을 고친다"
        i = lead + int(4 * q['bar']); beat = (beats[i + 8] - beats[i]) / 8; start = beats[i] + q.get('late', 0) * beat - onset(x, sr); end = start + said[-1]['end']; low = q.get('bed', 0)
        y, at, sung = lift(song, sr, notes, beats, lead, q['sing']['line'], ''.join(q['words']).replace(' ', ''), lead + int(4 * q['sing']['bar'])); assert at > end - .1, f"{q['say']}: 말이 끝나기 전에 노래가 들어온다"; add(voice, y[:, None] * db(-2 - low / 2), sr, at)
        if low: bed(back, sr, start, at + len(y) / sr, low)
        around = back[int(start * sr):int(end * sr)]; loud = np.sqrt((around ** 2).mean()) * db(-1.8 - low / 3); s = press(filt(x, sr, 240, 4600), sr); s = np.tanh(s / level(s) * .55); s *= loud / level(s); under(back, sr, start + .10, end - .05, 1500); add(back, hall(s, sr, .20, .28), sr, start)
        w = s[int((said[-1]['start'] - .01) * sr):int((end - start + .06) * sr)].copy(); w[:200] *= np.linspace(0, 1, 200); w[-1500:] *= np.linspace(1, 0, 1500); w = filt(w, sr, 420, 2400)
        for k, a in enumerate((-8, -13, -18)):
            t = start + said[-1]['start'] - .01 + beat * (k + 1)
            if k and t > at - .1: break
            add(back, hall(w * db(a), sr, .5, .4) * ([1, .55], [.55, 1])[k % 2], sr, t)
        chars = [w['text'].strip('.,!?') for w in said]; heard = [round(start + w['start'] + (w['end'] - w['start']) * j / len(c), 3) for w, c in zip(said, chars) for j in range(len(c))]
        out.append({'say': q['say'], 'words': q['words'], 'at': round(start, 3), 'end': round(end, 3), 'heard': heard, 'notes': sung}); print('말', q['say'], round(start, 2), '~', round(end, 2), '노래', [n[0] for n in sung])
    return out


def crowd(back, sr, src, beats, lead, path):
    """여럿이 치는 박수를 두 귀에 다르게 펴서 깐다. 뜨는 것은 빠르게, 지는 것은 밴드가 멎는 만큼 빠르게"""
    x, _ = load(path, sr); x = filt(x, sr, 420, 5600)[int(.62 * sr):int(4.15 * sr)]; n = int(.5 * sr); u = np.sin(np.linspace(0, np.pi / 2, n))
    for q in src:
        a, b = (np.interp(lead + 4 * q[k], np.arange(len(beats)), beats) for k in ('from', 'to')); long = int((b - a + .16) * sr); out = []
        for turn in (0, len(x) // 2):
            y = np.zeros(long + len(x) * 2); i = 0; z = np.roll(x, -turn); z[:n] *= u; z[-n:] *= u[::-1]
            while i < long: y[i:i + len(z)] += z; i += len(z) - n
            out.append(y[n:n + long] if long + n < len(y) else y[:long])
        y = np.stack(out, 1); r, d = int(q.get('rise', .16) * sr), int(q.get('fall', .20) * sr); y[:r] *= np.linspace(0, 1, r)[:, None] ** 1.5; y[-d:] *= np.cos(np.linspace(0, np.pi / 2, d))[:, None] ** 2
        bed_ = back[int(a * sr):int(b * sr)]; y *= np.sqrt((bed_ ** 2).mean()) * db(q['gain']) / np.sqrt((y ** 2).mean()); add(back, y.astype(np.float32), sr, a); print('박수', round(float(a), 2), '~', round(float(b), 2))


def skip(x, sr, cuts):
    """앞 토막의 박에서 뒤 토막의 박으로 넘어간다. 길이는 꼭 (뒤 - 앞)만큼 준다"""
    for a, b in sorted(cuts, reverse=True):
        i, j, n = int(round((a - HEAD) * sr)), int(round((b - HEAD) * sr)), int(FADE * sr); u = np.sin(np.linspace(0, np.pi / 2, n))[:, None]; x = np.concatenate([x[:i], x[i:i + n] * u[::-1] + x[j:j + n] * u, x[j + n:]])
    return x


def moved(t, cuts):
    """건너뛴 뒤의 때. 건너뛴 자리 안이면 None. build/song.mjs의 when과 같은 셈이다"""
    back = 0
    for a, b in cuts:
        if t >= b - .02: back += b - a
        elif t >= a - .02: return None
    return t - back


def main():
    p = argparse.ArgumentParser(); p.add_argument('곡'); p.add_argument('--목소리', required=True); p.add_argument('--반주', required=True); p.add_argument('--말'); p.add_argument('--박수'); q = p.parse_args(); out = {}; here = lambda f: os.path.join(q.곡, f)
    src = json.load(open(here('song.src.json'), encoding='utf-8')); time = json.load(open(here('timing.json'), encoding='utf-8')); voice, sr = load(q.목소리); back, sb = load(q.반주); assert sr == sb; cuts = src.get('skip', []); gain = {'voice': 0, 'back': 0, **src.get('gain', {})}; voice = skip(voice.mean(1, keepdims=True) * db(gain['voice']), sr, cuts).copy(); back = skip(back * db(gain['back']), sr, cuts).copy()
    beats = [t for t in (moved(t, cuts) for t in time['beats']) if t is not None]
    if src.get('crowd'): crowd(back, sr, src['crowd'], beats, time['lead'], q.박수)
    if src.get('talk'):
        notes = [{**n, 't': moved(n['t'], cuts)} for n in time['notes']]
        json.dump(talk(voice, back, sr, src['talk'], notes, beats, time['lead'], q.말), open(here('talk.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for name, x, rate in (('vocal', voice, '72k'), ('back', back, '128k')):
        head = np.zeros((int(round((MARK + LEAD) * sr)), x.shape[1]), np.float32); k = int(round(MARK * sr)); n = int(sr * .004); head[k:k + n] = (.458 * np.hanning(n) * np.sign(np.sin(np.arange(n) * 2 * np.pi * 1000 / sr)))[:, None]; y = (np.clip(np.concatenate([head, x]), -1, 32767 / 32768) * 32768).astype(np.int16)
        with tempfile.TemporaryDirectory() as d:
            t = os.path.join(d, 'a.wav'); o = wave.open(t, 'wb'); o.setnchannels(y.shape[1]); o.setsampwidth(2); o.setframerate(sr); o.writeframes(y.tobytes()); o.close(); f = here(f'{name}.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t, '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', f], check=True); out[name] = f'{name}.mp3'; print(name, round(len(x) / sr, 2), '초', os.path.getsize(f))
    json.dump({**out, 'mark': MARK, 'lead': LEAD}, open(here('audio.json'), 'w', encoding='utf-8'))


main()
