#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""블렌더 패스 내보내기 — 애프터이펙트 합성용 Beauty · Depth · Mask 시퀀스와 카메라 자료를 뽑는다.

두 가지로 부른다.
  1) 블렌더 안에서 바로:
       blender -b [장면.blend] --python tools/vfx/블렌더_패스내보내기.py -- --샘플 --밖 out/vfx_pass
  2) 일반 파이썬에서(안에서 블렌더를 백그라운드로 띄운다):
       python tools/vfx/블렌더_패스내보내기.py --샘플 --밖 out/vfx_pass --해상도 540x960 --프레임수 24
       python tools/vfx/블렌더_패스내보내기.py --장면 shot.blend --밖 out/shot_pass --엔진 CYCLES

산출물(--밖 폴더):
  beauty/frame_####.png  투명 알파 RGBA(기본 16비트, --비트 8 가능)
  depth/frame_####.png   정규화한 Z 깊이(가까울수록 흰색, 16비트 흑백). AE Camera Lens Blur의 흐림 맵용
  mask/frame_####.png    주인공 물체 흑백 매트(다른 물체에 가려진 부분은 검게 빠진다)
  camera.json            AE 3D 카메라 · 널 자동 배치용 프레임별 자료
  manifest.json          패스 경로 · 프레임 수 · 해상도 · fps · 렌더 소요 시간

현장 노트(docs/현장노트/블렌더_3D.md)에서 옮겨 온 함정:
  - bpy 노드는 꺼낼 때마다 새 파이썬 객체라 `is`로 견주면 틀린다. 이 파일은 노드를 이름으로만 견준다.
  - transform_apply는 위치 · 회전 기본값이 True다. 크기만 구울 때 location=False, rotation=False를 꼭 준다.
  - 알파 렌더의 굴절 유리는 불투명하게 찍힌다. 샘플 유리는 투명 BSDF + 반사를 Facing으로 섞은 가짜 유리다.
  - 5.2에서 image.pixels.foreach_set은 렌더에 0으로 들어간다. 이 파일은 그림을 코드로 만들지 않고
    렌더 결과를 16비트 PNG로 바로 쓴다(깊이 맵도 셰이더로 만들어 렌더한다).

좌표 변환(블렌더 → AE):
  블렌더는 Z가 위, 미터 단위다. AE는 Y가 아래, Z가 화면 안쪽, 픽셀 단위이며 원점이 컴프 왼쪽 위다.
  AE = (Bx, -Bz, By) 회전(행렬식 +1, 거울 뒤집기 없음)에 단위 배율(기본 100px/m)을 곱하고
  X · Y에 컴프 가운데를 더한다. 카메라 방향은 AE Orientation(Rx·Ry·Rz 순서) 오일러로 분해한다.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import time
import warnings
from pathlib import Path

try:  # 블렌더 안에서만 있다
    import bpy  # type: ignore
    IN_BLENDER = True
except ImportError:  # 일반 파이썬: 래퍼와 좌표 계산만 쓴다
    bpy = None
    IN_BLENDER = False

VERSION = 1
DEFAULT_BLENDER = r"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"
DEFAULT_PX_PER_M = 100.0
ANCHOR_PREFIX = "AE_"
FLOOR_WORDS = ("floor", "ground", "바닥")


# ─────────────────────────────── 좌표 계산(bpy 없이 쓰는 순수 함수) ───────────────────────────────

def blender_to_ae_vec(v):
    """블렌더 방향 벡터를 AE 방향 벡터로 돌린다. (x, y, z) → (x, -z, y)."""
    return [float(v[0]), -float(v[2]), float(v[1])]


def blender_to_ae_position(loc, width, height, px_per_m=DEFAULT_PX_PER_M):
    """블렌더 월드 위치(미터)를 AE 3D 위치(픽셀, 원점 = 컴프 왼쪽 위)로 바꾼다."""
    x, y, z = blender_to_ae_vec(loc)
    return [width / 2.0 + x * px_per_m, height / 2.0 + y * px_per_m, z * px_per_m]


def _clamp(x, lo=-1.0, hi=1.0):
    return max(lo, min(hi, x))


def ae_orientation_from_axes(u, v, w):
    """AE 월드에서 본 레이어의 X · Y · Z 축(u, v, w)으로 AE Orientation 각도(도)를 구한다.

    AE Orientation [a, b, c]는 R = Rx(a) · Ry(b) · Rz(c) (열벡터 기준)이다.
    """
    sinb = _clamp(w[0])
    b = math.asin(sinb)
    cosb = math.cos(b)
    if abs(cosb) > 1e-6:
        c = -math.atan2(v[0], u[0])
        a = -math.atan2(w[1], w[2])
    else:  # 짐벌락: c를 0으로 두고 a에 몰아준다
        a = (-1.0 if sinb < 0 else 1.0) * math.atan2(u[1], v[1])
        c = 0.0
    return [_round(math.degrees(a)), _round(math.degrees(b)), _round(math.degrees(c))]


