# 최종본 검사 — 다 만든 영상 한 편에서 컷 전수 검수가 되풀이해 잡던 것을 기계로 잰다(2026-11-13, 유호님 「실수한것들이나 검수에서 지적받은부분들 다음에 참고해서
# 더 효율적으로 제작할수있게 어느정도 반영되고있어 ?」 → 「응, 고쳐」).
#
# 왜 있나: 「사람이 굳음」(점검표 26) · 「같은 판을 배율만 바꿔 이어 붙임 · 같은 장면 두 번」(50) · 「끝 3초가 약함」(2) · 「낮은 화소를 크게」(48)가 B38 v10 →
#   B39 v10 → B39 v16 → 메일비서 v12까지 편마다 마지막 컷 전수 검수에서야 잡혔다. 그 검사들(사람움직임.py · 컷연속성검사의 「같은판」)은 받은 판이나 컷표(틀 2)를
#   보는데, SNS 두 브랜드 편은 옛 컷표이거나 컷표가 없고 편집에서 판을 잘라 키운 것은 컷표에 안 나온다. 그래서 최종 영상 하나만 보고 잰다 —
#   올리기 전 검사 ⑳이 부르고(재연 · 진행자 편), 혼자 불러도 된다.
#
#   python -I -X utf8 tools/최종본검사.py <최종.mp4> [--json] [--항목 굳음,같은판,되풀이,끝,화소,조용,멈춤,첫머리,말넘김[,흐름][,말]] [--컷초 3.9,5.87,…] [--받아쓰기 <낱말 JSON>]
#   원본 전환 1~2장, 컷 앞뒤 말 시각과 말보다 짧은 컷은 기본에서 확인한다. --자막 <SRT> 또는
#   --컷표의 소리.줄파일(SRT)·컷에 배정된 말자막으로 읽을 시간을 재고, 소리사건.t에서 실제 믹스의 20ms 크기를 본다.
#   「흐름」은 기본 항목이 아니다. 영상 마감 관문(tools/영상관문판.py)이 붙여 부른다. 맞춘 자료가 애니 공모전 한 편뿐이라 SNS 올리기 전 검사에는 아직 넣지 않았다.
#   「말」도 기본 항목이 아니다(알림만 낸다). 최종 확인 묶음이 「--항목 기본,말」로 부르고, 만드는 세션은 렌더 뒤 「--항목 말」로 표를 본다(제작 절차 「순서」 2).
#
# 잰 것(결과 「걸림」의 항목 이름 — 올리기 전 검사가 이 이름으로 등급을 매긴다):
#   굳음      컷마다 사람움직임.py(카메라를 걷어 낸 사람 자리 움직임, 480×270 장당 px)의 「사람」 값 — 0.12 아래(점검표 26 문턱)이고 사람 자리를
#             얼굴 · 실루엣으로 잡은 컷. 0.8초 아래 컷은 재지 않는다. 얼굴 극접사(「가까움」)는 값이 미덥지 않아 알림으로만
#   구간굳음  3초 넘는 컷 안에서 1.5초 창(0.5초씩)이 잇달아 0.12 아래인 자리 — 컷 전체 값은 넘어도 뒤 절반이 멎은 꼴(B39 v10 54.4~57.0)
#   첫머리굳음 컷 첫 0.25초가 굳은 채로 시작한다(11-18 서울로 1:48 C14s 「이 장면 시작할떄 0.1초정도 굳어있는 상태에서 시작」 · 11-14 1:08과 같은 짜임,
#             점검표 26). 생성 영상(Omni · Seedance)은 0~1초를 느리게 출발하는데 편집이 원본 0.3초 언저리부터 쓰고, ease로 미는 창(첫 속도 0)이 겹친다.
#             굳음 · 구간굳음은 컷 전체나 컷 안 1.5초 멈춤만 재서 이 짜임을 못 잡았다. 끝 코드를 바꾸지 않는 걸림이다(SOFT).
#             어떻게: 긴 변 192 회색 장(컷 찾기 · 화면멈춤과 같은 장 — 더 풀지 않는다)의 이웃 장 차이에서 두 장 안의 큰 값을 장 움직임으로 보고,
#             컷 경계 다음 6장의 평균이 그 컷 가운데(길이 30~70%) 평균의 0.3배 아래이고 컷이 1초 넘으면 걸린다. 경계는 찾은 경계에 --컷초를 더한다.
#             걸릴 만한 컷만 카메라 옮김(위상 상관)을 재서, 카메라가 서 있다가 출발하는 컷(서울로 Q02 난간 접사)은 「알림」에만 적는다.
#             영상 맨 앞 덩이(0초)와 검은 화면에서 밝아지는 첫머리(결이 없는 장)는 재지 않는다.
#             맞춘 자료(서울로 라t · 라w 54컷): 라t C14s 0.27 · Q05b 0.18 · R06k 0.17 · Q09j 0.24가 걸리고 라w는 0곳. 맡긴 판정 그대로(장 차이 평균 ·
#             절반)면 라w에서 15곳이 걸려 문턱을 0.3으로 내렸다(지나갈 컷 가운데 가장 낮은 것이 라w Q09j 0.34 · R14 0.36). 헛걸림 수와 다른 편 실측은 tests/최종본검사.test.js 머리에 있다.
#   같은판    이웃한 두 컷의 경계 장이 한 그림의 배율 · 자리만 바꾼 것(닮음 변환이 화면 넓게 맞음 · 배율 6% 넘게 다르거나 25px 넘게 옮김) — 같은 판을 잘라 붙임
#   같은구도  이웃한 두 컷이 배율 · 자리까지 같은 그림(점프 컷)
#   되풀이    이웃하지 않은 두 컷의 가운데 장이 같은 그림(배율이 달라도) — 「똑같은 장면이 반복」(11-12 서울로) · 같은 판 두 번(B39 21.4초 = 54.4초)
#   끝소리    끝에서 2초 넘게 0.25초 칸마다 몸통 소리 가운데보다 10dB 넘게 작다 — 끝에 소리 한 방 없이 방 소리만 남는다(점검표 2 · B39 v10 −43dB)
#   끝화소    끝 3초에 걸린 컷의 가는 결 비(가는 결 / 중간 결 에너지)가 0.125 아래 — 720p 판을 화면에서 또 잘라 키운 흐린 끝(점검표 48 · 2,
#             B39 v10 57~58.5초 0.107). 끝 밖의 컷은 값만 「알림」에 적는다(어두운 판 · 얕은 심도와 아직 가르지 못한다)
#   조용구간  가운데(앞 0.5초 · 끝 3초 뺌) 1초 창 소리가 이 편의 큰 소리(몸통 0.25초 칸의 위 10%)보다 10dB 넘게 작은 채 10초 넘게 이어진다 —
#             말 · 사건 소리 없이 작은 소리만 깔린 긴 구간(최종 확인 갈래 「소리」, 흠 장부 설계 3단계 · 11-15). 끝 코드를 바꾸지 않는 걸림이다(SOFT).
#             맞춘 자료(두 브랜드 최종본 45개 · 만족 사례 영상 6개 실측, 걸림 1/51): 걸리는 것 synkbrief 무료체험 28.0~40.75초 12.75초(큰 소리 −11.4dB ·
#             평균 −25.5dB), 지나가는 것 가운데 가장 긴 자리 영상통화연인 8.0초(최종 확인 통과 · 만족 사례 S52) · 없는판결 7.5초 · 질문다섯개 6.5초 · 나머지 5초 아래.
#             10dB를 8 · 12dB로 바꿔도 무료체험만 걸린다(13.25초 · 10.5초).
#             짧고 깊은 빈 소리(필라테스예약 14.0~16.25초 −37~−38dB)는 재지 않는다 — 통과한 영상통화연인 14.5~17.75초가 더 깊고 길어(−37~−40dB) 가를 문턱이 없다
#   화면멈춤  화면 전체가 2초 넘게 그대로다 — 긴 변 192 · 24fps 회색 장에서 이웃 장의 평균 차이가 0.08 아래인 장이 잇달아 2초를 넘는다. 끝에서 0.6초 안에
#             끝나는 멈춤은 끝 화면이라 뺀다(정지구간.js와 같은 값). 말은 이어져도 화면이 서 있는 흠이다(최종 확인 갈래 「멈춘화면」 · 점검표 20, 흠 장부 · 11-16).
#             끝 코드를 바꾸지 않는 걸림이다(SOFT). 올리기 전 검사 ②(tools/정지구간.js)는 0.5초 칸 평균이라 칸 경계에 걸친 멈춤과, ffmpeg tblend가 낸
#             한 장짜리 튐(한도인수인계 7.07초 3.86 — 실제 장은 같다)에 끊긴 멈춤을 짧게 잰다(한도인수인계 5.30~7.40초 2.10초를 1.5초로 재 통과).
#             맞춘 자료(두 브랜드 최종본 38개 · 만족 사례 영상 12개, 걸림 1/50): 걸리는 것 yuhobuilds 한도인수인계 5.29~7.42초 2.13초. 최종 확인을 거친 편과
#             만족 사례는 가장 긴 멈춤이 1.21초다(LAB 관용구 퀴즈 #4 · #5, 지적147 0.08초). 문턱 0.05~0.12 · 길이 1.75~2초 어디서도 이 둘의 판정은 같다.
#             최종 확인 전에 나간 옛 편 가운데 셋째줄그대로(0.08에서 1.80초, 0.1에서 2.33초)와 옛사진복원(1.87초)만 문턱 따라 갈린다.
#             그림 한 장을 천천히 당기는 「거의 그대로」(윈도우깨짐다시 22.1~25.7초)는 장마다 0.9~2.0씩 바뀌어 재지 못한다 — 카메라를 걷어 낸 차이로도
#             통과한 편(지적147 2.12초)과 갈리지 않았다
#   말(알림만 · 11-16 흠 장부 「소리」) 말 시각으로 말 없는 자리 표와 마지막 말 뒤 꼬리를 낸다. 걸림은 내지 않는다.
#             어떻게: silero VAD v6(faster-whisper에 든 모델 · onnxruntime)이 32ms 칸마다 말 확률을 낸다. 0.5 위면 말로 들어가고 0.35 아래면 나오며,
#             0.3초보다 짧은 쉼은 잇는다. 알림 「말」에 말 크기(말 구간 전력 평균) · 말 없는 자리(1초 넘음 — 시작 · 끝 · 길이 · 그 자리 dB · 말보다 몇 dB
#             작은가) · 첫 말 · 마지막 말 뒤 꼬리를 적는다. VAD를 못 쓰면(패키지 없음 · 실패 · SYNK_말시각=끔) 알림에 까닭 한 줄만 적는다(못잼에 넣지 않아 끝 코드는 그대로).
#             왜 VAD인가: 정답이 있는 yuhobuilds 네 편(Remotion에 놓은 목소리 줄 자리)에서 재현 0.955~0.987 · 정밀 0.967~0.992이고, 1초 넘는 말 없는 자리를
#             모두 찾으며 경계는 0.12초 안이다. 받아쓰기(large-v3-turbo) 낱말 시각은 빈 자리 끝을 0.5초쯤 이르게 잡고(정밀 0.89~0.96), 한 편에 불러오기
#             18초 + 8~25초가 들며, 음악만 있는 편에서는 지어내기 고리로 몇 분씩 돈다(base도 269초). VAD는 불러오기 4초 · 돌리기 0.3초다.
#             한계: 이 사이로 하는 작은 말은 놓친다(필라테스예약 「되돌려 놔」 24.1~25.7초 −30dB, 말 확률 0.001 — 받아쓰기는 받았다).
#             걸림이 없는 까닭(맞춘 자료 두 브랜드 최종본 38개 · 만족 사례 12개): 최종 확인이 짚은 말 없는 자리(윈도우깨짐다시 2.98초 · 반짝73 1.82초 ·
#             없는판결 6.46초)보다 통과한 편의 자리가 길거나 깊다(지적147 3.11초 · 영상통화연인 4.23초에 말보다 14.8dB 작음 · 메일비서 8.16초). 짧고 깊은
#             빈 소리(필라테스예약 13.95~16.42초 13.2dB)도 영상통화연인이 더 길고 깊다. 마지막 말 뒤 꼬리는 게시 편 목소리되풀이(4.51초 · 14.9dB)가 걸린 두 편
#             (없는판결 4.34초 16.2dB · 원생명단 6.8초 12.4dB) 사이에 든다. 그 자리의 화면 변화(이웃 장 차이)를 더해도 갈리지 않았다(흠 장부 설계
#             「소리 흠을 말 시각으로 재며 본 것」). 그래서 숫자는 최종 확인 독립 검수자와 만드는 세션의 눈에 맡긴다.
#   말넘김    점검표 10. 말이 시작된 뒤 컷이 바뀌고 같은 줄이 문턱보다 더 이어진 경계를 「확인」으로 짚는다. 자동 경계와 컷표 경계는 첫머리와 같이 합친다.
#             받아쓰기 줄의 첫 낱말 시작부터 마지막 낱말 끝까지를 우선 쓴다. --받아쓰기, 영상 옆 .words.json, final-asr.json 순으로 찾는다.
#             여러 편을 담은 JSON은 파일명과 stem이 맞는 편부터 확인한다. 한 편 안에서는 구간별 낱말, words, word_segments 순으로 시각이 온전한 자료를 찾는다.
#             영상 이름과 낱말 필드가 겹치고 출처 표시가 없는 파일을 직접 지정할 때는 --받아쓰기형식 단일 또는 모음으로 두 해석을 구별할 수 있다.
#             출처 없는 여러 배열을 단일 전사와 여러 편 모음 양쪽으로 해석할 수 있으면 자동은 VAD로 넘긴다.
#             자동 탐색에서는 전사 항목이나 그 안의 구간·어절이 현재 영상 지문을 밝혀야 한다. 같은 영상에서 검증된 상위 시계는 하위 어절도 쓸 수 있다.
#             현재 편명으로 등록된 전사가 옛 파일명을 적어도 자체 SHA-256이 현재 영상과 같으면, 그 항목 안에서만 옛 이름을 인정한다.
#             소유자가 일치하는 항목을 하나 정한 뒤 원본이 어긋나거나 쓸 시각이 없으면 같은 JSON의 다른 편을 빌리지 않고 VAD로 잰다.
#             어절의 소유자나 시계가 불분명하면 온전한 대체 낱말표를 찾고, 없으면 VAD로 돌아간다. 타편으로 확인된 어절은 제외한다.
#             대체표의 글자와 시각이 일치해도 원래 음성 시계가 밀릴 수 있어, 실제 영상의 VAD가 추가로 찾은 컷도 함께 표시한다.
#             기본 VAD가 작동하고 영상 시각의 보완 측정만 실패하면, 확인한 낱말 걸림과 보완 실패 사유를 함께 내고 다음 실행에서 다시 잰다.
#             자동 선택할 때는 낱말을 만든 원본의 source_sha256과 최종 영상 바이트가 맞아야 한다. 지문 없는 옛 자료는 --받아쓰기로 직접 지정한다.
#             audio_stream_index는 받아쓴 음성 트랙의 전역 번호다. 없으면 모든 음성 트랙의 처음과 진행 시각을 확인한다. 낱말 시각은 영상 재생 초다. 소리가 늦게 시작하거나 중간에 끊긴 영상은 timebase="video"로 기준을 밝힌 낱말만 쓰고, 그 밖에는 VAD로 잰다.
#             최종 영상에 맞는 낱말 시각이 없으면 silero VAD v6의 말 구간을 쓴다. VAD를 쓸 수 없으면 기존 「말」 알림에 건너뛴 이유를 남긴다.
#             Netflix 자막 시간 지침의 0.5초(24fps에서 12장)에서 출발했다. 정상 최종본 네 편의 경계 6/3/16/14곳을 대조했다.
#             처음에는 편별 오탐 0/0/1/2건이었다. 마지막 편에서 0.256초 떨어진 두 발화를 「말」의 0.3초 규칙이 하나로 합쳤다.
#             말넘김에만 0.05초 미만의 쉼(32ms 한 칸)을 잇는다. 지적된 낭독의 실제 낱말 끝이 컷 뒤 0.467초여서 0.50초로는 놓쳤다. 말끝 문턱을 0.45초로 정했다.
#             오탐은 0/0/1/0건(39곳 중 1곳)이다. 화자가 말하는 소품을 보여 준 컷이었다. 당시 발송 영상에 해당하는 두 판본에서 지적된 자리도 1곳과 2곳 모두 걸렸다.
#   흐름(11-16, 컷 안의 탈것과 배경 움직임 — 셋 다 끝 코드를 바꾸지 않는 「확인」이다)
#             왜: 11-15 서울로 「다리가 기억하는 것」 시험에서 카본 영상 심사와 Fable 마감 관문이 유호님이 짚으신 움직임 흠을 하나도 못 봤다. 카본은 1초에 한 장쯤,
#             Fable은 8장 띠로 보기 때문이다(docs/마케팅/PULSE_AI모델_캐스팅_20260930/검수방식_시험_완성영상_카본과Fable_20261115.md). 그래서 기계가 잰다.
#             어떻게: 컷마다 특징점을 긴 변 1000으로 이어 추적한다(Lucas-Kanade, 앞뒤로 추적해 0.3px 넘게 어긋난 점은 버림). 장마다 닮음 변환으로 카메라 움직임을
#             맞추고 그 나머지를 그 점의 움직임으로 본다. 0.5초 넘게 이어진 점의 평균 가로 속도가 초당 2px(화면 너비 1000 기준) 넘으면 「움직이는 점」이다.
#             화면을 띠 셋(위 · 가운데 · 아래) × 왼쪽 · 오른쪽 여섯 칸으로 나누고, 움직이는 점이 25개 넘고 그 85% 넘게 한 방향이면 그 칸의 방향으로 친다.
#             컷은 장 차이로 찾은 경계에 --컷초(관문은 컷표 경계를 준다)를 더해 나눈다 — 천 닦기 같은 전환은 장 차이로 못 찾는다.
#             카메라 배율이 초당 2% 넘게 바뀌는 컷(앞으로 가는 카메라 · 확대)은 ①②를 재지 않는다. 움직이는 점이 가로와 세로로 함께 퍼지거나 모이는 컷
#             (다가오는 차)은 ①을 재지 않는다. 두 퍼짐이 모두 초당 1%를 넘으면 ②도 재지 않는다(바닥 없이 쓰면 퍼짐이 0에 가까운 서울로 라f E03k도
#             부호만 같아 빠졌고, ②에서 아예 빼면 다가오는 버스 지금 판 Q04가 걸렸다).
#   흐름갈림  ① 같은 띠의 왼쪽 칸과 오른쪽 칸이 반대 방향으로 가고, 둘 다 초당 2.5px 넘고, 두 칸의 점이 옆으로 간다(세로 / 가로 속도의 가운데 값 0.5 아래 —
#             카메라 위로 지나가는 버스는 1.4~1.8이라 빠진다) — 같은 길의 차가 서로 반대로 가거나 한쪽이 뒤로 밀린다
#             (서울로 11-14 판 C08 55.3~57.7초: 가운데 띠 왼쪽 −8.0, 오른쪽 +3.2. 고친 지금 판은 같은 방향이라 지나간다)
#   멈췄다감  ② 한 방향으로 가는 칸의 1/8초 속도가, 가다가 0.5초 넘게 멈춘 뒤 다시 간다(간다 = 그 칸 속도 위 20% 값의 40% 넘음, 멈춤 = 속도의 크기가
#             초당 1.5px 아래 — 뒤로 가는 창(차단벽을 밀며 몸을 흔드는 서울로 S04y)과 느려진 창(실이 풀리는 지금 판 E04m 0.6~3.5)은 멈춤이 아니다)
#             (서울로 11-14 판 E03k 147.8~151.7초: 위 띠 오른쪽 금빛 버스가 1초 서 있다가 다시 감. 서 있다가 처음 출발하거나 가다가 끝에 서는 컷은 걸지 않는다.
#             「감」은 1/8초 창 둘 넘게 잇달아야 한다 — 탈것이 화면 밖으로 나간 뒤 남은 점 몇 개가 한 창씩 튀는 값(서울로 Y15w)을 치지 않으려고.
#             사람도 걸린다: 같은 판 S06k는 사진 찍는 아이가 0.9초 굳었다가 다시 움직인다 — 11-15 카본이 짚은 굳음과 같은 자리)
#   제자리바퀴 ③ 한 열에서 위와 아래의 가로 흐름이 반대로 초당 20px 넘고 한 줄에서 왼쪽과 오른쪽의 세로 흐름도 반대다(도는 것). 그런데 도는 자리와
#             그 옆 한 열을 뺀 나머지 칸 흐름의 90번째 값이 초당 10px 아래다 — 바퀴만 돌고 탈것도 배경도 안 간다(긴 변 480 조밀 흐름, 4 × 8칸)
#             (서울로 라f 판 Q06 16.6~18.1초 파란 버스 바퀴: 나머지 칸 흐름 90번째 값 0.2px/s. 11-14 노란 택시 판은 배경이 초당 240px 넘게 흘러 지나간다)
#             맞춘 자료와 헛걸림 수는 tests/최종본검사.test.js 머리에 있다.
# 글자 판 · 표시가 컷을 넘어 그대로 남는 자리는 맞춤에서 뺀다 — 맞은 점이 화면 위아래로 네 줄(80px 칸) 넘게 퍼져야 그림으로 본다(자막 두 줄은 한두 줄).
#
# 끝 코드: 0 걸림 없음(조용구간 · 화면멈춤 · 첫머리굳음 · 말넘김 · 흐름 셋만 걸려도 0) / 1 걸림 있음 / 2 잴 수 없음(파일 · ffmpeg). 판정(고칠 것 · 확인할 것)은 올리기 전 검사가 한다 — 이 도구는 잰 값과 자리만 낸다.
#   조용구간이 끝 코드를 바꾸지 않는 까닭: 혼자 부르는 편집 스크립트 · 세션이 끝 코드 1을 「고칠 것」으로 읽어 멈추지 않게(새 항목은 어디서나 확인할 것이다).
# 맞춘 자료(11-13): B39 「없는 판결」 v10(컷 전수 검수 표 — 같은판 4.4→5.5→7.4 · 9.7→11.0 · 54.4→57.0→58.5, 되풀이 21.4=54.4,
#   굳음 4.4~5.5 · 21.4~23.4 · 54.4~57.0, 끝 3초 방 소리 −44dB, 끝 근접 2.55배). 시험: node --test tests/최종본검사.test.js
import argparse
import hashlib
import importlib.util
import inspect
import json
import math
import os
import re
import runpy
import subprocess
import sys
from pathlib import Path

