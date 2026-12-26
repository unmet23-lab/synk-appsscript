// 솔리오 「오늘」 한 목록의 조정기(renderer/solio-today-list-ctl.mjs).
// docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-4, 3-5, 3-6과 8절 「조정기」. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTodayListCtl, howOf, LIST_LEDGER_KEY, LIST_SEEN_KEY, LIST_TEXT, LIST_TOAST_MS, LIST_STORE_MS } from '../renderer/solio-today-list-ctl.mjs';
import { COPY_GUARD_MS, doneForQueue, queueFp } from '../renderer/solio-today-list.mjs';
import { solioQueue } from '../renderer/solio-queue.mjs';
import { planTodayItems } from '../renderer/solio-plan-ctl.mjs';
import { planTodayRows } from '../renderer/solio-plan-model.mjs';

const NOW = Date.parse('2026-12-15T10:00:00+09:00');
const tick = () => new Promise(r => setImmediate(r));
const defer = () => { let resolve; const p = new Promise(r => { resolve = r; }); return { p, resolve }; };
const memStore = (fail = false) => { const m = new Map(); return { m, fail, get(k) { return m.get(k) ?? null; }, set(k, v) { if (this.fail) return false; m.set(k, v); return true; } }; };

const quote = (id, who, draft = `안녕하세요, ${who}님`) => ({ key: 'quote:' + id, outside: true, since: NOW - 36e5, who: `${who}님 견적 문의`, subject: `${who} 촬영 문의`, say: `${who}님의 견적 문의에 보낼 답장 초안이 있습니다.`, then: '읽어 보고 보내 주세요.',
  done: `${who}님께 견적 답장을 보냈습니다.`, out: `${who}@example.com 앞으로 나갑니다.`, acts: [
    { id: 'mail', label: '메일에 넣어 열기', kind: 'mail', run: { task: { id, kind: 'mailDraft' }, copy: draft } },
    { id: 'copy', label: '초안 복사', kind: 'copy', run: { copy: draft } }, { id: 'sent', label: '보냈어요', kind: 'mark' }] });
const work = (key, say, kind = 'do') => ({ key, since: NOW - 36e5, say, then: '이 자리에서 끝낼 수 있습니다.', done: '그 일을 마쳤습니다.', acts: [{ id: 'run', label: '다시 시작', kind, run: { task: { id: key, kind: 'resume' } } }, { id: 'done', label: '확인했어요', kind: 'mark' }] });

/* 본체 흉내: 원천 자료와 일감 기록(done)을 쥐고, render가 불릴 때마다 장면을 다시 짓는다 */
function rig({ cards = [], opsCards = null, canon = null, setup = {}, store = memStore(), run = {}, states = {}, sched = null, check = null, collect = null, bots = null, plan = null } = {}) {
  const h = { now: NOW, account: 'a1', renders: 0, timers: new Map(), seq: 0, store, done: {}, cards, opsCards, canon, setup, states, sched, check, collect, bots, plan, calls: [], finished: 0, scene: null };
  const log = (name, fn) => (...a) => { h.calls.push([name, ...a.filter(x => typeof x !== 'function')]); return fn?.(...a); };
  h.ctl = createTodayListCtl({
    now: () => h.now, store,
    setTimer: (fn, ms) => { const id = ++h.seq; h.timers.set(id, { fn, at: h.now + ms }); return id; },
    clearTimer: id => { h.timers.delete(id); },
    account: () => h.account,
    render: () => { h.renders += 1; h.draw(); },
    run: {
      queue: log('queue', run.queue), queueDone: log('queueDone', (key, on) => { if (on) h.done[key] = h.now; else delete h.done[key]; return { saved: run.doneSaved !== false }; }),
      fix: log('fix', run.fix || (() => true)), open: log('open', run.open || (() => true)), ops: log('ops', run.ops), canonSave: log('canonSave', run.canonSave), collect: log('collect', run.collect),
      bot: log('bot', run.bot), finished: rec => { h.finished += 1; h.did = rec; }, passed: log('passed'), firstrun: log('firstrun', () => true), sweep: log('sweep', () => true), reread: log('reread', () => true), time: log('time', () => true), ask: log('ask', run.ask || (() => ({ ok: true }))),
    },
  });
  h.draw = () => {
    const q = solioQueue(h.cards, h.now, { done: doneForQueue(h.done, h.ctl.ledgerFor(h.account), h.cards) });
    h.scene = h.ctl.scene({ check: h.check, queue: { ...q, state: h.states.queue || 'ready' }, ops: h.opsCards ? { data: { cards: h.opsCards }, state: h.states.ops || 'ready' } : { state: h.states.ops || 'none' },
      setup: { ...h.setup, canon: h.canon, state: h.states.setup || 'ready' }, sched: h.sched, now: h.now, ...(h.collect ? { collect: { snap: h.collect, state: 'ready' } } : {}),
      ...(h.bots ? { bots: { snap: typeof h.bots === 'function' ? h.bots() : h.bots } } : {}), ...(h.plan ? { plan: h.plan } : {}) });
    return h.scene;
  };
  h.c = id => h.ctl.handle({ act: 'c', id });
  h.key = (key, id) => h.ctl.handle({ act: 'key', key, ...(id ? { id } : {}) });
  h.pass = ms => { h.now += ms; for (const [id, t] of [...h.timers]) if (t.at <= h.now) { h.timers.delete(id); t.fn(); } };
  h.rows = () => [...h.scene.bands.setup.rows, ...h.scene.bands.now.rows, ...h.scene.bands.week.rows].map(r => r.id);
  h.acts = () => h.scene.detail.acts.map(a => a.id + (a.off ? ':off' : '') + (a.busy ? ':busy' : ''));
  h.draw();
  return h;
}

/* ── 일감 ── */
test('일감의 보냈어요는 일감 기록과 장부에 함께 적고 줄을 접으며, 되돌리면 둘 다 지우고 그 줄로 돌아온다', () => {
  const h = rig({ cards: [work('task:t1:failed', '주간 보고를 끝내지 못했습니다.'), work('task:t2:failed', '메일 정리를 끝내지 못했습니다.')] });
  assert.deepEqual(h.rows(), ['queue:task:t1:failed', 'queue:task:t2:failed']);
  assert.equal(h.scene.sel, 'queue:task:t1:failed');
  assert.equal(h.c('act:queue:task:t1:failed:done'), true);
  assert.deepEqual(h.rows(), ['queue:task:t2:failed']);
  assert.equal(h.scene.sel, 'queue:task:t2:failed', '바로 뒤의 줄을 고른다');
  assert.deepEqual(h.scene.toast, { text: '그 일을 마쳤습니다.', undo: true }, '일감이 아는 끝낸 말을 쓴다');
  assert.deepEqual(h.done, { 'task:t1:failed': NOW });
  const saved = JSON.parse(h.store.m.get(LIST_LEDGER_KEY + 'a1'));
  assert.equal(saved.rows['queue:task:t1:failed'].fp, queueFp(h.cards[0]));
  assert.equal(h.c('undo'), true);
  assert.deepEqual(h.rows(), ['queue:task:t1:failed', 'queue:task:t2:failed']);
  assert.equal(h.scene.sel, 'queue:task:t1:failed');
  assert.equal(h.scene.toast, null);
  assert.deepEqual([h.done, JSON.parse(h.store.m.get(LIST_LEDGER_KEY + 'a1')).rows], [{}, {}]);
  assert.equal(h.c('undo'), false, '두 번 되돌리지 않는다');
});

test('끝낸 일감의 글이 바뀌면 다시 서고, 마지막 줄을 끝내면 바로 앞 줄을 고른다', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')] });
  h.c('row:queue:task:t2:failed'); h.c('act:queue:task:t2:failed:done');
  assert.equal(h.scene.sel, 'queue:task:t1:failed');
  h.cards = [h.cards[0], { ...h.cards[1], say: '둘째 일의 이유가 바뀌었습니다' }];
  h.draw();
  assert.deepEqual(h.rows(), ['queue:task:t1:failed', 'queue:task:t2:failed']);
});

