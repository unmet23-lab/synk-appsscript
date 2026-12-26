# 식으로 빚는 매끈한 물건. 겉의 방향과 틈의 그늘을 식에서 바로 얻어, 모형이 성겨도 등불이 매끄럽게 흐른다.
#   좌표: 오른쪽 +x, 위 +y, 앞 -z (게임과 같다)
import gzip, json, struct
import numpy as np

V = lambda *a: np.array(a, np.float64)
length = lambda p: np.sqrt((p * p).sum(-1))


def ellipsoid(p, c, r):
    q = (p - V(*c)) / V(*r); k0 = length(q); k1 = length(q / V(*r)); return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def pill(p, a, b, r, r2=None):
    a, b = V(*a), V(*b); pa, ba = p - a, b - a; h = np.clip((pa @ ba) / (ba @ ba), 0, 1); return length(pa - h[..., None] * ba) - (r if r2 is None else r + (r2 - r) * h)


def rbox(p, c, half, r):
    q = np.abs(p - V(*c)) - (V(*half) - r); return length(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r


def ring(p, c, axis, R, r):
    q = p - V(*c); i = 'xyz'.index(axis); h = q[..., i]; rest = np.delete(q, i, -1); return np.hypot(length(rest) - R, h) - r


def drum(p, c, axis, R, half, r=.02):
    q = p - V(*c); i = 'xyz'.index(axis); d = np.stack([length(np.delete(q, i, -1)) - (R - r), np.abs(q[..., i]) - (half - r)], -1); return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - r


def join(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * h * k / 6
def cut(a, b, k): return -join(-a, b, k)


def grad(f, p, e=2e-3):
    g = np.stack([f(p + V(*(e if i == j else 0 for j in range(3)))) - f(p - V(*(e if i == j else 0 for j in range(3)))) for i in range(3)], -1); return g / np.maximum(length(g), 1e-9)[..., None]


def nets(f, lo, hi, step, relax=0):
    """성긴 칸으로 겉을 뜨고, 점마다 진짜 겉으로 옮겨 붙인다. 네모 조각이 고르게 놓인다. relax는 겉을 따라 점을 고르게 펴는 횟수로, 칸보다 가는 데서 세모가 접히지 않게 한다."""
    lo, hi = V(*lo), V(*hi); n = np.ceil((hi - lo) / step).astype(int) + 1; ax = [lo[i] + np.arange(n[i]) * step for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); d = f(G.reshape(-1, 3)).reshape(n); s = d < 0
    idx = -np.ones(n - 1, int); acc = np.zeros((*(n - 1), 3)); cnt = np.zeros(n - 1)
    corner = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]; at = lambda a, c: a[tuple(slice(q, a.shape[i] - 1 + q) for i, q in enumerate(c))]
    for a in range(8):
        for ax_ in range(3):
            c0 = corner[a]
            if c0[ax_]: continue
            c1 = tuple(1 if i == ax_ else v for i, v in enumerate(c0)); d0, d1 = at(d, c0), at(d, c1); x = (d0 < 0) != (d1 < 0); t = np.where(x, d0 / np.where(x, d0 - d1, 1), 0); P = np.array(c0, float) + np.eye(3)[ax_] * t[..., None]; acc += P * x[..., None]; cnt += x
    m = cnt > 0; idx[m] = np.arange(m.sum()); ijk = np.stack(np.nonzero(m), -1); P = lo + (ijk + acc[m] / cnt[m][:, None]) * step
    for _ in range(4): P = P - grad(f, P) * f(P)[:, None]
    F = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3; sl = [slice(1, -1)] * 3; sl[a] = slice(0, -1); s0 = s[tuple(sl)]; sl2 = list(sl); sl2[a] = slice(1, None); s1 = s[tuple(sl2)]; e = np.stack(np.nonzero(s0 != s1), -1); q = e.copy(); q[:, b] += 1; q[:, c] += 1; flip = s0[tuple(e.T)]
        def cell(db, dc): r = q.copy(); r[:, b] -= db; r[:, c] -= dc; return idx[tuple(r.T)]
        Q = np.stack([cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)], -1); Q = np.where(flip[:, None], Q, Q[:, ::-1]); F.append(Q)
    F = np.concatenate(F); F = F[(F >= 0).all(1)]
    for _ in range(relax):
        s, c = np.zeros_like(P), np.zeros(len(P)); [(np.add.at(s, F[:, i], P[F[:, j]]), np.add.at(c, F[:, i], 1)) for i, j in ((0, 1), (1, 2), (2, 3), (3, 0), (1, 0), (2, 1), (3, 2), (0, 3))]; D = s / np.maximum(c, 1)[:, None] - P; g = grad(f, P); P = P + .55 * (D - (D * g).sum(1)[:, None] * g)
        for _ in range(2): P = P - grad(f, P) * f(P)[:, None]
    A, B = P[F[:, 0]] - P[F[:, 2]], P[F[:, 1]] - P[F[:, 3]]; short = (A * A).sum(1) < (B * B).sum(1)
    T = np.concatenate([np.where(short[:, None], F[:, [0, 1, 2]], F[:, [0, 1, 3]]), np.where(short[:, None], F[:, [0, 2, 3]], F[:, [1, 2, 3]])]); return P, grad(f, P), T


