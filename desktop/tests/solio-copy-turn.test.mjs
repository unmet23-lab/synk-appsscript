// 복사해 두신 손님 글을 언제 보고 언제 카드로 여는지(renderer/solio-copy-turn.mjs)와, 켜 두셨는지와 본 글의 지문(renderer/solio-copy-ask.mjs).
// 클립보드와 손님은 모두 지어낸 것이다. 이 PC의 클립보드는 읽지도 쓰지도 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COPY_KEY, copyPrint, createCopyMemo, noteOwnCopies } from '../renderer/solio-copy-ask.mjs';
import { COPY_SAY, LATE_MS, copySaid, createCopyTurn } from '../renderer/solio-copy-turn.mjs';
import { createTodayAskCtl } from '../renderer/solio-today-ask.mjs';

const NOW = new Date(2026, 11, 24, 9).getTime(), FRONT = { focused: true }, BACK = { focused: false };
const memStore = () => { const m = new Map(); return { m, get: k => m.get(k) ?? null, set(k, v) { m.set(k, v); return true; } }; };
const beat = () => new Promise(done => setImmediate(done));

/* 지어낸 본체와 화면 하나. clip은 지금 복사해 두신 글이고, 본체는 켜 두신 회원에게만, 본 글이 아니면 그대로 돌려준다. asks는 봐 달라는 부탁이고 picks는 켜고 끈 부탁이다 */
function rig({ on = true, store = memStore() } = {}) {
  const h = { at: NOW, account: 'a1', store, clip: '', can: true, busy: false, asks: [], picks: [], agreed: new Set(on ? ['a1', 'b2'] : []), opened: [], held: 0, others: 0, gate: null };
  h.memo = createCopyMemo({ store, account: () => h.account });
  if (on) h.memo.set(true);
  h.turn = createCopyTurn({
    memo: h.memo, now: () => h.at, account: () => h.account, can: () => h.can, busy: () => h.busy, open: got => { h.opened.push(got.text); }, held: () => { h.held++; }, other: () => { h.others++; },
    send: async input => {
      const { account } = h;
      if (input.on !== undefined) {
        h.picks.push(input.on);
        if (h.gate) await h.gate;
        if (h.pick) return h.pick();
        h.agreed[input.on ? 'add' : 'delete'](account);
        return { ok: true, on: input.on };
      }
      h.asks.push(input);
      const text = h.clip, print = copyPrint(text);
      if (h.gate) await h.gate;
      if (!h.agreed.has(account)) return { ok: true, copied: null, off: true };
      return h.reply ? h.reply() : { ok: true, copied: text && !input.seen.includes(print) ? { text, print, note: {} } : null };
    },
  });
  /* 글을 복사하고 솔리오를 앞으로 꺼낸다 */
  h.bring = async text => { if (text !== undefined) h.clip = text; h.turn.window(BACK); h.turn.window(FRONT); await beat(); };
  /* 화면을 그릴 때마다 묻는 일(orb-face.mjs) */
  h.draw = async () => { const due = h.turn.due; if (due) h.turn.catchUp(); await beat(); return due; };
  return h;
}

test('처음에는 꺼져 있고, 꺼져 있으면 앞으로 나와도 묻지 않는다. 켜면 그 자리에서 한 번 보고, 끄면 쥐고 있던 글도 버린다', async () => {
  const h = rig({ on: false });
  await h.bring('토요일에 케이크 될까요?');
  assert.deepEqual([h.turn.on, h.turn.chose, h.turn.due, h.asks.length], [false, false, false, 0]);
  assert.equal(await h.turn.set(true), true); await beat();
  assert.deepEqual([h.turn.on, h.turn.chose, h.opened, h.picks], [true, true, ['토요일에 케이크 될까요?'], [true]]);
  h.busy = true; await h.bring('쿠키 30개 될까요?');
  assert.equal(h.turn.waiting, 1);
  const off = h.turn.set(false);
  assert.deepEqual([h.turn.on, h.turn.chose, h.turn.waiting], [false, true, 0], '끄기는 본체의 답을 기다리지 않는다');
  assert.equal(await off, true);
  h.busy = false; await h.bring('꽃다발 될까요?');
  assert.deepEqual([h.asks.length, h.opened.length], [2, 1]);
});

