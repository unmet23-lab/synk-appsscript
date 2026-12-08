'use strict';
/*
 * 솔리오 치프 1단계 계획기. 한 줄 목표를 최대 5단계의 비순환 계획(PlanStep[])으로 만든다.
 * - 권한은 코드에 고정한 표(CHIEF_ACTION_TABLE[capability][method][action])에서만 정한다. 계획 답(사람 · AI)이 낮춰 적어도 표가 덮는다.
 *   스냅숏은 action이 null이라 표의 열쇠도 'null'이다(CHIEF_ACTION_TABLE.x.snapshot[null]).
 * - 표에 없는 조합은 CHIEF_ACTION_NOT_ALLOWED, 결제 · 충전 · SNS 직접 게시는 CAPABILITY_OUT_OF_SCOPE_PHASE1.
 * - 개인화 응답은 제한을 강화하는 쪽으로만 덧씌운다: ① blocked_high_risk 중단 ② caution_mode 되돌릴 수 없는 단계(와 그 뒤 단계) 제외 · 초안도 확인 받기
 *   ③ degraded_no_brief 또는 3초 안에 답이 없으면 items: []로 잇되 ②는 그대로 둔다.
 * - 계획을 만드는 AI 차례(plannerTurn)는 본체가 넣어 준다. 없거나 실패하면 낱말 규칙 계획과 빠른 시작 3종을 쓴다.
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

const rule = (o) => Object.freeze({actionKind: 'read', requiresApproval: false, sensitivity: '업무·강점', thirdParty: false, queue: false, positive: null, minutes: 1,
  args: [], snapshotKeys: [], runningKeys: [], ...o});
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
      'draft-create': rule({title: '문의 답장 초안 쓰기', actionKind: 'draft', sensitivity: '민감', thirdParty: true, minutes: 2, args: ['channel', 'pageId', 'sender', 'subject', 'incomingText'], snapshotKeys: ['drafts', 'pendingCount'], runningKeys: ['running']}),
      // 1단계 승인 뒤 실행을 허용하는 되돌릴 수 없는 행동 2종 가운데 하나(메일 발송)
      'draft-send': rule({title: '확인한 답장 메일 보내기', actionKind: 'irreversible', requiresApproval: true, positive: 'mail', sensitivity: '민감', thirdParty: true, minutes: 1,
        args: ['draftId', 'to'], snapshotKeys: ['drafts', 'mailSend']}),
    }),
  }),
  // 병렬 작업과 겹치지 않게 1단계에서는 읽기와 방 이동만
  branding: Object.freeze({snapshot: Object.freeze({null: rule({title: '브랜딩 시안 확인', snapshotKeys: ['read', 'activeKit', 'running']})}), act: Object.freeze({})}),
  homepage: Object.freeze({snapshot: Object.freeze({null: rule({title: '홈페이지 초안 확인', snapshotKeys: ['draftRun', 'revision', 'list']})}), act: Object.freeze({})}),
});
const IRREVERSIBLE_ALLOWED = Object.freeze([['auto-reply', 'draft-send'], ['harness-clean', 'save-patch']]);
const ruleOf = (capability, method, action) => {
  if (!CAPABILITIES.includes(capability) || !['snapshot', 'act'].includes(method)) return null;
  const byMethod = CHIEF_ACTION_TABLE[capability][method];
  const key = method === 'snapshot' ? null : action;
  if (method === 'snapshot' && action != null) return null;
  return Object.hasOwn(byMethod, String(key)) ? byMethod[key] : null;
};

/* 결제 · 충전 · SNS 직접 게시: 1단계에서는 승인 후보도 아니다 */
const OUT_OF_SCOPE_ACTION = /(?:^|[-_])(?:pay|payment|purchase|checkout|billing|charge|top-?up|credit|credits|subscribe|post|publish|tweet|share-sns|sns-post)(?:$|[-_])/i;
const OUT_OF_SCOPE_CAPABILITY = /^(?:payment|payments|billing|credits?|sns(?:-post)?|social(?:-post)?|ads?)$/i;
/* 실제로 대신 하라는 지시만 막는다. 「결제 해지 문의에 답장」「구매해 주신 고객 문의」「결제 처리 오류 문의」처럼 고객의 과거 행동·오류를 다루는 문의·답장·초안은 막지 않는다.
   반대로 「결제해 줘」「결제해 주고 확인해 줘」「대신 결제」「크레딧 충전해 줘」처럼 실제 대행 동사가 결합된 지시는 반드시 막는다 */