def lathe(prof, seg, axis='y', c=(0, 0, 0)):
    """(반지름, 높이) 윤곽을 돌린다."""
    pr = np.array(prof, float); t = np.gradient(pr, axis=0); n2 = np.stack([t[:, 1], -t[:, 0]], -1); n2 /= np.maximum(np.linalg.norm(n2, axis=1, keepdims=True), 1e-9); a = np.arange(seg + 1) / seg * 2 * np.pi; ca, sa = np.cos(a), np.sin(a)
    P = np.stack([pr[:, :1] * ca, np.repeat(pr[:, 1:], seg + 1, 1), pr[:, :1] * sa], -1).reshape(-1, 3); N = np.stack([n2[:, :1] * ca, np.repeat(n2[:, 1:], seg + 1, 1), n2[:, :1] * sa], -1).reshape(-1, 3); T = []
    for i in range(len(pr) - 1):
        for j in range(seg): b = i * (seg + 1) + j; T += [(b, b + seg + 1, b + 1), (b + 1, b + seg + 1, b + seg + 2)]
    P, N, T = P, N, np.array(T)
    if axis == 'x': P, N = P[:, [1, 0, 2]] * V(1, -1, 1), N[:, [1, 0, 2]] * V(1, -1, 1)
    if axis == 'z': P, N = P[:, [0, 2, 1]] * V(1, -1, 1), N[:, [0, 2, 1]] * V(1, -1, 1)
    return fix(P + V(*c), N, T)


def tube(path, r, sides=8, closed=False):
    Q = np.array(path, float); m = len(Q); t = np.gradient(Q, axis=0) if not closed else np.roll(Q, -1, 0) - np.roll(Q, 1, 0); t /= np.linalg.norm(t, axis=1, keepdims=True); up = V(.13, 1, .07); x = np.cross(t, up); x /= np.linalg.norm(x, axis=1, keepdims=True); y = np.cross(t, x); a = np.arange(sides) / sides * 2 * np.pi; R = np.broadcast_to(np.asarray(r, float), (m,))
    N = (x[:, None] * np.cos(a)[None, :, None] + y[:, None] * np.sin(a)[None, :, None]); P = Q[:, None] + N * R[:, None, None]; T = []
    for i in range(m if closed else m - 1):
        for j in range(sides): p, q = i * sides + j, i * sides + (j + 1) % sides; u, v = (p + sides) % (m * sides), (q + sides) % (m * sides); T += [(p, q, u), (q, v, u)]
    return fix(P.reshape(-1, 3), N.reshape(-1, 3), np.array(T))


def fix(P, N, T):
    """뒤집힌 세모를 겉의 방향에 맞춰 돌려놓는다."""
    g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); w = (g * N[T].sum(1)).sum(1) < 0; T = T.copy(); T[w] = T[w][:, [0, 2, 1]]; T = T[np.linalg.norm(g, axis=1) > 1e-10]; return P, N, T


