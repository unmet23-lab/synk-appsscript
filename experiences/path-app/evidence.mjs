// 물어보기의 「공식 자료에서 찾기」(설계 4절, 6절). 앱이 AI에게 근거로 주는 묶음(ask-sources: 낡은 항목은 빠진다)의 문장에서
// 질문에 닿는 줄을 찾는다. 받아 둔 자료 안에서만 찾고 쓴 글은 어디에도 보내지 않는다(서버 호출이 늘지 않는다).
// 문장은 고쳐 쓰지 않고 그대로 보인다. 다만 「무슨 서류 내요?」에는 서류 이름을 내는 때마다 모아 보인다(paperList).
// 여권번호 같은 번호는 공개 앱의 물어보기와 같은 함수(maskAsk)로 가린 뒤에 찾고 남긴다. 창, DOM, 저장소를 쓰지 않는 순수 함수다.
//
// 2026-12-26에 셈을 새로 지었다. 앞 셈은 「언제, 어디서, 신청」 같은 묻는 말과 곁말을 주제처럼 세어, 비자 신청을 물으면 장학금 접수 줄을,
// 「몇 급이 필요해요」에 「없어도」가 든 아무 줄을 첫 답으로 냈다. 지금은 이렇게 센다.
//  1. 물음을 주제어(무엇을)와 묻는 꼴(asks: 언제, 까지, 얼마, 걸려요, 어디, 어떻게)로 나눈다. 꼴은 맞는 줄을 앞세울 뿐, 꼴만 맞은 줄은 답이 아니다.
//  2. 주제어는 드물수록 무겁다. 신청, 한국, 학생처럼 흔한 말(soft)은 가볍게 세고, 자료에 없는 낱말은 모르는 것을 물었다는 표시로 남겨 억지 답을 막는다.
//  3. 줄을 문장으로 나눠 가장 잘 맞는 문장으로 잰다. 낱말이 같은 문장에 모일수록 높고, 제목에만 있으면 낮다.
//  4. 어느 과정, 어느 비자, 어느 나라의 이야기인지가 물음과 엇갈리면 깎고, 지난 날짜는 뒤로 보낸다. PATH에 없는 대학이면 없다고 먼저 말한다.
// 물음마다 따로 맞추지 않는다. 틀린 답을 고칠 때는 갈래(사전의 한 칸이나 무게 하나)로 고치고 evidence.test.mjs의 물음 묶음으로 다시 잰다.
import { buildAskSources } from './ask-sources.mjs';
import { maskAsk, MASK_TOKEN } from './ask-shape.mjs';
import { financeRule } from './study-data.mjs';
import { splitProgramName } from './home-feed.mjs';

const tidy = (s) => String(s ?? '').replace(/\s·\s/g, ', ');

/** 곱하는 무게. 1보다 작으면 깎고 크면 앞세운다. */
const W = {
  soft: 0.6, unknown: 2.5, reach: 0.34, // 흔한 말, 자료에 없는 낱말, 주제어를 적어도 이만큼은 덮어야 답이다
  line: 0.7, title: 0.45, titled: 0.75, label: 1.15, adjacent: 1.15, cover: 0.3, length: 0.2, // 같은 줄의 딴 문장, 제목, 주제를 모두 담은 제목, 「면접:」 같은 이름표, 이어진 두 낱말, 덮은 몫, 긴 문장
  noShape: 0.45, noSureShape: 0.3, shapeLine: 0.7, // 묻는 꼴이 없는 문장, 걸리는 날을 물었는데 날수가 없는 문장, 꼴이 딴 문장에 있는 줄
  past: 0.7, ended: 0.95, pastPost: 0.7, closedPost: 0.85, otherEvent: 0.6, otherLabel: 0.85, // 날짜를 물었을 때: 지난 문장, 「끝났어요」라고 알리는 문장, 다 지난 글, 끝난 접수 글, 딴 일의 날짜, 「면접:」처럼 딴 일의 이름표가 붙은 문장
  nameLine: 0.55, headLine: 0.65, originLine: 0.4, repeated: 0.7, order: 0.06, missing: 0.75, // 서류 이름 줄, 글 제목 줄, 출처 줄, 되풀이 문장, 글의 뒤 줄, 같은 글의 딴 줄보다 주제어를 덜 담은 줄
  focus: 2, offFocus: 0.2, offShared: 0.7, chosen: 1.4, otherProgram: 0.4, otherLevel: 0.5, // 이름을 댄 과정, 딴 과정, 과정과 상관없는 글, 고른 과정, 고르지 않은 과정, 단계(어학당, 학부)가 다른 과정
  news: 0.8, help: 0.5, rule: 0.5, moneyRule: 1.2, myRule: 1.8, myVisaRule: 1.3, otherAreaRule: 0.8, noRegion: 0.8, // 소식, 도움말, 잔고 규칙(주제가 아닐 때, 과정을 안 골랐을 때, 고른 과정의 것, 같은 비자의 것, 딴 지역 것, PATH 대학이 없는 지역 것)
  listed: 1.25, doc: 0.8, notPaper: 0.5, otherVisa: 0.6, otherScope: 0.65, otherCountry: 0.4, noName: 0.5, blank: 0.6, // 서류 이름을 모은 줄, 이름을 대지 않은 서류, 서류 물음이 아닐 때의 서류, 딴 비자, 묻지 않은 갈래(GKS, F 계열), 딴 나라 시험, 콕 집은 이름이 없는 줄, 고르지 않은 과정의 「알 수 없어요」
  theme: 0.8, docTheme: 0.3, floor: 0.4, ratio: 0.45, ownRatio: 0.3 // 글의 주제가 물음의 주제일 때, 서류에서 같을 때, 첫 답이 넘어야 할 점수, 첫 답에 견준 나머지 답의 문턱, 고른 과정의 줄에 남겨 주는 문턱
};
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';

