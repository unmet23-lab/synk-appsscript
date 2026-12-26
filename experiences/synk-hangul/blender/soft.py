# 말이 되는 골목 — 움직이는 양모: 정점을 함수로 옮기면 털이 따라오고, 한 장마다 빛 여섯을 나눠 굽는다.
import bpy, os, math
import numpy as np
import OpenImageIO as oiio
from mathutils import Vector
import felt as Q
from felt import L, NT, sock, setv, lin, say

SIX = ['front', 'left', 'top', 'right', 'bot', 'self']


def mesh_np(name, V, F, material, attrs=None, parent=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in np.asarray(V)], [], [tuple(int(i) for i in f) for f in F])
    me.update()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    for k, a in (attrs or {}).items():
        at = me.attributes.new(k, 'FLOAT', 'POINT')
        at.data.foreach_set('value', np.asarray(a, np.float32))
    ob = bpy.data.objects.new(name, me)
    L.link(ob, parent)
    if material:
        me.materials.append(material)
    return ob


class Soft:
    """쉼 자리(rest)를 아는 그물. set으로 옮기면 털도 함께 간다."""

    def __init__(self, ob):
        for md in list(ob.modifiers):                       # 모디파이어를 굳혀 정점 번호를 고정한다
            dg = bpy.context.evaluated_depsgraph_get()
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
            ob.modifiers.clear()
            ob.data = me
            break
        self.ob, self.hair = ob, []
        self.rest = self.read()
        self.co = self.rest.copy()

    def read(self):
        co = np.empty(len(self.ob.data.vertices) * 3, np.float32)
        self.ob.data.vertices.foreach_get('co', co)
        return co.reshape(-1, 3)

    def fuzz(self, per, length, radius, material, **k):
        k.setdefault('front', False)
        k.setdefault('far', False)
        f = Q.fuzz(self.ob, per, length, radius, material, None, **k)
        if f:
            self.hair.append(f)
        return f

    def set(self, co, hair=1.0):
        me = self.ob.data
        self.co = np.asarray(co, np.float32)
        me.vertices.foreach_set('co', self.co.ravel())
        me.update()
        no = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('normal', no)
        for f in self.hair:
            f.follow(self.co, no.reshape(-1, 3), hair)

    def hide(self, off):
        for o in [self.ob] + [h.h for h in self.hair]:
            o.hide_render = bool(off)


def paint_hair(fz, name, values):
    """가닥의 뿌리에서 읽은 값을 가닥 전체에 적는다(정점 속성 → 털 속성)."""
    v = values[fz.tri]
    r = (v * fz.W).sum(1)
    at = fz.cu.attributes.new(name, 'FLOAT', 'POINT')
    at.data.foreach_set('value', np.repeat(r, fz.steps).astype(np.float32))


def ease(a, b, x):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ───────────── 덩이: 모든 물건이 거쳐 가는 양모 뭉치
def lump_r(d, seed=0.0, amp=0.07):
    """방향마다의 반지름(1 언저리). 손으로 뭉친 솜처럼 울퉁불퉁하다."""
    s = np.array([[2.1, 1.3, 0.7], [-1.1, 2.6, 1.9], [1.7, -0.8, 2.9], [3.7, 2.2, -1.6]], np.float32)
    v = sum(np.sin(d @ s[i] * (1.2 + 0.5 * i) + seed + i * 1.7) for i in range(4)) / 4
    return 1 + amp * v


class Lump:
    """몸을 덩이 모양으로 모은다. c: 가운데, r: 세 방향 반지름."""

    def __init__(self, c=(0, 0, 0.26), r=(0.26, 0.24, 0.25), seed=0.0, amp=0.07):
        self.c, self.r, self.seed, self.amp = np.array(c, np.float32), np.array(r, np.float32), seed, amp

    def of(self, p, src=None, inner=0.0):
        """점마다 덩이 겉의 자리. src: 점들의 가운데와 크기(없으면 스스로 잰다)."""
        if src is None:
            lo, hi = p.min(0), p.max(0)
            src = ((lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-3))
        q = (p - src[0]) / src[1]
        n = np.linalg.norm(q, axis=1, keepdims=True)
        d = q / (n + 1e-6)
        k = 1 - inner * (1 - np.clip(n, 0, 1))
        return self.c + d * self.r * lump_r(d, self.seed, self.amp)[:, None] * k


