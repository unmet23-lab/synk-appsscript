"""노랫말 글자마다의 시각을 떼어 낸 목소리에서 잰다.

python -X utf8 build/timing.py <곡 폴더> --목소리 <wav> --반주 <wav> --빠르기 <어림 빠르기> [--거친 <rough.py의 답> --귀 <hear.py의 답>] [--그림 <폴더> --볼 <토막,…>]

1) 반주의 때림에 일정한 박 격자를 맞춘다(빠르기와 첫 박).
2) 목소리에서 홀소리가 솟는 자리를 찾는다. 노래에서 박으로 들리는 곳은 닿소리의 시작이 아니라 홀소리가 솟는 자리다.
3) 위스퍼가 준 거친 자리에서 시작해 이 노래의 목소리로 배운 정렬기(align.py)가 글자마다의 자리를 고른다. 곡 폴더의 hand.txt에 눈으로 읽어 적은 줄은 그 16분 자리를 쓰고, 둘 다 가장 가까운 솟는 때로 다듬는다. 모든 줄을 손으로 적었으면 --거친과 --귀, 곡 폴더의 cuts.json은 없어도 된다.
4) 곡 폴더에 timing.json(글자, 시각, 길이, 높이, 격자와의 차이)을 적는다. --그림을 주면 소리 그림 위에 고른 자리를 그어 준다.
"""
import argparse, hashlib, json, os, re, sys, wave
from itertools import groupby
import numpy as np
from scipy.signal import stft
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from align import KIND, align, choose, cues, phones

HOP = .0025
LEAN = .11        # 위스퍼의 귀는 소리를 이만큼 앞당겨 듣는다(「초록」에서 60~130ms)


def read(path):
    w = wave.open(path); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    if w.getnchannels() > 1: x = x.reshape(-1, w.getnchannels()).mean(1)
    return x, sr


def spectrum(x, sr, win=.02):
    n = int(sr * win); h = round(sr * HOP); f, t, z = stft(x, sr, nperseg=n, noverlap=n - h, nfft=2048, boundary='zeros', padded=True)
    return f, t, np.abs(z)


def bands(f, lo, hi, n):
    """로그 간격으로 나눈 세모 창"""
    c = np.geomspace(lo, hi, n + 2); m = np.zeros((n, len(f)))
    for i in range(n): m[i] = np.clip(np.minimum((f - c[i]) / (c[i + 1] - c[i]), (c[i + 2] - f) / (c[i + 2] - c[i + 1])), 0, None)
    return m / np.maximum(m.sum(1, keepdims=True), 1e-9)


def rise(level, k):
    """k칸 앞보다 얼마나 솟았나"""
    d = np.zeros_like(level); d[..., k:] = level[..., k:] - level[..., :-k]; return np.maximum(d, 0)


def smooth(v, n):
    k = np.hanning(n + 2)[1:-1]; return np.convolve(v, k / k.sum(), 'same')


def voice_rise(x, sr):
    """홀소리가 솟는 세기. 250~3500Hz의 여러 띠가 함께 커지는 곳이 높다"""
    f, t, z = spectrum(x, sr); m = bands(f, 250, 3600, 28); e = np.log10(m @ (z ** 2) + 1e-9) * 10
    floor = np.percentile(e, 99) - 48; e = np.maximum(e, floor); e = np.apply_along_axis(lambda v: smooth(v, 5), 1, e)
    v = rise(e, 8).mean(0)                                    # 20ms 앞과 견준다
    v = smooth(np.roll(v, -4), 5); loud = 10 * np.log10((z[(f > 200) & (f < 5000)] ** 2).sum(0) + 1e-9)
    return t, v / (np.percentile(v, 99) + 1e-9), loud


def drum_rise(x, sr):
    f, t, z = spectrum(x, sr); m = bands(f, 40, 9000, 32); e = np.log10(m @ (z ** 2) + 1e-7) * 10
    return t, smooth(rise(e, 4).mean(0), 3)


