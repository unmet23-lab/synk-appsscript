# -*- coding: utf-8 -*-
"""「다 · 일터 미니어처」 첫 화면 고르는 칸의 물건 넷(2026-12-06 일곱째 굽기).

12-06 여섯째 맹검(「고르는 칸이 큰 무대를 그대로 줄인 그림이라 글자를 가리면 구분이 안 되고, 고른 칸이 무대를 되풀이한다」) 뒤
칸마다 그 일터를 말하는 물건 하나를 따로 굽는다. 호텔 프런트는 놋쇠 종(검은 받침), 해외영업과 무역은 컨테이너선(남색과 빨간 선체,
색 컨테이너), 요양보호사는 받침 접시에 올린 손잡이 없는 찻잔(따뜻한 흰 자기. 손잡이 고리를 두지 않는다), 면세점 판매는 종이
쇼핑백(끈 손잡이는 끝을 백 안쪽에 넣어 끈 구멍이 없고, 위로 얇은 포장지가 보인다)이다. 글자와 상표는 없다.
카메라 방향은 큰 무대와 같고(높이각 24도, 방위 -12도), 빛도 무대와 같다(앞 위쪽 키 빛, 채움 빛, 테두리 빛, 탁자만 비추는 해 둘).
놋쇠가 놋쇠로 보이게 반사 광선에만 따뜻한 둘레(위는 밝고 수평선 둘레는 어두운 갈색)를 보인다. 물건은 그림 높이의 70%쯤이고
(배와 찻잔은 폭 84%까지, 찻잔은 위에 김 자리를 두려고 62%), 쉬는 모습과 고른 모습이 같은 카메라라 칸에서 바뀌어도 물건이 움직이지 않는다.
  p-<id>.png      쉬는 모습(고른 빛)
  p-<id>-lit.png  고른 모습: 오른쪽 앞 위에서 따뜻한 빛 하나가 더해지고 그 물건의 작은 일 하나가 일어난다(종은 누름쇠가 눌리고
                  돔의 빛나는 자리에 작은 네 갈래 반짝임 하나, 배는 선교 창에 불, 찻잔은 부드러운 김 세 줄기(물방울이나 점 없음),
                  쇼핑백은 포장지가 살짝 오른다)
굽기(공용 그래픽카드 줄 안에서만):
  blender -b --factory-startup -P 고름물건.py -- --out <결과 폴더> [--spp 256] [--only hotel-front,…] [--prev] [--set 이름=값]
  → <결과>/frames/picks/<id>-<idle|lit>-<full|obj>.png(투명 바탕 480×480. full은 그림자 받이 탁자째, obj는 물건만)와 <id>.json
    (--prev나 제 샘플이 아니면 frames/prev-picks/)
묶기(그래픽카드를 쓰지 않는다. 시스템 파이썬):
  python -X utf8 고름물건.py --res <결과 폴더> [--src frames/prev-picks]
  → <결과>/p-<id>.png, p-<id>-lit.png, frames/_check/picks.png, frames/_check/picks-check.json
  그림자는 탁자에 진 것(full - obj)을 물건 실루엣에서 멀어질수록 줄여 그림 가장자리 8화소 안에서는 알파 0이다(네모로 잘린 그림자 없음).
"""
import sys, os, math, json, time

try:
    import bpy, bmesh
    from mathutils import Vector
    IN_BLENDER = True
except ImportError:
    IN_BLENDER = False

HERE = os.path.dirname(os.path.abspath(__file__))
IDS = ['hotel-front', 'trade-office', 'care-home', 'duty-free']
NAMES = {'hotel-front': '호텔 프런트', 'trade-office': '해외영업과 무역', 'care-home': '요양보호사', 'duty-free': '면세점 판매'}
RES = 480
PAGE_HEX = '#f7f7f4'
FULL_SPP = 256
EDGE_ZERO = 8                 # 그림 가장자리 이만큼(화소) 안은 알파 0
EDGE_RAMP = 28                # 그 안쪽 이 폭에서 그림자를 원래 진하기까지 올린다
# 물건마다 (화면 높이 비, 화면 폭 상한, 물건 상자 가운데의 세로 자리 0=위)
# 폭 상한 0.84는 양옆에 그림 폭의 8%(38화소)를 남겨, 물건이 가장자리 알파 0 띠와 그림자 오르막(8 + 28화소)에 닿지 않게 한다
FIT = {'hotel-front': (0.70, 0.84, 0.50), 'trade-office': (0.70, 0.84, 0.50),
       'care-home': (0.62, 0.84, 0.60), 'duty-free': (0.70, 0.84, 0.50)}
CM = 0.01
# 고른 모습의 따뜻한 빛 세기(warmE)에 물건마다 곱하는 값. 흰 자기 찻잔은 14 그대로면 잔 앞면의 27%가 254 넘게 하얗게 날려
# 모양이 지워지고(8에서도 11%), 0.45배에서 쉬는 모습 수준으로 돌아온다. 배의 날린 화소는 대부분 불 켠 창 띠라 그대로 둔다.
WARM_K = {'care-home': 0.45}


# ═════════════════════════ 블렌더 쪽 ═════════════════════════
def _load(name, fn):
    import importlib.util
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fn))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod


M = B = None
A = {'out': None, 'spp': FULL_SPP, 'only': IDS, 'prev': False}


def P_(k, v):
    return M.P_(k, v)


def cam_dir():
    E = math.radians(P_('elev', 24.0)); AZ = math.radians(P_('azim', -12.0))
    return Vector((math.sin(AZ) * math.cos(E), -math.cos(AZ) * math.cos(E), math.sin(E)))


