import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
import { Readable } from 'node:stream';
import vm from 'node:vm';
import { Store } from './store.mjs';
import { createSolioMentorOps, checkMentorFeedback, createMentorGateway, SOLIO_MENTOR_SETTINGS } from './solio-mentor-ops.mjs';

// 솔리오 「사람 멘토 피드백」 1단계 회사 서버 몫: 멘토 실명 · 계좌 암호화와 공개 조회, 정산 원장(settlement_ref만, request_id · 손님 ID 없음),
// 7일 이의 기간 뒤 accepted, 월 정산 묶음(말일 마감 · 익월 10일), 수동 지급, Outbox 서명, 연속 저평점 자동 정지, 운영자 · 멘토 HTTP 경계
const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://workspace.example.test';
const ADMIN = { id: 'admin-1', active: true, role: 'admin' }, STAFF = { id: 'staff-1', active: true, role: 'member' };
const MENTOR_SYNK = '33333333-3333-4333-8333-333333333333', OTHER_SYNK = '44444444-4444-4444-8444-444444444444';
const REQ = '55555555-5555-4555-8555-555555555555';
const SECRET = 'o'.repeat(40);
const FEEDBACK = { strengths: ['문제 정의가 분명합니다', '숫자 근거가 있습니다', '팀 경험이 맞습니다'],
  improvements: [{ section: '시장성', direction: '경쟁사 비교표를 넣으세요' }, { section: '재무 계획', direction: '월별 손익을 나누세요' }, { section: '팀 구성', direction: '채용 계획을 적으세요' }],
  judgeView: { score: 72, reason: '시장 근거가 약해 중간 점수입니다' }, summary: '재무를 보강하면 좋아집니다' };

function setup({ gatewayImpl, log } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'synk-mentor-ops-'));
  const store = new Store(directory);
  const clock = { t: Date.parse('2026-12-05T03:00:00Z') };
  const calls = [];
  let staffUser = ADMIN, mentorSynk = MENTOR_SYNK;
  const gateway = gatewayImpl || (async (fn, payload) => {
    calls.push([fn, payload]);
    if (fn === 'get-mentor-packet') return { title: '예비창업 [회사 1] (재무)', question: '재무가 괜찮나요?', unmasked_fields: [{ field: '회사 1', value: '(주)A' }], packet: '익명화 요약 본문' };
    if (fn === 'mentor-admin-queue') return { requests: [{ requestId: REQ, state: 'open', createdAt: '2026-12-05T02:00:00Z', matchDeadlineAt: '2026-12-06T02:00:00Z', reassignCount: 0, allowReassign: true, title: '숨겨야 할 제목' }] };
    if (fn === 'assign') return { ok: true, requestId: payload.requestId, state: 'assigned', reassignCount: 0 };
    if (fn === 'profile_upsert') return { ok: true };
    if (fn === 'mentor-assignments') return { assignments: [{ requestId: REQ, state: 'accepted', dueAt: '2026-12-08T03:00:00Z' }] };
    return { ok: true };
  });
  const ops = createSolioMentorOps({ store, now: () => clock.t, gateway, outboxSecret: () => SECRET, origin: ORIGIN,
    staff: () => (staffUser ? { user: staffUser, body: { csrfToken: 'staff-csrf' } } : null),
    mentorIdentity: async () => (mentorSynk ? { user: { synkUserId: mentorSynk }, csrfToken: 'cust-csrf' } : null),
    requireMentorCsrf: (req, auth) => { if (req.headers['x-csrf-token'] !== auth.csrfToken) throw Object.assign(new Error('CSRF'), { status: 403, code: 'CSRF' }); },
    headers: type => ({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }), ...(log ? { log } : {}) });
  return { store, ops, clock, calls, directory, setStaff: u => { staffUser = u; }, setMentor: s => { mentorSynk = s; }, done() { store.close(); rmSync(directory, { recursive: true, force: true }); } };
}
async function call(ops, method, path, { body, headers = {}, raw, chunks } = {}) {
  const payload = raw ?? (body === undefined ? '' : JSON.stringify(body));
  const req = Readable.from(chunks || (payload ? [Buffer.from(payload)] : []));
  req.method = method;
  req.headers = { host: 'workspace.example.test', ...(payload ? { 'content-type': 'application/json' } : {}), ...headers };
  let status = 0, head = {}, out = '';
  const res = { headersSent: false, writableEnded: false, writeHead(s, h) { status = s; head = h; this.headersSent = true; }, end(b) { out = b == null ? '' : Buffer.isBuffer(b) ? b.toString('utf8') : String(b); this.writableEnded = true; } };
  const handled = await ops(req, res, new URL(path, ORIGIN));
  let json = null;
  try { json = JSON.parse(out); } catch { json = null; }
  return { handled, status, head, json, text: out, req };
}
const adminPost = (ops, path, body) => call(ops, 'POST', path, { body, headers: { origin: ORIGIN, 'x-csrf-token': 'staff-csrf' } });
const mentorPost = (ops, path, body) => call(ops, 'POST', path, { body, headers: { origin: ORIGIN, 'x-csrf-token': 'cust-csrf' } });
function readyMentor(t, synk = MENTOR_SYNK, alias = '새벽멘토') {
  const m = t.ops.registerMentor('admin-1', { alias, field: 'general', careerSummary: '창업 지원사업 심사 5년', realName: '김실명', bank: '국민은행', accountNumber: '123456-01-234567', synkUserId: synk });
  t.ops.updateMentor('admin-1', m.mentorId, { action: 'trial', passed: true });
  const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
  t.store.put(t.ops.kinds.mentor, m.mentorId, { ...row, ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion, ndaSignedAt: new Date(t.clock.t).toISOString() });
  return t.ops.updateMentor('admin-1', m.mentorId, { action: 'activate' });
}
const ev = (eventId, type, at, extra) => ({ eventId, type, at: new Date(at).toISOString(), ...extra });

test('설정 한 곳: 건당 49,000원 = 멘토 몫 34,300원(70%) + 플랫폼 14,700원(30%), 이의 7일, 정산일 10일', () => {
  const S = SOLIO_MENTOR_SETTINGS;
  assert.equal(S.amountKrw, 49000); assert.equal(S.mentorPayoutKrw, 34300); assert.equal(S.platformFeeKrw, 14700);
  assert.equal(S.mentorPayoutKrw + S.platformFeeKrw, S.amountKrw);
  assert.equal(S.mentorPayoutKrw / S.amountKrw, 0.7);
  assert.equal(S.disputeDays, 7); assert.equal(S.settlementDay, 10);
});

test('mentor_private: 실명 · 은행 · 계좌는 암호화해 두고, 손님 공개 조회에는 별칭 · 분야 · 경력 요약 · 평점만 낸다', () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    const rawRow = JSON.stringify(row);
    for (const secret of ['김실명', '국민은행', '123456-01-234567']) assert.ok(!rawRow.includes(secret), secret + ' 이(가) 평문으로 남지 않는다');
    assert.deepEqual(t.store.decrypt(row.sealed), { realName: '김실명', bank: '국민은행', accountNumber: '123456-01-234567' });
    assert.deepEqual(Object.keys(t.ops.publicMentor(row)).sort(), ['alias', 'careerSummary', 'field', 'mentorId', 'rating', 'ratingCount']);
    assert.equal(m.account, '****4567', '운영자 목록도 계좌는 가린다');
    assert.throws(() => t.ops.registerMentor('admin-1', { alias: '새벽멘토', field: 'general', careerSummary: 'x', realName: 'y', bank: 'z', accountNumber: '1234567' }), /ALIAS_TAKEN/);
    assert.throws(() => t.ops.registerMentor('admin-1', { alias: 'b', field: 'law', careerSummary: 'x', realName: 'y', bank: 'z', accountNumber: '1234567' }), /VALUE/, '분야는 general · tech · social');
    const fresh = t.ops.registerMentor('admin-1', { alias: '저녁멘토', field: 'tech', careerSummary: '기술 심사', realName: '이실명', bank: '신한', accountNumber: '110-123-456789' });
    assert.throws(() => t.ops.updateMentor('admin-1', fresh.mentorId, { action: 'activate' }), /NOT_READY/, '시범 평가 · 서약 전에는 켜지 않는다');
  } finally { t.done(); }
});

test('mentor_ledger: settlement_ref만 열쇠로 두고 request_id · 손님 SYNK ID는 받지도 저장하지도 않는다. assigned → submitted → 7일 뒤 accepted', () => {
  const t = setup();
  try {
    const m = readyMentor(t), ref = 'sr_' + 'b'.repeat(20), t0 = t.clock.t;
    assert.equal(t.ops.recordLedgerEvent(ev('e1', 'assigned', t0, { settlementRef: ref, mentorId: m.mentorId })).ok, true);
    assert.throws(() => t.ops.recordLedgerEvent(ev('e2', 'submitted', t0, { settlementRef: ref, requestId: REQ })), /VALUE/, 'request_id가 섞이면 통째로 거절');
    assert.throws(() => t.ops.recordLedgerEvent(ev('e2', 'submitted', t0, { settlementRef: ref, requesterId: OTHER_SYNK })), /VALUE/);
    assert.equal(t.ops.recordLedgerEvent(ev('e2', 'submitted', t0 + 1000, { settlementRef: ref })).ok, true);
    assert.equal(t.ops.recordLedgerEvent(ev('e2', 'submitted', t0 + 1000, { settlementRef: ref })).duplicate, true, '같은 이벤트는 한 번만');
    const row = t.store.get(t.ops.kinds.ledger, ref);
    assert.deepEqual({ amountKrw: row.amountKrw, platformFeeKrw: row.platformFeeKrw, mentorPayoutKrw: row.mentorPayoutKrw, status: row.status }, { amountKrw: 49000, platformFeeKrw: 14700, mentorPayoutKrw: 34300, status: 'submitted' });
    const all = JSON.stringify(t.store.all(t.ops.kinds.ledger)) + JSON.stringify(t.store.all(t.ops.kinds.event)) + JSON.stringify(t.store.all(t.ops.kinds.audit));
    assert.ok(!all.includes(REQ) && !/requestId|requesterId|request_id/.test(all), '원장 · 이벤트 · 감사 어디에도 의뢰 · 손님 연결이 없다');
    assert.equal(t.ops.promoteAcceptedLedger(t0 + 7 * 86400000).accepted, 0, '7일이 차기 전에는 그대로');
    assert.equal(t.ops.promoteAcceptedLedger(t0 + 1000 + 7 * 86400000).accepted, 1);
    assert.equal(t.store.get(t.ops.kinds.ledger, ref).status, 'accepted');
    assert.throws(() => t.ops.recordLedgerEvent(ev('e3', 'assigned', t0, { settlementRef: ref, mentorId: readyMentor(t, OTHER_SYNK, '다른멘토').mentorId })), /REF_TAKEN/);
  } finally { t.done(); }
});

test('이의: 제출 7일 이내(마감 시각 포함)의 disputed만 받아 지급을 멈추고, 운영자가 accepted 또는 환불 대기로 푼다. 7일이 지나면 받지 않는다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    for (const [i, ref] of ['sr_c1xxxxxxxx', 'sr_c2xxxxxxxx', 'sr_c3xxxxxxxx', 'sr_c4xxxxxxxx'].entries()) {
      t.ops.recordLedgerEvent(ev('a' + i, 'assigned', t0, { settlementRef: ref, mentorId: m.mentorId }));
      t.ops.recordLedgerEvent(ev('s' + i, 'submitted', t0, { settlementRef: ref }));
    }
    t.ops.recordLedgerEvent(ev('d1', 'disputed', t0 + 86400000, { settlementRef: 'sr_c1xxxxxxxx' }));
    t.ops.recordLedgerEvent(ev('d2', 'disputed', t0 + 86400000, { settlementRef: 'sr_c2xxxxxxxx' }));
    // GH2: 설계 2.4.2 「submitted_at + 7일 이내」 — 정확히 7일은 받고, 1ms 넘으면 닫힌다
    assert.equal(t.ops.recordLedgerEvent(ev('d4', 'disputed', t0 + 7 * 86400000, { settlementRef: 'sr_c4xxxxxxxx' })).result.status, 'disputed', '정확히 7일째 이의는 받는다');
    assert.throws(() => t.ops.recordLedgerEvent(ev('d3', 'disputed', t0 + 7 * 86400000 + 1, { settlementRef: 'sr_c3xxxxxxxx' })), /DISPUTE_CLOSED/, '7일 + 1ms는 닫힘');
    t.ops.promoteAcceptedLedger(t0 + 8 * 86400000);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_c1xxxxxxxx').status, 'disputed', '이의 건은 자동 accepted가 되지 않는다');
    assert.equal(t.ops.resolveDispute('admin-1', 'sr_c1xxxxxxxx', 'accept').status, 'accepted');
    const pending = t.ops.resolveDispute('admin-1', 'sr_c2xxxxxxxx', 'refund');
    assert.equal(pending.status, 'refund_pending', '운영자 환불 결정은 환불 요청 대기일 뿐 환불 완료가 아니다');
    assert.equal(t.ops.recordLedgerEvent(ev('rf2', 'refunded', t0 + 9 * 86400000, { settlementRef: 'sr_c2xxxxxxxx' })).result.status, 'refunded', 'Outbox refunded가 마감한다');
    assert.throws(() => t.ops.resolveDispute('admin-1', 'sr_c3xxxxxxxx', 'accept'), /NOT_DISPUTED/);
  } finally { t.done(); }
});

test('월 정산 묶음: 말일(한국 시각) 마감 · 익월 10일부터 만들고, 같은 달은 하나뿐이며, 수동 지급 완료로 paid가 된다', () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    const at = s => Date.parse(s);
    const line = (ref, acceptedKst) => {
      t.ops.recordLedgerEvent(ev('a-' + ref, 'assigned', at('2026-11-01T00:00:00Z'), { settlementRef: ref, mentorId: m.mentorId }));
      t.ops.recordLedgerEvent(ev('s-' + ref, 'submitted', at('2026-11-02T00:00:00Z'), { settlementRef: ref }));
      const row = t.store.get(t.ops.kinds.ledger, ref);
      t.store.put(t.ops.kinds.ledger, ref, { ...row, status: 'accepted', acceptedAt: new Date(at(acceptedKst)).toISOString() });
    };
    line('sr_nov_early1', '2026-11-20T10:00:00+09:00');
    line('sr_nov_last01', '2026-11-30T23:59:00+09:00');
    line('sr_dec_first1', '2026-12-01T00:00:00+09:00');
    assert.throws(() => t.ops.createMonthlyBatch('admin-1', '2026-11', at('2026-12-09T23:59:00+09:00')), /TOO_EARLY/, '익월 10일 전에는 만들지 않는다');
    const b = t.ops.createMonthlyBatch('admin-1', '2026-11', at('2026-12-10T00:00:00+09:00'));
    assert.deepEqual(b.refs.sort(), ['sr_nov_early1', 'sr_nov_last01'], '11월 30일 23:59(한국 시각)까지만, 12월 1일 0시는 다음 달');
    assert.equal(b.totalPayoutKrw, 2 * 34300); assert.equal(b.totalFeeKrw, 2 * 14700); assert.equal(b.totalAmountKrw, 2 * 49000);
    assert.deepEqual(b.perMentor, [{ mentorId: m.mentorId, count: 2, payoutKrw: 68600 }]);
    // GH6: 같은 달 재호출은 같은 묶음 그대로(번호 · 만든 시각 · 줄 목록), 묶음 수도 늘지 않는다. 그 사이 새로 accepted된 11월 줄이 있어도 끼지 않는다
    const batchCount = t.store.all(t.ops.kinds.batch).length;
    line('sr_nov_late01', '2026-11-25T10:00:00+09:00');
    const again = t.ops.createMonthlyBatch('admin-1', '2026-11', at('2026-12-11T00:00:00+09:00'));
    assert.equal(again.batchId, b.batchId); assert.equal(again.createdAt, b.createdAt, '같은 달 묶음은 하나뿐');
    assert.deepEqual([...again.refs].sort(), [...b.refs].sort());
    assert.equal(t.store.all(t.ops.kinds.batch).length, batchCount, '묶음 수 그대로');
    assert.equal(batchCount, 1);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_nov_late01').batchId, null);
    const sheet = t.ops.payoutSheet('admin-1', b.batchId);
    assert.deepEqual(sheet.rows[0], { mentorId: m.mentorId, alias: '새벽멘토', realName: '김실명', bank: '국민은행', accountNumber: '123456-01-234567', count: 2, payoutKrw: 68600 });
    const paid = t.ops.markBatchPaid('admin-1', b.batchId, at('2026-12-10T12:00:00+09:00'), { expectedSheetHash: sheet.sheetHash });
    assert.equal(paid.status, 'paid');
    // GF3: 묶음에 든 모든 원장 줄이 paid이고 지급 시각이 같다
    assert.ok(b.refs.length === 2 && b.refs.every(ref => t.store.get(t.ops.kinds.ledger, ref).status === 'paid' && t.store.get(t.ops.kinds.ledger, ref).paidAt === paid.paidAt), '묶음 안 모든 줄 paid');
    // GE5: 이미 지급한 묶음은 다시 지급 처리하지 않는다
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId, at('2026-12-11T12:00:00+09:00')), e => e.status === 409 && e.code === 'ALREADY_PAID');
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).paidAt, paid.paidAt, '첫 지급 시각 그대로');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_dec_first1').status, 'accepted', '다음 달 줄은 그대로');
    assert.throws(() => t.ops.createMonthlyBatch('admin-1', '2026-13', at('2027-02-10T00:00:00+09:00')), /VALUE/);
  } finally { t.done(); }
});

test('평점: 3점 이하가 연속 세 번이면 자동 배정을 멈추고 운영자 검토 표시를 단다. 4점 이상이 끼면 다시 센다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    let n = 0;
    const rate = stars => t.ops.recordLedgerEvent(ev('r' + (n++), 'rated', t0, { mentorId: m.mentorId, stars }));
    rate(3); rate(2); rate(4); rate(1); rate(3);
    let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.lowRatingStreak, 2); assert.equal(row.assignmentPaused, false);
    rate(2);
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.lowRatingStreak, 3); assert.equal(row.assignmentPaused, true); assert.equal(row.reviewFlag, 'LOW_RATING_STREAK');
    assert.equal(t.ops.adminMentor(row).assignable, false);
    assert.equal(t.ops.publicMentor(row).rating, 2.5);
    assert.throws(() => rate(6), /VALUE/);
    const back = t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    assert.equal(back.assignmentPaused, false); assert.equal(back.lowRatingStreak, 0); assert.equal(back.reviewFlag, null);
  } finally { t.done(); }
});

test('Outbox HTTP: HMAC 서명(시각.본문)과 5분 안의 시각만 받는다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    t.setStaff(null); // CF3: Outbox는 회사 직원 세션 없이 서명만으로 들어온다
    const raw = JSON.stringify(ev('o1', 'assigned', t.clock.t, { settlementRef: 'sr_outbox_001', mentorId: m.mentorId }));
    const sign = (time, body) => createHmac('sha256', SECRET).update(String(time) + '.').update(body).digest('hex');
    let r = await call(t.ops, 'POST', '/api/admin/solio-mentor/outbox', { raw, headers: { 'content-type': 'application/json', 'x-synk-outbox-time': String(t.clock.t), 'x-synk-outbox-signature': 'f'.repeat(64) } });
    assert.equal(r.status, 401);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_outbox_001'), null, '틀린 서명 직후 원장에 아무것도 없다');
    assert.equal(t.store.get(t.ops.kinds.event, 'o1'), null);
    r = await call(t.ops, 'POST', '/api/admin/solio-mentor/outbox', { raw, headers: { 'x-synk-outbox-time': String(t.clock.t - 6 * 60000), 'x-synk-outbox-signature': sign(t.clock.t - 6 * 60000, raw) } });
    assert.equal(r.status, 401, '오래된 서명은 거절');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_outbox_001'), null, '오래된 요청 직후에도 원장에 아무것도 없다');
    assert.equal(t.store.get(t.ops.kinds.event, 'o1'), null);
    r = await call(t.ops, 'POST', '/api/admin/solio-mentor/outbox', { raw, headers: { 'x-synk-outbox-time': String(t.clock.t), 'x-synk-outbox-signature': sign(t.clock.t, raw) } });
    assert.equal(r.status, 200); assert.equal(r.json.ok, true);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_outbox_001').status, 'assigned');
  } finally { t.done(); }
});

test('운영자 HTTP: 관리자 세션 · 같은 출처 · CSRF만 받고, 수동 배정은 request_id를 Supabase에 건네기만 하고 남기지 않는다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    t.setStaff(STAFF);
    assert.equal((await call(t.ops, 'GET', '/api/admin/solio-mentor/mentors')).status, 403, '관리자만');
    t.setStaff(ADMIN);
    assert.equal((await call(t.ops, 'POST', '/api/admin/solio-mentor/promote', { body: {}, headers: { origin: ORIGIN } })).status, 403, 'CSRF 없으면 거절');
    // GH3: CSRF 토큰이 맞아도 다른 출처면 거절(출처 검사만 따로 증명)
    const evil = await call(t.ops, 'POST', '/api/admin/solio-mentor/promote', { body: {}, headers: { origin: 'https://evil.example', 'x-csrf-token': 'staff-csrf' } });
    assert.equal(evil.status, 403); assert.equal(evil.json.code, 'CSRF');
    assert.equal((await call(t.ops, 'POST', '/api/admin/solio-mentor/promote', { body: {}, headers: { 'x-csrf-token': 'staff-csrf' } })).status, 403, '출처 없음도 거절');
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/promote', {})).status, 200, '같은 출처 + 토큰이면 통과');
    const list = await call(t.ops, 'GET', '/api/admin/solio-mentor/mentors');
    assert.equal(list.status, 200); assert.equal(list.json.mentors[0].account, '****4567');
    const q = await call(t.ops, 'GET', '/api/admin/solio-mentor/queue');
    assert.equal(q.head['Cache-Control'], 'no-store, private');
    assert.ok(!('title' in q.json.requests[0]), '운영자는 상태만 본다(제목 없음)');
    assert.deepEqual(q.json.mentors.map(x => x.alias), ['새벽멘토']);
    const a = await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId });
    assert.equal(a.status, 200);
    assert.deepEqual(a.json, { ok: true, state: 'assigned', reassignCount: 0, mentor: t.ops.publicMentor(m) });
    // SYNK-talk createMentorOpsHandler 규약: 프로필을 먼저 맞추고 { action:'assign', requestId, mentorId }만 보낸다
    assert.deepEqual(t.calls.filter(c => ['profile_upsert', 'assign'].includes(c[0])), [
      ['profile_upsert', { mentorId: m.mentorId, userId: MENTOR_SYNK, alias: '새벽멘토', fields: ['general'], careerSummary: '창업 지원사업 심사 5년', active: true }],
      ['assign', { requestId: REQ, mentorId: m.mentorId }]]);
    assert.ok(!JSON.stringify(t.calls).includes('김실명') && !JSON.stringify(t.calls).includes('123456-01-234567'), '실명 · 계좌는 Supabase로 보내지 않는다');
    assert.equal((await call(t.ops, 'GET', '/api/admin/solio-mentor/ledger?status=assigned')).json.rows.length, 0, '정산 열쇠는 Outbox assigned로만 들어온다');
    t.ops.recordLedgerEvent({ eventId: 'ob-assign-1', type: 'assigned', at: new Date(t.clock.t).toISOString(), settlementRef: 'sr_' + 'a'.repeat(20), mentorId: m.mentorId });
    const ledger = await call(t.ops, 'GET', '/api/admin/solio-mentor/ledger?status=assigned');
    assert.equal(ledger.json.rows.length, 1); assert.equal(ledger.json.rows[0].settlementRef, 'sr_' + 'a'.repeat(20));
    const sync = await adminPost(t.ops, `/api/admin/solio-mentor/mentors/${m.mentorId}/sync`, {});
    assert.deepEqual(sync.json, { ok: true, active: true });
    assert.equal(t.calls.filter(c => c[0] === 'profile_upsert').length, 2);
    assert.ok(!JSON.stringify(t.store.all(t.ops.kinds.ledger)).includes(REQ) && !JSON.stringify(t.store.all(t.ops.kinds.audit)).includes(REQ), '배정 뒤에도 회사 서버에 request_id가 없다');
    const bad = await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: 'not-uuid', mentorId: m.mentorId });
    assert.equal(bad.status, 400);
    const reg = await adminPost(t.ops, '/api/admin/solio-mentor/mentors', { alias: '낮멘토', field: 'social', careerSummary: '소셜벤처 심사', realName: '박실명', bank: '우리', accountNumber: '1002-123-456789' });
    assert.equal(reg.status, 201); assert.equal(reg.json.active, false);
    assert.equal((await call(t.ops, 'GET', '/api/admin/solio-mentor/nope')).status, 404);
  } finally { t.done(); }
});

test('멘토 웹 API: 등록 · 활성 멘토만, 서약 뒤에만 자료를 get-mentor-packet 한 길로 받고 no-store, private와 워터마크 정보를 단다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    t.setStaff(null); // CF3: 멘토 길은 회사 직원 세션에 기대지 않는다
    t.setMentor(null);
    assert.equal((await call(t.ops, 'GET', '/api/mentor-portal/me')).status, 401);
    t.setMentor(OTHER_SYNK);
    // GF2: 등록되지 않은 다른 SYNK 계정에게는 거절 코드 말고 아무것도 새지 않는다
    t.ops.recordLedgerEvent(ev('gf2-a', 'assigned', t.clock.t, { settlementRef: 'sr_gf2leak01', mentorId: m.mentorId }));
    for (const [method, path, body] of [['GET', '/api/mentor-portal/me'], ['GET', '/api/mentor-portal/ledger'], ['GET', '/api/mentor-portal/assignments'],
      ['POST', '/api/mentor-portal/packet', { requestId: REQ }], ['POST', '/api/mentor-portal/nda', { version: SOLIO_MENTOR_SETTINGS.ndaVersion, agree: true }]]) {
      const r = method === 'GET' ? await call(t.ops, method, path) : await mentorPost(t.ops, path, body);
      assert.equal(r.status, 403, path); assert.deepEqual(r.json, { ok: false, code: 'NOT_MENTOR' }, path);
      for (const leak of [m.mentorId, '새벽멘토', 'sr_gf2leak01', '김실명', '4567']) assert.ok(!r.text.includes(leak), `${path}에 ${leak}가 새지 않는다`);
    }
    assert.ok(!JSON.stringify(t.calls).includes(OTHER_SYNK), '다른 계정으로는 Supabase를 부르지 않는다');
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).synkUserId, MENTOR_SYNK, '다른 계정의 서약 시도가 멘토 행을 바꾸지 않는다');
    t.setMentor(MENTOR_SYNK);
    const me = await call(t.ops, 'GET', '/api/mentor-portal/me');
    assert.equal(me.head['Cache-Control'], 'no-store, private');
    assert.deepEqual(Object.keys(me.json).sort(), ['active', 'alias', 'careerSummary', 'field', 'mentorId', 'ndaCurrent', 'ndaVersion', 'paused', 'rating', 'ratingCount'], '실명 · 계좌는 멘토 화면에도 내지 않는다');
    // 서약이 옛 판이면 자료를 열지 않는다
    t.store.put(t.ops.kinds.mentor, m.mentorId, { ...t.store.get(t.ops.kinds.mentor, m.mentorId), ndaVersion: 'old' });
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).json.code, 'NDA_REQUIRED');
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/nda', { version: SOLIO_MENTOR_SETTINGS.ndaVersion, agree: true })).status, 200);
    assert.equal((await call(t.ops, 'POST', '/api/mentor-portal/packet', { body: { requestId: REQ }, headers: { origin: ORIGIN, 'x-csrf-token': 'wrong' } })).status, 403, 'CSRF');
    const p = await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ });
    assert.equal(p.status, 200);
    assert.equal(p.head['Cache-Control'], 'no-store, private');
    assert.deepEqual(Object.keys(p.json).sort(), ['packet', 'question', 'title', 'unmasked_fields', 'watermark']);
    assert.equal(p.json.watermark.alias, '새벽멘토');
    assert.deepEqual(t.calls.filter(c => c[0] === 'get-mentor-packet').map(c => c[1]), [{ requestId: REQ, mentorUserId: MENTOR_SYNK }], '멘토 자기 SYNK ID로만 묻는다');
    const as = await call(t.ops, 'GET', '/api/mentor-portal/assignments');
    assert.equal(as.json.assignments[0].requestId, REQ);
  } finally { t.done(); }
});

test('멘토 제출: 4칸 양식(강점 3 · 보완점 3 · 심사위원 시선 · 한 줄 총평)을 엄격히 검증한 뒤에만 mentor-submit을 부른다', async () => {
  const t = setup();
  try {
    readyMentor(t);
    assert.equal(checkMentorFeedback(FEEDBACK), null);
    const bad = [
      [{ ...FEEDBACK, strengths: FEEDBACK.strengths.slice(0, 2) }, 'STRENGTHS'],
      [{ ...FEEDBACK, improvements: [...FEEDBACK.improvements.slice(0, 2), { section: '', direction: 'x' }] }, 'IMPROVEMENTS'],
      [{ ...FEEDBACK, improvements: [...FEEDBACK.improvements.slice(0, 2), { section: 'a', direction: 'b', extra: 1 }] }, 'IMPROVEMENTS'],
      [{ ...FEEDBACK, judgeView: { score: 101, reason: 'x' } }, 'JUDGE_VIEW'],
      [{ ...FEEDBACK, judgeView: { score: 7.5, reason: 'x' } }, 'JUDGE_VIEW'],
      [{ ...FEEDBACK, summary: '두 줄\n총평' }, 'SUMMARY'],
      [{ ...FEEDBACK, summary: 'x'.repeat(121) }, 'SUMMARY'],
      [{ ...FEEDBACK, note: '양식 밖 긴 글' }, 'VALUE'],
    ];
    for (const [f, code] of bad) {
      assert.equal(checkMentorFeedback(f), code);
      const r = await mentorPost(t.ops, '/api/mentor-portal/submit', { requestId: REQ, feedback: f });
      assert.equal(r.status, 422, code); assert.equal(r.json.code, code);
    }
    assert.equal(t.calls.filter(c => c[0] === 'mentor-submit').length, 0, '틀린 양식은 서버로 가지 않는다');
    const ok = await mentorPost(t.ops, '/api/mentor-portal/submit', { requestId: REQ, feedback: FEEDBACK });
    assert.equal(ok.status, 200);
    // SYNK-talk 와이어: feedback 꾸러미 없이 최상위 꼴로 보낸다
    assert.deepEqual(t.calls.find(c => c[0] === 'mentor-submit')[1], { requestId: REQ, mentorUserId: MENTOR_SYNK, ...FEEDBACK });
  } finally { t.done(); }
});

