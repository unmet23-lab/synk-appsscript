#!/usr/bin/env node
'use strict';
/* 올리기 전 검사(2026-10-21) — 1일 1편 편 폴더 하나의 올릴 묶음을 명령 하나로 본다. 영상·글은 바꾸지 않는다.
 *
 *   node tools/올리기전검사.js <편 폴더> [--json] [--저장안함] [--링크건너뛰기] [--글자인식건너뛰기] [--오디오청취건너뛰기] [--소리박자건너뛰기] [--시각다양성건너뛰기] [--자료PDF건너뛰기] [--패러디권리건너뛰기] [--인물권리건너뛰기] [--음악층자동끔] [--경고모두]
 *   --음악층자동끔(12-04): ⑲ 음악층 기록이 없거나 낡았을 때 tools/음악층.js를 한 번 돌려 새로 재고 검사하는 것을 끈다(SYNK_음악층자동=끔과 같다).
 *   --경고모두(12-04): 화면에서 확인할 것을 접지 않고 다 찍는다(SYNK_경고접기=끔과 같다). 접기는 화면 글만 바꾼다 — tools/lib/경고정리.js.
 *
 * 묶은 검사(게시/준비.json의 판마다, 같은 영상 파일은 한 번):
 *   ① 영상사전검사(tools/영상사전검사.mjs) — 디코드·프레임 시각·소리 길이, 올림 화질(1080 이상이면 8Mbps·H.264·yuv420p, v2 §2-4)
 *   ② 정지 구간(tools/정지구간.js) — 거의 멈춘 시간 15% 이하, 끝 화면 말고 1.5초 넘는 정지 없음
 *      12-08 프레임 끊김(frame-stutter) — Seedance VFR→CFR 오디코드(24fps 안 12fps 교대 · 48fps 안 12fps 반복)로 연속 주기 끊김 합이 2.0초 이상이면 고칠 것(준비.json 「프레임끊김판단」에 까닭이 있으면 확인할 것)
 *   ③ 끝 화면 길이 — 마지막 컷부터 끝까지 2.5~6초(v2 §2-4 「끝 화면은 4초 안팎」)
 *   ④ 음량 — 공용 기준(tools/음량마감.mjs DEFAULTS) −14.5 LUFS ±0.5 · 최대 −1.2 dBFS
 *   ⑤ 글자·안전 영역 — 영상 0.5초마다와 표지를 윈도우 글자 인식(tools/lib/글자인식.js)으로 읽어, SNS 키트 cover916 안전 영역
 *      (1080×1920 기준 x 65~920 · y 269~1428, 키트를 따른 Remotion 편과 같은 값)과 작은 글자를 본다(tools/SNS키트굽기.js의 기준).
 *      준비.json에 「키트원고」(SNS 키트 원고 HTML)가 있으면 tools/SNS키트굽기.js 검사를 그대로 돌린다.
 *   ⑥ 게시글 규칙(tools/lib/게시글규칙.js) — 첫 125자 훅, 인스타 해시태그 5개, 상대 날짜·내부 번호·도구 이름, 플랫폼 한도, 몽골 네 계정의 사전예약 주소,
 *      블로그·링크드인 원고의 숫자가 영상(화면 글·나레이션)·게시글과 맞는지
 *   ⑦ 올릴 칸 — 원본 파일(화질 낮춘 사본 아님), 유튜브 제목·언어·아동용 아님, AI 표시(유튜브·인스타·페북 누락은 고칠 것, 틱톡 누락과 실사 AI·AI 나레이션의 AI표시: false 오기재는 2026-12-09 편부터 고칠 것 · 이전 편은 확인할 것 · 실사 촬영/육성 예외는 준비.json 「AI표시판단」), 시각·슬롯·시한, 글 속 링크 응답 200
 *   ⑧ 가져갈 프롬프트(10-22, yuhobuilds만) — 준비.json 「프롬프트」가 없으면 확인할 것, 있으면 synk.im/prompts 응답 200과 그 항목이 공개본에 있는지
 *   ⑨ 틱톡 판(10-26, 제작 절차 4) — 인스타 영상 판에 짝 틱톡 판이 없거나(「틱톡없음」에 까닭이 없을 때), 틱톡 판이 키워드 DM 인스타 판 ·
 *      고정 댓글 유튜브 판과 같은 영상이면(끝 말이 틱톡에 없는 길을 가리킬 수 있다) 확인할 것
 *   ⑩ 매일 판(10-26) — 판 계정의 줄(sns-계정.json dailyLine)마다 그 줄의 (막힘 아닌) 계정 가운데 판이 없는 계정이면 확인할 것.
 *      못 가는 판(여러 장 편의 틱톡 · 그날 이미 다른 편이 찬 계정)은 준비.json 「빠진판」: {"계정": "까닭"}에 적는다(「틱톡없음」도 받는다).
 *      11-10 LAB 39계정: 돌림 판(판 「돌림」: true, tools/돌림표.js)과 「LAB 나라별」 줄은 그 줄의 모든 계정으로 보지 않고, 판마다 현지 칸 형식 ·
 *      판본 파일 · 판본 검수 지문(뜻 · 글자 — 고치면 무효) · 씨앗 아닌 계정의 프로필 · 예약 경로 확인을 고칠 것으로 본다(설계 1 · 4 · 5 · 22)
 *   ⑪ 슬롯이 오늘이면 확인할 것 — 4일 앞(D+4)에 만드는 것이 기본(제작 절차 0). 같은 날 같은 계정의 두 편은 tools/예약큐.js가 본다
 *   ⑫ 한 편의 같은 플랫폼 판 둘(몽골 @synk.mn · 버마어 @synklab.mm 틱톡 등)이 20시간 안이면 고칠 것(10-26 — 거의 같은 영상이 같은 날 두 계정에
 *      나가지 않게. 11-10부터 시간대가 25개라 한국 날짜 대신 20시간, 틱톡 말고 같은 플랫폼 모두 — 유튜브는 같은 언어 판끼리만).
 *      LAB 두 채널 판 · 돌림 판은 계정마다 날을 따로 두니 편 슬롯과 날이 달라도 「시각이 슬롯 날이 아니다」를 내지 않는다
 *   ⑬ 한 구성(10-28, tools/한구성.js) — 끝 화면 말고 같은 구성(글 강조 · 테 · 밝기만 바뀜)이 4초를 넘으면 고칠 것. ②는 프레임 차이라
 *      LAB E8의 10초 흑백 글 카드를 정지 0%로 넘겼다
 *      16:9 편(쇼츠·릴스 9:16 검사)과 끝 로고처럼 일부러 둔 한 구성은 준비.json 「가로판」 · 「한구성판단」에 까닭(고칠 것 → 확인할 것, 11-19)
 *   ⑭ 목소리(10-28) — 편 폴더의 나레이션 줄 파일(나레이션굽기 vo.json 줄 · remotion/public/vo, 또는 준비.json 「목소리」에 적은 폴더)마다
 *      최고 음높이 560Hz 넘음 · Typecast 원본 잘림 · 영상보다 새 줄 파일(다시 산 목소리가 렌더에 안 들어감)을 고칠 것으로.
 *      12-02부터 목소리 감속도 고칠 것이다 — 구운 줄 기록과 음성/계획.json의 speed < 1(ffmpeg atempo 감속) · Typecast tempo < 0.8,
 *      편의 별도 파이썬 음성 스크립트(음성/*.py — 일레븐.py 등)의 atempo=0.x · SPEED = {…: 0.x} 감속. 일부러 둔 속도는 준비.json 「목소리속도판단」에 까닭(확인할 것)
 *      (12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」 — tempo 0.75 위에 atempo 0.66까지 겹쳐 물먹은 기계음이 됐다).
 *      ⑤에 더해 판 · 테두리 · 그림자 없이 그림 위에 바로 얹은 흰 글자(흰 기본 글자)도 고칠 것이다
 *   ⑮ 원본과 나란히(10-28, tools/오마주.js — 제작 절차 「오마주」) — 편 폴더 오마주.json의 원본 박자 · 뼈대와 우리 영상을 같은 셈으로 견줘
 *      뼈대(길이 · 칸 수 · 첫 2초 · 박자 · 반전 · 끝 자리)가 어긋나면 고칠 것 — 완전 일치는 보지 않는다(유호님 10-28 「완전 똑같이 할 필요는
 *      없어」, 오마주.json 「다르게」에 무엇 · 까닭을 적은 항목은 확인할 것). 원본 컷을 눈으로
 *      「확정」하지 않았으면 확인할 것. 10-29부터 만든 편 폴더(이름 끝 날짜)에 오마주.json도 준비.json 「원본없음」 까닭도 없으면 고칠 것.
 *      나란히가 「다르게」 없이 다 맞고 원본 컷을 확정했으면, 원본도 같은 자리에서 멈췄거나 한 구성이 긴 ② · ⑬은 확인할 것으로 내린다 — 10-28 첫 예시(283만 회 원본)는
 *      67%가 멈춘 정지 장면 아홉 칸이었다
 *   ⑯ 지난 편 되풀이(10-30, tools/무대반복.js — 제작 절차 「한 장면 먼저」) — 판 계정마다 그 계정의 지난 두 편과 무대(첫 · 끝 장면 축소판이
 *      둘 다 닮음)나 끝 줄(끝 장면 화면 글 · 나레이션 마지막 줄 · 준비.json 「끝줄」)이 같으면 고칠 것, 한쪽 장면만 닮거나 끝 줄이 비슷하면
 *      확인할 것 — 10-28 · 29 B8 · B14가 같은 청금석 틀에 같은 끝 줄로 이틀 잇달아 나갔다
 *   ⑰ 소리 빈자리(10-31, tools/소리빈자리.js) — 처음 · 끝 0.4초 말고 −62 dB 아래가 0.25초 넘게 이어지는 자리의 합이 4초를 넘고 가장 긴 자리가
 *      1초를 넘으면 고칠 것, 하나만 넘으면 확인할 것 — 18초 배경음이 끝나 말 사이가 빈 M19 · E17이 ④ 음량을 넘겨 예약까지 갔다
 *   ⑱ 미학 맹검(11-08, 11-12부터 권고 — 판정 tools/lib/미학관문.js) — 막지 않는다. 편 폴더 게시/미학맹검.json(node tools/미학맹검.js <대표 프레임 · 카드…>
 *      --편 <편 폴더>)이 없으면 확인할 것 한 줄, 있으면 「기각」 · 「고쳐서 냄」 고칠 목록을 확인할 것으로 보인다 — 고친 뒤 다시 맹검하지 않는다.
 *      11-08~11-11의 막음(맹검 뒤 영상 바뀜 · 답 빠짐 · 대체 눈 · 「맹검판단」 · 「맹검못함」 글)은 SYNK_미학관문=막음일 때만 돈다
 *   ⑲ 배경음 층(11-08, tools/음악층.js · 판정 tools/lib/음악층관문.js) — Remotion 음악(bgm.*)을 쓰는 편은 음악만 렌더해 잰 게시/음악층.json으로
 *      음악이 꺼지는 자리(가운데보다 6dB 넘게 낮은 채 0.75초 넘게 · 그 안에 10dB 넘게 꺼진 칸)가 있으면 고칠 것(「음악꺼짐판단」에 까닭이 있으면 확인할 것),
 *      얇아짐 · 음악 바닥이 전체보다 12dB 넘게 작음은 확인할 것. 11-09부터 만든 편은 잰 기록이 없으면 고칠 것(못 재면 「음악층못함」) —
 *      11-08 유호님 「백그라운드 뮤직 … 중간중간 좀 빠져있는데」: 보유곡 밝은_052를 16초부터 자른 편마다 13~14초에 곡 안 빈 마디가 들어갔다
 *   ⑳ 최종본(11-13, tools/최종본검사.py · 판정 tools/lib/최종본관문.js) — 재연 · 진행자 편(synkbrief · yuhobuilds · 「사람편」, 슬롯 11-14부터)의 최종본
 *      하나에서 컷마다 사람 굳음(사람움직임 0.12 아래) · 이웃 컷이 같은 판을 배율만 바꿔 이음은 고칠 것, 같은 구도 이음 · 멀리 떨어진 같은 그림 ·
 *      컷 안 1.5초 멎음 · 끝 2초 넘게 방 소리뿐 · 끝 컷을 잘라 키운 흐림 · 가운데 10초 넘게 조용함(조용구간, 11-15 흠 장부 3단계) · 화면 전체가 장 단위로
 *      2초 넘게 그대로(화면멈춤, 11-16 — ②가 0.5초 칸이라 놓친 한도인수인계 2.10초)는 확인할 것. 일부러 둔 자리는 준비.json 「최종본판단」에 까닭(고칠 것 → 확인할 것).
 *      11-13 유호님 「실수한것들이나 검수에서 지적받은부분들 … 반영되고있어 ?」 → 「응, 고쳐」 — 이 지적들이 B38 · B39 · 메일비서에서 마지막 컷 전수에서야 잡혔다
 *   ㉑ 몽골 편 고르기(11-18, tools/lib/몽골고르기관문.js) — (12-07 시험 종료로 거둠 — 2026-12-07 이후 편은 보지 않음.
 *      11-23~12-05 21:00 실측 공유율 0.51% · 저장율 1.47% · 조회 4,781회로 11-18 바탕에 못 미쳐 유호님 승인으로 종료)
 *   ㉒ 맞는 말 · 틀린 말 색(11-19, tools/lib/맞음틀림관문.js) — LAB 편(편 폴더 날짜 11-20부터, 노래 · 퀴즈 틀은 뺌)의 기획.md에 「맞음틀림」 칸이 없거나(기획.md가 없어도 같다),
 *      값이 「없음」 · 「있음」으로 시작하지 않으면, 「있음」인데 화면 코드(remotion/src, 주석 뺌)에 맞는 말 초록 · 틀린 말 빨강 두 색이 다 없으면 고칠 것.
 *      「없음」인데 화면에 틀림 표시(✗ 글자 · mark 값 ng)가 있거나, 화면 코드가 없거나 못 읽어 색을 못 봤으면 확인할 것. 규칙은 제작 절차 「맞는 말 · 틀린 말」 —
 *      11-19 유호님 「맞았을때 표현이랑 틀렸을때 표현이랑 글씨 색이 똑같아서 외국인 입장에서 보면 많이 헷갈리거든」
 *      그 앞에 만든 옛 편(11-20 넓힘 — 유호님 「네, 넓혀 줘」)은 칸을 적지 않아도 되지만, 화면 코드에 그대로 적혔거나 판본 글 값에 든 틀림 글자(✗ ✕ ✖ ❌)가 있는데
 *      두 색이 다 없으면 고칠 것이다. 색을 맞추거나, 틀린 말 표시가 아니면 칸에 「없음(그 글자가 무엇인지)」을 적는다. 칸을 적은 옛 편은 새 편과 같이 본다.
 *   ㉓ 화면 글 머묾 · 새 낱말(11-23, tools/화면글검사.js · 판정 tools/lib/화면글판정.js · 관문 tools/lib/화면글관문.js) — LAB · synkbrief · yuhobuilds 편(슬롯 11-24부터)의
 *      원본 영상마다 그 영상을 만든 Remotion 원본을 다시 그려(그린 그림과 영상을 견줘 같은 원본인지 확인) 화면 글 시간표를 읽는다. 새 글이 1.2초 넘게 있지 않음 ·
 *      제 글자 수를 읽을 시간이 모자람 · 새 글이 앞 글 5/6초 안에 또 뜸(LAB만) · 답 · 뜻풀이가 2.5초 넘게 있지 않음 · 가르치는 한국어 낱말이 넷 넘음을 잰다.
 *      LAB 편(폴더 날짜 11-24부터)의 심한 걸림(새 글 5/6초 아래 · 답 1.5초 아래 · 낱말 일곱 넘음)은 고칠 것, 나머지와 못 잰 영상은 확인할 것.
 *      11-26 뒤 LAB 편은 배우는 말(영상칸/계획.json 「_배우는말」 · 준비.json 「배우는말」)의 한국어 글이 3.5초(12-07 이후 편부터 2.0초로 완화) 넘게 머물지 않거나 기록이 없으면 고칠 것이다
 *      (제작 절차 「배우는 말 칸은 천천히」 — 11-26 유호님 「너무 빠르지않은지 그거 잘 반영됬는지 체크해줘」).
 *      일부러 둔 자리는 준비.json 「화면글판단」에 까닭(고칠 것 → 확인할 것). 규칙은 제작 절차 「화면 글은 읽을 만큼」 — 11-15 유호님 「물개 게시물 나쁘지않은데
 *      너무 전환이 빨라서 이해가 어려운데」(물개 v8: 17.8초에 낱말 아홉 · 0.5초마다 바뀌는 글 · 1.1초짜리 답)
 *      11-27부터 만든 LAB 편은 마지막 화면 글이 영상 끝 2초 안까지 남아야 한다(끝말 — 끝 반전을 본 반응 칸에 배운 말 한마디, 11-27 유호님 「마지막에 이해가 잘 안가」).
 *   ㉔ 바탕 잡음(11-27, tools/바탕잡음.py · 판정 tools/lib/바탕소리관문.js) — LAB · synkbrief · yuhobuilds 편의 섞인 최종본 소리를 1초 칸으로 재어 잡음처럼
 *      평탄한 칸(1~12kHz 평탄도 0.30 넘음)이 20% 넘거나 가운데 평탄도가 0.20 넘으면, 11-27부터 만든 LAB 편은 고칠 것 · 그 밖은 확인할 것.
 *      편의 remotion/public에서 잡음 같은 긴 바탕 파일을 이름으로 짚는다. 일부러 둔 소리는 준비.json 「바탕소리판단」에 까닭(고칠 것 → 확인할 것) —
 *      11-27 유호님 「화이트노이즈 소리랑 …」: E64 「서비스」의 분식집 바탕(sfx/bunsik.wav)이 합성 잡음이라 말 없는 끝 5초에 쉬익 소리만 남았다
 *   ㉕ 오디오 청취(12-02, tools/lib/오디오청취관문.js v4) — LAB · synkbrief · yuhobuilds 편을 구독 통로 네온(agy `gemini-4-neon-medium`)으로 순수 목소리 wav
 *      (voiceFiles 목록 — remotion/public/vo, 큰 것부터 12개, 3개씩 배치. 없으면 최종본 mp4마다 앞 60초 모노 wav)에 정상 2 + 불량 1 양극단 기준을 블라인드로 섞어
 *      빈 임시방에서 직접 귀로 청취하고 들린말·속도·음질·판정을 받는다(양방향 자가 검증 + 1회 자동 재시도, 중복 기준 자동 제외). 기계음 왜곡·과도한 감속·깨짐이
 *      하나라도 있으면 「불합격」 — 편 폴더 날짜 12-02부터 고칠 것 · 그 앞 편은 확인할 것, 「확인」은 확인할 것. 일부러 둔 소리는 준비.json 「오디오청취판단」에 까닭
 *      (고칠 것 → 확인할 것). agy 없음 · 몫 · 로그인 · 답 꼴 · 자가 검증 불통은 확인할 것 한 줄로 내려 게시를 멈추지 않는다. 목소리 wav 묶음 지문(또는 영상 SHA-256) ·
 *      기준 지문 · 모델 · 스키마 판(4)이 같으면 게시/오디오청취.json의 판정을 다시 쓴다. 끄기: --오디오청취건너뛰기 · SYNK_오디오청취=끔.
 *      — 12-02 유호님 「최근 올라간 lab 계정들 보면 속도가 너무 늦어지면서 음성이 너무 이상해졌거든?」: 숫자로 재는 ④ · ⑭ · ⑰ · ㉔가 모두 넘긴 소리였다
 *   ㉖ LAB 이야기 짜임(12-03, tools/lib/LAB이야기관문.js) — LAB 이야기 원본(편 폴더 날짜 12-04부터, 노래 · 퀴즈 뺌)의 기획.md 칸표를 S74 「더 먹어」 짜임으로 센다:
 *      8~16칸 · 칸마다 새로 일어나는 일 · 이야기 칸 3.5초 안 · 1번 칸 3.2초 안과 「첫 2초」 · 크기 2종 넘게와 같은 크기 3연속 금지 · 「재미가 나는 초와 장면」
 *      초 표기 셋 넘게(3단 쌓임) · 요약 카드 아닌 끝과 반전 · 끝 새 사건 근거 · 사건 효과음 두 곳 넘게(한 곳이면 확인할 것). 어기면 고칠 것.
 *      일부러 다르게 짠 자리는 준비.json 「이야기판단」 {"<code 또는 전체>": "까닭"}. 그림 굽기 전에는 node tools/lib/LAB이야기관문.js <편 폴더>로 먼저 본다.
 *      12-07~14는 26초 초과 안내. 12-15부터 24.5초 초과, 다수 표현 나열, 퇴역 마스코트 출연(사유 예외 없음), 이해 시험 정형 기록(게시/이해시험.json) 누락을 막는다.
 *      몽골 하루 3편 B안(12-07)의 손글씨이름 편(준비.json 「형식」, 또는 몽골 편 폴더 이름 몽골이름 · 손글씨이름)은 이 짜임을 보지 않고, 오팔린실사 편(몽골 편 폴더 이름 오팔린,
 *      또는 「형식」 오팔린실사)은 짜임 대신 입모양검사 기록 권장(lab-real-lipsync) · 26초 이하 권장(lab-real-runtime)만 확인할 것으로 낸다
 *      — 12-03 유호님 「끝의 힘이나 사건 없고 내용이 재미가 점점 없어지고 있거든」
 *   ㉗ 소리 박자(12-07, tools/lib/소리박자관문.js) — 영상마다 미디어 지문(tools/미디어지문.js)을 한 번 재어 게시/미디어지문.json(SHA-256 열쇠)에 남기고
 *      4초 넘는 단조 구간 · 의도 큐 대비 중앙 오차 120ms 넘음 · 오마주 원본보다 효과음 절반 미만을 본다. 처음 2주(12-21까지)는 기록 전용이라
 *      등급 「기록」만 내고 결과 · 고칠것 · 확인할것을 바꾸지 않는다. 의도한 연출은 준비.json 「소리박자판단」. 끄기: --소리박자건너뛰기 · SYNK_소리박자=끔
 *   ㉘ 시각 다양성(12-07, tools/lib/시각다양성관문.js) — 게시를 막지 않는다(확인할 것 · 기록만). 기획.md 칸표 같은 크기/구도 4칸 잇달음 · 미디어지문 컷 간격이
 *      기계적으로 같은 박자(visual-diversity-monotony), 오팔린실사 편이 직전 LAB_오팔린* 편과 같은 출연멤버(opalin-member-repeat) · 오팔린포맷(opalin-format-repeat),
 *      표지 대표색이 같은 브랜드 직전 3편과 모두 가까움(기록 visual-diversity-palette). 의도한 연작은 「시각다양성판단」. 끄기: --시각다양성건너뛰기 · SYNK_시각다양성=끔
 *   ㉙ 자료 PDF(12-07, tools/lib/자료PDF관문.js) — 게시/자료.json · 게시/자료_*.pdf가 있는 편만. tools/자료PDF.js 검사하기 오류(resource-pdf-schema) · 주의(resource-pdf-warn),
 *      개인 경로 · 비밀 토큰(resource-pdf-privacy), 없음 · 1KB 미만 · 머리 · 손상 · 빈 쪽(resource-pdf-invalid), 25MB 넘음(resource-pdf-size), 자료.json이 PDF보다 새로움
 *      (resource-pdf-stale). 의도한 예외는 「자료PDF판단」. 끄기: --자료PDF건너뛰기 · SYNK_자료PDF=끔
 *   ㉚ 패러디 5층 권리(12-10, tools/lib/권리관문연동.js · 판정 tools/lib/패러디권리규칙.mjs) — 패러디 편만(게시/패러디권리.json · 준비.json 「패러디」: true ·
 *      「패러디권리」 · 「형식」/「포맷」 패러디). 원본 미디어 · 작품 인물명 · 금칙어 · 유사성 · AI 표시 5층 위반은 고칠 것(parody-rights-<층>), 경고는 확인할 것,
 *      메타 없음 · 깨짐 · 편 폴더 밖 경로 · 빈 자막은 고칠 것(parody-rights-invalid). 판별 게시글(제목 · 본문 · 첫 댓글 · 고정 댓글)도 2층 · 3층으로 본다. 끄기: --패러디권리건너뛰기 · SYNK_패러디권리=끔
 *   ㉛ 인물 권리 원장(12-10, tools/lib/권리관문연동.js · 판정 tools/lib/인물권리원장규칙.mjs) — 「출연모델」 · 「출연멤버」 · 「인물권리」 · 고객 자산 선언이 있거나 PULSE · ORIG5 편(브랜드 · 폴더 · 게시 판 계정)만.
 *      원장에 없는 출연(artist-rights-unknown) · 퇴역(artist-rights-retired) · 상용 불가 · 유사도 차단(artist-rights-blocked) · 원장 오류(artist-rights-ledger-error)는 고칠 것,
 *      출연 · 소유권 칸 꼴이 틀리거나 「고객자산」 · 「인물권리.고객자산」 · 「인물권리.소유」가 서로 어긋남(artist-rights-invalid-cast) · SYNK 자체 채널 편의 고객 자산(artist-rights-ownership-boundary)도 고칠 것.
 *      출연 목록 없음(artist-rights-cast-missing)은 확인할 것이고 엄격이거나 「인물권리」 객체를 적었으면 고객사 편도 고칠 것, 미실측 · 미대조(artist-rights-pending)는 확인할 것(「인물권리」.엄격: true면 고칠 것).
 *      고객사 마스코트 편은 「고객자산」: true와 「출연모델」에 마스코트 이름을 적는다. 끄기: --인물권리건너뛰기 · SYNK_인물권리=끔
 *
 * 「고칠 것」은 올리기 전에 꼭 고칠 것(서버·API가 거절하거나 기준을 어김), 「확인할 것」은 기계가 확신하지 못해 눈으로 볼 것이다.
 * 결과는 그 편 게시/준비.json의 「검사」 칸에 남긴다(--저장안함이면 안 남김). 영상마다 크기·수정 시각·SHA-256을 같이 적어 두어,
 * 검사 뒤 파일이 바뀌면 tools/예약큐.js·tools/작업실예약.js가 「다시 검사」로 본다. 영상사전검사 검토 클립과 걸린 장면 그림은
 * .tmp/올리기전검사/<편>/에 남는다. 종료 코드: 고칠 것 1 · 확인할 것만 또는 통과 0 · 사용법 오류 2.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ocrFolder } = require('./lib/글자인식.js');
const { pathToFileURL } = require('node:url');
const 묶음 = require('./lib/게시묶음.js');
const 같은묶음 = require('./lib/같은언어묶음.js');
const 규칙 = require('./lib/게시글규칙.js');
const 정지 = require('./정지구간.js');
const 한구성 = require('./한구성.js');
const gate = require('./media-gate-rs/native.cjs');
const 소리빈자리 = require('./소리빈자리.js');
const 타입캐스트 = require('./lib/타입캐스트.cjs');
const 오마주 = require('./오마주.js');
const 반복 = require('./무대반복.js');
const { aestheticFindings, AESTHETIC_FROM } = require('./lib/미학관문.js');
const { musicLayerFindings } = require('./lib/음악층관문.js');
const 예외 = require('./lib/예외판단.js');   // 목소리속도판단 · 한구성판단과 통합 칸 「판단」(12-04)
const 경고정리 = require('./lib/경고정리.js');
const { bedNoiseFindings, mediaGateBin } = require('./lib/바탕소리관문.js');
const { audioAuditFindings } = require('./lib/오디오청취관문.js');
const { soundRhythmFindings } = require('./lib/소리박자관문.js'); // ㉗ 소리 박자(12-07) — 2주 기록 전용, 게시를 막지 않는다
const { visualDiversityFindings } = require('./lib/시각다양성관문.js'); // ㉘ 시각 다양성(12-07) — 확인할 것 · 기록만, 게시를 막지 않는다
const { resourcePdfFindings } = require('./lib/자료PDF관문.js'); // ㉙ 자료 PDF(12-07) — 자료.json · 자료_*.pdf가 있는 편만
const { parodyRightsFindings, artistRightsFindings, 패러디권리안전, 인물권리안전, 패러디권리끔, 인물권리끔, 관문오류요약 } = require('./lib/권리관문연동.js'); // ㉚ 패러디 5층 권리 · ㉛ 인물 권리 원장(12-10)
const { finalCutFindings, 까닭관문, 글자까닭올림 } = require('./lib/최종본관문.js');
const { rightWrongFindings } = require('./lib/맞음틀림관문.js');
const { screenTextFindings } = require('./lib/화면글관문.js');
const { storyFindings, 대상: 이야기대상, 실사칸인가, REFORM_FROM } = require('./lib/LAB이야기관문.js');
const T = require('./lib/계정시간.js');
const 돌림표 = require('./돌림표.js');
const 장부 = require('./게시장부.js');
const 그림검사 = require('./그림검사.js');
const { FORMATS, OWN_FORMATS } = require('./lib/돌림.js'); // 이야기 · 노래 · 퀴즈(21:00 칸은 11-10 밤부터 노래)
const { 미디어경로 } = require('./lib/공용작업본.js');
const {
  AI_LABEL_PLATFORMS, AI_POLICY_FIX_FROM, validYmd, bundleDateInfo, bundleDateYmd,
  aiLabelReason, aiEvidenceItems, aiEvidenceOf, reasonCoversEvidence, aiLabelFindings, aiLabelBlock,
} = require('./lib/AI표시관문.js');

const { FIX, LOOK } = 규칙;
const SAFE = { left: 65, right: 920, top: 269, bottom: 1428 };
const TOLERANCE = 6;
const SMALL_TEXT = 16; // 글자 상자 높이(1080 폭 기준). 키트 최소 24px 글자는 상자가 18~22px쯤이다.
const END_CARD = [2.5, 6];
const FRAME_STEP = 0.5;
const API_PLATFORMS = new Set(['youtube', 'instagram', 'facebook']);
// 인스타 영상 판 → 같은 말을 쓰는 틱톡 계정(10-26 유호님 「틱톡 4계정도 매일」). 버마어 lab-mm-tiktok은 LAB 두 채널 판이 따로 만든다.
const TIKTOK_PAIR = { 'yuhobuilds-instagram': 'yuhobuilds-tiktok', 'synkbrief-instagram': 'synkbrief-tiktok', 'lab-instagram': 'lab-tiktok' };
const SERVER_YOUTUBE_LIMIT = 100 * 1024 * 1024;
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const DONE = new Set(['예약됨', '게시됨']);

function kst(ms = Date.now()) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().replace(/\.\d+Z$/, '+09:00');
}

function norm(text) {
  return String(text || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

// ── 글자 인식 ──
// 한국어 엔진이 무늬·그림을 글자로 잘못 읽으면 드문 한자가 섞인 줄이 나온다. 중국어·일본어판이 아니면 그런 줄은 뺀다.
function looksLikeText(text, allowHan) {
  const chars = [...String(text).replace(/\s/g, '')];
  if (chars.length < 2) return false;
  const han = chars.filter((c) => /\p{Script=Han}/u.test(c)).length;
  return allowHan || han / chars.length <= 0.2;
}

// 그림 하나의 글자 줄을 1080×1920 좌표로: [{ text, x0, y0, x1, y1, h, box(원본 픽셀) }]
function linesOf(image, { allowHan = false } = {}) {
  const sx = 1080 / image.width, sy = 1920 / image.height;
  const out = [];
  for (const line of [].concat(image.lines || [])) {
    const words = [].concat(line.words || []).filter((w) => w && w.w > 0 && w.h > 0);
    const text = String(line.text || '').trim();
    if (!words.length || norm(text).length < 2 || !looksLikeText(text, allowHan)) continue;
    const box = { x: Math.min(...words.map((w) => w.x)), y: Math.min(...words.map((w) => w.y)) };
    box.w = Math.max(...words.map((w) => w.x + w.w)) - box.x;
    box.h = Math.max(...words.map((w) => w.y + w.h)) - box.y;
    const h = Math.max(...words.map((w) => w.h)) * sy;
    if (h < 9) continue; // 9px 아래 상자는 거의 늘 무늬다
    out.push({ text, x0: box.x * sx, y0: box.y * sy, x1: (box.x + box.w) * sx, y1: (box.y + box.h) * sy, h, box });
  }
  return out;
}

const KINDS = { right: '오른쪽 단추 자리', bottom: '아래 앱 글자 자리', top: '위 머리 자리', left: '왼쪽 가장자리', small: '작은 글자',
  white: '흰 기본 글자(판 · 테두리 없이 그림 위)', whiteShort: '판 없이 그림 위에 얹은 짧은 밝은 글자',
  whiteShot: '화면 캡처 속 흰 글자(준비.json 「화면캡처」 구간 — 우리가 얹은 글이 아닌지 눈으로 본다)' };
const FIX_KINDS = new Set(['white']);

// ⑤-3 화면 캡처 속 흰 글자(11-01) — AI가 만든 화면(웹 페이지 · 앱) 캡처를 그대로 보여 주는 편은 그 화면 안의 흰 제목 · 본문이
// ⑤-2에 걸린다(yuhobuilds Y29 — 남색 · 빨간 바탕 홈페이지 캡처의 글 9군데). 그 글은 우리가 얹은 글이 아니라 보여 주려는 화면이다.
// 준비.json 「화면캡처」: {"까닭": "…", "구간": [[시작초, 끝초], …]}에 적은 구간 안에서만 보인 줄은 고칠 것에서 확인할 것으로 내리고
// 까닭을 같이 적는다. 구간 밖에서 한 번이라도 보인 줄과 다른 종류(안전 영역 · 작은 글자 · 짧은 밝은 글자)는 그대로다. 편의 영상 모두에 쓴다.
function shotRanges(prep) {
  const v = prep ? prep.화면캡처 : undefined;
  if (v === undefined) return { ranges: [], 까닭: '', error: null };
  const 까닭 = v && typeof v.까닭 === 'string' ? v.까닭.trim() : '';
  const ranges = v && Array.isArray(v.구간) ? v.구간 : [];
  const ok = 까닭 && ranges.length && ranges.every((r) => Array.isArray(r) && r.length === 2 && r.every((t) => Number.isFinite(t)) && r[0] >= 0 && r[0] < r[1]);
  if (!ok) return { ranges: [], 까닭: '', error: '준비.json 「화면캡처」는 {"까닭": "…", "구간": [[시작초, 끝초], …]} 꼴이어야 한다 — 이번 검사에는 쓰지 않았다' };
  return { ranges, 까닭, error: null };
}
const inShot = (times, ranges) => times.length > 0 && times.every((t) => ranges.some(([a, b]) => t >= a && t <= b));

// 가로판 · 한구성판단(11-19) — 쇼츠·릴스 9:16 검사와 ⑬ 한 구성은 세로 짧은 편을 기준으로 한다. PULSE 영어 첫 편(도담중공업)은 원본 비율
// 그대로 16:9로 유튜브 일반 영상 · 인스타 피드에 올리고(결정 11-17 「권고대로」), 끝 로고가 2.5초 넘게 선다(원칙 7 · 점검표 45).
// 일부러 그렇게 둔 편만 준비.json에 까닭을 적으면 고칠 것을 확인할 것으로 내리고 까닭을 같이 적는다.
//   「가로판」: "<까닭>" — 16:9 영상만 내린다(다른 비율은 그대로 고칠 것).
//   「한구성판단」: {"까닭": "…", "구간": [[시작초, 끝초], …]} — 구간 안에 다 든 한 구성만 내린다(앞뒤 0.25초 여유).
function landscapeReason(prep) {
  const v = prep ? prep.가로판 : undefined;
  return typeof v === 'string' ? v.trim() : '';
}
// 「프레임끊김판단」(12-08): "<까닭>" — 일부러 둔 저프레임 연출(스톱모션 등)만 프레임 끊김을 확인할 것으로 내린다(검증은 NFKC·결합문자 제거·와일드카드/홀로 선 자모 차단, 표시는 외국어 결합 부호를 보존한 NFC).
function stutterReason(prep) {
  const v = prep ? prep.프레임끊김판단 : undefined;
  if (typeof v !== 'string') return '';
  const display = v
    .replace(/[\p{Cf}\p{Cc}\u115F\u1160\u3164\uFFA0\u2800]/gu, '')
    .normalize('NFC')
    .trim();
  const check = v
    .normalize('NFKC')
    .replace(/[\p{Cf}\p{Cc}\p{Mn}\p{Me}\u115F\u1160\u3164\uFFA0\u2800]/gu, '')
    .normalize('NFKC')
    .trim();
  if (!display || !check || /\*/.test(check) || /^(?:all|전체)$/i.test(check)) return '';
  const visible = check.replace(/[\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uD7B0-\uD7FF]/g, '').match(/[\p{L}\p{N}]/gu) || [];
  if (visible.length < 4) return '';
  return display;
}
// 프레임 끊김 판정(순수) — 정지구간.analyze 결과의 stutter를 받아 걸림 하나(또는 null)를 낸다.
function stutterFinding(still, framing) {
  if (!still || !still.stutter || still.stutter.pass) return null;
  const segs = Array.isArray(still.stutter.segments) ? still.stutter.segments : [];
  const 구간 = segs.length
    ? segs.slice(0, 5).map((s) => (Number.isFinite(s.start) && Number.isFinite(s.end) ? `${s.start.toFixed(2)}~${s.end.toFixed(2)}초(${s.effFps}fps)` : `${s.second}초(${s.effFps}fps)`)).join(', ')
      + (segs.length > 5 ? ` 외 ${segs.length - 5}곳` : '')
    : '구간 미상';
  const 판단 = framing && framing.끊김 ? framing.끊김 : '';
  return {
    level: 판단 ? LOOK : FIX,
    code: 'frame-stutter',
    message: `프레임 끊김 ${Number(still.stutter.seconds).toFixed(2)}초(최저 실효 ${still.stutter.worstFps}fps · 중복 ${Math.round(still.stutter.worstDupRatio * 100)}% · ${구간}) — Seedance VFR→CFR 오디코드(12fps 끊김) 의심 · -ss 앞배치·fps=24 대신 trim=start_frame=<시작>:end_frame=<끝>,setpts=N/(24*TB)와 -fps_mode cfr -r 24 또는 AE 48fps 광학 흐름으로 다시 렌더한다`
      + (판단 ? ` · 「프레임끊김판단」: ${판단}` : ''),
  };
}
function stutterSummary(still, sf) {
  if (!still || !still.stutter) return null;
  const sec = Number(still.stutter.seconds).toFixed(2);
  if (still.stutter.pass) return `${sec}초 통과`;
  return `${sec}초(최저 ${still.stutter.worstFps}fps) ${sf ? sf.level : FIX}`;
}
function compositionRanges(prep) {
  const v = prep ? prep.한구성판단 : undefined;
  if (v === undefined) return { ranges: [], 까닭: '', error: null };
  const 까닭 = v && typeof v.까닭 === 'string' ? v.까닭.trim() : '';
  const ranges = v && Array.isArray(v.구간) ? v.구간 : [];
  const ok = 까닭 && ranges.length && ranges.every((r) => Array.isArray(r) && r.length === 2 && r.every((t) => Number.isFinite(t)) && r[0] >= 0 && r[0] < r[1]);
  if (!ok) return { ranges: [], 까닭: '', error: '준비.json 「한구성판단」은 {"까닭": "…", "구간": [[시작초, 끝초], …]} 꼴이어야 한다 — 이번 검사에는 쓰지 않았다' };
  return { ranges, 까닭, error: null };
}
const inComposition = (seg, ranges) => ranges.some(([a, b]) => seg.start >= a - 0.25 && seg.end <= b + 0.25);
const isLandscape = (w, h) => Math.abs(w / h - 16 / 9) <= 0.01;

