'use strict';
/**
 * SYNK 2.0 부서 정본(2026-12-07 Wave 2A). 오리진 도구(판 · RSI · 수집연계 · 매일동기화 · 원천수집)와 수집 서버(오리진스냅샷 · 오리진연계)가
 * 이 파일 하나만 본다. 순수 CommonJS이고 외부 패키지와 파일 읽기가 없어 서버와 PC가 같은 파일을 쓴다(설치.mjs가 묶음에 자동으로 싣는다).
 *
 *   부서들        6영문 키. 엔터 4부서(ARTIST · CONTENTS · LIFE · MARKETING)와 SHIFT 줄기의 SHIFT · ACADEMY.
 *                 ACADEMY(AI 교육)는 2026-12-12 유호님 「응, SHIFT로」로 엔터에서 SHIFT 줄기로 옮겼다(키는 그대로).
 *   내부키        ALL. 도구 · 운영처럼 한 부서에 매이지 않는 판의 장(옛 「전체」).
 *   옛부서들      Wave 1 전의 4키(LAB · SHIFT · PULSE · PATH). v1 스냅샷과 옛 기록을 읽을 때만 쓴다.
 *   동결판정      장기 하드웨어(frozen_drop)를 걸러 낸다. 휴대폰 · PC 음성 대화 소프트웨어는 걸지 않는다.
 *
 * 시험: node --test tests/wave2_e2e_rehearsal.test.js
 */

const 부서들 = Object.freeze(['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT']);
const 내부키 = 'ALL';
const 판부서목록 = Object.freeze([...부서들, 내부키]);
const 옛부서들 = Object.freeze(['LAB', 'SHIFT', 'PULSE', 'PATH']);
// 첫 오프라인 상품 판매 전에는 원천 수집에서 이름을 지정할 때만 받는다. 자동화 키와 분리한다.
const 수집전용부서들 = Object.freeze(['EXPERIENCE']);
const 수집전용부서인가 = (v) => typeof v === 'string' && 수집전용부서들.includes(v.trim().toUpperCase());
const 한글이름 = Object.freeze({ ARTIST: '아티스트', CONTENTS: '콘텐츠', ACADEMY: '아카데미', LIFE: '라이프', MARKETING: '마케팅', SHIFT: 'SHIFT', ALL: '전체' });
const 줄기목록 = Object.freeze({
  shift: Object.freeze(['SHIFT', 'ACADEMY', 'ALL']),
  enter: Object.freeze(['ARTIST', 'CONTENTS', 'LIFE', 'MARKETING']),
});
/** 옛 키 가운데 한 부서로 바로 옮길 수 있는 것. PULSE는 ARTIST · CONTENTS · MARKETING으로 갈려 글을 봐야 한다(PULSE좁히기). */
const 옛키바로 = Object.freeze({ LAB: 'ACADEMY', PATH: 'LIFE', SHIFT: 'SHIFT' });
/** 옛 PULSE가 갈린 세 부서. */
const PULSE갈래 = Object.freeze(['ARTIST', 'CONTENTS', 'MARKETING']);

