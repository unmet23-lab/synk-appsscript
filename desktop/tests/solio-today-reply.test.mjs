// 메일 답장을 「오늘」에서 바로 보내는 화면: 문의 한 건(renderer/solio-today-reply.mjs), 칸 그리기(solio-today-reply-view.mjs), 그것이 서는 목록과 한 장씩 보기. 자료는 모두 합성이고 메일은 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createReplyCtl, replyAsk, replyKey, replyOrder, replySay, replyTally, REPLY_HOLD_MS, REPLY_MAX, REPLY_SAVE_MS, REPLY_TEXT } from '../renderer/solio-today-reply.mjs';
import { createReplyView } from '../renderer/solio-today-reply-view.mjs';
import { createTodayListCtl, howOf } from '../renderer/solio-today-list-ctl.mjs';
import { createTodayListView } from '../renderer/solio-today-list-view.mjs';
import { buildTodayModel, COPY_GUARD_MS, fromOps, validateItem } from '../renderer/solio-today-list.mjs';
import { BOOT_MS, createTodayDeckCtl, HELLO_BEAT_MS, HELLO_FIRST_MS } from '../renderer/solio-today-deck.mjs';
import { digits, settle, tidy } from '../renderer/solio-num-field.mjs';
import { createMiniWindow, MiniEvent, MiniKeyboardEvent } from './fixtures/mini-dom.mjs';

const NOW = new Date(2026, 11, 24, 8, 30).getTime(), HOUR = 36e5;
const tick = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const hex = n => n.toString(16).padStart(24, '0');
const TEXT = '안녕하세요, 문의 주셔서 감사합니다.\n딸기 케이크 1호 1개는 45,000원이고 12월 26일 토요일 오후 3시에 준비할 수 있습니다.';
const reply = (n, more = {}) => ({ mark: hex(n), title: '딸기 케이크 문의', kind: 'quote', state: 'ready', to: { address: `guest${n}@example.com`, name: '김서연' }, from: 'shop@example.com', provider: 'naver',
  said: '딸기 케이크 1호 한 개 얼마예요?', at: NOW - HOUR, files: 0, text: TEXT, edited: false, late: false, quote: { label: '딸기 케이크 1호 1개, 12월 26일 오후 3시', amount: 45000 }, first: false, why: [], open: [], need: '', item: '딸기 케이크 1호',
  can: 'send', where: '네이버 메일', reason: null, ...more });
const card = (n, more = {}) => ({ id: `inbox-${n}`, kind: 'lead', title: '메일 문의', reply: reply(n, more) });
const EMPTY = { kind: 'write', text: '', quote: null, need: 'price', item: '수제 잼 세트' };
const labels = p => p.acts.map(a => a.label);

test('화면이 아는 글자 수와 되돌릴 수 있는 시간은 본체의 것과 같다', () => {
  const main = createRequire(import.meta.url);
  assert.deepEqual([REPLY_MAX, REPLY_HOLD_MS], [main('../src/mail-letter.cjs').LIMIT.body, main('../src/solio-reply-desk.cjs').HOLD]);
});

/* ── 문의 한 건 ── */
test('견적이 함께 나가면 손님이 답할 주소가 들어간다고 보내시기 전에 알린다. 견적이 나가지 않을 때는 말하지 않는다', () => {
  const tip = (r, mine = null) => replyAsk(card(1, r), mine, NOW).write.tip, on = more => ({ on: { mark: hex(1), ...more } });
  const off = fit => on({ off: { say: '금액이 다릅니다.', fit } });
  assert.deepEqual([tip({}), tip({}, { text: '고친 글', said: reply(1).said }), tip({ first: true }), tip({ first: true }, on({ ask: {} })), tip({ open: ['초도 주시나요?'] }), tip({}, off({ keep: true }))], Array(6).fill(REPLY_TEXT.link));
  assert.deepEqual([tip({ quote: null }), tip({ can: 'copy' }), tip({ state: 'unknown' }), tip(EMPTY), tip({ first: true }, on({ ask: { quote: false } })), tip({}, off(null))], Array(6).fill(''));
});
test('본체가 써 준 답장이 문의 한 건으로 선다: 누가, 언제, 무엇을 물었고, 어디로 무엇이 나가는지', () => {
  const p = replyAsk(card(1), null, NOW);
  assert.deepEqual([p.id, p.who, p.when, p.said], ['ops:inbox-1', '김서연님 문의', '오늘 오전 7:30', '딸기 케이크 문의\n딸기 케이크 1호 한 개 얼마예요?']);
  assert.deepEqual([p.write.text, p.write.to, p.write.label, p.write.quote, p.write.live, p.write.lock, p.write.titled], [TEXT, 'guest1@example.com', '답장과 견적', ['딸기 케이크 1호 1개, 12월 26일 오후 3시', '45,000원'], false, false, true]);
  assert.deepEqual([labels(p), p.go], [['보내기', '견적 비서에서 보기', '메일함 열기', '답하지 않고 끝내기'], 'send']);
  assert.deepEqual(p.acts[0].run, { ops: { id: 'inbox-1', reply: { op: 'send', key: 'ops:inbox-1', mark: hex(1) } } });
  // 이름을 모르면 메일 제목으로, 제목도 없으면 두루 부르는 말로 부른다. 「님」을 두 번 붙이지 않는다
  assert.equal(replyAsk(card(1, { to: { address: 'a@example.com', name: '' } })).who, '딸기 케이크 문의');
  assert.equal(replyAsk(card(1, { to: null, title: '' })).who, '받은 문의');
  assert.equal(replyAsk(card(1, { to: { address: 'a@example.com', name: '이민준님' } })).who, '이민준님 문의');
});

test('보내는 중인 답장과 꼴이 다른 카드는 서지 않는다', () => {
  for (const c of [card(1, { state: 'holding' }), card(1, { state: 'done' }), card(1, { mark: 'x' }), { ...card(1), id: 'inbox 1' }, { ...card(1), id: '가게' }, { id: 'inbox-1' }, null]) assert.equal(replyAsk(c), null);
});

test('아직 답하지 않은 말이 있으면 바로 보내기보다 더 적기를 먼저 내밀고, 보고 나면 보내기가 큰 단추다', () => {
  const c = card(1, { open: ['초도 꽂아 주시나요?'] }), first = replyAsk(c, null, NOW);
  assert.deepEqual([first.go, labels(first).slice(0, 2), first.write.open], ['write', ['답 더 적기', '이대로 보내기'], ['초도 꽂아 주시나요?']]);
  assert.deepEqual([replyAsk(c, { text: TEXT + '\n초는 넣어 드립니다.', said: c.reply.said }).go, replyAsk(c, { looked: c.reply.said }).go, replyAsk(card(1, { open: ['초도요?'], edited: true })).go], ['send', 'send', 'send']);
  // 보고 난 뒤에 온 새 글에는 다시 여쭌다
  const later = replyAsk(card(1, { open: ['주차 되나요?'], said: '새 글' }), { looked: '앞 글' });
  assert.equal(later.go, 'write');
});

test('적는 사이 손님이 새 글을 보냈으면 적던 글을 두고 그 말을 먼저 한다. 앱을 다시 켜도 남는다', () => {
  const p = replyAsk(card(1, { said: '두 개로 바꿀게요.' }), { text: '적던 글', said: '한 개요.' });
  assert.deepEqual([p.write.late, p.write.text, p.write.live, p.go, labels(p).slice(0, 2)], [REPLY_TEXT.late, '적던 글', true, 'write', ['새 글 보고 고치기', '45,000원 견적과 함께 보내기']]);
  assert.equal(replyAsk(card(1, { edited: true, late: true })).write.late, REPLY_TEXT.late);
  assert.equal(replyAsk(card(1, { edited: true, late: true, said: '새 글' }), { looked: '새 글', text: '고친 글', said: '새 글' }).go, 'send');
});

test('값을 몰라 견적을 쓰지 못했으면 값 하나를 여쭙고, 적기 전에는 견적 쓰기가 흐리다', () => {
  const p = replyAsk(card(1, EMPTY));
  assert.deepEqual([p.go, labels(p), p.acts[0].disabled, p.write.price, p.write.show], ['fill', ['견적 쓰기', '직접 답장 쓰기', '메일함 열기', '답하지 않고 끝내기'], true, { label: '수제 잼 세트 한 개 값', value: '' }, false]);
  const q = replyAsk(card(1, EMPTY), { price: '32000', item: EMPTY.item });
  assert.deepEqual([q.acts[0].disabled, q.acts[0].run.ops.reply.price], [false, 32000]);
  for (const bad of ['0', '100000001', '', '12a']) assert.equal(replyAsk(card(1, EMPTY), { price: bad, item: EMPTY.item }).acts[0].disabled, true, bad);
  // 무엇의 값인지는 그 상품을 세는 말로 적는다. 부르신 만큼이 이름에 든 것(「꿀떡 3kg」)은 그 모두의 값이다
  for (const [item, per, label] of [['티셔츠', '장', '티셔츠 한 장 값'], ['원데이 클래스', '명', '원데이 클래스 한 명 값'], ['꿀떡 3kg', '', '꿀떡 3kg 값']]) assert.equal(replyAsk(card(1, { ...EMPTY, item, per })).write.price.label, label);
  // 답장부터 쓰겠다고 하면 값 칸을 접고 글 칸을 연다
  const w = replyAsk(card(1, EMPTY), { on: { mark: hex(1), write: true } });
  assert.deepEqual([w.write.show, w.write.price, w.go, labels(w)], [true, null, 'write', ['답장 쓰기', '값 적기', '메일함 열기', '답하지 않고 끝내기']]);
  // 가격표에 없는 상품이라고 써 둔 답장이 있으면 값 칸이 함께 서 있다. 값을 적기 전에는 그대로 보내고, 적으면 견적이 큰 단추가 된다
  const none = { kind: 'write', text: '말씀하신 당근 케이크는 지금 상품에 없습니다.', quote: null, need: 'price', item: '당근 케이크' }, a = replyAsk(card(1, none)), b = replyAsk(card(1, none), { price: '38000', item: none.item });
  assert.deepEqual([a.go, labels(a), a.write.price, a.write.show], ['send', ['보내기', '견적 비서에서 보기', '메일함 열기', '답하지 않고 끝내기'], { label: '당근 케이크 한 개 값', value: '' }, true]);
  assert.deepEqual([b.go, labels(b), b.acts[0].disabled, b.write.show], ['fill', ['견적 쓰기', '이대로 보내기', '메일함 열기', '답하지 않고 끝내기'], false, true]);
  assert.deepEqual([replyAsk(card(1, { ...none, open: ['주차 되나요?'] })).go, replyAsk(card(1, none), { price: '0', item: none.item }).go], ['write', 'send'], '답하지 않은 말이 있으면 답부터이고, 값이 아닌 것을 적으면 견적을 내밀지 않는다');
  // 써 둔 글을 다 지우셔도 적으시던 칸은 사라지지 않는다. 빈 답장을 직접 쓰기 시작하셨으면 첫 글자에 값 칸이 다시 끼어들지 않는다
  const wiped = replyAsk(card(1, none), { text: '', said: reply(1).said }), begun = replyAsk(card(1, EMPTY), { text: '안', said: reply(1).said, on: { mark: hex(1), write: true } });
  assert.deepEqual([wiped.write.show, !!wiped.write.price, labels(wiped).slice(0, 2)], [true, true, ['견적 쓰기', '직접 답장 쓰기']]);
  assert.deepEqual([begun.write.show, begun.write.price, begun.go], [true, null, 'send']);
  // 1억 원을 넘기면 큰 단추가 「보내기」로 바뀌지 않고 까닭을 말한다
  const over = replyAsk(card(1, none), { price: '380000000', item: none.item });
  assert.deepEqual([over.go, over.acts[0].disabled, over.note, over.fail, labels(over).slice(0, 2)], ['fill', true, REPLY_TEXT.over, true, ['견적 쓰기', '이대로 보내기']]);
  // 답장 번호가 바뀌면(손님의 새 글) 앞 번호에서 펼친 것은 쓰지 않는다
  assert.equal(replyAsk(card(2, EMPTY), { on: { mark: hex(1), write: true } }).go, 'fill');
});