test('문의 묶음: 하나를 끝낼 때마다 다음 문의가 펼쳐지고, 알림은 그 사람을 말하고, 모두 끝나면 묶음 줄이 빠진다', () => {
  const h = rig({ cards: [quote('q1', '한가람'), quote('q2', '정다온')], opsCards: [{ id: 'inbox-1', kind: 'lead', title: '이수진님 문의', detail: '가족사진', draft: '안녕하세요 이수진님' }] });
  assert.deepEqual(h.rows(), ['queue:replies']);
  assert.deepEqual(h.scene.detail.asks.map(a => a.key), ['queue:quote:q1', 'queue:quote:q2', 'ops:inbox-1']);
  assert.equal(h.scene.detail.note, '한가람@example.com 앞으로 나갑니다.', '누르기 전에는 나가는 것 한 줄');
  h.c('act:queue:quote:q1:sent');
  assert.deepEqual([h.scene.sel, h.scene.detail.cur, h.scene.toast.text], ['queue:replies', 'queue:quote:q2', '한가람님께 견적 답장을 보냈습니다.']);
  h.c('ask:ops:inbox-1');
  assert.equal(h.scene.detail.cur, 'ops:inbox-1');
  h.c('act:ops:inbox-1:sent');
  assert.deepEqual([h.scene.detail.cur, h.scene.toast.text, h.scene.toast.undo], ['queue:quote:q2', '「이수진님 문의」에 답했습니다.', true]);
  assert.equal(h.c('undo'), true);
  assert.deepEqual([h.scene.detail.cur, h.scene.detail.asks.length], ['ops:inbox-1', 2], '되돌린 문의를 다시 펼친다');
  h.c('act:ops:inbox-1:sent'); h.c('act:queue:quote:q2:sent');
  assert.deepEqual(h.rows(), []);
  assert.equal(h.scene.sel, null);
});

test('답을 기다리는 동안 다른 줄을 골라도 그 줄의 바쁨은 답이 오면 풀리고, 돌아오면 결과 한 줄이 있다', async () => {
  const d = defer();
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')], run: { queue: () => d.p } });
  h.c('act:queue:task:t1:failed:run');
  assert.deepEqual(h.acts(), ['queue:task:t1:failed:run:off:busy', 'queue:task:t1:failed:done', 'queue:task:t1:failed:skip']);
  assert.equal(h.c('act:queue:task:t1:failed:run'), false);
  assert.equal(h.calls.filter(c => c[0] === 'queue').length, 1, '하는 중에 다시 눌러도 한 번이다');
  h.c('row:queue:task:t2:failed');
  assert.equal(h.scene.bands.now.rows[0].meta, '하는 중');
  assert.deepEqual(h.acts(), ['queue:task:t2:failed:run', 'queue:task:t2:failed:done', 'queue:task:t2:failed:skip']);
  d.resolve({ ok: false, note: '그 방에서 확인해 주세요.' }); await tick();
  assert.equal(h.scene.sel, 'queue:task:t2:failed', '보던 줄은 그대로다');
  assert.equal(h.scene.detail.note, '');
  h.c('row:queue:task:t1:failed');
  assert.deepEqual([h.scene.detail.note, h.scene.detail.fail, h.acts()[0]], ['그 방에서 확인해 주세요.', true, 'queue:task:t1:failed:run']);
});

test('처리기가 던지거나 빈 답을 주면 줄을 남기고 쉬운 말로 알리고, 오래된 카드의 답은 글 없이 풀린다', async () => {
  for (const [queue, note] of [[() => { throw new Error('x'); }, LIST_TEXT.cant], [() => Promise.reject(new Error('x')), LIST_TEXT.cant], [() => false, LIST_TEXT.cant], [() => ({ stale: true }), '']]) {
    const h = rig({ cards: [work('task:t1:failed', '첫 일')], run: { queue } });
    h.c('act:queue:task:t1:failed:run'); await tick();
    assert.deepEqual([h.rows().length, h.scene.detail.note, h.acts()[0]], [1, note, 'queue:task:t1:failed:run']);
  }
});

test('계정이 바뀐 뒤 늦게 온 답은 버린다: 처리기는 still로 알고, 새 계정의 목록에는 아무 흔적이 없다', async () => {
  const d = defer(); const copied = [];
  const h = rig({ cards: [quote('q1', '한가람')], run: { queue: async (key, id, still) => { await d.p; if (!still()) return { ok: false, note: '버려질 글' }; copied.push(key); return { ok: true, copied: true }; } } });
  h.c('act:queue:quote:q1:mail');
  h.account = 'b2'; h.draw();
  const renders = h.renders;
  d.resolve(); await tick();
  assert.deepEqual(copied, [], '메일 앱을 열지 못해 복사로 넘어가는 길도 계정을 다시 본다');
  assert.equal(h.renders, renders);
  assert.deepEqual([h.scene.detail.note, h.scene.detail.acts.some(a => a.busy)], ['한가람@example.com 앞으로 나갑니다.', false]);
  // 먼저 계정은 바뀌었는데 화면이 아직 다시 그려지지 않은 때의 누름도 새 계정의 것이 아니다
  h.account = 'c3';
  assert.equal(h.c('act:queue:quote:q1:sent'), false);
  assert.deepEqual(h.done, {});
  assert.equal(h.store.m.size, 0);
});

test('복사한 지 0.6초 동안 보냈어요는 흐리고 누름도 받지 않으며, 지나면 화면이 저절로 풀린다', async () => {
  const h = rig({ cards: [quote('q1', '한가람'), quote('q2', '정다온')], run: { queue: () => ({ ok: true, copied: true, note: '초안을 복사했습니다.' }) } });
  h.c('act:queue:quote:q1:copy'); await tick();
  assert.deepEqual([h.scene.detail.note, h.scene.detail.told, h.acts().at(-2)], ['초안을 복사했습니다.', true, 'queue:quote:q1:sent:off']);
  h.now += 200; h.c('act:queue:quote:q1:sent');
  assert.deepEqual([h.scene.detail.cur, h.done], ['queue:quote:q1', {}]);
  const before = h.renders;
  h.pass(COPY_GUARD_MS);
  assert.ok(h.renders > before, '막힌 단추를 푸는 화면 고침이 저절로 온다');
  assert.equal(h.acts().at(-2), 'queue:quote:q1:sent');
  h.c('act:queue:quote:q1:sent');
  assert.equal(h.scene.detail.cur, 'queue:quote:q2');
});

/* ── 가게 업무 ── */
test('가게 업무의 고르기는 본체가 받으면 줄을 접고, 실패하면 줄을 남기고 알린다. 되돌리기는 없다', async () => {
  const card = { id: 'sales_lead_a', kind: 'lead', title: '정다온님 재연락 동의 확인', detail: '원문을 확인하세요.', choices: [{ id: 'consent', label: '재연락 동의를 직접 확인했어요' }] };
  let answer = { ok: false, note: '가게 업무에서 끝내지 못했습니다.' };
  const h = rig({ opsCards: [card, { id: 'b1', kind: 'balance', title: '박서준님 잔금 안내', detail: '잔금', draft: '잔금 안내', choices: [] }], run: { ops: run => { if (answer.ok && run.choose) h.opsCards = h.opsCards.filter(c => c.id !== run.id); return answer; } } });
  h.c('act:ops:sales_lead_a:ch0'); await tick();
  assert.deepEqual(h.calls.at(-1), ['ops', { id: 'sales_lead_a', choose: 'consent' }]);
  assert.deepEqual([h.rows().length, h.scene.detail.note, h.scene.detail.fail], [2, '가게 업무에서 끝내지 못했습니다.', true]);
  answer = { ok: true, say: '가게 업무에 적었습니다.' };
  h.c('act:ops:sales_lead_a:ch0'); await tick();
  assert.deepEqual([h.rows(), h.scene.sel, h.scene.toast], [['ops:b1'], 'ops:b1', { text: '가게 업무에 적었습니다.', undo: false }]);
  // 끝냄을 모르는 줄의 보냈어요는 장부가 끝냄을 안다
  h.c('act:ops:b1:sent');
  assert.deepEqual([h.rows(), h.scene.toast], [[], { text: LIST_TEXT.sent, undo: true }]);
  assert.equal(JSON.parse(h.store.m.get(LIST_LEDGER_KEY + 'a1')).rows['ops:b1'].how, 'sent');
});

