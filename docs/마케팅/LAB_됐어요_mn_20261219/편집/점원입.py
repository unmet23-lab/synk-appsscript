# 점원이 말하는 네 줄에서 입이 닫혀 있어, 받은 장면 위에서 말소리에 맞춰 입을 여닫는다. 새로 굽지 않는다.
# 스톱모션 인형이 입 모양을 갈아 끼우는 것과 같다. 얼굴의 움직임을 장마다 따라가고, 웃는 입 선을 지운 자리에 그 소리의 입 모양을 앉힌다.
#   python -X utf8 점원입.py <칸> <들어올 1080p.mp4> <나올 1080p.mp4>      · 입 모양만 보기: 끝에 --모양 을 붙이고 나올 파일을 .jpg로
# 칸마다 값은 아래 「칸」, 글자마다 입 모양은 「소리」에 있다. 목소리 파일은 새로 만들지 않는다.
import json, subprocess, sys
import numpy as np, cv2
sys.stdout.reconfigure(encoding='utf-8'); cv2.setNumThreads(4)
W, H = 1080, 1920; SW = 'accurate_rnd+full_chroma_int'

# 기준 장, 그 장에서 입의 왼쪽 끝과 오른쪽 끝(대강), 손볼 장, 말소리 시각 = 장/24*빠르기 + 더할 초
칸 = {
    's1': dict(기준=16, 왼=(696, 905), 오른=(735, 898), 장=(5, 34), 소리='봉투', 배=1.0, 더=-0.25),
    's3': dict(기준=21, 왼=(710, 893), 오른=(752, 893), 장=(6, 35), 소리='봉투', 배=1.0, 더=-0.30),
    's7': dict(기준=60, 왼=(726, 785), 오른=(768, 780), 장=(55, 66), 소리='영수증', 배=1 / 1.2, 더=13 - 0.25 / 1.2 - 14.75),
    's8': dict(기준=5, 왼=(645, 768), 오른=(702, 750), 장=(0, 22), 소리='영수증', 배=1.0, 더=0.2167),
    's9': dict(기준=20, 왼=(463, 873), 오른=(521, 842), 장=(7, 36), 소리='이것도', 배=1.0, 더=-0.35),
}
# 소리마다 (한가운데 초, 벌림 0~1, 너비 비율, 둥글기 0~1). 초는 말소리 크기 봉우리에서 쟀다
소리 = {   # 입술이 닿는 ㅂ, ㅍ에서만 다 닫고, 나머지 사이는 반쯤만 줄인다(다 닫으면 낱말 한가운데서 입이 튄다)
    '봉투': [(0.00, 0, 1, 0), (0.03, 0.06, 0.9, 0.2), (0.07, 0.50, 0.65, 0.8), (0.11, 0.70, 0.52, 1), (0.155, 0.50, 0.50, 1), (0.197, 0.24, 0.52, 1), (0.238, 0.50, 0.42, 1), (0.28, 0.54, 0.42, 1), (0.30, 0.30, 0.55, 0.9),
           (0.325, 0.0, 0.85, 0.2), (0.385, 0.0, 0.95, 0.1), (0.425, 0.52, 1.0, 0), (0.455, 0.46, 0.98, 0), (0.49, 0.42, 0.65, 0.8), (0.52, 0.64, 0.56, 1), (0.562, 0.64, 0.60, 0.95), (0.605, 1.0, 0.94, 0), (0.645, 0.85, 0.96, 0),
           (0.69, 0.34, 1.0, 0), (0.73, 0.24, 1.0, 0), (0.78, 0.70, 1.0, 0), (0.82, 0.56, 0.9, 0.2), (0.855, 0.60, 0.65, 0.8), (0.895, 0.70, 0.54, 1), (0.94, 0.50, 0.65, 0.8), (0.985, 0.22, 0.85, 0.4), (1.03, 0, 1, 0)],
    '영수증': [(0.00, 0, 1, 0), (0.04, 0.35, 0.95, 0.1), (0.09, 0.74, 0.86, 0.3), (0.15, 0.55, 0.84, 0.3), (0.20, 0.24, 0.65, 0.7), (0.245, 0.50, 0.45, 1), (0.29, 0.55, 0.42, 1), (0.335, 0.44, 0.48, 1), (0.372, 0.28, 0.82, 0.35),
            (0.413, 0.56, 0.98, 0), (0.455, 0.38, 0.98, 0), (0.497, 0.22, 0.97, 0), (0.538, 0.50, 0.98, 0), (0.58, 0.24, 1.0, 0), (0.622, 0.58, 1.0, 0), (0.663, 0.46, 1.0, 0), (0.705, 0.18, 1.0, 0), (0.747, 0.62, 0.97, 0),
            (0.788, 1.0, 0.95, 0), (0.83, 0.85, 0.80, 0.4), (0.872, 0.70, 0.55, 1), (0.913, 0.56, 0.60, 0.85), (0.955, 0.30, 0.78, 0.5), (0.997, 0.12, 0.95, 0.1), (1.035, 0, 1, 0)],
    '이것도': [(0.00, 0, 1, 0), (0.055, 0.46, 1.0, 0), (0.10, 0.45, 1.0, 0), (0.138, 0.30, 0.95, 0.1), (0.18, 0.80, 0.88, 0.25), (0.222, 0.56, 0.88, 0.25), (0.263, 0.18, 0.80, 0.4), (0.305, 0.52, 0.62, 0.8), (0.347, 0.72, 0.50, 1),
            (0.388, 0.58, 0.55, 0.95), (0.43, 0.30, 0.78, 0.4), (0.472, 0.52, 0.96, 0), (0.513, 0.34, 1.0, 0), (0.555, 0.24, 1.0, 0), (0.60, 0.58, 1.0, 0), (0.638, 0.48, 1.0, 0), (0.68, 0.18, 1.0, 0), (0.72, 0.50, 0.98, 0),
            (0.765, 1.0, 0.95, 0), (0.805, 0.95, 0.85, 0.2), (0.847, 0.76, 0.65, 0.7), (0.888, 0.70, 0.55, 1), (0.93, 0.52, 0.65, 0.8), (0.972, 0.26, 0.82, 0.45), (1.01, 0.08, 0.97, 0.1), (1.045, 0, 1, 0)],
}
# 눈 감는 순간 받은 판의 왼쪽 눈이 속 빈 네모로 깨지는 장은, 곧 이어 나오는 감은 눈으로 덮는다. (고칠 장, 본 장, 기준 장에서 눈 가운데, 반지름)
눈 = {'s1': ((18, 19, 20), 22, (677, 874), (15, 12))}
먼저 = 0.03            # 입은 소리보다 조금 먼저 벌어진다
높이 = 0.62            # 다 벌렸을 때 높이 = 입 반너비의 몇 배
S = 6                  # 크게 그려 줄이는 배수


