# 말이 되는 골목 — 첫 1분의 네 물건: 불 → 물 → 문 → (뒤집어) 곰 → 공. 변신마다 까닭이 몸으로 보이게 따로 짓는다.
# node <bake.mjs> …/hero.py -- <만들 것,…|all> <곱기 px/u> <표본> <나갈 폴더> [every=2] [at=6+7]
import sys, os, math, time, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                                   # noqa: E402
import felt as Q                                             # noqa: E402
from felt import L, NT, sock, setv, lin, say                 # noqa: E402
import soft as S                                             # noqa: E402
from soft import Soft, Shot, mesh_np, ease                   # noqa: E402
from mathutils import Matrix, Vector                         # noqa: E402

CX = 0.22                 # 무대 가운데
WALL = 0.62
DZ0, DZ1, DW = 0.08, 1.02, 0.56
TAU = math.pi * 2
LOOK_LIT = {'front': ((0.55, 0.62, 0.95), 0.35), 'left': ((0.40, 0.55, 1.0), 0.45), 'top': ((1.0, 0.74, 0.42), 0.55), 'right': ((0.5, 0.5, 0.7), 0.15), 'self': ((1.0, 1.0, 1.0), 0.55)}


def value(m, name):
    """장마다 바꿀 손잡이."""
    n = m.node_tree.nodes.new('ShaderNodeValue')
    n.name = n.label = name
    return n


def turn_knob(name, v):
    for m in bpy.data.materials:
        if m.use_nodes and name in m.node_tree.nodes:
            m.node_tree.nodes[name].outputs[0].default_value = float(v)


# ───────────── 불과 물: 같은 양모 줄기 아홉이 불꽃도 되고 물줄기도 된다
TONGUES = [   # (밑 x, 밑 y, 반지름, 높이, 기운 쪽, 때)
    (0.00, 0.03, 0.128, 0.70, 0.03, 0.00), (-0.120, 0.02, 0.092, 0.46, -0.07, 0.31), (0.128, 0.03, 0.094, 0.51, 0.07, 0.62),
    (0.060, -0.085, 0.078, 0.34, 0.04, 0.17), (-0.072, -0.080, 0.074, 0.30, -0.05, 0.78), (-0.050, 0.10, 0.082, 0.54, -0.05, 0.47),
    (0.080, 0.10, 0.080, 0.43, 0.05, 0.09), (-0.188, 0.00, 0.052, 0.23, -0.08, 0.55), (0.196, -0.01, 0.056, 0.27, 0.08, 0.86)]
NU, NT_ = 26, 30


def tongue_mesh():
    U, TH, K, F = [], [], [], []
    for k in range(len(TONGUES)):
        b = len(U)
        for i in range(NU + 1):
            for j in range(NT_):
                U.append(i / NU)
                TH.append(TAU * j / NT_)
                K.append(k)
        for i in range(NU):
            for j in range(NT_):
                F.append((b + i * NT_ + j, b + i * NT_ + (j + 1) % NT_, b + (i + 1) * NT_ + (j + 1) % NT_, b + (i + 1) * NT_ + j))
        F.append(tuple(b + j for j in reversed(range(NT_))))
    return np.array(U, np.float32), np.array(TH, np.float32), np.array(K), F


def tongues(U, TH, K, t, wet=0.0, tall=1.0, wide=1.0, born=1.0, gather=0.0):
    """t: 0~1 되풀이, wet: 0 불 → 1 물, born: 0이면 불씨, gather: 한데 모여 벽으로 간다."""
    T = np.array(TONGUES, np.float32)[K]
    bx, by, r, h, lean, ph = T.T
    a = TAU * (t + ph)
    # 불꽃: 아래가 통통하고 끝이 뾰족하다
    f = np.clip(np.sin(math.pi * np.clip(U, 0, 1) ** 0.58), 0, 1) ** 0.92 * (1 + 0.10 * np.sin(a * 1 + U * 7))
    hf = h * (1 + 0.10 * np.sin(a) + 0.06 * np.sin(2 * a + 1.3))
    zf = U * hf
    xf = lean * U ** 1.6 + 0.066 * U ** 1.5 * np.sin(a - U * 4.6) + 0.024 * U * np.sin(2 * a + U * 6)
    yf = 0.030 * U ** 1.8 * np.cos(a - U * 3.6)
    # 물줄기: 솟았다가 바깥으로 휘어 떨어진다. 끝은 둥글다
    out = np.stack([bx, by], 1)
    ln = np.linalg.norm(out, axis=1, keepdims=True)
    dr = np.where(ln > 0.05, out / (ln + 1e-6), 0)
    mid = (ln[:, 0] <= 0.05)
    g = (0.46 + 0.13 * np.sin(a - U * 9)) * np.sqrt(np.clip(1 - U ** 7, 0, 1)) * np.where(U < 0.14, 1.35 - 2.5 * U, 1.0) * (1 + 0.45 * U ** 3)
    g = np.where(mid, g * 1.05 + 0.32 * np.exp(-((U - 0.86) / 0.12) ** 2) * np.sqrt(np.clip(1 - U ** 9, 0, 1)), g)
    hw = np.where(mid, 0.60, 0.40 + 0.09 * np.sin(ph * 9)) * (1 + 0.07 * np.sin(a))
    zw = np.where(mid, U * hw, hw * (2.35 * U - 1.75 * U * U))
    spread = np.where(mid, 0.0, 0.31 + 0.06 * np.sin(ph * 13)) * U ** 1.05
    xw = dr[:, 0] * spread + 0.012 * np.sin(a - U * 6)
    yw = dr[:, 1] * spread
    w = float(wet)
    rad = r * ((1 - w) * f + w * g * np.where(mid, 0.62, 0.50)) * wide
    x = bx * (1 - 0.66 * w) + (1 - w) * xf + w * xw
    y = by * (1 - 0.66 * w) + (1 - w) * yf + w * yw
    z = ((1 - w) * zf + w * zw) * tall
    B = np.clip(born * 1.6 - ph * 0.6, 0, 1)
    rad, z, x, y = rad * B ** 0.6, z * B, x * (0.4 + 0.6 * B), y * (0.4 + 0.6 * B)
    x, y, rad = x * (1 - gather), y * (1 - gather), rad * (1 + 0.25 * gather)
    return np.stack([CX + x + rad * np.cos(TH), y + rad * np.sin(TH) * 0.92, 0.02 + z], 1).astype(np.float32)


