// SYNK HANGUL 365 — 손님 책과 계정 칸(계정 잇기 설계 D5 · D6, docs/디자인/몽글앱_계정잇기_20261218/README.md 11절 「앱 진도」)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../experiences/mongle-app/lib/course.mjs';

// 열쇠를 훑을 수 있는 저장소. fail에 열쇠를 넣으면 그 열쇠 쓰기가 던진다
const store = (init = {}) => {
  const m = new Map(Object.entries(init)); const fail = new Set();
  return { m, fail, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (fail.has(k)) throw new Error('쓰기 막힘'); m.set(k, String(v)); }, removeItem: (k) => m.delete(k), keys: () => m.keys() };
};
// 한 번에 하나만 쥐는 탭 사이 자물쇠
const fakeLocks = () => {
  let tail = Promise.resolve(); const names = [];
  return { names, request(name, fn) { names.push(name); const run = tail.then(() => fn()); tail = run.catch(() => {}); return run; } };
};
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2027, 1, 4);
const ACC = '0b6f3c1e-9d2a-4b7c-8e1f-2a3b4c5d6e7f';
const ACC2 = '7d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a';
let n = 0;
const uuid = () => `book-${String(++n).padStart(4, '0')}-aaaa`;
// 엔진의 책 읽기(손님 코치 books())를 흉내 낸다 — marked는 이 앱 옮김 표지, current는 지금 책의 사건 수와 마지막 번호
const engine = ({ marked = [], current = { count: 0, last: null } } = {}) => {
  const e = { marked, current, reads: 0 };
  e.books = async () => { e.reads += 1; return { current: e.current, marked: e.marked }; };
  return e;
};
const mark = (book, { account = ACC, gen = 0, id = `mark-${book}` } = {}) => ({ app: 'mongle-app', id, account, revision: 3, gen, book, at: NOW, key: 1, count: 4, last: 'e4' });
// Day 2까지 걸은 손님 책
const walked = (book) => {
  let s = { ...C.fresh(), book };
  s = C.setPref(s, 'language', 'mn'); s = C.setPref(s, 'tutor', 'yuzu');
  s = C.finish(s, 1, NOW); s = C.reach(s, 2, 3, NOW);
  s = C.setName(s, '사라', 'Сара'); s = C.keepMine(s, 'drink', ['아이스', '라테']); s = C.markSaid(s, 'open.n11');
  return s;
};

test('열 때 자물쇠 안에서 책 이름이 서고, 두 탭이 빈 칸을 함께 열어도 이름은 하나다(6-GA1)', async () => {
  const st = store(); const locks = fakeLocks(); const e = engine();
  const settle = { books: e.books, uuid };
  const [a, b] = await Promise.all([C.openBook({ storage: st, locks }, 0, settle), C.openBook({ storage: st, locks }, 0, settle)]);
  assert.ok(C.isBookName(a.doc.book));
  assert.equal(a.doc.book, b.doc.book, '늦게 연 탭은 앞 탭이 적은 이름을 읽는다');
  assert.equal(C.load(st, 0).book, a.doc.book);
  assert.deepEqual(locks.names, [C.LOCK_NAME, C.LOCK_NAME]);
  // 엔진이 서지 않은 탭도 자기 책 이름을 안다(책 읽기 없이 열어도 이름은 선다)
  const st2 = store(); const opened = await C.openBook({ storage: st2, locks }, 0, { books: null, uuid });
  assert.ok(C.isBookName(opened.doc.book));
  // Web Locks가 없으면 이름을 정하지 않는다(묻지도 옮기지도 않는다)
  const st3 = store(); const none = await C.openBook({ storage: st3, locks: null }, 0, settle);
  assert.equal(none.why, 'unsupported'); assert.equal(none.doc.book, null); assert.equal(st3.m.size, 0);
  // 다른 탭이 비워 바닥이 오르면 그 탭의 낡은 칸에는 이름을 적지 않는다
  const st4 = store({ [C.FLOOR_KEY]: '2' });
  assert.equal((await C.openBook({ storage: st4, locks }, 1, settle)).why, 'behind');
  assert.equal(st4.m.has(C.slotKey(1)), false);
});

