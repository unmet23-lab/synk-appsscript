# 글자굽기.py가 읽는 설정을 짓는다(2026-12-05).
#   python 설정짓기.py <phone|pc> <나갈 폴더> <passes 쉼표> [샘플=160] [배율=1.6] [줄 바꿔치기 예: 류=뉴]
#   CARD=<문장 카드.json>이면 그 카드의 줄(rows)과 소리 글자(groups의 칸)로 짓는다(학교 판, 문장카드.mjs가 만든다).
#   소리 글자는 글자 번호로 받아 같은 글자가 두 번 나와도 그 자리만 바뀐다. 굽는 차례에 ambv@시간대(소리 글자로 바꾼 겉)와
#   one:<칸 번호>(그 소리 글자만 켠 빛)를 넣는다
# 카메라는 배경 사진(GPT 이미지로 구운 1024x1536, 1536x1024)의 지평선과 소실점을 재서 맞춘 값이다.
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../../../..'))
name, out, passes = sys.argv[1], os.path.abspath(sys.argv[2]), sys.argv[3].split(',')
spp = int(sys.argv[4]) if len(sys.argv) > 4 else 160
scale = float(sys.argv[5]) if len(sys.argv) > 5 else 1.6
swap = sys.argv[6].split('=') if len(sys.argv) > 6 else None
WARM, SHEL, COOL = [1.0, 0.62, 0.30], [1.0, 0.70, 0.38], [0.46, 0.62, 1.0]
K = {'phone': (46, 95, 150), 'pc': (90, 190, 230)}[name]
TIMES = {
    'dusk': dict(top=[0.035, 0.10, 0.27], horizon=[0.11, 0.20, 0.40], ground=[0.02, 0.026, 0.04], glow=[0.95, 0.46, 0.26], strength=1.15,
                 lights=[(K[0], WARM), (K[1], SHEL), (K[2], COOL)]),
    'morning': dict(top=[0.22, 0.40, 0.78], horizon=[0.72, 0.74, 0.74], ground=[0.16, 0.16, 0.17], strength=0.95,
                    lights=[(0, WARM), (0, SHEL), (K[2] * 0.9, [0.70, 0.82, 1.0])], sun=dict(power=4.2, color=[1.0, 0.80, 0.56], **{'from': [-1.0, -0.55, 0.42]})),
    'night': dict(top=[0.010, 0.022, 0.060], horizon=[0.030, 0.055, 0.12], ground=[0.008, 0.010, 0.016], strength=1.1,
                  lights=[(K[0] * 0.9, WARM), (K[1] * 0.9, SHEL), (K[2] * 0.34, COOL)]),
    'snow': dict(top=[0.07, 0.12, 0.33], horizon=[0.20, 0.22, 0.44], ground=[0.14, 0.17, 0.32], glow=[0.36, 0.28, 0.46], strength=1.2,
                 lights=[(K[0] * 0.9, WARM), (K[1] * 0.9, SHEL), (K[2] * 0.9, COOL)]),
}
if name == 'phone':   # 사진 전체(1024x1536)를 굽는다. 화면에는 가로 215~925px 언저리가 보이고 나머지는 시점이 움직일 때의 여유다
    PW, PH = 1024, 1536
    c = dict(rows=[dict(text='다음', size=0.80, x=-0.92, width=1.36), dict(text='정류장에서', size=0.495, x=-0.92, width=2.20), dict(text='내려요', size=0.825, x=-0.92, width=2.20)],
             cam=dict(h=0.7, d=4.2, f=1195, plateH=1536, horizon=0.445, vpx=0.497),
             lights=[dict(loc=[-3.4, 0.6, 1.7], to=[0.2, 0, 0.9], size=[1.0, 1.6]), dict(loc=[3.6, 0.2, 1.9], to=[0.2, 0, 0.9], size=[1.2, 1.6]), dict(loc=[-1.5, -5.2, 4.6], to=[0.2, 0, 0.9], size=[4, 3])])
else:
    PW, PH = 1536, 1024
    c = dict(rows=[dict(text='다음 정류장에서', size=0.66, x=-2.75, width=3.75), dict(text='내려요', size=1.12, x=-2.75, width=2.75)],
             cam=dict(h=0.8, d=5.4, f=1195, plateH=1024, horizon=(0.588 * 960 + 32) / 1024, vpx=0.526),
             lights=[dict(loc=[-5.4, 0.6, 1.9], to=[-1, 0, 0.9], size=[1.2, 1.8]), dict(loc=[4.6, 0.4, 2.1], to=[-1, 0, 0.9], size=[1.4, 1.8]), dict(loc=[-2.5, -6.2, 5.2], to=[-1, 0, 0.9], size=[5, 3])])
