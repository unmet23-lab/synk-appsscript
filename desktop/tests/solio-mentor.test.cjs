'use strict';
/* 솔리오 「사람 멘토 피드백」 1단계(설계 2절): 결정적 익명화, RFC 8785(JCS) 동의 해시, 동의 무효화, reserve → upload → confirm 원자 흐름,
   재시작 복구(서버 답으로만 판정, 종료 상태를 저장한 뒤에만 ack), 「지금 지우기」의 정직한 deleting 안내, 칸별 반영 상태 · 별점 · 이의 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const A = require('../src/solio-mentor-anonymizer.cjs');
const {createSolioMentor, mentorArgs, STEP} = require('../src/solio-mentor.cjs');

const nodeSha = s => crypto.createHash('sha256').update(typeof s === 'string' ? Buffer.from(s, 'utf8') : s).digest('hex');
const roots = [];
test.after(() => { for (const r of roots) fs.rmSync(r, {recursive: true, force: true}); });
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-mentor-')); roots.push(d); return d; };

const PLAN = [
  '# 회사 소개',
  '(주)솔리오랩은 2025년에 세운 그래놀라 회사입니다. 대표이사 홍길동이 이끕니다.',
  '연락처 010-1234-5678, 사무실 02-555-1234, 메일 ceo@solio.example.com',
  '사업자등록번호 123-45-67890, 정산 계좌 국민은행 123456-01-234567',
  '본사: 서울특별시 강남구 테헤란로 123',
  '# 시장성',
  '고객사 한빛마트에 납품합니다. 한빛마트는 매달 다시 주문합니다.',
  '# 재무 계획',
  '3년 뒤 매출 5억 원을 목표로 합니다.',
].join('\n');
const VIEW = {read: {status: 'ok', at: Date.UTC(2026, 11, 4), plan: {name: '2027_예비창업패키지_사업계획서.docx'}, paragraphs: PLAN.split('\n').map(text => ({text})),
  items: [{item: '성장 전략', thin: true}, {item: '팀 구성', thin: true}, {item: '문제 인식', thin: false}], empty: []},
  scores: {judges: [{id: 'opus', status: 'ok', scores: [{crit: '시장성', score: 1}, {crit: '수익 구조', score: 0}]}, {id: 'sonnet', status: 'ok', scores: [{crit: '시장성', score: 2}, {crit: '수익 구조', score: 1}]}]}};
const ACCOUNT = {synk_user_id: '11111111-1111-4111-8111-111111111111', sessionGeneration: 1};

// ───────────── 익명화 ─────────────
test('익명화: 회사 · 대표 · 메일 · 전화 · 사업자번호 · 계좌 · 주소 · 고객사를 정해진 자리표시로 바꾸고, 꾸밈말 없이 다시 나온 이름도 가린다', () => {
  const r = A.anonymize({text: PLAN});
  const tokens = Object.fromEntries(r.detections.map(d => [d.original, d.token]));
  assert.equal(tokens['(주)솔리오랩'], '[회사 1]');
  assert.equal(tokens['홍길동'], '[대표 1]');
  assert.equal(tokens['010-1234-5678'], '[연락처 1]');
  assert.equal(tokens['02-555-1234'], '[연락처 2]');
  assert.equal(tokens['ceo@solio.example.com'], '[이메일 1]');
  assert.equal(tokens['123-45-67890'], '[사업자번호 1]');
  assert.equal(tokens['국민은행 123456-01-234567'], '[계좌 1]');
  assert.equal(tokens['서울특별시 강남구 테헤란로 123'], '[주소 1]');
  assert.equal(tokens['한빛마트'], '[고객사 A]');
  for (const leak of ['솔리오랩', '홍길동', '010-1234-5678', 'ceo@', '123-45-67890', '123456-01-234567', '테헤란로', '한빛마트']) assert.ok(!r.packet.includes(leak), leak + ' 이(가) 남지 않는다');
  assert.equal(r.detections.find(d => d.original === '한빛마트').count, 2, '고객사 이름이 다시 나온 자리도 가린다');
  assert.match(r.packet, /^# 회사 소개\n\[회사 1\]은 2025년에 세운 그래놀라 회사입니다\. 대표이사 \[대표 1\]이 이끕니다\./, '조사와 문장은 그대로 둔다');
  assert.deepEqual(r.unmaskedFields, []);
  assert.deepEqual(A.anonymize({text: PLAN}), r, '같은 입력이면 늘 같은 결과(결정적)');
});

test('익명화: 주민번호 · 국제 전화 · 지번 주소 · 영문 회사 · 성명 칸, 그리고 「대표 메뉴」 「대표님께」 「고객사 확보」 같은 보통 말은 가리지 않는다', () => {
  const r = A.anonymize({text: '주민번호 900101-1234567, 해외 +1 415-555-0100, +82 10-9876-5432\n공장: 경기도 성남시 분당구 정자동 178-1\nSolio Labs Inc. 와 협력. 성명: 김민수\n대표 메뉴는 그래놀라입니다. 대표님께 감사. 고객사 확보가 목표입니다.'});
  const by = Object.fromEntries(r.detections.map(d => [d.original, d.token]));
  assert.equal(by['900101-1234567'], '[주민번호 1]');
  assert.equal(by['+1 415-555-0100'], '[연락처 1]');
  assert.equal(by['+82 10-9876-5432'], '[연락처 2]');
  assert.equal(by['경기도 성남시 분당구 정자동 178-1'], '[주소 1]');
  assert.equal(by['Solio Labs Inc.'], '[회사 1]');
  assert.equal(by['김민수'], '[사람 1]');
  assert.match(r.packet, /대표 메뉴는 그래놀라입니다\. 대표님께 감사\. 고객사 확보가 목표입니다\./);
});

test('익명화: 손님이 더 가린 구문(extraMasks)이 먼저이고, 가림 풀기(unmask)는 경고와 함께 unmasked_fields에 들어간다. 추가 가림은 풀리지 않는다', () => {
  const base = A.anonymize({text: PLAN, extraMasks: ['그래놀라']});
  const extra = base.detections.find(d => d.kind === 'extra');
  assert.equal(extra.token, '[가림 1]');
  assert.ok(!base.packet.includes('그래놀라'));
  const company = base.detections.find(d => d.kind === 'company');
  const open = A.anonymize({text: PLAN, extraMasks: ['그래놀라'], unmask: [company.id, extra.id]});
  assert.ok(open.packet.includes('(주)솔리오랩은'), '푼 회사명은 그대로 보인다');
  assert.ok(open.packet.includes('솔리오랩'));
  assert.ok(!open.packet.includes('그래놀라'), '추가 가림은 unmask로 풀지 않는다');
  const d = open.detections.find(x => x.id === company.id);
  assert.equal(d.masked, false);
  assert.match(d.warn, /그대로 봅니다/);
  assert.deepEqual(open.unmaskedFields, [{field: '회사 1', value: '(주)솔리오랩'}]);
});

test('의뢰서: 관점(1~3)은 제목 끝 괄호로 합치고, 제목 · 질문(세 줄)에도 같은 검사를 돌린다. note 칸은 없다', () => {
  assert.equal(A.composeTitle('2027 예비창업패키지', ['재무', '사업성']), '2027 예비창업패키지 (사업성, 재무)');
  assert.equal(A.checkRequestForm({titleBase: 'x', perspectives: [], question: 'q'}), 'PERSPECTIVE_COUNT');
  assert.equal(A.checkRequestForm({titleBase: 'x', perspectives: ['사업성', '시장', '재무', '발표'], question: 'q'}), 'PERSPECTIVE_COUNT');
  assert.equal(A.checkRequestForm({titleBase: 'x', perspectives: ['시장'], question: 'a\nb\nc\nd'}), 'QUESTION_LINES');
  assert.equal(A.checkRequestForm({titleBase: '', perspectives: ['시장'], question: 'q'}), 'TITLE_REQUIRED');
  assert.equal(A.checkRequestForm({titleBase: 'x', perspectives: ['시장'], question: '  '}), 'QUESTION_REQUIRED');
  assert.equal(A.checkRequestForm({titleBase: 'x', perspectives: ['시장'], question: 'q'}), null);
  const r = A.buildRequest({planText: PLAN, titleBase: '솔리오랩 예비창업패키지', perspectives: ['재무'], question: '홍길동 대표가 쓴 재무가 괜찮나요?\n\n010-1111-2222로 알려 주세요\n셋째\n넷째', allowReassign: true});
  assert.equal(r.title, '[회사 1] 예비창업패키지 (재무)', '본문에서 찾은 회사명은 제목에서도 같은 자리표시');
  assert.equal(r.question, '[대표 1] 대표가 쓴 재무가 괜찮나요?\n[연락처 3]로 알려 주세요\n셋째', '빈 줄을 빼고 세 줄까지');
  assert.deepEqual(Object.keys(A.consentPayload({packetSha256: r.packetSha256, title: r.title, question: r.question, unmaskedFields: r.unmaskedFields, allowReassign: r.allowReassign})).sort(),
    ['allow_reassign', 'packet_sha256', 'question', 'title', 'unmasked_fields'], '나가는 칸은 다섯 가지뿐(note 없음)');
});

// ───────────── JCS · 해시 ─────────────
test('JCS: 키 사전 순(UTF-16), 빈칸 없음, ECMAScript 글 · 수 직렬화. 순수 SHA-256은 Node와 같다', () => {
  assert.equal(A.canonicalJson({b: 1, a: [true, null, 'x'], c: {z: 'ㄱ', y: '\u0007'}}), '{"a":[true,null,"x"],"b":1,"c":{"y":"\\u0007","z":"ㄱ"}}');
  assert.equal(A.canonicalJson({'é': 1, 'z': 2, 'A': 3, '€': 4, '😀': 5}), '{"A":3,"z":2,"é":1,"€":4,"😀":5}', 'UTF-16 코드 단위 순');
  assert.equal(A.canonicalJson([1e21, 0.000001, -0, 1.5, 100]), '[1e+21,0.000001,0,1.5,100]');
  assert.throws(() => A.canonicalJson({n: NaN}));
  for (const s of ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), '사업계획서 😀 ㄱ', crypto.randomBytes(300).toString('base64')])
    assert.equal(A.sha256Hex(s), nodeSha(s));
  assert.equal(A.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('동의 해시: SHA-256(canonical_json({allow_reassign, packet_sha256, question, title, unmasked_fields}))를 정확히 계산하고, unmasked_fields는 field 순으로 정렬한다', () => {
  const input = {packetSha256: nodeSha('packet'), title: 't (사업성)', question: 'q1\nq2', unmaskedFields: [{field: '회사 1', value: '(주)A'}, {field: '연락처 1', value: '010'}], allowReassign: false};
  const expectedJson = '{"allow_reassign":false,"packet_sha256":"' + nodeSha('packet') + '","question":"q1\\nq2","title":"t (사업성)","unmasked_fields":[{"field":"연락처 1","value":"010"},{"field":"회사 1","value":"(주)A"}]}';
  assert.equal(A.canonicalJson(A.consentPayload(input)), expectedJson);
  assert.equal(A.consentHash(input), nodeSha(expectedJson));
  assert.equal(A.packetSha256('익명화 요약'), nodeSha(Buffer.from('익명화 요약', 'utf8')));
});

test('동의 무효화: 가림 해제 · 제목 · 질문 · 다시 배정 · 추가 가림 중 하나라도 바뀌면 consentHash가 달라져 동의 체크가 풀린다', () => {
  const draft = {planText: PLAN, titleBase: '예비창업패키지', perspectives: ['사업성'], question: '괜찮나요?', extraMasks: [], unmask: [], allowReassign: true};
  const r0 = A.buildRequest(draft), agreed = r0.consentHash;
  assert.equal(A.consentStillValid(agreed, A.buildRequest({...draft})), true, '그대로면 살아 있다');
  const company = r0.detections.find(d => d.kind === 'company').id;
  for (const change of [{unmask: [company]}, {titleBase: '창업패키지'}, {perspectives: ['사업성', '재무']}, {question: '괜찮나요??'}, {allowReassign: false}, {extraMasks: ['그래놀라']}]) {
    const r = A.buildRequest({...draft, ...change});
    assert.notEqual(r.consentHash, agreed, JSON.stringify(change));
    assert.equal(A.consentStillValid(agreed, r), false);
  }
  assert.equal(A.verifiedRequest(draft).consentHash, agreed, '본체의 Node 해시 대조도 같다');
});

// ───────────── 가짜 서버 ─────────────
/* 설계 2.4.1 · 2.4.2를 흉내 낸다. 걸음마다 그 순간 PC 장부를 읽어 「먼저 적고 부르는지」를 본다 */
function fakeServer(t, opts = {}) {
  const rows = new Map(), calls = [];
  const srv = {rows, calls, opts, failNext: {}, statusOverride: null};
  srv.call = async (fn, body) => {
    calls.push([fn, body]);
    if (srv.onCall) await srv.onCall(fn, body);
    if (srv.failNext[fn]) { const code = srv.failNext[fn]; delete srv.failNext[fn]; throw Object.assign(new Error(code), {code}); }
    const row = rows.get(body.requestId);
    switch (fn) {
      case 'mentor-reserve': {
        const again = A.consentHash({packetSha256: body.packet_sha256, title: body.title, question: body.question, unmaskedFields: body.unmasked_fields, allowReassign: body.allow_reassign});
        if (again !== body.consent_hash) throw Object.assign(new Error('HASH_MISMATCH'), {code: 'HASH_MISMATCH'});
        if (row && row.consent_hash !== body.consent_hash) throw Object.assign(new Error('HASH_MISMATCH'), {code: 'HASH_MISMATCH'});
        if (row?.uploaded) return {ok: true, requestId: body.requestId, state: row.state, uploaded: true};
        const token = crypto.randomUUID();
        rows.set(body.requestId, {...(row || body), state: 'reserved', token, uploaded: false, payment: body.paymentMode === 'card' ? 'authorized' : 'ticket_held'});
        return {ok: true, requestId: body.requestId, state: 'reserved', uploadToken: token, expiresAt: new Date(Date.now() + 15 * 60000).toISOString()};
      }
      case 'mentor-upload': {
        if (!row || row.token !== body.uploadToken) throw Object.assign(new Error('UPLOAD_IN_PROGRESS'), {code: 'UPLOAD_IN_PROGRESS'});
        // 설계 2.4.1: 검증된 같은 파일을 만료 전 같은 토큰으로 다시 보내면 다시 적지 않고 현재 상태로 성공한다
        if (row.uploaded) { if (nodeSha(Buffer.from(body.packet, 'base64')) !== row.packet_sha256) throw Object.assign(new Error('UPLOAD_IN_PROGRESS'), {code: 'UPLOAD_IN_PROGRESS'}); srv.idempotentUploads = (srv.idempotentUploads || 0) + 1; return {ok: true, requestId: body.requestId, state: row.state}; }
        // SYNK-talk 정본: packet은 UTF-8 바이트의 base64이고, 풀어낸 바이트의 SHA-256이 packet_sha256과 같아야 한다
        const bytes = Buffer.from(body.packet, 'base64');
        if (bytes.toString('base64') !== body.packet) throw Object.assign(new Error('VALUE'), {code: 'VALUE'});
        const measured = nodeSha(bytes);
        if (measured !== row.packet_sha256) throw Object.assign(new Error('HASH_MISMATCH'), {code: 'HASH_MISMATCH'});
        row.uploaded = true; row.packet = bytes.toString('utf8');
        if (srv.loseUploadResponse) { srv.loseUploadResponse = false; throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); }
        return {ok: true, requestId: body.requestId, state: 'reserved'};
      }
      case 'mentor-confirm': {
        if (!row?.uploaded) throw Object.assign(new Error('EXPIRED'), {code: 'EXPIRED'});
        row.state = 'open'; row.payment = row.paymentMode === 'card' ? 'captured' : 'ticket_used';
        return {ok: true, requestId: body.requestId, state: 'open'};
      }
      case 'mentor-status': {
        if (srv.statusOverride) return {ok: true, requestId: body.requestId, ...srv.statusOverride(body)};
        if (body.ticketBalance) { if (!opts.ticketBalance) throw Object.assign(new Error('VALUE'), {code: 'VALUE'}); return {ok: true, balance: srv.balance ?? 3, recentReturns: srv.returns || []}; }
        if (!row) throw Object.assign(new Error('NOT_OWNER'), {code: 'NOT_OWNER'});
        if (body.ack) row.acked = true;
        return {ok: true, requestId: body.requestId, state: row.state, payment: row.payment};
      }
      // 이용권은 그 자리에서 돌려주고(refunded), 카드는 결제사 환불을 기다린다(refund_pending → 대조로 refunded)
      case 'mentor-cancel': row.state = 'cancelled';
        if (row.paymentMode === 'card') { row.payment = 'refund_pending'; return {ok: true, refunded: false, payment: 'refund_pending'}; }
        row.payment = 'refunded'; return {ok: true, refunded: true, payment: 'refunded'};
      case 'delete-mentor-data': {
        if (opts.deleteBlocked) return {ok: true, purged: false, blocked: true, state: 'deleting', refunded: false};
        const before = !row.feedbackSent;
        // 카드 의뢰는 환불 대조를 위해 결제 행만 남기고, 의뢰 본문 · 제목 · 질문 · 가림 해제 · 패킷은 실제로 지운다(GD4)
        if (row.paymentMode === 'card' && before) { for (const k of ['packet', 'title', 'question', 'unmasked_fields', 'packet_sha256', 'consent_hash', 'token']) delete row[k]; row.state = 'access_revoked'; row.payment = 'refund_pending'; return {ok: true, purged: true, blocked: false, refunded: false, state: 'access_revoked'}; }
        if (before) {
          // 이용권 의뢰: 행을 지우고 이용권을 돌려준다(영수증)
          const receipt = 'rcpt_' + (srv.receiptSeq = (srv.receiptSeq || 0) + 1);
          rows.delete(body.requestId); srv.returns = [...(srv.returns || []), {receiptRef: receipt, at: new Date(srv.clock ? srv.clock() : Date.now()).toISOString()}];
          if (srv.loseDeleteResponse) { srv.loseDeleteResponse = false; throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); }
          return {ok: true, purged: true, blocked: false, refunded: true, ticketReceipt: receipt, state: 'access_revoked'};
        }
        rows.delete(body.requestId);
        return {ok: true, purged: true, blocked: false, refunded: false, state: 'access_revoked'};
      }
      case 'get-mentor-feedback': if (row) row.feedbackSent = true; return {strengths: ['문제 정의가 분명합니다', '숫자 근거가 있습니다', '팀 경험이 맞습니다'],
        improvements: [{section: '시장성', direction: '경쟁사 비교표를 넣으세요'}, {section: '재무 계획', direction: '월별 손익을 나누세요'}, {section: '회사 소개', direction: '연혁을 줄이세요'}],
        judgeView: {score: 72, reason: '시장 근거가 약해 중간 점수입니다'}, summary: '재무를 보강하면 좋아집니다', submittedAt: new Date(opts.submittedAt ?? Date.now()).toISOString()};
      case 'mentor-rate': if (!row) throw Object.assign(new Error('NOT_OWNER'), {code: 'NOT_OWNER'}); if (!Number.isInteger(body.rating) || 'stars' in body) throw Object.assign(new Error('VALUE'), {code: 'VALUE'}); row.stars = body.rating; return {ok: true};
      case 'mentor-dispute': if (!row || row.state !== 'submitted') throw Object.assign(new Error('NOT_ELIGIBLE'), {code: 'NOT_ELIGIBLE'}); row.disputed = body.reason; return {ok: true};
      default: throw Object.assign(new Error('VALUE'), {code: 'VALUE'});
    }
  };
  return srv;
}
function host({userData = tmp(), server, now = () => Date.now(), view = VIEW, uuid, suggestRewrite} = {}) {
  let live = ACCOUNT;
  const io = {...require('node:fs/promises')};
  for (const k of ['lstatSync', 'realpathSync', 'renameSync', 'unlinkSync']) io[k] = fs[k];
  let currentView = view;
  const svc = createSolioMentor({userData, current: () => live, server: server.call, bizplanSnapshot: async () => ({ok: true, view: currentView}), now, io, ...(uuid ? {randomUUID: uuid} : {}), ...(suggestRewrite ? {suggestRewrite} : {})});
  svc.__io = io;
  return {svc, userData, setLive: v => { live = v; }, setView: v => { currentView = v; }};
}
const stateFile = (userData) => path.join(userData, 'Solio', 'Mentor', crypto.createHash('sha256').update(ACCOUNT.synk_user_id).digest('hex'), 'state.json');
const readState = userData => JSON.parse(fs.readFileSync(stateFile(userData), 'utf8'));
async function agreedPayload(svc, extra = {}) {
  const prep = await svc.prepareDraft(ACCOUNT);
  assert.equal(prep.ok, true);
  const draft = {planText: prep.planText, titleBase: prep.titleBase, perspectives: ['사업성', '재무'], question: '재무 계획이 현실적인가요?', extraMasks: [], unmask: [], allowReassign: true, ...extra};
  const r = A.buildRequest(draft);
  return {titleBase: draft.titleBase, perspectives: draft.perspectives, question: draft.question, extraMasks: draft.extraMasks, unmask: draft.unmask, allowReassign: draft.allowReassign, agreed: true, consentHash: r.consentHash};
}

test('사전 점검: 저장된 AI 심사 결과만 외부 전송 없이 읽어 빈칸 · 약한 항목과 첫 익명화 미리보기를 만든다', async () => {
  const srv = fakeServer();
  const {svc} = host({server: srv});
  const p = await svc.prepareDraft(ACCOUNT);
  assert.equal(p.ok, true);
  assert.equal(srv.calls.length, 0, '사전 점검은 서버를 부르지 않는다');
  assert.deepEqual(p.precheck.blanks, ['성장 전략', '팀 구성']);
  assert.equal(p.precheck.weak, '수익 구조');
  assert.equal(p.precheck.warn, '지금 보내면 멘토 시간이 빈칸 지적에 쓰입니다.');
  assert.match(p.precheck.notice, /새 멘토 사전 점검은 계획서 본문만 SYNK 서버를 거쳐 Anthropic\(Claude\)으로 보내고, 함께 놓은 회사 자료는 보내지 않습니다/);
  assert.equal(p.titleBase, '2027 예비창업패키지 사업계획서');
  assert.ok(!p.preview.packet.includes('홍길동'));
  const none = host({server: srv, view: null});
  assert.equal((await none.svc.prepareDraft(ACCOUNT)).code, 'PLAN_MISSING');
});

test('보내기: 동의 체크 없음 · 해시 불일치는 서버를 부르지 않고 거절하고, 해시가 맞으면 reserve → upload → confirm을 같은 UUIDv4로 차례대로 부른다. 걸음마다 먼저 적고 부른다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const payload = await agreedPayload(svc);
  assert.equal((await svc.submitRequest(ACCOUNT, {...payload, agreed: false})).code, 'CONSENT_REQUIRED');
  const changed = await svc.submitRequest(ACCOUNT, {...payload, question: '바뀐 질문'});
  assert.equal(changed.code, 'CONSENT_CHANGED', '화면이 본 해시와 지금 보낼 것이 다르면 동의가 풀린 것');
  assert.equal(srv.calls.length, 0);
  const seen = [];
  srv.onCall = async (fn, body) => {
    const s = readState(userData), r = s.requests[body.requestId];
    assert.ok(r, fn + ' 앞에 requestId가 이미 PC에 적혀 있다');
    seen.push([fn, r.step]);
  };
  const res = await svc.submitRequest(ACCOUNT, payload);
  assert.equal(res.ok, true);
  assert.ok(A.isUuidV4(res.requestId));
  assert.deepEqual(seen, [['mentor-reserve', STEP.RESERVING], ['mentor-upload', STEP.UPLOADING], ['mentor-confirm', STEP.CONFIRMING]]);
  assert.ok(srv.calls.every(([, b]) => b.requestId === res.requestId), '세 걸음 모두 같은 requestId');
  const reserve = srv.calls[0][1];
  assert.deepEqual(Object.keys(reserve).sort(), ['allow_reassign', 'consentVersion', 'consent_hash', 'packet_sha256', 'paymentMode', 'question', 'requestId', 'title', 'unmasked_fields']);
  assert.equal(reserve.consentVersion, 'mentor-consent-v1');
  assert.equal(A.CONSENT_VERSION, 'mentor-consent-v1');
  assert.equal(reserve.paymentMode, 'ticket', '결제 방식 기본값은 이용권');
  const upload = srv.calls[1][1];
  assert.deepEqual(Object.keys(upload).sort(), ['packet', 'requestId', 'uploadToken']);
  assert.equal(nodeSha(Buffer.from(upload.packet, 'base64')), reserve.packet_sha256, 'base64를 푼 UTF-8 바이트의 SHA-256이 packet_sha256과 같다');
  assert.equal(reserve.consent_hash, payload.consentHash);
  assert.equal(reserve.title, '2027 예비창업패키지 사업계획서 (사업성, 재무)');
  assert.ok(!('note' in reserve));
  assert.ok(!JSON.stringify(srv.calls).includes('홍길동'), '가린 이름은 어느 걸음에도 나가지 않는다');
  const sentPacket = Buffer.from(upload.packet, 'base64').toString('utf8');
  assert.ok(sentPacket.length > 0 && !sentPacket.includes('홍길동') && !sentPacket.includes('010-1234-5678'), 'base64를 푼 업로드 평문에도 가린 이름 · 연락처가 없다');
  assert.equal(srv.rows.get(res.requestId).packet_sha256, nodeSha(srv.rows.get(res.requestId).packet), '서버가 실측한 packet_sha256과 같다');
  const st = readState(userData).requests[res.requestId];
  assert.equal(st.step, STEP.DONE);
  assert.equal(st.serverState, 'open');
  assert.ok(!('uploadToken' in st) && !JSON.stringify(st).includes(srv.calls[1][1].uploadToken), '일회 업로드 토큰은 PC에 남기지 않는다');
  const snap = await svc.snapshot(ACCOUNT);
  assert.equal(snap.requests[0].state, 'open');
  assert.equal(snap.requests[0].purgeAt, st.consentedAt + (29 * 24 + 23) * 3600000, '파기 예정은 동의 시각 + 29일 23시간');
});