test('보낼 길이 없는 메일은 복사로 잇고, 보냈는지 모르는 답장은 다시 보내지 않고 여쭙는다', () => {
  const copy = replyAsk(card(1, { can: 'copy' }));
  assert.deepEqual([copy.go, labels(copy)], ['copy', ['답장 복사', '메일함 열기', '보냈어요', '답하지 않고 끝내기']]);
  assert.deepEqual(copy.acts[2].run, { ops: { id: 'inbox-1', mark: 'sent' } });
  const lost = replyAsk(card(1, { state: 'unknown', reason: { name: 'UNSURE', say: '보내는 중에 끊겨 나갔는지 확실하지 않습니다.', go: 'settle' } }));
  assert.deepEqual([lost.go, labels(lost), lost.write.lock, lost.stuck, lost.note, lost.fail], ['mail', ['보낸메일함 열기', '갔어요', '안 갔어요'], true, true, '보내는 중에 끊겨 나갔는지 확실하지 않습니다.', true]);
  assert.ok(!lost.acts.some(a => a.run.ops.reply.op === 'send'), '두 번 나갈 길이 없다');
});

test('못 보낸 까닭마다 먼저 할 일이 큰 단추다: 연결이 풀렸으면 다시 잇기, 읽지 못했으면 메일함, 그 밖에는 다시 보내기', () => {
  const of = name => { const p = replyAsk(card(1, { state: 'failed', reason: { name, say: '까닭', go: 'again' } })); return [p.go, p.acts[0].label]; };
  assert.deepEqual([of('RECONNECT'), of('UNREAD'), of('OFFLINE')], [['estimate', '메일함 다시 잇기'], ['mail', '메일함 열기'], ['send', '다시 보내기']]);
});

test('이 메일함의 첫 답장은 보내는 주소를 한 번 확인한다. 확인하면 확인했다는 말을 함께 보낸다', () => {
  const c = card(1, { first: true }), p = replyAsk(c);
  assert.deepEqual([p.acts[0].run, p.acts[0].ends], [{ reply: { do: 'ask' } }, undefined]);
  const q = replyAsk(c, { on: { mark: hex(1), ask: {} } });
  assert.deepEqual([q.acts.length, q.acts[0].consent.confirm, q.acts[0].consent.list, q.acts[0].consent.market, q.acts[0].run.ops.reply.first], [1, '이 주소로 보내기', ['shop@example.com'], '받는 주소: guest1@example.com', true]);
});

test('고친 글이 견적과 어긋나면 한 번 묻는다. 새로 적으신 금액은 견적이 따라가고, 견적 없이 보내는 길을 늘 함께 둔다', () => {
  const of = (off, more = {}) => replyAsk(card(1), { text: '고친 글', said: reply(1).said, ...more, on: { mark: hex(1), off, price: off.fit?.ask === true } }), rest = ['처음 글로 되돌리기', '답하지 않고 끝내기'];
  const a = of({ say: '40,000원으로 맞춥니다.', fit: { price: 40000, amount: 40000 } });
  assert.deepEqual([a.go, labels(a), a.note, a.fail, a.write.price, a.write.quote[1]], ['send', ['40,000원으로 보내기', '견적 없이 글만 보내기', ...rest], '40,000원으로 맞춥니다.', false, null, '40,000원']);
  assert.deepEqual([a.acts[0].run.ops.reply.price, a.acts[1].run.ops.reply.quote], [40000, false]);
  const b = of({ say: '다른 금액이 있습니다.', fit: { keep: true } });
  assert.deepEqual([labels(b)[0], b.acts[0].run.ops.reply.quote, b.fail, b.write.quote[1]], ['이대로 보내기', true, false, '45,000원']);
  const c = of({ say: '때가 다릅니다.', fit: null });
  assert.deepEqual([c.go, labels(c), c.fail, c.write.price], ['bare', ['견적 없이 글만 보내기', ...rest], true, null]);
  // 글만으로는 값을 정할 수 없으면 값 칸이 선다. 값을 적으시면 견적이 먼저다
  const ask = { say: '금액이 다릅니다.', fit: { ask: true } };
  const { item } = reply(1), at = price => { const p = of(ask, { price, item }); return [p.go, labels(p).slice(0, 2), p.acts[0].disabled]; }, two = ['견적 쓰기', '견적 없이 글만 보내기'];
  assert.equal(of(ask).write.price.label, '딸기 케이크 1호 한 개 값');
  // 적기 전에도, 1억 원을 넘게 적으셔도 같은 자리에 견적 없이 나가는 단추가 서지 않는다
  assert.deepEqual(['', '50000', '100000000', '100000001', '999999999999'].map(at), [['fill', two, true], ['fill', two, false], ['fill', two, false], ['fill', two, true], ['fill', two, true]]);
});

test('어느 상태에서나 단추의 열쇠가 겹치지 않고 큰 단추는 하나이며, 줄의 꼴을 지키고 글에 가운뎃점과 줄표가 없다', () => {
  const states = [{}, { open: ['주차 되나요?'] }, { late: true, edited: true }, { edited: true }, EMPTY, { ...EMPTY, need: '' }, { can: 'copy' }, { can: 'copy', text: '', quote: null }, { need: 'price' }, { first: true },
    ...['RECONNECT', 'UNREAD', 'OFFLINE', 'REFUSED'].map(name => ({ state: 'failed', reason: { name, say: '까닭입니다.', go: 'again' } })), { state: 'unknown', reason: { name: 'UNSURE', say: '모릅니다.', go: 'settle' } }];
  const mine = [null, { text: '고친 글', said: reply(1).said }, { text: '', said: reply(1).said }, { on: { mark: hex(1), price: true } }, ...[{ price: 40000, amount: 40000 }, { keep: true }, { ask: true }, null].map(fit => ({ on: { mark: hex(1), off: { say: '다릅니다.', fit }, price: fit?.ask === true } })), { on: { mark: hex(1), ask: {} } }, { text: '적던 글', said: '앞 글' }];
  for (const s of states) for (const k of mine) {
    const c = card(1, s), p = replyAsk(c, k, NOW), at = JSON.stringify([s, k]);
    assert.equal(new Set(p.acts.map(a => a.id)).size, p.acts.length, at);
    assert.ok(p.acts.some(a => a.id === p.go), at);
    assert.doesNotMatch(JSON.stringify([labels(p), p.note, p.write.late, p.write.openTitle, p.write.label, p.write.hint]), /[·—]/, at);
    assert.ok(!p.write.lock || p.go !== 'send', at);
    const m = buildTodayModel({ ops: { data: { cards: [c], asOf: '2026-12-24' }, state: 'ready' }, reply: new Map([[replyKey(c), k]]), setup: { state: 'ready' }, now: NOW });
    const go = m.scene.controls.filter(x => x.go);
    assert.ok(go.length <= 1 && m.scene.detail.write.key === 'ops:inbox-1', at);
    const { asks } = fromOps({ cards: [c], asOf: '2026-12-24' }, NOW, new Map([[replyKey(c), k]]));
    assert.deepEqual(validateItem({ id: 'queue:replies', src: 'queue', band: 'now', rank: 100, title: '문의 1건에 답하기', line: '', meta: '', fp: 'x', group: null, row: null, detail: { kind: 'reply', head: '문의 1건에 답하기', lead: '', cur: asks[0].key, asks, more: '다음 문의', unit: '건' } }), [], at);
  }
});

/* ── 차례와 첫인사 ── */
test('못 보낸 답장이 먼저, 그다음은 먼저 보내신 손님부터다. 다른 원천의 문의는 오던 차례를 지킨다', () => {
  const of = (n, more) => replyAsk(card(n, more), null, NOW), other = { key: 'queue:x' }, two = { key: 'queue:y' };
  const list = [of(1, { at: NOW - HOUR }), other, of(2, { at: NOW - 5 * HOUR }), two, of(3, { state: 'failed', reason: { name: 'OFFLINE', say: '까닭' }, at: NOW })].sort(replyOrder);
  assert.deepEqual(list.map(a => a.key), ['ops:inbox-3', 'queue:x', 'queue:y', 'ops:inbox-2', 'ops:inbox-1']);
});

test('첫인사는 써 둔 것만 써 뒀다고 하고, 밤사이 온 것만 있을 때만 밤새라고 한다', () => {
  const of = (n, more) => replyAsk(card(n, more), null, NOW), three = [1, 2, 3].map(n => of(n));
  const say = (list, now = NOW) => replySay(replyTally(list, now));
  assert.equal(say(three), '밤새 문의 3건! 답장이랑 견적 써 뒀어!');
  assert.equal(say(three.slice(0, 1)), '밤새 문의가 왔어! 답장이랑 견적 써 뒀어!');
  assert.equal(say([of(1), of(2, EMPTY), of(3, EMPTY)]), '밤새 문의 3건! 1건은 답장 써 뒀어!');
  assert.equal(say([of(1, EMPTY), of(2, EMPTY)]), '밤새 문의 2건 왔어! 같이 답하자!');
  assert.equal(say([of(1), of(2, { quote: null })]), '밤새 문의 2건! 답장이랑 견적 써 뒀어!');
  assert.equal(say([of(1, { quote: null })]), '밤새 문의가 왔어! 답장 써 뒀어!');
  assert.equal(say([of(1), of(2, { state: 'unknown' })]), '못 보낸 답장이 있어! 같이 보자!');
  assert.equal(say([of(1), of(2, { at: NOW - 40 * HOUR })]), '문의 2건, 답장이랑 견적 써 뒀어!', '그저께 온 것이 섞이면 밤새가 아니다');
  assert.equal(say([of(1, { at: NOW + 4 * HOUR })], NOW + 5 * HOUR), '문의가 왔어! 답장이랑 견적 써 뒀어!', '낮에는 밤새라고 하지 않는다');
  assert.equal(say([of(1), { key: 'queue:x', draft: '초안' }]), '문의 2건, 답장이랑 견적 써 뒀어!', '온 때를 모르면 말하지 않는다');
  for (const n of [1, 3]) assert.doesNotMatch(replySay(n), /[·—]/);
});

