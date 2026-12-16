# 사용: python 견주기.py <낼 그림> <그림…> — 두 줄로 나란히 놓아 본다
import sys
from PIL import Image
o,*f=sys.argv[1:]; a=[Image.open(x).convert('RGB') for x in f]
w,h=960,540; 줄=(len(a)+1)//2
m=Image.new('RGB',(w*2,h*줄),'#555')
for i,x in enumerate(a): x.thumbnail((w-6,h-6)); m.paste(x,(i%2*w,i//2*h))
m.save(o,quality=90)