test('끝냈다는 소식에는 누른 단추가 실제로 한 일이 함께 간다. 무엇을 했는지 모르는 단추는 비워 둔다', async () => {
  const lead = { id: 'sales_lead_a', kind: 'lead', title: '정다온님께 답하기', detail: '원문을 확인하세요.', choices: [{ id: 'told', label: '직접 연락했어요' }, { id: 'done', label: '이 연락은 처리했어요' }] };
  const did = async (id, o) => { const h = rig({ run: { ops: run => { h.opsCards = (h.opsCards || []).filter(c => c.id !== run.id); return { ok: true }; } }, ...o }); assert.equal(h.c('act:' + id), true, id); await tick(); assert.equal(h.finished, 1, id); return [h.did.item, h.did.owner, h.did.how]; };
  assert.deepEqual(await did('queue:quote:q1:sent', { cards: [quote('q1', '한가람')] }), ['queue:replies', 'queue:quote:q1', 'sent']);
  assert.deepEqual(await did('queue:task:t1:failed:done', { cards: [work('task:t1:failed', '첫 일')] }), ['queue:task:t1:failed', 'queue:task:t1:failed', 'seen']);
  assert.equal((await did('ops:sales_lead_a:ch0', { opsCards: [lead] }))[2], 'sent');
  assert.equal((await did('ops:sales_lead_a:ch1', { opsCards: [lead] }))[2], '');
  assert.equal((await did('ops:b1:sent', { opsCards: [{ id: 'b1', kind: 'balance', title: '박서준님 잔금 안내', detail: '잔금', draft: '잔금 안내', choices: [] }] }))[2], 'sent');
  // 일감의 표시: 「봤어요」는 확인만 한 것이고 「고쳤어요」는 그 일을 한 것이다
  assert.deepEqual(['봤어요', '확인했어요', '고쳤어요', '채웠어요'].map(label => howOf({ label, run: { queue: { key: 'oss:d1:fail:x', act: 'done', kind: 'mark' } } })), ['seen', 'seen', '', '']);
  // 하지 않기로 골라 줄이 빠진 것은 끝낸 일이 아니다
  const none = rig({ cards: [work('firstrun:plan', '사업계획서 심사받기')], run: { queue: () => ({ ok: true, gone: true, pass: true, say: '계획서 없이 시작합니다.' }) } });
  assert.equal(none.c('act:queue:firstrun:plan:run'), true); await tick();
  assert.deepEqual([none.finished, none.calls.filter(([n]) => n === 'passed').length, none.scene.toast.text], [0, 1, '계획서 없이 시작합니다.']);
  // 가게 장부에 적는 일과 매출 장부의 돈
  const book = input => howOf({ label: '', run: { ops: { work: { section: 'ledger', input } } } });
  assert.deepEqual([{ op: 'sent' }, { op: 'deliver', rest: true }, { op: 'deposit' }, { op: 'payment' }, { op: 'follow', result: 'done' }, { op: 'follow', result: 'skip' }, { op: 'eve' }, { op: 'complete' }].map(book), ['sent', 'hand', 'paid', 'paid', 'again', 'left', 'eve', '']);
  assert.deepEqual([{ label: '받았어요', run: { ops: { money: {} } } }, { label: '이대로 두기', run: { ops: { money: {} } } }, { run: { ops: { mark: 'seen' } } }, { run: { fix: {} } }, {}, null].map(howOf), ['paid', '', 'seen', '', '', '']);
});

/* ── 장부 ── */
test('저장소에 쓰지 못하면 이번 실행 동안만 빼고, 상태줄에 한 번만 알린 뒤 저절로 거둔다', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')], store: memStore(true) });
  h.c('act:queue:task:t1:failed:done');
  assert.deepEqual([h.rows(), h.scene.foot.store], [['queue:task:t2:failed'], LIST_TEXT.store]);
  h.pass(LIST_TOAST_MS);
  assert.deepEqual([h.scene.toast, h.scene.foot.store], [null, LIST_TEXT.store], '알림보다 오래 선다');
  h.pass(LIST_STORE_MS - LIST_TOAST_MS);
  assert.equal(h.scene.foot.store, '');
  h.c('act:queue:task:t2:failed:done');
  assert.deepEqual([h.rows(), h.scene.foot.store], [[], ''], '두 번째는 알리지 않는다');
});

test('장부는 계정마다 따로이고, 계정이 바뀌면 고른 줄, 알림, 하는 중을 모두 새로 시작한다. 창 폭만 남는다', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')] });
  h.ctl.handle({ act: 'size', narrow: true });
  h.c('row:queue:task:t2:failed'); h.c('act:queue:task:t2:failed:done');
  h.account = 'b2'; h.done = {}; h.draw();
  assert.deepEqual([h.rows(), h.scene.sel, h.scene.toast, h.scene.narrow, h.scene.open], [['queue:task:t1:failed', 'queue:task:t2:failed'], 'queue:task:t1:failed', null, true, false]);
  assert.equal(h.timers.size, 0, '앞 계정의 알림 타이머는 거둔다');
  assert.equal(h.ctl.ledgerFor('a1'), null);
  h.account = null;
  assert.equal(h.draw(), null);
  assert.equal(h.c('row:queue:task:t1:failed'), false);
});

test('넘기기: 처음 할 일을 넘기면 다시 열 자리를 말하고, 되돌리면 돌아온다', () => {
  const h = rig({ setup: { firstrunDue: true, opsNoFolder: true }, sched: { ranOnce: false } });
  assert.deepEqual(h.rows(), ['setup:ops-folder', 'setup:firstrun']);
  h.c('row:setup:firstrun'); h.c('act:setup:firstrun:later');
  assert.deepEqual([h.rows(), h.scene.toast], [['setup:ops-folder'], { text: '처음 안내는 설정에서 언제든 다시 열 수 있습니다.', undo: true }]);
  assert.equal(h.key('undo'), true, 'Ctrl Z도 같은 되돌리기다');
  assert.equal(h.scene.sel, 'setup:firstrun');
  h.c('row:setup:ops-folder'); h.c('act:setup:ops-folder:later');
  assert.equal(h.scene.toast.text, LIST_TEXT.skipped);
  h.pass(LIST_TOAST_MS);
  assert.deepEqual([h.scene.toast, h.key('undo')], [null, false], '알림이 지나면 되돌리지 않는다');
});

/* ── 내 가게 정보 폼 ── */
const CANON = (over = {}, version = 3) => ({ ok: true, expectedVersion: version, sessionStamp: 's1', canon: { version, identity: { oneLiner: '', audience: '', ...over.identity }, offer: { products: '', pricing: '', ...over.offer } } });
const formRig = run => {
  const setups = [{ key: 'biz', setup: { title: '사업계획서 정본 채우기', line: '', open: { kind: 'nav', target: 'design' } } }];
  const h = rig({ canon: CANON(), run });
  const row = { key: 'biz', tone: 'warn', word: '확인 필요', value: '', unit: '', line: '', title: '사업', open: { kind: 'nav', target: 'design' }, checked: false, result: null, why: [], setup: setups[0].setup };
  const draw = h.draw;
  h.filled = false;
  h.draw = () => { h.scene = h.ctl.scene({ check: { office: { visible: true, rows: h.filled ? [] : [row] }, checkup: null, run: null, fixes: null, state: 'ready' }, queue: { queue: [], state: 'ready' }, setup: { canon: h.canon, state: 'ready' }, now: h.now }); return h.scene; };
  void draw; h.draw();
  h.type = (key, value) => h.ctl.handle({ act: 'field', key, value });
  h.value = key => h.scene.detail.fields.find(f => f.key === key).value;
  return h;
};
test('정본 폼: 빈 칸만이면 저장하지 않고, 고친 칸만 읽을 때의 판과 도장으로 보낸다', async () => {
  let saved = null;
  const h = formRig({ canonSave: input => { saved = input; h.canon = CANON({ identity: { oneLiner: '망원동 사진관' } }, 4); h.filled = true; return { ok: true, canon: h.canon.canon }; } });
  assert.equal(h.scene.sel, 'setup:canon');
  assert.equal(h.scene.detail.acts[0].off, true);
  assert.equal(h.c('act:setup:canon:save'), false);
  h.type('oneLiner', '망원동 사진관');
  assert.deepEqual([h.value('oneLiner'), h.scene.detail.acts[0].off], ['망원동 사진관', false]);
  // 적는 사이에 다른 읽기가 새 판을 가져와도 적기 시작한 때의 판으로 보낸다(본체가 어긋남을 안다)
  h.canon = CANON({ offer: { pricing: '5만 원' } }, 5); h.draw();
  h.c('act:setup:canon:save');
  assert.equal(h.scene.detail.acts[0].busy, true);
  await tick();
  assert.deepEqual(saved, { canon: { identity: { oneLiner: '망원동 사진관' } }, expectedVersion: 3, sessionStamp: 's1' });
  assert.deepEqual([h.rows(), h.scene.toast], [[], { text: LIST_TEXT.saved, undo: false }]);
});