def flame_mat(name, hair=False):
    """아래는 달아오른 노랑, 끝은 붉은 주황. wet이 오르면 밑동부터 파란 물이 된다."""
    m, n = L.new_mat(name, '#C2521B', rough=0.85, spec=0.15, sheen=0.2)
    h = n.node('ShaderNodeAttribute', attribute_name='h')
    u = sock(h, 'Fac', True)
    wet = value(m, 'wet')
    v = n.coord('Object')
    nz = n.noise(v, 9.0, 5, 0.65, 0.8)
    u2 = n.math('ADD', u, n.math('MULTIPLY', n.math('SUBTRACT', nz, 0.5), 0.42))
    k = n.math('SUBTRACT', n.math('MULTIPLY', wet.outputs[0], 1.9), n.math('MULTIPLY', u, 0.9))
    k = n.math('SMOOTHSTEP' if False else 'MULTIPLY', k, 2.2, clamp=True) if False else n.math('MINIMUM', n.math('MAXIMUM', n.math('MULTIPLY', k, 2.2), 0.0), 1.0)
    fire = n.ramp(u2, [(0.0, '#FFF0B8'), (0.22, '#FFC247'), (0.50, '#FF7A1C'), (0.80, '#E8380C'), (1.0, '#B31A08')])
    pw = n.ramp(u2, [(0.0, (4.2, 4.2, 4.2)), (0.25, (2.9, 2.9, 2.9)), (0.55, (1.55, 1.55, 1.55)), (1.0, (0.62, 0.62, 0.62))])
    water = n.ramp(u2, [(0.0, '#1F5C9E'), (0.45, '#3F8ACB'), (0.72, '#86C3E8'), (0.92, '#F3FAFD')])
    n.to('Base Color', n.mix(k, '#3A1206', water))
    n.to('Emission Color', fire)
    st = n.node('ShaderNodeSeparateColor')
    n.link(pw, st.inputs[0])
    e = n.math('MULTIPLY', st.outputs[0], n.math('SUBTRACT', 1.0, k))
    if hair:
        hi = n.node('ShaderNodeHairInfo')
        e = n.math('MULTIPLY', e, n.math('MULTIPLY_ADD', sock(hi, 'Random', True), 1.2, 0.5))
    else:
        fib = n.noise(v, 46, 6, 0.72)
        e = n.math('MULTIPLY', e, n.math('MULTIPLY_ADD', fib, 1.3, 0.35))
        n.to('Normal', n.bump(fib, 0.5, 0.02))
    n.to('Emission Strength', e)
    return m


class FireWater:
    def __init__(self):
        U, TH, K, F = tongue_mesh()
        self.U, self.TH, self.K = U, TH, K
        P = tongues(U, TH, K, 0.0)
        self.m, self.mh = flame_mat('flame'), flame_mat('flame_h', True)
        ob = mesh_np('flames', P, F, self.m, {'h': U})
        ob.lightgroup = 'self'
        self.s = Soft(ob)
        up = lambda p, n: np.tile(np.array([0, 0, 1.8], np.float32), (len(p), 1))
        for per, ln, r, lift, sd, cu in ((60000, 0.052, 0.0007, 0.10, 1, 0.45), (5000, 0.085, 0.0010, 0.16, 2, 0.7)):
            f = self.s.fuzz(per, ln, r, self.mh, lift=lift, curl=cu, flow=up, seed=sd, steps=6, name=f'f{sd}')
            f.h.lightgroup = 'self'
            S.paint_hair(f, 'h', U)
        # 장작 넷
        wood, end = Q.pair('log', '#6E4327', 0.25, 6.0), Q.pair('logend', '#D9B382', 0.16, 14.0)
        self.logs = []
        for i, (a, y, z, t) in enumerate(((0.35, -0.10, 0.045, 0.06), (-0.42, -0.02, 0.05, -0.05), (0.05, 0.10, 0.045, 0.0), (-0.95, -0.06, 0.105, 0.10))):
            e = L.empty(f'log{i}', (CX + (0.02, -0.02, 0.0, 0.03)[i], y, z), None, (0, math.radians(90) + t, a))
            c = L.cyl(f'log{i}c', 0.044, 0.40, wood[0], e, bevel=0.012, seg=28)
            Q.fuzz(c, 60000, 0.022, 0.0006, wood[1], None, front=False, far=False, lift=0.12, seed=30 + i)
            for q in (-1, 1):
                d = L.cyl(f'log{i}e{q}', 0.035, 0.012, end[0], e, (0, 0, q * 0.199), bevel=0.005, seg=24)
                Q.fuzz(d, 70000, 0.014, 0.0005, end[1], None, front=False, far=False, lift=0.2, seed=40 + i)
            self.logs.append(e)
        # 물웅덩이
        R, A = 26, 96
        pu, pa, pf = [], [], []
        for i in range(R + 1):
            for j in range(A):
                pu.append(i / R)
                pa.append(TAU * j / A)
        for i in range(R):
            for j in range(A):
                pf.append((i * A + j, i * A + (j + 1) % A, (i + 1) * A + (j + 1) % A, (i + 1) * A + j))
        self.pu, self.pa = np.array(pu, np.float32), np.array(pa, np.float32)
        wm, n = L.new_mat('pool', '#2F74B8', rough=0.55, spec=0.45, sheen=0.25, sheen_tint='#BFE3F5')
        foam = n.node('ShaderNodeAttribute', attribute_name='foam')
        nz = n.noise(n.coord('Object'), 7, 5, 0.65, 1.0)
        base = n.ramp(nz, [(0.3, '#1D5796'), (0.55, '#3A82C4'), (0.8, '#76B9E4')])
        n.to('Base Color', n.mix(sock(foam, 'Fac', True), base, '#EDF7FB'))
        n.to('Normal', n.bump(n.noise(n.coord('Object'), 120, 6, 0.7), 0.4, 0.01))
        wh, nh = L.new_mat('pool_h', '#4C96D2', rough=0.6, spec=0.25)
        fh = nh.node('ShaderNodeAttribute', attribute_name='foam')
        nh.to('Base Color', nh.mix(sock(fh, 'Fac', True), nh.ramp(nh.noise(nh.coord('Object'), 9, 4, 0.6), [(0.3, '#2A6DB0'), (0.6, '#5BA4DB'), (0.85, '#A9D8F1')]), '#F7FCFE'))
        P, f = self.pool(0.0, 1.0)
        self.po = Soft(mesh_np('pool', P, pf, wm, {'foam': f}))
        ring = lambda p, n: np.stack([-(p[:, 1]), p[:, 0] - CX, np.zeros(len(p))], 1).astype(np.float32) * 3
        for per, ln, r, sd in ((60000, 0.036, 0.0007, 5), (4000, 0.075, 0.0010, 6)):
            h = self.po.fuzz(per, ln, r, wh, lift=0.10, curl=0.8, flow=ring, seed=sd, name=f'p{sd}')
            S.paint_hair(h, 'foam', f)
        # 튀는 물방울
        self.drops = []
        dm = Q.pair('drop', '#8CC8EC', 0.18, 8.0)
        for i in range(7):
            b = L.ball(f'drop{i}', 0.020 + 0.008 * (i % 3), dm[0], None, (0, 0, -1), seg=20, rings=14)
            Q.fuzz(b, 90000, 0.013, 0.0005, dm[1], None, front=False, far=False, lift=0.3, seed=60 + i)
            self.drops.append(b)

    def pool(self, t, k, flat=0.0):
        """k: 웅덩이의 크기, flat: 벽 밑으로 길게 모인다."""
        u, a = self.pu, self.pa
        edge = 1 + 0.07 * np.sin(a * 3 + 0.6) + 0.05 * np.sin(a * 5 - TAU * t) + 0.03 * np.sin(a * 8 + 2 * TAU * t)
        r = 0.43 * k * u * (1 + (edge - 1) * u)
        wave = 0.012 * np.sin(u * 20 - TAU * t * 2) * np.clip(u * 3, 0, 1) * (1 - u ** 4)
        z = 0.012 + (0.026 * np.sqrt(np.clip(1 - u ** 5, 0, 1)) + wave) * min(1, k * 1.4)
        x = CX + r * np.cos(a) * (1 - 0.25 * flat)
        y = r * np.sin(a) * 0.80 * (1 - 0.70 * flat) + flat * (WALL - 0.11)
        foam = ease(0.80, 0.97, u + 0.05 * np.sin(a * 7 + TAU * t)) * 0.9 + ease(0.86, 1.0, np.sin(u * 20 - TAU * t * 2)) * 0.55 * ease(0.15, 0.5, u) + ease(0.30, 0.10, u) * 0.5
        return np.stack([x, y, z], 1).astype(np.float32), np.clip(foam, 0, 1).astype(np.float32)

    def pose(self, t=0.0, wet=0.0, tall=1.0, wide=1.0, born=1.0, pool=0.0, logs=1.0, gather=0.0, back=0.0, drops=0.0):
        turn_knob('wet', wet)
        P = tongues(self.U, self.TH, self.K, t, S.ease(0.25, 0.95, wet) if wet < 1 else 1.0, tall, wide, born, gather)
        P[:, 1] += back * (WALL - 0.12)
        self.s.set(P, 1 - 0.56 * float(ease(0.2, 0.9, wet)))
        self.po.hide(pool <= 0.02)
        if pool > 0.02:
            q, f = self.pool(t, pool, back)
            self.po.set(q)
            self.po.ob.data.attributes['foam'].data.foreach_set('value', f)
        for i, e in enumerate(self.logs):
            e.scale = (max(1e-3, logs),) * 3
            e.location.z = (0.045, 0.05, 0.045, 0.105)[i] - (1 - logs) * 0.10
        for i, b in enumerate(self.drops):
            if drops <= 0:
                b.location = (0, 0, -3)
                continue
            q = (t * 1.0 + i / 7) % 1
            a = i * 2.4
            r = 0.06 + 0.32 * q
            b.location = (CX + math.cos(a) * r, math.sin(a) * r * 0.7, 0.30 + 0.62 * q - 1.15 * q * q)
            k = drops * min(1, q * 6) * min(1, (1 - q) * 5)
            b.scale = (max(1e-3, k),) * 3

    def gone(self, off):
        self.s.hide(off)
        self.po.hide(off)
        for e in self.logs:
            for c in e.children_recursive:
                c.hide_render = off
        for b in self.drops:
            for c in [b] + list(b.children_recursive):
                c.hide_render = off


