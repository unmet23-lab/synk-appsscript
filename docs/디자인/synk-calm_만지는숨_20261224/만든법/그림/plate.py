# 노야 사진을 화면용으로 담는다: 바탕을 순흑으로 정리하고, PC 판의 색을 휴대폰 판에 맞추고, 어두운 쪽이 뭉개지지 않게 밝혀서 저장한다
import sys,os,numpy as np,cv2
from PIL import Image
n,out=sys.argv[1:3]; LIFT=.6
lin=lambda v:np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4)
S={}
for k in ('ph','pc'):
    a=np.asarray(Image.open(f'{n}/up/{k}.png').convert('RGB')).astype(np.float32)/255; pt=np.load(f'{n}/geo/{k}_part.npy'); body=(pt>1).astype('uint8')
    far=cv2.distanceTransform(1-body,cv2.DIST_L2,5); keep=1-np.clip((far-16)/26,0,1); keep=cv2.GaussianBlur(keep.astype(np.float32),(0,0),4)
    S[k]=dict(a=a,pt=pt,keep=keep)
fur=lambda k:np.median(lin(S[k]['a'])[(S[k]['pt']==2)|(S[k]['pt']==3)|(S[k]['pt']==4)],axis=0)
INK=np.array([.745,.665,1.59]); INK=INK/INK.mean()*1.; PULL=.8; HUE={}
for k in S:
    m=fur(k); m=m/m.mean(); t=m**(1-PULL)*INK**PULL; h=t/t.mean()/m; y=np.array([.2126,.7152,.0722]); h*=(m@y)/((m*h)@y)**1.; HUE[k]=h; print(k,'털의 색',m.round(3),'옮김',h.round(3))
for k,s in S.items():
    a=lin(s['a'])
    w=np.isin(s['pt'],(8,)).astype(np.float32); w=cv2.GaussianBlur(cv2.dilate(w,np.ones((9,9))),(0,0),5)[...,None]; w=w*np.clip((a[...,:1]/np.maximum(a[...,2:],1e-4)-.5)/.3,0,1); a=a*(HUE[k]*(1-w)+w)  # 크림색 올만 빼고 옮긴다(꼬리 끝에 섞인 남색 올도 몸과 같은 빛깔이 된다)
    a=a*s['keep'][...,None]; e=np.where(a<=.0031308,a*12.92,1.055*np.clip(a,1e-9,1)**(1/2.4)-.055); e=np.clip(e,0,1)**LIFT; e=np.where(s['keep'][...,None]<.004,0,e)
    im=Image.fromarray((e*255).round().astype('uint8')); im.save(f'{out}/{k}.webp',quality=94,method=6); r=np.asarray(Image.open(f'{out}/{k}.webp').convert('RGB')).astype(np.float32)/255; print(k,im.size,os.path.getsize(f'{out}/{k}.webp')//1024,'KB','되읽은 차이',np.abs(r-e).mean().round(4),'빈 바탕 최대',(r[s['keep']<.001].max()*255 if (s['keep']<.001).any() else 0))
