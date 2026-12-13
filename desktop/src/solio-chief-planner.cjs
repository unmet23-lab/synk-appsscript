'use strict';
/*
 * 솔리오 치프 1단계 계획기. 한 줄 목표를 최대 5단계의 비순환 계획(PlanStep[])으로 만든다.
 * - 권한은 코드에 고정한 표(CHIEF_ACTION_TABLE[capability][method][action])에서만 정한다. 계획 답(사람 · AI)이 낮춰 적어도 표가 덮는다.
 *   스냅숏은 action이 null이라 표의 열쇠도 'null'이다(CHIEF_ACTION_TABLE.x.snapshot[null]).
 * - 표에 없는 조합은 CHIEF_ACTION_NOT_ALLOWED, 결제 · 충전 · SNS 직접 게시는 CAPABILITY_OUT_OF_SCOPE_PHASE1.
 * - 개인화 응답은 제한을 강화하는 쪽으로만 덧씌운다: ① blocked_high_risk 중단 ② caution_mode 되돌릴 수 없는 단계(와 그 뒤 단계) 제외 · 초안도 확인 받기
 *   ③ degraded_no_brief 또는 3초 안에 답이 없으면 items: []로 잇되 ②는 그대로 둔다.
 * - 계획을 만드는 AI 차례(plannerTurn)는 본체가 넣어 준다. 없거나 실패하면 낱말 규칙 계획과 빠른 시작을 쓴다.
 * - 2단계(2A): 브랜딩 · 홈페이지의 초안 만들기(act)를 더한다. 모든 단계는 departmentId로 그 칸의 부서에 속한다(부서 소속 · 칸 격리 단일 규칙).
 *   아이디어 정리 · 오늘 일감 연동은 하위 기능 개편과 함께 2B에서 다룬다. 결제 · 충전 · SNS 게시 차단과 칸 격리는 그대로다.
 */
const {hasSecret} = require('./solio-member-file.cjs');
const {digestOf} = require('./solio-chief-store.cjs');
const fs = require('node:fs');

const fail = (code, extra = {}) => Object.assign(new Error(code), {code}, extra);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

const CAPABILITIES = Object.freeze(['competitors', 'bizplan', 'oss', 'market-demand', 'harness-clean', 'contests', 'auto-reply', 'branding', 'homepage']);
const LABELS = Object.freeze({competitors: '경쟁사', bizplan: '사업계획서', oss: '오픈소스', 'market-demand': '시장 수요 조사', 'harness-clean': '안 쓰는 코드 정리',
  contests: '공모전 조사관', 'auto-reply': '자동 답장 비서', branding: '브랜딩 시안', homepage: '홈페이지 제작'});
/* 이름으로 붙는 부서(본체가 attached를 넣어 주지 않았을 때의 기본) */
const ATTACH = Object.freeze({competitors: n => n === '마케팅부', bizplan: n => /기획/.test(n), oss: n => /개발/.test(n), 'market-demand': n => n === '기획부',
  'harness-clean': n => n === '개발부', contests: n => n === '기획부', 'auto-reply': n => ['마케팅부', '고객지원부', '운영부', '영업부'].includes(n),
  branding: n => ['디자인부', '기획부', '마케팅부'].includes(n), homepage: n => ['디자인부', '개발부', '기획부'].includes(n)});
const SENSITIVITY = Object.freeze(['일상·취향', '업무·강점', '민감']);
const rankOf = s => (SENSITIVITY.includes(s) ? SENSITIVITY.indexOf(s) : 2);
const norm = s => (SENSITIVITY.includes(s) ? s : '민감');
const higher = (a, b) => (rankOf(norm(a)) >= rankOf(norm(b)) ? norm(a) : norm(b));

/* required: 계획 AI가 null로 두면 안 되는 필수 인자(계획 정리의 필수 인자 검사와 같은 키: 2회차 GA9) */
const rule = (o) => Object.freeze({actionKind: 'read', requiresApproval: false, sensitivity: '업무·강점', thirdParty: false, queue: false, positive: null, minutes: 1,
  args: [], snapshotKeys: [], runningKeys: [], ...o, required: Object.freeze([...(o.required || [])])});
/* 스냅숏 계약 열쇠: 그 기능 snapshot()이 돌려주는 칸 가운데 결과 한 장과 큐 완료 확인이 읽는 것. 계약 시험이 고정한다 */
const CHIEF_ACTION_TABLE = Object.freeze({
  competitors: Object.freeze({
    snapshot: Object.freeze({null: rule({title: '경쟁사 기록 확인', snapshotKeys: ['read', 'state', 'task']})}),
    act: Object.freeze({read: rule({title: '경쟁사 새로 읽기', queue: true, minutes: 5, args: ['requestId'], snapshotKeys: ['read', 'state', 'task'], runningKeys: ['task']})}),
  }),
  bizplan: Object.freeze({snapshot: Object.freeze({null: rule({title: '사업계획서 심사 결과 확인', snapshotKeys: ['read', 'list']})}), act: Object.freeze({})}),
  oss: Object.freeze({snapshot: Object.freeze({null: rule({title: '오픈소스 후보 확인', snapshotKeys: ['list', 'plan']})}), act: Object.freeze({})}),
  'market-demand': Object.freeze({
    snapshot: Object.freeze({null: rule({title: '시장 수요 자료 확인', snapshotKeys: ['latest', 'plan', 'running']})}),
    act: Object.freeze({run: rule({title: '시장 수요 다시 조사', minutes: 4, snapshotKeys: ['latest', 'running'], runningKeys: ['running']})}),
  }),
  'harness-clean': Object.freeze({
    snapshot: Object.freeze({null: rule({title: '정리 후보 확인', snapshotKeys: ['scan', 'verified', 'folderName', 'busy']})}),
    act: Object.freeze({
      scan: rule({title: '안 쓰는 파일 찾기', minutes: 2, args: ['source'], snapshotKeys: ['scan', 'folderName'], runningKeys: ['busy'], usesFolder: true}),
      verify: rule({title: '정리 전 사본에서 시험', actionKind: 'draft', minutes: 6, args: ['paths', 'checks'], snapshotKeys: ['verified'], runningKeys: ['busy'], usesFolder: true}),
      // 1단계 승인 뒤 실행을 허용하는 되돌릴 수 없는 행동 2종 가운데 하나(파일 정리)
      'save-patch': rule({title: '선택한 파일 정리', actionKind: 'irreversible', requiresApproval: true, positive: 'files', minutes: 1, args: ['paths', 'rootId'], snapshotKeys: ['verified', 'folderName'], usesFolder: true}),
    }),
  }),
  contests: Object.freeze({
    snapshot: Object.freeze({null: rule({title: '공모전 후보 확인', snapshotKeys: ['read', 'last', 'running']})}),
    act: Object.freeze({scan: rule({title: '공모전 새로 찾기', queue: true, minutes: 5, args: ['provider'], snapshotKeys: ['read', 'last'], runningKeys: ['running']})}),
  }),
  'auto-reply': Object.freeze({
    // 받은 문의는 남이 쓴 글이다. 입력은 늘 민감 + 제3자
    snapshot: Object.freeze({null: rule({title: '답장 초안 확인', sensitivity: '민감', thirdParty: true, snapshotKeys: ['drafts', 'pendingCount', 'running']})}),
    act: Object.freeze({
      // 새 문의를 읽고 초안을 만든다(초안 쓰기라 주의 모드에서는 확인을 받는다)
      'check-now': rule({title: '새 문의 읽고 초안 쓰기', actionKind: 'draft', sensitivity: '민감', thirdParty: true, minutes: 3, args: ['channel'], snapshotKeys: ['drafts', 'pendingCount'], runningKeys: ['running']}),
      'draft-create': rule({title: '문의 답장 초안 쓰기', actionKind: 'draft', sensitivity: '민감', thirdParty: true, minutes: 2, args: ['channel', 'pageId', 'sender', 'subject', 'incomingText'], required: ['channel', 'incomingText'], snapshotKeys: ['drafts', 'pendingCount'], runningKeys: ['running']}),
      // 1단계 승인 뒤 실행을 허용하는 되돌릴 수 없는 행동 2종 가운데 하나(메일 발송)
      'draft-send': rule({title: '확인한 답장 메일 보내기', actionKind: 'irreversible', requiresApproval: true, positive: 'mail', sensitivity: '민감', thirdParty: true, minutes: 1,
        // draftId는 고르지 않아도 된다(3회차 B6). 필수로 알리면 계획 AI가 번호를 지어낸다. 비워 두면 실행기가 앞 단계가 만든 초안이나 지금 보낼 수 있는 확인한 초안 하나로 푼다
        args: ['draftId', 'to'], required: [], snapshotKeys: ['drafts', 'mailSend']}),
    }),
  }),
  // 2단계: 초안 만들기까지(파일 저장 대화상자 · 참고 지우기 · 되돌리기 · 내보내기는 표에 넣지 않는다)
  branding: Object.freeze({
    snapshot: Object.freeze({null: rule({title: '브랜딩 시안 확인', snapshotKeys: ['read', 'activeKit', 'running']})}),
    act: Object.freeze({
      // 인자는 실제 브랜딩 모듈의 소개 칸(ABOUT_KEYS)과 같다(GA15 계약 시험이 고정한다)
      'about-save': rule({title: '브랜드 소개 저장', actionKind: 'draft', minutes: 1, args: ['brandName', 'work', 'target', 'audienceMood', 'avoidColors'], snapshotKeys: ['about', 'activeKit']}),
      generate: rule({title: '브랜딩 시안 만들기', actionKind: 'draft', queue: true, minutes: 5, args: ['provider'], snapshotKeys: ['read', 'activeKit', 'running', 'lastError'], runningKeys: ['running']}),
      select: rule({title: '브랜딩 시안 고르기', actionKind: 'draft', minutes: 1, args: ['readId', 'optionId'], required: ['readId', 'optionId'], snapshotKeys: ['activeKit', 'read']}),
      'handoff-prepare': rule({title: '브랜드 전달 메모 준비', actionKind: 'read', minutes: 1, args: ['to'], snapshotKeys: ['activeKit']}),
    }),
  }),
  homepage: Object.freeze({
    snapshot: Object.freeze({null: rule({title: '홈페이지 초안 확인', snapshotKeys: ['draftRun', 'revision', 'list']})}),
    act: Object.freeze({
      'about-save': rule({title: '홈페이지 소개 저장', actionKind: 'draft', minutes: 1, args: ['siteType', 'goal', 'pagesNote'], snapshotKeys: ['about', 'list']}),
      'recommended-apply': rule({title: '추천 참고 틀 적용', actionKind: 'draft', minutes: 1, args: ['siteType'], snapshotKeys: ['list']}),
      generate: rule({title: '홈페이지 초안 만들기', actionKind: 'draft', queue: true, minutes: 6, args: ['provider', 'proceedWithoutReferences'], snapshotKeys: ['draftRun', 'revision', 'list', 'running', 'lastError'], runningKeys: ['running']}),
      revise: rule({title: '홈페이지 초안 다듬기', actionKind: 'draft', queue: true, minutes: 5, args: ['instruction', 'provider'], required: ['instruction'], snapshotKeys: ['draftRun', 'revision', 'running', 'lastError'], runningKeys: ['running']}),
      'handoff-prepare': rule({title: '홈페이지 전달 메모 준비', actionKind: 'read', minutes: 1, args: [], snapshotKeys: ['revision']}),
    }),
  }),
});
const IRREVERSIBLE_ALLOWED = Object.freeze([['auto-reply', 'draft-send'], ['harness-clean', 'save-patch']]);
const ruleOf = (capability, method, action) => {
  if (!CAPABILITIES.includes(capability) || !['snapshot', 'act'].includes(method)) return null;
  const byMethod = CHIEF_ACTION_TABLE[capability][method];
  const key = method === 'snapshot' ? null : action;
  if (method === 'snapshot' && action != null) return null;
  return Object.hasOwn(byMethod, String(key)) ? byMethod[key] : null;
};
/* 칸 제한: compartments를 적은 규칙은 그 칸에서만 쓴다 */
const ruleAllowedIn = (r, compartment) => !!r && (!Array.isArray(r.compartments) || r.compartments.includes(compartment));
const capabilityAllowedIn = (capability, compartment) => CAPABILITIES.includes(capability)
  && [...Object.values(CHIEF_ACTION_TABLE[capability].snapshot), ...Object.values(CHIEF_ACTION_TABLE[capability].act)].some(r => ruleAllowedIn(r, compartment));

