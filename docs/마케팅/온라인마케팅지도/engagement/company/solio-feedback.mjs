import { createHash, createHmac } from 'node:crypto';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';

// 솔리오 PC 앱의 「피드백 · 문의」(docs/디자인/솔리오_피드백문의_20261202/README.md). PC 앱이 SYNK 로그인 토큰(Bearer)으로 부른다.
// - 받는 것은 글 · 종류 · 앱 판 번호와 보낼 때 앱이 만든 번호(requestId)뿐이다. 계정은 본문이 아니라 Bearer에서 온다. 정해진 네 칸 말고 다른 칸(계정 값 포함)이 있으면 받지 않는다.
// - 저장과 보는 자리는 이미 있는 홈페이지 문의 접수함(website-inquiry-service.mjs, 작업실 「문의 접수」 · 회사 관리자만)이다. 새 표 · 색인 · 알림은 없다.
//   글 · 계정 번호 · 앱 판은 기존 줄처럼 암호화한 payload 안에만 있다. 줄 밖에는 계정과 글의 HMAC(sender · digest)만 두어 횟수와 같은 글을 센다.
// - 같은 글이 두 번 저장되지 않는다: 줄 번호가 계정과 requestId에서 정해지고(다시 보내면 처음 영수증), 24시간 안에 같은 계정이 같은 종류 · 같은 글을
//   새 번호로 보내도 앞 영수증을 돌려주고 그 번호도 앞 줄에 적어 둔다(aliases). 그래서 하루가 지나 다시 보내도 한 줄이고,
//   관리자가 지운 줄은 어느 번호로 다시 보내도 되살아나지 않는다.
// - 하루 횟수는 줄과 따로 센다(solioFeedbackSends: 보낸 이의 HMAC과 때만). 관리자가 줄을 지워도 횟수는 그대로다.
//   24시간이 지난 때는 새 글을 받을 때와 문의 서비스가 주기로 돌 때(tick) 하나씩 지우고, 남은 때가 없으면 기록째 지운다.
// - 글 내용 · 계정 · 주소를 로그에 남기지 않는다.
export const SOLIO_FEEDBACK_PATH = '/api/native/solio/feedback';
export const SOLIO_FEEDBACK_SOURCE = 'solio-app';
export const SOLIO_FEEDBACK_KINDS = Object.freeze({ idea: '의견', bug: '고장', question: '문의' });
export const SOLIO_FEEDBACK_LIMITS = Object.freeze({ textChars: 2000, perDay: 10, aliases: 20, rows: 1000, perMinute: 30, bodyBytes: 16384 });
const DAY = 86400000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,6}(?:-[0-9a-z.]{1,20})?$/i;
// 홈페이지 문의(website-inquiry-service.mjs text())와 같은 제어 문자를 막는다. 줄바꿈과 탭은 받는다
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SENDS = 'solioFeedbackSends';
const FIELDS = ['requestId', 'kind', 'text', 'appVersion'];

class FeedbackFault extends Error {
  constructor(status, code, retryable = false) { super(code); this.status = status; this.code = code; this.retryable = retryable; }
}
const fault = (status, code, retryable = false) => new FeedbackFault(status, code, retryable);

export const solioFeedbackRowId = (account, requestId) => createHash('sha256').update(['solio-app', account.toLowerCase(), requestId.toLowerCase()].join('\0')).digest('hex');
// 손님과 관리자가 함께 보는 받은 번호. 줄 번호의 앞 8자다
export const solioFeedbackNumber = id => id.slice(0, 8).toUpperCase();
const keyed = (store, ...parts) => createHmac('sha256', store.key).update(parts.join('\0')).digest('hex');
export const solioFeedbackSender = (store, account) => keyed(store, 'solio-feedback-sender', account.toLowerCase());
export const solioFeedbackDigest = (store, account, kind, text) => keyed(store, 'solio-feedback-text', account.toLowerCase(), kind, text);