/* ── 조정기와 목록 ── */
/* 본체와 앱 흉내: 답장 카드와 메일함을 쥐고, 목록 조정기와 답장 조정기를 앱처럼 잇는다. out은 정말 나간 답장, hold는 되돌릴 틈에 있는 답장이다 */
function rig({ cards = [card(1), card(2, { to: { address: 'guest2@example.com', name: '이민준' }, at: NOW - 2 * HOUR })], main = {} } = {}) {
  const h = { now: NOW, account: 'a1', cards, calls: [], says: [], timers: new Map(), seq: 0, copied: [], did: [], undone: [], returned: [], reads: 0, notes: 0, gate: null };
  const page = () => ({ cards: h.cards, asOf: '2026-12-24', revision: 'r' });
  h.page = page();
  const setTimer = (fn, ms) => { const id = ++h.seq; h.timers.set(id, { fn, at: h.now + ms }); return id; }, clearTimer = id => { h.timers.delete(id); };
  const put = (c, patch) => { h.cards = h.cards.map(x => (x.id === c.id ? { ...x, reply: { ...x.reply, ...patch } } : x)); return { ok: true, data: page() }; };
  h.put = (n, patch) => put({ id: `inbox-${n}` }, patch);
  h.run = async input => {
    h.calls.push(input);
    if (h.gate) await h.gate;
    const c = h.cards.find(x => x.reply?.mark === input.mark);
    if (main[input.op]) { const r = await main[input.op](input, c, h); if (r) return r; }
    if (input.op === 'unsend') { const held = h.cards.find(x => x.reply?.token === input.token); return held ? put(held, { state: 'ready', token: '' }) : { ok: false, code: 'LATE', message: '이미 보냈습니다.' }; }
    if (!c) return { ok: false, code: 'STALE', message: '그사이 손님이 새 글을 보냈습니다. 확인하고 다시 눌러 주세요.' };
    // 값이 함께 온 저장은 견적 쓰기를 되돌리는 것이다. 0이면 견적을 쓰기 앞의 답장으로 돌아간다
    if (input.op === 'draft' && input.price === 0) { const { text } = h.was; put(c, { ...h.was, said: c.reply.said, text: input.text || text, edited: !!input.text, late: input.late === true }); return { ok: true }; }
    if (input.op === 'draft') { put(c, { text: input.text || TEXT, edited: !!input.text, late: input.late === true }); return { ok: true }; }
    if (input.op === 'send') return { ...put(c, { state: 'holding', token: 'T' + c.id, ...(input.text ? { text: input.text } : {}) }), undo: { op: 'unsend', token: 'T' + c.id } };
    if (input.op === 'fill') { h.was = c.reply; return { ...put(c, { mark: hex(90), text: `${input.price}원입니다.`, quote: { label: '새 견적', amount: input.price }, edited: false, need: '' }), undo: { price: 0 } }; }
    if (input.op === 'sent') { h.cards = h.cards.filter(x => x !== c); return { ok: true, data: page() }; }
    if (input.op === 'unsent') return put(c, { state: 'failed', reason: { name: 'REFUSED', say: '나가지 않았습니다. 다시 보내 주세요.', go: 'again' } });
    return { ok: true, data: page() };
  };
  h.reread = async () => { h.reads++; h.page = page(); return true; };
  h.ctl = createReplyCtl({ account: () => h.account, data: () => h.page, take: d => { h.page = d; }, reread: h.reread, send: i => h.run(i), copy: async t => { h.copied.push(t); return true; }, render: () => h.draw(), setTimer, clearTimer,
    say: t => { h.says.push(t); h.list.say(t); h.draw(); }, returned: k => h.returned.push(k) });
  h.list = createTodayListCtl({ now: () => h.now, setTimer, clearTimer, account: () => h.account, render: () => h.draw(), store: { get: () => null, set: () => true },
    run: { ops: (o, still) => (o.reply ? h.ctl.act(o, still) : (h.calls.push(o), { ok: true })), reply: p => h.ctl.local(p), replyField: (k, v) => h.ctl.field(k, v), finished: r => h.did.push(r), undone: r => h.undone.push(r) } });
  h.draw = () => { h.scene = h.list.scene({ ops: { data: h.page, state: 'ready' }, reply: h.ctl.kept(), setup: { state: 'ready' }, now: h.now }); h.view?.render(h.scene); return h.scene; };
  h.c = async id => { const r = h.list.handle({ act: 'c', id }); await tick(); return r; };
  h.cur = () => h.scene.detail?.cur || '';
  h.press = (id, step = 'act') => h.c(`${step}:${h.cur()}:${id}`);
  h.type = (text, name = 'text') => h.list.handle({ act: 'field', key: `reply:${name}:${h.cur()}`, value: text });
  h.pass = async ms => { h.now += ms; for (const [id, t] of [...h.timers]) if (t.at <= h.now) { h.timers.delete(id); t.fn(); } await tick(); };
  h.w = () => h.scene.detail.write;
  h.big = () => h.scene.controls.find(c => c.go && !c.off)?.label || '';
  h.draw();
  return h;
}

test('보내기 한 번으로 다음 문의가 펼쳐지고, 되돌리면 보내기를 거두고 그 문의로 돌아온다', async () => {
  const h = rig();
  assert.deepEqual([h.cur(), h.big()], ['ops:inbox-2', '보내기'], '먼저 보내신 손님부터');
  await h.press('send');
  assert.deepEqual(h.calls, [{ action: 'reply', op: 'send', mark: hex(2) }], '고치지 않은 글은 보내지 않는다. 답장 번호가 같은 글임을 보증한다');
  assert.deepEqual([h.scene.toast, h.cur(), h.scene.detail.asks.length], [{ text: '이민준님께 답장과 견적을 보냅니다.', undo: true }, 'ops:inbox-1', 1]);
  assert.deepEqual(h.did, [{ item: 'queue:replies', owner: 'ops:inbox-2', how: 'send' }], '아직 보냈다고 하지 않는다');
  await h.c('undo');
  assert.deepEqual([h.calls.at(-1), h.cur(), h.scene.detail.asks.length, h.undone], [{ action: 'reply', op: 'unsend', token: 'Tinbox-2' }, 'ops:inbox-2', 2, [{ item: 'queue:replies', owner: 'ops:inbox-2' }]]);
});

test('두 번 누른 손이 다음 손님의 답장까지 보내지 않는다', async () => {
  const h = rig();
  await h.press('send');
  await h.press('send');
  assert.equal(h.calls.length, 1);
  await h.pass(COPY_GUARD_MS);
  await h.press('send');
  assert.deepEqual(h.calls.map(c => c.mark), [hex(2), hex(1)]);
  assert.equal(h.scene.detail?.kind === 'reply', false, '다 보냈으면 줄이 빠진다');
});

test('보내는 동안에는 같은 문의의 다른 단추도 받지 않고 글 칸이 잠긴다', async () => {
  const h = rig();
  let open; h.gate = new Promise(r => { open = r; });
  await h.press('send');
  assert.equal(h.w().lock, true);
  await h.press('mail'); await h.press('send');
  assert.equal(h.calls.length, 1);
  // 넘기기와 끝내기도 받지 않는다. 받으면 다음 문의로 넘어간 뒤 보낸 답이 와서 문의 묶음을 떠난다
  for (const id of ['skip', 'seen', 'estimate']) await h.press(id);
  assert.deepEqual([h.calls.length, h.cur(), h.did], [1, 'ops:inbox-2', []]);
  open(); await tick();
  assert.equal(h.cur(), 'ops:inbox-1');
});

test('답이 오기를 기다리는 사이 다른 문의를 고르셨으면, 보낸 뒤에도 그 문의에 머문다', async () => {
  const h = rig({ cards: [1, 2, 3].map(n => card(n, { at: NOW - (4 - n) * HOUR })) });
  let open; h.gate = new Promise(r => { open = r; });
  await h.press('send');
  await h.c('ask:ops:inbox-3');
  assert.equal(h.cur(), 'ops:inbox-3');
  open(); await tick();
  assert.deepEqual([h.cur(), h.scene.detail.asks.length], ['ops:inbox-3', 2]);
});

test('묶음 위의 안내는 지금 펼친 문의가 무엇으로 끝나는지 말한다', async () => {
  const h = rig({ cards: [card(1), card(2, { can: 'copy', at: NOW - 30 * 6e4 }), card(3, { state: 'unknown', at: NOW - 5 * 6e4 })] }), lead = async id => { await h.c('ask:ops:inbox-' + id); return h.scene.detail.lead; };
  assert.deepEqual([await lead(1), await lead(2), await lead(3)], ['답장을 보내면 다음 문의가 펼쳐집니다.', '초안을 보낸 뒤 끝냈다고 표시하면 다음 문의가 펼쳐집니다.', '갔는지 알려 주시면 다음 문의가 펼쳐집니다.']);
  assert.equal(rig({ cards: [card(1)] }).scene.detail.lead, '답장을 보내면 목록에서 빠집니다.');
});

test('늦어서 되돌리지 못하면 까닭을 말하고 끝낸 채로 둔다', async () => {
  const h = rig();
  await h.press('send');
  h.put(2, { token: '' });
  await h.c('undo');
  assert.deepEqual([h.scene.toast, h.undone], [{ text: '이미 보냈습니다.', undo: false }, []]);
});

test('고친 글은 그대로 나가고, 적기를 멈추면 본체에도 남는다', async () => {
  const h = rig();
  h.type('고친 글입니다.');
  assert.deepEqual([h.w().text, h.w().live, h.calls.length], ['고친 글입니다.', true, 0]);
  await h.pass(REPLY_SAVE_MS);
  assert.deepEqual(h.calls, [{ action: 'reply', op: 'draft', mark: hex(2), text: '고친 글입니다.' }]);
  h.list.handle({ act: 'field', key: 'reply:rest:ops:inbox-2', value: '' }); await tick();
  assert.equal(h.calls.length, 1, '남긴 글은 다시 남기지 않는다');
  h.type('더 고친 글입니다.');
  await h.press('send');
  assert.deepEqual(h.calls.at(-1), { action: 'reply', op: 'send', mark: hex(2), text: '더 고친 글입니다.' });
  await h.pass(REPLY_SAVE_MS);
  assert.equal(h.calls.filter(c => c.op === 'draft').length, 1, '보낸 뒤에 늦은 저장이 나가지 않는다');
  h.type('x'.repeat(REPLY_MAX + 50));
  assert.equal(h.w().text.length, REPLY_MAX);
});

test('적자마자 창이 닫혀도 마지막 말까지 본체에 남는다. 앞의 저장이 아직 가는 중이어도 기다리지 않는다', async () => {
  const h = rig();
  h.type('고친 글입니다.');
  h.ctl.flush(); await tick();
  assert.deepEqual(h.calls, [{ action: 'reply', op: 'draft', mark: hex(2), text: '고친 글입니다.' }]);
  await h.pass(REPLY_SAVE_MS);
  assert.equal(h.calls.length, 1, '걸어 둔 저장은 거둔다');
  h.gate = new Promise(() => {});
  h.type('더 고친 글'); await h.pass(REPLY_SAVE_MS);
  h.type('더 고친 글입니다.');
  h.put(2, { mark: hex(22), said: '새 글' });
  h.ctl.heard(); await tick();
  h.ctl.flush(); await tick();
  assert.deepEqual(h.calls.slice(1), [{ action: 'reply', op: 'draft', mark: hex(2), text: '더 고친 글' }, { action: 'reply', op: 'draft', mark: hex(22), text: '더 고친 글입니다.', late: true }]);
});

