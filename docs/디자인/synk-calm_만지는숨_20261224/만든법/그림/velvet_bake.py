import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
# 벨벳의 결을 실시간으로 쓰기 위해 재는 값 둘
#  표: 눕는 쪽과 빛 사이의 각(13) x 빛 높이(6) x 눕는 정도(4)의 평균 밝기(천 색마다)
#  결: 눕는 쪽 16가지의 올 무늬(이어 붙는 5cm 조각)
A = args(); out = A[0]; what = A[1]
DENS = 78e6
FAB = {
 'ink':  ((.0075, .0085, .0115), (.022, .026, .036), (.60, .64, .72), .13),
 'navy': ((.006, .012, .034), (.016, .034, .092), (.42, .54, .82), .13),
 'moss': ((.007, .022, .014), (.026, .062, .038), (.52, .70, .58), .13),
 'wine': ((.036, .004, .008), (.110, .012, .022), (.80, .46, .48), .13),
 'ash':  ((.17, .165, .158), (.36, .352, .338), (.86, .85, .83), .10),
}
ELS = [8, 18, 30, 44, 60, 82]; TILTS = [22, 38, 52, 66]; ND = 13

def pile(name, x, y, ang, tilt, rng, mat_, z=0.0, spread=.16):
    N = len(x); ang = ang + rng.normal(0, spread, N)
    L = .0021 * (1 + rng.normal(0, .10, N)); t_ = np.radians(np.clip(tilt + rng.normal(0, 7, N), 4, 84))
    hx, hy, hz = np.cos(ang) * np.sin(t_), np.sin(ang) * np.sin(t_), np.cos(t_)
    P = np.empty((N, 4, 3), np.float32)
    for k, t in enumerate((0, .36, .7, 1.0)):
        b = t ** 1.5; q = t * .35 + b * .65
        P[:, k, 0] = x + hx * L * q; P[:, k, 1] = y + hy * L * q; P[:, k, 2] = z + L * (t * hz + (1 - hz) * t * (1 - t) * .9)
    cu = bpy.data.hair_curves.new(name); cu.add_curves([4] * N)
    cu.attributes['position'].data.foreach_set('vector', P.reshape(-1))
    cu.attributes.new('radius', 'FLOAT', 'POINT').data.foreach_set('value', np.tile(np.array([3.0e-5, 2.8e-5, 2.2e-5, 1.0e-5], np.float32), N))
    cu.attributes.new('tint', 'FLOAT', 'CURVE').data.foreach_set('value', rng.random(N).astype(np.float32))
    o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(mat_); return o

def fibre(c0, c1, spec, amt):
    m, n, l = mat('v'); mo = n.new('ShaderNodeOutputMaterial'); ms = n.new('ShaderNodeMixShader'); d = n.new('ShaderNodeBsdfDiffuse'); hr = n.new('ShaderNodeBsdfHair'); ht = n.new('ShaderNodeBsdfHair'); ht.component = 'Transmission'; m2 = n.new('ShaderNodeMixShader')
    at = n.new('ShaderNodeAttribute'); at.attribute_name = 'tint'; mc = n.new('ShaderNodeMix'); mc.data_type = 'RGBA'; l.new(at.outputs['Fac'], mc.inputs[0]); mc.inputs[6].default_value = (*c0, 1); mc.inputs[7].default_value = (*c1, 1)
    l.new(mc.outputs[2], d.inputs[0]); l.new(mc.outputs[2], ht.inputs['Color']); hr.inputs['Color'].default_value = (*spec, 1); hr.inputs['RoughnessU'].default_value = .22; hr.inputs['RoughnessV'].default_value = .9; hr.inputs['Offset'].default_value = math.radians(5)
    m2.inputs[0].default_value = .35; l.new(d.outputs[0], m2.inputs[1]); l.new(ht.outputs[0], m2.inputs[2]); ms.inputs[0].default_value = amt; l.new(m2.outputs[0], ms.inputs[1]); l.new(hr.outputs[0], ms.inputs[2]); l.new(ms.outputs[0], mo.inputs[0]); return m

def base(c):
    bm, bn, bl = mat('b'); bo = bn.new('ShaderNodeOutputMaterial'); bd = bn.new('ShaderNodeBsdfDiffuse'); bd.inputs[0].default_value = (*c, 1); bl.new(bd.outputs[0], bo.inputs[0]); return bm

def ortho(size, sx, sy):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera = o
    c.type = 'ORTHO'; c.ortho_scale = size; o.location = (0, 0, .5); return o

def sun(az, el, e=1.0, ang=6):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = e; l.angle = math.radians(ang); o = bpy.data.objects.new('sun', l); bpy.context.scene.collection.objects.link(o)
    from mathutils import Vector
    d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); return o

def exr(path):
    s = bpy.context.scene; s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.color_depth = '32'; s.render.filepath = path; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[..., :3]