// 작업실 「문의 접수」에 보일 분류. 홈페이지 문의의 글 분류(개인정보 · 기능 점검 · 문의 유형)를 거치지 않고 종류로만 정한다.
// 글에 개인정보 요청으로 보이는 말이 있으면 원문을 먼저 읽으라고만 알린다
const NEXT = Object.freeze({
  idea: '글을 읽고 반영할지 정해요.',
  bug: '무엇을 눌렀고 어떻게 됐는지 읽고, 그 앱 버전에서 같은 일이 나는지 확인해요.',
  question: '글을 읽고 답이 필요한지 봐요. 앱 안에는 답장 길이 없어요. 손님에게는 답장을 받으려면 hello@synk.im으로 메일을 보내라고 안내했어요.',
});
export function solioFeedbackClassification(kind, { rights = false } = {}) {
  const label = SOLIO_FEEDBACK_KINDS[kind] || '글';
  return { category: 'solio', label: `솔리오 ${label}`, reason: `솔리오 앱의 「피드백 · 문의」에서 「${label}」 종류로 보낸 글이에요.`, isTest: false, draft: '', ...(rights ? { reviewNeeded: true } : {}),
    nextAction: rights ? '개인정보나 연락 처리에 관한 말이 있어요. 원문을 먼저 읽고, 권리 요청이면 그 절차로 처리해요.' : NEXT[kind] || NEXT.idea };
}

/* 하루가 지난 때를 지운다. 남은 때가 없으면 기록째 지운다 */
export function pruneSolioFeedbackSends(store, at) {
  const since = new Date(Date.parse(at) - DAY).toISOString();
  for (const { id, body } of store.db.prepare('SELECT id, body FROM documents WHERE kind=?').all(SENDS)) {
    const times = JSON.parse(body).times || [], left = times.filter(time => time > since);
    if (!left.length) store.remove(SENDS, id);
    else if (left.length !== times.length) store.put(SENDS, id, { times: left });
  }
}

/* 글 한 건을 줄로 받는다. 문의 서비스(website-inquiry-service.mjs receiveSolio)가 한 거래 안에서 부른다.
   rows: 줄 종류, erased: 지움 기록 종류, write: 그 서비스의 secure_delete 쓰기, rights: 개인정보 말이 있는지. 되돌려 주는 것은 영수증뿐이다 */
export function receiveSolioFeedback({ store, rows, erased, write, at, rights = () => false, limits = SOLIO_FEEDBACK_LIMITS }, { account, requestId, kind, text, appVersion }) {
  const id = solioFeedbackRowId(account, requestId), sender = solioFeedbackSender(store, account), digest = solioFeedbackDigest(store, account, kind, text);
  const receipt = (row, duplicate) => ({ receipt: { no: solioFeedbackNumber(row.id), ...(row.importedAt ? { at: row.importedAt } : {}) }, duplicate });
  const prior = store.get(rows, id);
  if (prior) {
    if (prior.digest !== digest) throw fault(409, 'CONFLICT');
    return receipt(prior, true);
  }
  // 관리자가 지운 줄이다(같은 글로 이어 둔 번호도 같다). 다시 저장하지 않고 번호만 돌려준다(지움 기록에는 받은 때가 없다)
  const gone = store.get(erased, id);
  if (gone) return receipt({ id: gone.of || id }, true);
  const since = new Date(Date.parse(at) - DAY).toISOString();
  const mine = store.db.prepare("SELECT body FROM documents WHERE kind=? AND json_extract(body,'$.sender')=?").all(rows, sender).map(record => JSON.parse(record.body));
  // 앞서 같은 글로 이어 둔 번호다. 하루가 지났어도 그 줄의 영수증이다
  const linked = mine.find(row => row.aliases?.includes(id));
  if (linked) { if (linked.digest !== digest) throw fault(409, 'CONFLICT'); return receipt(linked, true); }
  const same = mine.find(row => row.digest === digest && row.importedAt > since);
  if (same) {
    const aliases = same.aliases || [];
    if (aliases.length >= limits.aliases) throw fault(429, 'DAILY_LIMIT');
    write(same.id, { ...same, aliases: [...aliases, id] });
    return receipt(same, true);
  }
  pruneSolioFeedbackSends(store, at);
  const sent = store.get(SENDS, sender)?.times || [];
  if (sent.length >= limits.perDay) throw fault(429, 'DAILY_LIMIT');
  if (store.db.prepare("SELECT COUNT(*) AS n FROM documents WHERE kind=? AND json_extract(body,'$.source')=?").get(rows, SOLIO_FEEDBACK_SOURCE).n >= limits.rows) throw fault(503, 'FULL');
  // 화면이 쓰는 칸(message · type · email · createdAt)은 홈페이지 문의와 같은 이름이다. 이메일은 받지 않으므로 비어 있다
  const data = { source: SOLIO_FEEDBACK_SOURCE, kind, message: text, type: `솔리오 앱 · ${SOLIO_FEEDBACK_KINDS[kind]}`, email: '', accountId: account.toLowerCase(), appVersion,
    receiptNo: solioFeedbackNumber(id), createdAt: at, submittedAt: at };
  const row = { id, source: SOLIO_FEEDBACK_SOURCE, sender, digest, payload: store.encrypt(data), fingerprint: digest, classification: solioFeedbackClassification(kind, { rights: rights(text) }),
    replyDraft: '', draftEdited: false, status: 'new', revision: 1, importedAt: at, updatedAt: at, task: null };
  write(id, row);
  store.put(SENDS, sender, { times: [...sent, at] });
  return receipt(row, false);
}