test('관문: 환경이 없으면 NOT_CONFIGURED(503), 있으면 비밀 머리말로 정해진 함수만 부른다', async () => {
  const gw = createMentorGateway({ env: {} });
  await assert.rejects(() => gw('get-mentor-packet', {}), e => e.status === 503 && e.code === 'NOT_CONFIGURED');
  const seen = [];
  const gw2 = createMentorGateway({ env: { SOLIO_MENTOR_FUNCTIONS_URL: 'https://fn.example.test/functions/v1', SOLIO_MENTOR_GATEWAY_SECRET: 'g'.repeat(40) },
    fetchImpl: async (url, init) => { seen.push([url, init.headers['X-SYNK-Mentor-Gateway'], JSON.parse(init.body)]); return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, packet: 'p' }) }; } });
  assert.equal((await gw2('get-mentor-packet', { requestId: REQ })).packet, 'p');
  assert.deepEqual(seen[0], ['https://fn.example.test/functions/v1/get-mentor-packet', 'g'.repeat(40), { requestId: REQ }]);
  await assert.rejects(() => gw2('drop-table', {}), e => e.code === 'VALUE');
  await assert.rejects(() => gw2('assign', { requestId: REQ, mentorId: 'm1' }), e => e.status === 503 && e.code === 'NOT_CONFIGURED', '운영 열쇠가 없으면 운영 몫은 닫힌다');
  const opsSeen = [];
  const gwOps = createMentorGateway({ env: { SOLIO_MENTOR_OPS_URL: 'https://fn.example.test/functions/v1/mentor-ops', SOLIO_MENTOR_OPS_KEY: 'k'.repeat(40) },
    fetchImpl: async (url, init) => { opsSeen.push([url, init.headers, JSON.parse(init.body)]); return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, requestId: REQ, state: 'assigned', reassignCount: 0 }) }; } });
  assert.equal((await gwOps('assign', { requestId: REQ, mentorId: 'm1', action: 'reconcile' })).state, 'assigned');
  assert.equal(opsSeen[0][0], 'https://fn.example.test/functions/v1/mentor-ops');
  assert.equal(opsSeen[0][1].Authorization, 'Bearer ' + 'k'.repeat(40));
  assert.ok(!('X-SYNK-Mentor-Gateway' in opsSeen[0][1]), '운영 몫에는 관문 머리말을 달지 않는다');
  assert.deepEqual(opsSeen[0][2], { requestId: REQ, mentorId: 'm1', action: 'assign' }, 'action은 함수 이름이 이긴다');
  await gwOps('mentor-admin-queue', {});
  assert.deepEqual(opsSeen[1][2], { action: 'mentor-admin-queue' });
  await gwOps('mentor-assignments', { mentorUserId: MENTOR_SYNK });
  assert.deepEqual(opsSeen[2][2], { mentorUserId: MENTOR_SYNK, action: 'mentor-assignments' });
  await assert.rejects(() => gwOps('mentor-admin-assign', {}), e => e.code === 'VALUE', '옛 이름은 받지 않는다');
  await assert.rejects(() => createMentorGateway({ env: { SOLIO_MENTOR_OPS_URL: 'https://x.test', SOLIO_MENTOR_OPS_KEY: 'short' }, fetchImpl: async () => ({}) })('assign', {}), e => e.code === 'NOT_CONFIGURED', '32자 미만 열쇠는 닫힘');
  const gw3 = createMentorGateway({ env: { SOLIO_MENTOR_FUNCTIONS_URL: 'https://fn.example.test', SOLIO_MENTOR_GATEWAY_SECRET: 'g'.repeat(40) },
    fetchImpl: async () => ({ ok: false, status: 404, text: async () => JSON.stringify({ ok: false, code: 'PURGED' }) }) });
  await assert.rejects(() => gw3('get-mentor-packet', {}), e => e.status === 404 && e.code === 'PURGED', '30일 지난 자료는 그대로 PURGED');
});

test('멘토 화면 파일: 다운로드 단추 없음, 고르기 막음 · 복사 · 오른쪽 단추 억제 · 인쇄 숨김 · 워터마크, innerHTML 없음', async () => {
  const t = setup();
  try {
    const html = readFileSync(join(HERE, 'public/mentor-review.html'), 'utf8'), js = readFileSync(join(HERE, 'public/mentor-review.js'), 'utf8'), css = readFileSync(join(HERE, 'public/mentor-review.css'), 'utf8');
    // GF4 · CF2: 다운로드는 대소문자 · 속성 · JS 속성(.download) · setAttribute("download") · 객체 칸(download:) 어느 꼴이든 막는다
    const banned = /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write|\bdownload\b/i;
    assert.doesNotMatch(html + js, banned);
    // GH1: 단언 자체가 다운로드 속성을 실제로 잡는지 증명
    for (const sample of ['<a href="/packet.txt" download>', '<a download="x.txt" href="/p">', '<a href="/p" download >', '<A HREF="/p" DOWNLOAD>', '<a Download="x">',
      'a.download = "packet.txt";', 'link.setAttribute("download", "x.txt")', "link.setAttribute('DOWNLOAD', '')", "el('a', { download: true })", 'a["download"]="x"']) assert.match(sample, banned, sample);
    assert.doesNotMatch('<p class="downloads">', banned);
    assert.doesNotMatch('// 다운로드 단추 없음', banned);
    // GD9: 스크립트가 꺼진 브라우저에는 켜 달라는 안내를 낸다
    assert.match(html, /<noscript><p class="mr-sub">이 화면은 JavaScript가 필요합니다\. 브라우저 설정에서 JavaScript를 켠 뒤 다시 열어 주세요\.<\/p><\/noscript>/);
    // GH1 · GF3: 워터마크가 본문 · 자료 카드보다 위층이고 누르기를 통과시킨다
    const zOf = sel => { const rule = new RegExp(sel.replace('.', '\\.') + '\\{([^}]*)\\}').exec(css); const z = rule && /z-index:(-?\d+)/.exec(rule[1]); return z ? Number(z[1]) : 0; };
    const markRule = /\.mr-mark\{([^}]*)\}/.exec(css)[1];
    assert.match(markRule, /pointer-events:none/); assert.match(markRule, /position:fixed/);
    assert.ok(zOf('.mr-mark') > zOf('.mr-main') && zOf('.mr-mark') > zOf('.mr-card') && zOf('.mr-mark') >= 50, '워터마크 z-index가 본문보다 위');
    assert.doesNotMatch(markRule, /opacity:/, '통째 투명도 대신 글자색만 옅게');
    assert.match(css, /\.mr-mark span\{[^}]*color:rgba\(243,241,236,\.(0\d|1\d)\)/, '은은한 rgba 글자색');
    assert.doesNotMatch(html, /<script(?![^>]*src=)/, '인라인 스크립트 없음(CSP)');
    assert.match(css, /user-select:none/);
    assert.match(css, /@media print\{[^}]*display:none!important/);
    assert.match(js, /'copy', 'cut', 'contextmenu'/);
    assert.match(js, /\/api\/mentor-portal\/packet/);
    assert.match(css, /\.mr-mark\{[^}]*rotate\(-28deg\)/);
    const page = await call(t.ops, 'GET', '/mentor-review');
    assert.equal(page.status, 200); assert.match(page.head['Content-Type'], /text\/html/); assert.equal(page.head['Cache-Control'], 'no-store, private');
    assert.equal((await call(t.ops, 'GET', '/mentor-review.js')).status, 200);
    assert.equal((await call(t.ops, 'GET', '/mentor-review.css')).status, 200);
    assert.equal((await call(t.ops, 'GET', '/somewhere-else')).handled, false, '다른 길은 건드리지 않는다');
    // GF6: 주석으로 남은 줄이 아니라 실제 코드가 길을 잇는지 본다(블록 주석 · 줄 주석을 걷어 낸 뒤)
    // 블록 주석은 줄 머리에서 시작하는 것만 걷는다(문자열 속 '*/*' 같은 글자를 주석으로 잘못 보지 않게)
    const stripComments = src => src.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').split(/\r?\n/).filter(l => !/^\s*\/\//.test(l)).join('\n');
    const routing = /path\.startsWith\('\/api\/admin\/solio-mentor\/'\)\|\|path\.startsWith\('\/api\/mentor-portal\/'\)\)&&await solioMentorOps\(req,res,url\)/;
    const server = stripComments(readFileSync(join(HERE, 'server-public-routes.mjs'), 'utf8'));
    const services = stripComments(readFileSync(join(HERE, 'server-services.mjs'), 'utf8'));
    assert.match(server, routing);
    assert.match(server, /path==='\/mentor-review'\|\|path==='\/mentor-review\.js'\|\|path==='\/mentor-review\.css'/);
    assert.match(services, /const solioMentorOps=createSolioMentorOps\(/);
    assert.match(services, /import \{ createSolioMentorOps, createMentorGateway \} from '\.\/solio-mentor-ops\.mjs';/);
    // 주석 걷기가 실제로 주석 속 길을 지우는지 증명
    assert.doesNotMatch(stripComments("  // if((path.startsWith('/api/admin/solio-mentor/')||path.startsWith('/api/mentor-portal/'))&&await solioMentorOps(req,res,url))return;"), routing);
    assert.doesNotMatch(stripComments("/* if((path.startsWith('/api/admin/solio-mentor/')||path.startsWith('/api/mentor-portal/'))&&await solioMentorOps(req,res,url))return; */"), routing);
  } finally { t.done(); }
});

// ───────────── GPT 검수 r1b(GG · GH · GF) 회귀 시험 ─────────────
const DAY_MS = 86400000;
const PORTAL_REG = { alias: '첫멘토', field: 'tech', careerSummary: '기술 창업 심사 3년', realName: '최실명', bank: '하나', accountNumber: '123-456-7890', synkUserId: MENTOR_SYNK };

test('GG1 · GH5: 신규 멘토는 저장소를 건드리지 않고 실제 POST /api/mentor-portal/nda로 첫 서약 → 운영자 활성화. 활성화 전 배정 · 자료는 403', async () => {
  const t = setup();
  try {
    const reg = await adminPost(t.ops, '/api/admin/solio-mentor/mentors', PORTAL_REG);
    assert.equal(reg.status, 201); assert.equal(reg.json.active, false); assert.equal(reg.json.ndaVersion, null);
    const id = reg.json.mentorId;
    assert.equal((await adminPost(t.ops, `/api/admin/solio-mentor/mentors/${id}`, { action: 'trial', passed: true })).status, 200);
    const early = await adminPost(t.ops, `/api/admin/solio-mentor/mentors/${id}`, { action: 'activate' });
    assert.equal(early.status, 409); assert.equal(early.json.code, 'NOT_READY', '서약 전에는 켜지지 않는다');
    const me = await call(t.ops, 'GET', '/api/mentor-portal/me');
    assert.equal(me.status, 200, '비활성 신규 멘토도 자기 정보는 본다');
    assert.equal(me.json.active, false); assert.equal(me.json.ndaCurrent, false);
    for (const [method, path, body] of [['GET', '/api/mentor-portal/assignments'], ['GET', '/api/mentor-portal/ledger'], ['POST', '/api/mentor-portal/packet', { requestId: REQ }],
      ['POST', '/api/mentor-portal/accept', { requestId: REQ }], ['POST', '/api/mentor-portal/submit', { requestId: REQ, feedback: FEEDBACK }]]) {
      const r = method === 'GET' ? await call(t.ops, method, path) : await mentorPost(t.ops, path, body);
      assert.equal(r.status, 403, path); assert.equal(r.json.code, 'NOT_ACTIVE', path);
    }
    const signed = await mentorPost(t.ops, '/api/mentor-portal/nda', { version: SOLIO_MENTOR_SETTINGS.ndaVersion, agree: true });
    assert.equal(signed.status, 200);
    assert.equal(t.store.get(t.ops.kinds.mentor, id).ndaVersion, SOLIO_MENTOR_SETTINGS.ndaVersion);
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).status, 403, '서약만 하고 활성화 전이면 자료는 여전히 닫힘');
    assert.equal((await call(t.ops, 'GET', '/api/mentor-portal/assignments')).status, 403);
    assert.equal(t.calls.filter(c => ['get-mentor-packet', 'mentor-assignments', 'mentor-accept', 'mentor-submit'].includes(c[0])).length, 0, '활성화 전에는 Supabase 멘토 몫을 부르지 않는다');
    const on = await adminPost(t.ops, `/api/admin/solio-mentor/mentors/${id}`, { action: 'activate' });
    assert.equal(on.status, 200); assert.equal(on.json.active, true); assert.equal(on.json.assignable, true);
    assert.equal((await call(t.ops, 'GET', '/api/mentor-portal/assignments')).status, 200);
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).status, 200);
    // 활성인데 서약 판이 바뀌면 다시 닫힌다(active AND 현재 서약 둘 다)
    t.store.put(t.ops.kinds.mentor, id, { ...t.store.get(t.ops.kinds.mentor, id), ndaVersion: 'old' });
    assert.equal((await call(t.ops, 'GET', '/api/mentor-portal/ledger')).json.code, 'NDA_REQUIRED');
  } finally { t.done(); }
});

test('GG1: 서약 저장은 최신 행을 다시 읽어 갱신한다(요청 사이 운영자 변경을 덮지 않음)', async () => {
  const t = setup();
  try {
    const m = t.ops.registerMentor('admin-1', { ...PORTAL_REG });
    // mentorOf가 멘토를 찾은 직후, 서약 저장 전에 운영자가 시범 통과를 기록하는 경합을 흉내 낸다
    const origAll = t.store.all.bind(t.store);
    let armed = true;
    t.store.all = kind => { const rows = origAll(kind); if (armed && kind === t.ops.kinds.mentor) { armed = false; t.ops.updateMentor('admin-1', m.mentorId, { action: 'trial', passed: true }); } return rows; };
    const r = await mentorPost(t.ops, '/api/mentor-portal/nda', { version: SOLIO_MENTOR_SETTINGS.ndaVersion, agree: true });
    t.store.all = origAll;
    assert.equal(r.status, 200);
    const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.trialPassed, true, '끼어든 시범 통과가 살아 있다');
    assert.equal(row.ndaVersion, SOLIO_MENTOR_SETTINGS.ndaVersion);
  } finally { t.done(); }
});

test('GG2 · GF1 · GE2: 21번째 열람이 게이트웨이를 기다리는 사이 비활성화되면 자료를 내지 않고 403, RAPID_VIEWS 표시가 active:true를 되살리지 않는다', async () => {
  let hook = null;
  const t = setup({ gatewayImpl: async fn => { if (fn === 'get-mentor-packet') { if (hook) await hook(); return { title: 't', question: 'q', unmasked_fields: [], packet: 'p' }; } return { ok: true }; } });
  try {
    const m = readyMentor(t);
    for (let i = 0; i < SOLIO_MENTOR_SETTINGS.rapidViews.count; i += 1) assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).status, 200);
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).reviewFlag, null);
    hook = async () => { t.ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' }); t.ops.updateMentor('admin-1', m.mentorId, { action: 'payout', bank: '새은행', accountNumber: '999-888-7777' }); };
    const blocked = await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ });
    assert.equal(blocked.status, 403, '비활성화 중 열람은 막힌다'); assert.deepEqual(blocked.json, { ok: false, code: 'NOT_ACTIVE' });
    assert.ok(!/익명화|"packet"|"title"/.test(blocked.text), '게이트웨이가 준 자료를 한 글자도 내지 않는다');
    assert.equal(blocked.head['Cache-Control'], 'no-store, private');
    const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.reviewFlag, 'RAPID_VIEWS');
    assert.equal(row.active, false, '운영자 비활성화가 살아 있다');
    assert.equal(t.store.decrypt(row.sealed).accountNumber, '999-888-7777', '그 사이 바꾼 계좌도 살아 있다');
    hook = null;
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).json.code, 'NOT_ACTIVE', '다음 요청은 막힌다');
  } finally { t.done(); }
});

test('GG3: 수동 배정 중 프로필 동기화 사이 멘토가 정지되면 assign을 부르지 않고 409, 프로필은 최신(배정 불가)으로 다시 맞춘다', async () => {
  let onUpsert = null;
  const calls = [];
  const t = setup({ gatewayImpl: async (fn, payload) => { calls.push([fn, payload]); if (fn === 'profile_upsert' && onUpsert) { const f = onUpsert; onUpsert = null; await f(); } if (fn === 'assign') return { ok: true, state: 'assigned', reassignCount: 0 }; return { ok: true }; } });
  try {
    const m = readyMentor(t);
    onUpsert = async () => { t.ops.updateMentor('admin-1', m.mentorId, { action: 'pause' }); };
    const r = await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId });
    assert.equal(r.status, 409); assert.equal(r.json.code, 'NOT_ASSIGNABLE');
    assert.equal(calls.filter(c => c[0] === 'assign').length, 0, '정지된 멘토에게 배정하지 않는다');
    assert.deepEqual(calls.filter(c => c[0] === 'profile_upsert').map(c => c[1].active), [true, false], '최신 상태(배정 불가)로 다시 동기화');
    assert.ok(!t.store.all(t.ops.kinds.audit).some(a => a.action === 'assign' || a.action === 'reassign'));
    // 비활성화 경합도 같다
    t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    onUpsert = async () => { t.ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' }); };
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId })).status, 409);
    assert.equal(calls.filter(c => c[0] === 'assign').length, 0);
  } finally { t.done(); }
});

test('GG4 · GA29: 마감 안에 접수된 이의가 promote 뒤(accepted, 묶음 전)에 도착해도 disputed로 받는다. 지급된 묶음은 원장을 두고 조정 항목, 마감 뒤는 거절', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    for (const ref of ['sr_g4late0001', 'sr_g4batch001', 'sr_g4after001']) {
      t.ops.recordLedgerEvent(ev('a-' + ref, 'assigned', t0, { settlementRef: ref, mentorId: m.mentorId }));
      t.ops.recordLedgerEvent(ev('s-' + ref, 'submitted', t0, { settlementRef: ref }));
    }
    t.ops.promoteAcceptedLedger(t0 + 7 * DAY_MS + 60000);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_g4late0001').status, 'accepted');
    const late = t.ops.recordLedgerEvent(ev('d-late', 'disputed', t0 + 7 * DAY_MS - 60000, { settlementRef: 'sr_g4late0001' }));
    assert.equal(late.result.status, 'disputed', '마감 1분 전 접수 · 마감 뒤 도착');
    assert.throws(() => t.ops.recordLedgerEvent(ev('d-after', 'disputed', t0 + 7 * DAY_MS + 1, { settlementRef: 'sr_g4after001' })), /DISPUTE_CLOSED/);
    const row = t.store.get(t.ops.kinds.ledger, 'sr_g4batch001');
    // 3차 GG1 · GG2: 지급까지 끝난 묶음의 줄만 되돌리지 않는다(open 묶음은 아래 GG1 · GG2 시험이 푼다)
    t.store.put(t.ops.kinds.batch, 'mb-2026-12', { batchId: 'mb-2026-12', month: '2026-12', refs: ['sr_g4batch001'], perMentor: [], count: 1, totalAmountKrw: 0, totalFeeKrw: 0, totalPayoutKrw: 0, status: 'paid' });
    t.store.put(t.ops.kinds.ledger, 'sr_g4batch001', { ...row, batchId: 'mb-2026-12' });
    // r4 GA29 · 5차 GA9: 지급된 묶음에 들어간 줄은 이의로 되돌리지 않고, 환불 확정 전이라 0원 이의 검토 조정 항목만 적는다
    const adj = t.ops.recordLedgerEvent(ev('d-batch', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_g4batch001' }));
    assert.equal(adj.result.status, 'paid'); assert.equal(adj.result.adjustmentRecorded, true);
    assert.equal(adj.result.adjustment.amountKrw, 0); assert.equal(adj.result.adjustment.status, 'dispute_review');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_g4batch001').status, 'accepted', '원장 줄은 그대로');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_g4batch001').batchId, 'mb-2026-12');
    assert.equal(t.ops.resolveDispute('admin-1', 'sr_g4late0001', 'accept').status, 'accepted');
  } finally { t.done(); }
});

test('GG5: 운영자 환불 결정은 refund_pending(환불 요청 시각 기록 · 감사 dispute-refund-pending)이고 Outbox refunded가 refunded로 마감한다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t, ref = 'sr_g5refund01';
    t.ops.recordLedgerEvent(ev('a5', 'assigned', t0, { settlementRef: ref, mentorId: m.mentorId }));
    t.ops.recordLedgerEvent(ev('s5', 'submitted', t0, { settlementRef: ref }));
    t.ops.recordLedgerEvent(ev('d5', 'disputed', t0 + DAY_MS, { settlementRef: ref }));
    t.clock.t = t0 + 2 * DAY_MS;
    const p = t.ops.resolveDispute('admin-1', ref, 'refund');
    assert.equal(p.status, 'refund_pending'); assert.equal(p.refundRequestedAt, new Date(t.clock.t).toISOString()); assert.equal(p.refundedAt, null);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'dispute-refund-pending' && a.target === ref));
    assert.throws(() => t.ops.resolveDispute('admin-1', ref, 'accept'), /NOT_DISPUTED/, '환불 대기를 다시 받아들임으로 뒤집지 않는다');
    assert.equal(t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00')).count, 0, '환불 대기는 지급 묶음에 들지 않는다');
    const done = t.ops.recordLedgerEvent(ev('rf5', 'refunded', t0 + 3 * DAY_MS, { settlementRef: ref }));
    assert.equal(done.result.status, 'refunded'); assert.equal(done.result.refundedAt, new Date(t0 + 3 * DAY_MS).toISOString());
  } finally { t.done(); }
});

test('GG6: promote의 acceptedAt은 처리 시각이 아니라 이의 기간이 실제로 끝난 시각이라 그 달 묶음에 들어간다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), ref = 'sr_g6nov20001';
    const sub = Date.parse('2026-11-20T10:00:00+09:00');
    t.ops.recordLedgerEvent(ev('a6', 'assigned', sub - DAY_MS, { settlementRef: ref, mentorId: m.mentorId }));
    t.ops.recordLedgerEvent(ev('s6', 'submitted', sub, { settlementRef: ref }));
    const dec10 = Date.parse('2026-12-10T09:00:00+09:00');
    assert.equal(t.ops.promoteAcceptedLedger(dec10).accepted, 1);
    assert.equal(t.store.get(t.ops.kinds.ledger, ref).acceptedAt, new Date(sub + 7 * DAY_MS).toISOString(), '11월 27일 10시');
    assert.deepEqual(t.ops.createMonthlyBatch('admin-1', '2026-11', dec10).refs, [ref], '11월 묶음에 든다');
  } finally { t.done(); }
});

test('GG7: Outbox assigned가 거래 당시 금액을 실으면 그대로 적고, 합계가 틀리거나 일부만 오거나 음수 · 소수면 400', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    const money = { amountKrw: 39000, platformFeeKrw: 11700, mentorPayoutKrw: 27300 };
    t.ops.recordLedgerEvent(ev('a7', 'assigned', t0, { settlementRef: 'sr_g7given001', mentorId: m.mentorId, ...money }));
    const row = t.store.get(t.ops.kinds.ledger, 'sr_g7given001');
    assert.deepEqual({ amountKrw: row.amountKrw, platformFeeKrw: row.platformFeeKrw, mentorPayoutKrw: row.mentorPayoutKrw }, money, '설정값이 아니라 거래 당시 금액');
    t.ops.recordLedgerEvent(ev('a7d', 'assigned', t0, { settlementRef: 'sr_g7deflt001', mentorId: m.mentorId }));
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_g7deflt001').amountKrw, SOLIO_MENTOR_SETTINGS.amountKrw, '생략하면 설정 기본값');
    const bads = [{ ...money, mentorPayoutKrw: 27301 }, { amountKrw: 39000 }, { amountKrw: 39000, platformFeeKrw: 11700 }, { ...money, platformFeeKrw: -1, mentorPayoutKrw: 39001 },
      { amountKrw: 39000.5, platformFeeKrw: 11700, mentorPayoutKrw: 27300.5 }, { ...money, amountKrw: '39000' }, { ...money, taxKrw: 0 }];
    for (const [i, b] of bads.entries()) assert.throws(() => t.ops.recordLedgerEvent(ev('a7b' + i, 'assigned', t0, { settlementRef: 'sr_g7bad0000' + i, mentorId: m.mentorId, ...b })), e => e.status === 400 && e.code === 'VALUE', JSON.stringify(b));
    // HTTP 경로도 400이고 원장에 남지 않는다
    const raw = JSON.stringify(ev('a7h', 'assigned', t0, { settlementRef: 'sr_g7http001', mentorId: m.mentorId, ...money, mentorPayoutKrw: 1 }));
    const sig = createHmac('sha256', SECRET).update(String(t0) + '.').update(raw).digest('hex');
    const r = await call(t.ops, 'POST', '/api/admin/solio-mentor/outbox', { raw, headers: { 'content-type': 'application/json', 'x-synk-outbox-time': String(t0), 'x-synk-outbox-signature': sig } });
    assert.equal(r.status, 400); assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_g7http001'), null);
  } finally { t.done(); }
});

test('GG8 · GG9: 기존 봉인을 풀지 못하면 계좌 변경은 500 STORAGE로 멈추고 덮지 않는다. 계좌번호는 문자열만', async () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    const before = t.store.get(t.ops.kinds.mentor, m.mentorId).sealed;
    t.store.put(t.ops.kinds.mentor, m.mentorId, { ...t.store.get(t.ops.kinds.mentor, m.mentorId), sealed: 'AAAA' + before.slice(4, -4) + 'AAAA' });
    const broken = t.store.get(t.ops.kinds.mentor, m.mentorId).sealed;
    assert.throws(() => t.ops.updateMentor('admin-1', m.mentorId, { action: 'payout', bank: '신한', accountNumber: '110-222-333333' }), e => e.status === 500 && e.code === 'STORAGE');
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).sealed, broken, '덮어쓰지 않는다');
    const http = await adminPost(t.ops, `/api/admin/solio-mentor/mentors/${m.mentorId}`, { action: 'payout', bank: '신한', accountNumber: '110-222-333333' });
    assert.equal(http.status, 500); assert.equal(http.json.code, 'STORAGE');
    t.store.put(t.ops.kinds.mentor, m.mentorId, { ...t.store.get(t.ops.kinds.mentor, m.mentorId), sealed: before });
    // GG9: JSON 숫자 계좌번호는 파싱 때 반올림되므로 거절
    const num = await call(t.ops, 'POST', `/api/admin/solio-mentor/mentors/${m.mentorId}`, { raw: '{"action":"payout","bank":"신한","accountNumber":9007199254740993}', headers: { origin: ORIGIN, 'x-csrf-token': 'staff-csrf', 'content-type': 'application/json' } });
    assert.equal(num.status, 400); assert.equal(num.json.code, 'VALUE');
    assert.throws(() => t.ops.updateMentor('admin-1', m.mentorId, { action: 'payout', bank: '신한', accountNumber: 1234567 }), /VALUE/);
    assert.equal(t.store.decrypt(t.store.get(t.ops.kinds.mentor, m.mentorId).sealed).accountNumber, '123456-01-234567', '계좌는 그대로');
    assert.equal(t.ops.updateMentor('admin-1', m.mentorId, { action: 'payout', bank: '신한', accountNumber: '110-222-333333' }).account, '****3333');
    assert.equal(t.store.decrypt(t.store.get(t.ops.kinds.mentor, m.mentorId).sealed).realName, '김실명', '실명은 그대로 남는다');
  } finally { t.done(); }
});

test('GG10: 평점 연속은 평가 시각(at) 순서로 센다. 늦게 도착한 5점이 연속을 끊으면 자동 정지를 풀고, 수동 정지는 남긴다. 최근 200건만 at 오름차순', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    let n = 0;
    const rate = (stars, at) => t.ops.recordLedgerEvent(ev('g10-' + (n++), 'rated', at, { mentorId: m.mentorId, stars }));
    // 실제 순서 3(t1) · 3(t2) · 5(t3) · 3(t4), 도착 순서 t1 · t2 · t4 · t3
    rate(3, t0 + 1000); rate(3, t0 + 2000); rate(3, t0 + 4000);
    let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, true); assert.equal(row.pausedBy, 'auto'); assert.equal(row.lowRatingStreak, 3);
    rate(5, t0 + 3000);
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.lowRatingStreak, 1, 'at 순서로 다시 세면 마지막 3점 하나뿐');
    assert.equal(row.assignmentPaused, false, '자동 정지는 풀린다'); assert.equal(row.reviewFlag, null); assert.equal(row.pausedBy, null);
    assert.deepEqual(row.ratingEvents.map(e => e.stars), [3, 3, 5, 3]);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'mentor-auto-resume'));
    assert.equal(t.ops.adminMentor(row).assignable, true);
    // 수동 정지 중이면 저평점 연속이 끊겨도 그대로
    t.ops.updateMentor('admin-1', m.mentorId, { action: 'pause' });
    rate(2, t0 + 5000); rate(1, t0 + 6000);
    rate(5, t0 + 5500);
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, true, '운영자 수동 정지는 남는다'); assert.equal(row.pausedBy, 'manual');
    // 200건 상한(3차 GG7)과 오름차순
    for (let i = 0; i < 205; i += 1) rate(4, t0 + 100000 - i * 10);
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.ratingEvents.length, 200);
    const ats = row.ratingEvents.map(e => Date.parse(e.at));
    assert.deepEqual(ats, [...ats].sort((a, b) => a - b));
    assert.equal(ats.at(-1), t0 + 100000, '가장 최근 평가가 끝에');
    // GF7: 남은 200건은 정확히 평가 시각이 가장 늦은 200건(t0 + 100000 - i*10, i = 0..199)이다
    assert.deepEqual(ats, Array.from({ length: 200 }, (_, i) => t0 + 100000 - (199 - i) * 10));
    // 시그니처: applyRating(mentorId, stars, at)
    assert.equal(t.ops.applyRating(m.mentorId, 4, t0 + 200000).ratingEvents.at(-1).at, new Date(t0 + 200000).toISOString());
  } finally { t.done(); }
});