if what == 'table':
    PITCH = .022; HALF = .0085; px = 24
    for name in A[2].split(','):
        c0, c1, sp, amt = FAB[name]; W, H = ND * px, len(TILTS) * px
        s = fresh(W, H, 1024); s.cycles.use_denoising = False; s.cycles.use_adaptive_sampling = False; s.view_settings.view_transform = 'Raw'
        try: s.view_settings.look = 'None'
        except Exception: pass
        world((0, 0, 0), 0); m = fibre(c0, c1, sp, amt); rng = np.random.default_rng(5)
        n = int(DENS * (2 * HALF) ** 2)
        xs, ys, an, ti = [], [], [], []
        for j, tl in enumerate(TILTS):
            for i in range(ND):
                cx = (i - (ND - 1) / 2) * PITCH; cy = (j - (len(TILTS) - 1) / 2) * PITCH
                xs.append(cx + rng.uniform(-HALF, HALF, n)); ys.append(cy + rng.uniform(-HALF, HALF, n)); an.append(np.full(n, math.pi * i / (ND - 1))); ti.append(np.full(n, float(tl)))
        pile('p', np.concatenate(xs), np.concatenate(ys), np.concatenate(an), np.concatenate(ti), rng, m)
        g = grid('b', 2, 2, lambda u, v: ((u - .5) * PITCH * ND, (.5 - v) * PITCH * len(TILTS), u * 0)); g.data.materials.append(base(c0))
        ortho(PITCH * ND, W, H)
        T = np.zeros((len(ELS), len(TILTS), ND, 3), np.float32)
        for k, el in enumerate(ELS):
            su = sun(0.0, math.radians(el)); a = exr(os.path.join(out, '_t.exr')); bpy.data.objects.remove(su)
            for j in range(len(TILTS)):
                for i in range(ND):
                    T[k, j, i] = a[j * px + 8:j * px + 17, i * px + 8:i * px + 17].mean((0, 1))
        # 사방에서 고르게 오는 빛
        world((1, 1, 1), 1.0); a = exr(os.path.join(out, '_t.exr'))
        S = np.array([[a[j * px + 8:j * px + 17, i * px + 8:i * px + 17].mean((0, 1)) for i in range(ND)] for j in range(len(TILTS))], np.float32)
        np.savez(os.path.join(out, f'table_{name}.npz'), T=T, S=S, els=ELS, tilts=TILTS)
        print('표', name, 'ratio', np.round(T[2, 2, :, 1] / T[2, 2, :, 1].max(), 3).tolist(), 'max', float(T.max()), 'sky', np.round(S[:, 0], 4).tolist(), flush=True)

if what == 'tile':
    name = A[2]; K = int(A[3]); PX = int(A[4]); SIZE = float(A[5]); tilt = float(A[6]); lightaz, lightel = math.radians(float(A[7])), math.radians(float(A[8]))
    c0, c1, sp, amt = FAB[name]; rng0 = np.random.default_rng(21)
    N = int(DENS * SIZE ** 2); rx, ry = rng0.uniform(-SIZE / 2, SIZE / 2, N), rng0.uniform(-SIZE / 2, SIZE / 2, N)
    # 올은 천의 짜임을 따라 가볍게 줄을 맞춘다
    row = SIZE / round(SIZE / .00042); ry = ry + .30 * ((np.round(ry / row) * row) - ry)
    seedang = rng0.normal(0, 1, N); 
    def lowf(X, Y, k):
        q = np.zeros_like(X); r = np.random.default_rng(k)
        for _ in range(9):
            fx, fy = r.integers(-7, 8), r.integers(-7, 8); q += np.sin(2 * np.pi * (fx * X + fy * Y) / SIZE + r.uniform(0, 6.28)) / 3
        return q
    la, lt = lowf(rx, ry, 3), lowf(rx, ry, 4)
    acc = []
    for k in range(K):
        s = fresh(PX, PX, 420); s.cycles.use_denoising = False; s.cycles.adaptive_threshold = .02; s.view_settings.view_transform = 'Raw'
        m = fibre(c0, c1, sp, amt); world((1, 1, 1), .10)
        rng = np.random.default_rng(33); M = .0035
        X, Y, LA, LT = [rx], [ry], [la], [lt]
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if dx == dy == 0: continue
                X.append(rx + dx * SIZE); Y.append(ry + dy * SIZE); LA.append(la); LT.append(lt)
        X, Y, LA, LT = map(np.concatenate, (X, Y, LA, LT)); idx = np.tile(np.arange(N), 9); keep = (np.abs(X) < SIZE / 2 + M) & (np.abs(Y) < SIZE / 2 + M)
        # 이웃 조각의 올도 같은 난수를 쓰게 번호로 뽑는다
        class R:  # 번호로 고정한 난수
            def __init__(s_, seed): s_.g = np.random.default_rng(seed)
            def normal(s_, a, b, n): return (s_.g.normal(a, b, N))[idx[keep]]
            def random(s_, n): return (s_.g.random(N))[idx[keep]]
        phi = 2 * math.pi * k / K
        pile('p', X[keep], Y[keep], np.full(keep.sum(), phi) + LA[keep] * .10, np.full(keep.sum(), tilt) + LT[keep] * 4.5, R(33), m)
        g = grid('b', 2, 2, lambda u, v: ((u - .5) * SIZE * 1.3, (.5 - v) * SIZE * 1.3, u * 0)); g.data.materials.append(base(c0))
        ortho(SIZE, PX, PX); sun(lightaz, lightel, 3.0, 8)
        a = exr(os.path.join(out, '_k.exr')); lum = a @ np.array([.2126, .7152, .0722], np.float32); acc.append(lum); print('결', k, 'mean', float(lum.mean()), 'sd/mean', float(lum.std() / lum.mean()), 'p99/mean', float(np.percentile(lum, 99) / lum.mean()), flush=True)
    np.save(os.path.join(out, f'tile_{name}.npy'), np.stack(acc))