const PAY_ACT = /(?:대신\s*결제|결제\s*(?:해\s*(?:줘|주(?!신)|달|라|서|야)|해\b|진행|처리(?!\s*(?:오류|실패|지연|내역|관련)\s*(?:문의|답장|초안|질문|확인))|대행|하기|할래|부탁)|크레딧\s*(?:충전|구매)|충전\s*(?:해(?!\s*주신)|하기|진행|부탁)|구매\s*(?:해(?!\s*주신)|하기|진행|부탁))/i;
const PAY_TOPIC = /(?:결제|충전|구매|크레딧\s*충전)(?:\s*(?:해\s*주신|해지|처리\s*오류|오류|취소|환불|실패|내역|영수증|관련))?\s*(?:고객\s*)?(?:문의|답장|초안|질문)/i;
/* 「크레딧 충전 오류 문의」「구매해 주신 고객 문의」「결제 처리 오류 문의」는 대행 지시가 아니다 */
const PAY_IMPERATIVE = /(?:대신\s*결제|결제\s*(?:해\s*(?:줘|주(?!신)|달|라|서|야)|진행|처리(?!\s*(?:오류|실패|지연|내역|관련)\s*(?:문의|답장|초안|질문|확인))|대행|부탁)|크레딧\s*(?:충전|구매)(?!(?:\s*(?:해지|처리\s*오류|오류|취소|환불|실패|내역|영수증|관련))?\s*(?:문의|답장|초안|질문))|충전\s*(?:해\s*(?:줘|주(?!신)|달|라)|진행|부탁)|구매\s*(?:해\s*(?:줘|주(?!신)|달|라)|진행|부탁))/i;
/* SNS는 채널 이름과 직접 게시 동사가 함께 있을 때만(게시물 · 게시글 조사 · 문의 답장, 엑스포는 막지 않는다) */
const SNS_CHANNEL = /(?<![가-힣A-Za-z])(?:sns|인스타(?:그램)?|페이스북|틱톡|트위터|엑스(?=$|[^가-힣]|에|로)|스레드|유튜브|블로그)/i;
const SNS_POST = /(?:게시해|게시하|올려\s*줘|올려줘|올리기|업로드해|업로드하|포스팅해|포스팅하|발행해|트윗해)/i;
/* 「게시하지 말고」처럼 게시를 막는 말은 게시 지시가 아니다 */
const SNS_NOT_POST = /(?:게시하지|올리지|업로드하지|포스팅하지)\s*(?:말|마|않)|게시\s*(?:금지|말고)/gi;
const outOfScopeGoal = goal => {
  const g = String(goal || '');
  const payBlocked = PAY_IMPERATIVE.test(g) || (PAY_ACT.test(g) && !PAY_TOPIC.test(g));
  return payBlocked || (SNS_CHANNEL.test(g) && SNS_POST.test(g.replace(SNS_NOT_POST, ' ')));
};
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
function maskGoal(text, maxLen = 600) {
  return String(text)
    // 한글 도메인(hello@예시.한국)도 가리고, 경로 구분자(/) 앞까지만 도메인으로 끊는다(GA10)
    .replace(/[A-Za-z0-9._%+-]+@[^\s@,;<>()[\]"'/]+\.[^\s@,;<>()[\]"'./]{2,}/g, '[이메일]')
    // 괄호에 넣은 지역번호 · 나라번호: (02) 1234-5678, (010) 1234-5678, (+82) 10-1234-5678
    .replace(/(?<![\d])\(\s*\+?\d{1,4}\s*\)\s*[-.]?\s*(?:\d{1,4}[-.\s]?)?\d{3,4}[-.\s]?\d{4}(?![\d])/g, '[전화번호]')
    // 여는 괄호 없이 닫는 괄호만 쓴 지역번호: 010) 0000-0000
    .replace(/(?<![\d(])0\d{1,3}\)\s*[-.]?\s*\d{3,4}[-.\s]?\d{4}(?![\d])/g, '[전화번호]')
    // 나라번호: +82 10 0000 0000, +82-10-1234-5678
    .replace(/(?<![\d])\+\d{1,3}[-.\s]?\d{1,4}[-.\s]?\d{3,4}[-.\s]?\d{4}(?![\d])/g, '[전화번호]')
    // 국내 번호와 안심번호: 010 1234 5678, 0507 1234 5678, 0505-1234-5678
    .replace(/(?<![\d])0\d{1,3}[-.\s]?\d{3,4}[-.\s]?\d{4}(?![\d])/g, '[전화번호]')
    .replace(/(?<![\d])\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,4})?(?![\d])/g, '[계좌]')
    .replace(/(?<![\d])\d{2,6}[\s-]\d{2,6}[\s-]\d{4,8}(?![\d])/g, '[계좌]')
    .replace(/(?<![\d])\d{10,16}(?![\d])/g, '[계좌]')
    .slice(0, maxLen);
}
const motifDomain = compartment => (compartment === 'company' ? 'work_biz' : 'routine_life');
/* 경로처럼 생긴 조각(절대 경로)을 모두 찾는다. 경계 가드에 넘긴다.
   따옴표 · 백틱으로 감싼 경로는 통째로 본다. 따옴표 없는 Windows · UNC · POSIX 절대 경로는 문장 처음 · 공백 · 구분자(= : [ ( { < 「 『 , ;) · 한글 바로 뒤에서 찾고,
   공백이 든 경로는 다음 조각이 경로 조각(구분자 포함)이고 앞 조각에 확장자가 없을 때까지 잇는다. 닫는 문장부호와 끝 조사를 걷은 경로를 넘긴다. 개수 제한은 없다 */
