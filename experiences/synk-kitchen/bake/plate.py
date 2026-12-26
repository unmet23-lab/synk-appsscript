# 무대의 본 굽기. 빛 무리마다 한 장씩 EXR로 뽑는다(더하면 모두 켠 그림과 같다).
#   node experiences/synk-games/bake.mjs <이 파일> -- <나갈 폴더> --lay p --scale 1 --spp 256 --what fg,bg,knob,lids,env,meta
import os, sys, time, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
import shop as S
import food as FD
import dress as DR
L = S.L
A = sys.argv[sys.argv.index('--') + 1:]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
t0 = time.time()
out, key = A[0], opt('--lay', 'p')
os.makedirs(out, exist_ok=True)
lay, scale, spp = S.LAY[key], float(opt('--scale', '1')), int(opt('--spp', '256'))
WH = None
if opt('--skin') == 'level':          # 흰 종이와 검은 잉크의 옷(SYNK LEVEL). 파일 이름 앞에 w가 붙는다
    import white as WH
    WH.wear()
    key = 'w' + key
what = opt('--what', 'fg,bg,knob,lids,env,meta').split(',')
RES = tuple(int(round(v * scale)) for v in lay['res'])
GROUPS = [g for g in opt('--groups', 'night,bulbs,flame,fire').split(',')]
sc = None


def exr(path, box=None, res=RES, samples=spp):
    """box: 굽는 네모(왼쪽, 아래, 오른쪽, 위, 0~1). 그 네모만 잘라 쓴다"""
    r = L.scene().render
    r.resolution_x, r.resolution_y = res
    L.scene().cycles.samples = samples
    r.use_border = r.use_crop_to_border = bool(box)
    if box:
        r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = box
    r.image_settings.file_format = 'OPEN_EXR'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '16'
    r.image_settings.exr_codec = 'ZIP'
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    print('RENDERED', os.path.basename(path), round(time.time() - t0, 1), flush=True)


def tree(ob):
    return [ob] + list(ob.children_recursive)


L.reset()
L.setup_render(RES, spp, transparent=True)
L.scene().cycles.adaptive_threshold = 0.006
new = lambda: set(bpy.data.objects)
S.counter(lay)
S.burner()
S.pan()
st = S.steel('bat', '#C3C6CA', rough=0.22, axis='Y', brush=0.15, smudge=0.10)
fills = set()
for t in lay['trays']:
    S.bat('bat_' + t['name'], t['w'], t['d'], 0.24, t['x'], t['y'], st)
    a = new()
    FD.fill(t)
    fills |= new() - a
steam = DR.dress(lay)
a = new()
S.knob(lay)
knob_all = new() - a
knob_turn = bpy.data.objects['knob_t']
knob_only = set(tree(knob_turn))
a = new()
for t in lay['trays']:
    S.lid(t)
lids = new() - a
a = new()
S.valance(lay)
val = new() - a
a = new()
S.alley(lay)
alley = new() - a
a = new()
lit = S.lights(lay)
lit_obs = new() - a
flames = bpy.data.objects['flames']
cam = S.make_camera(lay)
print('BUILT', round(time.time() - t0, 1), flush=True)


def cam_see(obs, on):
    for o in obs:
        o.visible_camera = on


def hide(obs, on):
    for o in obs:
        o.hide_render = on


shapes = [o for o in bpy.data.objects if o.type in ('MESH', 'CURVE', 'CURVES') and not (WH and o.name.startswith('window'))]          # 흰 부엌의 창틀은 벽에 그늘만 놓는다. 어느 그림에도 찍히지 않는다
hide(lids, True)

if 'fg' in what:
    cam_see(alley, False)
    cam_see(knob_only, False)
    flames.visible_camera = False           # 불꽃은 앱이 그린다. 빛만 남긴다
    top = float(opt('--top', str(lay.get('fgtop', 1.0))))
    for g in GROUPS:
        lit.only(g)
        exr(f'{out}/{key}_fg_{g}.exr', (0, 0, 1, top))
    cam_see(knob_only, True)
    cam_see(alley, True)
    flames.visible_camera = True

if 'knob' in what:
    bpy.context.view_layer.update()          # 손잡이만 구울 때는 카메라 자리가 아직 셈되지 않았다
    kx, ky = lay['knob']
    pts = [world_to_camera_view(L.scene(), cam, Vector((kx + 0.146 * math.cos(q), ky + 0.146 * math.sin(q), z))) for q in [i * math.pi / 8 for i in range(16)] for z in (0.0, 0.125)]
    box = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
    cam_see([o for o in shapes if o.name not in {k.name for k in knob_all}], False)
    for i in range(7):
        if WH:
            WH.press(knob_turn, i / 6)
        else:
            knob_turn.rotation_euler = (0, 0, S.R(-15 * i))
        for g in ('night', 'bulbs', 'flame'):
            lit.only(g)
            exr(f'{out}/{key}_knob_{i}_{g}.exr', box, samples=128)
    json.dump(box, open(f'{out}/{key}_knob.json', 'w'))
    knob_turn.rotation_euler = (0, 0, 0)
    cam_see(shapes, True)

