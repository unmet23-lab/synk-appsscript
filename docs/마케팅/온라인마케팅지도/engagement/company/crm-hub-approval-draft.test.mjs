import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { quoteBodyEnd, quoteFingerprint } from './inquiry-quote.mjs';
import { 묶기, 묶음열쇠, 시험묶음열쇠, 카드준비, 카드지문, 카드머리, 본문끝 } from '../../../../../tools/문의답장/핵심.mjs';

// 첫 화면 답장 칸에 들어가는 글(2026-12-25): 승인함에 같은 손님의 초안이 올라와 있으면 그 글과 제목, 없으면 미리 정해 둔 기본 답장.
// 카드는 PC의 답장 도구와 승인함 동기화 함수로 실제와 같게 만든다. 그쪽에서 카드 글이나 지문 식이 바뀌면 이 시험이 깨진다. 손님과 글은 모두 지어낸 것이다
const { 액션항목 } = createRequire(import.meta.url)('../../../../../tools/lib/워크스페이스승인동기.js');
const CONSENT = '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
const ACADEMY = '아카데미 · 한국어·AI 실무 교육', MARKETING = '마케팅 · 광고·브랜딩·자동화', RELEASE = '출시 소식 문의';
const BAKERY = 'made-up-bakery@example.test', SCHOOL = 'made-up-school@example.test';
const DRAFT = Object.freeze({
  language: 'ko', subject: '[SYNK] 직원 AI 교육 비용과 일정 답변드립니다',
  body: '안녕하세요.\n\n직원 열 분의 네 시간 교육은 80만원이고, 정하신 다음 주부터 시작할 수 있어요.\n\nSYNK 드림',
  korean: '', context: '직원 교육 비용과 시작할 수 있는 때를 물으셨어요.', check: ['교육 인원을 한 번 더 확인해 주세요.'],
});