/* 결제 · 충전 · SNS 직접 게시: 1단계에서는 승인 후보도 아니다 */
const OUT_OF_SCOPE_ACTION = /(?:^|[-_])(?:pay|payment|purchase|checkout|billing|charge|top-?up|credit|credits|subscribe|post|publish|tweet|share-sns|sns-post)(?:$|[-_])/i;
const OUT_OF_SCOPE_CAPABILITY = /^(?:payment|payments|billing|credits?|sns(?:-post)?|social(?:-post)?|ads?)$/i;
/* 결제 · 충전 · SNS 게시 지시는 목표 전체가 아니라 절(문장부호와 잇는 말로 나눈 조각)마다 따로 본다(2회차 GA6 · GA7 · GA13).
   한 절에 실행 동사가 있고 그 절에 지난 일 · 안내 · 문의 문맥이 없을 때만 막는다. 그래서 「카드로 결제하고 고객 문의용 홈페이지」는 앞 절 「카드로 결제하고」에서 막히고,
   「구매 후 사용법을 설명하는 홈페이지」 「유튜브 업로드 일정에 관한 고객 문의에 답장」은 실행 동사가 없거나 안내 · 문의 문맥이라 통과한다.
   잇는 말(하고 · 고 · 며 · 한 뒤 …)은 앞 절에 붙여 두어 「결제하고」의 동사가 잘리지 않게 한다 */
/* 「고」는 움직씨 줄기 뒤(만들고 · 올리고 · 해 주고 …)에서만 자른다. 「로고」 「광고」 「참고」 같은 이름씨 끝 글자에서 자르면 채널과 게시 동사가 갈린다(3회차 GB6).
   「-해서 · -아서 · -어서」도 앞 절의 일과 뒤 절의 지시를 가른다(3회차 B4) */
const SCOPE_CUT = /([,\n.;·!?]+|(?<=[가-힣])(?:하고|하며|이며|(?<=[하주들찾읽쓰았었했였렸리받넣두])고|한\s*뒤|후에|지만|는데|해서|아서|어서|가서|와서|봐서|줘서)\s+|\s+(?:그리고|또한)\s+)/;
function scopeClauses(goal) {
  const parts = String(goal).split(SCOPE_CUT), out = [];
  for (let i = 0; i < parts.length; i += 2) { const t = (parts[i] || '') + (parts[i + 1] || ''); if (t.trim()) out.push(t); }
  return out;
}
/* 시키는 꼴만 결제 지시다. 「구매하기 버튼」 「결제하는 고객」 같은 꾸밈 · 이름씨 꼴과 「결제 해지」는 지시가 아니다(3회차 B4 · GB7) */
const PAY_EXEC = /(?:대신\s*(?:결제|충전|송금|이체|구매)|크레딧\s*(?:충전|구매)|(?:결제|충전|송금|이체|구매)\s*(?:(?:을|를|도|만|좀)\s*)?(?:해(?!지)|하(?:고|자|세요|십시오|러|여|라)|한\s*뒤|할래|진행|처리|부탁|시켜|대행))/;
/* 결제 · 충전 자체의 오류 · 문의 · 안내 문맥만 면제한다(「내역」 「기록」 같은 낱말 하나로 면제하지 않는다: 3회차 B4) */
const PAY_CONTEXT = /(?:문의|오류|실패|설명|안내|가이드|방법|사용법)/;
/* 「결제하지 말고」처럼 결제를 막는 말은 결제 지시가 아니다(3회차 B4 · GB7) */
const PAY_NOT = /(?:결제|충전|송금|이체|구매)\s*(?:(?:은|는|을|를)\s*)?(?:(?:진행|처리|대행)\s*)?(?:(?:하지|해\s*주지)\s*(?:는\s*)?(?:말|마|않)|(?:하|해\s*주)면\s*안|금지|말고|없이)/g;
/* SNS는 채널 이름과 게시 실행 동사가 같은 절에 있을 때만(게시물 · 게시글 조사, 엑스포는 막지 않는다) */
const SNS_CHANNEL = /(?<![가-힣A-Za-z])(?:sns|인스타(?:그램)?|페이스북|틱톡|트위터|엑스(?=$|[^가-힣]|에|로)|스레드|유튜브|블로그|카카오스토리)/i;
/* 「업로드」는 이름씨라 시키는 말이 이어지거나 절이 거기서 끝날 때만 지시다. 「업로드 방법」 「게시하는 법」처럼 뒤의 말을 꾸미면 지시가 아니다 */
const SNS_EXEC = /(?:올려|올리(?:고|자|기(?!\s*(?:방법|요령))|면)|(?:게시|발행|포스팅)\s*(?:해|하(?!는))|업로드\s*(?:(?:를|까지|도|만|좀)\s*)?(?:해|하(?!는)|진행|처리|부탁|시켜|맡|대행\s*해|후|뒤|[^가-힣A-Za-z0-9]*$)|트윗)/;
/* 「매출 올리고」처럼 게시가 아닌 올리기는 걷고, 지난 일 · 계획 · 문의 문맥의 절은 막지 않는다 */
const SNS_NOT_POST_VERB = /(?:매출|조회수|순위|구독자|팔로워)\s*(?:을|를)?\s*올리/g;
/* 업로드 · 게시 자체의 오류 · 문의 문맥만 면제한다. 「일정」 「계획」 「내역」은 게시할 내용일 수 있어 면제하지 않는다(3회차 B4 · GB8) */
const SNS_CONTEXT = /(?:오류|실패|문의|답장)/;
/* 「게시하지 말고」처럼 게시를 막는 말은 게시 지시가 아니다 */
const SNS_NOT_POST = /(?:게시하지|올리지|업로드하지|포스팅하지)\s*(?:말|마|않)|(?:게시하|올리|업로드하|포스팅하)면\s*안|게시\s*(?:금지|말고)/g;
const outOfScopeGoal = goal => scopeClauses(String(goal || '').replace(SNS_NOT_POST, ' ').replace(PAY_NOT, ' ')).some(c => {
  if (PAY_EXEC.test(c) && !PAY_CONTEXT.test(c)) return true;
  const post = c.replace(SNS_NOT_POST_VERB, ' ');
  return SNS_CHANNEL.test(post) && SNS_EXEC.test(post) && !SNS_CONTEXT.test(post);
});
const MANUAL_GUIDE = '결제와 충전, SNS 게시는 솔리오 치프가 대신하지 않습니다. 해당 서비스에서 직접 진행해 주세요.';

