import sys
from PIL import Image
out,h=sys.argv[1],int(sys.argv[2]); a=[Image.open(p).convert('RGB') for p in sys.argv[3:]]; a=[i.resize((int(i.width*h/i.height),h),Image.LANCZOS) for i in a]; W=Image.new('RGB',(sum(i.width+8 for i in a)-8,h),(255,255,255)); x=0
for i in a: W.paste(i,(x,0)); x+=i.width+8
W.save(out); print(W.size)