// ⑤-2 흰 기본 글자(10-28) — 판(글 상자) · 테두리 · 그림자 없이 그림 위에 바로 얹은 흰 글자. LAB E8 끝 화면의 흰 글 넉 줄이 바리스타
// 머리 위에 겹쳐 휴대폰에서 잘 안 읽혔다(10-28 점검). 글자 줄 상자(540×960 회색) 안에서 흰 칸(215 이상)이 5~42%이고, 흰 칸 둘레 2칸
// 가운데 어두운 칸(80 미만 — 외곽선 · 그림자)이 절반이 안 되며, 나머지 바탕이 그림처럼 얼룩지면(표준편차 25~60) 걸린다.
// 판 위 흰 글자는 바탕이 고르고(어두운 판 6~16, 색 판 0), 흰 판 · 도장 · 말풍선은 흰 칸이 43% 넘게, 밝은 판에 어두운 글자는 바탕
// 표준편차가 70 넘게 나와 걸리지 않는다(E8 · 퀴즈 #5 실측). 노란 글자처럼 밝은 글자도 판 없이 그림 위면 같이 걸린다.
// 고칠 것은 6자 넘는 줄이 1초 넘게 머물고 둘레 어두운 칸이 45% 아래일 때만이고, 짧은 낱말 · 잠깐 지나가는 줄(퀴즈 「NOPE!」 도장,
// 화면 속 앱 단추) · 그림자가 반쯤 있는 줄(E8 첫 화면 제목 48%) · 잘못 읽은 줄은 확인할 것이다.
// 11-15 덧붙임(LAB M52 간체 판): 크림색 말풍선 위의 굵은 빨간 한자 줄은 획이 빽빽해 상자 안 흰 칸(종이)이 33~36%로 떨어지고, 빨간 획이
// 회색 100 언저리라 「어두운 둘레」로도 안 잡혀 판 없는 흰 글자로 오판됐다. 그래서 줄 상자 바로 바깥 6칸 둘레를 함께 본다 — 둘레의
// 60% 넘게 흰 칸이면 밝은 판(말풍선 · 흰 카드) 위 글자라 걸지 않는다(그 줄 둘레 실측 98~100%, 그림 위 흰 글자의 둘레는 그림이라 0%대).
const WHITE = 215;
const PANEL_MARGIN = 6;
const PANEL_BRIGHT = 0.6;
function plainWhite(gray, w, h, line) {
  const s = w / 1080;
  const x0 = Math.max(0, Math.floor(line.x0 * s)), x1 = Math.min(w, Math.ceil(line.x1 * s));
  const y0 = Math.max(0, Math.floor(line.y0 * s)), y1 = Math.min(h, Math.ceil(line.y1 * s));
  const bw = x1 - x0, bh = y1 - y0;
  if (bw < 8 || bh < 6) return null;
  const at = (x, y) => gray[(y0 + y) * w + x0 + x];
  const bright = new Uint8Array(bw * bh);
  let nb = 0;
  for (let y = 0; y < bh; y += 1) for (let x = 0; x < bw; x += 1) if (at(x, y) >= WHITE) { bright[y * bw + x] = 1; nb += 1; }
  const frac = nb / (bw * bh);
  if (frac < 0.05 || frac > 0.42) return { frac, plain: false };
  let edge = 0, edgeBright = 0;
  for (let y = Math.max(0, y0 - PANEL_MARGIN); y < Math.min(h, y1 + PANEL_MARGIN); y += 1) {
    for (let x = Math.max(0, x0 - PANEL_MARGIN); x < Math.min(w, x1 + PANEL_MARGIN); x += 1) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
      edge += 1;
      if (gray[y * w + x] >= WHITE) edgeBright += 1;
    }
  }
  const panel = edge ? edgeBright / edge : 0;
  if (panel > PANEL_BRIGHT) return { frac, panel, plain: false };
  const near = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y += 1) for (let x = 0; x < bw; x += 1) {
    if (!bright[y * bw + x]) continue;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < bw && yy < bh && !bright[yy * bw + xx]) near[yy * bw + xx] = 1;
    }
  }
  let ring = 0, dark = 0, n = 0, sum = 0, sq = 0;
  for (let y = 0; y < bh; y += 1) for (let x = 0; x < bw; x += 1) {
    const i = y * bw + x, v = at(x, y);
    if (bright[i]) continue;
    if (near[i]) { ring += 1; if (v < 80) dark += 1; continue; }
    n += 1; sum += v; sq += v * v;
  }
  const ringDark = ring ? dark / ring : 0;
  const bgMean = n ? sum / n : 0;
  const bgStd = n ? Math.sqrt(Math.max(0, sq / n - bgMean * bgMean)) : 0;
  return { frac, panel, ringDark, bgMean, bgStd, plain: n >= 20 && ringDark < 0.5 && bgStd >= 25 && bgStd < 60 };
}

// OCR을 마친 뒤 글줄마다 가운데 장면 한 장만 읽는다.
function whiteMeasurements(file, dir, entries, passData) {
  const raw = path.join(dir, 'frames.gray');
  const queries = entries.map(([, one]) => {
    const { x0, y0, x1, y1 } = one.line;
    return { x0, y0, x1, y1, frame: Math.round(one.times[Math.floor(one.times.length / 2)] / FRAME_STEP) };
  });
  if (!queries.length) return [];
  if (passData) {
    const result = gate.invoke('plain-white', raw, { input: JSON.stringify(queries) });
    if (result) return result.results;
  } else {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf',
      'fps=' + 1 / FRAME_STEP + ',scale=540:960,format=gray', '-f', 'rawvideo', raw], { windowsHide: true });
    if (r.status !== 0) return [];
  }
  const fd = fs.openSync(raw, 'r');
  try {
    const buf = Buffer.allocUnsafe(540 * 960);
    return queries.map(q => fs.readSync(fd, buf, 0, buf.length, q.frame * buf.length) === buf.length
      ? plainWhite(buf, 540, 960, q) : null);
  } finally { fs.closeSync(fd); }
}

function problemsOf(line) {
  const out = [];
  if (line.x1 > SAFE.right + TOLERANCE) out.push({ kind: 'right', text: `오른쪽 끝 ${Math.round(line.x1)}px(안전선 ${SAFE.right})` });
  if (line.y1 > SAFE.bottom + TOLERANCE) out.push({ kind: 'bottom', text: `아래 끝 ${Math.round(line.y1)}px(안전선 ${SAFE.bottom})` });
  if (line.y0 < SAFE.top - TOLERANCE) out.push({ kind: 'top', text: `위 끝 ${Math.round(line.y0)}px(안전선 ${SAFE.top})` });
  if (line.x0 < SAFE.left - TOLERANCE) out.push({ kind: 'left', text: `왼쪽 끝 ${Math.round(line.x0)}px(안전선 ${SAFE.left})` });
  if (line.h < SMALL_TEXT) out.push({ kind: 'small', text: `글자 상자 ${Math.round(line.h)}px(키트 최소 24px 글자는 약 18px)` });
  return out;
}

// 걸린 장면에 빨간 상자를 그려 한 장(가로 6칸)으로 모은다. 사람이 이 한 장만 보고 넘기거나 고친다.
function sheet(frames, dir, file) {
  if (!frames.length) return null;
  const parts = [];
  frames.slice(0, 12).forEach(({ name, boxes }, i) => {
    const part = path.join(dir, `_칸${String(i).padStart(2, '0')}.jpg`);
    const draw = boxes.map((b) => `drawbox=x=${Math.max(0, b.x - 6)}:y=${Math.max(0, b.y - 6)}:w=${b.w + 12}:h=${b.h + 12}:color=red@0.9:t=8`);
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, name), '-vf', [...draw, 'scale=270:-2'].join(','), part], { windowsHide: true });
    if (r.status === 0) parts.push(part);
  });
  if (!parts.length) return null;
  const cols = Math.min(6, parts.length), rows = Math.ceil(parts.length / cols);
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, '_칸%02d.jpg'), '-vf', `tile=${cols}x${rows}:padding=6:color=white`, '-frames:v', '1', file], { windowsHide: true });
  parts.forEach((p) => fs.rmSync(p, { force: true }));
  return r.status === 0 ? file : null;
}