def first(x, sr, b):
    """네 박 가운데 어느 박이 마디의 첫 박인지의 점수 넷. 북은 첫 박과 셋째 박을 똑같이 세게 치기도 해서(「긴급회의」), 화음과 낮은 음과 소리의 결이 바뀌는 때를 본다"""
    f, t, z = stft(x, sr, nperseg=8192, noverlap=7168); z = np.abs(z); tone = lambda lo, hi: (lambda u: np.stack([z[u][np.round(12 * np.log2(f[u] / 440)).astype(int) % 12 == k].sum(0) for k in range(12)]))((f > lo) & (f < hi)); chord, low, grain = tone(60, 1800), tone(35, 160), np.log(z[(f > 150) & (f < 9000)] + 1e-3)
    def part(m, a, e): i, j = np.searchsorted(t, [a, e]); return m[:, i:max(j, i + 1)].mean(1)
    turn = lambda u, v: 1 - u @ v / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9); got = np.array([[turn(part(m, b[i - 2], b[i] - .02), part(m, b[i] + .03, b[i + 2])) for m in (chord, low)] + [np.abs(part(grain, b[i - 4], b[i] - .02) - part(grain, b[i] + .02, b[i + 4])).mean()] for i in range(4, len(b) - 5)])
    four = np.array([got[k::4].mean(0) for k in range(4)]); return (four / four.mean(0)).sum(1)


def beats(x, sr, guess):
    """한 박마다의 시각. 앞쪽 70초에서 빠르기와 첫 자리를 찾고, 거기서 얼마나 밀렸는지를 온 곡에서 한 번에 고른다. AI가 만든 노래는 빠르기가 곡 안에서 천천히 흐르고(「초록」은 78초부터 111.06에서 111.74까지, 「긴급회의」는 처음 108.5에서 끝 109.7까지 빨라진다), 말만 있는 들머리에는 따라갈 박이 없어서 앞에서부터 한 걸음씩 따라가면 길을 잃는다"""
    f, t, z = spectrum(x, sr); env = lambda lo, hi: smooth(rise(10 * np.log10((z[(f >= lo) & (f < hi)] ** 2).sum(0) + 1e-6), 4), 3); band = {'kick': env(35, 120), 'snare': env(180, 1200), 'hat': env(5000, 14000)}
    v = band['kick'] / band['kick'].std() + band['snare'] / band['snare'].std() + .6 * band['hat'] / band['hat'].std(); v = np.maximum(v - np.median(v), 0); end = t[-1] - .6
    def comb(p, off, a, b): k = np.arange(np.ceil((a - off) / p), np.floor((b - off) / p) + 1); return np.interp(off + k * p, t, v).mean()
    best = max((comb(60 / b, o, 0, 70), b, o) for b in np.arange(guess - .5, guess + .5, .02) for o in np.arange(0, 60 / guess, .004))
    for w, st, fi in ((.024, .003, .001), (.004, .0005, .0005)): _, B, O = best; best = max((comb(60 / b, o, 0, 70), b, o) for b in np.arange(B - w, B + w, st) for o in np.arange(O - .012, O + .012, fi))
    _, B, O = best; O %= 60 / B; p = 60 / B; k = np.arange(0, int((end - O) / p) + 1); q = O + k * p; step = .002; L = np.arange(-600, 601) * step
    s = np.array([np.interp(q + d, t, v) for d in L]).T; w = np.hanning(19)[1:-1]; s = np.apply_along_axis(lambda c: np.convolve(np.pad(c, 8, mode='edge'), w / w.sum(), 'valid'), 0, s); s = s / s.std(); s[int(np.argmin(abs(q - 35))), abs(L) > .1] = -1e9      # 박마다, 밀린 정도마다의 때림(둘레 열일곱 박을 함께 듣는다). 닻은 35초에 내린다
    go = np.arange(-3, 4); cost = .30 * go ** 2; score = s[0].copy(); came = np.zeros(s.shape, int); wide = len(L)
    for n in range(1, len(q)):                                 # 한 박에 6ms까지만 밀릴 수 있다
        ways = np.full((len(go), wide), -1e9)
        for a, g in enumerate(go): lo, hi = max(0, g), min(wide, wide + g); ways[a, lo:hi] = score[lo - g:hi - g] - cost[a]
        came[n] = np.argmax(ways, 0); score = ways[came[n], np.arange(wide)] + s[n]
    at = [int(np.argmax(score))]
    for n in range(len(q) - 1, 0, -1): at.append(at[-1] - go[came[n][at[-1]]])
    lag = L[np.array(at[::-1])]; w = np.hanning(27)[1:-1]; b = q + np.convolve(np.pad(lag, 12, mode='reflect', reflect_type='odd'), w / w.sum(), 'valid')
    for _ in range(2):                                         # 남은 어긋남을 한 번 더 재서 고르게 편다
        r = np.array([(c, max((np.interp(b[(b > c - 6) & (b < c + 6)] + e, t, v).mean() - (e / .05) ** 2, e) for e in np.arange(-.03, .0301, .001))[1]) for c in np.arange(4, end - 2, 4)]); w = np.hanning(7)[1:-1]; b = b + np.interp(b, r[:, 0], np.convolve(np.pad(r[:, 1], 2, mode='edge'), w / w.sum(), 'valid'))
    return 60 / np.median(np.diff(b)), b, r, first(x, sr, b)


