"""가까운 단추판 컷의 왼쪽 철판 자리를, 넓은 컷에서 문틀 바로 옆으로 보이던 열린 복도로 바꾼다(12-19 u2).
넓은 컷은 문이 열린 채인데 가까운 컷은 그 자리가 철판이라 「문이 닫혔다」로 읽힌 흠을 고친다.
손과 팔이 그 자리를 지나는 프레임은 깨끗한 판(끝 프레임 중앙값)과 다른 화소를 팔로 보고 앞에 남긴다.
복도는 멀리 있으니 얕은 심도처럼 흐리게 둔다.
인자: 입력 mp4, 출력 mp4, 넓은 컷 그림, 넓은 컷에서 자를 상자 x0 y0 x1 y1, 바꿀 자리 오른쪽 끝 x, 바꿀 자리 위 y, [흐림 시그마(기본 9)]
"""
import sys, subprocess, numpy as np, cv2

src, dst, wide = sys.argv[1], sys.argv[2], sys.argv[3]
bx0, by0, bx1, by1 = map(int, sys.argv[4:8])
xe, yt = int(sys.argv[8]), int(sys.argv[9])
sigma = float(sys.argv[10]) if len(sys.argv) > 10 else 9.0

cap = cv2.VideoCapture(src)
fps = cap.get(cv2.CAP_PROP_FPS)
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    frames.append(f)
F = np.stack(frames).astype(np.float32)
T, H, W = F.shape[:3]
clean = np.median(F[-12:], axis=0)

w_img = cv2.imdecode(np.fromfile(wide, np.uint8), cv2.IMREAD_COLOR)
crop = w_img[by0:by1, bx0:bx1]
rh, rw = H - yt, xe
cor = cv2.resize(crop, (rw, rh), interpolation=cv2.INTER_CUBIC).astype(np.float32)
cor = cv2.GaussianBlur(cor, (0, 0), sigma)
# 가까운 컷의 빛에 맞춘다: 경계 바로 오른쪽 문틀 띠의 밝기와 복도 오른쪽 끝 밝기를 비슷한 비로
edge = clean[yt:, xe:xe + 12].mean()
cor_edge = cor[:, -12:].mean()
cor *= np.clip(0.5 + 0.5 * (edge / max(cor_edge, 1)) * 1.25, 0.85, 1.05)

# 자리 가장자리(오른쪽 문틀 쪽, 위 문틀 쪽)를 부드럽게
reg = np.ones((rh, rw), np.float32)
ramp = 5
for i in range(ramp):
    a = (i + 1) / (ramp + 1)
    reg[:, rw - 1 - i] = np.minimum(reg[:, rw - 1 - i], a)
    reg[i, :] = np.minimum(reg[i, :], a)
reg = reg[..., None]

k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
arm_frames = 0
for t in range(T):
    fr = F[t, yt:, :xe]
    d = np.abs(fr - clean[yt:, :xe]).mean(axis=2)
    # 팔 그림자(철판 위 어두운 자국)는 팔이 아니다: 깨끗한 판보다 밝거나 따뜻한 색(뜨개 · 살)만 팔로 본다
    gray = fr.mean(axis=2)
    cg = clean[yt:, :xe].mean(axis=2)
    warm = fr[..., 2] - fr[..., 0]
    m = ((d > 22) & ((gray > cg * 1.05) | (warm > 34))).astype(np.uint8)  # 철판도 R-B가 24쯤이라 34로
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, k)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, k)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] > 800:
            keep[lab == i] = 1
    if keep.any():
        arm_frames += 1
    keep = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    am = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.6)[..., None]
    # 팔은 그대로, 그 밖은 복도
    mixed = am * fr + (1 - am) * cor
    F[t, yt:, :xe] = reg * mixed + (1 - reg) * fr

out = np.clip(F, 0, 255).astype(np.uint8)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(fps),
                      '-i', '-', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                      '-vf', 'scale=out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', dst],
                     stdin=subprocess.PIPE)
p.stdin.write(out.tobytes()); p.stdin.close(); p.wait()
print('ok', dst, '팔 보인 프레임', arm_frames)