test('재시작 복구: 업로드 중 앱이 꺼지면 다시 켤 때 서버 답(reserved)으로만 판정하고, 이어서 올리기는 같은 requestId · 같은 해시로 새 토큰을 받아 잇는다', async () => {
  const srv = fakeServer();
  const userData = tmp();
  const first = host({server: srv, userData});
  const payload = await agreedPayload(first.svc);
  srv.failNext['mentor-upload'] = 'NETWORK';
  const r = await first.svc.submitRequest(ACCOUNT, payload);
  assert.deepEqual({ok: r.ok, code: r.code}, {ok: false, code: 'NETWORK'});
  assert.equal(readState(userData).requests[r.requestId].step, STEP.UPLOADING, '끊긴 걸음이 PC에 남는다');
  // 앱을 다시 켠다(새 서비스, 같은 userData)
  const again = host({server: srv, userData});
  srv.calls.length = 0;
  const rec = await again.svc.reconcilePending(ACCOUNT);
  assert.equal(rec.ok, true);
  assert.deepEqual(srv.calls.map(c => c[0]), ['mentor-status'], '짐작하지 않고 서버에 묻기만 한다');
  const snap = await again.svc.snapshot(ACCOUNT);
  assert.equal(snap.requests[0].state, 'reserved');
  assert.match(snap.requests[0].notice, /이어서 올리기/);
  const resumed = await again.svc.resumeRequest(ACCOUNT, r.requestId);
  assert.equal(resumed.ok, true);
  assert.deepEqual(srv.calls.slice(1).map(c => c[0]), ['mentor-reserve', 'mentor-upload', 'mentor-confirm']);
  assert.equal(srv.calls[1][1].consent_hash, payload.consentHash);
  assert.equal(srv.rows.get(r.requestId).state, 'open');
});

test('재시작 복구: 종료 상태(voided · refunded · failed)는 PC에 먼저 저장한 뒤에만 ack를 보내고, 조회 실패는 짐작 없이 「아직 확인하지 못함」으로 둔다', async () => {
  const srv = fakeServer();
  const userData = tmp();
  const {svc} = host({server: srv, userData});
  const payload = await agreedPayload(svc);
  srv.failNext['mentor-confirm'] = 'NETWORK';
  const r = await svc.submitRequest(ACCOUNT, payload);
  assert.equal(r.ok, false);
  // 조회가 끊기면 되돌렸다고 말하지 않는다
  srv.failNext['mentor-status'] = 'NETWORK';
  await svc.reconcilePending(ACCOUNT);
  let snap = await svc.snapshot(ACCOUNT);
  assert.equal(snap.requests[0].notice, '결제 상태를 아직 확인하지 못했습니다. 잠시 뒤 다시 확인합니다.');
  assert.equal(snap.requests[0].state, 'reserved', '마지막으로 서버가 답한 상태를 그대로 두고 짐작해 바꾸지 않는다');
  // 서버가 대조로 승인 취소(voided)했다고 답한다
  srv.rows.get(r.requestId).state = 'expired'; srv.rows.get(r.requestId).payment = 'voided';
  const acks = [];
  srv.onCall = async (fn, body) => {
    if (fn === 'mentor-status' && body.ack) {
      const saved = readState(userData).requests[body.requestId];
      assert.equal(saved.final, true, 'ack 전에 종료 상태가 PC에 저장돼 있다');
      assert.equal(saved.payment, 'voided');
      acks.push(body.requestId);
    }
  };
  await svc.reconcilePending(ACCOUNT);
  assert.deepEqual(acks, [r.requestId]);
  snap = await svc.snapshot(ACCOUNT);
  assert.equal(snap.requests[0].notice, '의뢰를 마치지 못해 결제를 되돌렸습니다.');
  assert.equal(snap.requests[0].acked, true);
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  assert.equal(srv.calls.length, 0, 'ack한 건은 다시 묻지 않는다');
});

test('재시작 복구: 종료 상태를 PC에 저장하지 못하면 ack를 보내지 않는다', async () => {
  const srv = fakeServer();
  const userData = tmp();
  const {svc} = host({server: srv, userData});
  const payload = await agreedPayload(svc);
  srv.failNext['mentor-confirm'] = 'NETWORK';
  const r = await svc.submitRequest(ACCOUNT, payload);
  srv.rows.get(r.requestId).state = 'refunded'; srv.rows.get(r.requestId).payment = 'refunded';
  // mentor-status가 종료 상태를 돌려준 바로 뒤의 저장에서만 실패하게 한다(읽기는 그대로 된다)
  let statusSeen = false, failedWrites = 0;
  srv.onCall = async (fn, body) => { if (fn === 'mentor-status' && !body.ack) statusSeen = true; };
  const realOpen = svc.__io.open;
  svc.__io.open = async (...args) => { if (statusSeen) { failedWrites++; throw Object.assign(new Error('EIO'), {code: 'EIO'}); } return realOpen(...args); };
  srv.calls.length = 0;
  const rec = await svc.reconcilePending(ACCOUNT);
  svc.__io.open = realOpen;
  assert.equal(rec.ok, true);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && !b.ack), 'mentor-status는 실제로 불렀다');
  assert.ok(failedWrites >= 1, '종료 상태 저장이 실패했다');
  assert.ok(!srv.calls.some(([fn, b]) => fn === 'mentor-status' && b.ack), '저장하지 못했으니 ack를 보내지 않는다');
  assert.notEqual(readState(userData).requests[r.requestId].acked, true);
  // 저장이 되돌아오면 다음 대조에서 ack한다
  await svc.reconcilePending(ACCOUNT);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && b.ack));
});

test('「지금 지우기」: 서버가 DB와 파일을 모두 지웠을 때만 purged, 아니면 열람은 막혔고 끝까지 재시도 중이라는 deleting을 정직하게 알린다. 받은 사본은 PC에 남는다', async () => {
  for (const blocked of [false, true]) {
    const srv = fakeServer(null, {deleteBlocked: blocked});
    const {svc} = host({server: srv});
    const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
    srv.rows.get(r.requestId).state = 'submitted';
    await svc.fetchFeedback(ACCOUNT, r.requestId);
    const del = await svc.deleteServerData(ACCOUNT, r.requestId);
    const snap = (await svc.snapshot(ACCOUNT)).requests[0];
    if (!blocked) {
      assert.deepEqual(del, {ok: true, purged: true, refunded: false});
      assert.match(snap.notice, /서버에서 바로 지웠습니다/);
    } else {
      assert.deepEqual(del, {ok: true, purged: false, blocked: true, state: 'deleting', refunded: false});
      assert.equal(snap.deleting, true);
      assert.equal(snap.notice, '멘토의 열람은 바로 막았고, 서버 파일 삭제는 완료될 때까지 자동으로 끝까지 재시도합니다.');
      assert.ok(!/바로 지웠습니다/.test(snap.notice), '지우지 못했으면 지웠다고 말하지 않는다');
    }
    assert.ok(snap.feedback, '받은 피드백 사본은 PC에 그대로');
  }
});

test('피드백: 받아 PC에 영구 사본으로 두고, 칸별 반영(apply · later · disagree) · 별점 1~5 · 7일 안 이의를 다룬다', async () => {
  let clock = Date.UTC(2026, 11, 5, 9);
  const srv = fakeServer(null, {submittedAt: Date.UTC(2026, 11, 5, 9)});
  const userData = tmp();
  const {svc} = host({server: srv, userData, now: () => clock});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  srv.rows.get(r.requestId).state = 'submitted';
  await svc.reconcilePending(ACCOUNT);
  let snap = (await svc.snapshot(ACCOUNT)).requests[0];
  assert.equal(snap.feedback.improvements.length, 3, '대조가 제출된 피드백을 받아 둔다');
  assert.equal(readState(userData).requests[r.requestId].feedback.summary, '재무를 보강하면 좋아집니다');
  assert.equal((await svc.markFeedbackDecision(ACCOUNT, r.requestId, 'i0', 'apply')).code, 'NOT_ELIGIBLE', '반영은 수정안을 확인해 적용(apply)해야만 정해진다');
  assert.equal((await svc.applyFeedback(ACCOUNT, r.requestId, 'i0', '경쟁사 비교표를 넣은 시장성 문단')).ok, true);
  assert.equal((await svc.markFeedbackDecision(ACCOUNT, r.requestId, 'j', 'disagree')).ok, true);
  assert.equal((await svc.markFeedbackDecision(ACCOUNT, r.requestId, 'i1', 'later')).ok, true);
  assert.deepEqual((await svc.markFeedbackDecision(ACCOUNT, r.requestId, 'i1', null)).decisions, {i0: 'apply', j: 'disagree'}, 'null은 고름을 지운다');
  assert.equal((await svc.markFeedbackDecision(ACCOUNT, r.requestId, 's0', 'apply')).code, 'VALUE', '강점 · 총평에는 반영 상태를 달지 않는다');
  assert.equal((await svc.markFeedbackDecision(ACCOUNT, r.requestId, 'i0', 'maybe')).code, 'VALUE');
  const rows = A.feedbackRows(snap.feedback, {i0: 'apply'});
  assert.deepEqual(rows.map(x => x.key), ['s0', 's1', 's2', 'i0', 'i1', 'i2', 'j', 'sum']);
  assert.equal(rows.find(x => x.key === 'i0').decision, 'apply');
  assert.equal((await svc.rateFeedback(ACCOUNT, r.requestId, 6)).code, 'VALUE');
  assert.deepEqual(await svc.rateFeedback(ACCOUNT, r.requestId, 4), {ok: true, stars: 4, sent: true});
  assert.equal(srv.rows.get(r.requestId).stars, 4);
  assert.equal((await svc.disputeRequest(ACCOUNT, r.requestId, '')).code, 'VALUE');
  clock += 7 * 24 * 3600000;
  assert.equal((await svc.disputeRequest(ACCOUNT, r.requestId, '보완점이 계획서와 맞지 않습니다')).code, 'EXPIRED', '제출부터 7일이 지나면 받지 않는다');
  clock -= 1000;
  assert.deepEqual(await svc.disputeRequest(ACCOUNT, r.requestId, '보완점이 계획서와 맞지 않습니다'), {ok: true});
  assert.equal((await svc.disputeRequest(ACCOUNT, r.requestId, '한 번 더')).code, 'NOT_ELIGIBLE', '한 번만');
  snap = (await svc.snapshot(ACCOUNT)).requests[0];
  assert.deepEqual(snap.decisions, {i0: 'apply', j: 'disagree'});
  assert.equal(snap.stars, 4);
  assert.ok(snap.disputedAt);
});

test('별점을 서버에 못 보내면 PC에 남겨 두었다가 다음 대조 때 다시 보낸다(GE7 · GC9)', async () => {
  const srv = fakeServer();
  const h0 = host({server: srv}), {svc} = h0;
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  srv.rows.get(r.requestId).state = 'submitted';
  await svc.fetchFeedback(ACCOUNT, r.requestId);
  srv.failNext['mentor-rate'] = 'NETWORK';
  assert.deepEqual(await svc.rateFeedback(ACCOUNT, r.requestId, 2), {ok: true, stars: 2, sent: false});
  // 피드백이 PC에 그대로 있는 상태에서 대조하면 못 보낸 별점을 다시 보낸다
  assert.ok(readState(h0.userData).requests[r.requestId].feedback, '피드백은 지우지 않는다');
  assert.equal(readState(h0.userData).requests[r.requestId].rateSent, false);
  await svc.reconcilePending(ACCOUNT);
  assert.equal(srv.rows.get(r.requestId).stars, 2);
  assert.equal(readState(h0.userData).requests[r.requestId].rateSent, true);
});

test('결제 방식 GD1: 카드(card)를 고르면 mentor-reserve 본문에 그대로, 없으면 이용권(ticket), 정해진 값 밖(cash)은 서버를 부르지 않고 VALUE로 거절한다', async () => {
  for (const [given, sent] of [['card', 'card'], ['ticket', 'ticket'], [undefined, 'ticket']]) {
    const srv = fakeServer();
    const h = host({server: srv});
    const res = await h.svc.submitRequest(ACCOUNT, {...(await agreedPayload(h.svc)), paymentMode: given});
    assert.equal(res.ok, true, String(given));
    assert.equal(srv.calls.find(([fn]) => fn === 'mentor-reserve')[1].paymentMode, sent, String(given));
  }
  for (const bad of ['cash', null, 1]) {
    const srv = fakeServer();
    const h = host({server: srv});
    assert.equal((await h.svc.submitRequest(ACCOUNT, {...(await agreedPayload(h.svc)), paymentMode: bad})).code, 'VALUE', String(bad));
    assert.equal(srv.calls.length, 0, '거절한 결제 방식으로는 예약하지 않는다');
  }
});

test('취소 · 계정 전환 · 인자 거르기', async () => {
  const srv = fakeServer();
  const h = host({server: srv});
  const r = await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc));
  assert.deepEqual(await h.svc.cancelRequest(ACCOUNT, r.requestId), {ok: true, refunded: true});
  assert.equal((await h.svc.cancelRequest(ACCOUNT, 'not-a-uuid')).code, 'VALUE');
  h.setLive({synk_user_id: '22222222-2222-4222-8222-222222222222', sessionGeneration: 1});
  assert.equal((await h.svc.snapshot(ACCOUNT)).code, 'AUTH_CHANGED', '로그인이 바뀌면 옛 계정 장부를 열지 않는다');
  assert.equal((await h.svc.submitRequest(ACCOUNT, {})).code, 'AUTH_CHANGED');
  assert.equal(mentorArgs('steal', {}), null);
  assert.deepEqual(mentorArgs('rate', {requestId: 'x', stars: '5'}), {requestId: 'x', stars: 0});
  const sub = mentorArgs('submit', {titleBase: 't', perspectives: ['사업성', 7], question: 'q', unmask: ['company-1'], agreed: 'yes', consentHash: 'a'.repeat(80), note: '비고'});
  assert.equal(sub.agreed, false, 'agreed는 참 값만');
  assert.equal(sub.consentHash.length, 64);
  assert.deepEqual(sub.perspectives, ['사업성']);
  assert.equal(sub.paymentMode, 'ticket', '결제 방식이 없으면 이용권');
  assert.equal(mentorArgs('submit', {paymentMode: 'card'}).paymentMode, 'card');
  assert.equal(mentorArgs('submit', {paymentMode: 'cash'}), null, 'GD1: 정해진 두 값 밖은 몰래 이용권으로 돌리지 않고 거절한다');
  assert.ok(!('note' in sub), 'note는 건너가지 않는다');
});

// ───────────── 화면(방) ─────────────
test('방: 다섯 걸음과 동의 체크 무효화, 동의하고 보내기는 화면이 본 해시를 넘긴다', async () => {
  const {createSolioMentorRoom, originalSection} = await import('../renderer/solio-mentor-room.mjs');
  const sent = [];
  let snapValue = {ok: true, configured: true, price: A.MENTOR_PRICE, busy: false, requests: []};
  const api = {snapshot: async () => snapValue, onChanged: () => () => {},
    act: async (action, args) => {
      if (action === 'prepare') return {ok: true, precheck: A.mentorPrecheck(VIEW), planText: A.planTextOf(VIEW), titleBase: '2027 예비창업패키지'};
      if (action === 'submit') { sent.push(args); snapValue = {...snapValue, requests: [{requestId: '33333333-3333-4333-8333-333333333333', title: 't', question: 'q', state: 'open', payment: 'captured', step: 'done', decisions: {}, consentedAt: Date.now(), purgeAt: Date.now() + 1, notice: '의뢰가 접수되었습니다.'}]}; return {ok: true, requestId: '33333333-3333-4333-8333-333333333333', state: 'open'}; }
      return {ok: true};
    }};
  const room = createSolioMentorRoom({api});
  await room.open();
  let sc = room.scene();
  assert.equal(sc.kind, 'precheck');
  assert.equal(sc.warn, '지금 보내면 멘토 시간이 빈칸 지적에 쓰입니다.');
  await room.act('next');
  sc = room.scene();
  assert.equal(sc.kind, 'form');
  assert.match(sc.sub, /49,000원/);
  room.input('question', '');
  await room.act('next');
  assert.equal(room.scene().kind, 'form', '질문이 비면 넘어가지 않는다');
  assert.match(room.scene().error, /묻고 싶은 것/);
  room.input('question', '재무가 괜찮나요?');
  room.input('perspective', '재무');
  await room.act('next');
  sc = room.scene();
  assert.equal(sc.kind, 'mask');
  assert.ok(!sc.masked.includes('홍길동') && sc.original.includes('홍길동'), '원문과 가린 글을 나란히');
  const company = sc.items.find(i => i.label === '회사 1');
  await room.act('next');
  sc = room.scene();
  assert.equal(sc.kind, 'final');
  assert.deepEqual(sc.sends.map(s => s.name), ['익명화 요약 본문', '가림을 푼 칸', '의뢰 제목', '질문', '다시 배정']);
  assert.equal(sc.sends[2].value, '2027 예비창업패키지 (사업성, 재무)');
  assert.equal(sc.consent.send.disabled, true, '체크 전에는 보낼 수 없다');
  assert.ok(sc.consent.lines.includes(A.CONSENT_TEXT.retention), '열람 차단 · 파기 문구를 그대로');
  room.input('agree', true);
  assert.equal(room.scene().consent.check.on, true);
  room.input('reassign', 'no');
  assert.equal(room.scene().consent.check.on, false, '다시 배정 선택을 바꾸면 동의가 풀린다');
  room.input('agree', true);
  await room.act('prev');
  await room.act('unmask', company.id);
  await room.act('next');
  assert.equal(room.scene().consent.check.on, false, '돌아가 가림을 풀면 동의가 풀린다');
  assert.match(room.scene().consent.unmaskWarn, /그대로 봅니다/);
  room.input('agree', true);
  const expected = room.request().consentHash;
  await room.act('send');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].consentHash, expected);
  assert.equal(sent[0].allowReassign, false);
  assert.deepEqual(sent[0].unmask, [company.id]);
  assert.equal(sent[0].agreed, true);
  sc = room.scene();
  assert.equal(sc.kind, 'status');
  // CD3 · GA14: 제목 줄부터 다음 제목 줄 직전까지만(다음 절 「# 재무 계획」은 섞이지 않는다)
  assert.equal(originalSection(PLAN, '시장성'), '# 시장성\n고객사 한빛마트에 납품합니다. 한빛마트는 매달 다시 주문합니다.');
});

test('화면 코드는 innerHTML · outerHTML · insertAdjacentHTML을 쓰지 않는다', () => {
  for (const f of ['solio-mentor-view.mjs', 'solio-mentor-room.mjs', 'solio-mentor-model.mjs']) {
    const src = fs.readFileSync(path.join(__dirname, '../renderer', f), 'utf8');
    assert.doesNotMatch(src, /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/, f);
  }
  const css = fs.readFileSync(path.join(__dirname, '../renderer/solio-mentor.css'), 'utf8');
  assert.doesNotMatch(css, /text-decoration:\s*underline/);
  assert.match(fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8'), /solio-mentor\.css/);
  const view = fs.readFileSync(path.join(__dirname, '../renderer/solio-bizplan-view.mjs'), 'utf8');
  assert.match(view, /사람 멘토에게 받기/);
  const preload = fs.readFileSync(path.join(__dirname, '../src/preload.cjs'), 'utf8'), main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  for (const ch of ['synk:solio-mentor-snapshot', 'synk:solio-mentor-act', 'synk:solio-mentor-changed']) { assert.ok(preload.includes(ch), 'preload ' + ch); assert.ok(main.includes(ch), 'main ' + ch); }
});

// ───────────── r1b 검수 회귀(GA · GB · GC · GE) ─────────────
const FB = {strengths: ['a', 'b', 'c'], improvements: [{section: '시장성', direction: '경쟁사 비교표를 넣으세요'}, {section: '재무 계획', direction: '월별 손익'}, {section: '회사 소개', direction: '연혁'}],
  judgeView: {score: 70, reason: '근거가 약합니다'}, summary: '좋아집니다'};
const tick = () => new Promise(r => setImmediate(r));
const gate = () => { let open; const p = new Promise(r => { open = r; }); return {p, open}; };

test('GA1: 추가 가림이 자동 검출과 겹쳐도 계좌 · 전화를 버리지 않고 합쳐 가리며, 그 항목은 가림을 풀 수 없다', () => {
  const draft = {planText: '국민은행 계좌번호: 12345678901234', titleBase: 't', perspectives: ['사업성'], question: 'q', extraMasks: ['국민은행']};
  const r = A.buildRequest(draft);
  assert.ok(!r.packet.includes('12345678901234') && !r.packet.includes('국민은행'), r.packet);
  const acc = r.detections.find(d => d.kind === 'account');
  assert.equal(acc.locked, true);
  const open = A.buildRequest({...draft, unmask: [acc.id]});
  assert.ok(!open.packet.includes('12345678901234'), '잠긴 항목은 unmask로도 풀리지 않는다');
  assert.deepEqual(open.unmaskedFields, []);
  // 부분 겹침: 두 구간의 합집합을 하나로 가린다
  const part = A.anonymize({text: '연락처 010-1234-5678 끝', extraMasks: ['5678 끝']});
  assert.equal(part.packet, '연락처 [연락처 1]');
  // 추가 가림이 자동 검출을 다 덮으면 그것으로 가린다
  const cover = A.anonymize({text: '메일 a@b.example.com 입니다', extraMasks: ['메일 a@b.example.com']});
  assert.ok(!cover.packet.includes('a@b'), cover.packet);
  // 겹치지 않는 추가 가림의 번호는 그대로
  assert.equal(A.anonymize({text: PLAN, extraMasks: ['그래놀라']}).detections.find(d => d.kind === 'extra').token, '[가림 1]');
});

test('GA2 · GA3 · GA4: 「대표자명」 「회사명」 칸, 앞에서 찾은 두 글자 이름의 반복, 괄호 지역번호 전화를 가린다', () => {
  const r = A.anonymize({text: '대표자명: 김민수\n대표이사명 박하늘\n성명: 이솔\n회사명: 한빛상점\n기업명 솔빛\n상호: 단비가게\n업체명: 바람공방\n상호 협력이 중요합니다.\n대표: 김봄\n김봄이 사업을 맡고, 김봄님과 (김봄) 함께. 김봄날은 다른 말.\n연락처: (02) 1234-5678, (031)123-4567, (010) 1234-5678'});
  for (const leak of ['김민수', '박하늘', '이솔', '한빛상점', '솔빛', '단비가게', '바람공방', '1234-5678', '123-4567']) assert.ok(!r.packet.includes(leak), leak + '\n' + r.packet);
  assert.match(r.packet, /상호 협력이 중요합니다/, '쌍점 없는 「상호」는 칸이 아니다');
  assert.equal((r.packet.match(/김봄/g) || []).length, 1, '「김봄날」만 남는다');
  assert.match(r.packet, /\[대표 \d\]이 사업을 맡고, \[대표 \d\]님과 \(\[대표 \d\]\) 함께\. 김봄날은/);
  assert.equal(r.detections.filter(d => d.kind === 'phone').length, 3);
});

test('GA5 · GA6: 결제가 아직 움직이면 cancelled도 끝이 아니고, 만료된 예약에는 이어서 올리라고 하지 않는다', () => {
  assert.equal(A.isFinal('cancelled', 'capturing'), false);
  for (const p of ['pending', 'authorized', 'capturing', 'refund_pending']) assert.equal(A.isFinal('expired', p), false, p);
  assert.equal(A.isFinal('cancelled', 'none'), true);
  assert.equal(A.isFinal('cancelled', 'refunded'), true);
  assert.equal(A.statusText('reserved', 'authorized', {expired: true}), '예약 시간이 지나 결제 상태를 확인하고 있습니다. 몇 분 안에 결과를 알려 드립니다.');
  assert.equal(A.statusText('reserved', 'authorized'), '예약했습니다. 이어서 올리면 의뢰가 접수됩니다.');
});

test('GC2: 토큰을 받아 오는 사이 계정이 바뀌면 fetch 전에 AUTH_CHANGED로 멈춘다(A의 의뢰를 B의 토큰으로 보내지 않는다)', async () => {
  let live = ACCOUNT;
  const fetched = [];
  const svc = createSolioMentor({userData: tmp(), current: () => live, baseUrl: 'https://example.test/functions/v1', bizplanSnapshot: async () => ({ok: true, view: VIEW}),
    getAccessToken: async () => { live = {synk_user_id: '22222222-2222-4222-8222-222222222222', sessionGeneration: 2}; return 'token-of-b'; },
    fetcher: async (...a) => { fetched.push(a); return {ok: true, status: 200, text: async () => '{}'}; }});
  const res = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal(res.code, 'AUTH_CHANGED');
  assert.equal(fetched.length, 0, 'fetch를 부르지 않는다');
  const {createMentorServer} = require('../src/solio-mentor.cjs');
  const call = createMentorServer({baseUrl: 'https://example.test', getAccessToken: async () => 't', fetcher: async () => { fetched.push(1); return {ok: true, status: 200, text: async () => '{"ok":true}'}; }});
  await assert.rejects(call('mentor-status', {}, () => false), {code: 'AUTH_CHANGED'});
  assert.equal(fetched.length, 0);
  assert.deepEqual(await call('mentor-status', {}, () => true), {ok: true});
});

test('GC3 · GE5: 피드백 전 카드 의뢰를 지우면 환불 대기로 적고, 대조가 환불 완료까지 확인한 뒤에만 ack한다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, {...(await agreedPayload(svc)), paymentMode: 'card'});
  assert.equal((await svc.deleteServerData(ACCOUNT, r.requestId)).purged, true);
  let st = readState(userData).requests[r.requestId];
  assert.equal(st.payment, 'refund_pending');
  assert.equal(st.serverState, 'access_revoked');
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && !b.ack), '지운 카드 의뢰도 환불을 대조한다');
  assert.ok(!srv.calls.some(([, b]) => b.ack), '환불 대기에서는 ack하지 않는다');
  srv.rows.get(r.requestId).payment = 'refunded';
  await svc.reconcilePending(ACCOUNT);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && b.ack));
  st = readState(userData).requests[r.requestId];
  assert.equal(st.acked, true);
  assert.equal(st.payment, 'refunded');
});

