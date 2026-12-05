# -*- coding: utf-8 -*-
"""첫 화면 넷째 판(무대)에서 새로 짓는 방 살림과 일터마다의 움직임(2026-12-05). 무대.py가 불러 M(미니어처.py 모듈)을 넣어 준다.

- 해외영업과 무역 방(화장품 수출 회사의 해외영업팀): 낮은 장 위 뒷벽의 넓은 창과 그 너머 멀리 보이는 항구, 낮은 장 위의
  화장품 견본과 닫힌 수출 상자, 팔레트 위 수출 상자 둘, 앞을 보는 모니터(태평양 지도와 뱃길 한 호), 사무 의자, 서류함과 화분. 글자는 없다.
- 일터마다 「제 일을 하는 작은 움직임」 하나(호텔: 탁상등 · 종 · 열쇠 카드, 무역: 모니터 뱃길과 창밖 크레인의 컨테이너,
  요양보호사: 창 빛 · 커튼 · 찻잔 김, 면세점: 선반 불 · 포장지).
- 오늘 걸을 다섯 자리: 바닥의 꽉 찬 작은 빛 점(고리 · 구멍 없음). 쉬는 동안은 마루와 똑같아 보이지 않는다.
- 받침 앞면에는 글 대신 일터 색의 가로 띠 하나(build_band). 큰 무대는 얇게, 고르는 줄의 작은 방은 작게 보여도 남게 굵게.
  (12-06 다섯째 맹검 뒤 큰 무대에서는 띠를 뺐다. build_band는 작은 방에만 남는다.)
움직임 시각(프레임, 30fps)은 T에 모았다. manifest의 dots · act는 이 값에서 셈한다.
12-05 셋째 맹검 뒤: 이름판 손글씨를 빼고 색 띠로, 호텔은 접은 손잡이 · 바퀴 가방, 가는 놋쇠 등과 천 갓, 얇은 모니터.
12-05 넷째 맹검(PC 5점, 휴대폰 4점, 무역 고름 4점 기각) 뒤: 호텔은 소파 앞 탁자를 빼고 팔걸이 끝 사이드 테이블과 꽃병,
3/4로 돌려 데스크 앞 왼쪽에 세운 가방, 실제 비율로 또렷하게 다시 지은 호출 종. 무역은 수납장 위 항구 모형을 빼고
창밖 항구로 옮겼고(고름 움직임은 창밖 크레인이 컨테이너 하나를 배에 내려놓기), 바퀴 · 팔걸이가 있는 사무 의자,
앞 바닥 상자 더미를 빼고 팔레트 위 상자 둘, 벽화는 뺐다(창 오른쪽에 남은 벽이 폭 2cm 남짓이라 작은 지도를 두면
창, 지도, 모니터가 틈 없이 붙어 늘어선다).
12-06 다섯째 맹검(PC 4점, 휴대폰 3점, 무역 고름 3점 기각) 뒤: 호텔은 사이드 테이블과 꽃병을 빼고 소파를 오른쪽 벽에서 떼어
오른쪽 앞 빈 바닥에 22도 돌려 놓았다(첫째 빛 점은 데스크 왼쪽 끝 옆으로). 무역은 모니터 화면을 어두운 남색 바다 위의 밝은
두 대륙과 한 호로 휘는 뱃길, 양 끝 항구 점, 도착 쪽의 작은 흰 컨테이너선으로 다시 그렸고(지도.py), 장 위 화장품을 병 둘과
단지 하나로 줄여 키우고 모서리를 또렷하게, 초록 서랍장 손잡이를 같은 크기 · 같은 자리의 가는 금속 막대로 바꾸고 이름표 틀을 뺐다.
"""
import math, os
import bpy, bmesh
from mathutils import Vector

M = None          # 무대.py가 넣는다
MAT_DIR = None    # 지도 그림 폴더(<결과>/재료)

N_CLIP = 72                               # 2.4초
T = {'light': (3, 18), 'dots0': 30, 'dotsStep': 6, 'dotsRamp': 8, 'zoom': (4, 58)}
ACT = {   # 할 일 움직임이 닿는 프레임과 소리
    'hotel-front': (22, 'bell'), 'trade-office': (34, 'thud'), 'care-home': (32, 'page'), 'duty-free': (33, 'page')}


def dots_full_frames():
    return [T['dots0'] + T['dotsStep'] * i + T['dotsRamp'] for i in range(5)]


def lin(h): return M.lin(h)


# ───────────── 빛 점 ─────────────
DOT_R = 0.0034    # 빛 점의 꽉 찬 가운데 반지름(m)
DOT_HALO = 2.6    # 둘레 마루에 옅게 번지는 빛의 반지름(가운데 반지름의 배수). 끝까지 매끈하게 0이 된다(고리 없음)


def dot_mat():
    """마루와 같은 결의 나무 위에 꽉 찬 둥근 빛 점과 그 둘레 마루에 번지는 옅은 빛. glow 0이면 마루와 똑같다(보이지 않는다).
    가운데에서 바깥으로 밝기가 한 방향으로만 줄어 고리나 구멍처럼 보이지 않는다(12-05 미리 굽기: 하얀 납작 원이 구멍처럼 보였다)."""
    if 'dot' in M.MATS: return M.MATS['dot']
    m, nt, b, out = M.new_mat('dot'); N = nt.nodes; L = nt.links
    M.wood_nodes(nt, '#DDBF97', '#E6CDA8', '#B8946B', plank=(0.0085, 0.055, 0.00012), axis='Y', grain=0.0009, var=0.14)
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs[0])
    def mth(op, a, bb=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: L.new(v, n.inputs[k_])
        return n.outputs[0]
    def ramp(v, a0, a1):
        mr = N.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; L.new(v, mr.inputs['Value'])
        mr.inputs['From Min'].default_value = a0; mr.inputs['From Max'].default_value = a1
        mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0
        return mr.outputs['Result']
    r = mth('DIVIDE', mth('SQRT', mth('ADD', mth('MULTIPLY', sp.outputs['X'], sp.outputs['X']), mth('MULTIPLY', sp.outputs['Y'], sp.outputs['Y']))), DOT_R)
    g = M.attr_glow(nt)
    core = mth('MULTIPLY', ramp(r, 0.45, 1.0), g)
    h = ramp(r, 0.9, DOT_HALO); halo = mth('MULTIPLY', mth('MULTIPLY', h, h), mth('MULTIPLY', g, M.P_('dotHalo', 0.30)))
    eh = N.new('ShaderNodeEmission'); eh.inputs['Color'].default_value = (*lin('#FFD9A0'), 1); L.new(halo, eh.inputs['Strength'])
    add = N.new('ShaderNodeAddShader'); L.new(b.outputs[0], add.inputs[0]); L.new(eh.outputs[0], add.inputs[1])
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin('#FFE7C2'), 1)
    # 가운데 빛은 마루 빛에 더한다(dotAdd). 마루를 갈아 끼우던 때(세기 1.0)는 방 불 아래 아주 밝은 마루(밝기 250)에서
    # 빛 점(234)이 둘레보다 어두운 분홍 원판으로 보였다(12-05 무역 · 면세점 끝 모습). 더하면 어디서나 둘레보다 밝다.
    k_add = M.P_('dotAdd', 0.35)
    if k_add > 0:
        L.new(mth('MULTIPLY', core, k_add), em.inputs['Strength'])
        add2 = N.new('ShaderNodeAddShader'); L.new(add.outputs[0], add2.inputs[0]); L.new(em.outputs[0], add2.inputs[1])
        L.new(add2.outputs[0], out.inputs['Surface'])
    else:
        em.inputs['Strength'].default_value = M.P_('dotStrength', 1.0)
        mix = N.new('ShaderNodeMixShader'); L.new(core, mix.inputs['Fac'])
        L.new(add.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs['Surface'])
    M.MATS['dot'] = m; return m


DOTS = {   # 하루 차례대로(방 좌표 cm). 가구와 벽에 가리지 않는 자리(무대.py --dry가 카메라에서 광선으로 잰다)
    # 호텔 첫째 자리는 12-06 다섯째 맹검 뒤 소파가 오른쪽 앞으로 오면서 (4.75, 0.55)가 소파 뒤에 가려 데스크 왼쪽 끝 옆으로 옮겼고,
    # 왼쪽 뒤에서 왼쪽 앞, 가운데를 지나 오른쪽 앞으로 가는 차례로 고쳤다
    'hotel-front': [(-5.15, -1.00), (-4.45, -3.95), (-2.35, -2.95), (1.15, -2.95), (2.55, -4.50)],
    'care-home': [(-4.35, -3.80), (-1.70, -0.35), (5.60, 0.80), (2.55, -3.85), (-4.35, -1.15)],
    'duty-free': [(-1.45, 1.75), (-4.35, -3.85), (-1.00, -1.90), (3.40, -2.55), (0.55, 1.95)],
    # 무역 둘째 자리는 12-05 넷째 맹검 뒤 사무 의자가 책상 무릎 자리 가운데 앞에 오면서 (2.75, 0.75)에서 의자 앞으로 옮겼다
    'trade-office': [(0.9, -3.75), (2.80, -0.80), (5.35, 1.75), (-2.55, 2.05), (-1.35, -2.55)],
}
STAGE = {'mode': 'hero'}   # 'hero'면 빛 점을 짓고, 'roster'면 짓지 않는다