if 'lids' in what:
    boxes = {}
    for t in lay['trays']:
        mine = [o for o in lids if o.name.startswith('lid_' + t['name'])]
        hide(lids, True)
        hide(mine, False)
        cam_see(shapes, False)
        cam_see(mine, True)
        pts = [world_to_camera_view(L.scene(), cam, Vector((t['x'] + sx * t['w'] * 0.54, t['y'] + sy * t['d'] * 0.54, z))) for sx in (-1, 1) for sy in (-1, 1) for z in (0.0, 0.16)]
        box = (max(0, min(p[0] for p in pts)), max(0, min(p[1] for p in pts)), min(1, max(p[0] for p in pts)), min(1, max(p[1] for p in pts)))
        boxes[t['name']] = box
        for g in ('night', 'bulbs'):
            lit.only(g)
            exr(f'{out}/{key}_lid_{t["name"]}_{g}.exr', box, samples=160)
    json.dump(boxes, open(f'{out}/{key}_lids.json', 'w'))
    hide(lids, True)
    cam_see(shapes, True)

for name in ('bowl', 'cup', 'board'):
    # 따로 움직이는 조각. 둘레의 되비침과 그늘을 받으며 저만 보인다
    if name not in what:
        continue
    a = new()
    if name == 'board':
        S.board(lay)
    else:
        getattr(S, name)()
    mine = [o for o in new() - a if o.type in ('MESH', 'CURVE')]
    hide(fills, name == 'board')            # 도마는 통 위에 놓인다. 솟은 떡과 파가 도마를 뚫고 그늘을 지우지 않게 치운다
    cam_see(shapes, False)
    hide(lids, True)
    bpy.context.view_layer.update()
    pts = [world_to_camera_view(L.scene(), cam, o.matrix_world @ Vector(c)) for o in mine for c in o.bound_box]
    box = [min(p[0] for p in pts) - 0.004, min(p[1] for p in pts) - 0.004, max(p[0] for p in pts) + 0.004, max(p[1] for p in pts) + 0.004]
    box = [max(0, box[0]), max(0, box[1]), min(1, box[2]), min(1, box[3])]
    for g in ('night', 'bulbs', 'flame'):
        lit.only(g)
        exr(f'{out}/{key}_{name}_{g}.exr', box, samples=spp)
    json.dump(box, open(f'{out}/{key}_{name}.json', 'w'))
    hide(mine, True)
    hide(fills, False)
    cam_see(shapes, True)

if 'spot' in what:
    # 주전자를 들어 올린 동안 드러나는 빈자리. 앱이 이 조각을 덮고 그 위에서 진짜 주전자를 움직인다
    mine = [o for o in shapes if o.name.startswith('kettle')]
    bpy.context.view_layer.update()
    pts = [world_to_camera_view(L.scene(), cam, o.matrix_world @ Vector(c)) for o in mine for c in o.bound_box]
    box = [max(0, min(p[0] for p in pts) - 0.020), max(0, min(p[1] for p in pts) - 0.150), min(1, max(p[0] for p in pts) + 0.062), min(1, max(p[1] for p in pts) + 0.012)]
    hide(mine, True)
    cam_see(alley, False)
    for g in ('night', 'bulbs', 'flame'):
        lit.only(g)
        exr(f'{out}/{key}_spot_{g}.exr', box, samples=spp)
    json.dump(box, open(f'{out}/{key}_spot.json', 'w'))
    hide(mine, False)
    cam_see(alley, True)

