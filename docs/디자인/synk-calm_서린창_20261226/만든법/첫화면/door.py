# door.cjs가 찍은 것을 앱에 담는다: python door.py <찍은 폴더> <앱의 assets/home>
# 온 창은 webp 두 장(window, window-pc), 되풀이는 꼬리를 머리에 겹쳐 mp4와 그 첫 장(room-window, room-window-w)
import glob, os, subprocess, sys
import numpy as np
from PIL import Image
T, A = sys.argv[1], sys.argv[2]
kb = lambda f: f'{os.path.getsize(f) // 1024} KB'
for art, name in (('ph', 'window'), ('pc', 'window-pc')):
    if not os.path.exists(f'{T}/window-{art}.png'): continue
    out = f'{A}/{name}.webp'; im = Image.open(f'{T}/window-{art}.png').convert('RGB'); im.save(out, quality=93, method=6); print(name, im.size, kb(out))
for art, name in (('ph', 'room-window'), ('pc', 'room-window-w')):
    F = sorted(glob.glob(f'{T}/{art}/*.png'))
    if not F: continue
    m = 12; n = len(F) - m; w, h = Image.open(F[0]).size; out = f'{A}/{name}.mp4'
    load = lambda f: np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
    p = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', '30', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    for i in range(n):
        a = load(F[i])
        if i < m: k = (i + .5) / m; k = k * k * (3 - 2 * k); a = a * k + load(F[n + i]) * (1 - k)
        b = np.clip(a + .5, 0, 255).astype(np.uint8); p.stdin.write(b.tobytes())
        if i == 0: Image.fromarray(b).save(f'{A}/{name}.webp', quality=88, method=6)
    p.stdin.close(); p.wait(); print(name, n, '장', kb(out), '첫 장', kb(f'{A}/{name}.webp'))
