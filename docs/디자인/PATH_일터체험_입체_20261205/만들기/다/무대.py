# -*- coding: utf-8 -*-
"""PATH 일터 체험 입체 시안 「다 · 일터 미니어처」 첫 화면 넷째 판: 큰 무대 하나와 여섯 일터를 고르는 줄(2026-12-05).

유호님 12-05 「이거 진짜 프론트 이게 최선이야?」 뒤 짜임을 바꿨다. 큰 무대(4:3 한 판)에는 고른 방 하나만 크게 서고,
고르는 줄에는 여섯 방이 투명 바탕의 작은 그림으로 놓인다. 순서는 호텔 프런트, 해외영업과 무역, 요양보호사, 면세점 판매,
그 뒤에 곧 열릴 의료 코디네이터와 고객상담.
굽기는 공용 그래픽카드 줄 안에서만 부른다(굽기_규격.md):
  blender -b --factory-startup -P 무대.py -- --out <결과 폴더> [--hw <손글씨 폴더>] [--spp 256] [--scale 100] [--prev]
        --do hero:<일터>:<프레임>     큰 무대 1600×1200(프레임: all · 0,60,147 · 0-80. 클립 길이는 일터마다 무대_방.clip_len)
        --do roster:<일터>:idle|lit  작은 방 720×600 RGBA(투명 바탕에 접지 그림자만)
        [--dry] 굽지 않고 짓고 상자 · 몽글 걸음(화소 키, 가림, 살림과의 틈)을 잰다  [--resume] 있는 프레임은 두고 잇는다  [--set 이름=값]
        [--prev] 제 크기 · 제 샘플로도 미리 굽기 폴더(frames/prev-…)에 쓴다
        [--budget <분>] 블렌더가 뜬 때부터 이 분 안에 다음 프레임을 못 끝낼 것 같으면 멈춘다(줄 상한 20분이면 18. --resume과 함께 차례마다 잇는다)
방 짓기(껍데기, 살림, 탁자, 빛)는 미니어처.py를 그대로 쓰고, 새로 짓는 것은 무대_방.py에 있다.
12-05 셋째 맹검 뒤 큰 무대에는 글이 없다: 받침 앞면의 손글씨 이름판 대신 일터 색의 얇은 가로 띠 하나(무대_방.build_band).
12-06 넷째 맹검 뒤 작은 방에도 같은 색의 굵은 띠를 붙이고(rBandH, rBandW), 작은 방에서는 방 안의 불(등, 빛나는 물체)이
그림자 받이 탁자를 비추지 않게 빛 연결을 묶는다(불 켠 작은 방 둘레에 옅은 빛 번짐이 알파로 남던 것).
12-06 다섯째 맹검(PC 4, 휴대폰 3, 무역 고름 3 기각) 뒤 여섯째 굽기:
- 큰 무대 받침 앞면의 일터 색 띠를 뺐다(「앞면 받침대의 맥락 없는 파란 가로줄」). 받침은 민무늬이고 방의 색은 살림이 맡는다.
- 바탕을 크림(#f2ede4)에서 밝은 중립 흰색 #f7f7f4로(DESIGN.md 2절, 운영 일터 체험의 --page). 탁자 색과 그림 가장자리,
  카메라에 보이는 월드가 이 색이다(미니어처.py CREAM을 이 판에서만 PAGE_HEX로 덮는다).
- 선명도(「선명한 제목 글씨 대비 무른 해상도」): 픽셀 필터 폭 1.5 → 1.0(filterWidth), 샘플 128 → 256(FULL_SPP).
- 그림 둘레에 가로 8 · 세로 6화소를 더 구워(overscan) 묶을 때 잘라 낸다. 디노이저가 그림 네 귀퉁이 1~2화소를 물들여
  (다섯째 판 실측: 귀퉁이 화소가 바탕색에서 최대 13단계) 귀퉁이를 바탕색 ±2 안에 둘 수 없었다. 방 상자 · 빛 점 자리(report.json)는
  잘라 낸 1600×1200 그림 기준이다.
12-06 여섯째 맹검(PC 4, 휴대폰 4, 무역 3 기각) 뒤 일곱째 굽기(유호님 「고친 뒤 닫기」, 겉은 여섯째 판 그대로):
- 바닥 빛 점을 빼고 몽글(PULSE 모델, 정적 GLB)이 일 뒤에 다섯 자리를 걸어 지나며 자리마다 카메라 쪽 3/4으로 선다(무대_방.anim_walk).
  클립 길이는 다섯째 자리에 닿는 147프레임에 15프레임을 더한 163프레임이고(마지막 구간이 legMin보다 짧으면 늦어진다), report.json의 walk가 자리마다 닿는 때와
  화소 키, 몸과 눈이 보이는 비율, 살림과의 틈, 프레임마다 몽글의 화면 상자를 적는다.
- 옆벽 둘을 같은 꼴(곧은 앞 모서리, 같은 높이와 두께)로 다시 세운다(무대_방.straight_walls). 카메라 맞춤 값은 여섯째 판과 화면에서 0.3화소 안으로 같다.
- 무역 방은 창밖 크레인이 창틀에 가려지는 비율(craneFit)을 잰다.
"""
import sys, os, math, json, time, shutil, importlib.util
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, fn):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod


_argv = sys.argv; sys.argv = [_argv[0]]          # 미니어처.py의 인자 읽기가 이 판의 인자를 보지 않게
M = _load('minia', '미니어처.py')
sys.argv = _argv
B = _load('stage_room', '무대_방.py'); B.M = M
PAGE_HEX = '#f7f7f4'      # 큰 무대 바탕(12-06 여섯째 굽기부터). 탁자와 그림 가장자리, 카메라에 보이는 월드가 이 색이다
M.CREAM = PAGE_HEX
FULL_SPP = 256            # 제 샘플(12-06 여섯째 굽기부터. 그 전 128). 이 값과 제 크기(--scale 100)로 구운 것만 frames/hero-…에 쓴다
OVERSCAN = 8              # 큰 무대 둘레에 더 굽는 가로 화소(세로는 같은 비율로 6). 묶기가 잘라 낸다

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
A = {'out': None, 'hw': None, 'spp': FULL_SPP, 'scale': 100, 'do': [], 'dry': False, 'resume': False, 'prev': False, 'budget': None}
_i = 0
while _i < len(argv):
    k = argv[_i]
    if k in ('--out', '--hw'): A[k[2:]] = argv[_i + 1]; _i += 2
    elif k in ('--spp', '--scale'): A[k[2:]] = int(argv[_i + 1]); _i += 2
    elif k == '--budget': A['budget'] = float(argv[_i + 1]) * 60.0; _i += 2
    elif k == '--do': A['do'].append(argv[_i + 1]); _i += 2
    elif k in ('--dry', '--resume', '--prev'): A[k[2:]] = True; _i += 1
    elif k == '--set': kk, vv = argv[_i + 1].split('='); M.SET[kk] = float(vv); _i += 2
    else: raise SystemExit('모르는 인자: ' + k)
P_ = M.P_
# 큰 무대의 빛 기본값(12-05 미리 굽기: 불 켜진 끝 모습에서 지도 벽 · 면세점 뒷벽 · 요양 창이 거의 흰색이 됐다.
# 벽과 창의 밝은 곳이 240 아래에 남게 방 불 · 등 줄 · 창 · 선반 불을 낮췄다). --set으로 덮을 수 있다
STAGE_DEFAULTS = {'roomLight': 0.030, 'roomLightW': 0.72, 'stripStrength': 2.5, 'winOn': 0.75, 'shelfEnergy': 0.0006}
ROOM_K = {'duty-free': 0.72}   # 방 불 세기 배수: 면세점은 벽이 가장 밝은 색이라 같은 불에서 먼저 하얗게 난다
for _k, _v in STAGE_DEFAULTS.items(): M.SET.setdefault(_k, _v)

OPEN4 = ['hotel-front', 'trade-office', 'care-home', 'duty-free']
ORDER = OPEN4 + ['medical-coordinator', 'customer-care']
PAINT = {'care-home': '#E6ECDD', 'hotel-front': '#F1ECE3', 'duty-free': '#F6EEEA', 'trade-office': B.TRADE_PAINT}
HERO_RES, ROSTER_RES = (1600, 1200), (720, 600)
SHELL = ('base', 'backwall', 'sidewallL', 'sidewallR', 'floor', 'soffit')


# ───────────── 장면 ─────────────
def render_settings(mode):
    S = M.S; r = S.render; r.engine = 'CYCLES'
    cy = S.cycles; cy.samples = A['spp']; cy.use_adaptive_sampling = True; cy.adaptive_threshold = P_('adaptive', 0.01)
    cy.filter_width = P_('filterWidth', 1.0)       # 12-06 여섯째 굽기: 1.5(기본) → 1.0. 무른 그림을 또렷하게
    cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
    cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; cy.denoising_prefilter = 'ACCURATE'
    for k_, v_ in (('denoising_quality', 'HIGH'), ('denoising_use_gpu', True)):
        try: setattr(cy, k_, v_)
        except Exception: pass
    cy.max_bounces = 12; cy.diffuse_bounces = 4; cy.glossy_bounces = 4; cy.transmission_bounces = 8; cy.transparent_max_bounces = 8
    cy.volume_bounces = 0; cy.sample_clamp_indirect = 8.0; cy.blur_glossy = 1.0; cy.seed = 7; cy.use_animated_seed = False
    r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '8'
    r.image_settings.color_mode = 'RGBA' if mode == 'roster' else 'RGB'
    r.film_transparent = mode == 'roster'
    r.use_persistent_data = True
    S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'; S.render.fps = 30
    M.set_exposure(P_('exposure', 0.0))