// relay: 밖으로 나가지 않는 가짜 메일 중계를 켠다. 나간 메일은 f.mails에만 쌓이고, 같은 열쇠는 진짜 중계처럼 한 통만 나간다.
// f.lost: 중계의 답을 잃는다('send'는 보내기만, 'all'은 나갔는지 묻는 것까지). 그래도 메일은 나간다. f.state: 나갔는지 물으면 이대로 답한다. f.busy: 보내 달라는 요청만 바쁘다고 거절한다
async function fixture(t, { relay = false } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-first-draft-'));
  const f = { ms: Date.now(), forms: [], tokens: 0, mails: [] };
  const iso = (hours = 0) => new Date(f.ms + hours * 3600000).toISOString();
  const app = f.app = createCompanyApp({
    dataDir: directory, port: 0, allowTestHost: true, schedule: false, clock: () => iso(),
    websiteInquiryReader: {
      configured: () => true, verify: async () => ({ connected: true, verifiedAt: iso() }),
      readPage: async () => ({ items: structuredClone(f.forms), nextPageToken: null }), responseState: async () => 'present',
    },
    ...(relay ? { pulseMailFetch: async (_url, init) => {
      const mail = JSON.parse(String(init?.body || '{}'));
      if (mail.op === 'ping') return Response.json({ status: 'ok', version: 1, remaining: 50 });
      const known = f.mails.some(row => row.key === mail.key);
      if (mail.op === 'status') {
        if (f.lost === 'all') throw new Error('synthetic lost answer');
        return Response.json({ status: 'checked', state: f.state || (known ? 'sent' : 'none'), version: 1 });
      }
      if (f.busy) return Response.json({ ok: false, status: 'busy', code: 'lock', version: 1 });
      if (f.state === 'sending') return Response.json({ status: 'unknown', version: 1 });
      if (!known) f.mails.push(mail);
      if (f.lost) throw new Error('synthetic lost answer');
      return Response.json({ ok: true, status: known ? 'duplicate' : 'sent', version: 1 });
    } } : {}),
  });
  t.after(async () => { await app.stop(); assert.ok(basename(directory).startsWith('synk-first-draft-')); await rm(directory, { recursive: true, force: true }); });
  const base = 'http://127.0.0.1:' + (await app.start()).port;
  f.admin = app.store.createUser({ name: '합성 관리자', email: 'admin@first-draft.example.test', role: 'admin' });
  f.session = user => app.store.mint('session', user.id, { csrfToken: 'synthetic-csrf' }, 60);
  const mine = f.session(f.admin);
  f.call = async (path, body, cookie = mine) => {
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Cookie: 'synk_company_session=' + cookie, ...(body === undefined ? {} : { Origin: app.origin, 'X-CSRF-Token': 'synthetic-csrf', 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, data: await res.json() };
  };
  f.req = async (path, body) => {
    const { status, data } = await f.call(path, body);
    assert.equal(status, 200, `${path}: ${JSON.stringify(data)}`);
    return data;
  };
  f.iso = iso;
  // 시계를 1분씩 옮겨 접수, 카드 올리기, 그 뒤의 일이 차례대로 놓이게 한다
  const later = () => { f.ms += 60000; };
  f.receive = async (...forms) => {
    later();
    for (const { id, hoursAgo = 3, ...form } of forms) {
      const at = iso(-hoursAgo), next = { responseId: 'made-up-' + id, type: ACADEMY, consent: CONSENT, createdAt: at, submittedAt: at, ...form };
      f.forms = [...f.forms.filter(row => row.responseId !== next.responseId), next];
    }
    await f.req('/api/website-inquiries/collect', {});
    return f.inquiries();
  };
  f.inquiries = async () => (await f.req('/api/website-inquiries')).items;
  f.find = async text => { const row = (await f.inquiries()).find(entry => entry.message.includes(text)); assert.ok(row, '시험 전제: 문의가 들어왔다: ' + text); return row; };
  // PC가 올리는 카드 한 장. 답할 문의를 묶고, 초안을 검사하고, 지문을 재고, 서버에 올릴 꼴로 바꾸는 것까지 모두 PC 도구의 함수다
  f.card = async ({ email = BAKERY, draft = DRAFT, n = 1, status = 'pending', test: check = '', quote = null, rejected = null } = {}) => {
    later();
    const key = (check ? 시험묶음열쇠 : 묶음열쇠)(email), group = 묶기(await f.inquiries(), { 시험행: check, 거절된: rejected }).find(row => row.refId === key);
    assert.ok(group, '시험 전제: PC 도구가 답할 문의로 묶는다');
    const ready = 카드준비({ group, draft, now: f.ms });
    assert.equal(ready.ok, true, JSON.stringify(ready.problems));
    const { 제목, 요약 } = 카드머리({ group, draft: ready.draft, now: f.ms }), rowIds = group.rows.map(row => row.id);
    const print = 카드지문({ refId: group.refId, test: group.test, rowIds, subject: ready.draft.subject, body: ready.draft.body, n });
    const item = 액션항목({
      token: (++f.tokens).toString(16).padStart(10, '0'), kind: 'inquiry-reply', status, fingerprint: quote ? quoteFingerprint(print, quote) : print,
      displayText: quote ? ready.text.replace(본문끝, quoteBodyEnd) : ready.text, sentAt: iso(), okLabel: '이대로 보내기', noLabel: '보내지 않기',
      meta: { cardTitle: 제목, cardSummary: 요약, waitingDays: 0, ...(group.test ? { test: true } : {}), ...(quote ? { quote } : {}) },
    });
    return { item, rowIds };
  };
  f.sync = async (...items) => {
    later();
    const result = await f.req('/api/ops-approvals/sync', { version: 1, generatedAt: iso(), channel: 'workspace', items });
    assert.equal(result.stored, true, '시험 전제: 승인함이 카드를 받았다');
    return result;
  };
  // 고쳐서 보내기 창이 읽는 것, 답장 보내기, 승인함에 보이는 카드
  f.open = (item, cookie) => f.call(`/api/crm/reply-card?id=${encodeURIComponent(item.id)}&fingerprint=${encodeURIComponent(item.fingerprint)}`, undefined, cookie);
  f.send = (row, more = {}) => { later(); return f.call(`/api/website-inquiries/${encodeURIComponent(row.id)}/send-reply`, { confirmSend: true, subject: DRAFT.subject, body: EDITED, revision: row.revision, ...more }); };
  // 창이 하는 대로 보낸다: 열 때 받은 카드와 함께 답하는 문의들을 그대로 돌려준다
  f.answer = (opened, more = {}) => f.send(opened.inquiry, { card: opened.card, together: opened.together, ...more });
  f.shown = async item => (await f.req('/api/ops-approvals')).items.find(entry => entry.id === item.id);
  f.row = async id => (await f.inquiries()).find(entry => entry.id === id);
  f.checks = async row => (await f.req('/api/crm/urgent-queue')).items.find(entry => entry.id === 'crm-inq:' + row.id)?.draftChecks;
  // 첫 화면이 받는 문의 줄에서 답장 칸에 쓰는 것만
  f.reply = async row => {
    const item = (await f.req('/api/crm/urgent-queue')).items.find(entry => entry.id === 'crm-inq:' + row.id);
    assert.ok(item, '첫 화면에 그 문의가 있다');
    const { draftReply, draftSource, draftSubject, draftAt, draftCard, draftRows, draftSending } = item;
    return { draftReply, draftSource, draftSubject, draftAt, draftCard, draftRows, draftSending };
  };
  await f.req('/api/website-inquiries/configure', { enabled: true, revision: 0 });
  if (relay) for (const [path, body] of [['', { relayUrl: 'https://script.google.com/macros/s/AKfycb123456789012345678901234/exec' }], ['/ping', {}], ['', { enabled: true }]]) await f.req('/api/settings/pulse-mail' + path, body);
  return f;
}
// 초안의 값을 고친 답장
const EDITED = DRAFT.body.replace('80만원', '75만원');
const TWO = [{ id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용이 궁금합니다.', hoursAgo: 40 }, { id: 'b', email: BAKERY, type: MARKETING, message: '가게 소개 영상도 함께 맡기고 싶어요.', hoursAgo: 5 }];
const NONE = { draftSubject: undefined, draftAt: undefined, draftCard: undefined, draftRows: undefined, draftSending: undefined };
const seen = rows => rows.map(({ id, revision }) => ({ id, revision }));
const basic = row => ({ ...NONE, draftReply: row.replyDraft, draftSource: 'basic' });
const approval = (item, draft = DRAFT, others = null) => ({ draftReply: draft.body, draftSource: 'approval', draftSubject: draft.subject, draftAt: item.createdAt, draftCard: { id: item.id, fingerprint: item.fingerprint }, draftRows: others ? seen(others) : undefined, draftSending: undefined });

test('승인함에 같은 손님의 초안이 올라오면 첫 화면 답장 칸에 그 글과 제목이 들어가고, 초안이 없는 손님은 기본 답장이라고 알린다', async t => {
  const f = await fixture(t);
  await f.receive({ id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용과 시작할 수 있는 때가 궁금합니다.' }, { id: 'b', email: SCHOOL, message: '학교에서 한국어 수업을 열 수 있을까요?' });
  const bakery = await f.find('직원 열 명'), school = await f.find('학교에서');
  assert.ok(bakery.replyDraft && !bakery.replyDraft.includes('80만원'), '시험 전제: 접수 때 들어가는 글은 값이 없는 고정 글이다');
  assert.deepEqual(await f.reply(bakery), basic(bakery), '승인함이 비었을 때');
  const { item, rowIds } = await f.card();
  assert.deepEqual(rowIds, [bakery.id]);
  await f.sync(item);
  const before = structuredClone(f.app.store.get('opsApprovals', 'latest'));
  assert.deepEqual(await f.reply(bakery), approval(item));
  assert.deepEqual(await f.reply(school), basic(school), '다른 손님의 초안은 넣지 않는다');
  assert.deepEqual(f.app.store.get('opsApprovals', 'latest'), before, '승인함의 카드는 읽기만 한다');
  assert.equal((await f.find('직원 열 명')).replyDraft, bakery.replyDraft, '문의에 적힌 글도 그대로다');
  // 다시 쓴 카드(둘째 장)도 이어지고, 두 장이 함께 있으면 나중 것을 넣는다
  const again = { ...DRAFT, body: DRAFT.body.replace('80만원', '75만원') }, second = await f.card({ draft: again, n: 2 });
  await f.sync(item, second.item);
  assert.deepEqual(await f.reply(bakery), approval(second.item, again));
  // 승인해서 PC가 보내려는 동안에도 같은 글을 보이되, 곧 나갈 답장이라고 알린다(여기서 또 보내지 않게)
  await f.sync({ ...second.item, status: 'approved' });
  assert.deepEqual(await f.reply(bakery), { ...approval(second.item, again), draftSending: true });
  // 앞 카드를 승인해 두었는데 다시 쓴 카드가 또 올라왔으면, 글은 나중 것을 보이되 곧 나간다는 말은 남는다
  await f.sync({ ...item, status: 'approved' }, second.item);
  assert.deepEqual(await f.reply(bakery), { ...approval(second.item, again), draftSending: true });
});

test('한 손님의 여러 문의를 한 통으로 답하는 초안은 그 문의 모두에 들어가고, 사전예약만 남긴 글과 나중에 온 문의에는 들어가지 않는다', async t => {
  const f = await fixture(t);
  await f.receive(
    { id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용이 궁금합니다.', hoursAgo: 40 },
    { id: 'b', email: BAKERY.toUpperCase(), type: MARKETING, message: '가게 소개 영상도 함께 맡기고 싶어요.', hoursAgo: 5 },
    { id: 'c', email: BAKERY, type: RELEASE, message: '[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: app-reserve · 화면 언어 한국어', hoursAgo: 4 },
    { id: 'd', email: BAKERY, type: RELEASE, message: '[SYNK 사전예약]\n관심: 목록에 없는 값\n들어온 곳: app-reserve · 화면 언어 한국어', hoursAgo: 4 },
  );
  const [course, film, listed] = [await f.find('직원 열 명'), await f.find('가게 소개 영상'), await f.find('목록에 없는 값')];
  const { item, rowIds } = await f.card();
  assert.deepEqual([...rowIds].sort(), [course.id, film.id].sort(), '시험 전제: PC 도구는 사전예약 두 건을 빼고 묶는다');
  await f.sync(item);
  assert.deepEqual(await f.reply(course), approval(item, DRAFT, [film]), '한 통이 함께 답하는 다른 문의도 싣는다');
  assert.deepEqual(await f.reply(film), approval(item, DRAFT, [course]));
  assert.deepEqual(await f.reply(listed), basic(listed));
  await f.receive({ id: 'e', email: BAKERY, message: '교육 장소도 알려 주세요.', hoursAgo: 0 });
  const place = await f.find('교육 장소도');
  assert.deepEqual(await f.reply(course), approval(item, DRAFT, [film]), '새 초안이 올 때까지 앞 문의의 초안은 남는다');
  assert.deepEqual(await f.reply(place), basic(place), '카드 뒤에 온 문의에는 앞 초안을 넣지 않는다');
});

test('거절했거나 끝난 카드, 시험 카드, 글이 달라진 카드와 문의에는 승인함 초안을 넣지 않는다', async t => {
  const f = await fixture(t);
  await f.receive({ id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용이 궁금합니다.', hoursAgo: 40 }, { id: 'b', email: BAKERY, type: MARKETING, message: '가게 소개 영상도 함께 맡기고 싶어요.' },
    { id: 'test', email: SCHOOL, message: '[SYNK 기능 점검 · 실제 문의 아님]\n교육 비용이 궁금합니다.' }, { id: 'c', email: SCHOOL, message: '학교에서 한국어 수업을 열 수 있을까요?' });
  const course = await f.find('직원 열 명'), film = await f.find('가게 소개 영상'), school = await f.find('학교에서'), check = await f.find('기능 점검');
  const { item } = await f.card();
  const unused = async why => assert.deepEqual(await f.reply(course), basic(course), why);
  for (const status of ['rejected', 'executing_reject', 'done', 'done_rejected', 'failed', 'needs_reconciliation', 'superseded']) { await f.sync({ ...item, status }); await unused(status); }
  await f.sync({ ...item, detail: item.detail.replace('80만원', '8만원') });
  await unused('카드 글이 지문과 다르다');
  await f.sync({ ...item, createdAt: '' });
  await unused('올린 때를 모르는 카드');
  await f.sync((await f.card({ email: SCHOOL, test: check.id })).item);
  assert.deepEqual(await f.reply(school), basic(school), '우리 시험 카드');
  // 첫 화면이나 승인함에서 「보내지 않기」를 누른 카드는 PC가 받아 가기 전부터 쓰지 않는다
  await f.sync(item);
  assert.deepEqual(await f.reply(course), approval(item, DRAFT, [film]));
  await f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'reject' });
  await unused('방금 거절한 카드');
  // 카드를 올린 뒤 손님이 글을 고쳤거나, 함께 답할 문의 하나를 먼저 끝냈으면 옛 초안을 넣지 않는다
  const next = (await f.card({ n: 2 })).item;
  await f.sync(next);
  assert.deepEqual(await f.reply(course), approval(next, DRAFT, [film]));
  f.app.websiteInquiries.update(f.admin, film.id, { revision: film.revision, status: 'replied' });
  await unused('함께 답할 문의 하나가 끝났다');
  const alone = (await f.card({ n: 3 })).item;
  await f.sync(alone);
  assert.deepEqual(await f.reply(course), approval(alone));
  await f.receive({ id: 'a', email: BAKERY, message: '직원 스무 명의 AI 교육 비용이 궁금합니다.', createdAt: course.createdAt, submittedAt: f.iso(0.05) });
  const edited = await f.find('직원 스무 명');
  assert.equal(edited.id, course.id, '시험 전제: 같은 문의의 글이 바뀌었다');
  assert.deepEqual(await f.reply(edited), basic(edited), '손님이 글을 고쳤다');
});

test('사람이 고쳐 저장한 답장이 있으면 승인함 초안보다 먼저 보이고, 고정 글을 그대로 저장한 것은 고친 답장으로 보지 않는다', async t => {
  const f = await fixture(t);
  await f.receive({ id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용이 궁금합니다.' });
  let course = await f.find('직원 열 명');
  const { item } = await f.card(), save = replyDraft => { course = f.app.websiteInquiries.update(f.admin, course.id, { revision: course.revision, replyDraft }).item; };
  save(course.replyDraft);
  assert.deepEqual(await f.reply(course), basic(course), '손대지 않고 저장한 고정 글');
  await f.sync(item);
  assert.deepEqual(await f.reply(course), approval(item));
  save('안녕하세요. 전화로 말씀드린 대로 다음 주에 뵐게요.');
  const saved = { ...NONE, draftReply: '안녕하세요. 전화로 말씀드린 대로 다음 주에 뵐게요.', draftSource: 'saved' };
  assert.deepEqual(await f.reply(course), saved);
  // PC 도구는 저장해 둔 글이 있어도 승인한 카드를 보낸다. 저장한 글을 보이더라도 곧 나갈 답장이 있다고 알린다
  await f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'approve' });
  assert.deepEqual(await f.reply(course), { ...saved, draftAt: item.createdAt, draftSending: true });
});

test('견적 카드는 금액과 PDF를 승인함에서 확인해야 나가므로 본문을 옮기지 않고, 견적 답장이 승인함에 있다고 알린다', async t => {
  const f = await fixture(t);
  await f.receive({ id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용이 궁금합니다.' });
  const course = await f.find('직원 열 명'), draft = { ...DRAFT, body: '안녕하세요.\n\n견적서를 함께 보내 드려요.\n\nSYNK 드림' };
  const quote = { v: 1, number: 'SQ-0123456789AB', date: '2026-12-25', lang: 'ko', binding: 'a'.repeat(64), lines: [{ kind: 'name', qty: 3, people: 0, minutes: 0, amount: 30000 }] };
  const { item } = await f.card({ draft, quote });
  assert.match(item.fingerprint, /^iq4:/, '시험 전제: 견적 카드의 지문');
  await f.sync(item);
  assert.deepEqual(await f.reply(course), { ...basic(course), draftSource: 'quote', draftAt: item.createdAt });
});

test('승인함 자료를 읽지 못해도 첫 화면은 기본 답장으로 열리고 운영 기록에는 오류 이름만 한 줄 남는다', async t => {
  const f = await fixture(t);
  await f.receive({ id: 'a', email: BAKERY, message: '직원 열 명의 AI 교육 비용이 궁금합니다.' });
  const course = await f.find('직원 열 명'), { item } = await f.card(), lines = [];
  await f.sync(item);
  t.mock.method(console, 'error', (...args) => { lines.push(args.map(String).join(' ')); });
  const get = f.app.store.get.bind(f.app.store);
  t.mock.method(f.app.store, 'get', (kind, ...rest) => {
    if (kind === 'opsApprovals') throw Object.assign(new Error('읽기 실패 ' + BAKERY), { code: 'EIO' });
    return get(kind, ...rest);
  });
  assert.deepEqual(await f.reply(course), basic(course));
  assert.deepEqual(lines.filter(line => line.includes('APPROVAL_DRAFT')), ['SYNK_CRM_URGENT_APPROVAL_DRAFT_FAILED EIO']);
  assert.equal(lines.some(line => line.includes(BAKERY)), false);
});

test('초안을 쓸 때 찾아 둔 확인할 것은 첫 화면과 고쳐서 보내기 창에 그대로 오고, 그 창은 관리자가 아직 보내지 않은 초안으로만 연다', async t => {
  const f = await fixture(t);
  await f.receive(...TWO);
  const course = await f.find('직원 열 명'), film = await f.find('가게 소개 영상');
  const check = ['초안에 적힌 80만원은 정해 둔 값에 없어요. 다시 확인해 주세요.', '교육 인원을 한 번 더 확인해 주세요.'];
  const { item } = await f.card({ draft: { ...DRAFT, check } });
  assert.equal(await f.checks(course), undefined, '카드가 없을 때');
  await f.sync(item);
  for (const row of [course, film]) assert.deepEqual(await f.checks(row), check);
  const { status, data } = await f.open(item);
  assert.equal(status, 200, JSON.stringify(data));
  assert.deepEqual([data.inquiry.id, data.inquiry.email, data.inquiry.revision], [film.id, BAKERY, film.revision], '나중에 온 문의로 보낸다');
  assert.deepEqual([data.subject, data.body, data.checks], [DRAFT.subject, DRAFT.body, check]);
  assert.deepEqual([data.card, data.together], [{ id: item.id, fingerprint: item.fingerprint }, seen([course])], '보낼 때 돌려줄 카드와 함께 답하는 문의');
  const refused = async (why, card, code, wanted = 409, cookie) => { const got = await f.open(card, cookie); assert.deepEqual([got.status, got.data.code], [wanted, code], why); };
  await refused('화면이 옛 카드를 보고 있다', { ...item, fingerprint: item.fingerprint.slice(0, -1) + (item.fingerprint.endsWith('0') ? '1' : '0') }, 'SYNK_REPLY_CARD_CHANGED');
  await refused('관리자가 아니다', item, undefined, 403, f.session(f.app.store.createUser({ name: '합성 직원', email: 'member@first-draft.example.test', role: 'member' })));
  const { decision } = await f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'approve' });
  await refused('승인해 곧 나갈 답장이다', item, 'SYNK_REPLY_CARD_SENDING');
  await f.req('/api/ops-approvals/cancel', { id: item.id, decisionId: decision.decisionId });
  assert.equal((await f.open(item)).status, 200, '결정을 되돌리면 다시 열린다');
  // 확인할 것이 없는 초안
  const clean = (await f.card({ draft: { ...DRAFT, check: [] }, n: 2 })).item;
  await f.sync(clean);
  assert.equal(await f.checks(film), undefined);
  assert.deepEqual((await f.open(clean)).data.checks, []);
  await f.receive({ ...TWO[1], message: '가게 소개 영상을 두 편 맡기고 싶어요.', submittedAt: f.iso(0.05) });
  await refused('손님이 글을 고쳤다', clean, 'SYNK_REPLY_CARD_CHANGED');
});

test('고쳐서 보내기는 답장과 같은 말로 온 문의로 연다. 캐스팅북이 넣어 준 영어 문장이 가장 나중에 왔어도 보내기가 멈추지 않는다', async t => {
  const f = await fixture(t, { relay: true });
  const casting = 'Hello, I am reaching out via the SYNK PULSE Casting Book.\n\nTo discuss: media channels and duration, category exclusivity, photo and video quantity';
  await f.receive(...TWO, { id: 'c', email: BAKERY, type: MARKETING, message: casting, hoursAgo: 1 });
  const film = await f.find('가게 소개 영상'), english = await f.find('Casting Book');
  const { item, rowIds } = await f.card();
  assert.equal(rowIds.length, 3, '시험 전제: 세 건을 한 통으로 답한다');
  await f.sync(item);
  const { data } = await f.open(item);
  assert.deepEqual([data.inquiry.id, data.together.map(row => row.id).sort()], [film.id, rowIds.filter(id => id !== film.id).sort()]);
  const wrong = await f.send(english);
  assert.equal(wrong.status, 502);
  assert.match(wrong.data.error || wrong.data.message, /문의하신 분이 쓴 말과 답장 글의 말이 달라 보내지 않았어요/);
  assert.equal(f.mails.length, 0);
  assert.equal((await f.shown(item)).pendingDecision, null, '보내지 못했으면 초안은 승인함에 그대로 남는다');
  // 가장 나중 문의에 따로 적어 둔 답장이 있으면 그 글을 덮지 않게 다른 문의로 연다
  f.app.websiteInquiries.update(f.admin, film.id, { revision: film.revision, replyDraft: '영상은 다음 주에 따로 말씀드릴게요.' });
  assert.equal((await f.open(item)).data.inquiry.id, (await f.find('직원 열 명')).id);
});

test('승인함 초안을 고쳐서 보내면 그 글이 바로 나가고 함께 답한 문의도 답변 완료가 되며, 승인함의 초안은 직접 보냄으로 닫혀 다시 나가지 않는다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO);
  const course = await f.find('직원 열 명'), film = await f.find('가게 소개 영상'), { item } = await f.card();
  await f.sync(item);
  const { status, data } = await f.answer((await f.open(item)).data);
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.message, '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요. 함께 답한 다른 문의 1건도 답변 완료로 바꿨어요.');
  assert.deepEqual(f.mails.map(mail => [mail.to, mail.subject, mail.body]), [[BAKERY, DRAFT.subject, EDITED]], '한 통만, 고친 글로 나간다');
  const meta = (await f.req('/api/crm/inquiry-meta')).byId;
  for (const { id } of [course, film]) {
    const row = await f.row(id);
    assert.deepEqual([row.status, row.replyDraft], ['replied', EDITED]);
    assert.ok(meta[id]?.replySentAt, '발송 기록도 남는다');
  }
  const shown = await f.shown(item);
  assert.deepEqual([shown.sentByHand, shown.pendingDecision.decision, shown.pendingDecision.canCancel], [true, 'reject', false]);
  assert.ok(shown.detail.includes('80만원'), '처음 초안은 그대로 남는다');
  const undo = await f.call('/api/ops-approvals/cancel', { id: item.id, decisionId: shown.pendingDecision.decisionId });
  assert.deepEqual([undo.status, undo.data.code], [409, 'SYNK_OPS_SENT_BY_HAND']);
  const { pendingDecisions: [told, ...rest] } = await f.sync(item);
  assert.deepEqual([rest.length, told.id, told.decision, told.feedback], [0, item.id, 'reject', '직접 보냄'], 'PC는 거절과 까닭을 받는다');
  assert.equal(f.mails.length, 1);
});

test('함께 답한다고 고르지 않은 문의는 남고, 따로 적어 둔 답장이 있는 문의도 덮지 않는다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO);
  const course = await f.find('직원 열 명'), film = await f.find('가게 소개 영상'), { item } = await f.card();
  await f.sync(item);
  assert.equal((await f.answer((await f.open(item)).data, { together: undefined })).data.message, '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요.');
  assert.deepEqual([(await f.row(film.id)).status, (await f.row(course.id)).status], ['replied', course.status]);
  assert.equal((await f.shown(item)).sentByHand, true);
  assert.deepEqual(await f.reply(course), basic(course), '남은 문의는 새 초안을 기다린다');
  const other = await fixture(t, { relay: true });
  await other.receive(...TWO);
  const kept = await other.find('직원 열 명'), sent = await other.find('가게 소개 영상'), own = '교육 일정은 전화로 말씀드릴게요.', card = (await other.card()).item;
  other.app.websiteInquiries.update(other.admin, kept.id, { revision: kept.revision, replyDraft: own });
  await other.sync(card);
  const opened = (await other.open(card)).data;
  assert.equal(opened.inquiry.id, sent.id);
  const { data } = await other.answer(opened);
  assert.match(data.message, /함께 답한 다른 문의 1건 가운데 1건은 그사이 바뀌었거나 따로 적어 둔 답장이 있어 그대로 두었어요\.$/);
  const row = await other.row(kept.id);
  assert.notEqual(row.status, 'replied');
  assert.equal(row.replyDraft, own);
});

test('보내기 창을 열어 둔 사이 같은 손님의 새 문의와 새 초안이 와도 창에 보인 문의만 답변 완료가 되고, 새 초안과 그 승인은 남는다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO);
  const first = (await f.card()).item;
  await f.sync(first);
  const opened = (await f.open(first)).data;
  await f.receive({ id: 'c', email: BAKERY, message: '교육 장소도 알려 주세요.', hoursAgo: 0 });
  const place = await f.find('교육 장소도'), { item, rowIds } = await f.card({ draft: { ...DRAFT, body: DRAFT.body.replace('SYNK 드림', '장소는 가게로 찾아갈게요.\n\nSYNK 드림') }, n: 2 });
  assert.equal(rowIds.length, 3, '시험 전제: 새 초안은 세 건에 답한다');
  await f.sync(item);
  const { decision } = await f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'approve' });
  const { status, data } = await f.answer(opened);
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.message, '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요. 함께 답한 다른 문의 1건도 답변 완료로 바꿨어요. 이 분의 다른 문의 1건은 답하지 않은 채 남아 있어요.');
  assert.deepEqual([(await f.find('직원 열 명')).status, (await f.find('가게 소개 영상')).status, (await f.row(place.id)).status], ['replied', 'replied', place.status]);
  const shown = await f.shown(item);
  assert.deepEqual([shown.sentByHand, shown.pendingDecision.decisionId, shown.pendingDecision.decision], [undefined, decision.decisionId, 'approve'], '답하지 않은 문의가 든 새 초안과 그 승인은 말없이 닫지 않는다');
});

