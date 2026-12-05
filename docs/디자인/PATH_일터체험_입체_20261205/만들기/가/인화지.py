# 가 · 하루의 줄(입체): 카드에 인쇄할 그림을 만든다(2026-12-05).
#   python -X utf8 인화지.py <결과 폴더>
# 앞면: 15×10cm 카드 전체(1mm = 16px). 흰 여백 7mm, 사진 칸 136×63mm(사진 아래 18%만 자르고 위는 그대로), 아래 여백 30mm.
#   아래 여백은 손글씨 일터 이름 자리다. 이름은 여기 그리지 않고 블렌더에서 종이 재질에 잉크로 섞는다(12-05 손글씨).
# 곧 열릴 셋의 앞면: 같은 인화지에 사진 칸 136×38mm. 그 일터의 빈 자리 사진이 옅고 따뜻한 회색으로 막 떠오르는 현상 중인 모습이고,
#   아래 여백 55mm는 두 줄 손글씨 이름과 그보다 작은 「곧 열려요」 자리다(휴대폰에서 둘 다 30px 이상이면서 크기 차이가 보이게).
# 뒷면: 그 일터의 다섯 장면을 세로 사진 다섯 칸으로(칸 24.48×36.72mm, 사이 3.4mm). 숫자는 두지 않는다(손글씨로 받지 않은 글은 뺀다).
# 사진은 저장소 experiences/path-vr/workday/jobs/<id>/places/의 원본만 쓴다(새 인물 없음). 자를 때는 얼굴 가운데를 칸 가운데에 두고
# 위는 사진 맨 위부터 잘라 머리가 잘리지 않게 한다. 면지 인화처럼 검정을 조금 들고 채도를 조금 낮춘다.
import os, sys, json
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

REPO = 'D:/SYNK-worktrees/SYNK-appsscript/workday-boost-704da3'
JOBS = REPO + '/experiences/path-vr/workday/jobs'
OUT = os.path.join(sys.argv[1], 'tex'); os.makedirs(OUT, exist_ok=True)
PX = 16                      # 1mm에 16px
CW, CH = 150, 100            # 카드(mm)
M = 7.0                      # 흰 여백(mm)
WIN = (M, M, CW - 2 * M, 63.0)                    # 사진 칸 x, y, w, h(mm): 아래 여백 30mm에 일터 이름을 크게
CELL_W = (CW - 2 * M - 4 * 3.4) / 5               # 24.48mm
CELL_H = CELL_W * 1.5                               # 36.72mm(2:3)
CELL_TOP = round((17.0 + CH - CELL_H) / 2, 2)      # 뒷면 칸 윗변(mm): 집게 다리 끝(윗변에서 17mm)과 아래 끝 사이 가운데(숫자를 뺐다)
WIN_C = (M, M, CW - 2 * M, 38.0)                    # 곧 열릴 셋의 사진 칸: 아래 여백 55mm에 두 줄 이름과 「곧 열려요」
# 곧 열릴 셋의 현상 중인 사진: 사람이 없는 빈 자리 사진(장면 원본), 세로 자를 자리(위 끝 비율)
COMING_PLAN = {'medical-coordinator': ('clinic-front', 0.22), 'customer-care': ('desk', 0.30), 'trade-office': ('desk', 0.33)}

# 대표 사진과 다섯 장면(job.json의 장면 차례). fx, fy는 얼굴 가운데(사진 폭 · 높이 비율, 접촉 인화지에서 잰 값), h는 자를 높이 비율.
PLAN = {
    'care-home': {'front': 'office-senior', 'scenes': [
        ('office-senior', 0.372, 0.22, 0.92),       # 1 출근: 사무실 앞 선배
        ('nurse-night', 0.632, 0.27, 0.92),         # 2 아침 인계: 밤 근무를 마친 요양보호사(job.json nurse-morning)
        ('room-table-soonja', 0.622, 0.27, 0.92),   # 3 아침 인사와 식사: 김순자 어르신의 아침 식사
        ('dining-okbun', 0.365, 0.25, 0.92),        # 4 오후: 최옥분 어르신
        ('nurse-senior', 0.338, 0.33, 0.92)]},      # 5 저녁 인계: 선배 요양보호사(job.json nurse-evening)
    'hotel-front': {'front': 'front-senior', 'scenes': [
        ('front-senior', 0.406, 0.26, 0.92),        # 1 출근과 인계
        ('front-checkout', 0.668, 0.30, 0.92),      # 2 아침 체크아웃: 손님 얼굴로 자르고 왼쪽 끝 직원 뒷머리는 칸 밖
        ('front-misuk', 0.418, 0.26, 0.92),         # 3 이른 체크인: 오미숙 손님
        ('lobby-misuk', 0.375, 0.27, 0.92),         # 4 로비의 부탁과 전화: 로비의 오미숙 손님
        ('back-office-evening', 0.636, 0.24, 0.92)]},   # 5 교대 인계: 저녁 근무 직원(앉은 선배는 칸 밖)
    'duty-free': {'front': 'counter-senior', 'scenes': [
        ('briefing', 0.49, 0.28, 1.0),              # 1 출근과 조회: 층 매니저와 선배 두 얼굴이 다 들게 높이 전체
        ('counter-reseller', 0.583, 0.17, 0.92),    # 2 문을 열자마자
        ('counter-guest', 0.688, 0.31, 0.92),       # 3 같은 말을 쓰는 손님: 손님 얼굴로 자르고 왼쪽 직원은 칸 밖
        ('shelf-kyunghee', 0.418, 0.33, 0.92),      # 4 오후 손님: 이경희 손님
        ('counter-senior', 0.625, 0.24, 0.92)]},    # 5 마감
}


