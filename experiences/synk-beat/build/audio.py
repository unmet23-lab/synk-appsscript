"""떼어 낸 목소리와 반주를 게임이 트는 MP3 둘로 만든다. 맨 앞 0.1초에 짧은 표시음을, 0.3초부터 노래를 둔다. 게임은 표시음을 찾아 인코더가 앞에 붙인 빈 소리를 뺀다.

python -X utf8 build/audio.py <곡 폴더> --목소리 <wav> --반주 <wav> [--말 <나레이션굽기가 낸 폴더>]
말은 두 번 녹음한다: <이름>.wav는 문장을 이어서, <이름>p.wav는 같은 문장을 낱말마다 쉬며.

song.src.json에서 둘을 읽는다. 둘 다 노래가 아니라 소리 파일에 구워 두므로 게임은 따로 할 일이 없다.
  talk  후렴의 말을 노래보다 먼저 말로 한 번 들려준다. 먼저 하는 말은 반주에(늘 들린다), 따라 치는 말은 낱말마다 박에 맞춰 목소리에 둔다(친 만큼만 들린다). 자리는 talk.json에 적는다
  skip  [[앞, 뒤], …] 앞 마디 머리에서 뒤 마디 머리로 건너뛴다(손이 오래 노는 간주를 줄인다)
"""
import argparse, json, os, subprocess, tempfile, wave
import numpy as np

MARK, LEAD, HEAD, FADE = .1, .2, .008, .012      # 표시음, 그 뒤 빈 자리, 이어 붙일 때 마디 머리보다 먼저 들어가는 만큼, 겹치는 길이(초)


def load(path, sr=None):
    if sr is None:
        w = wave.open(path); sr = w.getframerate(); return np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768, sr
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout; return np.frombuffer(r, np.float32).copy(), sr


def onset(x, sr):
    """말이 박에 얹히는 자리(초). ㅅ이나 ㅍ의 숨소리가 아니라 홀소리가 솟는 때다"""
    n = int(sr * .010); f = np.fft.rfftfreq(1 << 16, 1 / sr); s = np.fft.rfft(x, 1 << 16) if len(x) <= 1 << 16 else None
    y = np.fft.irfft(s * ((f > 250) & (f < 2600)), 1 << 16)[:len(x)] if s is not None else x; e = np.sqrt(np.convolve(y ** 2, np.ones(n) / n, 'same')); top = e[:int(sr * .30)].max(); return float(np.argmax(e > top * .5)) / sr


def tilt(x, sr):
    """소리의 결: 1/3 옥타브마다의 크기(dB). 소리가 난 자리만 센다"""
    n = 4096; k = len(x) // n; f = np.abs(np.fft.rfft(x[:k * n].reshape(k, n) * np.hanning(n), axis=1)) ** 2; e = f.sum(1); m = f[e > e.max() * .02].mean(0); hz = np.fft.rfftfreq(n, 1 / sr); c = 100 * 2 ** (np.arange(0, 22) / 3); g = np.array([10 * np.log10(m[(hz >= q / 1.12) & (hz <= q * 1.12)].mean() + 1e-12) for q in c]); return c, g - g[6:14].mean()


def level(x): return np.sqrt((x[np.abs(x) > np.abs(x).max() * .06] ** 2).mean())


def seat(x, sr, like, beat, wide):
    """말소리를 노래 속에 앉힌다. 노래한 목소리의 결과 크기에 맞추고, 고르게 누르고, 같은 방의 울림과 반 박 뒤의 메아리를 단다"""
    c, want = like['tilt']; _, have = tilt(x, sr); g = np.clip((want - have) * .8, -10, 7); n = 1 << int(np.ceil(np.log2(len(x) + sr))); hz = np.fft.rfftfreq(n, 1 / sr); y = np.fft.irfft(np.fft.rfft(x, n) * 10 ** (np.interp(np.log2(np.maximum(hz, 40)), np.log2(c), g, g[0] - 8, g[-1]) / 20) * np.clip((hz - 90) / 60, 0, 1), n)[:len(x)]
    w = int(sr * .012); e = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same') + 1e-9); top = level(y); y = y * np.minimum(1, (e / top) ** (1 / 2.6 - 1)) if top else y; y *= like['level'] / level(y); tail = np.concatenate([y, np.zeros(int(sr * 1.6))]); out = []
    for ch in range(2 if wide else 1):
        r = np.random.default_rng(11 + ch); m = int(sr * 1.5); t = np.arange(m) / sr; ir = r.standard_normal(m) * np.exp(-t / .21) * np.clip((t - .018) / .012, 0, 1); q = np.fft.rfft(ir, 1 << 17); f = np.fft.rfftfreq(1 << 17, 1 / sr); ir = np.fft.irfft(q * np.clip((f - 220) / 200, 0, 1) / (1 + (f / 4200) ** 2), 1 << 17)[:m]; ir /= np.sqrt((ir ** 2).sum()); k = 1 << int(np.ceil(np.log2(len(tail) + m)))
        wet = np.fft.irfft(np.fft.rfft(tail, k) * np.fft.rfft(ir, k), k)[:len(tail)]; d = np.zeros_like(tail); step = int(round(beat / 2 * sr))
        for j, a in enumerate((.20, .085)): i = step * (j + 1); d[i:] += tail[:-i] * a
        q = np.fft.rfft(d); f = np.fft.rfftfreq(len(d), 1 / sr); d = np.fft.irfft(q / (1 + (f / 2300) ** 2), len(d)); out.append(tail + wet * .30 + d)
    return np.stack(out, 1)


