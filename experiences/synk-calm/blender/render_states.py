import bpy
import math
import os
from mathutils import Vector

OUT_DIR = r"C:\Users\q1212\Documents\SYNK-appsscript\experiences\synk-calm\assets"
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene(w=1600, h=1000, samples=104, exposure=0.25):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type in ('OPTIX', 'CUDA'))
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 10
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = 92
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = exposure
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    return scene


def set_world(color, strength=0.4):
    world = bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (*color, 1.0)
    bg.inputs[1].default_value = strength
    return world


def make_camera(loc, target=(0, 0, 1.0), lens=42, dof_dist=None, fstop=2.8):
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = lens
    if dof_dist is not None:
        cam_data.dof.use_dof = True
        cam_data.dof.focus_distance = dof_dist
        cam_data.dof.aperture_fstop = fstop
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = loc
    direction = Vector((target[0] - loc[0], target[1] - loc[1], target[2] - loc[2]))
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam_obj
    return cam_obj


def add_area_light(name, loc, target, energy, size, color=(1, 1, 1), shadow=True, spread_deg=None, hide_cam=True, hide_glossy=False):
    ldata = bpy.data.lights.new(name, type='AREA')
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    if spread_deg is not None:
        ldata.spread = math.radians(spread_deg)
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = loc
    direction = Vector((target[0] - loc[0], target[1] - loc[1], target[2] - loc[2]))
    lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    if hide_cam:
        lobj.visible_camera = False
    if hide_glossy:
        lobj.visible_glossy = False
    if not shadow:
        lobj.visible_shadow = False
        ldata.use_shadow = False
    return lobj


def make_bsdf(name, base_color, roughness=0.35, metallic=0.0, coat=0.0, transmission=0.0, ior=1.45,
              emission=None, emission_strength=0.0, noise_bump=0.0, noise_scale=12.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    bsdf.inputs["IOR"].default_value = ior
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if noise_bump > 0:
        tex = nt.nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = noise_scale
        tex.inputs["Detail"].default_value = 7.0
        tex.inputs["Roughness"].default_value = 0.62
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = noise_bump
        bump.inputs["Distance"].default_value = 0.03
        nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def render_to(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("RENDERED:", path)


# ============================================================
# 1. 과열 식히기 (reset): 순흑 어둠 속 서늘하고 맑은 얼음 사파이어 냉각 파동 조각
# "지금 무엇이 필요할까요"에 머리가 뜨거운 사람이 본능적으로 손이 가는 차가운 진정 오브제
# ============================================================
def render_state_reset():
    reset_scene(1600, 1000, samples=112, exposure=0.18)
    set_world((0.0, 0.0, 0.0), strength=0.0)

    # 어두운 매트 수면 바닥 (외곽은 완전 순흑)
    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_bsdf("IceFloor", (0.010, 0.018, 0.032), roughness=0.26, coat=0.30, noise_bump=0.02, noise_scale=24.0))

    # 닫힌 유기적 얼음-사파이어 물방울 조각 (가장자리 잘림 0%, 차갑고 맑은 냉각 감각)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1.0, location=(0.0, 0.15, 0.78))
    drop = bpy.context.active_object
    for v in drop.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 위는 완만하게 솟고 아래는 부드럽게 퍼지는 서늘한 물결 조각
        taper = 1.0 - 0.24 * max(0.0, z)
        ripple = 1.0 + 0.09 * math.sin(x * 2.6 + y * 1.4) * (1.0 - abs(z) * 0.6)
        v.co.x = x * 1.28 * taper * ripple
        v.co.y = y * 0.96 * taper * ripple
        v.co.z = (z * 0.78) + 0.12 * math.cos(x * 1.8)
    bpy.ops.object.shade_smooth()
    ice_mat = make_bsdf("CoolSapphire", (0.28, 0.56, 0.94), roughness=0.14, metallic=0.0, coat=0.75, transmission=0.68, ior=1.34, noise_bump=0.012, noise_scale=7.0)
    drop.data.materials.append(ice_mat)

    # 내부에서 은은하게 배어 나오는 서늘한 얼음빛 코어 + 부드러운 측면광 (사각 반사 0%)
    k1 = add_area_light("IceTop", (-1.4, -0.6, 4.2), (0.0, 0.1, 0.7), 290, 2.6, (0.56, 0.84, 1.0), True, spread_deg=42, hide_cam=True, hide_glossy=True)
    k1.visible_transmission = False
    k2 = add_area_light("IceBack", (1.6, 2.8, 1.8), (0.0, 0.1, 0.7), 210, 2.2, (0.28, 0.62, 1.0), False, spread_deg=48, hide_cam=True, hide_glossy=True)
    k2.visible_transmission = False
    k3 = add_area_light("IceRim", (2.6, -1.2, 2.2), (0.0, 0.1, 0.7), 110, 2.0, (0.86, 0.95, 1.0), False, spread_deg=50, hide_cam=True, hide_glossy=True)
    k3.visible_transmission = False

    make_camera((0.0, -5.6, 1.56), (0.0, 0.1, 0.68), lens=44, dof_dist=5.8, fstop=3.2)
    render_to("state-reset.webp")


# ============================================================
# 2. 초점 모으기 (focus): 순흑 어둠 중앙에 단정히 모여 선 광학 크리스탈 프리즘 3기둥
# 4면이 완벽한 순흑으로 떨어져 검은 화면에 사각 경계 없이 맑게 서 있는 집중 오브제
# ============================================================
def render_state_focus():
    reset_scene(1600, 1000, samples=112, exposure=0.14)
    set_world((0.0, 0.0, 0.0), strength=0.0)

    # 아주 어두운 매트 바닥 (과노출 없이 은은한 빛 반사, 바깥은 완전 순흑)
    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_bsdf("DarkSlate", (0.012, 0.016, 0.024), roughness=0.34, coat=0.18))

    # 중앙 한 축으로 모이는 반투명-투명 광학 프리즘 조각 3개
    glass_mat = make_bsdf("PrismCrystal", (0.84, 0.92, 1.0), roughness=0.11, transmission=0.88, ior=1.52, coat=0.7)
    frost_mat = make_bsdf("PrismFrost", (0.72, 0.84, 0.98), roughness=0.22, transmission=0.78, ior=1.48, coat=0.4)

    slabs = [
        ((-0.78, 0.25, 0.92), (0.34, 0.62, 1.84), (0, -7, 18), frost_mat),
        ((0.0, 0.0, 1.18), (0.42, 0.72, 2.36), (0, 0, 4), glass_mat),
        ((0.76, 0.22, 0.86), (0.32, 0.58, 1.72), (0, 8, -20), frost_mat),
    ]
    for loc, sc, rot, mat in slabs:
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
        s = bpy.context.active_object
        s.scale = sc
        s.rotation_euler = tuple(math.radians(a) for a in rot)
        bv = s.modifiers.new("Bevel", 'BEVEL')
        bv.width = 0.028
        bv.segments = 4
        s.data.materials.append(mat)

    # 사각 광원이 유리 뒤에 직접 비치지 않도록 visible_transmission=False 적용
    l1 = add_area_light("PrismTop", (0.0, 0.8, 4.4), (0.0, 0.0, 1.0), 210, 2.0, (0.78, 0.91, 1.0), True, spread_deg=38, hide_cam=True, hide_glossy=True)
    l1.visible_transmission = False
    l2 = add_area_light("PrismLeft", (-2.6, 0.4, 1.8), (0.0, 0.0, 1.0), 170, 1.8, (0.46, 0.72, 1.0), False, spread_deg=44, hide_cam=True, hide_glossy=True)
    l2.visible_transmission = False
    l3 = add_area_light("PrismRight", (2.6, -0.4, 2.0), (0.0, 0.0, 1.0), 135, 1.8, (0.94, 0.97, 1.0), False, spread_deg=46, hide_cam=True, hide_glossy=True)
    l3.visible_transmission = False

    make_camera((0.0, -6.2, 1.38), (0.0, 0.0, 1.08), lens=42, dof_dist=6.2, fstop=3.2)
    render_to("state-focus.webp")