def build(job, mode):
    """mode 'hero'(큰 무대: 민무늬 받침과 걷는 몽글, 탁자는 쪽 바탕색 PAGE_HEX) | 'roster'(작은 방: 굵은 색 띠, 몽글 없음, 탁자는 그림자 받이).
    12-06 일곱째 굽기부터 바닥 빛 점을 짓지 않고(no_tiles), 옆벽 둘을 같은 꼴로 세우고(straight_walls), 큰 무대에 몽글을 둔다."""
    B.STAGE['mode'] = mode
    M.CUR['shot'] = 's1-stage'          # s1v3(): 첫 화면의 빛(앞 위쪽 키 빛, 탁자 해)을 쓴다
    M.reset()
    M.tiles = B.no_tiles
    B.MAT_DIR = os.path.join(A['out'], '재료')
    tb = M.box('table', -1.6, 1.6, -1.4, 1.8, -0.03, 0.0, [M.table_mat()], bevel=0.0)
    R = M.Room(job, 0.0, 0.0, 'L', 'open' if job in OPEN4 else 'coming'); M.ROOMS[job] = R
    M.lights(Vector((0.0, 0.0, 0.0)))
    if job in OPEN4:
        M.build_shell(R, PAINT[job], '#E3D8C7', '#E8DFD1')
        # 큰 무대 받침 앞면은 민무늬다(12-06 다섯째 맹검 뒤 색 띠를 뺐다). 작은 방(12-06부터 화면이 쓰지 않는다)만 굵은 띠를 둔다
        if mode == 'roster': B.build_band(R, roster=True)
        M.ceiling_light(R); R.light.data.size = (R.inner[1] - R.inner[0]) * P_('roomLightW', 0.72)
        {'care-home': M.furnish_care, 'hotel-front': M.furnish_hotel, 'duty-free': M.furnish_duty,
         'trade-office': B.furnish_trade}[job](R)
        if job in B.EXTRAS: B.EXTRAS[job](R)
        B.straight_walls(R)            # 요양 방의 옆벽 띠(살림에서 짓는다)까지 다시 세우니 살림 뒤에 부른다
        if mode == 'hero': B.mongle(R)
    else:
        M.build_shell(R, '#F2F0EB', '#E7E4DE', '#ECE9E3', white=True)
        M.furnish_coming(R)
    if mode == 'roster':
        # 투명 바탕: 탁자는 그림자만 받는다(키 · 채움 · 테두리 빛은 탁자를 비추지 않으니 접지 그림자는 탁자 해 둘의 부드러운 그림자뿐)
        m = bpy.data.materials.new('catcher')
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*M.table_albedo(), 1)
        m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0
        tb.data.materials[0] = m; tb.is_shadow_catcher = True
        # 방 안 빛(천장 면광, 탁상등, 선반 불, 빛나는 면)도 탁자를 비추지 않게 한다. 그림자 받이는 「물체가 없을 때 받았을 빛」과
        # 견주어 그림자를 셈해서, 방 안에 있는 불이 켜지면 벽에 막힌 그 빛이 둘레 그림자로 잡혀 불 켠 방의 그림자가 쉬는 방보다
        # 1.7배 진하고 넓었다(12-05 넷째 판 작은 방 실측: 방에서 4~40화소 띠의 알파 쉼 8 · 6 · 4, 불 켬 14 · 11 · 8)
        skip = bpy.data.collections.get('ll-no-table')
        for o in bpy.data.objects:
            if o.name in ('table', 'sun_table', 'sky_table') or o.type not in ('LIGHT', 'MESH'): continue
            if o.light_linking.receiver_collection is None: o.light_linking.receiver_collection = skip
    render_settings(mode)
    return R


def animate(job, R, mode):
    """방 불(천장 면광과 등 줄), 일터의 움직임, 몽글의 걸음(큰 무대). 몽글 방향은 카메라를 보고 정하니 make_camera 뒤에 부른다."""
    if job not in OPEN4: return
    a, b = B.T['light']
    M.key(R.light.data, 'energy', [(a, 0.0), (b, P_('roomLight', 0.06) * ROOM_K.get(job, 1.0))])
    M.key(R.strip, '["glow"]', [(a, 0.0), (b, 1.0)])
    B.ANIMS[job](R)
    if mode == 'hero': B.anim_walk(R)


# ───────────── 카메라 ─────────────
def cam_dir():
    E = math.radians(P_('elev', 24.0)); AZ = math.radians(P_('azim', -12.0))
    return Vector((math.sin(AZ) * math.cos(E), -math.cos(AZ) * math.cos(E), math.sin(E)))


def proj(co, pts):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    vs = [world_to_camera_view(M.S, co, p) for p in pts]
    xs = [v.x for v in vs]; ys = [1.0 - v.y for v in vs]
    return min(xs), min(ys), max(xs), max(ys)


def shell_pts(R):
    bpy.context.view_layer.update()          # 새로 지은 물체의 matrix_world는 갱신 전까지 단위 행렬이다
    return [o.matrix_world @ Vector(c) for o in R.objs if o.type == 'MESH' and o.name.split(':')[-1] in SHELL for c in o.bound_box]


