// 앱이 부르는 입구를 본다: node --test experiences/play-common/me/me.test.mjs
// 엔진과 표의 시험은 docs/디자인/회원이해_시안_20261225/에 있다(엔진.test.mjs, 표.test.mjs, 제품.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { FROM, SAY, WHAT, WHY, answered, because, card, texts } from './ask.mjs';
import { build } from './build.mjs';
import { SESSION, native, start } from './me.mjs';
import { saidLang } from './said.mjs';
import { needs, tables } from './table.mjs';
import { rounds } from './values.mjs';

class Store {
  constructor(o = {}) { this.o = { ...o }; }
  get length() { return Object.keys(this.o).length; }
  key(i) { return Object.keys(this.o)[i] ?? null; }
  getItem(k) { return Object.hasOwn(this.o, k) ? this.o[k] : null; }
  setItem(k, v) { this.o[k] = String(v); }
  removeItem(k) { delete this.o[k]; }
}
const phone = (cells = {}, { langs = ['ko-KR'] } = {}) => { const local = new Store(cells); return () => ({ localStorage: local, navigator: { languages: langs, language: langs[0] } }); };
const signer = (at) => (id) => (id ? at().localStorage.setItem(SESSION, JSON.stringify({ user: { id } })) : at().localStorage.removeItem(SESSION));
const NINE = ['level', 'world', 'mock', 'expiry', 'idiom', 'name', 'path', 'cost', 'reserve'];
const tick = () => { const t = Date.now() + 3; while (Date.now() < t); }; // 같은 때에 적은 둘은 앞뒤를 가릴 수 없다
const soon = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), nextRound = Object.entries(rounds).find(([, [day]]) => Date.parse(day) > Date.now() + 864e5);

test('LEVEL에서 고르신 몽골어로 다른 앱이 열리고, 그 말이 없는 유학 앱은 지금처럼 열린다', () => {
  const at = phone(); assert.equal(start('level', at()).lang(), null);
  start('level', at()).pick('lang', 'mn');
  for (const app of ['level', 'mock', 'expiry', 'cost', 'reserve', 'world']) assert.equal(start(app, at()).lang(), 'mn', app);
  assert.equal(start('path', at()).lang(), null);
  start('mock', at()).pick('lang', 'en'); // 나중에 고르신 말이 이긴다
  for (const app of ['level', 'path', 'cost']) assert.equal(start(app, at()).lang(), 'en', app);
});

test('로그인 화면이 읽는 말(said.mjs)은 상자가 앱에 주는 말과 같고, 읽기만 한다', () => {
  const at = phone(), same = (why) => { const before = JSON.stringify(at().localStorage.o); assert.equal(saidLang(at().localStorage)?.lang ?? null, start('world', phone(JSON.parse(before))()).lang(), why); assert.equal(JSON.stringify(at().localStorage.o), before, '상자에 적지 않는다'); };
  same('아직 고르신 적이 없다');
  for (const [app, lang] of [['level', 'mn'], ['mock', 'en'], ['world', 'ko'], ['level', 'mn']]) { start(app, at()).pick('lang', lang); tick(); same(`${app}에서 ${lang}`); assert.equal(saidLang(at().localStorage).lang, lang); }
  start('level', at()).forget(); same('비우셨다');
  assert.equal(saidLang(phone({ 'synk.level.lang': 'mn' })().localStorage), null, '옛 칸만 있으면 고르신 것으로 치지 않는다');
  for (const broken of ['{', 'null', '{"v":2,"rows":{}}', '{"v":1,"rows":null}', '{"v":1,"rows":{"lang|level":{"said":{"v":"fr","at":1}}}}']) assert.equal(saidLang(phone({ 'synk.me.v1': broken })().localStorage), null, broken);
  assert.equal(saidLang(null), null);
});

test('저장이 막힌 브라우저에서도 멈추지 않고, 그 창 안에서는 고르신 것이 남는다', () => {
  const shut = { get localStorage() { throw new Error('막힘'); }, get sessionStorage() { throw new Error('막힘'); }, navigator: { languages: ['mn'] } };
  const full = { localStorage: Object.assign(new Store(), { setItem() { throw new Error('꽉 참'); } }), navigator: { languages: ['mn'] } };
  for (const win of [shut, full]) {
    const me = start('mock', win); assert.equal(me.lang(), null); assert.equal(me.sharing(), null); assert.equal(me.seat('볼 시험'), null);
    me.pick('lang', 'en'); me.did({ act: 'done' }); me.forget(); assert.equal(me.meet(), false); tick();
    me.pick('lang', 'mn'); assert.equal(me.lang(), 'mn'); assert.equal(me.invite({ slots: { '볼 시험': () => true } }), false);
  }
});