def render_settings(spp):
    S = M.S; r = S.render; r.engine = 'CYCLES'
    cy = S.cycles; cy.samples = spp; cy.use_adaptive_sampling = True; cy.adaptive_threshold = P_('adaptive', 0.01)
    cy.filter_width = P_('filterWidth', 1.0)
    cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
    cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; cy.denoising_prefilter = 'ACCURATE'
    for k_, v_ in (('denoising_quality', 'HIGH'), ('denoising_use_gpu', True)):
        try: setattr(cy, k_, v_)
        except Exception: pass
    cy.max_bounces = 12; cy.diffuse_bounces = 4; cy.glossy_bounces = 4; cy.transmission_bounces = 8; cy.transparent_max_bounces = 8
    cy.volume_bounces = 0; cy.sample_clamp_indirect = 8.0; cy.blur_glossy = 1.0; cy.seed = 7; cy.use_animated_seed = False
    r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '8'; r.image_settings.color_mode = 'RGBA'
    r.film_transparent = True; r.use_persistent_data = False
    r.resolution_x = r.resolution_y = RES; r.resolution_percentage = 100
    S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'
    M.set_exposure(P_('exposure', 0.0))


def glossy_env():
    """반사 광선에만 보이는 따뜻한 둘레: 위는 밝은 크림, 수평선 둘레는 어두운 갈색 띠, 아래는 중간 갈색. 무대의 놋쇠 종은 방의
    따뜻한 벽과 짙은 데스크를 비춰 놋쇠로 보이는데, 빈 탁자 위에서는 파르스름한 하늘빛만 비춰 놋쇠가 칙칙한 금속이 된다.
    확산 광선(빛)과 카메라 광선(투명)은 무대와 같다."""
    w = M.S.world; nt = w.node_tree; N = nt.nodes; L = nt.links
    out = N['World Output']; cur = out.inputs['Surface'].links[0].from_socket
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Generated'], sp.inputs[0])
    mr = N.new('ShaderNodeMapRange'); L.new(sp.outputs['Z'], mr.inputs['Value'])
    mr.inputs['From Min'].default_value = -1.0; mr.inputs['From Max'].default_value = 1.0
    ramp = N.new('ShaderNodeValToRGB'); L.new(mr.outputs['Result'], ramp.inputs['Fac'])
    el = ramp.color_ramp.elements
    stops = [(0.0, '#6A5847'), (0.46, '#3A3129'), (0.58, '#9C8A74'), (0.75, '#E9DCC8'), (1.0, '#FBF3E6')]
    el[0].position, el[0].color = stops[0][0], (*M.lin(stops[0][1]), 1)
    el[1].position, el[1].color = stops[-1][0], (*M.lin(stops[-1][1]), 1)
    for pos, hx in stops[1:-1]:
        e = el.new(pos); e.color = (*M.lin(hx), 1)
    bg = N.new('ShaderNodeBackground'); L.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = P_('envGloss', 0.9)
    lp = N.new('ShaderNodeLightPath'); mix = N.new('ShaderNodeMixShader')
    L.new(lp.outputs['Is Glossy Ray'], mix.inputs['Fac']); L.new(cur, mix.inputs[1]); L.new(bg.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], out.inputs['Surface'])


def warm_light():
    """고른 모습의 따뜻한 빛: 오른쪽 앞 위(키 빛과 반대쪽 어깨)에서 오는 넓은 면광. 쉬는 모습에서는 꺼져 있다. 탁자는 비추지 않아
    (빛 연결) 그림자는 쉬는 모습과 같다."""
    L = bpy.data.lights.new('pk-warm', 'AREA'); L.shape = 'RECTANGLE'; L.size = 1.0; L.size_y = 1.0
    L.energy = 0.0; L.color = M.lin('#FFC285')
    o = bpy.data.objects.new('pk-warm', L); M.link(o)
    d = Vector((P_('warmX', 0.60), P_('warmY', -0.75), P_('warmZ', 1.05))).normalized()
    o.location = d * 2.05; o.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    return o


def solidify(o, t, offset=-1.0):
    sd = o.modifiers.new('sd', 'SOLIDIFY'); sd.thickness = t; sd.offset = offset; sd.use_even_offset = True
    return o


def curve_mesh(name, cu, mats):
    tmp = bpy.data.objects.new(name + '-curve', cu); M.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True); bpy.data.curves.remove(cu)
    me.name = name
    return M.mesh_obj(name, me, mats, smooth=True, sharp=0)