/* ── 목표 ── */
function checkGoal(goal) {
  if (typeof goal !== 'string') throw fail('CHIEF_GOAL_INVALID');
  const text = goal.normalize('NFC').trim();
  if (!text || [...text].length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) throw fail('CHIEF_GOAL_INVALID');
  if (hasSecret(text)) throw fail('SECRET_IN_GOAL');
  return text;
}
/* 이메일 · 전화번호 · 계좌 꼴을 가린 요약(개인화 요청과 계획 AI에 넘기는 글) */
/* 숫자 묶음 사이 구분자: S는 없어도 되는 한 덩이, H는 하이픈 한 개(앞뒤 공백 허용), S1은 공백이나 하이픈 한 덩이(꼭 있어야 한다) */
const PH_S = '[ \\t]{0,3}[-.]?[ \\t]{0,3}', PH_H = '[ \\t]{0,3}-[ \\t]{0,3}', PH_S1 = '(?:[ \\t]{0,3}-[ \\t]{0,3}|[ \\t]{1,3})';
function maskGoal(text, maxLen = 600) {
  return String(text)
    // 한글 도메인(hello@예시.한국)과 한글 이름(문의@예시.한국)도 가리고, 경로 구분자(/) 앞까지만 도메인으로 끊는다(GA10)
    .replace(/(?<![^\s@,;:<>()[\]{}"'/])[^\s@,;:<>()[\]{}"'/]+@[^\s@,;<>()[\]"'/]+\.[^\s@,;<>()[\]"'./]{2,}/g, '[이메일]')
    // 숫자 묶음 사이 구분자는 공백이 섞여도 된다(010 - 1234 - 5678: 3회차 GB1). S는 「공백 · 하이픈 · 점」 한 덩이다
    // 괄호에 넣은 지역번호 · 나라번호: (02) 1234-5678, (010) 1234-5678, (+82) 10-1234-5678
    .replace(new RegExp(`(?<![\\d])\\(\\s*\\+?\\d{1,4}\\s*\\)${PH_S}(?:\\d{1,4}${PH_S})?\\d{3,4}${PH_S}\\d{4}(?![\\d])`, 'g'), '[전화번호]')
    // 여는 괄호 없이 닫는 괄호만 쓴 지역번호: 010) 0000-0000
    .replace(new RegExp(`(?<![\\d(])0\\d{1,3}\\)${PH_S}\\d{3,4}${PH_S}\\d{4}(?![\\d])`, 'g'), '[전화번호]')
    // 나라번호: +82 10 0000 0000, +82-10-1234-5678
    .replace(new RegExp(`(?<![\\d])\\+\\d{1,3}${PH_S}\\d{1,4}${PH_S}\\d{3,4}${PH_S}\\d{4}(?![\\d])`, 'g'), '[전화번호]')
    // 국내 번호와 안심번호: 010 1234 5678, 0507 1234 5678, 0505-1234-5678, 010 - 1234 - 5678
    .replace(new RegExp(`(?<![\\d])0\\d{1,3}${PH_S}\\d{3,4}${PH_S}\\d{4}(?![\\d])`, 'g'), '[전화번호]')
    .replace(new RegExp(`(?<![\\d])\\d{2,6}${PH_H}\\d{2,6}${PH_H}\\d{2,8}(?:${PH_H}\\d{1,4})?(?![\\d])`, 'g'), '[계좌]')
    .replace(new RegExp(`(?<![\\d])\\d{2,6}${PH_S1}\\d{2,6}${PH_S1}\\d{4,8}(?![\\d])`, 'g'), '[계좌]')
    .replace(/(?<![\d])\d{10,16}(?![\d])/g, '[계좌]')
    .slice(0, maxLen);
}
const motifDomain = compartment => (compartment === 'company' ? 'work_biz' : 'routine_life');
/* 경로처럼 생긴 조각(절대 경로)을 모두 찾는다. 경계 가드에 넘긴다.
   따옴표 · 백틱으로 감싼 경로는 통째로 본다. 따옴표 없는 Windows · UNC · POSIX 절대 경로는 문장 처음 · 공백 · 구분자(= : [ ( { < 「 『 , ;) · 한글 바로 뒤에서 찾고,
   공백이 든 경로는 다음 조각이 경로 조각(구분자 포함)이고 앞 조각에 확장자가 없을 때까지 잇는다. 닫는 문장부호와 끝 조사를 걷은 경로를 넘긴다. 개수 제한은 없다 */
const ABS_START = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/;
/* 띄어쓰기 없이 이어 적은 경로(C:/a.pdf,C:/b.pdf)는 다음 경로가 시작하는 자리에서 끊는다. 드라이브 글자는 어떤 구분자 뒤에서든, 나머지 절대 경로는 나열 부호 뒤에서만 새 경로다 */
const DRIVE_START = '(?<![A-Za-z0-9/\\\\])[A-Za-z]:[\\\\/]';
const PATH_CHARS = `(?:(?!${DRIVE_START}|[,;|，；、](?:\\\\\\\\|\\/|file:))[^\\s"'<>“”\`])`;
const UNQUOTED_PATH = new RegExp(`(${DRIVE_START}${PATH_CHARS}{0,4096}|(?:^|(?<=[\\s=:：\\[({<「『,;|，；、]))(?:\\\\\\\\|\\/)${PATH_CHARS}{0,4096})`
  + `|(?<=[가-힣])((?:\\\\\\\\|\\/[A-Za-z0-9._~-])${PATH_CHARS}{0,4096})`, 'g');
const NEXT_CHUNK = new RegExp(`^(\\s+)(${PATH_CHARS}+)`);
/* 끝 조사: 두 글자 조사는 늘 걷고, 한 글자 조사는 영문 · 숫자 이름 바로 뒤일 때만 걷는다(「회의」의 「의」 같은 한글 이름 끝 글자는 두기) */
const PATH_PARTICLE = /(?:(?:에서|으로|까지|부터|처럼|보다)|(?<=[A-Za-z0-9._)\]-])(?:로|을|를|의|은|는|이|가|도|만|와|과))$/u;
const HAS_EXT = /\.[A-Za-z0-9]{1,8}$/;
/* file:// 주소는 스킴을 걷은 경로로 본다(file:///C:/a → C:/a, file://localhost/Users/a → /Users/a, file://host/share/a → \\host\share\a) */
function fileUrlPath(v) {
  let p = String(v);
  // 글자 풀기를 드라이브 앞 빗금 걷기보다 먼저 한다(file:///C%3A/a · file:///C:%2Fa도 C:/a로: 3회차 B2②)
  try { p = decodeURIComponent(p); } catch { /* 그대로 */ }
  const unc = /^file:\/\/([^/?#]+)(\/.*)$/i.exec(p);
  if (unc && unc[1].toLowerCase() !== 'localhost') {
    p = '\\\\' + unc[1] + unc[2].replace(/\//g, '\\');
  } else {
    p = p.replace(/^file:\/\/(?:localhost)?(?=\/)/i, '');
    if (/^\/[A-Za-z]:[\\/]/.test(p)) p = p.slice(1);
  }
  return p;
}
function tidyPath(v) {
  for (;;) {
    let t = v.replace(/[.,;:!?|，；、·]+$/u, '').replace(PATH_PARTICLE, '');
    // 짝 없는 닫는 괄호는 경로가 아니다
    for (const [o, c] of [['(', ')'], ['[', ']'], ['{', '}'], ['<', '>'], ['「', '」'], ['『', '』']]) {
      if (t.endsWith(c) && t.split(c).length > t.split(o).length) t = t.slice(0, -1);
    }
    if (t === v) return v;
    v = t;
  }
}
/* 빗금 하나로 시작하는 POSIX 경로가 정말 루트 경로인지(3회차 B3). 「메일/SNS」 「1분기/2분기」 「/about」은 경로가 아니다.
   한글 바로 뒤면 알려진 최상위 폴더로 시작할 때만, 공백 · 구분자 뒤면 하위 구분자가 있거나 알려진 최상위 폴더거나 글 전체가 그 경로 하나일 때만 경로로 본다 */
const POSIX_ROOTS = /^(?:etc|var|usr|bin|sbin|lib|lib32|lib64|opt|srv|home|root|tmp|private|users|volumes|library|system|applications|mnt|media|proc|sys|dev|boot|run|snap|cores|net|data|workspace|workspaces)$/i;
function posixRootOk(v, afterKorean, whole) {
  if (!v.startsWith('/') || v.startsWith('//')) return true;
  const segs = v.split('/').filter(Boolean);
  if (!segs.length) return false;
  if (POSIX_ROOTS.test(segs[0])) return true;
  return !afterKorean && (segs.length > 1 || whole);
}
/* 손님 PC에 실제로 있는 이름일 때만 참(공백이 든 폴더 · 확장자 없는 링크 후보를 고른다) */
const existsOnDisk = p => { try { fs.lstatSync(p); return true; } catch { return false; } };
/* 따옴표 없는 글에서 경로 후보를 찾는다. 돌려주는 각 항목은 {index, value} */
function scanUnquoted(rest, out) {
  const found = [];
  const push = (index, value) => { if (value.length > 1 && !out.includes(value)) { out.push(value); found.push({index, value}); } };
  let m;
  const re = new RegExp(UNQUOTED_PATH.source, 'g');
  const trimmed = rest.trim();
  while ((m = re.exec(rest))) {
    let v = m[1] ?? m[2];
    const afterKorean = m[2] != null;
    const fileUrl = v.startsWith('//') && /file:$/i.test(rest.slice(Math.max(0, m.index - 5), m.index));
    // 웹 주소(https://)는 경로가 아니다. file:// 주소는 스킴을 걷은 경로다
    if (v.startsWith('//') && rest[m.index - 1] === ':' && !fileUrl) continue;
    // 공백이 든 따옴표 없는 경로: 다음 조각이 경로 조각이면 잇는다(C:/Example/My Work/Brief.md)
    let end = m.index + m[0].length;
    for (;;) {
      const next = NEXT_CHUNK.exec(rest.slice(end));
      if (!next || !/[\\/]/.test(next[2]) || !/^[A-Za-z0-9가-힣_.~-]/.test(next[2]) || ABS_START.test(next[2]) || /[,;)\]}>」』]$/u.test(v) || PATH_PARTICLE.test(v) || /\.[A-Za-z0-9]{1,8}$/.test(v.split(/[\\/]/).pop())) break;
      v += next[1] + next[2]; end += next[0].length;
    }
    const base = v, baseEnd = end;
    // 공백이 든 파일 이름(C:/고객/최종 보고서.pdf): 확장자가 보이는 조각까지 3조각 안에서 잇되, 위치 명사 앞에서는 멈추고 원본 조각도 보존한다(GA13 · CA1)
    let orig = null;
    if (!HAS_EXT.test(v.split(/[\\/]/).pop()) && !/[,;)\]}>」』]$/u.test(v) && !PATH_PARTICLE.test(v)) {
      const words = [];
      let at = end;
      for (let k = 0; k < 3; k++) {
        const next = NEXT_CHUNK.exec(rest.slice(at));
        if (!next || /[\\/]/.test(next[2]) || ABS_START.test(next[2])) break;
        if (/^(?:폴더|안|속|아래|중|에서)(?:$|의|에|에서|을|를|은|는|이|가|로|도|만)/u.test(next[2]) && k === 0) break;
        words.push(next[0]); at += next[0].length;
        if (HAS_EXT.test(tidyPath(next[2]))) { orig = v; v += words.join(''); end = at; break; }
        if (PATH_PARTICLE.test(next[2]) || /[,;)\]}>」』]$/u.test(next[2])) break;
      }
      if (orig) {
        const o = tidyPath(fileUrl ? fileUrlPath('file:' + orig) : orig);
        if (o !== tidyPath(fileUrl ? fileUrlPath('file:' + v) : v)) push(m.index, o);
      }
    }
    re.lastIndex = end;
    if (fileUrl) v = fileUrlPath('file:' + v);
    v = tidyPath(v);
    if (!posixRootOk(v, afterKorean, trimmed === m[0].trim() || trimmed === v)) continue;
    push(m.index, v);
    // 따옴표 없는 공백 든 폴더 · 확장자 없는 링크(C:/Work/origin link): 뒤 낱말 1~3개를 이은 이름이 실제로 있으면 그것도 넘긴다(3회차 B2③).
    // 없는 이름은 넘기지 않는다(「/home/u/work 확인해」의 없는 이름이 가장 가까운 조상 /home/u로 풀려 정상 목표를 막지 않게)
    if (!fileUrl && !HAS_EXT.test(base.split(/[\\/]/).pop())) {
      let joined = base, at = baseEnd;
      for (let k = 0; k < 3; k++) {
        const next = NEXT_CHUNK.exec(rest.slice(at));
        if (!next || ABS_START.test(next[2])) break;
        joined += next[0]; at += next[0].length;
        for (const c of new Set([joined, tidyPath(joined)])) if (c !== v && existsOnDisk(c)) push(m.index, c);
      }
    }
  }
  return found;
}
function absolutePathsIn(text) {
  const out = [];
  let rest = String(text);
  rest = rest.replace(/"([^"\n]{2,4096})"|'([^'\n]{2,4096})'|“([^”\n]{2,4096})”|`([^`\n]{2,4096})`/g, (all, a, b, c, d) => {
    let v = (a ?? b ?? c ?? d ?? '').trim();
    if (/^file:\/\//i.test(v)) v = fileUrlPath(v);
    if (!ABS_START.test(v)) return all;
    // 따옴표 조각은 통째로 넘기고, 그 안에서 공백 · 구분자 뒤에 이어진 다른 절대 경로도 함께 넘긴다(3회차 B2①)
    out.push(v);
    const inner = [];
    scanUnquoted(v, inner);
    // 통째 경로의 앞 조각은 실제로 있는 이름(공백 든 링크 등)일 때만 따로 넘긴다(「My Project (1)」의 「My」 같은 없는 조각은 넘기지 않는다)
    for (const p of inner) if (!out.includes(p) && (!v.startsWith(p) || existsOnDisk(p))) out.push(p);
    return ' '.repeat(all.length);
  });
  scanUnquoted(rest, out);
  return out;
}

