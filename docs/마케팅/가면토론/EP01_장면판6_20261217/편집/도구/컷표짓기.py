"""가면 토론 여섯째 장면(세 가면 공개) — 컷표.json을 짓는다.
컷 시각 t는 dur를 차례로 더해 매긴다. 고칠 때는 이 파일을 고치고 다시 돌린다.
사용: python -X utf8 컷표짓기.py <편 폴더>
"""
import glob, json, os, re, sys

편 = os.path.abspath(sys.argv[1])

장면 = {
    '카페오후': {'장소': 'A small, cosy neighbourhood cafe in Seoul on a quiet weekday afternoon after the lunch rush, with no customers inside: a short honey-coloured wooden counter with an espresso machine, a black chalkboard menu on the dark grey-green wall behind the counter, six small round wooden tables with empty chairs, and a large shop window along the left side of the frame looking out onto a narrow street.',
             '빛': 'Late-afternoon daylight comes low through the large shop window at the left of the frame: surfaces turned toward the window glow soft and warm, the right side of the room falls into gentle shadow, and two small warm pendant lamps above the counter are switched on.',
             '빛이름': ['Window light', 'Practical light'], '시간대': '낮', '실내': True, '기준그림': 'ref/장면_카페낮.jpg'},
    '경기장': {'장소': 'A full-screen black-and-white broadcast graphic: a pure black background with thin 1px white hairlines, a grid of eight letter tiles A to H, and one large white line.',
             '빛': 'No physical light; flat graphic screen in pure black and white.', '빛이름': ['Low key'], '시간대': '낮', '실내': True, '기준그림': '시안/M2.png'},
}

인물 = {
    '사장님': {'묘사': 'She is 34 years old - a mature adult Korean woman who owns a small cafe. Shoulder-length dark brown hair loosely tied back in a low ponytail with a few loose strands at the temples, natural light makeup, calm but tired eyes.',
            '옷': 'A plain cream linen shirt with the sleeves rolled to the forearms under a deep burgundy canvas apron.', '점': 'No moles or beauty marks on her face.',
            '기준그림': 'ref/인물_사장님.jpg', '부름': ['사장님'],
            '설정': {'믿음': '커피 맛은 값만큼 해야 한다', '버릇': '놀라면 눈썹이 먼저 올라가고, 믿기지 않으면 숨으로 짧게 웃는다', '바라는것': '누구 말이 맞았는지 알고 싶다',
                   '두려운것': '이름난 쪽 말만 믿었다가 손해 보는 것', '이편에서': '점심 장사가 끝난 오후, 노트북으로 떨어진 세 AI의 정체를 보다가 한 점 차로 진 C가 이름난 GPT였다는 데 놀라는 사람',
                   '반복장치': '엎어 둔 태블릿을 밀어 둠(M1, 다섯째 장면 M23의 그 태블릿) → 노트북을 엶(M1, 첫 장면 C6의 그 노트북) → 「GPT가… 떨어졌어?」(M9)'}},
}

소품 = {
    '노트북': {'종류': '소품', '낱말': ['laptop'], '색': 'silver', '생김새': 'A thin silver laptop with a plain lid and no logo on the wooden counter; when it is open, its screen faces her and away from the camera.', '기준그림': 'ref/장면_카페낮.jpg'},
    '태블릿': {'종류': '소품', '낱말': ['tablet'], '색': 'black', '생김새': 'A small black tablet lying face down on the honey-coloured counter, its low black stand empty beside it.', '기준그림': 'ref/장면_계산대.png'},
}
소품이름 = list(소품)


def 둠(**k):
    return {p: k.get(p, '화면밖') for p in 소품이름}


def 앵(크기, 높이, 방향, 렌즈, 기법, 까닭):
    return {'크기': 크기, '높이': 높이, '방향': 방향, '렌즈': 렌즈, '기법': 기법, '까닭': 까닭}


그래픽 = lambda 크기='넓게', 까닭='': 앵(크기, '눈높이', '정면', 50, ['고정'], 까닭)


def 검은공개(cut, 글자, dur, band, 넘어옴, 소리):
    return dict(cut=cut, 장면='경기장', band=band, dur=dur, line=f'검은 화면에 큰 {글자} — 「{글자}의 정체는」', 인물=[], 구도='그래픽 · 큰 글자 하나', 앵글=그래픽('극접', 까닭='뒤집히기 직전 한 박자 숨을 고른다'),
                감정자리=False, 카메라=f'0~{dur}s 고정', 움직임='큰 글자가 검은 판 위에 선다', 연기=[{'t': 0.05, '무엇': f'큰 {글자}가 선다'}], 넘어옴=넘어옴, 소리=소리, 소품=둠())