def make_camera(R, res, fill, cy_frac=0.5):
    """같은 방향(높이각 elev, 방위 azim)과 같은 거리에서 본다. 방 껍데기의 화면 폭이 fill이 되게 초점 거리를 맞추고,
    껍데기 상자의 가운데가 화면 가로 가운데 · 세로 cy_frac에 오게 렌즈를 민다(같은 시점이라 무대와 작은 방의 원근이 같다)."""
    S = M.S; d = cam_dir(); pts = shell_pts(R)
    ctr = sum(pts, Vector()) / len(pts)
    cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); M.link(co); S.camera = co
    cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36.0; cam.lens = 90.0; cam.clip_start = 0.01; cam.clip_end = 10.0
    cam.dof.use_dof = False
    co.location = ctr + d * P_('camDist', 0.50); co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    S.render.resolution_x, S.render.resolution_y = res; S.render.resolution_percentage = A['scale']
    W, H = res
    for _ in range(8):
        x0, y0, x1, y1 = proj(co, pts)
        cam.lens *= fill / (x1 - x0)
        x0, y0, x1, y1 = proj(co, pts)
        cam.shift_x += ((x0 + x1) / 2 - 0.5); cam.shift_y -= ((y0 + y1) / 2 - cy_frac) * H / W
    M.OBJ['cam'] = co
    return co


def anim_zoom(co):
    """다가가기: 초점 거리와 렌즈 밀기를 같은 비율로 키워 방 상자 가운데가 화면에서 멈춘 채 zoom만큼 커진다(3% 안)."""
    k = 1.0 + P_('zoom', 0.025); cam = co.data; a, b = B.T['zoom']
    M.key(cam, 'lens', [(a, cam.lens), (b, cam.lens * k)])
    M.key(cam, 'shift_x', [(a, cam.shift_x), (b, cam.shift_x * k)])
    M.key(cam, 'shift_y', [(a, cam.shift_y), (b, cam.shift_y * k)])


# ───────────── 스스로 재기(굽지 않고) ─────────────
def room_rect(R, co):
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in R.objs if o.type == 'MESH' and 'steam' not in o.name for c in o.bound_box]
    x0, y0, x1, y1 = proj(co, pts)
    return [round(max(0, x0), 4), round(max(0, y0), 4), round(min(1, x1) - max(0, x0), 4), round(min(1, y1) - max(0, y0), 4)]


def glyph_report(R, co):
    """이름판 잉크 상자의 화면 자리(비율, 왼쪽 위 0,0), 음절 자르는 자리, 음절 높이 G가 화면에서 몇 화소인지(묶기가 실측과 견준다)."""
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    W = M.S.render.resolution_x; H = M.S.render.resolution_y
    def scr(p):
        v = world_to_camera_view(M.S, co, p); return v.x, 1.0 - v.y
    out = []
    for o in R.objs:
        if 'layer' not in o.keys(): continue
        k_ = o['hw']; m = M.hw_metrics(k_); x0, z0, iw, ih = json.loads(o['layer']); yf = -0.0016
        lx0, lx1 = x0 + m['x0'] * iw, x0 + m['x1'] * iw
        lz0, lz1 = z0 + (1 - m['bot']) * ih, z0 + (1 - m['top']) * ih
        cs = [scr(o.matrix_world @ Vector((x, yf, z))) for x in (lx0, lx1) for z in (lz0, lz1)]
        bx0, bx1 = min(c[0] for c in cs), max(c[0] for c in cs); by0, by1 = min(c[1] for c in cs), max(c[1] for c in cs)
        G = float(o['G']); zc = (lz0 + lz1) / 2; xc = (lx0 + lx1) / 2
        a_, b_ = scr(o.matrix_world @ Vector((xc, yf, zc - G / 2))), scr(o.matrix_world @ Vector((xc, yf, zc + G / 2)))
        cuts = [[round((c0 - m['x0']) / (m['x1'] - m['x0']), 5), round((c1 - m['x0']) / (m['x1'] - m['x0']), 5)] for c0, c1 in m['cuts']]
        out.append({'room': R.job, 'key': k_, 'box': [round(bx0, 5), round(by0, 5), round(bx1 - bx0, 5), round(by1 - by0, 5)],
                    'cuts': cuts, 'G_mm': round(G * 1000, 2), 'expectPx': round(math.hypot((a_[0] - b_[0]) * W, (a_[1] - b_[1]) * H), 2)})
    return out


def band_box(R, co):
    """받침 앞면 색 띠의 앞면 네 모서리를 화면에 비춘 자리(비율, 왼쪽 위 0,0: 왼아래, 오른아래, 오른위, 왼위)와
    가운데에서 잰 화소 길이 · 높이. 카메라가 비껴 보아 띠는 화면에서 조금 기운 평행사변형이다. 묶기가 그 안쪽 색을 잰다."""
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    o = bpy.data.objects.get(f'{R.job}:band')
    if o is None: return None
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    yf = min(p.y for p in bb); xs = sorted({round(p.x, 7) for p in bb}); zs = sorted({round(p.z, 7) for p in bb})
    W = M.S.render.resolution_x; H = M.S.render.resolution_y
    def scr(x, z):
        v = world_to_camera_view(M.S, co, Vector((x, yf, z))); return (v.x, 1.0 - v.y)
    x0, x1, z0, z1 = xs[0], xs[-1], zs[0], zs[-1]; xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
    quad = [scr(x0, z0), scr(x1, z0), scr(x1, z1), scr(x0, z1)]
    def dist(a, b): return math.hypot((a[0] - b[0]) * W, (a[1] - b[1]) * H)
    return {'quad': [[round(u, 5), round(v, 5)] for u, v in quad],
            'px': [round(dist(scr(x0, zm), scr(x1, zm)), 1), round(dist(scr(xm, z0), scr(xm, z1)), 1)], 'hex': o.get('band')}