test('정본 폼: 판이 어긋나면 적은 글을 지키고 바뀐 값을 칸 아래에 보이며, 다시 저장하면 새 판으로 보낸다', async () => {
  const sent = [];
  const h = formRig({ canonSave: input => { sent.push(input); return sent.length === 1 ? { ok: false, code: 'VERSION_CONFLICT', canon: CANON({ identity: { oneLiner: '다른 PC에서 적은 글' } }, 9).canon } : { ok: false, code: 'NETWORK' }; } });
  h.type('oneLiner', '망원동 사진관'); h.type('products', '가족사진');
  h.c('act:setup:canon:save'); await tick();
  const f = k => h.scene.detail.fields.find(x => x.key === k);
  assert.deepEqual([f('oneLiner').value, f('oneLiner').other, f('products').other], ['망원동 사진관', '다른 곳에서 적은 글: 다른 PC에서 적은 글', '']);
  assert.deepEqual([h.scene.detail.note, h.scene.detail.fail], [LIST_TEXT.conflict, true]);
  h.c('act:setup:canon:save'); await tick();
  assert.deepEqual([sent[0].expectedVersion, sent[1].expectedVersion], [3, 9]);
  assert.deepEqual([h.scene.detail.note, h.value('oneLiner')], [LIST_TEXT.saveFail, '망원동 사진관'], '저장하지 못해도 적은 글은 남는다');
});

test('정본 폼: 저장된 칸을 비운 채 다른 칸으로 옮겨도 지운 글이 되살아나지 않는다(카본 화면 검수 D3)', () => {
  const h = formRig({});
  h.canon = CANON({ identity: { oneLiner: '망원동 사진관' } }); h.draw();
  assert.equal(h.value('oneLiner'), '망원동 사진관');
  h.type('oneLiner', '');
  assert.equal(h.value('oneLiner'), '', '네 칸이 모두 비어도 정본에 적힌 칸을 비운 것은 고친 것이다');
  h.type('products', '가족사진');
  assert.deepEqual([h.value('oneLiner'), h.value('products')], ['', '가족사진']);
});

test('정본 폼: 적기 시작한 줄은 조건이 풀려도 남고, 칸을 모두 비우면 빠진다', () => {
  const h = formRig({});
  h.type('oneLiner', '망'); h.filled = true; h.draw();
  assert.deepEqual(h.rows(), ['setup:canon']);
  h.type('oneLiner', '');
  assert.deepEqual(h.rows(), []);
  assert.equal(h.type('nope', 'x'), false);
});

/* 웹에서 넣은 값(prefill, 2026-12-23). 실제 정본의 자리로 시험한다 */
const WEB = { oneLiner: '케이크 공방', products: '딸기 케이크, 레터링', pricing: '딸기 케이크 1호 42,000원, 레터링 추가금 3,000원' };
const webCanon = (v = {}, version = 3) => ({ ok: true, expectedVersion: version, sessionStamp: 's1',
  canon: { version, identity: { oneLiner: v.oneLiner || '' }, audience: { targetCustomers: v.targetCustomers || '' }, essence: { products: v.products || '', pricing: v.pricing || '' } } });
const fourOf = h => ['oneLiner', 'targetCustomers', 'products', 'pricing'].map(h.value);
const fill = (h, values = WEB) => { const ok = h.ctl.prefill(values); h.draw(); return ok; };
test('웹에서 넣은 값: 빈 칸에만 미리 적고, 사람이 저장을 누른 때에만 한 번 보낸다', async () => {
  const sent = [];
  const h = formRig({ canonSave: input => { sent.push(input); h.canon = webCanon({ ...WEB, oneLiner: '망원동 케이크 공방', targetCustomers: '돌잔치 앞둔 부모' }, 4); h.filled = true; return { ok: true, canon: h.canon.canon }; } });
  h.canon = webCanon({ targetCustomers: '돌잔치 앞둔 부모' });
  assert.equal(fill(h), true);
  assert.deepEqual(fourOf(h), ['케이크 공방', '돌잔치 앞둔 부모', WEB.products, WEB.pricing]);
  assert.deepEqual([h.scene.sel, h.scene.detail.acts[0].off, sent.length, h.scene.toast], ['setup:canon', false, 0, null]);
  h.type('oneLiner', '망원동 케이크 공방');
  h.c('act:setup:canon:save'); await tick();
  assert.deepEqual(sent, [{ canon: { identity: { oneLiner: '망원동 케이크 공방' }, essence: { products: WEB.products, pricing: WEB.pricing } }, expectedVersion: 3, sessionStamp: 's1' }]);
  assert.deepEqual([h.rows(), h.scene.toast.text], [[], LIST_TEXT.saved]);
});

test('웹에서 넣은 값: 저장된 글과 적던 글은 그대로 두고, 다시 넘기면 손대지 않은 칸만 새 값이 되며, 바꿀 칸이 없으면 알림으로 말한다', () => {
  const h = formRig({});
  h.canon = webCanon({ oneLiner: '망원동 사진관' }); h.draw();
  h.type('products', '가족사진');
  fill(h);
  assert.deepEqual(fourOf(h), ['망원동 사진관', '', '가족사진', WEB.pricing]);
  fill(h, { ...WEB, pricing: '치즈 케이크 1호 39,000원' });
  assert.deepEqual([fourOf(h), h.scene.toast], [['망원동 사진관', '', '가족사진', '치즈 케이크 1호 39,000원'], null]);
  h.type('pricing', '치즈 케이크 1호 40,000원');
  fill(h);
  assert.deepEqual([h.value('pricing'), h.scene.toast], ['치즈 케이크 1호 40,000원', { text: LIST_TEXT.webKept, undo: false }]);
});

test('웹에서 넣은 값: 정본을 읽은 뒤에 적고, 나중으로 넘긴 줄도 다시 서며, 좁은 창에서는 그 줄을 연다', () => {
  const h = formRig({});
  h.canon = webCanon(); h.draw();
  h.c('act:setup:canon:later');
  assert.equal(h.rows().includes('setup:canon'), false);
  h.ctl.handle({ act: 'size', narrow: true });
  h.canon = { ok: false, code: 'NETWORK' };
  fill(h);
  assert.equal(h.rows().includes('setup:canon'), false, '읽지 못한 동안에는 세우지 않는다');
  h.canon = webCanon(); h.draw();
  assert.deepEqual([h.rows()[0], h.scene.sel, h.scene.open, h.value('oneLiner')], ['setup:canon', 'setup:canon', true, '케이크 공방']);
  // 다음에 그릴 때 다시 적지 않는다. 지운 칸은 지운 채로 있다
  h.type('oneLiner', ''); h.draw();
  assert.equal(h.value('oneLiner'), '');
});

test('웹에서 넣은 값: 저장이 겹치면 다른 곳에서 그 사이 적은 글을 살리고, 사람이 고친 칸은 전처럼 지킨다', async () => {
  const sent = [];
  const h = formRig({ canonSave: input => { sent.push(input); return sent.length === 1 ? { ok: false, code: 'VERSION_CONFLICT', canon: webCanon({ oneLiner: '다른 PC의 하는 일', pricing: '다른 PC의 가격' }, 9).canon } : { ok: false, code: 'NETWORK' }; } });
  h.canon = webCanon(); fill(h);
  h.type('oneLiner', '망원동 케이크 공방');
  h.c('act:setup:canon:save'); await tick();
  const other = k => h.scene.detail.fields.find(x => x.key === k).other;
  assert.deepEqual([h.value('pricing'), other('pricing')], ['다른 PC의 가격', ''], '웹에서 와서 손대지 않은 칸');
  assert.deepEqual([h.value('oneLiner'), other('oneLiner'), h.value('products')], ['망원동 케이크 공방', '다른 곳에서 적은 글: 다른 PC의 하는 일', WEB.products]);
  h.c('act:setup:canon:save'); await tick();
  assert.deepEqual([sent[1].expectedVersion, sent[1].canon.essence], [9, { products: WEB.products, pricing: '다른 PC의 가격' }]);
  // 살린 글은 웹에서 다시 넘겨 와도 그대로다
  fill(h, { ...WEB, pricing: '치즈 케이크 1호 39,000원' });
  assert.equal(h.value('pricing'), '다른 PC의 가격');
});