/* ── 개인화 응답 ── */
async function readMotif(motifBrief, {compartment, taskSummary, account = null, timeoutMs = 3000} = {}) {
  const none = {blocked: false, caution: false, degraded: true, items: [], timedOut: false};
  if (typeof motifBrief !== 'function') return none;
  let timer;
  const timeout = new Promise(r => { timer = setTimeout(() => r({__timeout: true}), timeoutMs); timer.unref?.(); });
  let res;
  try { res = await Promise.race([Promise.resolve().then(() => motifBrief({compartment, intentEnum: motifDomain(compartment), taskSummary, account})), timeout]); }
  catch { res = null; } finally { clearTimeout(timer); }
  if (res?.__timeout) return {...none, timedOut: true};
  const b = isObj(res?.brief) ? res.brief : isObj(res) ? res : {};
  const blocked = b.blocked_high_risk === true;
  const caution = b.caution_mode === true;
  const degraded = b.degraded_no_brief === true || !Array.isArray(b.items);
  return {blocked, caution, degraded, items: degraded ? [] : b.items.slice(0, 20), timedOut: false};
}

/* ── 부서 금지 사항 ── */
/* 구조화 규칙: 「금지: auto-reply」 「금지: auto-reply/draft-send」 「block: harness-clean/save-patch」, 그리고 「메일 발송 금지」 「파일 정리 금지」 */
function prohibitionRules(dept) {
  const rules = [], free = [];
  for (const raw of Array.isArray(dept?.prohibitions) ? dept.prohibitions : []) {
    if (typeof raw !== 'string') continue;
    const t = raw.trim();
    const m = /^(?:금지|block|deny)\s*[:：]\s*([a-z][a-z-]{1,31})(?:\s*\/\s*([a-z][a-z-]{1,31}))?$/i.exec(t);
    if (m) { rules.push({capability: m[1].toLowerCase(), action: m[2] ? m[2].toLowerCase() : null}); continue; }
    if (/^(?:메일|답장)?\s*발송\s*금지$|^메일\s*보내기\s*금지$/.test(t)) { rules.push({capability: 'auto-reply', action: 'draft-send'}); continue; }
    if (/^파일\s*(?:정리|삭제)\s*금지$/.test(t)) { rules.push({capability: 'harness-clean', action: 'save-patch'}); continue; }
    if (t) free.push(t.slice(0, 200));
  }
  return {rules, free};
}
const prohibited = (dept, capability, action) => prohibitionRules(dept).rules.some(r => r.capability === capability && (r.action === null || r.action === action));

/* ── 계획 정리 ── */
const STEP_ID = /^[A-Za-z0-9_-]{1,32}$/;
function cleanArgs(value, depth = 0) {
  if (depth > 4) throw fail('CHIEF_PLAN_INVALID');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw fail('CHIEF_PLAN_INVALID'); return value; }
  if (typeof value === 'string') { if (value.length > 8000) throw fail('CHIEF_PLAN_INVALID'); return value.normalize('NFC'); }
  if (Array.isArray(value)) { if (value.length > 200) throw fail('CHIEF_PLAN_INVALID'); return value.map(v => cleanArgs(v, depth + 1)); }
  if (isObj(value)) {
    const out = {};
    for (const k of Object.keys(value).sort()) { if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k)) throw fail('CHIEF_PLAN_INVALID'); out[k] = cleanArgs(value[k], depth + 1); }
    return out;
  }
  throw fail('CHIEF_PLAN_INVALID');
}
const argsDigestOf = args => digestOf(args || {});
/* stepId 겹침, 모르는 dependsOn, 순환은 실행 전에 거절한다. 차례(위상 순서)를 돌려준다 */
function checkDag(steps) {
  const ids = new Set();
  for (const s of steps) { if (ids.has(s.stepId)) throw fail('PLAN_CYCLE_DETECTED'); ids.add(s.stepId); }
  for (const s of steps) for (const d of s.dependsOn) if (!ids.has(d) || d === s.stepId) throw fail('PLAN_CYCLE_DETECTED');
  const order = [], state = new Map();
  const by = new Map(steps.map(s => [s.stepId, s]));
  const visit = id => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) throw fail('PLAN_CYCLE_DETECTED');
    state.set(id, 1);
    for (const d of by.get(id).dependsOn) visit(d);
    state.set(id, 2);
    order.push(id);
  };
  for (const s of steps) visit(s.stepId);
  return order;
}
/* 뒤따르는 단계 모두(전이) */
function dependentsOf(steps, stepId) {
  const out = new Set(), queue = [stepId];
  while (queue.length) { const cur = queue.shift(); for (const s of steps) if (s.dependsOn.includes(cur) && !out.has(s.stepId)) { out.add(s.stepId); queue.push(s.stepId); } }
  return out;
}