def blender_camera_to_ae_orientation(rot3):
    """블렌더 카메라 월드 회전 3x3(열 = 카메라 로컬 축)을 AE 카메라 Orientation으로 바꾼다.

    블렌더 카메라는 로컬 -Z를 보고 +Y가 위다. AE 카메라는 +Z를 보고 +Y가 아래다.
    """
    col = lambda j: [rot3[0][j], rot3[1][j], rot3[2][j]]
    u = blender_to_ae_vec(col(0))
    v = blender_to_ae_vec([-c for c in col(1)])
    w = blender_to_ae_vec([-c for c in col(2)])
    return ae_orientation_from_axes(u, v, w)


def horizontal_film_mm(sensor_w, sensor_h, fit, width, height):
    """블렌더 센서 맞춤(AUTO · HORIZONTAL · VERTICAL)을 따져 화면 가로에 대응하는 필름 폭(mm)을 낸다."""
    fit = (fit or "AUTO").upper()
    if fit == "AUTO":
        # AUTO는 sensor_width를 가로 · 세로 중 긴 쪽에 쓴다(9:16 세로 영상이면 세로에 쓴다).
        if width >= height:
            return float(sensor_w)
        return float(sensor_w) * width / height
    if fit == "HORIZONTAL":
        return float(sensor_w)
    return float(sensor_h) * width / height


def ae_zoom_px(focal_mm, film_w_mm, width):
    """AE 카메라 Zoom(픽셀) = 컴프 폭 × 초점거리 ÷ 가로 필름 폭."""
    return _round(width * float(focal_mm) / float(film_w_mm))


def fov_deg(focal_mm, film_w_mm):
    return _round(math.degrees(2.0 * math.atan(float(film_w_mm) / (2.0 * float(focal_mm)))))


def _round(x, nd=6):
    r = round(float(x), nd)
    return 0.0 if r == 0 else r  # -0.0 없애기


def parse_resolution(text):
    if not text:
        return None
    t = str(text).lower().replace("×", "x").replace("*", "x")
    parts = t.split("x")
    if len(parts) != 2:
        raise ValueError(f"해상도는 540x960처럼 적어 주세요: {text}")
    w, h = int(parts[0]), int(parts[1])
    if w < 16 or h < 16 or w % 2 or h % 2:
        raise ValueError(f"해상도는 16 이상의 짝수여야 합니다(영상 인코딩 때문): {text}")
    return w, h


# ─────────────────────────────── 인자 ───────────────────────────────

def build_parser():
    p = argparse.ArgumentParser(
        prog="블렌더_패스내보내기.py",
        description="블렌더 장면에서 AE 합성용 Beauty · Depth · Mask 패스와 camera.json을 뽑습니다.",
        allow_abbrev=False,
    )
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--장면", dest="scene", help="열어서 내보낼 .blend 파일")
    src.add_argument("--샘플", dest="sample", action="store_true", help=".blend 없이 고급 제품 샘플 장면을 지어서 내보냄")
    p.add_argument("--밖", dest="out", required=True, help="출력 폴더")
    p.add_argument("--프레임수", dest="frames", type=int, default=None, help="샘플 기본 48, 장면은 장면 길이")
    p.add_argument("--샘플수", dest="samples", type=int, default=None, help="렌더 샘플 수(Cycles 기본 64, EEVEE 기본 32)")
    p.add_argument("--해상도", dest="resolution", default=None, help="예: 1080x1920(샘플 기본), 540x960(빠른 확인)")
    p.add_argument("--엔진", dest="engine", default="EEVEE", type=str.upper, choices=["EEVEE", "CYCLES"])
    p.add_argument("--fps", dest="fps", type=int, default=None, help="샘플 기본 24, 장면은 장면 값")
    p.add_argument("--비트", dest="bits", default="16", choices=["8", "16"], help="beauty PNG 비트 깊이")
    p.add_argument("--주인공", dest="hero", default=None, help="마스크에 넣을 물체 이름(쉼표로 여럿). 없으면 synk_main 표시 물체 또는 가장 큰 물체")
    p.add_argument("--깊이범위", dest="depth_range", default=None, help="near,far 미터. 없으면 물체 경계 상자로 자동")
    p.add_argument("--단위", dest="px_per_m", type=float, default=DEFAULT_PX_PER_M, help="AE 픽셀 / 블렌더 미터(기본 100)")
    p.add_argument("--패스", dest="passes", default="beauty,depth,mask", help="뽑을 패스(쉼표). 카메라 자료는 늘 씀")
    p.add_argument("--블렌더", dest="blender", default=None, help="blender.exe 경로(래퍼용). 없으면 SYNK_BLENDER_EXE · 기본 설치 경로")
    p.add_argument("--명령만", dest="print_only", action="store_true", help="래퍼가 실행할 블렌더 명령만 JSON으로 출력")
    return p


