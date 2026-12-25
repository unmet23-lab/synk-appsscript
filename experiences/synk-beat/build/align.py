"""이 노래의 목소리로 직접 배우는 작은 정렬기. 큰 정렬기는 말로 배운 것이라 노래에서 음절을 하나씩 건너뛴다.

두 걸음이다. align()은 어느 소리가 어디쯤인지(차례와 어림 자리)를 정하고, choose()는 그 둘레에서 닿소리의 꼴이 맞는 솟는 자리를 하나씩 고른다.

글자를 첫소리, 가운뎃소리, 끝소리로 나누고 소리마다 정규분포 하나를 둔다. 위스퍼가 준 거친 자리에서 시작해 「배우고, 다시 놓고」를 되풀이한다(몬트리올 정렬기가 하는 일을 한 사람 목소리에 맞춘 것).
가운뎃소리로 드는 순간에는 셋을 더 본다: 거친 자리와의 거리, 16분 격자와의 거리, 홀소리가 솟는 세기.
"""
import numpy as np

HOP = .005
FIRST = ['k', 'K', 'n', 't', 'T', 'l', 'm', 'p', 'P', 's', 's', '', 'j', 'J', 'C', 'X', 'H', 'F', 'h']          # ㅋㅌㅍㅊ은 바람소리가 길어 따로
MID = ['a', 'e', 'ya', 'e', 'v', 'e', 'yv', 'e', 'o', 'wa', 'we', 'we', 'yo', 'u', 'wv', 'we', 'wi', 'yu', 'U', 'Ui', 'i']
LAST = ['', 'q', 'q', 'q', 'N', 'N', 'N', 'q', 'L', 'q', 'M', 'L', 'L', 'L', 'q', 'L', 'M', 'q', 'q', 'q', 'q', 'G', 'q', 'q', 'q', 'q', 'q', 'q']

# 받침 뒤에 홀소리가 올 때 남는 끝소리와 넘어가는 첫소리. 키는 받침의 차례(ㄱ 1 … ㅎ 27)다. ㅇ(21)은 넘어가지 않고 ㅎ은 사라진다
OVER = {1: ('', 'k'), 2: ('', 'K'), 3: ('q', 's'), 4: ('', 'n'), 5: ('N', 'j'), 6: ('', 'n'), 7: ('', 't'), 8: ('', 'l'), 9: ('L', 'k'), 10: ('L', 'm'), 11: ('L', 'p'), 12: ('L', 's'), 13: ('L', 'H'), 14: ('L', 'F'), 15: ('', 'l'), 16: ('', 'm'), 17: ('', 'p'), 18: ('q', 's'), 19: ('', 's'), 20: ('', 's'), 22: ('', 'j'), 23: ('', 'C'), 24: ('', 'X'), 25: ('', 'H'), 26: ('', 'F'), 27: ('', '')}


