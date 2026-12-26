import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// 솔리오 「사람 멘토 피드백」 1단계의 회사 서버 몫(정본 설계 docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 2.3 · 2.4).
// - mentor_private(solioMentorPrivate): 실명 · 은행 · 계좌는 Store 암호화(sealed)로만 둔다. 손님 공개 조회에는 별칭 · 분야 · 경력 요약 · 평점만 낸다.
// - mentor_ledger(solioMentorLedger): 건별 정산 원장. 열쇠는 settlement_ref 하나이고, request_id와 손님 SYNK ID는 어디에도 두지 않는다.
//   assigned → submitted → (7일 이의 기간 경과) accepted → (월 묶음 · 수동 지급) paid. 이의(disputed)는 운영자가 accepted 또는 refund_pending(환불 요청 대기)으로 풀고, 실제 환불은 Outbox refunded가 마감한다.
// - 정산 묶음: 매월 말일(한국 시각) 마감, 익월 10일부터 그 달 묶음을 만든다. 같은 달 묶음은 하나뿐이다.
// - Outbox 이벤트(assigned[거래 당시 금액 선택] · submitted · disputed · refunded · rated)는 Supabase가 HMAC 서명으로 보낸다. 이벤트 id로 한 번만 반영한다.
// - 멘토 웹(/mentor-review)은 SYNK ID 고객 세션으로 로그인하고, 의뢰 자료는 get-mentor-packet 한 길(관문 gateway)로만 받는다. 응답은 Cache-Control: no-store, private.
// - 운영자 API(/api/admin/solio-mentor/*)는 회사 관리자 세션 + 같은 출처 + CSRF만 받는다. 감사 기록에는 내용 · 의뢰 번호를 남기지 않는다.
// 값(가격 · 수수료 · 기간)은 SOLIO_MENTOR_SETTINGS 한 곳에서 고친다(2026-12-05 유호님 자율 위임으로 정한 1단계 처음 값).
export const SOLIO_MENTOR_SETTINGS = Object.freeze({
  amountKrw: 49000, platformFeeKrw: 14700, mentorPayoutKrw: 34300,
  disputeDays: 7, settlementDay: 10, lowRatingThreshold: 3, lowRatingStreak: 3,
  ndaVersion: 'mentor-nda-v1-20261205', fields: Object.freeze(['general', 'tech', 'social']),
  rapidViews: Object.freeze({ count: 20, windowMs: 10 * 60_000 }), outboxSkewMs: 5 * 60_000,
});
export const SOLIO_MENTOR_PATHS = Object.freeze({ page: '/mentor-review', script: '/mentor-review.js', style: '/mentor-review.css', admin: '/api/admin/solio-mentor/', portal: '/api/mentor-portal/' });
// GA29: 이미 지급한 줄에 뒤늦게 온 이의 · 환불은 원장을 되돌리지 않고 회수 대기 조정 항목(solioMentorAdjustments)으로 따로 적는다
const K = Object.freeze({ mentor: 'solioMentorPrivate', ledger: 'solioMentorLedger', batch: 'solioMentorBatches', event: 'solioMentorEvents', audit: 'solioMentorAudit', adjustment: 'solioMentorAdjustments' });
const DAY = 86_400_000;
// GA9 · CA9: 지급 표 선점은 2시간이 지나면 다른 운영자가 풀 수 있다
export const PAYOUT_CLAIM_TTL_MS = 2 * 3600_000;
const ADJUSTMENT_ID = /^[A-Za-z0-9_-]{8,64}$/;
const MONEY = Object.freeze(['amountKrw', 'platformFeeKrw', 'mentorPayoutKrw']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9_-]{8,64}$/, EVENT_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const LEDGER_STATES = Object.freeze(['assigned', 'submitted', 'disputed', 'accepted', 'refund_pending', 'refunded', 'paid']);
// accepted → disputed: 이의 마감 안에 접수된 이의가 promote 뒤에 늦게 도착한 경우(recordLedgerEvent가 시각을 본다).
// accepted → refunded(GG1): 결제 쪽이 이미 환불을 마친 줄. 두 경우 모두 아직 지급하지 않은(open) 묶음에 들어 있으면 그 묶음에서 빼고 옮긴다(GG2)
const LEDGER_NEXT = Object.freeze({ assigned: ['submitted', 'refunded'], submitted: ['disputed', 'accepted', 'refunded'], disputed: ['accepted', 'refund_pending', 'refunded'],
  accepted: ['paid', 'disputed', 'refunded'], refund_pending: ['refunded'], refunded: [], paid: [] });
const HERE = dirname(fileURLToPath(import.meta.url));

class MentorFault extends Error { constructor(status, code, message = code) { super(message); this.status = status; this.code = code; } }
const fault = (status, code, message) => new MentorFault(status, code, message);
/* 오류 응답에 덧붙일 안전한 칸(내용 · 의뢰 번호는 넣지 않는다) */
const faultWith = (status, code, extra) => Object.assign(fault(status, code), { extra });
const text = (v, max, { lines = false } = {}) => typeof v === 'string' && v.trim() && v.length <= max && !CONTROL.test(v) && (lines || !/[\r\n]/.test(v));
/* 계좌번호(GE6): 숫자로 시작 · 끝나고 가운데만 붙임표, 숫자는 6자리 이상. 등록 · 변경 모두 이 한 곳으로 본다 */
const accountOk = v => typeof v === 'string' && /^[0-9][0-9-]{4,28}[0-9]$/.test(v) && v.replace(/-/g, '').length >= 6;
const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const exactKeys = (input, keys, required = keys) => !!input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).every(k => keys.includes(k)) && required.every(k => k in input);
/* 한국 시각(UTC+9, 서머타임 없음)으로 그 달 1일 0시의 UTC 밀리초 */
const kstMonthStart = (year, month) => Date.UTC(year, month - 1, 1) - 9 * 3600_000;
const monthOf = m => { const x = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(m || ''); return x ? { y: +x[1], m: +x[2] } : null; };

/* 구조화 피드백 꼴(PC 앱 solio-mentor-model.mjs checkFeedback과 같은 규칙): 강점 3, 보완점 3(칸 이름과 고칠 방향), 심사위원 예상 점수 0~100과 까닭, 한 줄 총평 */
export function checkMentorFeedback(f) {
  const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !CONTROL.test(v);
  if (!exactKeys(f, ['strengths', 'improvements', 'judgeView', 'summary'])) return 'VALUE';
  if (!Array.isArray(f.strengths) || f.strengths.length !== 3 || !f.strengths.every(s => str(s, 400))) return 'STRENGTHS';
  if (!Array.isArray(f.improvements) || f.improvements.length !== 3 || !f.improvements.every(i => exactKeys(i, ['section', 'direction']) && str(i.section, 60) && !/\r|\n/.test(i.section) && str(i.direction, 600))) return 'IMPROVEMENTS';
  if (!exactKeys(f.judgeView, ['score', 'reason']) || !Number.isInteger(f.judgeView.score) || f.judgeView.score < 0 || f.judgeView.score > 100 || !str(f.judgeView.reason, 600)) return 'JUDGE_VIEW';
  if (!str(f.summary, 120) || /\r|\n/.test(f.summary)) return 'SUMMARY';
  return null;
}

/* Supabase(SYNK-talk lib/solio-mentor-server.js) 두 길(CE8: 아래 GATEWAY_FNS 4종 · OPS_ACTIONS 4종과 같다).
   ① 관문 함수 4종(GATEWAY_FNS: get-mentor-packet · mentor-submit · mentor-accept · community-diagnostics-ops): 회사 서버가 멘토 · 관리자 대신 부르되 SYNK ID로만 묻는다.
      SOLIO_MENTOR_FUNCTIONS_URL/<함수>로 X-SYNK-Mentor-Gateway: <SOLIO_MENTOR_GATEWAY_SECRET> 머리말을 달아 보낸다.
   ② 운영 동작 4종(OPS_ACTIONS: assign · mentor-admin-queue · mentor-assignments · profile_upsert): createMentorOpsHandler 규약 그대로, SOLIO_MENTOR_OPS_URL 한 곳에
      Authorization: Bearer <SOLIO_MENTOR_OPS_KEY>와 본문 { action, ... }으로 보낸다. mentor-assignments도 이 길이지만 멘토 자기 SYNK ID(mentorUserId)로만 묻는다. 열쇠는 32자 이상이어야 한다.
   어느 쪽이든 환경이 없으면 NOT_CONFIGURED(503). 응답은 평범한 객체이면서 ok: true여야만 받는다(GE10: [] · {} · ok 없는 객체는 502) */
const GATEWAY_FNS = Object.freeze(['get-mentor-packet', 'mentor-submit', 'mentor-accept', 'community-diagnostics-ops']);
const OPS_ACTIONS = Object.freeze(['assign', 'mentor-admin-queue', 'mentor-assignments', 'profile_upsert']);
export function createMentorGateway({ env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 15_000, maxBytes = 512 * 1024 } = {}) {
  /* 응답 본문은 UTF-8 바이트로 세며 받는다. 한도를 넘는 순간 읽기를 멈추고(reader.cancel) 502. 스트림이 없는 응답(시험용 흉내)은 받은 글의 UTF-8 바이트로 잰다 */
  async function readLimited(response) {
    const reader = response?.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null;
    if (!reader) {
      const raw = await response.text();
      if (Buffer.byteLength(String(raw ?? ''), 'utf8') > maxBytes) throw fault(502, 'UPSTREAM');
      return String(raw ?? '');
    }
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = typeof value === 'string' ? Buffer.from(value, 'utf8') : Buffer.from(value);
      size += part.length;
      if (size > maxBytes) { try { await reader.cancel(); } catch { /* 이미 닫힘 */ } throw fault(502, 'UPSTREAM'); }
      chunks.push(part);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  async function post(url, headers, payload) {
    let response, raw;
    try {
      response = await fetchImpl(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload) });
      raw = await readLimited(response);
    } catch (error) { if (error instanceof MentorFault) throw error; throw fault(503, 'TEMPORARY_UNAVAILABLE'); }
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (response.ok && plainObject(data) && data.ok === true) return data;
    const rawCode = typeof data?.error?.code === 'string' ? data.error.code : data?.code;
    const code = typeof rawCode === 'string' && /^[A-Z_]{2,40}$/.test(rawCode) ? rawCode : 'UPSTREAM';
    throw fault([400, 401, 403, 404, 409, 422, 429].includes(response.status) ? response.status : 502, code);
  }
  const https = v => typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v);
  return async function gateway(fn, payload = {}) {
    const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    if (OPS_ACTIONS.includes(fn)) {
      const url = env.SOLIO_MENTOR_OPS_URL, key = env.SOLIO_MENTOR_OPS_KEY;
      if (!https(url) || typeof key !== 'string' || key.length < 32 || typeof fetchImpl !== 'function') throw fault(503, 'NOT_CONFIGURED');
      return post(url, { Authorization: `Bearer ${key}` }, { ...body, action: fn });
    }
    if (!GATEWAY_FNS.includes(fn)) throw fault(400, 'VALUE');
    const base = env.SOLIO_MENTOR_FUNCTIONS_URL, secret = env.SOLIO_MENTOR_GATEWAY_SECRET;
    if (!https(base) || typeof secret !== 'string' || secret.length < 32 || typeof fetchImpl !== 'function') throw fault(503, 'NOT_CONFIGURED');
    return post(base.replace(/\/+$/, '') + '/' + fn, { 'X-SYNK-Mentor-Gateway': secret }, body);
  };
}

