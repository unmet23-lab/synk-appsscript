# 구운 그림의 윤곽과 화면이 쓰는 식의 윤곽을 세로줄마다 맞춰 본다: python check_outline.py <구운 폴더> <식.json>
import sys, os, json
import numpy as np, cv2
src = json.load(open(sys.argv[2], encoding='utf-8')); F = src['frame']; tall = F['top'] - F['bottom']; bad = 0
for name, cols in sorted(src['sheets'].items()):
    f = os.path.join(sys.argv[1], f'b-{name}.png')
    if not os.path.exists(f): bad += 1; print('흠  ', name, '구운 그림이 없다'); continue
    a = cv2.imdecode(np.fromfile(f, np.uint8), cv2.IMREAD_UNCHANGED)[..., 3].astype(float) / 65535; H, W = a.shape; off = []
    for i, c in enumerate(cols):
        if c is None: continue
        s = a[:, int((i + .5) / len(cols) * W)]; on = np.nonzero(s > .5)[0]
        if len(on) < 6: continue
        t, b = on[0], on[-1]                                             # 반쯤 덮인 점까지 셈해 한 점보다 곱게 잰다
        top = t + 1 - s[t - 1] - s[t] if t else 0; low = b + s[b] + (s[b + 1] if b + 1 < H else 0)
        off.append((F['top'] - top / H * tall - c[0], F['top'] - low / H * tall - c[1]))
    o = np.abs(np.array(off)); worst = o.max(); bad += worst > .04      # 맨 끝 세로줄은 윤곽이 거의 서 있어 조금 크게 나온다
    print(f"{'좋음' if worst <= .04 else '흠  '} {name:12s} 위 평균 {o[:, 0].mean():.4f} 최대 {o[:, 0].max():.4f}   아래 평균 {o[:, 1].mean():.4f} 최대 {o[:, 1].max():.4f}  (단위)")
print('윤곽: 흠', bad)
