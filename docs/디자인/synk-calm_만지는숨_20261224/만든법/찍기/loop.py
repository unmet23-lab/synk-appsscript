# 꼬리를 머리에 겹쳐 이음매 없는 되풀이로: python loop.py <장 폴더> <초> <나갈 mp4> <너비>
import sys, os, subprocess, glob
import numpy as np
from PIL import Image
d, T, out, w = sys.argv[1], float(sys.argv[2]), sys.argv[3], int(sys.argv[4]); F = sorted(glob.glob(d + '/*.jpg')); n = round(T * 30); m = len(F) - n; im = [Image.open(f).convert('RGB') for f in F]; h = round(im[0].height * w / im[0].width / 2) * 2
p = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', '30', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
first = None
for i in range(n):
    a = np.asarray(im[i].resize((w, h), Image.LANCZOS)).astype(np.float32)
    if i < m: k = (i + .5) / m; k = k * k * (3 - 2 * k); a = a * k + np.asarray(im[n + i].resize((w, h), Image.LANCZOS)).astype(np.float32) * (1 - k)
    b = np.clip(a + .5, 0, 255).astype(np.uint8); p.stdin.write(b.tobytes())
    if i == 0: Image.fromarray(b).save(out.rsplit('.', 1)[0] + '.webp', quality=84, method=6)
p.stdin.close(); p.wait(); print(out.split('/')[-1], n, '장', round(os.path.getsize(out) / 1e6, 2), 'MB')