export function createSolioMentorOps({ store, now = () => Date.now(), settings = SOLIO_MENTOR_SETTINGS, gateway = async () => { throw fault(503, 'NOT_CONFIGURED'); },
  outboxSecret = () => process.env.SOLIO_MENTOR_OUTBOX_SECRET, staff = () => null, adminSynkId = null, origin = '', mentorIdentity = async () => null, requireMentorCsrf = () => {},
  body = null, headers = type => ({ 'Content-Type': type }), stopping = () => false, files = {}, log = (...args) => console.error(...args) } = {}) {
  const S = settings;
  const iso = t => new Date(t).toISOString();
  const views = new Map(); // 멘토 → 사업계획서 자료 최근 열람 시각들(메모리에만)
  const diagViews = new Map(); // 멘토 → 커뮤니티 비공개 진단 최근 열람 시각들(사업계획서와 분리)
  const DIAG_CURSOR = /^[A-Za-z0-9:._|+-]{1,128}$/;
  // M2: link 계정 변경은 전역 잠금으로 직렬화해 서로 다른 mentorId가 같은 synkUserId를 동시 선점하는 경합을 차단한다
  let linkTail = Promise.resolve();
  function withLinkLock(fn) {
    const run = linkTail.then(() => fn());
    linkTail = run.catch(() => {});
    return run;
  }

  function audit(actorId, action, target, note = '') {
    const id = randomUUID();
    store.put(K.audit, id, { id, at: iso(now()), actorId: actorId || null, action, target: target || null, note: String(note).slice(0, 200) });
  }

  // ───────────── 멘토(mentor_private) ─────────────
  const mentors = () => store.all(K.mentor);
  // GG9: 문자열이 아닌 입력(배열 등)은 UUID 검사 전에 걸러 500이 아니라 400으로 끝나게 한다
  const uuidOk = v => typeof v === 'string' && UUID.test(v);
  const mentorById = id => (uuidOk(id) ? store.get(K.mentor, id) : null);
  const mentorBySynk = synkUserId => (uuidOk(synkUserId) ? mentors().find(m => m.synkUserId === synkUserId.toLowerCase()) || null : null);
  /* CG1: 검토 표시는 여럿을 따로 둔다(RAPID_VIEWS · LOW_RATING_STREAK). reviewFlag는 옛 화면 호환용 첫 표시 */
  const flagsOf = m => (Array.isArray(m?.reviewFlags) ? m.reviewFlags.filter(f => typeof f === 'string') : m?.reviewFlag ? [m.reviewFlag] : []);
  const withFlags = list => { const reviewFlags = [...new Set(list)]; return { reviewFlags, reviewFlag: reviewFlags[0] || null }; };
  const addFlag = (m, flag) => withFlags([...flagsOf(m), flag]);
  const dropFlag = (m, flag) => withFlags(flagsOf(m).filter(f => f !== flag));
  const ratingOf = m => (m.ratings?.count ? Math.round((m.ratings.sum / m.ratings.count) * 10) / 10 : null);
  /* 손님 공개 조회: 별칭 · 분야 · 경력 요약 · 평점만 */
  function publicMentor(m) { return { mentorId: m.mentorId, alias: m.alias, field: m.field, careerSummary: m.careerSummary, rating: ratingOf(m), ratingCount: m.ratings?.count || 0 }; }
  const maskAccount = n => (typeof n === 'string' && n.length >= 4 ? '****' + n.replace(/\D/g, '').slice(-4) : '****');
  function adminMentor(m) {
    let sealed = null;
    try { sealed = store.decrypt(m.sealed); } catch { sealed = null; }
    return { ...publicMentor(m), realName: sealed?.realName || '', bank: sealed?.bank || '', account: maskAccount(sealed?.accountNumber), synkLinked: !!m.synkUserId,
      ndaVersion: m.ndaVersion || null, ndaSignedAt: m.ndaSignedAt || null, ndaCurrent: m.ndaVersion === S.ndaVersion, trialPassed: !!m.trialPassed, active: !!m.active,
      assignmentPaused: !!m.assignmentPaused, lowRatingStreak: m.lowRatingStreak || 0, reviewFlag: flagsOf(m)[0] || null, reviewFlags: flagsOf(m), assignable: assignable(m),
      remoteSyncPending: m.remoteDirty === true, createdAt: m.createdAt };
  }
  const assignable = m => !!m && m.active === true && !m.assignmentPaused && m.trialPassed === true && m.ndaVersion === S.ndaVersion;
  /* SYNK-talk ops.upsertMentor 꼴: 멘토 번호 · SYNK ID · 별칭 · 분야 목록 · 경력 요약 · 배정 가능 여부. 실명 · 계좌는 보내지 않는다 */
  const profileOf = m => ({ mentorId: m.mentorId, userId: m.synkUserId, alias: m.alias, fields: [m.field], careerSummary: m.careerSummary, active: assignable(m) });
  function registerMentor(actor, input) {
    if (!exactKeys(input, ['alias', 'field', 'careerSummary', 'realName', 'bank', 'accountNumber', 'synkUserId'], ['alias', 'field', 'careerSummary', 'realName', 'bank', 'accountNumber'])) throw fault(400, 'VALUE');
    if (!text(input.alias, 30) || !S.fields.includes(input.field) || !text(input.careerSummary, 300) || !text(input.realName, 40) || !text(input.bank, 30)
      || !accountOk(input.accountNumber)) throw fault(400, 'VALUE');
    if (input.synkUserId != null && !uuidOk(input.synkUserId)) throw fault(400, 'VALUE');
    if (mentors().some(m => m.alias === input.alias.trim())) throw fault(409, 'ALIAS_TAKEN');
    if (input.synkUserId && mentorBySynk(input.synkUserId)) throw fault(409, 'SYNK_TAKEN');
    const mentorId = randomUUID(), at = iso(now());
    const row = { mentorId, alias: input.alias.trim(), field: input.field, careerSummary: input.careerSummary.trim(), synkUserId: input.synkUserId ? input.synkUserId.toLowerCase() : null,
      sealed: store.encrypt({ realName: input.realName.trim(), bank: input.bank.trim(), accountNumber: input.accountNumber }),
      ndaVersion: null, ndaSignedAt: null, trialPassed: false, active: false, assignmentPaused: false, remoteSynced: false, remoteDirty: false,
      lowRatingStreak: 0, reviewFlag: null, reviewFlags: [], ratings: { count: 0, sum: 0 }, ratingEvents: [], pauseEvidence: [], ratingTruncated: false, lowRatingTruncated: false, pausedBy: null, pausedAt: null, ratingResetAt: null, createdAt: at, updatedAt: at };
    store.put(K.mentor, mentorId, row);
    audit(actor, 'mentor-register', mentorId);
    return adminMentor(row);
  }
  // M6: 멘토 변경의 검증·다음 행 계산을 순수 단계로 분리해 HTTP 원격 선동기화와 commit이 100% 같은 규칙을 쓰게 한다
  function buildMentorUpdate(m, input) {
    const action = input?.action;
    const next = { ...m, updatedAt: iso(now()) };
    if (action === 'trial' && exactKeys(input, ['action', 'passed']) && typeof input.passed === 'boolean') next.trialPassed = input.passed;
    else if (action === 'activate' && exactKeys(input, ['action'])) { if (!m.trialPassed || m.ndaVersion !== S.ndaVersion) throw fault(409, 'NOT_READY'); next.active = true; }
    else if (action === 'deactivate' && exactKeys(input, ['action'])) next.active = false;
    else if (action === 'pause' && exactKeys(input, ['action'])) { next.assignmentPaused = true; next.pausedBy = 'manual'; next.pausedAt = null; }
    else if (action === 'resume' && exactKeys(input, ['action'])) {
      // 운영자가 검토를 마쳤으므로 그때까지의 저평점은 연속 횟수에서 뺀다. 기준은 재개 시각과 마지막 평가 시각 가운데 늦은 쪽(GE7):
      // 재개 뒤에 늦게 도착한, 평가 시각이 재개 전인 옛 저평점이 곧바로 다시 정지시키지 않게 한다
      const last = (m.ratingEvents || []).reduce((t, e) => Math.max(t, Date.parse(e.at) || 0), 0);
      // CG1: 저평점 검토 표시만 걷는다(대량 열람 경고 RAPID_VIEWS는 따로 남는다)
      Object.assign(next, { assignmentPaused: false, pausedBy: null, pausedAt: null, lowRatingStreak: 0, ...dropFlag(m, 'LOW_RATING_STREAK'), ratingResetAt: iso(Math.max(now(), last)),
        pauseEvidence: [], ratingTruncated: false, lowRatingTruncated: false });
    }
    else if (action === 'link' && exactKeys(input, ['action', 'synkUserId']) && uuidOk(input.synkUserId)) {
      const other = mentorBySynk(input.synkUserId);
      if (other && other.mentorId !== m.mentorId) throw fault(409, 'SYNK_TAKEN');
      const synk = input.synkUserId.toLowerCase();
      // GE1: 다른 SYNK 계정으로 바꾸면 그 사람은 서약도, 운영자 활성화도 하지 않은 사람이다. 서약 · 활성을 처음으로 되돌린다
      if (synk !== m.synkUserId) Object.assign(next, { synkUserId: synk, ndaVersion: null, ndaSignedAt: null, active: false });
    } else if (action === 'payout' && exactKeys(input, ['action', 'bank', 'accountNumber']) && text(input.bank, 30) && accountOk(input.accountNumber)) {
      // 기존 봉인을 풀지 못하면 덮어쓰지 않는다(실명이 사라지지 않게). 저장소 열쇠 문제로 보고 500
      let sealed;
      try { sealed = store.decrypt(m.sealed) || {}; } catch { throw fault(500, 'STORAGE'); }
      next.sealed = store.encrypt({ ...sealed, bank: input.bank.trim(), accountNumber: input.accountNumber });
    } else throw fault(400, 'VALUE');
    return { action, next };
  }
  function updateMentor(actor, mentorId, input) {
    const m = mentorById(mentorId);
    if (!m) throw fault(404, 'NOT_FOUND');
    const { action, next } = buildMentorUpdate(m, input);
    store.put(K.mentor, mentorId, next);
    audit(actor, 'mentor-' + action, mentorId);
    return adminMentor(next);
  }
  /* 손님 평점 반영: 기준(3점) 이하가 연속 세 번이면 자동 배정을 멈추고 운영자 검토 표시.
     연속은 도착 순서가 아니라 손님이 평가한 시각(at) 순서로 센다. 평가 목록을 at 오름차순으로 두고 매번 처음부터 다시 센다.
     GG6: 정지 판단은 끝에서부터의 연속이 아니라 ratingResetAt 뒤 평가 전체에서 처음 닿는 저평점 연속으로 한다(1→2→4→3 도착도 1→2→3→4와 같다).
       lowRatingStreak는 지금 끝에서 이어지는 연속(표시용)이다. 자동 정지 때는 정지를 부른 세 번째 저평점의 평가 시각을 pausedAt에 적는다(CE3).
     GA10 · GA32: 보관은 평가 시각 기준 최신 RATING_KEEP(200)건뿐이다(새 평점을 밀어내는 옛 보호 규칙은 없앴다).
       정지 근거 연속 세 건은 pauseEvidence에 따로 고정하고, 자동 정지 시점 뒤 평점이 상한으로 한 건이라도 잘리면 ratingTruncated를 켠다(재개 · 정지 아님이면 끈다, CA5).
       늦게 도착한 고평점으로 자동 정지를 푸는 것은 잘림이 없고 근거가 온전할 때, 근거와 보관 평점을 합쳐 재개 뒤 전체를 다시 셌을 때
       저평점 연속이 한 구간도 남지 않을 때뿐이다. 남은 연속이 있으면 정지는 그대로 두고 근거만 그 연속으로 옮긴다. 운영자 수동 정지는 건드리지 않는다 */
  const RATING_KEEP = 200;
  const byAt = (a, b) => Date.parse(a.at) - Date.parse(b.at);
  const ratingKey = e => `${e.at}|${e.stars}`;
  const ratingOk = e => !!e && typeof e.at === 'string' && Number.isFinite(Date.parse(e.at)) && Number.isInteger(e.stars);
  /* floor 뒤 평가에서 처음으로 기준 횟수에 닿은 저평점 연속(평가 시각 순). 없으면 null */
  function firstLowStreak(list, floor) {
    let run = [];
    for (const e of list) {
      if (Date.parse(e.at) <= floor) continue;
      if (e.stars <= S.lowRatingThreshold) { run.push({ at: e.at, stars: e.stars }); if (run.length === S.lowRatingStreak) return run; } else run = [];
    }
    return null;
  }
  function applyRating(mentorId, stars, at = now()) {
    const m = mentorById(mentorId);
    const t = typeof at === 'string' ? Date.parse(at) : at;
    if (!m || !Number.isInteger(stars) || stars < 1 || stars > 5 || !Number.isFinite(t)) throw fault(400, 'VALUE');
    const floor = m.ratingResetAt ? Date.parse(m.ratingResetAt) : -Infinity;
    const sorted = [...(Array.isArray(m.ratingEvents) ? m.ratingEvents : []), { at: iso(t), stars }].sort(byAt);
    const dropped = sorted.length > RATING_KEEP ? sorted.slice(0, sorted.length - RATING_KEEP) : [];
    const events = sorted.slice(-RATING_KEEP);
    // CA5: 잘림은 지금 자동 정지의 근거를 다시 세는 데만 쓴다. 자동 정지 중일 때, 정지 시점(근거 가장 이른 시각, 없으면 pausedAt) 이후의
    // 평점이 잘렸을 때만 켠다. 정지 전에 잘린 옛 평점(201건 넘게 활동한 멘토)은 정지 해제 판정에 영향이 없다. 정지 중이 아니면 끈다
    const autoPaused = m.assignmentPaused === true && m.pausedBy === 'auto';
    const pauseTimes = (Array.isArray(m.pauseEvidence) ? m.pauseEvidence.filter(ratingOk) : []).map(e => Date.parse(e.at));
    const pauseFloor = pauseTimes.length ? Math.min(...pauseTimes) : (m.pausedAt ? Date.parse(m.pausedAt) : -Infinity);
    const truncated = autoPaused && (m.ratingTruncated === true || dropped.some(e => Date.parse(e.at) > floor && !(Date.parse(e.at) < pauseFloor)));
    // GA3 · CA5(6차): 재개 시각 뒤 평점 가운데 저평점이 한 건이라도 상한으로 잘리면 영구 표시(재개 때 끈다). 고평점만 잘린 장기 멘토는 켜지 않는다
    const lowTruncated = m.lowRatingTruncated === true || dropped.some(e => Date.parse(e.at) > floor && e.stars <= S.lowRatingThreshold);
    const live = events.filter(e => Date.parse(e.at) > floor);
    const low = e => e.stars <= S.lowRatingThreshold;
    let trailing = 0;
    for (let i = live.length - 1; i >= 0 && low(live[i]); i -= 1) trailing += 1;
    const streak = firstLowStreak(events, floor);
    const next = { ...m, ratings: { count: (m.ratings?.count || 0) + 1, sum: (m.ratings?.sum || 0) + stars }, ratingEvents: events, ratingTruncated: truncated, lowRatingTruncated: lowTruncated, lowRatingStreak: trailing, updatedAt: iso(now()) };
    if (streak) Object.assign(next, addFlag(m, 'LOW_RATING_STREAK'));
    let change = null;
    if (!m.assignmentPaused) {
      if (streak) { Object.assign(next, { assignmentPaused: true, pausedBy: 'auto', pausedAt: streak.at(-1).at, pauseEvidence: streak }); change = 'mentor-auto-pause'; }
    } else if (m.pausedBy === 'auto' && stars > S.lowRatingThreshold) {
      const evidence = Array.isArray(m.pauseEvidence) ? m.pauseEvidence.filter(ratingOk) : [];
      // GA32: 근거가 없거나(옛 장부) 재개 뒤 평점이 잘렸으면 다시 셀 수 없다. 늦은 고평점으로 풀지 않고 운영자 검토에 맡긴다
      if (!truncated && !lowTruncated && evidence.length >= S.lowRatingStreak) {
        const kept = new Set(events.map(ratingKey));
        const merged = [...events, ...evidence.filter(e => !kept.has(ratingKey(e)))].sort(byAt);
        const left = firstLowStreak(merged, floor);
        if (left) Object.assign(next, { pausedAt: left.at(-1).at, pauseEvidence: left }); // 다른 연속이 남았다: 정지는 그대로, 근거만 옮긴다
        else {
          Object.assign(next, { assignmentPaused: false, pausedBy: null, pausedAt: null, pauseEvidence: [], ...dropFlag(m, 'LOW_RATING_STREAK') });
          change = 'mentor-auto-resume';
        }
      }
    }
    store.put(K.mentor, mentorId, next);
    if (change) audit(null, change, mentorId, 'LOW_RATING_STREAK');
    return next;
  }

  // ───────────── 정산 원장(mentor_ledger) ─────────────
  const ledgerRow = ref => (REF.test(ref || '') ? store.get(K.ledger, ref) : null);
  function moveLedger(ref, to, at, extra = {}) {
    const row = ledgerRow(ref);
    if (!row) throw fault(404, 'NOT_FOUND');
    if (row.status === to) return row;
    if (!LEDGER_NEXT[row.status]?.includes(to)) throw fault(409, 'BAD_TRANSITION');
    const field = { submitted: 'submittedAt', disputed: 'disputedAt', accepted: 'acceptedAt', refund_pending: 'refundRequestedAt', refunded: 'refundedAt', paid: 'paidAt' }[to];
    const next = { ...row, ...extra, status: to, ...(field ? { [field]: iso(at) } : {}), updatedAt: iso(now()) };
    store.put(K.ledger, ref, next);
    return next;
  }
  /* Outbox 이벤트 하나. 칸은 정해진 것만 받는다(request_id · 손님 식별자가 섞여 오면 통째로 거절) */
  function recordLedgerEvent(event) {
    if (!event || typeof event !== 'object' || typeof event.eventId !== 'string' || !EVENT_ID.test(event.eventId) || typeof event.at !== 'string' || !Number.isFinite(Date.parse(event.at))) throw fault(400, 'VALUE');
    const at = Date.parse(event.at);
    try { return recordLedgerTx(event, at); } catch (error) {
      if (error?.warn) { try { audit(null, error.warn.action, error.warn.target, error.warn.note || error.code); } catch { /* 경고 기록 실패는 거절을 바꾸지 않는다 */ } }
      throw error;
    }
  }
  /* GG2: open 묶음에서 줄 하나를 뺀 새 묶음 */
  function unbatch(batch, row) {
    const refs = batch.refs.filter(r => r !== row.settlementRef);
    if (refs.length === batch.refs.length) return batch;
    const perMentor = batch.perMentor.map(p => (p.mentorId === row.mentorId ? { ...p, count: p.count - 1, payoutKrw: p.payoutKrw - row.mentorPayoutKrw } : p)).filter(p => p.count > 0);
    return { ...batch, refs, perMentor, count: refs.length, totalAmountKrw: batch.totalAmountKrw - row.amountKrw, totalFeeKrw: batch.totalFeeKrw - row.platformFeeKrw,
      totalPayoutKrw: batch.totalPayoutKrw - row.mentorPayoutKrw, updatedAt: iso(now()) };
  }
  function recordLedgerTx(event, at) {
    const base = ['eventId', 'type', 'at'];
    return store.transaction(() => {
      if (store.get(K.event, event.eventId)) return { ok: true, duplicate: true };
      let result;
      if (event.type === 'assigned') {
        if (!exactKeys(event, [...base, 'settlementRef', 'mentorId', ...MONEY], [...base, 'settlementRef', 'mentorId']) || !REF.test(event.settlementRef) || !mentorById(event.mentorId)) throw fault(400, 'VALUE');
        // 거래 당시 금액: Outbox가 결제 때 금액을 실어 보내면 그대로 적는다. 셋 다 없을 때만 지금 설정값
        const given = MONEY.filter(k => k in event);
        if (given.length && (given.length !== MONEY.length || !MONEY.every(k => Number.isSafeInteger(event[k]) && event[k] >= 0) || event.platformFeeKrw + event.mentorPayoutKrw !== event.amountKrw)) throw fault(400, 'VALUE');
        const money = given.length ? { amountKrw: event.amountKrw, platformFeeKrw: event.platformFeeKrw, mentorPayoutKrw: event.mentorPayoutKrw } : { amountKrw: S.amountKrw, platformFeeKrw: S.platformFeeKrw, mentorPayoutKrw: S.mentorPayoutKrw };
        const existing = ledgerRow(event.settlementRef);
        if (existing && existing.mentorId !== event.mentorId) throw fault(409, 'REF_TAKEN');
        result = existing || store.put(K.ledger, event.settlementRef, { settlementRef: event.settlementRef, mentorId: event.mentorId, ...money,
          status: 'assigned', assignedAt: iso(at), submittedAt: null, disputedAt: null, acceptedAt: null, refundRequestedAt: null, refundedAt: null, paidAt: null, batchId: null, updatedAt: iso(now()) });
      } else if (['submitted', 'disputed', 'refunded'].includes(event.type)) {
        if (!exactKeys(event, [...base, 'settlementRef']) || !REF.test(event.settlementRef)) throw fault(400, 'VALUE');
        const row = ledgerRow(event.settlementRef);
        if (!row) throw fault(404, 'NOT_FOUND');
        const batch = row.batchId ? store.get(K.batch, row.batchId) : null;
        const inWindow = !!row.submittedAt && at <= Date.parse(row.submittedAt) + S.disputeDays * DAY;
        // GA29 · GA30: 이미 지급한 줄(paid 또는 지급된 묶음 안)은 원장 · 묶음을 되돌리지 않는다. 기한 안의 이의와 환불은 같은 트랜잭션에서
        // 정산번호당 회수 대기 조정 항목(음수 금액) 하나만 적고(이의 뒤 환불이 와도 이중 회수 금지) 감사 · 처리됨을 남긴다. 마감 뒤 이의는 DISPUTE_CLOSED
        if (event.type !== 'submitted' && (row.status === 'paid' || batch?.status === 'paid')) {
          if (!['disputed', 'refunded', 'refund_pending'].includes(event.type)) throw fault(409, 'ALREADY_PAID');
          if (event.type === 'disputed' && !inWindow) throw fault(409, 'DISPUTE_CLOSED');
          // GA9 · CA4: 이의(disputed)만 온 단계는 환불이 확정되지 않았으니 회수 금액 없이 검토 대기(dispute_review, 0원)로 둔다.
          // 실제 환불(refunded · refund_pending)이 오면 검토 대기든, 이의 기각으로 닫힌 항목이든 회수 대기(pending_recovery, -지급액)로 연다.
          // 실제 회수로 닫힌 항목(recovered: true)은 같은 환불이 또 와도 다시 열지 않는다
          const adjustmentId = row.settlementRef;
          const prev = store.get(K.adjustment, adjustmentId);
          const refund = event.type !== 'disputed';
          const types = prev ? [...new Set([...(prev.eventTypes || [prev.eventType]), event.type])] : [event.type];
          const recovered = !!prev && prev.status === 'resolved' && (prev.recovered === true || (prev.recovered === undefined && prev.amountKrw < 0));
          const open = refund && !!prev && !recovered && (prev.status === 'dispute_review' || prev.status === 'resolved');
          let adjustment;
          if (!prev) {
            adjustment = store.put(K.adjustment, adjustmentId, { adjustmentId, settlementRef: row.settlementRef, batchId: row.batchId, mentorId: row.mentorId,
              eventType: event.type, eventTypes: types, amountKrw: refund ? -row.mentorPayoutKrw : 0, status: refund ? 'pending_recovery' : 'dispute_review', eventAt: iso(at), createdAt: iso(now()) });
          } else if (open) {
            const { resolvedBy, resolvedAt, note, recovered: _r, ...rest } = prev;
            adjustment = store.put(K.adjustment, adjustmentId, { ...rest, eventType: event.type, eventTypes: types, amountKrw: -row.mentorPayoutKrw, status: 'pending_recovery',
              // GA2(6차): 기각으로 닫힌 항목을 다시 열 때 기각 메모 · 회수 여부를 버리지 않고 reopenedFrom에 그대로 남긴다
              ...(prev.status === 'resolved' ? { reopenedFrom: { resolvedBy: resolvedBy ?? null, resolvedAt: resolvedAt ?? null, note: note ?? null, recovered: _r ?? null } } : {}), eventAt: iso(at), updatedAt: iso(now()) });
          } else if (prev.eventTypes?.includes(event.type)) adjustment = prev;
          else adjustment = store.put(K.adjustment, adjustmentId, { ...prev, eventType: event.type, eventTypes: types, eventAt: iso(at), updatedAt: iso(now()) });
          audit(null, 'ledger-' + event.type + '-after-paid', row.settlementRef, 'ADJUSTMENT');
          store.put(K.event, event.eventId, { eventId: event.eventId, type: event.type, at: iso(now()) });
          return { ok: true, result: { status: 'paid', adjustmentRecorded: true, adjustment } };
        }
        // 이의 마감은 submitted_at + 7일 이내(마감 시각 포함). 접수 시각이 마감 안이면, promote가 먼저 돌아 accepted가 됐어도 받는다
        if (event.type === 'disputed' && !((row.status === 'submitted' || row.status === 'accepted') && inWindow)) throw fault(409, 'DISPUTE_CLOSED');
        // GA8 · CA4: 운영자가 지급 표를 잡고(payoutClaimedBy) 이체 중인 open 묶음은 몰래 줄이지 않는다. 409로 거절하고 처리됨으로 적지 않아
        // 운영자가 선점을 풀거나 지급을 마친 뒤 Outbox가 다시 보내면 그때 묶음에서 빼거나 조정 항목으로 적는다. 감사 경고는 트랜잭션 밖에서 남긴다
        if (['disputed', 'refunded', 'refund_pending'].includes(event.type) && batch?.status === 'open' && batch?.payoutClaimedBy && batch.refs?.includes(row.settlementRef)) {
          throw Object.assign(fault(409, 'PAYOUT_LOCKED'), { warn: { action: `ledger-${event.type}-during-payout`, target: row.settlementRef, note: 'PAYOUT_LOCKED' } });
        }
        // GG2: 아직 지급하지 않은(open) 묶음에 든 accepted 줄이면 같은 트랜잭션에서 묶음의 refs · perMentor · 합계에서 빼고 묶음을 푼다
        if (row.status === 'accepted' && row.batchId && LEDGER_NEXT.accepted.includes(event.type)) {
          if (batch) store.put(K.batch, batch.batchId, unbatch(batch, row));
          store.put(K.ledger, row.settlementRef, { ...row, batchId: null, updatedAt: iso(now()) });
          audit(null, 'batch-unbatch', row.batchId, event.type);
        }
        result = moveLedger(event.settlementRef, event.type, at);
      } else if (event.type === 'rated') {
        if (!exactKeys(event, [...base, 'mentorId', 'stars'])) throw fault(400, 'VALUE');
        const beforeRated = mentorById(event.mentorId);
        const m = applyRating(event.mentorId, event.stars, at);
        // GB4 · GB5 · r3 GA4: 저평점 자동 정지 및 평점 정정 해제 양방향 모두 같은 트랜잭션에서 평점 전용 미동기화 플래그(ratingSyncPending)와 remoteDirty를 WAL 선기록한다
        if (beforeRated && assignable(beforeRated) !== assignable(m) && (m.synkUserId || beforeRated.synkUserId)) {
          store.put(K.mentor, m.mentorId, {
            ...m,
            remoteDirty: true,
            ratingSyncPending: true,
            ratingSyncTargetActive: assignable(m),
            ratingSyncEventId: event.eventId,
          });
        }
        result = { mentorId: m.mentorId, lowRatingStreak: m.lowRatingStreak, assignmentPaused: m.assignmentPaused };
      } else throw fault(400, 'VALUE');
      store.put(K.event, event.eventId, { eventId: event.eventId, type: event.type, at: iso(now()) });
      return { ok: true, result };
    });
  }
  /* 7일 이의 기간이 지난 submitted → accepted. promoteRows는 트랜잭션 안에서만 부른다(묶음 만들기가 같은 트랜잭션에서 쓴다) */
  function promoteRows(at) {
    const moved = [];
    for (const row of store.all(K.ledger)) {
      const closes = Date.parse(row.submittedAt) + S.disputeDays * DAY;
      // acceptedAt은 처리 시각이 아니라 이의 기간이 실제로 끝난 시각(그 달 묶음에 들어가게)
      if (row.status === 'submitted' && closes <= at) { moveLedger(row.settlementRef, 'accepted', closes); moved.push(row.settlementRef); }
    }
    return moved;
  }
  function promoteAcceptedLedger(at = now()) {
    const moved = store.transaction(() => promoteRows(at));
    return { ok: true, accepted: moved.length };
  }
  function resolveDispute(actor, ref, outcome) {
    if (!['accept', 'refund'].includes(outcome)) throw fault(400, 'VALUE');
    // GG8: 상태 옮김과 감사를 한 트랜잭션으로 묶는다(하나만 남는 일이 없게)
    return store.transaction(() => {
      const row = ledgerRow(ref);
      if (!row || row.status !== 'disputed') throw fault(409, 'NOT_DISPUTED');
      // 환불은 결제 쪽(Supabase)이 실제로 돌려준 뒤 Outbox refunded가 마감한다. 여기서는 환불 요청 대기로만 둔다
      const t = now();
      const next = outcome === 'accept' ? moveLedger(ref, 'accepted', t) : moveLedger(ref, 'refund_pending', t);
      audit(actor, outcome === 'accept' ? 'dispute-accept' : 'dispute-refund-pending', ref);
      return next;
    });
  }
  /* 월 정산 묶음: 그 달 말일(한국 시각)까지 accepted가 된 줄 가운데 아직 묶이지 않은 것. 익월 10일 0시(한국 시각)부터 만든다. 같은 달은 하나뿐 */
  function createMonthlyBatch(actor, month, at = now()) {
    const mm = monthOf(month);
    if (!mm) throw fault(400, 'VALUE');
    const nextY = mm.m === 12 ? mm.y + 1 : mm.y, nextM = mm.m === 12 ? 1 : mm.m + 1;
    const cutoff = kstMonthStart(nextY, nextM), opensAt = cutoff + (S.settlementDay - 1) * DAY;
    if (at < opensAt) throw fault(409, 'TOO_EARLY');
    const batchId = 'mb-' + month;
    return store.transaction(() => {
      const existing = store.get(K.batch, batchId);
      if (existing) return existing;
      // GE4 · CE1: 마감(cutoff) 전에 이의 기간이 끝났는데 promote가 아직 돌지 않은 submitted 줄을 먼저 accepted로 올려 이 달 묶음에 넣는다
      promoteRows(cutoff);
      const rows = store.all(K.ledger).filter(r => r.status === 'accepted' && !r.batchId && Date.parse(r.acceptedAt) < cutoff);
      const per = new Map();
      for (const r of rows) {
        store.put(K.ledger, r.settlementRef, { ...r, batchId, updatedAt: iso(now()) });
        const p = per.get(r.mentorId) || { mentorId: r.mentorId, count: 0, payoutKrw: 0 };
        p.count += 1; p.payoutKrw += r.mentorPayoutKrw; per.set(r.mentorId, p);
      }
      const batch = { batchId, month, closedAt: iso(cutoff), createdAt: iso(at), refs: rows.map(r => r.settlementRef), count: rows.length,
        totalAmountKrw: rows.reduce((s, r) => s + r.amountKrw, 0), totalFeeKrw: rows.reduce((s, r) => s + r.platformFeeKrw, 0), totalPayoutKrw: rows.reduce((s, r) => s + r.mentorPayoutKrw, 0),
        perMentor: [...per.values()], status: 'open', paidAt: null };
      store.put(K.batch, batchId, batch);
      audit(actor, 'batch-create', batchId, `${rows.length}건`);
      return batch;
    });
  }
  /* 지급 표: 운영자가 손으로 이체할 때만 연다(실명 · 계좌를 풀어 보이고 감사에 남긴다) */
  /* GG5: 지급하지 않은(open) 묶음의 지급 표는 처음 연 운영자가 잡는다(payoutClaimedBy · payoutClaimedAt). 같은 운영자는 다시 열 수 있고,
     다른 운영자는 409 PAYOUT_LOCKED로 막아 두 사람이 같은 계좌 표로 두 번 이체하는 일을 막는다. 지급 완료(markBatchPaid)도 잡은 운영자만 */
  /* GA8 · GA13 · GA30: 지급 표를 연 시점의 묶음 스냅샷 해시. 지급 완료 요청이 이 해시를 실어 오면 그 사이 합계 · 선점이 바뀐 옛 표인지 가린다 */
  const sheetHashOf = (batchId, b) => createHash('sha256').update(JSON.stringify({ batchId, refs: b.refs, totalPayoutKrw: b.totalPayoutKrw,
    payoutClaimedBy: b.payoutClaimedBy ?? null, payoutClaimedAt: b.payoutClaimedAt ?? null })).digest('hex');
  function payoutSheet(actor, batchId) {
    const b = store.transaction(() => {
      const cur = store.get(K.batch, batchId);
      if (!cur) throw fault(404, 'NOT_FOUND');
      if (cur.status === 'open') {
        if (cur.payoutClaimedBy && cur.payoutClaimedBy !== actor) throw fault(409, 'PAYOUT_LOCKED');
        const claimed = cur.payoutClaimedBy ? cur : { ...cur, payoutClaimedBy: actor, payoutClaimedAt: iso(now()) };
        store.put(K.batch, batchId, { ...claimed, lastPayoutSheetHash: sheetHashOf(batchId, claimed) });
      }
      audit(actor, 'batch-payout-view', batchId);
      return store.get(K.batch, batchId);
    });
    return { batchId, month: b.month, status: b.status, sheetHash: sheetHashOf(batchId, b), rows: b.perMentor.map(p => {
      const m = mentorById(p.mentorId);
      let sealed = null;
      try { sealed = m ? store.decrypt(m.sealed) : null; } catch { sealed = null; }
      return { mentorId: p.mentorId, alias: m?.alias || '', realName: sealed?.realName || '', bank: sealed?.bank || '', accountNumber: sealed?.accountNumber || '', count: p.count, payoutKrw: p.payoutKrw };
    }) };
  }
  /* GA8 · GA13 · GA30 · 7차 GA1/CA3: 지급 표를 연 적 있거나 선점이 잡힌 묶음은 expectedSheetHash가 필수다(없거나 다르면 409 STALE_PAYOUT_SHEET).
     선점자 A가 은행 이체를 끝내고 권한을 잃었을 때, 다른 운영자 B는 은행 이체내역을 확인한 뒤 A의 정확한 지급 표 해시(expectedSheetHash)와
     takeoverPaidConfirmed: true · reason을 함께 보내 선점을 풀지 않고 바로 지급 완료로 마감할 수 있다(이중 이체 · 중간 감액 차단) */
  function markBatchPaid(actor, batchId, at = now(), { expectedSheetHash, takeoverPaidConfirmed = false, reason = '' } = {}) {
    if (expectedSheetHash !== undefined && (typeof expectedSheetHash !== 'string' || !/^[0-9a-f]{64}$/.test(expectedSheetHash))) throw fault(400, 'VALUE');
    if (typeof takeoverPaidConfirmed !== 'boolean' || typeof reason !== 'string' || reason.length > 200 || CONTROL.test(reason)) throw fault(400, 'VALUE');
    return store.transaction(() => {
      const b = store.get(K.batch, batchId);
      if (!b) throw fault(404, 'NOT_FOUND');
      if (b.status === 'paid') throw fault(409, 'ALREADY_PAID');
      const takeover = !!(b.payoutClaimedBy && b.payoutClaimedBy !== actor);
      if (takeoverPaidConfirmed && !takeover) throw fault(400, 'VALUE');
      if (takeover) {
        if (!takeoverPaidConfirmed) throw fault(409, 'PAYOUT_LOCKED');
        if (!reason.trim()) throw fault(400, 'TRANSFER_CONFIRMATION_REQUIRED');
      }
      if (!b.payoutClaimedBy && (b.claimReleasedAt || b.lastPayoutSheetHash)) throw fault(409, 'PAYOUT_CLAIM_REQUIRED');
      // GA14 · GA18(6차): 지급 표가 한 번이라도 열렸거나 선점이 잡힌 묶음은 expectedSheetHash가 필수다(없거나 다르면 409 STALE_PAYOUT_SHEET)
      const sheetRequired = !!(b.lastPayoutSheetHash || b.payoutClaimedBy);
      if ((sheetRequired || expectedSheetHash !== undefined) && expectedSheetHash !== sheetHashOf(batchId, b)) throw fault(409, 'STALE_PAYOUT_SHEET');
      for (const ref of b.refs) { const r = ledgerRow(ref); if (r && r.status === 'accepted') moveLedger(ref, 'paid', at); }
      const next = takeover
        ? { ...b, status: 'paid', paidAt: iso(at), paidBy: actor, paidTakeoverFrom: b.payoutClaimedBy, paidTakeoverReason: reason.trim() }
        : { ...b, status: 'paid', paidAt: iso(at), paidBy: actor };
      store.put(K.batch, batchId, next);
      audit(actor, takeover ? 'batch-paid-takeover' : 'batch-paid', batchId,
        takeover ? `previousClaimer=${b.payoutClaimedBy} reason=${reason.trim().slice(0, 120)}` : '');
      return next;
    });
  }
  /* GA9 · CA9: 지급 표 선점 풀기. 잡은 운영자는 언제든, 다른 운영자는 force이거나 선점이 2시간(PAYOUT_CLAIM_TTL_MS)을 넘었을 때만 */
  /* GA13 · CA5(6차) · 7차 GA15/GA19/CA4: 남의 선점을 풀 때는 은행 이체내역 미이체 확인(transferNotSentConfirmed: true), 사유(reason),
     그리고 확인한 선점 버전의 지급 표 해시(expectedSheetHash)가 모두 일치해야 한다. 확인 사유는 묶음 행과 감사에 함께 보관한다 */
  function releasePayoutClaim(actor, batchId, { force = false, transferNotSentConfirmed = false, reason = '', expectedSheetHash } = {}) {
    if (typeof force !== 'boolean' || typeof transferNotSentConfirmed !== 'boolean' || typeof reason !== 'string' || reason.length > 200 || CONTROL.test(reason)) throw fault(400, 'VALUE');
    if (expectedSheetHash !== undefined && (typeof expectedSheetHash !== 'string' || !/^[0-9a-f]{64}$/.test(expectedSheetHash))) throw fault(400, 'VALUE');
    return store.transaction(() => {
      const b = store.get(K.batch, batchId);
      if (!b) throw fault(404, 'NOT_FOUND');
      if (b.status !== 'open') throw fault(409, 'NOT_OPEN');
      if (!b.payoutClaimedBy) return b;
      const claimedAt = Date.parse(b.payoutClaimedAt);
      const expired = !Number.isFinite(claimedAt) || now() - claimedAt > PAYOUT_CLAIM_TTL_MS;
      const self = b.payoutClaimedBy === actor;
      if (!self && !force && !expired) throw fault(409, 'PAYOUT_LOCKED');
      if (!self && !(transferNotSentConfirmed === true && reason.trim())) throw fault(400, 'TRANSFER_CONFIRMATION_REQUIRED');
      if ((!self || expectedSheetHash !== undefined) && expectedSheetHash !== sheetHashOf(batchId, b)) throw fault(409, 'STALE_PAYOUT_SHEET');
      const trimmed = reason.trim();
      const next = { ...b, payoutClaimedBy: null, payoutClaimedAt: null, claimReleasedAt: iso(now()),
        claimReleasedBy: actor, claimReleasedFrom: b.payoutClaimedBy, claimReleaseReason: self ? null : trimmed };
      store.put(K.batch, batchId, next);
      audit(actor, 'batch-payout-release', batchId, self ? 'self' : `${force ? 'force' : 'expired'}:confirmed previousClaimer=${b.payoutClaimedBy} reason=${trimmed.slice(0, 100)}`);
      return next;
    });
  }
  /* GA29 · GA30: 지급 뒤 이의 · 환불로 생긴 회수 대기 조정 항목. 운영자가 실제로 회수(또는 다음 지급에서 상계)한 뒤 resolve로 닫는다 */
  const listAdjustments = () => store.all(K.adjustment).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  /* GA1(6차): expectedStatus(운영자가 보던 상태: dispute_review · pending_recovery)를 주면 지금 상태와 같아야 닫는다. 0원 이의 검토를 기각하는 사이
     환불이 와서 회수 대기로 바뀌었으면 409 STATUS_CHANGED로 막아, 회수하지 않은 금액이 recovered: true로 닫히지 않게 한다. HTTP는 필수 */
  const ADJUSTMENT_OPEN = ['dispute_review', 'pending_recovery'];
  function resolveAdjustment(actor, adjustmentId, note, { expectedStatus } = {}) {
    if (typeof adjustmentId !== 'string' || !ADJUSTMENT_ID.test(adjustmentId) || !text(note, 200)) throw fault(400, 'VALUE');
    if (expectedStatus !== undefined && !ADJUSTMENT_OPEN.includes(expectedStatus)) throw fault(400, 'VALUE');
    return store.transaction(() => {
      const cur = store.get(K.adjustment, adjustmentId);
      if (!cur) throw fault(404, 'NOT_FOUND');
      if (cur.status !== 'pending_recovery' && cur.status !== 'dispute_review') throw fault(409, 'ALREADY_RESOLVED');
      if (expectedStatus !== undefined && cur.status !== expectedStatus) throw fault(409, 'STATUS_CHANGED');
      // GA9 · CA4: 회수 대기를 닫으면 실제 회수(recovered: true), 이의 검토를 닫으면 기각(recovered: false). 기각 뒤 실제 환불이 오면 회수 대기로 다시 연다
      const next = { ...cur, status: 'resolved', recovered: cur.status === 'pending_recovery', resolvedBy: actor || null, resolvedAt: iso(now()), note: note.trim() };
      store.put(K.adjustment, adjustmentId, next);
      // 감사에는 메모 내용을 남기지 않는다
      audit(actor, 'adjustment-resolve', adjustmentId);
      return next;
    });
  }

  // ───────────── HTTP ─────────────
  const reply = (res, status, data, { privateCache = false } = {}) => {
    const h = { ...headers('application/json; charset=utf-8') };
    h['Cache-Control'] = privateCache ? 'no-store, private' : (h['Cache-Control'] || 'no-store');
    res.writeHead(status, h); res.end(JSON.stringify(data));
  };
  async function readJson(req, max = 32 * 1024) {
    if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw fault(400, 'VALUE');
    const raw = await readRaw(req, max);
    try { return JSON.parse(raw.toString('utf8') || 'null'); } catch { throw fault(400, 'VALUE'); }
  }
  /* GE9: 선언된 길이(content-length)가 한도를 넘으면 읽기 전에 거절한다. 읽다가 넘어도 남은 본문은 req.resume()으로 흘려 버리고 413만 깔끔히 답한다 */
  function readRaw(req, max) {
    const declared = Number(req.headers?.['content-length']);
    if (Number.isFinite(declared) && declared > max) { req.resume?.(); return Promise.reject(fault(413, 'TOO_LARGE')); }
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0, over = false;
      req.on('data', part => {
        if (over) return;
        size += part.length;
        if (size > max) { over = true; chunks.length = 0; reject(fault(413, 'TOO_LARGE')); req.resume(); return; }
        chunks.push(part);
      });
      req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
      req.on('error', () => { if (!over) { over = true; reject(fault(400, 'VALUE')); } });
    });
  }
  function adminOf(req, method) {
    const auth = staff(req), user = auth?.user;
    if (!user?.active || user.role !== 'admin') throw fault(403, 'ADMIN_ONLY');
    const csrf = auth.body?.csrfToken;
    if (method !== 'GET' && (req.headers.origin !== origin || typeof csrf !== 'string' || !csrf || req.headers['x-csrf-token'] !== csrf)) throw fault(403, 'CSRF');
    return user;
  }
  /* Outbox 서명: X-SYNK-Outbox-Time(ms) · X-SYNK-Outbox-Signature = hex(HMAC-SHA256(secret, time + '.' + body)). 5분 넘게 어긋나면 거절 */
  function verifyOutbox(req, raw) {
    const secret = outboxSecret();
    if (typeof secret !== 'string' || secret.length < 32) throw fault(503, 'NOT_CONFIGURED');
    const t = Number(req.headers['x-synk-outbox-time']), sig = String(req.headers['x-synk-outbox-signature'] || '');
    if (!Number.isFinite(t) || Math.abs(now() - t) > S.outboxSkewMs || !/^[0-9a-f]{64}$/.test(sig)) throw fault(401, 'SIGNATURE');
    const want = createHmac('sha256', secret).update(String(t) + '.').update(raw).digest();
    if (!timingSafeEqual(want, Buffer.from(sig, 'hex'))) throw fault(401, 'SIGNATURE');
  }
  async function mentorOf(req, method) {
    const auth = await mentorIdentity(req);
    if (!auth?.user?.synkUserId) throw fault(401, 'SIGN_IN_REQUIRED');
    if (method !== 'GET') { if (req.headers.origin !== origin) throw fault(403, 'CSRF'); requireMentorCsrf(req, auth); }
    // 등록만 되어 있으면 me · nda까지는 연다(신규 멘토가 첫 서약을 해야 운영자가 활성화할 수 있다). 자료 길은 portal에서 활성 + 현재 서약을 따로 본다
    const m = mentorBySynk(auth.user.synkUserId);
    if (!m) throw fault(403, 'NOT_MENTOR');
    return m;
  }
  function noteView(mentorId) {
    const at = now(), list = (views.get(mentorId) || []).filter(t => at - t < S.rapidViews.windowMs);
    list.push(at); views.set(mentorId, list);
    audit(mentorId, 'packet-view', mentorId);
    if (list.length <= S.rapidViews.count) return;
    // 게이트웨이를 기다리는 사이 운영자가 바꾼 값(비활성화 · 계좌 · 평점)을 덮지 않게, 최신 행을 다시 읽어 표시 하나만 붙인다
    store.transaction(() => {
      const cur = store.get(K.mentor, mentorId);
      if (!cur || flagsOf(cur).includes('RAPID_VIEWS')) return;
      store.put(K.mentor, mentorId, { ...cur, ...addFlag(cur, 'RAPID_VIEWS'), updatedAt: iso(at) });
      audit(null, 'mentor-rapid-views', mentorId);
    });
  }
  function noteDiagView(mentorId) {
    const at = now(), list = (diagViews.get(mentorId) || []).filter(t => at - t < S.rapidViews.windowMs);
    list.push(at); diagViews.set(mentorId, list);
    audit(mentorId, 'diag-view', mentorId);
    if (list.length <= S.rapidViews.count) return;
    store.transaction(() => {
      const cur = store.get(K.mentor, mentorId);
      if (!cur || flagsOf(cur).includes('RAPID_DIAG_VIEWS')) return;
      store.put(K.mentor, mentorId, { ...cur, ...addFlag(cur, 'RAPID_DIAG_VIEWS'), updatedAt: iso(at) });
      audit(null, 'mentor-rapid-diag-views', mentorId);
    });
  }
  const requestIdOf = input => { if (!uuidOk(input?.requestId)) throw fault(400, 'VALUE'); return input.requestId.toLowerCase(); };
  /* GG4: 멘토마다 작업을 한 줄로 세운다(수동 배정과 운영자 상태 바꾸기가 같은 멘토에서 겹치지 않게). 메모리에만 둔다 */
  const mentorLocks = new Map();
  function withMentorLock(mentorId, fn) {
    const key = typeof mentorId === 'string' ? mentorId.toLowerCase() : '';
    const prev = mentorLocks.get(key) || Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    const tail = run.catch(() => {});
    mentorLocks.set(key, tail);
    void tail.then(() => { if (mentorLocks.get(key) === tail) mentorLocks.delete(key); });
    return run;
  }
  /* GG3: 게이트웨이를 부르기 직전 · 받은 직후 최신 행으로 활성 · 같은 계정 · 현재 서약을 다시 본다 */
  function stillActive(m) {
    const fresh = mentorById(m.mentorId);
    if (!(fresh?.active === true && fresh.synkUserId === m.synkUserId && fresh.ndaVersion === S.ndaVersion)) throw fault(403, 'NOT_ACTIVE');
    return fresh;
  }
  /* GA17: 커뮤니티 진단 요청 포털은 배정 정지 · 시험 미통과 상태까지 포함해 assignable(fresh)을 재확인한다 */
  function stillAssignable(m) {
    const fresh = mentorById(m.mentorId);
    if (!assignable(fresh) || fresh.synkUserId !== m.synkUserId) throw fault(403, 'NOT_ACTIVE');
    return fresh;
  }
  const REMOTE_TOUCH_AUDITS = new Set([
    'mentor-activate', 'mentor-deactivate', 'mentor-pause', 'mentor-resume', 'mentor-trial',
    'mentor-sync', 'mentor-sync-failed', 'mentor-auto-pause', 'assign', 'reassign', 'diag-assign',
  ]);
  /* r5 GA3 · r6 GA12 · GB8: 구판(remoteSynced 미기록) 행 가운데 원격을 건드릴 수 있는 상태 · 원격 접촉 감사 이력이 전혀 없는 행(초기 link · payout 포함)만 오기입 정정을 허용한다 */
  function isUntouchedLegacyMentor(m) {
    if (m.remoteSynced !== undefined || m.remoteDirty !== undefined) return false;
    if (m.active || m.assignmentPaused || m.trialPassed || m.ndaVersion || m.ndaSignedAt || m.pausedBy) return false;
    if ((m.ratings?.count || 0) > 0) return false;
    return !store.all(K.audit).some(a => a.target === m.mentorId && REMOTE_TOUCH_AUDITS.has(a.action));
  }
  /* 신형 키셋 커서 단일 계약(Supabase community-diagnostics-ops 선배포 전제): items 배열 누락 · 200건 초과 · 커서 누락 hasMore는 502로 거절한다(GB9) */
  function resolveDiagPage(r) {
    if (!Array.isArray(r?.items)) throw fault(502, 'GATEWAY');
    const items = r.items;
    if (items.length > 200) throw fault(502, 'GATEWAY');
    const hasMore = r.hasMore === true;
    const nextCursor = typeof r.nextCursor === 'string' && DIAG_CURSOR.test(r.nextCursor) ? r.nextCursor : null;
    if (hasMore && !nextCursor) throw fault(502, 'GATEWAY');
    return { items, hasMore, nextCursor: hasMore ? nextCursor : null };
  }
  /* 커뮤니티 진단 요청(3단계)용 관리자 SYNK ID와 포털 행위자(관리자 또는 활성·서약 완료 공식 멘토) 확인 */
  async function resolveAdminSynk(req, auth) {
    if (!auth?.user?.active || auth.user.role !== 'admin') return null;
    const raw = typeof adminSynkId === 'function' ? await adminSynkId(req, auth) : auth.body?.synkIdentity;
    return uuidOk(raw) ? raw.toLowerCase() : null;
  }
  /* GB3: 본문 수신 뒤 · Edge 응답 뒤에도 관리자 세션과 연결 SYNK ID가 유지되는지 재확인한다 */
  async function stillAdmin(req, actor) {
    const curSynk = await resolveAdminSynk(req, staff(req));
    if (!curSynk || curSynk !== actor.actorUserId) throw fault(403, 'NOT_ALLOWED');
  }
  async function stillDiagActor(req, actor) {
    if (actor.mentor) stillAssignable(actor.mentor);
    else await stillAdmin(req, actor);
  }
  async function mentorDiagActorFromReq(req) {
    const cAuth = await mentorIdentity(req);
    if (!cAuth?.user?.synkUserId) return null;
    const m = mentorBySynk(cAuth.user.synkUserId);
    if (!m || !assignable(m)) return null;
    return { actorRole: 'mentor', actorUserId: m.synkUserId, alias: m.alias, mentor: m };
  }
  async function diagnosticsActorOf(req, method) {
    const sAuth = staff(req);
    const adminSynk = await resolveAdminSynk(req, sAuth);
    if (method === 'GET') {
      if (adminSynk) return { actorRole: 'admin', actorUserId: adminSynk, alias: sAuth.user.name || 'SYNK 팀', mentor: null };
      const m = await mentorOf(req, 'GET');
      if (m.active !== true) throw fault(403, 'NOT_ACTIVE');
      if (m.ndaVersion !== S.ndaVersion) throw fault(403, 'NDA_REQUIRED');
      if (!assignable(m)) throw fault(403, 'NOT_ACTIVE');
      return { actorRole: 'mentor', actorUserId: m.synkUserId, alias: m.alias, mentor: m };
    }
    if (req.headers.origin !== origin) throw fault(403, 'CSRF');
    const adminCsrf = sAuth?.body?.csrfToken;
    if (adminSynk && typeof adminCsrf === 'string' && adminCsrf.length > 0 && req.headers['x-csrf-token'] === adminCsrf) {
      return { actorRole: 'admin', actorUserId: adminSynk, alias: sAuth.user.name || 'SYNK 팀', mentor: null };
    }
    const cAuth = await mentorIdentity(req);
    if (cAuth?.user?.synkUserId) {
      const m = mentorBySynk(cAuth.user.synkUserId);
      // 관리자 세션과 멘토 세션이 함께 있을 때는 등록된 멘토(m)이면서 멘토 CSRF가 맞을 때만 멘토 경로로 진입해
      // NOT_ACTIVE · NDA_REQUIRED를 그대로 반환하고, 미등록 고객 세션이나 CSRF 불일치는 운영자 403 CSRF를 반환한다(B2 · A4).
      if (adminSynk) {
        if (!m) throw fault(403, 'CSRF');
        let mentorCsrfOk = false;
        try { requireMentorCsrf(req, cAuth); mentorCsrfOk = true; } catch { mentorCsrfOk = false; }
        if (!mentorCsrfOk) throw fault(403, 'CSRF');
      } else {
        requireMentorCsrf(req, cAuth);
      }
      if (!m) throw fault(403, 'NOT_MENTOR');
      if (m.active !== true) throw fault(403, 'NOT_ACTIVE');
      if (m.ndaVersion !== S.ndaVersion) throw fault(403, 'NDA_REQUIRED');
      if (!assignable(m)) throw fault(403, 'NOT_ACTIVE');
      return { actorRole: 'mentor', actorUserId: m.synkUserId, alias: m.alias, mentor: m };
    }
    if (adminSynk) throw fault(403, 'CSRF');
    throw fault(401, 'SIGN_IN_REQUIRED');
  }
  function checkDiagnosticReplyInput(input) {
    if (!exactKeys(input, ['diagnosticId', 'summary', 'steps', 'prevention', 'suggestedRule', 'allowPublicShare', 'waiveBounty'], ['diagnosticId', 'summary', 'steps', 'prevention'])) return false;
    if (!uuidOk(input.diagnosticId) || !text(input.summary, 400) || !text(input.prevention, 600, { lines: true })) return false;
    if (!Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > 10 || !input.steps.every(s => text(s, 400, { lines: true }))) return false;
    if (input.suggestedRule != null && input.suggestedRule !== '' && !text(input.suggestedRule, 2000, { lines: true })) return false;
    if ('allowPublicShare' in input && typeof input.allowPublicShare !== 'boolean') return false;
    if ('waiveBounty' in input && typeof input.waiveBounty !== 'boolean') return false;
    return true;
  }

  async function admin(req, res, url, method) {
    const rest = url.pathname.slice(SOLIO_MENTOR_PATHS.admin.length);
    if (rest === 'outbox' && method === 'POST') {
      const raw = await readRaw(req, 16 * 1024);
      verifyOutbox(req, raw);
      let event;
      try { event = JSON.parse(raw.toString('utf8')); } catch { throw fault(400, 'VALUE'); }
      // GA31 · CA10: 평점은 같은 멘토의 수동 배정 · 운영자 상태 바꾸기와 한 줄로 세운다. 평점으로 배정 가능에서 불가로 바뀌면 Supabase 프로필도 곧바로 맞춘다
      if (event?.type === 'rated' && typeof event.mentorId === 'string') {
        const out = await withMentorLock(event.mentorId, async () => {
          const before = mentorById(event.mentorId);
          const hadNonRatingDirty = Boolean(before && before.remoteDirty === true && before.ratingSyncPending !== true);
          const result = recordLedgerEvent(event);
          const cur = before ? mentorById(before.mentorId) : null;
          // GB4 · GB5 · r2 A2/GA12 · r3 GA4: 평점 전이 또는 해당 평점의 미완료 동기화(ratingSyncPending)만 원격 재시도하며, 평점과 무관한 remoteDirty는 덮어쓰지 않는다
          const ratingSyncDue = Boolean(before && cur && (
            assignable(before) !== assignable(cur)
            || (cur.ratingSyncPending === true && (!cur.ratingSyncEventId || cur.ratingSyncEventId === event.eventId))
          ) && (cur.synkUserId || before.synkUserId));
          if (ratingSyncDue) {
            try {
              await gateway('profile_upsert', profileOf({ ...cur, synkUserId: cur.synkUserId || before.synkUserId }));
              const latest = mentorById(before.mentorId);
              if (latest) {
                store.put(K.mentor, before.mentorId, {
                  ...latest,
                  remoteSynced: true,
                  remoteDirty: hadNonRatingDirty ? true : false,
                  ratingSyncPending: false,
                  ratingSyncTargetActive: null,
                  ratingSyncEventId: null,
                });
              }
            } catch {
              const latest = mentorById(before.mentorId);
              if (latest && (latest.remoteDirty !== true || latest.ratingSyncPending !== true)) {
                store.put(K.mentor, before.mentorId, {
                  ...latest,
                  remoteDirty: true,
                  ratingSyncPending: true,
                  ratingSyncTargetActive: assignable(cur),
                  ratingSyncEventId: latest.ratingSyncEventId || event.eventId,
                });
              }
              audit(null, 'mentor-sync-failed', before.mentorId);
            }
          }
          return result;
        });
        return reply(res, 200, out);
      }
      return reply(res, 200, recordLedgerEvent(event));
    }
    const user = adminOf(req, method);
    if (url.search && !(rest === 'ledger' && method === 'GET') && !(rest === 'diagnostics/unsettled-bounties' && method === 'GET')) throw fault(400, 'VALUE');
    if (rest === 'mentors' && method === 'GET') return reply(res, 200, { mentors: mentors().map(adminMentor), ndaVersion: S.ndaVersion });
    if (rest === 'mentors' && method === 'POST') return reply(res, 201, registerMentor(user.id, await readJson(req)));
    const mentorRoute = /^mentors\/([0-9a-f-]{36})$/i.exec(rest);
    if (mentorRoute && method === 'POST') {
      const input = await readJson(req), mentorId = mentorRoute[1].toLowerCase();
      // GG4 · GB2 · GA1 · GA5 · GA6 · GA7 · GA12 · GA14 · GA18 · Fable M1~M6:
      // 로컬을 먼저 쓰고 롤백하지 않으며, 모든 사전 검증은 buildMentorUpdate 단일 함수로 통일한다.
      // 1) 활성화(activate/resume): 원격 profile_upsert(active:true)를 먼저 성공시킨 뒤 로컬을 커밋한다(확정 4xx가 아닌 불확실 실패 시 최신 행에 remoteDirty 마킹).
      // 2) 계정 변경(link): 전역 link 잠금으로 직렬화한다. 원격 profile_upsert는 이미 동기화된 mentor_id의 user_id 변경을 불허하므로(solio-mentor-store.js),
      //    원격 동기화·활성·미동기화 이력이 있는 멘토의 계정 변경은 409 MENTOR_ACCOUNT_LOCKED로 차단(비활성화 후 신규 멘토 등록)하고, 미동기화 신규 멘토의 오기입 정정만 허용한다.
      // 3) 비활성화·정지(deactivate/pause): 로컬을 먼저 차단하고 원격 비활성화를 동기화하되, await 뒤 최신 행을 다시 읽어 플래그만 병합한다.
      const runUpdate = () => withMentorLock(mentorId, async () => {
        const before = mentorById(mentorId);
        if (!before) throw fault(404, 'NOT_FOUND');
        const { action, next: candidate } = buildMentorUpdate(before, input);
        if (action === 'link') {
          const synk = input.synkUserId.toLowerCase();
          // r4 GA11/GA15 + r5 GA3 + r6 GA1/GA12: 원격 동기화가 한 번도 없었던 신규 행(remoteSynced === false && remoteDirty !== true) 또는
          // 구판 미접촉 행(isUntouchedLegacyMentor)만 오기입 정정을 허용한다.
          // 같은 계정 재저장 시에는 기존 remoteSynced · remoteDirty를 절대 초기화하지 않는다(r6 GA1).
          const changed = synk !== before.synkUserId;
          const allowChange = (before.remoteSynced === false && before.remoteDirty !== true) || isUntouchedLegacyMentor(before);
          if (changed && before.synkUserId && (assignable(before) || !allowChange)) {
            throw fault(409, 'MENTOR_ACCOUNT_LOCKED');
          }
          const linked = (changed && before.remoteSynced === undefined) ? { ...candidate, remoteSynced: false, remoteDirty: false } : candidate;
          store.put(K.mentor, mentorId, linked);
          audit(user.id, 'mentor-link', mentorId);
          return adminMentor(linked);
        }
        // GA1 · GA2 · GA12 · r5 GA4: activate · resume · trial(passed:true) 등 배정 가능 진입 경로와
        // 이미 로컬 배정 가능 상태에서의 명시적 activate · resume 재적용(구판 원격 불일치 복구)을 단일 경로로 통합한다.
        // 원격 profile_upsert 직전 로컬에 remoteDirty:true(Write-Ahead Log)를 선기록해, 원격 성공 후 최종 로컬 저장이 실패(500)해도
        // remoteDirty가 남아 link 계정 변경 차단과 /sync 복구가 보장된다.
        const enteringAssignable = (!assignable(before) && assignable(candidate))
          || ((action === 'activate' || action === 'resume') && assignable(candidate));
        if (enteringAssignable && candidate.synkUserId) {
          const prevDirty = before.remoteDirty === true;
          store.put(K.mentor, mentorId, { ...before, remoteDirty: true });
          try {
            await gateway('profile_upsert', profileOf(candidate));
          } catch (err) {
            const definite4xx = Number.isInteger(err?.status) && err.status >= 400 && err.status < 500;
            if (definite4xx && !prevDirty) {
              try {
                const latest = mentorById(mentorId);
                if (latest) store.put(K.mentor, mentorId, { ...latest, remoteDirty: false });
              } catch { /* 이미 remoteDirty:true가 안전하게 남아 있으므로 유지 */ }
            }
            audit(user.id, 'mentor-sync-failed', mentorId);
            throw fault(503, 'REMOTE_SYNC_FAILED');
          }
          const latestBeforeCommit = mentorById(mentorId);
          if (!latestBeforeCommit) throw fault(404, 'NOT_FOUND');
          const { next: finalRow } = buildMentorUpdate(latestBeforeCommit, input);
          const stamped = { ...finalRow, remoteSynced: true, remoteDirty: false, ratingSyncPending: false, ratingSyncTargetActive: null, ratingSyncEventId: null };
          store.put(K.mentor, mentorId, stamped);
          audit(user.id, 'mentor-' + action, mentorId);
          return adminMentor(stamped);
        }
        // GA1 · GA2 · GA12 · A2 · A7: 배정 가능 → 불가 전환뿐 아니라 이전에 불확실 실패(remoteDirty:true)가 남은 비활성 멘토에게
        // 운영자가 deactivate · pause · trial(false)를 명시 호출한 경우에도 원격 profile_upsert(active:false)를 보내 권한을 확실히 회수한다
        const leavingAssignable = (assignable(before) || before.remoteDirty === true)
          && !assignable(candidate)
          && Boolean(candidate.synkUserId || before.synkUserId);
        // 배정 가능 → 불가 전환도 로컬 저장 시점에 remoteDirty:true를 함께 WAL 선기록해 원격 동기화 중 중단되어도 불일치가 숨겨지지 않는다
        store.put(K.mentor, mentorId, leavingAssignable ? { ...candidate, remoteDirty: true } : candidate);
        audit(user.id, 'mentor-' + action, mentorId);
        let syncedPending = leavingAssignable || candidate.remoteDirty === true;
        if (leavingAssignable) {
          try {
            await gateway('profile_upsert', profileOf({ ...candidate, synkUserId: candidate.synkUserId || before.synkUserId }));
            const latest = mentorById(mentorId);
            if (latest) store.put(K.mentor, mentorId, { ...latest, remoteSynced: true, remoteDirty: false, ratingSyncPending: false, ratingSyncTargetActive: null, ratingSyncEventId: null });
            syncedPending = false;
          } catch {
            try {
              const latest = mentorById(mentorId);
              if (latest && latest.remoteDirty !== true) store.put(K.mentor, mentorId, { ...latest, remoteDirty: true });
            } catch { /* WAL로 이미 remoteDirty:true 기록됨 */ }
            syncedPending = true;
            audit(user.id, 'mentor-sync-failed', mentorId);
          }
        }
        const finalLatest = mentorById(mentorId) || candidate;
        return { ...adminMentor(finalLatest), remoteSyncPending: syncedPending };
      });
      const out = input?.action === 'link' ? await withLinkLock(runUpdate) : await runUpdate();
      return reply(res, 200, out);
    }
    if (rest === 'ledger' && method === 'GET') {
      const status = url.searchParams.get('status');
      if ([...url.searchParams.keys()].some(k => k !== 'status') || (status && !LEDGER_STATES.includes(status))) throw fault(400, 'VALUE');
      return reply(res, 200, { settings: { amountKrw: S.amountKrw, platformFeeKrw: S.platformFeeKrw, mentorPayoutKrw: S.mentorPayoutKrw, disputeDays: S.disputeDays },
        rows: store.all(K.ledger).filter(r => !status || r.status === status).map(r => ({ ...r, alias: mentorById(r.mentorId)?.alias || '' })) });
    }
    if (rest === 'promote' && method === 'POST') { await readJson(req, 1024); return reply(res, 200, promoteAcceptedLedger()); }
    if (rest === 'batches' && method === 'GET') return reply(res, 200, { batches: store.all(K.batch) });
    if (rest === 'batches' && method === 'POST') { const input = await readJson(req, 1024); if (!exactKeys(input, ['month'])) throw fault(400, 'VALUE'); return reply(res, 200, createMonthlyBatch(user.id, input.month)); }
    const batchRoute = /^batches\/(mb-\d{4}-\d{2})\/(paid|payout|release-claim)$/.exec(rest);
    if (batchRoute && batchRoute[2] === 'paid' && method === 'POST') {
      const input = await readJson(req, 1024);
      // GA8 · 7차 GA1: 본문 { expectedSheetHash?, takeoverPaidConfirmed?, reason? }
      if (input !== null && (!exactKeys(input, ['expectedSheetHash', 'takeoverPaidConfirmed', 'reason'], [])
        || ('expectedSheetHash' in input && typeof input.expectedSheetHash !== 'string')
        || ('takeoverPaidConfirmed' in input && typeof input.takeoverPaidConfirmed !== 'boolean')
        || ('reason' in input && typeof input.reason !== 'string'))) throw fault(400, 'VALUE');
      return reply(res, 200, markBatchPaid(user.id, batchRoute[1], undefined, {
        expectedSheetHash: input?.expectedSheetHash,
        takeoverPaidConfirmed: input?.takeoverPaidConfirmed === true,
        reason: input?.reason ?? '',
      }));
    }
    if (batchRoute && batchRoute[2] === 'release-claim' && method === 'POST') {
      const input = await readJson(req, 1024);
      if (!exactKeys(input, ['force', 'transferNotSentConfirmed', 'reason', 'expectedSheetHash'], [])
        || ('force' in input && typeof input.force !== 'boolean')
        || ('transferNotSentConfirmed' in input && typeof input.transferNotSentConfirmed !== 'boolean')
        || ('reason' in input && typeof input.reason !== 'string')
        || ('expectedSheetHash' in input && typeof input.expectedSheetHash !== 'string')) throw fault(400, 'VALUE');
      return reply(res, 200, releasePayoutClaim(user.id, batchRoute[1], {
        force: input.force === true,
        transferNotSentConfirmed: input.transferNotSentConfirmed === true,
        reason: input.reason ?? '',
        expectedSheetHash: input.expectedSheetHash,
      }));
    }
    if (rest === 'adjustments' && method === 'GET') return reply(res, 200, { adjustments: listAdjustments() });
    const adjustmentRoute = /^adjustments\/([^/]{1,120})\/resolve$/.exec(rest);
    if (adjustmentRoute && method === 'POST') {
      let id;
      try { id = decodeURIComponent(adjustmentRoute[1]); } catch { throw fault(400, 'VALUE'); }
      const input = await readJson(req, 2048);
      // GA1(6차): 본문 { note, expectedStatus } 둘 다 필수
      if (!exactKeys(input, ['note', 'expectedStatus']) || !ADJUSTMENT_OPEN.includes(input.expectedStatus)) throw fault(400, 'VALUE');
      return reply(res, 200, resolveAdjustment(user.id, id, input.note, { expectedStatus: input.expectedStatus }));
    }
    if (batchRoute && batchRoute[2] === 'payout' && method === 'GET') return reply(res, 200, payoutSheet(user.id, batchRoute[1]), { privateCache: true });
    const disputeRoute = /^disputes\/([A-Za-z0-9_-]{8,64})$/.exec(rest);
    if (disputeRoute && method === 'POST') { const input = await readJson(req, 1024); if (!exactKeys(input, ['outcome'])) throw fault(400, 'VALUE'); return reply(res, 200, resolveDispute(user.id, disputeRoute[1], input.outcome)); }
    // 1단계 수동 배정: 대기 줄은 상태만 본다. request_id는 Supabase로 건네기만 하고 회사 서버에 남기지 않는다
    if (rest === 'queue' && method === 'GET') {
      const q = await gateway('mentor-admin-queue', {});
      const rows = Array.isArray(q.requests) ? q.requests.filter(r => UUID.test(r?.requestId || '')).slice(0, 200).map(r => ({ requestId: r.requestId, state: String(r.state || ''), createdAt: r.createdAt || null,
        matchDeadlineAt: r.matchDeadlineAt || null, reassignCount: Number.isInteger(r.reassignCount) ? r.reassignCount : 0, allowReassign: r.allowReassign === true })) : [];
      return reply(res, 200, { requests: rows, mentors: mentors().filter(assignable).map(publicMentor) }, { privateCache: true });
    }
    if (rest === 'assign' && method === 'POST') {
      const input = await readJson(req, 1024);
      if (!exactKeys(input, ['requestId', 'mentorId', 'reassign'], ['requestId', 'mentorId'])) throw fault(400, 'VALUE');
      const requestId = requestIdOf(input);
      if (!uuidOk(input.mentorId)) throw fault(400, 'VALUE');
      return withMentorLock(input.mentorId, () => assignLocked(user, res, requestId, mentorById(input.mentorId)));
    }
    const syncRoute = /^mentors\/([0-9a-f-]{36})\/sync$/i.exec(rest);
    if (syncRoute && method === 'POST') {
      await readJson(req, 1024);
      const syncId = syncRoute[1].toLowerCase();
      return withMentorLock(syncId, async () => {
        const m = mentorById(syncId);
        if (!m) throw fault(404, 'NOT_FOUND');
        if (!m.synkUserId) throw fault(409, 'NOT_LINKED');
        // A5: /sync도 원격 호출 직전 remoteDirty:true(WAL)를 먼저 기록해, 원격 저장 후 응답 유실 · 로컬 저장 실패 시에도 link 계정 변경을 차단한다
        const prevDirty = m.remoteDirty === true;
        store.put(K.mentor, syncId, { ...m, remoteDirty: true });
        try {
          await gateway('profile_upsert', profileOf(m));
        } catch (err) {
          const definite4xx = Number.isInteger(err?.status) && err.status >= 400 && err.status < 500;
          if (definite4xx && !prevDirty) {
            try {
              const latestErr = mentorById(syncId);
              if (latestErr) store.put(K.mentor, syncId, { ...latestErr, remoteDirty: false });
            } catch { /* remoteDirty: true 유지 */ }
          }
          audit(user.id, 'mentor-sync-failed', m.mentorId);
          throw err;
        }
        const latest = mentorById(syncId);
        if (latest) store.put(K.mentor, syncId, { ...latest, remoteSynced: true, remoteDirty: false, ratingSyncPending: false, ratingSyncTargetActive: null, ratingSyncEventId: null });
        audit(user.id, 'mentor-sync', m.mentorId);
        return reply(res, 200, { ok: true, active: assignable(latest || m) });
      });
    }
    // 커뮤니티 비공개 진단 요청 운영자 전용 경로(배정 · 종료 환불 · 바운티 정산 · 미정산 목록)
    if (rest.startsWith('diagnostics/')) {
      const synkUserId = await resolveAdminSynk(req, staff(req));
      if (!synkUserId) throw fault(403, 'SYNK_LINK_REQUIRED');
      if (rest === 'diagnostics/unsettled-bounties' && method === 'GET') {
        const rawCur = url.searchParams.get('cursor');
        if ([...url.searchParams.keys()].some(k => k !== 'cursor')) throw fault(400, 'VALUE');
        if (rawCur !== null && !DIAG_CURSOR.test(rawCur)) throw fault(400, 'VALUE');
        const r = await gateway('community-diagnostics-ops', { action: 'list_unsettled_bounties', actorRole: 'admin', actorUserId: synkUserId, ...(rawCur ? { cursor: rawCur } : {}) });
        const page = resolveDiagPage(r);
        return reply(res, 200, { ok: true, items: page.items, hasMore: page.hasMore, nextCursor: page.nextCursor }, { privateCache: true });
      }
      if (rest === 'diagnostics/assign' && method === 'POST') {
        const input = await readJson(req, 1024);
        if (!exactKeys(input, ['diagnosticId', 'mentorId']) || !uuidOk(input.diagnosticId) || !uuidOk(input.mentorId)) throw fault(400, 'VALUE');
        const diagnosticId = input.diagnosticId.toLowerCase(), mentorId = input.mentorId.toLowerCase();
        return withMentorLock(mentorId, async () => {
          const m = mentorById(mentorId);
          if (!assignable(m) || !m.synkUserId) throw fault(409, 'NOT_ASSIGNABLE');
          // r3 GA5 · GA8 · CA2 · CA3: Edge(SYNK-talk/lib/solio-community-diagnostics.js opsAssign)가 운영 권한·대상 진단 유효성·expectedMentorUserId 일치를
          // 같은 트랜잭션에서 먼저 대조하므로 바로 assign을 호출한다(404/403 대상에 profile_upsert 선실행 차단).
          // 미동기화/더티 멘토에서 Edge가 409 NOT_ASSIGNABLE을 돌려준 경우에만 1회 profile_upsert 후 assign을 재시도하고, 응답 assignedUserId 일치를 필수 검증한다.
          let targetMentor = m;
          const sendAssign = target => gateway('community-diagnostics-ops', {
            action: 'assign', actorRole: 'admin', actorUserId: synkUserId, diagnosticId,
            mentorId: target.mentorId, expectedMentorUserId: target.synkUserId,
          });
          let r;
          try {
            r = await sendAssign(targetMentor);
          } catch (err) {
            if (err?.status === 409 && err?.code === 'NOT_ASSIGNABLE' && (m.remoteSynced !== true || m.remoteDirty === true)) {
              await gateway('profile_upsert', profileOf(m));
              const synced = mentorById(m.mentorId);
              if (!assignable(synced) || !synced.synkUserId || synced.synkUserId !== m.synkUserId) {
                if (synced?.synkUserId) { try { await gateway('profile_upsert', profileOf(synced)); } catch { /* 다음 동기화가 맞춘다 */ } }
                throw fault(409, 'NOT_ASSIGNABLE');
              }
              targetMentor = { ...synced, remoteSynced: true, remoteDirty: false, ratingSyncPending: false, ratingSyncTargetActive: null, ratingSyncEventId: null };
              store.put(K.mentor, synced.mentorId, targetMentor);
              r = await sendAssign(targetMentor);
            } else {
              throw err;
            }
          }
          const gotAssignedUser = typeof r?.diagnostic?.assignedUserId === 'string' ? r.diagnostic.assignedUserId.toLowerCase() : '';
          if (!gotAssignedUser) {
            audit(user.id, 'diag-assign-unverified', targetMentor.mentorId);
            throw fault(502, 'GATEWAY');
          }
          if (gotAssignedUser !== targetMentor.synkUserId.toLowerCase()) {
            const latest = mentorById(targetMentor.mentorId);
            if (latest) store.put(K.mentor, latest.mentorId, { ...latest, remoteDirty: true });
            audit(user.id, 'diag-assign-mismatch', targetMentor.mentorId);
            throw fault(502, 'GATEWAY');
          }
          const fresh = mentorById(m.mentorId) || targetMentor;
          audit(user.id, 'diag-assign', fresh.mentorId);
          return reply(res, 200, { ok: true, diagnostic: r.diagnostic, mentor: publicMentor(fresh) }, { privateCache: true });
        });
      }
      if (rest === 'diagnostics/close' && method === 'POST') {
        const input = await readJson(req, 2048);
        if (!exactKeys(input, ['diagnosticId', 'reason']) || !uuidOk(input.diagnosticId) || !text(input.reason, 300) || input.reason.trim().length < 2) throw fault(400, 'VALUE');
        const diagnosticId = input.diagnosticId.toLowerCase();
        const r = await gateway('community-diagnostics-ops', { action: 'close_refund', actorRole: 'admin', actorUserId: synkUserId, diagnosticId, reason: input.reason.trim() });
        if (typeof r?.refunded !== 'boolean' || (r?.closed !== undefined && r.closed !== true)) {
          audit(user.id, 'diag-close-unverified', 'diag-private', 'unverified');
          throw fault(502, 'GATEWAY');
        }
        audit(user.id, 'diag-close', 'diag-private', r.refunded === true ? 'refunded' : 'closed');
        return reply(res, 200, { ok: true, refunded: r.refunded === true }, { privateCache: true });
      }
      if (rest === 'diagnostics/resolve-bounty' && method === 'POST') {
        const input = await readJson(req, 2048);
        if (!exactKeys(input, ['diagnosticId', 'outcome', 'replyId', 'reason'], ['diagnosticId', 'outcome', 'reason'])
          || !uuidOk(input.diagnosticId) || !['award', 'refund', 'forfeit'].includes(input.outcome)
          || (input.replyId != null && !uuidOk(input.replyId)) || !text(input.reason, 300) || input.reason.trim().length < 2) throw fault(400, 'VALUE');
        if (input.outcome === 'award' && !input.replyId) throw fault(400, 'VALUE');
        const diagnosticId = input.diagnosticId.toLowerCase();
        const r = await gateway('community-diagnostics-ops', {
          action: 'bounty_resolve', actorRole: 'admin', actorUserId: synkUserId, diagnosticId, outcome: input.outcome,
          ...(input.replyId ? { replyId: input.replyId.toLowerCase() } : {}), reason: input.reason.trim(),
        });
        // GB6 · r2 GA13/CA1: 확정 정산 영수증(outcome 일치 + settled:true)을 엄격 요구하고, 미확인 응답이면 감사 기록을 남긴 뒤 502를 반환한다
        const verifiedOutcome = ['award', 'refund', 'forfeit'].includes(r?.outcome) ? r.outcome : null;
        if (!verifiedOutcome || verifiedOutcome !== input.outcome || r?.settled !== true) {
          audit(user.id, 'diag-bounty-resolve-unverified', 'diag-private', input.outcome);
          throw fault(502, 'GATEWAY');
        }
        audit(user.id, 'diag-bounty-resolve', 'diag-private', verifiedOutcome);
        return reply(res, 200, { ok: true, outcome: verifiedOutcome }, { privateCache: true });
      }
    }
    throw fault(404, 'NOT_FOUND');
  }
  async function assignLocked(user, res, requestId, m) {
    {
      if (!assignable(m) || !m.synkUserId) throw fault(409, 'NOT_ASSIGNABLE');
      // Supabase 멘토 프로필을 먼저 맞춘 뒤 배정한다. 다시 배정은 Supabase assign이 지금 배정을 보고 스스로 가른다(reassign 칸 없음).
      // 정산 열쇠(settlement_ref)는 assign 응답이 아니라 Outbox assigned 이벤트로 들어와 원장에 한 번만 적힌다
      await gateway('profile_upsert', profileOf(m));
      // 프로필을 맞추는 사이 다른 운영자가 정지 · 비활성화하거나 SYNK 계정을 바꿨을 수 있다(GE3). 최신 행으로 다시 보고, 자격이 없으면 배정하지 않고 프로필만 최신으로 되돌린다
      const fresh = mentorById(m.mentorId);
      if (!assignable(fresh) || !fresh.synkUserId || fresh.synkUserId !== m.synkUserId) {
        if (fresh?.synkUserId) { try { await gateway('profile_upsert', profileOf(fresh)); } catch { /* 다음 동기화가 맞춘다 */ } }
        throw fault(409, 'NOT_ASSIGNABLE');
      }
      const r = await gateway('assign', { requestId, mentorId: fresh.mentorId });
      // 감사 이름은 입력 칸이 아니라 Supabase가 실제로 센 다시 배정 횟수로 정한다
      audit(user.id, Number.isInteger(r?.reassignCount) && r.reassignCount > 0 ? 'reassign' : 'assign', fresh.mentorId);
      // GG4: 잠금 밖(직접 호출)에서 배정 중에 권한이 바뀌었으면 프로필을 최신(배정 불가)으로 다시 맞추고 409로 알린다
      const after = mentorById(fresh.mentorId);
      if (!after || !assignable(after) || after.synkUserId !== fresh.synkUserId) {
        // GA31 · CA10: Supabase 쪽 배정은 이미 됐다. 프로필을 곧바로 비활성으로 맞추고, 운영자에게 다른 멘토로 다시 배정하라고 알린다
        if (after) { try { await gateway('profile_upsert', profileOf({ ...after, active: false, synkUserId: fresh.synkUserId })); } catch { /* 다음 동기화가 맞춘다 */ } }
        audit(user.id, 'assign-revoked', fresh.mentorId);
        throw faultWith(409, 'NOT_ASSIGNABLE', { requiresReassign: true });
      }
      return reply(res, 200, { ok: true, state: String(r?.state || ''), reassignCount: Number.isInteger(r?.reassignCount) ? r.reassignCount : 0, mentor: publicMentor(fresh) });
    }
  }

  async function portal(req, res, url, method) {
    const rest = url.pathname.slice(SOLIO_MENTOR_PATHS.portal.length);
    if (url.search && !(rest === 'diagnostics' && method === 'GET')) throw fault(400, 'VALUE');
    const p = { privateCache: true };
    // 탭 권한 확인(사업계획서 멘토 vs 커뮤니티 진단 요청). 회사 관리자는 실제 Edge 진단 운영 권한을 확인해 권한 없는 관리자가 멘토 권한을 가리지 않게 한다(GB2 · B1)
    if (rest === 'capabilities' && method === 'GET') {
      const sAuth = staff(req);
      const adminSynk = await resolveAdminSynk(req, sAuth);
      const cAuth = await mentorIdentity(req);
      const m = cAuth?.user?.synkUserId ? mentorBySynk(cAuth.user.synkUserId) : null;
      if (!adminSynk && !cAuth?.user?.synkUserId) throw fault(401, 'SIGN_IN_REQUIRED');
      if (!adminSynk && !m) throw fault(403, 'NOT_MENTOR');
      let adminDiagOk = false;
      if (adminSynk) {
        try {
          await gateway('community-diagnostics-ops', { action: 'list_queue', actorRole: 'admin', actorUserId: adminSynk });
          adminDiagOk = true;
        } catch (err) {
          // r2 GA4: 명시적 권한 거절(403/NOT_ALLOWED/NOT_ACTIVE/SANCTIONED)만 false로 처리하고 429·502·503 등 일시 장애는 상위로 전달한다
          if (err?.status === 403 || ['NOT_ALLOWED', 'NOT_ACTIVE', 'SANCTIONED'].includes(err?.code)) {
            adminDiagOk = false;
          } else {
            if (err instanceof MentorFault) throw err;
            const st = err?.status === 429 ? 429 : (err?.status === 503 ? 503 : 502);
            throw fault(st, typeof err?.code === 'string' && err.code ? err.code : 'GATEWAY');
          }
        }
      }
      const bizplanMentor = !!(m && m.active === true && m.ndaVersion === S.ndaVersion);
      const diagMentor = assignable(m);
      return reply(res, 200, {
        ok: true,
        bizplanMentor,
        diagnostics: !!(adminDiagOk || diagMentor),
        isAdmin: adminDiagOk,
        alias: adminDiagOk ? (sAuth.user.name || 'SYNK 팀') : ((diagMentor || bizplanMentor) ? m.alias : (m?.alias || sAuth?.user?.name || 'SYNK 팀')),
        ...(adminDiagOk ? { adminCsrfToken: sAuth.body?.csrfToken || null } : {}),
        ...(m ? { mentorRegistered: true, mentorId: m.mentorId, active: m.active === true, assignable: diagMentor, ndaCurrent: m.ndaVersion === S.ndaVersion, ndaVersion: S.ndaVersion } : {}),
      }, p);
    }
    // 커뮤니티 비공개 진단 요청 탭(관리자 또는 활성·서약 완료 공식 멘토, 키셋 커서 페이지네이션)
    if (rest === 'diagnostics' && method === 'GET') {
      const rawCur = url.searchParams.get('cursor');
      if ([...url.searchParams.keys()].some(k => k !== 'cursor')) throw fault(400, 'VALUE');
      if (rawCur !== null && !DIAG_CURSOR.test(rawCur)) throw fault(400, 'VALUE');
      let actor = await diagnosticsActorOf(req, 'GET');
      const queryFor = act => ({ action: 'list_queue', actorRole: act.actorRole, actorUserId: act.actorUserId, ...(rawCur ? { cursor: rawCur } : {}) });
      let r;
      try {
        r = await gateway('community-diagnostics-ops', queryFor(actor));
      } catch (err) {
        if (actor.actorRole === 'admin' && (err?.code === 'NOT_ALLOWED' || err?.code === 'SANCTIONED')) {
          // GB2 · B1 · r2 GA11/CA4: 진단 운영 권한 없는 회사 관리자 세션에 활성 멘토 세션이 함께 있으면 멘토 역할로 목록을 조회하되,
          // 목록 조회 중 NOT_ACTIVE는 profile_upsert로 덮어쓰지 않고 그대로 반환한다
          const fallbackMentor = await mentorDiagActorFromReq(req);
          if (!fallbackMentor) throw err;
          actor = fallbackMentor;
          r = await gateway('community-diagnostics-ops', queryFor(actor));
        } else {
          throw err;
        }
      }
      await stillDiagActor(req, actor);
      const page = resolveDiagPage(r);
      return reply(res, 200, {
        ok: true,
        actorRole: actor.actorRole,
        items: page.items,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        mentors: actor.actorRole === 'admin' ? mentors().filter(assignable).map(publicMentor) : [],
      }, p);
    }
    if (rest === 'diagnostics/detail' && method === 'POST') {
      const actor = await diagnosticsActorOf(req, 'POST');
      const input = await readJson(req, 1024);
      if (!exactKeys(input, ['diagnosticId']) || !uuidOk(input.diagnosticId)) throw fault(400, 'VALUE');
      await stillDiagActor(req, actor);
      const r = await gateway('community-diagnostics-ops', { action: 'read_detail', actorRole: actor.actorRole, actorUserId: actor.actorUserId, diagnosticId: input.diagnosticId.toLowerCase() });
      if (actor.mentor) noteDiagView(actor.mentor.mentorId);
      await stillDiagActor(req, actor);
      return reply(res, 200, {
        ok: true,
        diagnostic: r.diagnostic || null,
        replies: Array.isArray(r.replies) ? r.replies : [],
        watermark: { alias: actor.alias, viewedAt: iso(now()) },
      }, p);
    }
    if (rest === 'diagnostics/claim' && method === 'POST') {
      const actor = await diagnosticsActorOf(req, 'POST');
      if (actor.actorRole !== 'mentor') throw fault(403, 'MENTOR_ONLY');
      const input = await readJson(req, 1024);
      if (!exactKeys(input, ['diagnosticId']) || !uuidOk(input.diagnosticId)) throw fault(400, 'VALUE');
      const diagnosticId = input.diagnosticId.toLowerCase();
      const r = await withMentorLock(actor.mentor.mentorId, async () => {
        stillAssignable(actor.mentor);
        const resClaim = await gateway('community-diagnostics-ops', { action: 'claim', actorRole: 'mentor', actorUserId: actor.actorUserId, diagnosticId });
        audit(actor.mentor.mentorId, 'diag-claim', actor.mentor.mentorId);
        return resClaim;
      });
      return reply(res, 200, { ok: true, diagnostic: r.diagnostic || null }, p);
    }
    if (rest === 'diagnostics/reply' && method === 'POST') {
      const actor = await diagnosticsActorOf(req, 'POST');
      const input = await readJson(req, 32 * 1024);
      if (!checkDiagnosticReplyInput(input)) throw fault(400, 'VALUE');
      await stillDiagActor(req, actor);
      const diagnosticId = input.diagnosticId.toLowerCase();
      const r = await gateway('community-diagnostics-ops', {
        action: 'submit_reply', actorRole: actor.actorRole, actorUserId: actor.actorUserId, diagnosticId,
        summary: input.summary.trim(), steps: input.steps.map(s => s.trim()), prevention: input.prevention.trim(),
        ...(input.suggestedRule ? { suggestedRule: input.suggestedRule.trim() } : {}),
        allowPublicShare: input.allowPublicShare === true, waiveBounty: input.waiveBounty === true,
      });
      audit(actor.mentor ? actor.mentor.mentorId : actor.actorUserId, 'diag-reply', actor.mentor ? actor.mentor.mentorId : 'diag-private');
      return reply(res, 200, { ok: true, reply: r.reply || null, masked: r.masked === true }, p);
    }
    if (rest === 'diagnostics/request-review' && method === 'POST') {
      const actor = await diagnosticsActorOf(req, 'POST');
      const input = await readJson(req, 2048);
      if (!exactKeys(input, ['diagnosticId', 'reason']) || !uuidOk(input.diagnosticId) || !text(input.reason, 500)) throw fault(400, 'VALUE');
      await stillDiagActor(req, actor);
      const diagnosticId = input.diagnosticId.toLowerCase();
      const r = await gateway('community-diagnostics-ops', { action: 'request_review', actorRole: actor.actorRole, actorUserId: actor.actorUserId, diagnosticId, reason: input.reason.trim() });
      audit(actor.mentor ? actor.mentor.mentorId : actor.actorUserId, 'diag-review-request', actor.mentor ? actor.mentor.mentorId : 'diag-private');
      return reply(res, 200, { ok: true, bountyStatus: r.bountyStatus || 'review_requested' }, p);
    }
    const m = await mentorOf(req, method);
    if (rest === 'me' && method === 'GET') return reply(res, 200, { ...publicMentor(m), ndaVersion: S.ndaVersion, ndaCurrent: m.ndaVersion === S.ndaVersion, active: m.active === true, paused: !!m.assignmentPaused }, p);
    if (rest === 'nda' && method === 'POST') {
      const input = await readJson(req, 1024);
      if (!exactKeys(input, ['version', 'agree']) || input.version !== S.ndaVersion || input.agree !== true) throw fault(400, 'VALUE');
      store.transaction(() => {
        const cur = store.get(K.mentor, m.mentorId);
        // GE2: 로그인 확인 뒤 운영자가 이 멘토 행을 다른 SYNK 계정으로 바꿨다면 지금 사람의 서약으로 적지 않는다
        if (!cur || cur.synkUserId !== m.synkUserId) throw fault(403, 'NOT_MENTOR');
        store.put(K.mentor, m.mentorId, { ...cur, ndaVersion: S.ndaVersion, ndaSignedAt: iso(now()), updatedAt: iso(now()) });
        audit(m.mentorId, 'nda-sign', m.mentorId, S.ndaVersion);
      });
      return reply(res, 200, { ok: true, ndaVersion: S.ndaVersion }, p);
    }
    // 배정 · 원장 · 수락 · 자료 · 제출은 활성 멘토이면서 현재 판 서약을 한 사람만
    if (m.active !== true) throw fault(403, 'NOT_ACTIVE');
    if (m.ndaVersion !== S.ndaVersion) throw fault(403, 'NDA_REQUIRED');
    if (rest === 'assignments' && method === 'GET') {
      const r = await gateway('mentor-assignments', { mentorUserId: m.synkUserId });
      stillActive(m); // GG3: 기다리는 사이 비활성화 · 계정 변경 · 서약 판 변경이면 목록을 내지 않는다
      const rows = Array.isArray(r.assignments) ? r.assignments.filter(a => UUID.test(a?.requestId || '')).slice(0, 50).map(a => ({ requestId: a.requestId, state: String(a.state || ''),
        assignedAt: a.assignedAt || null, acceptBy: a.acceptBy || null, dueAt: a.dueAt || null })) : [];
      return reply(res, 200, { assignments: rows }, p);
    }
    if (rest === 'ledger' && method === 'GET') return reply(res, 200, { rows: store.all(K.ledger).filter(r => r.mentorId === m.mentorId).map(r => ({ settlementRef: r.settlementRef, status: r.status,
      mentorPayoutKrw: r.mentorPayoutKrw, submittedAt: r.submittedAt, acceptedAt: r.acceptedAt, paidAt: r.paidAt, batchId: r.batchId })) }, p);
    if (rest === 'accept' && method === 'POST') {
      const requestId = requestIdOf(await readJson(req, 1024));
      stillActive(m); // GG3: 본문을 읽는 사이 바뀌었으면 게이트웨이를 부르지 않는다
      const r = await gateway('mentor-accept', { requestId, mentorUserId: m.synkUserId });
      // CE5: Supabase 응답을 그대로 흘리지 않고 상태 한 칸만 낸다
      return reply(res, 200, { ok: true, state: String(r.state || 'assigned') }, p);
    }
    if (rest === 'packet' && method === 'POST') {
      const input = await readJson(req, 1024);
      if (!exactKeys(input, ['requestId'])) throw fault(400, 'VALUE');
      const requestId = requestIdOf(input);
      // 자료는 get-mentor-packet 한 길로만. Edge Function이 배정(is_current) · 수락 · 30일 파기를 요청마다 검사한다
      const r = await gateway('get-mentor-packet', { requestId, mentorUserId: m.synkUserId });
      noteView(m.mentorId);
      // GE2 · GF1: 게이트웨이를 기다리는 사이 비활성화 · 계정 변경 · 서약 판 변경이 있었으면 받은 자료를 내지 않는다(열람 기록은 위에서 남긴다)
      const fresh = mentorById(m.mentorId);
      if (!(fresh?.active === true && fresh.synkUserId === m.synkUserId && fresh.ndaVersion === S.ndaVersion)) throw fault(403, 'NOT_ACTIVE');
      const unmasked = Array.isArray(r.unmasked_fields) ? r.unmasked_fields.filter(f => typeof f?.field === 'string' && typeof f?.value === 'string').map(f => ({ field: f.field, value: f.value })) : [];
      return reply(res, 200, { title: String(r.title || ''), question: String(r.question || ''), unmasked_fields: unmasked, packet: String(r.packet || ''),
        watermark: { alias: fresh.alias, viewedAt: iso(now()) } }, p);
    }
    if (rest === 'submit' && method === 'POST') {
      const input = await readJson(req, 16 * 1024);
      if (!exactKeys(input, ['requestId', 'feedback'])) throw fault(400, 'VALUE');
      const requestId = requestIdOf(input), problem = checkMentorFeedback(input.feedback);
      if (problem) throw fault(422, problem);
      const f = input.feedback;
      stillActive(m); // GG3
      const r = await gateway('mentor-submit', { requestId, mentorUserId: m.synkUserId, strengths: f.strengths.map(s => s.trim()), improvements: f.improvements.map(i => ({ section: i.section.trim(), direction: i.direction.trim() })),
        judgeView: { score: f.judgeView.score, reason: f.judgeView.reason.trim() }, summary: f.summary.trim() });
      audit(m.mentorId, 'submit', m.mentorId);
      return reply(res, 200, { ok: r.ok !== false }, p);
    }
    throw fault(404, 'NOT_FOUND');
  }

  async function staticFile(res, name, type) {
    const file = files[name] || join(HERE, 'public', name);
    let data;
    try { data = await readFile(file); } catch { throw fault(404, 'NOT_FOUND'); }
    const h = { ...headers(type), 'Cache-Control': 'no-store, private' };
    res.writeHead(200, h); res.end(data);
  }

  async function handle(req, res, url) {
    const path = url.pathname, method = req.method;
    const isPage = [SOLIO_MENTOR_PATHS.page, SOLIO_MENTOR_PATHS.script, SOLIO_MENTOR_PATHS.style].includes(path);
    if (!isPage && !path.startsWith(SOLIO_MENTOR_PATHS.admin) && !path.startsWith(SOLIO_MENTOR_PATHS.portal)) return false;
    try {
      if (stopping()) throw fault(503, 'TEMPORARY_UNAVAILABLE');
      if (isPage) {
        if (!['GET', 'HEAD'].includes(method)) throw fault(405, 'METHOD_NOT_ALLOWED');
        if (path === SOLIO_MENTOR_PATHS.page) await staticFile(res, 'mentor-review.html', 'text/html; charset=utf-8');
        else if (path === SOLIO_MENTOR_PATHS.script) await staticFile(res, 'mentor-review.js', 'text/javascript; charset=utf-8');
        else await staticFile(res, 'mentor-review.css', 'text/css; charset=utf-8');
        return true;
      }
      if (!['GET', 'POST'].includes(method)) throw fault(405, 'METHOD_NOT_ALLOWED');
      if (path.startsWith(SOLIO_MENTOR_PATHS.admin)) await admin(req, res, url, method);
      else await portal(req, res, url, method);
      return true;
    } catch (error) {
      const safe = error instanceof MentorFault ? error : Number.isInteger(error?.status) && error.status >= 400 && error.status < 500 ? fault(error.status, error.code || 'REFUSED') : fault(500, 'INTERNAL');
      // CE6: 예상치 못한 500은 오류 이름과 코드만 남긴다(메시지 · 스택에는 의뢰 내용이나 계좌가 섞일 수 있어 남기지 않는다)
      if (!(error instanceof MentorFault) && safe.status === 500) {
        const name = typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(error.name) ? error.name : 'Error';
        const code = typeof error?.code === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(error.code) ? error.code : '-';
        try { log(`solio-mentor-ops 예상치 못한 오류 name=${name} code=${code}`); } catch { /* 기록 실패는 응답을 막지 않는다 */ }
      }
      const extra = error instanceof MentorFault && error.extra && typeof error.extra === 'object' ? error.extra : {};
      if (!res.headersSent && !res.writableEnded) reply(res, safe.status, { ...extra, ok: false, code: safe.code }, { privateCache: true });
      return true;
    }
  }
  return Object.assign(handle, { registerMentor, updateMentor, publicMentor, adminMentor, applyRating, recordLedgerEvent, promoteAcceptedLedger, resolveDispute,
    createMonthlyBatch, markBatchPaid, payoutSheet, releasePayoutClaim, listAdjustments, resolveAdjustment, mentorBySynk, kinds: K });
}