# ───────────── 호텔 프런트: 놋쇠 종 ─────────────
def build_bell():
    """무대의 호출 종(무대_방.bell_hotel)과 같은 윤곽을 25배로: 모서리를 깎은 검은 둥근 받침, 아래 테가 분명한 반들반들한 놋쇠 돔,
    위의 누름 꼭지. 고른 모습에서는 꼭지가 0.55cm 눌리고 카메라에서 본 돔의 왼쪽 위 어깨(짙은 금빛 자리)에 작은 네 갈래
    반짝임 하나가 선다."""
    K = 25.0
    brass = M.plain('pk-brass', '#DDB65E', rough=P_('bellRough', 0.10), metal=1.0)
    base_m = M.plain('pk-bell-base', '#2A2A2F', rough=0.30, spec=0.5)
    zb = 0.00050

    def S_(prof): return [(r * K, z * K) for r, z in prof]
    parts = [M.lathe('pk:bell-base', S_([(0, 0), (0.00205, 0), (0.00205, 0.00028), (0.00180, zb), (0, zb)]), [base_m], seg=128)]
    rim, rr, hd = 0.00180, 0.00172, 0.00122
    dome = [(0, zb), (rim - 0.00004, zb), (rim, zb + 0.00004), (rim, zb + 0.00030), (rr, zb + 0.00036)]
    dome += [(rr * math.cos(math.radians(a)), zb + 0.00036 + hd * math.sin(math.radians(a))) for a in range(4, 90, 4)] + [(0, zb + 0.00036 + hd)]
    parts.append(M.lathe('pk:bell', S_(dome), [brass], seg=128))
    top = zb + 0.00036 + hd
    knob = [(0, top - 0.0001), (0.00012, top - 0.0001), (0.00012, top + 0.00030), (0.00031, top + 0.00032), (0.00033, top + 0.00040),
            (0.00030, top + 0.00050), (0.00018, top + 0.00055), (0, top + 0.00057)]
    kn = M.lathe('pk:bell-knob', S_(knob), [brass], seg=64); parts.append(kn)
    z_knob = kn.location.z
    # 반짝임(고른 모습만): 납작한 네 갈래 별, 스스로 빛나고 그림자 · 반사를 만들지 않는다
    gm, nt, b, out = M.new_mat('pk-glint'); nt.nodes.remove(b)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*M.lin('#FFF4D6'), 1)
    em.inputs['Strength'].default_value = P_('glint', 2.4); nt.links.new(em.outputs[0], out.inputs['Surface'])
    r_out = P_('glintR', 0.85) * CM; r_in = r_out * 0.19
    bm = bmesh.new(); vs = [bm.verts.new(((r_out if i % 2 == 0 else r_in) * math.cos(math.pi / 4 * i),
                                          (r_out if i % 2 == 0 else r_in) * math.sin(math.pi / 4 * i), 0.0)) for i in range(8)]
    c0 = bm.verts.new((0, 0, 0))
    for i in range(8): bm.faces.new((c0, vs[i], vs[(i + 1) % 8]))
    me = bpy.data.meshes.new('pk:glint'); bm.to_mesh(me); bm.free()
    star = M.mesh_obj('pk:glint', me, [gm], smooth=False)
    for k in ('visible_shadow', 'visible_diffuse', 'visible_glossy', 'visible_transmission'): setattr(star, k, False)
    star.hide_render = True

    def setup(co):
        """반짝임 자리: 돔(가로 반지름 rr, 높이 hd)에서 법선이 카메라 쪽 수평 방향을 왼쪽으로 glintSide도 돌리고 glintElev도 들어 올린
        점(카메라에서 본 돔의 왼쪽 위 어깨), 카메라 쪽으로 조금 앞. 미리보기에서 키 빛이 비치는 자리(돔 가운데의 흰 반사)에 두니
        흰 별이 흰 반사에 묻혀 칸 크기(72px)에서 보이지 않았고, 왼쪽 위 어깨는 짙은 금빛이라 별이 또렷하다."""
        V = cam_dir(); vh = Vector((V.x, V.y, 0.0)).normalized(); left = Vector((-vh.y, vh.x, 0.0)) * -1.0
        sd, el = math.radians(P_('glintSide', 40.0)), math.radians(P_('glintElev', 45.0))
        hor = (vh * math.cos(sd) + left * math.sin(sd)).normalized()
        beta = el; a = math.atan(math.tan(beta) * hd / rr)
        p = (hor * (rr * math.cos(a)) + Vector((0, 0, zb + 0.00036 + hd * math.sin(a)))) * K
        star.location = p + V * 0.35 * CM
        star.rotation_euler = co.rotation_euler
        return {'glintAt': [round(v / CM, 2) for v in p]}

    def apply(lit):
        kn.location.z = z_knob - (P_('bellPress', 0.00022) * K if lit else 0.0)
        star.hide_render = not lit
    return parts, setup, apply


# ───────────── 해외영업과 무역: 컨테이너선 ─────────────
CONT = {'t': '#3C8F88', 'r': '#C9774F', 's': '#D9B983', 'g': '#5C6E82', 'c': '#EEE7D8', 'o': '#E0685A'}