test('웹에서 넣은 값: 계정이 바뀌면 남지 않고, 계정이 없으면 받지 않는다', () => {
  const h = formRig({});
  h.canon = { ok: false }; fill(h);
  h.account = 'b2'; h.canon = webCanon(); h.draw();
  assert.deepEqual(fourOf(h), ['', '', '', '']);
  assert.equal(h.ctl.prefill(null), false);
  h.account = null;
  assert.equal(h.ctl.prefill(WEB), false);
});

test('방금 만든 첫 견적으로 미리 적은 칸: 네 칸이 모두 비어 있을 때만 적고 견적에서 왔다고 말한다. 적어 둔 것이 있으면 아무 말 없이 그대로 둔다', () => {
  const QUOTE = { products: '레몬 케이크', pricing: '레몬 케이크 2호 48,000원' }, h = formRig({});
  h.canon = webCanon(); h.draw();
  assert.equal(h.ctl.prefill(QUOTE, 'quote'), true); h.draw();
  assert.deepEqual(fourOf(h), ['', '', QUOTE.products, QUOTE.pricing]);
  assert.deepEqual([h.scene.detail.lead, h.scene.toast], ['방금 견적에 적은 상품과 가격을 채워 두었습니다. 비어 있는 칸만 적고 저장하면 됩니다.', null]);
  // 고치거나 지운 칸은 다시 그려도 그대로다
  h.type('pricing', ''); h.draw();
  assert.equal(h.value('pricing'), '');
  for (const [name, set] of [['적어 둔 정보', g => { g.canon = webCanon({ oneLiner: '망원동 케이크 공방' }); g.draw(); }], ['적던 글', g => { g.canon = webCanon(); g.draw(); g.type('oneLiner', '망원동'); }]]) {
    const g = formRig({});
    set(g);
    const was = fourOf(g);
    g.ctl.prefill(QUOTE, 'quote'); g.draw();
    assert.deepEqual([fourOf(g), g.scene.toast], [was, null], name);
  }
  // 나중으로 넘긴 줄을 견적 때문에 다시 세우지 않는다
  const n = formRig({});
  n.canon = webCanon(); n.draw(); n.c('act:setup:canon:later');
  n.ctl.prefill(QUOTE, 'quote'); n.draw();
  assert.equal(n.rows().includes('setup:canon'), false);
});

/* ── 고르기와 키 ── */
test('위아래 키는 보이는 차례를 옮기고 끝에서 멈추며, Ctrl Enter는 노란 단추를 누른다', async () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')], opsCards: [{ id: 't1', kind: 'tax', title: '부가세', detail: '영수증', choices: [{ id: 'ready', label: '준비했어요' }] }], run: { queue: () => ({ ok: true, note: '다시 시작했습니다.' }) } });
  assert.deepEqual(h.rows(), ['queue:task:t1:failed', 'queue:task:t2:failed'], '이번 주 안에 할 일은 접혀 있다');
  h.key('up'); assert.equal(h.scene.sel, 'queue:task:t1:failed');
  h.key('down'); h.key('down'); assert.equal(h.scene.sel, 'queue:task:t2:failed');
  h.c('week'); h.key('down'); assert.equal(h.scene.sel, 'ops:t1');
  h.c('row:queue:task:t1:failed');
  assert.equal(h.key('go'), true); await tick();
  assert.deepEqual(h.calls.filter(c => c[0] === 'queue'), [['queue', 'task:t1:failed', 'run']]);
  assert.equal(h.scene.detail.note, '다시 시작했습니다.');
});

test('오른쪽 클릭 메뉴는 그 줄에 서고 같은 동작을 부르며, Esc로 닫힌다', () => {
  const h = rig({ setup: { firstrunDue: true, opsNoFolder: true } });
  assert.equal(h.key('menu', 'row:setup:firstrun'), true);
  assert.deepEqual([h.scene.menu.id, h.scene.menu.items, h.scene.sel], ['setup:firstrun', ['menu-open', 'menu-orig', 'menu-skip'], 'setup:ops-folder'], '메뉴를 열어도 고른 줄은 그대로다');
  assert.equal(h.key('esc'), true);
  assert.equal(h.scene.menu, null);
  assert.equal(h.key('menu', 'row:setup:none'), false);
  h.key('menu', 'row:setup:firstrun'); h.c('menu-skip');
  assert.deepEqual([h.rows(), h.scene.menu], [['setup:ops-folder'], null]);
  // 다른 줄을 보면서 메뉴로 넘기셔도 보던 줄에 그대로 있는다. 보던 줄을 넘기셨을 때만 옆 줄로 간다
  const g = rig({ cards: [1, 2, 3, 4].map(n => work(`task:t${n}:failed`, `일 ${n}`)) }), row = n => `queue:task:t${n}:failed`;
  for (const [cur, gone, next] of [[3, 4, 3], [3, 1, 3], [3, 3, 2]]) {
    g.c('row:' + row(cur)); g.key('menu', 'row:' + row(gone)); g.c('menu-skip');
    assert.deepEqual([g.scene.sel, g.rows().includes(row(gone))], [row(next), false]);
  }
});

test('창 폭은 로그인하지 않은 동안 받은 것도 지킨다. 보기는 같은 폭을 다시 보내지 않는다(카본 화면 검수 D4)', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일')] });
  h.account = null;
  assert.equal(h.draw(), null);
  assert.equal(h.ctl.handle({ act: 'size', narrow: true }), true);
  assert.equal(h.ctl.handle({ act: 'c', id: 'row:queue:task:t1:failed' }), false, '다른 누름은 여전히 받지 않는다');
  h.account = 'a1'; h.draw();
  assert.equal(h.scene.narrow, true);
  h.c('row:queue:task:t1:failed');
  assert.equal(h.scene.open, true, '좁은 판이라 줄을 누르면 자세히가 덮는다');
});

test('좁은 판: 줄을 누르면 자세히가 덮고, Esc와 목록 단추로 돌아오고, 넓어지면 덮개가 풀린다', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')] });
  h.ctl.handle({ act: 'size', narrow: true });
  assert.deepEqual([h.scene.open, h.scene.detail], [false, null]);
  h.c('row:queue:task:t2:failed');
  assert.deepEqual([h.scene.open, h.scene.detail.id], [true, 'queue:task:t2:failed']);
  assert.equal(h.key('down'), false, '좁은 판에서 방향키는 줄 사이를 옮기지 않는다');
  h.c('prev'); assert.equal(h.scene.detail.id, 'queue:task:t1:failed');
  assert.equal(h.key('esc'), true); assert.equal(h.scene.open, false);
  h.c('row:queue:task:t1:failed'); h.c('back'); assert.equal(h.scene.open, false);
  h.c('row:queue:task:t1:failed'); h.ctl.handle({ act: 'size', narrow: false });
  assert.deepEqual([h.scene.open, h.scene.narrow, !!h.scene.detail], [false, false, true]);
});

test('다 읽은 뒤 고른 줄은 더 급한 일이 들어와도 바뀌지 않고, 읽는 중에는 붙잡지 않으며, 괜찮은 것 판은 새 일에 자리를 내준다', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일')], states: { ops: 'loading' } });
  h.cards = [quote('q1', '한가람'), ...h.cards]; h.draw();
  assert.equal(h.scene.sel, 'queue:replies', '아직 읽는 중이면 가장 급한 줄을 고른다');
  h.states.ops = 'ready'; h.cards = h.cards.slice(1); h.draw();
  assert.equal(h.scene.sel, 'queue:task:t1:failed');
  h.cards = [quote('q1', '한가람'), ...h.cards]; h.draw();
  assert.deepEqual([h.rows()[0], h.scene.sel], ['queue:replies', 'queue:task:t1:failed'], '보던 일은 그대로 있다');
  h.cards = [h.cards[0]]; h.draw();
  assert.equal(h.scene.sel, 'queue:replies', '보던 일이 사라지면 남은 옆 줄이다');
});

