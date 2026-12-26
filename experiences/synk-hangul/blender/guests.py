# 말이 되는 골목 — 찾아오는 친구들. 몽글처럼 자세를 하나씩 찍는다.
# node <bake.mjs> …/guests.py -- <noya,bito,yuzu,solio|all> <곱기 px/u> <표본> <나갈 폴더> [hair=1] [only=자세+자세]
import sys, os, math, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                            # noqa: E402
from mathutils import Matrix, Vector                  # noqa: E402
import felt as Q                                      # noqa: E402
from felt import L, say                               # noqa: E402
import soft as S                                      # noqa: E402
from cast import six, SCALE                           # noqa: E402

R = math.radians
LOOK = {'front': ((0.55, 0.62, 0.95), 0.45), 'left': ((1.0, 0.55, 0.22), 0.45), 'top': ((1.0, 0.74, 0.42), 0.5), 'right': ((0.4, 0.55, 1.0), 0.35), 'self': ((1, 1, 1), 0.7)}

# 자세마다: 눈, 몸 돌림, 앞뒤 기울기, 옆 기울기, 너비, 키, 고개(숙임, 갸웃, 돌림), 그 밖
NOYA = {      # 홈페이지 사진의 그 각으로 갸우뚱하게 앉는다. 고개를 더 돌리거나 숙이면 목이 따라 휜다. gaze는 눈동자가 보는 쪽(무대는 왼쪽). 뜬 눈 둘을 잇달아 찍으면 앞 눈이 덜 숨어 겹치니 사이에 감은 눈을 둔다
    'idle': dict(eye='chic', yaw=0, head=(2, 0, -7), gaze=(-0.62, -1.0, -0.06)), 'blink': dict(eye='sleep', yaw=0, head=(2, 0, -7)), 'front': dict(eye='chic', yaw=0), 'frontblink': dict(eye='sleep', yaw=0),
    'lean': dict(eye='chic', yaw=-8, roll=-7, head=(3, -1, -7), gaze=(-0.62, -1.0, -0.10)), 'cold': dict(eye='sleep', yaw=0, roll=-1.5, w=1.03, h=0.94, head=(10, 4, 2)), 'cold2': dict(eye='sleep', yaw=0, roll=1.5, w=1.03, h=0.94, head=(10, 4, 2)),
    'alert': dict(eye='alert', yaw=0, w=0.985, h=1.035, head=(-5, 7, -2), gaze=(-0.40, -1.0, 0.02)), 'curl': dict(eye='nap', yaw=2, curl=True),
}
BITO = {
    'idle': dict(eye='ready', yaw=-20, arm=(6, 26, 0), head=(0, 3, 0)), 'blink': dict(eye='sleep', yaw=-20, arm=(6, 26, 0), head=(0, 3, 0)), 'front': dict(eye='ready', yaw=2, arm=(6, 26, 0), head=(0, 3, 0)),
    'hungry': dict(eye='focus', yaw=-10, pitch=4, arm=(66, 4, 26), head=(15, 5, 0), h=0.985), 'hungry2': dict(eye='sleep', yaw=-10, pitch=5, arm=(66, 4, 26), head=(18, 7, 0), h=0.965),
    'joy': dict(eye='wink', yaw=-6, arm=((6, 26, 0), (0, 128, 0)), head=(-5, -5, 0)), 'alert': dict(eye='alert', yaw=-14, arm=(6, 116, 0), head=(-4, 4, 0), h=1.03),
    'carry': dict(eye='focus', yaw=26, arm=(84, 8, 6), head=(-9, 0, 0)), 'carry2': dict(eye='focus', yaw=26, roll=4.5, arm=(84, 8, 6), head=(-9, -4, 0)), 'carry3': dict(eye='focus', yaw=26, roll=-4.5, arm=(84, 8, 6), head=(-9, 4, 0)),
    'trip': dict(eye='alert', yaw=34, pitch=15, roll=24, arm=(96, 60, 0), head=(-14, 0, 0)), 'lie': dict(eye='sleep', yaw=0, pitch=-5, roll=86, arm=((20, 110, 0), (24, 84, 0)), head=(4, 6, 0)), 'peek': dict(eye='wink', yaw=0, pitch=-5, roll=86, arm=((20, 110, 0), (24, 84, 0)), head=(4, 6, 0)),
    'wobble': dict(eye='alert', yaw=16, roll=15, arm=((0, 74, 0), (0, 128, 0)), head=(-6, -10, 0)), 'wobble2': dict(eye='alert', yaw=16, roll=-13, arm=((0, 128, 0), (0, 74, 0)), head=(-6, 10, 0)),
}
YUZU = {
    'idle': dict(eye='warm', yaw=-16, arm=(10, 0), head=(0, 3, 0)), 'front': dict(eye='warm', yaw=0, arm=(10, 0), head=(0, 3, 0)), 'bored': dict(eye='warm', yaw=-8, arm=(8, 0), head=(16, 12, 0), leaf=-60, h=0.965), 'bored2': dict(eye='warm', yaw=-8, arm=(8, 0), head=(17, -9, 0), leaf=-48, h=0.965),
    'joy': dict(eye='warm', yaw=-8, arm=(122, -52), head=(-4, -4, 0), leaf=24, h=1.03), 'clap': dict(eye='warm', yaw=-14, arm=(78, 26), head=(6, 4, 0), leaf=14), 'point': dict(eye='warm', yaw=-22, arm=((112, -30), (14, 0)), head=(-2, 5, 0), leaf=38),
}
SOLIO = {
    'idle': dict(eye='calm', yaw=-24), 'blink': dict(eye='sleep', yaw=-24), 'front': dict(eye='calm', yaw=0), 'dim': dict(eye='sleep', yaw=-10, pitch=8), 'alert': dict(eye='alert', yaw=-24, pitch=-6), 'joy': dict(eye='joy', yaw=-12),
}
WHO = dict(noya=NOYA, bito=BITO, yuzu=YUZU, solio=SOLIO)
SIZE = dict(noya=1.06)
BOX = dict(noya=(-0.50, 0.46, -0.13, 0.92), bito=(-0.52, 0.90, -0.11, 0.80), yuzu=(-0.42, 0.42, -0.11, 0.98), solio=(-0.34, 0.34, 0.06, 0.88))