def base_patch(R, co):
    """받침 앞면에서 옛 색 띠가 있던 자리(가운데, 폭 60% · 높이 8%)를 화면에 비춘 평행사변형. 묶기가 그 안과 위아래 받침 면의 색 차로
    받침이 민무늬인지 잰다(12-06 여섯째 굽기에서 띠를 뺐다)."""
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    w = 2 * 0.07 * 0.60; h = M.BASE_H * 0.08; yf = R.cy - 0.05 - 0.0001
    x0, x1, z0, z1 = R.cx - w / 2, R.cx + w / 2, M.BASE_H / 2 - h / 2, M.BASE_H / 2 + h / 2
    def scr(x, z):
        v = world_to_camera_view(M.S, co, Vector((x, yf, z))); return [round(v.x, 5), round(1.0 - v.y, 5)]
    return {'quad': [scr(x0, z0), scr(x1, z0), scr(x1, z1), scr(x0, z1)]}


# ───────────── 몽글 재기(12-06 일곱째 굽기: 빛 점 가림 대신) ─────────────
def mongle_pts(stride=9, face_only=False):
    """몽글 메시 꼭짓점(세계, 지금 프레임)을 stride마다 하나씩. face_only면 눈(base-surface-1)만."""
    bpy.context.view_layer.update(); out = []
    for o in M.OBJ['mongle']['meshes']:
        if face_only and o.name.split('.')[0] != 'base-surface-1': continue
        mw = o.matrix_world; vs = o.data.vertices
        out += [mw @ vs[i].co for i in range(0, len(vs), stride)]
    return out


def screen_box(co, pts):
    """점들의 화면 상자(화소, 왼쪽 위 0,0: x0, y0, x1, y1)."""
    from bpy_extras.object_utils import world_to_camera_view
    W = M.S.render.resolution_x; H = M.S.render.resolution_y
    vs = [world_to_camera_view(M.S, co, p) for p in pts]
    xs = [v.x * W for v in vs]; ys = [(1.0 - v.y) * H for v in vs]
    return [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]


def first_hit(dg, co, p, passthru=('steam', 'mural')):
    """카메라에서 p로 쏜 광선이 p 앞에서 먼저 닿는 물체(없으면 None). 김 · 벽화처럼 비치는 것과 굽기에 안 보이는 것(창 구멍 자르개)은 지나간다."""
    o = co.matrix_world.translation; d = p - o; dist = d.length; dv = d.normalized(); start = o
    for _ in range(8):
        hit, loc, nrm, idx, ob, mx = M.S.ray_cast(dg, start, dv, distance=dist - (start - o).length - 2e-5)
        if not hit: return None
        if any(k in ob.name for k in passthru) or ob.hide_render or not ob.visible_camera: start = loc + dv * 1e-5; continue
        return ob
    return None


def mongle_seen(co, pts):
    """점마다 카메라와 사이에 방 물체가 없는(먼저 닿는 것이 몽글 자신이거나 없는) 비율."""
    dg = bpy.context.evaluated_depsgraph_get(); mine = {o.name for o in M.OBJ['mongle']['meshes']}; ok = 0
    for p in pts:
        ob = first_hit(dg, co, p)
        ok += ob is None or ob.name in mine
    return round(ok / max(1, len(pts)), 3)


def furniture_bvh(R):
    """방 살림의 BVH(바닥 · 벽 · 받침 · 천장 턱과 김 · 창밖은 뺀다). 몽글과의 틈을 잰다. 지금 프레임의 자리로 짓는다."""
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    outside = set(id(o) for o in M.OBJ.get('outside', []))
    verts, polys, owner = [], [], []
    for o in R.objs:
        if o.type != 'MESH' or o.name.split(':')[-1] in SHELL or 'steam' in o.name or id(o) in outside or o.hide_render: continue
        oe = o.evaluated_get(dg); me = oe.to_mesh(); mw = oe.matrix_world; base = len(verts)
        verts += [mw @ v.co for v in me.vertices]
        for pg in me.polygons: polys.append([base + i for i in pg.vertices]); owner.append(o.name)
        oe.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys), owner


def mongle_gap(R, bvh, owner, pts):
    """몽글 점들과 살림 사이 가장 짧은 틈(cm, 안으로 파고들면 음수)과 그 물체, 바닥 둘레(옆벽 · 바닥 앞 끝 · 뒷벽)까지의 여유(cm)."""
    best = (1e9, None)
    for p in pts:
        loc, nrm, idx, dist = bvh.find_nearest(p)
        if loc is None: continue
        s = dist if (p - loc).dot(nrm) >= 0 else -dist
        if s < best[0]: best = (s, owner[idx])
    fx0, fx1, y0, y1 = R.inner; yfront = R.cy - 0.05
    edge = min(min(p.x - fx0, fx1 - p.x, p.y - yfront, y1 - p.y) for p in pts)
    return round(best[0] * 100, 3), best[1], round(edge * 100, 3)