def build_ship():
    """뭉툭한 장난감 비례의 컨테이너선: 아래가 빨갛고 위가 남색인 선체(뾰족한 뱃머리, 모서리를 둥글린 고물), 갑판의 색 컨테이너
    세 칸 × 세 줄(가운데가 높게 세 단), 고물의 높은 흰 선교(둘레를 도는 창 띠와 양옆으로 나온 지붕). 뱃머리가 오른쪽 앞을 본다.
    고른 모습에서는 선교 창 띠에 따뜻한 불이 켜진다."""
    red = M.clay('pk-hull-red', '#C4473D', rough=0.5, sss=0.05, bump=0.0, spec=0.35)
    navy = M.clay('pk-hull-navy', '#24385F', rough=0.45, sss=0.03, bump=0.0, spec=0.35)
    white = M.clay('pk-bridge', '#F4F2ED', rough=0.5, sss=0.08, bump=0.0, spec=0.3)
    win = M.glow_mat('pk-win', '#3E4A58', '#FFC874', P_('winGlow', 0.95))  # 6이면 흰 선교와 같은 흰색으로, 1.2면 옅은 크림으로 날렸다
    root = bpy.data.objects.new('pk:ship', None); M.link(root); root.rotation_euler = (0, 0, math.radians(P_('shipYaw', -30.0)))
    parts = []

    def add(o):
        o.parent = root; parts.append(o); return o
    L_, W_ = 7.0, 2.3
    stern = [(-L_ + 0.7 - 0.7 * math.cos(math.radians(a)), -W_ + 0.7 - 0.7 * math.sin(math.radians(a))) for a in (0, 30, 60, 90)]
    outline = [(-L_ + 0.7, -W_)] + [(L_ - 2.6, -W_), (L_ - 0.9, -W_ * 0.55), (L_, 0.0), (L_ - 0.9, W_ * 0.55), (L_ - 2.6, W_), (-L_ + 0.7, W_)]
    outline += [(x, -y) for x, y in reversed(stern)][1:] + [(x, y) for x, y in stern][:-1]
    ol = [(x * CM, y * CM) for x, y in outline]
    add(B.prism('pk:hull-red', ol, 0.0, 1.35 * CM, [red], loc=(0, 0, 0), bevel=0.22 * CM, seg=3))
    add(B.prism('pk:hull-navy', ol, 1.30 * CM, 3.30 * CM, [navy], loc=(0, 0, 0), bevel=0.22 * CM, seg=3))
    # 컨테이너: (칸 x, 줄 y, 단) → 색
    lay = {0: ['tsr', 'gct', 'rso'], 1: ['srg', 'otc', 'tg.'], 2: ['.c.', '.r.', '...']}
    bays, rows = (-2.5, 0.0, 2.5), (-1.45, 0.0, 1.45)
    for tier, grid in lay.items():
        for bi, line in enumerate(grid):
            for ri, ch in enumerate(line):
                if ch == '.': continue
                x, y, z0 = bays[bi], rows[ri], 3.30 + 1.25 * tier
                add(M.box(f'pk:cont{tier}{bi}{ri}', (x - 1.18) * CM, (x + 1.18) * CM, (y - 0.66) * CM, (y + 0.66) * CM, z0 * CM, (z0 + 1.22) * CM,
                          [M.clay('pk-cont-' + ch, CONT[ch], rough=0.55, sss=0.03, bump=0.0, spec=0.3)], bevel=0.07 * CM, seg=2))
    add(M.box('pk:bridge', -6.3 * CM, -4.1 * CM, -2.0 * CM, 2.0 * CM, 3.30 * CM, 8.3 * CM, [white], bevel=0.10 * CM, seg=2))
    w_ = add(M.box('pk:bridge-win', -6.36 * CM, -4.04 * CM, -2.06 * CM, 2.06 * CM, 6.85 * CM, 7.85 * CM, [win], bevel=0.04 * CM, seg=2))
    w_['glow'] = 0.0
    add(M.box('pk:bridge-roof', -6.5 * CM, -3.9 * CM, -2.45 * CM, 2.45 * CM, 8.3 * CM, 8.62 * CM, [white], bevel=0.08 * CM, seg=2))

    def apply(lit):
        w_['glow'] = 1.0 if lit else 0.0
    return parts, (lambda co: {}), apply


# ───────────── 요양보호사: 받침 접시와 찻잔 ─────────────
def build_cup():
    """받침 접시에 올린 손잡이 없는 찻잔(따뜻한 흰 자기, 무대 침대 옆 탁자의 찻잔과 같은 꼴). 잔 안에 차가 보인다.
    고른 모습에서는 차 위로 부드러운 김 세 줄기가 오른다(가장자리가 흐린 띠. 물방울이나 점은 없다)."""
    porcelain = M.clay('pk-porcelain', '#F6F1E7', rough=0.22, sss=0.18, bump=0.0, spec=0.5)
    tea = M.plain('pk-tea', '#8A5A35', rough=0.08, spec=0.6)
    sauc = [(0, 0), (4.0, 0), (4.3, 0.12), (5.9, 0.50), (6.4, 0.86), (6.55, 1.02), (6.45, 1.10), (5.7, 0.86), (4.4, 0.62), (0, 0.60)]
    cup = [(0, 0.60), (2.2, 0.60), (2.35, 0.70), (2.45, 0.95), (3.3, 2.0), (3.9, 3.6), (4.2, 5.2), (4.3, 5.85), (4.18, 5.95),
           (4.0, 5.75), (3.82, 4.6), (3.45, 3.3), (2.55, 1.55), (0, 1.25)]
    tz = 4.75
    parts = [M.lathe('pk:saucer', [(r * CM, z * CM) for r, z in sauc], [porcelain], seg=128),
             M.lathe('pk:cup', [(r * CM, z * CM) for r, z in cup], [porcelain], seg=128),
             M.lathe('pk:tea', [(0, tz * CM), (3.88 * CM, tz * CM), (3.88 * CM, (tz - 0.15) * CM), (0, (tz - 0.15) * CM)], [tea], seg=128)]
    # 김: 카메라를 보는 세로 띠 셋. 띠 가로로는 가운데가 진하고, 아래(차 위)에서 생겨 위에서 사라진다. 밝은 칸 바탕에서도 보이게
    # 흰색이 아닌 옅은 청회색(steamHex)으로 칠하고 알파는 steamA까지만 오른다
    sm, nt, b, out = M.new_mat('pk-steam'); N = nt.nodes; Ln = nt.links; N.remove(b)
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); Ln.new(tc.outputs['UV'], sp.inputs[0])

    def mth(op, a, bb=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: Ln.new(v, n.inputs[k_])
        return n.outputs[0]
    u, v = sp.outputs['X'], sp.outputs['Y']
    across = mth('EXPONENT', mth('MULTIPLY', mth('POWER', mth('DIVIDE', mth('SUBTRACT', u, 0.5), 0.24), 2.0), -1.0))
    env = mth('MULTIPLY', M.smooth(N, Ln, v, 0.0, 0.22, 0.0, 1.0), M.smooth(N, Ln, v, 0.40, 1.0, 1.0, 0.0))
    a = mth('MULTIPLY', mth('MULTIPLY', across, env), P_('steamA', 0.55))
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*M.lin('#A9B6C2'), 1); em.inputs['Strength'].default_value = 1.0
    tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader')
    Ln.new(a, mix.inputs['Fac']); Ln.new(tr.outputs[0], mix.inputs[1]); Ln.new(em.outputs[0], mix.inputs[2]); Ln.new(mix.outputs[0], out.inputs['Surface'])
    wisps = []
    for i, (x, y, w, h, ph, amp) in enumerate(((-1.15, 0.25, 1.15, 4.2, 0.0, 0.55), (0.20, -0.35, 1.30, 4.9, 1.9, 0.60), (1.30, 0.35, 1.05, 3.7, 3.4, 0.45))):
        nz = 24; bm = bmesh.new(); rows = []
        for j in range(nz + 1):
            t = j / nz; xo = amp * math.sin(math.pi * 1.6 * t + ph) * t
            rows.append([bm.verts.new(((xo - w / 2) * CM, 0.0, h * t * CM)), bm.verts.new(((xo + w / 2) * CM, 0.0, h * t * CM))])
        for j in range(nz): bm.faces.new((rows[j][0], rows[j][1], rows[j + 1][1], rows[j + 1][0]))
        uv = bm.loops.layers.uv.new('UVMap'); left = {r[0] for r in rows}
        for f in bm.faces:
            for lp in f.loops: lp[uv].uv = (0.0 if lp.vert in left else 1.0, lp.vert.co.z / (h * CM))
        me = bpy.data.meshes.new(f'pk:steam{i}'); bm.to_mesh(me); bm.free()
        o = M.mesh_obj(f'pk:steam{i}', me, [sm], loc=(x * CM, y * CM, (tz + 0.02) * CM), smooth=True, sharp=0)
        o.rotation_euler = (0, 0, math.radians(P_('azim', -12.0))); o.visible_shadow = False; o.hide_render = True
        wisps.append(o)

    def apply(lit):
        for o in wisps: o.hide_render = not lit
    return parts, (lambda co: {}), apply