test('GG11: 수동 배정 감사 이름은 Supabase가 돌려준 다시 배정 횟수로 정한다(입력 reassign 칸과 무관)', async () => {
  let count = 0;
  const t = setup({ gatewayImpl: async fn => (fn === 'assign' ? { ok: true, state: 'assigned', reassignCount: count } : { ok: true }) });
  try {
    const m = readyMentor(t);
    const actions = () => t.store.all(t.ops.kinds.audit).filter(a => ['assign', 'reassign'].includes(a.action)).map(a => a.action);
    await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId, reassign: true });
    count = 1;
    await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId });
    count = 'x';
    await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId, reassign: true });
    assert.deepEqual(actions(), ['assign', 'reassign', 'assign']);
  } finally { t.done(); }
});

test('GG12: 게이트웨이 응답은 UTF-8 바이트로 세며 한도를 넘는 즉시 읽기를 멈추고(reader.cancel) 502', async () => {
  const env = { SOLIO_MENTOR_FUNCTIONS_URL: 'https://fn.example.test', SOLIO_MENTOR_GATEWAY_SECRET: 'g'.repeat(40) };
  // 끝없는 스트림: 한글 300자(900바이트)씩 계속 흘린다. 끝까지 읽으려 하면 시험이 멈춘다
  let pulls = 0, cancelled = false;
  // GF8: 구현이 한도를 무시하고 계속 읽으면 시험이 멈추지 않도록 50번째 당김에서 스트림을 오류로 끊는다(그러면 503이라 아래 단언이 실패한다)
  const endless = () => new ReadableStream({ pull(c) { pulls += 1; if (pulls > 50) { c.error(new Error('상한 없이 계속 읽음')); return; } c.enqueue(new TextEncoder().encode('가'.repeat(300))); }, cancel() { cancelled = true; } });
  const gw = createMentorGateway({ env, maxBytes: 2000, fetchImpl: async () => ({ ok: true, status: 200, body: endless(), text: async () => { throw new Error('text()를 쓰면 안 된다'); } }) });
  await assert.rejects(() => gw('get-mentor-packet', {}), e => e.status === 502 && e.code === 'UPSTREAM');
  assert.ok(cancelled, '읽기를 취소한다'); assert.ok(pulls <= 5, `한도를 넘자마자 멈춘다(${pulls}번 당김)`);
  // 글자 수(UTF-16 단위)로는 한도 안이지만 UTF-8 바이트로는 넘는 응답
  const json = JSON.stringify({ ok: true, packet: '가'.repeat(690) });
  assert.ok(json.length < 2000 && Buffer.byteLength(json, 'utf8') > 2000);
  const once = () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(json)); c.close(); } });
  await assert.rejects(() => createMentorGateway({ env, maxBytes: 2000, fetchImpl: async () => ({ ok: true, status: 200, body: once() }) })('get-mentor-packet', {}), e => e.status === 502);
  // 스트림 없는 흉내 응답도 바이트로 잰다
  await assert.rejects(() => createMentorGateway({ env, maxBytes: 2000, fetchImpl: async () => ({ ok: true, status: 200, text: async () => json }) })('get-mentor-packet', {}), e => e.status === 502 && e.code === 'UPSTREAM');
  // 한도 안의 한글 응답은 덩이 경계가 글자 중간이어도 깨지지 않는다
  // GF9 · CF1: 앞 21바이트가 {"ok":true,"packet":" 이고 22번째부터 '가'(3바이트)다. 22 · 23에서 자르면 실제로 글자 한가운데가 갈린다
  const small = new TextEncoder().encode(JSON.stringify({ ok: true, packet: '가나다라' }));
  assert.equal(new TextDecoder().decode(small.slice(0, 21)), '{"ok":true,"packet":"');
  for (const cut of [22, 23]) assert.ok(small[cut] >= 0x80 && small[cut] <= 0xbf, `${cut}번째 바이트는 이어지는 바이트(글자 중간)`);
  assert.notEqual(new TextDecoder().decode(small.slice(0, 22)).slice(-1), '가', '따로 풀면 깨진다(시험 전제)');
  const split = () => new ReadableStream({ start(c) { c.enqueue(small.slice(0, 22)); c.enqueue(small.slice(22, 23)); c.enqueue(small.slice(23, 26)); c.enqueue(small.slice(26)); c.close(); } });
  assert.equal((await createMentorGateway({ env, maxBytes: 2000, fetchImpl: async () => ({ ok: true, status: 200, body: split() }) })('get-mentor-packet', {})).packet, '가나다라');
  // 한 바이트씩 흘려도 같다
  const bytewise = () => new ReadableStream({ start(c) { for (let i = 0; i < small.length; i += 1) c.enqueue(small.slice(i, i + 1)); c.close(); } });
  assert.equal((await createMentorGateway({ env, maxBytes: 2000, fetchImpl: async () => ({ ok: true, status: 200, body: bytewise() }) })('get-mentor-packet', {})).packet, '가나다라');
  // 연결 오류는 여전히 503
  await assert.rejects(() => createMentorGateway({ env, fetchImpl: async () => { throw new Error('down'); } })('get-mentor-packet', {}), e => e.status === 503);
});

test('GG13: 한 줄 총평 · 보완점 칸 이름에 CR 줄바꿈이 있어도 거절한다(서버와 화면 둘 다)', async () => {
  const t = setup();
  try {
    readyMentor(t);
    for (const [f, code] of [[{ ...FEEDBACK, summary: '첫 줄\r둘째 줄' }, 'SUMMARY'], [{ ...FEEDBACK, summary: '첫 줄\r\n둘째 줄' }, 'SUMMARY'],
      [{ ...FEEDBACK, improvements: [{ section: '시장\r성', direction: 'x' }, ...FEEDBACK.improvements.slice(1)] }, 'IMPROVEMENTS']]) {
      assert.equal(checkMentorFeedback(f), code);
      const r = await mentorPost(t.ops, '/api/mentor-portal/submit', { requestId: REQ, feedback: f });
      assert.equal(r.status, 422); assert.equal(r.json.code, code);
    }
    assert.equal(t.calls.filter(c => c[0] === 'mentor-submit').length, 0);
  } finally { t.done(); }
});

// ───────────── 멘토 화면(mentor-review.js) 실제 동작: 작은 가짜 DOM에서 스크립트를 그대로 돌린다 ─────────────
// GF11: 가짜 화면 서버는 GET 아닌 요청마다 X-CSRF-Token 머리말을 실제로 대 본다(틀리면 403 CSRF).
// GF12: 가짜 누르기는 disabled 단추를 무시하고, 양식 안 제출 단추를 누르면 양식 submit을 일으킨다(브라우저처럼)
function fakePage(routes, { csrf = 'c1', globals = {} } = {}) {
  const want = () => (typeof csrf === 'function' ? csrf() : csrf);
  class Text { constructor(s) { this.data = String(s); this.nodeType = 3; } get textContent() { return this.data; } }
  class Elem {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.nodeType = 1; this.children = []; this.attrs = {}; this.listeners = {}; this.parent = null; this.className = ''; this.value = ''; this.checked = false; this.disabled = false; }
    append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } }
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    get textContent() { return this.children.map(c => c.textContent).join(''); }
    set textContent(v) { this.replaceChildren(new Text(v)); }
    closest(sel) { const tags = sel.split(',').map(s => s.trim().toUpperCase()); for (let n = this; n; n = n.parent) if (n.tagName && tags.includes(n.tagName)) return n; return null; }
    *walk() { yield this; for (const c of this.children) if (c instanceof Elem) yield* c.walk(); }
  }
  const body = new Elem('body');
  const mark = new Elem('div'); mark.setAttribute('id', 'mr-mark');
  const who = new Elem('span'); who.setAttribute('id', 'mr-who');
  const tabs = new Elem('nav'); tabs.setAttribute('id', 'mr-tabs'); tabs.hidden = true;
  const main = new Elem('main'); main.setAttribute('id', 'mr-main'); main.className = 'mr-main';
  body.append(mark, who, tabs, main);
  const sent = [];
  const docListeners = {};
  const document = { createElement: t => new Elem(t), createTextNode: s => new Text(s), getElementById: id => { for (const n of body.walk()) if (n.attrs.id === id) return n; return null; },
    addEventListener(type, fn) { (docListeners[type] ||= []).push(fn); } };
  // 문서에 걸린 처리기에 사건을 보내고 preventDefault가 불렸는지 돌려준다
  const fire = (type, init = {}) => { let prevented = false; const e = { ...init, preventDefault() { prevented = true; } }; for (const f of docListeners[type] || []) f(e); return prevented; };
  const location = { href: '' };
  const fetch = async (path, init = {}) => {
    const sentBody = init.body ? JSON.parse(init.body) : null;
    const method = init.method || 'GET', headers = init.headers || {};
    sent.push({ path, method, body: sentBody, headers, signal: init.signal });
    const r = method !== 'GET' && headers['X-CSRF-Token'] !== want() ? { status: 403, data: { ok: false, code: 'CSRF' } } : await routes(path, sentBody);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => { if (r.html) throw new SyntaxError('Unexpected token <'); return r.data; } };
  };
  const ctx = vm.createContext({ document, location, fetch, HTMLElement: Elem, console, ...globals });
  vm.runInContext(readFileSync(join(HERE, 'public/mentor-review.js'), 'utf8'), ctx);
  const flush = async () => { for (let i = 0; i < 20; i += 1) await new Promise(r => setImmediate(r)); };
  const find = (pred, root = main) => { for (const n of root.walk()) if (pred(n)) return n; return null; };
  const button = label => find(n => n.tagName === 'BUTTON' && n.textContent === label);
  const dispatchSubmit = form => { let prevented = false; const e = { preventDefault() { prevented = true; } }; for (const f of form.listeners.submit || []) f(e); return () => prevented; };
  const click = async n => {
    if (n.disabled) return;
    for (const f of n.listeners.click || []) await f({});
    if (n.tagName === 'BUTTON' && n.attrs.type === 'submit') { const form = n.closest('form'); if (form) dispatchSubmit(form); }
    await flush();
  };
  const submit = async () => { const form = find(n => n.tagName === 'FORM'); for (const f of form.listeners.submit) await f({ preventDefault() {} }); await flush(); };
  return { body, main, mark, tabs, sent, location, flush, find, button, click, submit, fire, dispatchSubmit, byId: id => document.getElementById(id), text: () => main.textContent };
}
const okReply = data => ({ status: 200, data });
const AUTH = () => okReply({ authenticated: true, csrfToken: 'c1' });
const ME = () => okReply({ alias: '새벽멘토', ndaCurrent: true, active: true, ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion });
const REQ_B = '66666666-6666-4666-8666-666666666666';
const PACKET = (title, extra = '') => okReply({ title, question: '질문 ' + title + extra, unmasked_fields: [{ field: '회사 1', value: '연락처 ' + title }], packet: '요약 ' + title, watermark: { alias: '새벽멘토', viewedAt: '2026-12-05T03:00:00Z' } });
function fillForm(page, score) {
  for (const i of [0, 1, 2]) { page.byId('mr-s' + i).value = '강점 ' + i; page.byId('mr-is' + i).value = '칸' + i; page.byId('mr-id' + i).value = '방향 ' + i; }
  page.byId('mr-score').value = score; page.byId('mr-reason').value = '까닭'; page.byId('mr-sum').value = '총평';
}

test('GF5: 로그인 시작이 한 번 실패해도 버튼은 남고 로그인 카드 안 안내 칸만 바뀌어 바로 다시 시도할 수 있다', async () => {
  let fails = 1;
  const page = fakePage(async path => {
    if (path === '/api/customer/me') return okReply({ authenticated: false, csrfToken: 'c0' });
    if (path === '/api/customer/synk-id/start') return fails-- > 0 ? { status: 503, data: { ok: false, code: 'TEMPORARY_UNAVAILABLE' } } : okReply({ authorizationUrl: 'https://id.example.test/authorize' });
    return { status: 404, data: {} };
  }, { csrf: 'c0' });
  await page.flush();
  await page.click(page.button('SYNK ID로 로그인'));
  const btn = page.button('SYNK ID로 로그인');
  assert.ok(btn, '실패 뒤에도 로그인 버튼이 그대로');
  const card = page.find(n => n.className.includes('mr-login'));
  const slot = page.find(n => n.className === 'mr-slot', card);
  assert.ok(slot, '안내 칸은 로그인 카드 안');
  assert.match(slot.textContent, /잠시 뒤 다시/);
  await page.click(btn);
  assert.equal(page.location.href, 'https://id.example.test/authorize', '다시 누르면 바로 로그인으로 간다');
});

test('GF4: A 열기 응답이 B 뒤에 늦게 와도 B 화면과 작성 중인 피드백을 덮지 않는다', async () => {
  let releaseA;
  const page = fakePage(async (path, body) => {
    if (path === '/api/customer/me') return AUTH();
    if (path === '/api/mentor-portal/me') return ME();
    if (path === '/api/mentor-portal/assignments') return okReply({ assignments: [{ requestId: REQ, state: 'accepted' }, { requestId: REQ_B, state: 'accepted' }] });
    if (path === '/api/mentor-portal/packet') return body.requestId === REQ ? new Promise(r => { releaseA = () => r(PACKET('의뢰A')); }) : PACKET('의뢰B');
    return { status: 404, data: {} };
  });
  await page.flush();
  const opens = [];
  for (const n of page.main.walk()) if (n.tagName === 'BUTTON' && n.textContent === '열기') opens.push(n);
  assert.equal(opens.length, 2);
  void page.click(opens[0]);
  await page.click(opens[1]);
  assert.match(page.text(), /의뢰B/);
  page.byId('mr-sum').value = '작성 중';
  releaseA(); await page.flush();
  assert.match(page.text(), /의뢰B/); assert.doesNotMatch(page.text(), /의뢰A/, '늦은 A 응답은 버린다');
  assert.equal(page.byId('mr-sum').value, '작성 중', '쓰던 피드백이 그대로');
});

test('GF1 · GF2: 점수는 0~100 정수 글자만(1e2 · 1e3 · 85.5 · 85abc · 빈칸 거절), 제출이 409 CANCELLED · 403 · 404면 자료를 즉시 걷고 「목록으로」만 남긴다', async () => {
  let submitReply = { status: 409, data: { ok: false, code: 'CANCELLED' } };
  const page = fakePage(async path => {
    if (path === '/api/customer/me') return AUTH();
    if (path === '/api/mentor-portal/me') return ME();
    if (path === '/api/mentor-portal/assignments') return okReply({ assignments: [{ requestId: REQ, state: 'accepted' }] });
    if (path === '/api/mentor-portal/packet') return PACKET('비밀제목', ' 010-0000-0000');
    if (path === '/api/mentor-portal/submit') return submitReply;
    return { status: 404, data: {} };
  });
  await page.flush();
  await page.click(page.button('열기'));
  const submits = () => page.sent.filter(s => s.path === '/api/mentor-portal/submit');
  for (const bad of ['1e2', '1e3', '85.5', '85abc', '', '-1', '101', '007', ' 85']) {
    fillForm(page, bad); await page.submit();
    assert.equal(submits().length, 0, `${JSON.stringify(bad)}는 보내지 않는다`);
  }
  assert.match(page.text(), /0부터 100까지의 정수/);
  assert.equal(page.byId('mr-score').getAttribute('type'), 'text', '브라우저가 1e2를 숫자로 바꾸지 않게 글 입력칸');
  const formNode = page.find(n => n.tagName === 'FORM');
  fillForm(page, '100'); await page.submit();
  assert.equal(submits().length, 1); assert.equal(submits()[0].body.feedback.judgeView.score, 100);
  // GF13: 권한이 끝나면 양식 요소 자체가 문서에서 떨어져 나간다(숨김이 아니라 제거)
  assert.equal(formNode.parent, null, '양식이 부모에서 떨어졌다');
  assert.ok(![...page.body.walk()].includes(formNode), '문서 어디에도 양식이 없다');
  assert.equal(page.byId('mr-sum'), null, '작성칸도 문서에서 사라졌다');
  // 409 CANCELLED: 제목 · 질문 · 가림을 푼 값 · 요약 · 작성칸이 모두 사라진다
  assert.doesNotMatch(page.text(), /비밀제목|010-0000-0000|연락처|요약 /);
  assert.equal(page.find(n => n.tagName === 'FORM'), null);
  assert.match(page.text(), /취소된 의뢰/);
  assert.ok(page.button('목록으로'));
  assert.deepEqual(page.main.children.map(c => c.tagName), ['P', 'DIV'], '안내와 「목록으로」 줄만');
  // 권한 종료 코드(NOT_ACTIVE · PURGED · NOT_MENTOR · NOT_ASSIGNED)는 같은 처리, 422 양식 오류와 CE4의 403 CSRF · 상태 번호만 같은 낯선 코드는 자료와 양식을 남긴다
  for (const [reply, gone] of [[{ status: 403, data: { ok: false, code: 'NOT_ACTIVE' } }, true], [{ status: 404, data: { ok: false, code: 'PURGED' } }, true],
    [{ status: 403, data: { ok: false, code: 'NOT_MENTOR' } }, true], [{ status: 409, data: { ok: false, code: 'NOT_ASSIGNED' } }, true],
    [{ status: 422, data: { ok: false, code: 'SUMMARY' } }, false], [{ status: 403, data: { ok: false, code: 'CSRF' } }, false], [{ status: 409, data: { ok: false, code: 'LATE' } }, false], [{ status: 404, data: null }, false]]) {
    submitReply = reply;
    await page.click(page.button('목록으로'));
    await page.click(page.button('열기'));
    fillForm(page, '72'); await page.submit();
    assert.equal(/비밀제목/.test(page.text()), !gone, JSON.stringify(reply));
    if (!gone) assert.ok(page.find(n => n.tagName === 'FORM'), '양식 오류면 작성칸이 남는다');
  }
});

// ───────────── 2차 교차 검수(GE · CE · GF · CF · GD) 회귀 시험 ─────────────
const linkTo = (t, mentorId, synk) => t.ops.updateMentor('admin-1', mentorId, { action: 'link', synkUserId: synk });

test('GE1: 멘토 계정을 다른 SYNK ID로 바꾸면 서약(판 · 시각)과 활성이 처음으로 돌아가고, 같은 계정 다시 잇기는 그대로 둔다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    const same = linkTo(t, m.mentorId, MENTOR_SYNK.toUpperCase());
    assert.equal(same.active, true); assert.equal(same.ndaVersion, SOLIO_MENTOR_SETTINGS.ndaVersion, '같은 계정(대소문자만 다름)은 초기화하지 않는다');
    linkTo(t, m.mentorId, OTHER_SYNK);
    const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.deepEqual({ synkUserId: row.synkUserId, ndaVersion: row.ndaVersion, ndaSignedAt: row.ndaSignedAt, active: row.active }, { synkUserId: OTHER_SYNK, ndaVersion: null, ndaSignedAt: null, active: false });
    assert.equal(row.trialPassed, true, '시범 평가 통과는 멘토(사람 아닌 행) 기록이라 남는다');
    // 새 계정 주인은 서약 전이라 자료가 닫히고, 옛 계정은 멘토가 아니다
    t.setMentor(OTHER_SYNK);
    const me = await call(t.ops, 'GET', '/api/mentor-portal/me');
    assert.equal(me.json.active, false); assert.equal(me.json.ndaCurrent, false);
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).json.code, 'NOT_ACTIVE');
    t.setMentor(MENTOR_SYNK);
    assert.equal((await call(t.ops, 'GET', '/api/mentor-portal/me')).json.code, 'NOT_MENTOR');
    assert.equal(t.calls.filter(c => c[0] === 'get-mentor-packet').length, 0);
  } finally { t.done(); }
});

test('GE2 · GF1: 자료를 기다리는 사이 계정이 바뀌거나 서약 판이 바뀌면 403 NOT_ACTIVE로 자료를 내지 않는다', async () => {
  let hook = null;
  const t = setup({ gatewayImpl: async fn => { if (fn === 'get-mentor-packet') { if (hook) { const h = hook; hook = null; await h(); } return { ok: true, title: '비밀제목', question: 'q', unmasked_fields: [{ field: 'f', value: '비밀값' }], packet: '비밀본문' }; } return { ok: true }; } });
  try {
    const m = readyMentor(t);
    const cases = [
      ['계정 변경(활성 · 서약은 그대로 둔 채 synkUserId만)', () => t.store.put(t.ops.kinds.mentor, m.mentorId, { ...t.store.get(t.ops.kinds.mentor, m.mentorId), synkUserId: OTHER_SYNK })],
      ['서약 판 변경', () => t.store.put(t.ops.kinds.mentor, m.mentorId, { ...t.store.get(t.ops.kinds.mentor, m.mentorId), ndaVersion: 'mentor-nda-old' })],
      ['운영자 계정 다시 잇기', () => linkTo(t, m.mentorId, OTHER_SYNK)],
      ['비활성화', () => t.ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' })],
    ];
    const base = t.store.get(t.ops.kinds.mentor, m.mentorId);
    for (const [label, change] of cases) {
      t.store.put(t.ops.kinds.mentor, m.mentorId, base);
      hook = async () => change();
      const r = await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ });
      assert.equal(r.status, 403, label); assert.deepEqual(r.json, { ok: false, code: 'NOT_ACTIVE' }, label);
      assert.ok(!/비밀/.test(r.text), label + ': 자료가 새지 않는다');
    }
    t.store.put(t.ops.kinds.mentor, m.mentorId, base);
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ })).status, 200, '바뀐 것이 없으면 그대로 연다');
  } finally { t.done(); }
});

test('GE2: 서약 저장 직전에 운영자가 멘토 행을 다른 계정으로 바꾸면 403 NOT_MENTOR, 서약을 적지 않는다', async () => {
  const t = setup();
  try {
    const m = t.ops.registerMentor('admin-1', { ...PORTAL_REG });
    const origAll = t.store.all.bind(t.store);
    let armed = true;
    t.store.all = kind => { const rows = origAll(kind); if (armed && kind === t.ops.kinds.mentor) { armed = false; linkTo(t, m.mentorId, OTHER_SYNK); } return rows; };
    const r = await mentorPost(t.ops, '/api/mentor-portal/nda', { version: SOLIO_MENTOR_SETTINGS.ndaVersion, agree: true });
    t.store.all = origAll;
    assert.equal(r.status, 403); assert.equal(r.json.code, 'NOT_MENTOR');
    const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.synkUserId, OTHER_SYNK); assert.equal(row.ndaVersion, null); assert.equal(row.ndaSignedAt, null);
    assert.ok(!t.store.all(t.ops.kinds.audit).some(a => a.action === 'nda-sign'), '서약 감사도 남지 않는다');
  } finally { t.done(); }
});

test('GE3: 수동 배정 중 프로필 동기화 사이 SYNK 계정만 바뀌어도 assign을 부르지 않고 409 NOT_ASSIGNABLE', async () => {
  let onUpsert = null;
  const calls = [];
  const t = setup({ gatewayImpl: async (fn, payload) => { calls.push([fn, payload]); if (fn === 'profile_upsert' && onUpsert) { const f = onUpsert; onUpsert = null; await f(); } return fn === 'assign' ? { ok: true, state: 'assigned', reassignCount: 0 } : { ok: true }; } });
  try {
    const m = readyMentor(t);
    // 활성 · 서약 · 시범은 그대로 두고 계정만 바꾼다(자격 검사로는 못 잡는 경우)
    onUpsert = async () => t.store.put(t.ops.kinds.mentor, m.mentorId, { ...t.store.get(t.ops.kinds.mentor, m.mentorId), synkUserId: OTHER_SYNK });
    const r = await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId });
    assert.equal(r.status, 409); assert.equal(r.json.code, 'NOT_ASSIGNABLE');
    assert.equal(calls.filter(c => c[0] === 'assign').length, 0);
    assert.deepEqual(calls.filter(c => c[0] === 'profile_upsert').map(c => c[1].userId), [MENTOR_SYNK, OTHER_SYNK], '프로필은 최신 계정으로 다시 맞춘다');
  } finally { t.done(); }
});

test('GE4 · CE1: 월 묶음은 마감 전에 이의 기간이 끝났지만 아직 promote가 돌지 않은 submitted 줄을 먼저 accepted로 올려 넣는다', () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    const put = (ref, submittedKst) => {
      t.ops.recordLedgerEvent(ev('a-' + ref, 'assigned', Date.parse('2026-11-01T00:00:00Z'), { settlementRef: ref, mentorId: m.mentorId }));
      t.ops.recordLedgerEvent(ev('s-' + ref, 'submitted', Date.parse(submittedKst), { settlementRef: ref }));
    };
    put('sr_ge4inside1', '2026-11-20T10:00:00+09:00'); // 이의 마감 11-27 10시 → 11월 묶음
    put('sr_ge4edge001', '2026-11-24T00:00:00+09:00'); // 이의 마감 12-01 0시 정각 → 마감 시각과 같아 11월 accepted가 아니다(acceptedAt < cutoff 아님)
    put('sr_ge4after01', '2026-11-28T10:00:00+09:00'); // 이의 마감 12-05 → 다음 달
    put('sr_ge4disp001', '2026-11-20T10:00:00+09:00');
    t.ops.recordLedgerEvent(ev('d-ge4', 'disputed', Date.parse('2026-11-21T10:00:00+09:00'), { settlementRef: 'sr_ge4disp001' }));
    const b = t.ops.createMonthlyBatch('admin-1', '2026-11', Date.parse('2026-12-10T00:00:00+09:00'));
    assert.deepEqual(b.refs, ['sr_ge4inside1'], 'promote 없이도 마감 전 이의 기간이 끝난 줄이 들어간다');
    assert.equal(b.totalPayoutKrw, 34300);
    const row = t.store.get(t.ops.kinds.ledger, 'sr_ge4inside1');
    assert.equal(row.status, 'accepted'); assert.equal(row.batchId, 'mb-2026-11'); assert.equal(row.acceptedAt, new Date(Date.parse('2026-11-27T10:00:00+09:00')).toISOString());
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_ge4edge001').status, 'accepted', '마감 시각에 끝난 줄은 올리되');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_ge4edge001').batchId, null, '11월 묶음에는 넣지 않는다');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_ge4after01').status, 'submitted', '마감 뒤에 끝나는 줄은 그대로');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_ge4disp001').status, 'disputed', '이의 건은 올리지 않는다');
    // 이미 있는 묶음을 다시 부르면 promote도 하지 않는다(묶음은 하나뿐)
    assert.equal(t.ops.createMonthlyBatch('admin-1', '2026-11', Date.parse('2026-12-20T00:00:00+09:00')).count, 1);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_ge4after01').status, 'submitted');
  } finally { t.done(); }
});

test('GE6: 계좌번호는 숫자로 시작 · 끝나고 숫자 6자리 이상(붙임표만 허용), 등록과 변경 모두 같은 규칙', () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    const reg = (accountNumber, alias) => t.ops.registerMentor('admin-1', { alias, field: 'general', careerSummary: '심사', realName: '실명', bank: '은행', accountNumber });
    const bads = ['------', '-123456', '123456-', '12-34', '12345', '1-2-3-4-5', '1--2--3', 'a123456', '１２３４５６', '123 456', '1'.repeat(31), '', 123456];
    for (const [i, bad] of bads.entries()) {
      assert.throws(() => reg(bad, 'bad' + i), e => e.status === 400 && e.code === 'VALUE', 'register ' + JSON.stringify(bad));
      assert.throws(() => t.ops.updateMentor('admin-1', m.mentorId, { action: 'payout', bank: '신한', accountNumber: bad }), e => e.status === 400 && e.code === 'VALUE', 'payout ' + JSON.stringify(bad));
    }
    assert.equal(t.store.decrypt(t.store.get(t.ops.kinds.mentor, m.mentorId).sealed).accountNumber, '123456-01-234567', '거절된 변경은 계좌를 바꾸지 않는다');
    for (const [i, good] of ['123456', '1-23456', '110-123-456789', '1'.repeat(30)].entries()) assert.equal(reg(good, 'good' + i).active, false, good);
    assert.equal(t.ops.updateMentor('admin-1', m.mentorId, { action: 'payout', bank: '신한', accountNumber: '1-23456' }).account, '****3456');
  } finally { t.done(); }
});

test('GE7: 재개 기준은 재개 시각과 마지막 평가 시각 가운데 늦은 쪽. 재개 뒤 도착한 재개 전 저평점은 다시 정지시키지 않는다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    let n = 0;
    const rate = (stars, at) => t.ops.recordLedgerEvent(ev('ge7-' + (n++), 'rated', at, { mentorId: m.mentorId, stars }));
    rate(1, t0 + 1000); rate(1, t0 + 2000); rate(1, t0 + 3000);
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).assignmentPaused, true);
    t.clock.t = t0 + 10 * DAY_MS;
    const back = t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).ratingResetAt, new Date(t.clock.t).toISOString(), '마지막 평가(t0+3초)가 아니라 재개 시각');
    assert.equal(back.assignmentPaused, false);
    // 재개 전(t0+5일)에 매겨졌지만 재개 뒤에 도착한 저평점 셋
    rate(1, t0 + 5 * DAY_MS); rate(2, t0 + 5 * DAY_MS + 1); rate(3, t0 + 5 * DAY_MS + 2);
    let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, false, '옛 평가로 다시 멈추지 않는다'); assert.equal(row.lowRatingStreak, 0);
    // 재개 뒤의 평가는 센다
    rate(1, t.clock.t + 1); rate(1, t.clock.t + 2); rate(1, t.clock.t + 3);
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, true); assert.equal(row.lowRatingStreak, 3);
    // 마지막 평가 시각이 재개 시각보다 늦으면(시계 어긋남) 그 시각이 기준
    t.ops.applyRating(m.mentorId, 5, t.clock.t + DAY_MS);
    t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).ratingResetAt, new Date(t.clock.t + DAY_MS).toISOString());
  } finally { t.done(); }
});