/** 부서마다 또렷한 한국어 · 영어 말. 카드 글에서 부서를 고를 때 쓴다(여섯 키 모두 있어야 한다: 빠진 키는 TypeError가 된다). */
const 핵심말 = Object.freeze({
  ARTIST: /버추얼\s*(?:아이돌|캐릭터|인플루언서|가수|유튜버)|AI\s*인플루언서|캐릭터\s*IP|이모티콘|굿즈|몽글|마린|까몽/i,
  CONTENTS: /패러디\s*숏폼|웹\s*드라마|유튜브\s*라이브|AI\s*브리핑\s*라디오|숏폼\s*시리즈|채널\s*운영/i,
  ACADEMY: /AI\s*(?:실무\s*)?(?:교육|강의|출강|워크숍)|프롬프트\s*실습/i,
  LIFE: /\bTOPIK\b|한국어\s*(?:학습|공부|교육|회화|강의|앱)|한글\s*(?:첫걸음|학습)|한국\s*유학|유학\s*비자|비자\s*정착|외국인\s*정착|90\s*일\s*정착|정착\s*지원|일터\s*체험|외국인(?:의)?\s*한국\s*여행/i,
  MARKETING: new RegExp([
    '광고\\s*캠페인', '마케팅\\s*(?:대행|자동화)', '브랜딩\\s*납품', '자동화\\s*퍼널', '리드\\s*마그넷',
    '(?:댓글|DM)\\s*[·/,]?\\s*(?:DM\\s*)?자동화', '이메일\\s*온보딩', '\\bGEO\\b', 'AI\\s*검색\\s*노출', '프로그래매틱\\s*SEO',
    '마이크로\\s*크리에이터', '어필리에이트', '\\bPLG\\b', '바이럴\\s*공유\\s*루프', '\\bPR\\s*캠페인', '론칭\\s*캠페인', '커뮤니티\\s*성장',
  ].join('|'), 'i'),
  SHIFT: /솔리오|SYNK\s*모티프|원클릭\s*자동화|\bMCP\b|개인화\s*메모리|숏폼\s*자동\s*제작\s*도구|음성\s*대화\s*(?:소프트웨어|SW|앱)/i,
});

/** 대소문자와 빈칸을 고르고 「전체」는 ALL로 → 판부서목록의 키, 아니면 null. */
function 부서정규화(v) {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFKC').replace(/\s+/g, '');
  if (s === '전체') return 내부키;
  const 큰 = s.toUpperCase();
  return 판부서목록.includes(큰) ? 큰 : null;
}

/** 옛 키(LAB · PATH · SHIFT)를 새 키로 → 새 키나 null. 새 키는 그대로 받는다. PULSE는 글 없이 정할 수 없어 null이다. */
function 옛부서정규화(v) {
  const s = typeof v === 'string' ? v.normalize('NFKC').trim().toUpperCase() : '';
  if (부서들.includes(s)) return s;
  return 옛키바로[s] || null;
}

/** 옛 PULSE 카드의 글 → ARTIST · CONTENTS · MARKETING 가운데 하나로 좁혀지면 그 키, 아니면 null. */
function PULSE좁히기(글) {
  const s = String(글 || '').normalize('NFKC');
  const 맞음 = PULSE갈래.filter((d) => 핵심말[d].test(s));
  return 맞음.length === 1 ? 맞음[0] : null;
}

const 정규식글 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 판부서목록으로 지은 「(ARTIST|…|ALL)」 묶음 글. 판 id · 검수묶음 이름 꼴에 쓴다(손으로 적은 목록을 두지 않는다). */
function 부서아이디정규식({ 옛키 = false } = {}) {
  const 목록 = 옛키 ? [...new Set([...판부서목록, ...옛부서들, '전체'])] : 판부서목록;
  return new RegExp(`(${목록.map(정규식글).join('|')})`);
}

/* ── 0번 동결 차단(frozen_drop) ─────────────────────────────── */

