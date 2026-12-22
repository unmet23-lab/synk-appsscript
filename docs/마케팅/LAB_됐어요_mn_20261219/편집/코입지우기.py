# 노야 얼굴에 옅게 생긴 코와 입 선만 같은 화면의 벨벳 결로 메운다(정본: 여섯 친구 모두 코와 입이 없다)
# 쓰기: python -X utf8 muzzle.py <받은 영상> <나올 영상 또는 -> <자리표.json> [--보기 <jpg> <초,초,…> <x0,y0,x1,y1>]
# 자리표: {"칸": [[초, 가운데x, 가운데y, 가로반지름, 세로반지름, 기울기도, 결x, 결y], …]}  (모두 화면 비율 0~1, 결 = 결을 떠 올 곳 가운데)
#   초 사이는 곧게 잇는다. 첫 줄 앞과 끝 줄 뒤는 손대지 않는다("앞뒤": true면 첫 값과 끝 값을 그대로 쓴다)
import sys, json, subprocess, math
import numpy as np, cv2

src, out, spec = sys.argv[1:4]
opt = sys.argv[4:]
S = json.load(open(spec, encoding='utf-8'))
K = sorted(S['칸'], key=lambda r: r[0])
hold = S.get('앞뒤', False)

def probe(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,nb_frames,color_space,color_primaries,color_transfer,color_range,pix_fmt', '-of', 'json', p], capture_output=True, text=True, encoding='utf-8')
    return json.loads(r.stdout)['streams'][0]

I = probe(src)
W, H = I['width'], I['height']
a, b = I['r_frame_rate'].split('/')
FPS = float(a) / float(b)

def at(t):
    if t < K[0][0] - 1e-6: return K[0][1:] if hold else None
    if t > K[-1][0] + 1e-6: return K[-1][1:] if hold else None
    for p, q in zip(K, K[1:]):
        if p[0] - 1e-6 <= t <= q[0] + 1e-6:
            k = 0 if q[0] == p[0] else (t - p[0]) / (q[0] - p[0])
            return [u + (v - u) * k for u, v in zip(p[1:], q[1:])]
    return K[-1][1:]

def fix(f, t):
    r = at(t)
    if r is None: return f
    cx, cy, rx, ry, ang, sx, sy = r
    if rx <= 0.0005: return f
    cx, cy, sx, sy = cx * W, cy * H, sx * W, sy * H
    rx, ry = rx * W, ry * W  # 반지름은 둘 다 화면 폭 기준
    m = int(math.ceil(max(rx, ry) * 1.6)) + 4
    x0, y0 = int(round(cx)) - m, int(round(cy)) - m
    u0, v0 = int(round(sx)) - m, int(round(sy)) - m
    if min(x0, y0, u0, v0) < 0 or max(x0, u0) + 2 * m >= W or max(y0, v0) + 2 * m >= H: return f
    dst = f[y0:y0 + 2 * m, x0:x0 + 2 * m]
    tex = f[v0:v0 + 2 * m, u0:u0 + 2 * m]
    mask = np.zeros((2 * m, 2 * m), np.uint8)
    cv2.ellipse(mask, (m, m), (int(round(rx)), int(round(ry))), ang, 0, 360, 255, -1)
    # 얼굴 안쪽(남색 털)만 고친다 — 눈의 호박색과 뒤 배경은 바탕을 이을 때 섞이지 않게 뺀다
    d = dst.astype(np.int16)
    u = max(1, int(round(W / 720)))
    amber = ((d[..., 2] - d[..., 0]) > 18).astype(np.uint8) * 255
    amber = cv2.dilate(amber, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (4 * u + 1, 4 * u + 1)))
    navy = ((d.max(axis=2) < 150) & (d[..., 0] >= d[..., 2] - 4)).astype(np.uint8) * 255
    navy = cv2.morphologyEx(navy, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (6 * u + 1, 6 * u + 1)))
    ed = int(S.get('가장자리', 4))
    if ed: navy = cv2.erode(navy, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ed * u + 1, ed * u + 1)))
    keep = cv2.bitwise_and(navy, cv2.bitwise_not(amber))
    hole = cv2.bitwise_or(mask, cv2.bitwise_not(keep))
    if keep[mask == 0].any():
        base = cv2.inpaint(dst, hole, max(3, int(rx * 0.35)), cv2.INPAINT_TELEA).astype(np.float32)
    else: return f
    s = max(2.0, rx * 0.22)
    base = cv2.GaussianBlur(base, (0, 0), s)
    tf = tex.astype(np.float32)
    fine = tf - cv2.GaussianBlur(tf, (0, 0), s)
    fill = base + fine * S.get('결세기', 1.0)
    soft = (cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), max(1.2, rx * 0.16)) * cv2.GaussianBlur(cv2.erode(keep, np.ones((2 * u + 1, 2 * u + 1), np.uint8)).astype(np.float32) / 255, (0, 0), 1.0 * u))[..., None]
    f = f.copy()
    f[y0:y0 + 2 * m, x0:x0 + 2 * m] = np.clip(dst * (1 - soft) + fill * soft, 0, 255).astype(np.uint8)
    return f

def frames():
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-fps_mode', 'passthrough', '-'], stdout=subprocess.PIPE)
    n = W * H * 3; i = 0
    while True:
        b_ = p.stdout.read(n)
        if len(b_) < n: break
        yield i, np.frombuffer(b_, np.uint8).reshape(H, W, 3); i += 1
    p.wait()

if '--보기' in opt:
    j = opt.index('--보기'); jpg = opt[j + 1]; ts = [float(x) for x in opt[j + 2].split(',')]; bx = [float(x) for x in opt[j + 3].split(',')]
    want = {int(round(t * FPS)): t for t in ts}
    X0, Y0, X1, Y1 = int(bx[0] * W), int(bx[1] * H), int(bx[2] * W), int(bx[3] * H)
    up, dn = [], []
    for i, f in frames():
        if i not in want: continue
        g = fix(f, i / FPS)
        for arr, im in ((up, f), (dn, g)):
            c = im[Y0:Y1, X0:X1]; r = 460 / c.shape[1]
            c = cv2.resize(c, None, fx=r, fy=r, interpolation=cv2.INTER_CUBIC if r > 1 else cv2.INTER_AREA)
            c = c.copy(); cv2.putText(c, f'{i / FPS:.2f}', (6, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2); arr.append(c)
    pad = lambda L: np.hstack([np.hstack([c, np.zeros((c.shape[0], 6, 3), np.uint8)]) for c in L])
    o = np.vstack([pad(up), np.zeros((6, pad(up).shape[1], 3), np.uint8), pad(dn)])
    ok, buf = cv2.imencode('.jpg', o, [cv2.IMWRITE_JPEG_QUALITY, 92]); open(jpg, 'wb').write(buf.tobytes()); print('보기', o.shape)

if out != '-':
    e = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', I['r_frame_rate'], '-i', '-', '-i', src, '-map', '0:v', '-map', '1:a?', '-c:a', 'copy',
                          '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '10', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    n = 0
    for i, f in frames(): e.stdin.write(fix(f, i / FPS).tobytes()); n += 1
    e.stdin.close(); print('나옴', n, '장', 'exit', e.wait())
print(I.get('color_space'), I.get('color_range'), I['pix_fmt'], W, H, FPS)