// 말마다 다른 것. 자료 문장은 바꾸지 않고 물음을 읽는 데만 쓴다.
//  stop, verb: 주제가 아닌 곁말과 움직씨 / soft: 흔한 말 / syn: 묻는 말과 자료의 말을 잇는 짝 / phrase: 찾기 전에 다듬는 말
//  asks: 묻는 꼴(ask)과 그 답이 되는 문장(is), 날짜 물음(day), 꼭 있어야 하는 꼴(sure) / act, event, exam: 날짜가 붙는 일
//  other: PATH에 없을 수 있는 대학 이름 / scope: 묻지 않았으면 뒤로 보낼 갈래 / entity: 콕 집은 이름 / papers, docs: 서류 물음 / which: 무엇인지 묻는 말 / intake: 원서 접수 기간 줄 / blank: 값을 모른다는 문장
const KO = {
  stop: new Set(['이', '그', '저', '이거', '과정', '대학', '좀', '제가', '저는', '내가', '나는', '저희', '우리', '수', '할', '하는', '되는', '뭐', '무엇', '방법', '다음', '꼭', '지금', '현재', '날짜', '일정', '기간', '기한', '몇', '안내', '정보', '내용', '관련', '설명', '조건', '정도', '보통', '혹시', '제일', '가장', '미리', '먼저', '바로', '따로', '같이', '그냥', '진짜', '정말', '최대', '최소', '올해', '내년', '작년', '이번', '경우', '사람', '가능', '시기', '아들', '딸', '아이', '자녀', '동생', '친구', '엄마', '아빠', '학기', '때', '같은', '자격', '무슨', '어느', '아니', '아니면', '아닌', '근데', '그런데', '그럼', '그러면', '그리고', '만약', '만약에', '얼마나', '오래', '동안', '총', '모두', '전부', '전체', '이제', '아직', '이미', '일단', '여기', '거기']),
  verb: /^(하는|하고|해서|되는|되요|됩|될|보는|보고(?!서)|인가|이에|예요|이예|에요|입니|합니|에서|으로|까지|부터|가고|가서|그래|그러|걸려|걸리|걸릴|기다려|기다리|기다릴|알려|알고|알아|싶|가요|가야|가면|가나|가려|가는|가서|하나요|하려|하러|해야|해도|해요|했|할까|될까|되나|되면|돼|있어|있나|있는|있을|있다|써야|써도|쓰나|주세요|주나|주는|준다|줘|궁금|부탁|가능|언제|며칠|몇|얼마|어디|어떤|어떻|나와|나오|나온|나올|나서|받|봐|보나|보려|볼|보낼|보내|내야|내나|내려|내면|내요|낼|만들|만드|끝나|바꾸|바꿀|바꿔|바뀌|맞는|맞나|올라가|들어가|들어갈|들어갔|살다|살고|떼|때면|넣|괜찮|모르)/,
  soft: /^앱$|^붙음$|^\d급$|^(신청|접수|확인|제출|발급|예약|취소|시작|조회|준비|필요|사용|문의|등록|지원|방문)(?=$|하|해|받|되|돼|할|했)|^(한국|몽골|유학|유학생|학생|외국인|국내|학교|울란바토르|외국|해외)$/,
  syn: {
    한국어: ['한국어', 'TOPIK'], 토픽: ['TOPIK'], topik: ['TOPIK'], 급수: ['한국어 성적', 'TOPIK'], 없이: ['없어도', '필수가 아니', '몰라도'], 없이도: ['없어도', '필수가 아니', '몰라도'], 필요: ['필요', '필수', '없어도'],
    돈: ['잔고', '금액', '돈'], 통장: ['통장', '계좌', '잔고'], 잔고증명서: ['잔고증명서', '잔고 증명'], 비용: ['비용', '등록금', '수업료'], 등록금: ['등록금', '수업료', '수강료'], 학비: ['등록금', '수업료', '수강료'], 수업료: ['수업료', '등록금', '수강료'], 기숙사비: ['기숙사'], 장학금: ['장학금', '장학생'], 생활비: ['생활비', '학업장려금'],
    졸업증명서: ['졸업(예정)증명서', '졸업증명서', /학력 ?인증(?! 안내)/], 성적증명서: ['성적증명서'], 성적: [/성적(?!표|증명)/], 온라인: ['온라인', '화상'], 성적표: ['성적표', '성적증명서', '성적 발표', '시험 성적', 'TOPIK 성적'],
    비자: ['비자', 'D-2', 'D-4'], 신청: [/(^|[^리])신청/, '접수'], 마감: ['마감', '접수'], 원서: [/원서(?!를 낸|와 함께)/, '온라인으로 접수', '접수 방법', '우편이나 방문'], 외국: ['외국에'],
    합격자: ['합격자', '합격 발표'], 결과: ['결과', '발표', '성적이 나', '심사 기간'], 개강: ['개강', '수업 시작', '수업은'], 수업: ['수업 시작', '수업은', '수업을', '개강'], 대학전형: ['대학 전형'], 신입생: [/신입(생|학)/],
    알바: ['아르바이트', '시간제', '일할 수'], 아르바이트: ['아르바이트', '시간제', '일할 수'], 취직: ['취업', '일자리', '구직'], 비회원: ['비회원', '회원가입을 하지 않'], 이메일: ['이메일', '@'], 연락처: [/\d{3,4}-\d{4}|1345/, '@', '요강 문의처'], 전화번호: [/\d{3,4}-\d{4}|1345/, '요강 문의처'], 인터넷: ['온라인'], 지우: ['지우', '지워', '삭제'], 삭제: ['삭제', '지우', '지워'], 탈퇴: ['계정을 삭제', '계정 삭제', '계정 지우기'], 대신: ['다른 사람', '대리'], 대리신청: ['다른 사람', '대리'], 환불: ['환불', '돌려'], 복사본: ['사본'], 나이: ['나이', '세 미만', '이후 출생'], 붙음: ['합격'], 다음학기: ['다음 학기', '첫 학기에만', '재학생'],
    비자센터: ['비자센터', '비자신청센터', 'KVAC'], 울란바토르: ['울란바토르', '몽골'], 도착: ['도착', '입국'], 입국: ['입국', '도착'], 일주일: ['일주일', '한 주', '주당', '주중'], 도장: ['도장', '허가'], 유학원: ['유학원', '등록한 업체'], 브로커: ['유학원', '등록한 업체', '제3자'], 사기: ['사기', '믿지', '보장할 수 없'],
  },
  phrase: [
    [/날자/g, '날짜'], [/(나이|연령)\s*제한/g, '나이'], [/2\s*학기|(다음|둘째)\s*학기/g, '다음학기'], [/붙었(어요|는데|습니다)?|붙으면|붙은/g, ' 붙음 '], [/대신(?=.{0,20}(신청|접수|가서|가도|제출|낼|내도))/g, '대리신청'], [/합격\s*발표일?/g, '합격 발표'], [/(성적|결과)발표/g, '$1 발표'], [/(접수|시험|마감|개강|면접|신청)일(?=\s|$|은|이|을|도)/g, '$1 날짜'], [/(시험|비자|외국인|원서|서류)(접수|신청|등록)(?=\s|$|은|을|하|일)/g, (m, a, b) => (m.startsWith('외국인등록') ? m : `${a} ${b}`)],
    [/비자가?\s*(나왔는지|나온지|나왔나)/g, '비자 결과 $1'], [/(토픽|TOPIK)?\s*몇\s*급[이을은]?(?=\s|$)/gi, ' 급수'], [/대학\s+전형/g, '대학전형'], [/유효\s*기간/g, '유효'], [/(한국어|한국말|영어|말|토픽|TOPIK|급)(을|를|은|는|도)?\s*(잘\s*|전혀\s*|하나도\s*|아예\s*)*(못\s*해도|못\s*하는데|못\s*하면|몰라도|모르는데|없어도|없는데)/g, '$1 없이'], [/믿어도|믿을\s*(만|수)|사기인가|사기예요|사기인지|가짜/g, ' 사기 '],
  ],
  asks: [
    { ask: /걸려|걸리|걸릴|기다려|기다리|기다릴/, is: /걸려|걸리|심사 기간은/, sure: true },
    { ask: /까지|마감|기한|이내|안에/, is: /까지|안에|마감|기한/, day: true },
    { ask: /나와|나오|나온|나올|받아요|받나요|받을/, is: /나와|나오|발표(?!일로부터)|심사 기간은|알려 줘|(?<!깎아 )줘요|받을 수/, says: ['나와', '나오'] },
    { ask: /언제|며칠|날짜|일정|기간|부터|[가-힣]일$/, is: /\d\s?월|\d\s?일|\d{4}-\d{2}/, day: true },
    { ask: /얼마(?!나?\s*(더\s*)?(걸|기다|오래|자주|있을|머|동안))|몇 ?원|금액/, is: /\d원|\d[만억] ?원|무료|알 수 없|없어요/ },
    { ask: /얼마나?\s*(더\s*)?(오래|있을|머|동안)|몇\s*(년|개월|달|주|시간)/, is: /\d+\s?(년|개월|달|주|시간)(?!\s?\d)/ },
    { ask: /어디|곳/, is: /에서만|[^월]에서 .{0,14}(접수|신청|받|구|내|이체|볼|봐|발급)|누리집|KVAC(에|로)|관서|창구|topik\.mn|@|병원|보낼 곳|구하는 곳|온라인으로|우편|방문(과|으로)|대학에 내/ },
    { ask: /필요|급수|조건|자격/, is: /필요|필수|없어도|이상|미만|조건은 없|받아야/ },
    { ask: /어떻게|방법|하려면/, is: /직접|온라인|방문|이메일로|누리집|통해|로그인|누르|눌러|올려|올린|동영상|전화|없이/ },
  ],
  event: /접수|시험|발표|개강|면접/,
  past: /(이었|였|지났)어요/, done: /끝났어요/, blank: /알 수 없/,
  trim(w) {
    const cut = (s, re) => s.replace(re, (m) => (m.length === 1 && s.length < 3 && !Object.hasOwn(KO.syn, s.slice(0, -1)) ? m : ''));
    w = cut(w, /(하려면|하려고|하러|하고|해서|하면|해야|어야|아야|하나요|되나요|있나요|인가요|해요|돼요|봐요|내요|나요|어요|아요|에요|예요|으면|면)$/);
    return cut(w, /(에서는|에서|으로는|으로|에게|까지|부터|이랑|은|는|이|가|을|를|에|의|로|와|과|도|만|랑)$/) || w;
  },
  stem: (w) => (w.length === 2 && /[은는이가을를에의도만과와로]$/.test(w) ? w[0] : ''), // 「딸이」의 「딸」
  noun: /^([가-힣]{2,}?)(하|해|했|할|한|되|돼|됐|된|될|받|시켜)/, entity: /^(kvac|비자센터|gks|topik|토픽|d-?\d+|e-7|uway|사기|지우|삭제|탈퇴|환불|대리신청)$/i, scam: ' 사기 주의',
  loose: /.{2,}(요|까|죠|데|서|고|면|자|(하|되|있|없|려|가|오|보|주|쓰|내|던)(는|은)|던|냐고|래요|다고|라고|해도|지만|거나|다가|도록|네|면서|때|한지|는지)$/, count: /^\d+[.\d]*(%|점|살|년|월|일|명|번|시간|개월|학년|만원|원|주)/, least: (n) => Math.max(2, Math.ceil(n / 2)),
  branch: /^(한국어)?학당$|^학부|^신입학?$|^신입생$|^어학$|^어학당$|^(한국)?어학?연수$|^한국어연수|^석사$|^박사$/,
  lang: /어학|학당|연수(?!비)|교육센터/, not: /[^\s]+\s*말고/g, ug: /학부|신입|대학교? (입학|졸업)/, gr: /대학원|석사|박사/, d2: /D-?2|학부|신입|대학원|석사|박사/i, d4: /D-?4|어학|학당|연수(?!비)/i,
  self: /이\s*(과정|대학|학교)|여기/, across: /있나요|어느|어떤 (과정|대학)/,
  other: /(?<![가-힣])(?!몽골|한국|외국|국립|사립|지방|일반|전문|같은|다른)[가-힣]{2,}대학교|(?<![가-힣])(서울|고려|연세|성균관|한양|경희|중앙|이화여|부산|경북|충남|충북|전남|강원|제주|인하|아주|건국|동국|홍익|국민|숭실|세종|단국|가천|선문|우석|우송|호남|조선|계명|영남|동아|한국외|숙명여|서강|경기|명지|상명|광운|삼육|가톨릭|순천향|공주|한남|배재|군산|목포|호원|예원예술)대(?![가-힣]*사관)|카이스트|KAIST|포스텍/g,
  inKorea: /한국에서.{0,16}(토픽|TOPIK|시험)|한국\s*(토픽|TOPIK|시험)|국내\s*(토픽|TOPIK|시험|접수)/i, mongolia: /몽골/,
  scope: [[/GKS/, /GKS|장학|정부/i], [/^한국에서 보는/, /한국|국내|110/], [/면제 계획/, /면제|4급/], [/F 계열|사증발급인정서/, /F-?\d|F 계열|인정서|결혼/]],
  papers: /서류|증명|여권|사본|원본|사진|신청서|번역|공증|아포스티유|진단서|통장|잔고|예치|소개서|계획서|추천서|가족|등록증|확인서|내요|내야|내나|내면|제출/,
  words: ['언제', '얼마', '어디', '며칠', '무슨', '무엇', '어떻게', '조건', '필요', '가능', '서류', '까지', '부터', '한국', '몽골', '유학생', '학부', '어학당', '원서', '접수', '신청', '합격', '발표', '날짜', '일정'],
  act: /^(접수|발표|결과|면접|개강|성적)$/, exam: /^시험$/, degree: /^(학부|대학원|석사|박사)$/,
  docs: /서류|준비물|준비할 것|챙길 것/, which: /무슨|무엇|뭐|뭘|어떤|목록/, intake: /원서 접수: \d/, korea: /한국/, who: '해당자: ', group: (s) => s.replace(/내요\.$/, '내는 서류'), someone: (s) => `${s} 내는 서류`, list: '서류 신청 지원 접수 준비 제출 필요 서류 목록',
  selfWord: '이 과정', masked: '[가린 번호]', name: /^서류: /, avg: 45, gap: 6, visa: '비자', contact: /(전화|연락처|문의처|이메일|메일)(\s*(번호|주소))?(은|는|이|가|을|를|도|좀)?\s*(뭐|무엇|몇|알려|알고|어디|어떻|주세|있|찾|궁금|$)|문의.{0,4}(어디|어떻|누구)/, office: /입학|원서|국제|모집|행정실/, reach: ['문의처:'], tail: ' · ',
};
const EN = {
  en: true,
  stop: new Set(['the', 'a', 'an', 'wait', 'waiting', 'is', 'are', 'am', 'was', 'were', 'do', 'does', 'did', 'i', 'my', 'me', 'to', 'of', 'for', 'in', 'on', 'at', 'how', 'what', 'when', 'where', 'which', 'who',
    'can', 'could', 'need', 'needs', 'this', 'that', 'it', 'its', 'with', 'and', 'or', 'be', 'have', 'has', 'much', 'many', 'about', 'should', 'there', 'any', 'will', 'would', 'if', 'from',
    'by', 'as', 'get', 'getting', 'your', 'you', 'program', 'programme', 'course', 'school', 'university', 'uni', 'college', 'please', 'national', 'take', 'taking', 'come', 'comes', 'out', 'go', 'make', 'find', 'know', 'want', 'wants', 'send', 'next', 'long', 'date', 'dates', 'period', 'open', 'trust', 'announced', 'must', 'not',
    'son', 'daughter', 'child', 'someone', 'enter', 'new', 'one', 'two', 'last', 'first', 'time', 'year', 'years', 'month', 'months', 'ago', 'before', 'after', 'during', 'right', 'away', 'just', 'still', 'also', 'so', 'he', 'she', 'they', 'their', 'our', 'we', 'us', 'into', 'up', 'happens', 'give', 'having', 'be', 'fall', 'spring', 'accepted', 'got', 'lives', 'live', 'keep', 'him', 'his', 'her', 'them', 'recent', 'already', 'some', 'every', 'all', 'most', 'best', 'cheap', 'hard', 'like']),
  verb: /^$/,
  soft: /^(apply|application|check|submit|register|registration|book|booking|appointment|issue|start|cancel|contact|app|outside|deadline|requirement|require|required|korea|mongolia|mongolian|student|study|international|abroad|visit|ulaanbaatar)$/,
  syn: {
    korean: ['korean', 'topik'], topik: ['topik'], level: ['topik', 'level'], 'korean-level': ['topik', 'korean test score'], cost: ['tuition', 'fee', /₩\s?\d/], costs: ['tuition', 'fee', /₩\s?\d/], money: ['balance', 'proof of funds', /₩\s?\d/],
    fee: ['fee', 'tuition'], fees: ['fee', 'tuition'], tuition: ['tuition'], visa: ['visa', 'd-2', 'd-4'], deadline: ['deadline', 'until', 'closed', 'within', /\d{4}-\d{2}-\d{2} to \d/],
    diploma: ['diploma', 'graduation'], 'graduation-certificate': ['graduation certificate', 'diploma'], graduation: ['graduation'], transcript: ['transcript'], bank: ['bank', 'balance', 'proof of funds'], account: ['account', 'balance'], balance: ['balance', 'proof of funds'], exam: ['test', 'exam'], test: ['test', 'exam'], ulaanbaatar: ['ulaanbaatar', 'mongolia'],
    without: ['not required', 'without'], required: ['required', 'must'], abroad: ['abroad', 'overseas', 'outside korea'], phone: ['phone'], 'phone-number': [/\d{3,4}-\d{4}|\b1345\b/], 'email-address': ['@'], scam: ['scam', 'guarantee'], legitimate: ['scam', 'legitimate'], legit: ['scam'], fake: ['scam', 'false'], guaranteed: ['guarantee', 'promise'], agency: ['agency', 'agencies'],
    foreigner: ['foreigner', 'foreign resident'], semester: ['semester', 'term', 'classes start'], apply: [/appl(y|ication)/], application: [/appl(y|ication)/], dormitory: ['dorm'], 'university-track': ['university track'], delete: ['delet', 'erase'], admission: ['admission', 'admitted', 'applying'],
    registration: [/\bregist(er|ration)/], register: [/\bregist(er|ration)/], work: [/\bwork(s|ing)?\b/, 'job'],
    scholarship: ['scholar'], age: [/under \d\d/, 'born on'], gpa: ['gpa', 'grades', 'average of'], proxy: ['agency', 'applying for you'], 'next-semester': ['next semester', 'entry semester', 'current students'], graduated: ['graduat'], graduate: ['graduat'], graduating: ['graduat'], mongolian: ['mongolia'], online: ['online', 'video'],
    'uni-application': ['apply online', 'ways to submit', 'by post or in person', /round \d applications/, /^applications?:/], 'part-time': ['part-time', 'may work', 'can work'],
  },
  phrase: [[/university track/gi, 'university-track'], [/\bage (limit|restriction|requirement)s?\b/gi, 'age'], [/\b(instead of|on behalf of) (him|her|them|me|my \w+)\b/gi, 'proxy'], [/\b(2nd|second|next) (semester|term)\b/gi, 'next-semester'], [/(?<!(visa|gks|topik|test|exam|scholarship) )\bapplication (deadline|period|dates?)/gi, 'uni-application $2'], [/\bgraduate (school|program|degree)/gi, 'master'], [/\bwork permit/gi, 'permission'], [/(graduation|school leaving) (certificate|diploma)|school diploma/gi, 'graduation-certificate'], [/visa (application )?status/gi, 'visa result'], [/\bappl(y|ying|ication)\s+(to|for)\s+(an? |the |my )?admissions?\b/gi, 'uni-application'],
    [/\bappl(y|ying|ication)\s+(to|for)\s+(an? |the |my |your |this )?(?=(universit|school|college|program|course|jeon|jbnu|wonk|wku|jj))/gi, 'uni-application '], [/\badmission application\b/gi, 'uni-application'], [/(phone|telephone) number/gi, 'phone-number'], [/e-?mail address/gi, 'email-address'], [/need (a |any )?topik/gi, 'need korean-level'], [/\b(what|which) topik (level|score)|\btopik level (is |do |does )/gi, ' korean-level '], [/\bpart time\b/gi, 'part-time'], [/alien registration/gi, 'residence card'], [/\bproof of (funds|finances?)\b/gi, 'balance']],
  asks: [
    { ask: /how long (does|do|will|would)(?! (i|we|you|they|students?) have(?! to wait))|\bwait\b|processing time/, is: /takes? (a month|\d+|more|about|up to)|processing period|over a month/, sure: true },
    { ask: /how long (can|may|should|must|is|are|to)|how many (hours|days|weeks|months|years)/, is: /\b(\d+|one|two)[ -](hour|day|week|month|year)s?\b/ },
    { ask: /how (recent|old|fresh)/, is: /within \d+/ },
    { ask: /deadline|until|by when|when should|how long do (i|we|you|they|students?) have(?! to wait)/, is: /deadline|until|within|closed?\b|\bdue\b|must arrive.*\d{4}|by (dec|jan)|\d to \d/, day: true },
    { ask: /come out|results?\b|announced/, is: /announce|results? (are|will|come)|results?:|results \d{4}|check the result/ },
    { ask: /\bwhen\b|\bdates?\b|\bperiod\b/, is: new RegExp(`\\d{4}-\\d{2}|\\b${MONTH} \\d|within \\d+`), day: true },
    { ask: /how much/, is: /₩\s?\d|\bfree\b|not known/ },
    { ask: /\bwhere\b/, is: /only at|\bat (the|kvac|topik)|website|center|\boffice\b|kvac|topik\.mn|@|hospital|online/ },
    { ask: /(?<!when (do|should) (i|we|you|they) )\bneeds?\b|\brequire|\bmust\b|\beligib/, is: /needed|required|\bmust\b|without/ },
    { ask: /how (do|can|to|should)\b/, is: /\b(apply|check|log in|book|online|in person|write to|call|upload|submit|click|go to|press|delete[ds]?|use|yourself|no interview)\b/ },
  ],
  event: /registration|test|results|interview/,
  past: /\b(were|was)\b/, done: /\b(has closed|have closed|closed (at|on))\b/, blank: /not known/,
  trim(w) { w = w.replace(/'s$/, '').replace(/^(submit)t(ed|ing)$|^(book|check|register|track|issue|cancel|contact)(ed|ing)$/, '$1$3').replace(/^track$/, 'check').replace(/^applying$/, 'apply'); return w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w; },
  stem: () => '', noun: /^$/, entity: /^(kvac|gks|topik|d-?\d+|e-7|uway|scam|legit|legitimate|fake|delete|refund|proxy)$/, scam: ' scam alert',
  loose: /^$/, count: /^\d+$/, least: (n) => Math.max(5, Math.ceil(n * 0.6)),
  branch: /^(language|institute|undergraduate|freshm[ae]n|bachelor|degree)$/,
  course: /\b(korean )?language (cent(er|re)s?|institutes?|schools?|courses?|program(me)?s?|training|class(es)?)\b/gi, city: /\b(from .{2,20} to|in|near|around|visit|travel to|go to|move to|live in) jeonju\b(?!\s*(univ|undergrad))/gi, not: /\b(instead of|not) (a |an |the )?d-?\d+( visa)?/gi,
  lang: /language (institute|cent|school|course|program|training|class)|\binstitute\b|korean (course|class|language cent)/, bareLang: /\blanguage\b(?! (requirement|score|test|level|skill))/, ug: /undergrad|bachelor|freshm[ae]n|degree/, gr: /\bgraduate (school|scholar|program|student)|\bmaster|\bph\.?d|doctoral/, d2: /d-?2|undergrad|bachelor|freshm[ae]n|master/, d4: /d-?4|language (institute|cent|school|course|program|training)/,
  self: /\bthis (program|programme|course|school|university)\b|\bhere\b/, across: /\bwhich\b|\bany (program|programme|course|school|university)\b/,
  other: /\b(?!National|Korean|Mongolian|The|My|Your|This|Which|Any|A)[A-Z][a-z]+( National| Women's)? Univ(ersity)?\b|\b(KAIST|Kaist|POSTECH|SNU|SKKU|[Yy]onsei|[Hh]anyang|[Ss]ogang|[Ee]wha|[Kk]onkuk|[Ss]ungkyunkwan|[Ii]nha|[Aa]jou|[Dd]ongguk|[Hh]ongik|[Kk]ookmin|[Kk]yungpook|[Cc]honnam|[Cc]hungnam|[Cc]hungbuk|[Ss]unmoon|[Ww]oosuk|[Ww]oosong|[Kk]eimyung|[Yy]eungnam)\b/g,
  inKorea: /(topik|test|exam).{0,16}\bin korea\b/, mongolia: /mongolia/,
  scope: [[/gks/, /gks|scholar|government/], [/in korea:/, /in korea|110/], [/plan to waive/, /waive|exempt|level 4/], [/f-series|issuance certificate/, /f-?\d|f-series|issuance|spouse/]],
  papers: /document|certificate|transcript|diploma|passport|cop(y|ies)|photo|translat|notar|apostille|balance|deposit|statement|\bform\b|letter|\bcard|submit/,
  words: [], act: /^(registration|register|result|interview|announce|deadline)$/, exam: /^(test|exam)$/, degree: /^(undergraduate|bachelor|master)$/,
  docs: /document|paperwork|\bpapers\b/, which: /\b(what|which|list)\b/, intake: /applications?: \d/, korea: /\bkorea\b/, who: 'Who: ', group: (s) => s.replace(/\.$/, ''), someone: (s) => s, list: 'documents apply application required needed submit prepare document list',
  selfWord: 'this program', masked: '[hidden number]', name: /^document: /, avg: 90, gap: 12, visa: 'visa', contact: /\b(phone-number|phone|email-address|e-?mail|contact)( details?| info(rmation)?)?( of\b| for\b| to\b|$)|how (can|do|to|should) .{0,8}contact/, office: /admission|appl(y|ication)|international|enrol/, reach: ['contact in the guide:'], tail: ': ',
};

const uniKo = (p) => splitProgramName(p).uni.ko;
const uniKey = (p, en) => (en ? splitProgramName(p).uni.en.split(/\s+/)[0].toLowerCase() : `${uniKo(p).slice(0, 2)}대`);
const courseName = (p, en) => splitProgramName(p).name[en ? 'en' : 'ko'];
const fullName = (p, en) => `${splitProgramName(p).uni[en ? 'en' : 'ko']} ${courseName(p, en)}`.trim();
const synOf = (L, w) => (Object.hasOwn(L.syn, w) ? L.syn[w] : null);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hit = (text, set) => set.some((t) => (t instanceof RegExp ? t.test(text) : text.includes(t)));
/** a 바로 뒤(gap 글자 안)에 b가 오는가. 「비자 심사 결과」도 「비자 결과」로 본다. */
function near(s, a, b, gap) {
  for (let i = s.indexOf(a); i >= 0; i = s.indexOf(a, i + 1)) { const j = s.indexOf(b, i + a.length); if (j >= 0 && j - i - a.length <= gap) return true; }
  return false;
}
function datesIn(s) {
  return [...(s.match(/\d{4}-\d{2}-\d{2}/g) || []), ...[...s.matchAll(/(\d{4})년 (\d{1,2})월 (\d{1,2})일/g)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`)];
}
const allPast = (ds, day) => ds.length > 0 && ds.every((d) => d < day);

/** 과정이나 비자의 서류 이름을 내는 때마다 모은 것: [{ when, names }]. 이름은 자료의 것 그대로이고, 일부만 내는 서류는 누가 내는지로 따로 묶는다. */
function paperList(it, items, L, en) {
  const owner = (x) => x.title.ko.split(' · ')[0].replace(/ 서류$/, ''), by = new Map();
  for (const d of items.filter((x) => x.id.startsWith('doc-') && x.program === it.program && owner(x) === owner(it))) {
    const ls = en ? d.lines.en : d.lines.ko, who = ls.find((s) => s.startsWith(L.who));
    const when = who ? L.someone(who.slice(L.who.length).replace(/\.$/, '')) : L.group(ls[1]);
    by.set(when, [...(by.get(when) || []), tidy(ls[0]).replace(/^[^:]+: /, '').replace(/\.$/, '')]);
  }
  return [...by].map(([when, names]) => ({ when: tidy(when), names }));
}

let CACHE = { key: '', lines: [], words: null };
/** 근거 줄 모두. low, lowTitle은 견주는 글, about은 과정 이름을 뺀 제목, parts는 문장(지난 날짜면 past가 낮다), over는 날짜가 다 지난 글, last는 날짜가 다 지난 줄의 마지막 날이다. */
function linesOf(now, en) {
  const day = new Date(now).toISOString().slice(0, 10), key = `${day}|${en}`, L = en ? EN : KO;
  if (CACHE.key === key) return CACHE;
  const lines = [], same = new Map(), low = (s) => (en ? s.toLowerCase() : s), { items } = buildAskSources(now);
  for (const it of items) {
    const texts = en ? it.lines.en : it.lines.ko, raw = String((en ? it.title.en : it.title.ko) || ''), title = tidy(raw);
    if (!Array.isArray(texts) || !title) continue;
    const cut = raw.split(L.tail), about = low(it.kind === 'rule' ? raw.split(' · ')[0] : (it.kind === 'program' || it.kind === 'doc') && cut.length > 1 ? cut.slice(1).join(' ') : raw);
    const base = { it, title, lowTitle: `${low(title)}${it.id.startsWith('post-scam-') ? L.scam : ''}`, about, over: allPast(datesIn(texts.join(' ')), day), head: false, origin: false, event: false };
    texts.forEach((text, i) => {
      const line = tidy(text), ll = low(line);
      if (!line || (en && /[가-힣]/.test(line))) return;
      same.set(ll, (same.get(ll) || 0) + 1);
      const days = datesIn(line), last = allPast(days, day) ? days.sort().at(-1) : '';
      const parts = ll.replace(/([.!?])\s+/g, '$1\n').split('\n').map((s) => {
        const ds = datesIn(s), gone = ds.length ? allPast(ds, day) : L.past.test(s);
        return { s, len: s.length, label: /^.{1,40}?: /.test(s) ? s.split(': ')[0] : '', past: L.done.test(s) ? W.ended : gone ? W.past : 1 };
      });
      lines.push({ ...base, i, line, last, low: ll, parts, head: it.kind === 'channel' && i === 0, origin: it.id.startsWith('docs-visa') && i === 0, event: /^[^:]+: \d{4}-\d{2}-\d{2}[^.]*\.$/.test(ll) });
    });
    const papers = it.id.startsWith('docs-') ? paperList(it, items, L, en) : [], words = `${L.list} ${base.lowTitle}`;
    if (papers.length) lines.push({ ...base, i: 'all', papers, line: papers.map((g) => `${g.when}: ${g.names.join(', ')}.`).join(' '), low: words, parts: [{ s: words, len: 0, label: '', past: 1 }] });
  }
  for (const l of lines) l.again = same.get(l.low) > 2;
  CACHE = { key, lines, words: null };
  return CACHE;
}

/** 띄어 쓰지 않은 말을 자료의 낱말로 나눈다: 「원광대장학금조건뭐예요」 → 「원광대 장학금 조건 뭐예요」. 자료에 그대로 있는 말(입학허가서)은 두고 본다. */
function spread(q, L, data, unis) {
  const wordRe = () => {
    const key = unis.join('|');
    if (data.words?.key === key) return data.words.re;
    const seen = new Map();
    for (const l of data.lines) for (const x of new Set(`${l.low} ${l.lowTitle}`.split(/[^가-힣]+/).map((v) => L.trim(v)))) if (x.length > 1 && x.length < 9) seen.set(x, (seen.get(x) || 0) + 1);
    const words = [...unis, ...L.words, ...Object.keys(L.syn), ...[...seen].filter(([x, n]) => n > 2 && !L.verb.test(x)).map(([x]) => x)];
    data.words = { key, re: new RegExp([...new Set(words)].sort((a, b) => b.length - a.length).map(esc).join('|'), 'g') };
    return data.words.re;
  };
  return q.split(/\s+/).map((w) => {
    if (w.length < 6 || !/[가-힣]{4}/.test(w)) return w;
    const heads = w.length > 6 ? [w, w.slice(0, -2), w.slice(0, -3)] : [w];
    if (data.lines.some((l) => heads.some((s) => l.low.includes(s)))) return w;
    return (w.match(wordRe()) || []).length > 1 ? w.replace(wordRe(), ' $& ') : w;
  }).join(' ');
}

/**
 * 물음을 주제어로 나눈다. 하나는 { w: 낱말, set: 이 가운데 하나만 맞아도 되는 말, n: 맞는 줄 수, soft: 흔한 말, says: 이어진 낱말을 볼 글자 }이다.
 * 자료에 없는 낱말은 붙여 쓴 말(원서접수)이거나 끝말이 붙은 말(접수하려는데)일 수 있어 띄어 보고 앞부분으로도 찾는다. 그래도 없으면 n이 0인 모르는 말로 남긴다.
 */
function terms(q, L, { keys, branch }, all) {
  const count = (set) => all.reduce((n, l) => n + (hit(l.low, set) ? 1 : 0), 0), out = [];
  const add = (w, set, verb = false) => { if (!out.some((t) => t.w === w)) out.push({ w, set, n: count(set), verb }); };
  for (const word of String(q).replace(/[?？!.,()「」"“”‘’]/g, ' ').split(/\s+/)) {
    const raw = L.en ? word.toLowerCase() : word;
    if (!raw) continue;
    if (synOf(L, raw)) { add(raw, synOf(L, raw)); continue; }
    const w = (!L.en && raw.match(L.soft)?.[1]) || L.trim(raw);
    if (L.verb.test(raw) || L.stop.has(w) || L.stop.has(raw) || L.stop.has(L.stem(raw)) || w.length < 2 || keys.some((u) => w.startsWith(u)) || branch(w)) continue;
    if (synOf(L, w)) { add(w, synOf(L, w)); continue; }
    const set = synOf(L, w.toLowerCase()) || [L.en ? new RegExp(`\\b${esc(w)}${w.length < 6 ? '(s|es)?\\b' : ''}`) : w];
    if (count(set)) { if (!L.count.test(w) || L.en) add(w, set); continue; }
    if (L.count.test(w)) continue;
    const spaced = !L.en && w.length > 2 ? [new RegExp([...w].map(esc).join(' ?'))] : null;
    if (spaced && count(spaced)) { add(w, spaced); continue; }
    const loose = L.loose.test(raw), noun = raw.match(L.noun)?.[1];
    let found = noun && (synOf(L, noun) || count([noun])) ? noun : '';
    for (let n = raw.length - 1; !found && n >= L.least(raw.length); n--) { const s = raw.slice(0, n); if (synOf(L, s) || count([s])) found = s; }
    if (found) { if (!L.stop.has(found) && !branch(found) && !(!L.en && L.verb.test(found))) add(found, synOf(L, found) || [found], loose && found !== noun && !synOf(L, found)); } else if (!loose) add(w, set);
  }
  return out.map((t) => ({ w: t.w, set: t.set, n: t.n, soft: t.verb || L.soft.test(t.w), says: [t.w, ...t.set.filter((x) => typeof x === 'string')] }));
}

/** 물음 읽기: 어느 과정을, 무엇을, 어떤 꼴로 묻는가. */
function readAsk(q, { L, en, programs, p, data }) {
  const all = data.lines, keys = [...new Set(programs.map((x) => uniKey(x, en)))];
  let ask = q;
  // 고른 과정 이름으로 시작하는 질문(보기 질문이 그렇다)은 「이 과정」으로 찾는다. 보이는 질문은 쓴 그대로 둔다.
  if (p && q.startsWith(fullName(p, en))) ask = `${L.selfWord}${q.slice(fullName(p, en).length).replace(/^\s*(은|는)/, '은')}`;
  ask = ask.replaceAll(L.masked, ' ');
  // 「JBNU」, 「전북 대학교」, 「Chonbuk」처럼 달리 쓴 대학 이름을 자료의 이름으로 맞춘다
  for (const x of programs) {
    const short = uniKo(x).slice(0, 2);
    ask = ask.replace(new RegExp(`(?<![a-z])${esc(x.id.split('-')[0])}(?![a-z])`, 'gi'), en ? splitProgramName(x).uni.en : `${uniKo(x)} `).replace(new RegExp(`${short}\\s+대`, 'g'), `${short}대`);
  }
  if (en) ask = ask.replace(/\bchonbuk\b/gi, 'Jeonbuk').replace(L.city, ' ');
  ask = ask.replace(L.not, ' ');
  if (!en) ask = spread(ask, L, data, programs.flatMap((x) => [uniKo(x), uniKey(x, en)]));
  const others = (ask.match(L.other) || []).filter((s) => !keys.some((k) => s.toLowerCase().includes(k)) && !programs.some((x) => s.includes(uniKo(x))));
  for (const s of others) ask = ask.replaceAll(s, ' ');
  for (const [from, to] of L.phrase) ask = ask.replace(from, to);
  const low = en ? ask.toLowerCase() : ask, clean = low.replace(/[?？!.\s]+$/, '');

  // 묻는 꼴. 꼴이 없어도 「토픽 접수」처럼 일 이름으로 짧게 묻거나 그 말로 끝맺으면 날짜 물음이다
  let forms = L.asks.filter((f) => f.ask.test(clean));
  const marks = clean.split(/\s+/);
  if (!forms.length && L.event.test(marks.length < 5 ? clean : marks.at(-1))) forms = L.asks.filter((f) => f.day).slice(-1);
  const dated = forms.some((f) => f.day);

  // 어느 과정: 이름을 댄 대학, 「이 과정」, 어학당이나 학부 같은 단계. PATH에 없는 대학이나 그 대학에 없는 단계면 absent
  const named = programs.filter((x) => low.includes(uniKey(x, en)));
  const level = L.lang.test(low) || (named.length && L.bareLang?.test(low)) ? (L.ug.test(low) ? '' : 'language') : L.ug.test(low) ? 'ug' : '';
  const fits = (x) => !level || (x.level === 'language') === (level === 'language');
  // 과정 이름을 끝까지 적었으면 그 과정만 본다. 「한국문화교육센터」처럼 하나뿐인 이름은 대학 이름을 줄여 써도 그 과정이다
  const has = (s) => low.includes(en ? s.toLowerCase() : s), course = (x) => courseName(x, en);
  const sole = (x) => course(x).length > 4 && programs.filter((y) => course(y) === course(x)).length === 1;
  const whole = programs.filter((x) => has(fullName(x, en)) || (named.includes(x) && sole(x) && has(course(x))));
  let focus = null, absent = others.length > 0 && !named.length;
  if (named.length) {
    focus = (whole.length ? whole : named.filter(fits)).map((x) => x.id);
    if (!focus.length) { absent = true; focus = null; }
  } else if (p && L.self.test(low)) focus = [p.id];

  // 무엇을: 과정 이름은 범위를 정하는 데만 쓰고 주제로 세지 않는다. 대학을 대지 않았으면 학부, 대학원도 가벼운 주제어다
  let topic = L.course ? ask.replace(L.course, ' ') : ask;
  for (const x of whole) for (const name of [fullName(x, en), ...(sole(x) ? [course(x)] : [])]) topic = topic.replace(new RegExp(esc(name), 'gi'), ' ');
  const words = (branch) => terms(topic, L, { keys, branch }, all);
  let ts = words((w) => L.branch.test(w) && (named.length > 0 || !L.degree.test(w))).map((t) => (L.degree.test(t.w) ? { ...t, soft: true } : t));
  // 날짜를 물으면 접수, 발표 같은 일이 주제이고 「시험」은 그 앞에 붙는 이름이다
  if (dated && ts.some((t) => L.act.test(t.w))) ts = ts.map((t) => ({ ...t, soft: L.exam.test(t.w) || (t.soft && !L.act.test(t.w)) }));
  if (!ts.length && level && !named.length) ts = words(() => false);
  // 서류를 언제까지 내는지 물으면 원서 접수 기간도 답이다. 원서와 함께 받는 과정은 서류 마감을 따로 적지 않는다
  if (dated && L.docs.test(low)) ts = ts.map((t) => (t.soft || L.docs.test(t.w) ? { ...t, set: [...t.set, L.intake] } : t));
  // 대학의 전화번호나 이메일을 물으면 요강의 문의처 줄만 본다. 그 과정에 문의처 줄이 없으면 주제를 비워 과정 소개를 보인다(다른 기관의 번호를 내지 않는다)
  const only = (set) => [{ w: '', set, n: 1, soft: false, says: [] }];
  const atDesk = L.contact.test(clean) && (focus || L.office.test(clean)), desk = (l) => (focus ? focus.includes(l.it.program) : l.it.program) && hit(l.low, L.reach);
  const deskOnly = Boolean(atDesk && all.some(desk));
  if (deskOnly) ts = only(L.reach); else if (atDesk && focus) ts = [];
  // 「얼마예요?」처럼 꼴만 있는 물음은 그 꼴의 줄을 찾는다
  const shapeOnly = !ts.length && forms.length > 0 && !atDesk;
  if (shapeOnly) ts = only([forms[0].is]);
  if (ts.length && ts.every((t) => t.soft)) ts = ts.map((t) => ({ ...t, soft: false }));
  return { low, forms, dated, focus, absent, fits, across: !focus && L.across.test(low), ts, shapeOnly, desk: deskOnly ? desk : null };
}

/** 근거 항목을 앱 안에서 어디로 여는가. 화면 이름은 ask-sources의 screen(univDetail/id, post/id, path/id)이다. */
function goOf(it) {
  const sc = String(it.screen || '');
  if (sc.startsWith('univDetail/')) return { action: 'univOpen', id: sc.slice(11) };
  if (sc.startsWith('post/')) return { action: 'postOpen', id: sc.slice(5) };
  if (sc === 'path' || sc.startsWith('path/')) return { action: 'nav', page: 'path' };
  if (it.program) return { action: 'univOpen', id: it.program };
  return null;
}
const show = ({ it, i, line, title, papers = null }, score) => ({ key: `${it.id}#${i}`, item: it.id, kind: it.kind, program: it.program, line, papers, title, score, checked: it.checked || '', src: it.source || '', go: goOf(it) });

/** 줄마다 점수를 매기는 함수를 짓는다. 답이 못 되는 줄은 0이다. */
function scorer(ask, { L, programs, p, rules, all }) {
  const { low, forms, dated, focus, fits, across, ts, shapeOnly, desk } = ask, N = all.length;
  const w = ts.map((t) => (t.n ? Math.log((N + 1) / (1 + t.n)) : W.unknown) * (t.soft ? W.soft : 1)), total = w.reduce((a, b) => a + b, 0) || 1;
  const sum = (on) => on.reduce((a, x, k) => a + (x ? w[k] : 0), 0), hard = (on) => on.filter((x, k) => x && !ts[k].soft).length, need = ts.filter((t) => !t.soft).length;
  const fit = (s) => (forms.length ? forms.filter((f) => f.is.test(s)).length / forms.length : 1), noShape = forms.some((f) => f.sure) ? W.noSureShape : W.noShape;
  // 나란히 쓴 두 낱말(비자 결과, 외국인등록 기간)이 자료에서도 나란하면 앞세운다
  const pairs = ts.slice(1).flatMap((t, k) => ts[k].says.flatMap((a) => t.says.map((b) => [a, b])));
  for (const f of forms) for (const b of f.says || []) for (const a of ts.at(-1).says) pairs.push([a, b]);
  const visas = [L.d2.test(low), L.d4.test(low)], visaAsk = visas[0] === visas[1] ? p?.visa : visas[0] ? 'D-2' : 'D-4';
  const fin = p && p.visa === visaAsk ? financeRule(rules || [], p.visa, p.region) : null;
  const papers = L.papers.test(low), listAsk = L.docs.test(low) && (!dated || L.which.test(low)), names = ts.filter((t) => t.n && L.entity.test(t.w));
  const scope = L.scope.filter(([, re]) => !re.test(low)).map(([re]) => re), inKorea = L.inKorea.test(low);
  const tierOf = (s) => (L.gr.test(s) ? 'gr' : L.ug.test(s) ? 'ug' : ''), tier = tierOf(low);
  const seen = new Map(all.map((l) => [l, [ts.map((t) => hit(l.low, t.set)), ts.map((t) => hit(l.lowTitle, t.set))]])), either = (l) => { const [a, b] = seen.get(l); return a.map((x, k) => x || b[k]); };
  const fullest = new Map();
  for (const l of all) if (l.i !== 'all') fullest.set(l.it.id, Math.max(fullest.get(l.it.id) || 0, hard(either(l))));

  return (l) => {
    const { it, low: ll, lowTitle, about } = l;
    if ((desk && !desk(l)) || (l.i === 'all' && !listAsk)) return 0;
    const [inLine, inTop] = seen.get(l), met = either(l), on = ts.map((t) => hit(about, t.set)), cover = sum(met) / total;
    const mine = Boolean(focus?.includes(it.program)), main = hard(on) > 0, titled = it.kind === 'channel' && need > 1 && hard(on) === need;
    // 단단한 주제어가 둘 이상이면 줄이나 그 제목에서 둘 이상 맞아야 한다. 이름을 댄 과정 안에서는 하나면 된다
    if ((!hard(inLine) && !titled && !(main && mine)) || hard(met) < Math.min(mine ? 1 : 2, need) || cover < W.reach) return 0;

    const inTitle = titled ? W.titled : W.title, lineFit = fit(ll);
    let s = 0;
    for (const part of l.parts) {
      let v = ts.reduce((a, t, k) => a + w[k] * (hit(part.s, t.set) ? (part.label && hit(part.label, t.set) ? W.label : 1) : inLine[k] ? W.line : inTop[k] ? inTitle : 0), 0);
      v *= noShape + (1 - noShape) * Math.max(fit(part.s), lineFit * W.shapeLine);
      if (dated || l.event) v *= part.past;
      if (dated && part.label && !ts.some((t) => hit(part.label, t.set))) v *= W.otherLabel;
      if (scope.some((re) => re.test(part.s) && !re.test(lowTitle))) v *= W.otherScope;
      s = Math.max(s, v / (1 - W.length + W.length * (Math.max(part.len, L.avg) / L.avg)));
    }
    s *= W.cover + (1 - W.cover) * cover;
    for (const x of l.head ? [ll] : [ll, about]) if (pairs.some(([a, b]) => near(x, a, b, L.gap))) s *= W.adjacent;
    if (l.i === 'all') s *= W.listed; else if (L.name.test(ll)) s *= W.nameLine; else if (l.head) s *= W.headLine; else if (l.origin) s *= W.originLine;

    // 어느 과정, 어느 비자의 이야기인가
    const visa = it.title.ko.match(/\((D-[24])/)?.[1], area = /-(local|metro)$/.test(it.id), owner = it.program ? programs.find((x) => x.id === it.program) : null;
    if (focus) s *= it.program ? (mine ? W.focus : W.offFocus) : W.offShared;
    else if (it.program && p && !across && fits(p)) s *= it.program === p.id ? W.chosen : W.otherProgram;
    else if (it.kind === 'rule' && (main || shapeOnly)) s *= !p ? W.moneyRule : fin && it.id === `rule-${fin.id}` ? W.myRule : visa === visaAsk ? (area ? W.otherAreaRule : W.myVisaRule) : 1;
    if (!focus && owner && !fits(owner)) s *= W.otherLevel;
    if (!it.program && visa && visaAsk && visa !== visaAsk) s *= W.otherVisa;
    if (area && !programs.some((x) => it.id.endsWith(`-${x.region}`))) s *= W.noRegion;
    if (it.kind === 'rule' && !main && !shapeOnly) s *= W.rule;

    // 어떤 글인가
    const theme = sum(on) / total;
    if (it.kind === 'channel') {
      const other = tierOf(lowTitle);
      s *= W.news * (1 - W.order * l.i);
      if (tier && other && other !== tier) s *= W.otherLevel;
      if (dated && L.done.test(lowTitle)) s *= W.closedPost;
    }
    if (it.kind === 'help' && theme < 0.5) s *= W.help;
    if (it.id.startsWith('doc-')) { if (!papers) s *= W.notPaper; else if (!on.some((x, k) => x && !ts[k].soft && ts[k].w !== L.visa)) s *= W.doc * (l.again ? W.repeated : 1); }
    if (names.some((t) => !hit(ll, t.set) && !hit(lowTitle, t.set))) s *= W.noName;
    if (l.i !== 'all' && hard(met) < fullest.get(it.id)) s *= W.missing;
    if (dated && l.over) s *= W.pastPost;
    if (dated && ts.some((t, k) => L.act.test(t.w) && !inLine[k])) s *= W.otherEvent;
    if (scope.some((re) => re.test(lowTitle))) s *= W.otherScope;
    if (!mine && it.program !== p?.id && L.blank.test(ll)) s *= W.blank;
    if (inKorea && [ll, lowTitle].some((x) => L.mongolia.test(x) && !L.korea.test(x))) s *= W.otherCountry;
    return s * (1 + (it.kind === 'doc' ? W.docTheme : W.theme) * theme);
  };
}

/**
 * 질문에 닿는 근거 문장 넷까지. 셈은 이 파일 머리에 적은 차례를 따른다.
 * 질문에 대학 이름이 있으면 그 대학, 「이 과정」이면 고른 과정, 「있나요」처럼 여러 과정을 묻는 말이면 고루, 그 밖에는 고른 과정을 앞에 둔다.
 * o: { lang, programs, rules, target(고른 과정 id), now }
 * 돌려줌: { q(가린 질문), hits: [{ key, item, kind, program, line, papers, title, score, checked, src, go }], count(과정 수), focus(먼저 본 과정 이름) }
 * papers는 서류 이름을 모은 줄에만 있다([{ when(내는 때나 내는 사람), names }]). 화면은 이것을 목록으로 그리고, 없으면 line을 그대로 보인다.
 */
export function findEvidence(raw, o = {}) {
  const en = o.lang === 'en', L = en ? EN : KO, programs = o.programs || [], data = linesOf(o.now || new Date(), en), all = data.lines;
  const q = maskAsk(String(raw ?? '').trim()).replaceAll(MASK_TOKEN, L.masked), p = programs.find((x) => x.id === o.target) || null;
  const reply = (hits, ids = []) => ({ q, hits, count: programs.length, focus: programs.filter((x) => ids.includes(x.id)).map((x) => fullName(x, en)).join(', ') });
  const ask = readAsk(q, { L, en, programs, p, data }), { focus, ts } = ask;
  // PATH가 다루는 과정을 알리는 줄. 없는 대학을 물으면 이 줄이 먼저다
  const guide = ask.absent ? all.find((l) => l.it.id === 'help-programs' && l.i === 1) : null;
  if (!ts.some((t) => t.n)) {
    if (!focus || ts.length) return reply(guide ? [show(guide, 1)] : []);
    // 대학 이름만 쳤으면 그 과정이 어떤 과정인지 보인다
    return reply(all.filter((l) => focus.some((id) => l.it.id === `prog-${id}`) && l.i > 0 && l.i < 5).slice(0, 4).map((l) => show(l, 1)), focus);
  }
  const score = scorer(ask, { L, programs, p, rules: o.rules, all });
  // 점수가 같고 둘 다 지난 날짜면 나중 것(1차보다 2차)이 먼저다
  let hits = all.map((l) => [l, score(l)]).filter(([, s]) => s > 0).sort(([a, x], [b, y]) => y - x || (a.last && b.last ? b.last.localeCompare(a.last) : 0)).map(([l, s]) => show(l, s));
  const top = hits[0]?.score || 0;
  if (ask.absent) {
    const led = !hits.length || hits[0].program;
    hits = hits.filter((h) => !h.program);
    if (led && guide) hits.unshift(show(guide, top || 1));
  }
  const out = [], per = new Map();
  for (const h of hits) {
    if (out.length >= 4 || h.score < Math.max(W.floor, top * W.ratio)) break;
    const n = per.get(h.item) || 0;
    if (n >= 2) continue;
    per.set(h.item, n + 1);
    out.push(h);
  }
  // 고른 과정의 줄이 답이 되는데 넷 안에 없으면 마지막 자리를 준다. 비자에 내는 잔고증명과 대학에 내는 잔고증명은 서로 다르다
  const mine = focus || (p && !ask.across && ask.fits(p) ? [p.id] : []), own = !out.some((h) => mine.includes(h.program)) && hits.find((h) => mine.includes(h.program) && h.score >= Math.max(W.floor, top * W.ownRatio));
  if (own) out.splice(3, 1, own);
  return reply(out, focus || mine.filter((id) => out.some((h) => h.program === id)));
}