test('옛 칸은 서로 같은 말을 할 때만 읽고, 기기의 말과 같으면 고르신 것으로 치지 않는다', () => {
  assert.equal(start('cost', phone({ 'synk.level.lang': 'mn', 'synk.world.lang': 'mn' })()).lang(), 'mn');
  assert.equal(start('cost', phone({ 'synk.level.lang': 'mn', 'synk.world.lang': 'en' })()).lang(), null);
  assert.equal(start('cost', phone({ 'synk.level.lang': 'mn' }, { langs: ['mn-MN'] })()).lang(), null);
  assert.equal(start('level', phone({ 'synk.world.sound': 'false' })()).quiet(), true);
  assert.equal(start('level', phone({ 'synk.order-rush.sound': 'off' })()).quiet(), true);
  assert.equal(start('world', phone({ 'synk.world.sound': 'true', 'synk.order-rush.sound': 'off' })()).quiet(), false); // 학교에서 켜 두신 소리를 다른 놀이의 옛 칸이 끄지 않는다
  assert.equal(start('world', phone({ 'synk.miri-week.v1': JSON.stringify({ prefs: { reduceMotion: 'on' } }) })()).calm(), true);
  assert.equal(start('cost', phone({ 'synk.level.v1': '{깨진 칸' })()).lang(), null);
  assert.equal(start('level', phone({ 'synk.account.lang': 'en' })()).lang(), null); // 영어 쪽에서 계정 화면으로 넘어가기만 해도 적히는 칸이다
  const level = (v, app, slot) => { const at = phone({ 'synk.level.v1': JSON.stringify({ v: 1, ...v }) }); start(app, at()).share(true); return start(app, at()).seat(slot)?.value ?? null; }, plan = { round: Number(nextRound[0]), at: 1 };
  assert.deepEqual([level({ plan }, 'world', '시험일'), level({ plan, done: ['u01-01'] }, 'world', '시험일')], [null, nextRound[1][0]]); // 고르는 화면을 여시기만 해도 권하는 회차가 적힌다
  assert.deepEqual([101, 80].map((listening) => level({ scores: { exam: 1, listening, reading: 80 } }, 'cost', '한국어 급수')), [null, 2]); // LEVEL이 버리는 점수로 급을 만들지 않는다
  assert.deepEqual([['mn-MN'], ['fr'], [], ['fr', 'ko']].map((languages) => native({ languages })), ['mn', 'en', 'en', 'ko']);
});

test('급수는 함께 쓰기를 켜신 뒤에만 건너가고, 되돌리시면 그 자리는 닫힌다', () => {
  const at = phone(); start('cost', at()).pick('grade', 3);
  const level = start('level', at()); assert.equal(level.sharing(), null); assert.equal(level.seat('시작 자리'), null);
  level.share(true); assert.deepEqual([level.sharing(), level.seat('시작 자리').value, level.seat('시작 자리').from], [true, 4, ['cost']]);
  level.seat('시작 자리').undo(); assert.equal(level.seat('시작 자리'), null); assert.equal(start('level', at()).seat('시작 자리'), null);
  assert.equal(start('reserve', at()).seat('먼저 권할 앱').value, 't3'); // 다른 앱의 자리는 그대로 열려 있다
  level.share(false); assert.equal(start('reserve', at()).seat('먼저 권할 앱'), null);
  level.share(true); assert.equal(level.seat('시작 자리').value, 4); // 껐다가 다시 켜시면 되돌려 두신 자리도 열린다
  tick(); const cost = start('cost', at()); cost.pick('grade', null); assert.equal(start('level', at()).seat('시작 자리'), null); // 비우시면 옛 값으로 돌아가지 않고 어디서나 빈칸이다
  tick(); cost.pick('grade', 2); assert.equal(start('level', at()).seat('시작 자리').value, 3);
});