test('보내기 창을 열어 둔 사이 함께 답할 문의 하나가 끝났어도 나머지는 답변 완료가 되고, 그대로 둔 문의가 있다고 알리며 초안을 닫는다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO, { id: 'c', email: BAKERY, message: '교육 장소도 알려 주세요.', hoursAgo: 20 });
  const { item } = await f.card();
  await f.sync(item);
  const opened = (await f.open(item)).data, [done, open] = [await f.find('직원 열 명'), await f.find('교육 장소도')];
  assert.equal(opened.together.length, 2);
  f.app.websiteInquiries.update(f.admin, done.id, { revision: done.revision, status: 'replied' });
  const { data } = await f.answer(opened);
  assert.match(data.message, /함께 답한 다른 문의 2건 가운데 1건은 그사이 바뀌었거나 따로 적어 둔 답장이 있어 그대로 두었어요\.$/);
  assert.deepEqual([(await f.row(done.id)).replyDraft, (await f.row(open.id)).replyDraft, (await f.row(open.id)).status], [done.replyDraft, EDITED, 'replied']);
  assert.equal((await f.shown(item)).sentByHand, true);
});

test('보내기 창을 열어 둔 사이 함께 답할 문의에 자동 답장이 나갔으면 같은 손님께 한 통을 더 보내지 않는다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO);
  const { item } = await f.card();
  await f.sync(item);
  const opened = (await f.open(item)).data, other = await f.row(opened.together[0].id);
  assert.equal((await f.send(other, { body: DRAFT.body, expectSent: { [other.id]: null, [opened.inquiry.id]: null } })).status, 200, '시험 전제: PC가 다른 문의에 먼저 답했다');
  const { status, data } = await f.answer(opened);
  assert.deepEqual([status, data.code, f.mails.length], [409, 'SYNK_INQUIRY_SENT_MEANWHILE', 1]);
});

