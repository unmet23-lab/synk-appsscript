// 솔리오 「오늘」 한 장씩 보기의 하루 차례(renderer/solio-today-deck.mjs). 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AWAY_MS, BOOT_FIRST_MS, BOOT_MS, CHEER_MONEY_MS, CHEER_MS, DAY_KEY, DECK_TOAST_MS, FIRST_BEAT_MS, HELLO_BEAT_MS, HELLO_FIRST_MS, KEEP_KEY, KEEP_MS, KEEPS, LOOK_KEY, POKE_MS,
  cheerSay, createTodayDeckCtl, dayRead, firstSay, giveSay, helloHead, keepRead, keepsOf, kindOf, lookOf, nextKeep, pokeSay } from '../renderer/solio-today-deck.mjs';
import { createTodayDeckView } from '../renderer/solio-today-deck-view.mjs';
import { BOT_ORDER } from '../renderer/solio-office-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const NOW = new Date(2026, 11, 22, 9).getTime();
const memStore = () => { const m = new Map(); return { m, get: k => m.get(k) ?? null, set(k, v) { m.set(k, v); return true; } }; };
const row = (id, bot, title, more = {}) => ({ id, title, friend: { bot }, ...more });
const HAND = row('ops:day-hand-1', 'guest', '딸기 케이크 1호 오늘 건네기'), MONEY = row('ops:day-money-1', 'money', '치즈 케이크 1호 남은 돈 확인하기'), JOB = row('ops:day-job-1', 'guard', '크림과 과일 발주 끝내기');
const REPLIES = row('queue:replies', 'guest', '문의 2건에 답하기'), CANON = row('setup:canon', 'grant', '사업 정보 채우기'), WAIT = row('ops:sales-wait-S1', 'guest', '이지은님 답 기다리기');
const OFFICE = { rows: BOT_ORDER.map(b => ({ bot: b, name: '', nick: b, word: '', lv: 2, state: b === 'design' ? 'off' : 'done', say: '', n: 0 })) };

/* 카드의 큰 단추가 실제로 하는 일(목록 조정기의 howOf) */
const HOW = { reply: 'sent', hand: 'hand', paid: 'paid', send: 'sent', quiet: 'again' };

/* 본체 흉내: 오늘 목록의 장면을 쥐고, 조정기가 부탁한 카드를 골라 다시 짓는다 */
function rig({ now = [], setup = [], week = [], store = memStore(), reduced = false, ask = null, ...extra } = {}) {
  const h = { at: NOW, account: 'a1', now, setup, week, store, extra: { got: 100000, firsts: {}, office: OFFICE, askable: !!ask, ...extra }, more: {}, timers: new Map(), seq: 0, calls: [], detail: id => ({ kind: 'card', id, asks: [], note: '' }) };
  const all = () => [...h.now, ...h.setup, ...h.week];
  const today = sel => ({ phase: 'ready', sel, narrow: false, open: false, date: '12월 22일 화요일', bands: { now: { rows: h.now }, setup: { rows: h.setup }, week: { rows: h.week, n: h.week.length, ids: h.week.map(r => r.id) } },
    head: { l1: '오늘 직접 하실 일은', l2: '있습니다.' }, foot: {}, controls: [], detail: sel && all().some(r => r.id === sel) ? h.detail(sel) : null, ...h.more });
  h.ctl = createTodayDeckCtl({
    now: () => h.at, store, reduced: () => reduced, ask, account: () => h.account,
    setTimer: (fn, ms) => { const id = ++h.seq; h.timers.set(id, { fn, at: h.at + ms }); return id; }, clearTimer: id => { h.timers.delete(id); },
    render: () => h.draw(),
    run: { list: () => h.calls.push('list'), week: () => h.calls.push('week'), next: () => h.next?.() === true },
  });
  h.draw = () => { const out = h.ctl.scene(today(all()[0]?.id || null), h.extra, id => today(id)); h.today = out.today; h.deck = out.deck; return h.deck; };
  h.do = (what, id) => h.ctl.handle({ act: 'deck', do: what, ...(id === undefined ? {} : { id }) });
  h.pass = ms => { const end = h.at + ms; for (;;) { const next = [...h.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; h.at = Math.max(h.at, next[1].at); h.timers.delete(next[0]); next[1].fn(); } h.at = end; };
  h.finish = (item, { keep = false, got = 0, owner = '', firsts = null, how = HOW[kindOf(item)] || '' } = {}) => { h.ctl.pressed(); h.ctl.finished({ item, owner, how }); if (!keep) for (const k of ['now', 'setup']) h[k] = h[k].filter(r => r.id !== item); h.extra.got += got; if (firsts) h.extra.firsts = { ...h.extra.firsts, ...firsts }; return h.draw(); };
  h.skipHello = () => { h.do('skip'); h.do('start'); return h.deck; };
  h.say = b => h.deck.room.rows.find(r => r.bot === b).say;
  h.draw();
  return h;
}

/* ── 아침 인사 ── */
test('아침 인사: 카드를 준비한 친구가 카드의 차례대로 한 번씩 말하고, 이번 주에 볼 것만 있는 친구는 뒤에 카드 없이 한마디 한다', () => {
  const h = rig({ now: [HAND, MONEY, row('ops:day-send-2', 'guest', '치즈 케이크 1호 견적 보내기')], week: [row('collect:n1', 'grant', '공고')], put: { grant: { ids: [{ id: 'collect:n1' }, { id: 'collect:n2' }] } } });
  assert.deepEqual([h.deck.phase, h.deck.head.l1, h.deck.head.l2, h.deck.hello.ready], ['hello', '좋은 아침입니다.', '세 가지를 준비해 뒀습니다.', false]);
  assert.deepEqual(h.deck.hello.lines, [], '첫 친구가 말하기 전이다');
  h.pass(HELLO_FIRST_MS);
  assert.deepEqual(h.deck.hello.lines.map(x => [x.bot, x.say]), [['guest', '건넬 주문 챙겨 뒀어!']]);
  assert.equal(h.deck.room.listed, 2, '몽글의 카드 두 장이 쟁반에 놓인다');
  h.pass(HELLO_BEAT_MS);
  assert.equal(h.deck.room.speak, 'money');
  h.pass(HELLO_BEAT_MS);
  assert.deepEqual([h.deck.hello.ready, h.deck.room.speak, h.say('grant'), h.deck.room.listed], [true, 'grant', '삐빅! 공고 2개 찾아 뒀어! 이번 주에 보면 돼.', 3]);
  assert.equal(h.deck.hello.go, '하나씩 보기');
});

test('인사를 건너뛰면 모두 말한 채로 서고, 움직임 줄이기에서는 처음부터 그렇다. 인사는 하루에 한 번이고 다시 켜면 남은 일을 말한다', () => {
  const store = memStore(), h = rig({ now: [HAND, MONEY], store });
  assert.equal(h.do('skip'), true);
  assert.equal(h.deck.hello.ready, true);
  h.do('start');
  assert.equal(h.deck.phase, 'card');
  const again = rig({ now: [HAND, MONEY], store, reduced: true });
  assert.deepEqual([again.deck.head.l1, again.deck.head.l2, again.deck.hello.ready], ['남은 일은', '두 가지입니다.', true]);
  const next = rig({ now: [HAND], store });
  next.at = NOW + 864e5; next.ctl = null;
  assert.equal(dayRead(store.m.get(DAY_KEY + 'a1'), NOW + 864e5).hi, false, '날이 바뀌면 다시 인사한다');
});

test('앱을 막 켜서 아직 읽는 동안에는 잠깐 기다렸다가 함께 인사하고, 오래 걸리면 모인 것부터 인사한다', () => {
  const h = rig({ now: [HAND], loading: true });
  assert.equal(h.deck.phase, 'loading');
  h.pass(BOOT_MS + 40);
  assert.equal(h.deck.phase, 'hello');
  const quick = rig({ now: [HAND], loading: true });
  quick.extra.loading = false;
  assert.equal(quick.draw().phase, 'hello', '다 읽으면 바로 인사한다');
});

/* ── 한 장씩 ── */
test('카드는 직접 하실 일 먼저, 처음 할 일은 그다음이다. 앞뒤로 넘기고 끝에서는 멈추며, 고른 카드로 자세히를 다시 짓는다', () => {
  const h = rig({ now: [HAND, MONEY], setup: [CANON] });
  h.skipHello();
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total, h.deck.card.prev, h.deck.card.next, h.deck.card.left], [HAND.id, 1, 3, false, true, 2]);
  assert.equal(h.deck.room.focus, 'guest', '카드를 준비한 친구에게 다가간다');
  assert.equal(h.do('prev'), false);
  assert.ok(h.do('next') && h.do('next'));
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.next, h.today.sel], [CANON.id, 3, false, CANON.id]);
  assert.equal(h.do('next'), false);
});

test('보던 중에 새 일이 오면 지금 카드 바로 뒤에 끼어, 보던 카드의 번호가 뛰지 않는다', () => {
  const h = rig({ now: [HAND, MONEY] });
  h.skipHello(); h.do('next');
  h.now = [JOB, HAND, MONEY];
  h.draw();
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total], [MONEY.id, 2, 3]);
  h.do('next');
  assert.equal(h.deck.card.id, JOB.id);
});

test('이번 주의 줄은 카드로 내밀지 않는다. 저녁 화면 아래에서 몇 가지인지 말하고, 알림이나 사무실에서 그 줄을 열면 목록에서 보인다', () => {
  const store = memStore(), h = rig({ now: [HAND], week: [WAIT], store, put: { guest: { ids: [{ id: HAND.id }, { id: WAIT.id }] } } });
  assert.equal(h.deck.head.l2, '한 가지를 준비해 뒀습니다.');
  h.skipHello();
  assert.deepEqual([h.deck.card.total, h.deck.card.next], [1, false]);
  h.finish(HAND.id); h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.end.week], ['night', 1]);
  // 고른 보기로 적어 두지는 않는다. 다시 켜면 한 장씩이다
  h.ctl.pick(WAIT.id); h.draw();
  assert.deepEqual([h.deck.look, store.m.get(LOOK_KEY + 'a1')], ['list', undefined]);
  // 사무실에 있는 동안 새로 들어온 이번 주의 줄도 같다. 오늘의 장면은 아직 그 줄을 모른다
  const late = rig({ now: [HAND] });
  late.skipHello(); late.ctl.leave();
  late.ctl.pick(WAIT.id); late.week = [WAIT]; late.draw();
  assert.equal(late.deck.look, 'list');
});

