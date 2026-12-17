# 사용: python 장보기.py <낼 그림> <영상> [장수=8] — 고르게 뽑은 장을 두 줄 시트로
import subprocess, sys, numpy as np
from PIL import Image
o,v,*n=sys.argv[1:]; n=int(n[0]) if n else 8
r=subprocess.run(['ffmpeg','-v','error','-i',v,'-vf','scale=640:360','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
a=np.frombuffer(r,np.uint8).reshape(-1,360,640,3); k=len(a)
열=4; 줄=(n+열-1)//열; m=Image.new('RGB',(644*열,364*줄),'#555')
for i in range(n):
    j=min(k-1,round(i*(k-1)/(n-1))); m.paste(Image.fromarray(a[j]),(i%열*644,i//열*364))
m.save(o,quality=88); print(v,k,'장')