function attachedTo(dept, capability, attached) {
  if (typeof attached === 'function') { try { const list = attached(dept); if (Array.isArray(list)) return list.some(x => x === capability || x?.id === capability); } catch { /* 기본 규칙 */ } }
  return !!ATTACH[capability]?.(String(dept?.name || ''));
}
/* 단계를 맡을 부서. 지정한 부서도 그 기능이 붙어 있어야 하고, 고르지 않았으면 붙은 부서 가운데 금지 사항에 걸리지 않는 부서를 고른다 */
function pickDept(departments, capability, departmentId, attached, action = null) {
  const list = Array.isArray(departments) ? departments.filter(d => isObj(d) && typeof d.id === 'string') : [];
  if (departmentId != null) {
    const d = list.find(x => x.id === departmentId);
    if (!d) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_DEPARTMENT', explicitDepartmentMismatch: true});
    if (!attachedTo(d, capability, attached)) throw fail('CHIEF_PLAN_INVALID', {reason: 'NOT_ATTACHED'});
    return d;
  }
  const att = list.filter(x => attachedTo(x, capability, attached));
  if (!att.length) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_DEPARTMENT'});
  const d = att.find(x => !prohibited(x, capability, action));
  if (!d) throw fail('CHIEF_DEPARTMENT_PROHIBITED');
  return d;
}
/* 칸에 맞는 부서만. 개인 공간은 개인 공간으로 표시한 부서만 보고, 회사 공간은 개인 공간 부서를 보지 않는다 */
function filterDepartmentsByCompartment(departments, compartment) {
  const list = Array.isArray(departments) ? departments.filter(isObj) : [];
  if (compartment === 'personal') return list.filter(d => d.compartment === 'personal');
  if (compartment === 'company') return list.filter(d => d.compartment !== 'personal');
  return [];
}

/* 날 단계 하나를 표에 맞춘 PlanStep으로. 권한 · 민감도 · 제목은 모두 코드가 정한다 */
function normalizeStep(raw, i, {departments, attached, compartment = 'company'}) {
  if (!isObj(raw)) throw fail('CHIEF_PLAN_INVALID');
  const capability = typeof raw.capability === 'string' ? raw.capability.trim() : '';
  const method = raw.method === 'snapshot' || raw.method === 'act' ? raw.method : null;
  const action = raw.action == null ? null : typeof raw.action === 'string' ? raw.action.trim() : undefined;
  if (OUT_OF_SCOPE_CAPABILITY.test(capability) || (typeof action === 'string' && OUT_OF_SCOPE_ACTION.test(action))) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
  if (!method || action === undefined) throw fail('CHIEF_PLAN_INVALID');
  const r = ruleOf(capability, method, action);
  if (!r) throw fail('CHIEF_ACTION_NOT_ALLOWED');
  // 칸 제한이 있는 규칙은 다른 칸에서 만들지 않는다
  if (!ruleAllowedIn(r, compartment)) throw fail('CHIEF_ACTION_NOT_ALLOWED');
  const dept = pickDept(departments, capability, raw.departmentId == null ? null : String(raw.departmentId), attached, method === 'snapshot' ? null : action);
  if (prohibited(dept, capability, action)) throw fail('CHIEF_DEPARTMENT_PROHIBITED');
  // 채우지 않은 인자(null)는 없는 인자와 같다. {draftId: null}과 {}가 같은 인자 · 같은 요약값이 되게 걷는다(3회차 B6)
  const args = Object.fromEntries(Object.entries(cleanArgs(isObj(raw.args) ? raw.args : {})).filter(([, v]) => v !== null));
  if (Object.keys(args).some(k => !r.args.includes(k))) throw fail('CHIEF_PLAN_INVALID');
  if (hasSecret(JSON.stringify(args))) throw fail('SECRET_IN_GOAL');
  // 필수 인자는 표의 required 하나로 검사한다(답장 초안의 채널 · 받은 글, 시안 고르기의 readId · optionId, 홈페이지 다듬기의 instruction: GA10 · 3회차 B6)
  if (r.required.some(k => typeof args[k] !== 'string' || !args[k].trim())) throw fail('CHIEF_PLAN_INVALID');
  // 고르지 않아도 되는 글 인자를 빈 글로 적은 것도 받지 않는다(「draftId: ""」가 실행기에서 없는 초안을 찾지 않게)
  if (capability === 'auto-reply' && action === 'draft-send' && 'draftId' in args && (typeof args.draftId !== 'string' || !args.draftId.trim())) throw fail('CHIEF_PLAN_INVALID');
  const stepId = typeof raw.stepId === 'string' && STEP_ID.test(raw.stepId) ? raw.stepId : raw.stepId == null ? 's' + (i + 1) : (() => { throw fail('CHIEF_PLAN_INVALID'); })();
  const dependsOn = raw.dependsOn == null ? [] : Array.isArray(raw.dependsOn) && raw.dependsOn.every(d => typeof d === 'string' && STEP_ID.test(d)) ? [...new Set(raw.dependsOn)] : (() => { throw fail('PLAN_CYCLE_DETECTED'); })();
  // 되돌릴 수 없는 2종은 답이 읽기 · 초안 · 확인 없음으로 낮춰 적어도 표대로 덮는다
  const forced = IRREVERSIBLE_ALLOWED.some(([c, a]) => c === capability && a === action);
  return {
    stepId, title: r.title, departmentId: dept.id, capability, method, action: method === 'snapshot' ? null : action, args,
    argsDigest: argsDigestOf(args),
    actionKind: forced ? 'irreversible' : r.actionKind,
    requiresApproval: forced ? true : r.requiresApproval,
    sensitivity: SENSITIVITY.includes(r.sensitivity) ? r.sensitivity : '민감', thirdParty: r.thirdParty === true,
    targetSummary: LABELS[capability] + ' 방에서 ' + r.title,
    estimatedCost: r.queue || r.actionKind === 'draft' || capability === 'auto-reply' && action === 'check-now' ? 'included' : 'none',
    estimatedMinutes: r.minutes, dependsOn,
  };
}

/* 개인화 응답의 제한 강화(계획과 실행에 같은 함수를 쓴다). 완화는 없다 */
function applyMotif(steps, motif) {
  if (motif?.blocked === true) throw fail('MOTIF_BLOCKED_HIGH_RISK');
  if (motif?.caution !== true) return steps.map(s => ({...s}));
  const drop = new Set();
  for (const s of steps) if (s.actionKind === 'irreversible') { drop.add(s.stepId); for (const d of dependentsOf(steps, s.stepId)) drop.add(d); }
  const left = steps.filter(s => !drop.has(s.stepId)).map(s => ({...s, requiresApproval: s.requiresApproval || s.actionKind === 'draft'}));
  if (!left.length) throw fail('CHIEF_PLAN_EMPTY_AFTER_CAUTION');
  return left;
}

/* 가장 강한 거절 찾기(3회차 B1). 단계 수 · 인자 모양 검사보다 먼저 모든 날 단계를 끝까지 훑어, 비밀 · 범위 밖 · 표에 없는 행동 · 부서 금지 · 이 칸에 없는 부서 · 붙지 않은 부서 가운데
   가장 강한 거절을 고른다. 앞 단계의 단순 모양 오류(빈 인자, 여섯 단계 이상)가 뒤 단계의 명시적 차단을 가려 낱말 규칙으로 새지 않게 한다.
   deptChecks가 거짓이면 부서와 무관한 거절만 본다(목표에 적힌 부서로 다시 배정하기 전) */