test('고치지 않았거나 이미 남긴 글, 보내는 중인 답장은 창이 닫힐 때 다시 적지 않는다', async () => {
  const h = rig();
  h.ctl.flush(); await tick();
  assert.equal(h.calls.length, 0);
  h.type('고친 글입니다.'); await h.pass(REPLY_SAVE_MS);
  h.ctl.flush(); await tick();
  assert.equal(h.calls.length, 1);
  h.type('다시 고친 글');
  h.put(2, { state: 'holding' });
  h.ctl.heard(); await tick();
  h.ctl.flush(); await tick();
  assert.equal(h.calls.length, 1);
});

test('저장이 아직 가는 중에 보내기를 누르면 그 저장이 끝난 뒤에 보낸다', async () => {
  const h = rig();
  let open; h.gate = new Promise(r => { open = r; });
  h.type('고친 글');
  await h.pass(REPLY_SAVE_MS);
  await h.press('send');
  assert.deepEqual(h.calls.map(c => c.op), ['draft']);
  open(); h.gate = null; await tick();
  assert.deepEqual(h.calls.map(c => c.op), ['draft', 'send']);
});

test('적는 사이 새 글이 와도 적던 글과 보던 문의를 지키고, 보고 고치겠다고 할 때까지 그 말이 남는다', async () => {
  const h = rig();
  h.type('적던 글');
  h.put(2, { mark: hex(22), said: '두 개로 바꿀게요.' });
  h.ctl.heard(); await tick();
  assert.deepEqual([h.cur(), h.w().text, h.w().late, h.big()], ['ops:inbox-2', '적던 글', REPLY_TEXT.late, '새 글 보고 고치기']);
  h.type('적던 글이요');
  assert.equal(h.w().late, REPLY_TEXT.late, '글자 하나로 사라지지 않는다');
  await h.pass(REPLY_SAVE_MS);
  assert.deepEqual(h.calls.at(-1), { action: 'reply', op: 'draft', mark: hex(22), text: '적던 글이요', late: true });
  await h.press('write');
  assert.deepEqual([h.w().late, h.w().focus.on, h.big()], ['', 'text', '45,000원 견적과 함께 보내기']);
  // 앱을 다시 켠 것처럼: 조정기는 비었고 본체가 남긴 표시로 다시 알린다
  h.type('두 개로 준비할게요.'); await h.pass(REPLY_SAVE_MS);
  assert.equal('late' in h.calls.at(-1), false);
});

test('본체의 판이 앞서 있으면 새로 읽고, 답할 것이 없어졌으면 알림으로 말한다', async () => {
  const h = rig();
  h.put(2, { mark: hex(22), said: '새 글' });
  await h.press('send');
  assert.deepEqual([h.reads, h.scene.detail.note, h.scene.detail.fail, h.cur()], [1, '그사이 손님이 새 글을 보냈습니다. 확인하고 다시 눌러 주세요.', true, 'ops:inbox-2']);
  h.cards = h.cards.filter(c => c.id !== 'inbox-2');
  await h.pass(COPY_GUARD_MS);
  await h.press('send');
  assert.deepEqual([h.cur(), h.scene.toast.text, h.did.length], ['ops:inbox-1', '그사이 손님이 새 글을 보냈습니다. 확인하고 다시 눌러 주세요.', 0]);
});

test('첫 발송은 주소를 보이고, 닫거나 확인한다. 본체가 처음이라고 하면 그때도 편다', async () => {
  const h = rig({ cards: [card(1, { first: true })] });
  await h.press('send');
  assert.deepEqual([h.calls.length, h.big(), h.scene.detail.acts[0].consent.points], [0, '이 주소로 보내기', ['보내는 주소: shop@example.com', '받는 주소: guest1@example.com']]);
  await h.press('send', 'ok');
  assert.equal(h.calls.length, 0, '방금 편 확인을 잇달아 누른 손으로 넘기지 않는다');
  await h.pass(COPY_GUARD_MS);
  await h.press('send', 'no');
  assert.equal(h.big(), '보내기');
  await h.pass(COPY_GUARD_MS); await h.press('send'); await h.pass(COPY_GUARD_MS); await h.press('send', 'ok');
  assert.deepEqual(h.calls, [{ action: 'reply', op: 'send', mark: hex(1), first: true }]);

  const g = rig({ cards: [card(1)], main: { send: i => (i.first ? null : { ok: false, code: 'FIRST', message: '주소를 확인해 주세요.' }) } });
  g.put(1, { first: true });
  await g.press('send');
  assert.deepEqual([g.big(), g.scene.detail.note], ['이 주소로 보내기', '']);
});

test('글의 금액을 고쳐 보내면 그 값으로 보낼지 한 번 묻고, 한 번 더 누르면 적으신 글과 새 값이 함께 나간다. 글을 더 고치면 처음부터 다시 견준다', async () => {
  const off = { ok: false, code: 'AMOUNT', message: '40,000원으로 맞춥니다.', fit: { price: 40000, amount: 40000 } };
  const h = rig({ cards: [card(1)], main: { send: i => (i.price ? null : off) } });
  h.type('40,000원에 해 드릴게요.');
  await h.press('send');
  assert.deepEqual([h.scene.detail.note, h.scene.detail.fail, h.big(), h.w().quote[1], h.w().text], ['40,000원으로 맞춥니다.', false, '40,000원으로 보내기', '40,000원', '40,000원에 해 드릴게요.']);
  await h.press('send');
  assert.equal(h.calls.filter(c => c.op === 'send').length, 1, '두 번 누른 손이 금액까지 정하지 않는다');
  await h.pass(COPY_GUARD_MS);
  h.type('41,000원에 해 드릴게요.');
  assert.deepEqual([h.big(), h.w().quote[1], h.scene.detail.note], ['45,000원 견적과 함께 보내기', '45,000원', '']);
  h.type('40,000원에 해 드릴게요.');
  await h.press('send'); await h.pass(COPY_GUARD_MS); await h.press('send');
  assert.deepEqual([h.calls.at(-1), h.scene.toast.text], [{ action: 'reply', op: 'send', mark: hex(1), text: '40,000원에 해 드릴게요.', price: 40000 }, '김서연님께 답장과 견적을 보냅니다.']);

  // 처음 보내는 메일함이면 주소를 먼저 확인한다. 금액을 물었다고 주소를 또 묻지 않는다
  const f = rig({ cards: [card(1, { first: true })], main: { send: i => (i.price ? null : off) } });
  f.type('40,000원에 해 드릴게요.');
  await f.press('send');
  assert.equal(f.big(), '이 주소로 보내기');
  await f.pass(COPY_GUARD_MS); await f.press('send', 'ok');
  assert.equal(f.big(), '40,000원으로 보내기');
  await f.pass(COPY_GUARD_MS); await f.press('send');
  assert.deepEqual(f.calls.at(-1), { action: 'reply', op: 'send', mark: hex(1), text: '40,000원에 해 드릴게요.', first: true, price: 40000 });
});

test('글만으로 값을 정할 수 없으면 값 칸으로 데려가고, 새 값으로 견적을 다시 쓰거나 견적 없이 보낸다. 새로 쓴 견적을 되돌리면 적던 글과 그 앞의 값으로 돌아온다', async () => {
  const off = { ok: false, code: 'AMOUNT', message: '글의 금액이 견적과 맞지 않습니다.', fit: { ask: true } };
  const h = rig({ cards: [card(1)], main: { send: i => (i.quote === false ? null : off) } });
  h.type('50,000원입니다.');
  await h.press('send');
  assert.deepEqual([h.scene.detail.note, h.big(), h.w().focus.on], ['글의 금액이 견적과 맞지 않습니다.', '', 'price'], '값을 적으셔야 누를 수 있다');
  h.type('5만0,000', 'price');
  assert.equal(h.w().price.value, '50000');
  await h.pass(COPY_GUARD_MS);
  await h.press('fill');
  assert.deepEqual([h.calls.at(-1), h.w().text, h.w().live, h.scene.toast], [{ action: 'reply', op: 'fill', mark: hex(1), price: 50000 }, '50000원입니다.', false, { text: REPLY_TEXT.filled, undo: true }]);
  await h.c('undo');
  assert.deepEqual([h.calls.at(-1), h.w().text, h.w().live, h.w().quote], [{ action: 'reply', op: 'draft', mark: hex(90), text: '50,000원입니다.', price: 0 }, '50,000원입니다.', true, ['딸기 케이크 1호 1개, 12월 26일 오후 3시', '45,000원']], '견적도 함께 돌아온다');

  const g = rig({ cards: [card(1)], main: { send: i => (i.quote === false ? null : off) } });
  g.type('50,000원입니다.');
  await g.press('send'); await g.pass(COPY_GUARD_MS);
  await g.press('bare');
  assert.deepEqual([g.calls.at(-1), g.scene.toast.text], [{ action: 'reply', op: 'send', mark: hex(1), text: '50,000원입니다.', quote: false }, '김서연님께 답장을 보냅니다.']);
});

test('값 칸에 「4만5천」이라고 적으셔도 45,000원으로 읽고, 칸을 떠나실 때 숫자로 바꿔 보인다. 셈하지 못하는 말이면 비워 둔다', () => {
  for (const [said, value] of [['4만5천', '45000'], ['3만8천원', '38000'], ['4.5만', '45000'], ['만5천원', '15000'], ['3천5백원', '3500'], ['45,000원', '45000'], ['0045', '45'], ['원', ''], ['사만오천', ''], ['1억', ''],
    // 띄어 적은 두 수나 「원」 뒤에 이어진 수를 한 값으로 잇지 않는다. 어림한 값과 다른 글자가 붙은 수도 읽지 않는다
    ['45000원 2개', ''], ['500원 2개', ''], ['45000 2개', ''], ['4만5천원 2', ''], ['3 4만', ''], ['40000 45000', ''], ['45000,200', ''], ['4만 5천', '45000'], ['4만 5000원', '45000'], ['45,000,', '45000'], ['4만원입니다', '40000'], ['45,000원부터', ''], ['45000원까지', ''], ['5000원 할인', ''], ['45000원에서 깎아', ''], ['45,000원입니다', '45000'], ['4만원대', ''], ['45k', ''], ['50%', '']]) assert.equal(digits(said), value, said);
  // 「원」까지 적으신 뒤에 한 자리를 지우거나 더하셔도 쉼표를 고쳐 찍고 커서는 그 자리에 둔다
  for (const [was, at, how, now, to] of [['45,00원', 5, 'deleteContentBackward', '4,500원', 5], ['45,0000원', 7, 'insertText', '450,000원', 7], ['45,00원', 6, 'deleteContentBackward', '4,500원', 6]]) {
    const won = { value: was, selectionStart: at, setSelectionRange(i) { this.to = i; } };
    tidy(won, how); assert.deepEqual([won.value, won.to], [now, to], was);
  }
  const box = { value: '4만5', selectionStart: 3, setSelectionRange() {} };
  tidy(box); assert.equal(box.value, '4만5', '적으시는 동안에는 그대로 둔다');
  box.value = '4만5천'; settle(box); assert.equal(box.value, '45,000');
  const h = rig({ cards: [card(1, { ...EMPTY })] });
  h.type('4만5천', 'price');
  assert.equal(h.w().price.value, '45000');
});