test('창이 돌려주는 카드와 문의 목록의 꼴이 틀리면 보내지 않고, 제목과 글은 메일 중계가 받는 꼴로 맞춰 보낸다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(TWO[0]);
  const row = await f.find('직원 열 명');
  for (const wrong of [{ card: 'a' }, { card: { id: 'a' } }, { card: { id: 'a', fingerprint: 1 } }, { together: true }, { together: [row.id] }, { together: [{ id: 'a b', revision: 1 }] }, { together: [{ id: row.id, revision: -1 }] }]) {
    const { status, data } = await f.send(row, wrong);
    assert.deepEqual([status, data.code], [400, 'SYNK_INQUIRY_BAD_TOGETHER'], JSON.stringify(wrong));
  }
  const long = await f.send(row, { body: '가'.repeat(4001) }), title = await f.send(row, { subject: '교육 안내 ' + '가'.repeat(150) });
  assert.deepEqual([long.status, long.data.error || long.data.message], [400, '답장 글은 4,000자 안으로 줄여 주세요.']);
  assert.deepEqual([title.status, title.data.error || title.data.message], [400, '메일 제목은 150자 안으로 줄여 주세요.']);
  assert.equal(f.mails.length, 0);
  assert.equal((await f.send(row, { subject: '직원 교육 비용 안내드려요', body: '안녕하세요.\r\n\r\n인원\t열 명\v값\t75만원\u2029\u2028SYNK 드림' })).status, 200);
  assert.deepEqual([f.mails[0].subject, f.mails[0].body], ['[SYNK] 직원 교육 비용 안내드려요', '안녕하세요.\n\n인원 열 명\n값 75만원\n\nSYNK 드림']);
});