test('앱마다의 자리에 그 앱의 값으로 들어간다', () => {
  const at = phone(); start('cost', at()).pick('grade', 1); start('cost', at()).pick('aim', 'undergraduate'); start('cost', at()).pick('fund', 12000000);
  start('level', at()).pick('exam', nextRound[1][0]); start('level', at()).pick('weak', 'listening'); start('level', at()).pick('script', true);
  start('mock', at()).share(true);
  const v = (app, slot) => start(app, at()).seat(slot)?.value;
  assert.deepEqual([v('mock', '볼 시험'), v('mock', '먼저 볼 영역'), v('path', '첫 목표'), v('path', '준비한 돈'), v('path', '한국어 급수'), v('path', '성적이 나오는 날'), v('world', '시험일'), v('world', '한글 물음')],
    ['TOPIK I', 'listening', 'study', 12000000, 1, nextRound[1][1], nextRound[1][0], true]);
  start('path', at()).pick('trip', soon); assert.equal(v('path', '한국에 들어가는 날'), soon);
  start('path', at()).pick('place', 'korea'); assert.equal(v('path', '한국에 들어가는 날'), undefined); // 이미 한국에 계신다
});

test('유학 앱에서 온 것은 함께 쓰기를 켜신 동안에만 적히고, 끄시면 상자에서 사라진다', () => {
  const at = phone(), raw = () => at().localStorage.getItem('synk.me.v1'), path = start('path', at());
  path.pick('grade', 4); path.pick('fund', 9000000); assert.equal(at().localStorage.length, 0);
  path.pick('lang', 'en'); assert.equal(start('cost', at()).lang(), 'en'); assert.ok(!/grade|fund/.test(raw())); // 여쭙기 전에는 고르신 말만 적는다
  path.share(true); path.pick('grade', 2); path.pick('fund', 9000000); const cost = start('cost', at()); assert.equal(cost.seat('한국어 급수').value, 2);
  cost.share(false); assert.ok(!/9000000|grade\|path/.test(raw())); assert.equal(start('cost', at()).lang(), 'en');
  for (const v of ['false', 1, {}, null]) { const broken = phone({ 'synk.me.v1': JSON.stringify({ v: 1, dev: 'a', rows: {}, words: {}, never: {}, fixed: {}, off: {}, told: {}, cut: {}, open: { v, at: 1 } }) }), me = start('path', broken()); me.pick('grade', 3); assert.deepEqual([me.sharing(), broken().localStorage.getItem('synk.me.v1').includes('grade')], [null, false]); } // 깨진 답은 허락이 아니다
});

test('유학 앱의 시간은 함께 쓰기를 켜신 때부터 세고, 끄시면 남기지 않는다', (t) => {
  let now = Date.parse('2026-12-25T00:00:00Z'); t.mock.method(Date, 'now', () => now);
  const at = phone(), document = Object.assign(new EventTarget(), { hidden: false }), win = { ...at(), document, addEventListener() {} }, path = start('path', win), used = () => JSON.parse(win.localStorage.getItem('synk.me.v1:now') ?? '{}').path?.ms;
  now += 20 * 60000; assert.equal(used(), undefined); path.share(true); now += 2 * 60000; document.hidden = true; document.dispatchEvent(new Event('visibilitychange')); assert.equal(used(), 2 * 60000);
  path.share(false); assert.equal(used(), undefined);
});

test('다른 창에서 끄거나 지우거나 로그아웃하시면, 이미 열어 둔 앱도 옛 추천을 꺼내지 않는다', () => {
  for (const [how, sharing] of [['끄기', false], ['지우기', true], ['로그아웃', null]]) {
    const at = phone(), sign = signer(at); sign('가'); const cost = start('cost', at()), level = start('level', at());
    cost.pick('grade', 3); cost.share(true); assert.equal(level.seat('시작 자리').value, 4, how); tick();
    if (how === '끄기') cost.share(false); else if (how === '지우기') cost.forget(); else sign(null);
    assert.deepEqual([level.seat('시작 자리'), level.sharing()], [null, sharing], how);
    assert.deepEqual([level.meet(), level.meet()], [how === '로그아웃', false], how); // 다른 것을 먼저 불러 상자가 바뀌었어도 앱에는 한 번 알린다
  }
});

