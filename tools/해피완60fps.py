#!/usr/bin/env python3
"""
SYNK HappyWan Prime 24fps -> 등속 60fps(RIFE 4.9 FP16) 정식 보간 도구.

HappyWan Prime 원본의 4프레임 주기 멈춤(2번째 프레임 정지, 이동량 3:0:1:1 편중)으로 생기는
6Hz 울렁거림과 멀미를 실제 2D 이동량 기준 아크 길이(Arc-Length) 등속 리타이밍과
단일 홉 RTX 5090 RIFE 4.9 FP16 보간으로 복원한다.

Windows 가상 메모리(커밋) 한도를 보호하기 위해 `smooth` 명령은 블록 단위 청크마다
ffmpeg 디코드 -> 독립 파이썬 RIFE 렌더(OMP/MKL=1, FP16) -> ffmpeg 인코드를 순차 실행해
PyTorch와 ffmpeg가 메모리를 동시에 점유하지 않도록 분리한다.

사용법:
  python tools/해피완60fps.py smooth <입력.mp4> <출력.mp4> [--청크 55] [--크기 1080x1920] [--crf 16] [--무음] [--검증]
  python tools/해피완60fps.py plan   <입력.mp4> <계획.json>
  python tools/해피완60fps.py render <계획.json> <청크접두어> <시작블록> <끝블록> <마지막포함0|1>
  python tools/해피완60fps.py verify <출력.mp4> [시작프레임]
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import numpy as np

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "1")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "max_split_size_mb:128")

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

DEFAULT_RIFE_DIR = os.environ.get("SYNK_RIFE_DIR", r"C:\SYNK-LoRA\tools\rife")
DEFAULT_RIFE_VENV_PY = os.environ.get("SYNK_RIFE_PYTHON", r"C:\SYNK-LoRA\tools\ComfyUI\venv\Scripts\python.exe")


def _resolve_rife_python():
    """PyTorch/CUDA가 설치된 RIFE 실행용 파이썬 경로를 고른다."""
    import importlib.util
    env_py = os.environ.get("SYNK_RIFE_PYTHON")
    if env_py and os.path.isfile(env_py):
        return env_py
    if importlib.util.find_spec("torch") is not None:
        return sys.executable
    if os.path.isfile(DEFAULT_RIFE_VENV_PY):
        return DEFAULT_RIFE_VENV_PY
    return sys.executable


def _assert_distinct_paths(src, dst, label="출력"):
    """입력 파일과 출력/계획 파일이 같은 경로를 덮어쓰지 않도록 막는다."""
    src_abs = os.path.abspath(src)
    dst_abs = os.path.abspath(dst)
    same = os.path.normcase(src_abs) == os.path.normcase(dst_abs)
    if not same and os.path.exists(src_abs) and os.path.exists(dst_abs):
        try:
            same = os.path.samefile(src_abs, dst_abs)
        except OSError:
            same = False
    if same:
        raise ValueError(f"입력과 {label} 경로는 같을 수 없습니다: {src}")


def _extract_rotation_deg(stream):
    """ffprobe 비디오 스트림 메타데이터(tags.rotate 또는 Display Matrix side_data)에서 회전 각도를 읽는다."""
    tags = stream.get("tags") or {}
    if "rotate" in tags:
        try:
            return int(round(float(tags["rotate"])))
        except (TypeError, ValueError):
            pass
    for sd in stream.get("side_data_list") or []:
        if "rotation" in sd:
            try:
                return int(round(float(sd["rotation"])))
            except (TypeError, ValueError):
                pass
    return 0


def probe_video(path):
    """ffprobe로 영상 표시 해상도(회전 반영)·fps·길이·프레임 수를 읽는다."""
    if not os.path.isfile(path):
        raise FileNotFoundError(f"입력 영상이 없습니다: {path}")
    raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_streams", "-of", "json", path,
    ], text=True)
    streams = json.loads(raw).get("streams", [])
    if not streams:
        raise ValueError(f"비디오 스트림을 찾을 수 없습니다: {path}")
    st = streams[0]
    w, h = int(st["width"]), int(st["height"])
    rot = _extract_rotation_deg(st)
    if abs(rot) % 180 == 90:
        w, h = h, w
    num, den = st["r_frame_rate"].split("/")
    fps = float(num) / max(float(den), 1e-6)
    dur = float(st.get("duration") or 0.0)
    nf = int(st.get("nb_frames") or round(dur * fps))
    if w <= 0 or h <= 0 or nf < 2:
        raise ValueError(f"처리할 수 없는 영상 규격입니다: {w}x{h}, frames={nf}")
    return w, h, fps, dur, nf


def probe_audio_codec(path):
    """ffprobe로 첫 오디오 스트림 코덱명을 반환한다. 오디오가 없으면 None."""
    if not os.path.isfile(path):
        return None
    raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_name", "-of", "json", path,
    ], text=True)
    streams = json.loads(raw).get("streams", [])
    if not streams:
        return None
    return streams[0].get("codec_name") or "unknown"


def analysis_dims(w, h):
    """방향(세로/가로)을 유지한 채 2D 블록 매칭용 축소 해상도(짝수, 확대 금지)를 반환한다."""
    cap = 640 if w >= h else 360
    gw = max(64, (min(w, cap) // 2) * 2)
    gh = max(64, int(round(h * (gw / w) / 2)) * 2)
    return gw, gh


def _box2_downsample(img):
    """고주파 줄무늬 에일리어싱을 막기 위한 2x2 박스 평균 축소."""
    h2 = (img.shape[0] // 2) * 2
    w2 = (img.shape[1] // 2) * 2
    return 0.25 * (
        img[0:h2:2, 0:w2:2]
        + img[0:h2:2, 1:w2:2]
        + img[1:h2:2, 0:w2:2]
        + img[1:h2:2, 1:w2:2]
    )


def measure_2d_shift(ga, gb, max_sx=28, max_sy=14):
    """2x2 안티에일리어싱 거친 탐색 -> 정밀 탐색 + 포물선 보간으로 서브픽셀 2D 이동량(dx, dy)을 측정한다."""
    ca, cb = _box2_downsample(ga), _box2_downsample(gb)
    h, w = ca.shape
    my = min(max_sy // 2 + 2, max(1, h // 4))
    mx = min(max_sx // 2 + 2, max(1, w // 4))
    sx_lim = min(max_sx // 2, mx - 1)
    sy_lim = min(max_sy // 2, my - 1)

    patch = ca[my:h - my, mx:w - mx]
    best_x, best_y = 0, 0
    best_e = float(np.abs(patch - cb[my:h - my, mx:w - mx]).mean())
    for dy in range(-sy_lim, sy_lim + 1):
        for dx in range(-sx_lim, sx_lim + 1):
            if dx == 0 and dy == 0:
                continue
            e = float(np.abs(patch - cb[my + dy:h - my + dy, mx + dx:w - mx + dx]).mean())
            if e < best_e - 1e-6 or (
                abs(e - best_e) <= 1e-6 and (dx * dx + dy * dy < best_x * best_x + best_y * best_y)
            ):
                best_e, best_x, best_y = e, dx, dy

    H, W = ga.shape
    cx, cy = best_x * 2, best_y * 2
    MY = min(max_sy + 4, max(2, H // 4))
    MX = min(max_sx + 4, max(2, W // 4))
    f_sx = min(max_sx, MX - 1)
    f_sy = min(max_sy, MY - 1)

    fpatch = ga[MY:H - MY, MX:W - MX]
    errs = {}

    def eval_fine(dx, dy):
        if (dx, dy) not in errs:
            errs[(dx, dy)] = float(np.abs(fpatch - gb[MY + dy:H - MY + dy, MX + dx:W - MX + dx]).mean())
        return errs[(dx, dy)]

    fb_x, fb_y = 0, 0
    fb_e = eval_fine(0, 0)

    candidates = set()
    for dy in range(max(-f_sy, cy - 2), min(f_sy, cy + 2) + 1):
        for dx in range(max(-f_sx, cx - 2), min(f_sx, cx + 2) + 1):
            candidates.add((dx, dy))
    # (0, 0) 주변 1px 변위도 항상 후보에 포함해 저진폭/고주파 패턴 누락을 막는다.
    for dy in range(max(-f_sy, -1), min(f_sy, 1) + 1):
        for dx in range(max(-f_sx, -1), min(f_sx, 1) + 1):
            candidates.add((dx, dy))

    for dx, dy in sorted(candidates, key=lambda p: (p[0] * p[0] + p[1] * p[1], p[1], p[0])):
        e = eval_fine(dx, dy)
        if e < fb_e - 1e-6 or (
            abs(e - fb_e) <= 1e-6 and (dx * dx + dy * dy < fb_x * fb_x + fb_y * fb_y)
        ):
            fb_e, fb_x, fb_y = e, dx, dy

    # 서브픽셀 포물선 보간에 필요한 인접 오차 확보
    for ndx, ndy in ((fb_x - 1, fb_y), (fb_x + 1, fb_y), (fb_x, fb_y - 1), (fb_x, fb_y + 1)):
        if -f_sx <= ndx <= f_sx and -f_sy <= ndy <= f_sy:
            eval_fine(ndx, ndy)

    sx = float(fb_x)
    if (fb_x - 1, fb_y) in errs and (fb_x + 1, fb_y) in errs:
        e0, e1, e2 = errs[(fb_x - 1, fb_y)], errs[(fb_x, fb_y)], errs[(fb_x + 1, fb_y)]
        den = e0 - 2.0 * e1 + e2
        if den > 1e-6:
            sx += max(-0.5, min(0.5, 0.5 * (e0 - e2) / den))

    sy = float(fb_y)
    if (fb_x, fb_y - 1) in errs and (fb_x, fb_y + 1) in errs:
        e0, e1, e2 = errs[(fb_x, fb_y - 1)], errs[(fb_x, fb_y)], errs[(fb_x, fb_y + 1)]
        den = e0 - 2.0 * e1 + e2
        if den > 1e-6:
            sy += max(-0.5, min(0.5, 0.5 * (e0 - e2) / den))

    cam_mag = float(np.hypot(sx, sy))
    l1_diff = float(np.abs(ga - gb).mean())
    return sx, sy, cam_mag, l1_diff


def compute_block_anchors(cam_mags, l1s, is_f1_frozen, span_in=4):
    """구간별 이동량에서 단조 증가하는 [0.0 .. 1.0] 아크 길이 앵커 위치를 계산한다."""
    if span_in < 1 or span_in > 4:
        raise ValueError(f"지원하지 않는 블록 길이입니다: span_in={span_in}")
    if span_in == 1:
        anc_offsets = [0, 1]
    elif is_f1_frozen:
        anc_offsets = [0] + list(range(2, span_in + 1))
    else:
        anc_offsets = list(range(0, span_in + 1))

    n_seg = len(anc_offsets) - 1
    if len(cam_mags) != n_seg or len(l1s) != n_seg:
        raise ValueError(f"세그먼트 개수 불일치: expected {n_seg}, got cam={len(cam_mags)}, l1={len(l1s)}")

    total_cam = float(sum(cam_mags))
    total_l1 = float(sum(l1s))
    if total_cam >= 2.0:
        weights = [max(float(c), 0.08 * total_cam / n_seg) for c in cam_mags]
    elif total_l1 >= 0.6:
        weights = [max(float(x), 0.08 * total_l1 / n_seg) for x in l1s]
    elif span_in == 4 and is_f1_frozen:
        weights = [0.60, 0.20, 0.20]
    else:
        weights = [float(anc_offsets[i + 1] - anc_offsets[i]) for i in range(n_seg)]

    tot = sum(weights)
    pos = [0.0]
    acc = 0.0
    for wv in weights:
        acc += wv / tot
        pos.append(round(acc, 5))
    pos[-1] = 1.0
    return anc_offsets, pos


def map_slot_to_segment(pos, q):
    """출력 60fps 슬롯 위치 q in [0, 1)을 (앵커 구간 인덱스 s, 구간 내 보간 비율 alpha)로 매핑한다."""
    if q <= 1e-5:
        return 0, 0.0
    s = 0
    while s < len(pos) - 2 and q >= pos[s + 1] - 1e-9:
        s += 1
    span = max(pos[s + 1] - pos[s], 1e-6)
    alpha = max(0.0, min(1.0, (q - pos[s]) / span))
    return s, alpha


def _analyze_span_block(b_idx, src_start, frames):
    """연속된 frames(2..5장)로부터 블록 1개의 정지 판정과 아크 길이 앵커 계획을 만든다."""
    span_in = len(frames) - 1
    # 각 구간은 24fps->60fps(x2.5) 비율로 보간한다(4->10, 3->8, 2->5, 1->3). 마지막 프레임 유지 길이는 plan.final_hold가 맞춘다.
    n_out = 10 if span_in == 4 else max(1, int(span_in * 2.5 + 0.5))
    if span_in >= 2:
        # 2px 고주파 패턴의 1px 이동을 놓치지 않도록 정지 판정은 원해상도 차분으로 계산한다.
        d01 = float(np.abs(frames[0] - frames[1]).mean())
        d12 = float(np.abs(frames[1] - frames[2]).mean())
        is_f1_frozen = (d12 < 0.45 * max(d01, 0.01) and d12 < 1.5) or (d12 < 0.18)
    else:
        is_f1_frozen = False

    if span_in == 1:
        gs = frames
    elif is_f1_frozen:
        gs = [frames[0]] + frames[2:]
    else:
        gs = frames

    cam_mags, l1s, dxs, dys = [], [], [], []
    for i in range(len(gs) - 1):
        sx, sy, cm, l1 = measure_2d_shift(gs[i], gs[i + 1])
        dxs.append(round(sx, 2))
        dys.append(round(sy, 2))
        cam_mags.append(cm)
        l1s.append(l1)

    anc_offsets, pos = compute_block_anchors(cam_mags, l1s, is_f1_frozen, span_in=span_in)
    return {
        "b": b_idx,
        "src_start": src_start,
        "span_in": span_in,
        "n_out": n_out,
        "frozen": is_f1_frozen,
        "offsets": anc_offsets,
        "pos": pos,
        "dx": dxs,
        "dy": dys,
        "tot_cam": round(sum(cam_mags), 2),
    }


def pass1_plan(src, plan_path):
    """1단계: 순수 NumPy로 4프레임 블록(및 꼬리 1~3프레임)의 정지 프레임과 2D 이동량을 분석한다."""
    _assert_distinct_paths(src, plan_path, "계획 JSON")
    t0 = time.time()
    w, h, fps, dur, nf_probe = probe_video(src)
    gw, gh = analysis_dims(w, h)
    gbytes = gw * gh

    dec = subprocess.Popen([
        "ffmpeg", "-v", "error", "-threads", "1", "-i", src,
        "-vf", f"scale={gw}:{gh}", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1",
    ], stdout=subprocess.PIPE)

    def read_g():
        buf = dec.stdout.read(gbytes)
        if not buf or len(buf) < gbytes:
            return None
        return np.frombuffer(buf, np.uint8).reshape(gh, gw).astype(np.float32)

    blocks = []
    nf_actual = 0
    f0 = read_g()
    if f0 is not None:
        nf_actual = 1
        src_cursor = 0
        while True:
            tail = []
            for _ in range(4):
                fr = read_g()
                if fr is None:
                    break
                nf_actual += 1
                tail.append(fr)
            if not tail:
                break
            frames = [f0] + tail
            blocks.append(_analyze_span_block(len(blocks), src_cursor, frames))
            src_cursor += len(tail)
            f0 = tail[-1]
            if len(tail) < 4:
                break

    # EOF까지 남은 파이프 바이트를 비워 ffmpeg가 SIGPIPE 없이 정상 종료되도록 보장한다.
    while dec.stdout.read(65536):
        pass
    dec.stdout.close()
    rc = dec.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg 분석 디코드 실패(code {rc}): {src}")
    if not blocks:
        raise ValueError(f"보간할 프레임 구간이 부족합니다(frames={nf_actual}): {src}")

    nf_out = nf_actual if nf_actual > 0 else nf_probe
    # 마지막 입력 프레임 1장도 24fps에서 1/24초(60fps 기준 2.5프레임)를 차지하므로 총 출력 길이를 int(nf*2.5+0.5)에 맞춘다.
    sum_blk_out = sum(bk["n_out"] for bk in blocks)
    target_total = int(nf_out * 2.5 + 0.5)
    final_hold = max(1, target_total - sum_blk_out)

    plan = {
        "src": os.path.abspath(src),
        "w": w, "h": h, "fps": fps, "dur": dur,
        "nf": nf_out,
        "n_blks": len(blocks),
        "final_hold": final_hold,
        "total_out_frames": sum_blk_out + final_hold,
        "blocks": blocks,
    }
    os.makedirs(os.path.dirname(os.path.abspath(plan_path)), exist_ok=True)
    with open(plan_path, "w", encoding="utf-8") as f:
        json.dump(plan, f, ensure_ascii=False)

    p1s = [bk["pos"][1] for bk in blocks if bk["span_in"] == 4 and bk["frozen"] and bk["tot_cam"] >= 3.0]
    med = float(np.median(p1s)) if p1s else 0.0
    print(
        f"[PLAN] {os.path.basename(src)}: {len(blocks)}블록 / {plan['nf']}f ({time.time()-t0:.1f}s) | "
        f"이동 블록={len(p1s)} | p1 중앙값={med:.3f}",
        flush=True,
    )
    return plan


def pass2_render(plan_path, out_prefix, start_blk, end_blk, include_final=False, rife_dir=DEFAULT_RIFE_DIR):
    """2단계: 디스크 RGB 입력(.in.rgb)을 받아 단독 프로세스 FP16 RIFE 4.9로 60fps RGB(.out.rgb)를 생성한다."""
    with open(plan_path, encoding="utf-8") as f:
        plan = json.load(f)
    w, h = plan["w"], plan["h"]
    blocks = plan["blocks"][start_blk:end_blk]
    if not blocks:
        raise ValueError(f"렌더할 블록이 비어 있습니다: start={start_blk}, end={end_blk}")

    frame_bytes = w * h * 3
    in_rgb = out_prefix + ".in.rgb"
    out_rgb = out_prefix + ".out.rgb"

    expected_in_frames = sum(bk.get("span_in", 4) for bk in blocks) + 1
    expected_in_bytes = expected_in_frames * frame_bytes
    if not os.path.isfile(in_rgb):
        raise FileNotFoundError(f"입력 RGB 파일이 없습니다: {in_rgb}")
    actual_in_bytes = os.path.getsize(in_rgb)
    if actual_in_bytes < expected_in_bytes:
        raise RuntimeError(
            f"입력 RGB 크기가 부족합니다: {actual_in_bytes} bytes < 필요 {expected_in_bytes} bytes "
            f"({expected_in_frames}f 필요)"
        )

    rife_arch_dir = os.path.join(rife_dir, "src", "vfi_models", "rife")
    weights_path = os.path.join(rife_dir, "rife49.pth")
    if not os.path.isfile(weights_path):
        raise FileNotFoundError(f"RIFE 4.9 가중치가 없습니다: {weights_path}")

    import types
    import torch

    torch.set_num_threads(1)

    sys.path.insert(0, rife_arch_dir)
    stub = types.ModuleType("comfy.model_management")
    stub.get_torch_device = lambda: torch.device("cuda")
    sys.modules["comfy"] = types.ModuleType("comfy")
    sys.modules["comfy.model_management"] = stub
    from rife_arch import IFNet  # noqa: E402

    model = IFNet(arch_ver="4.7")
    model.load_state_dict(torch.load(weights_path, map_location="cpu", weights_only=False))
    model.eval().cuda()
    scale_list = [8, 4, 2, 1]

    def buf_to_t(buf):
        t = torch.frombuffer(bytearray(buf), dtype=torch.uint8).view(h, w, 3)
        return t.to(device="cuda", dtype=torch.float32, non_blocking=False).permute(2, 0, 1).div_(255.0).unsqueeze(0)

    t0 = time.time()
    emitted = 0
    final_hold = int(plan.get("final_hold", 1)) if include_final else 0
    total_target = sum(bk.get("n_out", 10) for bk in blocks) + final_hold

    with open(in_rgb, "rb") as fin, open(out_rgb, "wb") as fout:
        def read_raw():
            buf = fin.read(frame_bytes)
            return buf if len(buf) == frame_bytes else None

        f0 = read_raw()
        if f0 is None:
            raise RuntimeError(f"입력 RGB 첫 프레임을 읽지 못했습니다: {in_rgb}")

        with torch.inference_mode():
            for bk in blocks:
                span_in = bk.get("span_in", 4)
                n_out = bk.get("n_out", 10)
                raw_frames = [f0]
                for _ in range(span_in):
                    fr = read_raw()
                    if fr is None:
                        raise RuntimeError(
                            f"입력 RGB가 블록 {bk['b']}에서 조기 종료되었습니다 "
                            f"(필요 span_in={span_in})"
                        )
                    raw_frames.append(fr)

                anchors = [raw_frames[o] for o in bk["offsets"]]
                pos = bk["pos"]
                cached_seg = -1
                ta = tb = None
                for j in range(n_out):
                    q = j / float(n_out)
                    s, alpha = map_slot_to_segment(pos, q)
                    if alpha < 0.015:
                        fout.write(anchors[s])
                    elif alpha > 0.985:
                        fout.write(anchors[s + 1])
                    else:
                        if s != cached_seg:
                            del ta, tb
                            ta = buf_to_t(anchors[s])
                            tb = buf_to_t(anchors[s + 1])
                            cached_seg = s
                        ts = torch.tensor([alpha], device="cuda").view(1, 1, 1, 1)
                        with torch.amp.autocast("cuda", dtype=torch.float16):
                            mid = model(ta, tb, ts, scale_list, training=False, fastmode=False, ensemble=False)
                        out_np = (
                            mid[0, :, :h, :w].float().clamp_(0, 1).mul_(255.0)
                            .round_().byte().permute(1, 2, 0).contiguous().cpu().numpy()
                        )
                        fout.write(memoryview(out_np))
                        del ts, mid, out_np
                    emitted += 1
                del ta, tb
                f0 = raw_frames[-1]
                if emitted % 300 == 0:
                    print(f"  [RIFE {os.path.basename(out_prefix)}] {emitted}/{total_target}f ({time.time()-t0:.1f}s)", flush=True)

            if include_final:
                for _ in range(final_hold):
                    fout.write(f0)
                    emitted += 1

    if emitted != total_target:
        raise RuntimeError(f"렌더 프레임 수 불일치: emitted={emitted}, expected={total_target}")

    print(
        f"[RIFE DONE] {os.path.basename(out_prefix)}: {emitted}f ({time.time()-t0:.1f}s) | "
        f"VRAM {torch.cuda.max_memory_allocated()/1024**3:.2f}GB",
        flush=True,
    )


def verify_flatness(path, start_f=120):
    """60fps 출력의 10프레임 주기 2D 이동 크기 균일도(전반 5프레임 vs 후반 5프레임 비)를 검사한다."""
    w, h, _, _, nf = probe_video(path)
    gw, gh = analysis_dims(w, h)
    # 10프레임 블록 경계(10의 배수)에 맞춰 정렬한다.
    if nf >= 31:
        win = 31
        max_s0 = ((nf - win) // 10) * 10
    elif nf >= 11:
        win = ((nf - 1) // 10) * 10 + 1
        max_s0 = ((nf - win) // 10) * 10
    else:
        win = nf
        max_s0 = 0
    s0 = min((max(0, start_f) // 10) * 10, max(0, max_s0))
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-threads", "1", "-i", path,
        "-vf", f"trim=start_frame={s0}:end_frame={s0+win},setpts=PTS-STARTPTS,scale={gw}:{gh}",
        "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1",
    ])
    g = np.frombuffer(raw, np.uint8).reshape(-1, gh, gw).astype(np.float32)
    n_steps = min(30, len(g) - 1)
    shifts = [measure_2d_shift(g[i], g[i + 1], 14, 14) for i in range(n_steps)]
    mags = [round(sh[2], 2) for sh in shifts]
    print(f"[FLATNESS] {os.path.basename(path)} (f{s0}..{s0+len(mags)}, 2D mag):")
    for k in range(0, len(mags), 10):
        print(f"  cycle {k // 10}: {mags[k:k + 10]}")
    arr = np.array(mags, dtype=np.float64)
    if len(arr) >= 10 and arr.mean() > 0.1:
        n_full = (len(arr) // 10) * 10
        mat = arr[:n_full].reshape(-1, 10)
        f5 = float(mat[:, :5].mean())
        l5 = float(mat[:, 5:].mean())
        ratio = f5 / max(l5, 1e-5)
        print(f"  first5={f5:.2f}px vs last5={l5:.2f}px | ratio={ratio:.3f} | std={arr.std():.2f}px", flush=True)
        return {"start_f": s0, "first5": f5, "last5": l5, "ratio": ratio, "std": float(arr.std())}
    return {"start_f": s0, "first5": 0.0, "last5": 0.0, "ratio": 1.0, "std": float(arr.std()) if len(arr) else 0.0}


def _parse_target_size(target_size):
    parts = target_size.lower().split("x")
    if len(parts) != 2:
        raise ValueError(f"--크기 형식은 가로x세로여야 합니다(예: 1080x1920): {target_size}")
    tw, th = int(parts[0]), int(parts[1])
    if tw <= 0 or th <= 0 or tw % 2 != 0 or th % 2 != 0:
        raise ValueError(f"--크기는 양의 짝수 해상도여야 합니다: {target_size}")
    return tw, th


def run_smooth(src, dst, chunk_blocks=55, target_size=None, crf=16, work_dir=None, do_verify=False, keep_audio=True):
    """원커맨드 오케스트레이터: 계획 -> 디스크 청크 분리 RIFE 4.9 -> 합치기(오디오 보존 · 선택 업스케일)."""
    if chunk_blocks < 1:
        raise ValueError(f"--청크는 1 이상의 정수여야 합니다: {chunk_blocks}")
    if crf < 0 or crf > 51:
        raise ValueError(f"--crf는 0~51 사이여야 합니다: {crf}")
    parsed_size = _parse_target_size(target_size) if target_size else None

    src_abs = os.path.abspath(src)
    dst_abs = os.path.abspath(dst)
    _assert_distinct_paths(src_abs, dst_abs, "출력 영상")
    cleanup_root = work_dir is None
    if work_dir is None:
        wdir = tempfile.mkdtemp(prefix="synk_hw60_")
        run_dir = wdir
    else:
        wdir = os.path.abspath(work_dir)
        os.makedirs(wdir, exist_ok=True)
        # 기존 폴더 안의 원본/이전 산출물(chunk_01.mp4 등)을 덮어쓰지 않도록 실행 전용 하위 폴더에 격리한다.
        run_dir = tempfile.mkdtemp(prefix="hw60_run_", dir=wdir)

    tmp_dst = None
    try:
        plan_path = os.path.join(run_dir, "plan.json")
        plan = pass1_plan(src_abs, plan_path)
        blocks = plan["blocks"]
        n_blks = len(blocks)
        w, h = plan["w"], plan["h"]
        if n_blks <= 0:
            raise ValueError(f"보간할 블록이 없습니다: {src}")

        audio_codec = probe_audio_codec(src_abs)
        attach_audio = bool(keep_audio and audio_codec)
        if audio_codec and not keep_audio:
            print(f"[INFO] --무음 지정으로 원본 오디오({audio_codec})를 제외합니다.", flush=True)

        # --크기 미지정 시 최종 단계에서 스트림 복사를 쓰므로 청크 인코드 단계에서 요청한 --crf를 바로 적용한다.
        chunk_crf = 12 if parsed_size else crf
        chunk_preset = "fast" if parsed_size else "medium"

        part_files = []
        b0 = 0
        idx = 0
        while b0 < n_blks:
            idx += 1
            b1 = min(n_blks, b0 + chunk_blocks)
            inc = 1 if b1 == n_blks else 0
            tag = os.path.join(run_dir, f"chunk_{idx:03d}")
            mp4 = tag + ".mp4"
            f0 = sum(bk.get("span_in", 4) for bk in blocks[:b0])
            f1 = sum(bk.get("span_in", 4) for bk in blocks[:b1]) + 1
            print(f"=== CHUNK {idx} (blocks {b0}..{b1}, frames {f0}..{f1-1}) ===", flush=True)

            # 1) 단독 ffmpeg 디코드
            subprocess.check_call([
                "ffmpeg", "-v", "error", "-y", "-threads", "2", "-i", src_abs,
                "-vf", f"trim=start_frame={f0}:end_frame={f1},setpts=PTS-STARTPTS",
                "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", tag + ".in.rgb",
            ])

            # 2) 독립 파이썬 하위 프로세스로 FP16 RIFE 실행(종료 시 GPU/가상메모리 완전 회수)
            env = os.environ.copy()
            env.update({
                "OMP_NUM_THREADS": "1",
                "MKL_NUM_THREADS": "1",
                "OPENBLAS_NUM_THREADS": "1",
                "NUMEXPR_NUM_THREADS": "1",
                "PYTORCH_CUDA_ALLOC_CONF": "max_split_size_mb:128",
            })
            rife_py = _resolve_rife_python()
            subprocess.check_call([
                rife_py, "-u", os.path.abspath(__file__),
                "render", plan_path, tag, str(b0), str(b1), str(inc),
            ], env=env)
            os.remove(tag + ".in.rgb")

            # 3) 단독 ffmpeg 인코드
            subprocess.check_call([
                "ffmpeg", "-v", "error", "-y", "-threads", "2",
                "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", "60",
                "-i", tag + ".out.rgb",
                "-c:v", "libx264", "-crf", str(chunk_crf), "-preset", chunk_preset,
                "-x264-params", "rc-lookahead=10:threads=2:bframes=0",
                "-pix_fmt", "yuv420p", "-r", "60", "-fps_mode", "cfr",
                "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
                mp4,
            ])
            os.remove(tag + ".out.rgb")
            part_files.append(mp4)
            b0 = b1

        concat_txt = os.path.join(run_dir, "concat.txt")
        with open(concat_txt, "w", encoding="utf-8") as f:
            for pf in part_files:
                # concat.txt와 같은 폴더에 있는 파일명만 적어 상대 --작업폴더 경로 중복을 원천 차단한다.
                f.write("file '" + os.path.basename(pf) + "'\n")

        dst_dir = os.path.dirname(dst_abs)
        os.makedirs(dst_dir, exist_ok=True)
        fd, tmp_dst = tempfile.mkstemp(prefix=f".{os.path.basename(dst_abs)}.", suffix=".tmp.mp4", dir=dst_dir)
        os.close(fd)

        cmd = ["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt]
        if attach_audio:
            cmd += ["-i", src_abs, "-map", "0:v:0", "-map", "1:a:0"]
        else:
            cmd += ["-map", "0:v:0"]

        if parsed_size:
            tw, th = parsed_size
            cmd += [
                "-vf", f"scale={tw}:{th}:flags=lanczos,unsharp=3:3:0.25:3:3:0.0",
                "-c:v", "libx264", "-crf", str(crf), "-preset", "medium", "-pix_fmt", "yuv420p",
                "-r", "60", "-fps_mode", "cfr",
                "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
            ]
        else:
            cmd += ["-c:v", "copy"]

        if attach_audio:
            if audio_codec in ("aac", "mp3", "alac"):
                cmd += ["-c:a", "copy"]
            else:
                cmd += ["-c:a", "aac", "-b:a", "192k"]
            # -shortest는 짧은 오디오가 영상을 자르므로 쓰지 않고, 비디오 총 길이에 맞춰 상한만 둔다.
            total_out_frames = int(plan.get("total_out_frames") or (sum(bk.get("n_out", 10) for bk in blocks) + int(plan.get("final_hold", 1))))
            cmd += ["-t", f"{total_out_frames / 60.0:.6f}"]

        cmd += ["-movflags", "+faststart+write_colr", tmp_dst]
        subprocess.check_call(cmd)
        os.replace(tmp_dst, dst_abs)
        tmp_dst = None

        audio_note = f" | audio={audio_codec}" if attach_audio else " | silent"
        print(f"[SMOOTH READY] {dst_abs} ({os.path.getsize(dst_abs):,} bytes{audio_note})", flush=True)

        if do_verify:
            n_full_blks = sum(1 for bk in blocks if bk.get("span_in", 4) == 4)
            aligned_start = (min(120, max(0, (n_full_blks * 10) // 3)) // 10) * 10
            verify_flatness(dst_abs, start_f=aligned_start)
    finally:
        if tmp_dst and os.path.exists(tmp_dst):
            try:
                os.remove(tmp_dst)
            except OSError:
                pass
        if cleanup_root:
            shutil.rmtree(wdir, ignore_errors=True)


def build_parser():
    p = argparse.ArgumentParser(description="SYNK HappyWan Prime 24fps -> 등속 60fps(RIFE 4.9) 보간 도구")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_plan = sub.add_parser("plan", help="4프레임 블록별 이동량과 아크 길이 계획 JSON 생성")
    p_plan.add_argument("src")
    p_plan.add_argument("plan_json")

    p_ren = sub.add_parser("render", help="청크 .in.rgb -> FP16 RIFE 4.9 .out.rgb 합성")
    p_ren.add_argument("plan_json")
    p_ren.add_argument("out_prefix")
    p_ren.add_argument("start_blk", type=int)
    p_ren.add_argument("end_blk", type=int)
    p_ren.add_argument("include_final", choices=["0", "1"])

    p_sm = sub.add_parser("smooth", help="원커맨드 60fps 등속 보간(청크 메모리 격리)")
    p_sm.add_argument("src")
    p_sm.add_argument("dst")
    p_sm.add_argument("--청크", dest="chunk", type=int, default=55, help="청크당 블록 수(기본 55, 1 이상)")
    p_sm.add_argument("--크기", dest="size", default=None, help="선택 출력 해상도 예: 1080x1920")
    p_sm.add_argument("--crf", type=int, default=16)
    p_sm.add_argument("--작업폴더", dest="work_dir", default=None)
    p_sm.add_argument("--무음", dest="strip_audio", action="store_true", help="원본 오디오 트랙을 제외하고 무음 출력")
    p_sm.add_argument("--검증", dest="verify", action="store_true")

    p_ver = sub.add_parser("verify", help="60fps 출력의 10프레임 주기 2D 속도 균일도 검증")
    p_ver.add_argument("src")
    p_ver.add_argument("start_f", nargs="?", type=int, default=120)
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.cmd == "plan":
        pass1_plan(args.src, args.plan_json)
    elif args.cmd == "render":
        pass2_render(args.plan_json, args.out_prefix, args.start_blk, args.end_blk, args.include_final == "1")
    elif args.cmd == "smooth":
        run_smooth(
            args.src, args.dst, args.chunk, args.size, args.crf,
            args.work_dir, args.verify, keep_audio=not args.strip_audio,
        )
    elif args.cmd == "verify":
        verify_flatness(args.src, args.start_f)


if __name__ == "__main__":
    main()