/* ── 끝낸 순간 ── */
test('하나를 끝내면 그 친구가 뛰며 한마디 하고, 받은 돈이 늘었으면 이번 달 금액이 그만큼 올라간 뒤 다음 카드가 온다', () => {
  const h = rig({ now: [HAND, MONEY, JOB], firsts: { hand: '2026-12-10', paid: '2026-12-08' } });
  h.skipHello();
  h.finish(HAND.id, { got: 22000 });
  assert.equal(h.deck.phase, 'cheer');
  assert.deepEqual([h.deck.cheer.title, h.deck.cheer.money], [HAND.title, { from: 100000, to: 122000, add: 22000, label: '12월에 받은 돈' }]);
  assert.deepEqual([h.deck.room.act.clip, h.deck.room.act.bot, h.deck.room.speak], ['joy', 'guest', 'guest']);
  assert.match(h.say('guest'), /돈/);
  h.pass(CHEER_MS);
  assert.equal(h.deck.phase, 'cheer', '금액이 다 올라갈 때까지 머문다');
  h.pass(CHEER_MONEY_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.at, h.deck.card.total], ['card', MONEY.id, 2, 3], '끝낸 카드도 번호에 남는다');
  h.finish(MONEY.id);
  assert.equal(h.deck.cheer.money, null, '돈이 늘지 않았으면 금액을 말하지 않는다');
  h.do('skip');
  assert.equal(h.deck.card.id, JOB.id, '누르면 바로 넘어간다');
});

test('단추를 누를 때의 이름으로 끝낸 일을 말한다. 끝난 뒤 같은 줄이 다음 상태의 이름으로 바뀌어도 그렇다', () => {
  const slot = row('ops:sales-wait-S1', 'guest', '이지은님께 빈자리 안내하기'), h = rig({ now: [slot, MONEY] });
  h.skipHello();
  h.ctl.pressed();
  h.now = [MONEY]; h.week = [WAIT]; h.draw();
  h.ctl.finished({ item: slot.id }); h.draw();
  assert.equal(h.deck.cheer.title, '이지은님께 빈자리 안내하기');
  h.pass(CHEER_MS);
  assert.equal(h.deck.card.id, MONEY.id, '답을 기다리는 줄은 다시 카드로 오지 않는다');
});

test('문의 묶음은 하나를 끝낼 때마다 함께 기뻐하고, 묶음이 남아 있으면 같은 카드에 머문다', () => {
  const h = rig({ now: [REPLIES, MONEY] });
  h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks: [{ key: 'queue:quote:m1', who: '김서연님 케이크 문의', when: '건번호 M1' }, { key: 'queue:quote:m2', who: '한빛상사 문의', when: '' }] } : { kind: 'card', id, asks: [], note: '' });
  h.draw(); h.skipHello();
  assert.equal(h.today.detail.asks[0].when, '', '카드에서는 건번호를 접는다');
  h.finish(REPLIES.id, { keep: true, owner: 'queue:quote:m1' });
  assert.equal(h.deck.cheer.title, '김서연님 케이크 문의에 답하기');
  h.pass(CHEER_MS + KEEP_MS);
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total], [REPLIES.id, 1, 2]);
});

test('막 나온 묶음 카드에서 바로 하나를 끝내도 묶음이 남아 있다는 것을 안다. 목록이 다른 줄을 골라 두었던 때도 같다', () => {
  const store = memStore(), h = rig({ setup: [CANON], now: [REPLIES], store });
  h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks: [{ key: 'queue:quote:m1', who: '김서연님 케이크 문의', when: '' }, { key: 'queue:quote:m2', who: '한빛상사 문의', when: '' }] } : { kind: 'card', id, asks: [], note: '' });
  // 목록은 늘 처음 할 일을 먼저 고른다
  h.draw = () => { const base = h.ctl.scene({ phase: 'ready', sel: CANON.id, narrow: false, open: false, date: '', bands: { now: { rows: h.now }, setup: { rows: h.setup }, week: { rows: [], n: 0, ids: [] } }, head: { l1: '', l2: '' }, foot: {}, controls: [], detail: h.detail(CANON.id) }, h.extra, id => ({ phase: 'ready', sel: id, narrow: false, open: false, date: '', bands: { now: { rows: h.now }, setup: { rows: h.setup }, week: { rows: [], n: 0, ids: [] } }, head: { l1: '', l2: '' }, foot: {}, controls: [], detail: h.detail(id) })); h.today = base.today; h.deck = base.deck; return h.deck; };
  h.draw(); h.skipHello();
  assert.equal(h.deck.card.id, REPLIES.id);
  h.finish(REPLIES.id, { keep: true, owner: 'queue:quote:m1' });
  assert.equal(h.deck.cheer.title, '김서연님 케이크 문의에 답하기');
  h.pass(CHEER_MS + KEEP_MS);
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total], [REPLIES.id, 1, 2], '문의 하나를 끝냈을 뿐 카드 수는 그대로다');
  assert.deepEqual(JSON.parse(store.m.get(DAY_KEY + 'a1')).done.map(x => x.k), ['queue:quote:m1']);
});

test('줄이 먼저 사라졌으면 조용히 다음 카드로 가고, 끝냈다는 소식이 온 때 함께 기뻐한 뒤 보던 카드로 돌아온다. 되돌리면 오늘의 기록과 번호와 물건을 모두 거둔다', () => {
  for (const wait of [0, CHEER_MS + 10]) {
    const store = memStore(), h = rig({ now: [REPLIES, MONEY], store }), done = () => JSON.parse(store.m.get(DAY_KEY + 'a1')).done;
    h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks: [{ key: 'queue:quote:m1', who: '김서연님 케이크 문의', when: '' }] } : { kind: 'card', id, asks: [], note: '' });
    h.draw(); h.skipHello();
    h.ctl.pressed();
    h.now = [MONEY]; h.draw();
    assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.total, done()], ['card', MONEY.id, 1, []], '보낸 것인지 아직 모른다');
    h.pass(wait);
    h.ctl.finished({ item: REPLIES.id, owner: 'queue:quote:m1', how: 'sent' }); h.draw();
    assert.equal(h.deck.cheer.title, '김서연님 케이크 문의에 답하기', '누구의 문의였는지 말한다');
    assert.deepEqual(done().map(x => [x.k, x.t]), [['queue:quote:m1', '김서연님 케이크 문의에 답하기']]);
    h.pass(CHEER_MS);
    assert.equal(h.deck.keep?.id, 'reply');
    h.pass(KEEP_MS);
    assert.deepEqual([h.deck.phase, h.deck.card?.id, h.deck.card?.at, h.deck.card?.total, h.deck.keeps.map(k => k.id)], ['card', MONEY.id, 2, 2, ['reply']], `소식이 온 때 ${wait}ms`);
    h.now = [REPLIES, MONEY];
    h.ctl.undone({ item: REPLIES.id, owner: 'queue:quote:m1' }); h.draw();
    assert.deepEqual([done(), h.deck.card.id, h.deck.card.at, h.deck.card.total, h.deck.keeps], [[], REPLIES.id, 1, 2, []]);
  }
});

test('문의를 확인만 했으면 답했다고 말하지 않고, 첫 답장의 편지도 놓지 않는다', () => {
  const store = memStore(), h = rig({ now: [REPLIES, MONEY], store });
  h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks: [{ key: 'queue:quote:m1', who: '김서연님 케이크 문의', when: '' }] } : { kind: 'card', id, asks: [], note: '' });
  h.draw(); h.skipHello();
  h.finish(REPLIES.id, { owner: 'queue:quote:m1', how: 'seen' });
  assert.equal(h.deck.cheer.title, '김서연님 케이크 문의 확인하기');
  assert.doesNotMatch(h.say('guest'), /보냈|답장/);
  h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.at, h.deck.keeps], ['card', 2, []]);
});

test('묶음 안의 일을 다른 방에서 끝내고 돌아오면 그 일의 이름과 그 묶음의 친구로 함께 기뻐한다. 나머지까지 거기서 끝냈으면 카드 하나를 끝낸 것이다', () => {
  const ask = (key, who) => ({ key, who, when: '' }), M1 = ask('queue:quote:m1', '김서연님 견적 문의'), M2 = ask('queue:quote:m2', '한빛상사 견적 문의');
  for (const [left, at, total] of [[[M2], 1, 2], [[], 2, 2]]) {
    const store = memStore(), h = rig({ now: [REPLIES, MONEY], store });
    let asks = [M1, M2];
    h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks } : { kind: 'card', id, asks: [], note: '' });
    h.draw(); h.skipHello();
    h.ctl.pressed();
    // 돌아왔다. 소식에는 그 문의의 열쇠만 있다
    asks = left; h.now = left.length ? [REPLIES, MONEY] : [MONEY];
    h.ctl.finished({ item: M1.key, how: 'sent' }); h.draw();
    assert.deepEqual([h.deck.phase, h.deck.cheer.title, h.deck.room.act.bot], ['cheer', '김서연님 견적 문의에 답하기', 'guest']);
    assert.deepEqual(JSON.parse(store.m.get(DAY_KEY + 'a1')).done.map(x => [x.k, x.b]), [[M1.key, 'guest']]);
    h.pass(CHEER_MS + KEEP_MS);
    assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.at, h.deck.card.total], ['card', left.length ? REPLIES.id : MONEY.id, at, total], `남은 문의 ${left.length}건`);
  }
  // 하나를 끝내고 남은 하나를 오늘은 넘겼다가 되돌려도 카드 수는 그대로다
  {
    const h = rig({ now: [REPLIES, MONEY] });
    let asks = [M1, M2];
    h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks } : { kind: 'card', id, asks: [], note: '' });
    h.draw(); h.skipHello();
    asks = [M2]; h.finish(REPLIES.id, { keep: true, owner: M1.key }); h.pass(CHEER_MS + KEEP_MS);
    h.ctl.pressed(); h.ctl.passed(); h.now = [MONEY]; h.draw();
    h.now = [REPLIES, MONEY]; h.ctl.undone({ item: REPLIES.id, owner: M2.key }); h.draw();
    assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total], [REPLIES.id, 1, 2]);
  }
  // 다른 카드를 보는 사이에 온 소식도 같다. 함께 기뻐한 뒤에는 보던 카드로 돌아간다
  const h = rig({ now: [REPLIES, MONEY] });
  let asks = [M1, M2];
  h.detail = id => (id === REPLIES.id ? { kind: 'reply', id, note: '', asks } : { kind: 'card', id, asks: [], note: '' });
  h.draw(); h.skipHello(); h.do('next');
  asks = [M2]; h.ctl.finished({ item: M1.key, how: 'sent' }); h.draw();
  assert.deepEqual([h.deck.cheer.title, h.deck.room.act.bot], ['김서연님 견적 문의에 답하기', 'guest']);
  h.pass(CHEER_MS + KEEP_MS);
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total], [MONEY.id, 2, 2]);
});

