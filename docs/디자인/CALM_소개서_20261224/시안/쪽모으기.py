# python 쪽모으기.py <안> <열> [폭]
import sys,glob
from PIL import Image
v=sys.argv[1]; c=int(sys.argv[2]); w=int(sys.argv[3]) if len(sys.argv)>3 else 620; h=w*9//16; g=int(sys.argv[4]) if len(sys.argv)>4 else 10
fs=sorted(glob.glob(f'쪽/{v}-*.png')); r=(len(fs)+c-1)//c
세로=len(sys.argv)>5
sh=Image.new('RGB',(c*(w+g)+g,r*(h+g)+g),(120,120,120))
for i,f in enumerate(fs):
    im=Image.open(f).convert('RGB').resize((w,h),Image.LANCZOS); x,y=((i//r,i%r) if 세로 else (i%c,i//c)); sh.paste(im,(g+x*(w+g),g+y*(h+g)))
sh.save(f'../캡처/{v}_한장.jpg',quality=90); print(sh.size)
