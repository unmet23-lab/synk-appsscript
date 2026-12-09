'use strict';
// ㉖ LAB 이야기 재미 · 3단 쌓임 · 앵글 · 끝 새 사건 · 사건 효과음(2026-12-03) — 새 LAB 이야기 원본의 기획.md를 그림 굽기 전에 본다.
// 왜: 12-03 유호님 「전부 진행해줘. 니 말에 너무 공감해. 끝의 힘이나 사건 없고 내용이 재미가 점점 없어지고 있거든」. 정본 짜임은 S74
//   「더 먹어」(칸 11개 · 넓게 → 가깝게 → 아주 가깝게 · 같은 일이 세 번 커짐 · 반전 · 끝 새 사건(과일 접시), 만족 사례 장부 S74)이고 규칙 원문은
//   제작 절차 「짜임은 「더 먹어」처럼」(docs/마케팅/기획장부/제작절차.md#lab-video-story)이다. 글로만 둔 규칙이라 회차 세션이 놓쳐, 칸 넷~여섯짜리
//   슬라이드쇼 · 같은 크기 되풀이 · 요약 카드로 닫는 끝 · 소리 없는 사건이 다시 나왔다. 그래서 굽기 전에 기획 칸표를 센다.
//
// 누구에게: LAB 이야기 원본 가운데 편 폴더 날짜가 STORY_FROM 이후인 편. 노래 · 퀴즈 편(「돌림」.형식 노래 · 퀴즈, 이름에 _노래_ · _퀴즈_)은 보지 않는다.
//   몽골 하루 3편 B안(12-07)의 손글씨이름 편은 보지 않고, 오팔린실사 편은 실사 권장 둘(lab-real-lipsync · lab-real-runtime, 확인할 것)만 본다.
//   그 앞에 만든 편(이미 나간 · 걸린 원본과 그 나라 판본)은 보지 않는다 — 단독 실행에서 --강제로만 진단한다.
// 무엇을 보나(모두 고칠 것, 사건 소리 한 곳만은 확인할 것):
//   lab-story-plan          기획.md가 없거나 「## 칸표」 표가 비었다
//   lab-story-beat-count    칸이 8개 미만이거나 16개 넘는다(S74 11칸 · M94 10칸 — 칸 넷~여섯 슬라이드쇼를 막는다)
//   lab-story-empty-event   「새로 일어나는 일」이 비었거나 4자 미만인 칸이 있다(열이 없어도 같다)
//   lab-story-timing-missing 칸표에서 칸 길이(길이 열 · 초 범위 · 시작 초)를 못 읽은 칸이 있다(시작 초만 적은 표의 마지막 칸은 뺀다)
//   lab-story-slow-cut      배우는 말 · 표현 · 핵심 · 끝 · 반전 표시가 없는 이야기 칸이 3.5초를 넘는다(늘어짐)
//   lab-story-slow-hook     1번 칸이 3.2초를 넘거나 「첫 2초」 칸이 비었다(초반 3초 이탈)
//   lab-story-angle-variety 「크기 · 샷」에서 읽은 크기(넓게 · 가깝게 · 아주 가깝게)가 2종 미만이다
//   lab-story-same-angle-3x 같은 크기가 3칸 잇달아 온다 — 한 칸 안의 「가깝게 → 넓게」는 시작 크기와 끝 크기를 따로 센다
//   lab-story-escalation    「재미가 나는 초와 장면」에 초 표기가 셋 미만이다(3단 쌓임과 반전 설계가 없다)
//   lab-story-ending-punch  마지막 칸이 요약 · 정리 · 복습 · 설명 카드로 닫거나, 마지막 두 칸 · 「무엇으로 이기나」 · 「끝 새 사건」 · 「## 원본 1:1」
//                           어디에도 반전 · 끝 새 사건 근거가 없다
//   lab-story-event-sfx     「사건 소리」 칸과 칸표에 사건 효과음(찰칵 · 쿵 · 톡 · 딩동 …)이 한 곳도 없다(고칠 것) · 한 곳뿐이다(확인할 것)
// 일부러 다르게 짠 자리는 준비.json 「이야기판단」 {"<code 또는 전체>": "<5자 이상 구체적 까닭>"} — 그 고칠 것이 확인할 것으로 내려간다
// (「화면글판단」 · 「바탕소리판단」과 같은 꼴). 기획 단계(그림 굽기 전)에는 단독으로 돌린다:
//   node tools/lib/LAB이야기관문.js <편 폴더> [--강제] [--json]   — 고칠 것이 있으면 끝 코드 1, 없으면 0, 사용법 오류 2
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { FIX, LOOK } = require('./게시글규칙.js');
const 실사기록 = require('./실사기록.js');

const STORY_FROM = '20261204';
const RUNTIME_WARN_FROM = '20261207';
const MAX_TARGET_SEC = 26;
const BEATS = { 최소: 8, 최대: 16 };
const SLOW_CUT = 3.5;
const SLOW_HOOK = 3.2;
const EVENT_MIN = 4;
const ESCALATION_MARKS = 3;
const SFX_OK = 2;
const REASON_MIN = 5;
const 근거 = 'S74 「더 먹어」 · 제작 절차 #lab-video-story · 12-03 유호님 「끝의 힘이나 사건 없고 내용이 재미가 점점 없어지고 있거든」';

