# 물건을 면마다 정면에서 찍어 판으로 만든다. 털 가장자리는 투명값으로 남고, 달빛과 등불과 가게 불은 따로 담긴다.
#   바탕(base)  겉의 색과 결, 투명값
#   빛(light)   R 달과 하늘, G 가로등, B 가게 안과 간판의 불. 밝기는 (값/4)의 제곱근으로 담는다
import bpy, ctypes, json, math, os, sys, time
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.normpath(os.path.join(HERE, '../../../docs/디자인/솔리오_3D사무실_20261219/블렌더'))
sys.path[:0] = [HERE, LIB]
import lib3d as L

GROUPS = ('moon', 'lamp', 'shop')


# ───────────── 노이즈 지우기(블렌더에 든 OIDN을 바로 부른다)
class Oidn:
    def __init__(self):
        root = os.path.join(os.path.dirname(bpy.app.binary_path), 'blender.shared')
        os.add_dll_directory(root)
        name = next(n for n in sorted(os.listdir(root)) if n.lower().startswith('openimagedenoise') and n.endswith('.dll') and 'core' not in n and 'device' not in n)
        d = self.d = ctypes.CDLL(os.path.join(root, name)); P, S, C = ctypes.c_void_p, ctypes.c_size_t, ctypes.c_char_p
        d.oidnNewDevice.restype = P; d.oidnNewDevice.argtypes = [ctypes.c_int]; d.oidnCommitDevice.argtypes = [P]
        d.oidnNewFilter.restype = P; d.oidnNewFilter.argtypes = [P, C]
        d.oidnSetSharedFilterImage.argtypes = [P, C, P, ctypes.c_int, S, S, S, S, S]
        d.oidnSetFilterBool.argtypes = [P, C, ctypes.c_bool]; d.oidnCommitFilter.argtypes = [P]; d.oidnExecuteFilter.argtypes = [P]; d.oidnReleaseFilter.argtypes = [P]
        d.oidnGetDeviceError.argtypes = [P, ctypes.POINTER(C)]; d.oidnGetDeviceError.restype = ctypes.c_int
        self.dev = d.oidnNewDevice(1); d.oidnCommitDevice(self.dev)

    def __call__(self, color, albedo=None, normal=None):
        d = self.d; H, W, _ = color.shape; f = d.oidnNewFilter(self.dev, b'RT'); keep = []
        def put(k, a):
            a = np.ascontiguousarray(a, np.float32); keep.append(a); d.oidnSetSharedFilterImage(f, k, a.ctypes.data, 3, W, H, 0, 0, 0); return a
        put(b'color', color)
        if albedo is not None: put(b'albedo', np.clip(albedo, 0, 1))
        if normal is not None: put(b'normal', normal)
        out = put(b'output', np.zeros_like(color)); d.oidnSetFilterBool(f, b'hdr', True); d.oidnCommitFilter(f); d.oidnExecuteFilter(f)
        e = ctypes.c_char_p(); code = d.oidnGetDeviceError(self.dev, ctypes.byref(e)); d.oidnReleaseFilter(f)
        if code: raise RuntimeError(f'OIDN {code} {e.value}')
        return out


# ───────────── 무대와 빛
def stage(samples=96):
    L.reset(); L.setup_render((512, 512), samples, transparent=True)
    s = L.scene(); s.cycles.use_denoising = False; s.cycles.adaptive_threshold = 0.02; s.render.use_persistent_data = True; s.cycles.max_bounces = 6
    s.view_settings.view_transform = 'Raw'
    try: s.view_settings.look = 'None'
    except Exception: pass
    vl = bpy.context.view_layer
    for g in GROUPS: vl.lightgroups.add(name=g)
    vl.cycles.denoising_store_passes = True
    w = bpy.data.worlds.new('night'); s.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
    # 하늘빛은 위가 밝고 아래가 어둡다. 그래야 처마 밑과 틈에 깊이가 생긴다
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mr.inputs[0]); mr.inputs[1].default_value = -.35; mr.inputs[2].default_value = .9; mr.inputs[3].default_value = .10; mr.inputs[4].default_value = 1.0
    nt.links.new(mr.outputs[0], bg.inputs[1]); bg.inputs[0].default_value = (1, 1, 1, 1); w.lightgroup = 'moon'
    m = L.lamp('moon', 'SUN', 2.2, (1, 1, 1), loc=(0, 0, 10), aim=None, angle=math.radians(9)); m.rotation_euler = (math.radians(38), math.radians(-24), 0); m.lightgroup = 'moon'
    return s


