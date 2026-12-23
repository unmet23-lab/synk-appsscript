# 장면마다 조금씩 다른 향수병을 보내신 사진(ondo-pack)의 병 하나로 맞춘다.
#   python 병맞추기.py [대조를 둘 폴더]   → 그림/ondo-bar-one, karin-ondo-one, ondo-linen-one.webp (폴더를 주면 고치기 앞뒤를 나란히 둔 대조 그림도 남긴다)
# 하는 일: 1) 장면 속 상표 글자를 지운다 2) 병의 뚜껑, 유리, 안쪽 액체의 선을 원본 병의 비율로 옮긴다(둘레는 그대로) 3) 원본 사진의 상표 글자를 같은 자리에 얹는다.
# 빛과 비침은 장면 것을 그대로 쓴다. 점은 모두 원본 그림의 화소 좌표다.
# 옮길 때 가로줄은 높이 하나로, 세로줄은 줄마다 폭으로만 옮겨서 곧은 선이 휘지 않는다.
import sys, numpy as np, cv2
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt

이름표 = '뚜껑좌상 뚜껑위 뚜껑우상 뚜껑좌하 뚜껑우하 어깨좌 어깨좌상 어깨우 어깨우상 옆좌 밑좌옆 밑좌 옆우 밑우옆 밑우 속좌상 속우상 물좌 물가운데 물우 속좌 액좌 속우 액우 굽좌 굽우 속밑좌 속밑 속밑우 받침선 바닥'.split()
병 = {
 'pack': dict(f='ondo-pack.webp', 점=[(351.7,276),(450.3,269.3),(549.3,276),(349.8,463.1),(550.7,463.1),(289.3,483.6),(298.8,474.5),(613.6,483.6),(603.6,474.5),(289.3,684.8),(289.8,916.9),(304.5,931.7),(613.6,684.8),(610.7,916.9),(595,931.7),(308.3,495.5),(595,495.5),(318.8,522.6),(450.3,528.8),(585.5,522.6),(318.6,684.8),(327.6,684.8),(581.4,684.8),(574,684.8),(329.8,816.9),(572.6,816.9),(356,841.7),(450.3,851.2),(544,841.7),(450.3,909.8),(450.3,931.7)], 상표=(380.7,668.3,521.2,701.2)),
 'bar': dict(f='ondo-bar.webp', 점=[(299.4,513.7),(357.8,512),(416,513.1),(299.1,616.6),(416.6,618.6),(258.9,632),(265.7,622.3),(459.4,632.9),(445.1,621.4),(258.9,757.9),(258.9,882.9),(269.4,900.9),(458.9,757.9),(458.3,890),(449.4,900.9),(273.1,641.4),(446.6,640.6),(280,652.9),(358.5,657.1),(438,652.9),(278.6,757.9),(288,757.9),(440,757.9),(428.6,757.9),(286.6,832.9),(433.7,832.9),(305.1,851.4),(359,855.1),(416.6,851.4),(359,881.4),(359,901.1)], 상표=(319.4,748,403.7,767.7), 바닥고정=True),
 'karin': dict(f='karin-2028-ondo.webp', 점=[(273.8,620.7),(321.3,616.1),(368.9,620.7),(273.8,715.1),(369.4,715.1),(240.6,726.8),(248.2,719.5),(402.6,726.8),(394.5,719.5),(240.6,824.9),(240.9,930.5),(248.2,939.3),(402.6,824.9),(402.6,930.5),(394.5,939.3),(251.3,737.8),(397,737.8),(253.8,744.6),(322,748.3),(394.5,744.6),(255.5,824.9),(266,824.9),(393.3,824.9),(386,824.9),(259.6,885.4),(386,885.4),(271.3,895.6),(322,898),(376.2,895.6),(322,925.6),(322,939.3)], 상표=(287.4,816.1,360.6,833.7)),
}