// 영상 장면: 0.5초마다 뽑아 읽는다. 같은 글이 같은 자리에 두 장면 넘게(0.5초 넘게) 머문 것만 센다 — 들어오고 나가는 움직임은 뺀다.
// 결과는 걸린 종류마다 한 줄(몇 군데, 예 둘)과 빨간 상자를 그린 장면표 한 장이다. 화면 속 캡처 그림의 작은 글자도 걸리니 눈으로 가린다.
function ocrVideo(file, dir, label, { passData, allowHan, repo, sheetFile: sheetPath, shots = { ranges: [], 까닭: '' } }) {
  if (!passData) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', `fps=${1 / FRAME_STEP}`, '-q:v', '3', path.join(dir, 'f%04d.jpg')],
      { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    if (r.status !== 0) throw new Error('장면 뽑기 실패: ' + String(r.stderr || '').trim().slice(0, 200));
  }
  const images = ocrFolder(dir);
  const seen = new Map();
  const all = new Map(); // 걸리지 않은 줄까지 — 흰 기본 글자는 장면 그림을 봐야 안다
  const texts = [];
  for (const image of images) {
    const t = (Number(String(image.name).match(/(\d+)/)[1]) - 1) * FRAME_STEP;
    for (const line of linesOf(image, { allowHan })) {
      texts.push(line.text);
      const key = `${norm(line.text).slice(0, 20)}|${Math.round(line.x0 / 24)}|${Math.round(line.y0 / 24)}`;
      const one = all.get(key) || { text: line.text, line, times: [], frames: [], box: line.box };
      one.times.push(t);
      one.frames.push(image.name);
      all.set(key, one);
      const problems = problemsOf(line);
      if (!problems.length) continue;
      const item = seen.get(key) || { text: line.text, problems, times: [], frames: [], box: line.box };
      item.times.push(t);
      item.frames.push(image.name);
      seen.set(key, item);
    }
  }
  const isSteady = (item) => item.times.some((t, i) => i > 0 && Math.abs(t - item.times[i - 1] - FRAME_STEP) < 0.01);
  const candidates = [...all].filter(([, one]) => isSteady(one));
  const results = whiteMeasurements(file, dir, candidates, passData);
  for (const [index, [key, one]] of candidates.entries()) {
    const r = results[index];
    if (!r?.plain) continue;
    let run = 1, best = 1;
    one.times.forEach((t, i) => { run = i > 0 && Math.abs(t - one.times[i - 1] - FRAME_STEP) < 0.01 ? run + 1 : 1; best = Math.max(best, run); });
    const chars = [...String(one.text).replace(/\s/g, '')];
    const clean = chars.filter((c) => /[\p{L}\p{N}'"“”‘’.,!?…:-]/u.test(c)).length / Math.max(1, chars.length) >= 0.95; // 「c:℃아않 파리만 날려요」 같은 잘못 읽은 줄은 빼고
    let kind = norm(one.text).length > 6 && best >= 2 && clean && r.ringDark < 0.45 ? 'white' : 'whiteShort';
    if (kind === 'white' && inShot(one.times, shots.ranges)) kind = 'whiteShot';
    const p = { kind, text: `바탕 얼룩 ${Math.round(r.bgStd)} · 흰 글자 둘레 어두운 칸 ${Math.round(r.ringDark * 100)}%` };
    if (seen.has(key)) seen.get(key).problems.push(p);
    else seen.set(key, { text: one.text, problems: [p], times: one.times, frames: one.frames, box: one.box });
  }
  const steady = [...seen.values()].filter(isSteady);
  const frames = new Map();
  for (const item of steady) {
    const name = item.frames[0];
    if (!frames.has(name)) frames.set(name, { name, boxes: [] });
    frames.get(name).boxes.push(item.box);
  }
  const sheetFile = sheet([...frames.values()], dir, sheetPath);
  fs.rmSync(dir, { recursive: true, force: true });
  const findings = [];
  const sheetRel = sheetFile ? path.relative(repo, sheetFile).split(path.sep).join('/') : null;
  for (const kind of Object.keys(KINDS)) {
    const hits = steady.filter((item) => item.problems.some((p) => p.kind === kind));
    if (!hits.length) continue;
    const examples = hits.slice(0, 2).map((item) => `${item.times[0].toFixed(1)}초 「${item.text.slice(0, 18)}」 ${item.problems.find((p) => p.kind === kind).text}`);
    findings.push({ level: FIX_KINDS.has(kind) ? FIX : LOOK, code: `text-${kind}`, kind, where: label, count: hits.length, examples, sheet: sheetRel,
      ...(kind === 'whiteShot' ? { note: `까닭: ${shots.까닭}` } : {}) });
  }
  return { findings, text: texts.join('\n') };
}

// 같은 틀로 만든 판(LAB 나라별 판 넷 등)은 같은 자리에서 같은 줄이 걸린다. 종류마다 한 줄로 합치되, 영상마다 군데 수와 장면표는 모두 남기고
// 예는 가장 많이 걸린 영상에서 든다.
function mergeAcrossFiles(list) {
  const byCode = new Map();
  for (const f of list) {
    if (!byCode.has(f.code)) byCode.set(f.code, []);
    byCode.get(f.code).push(f);
  }
  const short = (where) => where.split('/').slice(-2).join('/');
  return [...byCode.values()].map((group) => {
    const top = [...group].sort((a, b) => b.count - a.count)[0];
    const sheets = group.map((f) => f.sheet).filter(Boolean);
    const counts = group.length > 1 ? `(${group.map((f) => `${short(f.where)} ${f.count}`).join(' · ')})` : '';
    return { level: group.some((f) => f.level === FIX) ? FIX : LOOK, code: top.code, where: group.length > 1 ? `영상 ${group.length}개` : top.where,
      message: `${KINDS[top.kind]} ${group.reduce((n, f) => n + f.count, 0)}군데${counts} — ${top.examples.join(' · ')}${top.note ? ` · ${top.note}` : ''}${sheets.length ? ` · 장면표 ${sheets.join(' · ')}` : ''}` };
  });
}

function ocrCover(file, dir, label, { allowHan }) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(file, path.join(dir, 'cover' + (path.extname(file).toLowerCase() === '.png' ? '.png' : '.jpg')));
  const [image] = ocrFolder(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  if (!image || Math.abs(image.width / image.height - 9 / 16) > 0.02) return [];
  const hits = linesOf(image, { allowHan }).map((line) => ({ line, problems: problemsOf(line) })).filter((x) => x.problems.length);
  // 영상과 같이 걸린 종류마다 한 줄(몇 군데, 예 둘)로 모은다.
  return Object.keys(KINDS).map((kind) => {
    const mine = hits.filter((x) => x.problems.some((p) => p.kind === kind));
    if (!mine.length) return null;
    const examples = mine.slice(0, 2).map((x) => `「${x.line.text.slice(0, 18)}」 ${x.problems.find((p) => p.kind === kind).text}`);
    return { level: LOOK, code: 'cover-safe-area', where: label, message: `표지 ${KINDS[kind]} ${mine.length}군데 — ${examples.join(' · ')}` };
  }).filter(Boolean);
}

// ⑰ 소리 빈자리(10-31) — 합계와 가장 긴 자리가 다 넘으면 고칠 것, 하나만 넘으면 확인할 것(문턱과 실측은 tools/소리빈자리.js)
function gapFinding(r) {
  if (r.pass) return null;
  const where = r.gaps.slice(0, 6).map((g) => `${g.start.toFixed(1)}~${g.end.toFixed(1)}`).join(' · ') + `초${r.gaps.length > 6 ? ` 외 ${r.gaps.length - 6}곳` : ''}`;
  const measured = `말 사이 소리가 완전히 빈 자리 합 ${r.total.toFixed(1)}초 · 최장 ${r.longest.toFixed(1)}초(${where})`;
  if (r.fix) {
    return { level: FIX, code: 'audio-gap', message: `${measured} — 기준 합 ${소리빈자리.TOTAL_LIMIT}초 · 최장 ${소리빈자리.LONGEST_LIMIT}초 안. 배경음이 없거나 영상보다 짧으면 이렇게 빈다 — 영상 길이만큼 이어 깔고 다시 렌더 → 음량 마감(현장노트 영상 「18초 배경음」)` };
  }
  return { level: LOOK, code: 'audio-gap', message: `${measured} — 일부러 둔 정적인지 듣고, 배경음이 끊긴 자리면 고친다` };
}

// ── 영상 하나 ──
// light(11-10): 나라 판본(돌림 판) 영상은 올림 규격 · 음량만 본다 — 그림 · 박자 · 뼈대 · 맹검은 동결한 원본의 검사를 따르고(설계 17 · 20),
// 조판은 글자 검사 기록이 본다(rotationFindings가 그 기록의 지문을 지금 파일과 맞춘다). 판본 26개에 정지 · 한 구성 · 글자표를 다시 돌리면
// 원본과 같은 확인할 것이 판본 수만큼 되풀이된다(11-10 모의: 「원본과 뼈대 자리이 다르다」 열 줄).
async function checkVideo(file, out, opts) {
  const ocrDir = opts.skipOcr ? undefined : fs.mkdtempSync(path.join(out, '장면_'));
  try { return await inspectVideo(file, out, { ...opts, ocrDir }); }
  finally { if (ocrDir) fs.rmSync(ocrDir, { recursive: true, force: true }); }
}

async function inspectVideo(file, out, { ocrDir, compareHomage, skipOcr, repo, allowHan, label = path.basename(file), homage = null, shots, light = false, framing = null }) {
  const 사전 = await import(pathToFileURL(path.join(__dirname, '영상사전검사.mjs')).href);
  const 음량 = await import(pathToFileURL(path.join(__dirname, '음량마감.mjs')).href);
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, where: label, message });
  const slug = label.replace(/\.[^.]+$/, '').replace(/[\\/]+/g, '_');
  let passData;
  const report = await 사전.inspectMedia({ video: file, ocrDir, onPass: data => { passData = data; }, out: path.join(out, '영상사전검사_' + slug) });
  for (const issue of report.issues) {
    if (['audio-level', 'audio-peak'].includes(issue.code)) continue; // ④에서 공용 기준으로 본다
    const hard = issue.severity === 'error' || ['upload-video-bitrate', 'upload-video-codec', 'upload-pixel-format', 'upload-audio-bitrate'].includes(issue.code);
    add(hard ? FIX : LOOK, 'media-' + issue.code, `${issue.at == null ? '' : `${issue.at.toFixed(1)}초 · `}${issue.message}`);
  }
  const m = report.media;
  if (Math.min(m.width, m.height) < 1080) add(FIX, 'resolution', `${m.width}×${m.height} — 올림 화질은 1080×1920 이상(v2 §2-4)`);
  if (Math.abs(m.width / m.height - 9 / 16) > 0.01) {
    const 가로 = framing && framing.가로 && isLandscape(m.width, m.height) ? framing.가로 : '';
    add(가로 ? LOOK : FIX, 'aspect', `${m.width}×${m.height} — 쇼츠·릴스는 9:16${가로 ? ` · 「가로판」: ${가로}` : ''}`);
  }
  const loud = m.loudness;
  if (!loud || loud.integratedLufs == null) add(LOOK, 'loudness-unknown', '음량을 재지 못했다(소리가 없거나 무음)');
  else if (!음량.passes({ I: loud.integratedLufs, peak: loud.truePeakDbfs }, 음량.DEFAULTS)) {
    add(FIX, 'loudness', `${loud.integratedLufs} LUFS · 최대 ${loud.truePeakDbfs} dBFS — 공용 기준 ${음량.DEFAULTS.target}±${음량.DEFAULTS.tolerance} LUFS·최대 ${음량.DEFAULTS.ceiling} dBFS(node tools/음량마감.mjs <렌더.mp4>로 다시 담는다)`);
  }
  if (light) {
    const stat = fs.statSync(file);
    return { findings, ocrFindings: [], ocrText: '', size: stat.size,
      summary: { 바이트: stat.size, 수정: new Date(stat.mtimeMs).toISOString(), sha256: report.inputs.video.sha256, 길이: Math.round(m.duration * 10) / 10,
        해상도: `${m.width}×${m.height}`, 평균Mbps: Math.round(((stat.size * 8) / m.duration) / 1e5) / 10, 오디오비트레이트: m.audioBitrates,
        음량: loud?.integratedLufs ?? null, 봉우리: loud?.truePeakDbfs ?? null, 판본: true,
        사전검사: path.relative(repo, report.reportPath).split(path.sep).join('/') } };
  }
  if (compareHomage) homage = compareHomage(passData);
  const still = 정지.analyze(file, { passData });
  if (!still.pass) {
    const long = still.runs.filter((x) => !x.endCard).map((x) => `${x.start.toFixed(1)}~${x.end.toFixed(1)}초`);
    const 원본도 = homage && stillLikeOriginal(still, homage.orig);
    add(원본도 ? LOOK : FIX, 'still', `거의 멈춘 시간 ${still.still.toFixed(1)}초(${Math.round(still.ratio * 100)}%)${long.length ? ` · 1.5초 넘는 정지 ${long.join(', ')}` : ''} — 기준 15% 이하·끝 화면 말고 1.5초 넘는 정지 없음(v2 §2-4)`
      + (원본도 ? ` · 원본도 ${Math.round(homage.orig.멈춤.비율 * 100)}%가 멈췄고 나란히가 맞아 확인할 것으로 둔다(원본처럼 멈춘 칸마다 새 것이 나오는지 본다)` : ''));
  }
  const sf = stutterFinding(still, framing);
  if (sf) add(sf.level, sf.code, sf.message);
  const 구성 = 한구성.analyze(file, { passData });
  for (const s of 구성.long) {
    const 원본도 = homage && compositionLikeOriginal(s, homage.orig, 구성.segments.length ? 구성.segments[구성.segments.length - 1].end : s.end);
    const 판단 = framing && framing.한구성 && framing.한구성.ranges.length && inComposition(s, framing.한구성.ranges) ? framing.한구성.까닭 : '';
    add(원본도 || 판단 ? LOOK : FIX, 'one-composition', `${s.start.toFixed(1)}~${s.end.toFixed(1)}초 한 구성 ${s.length.toFixed(1)}초${s.endCard ? '(끝 화면 — 6초까지)' : ''} — 같은 장면에서 글 강조 · 테 · 밝기만 바뀌는 칸은 4초 안으로 줄이거나 장면을 바꾼다(제작 절차 3 · 10-28)`
      + (원본도 ? ' · 원본도 같은 자리가 한 구성이고 나란히가 맞아 확인할 것으로 둔다' : '') + (판단 ? ` · 「한구성판단」: ${판단}` : ''));
  }
  let gap = null;
  try {
    gap = 소리빈자리.analyze(file, { passData });
    const f = gapFinding(gap);
    if (f) add(f.level, f.code, f.message);
  } catch (error) {
    add(LOOK, 'audio-gap-unknown', `소리 빈자리를 재지 못했다(${error.message}) — 말 사이가 비지 않는지 귀로 듣는다`);
  }
  if (!still.end) add(LOOK, 'end-card-unknown', '끝 화면을 재지 못했다(마지막 12초 안에 화면 전체가 바뀌는 컷이 없음) — 4초 안팎인지 눈으로 본다');
  else if (still.end.length < END_CARD[0] || still.end.length > END_CARD[1]) add(LOOK, 'end-card', `끝 화면 ${still.end.length.toFixed(1)}초(${still.end.start.toFixed(1)}초 컷부터) — v2 §2-4 「4초 안팎」`);
  let ocr = { findings: [], text: '' };
  if (!skipOcr) {
    try { ocr = ocrVideo(file, ocrDir, label, { passData, allowHan, repo, sheetFile: path.join(out, `글자표_${slug}.jpg`), shots }); } catch (error) {
      add(LOOK, 'ocr-failed', `글자 인식을 못 했다(${error.message}) — 글자 크기·안전 영역은 눈으로 본다`);
    }
  }
  const stat = fs.statSync(file);
  const video = report.inputs.video;
  const stream = Math.round(((stat.size * 8) / m.duration) / 1e5) / 10;
  return {
    findings, ocrFindings: ocr.findings, ocrText: ocr.text, size: stat.size,
    summary: { 바이트: stat.size, 수정: new Date(stat.mtimeMs).toISOString(), sha256: video.sha256, 길이: Math.round(m.duration * 10) / 10,
      해상도: `${m.width}×${m.height}`, 평균Mbps: stream, 오디오비트레이트: m.audioBitrates, 음량: loud?.integratedLufs ?? null, 봉우리: loud?.truePeakDbfs ?? null,
      정지: `${Math.round(still.ratio * 100)}%${still.pass ? ' 통과' : ' 고칠 것'}`, 끝화면: still.end ? Math.round(still.end.length * 10) / 10 : null,
      끊김: stutterSummary(still, sf),
      한구성: Math.round(구성.longest * 100) / 100,
      ...(gap ? { 소리빈자리: { 합: Math.round(gap.total * 100) / 100, 최장: Math.round(gap.longest * 100) / 100, 자리: gap.gaps.length } } : {}),
      사전검사: path.relative(repo, report.reportPath).split(path.sep).join('/') },
  };
}

// ── ⑮ 원본과 나란히(10-28) ──
// (⑱ 미학 맹검 판정은 tools/lib/미학관문.js — 예약 큐도 같은 판정으로 걸 편을 고른다)

// 오마주(제작 절차 「오마주」)는 원본 컷 · 박자 1:1이 기본이다. 10-29부터 만든 편 폴더는 원본이 있어야 하고(없으면 준비.json 「원본없음」에 까닭),
// 원본이 정지 장면 칸으로 짜였으면 그만큼 멈춘 우리 편을 ② · ⑬이 막지 않게 한다 — 나란히가 맞을 때만.
const HOMAGE_FROM = '20261029';

// 원본에서도 우리 한 구성 자리(원본 길이에 맞춘 초)의 절반 넘게가 긴 한 구성이었나
function compositionLikeOriginal(seg, orig, ourLength) {
  const k = orig.길이 / (ourLength || orig.길이);
  const a = seg.start * k, b = seg.end * k;
  return (orig.긴구성 || []).some(([s, e]) => Math.min(b, e) - Math.max(a, s) >= 0.5 * (b - a));
}

function stillLikeOriginal(still, orig) {
  return Boolean(orig.멈춤) && still.ratio <= orig.멈춤.비율 + 0.1;
}

function homageOf(bundle) {
  const file = path.join(bundle.dir, '오마주.json');
  return fs.existsSync(file) ? 묶음.readJson(file) : null;
}

// → { findings, per: Map(영상 → { orig, 맞음 }) }
function homageFindings(bundle, videoFiles, { homage = homageOf(bundle), measure = 오마주.measure, probe = 오마주.probe, pending } = {}) {
  const findings = [];
  const per = new Map();
  const add = (level, code, where, message) => findings.push({ level, code, where, message });
  if (!homage) {
    const day = (String(bundle.name).match(/_(\d{8})$/) || [])[1];
    const 까닭 = typeof bundle.prep.원본없음 === 'string' ? bundle.prep.원본없음.trim() : '';
    if (!까닭 && day && day >= HOMAGE_FROM && videoFiles.length) { // 그림 여러 장 편처럼 영상 판이 없으면 묻지 않는다
      add(FIX, 'homage-missing', '오마주', '원본 1:1이 기본이다(10-29부터, 제작 절차 「오마주」) — node tools/오마주.js 분해 <원본 주소> --편 <편 폴더>로 오마주.json을 만들거나, 원본 없이 만든 까닭을 준비.json 「원본없음」에 적는다');
    }
    return { findings, per };
  }
  const 원본 = homage.원본 || {};
  if (!원본.주소 || !(Number(원본.길이) > 0) || !Array.isArray(homage.컷) || !homage.컷.length) {
    add(FIX, 'homage-bad', '오마주.json', '원본 주소 · 길이 · 컷(시작 초)이 없다 — node tools/오마주.js 분해로 다시 만든다');
    return { findings, per };
  }
  if (!오마주.갈래들.includes(homage.갈래)) add(FIX, 'homage-kind', '오마주.json', `「갈래」가 ${오마주.갈래들.join(' · ')} 가운데 하나가 아니다: ${homage.갈래 ?? '없음'}`);
  if (!homage.확정) add(LOOK, 'homage-unconfirmed', '오마주.json', '원본 컷 · 박자를 눈으로 확정하지 않았다(칸.jpg · 첫3초.jpg로 보고 「확정」: true)');
  const 뼈 = homage.뼈대 || {};
  const 반전정함 = Number.isFinite(뼈.반전) || (뼈.반전 === null && homage.확정); // 반전이 없는 원본은 확정 뒤 null
  if (!Number.isFinite(뼈.끝) || !반전정함) {
    add(LOOK, 'homage-skeleton', '오마주.json', '「뼈대」(훅 · 반전 · 끝이 시작하는 원본 초 — 반전이 없는 원본이면 확정 뒤 null)를 칸을 보고 채우지 않았다');
  }
  const orig = { 길이: Number(원본.길이), 컷: homage.컷, 박자: homage.박자 || homage.컷, 뼈대: homage.뼈대 || null, 긴구성: homage.긴구성 || [], 멈춤: homage.멈춤 || null };
  function compareFile(file, data) {
    let r;
    try { r = 오마주.compare(orig, { 길이: probe(file).길이, ...measure(file, data) }, { 다르게: homage.다르게 }); } catch (error) {
      add(LOOK, 'homage-failed', path.basename(file), `원본과 나란히 재지 못했다(${error.message}) — node tools/오마주.js 나란히 <편 폴더>`);
      return null;
    }
    for (const x of r.항목) {
      if (x.맞음) continue;
      add(x.다르게 ? LOOK : FIX, 'homage-' + x.이름.replace(/\s+/g, ''), path.basename(file),
        `원본과 ${x.이름}이 다르다 — ${x.글}${x.다르게 ? ` · 다르게: ${x.다르게}` : ' — 원본 1:1로 고치거나, 바꿀 까닭을 오마주.json 「다르게」에 적는다(제작 절차 「오마주」)'}`);
    }
    // ② · ⑬ 내림은 「다르게」 없이 모든 항목이 실제로 맞고 원본 컷을 눈으로 확정했을 때만(10-28 Fable P1 — 까닭 글만 적어 E8 꼴이 빠져나갔다)
    per.set(file, { orig, 맞음: r.맞음, 그대로: Boolean(homage.확정) && r.항목.every((x) => x.맞음) });
    return per.get(file).그대로 ? per.get(file) : null;
  }
  for (const file of videoFiles) {
    if (pending) pending.set(file, data => { pending.delete(file); return compareFile(file, data); });
    else compareFile(file);
  }
  return { findings, per };
}

// ── ⑭ 목소리(10-28) ──
// 10-28 점검: Typecast 「하나」의 감탄사(「Nope!」)가 깨진 채 퀴즈 여섯 편에 나갔고(유호님 「전부 지지직, 특히 no」), E8에는 다시 산
// 바리스타 목소리가 아니라 그 전 파일이 들어갔다. 지금까지 목소리 결함은 tools/나레이션굽기.mjs 경고뿐이라 렌더 뒤에는 아무도 안 봤다.
// 기계로 가르는 것은 최고 음높이(560Hz — 깨진 줄은 594~645Hz, 깨끗한 소진 세기 1.0은 498Hz) · Typecast 원본 잘림 · 목소리 엉킴이다.
// 엉킴(tools/목소리엉킴.py)은 줄 하나로는 못 가른다(깨진 「Nope!」 11%, 깨끗한 줄도 자음이 많으면 20~60%) — 목소리마다 줄을 모아
// 프레임 가중 평균을 낸다. 여자 목소리는 하나 25~33% · 소진 0% · 진희 2% · 미선 4% · 혜리 5~8%로 갈리지만(현장노트 영상 「하나」),
// 기본음이 낮은 남자 목소리는 결함 없이도 45~65%라(범수) 중앙 기본음 165Hz 이상인 목소리만 15%를 문턱으로 본다. 파이썬 · numpy가
// 없으면 엉킴만 확인할 것으로 남긴다.
const TANGLE_LIMIT = 15;
const TANGLE_MIN_F0 = 165;
// 남자 목소리는 이름으로도 뺀다(11-27). 기본음만으로 가르면 일레븐 v4 Taehyung(LAB 친구, 11-26 유호님이 들어 보고 「A로 하자」)이
// 웃음 줄 · 보통 줄 모두 190~410Hz로 잡혀 문턱 안에 든다. 고르신 판(「추울 때」 v4b 다섯 줄)이 이 셈으로 23.6%, 「키읔」 웃음 줄 넷이 56.9%였다.
// 12-02 유호님이 까몽 · 마린 정본으로 고정하신 Typecast 남자 어린이 캐릭터 모르(Moru) · 우니(Woony)도 같은 까닭으로 함께 뺀다(모르 기본음 430~470Hz, 웃음·외침 줄 19.5%).
// 이 문턱은 Typecast 여자 목소리의 모음 지지직(하나 25~33%)을 가르려고 맞춘 것이다. 음높이 · 잘림 검사는 남자 목소리에도 그대로 한다.
const MALE_VOICES = /^(범수|모르|Moru|우니|Woony|ElevenLabs v4 (Taehyung|MrK))$/;

// 목소리엉킴.py 출력 「<경로>\t엉킨 프레임  12.1% · … · 프레임 66 · 최고 음높이 525Hz · 중앙 기본음 240Hz」 → { 경로: {pct, frames, f0} }
// 경로에 탭이 들어 있어도 되도록 마지막 탭에서 가른다.
function parseTangle(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const tab = line.lastIndexOf('\t');
    if (tab <= 0) continue;
    const file = line.slice(0, tab);
    const rest = line.slice(tab + 1);
    const m = rest.match(/엉킨 프레임\s+([\d.]+)%.*프레임 (\d+).*중앙 기본음 ([\d.]+)Hz/);
    if (m) out[path.resolve(file)] = { pct: Number(m[1]), frames: Number(m[2]), f0: Number(m[3]) };
  }
  return out;
}

// 목소리(Typecast 목소리 id, 모르면 폴더)마다 프레임 가중 엉킴 % · 중앙 기본음 → 엉킨 목소리 [{voice, pct, f0, lines}]
function tangledVoices(files, measured) {
  const groups = new Map();
  for (const v of files) {
    const r = measured[path.resolve(v.wav)];
    if (!r || !r.frames) continue;
    const g = groups.get(v.voice) || { voice: v.voice, frames: 0, sum: 0, f0s: [], lines: 0 };
    g.frames += r.frames; g.sum += r.pct * r.frames; g.f0s.push(r.f0); g.lines += 1;
    groups.set(v.voice, g);
  }
  return [...groups.values()].map((g) => {
    const f0s = g.f0s.sort((a, b) => a - b);
    return { voice: g.voice, pct: Math.round((g.sum / g.frames) * 10) / 10, f0: f0s[Math.floor(f0s.length / 2)], lines: g.lines };
  }).filter((g) => g.f0 >= TANGLE_MIN_F0 && !MALE_VOICES.test(String(g.voice)) && g.pct > TANGLE_LIMIT);
}
// 줄 파일 찾기: 준비.json 「목소리」(편 폴더 기준 폴더 · 파일 목록)가 있으면 그것만, 없으면 편 폴더의 나레이션굽기 vo.json 줄과
// remotion/public/vo 아래 wav(관용구 퀴즈처럼 vo.json 없이 굽는 편). 시험 · 후보 폴더(억양시험 등)는 영상에 안 들어가니 뺀다.
const VOICE_SKIP = /^(node_modules|out|\.git|시안|판|게시|.*시험.*|.*후보.*|old|test)$/i;
const VOICE_TOOL = 'tools/나레이션굽기.mjs';

function voiceFiles(bundle) {
  const found = new Map();
  const add = (wav, json = null, made = null, declared = null) => {
    if (!found.has(wav) && fs.existsSync(wav)) found.set(wav, { wav, json: json && fs.existsSync(json) ? json : null, id: path.basename(wav, path.extname(wav)), made, ...(declared ? { declared } : {}) });
  };
  const listed = [].concat(bundle.prep.목소리 || []).filter((x) => typeof x === 'string' && x.trim());
  const walk = (dir, depth, { all, skip }) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const manifest = entries.find((e) => e.isFile() && e.name === 'vo.json');
    if (manifest) {
      try {
        const m = 묶음.readJson(path.join(dir, 'vo.json'));
        const made = Date.parse(m.made || '') || null;
        // 다른 도구(일레븐.py)가 더한 줄은 줄 기록 json이 없고 vo.json 「voice」에 목소리 이름만 있다 — 그 이름으로 묶는다(11-27)
        if (m.tool === VOICE_TOOL) for (const l of m.lines || []) add(path.join(dir, path.basename(l.src || `${l.id}.wav`)), path.join(dir, `${l.id}.json`), made, typeof l.voice === 'string' && l.voice.trim() ? l.voice.trim() : null);
      } catch { /* 깨진 목록은 아래 wav 훑기로 */ }
    }
    for (const e of entries) {
      if (e.isDirectory() && depth < 6 && !(skip && VOICE_SKIP.test(e.name))) walk(path.join(dir, e.name), depth + 1, { all: all || (e.name === 'vo' && /[\\/]public$/.test(dir)), skip });
      else if (e.isFile() && all && /\.wav$/i.test(e.name)) add(path.join(dir, e.name), path.join(dir, e.name.replace(/\.wav$/i, '.json')));
    }
  };
  if (listed.length) {
    for (const p of listed) {
      const f = 묶음.resolve(bundle, p);
      if (f && fs.existsSync(f) && fs.statSync(f).isFile()) add(f, f.replace(/\.wav$/i, '.json'));
      else if (f) walk(f, 0, { all: true, skip: false });
    }
  } else {
    walk(bundle.dir, 0, { all: false, skip: true });
  }
  return [...found.values()];
}