test('메일은 나갔는데 중계의 답을 잃으면 나갔는지 물어 마무리하고, 끝내 모르면 같은 글로만 다시 보내게 해 손님이 두 통을 받지 않는다', async t => {
  const start = async () => {
    const f = await fixture(t, { relay: true });
    await f.receive(TWO[0]);
    const row = await f.find('직원 열 명'), { item } = await f.card();
    await f.sync(item);
    // 승인한 처음 초안을 PC가 보낸다
    return { f, row, item, pc: async () => f.send(await f.row(row.id), { body: DRAFT.body, expectSent: { [row.id]: null } }), marked: () => f.app.store.get('crmInquiryMeta', row.id)?.replyUnsure };
  };
  {
    const { f, row, item } = await start();
    f.lost = 'send';
    assert.equal((await f.send(row)).status, 200, '물어보니 나갔다');
    assert.deepEqual([(await f.row(row.id)).status, (await f.shown(item)).sentByHand, f.mails.length], ['replied', true, 1]);
  }
  {
    const { f, row, item, marked } = await start();
    f.lost = 'all';
    const { status, data } = await f.send(row);
    assert.equal(status, 502);
    assert.match(data.error || data.message, /글을 고치지 말고 그대로 한 번 더 눌러 주세요/);
    assert.ok(marked() && !JSON.stringify(marked()).includes('75만원'), '글은 남기지 않고 열쇠와 때, 제목, 물음의 지문만 남긴다');
    const other = await f.send(row, { body: EDITED + ' ' + '덧붙인 말이에요.' });
    assert.deepEqual([other.status, other.data.code], [409, 'SYNK_INQUIRY_SENT_UNREADABLE'], '아직 모르는 동안 다른 글은 보내지 않는다');
    f.lost = '';
    assert.equal((await f.send(row)).status, 200, '같은 글은 다시 눌러도 된다');
    assert.deepEqual([(await f.row(row.id)).status, (await f.shown(item)).sentByHand, f.mails.length, marked()], ['replied', true, 1, undefined]);
  }
  {
    const { f, row, pc, marked } = await start();
    f.lost = 'all';
    await f.send(row);
    assert.deepEqual([(await pc()).data.relayOff, f.mails.length], [true, 1], 'PC는 중계가 꺼졌을 때처럼 나중에 다시 한다');
    f.lost = '';
    const { status, data } = await pc();
    assert.deepEqual([status, data.code], [409, 'SYNK_INQUIRY_SENT_MEANWHILE'], '고친 글이 이미 나갔으니 처음 초안은 보내지 않는다');
    const meta = f.app.store.get('crmInquiryMeta', row.id);
    assert.deepEqual([(await f.row(row.id)).status, f.mails.length, meta.replyDelivery, marked()], ['replied', 1, 'relay', undefined]);
    assert.ok(meta.replySentAt);
  }
  {
    const { f, row, marked } = await start();
    f.lost = 'all';
    await f.send(row);
    f.lost = '';
    f.mails.length = 0;
    assert.equal((await f.send(row, { body: EDITED + ' 고맙습니다.' })).status, 200, '나가지 않은 것이 확인되면 고친 글을 보낸다');
    assert.deepEqual([f.mails.length, marked()], [1, undefined]);
  }
  {
    const { f, row } = await start();
    f.state = 'sending';
    const { status, data } = await f.send(row), again = { body: EDITED + ' 고맙습니다.' };
    assert.equal(status, 502);
    assert.match(data.error || data.message, /보낸 편지함을 확인해 주세요/);
    f.state = '';
    assert.equal(f.mails.length, 0);
    const probe = async () => { f.state = 'sending'; const got = await f.send(row, again); f.state = ''; return got; };
    assert.equal((await probe()).data.code, 'SYNK_INQUIRY_SENT_UNREADABLE', '10분 안에는 기다린다');
    f.ms += 11 * 60000;
    assert.notEqual((await probe()).data.code, 'SYNK_INQUIRY_SENT_UNREADABLE', '보낸 편지함을 보고 온 담당자는 다시 보낼 수 있다');
  }
  {
    // 함께 답한 문의에도 같은 표시가 남아, 나간 것으로 밝혀지면 함께 답변 완료가 된다. 「함께 답변 완료」를 끄고 다시 누르면 그 문의의 표시는 지운다
    const f = await fixture(t, { relay: true });
    await f.receive(...TWO);
    const { item } = await f.card();
    await f.sync(item);
    const opened = (await f.open(item)).data, ids = [opened.inquiry.id, opened.together[0].id], marks = () => ids.map(id => Boolean(f.app.store.get('crmInquiryMeta', id)?.replyUnsure));
    f.lost = 'all';
    for (const [more, want] of [[{}, [true, true]], [{ together: undefined }, [true, false]], [{}, [true, true]]]) {
      assert.equal((await f.answer(opened, more)).status, 502);
      assert.deepEqual(marks(), want);
    }
    f.lost = '';
    assert.equal((await f.send(await f.row(ids[0]), { body: DRAFT.body })).data.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
    assert.deepEqual([(await f.row(ids[0])).status, (await f.row(ids[1])).status, f.mails.length, ...marks()], ['replied', 'replied', 1, false, false], '같은 문의에 두 번 답하지 않는다');
  }
  {
    // 모르는 사이 손님이 고쳐 물은 문의는 나간 메일이 답한 물음이 아니다. 발송 기록만 남고 답할 문의로 남는다. 담당자가 답 칸만 고친 문의는 함께 답변 완료가 된다
    const f = await fixture(t, { relay: true });
    await f.receive(...TWO);
    const { item } = await f.card();
    await f.sync(item);
    const opened = (await f.open(item)).data, main = opened.inquiry, asked = await f.row(opened.together[0].id), form = TWO.find(row => row.message === asked.message);
    f.lost = 'all';
    assert.equal((await f.answer(opened)).status, 502);
    f.lost = '';
    await f.receive({ ...form, message: form.message + ' 두 번째 지점도 함께 받을 수 있을까요?', submittedAt: f.iso() });
    await f.req(`/api/website-inquiries/${encodeURIComponent(main.id)}`, { revision: main.revision, status: 'reviewing' });
    assert.equal((await f.send(await f.row(main.id), { body: DRAFT.body })).data.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
    assert.deepEqual([(await f.row(main.id)).status, (await f.row(asked.id)).status, f.mails.length], ['replied', 'new', 1]);
    assert.ok(f.app.store.get('crmInquiryMeta', asked.id).replySentAt, '고친 문의에도 앞서 메일이 나간 기록은 남는다');
  }
  for (const status of ['pending', 'executing']) {
    // 승인하신 초안을 PC가 한 통으로 보낸 때도 그 카드가 함께 답하는 문의에 표시가 남는다. PC가 다시 확인하기 전에 다른 문의에 직접 답해도 두 통이 되지 않는다
    const f = await fixture(t, { relay: true });
    await f.receive(...TWO);
    const { item, rowIds } = await f.card({ status });
    await f.sync(item);
    f.lost = 'all';
    assert.equal((await f.send(await f.row(rowIds[0]), { body: DRAFT.body, expectSent: Object.fromEntries(rowIds.map(id => [id, null])) })).status, 502);
    f.lost = '';
    assert.equal((await f.send(await f.row(rowIds[1]))).data.code, 'SYNK_INQUIRY_SENT_MEANWHILE');
    assert.deepEqual([...await Promise.all(rowIds.map(async id => (await f.row(id)).status)), f.mails.length], ['replied', 'replied', 1]);
  }
});

test('메일은 나가고 브라우저의 답만 끊겨 그대로 한 번 더 누르면 이미 나갔다고 알린다. 글을 고쳐 누른 것은 보내지 않고 새로 열게 한다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO);
  const { item } = await f.card();
  await f.sync(item);
  const opened = (await f.open(item)).data;
  assert.equal((await f.answer(opened)).status, 200);
  const { status, data } = await f.answer(opened);
  assert.deepEqual([status, data.ok, data.message, f.mails.length], [200, true, '앞서 누르신 답장이 이미 나갔어요. 한 통 더 보내지 않았어요.', 1]);
  const other = await f.answer(opened, { body: EDITED + ' 고맙습니다.' });
  assert.deepEqual([other.status, f.mails.length], [409, 1]);
  // 이미 답한 문의를 새로 열어 똑같은 글을 한 통 더 보내려 하면 중계는 보내지 않는다. 보냈다고 하지 않고, 고친 글은 정말 한 통 더 나간다
  const fresh = await f.row(opened.inquiry.id), same = await f.send(fresh);
  assert.deepEqual([same.status, same.data.code, f.mails.length], [409, 'SYNK_INQUIRY_SAME_REPLY', 1]);
  assert.deepEqual([(await f.send(fresh, { body: EDITED + ' 다시 보내 드려요.' })).status, f.mails.length], [200, 2]);
});

test('승인해 둔 초안도 PC가 받아 가기 전에 직접 보냈으면 다시 나가지 않게 바꾸고, PC가 받아 간 결정과 PC가 보낸 답장, 중계가 꺼진 때에는 카드를 건드리지 않는다', async t => {
  const start = async options => {
    const f = await fixture(t, options);
    await f.receive(TWO[0]);
    const row = await f.find('직원 열 명'), { item } = await f.card();
    await f.sync(item);
    return { f, row, item, approve: () => f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'approve' }) };
  };
  {
    const { f, row, item, approve } = await start({ relay: true }), { decision } = await approve();
    assert.equal((await f.send(row)).data.ok, true);
    const { pendingDecisions } = await f.sync(item);
    assert.deepEqual(pendingDecisions.map(d => [d.decision, d.feedback]), [['reject', '직접 보냄']]);
    assert.notEqual(pendingDecisions[0].decisionId, decision.decisionId);
  }
  {
    const { f, row, item, approve } = await start({ relay: true }), { decision } = await approve();
    const { pendingDecisions } = await f.sync(item);
    assert.equal(pendingDecisions[0].decisionId, decision.decisionId, '시험 전제: PC가 승인을 받아 갔다');
    assert.equal((await f.send(row)).data.ok, true);
    const shown = await f.shown(item);
    assert.deepEqual([shown.sentByHand, shown.pendingDecision.decisionId, shown.pendingDecision.decision], [undefined, decision.decisionId, 'approve'], 'PC가 발송 기록을 보고 스스로 멈춘다');
  }
  {
    const { f, row, item } = await start({ relay: true });
    assert.equal((await f.send(row, { expectSent: { [row.id]: null } })).data.ok, true, 'PC 도구의 보내기');
    assert.deepEqual([(await f.shown(item)).sentByHand, (await f.shown(item)).pendingDecision], [undefined, null]);
  }
  {
    const { f, row, item } = await start();
    const { data } = await f.send(row);
    assert.deepEqual([data.ok, data.relayOff], [false, true]);
    assert.deepEqual([(await f.shown(item)).sentByHand, (await f.shown(item)).pendingDecision], [undefined, null], '메일이 나가지 않았다');
  }
});

