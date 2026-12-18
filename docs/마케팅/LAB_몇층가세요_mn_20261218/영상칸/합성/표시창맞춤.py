"""10칸 s10_a의 층 표시창이 1.4~1.9초에 엉킨 무늬로 바뀌는 것을, 고정 카메라라 첫 프레임의 표시창으로 덮는다(12-18).
인자: 입력 mp4, 출력 mp4, 시작 프레임, 끝 프레임, x0 y0 x1 y1
"""
import sys, subprocess, numpy as np

src, out = sys.argv[1], sys.argv[2]
f0, f1 = int(sys.argv[3]), int(sys.argv[4])
x0, y0, x1, y1 = map(int, sys.argv[5:9])
probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                        '-of', 'csv=p=0', src], capture_output=True, text=True).stdout.strip().split(',')
w, h = int(probe[0]), int(probe[1])
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                     capture_output=True, check=True).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).copy()
ref = F[0, y0:y1, x0:x1].astype(np.float32)
# 가장자리 4화소는 부드럽게 섞는다
m = np.ones((y1 - y0, x1 - x0), np.float32)
for i in range(4):
    a = (i + 1) / 5
    m[i, :] = np.minimum(m[i, :], a); m[-1 - i, :] = np.minimum(m[-1 - i, :], a)
    m[:, i] = np.minimum(m[:, i], a); m[:, -1 - i] = np.minimum(m[:, -1 - i], a)
m = m[..., None]
for i in range(f0, min(f1 + 1, len(F))):
    cur = F[i, y0:y1, x0:x1].astype(np.float32)
    F[i, y0:y1, x0:x1] = np.clip(ref * m + cur * (1 - m), 0, 255).astype(np.uint8)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', '24', '-i', '-',
                '-c:v', 'libx264', '-crf', '12', '-preset', 'slow', '-pix_fmt', 'yuv420p',
                '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', out],
               input=F.tobytes(), check=True)
print('ok', out, f'{f0}~{f1}프레임')