def 풀기(p):
    r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', p, '-vf', f'scale=in_color_matrix=bt709:flags={SW},format=bgr24', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], capture_output=True)
    if r.returncode: raise SystemExit(r.stderr.decode('utf-8', 'replace')[-300:])
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, H, W, 3).copy()


def 쓰기(F, p):
    e = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-vf', f'scale=out_color_matrix=bt709:out_range=tv:flags={SW},format=yuv420p',
                          '-c:v', 'libx264', '-crf', '8', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', p], stdin=subprocess.PIPE)
    for f in F: e.stdin.write(f.tobytes())
    e.stdin.close()
    if e.wait(): raise SystemExit('쓰기 실패')


def 어둠(g, k=15):
    """둘레 살보다 얼마나 어두운가(가는 선만 남는다)"""
    return np.clip(cv2.morphologyEx(g, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))).astype(np.float32) - g, 0, 255)


def 입선(g, 왼, 오른):
    """대강 준 두 끝 둘레에서 웃는 선을 찾아 (가운데, 반너비, 기울기, 굽이 다항식, 굵기)를 돌려준다"""
    왼, 오른 = np.array(왼, float), np.array(오른, float); c = (왼 + 오른) / 2; d = 오른 - 왼; 반 = np.hypot(*d) / 2; th = np.arctan2(d[1], d[0])
    D = 어둠(g)
    for _ in range(4):
        us = np.arange(-1.45 * 반, 1.45 * 반, 0.5); vs = np.arange(-0.55 * 반, 0.95 * 반, 0.5); U, V = np.meshgrid(us, vs)
        X = c[0] + U * np.cos(th) - V * np.sin(th); Y = c[1] + U * np.sin(th) + V * np.cos(th)
        P = cv2.remap(D, X.astype(np.float32), Y.astype(np.float32), cv2.INTER_LINEAR)
        P = np.where(P > 28, P, 0); m = (P > 0).astype(np.uint8); k, l, st, cen = cv2.connectedComponentsWithStats(m, connectivity=8)
        if k < 2: raise SystemExit('입 선을 못 찾음')
        j = 1 + int(np.argmax([st[q, 2] * (1.0 if abs(cen[q][0] * 0.5 - 1.45 * 반) < 0.8 * 반 else 0.1) for q in range(1, k)])); P = np.where(l == j, P, 0)
        열 = P.sum(0); 봉 = P.max(0); 있 = np.where(봉 > 0.5 * np.median(봉[봉 > 0]))[0]; u0, u1 = us[있[0]], us[있[-1]]
        vc = (P * V).sum(0)[있] / 열[있]; uu = us[있]
        왼쪽, 오른쪽 = np.array([u0, np.polyval(np.polyfit(uu, vc, 3), u0)]), np.array([u1, np.polyval(np.polyfit(uu, vc, 3), u1)])
        R = np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]]); a, b = c + R @ 왼쪽, c + R @ 오른쪽
        c = (a + b) / 2; d = b - a; 반 = np.hypot(*d) / 2; th = np.arctan2(d[1], d[0])
    굽 = np.polyfit(uu / ((u1 - u0) / 2) - (u0 + u1) / (u1 - u0), vc - np.interp(uu, [u0, u1], [왼쪽[1], 오른쪽[1]]), 4)
    굵 = float(np.median((P > 0.5 * P.max(0, keepdims=True)).sum(0)[있]) * 0.5)
    return dict(c=c, 반=반, th=th, 굽=굽, 굵=굵)


