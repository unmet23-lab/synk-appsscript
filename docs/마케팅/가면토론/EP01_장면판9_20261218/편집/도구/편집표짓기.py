"""가면 토론 아홉째 장면(다음 날 아침) — 편집/편집표.json과 편집/자막/줄.json을 짓는다.
컷 시각은 컷표.json 그대로, 받은 판의 쓰는 시작점은 편집/쓰는곳.json에서 고친다. 말자막 시각은 일레븐랩스 글자 시각(편집/소리/<이름>.json)에서 잡는다.
배경음악은 토론 내내 깐 신스 곡 대신 창고 곡 따뜻_118 하나를 처음부터 깐다. 사장님의 물음에서 걷어 단골의 답과 사장님 얼굴, 첫 답 화면까지는 음악 없이 두고,
한 문장만 남는 순간(P10)에 같은 곡을 다시 들인다(곡은 그 사이에도 소리만 0으로 흘러가므로 다시 들어올 때 자연스럽게 이어진다).
사용: python -X utf8 편집표짓기.py <편 폴더>
"""
import json, os, sys

편 = os.path.abspath(sys.argv[1])
표 = json.load(open(os.path.join(편, '컷표.json'), encoding='utf8'))['detail']
T = {c['cut']: round(c['t'], 3) for c in 표}
끝T = {c['cut']: round(c['t'] + c['dur'], 3) for c in 표}
총 = 끝T[표[-1]['cut']]
쓰는곳 = json.load(open(os.path.join(편, '편집', '쓰는곳.json'), encoding='utf8')) if os.path.exists(os.path.join(편, '편집', '쓰는곳.json')) else {}

컷, 소리, 자막, 자막줄 = [], [], [], []
앞검정 = {'P11': 0.2}   # H의 한 문장에서 0.2초 검은 화면 뒤 제목
for c in 표:
    n = c['cut']
    if n in 쓰는곳:
        u = 쓰는곳[n]
        컷.append({'cut': n, 't': T[n], 'dur': c['dur'], '영상': u['파일'], 'in': u.get('in', 0), '소리크기': u.get('소리', 0.8), **{k: u[k] for k in ('되붙임', '밀기', '소리앞', '좌우') if k in u}})   # 소리앞: Omni 입이 목소리보다 앞서면 그 초만큼 소리를 당긴다
    elif os.path.exists(os.path.join(편, '편집', '그래픽', f'{n}.mp4')):
        컷.append({'cut': n, 't': T[n], 'dur': c['dur'], '영상': f'편집/그래픽/{n}.mp4', 'in': 0, '소리크기': 0, **({'앞검정': 앞검정[n]} if n in 앞검정 else {})})
    else:   # 아직 영상을 못 받은 실사 컷은 시작 그림으로 자리만 채운다
        컷.append({'cut': n, 't': T[n], 'dur': c['dur'], '그림': f'영상칸/시작/{n}.jpg'})

# 화면 밖 목소리: 이름 → (컷, 크기). 시작은 컷표 「원고」의 그 컷 시각이다
원고 = {}
for c, s, g in json.load(open(os.path.join(편, '컷표.json'), encoding='utf8'))['소리']['원고']:
    원고.setdefault(c, s)
말 = {'N1': ('P1', 1.0), 'N2': ('P8', 1.0)}   # 첫 조립에서 잰 크기(-19.4 dB)를 -17.5 dB 안팎으로 맞춘 값
시작 = {k: round(T[c] + 원고[c], 3) for k, (c, _) in 말.items()}
for k, (c, g) in 말.items():
    소리.append({'이름': k, '파일': f'편집/소리/{k}.wav', 't': 시작[k], '크기': g})
# 틱: H 칸이 켜질 때(경기장그리기.mjs의 판 시각 0.6초) 한 번만. 첫 답 화면으로는 효과음 없이 하드컷으로 넘어간다(직시청 2회차가 앞 틱을 사장님 얼굴 위 「뽁」으로 들음)
소리.append({'이름': '틱 H 켬', '파일': '편집/소리/틱.wav', 't': round(T['P8'] + .6, 3), '크기': .35})
# 붐.wav는 0.6초 동안 차오르다 0.62초에 친다 — 제목이 서는 장에 친다(컷표 소리사건 0.7초 앞)
소리.append({'이름': '제목 붐', '파일': '편집/소리/붐.wav', 't': round(T['P11'] - .62, 3), '크기': .7})

조각 = {
 'N1': [('다음 날 아침입니다.', '아침입니다.')],
 'N2': [('맨 처음 질문에 H가 쓴 답입니다.', '답입니다.')],
}
카드와같은말 = set()
누구 = {}