# ───────────── 빛 여섯: 어느 쪽에서 빛이 오든 브라우저가 섞는다
def six_lights(cz=0.45, size=1.6, floor=False):
    Q.groups(SIX)
    c = Vector((0.22, 0, cz)) if floor else Vector((0, 0, cz))

    def put(g, off, e, s):
        o = Q.light(g, 'AREA', e, c + Vector(off), c, size=s)
        o.visible_camera = False
        return o
    put('front', (0.0, -5.0, 1.6), 300, 3.2)
    put('left', (-3.6, -1.7, 0.7), 150, size)
    put('right', (3.6, -1.7, 0.7), 150, size)
    put('top', (0.0, -1.7, 3.6), 150, size)
    put('bot', (0.0, -1.9, -3.4), 150, size)
    Q.sky('front', 0.30)


def front_view(w, h, ppu, samples=96):
    """글자와 틀처럼 화면을 똑바로 보는 것. 가운데가 원점이다."""
    old = L.scene().camera
    if old:
        bpy.data.objects.remove(old)
    cam = L.camera((0, -Q.D, 0), (0, 0, 0), 36 * Q.D / w)
    cam.data.sensor_fit = 'HORIZONTAL'
    L.setup_render((round(w * ppu), round(h * ppu)), samples, True, bounces=8)
    sc = L.scene()
    sc.cycles.use_denoising = False
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles_curves.shape = 'THICK'
    return (-w / 2, w / 2, -h / 2, h / 2)


class Shot:
    """한 자리에서 여러 장을 찍어 한 벌로 묶는다: 앞이름.npz { a: (장, 높이, 너비, 채널) }."""

    def __init__(self, path, box, ppu, names=SIX, samples=96, world=True, focus=(0.22, 0.1, 0.4)):
        self.path, self.box, self.names, self.frames, self.ppu = os.path.abspath(path), box, list(names), [], ppu
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        if world:
            Q.view(box, ppu, 0.0, focus, samples, transparent=True)
        self.tmp = self.path + '_t'
        self.names = [n for n in self.names]

    def snap(self):
        Q.bake(self.tmp, self.names, keep=('Alpha',))
        out = []
        for n in self.names + ['Alpha']:
            p = f'{self.tmp}_{n}.exr'
            im = oiio.ImageInput.open(p)
            a = np.asarray(im.read_image('float'))
            im.close()
            os.remove(p)
            a = a.reshape(a.shape[0], a.shape[1], -1)
            out.append(a[..., :1] if n == 'Alpha' else a[..., :3])
        self.frames.append(np.concatenate(out, 2).astype(np.float16))

    def save(self, **extra):
        np.savez(self.path + '.npz', a=np.stack(self.frames), box=np.array(self.box, np.float32), ppu=self.ppu, names=np.array(self.names), **extra)
        say('묶음', os.path.basename(self.path), len(self.frames), '장', self.frames[0].shape)


def contact(path, npz, look, cols=None, bg=(0.045, 0.06, 0.12)):
    """구운 장들을 한눈에 본다. look: {이름: (색, 세기)}"""
    import peek
    z = np.load(npz + '.npz', allow_pickle=False)
    a, names = z['a'].astype(np.float32), list(z['names'])
    cells = []
    for f in a:
        s = 0
        for n, (c, k) in look.items():
            i = names.index(n)
            s = s + f[..., i * 3:i * 3 + 3] * np.array(c, np.float32) * k
        al = np.clip(f[..., -1:], 0, 1)
        cells.append(peek.tone(s + np.array(bg, np.float32) * (1 - al)))
    cols = cols or min(len(cells), 6)
    rows = math.ceil(len(cells) / cols)
    h, w = cells[0].shape[:2]
    im = np.zeros((rows * h, cols * w, 3), np.float32)
    for i, c in enumerate(cells):
        im[i // cols * h:(i // cols + 1) * h, i % cols * w:(i % cols + 1) * w] = c
    im = (im * 255 + 0.5).astype(np.uint8)
    o = oiio.ImageOutput.create(path)
    o.open(path, oiio.ImageSpec(im.shape[1], im.shape[0], 3, 'uint8'))
    o.write_image(im)
    o.close()
    print('그림', path, im.shape, flush=True)