def crane_fit(co):
    """무역 방 창밖 크레인 꼭짓점 가운데 방 물체(벽 · 창틀 · 장 위 물건)에 가려지는 비율(0이면 창틀 안에 통째로 보인다)."""
    dg = bpy.context.evaluated_depsgraph_get(); outside = {o.name for o in M.OBJ.get('outside', [])}
    pts = []
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name.startswith('trade:crane') and o.visible_get():
            pts += [o.matrix_world @ v.co for v in o.data.vertices]
    if not pts: return None
    cut = 0; cutters = {}
    for p in pts:
        ob = first_hit(dg, co, p)
        if ob is not None and ob.name not in outside:
            cut += 1; cutters[ob.name] = cutters.get(ob.name, 0) + 1
    return {'cut': round(cut / len(pts), 4), 'by': cutters, 'box': screen_box(co, pts)}


def walk_report(job, R, co):
    """몽글 걸음 재기: 자리마다 닿은 뒤 6프레임(3/4으로 돈 뒤)의 화소 키 · 화면 상자 · 몸과 눈이 보이는 비율, 걷는 동안 살림과의 틈,
    프레임마다 화면 상자(묶기가 걸음 띠를 자른다). 쉬는 모습(0)과 끝 모습(n-1)도 잰다."""
    wk = M.OBJ['walk']; plan = wk['plan']; n = plan['n']
    out = {'arriveF': plan['arrive'], 'arrive': [round(f / 30.0, 2) for f in plan['arrive']], 'legs': plan['legs'], 'speed': plan['speed'],
           'path': plan['path'], 'stops': wk['stops'], 'turns': wk['turns'], 'rollMax': wk['rollMax'], 'bobMaxFrac': wk['bobMaxFrac'],
           'leanMax': wk['leanMax'], 'H_cm': round(M.OBJ['mongle']['H'] * 100, 3), 'spots': []}
    M.S.frame_set(n - 1); bvh, owner = furniture_bvh(R)
    for i, f in enumerate(plan['arrive']):
        fs = min(n - 1, f + 6) if i > 0 else 0
        M.S.frame_set(fs); body = mongle_pts(7); eyes = mongle_pts(3, True); box = screen_box(co, body)
        gap, who, edge = mongle_gap(R, bvh, owner, mongle_pts(5))
        out['spots'].append({'i': i, 'f': fs, 'box': box, 'px': round(box[3] - box[1], 1), 'seenBody': mongle_seen(co, body[::4]),
                             'seenEyes': mongle_seen(co, eyes), 'gap': gap, 'gapTo': who, 'edge': edge})
    worst = (1e9, None, None); edge_min = 1e9; track = []
    dep0 = plan['legs'][0]['dep']
    for f in range(n):
        M.S.frame_set(f); pts = mongle_pts(23); track.append(screen_box(co, pts))
        if f >= dep0 and (f - dep0) % 2 == 0:
            g, who, e = mongle_gap(R, bvh, owner, mongle_pts(11))
            if g < worst[0]: worst = (g, who, f)
            edge_min = min(edge_min, e)
    out['gapMin'] = {'cm': worst[0], 'to': worst[1], 'f': worst[2]}; out['edgeMin'] = round(edge_min, 3); out['track'] = track
    M.S.frame_set(0)
    return out


ACT_OBJS = {'hotel-front': ['hotel:bell-knob'], 'trade-office': ['trade:drop'], 'care-home': ['care:curL', 'care:curR'],
            'duty-free': ['duty:tissue-p0', 'duty:tissue-p1', 'duty:tissue-p2']}


def act_box(job, co):
    """일의 움직임을 맡은 물체(종 손잡이, 내려앉는 컨테이너, 커튼, 포장지)의 화면 상자(비율, 왼쪽 위 0,0). 묶기가 그 자리를 잘라 본다."""
    obs = []
    for nm in ACT_OBJS.get(job, []):
        o = bpy.data.objects.get(nm)
        if o is None: continue
        obs += [x for x in [o] + list(o.children_recursive) if x.type == 'MESH']
    if not obs: return None
    pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
    x0, y0, x1, y1 = proj(co, pts)
    return [round(x0, 5), round(y0, 5), round(x1 - x0, 5), round(y1 - y0, 5)]


def report(job, R, co):
    n = B.clip_len(job)
    rep = {'job': job, 'n': n, 'rect': room_rect(R, co), 'glyphs': glyph_report(R, co), 'band': band_box(R, co), 'base': base_patch(R, co),
           'lens': round(co.data.lens, 3), 'shift': [round(co.data.shift_x, 5), round(co.data.shift_y, 5)]}
    if job in B.ACT:
        M.S.frame_set(B.ACT[job][0]); rep['actBox'] = act_box(job, co)
    M.S.frame_set(n - 1); rep['endRect'] = room_rect(R, co); rep['glyphsEnd'] = glyph_report(R, co); rep['bandEnd'] = band_box(R, co)
    rep['baseEnd'] = base_patch(R, co)
    if job == 'trade-office':
        rep['craneFit'] = {}
        for f in (0, 10, B.ACT[job][0], n - 1):
            M.S.frame_set(f); rep['craneFit'][str(f)] = crane_fit(co)
    M.S.frame_set(0)
    if 'walk' in M.OBJ: rep['walk'] = walk_report(job, R, co)
    M.S.frame_set(0)
    return rep