test('빈 책, 두기 책, 이름 없는 책으로는 묻지 않고, 두기 책에는 권유도 없다(2-GA6 · 3-GB3)', () => {
  const blank = { ...C.setPref(C.setPref(C.fresh(), 'language', 'mn'), 'tutor', 'noya'), book: 'book-x-0001' };
  assert.equal(C.isEmpty(blank), true, '화면 언어와 설정만 있는 책도 빈 책이다');
  assert.equal(C.undecided(blank), false);
  const used = walked('book-x-0002');
  assert.equal(C.undecided(used), true);
  assert.equal(C.undecided({ ...used, kept: true }), false);
  assert.equal(C.undecided({ ...used, book: null }), false, 'Web Locks가 없어 이름이 없는 책은 묻지 않는다');
  for (const only of [C.markShown(blank, 'remind'), { ...blank, rev: 9 }]) assert.equal(C.isEmpty(only), true);
  for (const one of [C.touch(blank, NOW), C.setRemind(blank, 600), C.setName(blank, '사라', ''), C.openAfter(blank, 7), C.setFirst(blank, 12)]) assert.equal(C.isEmpty(one), false);
  assert.equal(C.inviteDue(used, 1), true);
  assert.equal(C.inviteDue({ ...used, kept: true }, 1), false);
  assert.equal(C.inviteDue({ ...used, kept: true }, 7), false);
});