// 두 갈래 모두 뒤에 소프트웨어 말이 붙으면 기기가 아니다(「desk app」 「speaker recognition」 「smart desk booking software」).
const 영어소프트웨어뒤부정 = '(?!\\s+(?:apps?|applications?|software|tools?|services?|sites?|ui|ux|recognition|identification|diarization|booking|notes?|mode)\\b)';
// 장기 하드웨어: 몸을 만들어야 하는 기기 · 가구. 2026-12-01 유호님 결정으로 완전 동결이다.
const 하드웨어식 = new RegExp([
  'AI\\s*집사\\s*(?:기기|로봇|디바이스|단말|하드웨어|스피커)',
  '집사\\s*(?:로봇|기기|디바이스)',
  '탁상(?:형)?\\s*(?:AI\\s*)?(?:기기|로봇|스피커|디바이스|단말|하드웨어)',
  '(?:AI|스마트)\\s*(?:작업\\s*)?책상',
  '(?:AI|스마트)\\s*의자',
  'AI\\s*가구',
  '데스크\\s*(?:하드웨어|기기|로봇|디바이스)',
  '스피커\\s*하드웨어',
  '하드웨어\\s*(?:제작|시제품|양산|생산)',
  '(?:반려|컴패니언)\\s*로봇',
  '\\bAI\\s*butler\\s*(?:device|robot|hardware)',
  // 영어도 한글 「탁상형 AI 스피커 · 기기」와 같이 본다(검수 r5 P1-4: 「A tabletop AI speaker that …」 · Astra r8 P1-2: software 후속 제외).
  `\\b(?:desk|desktop|tabletop|companion)\\s*(?:AI\\s*)?(?:robots?|speakers?|devices?)\\b${영어소프트웨어뒤부정}`,
  `\\b(?:smart|AI)\\s*(?:desk|chair|furniture)s?\\b${영어소프트웨어뒤부정}`,
  '\\bhardware\\s*(?:device|prototype|manufacturing)s?\\b',
].join('|'), 'gi');
// 하드웨어 말 바로 뒤(또는 앞)에 「대신 · 없이 · 말고」가 오면 그 기기를 만들지 않는다는 뜻이다(음성 소프트웨어 문맥에서 흔하다).
// 검수 Astra r3 P1-1: 한국어 기기 부정은 기기 뒤에 붙는다(「스피커 없이」 「기기 대신」 「로봇 말고」 「하드웨어가 아닌/아니다」).
// 검수 Astra r4 P1-2: 영어 기기 뒤의 「without X」는 「X가 없는 기기」라서 기기를 부정하지 않는다(영어 기기 부정은 기기 앞 without · 부정앞식이 맡는다).
// 한국어 명사 바로 뒤의 「없는」(「AI 집사 기기 없는 음성 앱」)은 앞 명사를 부정한다(명사 앞 「앱이 필요 없는 탁상형 AI 스피커」는 부정앞식에 없어 안전하다).
const 부정뒤식 = /^\s*(?:을|를|은|는|이|가)?\s*(?:대신|없이|없는|말고|아닌|아니(?:라|다|고|며|지)?|필요\s*없|만들지\s*않|빼고)/i;
// 명사 앞의 「X 없는 Y」 「X 아닌 Y」는 Y를 꾸밀 뿐 Y를 부정하지 않으므로 영어 전치 부정만 둔다.
// 검수 Astra r5 P1-4: 영어 「X instead of Y」는 Y를 부정한다. 기기 앞의 「instead of (a/an/any/the) <기기>」만 기기를 부정한다(부정뒤식의 영어 instead는 뺐다).
// 검수 Astra r6 P1-3: 공통 영문 제작 동사(부정앞식 · 비교연동앞식의 수식어 제외 · 영어제작식 · 절제작부정식이 함께 쓴다).
const 영어제작동사 = '(?:build|launch|ship|make|making|manufactur|sell|develop|produc|design|creat|releas|prototyp)';
// 검수 Astra r7 P1-2 · r8 P1-1: 영어 기기 대상은 세 갈래다.
// ① 뜻이 또렷한 하드웨어 명사(hardware · device · robot)는 수식어 0~3개.
// ② 다의어 명사(speaker · desk · chair · furniture)는 앞쪽 하드웨어 수식어 1~3개 또는 뒤쪽 「with (a) built-in/integrated/embedded AI」가 붙어야 한다.
const 영어제작대상 = '(?:'
  + '(?:(?:new|custom|dedicated|smart|AI|desk|desktop|tabletop|companion|physical|standing|hardware)\\s+){0,3}(?:hardware|devices?|robots?)\\b' + 영어소프트웨어뒤부정
  + '|(?:(?:new|custom|dedicated|smart|AI|desktop|tabletop|companion|physical|standing|hardware)\\s+){1,3}(?:speakers?|desks?|chairs?|furniture)\\b' + 영어소프트웨어뒤부정
  + '|(?:speakers?|desks?|chairs?|furniture)\\s+with\\s+(?:a\\s+|an\\s+)?(?:built-?in\\s+|integrated\\s+|embedded\\s+)?AI\\b'
  + ')';
