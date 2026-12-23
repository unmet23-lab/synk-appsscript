# 서버에서 키운 구간을 원본 720p에 맞춰 바로잡고 떨림을 줄여, 밑그림과 같은 길이의 1080×1920 한 편으로 잇는다.
#   python -X utf8 서버판맞추기.py <칸> <밑그림 720p.mp4> <나올 1080p.mp4> <구간 JSON> [고운 결 세기=0.9] [앞뒤 장 수=3]
# 키운 구간(키움_<칸>_<처음>_<끝>.mkv)은 서버키우기.py가 만들고, 둘 다 같은 작업 폴더를 쓴다(환경 변수 SYNK_KIUM, 없으면 아래 WORK).
# 1) 되비추기: 굵은 결 · 색 · 밝기는 원본 것을 지키고, 720p에 담기지 못한 고운 결만 키운 판에서 받는다(펠트에 없던 얼룩이나 구멍 무늬가 생기지 않게).
# 2) 떨림 줄이기: 더해진 결만 원본에서 잰 움직임을 따라 앞뒤 장과 섞는다. 움직임이 맞지 않는 자리는 섞지 않는다.
import subprocess, sys, json, os, time
import numpy as np, cv2
sys.stdout.reconfigure(encoding='utf-8'); cv2.setNumThreads(4)
try:
    import psutil; psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
except Exception: pass
cid, src, out, spans = sys.argv[1], sys.argv[2], sys.argv[3], json.loads(sys.argv[4])
세기 = float(sys.argv[5]) if len(sys.argv) > 5 else 0.9
R = int(sys.argv[6]) if len(sys.argv) > 6 else 3
WORK = os.environ.get('SYNK_KIUM') or r'D:\SYNK-tmp\lab_m115_up'; W, H = 1080, 1920; SW = 'accurate_rnd+full_chroma_int'; t0 = time.time()

def 읽기(p, w, h):
    r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', p, '-vf', f'scale={w}:{h}:flags=lanczos+{SW},format=bgr24', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], capture_output=True)
    if r.returncode: raise SystemExit(r.stderr.decode('utf-8', 'replace')[-300:])
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, h, w, 3)

def 줄(x): return cv2.resize(cv2.GaussianBlur(x, (0, 0), 0.5), (720, 1280), interpolation=cv2.INTER_AREA)
def 키(x, m=cv2.INTER_LANCZOS4): return cv2.resize(x, (W, H), interpolation=m)
셋 = np.ones((3, 3), np.uint8)

L = 읽기(src, 720, 1280); total = len(L)
B = [np.clip(키(f.astype(np.float32)) + 0.5, 0, 255).astype(np.uint8) for f in L]
seg = {}
for a, b in spans:
    u = 읽기(os.path.join(WORK, f'키움_{cid}_{a}_{b}.mkv'), W, H)
    if len(u) != b - a + 1: raise SystemExit(f'장 수가 다르다 {len(u)} {b - a + 1}')
    for i in range(a, b + 1):
        l, o = L[i].astype(np.float32), u[i - a].astype(np.float32); s = 키(l)
        for _ in range(2): o = o + 키(l - 줄(o), cv2.INTER_CUBIC)
        s = s + 키(l - 줄(s), cv2.INTER_CUBIC)
        r = np.clip(s + 세기 * (o - s), cv2.erode(B[i], 셋).astype(np.float32) - 5, cv2.dilate(B[i], 셋).astype(np.float32) + 5)  # 물건 둘레에 흰 테두리가 서지 않게 이웃 화소 범위로 묶는다
        seg[i] = (a, b, np.clip(r + 0.5, 0, 255).astype(np.uint8))
t1 = time.time()
G = {i: cv2.resize(cv2.cvtColor(B[i], cv2.COLOR_BGR2GRAY), (W // 2, H // 2), interpolation=cv2.INTER_AREA) for i in seg}
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
e = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', '24', '-i', '-', '-vf', f'scale=out_color_matrix=bt709:out_range=tv:flags={SW},format=yuv420p',
                      '-c:v', 'libx264', '-crf', '8', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
섞인, 색, D = [], [], {}
def 결(i):
    if i not in D: D[i] = seg[i][2].astype(np.int16) - B[i].astype(np.int16)
    return D[i]
for t in range(total):
    if t not in seg:
        e.stdin.write(B[t].tobytes()); continue
    a, b, _ = seg[t]; bt = B[t].astype(np.float32)
    acc, ws = 결(t).astype(np.float32), np.ones((H, W), np.float32)
    for k in range(-R, R + 1):
        s = t + k
        if k == 0 or s < a or s > b: continue
        f = cv2.resize(dis.calc(G[t], G[s], None), (W, H), interpolation=cv2.INTER_LINEAR) * 2.0
        mx, my = gx + f[..., 0], gy + f[..., 1]
        d = cv2.remap(결(s), mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        c = cv2.remap(B[s], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        w = cv2.GaussianBlur(cv2.absdiff(c, B[t]).max(2).astype(np.float32), (0, 0), 3)
        w = cv2.exp(-(w / 5.0) ** 2)
        w[(mx < 0) | (mx > W - 1) | (my < 0) | (my > H - 1)] = 0
        acc += d * w[..., None]; ws += w
    m = acc / ws[..., None]; 섞인.append(float(ws.mean())); 색.append(np.median(m.reshape(-1, 3)[::97], 0))
    e.stdin.write(np.clip(bt + m + 0.5, 0, 255).astype(np.uint8).tobytes())
    for q in [q for q in D if q < t - R]: del D[q]
e.stdin.close()
if e.wait(): raise SystemExit('쓰기 실패')
c = np.mean(색, 0)[::-1]
print(f'{cid} → {out} · {total}장 중 키운 장 {len(seg)} · 세기 {세기} · 평균 섞인 장 {np.mean(섞인):.1f} · 색 차이 R{c[0]:+.1f} G{c[1]:+.1f} B{c[2]:+.1f} · 되비추기 {t1 - t0:.0f}초 떨림 {time.time() - t1:.0f}초', flush=True)