def cut(x, sr, a, b, up=.006, down=.025):
    y = x[int(max(0, a) * sr):int(b * sr)].copy(); u, d = int(up * sr), int(down * sr); y[:u] *= np.linspace(0, 1, u); y[-d:] *= np.linspace(1, 0, d); return y


def add(track, x, sr, at): i = int(round(at * sr)); j = max(0, -i); n = min(len(x), len(track) - i); track[i + j:i + n] += x[j:n]


def talk(voice, back, sr, src, beats, lead, folder):
    """먼저 하는 말은 반주에, 따라 치는 말은 목소리에 얹고 자리를 돌려준다. 따라 치는 말은 쉼을 두고 한 번에 녹음한 것에서 낱말을 떼어 온다"""
    out, song = [], voice[:, 0]; like = {'tilt': tilt(song, sr), 'level': level(song[np.abs(song) > .01])}; said_ = lambda n: (load(os.path.join(folder, n + '.wav'), sr)[0], json.load(open(os.path.join(folder, n + '.json'), encoding='utf-8'))['words'])
    for q in src:
        x, said = said_(q['say']); i0 = lead + 4 * q['bar']; bar, beat = beats[i0], (beats[i0 + 8] - beats[i0]) / 8; start = bar - onset(x, sr); end = start + said[-1]['end']
        a, b, r = int((start - .25) * sr), int((end + .5) * sr), int(.25 * sr); duck = np.full(b - a, 10 ** (-2.6 / 20)); duck[:r] = np.linspace(1, duck[r], r); duck[-2 * r:] = np.linspace(duck[r], 1, 2 * r); back[a:b] *= duck[:, None]; add(back, seat(x, sr, like, beat, True), sr, start)
        chars = [w['text'].strip('.,!?') for w in said]; heard = [round(start + w['start'] + (w['end'] - w['start']) * j / len(c), 3) for w, c in zip(said, chars) for j in range(len(c))]; y, cuts = said_(q['say'] + 'p'); taps, k = [], 0
        for i, word in enumerate(q['words']):                          # 두 낱말을 한 젤리에 담기도 한다
            parts = cuts[k:k + len(word.split())]; k += len(parts); w = cut(y, sr, parts[0]['start'] - .03, min((cuts[k]['start'] if k < len(cuts) else 99) - .01, parts[-1]['end'] + .10, len(y) / sr), down=.05); t = beats[i0 + 4 + (q.get('beats') or range(9))[i]]; add(voice, seat(w, sr, like, beat, False), sr, t - onset(w, sr)); taps.append(round(t, 4))
        assert k == len(cuts), q['say']; out.append({'say': q['say'], 'words': q['words'], 'at': round(start, 3), 'end': round(end, 3), 'heard': heard, 'taps': taps}); print('말', q['say'], round(start, 2), '~', round(end, 2), '치기', taps)
    return out


def skip(x, sr, cuts):
    """앞 토막의 마디 머리에서 뒤 토막의 마디 머리로 넘어간다. 길이는 꼭 (뒤 - 앞)만큼 준다"""
    for a, b in sorted(cuts, reverse=True):
        i, j, n = int(round((a - HEAD) * sr)), int(round((b - HEAD) * sr)), int(FADE * sr); u = np.sin(np.linspace(0, np.pi / 2, n))[:, None]; x = np.concatenate([x[:i], x[i:i + n] * u[::-1] + x[j:j + n] * u, x[j + n:]])
    return x


def main():
    p = argparse.ArgumentParser(); p.add_argument('곡'); p.add_argument('--목소리', required=True); p.add_argument('--반주', required=True); p.add_argument('--말'); q = p.parse_args(); out = {}
    src = json.load(open(os.path.join(q.곡, 'song.src.json'), encoding='utf-8')); time = json.load(open(os.path.join(q.곡, 'timing.json'), encoding='utf-8')); voice, sr = load(q.목소리); back, sb = load(q.반주); assert sr == sb; voice = voice.mean(1, keepdims=True).copy(); back = back.copy()
    if src.get('talk'): json.dump(talk(voice, back, sr, src['talk'], time['beats'], time['lead'], q.말), open(os.path.join(q.곡, 'talk.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for name, x, rate in (('vocal', voice, '72k'), ('back', back, '128k')):
        x = skip(x, sr, src.get('skip', [])); head = np.zeros((int(round((MARK + LEAD) * sr)), x.shape[1]), np.float32); k = int(round(MARK * sr)); n = int(sr * .004); head[k:k + n] = (.458 * np.hanning(n) * np.sign(np.sin(np.arange(n) * 2 * np.pi * 1000 / sr)))[:, None]; y = (np.clip(np.concatenate([head, x]), -1, 32767 / 32768) * 32768).astype(np.int16)
        with tempfile.TemporaryDirectory() as d:
            t = os.path.join(d, 'a.wav'); o = wave.open(t, 'wb'); o.setnchannels(y.shape[1]); o.setsampwidth(2); o.setframerate(sr); o.writeframes(y.tobytes()); o.close(); f = os.path.join(q.곡, f'{name}.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t, '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', f], check=True); out[name] = f'{name}.mp3'; print(name, round(len(x) / sr, 2), '초', os.path.getsize(f))
    json.dump({**out, 'mark': MARK, 'lead': LEAD}, open(os.path.join(q.곡, 'audio.json'), 'w', encoding='utf-8'))


main()
