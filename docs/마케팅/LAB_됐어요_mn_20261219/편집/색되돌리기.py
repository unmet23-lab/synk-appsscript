"""구글 4K의 고운 결은 두고, 색과 큰 밝기만 원본 720p로 되돌린다. 1080×1920, 24장/초로 나온다.
쓰는 법: python -X utf8 색되돌리기.py <밑그림 720p> <구글 4K> <나올 mp4> [색 번짐=2.0] [밝기 번짐=10] [처음 장] [끝 장] [줄이는 방식=area] [나올 폭=1080] [넘침 폭=0이면 안 누름] [둘레=3] [살결에 쓸 다른 판(1080)]

색(Cb, Cr)은 4K를 720p로 줄여 원본과 견준 차이를 살짝 번지게 해서 더한다. 얼룩은 사라지고 색 가장자리는 4K 것이 남는다.
밝기(Y)는 넓게 번지게 한 차이만 더한다. 고운 결은 4K 것이 그대로 남는다.
넘침 폭을 주면 원본의 같은 자리 둘레가 가진 밝기 폭을 그만큼 넘는 선을 누른다. 4K가 얼굴에 새로 그려 넣은 실금이 사라지고, 원본에도 결이 있던 털은 남는다."""
import os, subprocess, sys, time, numpy as np, cv2
cv2.setNumThreads(3)
if os.name == 'nt':
    import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
src, four, out = sys.argv[1:4]
sc = float(sys.argv[4]) if len(sys.argv) > 4 else 2.0
sy = float(sys.argv[5]) if len(sys.argv) > 5 else 10.0
a = int(sys.argv[6]) if len(sys.argv) > 6 else 0
b = int(sys.argv[7]) if len(sys.argv) > 7 else 10 ** 6
방식 = sys.argv[8] if len(sys.argv) > 8 else 'area'
W = int(sys.argv[9]) if len(sys.argv) > 9 else 1080
넘침 = float(sys.argv[10]) if len(sys.argv) > 10 else 0.0
둘레 = int(sys.argv[11]) if len(sys.argv) > 11 else 3
H, w, h = W * 16 // 9, 720, 1280
칸 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (둘레, 둘레))
살판 = sys.argv[12] if len(sys.argv) > 12 else ''


def 잰값(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=width,height,nb_read_packets,r_frame_rate', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip().split(',')
    return int(r[0]), int(r[1]), r[2], int(r[3])


def 읽기(p, W, H, 방식='lanczos'):
    # 두 판 모두 표시된 행렬대로 RGB로 푼다(받은 판은 smpte170m, 손본 판은 bt709)
    return subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-threads', '3', '-i', p, '-vf', f'scale={W}:{H}:flags={방식}+accurate_rnd+full_chroma_int+full_chroma_inp{(":param0=0.3333:param1=0.3333" if 방식 == "bicubic" else "")},format=rgb48le', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)


def 한장(p, W, H):
    d = p.stdout.read(W * H * 6)
    return None if len(d) < W * H * 6 else np.frombuffer(d, np.uint16).reshape(H, W, 3).astype(np.float32) / 257.0


def 살결(x):
    """점원의 얼굴, 목, 팔, 손만 1인 가림판(720p → 부드럽게 번진 0~1). 볼, 눈, 코, 입은 안쪽 구멍으로 메운다."""
    h = cv2.cvtColor(cv2.GaussianBlur(x, (0, 0), 2.0) / 255.0, cv2.COLOR_RGB2HSV); H_, S_, V_ = h[..., 0], h[..., 1], h[..., 2]
    m = ((H_ > 16) & (H_ < 31) & (S_ > .27) & (S_ < .52) & (V_ > .64) & (V_ < .93)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    c, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); m[:] = 0
    cv2.drawContours(m, [q for q in c if cv2.contourArea(q) > 350], -1, 1, -1)
    return cv2.GaussianBlur(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32), (0, 0), 2.5)


M = np.array([[.2126, .7152, .0722], [-.114572, -.385428, .5], [.5, -.454153, -.045847]], np.float32)
Mi = np.linalg.inv(M).astype(np.float32)
ycc = lambda x: cv2.transform(x, M)
rgb = lambda x: cv2.transform(x, Mi)
s, f = 잰값(src), 잰값(four)
n = min(s[3], f[3])
if abs(s[3] - f[3]) > 2 or s[2] != f[2]: sys.exit(f'장 수나 빠르기가 다르다 {s} {f}')
A, B = 읽기(src, w, h), 읽기(four, W, H, 방식)
C = 읽기(살판, W, H, 'bicubic') if 살판 else None
enc = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-an', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p',
                        '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-threads', '4', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
t = time.time(); k = 0; 전 = np.zeros(3); 뒤 = np.zeros(3); 셈 = 0
for i in range(n):
    x, g = 한장(A, w, h), 한장(B, W, H); u = 한장(C, W, H) if C else None
    if i > b: break
    if x is None or g is None: sys.exit(f'{i}장에서 끊겼다')
    if a <= i <= b:
        X, G = ycc(x), ycc(g)
        d = X - cv2.resize(G, (w, h), interpolation=cv2.INTER_AREA)
        dy = cv2.GaussianBlur(d[..., 0], (0, 0), sy); dc = cv2.GaussianBlur(d[..., 1:], (0, 0), sc)
        G[..., 0] += cv2.resize(dy, (W, H), interpolation=cv2.INTER_CUBIC); G[..., 1:] += cv2.resize(dc, (W, H), interpolation=cv2.INTER_CUBIC)
        v = rgb(G)
        if 넘침 > 0:
            q = cv2.resize(x, (W, H), interpolation=cv2.INTER_CUBIC); v = np.clip(v, cv2.erode(q, 칸) - 넘침, cv2.dilate(q, 칸) + 넘침)
        if u is not None:
            m = cv2.resize(살결(x), (W, H), interpolation=cv2.INTER_LINEAR)[..., None]; v = v * (1 - m) + u * m
        o = np.clip(v + .5, 0, 255).astype(np.uint8)
        전 += g.reshape(-1, 3).mean(0) - x.reshape(-1, 3).mean(0); 뒤 += o.reshape(-1, 3).mean(0) - x.reshape(-1, 3).mean(0); 셈 += 1
        enc.stdin.write(o.tobytes()); k += 1
enc.stdin.close(); enc.wait(); A.kill(); B.kill()
r = 잰값(out)
if r[:2] != (W, H) or r[3] != k: sys.exit(f'나온 판이 다르다 {r} {k}')
print(os.path.basename(out), k, '장 · 원본과의 색 차이(RGB) 4K', np.round(전 / 셈, 1), '→', np.round(뒤 / 셈, 1), '·', round(time.time() - t), '초')