test('계정 묶음에서 하나를 끝내 하나만 남으면 묶음이 풀려도 남은 그 하나를 이어 본다. 할 일로 적힌 이름은 그대로 말한다', () => {
  const ACC = row('queue:accounts', 'guard', 'AI 계정에서 2가지 확인하기'), A2 = row('queue:read:b', 'guard', 'Codex 계정 연결 확인하기'), h = rig({ now: [ACC, MONEY] });
  h.detail = id => (id === ACC.id ? { kind: 'reply', id, note: '', asks: [{ key: 'queue:login:a', who: 'Claude 계정에 다시 로그인하기', when: '' }, { key: A2.id, who: A2.title, when: '' }] } : { kind: 'card', id, asks: [], note: '' });
  h.draw(); h.skipHello();
  assert.equal(h.deck.card.id, ACC.id);
  h.ctl.pressed();
  h.now = [A2, MONEY];
  h.ctl.finished({ item: 'queue:login:a' }); h.draw();
  assert.deepEqual([h.deck.cheer.title, h.deck.room.act.bot], ['Claude 계정에 다시 로그인하기', 'guard']);
  h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.at, h.deck.card.total], ['card', A2.id, 1, 2]);
});

test('넘긴 것을 되돌린 줄이 조금 뒤에 돌아와도 새로 들어온 일처럼 인사하지 않고 그 카드를 내민다. 그사이 다른 카드를 보기 시작했으면 끌고 가지 않는다', () => {
  const h = rig({ now: [HAND] });
  h.skipHello(); h.ctl.passed(); h.now = []; h.draw();
  assert.equal(h.deck.phase, 'day');
  h.ctl.undone({ item: HAND.id }); h.draw();
  h.now = [HAND]; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card?.id], ['card', HAND.id]);
  const two = rig({ now: [HAND, MONEY, JOB] });
  two.skipHello(); two.ctl.passed(); two.now = [MONEY, JOB]; two.draw();
  two.ctl.undone({ item: HAND.id }); two.draw();
  assert.equal(two.deck.card.id, MONEY.id);
  two.do('next');
  two.now = [HAND, MONEY, JOB]; two.draw();
  assert.equal(two.deck.card.id, JOB.id, '넘겨 보던 카드 그대로다');
});

test('단추를 누른 줄이 돌아와 보니 없으면, 할 일을 마쳐서 없어진 것일 때만 끝낸 것으로 본다. 같은 소식이 뒤늦게 와도 두 번 세지 않는다', () => {
  const SITE = row('check:site', 'guard', '홈페이지 주소 확인하기'), asked = [];
  const back = (ok, more = {}) => {
    const store = memStore(), h = rig({ now: [SITE, MONEY], store, row: id => (id === SITE.id ? 'site' : ''), cleared: (id, from) => { asked.push([id, from]); return ok; } });
    h.skipHello(); h.ctl.pressed();
    h.now = [MONEY]; h.more = more; h.draw();
    h.done = () => JSON.parse(store.m.get(DAY_KEY + 'a1')).done.map(x => x.t);
    return h;
  };
  const h = back(true);
  assert.deepEqual([h.deck.phase, h.deck.cheer.title, h.done()], ['cheer', SITE.title, [SITE.title]]);
  h.ctl.finished({ item: SITE.id }); h.draw();
  assert.equal(h.done().length, 1);
  h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.at, h.deck.card.total], ['card', 2, 2]);
  assert.deepEqual(asked, [[SITE.id, 'site']], '그 줄을 세운 점검을 한 번만 묻는다');
  // 점검이 아직 괜찮다고 하지 않는다, 자료를 읽지 못해 줄이 빠졌다
  for (const [ok, more] of [[false, {}], [true, { foot: { failed: 1 } }]]) {
    const x = back(ok, more);
    assert.deepEqual([x.deck.phase, x.deck.card.id, x.deck.card.at, x.deck.card.total, x.done()], ['card', MONEY.id, 1, 1, []]);
  }
  // 앞뒤로 넘겨 다른 카드를 보고 있었으면, 뒤에 없어진 그 줄을 이 단추로 끝낸 것인지 알 수 없다
  const two = rig({ now: [SITE, MONEY, JOB], cleared: () => true });
  two.skipHello(); two.ctl.pressed(); two.do('next');
  two.now = [MONEY, JOB]; two.draw();
  assert.deepEqual([two.deck.phase, two.deck.card.id, two.deck.card.at, two.deck.card.total], ['card', MONEY.id, 1, 2]);
});

test('확인만 한 일은 그 할 일을 했다고 하지 않고 확인했다고 적는다', () => {
  for (const [t, how, want] of [['오픈소스 조사 다시 하기', 'seen', '오픈소스 조사 확인하기'], ['「첫 일」 다시 맡기기', 'seen', '「첫 일」 확인하기'], ['쓸 만한 오픈소스 읽어 보기', 'seen', '쓸 만한 오픈소스 읽어 보기'], ['경쟁 가게에서 바뀐 것 확인하기', 'seen', '경쟁 가게에서 바뀐 것 확인하기'], ['오픈소스 조사 다시 하기', '', '오픈소스 조사 다시 하기'],
    // 가게 업무의 이름: 조사가 남지 않고, 말이 끊기지 않고, 엔진의 말 그대로 선 제목은 손대지 않는다
    ['김서연님 문의에 답하기', 'seen', '김서연님 문의 확인하기'], ['김서연님께 다시 연락하기', 'seen', '김서연님 연락 확인하기'], ['김서연님께 잔금 안내하기', 'seen', '김서연님 잔금 안내 확인하기'], ['영수증 3건, 가게 일인지 정하기', 'seen', '영수증 3건, 가게 일인지 확인하기'],
    ['12월 증빙 3건 정리하기', 'seen', '12월 증빙 3건 정리 확인하기'], ['잔금 안내가 준비됐습니다', 'seen', '잔금 안내가 준비됐습니다']]) {
    const R = row('queue:x', 'guard', t), h = rig({ now: [R, MONEY] });
    h.skipHello(); h.ctl.pressed(); h.finish(R.id, { how });
    assert.equal(h.deck.cheer.title, want);
  }
});

test('다른 방에 있는 동안 끝난 일감은 돌아온 장면에서 함께 기뻐하고 적는다. 어제 끝난 것과 카드로 본 적이 없는 줄은 말하지 않는다', () => {
  const RUN = row('queue:task:q3:paused', 'guard', '「주간 보고 쓰기」 다시 시작하기'), store = memStore(), h = rig({ now: [RUN, MONEY], store }), done = () => JSON.parse(store.m.get(DAY_KEY + 'a1')).done.map(x => x.t);
  h.skipHello(); h.ctl.pressed(); h.ctl.leave();
  h.ctl.settled(RUN.id); h.ctl.settled('queue:task:zz:failed');
  assert.deepEqual(done(), [], '아직 그 방에 있다');
  h.now = [MONEY]; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.cheer.title, done()], ['cheer', RUN.title, [RUN.title]]);
  h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.at, h.deck.card.total], ['card', MONEY.id, 2, 2]);
  const late = rig({ now: [RUN, MONEY] });
  late.skipHello(); late.ctl.pressed(); late.ctl.leave(); late.ctl.settled(RUN.id);
  late.at += 20 * 36e5; late.now = [MONEY]; late.draw();
  assert.deepEqual([late.deck.phase, late.deck.head.l1], ['hello', '좋은 아침입니다.'], '새 날의 인사가 먼저다');
  assert.deepEqual(JSON.parse(late.store.m.get(DAY_KEY + 'a1')).done, []);
});

test('되돌리면 오늘 끝낸 일에서 빠지고 그 카드가 다시 나온다. 되돌리기 알림은 한 장씩 보기에서 더 오래 둔다', () => {
  const store = memStore(), h = rig({ now: [HAND, MONEY], store });
  assert.equal(h.ctl.toastMs(), DECK_TOAST_MS);
  h.skipHello();
  h.finish(HAND.id); h.pass(CHEER_MS);
  assert.equal(h.deck.card.id, MONEY.id);
  h.now = [HAND, MONEY];
  h.ctl.undone({ item: HAND.id }); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.at, h.deck.card.total], ['card', HAND.id, 1, 2]);
  assert.deepEqual(JSON.parse(store.m.get(DAY_KEY + 'a1')).done, []);
  h.do('look', 'list');
  assert.equal(h.ctl.toastMs(), 0, '목록에서는 목록의 값을 그대로 쓴다');
});

/* ── 저녁과 낮 ── */
test('가게 일 묶음에서 지금 펼친 것은 할 일로 부르고 표가 말하는 때를 되풀이하지 않는다. 끝낸 일의 이름은 그대로다', () => {
  const h = rig({ now: [row('ops:day-hand-1', 'guest', '건넬 주문 2건 챙기기'), MONEY] }), HANDS = h.now[0].id;
  const job = (key, who, title, when) => ({ key, who, title, when, table: [['받는 날', when]] });
  h.detail = id => (id === HANDS ? { kind: 'reply', id, note: '', cur: 'a', asks: [job('a', '딸기 케이크 1호', '딸기 케이크 1호 건넸는지 적기', '어제'), job('b', '치즈 케이크 1호', '치즈 케이크 1호 오늘 건네기', '오후 4시')] } : { kind: 'card', id, asks: [], note: '' });
  h.draw(); h.skipHello();
  assert.deepEqual(h.today.detail.asks.map(a => [a.who, a.when]), [['딸기 케이크 1호 건넸는지 적기', ''], ['치즈 케이크 1호', '오후 4시']]);
  h.finish(HANDS, { keep: true, owner: 'a' });
  assert.equal(h.deck.cheer.title, '딸기 케이크 1호 건네기');
});

test('오늘은 넘긴 일이 있으면 저녁과 낮이 내일 다시 올려 둔다고 말한다', () => {
  const h = rig({ now: [HAND], next: { kind: 'at', words: '내일 새벽 3시에' } });
  h.skipHello(); h.finish(HAND.id); h.extra.off = 2; h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.head.l2, h.deck.head.sub], ['night', '모두 마쳤습니다.', '넘긴 두 가지는 내일 다시 올려 둡니다.']);
  const d = rig({ off: 1 });
  assert.deepEqual([d.deck.phase, d.deck.head], ['day', { l1: '오늘 할 일을', l2: '모두 넘겼습니다.', sub: '내일 다시 올려 둡니다.' }]);
  assert.equal(rig({ off: 1, halted: true }).deck.head.l1, '오늘 직접 하실 일은', '멈춘 때의 말이 먼저다');
});

test('다 끝내면 저녁이 오고 오늘 해낸 일이 선다. 새 일이 들어오면 새로 인사한다', () => {
  const rows = Array.from({ length: 6 }, (_, i) => row(`ops:day-job-${i}`, 'guard', `할 일 ${i + 1} 끝내기`)), h = rig({ now: rows, next: { kind: 'at', words: '내일 새벽 3시에' } });
  h.skipHello();
  for (const r of rows) { h.finish(r.id); h.pass(CHEER_MS); }
  assert.deepEqual([h.deck.phase, h.deck.eve, h.deck.head.l2, h.deck.head.sub], ['night', true, '모두 마쳤습니다.', '내일 새벽 3시에 다시 챙겨 두겠습니다.']);
  assert.deepEqual([h.deck.end.rows.map(x => x.text), h.deck.end.more], [['할 일 3 끝내기', '할 일 4 끝내기', '할 일 5 끝내기', '할 일 6 끝내기'], '그 밖에 2가지']);
  assert.ok(h.deck.room.rows.every(r => r.state === 'rest'), '친구들도 쉰다');
  h.now = [HAND]; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.head.l1, h.deck.eve], ['hello', '새로 들어온 일이', false]);
});