// 검수 Astra r6 P1-3: 「instead of a new tabletop AI speaker」처럼 부정 말과 기기명 사이에 관사 · 소유격 · 형용사 최대 3단어를 허용한다(to · 제작 동사 제외).
const 부정앞식 = new RegExp(`(?:\\bwithout|\\binstead\\s+of|\\bno|\\bnot)(?:\\s+(?!${영어제작동사}\\w*\\b|to\\b)[a-z0-9'-]+){0,3}\\s*$`, 'i');
// 휴대폰 · PC 음성 대화 소프트웨어(SHIFT 모티프 음성 창 등). 이것만 있는 글은 동결하지 않는다.
const 음성소프트웨어식 = /음성\s*(?:대화|채팅|인터페이스|입력|창|비서\s*앱)|voice\s*(?:chat|software|interface|assistant\s*app)|\bSTT\b|\bTTS\b|모티프\s*음성|음성\s*(?:소프트웨어|SW|앱)/i;
// 하드웨어 말 곁의 비교 · 연동 표현: 그 기기를 만드는 게 아니라 견주거나 잇는 대상으로 쓴 글이다(「스피커처럼 쓰는 앱」 「스피커와 연동하는 앱」).
const 비교연동식 = /처럼|같은|같이|연동|호환|연결|대신|역할|통해|기반으로|\blike\b|\bcompatible\b|\bintegrat|\bconnect/i;
// 검수 Astra r2 · Fable r2 P2-1: 동결판정의 비교 · 연동 예외는 기기 말이 비교 · 연동의 대상(목적어 · 부사어)일 때만 둔다.
// 한글은 기기 말 바로 뒤에 붙은 비교 · 연동 말(「스피커와 연동하는 앱」 「스피커처럼 쓰는 앱」), 영어는 기기 말 바로 앞의 like · compatible with …만 본다.
// 「앱과 연동하는 AI 집사 로봇」 「앱 연동 탁상형 AI 스피커」처럼 연동이 기기 앞에 붙어 기기 자체가 제품인 글은 예외가 아니다.
const 비교연동뒤식 = /^\s*(?:처럼|(?:와|과)?\s*(?:같은|같이)|(?:와|과)\s*(?:연동|호환)|(?:에|을|를|와|과)\s*연결|(?:을|를|의)?\s*(?:대신|역할|통해)|기반으로)/;
// 검수 Fable r3 P2: 「like a companion robot」처럼 관사가 끼어도 본다(앞 창은 같은 줄 안 28자).
// 검수 Astra r5 P1-5: 연동 동사와 기기명 사이의 짧은 영문 수식어(관사 · 소유격 · 형용사 최대 3단어, 제작 동사 제외)를 허용하고 앞 창을 48자로 넓혔다.
// 검수 Astra r6 P1-4: 「would like to design …」의 의향 표현 like to는 비교가 아니다. 허용 수식어에서도 to · 제작 동사를 뺀다.
const 비교연동앞식 = new RegExp(`(?:\\blike\\b(?!\\s+to\\b)|\\bcompatible\\s+with\\b|\\bintegrat\\w*\\s+with\\b|\\bconnect\\w*\\s+to\\b)(?:\\s+(?!${영어제작동사}\\w*\\b|to\\b)[a-z0-9'-]+){0,3}\\s*$`, 'i');
const 앞창길이 = 48;
// 소프트웨어 맥락: 음성 소프트웨어이거나 앱 · 소프트웨어 · PC · 모바일 · 웹을 만드는 글.
const 소프트웨어맥락식 = /앱|어플|소프트웨어|\bSW\b|\bPC\b|모바일|휴대폰|\b웹|웹\s*(?:서비스|사이트|앱)|\bapp\b|\bsoftware\b|\bmobile\b|\bweb\b/i;
// 하드웨어 자체를 만들거나 내는 뜻이 또렷한 말. 이게 있으면 비교 · 연동 표현이 있어도 동결한다.
// 기기 이름(「AI 집사 기기」 「탁상형 스피커」 「AI 작업 책상」)만으로는 제작 뜻이 아니다. 기기 이름 바로 뒤에 제작 · 출시 말이 붙어야 한다.
// 「앱 개발」 「소프트웨어 개발」은 기기 이름 뒤가 아니므로 걸리지 않는다.
const 제작의도말 = '(?:제작|출시|제조|판매|설계|생산|양산|발매|개발|시제품)';
const 명시제작식 = new RegExp([
  `하드웨어\\s*(?:을|를)?\\s*${제작의도말}`,
  `(?:기기|디바이스|단말|스피커|로봇|책상|의자|가구)\\s*(?:을|를|의|도)?\\s*${제작의도말}`,
  '전용\\s*(?:AI\\s*)?(?:기기|디바이스|단말|스피커|하드웨어|로봇)',
  '자체\\s*(?:AI\\s*)?(?:기기|디바이스|단말|하드웨어|스피커|로봇)',
  '\\b(?:build|launch|ship|manufactur|sell)\\w*\\s+(?:a\\s+|our\\s+own\\s+)?(?:hardware|device|robot)',
].join('|'), 'i');

