# 거리장으로 빚기: 덩어리를 둥글게 이어 붙여 한 장의 매끈한 겉면으로 뽑는다.
# 구슬을 겹쳐 문지르는 lib3d.clay와 달리 이음매가 없고, 목에서 등까지 윤곽이 한 선으로 흐른다.
import math
import numpy as np
import bpy
import openvdb as vdb
import lib3d as L


def spline(pts, n):
    """Catmull-Rom. pts의 각 줄에 자리와 굵기를 함께 넣어도 된다."""
    P = np.array(pts, float)
    P = np.vstack([P[0] * 2 - P[1], P, P[-1] * 2 - P[-2]])
    m = len(P) - 3
    out = []
    for i in range(n):
        u = i / (n - 1) * m
        k = min(int(u), m - 1)
        t = u - k
        a, b, c, d = P[k:k + 4]
        out.append(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (-a + 3 * b - 3 * c + d) * t ** 3))
    return np.array(out)


class Form:
    """lo에서 hi까지 h 간격의 거리장. 안이 음수."""

    def __init__(self, lo, hi, h):
        self.lo, self.h = np.array(lo, float), h
        self.n = np.ceil((np.array(hi, float) - self.lo) / h).astype(int) + 1
        self.ax = [np.float32(self.lo[i] + h * np.arange(self.n[i])) for i in range(3)]
        self.d = np.full(tuple(self.n), 9.0, np.float32)

    def box(self, lo, hi):
        """상자 안의 격자 자리(잘라 셈해서 빠르게)."""
        s = []
        for i in range(3):
            a = int(np.clip(math.floor((lo[i] - self.lo[i]) / self.h), 0, self.n[i] - 1))
            b = int(np.clip(math.ceil((hi[i] - self.lo[i]) / self.h) + 1, a + 1, self.n[i]))
            s.append(slice(a, b))
        X, Y, Z = np.meshgrid(self.ax[0][s[0]], self.ax[1][s[1]], self.ax[2][s[2]], indexing='ij')
        return tuple(s), X, Y, Z

    # ── 덩어리
    def ball(self, c, r, rot=None, k=0.0, cut=False):
        c, r = np.array(c, float), np.array(r, float)
        m = float(max(r)) + abs(k) + self.h * 4
        s, X, Y, Z = self.box(c - m, c + m)
        P = [X - c[0], Y - c[1], Z - c[2]]
        if rot is not None:
            M = np.array(rot.to_3x3().transposed())
            P = [M[i][0] * P[0] + M[i][1] * P[1] + M[i][2] * P[2] for i in range(3)]
        a = np.sqrt(sum((P[i] / r[i]) ** 2 for i in range(3))) + 1e-6
        b = np.sqrt(sum((P[i] / r[i] ** 2) ** 2 for i in range(3))) + 1e-6
        self._put(s, a * (a - 1) / b, k, cut)

    def limb(self, pts, k=0.0, n=40, squash=(1, 1, 1), cut=False):
        """pts: (x, y, z, r) 줄. 굵기가 매끈하게 바뀌는 대롱. squash로 납작하게. 토막마다 제 둘레만 셈한다."""
        q = spline(pts, n)
        sq = np.array(squash, float)
        m = abs(k) + self.h * 4
        lo = (q[:, :3] - q[:, 3:4] * sq).min(0) - m
        hi = (q[:, :3] + q[:, 3:4] * sq).max(0) + m
        s, X, Y, Z = self.box(lo, hi)
        d = np.full(X.shape, 9.0, np.float32)
        off = [w.start for w in s]
        for i in range(n - 1):
            a, b, ra, rb = q[i][:3], q[i + 1][:3], q[i][3], q[i + 1][3]
            r = max(ra, rb)
            w = []
            for c in range(3):
                u = int(math.floor((min(a[c], b[c]) - r * sq[c] - m - self.lo[c]) / self.h)) - off[c]
                v = int(math.ceil((max(a[c], b[c]) + r * sq[c] + m - self.lo[c]) / self.h)) + 1 - off[c]
                w.append(slice(int(np.clip(u, 0, X.shape[c] - 1)), int(np.clip(v, 1, X.shape[c]))))
            w = tuple(w)
            A, e = a / sq, (b - a) / sq
            x, y, z = X[w] / sq[0] - A[0], Y[w] / sq[1] - A[1], Z[w] / sq[2] - A[2]
            t = np.clip((x * e[0] + y * e[1] + z * e[2]) / max(1e-9, float(e @ e)), 0, 1)
            d[w] = np.minimum(d[w], np.sqrt((x - e[0] * t) ** 2 + (y - e[1] * t) ** 2 + (z - e[2] * t) ** 2) - (ra + (rb - ra) * t))
        self._put(s, d * float(sq.min()), k, cut)

    def field(self, fn, lo, hi, k=0.0, cut=False):
        """fn(X, Y, Z)이 돌려주는 거리."""
        s, X, Y, Z = self.box(lo, hi)
        self._put(s, fn(X, Y, Z), k, cut)

    def _put(self, s, d, k, cut):
        o = self.d[s]
        if cut:
            a, b = -o, d
            if k > 0:
                q = np.maximum(k - np.abs(a - b), 0) / k
                self.d[s] = -(np.minimum(a, b) - q ** 3 * k / 6)
            else:
                self.d[s] = np.maximum(o, -d)
        elif k > 0:
            q = np.maximum(k - np.abs(o - d), 0) / k
            self.d[s] = np.minimum(o, d) - q ** 3 * k / 6
        else:
            self.d[s] = np.minimum(o, d)

    def fork(self):
        g = Form.__new__(Form)
        g.lo, g.h, g.n, g.ax, g.d = self.lo, self.h, self.n, self.ax, self.d.copy()
        return g

    def join(self, *others, k=0.0):
        """갈라 빚은 것을 다시 합친다. 저마다 몸을 품고 있어 몸에는 이음매가 없고, 갈래 사이만 k만큼 둥글다."""
        for g in others:
            if k > 0:
                q = np.maximum(k - np.abs(self.d - g.d), 0) / k
                q[self.d == g.d] = 0          # 같은 몸은 부풀리지 않는다
                self.d = np.minimum(self.d, g.d) - q ** 3 * k / 6
            else:
                self.d = np.minimum(self.d, g.d)

    def soften(self, times=1):
        """거리장을 고르게 문질러 잔각을 지운다."""
        d = self.d
        for _ in range(times):
            for a in range(3):
                e = d.copy()
                u = [slice(None)] * 3
                p, q, r = list(u), list(u), list(u)
                p[a], q[a], r[a] = slice(0, -2), slice(1, -1), slice(2, None)
                e[tuple(q)] = 0.25 * d[tuple(p)] + 0.5 * d[tuple(q)] + 0.25 * d[tuple(r)]
                d = e
        self.d = d

    def mesh(self, name, material, parent=None, smooth=2, floor=None):
        g = vdb.FloatGrid(9.0)
        g.copyFromArray(np.float32(self.d))
        g.transform = vdb.createLinearTransform(voxelSize=self.h)
        g.transform.postTranslate(tuple(float(v) for v in self.lo))
        V, F = g.convertToQuads(isovalue=0.0)
        V = np.array(V, np.float32)
        if floor is not None:
            V[:, 2] = np.maximum(floor, V[:, 2])
        F = np.array(F)[:, ::-1]
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(V))
        me.vertices.foreach_set('co', V.ravel())
        me.loops.add(len(F) * 4)
        me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32))
        me.polygons.add(len(F))
        me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 4, 4, dtype=np.int32))
        me.update(calc_edges=True)
        me.validate()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        ob = bpy.data.objects.new(name, me)
        L.link(ob, parent)
        me.materials.append(material)
        if smooth:
            sm = ob.modifiers.new('sm', 'SMOOTH')
            sm.factor, sm.iterations = 0.5, smooth
            bpy.context.view_layer.update()
            ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
            out = bpy.data.meshes.new_from_object(ev)
            ob.modifiers.clear()
            ob.data = out
            bpy.data.meshes.remove(me)
        # 바깥을 보는지 확인한다(뒤집혀 있으면 털이 안으로 난다)
        me = ob.data
        co, no = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', co)
        me.vertices.foreach_get('normal', no)
        co, no = co.reshape(-1, 3), no.reshape(-1, 3)
        top = co[:, 2].argmax()
        if no[top][2] < 0:
            me.flip_normals()
            me.update()
        return ob