def 줄(이름, 글, a, b, 글자='', 속=False):
    자막줄.append({'이름': 이름, '글': 글, **({'글자': 글자} if 글자 else {}), **({'속말': True} if 속 else {})})
    자막.append({'이름': 이름, 'from': round(a, 3), 'to': round(b, 3)})

for k, 조각들 in 조각.items():
    al = json.load(open(os.path.join(편, '편집', '소리', f'{k}.json'), encoding='utf8'))
    al = al.get('alignment') or al
    글자들 = ''.join(al['characters']); st = al['character_start_times_seconds']; en = al['character_end_times_seconds']
    자리 = 0; 칸 = []
    for 보일, 끝 in 조각들:   # 끝 낱말은 읽기(소리 낸 글) 쪽에서 찾는다
        i = 글자들.index(끝, 자리)
        처음 = 자리
        while 처음 < len(글자들) and 글자들[처음] in ' ,.': 처음 += 1
        칸.append([시작[k] + st[처음], 시작[k] + en[i + len(끝) - 1], 보일])
        자리 = i + len(끝)
    for j, (a, b, 보일) in enumerate(칸):
        b = min(b + .3, 칸[j + 1][0] - .03) if j + 1 < len(칸) else b + .4
        이름 = f'{k}_{j + 1}'
        if 이름 in 카드와같은말: continue
        줄(이름, 보일, a - .05, min(b, 끝T[말[k][0]] - .03), 누구.get(k, ''))

# 화면 속 배우 말(Omni 육성): 받은 판의 말 시작(쓰는곳 「말」, 없으면 컷표 원고 시각)부터
def 배우(이름, 컷이름, 글, 기본말, 길이, 끝여유=.05):
    u = 쓰는곳.get(컷이름, {}); a = T[컷이름] + u.get('말', 기본말) - u.get('in', 0) - u.get('소리앞', 0)
    줄(이름, 글, a, min(a + u.get('말길이', 길이) + .3, 끝T[컷이름] - 끝여유))
배우('L1', 'P2', '유찬 씨, 늘 드시던 걸로요?', 0.9, 1.8)
배우('L2', 'P3', '네.', 0.7, 0.4)
배우('L3', 'P5', '근데 왜 여기로 오세요?', 1.3, 1.6)
배우('L4', 'P6', '음, 제 이름 불러 주시잖아요.', 1.4, 2.0)

카페방 = 'D:/data/synk-sfx-dict/room_tone/ov_175948cd_room_tone_quiet_cafe_light_venti.wav'
방 = [{'파일': 카페방, '크기': .22, '시작': T['P1'], '끝': 끝T['P7']}]
# 곡: 아침 컷 아래에 낮게 깔고, 물음(P5)의 「근데」에서 줄여 물음 끝에 0. 답(P6) · 얼굴(P7) · 첫 답 화면(P8 · P9)은 음악 없이 두고,
# 한 문장만 남는 0.3초(P10)에 다시 들여 제목(P11)에서 한 단 올린 뒤 끝에서 사그라뜨린다
물음 = T['P5'] + 쓰는곳.get('P5', {}).get('말', 1.3) - 쓰는곳.get('P5', {}).get('in', 0)
곡선 = [[0, 0], [.5, .1], [T['P2'], .1], [T['P2'] + .3, .07], [물음 - .2, .07], [물음 + 1.6, 0], [T['P10'] + .25, 0], [T['P10'] + 1.0, .14],
       [T['P11'] - .1, .14], [T['P11'] + .4, .2], [총 - .9, .2], [총, 0]]
out = {'_설명': '가면 토론 아홉째 장면(P1~P11) 조립표. 편집표짓기.py가 짓는다 — 손으로 고치지 말고 쓰는곳.json이나 짓기 도구를 고친다.', '총': 총,
       '밖': '가면토론_아홉째장면.mp4', '컷': 컷, '자막': 자막, '소리': 소리, '방소리': 방,
       '음악': {'파일': 'C:/Users/q1212/Documents/SYNK-appsscript/docs/홍보물/BGM/따뜻_118.wav', '시작': 0.0, '곡선': 곡선, '끝페이드': 0.6}}
# 한 번에 한 줄만: 다음 자막이 뜨기 0.03초 전에 앞 자막을 내린다
차례 = sorted(range(len(자막)), key=lambda i: 자막[i]['from'])
for i, j in zip(차례, 차례[1:]):
    자막[i]['to'] = round(min(자막[i]['to'], 자막[j]['from'] - .03), 3)
os.makedirs(os.path.join(편, '편집', '자막'), exist_ok=True)
json.dump(out, open(os.path.join(편, '편집', '편집표.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
json.dump(자막줄, open(os.path.join(편, '편집', '자막', '줄.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('총', 총, '컷', len(컷), '자막', len(자막), '소리', len(소리))