c.update(width=round(PW * scale / 2) * 2, height=round(PH * scale / 2) * 2, plate=[PW, PH])
if os.environ.get('CARD'):
    card = json.load(open(os.environ['CARD'], encoding='utf-8'))
    c['rows'] = [dict(r) for r in card['rows'][name]]
    c['variants'] = [dict(i=x['i'], to=x['to'], cell=x['cell'], g=g) for g, grp in enumerate(card['groups']) for x in grp['cells']]
    flat = ''.join(r['text'].replace(' ', '') for r in c['rows'])
    assert flat == ''.join(card['syl']), f'카드 줄({flat})이 음절({"".join(card["syl"])})과 다르다'
if swap:
    for r in c['rows']: r['text'] = r['text'].replace(swap[0], swap[1])
c.update(font=os.path.join(ROOT, 'docs/브랜드_폰트/SUIT/SUIT-ExtraBold.otf').replace('\\', '/'), spp=spp, mat=os.environ.get('MAT', 'soft'), times=TIMES, passes=passes, mesh=int(os.environ.get('MESH', '4600')), out=out.replace('\\', '/'))
if os.environ.get('PLATES'):   # 거리 사진을 빛으로(12-05): {"dusk": 사진 경로, …}. 글자는 그 사진의 하늘과 길빛을 받고, 앞에서 비추던 큰 등은 4분의 1로 줄인다
    c['env'] = {k: os.path.abspath(v).replace('\\', '/') for k, v in json.load(open(os.environ['PLATES'], encoding='utf-8')).items()}
    # 일곱째 회차 시험(휴대폰 여섯 갈래, PC 세 갈래)에서 고른 값: 사진 빛 세기, 뒤 하늘과 뒤 길에 남길 색의 몫, 시간대마다 따로 곱할 세기
    # 여덟째 회차(12-05, 맹검 「얼굴이 넓은 청회색 면으로 뭉쳐 사진 위에 얹은 티」): 저녁에는 카메라 앞 왼쪽 위에 따뜻한 가로등 하나를 더 켜서
    # 얼굴에 빛이 기우는 방향과 따뜻한 웅덩이를 주고, 카메라 뒤 하늘을 반으로 줄여 얼굴을 덮던 청회색을 걷는다. 아침, 밤, 눈은 이 등을 끄고
    # 뒤 하늘도 그대로 둔다(밤과 눈에 켜 보니 꺼진 글자가 낮 글자처럼 떠 보였다). 등의 세기는 휴대폰 시험 여섯 갈래에서 골랐고, PC는 얼굴 밝기가 휴대폰과 같은 비율로 오르게 맞췄다
    LAMP = [1.0, 0.78, 0.56]
    c['lights'].append({'phone': dict(loc=[-2.4, -3.2, 3.6], to=[0, 0, 0.9], size=[0.5, 0.5]), 'pc': dict(loc=[-3.6, -4.2, 3.8], to=[-1, 0, 0.9], size=[0.6, 0.6])}[name])
    for k_, t_ in TIMES.items():
        t_['lights'] = list(t_['lights']) + [({'phone': 300, 'pc': 340}[name] if k_ == 'dusk' else 0, LAMP)]
    c.update(envGain={'phone': 2.2, 'pc': 3.0}[name], envBack=0.85, envBackBy={'dusk': 0.45}, envLamps=[1.0, 1.0, 0.25, 1.0], envBackChroma=0.12, envRoadBackChroma=0.2,
             envGainBy={'phone': {'morning': 0.6, 'snow': 1.1}, 'pc': {'morning': 0.6, 'night': 0.9}}[name])
c.update(json.loads(os.environ.get('EXTRA', '{}')))      # 재질 값 바꿔 보기: EXTRA='{"face": "#1C1A19"}'
for k_, g_ in (c.pop('envGainBy', None) or {}).items():   # 시간대마다 사진 빛 세기를 따로 곱한다: EXTRA='{"envGainBy": {"night": 1.4}}'
    c['times'][k_]['envGain'] = g_
for k_, L_ in (c.pop('lampsBy', None) or {}).items():     # 시간대마다 등의 세기와 색을 통째로 바꾼다(등 자리 lights와 수가 같아야 한다): EXTRA='{"lampsBy": {"dusk": [[46, [1, 0.62, 0.3]], …]}}'
    c['times'][k_]['lights'] = L_
os.makedirs(out, exist_ok=True)
json.dump(c, open(os.path.join(out, 'config.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(os.path.join(out, 'config.json').replace('\\', '/'))
