# 끝 장면(s11)에서 두 가지를 새로 굽지 않고 받은 판 위에서 고친다.
#   하나, 납작한 몽글이 「주세요오…」를 말할 때 굳어 있어, 목소리 크기에 맞춰 위로만 부풀렸다 꺼뜨린다.
#   둘, 고양이가 걸음을 바꿀 때 바닥에 붙은 채 끌리던 앞발을 살짝 들어 옮긴다.
#   python -X utf8 끝장면다듬기.py <들어올 s11 1080p.mp4> <나올 s11 1080p.mp4> <목소리 s11b.wav> [부풀 세기=0.14]
# 바닥선을 붙들고 늘이기만 하므로(1배 아래로 줄이지 않는다) 밑에 깔린 원래 몽글이 드러나지 않는다.
# 고양이가 비킨 자리(x 337)의 벽 아래 띠가 한 단 낮아지는 것은 벽 판의 이음새라 그대로 둔다(옆 벽을 옮겨 메워 보니 배 아랫선과 띠가 더 거칠어져 버렸다).
import subprocess, sys, wave
import numpy as np, cv2
sys.stdout.reconfigure(encoding='utf-8'); cv2.setNumThreads(4)
src, out, wav = sys.argv[1:4]
세기 = float(sys.argv[4]) if len(sys.argv) > 4 else 0.14
W, H = 1080, 1920; SW = 'accurate_rnd+full_chroma_int'

r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', src, '-vf', f'scale=in_color_matrix=bt709:flags={SW},format=bgr24', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], capture_output=True)
if r.returncode: raise SystemExit(r.stderr.decode('utf-8', 'replace')[-300:])
F = np.frombuffer(r.stdout, np.uint8).reshape(-1, H, W, 3).copy(); n = len(F)

# ── 말하는 몽글 ───────────────────────────────────────────
with wave.open(wav) as w:
    sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
h = sr // 100; 크기 = np.array([np.sqrt((x[k:k + h] ** 2).mean()) for k in range(0, len(x) - h, h)])  # 0.01초마다
크기 = np.clip(크기 / np.percentile(크기, 92), 0, 1) ** 0.7
따름 = np.zeros(len(크기) + 60); v = 0.0
for k in range(len(따름)):
    g = 크기[k] if k < len(크기) else 0.0
    v += (g - v) * (0.16 if g > v else 0.055); 따름[k] = v                    # 부풀 때는 빠르게, 꺼질 때는 천천히
말 = 22.45
def 영화초(i):                                                                # data.ts s11 토막 셋을 거꾸로 푼다
    t = i / 24
    if t < 2.25: return 20.8 + t / 1.25
    if t < 3.1: return 22.6 + max(0, t - 2.2667) / 2.5
    return 22.9333 + (t - 3.1) / 0.84
def 부풀(i):
    k = (영화초(i) - 말) * 100
    return 세기 * float(np.interp(k, np.arange(len(따름)), 따름, left=0, right=0))
기준 = np.median(F[48:n:4, 1420:1700].astype(np.float32), 0).astype(np.uint8)
hh, ss, vv = cv2.split(cv2.cvtColor(기준, cv2.COLOR_BGR2HSV))
m = (((hh <= 10) | (hh >= 172)) & (ss > 80) & (vv > 80)).astype(np.uint8); m[:, :628] = 0       # 왼쪽 봉투 속 빨간 과자는 뺀다
m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)), cv2.MORPH_CLOSE, np.ones((27, 27), np.uint8))
k, l, st, _ = cv2.connectedComponentsWithStats(m); j = 1 + int(np.argmax(st[1:, 4])); m = (l == j).astype(np.uint8)
bx, by, bw, bh = st[j][:4]; by += 1420; print(f'몽글 x{bx}~{bx + bw} y{by}~{by + bh}')
y0, y1 = by - 60, by + bh + 6; 알파 = np.zeros((H, W), np.float32); 알파[1420:1700] = m
알파 = cv2.GaussianBlur(cv2.dilate(알파, np.ones((3, 3), np.uint8)), (0, 0), 1.2)[y0:y1]
Gx, Gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(y0, y1, dtype=np.float32)); 바닥 = float(by + bh)
쓴것 = []
for i in range(n):
    a = 부풀(i); 쓴것.append(a)
    if a < 0.002: continue
    칸 = F[i, y0:y1].astype(np.float32); my = 바닥 - (바닥 - Gy) / (1 + a) - y0
    앞 = cv2.remap(칸, Gx, my.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)
    al = cv2.remap(알파, Gx, my.astype(np.float32), cv2.INTER_LINEAR)[..., None]
    F[i, y0:y1] = np.clip(칸 * (1 - al) + 앞 * al + 0.5, 0, 255).astype(np.uint8)
print('부풀기(영화 초:비율) ' + ' '.join(f'{영화초(i):.2f}:{a:.3f}' for i, a in enumerate(쓴것) if a >= 0.002))