def script_argv(argv=None):
    argv = list(sys.argv if argv is None else argv)
    if "--" in argv:
        return argv[argv.index("--") + 1:]
    return argv[1:]


# ─────────────────────────────── 래퍼(일반 파이썬) ───────────────────────────────

def find_blender(explicit=None):
    cands = [explicit, os.environ.get("SYNK_BLENDER_EXE"), DEFAULT_BLENDER, shutil.which("blender")]
    for c in cands:
        if c and Path(c).is_file():
            return str(Path(c))
    return None


def wrapper_command(args, raw_argv, exe):
    cmd = [exe, "-b"]
    if args.scene:
        cmd.append(str(Path(args.scene).resolve()))
    else:
        cmd.append("--factory-startup")
    cmd += ["--python-exit-code", "1", "--python", str(Path(__file__).resolve()), "--"]
    # 출력 폴더는 절대 경로로 넘긴다(블렌더의 현재 폴더가 다를 수 있다)
    fixed = []
    i = 0
    while i < len(raw_argv):
        a = raw_argv[i]
        if a in ("--밖", "--장면") and i + 1 < len(raw_argv):
            fixed += [a, str(Path(raw_argv[i + 1]).resolve())]
            i += 2
            continue
        if a in ("--블렌더", "--명령만"):
            i += 2 if a == "--블렌더" else 1
            continue
        fixed.append(a)
        i += 1
    return cmd + fixed


def run_wrapper(raw_argv):
    args = build_parser().parse_args(raw_argv)
    exe = find_blender(args.blender) or (args.blender or DEFAULT_BLENDER)
    cmd = wrapper_command(args, raw_argv, exe)
    if args.print_only:
        print(json.dumps({"blender": exe, "command": cmd}, ensure_ascii=False))
        return 0
    if not Path(exe).is_file():
        print(f"블렌더를 찾지 못했습니다: {exe}\n  --블렌더 <경로> 또는 SYNK_BLENDER_EXE로 알려 주세요.", file=sys.stderr)
        return 2
    if args.scene and not Path(args.scene).is_file():
        print(f"장면 파일이 없습니다: {args.scene}", file=sys.stderr)
        return 2
    print(f"블렌더를 백그라운드로 띄웁니다: {exe}")
    t0 = time.time()
    proc = subprocess.run(cmd)
    manifest = Path(args.out).resolve() / "manifest.json"
    if proc.returncode != 0 or not manifest.is_file():
        print(f"블렌더 실행이 실패했습니다(종료 코드 {proc.returncode}). 위 로그를 확인해 주세요.", file=sys.stderr)
        return proc.returncode or 1
    m = json.loads(manifest.read_text(encoding="utf-8"))
    print(f"완료: {m['frameCount']}프레임 · {m['width']}x{m['height']} · {m['fps']}fps · 총 {time.time() - t0:.1f}초")
    print(f"  manifest: {manifest}")
    return 0


# ─────────────────────────────── 블렌더 안 ───────────────────────────────

def _log(msg):
    print(f"[패스내보내기] {msg}", flush=True)


def _try_set(obj, attr, value):
    try:
        with warnings.catch_warnings():  # 5.x의 use_nodes 폐기 예고는 조용히 넘긴다
            warnings.simplefilter("ignore", DeprecationWarning)
            setattr(obj, attr, value)
        return True
    except Exception:
        return False


def _set_engine(scene, engine):
    if engine == "CYCLES":
        scene.render.engine = "CYCLES"
        _enable_gpu(scene)
        return "CYCLES"
    for name in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):  # 5.x는 BLENDER_EEVEE, 4.2~4.4는 _NEXT
        if _try_set(scene.render, "engine", name):
            return name
    raise RuntimeError("EEVEE 엔진 이름을 찾지 못했습니다")


def _enable_gpu(scene):
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
            try:
                prefs.compute_device_type = kind
            except Exception:
                continue
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == kind]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                _log(f"Cycles GPU 사용: {kind} · {', '.join(d.name for d in devs)}")
                return kind
    except Exception as e:  # GPU가 없으면 CPU로 계속
        _log(f"GPU 설정 실패, CPU로 진행: {e}")
    scene.cycles.device = "CPU"
    return "CPU"


def _set_samples(scene, n, denoise=True):
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = n
        _try_set(scene.cycles, "use_denoising", denoise)
        _try_set(scene.cycles, "use_adaptive_sampling", True)
    else:
        _try_set(scene.eevee, "taa_render_samples", n)


def _new_material(name):
    m = bpy.data.materials.new(name)
    _try_set(m, "use_nodes", True)  # 5.x에선 늘 노드라 없을 수도 있다
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.name = "출력"
    return m, nt, out