test('이 앱의 되돌리기로 물리시면, 이 앱에서 하신 말씀만 빠지고 다른 앱에서 알려 주신 것이 다시 보인다', () => {
  const at = phone(), path = start('path', at()); start('level', at()).pick('grade', 3); path.share(true); tick(); path.pick('grade', 5);
  const cost = start('cost', at()), grade = () => cost.seat('한국어 급수')?.value ?? null;
  assert.equal(grade(), 5); path.unpick('grade'); assert.deepEqual([path.seat('한국어 급수').value, path.seat('한국어 급수').from], [3, ['level']]);
  tick(); path.pick('grade', 4); tick(); path.pick('grade', 6); path.unpick('grade'); assert.equal(grade(), 4); // 고르시기 바로 전에 이 앱에서 하셨던 말씀으로 돌아간다
  tick(); path.pick('grade', null); assert.equal(grade(), null); path.unpick('grade'); assert.equal(grade(), 4);
});

test('되돌리기는 그 뒤에 다른 창에서 끄거나 지우거나 새로 고르신 것을 건드리지 않는다', () => {
  const after = { 바로: [() => {}, 2], 끔: [(o) => o.share(false), null], '껐다 켬': [(o) => { o.share(false); o.share(true); }, null], 지움: [(o) => o.forget(), null], 새로: [(o) => o.pick('grade', 5), 5], 비움: [(o) => o.pick('grade', null), null] };
  for (const [how, [act, left]] of Object.entries(after)) {
    const at = phone(), path = start('path', at()), other = start('path', at()); path.share(true); path.pick('grade', 2); tick(); path.pick('grade', 3); tick();
    act(other); path.unpick('grade'); assert.equal(start('path', at()).seat('한국어 급수')?.value ?? null, left, how);
  }
});

test('유학 앱에서 함께 쓰기에 답하시기 전에는, 비우거나 되돌리셔도 기기에 아무것도 남지 않는다', () => {
  for (const undo of [false, true]) { const at = phone(), path = start('path', at()); path.pick('grade', 3); if (undo) path.unpick('grade'); else path.pick('grade', null); assert.deepEqual(Object.keys(at().localStorage.o), []); }
});

test('비우시면 이 앱에서 하신 말씀은 어디서나 비고, 다른 앱에서 온 것은 이 앱에서만 거둔다', () => {
  const at = phone(), app = (id) => start(id, at()), grade = (id) => app(id).seat('한국어 급수')?.value ?? null;
  app('level').pick('grade', 3); app('cost').share(true); assert.deepEqual([grade('cost'), grade('path')], [3, 3]);
  app('cost').pick('grade', null); assert.deepEqual([grade('cost'), grade('path')], [null, 3]);
  tick(); app('path').pick('grade', 5); tick(); app('path').pick('grade', null); assert.deepEqual([grade('path'), app('reserve').seat('먼저 권할 앱')], [null, null]); // 바꾸시기 전의 말씀으로 돌아가지 않는다
});

test('이 앱에 이미 적어 두신 것은 상자가 모르는 것만 적고, 다른 앱에서 하신 말씀과 비우신 것은 덮지 않는다', () => {
  const at = phone(), path = start('path', at()), cost = start('cost', at()), seen = () => [cost.seat('한국어 급수')?.value ?? null, cost.seat('과정')?.value ?? null];
  path.tell({ grade: 4, aim: 'study' }); cost.share(true); assert.deepEqual(seen(), [null, null]); // 함께 쓰기를 켜시기 전에는 적지 않는다
  path.tell({ grade: 4, aim: null, fund: undefined }); assert.deepEqual(seen(), [4, null]);
  tick(); path.tell({ grade: 5 }); assert.equal(seen()[0], 5); // 계정에서 더 새로운 것이 온 때
  tick(); path.pick('grade', null); path.tell({ grade: 5 }); assert.equal(seen()[0], null);
  tick(); start('level', at()).pick('grade', 2); path.tell({ grade: 5 }); assert.equal(seen()[0], 2);
});