def 읽기(f): return cv2.imdecode(np.fromfile('그림/' + f, np.uint8), cv2.IMREAD_COLOR)
대조 = sys.argv[1].rstrip('/\\') if len(sys.argv) > 1 else ''
def 쓰기(이름, im):
    if 대조: cv2.imencode('.png', im)[1].tofile(f'{대조}/{이름}.png')

def 라플라스(im, m):  # 가린 자리를 둘레 값에서 매끄럽게 메운다
    out = im.astype(np.float64).copy(); ys, xs = np.where(m); y0, y1, x0, x1 = ys.min()-2, ys.max()+3, xs.min()-2, xs.max()+3
    s = out[y0:y1, x0:x1]; k = m[y0:y1, x0:x1]
    idx = distance_transform_edt(k, return_distances=False, return_indices=True); s[k] = s[idx[0][k], idx[1][k]]
    for _ in range(1500):
        a = (np.roll(s,1,0)+np.roll(s,-1,0)+np.roll(s,1,1)+np.roll(s,-1,1))/4; s[k] = a[k]
    out[y0:y1, x0:x1] = s; return out

def 상표가림(im, 칸, 넓힘):  # 상표 칸 안에서 둘레보다 어두운 획만 고른다
    x0,y0,x1,y1 = [int(round(v)) for v in (칸[0]-5, 칸[1]-5, 칸[2]+5, 칸[3]+5)]
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); c = g[y0:y1, x0:x1]
    k = int((y1-y0)*.9)|1; bg = cv2.morphologyEx(c, cv2.MORPH_CLOSE, np.ones((k,k), np.uint8)); bg = cv2.GaussianBlur(bg, (0,0), 3)
    m = np.zeros(g.shape, bool); m[y0:y1, x0:x1] = cv2.dilate(((bg-c) > bg*.10).astype(np.uint8), np.ones((넓힘,넓힘),np.uint8)) > 0
    return m

원 = 읽기(병['pack']['f']); A = np.array(병['pack']['점']); 원가림 = 상표가림(원, 병['pack']['상표'], 5); 원바탕 = 라플라스(원, 원가림)
짙기 = np.clip(1 - 원.astype(np.float64).mean(2) / np.maximum(원바탕.mean(2), 1), 0, 1); 짙기[~원가림] = 0; 짙기 = np.clip(짙기 / np.percentile(짙기[원가림], 97), 0, 1)

def 뼈대(q):  # 점에서 가로줄 높이와 세로줄 폭을 뽑는다
    p = {k: v for k, v in zip(이름표, q['점'])}; 가운 = q['상표']; 글y = (가운[1]+가운[3])/2
    높이 = [p['뚜껑위'][1], (p['뚜껑좌하'][1]+p['뚜껑우하'][1])/2, (p['어깨좌상'][1]+p['어깨우상'][1])/2, p['물가운데'][1], 글y, p['속밑'][1], p['받침선'][1], p['바닥'][1]]
    def 줄(*이름):
        ys = [p[i][1] for i in 이름]; xs = [p[i][0] for i in 이름]
        return (lambda y: np.interp(y, ys, xs)) if len(이름) < 3 else (lambda y, F=PchipInterpolator(ys, xs), a=ys[0], b=ys[-1]: F(np.clip(y, a, b)))
    return dict(높이=np.array(높이), 뚜=[줄('뚜껑좌상','뚜껑좌하'), 줄('뚜껑우상','뚜껑우하')], 유=[줄('어깨좌','옆좌','밑좌옆'), 줄('속좌상','속좌','굽좌'), 줄('속우상','속우','굽우'), 줄('어깨우','옆우','밑우옆')])

def 부드(v): v = np.clip(v, 0, 1); return v*v*(3-2*v)