def 따라가기(F, k):
    """기준 장의 코와 입 둘레를 장마다 맞춰, 기준 자리 → 그 장 자리 변환을 돌려준다"""
    기, (a, b) = k['기준'], k['장']; m = 입선(cv2.cvtColor(F[기], cv2.COLOR_BGR2GRAY), k['왼'], k['오른']); c, 반 = m['c'], m['반']
    x0, x1, y0, y1 = [int(v) for v in (c[0] - 2.1 * 반, c[0] + 2.1 * 반, c[1] - 1.35 * 반, c[1] + 0.95 * 반)]     # 눈은 깜빡이니 넣지 않는다
    g = [cv2.GaussianBlur(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (0, 0), 1.0).astype(np.float32) for f in F[max(0, a - 1):min(len(F), b + 1)]]; o = max(0, a - 1)
    T = g[기 - o][y0:y1, x0:x1]; 덮 = np.full(T.shape, 255, np.uint8); M = {기: np.eye(2, 3, dtype=np.float32)}; 점 = {기: 1.0}
    for 걸음, 끝 in ((1, min(len(F), b)), (-1, a - 1)):
        앞 = np.array([[1, 0, x0], [0, 1, y0]], np.float32); i = 기 + 걸음
        while i != 끝 and 0 <= i < len(F):
            # 고개가 한 장 사이에 크게 움직여도 놓치지 않게, 앞 장 자리와 새로 찾은 자리 두 곳에서 시작해 더 잘 맞는 쪽을 쓴다
            px, py = int(round(앞[0, 2])), int(round(앞[1, 2])); 넓 = 45; sx, sy = max(0, px - 넓), max(0, py - 넓)
            창 = g[i - o][sy:sy + T.shape[0] + 2 * 넓, sx:sx + T.shape[1] + 2 * 넓]; q = cv2.minMaxLoc(cv2.matchTemplate(창, T, cv2.TM_CCOEFF_NORMED))[3]
            새 = 앞.copy(); 새[0, 2], 새[1, 2] = sx + q[0], sy + q[1]; 좋 = None
            for 처음 in (앞, 새):
                try: r, 뒤 = cv2.findTransformECC(T, g[i - o], 처음.copy(), cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6), None, 3)
                except cv2.error: continue
                if 좋 is None or r > 좋[0]: 좋 = (r, 뒤)
            if 좋 is None or 좋[0] < 0.80: raise SystemExit(f'{i}장에서 얼굴을 놓침 {좋 and 좋[0]}')
            r, 앞 = 좋
            A = 앞.copy(); A[:, 2] = 앞[:, 2] - 앞[:, :2] @ np.array([x0, y0], np.float32); M[i] = A; 점[i] = r; i += 걸음
    return m, M, 점