def peaks(v, floor):
    i = np.flatnonzero((v[1:-1] > v[:-2]) & (v[1:-1] >= v[2:]) & (v[1:-1] > floor)) + 1; return i


def known(path, x, sr, guess):
    """박은 재는 데 오래 걸려 반주 곁에 적어 둔다(<반주>.beats.npz). 같은 이름이라도 소리나 어림 빠르기가 바뀌면 다시 잰다"""
    keep = path + '.beats.npz'; mark = hashlib.sha1(x.tobytes() + f'{sr} {guess}'.encode()).hexdigest(); old = {}
    if os.path.exists(keep):
        with np.load(keep) as z: old = dict(z)
    # 표시(e)를 적기 전에 잰 저장본은 지금 반주보다 나중에 썼고 빠르기도 맞을 때만 믿는다
    same = str(old['e']) == mark if 'e' in old else bool(old) and os.path.exists(path) and os.path.getmtime(keep) >= os.path.getmtime(path) and abs(float(old['a']) - guess) < 1
    if not same: old = dict(zip('abcde', (*beats(x, sr, guess), mark))); np.savez(keep, **old)
    return float(old['a']), old['b'], old['c'], old['d']


def pitch(x, sr):
    import parselmouth
    p = parselmouth.Sound(x.astype(np.float64), sr).to_pitch_ac(time_step=.01, pitch_floor=110, pitch_ceiling=900, voicing_threshold=.35)
    f = p.selected_array['frequency']; return p.xs(), np.where(f > 0, 69 + 12 * np.log2(np.maximum(f, 1) / 440), np.nan)