test('CE3: 자동 정지 때 정지를 부른 세 번째 저평점 시각을 pausedAt에 적고, 그 뒤 고평점으로는 풀지 않으며, 연속을 실제로 끊은 옛 고평점만 푼다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    let n = 0;
    const rate = (stars, at) => t.ops.recordLedgerEvent(ev('ce3-' + (n++), 'rated', at, { mentorId: m.mentorId, stars }));
    const row = () => t.store.get(t.ops.kinds.mentor, m.mentorId);
    rate(2, t0 + 1000); rate(1, t0 + 3000); rate(3, t0 + 2000); // 도착 순서와 달리 세 번째(시간순)는 t0+3000
    assert.equal(row().pausedBy, 'auto'); assert.equal(row().pausedAt, new Date(t0 + 3000).toISOString(), '정지를 부른 세 번째 저평점의 평가 시각');
    rate(5, t0 + 500); // 연속 구간보다 앞선 옛 고평점: 연속은 그대로 셋
    assert.equal(row().assignmentPaused, true, '연속을 끊지 못한 옛 고평점으로는 풀지 않는다');
    rate(5, t0 + 4000); rate(5, t0 + 5000); // 정지 뒤의 고평점
    assert.equal(row().assignmentPaused, true, '정지 뒤 고평점은 운영자 검토 몫'); assert.equal(row().pausedBy, 'auto'); assert.equal(row().reviewFlag, 'LOW_RATING_STREAK');
    assert.equal(row().lowRatingStreak, 0);
    assert.ok(!t.store.all(t.ops.kinds.audit).some(a => a.action === 'mentor-auto-resume'));
    rate(5, t0 + 200); // 정지 뒤 고평점으로 지금 연속이 0이어도, 정지 구간보다 앞선 옛 고평점은 그 3연속을 끊지 못한다
    assert.equal(row().assignmentPaused, true, '연속 구간 밖의 옛 고평점으로는 풀지 않는다');
    rate(4, t0 + 2500); // 늦게 도착한 옛 고평점이 2(t1) · 3(t2) · [4] · 1(t3)으로 연속을 실제로 끊는다
    assert.equal(row().assignmentPaused, false); assert.equal(row().pausedBy, null); assert.equal(row().pausedAt, null); assert.equal(row().reviewFlag, null);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'mentor-auto-resume'));
  } finally { t.done(); }
});

test('GE9: 본문 한도 — content-length가 넘으면 읽기 전에, 흘려 보내다 넘으면 나머지를 비우고 413 TOO_LARGE를 깔끔히 답한다', async () => {
  const t = setup();
  try {
    readyMentor(t);
    const declared = await call(t.ops, 'POST', '/api/mentor-portal/nda', { body: { version: SOLIO_MENTOR_SETTINGS.ndaVersion, agree: true }, headers: { origin: ORIGIN, 'x-csrf-token': 'cust-csrf', 'content-length': '100000' } });
    assert.equal(declared.status, 413); assert.deepEqual(declared.json, { ok: false, code: 'TOO_LARGE' });
    // 선언 없이 여러 덩이로 1KB 한도를 넘긴다: 413이고, 요청 스트림은 끝까지 비워진다(연결이 엉키지 않게)
    const chunks = Array.from({ length: 40 }, () => Buffer.from('x'.repeat(100)));
    const streamed = await call(t.ops, 'POST', '/api/mentor-portal/nda', { chunks, headers: { origin: ORIGIN, 'x-csrf-token': 'cust-csrf', 'content-type': 'application/json' } });
    assert.equal(streamed.status, 413); assert.equal(streamed.json.code, 'TOO_LARGE');
    for (let i = 0; i < 20 && !streamed.req.readableEnded; i += 1) await new Promise(r => setImmediate(r));
    assert.equal(streamed.req.readableEnded, true, '나머지 본문을 끝까지 비웠다');
    assert.equal(streamed.req.destroyed && !streamed.req.readableEnded, false);
    assert.equal(t.store.all(t.ops.kinds.mentor)[0].ndaVersion, SOLIO_MENTOR_SETTINGS.ndaVersion, '큰 본문은 아무것도 바꾸지 않는다(원래 서약 그대로)');
    // Outbox(16KB)도 같다
    const big = await call(t.ops, 'POST', '/api/admin/solio-mentor/outbox', { raw: 'x', headers: { 'content-type': 'application/json', 'content-length': String(17 * 1024) } });
    assert.equal(big.status, 413);
  } finally { t.done(); }
});

test('GE10: 관문 응답은 평범한 객체이면서 ok: true일 때만 받는다([] · {} · ok 없음 · ok:"true"는 502)', async () => {
  const env = { SOLIO_MENTOR_FUNCTIONS_URL: 'https://fn.example.test', SOLIO_MENTOR_GATEWAY_SECRET: 'g'.repeat(40), SOLIO_MENTOR_OPS_URL: 'https://fn.example.test/ops', SOLIO_MENTOR_OPS_KEY: 'k'.repeat(40) };
  const gwWith = body => createMentorGateway({ env, fetchImpl: async () => ({ ok: true, status: 200, text: async () => body }) });
  for (const body of ['[]', '{}', '{"packet":"p"}', '{"ok":"true"}', '{"ok":1}', 'null', '"ok"', 'true', '[{"ok":true}]', '']) {
    await assert.rejects(() => gwWith(body)('get-mentor-packet', {}), e => e.status === 502 && e.code === 'UPSTREAM', '관문 ' + body);
    await assert.rejects(() => gwWith(body)('mentor-admin-queue', {}), e => e.status === 502, '운영 ' + body);
  }
  assert.equal((await gwWith('{"ok":true,"packet":"p"}')('get-mentor-packet', {})).packet, 'p');
});

test('CE5 · CF4: 멘토 수락은 { ok, state }만 내고, 운영자 길은 직원 회원 POST · 무세션을 거절하며 묶음 · 지급 표 · 지급 · 이의를 HTTP로 처리한다', async () => {
  let acceptReply = { ok: true, state: 'accepted', requestId: REQ, requesterId: OTHER_SYNK, title: '숨길 제목' };
  const t = setup({ gatewayImpl: async fn => (fn === 'mentor-accept' ? acceptReply : { ok: true }) });
  try {
    const m = readyMentor(t);
    const acc = await mentorPost(t.ops, '/api/mentor-portal/accept', { requestId: REQ });
    assert.deepEqual(acc.json, { ok: true, state: 'accepted' }, 'CE5: Supabase가 덧붙인 칸은 흘리지 않는다');
    acceptReply = { ok: true };
    assert.deepEqual((await mentorPost(t.ops, '/api/mentor-portal/accept', { requestId: REQ })).json, { ok: true, state: 'assigned' });
    // CF4: 직원(회원) 세션은 POST도 거절, 아무것도 만들지 않는다
    t.setStaff(STAFF);
    const memberPost = await adminPost(t.ops, '/api/admin/solio-mentor/mentors', { ...PORTAL_REG, alias: '회원이만든멘토', synkUserId: OTHER_SYNK });
    assert.equal(memberPost.status, 403); assert.equal(memberPost.json.code, 'ADMIN_ONLY');
    assert.ok(!t.store.all(t.ops.kinds.mentor).some(x => x.alias === '회원이만든멘토'));
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/batches', { month: '2026-11' })).status, 403);
    assert.equal((await call(t.ops, 'GET', '/api/admin/solio-mentor/batches/mb-2026-12/payout')).status, 403, '회원은 지급 표를 못 본다');
    t.setStaff(null);
    for (const [method, path, body] of [['GET', '/api/admin/solio-mentor/mentors'], ['GET', '/api/admin/solio-mentor/ledger'], ['POST', '/api/admin/solio-mentor/promote', {}], ['POST', '/api/admin/solio-mentor/batches', { month: '2026-11' }]]) {
      const r = method === 'GET' ? await call(t.ops, method, path) : await adminPost(t.ops, path, body);
      assert.equal(r.status, 403, '무세션 ' + path); assert.equal(r.json.code, 'ADMIN_ONLY');
    }
    t.setStaff(ADMIN);
    // HTTP 묶음 → 지급 표 → 지급 → 두 번째 지급 409, 이의 풀기
    const t0 = t.clock.t;
    for (const ref of ['sr_cf4pay0001', 'sr_cf4disp001']) {
      t.ops.recordLedgerEvent(ev('a-' + ref, 'assigned', t0, { settlementRef: ref, mentorId: m.mentorId }));
      t.ops.recordLedgerEvent(ev('s-' + ref, 'submitted', t0, { settlementRef: ref }));
    }
    t.ops.recordLedgerEvent(ev('d-cf4', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_cf4disp001' }));
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/batches', { month: '2026-12' })).json.code, 'TOO_EARLY');
    t.clock.t = Date.parse('2027-01-10T00:00:00+09:00');
    const made = await adminPost(t.ops, '/api/admin/solio-mentor/batches', { month: '2026-12' });
    assert.equal(made.status, 200); assert.deepEqual(made.json.refs, ['sr_cf4pay0001']); assert.equal(made.json.status, 'open');
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/batches', { month: '2026-12', extra: 1 })).status, 400);
    const listed = await call(t.ops, 'GET', '/api/admin/solio-mentor/batches');
    assert.deepEqual(listed.json.batches.map(b => b.batchId), ['mb-2026-12']);
    const sheet = await call(t.ops, 'GET', '/api/admin/solio-mentor/batches/mb-2026-12/payout');
    assert.equal(sheet.status, 200); assert.equal(sheet.head['Cache-Control'], 'no-store, private');
    assert.deepEqual(sheet.json.rows.map(r => [r.alias, r.accountNumber, r.payoutKrw]), [['새벽멘토', '123456-01-234567', 34300]]);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-payout-view' && a.actorId === 'admin-1'));
    assert.equal((await call(t.ops, 'GET', '/api/admin/solio-mentor/batches/mb-2099-01/payout')).status, 404);
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/batches/mb-2026-12/paid', {})).json.code, 'STALE_PAYOUT_SHEET', '6차 GA14: 지급 표를 연 묶음은 해시 필수');
    const paid = await adminPost(t.ops, '/api/admin/solio-mentor/batches/mb-2026-12/paid', { expectedSheetHash: sheet.json.sheetHash });
    assert.equal(paid.status, 200); assert.equal(paid.json.status, 'paid');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_cf4pay0001').status, 'paid');
    const again = await adminPost(t.ops, '/api/admin/solio-mentor/batches/mb-2026-12/paid', {});
    assert.equal(again.status, 409); assert.equal(again.json.code, 'ALREADY_PAID');
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/disputes/sr_cf4disp001', { outcome: 'maybe' })).status, 400);
    const resolved = await adminPost(t.ops, '/api/admin/solio-mentor/disputes/sr_cf4disp001', { outcome: 'refund' });
    assert.equal(resolved.status, 200); assert.equal(resolved.json.status, 'refund_pending');
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/disputes/sr_cf4disp001', { outcome: 'accept' })).json.code, 'NOT_DISPUTED');
    // CSRF 없는 지급은 거절
    assert.equal((await call(t.ops, 'POST', '/api/admin/solio-mentor/batches/mb-2026-12/paid', { body: {}, headers: { origin: ORIGIN } })).json.code, 'CSRF');
  } finally { t.done(); }
});

test('CF5: 서약은 agree: true와 현재 판만 받는다. agree:false · 누락 · 옛 판 · 덧붙인 칸은 400이고 아무것도 적지 않는다', async () => {
  const t = setup();
  try {
    t.setStaff(null);
    const m = t.ops.registerMentor('admin-1', { ...PORTAL_REG });
    const V = SOLIO_MENTOR_SETTINGS.ndaVersion;
    for (const body of [{ version: V, agree: false }, { version: V }, { agree: true }, { version: 'mentor-nda-v0-20261101', agree: true }, { version: V, agree: 'true' }, { version: V, agree: 1 },
      { version: V, agree: true, signedAt: '2020-01-01' }, [V, true], null]) {
      const r = await mentorPost(t.ops, '/api/mentor-portal/nda', body);
      assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.code, 'VALUE');
    }
    const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.ndaVersion, null); assert.equal(row.ndaSignedAt, null);
    assert.ok(!t.store.all(t.ops.kinds.audit).some(a => a.action === 'nda-sign'), '서약 감사도 없다');
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/nda', { version: V, agree: true })).status, 200);
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).ndaVersion, V);
  } finally { t.done(); }
});

test('CE6: 예상치 못한 500은 오류 이름과 코드만 기록하고, 메시지 · 스택(의뢰 내용 · 계좌)은 기록하지도 응답하지도 않는다', async () => {
  const logs = [];
  const t = setup({ log: (...a) => logs.push(a.join(' ')), gatewayImpl: async fn => { if (fn === 'mentor-assignments') throw Object.assign(new TypeError('김실명 123456-01-234567 의뢰 본문'), { code: 'ERR_BROKEN' }); return { ok: true }; } });
  try {
    readyMentor(t);
    const r = await call(t.ops, 'GET', '/api/mentor-portal/assignments');
    assert.equal(r.status, 500); assert.deepEqual(r.json, { ok: false, code: 'INTERNAL' });
    assert.equal(logs.length, 1);
    assert.match(logs[0], /TypeError/); assert.match(logs[0], /ERR_BROKEN/);
    assert.doesNotMatch(logs[0] + r.text, /김실명|123456|의뢰 본문/);
    // 예상한 거절(4xx · MentorFault)은 기록하지 않는다
    assert.equal((await call(t.ops, 'GET', '/api/mentor-portal/nope')).status, 404);
    assert.equal(logs.length, 1);
  } finally { t.done(); }
});

test('CE8: 관문 설명 주석이 실제 GATEWAY_FNS 4종 · OPS_ACTIONS 4종과 같다', () => {
  const src = readFileSync(join(HERE, 'solio-mentor-ops.mjs'), 'utf8');
  const list = name => JSON.parse(new RegExp(`const ${name} = Object\\.freeze\\((\\[[^\\]]*\\])\\)`).exec(src)[1].replace(/'/g, '"'));
  const fns = list('GATEWAY_FNS'), ops = list('OPS_ACTIONS');
  assert.deepEqual(fns, ['get-mentor-packet', 'mentor-submit', 'mentor-accept', 'community-diagnostics-ops']);
  assert.deepEqual(ops, ['assign', 'mentor-admin-queue', 'mentor-assignments', 'profile_upsert']);
  const comment = /\/\* Supabase[\s\S]*?\*\//.exec(src)[0];
  assert.match(comment, new RegExp(`GATEWAY_FNS ${fns.length}종`)); assert.match(comment, new RegExp(`OPS_ACTIONS ${ops.length}종`));
  assert.match(comment, new RegExp(`GATEWAY_FNS: ${fns.join(' · ')}`)); assert.match(comment, new RegExp(`OPS_ACTIONS: ${ops.join(' · ')}`));
});

// ───────────── 멘토 화면 2차(가짜 DOM) ─────────────
const PAGE_ROUTES = (extra = {}) => async (path, body) => {
  if (path === '/api/customer/me') return extra.auth ? extra.auth() : AUTH();
  if (path === '/api/mentor-portal/me') return ME();
  if (path === '/api/mentor-portal/assignments') return extra.assignments ? extra.assignments() : okReply({ assignments: [{ requestId: REQ, state: 'accepted' }, { requestId: REQ_B, state: 'accepted' }] });
  if (path === '/api/mentor-portal/packet') return PACKET(body.requestId === REQ ? '의뢰A' : '의뢰B');
  if (path === '/api/mentor-portal/submit' && extra.submit) return extra.submit(body);
  if (path === '/api/mentor-portal/accept' && extra.accept) return extra.accept(body);
  return { status: 404, data: {} };
};
const openButtons = page => [...page.main.walk()].filter(n => n.tagName === 'BUTTON' && n.textContent === '열기');

test('CE7 · GF12: 내는 중에는 제출 단추가 잠기고(가짜 누르기도 무시), 두 번 보내도 요청은 하나. 실패하면 다시 풀린다', async () => {
  let release;
  const page = fakePage(PAGE_ROUTES({ submit: () => new Promise(r => { release = r; }) }));
  await page.flush();
  await page.click(openButtons(page)[0]);
  fillForm(page, '72');
  const send = page.button('피드백 내기');
  assert.equal(send.disabled, false);
  await page.click(send);
  assert.equal(send.disabled, true, '내는 중 잠김');
  await page.click(send); // GF12: 잠긴 단추 누르기는 무시
  page.dispatchSubmit(page.find(n => n.tagName === 'FORM')); await page.flush(); // 엔터 등 다른 길로 들어온 제출도 막힌다
  assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').length, 1, '요청은 하나');
  release({ status: 422, data: { ok: false, code: 'SUMMARY' } }); await page.flush();
  assert.equal(send.disabled, false, '양식 오류면 다시 낼 수 있다');
  assert.equal(page.byId('mr-sum').value, '총평', '쓰던 글 그대로');
  await page.click(send);
  assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').length, 2);
});

test('GE8: 제출 · 수락의 늦은 응답이 그 사이 연 다른 의뢰 화면을 덮지 않는다', async () => {
  let releaseSubmit, releaseAccept;
  const page = fakePage(PAGE_ROUTES({
    assignments: () => okReply({ assignments: [{ requestId: REQ, state: 'accepted' }, { requestId: REQ_B, state: 'accepted' }, { requestId: '77777777-7777-4777-8777-777777777777', state: 'offered' }] }),
    submit: () => new Promise(r => { releaseSubmit = r; }), accept: () => new Promise(r => { releaseAccept = r; }) }));
  await page.flush();
  // A를 내는 사이 목록으로 가서 B를 연다 → A의 늦은 CANCELLED가 B를 걷지 않는다
  await page.click(openButtons(page)[0]);
  fillForm(page, '72'); await page.click(page.button('피드백 내기'));
  await page.click(page.button('목록으로'));
  await page.click(openButtons(page)[1]);
  page.byId('mr-sum').value = 'B 작성 중';
  releaseSubmit({ status: 409, data: { ok: false, code: 'CANCELLED' } }); await page.flush();
  assert.match(page.text(), /의뢰B/); assert.doesNotMatch(page.text(), /취소된 의뢰/);
  assert.ok(page.find(n => n.tagName === 'FORM')); assert.equal(page.byId('mr-sum').value, 'B 작성 중');
  // 성공 응답도 마찬가지(「피드백을 냈습니다」로 바꾸지 않는다)
  await page.click(page.button('목록으로'));
  await page.click(openButtons(page)[0]);
  fillForm(page, '72'); await page.click(page.button('피드백 내기'));
  await page.click(page.button('목록으로'));
  await page.click(openButtons(page)[1]);
  releaseSubmit({ status: 200, data: { ok: true } }); await page.flush();
  assert.match(page.text(), /의뢰B/); assert.doesNotMatch(page.text(), /피드백을 냈습니다/);
  // 수락을 누르고 기다리는 사이 B를 열면, 늦은 수락 응답이 목록으로 덮지 않는다
  await page.click(page.button('목록으로'));
  void page.click(page.button('수락하기')); await page.flush(); // 수락 응답은 아직 오지 않는다
  await page.click(openButtons(page)[1]);
  const before = page.sent.filter(s => s.path === '/api/mentor-portal/assignments').length;
  releaseAccept({ status: 200, data: { ok: true, state: 'accepted' } }); await page.flush();
  assert.match(page.text(), /의뢰B/); assert.ok(page.find(n => n.tagName === 'FORM'));
  assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/assignments').length, before, '목록을 다시 부르지 않는다');
});

test('GF11 · CE4: 가짜 서버가 X-CSRF-Token을 대 보고, 낡은 토큰의 403 CSRF는 자료와 쓰던 양식을 걷지 않는다', async () => {
  // 화면이 받은 토큰은 c1. 자료를 연 뒤 서버 쪽 세션 토큰이 바뀐(만료 · 재발급) 상황을 흉내 낸다
  let serverToken = 'c1';
  const page = fakePage(PAGE_ROUTES({ submit: () => okReply({ ok: true }), auth: () => okReply({ authenticated: true, csrfToken: serverToken }) }), { csrf: () => serverToken });
  await page.flush();
  await page.click(openButtons(page)[0]);
  assert.match(page.text(), /의뢰A/, '맞는 토큰으로 연다');
  assert.equal(page.sent.find(s => s.path === '/api/mentor-portal/packet').headers['X-CSRF-Token'], 'c1');
  serverToken = 'rotated';
  fillForm(page, '72'); await page.click(page.button('피드백 내기'));
  const sub = page.sent.find(s => s.path === '/api/mentor-portal/submit');
  assert.equal(sub.headers['X-CSRF-Token'], 'c1', '화면은 /api/customer/me가 준 토큰을 실어 보내고, 가짜 서버가 바뀐 토큰과 대 보고 403 CSRF');
  // GF3 · CF1: 403 CSRF 뒤 화면이 /api/customer/me로 새 토큰을 받아 두고 다시 누르라고 안내한다
  assert.match(page.text(), /보안 확인을 갱신했습니다/);
  assert.ok(page.find(n => n.tagName === 'FORM'), '양식이 남는다'); assert.equal(page.byId('mr-sum').value, '총평');
  assert.equal(page.button('피드백 내기').disabled, false, '다시 낼 수 있다');
  await page.click(page.button('피드백 내기'));
  const subs = page.sent.filter(s => s.path === '/api/mentor-portal/submit');
  assert.equal(subs.length, 2); assert.equal(subs[1].headers['X-CSRF-Token'], 'rotated', '새 토큰으로 다시 보낸다');
  assert.match(page.text(), /피드백을 냈습니다/, '다시 누르면 바로 통한다');
  // 맞는 토큰이면 같은 가짜 서버가 통과시킨다
  const good = fakePage(PAGE_ROUTES({ submit: () => okReply({ ok: true }) }));
  await good.flush();
  await good.click(openButtons(good)[0]);
  fillForm(good, '72'); await good.click(good.button('피드백 내기'));
  assert.ok(good.sent.filter(s => s.method === 'POST').every(s => s.headers['X-CSRF-Token'] === 'c1' && s.headers['Content-Type'] === 'application/json'));
  assert.match(good.text(), /피드백을 냈습니다/);
});

test('GF10 · GE11: 화면도 CR 줄바꿈과 제어 문자를 직접 거절하고 서버로 보내지 않는다', async () => {
  const page = fakePage(PAGE_ROUTES({ submit: () => okReply({ ok: true }) }));
  await page.flush();
  await page.click(openButtons(page)[0]);
  const submits = () => page.sent.filter(s => s.path === '/api/mentor-portal/submit').length;
  const cases = [['mr-sum', '첫 줄\r둘째 줄', /한 줄 총평을 120자 안의 한 줄로/], ['mr-sum', '첫 줄\r\n둘째 줄', /한 줄 총평을/], ['mr-is1', '시장\r성', /보완점 세 칸/],
    ['mr-s0', '강점\u0007', /특수 문자/], ['mr-reason', '까닭\u001b[0m', /특수 문자/], ['mr-id2', '방향\u007f', /특수 문자/], ['mr-sum', '총평\u0000', /특수 문자/]];
  for (const [id, value, notice] of cases) {
    fillForm(page, '72'); page.byId(id).value = value;
    await page.click(page.button('피드백 내기'));
    assert.equal(submits(), 0, JSON.stringify(value));
    assert.match(page.find(n => n.tagName === 'FORM').children.at(-1).textContent, notice, JSON.stringify(value));
  }
  // 줄바꿈 · 탭은 여러 줄 칸에서 허용
  fillForm(page, '72'); page.byId('mr-s0').value = '첫 줄\n\t둘째 줄';
  await page.click(page.button('피드백 내기'));
  assert.equal(submits(), 1);
});

test('GF5(2차): 인쇄 막기 — Ctrl/⌘+P · S는 preventDefault되고, 인쇄 숨김 규칙이 실제 본문 칸(#mr-main.mr-main)을 가리킨다. 자료 복사는 막고 입력칸은 둔다', async () => {
  const page = fakePage(PAGE_ROUTES());
  await page.flush();
  await page.click(openButtons(page)[0]);
  for (const init of [{ ctrlKey: true, key: 'p' }, { metaKey: true, key: 'P' }, { ctrlKey: true, key: 's' }]) assert.equal(page.fire('keydown', init), true, JSON.stringify(init));
  assert.equal(page.fire('keydown', { key: 'p' }), false, '그냥 p는 막지 않는다');
  const packet = page.find(n => n.className.includes('mr-packet'));
  assert.ok(packet && [...page.main.walk()].includes(packet), '자료 카드는 본문 칸 안에 있다');
  const inPacket = page.find(n => n.tagName === 'P', packet);
  assert.equal(page.fire('copy', { target: inPacket }), true, '자료 복사는 막는다');
  assert.equal(page.fire('contextmenu', { target: inPacket }), true);
  assert.equal(page.fire('copy', { target: page.byId('mr-sum') }), false, '입력칸 복사는 둔다');
  // CSS 인쇄 규칙의 선택자가 실제 화면 구조(HTML의 본문 칸)를 가리킨다
  const css = readFileSync(join(HERE, 'public/mentor-review.css'), 'utf8'), html = readFileSync(join(HERE, 'public/mentor-review.html'), 'utf8');
  const sel = /@media print\{([^{}]+)\{display:none!important\}\}/.exec(css)[1].split(',').map(x => x.trim());
  assert.ok(sel.includes('body') && sel.includes('.mr-main') && sel.includes('.mr-packet'), sel.join(','));
  assert.match(html, /<main id="mr-main" class="mr-main"/, 'HTML 본문 칸이 .mr-main');
  assert.equal(page.main.className, 'mr-main'); assert.ok(packet.className.split(' ').includes('mr-packet'));
});

// ───────────── 3차 교차 검수(GF2~GF5 · GF8~GF10 · CF1 · GG1~GG9 · CG1) 회귀 시험 ─────────────
const pageWithSubmit = (submit, extra = {}) => fakePage(PAGE_ROUTES({ submit, ...extra }));

test('GF2(3차): 제출이 NDA_REQUIRED · FORBIDDEN이면 가림을 푼 자료와 양식을 즉시 걷는다(SIGN_IN_REQUIRED는 r4 GA28 시험)', async () => {
  for (const [status, code] of [[403, 'NDA_REQUIRED'], [403, 'FORBIDDEN']]) {
    const page = pageWithSubmit(() => ({ status, data: { ok: false, code } }));
    await page.flush();
    await page.click(openButtons(page)[0]);
    assert.match(page.text(), /연락처 의뢰A/);
    fillForm(page, '72'); await page.click(page.button('피드백 내기'));
    assert.doesNotMatch(page.text(), /의뢰A|연락처/, code);
    assert.equal(page.find(n => n.tagName === 'FORM'), null, code);
    assert.ok(page.button('목록으로'));
  }
});

test('GF3 · CF1(3차): 403 CSRF 뒤 토큰 갱신이 실패하면 양식은 남기고 만료 안내를 한다', async () => {
  let authFails = false;
  const page = fakePage(PAGE_ROUTES({ submit: () => okReply({ ok: true }), auth: () => (authFails ? { status: 503, data: { ok: false, code: 'TEMPORARY_UNAVAILABLE' } } : AUTH()) }), { csrf: () => (authFails ? 'rotated' : 'c1') });
  await page.flush();
  await page.click(openButtons(page)[0]);
  authFails = true;
  fillForm(page, '72'); await page.click(page.button('피드백 내기'));
  assert.match(page.text(), /보안 확인이 만료/);
  assert.ok(page.find(n => n.tagName === 'FORM')); assert.equal(page.byId('mr-sum').value, '총평');
  assert.equal(page.button('피드백 내기').disabled, false);
});

test('GF4(3차): 「목록으로」를 누르면 제출 단추가 바로 잠기고, 겹친 제출 응답이 목록을 덮지 않으며 옛 양식은 더 내지 않는다', async () => {
  let release;
  const page = pageWithSubmit(() => new Promise(r => { release = r; }));
  await page.flush();
  await page.click(openButtons(page)[0]);
  fillForm(page, '72');
  const send = page.button('피드백 내기'), formNode = page.find(n => n.tagName === 'FORM');
  await page.click(send);
  await page.click(page.button('목록으로'));
  assert.equal(send.disabled, true, '목록으로 누르면 잠긴 채');
  release({ status: 200, data: { ok: true } }); await page.flush();
  assert.doesNotMatch(page.text(), /피드백을 냈습니다/, '늦은 성공 응답이 목록을 덮지 않는다');
  assert.equal(openButtons(page).length, 2, '목록 그대로');
  // 떨어져 나간 옛 양식으로 들어온 제출(엔터 등)은 보내지 않는다
  const before = page.sent.filter(s => s.path === '/api/mentor-portal/submit').length;
  for (const f of formNode.listeners.submit) await f({ preventDefault() {} });
  await page.flush();
  assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').length, before);
  // 제출 전에 목록으로 가도 단추는 잠긴다
  await page.click(openButtons(page)[1]);
  const send2 = page.button('피드백 내기');
  await page.click(page.button('목록으로'));
  assert.equal(send2.disabled, true);
});

test('GF5(3차): 수락 둘이 겹쳐도 목록 화면이면 두 번째 수락 뒤 최신 목록을 다시 받는다', async () => {
  const releases = [];
  let accepted = new Set();
  const A = '77777777-7777-4777-8777-777777777777', B = '88888888-8888-4888-8888-888888888888';
  const page = fakePage(PAGE_ROUTES({
    assignments: () => okReply({ assignments: [A, B].map(id => ({ requestId: id, state: accepted.has(id) ? 'accepted' : 'offered' })) }),
    accept: body => new Promise(r => releases.push(() => { accepted.add(body.requestId); r(okReply({ ok: true, state: 'accepted' })); })) }));
  await page.flush();
  const accepts = [...page.main.walk()].filter(n => n.tagName === 'BUTTON' && n.textContent === '수락하기');
  assert.equal(accepts.length, 2);
  void page.click(accepts[0]); void page.click(accepts[1]); await page.flush();
  releases[0](); await page.flush();
  releases[1](); await page.flush();
  assert.equal([...page.main.walk()].filter(n => n.tagName === 'BUTTON' && n.textContent === '수락하기').length, 0, '두 수락 모두 반영된 최신 목록');
  assert.equal(openButtons(page).length, 2);
});

test('GF8(3차): 200이어도 HTML · null · [] · ok:false 응답은 제출 성공으로 보지 않고 양식을 남긴다', async () => {
  for (const reply of [{ status: 200, html: true }, { status: 200, data: null }, { status: 200, data: [] }, { status: 200, data: { ok: false, code: 'LATE' } }]) {
    const page = pageWithSubmit(() => reply);
    await page.flush();
    await page.click(openButtons(page)[0]);
    fillForm(page, '72'); await page.click(page.button('피드백 내기'));
    assert.doesNotMatch(page.text(), /피드백을 냈습니다/, JSON.stringify(reply));
    assert.ok(page.find(n => n.tagName === 'FORM'), JSON.stringify(reply));
    assert.equal(page.button('피드백 내기').disabled, false, '다시 낼 수 있다');
  }
});

test('GF9 · GF10(3차): 지원 환경이면 fetch에 30초 시간 제한 신호를 달고, 워터마크 타일은 창 넓이에 비례해 늘어난다', async () => {
  const timeouts = [];
  const AbortSignal = { timeout: ms => { timeouts.push(ms); return { aborted: false, ms }; } };
  const page = fakePage(PAGE_ROUTES(), { globals: { AbortSignal, innerWidth: 3840, innerHeight: 2160 } });
  await page.flush();
  assert.ok(page.sent.length > 0 && page.sent.every(s => s.signal && s.signal.ms === 30000));
  assert.ok(timeouts.every(ms => ms === 30000));
  assert.equal(page.mark.children.length, Math.ceil((3840 * 2160) / 30000), '4K 화면은 120개보다 많이 깐다');
  const small = fakePage(PAGE_ROUTES(), { globals: { innerWidth: 800, innerHeight: 600 } });
  await small.flush();
  assert.equal(small.mark.children.length, 120, '작은 화면도 최소 120개');
  assert.ok(small.sent.every(s => s.signal === undefined), 'AbortSignal.timeout이 없으면 신호 없이 보낸다');
});

function batchedRef(t, m, ref, t0) {
  t.ops.recordLedgerEvent(ev('a-' + ref, 'assigned', t0, { settlementRef: ref, mentorId: m.mentorId }));
  t.ops.recordLedgerEvent(ev('s-' + ref, 'submitted', t0, { settlementRef: ref }));
}

test('GG1 · GG2 · GA29: open 묶음에 든 accepted 줄에 이의 · 환불이 오면 묶음 합계에서 빼고 풀어 옮긴다. 지급된 묶음은 paid 불변 + 음수 조정 항목 + 감사', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    for (const ref of ['sr_gg1disp001', 'sr_gg1refd001', 'sr_gg1keep001', 'sr_gg1nobt001']) batchedRef(t, m, ref, t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    assert.equal(b.count, 4);
    // 이의 기간(7일) 안에 접수된 늦은 이의
    t.store.put(t.ops.kinds.ledger, 'sr_gg1nobt001', { ...t.store.get(t.ops.kinds.ledger, 'sr_gg1nobt001'), batchId: null });
    const d = t.ops.recordLedgerEvent(ev('d-gg1', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_gg1disp001' }));
    assert.equal(d.result.status, 'disputed'); assert.equal(d.result.batchId, null);
    const r = t.ops.recordLedgerEvent(ev('r-gg1', 'refunded', t0 + 20 * DAY_MS, { settlementRef: 'sr_gg1refd001' }));
    assert.equal(r.result.status, 'refunded'); assert.equal(r.result.batchId, null);
    const nb = t.ops.recordLedgerEvent(ev('r-gg1nb', 'refunded', t0 + 20 * DAY_MS, { settlementRef: 'sr_gg1nobt001' }));
    assert.equal(nb.result.status, 'refunded', '묶음 없는 accepted도 refunded로 간다');
    const after = t.store.get(t.ops.kinds.batch, b.batchId);
    // sr_gg1nobt001은 시험에서 batchId만 지워 둔 줄이라 묶음 refs에는 남는다(묶음 쪽 장부는 GG2 풀기 대상이 아니다)
    assert.deepEqual([...after.refs].sort(), ['sr_gg1keep001', 'sr_gg1nobt001']);
    const left = after.refs.length;
    assert.equal(after.count, left);
    assert.equal(after.totalAmountKrw, left * SOLIO_MENTOR_SETTINGS.amountKrw); assert.equal(after.totalFeeKrw, left * SOLIO_MENTOR_SETTINGS.platformFeeKrw);
    assert.equal(after.totalPayoutKrw, left * SOLIO_MENTOR_SETTINGS.mentorPayoutKrw);
    assert.deepEqual(after.perMentor, [{ mentorId: m.mentorId, count: left, payoutKrw: left * SOLIO_MENTOR_SETTINGS.mentorPayoutKrw }]);
    // 지급 뒤에는 되돌리지 않는다
    t.ops.markBatchPaid('admin-1', b.batchId);
    const paidBatch = t.store.get(t.ops.kinds.batch, b.batchId);
    const out = t.ops.recordLedgerEvent(ev('r-gg1paid', 'refunded', t0 + 21 * DAY_MS, { settlementRef: 'sr_gg1keep001' }));
    assert.equal(out.result.status, 'paid'); assert.equal(out.result.adjustmentRecorded, true);
    assert.deepEqual(out.result.adjustment, { adjustmentId: 'sr_gg1keep001', settlementRef: 'sr_gg1keep001', batchId: b.batchId, mentorId: m.mentorId, eventType: 'refunded', eventTypes: ['refunded'],
      amountKrw: -SOLIO_MENTOR_SETTINGS.mentorPayoutKrw, status: 'pending_recovery', eventAt: new Date(t0 + 21 * DAY_MS).toISOString(), createdAt: new Date(t.clock.t).toISOString() });
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_gg1keep001').status, 'paid', 'paid 원장 줄은 그대로');
    assert.deepEqual(t.store.get(t.ops.kinds.batch, b.batchId), paidBatch, '지급된 묶음은 그대로');
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'ledger-refunded-after-paid' && a.target === 'sr_gg1keep001'), '감사 기록');
    assert.ok(t.store.get(t.ops.kinds.event, 'r-gg1paid'), '조정으로 처리한 이벤트는 처리됨으로 적는다');
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId), /ALREADY_PAID/, '지급된 묶음 두 번 지급은 여전히 409');
  } finally { t.done(); }
});

