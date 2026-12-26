# 흑백의 밤의 효과음 한 장(level/assets/sfx.mp3)과 자리표(sfx.json)를 짓는다.
# 엔진, 바퀴, 물, 바람, 가로등은 펠트 옷의 것(assets/sfx.mp3)을 나눠 쓰고, 젤리는 SYNK LEVEL의 손맛 소리(foley.wav)에서, 차단기와 라디오는 새로 받은 원본에서 온다.
#   python experiences/synk-rally/level/build/foley.py <foley.wav가 있는 폴더> <foley.mjs가 받은 셋째 묶음 폴더>
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); FELT, OUT = os.path.join(HERE, '../../assets'), os.path.join(HERE, '../assets'); sys.path.insert(0, os.path.join(HERE, '../../build'))
from clip import R, Sheet, cut, once, pcm
import numpy as np

FROM, RAW = sys.argv[1:3]
SHARE = ['engine', 'rev', 'road', 'spray', 'wind', 'whoosh', 'bump', 'gale', 'drift', 'night', 'fall', 'lamp0', 'lamp1', 'lamp2', 'flame', 'note', 'pat', 'planks']
HAND = {'blop': .16, 'squish': .15, 'lift': .14, 'land': .17, 'key': .13}          # 이름: 크기(RMS)
# 이름: (파일, 크기, 저음 자르기Hz, 길이 초, 높이를 옮기는 배수, 뜻)
NEW = {
    'trickle': ('trickleb-3', .14, 120, 1.6, 1, '고인 물을 살살 가른다'),
    'arm': ('arm-0', .18, 80, .8, 1, '나무 차단기가 받침에 내려앉는다'),
    'tuner': ('tuner-2', .13, 120, .4, 1, '옛 라디오를 켠다'),
    'jelly': ('jellyb-3', .18, 100, .6, 4, '말랑한 젤리가 눌렸다 튀어 나간다'),
}

S = Sheet(); a, m = pcm(os.path.join(FELT, 'sfx.mp3')), json.load(open(os.path.join(FELT, 'sfx.json'), encoding='utf8'))
for k in SHARE: q = m[k]; S.put(k, a[int(q['t'] * R):int((q['t'] + q['d']) * R)], bool(q.get('loop')))
b, m = pcm(os.path.join(FROM, 'foley.wav')), json.load(open(os.path.join(FROM, 'foley.json'), encoding='utf8'))
for k, rms in HAND.items(): s, d = m[k]; x = b[int(s * R):int((s + d) * R)].copy(); e = int(min(.012, d * .2) * R); x[-e:] *= np.linspace(1, 0, e); S.put(k, x * rms / np.sqrt((x ** 2)[np.abs(x) > np.abs(x).max() * .05].mean()))
for k, (f, rms, low, sec, rate, _) in NEW.items(): S.put(k, once(cut(pcm(os.path.join(RAW, f + '.mp3')), low, 0, rate), sec, rms))
S.save(OUT)