test('보던 줄이 저절로 빠지면 맨 위로 뛰지 않고 바로 뒤 줄을, 뒤가 없으면 바로 앞 줄을 고른다. 접은 묶음의 줄은 빠진 것이 아니다', () => {
  const ids = ['t1', 't2', 't3', 't4'], id = k => `queue:task:${k}:failed`;
  const h = rig({ cards: ids.map(k => work(`task:${k}:failed`, k + ' 일')), opsCards: [{ id: 'shop-1', kind: 'shop', title: '가게 소개 글 고치기', detail: '지금 글에 영업시간이 없습니다.', draft: '평일 10시부터 7시까지 엽니다.', choices: [] }] });
  const drop = k => { h.cards = h.cards.filter(c => c.key !== `task:${k}:failed`); h.draw(); return h.scene.sel; };
  h.c('row:' + id('t2'));
  assert.equal(drop('t2'), id('t3'), '바로 뒤 줄');
  assert.equal(drop('t3'), id('t4'), '이어서 빠져도 같다');
  assert.equal(drop('t4'), id('t1'), '뒤가 없으면 바로 앞 줄');
  // 좁은 판에서 마지막 줄까지 빠지면 덮개도 걷는다
  h.ctl.handle({ act: 'size', narrow: true }); h.c('row:' + id('t1'));
  assert.equal(h.scene.open, true);
  drop('t1');
  assert.deepEqual([h.scene.open, h.scene.count], [false, 0]);
  // 이번 주 묶음을 접어 가려진 줄: 옆 줄로 옮기지 않고 보이는 첫 줄이다
  const w = rig({ cards: ids.slice(0, 2).map(k => work(`task:${k}:failed`, k + ' 일')), opsCards: h.opsCards });
  w.c('week');
  const week = w.scene.bands.week.rows[0].id;
  w.c('row:' + week);
  assert.equal(w.scene.sel, week);
  w.c('week');
  assert.equal(w.scene.sel, id('t1'));
  // 알림함이나 사무실이 접어 둔 이번 주의 줄을 부르면 펼쳐서 그 줄을 고른다. 없는 줄을 부르면 접힌 채로 둔다
  w.ctl.select('ops:none'); w.draw();
  assert.deepEqual([w.scene.bands.week.open, w.scene.sel], [false, id('t1')]);
  w.ctl.select(week); w.draw();
  assert.deepEqual([w.scene.bands.week.open, w.scene.sel], [true, week]);
});

/* ── 점검 줄의 그 자리 단추(본체의 todayFixAct가 상태를 쥔다) ── */
test('바로 끝낼 수 없는 점검 줄도 오늘은 넘길 수 있다. 그날에는 숨고 되돌리면 서며, 다음 날 남아 있으면 다시 선다', () => {
  const pc = { key: 'pc', tone: 'warn', word: '확인 필요', value: '', unit: '', line: '보안 항목 1건 확인 필요', title: 'pc', open: { kind: 'aside', key: 'pc' }, why: [], bits: [] };
  const h = rig({ check: { checkup: { visible: true, actions: {}, rows: [pc] }, office: null, run: null } });
  const off = () => h.ctl.tally('a1').off;
  assert.deepEqual([h.rows(), h.acts(), off()], [['check:pc'], ['check:pc:open', 'check:pc:skip'], 0]);
  assert.equal(h.c('act:check:pc:skip'), true);
  assert.deepEqual([h.rows(), h.scene.toast, h.finished, off()], [[], { text: '오늘은 넘겼습니다.', undo: true }, 0, 1], '넘긴 것은 끝낸 것이 아니다');
  assert.equal(h.c('undo'), true);
  assert.deepEqual([h.rows(), off()], [['check:pc'], 0]);
  h.c('act:check:pc:skip');
  h.now = new Date(NOW).setHours(23, 50, 0, 0); h.draw();
  assert.deepEqual(h.rows(), []);
  h.now += 20 * 6e4; h.draw();
  assert.deepEqual([h.rows(), off()], [['check:pc'], 0], '날이 바뀌면 다시 선다');
});
test('그 자리 단추가 잘 끝나 줄이 빠지면 다음 줄을 고르고 알림이 결과를 말하며, 줄이 남았거나 계정이 바뀌었으면 알림을 세우지 않는다', () => {
  const row = key => ({ key, tone: 'warn', word: '확인 필요', value: '', unit: '', line: key + ' 줄', title: key, open: { kind: 'room', key }, why: [], bits: [] });
  const board = keys => ({ checkup: { visible: true, actions: {}, rows: keys.map(row) }, office: null, run: null, fixes: { ai: { id: 'reread', label: '다시 읽기' } } });
  let tell = null;
  const h = rig({ check: board(['backup', 'ai', 'update']), run: { fix: (p, fn) => { tell = fn; return true; } } });
  assert.deepEqual(h.rows(), ['check:backup', 'check:ai', 'check:update'], '시험의 줄 차례');
  h.c('row:check:ai');
  assert.equal(h.c('act:check:ai:fix'), true);
  assert.deepEqual(h.calls.at(-1), ['fix', { key: 'ai', id: 'reread', step: '' }]);
  // 다시 읽었는데도 줄이 남았으면 결과는 자세히가 말한다
  h.check = { ...board(['backup', 'ai', 'update']), fixes: { ai: { id: 'reread', label: '다시 읽기', note: '다시 읽었습니다.' } } }; h.draw();
  assert.deepEqual([tell('다시 읽었습니다.'), h.scene.toast, h.scene.detail.note], [false, null, '다시 읽었습니다.']);
  // 본체가 판을 다시 읽는 사이 줄이 먼저 빠지고, 그 뒤에 결과가 온다
  h.c('act:check:ai:fix');
  h.check = board(['backup', 'update']); h.draw();
  assert.equal(h.scene.sel, 'check:update');
  assert.deepEqual([tell('다시 읽었습니다.'), h.scene.toast, h.scene.sel], [true, { text: '다시 읽었습니다.', undo: false }, 'check:update']);
  // 하는 중은 줄에도 선다
  h.check = { ...board(['ai']), fixes: { ai: { id: 'reread', label: '다시 읽기', busy: true } } }; h.draw();
  assert.deepEqual([h.scene.bands.now.rows[0].meta, h.scene.detail.acts[0].busy], ['하는 중', true]);
  const late = tell;
  h.account = 'b2'; h.draw();
  assert.deepEqual([late('다시 읽었습니다.'), h.scene.toast], [false, null]);
});

test('끝냈을 때의 소리와 표정은 사람이 일을 끝낸 때만 한 번 나고, 넘기기와 되돌리기와 실패에는 나지 않는다', async () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')], setup: { opsNoFolder: true }, run: { queue: () => ({ ok: false }) } });
  h.c('row:setup:ops-folder');
  assert.equal(h.c('act:setup:ops-folder:later'), true);
  assert.deepEqual([h.rows().includes('setup:ops-folder'), h.finished], [false, 0], '나중에 하기');
  h.c('row:queue:task:t1:failed');
  h.c('act:queue:task:t1:failed:run'); await tick();
  assert.deepEqual([h.finished, h.scene.detail.fail], [0, true], '답이 실패면 나지 않는다');
  h.c('act:queue:task:t1:failed:done');
  assert.equal(h.finished, 1);
  h.c('undo');
  assert.equal(h.finished, 1);
});

test('원천이 끝냄을 안 일: 앞 장면에 서 있던 줄이면 되돌리기 없는 알림 한 줄로 말하고, 없던 줄이거나 할 말이 없으면 말하지 않는다', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')] });
  assert.equal(h.ctl.ended('queue:task:t9:failed', '다시 시작했습니다.'), false, '서 있지 않던 줄');
  assert.equal(h.ctl.ended('queue:task:t1:failed', ''), false, '할 말이 없는 일');
  assert.equal(h.scene.toast, null);
  // 본체는 목록을 다시 그리기 바로 앞에 부른다
  h.cards = [h.cards[1]];
  assert.equal(h.ctl.ended('queue:task:t1:failed', '첫 일을 다시 시작했습니다.'), true);
  h.draw();
  assert.deepEqual([h.scene.toast, h.scene.sel, h.rows()], [{ text: '첫 일을 다시 시작했습니다.', undo: false }, 'queue:task:t2:failed', ['queue:task:t2:failed']]);
  h.pass(LIST_TOAST_MS + 1);
  assert.equal(h.scene.toast, null, '저절로 거둔다');
  // 문의는 묶음 줄 하나로 서 있으므로 묶음이 서 있었으면 말한다
  const q = rig({ cards: [quote('t1', '한가람')] });
  assert.deepEqual(q.rows(), ['queue:replies']);
  assert.equal(q.ctl.ended('queue:quote:t1', '한가람님께 견적 답장을 보냈습니다.'), true);
  // 계정이 바뀌었으면 새 계정의 목록에 앞 계정의 말이 서지 않는다
  q.account = 'b2';
  assert.equal(q.ctl.ended('queue:quote:t1', '한가람님께 견적 답장을 보냈습니다.'), false);
});