test('창마다 따로 적어 두는 앱의 옛 창을 새로 고치셔도, 다른 창에서 나중에 하신 말씀이 남는다', () => {
  const at = phone(), older = start('cost', at()), newer = start('cost', at()), grade = () => start('path', at()).seat('한국어 급수')?.value ?? null;
  older.tell({ grade: 1 }, true); older.share(true); assert.equal(grade(), 1); // 상자가 모르던 것이면 적는다
  tick(); newer.pick('grade', 3); tick(); older.tell({ grade: 1 }, true); assert.equal(grade(), 3);
});

test('로그아웃하시면 급수는 치워지고 화면의 말은 남으며, 다시 오시면 돌아오고 다른 분께는 보이지 않는다', () => {
  const at = phone(), sign = signer(at);
  sign('가'); const a = start('cost', at()); a.pick('grade', 3); a.pick('lang', 'mn'); a.share(true);
  sign(null); let guest = start('level', at()); assert.deepEqual([guest.seat('시작 자리'), guest.lang(), guest.sharing()], [null, 'mn', null]);
  sign('나'); const b = start('level', at()); assert.deepEqual([b.seat('시작 자리'), b.sharing()], [null, null]);
  sign('가'); assert.equal(b.meet(), true); assert.equal(b.meet(), false); assert.equal(b.seat('시작 자리').value, 4);
  sign(null); at().localStorage.setItem(SESSION, '깨진 칸'); assert.equal(b.meet(), false); assert.equal(b.seat('시작 자리').value, 4); // 누구신지 모르면 그대로 둔다
});

test('LEVEL이 기기에 남은 앞사람의 점수를 다시 알려도, 다음에 로그인하신 분의 것이 되지 않는다', () => {
  const at = phone(), sign = signer(at), open = () => { const level = start('level', at()); level.tell({ grade: 3, weak: 'reading' }); level.share(true); return [level.seat('시작 자리')?.value ?? null, start('mock', at()).seat('먼저 볼 영역')?.value ?? null]; };
  sign('가'); assert.deepEqual(open(), [4, 'reading']); sign('나'); assert.deepEqual(open(), [null, null]); sign(null); assert.deepEqual(open(), [null, null]);
  sign('나'); start('level', at()).pick('grade', 3); assert.equal(open()[0], 4); // 손수 같은 급을 넣으신 것은 그분의 것이다
  sign('가'); assert.deepEqual(open(), [4, 'reading']);
});

test('저장하지 못한 창에 앞사람의 상자가 남아 있어도, 다른 창에서 새로 로그인하신 분의 것을 지우지 않는다', () => {
  const at = phone(), store = at().localStorage, sign = signer(at); sign('가'); const old = start('level', at()); old.share(true); old.pick('grade', 2); tick();
  store.setItem = () => { throw new Error('꽉 참'); }; old.pick('grade', 1); delete store.setItem;
  sign('나'); const cost = start('cost', at()); cost.share(true); cost.pick('grade', 5); assert.equal(old.meet(), true);
  const path = start('path', at()); assert.deepEqual([path.sharing(), path.seat('한국어 급수')?.value], [true, 5]);
  sign('가'); assert.equal(start('path', at()).seat('한국어 급수')?.value, 1); // 앞사람이 저장하지 못하셨던 것도 그분께 돌아간다
});

test('열어 둔 사이 날이 지난 시험일은 더 권하지 않는다', (t) => {
  let now = Date.now(); t.mock.method(Date, 'now', () => now); const [day] = nextRound[1], at = phone(), world = start('world', at()); start('level', at()).pick('exam', day); world.share(true);
  assert.equal(world.seat('시험일').value, day); now = Date.parse(`${day}T00:00:00Z`) + 3 * 864e5; assert.equal(world.seat('시험일'), null);
});

test('학교와 서울 하루가 스스로 버리는 옛 칸은 읽지 않는다', () => {
  const seat = (key, v, app, slot) => { const at = phone({ [key]: JSON.stringify(v) }), me = start(app, at()); me.share(true); return me.seat(slot)?.value ?? null; };
  const school = (personId, examDate) => seat('synk.life-korean.progress.v1:guest', { version: 1, owner: 'guest', learningProfile: { profile: { scope: { personId }, status: 'active', consent: true, values: { primaryReason: 'exam', examDate } } } }, 'level', '볼 시험');
  assert.deepEqual([school('guest', nextRound[1][0]), school('다른 분', nextRound[1][0]), school('guest', '2027-02-29')], [nextRound[1][0], null, null]);
  const seoul = (consent) => seat('synk-path-travel-planner-v4', { consent, query: { date: soon } }, 'path', '한국에 들어가는 날'); assert.deepEqual([seoul(true), seoul('false'), seoul(1)], [soon, null, null]);
});