const STRONG_ORDER = Object.freeze(['SECRET_IN_GOAL', 'CAPABILITY_OUT_OF_SCOPE_PHASE1', 'CHIEF_ACTION_NOT_ALLOWED', 'CHIEF_DEPARTMENT_PROHIBITED', 'NO_DEPARTMENT', 'NOT_ATTACHED']);
function strongestRejection(rawSteps, {departments = [], attached = null, compartment = 'company', deptChecks = true} = {}) {
  if (!Array.isArray(rawSteps)) return null;
  const list = Array.isArray(departments) ? departments.filter(d => isObj(d) && typeof d.id === 'string') : [];
  let best = null, rank = Infinity;
  const hit = (key, err) => { const k = STRONG_ORDER.indexOf(key); if (k < rank) { rank = k; best = err; } };
  for (const raw of rawSteps) {
    if (!isObj(raw)) continue;
    let argText = '';
    try { argText = JSON.stringify(raw.args ?? {}) || ''; } catch { argText = ''; }
    if (hasSecret(argText)) hit('SECRET_IN_GOAL', fail('SECRET_IN_GOAL'));
    const capability = typeof raw.capability === 'string' ? raw.capability.trim() : '';
    const method = raw.method === 'snapshot' || raw.method === 'act' ? raw.method : null;
    const action = raw.action == null ? null : typeof raw.action === 'string' ? raw.action.trim() : undefined;
    if (OUT_OF_SCOPE_CAPABILITY.test(capability) || (typeof action === 'string' && OUT_OF_SCOPE_ACTION.test(action))) { hit('CAPABILITY_OUT_OF_SCOPE_PHASE1', fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE})); continue; }
    if (!method || action === undefined) continue;
    const r = ruleOf(capability, method, action);
    if (!r || !ruleAllowedIn(r, compartment)) { hit('CHIEF_ACTION_NOT_ALLOWED', fail('CHIEF_ACTION_NOT_ALLOWED')); continue; }
    if (!deptChecks) continue;
    const act = method === 'snapshot' ? null : action;
    if (raw.departmentId != null) {
      const d = list.find(x => x.id === String(raw.departmentId));
      if (!d) hit('NO_DEPARTMENT', fail('CHIEF_PLAN_INVALID', {reason: 'NO_DEPARTMENT', explicitDepartmentMismatch: true}));
      else if (!attachedTo(d, capability, attached)) hit('NOT_ATTACHED', fail('CHIEF_PLAN_INVALID', {reason: 'NOT_ATTACHED'}));
      else if (prohibited(d, capability, act)) hit('CHIEF_DEPARTMENT_PROHIBITED', fail('CHIEF_DEPARTMENT_PROHIBITED'));
    } else {
      const att = list.filter(x => attachedTo(x, capability, attached));
      if (att.length && att.every(x => prohibited(x, capability, act))) hit('CHIEF_DEPARTMENT_PROHIBITED', fail('CHIEF_DEPARTMENT_PROHIBITED'));
    }
  }
  return best;
}
/* 날 계획 → 검증된 PlanStep[] */
function buildPlan(rawSteps, {departments = [], attached = null, motif = null, compartment = 'company'} = {}) {
  // 고위험 차단은 빈 계획보다도 먼저 멈춘다(GA18)
  if (motif?.blocked === true) throw fail('MOTIF_BLOCKED_HIGH_RISK');
  if (!Array.isArray(rawSteps) || !rawSteps.length) throw fail('CHIEF_PLAN_INVALID');
  // 명시적 차단과 이 칸에 없는 부서(GA8)는 단계 수 · 모양 검사보다 먼저 모든 단계를 보고 가장 강한 것을 올린다(3회차 B1)
  const strong = strongestRejection(rawSteps, {departments, attached, compartment});
  if (strong) throw strong;
  if (rawSteps.length > 5) throw fail('CHIEF_PLAN_INVALID');
  // 같은 부서(또는 부서를 적지 않아 같은 기본 브랜딩 부서로 갈 단계)의 시안 만들기와 고르기는 고르기 인자(optionId · readId) 검사보다 먼저 거절한다(GA11)
  const brandDept = raw => {
    if (!isObj(raw) || raw.capability !== 'branding' || raw.method !== 'act' || typeof raw.action !== 'string') return null;
    const action = raw.action.trim();
    if (action !== 'generate' && action !== 'select') return null;
    try { return {action, dept: pickDept(departments, 'branding', raw.departmentId == null ? null : String(raw.departmentId), attached, action).id}; } catch { return null; }
  };
  const brandSteps = rawSteps.map(brandDept).filter(Boolean);
  if (brandSteps.some(x => x.action === 'select' && brandSteps.some(g => g.action === 'generate' && g.dept === x.dept))) throw fail('CHIEF_PLAN_INVALID', {reason: 'SELECT_WITH_GENERATE'});
  const steps = rawSteps.map((raw, i) => normalizeStep(raw, i, {departments, attached, compartment}));
  checkDag(steps);
  // 같은 부서에서 시안 만들기와 시안 고르기를 한 계획에 함께 두지 않는다. 새 시안 번호는 계획 때 알 수 없다(의존 유무와 상관없이: GA13).
  // 다른 부서에서 이미 만든 시안 번호로 고르는 것은 허용한다(GA3)
  for (const s of steps) {
    if (s.capability !== 'branding' || s.action !== 'select') continue;
    if (steps.some(g => g.capability === 'branding' && g.action === 'generate' && g.departmentId === s.departmentId)) throw fail('CHIEF_PLAN_INVALID', {reason: 'SELECT_WITH_GENERATE'});
  }
  const gated = applyMotif(steps, motif);
  checkDag(gated);
  return gated;
}