test('GE5: 취소는 이용권(바로 반환)과 카드(환불 대기 → 대조로 완료)를 구분한다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const t = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.deepEqual(await svc.cancelRequest(ACCOUNT, t.requestId), {ok: true, refunded: true});
  assert.equal(readState(userData).requests[t.requestId].payment, 'refunded');
  assert.match(readState(userData).requests[t.requestId].notice, /이용권 1회/);
  const c = await svc.submitRequest(ACCOUNT, {...(await agreedPayload(svc)), paymentMode: 'card'});
  assert.deepEqual(await svc.cancelRequest(ACCOUNT, c.requestId), {ok: true, refunded: false});
  assert.equal(readState(userData).requests[c.requestId].payment, 'refund_pending');
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  const acked = srv.calls.filter(([, b]) => b.ack).map(([, b]) => b.requestId);
  assert.deepEqual(acked, [t.requestId], '이용권 취소는 끝이고, 카드는 환불 완료 전이라 ack하지 않는다');
  srv.rows.get(c.requestId).payment = 'refunded';
  await svc.reconcilePending(ACCOUNT);
  assert.equal(readState(userData).requests[c.requestId].acked, true);
});

test('GC4 · GE5: 이용권 의뢰 지우기 응답을 잃어도 다시 켤 때 반환 영수증으로 결과를 되살린다. 성공 응답의 영수증도 적는다', async () => {
  const srv = fakeServer(null, {ticketBalance: true});
  const userData = tmp();
  const {svc} = host({server: srv, userData});
  const ok = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal((await svc.deleteServerData(ACCOUNT, ok.requestId)).refunded, true);
  assert.equal(readState(userData).requests[ok.requestId].ticketReceipt, 'rcpt_1');
  assert.equal(readState(userData).requests[ok.requestId].ticketReturned, true);
  const lost = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  const seen = [];
  srv.onCall = async (fn, body) => { if (fn === 'delete-mentor-data') { const x = readState(userData).requests[body.requestId]; seen.push([x.deleting, Number.isFinite(x.deleteRequestedAt)]); } };
  srv.loseDeleteResponse = true;
  assert.equal((await svc.deleteServerData(ACCOUNT, lost.requestId)).code, 'NETWORK');
  assert.deepEqual(seen, [[true, true]], '부르기 전에 deleting과 요청 시각을 먼저 적는다');
  srv.onCall = null;
  const again = host({server: srv, userData});
  await again.svc.reconcilePending(ACCOUNT);
  const x = readState(userData).requests[lost.requestId];
  assert.deepEqual({t: x.ticketReturned, r: x.ticketReceipt, p: x.payment, pu: x.purged, d: x.deleting, s: x.serverState, n: x.notice},
    {t: true, r: 'rcpt_2', p: 'refunded', pu: true, d: false, s: 'access_revoked', n: '서버에서 지웠고 이용권 1회도 돌려받았습니다.'}, 'rcpt_1은 이미 짝이 있어 쓰지 않는다');
  // 반환 조회를 모르는 옛 서버: 정직하게 잔액 확인을 안내한다
  const old = fakeServer();
  const h2 = host({server: old});
  const q = await h2.svc.submitRequest(ACCOUNT, await agreedPayload(h2.svc));
  old.loseDeleteResponse = true;
  await h2.svc.deleteServerData(ACCOUNT, q.requestId);
  await h2.svc.reconcilePending(ACCOUNT);
  const y = readState(h2.userData).requests[q.requestId];
  assert.equal(y.gone, true);
  assert.match(y.notice, /이용권 1회가 돌아왔는지는 아직 확인하지 못했습니다/);
});

test('GE4: 업로드는 서버에 닿았는데 응답만 잃으면, 같은 토큰 · 같은 파일 재전송이 다시 적지 않고 성공한다', async () => {
  const srv = fakeServer();
  const userData = tmp();
  const {svc} = host({server: srv, userData});
  srv.loseUploadResponse = true;
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal(r.code, 'NETWORK');
  assert.equal(srv.rows.get(r.requestId).uploaded, true, '서버는 이미 받았다');
  const up = srv.calls.find(([fn]) => fn === 'mentor-upload')[1];
  const replay = await srv.call('mentor-upload', up);
  assert.equal(replay.ok, true);
  assert.equal(srv.idempotentUploads, 1);
  await assert.rejects(srv.call('mentor-upload', {...up, packet: Buffer.from('다른 파일').toString('base64')}), {code: 'UPLOAD_IN_PROGRESS'});
  const res = await svc.resumeRequest(ACCOUNT, r.requestId);
  assert.equal(res.ok, true, '이어서 올리기가 접수까지 잇는다');
  assert.equal(srv.rows.get(r.requestId).state, 'open');
});

test('GC5: 50건을 넘겨 정리할 때 피드백이 있거나 끝나지 않은 · 확인하지 않은 의뢰는 지우지 않는다', async () => {
  const srv = fakeServer();
  const {svc} = host({server: srv});
  const member = ACCOUNT.synk_user_id;
  const make = (i, extra) => ({requestId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, step: 'done', createdAt: i, title: 't', question: 'q', decisions: {}, ...extra});
  const s = {version: 1, requests: {}, order: []};
  for (let i = 0; i < 55; i++) { const r = make(i, i < 3 ? {feedback: FB, acked: true, serverState: 'submitted'} : i < 5 ? {acked: false, serverState: 'open'} : {acked: true, serverState: 'refunded'}); s.requests[r.requestId] = r; s.order.push(r.requestId); }
  await svc.store.write(member, s);
  assert.equal((await svc.applyFeedback(ACCOUNT, s.order[0], 'i0', '고친 글')).ok, true);
  const after = await svc.store.read(member);
  assert.equal(after.order.length, 50);
  for (let i = 0; i < 5; i++) assert.ok(after.requests[s.order[i]], i + ' 보존');
  for (let i = 5; i < 10; i++) assert.ok(!after.requests[s.order[i]], i + ' 정리');
  const all = {version: 1, requests: {}, order: []};
  for (let i = 0; i < 52; i++) { const r = make(i, {feedback: FB, acked: true}); all.requests[r.requestId] = r; all.order.push(r.requestId); }
  await svc.store.write(member, all);
  await svc.applyFeedback(ACCOUNT, all.order[0], 'i0', '고친 글');
  assert.equal((await svc.store.read(member)).order.length, 52, '다 지킬 건이면 그대로 둔다');
});

test('GC6: NOT_OWNER로 gone이 찍힌 건도 이어 올리기가 성공하면 gone을 풀어 다시 대조한다', async () => {
  const srv = fakeServer();
  let clock = Date.now();
  const {svc, userData} = host({server: srv, now: () => clock});
  srv.failNext['mentor-reserve'] = 'NETWORK';
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  // r3 GC5: 막 만든 예약(1분 안)은 NOT_OWNER로 gone을 찍지 않으니 1분 넘게 지난 뒤 대조한다
  clock += 2 * 60000;
  await svc.reconcilePending(ACCOUNT);
  assert.equal(readState(userData).requests[r.requestId].gone, true);
  assert.equal((await svc.resumeRequest(ACCOUNT, r.requestId)).ok, true);
  assert.equal(readState(userData).requests[r.requestId].gone, false);
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && b.requestId === r.requestId));
});

test('GC7: 대조의 늦은 reserved 답이 그사이 이어 올리기로 접수된 open을 되돌리지 못한다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  srv.failNext['mentor-upload'] = 'NETWORK';
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  // GD6: 틱 수에 기대지 않고, 대조가 mentor-status 안에 실제로 들어간 것(entered)을 확인한 뒤 이어 올리기를 돌린다
  const g = gate(), entered = gate();
  srv.onCall = async (fn, body) => { if (fn === 'mentor-status' && !body.ack) { entered.open(); await g.p; } };
  srv.statusOverride = () => ({state: 'reserved', payment: 'ticket_held'});
  const rec = svc.reconcilePending(ACCOUNT);
  await entered.p;
  srv.onCall = null;
  assert.equal((await svc.resumeRequest(ACCOUNT, r.requestId)).ok, true);
  g.open();
  await rec;
  const x = readState(userData).requests[r.requestId];
  assert.equal(x.serverState, 'open');
  assert.equal(x.step, STEP.DONE);
});

test('GC8: 예약 응답을 잃어 만료 시각이 없으면 만든 시각 + 15분으로 만료를 판단하고 이어서 올리라고 권하지 않는다', async () => {
  let clock = Date.UTC(2026, 11, 5, 9);
  const srv = fakeServer();
  const {svc, userData} = host({server: srv, now: () => clock});
  srv.failNext['mentor-reserve'] = 'NETWORK';
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  srv.statusOverride = () => ({state: 'reserved', payment: 'authorized'});
  clock += 16 * 60000;
  await svc.reconcilePending(ACCOUNT);
  const x = readState(userData).requests[r.requestId];
  assert.equal(x.expiresAt, Date.UTC(2026, 11, 5, 9) + 15 * 60000);
  assert.doesNotMatch(x.notice, /이어서 올리기/);
  const snap = (await svc.snapshot(ACCOUNT)).requests[0];
  assert.equal(snap.expired, true);
  // 서버가 만료 시각을 주면 그 값을 적는다
  const srv2 = fakeServer();
  const h2 = host({server: srv2, now: () => clock});
  srv2.failNext['mentor-reserve'] = 'NETWORK';
  const r2 = await h2.svc.submitRequest(ACCOUNT, await agreedPayload(h2.svc));
  srv2.statusOverride = () => ({state: 'reserved', payment: 'authorized', expiresAt: new Date(clock + 5 * 60000).toISOString()});
  await h2.svc.reconcilePending(ACCOUNT);
  assert.equal(readState(h2.userData).requests[r2.requestId].expiresAt, clock + 5 * 60000);
  assert.match(readState(h2.userData).requests[r2.requestId].notice, /이어서 올리기/);
});

test('GC10: 「지금 지우기」로 서버 의뢰를 지운 뒤에는 이의 입력을 닫고 호출도 NOT_ELIGIBLE로 막는다', async () => {
  const srv = fakeServer();
  const {svc} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  srv.rows.get(r.requestId).state = 'submitted';
  await svc.fetchFeedback(ACCOUNT, r.requestId);
  assert.equal((await svc.snapshot(ACCOUNT)).requests[0].disputeOpen, true);
  await svc.deleteServerData(ACCOUNT, r.requestId);
  assert.equal((await svc.snapshot(ACCOUNT)).requests[0].disputeOpen, false);
  srv.calls.length = 0;
  assert.equal((await svc.disputeRequest(ACCOUNT, r.requestId, '이의')).code, 'NOT_ELIGIBLE');
  assert.ok(!srv.calls.some(([fn]) => fn === 'mentor-dispute'));
});

test('GC11: Solio가 정션이면 mkdir 전에 STORAGE로 멈추고 바깥 경로에 폴더를 만들지 않는다', async () => {
  const userData = tmp(), elsewhere = tmp();
  fs.symlinkSync(elsewhere, path.join(userData, 'Solio'), process.platform === 'win32' ? 'junction' : 'dir');
  const {svc} = host({server: fakeServer(), userData});
  await assert.rejects(svc.store.write(ACCOUNT.synk_user_id, {version: 1, requests: {}, order: []}), {code: 'STORAGE'});
  assert.equal(fs.existsSync(path.join(elsewhere, 'Mentor')), false, '바깥에 Mentor 폴더가 생기지 않는다');
});

test('GB7 · GB8: 보완점 원문은 그 의뢰의 계획서에서 찾고, 「반영」은 수정안을 확인해 적용해야만 정해진다', async () => {
  const srv = fakeServer();
  const seenHook = [];
  const h = host({server: srv, suggestRewrite: async x => { seenHook.push(x); return x.original + '\n(고친 안)'; }});
  const r = await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc));
  const planB = PLAN.replace('고객사 한빛마트에 납품합니다.', '계획서 B의 다른 시장 문장입니다.');
  h.setView({...VIEW, read: {...VIEW.read, paragraphs: planB.split('\n').map(text => ({text}))}});
  srv.rows.get(r.requestId).state = 'submitted';
  const packetA = readState(h.userData).requests[r.requestId].packet;
  await h.svc.fetchFeedback(ACCOUNT, r.requestId);
  const snap = (await h.svc.snapshot(ACCOUNT)).requests[0];
  assert.match(snap.originals.i0, /한빛마트/, '의뢰 A 자신의 원문');
  assert.doesNotMatch(snap.originals.i0, /계획서 B/);
  assert.ok(!JSON.stringify(srv.calls).includes('매달 다시 주문'), '원문(planText)은 서버로 나가지 않는다');
  const sug = await h.svc.act(ACCOUNT, 'suggest', {requestId: r.requestId, itemKey: 'i0'});
  assert.equal(sug.ok, true);
  assert.match(sug.original, /한빛마트/);
  assert.match(sug.suggestion, /\(고친 안\)$/);
  assert.equal(seenHook[0].direction, '경쟁사 비교표를 넣으세요');
  assert.equal((await h.svc.snapshot(ACCOUNT)).requests[0].decisions.i0, undefined, '제안만으로는 바뀌지 않는다');
  const ap = await h.svc.act(ACCOUNT, 'apply', {requestId: r.requestId, itemKey: 'i0', text: '확인한 수정문'});
  assert.equal(ap.decisions.i0, 'apply');
  const s2 = (await h.svc.snapshot(ACCOUNT)).requests[0];
  assert.equal(s2.applied.i0.text, '확인한 수정문');
  assert.equal((await h.svc.act(ACCOUNT, 'apply', {requestId: r.requestId, itemKey: 'i0', text: 'x'.repeat(4001)})).code, 'VALUE');
  const off = await h.svc.act(ACCOUNT, 'apply', {requestId: r.requestId, itemKey: 'i0', text: null});
  assert.deepEqual([off.decisions.i0, off.applied.i0], [undefined, undefined], '반영 거두기');
  // 기본 제안기(AI 없음)와 planText가 없는 옛 기록의 packet 대체
  const plain = host({server: srv, userData: h.userData});
  const st = await plain.svc.store.read(ACCOUNT.synk_user_id);
  // r3 GC8: 피드백을 받을 때 originals를 고정하고 planText · packet을 비우므로, 옛 기록(발췌 없이 packet만 남음)을 직접 만든다
  delete st.requests[r.requestId].planText; delete st.requests[r.requestId].originals; st.requests[r.requestId].packet = packetA; await plain.svc.store.write(ACCOUNT.synk_user_id, st);
  const s3 = await plain.svc.act(ACCOUNT, 'suggest', {requestId: r.requestId, itemKey: 'i0'});
  assert.match(s3.suggestion, /→ 보완: 경쟁사 비교표를 넣으세요/);
  assert.match((await plain.svc.snapshot(ACCOUNT)).requests[0].originals.i0, /\[고객사 A\]/, '옛 기록은 가린 packet에서 찾는다');
  assert.equal(mentorArgs('apply', {requestId: 'x', itemKey: 'i0', text: 7}), null, 'GD2: 숫자는 반영 거두기(null)로 바꾸지 않고 거절한다');
  assert.deepEqual(mentorArgs('suggest', {requestId: 'x', itemKey: 'i0', extra: 1}), {requestId: 'x', itemKey: 'i0'});
  const preload = fs.readFileSync(path.join(__dirname, '../src/preload.cjs'), 'utf8');
  assert.match(preload, /'decide','suggest','apply'/);
});

// ───────────── 방(화면) 회귀 ─────────────
const RID = '44444444-4444-4444-8444-444444444444';
function roomWith({requests = [], prepare = null} = {}) {
  const calls = [];
  let snapValue = {ok: true, configured: true, price: A.MENTOR_PRICE, busy: false, requests};
  const api = {snapshot: async () => snapValue, onChanged: () => () => {},
    act: async (action, args) => { calls.push([action, args]); if (action === 'prepare') return prepare ? prepare() : {ok: true, precheck: A.mentorPrecheck(VIEW), planText: A.planTextOf(VIEW), titleBase: 't'};
      if (action === 'suggest') return {ok: true, original: '원문 칸', suggestion: '제안 수정문'}; return {ok: true}; }};
  return {api, calls, set: v => { snapValue = {...snapValue, requests: v}; }};
}
const reqRow = extra => ({requestId: RID, title: '의뢰', question: 'q', state: 'submitted', payment: 'captured', step: 'done', decisions: {}, consentedAt: Date.now(), feedback: FB, originals: {i0: '의뢰 A의 시장성 원문'}, applied: {}, ...extra});

test('방 GB1 · GB4 · GB5 · GB6: 다시 배정 고름 · 추가 가림 한도 · 64자 뒤 변경 · 준비 전 넘어가기', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  let plan = A.planTextOf(VIEW);
  const g = gate();
  let first = true;
  const w = roomWith({prepare: async () => { if (first) { first = false; await g.p; } return {ok: true, precheck: A.mentorPrecheck(VIEW), planText: plan, titleBase: 't'}; }});
  const room = createSolioMentorRoom({api: w.api});
  const opening = room.open();
  await tick(); await tick();
  assert.equal(room.scene().kind, 'precheck');
  assert.equal(room.scene().next, null, '준비가 끝나기 전에는 「의뢰서 쓰기」가 없다');
  await room.act('next');
  assert.equal(room.scene().kind, 'precheck', '준비 전에는 넘어가지 않는다');
  g.open(); await opening;
  assert.ok(room.scene().next);
  // GB5: 64자 뒤의 한 글자만 바뀐 계획서
  const before = room.request().packet;
  plan = plan.replace('5억', '6억');
  await room.act('restart'); await tick(); await tick();
  assert.notEqual(room.request().packet, before);
  assert.match(room.request().packet, /6억/);
  await room.act('next'); room.input('question', '괜찮나요?'); await room.act('next');
  assert.equal(room.scene().kind, 'mask');
  // GB4
  for (let i = 0; i < A.LIMITS.extraMasks; i++) { room.input('mask', '가림말' + i); await room.act('mask-add'); }
  assert.equal(room.draft.extraMasks.length, A.LIMITS.extraMasks);
  room.input('mask', '고객사비밀');
  await room.act('mask-add');
  assert.equal(room.ui.said, `추가 가림은 최대 ${A.LIMITS.extraMasks}개까지 넣을 수 있습니다.`);
  assert.equal(room.draft.maskInput, '고객사비밀', '입력을 비우지 않는다');
  room.input('mask', '가림말0'); await room.act('mask-add');
  assert.match(room.ui.said, /이미/);
  // GB1
  await room.act('next');
  assert.equal(room.scene().kind, 'final');
  room.input('agree', true);
  room.input('reassign', 'no'); room.input('reassign', 'yes');
  assert.equal(room.scene().consent.check.on, false, '허용 → 취소 → 허용으로 돌아와도 다시 동의해야 한다');
  assert.equal(room.scene().consent.send.disabled, true);
});

test('방 GB2 · GB3 · GB9 · GB10 · GA6: 지우기 확인, code 문구, 이의 안내, 한 건일 때 「나중에」 해제, 만료 예약', async () => {
  const {createSolioMentorRoom, mentorCodeText} = await import('../renderer/solio-mentor-room.mjs');
  assert.equal(mentorCodeText('EXPIRED', 'dispute'), '피드백 제출 후 7일이 지나 이의를 제기할 수 없습니다.');
  assert.equal(mentorCodeText('EXPIRED'), '예약 시간이 지났습니다. 결제 매입 여부와 파일 상태를 확인한 뒤 접수하거나 자동으로 되돌립니다.');
  const w = roomWith({requests: [reqRow({state: 'refunded', payment: 'refunded', feedback: null, decisions: {}})]});
  const room = createSolioMentorRoom({api: w.api});
  await room.open();
  await room.act('goto', '5');
  let d = room.scene().detail;
  assert.ok(d.acts.some(a => a.act === 'delete'), '환불된 의뢰도 지울 수 있다');
  await room.act('delete', RID);
  d = room.scene().detail;
  assert.match(d.deleteConfirm.say, /이의 제기를 할 수 없습니다/);
  assert.ok(!w.calls.some(([a]) => a === 'delete'), '확인 전에는 보내지 않는다');
  await room.act('delete-confirm', RID);
  assert.deepEqual(w.calls.filter(([a]) => a === 'delete'), [['delete', {requestId: RID}]]);
  // GB9 · GB10
  w.set([reqRow({decisions: {i0: 'later'}, disputeOpen: true})]);
  await room.refresh();
  d = room.scene().detail;
  assert.equal(d.dispute.hint, '멘토가 피드백을 제출한 시각부터 7일 안에 한 번 낼 수 있습니다.');
  assert.equal(d.rows.find(x => x.key === 'i0').original, '의뢰 A의 시장성 원문', 'GB7: 원문은 그 의뢰의 originals');
  await room.act('decide', `${RID}|i0|later`);
  assert.deepEqual(w.calls.at(-1), ['decide', {requestId: RID, itemKey: 'i0', decision: null}], '고른 의뢰가 없어도 보이는 의뢰의 결정을 읽어 해제한다');
  // GA6
  w.set([reqRow({state: 'reserved', payment: 'authorized', step: 'uploading', feedback: null, expired: true, notice: '예약했습니다. 「이어서 올리기」를 누르면 의뢰가 접수됩니다.'})]);
  await room.refresh();
  assert.equal(room.scene().sub, '예약 시간이 지나 결제 상태를 확인하고 있습니다. 몇 분 안에 결과를 알려 드립니다.');
  assert.ok(!room.scene().detail.acts.some(a => a.act === 'resume'));
});

test('방 GB8: 「반영」은 수정안 확인 패널을 열고, 고친 글로 「이대로 적용」을 눌러야 apply가 간다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const w = roomWith({requests: [reqRow()]});
  const room = createSolioMentorRoom({api: w.api});
  await room.open(); await room.act('goto', '5');
  await room.act('decide', `${RID}|i0|apply`);
  assert.ok(!w.calls.some(([a]) => a === 'apply' || a === 'decide'), '바로 적용하지 않는다');
  let row = room.scene().detail.rows.find(x => x.key === 'i0');
  assert.equal(row.suggest.original, '원문 칸');
  assert.equal(row.suggest.value, '제안 수정문');
  room.input('suggest', '손님이 고친 글');
  await room.act('apply-confirm', `${RID}|i0`);
  assert.deepEqual(w.calls.at(-1), ['apply', {requestId: RID, itemKey: 'i0', text: '손님이 고친 글'}]);
  assert.equal(room.scene().detail.rows.find(x => x.key === 'i0').suggest, null);
  w.set([reqRow({decisions: {i0: 'apply'}, applied: {i0: {text: '손님이 고친 글', at: 1}}})]);
  await room.refresh();
  row = room.scene().detail.rows.find(x => x.key === 'i0');
  assert.equal(row.applied, '손님이 고친 글');
  await room.act('decide', `${RID}|i0|apply`);
  assert.deepEqual(w.calls.at(-1), ['apply', {requestId: RID, itemKey: 'i0', text: null}], '다시 누르면 반영을 거둔다');
  await room.act('decide', `${RID}|i1|apply`);
  await room.act('apply-cancel');
  assert.equal(room.scene().detail.rows.find(x => x.key === 'i1').suggest, null);
});

test('뷰 GB11: dispose 뒤 늦게 끝난 prepare가 호스트에 화면을 다시 붙이지 않는다', async () => {
  const {mountSolioMentor} = await import('../renderer/solio-mentor-view.mjs');
  const mk = tag => ({tagName: tag, children: [], dataset: {}, style: {}, classList: {s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }}, nodeType: 1,
    append(...k) { this.children.push(...k); }, setAttribute() {}, replaceChildren(...k) { this.children = k; }, addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, contains() { return false; }, focus() {}});
  const doc = {createElement: mk, createTextNode: t => ({nodeType: 3, t}), activeElement: null};
  const host0 = mk('div');
  const g = gate();
  const w = roomWith({prepare: async () => { await g.p; return {ok: true, precheck: A.mentorPrecheck(VIEW), planText: A.planTextOf(VIEW), titleBase: 't'}; }});
  const view = mountSolioMentor(host0, {api: w.api, doc});
  view.open();
  await tick(); await tick();
  assert.ok(host0.children.length > 0);
  view.dispose();
  assert.equal(host0.children.length, 0);
  g.open(); await tick(); await tick(); await tick();
  assert.equal(host0.children.length, 0, '닫힌 호스트에 다시 그리지 않는다');
});

// ── r2 데스크톱 본체 (GB·CB·GD) ──
const rid2 = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIB = 1024 * 1024;
/* 서버 응답만 잃게 한다: 서버는 처리하고 앱에는 NETWORK가 간다 */
const loseResponse = (srv, fn) => { const orig = srv.call; let once = true; srv.call = async (f, body) => { const out = await orig(f, body); if (f === fn && once) { once = false; throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); } return out; }; };
async function withFeedback(extra = {}) {
  const srv = fakeServer(null, extra.opts || {});
  const h = host({server: srv, ...(extra.now ? {now: extra.now} : {})});
  const r = await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc));
  srv.rows.get(r.requestId).state = 'submitted';
  assert.equal((await h.svc.fetchFeedback(ACCOUNT, r.requestId)).ok, true);
  return {srv, h, id: r.requestId};
}