# ───────────── 면세점 판매: 종이 쇼핑백 ─────────────
def build_bag():
    """무대 면세점 계산대의 쇼핑백과 같은 산호색 종이 백(위가 열리고, 윗단을 접어 짙은 띠가 돈다). 크림색 끈 손잡이 둘은 백 안쪽 벽을
    따라 내려가 끝이 안에 숨는다(끈 구멍 없음). 위로 옅은 분홍 포장지 세 장이 보이고, 고른 모습에서는 포장지가 1.8cm 오르며 조금 벌어진다.
    오른쪽 옆면이 함께 보이게 40도 돌렸다."""
    coral = M.clay('pk-bag', '#F96859', rough=0.72, sss=0.08, bump=0.0)
    cuff_m = M.clay('pk-bag-cuff', '#E35A4C', rough=0.72, sss=0.05, bump=0.0)
    rope_m = M.clay('pk-rope', '#EFE4D2', rough=0.8, sss=0.1, bump=0.0)
    tissue_m = M.clay('pk-tissue', '#FCE9E6', rough=0.85, sss=0.3, bump=0.0)
    root = bpy.data.objects.new('pk:bag', None); M.link(root); root.rotation_euler = (0, 0, math.radians(P_('bagYaw', -40.0)))
    parts = []

    def add(o):
        o.parent = root; parts.append(o); return o
    W2, D2, H = 4.5, 2.5, 10.5

    def shell(name, x0, x1, y0, y1, z0, z1, mats, drop_z, thick, offset):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
        for vv in bm.verts:
            vv.co = Vector(((x0 if vv.co.x < 0 else x1) * CM, (y0 if vv.co.y < 0 else y1) * CM, (z0 if vv.co.z < 0 else z1) * CM))
        bm.normal_update()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if any(f.normal.z * s > 0.9 for s in drop_z)], context='FACES_ONLY')
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        o = M.mesh_obj(name, me, mats, smooth=True, sharp=35)
        solidify(o, thick * CM, offset); M.add_bevel(o, 0.05 * CM, 2)
        return o
    add(shell('pk:bag-body', -W2, W2, -D2, D2, 0.0, H, [coral], (1,), 0.14, -1.0))
    add(shell('pk:bag-cuff', -W2 - 0.01, W2 + 0.01, -D2 - 0.01, D2 + 0.01, H - 1.25, H, [cuff_m], (1, -1), 0.06, 1.0))
    for i, yh in enumerate((-2.10, 2.10)):
        pts = [(-2.2, yh, 8.6), (-2.2, yh, 10.2), (-2.25, yh, 12.2), (-1.5, yh, 14.6), (0.0, yh, 15.2), (1.5, yh, 14.6), (2.25, yh, 12.2),
               (2.2, yh, 10.2), (2.2, yh, 8.6)]
        cu = bpy.data.curves.new(f'pk:rope{i}', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.20 * CM; cu.bevel_resolution = 4
        cu.use_fill_caps = True
        sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1)
        for q, p in zip(sp.points, pts): q.co = (p[0] * CM, p[1] * CM, p[2] * CM, 1.0)
        sp.order_u = 4; sp.use_endpoint_u = True; sp.resolution_u = 24
        add(curve_mesh(f'pk:rope{i}', cu, [rope_m]))
    sheets = []
    for i, (x, y, z, rx, ry, rz, w, h, ph) in enumerate(((-1.2, -0.45, 6.0, -14.0, 0.0, 10.0, 5.0, 6.0, 0.7),
                                                        (1.1, 0.40, 6.2, 12.0, 0.0, -14.0, 4.8, 5.8, 2.1),
                                                        (0.0, 0.0, 6.4, 0.0, 8.0, 88.0, 4.4, 5.9, 3.6))):
        nx, nzz = 14, 10; bm = bmesh.new(); grid = []
        for j in range(nzz + 1):
            row = []
            for k in range(nx + 1):
                uu = k / nx; t = j / nzz
                xx = (uu - 0.5) * w
                zz = t * h + 0.45 * math.sin(uu * math.pi * 3.0 + ph) * t * t
                yy = 0.35 * ((uu - 0.5) * 2) ** 2 + 0.25 * math.sin(t * math.pi)
                row.append(bm.verts.new((xx * CM, yy * CM, zz * CM)))
            grid.append(row)
        for j in range(nzz):
            for k in range(nx): bm.faces.new((grid[j][k], grid[j][k + 1], grid[j + 1][k + 1], grid[j + 1][k]))
        me = bpy.data.meshes.new(f'pk:tissue{i}'); bm.to_mesh(me); bm.free()
        o = add(solidify(M.mesh_obj(f'pk:tissue{i}', me, [tissue_m], smooth=True, sharp=0), 0.03 * CM, 0.0))
        o.location = (x * CM, y * CM, z * CM); o.rotation_euler = tuple(math.radians(a) for a in (rx, ry, rz))
        sheets.append((o, Vector(o.location), tuple(o.rotation_euler)))

    def apply(lit):
        up = P_('tissueUp', 1.8) * CM if lit else 0.0; tilt = math.radians(P_('tissueTilt', 6.0)) if lit else 0.0
        for k, (o, p, r) in enumerate(sheets):
            o.location = p + Vector((0, 0, up)); s = (-1, 1, 0)[k]
            o.rotation_euler = (r[0] + s * tilt, r[1] + (tilt if k == 2 else 0.0), r[2])
    return parts, (lambda co: {}), apply