def _input(node, *names):
    """소켓을 이름으로 찾는다(버전에 따라 이름이 다를 수 있어 후보를 여럿 받는다)."""
    for nm in names:
        s = node.inputs.get(nm)
        if s is not None:
            return s
    raise KeyError(f"{node.name}에 입력 {names} 없음")


def mat_principled(name, color, metallic=0.0, roughness=0.3, emission=None, strength=0.0):
    m, nt, out = _new_material(name)
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.name = "바탕"
    _input(b, "Base Color").default_value = (*color, 1.0)
    _input(b, "Metallic").default_value = metallic
    _input(b, "Roughness").default_value = roughness
    if emission is not None:
        _input(b, "Emission Color", "Emission").default_value = (*emission, 1.0)
        _input(b, "Emission Strength").default_value = strength
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return m


def mat_emission(name, color, strength):
    m, nt, out = _new_material(name)
    e = nt.nodes.new("ShaderNodeEmission")
    e.name = "빛"
    e.inputs["Color"].default_value = (*color, 1.0)
    e.inputs["Strength"].default_value = strength
    nt.links.new(e.outputs[0], out.inputs["Surface"])
    return m


def mat_fake_glass(name, tint=(0.88, 0.94, 1.0)):
    """알파 합성용 가짜 유리(현장 노트 2026-10-22): 투명 + 반사를 Facing³ × 0.85로 섞는다."""
    m, nt, out = _new_material(name)
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    tr.name = "투명"
    tr.inputs["Color"].default_value = (*tint, 1.0)
    gl = nt.nodes.new("ShaderNodeBsdfGlossy") if hasattr(bpy.types, "ShaderNodeBsdfGlossy") else nt.nodes.new("ShaderNodeBsdfAnisotropic")
    gl.name = "반사"
    _input(gl, "Roughness").default_value = 0.05
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.name = "가장자리"
    pw = nt.nodes.new("ShaderNodeMath")
    pw.name = "세제곱"
    pw.operation = "POWER"
    pw.inputs[1].default_value = 2.0  # 노트의 세제곱보다 테두리를 조금 더 살린다(어두운 무대용)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.name = "몫"
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 0.9
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.name = "섞기"
    nt.links.new(lw.outputs["Facing"], pw.inputs[0])
    nt.links.new(pw.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(gl.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    _assert_no_self_links(m)
    _try_set(m, "blend_method", "BLEND")
    _try_set(m, "surface_render_method", "BLENDED")
    return m


def _assert_no_self_links(mat):
    """현장 노트 2026-10-30: 노드는 이름으로 견준다. 제 출력이 제 입력에 이어진 고리가 있으면 멈춘다."""
    for lk in mat.node_tree.links:
        if lk.from_node.name == lk.to_node.name:
            raise RuntimeError(f"재질 {mat.name}에 고리 링크: {lk.from_node.name}")


def _link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _active(ob):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def _ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def build_sample_scene(args):
    """고급 제품 · 아티팩트 스펙터클 샘플: 반사 바닥, 유리 결정 껍질, 금속 자이로 고리, 네온 테두리 빛, 180도 오빗 카메라."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "SYNK_VFX_샘플"
    w, h = parse_resolution(args.resolution) or (1080, 1920)
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = 100
    scene.render.fps = args.fps or 24
    scene.render.fps_base = 1.0
    n = args.frames or 48
    scene.frame_start, scene.frame_end = 1, n

    # 세계: 아주 어두운 남색(바닥 반사에 비친다)
    world = bpy.data.worlds.new("SYNK_세계")
    scene.world = world
    _try_set(world, "use_nodes", True)
    bg = next((nd for nd in world.node_tree.nodes if nd.type == "BACKGROUND"), None)
    if bg is not None:
        bg.inputs["Color"].default_value = (0.004, 0.005, 0.012, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    # 반사 바닥: 크기만 굽는다(현장 노트: location/rotation=False 필수)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "Floor"
    floor.scale = (400.0, 400.0, 1.0)  # 높은 앵글 70mm에서도 바닥 끝이 화면에 들지 않게
    _active(floor)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    floor["synk_floor"] = True
    floor.data.materials.append(mat_principled("바닥_검은거울", (0.012, 0.013, 0.02), metallic=0.0, roughness=0.06))

    hero_mats = {
        "core": mat_principled("자이로_금", (1.0, 0.72, 0.36), metallic=1.0, roughness=0.16),
        "base": mat_principled("받침_크롬", (0.32, 0.33, 0.36), metallic=1.0, roughness=0.24),
        "glass": mat_fake_glass("결정_가짜유리"),
    }
    center = (0.0, 0.0, 1.25)
    heroes = []

    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.7, depth=0.25, location=(0, 0, 0.125))
    base = bpy.context.active_object
    base.name = "Hero_Base"
    base.data.materials.append(hero_mats["base"])
    heroes.append(base)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.85, location=center)
    glass = bpy.context.active_object
    glass.name = "Hero_Glass"
    glass.data.materials.append(hero_mats["glass"])
    heroes.append(glass)

    for i, (rot, major) in enumerate((((0, 0, 0), 0.5), ((math.radians(90), 0, 0), 0.42))):
        bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=0.05, major_segments=96, minor_segments=16,
                                         location=center, rotation=rot)
        ring = bpy.context.active_object
        ring.name = f"Hero_Core{i + 1}"
        ring.data.materials.append(hero_mats["core"])
        bpy.ops.object.shade_smooth()
        heroes.append(ring)
        # 자이로가 천천히 돈다(선형 열쇠 → 모션 블러가 걸린다)
        axis = 2 if i == 0 else 1
        for f, ang in ((1, 0.0), (n, math.radians(160 if i == 0 else -120))):
            ring.rotation_euler[axis] = rot[axis] + ang
            ring.keyframe_insert("rotation_euler", index=axis, frame=f)
        _linear_keys(ring)
    for ob in heroes:
        ob["synk_main"] = True

    # 네온 바닥 고리(빛 물체, 마스크에서 빠진다)
    for name, rad, col in (("Neon_Magenta", 1.55, (1.0, 0.08, 0.6)), ("Neon_Cyan", 2.15, (0.05, 0.75, 1.0))):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=0.018, major_segments=128, minor_segments=8,
                                         location=(0, 0, 0.02))
        neon = bpy.context.active_object
        neon.name = name
        neon.data.materials.append(mat_emission(name + "_빛", col, 14.0))

    # 빛: 마젠타 · 시안 테두리 빛(뒤 양옆), 위 앞쪽 부드러운 키 빛
    target = bpy.data.objects.new("CamTarget", None)
    target.location = (0.0, 0.0, 1.15)
    _link(target)
    for name, loc, col, power in (
        ("Rim_Magenta", (-3.2, 3.0, 2.6), (1.0, 0.1, 0.65), 900.0),
        ("Rim_Cyan", (3.2, 3.0, 2.6), (0.1, 0.8, 1.0), 900.0),
        ("Key_Soft", (0.8, -4.0, 4.5), (1.0, 0.96, 0.92), 500.0),
    ):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = power
        ld.color = col
        ld.size = 2.0
        lo = _link(bpy.data.objects.new(name, ld))
        lo.location = loc
        _try_set(lo, "visible_camera", False)
        tc = lo.constraints.new("TRACK_TO")
        tc.target = target
        tc.track_axis = "TRACK_NEGATIVE_Z"
        tc.up_axis = "UP_Y"

    # AE 앵커 널(이름이 AE_로 시작하면 camera.json anchors로 나간다)
    for name, loc in (("AE_Title", (0.0, 0.0, 2.35)), ("AE_Logo", (0.0, 0.0, 0.12))):
        e = _link(bpy.data.objects.new(name, None))
        e.location = loc
        e.empty_display_size = 0.2

    # 카메라: 로우 → 하이 180도 오빗, 35mm → 70mm
    cd = bpy.data.cameras.new("Cam")
    cd.sensor_width = 36.0
    cd.sensor_fit = "AUTO"
    cam = _link(bpy.data.objects.new("Cam", cd))
    scene.camera = cam
    tc = cam.constraints.new("TRACK_TO")
    tc.target = target
    tc.track_axis = "TRACK_NEGATIVE_Z"
    tc.up_axis = "UP_Y"
    for f in range(1, n + 1):
        t = (f - 1) / max(1, n - 1)
        e = _ease(t)
        ang = math.radians(-90.0 + 180.0 * e)
        radius = 5.0 + 3.6 * e  # 물러나며 당겨 찍는 돌리 줌(배경이 커지며 압축된다)
        height = 0.35 + 3.25 * e
        cam.location = (radius * math.sin(ang), -radius * math.cos(ang), height)
        cam.keyframe_insert("location", frame=f)
        cd.lens = 35.0 + 35.0 * e
        cd.keyframe_insert("lens", frame=f)
    _linear_keys(cam)
    _linear_keys(cd)

    scene.render.use_motion_blur = True
    _try_set(scene.render, "motion_blur_shutter", 0.5)
    if hasattr(scene, "eevee"):
        _try_set(scene.eevee, "use_raytracing", True)  # 반사 바닥
    _try_set(scene.view_settings, "view_transform", "AgX")
    _try_set(scene.view_settings, "look", "AgX - Medium High Contrast")
    return scene


def _linear_keys(idblock):
    ad = getattr(idblock, "animation_data", None)
    act = getattr(ad, "action", None) if ad else None
    if not act:
        return
    curves = []
    try:
        curves = list(act.fcurves)
    except Exception:  # 5.x 층 액션
        try:
            for layer in act.layers:
                for strip in layer.strips:
                    for bag in strip.channelbags:
                        curves += list(bag.fcurves)
        except Exception:
            curves = []
    for fc in curves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def prepare_scene(args):
    scene = bpy.context.scene
    if args.scene:
        want = str(Path(args.scene).resolve())
        if not bpy.data.filepath or Path(bpy.data.filepath).resolve() != Path(want):
            bpy.ops.wm.open_mainfile(filepath=want)
            scene = bpy.context.scene
        res = parse_resolution(args.resolution)
        if res:
            scene.render.resolution_x, scene.render.resolution_y = res
            scene.render.resolution_percentage = 100
        if args.fps:
            scene.render.fps, scene.render.fps_base = args.fps, 1.0
        if args.frames:
            scene.frame_end = scene.frame_start + args.frames - 1
        if scene.camera is None:
            raise RuntimeError("장면에 렌더 카메라(scene.camera)가 없습니다")
    else:
        scene = build_sample_scene(args)
    return scene


def _is_floor(ob):
    return bool(ob.get("synk_floor")) or any(wd in ob.name.lower() for wd in FLOOR_WORDS)


def pick_heroes(scene, hero_arg):
    meshes = [o for o in scene.objects if o.type == "MESH" and not o.hide_render]
    if hero_arg:
        names = [s.strip() for s in hero_arg.split(",") if s.strip()]
        found = [o for o in meshes if o.name in names]
        missing = sorted(set(names) - {o.name for o in found})
        if missing:
            raise RuntimeError(f"--주인공 물체를 찾지 못했습니다: {', '.join(missing)}")
        return found
    tagged = [o for o in meshes if o.get("synk_main")]
    if tagged:
        return tagged

    def vol(o):
        d = o.dimensions
        return d.x * d.y * d.z
    cands = [o for o in meshes if not _is_floor(o)]
    return [max(cands, key=vol)] if cands else []


def _cam_space_z(cam_inv, p):
    return -(cam_inv @ p).z


def auto_depth_range(scene, cam):
    """경계 상자 꼭짓점의 카메라 평면 깊이로 near · far를 잡는다(바닥처럼 넓은 면은 뺀다)."""
    from mathutils import Vector  # type: ignore
    near, far = float("inf"), 0.0
    obs = [o for o in scene.objects if o.type == "MESH" and not o.hide_render and not _is_floor(o)]
    for f in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(f)
        inv = cam.matrix_world.inverted()
        for o in obs:
            for c in o.bound_box:
                z = _cam_space_z(inv, o.matrix_world @ Vector(c))
                if z > 0.01:
                    near, far = min(near, z), max(far, z)
    if not obs or far <= near:
        return 0.1, 100.0
    pad = (far - near) * 0.1
    return max(0.01, near - pad), far + pad


def collect_camera(scene, cam, px_per_m):
    from bpy_extras.object_utils import world_to_camera_view  # type: ignore
    w, h = scene.render.resolution_x, scene.render.resolution_y
    fps = scene.render.fps / scene.render.fps_base
    anchors = [o for o in scene.objects if o.name.startswith(ANCHOR_PREFIX) or o.get("ae_anchor")]
    frames = []
    first_anchor = {}
    moved = set()
    for f in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(f)
        mw = cam.matrix_world
        loc = mw.to_translation()
        rot = mw.to_3x3()
        rot3 = [[rot[i][j] for j in range(3)] for i in range(3)]
        film = horizontal_film_mm(cam.data.sensor_width, cam.data.sensor_height, cam.data.sensor_fit, w, h)
        lens = cam.data.lens
        eul = mw.to_euler("XYZ")
        fr = {
            "frame": f,
            "timeSec": _round((f - scene.frame_start) / fps),
            "location": [_round(v) for v in loc],
            "rotationDeg": [_round(math.degrees(a)) for a in eul],
            "aePosition": [_round(v) for v in blender_to_ae_position(loc, w, h, px_per_m)],
            "aeOrientation": blender_camera_to_ae_orientation(rot3),
            "focalLengthMm": _round(lens),
            "aeZoomPx": ae_zoom_px(lens, film, w),
            "fovDeg": fov_deg(lens, film),
            "anchorsScreenPx": {},
            "anchorsAePos": {},
        }
        for a in anchors:
            wp = a.matrix_world.to_translation()
            ndc = world_to_camera_view(scene, cam, wp)
            fr["anchorsScreenPx"][a.name] = [_round(ndc.x * w, 3), _round((1.0 - ndc.y) * h, 3)]
            fr["anchorsAePos"][a.name] = [_round(v) for v in blender_to_ae_position(wp, w, h, px_per_m)]
            key = tuple(round(v, 5) for v in wp)
            if a.name not in first_anchor:
                first_anchor[a.name] = (wp.copy(), key)
            elif first_anchor[a.name][1] != key:
                moved.add(a.name)
        frames.append(fr)
    cd = cam.data
    if abs(cd.shift_x) > 1e-6 or abs(cd.shift_y) > 1e-6:
        _log("경고: 카메라 렌즈 이동(shift)은 AE 카메라로 옮겨지지 않습니다")
    return {
        "version": VERSION,
        "source": "blender",
        "camera": cam.name,
        "fps": fps,
        "width": w,
        "height": h,
        "pixelAspect": 1.0,
        "frameStart": scene.frame_start,
        "frameEnd": scene.frame_end,
        "sensorWidthMm": _round(cd.sensor_width),
        "sensorHeightMm": _round(cd.sensor_height),
        "sensorFit": cd.sensor_fit,
        "filmWidthMm": _round(horizontal_film_mm(cd.sensor_width, cd.sensor_height, cd.sensor_fit, w, h)),
        "unitScalePxPerM": px_per_m,
        "coordinateSystem": {
            "blender": "오른손, Z 위, 미터",
            "ae": "X 오른쪽, Y 아래, Z 화면 안쪽, 픽셀, 원점 컴프 왼쪽 위",
            "rule": "ae = (cx + Bx*s, cy - Bz*s, By*s), Orientation = Rx*Ry*Rz",
        },
        "frames": frames,
        "anchors": [
            {
                "name": nm,
                "worldPos": [_round(v) for v in wp],
                "aePos": [_round(v) for v in blender_to_ae_position(wp, w, h, px_per_m)],
                "animated": nm in moved,
            }
            for nm, (wp, _k) in first_anchor.items()
        ],
    }


def _view(scene, transform, look="None"):
    vs = scene.view_settings
    old = (vs.view_transform, vs.look, vs.exposure, vs.gamma)
    used = None
    for t in (transform, "Standard"):
        if _try_set(vs, "view_transform", t):
            used = t
            break
    _try_set(vs, "look", look)
    vs.exposure, vs.gamma = 0.0, 1.0
    return old, used


def _restore_view(scene, old):
    vs = scene.view_settings
    _try_set(vs, "view_transform", old[0])
    _try_set(vs, "look", old[1])
    vs.exposure, vs.gamma = old[2], old[3]


def _image_settings(scene, mode, depth):
    im = scene.render.image_settings
    _try_set(im, "media_type", "IMAGE")
    im.file_format = "PNG"
    im.color_mode = mode
    im.color_depth = depth
    im.compression = 15


def _render_anim(scene, folder):
    folder.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(folder / "frame_####")
    scene.render.use_file_extension = True
    t0 = time.time()
    bpy.ops.render.render(animation=True, write_still=False)
    return round(time.time() - t0, 2)


def _black_world():
    wd = bpy.data.worlds.new("SYNK_검은세계")
    _try_set(wd, "use_nodes", True)
    bg = next((nd for nd in wd.node_tree.nodes if nd.type == "BACKGROUND"), None)
    if bg is not None:
        bg.inputs["Color"].default_value = (0, 0, 0, 1)
        bg.inputs["Strength"].default_value = 0.0
    return wd


def _depth_material(near, far):
    m, nt, out = _new_material("SYNK_깊이")
    cdn = nt.nodes.new("ShaderNodeCameraData")
    cdn.name = "카메라"
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.name = "정규화"
    mr.clamp = True
    mr.inputs[1].default_value = near  # From Min
    mr.inputs[2].default_value = far   # From Max
    mr.inputs[3].default_value = 1.0   # To Min: 가까우면 흰색
    mr.inputs[4].default_value = 0.0   # To Max: 멀면 검은색
    em = nt.nodes.new("ShaderNodeEmission")
    em.name = "빛"
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(cdn.outputs["View Z Depth"], mr.inputs[0])
    nt.links.new(mr.outputs[0], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    _assert_no_self_links(m)
    return m


def export_passes(args):
    t_all = time.time()
    scene = prepare_scene(args)
    engine = _set_engine(scene, args.engine)
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    cam = scene.camera
    w, h = scene.render.resolution_x, scene.render.resolution_y
    fps = scene.render.fps / scene.render.fps_base
    passes = [p.strip() for p in args.passes.split(",") if p.strip()]
    bad = set(passes) - {"beauty", "depth", "mask"}
    if bad:
        raise RuntimeError(f"모르는 패스: {', '.join(sorted(bad))}")
    samples = args.samples or (64 if engine == "CYCLES" else 32)
    heroes = pick_heroes(scene, args.hero)
    if not heroes and "mask" in passes:
        raise RuntimeError("마스크에 넣을 주인공 물체를 찾지 못했습니다(--주인공으로 지정)")
    _log(f"{engine} · {w}x{h} · {fps:g}fps · 프레임 {scene.frame_start}~{scene.frame_end} · 샘플 {samples}")
    _log(f"주인공: {', '.join(o.name for o in heroes) or '(없음)'}")

    scene.render.use_compositing = False
    scene.render.use_sequencer = False
    seconds = {}
    manifest_passes = {}
    bits = str(args.bits)

    if args.depth_range:
        near, far = (float(x) for x in args.depth_range.split(","))
    else:
        near, far = auto_depth_range(scene, cam)
    scene.frame_set(scene.frame_start)

    def listing(name):
        files = sorted(p.name for p in (out / name).glob("frame_*.png"))
        return {"dir": name, "pattern": "frame_####.png", "firstFile": f"{name}/{files[0]}" if files else None,
                "files": [f"{name}/{f}" for f in files]}

    if "beauty" in passes:
        _log("Beauty 렌더 시작")
        scene.render.film_transparent = True
        _try_set(scene.render, "film_transparent_glass", True)
        _set_samples(scene, samples, denoise=True)
        _image_settings(scene, "RGBA", bits)
        seconds["beauty"] = _render_anim(scene, out / "beauty")
        manifest_passes["beauty"] = {**listing("beauty"), "colorMode": "RGBA", "bitDepth": int(bits),
                                     "alpha": "straight", "viewTransform": scene.view_settings.view_transform}

    # 깊이 · 마스크는 재질을 덮어쓰는 렌더라 세계와 색 변환을 잠시 바꾼다
    vl = bpy.context.view_layer
    old_world = scene.world
    old_film = scene.render.film_transparent
    old_mb = scene.render.use_motion_blur
    scene.world = _black_world()
    scene.render.film_transparent = False
    lite = max(4, min(samples, 16))

    if "depth" in passes:
        _log(f"Depth 렌더 시작(near {near:.3f}m · far {far:.3f}m)")
        old_view, used = _view(scene, "Raw")
        vl.material_override = _depth_material(near, far)
        scene.render.use_motion_blur = False  # 깊이에 섞인 번짐은 틀린 깊이다
        _set_samples(scene, lite, denoise=False)
        _image_settings(scene, "BW", "16")
        seconds["depth"] = _render_anim(scene, out / "depth")
        manifest_passes["depth"] = {**listing("depth"), "colorMode": "BW", "bitDepth": 16, "nearM": round(near, 4),
                                    "farM": round(far, 4), "encoding": "near=white, far=black, View Z Depth",
                                    "viewTransform": used}
        vl.material_override = None
        scene.render.use_motion_blur = old_mb
        _restore_view(scene, old_view)

    if "mask" in passes:
        _log("Mask 렌더 시작")
        old_view, used = _view(scene, "Standard")
        vl.material_override = mat_emission("SYNK_매트", (1.0, 1.0, 1.0), 1.0)
        hero_names = {o.name for o in heroes}
        held = []
        for o in scene.objects:
            if o.type in {"MESH", "CURVE", "SURFACE", "META", "FONT", "CURVES", "POINTCLOUD", "VOLUME"} and o.name not in hero_names:
                if not o.is_holdout:
                    o.is_holdout = True
                    held.append(o.name)
        _set_samples(scene, lite, denoise=False)
        _image_settings(scene, "BW", "8")
        seconds["mask"] = _render_anim(scene, out / "mask")
        for nm in held:
            scene.objects[nm].is_holdout = False
        vl.material_override = None
        _restore_view(scene, old_view)
        manifest_passes["mask"] = {**listing("mask"), "colorMode": "BW", "bitDepth": 8,
                                   "objects": sorted(hero_names), "encoding": "주인공=흰색, 나머지와 가려진 부분=검은색"}

    scene.world = old_world
    scene.render.film_transparent = old_film

    cam_data = collect_camera(scene, cam, args.px_per_m)
    (out / "camera.json").write_text(json.dumps(cam_data, ensure_ascii=False, indent=1), encoding="utf-8")

    n = scene.frame_end - scene.frame_start + 1
    for k, v in manifest_passes.items():
        if len(v["files"]) != n:
            raise RuntimeError(f"{k} 패스 프레임 수가 맞지 않습니다: {len(v['files'])} / {n}")
    manifest = {
        "version": VERSION,
        "tool": "tools/vfx/블렌더_패스내보내기.py",
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "blenderVersion": bpy.app.version_string,
        "mode": "scene" if args.scene else "sample",
        "sceneFile": str(Path(args.scene).resolve()) if args.scene else None,
        "engine": engine,
        "samples": samples,
        "width": w,
        "height": h,
        "fps": fps,
        "frameStart": scene.frame_start,
        "frameEnd": scene.frame_end,
        "frameCount": n,
        "mainObjects": [o.name for o in heroes],
        "passes": manifest_passes,
        "camera": "camera.json",
        "renderSeconds": {**seconds, "total": round(time.time() - t_all, 2)},
    }
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    _log(f"완료: {out} · 총 {manifest['renderSeconds']['total']}초")
    return manifest


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    except Exception:
        pass
    if IN_BLENDER:
        args = build_parser().parse_args(script_argv())
        export_passes(args)
        return 0
    return run_wrapper(sys.argv[1:])


if __name__ == "__main__":
    sys.exit(main())