def phones(words):
    """낱말들을 소리로. 받침 뒤에 홀소리가 오면 받침이 넘어간다. 답: 글자마다 [첫소리, 미끄럼, 홀소리, 끝소리]"""
    out = []
    for w in words:
        c = [((ord(x) - 0xAC00) // 588, (ord(x) - 0xAC00) % 588 // 28, (ord(x) - 0xAC00) % 28) for x in w]; got = []
        for i, (a, b, d) in enumerate(c):
            v = MID[b]; glide = v[0] if len(v) > 1 and v[0] in 'yw' else ''; core = v[-1] if v != 'Ui' else 'U'; got.append([FIRST[a], glide, core, LAST[d]])
        for i in range(len(c) - 1):                             # 이어 소리 내기: 밥을 → 바블, 앞에 → 아페, 좋은 → 조은, 같이 → 가치
            if c[i + 1][0] == 11 and c[i][2] in OVER: stay, go = OVER[c[i][2]]; got[i][3] = stay; got[i + 1][0] = {'t': 'j', 'H': 'C'}.get(go, go) if c[i + 1][1] == 20 else go
        out += got
    return out


def states(ph, starts):
    """소리 줄을 상태 줄로: (이름, 글자, 가장 짧은 칸 수, 건너뛰어도 되나)"""
    s = [('sil', -1, 1, True)]
    for i, (a, g, v, z) in enumerate(ph):
        if i: s.append(('sil', -1, 1, True))                     # 노래는 낱말 가운데서도 숨을 쉰다
        if a: s.append((a, i, 3 if a in 'nmlktpKTP' else 5, False))
        if g: s.append((g, i, 2, False))
        s.append((v, i, 9, False))
        if z: s.append((z, i, 3, z == 'q'))
    s.append(('sil', -1, 1, True)); return s


def viterbi(y, st, model, enter, a, b, when, clock):
    """enter[글자] = 칸마다 그 글자의 홀소리로 드는 덤. when[글자] = 거친 초. 그 앞뒤 0.9초 안의 상태만 본다"""
    T = b - a; rows = []                                        # 가장 짧은 길이는 상태를 그만큼 늘어놓아 지킨다
    for k, (name, i, least, skip) in enumerate(st):
        for q in range(least): rows.append((name, i, k, q == 0, q == least - 1, skip))
    S = len(rows); emit = {n: model(n, y[a:b]) for n in {r[0] for r in rows}}; E = np.stack([emit[r[0]] for r in rows], 1)
    head = np.array([r[3] for r in rows]); tail = np.array([r[4] for r in rows]); ks = np.array([r[2] for r in rows]); first = np.flatnonzero(head); last = np.flatnonzero(tail)
    core = {}                                                   # 홀소리(또는 그 앞 미끄럼)로 드는 첫 칸
    for k, (name, i, _, _) in enumerate(st):
        if i >= 0 and name in 'aeouvUi' and i not in core: core[i] = first[k]
    ent = np.zeros((T, S)); 
    for i, s in core.items(): ent[:, s] = enter[i][a:b]
    D = np.full(S, -1e9); D[first[0]] = E[0, first[0]]
    if st[0][3]: D[first[1]] = E[0, first[1]] + ent[0, first[1]]
    P = np.zeros((T, S), np.int32); idx = np.arange(S); prev = np.maximum(idx - 1, 0); jump = np.full(S, -1)
    for k in range(2, len(st)):
        if st[k - 1][3]: jump[first[k]] = last[k - 2]
    has = jump >= 0; jj = np.where(has, jump, 0); own = [r[1] for r in rows]; pos = np.zeros(S); seen = when[0] - .6      # 상태마다의 거친 때
    for s in range(S): seen = when[own[s]] if own[s] >= 0 else seen; pos[s] = seen
    pos[-1] = when[len(when) - 1] + .6; now = clock[a:b]; lo = np.maximum(np.minimum(np.searchsorted(pos, now - .9), S - 2) - 60, 0); hi = np.minimum(np.searchsorted(pos, now + .9) + 30, S)        # 긴 쉼 앞뒤의 글자까지는 늘 남겨 둔다
    for t in range(1, T):
        u, w_ = lo[t], min(hi[t], S); stay = np.where(tail[u:w_], D[u:w_], -1e9); step = D[prev[u:w_]]
        if u == 0: step = step.copy(); step[0] = -1e9
        hop = np.where(has[u:w_], D[jj[u:w_]] - .5, -1e9); up = step >= hop; go = np.where(up, step, hop) + ent[t, u:w_]; w = go > stay; new = np.full(S, -1e9); new[u:w_] = np.where(w, go, stay) + E[t, u:w_]; P[t, u:w_] = np.where(w, np.where(up, prev[u:w_], jj[u:w_]), idx[u:w_]); D = new
    s = S - 1 if D[S - 1] > D[last[-2]] else last[-2]; best = float(D.max() / T); path = np.zeros(T, np.int32)
    for t in range(T - 1, -1, -1): path[t] = s; s = P[t, s]
    return rows, path, core, best


def align(t, y, segs, rough, near, rise, rounds=9, sigma=.11, log=print, fixed=None, sharp=.10, pull=1.0, bias=-.035, soft=14):
    """t, y: 칸마다의 때와 특징(hear.py의 귀). segs: [{'from','to','words':[…]}]. rough: 글자마다의 거친 초(모든 토막을 이은 차례). near(초) → 격자 자리. rise(초들) → 솟는 세기. 답: 글자마다 홀소리로 드는 초"""
    y = np.asarray(y, float); mu = y.mean(0); sd = y.std(0); y = (y - mu) / sd; n = len(t); grid = np.abs(t - near(t)); r_ = np.minimum(rise(t), 1.2); at = np.array(rough, float); items = []; base = 0; fixed = fixed or {}
    for g in segs:
        ph = phones(g['words']); starts = []; 
        for w in g['words']: starts += [True] + [False] * (len(w) - 1)
        items.append((int(np.searchsorted(t, g['from'])), min(int(np.searchsorted(t, g['to'])), n - 1), states(ph, starts), base, len(ph), ph)); base += len(ph)
    G = {}; whole = (y.mean(0), y.var(0))
    def learn(frames):
        G.clear()
        for name, ix in frames.items():
            q = y[np.concatenate(ix)]; c = len(q); k = soft; m = (q.sum(0) + k * whole[0] * .3) / (c + k * .3); v = (((q - m) ** 2).sum(0) + k * whole[1] * .6) / (c + k); G[name] = (m, np.maximum(v, .06))
    def model(name, q):
        m, v = G.get(name, whole); return -.5 * (((q - m) ** 2 / v) + np.log(v)).sum(1) * sharp       # 칸끼리 얽힌 만큼 세기를 낮춘다
    frames = {}
    for a, b, st, base, cnt, ph in items:                       # 처음에는 거친 자리로 소리를 나눈다
        for i in range(cnt):
            s = at[base + i]; e = at[base + i + 1] if i + 1 < cnt else s + .4; c, g, v, z = ph[i]
            def put(name, u, w):
                ix = np.arange(max(a, int(np.searchsorted(t, u))), min(b, int(np.searchsorted(t, w))))
                if len(ix): frames.setdefault(name, []).append(ix)
            if c: put(c, s - .06, s)
            if g: put(g, s, s + .03)
            cut = s + (e - s) * (.7 if z else .85); put(v, s + (.03 if g else .0), min(cut, s + .35))
            if z: put(z, cut, min(e - .03, s + .5))
        put('sil', t[a], max(t[a] + .05, at[base] - .15))
    learn(frames); got = at.copy()
    for it in range(rounds):
        frames = {}; score = 0; last_ = []; sg = sigma if it > 1 else sigma * .7
        for a, b, st, base, cnt, ph in items:
            enter = np.zeros((cnt, n)); w = np.minimum((grid / .03) ** 2 * .35, 1.3) * pull
            for i in range(cnt):
                k = base + i; d = (t - at[k] - bias) / sg; enter[i] = -np.minimum(d * d * .5, 9 + np.abs(d)) - w + 1.8 * r_
                if k in fixed: enter[i] = np.where(abs(t - fixed[k]) < .012, 30, -60)
            rows, path, core, sc = viterbi(y, st, model, enter, a, b, [at[base + i] + bias for i in range(cnt)], t); score += sc
            last_.append((a, b, path, rows, base))
            for i, s in core.items(): got[base + i] = t[a + int(np.argmax(path == s))]
            for s in range(len(rows)):
                ix = np.flatnonzero(path == s)
                if len(ix): frames.setdefault(rows[s][0], []).append(ix + a)
        learn(frames); kept = last_; log(f'{it + 1}번째: 점수 {score / len(items):.3f}, 거친 자리와의 차이 가운데 {np.median(got - at) * 1000:+.0f}ms, 흩어짐 {np.std(got - at) * 1000:.0f}ms, 격자와의 차이 흩어짐 {np.std(got - near(got)) * 1000:.0f}ms')
    align.path = [(t[a:b], [(rows_[p_][0], rows_[p_][1] + base_) for p_ in path_]) for (a, b, path_, rows_, base_) in kept]; return got


# ── 둘째 걸음: 솟는 자리 고르기 ──
KIND = {**dict.fromkeys(['s', 'j', 'C', 'J', 'X', 'H', 'F'], 'noise'), **dict.fromkeys(['k', 'K', 't', 'T', 'p', 'P'], 'stop')}


def cues(t, z, f, tv, v):
    """때마다 「바람 소리 뒤에 홀소리가 솟는 꼴」, 「막혔다 터지는 꼴」, 「이어지며 빛깔이 바뀌는 꼴」의 세기. ㅅㅈㅊㅋㅌㅍ는 첫째, ㄱㄷㅂ는 둘째, 나머지는 셋째로 본다"""
    p = z ** 2; hop = t[1] - t[0]; band = lambda a, b: 10 * np.log10(p[(f >= a) & (f < b)].sum(0) + 1e-9); unit = lambda q: np.clip((q - np.percentile(q, 99) + 45) / 45, 0, 1)
    c = np.geomspace(150, 8000, 42); m = np.stack([np.clip(np.minimum((f - c[i]) / (c[i + 1] - c[i]), (c[i + 2] - f) / (c[i + 2] - c[i + 1])), 0, None) for i in range(40)]); m /= np.maximum(m.sum(1, keepdims=True), 1e-9); e = 10 * np.log10(m @ p + 1e-9); e = np.maximum(e, np.percentile(e, 99) - 50); k = np.hanning(9)[1:-1]; k /= k.sum(); e = np.apply_along_axis(lambda q: np.convolve(q, k, 'same'), 1, e)
    w = max(1, round(.025 / hop)); flux = np.zeros(e.shape[1]); flux[w:-w] = np.abs(e[:, 2 * w:] - e[:, :-2 * w]).mean(0); flux /= np.percentile(flux, 95); hi = unit(band(5000, 11000)); mid = unit(band(200, 4000))
    def win(q, a, b, how):
        n = len(q); A, B = round(a / hop), round(b / hop); q = np.lib.stride_tricks.sliding_window_view(np.pad(q, (max(0, -A), max(0, B)), mode='edge'), B - A); q = q[A:] if A > 0 else q; q = getattr(q, how)(1); return q[:n] if len(q) >= n else np.pad(q, (0, n - len(q)), mode='edge')
    noise = win(hi, -.075, -.005, 'max') - win(hi, .03, .09, 'mean'); dip = win(mid, .01, .07, 'mean') - win(mid, -.075, -.004, 'min'); r = np.interp(t, tv, np.minimum(v, 1.3)); fl = np.minimum(flux, 1.3)
    return {'noise': .9 * np.minimum(r, 1.1) + .35 * fl + 1.5 * np.clip(noise, -.2, .8) + .6 * np.clip(dip, 0, .8), 'stop': 1.1 * np.minimum(r, 1.1) + .35 * fl + 1.4 * np.clip(dip, 0, .8) - .5 * np.clip(noise - .35, 0, 1), 'soft': .7 * np.minimum(r, 1.0) + .75 * fl - .5 * np.clip(noise - .3, 0, 1) - .25 * np.clip(dip - .4, 0, 1)}


def choose(t, cue, ph, got, near, heads=(), pull=.6, sigma=.06, wide=.15, fixed=None, mates=None):
    """got: 어림 자리. heads: 토막의 첫 글자들. fixed: {글자: 초}. mates: {글자: 같은 노랫말이 되풀이되는 자리에서 짐작한 초}. 답: 자리와 그 자리의 세기"""
    cand, fixed, mates = [], fixed or {}, mates or {}
    for i, g in enumerate(got):
        if i in fixed: cand.append([(fixed[i], 1.5)]); continue
        q = cue['stop' if i in heads else KIND.get(ph[i][0], 'soft')]; a, b = np.searchsorted(t, [g - wide, g + wide]); a = max(a, 1); b = min(b, len(t) - 1); w = q[a - 1:b + 1]; pk = np.flatnonzero((w[1:-1] > w[:-2]) & (w[1:-1] >= w[2:])) + a; op = [(float(t[j]), float(q[j])) for j in pk]
        c = float(near(g)); op.append((c, float(np.interp(c, t, q)) - .25)); cand.append(op)
    cost, back = [], []
    for i, op in enumerate(cand):
        c = np.zeros(len(op)); bk = np.zeros(len(op), int)
        for j, (s, h) in enumerate(op):
            gd = abs(s - float(near(s))); own = .5 * ((s - got[i]) / sigma) ** 2 * (i not in fixed) - 2.2 * h + pull * min((gd / .03) ** 2 * .35, 1.2)
            if i in mates: own -= 1.6 * np.exp(-((s - mates[i]) / .028) ** 2)
            if i == 0: c[j] = own; continue
            best, bi = 1e18, 0
            for k, (q, _) in enumerate(cand[i - 1]):
                gap = s - q; pen = 0 if gap >= .11 else 4 * (1 - gap / .11) + 1.5 if gap > .07 else 99 + (abs(gap) * 100)
                if cost[i - 1][k] + pen < best: best, bi = cost[i - 1][k] + pen, k
            c[j] = own + best; bk[j] = bi
        cost.append(c); back.append(bk)
    out = []; j = int(np.argmin(cost[-1]))
    for i in range(len(cand) - 1, -1, -1): out.append(cand[i][j]); j = back[i][j]
    out = out[::-1]; return np.array([o[0] for o in out]), np.array([o[1] for o in out])
