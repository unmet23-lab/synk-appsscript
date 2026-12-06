# -*- coding: utf-8 -*-
"""첫 화면 넷째 판(무대)에서 새로 짓는 방 살림과 일터마다의 움직임(2026-12-05). 무대.py가 불러 M(미니어처.py 모듈)을 넣어 준다.

- 해외영업과 무역 방(화장품 수출 회사의 해외영업팀): 낮은 장 위 뒷벽의 넓은 창과 그 너머 멀리 보이는 항구, 낮은 장 위의
  화장품 견본과 닫힌 수출 상자, 팔레트 위 수출 상자 둘, 앞을 보는 모니터(태평양 지도와 뱃길 한 호), 사무 의자, 서류함과 화분. 글자는 없다.
- 일터마다 「제 일을 하는 작은 움직임」 하나(호텔: 탁상등 · 종 · 열쇠 카드, 무역: 모니터 뱃길과 창밖 크레인의 컨테이너,
  요양보호사: 창 빛 · 커튼 · 찻잔 김, 면세점: 선반 불 · 포장지).
- 오늘 걸을 다섯 자리: 바닥의 꽉 찬 작은 빛 점(고리 · 구멍 없음). 쉬는 동안은 마루와 똑같아 보이지 않는다.
  (12-06 일곱째 굽기부터 빛 점은 짓지 않고 몽글이 다섯 자리를 걷는다. 아래 일곱째 굽기 말을 본다.)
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
12-06 여섯째 맹검(PC 4점, 휴대폰 4점, 무역 고름 3점 기각) 뒤 일곱째 굽기(유호님 「고친 뒤 닫기」. 여섯째 판 첫 화면에
「오호. 전보다 훨씬좋네」라 하셔서 카메라, 빛의 방향과 색, 재질, 색 배합, 받침과 방 상자는 그대로 두고 아래만 고쳤다):
- 바닥의 빛 점 다섯(「바닥 한가운데 정체불명의 원형 빛 점」)을 빼고, 몽글(PULSE 모델)이 일 뒤에 다섯 자리를 차례로 걸어 지나며
  자리마다 카메라 쪽 3/4으로 서서 얼굴을 보인다(walk_plan, anim_walk). 「사람 없는 방」도 이것으로 푼다.
- 옆벽 둘을 같은 꼴로(straight_walls): 「왼쪽 벽은 곧은데 오른쪽 벽만 비스듬히 깎인 방 껍데기」.
- 호텔: 소파를 실제 비례로 키워 곧게 선 오른쪽 벽에 나란히 붙였다(기내용 가방 키 55cm에 견줘 등받이 84cm, 길이는 가방 폭의
  세 배 남짓). 프런트 모니터 뒤(직원 쪽)에 키보드, 모니터 등에서 데스크로 내려와 뒤 끝을 넘어가는 선(desk_kit_hotel).
  가방은 몽글이 지나는 길에서 비켜 데스크 쪽으로 0.3cm 옮겼다.
- 무역: 책상을 앞으로 당기고, 앞 왼쪽에 러그와 작은 둥근 회의 탁자, 마주 보는 의자 둘. 팔레트 상자를 빼고,
  모니터는 27인치쯤의 실제 크기, 사무 의자는 1.12배, 장 위는 색 바인더 · 서류함 · 작은 화분, 창밖 크레인은 창틀 안에 통째로.
  모니터 지도는 지도.py가 더 또렷하게 다시 그린다.
- 요양보호사: 인형 크기이던 안락의자를 침대에 맞는 크기로 키웠다(armchair_care). 데스크 위 인쇄기는 기록 장면(s2)에서 기록을
  찍어 내는 그 인쇄기라 크기를 그대로 둔다. 면세점: 태블릿만 하던 카드 단말기를 0.65배로 줄였다(terminal_duty).
"""
import math, os
import bpy, bmesh
from mathutils import Vector

M = None          # 무대.py가 넣는다
MAT_DIR = None    # 지도 그림 폴더(<결과>/재료)

T = {'light': (3, 18), 'zoom': (4, 58)}
ACT = {   # 할 일 움직임이 닿는 프레임과 소리
    'hotel-front': (22, 'bell'), 'trade-office': (34, 'thud'), 'care-home': (32, 'page'), 'duty-free': (33, 'page')}


def lin(h): return M.lin(h)


# ───────────── 몽글 걸음(12-06 일곱째 굽기: 빛 점 다섯 대신) ─────────────
MONGLE_H0 = 1.8342    # GLB의 키(발이 원점. 블렌더로 가져오면 위가 +z, 몸 앞이 -y)
# 다섯 자리(하루 차례, 방 좌표 cm). 옛 빛 점 자리를 가구를 뚫지 않는 빈 마루로 옮겼다. 앞 끝(-5.0)과 가구에서 몽글 반지름(키의 0.495배)
# 넘게 떨어지고, 걷는 길이 대개 옆이나 카메라 쪽이라 자리에서 3/4으로 돌 때 큰 회전이 없다(무대.py --dry가 틈 · 가림 · 화소 키를 잰다)
WALK = {
    'hotel-front': [(-5.15, -1.00), (-4.45, -3.35), (-2.25, -3.80), (-0.10, -3.75), (1.90, -3.75)],
    # 무역 첫째 · 둘째 자리: 처음 굽기에서 첫째 자리(-0.30, 1.35, 낮은 장과 책상 다리 사이)는 앞쪽 회의 의자 등받이가 화면에서 몽글 아래
    # 몸 왼쪽을 가려(몸이 보이는 비율 0.90) 의자 뒤에 끼어 보였다. 그 자리는 책상 다리와 의자 사이라 옆으로 비킬 곳이 없어, 책상 앞
    # 사무 의자 왼쪽(일하는 자리)과 회의 의자 오른쪽 옆(바이어 자리)으로 옮겼다. 셋째부터는 그대로다
    'trade-office': [(0.55, -0.25), (-0.05, -2.10), (1.30, -2.35), (3.00, -2.95), (4.60, -3.05)],
    # 요양 다섯 자리: 처음 자리(-2.20, -0.35)에서 왼쪽 벽 쪽(-4.00, -1.55)으로 갔다가 오른쪽 앞으로 꺾여 돌아와, 둘째 자리를 떠날 때
    # 몸이 75도 돌았다. 책상 앞 왼쪽에서 곧장 앞으로 내려온 뒤 앞줄을 따라 오른쪽으로 가게 고쳐, 가장 큰 돌기가 다른 방과 같은
    # 66도 안이다(앞줄을 오른쪽으로 걷다 서서 3/4으로 도는 몫. --dry로 잰 값)
    'care-home': [(-3.50, -0.30), (-3.30, -2.00), (-2.10, -3.50), (-0.30, -3.85), (1.50, -3.85)],
    'duty-free': [(-1.30, 1.25), (-1.60, -0.75), (-0.35, -2.65), (1.50, -3.10), (3.30, -3.05)],
}
# 때(프레임, 30fps): 일이 닿은 뒤 tour프레임에 첫 장면이 켜지고(첫 자리에는 처음부터 서 있다), hold0프레임 뒤 떠난다.
# 다섯째 자리에 arrive5프레임에 닿도록 속도를 맞추고(speedMax cm/s를 넘으면 멈춘다), 닿은 뒤 tail프레임에 끝 모습에서 멈춘다.
# 걸음: 처음과 끝 ramp프레임은 smoothstep으로 오르내리고, 걸음 하나의 폭은 stride × 키, 걸음마다 좌우로 roll도, 위아래로 bob × 키만큼
# 흔들리고(걸음 가운데가 가장 높다) 앞으로 lean도 숙인다. 자리에서는 카메라를 정면으로 보는 방향에서 quarter도 돌린 3/4으로 선다.
# 도는 때: 닿기 turnIn[0]프레임 전(늦춰 걷는 동안)부터 닿은 뒤 turnIn[1]프레임까지 3/4으로, 떠나기 turnOut[0]프레임 전부터
# 떠난 뒤 turnOut[1]프레임까지 가는 쪽으로 smoothstep으로 돈다. 걸음 폭 0.95 × 키는 걸음이 초당 3번 남짓이 되게 고른 값이다.
WALK_T = {'tour': 2, 'hold0': 6, 'stop': 13, 'arrive5': 147, 'tail': 15, 'ramp': 5, 'legMin': 12, 'speedMax': 5.2,
          'stride': 0.95, 'roll': 3.5, 'bob': 0.022, 'lean': 2.0, 'quarter': 40.0, 'turnIn': (8, 4), 'turnOut': (4, 7)}