/* ── 빠른 시작과 낱말 규칙 계획 ── */
const TEMPLATES = Object.freeze({
  'ch-morning-triage': Object.freeze({label: '아침 점검', goal: '아침 점검', steps: Object.freeze([
    {stepId: 's1', capability: 'auto-reply', method: 'snapshot', action: null},
    {stepId: 's2', capability: 'competitors', method: 'snapshot', action: null},
    {stepId: 's3', capability: 'contests', method: 'snapshot', action: null},
  ])}),
  'ch-inquiry-draft': Object.freeze({label: '문의 답장 초안', goal: '문의 답장 초안', steps: Object.freeze([
    {stepId: 's1', capability: 'auto-reply', method: 'act', action: 'check-now', args: {channel: 'mail'}},
    {stepId: 's2', capability: 'auto-reply', method: 'snapshot', action: null, dependsOn: ['s1']},
  ])}),
  'ch-research-brief': Object.freeze({label: '경쟁사와 공모전 조사', goal: '경쟁사와 공모전 조사', steps: Object.freeze([
    {stepId: 's1', capability: 'competitors', method: 'snapshot', action: null},
    {stepId: 's2', capability: 'contests', method: 'snapshot', action: null},
    {stepId: 's3', capability: 'market-demand', method: 'snapshot', action: null},
  ])}),
  // 2단계 빠른 시작(성능 측정 초안 대상은 아니다)
  'ch-brand-homepage': Object.freeze({label: '브랜딩과 홈페이지 초안', goal: '브랜딩과 홈페이지 초안', steps: Object.freeze([
    {stepId: 's1', capability: 'branding', method: 'snapshot', action: null},
    {stepId: 's2', capability: 'homepage', method: 'snapshot', action: null},
  ])}),
});
const TEMPLATE_IDS = Object.freeze(Object.keys(TEMPLATES));
/* 성능 측정 초안을 내보낼 수 있는 빠른 시작(1단계 고정 과제 3종) */
const BENCHMARK_TEMPLATES = Object.freeze(['ch-morning-triage', 'ch-inquiry-draft', 'ch-research-brief']);
/* 붙은 부서가 없는 단계와 이 칸에서 쓰지 않는 기능은 빼고, 그 단계에 기대던 단계도 뺀다 */
function onlyAttached(raw, departments, attached, compartment = 'company') {
  const list = Array.isArray(departments) ? departments : [];
  const inComp = s => ruleAllowedIn(ruleOf(s.capability, s.method, s.method === 'snapshot' ? null : s.action), compartment);
  const ok = new Set(raw.filter(s => inComp(s) && list.some(d => attachedTo(d, s.capability, attached))).map(s => s.stepId));
  let changed = true;
  while (changed) { changed = false; for (const s of raw) if (ok.has(s.stepId) && (s.dependsOn || []).some(d => !ok.has(d))) { ok.delete(s.stepId); changed = true; } }
  return raw.filter(s => ok.has(s.stepId)).map(s => ({...s, args: s.args ? {...s.args} : {}, dependsOn: [...(s.dependsOn || [])]}));
}
const KEYWORDS = Object.freeze([
  ['competitors', /경쟁|competitor/i], ['contests', /공모전|지원\s*사업|contest/i],
  ['market-demand', /(?:시장\s*수요|시장\s*조사|수요\s*조사|시장\s*규모|(?<![가-힣])시장(?![가-힣])|\bmarket\b)/i],
  ['bizplan', /사업\s*계획|계획서|bizplan/i], ['oss', /(?:오픈\s*소스|(?<![A-Za-z])oss(?![A-Za-z]))/i], ['branding', /브랜딩|브랜드|brand/i], ['homepage', /홈페이지|웹사이트|homepage/i],
]);
/* 보내라는 분명한 지시: 시키는 꼴로 끝난 말만 친다. 「보내면」 「보내도」 「보내는」 「보내 달라는 문의」 「발송 일정」처럼 조건 · 설명 · 남의 말이거나 모호하면 발송 단계를 만들지 않는다 */
const SEND_VERB = '(?:보내|(?:발송|전송)\\s*해)', SEND_STEM = '(?:보내|(?:발송|전송)\\s*하)';
const SEND_ORDER = new RegExp('(?:' + [
  SEND_VERB + '\\s*(?:줘요?|주세요|주십시오|주시겠어요|줄래요?|주고|드려요?|드리세요|라|요)', SEND_STEM + '(?:세요|십시오|자)',
  SEND_VERB + '(?=\\s*(?:$|[.!~,…\\n]))', '(?:답장|메일|초안)(?:을|를)?\\s*' + SEND_STEM + '고(?!\\s*(?:싶|있|나|난|답|안|못))',
  '(?:발송|전송)\\s*(?:진행|부탁)(?:해\\s*(?:줘|주세요)|해요|합니다|드려요|드립니다)?',
].join('|') + ')(?![가-힣A-Za-z0-9])(?!\\s*["\'”’」』]?\\s*(?:라|란|하는|했))|(?:^|[.!?,;\\n]\\s*|\\b(?:please|and|then)\\s+)send\\b', 'i');
/* 보내지 말라는 말(부정문)과 초안만 바라는 말. 지시가 함께 있어도 이 말이 이긴다 */
const NO_SEND = /(?:보내지\s*(?:는\s*)?(?:말|마|않)|(?:보내|발송하|전송하)면\s*안|(?<![가-힣])(?:안|못)\s*(?:보내|발송|전송)|(?:보내|발송|전송)[^.!?\n]{0,12}금지|초안만[^.!?\n]{0,8}(?:보내|발송)|보내기\s*(?:금지|없이)|(?:발송|전송)\s*(?:은\s*)?(?:하지\s*(?:는\s*)?(?:말|마|않)|금지|없이|말고)|(?:don'?t|do\s+not|without)\s+send)/i;
const VIEW_ONLY = /(?:초안만\s*(?:보여|확인|봐|보기|볼)|기존\s*(?:의\s*)?(?:답장\s*)?초안)/;
/* 초안을 만들지 말라는 말과 「메일만 확인」 같은 읽기만 바라는 말: 새 문의를 읽어 초안을 쓰는 단계(check-now)도 발송도 세우지 않는다(3회차 GB4) */
const NO_DRAFT = /(?:초안|답장)\s*(?:은|는|을|를|도)?\s*(?:새로\s*)?(?:만들|쓰|작성하|생성하)지\s*(?:는\s*)?(?:말|마|않)|(?:초안|답장)\s*(?:은|는)?\s*(?:만들|쓰|작성하)면\s*안|초안\s*(?:없이|금지|말고)|(?:메일|문의|편지함)\s*(?:들)?\s*만\s*(?:확인|보여|봐|보기|볼|조회|읽어)/;
/* 발송 내역 · 정리 기록처럼 지난 기록만 보자는 말(뒤에 명시적 실행 동사가 있으면 조회 전용으로 꺾지 않는다: GA25 · GA26) */
const HISTORY_ONLY = /(?:내역|기록|이력|목록|상태)\s*(?:을|를|만)?\s*(?:확인|보여|봐|보기|볼|조회|알려)/;
const MAIL_EXEC_VERB = /(?:보내\s*줘|발송해|초안\s*(?:써|작성|만들)|답장\s*(?:써|작성|보내|발송))/;
/* 패치 · 정리 목록이나 기록을 보자는 말은 읽기다(3회차 GB5) */
const CLEAN_VIEW_ONLY = /(?:패치|정리)\s*(?:기록|내역|이력|목록|리스트|후보)|확인만|기록만|내역만|목록만|(?:보여|조회)/;
/* 파일 정리(되돌릴 수 없음)는 저장 · 실행을 시키는 말이 있을 때만 세운다. 「패치」라는 이름씨만으로는 세우지 않는다(3회차 GB5) */
const CLEAN_EXEC_VERB = /(?:패치\s*(?:를|을)?\s*(?:저장|만들|실행|적용)|정리\s*실행|정리해\s*(?:줘|주세요|주십시오|요)|정리하기)/;
/* 정리하지 말라는 말이 있으면 파일 정리 단계도 만들지 않는다 */
const NO_CLEAN = /(?:정리|패치|삭제|저장|실행)[^.!?\n]{0,8}(?:안\s*(?:돼|되)|지\s*(?:는\s*)?(?:마|말|않)|금지|말고)/;
const MAIL_EXPLICIT = /(?:이?메일|받은편지함|보낸편지함|\bmail\b|\bemail\b)/i;
const SNS_INQUIRY = /(?<![가-힣A-Za-z])(?:페이스북|인스타(?:그램)?|유튜브|틱톡|카카오톡|트위터|엑스(?=$|[^가-힣]|에|로)|(?<!메일\s)스레드|sns|댓글)/i;
/* 따옴표 · 낫표 안의 글은 남(손님)이 쓴 말이다. 실행 지시를 읽을 때는 걷는다(3회차 GB2) */
const QUOTED = /"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』/g;
const MAIL_RE = /문의|답장|메일|reply|inquir/i;
const CLEAN_RE = /안\s*쓰는\s*코드|코드\s*정리|파일\s*정리|clean/i;
/* 낱말 규칙의 모든 후보 단계(다섯 개 제한 전). usable(capability)이 거짓인 기능은 자리를 차지하지 않는다(3회차 GB10) */
function ruleCandidates(goal, usable = () => true) {
  if (outOfScopeGoal(goal)) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
  const out = [];
  let n = 0;
  const add = s => { out.push({stepId: 's' + (++n), ...s}); return 's' + n; };
  // 실행 지시(보내기 · 정리하기)는 사장님이 직접 쓴 말에서만 읽는다
  const own = String(goal).replace(QUOTED, ' ');
  if (MAIL_RE.test(goal) && usable('auto-reply')) {
    const channel = SNS_INQUIRY.test(goal) && !MAIL_EXPLICIT.test(goal) ? 'sns' : 'mail';
    // 보내기는 메일 채널일 때만(SNS 문의의 답장은 메일 발송 단계로 바꾸지 않는다: 3회차 GB3)
    const noDraft = NO_DRAFT.test(own);
    const send = channel === 'mail' && !noDraft && SEND_ORDER.test(own) && !NO_SEND.test(goal);
    // 기존 초안 · 지난 발송 기록만 보자는 말이면 새 문의를 읽지 않는다(단 명시적 실행 동사가 같이 있으면 실행한다)
    const history = HISTORY_ONLY.test(goal) && !MAIL_EXEC_VERB.test(own) && !send;
    const read = noDraft || VIEW_ONLY.test(goal) || history ? null : add({capability: 'auto-reply', method: 'act', action: 'check-now', args: {channel}});
    const look = add({capability: 'auto-reply', method: 'snapshot', action: null, dependsOn: read ? [read] : []});
    if (send) add({capability: 'auto-reply', method: 'act', action: 'draft-send', args: {}, dependsOn: [look]});
  }
  if (CLEAN_RE.test(goal) && usable('harness-clean')) {
    const look = add({capability: 'harness-clean', method: 'snapshot', action: null});
    const exec = CLEAN_EXEC_VERB.test(own);
    const cleanViewOnly = CLEAN_VIEW_ONLY.test(own) && !exec;
    if (exec && !cleanViewOnly && !NO_CLEAN.test(goal)) add({capability: 'harness-clean', method: 'act', action: 'save-patch', args: {}, dependsOn: [look]});
  }
  // 나머지 기능은 읽기(스냅숏)만 세우고, 목표 안에 먼저 나온 기능부터 둔다.
  // 브랜딩 · 홈페이지도 1단계 기능처럼 읽기만 한다. 시안 · 초안 만들기와 다듬기는 계획 AI만 세운다(낱말로 쓰기 행동을 짐작하지 않는다: 2회차 GA4 · GA5 · GA8 · GA14 · GA15 · GA16)
  const found = KEYWORDS.map(([cap, re]) => [cap, re.exec(goal)]).filter(([cap, m]) => m && usable(cap)).sort((x, y) => x[1].index - y[1].index);
  for (const [cap] of found) add({capability: cap, method: 'snapshot', action: null});
  return out;
}
/* 다섯 단계 제한은 쓸 수 있는 후보에 건다. 단계는 앞 단계에만 기대므로 앞에서 자른 목록도 비순환이다 */
const ruleSteps = (goal, usable) => ruleCandidates(goal, usable).slice(0, 5);

/* 계획 AI에 건네는 시안 고르기 규칙(본체 계획 프롬프트와 같은 글: A1) */
const SELECT_RULE = '같은 부서에서 branding:generate와 branding:select를 한 계획에 함께 넣지 않는다. 새 시안을 만들 때는 generate만 계획하고, select는 이미 만들어진 readId와 optionId를 고를 때만 쓴다.';
/* 목표에 그대로 적힌 부서(긴 이름부터 맞추고, 맞춘 자리는 짧은 이름이 다시 쓰지 않는다).
   이름 앞은 낱말 경계여야 하고(「해외영업부」의 「영업부」가 아니다), 이름 뒤는 끝 · 공백 · 문장부호 또는 조사만 온다(「운영부담」 「개발부족」 「영업부진」 「영업부터」 「기획부분」은 부서가 아니다: 3회차 B5).
   돌려주는 목록의 where는 부서마다 목표에서 이름이 나온 자리다(단계를 맡을 부서를 고를 때 쓴다: 3회차 GB9) */
const DEPT_TAIL = '(?=(?:의|에서|에게|에|은|는|이|가|을|를|와|과|도|만|으로|로|랑|이랑|께서|께)?(?![가-힣A-Za-z0-9]))';
function namedDepartments(goal, depts) {
  let rest = String(goal || '');
  const named = [];
  named.where = new Map();
  const list = depts.filter(d => isObj(d) && typeof d.id === 'string' && typeof d.name === 'string' && d.name.trim())
    .sort((x, y) => y.name.trim().length - x.name.trim().length);
  for (const d of list) {
    const name = d.name.trim();
    const at = new RegExp('(?<![가-힣A-Za-z0-9])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + DEPT_TAIL, 'g');
    const spots = [...rest.matchAll(at)].map(m => m.index);
    if (!spots.length) continue;
    named.push(d);
    named.where.set(d.id, spots);
    rest = rest.replace(at, ' '.repeat(name.length));
  }
  return named;
}
/* 목표에서 그 기능을 가리키는 낱말이 나온 자리 */
const CAP_WORDS = Object.freeze({...Object.fromEntries(KEYWORDS), 'auto-reply': MAIL_RE, 'harness-clean': CLEAN_RE});
const capSpots = (goal, cap) => (CAP_WORDS[cap] ? [...String(goal || '').matchAll(new RegExp(CAP_WORDS[cap].source, CAP_WORDS[cap].flags.replace('g', '') + 'g'))].map(m => m.index) : []);
/* 기능을 맡을 수 있는 적힌 부서가 여럿이면, 그 기능 낱말 바로 앞에 적힌 부서(없으면 바로 뒤)를 고른다. 가릴 수 없으면 임의로 고르지 않는다 */
function nearestNamed(fit, named, goal, cap) {
  if (fit.length === 1) return fit[0];
  const spots = capSpots(goal, cap);
  if (!spots.length) return null;
  const score = d => Math.min(...(named.where?.get(d.id) || []).flatMap(p => spots.map(c => (p <= c ? c - p : 1e6 + p - c))));
  const ranked = fit.map(d => [d, score(d)]).sort((x, y) => x[1] - y[1]);
  return ranked[0][1] === ranked[1][1] ? null : ranked[0][0];
}
/* 부서를 적지 않은 단계와 계획 AI가 목표에 없는 부서를 고른 단계는 목표에 적힌 부서 가운데 그 기능이 붙은 부서로 보낸다.
   이 칸에 아예 없는 부서 번호는 고쳐 주지 않고 그대로 두어 buildPlan이 거절한다(GA8).
   적힌 부서 어디에도 붙지 않은 기능이면 다른 부서로 몰래 돌리지 않고 거절한다(2회차 GA12).
   붙은 적힌 부서가 여럿이면 업무 낱말에 붙은 부서를 고르고, 가릴 수 없으면 거절한다(3회차 GB9) */
function assignNamedDepts(raw, named, attached, depts, goal = '') {
  if (!named.length) return raw;
  const other = id => depts.some(d => d.id === id) && !named.some(d => d.id === id);
  return raw.map(s => {
    if (!isObj(s) || (s.departmentId != null && !other(String(s.departmentId)))) return s;
    const cap = typeof s.capability === 'string' ? s.capability.trim() : '';
    const fit = named.filter(d => attachedTo(d, cap, attached));
    if (!fit.length) throw fail('CHIEF_PLAN_INVALID', {reason: 'NOT_ATTACHED', explicitDepartmentMismatch: true});
    const pick = nearestNamed(fit, named, goal, cap);
    if (!pick) throw fail('CHIEF_PLAN_INVALID', {reason: 'DEPARTMENT_AMBIGUOUS', explicitDepartmentMismatch: true});
    return {...s, departmentId: pick.id};
  });
}
/* 계획 만들기: 빠른 시작 → 계획 AI 차례 → 낱말 규칙 순서 */
async function makePlan({goal, template = null, departments = [], attached = null, plannerTurn = null, motif = null, model = null, compartment = 'company', account = null}) {
  // 고위험 차단은 빠른 시작 · 계획 AI · 낱말 규칙보다 먼저 멈춘다
  if (motif?.blocked === true) throw fail('MOTIF_BLOCKED_HIGH_RISK');
  if (template != null && !TEMPLATE_IDS.includes(template)) throw fail('CHIEF_GOAL_INVALID');
  const depts = Array.isArray(departments) ? departments : [];
  const guidance = depts.flatMap(d => prohibitionRules(d).free.map(t => ({departmentId: d.id, rule: t})));
  let raw = null, source = 'rules', templateComplete = null;
  if (template) {
    raw = onlyAttached(TEMPLATES[template].steps.map(s => ({...s})), depts, attached, compartment); source = 'template';
    // 붙은 부서가 없어 빠진 단계가 있으면 실행은 하되 빠른 시작 실적으로는 치지 않는다
    templateComplete = raw.length === TEMPLATES[template].steps.length;
  }
  else if (typeof plannerTurn === 'function') {
    // 1단계 밖 목표는 계획 AI에 넘기기 전에 막는다(AI가 돌려 계획하지 못하게)
    if (outOfScopeGoal(goal)) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
    const capsOf = d => CAPABILITIES.filter(c => attachedTo(d, c, attached));
    // 이 칸에서 쓰지 않는 기능은 계획 AI에 건네지 않는다
    const live = new Set(depts.flatMap(capsOf).filter(c => capabilityAllowedIn(c, compartment)));
    let extraCaution = false;
    try {
      const res = await plannerTurn({taskSummary: maskGoal(goal, 1000), compartment, model, account, items: motif?.items || [], motifTimedOut: motif?.timedOut === true, motifDegraded: motif?.degraded === true,
        onCaution: () => { extraCaution = true; },
        // 행동마다 채울 수 있는 인자 키를 함께 건넨다(나머지 키는 null: 카본 A1)
        capabilities: CAPABILITIES.filter(c => live.has(c)).map(c => ({capability: c, name: LABELS[c], snapshot: !!CHIEF_ACTION_TABLE[c].snapshot[null], actions: Object.keys(CHIEF_ACTION_TABLE[c].act),
          actionArgs: Object.fromEntries(Object.entries(CHIEF_ACTION_TABLE[c].act).map(([a, r]) => [a, [...r.args]])),
          // 행동마다 반드시 채울 인자(2회차 GA9)
          requiredArgs: Object.fromEntries(Object.entries(CHIEF_ACTION_TABLE[c].act).map(([a, r]) => [a, [...r.required]]))})),
        departments: depts.map(d => ({id: d.id, name: d.name, capabilities: capsOf(d).filter(c => capabilityAllowedIn(c, compartment)), prohibited: prohibitionRules(d).rules})),
        guidance: guidance.map(g => ({...g, rule: maskGoal(g.rule, 200)})),
        limits: '부서 금지 사항 가운데 자유 서술 규칙은 안내로만 전달되며 코드가 막지 않습니다. ' + SELECT_RULE});
      // 계획 AI 쪽 개인화가 주의 모드면 제한을 강화한다(완화는 없다)
      if (res?.caution === true) extraCaution = true;
      if (Array.isArray(res?.steps)) { raw = res.steps; source = 'ai'; }
    } catch (e) { if (['AUTH_CHANGED', 'MOTIF_BLOCKED_HIGH_RISK'].includes(e?.code)) throw e; raw = null; }
    if (extraCaution) motif = {...(motif || {}), caution: true};
  }
  // 빠른 시작이 아닌 계획(낱말 규칙 · 부서를 비워 둔 AI 단계)은 목표에 적힌 부서를 따른다(2회차 GA12)
  const named = template ? [] : namedDepartments(goal, depts);
  // 낱말 규칙은 이 칸에서 쓰고 부서가 붙은 기능만 후보로 세운 뒤 다섯 단계로 자른다(붙지 않은 기능이 자리를 먼저 차지하지 않게: 3회차 GB10)
  const usable = cap => capabilityAllowedIn(cap, compartment) && depts.some(d => isObj(d) && attachedTo(d, cap, attached));
  const rules = () => assignNamedDepts(onlyAttached(ruleSteps(goal, usable), depts, attached, compartment), named, attached, depts, goal);
  if (!raw) raw = rules();
  else if (source === 'ai') {
    // 부서와 무관한 명시적 차단은 적힌 부서로 다시 배정(NOT_ATTACHED 거절)하기 전에 먼저 올린다(3회차 B1)
    // (표에 없는 행동과 적힌 부서의 NOT_ATTACHED는 둘 다 낱말 규칙으로 돌리지 않는 거절이라 기존 순서를 둔다)
    const strong = strongestRejection(raw, {departments: depts, attached, compartment, deptChecks: false});
    if (strong && ['SECRET_IN_GOAL', 'CAPABILITY_OUT_OF_SCOPE_PHASE1'].includes(strong.code)) throw strong;
    raw = assignNamedDepts(raw, named, attached, depts, goal);
  }
  if (!raw.length) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_STEPS'});
  let steps;
  try { steps = buildPlan(raw, {departments: depts, attached, motif, compartment}); }
  catch (e) {
    // AI 계획의 모양이 틀리거나 붙은 부서가 없으면 낱말 규칙 계획으로 회수한다. 표에 없는 행동(CHIEF_ACTION_NOT_ALLOWED) 등 명시적 차단은 그대로 올린다.
    // 이 칸에 없는 부서를 적은 계획(GA8)과 같은 부서의 시안 만들기 · 고르기 동시 계획(GA13)은 낱말 규칙으로 돌려 통과시키지 않는다
    // AI가 고른 부서에 그 기능이 붙어 있지 않은 계획(NOT_ATTACHED)도 다른 부서의 계획으로 바꾸지 않는다(GA4)
    if (source !== 'ai' || e?.code !== 'CHIEF_PLAN_INVALID' || e?.explicitDepartmentMismatch === true || e?.reason === 'SELECT_WITH_GENERATE' || e?.reason === 'NOT_ATTACHED') throw e;
    const back = rules();
    if (!back.length) throw e;
    raw = back; source = 'rules';
    steps = buildPlan(raw, {departments: depts, attached, motif, compartment});
  }
  return {steps, source, guidance, caution: motif?.caution === true, templateComplete: template ? templateComplete === true && steps.length === TEMPLATES[template].steps.length : null};
}

module.exports = {CAPABILITIES, LABELS, CHIEF_ACTION_TABLE, IRREVERSIBLE_ALLOWED, SENSITIVITY, TEMPLATES, TEMPLATE_IDS, BENCHMARK_TEMPLATES, SELECT_RULE, MANUAL_GUIDE, ruleOf, rankOf, higher,
  checkGoal, maskGoal, motifDomain, absolutePathsIn, readMotif, prohibitionRules, prohibited, cleanArgs, argsDigestOf, checkDag, dependentsOf, normalizeStep,
  applyMotif, buildPlan, makePlan, ruleSteps, ruleCandidates, strongestRejection, namedDepartments, assignNamedDepts, attachedTo, pickDept, filterDepartmentsByCompartment, outOfScopeGoal, ruleAllowedIn, capabilityAllowedIn};
