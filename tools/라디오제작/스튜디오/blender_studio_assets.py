# SYNK 브리핑 영구 스튜디오 팩 생성기 (A4 v2 실사 심야 스튜디오 기반, Blender 5.3.0 Cycles OptiX + OIDN)
#
# 한 파일이 두 곳에서 돈다.
#   1) 시스템 파이썬(구동기):  python tools/라디오제작/스튜디오/blender_studio_assets.py [--check] [--only plates,wide,dolly]
#        [--blender <blender.exe>] [--plate-samples 112] [--dolly-samples 68] [--studio-dir <dir>] [--post-only]
#      → Blender를 백그라운드로 불러 아래 2)를 돌린 뒤, 결과 PNG를 JPEG·LED 델타·H.264로 마감한다.
#   2) Blender 안(굽기):  blender -b --factory-startup -P blender_studio_assets.py -- --bake <work_dir> [...]
#
# 만드는 것
#   저장소 plates/  plate_left.jpg · plate_right.jpg · plate_shared.jpg · studio_wide_dark.jpg (1920×1080, JPEG q95)
#                   led_left.png · led_right.png (마이크 받침 LED 발광 델타 크롭) · studio_layout.json · dolly_oled_rects.json
#   스튜디오 폴더   dolly_wide_to_lock.mp4 (150프레임 와이드 → 고정, H.264 CRF 14 yuv420p 30fps 무음)
#                   _work/ 중간 PNG (지워도 된다)
#   --only portrait (9:16 쇼츠, 따로 굽는다. 16:9 결과물과 studio_layout.json · dolly_oled_rects.json은 건드리지 않는다)
#                   plates/ plate_9x16_left.jpg · plate_9x16_right.jpg · plate_9x16_shared.jpg (1080×1920)
#                   led_9x16_left.png · led_9x16_right.png · studio_layout_9x16.json   (_work/geometry_9x16.json = 기하 검사)
#
# 기반: .tmp/synkbrief-3d-mockups/work/render_blender_a4_v2.py (유호님 승인 · GPT 맹검 통과본)의 공간·재질·조명·소품·마이크 배치.
# 바뀐 점: (1) f=150 고정 카메라 정면 수평 → OLED가 화면 안에서 정직사각형  (2) OLED는 문구 없는 딥 블랙 유리
#          (3) 정적 플레이트 5종 + 150프레임 돌리인 출력, 오디오 레벨 의존 제거
import json, math, os, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
W, H, FPS = 1920, 1080, 30
DOLLY_FRAMES = 150
SUBZ = (652, 875, 1268, 1080)          # 46px 자막 글자 상자(667..1253, 877..1018) + 여유
DEFAULT_STUDIO_DIR = os.environ.get("SYNK_RADIO_STUDIO_DIR") or "D:/SYNK_tools/synkbrief-studio"
DEFAULT_BLENDER = "D:/SYNK_tools/blender-5.3.0-windows-x64/blender.exe"

# 조명 상태(정적). led=마이크 온에어 링 Emission Strength, rim=림라이트 energy
STATES = {
    "plate_left":       {"cam": "lock", "ledL": 6.0,  "ledR": 0.0, "rimL": 70, "rimR": 0},
    "plate_left_peak":  {"cam": "lock", "ledL": 26.0, "ledR": 0.0, "rimL": 70, "rimR": 0},
    "plate_right":      {"cam": "lock", "ledL": 0.0, "ledR": 6.0,  "rimL": 0, "rimR": 70},
    "plate_right_peak": {"cam": "lock", "ledL": 0.0, "ledR": 26.0, "rimL": 0, "rimR": 70},
    "plate_shared":     {"cam": "lock", "ledL": 3.5, "ledR": 3.5, "rimL": 32, "rimR": 32},
    "studio_wide_dark": {"cam": "wide", "ledL": 0.0, "ledR": 0.0, "rimL": 0, "rimR": 0, "dark": True},
}


def argval(args, name, default=None, cast=str):
    return cast(args[args.index(name) + 1]) if name in args else default


try:
    import bpy  # noqa: F401
    IN_BLENDER = True
except ImportError:
    IN_BLENDER = False


