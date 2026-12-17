'use strict';
/*
 * 솔리오 치프 1단계 계획기. 한 줄 목표를 최대 5단계의 비순환 계획(PlanStep[])으로 만든다.
 * - 권한은 코드에 고정한 표(CHIEF_ACTION_TABLE[capability][method][action])에서만 정한다. 계획 답(사람 · AI)이 낮춰 적어도 표가 덮는다.
 *   스냅숏은 action이 null이라 표의 열쇠도 'null'이다(CHIEF_ACTION_TABLE.x.snapshot[null]).
 * - 표에 없는 조합은 CHIEF_ACTION_NOT_ALLOWED, 결제 · 충전 · SNS 직접 게시는 CAPABILITY_OUT_OF_SCOPE_PHASE1.
 * - 개인화 응답은 제한을 강화하는 쪽으로만 덧씌운다: ① blocked_high_risk 중단 ② caution_mode 되돌릴 수 없는 단계(와 그 뒤 단계) 제외 · 초안도 확인 받기
 *   ③ degraded_no_brief 또는 3초 안에 답이 없으면 items: []로 잇되 ②는 그대로 둔다.
 * - 계획을 만드는 AI 차례(plannerTurn)는 본체가 넣어 준다. 자유 목표 글은 계획 AI가 있어야 계획하고, 없거나 실패하면 정직하게 멈춘다.
 *   빠른 시작(TEMPLATES)은 계획 AI 없이 쓴다. 목표 글을 낱말 규칙으로 짐작해 계획하지 않는다(5회차 기획 판단: 같은 자리의 P1이 세 검수 연속으로 났고,
 *   12-12 솔리오 정의에 따라 목표 한 줄 입구는 3단계에 걷는다).
 * - 오래 걸리는 큐 작업(rule.queue)은 맡기기까지만 한다. 그 끝남을 기다리거나 짐작하지 않으므로 큐 단계에 기대는(dependsOn) 단계는 계획에서 거절한다.
 * - 2단계(2A): 브랜딩 · 홈페이지의 초안 만들기(act)를 더한다. 모든 단계는 departmentId로 그 칸의 부서에 속한다(부서 소속 · 칸 격리 단일 규칙).
 *   아이디어 정리 · 오늘 일감 연동은 하위 기능 개편과 함께 2B에서 다룬다. 결제 · 충전 · SNS 게시 차단과 칸 격리는 그대로다.
 */
const {hasSecret} = require('./solio-member-file.cjs');
const {digestOf} = require('./solio-chief-store.cjs');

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
      'mail-brief': rule({title: '메일 비서에게 최근 메일 보고 받기', compartments: ['company'], sensitivity: '민감', thirdParty: true, args: ['query'], snapshotKeys: ['total','urgent','replies','direct','optional','partial']}),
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
/* 결제 · 충전 · SNS 게시를 시키는 목표는 목표 글을 정규식으로 읽어 가르지 않는다(5회차 GB9 · GB10: 절 나누기와 문맥 면제가 꼬리를 물었다).
   계획 AI가 그런 목표에 outOfScope로 답하면 수동 안내로 멈추고, 실제 차단은 코드 고정 표(위 두 정규식과 CHIEF_ACTION_TABLE)가 단계마다 한다 */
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
/* 날짜(2026.12.13 · 2026-12-13 · 2026/12/13 · 2026 12 13)와 날짜 범위(2026.12.01 - 2026.12.15). 개인정보가 새지 않는 쪽으로 고른다(7회차 GA1 · 카본 A1).
   - 앞에 숫자 묶음이 붙어 있거나, 뒤에 하이픈 · 점 · 빗금으로 숫자 묶음이 하나라도 더 이어지면(자릿수와 상관없이) 날짜가 아니라 계좌 · 전화의 일부로 본다(2026-12-13-45).
   - 공백으로 나눈 날짜는 뒤에 공백과 단위 없는 숫자가 더 오면 날짜로 보지 않는다(2026 12 13 45. 2026 12 13 14시는 날짜다).
   - 뒤에 공백과 세 자리 넘는 숫자가 단위 없이 오면 계좌로 본다(2026-12-13 123456). 단위가 붙은 수(100명 · 1500원)와 시각(14시)은 날짜로 남긴다 */