// 이야기 칸 늘어짐에서 빼는 칸 — 배우는 말 · 표현 · 핵심 · 끝 · 반전 칸(천천히 둬야 하는 칸). 실제 기획은 배우는 말 칸을
// 「**1/3**」 · 「①」 · 「몽글 두 번(m1 · m1b)」 · 「천천히 한 번 더」로도 적는다(11-27 「종점」 · 11-30 「연말인사」 — 12-03 실측)
// 12-03 교차 검수 GA7 · CA3: 일상 낱말 속 「끝」(복도 끝으로 · 끝까지 · 손끝 · 끝나자) · 「표현」 · 「핵심」에 헛면제하지 않는다 — 「끝」은 마지막 칸이거나
// 끝 줄 · 끝 칸 · 끝 새 사건 · 마지막 칸 같은 표식일 때만, 「표현」 · 「핵심」 · 「반전」은 표식 꼴(핵심 장면 · 배우는 표현 · 「반전.」 · 「표현 「…」」)일 때만 본다
// 12-04 r3 GPT P1 #10: 진행 표식 1/3은 칸 첫머리나 구분자 뒤에 홀로 선 꼴만 — 「케이크 1/3을 잘라」 같은 분수는 면제하지 않는다.
// 12-04 r4 GPT P1: 셀 첫머리 · 굵은 글씨 · 괄호 · 구분자 바로 뒤에 붙고 뒤가 닫는 표식일 때만(「케이크를 1/3 크기로」는 문장 속 분수다)
// 12-04 r2 GA7 · CA3 · Claude 신규 P2: 일상 서술(「책의 끝줄을 손가락으로 짚는다」 · 「놀란 감정을 크게 표현.」 · 「천천히 걷는다」)은 면제하지 않는다.
// 표식은 셋 — ① 어디에 있어도 되는 표식(배우는 말 · 배우는 표현 · 천천히 반복/읽기/발음/한 번 더/다시/따라 · 두 번( · ①~⑩ · 1/3),
// ② 굵은 표식(**반전** · **핵심** · **표현** · **끝**), ③ 셀 첫머리나 구분자 뒤의 반전 · 끝 카드/반응/새 사건/장면/엔딩/줄/칸 · 마지막 칸 ·
// 핵심 표현/말/낱말/문장/장면/반전 · 「표현 「…」」 꼴
const 느린칸표시 = /배우는\s*(?:말|표현)|천천히\s*(?:반복|읽|발음|한\s*번\s*더|다시|따라)|두\s*번\s*\(|[①-⑩]|(?:^|\*\*|[(\[·:—–])\s*\d\s*\/\s*\d(?=\s*(?:\*\*|[)\]「]|[·:—–-]|$))/;
const 굵은표시 = /\*\*\s*(?:반전|핵심|표현|끝)(?![가-힣])/;
const 머리표시 = /(?:^|[·,;\n—–:(\[「]\s*)(?:반전(?![가-힣])|끝\s*(?:카드|반응|새\s*사건|장면|엔딩|줄|칸)(?![가-힣])|마지막\s*칸|핵심\s*(?:표현|말|낱말|문장|장면|반전)|(?:핵심|표현)(?=\s*[「『"(:—–-]))/;
const 느린칸이름 = '배우는 말 · 배우는 표현 · 천천히 반복/한 번 더 · 두 번( · ①~⑩ · 1/3 · **반전** · **핵심** · **표현** · **끝**, 또는 칸 첫머리의 반전 · 끝 새 사건 · 끝 장면 · 끝 반응 · 마지막 칸 · 핵심 표현';
const 느린칸인가 = (k, i, n) => i === n - 1 || [k.원일, k.원말].some((t) => 느린칸표시.test(맨글(t)) || 느린칸표시.test(String(t || '')) || 굵은표시.test(String(t || '')) || 머리표시.test(맨글(t)));
// 샷 크기 — 한 마디에서 가장 먼저 나온 낱말로 정한다(아주 가깝게 · 극클로즈가 가깝게 · 클로즈보다 앞에 서야 한다)
const 크기식 = /(아주\s*가깝게|아주\s*가까이|더\s*가깝게|더\s*가까이|익스트림|극\s*클로즈|초\s*근접|초근접|ECU|XCU)|(아주\s*넓게|넓게|와이드|풀\s*샷|롱\s*샷|원경|WIDE|Wide|wide)|(가깝게|가까이|클로즈|근접|중간|미디엄|바스트|(?<![A-Za-z])(?:CU|MCU|MS)(?![A-Za-z]))/;
const 크기이름 = { ECU: '아주 가깝게', W: '넓게', CU: '가깝게' };
// 마지막 칸을 요약 · 정리 · 복습 · 설명 카드로 닫음
// 12-03 교차 검수 GA10: 일상 행동의 「정리」(책상 정리 중 컵을 떨어뜨린다)는 요약 카드가 아니다 — 실제 요약 · 설명 카드 표현만 잡는다
// 12-04 r2 GA10: 「복습」도 요약 · 복습 카드 표현일 때만(몽글이 복습하다가 컵을 떨어뜨린다는 사건이다) — 칸 첫머리의 「복습 —」 꼬리표는 카드다
// 12-04 r4 GPT P1: 「오늘 요약본을 집다가」도 소품 — 「오늘 요약 · 핵심 정리」 뒤에 한글이 바로 붙으면 카드가 아니다
// 12-04 r3 GPT P1 #13: 「요약」도 카드 꼴일 때만(요약 카드 · 오늘 요약 · 칸 첫머리 「요약 —」) — 「몽글이 요약본을 집다가」는 소품이다
const 요약끝 = /요약\s*(?:카드|화면|표|정리)|(?:오늘|핵심|배운\s*말|표현|내용|한\s*줄|한눈에|마무리)\s*요약(?![가-힣])|(?:^|[·:—–]\s*)요약(?=\s*[—–\-:·]|\s*$)|복습\s*(?:카드|화면|표|정리)|(?:오늘|핵심|배운\s*말|표현|내용|한\s*줄|마무리)\s*복습(?![가-힣])|(?:^|[·:—–]\s*)복습(?=\s*[—–\-:·]|\s*$)|설명\s*카드|정리\s*(?:카드|화면|표)|(?:핵심|배운\s*말|표현|내용|오늘\s*배운|한\s*줄|한눈에|마무리)\s*정리(?![가-힣])|(?<![A-Za-z])Later(?![A-Za-z])/;
const 요약나열 = /(?:「[^」]{1,40}」\s*[·,/]\s*){2,}「[^」]{1,40}」/;
// 반전 · 끝 새 사건 근거
const 반전식 = /반전|새\s*사건|뒤집|예상\s*밖|포토\s*밤|반대로|알고\s*보니|갑자기|허탈|엎질|과일|되받아|회수|반격|들킴|들켰|들키|역습|난입|끼어들|가로채|날아들|쏟아|와르르|꽈당|떨어뜨|깨지|터지|딴\s*사람|엉뚱/;
// 사건 효과음 — 낱말 속 글자(부탁의 탁 · 카톡의 톡 · 목소리의 소리 · 첫 훅의 훅)는 세지 않는다
const 소리식 = new RegExp([
  '찰칵', '쿵', '딸깍', '철컥', '후루룩', '호로록', '꿀꺽', '냠냠', '쩝쩝', '철썩', '「텅」', '(?<![가-힣])툭(?![가-힣])', '(?<![가-힣])띵(?![가-힣])', '딩동', '쾅', '(?<![가-힣])쨍(?![가-힣])', '휙', '휘익', '훅[!~]', '후욱', '뽀글', '쏴아', '뾰잉', '뿅', '띠용', '두둥', '(?<![가-힣])펑(?![가-힣])', '와장창', '쨍그랑',
  '덜컹', '끼익', '째깍', '똑딱', '꼬르륵', '부웅', '삐빅', '삑', '(?<![가-힣])(?:톡톡|탁탁|똑똑)(?![가-힣])', '노크', '초인종', '벨\\s*소리', '벨이\\s*울', '알람', '휘파람', '연사', '효과음',
  '(?<![A-Za-z])SFX(?![A-Za-z])', '(?<![A-Za-z])sfx(?![A-Za-z])', '(?<![가-힣])탁(?![가-힣])', '(?<![가-힣])톡(?![가-힣])', '(?<![가-힣])팝(?![가-힣])',
  '문(?:이|을)?\\s*(?:쾅|벌컥|드르륵|딸랑|삐걱)',
  // 12-04 r3 GPT P1 #14 · Claude P2: 맨 「소리」는 잔소리 · 큰 소리로 · 무슨 소리야?에 걸렸다 — 구체적 효과음 복합어만 센다
  '(?:셔터|스위치|버튼|벨|노크|발|문|종|알람|경적|박수|물|바람|천둥|기계|삐|땡)\\s*소리',
  // 짧은 소리 — 한글 낱말 경계에서만(부탁한다 · 카톡 · 식탁은 아니다). 「소리」 칸과 「말 · 글」이 같은 식을 쓴다.
  '(?<![가-힣])(?:쿵|톡|탁|쾅|쨍|휙|팝|뚝|쩍|삐|팡|딸깍|찰칵|딩동|뽀글|쏴아|효과음)(?![가-힣])',
  // 흔한 이름씨이기도 한 소리는 소리 꼴일 때만 — 빵 · 훅은 느낌표 · 물결 · 따옴표 앞(「빵 하나를 집는다」 · 「첫 훅」은 아니다),
  // 종 · 벨은 그 앞이나 항목 끝(「소리」 칸의 「9번 종」)
  '(?<![가-힣])(?:빵|훅)(?=\\s*[!~♪」』"\'])', '(?<![가-힣])(?:종|벨)(?=\\s*(?:[!~♪」』"\']|$))',
].join('|'));

// 12-03 교차 검수 GA11 · CA5: 「끝 새 사건」 칸의 빈 · 부정 답(없음 · 아직 · 미정 · 유지 · 그대로)은 끝 새 사건 근거가 아니다
// 12-04 r2 GA11 · CA5: 글머리만이 아니라 「새 사건 없음」 · 「따로/특별히/별도/반전 없음」 · 「없어요」 · 「없습니다」 · 「기존 장면 유지」 · 「그대로 유지/끝/마무리」도 거부한다
// 12-04 r4 GPT P1 · Claude P2: 「그대로 유지/마무리한다」 · 「반전 없이」도 거부한다(「그대로 끝나는 줄 알았는데」만 반전 앞머리로 둔다)
// 12-04 r3 GPT P1 #12 · Claude P2: 「아직 · 미정」은 뒤에 없음 · 못 · 끝이 올 때만, 「그대로 끝/유지」는 「그대로 끝나는 줄 알았는데 …」(반전 앞머리)를 빼고
const 부정답 = /^\s*(?:없음|없다|없어요|없습니다|해당\s*없음)|^\s*미정|^\s*아직(?=\s*(?:없|미정|정하|못|$|[.·—–-]))|^\s*유지(?![가-힣])|^\s*그대로(?=\s*(?:둔|두|둠|$|[.·—–-]))|없음\s*[—–-]|(?:새\s*사건|사건|추가|따로|특별히|별도|반전)\s*(?:은|는|이|도)?\s*없(?:음|다|어요|습니다)|기존\s*장면\s*(?:을|그대로)?\s*유지|그대로\s*(?:유지|마무리)|그대로\s*끝(?!\s*나)|(?:반전|새\s*사건|사건)\s*없이/;
// 12-03 교차 검수 GA12 · CA4: 「사건 소리」 항목은 실제 효과음 표식이 있을 때만 센다 — 부정 · 미정 · 비효과음 문구(대사만 · 배경음악만 · 조용)는 빼고
// 12-04 r4 GPT P1 · Claude P2: 조용 · 아직 · 나중에는 항목에 홀로 선 부정일 때만(뒤가 비거나 구분자)(「조용한 복도에 쿵」 · 「아직 웃는데 딩동」은 효과음이다)
const 소리아님 = /없음|없다|미정|대사만|배경음악만|BGM\s*만|^\s*(?:조용|아직|나중에|미정|대사만|배경음악만|BGM\s*만)\s*(?:$|[.·:—–-])/i;
// 12-04 r2 GA12 · CA4: 짧은 효과음도 한글 낱말 경계에서만 — 부탁한다 · 카톡 · 식탁 · 종이 · 빵집 · 레벨은 소리가 아니다
// 12-04 r3 GPT P1 #14 · Claude P2: 짧은 소리는 소리식 하나에 합쳤다(「소리」 칸 · 「말 · 글」이 똑같이 센다). 「효과음 없음」 · 「소리: 미정」 · 「무음」 같은
// 부정 구문은 먼저 지우고, 남은 마디(절)마다 같은 판정을 건다 — 문장 속 「효과음 없음」이 「효과음」 낱말로 세어지지 않게
const 소리부정 = /(?:효과음|SFX|사건\s*소리|소리)\s*(?:은|는|이|도)?\s*[:：—–-]?\s*(?:없(?:음|다|이|어요|습니다)?|미정|나중에|아직|빼(?:고|기|다)?|안\s*넣[가-힣]*)|무음/gi;
const 소리마디들 = (t) => 맨글(t).replace(소리부정, ' ').split(/[·,;/\n]/).map((x) => x.trim()).filter(Boolean);
// 「소리」 칸 한 항목 — 부정을 지운 뒤 비효과음 문구(대사만 · 조용 …)가 없고 효과음이 있어야 한다
// (항목 하나가 「빵」 · 「훅」 한 글자뿐이면 소리다 — 문장 속에서는 느낌표가 있어야 센다)
// 12-04 r4 GPT P1: 항목 안에 「효과음 없음」 · 「소리 미정」이 있으면 항목 전체가 부정이다(「찰칵 효과음 없음」은 0곳)
const 효과음항목 = (t) => !/(?:효과음|소리)\s*(?:없음|없다|없이|미정|안\s*씀)/.test(맨글(t)) && 소리마디들(t).some((x) => !소리아님.test(x) && (소리식.test(x) || /^(?:빵|훅)\s*[!~]*$/.test(x)));
// 칸의 「새로 일어나는 일」 · 「말 · 글」 — 문장이라 비효과음 문구 대신 부정 구문만 지우고 절마다 본다
const 문장소리 = (t) => 소리마디들(t).some((x) => 소리식.test(x));
// 같은 소리 계열 동의어 — 시각 · 컷 번호가 따로 붙지 않은 「찰칵 · 셔터 소리」를 두 곳으로 부풀리지 않는다
const 소리계열 = [['shutter', /찰칵|셔터|연사/], ['click', /딸깍|스위치|버튼|클릭/], ['bell', /딩동|초인종|(?<![가-힣])벨/], ['thud', /쿵|쾅|꽈당/], ['tap', /(?<![가-힣])(?:톡|탁)(?![가-힣])|톡톡|탁탁|똑똑|노크/]];
function 소리항목수(항목들) {
  const 열쇠 = new Set();
  const 계열별 = new Map();
  항목들.forEach((t, i) => {
    const x = 맨글(t);
    const 계열 = (소리계열.find(([, re]) => re.test(x)) || [])[0];
    // 12-04 r3 GPT P2 #1: 시각은 수로 맞춘다 — 「2초 찰칵」과 「2.0초 셔터 소리」는 같은 시각 · 같은 계열 한 곳이다
    const 초m = x.match(/(\d+(?:\.\d+)?)\s*초/);
    const 번m = x.match(/(\d+)\s*번/);
    const 표 = 초m ? Number(초m[1]) + '초' : 번m ? Number(번m[1]) + '번' : '';
    if (!계열) { 열쇠.add(`#${i}`); return; }
    if (!계열별.has(계열)) 계열별.set(계열, new Set());
    계열별.get(계열).add(표);
  });
  // 계열마다 서로 다른 시각 · 번호 수만큼(표 없는 항목은 표 있는 항목과 한 소리로 본다)
  for (const [계열, 표들] of 계열별) {
    const 붙음 = [...표들].filter(Boolean);
    (붙음.length ? 붙음 : ['']).forEach((p) => 열쇠.add(`${계열}@${p}`));
  }
  return 열쇠.size;
}
const 날짜of = (name) => (String(name || '').match(/_(\d{8})$/) || [])[1] || '';
const 맨글 = (s) => String(s || '').replace(/\*\*/g, '').replace(/`/g, '').trim();
const 글자수 = (s) => [...맨글(s).replace(/\s+/g, '')].length;

// 표 한 줄 → 칸 글들(앞뒤 | 뺌). 표 줄이 아니면 null, 가름 줄(|---|)이면 'sep'
function 칸들(line) {
  const t = String(line || '').trim();
  if (!t.startsWith('|')) return null;
  // 12-03 교차 검수 GA5 · 12-04 r2 GA5: 글자 단위로 읽는다 — 「\\」는 글자 \, 「\|」는 글자 |, 이스케이프되지 않은 |만 열 가름이다
  // (정규식 뒤보기로는 「넓게\\|」처럼 역슬래시가 둘 이어진 뒤의 가름을 놓쳤다)
  const cells = [];
  let cur = '';
  for (let i = 1; i < t.length; i++) {
    const ch = t[i];
    if (ch === '\\' && (t[i + 1] === '\\' || t[i + 1] === '|')) { cur += t[i + 1]; i++; continue; }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) cells.push(cur.trim());
  if (cells.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) return 'sep';
  return cells;
}

// 기획.md → 절들([{ 제목, 줄들 }]) — 첫 「## 」 앞은 제목 ''
function 절나누기(text) {
  const out = [{ 제목: '', 줄들: [] }];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m && !line.startsWith('###')) out.push({ 제목: m[1], 줄들: [] }); else out[out.length - 1].줄들.push(line);
  }
  return out;
}

// 절 안의 첫 표 → { 머리: [글], 줄들: [[글]] }
function 첫표(줄들) {
  let 머리 = null;
  const rows = [];
  for (const line of 줄들) {
    const c = 칸들(line);
    if (!c) { if (머리 && rows.length) break; if (머리 && !rows.length && line.trim()) { 머리 = null; } continue; }
    if (c === 'sep') continue;
    if (!머리) { 머리 = c.map(맨글); continue; }
    rows.push(c);
  }
  return 머리 ? { 머리, 줄들: rows } : null;
}

// 위 칸표(`| 칸 | 내용 |`) — 칸표 · 원본 1:1 절 밖의 두 칸 이상 표 줄에서 첫 칸 이름 → 나머지 글. 같은 이름은 처음 것
// (원본 1:1 표의 첫 열 「끝 새 사건」은 칸 이름 꼬리표라 위 칸으로 읽지 않는다 — 그 절은 아래 원본글이 첫 열을 빼고 본다)
function 위칸들(절들) {
  const rows = new Map();
  for (const 절 of 절들) {
    if (/칸표|원본\s*1\s*:\s*1/.test(절.제목)) continue;
    for (const line of 절.줄들) {
      const c = 칸들(line);
      if (!c || c === 'sep' || c.length < 2) continue;
      const 이름 = 맨글(c[0]).replace(/\s+/g, ' ');
      if (!이름 || 이름 === '칸' || rows.has(이름)) continue;
      rows.set(이름, c.slice(1).join(' | ').trim());
    }
  }
  return rows;
}

// 칸표 머리 → 열 자리
function 열찾기(머리) {
  const at = (식, 뺄 = null) => 머리.findIndex((h) => 식.test(h) && !(뺄 && 뺄.test(h)));
  const 번호 = at(/^(#|칸|번호|No\.?)$/i);
  let 초 = at(/우리\s*초/);
  if (초 < 0) 초 = at(/^초$|^시간$|^초\s*\(|^때$/);
  if (초 < 0) 초 = at(/초|시간/, /원본|길이|크기/);
  // 12-04 r3 GPT P1 #8 · Claude P2: 원본 열 · 샷 열은 우리 칸의 길이 · 일 · 소리로 고르지 않는다
  let 길이 = at(/우리.*길이/);
  if (길이 < 0) 길이 = at(/길이/, /원본/);
  const 크기 = at(/크기|샷|앵글/, /원본/);
  // 12-04 r2 GPT 신규 P1: 「우리 … 일어나는 일」을 먼저, 없으면 원본이 아닌 「일어나는 일」 — 원본 열이 앞에 있어도 고르지 않는다
  let 일 = at(/우리.*일어나는\s*일/);
  if (일 < 0) 일 = at(/일어나는\s*일/, /원본/);
  if (일 < 0) 일 = at(/우리.*(?:사건|장면)/, /크기|샷|앵글|소리/);
  if (일 < 0) 일 = at(/사건|장면/, /원본|크기|샷|앵글|소리/);
  // 12-03 교차 검수 CA6 · 12-04 r2: 「앵글」 · 「크기」 · 「샷」 머리(글 포함)는 크기 열이 따로 있어도 말 열로 읽지 않는다
  const 말 = 머리.findIndex((h, i) => i !== 일 && i !== 크기 && i !== 번호 && i !== 초 && i !== 길이 && /말|글|대사/.test(h) && !/원본|앵글|크기|샷/.test(h));
  const 소리 = 머리.map((h, i) => (!/원본/.test(h) && /효과음|사건\s*소리/.test(h) ? i : -1)).filter((i) => i >= 0);
  const 원본 = 머리.map((h, i) => (/원본/.test(h) ? i : -1)).filter((i) => i >= 0);
  return { 번호, 초, 길이, 크기, 일, 말, 소리, 원본 };
}

// 시각 한 개(초 · m:ss · mm:ss.s) → 초
const 시각식 = '(?:\\d+:\\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
const 초로 = (t) => { const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(String(t).trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : Number(t); };
const 둘째자리 = (v) => Math.round(v * 100) / 100;
const 수 = (s) => { const m = String(s || '').match(new RegExp(시각식)); return m ? 초로(m[0]) : null; };
// 「초」 칸의 범위(0.00–2.70 · 0:03–0:09 · 01:02.5–01:05.0)와 시작 초 하나
function 초범위(글) {
  const m = new RegExp(`(${시각식})\\s*(?:초\\s*)?[–—\\-~〜]\\s*(${시각식})`).exec(String(글 || ''));
  if (!m) return null;
  const v = 초로(m[2]) - 초로(m[1]);
  return Number.isFinite(v) && v >= 0 ? 둘째자리(v) : null;
}
function 끝시각(글) {
  const m = new RegExp(`(${시각식})\\s*(?:초\\s*)?[–—\\-~〜]\\s*(${시각식})`).exec(String(글 || ''));
  if (!m) return null;
  const e = 초로(m[2]);
  return Number.isFinite(e) && e >= 0 ? 둘째자리(e) : null;
}
function 총길이셈(칸) {
  if (!칸.length) return null;
  let 합 = 0; let 개수 = 0; let 끝최대 = 0;
  for (const k of 칸) {
    if (k.길이 !== null) { 합 += k.길이; 개수++; }
    const e = 끝시각(k.초글);
    if (e !== null && e > 끝최대) 끝최대 = e;
  }
  const 값 = Math.max(개수 ? 둘째자리(합) : 0, 둘째자리(끝최대));
  return 값 > 0 ? 값 : null;
}
const 시작초 = (글) => { const m = new RegExp(`^\\s*(${시각식})`).exec(String(글 || '')); return m ? 초로(m[1]) : null; };
// 12-03 교차 검수 GA6 · CA2: 「길이」 열과 「초」 범위가 둘 다 있으면 큰 쪽(편집 전 낡은 「길이: 2초」가 실제 0–5초를 가리지 못하게)
function 길이of(cells, 열) {
  const 열값 = 열.길이 >= 0 ? 수(cells[열.길이]) : null;
  const 범위값 = 열.초 >= 0 ? 초범위(cells[열.초]) : null;
  if (열값 !== null && 범위값 !== null) return Math.max(열값, 범위값);
  return 열값 !== null ? 열값 : 범위값;
}

// 「크기 · 샷」 글 → 크기 차례(한 칸의 전환은 화살표로 가른 마디마다)
function 크기들(글) {
  const out = [];
  for (const 마디 of String(글 || '').split(/→|->|⇒|➡|>/)) {
    const m = 크기식.exec(마디);
    if (!m) continue;
    const s = m[1] ? 'ECU' : m[2] ? 'W' : 'CU';
    // 12-03 교차 검수 GA8: 한 칸 안에서 같은 크기를 거듭 적은 것(넓게 → 와이드)은 한 번으로 — 다른 크기로 바뀔 때만 둘을 낸다
    if (out[out.length - 1] !== s) out.push(s);
  }
  return out;
}

/** 기획.md 글 → 읽은 것 { 위: Map, 칸표: { 머리, 열, 칸: [...] } | null, 원본글 } */
function 기획읽기(text) {
  const 절들 = 절나누기(text);
  const 위 = 위칸들(절들);
  const 칸표절 = 절들.find((s) => /칸표/.test(s.제목));
  const 표 = 칸표절 ? 첫표(칸표절.줄들) : null;
  let 칸표 = null;
  if (표) {
    const 열 = 열찾기(표.머리);
    const 칸 = 표.줄들.filter((c) => c.some((x) => 맨글(x))).map((c, i) => {
      const 셀 = (k) => (k >= 0 ? 맨글(c[k]) : '');
      const 이야기열 = c.map((x, k) => ({ x: 맨글(x), k })).filter(({ k }) => ![열.번호, 열.초, 열.길이, ...열.원본].includes(k)).map(({ x }) => x).join(' · ');
      return {
        번호: 셀(열.번호) || String(i + 1), 길이: 길이of(c, 열), 크기글: 셀(열.크기), 크기: 크기들(셀(열.크기)),
        일: 셀(열.일), 말: 셀(열.말), 소리칸: 열.소리.map((k) => 맨글(c[k])).filter(Boolean), 이야기: 이야기열,
        // 굵은 표식(**반전**)을 늘어짐 면제에서 보려고 마크다운 그대로도 둔다(12-04 r2 GA7 · CA3)
        원일: 열.일 >= 0 ? String(c[열.일] || '').trim() : '', 원말: 열.말 >= 0 ? String(c[열.말] || '').trim() : '',
        초글: 열.초 >= 0 ? 맨글(c[열.초]) : '',
      };
    });
    // 「초」 칸에 시작 초만 적은 표(0.0 · 6.0 …)는 다음 칸 시작과의 차로 길이를 센다(GA6). 12-04 r2 GA6 · CA2: 「길이」 열이 이미 있어도
    // 시작 초 차와 큰 쪽을 쓴다 — 0.0 · 5.0에 낡은 「길이: 2초」가 남아 5초 훅이 통과하지 않게(범위를 적은 칸은 길이of가 이미 큰 쪽을 셌다)
    if (열.초 >= 0) {
      칸.forEach((k, i) => {
        // 12-04 r4 GPT P1: 범위 구분자가 있는데 초범위가 못 읽은 칸(뒤집힌 「5~3초」)은 시작 초 차로 메우지 않는다 — timing-missing으로 잡힌다
        if (i + 1 >= 칸.length || 초범위(k.초글) !== null || /[~–—〜-]/.test(k.초글)) return;
        const a = 시작초(k.초글), b = 시작초(칸[i + 1].초글);
        if (a !== null && b !== null && b > a) k.길이 = 둘째자리(k.길이 === null ? b - a : Math.max(k.길이, b - a));
      });
    }
    칸표 = { 머리: 표.머리, 열, 칸 };
  }
  // 원본 1:1 — 표 밖 본문 · 원본 쪽 열은 빼고 「우리」 열 셀만 근거로 본다(12-03 교차 검수 GA11 · CA5 — 본뜬 원본 설명의 「반전」 · 「과일」이
  // 우리 편의 빈 끝 사건을 통과시키지 않게). 표마다 머리 줄에서 「우리」가 든 열을 찾는다
  const 원본글 = 절들.filter((s) => /원본\s*1\s*:\s*1/.test(s.제목)).flatMap((s) => {
    const out = [];
    let 우리열 = null;
    for (const line of s.줄들) {
      const c = 칸들(line);
      if (!c) { 우리열 = null; continue; }
      if (c === 'sep') continue;
      if (우리열 === null) { 우리열 = c.map((h, i) => (/우리/.test(맨글(h)) ? i : -1)).filter((i) => i >= 0); continue; }
      // 12-04 r2 GA11 · CA5: 끝 · 반전 행(첫 열이 끝 · 반전 · 마지막 · 마무리 · 결말 · 새 사건)의 우리 열만 — 초반 행동 행의 「과일을 든다」를 끝 근거로 읽지 않는다
      // 12-04 r3 GPT P1 #12 · Claude P2: 첫 열이 끝 · 반전 행 이름표일 때만(「1번 복도 끝에서 시작」은 아니다), 「새 사건 없음」 같은 빈 답 셀은 뺀다
      if (!/^\s*(?:끝|반전|마지막|마무리|결말|새\s*사건|끝\s*(?:새\s*사건|반전|장면|반응|카드|엔딩))(?![가-힣])/.test(맨글(c[0]))) continue;
      for (const i of 우리열) if (i > 0 && c[i] && !부정답.test(맨글(c[i]))) out.push(맨글(c[i]));
    }
    return out;
  }).join('\n');
  return { 위, 칸표, 원본글 };
}

// 몽골 하루 3편 B안(12-07 유호님 확정 — 09:00 손글씨이름 · 14:00 오팔린실사 · 21:00 몽글 이야기). 앞 두 칸의 편은 펠트 몽글 이야기가 아니라
// 8~16칸 · 3단 쌓임 · 끝 새 사건 짜임으로 재면 늘 오탐이 난다 — 손글씨이름은 이 관문 밖, 오팔린실사는 짜임 대신 실사 권장(입모양검사 기록 ·
// 26초 이하)만 확인할 것으로 낸다. 준비.json 「형식」(또는 「포맷」 · 「돌림」.형식)이 먼저고, 폴더 이름은 몽골 LAB 편일 때만 본다 —
// 「처음쓰는」 같은 흔한 낱말로 고르면 lab-us-youtube 이야기 편(LAB_처음쓰는닭_20261206)까지 관문을 건너뛴다(12-07 교차 검수 GA2).
// 몽골 LAB 편: 준비.json 「계정」 또는 「판」 계정이 몽골 네 계정 가운데 하나, 계정 글이 없으면 폴더 이름에 _mn_이 있을 때.
const 몽골계정 = Object.freeze(['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
const 별칸이름식 = /몽골이름|손글씨이름|오팔린/;
const 현역실사이름식 = /^LAB_(?:리벳|녹틴|(?:윤슬|노아|시우)(?=_|실사|$)|(?:RIVET|NOCTIN|PULSE)(?=_|실사|$))/i;
const 실사칸형식들 = Object.freeze(['PULSE실사', '오팔린실사']);
const 실사칸인가 = (f) => 실사칸형식들.includes(f);
const 같은칸형식인가 = (a, b) => a === b || (실사칸인가(a) && 실사칸인가(b));
function 계정들of(prep) {
  const out = [];
  const 더 = (v) => { if (typeof v === 'string' && v.trim()) out.push(v.trim()); };
  더(prep?.계정);
  if (Array.isArray(prep?.계정)) prep.계정.forEach(더);
  for (const x of Array.isArray(prep?.판) ? prep.판 : []) 더(typeof x === 'string' ? x : x?.계정);
  return out;
}

// 12-07 v2 확인 검수(GB1 · GB2 · GB3 · GB7 · CB2 · CB4 · GD1 · CD2) — 편 형식 판정 하나를 올리기전검사 · 게시성과나라가 함께 쓴다.
// 아는 칸 형식 = 돌림 FORMATS(이야기 · 노래 · 퀴즈) + 몽골 B안 OWN_FORMATS(손글씨이름 · 오팔린실사) + 한줄.
// ① 준비.json 「형식」 · 「포맷」 · 「돌림」.형식 가운데 아는 칸 형식에 드는 첫 값(「포맷: 현지어인사」 같은 오팔린 세부 포맷 · 모르는 값은 건너뛴다).
// ② 없을 때만 폴더 이름 — LAB_오팔린 · LAB_OPALIN은 계정이 아직 없어도 오팔린실사(비몽골 계정만 적힌 편은 제외, 영상기준.js와 같음),
//    몽골 편(계정 또는 계정이 없으면 _mn_)의 손글씨이름 · 몽골이름 · 오팔린, 그 밖은 노래 · 퀴즈 폴더 이름.
const 칸형식들 = Object.freeze(['이야기', '노래', '퀴즈', '손글씨이름', 'PULSE실사', '오팔린실사', '참여그래픽', '댓글참여', '한줄']);
function 편형식판정(name, prep = {}) {
  for (const v of [prep?.형식, prep?.포맷, prep?.돌림?.형식]) {
    const f = typeof v === 'string' ? v.trim() : '';
    if (칸형식들.includes(f)) return f;
  }
  const n = path.basename(String(name || ''));
  const 계정들 = 계정들of(prep);
  const 몽골편 = 계정들.length ? 계정들.some((k) => 몽골계정.includes(k)) : /_mn_/.test(`${n}_`);
  // 12-09: 손글씨이름 · 참여그래픽 · 댓글참여 편 폴더는 나라와 무관하다(VN · JP · UZ · BR · US 손글씨이름 편도 같은 칸 형식)
  // GC2: 명시 폴더 접두가 몽골 이름 낱말보다 먼저다(LAB_참여그래픽_손글씨이름_mn_… 은 참여그래픽).
  if (/^LAB_손글씨이름_/.test(n)) return '손글씨이름';
  if (/^LAB_참여그래픽_/.test(n)) return '참여그래픽';
  if (/^LAB_댓글참여_/.test(n)) return '댓글참여';
  // GE5(2026-12-10): 오팔린 명시 접두가 「손글씨이름」 부분 문자열보다 먼저다(LAB_오팔린_손글씨이름_mn_… 은 오팔린실사)
  // PULSE 인물 이름(LAB_노아_손글씨이름_mn_…)은 12-09 GA1 결정대로 손글씨이름이 먼저다
  if (/^LAB_(?:오팔린|OPALIN)/i.test(n) && (!계정들.length || 몽골편)) return '오팔린실사';
  if (몽골편 && /몽골이름|손글씨이름/.test(n)) return '손글씨이름';
  if (현역실사이름식.test(n) && (!계정들.length || 몽골편)) return 'PULSE실사';
  if (몽골편 && 별칸이름식.test(n)) return /오팔린/.test(n) ? '오팔린실사' : '손글씨이름';
  const m = /_(노래|퀴즈)_/.exec(`_${n.replace(/^LAB_/, '')}`);
  if (m) return m[1];
  return null;
}
// 별칸(돌림 밖 칸) 형식 — 손글씨이름 · PULSE실사(레거시 오팔린실사 호환) · 참여그래픽 · 댓글참여만, 그 밖은 null
const 짜임밖형식들 = Object.freeze(['손글씨이름', '참여그래픽', '댓글참여']);
const 별칸형식 = (name, prep) => {
  const f = 편형식판정(name, prep);
  return 짜임밖형식들.includes(f) || 실사칸인가(f) ? f : null;
};

/** 이 편이 대상인가 → { 대상, 까닭 }
 *  12-07 v2 확인 검수 GB7: 노래 · 퀴즈 · 별칸은 편형식판정 하나로 가른다(적은 「형식: 이야기」는 폴더 이름에 노래가 있어도 이야기, 「형식: 노래」는 제외).
 *  보통 실행(--강제 아님)은 LAB 브랜드 · STORY_FROM 날짜를 오팔린실사 · 손글씨이름 갈래보다 먼저 본다 — 다른 브랜드 · 옛 편이 별칸 이름만으로 들어오지 않게. */
function 대상(bundle, { 강제 = false } = {}) {
  const name = bundle.name || path.basename(String(bundle.dir || ''));
  const prep = bundle.prep || {};
  const 브랜드 = prep.브랜드 || (/^LAB_/.test(name) ? 'LAB' : '');
  const 형식 = 편형식판정(name, prep);
  if (형식 === '노래' || 형식 === '퀴즈') return { 대상: false, 까닭: '노래 · 퀴즈 편은 이야기 짜임을 보지 않는다' };
  if (!강제) {
    if (브랜드 !== 'LAB') return { 대상: false, 까닭: 'LAB 편이 아니다' };
    const d = 날짜of(name);
    if (!d || d < STORY_FROM) return { 대상: false, 까닭: `편 폴더 날짜가 ${STORY_FROM} 앞이거나 없다(새 원본만 — 옛 편은 --강제로 진단)` };
  }
  if (짜임밖형식들.includes(형식)) return { 대상: false, 까닭: `${형식} 편은 펠트 몽글 이야기 짜임을 보지 않는다` };
  if (실사칸인가(형식)) return { 대상: true, 형식 };
  return { 대상: true };
}

// 까닭 표 — 「이야기판단」 {"<code 또는 전체>": "까닭"}
function 까닭of(prep, code) {
  const t = prep && prep.이야기판단 && typeof prep.이야기판단 === 'object' ? prep.이야기판단 : {};
  for (const k of [code, '전체']) { const v = typeof t[k] === 'string' ? t[k].trim() : ''; if ([...v].length >= REASON_MIN) return v; }
  return '';
}

/** 기획.md 글과 준비.json으로 걸림을 센다(파일을 읽지 않는다 — 시험이 쓴다) */
function 판정(text, prep = {}, { 날짜 = '' } = {}) {
  const out = [];
  const add = (level, code, where, message) => {
    const why = level === FIX ? 까닭of(prep, code) : '';
    out.push(why ? { level: LOOK, code, where, message: `${message} · 「이야기판단」: ${why}` }
      : { level, code, where, message: level === FIX ? `${message} — 일부러 다르게 짰으면 준비.json 「이야기판단」 {"${code}": "까닭(5자 이상)"}` : message });
  };
  const { 위, 칸표, 원본글 } = 기획읽기(text);
  const 칸 = 칸표 ? 칸표.칸 : [];
  if (!칸.length) add(FIX, 'lab-story-plan', '기획.md 칸표', `「## 칸표」 표가 없거나 비었다 — 칸마다 초 · 길이 · 크기 · 샷 · 새로 일어나는 일 · 말 · 글을 적는다(${근거})`);
  // 칸 수
  if (칸.length && (칸.length < BEATS.최소 || 칸.length > BEATS.최대)) {
    add(FIX, 'lab-story-beat-count', '기획.md 칸표', `칸이 ${칸.length}개다 — ${BEATS.최소}~${BEATS.최대}칸으로 짠다(S74 11칸 · M94 10칸, ${칸.length < BEATS.최소 ? '칸 넷~여섯은 슬라이드쇼로 보인다' : '칸이 너무 잘아 사건이 안 읽힌다'})`);
  }
  // 빈 사건
  if (칸.length) {
    if (칸표.열.일 < 0) add(FIX, 'lab-story-empty-event', '기획.md 칸표', '칸표에 「새로 일어나는 일」 열이 없다 — 칸마다 그 칸에서 새로 일어나는 일을 적는다(같은 그림을 오래 두지 않는다)');
    else {
      const 빈 = 칸.filter((k) => 글자수(k.일) < EVENT_MIN);
      if (빈.length) add(FIX, 'lab-story-empty-event', '기획.md 칸표', `「새로 일어나는 일」이 비었거나 ${EVENT_MIN}자 미만인 칸: ${빈.map((k) => k.번호).join(' · ')} — 칸마다 새 사건 하나를 적는다`);
    }
  }
  // 칸 길이를 못 읽음(12-03 교차 검수 GA6 · CA2) — 조용히 늘어짐 · 훅을 넘기지 않는다
  // 12-04 r2 GA6 · CA2: 모든 칸이나 1번 칸만이 아니라 길이를 못 읽은 칸이 하나라도 있으면 — 「길이」 열 없이 「초」 열에 시작 초만 적은 표의
  // 마지막 칸(다음 칸이 없어 차를 못 구함) 하나만 뺀다
  if (칸.length) {
    // 12-04 r3 GPT P1 #9: 범위 구분자가 든 칸(뒤집힌 「22~20초」)은 시작 초만 적은 칸이 아니다 — 예외로 두지 않는다
    const 시작만끝 = (k, i) => i === 칸.length - 1 && 칸표.열.길이 < 0 && 칸표.열.초 >= 0 && 초범위(k.초글) === null && 시작초(k.초글) !== null && !/[~–—〜-]/.test(k.초글);
    const 못읽음 = 칸.filter((k, i) => k.길이 === null && !시작만끝(k, i));
    if (못읽음.length) {
      const 어디 = 칸.every((k) => k.길이 === null) ? '모든 칸' : `${못읽음.map((k) => `${k.번호}번`).join(' · ')} 칸`;
      add(FIX, 'lab-story-timing-missing', '기획.md 칸표', `칸 길이를 읽지 못했다(${어디}) — 「길이」 열(초)이나 「초」 열에 0.00–2.70 · 0:03–0:09 같은 범위 또는 칸마다 시작 초를 적는다(늘어짐 · 훅을 셀 수 있게)`);
    }
  }
  // 늘어짐(1번 칸은 훅 문턱이 본다)
  const 느림 = 칸.map((k, i) => ({ k, i })).slice(1).filter(({ k, i }) => k.길이 !== null && k.길이 > SLOW_CUT + 1e-9 && !느린칸인가(k, i, 칸.length)).map(({ k }) => k);
  if (느림.length) add(FIX, 'lab-story-slow-cut', '기획.md 칸표', `이야기 칸이 ${SLOW_CUT}초를 넘는다: ${느림.map((k) => `${k.번호}번 ${k.길이}초`).join(' · ')} — 칸을 둘로 나누거나 줄인다(천천히 둬야 하는 칸이면 「말 · 글」이나 「새로 일어나는 일」에 표식을 적는다: ${느린칸이름})`);
  // 훅
  const 첫칸 = 칸[0];
  if (첫칸 && 첫칸.길이 !== null && 첫칸.길이 > SLOW_HOOK + 1e-9) add(FIX, 'lab-story-slow-hook', '기획.md 칸표 1번', `1번 칸이 ${첫칸.길이}초다 — ${SLOW_HOOK}초 안에 다음 칸으로 넘긴다(초반 3초 이탈)`);
  if (글자수(위.get('첫 2초')) < EVENT_MIN) add(FIX, 'lab-story-slow-hook', '기획.md 첫 2초', '「첫 2초」 칸이 비었다 — 첫 2초에 무엇이 보이고 들리는지(머리 글 · 첫 사건)를 적는다');
  // 앵글
  if (칸.length) {
    const 차례 = [];
    for (const k of 칸) { if (k.크기.length) k.크기.forEach((s, i) => 차례.push({ s, 번호: k.번호, 끝: i === k.크기.length - 1 })); else 차례.push({ s: null, 번호: k.번호 }); }
    const 종류 = new Set(차례.map((x) => x.s).filter(Boolean));
    if (종류.size < 2) add(FIX, 'lab-story-angle-variety', '기획.md 칸표 크기 · 샷', `칸 크기가 ${종류.size ? [...종류].map((s) => 크기이름[s]).join(' · ') + ' 한 가지뿐' : '적혀 있지 않다'}이다 — 넓게 · 가깝게 · 아주 가깝게를 섞는다(감정 변화는 얼굴 가까이)`);
    const 잇달음 = [];
    let run = [];
    for (const x of 차례) {
      if (x.s && run.length && run[run.length - 1].s === x.s) run.push(x); else run = x.s ? [x] : [];
      if (run.length === 3) 잇달음.push(run.slice());
    }
    if (잇달음.length) add(FIX, 'lab-story-same-angle-3x', '기획.md 칸표 크기 · 샷', `같은 크기가 3칸 잇달아 온다: ${잇달음.map((r) => `${크기이름[r[0].s]}(${[...new Set(r.map((y) => y.번호))].join(' · ')}번)`).join(' · ')} — 가운데 칸의 크기를 바꾼다`);
  }
  // 3단 쌓임
  const 재미 = 위.get('재미가 나는 초와 장면') || '';
  // 12-03 교차 검수 GA9: 「2초~4초에 한 번 웃고 2초 동안 유지」를 셋으로 부풀리지 않는다 — 마디(· 줄 ;)로 나누고, 범위 끝과 지속 시간을 지운 뒤
  // 장면 시작 초를 겹치지 않게 센다
  const 시작들 = new Set();
  for (const 마디 of 재미.split(/[·\n;]/)) {
    // 12-04 r2 GA9: 「4초까지」 · 「~ 6초」 같은 끝 시각도 지운다. 지속 시간은 동안 · 간 · 짜리 · 유지(와 「에」가 붙지 않은 정도 · 이상 · 넘게 · 가량)만 —
    // 「12초 정도에」 · 「7초쯤」 · 「12초 무렵」 같은 시점은 남긴다
    const t = 마디
      .replace(/(\d+(?:\.\d+)?)\s*(?:초\s*)?[~–—〜-]\s*\d+(?:\.\d+)?\s*초/g, '$1초')
      // 12-04 r3 Claude P1 #2: 앞 숫자 없는 끝 시각은 물결 · 「까지」만 — 「첫 거절 — 3초」의 줄표 뒤 초는 장면 시각이다
      .replace(/[~〜]\s*\d+(?:\.\d+)?\s*초/g, '')
      .replace(/\d+(?:\.\d+)?\s*초\s*까지/g, '')
      // 12-04 r3 GPT P1 #11: 「3초씩 반복」 · 「1초 더 유지」 같은 지속 시간도 지운다
      .replace(/\d+(?:\.\d+)?\s*초\s*(?:동안|간(?!격)|짜리|유지|씩|더\s*(?:유지|반복|보|머|기다|끌|멈|지속)|넘게\s*(?:유지|머|끌)|(?:이상|넘게|정도|가량)(?!\s*에))/g, '');
    for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*초/g)) 시작들.add(Number(m[1]));
  }
  const 초표기 = 시작들.size;
  if (초표기 < ESCALATION_MARKS) add(FIX, 'lab-story-escalation', '기획.md 재미가 나는 초와 장면', `「재미가 나는 초와 장면」에 초 표기가 ${초표기}곳이다 — 같은 일이 세 번 커지는 쌓임과 반전 자리를 초와 함께 셋 넘게 적는다`);
  // 끝의 힘
  if (칸.length) {
    const 끝칸 = 칸[칸.length - 1];
    const 끝글 = `${끝칸.일} ${끝칸.말}`;
    if (요약끝.test(끝칸.일) || 요약끝.test(끝칸.말) || 요약나열.test(끝칸.말)) {
      add(FIX, 'lab-story-ending-punch', `기획.md 칸표 ${끝칸.번호}번`, `마지막 칸이 요약 · 정리 · 복습 · 설명 카드로 닫는다(「${끝글.trim().slice(0, 50)}」) — 끝은 새 사건이나 반전을 본 반응과 배운 말 한마디로 닫는다(설명 카드로 잇지 않는다)`);
    }
  }
  const 끝사건원글 = 위.get('끝 새 사건') || '';
  const 끝사건칸 = 부정답.test(맨글(끝사건원글)) ? '' : 끝사건원글;
  // 12-04 r4 GPT P1 · Claude P2: 「반전 없음」 · 「새 사건 없이」의 반전 · 새 사건은 근거가 아니다 — 반전식에 대기 전에 지운다
  const 근거글 = [...칸.slice(-2).map((k) => k.이야기), 위.get('무엇으로 이기나') || '', 끝사건칸, 원본글].join('\n')
    .replace(/(?:반전|새\s*사건)\s*(?:없음|없다|없이|없어요|없습니다)/g, ' ');
  if (!(글자수(끝사건칸) >= EVENT_MIN || 반전식.test(근거글))) {
    add(FIX, 'lab-story-ending-punch', '기획.md 끝', '마지막 두 칸 · 「무엇으로 이기나」 · 「끝 새 사건」 · 「## 원본 1:1」 어디에도 반전이나 끝 새 사건이 없다 — 풀린 줄 알았는데 예상 밖의 새 사건 하나(「더 먹어」의 과일 접시)로 닫고, 위 칸표에 「끝 새 사건」 칸을 적는다');
  }
  // 사건 소리
  const 소리칸 = 위.get('사건 소리') || '';
  const 칸소리 = 소리항목수(소리칸.split(/[·,;/\n]|\s{2,}/).filter(효과음항목));
  const 줄소리 = 칸.filter((k) => 문장소리(`${k.일} ${k.말}`) || k.소리칸.some((x) => x.split(/[·,;/]/).some(효과음항목))).length;
  const 소리수 = Math.max(칸소리, 줄소리);
  if (소리수 === 0) add(FIX, 'lab-story-event-sfx', '기획.md 사건 소리', '사건 효과음이 한 곳도 없다 — 사건마다 소리(찰칵 · 쿵 · 톡 · 딩동 …)를 칸표 「말 · 글」이나 위 「사건 소리」 칸에 두 곳 넘게 적는다');
  else if (소리수 < SFX_OK) add(LOOK, 'lab-story-event-sfx', '기획.md 사건 소리', `사건 효과음이 ${소리수}곳뿐이다 — 쌓임 · 반전 · 끝 새 사건 자리마다 소리를 하나씩 더하면 사건이 귀로도 읽힌다(두 곳 넘게)`);
  // 목표 길이 안내(12-07 유호님 승인 — 18~24초 복귀, 권장 상한 26초, 막지 않고 확인할 것만)
  if (칸.length && 날짜 && 날짜 >= RUNTIME_WARN_FROM) {
    const 총길이 = 총길이셈(칸);
    if (총길이 !== null && 총길이 > MAX_TARGET_SEC + 1e-9) {
      add(LOOK, 'lab-story-long-runtime', '기획.md 칸표', `전체 길이가 약 ${총길이}초다 — LAB 이야기 원본 목표는 18~24초(권장 상한 ${MAX_TARGET_SEC}초)다. 30초 넘기면 완주율이 크게 떨어지니 배우는 말 반복이나 군더더기 컷을 줄인다(12-07 유호님 확정)`);
    }
  }
  return out;
}

/** 오팔린실사 편(몽골 14:00 칸) — 이야기 짜임 대신 실사 권장 둘만 확인할 것으로(막지 않는다).
 *   lab-real-lipsync   지금 게시 영상의 입모양 검사 기록이 없거나(기록 없음) 그 기록에 걸림이 있다(입모양 걸림 N건) — 게시/입모양.json ·
 *                      게시/입모양검사.json · <편>/(게시/)*_입모양/입모양.json(입모양검사.py 기본 출력) 가운데(tools/lib/실사기록.js).
 *                      다음 편 · PULSE 학습 환류가 읽는다. 파일이 있어도 읽히는 기록이 없으면(깨진 json) 깨진 파일 경로와 함께 같은 갈래로 낸다(12-07 교차 검수 GB10)
 *                      게시 영상이 여럿이면 서로 다른 영상(해시)마다 따로 본다(12-07 GC1~GC4 · GA2 · GA3 — 인스타판 기록이 유튜브판을 가리지 않게).
 *   lab-real-runtime   게시/미디어지문.json에서 지금 게시 영상(게시/<판>/video.mp4마다 실제 SHA-256 · 최종확인 해시)의 잰 길이, 잰 값이 없는
 *                      영상은 칸표 길이 합 — 하나라도 26초를 넘는다(옛 초안 항목이 남아도 가장 긴 값을 쓰지 않는다 — 12-07 교차 검수 GA9 · GB11).
 *                      26초 상한은 LAB 몽골어 오팔린 학습 편(몽골 14:00 칸)에만 — 실사학습환류.오팔린학습편인가와 같은 셈이라 _en_ · _us_ · _jp_ 같은
 *                      비몽골 꼬리표 · 공모전 · 광고 편은 길이를 보지 않는다(입모양 권장은 실사 편 모두, 12-07 GC6) */
// 파일 내용 SHA-256(못 읽으면 null)
function 파일해시(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch { return null; }
}
// 미디어 지문 항목의 잰 길이 — null이 아니고 유한한 양수만(12-07 v2 확인 검수 GB6: 0 · 빈 글 · null은 잰 값이 아니다)
const 잰길이of = (고름) => { const v = 고름?.[1]?.지문?.파일?.길이초; return v != null && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null; };
const 해시꼴 = (h) => { const k = String(h || '').trim().toLowerCase(); return /^[0-9a-f]{64}$/.test(k) ? k : ''; };
// 입모양 기록의 걸림 수 — 「걸림」 수가 있으면 그것, 없으면 컷[]의 판정 걸림 수
const 걸림수 = (값) => { const n = Number(값?.걸림); return 값?.걸림 != null && Number.isFinite(n) ? n : (Array.isArray(값?.컷) ? 값.컷 : []).filter((c) => c?.판정 === '걸림').length; };
function 실사판정(bundle) {
  const out = [];
  const dir = String(bundle.dir || '');
  // 12-07 v2 확인 검수 GB9: 편 폴더에서 그대로 돌게 입모양검사.py는 저장소 절대 경로를 큰따옴표로 감싼다(영상 · --밖은 편 폴더 기준 상대 경로)
  const 검사기 = path.resolve(__dirname, '..', '입모양검사.py');
  // 12-07 GC1: 판마다 결과가 따로 남게 --밖은 게시/<판>/video_입모양(인스타판 · 유튜브판 기록이 서로 덮지 않는다)
  const 안내of = (판 = '<판>') => `python -X utf8 "${검사기}" 게시/${판}/video.mp4 --종류 말 --밖 게시/${판}/video_입모양 (편 폴더에서 판마다 돌리면 결과가 게시/${판}/video_입모양/입모양.json에 남는다 — 「--json」 출력을 옮겨 적지 않는다. 입 굳음 · 밀림이 실사 편의 가장 잦은 흠)`;
  const 입모양안내 = 안내of();
  const 게시영상 = 실사기록.게시영상들(dir).map((x) => ({ ...x, 해시: 파일해시(path.join(dir, x.경로)) }));
  // 12-07 교차 검수 GB10: 파일이 있기만 하면 통과로 보지 않는다 — 제대로 읽힌 기록이 하나는 있어야 한다(깨진 json · 배열은 기록이 아니다)
  const 입모양파일 = 실사기록.입모양파일들(dir);
  const 기록들 = 실사기록.입모양읽기(dir);
  if (!기록들.length) {
    if (입모양파일.length) {
      const 깨짐 = 입모양파일.map((f) => path.relative(dir, f).split(path.sep).join('/'));
      out.push({ level: LOOK, code: 'lab-real-lipsync', where: 깨짐.join(' · '), message: `입모양검사 기록 파일이 있지만 읽을 수 있는 기록이 없다(깨진 파일: ${깨짐.join(' · ')}) — 다시 돌려 기록을 새로 남긴다: ${입모양안내}` });
    } else {
      out.push({ level: LOOK, code: 'lab-real-lipsync', where: '게시/입모양.json', message: `입모양검사 기록 없음 — 오팔린 실사 편은 입모양검사 기록을 남기길 권한다: ${입모양안내}` });
    }
  } else {
    // 12-07 v2 확인 검수 GB5 · CB1: 지금 게시 영상(게시/<판>/video.mp4)의 기록을 고른다 — 기록의 「영상sha256」이 있으면 해시로만, 없으면 「영상」 파일 이름으로.
    // 12-07 GC2 · GC3 · GA2: 서로 다른 게시 영상(해시)마다 따로 본다 — 해시가 맞는 기록이 하나라도 있으면 그것만으로 판정하고(같은 이름의 해시 없는
    //   옛 기록을 섞지 않는다), 해시 없는 옛 기록은 편에 영상이 하나뿐이거나 기록이 판(게시/<판>/*_입모양 · 「영상」의 판 폴더)으로 그 영상에 묶일 때만 보조로 쓴다.
    // 12-07 GC4 · GA3: 게시 영상이 디스크에 없으면 최종확인 해시가 있을 때 그 해시와 맞는 기록만 견준다(초안 기록이 최종본 기록 없음을 가리지 않는다).
    //   최종확인 해시도 없으면(기획 · 굽기 단계) 가릴 길이 없어 읽힌 기록을 모두 본다
    const 해시of = (r) => 해시꼴(r.값.영상sha256);
    const 이름맞음 = (r, 이름) => typeof r.값.영상 === 'string' && r.값.영상.toLowerCase() === 이름.toLowerCase();
    const 걸림낼 = (고른, 안내) => {
      const 걸린 = 고른.filter((r) => 걸림수(r.값) > 0);
      if (!걸린.length) return;
      const n = 걸림수(걸린[0].값);
      out.push({ level: LOOK, code: 'lab-real-lipsync', where: 걸린[0].파일, message: `입모양 걸림 ${n}건(${걸린[0].파일}) — 걸린 컷의 입 굳음 · 밀림을 고쳐 다시 굽고 다시 잰다: ${안내}` });
    };
    if (게시영상.length) {
      // 같은 해시의 판들은 한 영상으로 묶는다(해시를 못 읽은 파일은 제 경로 하나로)
      const 묶음 = new Map();
      for (const v of 게시영상) {
        const k = v.해시 || `경로:${v.경로}`;
        if (!묶음.has(k)) 묶음.set(k, { 해시: v.해시, 영상들: [] });
        묶음.get(k).영상들.push(v);
      }
      const 하나뿐 = 묶음.size === 1;
      for (const g of 묶음.values()) {
        const 판들 = new Set(g.영상들.map((v) => v.경로.split('/')[1]));
        const 해시맞은 = g.해시 ? 기록들.filter((r) => 해시of(r) === g.해시) : [];
        const 고른 = 해시맞은.length ? 해시맞은 : 기록들.filter((r) => !해시of(r) && g.영상들.some((v) => 이름맞음(r, v.이름)) && (r.판 ? 판들.has(r.판) : 하나뿐));
        const 안내 = 안내of(g.영상들[0].경로.split('/')[1]);
        if (!고른.length) {
          const 어디 = g.영상들.map((v) => v.경로).join(' · ');
          out.push({ level: LOOK, code: 'lab-real-lipsync', where: 어디, message: `지금 게시 영상(${어디})의 입모양검사 기록 없음 — 남은 기록(${기록들.map((r) => r.파일).join(' · ')})은 다른 영상(해시 · 이름 · 판이 다름)이거나 어느 판 영상인지 가릴 수 없는 기록이다. 그 영상으로 다시 돌린다: ${안내}` });
        } else 걸림낼(고른, 안내);
      }
    } else {
      const 확정 = new Set(실사기록.최종확인해시들(dir));
      const 고른 = 확정.size ? 기록들.filter((r) => 확정.has(해시of(r))) : 기록들;
      if (!고른.length) {
        out.push({ level: LOOK, code: 'lab-real-lipsync', where: 기록들.map((r) => r.파일).join(' · '), message: `최종확인한 영상(게시/최종확인.json 해시)의 입모양검사 기록 없음 — 남은 기록(${기록들.map((r) => r.파일).join(' · ')})은 초안 · 다른 영상이거나 영상 해시를 적지 않은 기록이다. 최종본으로 다시 돌린다: ${입모양안내}` });
      } else 걸림낼(고른, 입모양안내);
    }
  }
  // 길이(12-07 교차 검수 CA6 · GB11): 지금 게시 영상의 실제 SHA-256으로 게시/미디어지문.json 항목을 골라 잰 길이를 먼저 쓴다 —
  // 옛 초안 항목(같은 경로 · 바이트)을 고르지 않고, 기획.md 칸표 길이(계획)보다 잰 길이가 앞선다. 잰 값이 없을 때만 칸표 길이.
  // 12-07 v2 확인 검수 GB6: 게시 영상이 여럿이면 영상마다 제 해시 항목의 잰 길이(없으면 칸표 길이)를 보고 하나라도 26초를 넘으면 낸다
  // 12-07 GC6: 26초 상한은 LAB 몽골어 오팔린 학습 편에만 — 실사학습환류와 같은 판정(비몽골 꼬리표 · 언어 · 공모전 · 광고 편은 길이를 보지 않는다)
  const { 오팔린학습편인가 } = require('../실사학습환류.js');
  if (!오팔린학습편인가(String(bundle.name || path.basename(dir)), bundle.prep || {})) return out;
  const 지문 = 실사기록.json읽기(path.join(dir, '게시', '미디어지문.json'));
  let 칸표길이;
  const 칸표길이of = () => {
    if (칸표길이 !== undefined) return 칸표길이;
    칸표길이 = null;
    try { const { 칸표 } = 기획읽기(fs.readFileSync(path.join(dir, '기획.md'), 'utf8').replace(/^﻿/, '')); if (칸표 && 칸표.칸.length) 칸표길이 = 총길이셈(칸표.칸); } catch { /* 기획.md 없음 */ }
    return 칸표길이;
  };
  const 긴것 = [];
  const 해시있는영상 = 게시영상.filter((x) => x.해시);
  if (해시있는영상.length) {
    for (const v of 해시있는영상) {
      const 잰 = 잰길이of(실사기록.지문항목고르기(dir, 지문?.항목, [v.해시]));
      const 길이 = 잰 !== null ? 잰 : 칸표길이of();
      if (길이 !== null && 길이 > MAX_TARGET_SEC + 1e-9) 긴것.push({ 길이, 어디: `${v.경로}${잰 !== null ? '' : '(잰 값 없음 — 칸표)'}` });
    }
  } else {
    // 게시 영상이 없으면 최종확인 해시로 가릴 수 있을 때만 잰 길이가 칸표보다 앞선다 — 가릴 길이 없으면 옛 차례(칸표 → 지문)
    const 가림 = 실사기록.최종확인해시들(dir).length > 0;
    const 잰초 = () => 잰길이of(실사기록.지문항목고르기(dir, 지문?.항목));
    let 길이 = 가림 ? 잰초() : null;
    if (길이 === null) 길이 = 칸표길이of();
    if (길이 === null && !가림) 길이 = 잰초();
    if (길이 !== null && 길이 > MAX_TARGET_SEC + 1e-9) 긴것.push({ 길이, 어디: '' });
  }
  if (긴것.length) {
    const 가장 = 긴것.reduce((m, x) => (x.길이 > m.길이 ? x : m));
    const 영상들 = 긴것.filter((x) => x.어디).map((x) => `${x.어디} ${둘째자리(x.길이)}초`);
    out.push({ level: LOOK, code: 'lab-real-runtime', where: '기획.md 칸표 · 게시/미디어지문.json', message: `전체 길이가 약 ${둘째자리(가장.길이)}초다${영상들.length ? `(${영상들.join(' · ')})` : ''} — 오팔린 실사 편도 권장 상한 ${MAX_TARGET_SEC}초 이하로 줄인다(한 단어 · 한 억양에 집중)` });
  }
  return out;
}

/** 올리기 전 검사 ㉖ — bundle: { dir, name, prep } · opts.강제: 날짜 컷오프를 넘는다(진단용) */
function storyFindings(bundle, opts = {}) {
  try {
    const 판 = 대상(bundle, opts);
    if (!판.대상) return [];
    if (실사칸인가(판.형식)) return 실사판정(bundle);
    let text;
    try { text = fs.readFileSync(path.join(bundle.dir, '기획.md'), 'utf8').replace(/^﻿/, ''); } catch {
      const why = 까닭of(bundle.prep || {}, 'lab-story-plan');
      return [{ level: why ? LOOK : FIX, code: 'lab-story-plan', where: '기획.md', message: `기획.md가 없다 — 그림을 굽기 전에 칸표(${BEATS.최소}~${BEATS.최대}칸 · 크기 · 새로 일어나는 일)와 끝 새 사건을 적는다(${근거})${why ? ` · 「이야기판단」: ${why}` : ''}` }];
    }
    const 날짜 = 날짜of(bundle.name || path.basename(String(bundle.dir || '')));
    return 판정(text, bundle.prep || {}, { 날짜 });
  } catch (error) {
    return [{ level: LOOK, code: 'lab-story-failed', where: '기획.md', message: `이야기 관문이 멈췄다(${String(error && error.message).slice(0, 160)}) — node tools/lib/LAB이야기관문.js <편 폴더>로 직접 돌려 본다` }];
  }
}

function main(argv) {
  const 강제 = argv.includes('--강제');
  const json = argv.includes('--json');
  const dirArg = argv.find((a) => !a.startsWith('--'));
  if (!dirArg) { console.error('사용: node tools/lib/LAB이야기관문.js <편 폴더> [--강제] [--json]'); return 2; }
  const dir = path.resolve(dirArg);
  if (!fs.existsSync(dir)) { console.error(`편 폴더가 없다: ${dirArg}`); return 2; }
  let prep = {};
  try { prep = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8').replace(/^﻿/, '')); } catch { /* 기획 단계 — 준비.json 전 */ }
  const bundle = { dir, name: path.basename(dir), prep };
  const 판 = 대상(bundle, { 강제 });
  const findings = 판.대상 ? storyFindings(bundle, { 강제 }) : [];
  const 고칠 = findings.filter((f) => f.level === FIX).length;
  if (json) { console.log(JSON.stringify({ 편: bundle.name, 대상: 판.대상, 까닭: 판.까닭 || null, 고칠것: 고칠, 걸림: findings }, null, 2)); return 고칠 ? 1 : 0; }
  if (!판.대상) { console.log(`${bundle.name}: 이야기 관문 밖 — ${판.까닭}`); return 0; }
  for (const f of findings) console.log(`${f.level} · ${f.code} · ${f.where} — ${f.message}`);
  console.log(`${bundle.name}: 이야기 관문 ${고칠 ? `고칠 것 ${고칠}` : '통과'}${findings.length - 고칠 ? ` · 확인할 것 ${findings.length - 고칠}` : ''}${강제 ? '(--강제 진단)' : ''}`);
  return 고칠 ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { storyFindings, 판정, 실사판정, 별칸형식, 편형식판정, 칸형식들, 실사칸형식들, 실사칸인가, 같은칸형식인가, 기획읽기, 칸들, 크기들, 대상, main, STORY_FROM, RUNTIME_WARN_FROM, MAX_TARGET_SEC, BEATS, SLOW_CUT, SLOW_HOOK, ESCALATION_MARKS, SFX_OK };