def 흰공개(cut, 글자, 이름, dur, band, 까닭, 넘어옴, 소리):
    return dict(cut=cut, 장면='경기장', band=band, dur=dur, line=f'흰 화면으로 뒤집히며 {글자}의 정체 「{이름}」', 인물=[], 구도='그래픽 · 흰 판 큰 이름', 앵글=그래픽('넓게', 까닭=까닭),
                감정자리=False, 카메라=f'0~{dur}s 고정', 움직임='검은 판이 흰 판으로 뒤집히고 이름 · 회사 · 덧말이 선다', 연기=[{'t': 0.0, '무엇': '흰 판으로 뒤집힌다'}],
                넘어옴=넘어옴, 소리=소리, 소품=둠())


컷 = [
    # ── 기: 오후, 노트북을 연다
    dict(cut='M1', 장면='카페오후', band='기', dur=4.2, line='점심이 지난 빈 가게 — 사장님이 엎어 둔 태블릿을 옆으로 밀어 두고 노트북을 끌어당겨 연다', 인물=['사장님'], 구도='손님 쪽에서 계산대 너머 · 사장님 허리 위 비스듬히, 계산대 위 엎어 둔 태블릿과 닫힌 노트북',
         앵글=앵('허리 위', '눈높이', '비스듬히', 35, ['고정'], '앱을 엎어 둔 그 계산대에서, 결과를 보려고 노트북을 여는 사람을 한 화면에'), 감정자리='사장님 — 궁금함', 감정부위='손 — 엎어 둔 태블릿을 옆으로 밀고 노트북 뚜껑을 연다',
         카메라='0~4.2s 고정', 연기=[{'t': 0.3, '무엇': '한 손으로 엎어 둔 태블릿을 계산대 옆으로 밀어 둔다'}, {'t': 1.3, '무엇': '닫힌 노트북을 앞으로 끌어당겨 뚜껑을 연다'}, {'t': 2.6, '무엇': '계산대에 두 팔을 짚고 몸을 숙여 화면을 본다'}],
         넘어옴='다섯째 장면 끝 「바로 공개합니다」 — 점심 장사가 끝난 오후, 엎어 둔 그 태블릿 옆에서 결과를 보려고 노트북을 연다(비고 조용해진 가게와 낮게 기운 빛)', 화면밖소리=True,
         소리='빈 가게 방 소리 · 태블릿이 나무를 미끄러지는 소리 · 노트북 뚜껑 여는 소리 · 진행 「이제 떨어진 셋이 어떤 AI였는지 밝힙니다.」', 소품=둠(노트북='계산대 위', 태블릿='계산대 위'),
         시간건너뜀=True, 시간건너뜀까닭='다섯째 장면의 점심 → 손님이 빠진 오후(빈 의자와 낮게 기운 창빛)'),
    dict(cut='M2', 장면='경기장', band='기', dur=2.8, line='큰 글자 「H B C」가 서고 「탈락」으로 흐려진다', 인물=[], 구도='그래픽 · 큰 글자 셋', 앵글=그래픽('클로즈', 까닭='누가 떨어졌는지 다시 눈에 박는다'),
         감정자리=False, 카메라='0~2.8s 고정', 움직임='H B C가 밝게 섰다가 흐려지며 「탈락」', 연기=[{'t': 0.05, '무엇': 'H B C와 진 점수가 선다'}, {'t': 1.0, '무엇': '셋이 흐려지며 「탈락」'}],
         넘어옴='사장님이 연 노트북 속 결과로', 소리='틱 · 흐려질 때 낮은 숨', 소품=둠()),
    # ── 승: H와 B
    검은공개('M3', 'H', 1.4, '승', '셋 가운데 먼저 떨어진 H부터', '틱'),
    흰공개('M4', 'H', 'Grok 4.7', 4.8, '승', 'H의 정체를 이름 · 회사 · 유료로 한 판에', '검은 H가 흰 판으로 뒤집힌다', '뒤집히는 소리 · 진행 「H는 일론 머스크가 세운 xAI의 그록이었습니다.」'),
    검은공개('M5', 'B', 1.2, '승', '다음은 둘째 판에서 떨어진 B', '틱'),
    흰공개('M6', 'B', 'Gemma 4 26B', 4.6, '승', 'B의 정체를 이름 · 회사 · 무료로 한 판에', '검은 B가 흰 판으로 뒤집힌다', '뒤집히는 소리 · 진행 「B는 구글이 무료로 공개한 AI, 젬마였습니다.」'),
    # ── 전: C — 한 점 차로 진 쪽이 GPT
    검은공개('M7', 'C', 3.4, '전', '마지막으로, 바로 앞 판에서 한 점 차로 진 C', '음악이 빠지고 정적 · 진행 「마지막은 한 점 차로 진 C입니다.」'),
    흰공개('M8', 'C', 'GPT 6.3 Astra', 4.8, '전', '한 점 차로 진 쪽이 이름난 GPT였다는 반전을 한 판에', '검은 C가 흰 판으로 뒤집힌다', '앞 컷 끝 0.7초에 낮은 붐 · 진행 「C는 챗GPT를 만든 오픈AI의 최상위 모델이었습니다.」'),
    dict(cut='M9', 장면='카페오후', band='전', dur=4.3, line='사장님 얼굴 — 노트북을 읽다 눈썹이 올라가고 「GPT가… 떨어졌어?」, 숨으로 짧게 웃는다', 인물=['사장님'], 구도='사장님 얼굴 가까이 · 비스듬히, 화면 아래 가장자리에 노트북 뚜껑 뒷면',
         앵글=앵('클로즈', '눈높이', '비스듬히', 50, ['고정', '얕은 심도'], '웃음이 나는 자리 — 이름난 GPT가 한 점 차로 떨어졌다는 걸 읽은 얼굴 하나로'), 감정자리='사장님 — 믿기지 않는 놀람', 감정부위='눈 — 화면을 읽다 눈썹이 올라가고 눈이 커진다',
         카메라='0~4.3s 고정', 연기=[{'t': 0.0, '무엇': '노트북 화면을 읽는다'}, {'t': 0.35, '무엇': '눈썹이 올라가며 눈이 커진다'}, {'t': 1.0, '무엇': '「GPT가」를 작게 말하고 한 박자 멈춘다'}, {'t': 3.1, '무엇': '「떨어졌어?」'}, {'t': 3.9, '무엇': '믿기지 않아 입꼬리가 올라간다'}],
         넘어옴='C의 정체가 뜬 그 노트북을 읽는 사장님', 소리='방 소리 · 사장님 「GPT가… 떨어졌어?」(Omni 직접 발성)', 소품=둠(), 직접발성=True, 연기세기='작게'),
    # ── 결: 다섯이 떨어지고 셋이 남았다
    dict(cut='M10', 장면='경기장', band='결', dur=4.8, line='경기장 — 떨어진 다섯 칸에 이름과 유료 · 무료가 서고, 남은 E D A 칸이 켜진다', 인물=[], 구도='그래픽 · 경기장 정면 여덟 칸', 앵글=그래픽('넓게', 까닭='지금까지 벗긴 가면 다섯과 남은 셋을 한 화면에'),
         감정자리=False, 카메라='0~4.8s 고정', 움직임='G F H B C 칸에 이름과 유료 · 무료가 서고, E D A 칸이 희게 켜진다', 연기=[{'t': 0.05, '무엇': '떨어진 다섯 칸에 이름이 선다'}, {'t': 2.8, '무엇': 'E D A 칸이 켜진다'}],
         넘어옴='놀란 사장님의 노트북 화면 전체로', 소리='틱 · 진행 「떨어진 다섯 중 둘은 유료 AI였습니다.」 · 2.8초 E D A 칸이 켜지는 틱', 소품=둠()),
    dict(cut='M11', 장면='경기장', band='결', dur=4.9, line='큰 글자 「E D A」 — 결승, 셋 가운데 하나는 무료', 인물=[], 구도='그래픽 · 큰 글자 셋', 앵글=그래픽('극접', 까닭='남은 셋을 결승 쪽으로 세운다'),
         감정자리=False, 카메라='0~4.9s 고정', 움직임='E D A가 크게 서고 아래 「결승」', 연기=[{'t': 0.05, '무엇': 'E D A가 선다'}],
         넘어옴='켜진 세 칸을 크게', 소리='앞 컷 끝 0.7초에 낮은 붐 · 진행 「남은 E, D, A 가운데 하나는 무료 AI입니다.」 · 음악이 올라온다', 소품=둠()),
]