def make_dots(R, pts=None):
    if STAGE['mode'] != 'hero': return
    # 빛 점 판은 카메라에만 보인다. 마루 위 0.25 mm에 떠 있던 판은 마루와의 얇은 틈에서 빛이 여러 번 튀어 판 둘레가
    # 가는 주황 네모 테두리로 보였다(12-05 제 크기 굽기 쉬는 모습). 판을 마루에 바짝(20 µm) 붙이고 간접광 · 반사 · 그림자에서 뺀다.
    for i, (x, y) in enumerate(DOTS.get(R.job, pts or [])):
        o = M.quad(f'{R.job}:dot{i}', 2 * DOT_R * DOT_HALO, 2 * DOT_R * DOT_HALO, [dot_mat()], loc=R.P(x, y, 0.002))
        o['glow'] = 0.0
        o.visible_shadow = False; o.visible_diffuse = False; o.visible_glossy = False
        o.visible_transmission = False; o.visible_volume_scatter = False
        R.tiles.append(o)


def anim_dots(R):
    for i, t in enumerate(R.tiles):
        s = T['dots0'] + T['dotsStep'] * i
        M.key(t, '["glow"]', [(s, 0.0), (s + T['dotsRamp'], 1.0)])


# ───────────── 이름 띠(받침 앞면) ─────────────
BAND = {'hotel-front': '#3D6BC9', 'trade-office': '#2A8C82', 'care-home': '#7DB45A', 'duty-free': '#F96859'}
# 점토 바탕색은 앞면 빛에 눌려 화면에서 10%쯤 어둡게 나온다. 12-05 미리보기(scale 50, spp 32) 끝 프레임 네 띠에서
# 화면 선형값 = 0.8243 × 바탕 선형값 + 0.0066을 맞춰, 화면에 위 색이 나오도록 바탕을 거꾸로 셈해 둔다.
# 면세점 빨강은 바탕을 최대로 올려도 화면 R이 235쯤에서 멈춘다(목표 249).
BAND_ALBEDO = {'hotel-front': '#3E73DA', 'trade-office': '#27978C', 'care-home': '#87C360', 'duty-free': '#FF6F5E'}


def build_band(R, roster=False):
    """받침 앞면 가운데의 일터 색 가로 띠 하나(무광 점토). 큰 무대는 높이가 앞면 높이의 8%, 폭이 앞면 폭의 60%이고, 앞면에서 0.3mm 도드라진다.
    (12-05 셋째 맹검: 손글씨 이름판이 명판의 굴곡과 빛을 따르지 않고 평평하게 얹혀 합성 티가 나고, 직무명이 세 곳에 되풀이된다는
    지적으로 큰 무대의 글을 모두 뺐다.) 받침은 미니어처.py build_shell의 상자(폭 14cm, 높이 BASE_H, 앞면 y = cy - 5cm)다.
    고르는 줄의 작은 방(roster)은 화면에서 폭 70~90px로 작게 쓰여 8% 띠가 1px 아래로 사라지므로 높이 rBandH, 폭 rBandW로 굵게 둔다
    (12-05 넷째 맹검 「글자를 가리면 네 직무가 다 똑같은 작은 베이지 상자」)."""
    if roster: w = 2 * 0.07 * M.P_('rBandW', 0.70); h = M.BASE_H * M.P_('rBandH', 0.34)
    else: w = 2 * 0.07 * M.P_('bandW', 0.60); h = M.BASE_H * M.P_('bandH', 0.08)
    d = 0.0003
    mat = M.clay(f'band-{R.job}', BAND_ALBEDO[R.job], rough=0.85, sss=0.0, bump=0.0, spec=0.2)
    y0 = R.cy - 0.05
    o = M.box(f'{R.job}:band', R.cx - w / 2, R.cx + w / 2, y0 - d, y0 + 0.0002, M.BASE_H / 2 - h / 2, M.BASE_H / 2 + h / 2, [mat],
              bevel=0.0001, seg=2)
    o['band'] = BAND[R.job]; R.objs.append(o)
    return o


# ───────────── 작은 도우미 ─────────────
def drop(R, names):
    """미니어처.py가 지은 물체를 이름으로 지운다(이 판에서 새로 짓는 것)."""
    for nm in names:
        o = bpy.data.objects.get(nm)
        if o is None: continue
        if o in R.objs: R.objs.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)


def node_val(mat, name, v):
    n = mat.node_tree.nodes.new('ShaderNodeValue'); n.name = name; n.outputs[0].default_value = v; return n.outputs[0]


def keyv(mat, name, pts):
    M.key_node(mat.node_tree.nodes[name].outputs[0], pts)


def image(name, colorspace='Non-Color'):
    img = bpy.data.images.load(os.path.join(MAT_DIR, name), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def tex(N, L, img, u, v, interp='Linear'):
    cb = N.new('ShaderNodeCombineXYZ'); L.new(u, cb.inputs['X']); L.new(v, cb.inputs['Y'])
    im = N.new('ShaderNodeTexImage'); im.image = img; im.interpolation = interp; im.extension = 'EXTEND'
    L.new(cb.outputs[0], im.inputs['Vector']); return im


def uv_of(N, L, w, h):
    """xz 평면 판(가운데 원점)의 물체 좌표 → (u, v) 0~1."""
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs[0])
    def lin_(s, half, size):
        a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; L.new(s, a.inputs[0])
        a.inputs[1].default_value = 1.0 / size; a.inputs[2].default_value = 0.5; return a.outputs[0]
    return lin_(sp.outputs['X'], w / 2, w), lin_(sp.outputs['Z'], h / 2, h)


def prism(name, outline, z0, z1, mats, loc, bevel=0.0004, seg=2):
    """xy 평면 윤곽(m, 물체 좌표)을 z0~z1로 세운 기둥."""
    bm = bmesh.new(); vs = [bm.verts.new((x, y, z0)) for x, y in outline]
    f = bm.faces.new(vs); ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, z1 - z0), verts=nv); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = M.mesh_obj(name, me, mats, loc=loc, smooth=True, sharp=40)
    if bevel: M.add_bevel(o, bevel, seg)
    return o


# ───────────── 해외영업과 무역 방 ─────────────
TRADE_PAINT = '#E5ECEE'     # 옅은 바다빛 벽
TEAL, TERRA, SAND, CREAMB, SLATE = '#2F8A84', '#D27A4F', '#E2C38E', '#EFE9DC', '#34475E'
KRAFT = '#CFA878'
PORT = '#2A8C82'            # 항구색(이 일터의 띠 색): 수출 상자 테이프와 창밖에서 내려놓는 컨테이너
WIN = (-5.40, -1.40, 2.55, 5.05)   # 뒷벽 창 구멍(방 좌표 cm: x0, x1, z0, z1). 낮은 장(-5.70 ~ -1.10) 위 가운데
HAZE = '#E4ECEF'            # 먼 풍경에 섞이는 옅은 하늘빛


# 모니터 화면에 보일 색(화면에 나올 sRGB). 빛 세기 screenStrength로 나눠 스스로 빛나는 색을 거꾸로 셈한다(screen_mat)
SCREEN_SHOW = {'sea': '#13223A', 'land': '#DCCFAD', 'route': '#52D9C3', 'ship': '#F2F4F1'}


def screen_mat():
    """앞을 보는 모니터 화면: 꺼져 있으면 짙은 유리. 켜지면 어두운 남색 바다 위에 밝은 두 대륙(왼쪽 동아시아와 일본, 오른쪽 북아메리카)이
    서고, 부산에서 LA로 가는 뱃길 한 호가 그어진다(양 끝에 꽉 찬 작은 항구 점). 선이 LA에 닿으면 도착 쪽에 아주 작은 흰 컨테이너선
    실루엣이 함께 나타난다. 그림은 지도.py가 만든 screen-land.png(땅)와 screen-ink.png(R 선과 점, G 선을 따라 가는 자리값, B 배)다.
    (12-06 다섯째 맹검 「모니터의 흰 선이 의미 없는 물결선」 뒤: 옛 화면은 땅 #3F5D79와 바다 #1E3550의 밝기 차가 작아 선만 떠 보였다.)"""
    m, nt, b, out = M.new_mat('trade-screen'); N = nt.nodes; L = nt.links
    b.inputs['Base Color'].default_value = (*lin('#141922'), 1); b.inputs['Roughness'].default_value = 0.14
    b.inputs['Specular IOR Level'].default_value = 0.55
    W_, H_ = 0.0256, 0.0160
    u, v = uv_of(N, L, W_, H_)
    land = tex(N, L, image('screen-land.png'), u, v)
    ink = tex(N, L, image('screen-ink.png'), u, v)
    sep = N.new('ShaderNodeSeparateColor'); L.new(ink.outputs['Color'], sep.inputs[0])
    on = node_val(m, 'screen_on', 0.0); prog = node_val(m, 'route_p', -0.05)
    d = N.new('ShaderNodeMath'); d.operation = 'SUBTRACT'; L.new(prog, d.inputs[0]); L.new(sep.outputs['Green'], d.inputs[1])
    rv = N.new('ShaderNodeMapRange'); rv.clamp = True; L.new(d.outputs[0], rv.inputs['Value'])
    rv.inputs['From Min'].default_value = -0.012; rv.inputs['From Max'].default_value = 0.0
    def mul(a, bb):
        n = N.new('ShaderNodeMath'); n.operation = 'MULTIPLY'; L.new(a, n.inputs[0]); L.new(bb, n.inputs[1]); return n.outputs[0]
    k = M.P_('screenStrength', 1.5)
    def col(key): return (*[c / k for c in lin(SCREEN_SHOW[key])], 1)
    def mix(fac, a, bcol):
        n = N.new('ShaderNodeMix'); n.data_type = 'RGBA'; L.new(fac, n.inputs['Factor'])
        if isinstance(a, tuple): n.inputs['A'].default_value = a
        else: L.new(a, n.inputs['A'])
        n.inputs['B'].default_value = bcol; return n.outputs['Result']
    c = mix(land.outputs['Color'], col('sea'), col('land'))
    c = mix(mul(sep.outputs['Red'], rv.outputs['Result']), c, col('route'))
    c = mix(mul(sep.outputs['Blue'], rv.outputs['Result']), c, col('ship'))
    em = N.new('ShaderNodeEmission'); L.new(c, em.inputs['Color'])
    st = N.new('ShaderNodeMath'); st.operation = 'MULTIPLY'; L.new(on, st.inputs[0]); st.inputs[1].default_value = k
    L.new(st.outputs[0], em.inputs['Strength'])
    ad = N.new('ShaderNodeAddShader'); L.new(b.outputs[0], ad.inputs[0]); L.new(em.outputs[0], ad.inputs[1]); L.new(ad.outputs[0], out.inputs['Surface'])
    return m, (W_, H_)