# ── 옮겨 디디는 앞발 ──────────────────────────────────────
# 고양이가 걸음을 바꿔 디디는 30~48장(영화 21.8~22.4초)에 먼 쪽 앞발이 바닥에 붙은 채 87화소쯤 뒤로 끌린다. 끌리는 동안 다리만 떼어 살짝 들어 준다.
# 바닥 줄눈은 그대로 두고, 다리가 비킨 얇은 자리는 고양이가 지나간 다른 장들에서 모은 빈 바닥으로 채운 뒤 옅은 그림자를 둔다.
# 스치며 지나가는 가까운 쪽 앞발도 같이 든다. 벽 아래 검은 띠(1532까지)는 건드리지 않는다.
들기 = 15.0
def 고름(a, b, v): u = np.clip((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
RX, RY0, RY1 = 262, 1500, 1640; 바닥y = 1596.0; 회 = np.array([0.114, 0.587, 0.299], np.float32)
띠 = F[:, RY0:RY1, :RX].astype(np.float32); 밝기 = 띠 @ 회; 맨 = np.sort(밝기, 0)[n - 5]          # 자리마다 가장 밝은 축 = 고양이가 없을 때
고름칸 = (np.abs(밝기 - 맨) < 16)[..., None].astype(np.float32); 빈바닥 = (띠 * 고름칸).sum(0) / 고름칸.sum(0)     # 그와 비슷한 장들의 평균
사이 = {28: 131, 36: 131, 37: 128, 38: 137, 39: 138, 40: 131}                 # 두 앞다리 사이의 가운데 x
먼발 = {28: 66, 30: 67, 32: 74, 34: 76, 36: 81, 38: 86, 39: 91, 40: 100, 41: 108, 42: 112, 43: 118, 44: 125, 45: 131, 46: 136, 47: 143, 48: 149, 50: 152}
가까운발 = {28: 201, 36: 198, 37: 197, 38: 190, 39: 180, 40: 169, 41: 157, 42: 144, 43: 134, 44: 118, 45: 104, 46: 92, 47: 80, 48: 77, 50: 79}
자리 = lambda 표, i: float(np.interp(i, list(표), list(표.values())))
xx, yy = np.meshgrid(np.arange(RX, dtype=np.float32), np.arange(RY0, RY1, dtype=np.float32))
위로 = 고름(1531, 1576, yy)                                                   # 띠 아래에서 0, 발에서 1
짙 = 66 - 18 * 고름(1580, 1591, yy); 옅 = 122 - 36 * 고름(1580, 1591, yy)      # 발바닥에 붙은 그림자는 다리로 치지 않는다
for i in range(30, 49):
    먼 = 들기 * float(고름(29, 34, i)) * (1 - float(고름(44, 48.6, i))); 가까운 = 들기 * float(고름(36.5, 41, i)) * (1 - float(고름(44, 48.6, i)))
    칸 = F[i, RY0:RY1, :RX].astype(np.float32); al = (1 - 고름(짙, 옅, 칸 @ 회)).astype(np.float32); al[yy < 1531] = 0
    둥 = np.minimum(((xx - 자리(먼발, i) - 1) / 24) ** 2 + ((yy - 1579) / 16.5) ** 2, ((xx - 자리(가까운발, i) - 1) / 21) ** 2 + ((yy - 1579) / 22) ** 2)
    al *= 1 - 고름(0.86, 1.08, 둥) * 고름(1583, 1587, yy)                       # 발바닥은 둥글게(붙어 있던 짙은 그림자 줄을 뗀다)
    발안 = 고름(24, 52, (빈바닥 - 칸) @ 회) * (1 - 고름(0.80, 0.98, 둥)) * 고름(1552, 1560, yy)     # 빛을 받아 밝은 발 가장자리는 빈 바닥과의 차이로 가려낸다
    al = cv2.GaussianBlur(np.maximum(al, 발안.astype(np.float32)), (0, 0), 0.7); al[yy < 1531] = 0
    발밑 = np.zeros_like(xx)
    for 발x in (자리(먼발, i), 자리(가까운발, i)): 발밑 = np.maximum(발밑, (1 - 고름(24, 36, np.abs(xx - 발x))) * 고름(1576, 1584, yy) * (1 - 고름(1598, 1634, yy)))
    자국 = np.maximum(cv2.GaussianBlur(cv2.dilate((al > 0.03).astype(np.float32), np.ones((5, 5), np.uint8)), (0, 0), 1.2), 발밑)[..., None]
    바탕 = 칸 * (1 - 자국) + 빈바닥 * 자국
    앞 = np.minimum(np.clip(칸 - (1 - al[..., None]) * 빈바닥, 0, 255), al[..., None] * 165)   # 다리만의 색(알파를 곱한 값). 다리가 아닌 자리의 밝기 차이는 옮기지 않는다
    xm = 자리(사이, i)
    올림 = (먼 + (가까운 - 먼) * 고름(xm - 7, xm + 7, xx)) if i <= 40 else np.full_like(xx, (먼 + 가까운) / 2)
    my = (yy + 올림 * 위로 - RY0).astype(np.float32)
    앞2 = cv2.remap(앞, xx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); al2 = cv2.remap(al, xx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[..., None]
    그늘 = np.ones_like(xx)
    for 발x, 높이 in ((자리(먼발, i), 먼), (자리(가까운발, i), 가까운)):
        그늘 *= 1 - 0.26 * np.clip(높이 / 들기, 0, 1) * np.exp(-((xx - 발x - 3) / 22) ** 2 - ((yy - 바닥y) / 5.5) ** 2)
    새칸 = 바탕 * 그늘[..., None] * (1 - al2) + np.clip(앞2, 0, 255)
    섞음 = (np.clip(올림 / 2.5, 0, 1) * 고름(1531, 1537, yy))[..., None]           # 들지 않을 때는 원본 그대로
    F[i, RY0:RY1, :RX] = np.clip(칸 * (1 - 섞음) + 새칸 * 섞음 + 0.5, 0, 255).astype(np.uint8)
print(f'앞발 들기 30~48장, 가장 높을 때 {들기:.0f}화소')

e = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-vf', f'scale=out_color_matrix=bt709:out_range=tv:flags={SW},format=yuv420p',
                      '-c:v', 'libx264', '-crf', '8', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
for f in F: e.stdin.write(f.tobytes())
e.stdin.close()
if e.wait(): raise SystemExit('쓰기 실패')
print(f'→ {out} · {n}장')