test('GD1 · GD2 · GB11: 본체 applyFeedback은 null만 거두기, 숫자 · undefined는 VALUE, trim 뒤 상한 초과는 자르지 않고 VALUE', async () => {
  const {h, id} = await withFeedback();
  assert.equal((await h.svc.act(ACCOUNT, 'apply', {requestId: id, itemKey: 'i0', text: '고친 글'})).ok, true);
  for (const bad of [7, undefined, {}, ['x']]) {
    assert.equal((await h.svc.applyFeedback(ACCOUNT, id, 'i0', bad)).code, 'VALUE', String(bad));
    assert.equal((await h.svc.act(ACCOUNT, 'apply', {requestId: id, itemKey: 'i0', text: bad})).code, 'VALUE', 'act ' + String(bad));
  }
  assert.equal(readState(h.userData).requests[id].applied.i0.text, '고친 글', '잘못된 타입이 반영을 거두지 않는다');
  assert.equal((await h.svc.applyFeedback(ACCOUNT, id, 'i0', 'x'.repeat(A.APPLY_TEXT_MAX + 1))).code, 'VALUE');
  assert.equal((await h.svc.applyFeedback(ACCOUNT, id, 'i0', '  ' + 'y'.repeat(A.APPLY_TEXT_MAX) + '  ')).ok, true, 'trim 뒤 길이로 잰다');
  assert.equal(readState(h.userData).requests[id].applied.i0.text.length, A.APPLY_TEXT_MAX);
  assert.equal((await h.svc.applyFeedback(ACCOUNT, id, 'i0', null)).ok, true);
  assert.equal(readState(h.userData).requests[id].applied.i0, undefined);
  // IPC 거르기: 넘치는 글을 몰래 잘라 건네지 않는다
  assert.equal(mentorArgs('apply', {requestId: 'x', itemKey: 'i0', text: 'z'.repeat(A.APPLY_TEXT_MAX + 1)}), null);
  assert.equal(mentorArgs('apply', {requestId: 'x', itemKey: 'i0'}), null, 'undefined도 거절');
  assert.deepEqual(mentorArgs('apply', {requestId: 'x', itemKey: 'i0', text: null}), {requestId: 'x', itemKey: 'i0', text: null});
  assert.equal(mentorArgs('apply', {requestId: 'x', itemKey: 'i0', text: ' ok '}).text, ' ok ');
  assert.equal(mentorArgs('submit', {}).paymentMode, 'ticket');
  assert.equal(mentorArgs('submit', {paymentMode: 'ticket'}).paymentMode, 'ticket');
  assert.equal(mentorArgs('submit', {paymentMode: null}), null);
});

test('GD3: canonical_json 키와 unmasked_fields는 코드 포인트가 아니라 UTF-16 코드 단위로 정렬한다(BMP 상위 \\uFF00 > 서로게이트 페어 😀)', () => {
  // 코드 포인트로는 U+FF00 < U+1F600이지만, UTF-16 코드 단위로는 0xD83D(😀의 앞 절반) < 0xFF00이다
  assert.equal(A.canonicalJson({'＀': 1, '😀': 2}), '{"😀":2,"＀":1}');
  assert.equal(A.canonicalJson({'😀': 2, '＀': 1}), '{"😀":2,"＀":1}', '넣은 순서와 상관없다');
  assert.deepEqual(A.sortUnmasked([{field: '＀', value: 'a'}, {field: '😀', value: 'b'}]).map(x => x.field), ['😀', '＀']);
  const payload = A.consentPayload({packetSha256: nodeSha('p'), title: 't', question: 'q', unmaskedFields: [{field: '＀', value: '1'}, {field: '😀', value: '2'}], allowReassign: true});
  assert.ok(A.canonicalJson(payload).indexOf('😀') < A.canonicalJson(payload).indexOf('＀'));
});

test('GD4: 피드백 전 카드 의뢰를 지우면 가짜 서버도 의뢰 본문 · 제목 · 질문 · 가림 해제 · 패킷을 실제로 지우고 결제 행만 환불 대조용으로 남긴다', async () => {
  const srv = fakeServer();
  const {svc} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, {...(await agreedPayload(svc)), paymentMode: 'card'});
  const before = srv.rows.get(r.requestId);
  assert.ok(before.packet && before.title && before.question && 'unmasked_fields' in before, '지우기 전에는 본문이 있다');
  assert.equal((await svc.deleteServerData(ACCOUNT, r.requestId)).purged, true);
  const row = srv.rows.get(r.requestId);
  for (const k of ['packet', 'title', 'question', 'unmasked_fields', 'packet_sha256']) assert.ok(!(k in row), k + ' 이(가) 남지 않는다');
  assert.equal(row.payment, 'refund_pending');
  assert.ok(!JSON.stringify(row).includes('사업계획서'), '제목 글자도 남지 않는다');
});

test('GD5 · CD1: 예약 응답을 잃은 건을 실제 본체 경로(reconcile → resume)로 되살리고, 만료 경계(만든 시각 + 15분)를 정확히 지킨다', async () => {
  const T = Date.UTC(2026, 11, 5, 9);
  for (const [offset, expired] of [[A.RESERVE_MS - 1, false], [A.RESERVE_MS, true]]) {
    let clock = T;
    const srv = fakeServer();
    loseResponse(srv, 'mentor-reserve');
    const {svc, userData} = host({server: srv, now: () => clock});
    const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
    assert.equal(r.code, 'NETWORK');
    assert.equal(srv.rows.get(r.requestId).state, 'reserved', '서버는 예약했다');
    assert.equal(readState(userData).requests[r.requestId].expiresAt, undefined, '만료 시각을 받지 못했다');
    clock = T + offset;
    await svc.reconcilePending(ACCOUNT);
    const x = readState(userData).requests[r.requestId];
    assert.equal(x.expiresAt, T + A.RESERVE_MS);
    const snap = (await svc.snapshot(ACCOUNT)).requests[0];
    assert.equal(snap.expired, expired, 'offset ' + offset);
    if (!expired) {
      assert.match(x.notice, /이어서 올리기/);
      const res = await svc.resumeRequest(ACCOUNT, r.requestId);
      assert.equal(res.ok, true, '같은 requestId로 이어 올린다');
      assert.equal(srv.rows.get(r.requestId).state, 'open');
      assert.equal(readState(userData).requests[r.requestId].step, STEP.DONE);
    } else assert.doesNotMatch(x.notice, /이어서 올리기/, '만료 경계 시각에는 이어서 올리라고 하지 않는다');
  }
});

test('GD7: 업로드 base64를 풀어낸 UTF-8 평문에 가린 원문이 하나도 없고, PC에 둔 packet과 바이트가 같다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  const up = srv.calls.find(([fn]) => fn === 'mentor-upload')[1];
  const bytes = Buffer.from(up.packet, 'base64');
  assert.equal(bytes.toString('base64'), up.packet, '정규 base64');
  const plain = bytes.toString('utf8');
  const masked = A.anonymize({text: PLAN}).detections.filter(d => d.masked !== false);
  assert.ok(masked.length >= 8);
  for (const d of masked) assert.ok(!plain.includes(d.original), d.original + ' 이(가) 업로드 평문에 남지 않는다');
  for (const leak of ['솔리오랩', '홍길동', '010-1234-5678', 'ceo@solio', '123-45-67890', '테헤란로', '한빛마트']) assert.ok(!plain.includes(leak), leak);
  assert.equal(plain, readState(userData).requests[r.requestId].packet);
});

test('GB2 · GB3: 같은 회원이 로그아웃 뒤 다시 로그인(세대가 바뀜)하면 snapshot · prepareDraft는 읽기를 마친 뒤 AUTH_CHANGED로 멈추고 앞 세션 자료를 돌려주지 않는다', async () => {
  const srv = fakeServer();
  const h = host({server: srv});
  await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc));
  assert.equal((await h.svc.snapshot(ACCOUNT)).requests.length, 1);
  // 읽는 도중(realpath)에 같은 회원의 새 세대로 바뀐다
  const realpath = h.svc.__io.realpath;
  h.svc.__io.realpath = async (...x) => { h.setLive({...ACCOUNT, sessionGeneration: 2}); return realpath(...x); };
  const snap = await h.svc.snapshot(ACCOUNT);
  h.svc.__io.realpath = realpath;
  assert.deepEqual(snap, {ok: false, code: 'AUTH_CHANGED'}, '앞 세션의 의뢰 목록을 돌려주지 않는다');
  assert.equal((await h.svc.snapshot(ACCOUNT)).code, 'AUTH_CHANGED', '세대가 다른 계정 묶음은 처음부터 막는다');
  assert.equal((await h.svc.snapshot({...ACCOUNT, sessionGeneration: 2})).ok, true, '새 세대로는 연다');
  let live = ACCOUNT;
  const svc = createSolioMentor({userData: tmp(), current: () => live, server: srv.call,
    bizplanSnapshot: async () => { live = {...ACCOUNT, sessionGeneration: 3}; return {ok: true, view: VIEW}; }});
  const prep = await svc.prepareDraft(ACCOUNT);
  assert.deepEqual(prep, {ok: false, code: 'AUTH_CHANGED'}, '계획서 원문(planText)을 돌려주지 않는다');
});

test('GB4 · CB3: 12 MiB를 넘으면 오래된 끝난 의뢰의 planText · packet만 먼저 비우고(피드백 · 원문 캐시 보존, 최신 우선), 16 MiB를 넘는 장부는 UTF-8 바이트로 재어 쓰기 전에 STORAGE로 거절한다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const member = ACCOUNT.synk_user_id;
  // 한글은 UTF-16 길이 6M자여도 UTF-8로는 18 MiB다: 글자 수가 아니라 바이트로 잰다
  await assert.rejects(svc.store.write(member, {version: 1, requests: {big: {planText: '가'.repeat(6 * MIB)}}, order: ['big']}), {code: 'STORAGE'});
  assert.equal(fs.existsSync(stateFile(userData)), false, '쓰지 않았다');
  const plan = PLAN + '\n# 부록\n';
  const mk = (n, extra) => ({requestId: rid2(n), step: STEP.DONE, createdAt: n, consentedAt: n, title: 't' + n, question: 'q', decisions: {}, applied: {}, rev: 0,
    planText: plan + 'x'.repeat(5 * MIB), packet: 'p'.repeat(64), ...extra});
  const s = {version: 1, requests: {}, order: []};
  for (const r of [mk(1, {feedback: FB, serverState: 'submitted'}), mk(2, {feedback: FB, serverState: 'submitted'}), mk(3, {serverState: 'open'})]) { s.requests[r.requestId] = r; s.order.push(r.requestId); }
  await svc.store.write(member, s);
  assert.equal((await svc.applyFeedback(ACCOUNT, rid2(2), 'i0', '고친 글')).ok, true);
  const after = readState(userData);
  const old = after.requests[rid2(1)];
  assert.equal(old.planText, undefined, '가장 오래된 끝난 의뢰의 원문을 비운다');
  assert.equal(old.packet, undefined);
  assert.deepEqual(old.feedback, FB, '피드백은 그대로');
  assert.match(old.originals.i0, /한빛마트/, '보완점별 원문은 캐시로 남긴다');
  assert.ok(after.requests[rid2(2)].planText.length > 5 * MIB, '더 최근 의뢰는 비우지 않는다(12 MiB 아래로 내려가면 멈춘다)');
  assert.ok(after.requests[rid2(3)].planText, '끝나지 않은 의뢰는 비우지 않는다');
  assert.ok(fs.statSync(stateFile(userData)).size <= 12 * MIB);
  const snap = (await svc.snapshot(ACCOUNT)).requests.find(x => x.requestId === rid2(1));
  assert.match(snap.originals.i0, /한빛마트/, '화면은 캐시한 원문을 그대로 본다');
  const sug = await svc.suggestApply(ACCOUNT, rid2(1), 'i0');
  assert.match(sug.original, /한빛마트/, '수정안도 캐시한 원문에서 시작한다');
  // 비울 수 있는 것이 없는데 여유 한도를 넘게 되면 쓰기 전에 거절하고 장부는 그대로다.
  // 6차 GA12: 보완문 적용은 대기 의뢰가 없으면 16 MiB + 512 KiB(5차 GA5) 위 64 KiB까지 받으니 그 끝(읽기 한도)에서 잰다
  const HARD = 16 * MIB + 512 * 1024 + 64 * 1024;
  const u = {version: 1, requests: {}, order: []};
  const r9 = mk(9, {step: STEP.CONFIRMING, feedback: FB, planText: ''});
  u.requests[r9.requestId] = r9; u.order.push(r9.requestId);
  r9.planText = 'x'.repeat(HARD - 2000 - Buffer.byteLength(JSON.stringify(u), 'utf8'));
  await svc.store.write(member, u, undefined, {limit: HARD});
  const res = await svc.applyFeedback(ACCOUNT, r9.requestId, 'i0', '가'.repeat(A.APPLY_TEXT_MAX));
  assert.equal(res.code, 'STORAGE');
  assert.deepEqual(readState(userData).requests[r9.requestId].applied, {}, '거절한 쓰기는 남지 않는다');
});

test('GB5 · CB1: 피드백을 받은 뒤 지우기 응답을 잃은 건(deleteRequestedAt)도 mentor-status로 물어 purged · 이의 닫힘을 확정한다. 지우기가 닿지 않았으면 요청 표시를 푼다', async () => {
  const {srv, h, id} = await withFeedback();
  srv.onCall = async (fn, body) => { if (fn === 'delete-mentor-data') { srv.rows.delete(body.requestId); throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); } };
  assert.equal((await h.svc.deleteServerData(ACCOUNT, id)).code, 'NETWORK');
  srv.onCall = null;
  let x = readState(h.userData).requests[id];
  assert.ok(Number.isFinite(x.deleteRequestedAt) && !x.deleting && x.serverState === 'submitted');
  srv.calls.length = 0;
  await h.svc.reconcilePending(ACCOUNT);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && b.requestId === id), '피드백이 있어도 상태를 묻는다');
  const snap = (await h.svc.snapshot(ACCOUNT)).requests[0];
  assert.equal(snap.purged, true);
  assert.equal(snap.disputeOpen, false);
  assert.ok(snap.feedback, '사본은 그대로');
  // 지우기가 서버에 닿지 않은 경우: 서버가 submitted로 답해도 늦게 끝날 수 있으니 24시간은 요청 표시를 남겨 묻고(r4 GA21), 그 뒤에는 풀고 더는 묻지 않는다
  let clock = Date.now();
  const b = await withFeedback({now: () => clock, opts: {submittedAt: clock}});
  b.srv.failNext['delete-mentor-data'] = 'NETWORK';
  await b.h.svc.deleteServerData(ACCOUNT, b.id);
  await b.h.svc.reconcilePending(ACCOUNT);
  assert.ok(Number.isFinite(readState(b.h.userData).requests[b.id].deleteRequestedAt), '24시간 안에는 요청 표시를 남긴다');
  clock += 25 * 60 * 60 * 1000;
  await b.h.svc.reconcilePending(ACCOUNT);
  x = readState(b.h.userData).requests[b.id];
  assert.equal(x.deleteRequestedAt, null);
  assert.equal((await b.h.svc.snapshot(ACCOUNT)).requests[0].disputeOpen, true, '서버 행이 살아 있으니 이의는 열려 있다');
  b.srv.calls.length = 0;
  await b.h.svc.reconcilePending(ACCOUNT);
  assert.ok(!b.srv.calls.some(([fn]) => fn === 'mentor-status'), '다시 묻지 않는다');
});

test('CB5: 종료 상태로 답한 제출 건은 피드백을 먼저 받아 PC에 둔 뒤에만 ack하고, 못 보낸 별점은 ack한 건이어도 다시 보낸다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  Object.assign(srv.rows.get(r.requestId), {state: 'submitted', payment: 'refunded'});
  srv.failNext['get-mentor-feedback'] = 'NETWORK';
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  assert.ok(!srv.calls.some(([, b]) => b.ack), '피드백을 받지 못했으면 ack하지 않는다');
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  const order = srv.calls.map(([fn, b]) => fn + (b.ack ? ':ack' : ''));
  assert.ok(order.indexOf('get-mentor-feedback') >= 0 && order.indexOf('get-mentor-feedback') < order.indexOf('mentor-status:ack'), order.join(' '));
  assert.equal(readState(userData).requests[r.requestId].acked, true);
  srv.failNext['mentor-rate'] = 'NETWORK';
  assert.equal((await svc.rateFeedback(ACCOUNT, r.requestId, 3)).sent, false);
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  assert.deepEqual(srv.calls.map(c => c[0]), ['mentor-rate'], 'ack한 건은 상태를 묻지 않지만 별점은 다시 보낸다');
  assert.equal(readState(userData).requests[r.requestId].rateSent, true);
});

test('CB6: 별점 재전송이 NOT_OWNER · PURGED이거나 30일 파기 시각이 지났으면 rateSent를 skipped로 두고 더 보내지 않는다', async () => {
  const {srv, h, id} = await withFeedback();
  srv.failNext['mentor-rate'] = 'NETWORK';
  await h.svc.rateFeedback(ACCOUNT, id, 5);
  srv.rows.delete(id);
  await h.svc.reconcilePending(ACCOUNT);
  assert.equal(readState(h.userData).requests[id].rateSent, 'skipped');
  srv.calls.length = 0;
  await h.svc.reconcilePending(ACCOUNT);
  assert.ok(!srv.calls.some(([fn]) => fn === 'mentor-rate'), '무한 재시도하지 않는다');
  let clock = Date.now();
  const p = await withFeedback({now: () => clock});
  p.srv.failNext['mentor-rate'] = 'NETWORK';
  await p.h.svc.rateFeedback(ACCOUNT, p.id, 4);
  clock += 31 * 24 * 3600000;
  p.srv.calls.length = 0;
  await p.h.svc.reconcilePending(ACCOUNT);
  assert.ok(!p.srv.calls.some(([fn]) => fn === 'mentor-rate'), '파기 뒤에는 보내지 않는다');
  assert.equal(readState(p.h.userData).requests[p.id].rateSent, 'skipped');
});

test('GB6: 늦게 온 open 답이 그사이 취소(cancelled)를 덮지 못하고, 늦은 NOT_OWNER가 앞으로 간(rev가 오른) 의뢰에 gone을 찍지 못한다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  const g = gate(), entered = gate();
  srv.onCall = async (fn, body) => { if (fn === 'mentor-status' && !body.ack) { entered.open(); await g.p; } };
  srv.statusOverride = () => ({state: 'open', payment: 'ticket_used'});
  const rec = svc.reconcilePending(ACCOUNT);
  await entered.p;
  srv.onCall = null;
  assert.equal((await svc.cancelRequest(ACCOUNT, r.requestId)).ok, true);
  g.open(); await rec;
  assert.equal(readState(userData).requests[r.requestId].serverState, 'cancelled', '종료 상태는 되돌리지 않는다');
  // 늦은 NOT_OWNER
  const s2 = fakeServer();
  const h2 = host({server: s2});
  s2.failNext['mentor-reserve'] = 'NETWORK';
  const r2 = await h2.svc.submitRequest(ACCOUNT, await agreedPayload(h2.svc));
  const g2 = gate(), e2 = gate();
  s2.onCall = async (fn, body) => { if (fn === 'mentor-status' && !body.ack) { e2.open(); await g2.p; } };
  s2.failNext['mentor-status'] = 'NOT_OWNER';
  const rec2 = h2.svc.reconcilePending(ACCOUNT);
  await e2.p;
  s2.onCall = null;
  assert.equal((await h2.svc.resumeRequest(ACCOUNT, r2.requestId)).ok, true);
  g2.open(); await rec2;
  const x = readState(h2.userData).requests[r2.requestId];
  assert.notEqual(x.gone, true, '이어 올리기로 앞으로 간 의뢰에 gone을 찍지 않는다');
  assert.equal(x.serverState, 'open');
});

test('GB7: 반환 영수증은 지우기 요청 시각 뒤의 것만 짝짓고(5초 앞당김 없음), 반환 조회가 일시 오류면 gone을 찍지 않고 다음 대조로 미룬다', async () => {
  for (const [lag, recovered] of [[-1000, false], [0, true]]) {
    let clock = Date.UTC(2026, 11, 5, 9);
    const srv = fakeServer(null, {ticketBalance: true});
    srv.clock = () => clock + lag;
    const {svc, userData} = host({server: srv, now: () => clock});
    const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
    srv.loseDeleteResponse = true;
    await svc.deleteServerData(ACCOUNT, r.requestId);
    await svc.reconcilePending(ACCOUNT);
    const x = readState(userData).requests[r.requestId];
    assert.equal(!!x.ticketReturned, recovered, 'lag ' + lag);
    if (!recovered) assert.match(x.notice, /아직 확인하지 못했습니다/, '요청 전의 영수증으로 짐작하지 않는다');
  }
  // 요청 시각(deleteRequestedAt)을 모르면 짝짓지 않는다
  const srv = fakeServer(null, {ticketBalance: true});
  srv.returns = [{receiptRef: 'rcpt_x', at: new Date().toISOString()}];
  const {svc, userData} = host({server: srv});
  const st = {version: 1, requests: {}, order: []};
  st.requests[rid2(7)] = {requestId: rid2(7), step: STEP.DONE, createdAt: Date.now() - 60000, title: 't', question: 'q', decisions: {}, deleting: true, serverState: 'open', reserveBody: {paymentMode: 'ticket'}, rev: 0};
  st.order.push(rid2(7));
  await svc.store.write(ACCOUNT.synk_user_id, st);
  await svc.reconcilePending(ACCOUNT);
  assert.equal(readState(userData).requests[rid2(7)].ticketReceipt, undefined);
  // 반환 조회 자체가 끊기면 gone을 찍지 않는다
  const s3 = fakeServer(null, {ticketBalance: true});
  const h3 = host({server: s3});
  const q = await h3.svc.submitRequest(ACCOUNT, await agreedPayload(h3.svc));
  s3.loseDeleteResponse = true;
  await h3.svc.deleteServerData(ACCOUNT, q.requestId);
  s3.onCall = async (fn, body) => { if (fn === 'mentor-status' && body.ticketBalance) throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); };
  await h3.svc.reconcilePending(ACCOUNT);
  let y = readState(h3.userData).requests[q.requestId];
  assert.notEqual(y.gone, true);
  assert.notEqual(y.purged, true);
  s3.onCall = null;
  await h3.svc.reconcilePending(ACCOUNT);
  y = readState(h3.userData).requests[q.requestId];
  assert.equal(y.ticketReturned, true, '다음 대조에서 영수증으로 되살린다');
});

test('GB8: 피드백 전 이용권 의뢰를 지워 반환(refunded · 영수증)을 받으면 결제 칸을 refunded로 적는다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal((await svc.deleteServerData(ACCOUNT, r.requestId)).refunded, true);
  const x = readState(userData).requests[r.requestId];
  assert.equal(x.payment, 'refunded');
  assert.equal(x.ticketReturned, true);
  assert.equal(x.ticketReceipt, 'rcpt_1');
});

test('GB9 · CB4: 업로드의 UPLOAD_IN_PROGRESS는 일시 오류다. 걸음을 FAILED로 굳히지 않고 이어 올리기로 잇는다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  srv.failNext['mentor-upload'] = 'UPLOAD_IN_PROGRESS';
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal(r.code, 'UPLOAD_IN_PROGRESS');
  assert.equal(readState(userData).requests[r.requestId].step, STEP.UPLOADING);
  assert.equal((await svc.resumeRequest(ACCOUNT, r.requestId)).ok, true);
});

test('GB10 · r3 GC7 · 5차 GA22: 별점을 보내는 사이 손님이 별점을 바꾸면 새 전송은 앞 전송이 끝날 때까지 기다리고(동시에 하나), 끝난 뒤 최신 별점으로 맞춘다', async () => {
  const {srv, h, id} = await withFeedback();
  const g = gate(), entered = gate();
  let n = 0, inFlight = 0, maxInFlight = 0;
  srv.onCall = async fn => { if (fn !== 'mentor-rate') return; n++; inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); try { if (n === 1) { entered.open(); await g.p; } } finally { inFlight--; } };
  const first = h.svc.rateFeedback(ACCOUNT, id, 4);
  await entered.p;
  const second = h.svc.rateFeedback(ACCOUNT, id, 5);
  // 5점이 장부에 적힌 뒤에도(옛 코드는 여기서 곧바로 둘째 전송을 냈다) 앞 전송이 끝나기 전에는 내지 않는다
  while (readState(h.userData).requests[id].stars !== 5) await new Promise(r => setImmediate(r));
  for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r));
  assert.equal(n, 1, '앞 전송이 끝나기 전에는 새 별점을 네트워크에 보내지 않는다');
  g.open();
  assert.equal((await first).sent, true); assert.equal((await second).sent, true);
  assert.equal(maxInFlight, 1, '같은 의뢰의 별점 전송은 겹치지 않는다');
  let x = readState(h.userData).requests[id];
  assert.equal(x.stars, 5); assert.equal(x.rateSent, true);
  assert.equal(srv.rows.get(id).stars, 5);
  assert.equal(srv.calls.filter(([fn]) => fn === 'mentor-rate').at(-1)[1].rating, 5, '마지막에 닿은 점수는 최신 별점');
  srv.onCall = null;
  await h.svc.reconcilePending(ACCOUNT);
  x = readState(h.userData).requests[id];
  assert.equal(x.rateSent, true);
  assert.equal(srv.rows.get(id).stars, 5);
});

test('GB12: 이의 전송이 끊기면 글을 PC에 남기고(disputePending), 다음 대조에서 다시 보내 이미 접수된 이의(멱등)면 disputedAt을 되살린다', async () => {
  let clock = Date.UTC(2026, 11, 5, 9);
  const {srv, h, id} = await withFeedback({now: () => clock, opts: {submittedAt: Date.UTC(2026, 11, 5, 9)}});
  // 서버는 받았는데 응답만 잃는다
  srv.onCall = async (fn, body) => { if (fn === 'mentor-dispute') { srv.rows.get(body.requestId).disputed = body.reason; throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); } };
  const res = await h.svc.disputeRequest(ACCOUNT, id, '보완점이 계획서와 맞지 않습니다');
  assert.deepEqual(res, {ok: false, code: 'NETWORK', pending: true});
  let x = readState(h.userData).requests[id];
  assert.deepEqual(x.disputePending, {reason: '보완점이 계획서와 맞지 않습니다', at: clock});
  assert.equal((await h.svc.snapshot(ACCOUNT)).requests[0].disputePending, true);
  srv.onCall = null;
  const at = clock;
  clock += 60000;
  srv.calls.length = 0;
  await h.svc.reconcilePending(ACCOUNT);
  assert.deepEqual(srv.calls.filter(([fn]) => fn === 'mentor-dispute').map(([, b]) => b.reason), ['보완점이 계획서와 맞지 않습니다'], '같은 글로 다시 보낸다');
  x = readState(h.userData).requests[id];
  assert.equal(x.disputedAt, at, '처음 낸 시각으로 되살린다');
  assert.equal(x.disputePending, null);
  srv.calls.length = 0;
  await h.svc.reconcilePending(ACCOUNT);
  assert.ok(!srv.calls.some(([fn]) => fn === 'mentor-dispute'), '한 번 접수되면 다시 보내지 않는다');
});