test('본체가 적은 뒤에 켜진다. 적지 못했으면 켜졌다고 하지 않고, 기다리는 사이 다시 누르셨거나 계정이 바뀌었으면 뒤의 것을 따른다', async () => {
  const h = rig({ on: false });
  h.clip = '토요일에 케이크 될까요?';
  for (const pick of [() => { throw new Error('끊김'); }, () => null, () => ({ ok: false, code: 'STORAGE' })]) {
    h.pick = pick;
    assert.equal(await h.turn.set(true), false);
    assert.deepEqual([h.turn.on, h.turn.chose, h.asks.length], [false, false, 0]);
  }
  h.pick = null;
  let go; h.gate = new Promise(done => { go = done; });
  const on = h.turn.set(true), off = h.turn.set(false);
  assert.equal(h.turn.on, false, '적기 전에는 켜지지 않는다');
  go(); h.gate = null;
  assert.deepEqual([await on, await off, h.turn.on, h.asks.length], [null, true, false, 0]);
  h.gate = new Promise(done => { go = done; });
  const moved = h.turn.set(true);
  h.account = 'b2'; go(); h.gate = null;
  assert.deepEqual([await moved, h.turn.on, h.memo.chose], [null, false, false], '다른 계정에 켜지지 않는다');
});

test('본체에 켜 두신 기록이 없으면 이 창도 꺼진 것으로 돌아가고, 다시 권할 수 있다', async () => {
  const h = rig();
  h.agreed.clear();
  await h.bring('토요일에 케이크 될까요?');
  assert.deepEqual([h.opened, h.turn.on, h.turn.chose], [[], false, false]);
  await h.bring();
  assert.equal(h.asks.length, 1, '꺼진 뒤에는 묻지 않는다');
});

test('앞 계정에서 복사하셨을지 모르는 글이면 카드를 열지 않고 그렇다고 알린다. 기다리는 사이 계정이 또 바뀌었으면 알리지 않는다', async () => {
  const h = rig();
  h.reply = () => ({ ok: true, copied: null, other: true });
  await h.bring('토요일에 케이크 될까요?');
  assert.deepEqual([h.opened, h.others, h.turn.on, h.turn.waiting], [[], 1, true, 0]);
  let go; h.gate = new Promise(done => { go = done; });
  await h.bring('쿠키 30개 될까요?');
  h.account = 'b2'; go(); h.gate = null; await beat();
  assert.deepEqual([h.opened, h.others], [[], 1]);
  assert.doesNotMatch(Object.values(COPY_SAY).join(' '), /[·—]/);
});

test('뒤에 있다가 앞으로 나온 그때 한 번만 본다. 앞에 있는 동안 창을 키우거나 줄여도 다시 보지 않는다', async () => {
  const h = rig();
  await h.bring('토요일에 케이크 될까요?');
  assert.deepEqual([h.asks.length, h.opened], [1, ['토요일에 케이크 될까요?']]);
  h.clip = '쿠키 30개 될까요?';
  for (const state of [FRONT, { focused: true, maximized: true }, null, FRONT].slice(0, 2)) h.turn.window(state);
  await beat();
  assert.deepEqual([h.asks.length, await h.draw()], [1, false], '지켜보지 않는다');
  await h.bring();
  assert.deepEqual(h.opened, ['토요일에 케이크 될까요?', '쿠키 30개 될까요?']);
});

test('앱을 막 켰으면 가게 자료를 읽은 뒤에 한 번 본다', async () => {
  const h = rig();
  h.can = false; h.clip = '토요일에 케이크 될까요?';
  assert.equal(await h.draw(), false);
  h.can = true;
  assert.equal(await h.draw(), true);
  assert.deepEqual([h.asks.length, h.opened.length, await h.draw()], [1, 1, false]);
});

test('앞으로 나온 때 다른 일을 하고 계셨으면 잠깐 미뤘다가 본다. 오래 지났거나 다시 뒤로 보내셨으면 그만둔다', async () => {
  const h = rig();
  await h.draw();
  h.can = false; await h.bring('토요일에 케이크 될까요?');
  assert.deepEqual([h.asks.length, await h.draw()], [1, false]);
  h.at += LATE_MS / 2; h.can = true;
  assert.equal(await h.draw(), true);
  assert.deepEqual(h.opened, ['토요일에 케이크 될까요?']);
  h.can = false; await h.bring('쿠키 30개 될까요?');
  h.at += LATE_MS + 1; h.can = true;
  assert.equal(await h.draw(), false, '한참 지났다');
  h.can = false; await h.bring(); h.turn.window(BACK); h.can = true;
  assert.equal(await h.draw(), false, '뒤로 보내셨다');
  await h.bring();
  assert.equal(h.opened.at(-1), '쿠키 30개 될까요?');
});