// ── 목소리 감속(12-02) ──
// ffmpeg atempo 감속(나레이션굽기 speed < 1)은 소리 조각을 겹쳐 늘려 목소리가 물먹은 듯 울리고 떨린다. Typecast tempo 0.8 미만도 축 늘어진다.
// 11-26 뒤 LAB 편들이 tempo 0.7~0.75 위에 speed 0.66~0.86을 겹쳐 0.5배속처럼 망가졌다(12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」).
// 구운 줄 기록(<id>.json) · 음성/계획.json · 편의 별도 음성 스크립트(음성/*.py — 일레븐.py가 SPEED 표로 atempo를 걸었다)를 모두 본다.
const SLOW_SPEED = 1;
const SLOW_TEMPO = 0.8;
const 수값 = (x) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN);
const 느린값 = (list, limit) => list.map(수값).find((x) => Number.isFinite(x) && x < limit);

// 음성/계획.json(나레이션굽기 계획) 줄마다 speed < 1 · tempo < 0.8 → { speed: ['id(speed 0.8)'], tempo: [...] }.
// lines(또는 줄 · segments) · variants · versions 꼴을 다 받고, tempo는 줄 → 판 defaults → 계획 defaults 차례로 물려받는다(나레이션굽기와 같다)
function planSlowdown(dir) {
  const out = { speed: [], tempo: [], error: null };
  const f = path.join(dir, '음성', '계획.json');
  if (!fs.existsSync(f)) return out;
  let raw;
  try { raw = 묶음.readJson(f); } catch (e) { out.error = String(e.message).slice(0, 120); return out; }
  if (!raw || typeof raw !== 'object') return out;
  const 줄들 = (x) => [...(Array.isArray(x.lines) ? x.lines : []), ...(Array.isArray(x.줄) ? x.줄 : []), ...(Array.isArray(x.segments) ? x.segments : []),
    ...Object.entries(x.variants && typeof x.variants === 'object' ? x.variants : {}).map(([id, l]) => ({ ...l, id: l && l.id != null ? l.id : id }))];
  const 기본 = (raw.defaults && typeof raw.defaults === 'object') ? raw.defaults : {};
  const 판들 = raw.versions && typeof raw.versions === 'object' ? Object.values(raw.versions).filter((v) => v && typeof v === 'object') : [raw];
  const 본speed = new Set(), 본tempo = new Set();
  for (const v of 판들) {
    const 판기본 = v !== raw && v.defaults && typeof v.defaults === 'object' ? v.defaults : {};
    for (const l of 줄들(v)) {
      if (!l || typeof l !== 'object') continue;
      const id = l.id != null ? String(l.id) : '?';
      const sp = 느린값([l.speed], SLOW_SPEED);
      if (sp !== undefined && !본speed.has(id)) { 본speed.add(id); out.speed.push(`${id}(speed ${sp})`); }
      const tp = 느린값([l.tempo ?? l.settings?.tempo ?? 판기본.tempo ?? 기본.tempo], SLOW_TEMPO);
      if (tp !== undefined && !본tempo.has(id)) { 본tempo.add(id); out.tempo.push(`${id}(tempo ${tp})`); }
    }
  }
  return out;
}

// 파이썬 소스에서 문자열 밖의 # 주석만 걷는다. '…' · "…" · '''…''' · """…"""(역슬래시 이스케이프 포함, 접두 r · b · f도 같은 따옴표 규칙)는
// 그대로 남겨 "take#1.wav" 같은 문자열 속 #가 뒤의 실제 코드(atempo=0.66)를 지우지 않게 한다. 닫히지 않은 한 줄 문자열은 그 줄 끝에서 끝난 것으로 본다.
function stripPythonComments(src) {
  const s = String(src ?? '');
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '#') {
      while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i += 1; // 줄바꿈은 남긴다
      continue;
    }
    if (c === '"' || c === "'") {
      const 셋 = s.startsWith(c.repeat(3), i);
      const 끝 = 셋 ? c.repeat(3) : c;
      let j = i + 끝.length;
      while (j < s.length) {
        if (s[j] === '\\') { j += 2; continue; }
        if (s.startsWith(끝, j)) { j += 끝.length; break; }
        if (!셋 && (s[j] === '\n' || s[j] === '\r')) break;
        j += 1;
      }
      j = Math.min(j, s.length);
      out += s.slice(i, j);
      i = j;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

// 파이썬 숫자 리터럴 전체(.7 · 7e-1 · 0.2e1 · 1.)를 잡는다 — 뒤에 글자 · 숫자 · 점이 붙으면 숫자 리터럴이 아니다
const PY_NUMBER = String.raw`((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?![\w.])`;
const 감속수 = (raw) => { const n = Number(raw); return Number.isFinite(n) && n > 0 && n < 1; };

// 편 폴더 음성/*.py의 감속 — 문자열 밖 # 주석을 걷은 코드에서 atempo=<0과 1 사이>, 그리고 atempo를 쓰는 파일의 SPEED = {키: <0과 1 사이>} 항목
// → ['일레븐.py:f2=0.75', …]. 값은 파이썬 숫자 리터럴 전체를 읽어 판단한다(.7 · 7e-1은 감속, 0.2e1 = 2.0은 가속이라 걸지 않는다)
function scanVoiceScriptSlowdown(dir) {
  const out = [];
  const voiceDir = path.join(dir, '음성');
  let names = [];
  try { names = fs.readdirSync(voiceDir).filter((n) => /\.py$/i.test(n)).sort(); } catch { return out; }
  for (const name of names) {
    let text;
    try { text = fs.readFileSync(path.join(voiceDir, name), 'utf8'); } catch { continue; }
    const code = stripPythonComments(text);
    const 본 = new Set();
    const add = (s) => { if (!본.has(s)) { 본.add(s); out.push(s); } };
    for (const m of code.matchAll(new RegExp(String.raw`atempo\s*=\s*` + PY_NUMBER, 'g'))) if (감속수(m[1])) add(`${name}:atempo=${m[1]}`);
    if (/atempo/.test(code)) {
      for (const m of code.matchAll(/SPEED\s*=\s*\{([\s\S]*?)\}/g)) {
        for (const e of m[1].matchAll(new RegExp(String.raw`['"]?([^'"\s:,{}]+)['"]?\s*:\s*` + PY_NUMBER, 'g'))) if (감속수(e[2])) add(`${name}:${e[1]}=${e[2]}`);
      }
    }
  }
  return out;
}

// 줄 파일마다 최고 음높이 · 잘림 · 영상보다 새것인지 → 고칠 것. 「영상보다 새것」은 나레이션굽기가 vo.json에 적은 만든 때(made)와
// 영상 파일 수정 시각(git 밖이라 체크아웃 · 따라가기가 안 건드린다)으로 본다 — wav 수정 시각은 git이 다시 쓰면 바뀌어 못 믿는다
// (퀴즈 #5 줄 57개가 렌더 뒤 시각으로 나왔다). vo.json 없이 구운 줄은 이 셈을 하지 않는다.
// 12-02부터 줄 기록 · 음성/계획.json · 음성/*.py의 감속(speed < 1 · tempo < 0.8 · atempo 0.x)도 고칠 것이다(「목소리속도판단」이 있으면 확인할 것).
async function voiceFindings(bundle, videoFiles, { files = voiceFiles(bundle), scriptText = '' } = {}) {
  const 굽기 = await import(pathToFileURL(path.join(__dirname, '나레이션굽기.mjs')).href);
  const out = [];
  const high = [], clipped = [], newer = [], unread = [];
  const unreadFiles = new Set(); // 같은 이름 다른 폴더 줄을 가르려고 경로로 센다
  const slowSpeed = [], slowTempo = [];
  let top = null;
  const times = videoFiles.filter((f) => fs.existsSync(f)).map((f) => fs.statSync(f).mtimeMs);
  const videoTime = times.length ? Math.min(...times) : null;
  for (const v of files) {
    let meta = null;
    try { meta = v.json ? 묶음.readJson(v.json) : null; } catch { /* 줄 기록 없이 wav만 본다 */ }
    // 감속은 wav를 못 읽어도 줄 기록으로 본다
    const sp = 느린값([meta?.speed, meta?.source?.speed, meta?.line?.speed, meta?.fx?.speed], SLOW_SPEED);
    if (sp !== undefined) slowSpeed.push(`${v.id}(speed ${sp})`);
    const tp = 느린값([meta?.tempo, meta?.source?.tempo, meta?.source?.settings?.tempo, meta?.line?.tempo, meta?.source?.prompt?.tempo], SLOW_TEMPO);
    if (tp !== undefined) slowTempo.push(`${v.id}(tempo ${tp})`);
    let x;
    try { x = 굽기.readWavMono16(v.wav); } catch { unread.push(v.id); unreadFiles.add(path.resolve(v.wav)); continue; }
    const voiceKey = meta?.source?.voice?.name || meta?.source?.voice?.id || (typeof meta?.source?.voice === 'string' ? meta.source.voice : null);
    v.voice = voiceKey || v.declared || path.relative(bundle.dir, path.dirname(v.wav)).split(path.sep).join('/') || '.';
    const pitch = 굽기.topPitch(x);
    if (pitch !== null) top = Math.max(top ?? 0, pitch);
    if (pitch > 굽기.PITCH_WARN) high.push(`${v.id} ${pitch}Hz`);
    let clip = typeof meta?.level?.clippedSource === 'number' ? meta.level.clippedSource : null;
    const voiceId = meta?.source?.voice?.id || meta?.source?.voice;
    if (clip === null && meta?.source?.key && typeof voiceId === 'string') {
      const cached = 타입캐스트.findCached(voiceId, meta.source.key, { copyLegacy: false });
      if (cached?.wav) try { clip = 굽기.clippedSamples(굽기.readWavMono16(cached.wav)); } catch { /* 아래에서 줄 파일로 */ }
    }
    if (clip === null) clip = 굽기.clippedSamples(x);
    if (clip >= 굽기.CLIP_WARN) clipped.push(`${v.id} ${clip}표본`);
    if (videoTime !== null && v.made && v.made > videoTime + 60 * 1000) newer.push(v.id);
  }
  const readable = files.filter((v) => !unreadFiles.has(path.resolve(v.wav)));
  let tangled = [];
  if (readable.length) {
    const r = measureTangle(readable.map((v) => v.wav));
    // 일부 줄만 못 재도 잰 줄의 엉킴 판정은 그대로 낸다
    if (r.error) out.push({ level: LOOK, code: 'voice-tangle-unknown', where: '목소리', message: `목소리 엉킴을 못 쟀다(${r.error}) — 귀로 듣는다` });
    if (r.measured) tangled = tangledVoices(readable, r.measured);
  }
  const where = (list) => list.slice(0, 6).join(' · ') + (list.length > 6 ? ` 외 ${list.length - 6}` : '');
  if (tangled.length) out.push({ level: FIX, code: 'voice-tangle', where: '목소리', message: `목소리 엉킴 — ${tangled.map((g) => `${g.voice} 줄 ${g.lines}개 평균 ${g.pct}%(기본음 ${Math.round(g.f0)}Hz)`).join(' · ')} — 깨끗한 여자 목소리는 0~8%, 지지직 깨지는 하나는 25~33%다. 목소리를 바꿔 다시 굽고(LAB 장부 「목소리」) 다시 렌더한다` });
  if (high.length) out.push({ level: FIX, code: 'voice-pitch', where: '목소리', message: `최고 음높이 ${굽기.PITCH_WARN}Hz 넘는 줄 ${high.length}개 — ${where(high)} — 목소리가 뒤집혀 지지직 깨진다(10-28 「Nope!」 645Hz). 감정 세기 1.0 · seed를 바꿔 다시 사거나 목소리를 바꾸고(LAB 장부 「목소리」) 다시 렌더한다` });
  if (clipped.length) out.push({ level: FIX, code: 'voice-clipped', where: '목소리', message: `원본이 잘린 줄 ${clipped.length}개 — ${where(clipped)} — node tools/나레이션굽기.mjs <계획> --굽기 --줄 <id>로 낮은 크기로 다시 산다` });
  if (newer.length) out.push({ level: FIX, code: 'voice-newer', where: '목소리', message: `영상보다 나중에 바뀐 줄 파일 ${newer.length}개 — ${where(newer)} — 다시 산 목소리가 영상에 안 들어갔을 수 있다(10-28 E8). 다시 렌더한다` });
  // 12-05 쿠키사진: 다시 산 줄을 목소리 폴더(음성/범수)에만 두고 렌더가 읽는 remotion/public/vo로 옮기지 않아, 영상은 줄보다 나중이라
  // 위 「영상보다 나중」을 넘기고 옛 목소리로 구워졌다(최종 확인 미흡 12-05 19:25 — 화면 큰 글과 말이 다른 문장). 같은 이름의 public/vo 줄과 바이트를 견준다.
  // 12-06 공용 작업본 49편을 재 보니 48편은 두 자리가 바이트까지 같고 다른 편은 이 편뿐이었다(관문 실측).
  const publicVo = path.join(bundle.dir, 'remotion', 'public', 'vo');
  const stalePublic = [];
  if (fs.existsSync(publicVo)) {
    for (const v of files) {
      const p = path.join(publicVo, path.basename(v.wav));
      if (path.resolve(p) === path.resolve(v.wav) || !fs.existsSync(p)) continue;
      try { if (!fs.readFileSync(p).equals(fs.readFileSync(v.wav))) stalePublic.push(v.id); } catch { /* 못 읽으면 위 「못 잰 줄」이 알린다 */ }
    }
  }
  if (stalePublic.length) out.push({ level: FIX, code: 'voice-public-stale', where: '목소리', message: `렌더가 읽는 remotion/public/vo의 줄이 목소리 폴더와 다르다 ${stalePublic.length}개 — ${where(stalePublic)} — 다시 산 줄을 public/vo로 옮기지 않으면 옛 목소리로 구워진다(12-05 쿠키사진). 옮기고 다시 렌더한다` });
  if (unread.length) out.push({ level: LOOK, code: 'voice-unread', where: '목소리', message: `16비트 wav가 아니라 못 잰 줄 ${unread.length}개 — ${where(unread)} — 귀로 듣는다` });
  // 감속 — 구운 줄 기록에 이미 있는 id는 계획 줄에서 다시 세지 않는다
  const plan = planSlowdown(bundle.dir);
  const idOf = (s) => s.replace(/\((?:speed|tempo) [^)]*\)$/, '');
  for (const s of plan.speed) if (!slowSpeed.some((x) => idOf(x) === idOf(s))) slowSpeed.push(s);
  for (const s of plan.tempo) if (!slowTempo.some((x) => idOf(x) === idOf(s))) slowTempo.push(s);
  const scriptSlow = scanVoiceScriptSlowdown(bundle.dir);
  if (slowSpeed.length || slowTempo.length || scriptSlow.length) {
    const prep = 예외.펼침(bundle.prep || {}, bundle.판지문);
    const why = typeof prep.목소리속도판단 === 'string' && prep.목소리속도판단.trim() ? prep.목소리속도판단.trim() : '';
    const parts = [
      slowSpeed.length && `ffmpeg atempo 감속 ${slowSpeed.length}줄: ${where(slowSpeed)}`,
      slowTempo.length && `Typecast tempo 0.8 미만 ${slowTempo.length}줄: ${where(slowTempo)}`,
      scriptSlow.length && `별도 음성 스크립트 감속: ${where(scriptSlow)}`,
    ].filter(Boolean);
    out.push({
      level: why ? LOOK : FIX, code: 'voice-slowdown', where: '목소리',
      message: `목소리 과감속/atempo 감속 — ${parts.join(' · ')} — ffmpeg atempo 감속(speed < 1)과 Typecast tempo 0.8 미만은 물먹은 기계음을 만든다. speed를 빼고 Typecast tempo 0.8~1.0으로 다시 굽는다(12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」)${why ? ` · 「목소리속도판단」: ${why}` : ' — 일부러 둔 속도면 준비.json 「목소리속도판단」에 까닭'}`,
    });
  }
  if (plan.error) out.push({ level: LOOK, code: 'voice-plan-unread', where: '목소리', message: `음성/계획.json을 못 읽어 감속을 못 봤다(${plan.error}) — 계획 줄의 speed · tempo를 눈으로 본다` });
  if (!files.length && String(scriptText).trim()) {
    out.push({ level: LOOK, code: 'voice-none', where: '목소리', message: '목소리 줄 파일(나레이션굽기 vo.json · remotion/public/vo)을 못 찾아 음높이 · 잘림을 못 쟀다 — 준비.json 「목소리」에 렌더에 쓴 줄 파일 폴더를 적는다' });
  }
  return { findings: out, summary: { 줄: files.length, 최고음높이: top, 잘림: clipped.length, 엉킨목소리: tangled.map((g) => `${g.voice} ${g.pct}%`) } };
}

// 줄마다 엉킴 % · 프레임 · 중앙 기본음을 잰다 → { measured } | { measured, error }(일부만 못 잼) | { error }
// 12-10 Wave 5: synk-media-gate voice-check --no-pitch(Rust + SIMD, 목소리엉킴.py analyse()와 같은 셈, 최고 음높이는 안 잰다)를 먼저 쓰고,
// SYNK_VOICE_ENGINE=python · 미설치 · 실패 · 형식 오류면 tools/목소리엉킴.py --python --no-pitch --json을 한 번 부른다.
// 둘 다 묶음째 실패하면(한 줄 디코딩 실패 등) 줄마다 따로 재어 잰 줄의 판정을 살린다.
function measureTangle(wavs, env = process.env) {
  if (!Array.isArray(wavs) || wavs.length === 0) return { measured: {} };
  const rust = measureTangleRust(wavs, env);
  if (rust) return rust;
  const py = measureTanglePython(wavs, env);
  if (py.measured) return { measured: py.measured };
  const useRustInit = String(env.SYNK_VOICE_ENGINE || '').toLowerCase() !== 'python' && fs.existsSync(mediaGateBin(env));
  const usePyInit = !py.실행실패;
  // Rust가 있으면 Python이 없어도(ENOENT) 줄마다 Rust로 따로 재어 잰 줄의 판정을 살린다
  if (wavs.length <= 1 || (!useRustInit && (!usePyInit || !py.종료실패))) return { error: py.error };
  let useRust = useRustInit;
  const measured = {};
  const errors = [];
  for (const w of wavs) {
    const one = useRust ? measureTangleRust([w], env, { quiet: true }) : null;
    if (one) { Object.assign(measured, one.measured); continue; }
    if (!usePyInit) { errors.push(`${path.basename(w)}: ${py.error}`); continue; }
    const p = measureTanglePython([w], env);
    if (p.measured) {
      Object.assign(measured, p.measured);
      useRust = false; // Rust만 못 쓰는 실행기면 줄마다 다시 띄우지 않는다
      continue;
    }
    errors.push(`${path.basename(w)}: ${p.error}`);
  }
  if (errors.length === 0) return { measured };
  const error = errors.join(' · ').slice(0, 160);
  return Object.keys(measured).length > 0 ? { measured, error } : { error };
}

// tools/목소리엉킴.py --python --no-pitch --json → { measured } | { error, 실행실패?, 종료실패? }
// JSON이라 탭 · 줄바꿈 · 「-」로 시작하는 파일 이름도 Rust와 같이 읽고, 검사는 measureTangleRust와 같다.
function measureTanglePython(wavs, env = process.env) {
  if (!Array.isArray(wavs) || wavs.length === 0) return { measured: {} };
  const py = env.SYNK_PYTHON || 'python';
  const r = spawnSync(py, ['-X', 'utf8', path.join(__dirname, '목소리엉킴.py'), '--python', '--no-pitch', '--json', '--', ...wavs], { env, encoding: 'utf8', windowsHide: true, timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) return { error: String(r.error.message || r.error.code).slice(0, 160), 실행실패: true };
  if (r.status !== 0) return { error: (String(r.stderr || '').trim().split('\n').slice(-1)[0].trim() || `종료 ${r.status}`).slice(0, 160), 종료실패: true };
  const measured = 엉킴목록(String(r.stdout || '').trim(), wavs);
  return typeof measured === 'string' ? { error: `목소리엉킴.py JSON ${measured}` } : { measured };
}

// Python 「f'{x:.nf}'」과 같은 반올림(이진 값 그대로, 딱 반이면 짝수 쪽). toFixed는 딱 반을 올려(12.25 → 12.3, 파이썬 12.2)
// parseTangle 값과 어긋날 수 있다. 0 이상 값만 쓴다(엉킨비율 · 중앙기본음).
function pyFixed(x, digits) {
  const exact = x.toFixed(60); // 이진 값의 정확한 십진 전개(0~1e21 범위)
  const dot = exact.indexOf('.');
  const rest = exact.slice(dot + 1 + digits);
  if (/^50*$/.test(rest)) {
    const lastDigit = Number(exact[digits ? dot + digits : dot - 1]);
    if (lastDigit % 2 === 0) return Number(exact.slice(0, digits ? dot + 1 + digits : dot));
  }
  return Number(x.toFixed(digits));
}

// JSON 객체 안 같은 키가 두 번 나오면 true(JSON.parse는 뒤 값으로 조용히 덮는다). 문법은 JSON.parse가 따로 본다.
function JSON중복키(text) {
  const stack = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      const raw = text.slice(i, j + 1);
      i = j + 1;
      const top = stack[stack.length - 1];
      if (top && top.keys && top.expectKey) {
        let key;
        try { key = JSON.parse(raw); } catch { return true; }
        if (top.keys.has(key)) return true;
        top.keys.add(key);
        top.expectKey = false;
      }
      continue;
    }
    if (c === '{') stack.push({ keys: new Set(), expectKey: true });
    else if (c === '[') stack.push({ keys: null });
    else if (c === '}' || c === ']') stack.pop();
    else if (c === ',') { const top = stack[stack.length - 1]; if (top && top.keys) top.expectKey = true; }
    i++;
  }
  return false;
}

const 엉킴수치키 = ['프레임', '엉킨비율', '최악3', '중앙', '중앙기본음', '최고음높이'];
const 유한수 = (v) => typeof v === 'number' && Number.isFinite(v);

// f64 반올림 허용 오차 — 0~1 범위 필드(중앙 · 최악3) 전용. 「3*fl((fl(v1+v2)+v3)/3) - 2*fl((v1+v2)/2)」의 해석적 최악 오차는
// 6*u(u = 2^-53) ≈ 1.33e-15 이하라 2e-15 안에 든다(실측 최대 4.44e-16). 1e-9처럼 크면 계산된 최댓값이 문턱을 넘는 모순 행(최악3=0.1500000001 등)이 통과한다. 목소리엉킴.py _EPS와 같은 값.
const EPS = 2e-15;
// 엉킨비율 허용 오차 — Rust(100.0 * (over as f64 / n as f64)) · Python(100 * (over / n))과 같은 연산 순서로 다시 계산하면
// 100 근처 1 ULP = 1.42e-14이니 2 ULP 여유인 3e-14로 둔다. 1e-11이면 12.50000000001(프레임 8) 같은 값이 통과한다.
const PCT_EPS = 3e-14;
// f0_of()는 SR 16000에서 지연 k ∈ [26, 176]만 고르니 중앙 기본음은 16000/176 ~ 16000/26Hz 안에만 나온다.
const F0_MIN = 16000 / 176 - 1e-6;
const F0_MAX = 16000 / 26 + 1e-6;
// 중앙기본음 이산 격자 — f0_of()는 16000 / k(정수 k ∈ [26, 176])만 내니 중앙값은 홀수 프레임이면 격자값 하나,
// 짝수 프레임이면 두 격자값의 평균이다. 목소리엉킴.py _기본음맞음()과 같은 조건.
// F0_EPS는 615Hz 근처 1 ULP(1.14e-13)의 약 90배 여유다.
const F0_SR = 16000, F0_LO = 26, F0_HI = 176, F0_EPS = 1e-11;
// top_pitch()는 48000Hz에서 지연 t ∈ [56, 400]에 포물선 보간(±0.5)을 더하니 최고음높이는 이 범위 안에만 나온다.
const PITCH_MIN = 48000 / 400.5;
const PITCH_MAX = 48000 / 55.5;

function 기본음맞음(f0, n) {
  if (!(F0_SR / F0_HI - F0_EPS <= f0 && f0 <= F0_SR / F0_LO + F0_EPS)) return false;
  if (n % 2 === 1) {
    // 파이썬 round()와 달리 Math.round는 .5를 올리지만, 격자값과 F0_EPS 안이어야 하니 결과가 같다.
    const k = Math.round(F0_SR / f0);
    return k >= F0_LO && k <= F0_HI && Math.abs(F0_SR / k - f0) <= F0_EPS;
  }
  for (let k1 = F0_LO; k1 <= F0_HI; k1++) {
    const rem = 2 * f0 - F0_SR / k1;
    if (rem <= 0) continue;
    const k2 = Math.round(F0_SR / rem);
    if (k2 >= k1 && k2 <= F0_HI && Math.abs(0.5 * (F0_SR / k1 + F0_SR / k2) - f0) <= F0_EPS) return true;
  }
  return false;
}
// 엉킨비율 · 중앙 · 최악3이 summarise() 산식(100·over/n, 중앙값, 큰 셋 평균)으로 함께 나올 수 있는 값인지 — 목소리엉킴.py _수치맞물림()과 같다.
// 정렬한 비율 v[0..n-1]이 [lo(i), hi(i)] 안(문턱 넘은 over개는 맨 위)에 있을 때 중앙 · 큰 셋 평균이 함께 나올 수 있는지를 n마다 정확히 본다.
function 엉킴수치맞물림(m, limit) {
  const n = m.프레임;
  const { 엉킨비율: pct, 중앙: med, 최악3: w3 } = m;
  const over = Math.round((pct * n) / 100);
  if (!(over >= 0 && over <= n) || Math.abs(pct - 100 * (over / n)) > PCT_EPS) return false;
  // 문턱을 모르면 over 구간 없이 [0, 1]만 본다
  if (!Number.isFinite(limit)) return 엉킴구간맞음(n, med, w3, () => 0, () => 1);
  if (limit < 0 && over !== n) return false;
  if (limit >= 1 && over !== 0) return false;
  const lim = Math.min(1, Math.max(0, limit));
  const lo = (i) => (i >= n - over ? lim : 0);
  const hi = (i) => (i < n - over ? lim : 1);
  return 엉킴구간맞음(n, med, w3, lo, hi);
}