def light(kind, loc, energy, size=.3, group='shop', aim=None, color=(1, 1, 1), **kw):
    ob = L.lamp(f'{group}-{kind}', kind, energy, color, loc=loc, aim=aim, size=size if kind == 'AREA' else None, **kw)
    if kind in ('POINT', 'SPOT'): ob.data.shadow_soft_size = size
    ob.lightgroup = group; ob.visible_camera = False
    return ob


def street_lamps(span=9.0, front=-3.0, high=5.2, energy=900):
    for x in (-span / 2, span / 2): light('POINT', (x, front, high), energy, size=.32, group='lamp')


def lamp_group(ob, group='shop'):
    """빛나는 물건이 어느 불에 드는지 정한다."""
    ob.lightgroup = group; return ob


# ───────────── 판
class Cards:
    groups, extra = GROUPS, ()          # 따로 담을 빛의 묶음, 재질이 따로 내보내는 겹(AOV)

    def __init__(self, name, samples=96):
        self.name, self.samples, self.items, self.sets = name, samples, [], {}

    def tag(self, key, *obs):
        for o in obs:
            for q in [o, *o.children_recursive]: self.sets.setdefault(key, []).append(q)
        return obs[0] if len(obs) == 1 else obs

    def card(self, key, center, right, up, w, h, ppm, see, lift=1.5, depth=6.0, turn=False, mirror=None, box=None, twin=None, pre=None):
        """center에 놓인 w x h 판. right와 up은 판의 두 방향, see는 이 판에 보일 물건 묶음. turn이면 늘 눈 쪽을 본다.
        mirror는 좌우로 뒤집어 하나 더 세울 때의 가운데 x, box는 창 안쪽 벽의 깊이, twin은 뒷면에 같은 그림을 하나 더 붙일 때의 두께, pre는 찍기 직전에 할 일"""
        r, u = Vector(right).normalized(), Vector(up).normalized(); n = r.cross(u).normalized()
        self.items.append(dict(key=key, c=Vector(center), r=r, u=u, n=n, w=w, h=h, px=(max(8, round(w * ppm)), max(8, round(h * ppm))), see=[see] if isinstance(see, str) else list(see), lift=lift, depth=depth, turn=turn, mirror=mirror, box=box, twin=twin, pre=pre))

    def render(self, out, quick=False):
        import OpenImageIO as oiio
        s = L.scene(); den = Oidn(); s.cycles.samples = 24 if quick else self.samples; cam = bpy.data.objects.new('cardcam', bpy.data.cameras.new('cardcam')); L.link(cam); s.camera = cam
        cam.data.type = 'ORTHO'; cam.data.clip_start = .001
        s.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; s.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; s.render.image_settings.color_depth = '32'
        every = [o for o in s.objects if o.type in ('MESH', 'CURVE', 'CURVES', 'FONT')]; got = []; tmp = os.path.join(out, f'_{self.name}.exr'); t0 = time.time()
        for it in self.items:
            if it['pre']: it['pre']()
            show = {o.name for k in it['see'] for o in self.sets[k]}
            for o in every: o.visible_camera = o.name in show
            W, H = [max(8, round(v * (.5 if quick else 1))) for v in it['px']]; s.render.resolution_x, s.render.resolution_y = W, H
            c = it['c'] + it['n'] * it['lift']; cam.matrix_world = Matrix.Translation(c) @ Matrix((it['r'], it['u'], it['n'])).transposed().to_4x4()
            cam.data.ortho_scale = it['w'] if W >= H else it['h']; cam.data.sensor_fit = 'HORIZONTAL' if W >= H else 'VERTICAL'; cam.data.clip_end = it['lift'] + it['depth']
            s.render.filepath = tmp; bpy.ops.render.render(write_still=True)
            f = oiio.ImageInput.open(tmp); ch, parts, i = [], [], 0          # 블렌더 5는 겹마다 한 장씩 나눠 담는다
            while f.seek_subimage(i, 0):
                sp = f.spec(); part = np.array(f.read_image(i, 0, 0, sp.nchannels, 'float'), np.float32).reshape(sp.height, sp.width, sp.nchannels); pre = sp.get_string_attribute('oiio:subimagename') or sp.get_string_attribute('name')
                parts.append(part); ch += [n if '.' in n else f'{pre}.{n}' for n in sp.channelnames]; i += 1
            f.close(); a = np.concatenate(parts, -1)
            def pick(*want):
                for w_ in want:
                    ix = [i for i, n in enumerate(ch) if w_ in n]
                    if len(ix) >= 3: return a[..., [next(i for i in ix if ch[i].endswith('.' + q)) for q in ('RGB' if any(ch[i].endswith('.R') for i in ix) else 'XYZ')]]
                raise KeyError(f'{want} {ch}')
            al = a[..., next(i for i, n in enumerate(ch) if 'Combined' in n and n.endswith('.A') and not any('Combined_' + g in n for g in self.groups))]
            alb, nrm = pick('Denoising Albedo'), pick('Denoising Normal')
            lay = [den(pick('Combined_' + g), alb, nrm) for g in self.groups]
            one = self.pack_one(it, alb, al, lay, **{n: pick('.' + n + '.') for n in self.extra}); one.update(normal=nrm.astype(np.float16)) if it['key'] == 'tile' else None; got.append(one); print('판', self.name, it['key'], (W, H), f'{time.time() - t0:.1f}s', flush=True)
        if os.path.exists(tmp): os.remove(tmp)
        np.savez_compressed(os.path.join(out, self.name + '.npz'), **{f'{i}_{k}': v for i, g in enumerate(got) for k, v in g.items()})
        meta = [dict(key=i['key'], c=list(i['c']), r=list(i['r']), u=list(i['u']), w=i['w'], h=i['h'], turn=i['turn'], mirror=i['mirror'], box=i['box'], twin=i['twin']) for i in self.items]
        json.dump(meta, open(os.path.join(out, self.name + '.json'), 'w', encoding='utf8'), ensure_ascii=False)
        print('다 찍었다', self.name, len(got), f'{time.time() - t0:.0f}s', flush=True)

    @staticmethod
    def pack_one(it, alb, al, lay):
        """빛을 겉의 색으로 나누어 밝기만 남긴다. 겉의 색에는 결의 그늘을 함께 담는다."""
        a = np.clip(al, 0, 1)[..., None]; safe = np.maximum(a, .02); alb = np.clip(alb / safe, 0, 1); lay = [np.maximum(x, 0) / safe for x in lay]
        lum = lambda x: x @ np.array([.2126, .7152, .0722], np.float32)
        ya = np.maximum(lum(alb), .012); I = np.stack([lum(x) / ya for x in lay], -1)
        # 빛나는 겉(등불, 창)은 색이 검게 잡힌다. 그 자리는 제 빛의 색을 겉의 색으로 삼는다
        tot = sum(lay); yt = lum(tot); self_lit = (ya < .03) & (yt > .25); hue = tot / np.maximum(tot.max(-1, keepdims=True), 1e-4)
        alb = np.where(self_lit[..., None], hue, alb); ya = np.maximum(lum(alb), .012); I = np.stack([lum(x) / ya for x in lay], -1)
        return dict(base=np.concatenate([alb, a], -1).astype(np.float16), light=np.clip(I, 0, 16).astype(np.float16))
