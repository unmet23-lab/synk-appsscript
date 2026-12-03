"""사진 배경 1초 지우기 스튜디오 — 공개 ZeroGPU Space (SYNK, yuhobuilds).

모델: ZhengPeng7/BiRefNet (MIT, 1024x1024)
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
import math
import os
import re
import shutil
import tempfile
import threading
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

ImageSlider = None
if gr is not None:
    # 내장판이 있으면 먼저 쓴다. 두 판의 컴포넌트 이름이 같아 패키지판을 쓰면 시작 위치 값이 무시된다.
    ImageSlider = getattr(gr, "ImageSlider", None)
    if ImageSlider is None:
        try:
            from gradio_imageslider import ImageSlider  # type: ignore
        except ImportError:
            pass

MODEL_ID = "ZhengPeng7/BiRefNet"
MODEL_REVISION = "e2bf8e4460fc8fa32bba5ea4d94b3233d367b0e4"  # 원격 코드가 바뀌어 들어오지 않게 고정
MODEL_RES = 1024
MAX_CANVAS = 4096
PREVIEW_MAX = 1600
TEMP_MAX_AGE_SEC = 300  # 안내 문구의 「최대 5분」
# (검사 주기, 보관 시간) 초. 파일은 최대 주기+보관 시간만큼 남으므로 둘을 더해 5분 안에 들게 한다.
CACHE_SWEEP = (30, 240)
ALPHA_BBOX_THRESHOLD = 8
HERE = os.path.dirname(os.path.abspath(__file__))

PAPER = "#FAFAF8"
INK = "#161616"
ACCENT = "#F5C445"
PREVIEW_BG = (236, 236, 232)  # 투명 결과 미리보기 바탕(무늬 없는 연회색)

BG_TRANSPARENT = "투명 배경 (PNG)"
BG_CUSTOM = "직접 색 고르기"
BG_CHOICES = {
    BG_TRANSPARENT: None,
    "흰 배경 (상품, 중고거래)": (255, 255, 255),
    "크림 스튜디오": (246, 241, 231),
    "하늘 스튜디오": (227, 238, 249),
    "연회색 스튜디오": (237, 237, 237),
    BG_CUSTOM: "custom",
}
ASPECT_ORIGINAL = "원본 그대로"
ASPECT_CHOICES = {
    ASPECT_ORIGINAL: None,
    "정사각형 1:1 (중고거래, 프로필)": 1.0,
    "세로 4:5 (인스타그램)": 4 / 5,
    "증명, 여권 3:4": 3 / 4,
}

TITLE = "사진 배경 1초 지우기 스튜디오"
SUBTITLE = (
    "중고거래 사진, 상품 컷, 프로필 사진 배경을 깔끔하게 지우고 원하는 색과 비율로 바로 저장하세요. "
    "개인과 상업 용도 모두 무료로 쓸 수 있습니다."
)
FOOTER = (
    "올린 사진과 결과 파일은 다운로드에 필요한 짧은 시간(최대 5분)만 임시 보관된 뒤 자동 삭제됩니다. "
    "MIT 라이선스 오픈소스 모델(BiRefNet)을 사용해 상업적 용도로도 자유롭게 활용할 수 있습니다. "
    "(SYNK synk.im, yuhobuilds)"
)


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


def resolve_background(style: str, custom_color):
    value = BG_CHOICES.get(style, (255, 255, 255))
    if value == "custom":
        return parse_hex_color(custom_color)
    return value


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
    return max(1, int(round(h * ratio))), max(1, int(round(h)))


def render_region(image: Image.Image, box, size: tuple[int, int], offset: tuple[int, int],
                  canvas_size: tuple[int, int], fill=PAPER) -> Image.Image:
    """image의 box 영역이 캔버스의 offset 자리에 size 크기로 놓이는 좌표계 그대로 원본 전체를 그린다(RGB).

    원본 밖은 fill 색으로 채운다. 피사체를 놓을 때와 같은 변환이라 전후 사진의 위치와 크기가 정확히 겹친다.
    """
    canvas = Image.new("RGB", canvas_size, fill)
    sx, sy = size[0] / (box[2] - box[0]), size[1] / (box[3] - box[1])
    # 원본이 보이는 캔버스 범위(정수 픽셀)와 그에 대응하는 원본 좌표
    x0 = max(0, math.ceil(offset[0] - box[0] * sx - 1e-6))
    y0 = max(0, math.ceil(offset[1] - box[1] * sy - 1e-6))
    x1 = min(canvas_size[0], math.floor(offset[0] + (image.size[0] - box[0]) * sx + 1e-6))
    y1 = min(canvas_size[1], math.floor(offset[1] + (image.size[1] - box[1]) * sy + 1e-6))
    if x1 <= x0 or y1 <= y0:
        return canvas
    source = (
        max(0.0, box[0] + (x0 - offset[0]) / sx),
        max(0.0, box[1] + (y0 - offset[1]) / sy),
        min(float(image.size[0]), box[0] + (x1 - offset[0]) / sx),
        min(float(image.size[1]), box[1] + (y1 - offset[1]) / sy),
    )
    canvas.paste(image.convert("RGB").resize((x1 - x0, y1 - y0), Image.LANCZOS, box=source), (x0, y0))
    return canvas


def compose_pair(original: Image.Image, rgba: Image.Image, background, ratio: float | None, padding_pct: float,
                 fit_padding: bool, max_canvas: int = MAX_CANVAS) -> tuple[Image.Image, Image.Image]:
    """(원본을 결과와 같은 좌표계로 옮긴 사진, 배경을 입힌 결과) 한 쌍.

    비율을 골랐거나 여백 맞춤을 켰으면 피사체를 가운데 둔다.
    결과는 background가 None이면 RGBA(투명 유지), 아니면 RGB.
    """
    rgba = rgba.convert("RGBA")
    if ratio is None and not fit_padding:
        canvas = rgba
        original_aligned = original.convert("RGB")
    else:
        box = alpha_bbox(rgba) or (0, 0, *rgba.size)
        sw, sh = box[2] - box[0], box[3] - box[1]
        r = ratio if ratio is not None else rgba.size[0] / max(1, rgba.size[1])
        cw, ch = canvas_size_for(sw, sh, r, padding_pct)
        scale = min(1.0, max_canvas / max(cw, ch))
        if scale < 1.0:
            cw, ch = max(1, int(cw * scale)), max(1, int(ch * scale))
            sw, sh = max(1, int(sw * scale)), max(1, int(sh * scale))
        ox, oy = (cw - sw) // 2, (ch - sh) // 2
        subject = rgba.resize((sw, sh), Image.LANCZOS, box=box)
        canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        canvas.alpha_composite(subject, (ox, oy))
        original_aligned = render_region(original, box, (sw, sh), (ox, oy), (cw, ch))
    if background is None:
        return original_aligned, canvas
    bg = Image.new("RGBA", canvas.size, tuple(background) + (255,))
    bg.alpha_composite(canvas)
    return original_aligned, bg.convert("RGB")


def fit_on_canvas(image: Image.Image, size: tuple[int, int], fill=(250, 250, 248)) -> Image.Image:
    """비율을 지키며 size 캔버스 가운데에 맞춘다(RGB)."""
    img = image
    if img.mode in ("RGBA", "LA"):
        base = Image.new("RGBA", img.size, tuple(fill) + (255,))
        base.alpha_composite(img.convert("RGBA"))
        img = base
    img = img.convert("RGB")
    w, h = img.size
    s = min(size[0] / w, size[1] / h)
    resized = img.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    canvas = Image.new("RGB", size, tuple(fill))
    canvas.paste(resized, ((size[0] - resized.size[0]) // 2, (size[1] - resized.size[1]) // 2))
    return canvas


def compare_pair(original_aligned: Image.Image, result: Image.Image, max_side: int = PREVIEW_MAX):
    """좌표계를 맞춘 원본과 결과를 같은 크기 미리보기로 줄인 한 쌍."""
    w, h = result.size
    s = min(1.0, max_side / max(w, h))
    size = (max(1, round(w * s)), max(1, round(h * s)))
    before = fit_on_canvas(original_aligned, size, fill=(250, 250, 248))
    after = fit_on_canvas(result, size, fill=PREVIEW_BG)
    return before, after


def info_line(seconds: float, size: tuple[int, int], transparent: bool) -> str:
    tail = " 투명 배경이 그대로 살아 있는 PNG입니다." if transparent else ""
    return f"{seconds:.1f}초 만에 끝났어요. 결과 크기는 {size[0]}×{size[1]} 픽셀입니다.{tail}"


def find_examples(folder: str = os.path.join(HERE, "examples")) -> list[list[str]]:
    if not os.path.isdir(folder):
        return []
    files: list[str] = []
    for pattern in ("*.jpg", "*.jpeg", "*.png", "*.JPG", "*.JPEG", "*.PNG"):
        files.extend(glob.glob(os.path.join(folder, pattern)))
    return [[f] for f in sorted(set(files))]


def _cleanup_old_temp(max_age_sec: float = TEMP_MAX_AGE_SEC) -> None:
    """오래된 결과 임시 폴더(synk-bg-*)를 지운다. 실패해도 처리는 계속한다."""
    now = time.time()
    for path in glob.glob(os.path.join(glob.escape(tempfile.gettempdir()), "synk-bg-*")):
        try:
            if os.path.isdir(path) and now - os.path.getmtime(path) >= max_age_sec:
                shutil.rmtree(path, ignore_errors=True)
        except OSError:
            continue


def _save_png(image: Image.Image) -> str:
    _cleanup_old_temp()
    out_dir = tempfile.mkdtemp(prefix="synk-bg-")
    # 다음 손님이 없어도 제때 지워지게 한다.
    timer = threading.Timer(CACHE_SWEEP[1], shutil.rmtree, args=(out_dir,), kwargs={"ignore_errors": True})
    timer.daemon = True
    timer.start()
    path = os.path.join(out_dir, "배경지운사진.png")
    image.save(path, format="PNG")
    return path


# ---------------------------------------------------------------------------
# 모델(CPU 캐시 → GPU 함수 안에서만 cuda)
# ---------------------------------------------------------------------------

_MODELS: dict[str, Any] = {}


def _get_model():
    if "seg" not in _MODELS:
        from transformers import AutoModelForImageSegmentation

        model = AutoModelForImageSegmentation.from_pretrained(MODEL_ID, revision=MODEL_REVISION, trust_remote_code=True)
        model.eval()
        _MODELS["seg"] = model
    return _MODELS["seg"]


def warm_cpu_models() -> None:
    if torch is None:
        return
    try:
        _get_model()
    except Exception as exc:  # pragma: no cover
        print(f"[warm] CPU 미리 올리기 실패, 첫 호출 때 올립니다: {exc}")


@spaces.GPU(duration=45)
def gpu_mask(image: Image.Image) -> Image.Image:
    from torchvision import transforms

    model = _get_model().to("cuda").half()
    try:
        tf = transforms.Compose([
            transforms.Resize((MODEL_RES, MODEL_RES)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])
        x = tf(image.convert("RGB")).unsqueeze(0).to("cuda").half()
        with torch.inference_mode():
            pred = model(x)[-1].sigmoid().float().cpu()[0].squeeze()
    finally:
        model.to("cpu")
        torch.cuda.empty_cache()
    return transforms.ToPILImage()(pred).resize(image.size, Image.BILINEAR)


# ---------------------------------------------------------------------------
# 처리
# ---------------------------------------------------------------------------

def process(image, bg_style=BG_TRANSPARENT, custom_color="#FFFFFF",
            aspect=ASPECT_ORIGINAL, padding=10, fit_padding=False):
    t0 = time.time()
    if image is None:
        raise gr.Error("먼저 사진을 올려 주세요.")
    if isinstance(image, np.ndarray):
        image = Image.fromarray(image)
    image = ImageOps.exif_transpose(image)
    has_in_alpha = has_alpha_info(image)
    image = image.convert("RGBA" if has_in_alpha else "RGB")
    if max(image.size) > MAX_CANVAS:
        s = MAX_CANVAS / max(image.size)
        image = image.resize(tuple(max(1, round(v * s)) for v in image.size), Image.LANCZOS)
    mask = gpu_mask(image.convert("RGB")).convert("L")
    if has_in_alpha:
        mask = combine_alpha(np.asarray(image.getchannel("A"), dtype=np.uint16), mask)
        # 전후 비교의 원본 쪽에 투명 영역에 숨은 색이 드러나지 않게 종이색 위에 얹는다.
        original = Image.new("RGBA", image.size, PAPER)
        original.alpha_composite(image)
    else:
        original = image
    rgba = image.convert("RGBA")
    rgba.putalpha(mask)
    if alpha_bbox(rgba) is None:
        raise gr.Error("사진에서 주인공을 찾지 못했어요. 물건이나 사람이 또렷한 사진으로 다시 해 보세요.")
    background = resolve_background(bg_style, custom_color)
    ratio = ASPECT_CHOICES.get(aspect)
    original_aligned, result = compose_pair(original, rgba, background, ratio, float(padding or 0), bool(fit_padding))
    if result.mode == "RGBA":
        result = zero_transparent_rgb(result)
    path = _save_png(result)
    before, after = compare_pair(original_aligned, result)
    return (before, after), path, info_line(time.time() - t0, result.size, background is None)


# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------

CSS = f"""
html, body, .dark, .dark .gradio-container {{ background: {PAPER} !important; color: {INK} !important; color-scheme: light !important; }}
.gradio-container {{ background: {PAPER} !important; color: {INK}; max-width: 1120px !important; margin: 0 auto !important; padding-top: 20px !important; }}
#synk-title h1 {{ font-size: 30px; font-weight: 700; color: {INK}; margin: 8px 0 4px; letter-spacing: -0.01em; }}
#synk-title p {{ font-size: 16px; color: #3A3A38; margin: 0 0 8px; line-height: 1.6; }}
#synk-footer p {{ font-size: 13px; color: #5A5A56; line-height: 1.6; }}
#synk-info p {{ font-size: 14px; color: {INK}; }}
a {{ text-decoration: none; }}
"""


# 다크 모드 브라우저에서도 밝은 스튜디오 톤으로 연다.
HEAD = (
    "<script>try{document.documentElement.classList.remove('dark');"
    "document.body&&document.body.classList.remove('dark');}catch(e){}</script>"
)


def build_theme():
    theme = gr.themes.Base(
        primary_hue=gr.themes.colors.yellow,
        neutral_hue=gr.themes.colors.stone,
        font=[gr.themes.GoogleFont("Noto Sans KR"), "sans-serif"],
        radius_size=gr.themes.sizes.radius_md,
    ).set(
        body_background_fill=PAPER,
        body_text_color=INK,
        background_fill_primary="#FFFFFF",
        background_fill_secondary=PAPER,
        block_background_fill="#FFFFFF",
        block_border_color="#E6E4DE",
        block_shadow="none",
        button_primary_background_fill=ACCENT,
        button_primary_background_fill_hover="#EDB935",
        button_primary_text_color=INK,
        button_primary_border_color=ACCENT,
        color_accent=ACCENT,
        color_accent_soft="#FDF3D6",
        link_text_color="#1D4ED8",
        block_label_text_color="#4A4A46",
        block_title_text_color=INK,
        input_background_fill="#FFFFFF",
        checkbox_background_color="#FFFFFF",
        checkbox_label_background_fill="#F3F2EE",
        checkbox_label_background_fill_selected="#FDF3D6",
        checkbox_label_text_color=INK,
        checkbox_label_text_color_selected=INK,
        body_background_fill_dark=PAPER,
        body_text_color_dark=INK,
        background_fill_primary_dark="#FFFFFF",
        background_fill_secondary_dark=PAPER,
        block_background_fill_dark="#FFFFFF",
        block_border_color_dark="#E6E4DE",
        block_label_text_color_dark="#4A4A46",
        block_title_text_color_dark=INK,
        input_background_fill_dark="#FFFFFF",
        checkbox_background_color_dark="#FFFFFF",
        checkbox_label_background_fill_dark="#F3F2EE",
        checkbox_label_background_fill_selected_dark="#FDF3D6",
        checkbox_label_text_color_dark=INK,
        checkbox_label_text_color_selected_dark=INK,
        button_primary_background_fill_dark=ACCENT,
        button_primary_background_fill_hover_dark="#EDB935",
        button_primary_text_color_dark=INK,
        button_primary_border_color_dark=ACCENT,
        color_accent_soft_dark="#FDF3D6",
    )
    # 위에 적지 않은 나머지 다크 변수(테두리, 보조 글자, 라벨 바탕 등)도 밝은 값과 같게 둔다.
    for name in [n for n in vars(theme) if n.endswith("_dark")]:
        light = getattr(theme, name[: -len("_dark")], None)
        if light is not None:
            setattr(theme, name, light)
    return theme


def build_slider():
    label = "전후 비교 (가운데 막대를 밀어 보세요)"
    for center in ({"slider_position": 50}, {"position": 0.5}):  # Gradio 내장판, 구버전 패키지판
        try:
            return ImageSlider(label=label, type="pil", **center)
        except TypeError:
            continue
    return ImageSlider(label=label, type="pil")


def build_demo():
    with gr.Blocks(title=TITLE, theme=build_theme(), css=CSS, head=HEAD, delete_cache=CACHE_SWEEP) as demo:
        gr.Markdown(f"# {TITLE}\n\n{SUBTITLE}", elem_id="synk-title")
        with gr.Row(equal_height=False):
            with gr.Column(scale=5):
                image = gr.Image(type="pil", label="사진 올리기", image_mode=None, height=360)
                bg_style = gr.Radio(list(BG_CHOICES.keys()), value=BG_TRANSPARENT, label="배경 스타일")
                custom_color = gr.ColorPicker(value="#FFFFFF", label="직접 고른 배경 색",
                                              visible=False)
                aspect = gr.Radio(list(ASPECT_CHOICES.keys()), value=ASPECT_ORIGINAL, label="사진 비율")
                padding = gr.Slider(0, 25, value=10, step=1, label="여백 크기 (%)",
                                    info="비율을 고르거나 아래 칸을 켜면 주인공을 가운데에 두고 이만큼 여백을 남깁니다.")
                fit_padding = gr.Checkbox(value=False, label="원본 비율에서도 여백 맞춰 가운데 놓기")
                run = gr.Button("배경 지우기", variant="primary", size="lg")
            with gr.Column(scale=6):
                if ImageSlider is not None:
                    compare = build_slider()
                else:
                    compare = gr.Gallery(label="전후 비교", columns=2, height=420)
                download = gr.File(label="바로 저장하기 (고화질 PNG)")
                info = gr.Markdown(elem_id="synk-info")

        examples = find_examples()
        if examples:
            gr.Examples(examples=examples, inputs=[image], label="예시 사진으로 해 보기")

        gr.Markdown(FOOTER, elem_id="synk-footer")

        bg_style.change(lambda s: gr.update(visible=(s == BG_CUSTOM)), bg_style, custom_color,
                        api_name=False, queue=False)

        def _run(*args):
            pair, path, text = process(*args)
            return (pair if ImageSlider is not None else list(pair)), path, text

        run.click(
            _run,
            inputs=[image, bg_style, custom_color, aspect, padding, fit_padding],
            outputs=[compare, download, info],
            api_name="process",
        )
    return demo


demo = build_demo() if gr is not None else None

if __name__ == "__main__" and demo is not None:
    warm_cpu_models()
    demo.queue(default_concurrency_limit=2).launch()