test('다른 문의를 마치는 중이면 쥐고 있다가, 마치면 온 차례대로 이어서 연다. 본 글로 적는 것은 카드로 연 때다', async () => {
  const h = rig(), first = '토요일에 케이크 될까요?', second = '쿠키 30개 될까요?';
  h.busy = true;
  await h.bring(first); await h.bring(second);
  assert.deepEqual([h.opened, h.turn.waiting, h.held, h.memo.seen], [[], 2, 2, []]);
  await h.bring();
  assert.equal(h.turn.waiting, 2, '쥐고 있는 글은 또 쥐지 않는다');
  assert.equal(h.turn.free(), false);
  h.busy = false;
  assert.equal(h.turn.free(), true);
  assert.deepEqual([h.opened, h.turn.waiting, h.memo.seen], [[first], 1, [copyPrint(first)]]);
  assert.equal(await h.draw(), true);
  assert.deepEqual([h.opened, h.turn.waiting, h.turn.free()], [[first, second], 0, false]);
  // 쥐고만 있다가 앱이 꺼졌으면, 다시 켰을 때 그 글을 본다
  const off = rig({ store: memStore() });
  off.busy = true; await off.bring(first);
  const again = rig({ store: off.store }); again.clip = first;
  await again.draw();
  assert.deepEqual(again.opened, [first]);
  const seen = rig({ store: off.store }); seen.clip = first;
  await seen.draw();
  assert.deepEqual(seen.opened, [], '카드로 연 글은 앱을 다시 켜도 또 열지 않는다');
});

test('쥔 글이 다섯이면 더 읽지 않는다. 자리가 나면 그때 본다', async () => {
  const h = rig();
  h.busy = true;
  for (let i = 1; i <= 6; i++) await h.bring(`케이크 ${i}개 될까요?`);
  assert.deepEqual([h.turn.waiting, h.asks.length], [5, 5]);
  assert.ok(h.asks.every(x => x.seen.length <= 24), '본체와 다리가 받는 수를 넘지 않는다');
  h.busy = false; h.turn.free(); h.busy = true;
  await h.bring();
  assert.equal(h.turn.waiting, 5);
  h.busy = false;
  while (h.turn.free());
  assert.deepEqual(h.opened, [1, 2, 3, 4, 5, 6].map(i => `케이크 ${i}개 될까요?`));
});

test('앞의 글을 읽는 동안 또 복사해 오신 글도 이어서 연다. 그사이 솔리오를 뒤로 보내셨으면 다음에 나올 때 본다', async () => {
  for (const [back, asks, opened] of [[false, 2, ['초코 케이크 얼마예요?', '토요일에 케이크 될까요?']], [true, 1, ['초코 케이크 얼마예요?']]]) {
    const h = rig(); let go; h.gate = new Promise(r => { go = r; });
    await h.bring('초코 케이크 얼마예요?'); await h.bring('토요일에 케이크 될까요?');
    if (back) h.turn.window(BACK);
    go(); h.gate = null; await beat(); await beat();
    assert.deepEqual([h.asks.length, h.opened], [asks, opened]);
  }
});

test('켜고 끄는 자리가 설정과 받은 문의 카드 둘이어도, 두 곳의 안내는 늘 지금 켜져 있는지를 말한다', async () => {
  const say = async (steps, gate) => {
    const h = rig({ on: false }), card = createTodayAskCtl({ store: h.store, account: () => h.account, auto: { get on() { return h.turn.on; }, set: v => h.turn.set(v) } });
    let go = null; if (gate) h.gate = new Promise(r => { go = r; });
    for (const step of steps) { if (step === 'card') card.handle('auto'); else void h.turn.set(step); if (!gate) await beat(); }
    go?.(); await beat(); await beat();
    return [h.turn.on, card.scene().note.split(' ')[0], card.scene().fail];
  };
  assert.deepEqual([await say(['card']), await say(['card', false]), await say(['card', 'card', true]), await say(['card', false, true, false]), await say(['card', false], true)],
    [[true, '켜', false], [false, '껐습니다.', false], [true, '켜', false], [false, '껐습니다.', false], [false, '껐습니다.', false]]);
  // 바꾸지 못했다는 말도 설정에서 켜신 뒤에는 남지 않는다
  const h = rig({ on: false }), card = createTodayAskCtl({ store: h.store, account: () => h.account, auto: { get on() { return h.turn.on; }, set: v => h.turn.set(v) } });
  h.pick = () => ({ ok: false }); card.handle('auto'); await beat();
  assert.deepEqual([card.scene().note, card.scene().fail], ['바꾸지 못했습니다. 다시 눌러 주세요.', true]);
  h.pick = null; await h.turn.set(true);
  assert.deepEqual([card.scene().note.split(' ')[0], card.scene().fail], ['켜', false]);
  // 그 뒤에 설정에서 끄셨으면 끈 것이지 또 실패한 것이 아니다
  for (const on of [false, true, false]) { await h.turn.set(on); assert.deepEqual([card.scene().note.split(' ')[0], card.scene().fail], [on ? '켜' : '껐습니다.', false]); }
  assert.deepEqual([copySaid(COPY_SAY.on, false), copySaid(COPY_SAY.off, true), copySaid(COPY_SAY.wait, false), copySaid('다른 말', true), copySaid('', true)], [COPY_SAY.off, COPY_SAY.on, COPY_SAY.wait, '다른 말', '']);
});