# ───────────── 문: 파란 대문 두 짝. 발 둘은 곰의 귀가 되고 손잡이 둘은 눈이 된다
class Door:
    def __init__(self):
        self.leaf = []
        blue, bh = Q.pair('door', '#3D78B4', 0.15, 3.2)
        wetm = {}
        for m in (blue, bh):                                    # 젖은 정도(foam 속성)만큼 물거품이 섞인다
            n = NT(m)
            at = n.node('ShaderNodeAttribute', attribute_name='foam')
            src = next(l for l in m.node_tree.links if l.to_socket == sock(n.b, 'Base Color')).from_socket
            tint = value(m, 'brown')
            c = n.mix(tint.outputs[0], src, (0.23, 0.10, 0.045))
            n.to('Base Color', n.mix(sock(at, 'Fac', True), c, '#EAF6FB'))
        self.blue, self.bh = blue, bh
        NX, NZ = 30, 74
        for s in (-1, 1):
            V, F, G = [], [], []
            w = DW / 2 - 0.004
            for side in (0, 1):
                for j in range(NZ + 1):
                    for i in range(NX + 1):
                        u, v = i / NX, j / NZ
                        x = u * w                                         # 이음매에서 바깥으로
                        z = DZ0 + v * (DZ1 - DZ0)
                        r = 0.085                                          # 바깥 모서리를 둥글린다
                        if x > w - r and z > DZ1 - r:
                            z = min(z, DZ1 - r + math.sqrt(max(0, r * r - (x - w + r) ** 2)))
                        if x > w - r and z < DZ0 + r:
                            z = max(z, DZ0 + r - math.sqrt(max(0, r * r - (x - w + r) ** 2)))
                        e = min(u, 1 - u) * w
                        ez = min(z - DZ0, DZ1 - z)
                        rim = 1 - max(0.0, 1 - min(e, ez) / 0.018) ** 2
                        d = 0.030 * math.sqrt(max(0, rim)) + 0.004
                        if side == 0:                                      # 널 셋과 가로대
                            g = min(abs(x - w * q) for q in (0.36, 0.69))
                            d -= 0.012 * math.exp(-(g / 0.0065) ** 2)
                            for bz in (DZ0 + 0.16, DZ1 - 0.20):
                                d += 0.016 * float(ease(0.036, 0.027, abs(z - bz)))
                        V.append((s * (x + 0.002), (-d if side == 0 else d * 0.6), z))
            k = (NX + 1) * (NZ + 1)
            for side in (0, 1):
                for j in range(NZ):
                    for i in range(NX):
                        a = side * k + j * (NX + 1) + i
                        q = (a, a + 1, a + NX + 2, a + NX + 1)
                        F.append(q if (side == 0) == (s > 0) else q[::-1])
            ob = mesh_np(f'leaf{s}', V, F, blue, {'foam': np.zeros(len(V))})
            piv = L.empty(f'hinge{s}', (CX + s * DW / 2, WALL - 0.035, 0))
            ob.parent = piv
            ob.location = (-s * DW / 2, 0, 0)
            so = Soft(ob)
            dn = lambda p, n: np.tile(np.array([0, 0, -1.6], np.float32), (len(p), 1))
            hs = [so.fuzz(60000, 0.026, 0.0006, bh, lift=0.10, curl=0.7, flow=dn, seed=11 + s, name='a'), so.fuzz(3000, 0.052, 0.0009, bh, lift=0.12, curl=1.4, flow=dn, seed=15 + s, name='b')]
            for h in hs:
                h.cu.attributes.new('foam', 'FLOAT', 'POINT')
            foot = L.ball(f'foot{s}', 0.074, blue, piv, (-s * 0.085, -0.004, DZ0 - 0.012), (1, 0.55, 1), seg=40, rings=26)
            Q.fuzz(foot, 60000, 0.026, 0.0006, bh, None, front=False, far=False, lift=0.12, seed=21 + s)
            iron, ih = Q.pair('knob', '#26211F', 0.3, 8.0)
            kn = L.ball(f'knob{s}', 0.031, iron, piv, (s * (0.085 - DW / 2), -0.052, DZ0 + 0.36), (1, 0.72, 1), seg=32, rings=22)
            Q.fuzz(kn, 90000, 0.010, 0.0004, ih, None, front=False, far=False, lift=0.15, seed=25 + s)
            self.leaf.append({'s': s, 'piv': piv, 'so': so, 'hs': hs, 'foot': foot, 'knob': kn})
        # 문 안: 등 하나 켜진 국밥집. 벽에 난 구멍만큼만 보이게 가림막을 둔다
        r_, c_, mid = DW / 2 - 0.020, 0.11, (DZ0 + DZ1) / 2
        pts = [(CX - r_, DZ0 + 0.02), (CX + r_, DZ0 + 0.02)] + [(CX + r_ - c_ + c_ * math.cos(q), DZ1 - 0.045 - c_ + c_ * math.sin(q)) for q in np.linspace(0, math.pi / 2, 9)] + [(CX - r_ + c_ + c_ * math.cos(q), DZ1 - 0.045 - c_ + c_ * math.sin(q)) for q in np.linspace(math.pi / 2, math.pi, 9)]
        n, wood = len(pts), L.wool('roomwood', '#8A5230')
        mask = L.mesh('roommask', [(x, WALL + 0.012, z) for x, z in pts] + [(CX + (x - CX) * 7, WALL + 0.012, mid + (z - mid) * 5) for x, z in pts], [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], wood)
        mask.is_holdout = True
        paper, back = L.wool('roompaper', '#EBD3A2'), WALL + 0.60
        box = lambda name, size, at, m, r=0.006: L.rbox(name, size, r, m, None, at)
        R = [mask, box('rback', (1.5, 0.03, 1.5), (CX, back, 0.72), paper), box('rfloor', (1.5, 0.60, 0.03), (CX, WALL + 0.335, DZ0 + 0.004), L.wool('roomfloor', '#A9672F')), box('rrail', (1.5, 0.02, 0.030), (CX, back - 0.02, 0.44), wood)]
        # 소반과 그릇 둘
        top = 0.300
        R.append(L.ball('soban', 1, wood, None, (CX + 0.02, WALL + 0.34, top), (0.165, 0.105, 0.014), seg=48, rings=14))
        for x, y in ((-0.10, 0.28), (0.13, 0.28), (0.02, 0.41)):
            R.append(L.tube('sobanleg', [(CX + x, WALL + y, top), (CX + x * 1.12, WALL + y, 0.20), (CX + x * 1.05, WALL + y, 0.10)], 0.0115, wood))
        for x, c in ((-0.055, '#F4EADB'), (0.085, '#C9DADF')):   # 굽 있는 사발에 뽀얀 국물
            m = L.mat('bowl' + c, c, rough=0.35, spec=0.4)
            cup = [(0.0, 0.004), (0.040, 0.004), (0.0475, 0.006), (0.050, 0.004), (0.0495, -0.004), (0.043, -0.024), (0.030, -0.038), (0.021, -0.042), (0.021, -0.050)]
            R.append(L.lathe('bowl', cup, m, None, (CX + x, WALL + 0.31, top + 0.062), seg=44))
            R.append(L.lathe('soup', [(0.0, 0.0), (0.030, 0.0005), (0.0425, -0.001), (0.0425, -0.003)], L.mat('soup' + c, '#F3DDA6', rough=0.3), None, (CX + x, WALL + 0.31, top + 0.0675), seg=36))
        # 갓등: 위가 좁은 고깔 갓
        cone = [(0.012, 0.030), (0.022, 0.028), (0.030, 0.018), (0.052, -0.006), (0.078, -0.036), (0.092, -0.054), (0.091, -0.058), (0.086, -0.056), (0.050, -0.012), (0.026, 0.010)]
        shade = L.lathe('rshade', cone, L.wool('roomshade', '#C84E2B'), None, (CX, WALL + 0.30, 0.872), seg=52, cap=False)
        R += [shade, L.tube('rcord', [(CX, WALL + 0.30, 1.30), (CX, WALL + 0.30, 0.895)], 0.0045, L.wool('roomcord', '#2A2320'))]
        g = L.new_mat('bulb', '#000000')[0]
        q = NT(g)
        sock(q.b, 'Emission Color').default_value = (*L.lin('#FFE2A8')[:3], 1.0)
        setv(q.b, Emission_Strength=9.0)
        bulb = L.ball('bulb', 0.030, g, None, (CX, WALL + 0.30, 0.808), seg=28, rings=18)
        bulb.lightgroup = 'self'
        # 벽에 붙인 차림표 두 장
        for x, h in ((-0.17, 0.20), (0.155, 0.17)):
            R.append(box('menu', (0.066, 0.004, h), (CX + x, back - 0.019, 0.66), L.mat('menup', '#FFF6E2', rough=0.9), 0.004))
            for k in range(3):
                R.append(box('menut', (0.030, 0.004, 0.012), (CX + x, back - 0.023, 0.66 + h * (0.28 - 0.28 * k)), L.mat('menut', '#B23A28', rough=0.9), 0.003))
        d = bpy.data.lights.new('roomlight', 'POINT')
        d.energy, d.shadow_soft_size, d.color = 11.0, 0.05, L.lin('#FFC27A')[:3]
        lamp = bpy.data.objects.new('roomlight', d)
        lamp.location = (CX, WALL + 0.27, 0.752)
        lamp.lightgroup = 'self'
        bpy.context.scene.collection.objects.link(lamp)
        self.room = R + [bulb, lamp]

    def pose(self, open_=0.0, rise=1.0, t=0.0, knob=1.0, foam=None, foot=1.0):
        """rise: 물이 문만큼 차오른 높이(0~1)."""
        for L_ in self.leaf:
            s, so = L_['s'], L_['so']
            L_['piv'].rotation_euler.z = -s * math.radians(78) * open_
            P = so.rest.copy()
            v = (P[:, 2] - DZ0) / (DZ1 - DZ0)
            if rise < 1:
                xx = s * P[:, 0] + CX
                top = rise * (1 + 0.10 * np.sin(xx * 21 + t * 9) * (1 - rise) + 0.06 * np.sin(xx * 43 - t * 13) * (1 - rise))
                P[:, 2] = DZ0 + v * (DZ1 - DZ0) * top - (1 - rise) * 0.05
                P[:, 1] = P[:, 1] * (1 + 0.8 * (1 - rise)) - 0.020 * np.sin(v * 14 + t * 12) * (1 - rise)
            f = np.zeros(len(P), np.float32) if foam is None else np.clip(foam(v, P[:, 0] * s), 0, 1).astype(np.float32)
            so.set(P)
            so.ob.data.attributes['foam'].data.foreach_set('value', f)
            for h in L_['hs']:
                h.cu.attributes['foam'].data.foreach_set('value', np.repeat((f[h.tri] * h.W).sum(1), h.steps).astype(np.float32))
            L_['knob'].scale = (max(1e-3, knob), 0.72 * max(1e-3, knob), max(1e-3, knob))
            L_['foot'].scale = (max(1e-3, foot), 0.55 * max(1e-3, foot), max(1e-3, foot))
        inside = open_ <= 0.01
        for j in self.room:
            j.hide_render = inside

    def all(self):
        out = list(self.room)
        for q in self.leaf:
            out += [q['piv']] + list(q['piv'].children_recursive)
        return out

    def gone(self, off):
        for o in self.all():
            o.hide_render = bool(off)