# ───────────── 굽기 ─────────────
def all_fcurves():
    out = []
    for act in bpy.data.actions:
        fcs = None
        try: fcs = list(act.fcurves)
        except Exception: pass
        if fcs is None:
            fcs = []
            for ly in getattr(act, 'layers', []):
                for st in ly.strips:
                    for cb in getattr(st, 'channelbags', []): fcs += list(cb.fcurves)
        out += fcs
    return out


def frames_of(spec, n):
    if spec == 'all': return list(range(n))
    if '-' in spec and ',' not in spec:
        a, b = spec.split('-'); return list(range(int(a), int(b) + 1))
    return [int(x) for x in spec.split(',')]


def is_prev():
    """미리 굽기인가: --prev를 주었거나 제 크기(100%) · 제 샘플(FULL_SPP)이 아니다. 미리 굽기는 frames/prev-…에 쓴다."""
    return A['prev'] or A['scale'] != 100 or A['spp'] != FULL_SPP


def proc_t0():
    """이 블렌더 프로세스가 뜬 시각. 공용 그래픽카드 줄의 상한은 잠금을 쥔 때부터 세는데, 블렌더가 뜨는 데만 몇 분이 걸린 적이 있어
    (12-06 실측 6분 남짓) 스크립트가 시작한 때가 아니라 프로세스가 뜬 때부터 잰다. 못 읽으면 지금."""
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = wintypes.HANDLE
        k.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
        k.GetProcessTimes.restype = wintypes.BOOL
        ft = [wintypes.FILETIME() for _ in range(4)]
        if k.GetProcessTimes(k.GetCurrentProcess(), *[ctypes.byref(x) for x in ft]):
            return ((ft[0].dwHighDateTime << 32) | ft[0].dwLowDateTime) / 1e7 - 11644473600.0
    except Exception:
        pass
    return time.time()


T_PROC = proc_t0()


class Budget(Exception):
    """--budget(분) 안에 다음 프레임을 다 굽지 못할 것 같아 멈춘다. 있는 프레임은 두고 다음 차례에 --resume으로 잇는다."""


def log_line(od, row):
    with open(os.path.join(od, 'frames.jsonl'), 'a', encoding='utf-8') as fp: fp.write(json.dumps(row, ensure_ascii=False) + '\n')


def overscan(co):
    """그림 둘레에 가로 OVERSCAN · 세로 같은 비율의 화소를 더 굽는다. 화소 하나가 보는 방향은 그대로 두고(센서 폭을 늘리고
    렌즈 밀기를 같은 비율로 줄인다) 다가가기 열쇠를 다시 건다. 잘라 낸 가운데 1600×1200이 둘레 없이 구운 그림과 같은 틀이다."""
    S = M.S; W, H = HERO_RES; mx = OVERSCAN; my = mx * H // W
    if my * W != mx * H: raise SystemExit('둘레 화소가 그림 비와 맞지 않는다')
    k = W / (W + 2 * mx); cam = co.data
    S.frame_set(0)
    lens, sx, sy = cam.lens, cam.shift_x, cam.shift_y
    cam.animation_data_clear()
    cam.lens = lens; cam.sensor_width = cam.sensor_width / k; cam.shift_x = sx * k; cam.shift_y = sy * k
    S.render.resolution_x, S.render.resolution_y = W + 2 * mx, H + 2 * my
    anim_zoom(co)
    return [mx, my]