def 맞추기(n, 배=2):
    q = 병[n]; im = 읽기(q['f']); B = np.array(q['점']); 본뼈, 장뼈 = 뼈대(병['pack']), 뼈대(q)
    # 닮은꼴 하나(크기와 자리)로 원본 병을 장면에 얹는다
    a0, b0 = A.mean(0), B.mean(0); s = ((A-a0)*(B-b0)).sum() / ((A-a0)**2).sum() * q.get('크기', 1); t = b0 - s*a0
    if q.get('바닥고정'): t[1] = B[-1,1] - s*A[-1,1]
    목 = s*A + t; 옮김 = 목 - B; x0,y0 = B.min(0); x1,y1 = B.max(0); w,h = x1-x0, y1-y0
    H,W = im.shape[:2]; 밖x, 밖y = w*.5, h*.3
    bx0,by0,bx1,by1 = int(max(0,x0-밖x-8)), int(max(0,y0-밖y-8)), int(min(W,x1+밖x+8)), int(min(H,y1+밖y+8))
    가림 = 상표가림(im, q['상표'], 3); 깨끗 = 라플라스(im, 가림).astype(np.float32)
    큰 = cv2.resize(깨끗, (W*배, H*배), interpolation=cv2.INTER_LANCZOS4)
    X = (np.arange(bx0*배, bx1*배)+.5)/배-.5; Y = (np.arange(by0*배, by1*배)+.5)/배-.5
    # 가로줄: 원본의 높이들이 장면의 높이들로 가게 한다. 병 위아래로 멀어지면 제자리
    목y = s*본뼈['높이']+t[1]; 장y = 장뼈['높이']; 속 = np.interp(Y, 목y, 장y - 목y)
    속 *= 부드(1-np.clip((목y[0]-Y)/밖y,0,1)) * 부드(1-np.clip((Y-목y[-1])/밖y,0,1)); Ys = Y + 속
    # 세로줄: 줄마다 뚜껑과 유리의 폭을 따로 재고 어깨에서 갈아탄다
    본Y = (Y-t[1])/s; 갈 = 부드((본Y-본뼈['높이'][1])/(본뼈['높이'][2]-본뼈['높이'][1]))
    def 가로(본줄, 장줄):
        D = np.zeros((len(Y), len(X)), np.float32)
        for i in range(len(Y)):
            ax = np.array([s*float(f(본Y[i]))+t[0] for f in 본줄]); ux = np.array([float(f(Ys[i])) for f in 장줄])
            D[i] = np.interp(X, np.r_[ax[0]-밖x, ax, ax[-1]+밖x], np.r_[0, ux-ax, 0])
        return D
    D = 가로(본뼈['뚜'], 장뼈['뚜'])*(1-갈[:,None]) + 가로(본뼈['유'], 장뼈['유'])*갈[:,None]
    D *= (부드(1-np.clip((목y[0]-Y)/밖y,0,1)) * 부드(1-np.clip((Y-목y[-1])/밖y,0,1)))[:,None]
    D = cv2.GaussianBlur(D.astype(np.float32), (0,0), sigmaX=배*.8, sigmaY=배*1.6)
    ux = ((X[None,:]+D+.5)*배-.5).astype(np.float32); 옆 = 부드(1-np.maximum(x0-X, X-x1)/밖x); uy = (((Y[:,None]+속[:,None]*옆[None,:])+.5)*배-.5).astype(np.float32)
    칸 = cv2.remap(큰, ux, uy, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    # 원본 상표를 닮은꼴 자리에 얹는다. 잉크 빛깔은 장면에 있던 글자에서 잰다
    M = np.array([[s*배, 0, (t[0]+.5-s*.5 - 0)*배-.5 + s*배*.5 - .0],[0, s*배, (t[1]+.5-s*.5)*배-.5 + s*배*.5]]); M[0,2] -= bx0*배; M[1,2] -= by0*배
    흐 = max(.01, 1/(s*배)*.42); g = cv2.GaussianBlur(짙기.astype(np.float32), (0,0), 흐) if s*배 < 1 else 짙기.astype(np.float32)
    글 = np.clip(cv2.warpAffine(g, M, (칸.shape[1], 칸.shape[0]), flags=cv2.INTER_AREA if s*배<1 else cv2.INTER_CUBIC), 0, 1)
    c = q['상표']; 속칸 = im[int(c[1]):int(c[3])+1, int(c[0]):int(c[2])+1].reshape(-1,3).astype(np.float64); 밝 = 속칸.mean(1); 잉크 = 속칸[밝 <= np.percentile(밝, 4)].mean(0)
    칸 = 칸*(1-글[...,None]) + 잉크*글[...,None]
    큰[by0*배:by1*배, bx0*배:bx1*배] = 칸; 큰 = np.clip(큰,0,255).astype(np.uint8)
    # 대조: 원본 병(닮은꼴로 얹은 것), 고치기 전, 고친 뒤를 같은 자리에서
    X0,Y0,X1,Y1 = int(x0-w*.16),int(y0-h*.05),int(x1+w*.16),int(y1+h*.05); K = 1000/(Y1-Y0)
    def 잘(I, 비): return cv2.warpAffine(I, np.array([[K/비,0,-X0*K],[0,K/비,-Y0*K]],float), (int((X1-X0)*K),1000), flags=cv2.INTER_CUBIC)
    본 = cv2.warpAffine(원, np.array([[s*K,0,(t[0]-X0)*K],[0,s*K,(t[1]-Y0)*K]]), (int((X1-X0)*K),1000), flags=cv2.INTER_CUBIC)
    뒤 = 잘(큰,배); 앞 = 잘(im,1); 테 = cv2.Canny(cv2.GaussianBlur(본,(0,0),1.5), 26, 60); 겹 = 뒤.copy(); 겹[테>0] = (60,60,255); 겹앞 = 앞.copy(); 겹앞[테>0] = (60,60,255)
    쓰기(f'대조-{n}', np.hstack([본, 앞, 뒤])); 쓰기(f'겹침-{n}', np.hstack([겹앞, 겹]))
    print(n, '크기', round(float(s),4), '가장 크게 옮긴 화소', round(float(np.hypot(*옮김.T).max()),1), '평균', round(float(np.hypot(*옮김.T).mean()),1))
    return 큰

def 리넨(배=2):
    # 위에서 내려다본 병이라 폭은 그대로 두고, 원본보다 6% 납작하던 유리의 키만 편다. 바닥과 상표 글자의 크기는 그대로다
    im = 읽기('ondo-linen.webp').astype(np.float32); H,W = im.shape[:2]; 큰 = cv2.resize(im, (W*배,H*배), interpolation=cv2.INTER_LANCZOS4)
    장 = np.array([585, 693.6, 701, 728.9, 787.6, 809.5, 870.7, 911]); 옮 = np.array([-10, -10, -10, -10.4, -5.9, -5.9, 0, 0.])
    Y = (np.arange(H*배)+.5)/배-.5; X = (np.arange(W*배)+.5)/배-.5
    목 = 장+옮; d = np.interp(Y, 목, -옮); d = np.where(Y < 목[0], 10*부드(1-(목[0]-Y)/130), d); wx = 부드(1-np.maximum(277-X, X-446)/80)
    uy = Y[:,None] + d[:,None]*wx[None,:]; ux = np.repeat(X[None,:], len(Y), 0)
    out = cv2.remap(큰, ((ux+.5)*배-.5).astype(np.float32), ((uy+.5)*배-.5).astype(np.float32), cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    return np.clip(out,0,255).astype(np.uint8)

def 저장(im, 이름, 폭):
    r = 폭/im.shape[1]; im = cv2.resize(im, (폭, round(im.shape[0]*r)), interpolation=cv2.INTER_AREA)
    cv2.imencode('.webp', im, [cv2.IMWRITE_WEBP_QUALITY, 92])[1].tofile(f'그림/{이름}.webp')

if __name__ == '__main__':
    저장(맞추기('bar'), 'ondo-bar-one', 1080); 저장(맞추기('karin'), 'karin-ondo-one', 1402); L = 리넨(); 저장(L, 'ondo-linen-one', 1080)
    앞 = cv2.resize(읽기('ondo-linen.webp'), (L.shape[1], L.shape[0]), interpolation=cv2.INTER_CUBIC); 쓰기('대조-linen', np.hstack([v[1000:1960, 420:1040] for v in (앞, L)]))