test('마지막 카드를 끝낼 때는 마지막이라고 말한다', () => {
  const h = rig({ now: [HAND, JOB] });
  h.skipHello();
  h.finish(HAND.id); h.pass(CHEER_MS);
  assert.equal(h.say('guard'), '이것이 마지막입니다.');
  h.finish(JOB.id);
  assert.equal(h.say('guard'), '모두 마쳤습니다. 이제 쉬시죠.');
});

test('처음부터 할 일이 없으면 낮이다. 멈췄거나 읽지 못했으면 없다고 말하지 않는다', () => {
  const h = rig();
  assert.deepEqual([h.deck.phase, h.deck.head.l2, h.deck.eve], ['day', '없습니다.', false]);
  const off = rig({ halted: true });
  assert.deepEqual([off.deck.phase, off.deck.head.l1], ['day', '오늘 직접 하실 일은'], '멈춘 때의 말은 오늘 목록의 머리 글이다');
});

test('점검이 돌면 카드가 있을 때는 카드를 먼저 내밀고, 없으면 점검하는 모습을 보이다가 끝나면 인사한다', () => {
  const h = rig({ now: [HAND] });
  h.skipHello();
  h.more = { phase: 'running' };
  assert.equal(h.draw().phase, 'card');
  const idle = rig();
  idle.more = { phase: 'running', foot: { progress: { at: 2, of: 5 } } };
  assert.deepEqual([idle.draw().phase, idle.deck.run], ['run', { at: 2, of: 5 }]);
  idle.more = {}; idle.now = [MONEY];
  assert.deepEqual([idle.draw().phase, idle.deck.head.l1], ['hello', '좋은 아침입니다.'], '그날 처음 내미는 카드면 점검 뒤에도 그날의 인사다');
  idle.skipHello(); idle.finish(MONEY.id); idle.pass(CHEER_MS);
  idle.more = { phase: 'running', foot: { progress: { at: 1, of: 5 } } };
  assert.equal(idle.draw().phase, 'run', '다 끝낸 뒤에 다시 돌린 점검이다');
  idle.more = {}; idle.now = [HAND];
  assert.deepEqual([idle.draw().phase, idle.deck.head.l1], ['hello', '점검을 마쳤습니다.']);
});

test('앱을 켜 둔 채 날이 바뀌면 그날의 인사부터 다시 한다. 자정을 넘겨 일하던 카드는 걷지 않는다', () => {
  const store = memStore(), h = rig({ now: [HAND, MONEY], store });
  h.skipHello(); h.do('next');
  h.at = new Date(2026, 11, 22, 23, 59).getTime(); h.do('prev');
  h.at += 2 * 60e3; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id], ['card', HAND.id], '방금까지 누르던 사람의 카드다');
  h.at += AWAY_MS; h.now = [HAND, MONEY, JOB]; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.hello.lines], ['hello', []], '자리를 비운 사이에 새 날이 왔다');
  h.at = new Date(2026, 11, 23, 8).getTime(); h.do('skip');
  assert.deepEqual([h.deck.head.l1, h.deck.head.l2], ['좋은 아침입니다.', '세 가지를 준비해 뒀습니다.']);
  h.do('start');
  assert.deepEqual([h.deck.card.at, h.deck.card.total], [1, 3], '어제 끝낸 카드는 오늘의 번호에 들지 않는다');
  h.at += AWAY_MS + 60e3; h.draw();
  assert.equal(h.deck.phase, 'card', '같은 날에는 오래 비워도 보던 카드 그대로다');
  // 다 끝내고 쉬던 저녁도 다음 날의 첫 일에는 그날의 인사다
  const n = rig({ now: [HAND] });
  n.skipHello(); n.finish(HAND.id); n.pass(CHEER_MS);
  assert.equal(n.deck.phase, 'night');
  n.at = new Date(2026, 11, 23, 8).getTime(); n.draw();
  assert.equal(n.deck.phase, 'day', '새 날에는 어제 해낸 일을 다시 말하지 않는다');
  n.now = [MONEY]; n.draw();
  assert.deepEqual([n.deck.phase, n.deck.head.l1], ['hello', '좋은 아침입니다.']);
});

/* ── 부르면 대답하는 친구 ── */
test('내밀 카드가 없는 친구를 부르면 한마디로 대답하고 조용해진다. 저녁에는 잠결에 웅얼거린다', () => {
  const h = rig();
  assert.equal(h.deck.room.speak, null);
  assert.equal(h.do('friend', 'guard'), true);
  assert.deepEqual([h.deck.room.speak, h.deck.room.act.clip], ['guard', 'alert']);
  const said = h.say('guard');
  assert.ok(said);
  h.do('friend', 'guard');
  assert.notEqual(h.say('guard'), said, '잇달아 불러도 같은 말만 하지 않는다');
  h.pass(POKE_MS);
  assert.deepEqual([h.deck.room.speak, h.say('guard')], [null, '']);
  h.do('friend', 'design');
  assert.match(h.say('design'), /연습하고 있어요/, '아직 정해진 일이 없는 친구는 그렇다고 말한다');
  const eve = rig({ now: [HAND] });
  eve.skipHello(); eve.finish(HAND.id); eve.pass(CHEER_MS);
  eve.do('friend', 'guest');
  assert.deepEqual([eve.deck.phase, eve.deck.room.speak, eve.say('guest')], ['night', 'guest', '음냐… 내일 봐…']);
  assert.equal(h.do('friend', '없는 봇'), false);
});

test('인사 때 카드를 준비한 친구를 부르면 그 친구의 카드로 간다. 지금 카드의 친구를 부르면 제자리에서 반길 뿐 카드는 바뀌지 않는다', () => {
  const second = row('ops:day-send-2', 'guest', '치즈 케이크 1호 견적 보내기'), h = rig({ now: [HAND, MONEY, second] });
  h.do('skip');
  h.do('friend', 'money');
  assert.equal(h.deck.card.id, MONEY.id);
  h.do('next');
  assert.equal(h.deck.card.id, second.id);
  h.do('friend', 'guest');
  assert.deepEqual([h.deck.card.id, h.deck.room.act.clip], [second.id, 'joy'], '몽글의 첫 카드로 되돌아가지 않는다');
  h.do('friend', 'money');
  assert.equal(h.deck.card.id, MONEY.id, '다른 친구를 부르면 그 친구의 카드로 간다');
  assert.equal(h.do('friend', 'mkt'), false, '카드를 보는 동안에는 카드가 없는 친구가 끼어들지 않는다');
});

/* ── 선반 ── */
test('처음 해낸 일이면 친구가 뛴 뒤에 선반으로 옮겨 가 물건이 놓인다. 되돌리면 걷히고, 다시 해내면 다시 놓인다', () => {
  const store = memStore(), h = rig({ now: [REPLIES, MONEY], store });
  h.detail = id => ({ kind: id === REPLIES.id ? 'reply' : 'card', id, note: '', asks: id === REPLIES.id ? [{ key: 'queue:quote:m1', who: '김서연님', when: '' }] : [] });
  h.draw(); h.skipHello();
  assert.deepEqual(h.deck.keeps, []);
  h.finish(REPLIES.id, { owner: 'queue:quote:m1' });
  assert.equal(h.deck.keep, null, '먼저 친구가 뛴다');
  h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.keep.id, h.deck.keep.when, h.deck.keep.date], ['cheer', 'reply', '첫 답장을 보낸 날', '2026년 12월 22일']);
  assert.equal(h.deck.room.focus, null, '친구에게서 물러나 선반을 본다');
  h.pass(KEEP_MS);
  assert.deepEqual([h.deck.phase, h.deck.keeps.map(k => k.id)], ['card', ['reply']]);
  h.now = [REPLIES, MONEY];
  h.ctl.undone({ item: REPLIES.id, owner: 'queue:quote:m1' }); h.draw();
  assert.deepEqual(h.deck.keeps, [], '되돌리면 물건도 걷힌다');
  h.finish(REPLIES.id, { owner: 'queue:quote:m1' }); h.pass(CHEER_MS);
  assert.equal(h.deck.keep?.id, 'reply');
});

test('새 물건이 놓이는 끝낸 순간에 다른 자리로 갔다가 돌아와도 다음 카드로 이어진다. 물건은 이미 놓여 있다', () => {
  for (const stage of [0, CHEER_MS + 10]) {
    const h = rig({ now: [HAND, MONEY], firsts: {} });
    h.skipHello();
    h.finish(HAND.id, { firsts: { hand: '2026-12-22' } });
    h.pass(stage);
    assert.equal(h.deck.phase, 'cheer');
    h.ctl.leave();
    h.draw(); h.pass(CHEER_MS + KEEP_MS);
    assert.deepEqual([h.deck.phase, h.deck.card?.id, h.deck.keeps.map(k => k.id)], ['card', MONEY.id, ['hand']], `떠난 때 ${stage}ms`);
  }
});

test('선반을 처음 여는 PC에서는 이미 해낸 일의 물건이 놓이는 장면 없이 서 있고, 가게 기록에서 새로 센 날은 그 뒤부터 장면으로 놓인다', () => {
  const h = rig({ now: [HAND, MONEY], firsts: { quote: '2026-12-08', back: '이상한 날' } });
  assert.deepEqual(h.deck.keeps.map(k => k.id), ['quote'], '날짜가 아닌 값은 놓지 않는다');
  h.skipHello();
  h.finish(HAND.id, { firsts: { hand: '2026-12-22' } }); h.pass(CHEER_MS);
  assert.equal(h.deck.keep.id, 'hand');
});

test('앱을 켜고 가게의 기록을 읽기 전에는 가게가 아는 물건을 걷지도 새로 세지도 않는다. 늦게 읽혀도 이미 해낸 일이 새로 놓이는 장면으로 되풀이되지 않는다', () => {
  const store = memStore(), firsts = { quote: '2026-12-08', paid: '2026-12-08' }, h = rig({ now: [HAND, MONEY], store, firsts: null });
  assert.deepEqual(h.deck.keeps, [], '아직 모른다');
  h.extra.firsts = firsts; h.draw();
  assert.deepEqual(h.deck.keeps.map(k => k.id), ['quote', 'paid'], '처음 읽은 때에 이미 있던 것은 그대로 선다');
  h.skipHello(); h.finish(HAND.id); h.pass(CHEER_MS);
  assert.deepEqual([h.deck.phase, h.deck.keep], ['card', null], '새로 놓이는 장면이 없다');
  // 다시 켠 날: 처음 몇 초는 가게의 기록이 비어 있다
  const again = rig({ now: [MONEY], store, firsts: null });
  again.extra.firsts = firsts; again.draw(); again.skipHello(); again.finish(MONEY.id, { firsts: { back: '2026-12-22' } });
  again.pass(CHEER_MS);
  assert.equal(again.deck.keep?.id, 'back', '그날 새로 해낸 일만 놓인다');
  again.pass(KEEP_MS);
  assert.deepEqual(again.deck.keeps.map(k => k.id), ['back', 'quote', 'paid'].sort((a, b) => KEEPS.findIndex(k => k.id === a) - KEEPS.findIndex(k => k.id === b)));
});