test('옮기기는 책을 이름 카드와 설정, 고른 말까지 넘기고 새 책에는 새 이름과 화면 언어만 남긴다(3-B1 · 5-A11)', () => {
  const st = store();
  const book = walked('book-a-0001');
  C.save(st, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  const next = C.transfer(st, 0, book, { account: ACC, gen: 0 }, { name: true, uuid });
  assert.notEqual(next.book, book.book);
  assert.deepEqual({ ...next, book: null }, { ...C.fresh(), prefs: { ...C.fresh().prefs, language: 'mn' } });
  assert.deepEqual(C.load(st, 0), next);
  const acct = C.load(st, 0, ACC);
  assert.equal(C.isDone(acct, 1), true); assert.equal(C.stepOf(acct, 2), 3);
  assert.deepEqual(acct.name, { ko: '사라', own: 'Сара' });
  assert.equal(acct.prefs.tutor, 'yuzu', '새 계정에는 손님 때 고른 튜터가 옮겨진다');
  assert.deepEqual(acct.mine, { drink: ['아이스', '라테'] });
  assert.deepEqual(acct.sync.dirty.sort(), ['prefs.language', 'prefs.tutor'], '채운 설정 칸은 서버에 올라가게 「내가 바꿈」으로 적는다. 고른 말은 기기에만 두니 적지 않는다');
  assert.equal(acct.book, null); assert.equal(acct.moving, null);
  // 이미 고른 계정의 설정(칸의 바뀐 version이 0보다 크다)은 손님 때 설정이 덮지 않는다
  const st2 = store();
  const chosen = { ...C.keepMine(C.setPref(C.fresh(), 'tutor', 'noya'), 'drink', ['녹차']), sync: { saved: 3, acked: 3, got: 4, vers: { 'prefs.tutor': 2 }, dirty: [] } };
  C.save(st2, chosen, 0, ACC);
  C.transfer(st2, 0, { ...book, mine: { ...book.mine, juice: ['딸기 주스'] } }, { account: ACC, gen: 0 }, { name: false, uuid });
  const kept = C.load(st2, 0, ACC);
  assert.equal(kept.prefs.tutor, 'noya');
  assert.deepEqual(kept.mine, { drink: ['녹차'], juice: ['딸기 주스'] }, '고른 말은 계정 칸에 그 걸음의 말이 없을 때만 책의 것을 채운다(서버 설계 검토 C안)');
  assert.equal(kept.prefs.language, 'mn', '그 계정이 바꾼 적이 없는 칸은 채운다');
  assert.equal(kept.name, null, '다른 탭이 마저 넘길 때는 이름 카드를 버린다(7-GA6)');
});

test('표지 앞에서 끊기면 손님 그대로, 표지 뒤에서 끊기면 어느 탭이든 다음 자물쇠에서 마저 넘기고 같은 결과다(3-GA1 · 7-GA1 · 7-GA7)', async () => {
  const book = walked('book-b-0001');
  // 표지 앞: 「옮기는 중」 칸만 있고 표지가 없다 — 되돌린다
  const st = store(); C.save(st, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  const back = await C.settleIn(st, 0, { books: engine().books, uuid });
  assert.equal(back.reverted, true);
  assert.deepEqual(C.load(st, 0), book);
  assert.equal(st.m.has(C.slotKey(0, ACC)), false);
  // 표지 뒤: 진도 넘기기를 마친다. 두 번 마쳐도(넘기기 사이에서 끊긴 뒤 다시) 계정 칸은 같다
  const run = async () => {
    const s = store(); C.save(s, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
    const e = engine({ marked: [mark(book.book)] });
    const r = await C.settleIn(s, 0, { books: e.books, uuid });
    return { s, r };
  };
  const { s: s1, r: r1 } = await run();
  assert.deepEqual(r1.moved, { account: ACC, gen: 0, book: book.book });
  const once = C.load(s1, 0, ACC);
  assert.equal(once.name, null, '옮기다 만 책을 다른 탭이 마칠 때 이름 카드는 넘어가지 않는다(7-GA6)');
  assert.equal(C.isDone(once, 1), true);
  const again = C.moveInto(once, book, { name: false });
  assert.deepEqual({ ...again, sync: null }, { ...once, sync: null }, '몇 번 합쳐도 같다');
  // 사건을 넣었다는 표시가 있으면 표지가 지워졌어도 넘기기를 마친다(7-GA7)
  const s3 = store(); C.save(s3, { ...book, moving: { id: 'm-1', account: ACC, gen: 0, imported: true } }, 0);
  const r3 = await C.settleIn(s3, 0, { books: engine().books, uuid });
  assert.deepEqual(r3.moved, { account: ACC, gen: 0, book: book.book });
  assert.equal(C.isDone(C.load(s3, 0, ACC), 1), true);
  // 다른 책의 표지는 이 책을 넘기지 않는다
  const s4 = store(); C.save(s4, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  assert.equal((await C.settleIn(s4, 0, { books: engine({ marked: [mark('book-other-01')] }).books, uuid })).reverted, true);
  // 엔진이 서지 않은 탭은 가리지 못해 쓰지 않는다
  const s5 = store(); C.save(s5, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  assert.deepEqual((await C.settleIn(s5, 0, { books: null, uuid })).why, 'moving');
  assert.equal((await C.settleIn(s5, 0, { books: async () => { throw new Error('꼬리 읽기 막힘'); }, uuid })).why, 'moving');
});

test('결정 뒤 넘기기 전에 그 계정이 이 앱을 비웠으면 그 책은 계정 칸에 합쳐지지 않고 이름도 되살아나지 않는다(6-GA4)', async () => {
  const st = store(); const book = walked('book-c-0001');
  C.save(st, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  C.catchUp(st, ACC, 1); // 다른 탭이 계정 비우기로 세대를 1로 올렸다
  const r = await C.settleIn(st, 0, { books: engine({ marked: [mark(book.book, { gen: 0 })] }).books, uuid });
  assert.ok(r.moved);
  assert.equal(st.m.has(C.slotKey(0, ACC)), false);
  assert.equal(st.m.has(C.slotKey(1, ACC)), false);
  assert.notEqual(C.load(st, 0).book, book.book, '손님 칸은 빈 새 책으로 간다');
  assert.equal(C.load(st, 0).name, null);
});

test('엔진이 서지 않은 탭은 「옮기는 중」 칸이 있는 책에 쓰지 않고, 결정 뒤에 다른 탭은 다음 저장 전에 새 책으로 간다(6-GA3)', async () => {
  const st = store(); const locks = fakeLocks(); const book = walked('book-d-0001');
  C.save(st, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  const told = [];
  const step = C.reach(book, 2, 4, NOW);
  assert.equal(await C.persist({ storage: st, locks }, 0, step, null, { book: book.book, base: book, settle: { books: null, uuid }, done: (r) => told.push(r) }), false);
  assert.equal(told[0].why, 'moving');
  assert.equal(C.stepOf(C.load(st, 0), 2), 3, '그 한 걸음은 저장하지 않는다');
  // 엔진이 선 탭: 표지가 있으면 넘기기를 마치고, 이 탭의 걸음은 낡은 탭의 한 걸음이 되어 로그인 표시가 있는 그 계정 칸에 든다
  C.markSignedIn(st, ACC, NOW);
  const e = engine({ marked: [mark(book.book)] });
  told.length = 0;
  assert.equal(await C.persist({ storage: st, locks }, 0, step, null, { book: book.book, base: book, settle: { books: e.books, uuid }, done: (r) => told.push(r) }), false);
  assert.equal(told[0].why, 'stale'); assert.equal(told[0].stale, 'account');
  assert.equal(C.stepOf(C.load(st, 0, ACC), 2), 4);
  assert.notEqual(C.load(st, 0).book, book.book);
  assert.equal(C.stepOf(C.load(st, 0), 2), 0, '새 손님 책에는 섞이지 않는다');
});

test('옮긴 뒤 낡은 탭의 한 걸음은 로그인 표시가 있는 그 계정 칸에 들고, 로그아웃했거나 비웠거나 표지가 없으면 버린다(3-GB1 · 6-GA10)', async () => {
  const book = walked('book-e-0001');
  const setup = () => {
    const st = store();
    C.save(st, { ...C.fresh(), book: 'book-new-0001' }, 0); // 칸은 이미 새 책이다
    return st;
  };
  const step = C.setName(C.finish(book, 2, NOW), '민지', '');
  // 로그인 표시가 있으면 그 계정 칸에 합친다 — 이름 바꾸기는 합치지 않는다(7-GA6)
  let st = setup(); C.markSignedIn(st, ACC, NOW);
  assert.equal(await C.staleStep(st, step, engine({ marked: [mark(book.book)] }).books), 'account');
  assert.equal(C.isDone(C.load(st, 0, ACC), 2), true); assert.equal(C.load(st, 0, ACC).name, null);
  // 로그아웃했으면 버린다
  st = setup();
  assert.equal(await C.staleStep(st, step, engine({ marked: [mark(book.book)] }).books), 'dropped');
  assert.equal(st.m.has(C.slotKey(0, ACC)), false);
  // 그 계정이 비웠으면 버린다
  st = setup(); C.markSignedIn(st, ACC, NOW); C.catchUp(st, ACC, 1);
  assert.equal(await C.staleStep(st, step, engine({ marked: [mark(book.book, { gen: 0 })] }).books), 'dropped');
  // 표지가 없으면(손님 비우기로 바뀐 책) 버린다
  st = setup(); C.markSignedIn(st, ACC, NOW);
  assert.equal(await C.staleStep(st, step, engine().books), 'dropped');
  assert.equal(C.isDone(C.load(st, 0), 2), false);
});

test('오래 열린 탭이 한 걸음을 저장해도 다른 탭이 바꾸거나 지운 이름과 설정이 되살아나지 않는다(6-GA5 · 7-GA2)', async () => {
  const st = store(); const locks = fakeLocks();
  const first = { ...C.setName(C.fresh(), '사라', 'Сара'), book: 'book-f-0001' };
  C.save(st, first, 0);
  // A가 이름을 바꿔 저장한다 — 저장 뒤 A의 바탕은 합친 문서다
  let a = C.load(st, 0); let aBase = a;
  a = C.setName(a, '수아', 'Суа');
  await C.persist({ storage: st, locks }, 0, a, null, { book: a.book, base: aBase, done: (r) => { if (r.doc) { aBase = r.doc; a = r.doc; } } });
  // B가 이름을 지우고 튜터를 바꾼다
  let b = C.load(st, 0); const bBase = b;
  b = C.setPref(C.setName(b, null), 'tutor', 'noya');
  await C.persist({ storage: st, locks }, 0, b, null, { book: b.book, base: bBase });
  // A가 다음 걸음만 저장한다
  a = C.reach(a, 1, 2, NOW);
  await C.persist({ storage: st, locks }, 0, a, null, { book: a.book, base: aBase });
  const got = C.load(st, 0);
  assert.equal(got.name, null, 'A가 이름을 되돌리지 않는다');
  assert.equal(got.prefs.tutor, 'noya');
  assert.equal(C.stepOf(got, 1), 2);
  assert.equal(got.rev, 3, '변경 번호는 저장마다 칸의 것에 하나를 더한다');
  // 바탕 없이 부르는 옛 길은 지금처럼 그 탭의 고르는 칸을 쓴다
  assert.equal(C.merge(got, C.setPref(got, 'tutor', 'yuzu')).prefs.tutor, 'yuzu');
});

test('요약 뒤 다른 탭이 Day를 마치거나 이름만 바꾸거나 두기를 고르거나 비우고 같은 만큼 쓰면 요지가 달라져 다시 묻는다(3-GB2 · 5-GA3 · 6-GA2)', async () => {
  const st = store(); const locks = fakeLocks();
  const book = walked('book-g-0001');
  C.save(st, book, 0);
  const e = engine({ current: { count: 12, last: 'e12' } });
  const want = C.gist(C.load(st, 0), e.current);
  const settle = { books: e.books, uuid };
  // 이름만 바꾼 저장도 변경 번호를 올린다
  await C.persist({ storage: st, locks }, 0, C.setName(book, '수아', ''), null, { book: book.book, base: book });
  let r = await C.keepBook({ storage: st, locks }, 0, want, settle);
  assert.equal(r.why, 'changed');
  assert.equal(C.load(st, 0).kept, false, '두기를 적지 않는다');
  // 새 요지로 다시 물으면 두기가 된다
  r = await C.keepBook({ storage: st, locks }, 0, r.gist, settle);
  assert.equal(r.ok, true); assert.equal(C.load(st, 0).kept, true);
  // 사건 수나 마지막 번호가 달라도 다시 묻는다
  const g = C.gist(C.load(st, 0), e.current);
  assert.equal(C.sameGist(g, C.gist(C.load(st, 0), { count: 13, last: 'e13' })), false);
  // 다른 탭이 비우고 새 책에 같은 만큼 써도 이름이 달라 다시 묻는다
  assert.equal(C.sameGist(g, C.gist({ ...C.load(st, 0), book: 'book-g-0002' }, e.current)), false);
  // 두기는 손님 비우기 전까지 참이다(다른 탭의 낡은 저장이 지우지 못한다)
  await C.persist({ storage: st, locks }, 0, C.reach(book, 3, 1, NOW), null, { book: book.book, base: book });
  assert.equal(C.load(st, 0).kept, true);
  assert.equal(C.undecided(C.load(st, 0)), false, '두기 뒤 다른 계정에는 묻지 않는다');
  // 빈 책은 두지 않는다, Web Locks가 없으면 두지 않는다
  assert.equal((await C.keepBook({ storage: st, locks: null }, 0, g, settle)).why, 'unsupported');
});

test('계정 칸은 계정 이름공간에 두고, 손님 바닥이 계정 저장을 막지 않으며 마침 약속이 섞이지 않는다(3-B5)', async () => {
  const st = store({ [C.FLOOR_KEY]: '5' }); const locks = fakeLocks();
  const POINT = { gen: 1, turn: 0 };
  assert.equal(C.slotKey(0, ACC), `synk.miri-week.a.${ACC}.slot@0`);
  assert.throws(() => C.slotKey(0, '../x'), RangeError);
  // 로그인 표시가 없으면 그 계정 칸에 쓰지 않는다(5-A7)
  const told = [];
  assert.equal(await C.persist({ storage: st, locks }, 0, C.finish(C.load(st, 0, ACC), 1, NOW), null, { ns: ACC, done: (r) => told.push(r) }), false);
  assert.equal(told[0].why, 'signed-out');
  C.markSignedIn(st, ACC, NOW);
  assert.equal(await C.persist({ storage: st, locks }, 0, C.finish(C.load(st, 0, ACC), 1, NOW), { setId: 'set-1', variant: 'scene', point: POINT }, { ns: ACC }), true);
  assert.equal(C.isDone(C.load(st, 0, ACC), 1), true, '손님 바닥(5)이 계정 세대 0의 저장을 막지 않는다');
  assert.deepEqual(C.owedAt(st, 0, ACC), [{ setId: 'set-1', variant: 'scene', point: POINT }]);
  assert.deepEqual(C.owedAt(st, 0), [], '손님 쪽 갚을 마침에 섞이지 않는다');
  assert.equal(C.load(st, 0, ACC).sync.saved, 1);
  // 계정의 세대가 오르면 그 아래 칸과 갚을 마침을 지운다(다른 기기에서 비운 뒤, 2-A2)
  C.save(st, C.finish(C.load(st, 0, ACC), 2, NOW), 0, ACC);
  assert.equal(C.catchUp(st, ACC, 2), 2);
  assert.equal(st.m.has(C.slotKey(0, ACC)), false);
  assert.deepEqual(C.owedAt(st, 0, ACC), []);
  assert.equal(C.catchUp(st, ACC, 1), 2, '세대는 큰 값으로만 적는다');
  assert.equal(await C.persist({ storage: st, locks }, 0, C.load(st, 0, ACC), null, { ns: ACC }), false, '낡은 세대 칸에는 쓰지 않는다');
  assert.equal(C.readFloor(st), 5, '손님 바닥은 그대로다');
});

test('로그아웃은 이름 카드를 지우고, 서버가 받은 저장 번호와 같을 때만 진도를 지운다(3-GB8 · 3-GB9)', async () => {
  const st = store(); const locks = fakeLocks();
  C.markSignedIn(st, ACC, NOW);
  const s = C.setName(C.finish(C.load(st, 0, ACC), 1, NOW), '사라', 'Сара');
  await C.persist({ storage: st, locks }, 0, s, null, { ns: ACC });
  const sent = C.load(st, 0, ACC);
  // 다른 탭이 로그아웃 직전에 한 걸음을 저장했다(저장 번호가 서버가 받은 번호보다 크다)
  await C.persist({ storage: st, locks }, 0, C.reach(sent, 2, 2, NOW), null, { ns: ACC, base: sent });
  C.dropSignedIn(st, ACC); C.dropNames(st, ACC);
  assert.equal(C.load(st, 0, ACC).name, null);
  assert.equal(C.dropIfAcked(st, ACC, sent.sync.saved), false, '그 걸음은 지워지지 않는다');
  assert.equal(C.stepOf(C.load(st, 0, ACC), 2), 2);
  assert.equal(C.dropIfAcked(st, ACC, null), false, '받지 못했으면 남긴다');
  assert.equal(C.dropIfAcked(st, ACC, C.load(st, 0, ACC).sync.saved), true);
  assert.equal(st.m.has(C.slotKey(0, ACC)), false);
  // 로그아웃 뒤 다른 탭의 늦은 저장은 로그인 표시가 없어 쓰지 못한다
  assert.equal(await C.persist({ storage: st, locks }, 0, s, null, { ns: ACC }), false);
  assert.equal(st.m.has(C.slotKey(0, ACC)), false, '지운 이름 카드도 되살아나지 않는다');
});

test('서버 문서와 합칠 때 늘기만 하는 칸은 합치고 고르는 칸은 기기 시각 없이 version으로 고른다(D6 · 3-GB13 · 5-A11)', () => {
  // 두 기기가 오프라인에서 각각 Day를 마쳤다
  const server = { v: 1, ...C.toServer({ ...C.finish(C.fresh(), 3, NOW), sync: { saved: 1, acked: 1, got: 0, vers: {}, dirty: ['prefs.tutor'] }, prefs: { reduceMotion: 'system', tutor: 'noya' } }) };
  let mine = C.load(store(), 0, ACC);
  mine = C.finish(mine, 4, NOW + 1);
  const merged = C.mergeServer(mine, { version: 1, doc: server });
  assert.equal(C.isDone(merged, 3) && C.isDone(merged, 4), true, '둘 다 남는다');
  assert.equal(merged.prefs.tutor, 'noya', '내가 바꾸지 않은 칸은 서버 값');
  assert.equal(merged.sync.got, 1);
  // 내가 바꾼 칸은 서버가 내가 받은 뒤로 바꾸지 않았으면 내 값
  const dirtyMine = { ...C.setPref(merged, 'tutor', 'yuzu'), sync: { ...merged.sync, dirty: ['prefs.tutor'] } };
  assert.equal(C.mergeServer(dirtyMine, { version: 2, doc: { ...server, vers: { 'prefs.tutor': 1 } } }).prefs.tutor, 'yuzu');
  // 양쪽이 다 바꿨으면 서버가 먼저 받은 값 — 늦게 올린 기기의 시각이 빨라도 이기지 않는다
  const both = C.mergeServer(dirtyMine, { version: 3, doc: { ...server, prefs: { ...server.prefs, tutor: 'both' }, vers: { 'prefs.tutor': 3 } } });
  assert.equal(both.prefs.tutor, 'both'); assert.deepEqual(both.sync.dirty, []);
  // 고른 말, 한 말, 보인 안내는 서버에 없다. 서버 문서와 합쳐도 기기의 것이 그대로 남고, 서버 문서에 그런 칸이 들어 있어도(개발 중의 옛 꼴이나
  // 손으로 넣은 문서) 기기로 들어오지 않는다(서버 설계 검토 C안)
  const a = { ...C.markShown(C.markSaid(C.keepMine(C.load(store(), 0, ACC), 'drink', ['라테']), 'open.n01'), 'hand:ear'), sync: { saved: 1, acked: 0, got: 0, vers: {}, dirty: [] } };
  const theirs = { ...C.toServer({ ...C.fresh(), sync: null }), said: ['저는 사라예요'], shown: ['사라'], mine: { juice: ['사라'] }, vers: { 'mine.juice': 1 } };
  const ab = C.mergeServer(a, { version: 1, doc: theirs });
  assert.deepEqual(ab.mine, { drink: ['라테'] }); assert.deepEqual(ab.said, ['open.n01']); assert.deepEqual(ab.shown, ['hand:ear']);
  assert.deepEqual(ab.sync.vers, {}, '서버의 고르는 칸이 아닌 version은 받지 않는다'); assert.deepEqual(ab.sync.dirty, []);
  assert.equal(C.differs(ab, { version: 1, doc: theirs }), false, '서버에 없는 칸만 다르면 다시 올리지 않는다');
  for (const server of [{ version: 0, doc: null }, { version: 2, doc: C.toServer({ ...C.setPref(C.fresh(), 'tutor', 'noya'), sync: null }) }]) {
    const m = C.mergeServer(a, server);
    assert.deepEqual([m.mine, m.said, m.shown], [{ drink: ['라테'] }, ['open.n01'], ['hand:ear']], '서버 문서가 없거나 설정만 있어도 기기의 것이 남는다');
  }
  assert.equal(C.differs(a, { version: 0, doc: null }), false, '서버에 문서가 없을 때 고른 말, 한 말, 보인 안내만 있으면 올릴 것이 없다');
  // 이름 카드는 서버 문서에 없고, 합쳐도 기기의 것을 둔다(GB10 · B7)
  const named = C.setName(ab, '사라', 'Сара');
  const out = C.toServer(named);
  assert.equal('name' in out, false); assert.equal(JSON.stringify(out).includes('사라'), false);
  // 서버는 앱마다 이 맨 위 칸만 받는다(SYNK-talk lib/atlas-trail-service.js MONGLE_DOC, GPT 서버 GA3) — 칸을 더하면 서버 꼴부터 늘린다
  assert.deepEqual(Object.keys(out), ['v', 'prefs', 'days', 'dates', 'alley', 'from', 'first', 'remind', 'vers']);
  assert.deepEqual(C.mergeServer(named, { version: 2, doc: { ...out, name: { ko: '민지', own: '' } } }).name, { ko: '사라', own: 'Сара' });
});

test('올릴 문서에는 한 말, 보인 안내, 고른 말, 이름 카드가 없고 글은 설정의 고정 값과 날짜뿐이다 — 이름이나 쓴 글이 들어갈 자리가 없다(서버 설계 검토 C안 · GPT 서버 r2 GA3 · r3 GA1 · GA2)', () => {
  const doc = { ...C.setName(C.keepMine(C.keepMine(C.fresh(), 'drink', ['라테', '가명', '직접 입력한 문장']), 'juice', ['Сараа']), '사라', 'Сара'), said: ['open.n01', 'Sara'], shown: ['hand:ear', '첫 안내'], first: 1e300 };
  doc.days = { 1: { step: 1e300, doneAt: null }, 2: { step: 3, doneAt: null }, 3: { step: 0, doneAt: NOW } };
  doc.dates = ['2027-01-02']; doc.remind = { minute: 540 };
  const out = C.toServer({ ...C.setPref(doc, 'tutor', 'yuzu'), sync: { saved: 1, acked: 0, got: 0, vers: { 'mine.drink': 3 }, dirty: ['mine.drink', 'mine.juice', 'prefs.tutor'] } });
  for (const k of ['said', 'shown', 'mine', 'name']) assert.equal(k in out, false, `${k}는 싣지 않는다`);
  assert.deepEqual(Object.keys(out.vers), ['prefs.tutor'], '고르는 칸의 version도 설정과 알림 시각만이다');
  assert.equal(out.first, null); assert.deepEqual(out.days, { 2: { step: 3 }, 3: { doneAt: NOW } });
  const texts = []; const walk = (v) => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(out);
  const fixed = new Set(['mn', 'en', 'both', 'noya', 'yuzu', 'system', 'on']);
  assert.deepEqual(texts.filter((t) => !fixed.has(t) && !/^\d{4}-\d{2}-\d{2}$/.test(t)), [], '글은 설정 값과 날짜뿐이다');
  assert.equal(/사라|Сара|Sara|가명|직접|안내/.test(JSON.stringify(out)), false);
  assert.deepEqual(doc.said, ['open.n01', 'Sara'], '기기의 칸은 그대로다'); assert.deepEqual(doc.mine.drink, ['라테', '가명', '직접 입력한 문장']);
});

test('올린 뒤에는 받은 번호와 version을 적고, 그사이 다시 바꾼 칸만 「내가 바꿈」으로 남긴다', () => {
  const sent = { ...C.setPref(C.keepMine(C.load(store(), 0, ACC), 'drink', ['라테']), 'tutor', 'yuzu'), sync: { saved: 4, acked: 2, got: 6, vers: { 'prefs.language': 2 }, dirty: ['prefs.tutor'] } };
  const now = { ...C.setPref(sent, 'tutor', 'noya'), sync: { ...sent.sync, saved: 5 } };
  const done = C.acknowledge(now, sent, 7);
  assert.equal(done.sync.acked, 4); assert.equal(done.sync.got, 7);
  assert.deepEqual(done.sync.vers, { 'prefs.language': 2, 'prefs.tutor': 7 });
  assert.deepEqual(done.sync.dirty, ['prefs.tutor'], '그사이 다시 바꾼 튜터는 다음에 올린다');
  assert.equal(C.differs(done, { version: 7, doc: C.toServer(sent) }), true);
  const clean = C.acknowledge(sent, sent, 7);
  assert.equal(C.differs(clean, { version: 7, doc: C.toServer(sent) }), false, '같은 문서는 다시 올리지 않는다');
  // 고른 말, 한 말, 보인 안내만 바뀌면 올릴 것이 없다 — 서버에 없는 칸이라 올리기가 되풀이되지 않는다(서버 설계 검토 C안)
  const local = C.markShown(C.markSaid(C.keepMine(clean, 'juice', ['딸기 주스']), 'open.n02'), 'end:3');
  assert.equal(C.differs(local, { version: 7, doc: C.toServer(sent) }), false);
  // 옛 판이 계정 칸에 남긴 고른 말의 표시는 읽을 때 턴다
  const st = store(); C.save(st, { ...clean, sync: { ...clean.sync, vers: { ...clean.sync.vers, 'mine.drink': 5 }, dirty: ['mine.drink'] } }, 0, ACC);
  const read = C.load(st, 0, ACC);
  assert.deepEqual([read.sync.vers, read.sync.dirty], [{ 'prefs.language': 2, 'prefs.tutor': 7 }, []]);
});

test('묶은 문서의 가장 큰 크기가 서버 상한(64KB)의 절반 안이다(3-GB15)', () => {
  const big = C.fresh();
  const word = '가'.repeat(40);
  for (let d = 1; d <= 500; d += 1) big.days[d] = { step: 0, doneAt: NOW + d };
  big.dates = Array.from({ length: 900 }, (_, i) => new Date(Date.UTC(2027, 0, 1) + i * 86400000).toISOString().slice(0, 10));
  big.alley = Array.from({ length: 40 }, (_, i) => ({ at: NOW + i, lit: 30, day: 300 }));
  big.said = Array.from({ length: 60 }, (_, i) => `said.${'x'.repeat(25)}${i}`);
  big.shown = Array.from({ length: 300 }, (_, i) => `shown.${'y'.repeat(24)}${i}`);
  for (let k = 0; k < 40; k += 1) big.mine[`step${k}`] = Array.from({ length: 12 }, () => word);
  big.remind = { minute: 1439 }; big.first = 599; big.from = 7;
  const doc = { ...C.setPref(C.setPref(big, 'language', 'mn'), 'tutor', 'yuzu'), sync: { saved: 9, acked: 9, got: 9, vers: {}, dirty: ['prefs.language', 'prefs.tutor', 'prefs.reduceMotion', 'remind'] } };
  const out = C.toServer(doc);
  const bytes = new TextEncoder().encode(JSON.stringify(out)).byteLength;
  assert.ok(bytes <= 32768, `${bytes}바이트`);
  assert.equal(Object.keys(out.days).length, C.BOUND.days);
  assert.equal(out.dates.length, C.BOUND.dates); assert.equal(out.alley.length, C.BOUND.alley);
  assert.equal('mine' in out || 'said' in out || 'shown' in out, false, '기기에만 두는 칸은 아무리 커도 문서 크기에 들지 않는다');
  // 묶은 문서를 다시 읽어도 같은 문서다
  const again = C.toServer({ ...C.fromServer(out).doc, sync: doc.sync });
  assert.deepEqual({ ...again, vers: null }, { ...out, vers: null });
});

test('손님 비우기는 자물쇠 안에서 옮기다 만 책을 먼저 마치고, 가리지 못하면 비우지 않는다', async () => {
  const book = walked('book-h-0001');
  const st = store(); const locks = fakeLocks();
  C.save(st, { ...book, moving: { id: 'm-1', account: ACC, gen: 0 } }, 0);
  const env = { storage: st, durable: true, locks, idb: false };
  assert.deepEqual(await C.clearApp(env, null, 0, { books: null, uuid }), { ok: false, why: 'moving' });
  assert.equal(C.readFloor(st), 0, '비우지 않았다');
  const r = await C.clearApp(env, null, 0, { books: engine({ marked: [mark(book.book)] }).books, uuid });
  assert.equal(r.ok, true);
  assert.equal(C.isDone(C.load(st, 0, ACC), 1), true, '먼저 그 계정 칸으로 넘어갔다');
  assert.equal(C.load(st, 1).book, null, '비운 뒤의 새 칸은 열 때 새 이름을 받는다');
});

test('다른 계정의 표지는 이 계정 칸에 섞이지 않는다', async () => {
  const st = store(); const book = walked('book-i-0001');
  C.save(st, { ...book, moving: { id: 'm-1', account: ACC2, gen: 4 } }, 0);
  const r = await C.settleIn(st, 0, { books: engine({ marked: [mark(book.book, { account: ACC2, gen: 4 })] }).books, uuid });
  assert.deepEqual(r.moved, { account: ACC2, gen: 4, book: book.book });
  assert.equal(st.m.has(C.slotKey(4, ACC2)), true);
  assert.equal(st.m.has(C.slotKey(0, ACC)), false);
});
