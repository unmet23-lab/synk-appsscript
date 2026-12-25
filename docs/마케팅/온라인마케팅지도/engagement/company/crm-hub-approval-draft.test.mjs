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

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-first-draft-'));
  const f = { ms: Date.now(), forms: [], tokens: 0 };
  const iso = (hours = 0) => new Date(f.ms + hours * 3600000).toISOString();
  const app = f.app = createCompanyApp({
    dataDir: directory, port: 0, allowTestHost: true, schedule: false, clock: () => iso(),
    websiteInquiryReader: {
      configured: () => true, verify: async () => ({ connected: true, verifiedAt: iso() }),
      readPage: async () => ({ items: structuredClone(f.forms), nextPageToken: null }), responseState: async () => 'present',
    },
  });
  t.after(async () => { await app.stop(); assert.ok(basename(directory).startsWith('synk-first-draft-')); await rm(directory, { recursive: true, force: true }); });
  const base = 'http://127.0.0.1:' + (await app.start()).port;
  f.admin = app.store.createUser({ name: '합성 관리자', email: 'admin@first-draft.example.test', role: 'admin' });
  const cookie = app.store.mint('session', f.admin.id, { csrfToken: 'synthetic-csrf' }, 60);
  f.req = async (path, body) => {
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Cookie: 'synk_company_session=' + cookie, ...(body === undefined ? {} : { Origin: app.origin, 'X-CSRF-Token': 'synthetic-csrf', 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await res.json();
    assert.equal(res.status, 200, `${path}: ${JSON.stringify(data)}`);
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
  f.card = async ({ email = BAKERY, draft = DRAFT, n = 1, status = 'pending', test: check = '', quote = null } = {}) => {
    later();
    const key = (check ? 시험묶음열쇠 : 묶음열쇠)(email), group = 묶기(await f.inquiries(), { 시험행: check }).find(row => row.refId === key);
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
  };
  // 첫 화면이 받는 문의 줄에서 답장 칸에 쓰는 것만
  f.reply = async row => {
    const item = (await f.req('/api/crm/urgent-queue')).items.find(entry => entry.id === 'crm-inq:' + row.id);
    assert.ok(item, '첫 화면에 그 문의가 있다');
    const { draftReply, draftSource, draftSubject, draftAt, draftCount, draftSending } = item;
    return { draftReply, draftSource, draftSubject, draftAt, draftCount, draftSending };
  };
  await f.req('/api/website-inquiries/configure', { enabled: true, revision: 0 });
  return f;
}
const NONE = { draftSubject: undefined, draftAt: undefined, draftCount: undefined, draftSending: undefined };
const basic = row => ({ ...NONE, draftReply: row.replyDraft, draftSource: 'basic' });
const approval = (item, draft = DRAFT, draftCount = undefined) => ({ draftReply: draft.body, draftSource: 'approval', draftSubject: draft.subject, draftAt: item.createdAt, draftCount, draftSending: undefined });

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
  assert.deepEqual(await f.reply(course), approval(item, DRAFT, 2), '한 통이 문의 두 건에 답한다는 것도 싣는다');
  assert.deepEqual(await f.reply(film), approval(item, DRAFT, 2));
  assert.deepEqual(await f.reply(listed), basic(listed));
  await f.receive({ id: 'e', email: BAKERY, message: '교육 장소도 알려 주세요.', hoursAgo: 0 });
  const place = await f.find('교육 장소도');
  assert.deepEqual(await f.reply(course), approval(item, DRAFT, 2), '새 초안이 올 때까지 앞 문의의 초안은 남는다');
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
  assert.deepEqual(await f.reply(course), approval(item, DRAFT, 2));
  await f.req('/api/ops-approvals/decide', { id: item.id, fingerprint: item.fingerprint, decision: 'reject' });
  await unused('방금 거절한 카드');
  // 카드를 올린 뒤 손님이 글을 고쳤거나, 함께 답할 문의 하나를 먼저 끝냈으면 옛 초안을 넣지 않는다
  const next = (await f.card({ n: 2 })).item;
  await f.sync(next);
  assert.deepEqual(await f.reply(course), approval(next, DRAFT, 2));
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
