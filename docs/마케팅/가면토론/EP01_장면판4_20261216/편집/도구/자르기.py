# 사용: python 자르기.py <원본> <낼 그림> <왼쪽 비율> <위 비율> <폭 비율> — 16:9로 잘라 1280x720 이상으로 둔다
import sys
from PIL import Image
a,b,x,y,w=sys.argv[1:]; im=Image.open(a).convert('RGB'); W,H=im.size
w=int(W*float(w)); h=round(w*9/16); x=int(W*float(x)); y=int(H*float(y))
assert x+w<=W and y+h<=H,(x+w,W,y+h,H)
im.crop((x,y,x+w,y+h)).resize((max(1280,w//2*2),max(720,h//2*2)),Image.LANCZOS).save(b)
