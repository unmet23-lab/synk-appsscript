"""내리는 칸(x_b)에서 비토 헬멧 옆에 생긴 둥근 판을 지운다 — 정본 헬멧은 양옆이 매끈한 공이다(기준시트 bito-turnaround).
판 자리(시트에서 잰 값)를 프레임마다 이어, 둘레 화소로 매끈하게 채우고 위쪽 펠트 결을 얹는다. 결과는 1080×1920 x_b_키움.mp4."""
import pathlib, subprocess
import cv2
import numpy as np
R = pathlib.Path(__file__).resolve().parents[1] / '받음'
W, H = 1080, 1920
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(R / 'x_b.mp4'), '-vf', f'scale={W}:{H}:flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True, check=True).stdout
a = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).copy()
# 프레임: 판 가운데 x, y, 가로 반지름, 세로 반지름
자리 = {11: (457, 1253, 13, 38), 12: (449, 1243, 15, 41), 13: (433, 1229, 18, 41), 14: (419, 1220, 22, 43), 15: (408, 1223, 25, 44), 16: (392, 1233, 28, 43), 17: (358, 1240, 31, 43), 18: (317, 1257, 33, 44),
      19: (267, 1251, 36, 45), 20: (220, 1237, 36, 46), 21: (200, 1222, 40, 46), 22: (178, 1217, 40, 46), 23: (154, 1222, 41, 47), 24: (122, 1235, 43, 47), 25: (87, 1255, 45, 47), 26: (40, 1260, 45, 48), 27: (-5, 1262, 45, 48)}
ks = sorted(자리)
gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
for k in range(ks[0], ks[-1] + 1):
    cx, cy, rx, ry = [np.interp(k, ks, [자리[q][i] for q in ks]) for i in range(4)]
    f = a[k].astype(np.float32)
    d = np.sqrt(((gx - cx) / (rx * 1.30 + 9)) ** 2 + ((gy - cy) / (ry * 1.26 + 9)) ** 2)
    hole = (d < 1).astype(np.float32)
    y0, y1, x0, x1 = int(cy - 245), int(cy + 170), max(0, int(cx - 170)), min(W, int(cx + 170))
    roi, h = f[y0:y1, x0:x1], hole[y0:y1, x0:x1]
    b = roi
    helmet = ((np.abs(b[..., 2] - b[..., 0]) < 34) & (b[..., 1] > 62)).astype(np.float32)  # 헬멧 회색 화소만 채움감으로 쓴다(배경 강철 · 얼굴창 제외)
    helmet = cv2.erode(helmet, np.ones((7, 7), np.uint8))
    w = helmet * (1 - h)
    low = np.zeros_like(roi)
    tot = np.zeros(h.shape, np.float32)
    for s, g in ((14, 1.0), (28, .12), (60, .01)):
        low += g * cv2.GaussianBlur(roi * w[..., None], (0, 0), s)
        tot += g * cv2.GaussianBlur(w, (0, 0), s)
    low /= np.maximum(tot, 1e-5)[..., None]
    hp = roi - cv2.GaussianBlur(roi, (0, 0), 5)
    up = int(ry * 2.5 + 20)
    src = np.roll(hp, up, axis=0)  # 판 바로 위 펠트 결
    sm = np.roll(helmet, up, axis=0)
    fill = low + src * sm[..., None] * 0.9
    al = np.clip((1.0 - d[y0:y1, x0:x1]) / 0.16, 0, 1)
    on = cv2.GaussianBlur(cv2.morphologyEx(((np.abs(b[..., 2] - b[..., 0]) < 40) & (b[..., 1] > 50)).astype(np.float32), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)), (0, 0), 1.2)
    al = (al * on)[..., None]
    f[y0:y1, x0:x1] = roi * (1 - al) + fill * al
    a[k] = np.clip(f, 0, 255).astype(np.uint8)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', '8', '-pix_fmt', 'yuv420p', str(R / 'x_b_키움.mp4')], input=a.tobytes(), check=True)
print('ok', len(a))