def _mth(N, L):
    def mth(op, a, bb=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: L.new(v, n.inputs[k_])
        return n.outputs[0]
    return mth


def view_mat(name, hexc, haze=0.40):
    """창밖 먼 풍경의 재질: 빛을 받지 않고 스스로 내는 옅은 빛깔(하늘빛이 haze만큼 섞인다). 위를 보는 면은 조금 밝고,
    오른쪽(해 반대쪽)을 보는 면은 조금 어둡다. 방 불이 켜지고 꺼져도 창밖 낮빛은 그대로다."""
    key = f'view-{name}-{haze:.2f}'
    if key in M.MATS: return M.MATS[key]
    m, nt, b, out = M.new_mat(key); N = nt.nodes; L = nt.links; N.remove(b); mth = _mth(N, L)
    c0, h = lin(hexc), lin(HAZE)
    col = tuple(c0[i] * (1 - haze) + h[i] * haze for i in range(3))
    geo = N.new('ShaderNodeNewGeometry'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], sp.inputs[0])
    shade = mth('SUBTRACT', mth('ADD', mth('MULTIPLY', mth('MAXIMUM', sp.outputs['Z'], 0.0), 0.08), 0.95),
                mth('MULTIPLY', mth('MAXIMUM', sp.outputs['X'], 0.0), 0.07))
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*col, 1); L.new(shade, em.inputs['Strength'])
    L.new(em.outputs[0], out.inputs['Surface'])
    M.MATS[key] = m; return m


def grad_mat(name, axis, a, b, c_a, c_b):
    """창밖 하늘과 바다: 물체 좌표 axis가 a → b(m)로 갈 때 c_a → c_b로 바뀌는 스스로 빛나는 판."""
    m, nt, bs, out = M.new_mat('view-' + name); N = nt.nodes; L = nt.links; N.remove(bs)
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs[0])
    t = M.smooth(N, L, sp.outputs[axis], a, b, 0.0, 1.0)
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(t, mx.inputs['Factor'])
    mx.inputs['A'].default_value = (*lin(c_a), 1); mx.inputs['B'].default_value = (*lin(c_b), 1)
    em = N.new('ShaderNodeEmission'); L.new(mx.outputs['Result'], em.inputs['Color']); em.inputs['Strength'].default_value = 1.0
    L.new(em.outputs[0], out.inputs['Surface'])
    return m