test('GB13: mentor-confirm이 접수 상태(open · assigned · submitted)를 분명히 답하지 않으면 DONE으로 굳히지 않고 대조로 확정한다', async () => {
  const srv = fakeServer();
  const orig = srv.call;
  srv.call = async (fn, body) => { const out = await orig(fn, body); return fn === 'mentor-confirm' ? {ok: true} : out; };
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal(r.ok, false);
  let x = readState(userData).requests[r.requestId];
  assert.equal(x.step, STEP.CONFIRMING);
  assert.notEqual(x.serverState, 'open');
  await svc.reconcilePending(ACCOUNT);
  x = readState(userData).requests[r.requestId];
  assert.equal(x.step, STEP.DONE);
  assert.equal(x.serverState, 'open', '서버 답(open)으로 확정한다');
});

test('CB2: HTTP 403은 본문 code가 NOT_OWNER일 때만 NOT_OWNER, 그 밖의 403은 FORBIDDEN이며 대조는 FORBIDDEN에 gone을 찍지 않는다', async () => {
  const {createMentorServer} = require('../src/solio-mentor.cjs');
  const with403 = body => createMentorServer({baseUrl: 'https://example.test', getAccessToken: async () => 't', fetcher: async () => ({ok: false, status: 403, text: async () => body})});
  await assert.rejects(with403('{"code":"NOT_OWNER"}')('mentor-status', {}), {code: 'NOT_OWNER'});
  await assert.rejects(with403('{"error":{"code":"NOT_OWNER"}}')('mentor-status', {}), {code: 'FORBIDDEN'});
  await assert.rejects(with403('')('mentor-status', {}), {code: 'FORBIDDEN'});
  await assert.rejects(with403('<html>forbidden</html>')('mentor-status', {}), {code: 'FORBIDDEN'});
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  srv.failNext['mentor-confirm'] = 'FORBIDDEN';
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  assert.equal(readState(userData).requests[r.requestId].step, STEP.CONFIRMING, 'FORBIDDEN은 걸음을 굳히지 않는다');
  srv.failNext['mentor-status'] = 'FORBIDDEN';
  await svc.reconcilePending(ACCOUNT);
  assert.notEqual(readState(userData).requests[r.requestId].gone, true);
});

// ── r2 렌더러 (GA·CA) ──
test('r2 GA1 · CA2: 가림 풀기는 차례 번호가 아니라 항목 고유 키에 묶여, 추가 가림으로 목록이 바뀌어도 다른 연락처로 옮겨 붙지 않는다', () => {
  const text = '연락처 010-1111-1111, 010-2222-2222, 010-3333-3333';
  const first = A.anonymize({text});
  const b = first.detections.find(d => d.original === '010-2222-2222');
  assert.match(b.id, /^phone:[0-9a-f]{16}$/);
  const open = A.anonymize({text, unmask: [b.id]});
  assert.ok(open.packet.includes('010-2222-2222'));
  // 첫 번호를 통째로 덮는 추가 가림을 넣어 연락처 차례가 한 칸씩 당겨져도
  const shifted = A.anonymize({text, unmask: [b.id], extraMasks: ['연락처 010-1111-1111']});
  assert.ok(shifted.packet.includes('010-2222-2222'), '푼 번호는 그대로 풀려 있다');
  assert.ok(!shifted.packet.includes('010-3333-3333'), '세 번째 번호로 옮겨 붙지 않는다\n' + shifted.packet);
  assert.equal(shifted.detections.find(d => d.original === '010-2222-2222').id, b.id, '같은 값이면 같은 id');
  assert.ok(!A.anonymize({text, unmask: ['phone-2']}).packet.includes('010-2222-2222'), '옛 차례 번호 id로는 아무것도 풀리지 않는다');
  // 본체 인자 거르기(unmask 한 칸 40자)를 넘지 않는다
  const all = A.anonymize({text: PLAN}).detections.map(d => d.id);
  assert.ok(all.every(id => id.length <= 40), all.join(','));
  assert.deepEqual(mentorArgs('submit', {unmask: all}).unmask, all);
});

test('r2 GA1 · CA2: 본체로 보낸 안정 키 unmask가 본체의 재계산 해시와 맞아 접수된다', async () => {
  const h = host({server: fakeServer()});
  const prep = await h.svc.prepareDraft(ACCOUNT);
  const company = A.buildRequest({planText: prep.planText, titleBase: prep.titleBase, perspectives: ['사업성'], question: 'q'}).detections.find(d => d.kind === 'company');
  const res = await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc, {unmask: [company.id], extraMasks: ['그래놀라']}));
  assert.equal(res.ok, true, JSON.stringify(res));
});

test('r2 GA2 · CA5: 메일 항목 키는 점 · 하이픈을 지우지 않아 다른 주소가 한 항목으로 합쳐지지 않는다', () => {
  const r = A.anonymize({text: 'a-b@example.com, ab@example.com, kim.minsu@example.com, kimminsu@example.com, Kim.Minsu@Example.com'});
  const mails = r.detections.filter(d => d.kind === 'email');
  assert.equal(mails.length, 5, mails.map(d => d.original).join(','));
  // r3 GF1: 로컬 파트의 대소문자는 지킨다(서로 다른 사람일 수 있다). 도메인만 소문자로 맞춘다
  assert.equal(mails.find(d => d.original === 'kim.minsu@example.com').count, 1);
  assert.equal(mails.find(d => d.original === 'Kim.Minsu@Example.com').count, 1);
  assert.equal(A.anonymize({text: 'kim@example.com, kim@EXAMPLE.COM'}).detections.filter(d => d.kind === 'email').length, 1, '도메인 대소문자만 다르면 같은 항목');
  const ab = mails.find(d => d.original === 'ab@example.com');
  const open = A.anonymize({text: 'a-b@example.com, ab@example.com', unmask: [ab.id]});
  assert.ok(open.packet.includes('ab@example.com') && !open.packet.includes('a-b@example.com'), open.packet);
});

test('r2 GA3: 추가 가림끼리 겹치면 뒤 구간을 버리지 않고 합집합 하나로 가린다', () => {
  const r = A.anonymize({text: '우리는 비밀 프로젝트 알파를 한다', extraMasks: ['비밀 프로젝트', '프로젝트 알파']});
  assert.equal(r.packet, '우리는 [가림 1]를 한다');
  const r2 = A.anonymize({text: '가나다라마바사', extraMasks: ['다라마', '가나다', '마바']});
  assert.equal(r2.packet, '[가림 1]사');
});

test('r2 GA4 · CA4: 추가 가림마다 matched · overlapped를 돌려주고, 방은 까닭에 맞는 안내를 단다', async () => {
  const r = A.anonymize({text: '연락처 010-1234-5678 끝. 비밀 계획', extraMasks: ['5678 끝', '없는말', '비밀', 'zz']});
  assert.deepEqual(r.extraMasks, [{phrase: '5678 끝', matched: true, overlapped: true}, {phrase: '없는말', matched: false, overlapped: false},
    {phrase: '비밀', matched: true, overlapped: false}, {phrase: 'zz', matched: false, overlapped: false}]);
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const w = roomWith();
  const room = createSolioMentorRoom({api: w.api});
  await room.open();
  await room.act('next'); room.input('question', '괜찮나요?'); await room.act('next');
  for (const m of ['없는말', '1234, 메일', '그래놀라', '래놀']) { room.input('mask', m); await room.act('mask-add'); }
  const items = room.scene().items, by = x => items.find(i => i.original === x);
  assert.equal(by('없는말').warn, '본문에서 찾지 못했습니다(띄어쓰기·대소문자 확인)');
  assert.equal(by('없는말').masked, false);
  assert.equal(by('1234, 메일').warn, '자동 검출과 함께 가렸습니다');
  assert.equal(by('래놀').warn, '다른 더 가릴 말과 함께 가렸습니다');
  assert.ok(items.every(i => i.warn !== '자동으로 찾은 항목과 겹쳐 그 항목과 함께 가렸습니다.'));
});

test('r2 GA5 · CA1: 대표자 이름 뒤에 바로 경계가 오면 끝 글자를 조사로 떼지 않고, 따옴표 · 영문 이름도 잡는다', () => {
  const r = A.anonymize({text: '대표자: 박지은\n박지은은 10년 차입니다. 대표 박지은.'});
  assert.equal(r.packet, '대표자: [대표 1]\n[대표 1]은 10년 차입니다. 대표 [대표 1].');
  assert.equal(r.detections[0].original, '박지은');
  assert.match(A.anonymize({text: '대표이사 홍길동이 이끕니다.'}).packet, /대표이사 \[대표 1\]이 이끕니다/, '실제 조사는 뗀다');
  for (const q of ['대표자: "홍길동"', '대표자: “홍길동”', "대표자: '홍길동'", '대표자: 「홍길동」']) {
    const x = A.anonymize({text: q + ' 입니다. 홍길동 드림'});
    assert.ok(!x.packet.includes('홍길동'), x.packet);
  }
  const en = A.anonymize({text: '대표자: Jane Doe\n대표이사: Kim Min-su\nJANE DOE와 kim min-su가 함께합니다.'});
  for (const leak of ['Jane', 'JANE', 'Kim', 'kim']) assert.ok(!en.packet.includes(leak), leak + '\n' + en.packet);
  assert.match(A.anonymize({text: '대표 메뉴는 그래놀라입니다. 대표 이사가 정합니다.'}).packet, /대표 메뉴는 그래놀라입니다\. 대표 이사가 정합니다\./, '보통 낱말은 그대로');
  assert.equal(A.anonymize({text: '대표자: 남궁민수 드림'}).detections[0].original, '남궁민수', '네 글자 이름');
});

test('r2 GA6: 은행 이름 없이 계좌 칸 이름만 있는 계좌번호도 번호를 가린다', () => {
  const r = A.anonymize({text: '계좌번호: 123-456-789012\n계좌: 987654321098\n입금계좌 110-222-333444'});
  for (const leak of ['123-456-789012', '987654321098', '110-222-333444']) assert.ok(!r.packet.includes(leak), leak + '\n' + r.packet);
  assert.match(r.packet, /^계좌번호: \[계좌 1\]\n계좌: \[계좌 2\]/);
  assert.ok(r.detections.every(d => d.kind === 'account'));
});

test('r2 GA7 · CA3: 영문 회사명은 낱말 사이 빈칸을 지켜 꼬리 없는 이름도 찾고, 대소문자 무시 · 단어 경계로 다시 찾는다', () => {
  const r = A.anonymize({text: 'Blue Ocean Labs Inc. 는 이제 Blue Ocean Labs 로 불립니다.\nHanbit Corp. 과 HANBIT, hanbit 모두. Hanbitx는 다른 말.'});
  assert.ok(!r.packet.includes('Blue Ocean'), r.packet);
  assert.ok(!/hanbit[^x]|HANBIT/i.test(r.packet.replace(/Hanbitx/g, '')), r.packet);
  assert.ok(r.packet.includes('Hanbitx'), '단어 경계 밖은 그대로');
  assert.equal(r.detections.find(d => d.original === 'Blue Ocean Labs Inc.').count, 2);
});

test('r2 GA8: 익명화 전에 60,000자로 자르지 않고 원문 전체를 가린 뒤 문단 경계에서 자른다', () => {
  const filler = '그래놀라 시장은 해마다 커지고 있습니다.';
  const lines = ['비밀상점은 우리 회사입니다.'];
  while (lines.join('\n').length < 59990) lines.push(filler);
  lines.push('연락처 010-9999-8888 로 주세요');
  while (lines.join('\n').length < 66000) lines.push(filler);
  lines.push('회사명: 비밀상점');
  const view = {read: {status: 'ok', paragraphs: lines.map(text => ({text}))}};
  const planText = A.planTextOf(view);
  assert.ok(planText.length > A.LIMITS.packetChars, '원문은 자르지 않는다');
  const r = A.buildRequest({planText, titleBase: 't', perspectives: ['사업성'], question: 'q'});
  assert.ok(r.packet.length <= A.LIMITS.packetChars);
  assert.equal(r.truncated, true);
  assert.ok(!r.packet.includes('비밀상점'), '뒤쪽 칸 이름으로 찾은 회사명도 앞에서 가린다');
  assert.ok(!r.packet.includes('9999') && !r.packet.includes('8888'), '자른 자리에서 번호가 반쯤 남지 않는다');
  const full = A.anonymize({text: planText, title: 't (사업성)', question: 'q'}).packet;
  assert.ok(full.startsWith(r.packet) && full[r.packet.length] === '\n', '문단 경계에서 자른다');
  assert.equal(A.planTextOf({read: {paragraphs: [{text: 'x'.repeat(250000)}]}}).length, A.LIMITS.planChars, '안전 상한');
});

test('r2 GA9 · GA10 · CD5: 보내지 않는 것 문구와 사전 점검 안내(저장 결과 읽기 · 새 실행)', async () => {
  assert.equal(A.CONSENT_TEXT.notSent, '보내지 않는 것: 계획서 원본 파일, 별도로 놓은 회사 자료(매출 장부 등), 가림을 풀지 않은 회사 이름 · 대표 이름 · 연락처입니다. 본문에 직접 붙여 넣은 민감한 수치는 3단계 「더 가릴 말」에서 가려 주세요.');
  assert.equal(A.PRECHECK_READ_NOTICE, '이 PC에 이미 저장된 AI 심사 결과를 외부 전송 없이 다시 봅니다.');
  assert.equal(A.PRECHECK_AI_NOTICE, '새 멘토 사전 점검은 계획서 본문만 SYNK 서버를 거쳐 Anthropic(Claude)으로 보내고, 함께 놓은 회사 자료는 보내지 않습니다(SYNK 서버는 저장하지 않습니다). 기존 사업계획서 방에서 회사 자료를 붙여 심사할 때는 별도로 목록 전체를 확인하고 동의받습니다.');
  assert.equal(A.mentorPrecheck(VIEW).readNotice, A.PRECHECK_READ_NOTICE);
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const room = createSolioMentorRoom({api: roomWith().api});
  await room.open();
  assert.ok(room.scene().sub.startsWith(A.PRECHECK_READ_NOTICE));
  assert.equal(room.scene().notice, A.PRECHECK_AI_NOTICE);
  await room.act('next'); room.input('question', 'q'); await room.act('next'); await room.act('next');
  assert.ok(room.scene().consent.lines.includes(A.CONSENT_TEXT.notSent));
});

test('r2 GA11: onChanged가 open의 load와 겹쳐도 최신 스냅샷에 끝나지 않은 의뢰가 있으면 대조를 꼭 한 번 부른다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const mk = rows => {
    const calls = [];
    let cb = null, n = 0;
    const api = {onChanged: f => { cb = f; return () => {}; }, snapshot: async () => { n++; if (n === 1) cb?.(); return {ok: true, configured: true, requests: rows}; },
      act: async (a) => { calls.push(a); return a === 'prepare' ? {ok: true, precheck: A.mentorPrecheck(VIEW), planText: A.planTextOf(VIEW), titleBase: 't'} : {ok: true}; }};
    return {api, calls};
  };
  const live = mk([reqRow({state: 'open', payment: 'captured', feedback: null})]);
  await createSolioMentorRoom({api: live.api}).open();
  assert.equal(live.calls.filter(a => a === 'reconcile').length, 1);
  const done = mk([reqRow({state: 'refunded', payment: 'refunded', feedback: null})]);
  await createSolioMentorRoom({api: done.api}).open();
  assert.equal(done.calls.filter(a => a === 'reconcile').length, 0, '모두 끝난 의뢰면 대조하지 않는다');
});

test('r2 GA12: 보내는 중에는 다시 배정 · 동의 고름을 받지 않고, 최종 화면 고름을 잠근다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const g = gate();
  const sent = [];
  const api = {snapshot: async () => ({ok: true, configured: true, requests: []}), onChanged: () => () => {},
    act: async (a, args) => { if (a === 'prepare') return {ok: true, precheck: A.mentorPrecheck(VIEW), planText: A.planTextOf(VIEW), titleBase: 't'};
      if (a === 'submit') { sent.push(args); await g.p; return {ok: false, code: 'NETWORK'}; } return {ok: true}; }};
  const room = createSolioMentorRoom({api});
  await room.open();
  await room.act('next'); room.input('question', 'q'); await room.act('next'); await room.act('next');
  room.input('agree', true);
  const hash = room.ui.agreedHash;
  const sending = room.act('send');
  await tick();
  assert.equal(room.ui.acting, 'send');
  room.input('reassign', 'no'); room.input('agree', false);
  assert.equal(room.draft.allowReassign, true, '보내는 중 다시 배정 고름은 무시');
  assert.equal(room.ui.agreedHash, hash, '보내는 중 동의 해제는 무시');
  const c = room.scene().consent;
  assert.ok(c.reassign.every(o => o.disabled === true) && c.check.disabled === true);
  g.open(); await sending;
  assert.equal(sent[0].allowReassign, true);
  assert.ok(room.scene().consent.reassign.every(o => o.disabled === false));
});

test('r2 GA13: 이의 사유는 의뢰마다 따로 두어 A에 쓰던 사유가 B에 채워지지 않는다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const B = '55555555-5555-4555-8555-555555555555';
  const w = roomWith({requests: [reqRow({disputeOpen: true}), reqRow({requestId: B, title: '의뢰 B', disputeOpen: true})]});
  const room = createSolioMentorRoom({api: w.api});
  await room.open(); await room.act('goto', '5');
  await room.act('select', RID); room.input('dispute', 'A 사유');
  await room.act('select', B);
  assert.equal(room.scene().detail.dispute.value, '', 'B 칸은 비어 있다');
  room.input('dispute', 'B 사유');
  await room.act('dispute', B);
  assert.deepEqual(w.calls.at(-1), ['dispute', {requestId: B, reason: 'B 사유'}]);
  await room.act('select', RID);
  assert.equal(room.scene().detail.dispute.value, 'A 사유', 'A에 쓰던 사유는 A에 남는다');
  await room.act('restart'); await room.act('goto', '5'); await room.act('select', B);
  assert.equal(room.scene().detail.dispute.value, '', '보낸 B 사유는 비운다');
});

test('r2 GA14 · CD3: 원문 칸은 제목 줄에서 먼저 찾고 다음 제목 줄 직전까지만, 없을 때만 본문 줄로 대신한다', () => {
  const plan = ['# 회사 소개', '우리는 시장성 높은 그래놀라를 만듭니다.', '2. 시장성', '고객은 30대입니다.', '경쟁사는 셋입니다.', '3. 재무 계획', '매출 5억.'].join('\n');
  assert.equal(A.originalSection(plan, '시장성'), '2. 시장성\n고객은 30대입니다.\n경쟁사는 셋입니다.', '본문에 먼저 나온 낱말보다 제목 줄');
  assert.equal(A.originalSection('[재무 계획]\n월 매출 1억.\n[팀 구성]\n세 명.', '재무 계획'), '[재무 계획]\n월 매출 1억.');
  assert.equal(A.originalSection('시장 분석\n고객은 많습니다.\n\n팀 구성\n세 명입니다.', '시장 분석'), '시장 분석\n고객은 많습니다.', '30자 이하 단독 소제목');
  assert.equal(A.originalSection('# 소개\n우리 회사의 성장 전략은 단순합니다.\n둘째 줄입니다.\n# 다음\n남', '성장 전략'), '우리 회사의 성장 전략은 단순합니다.\n둘째 줄입니다.', '본문 폴백도 다음 제목 앞에서 멈춘다');
  assert.equal(A.originalSection(PLAN, '회사 소개').split('\n').at(-1), '본사: 서울특별시 강남구 테헤란로 123', '「본사: …」 칸 줄은 소제목이 아니다');
  assert.doesNotMatch(A.originalSection(PLAN, '시장성'), /재무 계획/);
});

test('r2 GA15: 2단계 「나갈 제목」은 실제로 보낼 가린 제목이고 제목을 칠 때 바로 바뀐다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const room = createSolioMentorRoom({api: roomWith().api});
  await room.open(); await room.act('next');
  room.input('title', '솔리오랩 지원사업');
  assert.equal(room.scene().preview, '[회사 1] 지원사업 (사업성)');
  assert.equal(room.titlePreview(), room.request().title);
  const {mountSolioMentor} = await import('../renderer/solio-mentor-view.mjs');
  const doc = miniDoc(), host0 = doc.createElement('div');
  const view = mountSolioMentor(host0, {api: roomWith().api, doc});
  await view.room.open(); await view.room.act('next');
  const input = host0.querySelector('[data-field="title"]');
  input.value = '솔리오랩 공모전';
  host0.listeners.input({target: input});
  assert.equal(host0.querySelector('[data-preview="title"]').textContent, '[회사 1] 공모전 (사업성)');
  view.dispose();
});

test('r2 GA16 · GA19: 한글 조합 중 Enter는 가리기를 누르지 않고, 같은 장면을 다시 그리면 장면 제목의 초점을 되돌린다', async () => {
  const {mountSolioMentor} = await import('../renderer/solio-mentor-view.mjs');
  const doc = miniDoc(), host0 = doc.createElement('div');
  const view = mountSolioMentor(host0, {api: roomWith().api, doc});
  await view.room.open();
  host0.querySelector('.smt-h').focus();
  await view.room.refresh();
  assert.equal(doc.activeElement, host0.querySelector('.smt-h'), '다시 그린 제목에 초점');
  await view.room.act('next'); view.room.input('question', 'q'); await view.room.act('next');
  view.room.input('mask', '비밀');
  const key = e => host0.listeners.keydown({key: 'Enter', target: {dataset: {field: 'mask'}}, preventDefault() {}, ...e});
  key({isComposing: true}); key({keyCode: 229});
  await tick();
  assert.deepEqual(view.room.draft.extraMasks, [], '조합 중 Enter는 무시');
  key({}); await tick();
  assert.deepEqual(view.room.draft.extraMasks, ['비밀']);
  view.dispose();
});

test('r2 GA17: 기본 수정 제안은 원문을 먼저 줄여 「→ 보완: …」이 늘 한도 안에 온전히 들어간다', () => {
  const s = A.draftRewrite({original: '가'.repeat(5000), section: '시장성', direction: '경쟁사 비교표를 넣으세요'});
  assert.ok(s.length <= A.APPLY_TEXT_MAX, String(s.length));
  assert.ok(s.endsWith('\n→ 보완: 경쟁사 비교표를 넣으세요'));
  assert.match(s, /…\n→ 보완/);
  assert.equal(A.draftRewrite({original: '짧은 원문', direction: 'x'}), '짧은 원문\n→ 보완: x');
});

test('r2 GA18: 지우기 완료 안내는 받은 피드백이 이 PC에 있는 건에만 사본 문구를 붙인다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const B = '66666666-6666-4666-8666-666666666666';
  const api = {snapshot: async () => ({ok: true, configured: true, requests: [reqRow(), reqRow({requestId: B, state: 'open', feedback: null})]}), onChanged: () => () => {},
    act: async (a) => (a === 'prepare' ? {ok: true, precheck: null, planText: 'x', titleBase: 't'} : a === 'delete' ? {ok: true, purged: true} : {ok: true})};
  const room = createSolioMentorRoom({api});
  await room.open(); await room.act('goto', '5');
  await room.act('select', B); await room.act('delete-confirm', B);
  assert.equal(room.ui.said, '서버에서 바로 지웠습니다.');
  await room.act('select', RID); await room.act('delete-confirm', RID);
  assert.equal(room.ui.said, '서버에서 바로 지웠습니다. 받은 피드백 사본은 이 PC에 그대로 있습니다.');
});

// ── r3 익명화기 · 방 · 뷰 (GA · CA · GF1 · GB3) ──
const tokOf = (r, original) => r.detections.find(d => d.original === original)?.token;
test('r3 GA1: 추가 가림과 겹친 자동 항목은 덩어리를 누가 덮든 모두 잠겨, 풀어도 추가 가림 말이 unmasked_fields로 나가지 않는다', () => {
  const text = '연락처 010-1234-5678 내선 7\n다시 010-1234-5678';
  const r = A.anonymize({text, extraMasks: ['연락처 010-1234-5678 내선']});
  const phone = r.detections.find(d => d.kind === 'phone');
  assert.ok(phone && phone.locked, '추가 가림이 덮은 자동 항목도 잠긴다');
  const open = A.anonymize({text, extraMasks: ['연락처 010-1234-5678 내선'], unmask: [phone.id]});
  assert.deepEqual(open.unmaskedFields, []);
  assert.ok(!open.packet.includes('5678'), open.packet);
  const r2 = A.anonymize({text: '전화 010-1234-5678 내선', extraMasks: ['5678 내선']});
  const p2 = r2.detections.find(d => d.kind === 'phone');
  assert.equal(p2.locked, true);
  assert.deepEqual(A.anonymize({text: '전화 010-1234-5678 내선', extraMasks: ['5678 내선'], unmask: [p2.id]}).unmaskedFields, []);
});