# ───────────── 곰: 대문이 부풀어 오른 몸. 귀는 문의 발, 눈은 손잡이가 있던 자리
class Bear:
    H = 0.94

    def __init__(self, arms=True):
        fur, fh = Q.pair('bear', '#8A5836', 0.20, 4.5)
        for m in (fur, fh):
            n = NT(m)
            src = next(l for l in m.node_tree.links if l.to_socket == sock(n.b, 'Base Color')).from_socket
            tint = value(m, 'blue')
            n.to('Base Color', n.mix(tint.outputs[0], src, L.lin('#3D78B4')[:3]))
        cream, ch = Q.pair('muzzle', '#E8CFA6', 0.12, 8.0)
        self.mats = (fur, fh)
        parts = [('ball', (0, 0.00, 0.30), (0.275, 0.215, 0.285)), ('ball', (0, -0.005, 0.50), (0.262, 0.205, 0.26)), ('ball', (0, -0.015, 0.660), (0.262, 0.215, 0.232)),
                 ('ball', (-0.192, 0.01, 0.872), (0.078, 0.046, 0.078)), ('ball', (0.192, 0.01, 0.872), (0.078, 0.046, 0.078)),
                 ('ball', (-0.125, -0.115, 0.052), (0.098, 0.125, 0.062)), ('ball', (0.125, -0.115, 0.052), (0.098, 0.125, 0.062)),
                 ('chain', [(-0.225, -0.05, 0.47), (-0.300, -0.10, 0.36), (-0.292, -0.155, 0.275)], [0.070, 0.066, 0.062]),
                 ('chain', [(0.225, -0.05, 0.47), (0.300, -0.10, 0.36), (0.292, -0.155, 0.275)], [0.070, 0.066, 0.062])]
        if not arms:                                           # 안아 줄 때는 팔을 따로 짓는다
            parts = parts[:-2]
        self.root = L.empty('bear', (CX, 0, 0))
        body = L.clay('bear_body', parts, 0.0095, 14, fur, self.root, lump=0.006, lump_scale=5.0)
        self.b = Soft(body)
        hit = L.on_mesh(body)
        E = [np.array(hit(x, 0.715)[0]) for x in (-0.092, 0.092)]
        clear = lambda p: np.min([np.linalg.norm(p - e, axis=1) for e in E], axis=0) > 0.036
        down = lambda p, n: np.stack([np.sin(p[:, 2] * 11 + p[:, 0] * 7) * 0.5, np.zeros(len(p)), -np.ones(len(p)) * 1.1], 1).astype(np.float32)
        self.b.fuzz(62000, 0.034, 0.0007, fh, lift=0.26, curl=0.9, flow=down, seed=3, keep=clear, steps=6, name='a')
        self.b.fuzz(4600, 0.062, 0.0010, fh, lift=0.30, curl=1.5, flow=down, seed=4, keep=clear, steps=7, name='b')
        # 주둥이와 귓속, 배
        self.mz = L.ball('muzz', 1, cream, self.root, (0, -0.205, 0.612), (0.098, 0.062, 0.074), seg=48, rings=32)
        Q.fuzz(self.mz, 900, 0.18, 0.006, ch, None, front=False, far=False, lift=0.16, seed=6)
        self.face = [self.mz]
        for x in (-0.192, 0.192):
            e = L.ball('earin', 1, cream, self.root, (x, -0.034, 0.868), (0.042, 0.014, 0.042), seg=32, rings=20)
            Q.fuzz(e, 700, 0.24, 0.010, ch, None, front=False, far=False, lift=0.2, seed=7)
            self.face.append(e)
        bead = L.mat('bearbead', '#0C0A0A', rough=0.10, spec=0.6, coat=0.6, coat_rough=0.03)
        self.eyes = []
        for e in E:
            b = L.ball('beareye', 0.0305, bead, self.root, tuple(e + np.array([0, -0.010, 0])), seg=36, rings=24)
            self.eyes.append(b)
        self.lids = []
        char = L.wool('bear_char', '#2B2422', light='#4A403C', dark='#191514')
        for x in (-0.092, 0.092):
            arc = [(x + u * 0.034, 0.708 - 0.022 * (1 - u * u)) for u in np.linspace(-1, 1, 13)]
            s = L.strip('bearlid', arc, 0.0088, hit, char, self.root, lift=0.022, taper=0.25)
            self.lids.append(s)
        nose = L.mat('bearnose', '#17110F', rough=0.32, spec=0.5, coat=0.3)
        self.nose = L.ball('nose', 1, nose, self.root, (0, -0.268, 0.646), (0.031, 0.018, 0.022), seg=32, rings=20)
        self.face.append(self.nose)
        self.at = [(o, o.location.copy(), o.scale.copy()) for o in self.face + self.eyes]

    def pose(self, fn=None, blue=0.0, face=1.0, eyes='open', hair=1.0, loc=(CX, 0, 0), fk=None, ek=1.0):
        turn_knob('blue', blue)
        P = self.b.rest if fn is None else fn(self.b.rest)
        self.b.set(P, hair)
        self.root.location = loc
        for o, l, s in self.at:
            q = l if fn is None else Vector(fn(np.array([l], np.float32))[0])
            o.location = q
            k = max(1e-3, (ek if o in self.eyes else face))
            o.scale = s * k
        for e in self.eyes:
            e.hide_render = eyes != 'open'
        for e in self.lids:
            e.hide_render = eyes == 'open'

    def gone(self, off):
        for o in self.root.children_recursive:
            o.hide_render = bool(off)