def outside(o):
    """창밖 물체는 카메라에만 보인다(방과 탁자에 빛 · 그림자 · 비침을 주지 않는다). 방 상자(rect)를 재는 R.objs에도 넣지 않는다."""
    for k in ('visible_shadow', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter'): setattr(o, k, False)
    M.OBJ.setdefault('outside', []).append(o)
    return o


def beam(name, p0, p1, w, mats, parent=None):
    """두 점(부모 좌표 m) 사이의 가는 각기둥(단면 w × w). 창밖 크레인의 기울어진 틀과 가는 줄."""
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    o = M.box(name, -w / 2, w / 2, -w / 2, w / 2, 0.0, d.length, mats, bevel=0.0, seg=1, origin=(0, 0, 0))
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.normalized().to_track_quat('Z', 'Y')
    if parent is not None: o.parent = parent
    o.location = p0
    return outside(o)


def trade_window(R):
    """뒷벽 왼쪽(낮은 장 위)의 넓은 창: 뒷벽에 구멍을 내고(불리언, 벽 물체와 이름은 그대로라 카메라 맞춤과 방 상자가 같다),
    짙은 회색의 단정한 틀과 창턱을 두른다. 잔 격자는 없다. 구멍 안쪽 면은 벽 칠 그대로라 벽 두께가 보인다."""
    x0, x1, z0, z1 = WIN
    bw = bpy.data.objects[f'{R.job}:backwall']
    cut = M.box('trade:win-cut', R.cx + x0 * 0.01, R.cx + x1 * 0.01, R.inner[3] - 0.001, R.cy + 0.051,
                M.ZF + z0 * 0.01, M.ZF + z1 * 0.01, [], bevel=0.0, seg=1)
    cut.hide_render = True; cut.display_type = 'WIRE'
    for k in ('visible_camera', 'visible_shadow', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter'):
        setattr(cut, k, False)
    md = bw.modifiers.new('window', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = cut; md.solver = 'EXACT'
    frame = M.clay('win-frame', '#4B5563', rough=0.5, sss=0.0, bump=0.0, spec=0.35)
    t, yf0, yf1 = 0.16, 4.08, 4.24
    R.box('win-top', x0 - t, x1 + t, yf0, yf1, z1, z1 + t, [frame], bevel=0.25)
    R.box('win-left', x0 - t, x0, yf0, yf1, z0, z1, [frame], bevel=0.25)
    R.box('win-right', x1, x1 + t, yf0, yf1, z0, z1, [frame], bevel=0.25)
    R.box('win-sill', x0 - t - 0.06, x1 + t + 0.06, 3.96, yf1, z0 - 0.20, z0, [frame], bevel=0.3)


def port_view(R):
    """창밖 항구(12-05 넷째 맹검 「실내 수납장 위에 항구 크레인과 컨테이너 모형이 뜬금없이」 뒤): 수납장 위 모형을 빼고
    뒷벽 창 너머에 멀리 있는 크기로 작고 옅게 둔다. 옅은 하늘(뒤판), 바다 띠(수평판), 부두(앞쪽 바닥), 부두에 댄 컨테이너선,
    부두 위 갠트리 크레인 하나, 컨테이너 더미 둘. 크레인은 팔이 화면에서 길게 보이게 35도 돌려 세웠고, 배 갑판 윗줄의 빈칸에
    컨테이너 하나를 내려놓는다(anim_trade). 카메라가 위에서 내려다보므로 창 너머 풍경은 창턱보다 낮은 자리에 깔고,
    뒷벽 윗면 너머로는 보이지 않는 높이에 둔다(--dry의 창밖 보고가 잰다)."""
    P = R.P

    def obox(nm, x0, x1, y0, y1, z0, z1, mat, bevel=0.0):
        return outside(M.box('trade:' + nm, R.cx + x0 * 0.01, R.cx + x1 * 0.01, R.cy + y0 * 0.01, R.cy + y1 * 0.01,
                             M.ZF + z0 * 0.01, M.ZF + z1 * 0.01, [mat], bevel=bevel, seg=1))
    outside(M.quad('trade:view-sky', 0.070, 0.030, [grad_mat('sky', 'Z', -0.0040, 0.0120, '#EAF0EF', '#C4D8E6')],
                   loc=P(-2.60, 8.60, 2.40), plane='XZ'))
    outside(M.quad('trade:view-sea', 0.070, 0.0174, [grad_mat('sea', 'Y', -0.0087, 0.0087, '#92B3BF', '#BACFD5')], loc=P(-2.60, 7.76, 2.00)))
    obox('quay', -6.0, 0.9, 5.00, 6.95, 1.20, 2.12, view_mat('quay', '#CFCBC1', 0.22))
    obox('quay-edge', -6.0, 0.9, 6.90, 6.97, 2.06, 2.13, view_mat('quay-edge', '#6F7B86', 0.30))
    # 부두에 댄 컨테이너선: 고물(왼쪽) 끝의 흰 선교와 갑판의 컨테이너 두 줄. 윗줄 다섯째 칸이 비어 있다
    ys0, ys1 = 7.30, 7.66; ysc = (ys0 + ys1) / 2; Ls, Ws = 2.70, ys1 - ys0
    xs0 = M.P_('shipX', -4.15)
    outline = [(0, -Ws / 2), (Ls - 0.36, -Ws / 2), (Ls - 0.10, -Ws * 0.24), (Ls, 0.0), (Ls - 0.10, Ws * 0.24), (Ls - 0.36, Ws / 2), (0, Ws / 2)]
    outside(prism('trade:ship-hull', [(x * 0.01, y * 0.01) for x, y in outline], 0.0, 0.0020, [view_mat('hull', '#3B4A5C', 0.40)],
                  loc=P(xs0, ysc, 2.00), bevel=0.00015, seg=1))
    obox('ship-bridge', xs0 + 0.08, xs0 + 0.36, ysc - 0.13, ysc + 0.13, 2.20, 2.62, view_mat('bridge', '#F4F2ED', 0.25))
    obox('ship-bridge-win', xs0 + 0.10, xs0 + 0.34, ysc - 0.137, ysc - 0.128, 2.50, 2.555, view_mat('bridge-win', '#4D5966', 0.32))
    c1 = ['#3C8F88', '#C9774F', '#D9B983', '#5C6E82', '#EEE7D8', '#3C8F88']
    c2 = ['#D9B983', '#3C8F88', '#C9774F', '#EEE7D8', None, '#5C6E82']
    for i in range(6):
        xc = xs0 + 0.63 + 0.30 * i
        obox(f'ship-c1-{i}', xc - 0.135, xc + 0.135, ysc - 0.11, ysc + 0.11, 2.20, 2.29, view_mat('cont' + c1[i], c1[i], 0.40))
        if c2[i]: obox(f'ship-c2-{i}', xc - 0.135, xc + 0.135, ysc - 0.11, ysc + 0.11, 2.29, 2.38, view_mat('cont' + c2[i], c2[i], 0.40))
    xd = xs0 + 0.63 + 0.30 * 4
    # 부두 위 컨테이너 더미 둘
    for nm, xc, yc, cs in (('stackA', -4.50, 6.15, ['#3C8F88', '#D9B983', '#5C6E82']), ('stackB', -3.55, 6.30, ['#C9774F', '#EEE7D8'])):
        for k, c in enumerate(cs):
            obox(f'{nm}{k}', xc - 0.16, xc + 0.16, yc - 0.065, yc + 0.065, 2.12 + 0.095 * k, 2.12 + 0.095 * (k + 1), view_mat('cont' + c, c, 0.36))
    # 갠트리 크레인: 부두 위 네 다리와 위의 보, A자 꼭대기, 바다 쪽으로 뻗은 팔(가는 줄 셋), 팔 뒤 기계실, 팔 밑 수레.
    # 크레인 좌표(cm)는 부두 위 크레인 가운데가 원점이고 +y가 바다 쪽 팔이다. 수레는 배 가운데 줄 바로 위에 온다
    th = math.radians(M.P_('craneYaw', 35.0)); yc_ = 6.50; ut = (ysc - yc_) / math.cos(th)
    xc_ = xd + ut * math.sin(th)
    cr = bpy.data.objects.new('trade:crane', None); M.link(cr); cr.location = P(xc_, yc_, 2.12); cr.rotation_euler = (0, 0, th)
    cm_ = view_mat('crane', '#4D6884', 0.36); hm = view_mat('crane-house', '#F1EFEA', 0.25)
    hb = M.P_('craneRaise', 0.20); ha = hb * 0.5     # 팔과 꼭대기를 올린 높이(cm): 컨테이너가 내려오는 길이가 늘어 움직임이 잘 보인다

    def lb(nm, x0, x1, y0, y1, z0, z1, mat):
        o = M.box('trade:crane-' + nm, x0 * 0.01, x1 * 0.01, y0 * 0.01, y1 * 0.01, z0 * 0.01, z1 * 0.01, [mat], bevel=0.0, seg=1)
        o.parent = cr; return outside(o)
    for sx in (-1, 1):
        for sy in (-1, 1):
            lb(f'leg{sx}{sy}', sx * 0.24 - 0.025, sx * 0.24 + 0.025, sy * 0.22 - 0.025, sy * 0.22 + 0.025, 0.0, 0.93 + hb, cm_)
        lb(f'sill{sx}', sx * 0.24 - 0.03, sx * 0.24 + 0.03, -0.25, 0.25, 0.86 + hb, 0.94 + hb, cm_)
        lb(f'tie{sx}', sx * 0.24 - 0.02, sx * 0.24 + 0.02, -0.22, 0.22, 0.40 + ha, 0.45 + ha, cm_)
    for sy in (-1, 1):
        lb(f'cross{sy}', -0.27, 0.27, sy * 0.22 - 0.03, sy * 0.22 + 0.03, 0.86 + hb, 0.94 + hb, cm_)
    lb('boom', -0.05, 0.05, -0.60, 2.00, 1.00 + hb, 1.08 + hb, cm_)
    lb('house', -0.10, 0.10, -0.52, -0.24, 1.08 + hb, 1.22 + hb, hm)
    lb('trolley', -0.07, 0.07, ut - 0.10, ut + 0.10, 0.92 + hb, 1.00 + hb, cm_)
    for sx in (-1, 1):
        for sy in (-1, 1):
            beam(f'trade:crane-a{sx}{sy}', (sx * 0.0020, sy * 0.0022, 0.0094 + hb * 0.01), (sx * 0.0018, 0.0, 0.0150 + ha * 0.01), 0.0004, [cm_],
                 parent=cr)
    lb('apex', -0.20, 0.20, -0.03, 0.03, 1.47 + ha, 1.53 + ha, cm_)
    for i, yb in enumerate((-0.0055, 0.0115, 0.0190)):
        beam(f'trade:crane-stay{i}', (0.0, 0.0, 0.0150 + ha * 0.01), (0.0, yb, 0.0108 + hb * 0.01), 0.00022, [cm_], parent=cr)
    # 내려놓을 컨테이너(움직임은 anim_trade): 원점이 밑면 가운데, 끝 자리는 윗줄 빈칸. 위에 매다는 틀, 수레 밑에서 곧은 줄 하나
    pv = bpy.data.objects.new('trade:drop', None); M.link(pv); pv.location = P(xd, ysc, 2.29); M.OBJ['drop'] = pv
    c = M.box('trade:cont-drop', -0.00128, 0.00128, -0.00100, 0.00100, 0.00004, 0.00090, [view_mat('drop', PORT, 0.22)],
              bevel=0.0, seg=1, origin=(0, 0, 0))
    c.parent = pv; outside(c)
    sp_ = M.box('trade:spreader', -0.00136, 0.00136, -0.00090, 0.00090, 0.00090, 0.00108, [view_mat('spreader', '#E0B95C', 0.28)],
                bevel=0.0, seg=1, origin=(0, 0, 0))
    sp_.parent = pv; outside(sp_)
    top_z = 2.12 + 0.92 + hb
    cab = M.box('trade:cable', -0.00012, 0.00012, -0.00012, 0.00012, -0.0100, 0.0, [view_mat('cable', '#46505B', 0.25)],
                bevel=0.0, seg=1, origin=(0.0, 0.0, 0.0))
    cab.location = P(xd, ysc, top_z); outside(cab)
    M.OBJ['cable'] = (cab, top_z - (2.29 + 0.108))     # 끝 길이(cm): 수레 밑에서 내려앉은 매다는 틀 윗면까지


def export_box(R, nm, x0, x1, y0, y1, z0, z1):
    """닫힌 수출 상자: 판지 몸에 항구색 테이프 한 줄(윗면 가운데 이음매를 따라가 양 끝면으로 조금 내려온다). 글자 · 라벨 없음."""
    kraft = M.clay('kraft', KRAFT, rough=0.86, sss=0.05, bump=0.0)
    tape = M.clay('tape-port', PORT, rough=0.45, sss=0.0, bump=0.0, spec=0.35)
    R.box(nm, x0, x1, y0, y1, z0, z1, [kraft], bevel=0.25)
    yc = (y0 + y1) / 2; tw = 0.17
    R.box(nm + '-tape', x0 - 0.006, x1 + 0.006, yc - tw / 2, yc + tw / 2, z1 - 0.004, z1 + 0.010, [tape], bevel=0.0)
    R.box(nm + '-tapeL', x0 - 0.010, x0 + 0.004, yc - tw / 2, yc + tw / 2, z1 - 0.26, z1 + 0.002, [tape], bevel=0.0)
    R.box(nm + '-tapeR', x1 - 0.004, x1 + 0.010, yc - tw / 2, yc + tw / 2, z1 - 0.26, z1 + 0.002, [tape], bevel=0.0)


def cabinet_goods(R):
    """낮은 장 위: 왼쪽 끝에 닫힌 수출 상자 하나, 가운데에서 오른쪽으로 화장품 견본 셋(뚜껑이 금빛인 흰 세럼 병, 흰 펌프를 단 분홍 병,
    금빛 뚜껑의 민트 크림 단지)을 사이를 두고 한 줄로(이 일터는 화장품 수출 회사의 해외영업팀이다).
    12-06 다섯째 맹검 「장 위 소품이 뭉개져 보인다」 뒤: 병 셋과 단지 둘을 병 둘과 단지 하나로 줄이고 1.3배쯤 키웠다. 몸과 뚜껑의
    윗면 · 아랫면 모서리는 곧게 꺾이고(사이 각 90도) 0.1mm 모깎기에 빛이 맺혀 모서리가 또렷하다."""
    top = 1.90
    export_box(R, 'box-cab', -5.48, -4.40, 3.18, 3.98, top, top + 0.66)
    def gloss(nm, hx): return M.plain(nm, hx, rough=0.18, spec=0.55, coat=0.5)
    frost, blush, mint = gloss('cos-frost', '#F2EEE8'), gloss('cos-blush', '#E9C3BA'), gloss('cos-mint', '#CFE2D6')
    gold = M.plain('cos-gold', '#CFA960', rough=0.3, metal=1.0); capw = M.clay('cos-capw', '#F7F5F1', rough=0.35, sss=0.1, bump=0.0)
    cm = 0.01; edge = M.P_('cosBevel', 0.0001)
    items = [   # (이름, x, y, 몸 단면[(반지름, 높이) cm], 몸 재질, 뚜껑 단면[(반지름, 높이)], 뚜껑 재질)
        ('serum', -3.78, 3.52, [(0.17, 0.0), (0.17, 0.62), (0.085, 0.70)], frost, [(0.10, 0.69), (0.10, 0.93)], gold),
        ('pump', -3.06, 3.50, [(0.20, 0.0), (0.20, 0.54), (0.09, 0.62)], blush, [(0.075, 0.61), (0.075, 0.71)], capw),
        ('jar', -2.22, 3.50, [(0.27, 0.0), (0.27, 0.20)], mint, [(0.285, 0.19), (0.285, 0.32)], gold)]
    for nm, x, y, body, bm, cap, cmat in items:
        prof = [(0, 0)] + [(r * cm, z * cm) for r, z in body] + [(0, body[-1][1] * cm)]
        R.add(M.lathe(f'trade:cos-{nm}', prof, [bm], loc=R.P(x, y, top), seg=48, bevel=edge))
        (r0, z0), (r1, z1) = cap
        R.add(M.lathe(f'trade:cos-{nm}-cap', [(0, z0 * cm), (r0 * cm, z0 * cm), (r1 * cm, z1 * cm), (0, z1 * cm)],
                      [cmat], loc=R.P(x, y, top), seg=48, bevel=edge))
    # 펌프 머리: 목(가는 기둥) 위에 앞(-y)으로 짧게 나온 각진 누름 머리
    px_, py_ = -3.06, 3.50
    R.add(M.lathe('trade:cos-pump-stem', [(0, 0.71 * cm), (0.03 * cm, 0.71 * cm), (0.03 * cm, 0.80 * cm), (0, 0.80 * cm)], [capw],
                  loc=R.P(px_, py_, top), seg=24))
    R.box('cos-pump-head', px_ - 0.055, px_ + 0.055, py_ - 0.24, py_ + 0.06, top + 0.80, top + 0.88, [capw], bevel=0.08, seg=2)


def pallet(R):
    """낮은 장과 책상 사이의 낮은 팔레트(속이 찬 받침에 윗판 넷, 앞에서 구멍이 보이지 않는다)와 그 위에 단정하게 쌓은 수출 상자 둘."""
    pine = M.clay('pallet', '#D8BB8C', rough=0.82, sss=0.05, bump=0.0)
    px0, px1, py0, py1 = -0.92, 0.36, 2.95, 4.05
    R.box('pallet-base', px0 + 0.05, px1 - 0.05, py0 + 0.05, py1 - 0.05, 0.0, 0.09, [pine], bevel=0.15)
    n, gap = 4, 0.05; w = (py1 - py0 - gap * (n - 1)) / n
    for i in range(n):
        a = py0 + i * (w + gap)
        R.box(f'pallet-board{i}', px0, px1, a, a + w, 0.09, 0.15, [pine], bevel=0.12)
    export_box(R, 'box-p0', px0 + 0.06, px1 - 0.06, py0 + 0.07, py1 - 0.07, 0.15, 0.79)
    export_box(R, 'box-p1', px0 + 0.16, px1 - 0.16, py0 + 0.15, py1 - 0.15, 0.79, 1.31)


def office_chair(R, x, y, yaw):
    """사무 의자(12-05 넷째 맹검 「바퀴 · 팔걸이 없는 흡착판 기둥 의자가 책상 오른쪽 다리에 걸려 앉을 수 없는 위치」 뒤):
    바퀴 달린 다섯 갈래 받침, 가스 기둥, 좌판, 팔걸이 둘, 조금 뒤로 기운 등받이. 책상 무릎 자리 가운데 앞에 조금 빼 두고
    보는 쪽으로 yaw도 돌렸다. 의자 좌표는 앉는 사람이 책상(+y)을 보는 방향이고 등받이가 -y 쪽이다.
    등받이 위 끝(2.84cm)은 카메라에서 키보드와 모니터를 가리지 않는 높이다."""
    fab = M.clay('chair-fabric', '#3E5266', rough=0.72, sss=0.05, bump=0.0, spec=0.25)
    blk = M.plain('chair-black', '#2C2E33', rough=0.45, spec=0.4)
    chrome = M.plain('chair-chrome', '#C4C8CE', rough=0.22, metal=0.85, spec=0.5)
    ch = bpy.data.objects.new('trade:chair', None); M.link(ch); ch.location = R.P(x, y, 0.0); ch.rotation_euler = (0, 0, math.radians(yaw))

    def part(o):
        o.parent = ch; R.objs.append(o); return o
    part(M.lathe('trade:chair-hub', [(0, 0.0019), (0.0016, 0.0019), (0.0016, 0.0033), (0.0011, 0.0036), (0, 0.0036)], [blk], seg=32))
    for k in range(5):
        a = math.radians(90 + 72 * k); ca, sa = math.cos(a), math.sin(a)
        pts = [(0.0010, -0.00075), (0.0088, -0.00045), (0.0088, 0.00045), (0.0010, 0.00075)]
        part(prism(f'trade:chair-leg{k}', [(px * ca - py * sa, px * sa + py * ca) for px, py in pts], 0.0022, 0.0030, [blk], loc=(0, 0, 0),
                   bevel=0.00015, seg=2))
        r = 0.0084
        part(M.box(f'trade:chair-stem{k}', r * ca - 0.00025, r * ca + 0.00025, r * sa - 0.00025, r * sa + 0.00025, 0.0014, 0.0023, [blk],
                   bevel=0.0, seg=1))
        wh = M.lathe(f'trade:chair-caster{k}', [(0, -0.00035), (0.00078, -0.00035), (0.00085, -0.00028), (0.00085, 0.00028), (0.00078, 0.00035),
                                                (0, 0.00035)], [blk], loc=(r * ca, r * sa, 0.00085), seg=24)
        wh.rotation_euler = (math.radians(90), 0.0, a); part(wh)
    part(M.lathe('trade:chair-sleeve', [(0, 0.0034), (0.00085, 0.0034), (0.00085, 0.0075), (0.0006, 0.0077), (0, 0.0077)], [blk], seg=24))
    part(M.lathe('trade:chair-piston', [(0, 0.0075), (0.00055, 0.0075), (0.00055, 0.0116), (0, 0.0116)], [chrome], seg=24))
    part(M.box('trade:chair-mech', -0.0026, 0.0026, -0.0024, 0.0028, 0.0114, 0.0126, [blk], bevel=0.0002, seg=2))
    part(M.box('trade:chair-seat', -0.0080, 0.0080, -0.0072, 0.0078, 0.0126, 0.0150, [fab], bevel=0.0010, seg=4))
    part(M.box('trade:chair-spine', -0.0008, 0.0008, -0.0094, -0.0020, 0.0116, 0.0126, [blk], bevel=0.0002, seg=2))
    part(M.box('trade:chair-spine2', -0.0008, 0.0008, -0.0094, -0.0082, 0.0116, 0.0186, [blk], bevel=0.0002, seg=2))
    bk = part(M.rrect('trade:chair-back', 0.0150, 0.0122, 0.0035, 0.0016, [fab], bevel=0.0004))
    bk.location = (0.0, -0.0080, 0.0223); bk.rotation_euler = (math.radians(8.0), 0.0, 0.0)
    for s, nm in ((-1, 'L'), (1, 'R')):
        part(M.box(f'trade:chair-bracket{nm}', min(s * 0.0026, s * 0.0084), max(s * 0.0026, s * 0.0084), -0.0004, 0.0010, 0.0118, 0.0126, [blk],
                   bevel=0.0001, seg=2))
        part(M.box(f'trade:chair-armpost{nm}', s * 0.0084 - 0.0005, s * 0.0084 + 0.0005, -0.0005, 0.0011, 0.0118, 0.0188, [blk],
                   bevel=0.0002, seg=2))
        part(M.box(f'trade:chair-armpad{nm}', s * 0.0084 - 0.0009, s * 0.0084 + 0.0009, -0.0032, 0.0048, 0.0186, 0.0195, [blk],
                   bevel=0.0003, seg=3))


def furnish_trade(R):
    oak = M.wood('oak_trade', '#D4B088', '#DEBF98', '#B08A62', axis='X', grain=0.0008, var=0.15)
    # 낮은 장(왼쪽 뒤)과 그 위 뒷벽의 넓은 창, 창밖 항구
    R.box('side-plinth', -5.55, -1.25, 3.10, 4.12, 0.0, 0.18, [M.clay('plinth', '#A88560', bump=0.0)], bevel=0.2)
    R.box('side-body', -5.60, -1.20, 3.05, 4.15, 0.18, 1.72, [oak], bevel=0.4)
    R.box('side-top', -5.70, -1.10, 2.98, 4.17, 1.72, 1.90, [oak], bevel=0.5)
    R.box('side-gap', -3.42, -3.38, 3.02, 3.06, 0.32, 1.62, [M.clay('groove', '#A88560', bump=0.0)], bevel=0.0)
    for nm, xx in (('hL', -3.85), ('hR', -2.95)):
        R.box(f'side-{nm}', xx - 0.03, xx + 0.03, 2.98, 3.05, 0.95, 1.35, [M.plain('bar', '#C9C3B6', rough=0.3, metal=1.0)], bevel=0.02, seg=2)
    trade_window(R)
    port_view(R)
    cabinet_goods(R)
    pallet(R)
    # 책상(오른쪽 뒤, 벽을 보고 앉는 자리)과 앞을 보는 모니터
    R.box('desk-top', 0.55, 4.55, 1.50, 4.12, 2.25, 2.50, [oak], bevel=0.5)
    R.box('desk-legL', 0.65, 0.88, 1.62, 4.02, 0.0, 2.25, [oak], bevel=0.3)
    R.box('desk-legR', 4.22, 4.45, 1.62, 4.02, 0.0, 2.25, [oak], bevel=0.3)
    R.box('desk-back', 0.88, 4.22, 3.80, 4.02, 0.9, 2.25, [oak], bevel=0.2)
    dark = M.clay('monitor', '#2E2F34', rough=0.45, sss=0.0, bump=0.0, spec=0.4)
    mx_ = 2.55
    R.box('mon-foot', mx_ - 0.55, mx_ + 0.55, 2.95, 3.55, 2.50, 2.57, [dark], bevel=0.2)
    R.box('mon-neck', mx_ - 0.09, mx_ + 0.09, 3.28, 3.40, 2.57, 3.10, [dark], bevel=0.05)
    R.box('mon-body', mx_ - 1.42, mx_ + 1.42, 3.06, 3.20, 2.98, 4.80, [dark], bevel=0.3)
    sm, (sw, sh) = screen_mat()
    scr = M.quad('trade:screen', sw, sh, [sm], loc=R.P(mx_, 3.05, 3.89), plane='XZ'); R.add(scr)
    M.OBJ['screen_mat'] = sm
    # 키보드와 마우스: 옅은 회색 몸에 한 단 짙은 회색 자판 면(잔 자판 무늬는 두지 않는다)
    kbd = M.clay('kbd', '#CBCFD5', rough=0.5, sss=0.0, bump=0.0, spec=0.35)
    R.box('keyboard', mx_ - 0.80, mx_ + 0.80, 1.92, 2.42, 2.50, 2.60, [kbd], bevel=0.15)
    R.box('keyfield', mx_ - 0.72, mx_ + 0.72, 1.99, 2.35, 2.60, 2.615, [M.clay('kbd-keys', '#A9AFB8', rough=0.55, sss=0.0, bump=0.0, spec=0.3)], bevel=0.0)
    R.box('mouse', mx_ + 0.98, mx_ + 1.20, 1.98, 2.34, 2.50, 2.60, [kbd], bevel=0.45, seg=4)
    office_chair(R, mx_, M.P_('chairY', 1.05), M.P_('chairYaw', 15.0))
    # 서류함(오른쪽 구석): 흰 몸에 청록 서랍 셋, 서랍마다 같은 크기 · 같은 자리(가로 가운데, 서랍 높이 가운데)의 가는 금속 막대 손잡이.
    # 12-06 다섯째 맹검 「초록 서랍장 손잡이의 두께와 크기가 제각각」 뒤: 굵은 점토 막대(단면 0.9mm)와 흰 이름표 틀을 빼고, 지름 0.6mm
    # 둥근 막대를 짧은 기둥 둘로 서랍 앞판에서 1mm 띄웠다. 거칠기 0.32의 무광 은빛이라 세 손잡이의 반사가 고르다
    R.box('cab-body', 4.80, 6.12, 2.80, 4.14, 0.0, 2.80, [M.clay('cab', '#F1EEE7', bump=0.0)], bevel=0.4)
    steel = M.plain('cab-pull', '#C9CDD2', rough=M.P_('pullRough', 0.32), metal=1.0, spec=0.5)
    pr, pl, pd = 0.030, 0.56, 0.10           # 막대 반지름, 길이, 앞판에서 띄운 거리(cm)
    for i in range(3):
        z0 = 0.18 + 0.86 * i; zc = z0 + 0.39; xc = 5.46; yf = 2.74
        R.box(f'cab-dr{i}', 4.90, 6.02, 2.74, 2.82, z0, z0 + 0.78, [M.clay('cab-front', TEAL, bump=0.0)], bevel=0.12)
        bar = M.lathe(f'trade:cab-pull{i}', [(0, 0), (pr * 0.01, 0), (pr * 0.01, pl * 0.01), (0, pl * 0.01)], [steel],
                      loc=R.P(xc - pl / 2, yf - pd, zc), seg=24, bevel=0.00004)
        bar.rotation_euler = (0.0, math.radians(90.0), 0.0); R.add(bar)
        for s in (-1, 1):
            post = M.lathe(f'trade:cab-post{i}{"LR"[s > 0]}', [(0, 0), (0.022 * 0.01, 0), (0.022 * 0.01, (pd + 0.01) * 0.01), (0, (pd + 0.01) * 0.01)],
                           [steel], loc=R.P(xc + s * (pl / 2 - 0.07), yf - pd, zc), seg=16)
            post.rotation_euler = (math.radians(-90.0), 0.0, 0.0); R.add(post)
    # 서류함 위 화분
    pot = M.clay('pot', '#EFEBE3', sss=0.2)
    px, py = 5.46, 3.48
    R.add(M.lathe('trade:pot', [(0, 0), (0.0036, 0), (0.0044, 0.0078), (0.0040, 0.0078), (0.0038, 0.0070), (0, 0.0070)],
                  [pot, M.clay('soil', '#5B4636', rough=0.9, sss=0.0)], loc=R.P(px, py, 2.80),
                  face=lambda p: 1 if (p.normal.z > 0.9 and 0.0065 < p.center.z < 0.0076) else 0))
    leaf = M.clay('leaf', '#5D8F4F', rough=0.55, sss=0.25, bump=0.0)
    for i, (az, tilt, ln) in enumerate([(20, 26, 1.9), (85, 34, 1.7), (150, 22, 2.1), (215, 36, 1.6), (280, 28, 1.9), (330, 14, 2.2)]):
        R.add(M.leaf_obj(f'trade:leaf{i}', R.P(px, py, 3.45), math.radians(az + 180), math.radians(tilt), ln * 0.01, leaf))
    M.tiles(R, DOTS['trade-office'])


def anim_trade(R, on=True):
    sm = M.OBJ['screen_mat']
    keyv(sm, 'screen_on', [(5, 0.0), (13, 1.0)])
    keyv(sm, 'route_p', [(13, -0.05), (38, 1.02)])
    # 창밖 크레인이 컨테이너 하나를 배 윗줄 빈칸에 내려놓는다: 10프레임에 수레 바로 밑에서 출발해 34프레임(1.13초, thud)에 닿고 멈춘다
    pv = M.OBJ['drop']; end = pv.location.copy(); lift = M.P_('dropLift', 0.0055 + M.P_('craneRaise', 0.20) * 0.01); t = ACT['trade-office'][0]
    M.key(pv, 'location', [(10, end + Vector((0, 0, lift))), (t, end)])
    M.key(pv, 'rotation_euler', [(10, Vector((0, 0, math.radians(4.0)))), (t, Vector((0, 0, 0)))])
    # 줄 길이(cm) = 수레 밑에서 매다는 틀 윗면까지. 컨테이너와 같은 두 열쇠 · 같은 손잡이라 줄 끝이 틀에 붙어 따라간다
    cab, L_end = M.OBJ['cable']
    M.key(cab, 'scale', [(10, Vector((1, 1, L_end - lift * 100))), (t, Vector((1, 1, L_end)))])


# ───────────── 호텔 프런트: 로비 살림, 탁상등 · 종 · 열쇠 카드 ─────────────
def lobby_hotel(R):
    """로비 살림: 오른쪽 앞 빈 바닥에 데스크와 카메라 쪽으로 돌려 놓은 2인 소파, 데스크 앞 왼쪽에 체크인을 기다리는 손님 여행 가방.
    둥근 상자만 쓰고 고리 · 구멍이 없다.
    12-05 넷째 맹검(「소파 앞을 가로막은 장난감 크기의 탁자」, 「옆벽을 보고 선 캐리어」) 뒤: 소파 앞 낮은 탁자와 책을 뺐다.
    가방은 앞면이 카메라 쪽으로 3/4쯤 보이게 30도 돌려 데스크 앞 왼쪽에 세웠다(손잡이는 접힌 채).
    12-06 다섯째 맹검(「소파가 오른쪽 사선 벽에 끼어 보이고 그 뒤 협탁이 틈에 갇혀 보인다」) 뒤: 사이드 테이블과 꽃병을 빼고,
    소파를 오른쪽 벽에서 떼어 오른쪽 앞 빈 바닥으로 옮겨 hSofaYaw만큼 돌렸다(앉는 쪽이 데스크와 카메라 쪽, 왼쪽 앞을 본다).
    소파 원점은 바닥 위 소파 가운데이고, 소파 좌표 -x가 앉는 쪽, +x가 등받이, ±y가 두 팔걸이다."""
    leather = M.clay('sofa', '#C68A5C', rough=0.55, sss=0.10, bump=0.0, spec=0.35)
    cushion = M.clay('sofa-cushion', '#D39B6E', rough=0.6, sss=0.12, bump=0.0, spec=0.30)
    plinth = M.clay('sofa-plinth', '#6E5341', rough=0.5, sss=0.0, bump=0.0)
    so = bpy.data.objects.new('hotel:sofa', None); M.link(so)
    # 자리는 무대.py --dry로 재어 골랐다(12-06): 오른쪽 벽과 0.51cm, 바닥 앞 끝과 0.42cm, 데스크 몸통과 0.53cm 떨어지고,
    # 화면에서 데스크와 겹치지 않는다(22도. 25도부터 소파 뒤 모서리가 데스크 오른쪽 아래 귀퉁이에 걸린다)
    so.location = R.P(M.P_('hSofaX', 4.42), M.P_('hSofaY', -2.98), 0.0); so.rotation_euler = (0, 0, math.radians(M.P_('hSofaYaw', 22.0)))

    def sbox(nm, x0, x1, y0, y1, z0, z1, mats, bevel_mm, seg=4):   # 소파 좌표 cm, 모깎기 mm
        o = M.box(f'hotel:sofa-{nm}', x0 * 0.01, x1 * 0.01, y0 * 0.01, y1 * 0.01, z0 * 0.01, z1 * 0.01, mats, bevel=bevel_mm * 0.001, seg=seg, parent=so)
        R.objs.append(o); return o
    xb, xf = 0.80, -0.80                       # 등받이 쪽, 앉는 쪽 앞 끝(소파 깊이 1.6cm)
    y0_, y1_ = -1.40, 1.40                     # 두 팔걸이 바깥(소파 길이 2.8cm)
    sbox('plinth', xf + 0.12, xb - 0.05, y0_ + 0.12, y1_ - 0.12, 0.0, 0.16, [plinth], 0.3, 3)
    sbox('body', xf, xb, y0_, y1_, 0.16, 0.80, [leather], 1.6)
    sbox('back', xb - 0.48, xb, y0_, y1_, 0.70, 2.05, [leather], 2.0)
    for nm, a0, a1 in (('armF', y0_, y0_ + 0.42), ('armB', y1_ - 0.42, y1_)):
        sbox(nm, xf, xb, a0, a1, 0.70, 1.52, [leather], 1.8)
    for nm, a0, a1 in (('seatF', y0_ + 0.44, -0.02), ('seatB', 0.02, y1_ - 0.44)):
        sbox(nm, xf + 0.04, xb - 0.46, a0, a1, 0.80, 1.16, [cushion], 1.6)
        sbox(nm + '-back', xb - 0.88, xb - 0.46, a0, a1, 1.12, 1.98, [cushion], 1.8)
    M.OBJ['sofa'] = so
    # 여행 가방: 겨자색 단단한 가방(끌 손잡이는 접어 넣었다). 원점은 바닥 위 가방 가운데, 가방 좌표 -y가 앞면(세로 골 둘)이다
    shell_ = M.clay('suitcase', '#E2B14E', rough=0.42, sss=0.05, bump=0.0, spec=0.45)
    dark = M.clay('suitcase-dark', '#3A3430', rough=0.4, sss=0.0, bump=0.0, spec=0.4)
    case = bpy.data.objects.new('hotel:case', None); M.link(case)
    case.location = R.P(M.P_('hCaseX', -3.45), M.P_('hCaseY', -2.35), 0.0); case.rotation_euler = (0, 0, math.radians(M.P_('hCaseYaw', 30.0)))

    def cpart(o):
        o.parent = case; R.objs.append(o); return o
    W2, D2 = 0.00525, 0.00275
    cpart(M.box('hotel:case-body', -W2, W2, -D2, D2, 0.0022, 0.0190, [shell_], bevel=0.0014, seg=4))
    for i, xx in enumerate((-0.0022, 0.0022)):
        cpart(M.box(f'hotel:case-rib{i}', xx - 0.0005, xx + 0.0005, -D2 - 0.0003, -D2 + 0.0002, 0.0044, 0.0168, [shell_], bevel=0.0003))
    cpart(M.box('hotel:case-grip', -0.0022, 0.0022, -0.0008, 0.0008, 0.0186, 0.0199, [dark], bevel=0.00055, seg=4))   # 위의 접힌 손잡이
    # 바퀴 둘: 앞쪽 아래 두 모서리, 축이 앞뒤라 둥근 면이 앞을 본다. 속이 찬 원판(가운데 구멍 · 테 무늬 없음)
    for i, xw in enumerate((-W2 + 0.0020, W2 - 0.0020)):
        wh = M.lathe(f'hotel:case-wheel{i}', [(0, -0.0005), (0.0010, -0.0005), (0.0012, -0.0003), (0.0012, 0.0003), (0.0010, 0.0005), (0, 0.0005)],
                     [dark], loc=(xw, -D2 + 0.0008, 0.0012), seg=32)
        wh.rotation_euler = (math.radians(90), 0.0, 0.0); cpart(wh)


def bell_hotel(R):
    """호출 종(12-05 넷째 맹검 「뭉개진 호출 종」 뒤 다시 지었다): 반들반들한 놋쇠 돔(아래 가장자리 테가 분명하다), 위의 작은
    누름 꼭지, 모서리를 깎은 어두운 받침. 크기는 데스크 깊이(2.25cm)에 견준 실제 종 비율(돔 지름 0.36cm, 지름 9cm 종이
    깊이 56cm 데스크에 놓인 비율)이고, 거칠기를 0.10으로 낮춰 반사가 또렷하다. 손님 쪽 앞 가장자리 가까이에 둔다."""
    drop(R, ['hotel:bell-base', 'hotel:bell', 'hotel:bell-knob'])
    at = R.P(M.P_('hBellX', 2.15), M.P_('hBellY', -1.15), 2.80)
    brass = M.plain('bell-brass', '#DDB65E', rough=M.P_('bellRough', 0.10), metal=1.0)
    base_m = M.plain('bell-base2', '#2A2A2F', rough=0.30, spec=0.5)
    zb = 0.00050
    R.add(M.lathe('hotel:bell-base', [(0, 0), (0.00205, 0), (0.00205, 0.00028), (0.00180, zb), (0, zb)], [base_m], loc=at, seg=64))
    rim, rr, hd = 0.00180, 0.00172, 0.00122
    dome = [(0, zb), (rim - 0.00004, zb), (rim, zb + 0.00004), (rim, zb + 0.00030), (rr, zb + 0.00036)]
    dome += [(rr * math.cos(math.radians(a)), zb + 0.00036 + hd * math.sin(math.radians(a))) for a in range(8, 90, 8)] + [(0, zb + 0.00036 + hd)]
    R.add(M.lathe('hotel:bell', dome, [brass], loc=at, seg=64))
    top = zb + 0.00036 + hd
    knob = [(0, top - 0.0001), (0.00012, top - 0.0001), (0.00012, top + 0.00030), (0.00031, top + 0.00032), (0.00033, top + 0.00040),
            (0.00030, top + 0.00050), (0.00018, top + 0.00055), (0, top + 0.00057)]
    R.add(M.lathe('hotel:bell-knob', knob, [brass], loc=at, seg=48))


def monitor_hotel(R):
    """얇은 모니터(12-05 셋째 맹검 「뭉툭한 모니터」): 두께 0.35mm 판(앞면 짙은 테 0.4mm와 유리, 뒷면 은빛), 가는 목, 얇은 둥근 받침.
    미니어처.py furnish_hotel의 두꺼운 모니터를 지우고 같은 자리 · 같은 방향(직원 쪽을 보고 뒷면이 우리 쪽)에 다시 놓는다."""
    drop(R, ['hotel:mon-foot', 'hotel:mon-neck', 'hotel:mon-screen', 'hotel:mon-glass', 'hotel:monitor'])
    silver = M.plain('mon-silver', '#C9CCD1', rough=0.35, metal=0.6, spec=0.5)
    bezel = M.plain('mon-bezel', '#1C1D21', rough=0.4)
    glass = M.plain('mon-glass2', '#10141C', rough=0.12, spec=0.6)
    mon = bpy.data.objects.new('hotel:monitor2', None); M.link(mon)
    mon.location = R.P(-2.30, -0.10, 2.80); mon.rotation_euler = (0, 0, math.radians(200))
    def part(o):
        o.parent = mon; R.objs.append(o); return o
    W_, H_, z0 = 0.0170, 0.0102, 0.0050
    part(M.lathe('hotel:mon2-foot', [(0, 0), (0.0030, 0), (0.0030, 0.0002), (0.0027, 0.0003), (0, 0.0003)], [silver]))
    part(M.box('hotel:mon2-neck', -0.0005, 0.0005, 0.00017, 0.00055, 0.0002, z0 + H_ * 0.55, [silver], bevel=0.0001, seg=2))
    part(M.box('hotel:mon2-panel', -W_ / 2, W_ / 2, -0.00018, 0.00017, z0, z0 + H_, [silver, bezel], bevel=0.00012, seg=2,
               face=lambda n: 1 if n.y < -0.9 else 0))
    part(M.box('hotel:mon2-glass', -W_ / 2 + 0.0004, W_ / 2 - 0.0004, -0.00022, -0.00017, z0 + 0.0004, z0 + H_ - 0.0004, [glass], bevel=0.0))


def extras_hotel(R):
    lobby_hotel(R)
    monitor_hotel(R)
    bell_hotel(R)
    brass = M.plain('brass', '#D7B36C', rough=0.28, metal=1.0)
    lx, ly, lz = -3.55, 0.05, 2.80
    # 가는 놋쇠 등(12-05 셋째 맹검 「뭉툭한 스탠드」): 얇은 놋쇠 받침, 지름 0.5mm 기둥, 위아래가 막힌 낮은 원뿔 천 갓(고리 · 구멍 없음).
    # 켜지면 갓이 따뜻하게 빛나고 갓 바로 밑의 작은 빛이 데스크를 비춘다
    R.add(M.lathe('hotel:lamp-base', [(0, 0), (0.0026, 0), (0.0026, 0.0003), (0.0022, 0.0006), (0, 0.0006)], [brass], loc=R.P(lx, ly, lz)))
    R.add(M.lathe('hotel:lamp-stem', [(0, 0.0005), (0.00025, 0.0005), (0.00025, 0.0098), (0, 0.0098)], [brass], loc=R.P(lx, ly, lz), seg=16))
    shade = M.glow_mat('lamp-shade', '#EFE6D6', '#FFD7A0', M.P_('lampGlow', 3.2))
    shade.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.85     # 천(유리의 윤기 없이)
    cone = [(0, 0.0090), (0.0040, 0.0090), (0.0029, 0.0134), (0, 0.0134)]
    sh = M.lathe('hotel:lamp-shade', cone, [shade], loc=R.P(lx, ly, lz), bevel=0.0002); sh['glow'] = 0.0; R.add(sh); M.OBJ['lamp_shade'] = sh
    L = bpy.data.lights.new('hotel:lamp', 'POINT'); L.shadow_soft_size = 0.0025; L.energy = 0.0; L.color = lin('#FFD39A')
    lo = bpy.data.objects.new('hotel:lamp', L); M.link(lo); lo.location = R.P(lx, ly, lz + 0.80); M.OBJ['lamp_light'] = lo
    # 열쇠 카드: 라피스 플라스틱 카드에 흰 가는 띠 하나. 직원 쪽에서 손님 쪽으로 밀려 나온다
    root = bpy.data.objects.new('hotel:card-root', None); M.link(root); root.location = R.P(0.55, 0.15, 2.80)
    for nm, a0, a1, b0, b1, c0, c1, mt in (('card', -0.0048, 0.0048, -0.0031, 0.0031, 0.0, 0.00035, M.plain('keycard', '#3D6BC9', rough=0.32, spec=0.5, coat=0.4)),
                                          ('card-band', 0.0028, 0.0037, -0.0031, 0.0031, 0.00035, 0.00040, M.plain('keycard-band', '#F4F1EA', rough=0.4))):
        o = M.box(f'hotel:{nm}', a0, a1, b0, b1, c0, c1, [mt], bevel=0.00012 if nm == 'card' else 0.0, seg=2); o.parent = root; R.objs.append(o)
    root.rotation_euler = (0, 0, math.radians(-8.0)); M.OBJ['card'] = root


def anim_hotel(R):
    sh, lo = M.OBJ['lamp_shade'], M.OBJ['lamp_light']
    M.key(sh, '["glow"]', [(6, 0.0), (14, 1.0)])
    M.key(lo.data, 'energy', [(6, 0.0), (14, M.P_('lampEnergy', 0.0035))])
    # 종 누르기: 꼭지가 0.35mm 들어갔다 돌아온다(실제 종 비율로 작아져 누름 폭도 줄였다)
    knob = bpy.data.objects['hotel:bell-knob']; t = ACT['hotel-front'][0]; dz = M.P_('bellPress', 0.00035)
    M.key(knob, 'location', [(t - 4, knob.location.copy()), (t, knob.location + Vector((0, 0, -dz))), (t + 5, knob.location.copy())])
    cr = M.OBJ['card']; p0 = cr.location.copy()
    M.key(cr, 'location', [(t + 2, p0), (t + 20, p0 + Vector((0.0, -0.0125, 0.0)))])
    M.key(cr, 'rotation_euler', [(t + 2, Vector((0, 0, math.radians(-8.0)))), (t + 20, Vector((0, 0, math.radians(-2.0))))])


# ───────────── 요양보호사: 창 빛 · 커튼 · 찻잔 김 ─────────────
def window_strength_socket():
    for nd in M.MATS['window'].node_tree.nodes:
        if nd.type == 'MATH' and nd.operation == 'MULTIPLY': return nd.inputs[1]


def steam_mat(name):
    m, nt, b, out = M.new_mat(name); N = nt.nodes; L = nt.links
    N.remove(b)
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['UV'], sp.inputs[0])
    def mth(op, a, bb=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: L.new(v, n.inputs[k_])
        return n.outputs[0]
    u, v = sp.outputs['X'], sp.outputs['Y']
    across = mth('EXPONENT', mth('MULTIPLY', mth('POWER', mth('DIVIDE', mth('SUBTRACT', u, 0.5), 0.22), 2.0), -1.0), 0.0)
    env = mth('MULTIPLY', M.smooth(N, L, v, 0.0, 0.14, 0.0, 1.0), M.smooth(N, L, v, 0.45, 1.0, 1.0, 0.0))
    rv = node_val(m, 'steam_r', 0.0)
    reveal = M.smooth(N, L, mth('SUBTRACT', rv, v), -0.18, 0.0, 0.0, 1.0)
    a = mth('MULTIPLY', mth('MULTIPLY', across, env), mth('MULTIPLY', reveal, M.P_('steamAlpha', 0.42)))
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin('#FFFFFF'), 1); em.inputs['Strength'].default_value = M.P_('steamGlow', 1.0)
    tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader')
    L.new(a, mix.inputs['Fac']); L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs['Surface'])
    return m


def wisp(R, name, x, y, z, w, h, phase, amp, az):
    nz = 18; bm = bmesh.new(); rows = []
    for j in range(nz + 1):
        t = j / nz; xo = amp * math.sin(math.pi * 1.6 * t + phase) * t
        rows.append([bm.verts.new((xo - w / 2, 0.0, h * t)), bm.verts.new((xo + w / 2, 0.0, h * t))])
    for j in range(nz): bm.faces.new((rows[j][0], rows[j][1], rows[j + 1][1], rows[j + 1][0]))
    left = {r[0] for r in rows}
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.0 if lp.vert in left else 1.0, lp.vert.co.z / h)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = M.mesh_obj(name, me, [steam_mat(name + '-m')], loc=R.P(x, y, z), smooth=True, sharp=0)
    o.rotation_euler = (0, 0, math.radians(az)); o.visible_shadow = False; R.add(o)
    return o