test('다른 분이 쓰시던 기기에서 로그인하셔도 방금 고르신 말과 소리와 움직임은 그대로다', () => {
  const at = phone(), sign = signer(at), say = (id, ...v) => { sign(id); const me = start('world', at()); ['lang', 'sound', 'motion'].forEach((what, i) => me.pick(what, v[i])); tick(); }, hear = (id) => { sign(id); const me = start('level', at()); return [me.lang(), me.quiet(), me.calm()]; };
  say('가', 'ko', true, 'full'); say(null, 'mn', false, 'reduced'); assert.deepEqual(hear('나'), ['mn', true, true]);
  say('나', 'en', true, 'full'); assert.deepEqual(hear('가'), ['en', false, false]);
});

test('저장 공간이 꽉 찬 채 로그아웃하셔도, 다시 오시면 알려 주신 것이 남아 있다', () => {
  const at = phone(), store = at().localStorage, sign = signer(at), size = () => Object.entries(store.o).reduce((n, [k, v]) => n + k.length + v.length, 0);
  sign('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'); const cost = start('cost', at()); cost.share(true); cost.pick('grade', 3); sign(null);
  const room = size(), was = store.setItem; store.setItem = (k, v) => { const had = store.o[k]; was.call(store, k, v); if (size() > room) { if (had === undefined) delete store.o[k]; else store.o[k] = had; throw new Error('꽉 참'); } };
  assert.equal(start('level', at()).seat('시작 자리'), null); delete store.setItem;
  sign('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'); assert.equal(start('level', at()).seat('시작 자리').value, 4);
});

test('학교에서 줄여 두신 움직임을 아홉 앱이 모두 받는다', () => {
  const at = phone(); start('world', at()).pick('motion', 'reduced'); for (const app of NINE) assert.equal(start(app, at()).calm(), true, app);
  tick(); start('world', at()).pick('motion', 'full'); for (const app of NINE) assert.equal(start(app, at()).calm(), false, app);
});

test('약한 영역의 까닭에는 지금 넣는 그 영역이 나온 앱만 적는다', () => {
  const at = phone(), level = start('level', at()), mock = start('mock', at()); level.share(true); level.pick('weak', 'listening'); tick(); mock.pick('weak', 'reading');
  assert.deepEqual([mock.seat('먼저 볼 영역').value, mock.seat('먼저 볼 영역').from], ['reading', []]);
});

// 카드가 뜨는 창을 흉내 낸 것. 모양 파일은 arrive()를 부를 때 도착한다
const stage = () => {
  let clock = 0; const later = [], sheets = [], body = [];
  const make = (tag) => { const on = {}, kids = [], x = { tag, kids, isConnected: false, append: (...k) => { for (const c of k) { kids.push(c); if (c?.rel === 'stylesheet') sheets.push(c); } }, remove() { x.isConnected = false; for (const list of [body, x.home ?? []]) if (list.includes(x)) list.splice(list.indexOf(x), 1); },
    setAttribute() {}, focus() {}, addEventListener: (k, f) => { on[k] = f; }, fire: (k) => on[k]?.({ preventDefault() {}, stopPropagation() {} }), attachShadow: () => (x.root = make('root')), showModal() { x.open = true; }, close() { x.open = false; on.close?.(); } }; return x; };
  const document = { createElement: make, fonts: { add() {} }, body: { append: (x) => { x.isConnected = true; body.push(x); } } };
  const open = () => body.flatMap((x) => x.root.kids).filter((x) => x.tag === 'dialog' && x.open);
  return { win: { document, performance: { now: () => clock }, setTimeout: (f) => later.push(f), FontFace: class {} }, body, open, arrive: () => sheets.splice(0).forEach((s) => s.onload()), wait: (ms) => { clock += ms; later.splice(0).forEach((f) => f()); }, press: (i) => open()[0].kids.filter((x) => x.tag === 'button')[i].onclick() };
};
test('여쭙는 카드는 창마다 한 장이고, 띄우기 직전에 다시 보며, 다른 창에서 답하시면 거둔다', () => {
  const t = texts('ko', { axis: 'grade', from: 'cost' }), file = 'https://synk.im/assets/me/me.js', heard = []; let s = stage();
  assert.deepEqual([card(s.win, file, () => t, (v) => heard.push(['앞', v])), card(s.win, file, () => t, (v) => heard.push(['뒤', v]))], [true, true]);
  s.arrive(); assert.equal(s.open().length, 1); s.press(0); assert.deepEqual(heard, []); // 앞 화면을 누르시던 손은 답이 아니다
  assert.equal(card(s.win, file, () => t, () => heard.push('또')), false); s.wait(500); s.press(0); assert.deepEqual([heard, s.open().length, s.body.length], [[['뒤', true]], 0, 1]); s.wait(350); assert.equal(s.body.length, 0); // 막은 잠깐만 남는다
  let ask = t; s = stage(); card(s.win, file, () => ask, () => heard.push('늦음')); ask = null; s.arrive(); assert.deepEqual([s.open().length, s.body.length, heard.length], [0, 0, 1]); // 받는 사이 손수 고르셨다
  s = stage(); card(s.win, file, () => t, (v) => heard.push(v)); answered(s.win, false); assert.equal(heard.length, 1); s.arrive(); answered(s.win, false); assert.deepEqual([heard.at(-1), s.open().length], [false, 0]);
});