class Hug:
    """곰이 뒤에서 안아 줄 때 친구 앞으로 감기는 두 팔: 벌린 팔, 반쯤 감은 팔, 꼭 안은 팔. 몸은 뒤에, 팔은 앞에 그려 사이에 친구가 들어간다"""
    ARMS = [([(-0.205, -0.03, 0.475), (-0.345, -0.14, 0.485), (-0.418, -0.30, 0.545)], [(0.205, -0.03, 0.475), (0.345, -0.14, 0.475), (0.418, -0.30, 0.525)]),
            ([(-0.205, -0.03, 0.475), (-0.345, -0.18, 0.430), (-0.262, -0.34, 0.435)], [(0.205, -0.03, 0.475), (0.345, -0.18, 0.420), (0.262, -0.34, 0.415)]),
            ([(-0.205, -0.03, 0.475), (-0.318, -0.19, 0.390), (-0.180, -0.345, 0.350), (-0.040, -0.390, 0.372)], [(0.205, -0.03, 0.475), (0.318, -0.19, 0.380), (0.190, -0.330, 0.320), (0.060, -0.350, 0.318)])]

    def __init__(self):
        self.body = Bear(arms=False)
        fur, fh = self.body.mats
        down = lambda p, n: np.stack([np.sin(p[:, 2] * 11 + p[:, 0] * 7) * 0.5, np.zeros(len(p)), -np.ones(len(p)) * 1.1], 1).astype(np.float32)
        self.arms = []
        for k, pair in enumerate(self.ARMS):
            root = L.empty(f'hug{k}', (CX, 0, 0))
            for i, way in enumerate(pair):
                thick = [0.074, 0.068, 0.078] if len(way) == 3 else [0.074, 0.067, 0.064, 0.081]
                arm = Soft(L.clay(f'hug{k}{i}', [('chain', way, thick)], 0.0085, 10, fur, root, lump=0.005, lump_scale=5.0))
                arm.fuzz(5200, 0.034, 0.0007, fh, lift=0.26, curl=0.9, flow=down, seed=11 + i, steps=6, name='a')
                arm.fuzz(380, 0.062, 0.0010, fh, lift=0.30, curl=1.5, flow=down, seed=21 + i, steps=7, name='b')
            self.arms.append(root)

    def show(self, i):
        """0은 팔 없이 눈을 감은 몸, 1부터는 팔만. 팔만 찍을 때도 몸은 자리를 가리고 그늘을 준다."""
        self.body.gone(False)
        self.body.pose(eyes='shut')
        for o in self.body.root.children_recursive:
            o.is_holdout = i > 0
        for k, root in enumerate(self.arms):
            for o in root.children_recursive:
                o.hide_render = k != i - 1

    def gone(self, off):
        self.body.gone(off)
        for root in self.arms:
            for o in root.children_recursive:
                o.hide_render = bool(off)