const DATE_BODY = n => '(?:19|20)\\d{2}([.\\-\\/ ]) ?\\d{1,2}\\' + n + ' ?\\d{1,2}';
const DATE_NOT_BEFORE = '(?<!\\d[ \\t.\\-\\/\\u2010-\\u2015\\u2212]{0,3})';
const DATE_RANGE = new RegExp(DATE_NOT_BEFORE + DATE_BODY(1) + '[ \\t]{0,3}[~\\-\\u2010-\\u2015\\u2212][ \\t]{0,3}' + DATE_BODY(2), 'g');
const DATE_ONE = new RegExp(DATE_NOT_BEFORE + DATE_BODY(1), 'g');
/* 날짜 바로 뒤가 계좌 · 전화의 이어짐이 아닌가. sep는 그 날짜(범위면 뒤 날짜)의 구분자다 */
function dateEndsHere(rest, sep) {
  if (/^\d/.test(rest)) return false;
  if (/^[ \t]{0,3}[.\-\/\u2010-\u2015\u2212][ \t]{0,3}\d/.test(rest)) return false;
  if (sep === ' ' && /^[ \t]+\d+(?![\d가-힣])/.test(rest)) return false;
  if (/^[ \t]{1,3}\d{3,}(?![\d가-힣])/.test(rest)) return false;
  return true;
}
/* 찾은 날짜(범위면 둘 다)가 모두 달 1~12 · 날 1~31이어야 날짜다 */
const realDates = m => [...m.matchAll(/(?:19|20)\d{2}[.\-\/ ] ?(\d{1,2})[.\-\/ ] ?(\d{1,2})/g)].every(([, mo, dd]) => +mo >= 1 && +mo <= 12 && +dd >= 1 && +dd <= 31);
/* 날짜 한 덩이(범위 또는 한 개)를 그 자리에서 보고, 날짜면 keep으로 맡긴다. 마지막 두 인자는 자리와 원문이고, 그 앞이 마지막 날짜의 구분자다 */
const keepDate = keep => (m, ...a) => {
  const pos = a[a.length - 2], whole = a[a.length - 1], sep = a[a.length - 3];
  return realDates(m) && dateEndsHere(whole.slice(pos + m.length), sep) ? keep(m) : m;
};
function maskGoal(text, maxLen = 600) {
  // 날짜는 가림 전에 따로 두었다가 되돌린다. 「2026.12.13 14시」처럼 뒤의 숫자와 이어져 계좌로 가려지지 않게 한다(6회차 GA3)
  const kept = [];
  const keep = m => { kept.push(m); return '\u0000' + 'k'.repeat(kept.length) + '\u0000'; };
  return String(text)
    .replace(/\u0000/g, '')
    .replace(DATE_RANGE, keepDate(keep))
    .replace(DATE_ONE, keepDate(keep))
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
    // 긴 숫자 덩이: 공백 · 하이픈 · 점으로 나눈 숫자가 모두 9자리 이상이면 묶음 모양과 상관없이 통째로 가린다. 묶음 모양 계좌 규칙보다 먼저 해서 앞 묶음만 가리고 뒤 숫자를 남기지 않는다(7회차 카본 A1: 2024-05-12-09-123456)(「123 456789 01 234」: 5회차 GB1).
    // 복사해 붙인 글에 흔한 유니코드 하이픈(‐ ‑ ‒ – — ― −)도 구분자로 본다(5회차 카본 B10)
    .replace(/(?<![\d])\d(?:[ \t.\-\u2010-\u2015\u2212]{0,3}\d){8,}(?![\d])/g, '[계좌]')
    .replace(new RegExp(`(?<![\\d])\\d{2,6}${PH_H}\\d{2,6}${PH_H}\\d{2,8}(?:${PH_H}\\d{1,4})?(?![\\d])`, 'g'), '[계좌]')
    .replace(new RegExp(`(?<![\\d])\\d{2,6}${PH_S1}\\d{2,6}${PH_S1}\\d{4,8}(?![\\d])`, 'g'), '[계좌]')
    .replace(/(?<![\d])\d{10,16}(?![\d])/g, '[계좌]')
    .replace(/\u0000(k+)\u0000/g, (_, k) => kept[k.length - 1])
    .slice(0, maxLen);
}
const motifDomain = compartment => (compartment === 'company' ? 'work_biz' : 'routine_life');
/* ── 글 속 경로 ──
   목표 글과 계획 AI가 채운 글 인자에서는 경로의 끝(공백 든 폴더 · 조사 · 따옴표)을 짐작하지 않는다(5회차 GB11: 짐작이 꼬리를 물었다).
   경로처럼 보이는 조각이 하나라도 있으면 그 글은 받지 않는다. 실제로 파일을 만지는 경로는 구조 인자(paths)와 부서 폴더로만 받는다.
   경로로 보는 조각: 드라이브 글자(C:\ · C:/), 네트워크 공유(\\server, 섞인 빗금 \/server · /\server: 5회차 카본 B7), file: 주소, 집 폴더(~/문서),
   글 처음 · 공백 · 따옴표 · 괄호 · 구분자 · 한글 바로 뒤의 역슬래시 이름(\문서, \Windows), 글 처음 · 공백 · 따옴표 · 괄호 · 구분자 뒤의 빗금 이름(/Users, /2026),
   한글 바로 뒤에 빗금과 알려진 뿌리 폴더(폴더/Users, 설정/etc, 「폴더/Downloads」), 한글 바로 뒤에 빗금이 둘 넘게 이어져 확장자로 끝나는 파일(폴더/Downloads/견적.pdf).
   「메일/SNS」 「경쟁사/공모전」 「1분기/2분기」 「A/B」 같은 병기와 https:// 주소는 경로가 아니다(6회차 카본 A2).
   웹 주소에 없는 꼴(드라이브 · 역슬래시 · file: · ~/)은 원문 그대로에서 보고, 빗금 꼴만 웹 주소를 걷은 글에서 본다. 웹 주소를 걷다가 그 뒤에 붙은 경로까지
   지우지 않는다(7회차 GA3 · 카본 A2: https://a.example,C:\고객\명단.xlsx) */