test('카드가 떠 있는 사이 다른 분이 로그인하시면 그 답은 새로 오신 분의 것이 되지 않고, 지우신 이름까지 가져온다고 하지 않는다', async () => {
  globalThis.document = { currentScript: { src: 'https://synk.im/assets/me/me.js' } }; const { start: begin } = await import('./me.mjs?card'); delete globalThis.document;
  const at = phone(), sign = signer(at), s = stage(), on = {}, heard = []; Object.assign(s.win.document, { hidden: false, addEventListener() {} });
  const cost = begin('cost', { ...at(), ...s.win, addEventListener: (k, f) => { on[k] = f; } }), ask = () => { const shown = cost.invite({ slots: { '한국어 급수': () => true }, done: (v) => heard.push(v) }); s.arrive(); s.wait(500); return shown; }, now = () => start('cost', at()).sharing();
  sign('가'); start('level', at()).pick('grade', 2); const name = start('name', at()); name.pick('name', { raw: 'Бат' }); tick(); name.pick('name', null);
  assert.deepEqual([ask(), s.open()[0].kids[1].kids[0]], [true, SAY.ko.why.page]);
  sign('나'); on.storage({ key: SESSION }); assert.deepEqual([s.open().length, heard, now()], [0, [false], null]); s.wait(350); // 다른 창에서 로그인하셨다
  sign('가'); assert.equal(ask(), true); sign('나'); s.press(0); assert.deepEqual([heard, now()], [[false, false], null]); // 카드를 미처 거두기 전에 누르셨다
});

test('LEVEL의 기록을 지우시면 급수는 사라지고, 나중에 다른 앱에서 고르신 말은 그대로다', () => {
  const at = phone(), level = start('level', at()); level.pick('grade', 3); level.pick('lang', 'mn'); level.share(true);
  level.forget(); assert.deepEqual([level.seat('시작 자리'), level.lang(), level.sharing()], [null, 'mn', true]);
  tick(); start('mock', at()).pick('lang', 'en'); level.forget(); assert.equal(start('level', at()).lang(), 'en');
  tick(); level.pick('grade', 2); assert.equal(level.seat('시작 자리').value, 3); // 지우신 뒤에 새로 넣으신 것은 남는다
});

test('회차마다의 시험 날과 발표일이 회차 달력과 같다', () => {
  const { pbt } = JSON.parse(readFileSync(new URL('../topik-calendar.json', import.meta.url), 'utf8'));
  assert.deepEqual(rounds, Object.fromEntries(pbt.map((r) => [r.round, [r.exam, r.announce]])));
});