# ════════════════════════════════════════════════════════════════════
#  2) Blender 안: 장면을 짓고 굽는다
# ════════════════════════════════════════════════════════════════════
def blender_main():
    import bpy, bmesh
    from mathutils import Vector
    from bpy_extras.object_utils import world_to_camera_view

    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    WORK = argval(args, "--bake")
    CHECK = "--check" in args
    ONLY = set(argval(args, "--only", "plates,wide,dolly").split(","))
    PLATE_SAMPLES = argval(args, "--plate-samples", 112, int)
    DOLLY_SAMPLES = argval(args, "--dolly-samples", 68, int)
    if WORK: os.makedirs(WORK, exist_ok=True)

    def hexrgb(h, a=1.0):
        h = h.lstrip("#"); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
        c = [x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4 for x in c]
        return (*c, a)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"; prefs.get_devices()
    for d in prefs.devices: d.use = (d.type == "OPTIX")
    print("DEVICES", [(d.name, d.type, d.use) for d in prefs.devices])
    cy = sc.cycles
    cy.device = "GPU"; cy.samples = PLATE_SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.018
    cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"; cy.denoising_prefilter = "ACCURATE"; cy.denoising_use_gpu = True
    cy.max_bounces = 8; cy.diffuse_bounces = 2; cy.glossy_bounces = 3; cy.transmission_bounces = 8; cy.transparent_max_bounces = 8
    cy.caustics_reflective = False; cy.caustics_refractive = False; cy.blur_glossy = 0.6
    cy.sample_clamp_indirect = 6.0
    cy.seed = 0; cy.use_animated_seed = False
    vl = sc.view_layers[0]; vl.use_pass_normal = True; vl.use_pass_diffuse_color = True
    sc.render.use_persistent_data = True
    sc.render.resolution_x = W; sc.render.resolution_y = H; sc.render.resolution_percentage = 100
    sc.render.fps = FPS; sc.frame_start = 1; sc.frame_end = DOLLY_FRAMES
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_depth = "8"; sc.render.image_settings.color_mode = "RGB"

    w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes.get("Background"); bg.inputs[0].default_value = (0.012, 0.011, 0.010, 1); bg.inputs[1].default_value = 0.3

    # ---------- 재질 도우미 ----------
    def mat(name, **kw):
        m = bpy.data.materials.new(name); m.use_nodes = True
        p = m.node_tree.nodes.get("Principled BSDF")
        for k, val in kw.items(): p.inputs[k].default_value = val
        return m, p
    def N_(nt, t, **props):
        n = nt.nodes.new(t)
        for k, val in props.items(): setattr(n, k, val)
        return n
    def L_(nt, a, b): nt.links.new(a, b)

    def wood_mat(name, cols, rough=(0.18, 0.32), scale=(0.07, 1.0, 1.0), coat=0.35, bump=0.12, direction="Y"):
        m, p = mat(name, **{"Coat Weight": coat, "Coat Roughness": 0.08, "Specular IOR Level": 0.55})
        nt = m.node_tree
        tc = N_(nt, "ShaderNodeTexCoord"); mp = N_(nt, "ShaderNodeMapping"); mp.inputs["Scale"].default_value = scale
        L_(nt, tc.outputs["Object"], mp.inputs[0])
        wv = N_(nt, "ShaderNodeTexWave", wave_type="BANDS", bands_direction=direction)
        wv.inputs["Scale"].default_value = 7.0; wv.inputs["Distortion"].default_value = 11.0; wv.inputs["Detail"].default_value = 6; wv.inputs["Detail Scale"].default_value = 2.2; wv.inputs["Detail Roughness"].default_value = 0.6
        L_(nt, mp.outputs[0], wv.inputs[0])
        nz = N_(nt, "ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 40; nz.inputs["Detail"].default_value = 8; nz.inputs["Roughness"].default_value = 0.62
        L_(nt, mp.outputs[0], nz.inputs[0])
        cr = N_(nt, "ShaderNodeValToRGB"); e = cr.color_ramp.elements
        e[0].position = 0.0; e[0].color = hexrgb(cols[0]); e[1].position = 1.0; e[1].color = hexrgb(cols[2])
        mid = e.new(0.55); mid.color = hexrgb(cols[1])
        mx = N_(nt, "ShaderNodeMix", data_type="FLOAT"); mx.inputs["Factor"].default_value = 0.35
        L_(nt, wv.outputs["Fac"], mx.inputs["A"]); L_(nt, nz.outputs["Fac"], mx.inputs["B"])
        L_(nt, mx.outputs["Result"], cr.inputs[0]); L_(nt, cr.outputs[0], p.inputs["Base Color"])
        rn = N_(nt, "ShaderNodeTexNoise"); rn.inputs["Scale"].default_value = 6; rn.inputs["Detail"].default_value = 3
        L_(nt, tc.outputs["Object"], rn.inputs[0])
        mr = N_(nt, "ShaderNodeMapRange"); mr.inputs["To Min"].default_value = rough[0]; mr.inputs["To Max"].default_value = rough[1]
        mr.inputs["From Min"].default_value = 0.3; mr.inputs["From Max"].default_value = 0.7
        L_(nt, rn.outputs["Fac"], mr.inputs["Value"]); L_(nt, mr.outputs["Result"], p.inputs["Roughness"])
        bp = N_(nt, "ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.002
        L_(nt, mx.outputs["Result"], bp.inputs["Height"]); L_(nt, bp.outputs[0], p.inputs["Normal"])
        return m

    def noise_mat(name, col, rough, metal=0.0, bump=0.05, nscale=300, aniso=0.0, rvar=0.06):
        m, p = mat(name, **{"Base Color": hexrgb(col), "Metallic": metal, "Anisotropic": aniso})
        nt = m.node_tree
        nz = N_(nt, "ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = nscale; nz.inputs["Detail"].default_value = 6
        bp = N_(nt, "ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.0005
        L_(nt, nz.outputs["Fac"], bp.inputs["Height"]); L_(nt, bp.outputs[0], p.inputs["Normal"])
        mr = N_(nt, "ShaderNodeMapRange"); mr.inputs["To Min"].default_value = rough - rvar; mr.inputs["To Max"].default_value = rough + rvar
        L_(nt, nz.outputs["Fac"], mr.inputs["Value"]); L_(nt, mr.outputs["Result"], p.inputs["Roughness"])
        return m

    def emis_mat(name, col, strength):
        return mat(name, **{"Base Color": (0.02, 0.02, 0.02, 1), "Emission Color": hexrgb(col), "Emission Strength": strength, "Roughness": 0.3})

    # ---------- 메쉬 도우미 ----------
    def finish(o, m=None, bevel=0.0, seg=3, smooth_=True, sub=0):
        if m: o.data.materials.append(m)
        if bevel > 0:
            b = o.modifiers.new("Bevel", "BEVEL"); b.width = bevel; b.segments = seg; b.limit_method = "ANGLE"; b.harden_normals = False
        if sub:
            s = o.modifiers.new("Sub", "SUBSURF"); s.levels = sub; s.render_levels = sub
        if smooth_:
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_smooth(); o.select_set(False)
            if bevel > 0 and not sub:
                o.modifiers.new("WN", "WEIGHTED_NORMAL").keep_sharp = True
        return o
    def box(loc, dims, m=None, bevel=0.0, seg=3, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object
        o.scale = dims; bpy.ops.object.transform_apply(scale=True)
        return finish(o, m, bevel, seg)
    def cyl(loc, r, h, m=None, bevel=0.0, seg=3, verts=64, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot); o = bpy.context.object
        return finish(o, m, bevel, seg)
    def cyl_between(p1, p2, r, m=None, verts=32, bevel=0.0):
        p1, p2 = Vector(p1), Vector(p2); d = p2 - p1
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(p1+p2)/2); o = bpy.context.object
        o.rotation_mode = "QUATERNION"; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
        return finish(o, m, bevel, 2)
    def sphere(loc, r, m=None, seg=48):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg//2, radius=r, location=loc); o = bpy.context.object
        return finish(o, m)
    def torus(loc, R, r, m=None, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=160, minor_segments=12, location=loc, rotation=rot)
        return finish(bpy.context.object, m)

    # ---------- 그룹 추적(검사용) ----------
    GROUPS = {}
    class grp:
        def __init__(s, name): s.name = name
        def __enter__(s): s.before = set(bpy.data.objects.keys())
        def __exit__(s, *a):
            new = [bpy.data.objects[k] for k in bpy.data.objects.keys() if k not in s.before]
            GROUPS.setdefault(s.name, []).extend(o for o in new if o.type == "MESH")

    # ---------- 재질(v2 그대로) ----------
    walnut = wood_mat("SmokedWalnut", ["#140c07", "#1d120b", "#2a1a10"], rough=(0.18, 0.32))
    slat_w = wood_mat("SlatWalnut", ["#0f0805", "#1f120a", "#33200f"], rough=(0.45, 0.6), scale=(1.0, 1.0, 0.1), coat=0.0, bump=0.2, direction="X")
    slat_d = wood_mat("SlatDeep", ["#0a0604", "#160d07", "#24160b"], rough=(0.5, 0.65), scale=(1.0, 1.0, 0.1), coat=0.0, bump=0.2, direction="X")
    felt = noise_mat("Felt", "#060606", 0.95, bump=0.25, nscale=900, rvar=0.03)
    gun = noise_mat("Gunmetal", "#2a2c30", 0.34, metal=1.0, bump=0.02, nscale=600, aniso=0.4)
    blkal = noise_mat("BlackAlu", "#0d0e10", 0.4, metal=1.0, bump=0.01, nscale=800)
    steel_m = noise_mat("BlackSteel", "#0b0b0c", 0.62, metal=0.85, bump=0.03, nscale=500, rvar=0.05)
    chrome = noise_mat("Steel", "#9a9da3", 0.18, metal=1.0, bump=0.005, nscale=900)
    rubber = noise_mat("Rubber", "#080808", 0.75, bump=0.1, nscale=500)
    leather = noise_mat("Leather", "#060403", 0.42, bump=0.25, nscale=220, rvar=0.06)
    leather.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.2
    paper = noise_mat("Paper", "#c9c4ba", 0.85, bump=0.08, nscale=400)
    floor_m = noise_mat("Concrete", "#141414", 0.6, bump=0.15, nscale=60, rvar=0.15)
    ceil_m = noise_mat("Ceil", "#0a0a0a", 0.9)
    matte = noise_mat("MatteBlack", "#070708", 0.55, bump=0.02, nscale=700)
    grill, gp = mat("Grill", **{"Base Color": hexrgb("#3a3c40"), "Metallic": 1.0, "Roughness": 0.42})
    nt = grill.node_tree
    tc = N_(nt, "ShaderNodeTexCoord"); vo = N_(nt, "ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = 260
    vo.feature = "DISTANCE_TO_EDGE"; L_(nt, tc.outputs["Object"], vo.inputs[0])
    cr = N_(nt, "ShaderNodeValToRGB"); cr.color_ramp.elements[0].position = 0.06; cr.color_ramp.elements[0].color = (0.004, 0.004, 0.004, 1)
    cr.color_ramp.elements[1].position = 0.12; cr.color_ramp.elements[1].color = hexrgb("#45474c")
    L_(nt, vo.outputs["Distance"], cr.inputs[0]); L_(nt, cr.outputs[0], gp.inputs["Base Color"])
    bp = N_(nt, "ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.6; bp.inputs["Distance"].default_value = 0.0008
    L_(nt, vo.outputs["Distance"], bp.inputs["Height"]); L_(nt, bp.outputs[0], gp.inputs["Normal"])
    glass, _ = mat("SmokeGlass", **{"Base Color": hexrgb("#c9ccd2"), "Transmission Weight": 1.0, "IOR": 1.5, "Roughness": 0.03})
    water, _ = mat("Water", **{"Base Color": hexrgb("#d8e2e8"), "Transmission Weight": 1.0, "IOR": 1.333, "Roughness": 0.0})

    # ---------- 공간 ----------
    box((0, 0, -0.05), (16, 16, 0.1), floor_m)
    box((0, 0, 3.75), (16, 16, 0.1), ceil_m)
    WALL_Y = 3.3
    box((0, WALL_Y + 0.34, 1.85), (12, 0.08, 3.8), felt)
    box((0, WALL_Y + 0.06, 1.85), (5.8, 0.08, 3.8), felt)
    def slats(x0, count, step, y, m, wid=0.062, dep=0.05):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x0, y, 1.85)); s = bpy.context.object
        s.scale = (wid, dep, 3.8); bpy.ops.object.transform_apply(scale=True); s.data.materials.append(m)
        bv = s.modifiers.new("Bevel", "BEVEL"); bv.width = 0.004; bv.segments = 2
        ar = s.modifiers.new("Arr", "ARRAY"); ar.count = count; ar.use_relative_offset = False; ar.use_constant_offset = True
        ar.constant_offset_displace = (step, 0, 0)
        return s
    slats(-2.83, 37, 0.157, WALL_Y - 0.03, slat_w)
    slats(-5.9, 13, 0.215, WALL_Y + 0.22, slat_d, wid=0.09, dep=0.07)
    slats(3.32, 13, 0.215, WALL_Y + 0.22, slat_d, wid=0.09, dep=0.07)
    for x in (-3.07, 3.07):
        box((x, WALL_Y - 0.05, 1.85), (0.34, 0.34, 3.8), steel_m, bevel=0.004)
        box((x, WALL_Y - 0.225, 1.85), (0.36, 0.012, 3.8), steel_m, bevel=0.002)
    box((0, WALL_Y - 0.25, 3.62), (12, 0.5, 0.1), ceil_m)
    box((-4.6, WALL_Y - 0.6, 0.22), (2.4, 0.5, 0.44), matte, bevel=0.01)

    # ---------- 대형 OLED 월 스크린: 문구 없는 딥 블랙 유리 ----------
    SW, SH = 3.0, 3.0*9/16; SCX, SCZ = 0.0, 1.66; SY = WALL_Y - 0.16
    box((SCX, SY + 0.03, SCZ), (SW + 0.06, 0.06, SH + 0.06), blkal, bevel=0.006)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(SCX, SY - 0.002, SCZ), rotation=(math.radians(90), 0, 0)); scr = bpy.context.object
    scr.scale = (SW, SH, 1); bpy.ops.object.transform_apply(scale=True)
    scrm, _ = mat("OLEDBlackGlass", **{"Base Color": hexrgb("#050608"), "Roughness": 0.08, "Specular IOR Level": 0.5,
                                         "Coat Weight": 0.25, "Coat Roughness": 0.04, "Emission Strength": 0.0})
    scr.data.materials.append(scrm)
    CORNERS = [Vector((SCX - SW/2, SY - 0.002, SCZ + SH/2)), Vector((SCX + SW/2, SY - 0.002, SCZ + SH/2)),
               Vector((SCX + SW/2, SY - 0.002, SCZ - SH/2)), Vector((SCX - SW/2, SY - 0.002, SCZ - SH/2))]   # TL TR BR BL

    # ---------- 토론 테이블 ----------
    TZ = 0.76
    table_top = box((0, -0.15, TZ - 0.03), (4.6, 2.3, 0.06), walnut, bevel=0.012, seg=5)
    box((0, 0.55, 0.36), (3.6, 0.06, 0.66), walnut, bevel=0.006)
    for x in (-1.9, 1.9): box((x, -0.15, 0.36), (0.06, 1.8, 0.66), walnut, bevel=0.006)
    box((0, -1.18, 0.36), (4.3, 0.05, 0.66), walnut, bevel=0.006)
    padL = box((-0.86, -0.26, TZ + 0.002), (0.58, 0.38, 0.004), leather, bevel=0.0018, seg=3, rot=(0, 0, math.radians(3)))
    padR = box((0.88, -0.30, TZ + 0.002), (0.54, 0.40, 0.004), leather, bevel=0.0018, seg=3, rot=(0, 0, math.radians(-2)))

    # ---------- 방송 마이크 2대(비대칭, v2 그대로) ----------
    led_mats = {}; led_rings = {}
    def microphone(side, led_col, base, p1h, knee, head, aim_to):
        base = Vector(base); knee = Vector(knee); head = Vector(head)
        cyl(base + Vector((0, 0, 0.012)), 0.10, 0.024, blkal, bevel=0.005, verts=96)
        cyl(base + Vector((0, 0, 0.026)), 0.03, 0.006, rubber, verts=48)
        lm, lp = emis_mat("LED_" + side, led_col, 0.0); led_mats[side] = lp
        led_rings[side] = torus(base + Vector((0, 0, 0.0035)), 0.104, 0.0028, lm)
        p0 = base + Vector((0, 0, 0.03)); p1 = p0 + Vector((0, 0, p1h))
        cyl_between(p0, p1, 0.011, blkal); sphere(p1, 0.02, gun)
        side_v = (knee - p1).cross(Vector((0, 0, 1))).normalized()
        for off in (-0.012, 0.012):
            o = side_v * off; cyl_between(p1 + o, knee + o, 0.0065, blkal)
        cyl_between(p1 + Vector((0, 0, 0.03)), knee + Vector((0, 0, -0.04)), 0.0022, chrome)
        sphere(knee, 0.019, gun)
        yk_top = head + Vector((0, 0, 0.085))
        side_v2 = (yk_top - knee).cross(Vector((0, 0, 1))).normalized()
        for off in (-0.01, 0.01):
            o = side_v2 * off; cyl_between(knee + o, yk_top + o, 0.0058, blkal)
        cyl_between(yk_top, yk_top + Vector((0, 0, -0.02)), 0.008, gun)
        pivot = bpy.data.objects.new("MicPivot" + side, None); sc.collection.objects.link(pivot); pivot.location = head
        aim = (Vector(aim_to) - head).normalized()
        pivot.rotation_mode = "QUATERNION"; pivot.rotation_quaternion = aim.to_track_quat("Y", "Z")
        parts = []
        parts.append(cyl((0, -0.035, 0), 0.034, 0.13, gun, bevel=0.004, verts=64, rot=(math.radians(90), 0, 0)))
        parts.append(cyl((0, -0.103, 0), 0.03, 0.012, blkal, bevel=0.003, verts=64, rot=(math.radians(90), 0, 0)))
        parts.append(cyl((0, -0.112, 0), 0.011, 0.01, chrome, verts=32, rot=(math.radians(90), 0, 0)))
        parts.append(torus((0, 0.03, 0), 0.0355, 0.0035, chrome, rot=(math.radians(90), 0, 0)))
        parts.append(cyl((0, 0.07, 0), 0.037, 0.08, grill, verts=96, rot=(math.radians(90), 0, 0)))
        gd = sphere((0, 0.11, 0), 0.037, grill, seg=64); gd.scale = (1, 0.45, 1); parts.append(gd)
        parts.append(torus((0, -0.098, 0), 0.031, 0.0016, chrome, rot=(math.radians(90), 0, 0)))
        for xx in (-0.046, 0.046):
            parts.append(box((xx, -0.03, 0.035), (0.006, 0.03, 0.08), blkal, bevel=0.002))
            parts.append(cyl((xx*1.18, -0.03, 0.0), 0.014, 0.012, gun, bevel=0.003, verts=48, rot=(0, math.radians(90), 0)))
            parts.append(cyl((xx*1.36, -0.03, 0.0), 0.009, 0.01, rubber, bevel=0.002, verts=24, rot=(0, math.radians(90), 0)))
        parts.append(box((0, -0.03, 0.076), (0.098, 0.03, 0.006), blkal, bevel=0.002))
        for o in parts: o.parent = pivot

    mR = {"base": (0.96, -0.26, TZ), "p1h": 0.19, "knee": (1.13, -0.44, 1.24), "head": (0.92, -0.58, 0.99), "aim": (0.45, -1.35, 1.12)}
    mL = {"base": (-1.04, -0.14, TZ), "p1h": 0.13, "knee": (-1.22, -0.27, 1.15), "head": (-1.02, -0.47, 0.96), "aim": (-0.55, -1.30, 1.10)}
    with grp("micR"): microphone("R", "#5AA8FF", mR["base"], mR["p1h"], mR["knee"], mR["head"], mR["aim"])
    with grp("micL"): microphone("L", "#F0AD3E", mL["base"], mL["p1h"], mL["knee"], mL["head"], mL["aim"])

    # ---------- 소품(v2 그대로) ----------
    def water_glass(x, y, h=0.11, fill=0.62):
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.036, depth=h, location=(x, y, TZ + h/2)); g = bpy.context.object
        bpy.ops.object.mode_set(mode="EDIT")
        bm = bmesh.from_edit_mesh(g.data); top = [f for f in bm.faces if f.normal.z > 0.9]; bmesh.ops.delete(bm, geom=top, context="FACES")
        bmesh.update_edit_mesh(g.data); bpy.ops.object.mode_set(mode="OBJECT")
        so = g.modifiers.new("Sol", "SOLIDIFY"); so.thickness = 0.0028; so.offset = -1
        finish(g, glass, bevel=0.001, seg=2)
        wh = h*fill; cyl((x, y, TZ + 0.004 + wh/2), 0.0328, wh, water, verts=96)
    with grp("glassL"): water_glass(-0.74, -0.34, 0.11, 0.62)
    with grp("glassR"): water_glass(0.63, -0.36, 0.10, 0.45)

    mixbody = noise_mat("MixerBody", "#040405", 0.36, bump=0.05, nscale=700)
    mixbody.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.25
    knob_m = noise_mat("Knob", "#141416", 0.38, metal=0.6, bump=0.02, nscale=1200)
    MXP = (-0.80, 0.12)
    with grp("mixer"):
        MX = Vector((0, 0, TZ))
        mixer = box(MX + Vector((0, 0, 0.022)), (0.30, 0.18, 0.044), mixbody, bevel=0.006, seg=4)
        mparts = []
        for i in range(4):
            for j in range(2):
                mparts.append(cyl(MX + Vector((-0.095 + i*0.048, -0.028 + j*0.055, 0.051)), 0.0115, 0.014, knob_m, bevel=0.002, verts=48))
        for i in range(10):     # 레벨 미터는 대기 상태(아주 희미한 점등)로 고정
            em, _ = emis_mat(f"Meter{i}", "#5AA8FF" if i < 8 else "#ff5a4a", 0.05)
            mparts.append(box(MX + Vector((0.12, -0.065 + i*0.0135, 0.0445)), (0.008, 0.008, 0.002), em))
        for o in mparts: o.parent = mixer
        mixer.location = (MXP[0], MXP[1], 0); mixer.rotation_euler = (0, 0, math.radians(12))

    with grp("note"):
        box((-1.00, -0.50, TZ + 0.006), (0.15, 0.21, 0.008), paper, bevel=0.0015, rot=(0, 0, math.radians(-17)))
        box((-1.00, -0.50, TZ + 0.0105), (0.148, 0.208, 0.0012), noise_mat("Cover", "#1a1a1c", 0.6), rot=(0, 0, math.radians(-17)))
        cyl_between((-0.88, -0.58, TZ + 0.0045), (-0.84, -0.41, TZ + 0.0045), 0.0045, chrome, verts=32)

    tabglass, _ = mat("TabletGlass", **{"Base Color": hexrgb("#050506"), "Roughness": 0.12, "Specular IOR Level": 0.45,
                                          "Emission Color": hexrgb("#9fb2c8"), "Emission Strength": 0.03})
    with grp("tablet"):
        piv = bpy.data.objects.new("TabPivot", None); sc.collection.objects.link(piv); piv.location = (0.66, -0.06, TZ)
        tp = []
        tp.append(box((0, 0.03, 0.006), (0.12, 0.10, 0.012), matte, bevel=0.003))
        tp.append(box((0, 0.065, 0.06), (0.02, 0.012, 0.11), matte, bevel=0.002, rot=(math.radians(-22), 0, 0)))
        tp.append(box((0, 0.025, 0.115), (0.25, 0.009, 0.175), blkal, bevel=0.003, rot=(math.radians(-22), 0, 0)))
        tp.append(box((0, 0.0205, 0.1165), (0.236, 0.001, 0.161), tabglass, rot=(math.radians(-22), 0, 0)))
        tp.append(box((0, -0.025, 0.017), (0.23, 0.012, 0.01), matte, bevel=0.002))
        for o in tp: o.parent = piv
        piv.rotation_euler = (0, 0, math.radians(-16))

    # ---------- 조명(v2 그대로, 값은 상태 함수가 정한다) ----------
    def light(name, kind, loc, energy, color=(1, 1, 1), size=1.0, size_y=None, rot=None, target=None, temp=None):
        L = bpy.data.lights.new(name, kind); L.energy = energy
        if temp:
            L.use_temperature = True; L.temperature = temp
        else:
            L.color = color[:3]
        if kind == "AREA":
            L.shape = "RECTANGLE"; L.size = size; L.size_y = size_y or size
        if kind == "SPOT":
            L.spot_size = math.radians(size); L.spot_blend = 0.85; L.shadow_soft_size = 0.05
        if kind == "POINT":
            L.shadow_soft_size = size
        o = bpy.data.objects.new(name, L); sc.collection.objects.link(o); o.location = loc
        if rot: o.rotation_euler = [math.radians(a) for a in rot]
        if target:
            t = bpy.data.objects.new(name + "_t", None); sc.collection.objects.link(t); t.location = target
            c = o.constraints.new("TRACK_TO"); c.target = t
        return o, L

    key, keyL = light("Key", "AREA", (0, -0.4, 3.45), 240, size=2.2, size_y=1.1, temp=4300)
    keyL.spread = math.radians(70)
    # 키라이트는 OLED에 직접 맺히지 않게 둔다(v2와 같음). 유리에는 위쪽 코브·벽빛의 은은한 반사만 남는다.
    nolink = bpy.data.collections.new("KeyRecv"); nolink.objects.link(scr)
    key.light_linking.receiver_collection = nolink
    for c in nolink.collection_objects: c.light_linking.link_state = "EXCLUDE"
    washes = []
    for i in range(9):
        x = -4.4 + i*1.1
        o, L = light(f"Wash{i}", "SPOT", (x, WALL_Y - 0.32, 3.52), 80 if abs(x) < 3 else 55, size=70, target=(x, WALL_Y, 0.4), temp=2700)
        washes.append((L, L.energy))
    under, underL = light("Under", "AREA", (0, 1.4, 0.05), 22, size=3.6, size_y=0.3, rot=(180, 0, 0), temp=2700)
    hearth, hearthL = light("Hearth", "AREA", (-4.2, WALL_Y - 0.9, 0.5), 150, size=1.4, size_y=0.5, target=(-3.7, WALL_Y + 0.2, 1.1), temp=2200)
    hglow, hglowL = light("HearthGlow", "POINT", (-4.3, WALL_Y - 0.35, 0.55), 26, size=0.35, temp=2000)
    rimR, rimRL = light("RimR", "AREA", (2.6, 1.2, 1.9), 0, size=1.0, size_y=0.6, target=(0.8, -0.1, 1.0))
    rimL, rimLL = light("RimL", "AREA", (-2.6, 1.2, 1.9), 0, size=1.0, size_y=0.6, target=(-0.8, -0.1, 1.0))
    rimRL.color = (0.62, 0.78, 1.0); rimLL.color = (1.0, 0.72, 0.42)
    rim_rx = bpy.data.collections.new("RimRecv"); rim_rx.objects.link(table_top)
    for o in (rimR, rimL): o.light_linking.receiver_collection = rim_rx
    for c in rim_rx.collection_objects: c.light_linking.link_state = "EXCLUDE"
    apron, apronL = light("Apron", "AREA", (0, -2.6, 0.30), 4.5, size=4.2, size_y=0.5, target=(0, -1.18, 0.42), temp=3000)
    fillF, fillL = light("Fill", "AREA", (0, -4.6, 1.6), 28, size=2.0, size_y=1.0, target=(0, 0, 0.9), temp=5200)
    fillF.light_linking.receiver_collection = nolink

    def apply_state(st):
        dark = st.get("dark", False)
        led_mats["L"].inputs["Emission Strength"].default_value = st["ledL"]
        led_mats["R"].inputs["Emission Strength"].default_value = st["ledR"]
        rimLL.energy = st["rimL"]; rimRL.energy = st["rimR"]
        keyL.energy = 0 if dark else 240
        for L, e in washes: L.energy = e * (0.18 if dark else 1.0)
        underL.energy = 22 * (0.18 if dark else 1.0)
        apronL.energy = 0 if dark else 4.5
        fillL.energy = 0 if dark else 28
        hearthL.energy = 150 * (0.55 if dark else 1.0); hglowL.energy = 26 * (0.55 if dark else 1.0)

    # ---------- 카메라: 38mm f/5.6 ----------
    cam_d = bpy.data.cameras.new("Cam"); cam_d.lens = 38; cam_d.sensor_width = 36; cam_d.sensor_fit = "HORIZONTAL"
    cam_d.dof.use_dof = True; cam_d.dof.aperture_fstop = 5.6; cam_d.dof.aperture_blades = 9; cam_d.dof.aperture_rotation = 0.3
    cam = bpy.data.objects.new("Cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
    tgt = bpy.data.objects.new("Tgt", None); sc.collection.objects.link(tgt)
    tc_ = cam.constraints.new("TRACK_TO"); tc_.target = tgt; tc_.track_axis = "TRACK_NEGATIVE_Z"; tc_.up_axis = "UP_Y"
    focus = bpy.data.objects.new("Focus", None); sc.collection.objects.link(focus); focus.location = (0.0, 0.55, 1.15)
    cam_d.dof.focus_object = focus
    # 고정 클로즈업: 정면 수평(카메라 높이 = 겨냥 높이, x = 0) → 벽과 나란한 OLED가 정직사각형으로 맺힌다
    WIDE = Vector((-0.18, -5.25, 1.44)); LOCK = Vector((0.0, -3.15, 1.38)); TGT = Vector((0.0, WALL_Y, 1.38))
    tgt.location = TGT
    def cam_at(f):          # f = 1..150, f=150에서 정확히 LOCK
        u = min(1.0, max(0.0, (f - 1) / (DOLLY_FRAMES - 1))); e = 1 - (1 - u)**3
        return WIDE.lerp(LOCK, e)

    def px(p):
        c = world_to_camera_view(sc, cam, p); return (c.x * W, (1 - c.y) * H, c.z)
    def quad_now():
        bpy.context.view_layer.update(); return [px(p)[:2] for p in CORNERS]
    def inside(q, x, y, m=0.0):
        for i in range(4):
            (x1, y1), (x2, y2) = q[i], q[(i+1) % 4]
            if ((x2-x1)*(y-y1) - (y2-y1)*(x-x1)) / math.hypot(x2-x1, y2-y1) < m: return False
        return True
    def obj_px(objs):
        dg = bpy.context.evaluated_depsgraph_get(); pts = []
        for o in objs:
            oe = o.evaluated_get(dg); me = oe.to_mesh(); mw = oe.matrix_world
            pts += [px(mw @ v.co)[:2] for v in me.vertices]; oe.to_mesh_clear()
        return pts
    def bbox(pts):
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        return [min(xs), min(ys), max(xs), max(ys)]
    def rect_of(q):
        xs = [p[0] for p in q]; ys = [p[1] for p in q]
        return [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]

    # ---------- 고정 카메라 기하 검사 ----------
    cam.location = LOCK
    q = quad_now()
    rect_err = {"dyTop": abs(q[0][1] - q[1][1]), "dyBottom": abs(q[3][1] - q[2][1]),
                "dxLeft": abs(q[0][0] - q[3][0]), "dxRight": abs(q[1][0] - q[2][0])}
    hits = {}
    for g, objs in GROUPS.items():
        pts = obj_px(objs)
        n_sub = sum(1 for x, y in pts if SUBZ[0] <= x <= SUBZ[2] and SUBZ[1] <= y <= SUBZ[3])
        n_scr = sum(1 for x, y in pts if inside(q, x, y, -6))
        hits[g] = {"bbox": [round(v, 1) for v in bbox(pts)], "inSubtitleZone": n_sub, "inOled": n_scr}
    led_proj = {s: [round(v, 2) for v in bbox(obj_px([led_rings[s]]))] for s in ("L", "R")}
    geo = {"quadLock": [[round(x, 4), round(y, 4)] for x, y in q], "rectLock": [round(v, 4) for v in rect_of(q)],
           "rectError": {k: round(v, 5) for k, v in rect_err.items()}, "ledProj": led_proj, "groups": hits}
    print("LOCK_GEO", json.dumps(geo))
    # 돌리 프레임별 OLED 꼭짓점
    dolly = []
    for f in range(1, DOLLY_FRAMES + 1):
        cam.location = cam_at(f); qq = quad_now()
        dolly.append({"quad": [[round(x, 3), round(y, 3)] for x, y in qq], "rect": [round(v, 3) for v in rect_of(qq)]})
    worst = {}
    for f in range(1, DOLLY_FRAMES + 1, 4):
        cam.location = cam_at(f); qq = quad_now()
        for g, objs in GROUPS.items():
            pts = obj_px(objs)
            n = sum(1 for x, y in pts if SUBZ[0] <= x <= SUBZ[2] and SUBZ[1] <= y <= SUBZ[3])
            m = sum(1 for x, y in pts if inside(qq, x, y, -6))
            if n or m: worst.setdefault(g, []).append((f, n, m))
    geo["dollyHits"] = worst
    print("DOLLY_HITS", json.dumps(worst) if worst else "none")
    if WORK:
        json.dump({"lock": geo, "dolly": dolly, "wideCam": list(WIDE), "lockCam": list(LOCK), "target": list(TGT)},
                  open(os.path.join(WORK, "geometry.json"), "w"), indent=1)

    # ---------- 9:16 세로 플레이트(--only portrait) ----------
    # 16:9 검사·굽기가 모두 끝난 뒤에만 장면을 세로용으로 바꾼다. 그래서 16:9 결과는 portrait 유무와 관계없이 같다.
    PW, PH = 1080, 1920
    PORTRAIT_SUBZ = (120, 1165, 960, 1525)     # 쇼츠 자막 안전 영역(x0, y0, x1, y1)
    PORTRAIT_LOCK = Vector((0.0, -3.45, 1.38)); PORTRAIT_TGT = Vector((0.0, WALL_Y, 1.38))
    PORTRAIT_OLED_CY = 500.0                   # OLED 중심 y(px). 높이 538px → 위 231 · 아래 769
    PORTRAIT_SHOTS = ("portrait_shared", "portrait_left", "portrait_left_peak", "portrait_right", "portrait_right_peak")

    def bake_portrait(render):
        if cam.animation_data: cam.animation_data_clear()      # 돌리 키프레임이 세로 카메라를 끌고 가지 않게
        sc.frame_set(1)
        sc.render.resolution_x = PW; sc.render.resolution_y = PH; sc.render.resolution_percentage = 100
        cam_d.lens = 70; cam_d.sensor_width = 36; cam_d.sensor_fit = "HORIZONTAL"; cam_d.dof.aperture_fstop = 5.6
        cam_d.shift_x = 0.0; cam_d.shift_y = 0.0
        cam.location = PORTRAIT_LOCK; tgt.location = PORTRAIT_TGT    # 높이 같고 x = 0 → 벽과 평행, OLED 정직사각형
        focus.location = (0.0, 0.0, 1.05)                              # 마이크(2.9m)와 OLED(6.6m) 사이에 초점

        # 책상: 세로 화각은 발치까지 내려다보므로 상판을 카메라 앞까지 늘린 판으로 바꾼다(앞쪽은 월넛 결만 깔린다)
        table_top.hide_render = True
        ptop = box((0, -0.95, TZ - 0.03), (4.6, 3.9, 0.06), walnut, bevel=0.012, seg=5)
        rim_rx.objects.link(ptop)
        for c in rim_rx.collection_objects: c.light_linking.link_state = "EXCLUDE"

        # 방송 마이크 2대: 팔을 낮춰 OLED 아래 ~ 자막 위(y ≈ 820..1145)에 좌우로 세운다
        for g in ("micL", "micR"):
            for o in GROUPS.pop(g, []): o.hide_render = True
        with grp("micL"): microphone("L", "#F0AD3E", (-0.53, -0.52, TZ), 0.12, (-0.66, -0.64, 1.05), (-0.47, -0.84, 0.93), (-0.20, -1.70, 1.00))
        with grp("micR"): microphone("R", "#5AA8FF", (0.54, -0.56, TZ), 0.14, (0.66, -0.70, 1.07), (0.48, -0.90, 0.94), (0.22, -1.72, 1.01))

        # 소품: 가운데 자막 자리를 비우고 마이크 뒤·옆으로 정돈한다
        def roots(objs):
            out = []
            for o in objs:
                while o.parent: o = o.parent
                if o not in out: out.append(o)
            return out
        def move_group(g, dx, dy):
            for r in roots(GROUPS.get(g, [])): r.location.x += dx; r.location.y += dy
        move_group("glassL", 0.52, -0.16)       # (-0.74, -0.34) → (-0.22, -0.50)
        move_group("glassR", -0.39, -0.18)      # (0.63, -0.36) → (0.24, -0.54)
        move_group("note", 0.30, 0.32)          # (-1.00, -0.50) → (-0.70, -0.18)
        move_group("tablet", -0.26, 0.08)       # (0.66, -0.06) → (0.40, 0.02)
        # 세로 구도에서는 천장 소프트박스가 보조 태블릿 유리에 흰 덩어리로 반사되지 않게 무광 반사방지 화면으로 바꾼다.
        tb_bsdf = next((n for n in tabglass.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if tb_bsdf:
            tb_bsdf.inputs["Roughness"].default_value = 0.68
            tb_bsdf.inputs["Specular IOR Level"].default_value = 0.12
            tb_bsdf.inputs["Emission Strength"].default_value = 0.0
        mixer.location = (0.0, 0.10, 0); mixer.rotation_euler = (0, 0, 0)
        # box()의 transform_apply가 위치까지 메쉬에 굽기 때문에 패드 location은 「옮길 거리」다(마이크 받침 바로 아래로 배치)
        padL.location = (0.36, -0.26, 0.0); padR.location = (-0.36, -0.26, 0.0)   # → (-0.50, -0.52) · (0.52, -0.56)
        GROUPS["padL"] = [padL]; GROUPS["padR"] = [padR]
        for nm, x in (("RimL_t", -0.5), ("RimR_t", 0.5)):
            t = bpy.data.objects.get(nm)
            if t: t.location = (x, -0.62, 1.0)

        def ppx(p):
            c = world_to_camera_view(sc, cam, p); return (c.x * PW, (1 - c.y) * PH, c.z)
        def pquad():
            bpy.context.view_layer.update(); return [ppx(p)[:2] for p in CORNERS]
        def pobj_px(objs):
            dg = bpy.context.evaluated_depsgraph_get(); pts = []
            for o in objs:
                oe = o.evaluated_get(dg); me = oe.to_mesh(); mw = oe.matrix_world
                pts += [ppx(mw @ v.co)[:2] for v in me.vertices]; oe.to_mesh_clear()
            return pts

        # shift_y는 Blender가 어느 변을 기준으로 삼든 상관없이 실측(world_to_camera_view)으로 OLED 중심을 맞춘다(할선법)
        def oled_cy(s):
            cam_d.shift_y = s; q = pquad(); return sum(p[1] for p in q) / 4
        s0, s1 = 0.0, -0.1
        y0, y1 = oled_cy(s0), oled_cy(s1)
        for _ in range(8):
            if abs(y1 - PORTRAIT_OLED_CY) < 1e-4 or y1 == y0: break
            s2 = s1 + (PORTRAIT_OLED_CY - y1) * (s1 - s0) / (y1 - y0)
            s0, y0 = s1, y1
            s1, y1 = s2, oled_cy(s2)
        cam_d.shift_y = s1

        q = pquad()
        rect_err = {"dyTop": abs(q[0][1] - q[1][1]), "dyBottom": abs(q[3][1] - q[2][1]),
                    "dxLeft": abs(q[0][0] - q[3][0]), "dxRight": abs(q[1][0] - q[2][0])}
        hits = {}
        for g, objs in GROUPS.items():
            objs = [o for o in objs if not o.hide_render]
            if not objs: continue
            pts = pobj_px(objs)
            n_sub = sum(1 for x, y in pts if PORTRAIT_SUBZ[0] <= x <= PORTRAIT_SUBZ[2] and PORTRAIT_SUBZ[1] <= y <= PORTRAIT_SUBZ[3])
            n_scr = sum(1 for x, y in pts if inside(q, x, y, -6))
            hits[g] = {"bbox": [round(v, 1) for v in bbox(pts)], "inSubtitleZone": n_sub, "inOled": n_scr}
        led_proj = {s: [round(v, 2) for v in bbox(pobj_px([led_rings[s]]))] for s in ("L", "R")}
        pgeo = {"width": PW, "height": PH, "shiftY": round(cam_d.shift_y, 6), "lens": cam_d.lens,
                "camera": list(PORTRAIT_LOCK), "target": list(PORTRAIT_TGT), "subtitleZone": list(PORTRAIT_SUBZ),
                "quadLock": [[round(x, 4), round(y, 4)] for x, y in q], "rectLock": [round(v, 4) for v in rect_of(q)],
                "rectError": {k: round(v, 5) for k, v in rect_err.items()}, "ledProj": led_proj, "groups": hits}
        print("PORTRAIT_GEO", json.dumps(pgeo))
        bad = {g: h for g, h in hits.items() if h["inOled"] or h["inSubtitleZone"]}
        print("PORTRAIT_HITS", json.dumps(bad) if bad else "none", flush=True)
        if WORK:
            json.dump(pgeo, open(os.path.join(WORK, "geometry_9x16.json"), "w"), indent=1)
        if not render:
            return
        for name in PORTRAIT_SHOTS:
            apply_state(STATES["plate_" + name.split("_", 1)[1]])
            cy.samples = PLATE_SAMPLES
            sc.render.filepath = os.path.join(WORK, name + ".png"); t0 = time.time()
            bpy.ops.render.render(write_still=True); print("STILL", name, PLATE_SAMPLES, round(time.time() - t0, 1), "s", flush=True)

    if CHECK or not WORK:
        if "portrait" in ONLY: bake_portrait(render=False)
        return

    def render_still(name, samples):
        cy.samples = samples
        sc.render.filepath = os.path.join(WORK, name + ".png"); t0 = time.time()
        bpy.ops.render.render(write_still=True); print("STILL", name, samples, round(time.time() - t0, 1), "s", flush=True)

    if "plates" in ONLY:
        cam.location = LOCK
        for name in ("plate_shared", "plate_left", "plate_left_peak", "plate_right", "plate_right_peak"):
            apply_state(STATES[name]); render_still(name, PLATE_SAMPLES)
    if "wide" in ONLY:
        cam.location = cam_at(1); apply_state(STATES["studio_wide_dark"]); render_still("studio_wide_dark", PLATE_SAMPLES)
    if "dolly" in ONLY:
        apply_state(STATES["plate_shared"]); cy.samples = DOLLY_SAMPLES
        for f in range(1, DOLLY_FRAMES + 1):
            cam.location = cam_at(f); cam.keyframe_insert("location", frame=f)
        act = cam.animation_data.action
        try:
            fcs = act.layers[0].strips[0].channelbag(act.slots[0]).fcurves
        except Exception:
            fcs = act.fcurves
        for fc in fcs:
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
        os.makedirs(os.path.join(WORK, "dolly"), exist_ok=True)
        sc.render.filepath = os.path.join(WORK, "dolly", "")
        t0 = time.time(); bpy.ops.render.render(animation=True); print("DOLLY", DOLLY_SAMPLES, round(time.time() - t0, 1), "s", flush=True)
    if "portrait" in ONLY:
        bake_portrait(render=True)


# ════════════════════════════════════════════════════════════════════
#  1) 시스템 파이썬: Blender 구동 + 마감(JPEG · LED 델타 · H.264 · 배치 JSON)
# ════════════════════════════════════════════════════════════════════
def driver_main():
    import shutil, subprocess
    import numpy as np
    from PIL import Image

    args = sys.argv[1:]
    studio_dir = argval(args, "--studio-dir", DEFAULT_STUDIO_DIR)
    blender = argval(args, "--blender", os.environ.get("BLENDER") or DEFAULT_BLENDER)
    only = argval(args, "--only", "plates,wide,dolly")
    plate_samples = argval(args, "--plate-samples", 112, int)
    dolly_samples = argval(args, "--dolly-samples", 68, int)
    ffmpeg = argval(args, "--ffmpeg", os.environ.get("FFMPEG") or "ffmpeg")
    check = "--check" in args
    work = os.path.join(studio_dir, "_work")
    plates = os.path.join(HERE, "plates")
    os.makedirs(work, exist_ok=True); os.makedirs(plates, exist_ok=True)

    if "--post-only" not in args:
        cmd = [blender, "-b", "--factory-startup", "-P", os.path.abspath(__file__), "--", "--bake", work,
               "--only", only, "--plate-samples", str(plate_samples), "--dolly-samples", str(dolly_samples)]
        if check: cmd.append("--check")
        print("BLENDER", " ".join(cmd), flush=True)
        t0 = time.time()
        r = subprocess.run(cmd)
        print("BLENDER_DONE", r.returncode, round(time.time() - t0, 1), "s", flush=True)
        if r.returncode != 0: sys.exit(r.returncode)
        if check: return

    load = lambda n: np.asarray(Image.open(os.path.join(work, n + ".png")).convert("RGB"))

    def save_jpg(arr, name):
        Image.fromarray(arr).save(os.path.join(plates, name), quality=95, subsampling=0, optimize=True)

    def led_delta(peak, base, proj, pad_search=160, pad=10, thr=3, W=W, H=H):   # W·H 기본값 = 16:9
        d = np.clip(peak.astype(np.int16) - base.astype(np.int16), 0, 255)
        d[d < thr] = 0                                  # 디노이즈 미세 차이는 버린다
        x0, y0, x1, y1 = proj
        sx0, sy0 = max(0, int(x0) - pad_search), max(0, int(y0) - pad_search)
        sx1, sy1 = min(W, int(math.ceil(x1)) + pad_search), min(H, int(math.ceil(y1)) + pad_search)
        win = d[sy0:sy1, sx0:sx1]
        ys, xs = np.nonzero(win.max(axis=2) >= 6)
        if len(xs) == 0: raise SystemExit("LED 델타가 비었습니다: 피크 플레이트를 확인하세요.")
        cx0, cy0 = max(0, sx0 + xs.min() - pad), max(0, sy0 + ys.min() - pad)
        cx1, cy1 = min(W, sx0 + xs.max() + 1 + pad), min(H, sy0 + ys.max() + 1 + pad)
        crop = d[cy0:cy1, cx0:cx1].astype(np.uint8)
        outside = d.copy(); outside[cy0:cy1, cx0:cx1] = 0
        return crop, [int(cx0), int(cy0), int(cx1 - cx0), int(cy1 - cy0)], int((outside.max(axis=2) >= 6).sum())

    only_set = set(only.split(","))
    if only_set & {"plates", "wide", "dolly"}:     # portrait만 요청하면 16:9 배치·돌리 JSON을 건드리지 않는다
        geo = json.load(open(os.path.join(work, "geometry.json")))
        layout_path = os.path.join(plates, "studio_layout.json")
        layout = json.load(open(layout_path)) if os.path.exists(layout_path) else {}
        rx, ry, rw, rh = geo["lock"]["rectLock"]
        layout.update({
            "schema": "synkbrief-studio-layout/v1", "width": W, "height": H,
            "oledRect": [int(round(rx)), int(round(ry)), int(round(rx + rw)) - int(round(rx)), int(round(ry + rh)) - int(round(ry))],
            "oledRectExact": [round(rx, 3), round(ry, 3), round(rw, 3), round(rh, 3)],
            "oledQuad": geo["lock"]["quadLock"],
            "dollyFrames": DOLLY_FRAMES, "introDurationSec": 7.2, "introXfadeSec": 0.45, "introOffsetSec": 6.75,
            "fps": FPS,
            "plates": {"left": "plate_left.jpg", "right": "plate_right.jpg", "shared": "plate_shared.jpg", "introBackground": "studio_wide_dark.jpg"},
            "ledMasks": {"left": "led_left.png", "right": "led_right.png", "blend": "base + delta * rms (0..1), 더하기"},
            "dolly": {"file": "dolly_wide_to_lock.mp4", "rects": "dolly_oled_rects.json", "lastFrameMatches": "plate_shared.jpg"},
            "samples": {"plates": plate_samples, "dolly": dolly_samples},
        })

        if "plates" in only:
            for n in ("plate_left", "plate_right", "plate_shared"): save_jpg(load(n), n + ".jpg")
            for side, key in (("left", "L"), ("right", "R")):
                crop, rect, stray = led_delta(load(f"plate_{side}_peak"), load(f"plate_{side}"), geo["lock"]["ledProj"][key])
                Image.fromarray(crop).save(os.path.join(plates, f"led_{side}.png"), optimize=True)
                layout[f"led{side.capitalize()}Rect"] = rect
                print("LED", side, rect, "crop밖 잔여 화소", stray)
        if "wide" in only:
            save_jpg(load("studio_wide_dark"), "studio_wide_dark.jpg")

        json.dump({"schema": "synkbrief-studio-dolly-rects/v1", "width": W, "height": H, "fps": FPS, "frames": DOLLY_FRAMES,
                   "order": "frame index 0..149, rect=[x,y,w,h] (꼭짓점 상자), quad=TL,TR,BR,BL",
                   "rects": [d["rect"] for d in geo["dolly"]], "quads": [d["quad"] for d in geo["dolly"]]},
                  open(os.path.join(plates, "dolly_oled_rects.json"), "w"), separators=(",", ":"))

        if "dolly" in only:
            ddir = os.path.join(work, "dolly"); shared = load("plate_shared").astype(np.float32)
            fin = os.path.join(work, "dolly_final"); os.makedirs(fin, exist_ok=True)
            # 마지막 8프레임은 고정 플레이트(112샘플)로 부드럽게 넘겨 f=150이 plate_shared와 같은 그림이 되게 한다
            # (카메라 이동량이 f≥143에서 0.1px 미만이라 겹침 번짐이 없다)
            for f in range(1, DOLLY_FRAMES + 1):
                src = os.path.join(ddir, f"{f:04d}.png")
                k = 0.0 if f <= 142 else (f - 142) / 8.0
                if k <= 0: shutil.copyfile(src, os.path.join(fin, f"{f:04d}.png")); continue
                a = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
                Image.fromarray(np.clip(a * (1 - k) + shared * k + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(fin, f"{f:04d}.png"))
            out = os.path.join(studio_dir, "dolly_wide_to_lock.mp4")
            subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(FPS), "-start_number", "1",
                            "-protocol_whitelist", "file,pipe", "-i", os.path.join(fin, "%04d.png"),
                            "-frames:v", str(DOLLY_FRAMES), "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p",
                            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
                            "-r", str(FPS), "-an", "-movflags", "+faststart", out], check=True)
            print("DOLLY_MP4", out)

        json.dump(layout, open(layout_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("LAYOUT", json.dumps({k: layout[k] for k in ("oledRect", "ledLeftRect", "ledRightRect") if k in layout}))
        print("RECT_ERROR", geo["lock"]["rectError"])

    if "portrait" in only_set:
        PW, PH = 1080, 1920
        pgeo = json.load(open(os.path.join(work, "geometry_9x16.json")))
        for side in ("left", "right", "shared"):
            Image.fromarray(load(f"portrait_{side}")).save(os.path.join(plates, f"plate_9x16_{side}.jpg"), quality=93, optimize=True)
        play_path = os.path.join(plates, "studio_layout_9x16.json")
        play = json.load(open(play_path, encoding="utf-8")) if os.path.exists(play_path) else {}
        rx, ry, rw, rh = pgeo["rectLock"]
        play.update({
            "schema": "synkbrief-studio-layout-9x16/v1", "width": PW, "height": PH,
            "oledRect": [int(round(rx)), int(round(ry)), int(round(rx + rw)) - int(round(rx)), int(round(ry + rh)) - int(round(ry))],
            "oledRectExact": [round(rx, 3), round(ry, 3), round(rw, 3), round(rh, 3)],
            "oledQuad": pgeo["quadLock"],
            "fps": FPS,
            "plates": {"left": "plate_9x16_left.jpg", "right": "plate_9x16_right.jpg", "shared": "plate_9x16_shared.jpg"},
            "ledMasks": {"left": "led_9x16_left.png", "right": "led_9x16_right.png", "blend": "base + delta * rms (0..1), 더하기"},
            "samples": {"plates": plate_samples},
        })
        for side, key in (("left", "L"), ("right", "R")):
            crop, rect, stray = led_delta(load(f"portrait_{side}_peak"), load(f"portrait_{side}"), pgeo["ledProj"][key], W=PW, H=PH)
            Image.fromarray(crop).save(os.path.join(plates, f"led_9x16_{side}.png"), optimize=True)
            play[f"led{side.capitalize()}Rect"] = rect
            print("LED_9x16", side, rect, "crop밖 잔여 화소", stray)
        json.dump(play, open(play_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("LAYOUT_9x16", json.dumps({k: play[k] for k in ("oledRect", "ledLeftRect", "ledRightRect") if k in play}))
        print("RECT_ERROR_9x16", pgeo["rectError"])
        bad = {g: h for g, h in pgeo["groups"].items() if h["inOled"] or h["inSubtitleZone"]}
        print("PORTRAIT_HITS", json.dumps(bad, ensure_ascii=False) if bad else "none")


if __name__ == "__main__":
    blender_main() if IN_BLENDER else driver_main()
