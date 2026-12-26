# 고른 소리를 다듬어 한 장(assets/sfx.mp3)과 자리표(sfx.json)로 잇는다. 이어 도는 소리는 끝과 처음을 겹쳐 이음매를 지운다.
#   python experiences/synk-rally/build/foley.py <첫 묶음 폴더> <둘째 묶음 폴더> <셋째 묶음 폴더> <넷째 묶음 폴더>      (폴더에는 foley.mjs가 받은 mp3가 있다)
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from clip import R, Sheet, around, cut, even, layer, once, pcm
import numpy as np

A, B, D, E = sys.argv[1:5]
# 이름: (묶음, 파일, 이어 도는가, 크기(RMS), 저음 자르기Hz, 길이 초, 뜻[, 높이를 옮기는 배수, 윗소리 자르기Hz])
PICK = {
    'engine': (A, 'engine-2', 1, .14, 60, 4.2, '낮게 가르랑거리는 엔진. 화면에서 빠르게 돌려 중음으로 올린다'),
    'rev': (B, 'skid-1', 0, .16, 90, 2.2, '한 번 힘차게 올라가는 엔진. 튀어 나갈 때'),
    'road': (A, 'night-1', 1, .11, 120, 5.0, '젖은 길을 구르는 바퀴'),
    'spray': (B, 'splash-3', 1, .13, 300, 2.0, '미끄러질 때 튀는 물'),
    'wind': (B, 'whoosh-3', 0, .15, 110, 2.4, '옆을 스치는 바람'),
    'whoosh': (B, 'whoosh-0', 0, .15, 100, 2.2, '포근한 바람. 터널을 나올 때'),
    'bump': (A, 'cat-2', 0, .20, 70, .8, '연석과 덤불에 폭신하게 부딪힘'),
    'lamp0': (A, 'lamp-1', 0, .15, 150, .35, '등이 켜지는 스위치'),
    'lamp1': (A, 'lamp-3', 0, .15, 150, .35, '등이 켜지는 스위치'),
    'lamp2': (A, 'lamp-2', 0, .15, 150, .35, '등이 켜지는 스위치'),
    'cloth': (B, 'cloth-3', 0, .16, 90, .8, '현수막이 풀려 걸리는 소리'),
    'pat': (A, 'cloth-0', 0, .15, 90, .5, '포근한 톡. 노야가 앉을 때'),
    'note': (A, 'piano-2', 0, .13, 120, 2.0, '도 하나(C4). 불이 켜지는 물결의 음. 윗소리를 깎아 해머에 펠트를 덧댄 피아노처럼 부드럽다', 1, 2600),
    'cat': (A, 'cat-3', 0, .12, 150, 1.4, '차분한 야옹'),
    'tram': (A, 'tram-3', 0, .15, 80, 4.0, '전차가 지나간다'),
    'bell': (A, 'crossing-3', 0, .10, 250, 2.6, '건널목 종'),
    'knock': (D, 'knock-0', 0, .20, 120, .45, '친구의 차와 폭신한 옆구리가 톡 맞닿는다', 2.6),
    'planks': (D, 'planks-2', 0, .18, 80, 1.0, '건널목의 나무판을 덜컹 밟는다'),
    'surge': (D, 'surge-0', 0, .18, 80, 1.5, '알아듣고 툭 튀어 나간다', 1.1),
    'spring': (A, 'skid-0', 0, .17, 110, .9, '태엽 장난감이 뿅 튀어 오른다. 커브를 감아 돌고 내닫을 때'),
    'flame': (D, 'glowup-0', 0, .16, 110, 1.0, '등불에 불꽃이 차오른다', 2.2),
    'night': (E, 'riverwind-1', 1, .08, 160, 5.0, '차 둘레를 감도는 낮은 밤바람. 풀벌레는 낮추면 톱니 도는 소리로, 높은 바람은 잡음으로 들려 뺐다', .8, 1800),
    'gale': (D, 'riverwind-2', 1, .12, 260, 4.0, '강 위의 바람'),
}

S = Sheet()
for name, (d, f, lp, rms, low, sec, _, *more) in PICK.items():
    rate, top = more + [1, 0][len(more):]; x = cut(pcm(os.path.join(d, f + '.mp3')), low, top, rate)
    if lp: x = around(x, int(sec * R)); x = x * rms / np.sqrt((x ** 2).mean())
    else: x = once(x, sec, rms)
    S.put(name, x, bool(lp))
# 젖은 길을 옆으로 비비는 바퀴: 종이 위에서 쓸리는 고무와 멀리서 떨어지는 물을 낮춰 겹친다
drift = layer([(even(cut(pcm(os.path.join(D, 'rub-1.mp3')), 160, 1700, .38), .7), 1), (even(cut(pcm(os.path.join(D, 'fountain-0.mp3')), 300, 2500, .4), .3), .8)], 3.4)
drift = around(drift, int(2.6 * R)); S.put('drift', drift * .13 / np.sqrt((drift ** 2).mean()), True)
# 다리에서 강으로 쏟아지는 분수: 가까운 물줄기에 멀리 퍼지는 물보라를 깐다
fall = layer([(even(cut(pcm(os.path.join(E, 'brook-1.mp3')), 130, 6000, .62), .3), 1), (even(cut(pcm(os.path.join(D, 'fountain-0.mp3')), 250, 3000, .45), .3), .45)], 5.8)
fall = around(fall, int(5.0 * R)); S.put('fall', fall * .11 / np.sqrt((fall ** 2).mean()), True)
S.save(os.path.join(HERE, '../assets'))