test('답을 기다리는 사이 계정이 바뀌거나 끄셨으면 그 글을 쓰지 않는다. 쥐고 있던 글은 다른 계정으로 넘어가지 않는다', async () => {
  for (const change of [h => { h.account = 'b2'; h.memo.set(true); }, h => h.turn.set(false), h => { h.account = null; }, h => h.turn.dispose()]) {
    let go; const h = rig();
    h.gate = new Promise(done => { go = done; });
    await h.bring('토요일에 케이크 될까요?');
    change(h); go(); await beat();
    assert.deepEqual([h.opened, h.turn.waiting], [[], 0]);
  }
  const h = rig();
  h.busy = true; await h.bring('토요일에 케이크 될까요?');
  h.account = 'b2'; h.memo.set(true); h.busy = false;
  assert.deepEqual([h.turn.waiting, h.turn.free(), h.opened], [0, false, []]);
});

test('기다리는 사이 다른 방으로 가셨으면 데려오지 않고, 돌아오셨을 때 연다', async () => {
  let go; const h = rig();
  h.gate = new Promise(done => { go = done; });
  await h.bring('토요일에 케이크 될까요?');
  h.can = false; go(); await beat();
  assert.deepEqual([h.opened, h.held, h.turn.waiting, await h.draw()], [[], 0, 1, false]);
  h.can = true; await h.draw();
  assert.deepEqual([h.opened.length, h.asks.length], [1, 1]);
});

test('이 창에서 복사하거나 붙여 넣은 글은 본 글로 함께 보낸다. 앱을 껐다 켜도 그대로다', async () => {
  const h = rig();
  h.turn.own('안녕하세요, 12월 26일 토요일 오후 3시에 가능합니다.');
  for (let i = 0; i < 10; i++) h.turn.own(`토요일에 케이크 ${i}개 될까요?`);
  await h.bring('토요일에  케이크 9개\n될까요?');
  assert.equal(h.asks[0].action, 'copied');
  assert.deepEqual([h.asks[0].seen.length, h.opened], [8, []]);
  // 노트북을 덮어 두셨다가 다음 날 앱을 다시 켜셔도, 어제 복사한 글이 클립보드에 그대로 있다
  const next = rig({ store: h.store });
  await next.bring('토요일에 케이크 9개 될까요?');
  assert.deepEqual([next.asks.length, next.opened], [1, []]);
  // 꺼 두셨으면 이 PC에 아무것도 적지 않는다
  const off = rig({ on: false });
  off.turn.own('토요일에 케이크 될까요?');
  assert.equal(off.store.m.size, 0);
});

test('본체의 답이 틀어져도 멈추지 않고, 다음에 앞으로 나오면 다시 본다', async () => {
  const h = rig();
  for (const reply of [() => { throw new Error('끊김'); }, () => null, () => ({ ok: false, code: 'SESSION' }), () => ({ ok: true }), () => ({ ok: true, copied: 'x' }), () => ({ ok: true, copied: { text: 5, note: {} } }), () => ({ ok: true, copied: { text: '글' } })]) {
    h.reply = reply; await h.bring('토요일에 케이크 될까요?');
    assert.deepEqual([h.opened, h.turn.waiting], [[], 0]);
  }
  h.reply = null; await h.bring();
  assert.equal(h.opened.length, 1);
});

test('알림 글에는 가운뎃점과 줄표가 없다', () => { for (const say of Object.values(COPY_SAY)) assert.doesNotMatch(say, /[·—–]/); });