test('다른 길에서 온 줄 고르기와 떠날 때의 정리, 고정 단추와 시각 묻기', () => {
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), work('task:t2:failed', '둘째 일')], sched: { ask: true, askSay: '옮길까요?', ranOnce: true } });
  assert.equal(h.ctl.select('queue:task:t2:failed'), true); h.draw();
  assert.equal(h.scene.sel, 'queue:task:t2:failed');
  h.ctl.select('queue:gone'); h.draw();
  assert.equal(h.scene.sel, 'queue:task:t1:failed', '없는 줄이면 보이는 첫 줄이다');
  h.key('menu', 'row:queue:task:t1:failed'); h.ctl.leave(); h.draw();
  assert.equal(h.scene.menu, null);
  assert.equal(h.scene.foot.ask, true);
  h.c('ask-move');
  assert.deepEqual([h.calls.at(-1), h.scene.toast], [['ask', 'move'], { text: LIST_TEXT.moved, undo: false }]);
  assert.equal(h.c('sweep'), false, '점검 줄이 없으면 점검 단추는 흐리고 부르지 않는다');
  assert.equal(h.c('없는 열쇠'), false);
  h.ctl.dispose();
  assert.deepEqual([h.c('row:queue:task:t1:failed'), h.timers.size], [false, 0]);
});

test('AI 계정 묶음: 보던 계정이 묶음에 들거나 묶음이 풀려도 그대로 보이고, 다른 방에서 끝난 것은 알림 한 줄로 말한다', () => {
  const login = id => ({ key: 'login:' + id, svc: id, since: NOW - 36e5, say: `${id} 계정에 다시 로그인해야 합니다.`, todo: `${id} 계정에 다시 로그인하기`, then: '계정 관리에서 다시 로그인하면 남은 양을 다시 읽습니다.', done: `${id} 계정에 다시 로그인했습니다.`, acts: [{ id: 'go', label: '계정 관리 열기', kind: 'go', run: { aside: 'manage' } }] });
  const h = rig({ cards: [work('task:t1:failed', '첫 일'), login('b')] });
  h.c('row:queue:login:b');
  assert.equal(h.scene.sel, 'queue:login:b');
  h.cards = [h.cards[0], login('a'), login('b')]; h.draw();
  assert.deepEqual([h.scene.sel, h.scene.detail.cur, h.rows().includes('queue:login:b')], ['queue:accounts', 'queue:login:b', false], '보던 계정이 묶음 안에서 펼쳐 있다');
  assert.equal(h.c('act:queue:login:b:go'), true);
  assert.deepEqual(h.calls.at(-1).slice(0, 3), ['queue', 'login:b', 'go'], '단추는 그 계정의 것이다');
  h.c('ask:queue:login:a');
  assert.equal(h.scene.detail.cur, 'queue:login:a');
  // 계정 관리에서 a에 로그인하고 돌아왔다. 하나만 남아 묶음이 풀린다
  assert.equal(h.ctl.ended('queue:login:a', 'a 계정에 다시 로그인했습니다.'), true);
  h.cards = [h.cards[0], login('b')]; h.draw();
  assert.deepEqual([h.scene.sel, h.scene.toast.text], ['queue:login:b', 'a 계정에 다시 로그인했습니다.']);
  assert.equal(h.ctl.ended('queue:login:z', '없던 일'), false, '서 있지 않던 줄은 말하지 않는다');
});

test('알림함에서 온 견적 문의는 문의 묶음을 고르고 그 문의를 펼친다', () => {
  const h = rig({ cards: [quote('q1', '한가람'), quote('q2', '정다온')] });
  assert.equal(h.ctl.select('queue:replies', 'queue:quote:q2'), true); h.draw();
  assert.deepEqual([h.scene.sel, h.scene.detail.cur], ['queue:replies', 'queue:quote:q2']);
  h.ctl.select('queue:replies', 'queue:quote:gone'); h.draw();
  assert.equal(h.scene.detail.cur, 'queue:quote:q1', '이미 보낸 문의면 첫 문의를 펼친다');
});

/* ── 점검 판정의 기억(3-3 ①) ── */
test('앱을 다시 켜도 어젯밤에 찾은 경고와 괜찮은 것이 남고, 계정마다 따로 쥐며, 다시 점검해 나으면 빠진다', () => {
  const store = memStore(), bit = (text, bad) => ({ text, bad });
  const pc = (tone, more = {}) => ({ key: 'pc', tone, word: { ok: '양호', warn: '확인 필요', idle: '점검 전' }[tone], value: '', unit: '', line: '', title: '내 PC', open: { kind: 'aside', key: 'pc' }, why: [], bits: [bit(tone === 'warn' ? '보안 항목 1건 확인 필요' : '보안 항목 양호', tone === 'warn')], ...more });
  const tool = (tone, more = {}) => ({ key: 'runtime', tone, word: tone === 'ok' ? '정상' : '점검 전', value: '', unit: '', line: '', title: 'AI 도구', open: null, why: [], bits: [], ...more });
  const check = (...rows) => ({ checkup: { visible: true, actions: {}, rows }, officeTrust: true, unread: [] });
  const cold = check(pc('idle', { unread: true }), tool('idle', { unread: true }));
  const night = rig({ store, check: check(pc('warn'), tool('ok')) });
  assert.deepEqual(night.rows(), ['check:pc']);
  const saved = store.m.get(LIST_SEEN_KEY + 'a1');
  assert.deepEqual(JSON.parse(saved), { v: 1, rows: { pc: { tone: 'warn', word: '확인 필요', line: '보안 항목 1건 확인 필요', bits: [bit('보안 항목 1건 확인 필요', true)] }, runtime: { tone: 'ok', word: '정상', line: '', bits: [] } } });
  // 같은 판정이면 다시 쓰지 않는다
  let writes = 0; const set = store.set; store.set = function (k, v) { if (k.startsWith(LIST_SEEN_KEY)) writes += 1; return set.call(this, k, v); };
  night.draw(); night.draw();
  assert.equal(writes, 0);
  const morning = rig({ store, check: cold });
  assert.deepEqual([morning.rows(), morning.scene.fine.label], [['check:pc'], '괜찮은 것 1가지']);
  assert.equal(writes, 0, '비어 있는 판이 저장한 판정을 지우지 않는다');
  // 다른 계정에는 보이지 않고, 돌아오면 그대로다
  morning.account = 'b2'; morning.draw();
  assert.deepEqual([morning.rows(), morning.scene.fine.label], [[], '괜찮은 것 0가지, 확인하지 못한 것 2가지']);
  morning.account = 'a1'; morning.draw();
  assert.deepEqual(morning.rows(), ['check:pc']);
  // 다시 점검해 나았으면 빠지고, 다시 켜도 괜찮은 것이다
  morning.check = check(pc('ok'), tool('ok')); morning.draw();
  assert.deepEqual(morning.rows(), []);
  assert.deepEqual([rig({ store, check: cold }).rows(), rig({ store, check: cold }).scene.fine.label], [[], '괜찮은 것 2가지']);
  // 저장한 글이 깨졌거나 쓰지 못해도 목록은 선다
  store.m.set(LIST_SEEN_KEY + 'a1', '{깨짐');
  assert.equal(rig({ store, check: cold }).scene.fine.label, '괜찮은 것 0가지, 확인하지 못한 것 2가지');
  assert.deepEqual(rig({ store: memStore(true), check: check(pc('warn'), tool('ok')) }).rows(), ['check:pc']);
});