export function createSolioFeedback({ receive, identity, body, send, stopping = () => false, now = () => Date.now(), clientAddress = createClientAddress(), limits = SOLIO_FEEDBACK_LIMITS } = {}) {
  const attempts = createAttemptLimiter({ limit: limits.perMinute, windowMs: 60_000, maxEntries: 2000, now });
  const available = () => { if (stopping()) throw fault(503, 'TEMPORARY_UNAVAILABLE', true); };
  function fields(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== FIELDS.length || FIELDS.some(key => !Object.hasOwn(input, key) || typeof input[key] !== 'string')) throw fault(400, 'INVALID_INPUT');
    if (!UUID.test(input.requestId) || !Object.hasOwn(SOLIO_FEEDBACK_KINDS, input.kind) || !VERSION.test(input.appVersion)) throw fault(400, 'INVALID_INPUT');
    if (input.text.length > limits.textChars) throw fault(413, 'TEXT_TOO_LONG');
    const text = input.text.replace(/\r\n?/g, '\n').trim();
    if (!text || CONTROL.test(text)) throw fault(400, 'INVALID_INPUT');
    return { requestId: input.requestId.toLowerCase(), kind: input.kind, text, appVersion: input.appVersion };
  }
  return async function solioFeedback(req, res, url) {
    if (url.pathname !== SOLIO_FEEDBACK_PATH) return false;
    try {
      available();
      if (req.method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      if (url.search) throw fault(400, 'INVALID_INPUT');
      if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw fault(400, 'INVALID_INPUT');
      try { attempts.reserve(clientAddress(req)); } catch (error) { if (error.status === 429) throw fault(429, 'RATE_LIMITED', true); throw error; }
      // 로그인부터 본다. 로그인하지 않은 부르기는 본문을 읽지 않고 401로 끝난다
      let account;
      try { account = await identity(req); } catch (error) { if (isEntryFault(error)) throw fault(error.status, error.code, error.retryable); throw fault(503, 'TEMPORARY_UNAVAILABLE', true); }
      if (!UUID.test(account || '')) throw fault(503, 'TEMPORARY_UNAVAILABLE', true);
      available();
      let input;
      try { input = await body(req, { maxBytes: limits.bodyBytes, maxChars: limits.bodyBytes }); } catch (error) { throw error.status === 413 ? fault(413, 'TEXT_TOO_LONG') : fault(400, 'INVALID_INPUT'); }
      const value = fields(input);
      // 여기부터 저장까지는 기다림이 없다. 멈추는 중이면 쓰지 않는다
      available();
      const result = receive({ account: account.toLowerCase(), ...value });
      send(res, 200, { version: 1, ...result });
      return true;
    } catch (error) {
      const safe = error instanceof FeedbackFault ? error : fault(503, 'TEMPORARY_UNAVAILABLE', true);
      if (!res.headersSent && !res.writableEnded) send(res, safe.status, { error: { code: safe.code, retryable: safe.retryable } });
      return true;
    }
  };
}