const ABS_START = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/;
const PATH_CHARS = '[^\\s"\'<>“”`]';
const UNQUOTED_PATH = new RegExp(`(?:^|(?<=[\\s=:：\\[({<「『,;]))((?:[A-Za-z]:[\\\\/]|\\\\\\\\|\\/)${PATH_CHARS}{0,4096})`
  + `|(?<=[가-힣])((?:[A-Za-z]:[\\\\/]|\\\\\\\\|\\/[A-Za-z0-9._~-])${PATH_CHARS}{0,4096})`, 'g');
/* 끝 조사: 두 글자 조사는 늘 걷고, 한 글자 조사는 영문 · 숫자 이름 바로 뒤일 때만 걷는다(「회의」의 「의」 같은 한글 이름 끝 글자는 두기) */
const PATH_PARTICLE = /(?:(?:에서|으로|까지|부터|처럼|보다)|(?<=[A-Za-z0-9._)\]-])(?:로|을|를|의|은|는|이|가|도|만))$/u;
const HAS_EXT = /\.[A-Za-z0-9]{1,8}$/;
/* file:// 주소는 스킴을 걷은 경로로 본다(file:///C:/a → C:/a, file://localhost/Users/a → /Users/a, file://host/share/a → \\host\share\a) */
function fileUrlPath(v) {
  let p = String(v);
  const unc = /^file:\/\/([^/?#]+)(\/.*)$/i.exec(p);
  if (unc && unc[1].toLowerCase() !== 'localhost') {
    p = '\\\\' + unc[1] + unc[2].replace(/\//g, '\\');
  } else {
    p = p.replace(/^file:\/\/(?:localhost)?(?=\/)/i, '');
    if (/^\/[A-Za-z]:[\\/]/.test(p)) p = p.slice(1);
  }
  try { p = decodeURIComponent(p); } catch { /* 그대로 */ }
  return p;
}
function tidyPath(v) {
  for (;;) {
    let t = v.replace(/[.,;:!?]+$/u, '').replace(PATH_PARTICLE, '');
    // 짝 없는 닫는 괄호는 경로가 아니다
    for (const [o, c] of [['(', ')'], ['[', ']'], ['{', '}'], ['<', '>'], ['「', '」'], ['『', '』']]) {
      if (t.endsWith(c) && t.split(c).length > t.split(o).length) t = t.slice(0, -1);
    }
    if (t === v) return v;
    v = t;
  }
}
function absolutePathsIn(text) {
  const out = [];
  let rest = String(text);
  rest = rest.replace(/"([^"\n]{2,4096})"|'([^'\n]{2,4096})'|“([^”\n]{2,4096})”|`([^`\n]{2,4096})`/g, (all, a, b, c, d) => {
    let v = (a ?? b ?? c ?? d ?? '').trim();
    if (/^file:\/\//i.test(v)) v = fileUrlPath(v);
    if (ABS_START.test(v)) { out.push(v); return ' '.repeat(all.length); }
    return all;
  });
  let m;
  UNQUOTED_PATH.lastIndex = 0;
  while ((m = UNQUOTED_PATH.exec(rest))) {
    let v = m[1] ?? m[2];
    const fileUrl = v.startsWith('//') && /file:$/i.test(rest.slice(Math.max(0, m.index - 5), m.index));
    // 웹 주소(https://)는 경로가 아니다. file:// 주소는 스킴을 걷은 경로다
    if (v.startsWith('//') && rest[m.index - 1] === ':' && !fileUrl) continue;
    // 공백이 든 따옴표 없는 경로: 다음 조각이 경로 조각이면 잇는다(C:/Example/My Work/Brief.md)
    let end = m.index + m[0].length;
    for (;;) {
      const next = /^(\s+)([^\s"'<>“”`]+)/.exec(rest.slice(end));
      if (!next || !/[\\/]/.test(next[2]) || !/^[A-Za-z0-9가-힣_.~-]/.test(next[2]) || ABS_START.test(next[2]) || /[,;)\]}>」』]$/u.test(v) || PATH_PARTICLE.test(v) || /\.[A-Za-z0-9]{1,8}$/.test(v.split(/[\\/]/).pop())) break;
      v += next[1] + next[2]; end += next[0].length;
    }
    // 공백이 든 파일 이름(C:/고객/최종 보고서.pdf): 확장자가 보이는 조각까지 3조각 안에서 잇되, 위치 명사 앞에서는 멈추고 원본 조각도 보존한다(GA13 · CA1)
    let orig = null;
    if (!HAS_EXT.test(v.split(/[\\/]/).pop()) && !/[,;)\]}>」』]$/u.test(v) && !PATH_PARTICLE.test(v)) {
      const words = [];
      let at = end;
      let sawKoreanFiller = false;
      for (let k = 0; k < 3; k++) {
        const next = /^(\s+)([^\s"'<>“”`]+)/.exec(rest.slice(at));
        if (!next || /[\\/]/.test(next[2]) || ABS_START.test(next[2])) break;
        if (/^(?:폴더|안|속|아래|중|에서)(?:$|의|에|에서|을|를|은|는|이|가|로|도|만)/u.test(next[2])) {
          if (k === 0) break;
          sawKoreanFiller = true;
        }
        words.push(next[0]); at += next[0].length;
        if (HAS_EXT.test(tidyPath(next[2]))) { orig = v; v += words.join(''); end = at; break; }
        if (PATH_PARTICLE.test(next[2]) || /[,;)\]}>」』]$/u.test(next[2])) break;
      }
      if (orig && !sawKoreanFiller && words.length > 1 && /[가-힣]/.test(words.slice(0, -1).join(''))) sawKoreanFiller = true;
      if (orig) {
        const o = tidyPath(fileUrl ? fileUrlPath('file:' + orig) : orig);
        if (o.length > 1 && o !== tidyPath(fileUrl ? fileUrlPath('file:' + v) : v)) out.push(o);
      }
    }
    UNQUOTED_PATH.lastIndex = end;
    if (fileUrl) v = fileUrlPath('file:' + v);
    v = tidyPath(v);
    if (v.length > 1 && !out.includes(v)) out.push(v);
  }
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
    if (!d) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_DEPARTMENT'});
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
function normalizeStep(raw, i, {departments, attached}) {
  if (!isObj(raw)) throw fail('CHIEF_PLAN_INVALID');
  const capability = typeof raw.capability === 'string' ? raw.capability.trim() : '';
  const method = raw.method === 'snapshot' || raw.method === 'act' ? raw.method : null;
  const action = raw.action == null ? null : typeof raw.action === 'string' ? raw.action.trim() : undefined;
  if (OUT_OF_SCOPE_CAPABILITY.test(capability) || (typeof action === 'string' && OUT_OF_SCOPE_ACTION.test(action))) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
  if (!method || action === undefined) throw fail('CHIEF_PLAN_INVALID');
  const r = ruleOf(capability, method, action);
  if (!r) throw fail('CHIEF_ACTION_NOT_ALLOWED');
  const dept = pickDept(departments, capability, raw.departmentId == null ? null : String(raw.departmentId), attached, method === 'snapshot' ? null : action);
  if (prohibited(dept, capability, action)) throw fail('CHIEF_DEPARTMENT_PROHIBITED');
  const args = cleanArgs(isObj(raw.args) ? raw.args : {});
  if (Object.keys(args).some(k => !r.args.includes(k))) throw fail('CHIEF_PLAN_INVALID');
  if (hasSecret(JSON.stringify(args))) throw fail('SECRET_IN_GOAL');
  // 답장 초안 쓰기는 채널과 받은 문의 글이 있어야 한다(빈 인자의 초안 단계를 만들지 않는다)
  if (capability === 'auto-reply' && action === 'draft-create' && (typeof args.channel !== 'string' || !args.channel.trim() || typeof args.incomingText !== 'string' || !args.incomingText.trim())) throw fail('CHIEF_PLAN_INVALID');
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

/* 날 계획 → 검증된 PlanStep[] */
function buildPlan(rawSteps, {departments = [], attached = null, motif = null} = {}) {
  // 고위험 차단은 빈 계획보다도 먼저 멈춘다(GA18)
  if (motif?.blocked === true) throw fail('MOTIF_BLOCKED_HIGH_RISK');
  if (!Array.isArray(rawSteps) || !rawSteps.length) throw fail('CHIEF_PLAN_INVALID');
  if (rawSteps.length > 5) throw fail('CHIEF_PLAN_INVALID');
  const steps = rawSteps.map((raw, i) => normalizeStep(raw, i, {departments, attached}));
  checkDag(steps);
  const gated = applyMotif(steps, motif);
  checkDag(gated);
  return gated;
}

/* ── 빠른 시작 3종과 낱말 규칙 계획 ── */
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
});
const TEMPLATE_IDS = Object.freeze(Object.keys(TEMPLATES));
/* 붙은 부서가 없는 단계는 빼고, 그 단계에 기대던 단계도 뺀다 */
function onlyAttached(raw, departments, attached) {
  const list = Array.isArray(departments) ? departments : [];
  const ok = new Set(raw.filter(s => list.some(d => attachedTo(d, s.capability, attached))).map(s => s.stepId));
  let changed = true;
  while (changed) { changed = false; for (const s of raw) if (ok.has(s.stepId) && (s.dependsOn || []).some(d => !ok.has(d))) { ok.delete(s.stepId); changed = true; } }
  return raw.filter(s => ok.has(s.stepId)).map(s => ({...s, args: s.args ? {...s.args} : {}, dependsOn: [...(s.dependsOn || [])]}));
}
const KEYWORDS = Object.freeze([
  ['competitors', /경쟁|competitor/i], ['contests', /공모전|지원\s*사업|contest/i],
  ['market-demand', /(?:시장\s*수요|시장\s*조사|수요\s*조사|시장\s*규모|(?<![가-힣])시장(?![가-힣])|\bmarket\b)/i],
  ['bizplan', /사업\s*계획|계획서|bizplan/i], ['oss', /(?:오픈\s*소스|(?<![A-Za-z])oss(?![A-Za-z]))/i], ['branding', /브랜딩|브랜드|brand/i], ['homepage', /홈페이지|웹사이트|homepage/i],
]);
/* 보내지 말라는 말(부정문)과 기존 초안 보기만 바라는 말 */
const NO_SEND = /(?:보내지\s*(?:는\s*)?(?:말|마|않)|보내기\s*(?:금지|없이)|발송\s*(?:은\s*)?(?:하지\s*(?:는\s*)?(?:말|마|않)|금지|없이|말고)|(?:don'?t|do\s+not|without)\s+send)/i;
const VIEW_ONLY = /(?:초안만\s*(?:보여|확인|봐|보기|볼)|기존\s*(?:의\s*)?(?:답장\s*)?초안)/;
/* 발송 내역 · 정리 기록처럼 지난 기록만 보자는 말(뒤에 명시적 실행 동사가 있으면 조회 전용으로 꺾지 않는다: GA25 · GA26) */
const HISTORY_ONLY = /(?:내역|기록|이력|목록|상태)\s*(?:을|를|만)?\s*(?:확인|보여|봐|보기|볼|조회|알려)/;
const MAIL_EXEC_VERB = /(?:보내\s*줘|발송해|초안\s*(?:써|작성|만들)|답장\s*(?:써|작성|보내|발송))/;
const CLEAN_VIEW_ONLY = /(?:패치|정리)\s*(?:기록|내역|이력)|확인만|기록만|내역만/;
const CLEAN_EXEC_VERB = /(?:패치\s*(?:저장|만들|실행)|정리\s*실행|정리해\s*줘)/;
const MAIL_EXPLICIT = /(?:이?메일|받은편지함|보낸편지함|\bmail\b|\bemail\b)/i;
const SNS_INQUIRY = /(?<![가-힣A-Za-z])(?:페이스북|인스타(?:그램)?|유튜브|틱톡|카카오톡|트위터|엑스(?=$|[^가-힣]|에|로)|(?<!메일\s)스레드|sns|댓글)/i;
function ruleSteps(goal) {
  if (outOfScopeGoal(goal)) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
  const out = [];
  let n = 0;
  const add = s => { out.push({stepId: 's' + (++n), ...s}); return 's' + n; };
  if (/문의|답장|메일|reply|inquir/i.test(goal)) {
    // 기존 초안 · 지난 발송 기록만 보자는 말이면 새 문의를 읽지 않는다(단 명시적 실행 동사가 같이 있으면 실행한다)
    const history = HISTORY_ONLY.test(goal) && !MAIL_EXEC_VERB.test(goal);
    const channel = SNS_INQUIRY.test(goal) && !MAIL_EXPLICIT.test(goal) ? 'sns' : 'mail';
    const read = VIEW_ONLY.test(goal) || history ? null : add({capability: 'auto-reply', method: 'act', action: 'check-now', args: {channel}});
    const look = add({capability: 'auto-reply', method: 'snapshot', action: null, dependsOn: read ? [read] : []});
    if (/보내|발송|send/i.test(goal) && !NO_SEND.test(goal) && !history) add({capability: 'auto-reply', method: 'act', action: 'draft-send', args: {}, dependsOn: [look]});
  }
  if (/안\s*쓰는\s*코드|코드\s*정리|파일\s*정리|clean/i.test(goal)) {
    const look = add({capability: 'harness-clean', method: 'snapshot', action: null});
    const cleanViewOnly = CLEAN_VIEW_ONLY.test(goal) && !CLEAN_EXEC_VERB.test(goal);
    if (/패치|정리\s*실행|정리해\s*줘|정리하기/.test(goal) && !cleanViewOnly) add({capability: 'harness-clean', method: 'act', action: 'save-patch', args: {}, dependsOn: [look]});
  }
  for (const [cap, re] of KEYWORDS) if (re.test(goal) && out.length < 5) add({capability: cap, method: 'snapshot', action: null});
  return out.slice(0, 5);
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
    raw = onlyAttached(TEMPLATES[template].steps.map(s => ({...s})), depts, attached); source = 'template';
    // 붙은 부서가 없어 빠진 단계가 있으면 실행은 하되 빠른 시작 실적으로는 치지 않는다
    templateComplete = raw.length === TEMPLATES[template].steps.length;
  }
  else if (typeof plannerTurn === 'function') {
    // 1단계 밖 목표는 계획 AI에 넘기기 전에 막는다(AI가 돌려 계획하지 못하게)
    if (outOfScopeGoal(goal)) throw fail('CAPABILITY_OUT_OF_SCOPE_PHASE1', {manual: MANUAL_GUIDE});
    const capsOf = d => CAPABILITIES.filter(c => attachedTo(d, c, attached));
    const live = new Set(depts.flatMap(capsOf));
    let extraCaution = false;
    try {
      const res = await plannerTurn({taskSummary: maskGoal(goal, 1000), compartment, model, account, items: motif?.items || [], motifTimedOut: motif?.timedOut === true, motifDegraded: motif?.degraded === true,
        onCaution: () => { extraCaution = true; },
        capabilities: CAPABILITIES.filter(c => live.has(c)).map(c => ({capability: c, name: LABELS[c], snapshot: !!CHIEF_ACTION_TABLE[c].snapshot[null], actions: Object.keys(CHIEF_ACTION_TABLE[c].act)})),
        departments: depts.map(d => ({id: d.id, name: d.name, capabilities: capsOf(d), prohibited: prohibitionRules(d).rules})),
        guidance: guidance.map(g => ({...g, rule: maskGoal(g.rule, 200)})),
        limits: '부서 금지 사항 가운데 자유 서술 규칙은 안내로만 전달되며 코드가 막지 않습니다.'});
      // 계획 AI 쪽 개인화가 주의 모드면 제한을 강화한다(완화는 없다)
      if (res?.caution === true) extraCaution = true;
      if (Array.isArray(res?.steps)) { raw = res.steps; source = 'ai'; }
    } catch (e) { if (['AUTH_CHANGED', 'MOTIF_BLOCKED_HIGH_RISK'].includes(e?.code)) throw e; raw = null; }
    if (extraCaution) motif = {...(motif || {}), caution: true};
  }
  const rules = () => onlyAttached(ruleSteps(goal), depts, attached);
  if (!raw) raw = rules();
  if (!raw.length) throw fail('CHIEF_PLAN_INVALID', {reason: 'NO_STEPS'});
  let steps;
  try { steps = buildPlan(raw, {departments: depts, attached, motif}); }
  catch (e) {
    // AI 계획의 모양이 틀리거나 붙은 부서가 없으면 낱말 규칙 계획으로 회수한다. 표에 없는 행동(CHIEF_ACTION_NOT_ALLOWED) 등 명시적 차단은 그대로 올린다
    if (source !== 'ai' || e?.code !== 'CHIEF_PLAN_INVALID') throw e;
    const back = rules();
    if (!back.length) throw e;
    raw = back; source = 'rules';
    steps = buildPlan(raw, {departments: depts, attached, motif});
  }
  return {steps, source, guidance, caution: motif?.caution === true, templateComplete: template ? templateComplete === true && steps.length === TEMPLATES[template].steps.length : null};
}

module.exports = {CAPABILITIES, LABELS, CHIEF_ACTION_TABLE, IRREVERSIBLE_ALLOWED, SENSITIVITY, TEMPLATES, TEMPLATE_IDS, MANUAL_GUIDE, ruleOf, rankOf, higher,
  checkGoal, maskGoal, motifDomain, absolutePathsIn, readMotif, prohibitionRules, prohibited, cleanArgs, argsDigestOf, checkDag, dependentsOf, normalizeStep,
  applyMotif, buildPlan, makePlan, ruleSteps, attachedTo, pickDept, filterDepartmentsByCompartment, outOfScopeGoal};
