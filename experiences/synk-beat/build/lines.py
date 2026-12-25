# 줄마다 소리 그림을 크게 펴고 글자의 때를 그 위에 얹는다: python -X utf8 build/lines.py <곡 폴더> <목소리.wav> <줄,줄,…> <나갈.png> [1초의 너비]
import os, sys, json, numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import timing as T
from PIL import Image, ImageDraw, ImageFont
song,wav,which,png=sys.argv[1:5]; d=json.load(open(os.path.join(song,'timing.json'),encoding='utf-8')); beat=np.array(d['beats']); grid=np.concatenate([beat[:-1,None]+np.diff(beat)[:,None]*np.arange(4)/4]).ravel(); lead=d['lead']*4
x,sr=T.read(wav); px=float(sys.argv[5]) if len(sys.argv)>5 else 380; F=ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf',26); S=ImageFont.truetype('C:/Windows/Fonts/consola.ttf',13); mel=lambda q:2595*np.log10(1+q/700); inv=lambda m:700*(10**(m/2595)-1); H=300; fr=inv(np.linspace(mel(100),mel(9000),H)); rows=[]
for li in map(int,which.split(',')):
    q=[n for n in d['notes'] if n['line']==li]; a=q[0]['t']-.3; b=q[-1]['t']+.75; y=x[max(0,int(a*sr)):int(b*sr)]; f,t,z=T.spectrum(y,sr,.012); e=20*np.log10(np.abs(z)+1e-6); g=np.stack([np.interp(fr,f,e[:,i]) for i in range(e.shape[1])],1); top=np.percentile(g,99.7); g=np.clip((g-top+52)/52,0,1)[::-1]
    W=int((b-a)*px); im=Image.fromarray((255-g*240).astype(np.uint8)).resize((W,H),Image.BILINEAR).convert('RGB'); o=Image.new('RGB',(W,H+100),'white'); o.paste(im,(0,32)); D=ImageDraw.Draw(o); ps=T.voice_rise(y,sr); tt=np.arange(W)/px; v=np.interp(tt,ps[0],ps[1])
    for i,c in enumerate(grid):
        if a<=c<b: X=(c-a)*px; k=(i-lead)%16; D.line([(X,H+32),(X,H+(52 if k%4==0 else 42))],fill=(0,90,220),width=3 if k==0 else 1); D.line([(X,32),(X,H+32)],fill=(120,170,255) if k%4==0 else (205,222,255),width=1); (D.text((X+2,H+40),f'{(i-lead)//16}.{k}',fill=(0,90,220),font=S) if k%4==0 else None)
    for i in range(W-1): D.line([(i,H+98-min(v[i],1.4)*30),(i+1,H+98-min(v[i+1],1.4)*30)],fill=(200,60,0))
    for n in q: X=(n['t']-a)*px; D.line([(X,28),(X,H+100)],fill=(225,25,25),width=1); D.text((X-2,0),n['ko'],fill=(200,0,0) if n['rise']>.6 else (0,120,200),font=F)
    rows.append(o)
W=max(r.width for r in rows); out=Image.new('RGB',(W,sum(r.height+8 for r in rows)),(180,180,180)); y=0
for r in rows: out.paste(r,(0,y)); y+=r.height+8
out.save(png); print(out.size)
