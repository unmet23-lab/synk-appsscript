"""완성본을 시각 목록대로 펼친다. 사용: python -X utf8 펼쳐보기.py <낼 그림> <영상> <열> <초…>"""
import subprocess, sys, numpy as np
from PIL import Image, ImageDraw
o, v, 열, *초 = sys.argv[1:]; 열 = int(열); 초 = [float(x) for x in 초]
p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-i', v, '-vf', 'scale=640:360', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
fps = 24; 원 = {round(x * fps): i for i, x in enumerate(초)}; 장 = {}; n = 0
while (b := p.stdout.read(640 * 360 * 3)):
    if n in 원: 장[원[n]] = Image.frombytes('RGB', (640, 360), b)
    n += 1
줄 = -(-len(초) // 열); m = Image.new('RGB', (644 * 열, 364 * 줄), '#555')
for i, im in 장.items():
    ImageDraw.Draw(im).text((8, 6), f'{초[i]:.1f}', fill='#ff4'); m.paste(im, (i % 열 * 644, i // 열 * 364))
m.save(o, quality=88); print(n, '장', n / fps, '초')