BUILD = {'hotel-front': build_bell, 'trade-office': build_ship, 'care-home': build_cup, 'duty-free': build_bag}


def scene(pid):
    M.CUR['shot'] = 's1-picks'          # s1v3(): 첫 화면의 빛(앞 위쪽 키 빛, 탁자 해)
    M.reset()
    tb = M.box('table', -1.6, 1.6, -1.4, 1.8, -0.03, 0.0, [M.table_mat()], bevel=0.0)
    M.lights(Vector((0.0, 0.0, 0.0)))
    glossy_env()
    warm = warm_light()
    parts, setup, apply = BUILD[pid]()
    # 투명 바탕: 탁자는 그림자만 받는다(무대.py 작은 방과 같다). 키 · 채움 · 테두리 · 따뜻한 빛과 빛나는 면은 탁자를 비추지 않는다
    m = bpy.data.materials.new('catcher')
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*M.table_albedo(), 1)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0
    tb.data.materials[0] = m; tb.is_shadow_catcher = True
    skip = bpy.data.collections.get('ll-no-table')
    for o in bpy.data.objects:
        if o.name in ('table', 'sun_table', 'sky_table') or o.type not in ('LIGHT', 'MESH'): continue
        if o.light_linking.receiver_collection is None: o.light_linking.receiver_collection = skip
    render_settings(A['spp'])
    return tb, warm, parts, setup, apply


def world_pts(objs):
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in objs:
        if o.type != 'MESH': continue
        oe = o.evaluated_get(dg); me = oe.to_mesh(); mw = o.matrix_world
        pts += [mw @ vv.co for vv in me.vertices]
        oe.to_mesh_clear()
    return pts


def proj(co, pts):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    vs = [world_to_camera_view(M.S, co, p) for p in pts]
    xs = [v.x for v in vs]; ys = [1.0 - v.y for v in vs]
    return min(xs), min(ys), max(xs), max(ys)


def fit_camera(pts, hfrac, wmax, cy):
    """무대와 같은 방향에서, 물건 크기에 견준 거리(무대에서 방 상자 대각선과 카메라 거리의 비 2.4)로 본다. 물건 화면 높이가 hfrac
    (폭이 wmax를 넘으면 폭 wmax)이 되게 초점 거리를, 물건 상자 가운데가 가로 가운데 · 세로 cy에 오게 렌즈 밀기를 맞춘다."""
    S = M.S; d = cam_dir()
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (lo + hi) / 2; diag = (hi - lo).length
    cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); M.link(co); S.camera = co
    cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36.0; cam.lens = 80.0; cam.clip_start = 0.002; cam.clip_end = 10.0
    cam.dof.use_dof = False
    co.location = ctr + d * diag * P_('pickDist', 2.4); co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    for _ in range(8):
        x0, y0, x1, y1 = proj(co, pts)
        cam.lens *= min(hfrac / (y1 - y0), wmax / (x1 - x0))
        x0, y0, x1, y1 = proj(co, pts)
        cam.shift_x += ((x0 + x1) / 2 - 0.5); cam.shift_y -= ((y0 + y1) / 2 - cy)
    box = proj(co, pts)
    return co, {'box': [round(v, 4) for v in box], 'h': round(box[3] - box[1], 4), 'w': round(box[2] - box[0], 4),
                'lens': round(cam.lens, 2), 'shift': [round(cam.shift_x, 4), round(cam.shift_y, 4)],
                'sizeCm': [round((hi - lo)[i] / CM, 2) for i in range(3)], 'dist': round(diag * P_('pickDist', 2.4), 4)}


def run_pick(pid, od):
    tb, warm, parts, setup, apply = scene(pid)
    apply(False)
    co, info = fit_camera(world_pts(parts), *FIT[pid])
    info.update(setup(co) or {}); info.update({'id': pid, 'res': RES, 'spp': A['spp'], 'sec': {}})
    print('물건', pid, json.dumps(info, ensure_ascii=False), flush=True)
    M.gpu()
    for state in ('idle', 'lit'):
        lit = state == 'lit'; apply(lit)
        warm.data.energy = P_('warmE', 14.0) * WARM_K.get(pid, 1.0) if lit else 0.0
        for kind in ('full', 'obj'):
            # obj는 탁자를 카메라에서 감추고 그림자 받이도 끈다. 받이가 남아 있으면 노이즈 제거가 받이 몫을 알파에 옅게 번지게 해
            # 그림 전체에 0.5~5% 알파 얼룩이 낀다(CPU 작은 굽기로 갈랐다: 받이를 끄거나 노이즈 제거를 끄면 0). 탁자는 그대로 있어
            # 물건에 되비치는 빛은 full과 같다.
            tb.visible_camera = tb.is_shadow_catcher = kind == 'full'
            path = os.path.join(od, f'{pid}-{state}-{kind}.png'); M.S.render.filepath = path; t = time.time()
            bpy.ops.render.render(write_still=True); info['sec'][f'{state}-{kind}'] = round(time.time() - t, 1)
            print(pid, state, kind, info['sec'][f'{state}-{kind}'], '초', flush=True)
    tb.visible_camera = tb.is_shadow_catcher = True
    with open(os.path.join(od, f'{pid}.json'), 'w', encoding='utf-8') as fp: json.dump(info, fp, ensure_ascii=False, indent=1)