test('값 칸의 글을 숫자로 읽지 못하면 적으신 그대로 두고, 견적을 쓰려고 누르시면 까닭을 말한다. 그 글을 두고 큰 단추가 「보내기」로 바뀌지 않는다', async () => {
  for (const more of [EMPTY, { ...EMPTY, text: '당근 케이크는 지금 상품에 없습니다.' }]) {
    const h = rig({ cards: [card(1, { ...more })] });
    h.type('3~4만', 'price');
    assert.deepEqual([h.w().price.value, h.big(), h.calls.length], ['3~4만', '견적 쓰기', 0]);
    await h.press('fill');
    assert.deepEqual([h.scene.detail.note, h.w().price.value, h.calls.length], [REPLY_TEXT.odd, '3~4만', 0], '읽지 못한 값은 본체에 보내지 않는다');
    h.type('38000', 'price');
    assert.deepEqual([h.w().price.value, h.scene.detail.note], ['38000', '']);
    await h.pass(COPY_GUARD_MS); await h.press('fill');
    assert.deepEqual([h.calls.at(-1).op, h.calls.at(-1).price], ['fill', 38000]);
  }
});

test('값을 적어 견적을 새로 써도 아직 답하지 않은 말이 남아 있으면 큰 단추는 「답 더 적기」다', async () => {
  for (const open of [['초도 꽂아 주시나요?'], ['주차 되나요?', '배달도 되나요?'], []]) {
    const h = rig({ cards: [card(1, { ...EMPTY, text: '당근 케이크는 지금 상품에 없습니다.', open })] }), big = open.length ? '답 더 적기' : '보내기';
    // 답을 적다가 값을 적으셨으면, 새로 쓴 글에는 적으셨던 답이 없다
    h.type('초는 넣어 드려요.'); h.type('38000', 'price'); await h.press('fill');
    assert.deepEqual([h.calls.at(-1).op, h.w().open, h.big()], ['fill', open, big]);
    await h.c('undo');
    assert.deepEqual([h.w().text, h.w().price.value], ['초는 넣어 드려요.', '38000']);
  }
});

test('적어 두신 값은 그때 보던 상품의 것이다. 손님의 새 글로 상품이 달라졌으면 쓰지 않고, 적던 글이 있으면 새 글부터 보시게 한다', async () => {
  const jam = { ...EMPTY, item: '수제 잼 세트' }, cake = '당근 케이크';
  for (const [typed, next, value, big] of [
    ['', { said: '수제 잼 세트도 하나 주세요.', item: jam.item }, '', ''],
    ['적던 글', { said: '수제 잼 세트도 하나 주세요.', item: jam.item }, '', '새 글 보고 고치기'],
    ['적던 글', { said: '12월 27일로 바꿀게요.', open: ['12월 27일로 바꿀게요.'] }, '38000', '새 글 보고 고치기'],
    ['', { said: '12월 27일로 바꿀게요.' }, '38000', '견적 쓰기'],
  ]) {
    const h = rig({ cards: [card(1, { ...EMPTY, item: cake })] });
    if (typed) h.type(typed);
    h.type('38000', 'price');
    h.put(1, { mark: hex(50), ...next }); h.ctl.heard(); await tick();
    assert.deepEqual([h.w().price.value, h.big()], [value, big], next.said + typed);
  }
  // 새 글을 보고 나면 적어 두신 값으로 견적을 쓸 수 있다
  const h = rig({ cards: [card(1, { ...EMPTY, item: cake })] });
  h.type('적던 글'); h.type('38000', 'price');
  h.put(1, { mark: hex(50), said: '12월 27일로 바꿀게요.' }); h.ctl.heard(); await tick();
  await h.press('write');
  assert.equal(h.big(), '견적 쓰기');
});

test('견적을 새로 쓴 뒤 다른 문의를 보시다가 되돌리면 그 문의로 돌아온다. 그사이 손님의 새 글이 왔으면 적던 글과 함께 알린다', async () => {
  const h = rig({ cards: [card(1, EMPTY), card(2, { at: NOW - 5 * 6e4 })] });
  h.type('적던 글'); h.type('3800', 'price'); await h.press('fill');
  await h.c('ask:ops:inbox-2');
  assert.deepEqual([h.cur(), h.scene.toast.undo], ['ops:inbox-2', true]);
  h.put(1, { said: '두 개로 바꿀게요.' });
  await h.c('undo');
  assert.deepEqual([h.cur(), h.w().text, h.w().late], ['ops:inbox-1', '적던 글', REPLY_TEXT.late]);
});

test('보낸 답장은 나가기 앞까지 어느 보기에서나 되돌릴 수 있다', async () => {
  const h = rig();
  await h.press('send');
  await h.pass(REPLY_HOLD_MS - 100);
  assert.equal(h.scene.toast.undo, true);
  await h.pass(100);
  assert.equal(h.scene.toast, null);
});

test('답이 오기를 기다리는 사이 목록에서 다른 줄을 고르셨으면 그 줄에 머물고, 되돌리면 그 문의로 돌아온다', async () => {
  const jobs = ['balance', 'delivery', 'wait'].map((kind, i) => ({ id: kind + '-1', kind, title: '볼 일 ' + i, detail: '확인해 주세요', draft: '', due: '2026-12-24' }));
  const h = rig({ cards: [card(1), card(2, { at: NOW - 5 * 6e4 }), ...jobs] }), last = Object.values(h.scene.bands).flatMap(b => (b.rows || []).map(r => r.id)).at(-1);
  await h.c('row:queue:replies');
  let open; h.gate = new Promise(r => { open = r; });
  await h.press('send');
  await h.c('row:' + last);
  open(); await tick();
  assert.deepEqual([h.scene.sel, h.did.length, h.scene.toast.undo], [last, 1, true]);
  await h.c('undo');
  assert.deepEqual([h.scene.sel, h.cur()], ['queue:replies', 'ops:inbox-1']);
});

test('처음 글로 되돌리면 앱이 쓴 글이 다시 서고, 그것도 되돌릴 수 있다', async () => {
  const h = rig({ cards: [card(1)] });
  h.type('고친 글');
  await h.press('plain');
  assert.deepEqual([h.calls.at(-1), h.w().text, h.w().live, h.scene.toast.text], [{ action: 'reply', op: 'draft', mark: hex(1), text: '' }, TEXT, false, REPLY_TEXT.plain]);
  await h.c('undo');
  assert.equal(h.w().text, '고친 글');
  await tick();
  assert.deepEqual(h.calls.at(-1), { action: 'reply', op: 'draft', mark: hex(1), text: '고친 글' });
});

test('보냈는지 모르는 답장은 가게 주인의 답으로만 끝난다. 안 갔다고 하면 못 보낸 답장으로 선다', async () => {
  const lost = { state: 'unknown', reason: { name: 'UNSURE', say: '확실하지 않습니다.', go: 'settle' } };
  const h = rig({ cards: [card(1, lost)] });
  h.type('고치지 못한다');
  assert.equal(h.w().lock, true);
  await h.press('mail');
  assert.deepEqual([h.calls.at(-1).op, h.scene.detail.note], ['open', '확실하지 않습니다.'], '까닭을 덮지 않는다');
  await h.pass(COPY_GUARD_MS); await h.press('back');
  assert.deepEqual([h.calls.at(-1).op, h.big(), h.scene.detail.note], ['unsent', '45,000원 견적과 함께 보내기', '나가지 않았습니다. 다시 보내 주세요.']);
  const g = rig({ cards: [card(1, lost), card(2)] });
  await g.press('went');
  assert.deepEqual([g.calls.at(-1).op, g.did[0].how, g.scene.toast.text, g.cur()], ['sent', 'sent', REPLY_TEXT.went, 'ops:inbox-2']);
});

test('보내기로 한 답장이 나가지 않았다는 소식이 오면 까닭을 말하고 카드가 돌아온다. 되돌리기가 서 있으면 그 뒤에 말한다', async () => {
  const h = rig();
  await h.press('send'); await h.pass(COPY_GUARD_MS); await h.press('send');
  assert.equal(h.scene.toast.undo, true);
  h.put(2, { state: 'failed', reason: { name: 'OFFLINE', say: '인터넷이 끊겨 아직 보내지 않았습니다.', go: 'again' } });
  h.ctl.heard({ say: '인터넷이 끊겨 아직 보내지 않았습니다.', id: 'inbox-2' }); await tick();
  assert.deepEqual([h.returned, h.scene.toast.undo, h.cur(), h.big()], [['ops:inbox-2'], true, 'ops:inbox-2', '다시 보내기']);
  await h.pass(REPLY_HOLD_MS);
  assert.deepEqual(h.scene.toast, { text: '인터넷이 끊겨 아직 보내지 않았습니다.', undo: false });
  // 번호가 꼴이 아니면 거두지 않고, 소식만 온 것은 새로 읽기만 한다
  h.ctl.heard({ say: '까닭', id: '../x' }); h.ctl.heard(); await tick();
  assert.equal(h.returned.length, 1);
});

test('답장을 복사하면 고친 글이 복사되고, 보냈다고 하면 장부의 표시로 끝난다', async () => {
  const h = rig({ cards: [card(1, { can: 'copy' })] });
  h.type('고친 글');
  await h.press('copy');
  assert.deepEqual([h.copied, h.scene.detail.note], [['고친 글'], REPLY_TEXT.copied]);
  await h.press('sent');
  assert.equal(h.did.length, 0, '복사하자마자 누른 것은 받지 않는다');
  await h.pass(COPY_GUARD_MS + 40); await h.press('sent');
  assert.deepEqual([h.did[0].how, h.scene.toast.undo], ['sent', true]);
});

test('계정이 바뀌면 앞 계정에서 적던 글과 남은 저장을 버리고, 늦게 온 답을 새 계정에 쓰지 않는다', async () => {
  const h = rig();
  h.type('앞 계정의 글');
  let open; h.gate = new Promise(r => { open = r; });
  const going = h.press('send');
  await tick();
  h.account = 'b1'; h.draw();
  assert.deepEqual([h.ctl.kept().size, h.w().text], [0, TEXT]);
  open(); await going; await tick();
  assert.deepEqual([h.did, h.scene.toast], [[], null]);
  await h.pass(REPLY_SAVE_MS);
  assert.equal(h.calls.filter(c => c.op === 'draft').length, 0);
});

test('무엇을 했는지는 누른 단추가 말한다: 보내기는 이제 보냄, 갔어요는 보냄, 값 적기는 아무것도 아니다', () => {
  const of = op => howOf({ kind: 'do', run: { ops: { id: 'inbox-1', reply: { op } } } });
  assert.deepEqual([of('send'), of('sent'), of('fill')], ['send', 'sent', '']);
});

