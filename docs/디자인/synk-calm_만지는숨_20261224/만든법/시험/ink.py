# 글자와 바탕의 밝기 비. 작은 글은 4.5, 큰 글은 3을 넘어야 한다: python ink.py <json>…
import sys, json, re
import numpy as np
from PIL import Image
lin=lambda v: np.where(v<=.04045, v/12.92, ((v+.055)/1.055)**2.4)
lum=lambda a: (lin(a/255.)*[.2126,.7152,.0722]).sum(-1)
for j in sys.argv[1:]:
    low=[]; n=0; worst=(99,'')
    for s in json.load(open(j,encoding='utf-8')):
        im=np.asarray(Image.open(s['f']).convert('RGB')).astype(float); d=s['d']
        for t in s['list']:
            x0,y0,x1,y1=[int(round(v*d)) for v in t['b']]; g=im[max(0,y0):y1,max(0,x0):x1]
            if g.size<30: continue
            c=[float(v) for v in re.findall(r'[\d.]+',t['c'])]; a=(c[3] if len(c)>3 else 1)*t['o']; bg=g.reshape(-1,3); ink=np.array(c[:3])*(bg/255. if t.get('m') else 1.); mix=ink*a+bg*(1-a); L1,L2=lum(mix),lum(bg); r=(np.maximum(L1,L2)+.05)/(np.minimum(L1,L2)+.05); q=float(np.percentile(r,8)); need=3 if (t['f']>=24 or (t['f']>=18.6 and t['w']>=700)) else 4.5; n+=1
            if q<worst[0]: worst=(q,s['k']+' '+t['t'])
            if q<need: low.append(f"{q:.1f} (필요 {need}) {s['k']} | {t['t']} | {t['f']:.0f}px {t['w']}")
    print(j.replace('\\','/').split('/')[-1],'글',n,'개 가장 낮음',round(worst[0],1),worst[1]); print('\n'.join('  '+v for v in low) or '  모두 넉넉함')