test('카드의 글이 자리마다 세 말로 다 있다', () => {
  const axes = [...new Set(needs.filter((n) => tables.axes.find((a) => a.id === n.axis).cross === 'open' && !['reserve', 'name'].includes(n.app)).map((n) => n.axis))];
  for (const lang of ['ko', 'en', 'mn']) {
    for (const axis of axes) assert.ok(WHAT[lang][axis], `${lang} ${axis}`);
    assert.deepEqual([Object.keys(FROM[lang]), Object.keys(SAY[lang])], [Object.keys(FROM.ko), Object.keys(SAY.ko)]);
    for (const n of needs) if (tables.axes.find((a) => a.id === n.axis).cross === 'open' && !(lang === 'mn' && n.app === 'path')) assert.ok(WHY[lang][`${n.app}|${n.slot}`] ?? WHY[lang][n.axis], `${lang} ${n.app} ${n.slot}`); // 유학 앱에는 몽골어가 없다
  }
  assert.deepEqual(texts('ko', { axis: 'grade', from: 'cost' }), { lang: 'ko', lead: '유학 비용 확인에서 알려 주신 급수를', ask: '여기서도 쓸까요?', why: SAY.ko.why.page, yes: SAY.ko.yes, no: SAY.ko.no });
  assert.equal(texts('mn', { axis: 'exam', from: null, foot: 'menu', named: true }).lead, 'Сонгосон шалгалтын өдрөө');
  for (const lang of ['ko', 'en', 'mn']) assert.equal(new Set(['page', 'menu', 'set', 'mine'].map((foot) => texts(lang, { axis: 'exam', from: 'level', foot }).why)).size, 4, lang); // 끄는 자리를 저마다 바르게 말한다
  const seat = { app: 'level', slot: '시작 자리', axis: 'grade' };
  assert.deepEqual(['ko', 'en', 'mn'].map((lang) => because(lang, { ...seat, from: ['cost'] })), ['유학 비용 확인에서 알려 주신 급수에 맞춰 골라 두었어요', 'Picked to match your TOPIK level from the cost check', 'Зардлын тооцоон дээр оруулсан TOPIK түвшинд тань тааруулж сонголоо']);
  assert.deepEqual([because('ko', { ...seat, from: [] }), because('mn', { app: 'cost', slot: '어떤 과정', axis: 'aim', from: ['cost', 'path'] })], ['알려 주신 급수에 맞춰 골라 두었어요', 'Сонгосон зорилго тань']);
});

const baker = spawnSync('python', ['-c', 'import fontTools, brotli']).status === 0;
test('카드의 글꼴에 빠진 글자가 없다', { skip: !baker && '글꼴을 읽는 fontTools가 없는 곳이다. 모든 시험을 돌리는 자리(wide-tests)에서 본다' }, () => {
  const has = JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', 'import json,sys\nfrom fontTools.ttLib import TTFont\nprint(json.dumps([c for p in sys.argv[1:] for c in TTFont(p).getBestCmap()]))', ...['me-ko', 'me-la'].map((n) => path.join(import.meta.dirname, `fonts/${n}.woff2`))], { encoding: 'utf8' }));
  const wanted = new Set([...JSON.stringify([Object.values(FROM).map(Object.values), Object.values(WHAT).map(Object.values), SAY])].map((c) => c.codePointAt(0)));
  assert.deepEqual([...wanted].filter((c) => !has.includes(c)).map((c) => String.fromCodePoint(c)), []);
});

test('안에서 무엇이 잘못되든 앱은 멈추지 않는다', () => {
  const said = console.error, heard = []; console.error = (e) => heard.push(e.message);
  try {
    const me = start('level', phone()()); assert.equal(me.invite(), null); assert.equal(me.lang(), null);
    assert.equal(start('level', null), null); assert.equal(heard.length, 2);
  } finally { console.error = said; }
});

test('묶은 파일은 옛 아이폰이 읽는 문법이고, 앱이 부르는 이름이 그대로 있다', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'synk-me-'));
  try {
    const js = readFileSync(path.join(build(out), 'me.js'), 'utf8');
    assert.doesNotMatch(js, /\(\?<[=!]|\?\?=|\|\|=|structuredClone|randomUUID|\.at\(-|replaceAll|https?:/);
    const page = { ...phone()(), Date, JSON, Math, URL }; vm.runInNewContext(js, page);
    const me = vm.runInNewContext("SynkMe.start('level')", page); me.pick('lang', 'mn'); assert.equal(me.lang(), 'mn');
  } finally { rmSync(out, { recursive: true, force: true }); }
});