/* ── 그리기 ── */
function drawn(over) {
  const h = rig(over), { window, document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section');
  host.className = 'room room-oneclick room-today';
  document.body.append(host);
  Object.assign(h, { window, document, host, sent: [] });
  h.view = createTodayListView(host, m => { h.sent.push(m); h.list.handle(m); }, document, { reduced: () => true, writer: createReplyView });
  h.draw();
  h.$ = s => host.querySelector(s);
  h.area = () => h.$('textarea');
  h.write = (text, more = {}) => { h.area().value = text; h.area().dispatchEvent(Object.assign(new MiniEvent('input', { bubbles: true }), { isComposing: false, ...more })); };
  h.buttons = () => [...host.querySelectorAll('.d-btns button')].map(b => b.textContent);
  return h;
}
test('받은 글, 견적, 글 칸이 서고 단추는 장면의 것뿐이다', () => {
  const h = drawn({ cards: [card(1, { why: ['「토요일」을 12월 26일로 읽었습니다.'], open: ['초도 주시나요?'], said: '한 개 얼마예요?\n\n초도 주시나요?' })] });
  assert.deepEqual([...h.host.querySelectorAll('.r-said p')].map(p => [p.className, p.textContent]), [['r-sub', '딸기 케이크 문의'], ['', '한 개 얼마예요?'], ['gap', '초도 주시나요?']]);
  assert.deepEqual([h.$('.r-open').textContent, h.$('.r-why').textContent, h.$('.r-quote').textContent, h.$('.r-to').textContent, h.area().value], ['초도 주시나요?', '「토요일」을 12월 26일로 읽었습니다.', '딸기 케이크 1호 1개, 12월 26일 오후 3시45,000원', '받는 주소 guest1@example.com', TEXT]);
  assert.deepEqual([h.host.querySelectorAll('button').length, h.window.__errors.length], [h.scene.controls.length, 0]);
  assert.equal(h.$('.d-draft'), null, '초안을 두 번 그리지 않는다');
  assert.deepEqual([h.area().nextElementSibling?.className, h.$('.r-tip').textContent], ['r-tip', REPLY_TEXT.link], '글 칸 바로 아래에서 알린다');
  h.view.dispose();
});

test('적는 동안 글 칸은 그대로 있고 둘레의 단추와 알림만 바뀐다. 조합하는 동안의 글도 받는다', async () => {
  const h = drawn({ cards: [card(1, { open: ['초도 주시나요?'] })] }), area = h.area();
  area.focus();
  assert.equal(h.buttons()[0], '답 더 적기');
  h.write(TEXT + '\n초ㄷ', { isComposing: true });
  assert.deepEqual([h.area() === area, h.document.activeElement === area, area.value.endsWith('초ㄷ'), h.buttons()[0]], [true, true, true, '45,000원 견적과 함께 보내기'], '첫 낱자부터 단추가 보내기로 선다');
  h.put(1, { mark: hex(11), said: '주차도 되나요?' });
  h.ctl.heard(); await tick();
  assert.deepEqual([h.area() === area, h.document.activeElement === area, h.$('.r-late').textContent, area.value.endsWith('초ㄷ')], [true, true, REPLY_TEXT.late, true]);
  area.blur(); await tick();
  assert.deepEqual([h.calls.at(-1).op, h.calls.at(-1).late], ['draft', true], '칸을 떠나면 바로 남긴다');
  h.view.dispose();
});

test('앱이 글을 바꾸면 보이는 글도 바뀐다. 보이는 글과 다른 글이 나가지 않는다', async () => {
  const h = drawn({ cards: [card(1)] });
  h.area().focus();
  h.put(1, { mark: hex(12), text: '새로 쓴 글' });
  h.ctl.heard(); await tick();
  assert.equal(h.area().value, '새로 쓴 글', '고치지 않은 칸에 새 글이 들어온다');
  h.write('고친 글');
  await h.press('plain');
  assert.deepEqual([h.area().value, h.w().live], [TEXT, false]);
  h.view.dispose();
});

test('더 적기를 누르면 글 칸으로, 값 적기를 누르면 값 칸으로 간다. 값에는 쉼표가 찍힌다', async () => {
  const h = drawn({ cards: [card(1, { ...EMPTY })] }), field = () => h.document.activeElement.dataset?.field;
  assert.equal(h.area(), null, '값부터 여쭐 때는 빈 글 칸을 세우지 않는다');
  await h.press('write');
  assert.deepEqual([field(), h.buttons()[0]], ['reply:text:ops:inbox-1', '답장 쓰기']);
  await h.pass(COPY_GUARD_MS); await h.press('price');
  assert.equal(field(), 'reply:price:ops:inbox-1');
  const input = h.$('.r-price input');
  input.value = '32000'; input.dispatchEvent(Object.assign(new MiniEvent('input', { bubbles: true }), { isComposing: false, inputType: 'insertText' }));
  assert.deepEqual([input.value, h.w().price.value, h.$('.r-price input') === input], ['32,000', '32000', true]);
  // Enter는 견적만 쓴다. 답장이 나가지는 않고, 꾹 누르고 있어도 한 번이다
  const enter = (el, more = {}) => el.dispatchEvent(Object.assign(new MiniEvent('keydown', { bubbles: true, cancelable: true }), { key: 'Enter', ...more }));
  await h.pass(COPY_GUARD_MS);
  enter(input, { repeat: true }); enter(input); await h.pass(0);
  assert.deepEqual([h.calls.filter(c => c.op !== 'draft').map(c => [c.op, c.price]), h.w().text, h.buttons()[0]], [[['fill', 32000]], '32000원입니다.', '보내기']);
  // 값을 잘못 적으셨으면 적던 글이 없었어도 되돌린다. 견적이 빠지고, 적으셨던 값이 칸에 남는다
  await h.c('undo');
  assert.deepEqual([h.calls.at(-1), h.area(), h.w().quote, h.$('.r-price input').value, h.buttons()[0]], [{ action: 'reply', op: 'draft', mark: hex(90), text: '', price: 0 }, null, null, '32,000', '견적 쓰기']);
  h.view.dispose();

  const n = drawn({ cards: [card(1, { need: 'price', item: '당근 케이크', quote: null, text: '지금 상품에 없습니다.' })] }), box = n.$('.r-price input');
  await n.pass(COPY_GUARD_MS); enter(box); await n.pass(0);
  assert.deepEqual([n.calls, n.buttons()[0]], [[], '보내기'], '빈 값 칸의 Enter로 답장이 나가지 않는다');
  n.view.dispose();
});

test('다른 문의를 고르면 칸을 새로 짓고, 앞 문의에 적던 글은 그 문의에 남아 있다', async () => {
  const h = drawn(), first = h.area();
  first.focus(); h.write('이민준님께 적던 글');
  await h.c('ask:ops:inbox-1');
  assert.deepEqual([h.area() === first, h.area().value, h.area().dataset.field], [false, TEXT, 'reply:text:ops:inbox-1']);
  await h.c('ask:ops:inbox-2');
  assert.equal(h.area().value, '이민준님께 적던 글');
  h.view.dispose();
});

test('Ctrl과 Enter를 꾹 누르고 있어도 한 통만 보낸다', async () => {
  const h = drawn(), key = repeat => { h.document.body.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, repeat, bubbles: true, cancelable: true })); };
  key(false); await tick(); await h.pass(COPY_GUARD_MS + 100);
  key(true); key(true); await tick();
  assert.equal(h.calls.filter(c => c.op === 'send').length, 1);
  key(false); await tick();
  assert.equal(h.calls.filter(c => c.op === 'send').length, 2);
  h.view.dispose();
});

test('답장과 상관없는 단추는 붙은 줄 뒤에 따로 선다. 주소를 확인하는 동안에도 빈 줄이 남지 않는다', async () => {
  const h = drawn({ cards: [card(1, { first: true })] }), names = q => [...h.host.querySelectorAll(`${q} button`)].map(b => b.textContent);
  assert.deepEqual([names('.d-end'), names('.d-aside')], [['보내기', '견적 비서에서 보기', '메일함 열기'], ['답하지 않고 끝내기', '오늘은 넘기기']]);
  await h.press('send');
  assert.deepEqual([names('.d-end'), names('.d-aside'), h.$('.d-end').children.length], [['이 주소로 보내기', '닫기'], ['오늘은 넘기기'], 1]);
  h.view.dispose();
});

test('단추와 누른 결과의 말은 한 덩이로 서고, 답장이 아닌 문의에는 그 덩이가 없다', async () => {
  const h = drawn({ main: { open: () => ({ ok: false, code: 'STORAGE', message: '메일함을 열지 못했습니다.' }) } }), bar = () => h.$('.d-end');
  assert.equal(bar().querySelector('.d-btns button').textContent, '보내기');
  await h.press('mail');
  assert.equal(bar().querySelector('.d-note').textContent, '메일함을 열지 못했습니다.');
  h.view.dispose();
  const g = drawn({ cards: [] });
  g.view.render(buildTodayModel({ ops: { data: { cards: [{ id: 'lead-1', kind: 'lead', title: '전화 문의', line: '', draft: { label: '답장', text: '안녕하세요.' } }], asOf: '2026-12-24' }, state: 'ready' }, setup: { state: 'ready' }, now: NOW }).scene);
  assert.equal(g.$('.d-end'), null);
  g.view.dispose();
});