test('점검이 끝까지 돌면 자물쇠가 놓이고, 노야가 준비한 일을 끝내면 확성기가 놓인다. 다음에 놓일 물건은 하나만 말한다', () => {
  const h = rig({ now: [row('collect:p1', 'mkt', '볼 만한 소식'), MONEY], checked: NOW - 36e5 });
  assert.deepEqual([h.deck.keeps.map(k => k.id), h.deck.nextKeep], [['safe'], '첫 답장을 보내면 편지가 놓입니다.']);
  h.skipHello();
  h.finish('collect:p1'); h.pass(CHEER_MS);
  assert.equal(h.deck.keep.id, 'post');
  assert.equal(nextKeep(KEEPS), '', '다 놓이면 말하지 않는다');
  assert.equal(nextKeep([{ id: 'safe' }, { id: 'reply' }]), '첫 견적을 보내면 견적서가 놓입니다.');
});

test('선반의 물건을 누르면 가까이 보고, 다시 누르면 물러난다. 카드를 보는 동안에는 보지 않는다', () => {
  const h = rig({ firsts: { quote: '2026-12-08' } });
  assert.equal(h.do('keep', 'quote'), true);
  assert.equal(h.deck.keep.id, 'quote');
  h.do('keep', 'quote');
  assert.equal(h.deck.keep, null);
  h.do('keep', '없는 물건');
  assert.equal(h.deck.keep, null);
  h.do('keep', 'quote'); h.now = [HAND]; h.draw(); h.skipHello();
  assert.equal(h.deck.keep, null);
});

/* ── 처음 켠 날 ── */
const askCtl = () => { const a = { opened: 0, open() { a.opened++; }, scene: () => ({ key: a.opened, step: 'paste', clip: 'alert', work: false, say: '받은 문의 하나만 보여 줘!' }), due: f => !Object.values(f || {}).some(Boolean) }; return a; };
test('처음 켠 날에는 여섯 친구가 맡은 일을 말하고, 단추를 누르면 첫 문의 카드가 먼저 온다. 나중에 하면 남은 카드로 간다', () => {
  const ask = askCtl(), h = rig({ setup: [CANON], ask });
  assert.deepEqual([h.deck.phase, h.deck.head.l1, h.deck.hello.go], ['hello', '반갑습니다.', '첫 문의 넣어 보기']);
  h.pass(HELLO_FIRST_MS + FIRST_BEAT_MS * 5);
  assert.deepEqual(h.deck.hello.lines.map(x => x.bot), BOT_ORDER);
  assert.ok(h.deck.room.rows.every(r => r.plain === true), '인사만 하는 중이라 일의 상태를 칠하지 않는다');
  assert.equal(h.say('design'), '저… 그림을 연습하고 있어요!');
  h.do('start');
  assert.deepEqual([h.deck.phase, ask.opened, h.deck.room.focus, h.deck.ask.step], ['ask', 1, 'guest', 'paste']);
  h.ctl.askLater(); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id], ['card', CANON.id]);
});

test('처음 켠 날 첫 문의의 답장을 보내면 오늘 끝낸 일로 적고, 첫 답장의 편지와 첫 견적의 견적서가 차례로 놓인 뒤 다음 카드가 온다. 되돌리면 걷힌다', () => {
  const store = memStore(), h = rig({ setup: [CANON], ask: askCtl(), store });
  h.do('friend', 'guest');
  assert.equal(h.deck.phase, 'ask', '몽글을 눌러도 첫 문의가 열린다');
  h.ctl.asked({ item: 'ops:day-send-9', title: '치즈 케이크 견적 보내기' });
  h.extra.firsts = { quote: '2026-12-22' }; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.cheer.title], ['cheer', '치즈 케이크 견적 보내기']);
  assert.match(h.say('guest'), /보냈|답장|안심/);
  h.pass(CHEER_MS);
  assert.deepEqual([h.deck.keep.id, h.deck.keeps.map(k => k.id)], ['reply', ['reply']]);
  h.pass(KEEP_MS);
  assert.deepEqual([h.deck.keep.id, h.deck.keeps.map(k => k.id)], ['quote', ['reply', 'quote']]);
  h.pass(KEEP_MS);
  assert.deepEqual([h.deck.card.id, h.deck.card.at, h.deck.card.total], [CANON.id, 2, 2]);
  h.ctl.undone({ item: 'ops:day-send-9' }); h.extra.firsts = {}; h.draw();
  assert.deepEqual([JSON.parse(store.m.get(DAY_KEY + 'a1')).done, h.deck.keeps], [[], []]);
  // 하나가 놓이는 사이에 다른 방으로 갔다 와도 둘 다 놓여 있고, 놓이는 장면을 되풀이하지 않는다
  const away = rig({ setup: [CANON], ask: askCtl() });
  away.do('friend', 'guest'); away.ctl.asked({ item: 'ops:day-send-9', title: '치즈 케이크 견적 보내기' });
  away.extra.firsts = { quote: '2026-12-22' }; away.draw(); away.pass(CHEER_MS + 10);
  away.ctl.leave(); away.draw(); away.pass(CHEER_MS + KEEP_MS * 2);
  assert.deepEqual([away.deck.phase, away.deck.keep, away.deck.keeps.map(k => k.id)], ['card', null, ['reply', 'quote']]);
});

test('처음 켠 날에는 첫 문의를 받을 가게 본체가 설 때까지 더 기다리고, 끝내 서지 않으면 남은 카드로 인사한다', () => {
  const h = rig({ setup: [CANON], ask: askCtl(), askable: false, loading: true });
  h.pass(BOOT_MS + 40);
  assert.equal(h.deck.phase, 'loading', '보통 날의 기다림이 지나도 아직이다');
  assert.deepEqual([h.deck.head.l1, h.deck.head.l2, h.deck.head.sub], ['오늘 할 일을', '모으는 중입니다.', ''], '다 모으기 전에는 수를 말하지 않는다');
  h.extra.askable = true; h.extra.loading = false; h.draw();
  assert.equal(h.deck.hello.go, '첫 문의 넣어 보기');
  // 가게 본체가 먼저 서고 다른 곳이 늦으면, 길게 잡아 둔 기다림도 보통 날만큼으로 줄어든다
  const slow = rig({ setup: [CANON], ask: askCtl(), askable: false, loading: true });
  slow.pass(1000);
  slow.extra.askable = true; slow.draw();
  slow.pass(BOOT_MS - 1000 + 40);
  assert.equal(slow.deck.phase, 'hello');
  const late = rig({ setup: [CANON], ask: askCtl(), askable: false, loading: true });
  late.pass(BOOT_FIRST_MS + 40);
  assert.deepEqual([late.deck.phase, late.deck.hello.go], ['hello', '하나씩 보기']);
  // 인사한 뒤에라도 서면, 아직 아무것도 누르지 않은 첫날에는 첫인사로 바꾼다. 이미 카드를 보고 있으면 그대로 둔다
  late.extra.askable = true; late.draw();
  assert.deepEqual([late.deck.phase, late.deck.hello.go, late.deck.head.l1], ['hello', '첫 문의 넣어 보기', '반갑습니다.']);
  const busy = rig({ setup: [CANON], ask: askCtl(), askable: false, loading: true });
  busy.pass(BOOT_FIRST_MS + 40); busy.skipHello();
  busy.extra.askable = true; busy.draw();
  assert.equal(busy.deck.phase, 'card');
});

test('해낸 일이 있거나 직접 하실 일이 있으면 첫인사가 아니다. 낮과 저녁에도 받은 문의로 답장을 만들 수 있다', () => {
  assert.equal(rig({ setup: [CANON], ask: askCtl(), firsts: { quote: '2026-12-08' } }).deck.hello.go, '하나씩 보기');
  assert.equal(rig({ now: [HAND], setup: [CANON], ask: askCtl() }).deck.hello.go, '하나씩 보기');
  const h = rig({ ask: askCtl() });
  assert.deepEqual([h.deck.phase, h.deck.end.ask, h.do('ask')], ['day', true, true]);
  assert.equal(h.deck.phase, 'ask');
  assert.equal(rig().do('ask'), false, '본체가 서지 않았으면 열지 않는다');
});

/* 가게를 처음 켠 사람 누구에게나 서는 「처음 넣기」 카드(장부의 첫 파일)가 있다. 그 카드 하나 때문에 첫인사가 사라지면 안 된다(2026-12-26) */
test('누구에게나 서는 「처음 넣기」 카드만 있으면 첫인사를 하고, 그 카드는 첫 문의 뒤에 선다. 다른 할 일이 하나라도 있으면 보통 날의 인사다', () => {
  const FILES = row('ops:tax-files', 'money', '홈택스와 통장 파일 넣기'), starting = new Set([FILES.id]);
  const h = rig({ now: [FILES], setup: [CANON], ask: askCtl(), starting });
  assert.deepEqual([h.deck.hello.go, h.deck.head.l1], ['첫 문의 넣어 보기', '반갑습니다.']);
  h.do('start');
  assert.equal(h.deck.phase, 'ask');
  h.ctl.askLater(); h.draw();
  const seen = [h.deck.card.id]; h.do('next'); seen.push(h.deck.card.id);
  assert.deepEqual([h.deck.phase, seen.sort()], ['card', [FILES.id, CANON.id].sort()], '그 카드도 빠지지 않는다');
  assert.equal(rig({ now: [FILES, HAND], setup: [CANON], ask: askCtl(), starting }).deck.hello.go, '하나씩 보기');
  // 다달이 넣는 파일은 쓰던 분의 할 일이다. 이미 답장을 보내 본 분께도 첫인사를 하지 않는다
  assert.equal(rig({ now: [FILES], setup: [CANON], ask: askCtl() }).deck.hello.go, '하나씩 보기');
  assert.equal(rig({ now: [FILES], setup: [CANON], ask: askCtl(), starting, firsts: { quote: '2026-12-08' } }).deck.hello.go, '하나씩 보기');
});

