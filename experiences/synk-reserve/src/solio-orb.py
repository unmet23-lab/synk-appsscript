# 솔리오 안내 칸의 구(몸만, 눈 없음)를 배경 없이 굽는다 — 12-07 맹검 지적 「CSS 그라데이션 공처럼 싸 보인다」를 고친다.
# 결은 정본(docs/디자인/솔리오_첫계정고르기_20261121 4판 duo.jpg): 새틴처럼 매끈한 검정, 왼쪽 위에서 오는 넓고 부드러운 빛 한 덩이,
# 가장자리에 아주 옅은 빛, 표면에 고운 결. 금속 결 · 세로 알약 눈의 강한 빛은 넣지 않는다(기억 solio-orb-canon-first).
# 눈은 쪽에서 SVG 점 둘로 얹는다(깜빡이고 답 쪽을 보게). 그림자와 발밑 빛도 쪽의 CSS(.s-pool · .s-contact)가 그린다.
#
# 부르는 꼴: blender.exe -b --factory-startup -P solio-orb.py -- <나갈 PNG 절대 경로> [샘플 수]
# 나온 PNG는 tools 없이 PIL로 잘라 webp로 바꾼다(README 「솔리오 안내 칸」 절).
import os
import sys
import math
import tempfile
import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(tempfile.gettempdir(), 'solio-orb.png')
SAMPLES = int(argv[1]) if len(argv) > 1 else 160

scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

# 렌더 설정: Cycles · GPU(OptiX가 잡히면) · 배경 투명
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            break
    except Exception:
        pass
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = 900
scene.render.resolution_y = 900
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '16'
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass

# 세상: 아주 어두운 따뜻한 회색(검정으로 녹아드는 둘레)
world = bpy.data.worlds.new('w') if not scene.world else scene.world
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = (0.004, 0.0036, 0.0032, 1)
bg.inputs[1].default_value = 1.0

# 구
bpy.ops.mesh.primitive_uv_sphere_add(segments=160, ring_count=80, radius=1.0, location=(0, 0, 0))
orb = bpy.context.active_object
bpy.ops.object.shade_smooth()

mat = bpy.data.materials.new('satin')
mat.use_nodes = True
nt = mat.node_tree
bsdf = nt.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = (0.021, 0.0175, 0.0148, 1)
bsdf.inputs['Roughness'].default_value = 0.47
for key, val in (('Specular IOR Level', 0.42), ('Sheen Weight', 0.35), ('Sheen Roughness', 0.45)):
    if key in bsdf.inputs:
        bsdf.inputs[key].default_value = val
if 'Sheen Tint' in bsdf.inputs:
    bsdf.inputs['Sheen Tint'].default_value = (1.0, 0.93, 0.84, 1)
# 고운 결: 아주 작은 잡음 → 범프(새틴 천처럼 빛이 살짝 흩어지게)
noise = nt.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 300.0
noise.inputs['Detail'].default_value = 4.0
bump = nt.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.17
bump.inputs['Distance'].default_value = 0.02
nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
orb.data.materials.append(mat)


def area(name, loc, size, power, color, target=(0, 0, 0)):
    data = bpy.data.lights.new(name, type='AREA')
    data.shape = 'DISK'
    data.size = size
    data.energy = power
    data.color = color
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    ob.location = loc
    direction = (target[0] - loc[0], target[1] - loc[1], target[2] - loc[2])
    ob.rotation_mode = 'QUATERNION'
    from mathutils import Vector
    ob.rotation_quaternion = Vector(direction).to_track_quat('-Z', 'Y')
    return ob


# 카메라는 -Y에서 +Y를 본다. 왼쪽 위 앞에서 넓고 부드러운 빛(정본의 큰 빛 덩이), 뒤 오른쪽에서 옅은 가장자리 빛, 아래에서 아주 옅은 되비침.
area('key', (-2.9, -2.4, 3.6), 3.0, 380, (1.0, 0.88, 0.74))
area('rim', (3.0, 2.4, 1.0), 1.4, 210, (1.0, 0.9, 0.78))
area('fill', (0.4, -2.2, -2.6), 3.0, 2, (1.0, 0.86, 0.7))

cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = 2.36
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
cam.location = (0, -8, 0.55)
cam.rotation_euler = (math.radians(90 - math.degrees(math.atan2(0.55, 8))), 0, 0)
scene.camera = cam

scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('솔리오 구 →', OUT)