// 절 단위 판정(검수 r3 P2-2): 「기기와 연동하는 앱을 만들고 기기도 함께 만든다」처럼 뒤 절에서 기기 자체를 만드는 뜻을 놓치지 않고,
// 「전용 스피커와 연동하는 앱 개발」처럼 전용 기기를 잇는 대상으로만 말한 글은 동결하지 않는다.
// 줄바꿈 · 문장 끝 구두점도 절을 가른다(검수 Fable P1-1: 「스피커를 만들지 않는다. 대신 로봇을 출시한다」의 뒤 문장을 앞 문장의 부정이 덮지 않게).
const 절나눔식 = /\r?\n|[.!?。]|[,，、·;]|\s및\s|그리고|하고\s|고\s|며\s|면서\s/;
const 하드웨어명사 = '(?:하드웨어|기기|디바이스|단말|스피커|로봇|책상|의자|가구)';
// 하드웨어 이름 바로 뒤(조사 · 「함께 · 직접」 정도만 끼어)에 제작 · 출시 · 만들기 말이 붙은 자리. 「앱 개발」 「음성 앱을 만들」은 이름이 기기가 아니라 걸리지 않는다.
const 절제작식 = new RegExp(`${하드웨어명사}\\s*(?:을|를|은|는|도|의|까지|부터)?\\s*(?:(?:함께|직접|같이|따로|새로|자체로?)\\s*)?(?:${제작의도말.slice(3, -1)}|만들|만든|만드|내놓|선보)`, 'g');
const 전용기기식 = /(?:전용|자체)\s*(?:AI\s*)?(?:기기|디바이스|단말|스피커|하드웨어|로봇)/g;
const 제작부정뒤식 = /^\s*(?:지\s*(?:않|말|마)|ㄹ?\s*필요\s*(?:없|는\s*없))/;
// 절 안의 제작 부정 표현(검수 r4 P2-2): 「We do not build a robot」 「양산은 하지 않는다」처럼 그 절이 하드웨어를 만들지 않는다고 말하면 제작 뜻이 아니다.
const 절제작부정식 = new RegExp([
  // 검수 r5 P1-4: 「앱 없이 작동하는 AI 스피커 출시」 「충전하지 않고 쓰는 기기」 「does not need a smartphone」 같은 하드웨어와 무관한 부정은 빼고,
  // 하드웨어를 만들거나 내는 일 자체를 부정하는 말만 잡는다.
  // 검수 Fable P1-1: 하드웨어 명사 바로 뒤의 맨 「없이 · 제외 · 아님」(「별도 기기 없이 작동하는 …」)은 제작 행위의 부정이 아니라서 뺐다.
  // 그런 말은 그 하드웨어 말 하나에만 부정뒤식으로 걸리고, 같은 절의 다른 하드웨어 제작 · 출시는 그대로 본다.
  // 검수 Astra r6 P1-3: 공통 제작 동사(design · create · release · prototype 포함)와 선택 수식어(new · custom · dedicated …) 최대 3단어.
  // 검수 Astra r7 P2: 「instead of building a tabletop AI speaker」도 제작 부정이다. 대상은 영어제작대상(다의어 명사는 하드웨어 수식어 필수).
  `\\b(?:do\\s+not|don['’]t|does\\s+not|doesn['’]t|did\\s+not|didn['’]t|will\\s+not|won['’]t|never|not|without|instead\\s+of)\\s+${영어제작동사}\\w*\\s+(?:a\\s+|an\\s+|any\\s+|the\\s+|our\\s+own\\s+)?${영어제작대상}`,
  '(?:(?:AI\\s*)?(?:집사\\s*)?(?:전용\\s*)?(?:하드웨어|기기|디바이스|단말|스피커|로봇|책상|의자|가구|시제품)(?:\\s+(?:시제품|기기|하드웨어|로봇|스피커))?)\\s*(?:을|를|은|는|도|의)?\\s*(?:(?:직접|따로|함께|자체로?)\\s*)?(?:(?:제작|출시|제조|판매|설계|생산|양산|발매|개발)\\s*(?:을|를|은|는|도)?\\s*(?:하지\\s*않|안\\s*함|안\\s*하|안\\s*한|제외|아님|안함|않음|없음|없이)|만들지\\s*않|안\\s*만[들드든]|안만[들드든]|내놓지\\s*않|선보이지\\s*않|(?:제작|양산|출시|제조|판매|개발|생산|설계)하지\\s*(?:않|말|못))',
].join('|'), 'i');
const 절제작부정모두식 = new RegExp(절제작부정식.source, 'gi');
/** 글 → 제작 부정 표현 매치의 [시작, 끝) 범위들. 부정은 절 전체가 아니라 그 부정이 가리키는 하드웨어 매치에만 건다(검수 Fable P1-1). */
const 제작부정범위들 = (글) => [...String(글).matchAll(절제작부정모두식)].map((m) => [m.index, m.index + m[0].length]);
/** 매치 [i, i+n)이 부정 범위 하나라도와 겹치나. */
const 범위겹침 = (범위, i, n) => 범위.some(([a, b]) => i < b && i + Math.max(1, n) > a);
// 검수 Astra r6 P1-4: 「We would like to design a tabletop AI speaker」도 제작 의도다(공통 제작 동사 + 선택 수식어 + speaker · desk · chair · furniture).
const 영어제작식 = new RegExp(`\\b${영어제작동사}\\w*\\s+(?:a\\s+|an\\s+|the\\s+|our\\s+own\\s+)?${영어제작대상}`, 'gi');
/** 절 하나 → 하드웨어 자체를 만들거나 내는 뜻이면 그 맞은 말, 아니면 null. */
function 절제작말(절) {
  const 부정범위 = 제작부정범위들(절);
  const 앞뒤 = (m) => [절.slice(Math.max(0, m.index - 10), m.index), 절.slice(m.index + m[0].length, m.index + m[0].length + 16)];
  for (const m of 절.matchAll(절제작식)) {
    if (범위겹침(부정범위, m.index, m[0].length)) continue;
    const [앞, 뒤] = 앞뒤(m);
    if (부정앞식.test(앞) || 제작부정뒤식.test(뒤) || 부정뒤식.test(뒤)) continue;
    return m[0];
  }
  for (const m of 절.matchAll(전용기기식)) {
    if (범위겹침(부정범위, m.index, m[0].length)) continue;
    const [앞, 뒤] = 앞뒤(m);
    if (부정앞식.test(앞) || 부정뒤식.test(뒤)) continue;
    // 「전용 스피커와 연동하는 앱」: 전용 기기를 잇거나 견주는 대상으로만 말했으면 만드는 뜻이 아니다.
    if (비교연동식.test(뒤) && (음성소프트웨어식.test(절) || 소프트웨어맥락식.test(절))) continue;
    return m[0];
  }
  for (const m of 절.matchAll(영어제작식)) {
    if (범위겹침(부정범위, m.index, m[0].length)) continue;
    const [앞, 뒤] = 앞뒤(m);
    if (부정앞식.test(앞) || 제작부정뒤식.test(뒤) || 부정뒤식.test(뒤)) continue;
    return m[0];
  }
  return null;
}
/** 글 → 절 목록(쉼표 · 가운뎃점 · 및 · 그리고 · -하고 · -고 · -며 · -면서로 나눈다). */
const 절들 = (글) => 글.split(절나눔식).map((x) => x.trim()).filter(Boolean);
/**
 * 글(여럿이면 이어 본다: 제목 · 요약 · 우리에게 …) → { 동결, frozen, 범주, 근거 }. 장기 하드웨어 신호가 있으면 { 동결: true, 범주: 'long_term_hardware', 근거: <맞은 말> }.
 * 휴대폰 · PC 음성 대화 소프트웨어는 하드웨어 말이 없으면 걸리지 않고, 하드웨어 말이 「대신 · 없이」로 지워진 글도 걸리지 않는다.
 * 하드웨어 자체 제작 · 출시 뜻은 절마다 본다: 어느 한 절이라도 기기를 만들면 동결, 모든 절이 연동 · 비교 + 소프트웨어 문맥이면 통과.
 */