test('GG3: 수락 · 제출 본문을 읽는 사이, 배정 목록을 기다리는 사이 비활성화되면 403 NOT_ACTIVE이고 게이트웨이를 부르지 않는다(목록은 내지 않는다)', async () => {
  let hook = null;
  const calls = [];
  const t = setup({ gatewayImpl: async (fn, payload) => { calls.push(fn); if (fn === 'mentor-assignments' && hook) await hook(); if (fn === 'mentor-assignments') return { ok: true, assignments: [{ requestId: REQ, state: 'accepted' }] }; return { ok: true, state: 'accepted' }; } });
  try {
    const m = readyMentor(t);
    const slowBody = (body, during) => ({ raw: 'x', chunks: (async function* () { during(); yield Buffer.from(JSON.stringify(body)); })(), headers: { origin: ORIGIN, 'x-csrf-token': 'cust-csrf' } });
    for (const [path, body] of [['/api/mentor-portal/accept', { requestId: REQ }], ['/api/mentor-portal/submit', { requestId: REQ, feedback: FEEDBACK }]]) {
      const r = await call(t.ops, 'POST', path, slowBody(body, () => t.ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' })));
      assert.equal(r.status, 403, path); assert.equal(r.json.code, 'NOT_ACTIVE', path);
      t.ops.updateMentor('admin-1', m.mentorId, { action: 'activate' });
    }
    assert.ok(!calls.includes('mentor-accept') && !calls.includes('mentor-submit'), '게이트웨이를 부르지 않는다');
    hook = async () => { t.ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' }); };
    const list = await call(t.ops, 'GET', '/api/mentor-portal/assignments');
    assert.equal(list.status, 403); assert.equal(list.json.code, 'NOT_ACTIVE'); assert.ok(!list.text.includes(REQ));
  } finally { t.done(); }
});

test('GG4: 같은 멘토의 수동 배정과 운영자 정지는 줄을 선다. 정지는 배정이 끝난 뒤 적히고 Supabase 프로필을 곧바로 배정 불가로 맞춘다. 잠금 밖 변경은 409 + 재동기화', async () => {
  let releaseUpsert = null;
  const calls = [];
  const t = setup({ gatewayImpl: async (fn, payload) => {
    calls.push([fn, payload?.active]);
    if (fn === 'profile_upsert' && releaseUpsert === null && calls.filter(c => c[0] === 'profile_upsert').length === 1) await new Promise(r => { releaseUpsert = r; });
    if (fn === 'assign') return { ok: true, state: 'assigned', reassignCount: 0 };
    return { ok: true };
  } });
  try {
    const m = readyMentor(t);
    const assigning = adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId });
    await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
    const pausing = adminPost(t.ops, `/api/admin/solio-mentor/mentors/${m.mentorId}`, { action: 'pause' });
    await new Promise(r => setImmediate(r));
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).assignmentPaused, false, '배정이 끝날 때까지 정지는 기다린다');
    releaseUpsert();
    const [a, p] = await Promise.all([assigning, pausing]);
    assert.equal(a.status, 200); assert.equal(p.status, 200); assert.equal(p.json.assignmentPaused, true);
    assert.deepEqual(calls.map(c => c[0]), ['profile_upsert', 'assign', 'profile_upsert']);
    assert.equal(calls.at(-1)[1], false, '정지 뒤 프로필을 배정 불가로 맞춘다');
    // 잠금 밖(직접 호출)에서 assign 응답을 기다리는 사이 정지되면 409 + 재동기화
    t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    const t2calls = [];
    const t2 = setup({ gatewayImpl: async (fn, payload) => { t2calls.push([fn, payload?.active]); if (fn === 'assign') { t2.ops.updateMentor('admin-1', m2.mentorId, { action: 'deactivate' }); return { ok: true, state: 'assigned', reassignCount: 0 }; } return { ok: true }; } });
    const m2 = readyMentor(t2);
    try {
      const r = await adminPost(t2.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m2.mentorId });
      assert.equal(r.status, 409); assert.equal(r.json.code, 'NOT_ASSIGNABLE');
      assert.deepEqual(t2calls, [['profile_upsert', true], ['assign', undefined], ['profile_upsert', false]]);
      assert.ok(t2.store.all(t2.ops.kinds.audit).some(x => x.action === 'assign-revoked'));
    } finally { t2.done(); }
  } finally { t.done(); }
});

test('GG5: open 묶음 지급 표는 처음 연 운영자가 잡는다. 다른 운영자의 열람 · 지급 완료는 409 PAYOUT_LOCKED, 같은 운영자는 다시 열고 지급할 수 있다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    batchedRef(t, m, 'sr_gg5lock001', t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.clock.t = Date.parse('2027-01-10T01:00:00Z');
    const sheet = t.ops.payoutSheet('admin-1', b.batchId);
    assert.equal(sheet.rows[0].accountNumber, '123456-01-234567');
    const claimed = t.store.get(t.ops.kinds.batch, b.batchId);
    assert.equal(claimed.payoutClaimedBy, 'admin-1'); assert.equal(claimed.payoutClaimedAt, new Date(t.clock.t).toISOString());
    assert.throws(() => t.ops.payoutSheet('admin-2', b.batchId), /PAYOUT_LOCKED/);
    assert.equal(t.ops.payoutSheet('admin-1', b.batchId).rows.length, 1, '같은 운영자는 다시 연다');
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).payoutClaimedAt, claimed.payoutClaimedAt, '처음 잡은 시각 유지');
    assert.throws(() => t.ops.markBatchPaid('admin-2', b.batchId), /PAYOUT_LOCKED/);
    // HTTP로도 409
    t.setStaff({ id: 'admin-2', active: true, role: 'admin' });
    const r = await call(t.ops, 'GET', `/api/admin/solio-mentor/batches/${b.batchId}/payout`);
    assert.equal(r.status, 409); assert.equal(r.json.code, 'PAYOUT_LOCKED'); assert.ok(!r.text.includes('123456'));
    assert.equal(t.ops.markBatchPaid('admin-1', b.batchId, undefined, { expectedSheetHash: sheet.sheetHash }).status, 'paid');
    assert.equal(t.ops.payoutSheet('admin-2', b.batchId).status, 'paid', '지급 뒤 열람은 잠그지 않는다');
  } finally { t.done(); }
});

test('GG6: 저평점 셋 뒤 고평점이 1→2→4→3 순서로 뒤섞여 도착해도 1→2→3→4 순서처럼 자동 정지한다', () => {
  for (const order of [[0, 1, 2, 3], [0, 1, 3, 2], [3, 2, 1, 0]]) {
    const t = setup();
    try {
      const m = readyMentor(t), t0 = t.clock.t;
      const list = [[1, t0 + 1000], [2, t0 + 2000], [3, t0 + 3000], [5, t0 + 4000]];
      for (const i of order) t.ops.recordLedgerEvent(ev('gg6-' + i, 'rated', list[i][1], { mentorId: m.mentorId, stars: list[i][0] }));
      const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.assignmentPaused, true, order.join('')); assert.equal(row.pausedBy, 'auto');
      assert.equal(row.pausedAt, new Date(t0 + 3000).toISOString(), order.join(''));
      assert.equal(row.reviewFlag, 'LOW_RATING_STREAK');
    } finally { t.done(); }
  }
});

test('GG7 · GA10: 자동 정지 근거는 pauseEvidence에 고정하고, 200건 상한으로 정지 뒤 평점이 잘리면 늦은 고평점으로 풀지 않는다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    let n = 0;
    const rate = (stars, at) => t.ops.recordLedgerEvent(ev('gg7-' + (n++), 'rated', at, { mentorId: m.mentorId, stars }));
    rate(1, t0 + 1000); rate(1, t0 + 2000); rate(1, t0 + 3000);
    for (let i = 0; i < 250; i += 1) rate(5, t0 + 10000 + i);
    let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.ratingEvents.length, 200);
    assert.ok(row.ratingEvents.every(e => e.stars === 5), 'r4 GA10: 보관은 최신 200건뿐이고 새 평점을 밀어내지 않는다');
    assert.equal(row.ratingEvents.at(-1).at, new Date(t0 + 10249).toISOString());
    assert.deepEqual(row.pauseEvidence.map(e => e.stars), [1, 1, 1], '정지 근거 세 건은 따로 고정된다');
    assert.equal(row.ratingTruncated, true);
    assert.equal(row.assignmentPaused, true, '정지 뒤 고평점으로는 풀리지 않는다');
    rate(5, t0 + 2500);
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, true, '잘림이 있으면 다시 셀 수 없어 늦은 고평점으로 풀지 않는다(운영자 검토)'); assert.equal(row.pausedBy, 'auto');
    t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.ratingTruncated, false, '재개 때 잘림 표시를 끈다'); assert.deepEqual(row.pauseEvidence, []);
  } finally { t.done(); }
});

test('CG1: 대량 열람(RAPID_VIEWS)과 저평점(LOW_RATING_STREAK) 표시는 따로 남고, 저평점이 풀려도 대량 열람 경고는 지워지지 않는다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    for (let i = 0; i <= SOLIO_MENTOR_SETTINGS.rapidViews.count; i += 1) await mentorPost(t.ops, '/api/mentor-portal/packet', { requestId: REQ });
    let n = 0;
    const rate = (stars, at) => t.ops.recordLedgerEvent(ev('cg1-' + (n++), 'rated', at, { mentorId: m.mentorId, stars }));
    rate(1, t0 + 1000); rate(1, t0 + 2000); rate(1, t0 + 3000);
    let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.deepEqual(row.reviewFlags, ['RAPID_VIEWS', 'LOW_RATING_STREAK']); assert.equal(row.reviewFlag, 'RAPID_VIEWS');
    rate(5, t0 + 1500); // 자동 해제
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, false); assert.deepEqual(row.reviewFlags, ['RAPID_VIEWS'], '대량 열람 경고는 남는다');
    assert.deepEqual(t.ops.adminMentor(row).reviewFlags, ['RAPID_VIEWS']);
    rate(1, t0 + 5000); rate(1, t0 + 6000); rate(1, t0 + 7000);
    t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.deepEqual(row.reviewFlags, ['RAPID_VIEWS'], '운영자 재개도 저평점 표시만 걷는다'); assert.equal(row.reviewFlag, 'RAPID_VIEWS');
  } finally { t.done(); }
});

test('GG8: 이의 처리의 원장 옮김과 감사는 한 트랜잭션이라 감사 쓰기가 실패하면 원장도 disputed로 남는다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t, ref = 'sr_gg8txn0001';
    batchedRef(t, m, ref, t0);
    t.ops.recordLedgerEvent(ev('d-gg8', 'disputed', t0 + DAY_MS, { settlementRef: ref }));
    const put = t.store.put.bind(t.store);
    t.store.put = (kind, id, value) => { if (kind === t.ops.kinds.audit) throw new Error('audit down'); return put(kind, id, value); };
    assert.throws(() => t.ops.resolveDispute('admin-1', ref, 'accept'), /audit down/);
    t.store.put = put;
    assert.equal(t.store.get(t.ops.kinds.ledger, ref).status, 'disputed', '되감겼다');
    assert.equal(t.ops.resolveDispute('admin-1', ref, 'accept').status, 'accepted');
  } finally { t.done(); }
});

test('GG9: requestId · synkUserId · mentorId에 배열 같은 문자열 아닌 값이 오면 500이 아니라 400 VALUE', async () => {
  const t = setup();
  try {
    const m = readyMentor(t);
    for (const body of [{ requestId: [REQ] }, { requestId: 123 }]) {
      const r = await mentorPost(t.ops, '/api/mentor-portal/packet', body);
      assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.code, 'VALUE');
    }
    assert.equal((await mentorPost(t.ops, '/api/mentor-portal/accept', { requestId: [REQ] })).status, 400);
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: [REQ], mentorId: m.mentorId })).status, 400);
    assert.equal((await adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: [m.mentorId] })).status, 400);
    const reg = await adminPost(t.ops, '/api/admin/solio-mentor/mentors', { ...PORTAL_REG, alias: '배열멘토', synkUserId: [OTHER_SYNK] });
    assert.equal(reg.status, 400); assert.equal(reg.json.code, 'VALUE');
    const link = await adminPost(t.ops, `/api/admin/solio-mentor/mentors/${m.mentorId}`, { action: 'link', synkUserId: [OTHER_SYNK] });
    assert.equal(link.status, 400); assert.equal(link.json.code, 'VALUE');
  } finally { t.done(); }
});

// ───────────── r4: 지급 중 선점 · 지급 뒤 조정 · 평점 근거 · 평점 직렬화 · 화면 계정 확인 ─────────────
const outboxPost = (t, event) => {
  const raw = JSON.stringify(event);
  const sig = createHmac('sha256', SECRET).update(String(t.clock.t) + '.').update(raw).digest('hex');
  return call(t.ops, 'POST', '/api/admin/solio-mentor/outbox', { raw, headers: { 'content-type': 'application/json', 'x-synk-outbox-time': String(t.clock.t), 'x-synk-outbox-signature': sig } });
};

test('r4 GA8 · CA4: 지급 표를 잡은 open 묶음의 줄에 이의 · 환불이 오면 묶음을 줄이지 않고 409 PAYOUT_LOCKED, 감사 경고, 처리됨 미기록 → 선점을 풀면 재시도가 통한다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    for (const ref of ['sr_ga8refd001', 'sr_ga8disp001', 'sr_ga8keep001']) batchedRef(t, m, ref, t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.clock.t = Date.parse('2027-01-10T01:00:00Z');
    t.ops.payoutSheet('admin-1', b.batchId);
    const claimed = t.store.get(t.ops.kinds.batch, b.batchId);
    for (const [id, type, ref, at] of [['r-ga8', 'refunded', 'sr_ga8refd001', t0 + 20 * DAY_MS], ['d-ga8', 'disputed', 'sr_ga8disp001', t0 + DAY_MS]]) {
      assert.throws(() => t.ops.recordLedgerEvent(ev(id, type, at, { settlementRef: ref })), e => e.status === 409 && e.code === 'PAYOUT_LOCKED', type);
      assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === `ledger-${type}-during-payout` && a.target === ref && a.note === 'PAYOUT_LOCKED'), type + ' 감사 경고');
      assert.equal(t.store.get(t.ops.kinds.event, id), null, type + ' 처리됨으로 적지 않는다');
      assert.equal(t.store.get(t.ops.kinds.ledger, ref).status, 'accepted'); assert.equal(t.store.get(t.ops.kinds.ledger, ref).batchId, b.batchId);
    }
    assert.deepEqual(t.store.get(t.ops.kinds.batch, b.batchId), claimed, '잡힌 묶음은 몰래 줄지 않는다');
    // 운영자가 선점을 풀면 Outbox 재시도가 묶음에서 뺀다
    t.ops.releasePayoutClaim('admin-1', b.batchId);
    assert.equal(t.ops.recordLedgerEvent(ev('r-ga8', 'refunded', t0 + 20 * DAY_MS, { settlementRef: 'sr_ga8refd001' })).result.status, 'refunded');
    assert.equal(t.ops.recordLedgerEvent(ev('d-ga8', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_ga8disp001' })).result.status, 'disputed');
    assert.deepEqual(t.store.get(t.ops.kinds.batch, b.batchId).refs, ['sr_ga8keep001']);
  } finally { t.done(); }
});

test('r4 GA9 · CA9: 지급 표 선점은 잡은 운영자는 언제든, 다른 운영자는 force이거나 2시간이 지나야 풀고, HTTP release-claim과 감사 batch-payout-release가 있다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    batchedRef(t, m, 'sr_ga9rel0001', t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    const start = Date.parse('2027-01-10T01:00:00Z');
    t.clock.t = start;
    t.ops.payoutSheet('admin-1', b.batchId);
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId), e => e.status === 409 && e.code === 'PAYOUT_LOCKED');
    let r = t.ops.releasePayoutClaim('admin-1', b.batchId);
    assert.equal(r.payoutClaimedBy, null); assert.equal(r.payoutClaimedAt, null);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-payout-release' && a.actorId === 'admin-1' && a.note === 'self'));
    // force
    const sForce = t.ops.payoutSheet('admin-1', b.batchId);
    r = t.ops.releasePayoutClaim('admin-2', b.batchId, { force: true, transferNotSentConfirmed: true, reason: '은행 이체내역 미이체 확인', expectedSheetHash: sForce.sheetHash });
    assert.equal(r.payoutClaimedBy, null);
    assert.equal(r.claimReleaseReason, '은행 이체내역 미이체 확인');
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-payout-release' && a.actorId === 'admin-2' && a.note.startsWith('force:confirmed previousClaimer=admin-1') && a.note.includes('미이체 확인')));
    // 2시간 경계: 꼭 2시간은 아직 잠금, 넘으면 풀린다
    const sExp = t.ops.payoutSheet('admin-1', b.batchId);
    t.clock.t = start + 2 * 3600_000;
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId), /PAYOUT_LOCKED/);
    t.clock.t = start + 2 * 3600_000 + 1;
    assert.equal(t.ops.releasePayoutClaim('admin-2', b.batchId, { transferNotSentConfirmed: true, reason: '이체내역 확인', expectedSheetHash: sExp.sheetHash }).payoutClaimedBy, null);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-payout-release' && a.note.startsWith('expired:confirmed previousClaimer=admin-1') && a.note.includes('이체내역 확인')));
    // HTTP
    const sHttp = t.ops.payoutSheet('admin-1', b.batchId);
    t.setStaff({ id: 'admin-2', active: true, role: 'admin' });
    const path = `/api/admin/solio-mentor/batches/${b.batchId}/release-claim`;
    r = await adminPost(t.ops, path, {});
    assert.equal(r.status, 409); assert.equal(r.json.code, 'PAYOUT_LOCKED');
    assert.equal((await adminPost(t.ops, path, { force: 'yes' })).status, 400);
    assert.equal((await call(t.ops, 'POST', path, { body: { force: true }, headers: { origin: ORIGIN } })).status, 403, 'CSRF 없으면 거절');
    r = await adminPost(t.ops, path, { force: true, transferNotSentConfirmed: true, reason: '이체내역 미이체 확인', expectedSheetHash: sHttp.sheetHash });
    assert.equal(r.status, 200); assert.equal(r.json.payoutClaimedBy, null);
    const sheet2 = t.ops.payoutSheet('admin-2', b.batchId);
    assert.equal(sheet2.rows.length, 1, '풀린 뒤 다른 운영자가 잡을 수 있다');
    t.ops.markBatchPaid('admin-2', b.batchId, undefined, { expectedSheetHash: sheet2.sheetHash });
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId), /NOT_OPEN/);
  } finally { t.done(); }
});

test('r4 GA29 · GA30: 지급 뒤 기한 안 이의 · 환불은 paid를 그대로 두고 멱등 음수 조정 항목을 적으며, 마감 뒤 이의는 409, 운영자가 HTTP로 보고 닫는다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    for (const ref of ['sr_ga29disp01', 'sr_ga29late01']) batchedRef(t, m, ref, t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.ops.markBatchPaid('admin-1', b.batchId, Date.parse('2027-01-10T02:00:00Z'));
    const before = t.store.get(t.ops.kinds.batch, b.batchId);
    const d = t.ops.recordLedgerEvent(ev('d-ga29', 'disputed', t0 + 7 * DAY_MS, { settlementRef: 'sr_ga29disp01' }));
    assert.equal(d.result.status, 'paid'); assert.equal(d.result.adjustment.adjustmentId, 'sr_ga29disp01');
    // 5차 GA9: 이의만 온 단계는 환불 확정 전이라 0원 이의 검토(dispute_review)
    assert.equal(d.result.adjustment.amountKrw, 0); assert.equal(d.result.adjustment.status, 'dispute_review'); assert.equal(d.result.adjustment.batchId, b.batchId);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_ga29disp01').status, 'paid');
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'ledger-disputed-after-paid' && a.target === 'sr_ga29disp01'));
    // 같은 이벤트 다시: duplicate, 다른 이벤트 id로 같은 종류: 조정 항목은 하나, 같은 건에 이의 뒤 환불이 와도 이중 회수 항목을 만들지 않고 하나만 갱신
    assert.equal(t.ops.recordLedgerEvent(ev('d-ga29', 'disputed', t0 + 7 * DAY_MS, { settlementRef: 'sr_ga29disp01' })).duplicate, true);
    const again = t.ops.recordLedgerEvent(ev('d-ga29b', 'disputed', t0 + 7 * DAY_MS, { settlementRef: 'sr_ga29disp01' }));
    assert.deepEqual(again.result.adjustment, d.result.adjustment);
    const thenRef = t.ops.recordLedgerEvent(ev('r-ga29disp', 'refunded', t0 + 10 * DAY_MS, { settlementRef: 'sr_ga29disp01' }));
    assert.equal(thenRef.result.adjustment.adjustmentId, 'sr_ga29disp01');
    assert.deepEqual(thenRef.result.adjustment.eventTypes, ['disputed', 'refunded']);
    assert.equal(thenRef.result.adjustment.amountKrw, -SOLIO_MENTOR_SETTINGS.mentorPayoutKrw, '이의 뒤 환불이 와야 회수 금액이 한 번만 잡힌다');
    assert.equal(thenRef.result.adjustment.status, 'pending_recovery');
    assert.equal(t.store.all(t.ops.kinds.adjustment).length, 1);
    // 이의 마감(제출 + 7일) 뒤는 기존대로 409 DISPUTE_CLOSED, 조정 없음
    assert.throws(() => t.ops.recordLedgerEvent(ev('d-ga29late', 'disputed', t0 + 7 * DAY_MS + 1, { settlementRef: 'sr_ga29late01' })), e => e.status === 409 && e.code === 'DISPUTE_CLOSED');
    assert.equal(t.store.get(t.ops.kinds.event, 'd-ga29late'), null);
    // 환불은 기한과 무관하게 조정 항목
    assert.equal(t.ops.recordLedgerEvent(ev('r-ga29late', 'refunded', t0 + 40 * DAY_MS, { settlementRef: 'sr_ga29late01' })).result.adjustment.adjustmentId, 'sr_ga29late01');
    assert.deepEqual(t.store.get(t.ops.kinds.batch, b.batchId), before, '지급된 묶음은 그대로');
    assert.deepEqual(t.ops.listAdjustments().map(a => a.adjustmentId).sort(), ['sr_ga29disp01', 'sr_ga29late01']);
    // HTTP: 목록 · 닫기
    const list = await call(t.ops, 'GET', '/api/admin/solio-mentor/adjustments');
    assert.equal(list.status, 200); assert.equal(list.json.adjustments.length, 2);
    const path = id => `/api/admin/solio-mentor/adjustments/${encodeURIComponent(id)}/resolve`;
    assert.equal((await adminPost(t.ops, path('sr_ga29disp01'), { note: '', expectedStatus: 'pending_recovery' })).status, 400);
    assert.equal((await adminPost(t.ops, path('sr_nothere001'), { note: '회수', expectedStatus: 'pending_recovery' })).status, 404);
    assert.equal((await adminPost(t.ops, path('../x'), { note: '회수', expectedStatus: 'pending_recovery' })).status, 400);
    const res = await adminPost(t.ops, path('sr_ga29disp01'), { note: '2월 지급에서 상계', expectedStatus: 'pending_recovery' });
    assert.equal(res.status, 200); assert.equal(res.json.status, 'resolved'); assert.equal(res.json.resolvedBy, 'admin-1'); assert.equal(res.json.recovered, true);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'adjustment-resolve' && a.target === 'sr_ga29disp01' && !a.note.includes('상계')));
    const twice = await adminPost(t.ops, `/api/admin/solio-mentor/adjustments/sr_ga29disp01/resolve`, { note: '다시', expectedStatus: 'pending_recovery' });
    assert.equal(twice.status, 409); assert.equal(twice.json.code, 'ALREADY_RESOLVED');
    // 닫힌 뒤 같은 이벤트 종류가 또 와도 조정 항목을 되살리거나 새로 만들지 않는다
    t.ops.recordLedgerEvent(ev('d-ga29c', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_ga29disp01' }));
    assert.equal(t.store.get(t.ops.kinds.adjustment, 'sr_ga29disp01').status, 'resolved');
  } finally { t.done(); }
});