const PATH_ROOTS = 'Users|home|etc|var|usr|opt|tmp|srv|root|mnt|media|Volumes|private|bin|sbin|lib|dev|proc|sys|boot|Library|Applications|System|Windows|ProgramData|AppData|Program Files|'
  + 'Downloads|Documents|Desktop|Pictures|Music|Videos|OneDrive|Dropbox';
const PATH_STRONG = new RegExp([
  /(?<![A-Za-z0-9])[A-Za-z]:[\\/]/.source,
  /\\[\\/]|\/\\/.source,
  // 역슬래시로 둘러싼 이름(a\..\b · x\문서\y)은 앞 글자와 상관없이 경로다(7회차 카본 A2)
  /\\[\p{L}\p{N}._~-]+\\/u.source,
  /(?<![A-Za-z0-9])file:/.source,
  /~[\\/]/.source,
  /(?:^|[\s"'“”‘’`(\[{<「『=:,;|，；、가-힣])\\(?=[\p{L}\p{N}._~])/u.source,
].join('|'), 'iu');
const PATH_SLASH = new RegExp([
  /(?:^|[\s"'“”‘’`(\[{<「『=:,;|，；、])\/(?=[\p{L}\p{N}._~])/u.source,
  '[가-힣]\\/(?:' + PATH_ROOTS + ')(?![\\p{L}\\p{N}._~-])',
  // 조각 길이 · 깊이에 상한을 두어 아주 긴 글에서도 한 자리를 끝까지 훑지 않는다
  /[가-힣]\/(?:[^\s/\\"'“”‘’`<>「」『』]{1,64}\/){1,8}[^\s/\\"'“”‘’`<>「」『』]{1,64}?\.[A-Za-z][A-Za-z0-9]{0,4}(?![\p{L}\p{N}])/u.source,
].join('|'), 'iu');
/* http · https 주소 한 덩이. 공백 · 따옴표 · 꺾쇠 · 역슬래시와 목록 구분자(, ; | ， ； 、) 앞에서 끊는다. 괄호는 주소 안에 둔다(https://a.example/(ko)/상품).
   주소 속 한글 경로(https://가게.예시/상품/detail)를 파일 경로로 보지 않게 빗금 꼴을 보기 전에 걷는다(6회차 GA4) */
const WEB_URL = /\bhttps?:\/\/[^\s"'`<>\\「」『』“”‘’,;|，；、]+/giu;
const mentionsPath = text => {
  const s = String(text ?? '');
  return PATH_STRONG.test(s) || PATH_SLASH.test(s.replace(WEB_URL, ' '));
};
/* file:// 주소는 스킴을 걷은 경로로 본다(file:///C:/a → C:/a, file://localhost/Users/a → /Users/a, file://host/share/a → \\host\share\a) */
function fileUrlPath(v) {
  let p = String(v);
  // 글자 풀기를 드라이브 앞 빗금 걷기보다 먼저 한다(file:///C%3A/a · file:///C:%2Fa도 C:/a로: 3회차 B2②).
  // 잘못된 %가 하나 섞여도 나머지 바른 %XX 묶음은 푼다(5회차 카본 B8)
  p = p.replace(/(?:%[0-9A-Fa-f]{2})+/g, m => { try { return decodeURIComponent(m); } catch { return m; } });
  // 드라이브 글자 앞의 빗금 수와 상관없이 드라이브 경로다(file:C:/a · file:/C:/a · file://C:\a · file://localhost/C:/a: 7회차 Q3)
  const drive = /^file:(?:\/\/localhost)?\/{0,3}([A-Za-z]:[\\/].*)$/is.exec(p);
  if (drive) return drive[1];
  const unc = /^file:\/\/([^/?#]+)(\/.*)$/i.exec(p);
  // 빗금 둘 뒤의 드라이브 글자(file://C:/a)는 공유 이름이 아니라 드라이브다(5회차 카본 B8)
  if (unc && /^[A-Za-z]:$/.test(unc[1])) {
    p = unc[1] + unc[2];
  } else if (unc && unc[1].toLowerCase() !== 'localhost') {
    p = '\\\\' + unc[1] + unc[2].replace(/\//g, '\\');
  } else {
    p = p.replace(/^file:\/\/(?:localhost)?(?=\/)/i, '');
    if (/^\/[A-Za-z]:[\\/]/.test(p)) p = p.slice(1);
  }
  return p;
}
/* 값 전체가 경로 하나인 글(구조 인자 · 확정 페이로드의 칸)이면 그 경로, 아니면 null. 줄바꿈이 든 글은 경로 하나가 아니다(글자를 푼 뒤에도 본다).
   역슬래시 하나로 시작하는 경로(\Windows: 지금 드라이브의 뿌리)도 경로로 돌려 경계 가드가 본다(6회차 카본 A3).
   경로로 돌리지 못한 file: · ~/ 꼴은 mentionsPath가 글 속 경로로 막는다 */
function pathValueOf(v) {
  if (typeof v !== 'string' || /[\r\n]/.test(v)) return null;
  const t = /^file:/i.test(v) ? fileUrlPath(v) : v;
  if (/[\r\n]/.test(t)) return null;
  // 집 폴더(~)로 시작하는 값도 경로다. 실행기는 이런 경로를 받지 않는다(8회차 GA8)
  return /^(?:[A-Za-z]:[\\/]|[\\/]|~(?:[\\/]|$))/.test(t) ? t : null;
}

/* ── 개인화 응답 ── */
async function readMotif(motifBrief, {compartment, taskSummary, account = null, timeoutMs = 3000} = {}) {
  const none = {blocked: false, caution: false, degraded: true, items: [], timedOut: false};
  if (typeof motifBrief !== 'function') return none;
  let timer;
  const timeout = new Promise(r => { timer = setTimeout(() => r({__timeout: true}), timeoutMs); timer.unref?.(); });
  let res;
  try { res = await Promise.race([Promise.resolve().then(() => motifBrief({compartment, intentEnum: motifDomain(compartment), taskSummary, account})), timeout]); }
  // 로그인이 바뀌었거나 고위험으로 막힌 답은 「개인화 없음」으로 바꾸지 않고 그대로 올린다(5회차 GB14). 그 밖의 오류만 개인화 없이 잇는다
  catch (e) { if (['AUTH_CHANGED', 'MOTIF_BLOCKED_HIGH_RISK'].includes(e?.code)) throw e; res = null; } finally { clearTimeout(timer); }
  if (res?.ok === false && ['AUTH_CHANGED', 'MOTIF_BLOCKED_HIGH_RISK'].includes(res?.code)) throw fail(res.code);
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
/* 단계를 맡을 부서. 지정한 부서도 그 기능이 붙어 있어야 한다. 고르지 않았으면 그 기능이 붙고 금지 사항에 걸리지 않는 부서가 하나뿐일 때만 그 부서다.
   둘 이상이면 목록 차례로 임의로 고르지 않고 거절한다(5회차 GB6 · GB7 · GB8: 목표 글의 부서 이름을 짐작하던 길을 걷었다). 빠른 시작은 makePlan이 부서를 먼저 정해 넘긴다 */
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
  const free = att.filter(x => !prohibited(x, capability, action));
  if (!free.length) throw fail('CHIEF_DEPARTMENT_PROHIBITED');
  if (free.length > 1) throw fail('CHIEF_PLAN_INVALID', {reason: 'DEPARTMENT_AMBIGUOUS'});
  return free[0];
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
  // 큐 단계(오래 걸리는 작업)는 맡기기까지만 하므로, 그 결과에 기대는 단계는 세우지 않는다(5회차 기획 판단)
  const byId = new Map(steps.map(x => [x.stepId, x]));
  for (const x of steps) for (const d of x.dependsOn) { const dep = byId.get(d); if (dep && ruleOf(dep.capability, dep.method, dep.action)?.queue === true) throw fail('CHIEF_PLAN_INVALID', {reason: 'DEPENDS_ON_HANDOFF'}); }
  // 같은 기능의 앞 단계에 기대는 단계는 그 앞 단계와 같은 부서에서 한다. 한 작업 사슬(읽기 → 초안 → 보내기)이 두 부서로 갈라지지 않는다(5회차 카본 B11)
  for (const x of steps) for (const d of x.dependsOn) { const dep = byId.get(d); if (dep && dep.capability === x.capability && dep.departmentId !== x.departmentId) throw fail('CHIEF_PLAN_INVALID', {reason: 'DEPARTMENT_AMBIGUOUS'}); }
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

/* ── 빠른 시작 ── */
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
  'ch-mail-brief': Object.freeze({label: '메일 비서', goal: '메일 비서', steps: Object.freeze([
    {stepId:'s1', capability:'auto-reply', method:'act', action:'mail-brief'},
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
/* 계획 AI에 건네는 시안 고르기 규칙(본체 계획 프롬프트와 같은 글: A1) */
const SELECT_RULE = '같은 부서에서 branding:generate와 branding:select를 한 계획에 함께 넣지 않는다. 새 시안을 만들 때는 generate만 계획하고, select는 이미 만들어진 readId와 optionId를 고를 때만 쓴다.';
/* 계획 AI에 건네는 계획 규칙(본체 계획 프롬프트와 같은 글) */
const PLAN_RULES = '결제, 충전, SNS 게시를 해 달라는 목표면 steps를 비우고 outOfScope를 true로 답한다. 각 단계의 departmentId는 departments의 id 가운데 그 기능이 붙은 부서로 꼭 채운다. handoffActions에 든 행동은 맡기기까지만 하므로 그 단계에 dependsOn으로 기대는 단계를 만들지 않는다. 목표와 인자에 폴더나 파일 경로를 적지 않는다.';
/* 빠른 시작의 부서: 기능마다 그 기능이 붙고, 빠른 시작이 그 기능에 쓰는 행동 어느 것에도 금지 사항이 걸리지 않는 부서에 그 기능의 단계를 모두 맡긴다.
   같은 기능의 앞뒤 단계가 서로 다른 부서로 갈리지 않는다. 붙은 부서가 모두 금지에 걸리면 거절한다.
   맡을 수 있는 부서가 하나면 그 부서에 맡기고, 둘 넘으면 짐작하지 않고 사람이 고른다(7회차 유호님 「고르는 칸 만들기」).
   고를 것은 CHIEF_DEPARTMENT_CHOICE의 choices로 돌려준다. pick은 사람이 고른 {기능: 부서 id}다. 고른 부서가 그사이 맡을 수 없게 됐으면
   남은 부서가 하나뿐이어도 그 부서로 바꾸지 않고 다시 고르게 한다(8회차 GA6: 사람이 고르지 않은 부서로 계획하지 않는다) */
const deptLabel = d => (typeof d.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 40) : d.id);
function templateDepts(raw, depts, attached, pick = null) {
  const list = depts.filter(d => isObj(d) && typeof d.id === 'string');
  const chosen = new Map(), choices = [];
  for (const cap of new Set(raw.map(x => x.capability))) {
    const acts = raw.filter(x => x.capability === cap).map(x => (x.method === 'snapshot' ? null : x.action));
    const att = list.filter(d => attachedTo(d, cap, attached));
    const ok = att.filter(x => acts.every(a => !prohibited(x, cap, a)));
    if (!ok.length) throw fail(att.length ? 'CHIEF_DEPARTMENT_PROHIBITED' : 'CHIEF_PLAN_INVALID', att.length ? {} : {reason: 'NO_DEPARTMENT'});
    const want = isObj(pick) && typeof pick[cap] === 'string' ? pick[cap] : null;
    const picked = want ? ok.find(d => d.id === want) : null;
    if (picked) chosen.set(cap, picked.id);
    else if (ok.length === 1 && !want) chosen.set(cap, ok[0].id);
    else choices.push({capability: cap, name: LABELS[cap], departments: ok.map(d => ({id: d.id, name: deptLabel(d)}))});
  }
  if (choices.length) throw fail('CHIEF_DEPARTMENT_CHOICE', {choices});
  return raw.map(x => ({...x, departmentId: chosen.get(x.capability)}));
}
/* 빠른 시작 단계에 부서를 정한다. 이 칸의 부서만 보고, 고를 것이 남으면 CHIEF_DEPARTMENT_CHOICE로 멈춘다(실행기는 개인화를 부르기 전에 이것부터 본다) */
function templatePick(template, {departments = [], attached = null, compartment = 'company', pick = null} = {}) {
  if (!TEMPLATE_IDS.includes(template)) throw fail('CHIEF_GOAL_INVALID');
  const depts = filterDepartmentsByCompartment(departments, compartment);
  const kept = onlyAttached(TEMPLATES[template].steps.map(x => ({...x})), depts, attached, compartment);
  if (!kept.length) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_STEPS'});
  return {kept, steps: templateDepts(kept, depts, attached, pick)};
}
/* 계획 AI가 없을 때(본체가 넣지 않았거나 CLI · 권한이 없다)의 오류 코드 */
const PLANNER_GONE = Object.freeze(['NO_CLI', 'NOT_ALLOWED']);
/* 계획 만들기: 빠른 시작이면 고정 단계, 아니면 계획 AI 차례. 계획 AI가 없거나 실패하면 다른 길로 회수하지 않고 멈춘다 */
async function makePlan({goal, template = null, departments = [], attached = null, plannerTurn = null, motif = null, model = null, compartment = 'company', account = null, alive = null, pick = null}) {
  // 고위험 차단은 빠른 시작 · 계획 AI보다 먼저 멈춘다
  if (motif?.blocked === true) throw fail('MOTIF_BLOCKED_HIGH_RISK');
  if (template != null && !TEMPLATE_IDS.includes(template)) throw fail('CHIEF_GOAL_INVALID');
  const depts = Array.isArray(departments) ? departments : [];
  const guidance = depts.flatMap(d => prohibitionRules(d).free.map(t => ({departmentId: d.id, rule: t})));
  if (template) {
    const {kept, steps: picked} = templatePick(template, {departments: depts, attached, compartment, pick});
    const steps = buildPlan(picked, {departments: depts, attached, motif, compartment});
    // 붙은 부서가 없어 빠진 단계가 있으면 실행은 하되 빠른 시작 실적으로는 치지 않는다
    return {steps, source: 'template', guidance, caution: motif?.caution === true, templateComplete: kept.length === TEMPLATES[template].steps.length && steps.length === TEMPLATES[template].steps.length};
  }
  if (typeof plannerTurn !== 'function') throw fail('CHIEF_PLANNER_UNAVAILABLE');
  const capsOf = d => CAPABILITIES.filter(c => attachedTo(d, c, attached));
  // 이 칸에서 쓰지 않는 기능은 계획 AI에 건네지 않는다
  const live = new Set(depts.flatMap(capsOf).filter(c => capabilityAllowedIn(c, compartment)));
  const actionsOf = c => Object.entries(CHIEF_ACTION_TABLE[c].act).filter(([,r]) => ruleAllowedIn(r, compartment));
  let extraCaution = false, res;
  try {
    // alive: 지우기 · 로그인 전환 뒤에는 거짓. 계획 AI 차례가 기다리는 사이에도 이것으로 멈춘다(5회차 카본 A2)
    res = await plannerTurn({taskSummary: maskGoal(goal, 1000), compartment, model, account, alive: typeof alive === 'function' ? alive : null, items: motif?.items || [], motifTimedOut: motif?.timedOut === true, motifDegraded: motif?.degraded === true,
      onCaution: () => { extraCaution = true; },
      // 행동마다 채울 수 있는 인자 키를 함께 건넨다(나머지 키는 null: 카본 A1)
      capabilities: CAPABILITIES.filter(c => live.has(c)).map(c => ({capability: c, name: LABELS[c], snapshot: !!CHIEF_ACTION_TABLE[c].snapshot[null], actions: actionsOf(c).map(([a])=>a),
        actionArgs: Object.fromEntries(actionsOf(c).map(([a, r]) => [a, [...r.args]])),
        // 행동마다 반드시 채울 인자(2회차 GA9)
        requiredArgs: Object.fromEntries(actionsOf(c).map(([a, r]) => [a, [...r.required]])),
        // 맡기기까지만 하는 큐 행동(그 결과에 기대는 단계를 세우지 않는다)
        handoffActions: actionsOf(c).filter(([, r]) => r.queue === true).map(([a]) => a)})),
      departments: depts.map(d => ({id: d.id, name: d.name, capabilities: capsOf(d).filter(c => capabilityAllowedIn(c, compartment)), prohibited: prohibitionRules(d).rules})),
      guidance: guidance.map(g => ({...g, rule: maskGoal(g.rule, 200)})),
      limits: '부서 금지 사항 가운데 자유 서술 규칙은 안내로만 전달되며 코드가 막지 않습니다. ' + SELECT_RULE + ' ' + PLAN_RULES});
  } catch (e) {
    if (['AUTH_CHANGED', 'CHIEF_WIPED', 'MOTIF_BLOCKED_HIGH_RISK'].includes(e?.code)) throw e;
    // 계획 AI가 없는 것과 계획 AI가 실패한 것을 나눈다. 어느 쪽도 다른 계획으로 회수하지 않는다
    if (PLANNER_GONE.includes(e?.code)) throw fail('CHIEF_PLANNER_UNAVAILABLE');
    throw fail('CHIEF_PLAN_INVALID', {reason: 'PLANNER_FAILED'});
  }
  // 계획 AI 쪽 개인화가 주의 모드면 제한을 강화한다(완화는 없다)
  if (res?.caution === true || extraCaution) motif = {...(motif || {}), caution: true};
  // 결제 · 충전 · SNS 게시를 시키는 목표라고 계획 AI가 답했으면 수동 안내로 멈춘다
  if (res?.outOfScope === true) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
  if (!Array.isArray(res?.steps) || !res.steps.length) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_STEPS'});
  // 메일 조회의 기간과 대상은 AI가 생략하거나 바꾸지 못한다. 원래 한 문장 전체를 해석한다.
  const raw = res.steps.map(s => {
    if (s?.capability !== 'auto-reply' || s.action !== 'mail-brief') return s;
    if (res.steps.length !== 1) throw fail('CHIEF_PLAN_INVALID');
    // 선택된 부서의 정확한 호칭만 덜어낸다. 거래처, 기간 등 다른 조건은 버리지 않는다.
    const dept = pickDept(depts, s.capability, s.departmentId, attached, s.action);
    const name = typeof dept.name==='string' ? dept.name.trim() : '';
    let query = goal;
    if (typeof goal==='string' && /^.{1,40}(?:부서|팀|부|실|과)$/u.test(name) &&
        goal.startsWith(name) && /^\s/u.test(goal.slice(name.length))) {
      query = goal.slice(name.length).trim();
      if (!query) throw fail('MAIL_QUERY');
    }
    require('./office-mail-brief.cjs').briefPlan(query, Date.now());
    return {...s, args:{query}};
  });
  const steps = buildPlan(raw, {departments: depts, attached, motif, compartment});
  return {steps, source: 'ai', guidance, caution: motif?.caution === true, templateComplete: null};
}

module.exports = {CAPABILITIES, LABELS, CHIEF_ACTION_TABLE, IRREVERSIBLE_ALLOWED, SENSITIVITY, TEMPLATES, TEMPLATE_IDS, BENCHMARK_TEMPLATES, SELECT_RULE, PLAN_RULES, MANUAL_GUIDE, ruleOf, rankOf, higher,
  checkGoal, maskGoal, motifDomain, mentionsPath, pathValueOf, fileUrlPath, readMotif, prohibitionRules, prohibited, cleanArgs, argsDigestOf, checkDag, dependentsOf, normalizeStep,
  applyMotif, buildPlan, makePlan, strongestRejection, attachedTo, pickDept, templateDepts, templatePick, filterDepartmentsByCompartment, ruleAllowedIn, capabilityAllowedIn};