test('r3 GA2 · CA1: 긴 회사명부터 다시 찾고, 뒤 표기(「한빛(주)」 「한빛 주식회사」)를 앞 표기보다 먼저 잡는다', () => {
  const r = A.anonymize({text: '(주)한빛과 (주)한빛테크는 다릅니다. 한빛테크는 크고 한빛은 작습니다.'});
  assert.ok(!/한빛|테크/.test(r.packet), r.packet);
  const c = A.anonymize({text: '한빛(주) 사업계획서를 냅니다. 한빛은 2020년에 섰습니다.'});
  assert.ok(!c.packet.includes('한빛'), c.packet);
  assert.ok(c.packet.includes('사업계획서'), '「(주) 사업계획서」를 회사로 잡지 않는다: ' + c.packet);
  const d = A.anonymize({text: '솔빛 주식회사 소개. 솔빛은 좋다. 우리는 주식회사 다온과 일합니다.'});
  assert.ok(!/솔빛|다온/.test(d.packet) && d.packet.includes('우리는'), d.packet);
  const e = A.anonymize({text: '끝(주)\n한빛상회 설명'});
  assert.ok(e.packet.includes('한빛상회'), '앞 표기는 줄을 넘지 않는다: ' + e.packet);
});

test('r3 GA5 · CA3: 칸 이름이 붙은 하이픈 없는 주민번호 · 사업자번호와 닫는 괄호만 있는 지역번호 전화도 가린다', () => {
  const r = A.anonymize({text: '주민등록번호: 9001011234567\n사업자등록번호 1234567890\n사업자번호：2234567890\n사무실 02)555-1234, 지점 031)123-4567'});
  for (const leak of ['9001011234567', '1234567890', '2234567890', '555-1234', '123-4567']) assert.ok(!r.packet.includes(leak), leak + ' / ' + r.packet);
  assert.equal(tokOf(r, '9001011234567'), '[주민번호 1]');
  assert.match(r.packet, /^주민등록번호: \[주민번호 1\]/, '칸 이름은 둔다');
  assert.equal(r.detections.filter(d => d.kind === 'phone').length, 2);
  assert.equal(A.anonymize({text: '02)555-1234, 02-555-1234'}).detections.filter(d => d.kind === 'phone').length, 1, '같은 번호는 한 항목');
});

test('r3 GA6 · GA7: 시 · 도를 뺀 칸 주소와 칸 뒤 영문 여러 낱말 상호를 통째로 가린다', () => {
  const r = A.anonymize({text: '주소: 강남구 테헤란로 123\n소재지 분당구 판교역로 235, 3층\n사업장: 수원시 영통구 광교로 10\n거래처: Blue Ocean Labs와 계약. 회사명: Green River Systems\nBlue Ocean Labs는 큰 고객입니다.'});
  for (const leak of ['테헤란로', '판교역로', '광교로', 'Blue', 'Ocean', 'Green River']) assert.ok(!r.packet.includes(leak), leak + ' / ' + r.packet);
  assert.equal(tokOf(r, 'Blue Ocean Labs'), '[고객사 A]');
  assert.equal(r.detections.find(d => d.original === 'Blue Ocean Labs').count, 2, '다시 나온 자리도 가린다');
  assert.equal(tokOf(r, 'Green River Systems'), '[회사 1]');
});

test('r3 GA8: 쉼표 · 빗금 · 가운뎃점으로 이은 여러 대표 이름을 하나씩 가리고 다시 나온 자리도 가린다', () => {
  const r = A.anonymize({text: '공동대표: 김민수, 박지훈\n대표자: 이서연 / 최하늘 · 정우성\n박지훈이 영업을 맡고 정우성은 개발을 맡습니다.'});
  for (const leak of ['김민수', '박지훈', '이서연', '최하늘', '정우성']) assert.ok(!r.packet.includes(leak), leak + ' / ' + r.packet);
  const plain = A.anonymize({text: '대표 홍길동, 그리고 직원 셋이 일합니다.'});
  assert.ok(plain.packet.includes('그리고') && !plain.packet.includes('홍길동'), plain.packet);
});

test('r3 GA9 · CA2: 서술 어미를 떼고, 2자 이름 + 조사는 문장이 이어질 때만 떼며, 칸 뒤 줄끝 3자 이름은 그대로 둔다', () => {
  const r = A.anonymize({text: '대표 홍길동입니다. 담당자 김철수입니다.\n대표 김봄이 맡습니다. 김봄은 10년 경력입니다.\n대표자: 박지은\n박지은 대표가 씁니다.'});
  for (const leak of ['홍길동', '김철수', '김봄', '박지은']) assert.ok(!r.packet.includes(leak), leak + ' / ' + r.packet);
  assert.ok(r.detections.some(d => d.original === '김봄'), '조사를 뗀 2자 이름이 키');
  assert.ok(r.detections.some(d => d.original === '박지은'), '줄끝 3자 이름은 그대로');
  assert.ok(r.detections.some(d => d.original === '홍길동') && r.detections.some(d => d.original === '김철수'));
  assert.match(r.packet, /\[대표 \d\]입니다\./, '어미는 남긴다');
});

test('r3 GA10: 명시적 제목 표식이 없는 짧은 본문 줄은 다음 절 경계가 아니다', () => {
  const plan = '# 시장성\n수도권 초기 고객 확보\n고객은 30대입니다.\n# 재무 계획\n월 1억';
  assert.equal(A.originalSection(plan, '시장성'), '# 시장성\n수도권 초기 고객 확보\n고객은 30대입니다.');
  assert.equal(A.originalSection('2. 시장성\n핵심 고객\n설명입니다.\n3) 재무\n끝', '시장성'), '2. 시장성\n핵심 고객\n설명입니다.');
});

test('r3 GA3 · CA5: send가 CONSENT_CHANGED면 동의를 풀고 prepare를 다시 불러 최신 계획서로 미리보기와 해시를 다시 짓는다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  let plan = A.planTextOf(VIEW), prepares = 0;
  const api = {snapshot: async () => ({ok: true, configured: true, requests: []}), onChanged: () => () => {},
    act: async action => { if (action === 'prepare') { prepares++; return {ok: true, precheck: A.mentorPrecheck(VIEW), planText: plan, titleBase: 't'}; } if (action === 'submit') return {ok: false, code: 'CONSENT_CHANGED'}; return {ok: true}; }};
  const room = createSolioMentorRoom({api});
  await room.open();
  await room.act('next'); room.input('question', 'q'); await room.act('next'); await room.act('next');
  room.input('agree', true);
  const before = room.request().consentHash;
  plan += '\n추가 매출 3억';
  await room.act('send');
  assert.equal(prepares, 2, 'prepare를 다시 부른다');
  assert.equal(room.ui.agreedHash, '');
  assert.equal(room.draft.planText, plan);
  assert.notEqual(room.request().consentHash, before, '새 해시');
  // r4 GA12: 동의 화면이 아니라 바뀐 익명화 미리보기(3걸음)로 돌아간다. 다음으로 넘어가 최종 화면에서 다시 동의해야 한다
  assert.equal(room.scene().kind, 'mask');
  await room.act('next');
  assert.equal(room.scene().consent.check.on, false);
});

test('r3 GA4: onChanged로 먼저 온 더 새 스냅샷이 있으면 뒤늦은 첫 load의 빈 목록 대신 그것으로 대조 여부를 정한다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const g = gate(), calls = [];
  let fire = null, n = 0;
  const api = {onChanged: cb => { fire = cb; return () => {}; },
    snapshot: async () => { n++; if (n === 1) { await g.p; return {ok: true, requests: []}; } return {ok: true, requests: [reqRow({state: 'open', payment: 'authorized', feedback: null})]}; },
    act: async action => { calls.push(action); if (action === 'prepare') return {ok: true, precheck: null, planText: 'p', titleBase: 't'}; return {ok: true}; }};
  const room = createSolioMentorRoom({api});
  const opening = room.open();
  await tick();
  fire(); await tick(); await tick();
  g.open();
  await opening;
  assert.ok(calls.includes('reconcile'), '끝나지 않은 의뢰가 있으니 대조한다');
});

test('r3 GA11 · CA4: 새 의뢰는 의뢰서 오류도 지우고, 피드백을 아직 받지 않은 submitted 건 지우기는 환불되지 않는다고 알린다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const w = roomWith({requests: [reqRow({feedback: null})]});
  const room = createSolioMentorRoom({api: w.api});
  await room.open(); await room.act('next'); await room.act('next');
  assert.ok(room.scene().error, '오류가 보인다');
  await room.act('goto', '5');
  await room.act('delete', RID);
  assert.match(room.scene().detail.deleteConfirm.say, /멘토가 이미 피드백을 제출했습니다\. 지금 지우면 받지 않은 피드백까지 서버에서 바로 지워지며 환불되지 않습니다\./);
  assert.doesNotMatch(room.scene().detail.deleteConfirm.say, /돌려드립니다/);
  await room.act('delete-cancel');
  await room.act('restart');
  assert.equal(room.ui.formCode, '');
  await tick();
  await room.act('next');
  assert.equal(room.scene().error, '', '새 의뢰서에 옛 오류가 남지 않는다');
});

test('r3 GB3: 지우기 확인 상자는 안내 글을 aria-describedby로 묶고, 열릴 때 초점을 받는다', async () => {
  const {mountSolioMentor} = await import('../renderer/solio-mentor-view.mjs');
  const doc = miniDoc(), host0 = doc.createElement('div');
  const view = mountSolioMentor(host0, {api: roomWith({requests: [reqRow()]}).api, doc});
  await view.room.open(); await view.room.act('goto', '5');
  host0.querySelector('[data-act="delete"]').focus();
  await view.room.act('delete', RID);
  const box = host0.querySelector('.smt-confirm');
  assert.equal(box.getAttribute('role'), 'alertdialog');
  assert.equal(box.getAttribute('aria-describedby'), 'smt-confirm-say');
  assert.match(host0.querySelector('[id="smt-confirm-say"]').textContent, /이의 제기를 할 수 없습니다/);
  assert.equal(doc.activeElement, box, '초점이 확인 상자로 간다');
  view.dispose();
});

/* 뷰 시험용 작은 DOM(초점 · 속성 고르기 · 글만) */
function miniDoc() {
  const doc = {activeElement: null};
  const match = (e, sel) => {
    if (sel.startsWith('.')) return String(e.className || '').split(' ').includes(sel.slice(1));
    const m = sel.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    return m ? (m[2] === undefined ? m[1] in e.attrs : e.attrs[m[1]] === m[2]) : false;
  };
  doc.createTextNode = t => ({nodeType: 3, t});
  doc.createElement = tag => {
    const el = {tagName: tag.toUpperCase(), nodeType: 1, children: [], attrs: {}, dataset: {}, parent: null, className: '', listeners: {}, _text: '',
      classList: {s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }},
      setAttribute(k, v) { this.attrs[k] = v; if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v; if (k === 'type') this.type = v; if (k === 'disabled') this.disabled = true; },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      append(...k) { for (const c of k) { if (c && typeof c === 'object') c.parent = this; this.children.push(c); } },
      replaceChildren(...k) { this.children = []; this.append(...k); },
      addEventListener(t, f) { this.listeners[t] = f; }, removeEventListener(t) { delete this.listeners[t]; },
      focus() { doc.activeElement = this; },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      querySelectorAll(sel) { const out = []; const walk = e => { for (const c of e.children) if (c && c.nodeType === 1) { if (match(c, sel)) out.push(c); walk(c); } }; walk(this); return out; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      get textContent() { return this.children.length ? this.children.map(c => (c.nodeType === 3 ? c.t : c.textContent)).join('') : this._text; },
      set textContent(v) { this.children = []; this._text = String(v); }};
    return el;
  };
  return doc;
}

// ───────────── r3 본체(desktop/src/solio-mentor.cjs) 회귀: GC1 ~ GC10 · CC1 ~ CC5 ─────────────
/* 장부의 한 건을 직접 고친다(옛 장부 · 경합 중간 상태 흉내) */
async function editLedger(svc, id, fields) {
  const st = await svc.store.read(ACCOUNT.synk_user_id);
  Object.assign(st.requests[id], fields);
  await svc.store.write(ACCOUNT.synk_user_id, st);
}

test('r3 GC1: 「지금 지우기」로 서버 행을 지우면 보내지 못한 이의(disputePending)를 거두고, 대조는 서버 행이 없는 건에 이의를 다시 보내지 않는다', async () => {
  let clock = Date.UTC(2026, 11, 5, 9);
  const {srv, h, id} = await withFeedback({now: () => clock, opts: {submittedAt: clock}});
  srv.failNext['mentor-dispute'] = 'NETWORK';
  assert.equal((await h.svc.disputeRequest(ACCOUNT, id, '맞지 않습니다')).pending, true);
  assert.ok(readState(h.userData).requests[id].disputePending);
  assert.equal((await h.svc.deleteServerData(ACCOUNT, id)).purged, true);
  assert.equal(readState(h.userData).requests[id].disputePending, null, '지운 뒤에는 이의를 보낼 곳이 없다');
  // 지우기 응답을 잃어 deleting 표식만 남은 건: 대조가 이의를 다시 보내지 않고, NOT_OWNER로 gone을 찍을 때 이의도 거둔다
  const b = await withFeedback({now: () => clock, opts: {submittedAt: clock}});
  b.srv.failNext['mentor-dispute'] = 'NETWORK';
  await b.h.svc.disputeRequest(ACCOUNT, b.id, '맞지 않습니다');
  await editLedger(b.h.svc, b.id, {deleting: true, deleteRequestedAt: clock});
  b.srv.rows.delete(b.id);
  b.srv.calls.length = 0;
  await b.h.svc.reconcilePending(ACCOUNT);
  assert.ok(!b.srv.calls.some(([fn]) => fn === 'mentor-dispute'), '서버 행이 없는 건에 이의를 보내지 않는다');
  const x = readState(b.h.userData).requests[b.id];
  assert.equal(x.gone, true);
  assert.equal(x.disputePending, null);
});

test('r3 GC2: 같은 회원이 다시 로그인해 세대가 바뀌면 진행 중이던 동작은 서버 답을 장부에 적지 않는다(지우기 · 별점 · 대조)', async () => {
  const {srv, h, id} = await withFeedback();
  srv.onCall = async fn => { if (fn === 'delete-mentor-data') h.setLive({...ACCOUNT, sessionGeneration: 2}); };
  const del = await h.svc.deleteServerData(ACCOUNT, id);
  assert.equal(del.ok, false);
  assert.equal(del.code, 'AUTH_CHANGED');
  assert.notEqual(readState(h.userData).requests[id].purged, true, '앞 세대의 지우기 답을 새 세대 장부에 적지 않는다');
  // 세대가 바뀐 뒤 앞 세대 계정으로 부르면 서버를 부르지도 않는다
  srv.onCall = null; srv.calls.length = 0;
  assert.equal((await h.svc.rateFeedback(ACCOUNT, id, 3)).code, 'AUTH_CHANGED');
  assert.equal((await h.svc.reconcilePending(ACCOUNT)).code, 'AUTH_CHANGED');
  assert.equal((await h.svc.act(ACCOUNT, 'decide', {requestId: id, itemKey: 'i0', decision: 'later'})).code, 'AUTH_CHANGED');
  assert.equal(srv.calls.length, 0);
  // 별점 전송 중에 세대가 바뀌면 rateSent를 찍지 않는다
  h.setLive(ACCOUNT);
  srv.onCall = async fn => { if (fn === 'mentor-rate') h.setLive({...ACCOUNT, sessionGeneration: 3}); };
  assert.equal((await h.svc.rateFeedback(ACCOUNT, id, 4)).sent, false);
  assert.equal(readState(h.userData).requests[id].rateSent, false);
});

test('r3 GC3 · CC2 · CC3 · GC4: 진행 중 지우기 표식은 살아 있는 상태 답이 지우지 않고, 명시적 거절만 표식을 걷고, 파기 확정은 deleting을 내리며, 재시도는 처음 요청 시각을 지킨다', async () => {
  let clock = Date.UTC(2026, 11, 5, 9);
  const srv = fakeServer();
  const {svc, userData} = host({server: srv, now: () => clock});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  const id = r.requestId;
  // GC3: 지우기가 도는 중(deleting)에 대조가 open을 받아도 deleteRequestedAt을 지우지 않는다
  await editLedger(svc, id, {deleting: true, deleteRequestedAt: clock});
  await svc.reconcilePending(ACCOUNT);
  let x = readState(userData).requests[id];
  assert.equal(x.deleteRequestedAt, clock);
  // r4 GA5: 이 프로세스에서 도는 지우기가 없는 남은 deleting 표식은 푼다(실제로 도는 지우기는 r4 GA5 · CA7 시험이 본다)
  assert.equal(x.deleting, false);
  // GC3: 묻는 사이 지우기가 시작돼(rev가 오름) 표식이 생겨도 늦은 open 답이 지우지 않는다
  await editLedger(svc, id, {deleting: false, deleteRequestedAt: null});
  const g = gate(), entered = gate();
  srv.onCall = async (fn, body) => { if (fn === 'mentor-status' && !body.ack) { entered.open(); await g.p; } };
  const rec = svc.reconcilePending(ACCOUNT);
  await entered.p;
  srv.onCall = null;
  const st = await svc.store.read(ACCOUNT.synk_user_id);
  Object.assign(st.requests[id], {deleteRequestedAt: clock + 1, rev: (st.requests[id].rev || 0) + 1});
  await svc.store.write(ACCOUNT.synk_user_id, st);
  g.open(); await rec;
  assert.equal(readState(userData).requests[id].deleteRequestedAt, clock + 1);
  // CC2: 명시적 거절(NOT_ELIGIBLE · VALUE · NOT_OWNER)이면 이번 요청 표식을 걷는다
  await editLedger(svc, id, {deleting: false, deleteRequestedAt: null});
  for (const code of ['NOT_ELIGIBLE', 'VALUE', 'NOT_OWNER']) {
    srv.failNext['delete-mentor-data'] = code;
    assert.equal((await svc.deleteServerData(ACCOUNT, id)).code, code);
    x = readState(userData).requests[id];
    assert.deepEqual([x.deleting, x.deleteRequestedAt], [false, null], code);
  }
  // 끊김(NETWORK)은 결과를 모르니 요청 시각을 남긴다. GC4: 다시 눌러도 처음 요청 시각을 덮지 않는다
  srv.failNext['delete-mentor-data'] = 'NETWORK';
  await svc.deleteServerData(ACCOUNT, id);
  const first = readState(userData).requests[id].deleteRequestedAt;
  assert.equal(first, clock);
  clock += 5000;
  srv.failNext['delete-mentor-data'] = 'NETWORK';
  await svc.deleteServerData(ACCOUNT, id);
  assert.equal(readState(userData).requests[id].deleteRequestedAt, first, '처음 요청 시각을 지킨다');
  // 재시도 중 명시적 거절이면 앞선(결과 모르는) 요청 시각은 남긴다
  srv.failNext['delete-mentor-data'] = 'NOT_ELIGIBLE';
  await svc.deleteServerData(ACCOUNT, id);
  assert.equal(readState(userData).requests[id].deleteRequestedAt, first);
  // CC3: 서버가 파기를 확정(purged)하면 deleting을 내린다
  await editLedger(svc, id, {deleting: true});
  srv.statusOverride = () => ({state: 'access_revoked', payment: 'refunded', purged: true});
  await svc.reconcilePending(ACCOUNT);
  x = readState(userData).requests[id];
  assert.equal(x.purged, true);
  assert.equal(x.deleting, false);
});

test('r3 GC4: 결과를 모르는 이용권 지우기가 둘 이상 겹치면 시각만으로 반환 영수증을 짝짓지 않고 잔액 확인 안내만 단다', async () => {
  const clock = Date.UTC(2026, 11, 5, 9);
  const srv = fakeServer(null, {ticketBalance: true});
  srv.clock = () => clock;
  const {svc, userData} = host({server: srv, now: () => clock});
  const a1 = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  const a2 = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  srv.loseDeleteResponse = true;
  await svc.deleteServerData(ACCOUNT, a1.requestId);
  srv.loseDeleteResponse = true;
  await svc.deleteServerData(ACCOUNT, a2.requestId);
  assert.equal(srv.returns.length, 2);
  await svc.reconcilePending(ACCOUNT);
  for (const id of [a1.requestId, a2.requestId]) {
    const x = readState(userData).requests[id];
    assert.equal(x.ticketReceipt, undefined, '다건 경합에서는 영수증을 짝짓지 않는다');
    assert.match(x.notice, /이용권 잔액은 3회/);
  }
});

test('r3 GC5: 보내기가 도는 중이거나 막 만든 예약(1분 안)은 NOT_OWNER로 gone을 찍지 않는다', async () => {
  let clock = Date.now();
  const srv = fakeServer();
  const {svc, userData} = host({server: srv, now: () => clock});
  srv.failNext['mentor-reserve'] = 'NETWORK';
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  const out = await svc.reconcilePending(ACCOUNT);
  assert.deepEqual(out.results.find(x => x.requestId === r.requestId), {requestId: r.requestId, skipped: true});
  assert.notEqual(readState(userData).requests[r.requestId].gone, true);
  // 보내기가 도는 중(busy)이면 다른 건의 NOT_OWNER도 건너뛴다
  clock += 2 * 60000;
  const g = gate(), entered = gate();
  srv.onCall = async fn => { if (fn === 'mentor-reserve') { entered.open(); await g.p; } };
  const sending = svc.submitRequest(ACCOUNT, await agreedPayload(svc));
  await entered.p;
  srv.onCall = null;
  await svc.reconcilePending(ACCOUNT);
  assert.notEqual(readState(userData).requests[r.requestId].gone, true, '보내기 중에는 gone을 찍지 않는다');
  g.open(); await sending;
  await svc.reconcilePending(ACCOUNT);
  assert.equal(readState(userData).requests[r.requestId].gone, true, '1분이 지나고 보내기도 끝나면 서버 답대로 닫는다');
});

test('r3 GC6 · CC5: 늦게 온 낮은 순위의 결제 상태는 저장된 결제를 덮지 못하고, 모르는 · 빠진 상태는 저장된 상태를 덮지 않는다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const r = await svc.submitRequest(ACCOUNT, await agreedPayload(svc, {}));
  const id = r.requestId;
  await editLedger(svc, id, {serverState: 'cancelled', payment: 'refunded'});
  srv.statusOverride = () => ({state: 'cancelled', payment: 'refund_pending'});
  await svc.reconcilePending(ACCOUNT);
  let x = readState(userData).requests[id];
  assert.equal(x.payment, 'refunded', '이미 refunded인데 늦은 refund_pending이 되돌리지 못한다');
  assert.equal(x.acked, true, '끝난 결제로 판단해 ack한다');
  // CC5
  const s2 = fakeServer();
  const h2 = host({server: s2});
  const r2 = await h2.svc.submitRequest(ACCOUNT, await agreedPayload(h2.svc));
  await editLedger(h2.svc, r2.requestId, {payment: 'ticket_used'});
  for (const answer of [{}, {state: 'weird', payment: 'refunded'}, {state: 42}]) {
    s2.statusOverride = () => answer;
    const out = await h2.svc.reconcilePending(ACCOUNT);
    assert.equal(out.results.find(y => y.requestId === r2.requestId).code, 'UNKNOWN_STATE');
    x = readState(h2.userData).requests[r2.requestId];
    assert.deepEqual([x.serverState, x.payment], ['open', 'ticket_used'], JSON.stringify(answer));
  }
  // 결제가 빠진 답은 저장된 결제를 'none'으로 덮지 않는다
  s2.statusOverride = () => ({state: 'assigned'});
  await h2.svc.reconcilePending(ACCOUNT);
  x = readState(h2.userData).requests[r2.requestId];
  assert.deepEqual([x.serverState, x.payment], ['assigned', 'ticket_used']);
});

test('r3 GC7 · 5차 GA22: 별점을 4 → 5로 바꿨는데 4의 전송이 늦게 끝나도, 5는 그 뒤에 보내져 서버의 마지막 점수는 5다', async () => {
  const {srv, h, id} = await withFeedback();
  const g = gate(), entered = gate();
  let n = 0;
  srv.onCall = async fn => { if (fn === 'mentor-rate' && ++n === 1) { entered.open(); await g.p; } };
  const first = h.svc.rateFeedback(ACCOUNT, id, 4);
  await entered.p;
  const second = h.svc.rateFeedback(ACCOUNT, id, 5);
  // 5점이 이 PC 장부에 적힐 때까지 기다린 뒤 4점 전송을 풀어 준다(5점 전송은 줄에서 기다린다)
  while (readState(h.userData).requests[id].stars !== 5) await new Promise(r => setImmediate(r));
  g.open(); await first;
  assert.equal((await second).sent, true);
  assert.equal(srv.rows.get(id).stars, 5, '최신 별점으로 맞춘다');
  assert.equal(readState(h.userData).requests[id].rateSent, true);
});

test('r3 GC8: 피드백을 저장할 때 보완점 원문 발췌를 고정하고 planText · packet을 비워 완료 건이 4KB 안팎에 머문다. 원문 보기 · 수정 제안은 발췌로 돈다', async () => {
  const big = PLAN + '\n' + '# 부록\n' + '부록 문장입니다. '.repeat(6000);
  const srv = fakeServer();
  const h = host({server: srv, view: {...VIEW, read: {...VIEW.read, paragraphs: big.split('\n').map(text => ({text}))}}});
  const r = await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc));
  assert.ok(readState(h.userData).requests[r.requestId].planText.length > 50000);
  srv.rows.get(r.requestId).state = 'submitted';
  assert.equal((await h.svc.fetchFeedback(ACCOUNT, r.requestId)).ok, true);
  const x = readState(h.userData).requests[r.requestId];
  assert.equal(x.planText, undefined);
  assert.equal(x.packet, undefined);
  assert.equal(x.textTrimmed, true);
  assert.match(x.originals.i0, /한빛마트/);
  assert.match(x.originals.i1, /매출 5억/);
  assert.ok(Buffer.byteLength(JSON.stringify(x), 'utf8') < 8 * 1024, '완료 건 한 줄이 작다: ' + Buffer.byteLength(JSON.stringify(x), 'utf8'));
  const snap = (await h.svc.snapshot(ACCOUNT)).requests[0];
  assert.match(snap.originals.i0, /한빛마트/);
  const sug = await h.svc.suggestApply(ACCOUNT, r.requestId, 'i1');
  assert.equal(sug.ok, true);
  assert.match(sug.original, /매출 5억/);
  assert.equal((await h.svc.applyFeedback(ACCOUNT, r.requestId, 'i1', sug.suggestion)).decisions.i1, 'apply');
  // 다시 받아도(재조회) 고정한 발췌를 잃지 않는다
  assert.equal((await h.svc.fetchFeedback(ACCOUNT, r.requestId)).ok, true);
  assert.match(readState(h.userData).requests[r.requestId].originals.i0, /한빛마트/);
});