def 입그림(m, 벌, 너, 둥, 씨=0):
    """기준 자리(가운데 0,0 · 가로 u · 아래 v)에 앉힐 입을 S배로 그린다 → (BGR, 알파, 원점 u0·v0)"""
    반, 굵 = m['반'], m['굵']; u0, u1, v0, v1 = -1.35 * 반, 1.35 * 반, -0.8 * 반, 1.5 * 반
    U, V = np.meshgrid(np.arange(u0, u1, 1 / S), np.arange(v0, v1, 1 / S)); a = 반 * 너; h = 벌 * 높이 * 반 * (1 + 0.55 * 둥)     # 동그란 소리는 위아래로 더 연다
    rng = np.random.default_rng(7 + 씨)
    결 = lambda s, n: cv2.GaussianBlur(rng.standard_normal(U.shape).astype(np.float32), (0, 0), s * S) * n * s * S * 3.5
    골 = float(np.polyval(m['굽'], 0.0))

    def 선둘(X):
        반원 = np.sqrt(np.clip(1 - X ** 2, 0, 1)); 선 = np.polyval(m['굽'], X) * (0.35 + 0.65 * 너)
        return (1 - 둥) * 선 + 둥 * (골 - 0.40 * h * 반원), (1 - 둥) * (선 + h * 반원 ** 1.35) + 둥 * (골 + 0.60 * h * 반원)
    X = np.clip(U / a, -1, 1); 위, _ = 선둘(X); x = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 181)); 윗, 밑 = 선둘(x)
    점 = np.round(np.concatenate([np.stack([x * a, 윗], 1), np.stack([x * a, 밑], 1)[::-1]]) * S * 16 - np.array([u0, v0]) * S * 16).astype(np.int32)
    판 = np.zeros(U.shape, np.uint8); cv2.fillPoly(판, [점], 255, cv2.LINE_8, 4); cv2.polylines(판, [점], True, 255, 1, cv2.LINE_8, 4)
    밖 = (cv2.distanceTransform(255 - 판, cv2.DIST_L2, 5) - cv2.distanceTransform(판, cv2.DIST_L2, 5)) / S     # 입 가장자리까지 실제 거리(밖이 양수)
    떨 = (결(1.0, 0.26) + 결(2.2, 0.24)) * float(np.clip(반 / 45, 0.35, 1))                                                  # 양모 가장자리처럼 아주 조금 고르지 않게
    테 = 굵 / 2
    알 = np.clip((테 - 밖 + 떨) * S * 0.5 + 0.5, 0, 1)                    # 선 굵기까지 넣은 입 전체
    속 = np.clip((-테 * 0.55 - 밖 + 떨 * 0.5) * S * 0.35 + 0.5, 0, 1)      # 선 안쪽
    깊 = np.clip((V - 위) / max(h, 1e-3), 0, 1)
    선색, 어두, 밝은 = np.array(m['색'], np.float32), np.array([7, 7, 40], np.float32), np.array([40, 44, 134], np.float32)
    속색 = 어두 + (밝은 - 어두) * (깊 ** 0.8)[..., None]
    속색 = 속색 * np.clip(1 + 결(0.55, 0.13) + 결(1.5, 0.12), 0.55, 1.5)[..., None]        # 양모로 메운 입 속
    B = 선색[None, None] * np.clip(1 + 결(0.6, 0.12), 0.7, 1.35)[..., None]; B = B * (1 - 속[..., None]) + 속색 * 속[..., None]
    이 = np.clip((벌 - 0.50) / 0.25, 0, 1) * (둥 < 0.5) * (벌 > 0.62)            # 크게 벌린 소리에만 윗니(가는 선으로 스치지 않게)
    if 이 > 0:
        두 = 0.33 * h * 이 * np.clip(1 - (np.abs(X) / 0.80) ** 6, 0, 1); 이알 = np.clip((np.minimum(V - 위 - 테 * 0.35, 위 + 테 * 0.35 + 두 - V)) * S * 0.45 + 0.5, 0, 1) * (np.abs(X) < 0.80) * 속 * min(1, 이 * 4)
        이색 = np.array([206, 220, 236], np.float32) * (0.86 + 0.14 * (1 - np.abs(X)))[..., None]
        B = B * (1 - 이알[..., None]) + 이색 * 이알[..., None]
    return B.astype(np.float32), 알.astype(np.float32), (u0, v0)