function 동결판정(...텍스트들) {
  const 글 = 텍스트들.flat().filter((x) => typeof x === 'string' || typeof x === 'number').map(String).join('\n').normalize('NFKC'); // 제목과 요약이 한 절로 붙지 않게 줄로 잇는다(검수 Fable P1-1)
  const 아님 = { 동결: false, frozen: false, 범주: null, 근거: null };
  if (!글.trim()) return 아님;
  const 걸림 = (말) => ({ 동결: true, frozen: true, 범주: 'long_term_hardware', 근거: String(말).replace(/\s+/g, ' ').trim() });
  const 제작말 = 절들(글).map(절제작말).find(Boolean) || null;
  // 소프트웨어(음성 대화 앱 등)를 만드는 글이고 어느 절에도 하드웨어 자체 제작 · 출시 뜻이 없으면, 비교 · 연동 대상으로 나온 하드웨어 말은 동결 근거가 아니다.
  const 소프트웨어글 = (음성소프트웨어식.test(글) || 소프트웨어맥락식.test(글)) && !제작말;
  const 부정범위 = 제작부정범위들(글);
  for (const m of 글.matchAll(하드웨어식)) {
    if (범위겹침(부정범위, m.index, m[0].length)) continue; // 제작 부정 표현이 가리키는 하드웨어 말만 뺀다(검수 r4 P2-2 · Fable P1-1)
    // 앞 · 뒤 창은 같은 줄 안에서만 자른다(검수 Fable r2 P2-1: 제목 줄의 기기 말이 다음 줄 「앱과 연결해 쓴다」에 기대 풀리지 않게).
    const 끝 = m.index + m[0].length;
    const 줄시작 = 글.lastIndexOf('\n', m.index - 1) + 1;
    const 줄끝위치 = 글.indexOf('\n', 끝);
    const 줄끝 = 줄끝위치 < 0 ? 글.length : 줄끝위치;
    const 뒤 = 글.slice(끝, Math.min(줄끝, 끝 + 16));
    // 검수 Fable r3 P2: 앞 창은 같은 줄 안에서 28자까지 본다(「compatible with 」 16자 + 관사가 잘리지 않게).
    const 앞 = 글.slice(Math.max(줄시작, m.index - 앞창길이), m.index);
    if (부정뒤식.test(뒤) || 부정앞식.test(앞)) continue;
    if (소프트웨어글 && (비교연동뒤식.test(뒤) || 비교연동앞식.test(앞))) continue;
    return 걸림(m[0]);
  }
  // 하드웨어 말이 없어도 어느 절에서 하드웨어 자체 제작 · 출시가 또렷하면(「전용 스피커 출시」 「기기도 함께 만든다」) 동결한다.
  return 제작말 ? 걸림(제작말) : 아님;
}