test('r3 GC9 · CC4: 고름 지우기는 null만이다. 빠진 값 · 숫자 · 객체는 null로 바꾸지 않고 VALUE로 거절한다', async () => {
  const {h, id} = await withFeedback();
  assert.equal(mentorArgs('decide', {requestId: id, itemKey: 'i0'}), null);
  assert.equal(mentorArgs('decide', {requestId: id, itemKey: 'i0', decision: 7}), null);
  assert.equal(mentorArgs('decide', {requestId: id, itemKey: 'i0', decision: {}}), null);
  assert.deepEqual(mentorArgs('decide', {requestId: id, itemKey: 'i0', decision: null}), {requestId: id, itemKey: 'i0', decision: null});
  assert.deepEqual(mentorArgs('decide', {requestId: id, itemKey: 'i0', decision: 'later'}), {requestId: id, itemKey: 'i0', decision: 'later'});
  assert.equal((await h.svc.act(ACCOUNT, 'decide', {requestId: id, itemKey: 'i0', decision: 'later'})).decisions.i0, 'later');
  for (const bad of [undefined, 3, {}]) {
    const out = await h.svc.act(ACCOUNT, 'decide', {requestId: id, itemKey: 'i0', ...(bad === undefined ? {} : {decision: bad})});
    assert.equal(out.code, 'VALUE', String(bad));
  }
  assert.equal(readState(h.userData).requests[id].decisions.i0, 'later', '거절한 값이 고름을 지우지 않았다');
  assert.equal((await h.svc.act(ACCOUNT, 'decide', {requestId: id, itemKey: 'i0', decision: null})).decisions.i0, undefined);
});

test('r3 GC10: 이의 전송이 끊겼는데 이 PC에 남기기도 실패하면 삼키지 않고 STORAGE로 알린다', async () => {
  const clock = Date.UTC(2026, 11, 5, 9);
  const {srv, h, id} = await withFeedback({now: () => clock, opts: {submittedAt: clock}});
  const open = h.svc.__io.open;
  srv.onCall = async fn => { if (fn === 'mentor-dispute') { h.svc.__io.open = async () => { throw Object.assign(new Error('disk'), {code: 'EIO'}); }; throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); } };
  const out = await h.svc.disputeRequest(ACCOUNT, id, '맞지 않습니다');
  h.svc.__io.open = open;
  assert.deepEqual(out, {ok: false, code: 'STORAGE'});
  assert.equal(readState(h.userData).requests[id].disputePending, undefined);
});

test('r3 CC1: 피드백을 받은 제출 건이 종료 상태(결제 환불)로 저장됐는데 ack를 못 보냈으면 다음 대조에서 ack를 다시 보낸다', async () => {
  const {srv, h, id} = await withFeedback();
  Object.assign(srv.rows.get(id), {state: 'submitted', payment: 'refunded'});
  await editLedger(h.svc, id, {serverState: 'submitted', payment: 'refunded', acked: false, final: true});
  srv.calls.length = 0;
  await h.svc.reconcilePending(ACCOUNT);
  assert.ok(srv.calls.some(([fn, b]) => fn === 'mentor-status' && b.requestId === id && b.ack === true), 'ack를 다시 보낸다');
  assert.equal(readState(h.userData).requests[id].acked, true);
  // 끝나지 않은(결제 사용) 제출 건은 여전히 묻지 않는다
  const b = await withFeedback();
  b.srv.calls.length = 0;
  await b.h.svc.reconcilePending(ACCOUNT);
  assert.ok(!b.srv.calls.some(([fn]) => fn === 'mentor-status'));
});

test('r4 GA1 · CA3 · GA14: 영문 여러 낱말 상호의 소문자 연결어와 뒤 법인 접미사를 받고, 접미사를 뗀 이름이 다시 나온 자리도 가린다', () => {
  const a = A.anonymize({text: '회사명: Blue Ocean Labs LLC\nBlue Ocean Labs가 운영합니다.'});
  assert.equal(a.packet, '회사명: [회사 1]\n[회사 1]가 운영합니다.');
  assert.equal(a.detections.find(d => d.original === 'Blue Ocean Labs LLC').count, 2);
  const b = A.anonymize({text: '회사명: Hanbit Inc.\nHanbit은 2020년에 세웠습니다.'});
  assert.equal(b.packet, '회사명: [회사 1]\n[회사 1]은 2020년에 세웠습니다.');
  assert.equal(tokOf(b, 'Hanbit Inc.'), '[회사 1]', '원문 가림은 접미사까지 통째');
  const c = A.anonymize({text: '회사명: The Bank of Korea'});
  assert.equal(c.packet, '회사명: [회사 1]');
  assert.equal(tokOf(c, 'The Bank of Korea'), '[회사 1]');
});

test('r4 GA2 · GA33 · CA1 · CA14: 한국어 법인 표기를 붙여 쓴 뒤 표기 → 앞 표기 → 띄어 쓴 뒤 표기 차례로 정확히 잡는다', () => {
  const cases = [
    ['한빛(주) 사업계획서', '[회사 1] 사업계획서', '한빛(주)'],
    ['한빛주식회사', '[회사 1]', '한빛주식회사'],
    ['사업계획서 (주) 한빛테크', '사업계획서 [회사 1]', '(주) 한빛테크'],
    ['2023년 주식회사 다온과', '2023년 [회사 1]과', '주식회사 다온'],
    ['당사가 주식회사 다온', '당사가 [회사 1]', '주식회사 다온'],
    ['한빛과 (주)한빛테크', '한빛과 [회사 1]', '(주)한빛테크'],
    ['한빛 주식회사 대표', '[회사 1] 대표', '한빛 주식회사'],
  ];
  for (const [text, packet, original] of cases) {
    const r = A.anonymize({text});
    assert.equal(r.packet, packet, text);
    assert.deepEqual(r.detections.map(d => d.original), [original], text);
  }
  const k = A.anonymize({text: '한빛 주식회사 대표\n한빛은 2020년에 섰습니다.'});
  assert.ok(!k.packet.includes('한빛'), '「한빛 주식회사」의 키는 「한빛」: ' + k.packet);
});

test('r4 GA11: 긴 영문 상호가 앞서 잡힌 짧은 조각(「Labs(주)」)을 흡수해 한 항목으로 가린다', () => {
  const r = A.anonymize({text: 'Blue Ocean Labs LLC\nBlue Ocean Labs(주) 운영 계획'});
  assert.equal(r.packet, '[회사 1]\n[회사 1] 운영 계획');
  assert.equal(r.detections.length, 1, r.detections.map(d => d.original).join(', '));
  assert.ok(!r.detections.some(d => /^Labs/.test(d.original)), '「Labs」가 따로 남지 않는다');
  assert.equal(r.detections[0].count, 2);
});

test('r4 GA3 · GA16 · CA2 · CA13: 3자 이름과 2자 이름 + 조사를 문서 전체 근거와 칸 쌍점 · 뒤 낱말로 가린다', () => {
  const name = (text, original) => {
    const r = A.anonymize({text});
    assert.ok(r.detections.some(d => d.original === original), `${text} → ${r.detections.map(d => d.original).join(', ')}`);
    assert.ok(!r.packet.includes(original), r.packet);
    return r;
  };
  name('대표자: 박지은 경영 총괄\n박지은이 발표합니다.', '박지은');
  name('담당자: 김하은 대리', '김하은');
  name('성명 김지은 직위 대표', '김지은');
  name('대표 박지은 드림', '박지은');
  const b = name('대표 김봄이 맡습니다. 김봄은 영업을 담당합니다.', '김봄');
  assert.ok(!b.detections.some(d => d.original === '김봄이'));
  const c = name('대표 김봄이\n맡습니다. 김봄은 영업을 담당합니다.', '김봄');
  assert.ok(!c.detections.some(d => d.original === '김봄이'), '줄바꿈 뒤에 이어져도 2자 이름');
});

test('r4 GA15 · CA5: 「및」 「와」로 이은 공동대표를 둘 다 가리고, 다음 칸 이름(연락처 · 업종)은 이름으로 잇지 않는다', () => {
  const a = A.anonymize({text: '공동대표: 김민수 및 박지훈'});
  assert.equal(a.packet, '공동대표: [대표 1] 및 [대표 2]');
  const b = A.anonymize({text: '공동대표: 김민수와 박지훈'});
  assert.equal(b.packet, '공동대표: [대표 1]와 [대표 2]');
  const c = A.anonymize({text: '대표자: 홍길동 / 연락처: 010-1234-5678'});
  assert.equal(c.packet, '대표자: [대표 1] / 연락처: [연락처 1]');
  assert.ok(!c.detections.some(d => d.original === '연락처'));
  const d = A.anonymize({text: '대표: 홍길동, 업종: 소프트웨어'});
  assert.equal(d.packet, '대표: [대표 1], 업종: 소프트웨어');
  assert.deepEqual(d.detections.map(x => x.original), ['홍길동']);
});

test('r4 GA4 · GA17 · CA6: 표식 제목에서 시작한 절은 다음 표식 제목에서만, 표식 없는 소제목 절은 다음 소제목에서 끊는다', () => {
  assert.equal(A.originalSection('# 시장성\n\n수도권 초기 고객 확보\n# 재무 계획\n월 1억', '시장성'), '# 시장성\n\n수도권 초기 고객 확보');
  assert.equal(A.originalSection('#시장성\n수도권 초기 고객 확보\n#재무 계획\n월 1억', '시장성'), '#시장성\n수도권 초기 고객 확보');
  assert.equal(A.originalSection('1.사업개요\n좋은 사업입니다.\n2.시장성\n큽니다.', '사업개요'), '1.사업개요\n좋은 사업입니다.');
  assert.equal(A.originalSection('시장성\n수도권 고객을 확보합니다.\n재무 계획\n월 1억입니다.', '시장성'), '시장성\n수도권 고객을 확보합니다.');
});

// ───────────── r4 방(desktop/renderer/solio-mentor-room.mjs) · 본체(desktop/src/solio-mentor.cjs) 회귀: GA5 · GA12 · GA13 · GA20 ~ GA26 · CA7 · CA8 · CA12 ─────────────
test('r4 GA12: send가 CONSENT_CHANGED면 바뀐 익명화 미리보기(3걸음)로 되돌리고, 미리보기를 거치지 않고는 다시 체크할 수 없다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  let plan = A.planTextOf(VIEW);
  const api = {snapshot: async () => ({ok: true, configured: true, requests: []}), onChanged: () => () => {},
    act: async action => { if (action === 'prepare') return {ok: true, precheck: A.mentorPrecheck(VIEW), planText: plan, titleBase: 't'}; if (action === 'submit') return {ok: false, code: 'CONSENT_CHANGED'}; return {ok: true}; }};
  const room = createSolioMentorRoom({api});
  await room.open();
  await room.act('next'); room.input('question', 'q'); await room.act('next'); await room.act('next');
  assert.equal(room.ui.step, 4);
  room.input('agree', true);
  assert.equal(room.scene().consent.check.on, true);
  plan += '\n대표 연락처 010-9999-8888';
  await room.act('send');
  assert.equal(room.ui.step, 3, '익명화 미리보기로 돌아간다');
  assert.equal(room.scene().kind, 'mask');
  assert.match(room.scene().masked, /\[연락처 \d\]/, '바뀐 계획서로 다시 가린 미리보기를 보인다');
  assert.match(room.ui.said, /익명화 미리보기/);
  room.input('agree', true);
  assert.equal(room.ui.agreedHash, '', '미리보기 화면에서는 동의 체크를 받지 않는다');
  await room.act('next');
  assert.equal(room.ui.step, 4);
  assert.equal(room.scene().consent.check.on, false, '최종 화면에서 다시 체크해야 한다');
  room.input('agree', true);
  assert.equal(room.ui.agreedHash, room.request().consentHash);
});

test('r4 GA13: 첫 조회가 끝난 뒤에도 onChanged가 시작한 더 새 조회가 남아 있으면 그것을 기다려 가장 새 결과로 대조를 정한다', async () => {
  const {createSolioMentorRoom} = await import('../renderer/solio-mentor-room.mjs');
  const g1 = gate(), g2 = gate(), calls = [];
  let fire = null, n = 0;
  const open = [reqRow({state: 'open', payment: 'authorized', feedback: null})];
  const api = {onChanged: cb => { fire = cb; return () => {}; },
    snapshot: async () => { n++; if (n === 1) { await g1.p; return {ok: true, requests: []}; } if (n === 2) { await g2.p; return {ok: true, requests: open}; } return {ok: true, requests: open}; },
    act: async action => { calls.push(action); if (action === 'prepare') return {ok: true, precheck: null, planText: 'p', titleBase: 't'}; return {ok: true}; }};
  const room = createSolioMentorRoom({api});
  const opening = room.open();
  await tick();
  fire(); await tick();
  // 첫 조회(빈 목록)가 먼저 끝나고, 더 새 조회는 아직 돈다
  g1.open();
  for (let i = 0; i < 5; i++) await tick();
  assert.ok(!calls.includes('reconcile'), '아직 대조를 정하지 않았다');
  g2.open();
  await opening;
  assert.ok(calls.includes('reconcile'), '더 새 조회에 끝나지 않은 의뢰가 있으니 대조한다');
  assert.ok(calls.indexOf('reconcile') < calls.indexOf('prepare'));
});