# Windows에서 여러 편을 나란히 검사할 때 rembg의 ONNX 세션까지 매번 모든 코어를 쓰지 않게 한다.
# 라이브러리를 읽기 전에 이 실행에만 기본값을 둔다. 다른 도구가 import한 경우와 명시한 환경값은 유지한다.
if __name__ == "__main__" and sys.platform == "win32":
    os.environ.setdefault("OMP_NUM_THREADS", "4")
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import cv2

cv2.setNumThreads(4)   # 올리기 전 검사가 여러 편을 함께 돌려도 PC를 다 잡지 않게
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MOTION_PY = os.environ.get("SYNK_MOTION_PY") or os.path.join(HERE, "..", "docs", "마케팅", "PULSE_포트폴리오_제작준비_20261012", "시댄스무제한", "사람움직임.py")
FPS = 24.0             # 모든 장을 24fps로 풀어 잰다 — 사람움직임 0.12 문턱을 맞춘 판이 24fps이고(30fps 편은 같은 움직임이 0.8배로 나온다),
                       # 가변 프레임 편도 장 번호 = 초 × 24가 된다(11-13 Fable 검수 3 · 4)
CHUNK = 240            # 사람 움직임은 컷을 10초(240장)씩 끊어 잰다 — 한 판 긴 편도 메모리가 컷 길이에 비례해 불지 않게(Fable 검수 8)
FROZEN = 0.12          # 사람움직임.py와 같은 문턱(점검표 26)
MIN_CUT = 0.8          # 이보다 짧은 컷은 굳음을 재지 않는다
WIN, WIN_STEP, WIN_LONG = 1.5, 0.5, 3.0
SCALE_STEP = 0.06      # 같은판: 배율이 이만큼 넘게 다르면 「배율 바꿈」
SHIFT_PX = 25          # 같은판: 긴 변 640 기준 이만큼 넘게 옮기면 「자리 옮김」
MIN_INLIERS = 25
CUT_AREA = 0.3         # 컷으로 볼 바뀐 화면 몫(회색 25 넘게 바뀐 화소)
MIN_ROWS = 4           # 맞은 점이 80px 칸 줄 몇 줄에 퍼져야 그림으로 보나(글자 판은 한두 줄)
REPEAT_INLIERS = 40
END_SEC = 3.0
END_QUIET_DB = 10.0
END_QUIET_SEC = 2.0     # 끝에서 이만큼 넘게 조용하면 「끝 소리 한 방 없음」
DETAIL_FLAG = 0.125    # 이 아래면 잘라 키운 판으로 본다(끝 3초만 걸림 — 그 밖은 알림)
DETAIL_MIN = 5.0
QUIET_REF_PCT = 90     # 조용구간: 몸통 0.25초 칸의 위 10%를 「큰 소리」 기준으로(가운데 값은 긴 조용함 자체에 끌려 내려간다 — 무료체험 가운데 −25.9dB)
QUIET_DB = 10.0        # 1초 창 소리가 기준보다 이만큼 넘게 작으면 조용한 칸
QUIET_SEC = 10.0       # 조용한 칸이 이만큼 넘게 이어지면 걸림
FROZEN_DIFF = 0.08     # 화면멈춤: 이웃 장(긴 변 192 · 24fps 회색) 평균 차이가 이 아래면 같은 장 — 멈춘 장은 0.00~0.03(한도인수인계), 만족 사례 LAB 그래자의
                       # 잔잔한 채팅 화면은 가운데 값 0.11(가장 작은 장 0.05)이라 0.05~0.12 어디서도 판정이 같다
FROZEN_SEC = 2.0       # 같은 장이 이만큼 넘게 이어지면 걸림(제작 절차 「큰 흠」의 「2초 넘게 멈춘 화면」)
FROZEN_END = 0.6       # 끝에서 이만큼 안에 끝나는 멈춤은 끝 화면이라 뺀다(tools/정지구간.js와 같은 값)
SPEECH_TH = 0.5        # 말: silero VAD(faster-whisper에 든 v6) 32ms 칸의 말 확률이 이 위면 말로 들어가고, 0.15 낮은 값 아래로 내려가면 나온다
SPEECH_JOIN = 0.3      # 이보다 짧은 쉼은 한 말로 잇는다
SPEECH_CUT_SEC = 0.45  # 컷 뒤로 같은 말이 이보다 오래 이어질 때 확인한다
SPEECH_CUT_JOIN = 0.05  # 컷 판정에서는 VAD 확률 한 칸의 흔들림만 잇는다
SPEECH_GAP = 1.0       # 「말 없는 자리」 표에 적는 가장 짧은 빈 자리(초)
LINE_QUIET_DB = 13.0   # 작은 줄: 받아쓰기 줄 하나가 그 편 줄 크기 가운데 값보다 이만큼 넘게 작다(최종 확인 묶음이 짚는다 — 이 도구 걸림이 아니다).
                       # 묶음과 같은 셈으로 50편을 재니 필라테스예약 「되돌려 놔」 15.5dB만 넘고 나머지는 11.2dB(무료체험 「됐다」) 아래다 — 12~15 어디서도 같다
LINE_MIN_SEC = 0.3     # 이보다 짧은 받아쓰기 구간은 줄 크기에서 뺀다
SOFT = {"조용구간", "화면멈춤", "흐름갈림", "멈췄다감", "제자리바퀴", "첫머리굳음", "말넘김", "전환깜빡임", "컷뒤첫말", "컷앞말", "말보다짧은컷", "자막보다짧은컷", "소리사건"}     # 끝 코드를 바꾸지 않는 걸림 — 검사이력에도 등급 「확인」으로 남는다
DEFAULT_ITEMS = "굳음,같은판,되풀이,끝,화소,조용,멈춤,첫머리,말넘김"
MECHANICAL_ITEMS = {"전환", "말자리", "자막읽기", "소리사건"}
# 흐름(컷 안 탈것 · 배경 움직임) — 값은 모두 「화면 너비 1000 기준 px/s」다
FLOW_LONG = 1000       # 특징점 추적은 긴 변 1000으로 푼다
FLOW_EDGE = 2          # 컷 앞뒤 2장(경계 · 전환)은 뺀다
FLOW_MIN_SEC = 0.75    # 앞뒤를 뺀 컷이 이보다 짧으면 재지 않는다
FLOW_SEED = 6          # 0.25초마다 빈 자리에 새 점을 뿌린다
FLOW_FB = 0.3          # 앞뒤로 추적해 이만큼(px) 넘게 어긋난 점은 버린다
TRACK_MIN = 12         # 0.5초 넘게 이어진 점만 센다
MOVE_MIN = 2.0         # 카메라를 걷어 낸 가로 속도가 이만큼 넘으면 움직이는 점
CELL_MIN = 25          # 칸에 움직이는 점이 이만큼 있어야 칸의 방향을 낸다
AGREE = 0.85           # 칸 안 움직이는 점의 이만큼이 한 방향이어야 그 칸의 방향이다(0.8이면 서울로 R03 와이퍼 0.82가 걸린다)
SPLIT_MIN = 2.5        # ① 엇갈린 두 칸이 모두 이만큼 넘게 간다
SIDEWAYS = 0.5         # ① 엇갈린 두 칸의 점이 옆으로 간다(세로 / 가로 속도의 가운데 값이 이 아래) — 카메라 위로 지나가는 버스(서울로 라f Q04 1.4~1.8)는 뺀다
ZOOM_MAX = 2.0         # 카메라 배율이 초당 이만큼(%) 넘게 바뀌는 컷은 ①②를 재지 않는다
STEP_WIN = 3           # ② 1/8초 창
STOP_RUN = 4           # ② 1/8초 창 넷(0.5초) 넘게 멈춘 뒤 다시 간다
GO_FRAC, STOP_FRAC = 0.4, 0.15
STOP_ABS = 1.5         # ② 멈춤은 1/8초 창의 가로 속도 크기가 이 아래(px/s) — 서울로 E03k · S06k의 멈춤은 0.0~0.2
ZOOM_SPREAD = 0.01     # ② 움직이는 점의 가로 · 세로 퍼짐이 둘 다 초당 1% 넘을 때만 확대로 본다(라f E03k 0.3%는 확대가 아니다, 다가오는 버스 Q04는 15% · 54%)
ROT_MIN = 20.0         # ③ 한 열 위아래 가로 흐름이 반대로 이만큼 넘으면 도는 것
BG_MAX = 10.0          # ③ 도는 자리 밖 칸 흐름의 90번째 값이 이 아래면 배경이 안 흐른다
DENSE_LONG = 480       # ③ 조밀 흐름은 긴 변 480으로
BANDS = ("위", "가운데", "아래")
# 첫머리굳음(11-18, 점검표 26) — 값은 모두 긴 변 192 · 24fps 회색 장(컷 찾기 · 화면멈춤과 같은 장)에서 잰다
HEAD_N = 6             # 컷 경계 다음 6장(0.25초)
HEAD_RATIO = 0.3       # 첫머리 움직임이 그 컷 가운데(길이 30~70%)의 이 몫 아래면 걸림(장 차이 평균 · 0.5면 서울로 고친 판 54컷에서 15곳이 걸린다 — 시험 머리)
HEAD_MIN_SEC = 1.0     # 1초 넘는 컷만 잰다
HEAD_MID = (0.3, 0.7)
HEAD_CAM = 0.25        # 카메라 출발: 카메라 옮김(위상 상관, 장당 px)이 이 위이고 첫머리 카메라가 그 절반 아래면 걸지 않는다(서울로 Q02 0.33~0.49 · 걸린 넷 0.15 아래)
HEAD_NEXT = 18         # 카메라는 가운데와 첫머리 바로 뒤 18장(0.75초) 가운데 큰 쪽으로 본다 — 닦기 전환으로 다음 컷과 한 덩이가 되면 가운데가 다음 컷이다
HEAD_FLAT = 4.0        # 첫머리 장의 결(회색 표준편차)이 이 아래면 한 색 화면이라 재지 않는다(검은 화면 0~1 · 그림 20~70)
HEAD_NOTE = 0.5        # 이 몫 아래 컷은 걸리지 않아도 알림 「첫머리」에 적는다


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                        "-show_entries", "format=duration", "-of", "json", path], capture_output=True, text=True)
    if r.returncode:
        raise SafeError("ffprobe가 영상을 읽지 못했다")   # stderr 원문에는 이 PC 경로가 든다(GA8)
    j = json.loads(r.stdout)
    s = j["streams"][0]
    n, d = (int(x) for x in s["r_frame_rate"].split("/"))
    return int(s["width"]), int(s["height"]), n / d, float(j["format"]["duration"])


def fit_size(w, h, long_side):
    k = long_side / max(w, h)
    return max(2, int(round(w * k / 2)) * 2), max(2, int(round(h * k / 2)) * 2)


def decode(path, size, gray=True):
    w, h = size
    pix = "gray" if gray else "bgr24"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-an", "-vf", f"fps={FPS:g},scale={w}:{h}",
                          "-f", "rawvideo", "-pix_fmt", pix, "-"], capture_output=True).stdout
    c = 1 if gray else 3
    n = len(raw) // (w * h * c)
    a = np.frombuffer(raw[: n * w * h * c], np.uint8)
    return a.reshape(n, h, w) if gray else a.reshape(n, h, w, 3)


def pick(path, size, idxs):
    """필요한 장만 골라 푼다 — {장 번호: 회색 그림}. 한 번 흘려 읽으며 고른다.
    11-16까지는 select='eq(n,…)+…' 식 하나로 골랐는데, 컷이 쉰 개 남짓인 편(서울로 3분)은 식이 길어 ffmpeg가 아무것도 안 내
    같은판 · 되풀이가 KeyError로 못 쟀다(현장 노트 영상 「select=eq(n…)」 항목과 같은 함정)."""
    idxs = sorted(set(int(i) for i in idxs))
    if not idxs:
        return {}
    w, h = size
    want, last, out = set(idxs), idxs[-1], {}
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-an", "-vf", f"fps={FPS:g},scale={w}:{h}",
                             "-frames:v", str(last + 1), "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
    try:
        for k in range(last + 1):
            raw = proc.stdout.read(w * h)
            if len(raw) < w * h:
                break
            if k in want:
                out[k] = np.frombuffer(raw, np.uint8).reshape(h, w)
    finally:
        proc.stdout.close()
        proc.wait()
    return out


# ── 컷 ──
def find_cuts(small, fps, dd=None):
    """이웃 장 차이가 앞뒤 반 초의 가운데 값보다 크게 튀고 화면의 CUT_AREA 넘게 바뀐 장 — 새 컷의 첫 장 번호. 3장 안에 붙은 둘은 큰 쪽 하나"""
    if dd is None:
        dd = frame_diffs(small)
    half = max(6, int(round(fps / 2)))
    hits = []
    for i in np.flatnonzero(dd > 6).tolist():
        nb = np.concatenate([dd[max(0, i - half):i], dd[i + 1:i + 1 + half]])
        med = float(np.median(nb)) if len(nb) else 0.0
        if dd[i] > 4 * max(med, 0.8):
            area = float((cv2.absdiff(small[i + 1], small[i]) > 25).mean())
            if area >= CUT_AREA:                # 화면 캡처의 글자 · 스크롤처럼 한 자리만 바뀐 것은 컷이 아니다(y한도 0.05~0.28 · 실제 컷 0.32~0.84)
                hits.append((i + 1, float(dd[i])))
    cuts = []
    for k, v in hits:
        if k < 2 or k > len(small) - 2:
            continue
        if cuts and k - cuts[-1][0] <= 3:
            if v > cuts[-1][1]:
                cuts[-1] = (k, v)
            continue
        cuts.append((k, v))
    return [k for k, _ in cuts]


# ── 같은 그림 맞춤 ──
_ORB = None


def orb():
    global _ORB
    if _ORB is None:
        _ORB = cv2.ORB_create(3000, edgeThreshold=15, patchSize=15)
    return _ORB


def features(img):
    return orb().detectAndCompute(img, None)


def relation(fa, fb, shape, min_inliers=MIN_INLIERS, strict=False):
    """두 장을 잇는 닮음 변환 가운데 「그림」으로 볼 만한 것.
    글자 판 · 표시는 컷을 넘어 같은 자리에 남아 「배율 1 · 안 옮김」 맞춤을 한두 줄(80px 칸)에 모은다 — 그런 맞춤은 걷어 내고 남은 점으로 다시 맞춘다.
    배율 · 자리가 바뀐 맞춤은 글자 판이 만들 수 없으니 두 줄에 퍼지면 그림이다(사람 자리는 화면 가운데 두세 줄에 모인다 — B39 5.5초 · 57초).
    배율 · 자리가 그대로인 맞춤은 네 줄 넘게 퍼져야 그림이다. strict(되풀이 — 멀리 떨어진 두 컷)면 늘 네 줄을 요구한다."""
    (ka, da), (kb, db) = fa, fb
    if da is None or db is None or len(ka) < 20 or len(kb) < 20:
        return None
    bf = cv2.BFMatcher(cv2.NORM_HAMMING)
    m = [x for x in bf.knnMatch(da, db, k=2) if len(x) == 2 and x[0].distance < 0.75 * x[1].distance]
    if len(m) < min_inliers:
        return None
    pa = np.float32([ka[x[0].queryIdx].pt for x in m])
    pb = np.float32([kb[x[0].trainIdx].pt for x in m])
    h, w = shape
    unit = max(h, w) / 640                      # 길이 기준(긴 변 640)
    cell_h = 80 * unit
    centre = np.float32([[w / 2, h / 2]])
    keep = np.ones(len(m), bool)
    for _ in range(4):
        if keep.sum() < min_inliers:
            return None
        M, inl = cv2.estimateAffinePartial2D(pa[keep], pb[keep], method=cv2.RANSAC, ransacReprojThreshold=3.0 * unit, maxIters=4000, confidence=0.995)
        if M is None:
            return None
        inl = inl.ravel().astype(bool)
        idx = np.where(keep)[0][inl]
        if len(idx) < min_inliers:
            return None
        rows = {}
        for _x, y in pa[idx]:
            rows[int(y // cell_h)] = rows.get(int(y // cell_h), 0) + 1
        spread = sum(1 for v in rows.values() if v >= 3)
        s = float(math.hypot(M[0, 0], M[1, 0]))
        if not 0.4 <= s <= 2.5:                 # 찌그러진 맞춤(배율 0 · 수십 배) — 그림이 아니다
            keep[idx] = False
            continue
        moved = float(np.linalg.norm(cv2.transform(centre[None], M)[0, 0] - centre[0])) / unit   # 화면 가운데가 옮겨 간 거리(긴 변 640 기준 px)
        changed = abs(s - 1) > SCALE_STEP or moved > SHIFT_PX
        if (changed and spread >= 2 and not strict) or spread >= MIN_ROWS:
            return {"맞은점": int(len(idx)), "맞춤비": round(len(idx) / len(m), 2), "배율": round(s, 3), "옮김": round(moved, 1), "줄": spread}
        keep[idx] = False                       # 글자 판 맞춤 — 걷어 내고 남은 점으로 다시
    return None


def kind_of(rel):
    if not rel:
        return None
    if abs(rel["배율"] - 1) > SCALE_STEP or rel["옮김"] > SHIFT_PX:
        return "같은판"
    return "같은구도"


# ── synk-media-gate(Rust + SIMD) 우선 경로 ──
# 12-09 Wave 4: 화소(pick + detail_ratio)를 같은 셈의 Rust 실행기로 먼저 잰다. 소리 칸(audio_rms)은 NumPy가 더 빨라 파이썬만 쓴다
# (synk-media-gate audio-rms는 파이썬이 아닌 호출기용 독립 명령으로 남는다).
# SYNK_FINAL_CHECK_ENGINE=python · 미설치 · 실패 · 시간 초과 · 형식 오류면 None을 돌려 아래 파이썬 · OpenCV 경로로 잰다.
def _media_gate_bin():
    env = os.environ
    if env.get("SYNK_MEDIA_GATE_BIN"):
        return os.path.abspath(env["SYNK_MEDIA_GATE_BIN"])
    if os.name == "nt":
        base = env.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Local")
        return os.path.join(base, "SYNK", "media-gate-rs", "synk-media-gate.exe")
    xdg = env.get("XDG_DATA_HOME") or os.path.join(os.path.expanduser("~"), ".local", "share")
    return os.path.join(xdg, "synk", "media-gate-rs", "synk-media-gate")


def _no_dup_pairs(pairs):
    """같은 키가 두 번 나오면 뒤 값이 앞 값을 덮지 않게 JSON 전체를 거부한다."""
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError(f"duplicate key: {k}")
        out[k] = v
    return out


def _폴백(사유):
    """실행기가 있고 켜져 있는데 못 써서 파이썬으로 넘어갈 때만 stderr에 한 줄 남긴다."""
    print(f"[media-gate] 최종본검사 폴백: {사유}", file=sys.stderr)


def _media_gate(args, timeout):
    if os.environ.get("SYNK_FINAL_CHECK_ENGINE", "").lower() == "python":
        return None
    exe = _media_gate_bin()
    if not os.path.isfile(exe):
        return None
    try:
        r = subprocess.run([exe, *args], capture_output=True, timeout=timeout)
        if r.returncode != 0:
            _폴백(f"{args[0]} 종료 {r.returncode}")
            return None
        out = json.loads(r.stdout.decode("utf-8"), object_pairs_hook=_no_dup_pairs)
    except Exception as e:  # noqa: BLE001 — 어떤 실패든(중복 키 포함) 파이썬 경로로 잰다
        _폴백(f"{args[0]} {type(e).__name__}")
        return None
    if not isinstance(out, dict):
        _폴백(f"{args[0]} 형식 오류")
        return None
    return out


def _finite(v):
    try:
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    except OverflowError:  # float로 못 바꾸는 큰 정수(309자리 넘게)
        return False


def rust_detail_ratios(path, size, idxs, require_all=False):
    """pick(path, size, idxs) + detail_ratio()를 한 번에 — {장 번호: 가는 결 비 또는 None}(읽은 장만). 못 쓰면 None.
    고른 장이 있는데 하나도 못 받았거나, require_all이면서 하나라도 빠지면 None(파이썬으로 다시 잰다)."""
    idxs = sorted(set(int(i) for i in idxs))
    if not idxs:
        return {}
    w, h = size
    out = _media_gate(["detail-ratio", "--", path, "--size", f"{w}x{h}", "--fps", f"{FPS:g}",
                       "--idxs", ",".join(str(i) for i in idxs), "--detail-min", repr(float(DETAIL_MIN))], timeout=240)
    if out is None:
        return None
    ratios = out.get("ratios")
    if not isinstance(ratios, dict):
        _폴백("detail-ratio ratios 없음")
        return None
    got = {}
    want = set(idxs)
    for k, v in ratios.items():
        if not (isinstance(k, str) and k.isascii() and k.isdigit()):
            _폴백("detail-ratio 장 번호 형식 오류")
            return None
        idx = int(k)
        # "024" 같은 다른 표기 · 같은 장의 중복 키는 받지 않는다
        if str(idx) != k or idx in got or idx not in want or not (v is None or _finite(v)):
            _폴백("detail-ratio 값 형식 오류")
            return None
        got[idx] = None if v is None else float(v)
    if not got or (require_all and len(got) != len(want)):
        _폴백("detail-ratio 빠진 장")
        return None
    return got


def _probe_audio_stream(path):
    """오디오 스트림 목록(ffprobe streams) — ffprobe가 실패하면 None."""
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index,start_time,duration:stream_tags=DURATION",
                            "-of", "json", path], capture_output=True, timeout=60)
        if r.returncode != 0:
            return None
        data = json.loads(r.stdout.decode("utf-8"))
    except Exception:  # noqa: BLE001 — 확인 못 하면 None(파이썬으로)
        return None
    if not isinstance(data, dict):
        return None
    streams = data.get("streams")
    if not isinstance(streams, list):
        return None
    return streams