# ============================================================
# 3. 깊은 이완 / NSDR (recover): 순흑 어둠 속 좁은 숲빛을 받은 매끈한 세이지 자연석 두 점
# ============================================================
def render_state_recover():
    reset_scene(1600, 1000, samples=112, exposure=0.26)
    set_world((0.0, 0.0, 0.0), strength=0.0)

    # 매트한 어두운 숲 수면 바닥 (외곽은 완전 순흑으로 소멸)
    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_bsdf("DarkMossWater", (0.012, 0.024, 0.020), roughness=0.24, coat=0.35, noise_bump=0.02, noise_scale=24.0))

    # 고요히 맞대어 쉬는 매끈한 세이지-현무암 자연석 두 점 (중앙 온전한 구도)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=72, ring_count=36, radius=1.0, location=(-0.38, 0.1, 0.36))
    st1 = bpy.context.active_object
    st1.scale = (1.18, 0.86, 0.46)
    st1.rotation_euler = (math.radians(2), math.radians(-3), math.radians(10))
    bpy.ops.object.shade_smooth()
    st1.data.materials.append(make_bsdf("MossStone", (0.14, 0.22, 0.19), roughness=0.40, coat=0.28, noise_bump=0.045, noise_scale=12.0))

    bpy.ops.mesh.primitive_uv_sphere_add(segments=72, ring_count=36, radius=1.0, location=(0.76, 0.48, 0.26))
    st2 = bpy.context.active_object
    st2.scale = (0.70, 0.56, 0.32)
    st2.rotation_euler = (math.radians(-2), math.radians(4), math.radians(-16))
    bpy.ops.object.shade_smooth()
    st2.data.materials.append(make_bsdf("PaleStone", (0.24, 0.35, 0.30), roughness=0.34, coat=0.32, noise_bump=0.035, noise_scale=14.0))

    # 위쪽 좁은 숲빛 스포트라이트 (돌과 주변만 고요히 비추고 사방은 순흑)
    add_area_light("MistSpot", (-1.1, -0.4, 4.4), (0.1, 0.2, 0.3), 360, 2.2, (0.74, 0.96, 0.86), True, spread_deg=38, hide_cam=True, hide_glossy=True)
    add_area_light("SageRim", (1.8, 2.0, 2.2), (0.0, 0.2, 0.3), 120, 1.8, (0.55, 0.86, 0.74), False, spread_deg=44, hide_cam=True, hide_glossy=True)

    make_camera((0.0, -5.6, 1.48), (0.05, 0.2, 0.36), lens=42, dof_dist=5.8, fstop=3.2)
    render_to("state-recover.webp")


