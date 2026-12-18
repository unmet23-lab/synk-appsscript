"""고정 카메라 Flow 영상에서 없어야 할 것(8층 오른쪽 빈자리에 생긴 희미한 단추 테두리 같은)이 생긴 자리를
기준 프레임의 같은 자리로 덮는다. 손이 그 자리를 지나는 프레임 구간은 건드리지 않고, 가장자리는 부드럽게 섞는다(12-19).
인자: 입력 mp4, 출력 mp4, x0 y0 x1 y1, 건너뛸 시작 프레임, 건너뛸 끝 프레임, 기준 프레임
"""
import sys, subprocess, numpy as np, cv2

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1, s0, s1, ref_i = map(int, sys.argv[3:10])
cap = cv2.VideoCapture(src)
fps = cap.get(cv2.CAP_PROP_FPS)
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    frames.append(f)
F = np.stack(frames).astype(np.float32)
H, W = F.shape[1:3]
ref = F[ref_i, y0:y1, x0:x1]
h, w = y1 - y0, x1 - x0
m = np.zeros((h, w), np.float32)
pad = 10
m[pad:h - pad, pad:w - pad] = 1
m = cv2.GaussianBlur(m, (0, 0), pad / 2)[..., None]
for t in range(len(F)):
    if s0 <= t <= s1:
        continue
    F[t, y0:y1, x0:x1] = F[t, y0:y1, x0:x1] * (1 - m) + ref * m
out_u8 = np.clip(F, 0, 255).astype(np.uint8)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(fps),
                      '-i', '-', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                      '-vf', 'scale=out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', out],
                     stdin=subprocess.PIPE)
p.stdin.write(out_u8.tobytes()); p.stdin.close(); p.wait()
print('ok', out)
