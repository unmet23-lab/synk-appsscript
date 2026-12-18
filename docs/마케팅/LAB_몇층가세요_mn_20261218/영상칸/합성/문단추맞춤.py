"""문 열림 · 닫힘 단추 이음 맞추기(카메라 고정 샷).
7칸(s7_a): 0~26프레임의 빈 금속판에 뒤 프레임(50~95 중앙값)의 단추 두 개를 옮겨 붙인다. 비토 장화가 가린 화소는 건드리지 않는다.
8칸(s8_d): 두 단추의 검은 기호를 지워 7칸처럼 민무늬로 맞춘다. 앞에 무엇이 지나가는 프레임은 그 화소를 건드리지 않는다.
인자: 편 폴더
"""
import sys, subprocess, numpy as np, cv2

E = sys.argv[1]


def read(p):
    cap = cv2.VideoCapture(p)
    fps = cap.get(cv2.CAP_PROP_FPS)
    out = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        out.append(f)
    return np.stack(out), fps


def write(frames, fps, dst):
    H, W = frames.shape[1:3]
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(fps),
                          '-i', '-', '-c:v', 'libx264', '-crf', '12', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                          '-vf', 'scale=out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', dst],
                         stdin=subprocess.PIPE)
    p.stdin.write(frames.tobytes()); p.stdin.close(); p.wait()


def disc(shape, centers, r, feather):
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]]
    m = np.zeros(shape, np.float32)
    for cx, cy in centers:
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        m = np.maximum(m, np.clip((r - d) / feather, 0, 1))
    return m


# ── 7칸
A, fps = read(f'{E}/영상칸/받음/s7_a.mp4')
Af = A.astype(np.float32)
ref = np.median(Af[50:96], axis=0)
blank = Af[0].copy()
# 단추 자리: ref에서 패널 아래쪽 두 원을 찾는다
cs = [(467.0, 1129.0, 29.0), (557.0, 1130.0, 28.0)]  # 격자로 잰 자리(허프 원은 패널 모서리를 잡아 손으로 고정)
print('7칸 문 단추', [(round(x), round(y), round(r)) for x, y, r in cs])
R = max(c[2] for c in cs) + 6
M = disc(A.shape[1:3], [(c[0], c[1]) for c in cs], R, 4.0)
for t in range(0, 27):
    cur = Af[t]
    # 장화 · 우주복(어둡거나 푸른 화소)만 피하고, 새어 나온 불빛 변화(cur - blank)는 단추 위에 그대로 얹는다
    hsv = cv2.cvtColor(cur.astype(np.uint8), cv2.COLOR_BGR2HSV)
    occ = ((hsv[..., 2] < 95) | ((hsv[..., 0] > 95) & (hsv[..., 0] < 130) & (hsv[..., 1] > 60))).astype(np.uint8)
    occ = cv2.dilate(occ, np.ones((7, 7), np.uint8)).astype(np.float32)
    ok = cv2.GaussianBlur(1 - occ, (5, 5), 1.2)
    w = (M * ok)[..., None]
    Af[t] = cur * (1 - w) + np.clip(ref + (cur - blank), 0, 255) * w
write(np.clip(Af, 0, 255).astype(np.uint8), fps, f'{E}/영상칸/합성/s7_a_문단추.mp4')

# ── 8칸
B, fps = read(f'{E}/영상칸/받음/s8_d.mp4')
Bf = B.astype(np.float32)
med = np.median(Bf, axis=0)
g = cv2.GaussianBlur(cv2.cvtColor(med.astype(np.uint8), cv2.COLOR_BGR2GRAY), (3, 3), 1.0)
cs = [(506.0, 779.0, 13.0), (546.0, 779.0, 13.0)]  # 4배 확대로 잰 자리
print('8칸 문 단추', [(round(x), round(y), round(r)) for x, y, r in cs])
# 프레임마다 그 프레임의 둘레 금속으로 단추 안쪽을 메운다(미세한 흔들림 · 밝기 변화까지 따라감). 이 샷에서 두 단추 앞을 지나는 것은 없다.
Y0, Y1, X0, X1 = 750, 810, 480, 575
shape = (Y1 - Y0, X1 - X0)
sym = np.zeros(shape, np.uint8)
for cx, cy, r in cs:
    sym[disc(shape, [(cx - X0, cy - Y0)], r * 0.85, 1.0) > 0.5] = 255
M = disc(shape, [(c[0] - X0, c[1] - Y0) for c in cs], max(c[2] for c in cs) * 0.92, 1.5)[..., None]
for t in range(len(Bf)):
    crop = B[t, Y0:Y1, X0:X1]
    filled = cv2.inpaint(crop, sym, 4, cv2.INPAINT_TELEA).astype(np.float32)
    Bf[t, Y0:Y1, X0:X1] = crop * (1 - M) + filled * M
write(np.clip(Bf, 0, 255).astype(np.uint8), fps, f'{E}/영상칸/합성/s8_d_문단추.mp4')
print('ok')
