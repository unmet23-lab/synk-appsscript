# 숨이 닿는 정도, 머리와 귀의 움직임, 면의 방향을 그림 세 장에 담는다
import sys,json,numpy as np,cv2
from PIL import Image
n,out=sys.argv[1],sys.argv[2]
META={'ph':dict(center=(700,1560),ears=dict(L=dict(pivot=(120,1230),tip=(11,1113)),R=dict(pivot=(415,1075),tip=(426,907)))),'pc':dict(center=(1240,860),ears=dict(L=dict(pivot=(610,600),tip=(471,509)),R=dict(pivot=(870,485),tip=(876,336))))}
sm=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1)); G=lambda a,s:cv2.GaussianBlur(a.astype(np.float32),(0,0),s)
def nblur(a,m,s): return G(a*m,s)/np.maximum(G(m,s),1e-4)
def near(src): # src가 참인 가장 가까운 픽셀의 자리
    d,l=cv2.distanceTransformWithLabels((~src).astype('uint8'),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); ys,xs=np.nonzero(src); idx=np.zeros(l.max()+1,np.int64); lab=l[ys,xs]; idx[lab]=np.arange(len(ys)); k=idx[l]; return d,ys[k],xs[k]
for k,M in META.items():
    pt=np.load(f'{n}/geo/{k}_part.npy'); h,w=pt.shape; s=w/852 if k=='ph' else w/1586*1.0; m=cv2.resize(np.load(f'{n}/geo/{k}_normal.npy'),(w,h),interpolation=cv2.INTER_CUBIC); d=cv2.resize(np.load(f'{n}/geo/{k}_depth.npy')[...,0],(w,h),interpolation=cv2.INTER_CUBIC)
    U=90 if k=='ph' else 84                                             # 번지는 거리의 단위(그림 픽셀)
    soft=(pt==2)|(pt==3); head=(pt==4)|(pt==5)|(pt==6); tail=(pt==7)|(pt==8); body=pt>1; rigid=head|tail
    W=np.where(pt==2,1.,np.where(pt==3,.62,0)).astype(np.float32); W=nblur(W,soft.astype(np.float32),U*.32); W*=soft
    dr=cv2.distanceTransform((~rigid).astype('uint8'),cv2.DIST_L2,5); W*=sm(dr/(U*1.9))
    # 등선은 목에서 등마루까지 한 곡선으로 차오르고, 머리와 귀와 꼬리에 닿은 자리는 멈춘다. 그 사이는 막을 펴듯 고르게 잇는다
    q4 = 4; hh, ww = h // q4, w // q4; Sf = cv2.resize(soft.astype('uint8'), (ww, hh), interpolation=cv2.INTER_NEAREST) > 0; Rg = cv2.resize(rigid.astype('uint8'), (ww, hh), interpolation=cv2.INTER_NEAREST) > 0; Bg = ~(Sf | Rg)
    K = np.ones((3, 3), 'uint8'); xs2 = [x for x in range(ww) if Sf[:, x].any()]; top = np.array([[x, np.argmax(Sf[:, x])] for x in xs2], np.float32); top = top[np.concatenate([[True], np.abs(np.diff(top[:, 1])) < 40])]; ln = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(top, axis=0).T))]); peak = ln[np.argmin(top[:, 1])]
    edge = Sf & (cv2.dilate(Bg.astype('uint8'), K) > 0); hold = Sf & (cv2.dilate(Rg.astype('uint8'), K) > 0); fix = np.full((hh, ww), -1., np.float32)
    for y, x in zip(*np.nonzero(edge)): j = np.argmin((top[:, 0] - x) ** 2 + (top[:, 1] - y) ** 2); fix[y, x] = sm(ln[j] / peak)
    fix[hold] = 0; import scipy.sparse as sp; from scipy.sparse.linalg import spsolve
    idx = -np.ones((hh, ww), np.int64); ys4, xs4 = np.nonzero(Sf); idx[ys4, xs4] = np.arange(len(ys4)); I, J, V = [], [], []; rhs = np.zeros(len(ys4)); src = .00010
    for i, (y, x) in enumerate(zip(ys4, xs4)):
        if fix[y, x] >= 0: I.append(i); J.append(i); V.append(1.); rhs[i] = fix[y, x]; continue
        nb = [idx[y + dy, x + dx] for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)) if 0 <= y + dy < hh and 0 <= x + dx < ww and idx[y + dy, x + dx] >= 0]; I += [i] * (len(nb) + 1); J += [i] + nb; V += [len(nb) + 1e-9] + [-1.] * len(nb); rhs[i] = src
    sol = spsolve(sp.csr_matrix((V, (I, J)), shape=(len(ys4),) * 2), rhs); Wq = np.zeros((hh, ww), np.float32); Wq[ys4, xs4] = np.clip(sol, 0, 1.); Mq = Sf.astype(np.float32); Wq = np.where(Sf, Wq, 0); up4 = lambda a: cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR); W = up4(cv2.blur(Wq, (3, 3))) / np.maximum(up4(cv2.blur(Mq, (3, 3))), 1e-3) * soft; W = nblur(W, soft.astype(np.float32), 5.) * soft; W = W.astype(np.float32)
    # 바탕은 가장 가까운 몸이 가는 만큼 따라간다(검은 바탕이라 늘어나도 보이지 않는다)
    dd,yy,xx=near(body); E=W[yy,xx]; E2=np.where(body,W,E); bg=(~body).astype(np.float32); E2=np.where(body,W,G(E2,U*.10)); Wt=np.where(body,W,E2)
    # 머리는 몸에 기대어 조금만 따라 오르고 턱 아래와 꼬리에서는 멈춘다
    ys=np.where(head)[0]; y0,y1=ys.min(),ys.max(); yy2=np.mgrid[0:h,0:w][0]; Hh=head*sm((y1-yy2)/(y1-y0)*1.25); Hh=Hh.astype(np.float32); Hx=np.where(head,Hh,0); d2,yb,xb=near(head); fall=1-sm(d2/(U*.62)); Hh=np.where(head,Hh,Hh[yb,xb]*fall); Hh=np.where(tail,Hh*sm(d2/(U*.4))*0,Hh); Hh=np.where(head,Hh,G(Hh,U*.06))
    ears=[]
    for e,code in (('L',5),('R',6)):
        q=M['ears'][e]; a=np.array(q['pivot'],np.float32); b=np.array(q['tip'],np.float32); ax=b-a; L=np.linalg.norm(ax); gy,gx=np.mgrid[0:h,0:w]; t=((gx-a[0])*ax[0]+(gy-a[1])*ax[1])/L/L; em=pt==code; v=(sm((t+.05)/.75)*em).astype(np.float32); d3,ya,xa=near(em); f=np.where(em,v,v[ya,xa]*(1-sm(d3/(U*.62)))); f=np.where(em,f,np.where(head,f*sm(t/.3),f)); ears.append(np.where(em,v,G(f,U*.05)))
    tip=(pt==8); d4,yt,xt=near(tip); yy3,xx3=np.mgrid[0:h,0:w]; x0,x1=np.where(tip)[1].min(),np.where(tip)[1].max(); tv=(sm((xx3-x0)/(x1-x0)*1.1)*tip).astype(np.float32); tf=np.where(tip,tv,tv[yt,xt]*(1-sm(d4/(U*.4)))); tf=np.where(tip,tv,G(tf,U*.04))
    mask=G(body.astype(np.float32),1.2)
    # 털의 잔결은 그림에 이미 있으니 면의 방향은 부드럽게 편다. 부위가 다른 면끼리는 섞지 않는다
    N=np.zeros_like(m)
    for g in ((soft),(head),(tail)): 
        gm=g.astype(np.float32); s2=7. if g is soft else 4.5
        for c in range(3): N[...,c]+=np.where(g,nblur(m[...,c],gm,s2),0)
    N=np.where(body[...,None],N,np.array([0,0,1.],np.float32)); dN,yn,xn=near(body); N=np.where((~body&(dN<40))[...,None],N[yn,xn],N); N/=np.maximum(np.linalg.norm(N,axis=2,keepdims=True),1e-4)
    bd=d[body]; lo,hi=np.percentile(bd,[.5,99.5]); D=np.clip(1-(d-lo)/(hi-lo),0,1); D=np.where(body,D,0)
    H=lambda a:cv2.resize(a.astype(np.float32),(w//2,h//2),interpolation=cv2.INTER_AREA)
    enc=lambda a:np.clip(np.stack([H(x) for x in a],-1)*255,0,255).round().astype('uint8')
    who=np.where(soft,1,np.where(head,2,np.where(tail,3,0))).astype(np.float32); d5,yw,xw=near(body); who=np.where(body,who,np.where(d5<24,who[yw,xw],0)); cr=(pt==8).astype(np.float32); cr=G(cr,3.2)
    Wh=np.stack([cv2.resize(who*60,(w//2,h//2),interpolation=cv2.INTER_NEAREST),H(cr)*255,np.zeros((h//2,w//2),np.float32)],-1).round().astype('uint8'); Image.fromarray(Wh).save(f'{out}/{k}-who.webp',lossless=True,quality=60,method=4)
    A=enc([Wt,Hh,tf]); B=enc([ears[0],ears[1],mask]); C=np.clip(np.stack([H(N[...,0])*.5+.5,H(N[...,1])*.5+.5,H(D)],-1)*255,0,255).round().astype('uint8')
    for nm,a in (('move',A),('part',B),('face',C)): Image.fromarray(a).save(f'{out}/{k}-{nm}.webp',lossless=True,quality=60,method=4)
    yr,xr=np.where(soft); print(k,(w,h),'등 꼭대기',yr.min(),'귀',M['ears'],'W',Wt.max().round(2),'머리',Hh.max().round(2))
    t=np.concatenate([A,B,C],1); Image.fromarray(t).resize((t.shape[1]*700//t.shape[0],700)).save(f'{n}/s_map_{k}.png')