test('가게 정보나 장부가 늦게 와도 첫날의 차례는 같다: 아직 누르기 전이면 첫인사로 바꾸고, 「처음 넣기」 카드는 보던 차례의 맨 뒤에 선다', () => {
  const FILES = row('ops:tax-files', 'money', '홈택스와 통장 파일 넣기'), starting = new Set([FILES.id]), FOLDER = row('setup:ops-folder', 'work', '업무 폴더 고르기');
  // 장부가 먼저 오고 가게 정보가 보통 날의 기다림보다 늦었다
  const h = rig({ now: [FILES], ask: askCtl(), starting, loading: true });
  h.pass(BOOT_MS + 40);
  assert.deepEqual([h.deck.phase, h.deck.hello.go], ['hello', '하나씩 보기']);
  h.setup = [CANON]; h.extra.loading = false; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.hello.go, h.deck.head.l1], ['hello', '첫 문의 넣어 보기', '반갑습니다.']);
  // 누른 뒤에 왔거나, 쓰던 분이거나, 늦게 온 것이 할 일이면 보던 인사 그대로다
  const busy = rig({ now: [FILES], ask: askCtl(), starting, loading: true });
  busy.pass(BOOT_MS + 40); busy.skipHello(); busy.setup = [CANON]; busy.extra.loading = false; busy.draw();
  assert.equal(busy.deck.phase, 'card');
  for (const [more, extra] of [[{ setup: [CANON] }, { firsts: { quote: '2026-12-08' } }], [{ setup: [CANON], now: [FILES, HAND] }, {}], [{}, {}]]) {
    const o = rig({ now: [FILES], ask: askCtl(), starting, loading: true, ...extra });
    o.pass(BOOT_MS + 40); Object.assign(o, more); o.extra.loading = false; o.draw();
    assert.equal(o.deck.hello.go, '하나씩 보기');
  }
  // 첫인사를 듣는 사이 직접 하실 일이 늦게 왔다. 아직 누르기 전이면 그 일부터 보이고, 이미 문의를 쓰고 계시면 그대로 둔다
  const late = rig({ now: [FILES], setup: [CANON], ask: askCtl(), starting });
  assert.equal(late.deck.hello.go, '첫 문의 넣어 보기');
  late.now = [HAND, FILES]; late.draw();
  assert.deepEqual([late.deck.phase, late.deck.hello.go], ['hello', '하나씩 보기']);
  late.do('start');
  assert.deepEqual([late.deck.phase, late.deck.card.id], ['card', HAND.id]);
  const typing = rig({ now: [FILES], setup: [CANON], ask: askCtl(), starting });
  typing.do('start'); typing.now = [HAND, FILES]; typing.draw();
  assert.equal(typing.deck.phase, 'ask');
  // 카드를 보는 중에 장부가 왔다. 다른 새 일은 보던 카드 바로 뒤에 끼지만, 「처음 넣기」는 맨 뒤다
  const d = rig({ setup: [CANON, FOLDER], ask: askCtl(), starting });
  d.do('start'); d.ctl.askLater(); d.draw();
  assert.equal(d.deck.card.id, CANON.id);
  d.now = [HAND, FILES]; d.draw();
  const seen = [d.deck.card.id]; for (let i = 0; i < 3; i++) { d.do('next'); seen.push(d.deck.card.id); }
  assert.deepEqual(seen, [CANON.id, HAND.id, FOLDER.id, FILES.id]);
});

/* ── 복사해 오신 문의(solio-copy-turn.mjs) ── */
test('복사해 오신 문의는 하시던 자리를 두고 먼저 내민다. 나중에 하면 보시던 카드로 돌아간다', () => {
  const ask = askCtl(), h = rig({ now: [HAND, MONEY, JOB], ask });
  h.skipHello(); h.do('next');
  assert.equal(h.deck.card.id, MONEY.id);
  assert.equal(h.ctl.caught(), true); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.look, h.ctl.asking, ask.opened], ['ask', 'deck', true, 0], '써 온 카드를 비우지 않고 그대로 연다');
  h.ctl.askLater(); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.ctl.asking], ['card', MONEY.id, false]);
  // 답장을 보냈으면 끝낸 순간을 보이고 그 카드로 돌아간다. 끝낸 일에도 하나로 적힌다
  h.ctl.caught(); h.draw();
  h.ctl.asked({ item: 'ask:1', title: '받은 문의에 답장 보내기' }); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.cheer.title, h.ctl.cheering], ['cheer', '받은 문의에 답장 보내기', true]);
  h.pass(CHEER_MS + KEEP_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.deck.card.at, h.deck.card.total, h.ctl.cheering], ['card', MONEY.id, 3, 4, false]);
  assert.equal(rig({ now: [HAND] }).ctl.caught(), false, '가게 본체가 없으면 열지 않는다');
  const out = rig({ now: [HAND], ask: askCtl() }); out.account = null;
  assert.equal(out.ctl.caught(), false, '로그인하지 않았으면 열지 않는다');
});

test('인사를 듣다가 복사해 온 문의를 먼저 보셨으면, 마친 뒤 처음부터 다시 인사한다', () => {
  const h = rig({ now: [HAND, MONEY], ask: askCtl() });
  h.pass(HELLO_FIRST_MS);
  assert.deepEqual([h.deck.phase, h.deck.hello.lines.length], ['hello', 1]);
  h.ctl.caught(); h.draw();
  h.pass(HELLO_BEAT_MS * 4);
  assert.equal(h.deck.phase, 'ask');
  h.ctl.askLater(); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.head.l1, h.deck.hello.lines.length], ['hello', '좋은 아침입니다.', 0]);
});

test('목록으로 보시던 분께는 이번만 카드로 보이고, 마치면 목록으로 돌아간다. 다른 방에 다녀와도 마치지 않은 카드는 그대로 있다', () => {
  const store = memStore(); store.set(LOOK_KEY + 'a1', 'list');
  const h = rig({ now: [HAND], ask: askCtl(), store });
  assert.equal(h.deck.phase, 'list');
  h.ctl.caught(); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.look, store.m.get(LOOK_KEY + 'a1')], ['ask', 'deck', 'list']);
  h.ctl.leave(); h.draw();
  assert.equal(h.deck.phase, 'ask', '답장을 복사하고 가게 업무에 다녀오셨다');
  h.ctl.askLater(); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.look], ['list', 'list']);
  h.ctl.caught(); h.draw();
  h.ctl.asked({ item: 'ask:1', title: '받은 문의에 답장 보내기' }); h.draw(); h.pass(CHEER_MS + KEEP_MS);
  assert.equal(h.deck.phase, 'list');
});

test('복사해 오신 문의가 더 있으면 마치자마자 이어서 열고, 모두 마친 뒤에 처음 자리로 돌아간다. 다른 카드를 고르시면 그 카드에 머문다', () => {
  const h = rig({ now: [HAND, MONEY, JOB], ask: askCtl() }); let more = 2;
  h.next = () => { if (!more) return false; more--; h.ctl.caught(); return true; };
  h.skipHello(); h.do('next');
  h.ctl.caught(); h.draw();
  h.ctl.askLater(); h.draw();
  assert.deepEqual([h.deck.phase, more], ['ask', 1]);
  h.ctl.asked({ item: 'ask:1', title: '받은 문의에 답장 보내기' }); h.draw(); h.pass(CHEER_MS + KEEP_MS);
  assert.deepEqual([h.deck.phase, more], ['ask', 0]);
  h.ctl.askLater(); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id], ['card', MONEY.id]);
  h.ctl.caught(); h.draw(); h.ctl.pick(JOB.id); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.ctl.asking], ['card', JOB.id, false]);
});

test('문의를 마치고 기뻐하는 사이 다른 방으로 가셔도, 돌아오시면 하시던 카드이고 다음 카드를 끝내도 옛 자리로 뛰지 않는다', () => {
  const h = rig({ now: [HAND, MONEY, JOB], ask: askCtl() });
  h.skipHello(); h.do('next');
  h.ctl.caught(); h.draw();
  h.ctl.asked({ item: 'ask:1', title: '받은 문의에 답장 보내기' }); h.draw();
  assert.equal(h.deck.phase, 'cheer');
  h.ctl.leave(); h.draw(); h.pass(CHEER_MS + KEEP_MS);
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.ctl.peek().from], ['card', MONEY.id, null]);
});

test('써 온 답장을 보일 때는 머리 글도 다 썼다고 말한다. 예시에서는 말하지 않는다', () => {
  const ask = askCtl(), h = rig({ now: [HAND], ask }), at = more => { ask.scene = () => ({ key: 1, clip: 'joy', work: false, say: '', sample: false, ...more }); h.draw(); return h.deck.head?.l2 || ''; };
  h.skipHello(); h.ctl.caught();
  assert.deepEqual([at({ step: 'ready' }), at({ step: 'made' })], ['답장을 써 두었습니다.', '답장을 써 두었습니다.']);
  for (const x of [{ step: 'paste' }, { step: 'fill' }, { step: 'made', sample: true }]) assert.equal(at(x), '', JSON.stringify(x));
});

/* ── 보기와 기억 ── */
test('보기는 한 장씩이 처음이고 계정마다 기억한다. 이번 주 할 일은 목록에서 펼친다', () => {
  const store = memStore(), h = rig({ now: [HAND], store });
  assert.deepEqual([null, '', 'x', 'deck', 'list'].map(lookOf), ['deck', 'deck', 'deck', 'deck', 'list']);
  assert.equal(h.deck.look, 'deck');
  h.do('look', 'list');
  assert.deepEqual([h.deck.phase, h.calls, store.m.get(LOOK_KEY + 'a1')], ['list', ['list'], 'list']);
  h.do('look', 'deck');
  assert.equal(h.deck.phase, 'card', '돌아오면 인사를 되풀이하지 않고 카드로 온다');
  h.do('week');
  assert.deepEqual([h.deck.look, h.calls.slice(-2), store.m.get(LOOK_KEY + 'a1')], ['list', ['list', 'week'], 'deck'], '이번 주 할 일은 이번만 목록에서 본다');
  h.ctl.leave(); h.draw();
  assert.equal(h.deck.look, 'deck', '오늘을 떠났다 돌아오면 고른 보기다');
  h.do('week'); h.do('look', 'list'); h.ctl.leave(); h.draw();
  assert.deepEqual([h.deck.look, store.m.get(LOOK_KEY + 'a1')], ['list', 'list'], '목록을 스스로 고르면 그대로 둔다');
  h.do('look', 'deck');
  h.account = 'b2'; h.draw();
  assert.deepEqual([h.deck.look, h.deck.phase], ['deck', 'hello'], '다른 계정은 제 보기로 처음부터 선다');
  h.account = null;
  assert.equal(h.draw(), null);
});

