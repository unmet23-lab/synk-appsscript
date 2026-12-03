"""SYNK Media Studio (Private) — ZeroGPU Space.

상업 이용 가능한 모델만 쓴다.
- 누끼: ZhengPeng7/BiRefNet_HR (MIT)
- 4배 초해상도: caidas/swin2SR-realworld-sr-x4-64-bsrgan-psnr (Apache-2.0)

ZeroGPU 규칙: top-level CUDA 금지, 모델은 CPU 캐시 후 GPU 함수 안에서만 cuda로 옮긴다.
"""

from __future__ import annotations

try:
    import spaces  # type: ignore
except ImportError:  # 로컬 시험용 폴백
    class _SpacesFallback:
        @staticmethod
        def GPU(fn=None, **_kwargs):
            if callable(fn):
                return fn

            def _decorator(func):
                return func

            return _decorator

    spaces = _SpacesFallback()  # type: ignore

import glob
import os
import re
import shutil
import tempfile
import time
from typing import Any

import numpy as np
from PIL import Image, ImageOps

try:
    import torch  # type: ignore
except ImportError:
    torch = None  # type: ignore

try:
    import gradio as gr  # type: ignore
except ImportError:
    gr = None  # type: ignore

SEG_MODEL_ID = "ZhengPeng7/BiRefNet_HR"
SEG_MODEL_REVISION = "a7a562f6fd16021180f2f4348f4de003a2d3d1e1"  # 원격 코드가 바뀌어 들어오지 않게 고정
SR_MODEL_ID = "caidas/swin2SR-realworld-sr-x4-64-bsrgan-psnr"
SR_SCALE = 4
SR_MAX_INPUT = 1024
SR_TILE = 256
SR_OVERLAP = 32
MAX_CANVAS = 4096
ALPHA_BBOX_THRESHOLD = 8

BG_PRESETS = {
    "transparent": None,
    "white": (255, 255, 255),
    "cream": (246, 241, 231),
    "sky": (227, 238, 249),
    "gray": (237, 237, 237),
}
ASPECTS = {"original": None, "1:1": 1.0, "4:5": 4 / 5, "3:4": 3 / 4, "16:9": 16 / 9, "9:16": 9 / 16}


# ---------------------------------------------------------------------------
# 순수 헬퍼(로컬 시험 가능)
# ---------------------------------------------------------------------------

def parse_hex_color(value, default=(255, 255, 255)) -> tuple[int, int, int]:
    """'#RGB', '#RRGGBB', 'RRGGBB', '#RRGGBBAA', 'rgb(…)', 'rgba(…)'를 RGB 튜플로."""
    if value is None:
        return default
    s = str(value).strip()
    m = re.fullmatch(r"rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)", s, re.I)
    if m:
        return tuple(int(max(0, min(255, round(float(c))))) for c in m.groups())  # type: ignore
    s = s.lstrip("#")
    if re.fullmatch(r"[0-9a-fA-F]{3}", s):
        s = "".join(ch * 2 for ch in s)
    if re.fullmatch(r"[0-9a-fA-F]{8}", s):
        s = s[:6]
    if re.fullmatch(r"[0-9a-fA-F]{6}", s):
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    return default


def resolve_background(bg_preset: str, custom_hex: str | None):
    if bg_preset == "custom":
        return parse_hex_color(custom_hex)
    return BG_PRESETS.get(bg_preset, None)


def has_alpha_info(image: Image.Image) -> bool:
    """알파 채널이나 투명색(tRNS)이 있는지. P뿐 아니라 RGB, L의 투명색도 본다."""
    return image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info