if 'bg' in what:
    # 골목: 조리대를 빼고 골목만, 렌즈의 흐림을 넣어서
    fg = [o for o in shapes if o not in alley and not o.name.startswith('window')]
    hide(fg, True)
    for m in ('MAT-bulbglass',):
        pass
    L.scene().render.film_transparent = False
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 5.0
    cam.data.dof.aperture_fstop = float(opt('--fstop', '0.45' if WH else '0.085'))
    lit.only(*(('night', 'bulbs') if WH else ('night',)))
    S.alley_dress(lay)
    half = tuple(v // 2 for v in RES)
    exr(f'{out}/{key}_bg_night.exr', (0, lay.get('bgbottom', 0.55), 1, 1), res=half, samples=spp * 2)
    cam.data.dof.use_dof = False
    hide(fg, False)
    hide(lids, True)
    L.scene().render.film_transparent = True

if 'wall' in what:
    # 하루를 마친 뒤 후기를 거는 벽: 창빛이 비스듬히 든 흰 종이만, 똑바로 마주 보고
    rest = [o for o in shapes if o not in alley]
    hide(rest, True)
    L.scene().render.film_transparent = False
    wc = bpy.data.cameras.new('WALL')
    wo = bpy.data.objects.new('WALL', wc)
    L.link(wo)
    wc.type, wc.ortho_scale = 'ORTHO', 3.4
    wo.location, wo.rotation_euler = (0.10, -5.0, 1.55), (math.pi / 2, 0, 0)
    L.scene().camera = wo
    lit.only('night', 'bulbs')
    exr(f'{out}/{key}_wall_night.exr', (0, 0, 1, 1), res=(1100, 1100), samples=spp)
    L.scene().camera = cam
    hide(rest, False)
    hide(lids, True)
    L.scene().render.film_transparent = True

if 'env' in what:
    # 냄비 자리에서 둘러본 둘레. 실시간 음식이 이것을 비춘다. 알전구는 앱이 따로 셈하니 뺀다
    hide([o for o in bpy.data.objects if o.name.startswith(('bulb', 'fil')) and o.type != 'LIGHT'], True)
    for o in bpy.data.objects:          # 넓은 빛은 음식의 윤기에 비치게 둘레 그림에 그대로 담는다
        if o.type == 'LIGHT' and o.data.type == 'AREA':
            o.visible_camera = True
    pc = bpy.data.cameras.new('PANO')
    po = bpy.data.objects.new('PANO', pc)
    L.link(po)
    pc.type = 'PANO'
    pc.panorama_type = 'EQUIRECTANGULAR'
    po.location = (S.PAN['x'], S.PAN['y'], S.PAN['floor'] + 0.118)
    po.rotation_euler = (math.pi / 2, 0, 0)
    L.scene().camera = po
    L.scene().render.film_transparent = False
    for g in GROUPS:
        lit.only(g)
        exr(f'{out}/{key}_env_{g}.exr', None, res=(512, 256), samples=512)
    L.scene().camera = cam

if 'meta' in what:
    P = S.PAN
    fil = [dict(at=[P_[0], P_[1], P_[2] - 0.005], power=[w * P_[3] / (4 * math.pi) for w in S.WARM]) for P_ in lay['bulbs']]
    json.dump(dict(cam=list(lay['cam']), aim=list(lay['aim']), fov=lay['fov'], res=list(lay['res']), pan=dict(P), ledge=dict(S.LEDGE), trays=lay['trays'], knob=lay['knob'], board=lay['board'], bowl=S.BOWL, cup=S.CUP, guest=dict(at=list(S.GUEST['loc']), k=S.GUEST['scale']), steam=steam, **(dict(skin='level') if WH else {}),
                   bulbs=fil, bulbR=0.050, fire=dict(at=[0.06, 1.30, 1.42], power=[c * 45 / (4 * math.pi) for c in (1.0, 0.36, 0.08)])),
              open(f'{out}/{key}_meta.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
if 'flames' in what:
    # 흔들리는 불꽃 여덟 장: 냄비 밑 틈에 보이는 자리만. 장면을 헐고 굽는 자리라 맨 끝에 둔다
    L.scene().camera = cam
    L.scene().render.film_transparent = True
    L.scene().render.resolution_x, L.scene().render.resolution_y = RES      # 둘레를 찍은 뒤면 크기가 달라져 있다
    bpy.context.view_layer.update()
    cam_see([o for o in shapes if o is not flames], True)
    lit.only('flame')
    me = flames.data
    P = S.PAN
    pts = [world_to_camera_view(L.scene(), cam, Vector((P['x'] + 0.52 * math.cos(q), P['y'] + 0.52 * math.sin(q), z))) for q in [i * math.pi / 12 for i in range(24)] for z in (-0.02, 0.24)]
    lo, hi = [min(p[i] for p in pts) for i in (0, 1)], [max(p[i] for p in pts) for i in (0, 1)]
    mid = world_to_camera_view(L.scene(), cam, Vector((0, P['y'] - 0.05, 0.22)))[1]
    box = (lo[0], lo[1], hi[0], mid)
    json.dump(box, open(f'{out}/{key}_flames.json', 'w'))
    lit.g['flame'] = []          # 불꽃 물건을 갈아 끼우니 묶음에서 뺀다
    for i in range(8):
        for o in [o for o in bpy.data.objects if o.name.startswith('flames')]:
            bpy.data.objects.remove(o)
        f = S.flames(i)
        lit.only('none')
        for o in shapes:
            try:
                o.is_holdout = True
            except ReferenceError:
                pass
        f.is_holdout = False
        exr(f'{out}/{key}_flames_{i}.exr', box, samples=64)
print('DONE', round(time.time() - t0, 1))