test('손을 넘겨받지 않은 뷰는 답장 칸 없이도 선다', () => {
  const h = rig(), { document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section');
  document.body.append(host);
  const view = createTodayListView(host, () => {}, document, { reduced: () => true });
  view.render(h.scene);
  assert.equal(host.querySelector('textarea'), null);
  view.dispose();
});

/* ── 한 장씩 보기 ── */
function deck(extra = {}, { store = new Map(), reduced = false, rows = [{ id: 'queue:replies', title: '문의 3건에 답하기', friend: { bot: 'guest' } }] } = {}) {
  const h = { now: NOW, rows, extra, store, timers: new Map(), seq: 0 };
  const today = sel => ({ phase: 'ready', sel, narrow: false, open: false, date: '', bands: { now: { rows: h.rows }, setup: { rows: [] }, week: { rows: [], n: 0, ids: [] } }, head: {}, foot: {}, controls: [],
    detail: sel ? { kind: 'reply', id: sel, asks: [{ key: 'ops:inbox-1', who: '김서연님 문의' }, { key: 'ops:inbox-2', who: '이민준님 문의' }], cur: 'ops:inbox-1', note: '', fail: h.fail === true } : null });
  h.ctl = createTodayDeckCtl({ now: () => h.now, account: () => 'a1', reduced: () => reduced, store: { get: k => store.get(k) ?? null, set: (k, v) => { store.set(k, v); return true; } }, render: () => h.draw(),
    setTimer: (fn, ms) => { const id = ++h.seq; h.timers.set(id, { fn, at: h.now + ms }); return id; }, clearTimer: id => h.timers.delete(id) });
  h.draw = () => (h.deck = h.ctl.scene(today(h.rows[0]?.id || null), h.extra, id => today(id)).deck);
  h.pass = ms => { const end = h.now + ms; for (;;) { const t = [...h.timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!t) break; h.now = Math.max(h.now, t[1].at); h.timers.delete(t[0]); t[1].fn(); } h.now = end; };
  h.say = () => h.deck.room.rows.find(r => r.bot === 'guest').say;
  h.draw();
  return h;
}
const MAIL = { n: 3, made: 3, quotes: 2, stuck: 0, night: true };

test('아침 첫인사: 메일을 읽는 동안 잠깐 기다렸다가 몽글이 밤새 온 문의와 써 둔 답장을 말한다', () => {
  const h = deck({ reading: true, mail: null }, { rows: [] });
  assert.equal(h.deck.phase, 'loading');
  h.rows = [{ id: 'queue:replies', title: '문의 3건에 답하기', friend: { bot: 'guest' } }]; h.extra = { reading: false, mail: MAIL };
  h.draw(); h.pass(HELLO_FIRST_MS);
  assert.deepEqual([h.deck.phase, h.deck.head.l1, h.say()], ['hello', '좋은 아침입니다.', '밤새 문의 3건! 답장이랑 견적 써 뒀어!']);
  h.ctl.handle({ act: 'deck', do: 'skip' }); h.ctl.handle({ act: 'deck', do: 'start' });
  assert.deepEqual([h.deck.phase, h.say()], ['card', '밤새 문의 3건! 답장이랑 견적 써 뒀어!']);
  // 메일함이 오래 걸리면 모인 것부터 인사한다. 할 일이 없으면 기다리다 낮으로 간다
  const slow = deck({ reading: true, mail: null }, { rows: [] });
  slow.pass(BOOT_MS + 40);
  assert.equal(slow.deck.phase, 'day');
});

/* 밤새 PC를 꺼 두셨으면 메일은 인사가 시작된 뒤에 도착하기 쉽다. 오늘 건넬 주문처럼 몽글에게 다른 카드가 먼저 있어도 밤새 온 문의를 말한다 */
const NIGHT = '밤새 문의 3건! 답장이랑 견적 써 뒀어!', HANDOVER = { id: 'ops:day-hand-1', title: '딸기 케이크 1호 오늘 건네기', friend: { bot: 'guest' } }, TAKE = { id: 'ops:day-money-2', title: '받은 돈 적기', friend: { bot: 'money' } }, LETTERS = { id: 'queue:replies', title: '문의 3건에 답하기', friend: { bot: 'guest' } };
const arrive = (h, rows) => { h.rows = rows; h.extra = { ...h.extra, reading: false, mail: MAIL }; h.draw(); };

test('인사하는 사이에 밤새 온 문의가 늦게 서면, 먼저 말한 몽글이 적힌 말을 바로 바꾸고 모두 말한 뒤에 한 번 더 말한다', () => {
  const h = deck({ reading: true, mail: null }, { rows: [HANDOVER, TAKE] });
  assert.equal(h.deck.phase, 'loading');
  h.pass(BOOT_MS + 40); h.pass(HELLO_FIRST_MS);
  assert.deepEqual([h.deck.phase, h.deck.room.speak, h.say()], ['hello', 'guest', '건넬 주문 챙겨 뒀어!']);
  h.pass(HELLO_BEAT_MS);
  assert.deepEqual([h.deck.room.speak, h.deck.hello.ready], ['money', true]);
  arrive(h, [LETTERS, HANDOVER, TAKE]);
  assert.deepEqual([h.deck.room.speak, h.deck.hello.lines.map(x => x.bot), h.deck.hello.lines[0].say], ['money', ['guest', 'money'], NIGHT], '말하던 친구는 끊지 않고, 적힌 말만 바뀐다');
  h.pass(HELLO_BEAT_MS);
  assert.deepEqual([h.deck.room.speak, h.say(), h.deck.hello.ready, h.deck.room.listed], ['guest', NIGHT, true, 3]);
  h.pass(HELLO_BEAT_MS * 5);
  assert.deepEqual([h.deck.room.speak, h.timers.size], ['guest', 0], '되풀이하지 않는다');
  h.ctl.handle({ act: 'deck', do: 'start' });
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.say()], ['card', 'queue:replies', NIGHT]);
});

test('늦게 선 문의를 말한 뒤에 다른 친구의 일이 또 서면 그 친구만 한마디 하고, 몽글은 같은 말을 되풀이하지 않는다', () => {
  const h = deck({ reading: true, mail: null }, { rows: [HANDOVER, TAKE] }), told = [];
  h.pass(BOOT_MS + 40); h.pass(HELLO_FIRST_MS + HELLO_BEAT_MS);
  arrive(h, [LETTERS, HANDOVER, TAKE]); h.pass(HELLO_BEAT_MS);
  assert.equal(h.deck.room.speak, 'guest');
  h.rows = [LETTERS, HANDOVER, TAKE, { id: 'setup:canon', title: '사업 정보 채우기', friend: { bot: 'grant' } }]; h.draw();
  assert.deepEqual([h.deck.room.speak, h.deck.hello.ready], ['guest', false]);
  for (let i = 0; i < 5; i++) { h.pass(HELLO_BEAT_MS); told.push(h.deck.room.speak); }
  assert.deepEqual([told, h.deck.hello.ready, h.timers.size, h.say()], [Array(5).fill('grant'), true, 0, NIGHT]);
});

test('늦게 선 문의: 아직 말하지 않은 몽글은 제 차례에 그 말을 하고, 맨 앞이 아닌 새 카드에는 말을 바꾸지 않는다', () => {
  const soon = deck({ reading: true, mail: null }, { rows: [HANDOVER, TAKE] });
  soon.pass(BOOT_MS + 40);
  arrive(soon, [LETTERS, HANDOVER, TAKE]);
  soon.pass(HELLO_FIRST_MS);
  assert.deepEqual([soon.deck.room.speak, soon.say()], ['guest', NIGHT]);
  soon.pass(HELLO_BEAT_MS * 5);
  assert.deepEqual([soon.deck.room.speak, soon.timers.size], ['money', 0], '한 번만 말한다');
  const more = deck({ mail: MAIL }, { rows: [LETTERS, TAKE] });
  more.pass(HELLO_FIRST_MS + HELLO_BEAT_MS);
  more.rows = [LETTERS, HANDOVER, TAKE]; more.draw(); more.pass(HELLO_BEAT_MS * 5);
  assert.deepEqual([more.deck.room.speak, more.say(), more.deck.room.listed], ['money', NIGHT, 3]);
});

test('늦게 선 문의: 인사를 건너뛰거나, 친구를 부르거나, 움직임을 줄이셨어도 마지막에 그 말이 남는다', () => {
  const late = opts => { const h = deck({ reading: true, mail: null }, { rows: [HANDOVER, TAKE], ...opts }); h.pass(BOOT_MS + 40); return h; };
  const skip = late(); skip.pass(HELLO_FIRST_MS); arrive(skip, [LETTERS, HANDOVER, TAKE]);
  assert.equal(skip.ctl.handle({ act: 'deck', do: 'skip' }), true);
  assert.deepEqual([skip.deck.room.speak, skip.say(), skip.deck.hello.ready, skip.timers.size], ['guest', NIGHT, true, 0]);
  const call = late(); call.pass(HELLO_FIRST_MS + HELLO_BEAT_MS); arrive(call, [LETTERS, HANDOVER, TAKE]);
  assert.equal(call.ctl.handle({ act: 'deck', do: 'friend', id: 'mkt' }), true);
  assert.equal(call.deck.room.speak, 'mkt');
  call.pass(60e3);
  assert.deepEqual([call.deck.room.speak, call.say(), call.timers.size], ['guest', NIGHT, 0]);
  const hush = late(); hush.pass(HELLO_FIRST_MS + HELLO_BEAT_MS); arrive(hush, [LETTERS, HANDOVER, TAKE]);
  hush.ctl.handle({ act: 'deck', do: 'friend', id: 'mkt' }); hush.ctl.handle({ act: 'deck', do: 'skip' });
  assert.deepEqual([hush.deck.room.speak, hush.say(), hush.timers.size], ['guest', NIGHT, 0], '부르자마자 건너뛰어도 부른 친구의 말이 남지 않는다');
  const calm = late({ reduced: true }); arrive(calm, [LETTERS, HANDOVER, TAKE]);
  assert.deepEqual([calm.deck.room.speak, calm.say(), calm.timers.size], ['guest', NIGHT, 0]);
});

const HANDS = '건넬 주문 챙겨 뒀어!', OWED = '받을 돈이 있어요. 같이 확인해요.';
const beats = (h, n) => Array.from({ length: n }, () => { h.pass(HELLO_BEAT_MS); return h.deck.room.speak; });

test('몽글이 말하는 사이에 문의가 서면 말풍선은 하던 말 그대로 두고, 차례가 다시 왔을 때 한 번만 새로 말한다', () => {
  const h = deck({ reading: true, mail: null }, { rows: [HANDOVER, TAKE] });
  h.pass(BOOT_MS + 40); h.pass(HELLO_FIRST_MS + 200);
  arrive(h, [LETTERS, HANDOVER, TAKE]);
  assert.deepEqual([h.deck.room.speak, h.say(), h.deck.hello.lines[0].say], ['guest', HANDS, NIGHT], '적힌 말은 바로 바뀐다');
  assert.deepEqual([beats(h, 1), h.say()], [['money'], HANDS]);
  assert.deepEqual([beats(h, 3), h.say(), h.timers.size], [['guest', 'guest', 'guest'], NIGHT, 0]);
  // 같은 묶음의 수만 늘면 차례를 새로 세우지 않고 그 자리에서 고쳐 말한다
  const more = deck({ mail: { ...MAIL, n: 2, made: 2, quotes: 1 } });
  more.pass(HELLO_FIRST_MS);
  assert.match(more.say(), /문의 2건/);
  arrive(more, [LETTERS]);
  assert.deepEqual([more.say(), more.timers.size], [NIGHT, 0]);
});

test('인사하는 사이에 섰던 문의가 사라지면 남은 카드를 말하고, 내밀 카드가 없는 친구는 말을 거둔다', () => {
  const h = deck({ reading: true, mail: null }, { rows: [HANDOVER, TAKE] }), lines = () => h.deck.hello.lines.map(x => x.say);
  const left = rows => { h.rows = rows; h.extra = { ...h.extra, mail: null }; h.draw(); };
  h.pass(BOOT_MS + 40); h.pass(HELLO_FIRST_MS + HELLO_BEAT_MS);
  arrive(h, [LETTERS, HANDOVER, TAKE]); left([HANDOVER, TAKE]);
  assert.deepEqual([beats(h, 2), lines(), h.timers.size], [['money', 'money'], [HANDS, OWED], 0], '말하기 전에 사라진 문의는 말하지 않는다');
  arrive(h, [LETTERS, HANDOVER, TAKE]);
  assert.deepEqual([beats(h, 1), h.say()], [['guest'], NIGHT], '같은 묶음이 다시 서면 새로 말한다');
  left([HANDOVER, TAKE]);
  assert.deepEqual([lines(), beats(h, 1), h.say(), h.timers.size], [[HANDS, OWED], ['guest'], HANDS, 0]);
  left([TAKE]);
  assert.deepEqual([h.deck.room.speak, lines(), h.say(), h.deck.room.listed], ['money', [OWED], '', 1]);
});