t = 0.0
for c in 컷:
    c.update({'실내': 장면[c['장면']]['실내'], '실외': not 장면[c['장면']]['실내'], 'in': 0.0, 'out': c['dur'], 't': round(t, 2)})
    c['시작그림'] = f"시안/{c['cut']}.png" if c['장면'] == '경기장' else f"정지/{c['cut']}.png"
    t += c['dur']
끝 = round(t, 2)

표 = {
    '틀': 2,
    '편': {'이름': '가면 토론 EP01 장면판 여섯째 장면 — 세 가면 공개', '비율': '16:9', '길이': 끝, '분야': '기타 — SYNK 브리핑 유튜브 롱폼의 여섯째 장면(6분부터 이어짐)'},
    '컨셉': '코믹',
    '이기는것': '놀람 — 한 점 차로 진 C가 이름난 GPT였다는 반전과 사장님의 「GPT가… 떨어졌어?」, 그리고 남은 셋 가운데 하나는 무료 AI라는 다음 약속',
    '한문장': '맞장에서 떨어진 H, B, C의 가면을 차례로 벗기고, 한 점 차로 진 C가 GPT였다는 데 사장님이 놀란다',
    '가까운사례': 'S85 — 그대로: 둘째 장면의 정체 공개(검은 큰 글자 → 흰 판 뒤집힘 → 사장님 반응 한 컷). 다르게: 셋을 차례로 벗기며 뒤로 갈수록 숨을 길게 끌고(검은 판 1.4 → 1.2 → 3.4초), 끝은 남은 셋을 세워 결승으로 넘긴다',
    '엔진': {'그림': 'Seedream 5.5', '영상': 'Flow Omni 1.2 Flash 720p 16:9'},
    '색감': '시네마',
    '세트': 'The picture holds to dark grey-green, warm honey-coloured wood, charcoal grey, cream and deep burgundy.',
    '렌즈': [35, 50],
    '최상급': [{'제목': 'The Masked Singer Korea 복면가왕 정체 공개', '브랜드': 'MBC', '해': 2015, '주소': 'https://www.youtube.com/@MBCentertainment', '까닭': '가면을 벗기기 직전 한 박자 숨을 고르고, 공개 뒤 바로 지켜보던 사람의 반응 얼굴로 받는 짜임'},
             {'제목': 'AI Realist vs 20 AI Optimists | Surrounded', '브랜드': 'Jubilee', '해': 2026, '주소': 'https://www.youtube.com/watch?v=020ZvO0FbMM', '까닭': '판 위의 결과를 크게 세우고 다음 판을 약속하며 넘기는 짜임'}],
    '장면': 장면, '인물': 인물, '소품': 소품,
    '글자': [{'글': '정체 · 이름 · 회사 · 유료 최상위 AI · 무료 오픈소스 AI · 결승', '종류': '정보 카드', '어디': 'M2~M8 · M10 · M11 경기장 화면', '만드는법': 'EP01 경기장 흑백 방송 화면(공개 판은 둘째 장면과 같은 검은 큰 글자와 흰 판)을 찍어 그대로 쓴다. 실사 위에는 두지 않는다', '시안': ['시안/M4.png', '시안/M10.png']}],
    '소리': {'목소리': '사장님 대사는 Omni가 영상과 함께 낸 목소리 그대로. 진행은 화면에 나오지 않는 목소리로 EP01과 같은 일레븐랩스 eleven_v4. 정체(이름 · 회사 · 유료와 무료)는 EP01_장면판_결과.json 참가자 표에서 그대로 가져온다',
           '첫말초': 0.6, '초반을끄는것': '0.3초 엎어 둔 태블릿이 나무를 미끄러지는 소리, 1.3초 노트북 뚜껑 여는 소리, 0.6초부터 「이제 떨어진 셋이 어떤 AI였는지 밝힙니다.」',
           '음악': '앞 장면들과 같은 창고 곡 PULSE_NOCTIN_미드나잇신스를 새 판마다 처음부터 낮게 깐다. C의 검은 판(M7)에서 끊어 정적으로 두었다가 사장님 반응(M9) 뒤 M10에서 다시 올린다',
           '열쇠소리': '태블릿 미끄러짐 · 노트북 뚜껑(M1, Omni가 낸 소리) · 큰 글자 틱(M2 · M3 · M5 · M7) · 흰 판 뒤집힘(M4 · M6) · 정체 붐(M8 앞 0.7초) · 결승 붐(M11 앞 0.7초)',
           '원고': [['M1', 0.6, '이제 떨어진 셋이 어떤 AI였는지 밝힙니다.'], ['M4', 0.4, 'H는 일론 머스크가 세운 xAI의 그록이었습니다.'], ['M6', 0.4, 'B는 구글이 무료로 공개한 AI, 젬마였습니다.'],
                  ['M7', 0.1, '마지막은 한 점 차로 진 C입니다.'], ['M8', 0.4, 'C는 챗GPT를 만든 오픈AI의 최상위 모델이었습니다.'], ['M9', 1.0, 'GPT가… 떨어졌어?'],
                  ['M10', 0.3, '떨어진 다섯 중 둘은 유료 AI였습니다.'], ['M11', 0.25, '남은 E, D, A 가운데 하나는 무료 AI입니다.']]},
    '감정흐름': {'기': {'감정': '누구였을까 하는 궁금함', '갈래': '희', '세기': 2}, '승': {'감정': '그록과 젬마, 하나씩 벗겨지는 재미', '갈래': '희', '세기': 3},
              '전': {'감정': '한 점 차로 진 C가 GPT였다는 반전, 사장님의 「떨어졌어?」', '갈래': '락', '세기': 5}, '결': {'감정': '남은 셋 가운데 하나가 무료라는 궁금함으로 결승을 기다림', '갈래': '희', '세기': 4}},
    'end': 끝,
    'seq': [[c['cut'], f"{c['t']:.1f}", c['band'], c['line']] for c in 컷],
    'detail': 컷,
    '끝': {'컷': 'M11', '가장센그림': 'M8 · M9 — GPT 6.3 Astra로 뒤집히는 흰 판, 「GPT가… 떨어졌어?」', '제품보임': True, '로고멈춤초': 2.5,
          '소리한방': 'M8 GPT로 뒤집히기 0.7초 앞의 낮은 붐', '메모': '12분 본편의 가운데 장면이라 로고로 끝나지 않는다. 남은 E D A를 크게 세워 일곱째 장면(결승)으로 넘긴다'},
    '사건': [{'이름': '세 가면 공개', '넓게': 'M2', '감정': 'M7', '행동': 'M8', '결과': 'M9', '목적': '맞장에서 떨어진 셋이 누구였는지 알려 주고, 한 점 차로 진 쪽이 이름난 GPT였다는 반전으로 웃긴다',
            '감정설계': '노트북을 여는 사장님(M1)으로 궁금함을 세우고, H(M4) · B(M6)를 가볍게 벗긴 뒤 C 앞에서 음악을 끊어 숨을 길게 끌고(M7), GPT로 뒤집힌 판(M8)을 사장님의 「떨어졌어?」(M9)로 받는다. 끝은 남은 셋 가운데 하나가 무료라는 말(M11)로 결승을 약속한다'}],
}
T = {c['cut']: c['t'] for c in 컷}
표['소리사건'] = [{'이름': '정체 붐 C', 't': round(T['M8'] - 0.7, 2), '반응': 'M8'}, {'이름': '결승 붐', 't': round(T['M11'] - 0.7, 2), '반응': 'M11'}]
# 원고시험: 검수/원고시험_<N>차.json(판정) · 원고시험_<N>차_줄.json(그 회차에 보낸 줄)을 회차 차례로 읽어, 같은 글은 뒤 회차 판정을 쓴다
답 = {}
회차 = sorted(int(m.group(1)) for f in glob.glob(os.path.join(편, '검수', '원고시험_*차.json')) if (m := re.search(r'원고시험_(\d+)차\.json$', f)))
for n in 회차:
    try:
        판 = json.load(open(os.path.join(편, '검수', f'원고시험_{n}차.json'), encoding='utf8')); 줄 = json.load(open(os.path.join(편, '검수', f'원고시험_{n}차_줄.json'), encoding='utf8'))
    except (json.JSONDecodeError, FileNotFoundError):
        continue
    for i, g in enumerate(줄):
        if all(isinstance(판.get(m), list) and i < len(판[m]) for m in ('빠름', '추론', '대형')): 답[g] = [판[m][i] for m in ('빠름', '추론', '대형')]
표['소리']['원고시험'] = {'누가': '허깅페이스 gemma-4-26B · DeepSeek-V4.1-Flash · gpt-oss-120b(화면 없이 글만, 앞뒤 사정 없이)', '날짜': '2026-12-17', '회차': len(회차),
    '줄': [{'글': g, '판정들': [x['판정'] for x in 답[g]], '뜻': 답[g][2]['뜻']} for _, _, g in 표['소리']['원고'] if g in 답]}
json.dump(표, open(os.path.join(편, '컷표.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('컷', len(컷), '길이', 끝)