def _selected_audio_dur(streams, stream_idx):
    """ffmpeg가 실제로 고른 오디오 스트림의 길이(초) — 모르면 None."""
    if not streams:
        return None
    pick = None
    if stream_idx is not None:
        pick = next((s for s in streams if isinstance(s, dict) and s.get("index") == stream_idx), None)
    if pick is None and len(streams) == 1 and isinstance(streams[0], dict):
        pick = streams[0]
    if not pick:
        return None
    try:
        v = float(pick.get("duration"))
    except (TypeError, ValueError):
        v = None
    if v is None:
        # MKV · WebM은 트랙 길이를 duration 대신 tags.DURATION(마지막 패킷 끝 시각, 「00:00:06.000000000」)에만 적는다.
        # 시작 시각(start_time)이 0보다 크면 끝 시각에서 시작 시각을 빼 실제 재생 길이를 구한다(시작 시각을 모르면 None).
        tags = pick.get("tags")
        t = tags.get("DURATION") if isinstance(tags, dict) else None
        mt = re.fullmatch(r"\s*(\d+):(\d{1,2}):(\d+(?:\.\d+)?)\s*", t) if isinstance(t, str) else None
        if not mt:
            return None
        mm, ss = int(mt.group(2)), float(mt.group(3))
        if mm >= 60 or ss >= 60.0 or not math.isfinite(ss):
            return None
        try:
            st = float(pick.get("start_time"))
        except (TypeError, ValueError):
            return None
        if not math.isfinite(st):
            return None
        # Opus 초기 패딩(예: start_time=-0.007000)은 디코더가 0초 앞 표본을 버리므로 0으로 보고, 양수 지연 시작 시각만 뺀다.
        v = int(mt.group(1)) * 3600 + mm * 60 + ss - max(0.0, st)
    return v if math.isfinite(v) and v > 0 else None



# ── 화소(잘라 키운 판) ──
def detail_ratio(gray):
    """가는 결(σ1 아래) 에너지 / 중간 결(σ1~3) 에너지 — 제 화소 판은 0.25~0.31(B39 · 메일비서 실측), 720p 판을 화면에서 또 잘라 키운 컷은 0.11 안팎.
    결이 거의 없는 어두운 판은 둘 다 작아 미덥지 않으니 중간 결이 DETAIL_MIN 아래면 None. 위 20%(글자 판)는 뺀다"""
    g = gray.astype(np.float32)
    g = g[int(g.shape[0] * 0.2):]
    b1 = cv2.GaussianBlur(g, (0, 0), 1.0)
    b3 = cv2.GaussianBlur(g, (0, 0), 3.0)
    mid = float(np.mean((b1 - b3) ** 2))
    if mid < DETAIL_MIN:
        return None
    return round(float(np.mean((g - b1) ** 2)) / mid, 3)


# ── 사람 움직임(사람움직임.py를 빌려 컷마다) ──
_MOTION = None


def motion_mod():
    global _MOTION
    if _MOTION is None:
        spec = importlib.util.spec_from_file_location("사람움직임", MOTION_PY)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _MOTION = mod
    return _MOTION


def _summarise(mod, a, b, fps, ps):
    s = mod.summary(ps)
    if not s:
        return None
    row = {"시작": round(a / fps, 2), "끝": round(b / fps, 2), "사람": s["사람"], "카메라": s["카메라"], "판정": s["판정"],
           "사람장": s["얼굴 장"] + s["실루엣 장"], "장": s["장"]}
    wins = []
    if (b - a) / fps >= WIN_LONG:
        n = int(round(WIN * fps))
        st = int(round(WIN_STEP * fps))
        for w0 in range(0, max(1, len(ps) - n + 1), st):
            part = ps[w0:w0 + n]
            ws = mod.summary(part)
            ppl = sum(1 for x in part if x[2] in ("얼굴", "실루엣"))
            if ws and ws["사람"] < FROZEN and ppl > len(part) / 2:
                wins.append(round((a + 2 + w0) / fps, 2))
    row["멎은창"] = wins
    return row


def measure_motion(path, fps, segs):
    """사람움직임.py와 같은 480×270 bgr 장을 한 번만 풀어(24fps) 컷마다 이웃 장 흐름을 잰다 — 컷 앞뒤 2장은 빼고, 긴 컷은 CHUNK장씩
    (끊는 자리의 장은 다음 덩이의 첫 장으로 다시 써서 이웃 쌍을 잃지 않는다)"""
    mod = motion_mod()
    W, H = mod.W, mod.H
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-an", "-vf", f"fps={FPS:g},scale={W}:{H}",
                             "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    size = W * H * 3
    out, i = [], 0

    def pairs_of(buf):
        fr = np.array(buf)
        mod.frames = lambda *_args, _fr=fr: _fr          # pairs()가 이 덩이의 장만 보게
        return mod.pairs(None)

    try:
        for a, b in segs:
            ps, buf = [], []
            while i < b:
                raw = proc.stdout.read(size)
                if len(raw) < size:
                    break
                if a + 2 <= i < b - 2:
                    buf.append(np.frombuffer(raw, np.uint8).reshape(H, W, 3))
                    if len(buf) >= CHUNK:
                        ps += pairs_of(buf)
                        buf = [buf[-1]]
                i += 1
            if len(buf) >= 2:
                ps += pairs_of(buf)
            if (b - a) / fps < MIN_CUT or len(ps) < 5:
                continue
            row = _summarise(mod, a, b, fps, ps)
            if row:
                out.append(row)
    finally:
        proc.stdout.close()
        proc.wait()
    return out