function 엉킴구간맞음(n, med, w3, lo, hi) {
  const max = Math.max, min = Math.min;
  if (n === 1) return Math.abs(med - w3) <= EPS && lo(0) - EPS <= med && med <= hi(0) + EPS;
  if (n === 2) return Math.abs(med - w3) <= EPS && lo(0) + lo(1) - EPS <= 2 * med && 2 * med <= hi(0) + hi(1) + EPS;
  if (n === 3) {
    const s = 3 * w3 - med;
    return lo(1) - EPS <= med && med <= hi(1) + EPS
      && lo(0) + max(med, lo(2)) - EPS <= s && s <= min(med, hi(0)) + hi(2) + EPS;
  }
  if (n === 4) {
    const v3 = 3 * w3 - 2 * med;
    return max(med, lo(3)) - EPS <= v3 && v3 <= hi(3) + EPS
      && lo(1) <= min(med, hi(1)) + EPS
      && max(med, lo(2)) <= min(v3, hi(2)) + EPS
      && lo(1) + max(med, lo(2)) - EPS <= 2 * med && 2 * med <= min(med, hi(1)) + min(v3, hi(2)) + EPS;
  }
  if (n === 5) {
    const s = 3 * w3 - med;
    return lo(2) - EPS <= med && med <= hi(2) + EPS
      && max(med, lo(3)) + max(med, lo(4)) - EPS <= s && s <= hi(3) + hi(4) + EPS;
  }
  if (n === 6) {
    const a = max(med, lo(3), 2 * med - hi(2));
    const b = min(hi(3), 2 * med - lo(2));
    return a <= b + EPS
      && a + max(a, lo(4)) + max(a, lo(5)) - EPS <= 3 * w3 && 3 * w3 <= b + hi(4) + hi(5) + EPS;
  }
  let a;
  if (n % 2 === 1) {
    const mid = (n - 1) / 2;
    if (!(lo(mid) - EPS <= med && med <= hi(mid) + EPS)) return false;
    a = med;
  } else {
    const m1 = n / 2 - 1, m2 = n / 2;
    a = max(med, lo(m2), 2 * med - hi(m1));
    const b = min(hi(m2), 2 * med - lo(m1));
    if (!(a <= b + EPS)) return false;
  }
  return max(a, lo(n - 3)) + max(a, lo(n - 2)) + max(a, lo(n - 1)) - EPS <= 3 * w3
    && 3 * w3 <= hi(n - 3) + hi(n - 2) + hi(n - 1) + EPS;
}

// voice-check 한 행 — tools/목소리엉킴.py 형식맞음()과 같은 조건. 「모음없음」 행과 수치 행은 서로 배타다.
// 이 검사는 늘 --no-pitch로 부르니 기본(pitch=false)은 최고음높이 null만 받는다.
function 엉킴행맞음(m, file, limit = 0.35, { pitch = false } = {}) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.파일 !== file) return false;
  const keys = Object.keys(m);
  if ('모음없음' in m) return m.모음없음 === true && keys.length === 2;
  if (keys.length !== 7 || !엉킴수치키.every((k) => k in m)) return false;
  // 프레임 상한 1e12 — 목소리엉킴.py _최대프레임과 같은 값(Rust 4시간 상한의 약 144만 프레임에 넉넉한 여유).
  return Number.isSafeInteger(m.프레임) && m.프레임 >= 1 && m.프레임 <= 1e12
    && 유한수(m.엉킨비율) && m.엉킨비율 >= 0 && m.엉킨비율 <= 100
    && 유한수(m.최악3) && m.최악3 >= 0 && m.최악3 <= 1
    && 유한수(m.중앙) && m.중앙 >= 0 && m.중앙 <= 1
    && 유한수(m.중앙기본음) && m.중앙기본음 >= F0_MIN && m.중앙기본음 <= F0_MAX && 기본음맞음(m.중앙기본음, m.프레임)
    && (pitch ? m.최고음높이 === null || (유한수(m.최고음높이) && m.최고음높이 >= PITCH_MIN && m.최고음높이 <= PITCH_MAX) : m.최고음높이 === null)
    && 엉킴수치맞물림(m, limit);
}

// voice-check JSON 글 → measured(parseTangle과 같은 값) | 실패 사유 글자
function 엉킴목록(text, wavs) {
  let list;
  try {
    if (JSON중복키(text)) return '중복 키';
    list = JSON.parse(text);
  } catch {
    return 'JSON 아님';
  }
  if (!Array.isArray(list) || list.length !== wavs.length) return '파일 수 다름';
  if (!list.every((m, i) => 엉킴행맞음(m, wavs[i]))) return '행 형식 오류';
  const measured = {};
  for (const m of list) {
    if (m.모음없음 === true) continue; // parseTangle도 「모음 없음」 줄은 뺀다
    measured[path.resolve(m.파일)] = { pct: pyFixed(m.엉킨비율, 1), frames: m.프레임, f0: pyFixed(m.중앙기본음, 0) };
  }
  return measured;
}

// synk-media-gate voice-check --no-pitch → { measured }(parseTangle과 같은 값) | null(파이썬으로). quiet면 폴백 사유를 적지 않는다.
function measureTangleRust(wavs, env = process.env, opts = {}) {
  if (String(env.SYNK_VOICE_ENGINE || '').toLowerCase() === 'python') return null;
  if (!Array.isArray(wavs) || wavs.length === 0) return { measured: {} };
  const bin = mediaGateBin(env);
  if (!fs.existsSync(bin)) return null;
  const 폴백 = (why) => { if (!opts.quiet) process.stderr.write(`[media-gate] 올리기전검사 목소리엉킴 폴백: ${why}\n`); return null; };
  const r = spawnSync(bin, ['voice-check', '--no-pitch', '--', ...wavs], { env, encoding: 'utf8', windowsHide: true, timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) return 폴백(`실행 실패(${r.error.code || r.error.message})`);
  if (r.status !== 0) return 폴백(`종료 ${r.status}`);
  const measured = 엉킴목록(String(r.stdout || '').trim(), wavs);
  return typeof measured === 'string' ? 폴백(measured) : { measured };
}

// ── 링크 ──
// 우리 주소(끝 행동 링크)는 응답 200이어야 한다. 남의 출처 주소는 봇을 막는 곳(401·403·429)이 있어 확인만 하고, 없는 주소(404·410)는 고친다.
const OWN_HOSTS = /(^|\.)(synk\.im|yuhobuilds\.tistory\.com|synklab\.substack\.com|blog\.naver\.com)$/i;

async function checkLinks(list) {
  const out = [];
  for (const raw of list) {
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let own = false;
    try { own = OWN_HOSTS.test(new URL(url).hostname); } catch { /* 주소 꼴이 아니면 남의 주소로 본다 */ }
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (SYNK upload check)' } });
      if (r.status >= 200 && r.status < 300) continue;
      if (own || [404, 410].includes(r.status) || r.status >= 500) out.push({ level: FIX, code: 'link', where: '링크', message: `${raw} 응답 ${r.status} — ${own ? '끝 행동 링크는 응답 200이어야 한다' : '없는 주소다'}` });
      else out.push({ level: LOOK, code: 'link-blocked', where: '링크', message: `${raw} 응답 ${r.status} — 봇을 막는 곳일 수 있어 브라우저로 한 번 연다` });
    } catch (error) {
      out.push({ level: LOOK, code: 'link-unknown', where: '링크', message: `${raw} 확인 못 함(${error.name === 'TimeoutError' ? '시간 초과' : error.message}) — 나중에 다시 연다` });
    }
  }
  return out;
}

// ── 가져갈 프롬프트(10-22) ──
// yuhobuilds 편은 보는 사람이 가져갈 프롬프트를 synk.im/prompts에 한 항목으로 올리고 준비.json 「프롬프트」에 {id, 주소}를 적는다
// (docs/마케팅/맞춤도구/prompts/README.md). 칸이 없으면 확인할 것(맞지 않는 편이면 까닭을 남은위험에), 있으면 프롬프트.json에
// 그 항목이 있는지와 공개 페이지가 응답 200이고 그 항목(id="…")을 싣고 있는지 본다 — 주소 뒤 #id는 서버로 가지 않아 200만으로는 모른다.
const PROMPTS_PAGE = 'https://synk.im/prompts/';
const PROMPTS_DATA = ['docs', '마케팅', '맞춤도구', 'prompts', '프롬프트.json'];
const PROMPTS_FROM = '2026-10-23'; // 이 날 슬롯부터 — 그 전 편(이미 올라갔거나 예약된 편)은 칸이 없어도 짚지 않는다

async function promptFindings(prep, { repo, fetchImpl = fetch, skipLinks = false } = {}) {
  if (prep.브랜드 !== 'yuhobuilds' || !(String(prep.슬롯 || '') >= PROMPTS_FROM)) return [];
  const out = [];
  const add = (level, code, message) => out.push({ level, code, where: '프롬프트', message });
  const p = prep.프롬프트;
  if (!p || typeof p !== 'object' || !p.id) {
    add(LOOK, 'prompt-missing', '준비.json 「프롬프트」({"id","주소"})가 없다 — 이 편의 가져갈 프롬프트를 synk.im/prompts에 올려 적는다(프롬프트가 맞지 않는 편이면 까닭을 남은위험에)');
    return out;
  }
  const want = PROMPTS_PAGE + '#' + p.id;
  if (p.주소 !== want) add(FIX, 'prompt-url', `「주소」가 ${p.주소 || '없음'} — ${want}로 적는다`);
  let items = null;
  try { items = JSON.parse(fs.readFileSync(path.join(repo, ...PROMPTS_DATA), 'utf8')).항목 || []; } catch (error) { add(LOOK, 'prompt-data', `프롬프트.json을 읽지 못했다(${error.message})`); }
  if (items && !items.some((it) => it.id === p.id)) add(FIX, 'prompt-item', `프롬프트.json에 「${p.id}」 항목이 없다 — 항목을 더하고 빌드·공개한다`);
  if (skipLinks) return out;
  try {
    const r = await fetchImpl(PROMPTS_PAGE, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (SYNK upload check)' } });
    if (r.status !== 200) add(FIX, 'prompt-page', `${PROMPTS_PAGE} 응답 ${r.status} — 공개 페이지가 열려야 한다`);
    else if (!(await r.text()).includes(`id="${p.id}"`)) add(FIX, 'prompt-unpublished', `공개된 ${PROMPTS_PAGE}에 「${p.id}」 항목이 아직 없다 — node docs/마케팅/맞춤도구/build.mjs prompts 뒤 tools/공개.js로 올린다`);
  } catch (error) {
    add(LOOK, 'prompt-unknown', `${PROMPTS_PAGE} 확인 못 함(${error.name === 'TimeoutError' ? '시간 초과' : error.message}) — 나중에 다시 연다`);
  }
  return out;
}

function kitCheck(bundle, file, out) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'SNS키트굽기.js'), file, '--out', out], { encoding: 'utf8', windowsHide: true, timeout: 300000 });
  const failed = String(r.stdout || '').split('\n').filter((l) => l.includes('✗')).map((l) => ({ level: FIX, code: 'kit', where: path.basename(file), message: l.trim() }));
  // 검사 도구가 죽거나(크롬·시간 초과) 걸린 장 없이 실패로 끝나면 통과로 치지 않는다.
  if (r.error || (r.status !== 0 && !failed.length)) {
    const why = r.error ? r.error.message : String(r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' ');
    failed.push({ level: FIX, code: 'kit-run', where: path.basename(file), message: `SNS 키트 검사를 끝내지 못했다(${why.slice(0, 200) || `종료 ${r.status}`}) — 다시 돌린다` });
  }
  return failed;
}

// 편 폴더 기준 이름표(「게시/01-mn/video.mp4」). 워크트리에서 돌려 영상이 공용 작업본에 있어도 같은 이름표가 되게 저장소 기준 경로에서 편 경로를 뗀다.
function labelOf(bundle, file) {
  const 편 = path.relative(bundle.repo, bundle.dir).split(path.sep).join('/');
  const rel = 묶음.rel(bundle, file);
  return rel.startsWith(`${편}/`) ? rel.slice(편.length + 1) : rel;
}

// ⑨ 틱톡 판. 같은 말을 쓰는 틱톡 계정엔 같은 최종본을 올리되, 끝 말이 인스타 키워드 DM · 유튜브 고정 댓글을 가리키면 틱톡엔 그 길이 없다.
// 짝 틱톡 계정이 매일 판 줄에 있으면 빠진 판은 ⑩이 본다(같은 말을 두 번 하지 않는다).
function tiktokFindings(plates, prep, known = {}) {
  const out = [];
  const add = (code, where, message) => out.push({ level: LOOK, code, where, message });
  const accounts = new Set(plates.map((p) => p.account));
  for (const p of plates) {
    const pair = TIKTOK_PAIR[p.account];
    if (!pair || !p.video || accounts.has(pair) || prep.틱톡없음 || known[pair]?.dailyLine) continue;
    add('tiktok-plate', p.account, `짝 틱톡 판(${pair})이 없다 — 제작 절차 4 「틱톡 판」. 달지 않을 까닭이 있으면 준비.json 「틱톡없음」에 적는다`);
  }
  for (const t of plates.filter((p) => p.platform === 'tiktok' && p.video)) {
    for (const p of plates) {
      if (p === t || !p.video || p.video.path !== t.video.path) continue;
      if (p.platform === 'instagram' && p.keywordDm) add('tiktok-ending', t.account, `키워드 DM(「${p.keywordDm}」) 인스타 판과 같은 영상이다 — 끝 말이 DM을 약속하면 끝 말만 바꾼 틱톡판을 렌더한다`);
      if (p.platform === 'youtube' && p.texts.pinnedComment) add('tiktok-ending', t.account, '고정 댓글이 있는 유튜브 판과 같은 영상이다 — 끝 말이 고정 댓글을 가리키면 끝 말만 바꾼 틱톡판을 렌더한다');
    }
  }
  return out;
}

// 이해 시험 기록(12-15) — 게시/이해시험.json의 1~5 숫자 점수만 근거로 센다. 기획.md 자유 문장과 문자열 감상은 읽지 않는다.
// 12-16 r2(A1·A2·GA2~GA6): 열린 키 금지어·괄호 빼기 추측을 걷어 내고 닫힌 허용 모양만 받는다.
// 모양 A {재미, 이해, …메타} 또는 모양 B {결과: [{재미, 이해, …}], …메타}. 허용 밖 키가 하나라도 있으면 무효다.
const 원본씨앗 = new Set(['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube', 'lab-us-youtube']);
const 허용최상위키 = new Set(['편', '영상', '시각', '날짜', '재미', '이해', '넘김초', '메모', '결과']);
const 허용결과키 = new Set(['재미', '이해', '넘김초', '한줄', '메모']);
const 일반객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 점수유효 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5;
const 넘김초유효 = (v) => v === undefined || v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const 글유효 = (v) => v === undefined || typeof v === 'string';

function 이해시험기록유효(data) {
  if (!일반객체인가(data)) return false;
  if (Object.keys(data).some((k) => !허용최상위키.has(k))) return false;
  if (!['편', '영상', '시각', '날짜', '메모'].every((k) => 글유효(data[k]))) return false;
  if (!넘김초유효(data.넘김초)) return false;
  if (data.결과 === undefined) return 점수유효(data.재미) && 점수유효(data.이해);
  if (!Array.isArray(data.결과) || data.결과.length < 1) return false;
  for (const k of ['재미', '이해']) if (data[k] !== undefined && !점수유효(data[k])) return false;
  return data.결과.every((item) => 일반객체인가(item) &&
    Object.keys(item).every((k) => 허용결과키.has(k)) &&
    점수유효(item.재미) && 점수유효(item.이해) &&
    넘김초유효(item.넘김초) && 글유효(item.한줄) && 글유효(item.메모));
}

// 12-15부터 새 LAB 이야기 원본에만 적용한다. 원본 안에 나라 판본이 함께 있어도 원본은 검사한다.
function audienceTestFindings(bundle) {
  const { prep = {}, dir } = bundle;
  const name = bundle.name || path.basename(String(dir || ''));
  const 날짜 = /_(\d{8})[a-z]?$/i.exec(name)?.[1];
  if (!날짜 || 날짜 < REFORM_FROM || !validYmd(날짜)) return [];
  const 판 = 이야기대상(bundle);
  if (!판.대상 || 실사칸인가(판.형식)) return [];
  if (prep.나라판본 || prep.원본편) return [];
  if (Array.isArray(prep.판) && prep.판.length &&
      prep.판.every((p) => (p?.돌림 || p?.두채널자동) && !원본씨앗.has(String(p.계정 || '').trim()))) return [];

  try {
    if (이해시험기록유효(묶음.readJson(path.join(dir, '게시', '이해시험.json')))) return [];
  } catch { /* 파일이 없거나 깨졌으면 기록 미비 */ }

  // 12-16 r2 GA1: 「이야기판단」 사유로 확인할 것으로 낮추던 예외는 없앴다. 유효한 점수 기록이 없으면 언제나 고칠 것이다.
  const code = 'lab-story-missing-audience-test';
  const where = '게시/이해시험.json';
  const message = '2026-12-15 이후 새 LAB 이야기 원본은 이해 시험(낯선이시험) 정형 기록이 필요하다 — `node tools/낯선이시험.js`로 이해·재미 점수(1~5 숫자)와 넘김 초수를 확인하고 `게시/이해시험.json`에 {"재미": 4, "이해": 5} 또는 {"결과": [{"재미": 4, "이해": 5}]} 모양으로 남긴다(허용 밖 키는 무효)';
  return [{ level: FIX, code, where, message }];
}

// ⑩ 매일 판. 한 편은 그 줄의 모든 계정에 간다(유호님 10-26 「하루에 모든 계정에 하나씩」). 막힌 계정(dailyBlocked)은 빼고 본다.
// 막힌 계정에 판이 달려 있으면 고칠 것 — 14시 게시 세션 · 검토 링크 「함께」가 판대로 걸기 때문이다(11-01 틱톡 @yuhobuilds 쉼, 유호님 「쉬게 해」).
// 그 판단(blocked-plate)은 아래 closedFindings가 게시결과를 보고 낸다(11-11 밤 P1-넷6 — 여기서 게시결과 없이 내던 것을 옮겼다).
// 11-10 LAB 39계정: 돌림 판(판 「돌림」: true — tools/돌림표.js가 계정 · 날을 정한다)과 「LAB 나라별」 줄은 「그 줄의 모든 계정」으로 보지 않고
// 아래 rotationFindings가 칸 · 판본 · 계정 준비를 본다. 시작 전(dailyFrom 「미정」) 계정과, 이 편 형식(준비.json 「돌림」.형식)의 칸이 없는 계정
// (텔레그램은 21:00 노래뿐)은 판이 없어도 된다.
function dailyFindings(plates, prep, known = {}) {
  const out = [];
  const have = new Set(plates.map((p) => p.account));
  const excused = prep.빠진판 && typeof prep.빠진판 === 'object' && !Array.isArray(prep.빠진판) ? prep.빠진판 : {};
  const format = prep.돌림?.형식 || null;
  const own = plates.filter((p) => !p.raw?.돌림);
  const lines = [...new Set(own.map((p) => known[p.account]?.dailyLine).filter(Boolean))].filter((l) => l !== 'LAB 나라별');
  for (const line of lines) {
    for (const [key, a] of Object.entries(known)) {
      if (a.dailyLine !== line || a.dailyBlocked || T.notStarted(a) || have.has(key) || String(excused[key] || '').trim()) continue;
      if (a.platform === 'tiktok' && prep.틱톡없음) continue;
      if (format && Array.isArray(a.dailyFormats) && !a.dailyFormats.includes(format)) continue;
      out.push({ level: LOOK, code: 'daily-plate', where: key, message: `매일 판 「${line}」 계정인데 판이 없다 — 판을 달거나, 못 가면 준비.json 「빠진판」에 {"${key}": "까닭"}` });
    }
  }
  return out;
}

// ⑩ 돌림 판(11-10, 설계 1 · 4 · 5 · 22) — 판마다: 돌림 계정인지, 현지 시각이 이 편 형식의 칸인지, 씨앗이 아니면 프로필 · 예약 경로가
// 확인됐는지, 판 파일이 그 계정 판본(rotationVersion 또는 countryCode)의 파일인지, 그 판본의 검수(sns-계정.json labRotation.판본검수 —
// 기본 뜻 · 글자)가 지금 파일 · 글의 지문과 맞는지(내용을 고치면 뜻 검수가, 다시 렌더하면 글자 검수가 무효 — tools/돌림표.js versionState).
// 닫힌 계정 · 닫힌 칸(11-11 P2-8): 아직 안 연 계정(dailyFrom 「미정」 · 그 날짜 전)의 판은 손으로 단 판도, 계정을 닫거나 칸을 닫은 뒤 남은 돌림 판도
// 고칠 것이다(tools/게시장부.js closedCell — 걸기도 같은 셈으로 막는다). 이미 걸린 판(예약됨 · 거는 중 …)은 확인할 것 — 플랫폼 예약을 거둘지 본다.
// 게시된 판은 보지 않는다. posted = 계정 → 게시결과 상태(없으면 안 건 판으로 본다).
// 막힌 계정(원장 dailyBlocked — 플랫폼 경고 · 쉼으로 멈춘 계정)의 판도 같은 세 갈래다(11-11 밤 Fable 5.2 다시 검수 P1-넷6): 이미 나간 판은 안 보고,
// 걸린 판은 확인할 것(blocked-plate-booked), 안 건 판만 고칠 것(blocked-plate). 게시결과를 안 보고 모두 고칠 것으로 내던 동안에는, 경고로 한 계정을
// 멈추면 그 계정이 이미 받은(나간 · 걸린) 원본마다 편 전체가 고칠 것이 되어 다른 계정 판까지 못 걸렸다 — 씨앗 계정이면 돌림 원본 전부가 묶인다.
// 걸기도 같은 셈으로 막힌 계정을 거절한다(tools/게시장부.js closedCell — P2-넷7).
// 「걸린 판」 = 플랫폼에 실제로 걸린 상태(「예약됨」 · 「거는 중」)뿐이다(11-12 다시 검수 3 P1-막1). 「실패 · 보류 · 취소됨 · 지움이 아닌 모든 상태」로 보던 동안에는
// 작업실 「승인 대기」(검토 링크 승인 전) · 「확인 필요」 · 스레드 「대기」 · 「놓침」 · 「손으로」가 확인할 것으로 내려가 편이 통과했고, 그대로 승인 · 게시가 갔다
// (tools/작업실예약.js · 스레드 21시 작업은 dailyBlocked를 보지 않는다). 그 상태들은 아직 플랫폼에 안 걸린 판이라 고칠 것이다 — 승인하지 말고 거둔다.
const ON_PLATFORM = new Set(['예약됨', '거는 중']);
const NOT_GOING = new Set(['실패', '보류', '취소됨', '지움']);
function closedFindings(bundle, plates, { posted = null } = {}) {
  const out = [];
  for (const p of plates) {
    const a = bundle.accounts?.[p.account];
    const why = 장부.closedCell(a, p.time, { rotation: Boolean(p.raw?.돌림) });
    if (!why) continue;
    const state = posted ? posted.get(p.account) || null : null;
    if (state === '게시됨') continue;
    const booked = ON_PLATFORM.has(state);
    // 줄은 있는데 아직 플랫폼에 걸리지 않은 판(승인 대기 · 확인 필요 · 대기 · 놓침 · 손으로 …)
    const pending = Boolean(state) && !booked && !NOT_GOING.has(state);
    const again = p.raw?.돌림 ? 'node tools/돌림표.js --다시 --쓰기로 다시 짠다' : '판에서 뺀다';
    const cancel = `이 판은 「${state}」 상태다(아직 플랫폼에 걸리지 않았다) — 승인하지 말고 작업실에서 취소한다(작업실 판이면 node tools/작업실예약.js 취소 <편 폴더> — 그 편의 등록 전체를 거두니, 이 판을 뺀 뒤 나머지 계정 판을 다시 등록한다. 스레드 「대기」 · 손으로 올릴 판이면 올리지 않는다). 그 뒤 `;
    if (장부.blockedWhy(a)) {
      // 걸린 판은 스스로 거두지 않는다 — 14시 게시 지시문(「스스로 거두지 않고 보고 맨 위에」)이 유호님 허락 범위다(11-12: 「플랫폼 경고면 거둔다」던 문구를 맞춤)
      if (booked) out.push({ level: LOOK, code: 'blocked-plate-booked', where: p.account, message: `${why} — 그런데 이 판은 이미 「${state}」 상태다. 스스로 거두지 않는다 — 보고 맨 위에 계정 · 편 · 공개 시각과 막힌 까닭을 적는다(거둘지는 유호님이 정한다. 거두기로 하면 그 플랫폼 예약을 내린 뒤 node tools/게시장부.js 끝 … --상태 실패 --확인 …)` });
      else if (pending) out.push({ level: FIX, code: 'blocked-plate', where: p.account, message: `${why} — ${cancel}${p.raw?.돌림 ? again : `판에서 빼고 준비.json 「빠진판」에 {"${p.account}": "쉼"}을 적는다`}` });
      else out.push({ level: FIX, code: 'blocked-plate', where: p.account, message: `${why} — ${p.raw?.돌림 ? again : `판에서 빼고 준비.json 「빠진판」에 {"${p.account}": "쉼"}을 적는다`}` });
    } else if (booked) {
      out.push({ level: LOOK, code: 'closed-cell-booked', where: p.account, message: `${why} — 그런데 이 판은 이미 「${state}」 상태다. 플랫폼 예약을 거둘지 본다(공개 전 예약을 다른 편으로 바꿔 거는 것은 상시 승인 안)` });
    } else if (pending) {
      out.push({ level: FIX, code: 'closed-cell', where: p.account, message: `${why} — 닫힌 계정 · 칸의 판이다. ${cancel}${again}(계정 · 칸을 여는 것은 조율 세션 몫)` });
    } else {
      out.push({ level: FIX, code: 'closed-cell', where: p.account, message: `${why} — 닫힌 계정 · 칸의 판이다. ${again}(계정 · 칸을 여는 것은 조율 세션 몫)` });
    }
  }
  return out;
}