def picture(path, x, sr, a, b, notes, beat, rough=None):
    from PIL import Image, ImageDraw, ImageFont
    f, t, z = spectrum(x[int(a * sr):int(b * sr)], sr, .016); m = bands(f, 120, 7000, 150); e = 10 * np.log10(m @ (z ** 2) + 1e-9); hi = np.percentile(e, 99.6); g = np.clip((e - hi + 55) / 55, 0, 1)[::-1]
    px = 330; W = int((b - a) * px); im = Image.fromarray((255 - g * 235).astype(np.uint8)).resize((W, 300), Image.BILINEAR).convert('RGB'); out = Image.new('RGB', (W, 400), 'white'); out.paste(im, (0, 36)); d = ImageDraw.Draw(out)
    font = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 21); small = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 12)
    for k in range((len(beat) - 1) * 4):
        q = beat[k // 4] + (beat[k // 4 + 1] - beat[k // 4]) * (k % 4) / 4
        if a <= q < b: X = (q - a) * px; d.line([(X, 336), (X, 352 if k % 4 == 0 else 343)], fill=(0, 90, 220) if k % 4 == 0 else (120, 160, 230), width=2 if k % 16 == 0 else 1)
    y = x[int(a * sr):int(b * sr)]; n = len(y) // W; env = np.abs(y[:W * n].reshape(W, n)).max(1); env = env / max(env.max(), 1e-6)
    for i, v in enumerate(env): d.line([(i, 376 - v * 20), (i, 376 + v * 20)], fill=(90, 90, 90))
    for q in notes:
        if a <= q['t'] < b:
            X = (q['t'] - a) * px; d.line([(X, 30), (X, 398)], fill=(220, 30, 30), width=1); d.text((X + 2, 4), q['ko'], fill=(200, 20, 20) if q['rise'] > 0 else (0, 110, 190), font=font); d.text((X + 2, 354), f"{q['off']*1000:+.0f}", fill=(120, 20, 20), font=small)
    for r in rough or []:
        if a <= r < b: X = (r - a) * px; d.line([(X, 36), (X, 46)], fill=(0, 150, 90), width=2)
    out.save(path)


def read_hand(path, lines):
    """손으로 읽은 자리. 한 줄이 「<노랫말 줄 번호> <글자><마디>.<칸> …」이고, 적지 않은 줄은 기계가 고른다.
    노래가 아니라 말로 하는 대사는 박에 맞지 않는다. 그런 글자는 반 칸(대51.9.5)으로 적거나 뒤에 ~를 붙이면(반51.8~) 격자로 당기지 않고 목소리가 솟는 때를 그대로 쓴다.
    기계가 엉뚱한 봉우리를 고른 글자는 소리 그림에서 본 자리를 그 칸에서 벗어난 만큼(ms)으로 적는다(없52.0-44). 재지도 당기지도 않고 그 때를 쓴다"""
    out = {}
    for row in open(path, encoding='utf-8') if os.path.exists(path) else []:
        row = row.split('#')[0].split()
        if not row: continue
        li = int(row[0]); at = [re.fullmatch(r'(\D)(\d+)\.(\d+(?:\.5)?)(~|[+-]\d+)?', w) for w in row[1:]]; assert all(at), f'손으로 적은 {li}번째 줄에서 「{row[1 + at.index(None)]}」는 적는 법이 틀렸다'; assert ''.join(m[1] for m in at) == lines[li][1].replace(' ', ''), f'손으로 적은 {li}번째 줄이 노랫말과 다르다'
        out[li] = [(int(m[2]) * 16 + float(m[3]), '.' in m[3] or bool(m[4]), int(m[4]) / 1000 if m[4] and m[4] != '~' else None) for m in at]; assert all(b[0] > a[0] for a, b in zip(out[li], out[li][1:])), f'{li}번째 줄의 자리가 거꾸로 간다'
    return out


def settle(t, q, g):
    """16분 자리 g의 앞뒤 55ms에서 소리가 솟는 때와 그 세기. 또렷이 솟는 데가 없으면(앞 글자에서 이어지는 홀소리) 격자 그대로 둔다"""
    a, b = np.searchsorted(t, [g - .055, g + .055]); w = q[a - 1:b + 1]; pk = np.flatnonzero((w[1:-1] > w[:-2]) & (w[1:-1] >= w[2:])) + a
    s, h = max(((float(t[j]), float(q[j])) for j in pk), key=lambda o: o[1] - .9 * ((o[0] - g) / .035) ** 2, default=(g, 0)); return (s, h) if h > .5 else (g, 0.0)


def listen(t, v, fix, ph):
    """앞 글자에서 이어지는 홀소리라 제 닿소리의 솟음이 없던 글자는, 여러 띠가 함께 커지는 곡선에서 60ms 안의 봉우리를 한 번 더 찾는다. 터지거나 스치는 닿소리의 앞쪽 봉우리는 홀소리가 아니라 터지는 소리라 쓰지 않는다"""
    pk = peaks(v, .4); at = {k: s for k, (s, _) in fix.items()}
    for k, (g, h) in fix.items():
        if h > 0: continue
        own = [(float(v[j]) - .5 * ((t[j] - g) / .06) ** 2, float(t[j]), float(v[j])) for j in pk if abs(t[j] - g) < .06 and (t[j] > g - .01 or KIND.get(ph[k][0], 'soft') == 'soft') and all(abs(t[j] - at[n]) > .045 for n in (k - 1, k + 1) if n in at)]
        if own and max(own)[0] > .25: fix[k] = max(own)[1:]
    return fix


def learn(q, chars, lines, segs, at, ph, heads, beat, nears, tc, cue, r_, fix, quiet):
    """손으로 읽은 자리가 없는 줄은 위스퍼의 귀로 배운 정렬기가 고른다. 열에 하나쯤은 한 칸 밀리니(숨 쉬는 데의 앞뒤, 홀소리로 이어지는 글자) build/lines.py로 그려 눈으로 확인하고 hand.txt에 적는다"""
    ear = np.load(q.귀); ht, hy, cut_ = ear['t'], ear['y'].astype(np.float32), ear['at']; keep_ = np.ones(len(ht), bool)      # 토막끼리 겹친 칸은 앞 토막의 것만 쓴다
    for i in range(1, len(cut_) - 1): keep_[cut_[i]:cut_[i + 1]] &= ht[cut_[i]:cut_[i + 1]] > ht[cut_[i] - 1]
    ht, hy = ht[keep_] + LEAN, hy[keep_]; same = {}            # 되풀이되는 줄: 같은 노랫말이면 가락의 자리도 같다
    for li, (_, l) in enumerate(lines): same.setdefault(l, []).append([k_ for k_, c_ in enumerate(chars) if c_[1] == li])
    beat16 = lambda s_: np.interp(s_, beat, np.arange(len(beat))) * 4; sec16 = lambda g_: np.interp(np.asarray(g_) / 4, np.arange(len(beat)), beat)
    def mates(got):
        out = {}
        for rows in same.values():
            for a_ in rows:
                est = [beat16(got[b_]) + np.round(np.median(beat16(got[a_]) - beat16(got[b_]))) for b_ in rows if b_ is not a_]
                if est: out.update(zip(a_, sec16(np.mean(est, 0))))
        return out
    prior = np.array(at) + .10; sg = .11
    for turn in range(3):                                      # 어림 자리를 배우고, 솟는 자리를 고르고, 고른 자리로 다시 배운다
        rough_ = align(ht, hy, segs, prior, nears, r_, rounds=5 if turn == 0 else 3, sigma=sg, sharp=.05, pull=.3, bias=0.0, log=quiet, fixed=fix); got, power = choose(tc, cue, ph, rough_, nears, heads, fixed=fix); got, power = choose(tc, cue, ph, (rough_ + got) / 2, nears, heads, fixed=fix, mates=mates(got)); o_ = (got - nears(got)) * 1000
        print(f'{turn + 1}번째: 격자와의 차이 흩어짐 {np.std(o_):.0f}ms, 25ms 안 {np.mean(abs(o_) < 25):.2f}, 세기 {power.mean():.2f}, 앞 번과 달라진 글자 {int((abs(got - prior) > .03).sum())}'); prior = got.copy(); sg = .07
    return list(zip(got, power))


def main():
    p = argparse.ArgumentParser(); p.add_argument('곡'); p.add_argument('--목소리', required=True); p.add_argument('--반주', required=True); p.add_argument('--거친'); p.add_argument('--빠르기', type=float, required=True); p.add_argument('--그림'); p.add_argument('--볼', default=''); p.add_argument('--귀')
    q = p.parse_args(); vx, sr = read(q.목소리); bx, bsr = read(q.반주)
    bpm, beat, lag, four = known(q.반주, bx, bsr, q.빠르기); lead = int(np.argmax(four)); six = 60 / bpm / 4
    print(f'빠르기 {bpm:.3f}, 첫 박 {beat[0]:.4f}초, 마디의 첫 박은 {lead}번째(점수 {[round(float(x), 2) for x in four]}), 흐름(ms)', [round(float(d) * 1000) for _, d in lag[::4]])
    grid_t = np.concatenate([beat[:-1, None] + np.diff(beat)[:, None] * np.arange(4) / 4]).ravel()
    def near(s): k = int(np.argmin(abs(grid_t - s))); return grid_t[k], k
    lines = []; sec = None
    for l in open(os.path.join(q.곡, 'lyrics.txt'), encoding='utf-8').read().split('\n'):
        l = l.strip()
        if l.startswith('#'): continue
        if l.startswith('['): sec = l[1:-1]
        elif l: lines.append((sec, l))
    chars = [(si, li, wi, c) for li, (si, l) in enumerate(lines) for wi, w in enumerate(l.split()) for c in w]; hand = read_hand(os.path.join(q.곡, 'hand.txt'), lines); own = [k_ - next(j for j in range(k_ + 1) if chars[j][1] == li) for k_, (_, li, _, _) in enumerate(chars)]; place = lambda g_: float(np.interp(g_ + lead * 4, np.arange(len(grid_t)), grid_t)); whole = len(hand) == len(lines)
    if whole: rough = [(c, place(hand[li][own[k_]][0])) for k_, (_, li, _, c) in enumerate(chars)]
    else: rough = [(w['글'], w['시작']) for w in json.load(open(q.거친, encoding='utf-8'))]
    assert [c for *_, c in chars] == [c for c, _ in rough], '정렬 결과의 글자가 노랫말과 다르다'
    t, v, loud = voice_rise(vx, sr); at = [r for _, r in rough]; cut_ = os.path.join(q.곡, 'cuts.json'); segs = []; heads = set(); ph = []; k = 0
    if whole: cuts = []; tokens = [[w for _, l in g for w in l.split()] for _, g in groupby(lines, key=lambda l: l[0])]      # 받아쓰기를 쓰지 않으니 구간마다 한 토막이면 된다
    elif os.path.exists(cut_): cuts = json.load(open(cut_, encoding='utf-8')); tokens = [[w for s, l in lines if s in c['sec'] for w in l.split()] for c in cuts]
    else: sys.exit(f'{cut_}이 없다. 받아쓰기로 재려면 토막마다 구간과 앞뒤 초를 적는다: [{{"sec": ["verse1"], "from": 18.8, "to": 36.4}}, …]. 모든 줄을 hand.txt에 적었으면 없어도 된다')
    for i, words in enumerate(tokens):
        n = sum(map(len, words)); heads.add(k); ph += phones(words)
        if cuts:
            c = cuts[i]; segs.append({'from': c['from'] - .3, 'to': c['to'] + .2, 'words': words})
            if chars[k][1] not in hand: at[k] = at[k + 1] - .25 if n > 1 else float(np.clip(at[k], c['from'], c['to'] - .1))      # 토막의 첫 글자는 위스퍼가 토막 처음에 붙여 버려 믿을 수 없다
        k += n
    assert k == len(chars), f'cuts.json의 구간이 노랫말의 구간과 다르다(글자 {k}와 {len(chars)})'
    nears = lambda s_: grid_t[np.clip(np.searchsorted(grid_t, np.asarray(s_) - np.median(np.diff(grid_t)) / 2), 0, len(grid_t) - 1)]
    f_, tc, z_ = spectrum(vx, sr, .012); cue = cues(tc, z_, f_, t, v); r_ = lambda s_: np.interp(s_, t, v); quiet = lambda *_: None
    fix = {}
    for k_, (_, li, _, c_) in enumerate(chars):                 # 손으로 읽은 16분 자리 둘레에서 소리가 솟는 때를 고른다
        if li in hand: g_ = place(hand[li][own[k_]][0]); fix[k_] = settle(tc, cue['stop' if k_ in heads else KIND.get(ph[k_][0], 'soft')], g_)
    fix = listen(t, v, fix, ph)
    for k_ in fix:                                              # 눈으로 보고 정한 자리
        g_, _, seen = hand[chars[k_][1]][own[k_]]
        if seen is not None: fix[k_] = (place(g_) + seen, 1.0)
    if len(fix) == len(chars): got = [fix[k_] for k_ in range(len(chars))]
    else: got = learn(q, chars, lines, segs, at, ph, heads, beat, nears, tc, cue, r_, {k_: s_ for k_, (s_, _) in fix.items()}, quiet)
    pt, pm = pitch(vx, sr); notes = []
    for k, ((s, li, wi, c), (tm, h)) in enumerate(zip(chars, got)):
        gt, g = near(tm); free = li in hand and hand[li][own[k]][1]; gt = tm if free else gt    # 말로 하는 대사는 목소리 그대로 친다
        notes.append({'i': k, 'ko': c, 'sec': s, 'line': li, 'word': wi, 't': round(float(tm), 4), 'grid': g - lead * 4, 'off': round(float(tm - gt), 4), 'rise': round(float(h), 2)})
    for k, n in enumerate(notes):
        nxt = notes[k + 1]['t'] if k + 1 < len(notes) else n['t'] + 2; a, b = np.searchsorted(t, [n['t'] + .04, nxt]); peak = loud[a:max(a + 8, min(b, a + 60))].max(); quiet = np.flatnonzero(loud[a:b] < peak - 22); end = t[a + quiet[0]] if len(quiet) else nxt
        n['dur'] = round(float(min(end, nxt) - n['t']), 3); w = pm[(pt > n['t'] + .02) & (pt < n['t'] + min(n['dur'], .4))]; w = w[~np.isnan(w)]; n['midi'] = round(float(np.median(w)), 1) if len(w) > 2 else None
    o = np.array([n['off'] for n in notes if n['rise'] > .6]) * 1000; print(f"글자 {len(notes)}, 또렷하게 솟은 글자 {len(o)}, 격자와의 차이 가운데 {np.median(o):+.0f}ms, 흩어짐 {np.std(o):.0f}ms, 20ms 넘게 벗어난 글자 {int((abs(o - np.median(o)) > 20).sum())}")
    json.dump({'bpm': round(float(bpm), 3), 'beats': [round(float(b), 4) for b in beat], 'lead': lead, 'seconds': round(len(vx) / sr, 2), 'lines': [{'sec': s, 'ko': l} for s, l in lines], 'notes': notes}, open(os.path.join(q.곡, 'timing.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    if q.그림:
        os.makedirs(q.그림, exist_ok=True); want = q.볼.split(',') if q.볼 else [l[0] for l in lines]; k = 0
        for li, (sec_, l) in enumerate(lines):
            own = [n for n in notes if n['line'] == li]
            if sec_ in want: picture(os.path.join(q.그림, f'{li:02d}.png'), vx, sr, max(own[0]['t'] - .25, 0), own[-1]['t'] + max(.45, own[-1]['dur']) + .1, notes, beat, at); k += 1
        print('그림', k)


if __name__ == '__main__': main()