test('승인함을 닫지 못해도 직접 보낸 답장은 보낸 것으로 끝나고 운영 기록에 오류 이름만 남는다', async t => {
  const f = await fixture(t, { relay: true }), lines = [];
  await f.receive(TWO[0]);
  const row = await f.find('직원 열 명'), { item } = await f.card();
  await f.sync(item);
  t.mock.method(console, 'error', (...args) => { lines.push(args.map(String).join(' ')); });
  const put = f.app.store.put.bind(f.app.store);
  t.mock.method(f.app.store, 'put', (kind, ...rest) => {
    if (kind === 'opsApprovalDecisions') throw Object.assign(new Error('쓰기 실패 ' + BAKERY), { code: 'EIO' });
    return put(kind, ...rest);
  });
  const { status, data } = await f.send(row);
  assert.deepEqual([status, data.ok], [200, true], JSON.stringify(data));
  assert.equal((await f.row(row.id)).status, 'replied');
  assert.deepEqual(lines.filter(line => line.includes('REPLY_CARD')), ['SYNK_CRM_REPLY_CARD_CLOSE_FAILED EIO']);
  assert.equal(lines.some(line => line.includes(BAKERY)), false);
});

test('12-26 이대로 보내기: 고치지 않은 초안도 서버가 바로 보내고, 카드를 닫아 PC에 넘길 승인이 남지 않는다', async t => {
  const press = async (f, item) => {
    const opened = await f.open(item);
    if (opened.status !== 200) return opened;
    return f.answer(opened.data, { subject: opened.data.subject, body: opened.data.body, asIs: true });
  };
  {
    const f = await fixture(t, { relay: true });
    await f.receive(...TWO);
    const { item } = await f.card();
    await f.sync(item);
    const first = await press(f, item);
    assert.deepEqual([first.status, first.data.ok, first.data.relayOff, f.mails.length], [200, true, false, 1], JSON.stringify(first.data));
    assert.deepEqual((await f.inquiries()).filter(r => r.email === BAKERY).map(r => r.status), ['replied', 'replied']);
    // 한 번 더 누르면 서버가 막는다
    const again = await press(f, item);
    assert.deepEqual([again.status, again.data.code, f.mails.length], [409, 'SYNK_REPLY_CARD_CHANGED', 1]);
    // 낡은 화면에서 예전처럼 승인을 남기려 해도 PC가 받을 승인은 없다
    assert.equal((await f.call('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'approve' })).status, 409);
    const { pendingDecisions } = await f.sync(item);
    assert.deepEqual(pendingDecisions.map(d => [d.decision, d.feedback]), [['reject', '직접 보냄']]);
    assert.equal((await f.shown(item)).sentByHand, true);
  }
  {
    // 중계의 답을 끝내 잃었다: 그대로 한 번 더 누르면 같은 열쇠라 한 통이다
    const f = await fixture(t, { relay: true });
    await f.receive(TWO[0]);
    const { item } = await f.card();
    await f.sync(item);
    f.lost = 'all';
    const lost = await press(f, item);
    assert.deepEqual([lost.status, f.mails.length], [502, 1]); assert.match(lost.data.error || lost.data.message, /그대로 한 번 더 눌러 주세요/);
    assert.deepEqual((await f.sync(item)).pendingDecisions, [], '모를 때 PC에 넘길 결정을 남기지 않는다');
    f.lost = '';
    const again = await press(f, item);
    assert.deepEqual([again.status, again.data.ok, f.mails.length], [200, true, 1], JSON.stringify(again.data));
    assert.deepEqual((await f.sync(item)).pendingDecisions.map(d => d.decision), ['reject']);
  }
  {
    // 중계가 꺼져 있으면 나간 것이 없다고 분명히 답하고, 그때만 예전처럼 PC에 맡긴다
    const f = await fixture(t);
    await f.receive(TWO[0]);
    const { item } = await f.card();
    await f.sync(item);
    const off = await press(f, item);
    assert.deepEqual([off.status, off.data.relayOff, f.mails.length], [200, true, 0]);
    await f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'approve' });
    assert.deepEqual((await f.sync(item)).pendingDecisions.map(d => d.decision), ['approve']);
    // PC에 맡긴 뒤 다시 누르면 막힌다
    assert.equal((await press(f, item)).data.code, 'SYNK_REPLY_CARD_SENDING');
  }
});

test('12-26 이대로 보내기: 초안을 올린 뒤 그 분이 지워 달라거나 문의를 더 남겼거나 다른 답장이 나갔으면 보내지 않고 까닭을 말하며, 고쳐서 보내기 창은 그 까닭부터 보인다', async t => {
  const f = await fixture(t, { relay: true }), 분 = i => `made-up-${i}@example.test`, 물음 = '직원 열 명의 AI 교육 비용이 궁금합니다.';
  // [초안을 올린 뒤 온 글(없으면 null), 나가야 하는 통수, 까닭]
  const 표 = [
    ['제 개인정보를 모두 삭제해 주세요.', 0, /개인정보를 지워 달라거나 메일을 그만 보내라고/],
    ['더 이상 메일 보내지 마세요.', 0, /개인정보를 지워 달라거나 메일을 그만 보내라고/],
    ['Please stop emailing me.', 0, /개인정보를 지워 달라거나 메일을 그만 보내라고/],
    ['아까 드린 교육 문의는 취소할게요. 다른 곳으로 정했어요.', 0, /문의를 더 남기셨어요/],
    ['[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: app-reserve · 화면 언어 한국어', 1],
    [null, 1],
  ];
  await f.receive(...표.map((_, i) => ({ id: 'a' + i, email: 분(i), message: 물음 })), { id: 'z', email: SCHOOL, message: '학교에서 한국어 수업을 열 수 있을까요?', hoursAgo: 60 });
  // 이 학교에는 초안을 쓰기 전에 이미 한 번 답했다. 그 답장은 뒤의 초안을 막지 않는다
  const school = await f.find('학교에서');
  assert.equal((await f.send(school, { body: DRAFT.body })).status, 200);
  await f.receive({ id: 'y', email: SCHOOL, message: 물음 });
  const cards = [];
  for (const email of [...표.map((_, i) => 분(i)), SCHOOL]) cards.push((await f.card({ email })).item);
  await f.sync(...cards);
  await f.receive(...표.flatMap(([message], i) => message ? [{ id: 'b' + i, email: 분(i), ...(message.startsWith('[') ? { type: RELEASE } : {}), message, hoursAgo: 0 }] : []));
  const press = async item => { const opened = (await f.open(item)).data; return { opened, sent: await f.answer(opened, { subject: opened.subject, body: opened.body, asIs: true }) }; };
  for (const [i, [message, mails, why]] of 표.entries()) {
    const { opened, sent } = await press(cards[i]);
    assert.equal(f.mails.filter(mail => mail.to === 분(i)).length, mails, message || '더 온 글이 없다');
    if (!why) { assert.deepEqual([sent.status, opened.checks], [200, [...DRAFT.check]], message || ''); continue; }
    assert.deepEqual([sent.status, sent.data.code], [409, 'SYNK_REPLY_CARD_NEWS'], message);
    assert.match(sent.data.error, why); assert.match(opened.checks[0], why); assert.equal(opened.checks.length, DRAFT.check.length + 1);
    assert.equal((await f.shown(cards[i])).status, 'pending', '카드는 그대로 남아 고쳐서 보낼 수 있다');
  }
  // 새 글을 읽은 담당자가 창에서 보내는 것은 막지 않는다
  assert.equal((await f.answer((await f.open(cards[3])).data)).status, 200);
  assert.equal(f.mails.filter(mail => mail.to === 분(3)).length, 1);
  // 초안을 올린 뒤 이 학교에 다른 답장이 나갔으면 멈춘다. 그 전에 나간 답장은 막지 않는다
  const again = await f.row(school.id);
  assert.equal((await f.send(again, { body: DRAFT.body.replace('80만원', '90만원') })).status, 200);
  const late = await press(cards.at(-1));
  assert.deepEqual([late.sent.status, late.sent.data.code], [409, 'SYNK_REPLY_CARD_NEWS']); assert.match(late.sent.data.error, /다른 답장이 나갔어요/);
  assert.equal(f.mails.filter(mail => mail.to === SCHOOL).length, 2);
});

test('12-26 이대로 보내기: 나갔는지 모르게 된 답장을 다시 누르면 중계에 먼저 물어, 이미 나갔으면 그사이 적은 새 답장을 덮지 않고 나간 사실만 남기며, 모르면 보내지 않았다고 하지 않는다', async t => {
  const f = await fixture(t, { relay: true }), 분 = i => `made-up-again-${i}@example.test`;
  const press = async item => { const opened = await f.open(item); return opened.status === 200 ? f.answer(opened.data, { subject: opened.data.subject, body: opened.data.body, asIs: true }) : opened; };
  const mails = i => f.mails.filter(mail => mail.to === 분(i)).length;
  await f.receive(...[0, 1, 2].map(i => ({ ...TWO[0], id: 'g' + i, email: 분(i) })));
  const cards = [];
  for (const i of [0, 1, 2]) cards.push((await f.card({ email: 분(i) })).item);
  await f.sync(...cards);
  f.lost = 'all';
  for (const item of cards) assert.equal((await press(item)).status, 502);
  const [row] = (await f.inquiries()).filter(r => r.email === 분(0)), mine = '안녕하세요. 방금 통화한 내용입니다. 인원은 스무 명입니다.';
  f.app.websiteInquiries.update(f.admin, row.id, { revision: row.revision, replyDraft: mine, status: 'reviewing' });
  await f.receive(...[1, 2].map(i => ({ id: 'more' + i, email: 분(i), message: '아까 드린 교육 문의는 취소할게요.', hoursAgo: 0 })));
  // 아직 모른다: 새 글이 왔어도 「보내지 않았어요」라고 하지 않는다. 앞에서 누른 메일은 이미 나갔을 수 있다
  const unknown = await press(cards[1]);
  assert.deepEqual([unknown.status, unknown.data.code], [409, 'SYNK_INQUIRY_SENT_UNREADABLE']); assert.doesNotMatch(unknown.data.error, /보내지 않았어요/);
  // 창에서 같은 글로 다시 보내다 두 번째로 모르게 되어도 처음 누른 때와 견준다
  const shown = (await f.open(cards[0])).data; assert.match(shown.checks[0], /따로 적어 두신 답장이 있어요/);
  assert.equal((await f.answer(shown, { subject: shown.subject, body: shown.body })).status, 502);
  f.lost = '';
  const kept = await press(cards[0]);
  assert.deepEqual([kept.status, kept.data.ok, kept.data.statusSyncPending, mails(0)], [200, true, true, 1], JSON.stringify(kept.data));
  assert.deepEqual([(await f.row(row.id)).replyDraft, (await f.row(row.id)).status], [mine, 'reviewing'], '새로 적은 답장과 상태는 그대로다');
  assert.equal((await f.shown(cards[0])).sentByHand, true, '나간 초안의 카드는 닫힌다');
  // 이미 나갔으면 그 뒤에 온 새 글과 상관없이 나간 것으로 적고, 새 글은 답할 문의로 남는다
  const gone = await press(cards[1]);
  assert.deepEqual([gone.status, gone.data.ok, mails(1)], [200, true, 1], JSON.stringify(gone.data));
  assert.deepEqual((await f.inquiries()).filter(r => r.email === 분(1)).map(r => [r.message.includes('취소'), r.status]).sort(), [[false, 'replied'], [true, 'new']]);
  // 보내다 끊겨 중계도 모르면 어디서 확인할지 알린다
  f.state = 'sending';
  const cut = await press(cards[2]);
  assert.deepEqual([cut.status, cut.data.code], [409, 'SYNK_INQUIRY_SENT_UNREADABLE']); assert.match(cut.data.error, /보낸 편지함을 확인해 주세요/);
  // 나가지 않은 것이 분명하면 새 글을 까닭으로 멈춘다
  f.state = 'none';
  const stopped = await press(cards[2]);
  assert.deepEqual([stopped.status, stopped.data.code], [409, 'SYNK_REPLY_CARD_NEWS']); assert.match(stopped.data.error, /^보내지 않았어요\. .*문의를 더 남기셨어요/);
});

test('12-26 이대로 보내기: 한 통으로 두 건에 답하다 나갔는지 모르게 되고 그사이 한 건에 새 답장을 적어 두어도, 다시 누르면 처음 누른 메일부터 물어 두 통이 되지 않는다', async t => {
  const f = await fixture(t, { relay: true });
  await f.receive(...TWO);
  const { item } = await f.card();
  await f.sync(item);
  const press = async () => { const opened = (await f.open(item)).data; return f.answer(opened, { subject: opened.subject, body: opened.body, asIs: true }); };
  const first = (await f.open(item)).data, mine = '방금 통화한 교육 일정은 3월 4일로 바꾸었습니다.';
  f.lost = 'all';
  assert.equal((await press()).status, 502);
  f.lost = '';
  f.app.websiteInquiries.update(f.admin, first.inquiry.id, { revision: (await f.row(first.inquiry.id)).revision, replyDraft: mine, status: 'reviewing' });
  // 중계가 아직 보내는 중이라고 한다. 10분이 지나도 같은 문의로 다시 묻고, 다른 문의의 새 메일로 바뀌지 않는다
  f.state = 'sending'; f.ms += 11 * 60000;
  const cut = await press();
  assert.deepEqual([cut.status, cut.data.code, f.mails.length], [409, 'SYNK_INQUIRY_SENT_UNREADABLE', 1]);
  assert.equal(Boolean((await f.shown(item)).sentByHand), false);
  // 나간 것이 밝혀지면 다시 보내 달라고 하지 않는다(중계가 바빠도 끝난다). 새로 적은 글은 지키고, 함께 답한 문의와 카드는 마친다
  f.state = 'sent'; f.busy = true;
  const done = await press();
  assert.deepEqual([done.status, done.data.ok, done.data.statusSyncPending, f.mails.length], [200, true, true, 1], JSON.stringify(done.data));
  assert.deepEqual([(await f.row(first.inquiry.id)).status, (await f.row(first.inquiry.id)).replyDraft, (await f.row(first.together[0].id)).status], ['reviewing', mine, 'replied']);
  assert.equal((await f.shown(item)).sentByHand, true);
});

test('12-26 가게 한 장과 견적을 함께 보낸 분께 PC 도구가 한쪽씩 올린 초안은, 다시 쓴 횟수가 많아도 그 문의에만 이어져 바로 나간다', async t => {
  const SHEET = '[오늘 세 가지]\n가게 이름: 봄날공방\n파는 것: 도자기 수업\n들어온 곳: sheet · 화면 언어 한국어 · 한국어로 답장', QUOTE = '[한글 이름 선물 견적]\n수량: 12\n한국어로 답장 부탁드립니다.';
  const f = await fixture(t, { relay: true }), 분 = i => `made-up-both-${i}@example.test`;
  const press = async item => { const opened = await f.open(item); return opened.status === 200 ? f.answer(opened.data, { subject: opened.data.subject, body: opened.data.body, asIs: true }) : opened; };
  const states = async i => Object.fromEntries((await f.inquiries()).filter(r => r.email === 분(i)).map(r => [r.message === SHEET ? 'sheet' : r.message === QUOTE ? 'quote' : 'plain', r.status]));
  // [먼저 온 글, 뒤에 온 글들, 몇 번째 카드, 앞쪽을 「보내지 않기」 하셨나, 보낸 뒤의 상태]
  const 표 = [
    [SHEET, [QUOTE], 1, false, { sheet: 'replied', quote: 'new' }],
    [SHEET, [QUOTE, TWO[0].message], 21, false, { sheet: 'replied', quote: 'new', plain: 'replied' }],
    [QUOTE, [SHEET], 30, true, { sheet: 'replied', quote: 'new' }],
  ];
  await f.receive(...표.flatMap(([first, rest], i) => [first, ...rest].map((message, j) => ({ id: `s${i}${j}`, email: 분(i), message, hoursAgo: 10 - j }))));
  const cards = [];
  for (const [i, [, , n, skipped]] of 표.entries()) cards.push((await f.card({ email: 분(i), n, rejected: skipped ? (_, rows) => rows.some(r => r.message === QUOTE) : null })).item);
  await f.sync(...cards);
  for (const [i, [, , , , after]] of 표.entries()) {
    const sent = await press(cards[i]);
    assert.deepEqual([sent.status, f.mails.filter(mail => mail.to === 분(i)).length], [200, 1], JSON.stringify(sent.data));
    assert.deepEqual(await states(i), after);
  }
  // 초안을 올린 뒤 고친 견적은 새로 남긴 글이다. 가게 초안과의 이음은 그대로 두고, 그 까닭을 말하며 멈춘다. 초안보다 먼저 고쳤지만 서버에 늦게 들어온 것도 같다
  for (const [i, hoursAgo] of [[8, 1], [9, 0]]) {
    await f.receive({ id: `e${i}0`, email: 분(i), message: SHEET, hoursAgo: 10 }, { id: `e${i}1`, email: 분(i), message: QUOTE, hoursAgo: 9 });
    const { item } = await f.card({ email: 분(i) });
    await f.sync(item);
    await f.receive({ id: `e${i}1`, email: 분(i), message: QUOTE.replace('12', '30'), hoursAgo });
    const edited = await press(item);
    assert.deepEqual([edited.status, edited.data.code], [409, 'SYNK_REPLY_CARD_NEWS'], hoursAgo + JSON.stringify(edited.data)); assert.match(edited.data.error, /문의를 더 남기셨어요/);
  }
});

test('12-26 이대로 보내기: 초안을 올린 뒤 메일 기록 없이 답변을 마친 다른 문의가 있거나, 보낼 문의에 따로 적어 둔 답장이 있으면 보내지 않고 그 글을 지킨다', async t => {
  const f = await fixture(t, { relay: true }), 분 = i => `made-up-done-${i}@example.test`;
  // [초안 앞의 상태, 초안 뒤의 상태(없으면 그대로), 나가야 하는 통수]
  const 표 = [['new', 'replied', 0], ['reviewing', 'closed', 0], ['closed', 'replied', 0], ['new', null, 1], ['replied', null, 1], ['closed', null, 1]];
  await f.receive(...표.flatMap((_, i) => [{ ...TWO[0], id: 'h' + i, email: 분(i) }, { id: 'r' + i, email: 분(i), type: RELEASE, message: '[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: app-reserve · 화면 언어 한국어' }]),
    { ...TWO[0], id: 'own', email: SCHOOL });
  const 등록 = async i => (await f.inquiries()).find(r => r.email === 분(i) && r.message.includes('사전예약'));
  const 옮김 = async (i, status) => { const r = await 등록(i); f.app.websiteInquiries.update(f.admin, r.id, { revision: r.revision, status }); };
  for (const [i, [before]] of 표.entries()) if (before !== 'new') await 옮김(i, before);
  const cards = [];
  for (const email of [...표.map((_, i) => 분(i)), SCHOOL]) cards.push((await f.card({ email })).item);
  await f.sync(...cards);
  for (const [i, [, after]] of 표.entries()) if (after) await 옮김(i, after);
  const press = async item => { const opened = (await f.open(item)).data; return { opened, sent: await f.answer(opened, { subject: opened.subject, body: opened.body, asIs: true }) }; };
  for (const [i, [before, after, mails]] of 표.entries()) {
    const { opened, sent } = await press(cards[i]), 이름 = `${before} → ${after}`;
    assert.equal(f.mails.filter(mail => mail.to === 분(i)).length, mails, 이름);
    if (mails) { assert.equal(sent.status, 200, 이름); continue; }
    assert.deepEqual([sent.status, sent.data.code], [409, 'SYNK_REPLY_CARD_NEWS'], 이름);
    assert.match(sent.data.error, /답변을 마치신 이 분의 다른 문의가 있어요/); assert.match(opened.checks[0], /답변을 마치신 이 분의 다른 문의/);
  }
  // 다른 담당자가 이 문의에 따로 적어 둔 답장은 누르는 분이 보지 못했다. 덮지 않고 멈추며, 창에서 확인하고 보내는 것은 그대로 된다
  const row = (await f.inquiries()).find(r => r.email === SCHOOL), mine = '안녕하세요. 학교 담당자와 통화해 따로 적어 둔 답장입니다.';
  f.app.websiteInquiries.update(f.admin, row.id, { revision: row.revision, replyDraft: mine, status: 'reviewing' });
  const own = await press(cards.at(-1));
  assert.deepEqual([own.sent.status, own.sent.data.code], [409, 'SYNK_REPLY_CARD_NEWS']); assert.match(own.sent.data.error, /따로 적어 두신 답장이 있어요/);
  assert.deepEqual([(await f.row(row.id)).replyDraft, f.mails.filter(mail => mail.to === SCHOOL).length], [mine, 0]);
  assert.equal((await f.answer((await f.open(cards.at(-1))).data)).status, 200);
});

test('12-26 나갔는지 모르게 된 답장을 같은 글로 다시 보냈는데 앞의 것이 이미 나갔으면, 그사이 손님이 고친 물음은 답한 것으로 치지 않고 답할 문의로 남긴다', async t => {
  const f = await fixture(t, { relay: true });
  // 셋째는 고친 뒤 한 번 더 눌렀는데 또 모르게 된 때다. 처음 누른 때의 물음과 견준다
  for (const [i, 고친글, 또모름] of [[0, null], [1, '교육 말고 홍보 영상 견적으로 바꿀게요.'], [2, '교육 말고 홍보 영상 견적으로 바꿀게요.', true]]) {
    const email = `made-up-edit-${i}@example.test`, form = { ...TWO[0], id: 'e' + i, email };
    await f.receive(form);
    const [first] = (await f.inquiries()).filter(r => r.email === email);
    f.lost = 'all'; assert.equal((await f.send(first)).status, 502); f.lost = '';
    if (고친글) await f.receive({ ...form, message: 고친글, hoursAgo: 0 });
    if (또모름) { f.lost = 'all'; assert.equal((await f.send(await f.row(first.id))).status, 502); f.lost = ''; }
    const now = await f.row(first.id), sent = await f.send(now);
    assert.equal(now.message.includes('홍보 영상'), Boolean(고친글), '시험 전제: 손님이 글을 고쳤다');
    assert.deepEqual([sent.status, sent.data.ok, f.mails.filter(mail => mail.to === email).length, (await f.row(first.id)).status], [200, true, 1, 고친글 ? 'new' : 'replied'], JSON.stringify(sent.data));
    if (고친글) assert.match(sent.data.message, /나갔지만 그사이 문의가 바뀌어/);
  }
});

test('12-26 이대로 보내기: 초안을 올리기 직전에 손님이 고친 글이 뒤늦게 들어오면 옛 물음에 쓴 초안을 보내지 않는다', async t => {
  const f = await fixture(t, { relay: true }), 분 = i => `made-up-late-${i}@example.test`;
  const 표 = [[null, 1], ['인원은 열 명이 아니라 서른 명입니다.', 0], ['교육은 취소하고 교재만 살게요.', 0]];
  const forms = 표.map((_, i) => ({ ...TWO[0], id: 'l' + i, email: 분(i) }));
  await f.receive(...forms);
  const cards = [];
  for (const i of 표.keys()) cards.push((await f.card({ email: 분(i) })).item);
  await f.sync(...cards);
  // 고친 때는 초안보다 앞서지만 서버에는 초안이 올라온 뒤에 들어왔다
  await f.receive(...표.flatMap(([message], i) => message ? [{ ...forms[i], message, hoursAgo: 1 }] : []));
  for (const [i, [message, mails]] of 표.entries()) {
    const [row] = (await f.inquiries()).filter(r => r.email === 분(i));
    if (message) assert.equal(row.message, message, '시험 전제: 고친 글이 들어왔다');
    const opened = await f.open(cards[i]);
    if (opened.status === 200) await f.answer(opened.data, { subject: opened.data.subject, body: opened.data.body, asIs: true });
    assert.equal(f.mails.filter(mail => mail.to === 분(i)).length, mails, message || '고치지 않았다');
    assert.equal((await f.row(row.id)).status, mails ? 'replied' : 'new');
  }
});

test('12-26 나갔는지 모르게 된 답장은 중계가 꺼졌거나 중계의 발송 기록이 지워질 만큼 지나면, PC에 넘기지도 다시 보내지도 않고 보낸 편지함을 보게 한다', async t => {
  const f = await fixture(t, { relay: true }), 분 = i => `made-up-old-${i}@example.test`, 하루 = 86400000;
  const press = async item => { const { data } = await f.open(item); return f.answer(data, { subject: data.subject, body: data.body, asIs: true }); };
  await f.receive(...[0, 1, 2, 3].map(i => ({ ...TWO[0], id: 'o' + i, email: 분(i) })));
  const cards = [];
  for (const i of [0, 1, 2, 3]) cards.push((await f.card({ email: 분(i) })).item);
  await f.sync(...cards);
  f.lost = 'all';
  for (const item of cards.slice(0, 2)) assert.equal((await press(item)).status, 502);
  // 뒤의 두 분께는 글을 고쳐 보내다 끊겼다. 처음 초안은 다른 글이라 그대로 보내면 두 통이 된다
  for (const item of cards.slice(2)) assert.equal((await f.answer((await f.open(item)).data)).status, 502);
  f.lost = '';
  // 중계를 끄면 「중계가 꺼져 있어요」라고 답해 승인함이 PC에 넘기던 자리다
  await f.req('/api/settings/pulse-mail', { enabled: false });
  const off = await press(cards[0]);
  assert.deepEqual([off.status, off.data.code, off.data.relayOff], [409, 'SYNK_INQUIRY_SENT_UNREADABLE', undefined], JSON.stringify(off.data));
  assert.match(off.data.error, /보낸 편지함을 확인해 주세요/);
  assert.equal((await f.shown(cards[0])).status, 'pending');
  await f.req('/api/settings/pulse-mail', { enabled: true });
  assert.equal((await press(cards[0])).data.ok, true, '중계를 다시 켜면 물어서 나간 것으로 마친다');
  const stops = async i => {
    const old = await press(cards[i]);
    assert.deepEqual([old.status, old.data.code], [409, 'SYNK_INQUIRY_SENT_UNREADABLE'], i + JSON.stringify(old.data)); assert.match(old.data.error, /보낸 편지함을 확인해 주세요/);
  };
  // 10분이 지나 고쳐서 다시 보낼 수 있을 때도, 창을 열지 않고 처음 초안을 보내지는 않는다
  f.ms += 11 * 60000; f.state = 'sending';
  await stops(2);
  // 중계는 7일이 지난 발송 기록을 지워 「나가지 않았다」고 답한다
  f.ms += 8 * 하루; f.state = 'none';
  for (const i of [1, 3]) await stops(i);
  for (const i of [0, 1, 2, 3]) assert.equal(f.mails.filter(mail => mail.to === 분(i)).length, 1);
});