// results = 게시결과 줄(「판」 — 안 주면 그 편 게시결과.json을 읽는다): 이미 나간 판은 보지 않고, 이미 걸린 판(예약됨 · 거는 중 …)의 판본이
// 걸린 뒤 무효가 됐으면 고칠 것이 아니라 확인할 것(rotation-version-booked)이다(11-11) — 고칠 것은 그 편의 다른 계정 판까지 막는데 걸린 판은
// 다시 걸 수 없고(플랫폼 예약부터 내려야 한다), 알리는 일은 예약큐 경고 「걸린 돌림 판의 판본이 걸린 뒤 바뀜」이 맡는다.
// 두 채널 자동 판(「두채널자동」 — tools/두채널편성.js가 단 나라 판본 판)도 같은 판본 파일을 거는 판이라 쓸날 · 판본 검수 · 걸린 뒤 바뀜을 똑같이 본다
// (12-03 교차 검수 GB1 — 영상 지문은 그대로인데 CN 판본 뜻 검수를 「고칠 것」으로 바꿔도 두 채널 판이 검사를 지났다). 칸 셈(rotation-slot)만은 돌림 판만이다:
// LAB 두 채널 계정은 이야기 원본을 21:00 칸(원장 칸 형식은 노래)에 건다.
function rotationFindings(bundle, plates, { ledger = null, results = undefined } = {}) {
  const out = [];
  const gen = plates.filter((p) => p.raw?.돌림 || p.raw?.두채널자동);
  if (!gen.length) return out;
  const redo = (p) => (p.raw?.돌림 ? 'node tools/돌림표.js --다시 --쓰기' : '판에서 빼고 node tools/두채널편성.js --쓰기');
  const add = (level, code, where, message) => out.push({ level, code, where, message });
  const format = bundle.prep.돌림?.형식;
  if (!FORMATS.includes(format)) { add(FIX, 'rotation-format', '준비.json', `돌림 판이 있는데 「돌림」.형식(${FORMATS.join(' · ')})이 없다`); return out; }
  const cfg = (ledger || 묶음.readJson(path.join(bundle.repo, 'docs', '마케팅', 'sns-계정.json')) || {}).labRotation || {};
  const required = Array.isArray(cfg.판본검수) && cfg.판본검수.length ? cfg.판본검수 : ['뜻', '글자'];
  const states = new Map();
  let rows = results;
  if (rows === undefined) { try { rows = 묶음.readJson(path.join(bundle.dir, '게시', '게시결과.json')).판 || []; } catch { rows = []; } }
  for (const p of gen) {
    const row = 장부.rowOf(rows || [], p.account);
    if (row && row.상태 === '게시됨') continue; // 이미 나간 판 — 그 뒤에 판본을 고쳐도 이 판이 걸 일을 막지 않는다
    const booked = 장부.held(row);
    const a = bundle.accounts[p.account];
    if (!a || !Array.isArray(a.dailyFormats)) { add(FIX, 'rotation-account', p.account, '돌림 계정이 아니다(sns-계정.json dailyFormats 없음) — 판을 빼고 node tools/돌림표.js로 다시 셈한다'); continue; }
    const at = Date.parse(p.time || '');
    if (p.raw?.돌림 && Number.isFinite(at)) {
      const local = T.localTime(at, T.tzOf(a));
      const slot = T.slotFor(p.time, a);
      if (slot.format !== format || slot.time !== local) add(FIX, 'rotation-slot', p.account, `현지 ${local}(${a.timeZone || 'Asia/Seoul'})은 이 계정의 ${format} 칸이 아니다(칸: ${T.allSlots(a, T.localDate(at, T.tzOf(a))).map((s) => `${s.time} ${s.format || ''}`.trim()).join(' · ')}) — node tools/돌림표.js --다시`);
    }
    // 쓸날(11-12) — 쓸날 없는(「미정」) 노래 원본의 판 · 쓸날 전 날짜의 판. 걸기도 같은 셈으로 거절한다(tools/게시장부.js readyDayWhy). 걸린 판은 확인할 것.
    const early = 장부.readyDayWhy(bundle.prep, p.raw, a);
    if (early && booked) add(LOOK, 'rotation-ready-day-booked', p.account, `${early} — 그런데 이 판은 이미 「${row.상태}」 상태다. 스스로 거두지 않고 보고 맨 위에 계정 · 편 · 공개 시각을 적는다(쓸날을 미룬 까닭을 아는 조율 세션이 정한다)`);
    else if (early) add(FIX, 'rotation-ready-day', p.account, `${early} — ${redo(p)}로 다시 짠다`);
    // postRouteVerified 「첫판」(첫 판 시험)은 판 하나만 — 그 한도는 돌림 셈(tools/lib/돌림.js)과 게시 장부 「걸기」가 지킨다
    if (!a.rotationSeed && (a.publicProfileComplete !== true || (a.postRouteVerified !== true && a.postRouteVerified !== '첫판'))) {
      add(FIX, 'rotation-ready', p.account, `프로필(publicProfileComplete) · 예약 경로(postRouteVerified — true, 또는 첫 판 시험 「첫판」)가 확인되기 전 계정이다 — 채운 뒤에만 건다(설계 4 · 5)`);
    }
    const key = a.rotationVersion || a.countryCode;
    const v = bundle.prep.돌림.판본?.[key];
    if (!v) { add(FIX, 'rotation-version', p.account, `이 편에 판본 ${key || '(키 없음)'}이 없다`); continue; }
    if (String(v.파일 || '').replace(/\\/g, '/') !== String(p.raw.파일 || '').replace(/\\/g, '/')) add(FIX, 'rotation-version-file', p.account, `판 파일(${p.raw.파일})이 판본 ${key}의 파일(${v.파일})과 다르다`);
    if (!states.has(key)) states.set(key, 돌림표.versionState(bundle.dir, v, required, key, { accounts: bundle.accounts }));
    const st = states.get(key);
    const bookedSha = booked ? 돌림표.bookedSha(p.raw, row) : null; // 줄에 지문이 없는 작업실 판은 판의 지문으로 견준다
    if (!st.ready && booked && st.unreadable && !(bookedSha && st.sha && bookedSha !== st.sha)) {
      // 판본 상태를 못 읽은 것(깨진 원고 · 지도 · 렌더 기록)은 「걸린 뒤 바뀜」과 다른 코드다(11-12 P1-지1) — 내리라고 하지 않는다
      add(LOOK, 'rotation-booked-unreadable', p.account, `판본 ${key}: ${st.why} — 이 판은 이미 「${row.상태}」 상태다. 예약은 내리지 않는다 — 그 파일을 읽히게 고친 뒤 다시 검사한다(읽힌 뒤에도 판본이 못 들면 그때 내린다)`);
    } else if (!st.ready && booked) {
      add(LOOK, 'rotation-version-booked', p.account, `판본 ${key}: ${st.why} — 그런데 이 판은 이미 「${row.상태}」 상태다(걸린 뒤 판본 검수가 무효가 됐다). 그대로 두면 검수 안 된 영상이 예약대로 공개된다 — 공개 전이면 그 플랫폼 예약을 내리고(node tools/게시장부.js 끝 … --상태 실패 --확인 …) ${redo(p)} 뒤 고친 판으로 다시 건다`);
    } else if (!st.ready) add(FIX, 'rotation-version-check', p.account, `판본 ${key}: ${st.why} — 그 판본 검수를 다시 받는다(설계 22)`);
    else if (booked && bookedSha && st.sha && bookedSha !== st.sha) {
      add(LOOK, 'rotation-version-booked', p.account, `판본 ${key}: 건 뒤에 판본 영상을 다시 구웠다(걸린 영상은 옛 판) — 공개 전이면 그 플랫폼 예약을 내리고 새 판으로 다시 건다(node tools/게시장부.js 끝 … --상태 실패 --확인 … → ${redo(p)})`);
    } else if (booked) {
      // 걸린 뒤 게시글만 고친 판(11-11 밤 P1-팔1) — 판본 검수가 다시 서고 영상도 그대로라 위 둘이 조용한데, 예약에는 걸 때의 옛 글이 걸려 있다
      const text = 돌림표.bookedTextProblem(bundle.dir, p.raw, row);
      // 못 읽어 견줄 수 없는 것은 「바뀜」과 다른 코드다(11-12 P1-지1) — 내리라고 하지 않는다
      if (text && text.unreadable) add(LOOK, 'rotation-booked-unreadable', p.account, `판본 ${key}: ${text.why} — 예약은 내리지 않는다. ${text.file ? `${text.file}을(를)` : '그 파일을'} 읽히게 고친 뒤 다시 검사한다(읽힌 뒤에도 글이 걸 때와 다르면 그때 내린다)`);
      else if (text) add(LOOK, 'rotation-version-booked', p.account, `판본 ${key}: ${text.why} — 공개 전이면 그 플랫폼 예약을 내리고 고친 글로 다시 건다(node tools/게시장부.js 끝 … --상태 실패 --확인 … → ${redo(p)})`);
    }
    // 뜻 검사에서 둘 이상이 같이 짚은 줄을 판정(원본 박자 · 한국어를 못 읽는 시험 전제)으로 내린 판본은 그 줄을 보이게 한다 — 판본에서 못 고치는
    // 줄이라 통과시켰지만(설계 20 「동결 뒤 고침은 P0만」), 다음 원본에서 고칠 거리이고 검수자가 판정을 다시 볼 수 있어야 한다(11-10).
    const verdicts = Array.isArray(v.검수?.뜻?.판정줄) ? v.검수.뜻.판정줄 : [];
    if (st.ready && verdicts.length) add(LOOK, 'rotation-verdict', p.account, `판본 ${key}: 뜻 검사에서 둘 이상이 짚은 줄 ${verdicts.length}개를 판정으로 내렸다 — ${verdicts.map((z) => `${z.줄}(${z.갈래})`).join(' · ')}. 판본 글로 못 고치는 줄인지 까닭을 본다(준비.json 돌림.판본.${key}.검수.뜻.판정줄)`);
    // 시험관 수(11-11 P2-7 → P1-넷1) — 넷이어야 할 때 넷보다 적은 시험관으로 통과한 판본은 이제 판본 상태(돌림표 versionState)가 「돌림에 못 든다」로
    // 닫는다: 안 걸린 판은 위의 고칠 것(rotation-version-check), 걸린 판은 확인할 것(rotation-version-booked)으로 뜬다. 「확인할 것 rotation-examiners」로만
    // 보이던 동안 14시 회차가 그런 판 여섯을 걸었고 셋이 넷 시험에서 떨어졌다(11-11).
    // 현지어 대조 기록(11-11 P2-4) — 게시글 줄(제목 · 본문 · 고정 댓글)은 뜻 검사 시험지에 안 실려 현지어 대조만 본다. 판본검수에 「현지어」가 아직
    // 없는 동안(기록을 채우는 중)에는 기록이 없거나 글이 바뀐 판본을 확인할 것으로 보인다 — 판본검수에 들면 versionState가 고칠 것으로 막는다.
    // 대조에서 검수 필요로 나온 줄을 사람 판정으로 넘긴 판본은 그 줄이 보이게 한다(뜻 검사 판정줄과 같은 까닭).
    if (st.ready) {
      const local = 돌림표.localCheckState(bundle.dir, v);
      if (!local.ok && !required.includes('현지어')) add(LOOK, 'rotation-local', p.account, `판본 ${key}: ${local.why} — 게시글 줄(제목 · 본문 · 고정 댓글)은 뜻 검사가 안 본다. node tools/현지어대조.js --판본 <편 폴더> --키 ${key} --기록 --뜻대조 "<직역을 원문과 견준 것>"`);
      if (local.ok && local.판정줄.length) add(LOOK, 'rotation-verdict-local', p.account, `판본 ${key}: 현지어 대조에서 검수 필요로 나온 줄 ${local.판정줄.length}개를 사람 판정으로 넘겼다 — ${local.판정줄.map((z) => `${z.줄}(${String(z.까닭 || '').slice(0, 60)})`).join(' · ')}. 까닭이 맞는지 본다(준비.json 돌림.판본.${key}.검수.현지어.판정줄)`);
    }
    // 시험관의 요약 · 웃음을 사람이 바꾼 판본도 같다(11-11) — 「다름 · 안 웃김」을 「같음」으로 바꾸면 고칠 것이 통과가 된다. 까닭이 보이게 한다.
    const overrides = Array.isArray(v.검수?.뜻?.사람판정) ? v.검수.뜻.사람판정 : [];
    if (st.ready && overrides.length) add(LOOK, 'rotation-verdict-human', p.account, `판본 ${key}: 뜻 검사에서 시험관 판정 ${overrides.length}개를 사람이 바꿨다 — ${overrides.map((o) => `${o.시험관} ${o.칸}(${o.앞} → ${o.뒤})`).join(' · ')}. 까닭을 본다(준비.json 돌림.판본.${key}.검수.뜻.사람판정)`);
  }
  return out;
}