class Ball:
    R = 0.262

    def __init__(self):
        fur, fh = Q.pair('ballf', '#B8642F', 0.14, 5.0)
        for m in (fur, fh):
            n = NT(m)
            src = next(l for l in m.node_tree.links if l.to_socket == sock(n.b, 'Base Color')).from_socket
            n.to('Base Color', n.mix(value(m, 'bown').outputs[0], src, L.lin('#8A5836')[:3]))
        self.root = L.empty('ball', (CX, 0, self.R))
        self.o = L.ball('ballb', self.R, fur, self.root, seg=96, rings=64)
        Q.fuzz(self.o, 70000, 0.020, 0.0006, fh, None, front=False, far=False, lift=0.12, seed=8)
        Q.fuzz(self.o, 3600, 0.046, 0.0009, fh, None, front=False, far=False, lift=0.10, curl=1.6, seed=9, name='b')
        th = L.mat('ballthread', '#F2E4C8', rough=0.8, sheen=0.4)
        self.seams = []
        r = self.R + 0.002
        N = 72
        paths = [[(r * math.cos(a), r * math.sin(a), 0) for a in np.linspace(0, TAU, N)], [(0, r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, TAU, N)]]
        for s in (-1, 1):
            p = []
            for a in np.linspace(0, TAU, N):
                v = Vector((s * (0.74 - 0.26 * math.cos(2 * a)), math.cos(a) * 0.75, math.sin(a) * 0.75)).normalized() * r
                p.append(tuple(v))
            paths.append(p)
        for i, p in enumerate(paths):
            pts = [Vector(q) for q in p]
            o = L.tube(f'seam{i}', pts, 0.0072, th, self.root, res=5)
            self.seams.append(o)
        self.root.rotation_euler = (math.radians(20), math.radians(-14), math.radians(28))

    def pose(self, seam=1.0, k=1.0):
        for o in self.seams:
            o.scale = (0.965 + 0.035 * seam,) * 3
            o.hide_render = seam <= 0.01
        self.root.scale = (k,) * 3

    def gone(self, off):
        for o in self.root.children_recursive:
            o.hide_render = bool(off)


class Tufts:
    """문에서 터져 나온 파란 양털: 눌린 자리에서 한꺼번에 솟았다가 저마다 돌며 흩어지고, 바닥에 닿기 전에 올올이 풀어진다."""

    def __init__(self, big=44, small=54):
        fur, fh = Q.pair('tuft', '#3D78B4', 0.15, 3.2)
        rng = np.random.default_rng(12)
        base = []
        for v in range(4):                                        # 손으로 뜯은 솜 네 가지. 길쭉하고 끝이 풀려 있다
            parts = [('ball', tuple(rng.normal(size=3) * (0.030, 0.016, 0.018)), tuple(0.017 + rng.random(3) * 0.015)) for _ in range(5 + v % 2)]
            b = L.clay(f'tuft{v}', parts, 0.005, 4, fur, None, lump=0.006, lump_scale=26)
            Q.fuzz(b, 170000, 0.034, 0.00055, fh, None, front=False, far=False, lift=0.72, curl=1.9, seed=31 + v, steps=6, name='a')
            Q.fuzz(b, 9000, 0.062, 0.00070, fh, None, front=False, far=False, lift=0.80, curl=2.2, seed=41 + v, steps=8, name='b')
            base.append(b)
        self.root = L.empty('tufts', (CX, 0, 0))
        self.items = []

        def fly(src, name):
            o = bpy.data.objects.new(name, src.data)
            L.link(o, self.root)
            for h in src.children:
                L.link(bpy.data.objects.new(name + '_h', h.data), o)
            return o
        for j in range(big + small):
            tiny = j >= big
            n, i = (small, j - big) if tiny else (big, j)
            side = 1 if i % 2 else -1
            ang = math.radians(16 + 70 * ((i + 0.5) / n) ** 0.9 + rng.normal() * 5)      # 양옆 위로 우산처럼 퍼진다
            ca, sa = side * math.cos(ang), math.sin(ang)
            fast = (1.7 + 1.7 * rng.random()) * (1.10 if tiny else 1.0)
            back = abs(ca) < 0.62                                                  # 위로 솟는 것은 곰의 뒤로 간다. 얼굴을 가리지 않는다
            self.items.append(dict(o=fly(base[j % 4], f'fly{j}'), p=np.array((ca * 0.25 + rng.normal() * 0.05, (0.13 if back else -0.13) + rng.normal() * 0.06, 0.12 + 0.24 * rng.random())),
                                   v=np.array((ca * fast * 0.88, (0.4 if back else -0.6) * rng.random(), sa * fast * 1.40 + 0.6)),
                                   s=(0.34 + 0.36 * rng.random()) if tiny else (1.05 + 0.85 * rng.random()), r=rng.random(3) * TAU, w=rng.normal(size=3) * 5.0,
                                   fall=0.80 + 0.7 * rng.random(), life=0.40 + 0.42 * rng.random()))
        # 한 뭉치는 곰의 머리에 얹혀 있다가, 부르르 털 때 날아간다
        self.hat = fly(base[1], 'hat')
        for b in base:
            for x in [b] + list(b.children):
                x.hide_render = x.hide_viewport = True

    def pose(self, k, top):
        """k: 터진 뒤의 장 수, top: 곰 정수리의 자리 (x, z)"""
        t = (k + 0.45) / 12
        d = 7.0                                                   # 양털은 공기에 바로 붙들린다
        e = 1 - math.exp(-d * t)
        for q in self.items:
            p = q['p'] + q['v'] * e / d * 1.35
            p[2] -= q['fall'] * (t - e / d)
            if k == 0:
                p[0] *= 0.78                                      # 막 터진 한 장은 가운데까지 빽빽하다
            age = t / q['life']
            size = q['s'] * (1.42 if k == 0 else 1.08 if k == 1 else 1.0) * (1 - float(ease(0.45, 1.0, age)))
            o = q['o']
            o.location = (p[0], p[1], max(0.03, p[2]))
            o.rotation_euler = tuple(q['r'] + q['w'] * e / d * 2.2)
            o.scale = (max(1e-3, size),) * 3
            for x in [o] + list(o.children):
                x.hide_render = age >= 1
        fling = {7: (0.27, 1.10, 1.0), 8: (0.43, 1.05, 0.95), 9: (0.52, 0.88, 0.70), 10: (0.57, 0.68, 0.34)}
        x, z, size = fling.get(k, (top[0] + 0.035, top[1] + (0.022 if k else 0.10), 1.0 if k else 1.5))
        self.hat.location = (x, -0.03, z)
        self.hat.rotation_euler = (0.3, 0.2 + max(0, k - 6) * 1.5, 0.4)
        self.hat.scale = (1.55 * size,) * 3

    def gone(self, off):
        for o in [q['o'] for q in self.items] + [self.hat]:
            for x in [o] + list(o.children):
                x.hide_render = bool(off)