/* ── 모은 자료: 공고 원문 열기(12-16) ── */
test('공고 줄의 원문 열기는 번호 둘을 처리기에 넘기고, 줄을 남긴 채 결과 한 줄을 그 줄에 세운다', async () => {
  const RC = '20261215T010000Z-00000000-0000-4000-8000-0000000000c1', cid = 'aaaaaaaaaaaaaaa1';
  const day = n => new Date(NOW + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
  const snap = { ok: true, read: { id: RC, picks: [{ id: cid, title: '청년 창업 지원', url: 'https://www.k-startup.go.kr/a1', fit: 80, deadline: day(2), organizer: '창업진흥원' }] } };
  const d = defer();
  let answer = { ok: false, note: '공고 출처 목록에 없는 사이트의 공고라 열지 않았습니다.' };
  const h = rig({ collect: snap, run: { collect: async () => { await d.p; return answer; } } });
  h.c('week');
  const row = 'collect:' + cid;
  h.c('row:' + row);
  assert.deepEqual(h.acts(), [row + ':look', row + ':source', row + ':skip']);
  h.c('act:' + row + ':source');
  assert.deepEqual(h.calls.at(-1), ['collect', { readId: RC, contestId: cid }]);
  assert.deepEqual(h.acts(), [row + ':look', row + ':source:off:busy', row + ':skip'], '답을 기다리는 동안 그 단추만 흐리고 바쁘다');
  d.resolve(); await tick(); await tick();
  assert.deepEqual([h.rows().includes(row), h.scene.detail.note, h.scene.detail.fail], [true, '공고 출처 목록에 없는 사이트의 공고라 열지 않았습니다.', true]);
  answer = { ok: true, note: '공고 원문을 브라우저에서 열었습니다.' };
  h.c('act:' + row + ':source'); await tick(); await tick();
  assert.deepEqual([h.rows().includes(row), h.scene.detail.note, h.scene.detail.fail, h.scene.toast], [true, '공고 원문을 브라우저에서 열었습니다.', false, null], '열어도 줄은 남고 알림 대신 그 줄에 한 줄');
  // 처리기가 없으면 줄을 남기고 쉬운 말로 알린다
  const none = rig({ collect: snap });
  none.c('week'); none.c('row:' + row); none.c('act:' + row + ':source'); await tick(); await tick();
  assert.deepEqual([none.rows().includes(row), none.scene.detail.note, none.scene.detail.fail], [true, LIST_TEXT.cant, true]);
});

test('넘긴 공고를 되돌리면 본체가 판에 다시 넣을 때까지 다른 줄을 붙잡지 않고, 돌아오면 그 공고를 고른다(1단계 화면 검수 F1)', async () => {
  const day = n => new Date(NOW + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
  const notice = (no, title, d) => ({ no, title, agency: '창업진흥원', deadline: day(d) });
  const box = { rows: [notice('PBLN_1', '첫 공고', 2), notice('PBLN_2', '둘째 공고', 3), notice('PBLN_3', '셋째 공고', 4)] };
  // 본체처럼 넘기면 판에서 빼고 다시 읽는다. 되돌림은 본체 답이 늦어 그동안 판에 없다
  const h = rig({ bots: () => ({ ok: true, on: true, open: true, ready: true, rows: box.rows }), run: { bot: p => { if (p.type === 'skip') box.rows = box.rows.filter(r => r.no !== p.no); return { ok: true }; } } });
  const row = no => 'collect:bot-' + no;
  h.c('week');
  h.c('row:' + row('PBLN_2'));
  assert.equal(h.scene.sel, row('PBLN_2'));
  h.c('act:' + row('PBLN_2') + ':skip'); await tick(); h.draw();
  assert.deepEqual([h.rows().includes(row('PBLN_2')), h.calls.filter(c => c[0] === 'bot').map(c => c[1].type)], [false, ['skip']]);
  assert.equal(h.c('undo'), true); await tick(); h.draw(); h.draw();
  assert.deepEqual([h.rows().includes(row('PBLN_2')), h.calls.filter(c => c[0] === 'bot').map(c => c[1].type)], [false, ['skip', 'unskip']], '본체가 다시 넣기 전에는 줄이 없다');
  box.rows = [...box.rows, notice('PBLN_2', '둘째 공고', 3)]; h.draw();
  assert.equal(h.scene.sel, row('PBLN_2'), '돌아온 공고를 고른다');
  // 기다리는 동안 사람이 다른 줄을 고르면 그 줄을 지킨다
  h.c('act:' + row('PBLN_2') + ':skip'); await tick(); h.draw();
  h.c('undo'); await tick(); h.draw();
  h.c('row:' + row('PBLN_3'));
  box.rows = [...box.rows, notice('PBLN_2', '둘째 공고', 3)]; h.draw();
  assert.equal(h.scene.sel, row('PBLN_3'));
});

test('답이 next를 주면 그 줄의 노란색이 그 단추로 옮겨 가고, 끝내면 지운다', async () => {
  const h = rig({ cards: [quote('q1', '한가람'), quote('q2', '정다온')], run: { queue: () => ({ ok: true, next: 'sent', note: '파일을 만들었습니다.' }) } });
  const yellow = () => h.scene.detail.acts.filter(a => a.go).map(a => a.id);
  assert.notDeepEqual(yellow(), ['queue:quote:q1:sent']);
  h.c('act:queue:quote:q1:copy'); await tick();
  assert.deepEqual([h.scene.detail.note, yellow()], ['파일을 만들었습니다.', ['queue:quote:q1:sent']]);
  h.c('act:queue:quote:q1:sent');
  assert.equal(h.scene.detail.cur, 'queue:quote:q2');
  assert.deepEqual(yellow().filter(id => id.startsWith('queue:quote:q1')), []);
});

test('답이 오기 전에 다른 문의로 옮겼다가 돌아와도 노란색이 다음 단추로 옮겨 가 있다', async () => {
  const d = defer();
  const h = rig({ cards: [quote('q1', '한가람'), quote('q2', '정다온')], run: { queue: async () => { await d.p; return { ok: true, next: 'sent', note: '파일을 만들었습니다.' }; } } });
  const yellow = () => h.scene.detail.acts.filter(a => a.go).map(a => a.id);
  h.c('act:queue:quote:q1:copy');
  h.c('ask:queue:quote:q2');
  assert.equal(h.scene.detail.cur, 'queue:quote:q2');
  d.resolve(); await tick(); await tick();
  h.c('ask:queue:quote:q1');
  assert.deepEqual([h.scene.detail.cur, yellow()], ['queue:quote:q1', ['queue:quote:q1:sent']]);
});

/* ── 요금제 돈 줄(2단계 설계 10장): 요금제 조종기(solio-plan-ctl.mjs)가 줄 계약의 꼴로 세워 건넨다 ── */
test('요금제 돈 줄: 늦은 결제는 지금 묶음에 서서 내 가게에서 보기를 열기 길로 보내고, 독자 특전 끝은 이번 주에 서서 나중에 하기로 접고 되돌리면 다시 선다', () => {
  const day = n => new Date(NOW + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
  const late = { sell: true, bought: true, plan: 'basic', from: 'paid', late: { until: day(5), again: day(1), won: 19900 }, credits: { left: 0 } };
  const h = rig({ plan: planTodayItems(planTodayRows(late, NOW)) });
  assert.deepEqual(h.rows(), ['ops:plan-late']);
  h.c('row:ops:plan-late');
  assert.deepEqual(h.acts(), ['ops:plan-late:look', 'ops:plan-late:skip']);
  h.c('act:ops:plan-late:look');
  assert.deepEqual(h.calls.at(-1), ['open', { kind: 'shop-plan' }]);
  assert.ok(h.rows().includes('ops:plan-late'), '보러 가도 줄은 남는다');

  const reader = { sell: false, bought: false, plan: 'free', from: 'reader', readerUntil: day(2), credits: { left: 0 } };
  const w = rig({ plan: planTodayItems(planTodayRows(reader, NOW)) });
  w.c('week');
  assert.deepEqual(w.rows(), ['ops:plan-reader']);
  w.c('row:ops:plan-reader');
  assert.deepEqual(w.acts(), ['ops:plan-reader:look', 'ops:plan-reader:later']);
  w.c('act:ops:plan-reader:later');
  assert.deepEqual(w.rows(), []);
  assert.equal(w.scene.toast?.undo, true);
  assert.equal(w.c('undo'), true);
  assert.deepEqual(w.rows(), ['ops:plan-reader']);
  // 끝나는 날이 바뀌면(지문이 다르면) 넘긴 줄도 다시 선다
  w.c('row:ops:plan-reader'); w.c('act:ops:plan-reader:later');
  assert.deepEqual(w.rows(), []);
  w.plan = planTodayItems(planTodayRows({ ...reader, readerUntil: day(3) }, NOW));
  w.draw();
  assert.deepEqual(w.rows(), ['ops:plan-reader']);
});