def 앉히기(f, A, m, 벌, 너, 둥, 씨=0):
    """장 f에서 웃는 선을 지우고 새 입을 앉힌다"""
    if 벌 < 0.03 and 너 > 0.97: return f
    R = np.array([[np.cos(m['th']), -np.sin(m['th'])], [np.sin(m['th']), np.cos(m['th'])]]); L = A[:, :2] @ R; o = A[:, :2] @ m['c'] + A[:, 2]
    w = int(2.0 * m['반']) + 6; cx, cy = int(o[0]), int(o[1]); 칸0 = f[cy - w:cy + w, cx - w:cx + w].copy(); 자 = np.array([cx - w, cy - w])
    # 1) 웃는 선 지우기: 따라간 선 둘레에서 실제로 어두운 자리만 살결로 메운다
    u = np.linspace(-1.12, 1.12, 90); P = (L @ np.stack([u * m['반'], np.polyval(m['굽'], np.clip(u, -1.04, 1.04))])).T + o - 자
    띠 = np.zeros(칸0.shape[:2], np.uint8); cv2.polylines(띠, [np.round(P * 16).astype(np.int32)], False, 255, int(round(m['굵'] + 7)), cv2.LINE_AA, 4)
    D = 어둠(cv2.cvtColor(칸0, cv2.COLOR_BGR2GRAY)); 덮 = ((띠 > 0) & (D > 9)).astype(np.uint8) * 255; 덮 = cv2.dilate(덮, np.ones((3, 3), np.uint8)) & np.where(띠 > 0, 255, 0).astype(np.uint8)
    # 턱 쪽 살의 양모 결을 옮긴다. 옮겨 온 자리에 원래 입 선이 걸리면 그만큼은 뺀다(안 빼면 옅은 금이 남는다)
    내 = int(0.95 * m['반']); 빈 = cv2.inpaint(칸0, cv2.dilate(덮, np.ones((5, 5), np.uint8)), 4, cv2.INPAINT_TELEA); 아래로 = np.roll(빈, -내, 0).astype(np.float32); 결 = 아래로 - cv2.GaussianBlur(아래로, (0, 0), 2.2)
    안 = 1 - np.clip(cv2.GaussianBlur(cv2.dilate(np.roll(덮, -내, 0), np.ones((7, 7), np.uint8)).astype(np.float32) / 255, (0, 0), 1.2), 0, 1); 결 = np.clip(결, -14, 14) * 안[..., None]
    g = cv2.GaussianBlur(cv2.dilate(덮, np.ones((3, 3), np.uint8)).astype(np.float32) / 255, (0, 0), 0.9)[..., None]; 살 = 칸0 * (1 - g) + (cv2.inpaint(칸0, cv2.dilate(덮, np.ones((3, 3), np.uint8)), 4, cv2.INPAINT_TELEA).astype(np.float32) + 0.9 * 결) * g
    # 2) 새 입 앉히기
    B, al, (u0, v0) = 입그림(m, 벌, 너, 둥, 씨); T = np.zeros((2, 3)); T[:, :2] = L / S; T[:, 2] = L @ np.array([u0, v0]) + o - 자
    z = 4; T4 = T * z; T4[:, 2] += (z - 1) / 2; 크 = (2 * w * z, 2 * w * z)
    a4 = cv2.warpAffine(al, T4, 크, flags=cv2.INTER_LINEAR); B4 = cv2.warpAffine(B, T4, 크, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    a1 = cv2.resize(a4, (2 * w, 2 * w), interpolation=cv2.INTER_AREA); B1 = cv2.resize(B4 * a4[..., None], (2 * w, 2 * w), interpolation=cv2.INTER_AREA) / np.maximum(a1, 1e-4)[..., None]
    풂 = float(np.clip(0.30 + 0.15 * m['굵'], 0.62, 1.0)); a1 = cv2.GaussianBlur(a1, (0, 0), 풂)[..., None]; B1 = cv2.GaussianBlur(B1, (0, 0), 풂 * 0.8)
    # 아랫입술 밑 옅은 그늘과 윗입술 위 살짝 밝은 결이 있어야 살에 파인 입으로 보인다
    그늘 = cv2.GaussianBlur(np.roll(a1[..., 0], int(max(1, 0.07 * m['반'])), 0), (0, 0), 0.06 * m['반'] + 0.8)[..., None]; 살 = 살 * (1 - 0.13 * 그늘 * min(1, 벌 * 2.2))
    r = f.copy(); r[cy - w:cy + w, cx - w:cx + w] = np.clip(살 * (1 - a1) + B1 * a1 + 0.5, 0, 255).astype(np.uint8); return r


def 선색(f, m):
    u = np.linspace(-0.8, 0.8, 60); R = np.array([[np.cos(m['th']), -np.sin(m['th'])], [np.sin(m['th']), np.cos(m['th'])]]); P = (R @ np.stack([u * m['반'], np.polyval(m['굽'], u)])).T + m['c']
    px = np.array([f[int(round(y)) + dy, int(round(x))] for x, y in P for dy in (-1, 0, 1)], np.float32); return np.minimum(np.median(px[np.argsort(px.sum(1))[:len(px) // 3]], 0), [10, 26, 94])   # 작은 얼굴은 선이 살과 섞여 옅게 재지니 큰 얼굴에서 잰 색보다 옅지 않게


def 눈덮기(F, M, 이름):
    if 이름 not in 눈: return
    고칠, 본, 가, (rx, ry) = 눈[이름]; 본그림 = F[본].copy(); t = lambda A: np.vstack([A, [0, 0, 1]]).astype(np.float64)
    for i in 고칠:
        T = (t(M[i]) @ np.linalg.inv(t(M[본])))[:2]; 옮 = cv2.warpAffine(본그림, T, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        c = M[i][:, :2] @ np.array(가, float) + M[i][:, 2]; g = np.zeros((H, W), np.float32); cv2.ellipse(g, (int(c[0] * 16), int(c[1] * 16)), (rx * 16, ry * 16), 0, 0, 360, 1, -1, cv2.LINE_AA, 4)
        g = cv2.GaussianBlur(g, (0, 0), 2.2)[..., None]; F[i] = np.clip(F[i] * (1 - g) + 옮 * g + 0.5, 0, 255).astype(np.uint8)


def 모양(k, i):
    t = i / 24 * k['배'] + k['더'] + 먼저; q = np.array(소리[k['소리']], float)
    if t <= q[0, 0] or t >= q[-1, 0]: return 0.0, 1.0, 0.0
    return tuple(float(np.interp(t, q[:, 0], q[:, j])) for j in (1, 2, 3))


if __name__ == '__main__':
    이름, src, out = sys.argv[1:4]; k = 칸[이름]; F = 풀기(src); m, M, 점 = 따라가기(F, k); m['색'] = 선색(F[k['기준']], m)
    print(f"{이름} 입 가운데 ({m['c'][0]:.1f}, {m['c'][1]:.1f}) 반너비 {m['반']:.1f} 기울기 {np.degrees(m['th']):.1f}도 선 굵기 {m['굵']:.1f} 선 색 {m['색'].round()} · 맞춤 점수 가장 낮음 {min(점.values()):.4f}")
    if '--모양' in sys.argv:                                               # 소리 모양만 정지 화면으로 본다
        i = k['기준']; w = int(3.1 * m['반']); cx, cy = [int(v) for v in m['c']]; 줄 = []
        for 말, 값 in [('원래', (0, 1, 0)), ('으 이', (0.42, 0.98, 0)), ('어', (0.78, 0.88, 0.25)), ('아', (1.0, 0.95, 0)), ('오 요', (0.70, 0.52, 1)), ('우', (0.50, 0.42, 1)), ('사이', (0.14, 1.0, 0))]:
            g = 앉히기(F[i], M[i], m, *값); z = 420 / (2 * w); 줄.append(cv2.resize(g[cy - w:cy + w, cx - w:cx + w], (420, 420), interpolation=cv2.INTER_CUBIC))
        cv2.imencode('.jpg', np.hstack(줄), [1, 95])[1].tofile(out); raise SystemExit
    눈덮기(F, M, 이름); 쓴것 = []
    for i in range(*k['장']):
        if i not in M: continue
        v = 모양(k, i); 쓴것.append(f'{i}:{v[0]:.2f}/{v[1]:.2f}/{v[2]:.1f}'); F[i] = 앉히기(F[i], M[i], m, *v, 씨=i // 2)
    print('벌림/너비/둥글기 ' + ' '.join(쓴것)); 쓰기(F, out); print(f'→ {out} · {len(F)}장')