/** 본문 구두점은 남기고 URL을 공백으로 바꾼다. */
function 주소떼기(글) {
  const 주소시작 = /https?:\/\//gi;
  let 결과 = '', 남긴위치 = 0;
  for (let 찾음; (찾음 = 주소시작.exec(글));) {
    const 본체시작 = 주소시작.lastIndex;
    let 끝 = 본체시작, 괄호 = 0, 각괄호 = 0;
    while (끝 < 글.length) {
      const 문자 = 글[끝];
      if (/[\s"'`<>」』）·]/.test(문자)) break;
      if ((문자 === ')' && 괄호 === 0) || (문자 === ']' && 각괄호 === 0)) break;
      if (문자 === '(') 괄호 += 1;
      if (문자 === ')') 괄호 -= 1;
      if (문자 === '[') 각괄호 += 1;
      if (문자 === ']') 각괄호 -= 1;
      끝 += 1;
    }
    결과 += 글.slice(남긴위치, 찾음.index) + ' ';
    주소시작.lastIndex = 끝;
    while (끝 > 본체시작 && /[,.;:!?]/.test(글[끝 - 1])) 끝 -= 1;
    남긴위치 = 끝;
  }
  const 뗀글 = 결과 + 글.slice(남긴위치);
  return 뗀글.trim() ? 뗀글 : '';
}

/** 동결 판정에 넘길 글 모으기: 글 · 수와 중첩 객체 · 배열(분해표의 핵심흐름 · 한계 · 바꿀곳 · {값} …)의 모든 글을 깊이 모은다. */
function 동결글모으기(...값들) {
  const 모음 = [];
  const 걷기 = (v, 깊이) => {
    if (깊이 > 8 || v == null) return;
    if (typeof v === 'string' || typeof v === 'number') {
      const 글 = 주소떼기(String(v));
      if (글.trim()) 모음.push(글);
      return;
    }
    if (Array.isArray(v)) { for (const x of v.slice(0, 200)) 걷기(x, 깊이 + 1); return; }
    if (typeof v === 'object') {
      for (const x of Object.values(v).slice(0, 200)) 걷기(x, 깊이 + 1);
    }
  };
  for (const v of 값들) 걷기(v, 0);
  return 모음;
}
/** 스냅샷 항목이 동결인가: 제목 · 요약 · 우리에게와 분해표(teardown)의 모든 중첩 글. */
const 항목동결 = (item) => 동결판정(동결글모으기(item?.title, item?.summary, item?.whyUs, item?.teardown)).동결;
/** 수집함 줄이 동결인가: 제목 · 칭찬 · 시험과 분해표의 모든 중첩 글(핵심흐름 · 한계주의 …). */
const 줄동결 = (o) => (o && typeof o === 'object' ? 동결판정(동결글모으기(o.제목, o.칭찬, o.시험, o.분해표)).동결 : false);

module.exports = {
  수집전용부서들, 수집전용부서인가,
  부서들, 내부키, 판부서목록, 옛부서들, 한글이름, 줄기목록, 옛키바로, PULSE갈래, 핵심말,
  부서정규화, 옛부서정규화, PULSE좁히기, 부서아이디정규식, 동결판정, 음성소프트웨어식, 비교연동식, 비교연동뒤식, 비교연동앞식, 명시제작식, 주소떼기, 동결글모으기, 항목동결, 줄동결, 절제작말, 절제작부정식,
};