test('r4 GA5 · CA7 · GA21: 앞 실행이 남긴 「지우는 중」은 살아 있는 상태 답에 풀고, 요청 시각은 남겨 늦게 끝난 서버 파기까지 따라간다. 이 프로세스의 지우기가 도는 중이면 둘 다 그대로 둔다', async () => {
  const clock = Date.UTC(2026, 11, 5, 9);
  const srv = fakeServer();
  const {svc, userData} = host({server: srv, now: () => clock});
  const id = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  // 지우는 도중 앱이 꺼져 deleting이 남았고, 서버는 아직 open이다
  await editLedger(svc, id, {deleting: true, deleteRequestedAt: clock});
  await svc.reconcilePending(ACCOUNT);
  let x = readState(userData).requests[id];
  assert.equal(x.deleting, false, '영구 「지우는 중」에 묶이지 않는다');
  assert.equal(x.deleteRequestedAt, clock, '요청 시각은 남긴다');
  assert.equal((await svc.snapshot(ACCOUNT)).requests[0].deleting, false);
  // 이 프로세스에서 지우기가 도는 중이면 대조가 deleting · deleteRequestedAt을 건드리지 않는다(GC3)
  await editLedger(svc, id, {deleteRequestedAt: null});
  const g = gate(), entered = gate();
  srv.onCall = async fn => { if (fn === 'delete-mentor-data') { entered.open(); await g.p; throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'}); } };
  const del = svc.deleteServerData(ACCOUNT, id);
  await entered.p;
  await svc.reconcilePending(ACCOUNT);
  x = readState(userData).requests[id];
  assert.deepEqual([x.deleting, x.deleteRequestedAt], [true, clock]);
  g.open(); await del;
  srv.onCall = null;
  // GA21: 피드백을 받은 건의 지우기 응답이 끊겼고 서버는 아직 submitted로 답한다. 표식을 남겨 다음 대조가 늦게 끝난 파기를 확인한다
  const b = await withFeedback({now: () => clock, opts: {submittedAt: clock}});
  b.srv.failNext['delete-mentor-data'] = 'NETWORK';
  await b.h.svc.deleteServerData(ACCOUNT, b.id);
  await b.h.svc.reconcilePending(ACCOUNT);
  assert.ok(Number.isFinite(readState(b.h.userData).requests[b.id].deleteRequestedAt), 'submitted 답에도 요청 시각을 남긴다');
  b.srv.rows.delete(b.id);
  b.srv.calls.length = 0;
  await b.h.svc.reconcilePending(ACCOUNT);
  assert.ok(b.srv.calls.some(([fn, body]) => fn === 'mentor-status' && body.requestId === b.id), 'submitted 건을 건너뛰지 않고 다시 묻는다');
  const y = readState(b.h.userData).requests[b.id];
  assert.equal(y.purged, true, '늦게 끝난 서버 파기를 확정한다');
  assert.ok(y.feedback, '사본은 그대로');
});

test('r4 GA20: 대조 도중 서버 행이 지워진 건에는 앞서 읽은 장부의 보내지 못한 이의를 다시 보내지 않는다', async () => {
  const srv = fakeServer();
  const {svc, userData} = host({server: srv});
  const a1 = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  const b = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  srv.rows.get(b).state = 'submitted';
  assert.equal((await svc.fetchFeedback(ACCOUNT, b)).ok, true);
  srv.failNext['mentor-dispute'] = 'NETWORK';
  assert.equal((await svc.disputeRequest(ACCOUNT, b, '맞지 않습니다')).pending, true);
  // 앞 건(a1)을 묻는 사이 b가 서버에서 지워졌다(다른 창의 「지금 지우기」)
  let done = false;
  srv.onCall = async (fn, body) => { if (fn === 'mentor-status' && body.requestId === a1 && !done) { done = true; await editLedger(svc, b, {purged: true, serverState: 'access_revoked', deleting: false}); } };
  srv.calls.length = 0;
  await svc.reconcilePending(ACCOUNT);
  assert.equal(done, true);
  assert.ok(!srv.calls.some(([fn]) => fn === 'mentor-dispute'), '지운 건에는 이의를 보내지 않는다');
  assert.equal(readState(userData).requests[b].disputedAt, undefined);
});

test('r4 GA22: 반환 잔액을 묻는 사이 다른 이용권 의뢰가 지우기를 시작하면 시각만으로 영수증을 붙이지 않고 잔액 확인 안내만 단다', async () => {
  const clock = Date.UTC(2026, 11, 5, 9);
  const srv = fakeServer(null, {ticketBalance: true});
  srv.clock = () => clock;
  const {svc, userData} = host({server: srv, now: () => clock});
  const a1 = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  const a2 = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  srv.loseDeleteResponse = true;
  await svc.deleteServerData(ACCOUNT, a1);
  assert.equal(srv.returns.length, 1);
  let started = false;
  srv.onCall = async (fn, body) => { if (fn === 'mentor-status' && body.ticketBalance && !started) { started = true; await editLedger(svc, a2, {deleting: true, deleteRequestedAt: clock}); } };
  await svc.reconcilePending(ACCOUNT);
  assert.equal(started, true);
  const x = readState(userData).requests[a1];
  assert.equal(x.ticketReceipt, undefined, '대조 도중 겹친 지우기가 있으면 영수증을 짝짓지 않는다');
  assert.match(x.notice, /이용권 잔액은 3회/);
});

test('r4 GA23: 예약을 다시 시도한 직후(1분 안)의 NOT_OWNER는 만든 시각이 오래됐어도 gone으로 닫지 않는다', async () => {
  let clock = Date.now();
  const srv = fakeServer();
  const {svc, userData} = host({server: srv, now: () => clock});
  srv.failNext['mentor-reserve'] = 'NETWORK';
  const id = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  clock += 2 * 60000;
  srv.failNext['mentor-reserve'] = 'NETWORK';
  assert.equal((await svc.resumeRequest(ACCOUNT, id)).code, 'NETWORK');
  assert.equal(readState(userData).requests[id].lastReserveAttemptAt, clock, '이어 올리기 시도 시각을 적는다');
  const out = await svc.reconcilePending(ACCOUNT);
  assert.deepEqual(out.results.find(x => x.requestId === id), {requestId: id, skipped: true});
  assert.notEqual(readState(userData).requests[id].gone, true);
  clock += 2 * 60000;
  await svc.reconcilePending(ACCOUNT);
  assert.equal(readState(userData).requests[id].gone, true, '마지막 시도에서 1분이 지나면 서버 답대로 닫는다');
});

test('r4 GA24 · CA12: 취소는 확정한 refunded · 끝난 건을 되돌리지 않고, 지우기는 submitted 건의 환불을 짐작하지 않으며, 짐작한 환불 대기는 서버의 submitted · captured로 바로잡는다', async () => {
  const card = async svc => (await svc.submitRequest(ACCOUNT, {...await agreedPayload(svc), paymentMode: 'card'})).requestId;
  // 대조가 먼저 환불 완료(refunded)를 적었는데 늦게 온 취소 답이 refund_pending이다
  const s1 = fakeServer(), h1 = host({server: s1});
  const c1 = await card(h1.svc);
  await editLedger(h1.svc, c1, {payment: 'refunded'});
  assert.equal((await h1.svc.cancelRequest(ACCOUNT, c1)).ok, true);
  assert.equal(readState(h1.userData).requests[c1].payment, 'refunded');
  // 이미 끝내고 ack한 건은 취소 답으로 상태 · 결제를 되돌리지 않는다
  const c2 = await card(h1.svc);
  await editLedger(h1.svc, c2, {serverState: 'expired', payment: 'voided', final: true, acked: true});
  await h1.svc.cancelRequest(ACCOUNT, c2);
  let x = readState(h1.userData).requests[c2];
  assert.deepEqual([x.serverState, x.payment], ['expired', 'voided']);
  // 멘토가 이미 제출한(submitted) 카드 의뢰를 피드백을 받기 전에 지워도 환불 대기를 짐작하지 않는다
  const s3 = fakeServer(), h3 = host({server: s3});
  const c3 = await card(h3.svc);
  s3.rows.get(c3).state = 'submitted';
  s3.failNext['get-mentor-feedback'] = 'NETWORK';
  await h3.svc.reconcilePending(ACCOUNT);
  assert.equal(readState(h3.userData).requests[c3].serverState, 'submitted');
  assert.equal((await h3.svc.deleteServerData(ACCOUNT, c3)).purged, true);
  x = readState(h3.userData).requests[c3];
  assert.equal(x.payment, 'captured');
  assert.notEqual(x.paymentSpeculative, true);
  // 결제 상태 없는 지우기 답으로 짐작한 환불 대기는 표식을 달고, 서버가 submitted · captured를 답하면 바로잡는다
  const s4 = fakeServer(), h4 = host({server: s4});
  const c4 = await card(h4.svc);
  assert.equal((await h4.svc.deleteServerData(ACCOUNT, c4)).purged, true);
  x = readState(h4.userData).requests[c4];
  assert.deepEqual([x.payment, x.paymentSpeculative], ['refund_pending', true]);
  s4.statusOverride = () => ({state: 'submitted', payment: 'captured'});
  await h4.svc.reconcilePending(ACCOUNT);
  x = readState(h4.userData).requests[c4];
  assert.deepEqual([x.payment, x.paymentSpeculative], ['captured', false]);
});

test('r4 GA25 · CA8: 별점 다시 보내기가 실패하면 rateSent를 풀어 다음 대조가 최신 별점을 꼭 다시 보낸다', async () => {
  const {srv, h, id} = await withFeedback();
  const g = gate(), entered = gate();
  let n = 0;
  srv.onCall = async fn => {
    if (fn !== 'mentor-rate') return;
    n++;
    // 1: 늦게 끝나는 4점, 2: 앞 전송이 최신 5점을 다시 보내려다 실패, 3: 줄을 선 5점 전송도 실패
    if (n === 1) { entered.open(); await g.p; } else if (n === 2 || n === 3) throw Object.assign(new Error('NETWORK'), {code: 'NETWORK'});
  };
  const first = h.svc.rateFeedback(ACCOUNT, id, 4);
  await entered.p;
  const second = h.svc.rateFeedback(ACCOUNT, id, 5);
  // 5점이 이 PC 장부에 적힐 때까지 기다린 뒤 4점 전송을 풀어 준다(5점 전송은 줄에서 기다린다)
  while (readState(h.userData).requests[id].stars !== 5) await new Promise(r => setImmediate(r));
  g.open(); await first;
  assert.equal((await second).sent, false);
  assert.equal(n, 3, '최신 별점을 한 번 더 보내려다 실패했다');
  assert.equal(srv.rows.get(id).stars, 4, '늦게 닿은 4가 서버에 남았다');
  assert.equal(readState(h.userData).requests[id].rateSent, false, '보냈다고 남기지 않는다');
  srv.onCall = null;
  await h.svc.reconcilePending(ACCOUNT);
  assert.equal(srv.rows.get(id).stars, 5, '다음 대조가 최신 별점을 다시 보낸다');
  assert.equal(readState(h.userData).requests[id].rateSent, true);
});

test('r4 GA26: 장부가 한도 가까이 차면 끝난 건의 큰 글을 먼저 비우고 그래도 넘으면 새 예약을 STORAGE로 막으며, 이미 결제한 피드백은 여유 한도까지 받아 잃지 않는다', async () => {
  const member = ACCOUNT.synk_user_id, MAX = 16 * MIB;
  const fill = (s, id, target, extra) => {
    s.requests[id] = {requestId: id, createdAt: 1, consentedAt: 1, title: 't', question: 'q', decisions: {}, applied: {}, rev: 0, planText: '', ...extra};
    s.order.push(id);
    s.requests[id].planText = 'x'.repeat(target - Buffer.byteLength(JSON.stringify(s), 'utf8'));
    return s;
  };
  // 끝나지 않은 큰 건이 장부를 채웠다: 비울 것이 없으니 예약을 서버에 보내기 전에 막는다
  const s1 = fakeServer(), h1 = host({server: s1});
  await h1.svc.store.write(member, fill({version: 1, requests: {}, order: []}, rid2(71), MAX - 200 * 1024, {step: STEP.CONFIRMING, serverState: 'open'}));
  const blocked = await h1.svc.submitRequest(ACCOUNT, await agreedPayload(h1.svc));
  assert.equal(blocked.code, 'STORAGE');
  assert.ok(!s1.calls.some(([fn]) => fn === 'mentor-reserve'), '예약 · 결제를 서버에 보내지 않는다');
  assert.equal(Object.keys(readState(h1.userData).requests).length, 1, '새 의뢰 줄을 남기지 않는다');
  // 끝난 건의 큰 글이면 먼저 비우고 예약한다
  const s2 = fakeServer(), h2 = host({server: s2});
  await h2.svc.store.write(member, fill({version: 1, requests: {}, order: []}, rid2(72), MAX - 200 * 1024, {step: STEP.DONE, serverState: 'submitted', feedback: FB}));
  assert.equal((await h2.svc.submitRequest(ACCOUNT, await agreedPayload(h2.svc))).ok, true);
  assert.equal(readState(h2.userData).requests[rid2(72)].planText, undefined, '끝난 건의 원문을 비웠다');
  // 이미 결제한 의뢰의 피드백: 비울 것이 없어 MAX_STATE를 조금 넘어도 받아 둔다
  const s3 = fakeServer(), h3 = host({server: s3});
  const id = (await h3.svc.submitRequest(ACCOUNT, await agreedPayload(h3.svc))).requestId;
  s3.rows.get(id).state = 'submitted';
  const st = await h3.svc.store.read(member);
  Object.assign(st.requests[id], {planText: undefined, packet: undefined});
  await h3.svc.store.write(member, fill(st, rid2(73), MAX - 100, {step: STEP.CONFIRMING, serverState: 'open'}));
  const got = await h3.svc.fetchFeedback(ACCOUNT, id);
  assert.equal(got.ok, true, '결제한 피드백을 STORAGE로 잃지 않는다');
  assert.ok(fs.statSync(stateFile(h3.userData)).size > MAX, '여유 한도 안에서 MAX_STATE를 넘겨 썼다');
  assert.ok(readState(h3.userData).requests[id].feedback);
  assert.equal((await h3.svc.snapshot(ACCOUNT)).ok, true, '넘긴 장부도 다시 읽는다');
  // 5차 GA5: 넘긴 장부에서도 받은 피드백의 후속 쓰기(판단 · 보완 적용 · 별점 · 삭제 기록)는 통과하고, 새 의뢰 생성만 거절한다
  assert.equal((await h3.svc.markFeedbackDecision(ACCOUNT, id, 'i0', 'later')).ok, true, '판단 저장');
  assert.equal((await h3.svc.applyFeedback(ACCOUNT, id, 'i0', '가'.repeat(A.APPLY_TEXT_MAX))).ok, true, '보완 적용');
  assert.equal((await h3.svc.rateFeedback(ACCOUNT, id, 4)).ok, true, '별점');
  assert.equal((await h3.svc.deleteServerData(ACCOUNT, id)).ok, true, '삭제 기록');
  const after3 = readState(h3.userData).requests[id];
  assert.equal(after3.applied.i0.text.length, A.APPLY_TEXT_MAX); assert.equal(after3.purged, true);
  assert.ok(fs.statSync(stateFile(h3.userData)).size > MAX);
  const reserves = s3.calls.filter(([fn]) => fn === 'mentor-reserve').length;
  assert.equal((await h3.svc.submitRequest(ACCOUNT, await agreedPayload(h3.svc))).code, 'STORAGE', '새 의뢰는 거절');
  assert.equal(s3.calls.filter(([fn]) => fn === 'mentor-reserve').length, reserves, '예약을 서버에 보내지 않는다');
});

// ───────────── 5차 검수: GA18 · GA23 ─────────────
test('5차 GA18: 이의 다시 보내기는 토큰을 받은 뒤 보내기 직전에 최신 행을 다시 읽고, 그 사이 지우기가 끝났으면 이의 사유를 서버로 보내지 않는다', async () => {
  const srv = fakeServer();
  const orig = srv.call;
  let onToken = null;
  // 실제 서버 부르기(createMentorServer)처럼 토큰을 기다린 뒤 guard를 보고서야 보낸다
  srv.call = async (fn, body, guard) => {
    if (fn === 'mentor-dispute' && onToken) await onToken();
    if (typeof guard === 'function' && !(await guard())) throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED'});
    return orig(fn, body);
  };
  const {svc, userData} = host({server: srv});
  const id = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  srv.rows.get(id).state = 'submitted';
  assert.equal((await svc.fetchFeedback(ACCOUNT, id)).ok, true);
  srv.failNext['mentor-dispute'] = 'NETWORK';
  assert.equal((await svc.disputeRequest(ACCOUNT, id, '계획서와 맞지 않습니다')).pending, true);
  // 토큰을 기다리는 사이 다른 창의 「지금 지우기」가 끝났다
  onToken = () => editLedger(svc, id, {purged: true, serverState: 'access_revoked', deleting: false, disputePending: null});
  srv.calls.length = 0;
  const out = await svc.reconcilePending(ACCOUNT);
  assert.ok(!srv.calls.some(([fn]) => fn === 'mentor-dispute'), '지운 건의 이의 사유를 보내지 않는다');
  assert.ok(!(out.results || []).some(r => r.code === 'STALE_LOCAL'), '멈춘 것을 오류로 알리지 않는다');
  assert.equal(readState(userData).requests[id].disputedAt, undefined);
  // 실제 서버 부르기도 비동기 guard를 기다린다(false면 fetch하지 않는다)
  const {createMentorServer} = require('../src/solio-mentor.cjs');
  const fetched = [];
  const call = createMentorServer({baseUrl: 'https://example.test', getAccessToken: async () => 't', fetcher: async () => { fetched.push(1); return {ok: true, status: 200, text: async () => '{"ok":true}'}; }});
  await assert.rejects(call('mentor-status', {}, async () => false), {code: 'AUTH_CHANGED'});
  assert.equal(fetched.length, 0);
});

test('5차 GA23: 새 예약은 끝나지 않은 의뢰(이번 신규 포함)마다 128 KiB 여유를 남겨야 받는다(최소 256 KiB)', async () => {
  const member = ACCOUNT.synk_user_id, MAX = 16 * MIB;
  const build = (openCount, target) => {
    const s = {version: 1, requests: {}, order: []};
    for (let i = 0; i < openCount; i++) {
      const id = rid2(80 + i);
      s.requests[id] = {requestId: id, step: STEP.CONFIRMING, serverState: 'open', createdAt: 1, consentedAt: 1, title: 't', question: 'q', decisions: {}, applied: {}, rev: 0, planText: ''};
      s.order.push(id);
    }
    const first = s.requests[s.order[0]];
    first.planText = 'x'.repeat(target - Buffer.byteLength(JSON.stringify(s), 'utf8'));
    return s;
  };
  // 끝나지 않은 의뢰 셋 + 신규 하나 = 512 KiB가 필요하다. 300 KiB만 남았으면 막는다(옛 256 KiB 공용 여유로는 통과했다)
  const s1 = fakeServer(), h1 = host({server: s1});
  await h1.svc.store.write(member, build(3, MAX - 300 * 1024));
  assert.equal((await h1.svc.submitRequest(ACCOUNT, await agreedPayload(h1.svc))).code, 'STORAGE');
  assert.ok(!s1.calls.some(([fn]) => fn === 'mentor-reserve'));
  // 끝나지 않은 의뢰가 하나뿐이면(신규 포함 둘 = 256 KiB) 같은 크기에서 받는다
  const s2 = fakeServer(), h2 = host({server: s2});
  await h2.svc.store.write(member, build(1, MAX - 300 * 1024));
  assert.equal((await h2.svc.submitRequest(ACCOUNT, await agreedPayload(h2.svc))).ok, true);
});

// ───────────── 5차 검수: 익명화 · 원문 칸(desktop/renderer/solio-mentor-model.mjs) ─────────────
const kinds5 = text => A.anonymize({text}).detections.map(d => `${d.kind}:${d.original}`);
test('5차 GA2 · CA2 · GA11 · GA28 · GA31: 표 줄 끝 · 탭 칸의 3자 이름은 다음 줄 낱말 때문에 자르지 않고, 문서에 2자 근거가 있으면 2자로 자른다', () => {
  assert.deepEqual(kinds5('대표자\t김하은\n설립일\t2020년'), ['person:김하은']);
  assert.deepEqual(kinds5('담당자 김하은\n영업 총괄\n김하은대리가 대응합니다.'), ['name:김하은']);
  assert.deepEqual(kinds5('대표 김봄이\n맡습니다. 김봄은 영업을 담당합니다.'), ['person:김봄']);
  assert.doesNotMatch(A.anonymize({text: '대표자\t김하은\n설립일\t2020년'}).packet, /김하은|김하/);
});

test('5차 GA3 · GA15: 「박지훈: 개발 총괄」처럼 이름 뒤 쌍점 역할은 이름으로 잡고, 「연락처:」 같은 칸 이름에서는 멈춘다', () => {
  assert.deepEqual(kinds5('공동대표: 김민수 / 박지훈: 개발 총괄'), ['person:김민수', 'person:박지훈']);
  const r = kinds5('대표자: 홍길동 / 연락처: 010-1234-5678');
  assert.ok(r.includes('person:홍길동')); assert.ok(!r.some(x => x.includes('연락처')));
  assert.ok(!kinds5('대표자: 홍길동 / 업종: 소매').some(x => x.includes('업종')));
  assert.ok(!kinds5('대표자: 홍길동, 사업자등록번호: 1234567890').some(x => x === 'person:사업자등록번호'));
  assert.doesNotMatch(A.anonymize({text: '공동대표: 김민수 / 박지훈: 개발 총괄'}).packet, /개발 총괄.*\[|\[대표 3\]/, '역할 설명은 사람으로 잡지 않는다');
});

test('5차 GA14 · GA29 · CA8: 긴 영문 상호는 통째로 가리고, 상호 뒤 숫자+한글(「2020년」)과 4자리 연도는 상호에 섞지 않는다', () => {
  assert.deepEqual(kinds5('고객사: Bank of New York Mellon Trust Company'), ['client:Bank of New York Mellon Trust Company']);
  const r = A.anonymize({text: '회사명: Hanbit Tech 2020년 설립. Hanbit Tech는 성장합니다.'});
  assert.deepEqual(r.detections.map(d => d.original), ['Hanbit Tech']);
  assert.match(r.packet, /2020년 설립/); assert.doesNotMatch(r.packet, /Hanbit/);
  assert.deepEqual(kinds5('회사명: Hanbit Tech 2020 founded'), ['company:Hanbit Tech']);
  assert.deepEqual(kinds5('회사명: Hanbit Tech 1분기 매출'), ['company:Hanbit Tech']);
  assert.deepEqual(kinds5('회사명: Studio 54 Labs'), ['company:Studio 54 Labs'], '숫자 낱말 자체는 상호의 일부로 받는다');
});

test('5차 CA1 · GA1: 앞 표기 규칙도 숫자로 시작하는 낱말과 보통 낱말(임직원 · 계약)을 이름으로 잡지 않아 앞 회사 이름을 가린다', () => {
  for (const [text, want] of [['한빛 주식회사 2026년도 사업계획서', '한빛 주식회사'], ['한빛 (주) 임직원', '한빛 (주)'], ['다온 주식회사 계약을 체결했습니다.', '다온 주식회사']]) {
    const r = A.anonymize({text});
    assert.deepEqual(r.detections.map(d => `${d.kind}:${d.original}`), ['company:' + want], text);
    assert.doesNotMatch(r.packet, /한빛|다온/, text);
  }
  assert.match(A.anonymize({text: '한빛 주식회사 2026년도 사업계획서'}).packet, /2026년도 사업계획서/);
});

test('5차 GA4 · CA3 · GA16: 표식 없는 소제목 절은 바로 다음 짧은 본문 줄에서 끊지 않고, 빈 줄 · 문장 끝 뒤의 소제목에서 끊는다(r4 CA6 · GA17 · GA4 유지)', () => {
  assert.equal(A.originalSection('시장성\n수도권 초기 고객 확보\n\n재무 계획\n월 1억', '시장성'), '시장성\n수도권 초기 고객 확보');
  assert.equal(A.originalSection('시장성\n수도권 고객을 확보합니다.\n재무 계획\n월 1억입니다.', '시장성'), '시장성\n수도권 고객을 확보합니다.');
  assert.equal(A.originalSection('# 시장성\n\n수도권 초기 고객 확보\n# 재무 계획', '시장성'), '# 시장성\n\n수도권 초기 고객 확보');
  assert.equal(A.originalSection('# 시장성\n수도권 초기 고객 확보.\n#재무 계획\n월 1억.', '시장성'), '# 시장성\n수도권 초기 고객 확보.');
});

// ───────────── 6차 검수: 장부 자리 · 서버 부르기(desktop/src/solio-mentor.cjs) ─────────────
const fill6 = (s, id, target, extra) => {
  s.requests[id] = {requestId: id, createdAt: 1, consentedAt: 1, title: 't', question: 'q', decisions: {}, applied: {}, rev: 0, planText: '', ...extra};
  s.order.push(id);
  s.requests[id].planText = 'x'.repeat(target - Buffer.byteLength(JSON.stringify(s), 'utf8'));
  return s;
};
test('6차 GA4 · GA17: 피드백을 기다리는 유료 의뢰가 있으면 완료 건 보완문 적용은 그 피드백 자리(의뢰마다 128 KiB)를 잠식하지 못하고, 기다리던 피드백은 여러 건이어도 모두 저장된다', async () => {
  const member = ACCOUNT.synk_user_id, HARD = 16 * MIB + 512 * 1024;
  const srv = fakeServer(), h = host({server: srv});
  const ids = [];
  for (let i = 0; i < 2; i++) { const id = (await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc))).requestId; srv.rows.get(id).state = 'submitted'; ids.push(id); }
  const st = await h.svc.store.read(member);
  for (const id of ids) Object.assign(st.requests[id], {planText: undefined, packet: undefined});
  // 피드백을 받은 완료 건(보완문 적용 대상)과, 비울 수 없는 큰 건(피드백은 있으나 아직 확정 걸음 중)
  st.requests[rid2(601)] = {requestId: rid2(601), step: STEP.DONE, serverState: 'submitted', feedback: FB, createdAt: 1, consentedAt: 1, title: 't', question: 'q', decisions: {}, applied: {}, rev: 0};
  st.order.push(rid2(601));
  // 대기 둘 = 256 KiB를 남기고 6 KB만 더 들어갈 자리
  await h.svc.store.write(member, fill6(st, rid2(602), HARD - 2 * 128 * 1024 - 6000, {step: STEP.CONFIRMING, serverState: 'open', feedback: FB}), undefined, {limit: HARD});
  const res = await h.svc.applyFeedback(ACCOUNT, rid2(601), 'i0', '가'.repeat(A.APPLY_TEXT_MAX));
  assert.equal(res.code, 'STORAGE', '대기 의뢰의 피드백 자리를 잠식하는 보완문은 거절');
  assert.deepEqual(readState(h.userData).requests[rid2(601)].applied, {});
  assert.equal((await h.svc.applyFeedback(ACCOUNT, rid2(601), 'i0', '짧은 보완문')).ok, true, '자리 안의 작은 쓰기는 받는다');
  for (const id of ids) assert.equal((await h.svc.fetchFeedback(ACCOUNT, id)).ok, true, '기다리던 유료 피드백을 STORAGE로 잃지 않는다');
  const after = readState(h.userData);
  assert.ok(ids.every(id => after.requests[id].feedback));
  // 기다리는 의뢰가 없어지면 같은 보완문을 받는다
  assert.equal((await h.svc.applyFeedback(ACCOUNT, rid2(601), 'i0', '가'.repeat(A.APPLY_TEXT_MAX))).ok, true);
});

test('6차 GA12: 기다리는 의뢰가 없으면 받은 피드백의 보완문 적용 · 별점 · 지우기 기록이 HARD_STATE 바로 아래에서도 막히지 않고, 새 예약만 막힌다', async () => {
  const member = ACCOUNT.synk_user_id, HARD = 16 * MIB + 512 * 1024;
  const srv = fakeServer(), h = host({server: srv});
  const id = (await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc))).requestId;
  srv.rows.get(id).state = 'submitted';
  assert.equal((await h.svc.fetchFeedback(ACCOUNT, id)).ok, true);
  const st = await h.svc.store.read(member);
  await h.svc.store.write(member, fill6(st, rid2(611), HARD - 2000, {step: STEP.CONFIRMING, serverState: 'open', feedback: FB}), undefined, {limit: HARD});
  assert.equal((await h.svc.applyFeedback(ACCOUNT, id, 'i0', '가'.repeat(A.APPLY_TEXT_MAX))).ok, true, '보완문 적용');
  assert.ok(fs.statSync(stateFile(h.userData)).size > HARD, 'HARD_STATE 위 소량 여유로 썼다');
  assert.equal((await h.svc.rateFeedback(ACCOUNT, id, 5)).ok, true, '별점');
  assert.equal((await h.svc.deleteServerData(ACCOUNT, id)).ok, true, '지우기 기록');
  assert.equal(readState(h.userData).requests[id].purged, true);
  assert.equal((await h.svc.snapshot(ACCOUNT)).ok, true, '넘긴 장부도 다시 읽는다');
  const reserves = srv.calls.filter(([fn]) => fn === 'mentor-reserve').length;
  assert.equal((await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc))).code, 'STORAGE', '새 의뢰는 거절');
  assert.equal(srv.calls.filter(([fn]) => fn === 'mentor-reserve').length, reserves);
});

test('6차 GA5: 동기 guard는 기다리지 않고 같은 턴에서 fetch로 잇고, 비동기 guard는 기다린 뒤 guard.sync로 계정 세대를 다시 보고서야 보낸다', async () => {
  const {createMentorServer} = require('../src/solio-mentor.cjs');
  const seen = [];
  let flipped = false;
  const call = createMentorServer({baseUrl: 'https://example.test', getAccessToken: async () => 't',
    fetcher: async () => { seen.push(flipped); return {ok: true, status: 200, text: async () => '{"ok":true}'}; }});
  // 동기 guard가 참을 돌려준 바로 뒤의 마이크로태스크(계정 바뀜)보다 fetch가 먼저다
  await call('mentor-status', {}, () => { queueMicrotask(() => { flipped = true; }); return true; });
  assert.deepEqual(seen, [false], '동기 guard 뒤 await 없이 곧바로 fetch');
  // 비동기 guard가 참이어도 기다리는 사이 계정이 바뀌었으면(guard.sync가 거짓) 보내지 않는다
  let live = true;
  const g = async () => { await null; const ok = live; live = false; return ok; };
  g.sync = () => live;
  await assert.rejects(call('mentor-status', {}, g), {code: 'AUTH_CHANGED'});
  assert.equal(seen.length, 1, '보내지 않았다');
  const g2 = async () => { await null; return true; };
  g2.sync = () => true;
  await call('mentor-status', {}, g2);
  assert.equal(seen.length, 2);
  // 본체의 call()은 beforeFetch를 쓸 때 guard.sync(동기 계정 세대 확인)를 단다
  const srv = fakeServer();
  const orig = srv.call;
  let syncSeen = null;
  srv.call = async (fn, body, guard) => {
    if (fn === 'mentor-dispute') syncSeen = typeof guard?.sync === 'function' ? guard.sync : false;
    return orig(fn, body);
  };
  const h = host({server: srv});
  const id = (await h.svc.submitRequest(ACCOUNT, await agreedPayload(h.svc))).requestId;
  srv.rows.get(id).state = 'submitted';
  assert.equal((await h.svc.fetchFeedback(ACCOUNT, id)).ok, true);
  srv.failNext['mentor-dispute'] = 'NETWORK';
  assert.equal((await h.svc.disputeRequest(ACCOUNT, id, '계획서와 맞지 않습니다')).pending, true);
  await h.svc.reconcilePending(ACCOUNT);
  assert.equal(typeof syncSeen, 'function');
  assert.equal(syncSeen(), true);
  h.setLive({...ACCOUNT, sessionGeneration: 2});
  assert.equal(syncSeen(), false, '세대가 바뀌면 동기 확인이 거짓');
});

test('6차 CA3: 이의 다시 보내기 직전 장부 다시 읽기가 일시 오류면 disputePending을 지우지 않고 STORAGE로 돌려 다음 대조에서 다시 보낸다', async () => {
  const srv = fakeServer();
  const orig = srv.call;
  let breakRead = null;
  srv.call = async (fn, body, guard) => {
    if (fn === 'mentor-dispute' && breakRead) breakRead();
    if (typeof guard === 'function' && !(await guard())) throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED'});
    return orig(fn, body);
  };
  const {svc, userData} = host({server: srv});
  const id = (await svc.submitRequest(ACCOUNT, await agreedPayload(svc))).requestId;
  srv.rows.get(id).state = 'submitted';
  assert.equal((await svc.fetchFeedback(ACCOUNT, id)).ok, true);
  srv.failNext['mentor-dispute'] = 'NETWORK';
  assert.equal((await svc.disputeRequest(ACCOUNT, id, '계획서와 맞지 않습니다')).pending, true);
  const realRead = svc.store.read;
  breakRead = () => { svc.store.read = async () => { throw Object.assign(new Error('EBUSY'), {code: 'EBUSY'}); }; };
  srv.calls.length = 0;
  const out = await svc.reconcilePending(ACCOUNT);
  svc.store.read = realRead;
  breakRead = null;
  assert.ok(!srv.calls.some(([fn]) => fn === 'mentor-dispute') || !srv.rows.get(id).disputed, '보내지 않았다');
  assert.ok((out.results || []).some(r => r.requestId === id && r.code === 'STORAGE'), '일시 오류로 알린다');
  const row = readState(userData).requests[id];
  assert.equal(row.disputePending.reason, '계획서와 맞지 않습니다', '이의 글을 지우지 않는다');
  assert.equal(row.disputedAt, undefined);
  // 다음 대조에서 다시 보낸다
  await svc.reconcilePending(ACCOUNT);
  assert.equal(srv.rows.get(id).disputed, '계획서와 맞지 않습니다');
  assert.ok(readState(userData).requests[id].disputedAt);
});

// ───────────── 6차 검수: 익명화 · 원문 칸(desktop/renderer/solio-mentor-model.mjs) ─────────────
const kinds6 = text => A.anonymize({text}).detections.map(d => `${d.kind}:${d.original}`);
test('6차 GA6 · CA1: 숫자로 시작하는 상호는 가리고, 법인 표기 뒤 숫자 날짜 · 수량 낱말만 건너뛴다', () => {
  assert.deepEqual(kinds6('(주)11번가는 오픈마켓입니다'), ['company:(주)11번가']);
  assert.deepEqual(kinds6('㈜29CM 사업계획서'), ['company:㈜29CM']);
  assert.deepEqual(kinds6('주식회사 365플러스'), ['company:주식회사 365플러스']);
  assert.deepEqual(kinds6('주식회사 365커머스'), ['company:주식회사 365커머스']);
  assert.deepEqual(kinds6('한빛 주식회사 2026년도 사업계획서'), ['company:한빛 주식회사']);
  assert.doesNotMatch(A.anonymize({text: '(주)11번가는 오픈마켓입니다'}).packet, /11번가/);
});

test('6차 GA7 · GA8 · GA15: 영문 상호 안의 숫자 낱말은 받고 끝자리 연도 · 쌍점 칸 이름에서 멈추며, 긴 영문 상호도 통째로 가린다', () => {
  assert.deepEqual(kinds6('회사명: Studio 2000 Labs'), ['company:Studio 2000 Labs']);
  assert.deepEqual(kinds6('회사명: Hanbit Tech 2020년 설립'), ['company:Hanbit Tech']);
  assert.deepEqual(kinds6('회사명: Hanbit Tech 2020'), ['company:Hanbit Tech']);
  assert.deepEqual(kinds6('회사명: Pacific West Coast Supply Group CEO: Jane Doe'), ['company:Pacific West Coast Supply Group']);
  assert.deepEqual(kinds6('고객사: National Bank of New York Mellon Trust Company Asset Management Services'),
    ['client:National Bank of New York Mellon Trust Company Asset Management Services']);
  assert.doesNotMatch(A.anonymize({text: '고객사: National Bank of New York Mellon Trust Company Asset Management Services'}).packet, /Services|Mellon/);
});

test('6차 CA2: 이어 적은 이름 자리에 짧은 프로필 칸 이름이나 쌍점이 붙은 영문 낱말이 오면 사람으로 잡지 않고 멈춘다', () => {
  assert.deepEqual(kinds6('공동대표: 김민수 / 박지훈: 개발 총괄'), ['person:김민수', 'person:박지훈']);
  assert.deepEqual(kinds6('대표: 김민수 / 지분: 60%'), ['person:김민수']);
  assert.deepEqual(kinds6('대표자: 홍길동, 전공: 경영학'), ['person:홍길동']);
  assert.deepEqual(kinds6('대표자: 홍길동 / 지역: 서울'), ['person:홍길동']);
  assert.deepEqual(kinds6('대표자: Jane Doe / Phone Number: 010'), ['person:Jane Doe']);
  assert.deepEqual(kinds6('대표: Jane Doe, Email Address: none'), ['person:Jane Doe']);
});

test('6차 GA9 · GA16: 표식 없는 소제목은 첫 본문 줄을 지키고, 빈 줄이나 소제목처럼 보이지 않는 줄 다음의 소제목에서 끊는다', () => {
  assert.equal(A.originalSection('시장성\n\n수도권 초기 고객 확보\n\n재무 계획', '시장성'), '시장성\n\n수도권 초기 고객 확보');
  assert.equal(A.originalSection('시장성\n초기 고객: 수도권 소상공인\n재무 계획\n월 1억', '시장성'), '시장성\n초기 고객: 수도권 소상공인');
  assert.equal(A.originalSection('시장성\n수도권 초기 고객 확보\n\n재무 계획\n월 1억', '시장성'), '시장성\n수도권 초기 고객 확보');
  assert.equal(A.originalSection('시장성\n수도권 고객을 확보합니다.\n재무 계획\n월 1억입니다.', '시장성'), '시장성\n수도권 고객을 확보합니다.');
  assert.equal(A.originalSection('# 시장성\n\n수도권 초기 고객 확보\n# 재무 계획', '시장성'), '# 시장성\n\n수도권 초기 고객 확보');
});