def combine_alpha(in_alpha: np.ndarray, mask: Image.Image) -> Image.Image:
    """입력 알파와 모델 마스크를 곱한다. 이미 투명하던 곳이 되살아나지 않는다."""
    m = np.asarray(mask.convert("L"), dtype=np.uint16)
    return Image.fromarray(((in_alpha.astype(np.uint16) * m) // 255).astype(np.uint8))


def zero_transparent_rgb(rgba: Image.Image) -> Image.Image:
    """완전 투명한 픽셀의 색을 (0, 0, 0)으로 지운다. 지운 배경의 색이 파일에 남지 않는다."""
    arr = np.array(rgba.convert("RGBA"))
    arr[arr[..., 3] == 0, :3] = 0
    return Image.fromarray(arr)


def alpha_bbox(rgba: Image.Image, threshold: int = ALPHA_BBOX_THRESHOLD):
    """알파가 threshold를 넘는 영역의 (l, t, r, b). 없으면 None."""
    alpha = np.asarray(rgba.convert("RGBA").getchannel("A"))
    ys, xs = np.nonzero(alpha > threshold)
    if xs.size == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def canvas_size_for(subject_w: int, subject_h: int, ratio: float, padding_pct: float) -> tuple[int, int]:
    """피사체가 사방 padding_pct(%) 여백 안에 들어가는 ratio(W/H) 캔버스 크기."""
    p = max(0.0, min(0.45, float(padding_pct) / 100.0))
    f = 1.0 - 2.0 * p
    h = max(subject_h / f, subject_w / (f * ratio))
    w = h * ratio
    return max(1, int(round(w))), max(1, int(round(h)))


def compose_studio(rgba: Image.Image, background, aspect: str = "original",
                   padding_pct: float = 10.0, original_size: tuple[int, int] | None = None,
                   max_canvas: int = MAX_CANVAS) -> Image.Image:
    """알파 바운딩 박스 기준으로 피사체를 가운데 두고 여백·비율·배경을 입힌다.

    padding_pct는 퍼센트(10 → 사방 10%)이고 0~45로 자른다.
    background가 None이면 투명 RGBA, 아니면 RGB.
    """
    rgba = rgba.convert("RGBA")
    box = alpha_bbox(rgba)
    subject = rgba.crop(box) if box else rgba
    sw, sh = subject.size
    ratio = ASPECTS.get(aspect)
    if ratio is None:
        ow, oh = original_size or rgba.size
        ratio = ow / max(1, oh)
    cw, ch = canvas_size_for(sw, sh, ratio, padding_pct)
    scale = min(1.0, max_canvas / max(cw, ch))
    if scale < 1.0:
        cw, ch = max(1, int(cw * scale)), max(1, int(ch * scale))
        subject = subject.resize((max(1, int(sw * scale)), max(1, int(sh * scale))), Image.LANCZOS)
        sw, sh = subject.size
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    canvas.alpha_composite(subject, ((cw - sw) // 2, (ch - sh) // 2))
    if background is None:
        return canvas
    bg = Image.new("RGBA", (cw, ch), tuple(background) + (255,))
    bg.alpha_composite(canvas)
    return bg.convert("RGB")


def apply_mask(image: Image.Image, mask: Image.Image) -> Image.Image:
    rgba = image.convert("RGB").convert("RGBA")
    mask = mask.convert("L").resize(image.size, Image.BILINEAR)
    if has_alpha_info(image):
        mask = combine_alpha(np.asarray(image.convert("RGBA").getchannel("A"), dtype=np.uint16), mask)
    rgba.putalpha(mask)
    return zero_transparent_rgb(rgba)


def tile_starts(length: int, tile: int = SR_TILE, overlap: int = SR_OVERLAP) -> list[int]:
    """길이를 tile 크기 조각으로 덮는 시작점(마지막 조각은 끝에 맞춤)."""
    if length <= tile:
        return [0]
    step = tile - overlap
    starts = list(range(0, length - tile, step))
    starts.append(length - tile)
    return sorted(set(starts))


def feather_weight(h: int, w: int, ramp: int, top: bool, bottom: bool, left: bool, right: bool) -> np.ndarray:
    """안쪽 경계에만 선형 페더링 램프를 건 가중치(h, w)."""
    wy = np.ones(h, dtype=np.float32)
    wx = np.ones(w, dtype=np.float32)
    if ramp > 0:
        r = np.linspace(1.0 / (ramp + 1), 1.0, ramp, dtype=np.float32)
        n = min(ramp, h)
        if top:
            wy[:n] = np.minimum(wy[:n], r[:n])
        if bottom:
            wy[h - n:] = np.minimum(wy[h - n:], r[:n][::-1])
        n = min(ramp, w)
        if left:
            wx[:n] = np.minimum(wx[:n], r[:n])
        if right:
            wx[w - n:] = np.minimum(wx[w - n:], r[:n][::-1])
    return wy[:, None] * wx[None, :]


def tiled_process(img: np.ndarray, fn, scale: int = SR_SCALE, tile: int = SR_TILE,
                  overlap: int = SR_OVERLAP) -> np.ndarray:
    """img(H, W, 3) float32 0~1 → fn(tile)이 scale배로 키운 결과를 페더링 합성."""
    h, w = img.shape[:2]
    out = np.zeros((h * scale, w * scale, img.shape[2]), dtype=np.float32)
    acc = np.zeros((h * scale, w * scale, 1), dtype=np.float32)
    ys, xs = tile_starts(h, tile, overlap), tile_starts(w, tile, overlap)
    ramp = overlap * scale
    for y in ys:
        for x in xs:
            th, tw = min(tile, h - y), min(tile, w - x)
            piece = fn(img[y:y + th, x:x + tw])
            piece = piece[: th * scale, : tw * scale]
            wgt = feather_weight(th * scale, tw * scale, ramp,
                                 top=y > 0, bottom=y + th < h, left=x > 0, right=x + tw < w)
            oy, ox = y * scale, x * scale
            out[oy:oy + th * scale, ox:ox + tw * scale] += piece * wgt[..., None]
            acc[oy:oy + th * scale, ox:ox + tw * scale] += wgt[..., None]
    return out / np.maximum(acc, 1e-6)


def limit_long_side(image: Image.Image, limit: int = SR_MAX_INPUT) -> tuple[Image.Image, bool]:
    w, h = image.size
    if max(w, h) <= limit:
        return image, False
    s = limit / max(w, h)
    return image.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS), True


def _prepare(image) -> Image.Image:
    if image is None:
        raise ValueError("이미지가 없습니다.")
    if isinstance(image, np.ndarray):
        image = Image.fromarray(image)
    return ImageOps.exif_transpose(image)


def _cleanup_old_temp(prefix: str = "synk-studio-", max_age_sec: float = 600) -> None:
    """오래된 결과 임시 폴더를 지운다. 실패해도 처리는 계속한다."""
    now = time.time()
    for path in glob.glob(os.path.join(glob.escape(tempfile.gettempdir()), glob.escape(prefix) + "*")):
        try:
            if os.path.isdir(path) and now - os.path.getmtime(path) >= max_age_sec:
                shutil.rmtree(path, ignore_errors=True)
        except OSError:
            continue


def _save_png(image: Image.Image, name: str) -> str:
    _cleanup_old_temp()
    out_dir = tempfile.mkdtemp(prefix="synk-studio-")
    path = os.path.join(out_dir, name)
    image.save(path, format="PNG", optimize=False)
    return path


def _user_error(msg: str):
    return gr.Error(msg) if gr is not None else ValueError(msg)


# ---------------------------------------------------------------------------
# 모델(CPU 캐시 → GPU 함수 안에서만 cuda)
# ---------------------------------------------------------------------------

_MODELS: dict[str, Any] = {}


def _get_seg_model():
    if "seg" not in _MODELS:
        from transformers import AutoModelForImageSegmentation

        model = AutoModelForImageSegmentation.from_pretrained(SEG_MODEL_ID, revision=SEG_MODEL_REVISION, trust_remote_code=True)
        model.eval()
        _MODELS["seg"] = model
    return _MODELS["seg"]


def _get_sr_parts():
    if "sr" not in _MODELS:
        from transformers import Swin2SRForImageSuperResolution, Swin2SRImageProcessor

        processor = Swin2SRImageProcessor.from_pretrained(SR_MODEL_ID)
        model = Swin2SRForImageSuperResolution.from_pretrained(SR_MODEL_ID)
        model.eval()
        _MODELS["sr"] = (model, processor)
    return _MODELS["sr"]


def warm_cpu_models() -> None:
    if torch is None:
        return
    try:
        _get_seg_model()
        _get_sr_parts()
    except Exception as exc:  # pragma: no cover
        print(f"[warm] CPU 미리 올리기 실패, 첫 호출 때 올립니다: {exc}")


def _predict_mask(image: Image.Image, resolution: int) -> Image.Image:
    from torchvision import transforms

    model = _get_seg_model().to("cuda").half()
    try:
        tf = transforms.Compose([
            transforms.Resize((resolution, resolution)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])
        x = tf(image.convert("RGB")).unsqueeze(0).to("cuda").half()
        with torch.inference_mode():
            pred = model(x)[-1].sigmoid().float().cpu()[0].squeeze()
    finally:
        model.to("cpu")
    mask = transforms.ToPILImage()(pred).resize(image.size, Image.BILINEAR)
    return mask


def _upscale_x4(rgb: Image.Image) -> Image.Image:
    model, processor = _get_sr_parts()
    model = model.to("cuda")
    try:
        def run_tile(tile: np.ndarray) -> np.ndarray:
            th, tw = tile.shape[:2]
            tile_img = Image.fromarray((np.clip(tile, 0, 1) * 255.0).round().astype(np.uint8), "RGB")
            inputs = processor(images=tile_img, return_tensors="pt")
            pix = inputs["pixel_values"].to("cuda")
            with torch.inference_mode():
                rec = model(pixel_values=pix).reconstruction
            rec = rec.squeeze(0).float().clamp(0, 1).cpu().numpy().transpose(1, 2, 0)
            return rec[: th * SR_SCALE, : tw * SR_SCALE]

        arr = np.asarray(rgb.convert("RGB"), dtype=np.float32) / 255.0
        out = tiled_process(arr, run_tile)
    finally:
        model.to("cpu")
    return Image.fromarray((np.clip(out, 0, 1) * 255.0).round().astype(np.uint8), "RGB")


@spaces.GPU(duration=90)
def gpu_mask(image: Image.Image, resolution: int) -> Image.Image:
    mask = _predict_mask(image, resolution)
    torch.cuda.empty_cache()
    return mask


@spaces.GPU(duration=90)
def gpu_upscale(image: Image.Image) -> Image.Image:
    out = _upscale_x4(image)
    torch.cuda.empty_cache()
    return out


# ---------------------------------------------------------------------------
# 엔드포인트
# ---------------------------------------------------------------------------

def remove_bg(image, resolution=2048):
    try:
        image = _prepare(image)
    except ValueError as exc:
        raise _user_error(str(exc))
    res = 1024 if int(resolution or 2048) <= 1024 else 2048
    mask = gpu_mask(image.convert("RGB"), res)
    rgba = apply_mask(image, mask)
    return _save_png(rgba, "cutout.png"), _save_png(mask.convert("L"), "mask.png")


def upscale(image, scale_mode="4x"):
    t0 = time.time()
    try:
        image = _prepare(image)
    except ValueError as exc:
        raise _user_error(str(exc))
    src_size = image.size
    has_alpha = has_alpha_info(image)
    # 팔레트 이미지는 줄이기 전에 풀어야 색과 투명 경계가 깨지지 않는다.
    work, reduced = limit_long_side(image.convert("RGBA" if has_alpha else "RGB"))
    alpha = work.getchannel("A") if has_alpha else None
    up = gpu_upscale(work.convert("RGB"))
    if alpha is not None:
        up = up.convert("RGBA")
        up.putalpha(alpha.resize(up.size, Image.LANCZOS))
        up = zero_transparent_rgb(up)
    if scale_mode == "2x":
        target = (work.size[0] * 2, work.size[1] * 2)
        up = up.resize(target, Image.LANCZOS)
    info = (
        f"입력 {src_size[0]}x{src_size[1]}"
        + (f" (긴 변 {SR_MAX_INPUT}px로 줄여 {work.size[0]}x{work.size[1]}에서 처리)" if reduced else "")
        + f", 결과 {up.size[0]}x{up.size[1]} ({scale_mode}), {time.time() - t0:.1f}초"
    )
    return _save_png(up, f"upscaled-{scale_mode}.png"), info


def studio_cut(image, bg_preset="white", custom_hex="#FFFFFF", aspect="1:1", padding_pct=10.0,
               resolution=2048):
    t0 = time.time()
    try:
        image = _prepare(image)
    except ValueError as exc:
        raise _user_error(str(exc))
    res = 1024 if int(resolution or 2048) <= 1024 else 2048
    mask = gpu_mask(image.convert("RGB"), res)
    rgba = apply_mask(image, mask)
    if alpha_bbox(rgba) is None:
        raise _user_error("피사체를 찾지 못했습니다. 다른 사진으로 시도해 주세요.")
    background = resolve_background(bg_preset, custom_hex)
    aspect = aspect if aspect in ASPECTS else "original"
    out = compose_studio(rgba, background, aspect, float(padding_pct or 0), image.size)
    info = f"결과 {out.size[0]}x{out.size[1]}, 배경 {bg_preset}, 비율 {aspect}, 여백 {float(padding_pct or 0):.0f}%, {time.time() - t0:.1f}초"
    return _save_png(out, "studio-cut.png"), info


# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------

def build_demo():
    with gr.Blocks(title="SYNK Media Studio", delete_cache=(60, 600)) as demo:
        gr.Markdown("## SYNK Media Studio\n누끼, 4배 확대, 스튜디오 컷을 한곳에서 만듭니다.")
        with gr.Tab("누끼"):
            with gr.Row():
                with gr.Column():
                    rb_img = gr.Image(type="pil", image_mode=None, label="이미지")
                    rb_res = gr.Radio([1024, 2048], value=2048, label="처리 해상도")
                    rb_btn = gr.Button("배경 지우기", variant="primary")
                with gr.Column():
                    rb_out = gr.Image(type="filepath", format="png", label="RGBA PNG")
                    rb_mask = gr.Image(type="filepath", format="png", label="마스크")
            rb_btn.click(remove_bg, [rb_img, rb_res], [rb_out, rb_mask], api_name="remove_bg")
        with gr.Tab("확대"):
            with gr.Row():
                with gr.Column():
                    up_img = gr.Image(type="pil", image_mode=None, label="이미지 (긴 변 1024px 이하 권장)")
                    up_mode = gr.Radio(["4x", "2x"], value="4x", label="배율")
                    up_btn = gr.Button("확대하기", variant="primary")
                with gr.Column():
                    up_out = gr.Image(type="filepath", format="png", label="결과")
                    up_info = gr.Textbox(label="안내", interactive=False)
            up_btn.click(upscale, [up_img, up_mode], [up_out, up_info], api_name="upscale")
        with gr.Tab("스튜디오 컷"):
            with gr.Row():
                with gr.Column():
                    sc_img = gr.Image(type="pil", image_mode=None, label="이미지")
                    sc_bg = gr.Radio(list(BG_PRESETS.keys()) + ["custom"], value="white", label="배경")
                    sc_hex = gr.Textbox(value="#FFFFFF", label="custom 배경 색 (#RRGGBB)")
                    sc_aspect = gr.Radio(list(ASPECTS.keys()), value="1:1", label="비율")
                    sc_pad = gr.Slider(0, 40, value=10, step=1, label="여백 (%)")
                    sc_res = gr.Radio([1024, 2048], value=2048, label="처리 해상도")
                    sc_btn = gr.Button("만들기", variant="primary")
                with gr.Column():
                    sc_out = gr.Image(type="filepath", format="png", label="결과")
                    sc_info = gr.Textbox(label="안내", interactive=False)
            sc_btn.click(studio_cut, inputs=[sc_img, sc_bg, sc_hex, sc_aspect, sc_pad, sc_res],
                         outputs=[sc_out, sc_info], api_name="studio_cut")
    return demo


demo = build_demo() if gr is not None else None

if __name__ == "__main__" and demo is not None:
    warm_cpu_models()
    demo.queue(default_concurrency_limit=1).launch()