def blender_main():
    global M, B
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    _argv = sys.argv; sys.argv = [_argv[0]]          # 미니어처.py의 인자 읽기가 이 판의 인자를 보지 않게
    M = _load('minia', '미니어처.py'); sys.argv = _argv
    B = _load('stage_room', '무대_방.py'); B.M = M
    M.CREAM = PAGE_HEX
    i = 0
    while i < len(argv):
        k = argv[i]
        if k == '--out': A['out'] = argv[i + 1]; i += 2
        elif k == '--spp': A['spp'] = int(argv[i + 1]); i += 2
        elif k == '--only': A['only'] = argv[i + 1].split(','); i += 2
        elif k == '--prev': A['prev'] = True; i += 1
        elif k == '--set': kk, vv = argv[i + 1].split('='); M.SET[kk] = float(vv); i += 2
        else: raise SystemExit('모르는 인자: ' + k)
    prev = A['prev'] or A['spp'] != FULL_SPP
    od = os.path.join(A['out'], 'frames', 'prev-picks' if prev else 'picks'); os.makedirs(od, exist_ok=True)
    T0 = time.time()
    for pid in A['only']:
        if pid not in BUILD: raise SystemExit('모르는 물건 ' + pid)
        run_pick(pid, od)
    print('모두', round(time.time() - T0, 1), '초', flush=True)


# ═════════════════════════ 묶기(시스템 파이썬) ═════════════════════════
def smoothstep(e0, e1, x):
    import numpy as np
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3 - 2 * t)