/* ── 그리기: 창의 꼴과 막힌 까닭 ── */
function stand(t, w, h) {
  const { window, document } = createMiniWindow({ width: w, height: h }), host = document.createElement('div'), size = { w, h };
  host.innerHTML = '<div data-tl><div class="tl-body"><div class="tl-list"><p class="t-date"></p></div><section class="tl-detail"><div class="d-wrap"><h2 class="d-h">업무 폴더 고르기</h2><p class="d-note fail">읽을 자료가 없는 폴더입니다.</p><div class="d-btns"><button class="btn go" data-c="act:1">폴더 고르기</button><button class="btn" data-c="act:2">새 폴더 만들기</button></div></div></section></div></div>';
  document.body.append(host);
  const root = host.querySelector('[data-tl]'), view = createTodayDeckView(host, () => {}, document, { reduced: () => true });
  Object.defineProperty(root, 'clientWidth', { get: () => size.w }); Object.defineProperty(root, 'clientHeight', { get: () => size.h });
  t.after(() => { view.dispose(); assert.deepEqual(window.__errors, []); });
  return { root, view, size, q: s => root.querySelector(s) };
}
test('좁아도 가로로 긴 창에서는 방이 작은 띠가 되지 않는다. 세로로 길 때만 방 전체를 위에 작게 두고 이름표를 쉰다', t => {
  const r = rig({ now: [HAND], reduced: true }), s = stand(t, 768, 486), draw = () => s.view.render(r.deck, { ...r.today, narrow: s.size.w <= 860 });
  draw();
  assert.equal(s.q('.or-ov').hidden, false, '화면 크기를 키운 노트북');
  s.size.w = 700; s.size.h = 900; draw();
  assert.equal(s.q('.or-ov').hidden, true, '세로로 긴 창');
  s.size.w = 1200; draw();
  assert.equal(s.q('.or-ov').hidden, false, '넓은 창');
});

test('세로로 긴 창에서도 선반의 물건을 누르면 가까이 보고 그날의 쪽지가 선다. 물러나면 방 전체로 돌아온다', t => {
  const r = rig({ now: [HAND], reduced: true, firsts: { hand: '2026-12-10' } }), s = stand(t, 700, 900), draw = () => s.view.render(r.deck, { ...r.today, narrow: true });
  draw();
  assert.deepEqual([s.q('.or-ov').hidden, s.q('.or-note').classList.contains('on')], [true, false]);
  r.do('keep', 'hand'); draw();
  assert.deepEqual([s.q('.or-ov').hidden, s.q('.or-note').classList.contains('on'), s.q('.or-note').textContent], [false, true, '첫 주문을 건넨 날2026년 12월 10일']);
  r.do('keep', ''); draw();
  assert.deepEqual([s.q('.or-ov').hidden, s.q('.or-note').classList.contains('on')], [true, false]);
});

test('카드가 한 장뿐이면 차례를 세지 않고, 두 장부터 센다', t => {
  const r = rig({ now: [HAND], reduced: true }), s = stand(t, 1440, 940);
  r.skipHello(); s.view.render(r.deck, r.today);
  assert.deepEqual([r.deck.card.total, s.q('.dk-at').hidden], [1, true]);
  const two = { ...r.deck, card: { ...r.deck.card, total: 2, left: 1, next: true } };
  s.view.render(two, r.today);
  assert.deepEqual([s.q('.dk-at').hidden, s.q('.dk-at').textContent], [false, '1 / 2']);
});

test('문의 묶음에서 다른 손님의 문의로 가면 펼친 것을 접고, 「더 하기」를 펴면 다음 문의가 단추 위로 올라온다. 따로 선 단추는 한 줄에 모았다가 목록에서는 제자리로 돌려보낸다', t => {
  const r = rig({ now: [HAND], reduced: true }), s = stand(t, 1440, 940), pane = s.q('.tl-detail'), doc = pane.ownerDocument;
  const box = (top, bottom) => () => ({ top, bottom, height: bottom - top, left: 0, right: 0, width: 300 });
  r.skipHello();
  const acts = [{ id: 'a:send', kind: 'do' }, { id: 'a:mail', kind: 'open' }, { id: 'a:seen', kind: 'mark', aside: true }];
  const draw = (cur, look = r.deck) => s.view.render(look, { ...r.today, detail: { kind: 'reply', cur, acts } }), names = q => [...pane.querySelectorAll(`${q} .btn`)].map(b => b.textContent);
  s.q('.d-wrap').innerHTML = '<div class="d-end"><div class="d-btns"><button class="btn go" data-c="act:a:send">보내기</button><button class="btn" data-c="act:a:mail">메일함 열기</button></div></div><div class="d-btns d-aside"><button class="btn" data-c="act:a:seen">답하지 않고 끝내기</button></div><section class="d-sec"><div class="d-q"><button class="d-qi">이민준님</button><button class="d-qi">박지우님</button></div></section>';
  s.q('.d-aside .btn').focus();
  draw('a');
  assert.deepEqual([names('.dk-bar'), names('.d-aside'), doc.activeElement.textContent], [['보내기', '메일함 열기', '답하지 않고 끝내기'], [], '답하지 않고 끝내기']);
  s.q('.dk-top').getBoundingClientRect = box(100, 146); s.q('.dk-bar').getBoundingClientRect = box(400, 700);
  const [one, two] = pane.querySelectorAll('.d-qi'); one.getBoundingClientRect = box(500, 560); two.getBoundingClientRect = box(560, 620);
  s.q('.dk-more').click();
  assert.equal(s.root.hasAttribute('data-more'), true);
  assert.ok(pane.scrollTop >= 234, `마지막 손님의 줄까지 단추 위로 올라온다: ${pane.scrollTop}`);
  draw('a'); assert.equal(s.root.hasAttribute('data-more'), true, '같은 문의를 다시 그릴 때는 그대로 둔다');
  draw('b'); assert.equal(s.root.hasAttribute('data-more'), false);
  draw('b', { ...r.deck, phase: 'list' });
  assert.deepEqual([names('.d-end'), names('.d-aside')], [['보내기', '메일함 열기'], ['답하지 않고 끝내기']]);
});

test('누른 일이 막히면 「더 하기」를 펼치고, 단추 뒤에 있던 까닭을 카드 안에서 굴려 보인다. 같은 까닭으로 다시 굴리지 않는다', t => {
  const r = rig({ now: [HAND], reduced: true }), s = stand(t, 640, 343), pane = s.q('.tl-detail');
  const box = (top, bottom) => () => ({ top, bottom, height: bottom - top, left: 0, right: 0, width: 300 });
  r.skipHello();
  const acts = [{ id: '1', kind: 'go' }, { id: '2', kind: '' }], draw = detail => s.view.render(r.deck, { ...r.today, narrow: true, detail: { acts, ...detail } });
  s.q('.d-note').getBoundingClientRect = box(250, 290); s.q('.d-btns').getBoundingClientRect = box(200, 300);
  draw({});
  s.q('.dk-top').getBoundingClientRect = box(110, 156);
  assert.deepEqual([pane.scrollTop || 0, s.root.hasAttribute('data-more')], [0, false]);
  draw({ fail: true, note: '읽을 자료가 없는 폴더입니다.' });
  assert.deepEqual([pane.scrollTop, s.root.hasAttribute('data-more')], [104, true]);
  draw({ fail: true, note: '읽을 자료가 없는 폴더입니다.' });
  assert.equal(pane.scrollTop, 104);
});

test('복사했다는 답도 단추 뒤에 서면 한 번 데려온다. 늘 서 있던 말과 넘겨 본 카드에 남은 답으로는 굴리지 않고, 「더 하기」도 펼치지 않는다', t => {
  const r = rig({ now: [HAND], reduced: true }), s = stand(t, 640, 343), pane = s.q('.tl-detail'), said = { told: true, note: '초안을 복사했습니다. 붙여 넣어 보내 주세요.' };
  const box = (top, bottom) => () => ({ top, bottom, height: bottom - top, left: 0, right: 0, width: 300 });
  r.skipHello();
  const acts = [{ id: '1', kind: 'go' }, { id: '2', kind: '' }], draw = (detail, id = r.deck.card.id) => { s.view.render({ ...r.deck, card: { ...r.deck.card, id } }, { ...r.today, narrow: true, detail: { acts, ...detail } }); return pane.scrollTop || 0; };
  s.q('.d-note').getBoundingClientRect = box(250, 290); s.q('.d-note').classList.remove('fail'); s.q('.d-btns').getBoundingClientRect = box(200, 300);
  draw({});
  s.q('.dk-top').getBoundingClientRect = box(110, 156);
  assert.deepEqual([draw({}), draw({ note: '메일로 보낼 글입니다.' })], [0, 0]);
  assert.deepEqual([draw(said), draw(said), s.root.hasAttribute('data-more')], [104, 104, false]);
  // 단추가 「보냈어요」로 바뀌며 목록 뷰가 카드를 새로 놓으면 굴린 자리가 처음으로 돌아간다. 같은 답이라도 다시 데려온다
  pane.innerHTML = '<div class="d-wrap"><h2 class="d-h">일</h2><p class="d-note">답</p><div class="d-btns"><button class="btn go" data-c="act:1">보냈어요</button></div></div>'; pane.scrollTop = 0;
  s.q('.d-note').getBoundingClientRect = box(250, 290); s.q('.d-btns').getBoundingClientRect = box(200, 300);
  assert.deepEqual([draw(said), draw(said)], [104, 104]);
  // 다시 복사하면 답이 한 번 걷혔다가 다시 선다. 그때는 또 데려온다
  assert.deepEqual([draw({}), draw(said)], [104, 208]);
  // 답이 남아 있던 카드로 넘겨 가면 카드의 첫머리부터 보인다. 그 카드에서 새로 누른 답은 데려온다
  draw({});
  assert.deepEqual([draw(said, 'ops:day-hand-2'), draw({ told: true, note: '파일을 만들었습니다.' }, 'ops:day-hand-2')], [208, 312]);
});

/* 목록 뷰가 하는 대로 카드를 통째로 다시 짓고 그 위에 다시 입힌다 */
function redraw(r, s) {
  const pane = s.q('.tl-detail'), doc = pane.ownerDocument, win = doc.defaultView, time = { now: 1000 };
  Object.defineProperty(win, 'performance', { configurable: true, value: { now: () => time.now } });
  const btn = (id, name, go, off) => `<button class="btn${go ? ' go' : ''}" data-c="act:${id}"${off ? ' disabled' : ''}>${name}</button>`;
  return { pane, doc, time, at: () => doc.activeElement.dataset.c || doc.activeElement.dataset.dk || doc.activeElement.className,
    card(first, over = {}, rest = '', more = {}) {
      s.view.before(r.deck);
      const was = doc.activeElement.dataset.c;
      pane.innerHTML = `<div class="d-wrap"><h2 class="d-h">일</h2>${rest}<div class="d-btns">${btn(...first, true, over.busy)}${over.also ? btn(...over.also) : ''}${over.alone ? '' : btn('skip', '오늘은 넘기기')}</div></div>`;
      [...pane.querySelectorAll('.btn')].find(b => b.dataset.c === was && !b.disabled)?.focus();   // 목록 뷰는 같은 단추에 초점을 돌려놓는다
      s.view.render(over.card ? { ...r.deck, card: { ...r.deck.card, ...over.card } } : r.deck, { ...r.today, detail: { acts: [{ id: first[0], kind: 'do' }, { id: 'skip', kind: 'skip' }] }, ...more });
    } };
}
test('큰 단추가 그 자리에서 다음 일로 바뀌면 초점이 따라가고, 두 번 누른 손이 바뀐 단추까지 누르지 않게 잠깐 받지 않는다', t => {
  const r = rig({ now: [HAND, MONEY], reduced: true }), s = stand(t, 1200, 800), d = redraw(r, s), hits = [];
  s.view.render(r.deck, r.today);
  r.skipHello();
  d.card(['copy', '초안 복사']);
  d.time.now += 1000;
  s.q('[data-c="act:copy"]').focus();
  d.card(['copy', '초안 복사'], { busy: true });   // 복사하는 동안에는 단추가 쉰다
  assert.ok(d.doc.activeElement === d.doc.body);
  d.card(['copy', '초안 복사']);
  assert.equal(d.at(), 'act:copy', '다시 눌리게 되면 돌려준다');
  d.card(['sent', '보냈어요'], { also: ['copy', '초안 복사'] });   // 하던 일은 「더 하기」 안으로 접힌다
  assert.equal(d.at(), 'act:sent');
  const press = () => { const b = s.q('[data-c="act:sent"]'); if (!b.dataset.seen) { b.dataset.seen = '1'; b.addEventListener('click', () => hits.push(d.time.now)); } b.click(); };
  d.time.now += 120; press();
  assert.deepEqual(hits, [], '초안 복사를 두 번 누른 손');
  d.card(['sent', '보냈어요'], { also: ['copy', '초안 복사'] });   // 같은 일로 다시 그려진 것은 새로 기다리지 않는다
  d.time.now += 400; press();
  assert.equal(hits.length, 1);
});