def glowing(root):
    """스스로 빛나는 눈과 화면은 제 빛 모둠에 넣는다."""
    for o in root.children_recursive:
        for sl in getattr(o, 'material_slots', []):
            m = sl.material
            if not m or not m.use_nodes:
                continue
            for n in m.node_tree.nodes:
                if n.type == 'EMISSION' or (n.type == 'BSDF_PRINCIPLED' and (n.inputs['Emission Strength'].is_linked or n.inputs['Emission Strength'].default_value > 0.01)):
                    o.lightgroup = 'self'


def lowest(o):
    co = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('co', co)
    m = np.array(o.matrix_world, np.float32)
    return float((co.reshape(-1, 3) @ m[2, :3] + m[2, 3]).min())


def pose(f, who, q):
    f.show(q['eye'])
    z, sw, sh = SCALE * SIZE.get(who, 1), q.get('w', 1), q.get('h', 1)
    f.root.rotation_euler = (R(q.get('pitch', 0)), R(q.get('roll', 0)), R(q['yaw']))
    f.root.scale = (z * sw, z * sw, z * sh)
    f.root.location = (0, 0, 0)
    nod, tilt, turn = q.get('head', (0, 0, 0))
    if f.head:
        r = f.head_rest
        f.head.rotation_euler = (r[0] + R(nod), r[1] + R(tilt), r[2] + R(turn))
    if who == 'noya':
        import friends as F
        import noya2 as NY
        for k, off in (('sit', bool(q.get('curl'))), ('curl', not q.get('curl'))):
            for o in f.parts[k]:
                F.hide(o, off)
        look = (-Vector(q.get('gaze', NY.GAZE)).normalized()).to_track_quat('Y', 'Z').to_matrix().to_4x4()
        for g in (o for o in f.head.children_recursive if '_ball' in o.name and o.type == 'EMPTY' and not o.name.endswith('balls')):
            g.matrix_local = Matrix.Translation(g.matrix_local.translation) @ look
        NY.follow(f)
    arm = q.get('arm')
    if who == 'bito':
        for i, s in enumerate((-1, 1)):
            fwd, o, inn = arm[i] if isinstance(arm[0], tuple) else arm
            f.parts[f'arm{s}'].rotation_euler = (R(-fwd), R(-s * o), R(-inn * s))
    if who == 'yuzu':
        for i, s in enumerate((-1, 1)):
            fwd, inn = arm[i] if isinstance(arm[0], tuple) else arm
            f.parts[f'arm{s}'].rotation_euler = (R(-fwd), 0, R(-s * inn))
        a, b, c = f.leaf_rest
        up = q.get('leaf', 0)
        f.parts['leaf'].rotation_euler = (a, b - R(up), c)
        f.parts['stem'].rotation_euler = (0, R(7 - 0.12 * up), 0)
    bpy.context.view_layer.update()
    if who != 'solio':                                       # 기울여도 바닥에 닿아 있게
        low = min(lowest(o) for o in f.root.children_recursive if o.type == 'MESH' and not o.hide_render and len(o.data.vertices))
        f.root.location.z = 0.006 - low


def shoot(who, ppu, sm, out, hair, only=None):
    import friends as F
    F.HAIR = hair
    if who == 'noya':                                        # 12-25에 고르신 홈페이지의 노야. 꼬리 끝도 사진처럼 왼쪽에 온다. 골목의 빛은 스튜디오보다 넓게 들어 털이 파랗게 뜨고 눈이 허옇게 바래니, 골목에 세웠을 때 사진의 깊은 남색과 호박색이 나오도록 둘 다 짙게 한다
        import noya2 as NY
        NY.HAIR, NY.COATED, NY.SIDE = hair, 'far', -1
        for k in NY.FELT:
            NY.FELT[k] = NY.tint(NY.FELT[k], (0.62, 0.70, 0.60))
        NY.SHEEN, NY.IRIS = (NY.SHEEN[0], '#8A8BB6', NY.SHEEN[2]), (0.80, 0.60, 0.30)
        f = NY.noya(None, (0, 0, 0), SCALE)
    else:
        f = getattr(F, who)(None, (0, 0, 0), SCALE)
    glowing(f.root)
    P = {k: v for k, v in WHO[who].items() if not only or k in only}
    box = BOX[who]
    sh = S.Shot(os.path.join(out, who), box, ppu, samples=sm, focus=(0, 0, 0.35))
    for k, q in P.items():
        pose(f, who, q)
        sh.snap()
    sh.save(ids=np.arange(len(P)), n=len(P), poses=np.array(list(P)))
    S.contact(os.path.join(out, who + '.png'), os.path.join(out, who), LOOK, cols=5)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = dict(o.split('=') for o in a if '=' in o)
    for who in (WHO if a[0] == 'all' else a[0].split(',')):
        try:
            L.reset()
            six()
            shoot(who, float(a[1]), int(a[2]), a[3], float(opt.get('hair', 1)), opt['only'].split('+') if 'only' in opt else None)
            say(who, '구움')
        except Exception:
            traceback.print_exc()
    say('끝')