/* ── 이 PC에 남기는 것 ── */
test('켜 두셨는지와 지문 여덟만 계정마다 따로 남긴다. 글은 적지 않고, 틀어진 기록은 꺼진 것으로 본다', async () => {
  const store = memStore(); let who = 'a1';
  const memo = createCopyMemo({ store, account: () => who });
  assert.deepEqual([memo.on, memo.chose, memo.seen], [false, false, []]);
  memo.set(true);
  for (let i = 0; i < 12; i++) memo.mark(copyPrint(`토요일에 케이크 ${i}개 될까요?`));
  memo.mark('토요일에 케이크 될까요?');
  assert.deepEqual([memo.on, memo.seen.length, memo.seen[0]], [true, 8, copyPrint('토요일에 케이크 11개 될까요?')]);
  assert.doesNotMatch(store.m.get(COPY_KEY + 'a1'), /[가-힣]/);
  who = 'b2';
  assert.deepEqual([memo.on, memo.chose, memo.seen], [false, false, []]);
  who = 'a1';
  assert.deepEqual([memo.on, memo.seen.length], [true, 8]);
  memo.set(false);
  assert.deepEqual([createCopyMemo({ store, account: () => who }).on, createCopyMemo({ store, account: () => who }).chose], [false, true]);
  for (const bad of ['{', 'null', '[]', '{"v":2,"on":true}', '{"v":1,"on":"예","seen":"x"}']) { store.set(COPY_KEY + 'a1', bad); assert.deepEqual([createCopyMemo({ store, account: () => who }).on, createCopyMemo({ store, account: () => who }).seen], [false, []], bad); }
  // 저장하지 못해도 앱을 켜 둔 동안은 기억한다. 로그인하지 않았으면 켜지지 않는다
  const broken = createCopyMemo({ store: { get() { throw new Error('막힘'); }, set() { throw new Error('막힘'); } }, account: () => 'a1' });
  broken.set(true); assert.equal(broken.on, true);
  assert.equal(await createCopyTurn({ memo: createCopyMemo({ store, account: () => null }) }).set(true), false);
});

test('지문은 띄어쓰기와 줄바꿈만 다른 같은 글을 같게 보고, 다른 글은 가른다', () => {
  assert.equal(copyPrint('토요일에 케이크 될까요?'), copyPrint(' 토요일에\r\n케이크   될까요? '));
  const all = new Set(Array.from({ length: 5000 }, (_, i) => copyPrint(`토요일 ${i}시에 케이크 될까요?`)));
  assert.equal(all.size, 5000);
  for (const p of all) assert.match(p, /^[0-9a-z]{1,16}$/);
});

/* 지어낸 창 하나. 복사 단추는 navigator.clipboard.writeText를 부르고, 손으로 고른 글은 copy 사건이 난다 */
function fakeWindow() {
  const on = new Map(), wrote = [];
  const clipboard = Object.create({ async writeText(text) { wrote.push(text); if (text === '막힘') throw new Error('막힘'); } });
  const document = { activeElement: null, addEventListener: (k, fn) => on.set(k, fn), removeEventListener: (k, fn) => { if (on.get(k) === fn) on.delete(k); } };
  return { win: { document, navigator: { clipboard }, picked: '', getSelection() { return this.picked; } }, on, wrote, clipboard };
}
test('이 창에서 복사한 글과 붙여 넣은 글을 모두 알아 둔다. 복사는 그대로 되고, 그만두면 처음처럼 돌아간다', async () => {
  const { win, on, wrote, clipboard } = fakeWindow(), told = [], write = clipboard.writeText, stop = noteOwnCopies(win, t => told.push(t));
  await win.navigator.clipboard.writeText('보낼 답장');
  await assert.rejects(win.navigator.clipboard.writeText('막힘'));
  win.picked = '화면에서 고른 글'; on.get('copy')({});
  win.document.activeElement = { value: '적던 답장 전체', selectionStart: 0, selectionEnd: 4 }; on.get('copy')({});
  on.get('paste')({ clipboardData: { getData: kind => (kind === 'text/plain' ? '붙여 넣은 글' : '') } });
  // 그림을 붙여 넣었거나 고른 글이 없으면 적지 않는다
  win.picked = ''; win.document.activeElement = null; on.get('copy')({}); on.get('paste')({}); on.get('paste')({ clipboardData: { getData: () => ' \n ' } });
  assert.deepEqual([told, wrote], [['보낼 답장', '막힘', '화면에서 고른 글', '적던 답', '붙여 넣은 글'], ['보낼 답장', '막힘']]);
  stop();
  assert.equal(win.navigator.clipboard.writeText, write);
  assert.equal(on.size, 0);
  assert.doesNotThrow(() => noteOwnCopies({}, () => {})());
});