test('r4 GA10: 197 고평점 + 3 저평점(정지) + 1 고평점 + 3 저평점 뒤 늦은 5점이 첫 연속을 끊어도 두 번째 연속이 남아 정지가 유지된다', () => {
  for (const highs of [197, 0]) {
    const t = setup();
    try {
      const m = readyMentor(t), t0 = t.clock.t;
      let n = 0, at = t0;
      const rate = (stars, when) => t.ops.recordLedgerEvent(ev('ga10-' + (n++), 'rated', when, { mentorId: m.mentorId, stars }));
      for (let i = 0; i < highs; i += 1) rate(5, (at += 10));
      const first = [at + 10, at + 20, at + 30]; at += 30;
      for (const w of first) rate(1, w);
      let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.assignmentPaused, true); assert.deepEqual(row.pauseEvidence.map(e => Date.parse(e.at)), first, 'pauseEvidence = 정지 근거 세 건');
      rate(5, (at += 10));
      const second = [at + 10, at + 20, at + 30]; at += 30;
      for (const w of second) rate(2, w);
      rate(5, first[1] + 1); // 첫 연속을 끊는 늦은 5점
      row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.assignmentPaused, true, `두 번째 연속이 남아 정지 유지(앞 고평점 ${highs})`); assert.equal(row.pausedBy, 'auto');
      assert.equal(row.ratingEvents.at(-1).at, new Date(second[2]).toISOString(), '새 평점이 상한에 밀려나지 않는다');
      // 5차 CA5: 앞 고평점이 상한으로 잘린 것은 정지 시점 앞이라 잘림 표시를 켜지 않는다. 그래도 두 번째 연속이 남아 정지는 유지된다
      assert.equal(row.ratingTruncated, false, '정지 앞에서 잘린 옛 평점은 잘림 표시를 켜지 않는다');
      if (!highs) { assert.deepEqual(row.pauseEvidence.map(e => Date.parse(e.at)), second, '근거는 남은 연속으로 옮긴다'); assert.equal(row.pausedAt, new Date(second[2]).toISOString()); }
      assert.ok(!t.store.all(t.ops.kinds.audit).some(a => a.action === 'mentor-auto-resume'));
    } finally { t.done(); }
  }
});

test('r4 GA32: pauseEvidence가 비었거나 ratingTruncated가 켜진 장부에서는 연속을 끊는 늦은 5점도 자동 정지를 풀지 않는다(온전하면 푼다)', () => {
  for (const [label, patch, released] of [['근거 없음', { pauseEvidence: [] }, false], ['근거 칸 없음(옛 장부)', { pauseEvidence: undefined }, false], ['잘림', { ratingTruncated: true }, false], ['온전', {}, true]]) {
    const t = setup();
    try {
      const m = readyMentor(t), t0 = t.clock.t;
      let n = 0;
      const rate = (stars, at) => t.ops.recordLedgerEvent(ev('ga32-' + (n++), 'rated', at, { mentorId: m.mentorId, stars }));
      rate(1, t0 + 1000); rate(1, t0 + 2000); rate(1, t0 + 3000);
      const row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.pauseEvidence.length, 3);
      t.store.put(t.ops.kinds.mentor, m.mentorId, { ...row, ...patch });
      rate(5, t0 + 1500);
      const after = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(after.assignmentPaused, !released, label);
      if (released) assert.deepEqual(after.pauseEvidence, []);
    } finally { t.done(); }
  }
});

test('r4 GA31 · CA10: Outbox 평점은 같은 멘토의 수동 배정과 줄을 서고, 평점으로 배정 불가가 되면 프로필을 곧바로 비활성으로 맞춘다', async () => {
  let releaseUpsert = null;
  const calls = [];
  const t = setup({ gatewayImpl: async (fn, payload) => {
    calls.push([fn, payload?.active]);
    if (fn === 'profile_upsert' && calls.filter(c => c[0] === 'profile_upsert').length === 1) await new Promise(r => { releaseUpsert = r; });
    if (fn === 'assign') return { ok: true, state: 'assigned', reassignCount: 0 };
    return { ok: true };
  } });
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    t.ops.recordLedgerEvent(ev('ga31-1', 'rated', t0 - 3000, { mentorId: m.mentorId, stars: 1 }));
    t.ops.recordLedgerEvent(ev('ga31-2', 'rated', t0 - 2000, { mentorId: m.mentorId, stars: 1 }));
    t.setStaff(ADMIN);
    const assigning = adminPost(t.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m.mentorId });
    for (let i = 0; i < 3; i += 1) await new Promise(r => setImmediate(r));
    const rating = outboxPost(t, ev('ga31-3', 'rated', t0 - 1000, { mentorId: m.mentorId, stars: 1 }));
    for (let i = 0; i < 3; i += 1) await new Promise(r => setImmediate(r));
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).assignmentPaused, false, '배정이 끝날 때까지 평점은 기다린다');
    assert.equal(t.store.get(t.ops.kinds.event, 'ga31-3'), null);
    releaseUpsert();
    const [a, r] = await Promise.all([assigning, rating]);
    assert.equal(a.status, 200); assert.equal(r.status, 200); assert.equal(r.json.result.assignmentPaused, true);
    assert.deepEqual(calls, [['profile_upsert', true], ['assign', undefined], ['profile_upsert', false]], '평점 정지 뒤 프로필을 배정 불가로 맞춘다');
  } finally { t.done(); }
  // 잠금 밖에서 assign 응답을 기다리는 사이 배정 불가가 되면 프로필을 비활성으로 맞추고 409에 requiresReassign을 싣는다
  const t2calls = [];
  let m2;
  const t2 = setup({ gatewayImpl: async (fn, payload) => { t2calls.push([fn, payload?.active]); if (fn === 'assign') { t2.ops.updateMentor('admin-1', m2.mentorId, { action: 'pause' }); return { ok: true, state: 'assigned', reassignCount: 0 }; } return { ok: true }; } });
  try {
    m2 = readyMentor(t2);
    const r = await adminPost(t2.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m2.mentorId });
    assert.equal(r.status, 409); assert.equal(r.json.code, 'NOT_ASSIGNABLE'); assert.equal(r.json.requiresReassign, true); assert.equal(r.json.ok, false);
    assert.deepEqual(t2calls.at(-1), ['profile_upsert', false]);
    assert.ok(t2.store.all(t2.ops.kinds.audit).some(x => x.action === 'assign-revoked'));
    // 배정 전 자격 없음(평범한 409)에는 requiresReassign을 싣지 않는다
    const plain = await adminPost(t2.ops, '/api/admin/solio-mentor/assign', { requestId: REQ, mentorId: m2.mentorId });
    assert.equal(plain.status, 409); assert.equal(plain.json.requiresReassign, undefined);
  } finally { t2.done(); }
});

// 화면: 로그인 계정 · 멘토를 바꿔 가며 응답하는 가짜 서버
const MENTOR_ID_A = '88888888-8888-4888-8888-888888888888', MENTOR_ID_B = '99999999-9999-4999-8999-999999999999';
function accountPage({ submit } = {}) {
  const st = { authenticated: true, userId: 'user-a', token: 'c1', mentorId: MENTOR_ID_A, active: true, ndaCurrent: true, mentorFail: null };
  const page = fakePage(async (path, body) => {
    if (path === '/api/customer/me') return okReply({ authenticated: st.authenticated, user: st.authenticated ? { id: st.userId } : null, csrfToken: st.token });
    if (path === '/api/mentor-portal/me') return st.mentorFail || okReply({ mentorId: st.mentorId, alias: '새벽멘토', ndaCurrent: st.ndaCurrent, active: st.active, ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion });
    if (path === '/api/mentor-portal/submit') return submit ? submit(body, st) : okReply({ ok: true });
    return PAGE_ROUTES()(path, body);
  }, { csrf: () => st.token });
  return { page, st };
}

test('r4 GA7 · CA11: 403 CSRF 뒤 토큰 갱신에서 다른 SYNK 계정 · 다른 멘토면 그 토큰을 채택하지 않고 자료와 양식을 모두 걷는다. 활동 꺼짐 · 서약 만료도 걷는다', async () => {
  for (const [label, change, code] of [
    ['다른 계정', st => { st.userId = 'user-b'; }, /다른 계정으로 로그인이 바뀌어/],
    ['다른 멘토', st => { st.mentorId = MENTOR_ID_B; }, /다른 계정으로 로그인이 바뀌어/],
    ['멘토 아님', st => { st.mentorFail = { status: 403, data: { ok: false, code: 'NOT_MENTOR' } }; }, /등록된 멘토 계정이 아닙니다/],
    ['활동 꺼짐', st => { st.active = false; }, /운영자가 멘토 활동을 켜면/],
    ['서약 만료', st => { st.ndaCurrent = false; }, /비밀유지 서약을 먼저/]]) {
    const { page, st } = accountPage();
    await page.flush();
    await page.click(openButtons(page)[0]);
    assert.match(page.text(), /연락처 의뢰A/);
    change(st); st.token = 'rotated-' + label;
    fillForm(page, '72'); await page.click(page.button('피드백 내기'));
    assert.match(page.text(), code, label);
    assert.doesNotMatch(page.text(), /의뢰A|연락처/, label);
    assert.equal(page.find(n => n.tagName === 'FORM'), null, label + ': 양식도 걷는다');
    assert.ok(page.button('목록으로'), label);
    assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').length, 1, label + ': 다시 내지 않는다');
  }
  // 같은 계정 · 같은 활성 멘토면 새 토큰을 받아 다시 내면 통한다
  const { page, st } = accountPage();
  await page.flush();
  await page.click(openButtons(page)[0]);
  st.token = 'rotated';
  fillForm(page, '72'); await page.click(page.button('피드백 내기'));
  assert.match(page.text(), /보안 확인을 갱신했습니다/); assert.match(page.text(), /연락처 의뢰A/);
  await page.click(page.button('피드백 내기'));
  assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').at(-1).headers['X-CSRF-Token'], 'rotated');
  assert.match(page.text(), /피드백을 냈습니다/);
});

test('r4 GA27 · GA28: 로그인 만료(SIGN_IN_REQUIRED)는 가림을 푼 자료만 걷고 쓰던 양식과 새 탭 로그인 링크를 남기며, 다시 낼 때 계정 확인을 거친다', async () => {
  // 제출 응답이 SIGN_IN_REQUIRED인 경우와 403 CSRF 뒤 토큰 갱신에서 로그아웃이 드러난 경우 둘 다
  for (const via of ['submit', 'csrf']) {
    let first = true;
    const { page, st } = accountPage({ submit: (body, s) => { if (via === 'submit' && first) { first = false; s.authenticated = false; return { status: 401, data: { ok: false, code: 'SIGN_IN_REQUIRED' } }; } return okReply({ ok: true }); } });
    await page.flush();
    await page.click(openButtons(page)[0]);
    if (via === 'csrf') { st.authenticated = false; st.token = 'gone'; }
    fillForm(page, '72'); await page.click(page.button('피드백 내기'));
    assert.match(page.text(), /세션이 만료돼 의뢰 자료를 숨겼습니다/, via);
    assert.doesNotMatch(page.text(), /연락처 의뢰A|요약 의뢰A|질문 의뢰A/, via + ': 가림을 푼 자료는 걷는다');
    const link = page.find(n => n.tagName === 'A');
    assert.equal(link.getAttribute('target'), '_blank'); assert.equal(link.getAttribute('href'), '/mentor-review'); assert.match(link.getAttribute('rel'), /noopener/);
    assert.ok(page.find(n => n.tagName === 'FORM'), via + ': 양식은 남는다'); assert.equal(page.byId('mr-sum').value, '총평');
    const send = page.button('피드백 내기');
    assert.equal(send.disabled, false, via + ': 다시 낼 수 있다');
    const submits = () => page.sent.filter(s => s.path === '/api/mentor-portal/submit').length;
    const n0 = submits();
    // 아직 로그인 전이면 확인에서 멈추고 보내지 않는다
    await page.click(send);
    assert.equal(submits(), n0, via + ': 로그인 전에는 내지 않는다');
    assert.ok(page.find(n => n.tagName === 'FORM')); assert.equal(send.disabled, false);
    // 다른 계정으로 로그인했으면 양식까지 걷는다(별도 페이지에서 확인), 같은 계정이면 새 토큰으로 낸다
    st.authenticated = true; st.token = 'after-login';
    await page.click(send);
    assert.equal(submits(), n0 + 1);
    assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').at(-1).headers['X-CSRF-Token'], 'after-login');
    assert.match(page.text(), /피드백을 냈습니다/);
  }
  const { page, st } = accountPage({ submit: (body, s) => { s.authenticated = false; return { status: 401, data: { ok: false, code: 'SIGN_IN_REQUIRED' } }; } });
  await page.flush();
  await page.click(openButtons(page)[0]);
  fillForm(page, '72'); await page.click(page.button('피드백 내기'));
  st.authenticated = true; st.userId = 'user-b'; st.token = 'other';
  const before = page.sent.filter(s => s.path === '/api/mentor-portal/submit').length;
  await page.click(page.button('피드백 내기'));
  assert.equal(page.sent.filter(s => s.path === '/api/mentor-portal/submit').length, before, '다른 계정 토큰으로 내지 않는다');
  assert.equal(page.find(n => n.tagName === 'FORM'), null); assert.match(page.text(), /다른 계정으로 로그인이 바뀌어/);
});

// ───────────── 5차 검수 ─────────────
test('5차 GA9 · CA4: 지급 뒤 이의는 0원 이의 검토, 실제 환불이 와야 회수 대기(-지급액). 기각으로 닫힌 뒤 환불은 다시 열고, 회수로 닫힌 뒤 같은 환불은 열지 않는다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    for (const ref of ['sr_5ga9rej001', 'sr_5ga9dir001']) batchedRef(t, m, ref, t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.ops.markBatchPaid('admin-1', b.batchId, Date.parse('2027-01-10T02:00:00Z'));
    const pay = SOLIO_MENTOR_SETTINGS.mentorPayoutKrw;
    // 이의 → 검토 대기(0원) → 운영자가 기각으로 닫음(recovered: false)
    const d = t.ops.recordLedgerEvent(ev('d-5ga9', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_5ga9rej001' }));
    assert.equal(d.result.adjustment.status, 'dispute_review'); assert.equal(d.result.adjustment.amountKrw, 0); assert.deepEqual(d.result.adjustment.eventTypes, ['disputed']);
    const rejected = t.ops.resolveAdjustment('admin-1', 'sr_5ga9rej001', '이의 기각');
    assert.equal(rejected.status, 'resolved'); assert.equal(rejected.recovered, false);
    // CA4: 기각 뒤 실제 환불이 오면 회수 대기로 다시 연다
    const r = t.ops.recordLedgerEvent(ev('r-5ga9', 'refunded', t0 + 20 * DAY_MS, { settlementRef: 'sr_5ga9rej001' }));
    assert.equal(r.result.adjustment.status, 'pending_recovery'); assert.equal(r.result.adjustment.amountKrw, -pay);
    assert.deepEqual(r.result.adjustment.eventTypes, ['disputed', 'refunded']);
    assert.equal(r.result.adjustment.resolvedAt, undefined); assert.equal(r.result.adjustment.reopenedFrom.resolvedBy, 'admin-1');
    // 실제 회수로 닫으면 recovered: true, 같은 환불이 다른 이벤트 id로 또 와도 다시 열지 않는다
    const recovered = t.ops.resolveAdjustment('admin-1', 'sr_5ga9rej001', '회수 완료');
    assert.equal(recovered.recovered, true);
    t.ops.recordLedgerEvent(ev('r-5ga9b', 'refunded', t0 + 21 * DAY_MS, { settlementRef: 'sr_5ga9rej001' }));
    assert.equal(t.store.get(t.ops.kinds.adjustment, 'sr_5ga9rej001').status, 'resolved');
    assert.throws(() => t.ops.resolveAdjustment('admin-1', 'sr_5ga9rej001', '다시'), /ALREADY_RESOLVED/);
    // 이의 검토 중에 환불이 오면 곧바로 회수 대기로 바꾼다
    t.ops.recordLedgerEvent(ev('d-5ga9dir', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_5ga9dir001' }));
    const r2 = t.ops.recordLedgerEvent(ev('r-5ga9dir', 'refunded', t0 + 9 * DAY_MS, { settlementRef: 'sr_5ga9dir001' }));
    assert.equal(r2.result.adjustment.status, 'pending_recovery'); assert.equal(r2.result.adjustment.amountKrw, -pay);
    // 회수 대기 뒤 늦은 이의는 금액 · 상태를 낮추지 않는다
    t.ops.recordLedgerEvent(ev('d-5ga9dir2', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_5ga9dir001' }));
    assert.equal(t.store.get(t.ops.kinds.adjustment, 'sr_5ga9dir001').status, 'pending_recovery');
    assert.equal(t.store.get(t.ops.kinds.adjustment, 'sr_5ga9dir001').amountKrw, -pay);
    assert.equal(t.store.all(t.ops.kinds.adjustment).length, 2);
  } finally { t.done(); }
});

test('5차 GA8 · GA13 · GA30: 지급 표는 sheetHash를 싣고, 다른 해시로 지급 완료하면 409 STALE_PAYOUT_SHEET, 선점을 푼 뒤 다시 열지 않은 옛 표의 지급 완료는 409 PAYOUT_CLAIM_REQUIRED', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    for (const ref of ['sr_5ga8keep01', 'sr_5ga8refd01']) batchedRef(t, m, ref, t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.clock.t = Date.parse('2027-01-10T01:00:00Z');
    const sheetA = t.ops.payoutSheet('admin-1', b.batchId);
    assert.match(sheetA.sheetHash, /^[0-9a-f]{64}$/);
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).lastPayoutSheetHash, sheetA.sheetHash);
    assert.equal(t.ops.payoutSheet('admin-1', b.batchId).sheetHash, sheetA.sheetHash, '같은 선점에서 다시 열면 같은 해시');
    // A가 선점을 풀고 그 사이 환불로 합계가 줄었다
    t.ops.releasePayoutClaim('admin-1', b.batchId);
    assert.ok(t.store.get(t.ops.kinds.batch, b.batchId).claimReleasedAt);
    t.ops.recordLedgerEvent(ev('r-5ga8', 'refunded', t0 + 20 * DAY_MS, { settlementRef: 'sr_5ga8refd01' }));
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).totalPayoutKrw, SOLIO_MENTOR_SETTINGS.mentorPayoutKrw);
    // A의 늦은 지급 완료(옛 표): 해시가 없어도, 옛 해시를 실어도 막힌다
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId), e => e.status === 409 && e.code === 'PAYOUT_CLAIM_REQUIRED');
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId, undefined, { expectedSheetHash: sheetA.sheetHash }), e => e.status === 409 && e.code === 'PAYOUT_CLAIM_REQUIRED');
    t.setStaff({ id: 'admin-1', active: true, role: 'admin' });
    let res = await adminPost(t.ops, `/api/admin/solio-mentor/batches/${b.batchId}/paid`, {});
    assert.equal(res.status, 409); assert.equal(res.json.code, 'PAYOUT_CLAIM_REQUIRED');
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).status, 'open');
    // 다시 열면 새 해시. 옛 해시로는 409 STALE_PAYOUT_SHEET, 새 해시로는 지급된다
    const sheetB = t.ops.payoutSheet('admin-1', b.batchId);
    assert.notEqual(sheetB.sheetHash, sheetA.sheetHash);
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId, undefined, { expectedSheetHash: sheetA.sheetHash }), e => e.status === 409 && e.code === 'STALE_PAYOUT_SHEET');
    res = await adminPost(t.ops, `/api/admin/solio-mentor/batches/${b.batchId}/paid`, { expectedSheetHash: sheetA.sheetHash });
    assert.equal(res.status, 409); assert.equal(res.json.code, 'STALE_PAYOUT_SHEET');
    assert.equal((await adminPost(t.ops, `/api/admin/solio-mentor/batches/${b.batchId}/paid`, { expectedSheetHash: 7 })).status, 400);
    assert.equal((await adminPost(t.ops, `/api/admin/solio-mentor/batches/${b.batchId}/paid`, { other: 1 })).status, 400);
    res = await adminPost(t.ops, `/api/admin/solio-mentor/batches/${b.batchId}/paid`, { expectedSheetHash: sheetB.sheetHash });
    assert.equal(res.status, 200); assert.equal(res.json.status, 'paid'); assert.equal(res.json.totalPayoutKrw, SOLIO_MENTOR_SETTINGS.mentorPayoutKrw);
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_5ga8keep01').status, 'paid');
  } finally { t.done(); }
});

test('5차 CA5: 200건을 넘게 활동한 멘토도 정지 뒤 평점이 온전하면 첫 연속을 끊는 늦은 고평점으로 자동 정지가 풀린다', () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = t.clock.t;
    let n = 0, at = t0;
    const rate = (stars, when) => t.ops.recordLedgerEvent(ev('5ca5-' + (n++), 'rated', when, { mentorId: m.mentorId, stars }));
    for (let i = 0; i < 230; i += 1) rate(5, (at += 10));
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).ratingTruncated, false, '정지 전 잘림은 표시하지 않는다');
    assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).lowRatingTruncated, false, '6차 CA5: 고평점만 잘렸다');
    const lows = [at + 10, at + 20, at + 30];
    for (const w of lows) rate(1, w);
    let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, true); assert.equal(row.ratingTruncated, false);
    rate(5, lows[1] + 1); // 첫 연속을 끊는 늦은 5점(이 평점으로 옛 고평점이 또 하나 잘려도 정지 앞이다)
    row = t.store.get(t.ops.kinds.mentor, m.mentorId);
    assert.equal(row.assignmentPaused, false, '정지가 풀린다'); assert.deepEqual(row.pauseEvidence, []);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'mentor-auto-resume'));
  } finally { t.done(); }
});

test('5차 GA7 · GA24: 로그인 만료면 상단 의뢰 제목도 즉시 가리고, 토큰 갱신에서 /api/customer/me가 401이어도 CSRF_STALE이 아니라 로그인 만료로 가린다', async () => {
  for (const via of ['submit', 'me401']) {
    let meFail = false;
    const page = fakePage(async (path, body) => {
      if (path === '/api/customer/me' && meFail) return { status: 401, data: { ok: false, code: 'SIGN_IN_REQUIRED' } };
      if (path === '/api/mentor-portal/submit') {
        if (via === 'submit') return { status: 401, data: { ok: false, code: 'SIGN_IN_REQUIRED' } };
        meFail = true; return { status: 403, data: { ok: false, code: 'CSRF' } };
      }
      return PAGE_ROUTES()(path, body);
    });
    await page.flush();
    await page.click(openButtons(page)[0]);
    assert.match(page.text(), /의뢰A/);
    fillForm(page, '72'); await page.click(page.button('피드백 내기'));
    assert.match(page.text(), /세션이 만료돼 의뢰 자료를 숨겼습니다/, via);
    assert.doesNotMatch(page.text(), /의뢰A/, via + ': 상단 제목까지 비공개 사업명이 남지 않는다');
    assert.ok(page.find(n => n.tagName === 'H1' && n.textContent === '세션 만료'), via);
    assert.doesNotMatch(page.text(), /보안 확인이 만료됐습니다/, via);
    assert.ok(page.find(n => n.tagName === 'FORM'), via + ': 쓰던 양식은 남는다');
  }
});

// ───────────── 6차 검수 ─────────────
test('6차 GA1 · GA2: 조정 항목 닫기는 expectedStatus가 지금 상태와 같아야 하고(HTTP 필수), 기각 뒤 환불로 다시 열 때 기각 메모를 reopenedFrom에 남긴다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    for (const ref of ['sr_6ga1race01', 'sr_6ga2memo01']) batchedRef(t, m, ref, t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.ops.markBatchPaid('admin-1', b.batchId, Date.parse('2027-01-10T02:00:00Z'));
    const pay = SOLIO_MENTOR_SETTINGS.mentorPayoutKrw;
    // GA1: 운영자가 0원 이의 검토를 보는 사이 환불이 와서 회수 대기로 바뀌었다
    t.ops.recordLedgerEvent(ev('d-6ga1', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_6ga1race01' }));
    t.ops.recordLedgerEvent(ev('r-6ga1', 'refunded', t0 + 9 * DAY_MS, { settlementRef: 'sr_6ga1race01' }));
    assert.throws(() => t.ops.resolveAdjustment('admin-1', 'sr_6ga1race01', '이의 기각', { expectedStatus: 'dispute_review' }), e => e.status === 409 && e.code === 'STATUS_CHANGED');
    assert.throws(() => t.ops.resolveAdjustment('admin-1', 'sr_6ga1race01', '이의 기각', { expectedStatus: 'resolved' }), e => e.status === 400 && e.code === 'VALUE');
    let row = t.store.get(t.ops.kinds.adjustment, 'sr_6ga1race01');
    assert.equal(row.status, 'pending_recovery'); assert.equal(row.amountKrw, -pay); assert.equal(row.recovered, undefined, '미회수 금액이 회수로 닫히지 않는다');
    const path = id => `/api/admin/solio-mentor/adjustments/${encodeURIComponent(id)}/resolve`;
    assert.equal((await adminPost(t.ops, path('sr_6ga1race01'), { note: '이의 기각' })).status, 400, 'HTTP는 expectedStatus 필수');
    assert.equal((await adminPost(t.ops, path('sr_6ga1race01'), { note: '이의 기각', expectedStatus: 'open' })).status, 400);
    let res = await adminPost(t.ops, path('sr_6ga1race01'), { note: '이의 기각', expectedStatus: 'dispute_review' });
    assert.equal(res.status, 409); assert.equal(res.json.code, 'STATUS_CHANGED');
    assert.equal(t.store.get(t.ops.kinds.adjustment, 'sr_6ga1race01').status, 'pending_recovery');
    res = await adminPost(t.ops, path('sr_6ga1race01'), { note: '회수 완료', expectedStatus: 'pending_recovery' });
    assert.equal(res.status, 200); assert.equal(res.json.recovered, true);
    // GA2: 기각 메모 보존
    t.ops.recordLedgerEvent(ev('d-6ga2', 'disputed', t0 + DAY_MS, { settlementRef: 'sr_6ga2memo01' }));
    t.clock.t = Date.parse('2027-01-12T00:00:00Z');
    const rejected = t.ops.resolveAdjustment('admin-2', 'sr_6ga2memo01', '증빙 부족으로 기각', { expectedStatus: 'dispute_review' });
    assert.equal(rejected.recovered, false);
    t.ops.recordLedgerEvent(ev('r-6ga2', 'refunded', t0 + 30 * DAY_MS, { settlementRef: 'sr_6ga2memo01' }));
    row = t.store.get(t.ops.kinds.adjustment, 'sr_6ga2memo01');
    assert.equal(row.status, 'pending_recovery'); assert.equal(row.note, undefined);
    assert.deepEqual(row.reopenedFrom, { resolvedBy: 'admin-2', resolvedAt: rejected.resolvedAt, note: '증빙 부족으로 기각', recovered: false });
  } finally { t.done(); }
});

test('6차 GA3 · CA5: 재개 뒤 저평점이 상한으로 잘리면 lowRatingTruncated로 늦은 고평점 자동 해제를 막고, 고평점만 잘린 장기 멘토는 정상 해제된다', () => {
  // GA3: 1, 1, 5×200, 1, 1, 1 뒤 늦은 1점이 앞쪽 잘림에 걸린다
  {
    const t = setup();
    try {
      const m = readyMentor(t), t0 = t.clock.t;
      let n = 0;
      const rate = (stars, when) => t.ops.recordLedgerEvent(ev('6ga3-' + (n++), 'rated', when, { mentorId: m.mentorId, stars }));
      rate(1, t0 + 10); rate(1, t0 + 20);
      let at = t0 + 100;
      for (let i = 0; i < 200; i += 1) rate(5, (at += 10));
      const lows = [at + 10, at + 20, at + 30];
      for (const w of lows) rate(1, w);
      let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.assignmentPaused, true); assert.equal(row.pausedBy, 'auto');
      rate(1, t0 + 30); // 늦게 도착한 옛 1점: 앞쪽 1, 1과 연속이었지만 곧바로 잘린다
      row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.lowRatingTruncated, true, '잘린 저평점을 영구 표시');
      rate(5, lows[1] + 1); // 최근 연속을 끊는 늦은 5점
      row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.assignmentPaused, true, '잘린 저평점 때문에 다시 셀 수 없으니 자동 정지 유지');
      assert.ok(!t.store.all(t.ops.kinds.audit).some(a => a.action === 'mentor-auto-resume'));
      // 운영자 재개는 표시를 끈다
      t.ops.updateMentor('admin-1', m.mentorId, { action: 'resume' });
      assert.equal(t.store.get(t.ops.kinds.mentor, m.mentorId).lowRatingTruncated, false);
    } finally { t.done(); }
  }
  // CA5: 5×227, 1, 1, 1 → 고평점만 잘렸으니 늦은 5점으로 해제
  {
    const t = setup();
    try {
      const m = readyMentor(t), t0 = t.clock.t;
      let n = 0, at = t0;
      const rate = (stars, when) => t.ops.recordLedgerEvent(ev('6ca5-' + (n++), 'rated', when, { mentorId: m.mentorId, stars }));
      for (let i = 0; i < 227; i += 1) rate(5, (at += 10));
      const lows = [at + 10, at + 20, at + 30];
      for (const w of lows) rate(1, w);
      let row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.assignmentPaused, true); assert.equal(row.lowRatingTruncated, false);
      rate(5, lows[1] + 1);
      row = t.store.get(t.ops.kinds.mentor, m.mentorId);
      assert.equal(row.lowRatingTruncated, false); assert.equal(row.assignmentPaused, false, '정상 해제');
    } finally { t.done(); }
  }
});