def print_tone(im):
    """면지 인화: 검정을 조금 들고(잉크가 종이에 먹은 깊이) 채도와 대비를 아주 조금 낮춘다."""
    im = ImageEnhance.Color(im).enhance(0.94)
    im = ImageEnhance.Contrast(im).enhance(0.96)
    lut = [round(7 + v * (250 - 7) / 255) for v in range(256)]
    return im.point(lut * 3)


def mm(v): return round(v * PX)


def developing(im, w, h):
    """현상 중인 인화지: 흑백으로 바꿔 아주 부드럽게 흐리고, 따뜻한 옅은 회색 바탕 위로 어두운 자리만 조금 떠오르게 한다.
    가운데가 조금 먼저 떠오르고 가장자리는 더 옅다(점 무늬 없이 매끈하게)."""
    g = np.asarray(im.convert('L').resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.2)), np.float32) / 255.0
    dark = 1.0 - g                                              # 사진의 어두운 정도
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.sqrt(((xx / w - 0.48) / 0.62) ** 2 + ((yy / h - 0.46) / 0.80) ** 2)
    gain = 0.62 - 0.30 * np.clip(r, 0, 1) ** 1.6                # 가운데 0.62 → 가장자리 0.32
    t = np.clip(dark * gain, 0, 1)[..., None]
    base = np.array([226, 220, 210], np.float32)               # 막 떠오르는 유제의 따뜻한 옅은 회색
    deep = np.array([150, 141, 128], np.float32)               # 가장 짙게 떠오른 자리도 따뜻한 회색에서 멈춘다
    out = base + (deep - base) * t
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8), 'RGB')


def crop_portrait(path, fx, fy, hfrac, aspect):
    im = Image.open(path).convert('RGB'); W, H = im.size
    ch = H * hfrac; cw = ch * aspect
    x0 = min(max(fx * W - cw / 2, 0), W - cw)
    y0 = 0.0 if hfrac < 1 else 0.0
    return im.crop((round(x0), round(y0), round(x0 + cw), round(y0 + ch))), (x0 / W, (x0 + cw) / W)


report = {}
for job, plan in PLAN.items():
    # 앞면
    card = Image.new('RGB', (mm(CW), mm(CH)), (255, 255, 255))
    ph = Image.open(f'{JOBS}/{job}/places/{plan["front"]}.jpg').convert('RGB')
    x, y, w, h = WIN
    W0, H0 = ph.size; ph = ph.crop((0, 0, W0, round(W0 * h / w)))   # 위는 두고 아래만 잘라 머리가 잘리지 않게
    card.paste(print_tone(ph.resize((mm(w), mm(h)), Image.LANCZOS)), (mm(x), mm(y)))
    card.save(f'{OUT}/front_{job}.png')
    # 뒷면(뒤에서 보는 사람에게 왼쪽부터 1~5)
    back = Image.new('RGB', (mm(CW), mm(CH)), (255, 255, 255))
    spans = []
    for i, (name, fx, fy, hf) in enumerate(plan['scenes']):
        cell, span = crop_portrait(f'{JOBS}/{job}/places/{name}.jpg', fx, fy, hf, CELL_W / CELL_H)
        cx = M + i * (CELL_W + 3.4)
        back.paste(print_tone(cell.resize((mm(CELL_W), mm(CELL_H)), Image.LANCZOS)), (mm(cx), mm(CELL_TOP)))
        spans.append({'photo': name, 'crop_x': [round(span[0], 3), round(span[1], 3)]})
    back.save(f'{OUT}/back_{job}.png')
    report[job] = {'front': plan['front'], 'scenes': spans}
    print(job, 'ok')

for job, (name, top) in COMING_PLAN.items():
    card = Image.new('RGB', (mm(CW), mm(CH)), (255, 255, 255))
    ph = Image.open(f'{JOBS}/{job}/places/{name}.jpg').convert('RGB')
    x, y, w, h = WIN_C
    W0, H0 = ph.size; ch = W0 * h / w; y0 = min(max(top * H0, 0), H0 - ch)
    ph = ph.crop((0, round(y0), W0, round(y0 + ch)))
    card.paste(developing(ph, mm(w), mm(h)), (mm(x), mm(y)))
    card.save(f'{OUT}/front_{job}.png')
    report[job] = {'front': name, 'crop_y': [round(y0 / H0, 3), round((y0 + ch) / H0, 3)]}
    print(job, 'ok(현상 중)')

layout = {'card_mm': [CW, CH], 'margin_mm': M, 'window_mm': WIN, 'window_coming_mm': WIN_C, 'cell_mm': [CELL_W, CELL_H],
          'cell_top_mm': CELL_TOP, 'cell_gap_mm': 3.4, 'px_per_mm': PX, 'jobs': report}
json.dump(layout, open(f'{OUT}/layout.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('layout', json.dumps(layout, ensure_ascii=False)[:300])