test('카드를 넘기거나 카드가 다시 그려져도 넘기던 단추와 「더 하기」에 초점이 남는다. 끝에 닿아 누를 수 없으면 큰 단추로 간다', t => {
  const r = rig({ now: [HAND, MONEY], reduced: true }), s = stand(t, 1200, 800), d = redraw(r, s);
  s.view.render(r.deck, r.today);
  r.skipHello();
  d.card(['hand', '건넸어요']);
  assert.equal(d.at(), 'act:hand', '카드가 나오면 큰 단추다');
  s.q('.dk-more').focus();
  d.card(['hand', '건넸어요']);
  assert.equal(d.at(), 'more');
  s.q('[data-dk="next"]').focus();
  d.card(['hand', '건넸어요'], { card: { prev: true, next: true } });
  assert.equal(d.at(), 'next');
  r.do('next');
  d.card(['send', '초안 복사']);
  assert.deepEqual([r.deck.card.next, d.at()], [false, 'act:send'], '마지막 카드에는 다음이 없다');
  d.doc.activeElement.blur();
  d.card(['send', '초안 복사']);
  assert.notEqual(d.at(), 'act:send', '카드 안에 초점이 없었으면 빼앗지 않는다');
});

test('보기를 화살표로 바꾸면 초점이 새 보기의 같은 단추로 가고, 선반의 물건에서 물러나면 제목으로 간다', t => {
  const store = memStore();
  store.m.set(KEEP_KEY + 'a1', '{"v":1,"at":{"reply":"2026-12-20"},"seen":["reply"],"shop":false}');
  const r = rig({ now: [HAND], reduced: true, store }), s = stand(t, 1200, 800), d = redraw(r, s), draw = () => { s.view.before(r.deck); s.view.render(r.deck, r.today); };
  draw();
  r.do('keep', 'reply'); draw();
  assert.ok(r.deck.keep, '물건을 가까이 본다');
  s.q('.td-far').focus();
  r.do('keep', ''); draw();
  assert.equal(d.at(), 'td-say');
  r.do('look', 'list'); draw();
  s.q('.tl-list [data-id="list"]').focus();
  r.do('look', 'deck'); draw();
  assert.deepEqual([d.doc.activeElement.dataset.id, !!d.doc.activeElement.closest('.td-top')], ['deck', true]);
  r.do('look', 'list'); draw();
  assert.deepEqual([d.doc.activeElement.dataset.id, !!d.doc.activeElement.closest('.tl-list')], ['list', true]);
});

test('카드에 숨긴 도움말이 있으면 단추가 하나뿐이어도 「더 하기」가 선다', t => {
  const r = rig({ now: [HAND], reduced: true }), s = stand(t, 1200, 800), d = redraw(r, s);
  s.view.render(r.deck, r.today);
  r.skipHello();
  d.card(['hand', '건넸어요'], { alone: true }, '<p class="d-note">도움말</p>');
  assert.equal(!!s.q('.dk-more'), false);
  d.card(['hand', '건넸어요'], { alone: true, card: { tip: true } }, '<p class="d-note">도움말</p>');
  assert.deepEqual([!!s.q('.dk-more'), s.root.hasAttribute('data-more')], [true, false]);
  // 동의를 여쭙는 동안에는 「더 하기」가 서지 않으니 다 펴 둔다
  d.card(['hand', '건넸어요'], { card: { tip: true } }, '<p class="d-note">도움말</p><div class="d-consent"><p>여쭙는 글</p><div class="d-btns"><button class="btn go" data-c="ok:hand">괜찮습니다</button></div></div>');
  assert.deepEqual([!!s.q('.btn.big'), s.root.hasAttribute('data-more')], [false, true]);
});

test('끝낸 순간에 계정이 바뀌면 앞 계정의 쪽지와 금액이 새 화면에 남지 않는다', t => {
  const r = rig({ now: [HAND, MONEY], reduced: true }), s = stand(t, 1200, 800);
  r.skipHello(); s.view.render(r.deck, r.today);
  const cheer = { key: 3, title: '딸기 케이크 1호를 건넸습니다', item: r.deck.card.id, money: { label: '이번 달 받은 돈', from: 0, to: 22000, add: 22000 } };
  s.view.render({ ...r.deck, phase: 'cheer', card: null, cheer }, r.today);
  assert.match(s.q('.td-slip').textContent, /22,000/);
  r.account = 'b2'; r.draw();
  s.view.render(r.deck, r.today);
  assert.deepEqual([s.q('.td-slip').textContent, s.q('.td-slip').classList.contains('on')], ['', false]);
});

test('인사를 들은 뒤 계정이 바뀌면 새 가게의 일을 모으는 동안 앞 가게의 말이 남지 않는다', t => {
  const r = rig({ now: [HAND, MONEY], reduced: true }), s = stand(t, 390, 844), draw = () => s.view.render(r.deck, { ...r.today, narrow: true });
  draw();
  assert.match(s.q('.td-lines').textContent, /건넬 주문 챙겨 뒀어!/);
  r.account = 'b2'; r.extra.reading = true; r.draw(); draw();
  assert.deepEqual([r.deck.phase, s.q('.td-lines').textContent], ['loading', '']);
});

test('저장된 기록이 깨졌어도 새로 시작한다', () => {
  for (const bad of ['{', '[]', '{"v":2}', '{"v":1,"d":"2026-12-21","hi":true}', null]) assert.deepEqual(dayRead(bad, NOW), { v: 1, d: '2026-12-22', hi: false, done: [] });
  assert.deepEqual(dayRead({ v: 1, d: '2026-12-22', hi: true, done: [{ k: 'a', b: 'guest', t: ' 두\n줄 ', at: 1 }, { k: 'b', b: '없는 봇', t: 'x', at: 1 }, 3] }, NOW).done, [{ k: 'a', b: 'guest', t: '두 줄', at: 1 }]);
  assert.deepEqual(keepRead('{'), { v: 1, at: {}, seen: null, shop: false });
  assert.deepEqual(keepRead({ v: 1, at: { reply: '2026-12-22', quote: '2026-12-22', safe: '어제' }, seen: ['ten', 'x', 'reply'] }), { v: 1, at: { reply: '2026-12-22' }, seen: ['reply', 'ten'], shop: false }, '이 PC가 아는 물건만 제 날짜를 갖는다');
  assert.deepEqual(keepsOf({ quote: '2026-12-01' }, { quote: '2026-12-08' }).map(k => k.at), ['2026-12-08'], '가게가 아는 물건은 가게 기록의 날짜만 본다');
  const store = memStore();
  store.m.set(KEEP_KEY + 'a1', '{"v":1,"seen":7}'); store.m.set(DAY_KEY + 'a1', '///');
  assert.equal(rig({ now: [HAND], store }).deck.phase, 'hello');
});

test('친구의 말과 머리 글에는 가운뎃점과 줄표가 없고, 여섯 친구 모두 어느 때나 할 말이 있다', () => {
  const kinds = ['reply', 'hand', 'eve', 'heard', 'quiet', 'send', 'slot', 'paid', 'due', 'cash', 'job', 'account', 'cut', 'found', 'look', 'setup', 'slip', 'wage', 'staff', 'bill', 'cashbill', 'owed', 'taxed', 'pre', 'report', 'short', 'income', ''], all = [];
  for (const b of BOT_ORDER) {
    for (const k of kinds) all.push(giveSay(b, k, 1), giveSay(b, k, 3));
    for (let i = 0; i < 4; i++) for (const o of [{}, { paid: true }, { last: true }, { how: 'sent' }, { how: 'hand' }, { how: 'hand', paid: true }, { how: 'again' }, { how: 'eve' }, { how: 'book' }]) all.push(cheerSay(b, i, o));
    for (const s of ['off', 'done']) all.push(firstSay(b, s));
    for (let i = 0; i < 2; i++) for (const o of [{}, { night: true }, { state: 'off' }, { week: 2, kind: 'found' }, { first: true }]) all.push(pokeSay(b, i, o));
  }
  for (const k of ['first', 'again', 'new', 'check', 'day']) for (const hour of [7, 13, 20]) { const x = helloHead(k, 3, new Date(2026, 11, 22, hour).getTime()); all.push(x.l1, x.l2); if (x.sub) all.push(x.sub); }
  for (const k of KEEPS) all.push(k.thing, k.when, k.how);
  for (const s of all) { assert.ok(typeof s === 'string' && s.trim(), '빈 말'); assert.doesNotMatch(s, /[·ㆍ・—–]/, s); }
  assert.deepEqual(['queue:replies', 'ops:day-hand-1', 'ops:sales-wait-S1', 'collect:x', 'setup:canon', '모르는 줄'].map(kindOf), ['reply', 'hand', 'slot', 'found', 'setup', '']);
  // 가게 장부의 갈래. 앞글자가 겹치는 줄(급여를 보내는 줄과 직원 일로 챙길 줄)도 제 말을 갖는다
  assert.deepEqual(['ops:tax-receipt-check', 'ops:tax-wage-pay-s12026-11', 'ops:tax-wage-ins-2026-11', 'ops:tax-bill-list', 'ops:tax-bill-cash', 'ops:tax-bill-due-1a', 'ops:tax-year-hold-2026-12', 'ops:tax-year-pre-2026-11', 'ops:tax-year-shop-2026', 'ops:tax-year-short', 'ops:tax-year-rest-2026', 'ops:tax-income-file'].map(kindOf),
    ['slip', 'wage', 'staff', 'bill', 'cashbill', 'owed', 'taxed', 'pre', 'report', 'short', 'rest', 'income']);
});