// ⑫ 한 편의 같은 플랫폼 판 둘이 20시간 안이면 고칠 것 — 글자만 다른 거의 같은 영상이 우리 계정 둘에 같은 날 나가지 않게(유호님 10-26,
// LAB 장부 「두 채널 판」 — 버마어 판 시각을 다른 날로). 11-10 LAB 39계정(시간대 25개)부터 「같은 날」은 한국 날짜가 아니라 20시간이다
// (tools/lib/돌림.js ① — 한국 날짜로 나누면 23:30 · 00:30 두 판이 다른 날로 빠져나갔다). 유튜브는 언어가 다른 판끼리는 같은 날 된다.
// 같은 언어 묶음(같은 플랫폼에서 같은 말로 올리는 계정 — 원장 languageGroup, 없으면 판 언어 · 원장 language)은 24시간이다(돌림 ⑥ — 유호님 11-10 지적:
// 같은 언어를 쓰는 나라 계정끼리 같은 영상이 겹치지 않게. 24시간을 띄우면 어느 시간대의 달력으로 봐도 같은 날이 아니다).
const APART_HOURS = 20;
const SAME_LANGUAGE_HOURS = 24;
const { VIDEO_PLATFORMS } = 같은묶음;
const languageGroupOf = (p, accounts) => 같은묶음.묶음말(accounts?.[p.account], p.language);
function samePlatformFindings(plates, { apartHours = APART_HOURS, sameLanguageHours = SAME_LANGUAGE_HOURS, accounts = null } = {}) {
  const list = plates.filter((p) => VIDEO_PLATFORMS.has(p.platform) && Number.isFinite(Date.parse(p.time || '')));
  const groups = new Map(); // 플랫폼(유튜브는 + 언어 묶음) → 20시간(유튜브 같은 언어는 24시간) 안에 붙은 판 무리
  for (const p of list) {
    const key = p.platform === 'youtube' ? `youtube|${languageGroupOf(p, accounts)}` : p.platform;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const out = [];
  for (const [key, ps] of groups) {
    ps.sort((x, y) => Date.parse(x.time) - Date.parse(y.time));
    let run = [ps[0]];
    const apart = key.startsWith('youtube') ? Math.max(apartHours, sameLanguageHours) : apartHours;
    const flush = () => {
      if (run.length < 2) return;
      const hours = Math.round((Date.parse(run[run.length - 1].time) - Date.parse(run[0].time)) / 360000) / 10;
      const tiktok = key === 'tiktok';
      out.push({ level: FIX, code: tiktok ? 'tiktok-same-day' : 'same-platform-close', where: run.map((p) => p.account).join(' · '),
        message: `같은 편의 ${tiktok ? '틱톡' : key.startsWith('youtube') ? '같은 언어 유튜브' : key} 판 ${run.length}개가 ${hours}시간 안에 나간다(${apart}시간 넘게 띄운다) — 돌림 판이면 node tools/돌림표.js --다시(그래도 남으면 한 계정의 돌림 판을 지우고 다음 날 다시 셈한다), 아니면 하나(보통 버마어 판)의 「시각」을 다른 빈 날로(LAB 장부 「두 채널 판」)` });
    };
    for (const p of ps.slice(1)) {
      if (Date.parse(p.time) - Date.parse(run[run.length - 1].time) < apart * 3600000) run.push(p);
      else { flush(); run = [p]; }
    }
    flush();
  }
  // 유튜브 밖의 같은 언어 묶음 — 플랫폼 전체 20시간은 넘겼지만 같은 말 두 계정이 24시간 안인 짝
  const byGroup = new Map();
  for (const p of list) {
    const g = languageGroupOf(p, accounts);
    if (p.platform === 'youtube' || !g) continue;
    const key = `${p.platform}|${g}`;
    if (!byGroup.has(key)) byGroup.set(key, []);
    byGroup.get(key).push(p);
  }
  for (const [key, ps] of byGroup) {
    ps.sort((x, y) => Date.parse(x.time) - Date.parse(y.time));
    for (let i = 1; i < ps.length; i++) {
      const gap = Date.parse(ps[i].time) - Date.parse(ps[i - 1].time);
      if (ps[i].account === ps[i - 1].account || gap < apartHours * 3600000 || gap >= sameLanguageHours * 3600000) continue;
      out.push({ level: FIX, code: 'same-language-close', where: `${ps[i - 1].account} · ${ps[i].account}`,
        message: `같은 편이 같은 언어 묶음(${key.replace('|', ' · ')}) 두 계정에 ${Math.round(gap / 360000) / 10}시간 차이로 나간다(${sameLanguageHours}시간 넘게 띄운다) — 돌림 판이면 node tools/돌림표.js --다시` });
    }
  }
  return out;
}

// ⑩-2 칸 시각(11-10 — 마무리 세션 대조: 버마어 틱톡 판이 양곤 20:00인데 원장 칸은 21:00이었고 아무 도구도 짚지 않았다). 손으로 단 LAB 판의
// 현지 시각이 그 계정 칸(`dailyTimes`)에서 30분 넘게 벗어나면 확인할 것 — 가장 가까운 칸으로 세어지기는 하지만 약속한 현지 시각이 아니다.
// 돌림 판은 rotationFindings의 `rotation-slot`이 고칠 것으로 본다. 이미 예약 · 게시된 판은 보지 않는다(옮기지 않는다).
// 칸 형식(12-07 교차 검수 GC1 — 몽골 B안): 이 편의 형식과 그 판 시각에 그 현지 날짜의 열린 칸 형식이 다르면 고칠 것(slot-format-mismatch) —
// 12-08 한국 09:00(손글씨이름 칸)에 오팔린실사 편을 걸고 14:00에 손글씨이름 편을 건 맞바꿈을 아무 데도 짚지 않았다. 몽골 B안 자체 형식(손글씨이름 · 오팔린실사)이
// 한쪽에라도 걸릴 때만 본다 — 노래 칸을 열기 전 21:00(노래) 칸은 줄 편 · 이야기 편이 채우는 칸이라 이야기 · 노래끼리는 짚지 않는다.
// 편 형식은 LAB이야기관문 편형식판정(12-07 v2 확인 검수 GB1 · CB2) — 준비.json 「형식」 · 「포맷」 · 「돌림」.형식 가운데 아는 칸 형식이 먼저고, 없으면 폴더 이름
// (LAB_오팔린… → 오팔린실사, 몽골 손글씨이름 편 …)으로 짐작한다. 「포맷: 현지어인사」 같은 세부 포맷은 형식이 아니다. 형식을 알 길이 없으면 일반 이야기 편으로 보고,
// 자체 형식 칸(OWN_FORMATS)에 걸렸을 때만 짚는다(GD1 — 이야기 · 노래 칸은 그대로 지난다).
// 칸은 돌림 셈 · 돌림표 · 예약큐 · 성과 표와 같은 셈(T.slotAt 돌아서 · 열린칸만 — 12-07 v2 확인 검수 GD1 · GD2)으로 칸 시각 확인 · 칸 형식 둘 다 고르고,
// 글에는 판의 실제 현지 날짜 · 시각과 세어지는 칸(칸의 현지 날짜 · 칸 시각)을 따로 적는다(울란바토르 12-08 00:10 판은 12-07 20:00 칸).
function slotTimeFindings(bundle, plates, { posted = null } = {}) {
  const out = [];
  if (bundle.prep?.브랜드 !== 'LAB') return out;
  const { 편형식판정, 같은칸형식인가 } = require('./lib/LAB이야기관문.js');
  const 편형식 = 편형식판정(bundle.name || path.basename(String(bundle.dir || '')), bundle.prep || {}) || '';
  for (const p of plates) {
    const a = bundle.accounts?.[p.account];
    const at = Date.parse(p.time || '');
    // 12-07 v3 GE9: timeZone을 생략한 계정도 T.tzOf(a)(기본 Asia/Seoul)로 칸을 센다 — 명시 timeZone을 요구하지 않는다
    if (p.raw?.돌림 || !a || !Array.isArray(a.dailyTimes) || !a.dailyTimes.length || !Number.isFinite(at)) continue;
    if (posted && posted.has(p.account)) continue;
    const { slot: 칸, day, rawDay, rawTime } = T.slotAt(p.time, a, { 돌아서: true, 열린칸만: true });
    // 칸 없는 판(그날 열린 칸이 없고 이웃 날 칸도 6시간 밖 — 줄이 열리기 전)은 닫힌 칸 셈(closedFindings)이 본다
    if (!칸?.time) continue;
    const 실제 = `현지 ${rawDay} ${rawTime}`;
    const 세는칸 = `${day} ${칸.time}`;
    const off = Math.abs(T.zonedMs(day, 칸.time, T.tzOf(a)) - at) / 60000;
    if (off > 30) out.push({ level: LOOK, code: 'slot-time', where: p.account, message: `판 시각이 ${실제}(${T.tzOf(a)})인데 세어지는 칸은 ${세는칸}이고 그날 칸은 ${T.allSlots(a, day).map((s) => `${s.time}${s.format ? ` ${s.format}` : ''}`).join(' · ')}다 — 아직 안 건 판이면 칸 시각으로 맞춘다(이미 예약한 판은 옮기지 않는다)` });
    const 칸형식 = 칸.format || '';
    // GD1(12-09 핵심 등급 검수): 형식 메타가 없는 일반 이야기 편(LAB_겨울_mn_20261215 — 편형식판정 null)이 자체 형식 칸(OWN_FORMATS —
    // 화요일 20:00 댓글참여 등)에 걸려도 놓치지 않는다. 형식 미기재 편은 일반 이야기 편으로 본다(편형식판정의 null 계약은 그대로).
    const 자체칸 = OWN_FORMATS.includes(칸형식);
    const 형식없음칸 = !편형식 && 자체칸;
    if (형식없음칸 || (편형식 && 칸형식 && !같은칸형식인가(칸형식, 편형식) && (자체칸 || OWN_FORMATS.includes(편형식)))) {
      const 편이름 = 편형식 || '이야기(형식 미기재 일반 편)';
      const 같은칸 = T.slotsOn(a, day).find((s) => (편형식 ? 같은칸형식인가(s.format, 편형식) : !OWN_FORMATS.includes(s.format || '')));
      out.push({ level: FIX, code: 'slot-format-mismatch', where: p.account, message: `이 편은 ${편이름} 편인데 판 시각(${실제}, ${T.tzOf(a)})은 ${세는칸} ${칸형식} 칸이다 — ${같은칸 ? `${같은칸.format || 같은칸.time} 칸(현지 ${같은칸.time})으로 「시각」을 옮긴다` : `그날 ${편이름} 칸이 없다 — 칸이 열린 날로 옮긴다`}(아침 · 낮 칸 형식이 맞바뀌지 않게)` });
    }
  }
  return out;
}

// ⑫-2 같은 언어 묶음의 같은 파일(돌림 ⑥ — 유호님 11-10 지적 — 같은 언어를 쓰는 나라 계정끼리 같은 영상이 겹치지 않게). LAB 편에서 같은 플랫폼 ·
// 같은 말 두 계정에 똑같은 영상 파일(지문)이 걸리면 고칠 것. 돌림 판이면 두 계정의 나라별판도 본다 — 표지 · 게시글(원고) 파일이 같거나,
// 판본 글에서 첫 카드(칸 「머리」) · 그 나라 예문(「예문」 · 「상황」) · 끝 질문(「끝질문」) · 게시글(「게시글」)이 같으면 고칠 것. 판본 글에 그 칸이
// 하나도 없어 견줄 수 없으면 확인할 것(눈으로 본다). 배속 · 색만 바꿔 지문을 다르게 하는 길은 쓰지 않는다 — 그래서 글 · 표지까지 본다.
// 칸 · 같음 · 닮음(낱말 겹침 절반 이상 — 11-11 Fable 5.2 끝 판 검수 P3-3)의 셈은 tools/lib/같은언어묶음.js 하나다. 렌더 전 글자 검사(tools/글자검사.js
// 전 · 판본)도 같은 셈으로 짝 판본 글을 본다(11-19 — 「배」 11-17 MX · PY 첫 카드가 같은 채 렌더 · 글자 · 뜻 검사를 다 지나 여기서야 막혔다).
function sameLanguageFindings(bundle, plates) {
  const out = [];
  if (bundle.prep?.브랜드 !== 'LAB') return out;
  const crypto = require('node:crypto');
  const shaMemo = new Map();
  // 이 작업본에 없으면 공용 작업본의 같은 경로(워크트리에는 git 밖 영상이 없다 — tools/lib/공용작업본.js 미디어경로)
  const fileIn = (p) => { if (!p) return null; for (const g of path.isAbsolute(p) ? [p] : [path.join(bundle.dir, p), path.join(bundle.repo || bundle.dir, p)]) { const f = 미디어경로(g); try { if (fs.statSync(f).isFile()) return f; } catch { /* 다음 자리 */ } } return null; };
  const shaOf = (p) => { const f = fileIn(p); if (!f) return null; if (!shaMemo.has(f)) shaMemo.set(f, crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')); return shaMemo.get(f); };
  const groups = new Map();
  for (const p of plates) {
    const g = languageGroupOf(p, bundle.accounts);
    if (!VIDEO_PLATFORMS.has(p.platform) || !g) continue;
    const key = `${p.platform}|${g}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const versions = bundle.prep.돌림?.판본 || {};
  const versionOf = (p) => { const a = bundle.accounts?.[p.account]; return p.raw?.돌림 && a ? versions[a.rotationVersion || a.countryCode] || null : null; };
  const linesOf1 = (v) => { const f = fileIn(v?.글); if (!f) return null; try { const j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); return Array.isArray(j?.줄) ? j.줄 : null; } catch { return null; } };
  for (const [key, ps] of groups) {
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const [x, y] = [ps[i], ps[j]];
      if (x.account === y.account) continue;
      const where = `${x.account} · ${y.account}`;
      const [fx, fy] = [x, y].map((p) => shaOf(p.video?.path || p.raw?.파일) || p.raw?.지문 || null);
      const samePath = Boolean(x.raw?.파일) && String(x.raw.파일).replace(/\\/g, '/') === String(y.raw?.파일 || '').replace(/\\/g, '/');
      if (samePath || (fx && fx === fy)) {
        out.push({ level: FIX, code: 'same-language-same-file', where, message: `같은 언어 묶음(${key.replace('|', ' · ')}) 두 계정에 똑같은 영상 파일이 걸렸다 — 계정마다 나라별판(첫 카드 · 그 나라 예문 · 끝 질문 · 표지 · 게시글이 다른 판)을 따로 만들어 건다. 배속 · 색만 바꾸지 않는다` });
        continue;
      }
      const [vx, vy] = [versionOf(x), versionOf(y)];
      if (!vx || !vy) continue;
      const same = [];
      const [cx, cy] = [shaOf(vx.표지), shaOf(vy.표지)];
      if (cx && cx === cy) same.push('표지');
      const [mx, my] = [shaOf(vx.원고?.[x.platform]), shaOf(vy.원고?.[y.platform])];
      if (mx && mx === my) same.push('게시글(원고 파일)');
      const r = 같은묶음.칸견주기(linesOf1(vx), linesOf1(vy));
      for (const label of r.same) if (!same.includes(label)) same.push(label);
      const { compared } = r;
      const similar = r.similar.map(같은묶음.닮음글);
      if (same.length) out.push({ level: FIX, code: 'same-language-same-lines', where, message: `같은 언어 묶음(${key.replace('|', ' · ')}) 두 계정의 나라별판에서 ${same.join(' · ')}이(가) 같다 — 나라마다 다르게 쓴다(첫 카드 · 그 나라 예문 · 끝 질문 · 표지 · 게시글)` });
      if (similar.length) out.push({ level: LOOK, code: 'same-language-similar', where, message: `같은 언어 묶음(${key.replace('|', ' · ')}) 두 계정의 나라별판에서 ${similar.join(' · ')}이(가) 바꿔 말한 꼴로 닮았다 — 그 나라 말투 · 상황으로 다르게 썼는지 본다(다음에 고칠 때 더 벌린다)` });
      if (!same.length && !compared) out.push({ level: LOOK, code: 'same-language-unchecked', where, message: `같은 언어 묶음(${key.replace('|', ' · ')}) 두 계정의 나라별판 차이를 판본 글로 견주지 못했다(「글」 파일에 머리 · 예문 · 끝질문 칸이 없다) — 첫 카드 · 그 나라 예문 · 끝 질문이 나라마다 다른지 눈으로 본다` });
    }
  }
  return out;
}
const tiktokDayFindings = (plates) => samePlatformFindings(plates); // 옛 이름(시험 · 다른 도구가 부른다)

// 판 시각이 편 슬롯 날인가 → null 또는 확인할 것 글. 슬롯은 그 계정의 현지 날짜로 견준다(11-21 — @synklabusa 영어 편은 현지 21:00(-05:00)이라
// 한국 날짜로는 다음 날이다). 시간대가 없는 계정은 한국 날짜 그대로다.
// LAB 두 채널 판은 그 줄의 목표 칸에 두니(버마어 틱톡은 몽골 틱톡과 다른 날) 편 슬롯과 날이 달라도 된다(10-26).
// 돌림 판(11-10)은 돌림표가 계정마다 날을 어긋나게 정하니 편 슬롯과 날이 다른 것이 정상이다 — 칸은 rotationFindings가 본다.
function slotDayProblem(plate, prep, accounts = {}) {
  const at = Date.parse(plate.time || '');
  if (!Number.isFinite(at) || !/^\d{4}-\d{2}-\d{2}$/.test(prep.슬롯 || '')) return null;
  const a = accounts[plate.account];
  if (a?.dailyLine === 'LAB 두 채널' || plate.raw?.돌림) return null;
  return T.localDate(at, T.tzOf(a)) === prep.슬롯 ? null : `시각 ${plate.time}이 슬롯 ${prep.슬롯} 날이 아니다`;
}

// 한자가 화면 글자로 나와도 되는 판(중국어 · 일본어 판, 샤오훙수) — 영상 · 표지 글자 인식이 한자 줄을 글자로 읽는다
const hanLanguage = (plate) => /^(zh|ja)/.test(plate.language || '') || plate.platform === 'xiaohongshu';

// 판 영상 묶기 — 돌림 아닌 판의 영상(videos: 무거운 검사 · 맹검 · 소리 검사)과 돌림 판(나라 판본)의 영상(versionVideos: 가벼운 검사만).
// 블로그 판 · 영상이 없는 판은 run이 따로 짚으니 넣지 않는다.
function videoGroups(plates) {
  const videos = new Map();
  const versionVideos = new Map();
  for (const plate of plates) {
    if (plate.blog || !plate.video?.exists) continue;
    const into = plate.raw?.돌림 ? versionVideos : videos;
    if (!into.has(plate.video.path)) into.set(plate.video.path, []);
    into.get(plate.video.path).push(plate);
  }
  return { videos, versionVideos };
}

// 영상 검사 차례 — 파일마다 한 번: 돌림 판만 쓰는 파일은 가벼운 검사, 돌림 아닌 판이 쓰는 파일은 무거운 검사. 같은 파일을 돌림 아닌 판과
// 돌림 판이 함께 쓰면(12-03 — lab-cn-xiaohongshu와 돌림 판 lab-cn-douyin이 게시/판본/CN/video.mp4) 무거운 검사 한 번이 두 쪽 판을 다
// 맡는다: 「판」(검사 기록에 남는 계정) · 건너뛰기 · 한자 허용을 두 쪽 판을 합쳐 본다. 돌림 판을 빼면 예약큐가 방금 검사한 판을
// 「검사 뒤 판이 더해짐」으로 헛막고, 돌림 아닌 판만 나갔을 때는 두 쪽이 서로 미뤄 아직 안 나간 돌림 판의 영상이 검사에서 빠졌다.
// 이미 나간 판만 쓰는 파일(예약 · 게시됐고 시각이 지남)은 다시 재지 않는다 — 올릴 것이 없고, 그때 기준으로 이미 본 파일이다. 돌림 원본은
// 씨앗 판이 나간 뒤에 나라 판본이 붙으므로, 다시 재면 뒤에 생긴 규격(오디오 320kbps 등)으로 옛 씨앗 파일이 걸려 새 판본까지 막힌다(11-10 모의).
function videoChecks({ videos, versionVideos }, { posted = new Map(), now = Date.now() } = {}) {
  const outAlready = (p) => DONE.has(posted.get(p.account)) && Date.parse(p.time || '') < now;
  const jobs = [];
  for (const [file, users] of versionVideos) {
    if (videos.has(file) || users.every(outAlready)) continue; // 돌림 아닌 판도 쓰는 파일은 아래 무거운 검사가 함께 본다
    jobs.push({ file, users, light: true, allowHan: true });
  }
  // 아직 안 나간 다른 영상이 있을 때만 이미 나간 파일을 건너뛴다(12-03 교차 검수 GB5) — 나라 판본은 돌림 판(versionVideos)만이 아니라 두 채널 자동 판
  // (「두채널자동」 — 돌림이 아니라 videos에 든다)으로도 붙는다. versionVideos만 보던 동안에는 나간 씨앗 판 + 안 나간 두채널자동 CN 판만 있는 편에서
  // 옛 씨앗 파일을 다시 재 새 CN 판까지 막았다. 모든 판이 이미 나간 편(검사할 새 영상이 없다)은 전처럼 다 잰다.
  const hasPendingOther = versionVideos.size > 0 || [...videos.values()].some((vs) => !vs.every(outAlready));
  for (const [file, own] of videos) {
    const users = [...own, ...(versionVideos.get(file) || [])];
    if (hasPendingOther && users.every(outAlready)) continue;
    jobs.push({ file, users, light: false, allowHan: users.some(hanLanguage) });
  }
  return jobs.map((job) => ({ ...job, 판: [...new Set(job.users.map((p) => p.account))] }));
}

// ㉗ 소리 박자는 기록 전용 관문이다 — 예기치 않은 오류가 나도 등급 「기록」 한 줄만 남기고 검사와 종료 코드를 깨지 않는다(12-07 교차 검수 P1)
async function 소리박자안전(bundle, files, opts = {}, impl = soundRhythmFindings) {
  try {
    const r = await impl(bundle, files, opts);
    return Array.isArray(r) ? r : [];
  } catch (error) {
    return [{ level: '기록', code: 'sound-rhythm-failed', where: '소리 박자', message: `소리 박자 관문이 멈췄다(${String(error && error.message || error).split('\n')[0].slice(0, 160)}) — 게시는 막지 않는다` }];
  }
}
// 소리 박자 끄기 두 길(--소리박자건너뛰기 · SYNK_소리박자=끔)을 실행과 기록 「건너뜀」에 똑같이 쓴다
const 소리박자끔 = (opts = {}) => Boolean(opts.skipSoundRhythm || process.env.SYNK_소리박자 === '끔');
// ㉘ · ㉙ 끄기 두 길도 같은 꼴(플래그 · 환경 변수)
const 시각다양성끔 = (opts = {}) => Boolean(opts.skipVisualDiversity || process.env.SYNK_시각다양성 === '끔');
const 자료PDF끔 = (opts = {}) => Boolean(opts.skipResourcePdf || process.env.SYNK_자료PDF === '끔');
function 건너뜀목록(opts = {}) {
  return [opts.skipOcr && '글자 인식', opts.skipLinks && '링크', opts.skipAudioAudit && '오디오 청취', 소리박자끔(opts) && '소리 박자',
    시각다양성끔(opts) && '시각 다양성', 자료PDF끔(opts) && '자료 PDF', 패러디권리끔(opts) && '패러디 권리', 인물권리끔(opts) && '인물 권리'].filter(Boolean);
}
// ㉘ 시각 다양성은 게시를 막지 않는다 — 관문이 던지면 확인할 것 한 줄(12-07 1차 교차 검수: 멈춘 사실이 묻히지 않게), 어떤 경우에도 고칠 것을 내지 않는다
function 시각다양성안전(bundle, opts = {}, impl = visualDiversityFindings) {
  if (시각다양성끔(opts)) return [];
  try {
    const r = impl(bundle, opts);
    return (Array.isArray(r) ? r : []).filter((f) => f && f.level !== FIX);
  } catch (error) {
    return [{ level: LOOK, code: 'visual-diversity-failed', where: '시각 다양성', message: `시각 다양성 관문이 멈췄다(${관문오류요약(error)}) — 게시는 막지 않는다` }];
  }
}
// ㉙ 자료 PDF — 관문 자체가 던지면 확인할 것 한 줄(자료 PDF는 눈으로 열어 본다)로 내리고 검사를 깨지 않는다
function 자료PDF안전(bundle, opts = {}, impl = resourcePdfFindings) {
  if (자료PDF끔(opts)) return [];
  try {
    const r = impl(bundle, opts);
    return Array.isArray(r) ? r : [];
  } catch (error) {
    return [{ level: LOOK, code: 'resource-pdf-failed', where: '자료 PDF', message: `자료 PDF 관문이 멈췄다(${관문오류요약(error)}) — 자료 PDF를 직접 열어 본다` }];
  }
}

const 게시검사선택지 = ['pass', 'minor_defect', 'needs_fix'];
const 자체검사항목 = f => f && !/^(?:audio-audit|aesthetic)(?:$|-)/.test(String(f.code || ''));

function 게시검사특징(videoCount, defectCount, findingCount) {
  return {
    category: 'quality', videoCount: Math.min(99, videoCount),
    defectCount: Math.min(999, defectCount), findingCount: Math.min(999, findingCount),
    passed: defectCount === 0 && findingCount === 0,
  };
}

function 포집올리기전검사판정(bundle, record, findings, opts = {}) {
  if (opts?.noSave === true) return { ok: true, skipped: true, reason: 'no_save' };
  const { capturePrivateDecision } = require('./lib/고유학습포집.js');
  const build = () => {
    const { sha256Hex } = require('./lib/cortex-common.cjs');
    const detFindings = (Array.isArray(findings) ? findings : []).filter(자체검사항목);
    const detFixes = detFindings.filter(f => f.level === FIX);
    // 일부 관문이 빠진 검사에서는 실제로 발견한 결함만 확정할 수 있다.
    if (!detFixes.length && 건너뜀목록(opts).some(k => k !== '오디오 청취')) return null;
    const detLooks = detFindings.filter(f => f.level === LOOK);
    const verdict = detFixes.length ? 'needs_fix' : detLooks.length ? 'minor_defect' : 'pass';
    const files = Array.isArray(record?.파일) ? record.파일 : [];
    const mediaRaw = files.map(f => f?.sha256 || f?.해시 || '').join(':');
    return {
      source: 'pre_publish_gate', businessUnit: 'CONTENTS', taskSignature: 'taste.final_check.verdict',
      executionLayer: 'L0_CODE', provider: 'internal-publish-gate',
      stateSnapshot: {
        ...게시검사특징(files.length, detFixes.length, detLooks.length),
        bundleDigest: sha256Hex(String(bundle?.name || bundle?.dir || '')), mediaDigest: sha256Hex(mediaRaw),
      },
      candidateActions: 게시검사선택지,
      chosenAction: { verdict, defectCount: Math.min(99, detFixes.length), findingCount: Math.min(99, detLooks.length) },
      seed: 'pre_publish_gate:' + String(bundle?.name || '') + ':' + mediaRaw + ':' + verdict + ':' + detFixes.length + ':' + detLooks.length,
    };
  };
  let trace;
  const captured = capturePrivateDecision(() => (trace = build()), opts.spoolDir);
  try {
    // 시험에서 스풀을 생략해도 명시한 자문 파일은 독립적으로 대조한다.
    if (trace === undefined) trace = build();
    if (trace) {
      const { category, passed, defectCount, findingCount, videoCount } = trace.stateSnapshot;
      require('./lib/관문고유진단.js').기록관문자문통계({
        profile: 'finalCheck', env: opts.env, key: require('./lib/cortex-common.cjs').sha256Hex(trace.seed),
        features: { category, passed, defectCount, findingCount, videoCount }, actualVerdict: trace.chosenAction.verdict,
      });
    }
  } catch { /* 자문 기록은 본 판정과 포집 결과를 바꾸지 않는다. */ }
  return captured;
}

// 현지어 편의 같은 언어를 여러 계정에 올려도 한 번만 센다. 다른 언어 판의 결함은 섞지 않는다.
function 현지어검사결과(bundle, plates, findings) {
  const { closedToken, postCohort } = require('./lib/고유학습포집.js');
  const language = value => {
    if (typeof value !== 'string') return;
    const lang = closedToken('lang', value.trim().split(/[-_]/)[0]);
    if (lang && !['unknown', 'other'].includes(lang)) return lang;
  };
  const name = String(bundle.name || path.basename(bundle.dir || ''));
  const prep = bundle.prep ?? {}, meta = bundle.meta ?? {};
  const fallback = [prep.lang, prep.language, prep.언어, prep['유튜브 언어'], meta.lang, meta.language, meta.언어,
    ...(/^LAB_/i.test(name) ? name.split('_').slice(1) : [])].map(language).find(Boolean);
  const accounts = new Map(), langs = new Set();
  for (const p of plates ?? prep.판 ?? []) {
    const account = p.account ?? p.계정;
    // 게시묶음이 채운 유튜브 공통 언어는 판이나 원고에 명시한 언어와 구분한다.
    const declared = Object.hasOwn(p, 'declaredLanguage') ? p.declaredLanguage : p.language ?? p.lang ?? p.언어;
    const lang = language(declared) || language(bundle.accounts?.[account]?.language) ||
      language(postCohort({ account }).lang) || fallback;
    if (!lang) continue;
    if (account) accounts.set(account, lang);
    langs.add(lang);
  }
  if (!langs.size && fallback) langs.add(fallback);
  const failed = new Set();
  for (const f of findings) {
    const code = String(f?.code || '');
    if (!자체검사항목(f) || (f.level !== FIX && code !== 'rotation-local')) continue;
    if (!/^(?:language|audio-language|no-text|no-caption|rotation-(?:version-check|local)|screen-text|locale|localization|translat(?:e|ion)|subtitle|caption|현지어|번역|자막)(?:$|-)/i.test(code)) continue;
    const target = accounts.get(String(f.where || '').split(/\s+/)[0]);
    if (target) failed.add(target);
    else for (const lang of langs) failed.add(lang);
  }
  return [...langs].filter(lang => lang !== 'ko').map(lang => ({ lang, category: 'quality', passed: !failed.has(lang) }));
}

async function 포집현지어검사결과(bundle, record, findings, opts = {}, plates) {
  if (opts.noSave || opts.dryRun || process.env.NODE_TEST_CONTEXT || opts.env?.NODE_TEST_CONTEXT) return;
  try {
    const { captureOutcomePair } = require('./lib/고유학습포집.js');
    const { sha256Hex } = require('./lib/cortex-common.cjs');
    for (const { lang, category, passed } of 현지어검사결과(bundle, plates, findings)) {
      const identity = [bundle.name || bundle.dir, (record.파일 || []).map(f => f.sha256 || f.해시), lang, passed];
      await captureOutcomePair({ provider: 'internal-locale-publish', features: { lang, category }, spoolDir: opts.spoolDir,
        seed: 'locale_publish:' + sha256Hex(JSON.stringify(identity)), verdict: passed ? 'pass' : 'needs_fix',
        baseUnhintedScore: passed ? 1 : 0, penaltyScore: passed ? 0 : 1 });
    }
  } catch { /* 검사와 학습 기록의 실패를 분리한다. */ }
}

async function 게시관문권고(fixes, looks, env = process.env, videoCount) {
  try {
    const { tryDecideChoice } = require('./lib/판단모델연결.js');
    const 공통 = { provider: 'synk-sovereign', dataClass: 'public_non_pii', env, question: '게시 관문 판정' };
    const choices = ['pass_all_gates', 'hold_failed_gate'];
    const failedGateCount = Math.min(999, new Set([...fixes, ...looks].map(f => f.code)).size);
    const 답 = await tryDecideChoice({
      ...공통, choices,
      sovereignState: { task: 'taste.publish_gate.verdict', category: 'quality', failedGateCount, passed: failedGateCount === 0 },
    });
    if (답?.ok && choices.includes(답.choice)) return failedGateCount ? 'hold_failed_gate' : 답.choice;
    // 현행 주간 증류는 이 검사의 자체 판정을 final_check로 발행한다. 포집 때와 같은 특징만 대조한다.
    if (!Number.isSafeInteger(videoCount) || videoCount < 0) return null;
    const 특징 = 게시검사특징(videoCount, fixes.filter(자체검사항목).length, looks.filter(자체검사항목).length);
    const 기존 = await tryDecideChoice({
      ...공통, choices: 게시검사선택지, sovereignState: { task: 'taste.final_check.verdict', ...특징 },
    });
    if (!기존?.ok || !게시검사선택지.includes(기존.choice)) return null;
    return 기존.choice === 'pass' && !failedGateCount ? 'pass_all_gates' : 'hold_failed_gate';
  } catch { return null; }
}

async function run(dir, opts = {}) {
  const bundle = 묶음.load(dir);
  const prep = bundle.prep;
  const out = path.join(bundle.repo, '.tmp', '올리기전검사', bundle.name);
  fs.rmSync(out, { recursive: true, force: true }); // 지난 검사의 검토 클립·장면표는 지운다(이 도구가 만든 폴더)
  fs.mkdirSync(out, { recursive: true });
  const findings = [];
  const add = (level, code, where, message) => findings.push({ level, code, where, message });
  const posted = new Map();
  // 한 계정에 줄이 여럿이면 게시 장부 · 예약큐 · 돌림표와 같은 읽기(rowOf — 11-11 Fable 5.2 다시 검수 P3-5). 마지막 줄만 보면
  // [예약됨#a, (다른 작업의) 취소됨#b]가 안 건 판으로 읽혀 이미 건 판을 다시 재고, 닫힌 칸 · 칸 시각 검사가 건 판을 안 건 판으로 본다.
  try {
    const rows = 묶음.readJson(path.join(bundle.dir, '게시', '게시결과.json')).판 || [];
    for (const account of new Set(rows.map((p) => p && p.계정).filter(Boolean))) posted.set(account, 장부.rowOf(rows, account)?.상태);
  } catch { /* 아직 없다 */ }

  if (!prep.브랜드) add(FIX, 'brand', '준비.json', '「브랜드」가 없다');
  const slotOk = /^\d{4}-\d{2}-\d{2}$/.test(prep.슬롯 || '') && Boolean(validYmd(String(prep.슬롯).replace(/-/g, '')));
  if (!slotOk) add(FIX, 'slot', '준비.json', prep.슬롯 ? `「슬롯」이 올바른 날짜(YYYY-MM-DD)가 아니다: ${prep.슬롯}` : '「슬롯」(올릴 날 YYYY-MM-DD)이 없다');
  if (prep.시한 && slotOk && prep.슬롯 > prep.시한) add(FIX, 'deadline', '준비.json', `슬롯 ${prep.슬롯}이 시한 ${prep.시한}을 넘는다`);
  if (!prep.기획) add(LOOK, 'pitch', '준비.json', '「기획」(기획 장부 줄 — 10-23부터 고른 기획만 만든다)이 없다');
  if (!(prep.판 || []).length) add(FIX, 'plates', '준비.json', '「판」이 비었다');

  const plates = 묶음.plates(bundle);
  const dateYmd = bundleDateYmd(bundle, plates);
  const links = new Set();
  const texts = [];
  for (const plate of plates) {
    const where = plate.account || `판 ${plate.index + 1}`;
    const done = DONE.has(posted.get(plate.account));
    if (!plate.account || !bundle.accounts[plate.account]) add(FIX, 'account', where, `계정 키를 docs/마케팅/sns-계정.json에서 찾지 못했다`);
    const at = plate.time ? Date.parse(plate.time) : NaN;
    if (!plate.time || Number.isNaN(at) || !/[+-]\d{2}:?\d{2}$|Z$/.test(plate.time)) add(FIX, 'time', where, `「시각」이 시간대가 붙은 시각(YYYY-MM-DDTHH:MM+09:00)이 아니다: ${plate.time || '없음'}`);
    else {
      const slotDay = slotOk ? slotDayProblem(plate, prep, bundle.accounts) : null;
      if (slotDay) add(LOOK, 'time-slot', where, slotDay);
      if (at < Date.now() && !done) add(LOOK, 'time-past', where, `시각 ${plate.time}이 이미 지났다 — 슬롯을 옮긴다`);
    }
    if (plate.blog) {
      if (!plate.article || !fs.existsSync(plate.article)) add(FIX, 'article', where, `원고 파일이 없다: ${plate.raw.파일 || plate.raw.게시글 || '없음'}`);
      continue;
    }
    if (!plate.video) { add(FIX, 'no-video', where, '「파일」에 영상이 없다'); continue; }
    if (!plate.video.exists) add(FIX, 'video-missing', where, `영상 파일이 없다: ${묶음.rel(bundle, plate.video.path)}`);
    else {
      if (plate.video.reduced) add(API_PLATFORMS.has(plate.platform) ? FIX : LOOK, 'reduced-copy', where,
        `화질을 낮춘 사본(${path.basename(plate.video.path)})만 적혀 있다 — 「원본」에 마감 원본을 적는다(v2 §2-4, 서버·API는 원본으로 올린다)`);
      if (plate.video.from === '추정') add(LOOK, 'original-guessed', where, `원본을 이름으로 짐작했다(${path.basename(plate.video.path)}) — 판에 「원본」을 적는다`);
    }
    if (!plate.texts.source.length) add(FIX, 'no-text', where, '게시글을 찾지 못했다 — 판에 「원고」(원고.json) 또는 「게시글」을 적는다');
    const 첫댓글 = plate.platform === 'facebook' ? 묶음.resolve(bundle, plate.raw.첫댓글) : null;
    for (const f of 규칙.checkPlate(plate.texts, {
      brand: prep.브랜드, language: plate.language, platform: plate.platform, account: plate.account, time: plate.time,
      dateYmd, allowFbExternalUrl: Boolean(bundle.prep?.외부링크판단),
      firstCommentFile: 첫댓글 && fs.statSync(첫댓글, { throwIfNoEntry: false })?.isFile() ? 묶음.readText(첫댓글) : null,
    })) add(f.level, f.code, `${where} ${f.where}`, f.message);
    for (const t of [plate.texts.title, plate.texts.caption, plate.texts.firstComment, plate.texts.pinnedComment]) if (t) { texts.push(t); 규칙.urls(t).forEach((u) => links.add(u)); }
    if (plate.platform === 'youtube') {
      if (!plate.language || !LANG.test(plate.language)) add(FIX, 'language', where, '제목·설명 언어가 없다(판 「언어」 또는 원고.json language — 예: ko·en)');
      if (!plate.audioLanguage || !LANG.test(plate.audioLanguage)) add(FIX, 'audio-language', where, '동영상 언어(실제로 말하는 언어)가 없다(원고.json audioLanguage)');
      if (plate.kids === null) add(FIX, 'kids', where, '「아동용」 칸이 없다(아동용 아님이면 false)');
      else if (plate.kids === true) add(LOOK, 'kids-true', where, '아동용으로 적혀 있다 — 댓글·알림이 막힌다. 맞는지 본다');
      if (plate.video?.exists && fs.statSync(plate.video.path).size > SERVER_YOUTUBE_LIMIT) add(LOOK, 'youtube-size', where, '100MiB가 넘는다 — 작업실 직접 게시는 100MiB까지다');
    }
    if (!plate.cover && ['youtube', 'instagram', 'tiktok', 'xiaohongshu'].includes(plate.platform)) add(LOOK, 'cover', where, '표지 파일이 없다 — 첫 화면이 표지가 된다');
  }
  const voices = voiceFiles(bundle);
  findings.push(...aiLabelFindings(bundle, plates));
  const groups = videoGroups(plates);
  const { videos } = groups;
  // 영상 판 지문(12-04) — 준비.json 「판단」에 {까닭, 판}으로 묶은 까닭이 이 영상의 것인지 볼 때만 잰다(검사이력 「판」과 같은 셈)
  let 판지문값;
  bundle.판지문 = () => { if (판지문값 === undefined) { try { 판지문값 = 판지문계산(bundle, groups, posted); } catch { 판지문값 = ''; } } return 판지문값; };

  findings.push(...tiktokFindings(plates, prep, bundle.accounts));
  findings.push(...dailyFindings(plates, prep, bundle.accounts));
  findings.push(...rotationFindings(bundle, plates));
  findings.push(...closedFindings(bundle, plates, { posted }));
  // ㉑ 몽골 편 고르기(11-18) — 12-07 시험 종료로 거둠(2026-12-07 이후 편은 tools/lib/몽골고르기관문.js도 END_FROM으로 빈 배열 반환)
  findings.push(...rightWrongFindings(bundle));
  // ㉖ LAB 이야기 짜임(12-03) — 12-04부터 만든 LAB 이야기 원본의 기획.md 칸표(칸 수 · 늘어짐 · 앵글 · 3단 쌓임 · 끝 새 사건 · 사건 소리)
  findings.push(...storyFindings(bundle));
  findings.push(...audienceTestFindings(bundle));
  // 그림 검사 기록(11-11 Fable 5.2 끝 판 검수 P2-11) — 게시/그림검사.json이 있는 편만 본다: 「다시 굽기」로 나온 그림을 판단 없이 썼거나, 검사 뒤 그림이
  // 바뀌었거나, 답이 빠진 기록이면 확인할 것으로 보인다(막지는 않는다 — 결과가 문서에만 있고 도구 · 관문이 모르던 것을 보이게 한다).
  try {
    const 그림상태 = 그림검사.상태(bundle.dir);
    if (그림상태.있음) for (const m of 그림상태.문제) add(LOOK, 'image-check', '게시/그림검사.json', m);
  } catch (error) { add(LOOK, 'image-check', '게시/그림검사.json', `그림 검사 기록을 못 읽었다(${String(error.message).slice(0, 120)})`); }
  findings.push(...samePlatformFindings(plates, { accounts: bundle.accounts }));
  findings.push(...sameLanguageFindings(bundle, plates));
  findings.push(...slotTimeFindings(bundle, plates, { posted: new Set([...posted].filter(([, state]) => DONE.has(state)).map(([account]) => account)) }));
  if (slotOk && prep.슬롯 === kst().slice(0, 10) && ![...posted.values()].some((v) => DONE.has(v))) {
    add(LOOK, 'slot-today', '준비.json', `슬롯이 오늘(${prep.슬롯})이다 — ${prep.브랜드 === 'LAB' ? '5일 앞(D+5 — 11-10 LAB 하루 두 편)' : '4일 앞(D+4)'}에 만들어 승인을 미리 받는 것이 기본(제작 절차 0)`);
  }

  const pending = new Map();
  const homage = homageFindings(bundle, [...videos.keys()], { pending });
  const homageIndex = findings.length;
  // 돌림 원본의 나라 판본 영상도 맹검한 영상으로 받는다(⑱ — 11-10 지마: 씨앗이 나간 뒤 저녁 그림을 고쳐 판본을 다시 렌더했다. tools/lib/미학관문.js 바뀐영상)
  const 판본영상 = Object.values(prep.돌림?.판본 || {}).map((v) => v && v.파일 && 미디어경로(path.resolve(bundle.dir, v.파일))).filter(Boolean);
  findings.push(...aestheticFindings(bundle, [...videos.keys()], { 판본영상 }));
  let musicAuto = null;
  findings.push(...musicLayerFindings(bundle, [...videos.keys()], { autoRefresh: !opts.skipMusicAuto, noSave: !!opts.noSave, onAutoRefresh: (x) => { musicAuto = x; } }));
  findings.push(...bedNoiseFindings(bundle, [...videos.keys()]));
  // ㉕ 오디오 청취(12-02 v4) — BGM 없는 순수 목소리 wav(⑭와 같은 voiceFiles 목록)를 구독 네온에게 양극단 기준과 블라인드로 들린다(기준 없을 때만 대본 참고)
  const script = 묶음.scriptText(bundle);
  findings.push(...await audioAuditFindings(bundle, [...videos.keys()], { save: !opts.noSave, skipAudioAudit: opts.skipAudioAudit, scriptText: script.text, voiceList: voices }));
  // ㉗ 소리 박자(12-07 Track D) — 미디어 지문을 파일당 한 번 재어 게시/미디어지문.json에 남긴다. 처음 2주는 등급 「기록」만 내 결과를 바꾸지 않는다
  findings.push(...await 소리박자안전(bundle, [...videos.keys()], { save: !opts.noSave, skipSoundRhythm: 소리박자끔(opts) }));
  // ㉘ 시각 다양성(12-07) — 편 안 단조 · 오팔린 멤버/포맷 잇달음 · 표지 색 쏠림. 확인할 것 · 기록만
  findings.push(...시각다양성안전(bundle, { skipVisualDiversity: 시각다양성끔(opts) }));
  // ㉙ 자료 PDF(12-07) — 자료.json · 자료_*.pdf가 있는 편만(없으면 아무것도 내지 않는다)
  findings.push(...자료PDF안전(bundle, { skipResourcePdf: 자료PDF끔(opts) }));
  // ㉚ 패러디 5층 권리 · ㉛ 인물 권리 원장(12-10) — 패러디 편 · PULSE 출연 편만(아니면 아무것도 내지 않는다). 관문이 던지면 고칠 것 한 줄
  const 권리opts = { now: opts.now, geodunPath: opts.geodunPath, ledgerPath: opts.ledgerPath, catalogPath: opts.catalogPath, rosterPath: opts.rosterPath, strictArtistRights: opts.strictArtistRights };
  findings.push(...await 패러디권리안전(bundle, { ...권리opts, plates, skipParodyRights: 패러디권리끔(opts) }));
  findings.push(...await 인물권리안전(bundle, { ...권리opts, skipArtistRights: 인물권리끔(opts) }));
  // 까닭 관문(11-23): 최종 확인 전 두 브랜드 편의 글자 가림 · 같은 구도 · 되풀이 · 끝소리 확인할 것은 「최종본판단」 까닭이 없으면 고칠 것(tools/lib/최종본관문.js).
  // 끝 화면 길이(end-card)는 폴더 날짜 12-02부터 시작한 편만(12-01) — 앞서 시작한 편은 확인할 것 그대로 알림만
  const 까닭 = 까닭관문(bundle);
  findings.push(...finalCutFindings(bundle, [...videos.keys()], { save: !opts.noSave, 관문: 까닭 }));
  findings.push(...screenTextFindings(bundle, [...videos.keys()], { save: !opts.noSave }));
  let repeat = { findings: [], summary: null };
  try { repeat = 반복.repeatFindings(bundle, plates, { skipOcr: opts.skipOcr, work: out }); } catch (error) {
    add(LOOK, 'repeat-failed', '지난 편', `지난 편 되풀이를 못 봤다(${error.message}) — 첫 · 끝 장면과 끝 줄을 지난 두 편과 눈으로 견준다`);
  }
  findings.push(...repeat.findings);
  const fileSummaries = [];
  const ocrFindings = [];
  const screenTexts = [];
  const shots = shotRanges(bundle.prep);
  if (shots.error) add(LOOK, 'shot-ranges', '준비.json', shots.error);
  const framing = { 가로: landscapeReason(bundle.prep), 한구성: compositionRanges(예외.펼침(bundle.prep, bundle.판지문)), 끊김: stutterReason(bundle.prep) };
  if (framing.한구성.error) add(LOOK, 'composition-ranges', '준비.json', framing.한구성.error);
  // 파일마다 한 번 — 건너뛸 파일 · 가벼운 검사 · 두 쪽 판을 합친 「판」은 videoChecks가 정한다
  for (const { file, light, allowHan, 판 } of videoChecks(groups, { posted })) {
    try {
      const label = labelOf(bundle, file);
      let r;
      if (light) r = await checkVideo(file, out, { skipOcr: true, repo: bundle.repo, allowHan, label, light: true });
      else {
        r = await checkVideo(file, out, { skipOcr: opts.skipOcr, repo: bundle.repo, allowHan, label, compareHomage: pending.get(file), shots, framing });
        ocrFindings.push(...r.ocrFindings);
        screenTexts.push(r.ocrText);
      }
      findings.push(...r.findings);
      fileSummaries.push({ 경로: 묶음.rel(bundle, file), 판, ...r.summary });
    } catch (error) {
      add(FIX, 'video-check', path.basename(file), `영상 검사 실패: ${error.message}`);
    }
  }
  // 이미 나갔거나 사전검사에서 멈춘 파일도 기존 나란히 검사 범위에 남긴다.
  for (const compare of pending.values()) compare();
  findings.splice(homageIndex, 0, ...homage.findings);
  if (!opts.skipOcr) {
    // 같은 표지 파일을 여러 판이 쓰면 한 번만 읽고, 한자 허용은 그 판들 가운데 하나라도 중국어·일본어면, 계정은 모두 적는다.
    const covers = new Map();
    for (const plate of plates) if (plate.cover) covers.set(plate.cover, [...(covers.get(plate.cover) || []), plate]);
    // 판마다 같은 표지 틀이면 같은 줄이 걸린다 — 글이 같은 줄은 한 줄로 합친다.
    const byMessage = new Map();
    for (const [cover, users] of covers) {
      const accounts = users.map((p) => p.account);
      try {
        for (const f of ocrCover(cover, path.join(out, '표지_' + users[0].index), `${accounts.join(' · ')} 표지`, { allowHan: users.some(hanLanguage) })) {
          byMessage.set(f.message, [...(byMessage.get(f.message) || []), ...accounts]);
        }
      } catch (error) {
        add(LOOK, 'ocr-failed', `${accounts.join(' · ')} 표지`, `표지 글자 인식을 못 했다(${error.message})`);
      }
    }
    for (const [message, accounts] of byMessage) add(LOOK, 'cover-safe-area', `표지(${accounts.join(' · ')})`, message);
  }
  findings.push(...mergeAcrossFiles(ocrFindings));
  let voice = { findings: [], summary: null };
  try { voice = await voiceFindings(bundle, [...videos.keys()], { scriptText: script.text }); } catch (error) {
    voice.findings.push({ level: LOOK, code: 'voice-failed', where: '목소리', message: `목소리 검사를 못 했다(${error.message}) — 귀로 듣는다` });
  }
  findings.push(...voice.findings);
  for (const html of [].concat(prep.키트원고 || [])) {
    const file = 묶음.resolve(bundle, html);
    if (!file || !fs.existsSync(file)) { add(FIX, 'kit-missing', '키트원고', `키트 원고가 없다: ${html}`); continue; }
    findings.push(...kitCheck(bundle, file, path.join(out, '키트_' + path.basename(file, '.html'))));
  }

  const docs = 묶음.companionTexts(bundle).map((d) => ({ ...d, name: `${d.kind} ${path.basename(d.file)}` }));
  for (const doc of docs) {
    // 판에 없는 초안(링크드인 등)은 오늘 올라가지 않으니 확인만 한다.
    for (const f of 규칙.checkText(doc.text, { where: doc.name, brand: prep.브랜드, language: 'ko', platform: 'blog', article: true })) add(doc.scheduled ? f.level : LOOK, f.code, f.where, f.message);
  }
  findings.push(...규칙.compareNumbers(docs, [...texts, ...screenTexts, script.text]));
  if (!opts.skipLinks) findings.push(...await checkLinks([...links]));
  findings.push(...await promptFindings(prep, { repo: bundle.repo, skipLinks: opts.skipLinks }));

  findings.splice(0, findings.length, ...글자까닭올림(findings, prep, 까닭, { 지문: bundle.판지문 }));
  const fixes = findings.filter((f) => f.level === FIX);
  const looks = findings.filter((f) => f.level === LOOK);
  const result = fixes.length ? FIX : looks.length ? LOOK : '통과';
  // 고유 판정은 참고 정보로만 보관한다. 기존 걸림, 확인과 종료 코드는 위 집계로 결정한다.
  const sovereignVerdict = await 게시관문권고(fixes, looks, opts.env, fileSummaries.length);
  const line = (f) => `${f.where} · ${f.message}`;
  const record = {
    도구: 'tools/올리기전검사.js', 시각: kst(), 결과: result, ...(sovereignVerdict ? { sovereignVerdict } : {}),
    고칠것: fixes.map(line), 확인할것: looks.map(line), 파일: fileSummaries, ...(voice.summary ? { 목소리: voice.summary } : {}),
    ...(repeat.summary?.지난편?.length ? { 지난편: repeat.summary.지난편 } : {}),
    ...(건너뜀목록(opts).length ? { 건너뜀: 건너뜀목록(opts) } : {}),
    기록: path.relative(bundle.repo, out).split(path.sep).join('/'),
  };
  fs.writeFileSync(path.join(out, '검사.json'), JSON.stringify({ ...record, 항목: findings, 대본: script.files }, null, 2) + '\n');
  if (!opts.noSave) {
    const fresh = 묶음.readJson(bundle.file); // 검사하는 동안 다른 칸이 바뀌었을 수 있어 다시 읽고 「검사」만 바꾼다
    fresh.검사 = record;
    fs.writeFileSync(bundle.file, JSON.stringify(fresh, null, 2) + '\n');
  }
  // 검사이력(흠 장부 설계 1단계): 「검사」는 덮어써서 고치면 걸렸던 흔적이 사라진다 — 실행마다 게시/검사이력.jsonl에 한 줄을 남긴다(--저장안함에도).
  // 무엇이 실패해도 결과와 끝 코드는 그대로다 — require부터 try 안이고, 남기기는 던지지 않는다.
  // 화면 접기(12-04)용 — 이번 줄을 남기기 전에, 같은 영상 지문의 앞 실행에서 뜬 확인할 것을 읽는다(결과 · 기록은 바꾸지 않는다)
  let prevLooks = null;
  try { prevLooks = 경고정리.이전경고읽기(bundle.dir, require('./lib/검사이력.js').지문(이력판조각(fileSummaries))); } catch { /* 접지 않는다 */ }
  try { 이력남기기(bundle, result, findings, fileSummaries); } catch { /* 이력은 검사 결과를 바꾸지 않는다 */ }
  await 포집현지어검사결과(bundle, record, findings, opts, plates);
  try {
    await 포집올리기전검사판정(bundle, record, findings, opts);
    await require('./lib/고유학습포집.js').flushLearningCaptures();
  } catch { /* 포집 실패가 게시 판정을 바꾸지 않는다 */ }
  return { bundle, record, findings, prevLooks, musicAuto };
}

// 고칠 것은 「걸림」, 확인할 것은 「확인」으로 옮긴다. ⑳의 final-cut-<항목>은 최종본 검사의 그 항목과 같은 점검표 번호를 단다(흠갈래.json).
function 이력남기기(bundle, result, findings, files) {
  const 이력 = require('./lib/검사이력.js');
  const 걸림 = findings.filter((f) => f && (f.level === FIX || f.level === LOOK)).map((f) => {
    const code = String(f.code || '');
    const m = /^final-cut-(.+)$/.exec(code);
    const 번호 = m ? 이력.번호찾기('최종본검사', m[1]) : undefined;
    // 까닭(「…판단」: …)은 글 끝에 붙는데 이력 글은 200자에서 잘린다 — 까닭을 글 앞으로 옮겨 흠 장부가 「까닭 있음」을 읽게 한다(설계 검토 GA10).
    // 같은 셈을 화면 접기(tools/lib/경고정리.js 이력글)가 앞 실행 줄과 견줄 때 쓴다
    const 글 = 경고정리.이력글(f);
    return { 규칙: code, ...(Number.isInteger(번호) ? { 번호 } : {}), 등급: f.level === FIX ? '걸림' : '확인', 글 };
  });
  이력.남기기({ 편: bundle.dir, 눈: '올리기전검사', 단계: '올리기 전', 결과: result === FIX ? '걸림' : result === LOOK ? '확인' : '통과', 끝코드: result === FIX ? 1 : 0,
    판: 이력.지문(이력판조각(files)), 걸림 });
}
const 이력판조각 = (files) => [].concat(files || []).map((f) => `${f.경로}:${f.sha256 || f.바이트 || ''}`);

// 검사할 영상들의 판 지문 — 검사이력 「판」과 같은 셈(파일마다 「<경로>:<sha256>」, 검사 차례대로). 영상을 다 읽어 해시하니 필요할 때만 부른다
function 판지문계산(bundle, groups, posted) {
  return 예외.판지문of(videoChecks(groups, { posted }).map(({ file }) => ({ 경로: 묶음.rel(bundle, file), sha256: 예외.파일해시(file) })));
}

// 편 폴더 → 지금 영상 판 지문(tools/예외적기.js --영상묶음). 게시결과로 이미 나간 판을 가르는 것까지 run과 같다
function 영상판지문(dir) {
  const bundle = 묶음.load(dir);
  const posted = new Map();
  try {
    const rows = 묶음.readJson(path.join(bundle.dir, '게시', '게시결과.json')).판 || [];
    for (const account of new Set(rows.map((p) => p && p.계정).filter(Boolean))) posted.set(account, 장부.rowOf(rows, account)?.상태);
  } catch { /* 아직 없다 */ }
  return 판지문계산(bundle, videoGroups(묶음.plates(bundle)), posted) || '';
}

function parseArgs(argv) {
  const opts = { json: argv.includes('--json'), noSave: argv.includes('--저장안함'), skipLinks: argv.includes('--링크건너뛰기'), skipOcr: argv.includes('--글자인식건너뛰기'), skipAudioAudit: argv.includes('--오디오청취건너뛰기'),
    skipSoundRhythm: argv.includes('--소리박자건너뛰기'), skipVisualDiversity: argv.includes('--시각다양성건너뛰기'), skipResourcePdf: argv.includes('--자료PDF건너뛰기'),
    skipParodyRights: argv.includes('--패러디권리건너뛰기'), skipArtistRights: argv.includes('--인물권리건너뛰기'), skipMusicAuto: argv.includes('--음악층자동끔'), showAllWarnings: argv.includes('--경고모두') };
  const dirs = argv.filter((a) => !a.startsWith('--'));
  return { opts, dirs };
}

// 확인할 것 화면 줄 — 접기 정리가 무슨 까닭으로든 던지면 예전 꼴(「확인할 것 N」 + 줄마다 「  ? …」)로 찍는다. 끝 코드 · 「기록:」 줄은 이 밖에서 그대로
function 확인할것찍기(record, findings, prevLooks, opts = {}, { 찍기 = console.log, 정리 = 경고정리 } = {}) {
  let 줄들;
  try { 줄들 = 정리.경고출력줄(findings.filter((f) => f && f.level === LOOK), prevLooks, { showAll: opts.showAllWarnings }); } catch { 줄들 = null; }
  if (!Array.isArray(줄들)) 줄들 = [`확인할 것 ${record.확인할것.length}`, ...record.확인할것.map((x) => `  ? ${x}`)];
  줄들.forEach((x) => 찍기(x));
}

async function main() {
  const { opts, dirs } = parseArgs(process.argv.slice(2));
  if (dirs.length !== 1) {
    console.error('사용: node tools/올리기전검사.js <편 폴더> [--json] [--저장안함] [--링크건너뛰기] [--글자인식건너뛰기] [--오디오청취건너뛰기] [--소리박자건너뛰기] [--시각다양성건너뛰기] [--자료PDF건너뛰기] [--패러디권리건너뛰기] [--인물권리건너뛰기] [--음악층자동끔] [--경고모두]');
    process.exitCode = 2;
    return;
  }
  const { bundle, record, findings, prevLooks, musicAuto } = await run(dirs[0], opts);
  if (opts.json) console.log(JSON.stringify({ ...record, 항목: findings }, null, 2));
  else {
    console.log(`올리기 전 검사 · ${bundle.name} · ${record.결과}${opts.noSave ? '' : ' (준비.json 「검사」에 남김)'}`);
    for (const f of record.파일) console.log(`  영상 ${f.경로.split('/').slice(-2).join('/')} · ${f.길이}초 · ${f.해상도} · 평균 ${f.평균Mbps}Mbps · ${f.음량} LUFS / ${f.봉우리} dBFS · 정지 ${f.정지}${f.끊김 ? ` · 끊김 ${f.끊김}` : ''} · 끝 화면 ${f.끝화면 ?? '모름'}초 · 가장 긴 한 구성 ${f.한구성}초 · 소리 빈자리 ${f.소리빈자리 ? `${f.소리빈자리.합}초(최장 ${f.소리빈자리.최장}초)` : '모름'}`);
    if (record.목소리) console.log(`  목소리 줄 ${record.목소리.줄}개 · 최고 음높이 ${record.목소리.최고음높이 ?? '모름'}Hz · 잘린 줄 ${record.목소리.잘림}`);
    if (musicAuto && musicAuto.ok) console.log('  배경음 층: 만료/누락 감지 → 음악층 자동 갱신 후 검사 완료');
    else if (musicAuto && musicAuto.attempted) console.log(`  배경음 층: 자동 갱신 실패(${musicAuto.reason || '모름'}) — 기존 판정 유지`);
    if (record.고칠것.length) { console.log(`고칠 것 ${record.고칠것.length}`); record.고칠것.forEach((x) => console.log(`  ✗ ${x}`)); }
    // 확인할 것은 꼭 볼 것 · 새로 뜸 · 반복(접힘)으로 나눠 찍는다 — 화면 글만 바뀌고 record · 검사.json · 이력 · 끝 코드는 그대로(--경고모두로 예전 꼴)
    if (record.확인할것.length) 확인할것찍기(record, findings, prevLooks, opts);
    // ㉗ 소리 박자 · ㉘ 시각 다양성 표지 쏠림 — 기록 등급은 결과에 섞지 않고 한 줄씩만 보인다
    for (const f of findings.filter((x) => x && x.level === '기록')) console.log(`  · ${f.where} · ${f.message}`);
    console.log(`  기록: ${record.기록}`);
  }
  if (record.결과 === FIX) process.exitCode = 1;
}

if (require.main === module) main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 2; });

module.exports = { run, audienceTestFindings, 게시관문권고, checkVideo, parseArgs, videoGroups, videoChecks, 영상판지문, 판지문계산, 확인할것찍기,landscapeReason, stutterReason, stutterFinding, stutterSummary, compositionRanges, inComposition, isLandscape, linesOf, problemsOf, promptFindings, tiktokFindings, dailyFindings, tiktokDayFindings, samePlatformFindings, sameLanguageFindings, slotTimeFindings, slotDayProblem, rotationFindings, closedFindings, labelOf, plainWhite, shotRanges, inShot, voiceFiles, voiceFindings, parseTangle, tangledVoices, measureTangle, measureTangleRust, measureTanglePython, pyFixed, 엉킴행맞음,
  scanVoiceScriptSlowdown, stripPythonComments, planSlowdown, audioAuditFindings, soundRhythmFindings, 소리박자안전, 소리박자끔, 건너뜀목록, 포집올리기전검사판정,
  현지어검사결과, 포집현지어검사결과,
  visualDiversityFindings, resourcePdfFindings, 시각다양성안전, 자료PDF안전, 시각다양성끔, 자료PDF끔,
  parodyRightsFindings, artistRightsFindings, 패러디권리안전, 인물권리안전, 패러디권리끔, 인물권리끔,
  AI_LABEL_PLATFORMS, AI_POLICY_FIX_FROM, bundleDateInfo, bundleDateYmd, aiEvidenceItems, aiEvidenceOf, aiLabelReason, reasonCoversEvidence, aiLabelFindings, aiLabelBlock,
  homageFindings, aestheticFindings, AESTHETIC_FROM, compositionLikeOriginal, stillLikeOriginal, gapFinding, SAFE };