def dome(P, N, f, reach=(.04, .10, .22, .42), floor=True):
    """식으로 잰 틈의 그늘. 0이면 어둡고 1이면 트였다."""
    o = np.zeros(len(P)); w = 0
    for i, h in enumerate(reach): k = .62 ** i; d = f(P + N * h); d = np.minimum(d, (P + N * h)[:, 1]) if floor else d; o += k * np.clip(1 - d / h, 0, 1); w += k
    return np.clip(1 - o / w * 1.05, 0, 1) ** 1.25


def squeeze(path):
    """받는 양을 셋 가운데 하나로 줄인다. 꼭짓점을 세모가 부르는 차례로 다시 놓고, 앞 것과의 차이만 낱자리로 갈라 적어 누른다. 모양은 한 자리도 바뀌지 않는다. 푸는 쪽은 view/art.mjs의 solid"""
    d = open(path, 'rb').read(); at = 4 + struct.unpack('<I', d[:4])[0]; h = json.loads(d[4:at]); v, i = h['v'], h['i']; P, N, M, T = (np.frombuffer(d, t, n, at + o) for t, n, o in (('<i2', v * 4, 0), ('u1', v * 4, v * 8), ('u1', v * 4, v * 12), ('<u2', i, v * 16)))
    ids = T[np.sort(np.unique(T, return_index=True)[1])]; seat = np.zeros(v, int); seat[ids] = np.arange(len(ids)); t = seat[T]; back = np.maximum.accumulate(np.concatenate([[-1], t[:-1]])) + 1 - t
    step = lambda a: np.diff(a.reshape(v, 4)[ids].astype(int), axis=0, prepend=0); p = (step(P)[:, :3] + 32768 & 65535) - 32768; p = (p << 1 ^ p >> 15) & 65535; lane = lambda a: a.T.astype('u1').tobytes()
    head = json.dumps({**h, 'v': len(ids)}).encode(); head += b' ' * (-len(head) % 4); body = struct.pack('<I', len(head)) + head + lane(p & 255) + lane(p >> 8) + lane(step(N) & 255) + lane(step(M) & 255) + lane(back & 255) + lane(back >> 8)
    with open(path, 'wb') as f: f.write(gzip.compress(body, 9, mtime=0))
    print(path, len(d) // 1024, '→', len(gzip.compress(body, 9, mtime=0)) // 1024, 'KB')


class Bag:
    """여러 조각을 재질 번호와 함께 한 모형으로 모은다."""
    def __init__(self): self.P, self.N, self.M, self.T, self.n = [], [], [], [], 0

    def add(self, mesh, mat, ao=1.0, tone=0, bone=0):
        P, N, T = mesh; ao = np.broadcast_to(np.asarray(ao, float), (len(P),)); self.P.append(P); self.N.append(N); self.M.append(np.stack([np.full(len(P), mat), np.round(ao * 255), np.full(len(P), tone), np.full(len(P), bone)], -1)); self.T.append(T + self.n); self.n += len(P); return self

    def save(self, path, scale=4.0):
        P, N, M, T = [np.concatenate(a) for a in (self.P, self.N, self.M, self.T)]; assert len(P) < 65536 and np.abs(P).max() < scale, (len(P), np.abs(P).max())
        head = json.dumps({'v': len(P), 'i': T.size, 'scale': scale}).encode(); head += b' ' * (-len(head) % 4)
        q = np.concatenate([np.round(P / scale * 32767).astype('<i2'), np.zeros((len(P), 1), '<i2')], 1); n = np.concatenate([np.round(np.clip(N, -1, 1) * 127).astype('i1'), np.zeros((len(P), 1), 'i1')], 1)
        with open(path, 'wb') as f: f.write(struct.pack('<I', len(head)) + head + q.tobytes() + n.tobytes() + M.astype('u1').tobytes() + T.astype('<u2').tobytes())
        print(path, '점', len(P), '세모', len(T)); return self