test('말하던 친구의 일이 사라지면 말풍선을 비워 두지 않고 다음 친구가 바로 말한다. 남은 차례가 사라지면 시계도 거둔다', () => {
  const to = (rows, n, next, mail = null) => { const h = deck({ reading: true, mail: null }, { rows }); h.pass(BOOT_MS + 40); h.pass(HELLO_FIRST_MS + HELLO_BEAT_MS * (n - 1)); h.rows = next; h.extra = { reading: false, mail }; h.draw(); return h; };
  const now = h => [h.deck.room.speak, h.deck.room.rows.find(r => r.bot === h.deck.room.speak).say, h.timers.size];
  assert.deepEqual(now(to([HANDOVER, TAKE], 1, [TAKE])), ['money', OWED, 0], '첫 친구의 일이 사라졌다');
  assert.deepEqual(now(to([TAKE], 1, [LETTERS], MAIL)), ['guest', NIGHT, 0], '하나뿐이던 일이 문의로 바뀌었다');
  assert.deepEqual(now(to([HANDOVER, TAKE], 2, [LETTERS], MAIL)), ['guest', NIGHT, 0], '둘 다 사라지고 문의만 남았다');
  // 말하던 친구의 카드가 다른 카드로 바뀌었으면 그 자리에서 고쳐 말하고, 다음 친구 뒤에 되풀이하지 않는다
  const swap = to([HANDOVER, TAKE], 1, [LETTERS, TAKE], MAIL);
  assert.deepEqual(now(swap).slice(0, 2), ['guest', NIGHT]);
  assert.deepEqual([beats(swap, 3), swap.timers.size], [['money', 'money', 'money'], 0]);
  const calm = to([HANDOVER, TAKE], 2, [LETTERS, HANDOVER, TAKE], MAIL);
  assert.equal(calm.timers.size, 1);
  calm.rows = [HANDOVER, TAKE]; calm.extra = { reading: false, mail: null }; calm.draw();
  assert.deepEqual(now(calm), ['money', OWED, 0]);
});

test('밤새 온 문의를 다 끝낸 뒤 다른 문의가 새로 서면, 떠났다 돌아오셨어도 몽글이 새로 말한다', () => {
  const h = deck({ mail: { ...MAIL, n: 1, made: 1, quotes: 0 } }, { rows: [LETTERS, TAKE] });
  h.pass(HELLO_FIRST_MS + HELLO_BEAT_MS);
  h.ctl.leave(); h.rows = [TAKE]; h.extra = { reading: true, mail: null }; h.draw();
  assert.deepEqual([h.deck.room.speak, h.deck.hello.lines.map(x => x.bot)], ['money', ['money']]);
  arrive(h, [LETTERS, TAKE]);
  assert.deepEqual([h.deck.room.speak, beats(h, 3), h.say(), h.timers.size], ['money', ['guest', 'guest', 'guest'], NIGHT, 0]);
});

test('문의와 다른 친구의 일이 함께 서면 그 친구의 첫마디 뒤에 몽글이 다시 말하고, 이번 주 일은 맨 뒤다. 할 말이 같으면 다시 말하지 않는다', () => {
  const h = deck({ reading: true, mail: null, put: { grant: { ids: [{ id: 'collect:n1' }] } } }, { rows: [HANDOVER, TAKE] });
  h.pass(BOOT_MS + 40); h.pass(HELLO_FIRST_MS + HELLO_BEAT_MS);
  arrive(h, [LETTERS, HANDOVER, TAKE, { id: 'ops:day-job-3', title: '크림과 과일 발주 끝내기', friend: { bot: 'guard' } }]);
  assert.deepEqual([beats(h, 4), h.timers.size], [['guard', 'guest', 'grant', 'grant'], 0]);
  const heard = { id: 'ops:day-reply-4', title: '치즈 케이크 견적에 온 답 보기', friend: { bot: 'guest' } }, change = { id: 'ops:day-change-5', title: '딸기 케이크 조건 바꿔 답하기', friend: { bot: 'guest' } };
  const same = deck({ mail: null }, { rows: [heard, TAKE] });
  same.pass(HELLO_FIRST_MS + HELLO_BEAT_MS);
  same.rows = [change, heard, TAKE]; same.draw();
  assert.deepEqual([beats(same, 2), same.say(), same.deck.room.listed, same.timers.size], [['money', 'money'], '손님한테 답이 왔어!', 3, 0]);
});

test('못 보낸 답장은 첫인사에서 말한다. 카드를 보는 동안에는 그 문의가 서 있을 때만 말한다', () => {
  const h = deck({ mail: { ...MAIL, stuck: 1 } });
  h.pass(HELLO_FIRST_MS);
  assert.equal(h.say(), '못 보낸 답장이 있어! 같이 보자!');
  h.ctl.handle({ act: 'deck', do: 'skip' }); h.ctl.handle({ act: 'deck', do: 'start' });
  assert.equal(h.say(), '밤새 문의 3건! 답장이랑 견적 써 뒀어!', '다른 문의가 서 있다');
  h.fail = true; h.draw();
  assert.equal(h.say(), '못 보낸 답장이 있어! 같이 보자!');
});

test('보내기를 누르면 보낸다고 말하고, 첫 답장의 물건은 정말 나간 뒤에 놓인다', () => {
  const store = new Map(), h = deck({ mail: MAIL, firsts: {} }, { store });
  h.ctl.handle({ act: 'deck', do: 'skip' }); h.ctl.handle({ act: 'deck', do: 'start' });
  h.ctl.finished({ item: 'queue:replies', owner: 'ops:inbox-1', how: 'send' }); h.draw();
  assert.deepEqual([h.deck.phase, h.deck.cheer.title, /보낸다|나간다|출발/.test(h.say())], ['cheer', '김서연님 문의에 답하기', true]);
  assert.doesNotMatch(h.say(), /보냈/);
  assert.equal(h.ctl.keepsNow({}).some(k => k.id === 'reply'), false);
  h.extra = { ...h.extra, firsts: { reply: '2026-12-24' } }; h.draw();
  assert.equal(h.ctl.keepsNow({}).find(k => k.id === 'reply')?.id, 'reply');
  h.pass(20000);
  h.extra = { ...h.extra, firsts: {} }; h.draw();
  assert.ok(h.ctl.keepsNow({}).some(k => k.id === 'reply'), '한 번 놓인 날짜는 이 PC가 기억한다');
});

test('나가지 않고 돌아온 답장은 오늘 끝낸 일에서 거두고, 저녁이면 인사 없이 그 카드를 바로 내민다', () => {
  const h = deck({ mail: MAIL });
  h.ctl.handle({ act: 'deck', do: 'skip' }); h.ctl.handle({ act: 'deck', do: 'start' });
  h.ctl.finished({ item: 'queue:replies', owner: 'ops:inbox-1', how: 'send' }); h.ctl.finished({ item: 'queue:replies', owner: 'ops:inbox-2', how: 'send' });
  const rows = h.rows; h.rows = []; h.draw(); h.pass(20000);
  assert.deepEqual([h.deck.phase, h.deck.end.rows.map(r => r.text)], ['night', ['김서연님 문의에 답하기', '이민준님 문의에 답하기']]);
  h.ctl.returned('ops:inbox-1'); h.rows = rows; h.extra = { mail: { n: 1, made: 1, quotes: 1, stuck: 1, night: false } }; h.draw();
  assert.deepEqual([h.deck.phase, h.deck.card.id, h.ctl.peek().day.done.map(x => x.k)], ['card', 'queue:replies', ['ops:inbox-2']]);
  h.ctl.returned(''); h.ctl.returned('ops:nobody');
  assert.equal(h.ctl.peek().day.done.length, 1);
});

test('고쳐 적으신 글이 견적과 함께 나갈 때는 단추에 그 견적의 합계가 적힌다. 앱이 쓴 글이나 견적 없는 답장은 그대로다', () => {
  const big = (more, mine = null) => labels(replyAsk(card(1, more), mine))[0], typed = { text: '조금 더 챙겨 드릴게요', said: '딸기 케이크 1호 한 개 얼마예요?' }, both = '45,000원 견적과 함께 보내기';
  assert.deepEqual([big({}), big({}, typed), big({ edited: true }), big({ quote: null }, typed), big({ state: 'failed', edited: true })], ['보내기', both, both, '보내기', both]);
  // 적으시는 사이 손님이 새 글을 보냈어도, 그대로 보내시면 무엇이 함께 나가는지 적힌다
  assert.deepEqual(labels(replyAsk(card(1, { said: '새 글' }), typed)).slice(0, 2), ['새 글 보고 고치기', both]);
});

test('복사해 보내는 메일함에서도 새 글과 답하지 않은 말을 먼저 보시게 한다', () => {
  const said = '새 글입니다.', none = { ...EMPTY, text: '말씀하신 케이크는 지금 상품에 없습니다.', item: '당근 케이크' };
  for (const can of ['send', 'copy']) assert.deepEqual([
    [{ open: ['주차 되나요?'] }], [{ said }, { text: '적던 글', said: '앞 글' }], [{ said, edited: true, late: true }], [{ ...none, said }, { text: '적던 글', said: '앞 글', price: '38000', item: none.item }], [{ open: ['주차 되나요?'], said }, { looked: said }], [{}],
  ].map(([more, mine = null]) => replyAsk(card(1, { ...more, can }), mine).go), ['write', 'write', 'write', 'write', can, can]);
  assert.deepEqual(labels(replyAsk(card(1, { can: 'copy', open: ['주차 되나요?'] }))), ['답 더 적기', '답장 복사', '보냈어요', '답하지 않고 끝내기']);
});

test('붙잡혀 있는 답장의 되돌리기는 다음 문의에서 무엇을 누르셔도 잃지 않는다. 잇달아 눌러 두 통을 한꺼번에 되돌리지는 않는다', async () => {
  for (const next of ['send', 'seen', 'fill']) {
    const h = rig({ cards: [card(1, next === 'fill' ? { ...EMPTY } : {}), card(2, { at: NOW - 2 * HOUR })] }), back = () => h.calls.filter(c => c.op === 'unsend').map(c => c.token);
    await h.press('send'); await h.pass(3000);
    if (next === 'fill') h.type('38000', 'price');
    await h.press(next);
    assert.equal(h.scene.toast.undo, true, next);
    await h.pass(700); await h.c('undo');
    assert.ok(!back().includes('Tinbox-2') && h.scene.toast.undo, `${next}: 앞 답장의 되돌리기가 다시 선다`);
    await h.c('undo');
    assert.ok(!back().includes('Tinbox-2'), `${next}: 잇달아 누른 것은 받지 않는다`);
    await h.pass(COPY_GUARD_MS); await h.c('undo');
    assert.ok(back().includes('Tinbox-2'), next);
  }
  // 뒤의 알림이 끝났는데 앞 답장이 이미 나갔으면 되돌리기를 다시 세우지 않는다
  const h = rig();
  await h.press('send'); await h.pass(3000); await h.press('send'); await h.pass(REPLY_HOLD_MS);
  assert.equal(h.scene.toast, null);
});