def extras_care(R):
    az = M.P_('azim', -12.0)
    M.OBJ['steam'] = [wisp(R, 'care:steam0', 5.17, 3.20, 2.62, 0.0030, 0.0150, 0.0, 0.0011, az),
                      wisp(R, 'care:steam1', 5.34, 3.24, 2.60, 0.0026, 0.0122, 1.9, 0.0009, az)]


def anim_care(R):
    s = window_strength_socket(); M.key_node(s, [(6, M.P_('winIdle', 0.55)), (24, M.P_('winOn', 1.30))])
    for nm, dx in (('care:curL', +0.0050), ('care:curR', -0.0050)):
        o = bpy.data.objects[nm]; p1 = o.location.copy()
        M.key(o, 'location', [(10, p1 + Vector((dx, 0, 0))), (ACT['care-home'][0], p1)])
    for i, o in enumerate(M.OBJ['steam']):
        mat = o.data.materials[0]; f0 = 20 + 6 * i
        keyv(mat, 'steam_r', [(f0, 0.0), (f0 + 26, 1.2)])
        p = o.location.copy(); M.key(o, 'location', [(f0, p), (f0 + 26, p + Vector((0, 0, 0.0016)))])


def care_idle_window():
    s = window_strength_socket()
    if s is not None: s.default_value = M.P_('winIdle', 0.55)