# ── 소리 ──
def audio_rms(path, dur=None, rate=16000):
    """0.25초 칸마다 dBFS. 소리 줄기가 영상보다 짧으면 모자란 칸을 무음(−90dB)으로 채운다 — 소리가 먼저 끝난 끝도 「조용한 끝」이다(Fable 검수 5).
    Wave 4 실측: NumPy 1회 계산이 1ms 안팎이라 Rust 이중 실행이 오히려 느려 ffmpeg+NumPy로만 잰다.
    표본이 하나도 없을 때는 ffprobe로 오디오 트랙이 정말 없을 때만 None(소리 없음)이고, 트랙이 있거나 확인을 못 하면 못잼으로 올린다."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"],
                       capture_output=True)
    x = np.frombuffer(r.stdout, np.float32)
    if r.returncode != 0 and len(x) > 0:
        raise RuntimeError(f"소리 디코딩 실패(ffmpeg 종료 {r.returncode})")
    if not len(x):
        if not os.path.isfile(path):
            return None
        streams = _probe_audio_stream(path)
        if streams == []:
            return None
        raise RuntimeError("소리 트랙을 읽지 못했다")
    if not np.all(np.isfinite(x)):
        raise RuntimeError("소리에 비유한(NaN/Inf) 표본이 있다")
    hop = rate // 4
    n = len(x) // hop
    if os.path.isfile(path):
        m = re.search(r"Stream #0:(\d+)\s*->\s*#0:0", r.stderr.decode("utf-8", "replace"))
        adur = _selected_audio_dur(_probe_audio_stream(path), int(m.group(1)) if m else None)
        if adur is None or adur <= 0:
            raise RuntimeError("소리 트랙 길이를 확인하지 못했다")
        if n < int(adur * 4):
            raise RuntimeError("소리를 끝까지 읽지 못했다(길이 부족)")
    rms = np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(rms + 1e-9)
    want = int(dur * 4) if dur else 0
    if want > len(db):
        db = np.concatenate([db, np.full(want - len(db), -90.0)])
    return db


# ── 흐름(컷 안 탈것 · 배경 움직임) ──
_LK = dict(winSize=(21, 21), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))


class FlowCut:
    """한 컷의 장을 차례로 받아 특징점 추적(①②)과 조밀 흐름(③)을 함께 쌓는다."""

    def __init__(self, W, H):
        self.W, self.H, self.k = W, H, 1000.0 / W            # k: 화면 너비 1000 기준으로 바꾸는 배율
        s = DENSE_LONG / max(W, H)
        self.dw, self.dh = max(16, int(W * s) // 2 * 2), max(16, int(H * s) // 2 * 2)
        self.gx, self.gy = (8, 4) if W >= H else (4, 8)
        self.prev = self.prev_small = self.pts = self.ids = None
        self.nid, self.n, self.scales = 0, 0, []
        self.tracks = {}       # id → [첫 x, 첫 y, 걸음 수, 가로 합, 세로 합]
        self.steps = []        # 걸음마다 {id: 카메라를 걷어 낸 가로 이동}
        self.dense = []        # 조밀 흐름 칸 값(가로, 세로) — 두 장에 한 번

    def add(self, g):
        if self.prev is not None and self.pts is not None and len(self.pts):
            self._track(g)
        small = cv2.resize(g, (self.dw, self.dh), interpolation=cv2.INTER_AREA)
        if self.prev_small is not None and self.n % 2 == 1:
            f = cv2.calcOpticalFlowFarneback(self.prev_small, small, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            cells = np.zeros((self.gy, self.gx, 2), np.float32)
            for r in range(self.gy):
                for c in range(self.gx):
                    cells[r, c] = np.median(f[r * self.dh // self.gy:(r + 1) * self.dh // self.gy,
                                              c * self.dw // self.gx:(c + 1) * self.dw // self.gx].reshape(-1, 2), axis=0)
            self.dense.append(cells)
        if self.n % FLOW_SEED == 0:
            self._seed(g)
        self.prev, self.prev_small = g, small
        self.n += 1

    def _seed(self, g):
        mask = np.full(g.shape, 255, np.uint8)
        if self.pts is not None:
            for x, y in self.pts.reshape(-1, 2):
                cv2.circle(mask, (int(x), int(y)), 8, 0, -1)
        new = cv2.goodFeaturesToTrack(g, 800, 0.005, 8, mask=mask)
        if new is None:
            return
        ids = np.arange(self.nid, self.nid + len(new))
        self.nid += len(new)
        if self.pts is None or not len(self.pts):
            self.pts, self.ids = new, ids
        else:
            self.pts, self.ids = np.concatenate([self.pts, new]), np.concatenate([self.ids, ids])

    def _track(self, g):
        q, st, _ = cv2.calcOpticalFlowPyrLK(self.prev, g, self.pts, None, **_LK)
        back, st2, _ = cv2.calcOpticalFlowPyrLK(g, self.prev, q, None, **_LK)
        fb = np.linalg.norm((back - self.pts).reshape(-1, 2), axis=1)
        ok = (st.ravel() == 1) & (st2.ravel() == 1) & (fb < FLOW_FB)
        P, Q = self.pts.reshape(-1, 2)[ok], q.reshape(-1, 2)[ok]
        ids = self.ids[ok]
        self.pts, self.ids = q[ok], ids
        step = {}
        if len(P) >= 8:
            M, _ = cv2.estimateAffinePartial2D(P, Q, method=cv2.RANSAC, ransacReprojThreshold=0.5, maxIters=2000)
            if M is not None:
                self.scales.append(float(math.hypot(M[0, 0], M[1, 0])))
                R = (Q - P) - (P @ M[:, :2].T + M[:, 2] - P)
                for i, p, r in zip(ids, P, R):
                    t = self.tracks.setdefault(int(i), [float(p[0]), float(p[1]), 0, 0.0, 0.0])
                    t[2] += 1
                    t[3] += float(r[0])
                    t[4] += float(r[1])
                    step[int(i)] = float(r[0])
        self.steps.append(step)

    # ── 판정 ──
    def zoom_rate(self):
        """카메라 배율이 초당 몇 % 바뀌나(앞으로 가는 카메라 · 확대)"""
        if not self.scales:
            return 0.0
        return (float(np.exp(np.mean(np.log(np.clip(self.scales, 0.5, 2.0))) * FPS)) - 1) * 100

    def _moving(self):
        """0.5초 넘게 이어진 점 → (x, y, 가로 속도, 세로 속도) — px/s(화면 너비 1000 기준)"""
        rows = [(t[0], t[1], t[3] / t[2] * FPS * self.k, t[4] / t[2] * FPS * self.k, i) for i, t in self.tracks.items() if t[2] >= TRACK_MIN]
        return [r for r in rows if math.hypot(r[2], r[3]) >= MOVE_MIN]

    def _cells(self, mv):
        """칸(띠, 쪽) → (가운데 가로 속도, 한 방향 몫, 점 수, 그 방향 점 id들) — 방향이 서는 칸만"""
        out = {}
        for b in range(3):
            for side in range(2):
                m = [r for r in mv if min(2, int(r[1] / self.H * 3)) == b and (r[0] >= self.W / 2) == bool(side) and abs(r[2]) >= MOVE_MIN]
                if len(m) < CELL_MIN:
                    continue
                med = float(np.median([r[2] for r in m]))
                agree = float(np.mean([np.sign(r[2]) == np.sign(med) for r in m]))
                if agree >= AGREE:
                    side_ratio = float(np.median([abs(r[3]) / abs(r[2]) for r in m]))     # 세로 / 가로 — 옆으로 가는 탈것은 작다
                    out[(b, side)] = (med, agree, len(m), {r[4] for r in m if np.sign(r[2]) == np.sign(med)}, side_ratio)
        return out

    def _zoomlike(self, mv, floor=0.0):
        """움직이는 점이 가로 · 세로로 함께 퍼지거나 모이나(다가오는 · 멀어지는 것 — 확대처럼 보이는 것). floor: 두 퍼짐이 모두 넘어야 할 초당 몫"""
        if len(mv) < 10:
            return False
        a = np.array(mv)
        sx = np.polyfit(a[:, 0] - self.W / 2, a[:, 2], 1)[0]
        sy = np.polyfit(a[:, 1] - self.H / 2, a[:, 3], 1)[0]
        return bool(sx * sy > 0 and abs(sy) >= 0.5 * abs(sx) and min(abs(sx), abs(sy)) >= floor)

    def judge(self, t0, t1):
        hits, zoom = [], self.zoom_rate()
        mv = self._moving()
        cells = self._cells(mv)
        zoomlike = self._zoomlike(mv)
        note = {"항목": "흐름", "초": t0, "끝초": t1, "카메라배율": round(zoom, 2), "움직이는점": len(mv),
                "칸": {f"{BANDS[b]}{'왼오'[s]}": round(v[0], 1) for (b, s), v in sorted(cells.items())}}
        if abs(zoom) < ZOOM_MAX:
            갈림 = []
            for b in range(3 if not zoomlike else 0):
                L, R = cells.get((b, 0)), cells.get((b, 1))
                if (L and R and np.sign(L[0]) != np.sign(R[0]) and min(abs(L[0]), abs(R[0])) >= SPLIT_MIN
                        and max(L[4], R[4]) <= SIDEWAYS):
                    갈림.append((b, L, R))
            if 갈림:   # 한 컷에 한 줄 — 가장 세게 엇갈린 띠를 글에, 나머지 띠는 값에
                b, L, R = max(갈림, key=lambda x: min(abs(x[1][0]), abs(x[2][0])))
                hits.append({"항목": "흐름갈림", "초": t0, "끝초": t1,
                             "값": {"띠": BANDS[b], "왼": round(L[0], 1), "오른": round(R[0], 1), "점": [L[2], R[2]], "한방향": [round(L[1], 2), round(R[1], 2)],
                                   "띠들": [BANDS[x[0]] for x in 갈림]},
                             "글": f"{t0}~{t1}초 컷의 {BANDS[b]} 띠에서 왼쪽은 {L[0]:+.1f}, 오른쪽은 {R[0]:+.1f}로 가로 방향이 엇갈린다"
                                   f"(카메라를 걷어 낸 움직이는 점의 가운데 값, 화면 너비 1000 기준 px/s) — 같은 길의 탈것이 서로 반대로 가거나 뒤로 밀리는지 본다"})
            멈춤 = [] if self._zoomlike(mv, ZOOM_SPREAD) else [((b, s), r) for (b, s), v in sorted(cells.items()) for r in [self._stop_go(v)] if r]
            if 멈춤:   # 한 컷에 한 줄 — 가장 오래 멈춘 칸을 글에
                (b, s), (a_, b_, ser) = max(멈춤, key=lambda x: x[1][1] - x[1][0])
                hits.append({"항목": "멈췄다감", "초": round(t0 + a_, 2), "끝초": round(t0 + b_, 2),
                             "값": {"컷": [t0, t1], "칸": f"{BANDS[b]}{'왼오'[s]}", "칸들": [f"{BANDS[x[0][0]]}{'왼오'[x[0][1]]}" for x in 멈춤], "속도": ser},
                             "글": f"{t0}~{t1}초 컷의 {BANDS[b]} {('왼쪽', '오른쪽')[s]} 칸에서 가던 것이 {t0 + a_:.2f}~{t0 + b_:.2f}초 동안 멈췄다가 다시 간다"
                                   f"(1/8초마다 가로 속도 px/s: {' '.join(f'{x:+.0f}' for x in ser if x is not None)}) — 탈것이 뚝 섰다가 튀어 나가는지, 사람이 잠깐 굳는지 본다"})
        r = self._spin()
        if r:
            hits.append({"항목": "제자리바퀴", "초": t0, "끝초": t1, "값": r,
                         "글": f"{t0}~{t1}초 컷에 도는 것(바퀴)이 있는데 나머지 화면이 거의 안 흐른다(흐름 90번째 값 {r['바탕90']}px/s, 문턱 {BG_MAX:g}) — "
                               f"바퀴만 돌고 탈것도 배경도 제자리인지 본다"})
        return hits, note

    def _stop_go(self, cell):
        """가다가 0.5초 넘게 멈춘 뒤 다시 가는 자리 → (멈춘 시작초, 끝초, 1/8초 속도 줄) — 컷 첫 장 기준 초"""
        med, _, _, group, _ = cell
        sign = 1.0 if med > 0 else -1.0
        ser = []
        for s0 in range(0, len(self.steps) - STEP_WIN + 1, STEP_WIN):
            win = self.steps[s0:s0 + STEP_WIN]
            common = [i for i in group if all(i in st for st in win)]
            ser.append(float(np.median([sum(st[i] for st in win) for i in common])) * FPS / STEP_WIN * self.k if len(common) >= 8 else None)
        vals = [x * sign for x in ser if x is not None]
        if len(vals) < 6:
            return None
        ref = float(np.percentile(vals, 80))
        if ref < 2 * MOVE_MIN:
            return None
        go = [x is not None and x * sign >= max(MOVE_MIN, GO_FRAC * ref) for x in ser]
        # 거의 서 있음 — 뒤로 가는 창은 멈춤이 아니다(서울로 S04y 차단벽을 밀며 몸을 앞뒤로 흔듦). 느려진 것도 멈춤이 아니다(지금 판 E04m 실이 풀리며 초당 0.6~3.5)
        stop = [x is not None and abs(x) < min(max(1.0, STOP_FRAC * ref), STOP_ABS) for x in ser]

        def 이어감(g):
            """창 둘 넘게 잇달아 가나 — 탈것이 화면 밖으로 나간 뒤 남은 점 몇 개가 한 창씩 튀는 값(서울로 Y15w 125 · 60)을 「감」으로 치지 않는다"""
            return any(g[k] and g[k + 1] for k in range(len(g) - 1))

        i = 0
        while i < len(ser):
            if not stop[i]:
                i += 1
                continue
            j = i
            while j < len(ser) and stop[j]:
                j += 1
            if j - i >= STOP_RUN and 이어감(go[:i]) and 이어감(go[j:]):   # 걸음 k = 컷 첫 장에서 FLOW_EDGE + k번째 장 → 다음 장
                return round((FLOW_EDGE + i * STEP_WIN) / FPS, 2), round((FLOW_EDGE + j * STEP_WIN) / FPS, 2), [None if x is None else round(x, 1) for x in ser]
            i = j
        return None

    def _spin(self):
        """도는 것(한 열 위아래 가로 흐름 반대 + 한 줄 좌우 세로 흐름 반대)이 있는데 그 밖 칸이 거의 안 흐르면 값을 낸다"""
        if len(self.dense) < 3:
            return None
        m = np.mean(self.dense, axis=0) * FPS * (1000.0 / self.dw)      # px/s(화면 너비 1000 기준)
        dx, dy = m[..., 0], m[..., 1]
        cols = {c for c in range(self.gx) for r1 in range(self.gy) for r2 in range(r1 + 1, self.gy)
                if dx[r1, c] * dx[r2, c] < 0 and min(abs(dx[r1, c]), abs(dx[r2, c])) >= ROT_MIN}
        if not cols:
            return None
        c0, c1 = max(0, min(cols) - 1), min(self.gx, max(cols) + 2)
        flip = any(dy[r, a] * dy[r, b] < 0 and min(abs(dy[r, a]), abs(dy[r, b])) >= ROT_MIN / 2
                   for r in range(self.gy) for a in range(c0, c1) for b in range(a + 1, c1))
        rest = np.ones((self.gy, self.gx), bool)
        rest[:, c0:c1] = False
        if not flip or not rest.any():
            return None
        bg = np.hypot(dx[rest], dy[rest])
        bg90 = float(np.percentile(bg, 90))
        if bg90 >= BG_MAX:
            return None
        return {"도는열": [min(cols), max(cols)], "바탕90": round(bg90, 1), "바탕가운데": round(float(np.median(bg)), 1),
                "도는칸가로": [round(float(x), 0) for x in dx[:, min(cols)]]}


def measure_flow(path, segs, w, h, pre=None):
    """컷마다 FlowCut — 긴 변 1000 회색 장을 한 번만 풀어(24fps) 컷 앞뒤 2장을 빼고 잰다 → (걸림, 알림).
    segs는 차례대로 겹치지 않는 (첫 장, 끝 장) 줄이다. 받은 뒤 검사(tools/받은뒤검사.py)는 판의 쓰는 구간만 준다(11-16).
    pre는 풀기 앞에 거는 ffmpeg 거르개다(받은 뒤 검사가 편집 창으로 자르는 crop) — 그때 w · h는 자른 크기다. 재는 법은 같다.
    풀기는 마지막 덩이의 끝 장에서 멈춘다 — 판 뒤의 버리는 구간까지 풀다가 읽기를 끊으면 ffmpeg가 「Broken pipe」를 쏟는다."""
    W, H = fit_size(w, h, FLOW_LONG)
    last = max((b for _a, b in segs), default=0)
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-an", "-vf", (f"{pre}," if pre else "") + f"fps={FPS:g},scale={W}:{H}",
                             "-frames:v", str(max(1, last)), "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
    size = W * H
    hits, notes, i = [], [], 0
    try:
        for a, b in segs:
            lo, hi = a + FLOW_EDGE, b - FLOW_EDGE
            fc = FlowCut(W, H) if (hi - lo) / FPS >= FLOW_MIN_SEC else None
            while i < b:
                raw = proc.stdout.read(size)
                if len(raw) < size:
                    break
                if fc is not None and lo <= i < hi:
                    fc.add(np.frombuffer(raw, np.uint8).reshape(H, W))
                i += 1
            if fc is not None and fc.n >= 4:
                hs, note = fc.judge(round(a / FPS, 2), round(b / FPS, 2))
                hits += hs
                notes.append(note)
    finally:
        proc.stdout.close()
        proc.wait()
    return hits, notes


def quiet_runs(db):
    """조용구간 — 0.25초 칸 dB 줄 → (큰 소리 기준 dB, [(시작 칸, 끝 칸, 그 자리 평균 dB)] 긴 순). 앞 0.5초와 끝 3초(끝소리가 본다)는 뺀다.
    1초 창(칸 넷의 평균 전력)으로 다듬어 말 사이 짧은 숨 · 한 번 튄 효과음에 자리가 끊기지 않게 한다. 몸통이 QUIET_SEC보다 짧으면 (None, [])"""
    a, b = 2, len(db) - int(END_SEC * 4)
    if b - a < QUIET_SEC * 4:
        return None, []
    ref = float(np.percentile(db[a:b], QUIET_REF_PCT))
    pw = 10 ** (np.asarray(db, np.float64) / 10)
    runs, s = [], -1
    for i in range(a, b + 1):
        lo = max(0, i - 2)
        q = i < b and 10 * math.log10(float(pw[lo:lo + 4].mean()) + 1e-12) < ref - QUIET_DB
        if q and s < 0:
            s = i
        elif not q and s >= 0:
            runs.append((s, i, round(10 * math.log10(float(pw[s:i].mean()) + 1e-12), 1)))
            s = -1
    return round(ref, 1), sorted(runs, key=lambda r: r[0] - r[1])


def frame_diffs(small):
    """이웃 장 평균 절대 차이 — dd[i] = |장 i+1 − 장 i|의 평균(회색 0~255). 장마다 따로 빼서 큰 float 사본을 만들지 않는다"""
    return np.fromiter((cv2.norm(a, b, cv2.NORM_L1) / a.size for a, b in zip(small, small[1:])),
                       dtype=np.float32, count=max(0, len(small) - 1))


def frozen_runs(dd, fps, th=FROZEN_DIFF):
    """화면멈춤 — 이웃 장 차이 줄 → [(시작초, 끝초, 끝 화면인가)] 긴 순. dd[s..i−1]이 문턱 아래면 장 s..i가 같은 그림이라
    s/fps부터 (i+1)/fps까지 화면에 머문다. 끝 화면은 영상 끝에서 FROZEN_END 안에 끝나는 멈춤이다"""
    total = (len(dd) + 1) / fps
    out, s = [], -1
    for i in range(len(dd) + 1):
        q = i < len(dd) and dd[i] < th
        if q and s < 0:
            s = i
        elif not q and s >= 0:
            a, b = s / fps, (i + 1) / fps
            out.append((round(a, 2), round(b, 2), total - b < FROZEN_END))
            s = -1
    return sorted(out, key=lambda r: r[0] - r[1])


def merged_segs(cuts, extra, n):
    """장 차이로 찾은 경계(cuts)에 컷표 경계(extra, 장 번호)를 합친 (첫 장, 끝 장) 줄 — 3장 안은 하나로(찾은 경계가 이긴다).
    컷표가 낡았어도 한 컷이 둘로 나뉠 뿐이다. 흐름 · 첫머리가 함께 쓴다"""
    bs = [0] + [f for f, _, _ in merged_bounds(cuts, extra, n)] + [n]
    return [(bs[k], bs[k + 1]) for k in range(len(bs) - 1)]


말넘김합침장 = 3   # 컷표 경계가 이 장 수 안에서 앞선 경계(찾은 경계 · 먼저 들어간 컷표 경계)를 만나면 그 경계로 합친다


def merged_bounds(cuts, extra, n):
    """merged_segs의 안쪽 경계마다 (장, 자동경계, 원본경계순번) — 원본경계순번은 그 경계로 들어오거나 합쳐진 --컷초의 입력 순번(0부터) 목록이다(GA5 · GA9).
    컷표 경계는 장 순서로 보며, 찾은 경계나 먼저 들어간 컷표 경계와 3장 안이면 버리고 그 순번을 가장 가까운 살아남은 경계(같은 거리면 뒤 경계)에 모은다.
    같은 장에 떨어진 두 컷표 경계는 한 경계에 두 순번이 든다. 2 <= e <= n - 2 밖이라 버린 경계는 어디에도 귀속하지 않는다."""
    auto = set(cuts)
    kept = {c: [] for c in sorted(auto)}
    by_frame = {}
    for i, e in enumerate(extra):
        by_frame.setdefault(e, []).append(i)
    for e in sorted(by_frame):
        if not 2 <= e <= n - 2:
            continue
        near = [c for c in kept if abs(e - c) <= 말넘김합침장]
        if near:
            kept[min(near, key=lambda c: (abs(e - c), -c))].extend(by_frame[e])
        else:
            kept[e] = list(by_frame[e])
    return [(f, f in auto, sorted(set(kept[f]))) for f in sorted(kept)]


def small_camera(small):
    """긴 변 192 장의 카메라 옮김 — 장 i → i+1의 위상 상관 옮김 크기(장당 px). 부른 쌍만 재고 기억한다(첫머리굳음은 걸릴 만한 컷만 묻는다)"""
    memo, win = {}, []

    def shift(i):
        if i not in memo:
            if not win:
                win.append(cv2.createHanningWindow((small.shape[2], small.shape[1]), cv2.CV_32F))
            (dx, dy), _r = cv2.phaseCorrelate(small[i].astype(np.float32), small[i + 1].astype(np.float32), win[0])
            memo[i] = math.hypot(dx, dy)
        return memo[i]
    return shift


def head_freeze(dd, segs, fps, shift, texture=None, th=HEAD_RATIO):
    """첫머리굳음 — 컷마다 경계 다음 HEAD_N장의 움직임 평균을 그 컷 가운데(길이 30~70%)의 평균에 견준다 → [잰 줄](비 낮은 순).
    잰 줄: {"a", "b", "비", "첫머리", "가운데", "카메라": [첫머리, 뒤] 또는 None, "걸림": bool}. shift(i)는 장 i → i+1의 카메라 옮김(장당 px),
    texture(i)는 장 i의 결(회색 표준편차)이다 — 시험은 고정 자료의 값을 넣는다.
    장 움직임은 이웃 장 차이 dd에서 두 장 안의 큰 값(max(dd[i], dd[i+1]))이다 — 한 그림을 두 장씩 쓰는 판(초당 12장, 서울로 H1 · E08 · 고친 R06k)은
    장 차이가 0과 값을 번갈아 내 평균이 반으로 꺼진다. 비가 th 아래인 컷만 카메라를 재서, 카메라가 서 있다가 출발하는 컷은 걸지 않는다 —
    가운데나 첫머리 바로 뒤 HEAD_NEXT장 가운데 큰 쪽의 카메라(가운데 값)가 HEAD_CAM 위이고 첫머리 카메라가 그 절반 아래(서울로 Q02 난간 접사).
    재지 않는 컷: 영상 맨 앞 덩이(0초 — 경계가 아니다. SNS 최종본 두 편의 첫 장면 사진 · 손가락이 거기서 걸렸다), 첫머리가 결 없는 한 색인 컷
    (검은 화면에서 밝아지는 첫머리 — 포트폴리오 p6 · rs), 장이 모자라거나 가운데가 아예 서 있는 컷"""
    s = np.maximum(dd[:-1], dd[1:]) if len(dd) > 1 else np.zeros(0, np.float32)
    out = []
    for a, b in segs:
        L = b - a
        if a == 0 or L / fps <= HEAD_MIN_SEC:
            continue
        lo, hi = a + int(L * HEAD_MID[0]), a + int(math.ceil(L * HEAD_MID[1])) - 1
        if a + HEAD_N > len(s) or hi > len(s) or hi - lo < 2:
            continue
        hm, mm = float(s[a:a + HEAD_N].mean()), float(s[lo:hi].mean())
        if mm <= 0 or (texture is not None and float(np.mean([texture(i) for i in range(a, a + HEAD_N)])) < HEAD_FLAT):
            continue
        r = hm / mm
        row = {"a": a, "b": b, "비": round(r, 2), "첫머리": round(hm, 2), "가운데": round(mm, 2), "카메라": None, "걸림": False}
        if r < th:
            ch = float(np.mean([shift(i) for i in range(a, a + HEAD_N)]))
            nx = range(a + HEAD_N, min(a + HEAD_N + HEAD_NEXT, b - 1))
            cm = max(float(np.median([shift(i) for i in range(lo, hi)])), float(np.median([shift(i) for i in nx])) if len(nx) >= 4 else 0.0)
            row["카메라"] = [round(ch, 2), round(cm, 2)]
            row["걸림"] = not (cm >= HEAD_CAM and ch < cm / 2)
        out.append(row)
    return sorted(out, key=lambda x: x["비"])


def speech_runs(probs, hop=0.032, th=SPEECH_TH, join=SPEECH_JOIN, min_speech=0.1, digits=2):
    """말 확률 줄(칸 hop초) → 말 구간 [(시작초, 끝초)] 시간 순. 확률이 th 위면 들어가고 th−0.15 아래로 내려가면 나온다.
    join초보다 짧은 쉼은 한 말로 잇고, min_speech초보다 짧은 조각은 버린다. 시각은 소수 digits자리로 내고, digits=None이면 반올림하지 않는다 —
    말넘김은 반올림 전 시각을 0.45초 문턱에 견준다(0.704초 말끝이 0.70으로 잘려 0.454초 넘김이 빠지지 않게, GB6). 표시 글만 둘째 자리다"""
    out_th = th - 0.15
    runs, on, s = [], False, 0
    for i, p in enumerate(probs):
        if not on and p >= th:
            on, s = True, i
        elif on and p < out_th:
            runs.append([s * hop, i * hop])
            on = False
    if on:
        runs.append([s * hop, len(probs) * hop])
    merged = []
    for a, b in runs:
        if merged and a - merged[-1][1] < join:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    keep = [(a, b) for a, b in merged if b - a >= min_speech]
    return keep if digits is None else [(round(a, digits), round(b, digits)) for a, b in keep]


def _power_db(db, a, b):
    """0.25초 칸 dB 줄에서 a~b초 칸들의 전력 평균 dB(칸이 없으면 None)"""
    seg = np.asarray(db[max(0, int(math.floor(a * 4))): max(int(math.floor(a * 4)) + 1, int(math.ceil(b * 4)))], np.float64)
    return round(10 * math.log10(float(np.mean(10 ** (seg / 10))) + 1e-12), 1) if len(seg) else None


def speech_table(runs, db, dur, gap=SPEECH_GAP):
    """말 구간 · 0.25초 칸 dB → {말dB, 말없는자리, 첫말초, 꼬리}. 말dB는 말 구간 길이로 무게를 준 전력 평균이고, 「말보다」는 그 자리가
    말보다 몇 dB 작은가다. 말 없는 자리는 gap초 넘는 말 사이(시간 순), 꼬리는 마지막 말 끝부터 영상 끝까지다. 말이 없으면 None"""
    lv_of = [(b - a, _power_db(db, a, b)) for a, b in runs]
    lv_of = [(w_, v) for w_, v in lv_of if v is not None and w_ > 0]
    if not runs or not lv_of:
        return None
    w = np.array([w_ for w_, _ in lv_of], np.float64)
    lv = np.array([v for _, v in lv_of], np.float64)
    speech = round(10 * math.log10(float(np.sum(w * 10 ** (lv / 10)) / w.sum()) + 1e-12), 1)

    def row(a, b):
        d = _power_db(db, a, b) if b - a >= 0.25 else None
        return {"초": round(a, 2), "끝초": round(b, 2), "길이초": round(b - a, 2), "dB": d, "말보다": round(speech - d, 1) if d is not None else None}

    gaps = [row(runs[i][1], runs[i + 1][0]) for i in range(len(runs) - 1) if runs[i + 1][0] - runs[i][1] > gap]
    return {"말dB": speech, "말없는자리": gaps, "첫말초": runs[0][0], "꼬리": row(runs[-1][1], max(dur, runs[-1][1]))}


def line_db(x, a, b, sr=16000):
    """16kHz 소리의 a~b초 전력 평균 dB(표본이 모자라면 None)"""
    seg = np.asarray(x[int(a * sr): int(b * sr)], np.float64)
    return round(10 * math.log10(float(np.mean(seg * seg)) + 1e-12), 1) if len(seg) >= 16 else None


def quiet_lines(rows, th=LINE_QUIET_DB, span=None):
    """받아쓰기 줄 [{초, 끝초, dB, …}] → (줄 크기 가운데 dB, 그보다 th dB 넘게 작은 줄 — 「가운데보다」를 붙여 작은 순).
    LINE_MIN_SEC보다 짧은 줄과 dB가 없는 줄은 빼고, span(VAD 첫 말초, 마지막 말 끝초)이 있으면 그 0.5초 밖 줄도 뺀다 — 받아쓰기는 말 없는
    끝 · 음악에서 「감사합니다」 같은 줄을 지어낸다(없는판결 60.0~62.0초). 남은 줄이 셋보다 적으면 (None, [])다(대사 한 줄만 작음 — 흠 장부 「소리」 · 11-16).
    받아쓰기가 있어야 잰다: VAD는 이 사이로 하는 작은 말을 놓친다(머리말 「말」). 부르는 쪽은 줄 끝을 소리 길이로 잘라 dB를 잰다"""
    lo, hi = (span[0] - 0.5, span[1] + 0.5) if span else (-math.inf, math.inf)
    use = [r for r in rows if r.get("dB") is not None and r["끝초"] - r["초"] >= LINE_MIN_SEC and r["끝초"] >= lo and r["초"] <= hi]
    if len(use) < 3:
        return None, []
    med = round(float(np.median([r["dB"] for r in use])), 1)
    low = [{**r, "가운데보다": round(med - r["dB"], 1)} for r in use if med - r["dB"] > th]
    return med, sorted(low, key=lambda r: r["dB"])


def speech_text(n):
    """알림 「말」 → 사람이 읽는 줄(--json 없이 부를 때 — 만드는 세션이 「--항목 말」로 표를 본다). 「말」을 재지 않았으면 빈 목록"""
    if not n:
        return []
    if n.get("못잼"):
        return [f"[말 · 못 잼] {n['못잼']}"]
    if n.get("말dB") is None:
        return ["[말] 말이 잡히지 않았다(말 없는 영상이거나 음악 · 노래만)"]
    out = [f"[말] 말 크기 {n['말dB']}dB · 첫 말 {n['첫말초']}초 · 말 없는 자리(1초 넘음) {len(n['말없는자리'])}곳"]
    for g in n["말없는자리"]:
        lv = f" · 말보다 {g['말보다']}dB 작음" if g.get("말보다") is not None else ""
        out.append(f"[말 없는 자리] {g['초']}~{g['끝초']}초 {g['길이초']}초{lv}")
    c = n.get("꼬리")
    if c:
        lv = f" · 말보다 {c['말보다']}dB 작음" if c.get("말보다") is not None else ""
        out.append(f"[마지막 말 뒤 꼬리] {c['초']}~{c['끝초']}초 {c['길이초']}초{lv}")
    return out


# 오류 글은 게시/최종본검사.json(공개 저장소)에 그대로 남는다. 이 PC 사용자 폴더가 든 절대 경로는 파일 이름만 남기고 가린다(GB4).
_PATH_HEAD = (r"(?:(?<!\w)[A-Za-z]:[\\/]|\\{2,}(?=[^\\\s])"
              r"|(?<![\w.:/])/(?:Users|home|tmp|var|private|root|mnt|media|Volumes|opt|srv|run|data|workspace|github)/)")
# 큰따옴표 경로 안의 작은따옴표(O'Connor)와 작은따옴표 경로 안의 큰따옴표(O"Brien)에서 끊기지 않게 따옴표 종류마다 따로 먼저 가린다(GA5)
_DQUOTED_PATH = re.compile(r'(")(' + _PATH_HEAD + r'[^"\r\n]*)"')
_SQUOTED_PATH = re.compile(r"(')(" + _PATH_HEAD + r"[^'\r\n]*)'")
# 따옴표 없는 경로 — 가운데 마디는 공백을 품을 수 있다(C:\Users\홍 길동\…, Sample Person). 마지막 구분자 뒤 공백 없는 조각까지를 경로로 보고,
#   마디는 줄끝 · 닫는 괄호 · 쉼표 · 쌍반점 · 큰따옴표 · Windows 이름에 못 쓰는 글자(: < > | * ?)와 다음 경로 머리(공백 뒤)를 넘지 않는다(GA8 · CA1).
#   이름 안의 작은따옴표(/home/O'Connor/…)에서는 멈추지 않는다. 핵심 방어는 error_text의 허용 목록이고 이 정규식은 이중 방어다
_SEG_CHAR = r'(?:(?!\s+' + _PATH_HEAD + r')[^\\/\r\n"),;:<>|*?])'
_BARE_PATH = re.compile(_PATH_HEAD + r'(?:' + _SEG_CHAR + r'*[\\/])*' + r'[^\s\\/"),;:<>|*?]*')


def _path_tail(path):
    name = [part for part in re.split(r"[\\/]+", path) if part]
    return "<경로>" + (f"/{name[-1]}" if len(name) > 1 else "")


def mask_paths(text):
    """오류 글의 절대 경로(Windows 드라이브 · UNC · /Users · /home · /tmp 따위)를 「<경로>/파일 이름」으로 바꾼다."""
    if isinstance(text, OSError):   # 예외의 filename · filename2부터 이름만 남긴다 — str()은 repr로 감싸 역슬래시를 겹쳐 쓴다
        message = str(text)
        for name in (text.filename, text.filename2):
            try:
                name = os.fsdecode(name) if name is not None else None
            except TypeError:
                name = None
            if name:
                message = message.replace(repr(name), repr(_path_tail(name))).replace(name, _path_tail(name))
        text = message
    text = str(text)
    for quoted in (_DQUOTED_PATH, _SQUOTED_PATH):
        text = quoted.sub(lambda m: m.group(1) + _path_tail(m.group(2)) + m.group(1), text)

    def bare(m):
        path = m.group(0)
        kept = path.rstrip("']}")   # 짝 잃은 닫는 따옴표 · 괄호는 경로 밖으로 돌려준다
        return _path_tail(kept) + path[len(kept):]
    return _BARE_PATH.sub(bare, text)


def mask_paths_in(value):
    """알림 · 못잼 줄 안의 모든 글자 값에 mask_paths를 건다(숫자 · 참거짓은 그대로)."""
    if isinstance(value, str):
        return mask_paths(value)
    if isinstance(value, list):
        return [mask_paths_in(v) for v in value]
    if isinstance(value, dict):
        return {k: mask_paths_in(v) for k, v in value.items()}
    return value


class SafeError(RuntimeError):
    """이 도구가 직접 지은 글만 담는 예외 — 외부 원문이 없어 error_text가 글을 싣는다(경로는 그래도 가린다)."""


def _base_name(name):
    """예외의 filename에서 드라이브 · 폴더를 모두 떼고 파일 이름만. 못 읽으면 None"""
    try:
        name = os.fsdecode(name) if name is not None else None
    except TypeError:
        return None
    if not name:
        return None
    parts = [p for p in re.split(r"[\\/]+", str(name)) if p and not re.fullmatch(r"[A-Za-z]:", p)]
    return parts[-1] if parts else None


def error_text(e, limit=200):
    """외부 예외 → 공개 기록에 실어도 되는 글. 원문 str(e)는 싣지 않고 허용한 조각만 잇는다(GA8 · CA1):
    형 이름 · ImportError.name(모듈 이름) · OSError의 errno/winerror · filename의 파일 이름(폴더 · 드라이브 없이).
    예: ModuleNotFoundError: no faster_whisper · FileNotFoundError: [Errno 2] <경로>/silero_vad_v6.onnx · NoSuchFile"""
    name = type(e).__name__
    if isinstance(e, SafeError):
        return f"{name}: {mask_paths(str(e))}"[:limit]
    detail = []
    module = getattr(e, "name", None) if isinstance(e, ImportError) else None
    if isinstance(module, str) and re.fullmatch(r"[A-Za-z_][\w.]*", module):
        detail.append(f"no {module}")
    if isinstance(e, OSError):
        winerror = getattr(e, "winerror", None)
        if isinstance(winerror, int):
            detail.append(f"[WinError {winerror}]")
        elif isinstance(e.errno, int):
            detail.append(f"[Errno {e.errno}]")
        for filename in (e.filename, e.filename2):
            base = _base_name(filename)
            if base:
                detail.append(_path_tail("x/" + base))
    return (f"{name}: {' '.join(detail)}" if detail else name)[:limit]


def load_vad():
    if os.environ.get("SYNK_말시각") == "끔":
        return None, "SYNK_말시각=끔"
    try:
        from faster_whisper.vad import get_vad_model
        return get_vad_model(), None
    except Exception as e:  # noqa: BLE001 — 패키지가 없는 PC · CI
        return None, f"faster-whisper VAD를 못 불렀다({error_text(e, 400)})"[:200]


NO_AUDIO_TRACK = "소리 줄기 없음"
SHORT_VAD_AUDIO = "VAD로 잴 소리 줄기 없음(32ms 미만)"


def vad_probs(path, model=None, *, timeline=False, previous=None):
    """영상 소리 → silero VAD v6의 32ms 칸별 말 확률. 모델은 한 번만 연다."""
    if model is None:
        model, why = load_vad()
        if model is None:
            return None, why
    # 컷은 컨테이너 시작부터 센다. 늦게 시작한 말 줄기의 빈 시간도 PCM에 넣는다. 기존 말 크기 표는 종전의 PCM 기준이다.
    align = ["-af", "aresample=16000:async=1:min_hard_comp=0.001:first_pts=0"] if timeline else []
    try:
        result = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", *align, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    except OSError as e:
        return None, f"ffmpeg로 소리를 풀지 못했다({type(e).__name__})"
    if result.returncode:
        if audio_indices(path) == []:
            return None, NO_AUDIO_TRACK
        return None, f"ffmpeg로 소리를 풀지 못했다(종료 {result.returncode})"
    x = np.frombuffer(result.stdout, np.float32)
    if len(x) < 512:
        return None, SHORT_VAD_AUDIO
    # 같은 실행의 두 시계에서 디코딩한 PCM이 일치할 때만 먼저 얻은 확률을 재사용한다.
    if previous is not None:
        pcm_digest = hashlib.sha256(result.stdout).digest()
        if pcm_digest in previous:
            return previous[pcm_digest], None
    try:
        probs = np.asarray(model(np.pad(x, (0, 512 - len(x) % 512))), np.float32).ravel()
    except Exception as e:  # noqa: BLE001
        return None, f"VAD 실패({error_text(e, 400)})"[:200]
    if previous is not None:
        previous[pcm_digest] = probs
    return probs, None


def file_sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def audio_indices(video):
    """빈 목록은 오디오 트랙이 없음을 확인한 경우다. 조회 실패는 다시 잴 수 있게 구별한다."""
    try:
        probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                                "-of", "json", str(video)], capture_output=True)
        if not probe.returncode:
            streams = json.loads(probe.stdout)["streams"]
            if isinstance(streams, list):
                return [track["index"] for track in streams]
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def audio_matches_video_clock(video, stream_index=None):
    """PCM 시각의 원본 트랙을 확인한다. 어느 트랙인지 알 수 없으면 모든 음성 트랙의 시각이 맞아야 한다."""
    indices = audio_indices(video) or []
    if stream_index is not None:
        if type(stream_index) is not int or stream_index not in indices:
            return False
        indices = [stream_index]
    for index in indices:
        # 정수 PTS의 단위를 1/표본율로 정해, FFmpeg 출력 글자의 소수점 정밀도에 기대지 않는다.
        result = subprocess.run(["ffmpeg", "-v", "info", "-hide_banner", "-nostats", "-i", str(video),
                                 "-map", f"0:{index}", "-af", "asettb=1/sr,ashowinfo", "-f", "null", "-"], capture_output=True)
        if result.returncode:
            return False
        elapsed = 0.0
        for match in re.finditer(rb"\[Parsed_ashowinfo_[^]]*\] n:\d+ pts:(\S+) pts_time:\S+.*? rate:(\d+) nb_samples:(\d+)", result.stderr):
            pts, rate, samples = map(int, match.groups())
            if rate <= 0 or abs(pts / rate - elapsed) > 0.002:
                return False
            elapsed += samples / rate
        if elapsed == 0:
            return False
    return bool(indices)


TRANSCRIPT_FIELDS = ("segments", "words", "word_segments")
TRANSCRIPT_BINDING = ("source", "source_sha256", "timebase", "audio_stream_index")
TIMING_FIELDS = {"start", "end", "s", "e", "type", *TRANSCRIPT_BINDING}


def lexical_row(row):
    return isinstance(row, dict) and row.get("type") in (None, "word", "token", "pronunciation")


def marked_word(row):
    return lexical_row(row) and any(isinstance(row.get(k), str) and row[k].strip() for k in ("word", "w"))


def word_group(row):
    return isinstance(row, dict) and isinstance(row.get("words"), list) and (bool(row["words"]) or not marked_word(row))


def speech_group(row):
    return word_group(row) and (lexical_row(row) or row.get("type") in ("segment", "transcription", "utterance", "sentence", "speech"))


def segment_row(row):
    """구간 전체의 시작·끝을 한 어절의 시각으로 쓰지 않는다."""
    if not isinstance(row, dict):
        return False
    if word_group(row):
        return True
    return not marked_word(row) and ("words" in row or (isinstance(row.get("text"), str) and
                                    (isinstance(row.get("tokens"), list) or ("seek" in row and "id" in row))))


def word_interval(row):
    # words 안의 text 어절도 tokens를 가질 수 있다. 구간의 id/seek 또는 하위 어절 목록은 구간 전체 시각이다.
    if not lexical_row(row):
        return None
    explicit_word = marked_word(row)
    if "words" in row and not (explicit_word and row["words"] in (None, [])):
        return None
    if not explicit_word:
        if "id" in row and "seek" in row:
            return None
        if not isinstance(row.get("text"), str) and not row.keys() <= TIMING_FIELDS:
            return None
    try:
        start, end = row.get("start", row.get("s")), row.get("end", row.get("e"))
        if isinstance(start, bool) or isinstance(end, bool):
            return None
        start, end = float(start), float(end)
    except (TypeError, ValueError, OverflowError):
        return None
    return (start, end) if 0 <= start < end and math.isfinite(end) else None


def has_nested_words(row):
    # 장면 키워드 문자열이나 비발화 시간표는 구간 전사가 아니다.
    return speech_group(row) and any(marked_word(w) or word_interval(w) for w in row["words"])


def flat_word_shape(row):
    if not lexical_row(row) or segment_row(row):
        return False
    if marked_word(row) or word_interval(row):
        return True
    return isinstance(row.get("text"), str) and bool(row.keys() & {"start", "s"}) and bool(row.keys() & {"end", "e"})


# 한 영상의 메타데이터 이름이다. 같은 이름의 영상을 모음에 넣을 때는 전체 파일명이나 독립된 전사 객체로도 표시할 수 있다.
TRANSCRIPT_SCALARS = {*TRANSCRIPT_BINDING, "text", "language", "duration", "task"}
TRANSCRIPT_TABLES = {"chapters", "pauses", "speakers", "speaker_segments", "tokens", "language_probs",
                     "audio", "cuts", "scenes", "metadata", "prompt", "nonspeech_sections", "silences", "diarization", "warnings"}
TRANSCRIPT_RESERVED = {*TRANSCRIPT_FIELDS, *TRANSCRIPT_SCALARS, *TRANSCRIPT_TABLES}
MEDIA_SUFFIXES = (".mp4", ".mov", ".mkv", ".webm", ".m4v")


def media_name(name):
    """JSON 안의 경로 구분자를 받아들이고 파일 이름은 실행 환경의 파일 시스템과 같은 기준으로 비교한다."""
    return os.path.normcase(name.replace("\\", "/").rsplit("/", 1)[-1])


def valid_digest(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-fA-F]{64}", value) is not None


def rebind_transcript_name(record, old_name, current_name):
    """지문으로 확인한 이름 변경을 선택된 전사와 그 안에서 같은 원본을 반복한 행에만 적용한다."""
    if not isinstance(record, dict):
        return record
    result = record
    if isinstance(record.get("source"), str) and media_name(record["source"]) == old_name:
        result = {**result, "source": current_name}
    for field in TRANSCRIPT_FIELDS:
        if isinstance(record.get(field), list):
            result = {**result, field: [rebind_transcript_name(row, old_name, current_name) for row in record[field]]}
    return result


def time_claim(record):
    return {key: record[key] for key in ("timebase", "audio_stream_index") if record.get(key) is not None}


def compatible_clocks(first, second):
    return all(type(first[k]) is type(second[k]) and first[k] == second[k] for k in first.keys() & second.keys())


class TranscriptSource:
    """한 영상의 원본·시간 검증을 전사, 구간, 어절에 똑같이 적용한다. 실제 미디어 검사는 호출 안에서 재사용한다."""

    def __init__(self, video):
        self.video = video
        self.name = media_name(video.name)
        self.media_suffixes = {*MEDIA_SUFFIXES, video.suffix.lower()} - {""}
        self.sha256 = None
        self.pcm_clocks = {}
        self.tracks = None

    def digest(self):
        if self.sha256 is None:
            self.sha256 = file_sha256(self.video)
        return self.sha256

    def previous_name(self, record):
        declared = record.get("source")
        if isinstance(declared, str):
            name = media_name(declared)
            if name != self.name and Path(name).suffix.lower() in self.media_suffixes:
                return name
        return None

    def problem(self, record, *, check_default=False, allow_track_choice=False):
        name, digest = record.get("source"), record.get("source_sha256")
        if name not in (None, "") and (not isinstance(name, str) or media_name(name) != self.name):
            return "낱말 자료의 원본 이름이 영상과 다르다"
        if digest is not None and str(digest).lower() != self.digest():
            return "낱말 자료의 원본 지문이 영상과 다르다"
        base, track = record.get("timebase"), record.get("audio_stream_index")
        if track is not None and (type(track) is not int or track < 0):
            return "낱말 자료의 음성 트랙 번호가 올바르지 않다"
        if base == "video":
            if track is not None:
                if self.tracks is None:
                    self.tracks = audio_indices(self.video) or []
                if track not in self.tracks:
                    return "낱말 자료가 가리키는 음성 트랙이 영상에 없다"
            return None
        if base not in (None, "pcm"):
            return "낱말 시각이 영상 재생 시각과 일치하는지 확인할 수 없다"
        if allow_track_choice and base == "pcm" and track is None:
            # 트랙을 좁히지 않은 PCM 선언은 같은 PCM의 특정 트랙으로 구체화할 수 있다.
            return None
        if check_default or base is not None or track is not None:
            if track not in self.pcm_clocks:
                self.pcm_clocks[track] = audio_matches_video_clock(self.video, track)
            if not self.pcm_clocks[track]:
                return "낱말 시각이 영상 재생 시각과 일치하는지 확인할 수 없다"
        return None

    def foreign_row(self, row):
        """형식이 온전한 출처 표시가 모두 다른 영상이면 그 행을 제외한다."""
        matches = []
        name, digest = row.get("source"), row.get("source_sha256")
        if name not in (None, ""):
            if not isinstance(name, str) or not Path(name).suffix:
                return False
            matches.append(media_name(name) == self.name)
        if digest is not None:
            if not valid_digest(digest):
                return False
            matches.append(digest.lower() == self.digest())
        return bool(matches) and not any(matches)

    class Scope:
        def __init__(self):
            self.declared = {}  # 모든 상위 시계와의 충돌을 검사한다.
            self.trusted = {}   # 이 영상에 귀속된 시계만 낱말 시각에 적용한다.
            self.attested = False
            self.problem = None
            self.usable = False

    def scope(self, record, automatic, parent=None, *, independent=False):
        parent = parent or self.Scope()
        result = self.Scope()
        clock = time_claim(record)
        digest = record.get("source_sha256")
        result.attested = not automatic or digest is not None or (parent.attested and not independent)
        result.declared = {**parent.declared, **clock}
        # 미정렬 부모의 지문과 무지문 자식의 시계만 조합해 자동 자료를 신뢰하지 않는다.
        clock_attested = not automatic or digest is not None or (parent.usable and not independent)
        result.trusted = {**parent.trusted, **clock} if clock_attested else parent.trusted
        result.problem = parent.problem
        if not compatible_clocks(parent.declared, clock):
            result.problem = "낱말 자료의 상위 항목과 하위 항목이 서로 다른 재생 시각 기준 또는 음성 트랙을 선언한다"
        if not result.problem:
            validation = result.trusted if result.attested else result.declared
            if "audio_stream_index" in validation and "timebase" not in validation:
                # 트랙만 지정하면 우선 존재를 확인한다. PCM 정렬은 실제로 쓸 시계가 정해졌을 때 검사한다.
                validation = {**validation, "timebase": "video"}
            result.problem = self.problem({**record, **validation}, allow_track_choice=True)
        if result.attested and not result.problem:
            result.usable = self.problem(result.trusted, check_default=True) is None
        return result

    def checked_rows(self, rows, scope, automatic, dur, field, sequence=None):
        """타편으로 확인된 행만 빼고, 소유자나 시계가 불명인 실제 어절이 있으면 그 자료를 보류한다."""
        checked, unsafe = [], False
        for row in rows:
            if not isinstance(row, dict):
                checked.append(None)
                continue
            group = speech_group(row)
            if (not lexical_row(row) and not group) or self.foreign_row(row):
                if field != "group":
                    checked.append({"words": []})  # 평평한 목록에서는 떨어진 두 말을 잇지 않는다.
                continue
            child = self.scope(row, automatic, scope) if any(k in row for k in TRANSCRIPT_BINDING) else scope
            if group:
                words, unsafe_group = self.checked_rows(row["words"], child, automatic, dur, "group", sequence)
                checked.append({**row, "words": words})
                unsafe |= unsafe_group
                continue
            span = word_interval(row) if field != "segments" else None
            if span and span[0] < dur:
                unsafe |= not child.usable
                if sequence is not None:
                    # 같은 말을 여러 번 할 수 있어, 원래 차례와 각 어절의 시작·끝까지 대조한다.
                    label = next((row[k].strip().casefold() for k in ("word", "w", "text")
                                  if isinstance(row.get(k), str) and row[k].strip()), None)
                    sequence.append((label, span) if label or child.usable else None)
            if child.usable:
                checked.append(row)
            elif field != "group":
                checked.append({"words": []})
        return checked, unsafe


def segment_document(data, source, dur, automatic):
    """구간 배열에 독립 어절까지 섞였으면 그 어절이 미정렬이어도 어느 편인지 추측하지 않는다."""
    rows = data.get("segments")
    if not isinstance(rows, list):
        return False
    length = data.get("duration")
    if (isinstance(data.get("text"), str) and isinstance(data.get("language"), str) and data["language"].strip()
            and type(length) in (int, float) and 0 < length < math.inf):
        return True
    if any(flat_word_shape(row) for row in rows):
        return False
    rows, _ = source.checked_rows(rows, source.scope(data, automatic), automatic, dur, "segments")
    return any(word_group(row) and any((span := word_interval(w)) and span[0] < dur for w in row["words"]) for row in rows)


def transcript_array(rows, field=None, *, structured=False):
    """구간 전체의 시각과 구간 안의 어절을 구별한다. 명시된 어절 필드에서는 text·tokens 어절도 허용한다."""
    if field == "segments" and structured and not any(marked_word(row) for row in rows):
        return {"segments": rows}
    if field not in ("words", "word_segments"):
        rows = [None if segment_row(row) and not word_group(row) else row for row in rows]
    return {"words": rows}


def transcript_setting(item):
    return isinstance(item, dict) and item.get("type") in ("prompt", "config", "configuration", "metadata", "provenance")


def collection_word_shape(key, row, structured):
    """모음의 낱말 배열인지 판별한다. 예약 키에는 부가 정보와 구분할 수 있는 낱말 표식이 필요하다."""
    if key not in TRANSCRIPT_SCALARS and has_nested_words(row):
        return True
    if not lexical_row(row):
        return False
    if key in TRANSCRIPT_SCALARS:
        return marked_word(row) or ("text" in row and word_interval(row) is not None)
    if key in TRANSCRIPT_TABLES:
        return marked_word(row) or (key == "audio" and "title" not in row
                                    and isinstance(row.get("text"), str) and word_interval(row) is not None)
    if "word" in row or "w" in row:
        return True
    if "text" in row and "title" not in row:
        return not structured or word_interval(row) is not None
    return row.keys() <= TIMING_FIELDS and word_interval(row) is not None


def transcript_title(key, item, *, structured):
    """일반 영상 이름과 구조가 확인되는 이름별 전사만 찾는다. 화자 이름표와 장면 설명도 사전이나 목록일 수 있다."""
    if key.lower().endswith(MEDIA_SUFFIXES):
        return True
    if isinstance(item, dict):
        declared = item.get("source")
        media_ref = isinstance(declared, str) and Path(declared).suffix.lower() in MEDIA_SUFFIXES
        digest = item.get("source_sha256")
        has_digest = valid_digest(digest)
        has_origin = media_ref or has_digest
        # 원본·지문만 있는 설정은 이름이 다른 전사로 취급하지 않는다. 이름을 밝힌 경우에는 키와 대조한다.
        owner_declaration = (os.path.normcase(key) == Path(media_name(declared)).stem if media_ref
                             else has_digest and not declared)
        if owner_declaration and (key not in TRANSCRIPT_TABLES or key == "prompt"):
            return True
        fields = [k for k in TRANSCRIPT_FIELDS if k in item]
        if key not in TRANSCRIPT_TABLES or has_origin:
            return bool(fields) or (isinstance(item.get("text"), str) and item.get("type") in
                                    (None, "transcript", "transcription", "speech", "segment", "utterance", "sentence"))
        return any(isinstance(item[k], list) and any(
            marked_word(r) or word_interval(r) or has_nested_words(r) for r in item[k]
        ) for k in fields)
    if not isinstance(item, list) or key in TRANSCRIPT_FIELDS:
        return False
    return any(collection_word_shape(key, row, structured) for row in item)


def named_transcript_entry(key, value, binding, source_info, structured):
    """영상 이름으로 고른 전사의 형식을 풀고, 같은 영상에 속하는 상위 선언을 돌려준다."""
    if not isinstance(value, (list, dict)) or transcript_setting(value):
        return None, {}
    if isinstance(value, list):
        value = transcript_array(value, key, structured=structured)
        if key in TRANSCRIPT_FIELDS:
            # 예약 필드에 붙은 출처와 시각 선언은 그 목록과 한 벌이다.
            return {**value, **binding}, {}

    parent = binding
    source, digest = binding.get("source"), binding.get("source_sha256")
    old_name = source_info.previous_name(value)
    child_digest = value.get("source_sha256")
    if old_name and isinstance(child_digest, str) and child_digest.lower() == source_info.digest():
        video = source_info.video
        value = rebind_transcript_name(value, old_name, video.name)
        # 부모도 같은 옛 이름과 자기 지문을 가질 때만 그 시계를 물려준다.
        if (isinstance(source, str) and media_name(source) == old_name
                and isinstance(digest, str) and digest.lower() == source_info.digest()):
            parent = {**binding, "source": video.name}

    # 새 지문이 있는 자식에는 같은 이름으로 다시 렌더한 이전 판의 시계를 물려주지 않는다.
    digest_matches = digest.lower() == source_info.digest() if valid_digest(digest) else None
    if child_digest is not None and digest_matches is False:
        return value, {}
    parent_name = parent.get("source")
    matches = [] if digest_matches is None else [digest_matches]
    if isinstance(parent_name, str) and Path(parent_name).suffix:
        matches.append(media_name(parent_name) == source_info.name)
    # 검사할 수 있는 출처가 모두 다른 영상인 경우에만 부모를 제외한다.
    return value, {} if matches and not any(matches) else parent


def select_transcript_entry(data, source_info, layout, dur, automatic):
    """고른 한 편의 전사와 그 편에 적용되는 부모 선언을 별도로 돌려준다."""
    video = source_info.video
    if isinstance(data, list):
        return (None if layout == "모음" else transcript_array(data)), {}
    if not isinstance(data, dict):
        return None, {}
    if layout == "단일":
        return data, {}

    video_stem = os.path.normcase(video.stem)
    document = segment_document(data, source_info, dur, automatic)
    names, stems, titles = [], [], set()
    for key, item in data.items():
        if transcript_setting(item):
            continue
        normalized = os.path.normcase(key)
        if normalized == source_info.name:
            names.append(key)
        if normalized == video_stem:
            stems.append(key)
        if transcript_title(key, item, structured=document):
            titles.add(key)
        elif (normalized == video_stem and isinstance(item, dict)
              and (key not in TRANSCRIPT_TABLES or item.keys() <= TRANSCRIPT_SCALARS) and source_info.previous_name(item)):
            # 현재 편 키가 이전 파일명을 가리켜도 이 항목부터 검증한다.
            titles.add(key)
    root = {key: value for key, value in data.items() if key not in titles}
    binding = {key: root[key] for key in TRANSCRIPT_BINDING if key in root}
    source, digest = binding.get("source"), binding.get("source_sha256")
    identified = source not in (None, "") or digest is not None
    if not identified and not document:
        titles.update(key for key, item in data.items() if item == [] and key not in TRANSCRIPT_RESERVED)

    # 전체 파일명이 우선이다. 같은 우선순위에 후보가 여럿이면 어느 편인지 정하지 않는다.
    matches = names or stems
    if len(matches) > 1:
        return None, {}
    stem = matches[0] if matches else video.stem
    value = data.get(stem)
    named_field = ((stem in TRANSCRIPT_SCALARS and isinstance(value, (list, dict)))
                   or (stem in TRANSCRIPT_FIELDS and isinstance(value, dict)))
    if names or layout == "모음" or stem in titles or (matches and named_field):
        return named_transcript_entry(stem, value, binding, source_info, document)
    if stem in data and stem not in TRANSCRIPT_RESERVED and value in (None, [], {}):
        return None, {}
    if titles and not identified:
        return None, {}
    if identified or document:
        return root, {}
    # 예약 이름 둘이 각각 어떤 편의 이름인지, 한 전사의 대체 표현인지 출처 없이 단정할 수 없다.
    # null 자리·토큰·시각 없는 행으로 두 해석 중 하나를 택하지 않는다.
    populated = [key for key in TRANSCRIPT_FIELDS if isinstance(root.get(key), list) and root[key]]
    if len(populated) > 1 or (stem in TRANSCRIPT_FIELDS and stem in root and stem not in populated):
        return None, {}
    if populated == ["segments"]:
        # 어절이 없는 단일 구간도, segments 편의 어절 배열도 명시한 형식으로 읽을 수 있다.
        return None, {}
    return root, {}


def word_groups(rows, flat):
    """구간 목록과 평평한 낱말 목록을 나눈다. 섞인 배열에서도 각 어절은 원래의 줄을 따른다."""
    if not flat:
        for row in rows:
            yield row, False
        return
    pending = []
    for row in rows:
        if word_group(row):
            if pending:
                yield {"words": pending}, True
                pending = []
            yield row, False
        else:
            pending.append(row)
    if pending:
        yield {"words": pending}, True


def _row_time(row, *keys):
    for key in keys:
        value = row.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value >= 0:
            return float(value)
    return None


def word_runs(rows, flat, dur, gaps=None):
    """시각을 배정받은 낱말만 쓴다. 누락된 낱말을 넘어 평평한 자료의 두 줄을 잇지 않는다.
    gaps(목록)를 주면 시각이 빠진 낱말 · 구간 자리에서 VAD로 다시 볼 경계 범위 [왼쪽, 오른쪽]을 반올림 없이 담는다(GA5).
    왼쪽은 바로 앞 시각 있는 낱말의 끝에서 SPEECH_CUT_SEC 안쪽까지 넓히되(그 낱말 도중의 컷은 낱말 판정이 문턱 아래로 넘긴다, GA1 · CA1),
    그 낱말이 속한 연속 발화의 시작보다 앞으로는 가지 않는다 — 문장 끝이나 SPEECH_JOIN 넘는 쉼으로 전사가 이미 끊긴 앞 컷을 VAD 오탐에
    끌어오지 않게(GA2). 앞 낱말이 없으면 구간 시작(없으면 그 앞 낱말 기준 · 0). 오른쪽은 바로 뒤 시각 있는 낱말의 시작(없으면 구간 끝 · 영상 끝)이되,
    옮기지 않은 앞 낱말 끝보다 앞으로 오지 않는다 — 양옆 낱말 시각이 겹쳐도 그 사이 컷을 놓치지 않게(GA2).
    연속 발화 상태는 구간 경계를 넘어 잇는다 — 앞 구간 말이 문장 끝 없이 SPEECH_JOIN 안에 다음 구간으로 이어지면 다음 구간 첫 누락 자리의
    왼쪽도 앞 구간 낱말 기준이다(GA1 · GA4 · CA1). 시각 있는 낱말이 없던 구간 뒤에서는 그 상태를 끊는다.
    자리를 못 정하는 줄이 있으면 gaps에 None을 넣는다(GA2)."""
    runs = []
    timed = 0
    complete = True
    last_end = 0.0
    # 앞 구간에서 넘겨받는 연속 발화 상태 — 구간 경계를 넘는 말도 한 발화로 본다(GA1 · GA4 · CA1)
    prior_span_start, prior_end, prior_sentence_end = None, None, False
    prior_left, prior_raw = 0.0, 0.0   # 구간 시작 시각이 없을 때 쓰는 왼쪽 경계(옮긴 값 · 옮기지 않은 앞 낱말 끝)
    for segment, flat_group in word_groups(rows, flat):
        if not isinstance(segment, dict):
            complete = False
            if gaps is not None:
                gaps.append(None)
            continue
        has_text = bool(str(segment.get("text") or "").strip())
        seg_start, seg_end = _row_time(segment, "start", "s"), _row_time(segment, "end", "e")
        seg_right = seg_end if seg_end is not None else dur
        # 구간 시작의 왼쪽 경계: 앞 구간 말이 문장 끝 없이 SPEECH_JOIN 안에 이어지면 그 발화의 왼쪽 경계를 그대로 잇는다
        if seg_start is None:
            left, raw_left = prior_left, prior_raw
        elif prior_end is not None and not prior_sentence_end and seg_start - prior_end < SPEECH_JOIN:
            left = min(seg_start, max(prior_span_start, prior_end - SPEECH_CUT_SEC))
            raw_left = max(seg_start, prior_end)
        else:
            left, raw_left = seg_start, seg_start

        def reset_prior():
            # 시각 있는 낱말이 없던 구간 — 다음 구간이 낡은 앞 낱말 시각을 끌어오지 않게 끊는다
            nonlocal prior_span_start, prior_end, prior_sentence_end, prior_left, prior_raw
            prior_span_start, prior_end, prior_sentence_end = None, None, False
            prior_left, prior_raw = seg_right, max(seg_right, raw_left)

        if not isinstance(segment.get("words"), list):
            if has_text or segment.get("words") is not None:
                complete = False
                if gaps is not None:
                    gaps.append([min(left, seg_right), max(seg_right, raw_left)])
            reset_prior()
            continue
        if gaps is not None:
            intervals = [word_interval(w) for w in segment["words"]]
            intervals = [iv if iv is not None and iv[0] < dur else None for iv in intervals]
            span_start, prev_end, sentence_end = prior_span_start, prior_end, prior_sentence_end
            any_timed = False
            k = 0
            while k < len(intervals):
                if intervals[k] is not None:
                    start, end = intervals[k]
                    # 연속 발화: 문장 끝 낱말 뒤나 SPEECH_JOIN 넘는 쉼 뒤에서 새로 시작한다
                    if span_start is None or sentence_end or start - prev_end >= SPEECH_JOIN:
                        span_start, prev_end = start, end
                    else:
                        span_start = min(span_start, start)
                        prev_end = max(prev_end, end)
                    word = segment["words"][k]
                    sentence_end = str(word.get("word", word.get("w", word.get("text", "")))).rstrip().endswith((".", "!", "?", "。", "！", "？"))
                    # 왼쪽은 SPEECH_CUT_SEC만큼 옮기고, 오른쪽 끝은 옮기지 않은 앞 낱말 끝을 지킨다 — 양옆 시각이 겹쳐도 그 사이 컷을 놓치지 않게(GA2)
                    left = max(span_start, min(end, prev_end) - SPEECH_CUT_SEC)
                    raw_left = prev_end
                    any_timed = True
                    k += 1
                    continue
                j = k
                while j < len(intervals) and intervals[j] is None:
                    j += 1
                right = intervals[j][0] if j < len(intervals) else seg_right
                gaps.append([min(left, right), max(right, raw_left)])
                k = j
            if not segment["words"] and has_text:
                gaps.append([min(left, seg_right), max(seg_right, raw_left)])
            if any_timed:
                seg_text_end = str(segment.get("text") or "").rstrip().endswith((".", "!", "?", "。", "！", "？"))
                prior_span_start, prior_end, prior_sentence_end = span_start, prev_end, sentence_end or seg_text_end
                prior_left, prior_raw = left, raw_left
            else:
                reset_prior()
        line = []
        new_sentence = True
        for word in segment["words"]:
            interval = word_interval(word)
            if interval is None or interval[0] >= dur:
                complete = False
                if flat_group:
                    new_sentence = True
                continue
            last_end = max(last_end, min(interval[1], dur))
            start, end = interval
            timed += 1
            end = min(end, dur)
            if not new_sentence and (not flat_group or start - line[-1][1] < SPEECH_JOIN):
                line[-1][1] = max(line[-1][1], end)
            else:
                line.append([start, end])
            new_sentence = flat_group and str(word.get("word", word.get("w", word.get("text", "")))).rstrip().endswith((".", "!", "?", "。", "！", "？"))
        if not line and has_text:
            complete = False
        runs.extend(line)
    return runs, timed, complete


def document_runs(entry, dur, source, scope, automatic):
    """시각 오류가 있는 표현은 모든 어절의 글자와 양 끝 시각이 차례로 확인되는 자료로만 바꾼다."""
    best, best_count, best_gaps = [], 0, None
    complete_tables, unchecked_tables = [], []
    for key in TRANSCRIPT_FIELDS:
        rows = entry.get(key)
        if not isinstance(rows, list) or not rows:
            continue
        sequence = []
        rows, unsafe_field = source.checked_rows(rows, scope, automatic, dur, key, sequence)
        if unsafe_field:
            unchecked_tables.append(sequence)
            continue
        flat = key != "segments"
        gaps = []
        runs, count, complete = word_runs(rows, flat, dur, gaps)
        if runs and complete:
            complete_tables.append((runs, sequence))
        if count > best_count:
            best, best_count, best_gaps = runs, count, gaps
    def covers(required, available):
        # 시계를 확인하지 못했고 어절 글자도 없으면 다른 표에서 같은 발화를 식별할 수 없다.
        remaining = iter(available)
        return all(word is not None and word in remaining for word in required)

    for runs, sequence in complete_tables:
        if all(covers(required, sequence) for required in unchecked_tables):
            # 글자와 원시 시각이 같아도 미확인 오디오 시계가 밀려 있으면 별개의 발화일 수 있다.
            return runs, bool(unchecked_tables)
    if unchecked_tables:
        return [], False
    # 온전한 표가 없어 시각이 빠진 낱말이 섞인 표를 쓴다. 빠진 낱말이 컷을 넘는 말이었을 수 있어 낱말만으로 VAD를 생략하지 않는다(GB1).
    # 빠진 자리를 앞뒤 시각으로 특정할 수 있으면 그 자리 목록을 돌려 VAD 보완을 그 자리와 겹치는 경계에만 건다 — 전사가 온전히 확인한 경계에
    # VAD 오탐(0.98초에 끝나고 1.02초에 새로 시작한 두 말을 한 말로 이음)을 덧씌우지 않게(GA2). 특정할 수 없으면 True(모든 경계 보완)
    if not best:
        return best, False
    if best_gaps and all(g is not None for g in best_gaps):
        # 반올림하지 않는다 — 6.1166을 6.117로 올리면 왼쪽 경계가 24fps 136장(5.666667초) 뒤로 밀려 그 컷이 빠진다(GA5)
        return best, [[a, b] for a, b in best_gaps]
    return best, True


def transcript_timing(mp4, explicit, dur, layout="자동"):
    """해당 영상의 낱말 줄, 제외 사유, 실제 영상의 VAD로도 컷을 확인해야 하는지를 돌려준다."""
    video = Path(mp4)
    candidates = [video.with_suffix(".words.json"), Path(str(video) + ".words.json"), video.parent / "final-asr.json"]
    if video.parent.name == "out":
        candidates.append(video.parent.parent / "final-asr.json")
    reason = None
    source_info = TranscriptSource(video)

    for path in ([Path(explicit)] if explicit else candidates):
        try:
            if not path.is_file():
                if explicit:
                    reason = "지정한 낱말 파일이 없다"
                continue
            data = json.loads(path.read_text(encoding="utf-8-sig"))
            automatic = not explicit
            entry, parent = select_transcript_entry(data, source_info, layout, dur, automatic)
            if entry is None:
                reason = "이 영상 소유로 확인되는 낱말 항목이 없다. 직접 지정한 자료는 --받아쓰기형식 단일 또는 모음으로 구별할 수 있다"
                continue
            parent_scope = source_info.scope(parent, automatic) if parent else None
            entry_scope = source_info.scope(entry, automatic, parent_scope, independent=True)
            reason = entry_scope.problem
            if reason:
                continue
            runs, compare_vad = document_runs(entry, dur, source_info, entry_scope, automatic)
            if not runs:
                if automatic and entry.get("source_sha256") is None:
                    reason = "고른 낱말 항목에 원본 영상 지문이 없다. 맞는 옛 자료는 --받아쓰기로 지정할 수 있다"
                else:
                    reason = source_info.problem(entry_scope.trusted, check_default=True) or "이 영상의 원본과 시간 기준이 맞는 낱말 시각이 없다"
                continue
            return runs, None, compare_vad
        except (OSError, ValueError, OverflowError, TypeError, KeyError, IndexError, AttributeError, RecursionError):
            reason = "낱말 자료나 소리의 재생 시각을 읽지 못했다"
    return [], reason, False


def transcript_runs(mp4, explicit, dur, layout="자동"):
    runs, reason, _ = transcript_timing(mp4, explicit, dur, layout)
    return runs, reason


def vad_source_files(model):
    """불러온 VAD 구현의 소스 파일 — 모델 클래스가 정의된 파일과 그 모듈 파일. 하나라도 못 찾으면 None(식별할 수 없다)."""
    files = []
    try:
        files.append(inspect.getsourcefile(type(model)))
        module = sys.modules.get(getattr(type(model), "__module__", None) or "")
        files.append(getattr(module, "__file__", None))
    except (TypeError, OSError):
        return None
    files = [str(f) for f in files if f]
    return list(dict.fromkeys(files)) or None


VAD_RUNTIME_MODULES = ("faster_whisper.vad", "onnxruntime", "onnxruntime.capi.onnxruntime_pybind11_state")
VAD_PACKAGES = ("faster_whisper", "onnxruntime")
VAD_CODE_SUFFIXES = (".py", ".pyd", ".so", ".dll", ".dylib")
VAD_CHUNK = 4 << 20   # 지문은 모든 파일의 전체 바이트를 이 크기씩 흘려 해시한다(GA3 · GA6)
TOOL_KEY = "tool:최종본검사.py"


def _package_dirs(name):
    module = sys.modules.get(name)
    return [str(p) for p in (getattr(module, "__path__", None) or []) if p and os.path.isdir(p)]


def _dist_record(name, package_dir):
    """설치 꾸러미의 dist-info/RECORD 경로 — 그 꾸러미가 지금 불러온 폴더에 설치된 것일 때만. 없으면 None"""
    import importlib.metadata as metadata
    for dist_name in dict.fromkeys((name, name.replace("_", "-"))):
        try:
            dist = metadata.distribution(dist_name)
            records = [f for f in (dist.files or []) if f.name == "RECORD" and f.parent.name.endswith(".dist-info")]
            if not records or not os.path.samefile(os.fspath(dist.locate_file(name)), package_dir):
                continue
            record = os.fspath(dist.locate_file(records[0]))
        except Exception:  # noqa: BLE001 — 꾸러미 정보가 없거나 다른 형식 · 다른 자리 설치
            continue
        if os.path.isfile(record):
            return os.path.abspath(record)
    return None


def vad_input_entries(model_path, sources=()):
    """VAD 판정에 드는 파일 → [(논리 이름, 절대 경로)]. 지문은 논리 이름만 넣어 체크아웃 · 설치 자리가 달라도 같다(GA3).
    faster_whisper · onnxruntime 꾸러미는 폴더 아래 모든 .py와 네이티브 파일(.pyd · .so · .dll · .dylib)과 RECORD를 넣는다 —
    RECORD만 보면 설치 뒤 손댄 onnxruntime_inference_collection.py 같은 실제 바이트 변경을 못 잡는다(GA6)."""
    entries, seen = [], set()

    def add(key, path):
        if not path:
            return
        path = os.path.abspath(str(path))
        norm = os.path.normcase(path)
        if norm not in seen:
            seen.add(norm)
            entries.append((key, path))

    add("python", sys.executable)
    add("model", model_path)
    packaged = {}
    for name in VAD_PACKAGES:
        for package_dir in _package_dirs(name):
            found = []
            for root, dirs, files in os.walk(package_dir):
                dirs[:] = sorted(d for d in dirs if d != "__pycache__")
                for f in sorted(files):
                    if f.lower().endswith(VAD_CODE_SUFFIXES):
                        full = os.path.join(root, f)
                        found.append((f"pkg:{name}/" + os.path.relpath(full, package_dir).replace(os.sep, "/"), full))
            for key, full in found:
                packaged[os.path.normcase(os.path.abspath(full))] = key
            record = _dist_record(name, package_dir)
            if record:
                add(f"dist:{name}/RECORD", record)
            for key, full in found:
                add(key, full)
    for source in sources:
        full = os.path.abspath(str(source))
        add(packaged.get(os.path.normcase(full), "src:" + os.path.basename(full)), full)
    for name in VAD_RUNTIME_MODULES:
        path = getattr(sys.modules.get(name), "__file__", None)
        if path:
            full = os.path.abspath(str(path))
            add(packaged.get(os.path.normcase(full), f"mod:{name}"), full)
    add(TOOL_KEY, __file__)
    return entries


def vad_input_files(model_path, sources=()):
    """VAD 판정에 드는 파일의 절대 경로 — 관측 목록(report_vad_files)과 정밀 지문(speech_input_stamp)이 같은 목록을 쓴다(GA3)."""
    return [path for _, path in vad_input_entries(model_path, sources)]


def vad_runtime_versions():
    return [[name, str(getattr(sys.modules.get(name), "__version__", ""))] for name in VAD_RUNTIME_MODULES]


def report_vad_files(model_path, sources=()):
    """올리기 전 검사가 측정 중 바뀐 모델이나 실행 환경을 재사용하지 않게 한다. 이 PC 로컬 캐시만 읽으므로 절대 경로를 낸다."""
    files = []
    try:
        for path in vad_input_files(model_path, sources):
            stat = os.stat(path)
            files.append([str(path), str(stat.st_size), str(stat.st_mtime_ns)])
    except OSError:
        return
    print("SYNK_VAD_CACHE_INPUTS=" + json.dumps(files), file=sys.stderr)


def _stamp_digest(key, path):
    """지문에 넣을 한 파일의 (바이트 수, SHA-256) — 이 도구는 줄끝을 LF로 맞춘다. 나머지는 크기와 상관없이 전체 바이트를 4MiB씩 흘려 해시한다.
    앞뒤만 보면 33MiB 바인딩의 가운데만 바뀐 판을 같은 판으로 읽는다(GA3 · GA6)."""
    if key == TOOL_KEY:
        data = Path(path).read_bytes().replace(b"\r\n", b"\n")
        return len(data), hashlib.sha256(data).digest()
    h = hashlib.sha256()
    size = 0
    with open(path, "rb") as f:
        while True:
            chunk = f.read(VAD_CHUNK)
            if not chunk:
                break
            size += len(chunk)
            h.update(chunk)
    return size, h.digest()


def speech_input_stamp(model, error, words):
    """두 캐시에서 같은 VAD 판과 낱말 시각만 재사용한다. 모델 파일을 식별할 수 없어도 측정은 진행한다.
    모델 바이트만으로는 VAD 구현(faster_whisper.vad의 확률 계산 · 창 나눔)을 바꿔도 지문이 같아 옛 빈 결과를 다시 쓴다(GB2).
    그래서 모델 · VAD 구현 · faster_whisper와 onnxruntime 꾸러미 코드 · 판정 코드인 이 파일의 바이트를 논리 이름과 함께 넣는다(GA3 · GA6)."""
    h = hashlib.sha256(json.dumps([error, words]).encode())
    if model is not None:
        h.update(json.dumps(vad_runtime_versions()).encode())
        model_path = getattr(getattr(model, "session", None), "_model_path", None)
        sources = vad_source_files(model)
        if not model_path or not sources:
            return None
        if os.environ.get("SYNK_VAD_CACHE_INPUTS") == "1":
            report_vad_files(model_path, sources)
        try:
            for key, path in vad_input_entries(model_path, sources):
                size, digest = _stamp_digest(key, path)
                h.update(key.encode("utf-8", "surrogatepass") + b"|" + str(size).encode() + b":" + digest)
        except OSError:
            return None
    return h.hexdigest()


def over_seconds(over):
    """문턱을 넘긴 길이의 표시 값 — 소수 셋째 자리 올림. 0.4502초가 0.45초로 읽혀 「문턱 그대로인데 왜 걸렸나」가 되지 않게(GA4)"""
    return math.ceil(over * 1000 - 1e-9) / 1000


def speech_cut_hits(segs, fps, runs, source, bounds=None, only=None):
    """컷 경계마다 말이 0.45초 넘게 이어지면 걸림 한 줄. bounds: merged_bounds 결과 — 걸림에 정수 「장」 · 「자동경계」 · 「원본경계순번」을 싣는다.
    bounds가 없으면 모든 경계를 찾은 경계로 본다. only: 이 장 집합의 경계만 본다(None이면 모두)."""
    info = {f: (a, list(i)) for f, a, i in (bounds or [])}
    hits = []
    for frame, _ in segs[1:]:
        if only is not None and frame not in only:
            continue
        cut = frame / fps
        for start, end in runs:
            if start < cut and end - cut > SPEECH_CUT_SEC + 1e-9:   # 350 × 0.032 − 258/24 같은 정확히 0.45초가 부동소수 오차로 걸리지 않게(GA2)
                shown = over_seconds(end - cut)
                automatic, order = info.get(frame, (True, []))
                hits.append({"항목": "말넘김", "초": round(cut, 2), "끝초": round(end, 2), "장": int(frame), "자동경계": bool(automatic), "원본경계순번": order,
                             "값": {"말시작초": round(start, 2), "넘긴초": shown, "문턱초": SPEECH_CUT_SEC, "근거": source},
                             "글": f"{cut:.2f}초 컷 경계에서 말이 끝나지 않고 다음 컷으로 넘어간다(점검표 10). "
                                   f"{source} 기준으로 {end:.2f}초까지 {shown:.3f}초 이어진다."})
                break
    return hits


def native_frames(path, size):
    """전환만 원본 PTS로 잰다. fps 필터가 만든 중복이나 버린 한 장을 세지 않는다."""
    w, h = size
    proc = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-loglevel", "info", "-i", path,
                           "-map", "0:v:0", "-an", "-vf", f"scale={w}:{h},format=gray,showinfo=checksum=0",
                           "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True)
    frames = np.frombuffer(proc.stdout, np.uint8).reshape(-1, h, w)
    times = np.array([float(t) for t in re.findall(rb"\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*([-+.\deE]+)", proc.stderr)])
    if proc.returncode or not len(times) or len(times) != len(frames):
        raise ValueError("원본 프레임 시각을 읽지 못했다")
    return frames, times


def transition_hits(frames, times, boundaries):
    light = frames.mean(axis=(1, 2))
    candidates = set()
    for t in boundaries:
        k = int(np.searchsorted(times, t))
        candidates.update(range(k - 3, k + 4))
    # 24fps로 찾은 경계 사이에서 사라지는 한 장짜리 섬광도 양 끝의 밝기 변화로 찾는다.
    jumps = np.flatnonzero(np.abs(np.diff(light)) >= 45) + 1
    candidates.update(int(a) for a, b in zip(jumps, jumps[1:]) if b - a <= 2)
    found = []
    used = set()
    def diff(i):
        return float(cv2.absdiff(frames[i - 1], frames[i]).mean())
    for k in sorted(candidates):
        if k < 2 or k + 3 >= len(times) or k in used:
            continue
        for width in (2, 1):
            before, after = light[k - 1], light[k + width]
            middle = light[k:k + width]
            if middle.min() - max(before, after) >= 45 or min(before, after) - middle.max() >= 45:
                kind = "검은 장" if np.percentile(frames[k:k + width], 95) <= 12 else "밝기 튐"
            elif (frames[k].std() >= HEAD_FLAT and diff(k - 1) > 1.5 and diff(k) > 1.5
                  and all(diff(j) <= 0.12 for j in range(k + 1, k + width + 1))
                  and k + width + 2 < len(times) and min(diff(k + width + 1), diff(k + width + 2)) > 1.5):
                # k가 원본, k+1부터 width장 복제. 움직이던 장면에서 다시 움직일 때만.
                kind = "정지 중복"
            else:
                continue
            start = k + (kind == "정지 중복")
            t = round(float(times[start]), 4)
            found.append({"항목": "전환깜빡임", "초": t, "값": {"종류": kind, "프레임수": width},
                          "글": f"{t:g}초 전환에 {kind} {width}프레임이 있다"})
            used.update(range(k, k + width + 1))
            break
    return found


def cut_speech_timing(spans, runs, fps, source):
    hits = []
    for a, b in spans:
        start, end = a / fps, b / fps
        overlap = sorted((s, e) for s, e in runs if s < end and e > start)
        if not overlap:
            continue
        onset, stop = overlap[0]
        delta = onset - start
        if a and (delta >= 0.8 or (delta <= -0.12 and stop - start >= max(0.16, -delta))):
            kind = "컷뒤첫말" if delta > 0 else "컷앞말"
            text = f"첫 말까지 {delta:.2f}초 비어 있다" if delta > 0 else f"말이 컷보다 {-delta:.2f}초 먼저 시작한다"
            hits.append({"항목": kind, "초": round(start, 3), "값": {"말시작초": onset, "차이초": round(delta, 3), "근거": source},
                         "글": f"{start:.2f}초 컷에서 {text}"})
        for s, e in overlap:
            if start <= s and e - s > end - start + 0.15:
                hits.append({"항목": "말보다짧은컷", "초": round(start, 3), "값": {"컷초": round(end - start, 3), "말초": round(e - s, 3), "근거": source},
                             "글": f"{start:.2f}초 컷은 {end - start:.2f}초인데 이 컷에서 시작한 말은 {e - s:.2f}초 이어진다"})
                break
    return hits


def reading_hits(spans, fps, cues):
    """컷과 자막 표시 시간 모두 읽기보다 짧은 경우. 다음 컷에서 충분히 읽을 수 있으면 넘긴다."""
    hits = []
    for a, b in spans:
        start, end = a / fps, b / fps
        for s, e, lines in cues:
            if not start - 0.5 / fps <= s < end - 0.5 / fps:
                continue
            chars = len(re.sub(r"<[^>]+>|\s+", "", " ".join(lines)))
            need = chars / 15
            if chars >= 4 and e > s and need > max(end - start, e - s) + 0.15:
                hits.append({"항목": "자막보다짧은컷", "초": round(start, 3),
                             "값": {"자막시작초": s, "자막끝초": e, "글자수": chars, "읽기초": round(need, 2)},
                             "글": f"{start:.2f}초 컷은 {end - start:.2f}초인데 자막 {chars}자를 읽는 데 약 {need:.2f}초가 든다"})
    return hits


def sound_event_hits(path, events, duration):
    planned = [ev for ev in events if isinstance(ev, dict) and not ev.get("소리없음") and type(ev.get("t")) in (float, int)
               and 0 <= ev["t"] < duration]
    if not planned:
        return []
    # 20ms 창, 영상 재생 초. 늦게 시작하는 트랙과 소리가 먼저 끝나는 영상도 처리한다.
    run = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-af",
                          "aresample=16000:async=1:min_hard_comp=0.001:first_pts=0", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    if run.returncode and audio_indices(path) != []:
        raise ValueError("소리사건의 소리를 읽지 못했다")
    pcm = np.frombuffer(run.stdout, np.float32)
    padded = np.pad(pcm, (0, (-len(pcm)) % 320))
    db = 10 * np.log10(np.mean(padded.reshape(-1, 320) ** 2, axis=1) + 1e-12)
    hits = []
    for ev in planned:
        t = ev["t"]
        window = db[max(0, int((t - .12) * 50)):math.ceil((t + .12) * 50)]
        peak = round(float(np.max(window, initial=-120)), 1)
        base = db[max(0, int((t - .8) * 50)):max(0, int((t - .15) * 50))]
        flat = len(base) >= 8 and peak < float(np.median(base)) + 3
        if peak < -48 or flat:
            name = ev.get("이름", "")
            hits.append({"항목": "소리사건", "초": t, "값": {"이름": name, "최대dBFS": peak},
                         "글": f"{t:g}초 {name} 자리에서 {'소리가 거의 들리지 않는다' if peak < -48 else '배경과 구별되는 소리 변화가 없다'} ({peak}dBFS)"})
    return hits


def main(argv=None):
    ap = argparse.ArgumentParser(description="최종본 검사 — 굳음 · 같은 판 · 되풀이 · 끝 · 화소 · 조용 · 멈춤 (+ 흐름: 관문이 붙여 부른다)")
    ap.add_argument("mp4")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--항목", help="기본 검사 또는 쉼표 목록. 전환, 말자리, 자막읽기, 소리사건을 각각 선택할 수 있다")
    ap.add_argument("--자막", help="최종 말자막 SRT. 컷표의 소리.줄파일이 SRT면 자동으로 사용한다")
    ap.add_argument("--컷초", default="", help="흐름 · 첫머리 · 말넘김이 쓸 컷 경계 초(쉼표). 영상에서 찾은 경계에 더한다")
    ap.add_argument("--받아쓰기", help="이 최종 영상 재생 시각 기준의 낱말 JSON. 지문 없는 기존 자료도 지정 가능")
    ap.add_argument("--받아쓰기형식", choices=("자동", "단일", "모음"), default="자동",
                    help="직접 지정한 JSON이 두 형식으로 해석될 때만 선택한다. 단일은 최상위 전사, 모음은 현재 영상 이름의 항목만 읽는다")
    ap.add_argument("--말입력지문", action="store_true", help=argparse.SUPPRESS)  # 올리기 전 검사의 캐시도 같은 입력을 대조한다
    ap.add_argument("--컷표", default="", help="컷표(틀 2)로 마감 관문 판 도구와 같은 값을 잰다 — 항목 기본+흐름 · 컷초는 컷표 경계(--항목 · --컷초를 주면 그 값)")
    o = ap.parse_args(argv)
    default_run = o.항목 is None
    if default_run:
        o.항목 = "기본"
    if o.받아쓰기형식 != "자동" and not o.받아쓰기:
        ap.error("--받아쓰기형식은 --받아쓰기로 지정한 파일에만 쓸 수 있다")
    sheet, sheet_times = {}, []
    if o.컷표:
        try:
            sheet = json.loads(Path(o.컷표).read_text(encoding="utf-8-sig"))
            sheet_times = cut_sheet_times(sheet)
            o.컷초 = o.컷초 or ",".join(f"{t:.3f}" for t, _ in sheet_times[1:] if t is not None)
        except Exception as e:  # noqa: BLE001 — 끝 코드 2로 알린다
            print(json.dumps({"파일": o.mp4, "오류": f"컷표를 못 읽음: {error_text(e)}"}, ensure_ascii=False) if o.json else f"컷표를 못 읽음: {error_text(e)}")
            return 2
        if o.항목 == DEFAULT_ITEMS:
            o.항목 = 관문항목
    want = set(o.항목.split(","))
    if "기본" in want:     # 「기본,말」 — 기본 항목에 더해 부른다(최종 확인 묶음)
        want |= set(DEFAULT_ITEMS.split(",")) | MECHANICAL_ITEMS
        if o.컷표 and default_run:
            want.add("흐름")
    try:
        w, h, src_fps, dur = probe(o.mp4)
    except Exception as e:  # noqa: BLE001 — 끝 코드 2로 알린다
        print(json.dumps({"파일": o.mp4, "오류": error_text(e)}, ensure_ascii=False) if o.json else f"잴 수 없음: {error_text(e)}")
        return 2
    cues, subtitle_error = [], None
    if "자막읽기" in want:
        srt = o.자막
        sound_plan = sheet.get("소리")
        line_file = sound_plan.get("줄파일") if isinstance(sound_plan, dict) else None
        if not srt and isinstance(line_file, str) and line_file.lower().endswith(".srt"):
            srt = Path(o.컷표).parent / line_file
        if srt:
            try:
                cues = runpy.run_path(os.path.join(HERE, "자막맞추기.py"))["read_srt"](srt)
            except (OSError, ValueError) as e:
                msg = f"자막을 읽지 못했다 ({error_text(e)})"
                if o.자막:
                    print(json.dumps({"파일": o.mp4, "오류": msg}, ensure_ascii=False) if o.json else msg)
                    return 2
                subtitle_error = msg
        else:
            # 「어디」가 정확히 한 컷을 가리킬 때만 그 컷의 표시 시간으로 본다.
            for cut, (start, length) in zip(sheet.get("detail", []), sheet_times):
                if start is None or not length or not cut.get("cut"):
                    continue
                for caption in sheet.get("글자") or []:
                    if (isinstance(caption, dict) and caption.get("종류") == "말자막"
                            and caption.get("어디") == cut["cut"] and isinstance(caption.get("글"), str)):
                        cues.append((start, start + length, [caption["글"]]))
    events = (sheet.get("소리사건") or []) if "소리사건" in want else []
    speech_stamp = None
    check_timing = bool(want & {"말자리", "말넘김"})
    if "말" in want or check_timing or o.말입력지문:
        model, vad_error = load_vad()
        words, word_error, compare_vad = [], None, False
        use_words = model is not None or ("말자리" in want and os.environ.get("SYNK_말시각") != "끔")
        if use_words and (check_timing or o.말입력지문):
            words, word_error, compare_vad = transcript_timing(o.mp4, o.받아쓰기, dur, o.받아쓰기형식)
        speech_stamp = speech_input_stamp(model, vad_error, [words, word_error, compare_vad])
    if o.말입력지문:
        print(speech_stamp or "")
        return 0
    캐시 = 캐시자리(o.mp4, want, o.컷초, speech_stamp, [events, cues])
    if subtitle_error:
        캐시 = None
    if 캐시 and os.path.isfile(캐시):
        try:
            with open(캐시, encoding="utf-8") as f:
                out = json.load(f)
            out["파일"] = o.mp4
            return 내기(o, out, 캐시씀=True)
        except Exception:  # noqa: BLE001 — 못 읽으면 다시 잰다
            pass
    small = decode(o.mp4, fit_size(w, h, 192))
    if len(small) < 4:
        print(json.dumps({"파일": o.mp4, "오류": "장이 모자람"}, ensure_ascii=False) if o.json else "잴 수 없음: 장이 모자람")
        return 2
    n = len(small)
    fps = FPS
    dd = frame_diffs(small)
    cuts = find_cuts(small, fps, dd)
    bounds = [0] + cuts + [n]
    segs = [(bounds[i], bounds[i + 1]) for i in range(len(bounds) - 1)]

    def extra_frames():
        """--컷초를 입력 순번 그대로 장 번호로 — 순번은 관문 판(영상관문판.py)의 시각 있는 컷표 컷 순번과 1:1이다(GA5 · GA9)"""
        return [int(round(float(x) * fps)) for x in o.컷초.split(",") if x.strip()]

    def msegs():
        """흐름 · 첫머리는 컷표 경계(--컷초)를 더한 덩이로 잰다 — 천 닦기 같은 전환은 장 차이로 못 찾는다. 항목 안에서 불러 --컷초가 틀려도 그 항목만 못잼이다"""
        return merged_segs(cuts, extra_frames(), n)
    t = lambda k: round(k / fps, 2)  # noqa: E731
    hits, notes, failed = [], [], []
    if subtitle_error:
        notes.append({"항목": "자막읽기", "못잼": subtitle_error})

    def guard(name, fn):
        """항목 하나가 죽어도 앞서 잰 것은 낸다 — 못 잰 항목은 「못잼」에(Fable 검수 2)"""
        try:
            fn()
        except Exception as e:  # noqa: BLE001
            failed.append({"항목": name, "오류": error_text(e, 300)})

    need = set()
    if "같은판" in want:
        for c in cuts:
            need.update((c - 1, c))
    if "되풀이" in want:
        need.update((a + b) // 2 for a, b in segs)
    size = fit_size(w, h, 640)
    shape = (size[1], size[0])
    mid = None
    try:
        mid = pick(o.mp4, size, need) if need else None
    except Exception as e:  # noqa: BLE001
        failed.append({"항목": "같은판 · 되풀이", "오류": error_text(e, 300)})

    def _same():
        if "같은판" in want and mid is not None:
            for c in cuts:
                rel = relation(features(mid[c - 1]), features(mid[c]), shape)
                k = kind_of(rel)
                if k:
                    hits.append({"항목": k, "초": t(c), "값": rel,
                                 "글": (f"{t(c)}초 컷 경계가 앞 컷과 같은 그림이다 — 배율 {rel['배율']} · {rel['옮김']}px 옮김(같은 판을 잘라 키워 이어 붙임, 점검표 50)"
                                        if k == "같은판" else f"{t(c)}초 컷 경계의 앞뒤가 배율 · 자리까지 같은 그림이다(점프 컷, 점검표 50)")})

    guard("같은판", _same)

    def _repeat():
        if "되풀이" in want and mid is not None:
            reps = [(a, b, features(mid[(a + b) // 2])) for a, b in segs if (b - a) / fps >= 0.5]
            group_of = {}                              # 컷 번호 → 무리(가장 이른 컷) — 이은 이은 것으로 번지지 않게 각 컷은 가장 이른 짝의 무리에만 든다
            for j in range(len(reps)):
                for i in range(j):
                    if reps[j][0] <= reps[i][1]:       # 이웃 컷은 같은판이 본다
                        continue
                    if relation(reps[i][2], reps[j][2], shape, REPEAT_INLIERS, strict=True):
                        group_of[j] = group_of.get(i, i)
                        group_of.setdefault(i, i)
                        break
            groups = {}
            for j, g in sorted(group_of.items()):
                groups.setdefault(g, []).append(j)
            for g in groups.values():                  # 같은 그림 무리마다 한 줄(B39 v10 법정 전경 0 · 2.9 · 18.4 · 34초가 네 줄로 흩어지지 않게)
                if len(g) < 2:
                    continue
                times = [t(reps[i][0]) for i in g]
                hits.append({"항목": "되풀이", "초": times[1], "앞초": times[0], "값": {"컷": times},
                             "글": f"같은 그림의 컷이 {len(times)}번 나온다 — {' · '.join(f'{x}초' for x in times)}(같은 장면 반복, 점검표 50)"})

    guard("되풀이", _repeat)

    def _detail():
        if "화소" in want:
            idxs = [(a + b) // 2 for a, b in segs if (b - a) / fps >= 0.5]
            ratios = rust_detail_ratios(o.mp4, (w, h), idxs, require_all=True)
            if ratios is None:
                full = pick(o.mp4, (w, h), idxs)
                ratios = {k: detail_ratio(g) for k, g in full.items()}
            missing = [k for k in idxs if k not in ratios]
            if missing:
                # 장을 다 못 읽었으면 통과로 두지 않고 못잼으로(guard가 종료 2로 적는다)
                raise RuntimeError(f"화소 장을 다 못 읽음({len(ratios)}/{len(idxs)})")
            end_from = n - int(round(END_SEC * fps))
            for a, b in segs:
                k = (a + b) // 2
                if k not in ratios:
                    continue
                r = ratios[k]
                if r is None:
                    continue
                if r < DETAIL_FLAG and b > end_from:
                    hits.append({"항목": "끝화소", "초": t(a), "끝초": t(b), "값": {"가는결비": r},
                                 "글": f"끝 3초의 {t(a)}~{t(b)}초 컷이 잘라 키운 흐린 그림이다 — 가는 결 비 {r}(제 화소 판 0.25 안팎, 점검표 48 · 2)"})
                else:
                    notes.append({"항목": "화소", "초": t(a), "가는결비": r})

    guard("화소", _detail)

    sound = {}

    def audio():
        """0.25초 칸 dB — 끝 · 조용이 함께 쓰도록 한 번만 푼다"""
        if "db" not in sound:
            sound["db"] = audio_rms(o.mp4, dur)
        return sound["db"]

    def _end():
        if "끝" in want:
            db = audio()
            if db is not None and len(db) > 4 * (END_SEC + 2):
                end_n = int(END_SEC * 4)
                body_mid = float(np.median(db[4: len(db) - end_n]))
                quiet = 0                               # 끝에서부터(마지막 0.25초 칸은 빼고) 몸통 가운데보다 10dB 넘게 작은 칸이 잇달아 몇 개인가
                for v in db[-2::-1]:
                    if v < body_mid - END_QUIET_DB:
                        quiet += 1
                    else:
                        break
                row = {"끝조용초": round((quiet + 1) / 4, 2), "몸통가운데dB": round(body_mid, 1), "끝최대dB": round(float(np.max(db[-end_n:-1])), 1)}
                if quiet >= END_QUIET_SEC * 4:
                    hits.append({"항목": "끝소리", "초": round(dur - row["끝조용초"], 2), "값": row,
                                 "글": f"끝 {row['끝조용초']}초가 몸통 소리 가운데({row['몸통가운데dB']}dB)보다 {END_QUIET_DB:.0f}dB 넘게 작은 방 소리뿐이다 — 끝 소리 한 방이 없다(점검표 2)"})
                else:
                    notes.append({"항목": "끝소리", **row})

    guard("끝", _end)

    def _quiet():
        if "조용" in want:
            db = audio()
            if db is None:
                return
            ref, runs = quiet_runs(db)
            if ref is None:
                return
            for s, e, lvl in runs:
                if (e - s) / 4 <= QUIET_SEC:
                    break
                a_, b_, n_ = round(s / 4, 2), round(e / 4, 2), round((e - s) / 4, 2)
                hits.append({"항목": "조용구간", "초": a_, "끝초": b_, "값": {"길이초": n_, "평균dB": lvl, "기준dB": ref},
                             "글": f"{a_}~{b_}초 {n_}초 동안 소리가 이 편의 큰 소리({ref}dB)보다 {QUIET_DB:.0f}dB 넘게 작다(평균 {lvl}dB) — "
                                   f"말 · 사건 소리 없이 작은 소리만 깔린 긴 구간이라 폰 스피커로는 비어 들린다(최종 확인 갈래 「소리」)"})
            notes.append({"항목": "조용구간", "최장초": round((runs[0][1] - runs[0][0]) / 4, 2) if runs else 0, "기준dB": ref})

    guard("조용", _quiet)

    def _frozen():
        if "멈춤" in want:
            runs = frozen_runs(dd, fps)
            body = [r for r in runs if not r[2]]
            for a_, b_, _end in body:
                n_ = round(b_ - a_, 2)
                if n_ <= FROZEN_SEC:
                    break
                hits.append({"항목": "화면멈춤", "초": a_, "끝초": b_, "값": {"길이초": n_, "문턱": FROZEN_DIFF},
                             "글": f"{a_}~{b_}초 {n_}초 동안 화면 전체가 그대로다(이웃 장 평균 차이 {FROZEN_DIFF} 아래) — 말은 이어져도 화면이 "
                                   f"{FROZEN_SEC:g}초 넘게 서 있으면 최종 확인의 「멈춘 화면」이다(점검표 20)"})
            notes.append({"항목": "화면멈춤", "최장초": round(body[0][1] - body[0][0], 2) if body else 0})

    guard("멈춤", _frozen)

    def _head():
        if "첫머리" in want:
            rows = head_freeze(dd, msegs(), fps, small_camera(small), lambda i: float(small[i].std()))
            for r in sorted((x for x in rows if x["걸림"]), key=lambda x: x["a"]):
                a_, b_ = t(r["a"]), t(r["b"])
                hits.append({"항목": "첫머리굳음", "초": a_, "끝초": b_,
                             "값": {"비": r["비"], "첫머리": r["첫머리"], "가운데": r["가운데"], "카메라": r["카메라"], "문턱": HEAD_RATIO},
                             "글": f"{a_}~{b_}초 컷 첫 0.25초의 움직임(장 차이)이 그 컷 가운데의 {r['비']}배다 — 컷이 굳은 채로 시작해 보인다. "
                                   f"원본 시작을 제 빠르기가 된 뒤로 옮기고, 첫머리를 미는 창은 고른 빠르기로 민다(점검표 26)"})
            low = [r for r in rows if r["비"] < HEAD_NOTE]
            notes.append({"항목": "첫머리", "잰컷": len(rows),
                          "낮은컷": [{"초": t(r["a"]), "비": r["비"], **({"카메라출발": r["카메라"]} if r["카메라"] and not r["걸림"] else {})} for r in low]})

    guard("첫머리", _head)
    if "전환" in want:
        def _transition():
            frames, times = native_frames(o.mp4, fit_size(w, h, 96))
            hits.extend(transition_hits(frames, times, [a / fps for a, _ in msegs()[1:]]))
        guard("전환", _transition)
    if events:
        guard("소리사건", lambda: hits.extend(sound_event_hits(o.mp4, events, dur)))
    if cues:
        guard("자막읽기", lambda: hits.extend(reading_hits(msegs(), fps, cues)))

    def _speech():
        """말 없는 자리 표는 요청할 때만 내고, 말이 컷을 넘은 자리는 기본 검사에서도 확인한다."""
        nonlocal speech_stamp
        if not (check_timing or "말" in want):
            return
        timing_item = "말넘김" if "말넘김" in want else "말자리"
        skip = ""
        if check_timing:
            skip = ". 말넘김을 건너뛰었다." if timing_item == "말넘김" else ". 말자리를 건너뛰었다."
        if word_error:
            skip += f" 낱말 제외 사유: {word_error}."

        paired_vad = "말" in want and check_timing and (not words or ("말넘김" in want and compare_vad))
        previous = {} if paired_vad else None

        def read_vad(timeline):
            if model is None:
                return None, vad_error
            try:
                probabilities, reason = vad_probs(o.mp4, model, timeline=timeline, previous=previous)
                return (None, reason or "VAD 결과 없음") if probabilities is None else (probabilities, None)
            except Exception as e:
                return None, error_text(e, 200)

        if "말" in want or not words:
            probs, why = read_vad(timeline="말" not in want)
            if probs is not None and "말" in want:
                try:
                    db = audio()
                    if db is None:
                        why = "소리를 못 풀었다"
                    else:
                        table = speech_table(speech_runs(probs), db, dur)
                        notes.append({"항목": "말", "모델": "silero VAD v6", **(table or {"말dB": None, "말없는자리": [], "첫말초": None, "꼬리": None})})
                except Exception as e:
                    why = error_text(e, 200)
            if why:
                notes.append({"항목": "말", "못잼": why + ("" if words else skip)})
                if model is not None and why not in (NO_AUDIO_TRACK, SHORT_VAD_AUDIO):
                    speech_stamp = None
                if not words:
                    return
        if not check_timing:
            return
        supplement_error = None
        try:
            source = "받아쓰기 낱말 시각" if words else "silero VAD v6"
            bounds = merged_bounds(cuts, extra_frames(), n)
            spans = merged_segs(cuts, extra_frames(), n)
            found = speech_cut_hits(spans, fps, words, source, bounds) if words and "말넘김" in want else []
            # 전사가 빠진 자리를 특정했으면(GA2) 그 자리와 겹치는 경계만 VAD로 보완한다. True면 모든 경계
            only = None
            if isinstance(compare_vad, list):
                # 왼쪽 a는 word_runs가 이미 앞 낱말 도중(0.45초 안쪽)까지 넓히고 그 낱말의 연속 발화 시작에서 멈춘 값이다(GA1 · GA2 · CA1)
                only = {f for f, _, _ in bounds if any(a - 1e-9 <= f / fps <= b + 1e-9 for a, b in compare_vad)}
            if (compare_vad and "말넘김" in want) or (paired_vad and not words):
                probs, why = read_vad(True)
                if probs is None and not words:
                    # 기본 「말」 표는 이미 냈다. 영상 시각을 얻지 못한 검사는 「말넘김」뿐이다.
                    miss = {"항목": timing_item, "못잼": why}
                    if word_error:
                        miss["낱말제외사유"] = word_error
                    notes.append(miss)
                    speech_stamp = None
                    return
                supplement_error = why
            runs = words or speech_runs(probs, join=SPEECH_CUT_JOIN, digits=None)
            if "말자리" in want:
                hits.extend(cut_speech_timing(spans, runs, fps, source))
            if "말넘김" not in want:
                return
            if not words:
                found = speech_cut_hits(spans, fps, runs, source, bounds)
            elif compare_vad and not supplement_error:
                try:
                    vad_hits = speech_cut_hits(spans, fps, speech_runs(probs, join=SPEECH_CUT_JOIN, digits=None), "silero VAD v6", bounds, only)
                except Exception as e:
                    supplement_error = error_text(e, 200)
                else:
                    word_cuts = {hit["장"] for hit in found}
                    found.extend(hit for hit in vad_hits if hit["장"] not in word_cuts)
                    found.sort(key=lambda hit: hit["초"])
                    source = "받아쓰기 낱말 시각 + silero VAD v6"
            hits.extend(found)
            note = {"항목": "말넘김", "근거": source, "문턱초": SPEECH_CUT_SEC, "잰경계": len(spans) - 1}
            if supplement_error:
                note["못잼"] = f"영상 시각 VAD 보완 검사: {supplement_error}"
                if supplement_error != NO_AUDIO_TRACK:
                    speech_stamp = None
            if word_error:
                note["낱말제외사유"] = word_error
            notes.append(note)
        except (ValueError, OverflowError) as e:
            notes.append({"항목": timing_item, "못잼": f"컷 경계를 읽지 못했다({error_text(e)})"})
            speech_stamp = None

    guard("말", _speech)

    def _flow():
        if "흐름" in want:
            hs, ns = measure_flow(o.mp4, msegs(), w, h)
            hits.extend(hs)
            notes.extend(ns)

    guard("흐름", _flow)

    def _motion():
        if want & {"굳음"}:
            for r in measure_motion(o.mp4, fps, segs):
                if r["판정"] == "가까움 · 눈으로 판정":
                    notes.append({"항목": "가까움", "초": r["시작"], "끝초": r["끝"], "사람": r["사람"]})
                    continue
                mostly_people = r["사람장"] > (r["장"] - 1) / 2
                if mostly_people and r["사람"] < FROZEN:
                    hits.append({"항목": "굳음", "초": r["시작"], "끝초": r["끝"], "값": {"사람": r["사람"], "카메라": r["카메라"]},
                                 "글": f"{r['시작']}~{r['끝']}초 컷의 사람이 굳어 있다 — 사람 {r['사람']}(0.12 아래, 점검표 26)"})
                elif mostly_people and r["멎은창"]:
                    hits.append({"항목": "구간굳음", "초": r["멎은창"][0], "끝초": r["끝"], "값": {"사람": r["사람"], "창": r["멎은창"]},
                                 "글": f"{r['시작']}~{r['끝']}초 컷 안 {r['멎은창'][0]}초부터 1.5초 넘게 사람이 멎는다(점검표 26)"})
                notes.append({"항목": "사람", "초": r["시작"], "끝초": r["끝"], "사람": r["사람"], "판정": r["판정"], "사람장": r["사람장"], "장": r["장"]})

    guard("굳음", _motion)

    notes, failed = mask_paths_in(notes), mask_paths_in(failed)   # 어떤 항목의 오류 글에도 이 PC 절대 경로를 남기지 않는다(GB4)
    out = {"파일": o.mp4, "길이": round(dur, 2), "fps": fps, "원본fps": round(src_fps, 3), "컷": [t(c) for c in cuts], "걸림": hits, "알림": notes,
           **({"말입력지문": speech_stamp} if check_timing or "말" in want else {}), **({"못잼": failed} if failed else {})}
    if 캐시 and not failed and (speech_stamp or not (check_timing or "말" in want)):
        try:
            os.makedirs(os.path.dirname(캐시), exist_ok=True)
            with open(캐시 + ".임시", "w", encoding="utf-8") as f:
                json.dump({k: v for k, v in out.items() if k != "파일"}, f, ensure_ascii=False)
            os.replace(캐시 + ".임시", 캐시)
        except OSError:
            pass
    return 내기(o, out)


# ── 같은 영상은 한 번만 잰다(11-23 넘김 막기 · 설계 검토 D, GA7) ──
# 왜: 광고 · 공모전 · 포트폴리오 편은 편집 단계(synk-video 6단계)에서 이 검사를 돌리고, 7단계 마감 관문 판 도구(tools/영상관문판.py)가 같은 영상을 다시 쟀다(한 편 2~4분,
#   흐름까지 더 김). 둘 다 「--컷표 <컷표.json>」(판 도구와 같은 항목 · 컷초)로 부르면 영상 SHA-256 · 이 도구와 사람움직임.py 지문 · 항목 · 컷초가 같은 결과를
#   .tmp/최종본검사캐시/에서 다시 쓴다. 못 잰 항목이 있는 결과는 남기지 않는다. 끄기: SYNK_최종본캐시=끔(시험).
관문항목 = DEFAULT_ITEMS + ",흐름"   # 마감 관문 판 도구가 쓰는 항목 — 멈춤(화면멈춤)을 빠뜨리지 않게 기본 항목에 흐름을 더한다(설계 검토 GA7)


def cut_sheet_times(sheet):
    spec = importlib.util.spec_from_file_location("영상관문판", os.path.join(HERE, "영상관문판.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.컷시간(sheet)


def 컷표컷초(컷표파일):
    """컷표(틀 2)의 컷 경계 초. 첫 컷의 시작은 뺀다."""
    sheet = json.loads(Path(컷표파일).read_text(encoding="utf-8-sig"))
    return ",".join(f"{t:.3f}" for t, _ in cut_sheet_times(sheet)[1:] if t is not None)


def 캐시자리(mp4, want, 컷초, speech_stamp=None, 판자료=None):
    if os.environ.get("SYNK_최종본캐시") == "끔":
        return None
    try:
        영상지문 = file_sha256(mp4)
        도구 = hashlib.sha1()
        for p in (os.path.abspath(__file__), MOTION_PY):
            try:
                with open(p, "rb") as f:
                    도구.update(f.read())
            except OSError:
                도구.update(b"none")
        쓰는컷초 = 컷초 if want & {"흐름", "첫머리", "말", "말넘김", "전환", "말자리", "자막읽기"} else ""
        # 결과를 바꾸는 환경(사람움직임 도구 자리 · 말 시각 끄기)도 열쇠에 넣는다 — 시험이 같은 영상을 다른 환경으로 잴 때 앞 결과를 쓰지 않게
        # 재는 엔진(파이썬 · Rust)과 Rust 실행 파일 지문도 넣는다 — 엔진을 바꾸거나 실행 파일을 새로 지으면 앞 결과를 쓰지 않는다
        bin_path = _media_gate_bin()
        # 크기 · 수정 시각이 같아도 내용이 바뀌면 다른 열쇠가 되게 내용 지문을 쓴다
        bin_fp = [bin_path, file_sha256(bin_path)] if os.path.isfile(bin_path) else [bin_path, "missing"]
        환경 = [os.path.abspath(MOTION_PY), os.environ.get("SYNK_말시각", ""), speech_stamp, 판자료,
              os.environ.get("SYNK_FINAL_CHECK_ENGINE", "").lower(), bin_fp]
        열쇠 = hashlib.sha1(json.dumps([도구.hexdigest(), sorted(want), 쓰는컷초, 환경], ensure_ascii=False).encode()).hexdigest()[:12]
        return os.path.join(HERE, "..", ".tmp", "최종본검사캐시", f"{영상지문[:16]}-{열쇠}.json")
    except OSError:
        return None


def 내기(o, out, 캐시씀=False):
    hits, failed, notes = out.get("걸림") or [], out.get("못잼") or [], out.get("알림") or []
    if o.json:
        print(json.dumps(out, ensure_ascii=False))
    else:
        print(f"{os.path.basename(o.mp4)} · {out['길이']}초 · 컷 {len(out.get('컷') or []) + 1}개{' · 같은 영상의 앞 결과(.tmp/최종본검사캐시)' if 캐시씀 else ''}")
        for x in hits:
            print(f"  [{x['항목']}] {x['글']}")
        for x in failed:
            print(f"  [못 잼 · {x['항목']}] {x['오류']}")
        if not hits and not failed:
            print("  걸림 없음")
        for line in speech_text(next((x for x in notes if x.get("항목") == "말"), None)):
            print(f"  {line}")
        for note in notes:
            if note["항목"] in ("자막읽기", "말자리") and "못잼" in note:
                print(f"  [{note['항목']}] {note['못잼']}")
            if note["항목"] == "말넘김":
                detail = note.get("못잼") or f"{note['근거']}으로 컷 경계 {note['잰경계']}곳을 확인했다(문턱 {note['문턱초']}초)."
                if note.get("낱말제외사유"):
                    detail += f" 낱말 제외 사유: {note['낱말제외사유']}."
                print(f"  [말넘김] {detail}")
    hard = [x for x in hits if x["항목"] not in SOFT]
    code = 1 if hard else (2 if failed else 0)
    _검사이력(시작=o.mp4, 눈="최종본검사", 단계="편집", 결과="걸림" if hard else ("못 잼" if failed else ("확인" if hits else "통과")), 끝코드=code,
           판경로=[o.mp4], 걸림=[{"규칙": x["항목"], "등급": "확인" if x["항목"] in SOFT else "걸림", "글": x["글"]} for x in hits]
           + [{"규칙": x["항목"], "등급": "확인", "글": f"못 잼 — {x['오류']}"} for x in failed])
    return code


def _검사이력(판경로=None, **k):
    """편 폴더 게시/검사이력.jsonl에 이 실행 한 줄(tools/lib/검사이력.py, 흠 장부 설계 1단계). 무엇이 실패해도 위 출력과 끝 코드는 그대로다.
    올리기 전 검사 ⑳이 부를 때는 그 검사가 한 줄로 남기므로 SYNK_검사이력=끔으로 부른다. 최종 확인 묶음은 SYNK_검사단계=최종 확인을 넘긴다."""
    try:
        if os.environ.get("SYNK_검사이력") == "끔":
            return
        spec = importlib.util.spec_from_file_location("검사이력", os.path.join(HERE, "lib", "검사이력.py"))
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        m.도구에서남기기(판=m.경로지문(판경로) if 판경로 else None, **k)
    except BaseException:   # noqa: BLE001 — 이력은 검사 결과를 바꾸지 않는다
        pass


if __name__ == "__main__":
    sys.exit(main())