def compose(full_p, obj_p):
    """full(물건 + 그림자 받이)과 obj(물건만)에서 물건은 그대로 두고 그림자만 골라, 물건 실루엣에서 shadowNear(그림 폭 비)까지는 그대로,
    shadowFar까지 smoothstep으로 0까지 줄이고, 그림 가장자리 EDGE_ZERO 화소 안은 0, 그 안쪽 EDGE_RAMP 화소에서 올린다.
    그림자 색은 받이가 준 색(거의 검정) 그대로다. 결과는 곧은 알파 RGBA(uint8)와 잰 값."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage
    F = np.asarray(Image.open(full_p).convert('RGBA'), np.float64) / 255.0
    O = np.asarray(Image.open(obj_p).convert('RGBA'), np.float64) / 255.0
    if F.shape != O.shape: raise SystemExit(f'{full_p}: 크기가 다르다')
    h, w = F.shape[:2]
    Af, Ao = F[..., 3], O[..., 3]
    Pf, Po = F[..., :3] * Af[..., None], O[..., :3] * Ao[..., None]
    rest = np.maximum(1.0 - Ao, 1e-4)
    S = np.clip((Af - Ao) / rest, 0.0, 1.0)
    Ps = np.clip(Pf - Po, 0.0, None) / rest[..., None]
    Cs = Ps / np.maximum(S, 1e-4)[..., None]
    sil = Ao > 0.35
    d_obj = ndimage.distance_transform_edt(~sil)
    near, far = SHADOW[0] * w, SHADOW[1] * w
    fall = 1.0 - smoothstep(near, far, d_obj)
    yy, xx = np.mgrid[0:h, 0:w]
    d_edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)).astype(np.float64)
    edge = smoothstep(EDGE_ZERO - 0.5, EDGE_ZERO + EDGE_RAMP, d_edge)
    Sf = S * fall * edge
    A_ = Ao + (1.0 - Ao) * Sf
    P = Po + (1.0 - Ao)[..., None] * Cs * Sf[..., None]
    C = P / np.maximum(A_, 1e-6)[..., None]
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = np.clip(np.round(C * 255.0), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.round(A_ * 255.0), 0, 255).astype(np.uint8)
    out[out[..., 3] == 0] = 0
    ys, xs = np.where(Ao > 0.5)
    raw_s = np.where(S > 0.02); fin_s = np.where(out[..., 3] > 2)
    m = {'objBox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
         'objH': round((ys.max() - ys.min() + 1) / h, 3), 'objW': round((xs.max() - xs.min() + 1) / w, 3),
         'objEdgeMin': int(min(xs.min(), ys.min(), w - 1 - xs.max(), h - 1 - ys.max())),
         'shadowRawReach': round(float(d_obj[raw_s].max()) / w, 3) if len(raw_s[0]) else 0.0,
         'shadowRawEdgeMax': round(float(S[d_edge < EDGE_ZERO].max()), 3),
         'alphaBox': [int(fin_s[1].min()), int(fin_s[0].min()), int(fin_s[1].max()), int(fin_s[0].max())],
         'edgeBandMax': int(out[..., 3][d_edge < EDGE_ZERO].max()),
         'shadowMax': round(float(Sf.max()), 3),
         'clip254': round(float(((O[..., :3] >= 254 / 255).any(-1) & (Ao > 0.5)).mean() / max((Ao > 0.5).mean(), 1e-9)), 4)}
    return out, m


SHADOW = (0.05, 0.16)        # 그림자를 물건 실루엣에서 그림 폭의 5%까지는 그대로, 16%에서 0으로


def pack_main():
    import argparse
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
    ap = argparse.ArgumentParser(); ap.add_argument('--res', required=True); ap.add_argument('--src', default=os.path.join('frames', 'picks'))
    a = ap.parse_args(); res = a.res; src = os.path.join(res, a.src)
    ck = os.path.join(res, 'frames', '_check'); os.makedirs(ck, exist_ok=True)
    checks = {}; made = {}
    for pid in IDS:
        info = json.load(open(os.path.join(src, f'{pid}.json'), encoding='utf-8'))
        if info.get('res') != RES: raise SystemExit(f'{pid}: 그림 크기가 {RES}가 아니다')
        e = {}
        for state in ('idle', 'lit'):
            out, m = compose(os.path.join(src, f'{pid}-{state}-full.png'), os.path.join(src, f'{pid}-{state}-obj.png'))
            name = f'p-{pid}.png' if state == 'idle' else f'p-{pid}-lit.png'
            Image.fromarray(out, 'RGBA').save(os.path.join(res, name), optimize=True)
            back = np.asarray(Image.open(os.path.join(res, name)).convert('RGBA'))
            h, w = back.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]
            d_edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
            m['savedEdgeBandMax'] = int(back[..., 3][d_edge < EDGE_ZERO].max()); m['bytes'] = os.path.getsize(os.path.join(res, name))
            if m['savedEdgeBandMax'] > 0: raise SystemExit(f'{name}: 가장자리 {EDGE_ZERO}화소 띠에 알파 {m["savedEdgeBandMax"]}')
            if m['objEdgeMin'] < EDGE_ZERO + EDGE_RAMP: raise SystemExit(f'{name}: 물건이 가장자리 {m["objEdgeMin"]}화소까지 온다')
            e[state] = name; checks[name] = m
        idle = np.asarray(Image.open(os.path.join(res, e['idle'])).convert('RGBA'), np.float64)
        lit = np.asarray(Image.open(os.path.join(res, e['lit'])).convert('RGBA'), np.float64)
        both = (idle[..., 3] > 128) & (lit[..., 3] > 128)
        checks[e['lit']]['litVsIdleMean'] = round(float(np.abs(lit[..., :3] - idle[..., :3])[both].mean()), 2)
        checks[e['lit']]['camera'] = {k: info[k] for k in ('box', 'h', 'w', 'lens', 'sizeCm')}
        made[pid] = e
    sheet(res, made, os.path.join(ck, 'picks.png'))
    with open(os.path.join(ck, 'picks-check.json'), 'w', encoding='utf-8') as fp: json.dump({'picks': made, 'checks': checks}, fp, ensure_ascii=False, indent=1)
    for k, v in checks.items():
        print(k, json.dumps({kk: v[kk] for kk in ('objH', 'objW', 'objEdgeMin', 'shadowRawReach', 'shadowRawEdgeMax', 'edgeBandMax', 'savedEdgeBandMax',
                                                  'shadowMax', 'clip254', 'bytes') if kk in v} | ({'litVsIdleMean': v['litVsIdleMean']} if 'litVsIdleMean' in v else {}),
                             ensure_ascii=False))
    return made


def sheet(res, made, out):
    """칸에 쓰일 크기에서 보는 그림: 줄마다 네 물건. 줄 바탕(#ecece8) 위 실제 크기 72px(쉼), 고른 칸(흰 젤리) 위 72px(고른 모습),
    그 둘을 휴대폰처럼 두 배 화소(144px)로, 그리고 480px를 반으로(쪽 바탕 #f7f7f4, 쉼과 고른 모습)."""
    from PIL import Image, ImageDraw, ImageFont
    try: ft = ImageFont.truetype('C:/Windows/Fonts/malgun.ttf', 15)
    except Exception: ft = ImageFont.load_default()
    rows = [('줄 바탕 #ecece8, 72px, 쉼', (0xec, 0xec, 0xe8), 72, 'idle'), ('고른 칸 흰 젤리, 72px, 고른 모습', (0xfc, 0xfc, 0xfb), 72, 'lit'),
            ('줄 바탕, 144px(휴대폰 두 배 화소), 쉼', (0xec, 0xec, 0xe8), 144, 'idle'), ('흰 젤리, 144px, 고른 모습', (0xfc, 0xfc, 0xfb), 144, 'lit'),
            ('쪽 바탕 #f7f7f4, 240px, 쉼', (0xf7, 0xf7, 0xf4), 240, 'idle'), ('쪽 바탕, 240px, 고른 모습', (0xf7, 0xf7, 0xf4), 240, 'lit')]
    gap, lab = 14, 24
    W_ = gap + 4 * (240 + gap); H_ = 10 + sum(lab + s + 22 + gap for _, _, s, _ in rows)
    sh = Image.new('RGB', (W_, H_), (40, 40, 44)); dr = ImageDraw.Draw(sh); y = 10
    for title, bg, s, st in rows:
        dr.text((gap, y + 2), title, fill=(225, 225, 228), font=ft); y += lab
        for i, pid in enumerate(IDS):
            x = gap + i * (240 + gap)
            cell = Image.new('RGBA', (240, s + 22), bg + (255,))
            im = Image.open(os.path.join(res, made[pid][st])).convert('RGBA').resize((s, s), Image.LANCZOS)
            cell.alpha_composite(im, ((240 - s) // 2, 0))
            ImageDraw.Draw(cell).text((8, s + 3), NAMES[pid], fill=(60, 60, 64), font=ft)
            sh.paste(cell.convert('RGB'), (x, y))
        y += s + 22 + gap
    sh.save(out)


if __name__ == '__main__':
    if IN_BLENDER: blender_main()
    else: pack_main()