# ───────────── 면세점 판매: 선반 불 · 포장지 ─────────────
def extras_duty(R):
    M.OBJ['shelf'] = []
    for i, zu in enumerate((5.40, 3.93, 2.58)):
        st = R.box(f'shelf-led{i}', -5.55, 0.55, 2.86, 2.98, zu - 0.05, zu, [M.strip_mat()], bevel=0.0, seg=1); st['glow'] = 0.0
        Lt = bpy.data.lights.new(f'duty:shelf{i}', 'AREA'); Lt.shape = 'RECTANGLE'; Lt.size = 0.060; Lt.size_y = 0.010; Lt.energy = 0.0
        Lt.color = lin('#FFE2B8'); lo = bpy.data.objects.new(f'duty:shelf{i}', Lt); M.link(lo); lo.location = R.P(-2.50, 3.25, zu - 0.08)
        lo.visible_camera = False; lo.visible_glossy = False
        M.OBJ['shelf'].append((st, lo))


def anim_duty(R):
    for i, (st, lo) in enumerate(M.OBJ['shelf']):
        f0 = 8 + 5 * i
        M.key(st, '["glow"]', [(f0, 0.0), (f0 + 5, 1.0)])
        M.key(lo.data, 'energy', [(f0, 0.0), (f0 + 5, M.P_('shelfEnergy', 0.0016))])
    t = ACT['duty-free'][0]
    for i in range(3):
        o = bpy.data.objects[f'duty:tissue-p{i}']; p = o.location.copy(); r = o.rotation_euler.copy()
        M.key(o, 'location', [(t - 9, p), (t, p + Vector((0, 0, 0.0030 + 0.0006 * (i == 2))))])
        M.key(o, 'rotation_euler', [(t - 9, r), (t, Vector((r.x + math.radians(3.0 * (i - 1)), r.y * 1.08, r.z)))])


EXTRAS = {'hotel-front': extras_hotel, 'care-home': extras_care, 'duty-free': extras_duty}
ANIMS = {'hotel-front': anim_hotel, 'care-home': anim_care, 'duty-free': anim_duty, 'trade-office': anim_trade}