test('6차 GA14 · GA18: 지급 표를 연 적이 있거나 선점이 잡힌 묶음의 지급 완료는 expectedSheetHash가 필수다(없거나 다르면 409 STALE_PAYOUT_SHEET)', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    batchedRef(t, m, 'sr_6ga14req01', t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    t.clock.t = Date.parse('2027-01-10T01:00:00Z');
    const sheet = t.ops.payoutSheet('admin-1', b.batchId);
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId), e => e.status === 409 && e.code === 'STALE_PAYOUT_SHEET');
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId, undefined, { expectedSheetHash: 'a'.repeat(64) }), /STALE_PAYOUT_SHEET/);
    t.setStaff({ id: 'admin-1', active: true, role: 'admin' });
    const url = `/api/admin/solio-mentor/batches/${b.batchId}/paid`;
    for (const body of [{}, null]) {
      const res = await adminPost(t.ops, url, body);
      assert.equal(res.status, 409); assert.equal(res.json.code, 'STALE_PAYOUT_SHEET');
    }
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).status, 'open');
    // 선점만 잡혀 있고 해시 기록이 없는 옛 묶음도 필수
    const cur = t.store.get(t.ops.kinds.batch, b.batchId);
    const { lastPayoutSheetHash: _h, ...legacy } = cur;
    t.store.put(t.ops.kinds.batch, b.batchId, legacy);
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId), /STALE_PAYOUT_SHEET/);
    const res = await adminPost(t.ops, url, { expectedSheetHash: sheet.sheetHash });
    assert.equal(res.status, 200); assert.equal(res.json.status, 'paid');
  } finally { t.done(); }
});

test('6차 GA13 · CA5: 남의 선점을 force · 만료로 풀 때는 미이체 확인과 사유가 필수이고, 감사에 이전 선점자를 남기며, 다시 연 표만 지급 완료된다', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    batchedRef(t, m, 'sr_6ga13rel01', t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    const start = Date.parse('2027-01-10T01:00:00Z');
    t.clock.t = start;
    const sheetA = t.ops.payoutSheet('admin-1', b.batchId);
    const need = e => e.status === 400 && e.code === 'TRANSFER_CONFIRMATION_REQUIRED';
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId, { force: true }), need);
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId, { force: true, transferNotSentConfirmed: true }), need);
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId, { force: true, transferNotSentConfirmed: true, reason: '   ' }), need);
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId, { force: true, reason: '확인' }), need);
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId, { force: true, transferNotSentConfirmed: true, reason: 'x'.repeat(201) }), e => e.status === 400 && e.code === 'VALUE');
    assert.equal(t.store.get(t.ops.kinds.batch, b.batchId).payoutClaimedBy, 'admin-1', '확인 없이 풀리지 않는다');
    // 만료된 남의 선점도 확인 필수
    t.clock.t = start + 2 * 3600_000 + 1;
    assert.throws(() => t.ops.releasePayoutClaim('admin-2', b.batchId), need);
    // 자기 선점은 확인 없이 풀 수 있다
    assert.equal(t.ops.releasePayoutClaim('admin-1', b.batchId).payoutClaimedBy, null);
    // HTTP force
    t.clock.t = start + 3 * 3600_000;
    const sForceHttp = t.ops.payoutSheet('admin-1', b.batchId);
    t.setStaff({ id: 'admin-2', active: true, role: 'admin' });
    const path = `/api/admin/solio-mentor/batches/${b.batchId}/release-claim`;
    let r = await adminPost(t.ops, path, { force: true });
    assert.equal(r.status, 400); assert.equal(r.json.code, 'TRANSFER_CONFIRMATION_REQUIRED');
    assert.equal((await adminPost(t.ops, path, { force: true, transferNotSentConfirmed: 'yes', reason: '확인' })).status, 400);
    assert.equal((await adminPost(t.ops, path, { force: true, transferNotSentConfirmed: true, reason: 3 })).status, 400);
    assert.equal((await adminPost(t.ops, path, { force: true, transferNotSentConfirmed: true, reason: '확인', other: 1 })).status, 400);
    assert.equal((await adminPost(t.ops, path, { force: true, transferNotSentConfirmed: true, reason: '해시 누락' })).status, 409, '남의 선점 해제는 지급 표 해시 필수');
    r = await adminPost(t.ops, path, { force: true, transferNotSentConfirmed: true, reason: '은행 이체내역에 이체 없음', expectedSheetHash: sForceHttp.sheetHash });
    assert.equal(r.status, 200); assert.equal(r.json.payoutClaimedBy, null);
    assert.equal(r.json.claimReleaseReason, '은행 이체내역에 이체 없음');
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-payout-release' && a.actorId === 'admin-2' && a.note.startsWith('force:confirmed') && a.note.includes('previousClaimer=admin-1') && a.note.includes('이체 없음')));
    // HTTP 만료
    t.clock.t += 1000;
    const sExpHttp = t.ops.payoutSheet('admin-1', b.batchId);
    t.clock.t += 2 * 3600_000 + 1;
    assert.equal((await adminPost(t.ops, path, {})).json.code, 'TRANSFER_CONFIRMATION_REQUIRED');
    assert.equal((await adminPost(t.ops, path, { transferNotSentConfirmed: true, reason: '틀린 해시', expectedSheetHash: sForceHttp.sheetHash })).status, 409);
    r = await adminPost(t.ops, path, { transferNotSentConfirmed: true, reason: '이체내역 확인', expectedSheetHash: sExpHttp.sheetHash });
    assert.equal(r.status, 200);
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-payout-release' && a.note.startsWith('expired:confirmed') && a.note.includes('previousClaimer=admin-1') && a.note.includes('이체내역 확인')));
    // 다시 잡은 표는 새 해시: 처음 표로는 지급 완료가 막힌다
    t.clock.t += 60_000;
    const sheetB = t.ops.payoutSheet('admin-1', b.batchId);
    assert.notEqual(sheetB.sheetHash, sheetA.sheetHash);
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId, undefined, { expectedSheetHash: sheetA.sheetHash }), /STALE_PAYOUT_SHEET/);
    assert.equal(t.ops.markBatchPaid('admin-1', b.batchId, undefined, { expectedSheetHash: sheetB.sheetHash }).status, 'paid');
  } finally { t.done(); }
});

test('7차 GA1 · GA15 · GA19 · CA3 · CA4: 선점자 A가 은행 이체 후 권한을 잃으면 B가 A의 지급 표 해시와 이체 확인 사유로 선점 해제 없이 바로 지급 완료 인계', async () => {
  const t = setup();
  try {
    const m = readyMentor(t), t0 = Date.parse('2026-12-01T00:00:00Z');
    batchedRef(t, m, 'sr_7ga1take01', t0);
    const b = t.ops.createMonthlyBatch('admin-1', '2026-12', Date.parse('2027-01-10T00:00:00+09:00'));
    // 선점 전 묶음에 takeoverPaidConfirmed: true만 보내면 400 VALUE(r8 GA2)
    assert.throws(() => t.ops.markBatchPaid('admin-1', b.batchId, undefined, { takeoverPaidConfirmed: true }), e => e.status === 400 && e.code === 'VALUE');
    const sheetA = t.ops.payoutSheet('admin-1', b.batchId);
    t.setStaff({ id: 'admin-2', active: true, role: 'admin' });
    const paidPath = `/api/admin/solio-mentor/batches/${b.batchId}/paid`;
    // 일반 완료 요청은 409 PAYOUT_LOCKED
    assert.equal((await adminPost(t.ops, paidPath, { expectedSheetHash: sheetA.sheetHash })).json.code, 'PAYOUT_LOCKED');
    // 인계 확인은 사유와 정확한 A의 지급 표 해시가 모두 필수
    assert.equal((await adminPost(t.ops, paidPath, { expectedSheetHash: sheetA.sheetHash, takeoverPaidConfirmed: true })).json.code, 'TRANSFER_CONFIRMATION_REQUIRED');
    assert.equal((await adminPost(t.ops, paidPath, { expectedSheetHash: '0'.repeat(64), takeoverPaidConfirmed: true, reason: '은행 송금 확인' })).json.code, 'STALE_PAYOUT_SHEET');
    // A의 정확한 해시 + 은행 이체 확인 사유 → 선점을 풀지 않고 바로 paid 확정
    const ok = await adminPost(t.ops, paidPath, { expectedSheetHash: sheetA.sheetHash, takeoverPaidConfirmed: true, reason: '국민은행 이체확인증 #20270110-1 확인' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.status, 'paid');
    assert.equal(ok.json.paidBy, 'admin-2');
    assert.equal(ok.json.paidTakeoverFrom, 'admin-1');
    assert.equal(ok.json.paidTakeoverReason, '국민은행 이체확인증 #20270110-1 확인');
    assert.equal(t.store.get(t.ops.kinds.ledger, 'sr_7ga1take01').status, 'paid');
    assert.ok(t.store.all(t.ops.kinds.audit).some(a => a.action === 'batch-paid-takeover' && a.actorId === 'admin-2' && a.note.includes('previousClaimer=admin-1') && a.note.includes('이체확인증')));
  } finally { t.done(); }
});

test('커뮤니티 진단 요청 포털(3단계): 관리자 직접 답변·배정·정산, 활성 멘토 수락·열람·답변, 사업계획서 탭 권한 분리', async () => {
  const ADMIN_SYNK = '99999999-9999-4999-8999-999999999999';
  const DIAG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const REPLY_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const directory = mkdtempSync(join(tmpdir(), 'synk-mentor-diag-'));
  const store = new Store(directory);
  const clock = { t: Date.parse('2026-12-09T03:00:00Z') };
  const calls = [];
  let staffUser = { id: 'admin-1', name: '유호', active: true, role: 'admin' };
  let staffSynk = ADMIN_SYNK;
  let mentorSynk = null;
  const gateway = async (fn, payload) => {
    calls.push([fn, payload]);
    if (fn === 'profile_upsert') return { ok: true };
    if (fn === 'community-diagnostics-ops') {
      if (payload.action === 'list_queue') return { ok: true, items: [{ id: DIAG_ID, state: 'open', feature: '자동 답장', symptomSummary: '권한 오류', bountyAmount: 100 }] };
      if (payload.action === 'read_detail') return { ok: true, diagnostic: { id: DIAG_ID, state: 'assigned', feature: '자동 답장', symptom: '상세 증상' }, replies: [] };
      if (payload.action === 'claim') return { ok: true, diagnostic: { id: DIAG_ID, state: 'assigned' } };
      if (payload.action === 'assign') return { ok: true, diagnostic: { id: DIAG_ID, state: 'assigned', assignedMentorId: payload.mentorId, assignedUserId: payload.expectedMentorUserId } };
      if (payload.action === 'submit_reply') return { ok: true, reply: { id: REPLY_ID, summary: payload.summary, allowPublicShare: payload.allowPublicShare }, masked: false };
      if (payload.action === 'request_review') return { ok: true, bountyStatus: 'review_requested' };
      if (payload.action === 'close_refund') return { ok: true, refunded: true };
      if (payload.action === 'bounty_resolve') return { ok: true, outcome: payload.outcome, settled: true };
      if (payload.action === 'list_unsettled_bounties') return { ok: true, items: [{ id: DIAG_ID, state: 'deleted', bountyStatus: 'review_requested', bountyAmount: 100 }] };
    }
    return { ok: true };
  };
  const ops = createSolioMentorOps({
    store, now: () => clock.t, gateway, outboxSecret: () => SECRET, origin: ORIGIN,
    staff: () => (staffUser ? { user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: staffSynk } } : null),
    mentorIdentity: async () => (mentorSynk ? { user: { synkUserId: mentorSynk }, csrfToken: 'cust-csrf' } : null),
    requireMentorCsrf: (req, auth) => { if (req.headers['x-csrf-token'] !== auth.csrfToken) throw Object.assign(new Error('CSRF'), { status: 403, code: 'CSRF' }); },
    headers: type => ({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }),
  });
  try {
    // 1. 회사 관리자만 로그인(공식 멘토 미등록): capabilities에서 diagnostics=true, bizplanMentor=false
    const capAdmin = await call(ops, 'GET', '/api/mentor-portal/capabilities');
    assert.equal(capAdmin.status, 200);
    assert.equal(capAdmin.json.isAdmin, true);
    assert.equal(capAdmin.json.diagnostics, true);
    assert.equal(capAdmin.json.bizplanMentor, false);
    assert.equal(capAdmin.json.adminCsrfToken, 'staff-csrf');
    // 사업계획서 탭은 여전히 공식 멘토 전용(401)
    assert.equal((await call(ops, 'GET', '/api/mentor-portal/assignments')).status, 401);

    // 2. 관리자가 진단 목록 조회 + 상세 열람 + 직접 답변(allowPublicShare 기본 false)
    const listAdm = await call(ops, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(listAdm.status, 200);
    assert.equal(listAdm.json.actorRole, 'admin');
    assert.equal(listAdm.json.items.length, 1);
    assert.equal(calls.at(-1)[0], 'community-diagnostics-ops');
    assert.equal(calls.at(-1)[1].actorUserId, ADMIN_SYNK);

    // 관리자 CSRF 누락 시 403 CSRF
    assert.equal((await call(ops, 'POST', '/api/mentor-portal/diagnostics/detail', { body: { diagnosticId: DIAG_ID }, headers: { origin: ORIGIN } })).status, 403);
    const detAdm = await adminPost(ops, '/api/mentor-portal/diagnostics/detail', { diagnosticId: DIAG_ID });
    assert.equal(detAdm.status, 200);
    assert.equal(detAdm.json.diagnostic.id, DIAG_ID);
    assert.equal(detAdm.json.watermark.alias, '유호');
    assert.equal(detAdm.head['Cache-Control'], 'no-store, private');

    const repAdm = await adminPost(ops, '/api/mentor-portal/diagnostics/reply', {
      diagnosticId: DIAG_ID, summary: '메일 OAuth 권한 만료', steps: ['설정을 엽니다', '다시 연결합니다'], prevention: '월 1회 점검',
    });
    assert.equal(repAdm.status, 200);
    assert.equal(repAdm.json.reply.allowPublicShare, false);

    // 3. 멘토 등록 + 활성화 → 관리자가 멘토에게 배정 + 정산/종료
    const m = ops.registerMentor('admin-1', { alias: '진단멘토', field: 'general', careerSummary: '5년', realName: '김멘토', bank: '신한', accountNumber: '110-123-456789', synkUserId: MENTOR_SYNK });
    ops.updateMentor('admin-1', m.mentorId, { action: 'trial', passed: true });
    const row = store.get(ops.kinds.mentor, m.mentorId);
    store.put(ops.kinds.mentor, m.mentorId, { ...row, ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion, ndaSignedAt: new Date(clock.t).toISOString() });
    ops.updateMentor('admin-1', m.mentorId, { action: 'activate' });

    const assigned = await adminPost(ops, '/api/admin/solio-mentor/diagnostics/assign', { diagnosticId: DIAG_ID, mentorId: m.mentorId });
    assert.equal(assigned.status, 200);
    assert.equal(assigned.json.mentor.alias, '진단멘토');
    assert.equal((await adminPost(ops, '/api/admin/solio-mentor/diagnostics/close', { diagnosticId: DIAG_ID, reason: '고객 요청 취소' })).json.refunded, true);
    assert.equal((await adminPost(ops, '/api/admin/solio-mentor/diagnostics/resolve-bounty', { diagnosticId: DIAG_ID, outcome: 'award', replyId: REPLY_ID, reason: '답변 완료 확인' })).json.outcome, 'award');
    assert.equal((await call(ops, 'GET', '/api/admin/solio-mentor/diagnostics/unsettled-bounties')).json.items.length, 1);

    // 4. 공식 멘토 로그인 전환 → 수락·상세·답변·검토 요청 가능, 비활성화 후 즉시 차단
    staffUser = null;
    mentorSynk = MENTOR_SYNK;
    const capMentor = await call(ops, 'GET', '/api/mentor-portal/capabilities');
    assert.equal(capMentor.status, 200);
    assert.equal(capMentor.json.bizplanMentor, true);
    assert.equal(capMentor.json.diagnostics, true);
    assert.equal(capMentor.json.isAdmin, false);

    assert.equal((await mentorPost(ops, '/api/mentor-portal/diagnostics/claim', { diagnosticId: DIAG_ID })).status, 200);
    assert.equal((await mentorPost(ops, '/api/mentor-portal/diagnostics/detail', { diagnosticId: DIAG_ID })).status, 200);
    assert.equal((await mentorPost(ops, '/api/mentor-portal/diagnostics/request-review', { diagnosticId: DIAG_ID, reason: '72시간 경과' })).json.bountyStatus, 'review_requested');

    // 비활성화하면 진단 포털 즉시 403 NOT_ACTIVE
    ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' });
    assert.equal((await call(ops, 'GET', '/api/mentor-portal/diagnostics')).json.code, 'NOT_ACTIVE');
    assert.equal((await mentorPost(ops, '/api/mentor-portal/diagnostics/claim', { diagnosticId: DIAG_ID })).json.code, 'NOT_ACTIVE');

    // r1 회귀(GB1 · GB2 · GB4 · GB6 · GB7 · CB1 · CB2 · CB3):
    // 1) GB1/GB7/CB3: 감사 로그에 비공개 diagnosticId 원문이 평문 노출되지 않으며 diag-view / diag-review-request가 분리 기록된다
    const audits = store.all(ops.kinds.audit);
    assert.ok(audits.some(a => a.action === 'diag-view'), 'diag-view 감사가 분리 기록된다');
    assert.ok(audits.some(a => a.action === 'diag-review-request'), 'diag-review-request 감사가 기록된다');
    assert.ok(!audits.some(a => String(a.target || '').includes(DIAG_ID) || String(a.note || '').includes(DIAG_ID)), '회사 감사 로그에 비공개 진단 ID 원문을 남기지 않는다');

    // 2) GB6/CB2: diagnostics/reply가 16KB 초과~32KB 이하 한국어 본문을 수용한다(10단계×400자+요약+예방+규칙 ≈ 21KB)
    ops.updateMentor('admin-1', m.mentorId, { action: 'activate' });
    const bigReply = await mentorPost(ops, '/api/mentor-portal/diagnostics/reply', {
      diagnosticId: DIAG_ID,
      summary: '가'.repeat(390),
      steps: Array.from({ length: 10 }, () => '나'.repeat(390)),
      prevention: '다'.repeat(580),
      suggestedRule: '라'.repeat(1900),
    });
    assert.equal(bigReply.status, 200, '16KB 초과 32KB 이하 한국어 진단 답변 허용');

    // 3) GB4/CB1: staff.body.csrfToken이 undefined일 때 헤더 없는 요청이 undefined===undefined로 통과하지 않는다
    mentorSynk = null;
    staffUser = { id: 'admin-1', name: '유호', active: true, role: 'admin' };
    const opsNoCsrf = createSolioMentorOps({
      store, now: () => clock.t, gateway, outboxSecret: () => SECRET, origin: ORIGIN,
      staff: () => ({ user: staffUser, body: { synkIdentity: ADMIN_SYNK } }),
      mentorIdentity: async () => null,
      headers: type => ({ 'Content-Type': type }),
    });
    assert.equal((await call(opsNoCsrf, 'POST', '/api/mentor-portal/diagnostics/detail', { body: { diagnosticId: DIAG_ID }, headers: { origin: ORIGIN } })).status, 403);
    assert.equal((await call(opsNoCsrf, 'POST', '/api/admin/solio-mentor/diagnostics/close', { body: { diagnosticId: DIAG_ID, reason: '사유' }, headers: { origin: ORIGIN } })).status, 403);

    // 4) r2 GA11 · CA4: 목록 조회(GET /diagnostics) 중 게이트웨이가 NOT_ACTIVE를 돌려주면 profile_upsert로 원격 회수를 덮어쓰지 않고 그대로 NOT_ACTIVE를 반환한다
    let syncedCount = 0;
    const opsNoAutoSync = createSolioMentorOps({
      store, now: () => clock.t, outboxSecret: () => SECRET, origin: ORIGIN,
      staff: () => null,
      mentorIdentity: async () => ({ user: { synkUserId: MENTOR_SYNK }, csrfToken: 'cust-csrf' }),
      requireMentorCsrf: () => {},
      headers: type => ({ 'Content-Type': type }),
      gateway: async (fn, payload) => {
        if (fn === 'profile_upsert') { syncedCount += 1; return { ok: true }; }
        if (fn === 'community-diagnostics-ops' && payload.action === 'list_queue') {
          throw Object.assign(new Error('not active'), { status: 403, code: 'NOT_ACTIVE' });
        }
        return { ok: true };
      },
    });
    const noAutoList = await call(opsNoAutoSync, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(noAutoList.status, 403);
    assert.equal(noAutoList.json.code, 'NOT_ACTIVE');
    assert.equal(syncedCount, 0);

    // 5) B2 · GA5: 순수 운영자(고객 세션만 있고 멘토 미등록)가 고객 CSRF를 보내면 403 NOT_MENTOR가 아니라 403 CSRF,
    //    관리자 겸 활성 멘토가 멘토 CSRF로 diagnostics/claim을 호출하면 멘토 행위자로 200 통과
    const NON_MENTOR_SYNK = '88888888-8888-4888-8888-888888888888';
    const opsPureAdmin = createSolioMentorOps({
      store, now: () => clock.t, gateway, outboxSecret: () => SECRET, origin: ORIGIN,
      staff: () => ({ user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: ADMIN_SYNK } }),
      mentorIdentity: async () => ({ user: { synkUserId: NON_MENTOR_SYNK }, csrfToken: 'cust-csrf' }),
      requireMentorCsrf: (req, auth) => { if (req.headers['x-csrf-token'] !== auth.csrfToken) throw Object.assign(new Error('CSRF'), { status: 403, code: 'CSRF' }); },
      headers: type => ({ 'Content-Type': type }),
    });
    const pureAdmRes = await call(opsPureAdmin, 'POST', '/api/mentor-portal/diagnostics/detail', { body: { diagnosticId: DIAG_ID }, headers: { origin: ORIGIN, 'x-csrf-token': 'cust-csrf' } });
    assert.equal(pureAdmRes.status, 403);
    assert.equal(pureAdmRes.json.code, 'CSRF');

    const opsDual = createSolioMentorOps({
      store, now: () => clock.t, gateway, outboxSecret: () => SECRET, origin: ORIGIN,
      staff: () => ({ user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: ADMIN_SYNK } }),
      mentorIdentity: async () => ({ user: { synkUserId: MENTOR_SYNK }, csrfToken: 'cust-csrf' }),
      requireMentorCsrf: (req, auth) => { if (req.headers['x-csrf-token'] !== auth.csrfToken) throw Object.assign(new Error('CSRF'), { status: 403, code: 'CSRF' }); },
      headers: type => ({ 'Content-Type': type }),
    });
    const dualClaim = await call(opsDual, 'POST', '/api/mentor-portal/diagnostics/claim', { body: { diagnosticId: DIAG_ID }, headers: { origin: ORIGIN, 'x-csrf-token': 'cust-csrf' } });
    assert.equal(dualClaim.status, 200);

    // 6) GA8 · GA11 · GA19 · Fable M1~M5: 키셋 cursor 검증(hasMore without cursor 502), 동기화 이력 멘토 link 차단(409), 활성화 응답 유실 시 remoteDirty 마킹 및 sync 해제
    const pageRes = await call(ops, 'GET', '/api/admin/solio-mentor/diagnostics/unsettled-bounties?cursor=2026-12-09T03:00:00.000Z|2026-12-09T03:00:00.000Z|' + DIAG_ID);
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.json.hasMore, false);
    assert.equal(pageRes.json.nextCursor, null);
    const badCursorOps = createSolioMentorOps({
      store, now: () => clock.t, outboxSecret: () => SECRET, origin: ORIGIN,
      staff: () => ({ user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: ADMIN_SYNK } }),
      headers: type => ({ 'Content-Type': type }),
      gateway: async () => ({ ok: true, items: [], hasMore: true, nextCursor: null }),
    });
    assert.equal((await call(badCursorOps, 'GET', '/api/admin/solio-mentor/diagnostics/unsettled-bounties')).status, 502);
    // 이미 활성화된 멘토에 HTTP link로 다른 계정 덮어쓰기 시도 → 409 MENTOR_ACCOUNT_LOCKED (원격 소유자 불변식 보호)
    const lockLinkRes = await adminPost(ops, `/api/admin/solio-mentor/mentors/${m.mentorId}`, { action: 'link', synkUserId: '77777777-7777-4777-8777-777777777777' });
    assert.equal(lockLinkRes.status, 409);
    assert.equal(lockLinkRes.json.code, 'MENTOR_ACCOUNT_LOCKED');
    // 활성화 중 원격 503(응답 유실 가능) 시 remoteDirty:true 마킹 → /sync 성공 시 remoteSyncPending:false 해제
    ops.updateMentor('admin-1', m.mentorId, { action: 'deactivate' });
    const flakyOps = createSolioMentorOps({
      store, now: () => clock.t, outboxSecret: () => SECRET, origin: ORIGIN,
      staff: () => ({ user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: ADMIN_SYNK } }),
      headers: type => ({ 'Content-Type': type }),
      gateway: async () => { throw Object.assign(new Error('timeout'), { status: 502, code: 'UPSTREAM' }); },
    });
    assert.equal((await adminPost(flakyOps, `/api/admin/solio-mentor/mentors/${m.mentorId}`, { action: 'activate' })).status, 503);
    assert.equal(store.get(ops.kinds.mentor, m.mentorId).remoteDirty, true);
    const syncedRes = await adminPost(ops, `/api/admin/solio-mentor/mentors/${m.mentorId}/sync`, {});
    assert.equal(syncedRes.status, 200);
    assert.equal(syncedRes.json.ok, true);
    assert.equal(store.get(ops.kinds.mentor, m.mentorId).remoteDirty, false);
    const listAfterSync = await call(ops, 'GET', '/api/admin/solio-mentor/mentors');
    assert.equal(listAfterSync.json.mentors.find(x => x.mentorId === m.mentorId).remoteSyncPending, false);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('멘토 웹 포털 화면(3단계): 관리자 자동 커뮤니티 진단 탭 진입, 6항목 진단서 열람, allowPublicShare 기본 해제 답변 제출', async () => {
  const DIAG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let replySent = null;
  const page = fakePage(async (path, body) => {
    if (path === '/api/mentor-portal/capabilities') {
      return okReply({ ok: true, bizplanMentor: false, diagnostics: true, isAdmin: true, alias: '유호', adminCsrfToken: 'adm-csrf' });
    }
    if (path === '/api/mentor-portal/diagnostics') {
      return okReply({ ok: true, actorRole: 'admin', items: [{ id: DIAG_ID, state: 'open', feature: '자동 답장', symptomSummary: '권한 오류', bountyAmount: 100, bountyStatus: 'escrowed', createdAt: '2026-12-09T03:00:00Z' }], mentors: [] });
    }
    if (path === '/api/admin/solio-mentor/diagnostics/unsettled-bounties') return okReply({ ok: true, items: [] });
    if (path === '/api/mentor-portal/diagnostics/detail') {
      return okReply({
        ok: true,
        diagnostic: { id: DIAG_ID, state: 'open', feature: '자동 답장', symptom: '메일 연결 권한 오류', environment: { appVersion: '2.4.0', platform: 'win32', arch: 'x64', aiTool: 'cli_claude', recentErrorCodes: ['ERR_401'] }, triedSteps: ['재시작'], suspectedCauses: ['토큰 만료'], humanAsk: '해결 순서 알려 주세요', bountyAmount: 100, bountyStatus: 'escrowed' },
        replies: [],
        watermark: { alias: '유호', viewedAt: '2026-12-09T03:05:00Z' },
      });
    }
    if (path === '/api/mentor-portal/diagnostics/reply') { replySent = body; return okReply({ ok: true, reply: { id: 'r1', ...body } }); }
    return { status: 404, data: {} };
  }, { csrf: 'adm-csrf' });
  await page.flush();
  assert.equal(page.tabs.hidden, false);
  assert.ok(page.tabs.textContent.includes('커뮤니티 진단 요청'));
  assert.ok(!page.tabs.textContent.includes('사업계획서 멘토'), '관리자 전용 세션은 사업계획서 탭을 열지 않는다');
  assert.ok(page.text().includes('100 크레딧 예치됨'));
  await page.click(page.button('열기'));
  for (const label of ['관련 기능', '증상 요약', '확인된 환경', '시도해 본 조치', '의심되는 원인', '사람에게 확인할 질문']) {
    assert.ok(page.text().includes(label), '진단서 항목명 표시: ' + label);
  }
  assert.equal(page.byId('mr-diag-share').checked, false, '공개 공유 동의 체크박스는 기본 해제(fail-closed)');
  page.byId('mr-diag-sum').value = 'OAuth 권한 만료';
  page.byId('mr-diag-steps').value = '설정 열기\n메일 다시 연결';
  page.byId('mr-diag-prev').value = '월 1회 연결 점검';
  await page.click(page.button('해결 답변 보내기'));
  assert.equal(replySent.diagnosticId, DIAG_ID);
  assert.deepEqual(replySent.steps, ['설정 열기', '메일 다시 연결']);
  assert.equal(replySent.allowPublicShare, false);
});