def gen(what, ppu, samples, out, every=1, at=()):
    """만들 것마다 [이름, 창, 장의 목록]."""
    made = []
    need = {FireWater: ('fire_in', 'fire', 'fire_water', 'water', 'water_door'), Door: ('water_door', 'door', 'door_open', 'door_bear'), Bear: ('door_bear', 'bear', 'bear_ball'), Ball: ('bear_ball', 'ball'), Tufts: ('door_bear',)}
    for C in (FireWater, Door, Bear, Ball, Tufts):
        if what != ['all'] and not set(what) & set(need[C]):      # 이번에 안 쓰는 것은 짓지 않는다
            made.append(None)
            continue
        try:
            made.append(C())
            say('지음', C.__name__)
        except Exception:
            traceback.print_exc()
            made.append(None)
    fw, dr, br, bl, tf = made
    allof = [o for o in made if o]

    def only(*on):
        for o in allof:
            o.gone(o not in on)
    fire_box = (CX - 0.50, CX + 0.50, -0.14, 1.20)            # 막 솟는 불꽃의 끝까지 담는다
    wide_box = (CX - 0.52, CX + 0.52, -0.14, 1.22)
    burst_box = (CX - 0.92, CX + 1.24, -0.16, 1.50)           # 오른쪽으로 멀리 나는 양털이 틀에 잘리지 않게

    def fire_in(i):
        only(fw)
        k = (i + 1) / 7
        fw.pose(t=i / 12, born=float(ease(0, 1, k)), tall=0.55 + 0.75 * float(ease(0, 0.8, k)) - 0.30 * float(ease(0.8, 1.0, k)), pool=0)

    def fire(i):
        only(fw)
        fw.pose(t=i / 12)

    def fire_water(i):
        only(fw)
        k = i / 11
        tall = 1 + 0.25 * math.sin(math.pi * min(1, k * 3)) - 0.55 * math.exp(-((k - 0.62) / 0.13) ** 2)
        fw.pose(t=k, wet=float(ease(0.08, 0.80, k)) * 1.0, tall=tall, pool=float(ease(0.45, 0.95, k)) * (1 + 0.12 * math.sin(math.pi * k)), logs=1 - float(ease(0.35, 0.75, k)), drops=float(ease(0.5, 0.7, k)))

    def water(i):
        only(fw)
        fw.pose(t=i / 8, wet=1.0, pool=1.0, logs=0, drops=1.0)

    def water_door(i):
        k = i / 13
        g = float(ease(0.0, 0.32, k))
        rise = float(ease(0.20, 0.80, k))
        only(fw, dr) if k < 0.62 else only(dr)
        if k < 0.62:
            fw.pose(t=k * 1.4, wet=1.0, pool=1 - 0.55 * g - 0.5 * float(ease(0.3, 0.6, k)), logs=0, gather=g * 0.75, back=g, tall=1 + 0.5 * g - 1.0 * float(ease(0.34, 0.60, k)), wide=1 - 0.7 * float(ease(0.34, 0.60, k)), drops=1 - g)
        edge = lambda v, x: ease(0.80 - 0.22 * (1 - rise), 1.02, v + 0.05 * np.sin(x * 40 + k * 20)) * (1 - float(ease(0.80, 0.98, k))) + 0.35 * (1 - float(ease(0.45, 0.9, k))) * (np.sin(x * 60 + v * 9 + k * 25) > 0.55)
        dr.pose(rise=max(0.02, rise), t=k * 3, foam=edge, knob=(0 if k < 0.80 else 1.25 if k < 0.88 else 1.0), foot=float(ease(0.68, 0.84, k)))
        if rise < 0.03:
            dr.gone(True)

    def door(i):
        only(dr)
        dr.pose(open_=0.0)

    def door_open(i):
        only(dr)
        dr.pose(open_=float(ease(0, 1, (i + 1) / 7)) * 1.0)

    def door_bear(i):
        """뒤집힌 문이 벽에서 뛰어내려 납작 눌리고, 눌린 자리에서 파란 양털이 터진다. 양털이 가린 사이에 곰이 튀어 오른다.
        문의 발 둘이 있던 자리에서 귀가, 손잡이 둘이 있던 자리에서 눈이 먼저 나온다."""
        burst = 6
        if i < burst:                                             # 0 벽에서 1 뛰고 2 닿고 3 눌리고 4 더 눌리고 5 터질 듯 떤다
            only(dr)
            land, hop, tall, wide, flat = [(0.0, 0.0, 1.0, 1.0, 0), (0.55, 0.13, 1.08, 0.95, 0), (1.0, 0.0, 0.80, 1.12, 0.35), (1.0, 0.0, 0.42, 1.34, 0.85), (1.0, 0.0, 0.25, 1.48, 1.0), (1.0, 0.0, 0.30, 1.40, 1.25)][i]
            for q in dr.leaf:
                q['piv'].rotation_euler.z = 0
            dr.pose(open_=0.0)
            mid = (DZ0 + DZ1) / 2
            for q in dr.leaf:                                     # 눌릴수록 앞뒤로 두툼해지고 옆이 둥글게 삐져나온다
                P = q['so'].rest.copy()
                v = (P[:, 2] - mid) / ((DZ1 - DZ0) / 2)
                h = P[:, 0] / (DW / 2)
                bulge = np.sqrt(np.clip(1 - np.abs(v) ** 3, 0, 1)) * np.sqrt(np.clip(1 - np.abs(h) ** 3, 0, 1))
                P[:, 1] += np.where(P[:, 1] < 0, -1, 1) * 0.15 * flat * bulge
                P[:, 0] *= 1 + 0.13 * flat * (1 - v * v)
                q['so'].set(P)
                q['knob'].location.y = -0.052 - 0.150 * flat
            T, G, R = Matrix.Translation, Matrix.Diagonal, Matrix.Rotation(math.pi, 4, 'Y')
            z = mid * (1 - land) + (DZ1 - DZ0) / 2 * tall * land + hop
            M = T(Vector((CX, WALL * (1 - land) - 0.02 + 0.035 * land, z))) @ G((wide, 1, tall, 1)) @ R @ T(Vector((-CX, -(WALL - 0.035), -mid)))
            for q in dr.leaf:
                q['piv'].matrix_world = M @ T(Vector((CX + q['s'] * DW / 2, WALL - 0.035, 0)))
            return
        k = i - burst                                             # 터진 뒤의 장 수
        only(br, tf)
        tall = [0.40, 0.98, 1.24, 1.13, 0.82, 1.09, 0.96, 1.02, 1.0, 1.0, 1.0][k]
        up = [0.0, 0.02, 0.17, 0.15, 0.0, 0.03, 0.0, 0.0, 0.0, 0.0, 0.0][k]
        wide = 1 / math.sqrt(tall) if tall < 1 else 1 - (tall - 1) * 0.62
        shake = [0, 0, 0, 0, 0, 0, 0.055, -0.045, 0.022, 0, 0][k]      # 몸을 부르르 털어 남은 양털을 떨어낸다

        def spring_up(P):
            q = P * np.array([wide, wide, tall], np.float32)
            q[:, 0] += shake * np.clip(P[:, 2] / 0.95, 0, 1) ** 1.6
            return q
        br.pose(spring_up, blue=0.0, face=1.0, eyes='open', ek=1.18 if k < 5 else 1.0, loc=(CX, 0, up))
        tf.pose(k, (shake * 0.9, 0.898 * tall + up))
        if k == 0:                                                # 터지는 한 장은 양털과 두 눈뿐이다. 손잡이가 있던 자리에서 눈이 먼저 나온다
            br.gone(True)
            for e in br.eyes:
                e.hide_render = False

    def bear(i):
        only(br)
        br.pose(eyes='open' if i == 0 else 'shut')

    def bear_hug(i):
        only()
        if not hug:
            hug.append(Hug())
        hug[0].show(i)
    hug = []

    def bear_ball(i):
        k = i / 10
        c = float(ease(0.0, 0.62, k))
        R = Ball.R
        if k < 0.60:
            only(br)

            def roll(P):
                """고개를 숙이고 팔다리를 안아 둥글게 만다."""
                q = P.copy()
                d = P - np.array([0, 0, 0.44], np.float32)
                n = d / (np.linalg.norm(d * np.array([1, 1.1, 0.62], np.float32), axis=1, keepdims=True) + 1e-6)
                b = np.arctan2(np.maximum(0, P[:, 2] - 0.35), 0.5)          # 위쪽일수록 앞으로 말린다
                a = b * 1.5 * c
                y, z = P[:, 1], P[:, 2] - 0.30
                q[:, 1], q[:, 2] = y * np.cos(a) - z * np.sin(a) * 0.55, 0.30 + z * np.cos(a) + y * np.sin(a) * 0.4
                e = q - np.array([0, -0.02 * c, R], np.float32)
                ln = np.linalg.norm(e, axis=1, keepdims=True) + 1e-6
                s = np.array([0, 0, R], np.float32) + e / ln * (R * (0.90 + 0.10 * np.minimum(1, ln / 0.5)))
                return q * (1 - c) + s * c
            sq = 1 - 0.10 * math.sin(math.pi * min(1, k * 2.5))
            br.pose(lambda P: roll(P) * np.array([1 + (1 - sq) * 0.5, 1, sq], np.float32), face=1 - float(ease(0.30, 0.56, k)), ek=1 - float(ease(0.26, 0.50, k)), hair=1 - 0.55 * c)
        else:
            only(bl)
            q = float(ease(0.56, 0.86, k))
            turn_knob('bown', 1 - q)
            bl.pose(seam=float(ease(0.70, 0.98, k)), k=1 + 0.06 * math.sin(math.pi * (k - 0.6) * 2.5))

    def ball(i):
        only(bl)
        bl.pose()
    def stitch(i):
        only()
        import street
        th = L.mat('stitchglow', '#F4E9D4', rough=0.8, emit='#FFF1D6', estr=1.0)
        old = set(bpy.data.objects)
        street.stitches(th)
        extra.extend(o for o in bpy.data.objects if o not in old)
        for o in extra:
            o.lightgroup = 'self'
    extra = []
    LIST = {'stitch': ((CX - 0.36, CX + 0.36, -0.06, 1.20), 1, stitch), 'fire_in': (fire_box, 7, fire_in), 'fire': (fire_box, 12, fire), 'fire_water': (fire_box, 12, fire_water), 'water': (fire_box, 8, water),
            'water_door': (wide_box, 14, water_door), 'door': ((CX - 0.36, CX + 0.36, -0.06, 1.20), 1, door), 'door_open': ((CX - 0.36, CX + 0.36, -0.06, 1.20), 7, door_open),
            'door_bear': (burst_box, 17, door_bear), 'bear': ((CX - 0.44, CX + 0.44, -0.12, 1.06), 2, bear), 'bear_hug': ((CX - 0.54, CX + 0.54, -0.12, 1.06), 4, bear_hug), 'bear_ball': ((CX - 0.44, CX + 0.44, -0.12, 1.06), 11, bear_ball), 'ball': ((CX - 0.34, CX + 0.34, -0.08, 0.60), 1, ball)}
    for k in (LIST if what == ['all'] else what):
        box, n, fn = LIST[k]
        try:
            t = time.time()
            turn_knob('brown', 0)
            turn_knob('blue', 0)
            turn_knob('bown', 0)
            sh = Shot(os.path.join(out, k), box, ppu, samples=samples)
            ids = [i for i in at if i < n] if at else list(range(0, n, every))
            for i in ids:
                fn(i)
                sh.snap()
            sh.save(ids=np.array(ids), n=n)
            for o in extra:
                o.hide_render = True
            extra.clear()
            if hug:
                hug[0].gone(True)
            S.contact(os.path.join(out, k + '.png'), os.path.join(out, k), LOOK_LIT)
            say(k, f'{(time.time() - t) / len(ids):.1f}초/장')
        except Exception:
            traceback.print_exc()


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = dict(o.split('=') for o in a if '=' in o)
    L.reset()
    S.six_lights(0.45, floor=True)
    # 바닥은 카메라에 보이지 않게 두고 되튀는 빛과 닿은 자리의 그늘만 준다
    fl = L.mesh('floor', [(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [(0, 1, 2, 3)], L.mat('floorm', '#6E655C', rough=1.0))
    fl.is_holdout = True
    gen(a[0].split(','), float(a[1]), int(a[2]), a[3], int(opt.get('every', 1)), [int(i) for i in opt['at'].split('+')] if 'at' in opt else ())
    say('끝')