# ============================================================
# 4. 밤의 전환 / 수면 (sleep): 깊은 밤 검정 수면 너머 낮게 가라앉는 웜 앰버 빛 돔
# 글자 없이 그림만 봐도 "불 끄고 포근히 잠들 시간이다"가 직관!
# ============================================================
def render_state_sleep():
    reset_scene(1600, 1000, samples=112, exposure=0.20)
    set_world((0.015, 0.012, 0.012), strength=0.25)

    # 깊은 밤의 어두운 곡면 벽
    bpy.ops.mesh.primitive_cylinder_add(vertices=120, radius=11.0, depth=10.0, location=(0, -3.0, 4.5))
    cyl = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    cyl.data.materials.append(make_bsdf("NightWall", (0.075, 0.065, 0.062), roughness=0.88, noise_bump=0.10, noise_scale=7.0))

    # 깊은 밤의 매트한 어두운 석재 테이블 (거울처럼 뒤집힌 이중 원통 반사를 없애고 따뜻한 호박빛만 부드럽게 번지게)
    bpy.ops.mesh.primitive_plane_add(size=32, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_bsdf("NightTable", (0.025, 0.021, 0.020), roughness=0.34, coat=0.14, noise_bump=0.05, noise_scale=28.0))

    # 바닥에 단단히 닿는 넓은 무광 흑요석 받침 + 은은한 호박빛 광원 + 돔 갓
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.44, depth=0.07, location=(0, 2.1, 0.035))
    base = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    base.data.materials.append(make_bsdf("CharcoalBase", (0.06, 0.055, 0.054), roughness=0.40, coat=0.18))

    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.22, depth=0.22, location=(0, 2.1, 0.16))
    stem = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    stem.data.materials.append(make_bsdf("CharcoalStem", (0.07, 0.065, 0.064), roughness=0.36, coat=0.20))

    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.38, depth=0.16, location=(0, 2.1, 0.30))
    core = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    core.data.materials.append(
        make_bsdf("AmberGlow", (1.0, 0.62, 0.24), roughness=0.42, emission=(1.0, 0.54, 0.18), emission_strength=11.5)
    )

    bpy.ops.mesh.primitive_uv_sphere_add(segments=72, ring_count=36, radius=0.66, location=(0, 2.1, 0.39))
    dome = bpy.context.active_object
    dome.scale = (1.08, 1.08, 0.65)
    for v in dome.data.vertices:
        if v.co.z < -0.02:
            v.co.z = -0.02
    bpy.ops.object.shade_smooth()
    dome.data.materials.append(make_bsdf("CharcoalDome", (0.11, 0.095, 0.088), roughness=0.36, coat=0.18))

    # 램프 아래 테이블을 따뜻하게 적시는 낮은 호박빛 + 갓 윤곽을 살리는 따뜻한 측면광
    add_area_light("LampDown", (0.0, 2.1, 0.34), (0.0, 2.1, 0.0), 65, 0.80, (1.0, 0.56, 0.20), True, spread_deg=115, hide_cam=True, hide_glossy=True)
    add_area_light("WarmWash", (0.0, 3.8, 1.25), (0.0, 7.6, 1.7), 120, 4.0, (1.0, 0.55, 0.20), False, spread_deg=72, hide_cam=True, hide_glossy=True)
    add_area_light("WarmRim", (-2.0, 1.0, 4.4), (0.0, 2.1, 0.52), 75, 3.2, (0.94, 0.80, 0.66), True, spread_deg=54, hide_cam=True, hide_glossy=True)

    make_camera((0.0, -5.5, 1.32), (0.0, 2.1, 0.44), lens=36, dof_dist=7.6, fstop=3.2)
    render_to("state-sleep.webp")


if __name__ == "__main__":
    only = [x.strip().lower() for x in os.environ.get("CALM_ONLY", "").split(",") if x.strip()]
    if not only or "reset" in only:
        render_state_reset()
    if not only or "focus" in only:
        render_state_focus()
    if not only or "recover" in only:
        render_state_recover()
    if not only or "sleep" in only:
        render_state_sleep()