test('r4 회귀(GA1·GA2·GA5·GA11·GA12·GA13·GA14·GA15·GA17·GA18·A2·A3·A5·A7): WAL 선기록, trial 재통과 동기화, dirty deactivate 회수, /sync 응답 유실 보호, 레거시 link 잠금, 배정 정지 capabilities 차단, 201행·nextOffset 키셋 합성', async () => {
  const ADMIN_SYNK = '99999999-9999-4999-8999-999999999999';
  const SYNK_A = '11111111-1111-4111-8111-111111111111';
  const SYNK_B = '22222222-2222-4222-8222-222222222222';
  const SYNK_C = '33333333-3333-4333-8333-333333333333';
  const directory = mkdtempSync(join(tmpdir(), 'synk-mentor-r4-'));
  const store = new Store(directory);
  const clock = { t: Date.parse('2026-12-09T03:00:00Z') };
  const gwCalls = [];
  let failGateway = false;
  let gatewayItemsMode = '201';
  const makeItems = n => Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    state: i % 2 === 0 ? 'open' : 'assigned',
    bountyAmount: 100,
    bountyExpiresAt: '2026-12-23T00:00:00.000Z',
    createdAt: new Date(clock.t + i * 1000).toISOString(),
  }));
  const gateway = async (fn, payload) => {
    gwCalls.push([fn, payload]);
    if (failGateway) throw Object.assign(new Error('timeout'), { status: 502, code: 'UPSTREAM' });
    if (fn === 'profile_upsert') return { ok: true };
    if (fn === 'community-diagnostics-ops') {
      if (gatewayItemsMode === 'keyset') {
        const all = makeItems(201);
        if (!payload.cursor) return { ok: true, items: all.slice(0, 200), hasMore: true, nextCursor: 'page2' };
        if (payload.cursor === 'page2') return { ok: true, items: all.slice(200), hasMore: false, nextCursor: null };
        return { ok: true, items: [], hasMore: false, nextCursor: null };
      }
      if (gatewayItemsMode === 'over200') return { ok: true, items: makeItems(201) };
      if (gatewayItemsMode === 'broken_hasmore') return { ok: true, items: [{ id: 'not-a-uuid' }], hasMore: true };
    }
    return { ok: true };
  };
  let mentorSynk = null;
  let staffUser = { id: 'admin-1', name: '유호', active: true, role: 'admin' };
  const ops = createSolioMentorOps({
    store, now: () => clock.t, gateway, outboxSecret: () => SECRET, origin: ORIGIN,
    staff: () => (staffUser ? { user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: ADMIN_SYNK } } : null),
    mentorIdentity: async () => (mentorSynk ? { user: { synkUserId: mentorSynk }, csrfToken: 'cust-csrf' } : null),
    requireMentorCsrf: (req, auth) => { if (req.headers['x-csrf-token'] !== auth.csrfToken) throw Object.assign(new Error('CSRF'), { status: 403, code: 'CSRF' }); },
    headers: type => ({ 'Content-Type': type }),
  });
  try {
    // 1) GA1 · GA12: 원격 활성화 성공 직후 최종 로컬 store.put 실패(500)해도 WAL로 remoteDirty:true가 남아 link 변경이 409 차단된다
    const reg = await adminPost(ops, '/api/admin/solio-mentor/mentors', { ...PORTAL_REG, alias: '월멘토', synkUserId: SYNK_A });
    assert.equal(reg.status, 201);
    const mid = reg.json.mentorId;
    await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'trial', passed: true });
    store.put(ops.kinds.mentor, mid, { ...store.get(ops.kinds.mentor, mid), ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion });
    const origPut = store.put.bind(store);
    let failSecondPut = 0;
    store.put = (kind, key, val) => {
      if (kind === ops.kinds.mentor && key === mid && val.active === true) {
        failSecondPut++;
        throw new Error('DISK_FULL');
      }
      return origPut(kind, key, val);
    };
    const actFail = await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'activate' });
    store.put = origPut;
    assert.equal(actFail.status, 500);
    assert.equal(failSecondPut, 1);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, true, 'WAL로 remoteDirty:true가 디스크에 남는다');
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'link', synkUserId: SYNK_B })).status, 409);

    // 2) A2 · A7: remoteDirty:true가 남은 비활성 멘토에게 deactivate 호출 시 원격 active:false를 보내 권한을 회수하고 remoteDirty를 정리한다
    gwCalls.length = 0;
    const deactDirty = await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'deactivate' });
    assert.equal(deactDirty.status, 200);
    assert.equal(gwCalls.filter(([fn, p]) => fn === 'profile_upsert' && p.active === false).length, 1);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, false);

    // 3) GA2 · A3: 활성 멘토에게 trial.passed=false → true 정정 시 두 번째 요청도 원격 profile_upsert(active:true)를 호출한다
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'activate' })).status, 200);
    gwCalls.length = 0;
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'trial', passed: false })).status, 200);
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'trial', passed: true })).status, 200);
    assert.deepEqual(gwCalls.filter(([fn]) => fn === 'profile_upsert').map(([, p]) => p.active), [false, true]);

    // 4) GA17: 배정 정지 상태에서 activate 후 capabilities.diagnostics는 false, 포털 diagnostics는 403 NOT_ACTIVE
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'deactivate' })).status, 200);
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'pause' })).status, 200);
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'activate' })).status, 200);
    staffUser = null;
    mentorSynk = SYNK_A;
    const capPaused = await call(ops, 'GET', '/api/mentor-portal/capabilities');
    assert.equal(capPaused.status, 200);
    assert.equal(capPaused.json.diagnostics, false, '배정 정지 중에는 커뮤니티 진단 탭을 열지 않는다');
    const listPaused = await call(ops, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(listPaused.status, 403);
    assert.equal(listPaused.json.code, 'NOT_ACTIVE');
    staffUser = { id: 'admin-1', name: '유호', active: true, role: 'admin' };
    mentorSynk = null;

    // 5) A5: 첫 활성화 전 신규 멘토의 /sync 응답 유실 시 remoteDirty:true가 남아 link 변경이 409 차단된다
    const reg2 = await adminPost(ops, '/api/admin/solio-mentor/mentors', { ...PORTAL_REG, alias: '신규멘토', synkUserId: SYNK_B });
    assert.equal(reg2.status, 201);
    const mid2 = reg2.json.mentorId;
    failGateway = true;
    const syncFail = await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid2}/sync`, {});
    assert.ok(syncFail.status >= 500, '원격 오류 시 5xx 반환');
    failGateway = false;
    assert.equal(store.get(ops.kinds.mentor, mid2).remoteDirty, true);
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid2}`, { action: 'link', synkUserId: SYNK_C })).status, 409);

    // 6) r4 GA11·GA15 + r5 GA3 + r6 GA1·GA12: 원격 이력 레거시 행 409 차단, 같은 계정 link 시 remoteDirty 보존, 구판 계좌 변경 후에도 오기입 정정 200 허용
    const legRow = { ...store.get(ops.kinds.mentor, mid2), mentorId: '44444444-4444-4444-8444-444444444444', alias: '레거시멘토', synkUserId: SYNK_C, active: false, trialPassed: true, ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion, remoteDirty: true };
    delete legRow.remoteSynced;
    store.put(ops.kinds.mentor, legRow.mentorId, legRow);
    // r6 GA1: 같은 계정 link 재호출 시 remoteDirty:true가 지워지지 않는다
    const sameLink = await adminPost(ops, `/api/admin/solio-mentor/mentors/${legRow.mentorId}`, { action: 'link', synkUserId: SYNK_C });
    assert.equal(sameLink.status, 200);
    assert.equal(sameLink.json.remoteSyncPending, true);
    assert.equal(store.get(ops.kinds.mentor, legRow.mentorId).remoteDirty, true);
    const legLink = await adminPost(ops, `/api/admin/solio-mentor/mentors/${legRow.mentorId}`, { action: 'link', synkUserId: '55555555-5555-4555-8555-555555555555' });
    assert.equal(legLink.status, 409);
    assert.equal(legLink.json.code, 'MENTOR_ACCOUNT_LOCKED');

    // r6 GA12: 구판 초기 등록 행에서 계좌(payout)만 수정해 updatedAt이 바뀌었어도 원격 미접촉이면 오기입 link 정정 200 허용
    const pureLegacy = { ...store.get(ops.kinds.mentor, mid2), mentorId: '66666666-6666-4666-8666-666666666666', alias: '구판신규멘토', synkUserId: '55555555-5555-4555-8555-555555555555', active: false, trialPassed: false, ndaVersion: null, ndaSignedAt: null };
    delete pureLegacy.remoteSynced;
    delete pureLegacy.remoteDirty;
    store.put(ops.kinds.mentor, pureLegacy.mentorId, pureLegacy);
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${pureLegacy.mentorId}`, { action: 'payout', bank: '신한은행', accountNumber: '110-123-456789' })).status, 200);
    const pureLegLink = await adminPost(ops, `/api/admin/solio-mentor/mentors/${pureLegacy.mentorId}`, { action: 'link', synkUserId: '77777777-7777-4777-8777-777777777777' });
    assert.equal(pureLegLink.status, 200, '구판 미접촉 행은 계좌 수정 후에도 오기입 정정을 허용한다');

    // r5 GA4: 이미 로컬 배정 가능한 멘토에게 명시적 activate 재호출 시 원격 profile_upsert(active:true)를 다시 동기화한다
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'resume' })).status, 200);
    gwCalls.length = 0;
    assert.equal((await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'activate' })).status, 200);
    assert.equal(gwCalls.filter(([fn, p]) => fn === 'profile_upsert' && p.active === true).length, 1);

    // 7) 신형 키셋/불투명 커서 단일 계약: 2페이지 도달(불투명 커서 page2 포함) 및 200건 초과 · 커서 누락 hasMore 502 거절
    gatewayItemsMode = 'keyset';
    const u1 = await call(ops, 'GET', '/api/admin/solio-mentor/diagnostics/unsettled-bounties');
    assert.equal(u1.status, 200);
    assert.equal(u1.json.items.length, 200);
    assert.equal(u1.json.hasMore, true);
    assert.equal(u1.json.nextCursor, 'page2');
    const u2 = await call(ops, 'GET', '/api/admin/solio-mentor/diagnostics/unsettled-bounties?cursor=page2');
    assert.equal(u2.status, 200);
    assert.equal(u2.json.items.length, 1);
    assert.equal(u2.json.items[0].id, '00000000-0000-4000-8000-000000000201');
    assert.equal(u2.json.hasMore, false);

    const p1 = await call(ops, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(p1.status, 200);
    assert.equal(p1.json.items.length, 200);
    assert.equal(p1.json.nextCursor, 'page2');
    const p2 = await call(ops, 'GET', '/api/mentor-portal/diagnostics?cursor=page2');
    assert.equal(p2.status, 200);
    assert.equal(p2.json.items.length, 1);
    assert.equal(p2.json.items[0].id, '00000000-0000-4000-8000-000000000201');

    for (const badMode of ['over200', 'broken_hasmore']) {
      gatewayItemsMode = badMode;
      assert.equal((await call(ops, 'GET', '/api/admin/solio-mentor/diagnostics/unsettled-bounties')).status, 502, badMode);
      assert.equal((await call(ops, 'GET', '/api/mentor-portal/diagnostics')).status, 502, badMode);
    }
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('app-final 회귀(GB1·GB2·GB3·GB4·GB5·GB6·GB8·GB9·GB10·B1): 원격회수 덮어쓰기 차단, 권한없는 관리자+멘토 공존, 관리자 세션 재검증, 평점정정 양방향 WAL 동기화, 정산 영수증 검증, 구판 link 허용', async () => {
  const SYNK_ADM = 'aaaaaaaa-1111-4111-8111-111111111111';
  const SYNK_M = 'bbbbbbbb-2222-4222-8222-222222222222';
  const SYNK_M2 = 'cccccccc-3333-4333-8333-333333333333';
  const DIAG_ID = 'dddddddd-4444-4444-8444-444444444444';
  const directory = mkdtempSync(join(tmpdir(), 'synk-mentor-final-'));
  const store = new Store(directory);
  const clock = { t: Date.parse('2026-12-09T04:00:00Z') };
  const gwCalls = [];
  let staffUser = { id: 'admin-1', name: '일반관리자', active: true, role: 'admin' };
  let mentorSynk = null;
  let adminAllowedOnEdge = true;
  let mentorNotActiveOnEdge = false;
  let emptyBountyResolve = false;
  let dropItemsField = false;
  const ops = createSolioMentorOps({
    store,
    now: () => clock.t,
    origin: ORIGIN,
    staff: () => (staffUser ? { user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: SYNK_ADM } } : null),
    mentorIdentity: async () => (mentorSynk ? { user: { synkUserId: mentorSynk } } : null),
    requireMentorCsrf: () => {},
    gateway: async (fn, payload) => {
      gwCalls.push([fn, payload]);
      if (fn === 'profile_upsert') return { ok: true };
      if (fn === 'community-diagnostics-ops') {
        if (payload.actorRole === 'admin' && !adminAllowedOnEdge) {
          throw Object.assign(new Error('NOT_ALLOWED'), { status: 403, code: 'NOT_ALLOWED' });
        }
        if (payload.actorRole === 'mentor' && mentorNotActiveOnEdge) {
          throw Object.assign(new Error('NOT_ACTIVE'), { status: 403, code: 'NOT_ACTIVE' });
        }
        if (payload.action === 'list_queue') {
          if (dropItemsField) return { ok: true };
          return { ok: true, items: [], hasMore: false, nextCursor: null };
        }
        if (payload.action === 'read_detail') {
          if (staffUser && staffUser.role === 'admin' && payload._revokeDuringRead) staffUser = { ...staffUser, role: 'member' };
          return { ok: true, diagnostic: { id: DIAG_ID }, replies: [] };
        }
        if (payload.action === 'assign') return { ok: true, diagnostic: { id: DIAG_ID, assignedMentorId: payload.mentorId, assignedUserId: payload.expectedMentorUserId } };
        if (payload.action === 'bounty_resolve') return emptyBountyResolve ? { ok: true } : { ok: true, outcome: payload.outcome, settled: true };
      }
      return { ok: true };
    },
  });
  try {
    // 멘토 등록 · 서약 · 시험 · 활성화(remoteSynced:true)
    const reg = await adminPost(ops, '/api/admin/solio-mentor/mentors', { ...PORTAL_REG, alias: '멘토F', synkUserId: SYNK_M });
    const mid = reg.json.mentorId;
    store.put(ops.kinds.mentor, mid, { ...store.get(ops.kinds.mentor, mid), ndaVersion: SOLIO_MENTOR_SETTINGS.ndaVersion, ndaSignedAt: new Date(clock.t).toISOString() });
    await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'trial', passed: true });
    await adminPost(ops, `/api/admin/solio-mentor/mentors/${mid}`, { action: 'activate' });

    // GB3: 비공개 상세 요청 본문 수신 중 회사 관리자 역할이 회수되면 Edge 호출 전 403 NOT_ALLOWED 차단
    let detailCalled = 0;
    const opsRevoke = createSolioMentorOps({
      store,
      now: () => clock.t,
      origin: ORIGIN,
      staff: () => (staffUser ? { user: staffUser, body: { csrfToken: 'staff-csrf', synkIdentity: SYNK_ADM } } : null),
      mentorIdentity: async () => null,
      gateway: async () => { detailCalled++; return { ok: true, diagnostic: { id: DIAG_ID }, replies: [] }; },
    });
    const revChunks = (async function* () {
      yield Buffer.from('{"diagnosticId":');
      staffUser = { ...staffUser, role: 'member' };
      yield Buffer.from(`"${DIAG_ID}"}`);
    })();
    const revDetail = await call(opsRevoke, 'POST', '/api/mentor-portal/diagnostics/detail', { chunks: revChunks, headers: { origin: ORIGIN, 'x-csrf-token': 'staff-csrf', 'content-type': 'application/json' } });
    assert.equal(revDetail.status, 403);
    assert.equal(detailCalled, 0);
    staffUser = { id: 'admin-1', name: '일반관리자', active: true, role: 'admin' };

    // GB1: 이미 remoteSynced:true인 멘토가 원격 NOT_ACTIVE를 받으면 profile_upsert(active:true)로 회수를 덮어쓰지 않고 403 반환
    gwCalls.length = 0;
    staffUser = null;
    mentorSynk = SYNK_M;
    mentorNotActiveOnEdge = true;
    const revList = await call(ops, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(revList.status, 403);
    assert.equal(gwCalls.filter(([fn]) => fn === 'profile_upsert').length, 0, '이미 동기화된 멘토의 원격 회수는 덮어쓰지 않는다');
    mentorNotActiveOnEdge = false;

    // GB2 · B1: 진단 운영 권한 없는 관리자 + 활성 멘토 공존 → capabilities isAdmin:false, diagnostics:true, 목록 멘토 폴백, assign profile_upsert 0회
    staffUser = { id: 'admin-1', name: '일반관리자', active: true, role: 'admin' };
    mentorSynk = SYNK_M;
    adminAllowedOnEdge = false;
    const capCo = await call(ops, 'GET', '/api/mentor-portal/capabilities');
    assert.equal(capCo.status, 200);
    assert.equal(capCo.json.isAdmin, false);
    assert.equal(capCo.json.diagnostics, true);
    assert.equal(capCo.json.alias, '멘토F');
    const listCo = await call(ops, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(listCo.status, 200);
    assert.equal(listCo.json.actorRole, 'mentor');
    gwCalls.length = 0;
    const denyAssign = await adminPost(ops, '/api/admin/solio-mentor/diagnostics/assign', { diagnosticId: DIAG_ID, mentorId: mid });
    assert.equal(denyAssign.status, 403);
    assert.equal(gwCalls.filter(([fn]) => fn === 'profile_upsert').length, 0, '권한 없는 관리자 assign에서 profile_upsert를 선실행하지 않는다');
    adminAllowedOnEdge = true;

    // GB6: Edge가 outcome 없이 { ok:true }만 반환하면 502 GATEWAY 차단
    emptyBountyResolve = true;
    const badResolve = await adminPost(ops, '/api/admin/solio-mentor/diagnostics/resolve-bounty', { diagnosticId: DIAG_ID, outcome: 'refund', reason: '환불 확인' });
    assert.equal(badResolve.status, 502);
    emptyBountyResolve = false;

    // GB9: 응답에 items가 빠지면 빈 목록으로 속이지 않고 502 GATEWAY
    dropItemsField = true;
    const noItems = await call(ops, 'GET', '/api/mentor-portal/diagnostics');
    assert.equal(noItems.status, 502);
    dropItemsField = false;

    // GB4 · GB5: 저평점 3건 자동 정지(WAL remoteDirty:true + profile_upsert false) 및 늦은 5점 평점 정정 복구(profile_upsert true) 양방향 동기화
    gwCalls.length = 0;
    const sendOutbox = (id, stars, t) => ops.recordLedgerEvent({ eventId: id, type: 'rated', mentorId: mid, stars, at: new Date(t).toISOString() });
    sendOutbox('ev-r-1', 1, clock.t + 1000);
    sendOutbox('ev-r-2', 1, clock.t + 3000);
    sendOutbox('ev-r-3', 1, clock.t + 4000);
    // GB4: recordLedgerEvent만으로 정지됐을 때(후속 원격 호출 전 중단 시뮬레이션) 이미 remoteDirty:true가 영속 기록됨
    assert.equal(store.get(ops.kinds.mentor, mid).assignmentPaused, true);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, true, '자동 정지는 이벤트 커밋과 같은 트랜잭션에 remoteDirty:true를 남긴다');
    // GB5: HTTP outbox 경로로 첫째와 둘째 사이 시각의 5점 평가가 도착해 자동 정지가 풀리면 원격 profile_upsert(active:true)가 호출된다
    const hmacKey = 'outbox-secret-for-test-12345678901234567890';
    const ops2 = createSolioMentorOps({
      store,
      now: () => clock.t + 5000,
      origin: ORIGIN,
      outboxSecret: () => hmacKey,
      gateway: async (fn, payload) => { gwCalls.push([fn, payload]); return { ok: true }; },
    });
    const outboxTime = clock.t + 5000;
    const body5 = JSON.stringify({ eventId: 'ev-r-4', type: 'rated', mentorId: mid, stars: 5, at: new Date(clock.t + 2000).toISOString() });
    const sig = createHmac('sha256', hmacKey).update(`${outboxTime}.`).update(body5).digest('hex');
    const res5 = await call(ops2, 'POST', '/api/admin/solio-mentor/outbox', { raw: body5, headers: { 'x-synk-outbox-time': String(outboxTime), 'x-synk-outbox-signature': sig } });
    assert.equal(res5.status, 200);
    assert.equal(store.get(ops.kinds.mentor, mid).assignmentPaused, false);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, false);
    assert.deepEqual(gwCalls.filter(([fn]) => fn === 'profile_upsert').map(([, p]) => p.active), [true], '자동 정지 해제 시 원격 active:true 동기화');

    // GB8: 구판에서 초기 mentor-link 기록만 있는 미접촉 비활성 행은 계정 오기입 정정 200 허용
    const legacyLinkId = 'eeeeeeee-5555-4555-8555-555555555555';
    const leg = { ...store.get(ops.kinds.mentor, mid), mentorId: legacyLinkId, alias: '구판링크멘토', synkUserId: SYNK_M2, active: false, trialPassed: false, assignmentPaused: false, ndaVersion: null, ndaSignedAt: null, pausedBy: null, ratings: { count: 0 } };
    delete leg.remoteSynced;
    delete leg.remoteDirty;
    store.put(ops.kinds.mentor, legacyLinkId, leg);
    store.put(ops.kinds.audit, 'aud-legacy-link', { id: 'aud-legacy-link', actor: 'admin-1', action: 'mentor-link', target: legacyLinkId, at: new Date(clock.t).toISOString() });
    const fixLeg = await adminPost(ops, `/api/admin/solio-mentor/mentors/${legacyLinkId}`, { action: 'link', synkUserId: 'ffffffff-6666-4666-8666-666666666666' });
    assert.equal(fixLeg.status, 200, '구판 초기 mentor-link 감사만 있는 행은 계정 정정을 허용한다');

    // GB10: createMentorGateway가 상위 HTTP 400을 502가 아니라 400으로 전달한다
    const gw400 = createMentorGateway({
      env: { SOLIO_MENTOR_OPS_URL: 'https://ops.example/fn', SOLIO_MENTOR_OPS_KEY: 'k'.repeat(40) },
      fetchImpl: async () => new Response(JSON.stringify({ ok: false, error: { code: 'VALUE' } }), { status: 400 }),
    });
    await assert.rejects(() => gw400('profile_upsert', {}), err => err.status === 400 && err.code === 'VALUE');

    // app-final-r2 · r3 회귀(A2 · GA1 · GA4 · GA5 · GA8 · GA12 · GA13 · CA1 · CA3):
    // 1) A2 · GA12 · r3 GA4: 평점 미동기화(ratingSyncPending:true) 재전송은 원격 회수를 재시도하되, 평점과 무관한 remoteDirty는 과거 평점 재전송이 덮어쓰지 않는다
    const mPaused = store.get(ops.kinds.mentor, mid);
    store.put(ops.kinds.mentor, mid, { ...mPaused, assignmentPaused: true, remoteDirty: true, ratingSyncPending: true, ratingSyncTargetActive: false, ratingSyncEventId: 'ev-r-3' });
    gwCalls.length = 0;
    const dupBody = JSON.stringify({ eventId: 'ev-r-3', type: 'rated', mentorId: mid, stars: 1, at: new Date(clock.t + 4000).toISOString() });
    const dupTime = clock.t + 6000;
    const dupSig = createHmac('sha256', hmacKey).update(`${dupTime}.`).update(dupBody).digest('hex');
    const dupRes = await call(ops2, 'POST', '/api/admin/solio-mentor/outbox', { raw: dupBody, headers: { 'x-synk-outbox-time': String(dupTime), 'x-synk-outbox-signature': dupSig } });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.json.duplicate, true);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, false);
    assert.equal(store.get(ops.kinds.mentor, mid).ratingSyncPending, false);
    assert.deepEqual(gwCalls.filter(([fn]) => fn === 'profile_upsert').map(([, p]) => p.active), [false], '평점 미동기화 재전송 시 원격 회수 재시도');
    // r3 GA4: 평점 외 사유로 remoteDirty:true가 남은 활성 멘토에 과거 평점 이벤트가 재전송되어도 profile_upsert를 보내거나 remoteDirty를 지우지 않는다
    store.put(ops.kinds.mentor, mid, { ...store.get(ops.kinds.mentor, mid), assignmentPaused: false, remoteDirty: true, ratingSyncPending: false, ratingSyncEventId: null });
    gwCalls.length = 0;
    const unrelatedDup = await call(ops2, 'POST', '/api/admin/solio-mentor/outbox', { raw: dupBody, headers: { 'x-synk-outbox-time': String(dupTime), 'x-synk-outbox-signature': dupSig } });
    assert.equal(unrelatedDup.status, 200);
    assert.equal(gwCalls.filter(([fn]) => fn === 'profile_upsert').length, 0, '무관한 remoteDirty는 과거 평점 재전송으로 덮어쓰지 않는다');
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, true);
    store.put(ops.kinds.mentor, mid, { ...store.get(ops.kinds.mentor, mid), assignmentPaused: false, remoteSynced: false, remoteDirty: true });

    // 2) r3 GA5 · GA8 · CA3: assign을 먼저 호출해 404 대상에 profile_upsert 선실행을 막고, 미동기화 409 NOT_ASSIGNABLE 시에만 1회 동기화 재시도하며 assignedUserId 누락·불일치는 502 차단
    const assignSeq = [];
    let assignMode = 'not_found';
    let remoteSyncedOnce = false;
    const opsAssignChk = createSolioMentorOps({
      store, now: () => clock.t + 7000, origin: ORIGIN, outboxSecret: () => hmacKey,
      staff: () => ({ user: { id: 'admin-1', name: '관리자', active: true, role: 'admin' }, body: { csrfToken: 'staff-csrf', synkIdentity: SYNK_ADM } }),
      mentorIdentity: async () => null,
      headers: type => ({ 'Content-Type': type }),
      gateway: async (fn, payload) => {
        assignSeq.push(fn === 'community-diagnostics-ops' ? payload.action : fn);
        if (fn === 'profile_upsert') { remoteSyncedOnce = true; return { ok: true }; }
        if (fn === 'community-diagnostics-ops' && payload.action === 'assign') {
          assert.equal(payload.expectedMentorUserId, SYNK_M);
          if (assignMode === 'not_found') throw Object.assign(new Error('NOT_FOUND'), { status: 404, code: 'NOT_FOUND' });
          if (assignMode === 'sync_then_ok' && !remoteSyncedOnce) throw Object.assign(new Error('NOT_ASSIGNABLE'), { status: 409, code: 'NOT_ASSIGNABLE' });
          if (assignMode === 'missing_user') return { ok: true, diagnostic: { id: DIAG_ID, assignedMentorId: mid } };
          if (assignMode === 'mismatch_user') return { ok: true, diagnostic: { id: DIAG_ID, assignedMentorId: mid, assignedUserId: SYNK_M2 } };
          return { ok: true, diagnostic: { id: DIAG_ID, assignedMentorId: mid, assignedUserId: SYNK_M } };
        }
        return { ok: true };
      },
    });
    // GA5: 404 진단 ID에는 profile_upsert를 한 번도 호출하지 않고 remoteSynced도 유지한다
    const nfAsgn = await adminPost(opsAssignChk, '/api/admin/solio-mentor/diagnostics/assign', { diagnosticId: DIAG_ID, mentorId: mid });
    assert.equal(nfAsgn.status, 404);
    assert.deepEqual(assignSeq, ['assign']);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteSynced, false);
    // 정상 미동기화 멘토: 1차 assign(409 NOT_ASSIGNABLE) → profile_upsert → 2차 assign(200)
    assignSeq.length = 0;
    assignMode = 'sync_then_ok';
    const okAsgn = await adminPost(opsAssignChk, '/api/admin/solio-mentor/diagnostics/assign', { diagnosticId: DIAG_ID, mentorId: mid });
    assert.equal(okAsgn.status, 200);
    assert.deepEqual(assignSeq, ['assign', 'profile_upsert', 'assign']);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteSynced, true);
    // GA8 · CA3: 응답에 assignedUserId 누락 시 502 차단
    assignMode = 'missing_user';
    const missAsgn = await adminPost(opsAssignChk, '/api/admin/solio-mentor/diagnostics/assign', { diagnosticId: DIAG_ID, mentorId: mid });
    assert.equal(missAsgn.status, 502);
    assert.ok(store.all(ops.kinds.audit).some(a => a.action === 'diag-assign-unverified'));
    // GA8 · CA3: 응답 assignedUserId 불일치 시 502 차단 + remoteDirty 마킹
    assignMode = 'mismatch_user';
    const badAsgn = await adminPost(opsAssignChk, '/api/admin/solio-mentor/diagnostics/assign', { diagnosticId: DIAG_ID, mentorId: mid });
    assert.equal(badAsgn.status, 502);
    assert.equal(store.get(ops.kinds.mentor, mid).remoteDirty, true);

    // 3) GA13 · CA1: resolve-bounty 응답에 settled 누락({ ok:true, outcome:'refund' }) 시 502 차단 + 미확인 감사 기록
    const opsNoSettled = createSolioMentorOps({
      store, now: () => clock.t + 8000, origin: ORIGIN, outboxSecret: () => hmacKey,
      staff: () => ({ user: { id: 'admin-1', name: '관리자', active: true, role: 'admin' }, body: { csrfToken: 'staff-csrf', synkIdentity: SYNK_ADM } }),
      mentorIdentity: async () => null,
      headers: type => ({ 'Content-Type': type }),
      gateway: async () => ({ ok: true, outcome: 'refund' }),
    });
    const noSet = await adminPost(opsNoSettled, '/api/admin/solio-mentor/diagnostics/resolve-bounty', { diagnosticId: DIAG_ID, outcome: 'refund', reason: '환불 확인' });
    assert.equal(noSet.status, 502);
    assert.ok(store.all(ops.kinds.audit).some(a => a.action === 'diag-bounty-resolve-unverified'));

    // 4) GA4: GET /capabilities에서 Edge 503 장애 시 isAdmin:false 200으로 숨기지 않고 오류 반환
    const opsCap503 = createSolioMentorOps({
      store, now: () => clock.t + 9000, origin: ORIGIN, outboxSecret: () => hmacKey,
      staff: () => ({ user: { id: 'admin-1', name: '관리자', active: true, role: 'admin' }, body: { csrfToken: 'staff-csrf', synkIdentity: SYNK_ADM } }),
      mentorIdentity: async () => null,
      headers: type => ({ 'Content-Type': type }),
      gateway: async () => { throw Object.assign(new Error('unavailable'), { status: 503, code: 'GATEWAY' }); },
    });
    const capErr = await call(opsCap503, 'GET', '/api/mentor-portal/capabilities');
    assert.equal(capErr.status, 503);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