def mongle_glb():
    return os.path.join(M.REPO, 'experiences', 'synk-world-home', 'scene-assets', 'graphics-v4', 'mongle-v4.glb')


def mongle(R):
    """몽글 GLB(정적, 본 없음)를 가져와 걷기 묶음 둘(자리와 몸 방향 'mongle:walk' → 뒤뚱임 'mongle:sway') 밑에 키 mongleH(cm)로 줄여 단다.
    재질(펠트 시트와 윤기 sheen, 정점 색의 접촉 음영)은 GLB 그대로 둔다. 방 상자(R.objs)와 카메라 맞춤에는 넣지 않는다."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=mongle_glb())
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    if len(roots) != 1: raise SystemExit('몽글 GLB의 뿌리가 하나가 아니다: ' + ', '.join(o.name for o in roots))
    H = M.P_('mongleH', 1.60) * 0.01; k = H / MONGLE_H0
    wk = bpy.data.objects.new('mongle:walk', None); M.link(wk)
    sw = bpy.data.objects.new('mongle:sway', None); M.link(sw); sw.parent = wk
    root = roots[0]; root.parent = sw; root.location = (0, 0, 0); root.rotation_euler = (0, 0, 0); root.scale = (k, k, k)
    M.OBJ['mongle'] = {'walk': wk, 'sway': sw, 'root': root, 'meshes': [o for o in new if o.type == 'MESH'], 'H': H}
    wk.location = R.P(*WALK[R.job][0])
    return wk


def heading(p, q):
    """p에서 q로 걸을 때의 몸 방향(도). 방향 θ에서 몸 앞(물체 -y)은 (sin θ, -cos θ)를 본다."""
    return math.degrees(math.atan2(q[0] - p[0], -(q[1] - p[1])))


def wrap(a):
    return (a + 180.0) % 360.0 - 180.0


def cam_yaw(R, p):
    """방 좌표 p에 선 몽글이 카메라를 정면으로 보는 몸 방향(도)."""
    c = M.OBJ['cam'].matrix_world.translation; w = R.P(*p)
    return math.degrees(math.atan2(c.x - w.x, -(c.y - w.y)))


def leg_profile(T_, a):
    """한 구간(T_프레임)의 누적 거리 비율(0 → 1)과 속도 비율(0 → 1 → 0). 처음과 끝 a프레임은 smoothstep으로 오르내린다."""
    sub = 8; n = T_ * sub; vs = []
    for k_ in range(n + 1):
        t = k_ / sub; u = max(0.0, min(1.0, t / a, (T_ - t) / a)); vs.append(u * u * (3 - 2 * u))
    cum = [0.0]
    for k_ in range(1, n + 1): cum.append(cum[-1] + (vs[k_ - 1] + vs[k_]) / 2)
    return [cum[f * sub] / cum[-1] for f in range(T_ + 1)], [vs[f * sub] for f in range(T_ + 1)]


def walk_plan(job):
    """다섯 자리에 닿는 프레임(첫 자리는 일 뒤 첫 장면이 켜지는 때), 구간마다 떠나고 닿는 프레임과 방향, 클립 길이."""
    W_ = WALK_T; pts = WALK[job]; t0 = ACT[job][0] + W_['tour']; dep0 = t0 + W_['hold0']
    ds = [math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(4)]
    cruise = (W_['arrive5'] - dep0 - 3 * W_['stop'] - 4 * W_['ramp']) / 30.0       # 고른 속도로 걷는 초
    v = sum(ds) / cruise
    if v > W_['speedMax']: raise SystemExit(f'{job}: 걸음이 너무 빠르다({v:.2f} cm/s > {W_["speedMax"]}). 자리를 좁히거나 arrive5를 늦춘다')
    f = dep0; arrive = [t0]; legs = []
    for i in range(4):
        T_ = max(W_['legMin'], int(round(ds[i] / (v / 30.0) + W_['ramp']))) if i < 3 else max(W_['legMin'], W_['arrive5'] - f)
        legs.append({'i': i, 'd': round(ds[i], 3), 'dep': f, 'arr': f + T_, 'h': round(heading(pts[i], pts[i + 1]), 1)})
        f += T_; arrive.append(f)
        if i < 3: f += W_['stop']
    return {'spots': pts, 'arrive': arrive, 'legs': legs, 'n': arrive[-1] + W_['tail'] + 1, 'speed': round(v, 2), 'path': round(sum(ds), 2)}


def clip_len(job):
    return walk_plan(job)['n']


def anim_walk(R):
    """몽글 걸음 열쇠를 프레임마다 박는다(몸 방향은 설 때 3/4, 걸을 때 가는 쪽, 그 사이는 smoothstep으로 덜 도는 쪽).
    처음부터 떠나기 직전까지는 첫 자리에 3/4으로 서 있고, 다섯째 자리에서 3/4으로 돈 뒤 끝까지 멈춘다."""
    mo = M.OBJ['mongle']; wk, sw, H = mo['walk'], mo['sway'], mo['H']; W_ = WALK_T
    plan = walk_plan(R.job); pts, legs, n = plan['spots'], plan['legs'], plan['n']; Q = W_['quarter']
    stops = []
    for i, p in enumerate(pts):
        c = cam_yaw(R, p); hin = legs[i - 1]['h'] if i > 0 else None; hout = legs[i]['h'] if i < 4 else None
        best = None
        for s in (c + Q, c - Q):
            cost = (abs(wrap(hin - s)) if hin is not None else 0.0) + (abs(wrap(hout - s)) if hout is not None else 0.0)
            if best is None or cost < best[0]: best = (cost, s)
        stops.append(best[1])
    ti0, ti1 = W_['turnIn']; to0, to1 = W_['turnOut']
    keys = [(0, stops[0])]
    for L_ in legs:
        i = L_['i']
        keys += [(L_['dep'] - to0, stops[i]), (L_['dep'] + to1, L_['h']), (L_['arr'] - ti0, L_['h']), (L_['arr'] + ti1, stops[i + 1])]
    keys.append((n - 1, stops[4]))
    un = [keys[0]]
    for f_, a in keys[1:]: un.append((f_, un[-1][1] + wrap(a - un[-1][1])))
    turns = [round(abs(b - a), 1) for (_, a), (_, b) in zip(un, un[1:]) if abs(b - a) > 0.05]

    def yaw_at(f_):
        for (fa, a), (fb, b) in zip(un, un[1:]):
            if fa <= f_ <= fb:
                if fb == fa: return b
                u = (f_ - fa) / (fb - fa); u = u * u * (3 - 2 * u); return a + (b - a) * u
        return un[-1][1]
    pos = {f_: pts[0] for f_ in range(n)}; spd = {f_: 0.0 for f_ in range(n)}
    for L_ in legs:
        i = L_['i']; T_ = L_['arr'] - L_['dep']; fr, vs = leg_profile(T_, W_['ramp']); p, q = pts[i], pts[i + 1]
        for k_ in range(T_ + 1):
            f_ = L_['dep'] + k_; pos[f_] = (p[0] + (q[0] - p[0]) * fr[k_], p[1] + (q[1] - p[1]) * fr[k_]); spd[f_] = vs[k_]
        for f_ in range(L_['arr'] + 1, n): pos[f_] = q; spd[f_] = 0.0
    stride = W_['stride'] * H * 100.0; ph = 0.0; prev = pts[0]; rows = []
    f_first = legs[0]['dep'] - to0 - 1
    for f_ in range(n):
        p = pos[f_]; ph += math.hypot(p[0] - prev[0], p[1] - prev[1]) / stride * math.pi; prev = p; k_ = spd[f_]
        rows.append((f_, p, yaw_at(f_), W_['roll'] * math.sin(ph) * k_, W_['bob'] * H * math.sin(ph) ** 2 * k_, W_['lean'] * k_))
    for f_, p, yaw, roll, bob, lean in rows:
        if 0 < f_ < f_first: continue
        wk.location = R.P(p[0], p[1], 0.0); wk.rotation_euler = (0.0, 0.0, math.radians(yaw))
        sw.location = (0.0, 0.0, bob); sw.rotation_euler = (math.radians(lean), math.radians(roll), 0.0)
        for ob, path in ((wk, 'location'), (wk, 'rotation_euler'), (sw, 'location'), (sw, 'rotation_euler')): ob.keyframe_insert(path, frame=f_)
    M.OBJ['walk'] = {'plan': plan, 'stops': [round(s, 1) for s in stops], 'turns': turns,
                     'rollMax': round(max(abs(r[3]) for r in rows), 2), 'bobMaxFrac': round(max(r[4] for r in rows) / H, 4),
                     'leanMax': round(max(r[5] for r in rows), 2), 'pos': {r[0]: r[1] for r in rows}}
    return plan


def no_tiles(R, pts=None):
    """빛 판 · 빛 점을 짓지 않는다(12-06 일곱째 굽기). 미니어처.py 살림 함수가 부르는 tiles(R, 자리)를 이것으로 바꿔 둔다."""
    return None


def straight_walls(R):
    """옆벽 둘을 같은 꼴로(12-06 여섯째 맹검 「왼쪽 벽은 곧은데 오른쪽 벽만 비스듬히 깎인 방 껍데기」): 미니어처.py의 비스듬한 옆벽
    대신 뒷벽과 같은 높이까지 곧게 선 판 둘(앞 모서리는 받침 앞면 위로 수직, 두께 8mm). 이름(sidewallL/R)과 재질 차례(안쪽 칠,
    잘린 윗면 · 앞면, 바깥)가 그대로라 카메라 맞춤과 방 상자가 같은 껍데기를 잰다. 요양보호사 방의 옆벽 띠도 앞 끝까지 잇는다."""
    hx, hy = 0.07, 0.05
    for nm, sign, x0, x1 in (('sidewallL', +1, R.cx - hx, R.cx - hx + M.WALL_T), ('sidewallR', -1, R.cx + hx - M.WALL_T, R.cx + hx)):
        old = bpy.data.objects[f'{R.job}:{nm}']; mats = list(old.data.materials)
        if old in R.objs: R.objs.remove(old)
        bpy.data.objects.remove(old, do_unlink=True)

        def face(n, s=sign):
            if n.x * s > 0.9: return 0
            return 1 if (n.z > 0.3 or n.y < -0.9) else 2
        R.objs.append(M.box(f'{R.job}:{nm}', x0, x1, R.cy - hy, R.cy + hy - M.WALL_T - 0.0001, M.BASE_H, M.WALL_TOP - 0.0001, mats,
                            bevel=0.0008, seg=3, face=face))
    if R.job == 'care-home':
        fx0, fx1, y0, y1 = R.inner
        for nm, a0, a1 in (('care:wainscot-s', fx0 - 0.0001, fx0 + 0.0006), ('care:wainscot-r', fx1 - 0.0006, fx1 + 0.0001)):
            old = bpy.data.objects.get(nm)
            if old is None: continue
            mats = list(old.data.materials)
            if old in R.objs: R.objs.remove(old)
            bpy.data.objects.remove(old, do_unlink=True)
            R.add(M.box(nm, a0, a1, R.cy - hy + 0.0002, y1, M.ZF, M.ZF + 0.019, mats, bevel=0.0002, seg=2))


STAGE = {'mode': 'hero'}   # 'hero'(큰 무대) | 'roster'(작은 방, 12-06부터 쓰지 않는다)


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


# 모니터 화면에 보일 색(화면에 나올 sRGB). 빛 세기 screenStrength로 나눠 스스로 빛나는 색을 거꾸로 셈한다(screen_mat).
# 색은 여섯째 판 그대로다(유호님 12-06 「전보다 훨씬좋네」 뒤 겉을 지킨다). 일곱째 굽기는 지도 윤곽과 화면 크기만 고쳤다
SCREEN_SHOW = {'sea': '#13223A', 'land': '#DCCFAD', 'route': '#52D9C3', 'ship': '#F2F4F1'}
SCREEN_WH = (0.0200, 0.0115)   # 모니터 화면(m). 12-06 일곱째 굽기: 2.56 × 1.60cm(실제로 치면 80cm 넘는 큰 화면)에서 27인치쯤으로


def screen_mat():
    """앞을 보는 모니터 화면: 꺼져 있으면 짙은 유리. 켜지면 어두운 남색 바다 위에 밝은 두 대륙(왼쪽 동아시아와 일본, 오른쪽 북아메리카)이
    서고, 부산에서 LA로 가는 뱃길 한 호가 그어진다(양 끝에 꽉 찬 작은 항구 점). 선이 뱃길 62% 자리에 닿으면 그 위에 얹힌 작은 흰
    컨테이너선 실루엣이 함께 나타난다(12-06 일곱째 굽기. 그 전에는 도착 쪽 뱃길 아래 바다에 따로 떴다). 그림은 지도.py가 만든 screen-land.png(땅)와 screen-ink.png(R 선과 점, G 선을 따라 가는 자리값, B 배)다.
    (12-06 다섯째 맹검 「모니터의 흰 선이 의미 없는 물결선」 뒤: 옛 화면은 땅 #3F5D79와 바다 #1E3550의 밝기 차가 작아 선만 떠 보였다.)"""
    m, nt, b, out = M.new_mat('trade-screen'); N = nt.nodes; L = nt.links
    b.inputs['Base Color'].default_value = (*lin('#141922'), 1); b.inputs['Roughness'].default_value = 0.14
    b.inputs['Specular IOR Level'].default_value = 0.55
    W_, H_ = SCREEN_WH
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
    # 팔과 꼭대기를 올린 높이(cm): 컨테이너가 내려오는 길이가 늘어 움직임이 잘 보인다. 12-06 일곱째 굽기: 바다 쪽 팔 끝(2.0cm)이
    # 창틀 위에 잘렸다(여섯째 맹검 「창 바로 밖 크레인이 잘렸다」). 팔을 수레 바로 너머(craneBoom)까지로 줄이고 올림을 낮춰
    # 크레인 전체가 창틀 안에 들어오게 했다(무대.py --dry의 craneFit이 화면에서 창 안쪽과의 여유를 잰다)
    hb = M.P_('craneRaise', 0.08); ha = hb * 0.5; bend = M.P_('craneBoom', 1.45)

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
    lb('boom', -0.05, 0.05, -0.60, bend, 1.00 + hb, 1.08 + hb, cm_)
    lb('house', -0.10, 0.10, -0.52, -0.24, 1.08 + hb, 1.22 + hb, hm)
    lb('trolley', -0.07, 0.07, ut - 0.10, ut + 0.10, 0.92 + hb, 1.00 + hb, cm_)
    for sx in (-1, 1):
        for sy in (-1, 1):
            beam(f'trade:crane-a{sx}{sy}', (sx * 0.0020, sy * 0.0022, 0.0094 + hb * 0.01), (sx * 0.0018, 0.0, 0.0150 + ha * 0.01), 0.0004, [cm_],
                 parent=cr)
    lb('apex', -0.20, 0.20, -0.03, 0.03, 1.47 + ha, 1.53 + ha, cm_)
    for i, yb in enumerate((-0.0055, 0.0115 * bend / 2.0, 0.0190 * bend / 2.0)):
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


def cabinet_office(R):
    """낮은 장 위의 사무 물건(12-06 여섯째 맹검 「왼쪽 장 위 병들이 정체불명」 뒤 화장품 견본과 수출 상자를 뺐다): 왼쪽 끝에 세운 색 바인더
    넷(청록, 테라코타, 모래, 남회색. 등에 글자도 손가락 구멍도 없다), 가운데에 흰 종이가 든 두 단 서류함, 오른쪽에 작은 화분.
    바인더는 창 너머 배와 컨테이너 더미보다 낮게 보이는 키(0.92cm)라 항구를 가리지 않는다."""
    top = 1.90
    x = -5.48
    for i, c in enumerate((TEAL, TERRA, SAND, SLATE)):
        R.box(f'binder{i}', x, x + 0.17, 3.12, 3.92, top, top + 0.92,
              [M.clay(f'binder-{i}', c, rough=0.5, sss=0.0, bump=0.0, spec=0.35)], bevel=0.22, seg=2)
        x += 0.20
    # 두 단 서류함: 남회색 판 상자(앞이 낮다) 둘을 가는 기둥 넷으로 띄워 쌓고, 칸마다 흰 종이 몇 장이 앞으로 조금 나온다
    tray = M.clay('tray', '#56687C', rough=0.45, sss=0.0, bump=0.0, spec=0.4)
    paper = M.clay('tray-paper', '#F6F3EC', rough=0.85, sss=0.1, bump=0.0)
    tx0, tx1, ty0, ty1 = -3.95, -3.00, 3.18, 3.94
    for k, z0 in enumerate((top, top + 0.30)):
        R.box(f'tray{k}-floor', tx0, tx1, ty0, ty1, z0, z0 + 0.04, [tray], bevel=0.08, seg=2)
        R.box(f'tray{k}-back', tx0, tx1, ty1 - 0.04, ty1, z0, z0 + 0.20, [tray], bevel=0.05, seg=2)
        for s, a0, a1 in (('L', tx0, tx0 + 0.04), ('R', tx1 - 0.04, tx1)):
            R.box(f'tray{k}-side{s}', a0, a1, ty0, ty1, z0, z0 + 0.20, [tray], bevel=0.05, seg=2)
        R.box(f'tray{k}-lip', tx0, tx1, ty0, ty0 + 0.04, z0, z0 + 0.09, [tray], bevel=0.04, seg=2)
        R.box(f'tray{k}-paper', tx0 + 0.07, tx1 - 0.07, ty0 - 0.03, ty1 - 0.07, z0 + 0.04, z0 + 0.10, [paper], bevel=0.03, seg=2)
    for i, (a, b_) in enumerate(((tx0 + 0.02, ty0 + 0.10), (tx1 - 0.06, ty0 + 0.10), (tx0 + 0.02, ty1 - 0.06), (tx1 - 0.06, ty1 - 0.06))):
        R.box(f'tray-post{i}', a, a + 0.04, b_ - 0.04, b_, top + 0.04, top + 0.30, [tray], bevel=0.0)
    # 작은 화분: 흰 화분에 짙은 흙, 좁은 잎 다섯
    pot = M.clay('pot', '#EFEBE3', sss=0.2); px, py = -2.05, 3.50
    R.add(M.lathe('trade:mini-pot', [(0, 0), (0.0020, 0), (0.0026, 0.0036), (0.0023, 0.0036), (0.0022, 0.0032), (0, 0.0032)],
                  [pot, M.clay('soil', '#5B4636', rough=0.9, sss=0.0)], loc=R.P(px, py, top),
                  face=lambda p: 1 if (p.normal.z > 0.9 and 0.0030 < p.center.z < 0.0035) else 0))
    leaf = M.clay('leaf', '#5D8F4F', rough=0.55, sss=0.25, bump=0.0)
    for i, (az, tilt, ln) in enumerate([(10, 22, 0.62), (80, 30, 0.55), (150, 18, 0.66), (225, 32, 0.52), (300, 24, 0.60)]):
        o = M.leaf_obj(f'trade:mini-leaf{i}', R.P(px, py, top + 0.30), math.radians(az), math.radians(tilt), ln * 0.01, leaf)
        o.scale = (0.32, 0.6, 1.0); R.add(o)


def meet_chair(R, nm, x, y, yaw, wood_, z0=0.0):
    """회의 의자: 가는 나무 다리 넷, 천 씌운 좌판(위 1.55cm, 실제로 치면 45cm쯤)과 조금 뒤로 기운 등받이(위 2.85cm).
    의자 좌표에서 앉는 사람은 +y를 보고 등받이는 -y 쪽이다(사무 의자와 같다). 뒷다리는 등받이 기둥으로 이어진다."""
    fab = M.clay('meet-fabric', '#C9774F', rough=0.75, sss=0.05, bump=0.0, spec=0.25)
    ch = bpy.data.objects.new(f'trade:{nm}', None); M.link(ch); ch.location = R.P(x, y, z0); ch.rotation_euler = (0, 0, math.radians(yaw))

    def part(o):
        o.parent = ch; R.objs.append(o); return o
    cm = 0.01; hw, d0, d1 = 0.72, -0.70, 0.70
    for i, (lx, ly) in enumerate(((-hw + 0.10, d0 + 0.10), (hw - 0.10, d0 + 0.10), (-hw + 0.10, d1 - 0.10), (hw - 0.10, d1 - 0.10))):
        top_ = 2.30 if ly < 0 else 1.33
        part(M.box(f'trade:{nm}-leg{i}', (lx - 0.045) * cm, (lx + 0.045) * cm, (ly - 0.045) * cm, (ly + 0.045) * cm, 0.0, top_ * cm,
                   [wood_], bevel=0.0001, seg=2))
    part(M.box(f'trade:{nm}-frame', -hw * cm, hw * cm, d0 * cm, d1 * cm, 1.18 * cm, 1.33 * cm, [wood_], bevel=0.0002, seg=2))
    part(M.box(f'trade:{nm}-seat', (-hw + 0.02) * cm, (hw - 0.02) * cm, (d0 + 0.02) * cm, (d1 + 0.04) * cm, 1.33 * cm, 1.55 * cm, [fab],
               bevel=0.0006, seg=3))
    bk = part(M.box(f'trade:{nm}-back', (-hw + 0.04) * cm, (hw - 0.04) * cm, -0.07 * cm, 0.07 * cm, 0.0, 1.05 * cm, [fab],
                    bevel=0.0005, seg=3, origin=(0, 0, 0)))
    bk.location = (0.0, (d0 + 0.10) * cm, 1.80 * cm); bk.rotation_euler = (math.radians(6.0), 0.0, 0.0)


def meeting_area(R, oak):
    """앞 왼쪽의 바이어 회의 자리(12-06 여섯째 맹검 「바닥 3분의 2가 비고 가구가 뒷벽에만 몰렸다」 뒤): 민무늬 러그 위에 작은 둥근
    회의 탁자(지름 2.3cm, 실제로 치면 70cm쯤, 높이 2.4cm)와 탁자를 사이에 두고 마주 보는 의자 둘. 탁자 다리는 가운데 기둥 하나와
    꽉 찬 둥근 받침이다(구멍 · 고리 없음). 몽글이 걷는 길(방 가운데와 앞 오른쪽)은 비워 둔다."""
    dark = M.clay('meet-metal', '#3A3D44', rough=0.4, sss=0.0, bump=0.0, spec=0.4)
    rug = M.clay('trade-rug', '#A3BBB5', rough=0.95, sss=0.0, bump=0.0, spec=0.12)
    R.box('rug', M.P_('rugX0', -6.00), M.P_('rugX1', -1.20), M.P_('rugY0', -4.55), M.P_('rugY1', -0.85), 0.0, 0.05, [rug], bevel=0.12, seg=2)
    zr = 0.05; tx, ty = M.P_('meetX', -3.60), M.P_('meetY', -2.70); tr = 1.15; zt = 2.40; cm = 0.01
    R.add(M.lathe('trade:meet-top', [(0, 0), (tr * cm, 0), (tr * cm, 0.12 * cm), (0, 0.12 * cm)], [oak], loc=R.P(tx, ty, zt - 0.12), seg=64,
                  bevel=0.0004))
    hcol = zt - 0.12 - zr - 0.08
    R.add(M.lathe('trade:meet-column', [(0, 0), (0.11 * cm, 0), (0.11 * cm, hcol * cm), (0, hcol * cm)], [dark], loc=R.P(tx, ty, zr + 0.08), seg=32))
    R.add(M.lathe('trade:meet-foot', [(0, 0), (0.62 * cm, 0), (0.60 * cm, 0.05 * cm), (0.50 * cm, 0.08 * cm), (0, 0.08 * cm)], [dark],
                  loc=R.P(tx, ty, zr), seg=64))
    meet_chair(R, 'meet-chairA', tx - 1.55, ty, -90.0, oak, zr)
    meet_chair(R, 'meet-chairB', tx + 1.55, ty, 90.0, oak, zr)


def office_chair(R, x, y, yaw, scale=1.0):
    """사무 의자(12-05 넷째 맹검 「바퀴 · 팔걸이 없는 흡착판 기둥 의자가 책상 오른쪽 다리에 걸려 앉을 수 없는 위치」 뒤):
    바퀴 달린 다섯 갈래 받침, 가스 기둥, 좌판, 팔걸이 둘, 조금 뒤로 기운 등받이. 책상 무릎 자리 가운데 앞에 조금 빼 두고
    보는 쪽으로 yaw도 돌렸다. 의자 좌표는 앉는 사람이 책상(+y)을 보는 방향이고 등받이가 -y 쪽이다.
    등받이 위 끝(2.84cm)은 카메라에서 키보드와 모니터를 가리지 않는 높이다."""
    fab = M.clay('chair-fabric', '#3E5266', rough=0.72, sss=0.05, bump=0.0, spec=0.25)
    blk = M.plain('chair-black', '#2C2E33', rough=0.45, spec=0.4)
    chrome = M.plain('chair-chrome', '#C4C8CE', rough=0.22, metal=0.85, spec=0.5)
    ch = bpy.data.objects.new('trade:chair', None); M.link(ch); ch.location = R.P(x, y, 0.0); ch.rotation_euler = (0, 0, math.radians(yaw))
    ch.scale = (scale, scale, scale)     # 12-06 일곱째 굽기: 1.12배(「작은 의자 앞의 거대한 모니터」)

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
    cabinet_office(R)
    # 책상: 12-06 일곱째 굽기에 뒷벽에서 앞으로 당겨 방 가운데 오른쪽에 두었다(벽을 보고 앉는 자리, 앉는 사람을 보는 모니터).
    # 모니터는 화면 2.0 × 1.15cm(실제로 치면 27인치쯤), 의자는 1.12배(좌판 높이가 책상 높이의 0.67)로 서로 맞췄다
    dx0, dx1, dy0, dy1 = 0.80, 4.40, 0.95, 3.15
    R.box('desk-top', dx0, dx1, dy0, dy1, 2.25, 2.50, [oak], bevel=0.5)
    R.box('desk-legL', dx0 + 0.10, dx0 + 0.33, dy0 + 0.12, dy1 - 0.10, 0.0, 2.25, [oak], bevel=0.3)
    R.box('desk-legR', dx1 - 0.33, dx1 - 0.10, dy0 + 0.12, dy1 - 0.10, 0.0, 2.25, [oak], bevel=0.3)
    R.box('desk-back', dx0 + 0.33, dx1 - 0.33, dy1 - 0.32, dy1 - 0.12, 0.9, 2.25, [oak], bevel=0.2)
    dark = M.clay('monitor', '#2E2F34', rough=0.45, sss=0.0, bump=0.0, spec=0.4)
    mx_, my_ = 2.60, 2.45
    sw_, sh_ = SCREEN_WH[0] * 100, SCREEN_WH[1] * 100
    zc = 2.50 + 0.42 + sh_ / 2 + 0.06
    R.box('mon-foot', mx_ - 0.45, mx_ + 0.45, my_ - 0.22, my_ + 0.30, 2.50, 2.56, [dark], bevel=0.15)
    R.box('mon-neck', mx_ - 0.08, mx_ + 0.08, my_ + 0.07, my_ + 0.17, 2.56, zc, [dark], bevel=0.04)
    R.box('mon-body', mx_ - sw_ / 2 - 0.06, mx_ + sw_ / 2 + 0.06, my_ - 0.06, my_ + 0.07, zc - sh_ / 2 - 0.06, zc + sh_ / 2 + 0.06, [dark], bevel=0.2)
    sm, (sw, sh) = screen_mat()
    scr = M.quad('trade:screen', sw, sh, [sm], loc=R.P(mx_, my_ - 0.065, zc), plane='XZ'); R.add(scr)
    M.OBJ['screen_mat'] = sm
    # 키보드와 마우스: 옅은 회색 몸에 한 단 짙은 회색 자판 면(잔 자판 무늬는 두지 않는다)
    kbd = M.clay('kbd', '#CBCFD5', rough=0.5, sss=0.0, bump=0.0, spec=0.35)
    R.box('keyboard', mx_ - 0.75, mx_ + 0.75, 1.25, 1.70, 2.50, 2.59, [kbd], bevel=0.12)
    R.box('keyfield', mx_ - 0.68, mx_ + 0.68, 1.31, 1.64, 2.59, 2.603, [M.clay('kbd-keys', '#A9AFB8', rough=0.55, sss=0.0, bump=0.0, spec=0.3)], bevel=0.0)
    R.box('mouse', mx_ + 0.95, mx_ + 1.15, 1.30, 1.64, 2.50, 2.59, [kbd], bevel=0.4, seg=4)
    office_chair(R, mx_, M.P_('chairY', 0.20), M.P_('chairYaw', 12.0), M.P_('chairScale', 1.12))
    # 서류함(오른쪽 구석): 흰 몸에 청록 서랍 셋, 서랍마다 같은 크기 · 같은 자리(가로 가운데, 서랍 높이 가운데)의 가는 금속 막대 손잡이.
    # 12-06 다섯째 맹검 「초록 서랍장 손잡이의 두께와 크기가 제각각」 뒤: 굵은 점토 막대(단면 0.9mm)와 흰 이름표 틀을 빼고, 지름 0.6mm
    # 둥근 막대를 짧은 기둥 둘로 서랍 앞판에서 1mm 띄웠다. 거칠기 0.32의 무광 은빛이라 세 손잡이의 반사가 고르다
    R.box('cab-body', 4.80, 6.12, 2.80, 4.14, 0.0, 2.80, [M.clay('cab', '#F1EEE7', bump=0.0)], bevel=0.4)
    steel = M.plain('cab-pull', '#C9CDD2', rough=M.P_('pullRough', 0.32), metal=1.0, spec=0.5)
    pr, pl, pd = 0.030, 0.56, 0.10           # 막대 반지름, 길이, 앞판에서 띄운 거리(cm)
    for i in range(3):
        z0 = 0.18 + 0.86 * i; zc_ = z0 + 0.39; xc = 5.46; yf = 2.74
        R.box(f'cab-dr{i}', 4.90, 6.02, 2.74, 2.82, z0, z0 + 0.78, [M.clay('cab-front', TEAL, bump=0.0)], bevel=0.12)
        bar = M.lathe(f'trade:cab-pull{i}', [(0, 0), (pr * 0.01, 0), (pr * 0.01, pl * 0.01), (0, pl * 0.01)], [steel],
                      loc=R.P(xc - pl / 2, yf - pd, zc_), seg=24, bevel=0.00004)
        bar.rotation_euler = (0.0, math.radians(90.0), 0.0); R.add(bar)
        for s in (-1, 1):
            post = M.lathe(f'trade:cab-post{i}{"LR"[s > 0]}', [(0, 0), (0.022 * 0.01, 0), (0.022 * 0.01, (pd + 0.01) * 0.01), (0, (pd + 0.01) * 0.01)],
                           [steel], loc=R.P(xc + s * (pl / 2 - 0.07), yf - pd, zc_), seg=16)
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
    meeting_area(R, oak)


def anim_trade(R, on=True):
    sm = M.OBJ['screen_mat']
    keyv(sm, 'screen_on', [(5, 0.0), (13, 1.0)])
    keyv(sm, 'route_p', [(13, -0.05), (38, 1.02)])
    # 창밖 크레인이 컨테이너 하나를 배 윗줄 빈칸에 내려놓는다: 10프레임에 수레 바로 밑에서 출발해 34프레임(1.13초, thud)에 닿고 멈춘다
    pv = M.OBJ['drop']; end = pv.location.copy(); lift = M.P_('dropLift', 0.0055 + M.P_('craneRaise', 0.08) * 0.01); t = ACT['trade-office'][0]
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
    소파 원점은 바닥 위 소파 가운데이고, 소파 좌표 -x가 앉는 쪽, +x가 등받이, ±y가 두 팔걸이다.
    12-06 여섯째 맹검(「노란 여행 가방만 한 인형 크기 소파」) 뒤 일곱째 굽기: 같은 가죽 · 방석 · 받침 재질과 같은 짜임으로 실제 비례까지 키웠다.
    기내용 가방(키 1.99cm = 55cm)에 견줘 좌판 1.55cm(43cm), 팔걸이 2.20cm(61cm), 등받이 3.05cm(84cm), 깊이 2.40cm, 길이 3.60cm(가방 폭의
    세 배 남짓). 이 크기는 오른쪽 앞 빈 바닥에 비스듬히 둘 자리가 없어(데스크와 바닥 앞 끝 사이 3.35cm) 곧게 선 오른쪽 벽에 나란히
    붙였다(벽과 0.10cm). 앉는 쪽이 방 가운데와 데스크를 본다."""
    leather = M.clay('sofa', '#C68A5C', rough=0.55, sss=0.10, bump=0.0, spec=0.35)
    cushion = M.clay('sofa-cushion', '#D39B6E', rough=0.6, sss=0.12, bump=0.0, spec=0.30)
    plinth = M.clay('sofa-plinth', '#6E5341', rough=0.5, sss=0.0, bump=0.0)
    so = bpy.data.objects.new('hotel:sofa', None); M.link(so)
    xb, xf = 1.20, -1.20                       # 등받이 쪽, 앉는 쪽 앞 끝(소파 깊이 2.4cm)
    y0_, y1_ = -1.80, 1.80                     # 두 팔걸이 바깥(소파 길이 3.6cm)
    fx1 = (R.inner[1] - R.cx) * 100.0          # 오른쪽 벽 안쪽 면(방 좌표 cm)
    so.location = R.P(M.P_('hSofaX', fx1 - M.P_('hSofaGap', 0.10) - xb), M.P_('hSofaY', -3.00), 0.0)
    so.rotation_euler = (0, 0, math.radians(M.P_('hSofaYaw', 0.0)))

    def sbox(nm, x0, x1, y0, y1, z0, z1, mats, bevel_mm, seg=4):   # 소파 좌표 cm, 모깎기 mm
        o = M.box(f'hotel:sofa-{nm}', x0 * 0.01, x1 * 0.01, y0 * 0.01, y1 * 0.01, z0 * 0.01, z1 * 0.01, mats, bevel=bevel_mm * 0.001, seg=seg, parent=so)
        R.objs.append(o); return o
    sbox('plinth', xf + 0.16, xb - 0.08, y0_ + 0.16, y1_ - 0.16, 0.0, 0.20, [plinth], 0.4, 3)
    sbox('body', xf, xb, y0_, y1_, 0.20, 1.08, [leather], 2.3)
    sbox('back', xb - 0.62, xb, y0_, y1_, 0.98, 3.05, [leather], 2.8)
    for nm, a0, a1 in (('armF', y0_, y0_ + 0.56), ('armB', y1_ - 0.56, y1_)):
        sbox(nm, xf, xb, a0, a1, 0.98, 2.20, [leather], 2.5)
    for nm, a0, a1 in (('seatF', y0_ + 0.58, -0.03), ('seatB', 0.03, y1_ - 0.58)):
        sbox(nm, xf + 0.06, xb - 0.60, a0, a1, 1.08, 1.55, [cushion], 2.2)
        sbox(nm + '-back', xb - 1.18, xb - 0.60, a0, a1, 1.50, 2.86, [cushion], 2.5)
    M.OBJ['sofa'] = so
    # 여행 가방: 겨자색 단단한 가방(끌 손잡이는 접어 넣었다). 원점은 바닥 위 가방 가운데, 가방 좌표 -y가 앞면(세로 골 둘)이다
    shell_ = M.clay('suitcase', '#E2B14E', rough=0.42, sss=0.05, bump=0.0, spec=0.45)
    dark = M.clay('suitcase-dark', '#3A3430', rough=0.4, sss=0.0, bump=0.0, spec=0.4)
    case = bpy.data.objects.new('hotel:case', None); M.link(case)
    case.location = R.P(M.P_('hCaseX', -3.15), M.P_('hCaseY', -2.10), 0.0); case.rotation_euler = (0, 0, math.radians(M.P_('hCaseYaw', 30.0)))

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


def fillet(pts, r, n=6):
    """꺾은선의 안쪽 꼭짓점을 반지름 r 안팎의 둥근 모서리(꼭짓점을 조절점으로 한 2차 베지어)로 바꾼다. 점이 이웃 변 밖으로 넘치지 않는다."""
    out = [Vector(pts[0])]
    for i in range(1, len(pts) - 1):
        p0, p1, p2 = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[i + 1])
        rr = min(r, (p0 - p1).length * 0.45, (p2 - p1).length * 0.45)
        a_, b_ = p1 + (p0 - p1).normalized() * rr, p1 + (p2 - p1).normalized() * rr
        out += [(1 - t) ** 2 * a_ + 2 * (1 - t) * t * p1 + t ** 2 * b_ for t in (k / n for k in range(n + 1))]
    out.append(Vector(pts[-1]))
    return out


def cable(R, name, pts_cm, r_cm, mat, bend_cm=0.06):
    """방 좌표 cm 꺾은선을 따라가는 둥근 선(꺾이는 자리는 bend_cm로 둥글린다). 곡선을 굵게 해 메시로 바꾸고 끝은 막는다.
    (12-06 미리보기: 자동 손잡이 베지어는 모니터 밑에서 꺾이는 자리가 넘쳐 선이 갈고리처럼 말려 보였다.)"""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = r_cm * 0.01; cu.bevel_resolution = 3; cu.use_fill_caps = True
    pts = fillet([R.P(*p) for p in pts_cm], bend_cm * 0.01)
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for q, p in zip(sp.points, pts): q.co = (p.x, p.y, p.z, 1.0)
    tmp = bpy.data.objects.new(name + '-curve', cu); M.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True); bpy.data.curves.remove(cu)
    me.name = name
    return R.add(M.mesh_obj(name, me, [mat], smooth=True, sharp=0))


def desk_kit_hotel(R):
    """프런트 모니터의 키보드와 선(12-06 여섯째 맹검 「키보드와 선 없는 호텔 모니터」 뒤 일곱째 굽기). 모니터는 여섯째 판 그대로
    (-2.30, -0.10)에서 직원 쪽을 20도 비껴 본다. 키보드(1.30 × 0.40cm, 실제로 치면 36 × 11cm)는 모니터 받침 바로 뒤 직원 쪽에
    데스크와 나란히 놓여, 카메라에서는 모니터 판 아래 틈으로 보인다. 선(지름 0.032cm)은 모니터 등(카메라 쪽) 아래에서 나와
    데스크로 곧게 내려앉고, 모니터 판 오른쪽 끝 너머로 비스듬히 데스크 뒤 끝까지 가서 끝을 넘어 아래로 내려간다. 구멍은 두지 않는다."""
    kbd = M.clay('hotel-kbd', '#CBCFD5', rough=0.5, sss=0.0, bump=0.0, spec=0.35)
    kx, ky, kw, kd = M.P_('hKbdX', -2.50), M.P_('hKbdY', 0.40), 1.30, 0.38
    R.box('keyboard', kx - kw / 2, kx + kw / 2, ky - kd / 2, ky + kd / 2, 2.80, 2.89, [kbd], bevel=0.12)
    R.box('keyfield', kx - kw / 2 + 0.07, kx + kw / 2 - 0.07, ky - kd / 2 + 0.06, ky + kd / 2 - 0.06, 2.89, 2.903,
          [M.clay('hotel-kbd-keys', '#A9AFB8', rough=0.55, sss=0.0, bump=0.0, spec=0.3)], bevel=0.0)
    wire = M.clay('hotel-cable', '#2A2B30', rough=0.5, sss=0.0, bump=0.0, spec=0.3)
    zr = 2.80 + 0.016
    # 모니터 등(카메라 쪽, 목 오른쪽 0.36cm)에서 곧게 내려와 데스크에 닿고, 모니터 판 오른쪽 끝 너머로 비스듬히 데스크 뒤 끝까지 간 뒤
    # 끝을 넘어 아래로 내려간다. 앞 두 점은 모니터 좌표(가로 -0.36cm, 등에서 0.02 → 0.07cm)를 방 좌표로 옮긴 것이다
    pts = [(-1.955, 0.004, 3.46), (-1.938, -0.043, 3.38), (-1.938, -0.043, zr), (-1.60, 0.24, zr), (-1.33, 0.585, zr),
           (-1.33, 0.640, 2.72), (-1.33, 0.640, 2.30)]
    cable(R, 'hotel:mon-cable', pts, 0.016, wire)


def extras_hotel(R):
    lobby_hotel(R)
    monitor_hotel(R)
    desk_kit_hotel(R)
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


def armchair_care(R):
    """앞 오른쪽 구석 안락의자를 실제 비례로(12-06 일곱째 굽기, 여섯째 맹검의 「인형 크기 소파」와 같은 눈으로 본 비례 흠): 침대 매트리스 윗면
    1.85cm(55cm쯤)에 견줘 좌판 1.05 → 1.35cm, 등받이 2.20 → 2.75cm, 바닥 1.75 × 1.80 → 2.15 × 1.95cm. 같은 천과 같은 두 덩이(좌판, 등받이)
    짜임이고 등받이는 오른쪽 벽에 붙는다. 침대 발판과 0.25cm, 바닥 앞 끝과 0.10cm 떨어진다. 맺음 장면(미니어처.py)은 그대로다."""
    old = bpy.data.objects.get('care-home:chair-seat')
    mat = old.data.materials[0] if old else M.clay('armchair', '#D9AE90', rough=0.7, sss=0.2, sheen=0.3)
    drop(R, ['care-home:chair-seat', 'care-home:chair-back'])
    y0, y1 = M.P_('cChairY0', -4.90), M.P_('cChairY1', -2.95)
    R.box('chair-seat', 3.97, 6.12, y0, y1, 0.0, 1.35, [mat], bevel=2.4, seg=4)
    R.box('chair-back', 5.40, 6.14, y0, y1, 1.10, 2.75, [mat], bevel=2.6, seg=4)


def extras_care(R):
    armchair_care(R)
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
def terminal_duty(R):
    """계산대 카드 단말기를 실제 크기 쪽으로(12-06 일곱째 굽기, 같은 눈으로 본 비례 흠: 계산대 높이 2.6cm에 견줘 몸 0.68 × 1.05cm라
    태블릿만 하게 컸다). 같은 짜임과 같은 22도 기울기로 0.65배(몸 0.44 × 0.68cm), 받침도 같은 비로 줄였다."""
    k = M.P_('termScale', 0.65)
    tp = bpy.data.objects.get('duty:term-pivot')
    base = bpy.data.objects.get('duty-free:term-base')
    mats = list(base.data.materials) if base else []
    drop(R, ['duty-free:term-base'])
    cx, cy, w, d, h = 2.575, 0.25, 0.75 * k, 0.60 * k, 0.10 * k
    R.box('term-base', cx - w / 2, cx + w / 2, cy - d / 2, cy + d / 2, 2.60, 2.60 + h, mats, bevel=0.25 * k)
    if tp is not None:
        tp.location = R.P(cx, cy, 2.60 + h); tp.scale = (k, k, k)


def extras_duty(R):
    terminal_duty(R)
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
