// 앱이 부르는 입구를 본다: node --test experiences/play-common/me/me.test.mjs
// 엔진과 표의 시험은 docs/디자인/회원이해_시안_20261225/에 있다(엔진.test.mjs, 표.test.mjs, 제품.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { FROM, SAY, WHAT, WHY, because, texts } from './ask.mjs';
import { build } from './build.mjs';
import { SESSION, native, start } from './me.mjs';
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
const phone = (cells = {}, { langs = ['ko-KR'], tab = {} } = {}) => { const local = new Store(cells), session = new Store(tab); return () => ({ localStorage: local, sessionStorage: session, navigator: { languages: langs, language: langs[0] } }); };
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

test('유학 앱에서 온 것은 함께 쓰기를 끄시면 상자에서 사라지고, 그 탭의 칸은 켜신 뒤에만 읽는다', () => {
  const tab = { 'synk-path-study-v1': JSON.stringify({ v: 1, owner: 'guest', topik: 2, fundsWon: 9000000 }) }, at = phone({}, { tab }), raw = () => at().localStorage.getItem('synk.me.v1');
  const cost = start('cost', at()); assert.ok(!raw().includes('9000000')); assert.ok(!raw().includes('grade|path'));
  cost.share(true); assert.equal(cost.seat('한국어 급수').value, 2);
  const own = phone(); start('path', own()).pick('grade', 4); assert.equal(own().localStorage.length, 0); start('path', own()).pick('lang', 'en'); assert.equal(start('cost', own()).lang(), 'en'); // 여쭙기 전에는 고르신 말만 적는다
  start('path', at()).pick('lang', 'en'); cost.share(false); assert.ok(!raw().includes('9000000') && !raw().includes('grade|path')); assert.equal(start('cost', at()).lang(), 'en');
});

test('로그아웃하시면 급수는 치워지고 화면의 말은 남으며, 다시 오시면 돌아오고 다른 분께는 보이지 않는다', () => {
  const at = phone(), sign = (id) => (id ? at().localStorage.setItem(SESSION, JSON.stringify({ user: { id } })) : at().localStorage.removeItem(SESSION));
  sign('가'); const a = start('cost', at()); a.pick('grade', 3); a.pick('lang', 'mn'); a.share(true);
  sign(null); let guest = start('level', at()); assert.deepEqual([guest.seat('시작 자리'), guest.lang(), guest.sharing()], [null, 'mn', null]);
  sign('나'); const b = start('level', at()); assert.deepEqual([b.seat('시작 자리'), b.sharing()], [null, null]);
  sign('가'); assert.equal(b.meet(), true); assert.equal(b.meet(), false); assert.equal(b.seat('시작 자리').value, 4);
  sign(null); at().localStorage.setItem(SESSION, '깨진 칸'); assert.equal(b.meet(), false); assert.equal(b.seat('시작 자리').value, 4); // 누구신지 모르면 그대로 둔다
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

test('카드의 글이 자리마다 세 말로 다 있고, 글꼴에 빠진 글자가 없다', () => {
  const axes = [...new Set(needs.filter((n) => tables.axes.find((a) => a.id === n.axis).cross === 'open' && !['reserve', 'name'].includes(n.app)).map((n) => n.axis))];
  for (const lang of ['ko', 'en', 'mn']) {
    for (const axis of axes) assert.ok(WHAT[lang][axis], `${lang} ${axis}`);
    assert.deepEqual([Object.keys(FROM[lang]), Object.keys(SAY[lang])], [Object.keys(FROM.ko), Object.keys(SAY.ko)]);
    for (const n of needs) if (tables.axes.find((a) => a.id === n.axis).cross === 'open' && !(lang === 'mn' && n.app === 'path')) assert.ok(WHY[lang][`${n.app}|${n.slot}`] ?? WHY[lang][n.axis], `${lang} ${n.app} ${n.slot}`); // 유학 앱에는 몽골어가 없다
  }
  assert.deepEqual(texts('ko', { axis: 'grade', from: 'cost' }), { lang: 'ko', lead: '유학 비용 확인에서 알려 주신 급수를', ask: '여기서도 쓸까요?', why: SAY.ko.why.page, yes: SAY.ko.yes, no: SAY.ko.no });
  assert.equal(texts('mn', { axis: 'exam', from: null, foot: 'menu', named: true }).lead, 'Шалгалтын өдөр тань');
  const seat = { app: 'level', slot: '시작 자리', axis: 'grade' };
  assert.deepEqual(['ko', 'en', 'mn'].map((lang) => because(lang, { ...seat, from: ['cost'] })), ['유학 비용 확인에서 알려 주신 급수에 맞춰 골라 두었어요', 'Picked to match your TOPIK level from the cost check', 'Зардлын тооцоо дахь TOPIK түвшинд тань тааруулж сонголоо']);
  assert.deepEqual([because('ko', { ...seat, from: [] }), because('mn', { app: 'cost', slot: '어떤 과정', axis: 'aim', from: ['cost', 'path'] })], ['알려 주신 급수에 맞춰 골라 두었어요', 'Зорилго тань']);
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