def run_hero(job, spec, tag=''):
    R = build(job, 'hero'); co = make_camera(R, HERO_RES, P_('heroFill', 0.78), P_('heroCy', 0.50))
    # 탁자는 카메라 광선에만 화면 가장자리 폭에서 페이지 바탕색이 된다(타원은 끔). 이것을 부르지 않으면 기본값이 탁자 전체를 크림으로 덮는다
    M.set_vignette(0.5, 0.5, 1.0, 1.0, 50.0, 60.0, P_('heroVe', 0.03))
    animate(job, R, 'hero'); anim_zoom(co)
    n = B.clip_len(job); M.S.frame_start = 0; M.S.frame_end = n - 1; M.S.frame_set(0)
    rep = report(job, R, co)
    rep['act'] = {'frame': B.ACT[job][0], 't': round(B.ACT[job][0] / 30.0, 2), 'sound': B.ACT[job][1]}
    prev = is_prev()
    od = os.path.join(A['out'], 'frames', ('prev-' if prev else '') + f'hero-{job}' + tag); os.makedirs(od, exist_ok=True)
    rep['overscan'] = [0, 0] if A['dry'] else overscan(co)
    rep['render'] = {'spp': A['spp'], 'scale': A['scale'], 'filterWidth': M.S.cycles.filter_width, 'adaptive': M.S.cycles.adaptive_threshold,
                     'page': PAGE_HEX, 'size': [M.S.render.resolution_x, M.S.render.resolution_y]}
    with open(os.path.join(od, 'report.json'), 'w', encoding='utf-8') as fp: json.dump(rep, fp, ensure_ascii=False, indent=1)
    brief = {k: v for k, v in rep.items() if k not in ('glyphs', 'glyphsEnd', 'walk')}
    if 'walk' in rep: brief['walk'] = {k: v for k, v in rep['walk'].items() if k not in ('track', 'legs')}
    print('상자', json.dumps(brief, ensure_ascii=False), flush=True)
    if A['dry']: return
    M.gpu()
    fcs = all_fcurves(); sigs = {}
    def sig(f):
        if f not in sigs: sigs[f] = tuple(round(fc.evaluate(f), 7) for fc in fcs)
        return sigs[f]
    prevf = None; secs = []      # 이 차례에 구운 프레임마다 걸린 초. 첫 장은 커널 · BVH 몫이 붙어 다음 장 어림에서 뺀다
    for f in frames_of(spec, n):
        path = os.path.join(od, f'{f:04d}.png')
        if A['resume'] and os.path.exists(path): prevf = (f, path); continue
        if prevf and prevf[0] == f - 1 and sig(f) == sig(f - 1):
            shutil.copyfile(prevf[1], path); log_line(od, {'f': f, 'sec': 0.0, 'how': '복사', 'spp': A['spp'], 'scale': A['scale']})
            prevf = (f, path); print(f'{job} {f:04d} 복사', flush=True); continue
        est = max(secs[1:]) if len(secs) > 1 else (secs[0] if secs else 90.0)
        if A['budget'] and A['budget'] - (time.time() - T_PROC) < est * 1.25 + 20.0:
            raise Budget(f'{job} {f:04d}부터 다음 차례에(남은 {A["budget"] - (time.time() - T_PROC):.0f}초, 한 장 {est:.0f}초)')
        M.S.frame_set(f); M.S.render.filepath = path; t = time.time()
        bpy.ops.render.render(write_still=True); sec = time.time() - t
        secs.append(sec)
        log_line(od, {'f': f, 'sec': round(sec, 2), 'how': '굽기', 'spp': A['spp'], 'scale': A['scale']})
        prevf = (f, path); print(f'{job} {f:04d} {sec:.1f}초', flush=True)


def run_roster(job, which, tag=''):
    R = build(job, 'roster'); co = make_camera(R, ROSTER_RES, P_('rosterFill', 0.80), P_('rosterCy', 0.50))
    animate(job, R, 'roster')
    M.S.frame_set(B.clip_len(job) - 1 if which == 'lit' else 0)
    if job == 'care-home' and which == 'idle': B.care_idle_window()
    prev = is_prev()
    od = os.path.join(A['out'], 'frames', ('prev-roster' if prev else 'roster') + tag); os.makedirs(od, exist_ok=True)
    rep = {'job': job, 'which': which, 'rect': room_rect(R, co), 'lens': round(co.data.lens, 3), 'band': band_box(R, co)}
    with open(os.path.join(od, f'{job}-{which}.json'), 'w', encoding='utf-8') as fp: json.dump(rep, fp, ensure_ascii=False)
    print('작은 방', json.dumps(rep, ensure_ascii=False), flush=True)
    if A['dry']: return
    M.gpu(); path = os.path.join(od, f'{job}-{which}.png')
    if A['resume'] and os.path.exists(path): return
    M.S.render.filepath = path; t = time.time(); bpy.ops.render.render(write_still=True)
    log_line(od, {'job': job, 'which': which, 'sec': round(time.time() - t, 2), 'spp': A['spp'], 'scale': A['scale']})
    print(f'작은 방 {job}-{which} {time.time() - t:.1f}초', flush=True)


if __name__ == '__main__':
    os.makedirs(A['out'], exist_ok=True)
    M.HW_DIR = A['hw'] or os.path.join(os.path.dirname(os.path.normpath(A['out'])), '손글씨', '이름표')
    if not os.path.isdir(M.HW_DIR): raise SystemExit('손글씨 폴더가 없다: ' + M.HW_DIR)
    T0 = time.time()
    for d in A['do']:
        spec_, _, var = d.partition('@')
        kind, job, what = spec_.split(':')
        if job not in ORDER: raise SystemExit('모르는 일터 ' + job)
        saved = dict(M.SET); tag = ''
        if var:
            if not is_prev(): raise SystemExit('값 견주기(@)는 미리 굽기에서만(--prev, 또는 제 크기 · 제 샘플이 아닐 때)')
            for kv in var.split(','):
                k_, v_ = kv.split('='); M.SET[k_] = float(v_)
            tag = '~' + var.replace('=', '').replace(',', '_')
        if kind == 'hero':
            try: run_hero(job, what, tag)
            except Budget as e:
                print('시간 상한', e, flush=True); M.SET.clear(); M.SET.update(saved); break
        elif kind == 'roster': run_roster(job, what, tag)
        else: raise SystemExit('모르는 굽기 ' + kind)
        M.SET.clear(); M.SET.update(saved)
    print('모두', round(time.time() - T0, 1), '초', flush=True)
