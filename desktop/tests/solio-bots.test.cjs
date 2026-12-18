'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createSolioBots, BOT_CONSENT} = require('../src/solio-bots.cjs');
const {memberFile, fail} = require('../src/solio-member-file.cjs');
const {createFeatureClock} = require('../src/office-features-due.cjs');
const guard = require('../src/write-guard.cjs');
const {classifyPath} = require('../src/storage-roots.cjs');
const {createDataWipe} = require('../src/data-wipe.cjs');
const {createWorkServer} = require('../src/solio-work-server.cjs');
const {createNoticeReader} = require('../src/solio-bot-notices.cjs');
const {LIST, detail} = require('../src/solio-notice-source.cjs');

const HOUR = 3600000, DAY = 24 * HOUR;
const START = Date.parse('2026-12-14T01:00:00Z');
const SLOT = '2026-12-14T09';
const iso = time => new Date(time).toISOString();
const login = (id, sessionGeneration = 1) => ({signedIn: true, account: {synk_user_id: id}, sessionGeneration});
const place = {sido: '경남', sigungu: '김해시'};
const on = {type: 'on', ...place, consent: 1};
const notice = n => ({no: 'N' + n, title: '사업' + n, agency: '기관', period: '접수 중', deadline: ''});
const notices = n => Array.from({length: n}, (_, i) => notice(i + 1));
const saved = n => ({...notice(n), name: '', gain: '도움', why: '', ready: '', check: '', found: iso(START - n)});
const later = time => ({ok: false, later: iso(time)});
const picks = (...nums) => ({ok: true, answer: {picks: nums.map(n => ({n, sure: 'yes'}))}});
const fit = () => ({ok: true, answer: {verdict: 'fit', gain: '도움'}});
const ok = {ok: true};
const err = code => ({ok: false, code});

function setup(t, options = {}) {
  const userData = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'solio-bots-')));
  const root = path.join(userData, 'SolioBots'), file = memberFile(root, 'a');
  const f = {userData, root, file, auth: login('a'), pc: START, elapsed: 0, time: START, slot: SLOT,
    next: START + DAY, open: true, plan: 'free', available: true, changed: 0,
    canon: {identity: {oneLiner: '하는 일'}}, rows: notices(1), calls: [], asks: [], reads: [], done: [], listings: [],
    ...options};
  guard.resetForTest();
  guard.configure({classifyPath: classifyPath(userData), currentKey: () =>
    ({generation: f.auth.sessionGeneration, member: f.auth.account?.synk_user_id})});
  f.advance = ms => { f.pc += ms; f.elapsed += ms; f.time += ms; };
  f.load = () => JSON.parse(fs.readFileSync(file, 'utf8')).bots.plan;
  f.write = plan => {
    fs.mkdirSync(root, {recursive: true});
    fs.writeFileSync(file, JSON.stringify({v: 1, place, bots: {plan: {on: true, consent: 1, opened: iso(START), ...plan}}}));
  };
  f.start = () => {
    f.bot?.close();
    f.bot = createSolioBots({
      userData, getAuthState: () => f.auth, available: () => f.available,
      now: () => f.pc, mono: () => f.elapsed, random: () => 0,
      makeClock(args) {
        f.clock = args;
        if (f.realClock) return createFeatureClock({...args, schedule: () => 1, clear() {}});
        return {poll: () => args.tick(args.account()), close() { f.closed = true; }};
      },
      changed: () => { f.changed++; },
      canon: async () => { if (f.canonGate) await f.canonGate; return {ok: true, canon: f.canon}; },
      openSource: no => { f.source = no; return f.openResult; },
      server: f.server || {
        status(level, opts) {
          f.calls.push({level, opts});
          if (f.statusError) throw fail(f.statusError);
          // 서버처럼 청한 세기를 요금제의 끝(f.top, 없으면 1)으로 낮춰 답한다
          return f.open ? {open: true, level: Math.min(level, f.top ?? 1), top: f.top ?? 1, plan: f.plan, slot: f.slot, next: iso(f.next),
            run: f.run ?? null, now: iso(f.time)} : {open: false};
        },
        ask(input, opts) {
          f.asks.push(input);
          f.scope = guard.current();
          return f.ask ? f.ask(input, opts) : input.job === 'n1' ? picks(1) : fit();
        },
        done(input) {
          f.done.push(input);
          if (f.doneError) throw fail('NETWORK');
        },
      },
      reader: f.reader || {
        fresh(args) {
          f.listings.push(args);
          if (f.fresh) return f.fresh(args);
          return {ok: true, rows: f.rows.filter(row => !args.seen.has(row.no)), more: false};
        },
        body(no) {
          f.reads.push(no);
          return f.body ? f.body(no) : {ok: true, text: '공고'};
        },
      },
    });
  };
  f.tick = () => f.bot.poke();
  f.view = async () => { const view = await f.bot.snapshot(); if (view.key) f.lastKey = view.key; return view; };
  // 화면처럼 지금 읽은 판의 열쇠를 실어 보낸다. 판을 읽지 못하면 앞서 받은 열쇠를 쓴다. key를 주면 그 열쇠로 보낸다
  f.key = async () => { const view = await f.bot.snapshot(); if (view.key) f.lastKey = view.key; return f.lastKey; };
  f.act = async (input, key) => f.bot.act(input && typeof input === 'object' && !Array.isArray(input) ?
    {key: key === undefined ? await f.key() : key, ...input} : input);
  f.enable = async () => {
    await f.tick();
    assert.deepEqual(await f.act(on), ok);
    await f.tick();
  };
  f.start();
  t.after(() => {
    f.bot.close();
    guard.resetForTest();
    fs.rmSync(userData, {recursive: true, force: true});
  });
  return f;
}

test('로그인이 이어진 지 5분 뒤 처음 묻고 사용할 수 없는 동안에는 쉬며 닫으면 멎는다', async t => {
  const f = setup(t, {realClock: true});
  await new Promise(resolve => setImmediate(resolve));
  f.advance(299999);
  await f.tick();
  assert.equal(f.calls.length, 0);
  f.advance(1);
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.available = false;
  f.advance(DAY);
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.available = true;
  await f.tick();
  f.advance(299999);
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.bot.close();
  f.advance(1);
  await f.tick();
  await f.clock.tick(f.clock.account());
  f.advance(DAY);
  await f.tick();
  assert.equal(f.calls.length, 1);
});

test('대조: 닫지 않았으면 5분이 찬 때에 다시 묻는다', async t => {
  const f = setup(t, {realClock: true});
  await new Promise(resolve => setImmediate(resolve));
  f.advance(300000);
  await f.tick();
  f.available = false;
  f.advance(DAY);
  await f.tick();
  f.available = true;
  await f.tick();
  f.advance(299999);
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.advance(1);
  await f.tick();
  assert.equal(f.calls.length, 2);
});

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
test('화면이 처음 읽으면 5분을 기다리지 않고 열렸는지만 묻고 일은 시작하지 않는다', async t => {
  const f = setup(t, {realClock: true});
  f.write({});
  assert.equal((await f.view()).open, false);
  await settle();
  assert.equal(f.calls.length, 1);
  assert.equal(f.changed, 1, '답이 오면 화면에 다시 읽으라고 알린다');
  const view = await f.view();
  assert.deepEqual([view.open, view.on, view.running], [true, true, false]);
  await settle();
  assert.deepEqual([f.calls.length, f.listings.length, f.asks.length], [1, 0, 0]);
  f.advance(300000);
  await f.tick();
  assert.deepEqual([f.calls.length, f.listings.length], [1, 1], '일은 시계가 시작한다');
});

test('미리 본 것이 실패하면 시계가 제때 다시 묻고, 닫혔으면 여섯 시간을 지킨다', async t => {
  const f = setup(t, {realClock: true, statusError: 'NETWORK'});
  await f.view();
  await settle();
  await f.view();
  await settle();
  assert.equal(f.calls.length, 1, '실패해도 화면이 읽을 때마다 묻지는 않는다');
  f.statusError = '';
  f.advance(300000);
  await f.tick();
  assert.equal(f.calls.length, 2);
  assert.equal((await f.view()).open, true);
  const shut = setup(t, {realClock: true, open: false});
  await shut.view();
  await settle();
  shut.advance(300000);
  await shut.tick();
  assert.equal(shut.calls.length, 1);
  shut.advance(6 * HOUR - 300001);
  await shut.tick();
  assert.equal(shut.calls.length, 1, '닫힌 답은 여섯 시간을 지킨다');
  shut.advance(1);
  await shut.tick();
  assert.equal(shut.calls.length, 2, '여섯 시간이 차면 다시 묻는다');
});

test('일 서버가 이번 달 쓴 양을 주면 열린 동안 요금제와 함께 화면에 건네고, 닫히면 거둔다(2단계 설계 10장)', async t => {
  const f = setup(t);
  let reply = {open: true, level: 1, top: 1, plan: 'basic', slot: f.slot, next: iso(f.next), run: null, now: iso(f.time), use: {pct: 42}};
  f.server = {status: async () => { f.calls.push({}); return reply; }, ask: () => fit(), done: () => {}};
  f.start();
  await f.view();
  await settle();
  const view = await f.view();
  assert.equal(view.open, true);
  assert.deepEqual([view.plan, view.use], ['basic', {pct: 42}]);
  reply = {open: false};
  f.write({});
  f.start();
  await f.view();
  await settle();
  const shut = await f.view();
  assert.equal(shut.open, false);
  assert.equal('use' in shut || 'plan' in shut, false);
});

test('미리 보는 동안 시계가 돌면 그 차례의 일까지 이어서 한다', async t => {
  let answer;
  const f = setup(t);
  await f.view();
  await settle();
  const ready = new Promise(resolve => { answer = resolve; });
  f.server = {
    status: async () => { f.calls.push({}); await ready; return {open: true, level: 1, top: 1, plan: 'free', slot: f.slot, next: iso(f.next), run: null, now: iso(f.time)}; },
    ask: input => { f.asks.push(input); return input.job === 'n1' ? picks(1) : fit(); }, done: input => { f.done.push(input); },
  };
  f.write({});
  f.start();
  await f.view();
  await settle();
  assert.equal(f.calls.length, 2);
  const tick = f.tick();
  answer();
  await tick;
  assert.deepEqual([f.calls.length, f.done.length], [2, 1]);
});

for (const offset of [-10, 10]) {
  test('PC 날짜 차이가 ' + offset + '일이어도 서버의 오늘과 다음 때를 쓴다', async t => {
    const f = setup(t, {pc: START + offset * DAY, next: START + HOUR});
    await f.enable();
    const view = await f.view();
    assert.equal(view.next, iso(f.next));
    assert.equal(view.lastAt, iso(START));
    assert.equal(view.rows[0].found, iso(START));
    assert.equal(f.listings[0].today, '2026-12-14');
    assert.equal(f.scope.member, 'a');
    assert.equal(f.scope.product, 'bots');
    assert.deepEqual(f.calls.map(x => x.level), [3]);
    f.advance(HOUR - 1);
    await f.tick();
    assert.equal(f.calls.length, 1);
    f.advance(1);
    f.slot = '2026-12-14T10';
    f.next += HOUR;
    await f.tick();
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.done.map(x => x.result), ['ok', 'none']);
  });
}

test('닫혔을 때 여섯 시간, 실패 때 30분을 기다리고 PC 시계가 뒤로 가면 바로 다시 묻는다', async t => {
  const f = setup(t, {open: false});
  await f.tick();
  assert.deepEqual(await f.act(on), err('CLOSED'));
  assert.equal((await f.view()).open, false);
  f.advance(6 * HOUR - 1);
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.elapsed++;
  f.statusError = 'NETWORK';
  await f.tick();
  assert.equal(f.calls.length, 2);
  f.advance(HOUR / 2 - 1);
  await f.tick();
  assert.equal(f.calls.length, 2);
  f.pc++;
  f.statusError = null;
  f.open = true;
  await f.tick();
  assert.equal(f.calls.length, 3);
  f.pc += 500;
  await f.tick();
  f.pc -= 100;
  await f.tick();
  assert.equal(f.calls.length, 4);
});

test('로그인 대기가 끝난 뒤 PC 날짜를 열흘 되돌려도 바로 서버 시각을 확인한다', async t => {
  const f = setup(t, {realClock: true});
  await new Promise(resolve => setImmediate(resolve));
  f.advance(300000);
  await f.tick();
  assert.equal(f.calls.length, 1);
  f.pc -= 10 * DAY;
  await f.tick();
  assert.equal(f.calls.length, 2);
});

test('앱을 끈 사이 여러 때가 지나도 이번 한 번만 돌고 마침 알림 실패는 다시 돌지 않는다', async t => {
  const f = setup(t, {doneError: true});
  f.write({lastSlot: '2026-12-01T09'});
  await Promise.all([f.tick(), f.tick(), f.tick()]);
  await f.tick();
  f.start();
  await f.tick();
  assert.equal(f.done.length, 1);
  assert.equal(f.load().lastSlot, SLOT);
  assert.equal(f.load().work, null);
  assert.deepEqual(f.done[0], {slot: SLOT, level: 1, result: 'ok', rows: 1});
});

test('사무실에서 고른 세기를 회원 파일에 적고, 하던 회차를 멈춘 뒤 그 세기로 다시 묻는다', async t => {
  const f = setup(t, {top: 2});
  await f.tick();
  // 켜기 전에는 끝을 청해 이 계정이 쓸 수 있는 세기를 받는다
  assert.deepEqual(f.calls.map(x => x.level), [3]);
  let view = await f.view();
  assert.deepEqual([view.known, view.want, view.top, view.level], [true, null, 2, 2]);
  // 켜기 전에는 고르지 못하고 파일도 만들지 않는다
  assert.deepEqual(await f.act({type: 'level', level: 1}), err('CLOSED'));
  assert.equal(fs.existsSync(f.file), false);
  for (const level of [0, 4, '2', 1.5, null]) assert.deepEqual(await f.act({type: 'level', level}), err('VALUE'));
  assert.deepEqual(await f.act({type: 'level', level: 2, extra: 1}), err('VALUE'));
  assert.deepEqual(await f.act({type: 'level'}), err('VALUE'));
  // 켜면 동의 표에서 본 찾는 때의 세기(끝 2)로 굳는다
  assert.deepEqual(await f.act(on), ok);
  assert.equal(f.load().want, 2);
  await f.tick();
  assert.equal((await f.view()).want, 2);
  // 낮추면 적고, 쥐고 있던 상태를 버리고 고른 세기로 바로 다시 묻는다
  const asked = f.calls.length;
  assert.deepEqual(await f.act({type: 'level', level: 1}), ok);
  assert.equal(f.load().want, 1);
  await f.tick();
  assert.ok(f.calls.length > asked);
  assert.equal(f.calls.at(-1).level, 1);
  view = await f.view();
  assert.deepEqual([view.want, view.level, view.top], [1, 1, 2]);
  // 같은 값은 파일을 다시 쓰지 않는다
  const stamp = fs.statSync(f.file).mtimeMs, changed = f.changed;
  assert.deepEqual(await f.act({type: 'level', level: 1}), ok);
  assert.equal(fs.statSync(f.file).mtimeMs, stamp);
  // 끝보다 높게 골라도 적는다. 서버가 끝으로 낮춰 돌리고, 요금제가 오르면 그대로 오른다
  assert.deepEqual(await f.act({type: 'level', level: 3}), ok);
  await f.tick();
  assert.equal(f.calls.at(-1).level, 3);
  view = await f.view();
  assert.deepEqual([view.want, view.level], [3, 2]);
  assert.ok(f.changed > changed);
  // 앱을 다시 켜면 화면을 열기 전 뒤에서 도는 회차도 파일에 적힌 세기를 청한다
  f.start();
  f.calls.length = 0;
  await f.tick();
  assert.deepEqual(f.calls.map(x => x.level), [3]);
  assert.deepEqual(await f.act({type: 'level', level: 1}), ok);
  f.start();
  f.calls.length = 0;
  await f.tick();
  assert.deepEqual(f.calls.map(x => x.level), [1]);
  // 끄면 고르지 못한다. 고른 값은 남아 다시 켜도 그대로다
  assert.deepEqual(await f.act({type: 'off'}), ok);
  assert.deepEqual(await f.act({type: 'level', level: 2}), err('CLOSED'));
  assert.deepEqual(await f.act(on), ok);
  assert.equal(f.load().want, 1);
});

test('켠 뒤 화면을 다시 열지 않아도 뒤에서 묻는 상태는 동의 표에서 굳힌 세기를 청하고, 같은 세기를 다시 고르면 하던 일과 쥐고 있던 상태를 그대로 둔다(카본 검수 H4, H5)', async t => {
  const f = setup(t, {top: 2});
  await f.tick();
  // 켜기 전에 화면이 읽으면 메모리의 고른 세기가 빈 값으로 굳는다
  assert.equal((await f.view()).want, null);
  const before = f.calls.length;
  assert.deepEqual(await f.act(on), ok);
  assert.equal(f.load().want, 2);
  await f.tick();
  // 화면을 다시 열지 않은 채 다음 때가 되어 뒤에서 다시 묻는다
  f.advance(DAY);
  await f.tick();
  const after = f.calls.slice(before).map(x => x.level);
  assert.ok(after.length > 0, '다음 때에 다시 묻는다');
  assert.deepEqual([...new Set(after)], [2], '끝(3)이 아니라 굳힌 세기를 청한다');
  // 같은 세기를 다시 고르면 다시 묻지 않고 화면에 다시 읽으라고도 하지 않는다(시계는 돌리지 않고 기다리기만 한다)
  const key = await f.key();
  await settle();
  const asked = f.calls.length, changed = f.changed;
  assert.deepEqual(await f.act({type: 'level', level: 2}, key), ok);
  await settle();
  assert.equal(f.calls.length, asked);
  assert.equal(f.changed, changed);
});

test('이 판 전에 켠 계정은 처음 읽을 때 받은 도는 세기로 굳는다', async t => {
  const f = setup(t, {top: 3});
  f.write({});
  await f.tick();
  assert.deepEqual(f.calls.map(x => x.level), [3]);
  const view = await f.view();
  assert.deepEqual([view.on, view.want, view.level], [true, 3, 3]);
  assert.equal(f.load().want, 3);
});

test('화면에 보낼 기본값과 입력 검사를 지키고 저장된 번호만 연다', async t => {
  const f = setup(t);
  assert.equal(BOT_CONSENT, 1);
  const {key, ...first} = await f.view();
  assert.match(key, /^[\w-]{36}$/);
  assert.deepEqual(first, {ok: true, open: false, on: false, consent: 0, consentNow: 1, known: false, want: null, top: null,
    place: {sido: '', sigungu: ''}, ready: true, level: 1, next: '', running: false, later: '', failed: false, lastAt: '', posted: 0, rows: []});
  await f.bot.opened();
  assert.equal(fs.existsSync(f.file), false);
  for (const input of [null, [], {type: 'other'}, {...on, consent: 0}, {...on, sido: '전국'}, {...on, sigungu: 'A'},
    {...on, sigungu: '가'.repeat(21)}, {...on, extra: true}, {type: 'off', no: 'a'}, {type: 'skip', no: '../a'}]) {
    assert.deepEqual(await f.act(input), err('VALUE'));
  }
  await f.tick();
  f.canon = {identity: {brandName: '이름'}};
  assert.deepEqual(await f.act(on), err('EMPTY'));
  assert.equal((await f.view()).ready, false);
  f.canon = {essence: {products: '상품'}};
  await f.enable();
  assert.deepEqual(await f.act({type: 'source', no: 'N2'}), err('VALUE'));
  assert.equal(f.source, undefined);
  assert.deepEqual(await f.act({type: 'source', no: 'N1'}), ok);
  assert.equal(f.source, 'N1');
  f.openResult = {ok: false};
  assert.deepEqual(await f.act({type: 'source', no: 'N1'}), err('SOURCE'));
  await f.act({type: 'skip', no: 'N1'});
  assert.deepEqual((await f.view()).rows, []);
  await f.act({type: 'unskip', no: 'N1'});
  assert.equal((await f.view()).rows.length, 1);
  await f.act({type: 'off'});
  assert.deepEqual((await f.view()).rows, []);
  assert.equal(f.load().rows.length, 1);
  assert.deepEqual(f.load().seen, ['N1']);
  f.auth = {signedIn: false};
  assert.deepEqual(await f.view(), err('LOGIN'));
  assert.deepEqual(await f.act(on), err('LOGIN'));
});

test('다른 지역과 넘긴 공고를 빼고 지역을 바꾸면 같은 때에 새로 고른다', async t => {
  const f = setup(t, {rows: [{...notice(1), title: '[경북] 사업'}, notice(2), {...notice(3), agency: '경상남도'}]});
  f.write({passed: ['N2']});
  await f.tick();
  assert.deepEqual(f.reads, ['N3']);
  assert.equal(f.asks[0].rows.length, 1);
  assert.deepEqual(f.load().seen.sort(), ['N1', 'N2', 'N3']);
  await f.act({type: 'place', sido: '경북', sigungu: ''});
  await f.tick();
  assert.deepEqual(f.reads, ['N3', 'N1']);
  assert.equal(f.asks[2].rows.length, 1);
  assert.equal(f.load().rows.length, 2);
  assert.deepEqual(f.load().passed, ['N2']);
});

for (const blocked of [1, 2, 4]) {
  test('요청 ' + blocked + '번째에 대기한 뒤 앱을 다시 켜도 마친 부분을 반복하지 않는다', async t => {
    const f = setup(t, {rows: notices(121)});
    const until = START + HOUR;
    f.ask = input => {
      if (f.asks.length === blocked) return later(until);
      if (input.job === 'n2') return fit();
      return picks(1, 2);
    };
    await f.enable();
    assert.equal(f.load().later, iso(until));
    assert.equal((await f.view()).later, iso(until));
    assert.equal(f.done[0].result, 'later');
    assert.equal(f.load().work.reads, blocked === 4 ? 1 : 0);
    if (blocked === 2) {
      assert.deepEqual(f.load().queue.map(row => row.no), ['N1', 'N2']);
      assert.equal(f.load().seen.length, 58);
    }
    f.advance(HOUR - 1);
    f.start();
    await f.tick();
    assert.equal(f.asks.length, blocked);
    f.advance(1);
    await f.tick();
    const p = f.load();
    assert.deepEqual(p.rows.map(x => x.no).sort(), ['N1', 'N2', 'N61', 'N62']);
    assert.equal(p.work, null);
    assert.equal(p.later, '');
    assert.equal(p.more, true);
    assert.equal(p.seen.length, 120);
    assert.ok(!p.seen.includes('N121'));
    assert.equal(f.asks.length, 7);
    assert.equal(f.done.at(-1).rows, 4);
    // 사무실 일지가 말하는 수: 그 회차가 새로 올린 공고 수를 파일과 화면 판에 남긴다(Fable 검수 F3)
    assert.equal(p.lastPosted, 4);
    assert.equal((await f.view()).posted, 4);
    assert.equal((await f.view()).later, '');
    assert.deepEqual(f.asks.filter(x => x.job === 'n1').map(x => x.rows.length), blocked === 4 ? [60, 60] : [60, 60, 60]);
    assert.equal(f.asks.filter(x => x.job === 'n2' && x.doc.startsWith('사업1\n')).length, 1);
  });
}

test('범위 밖 번호와 중복을 버리고 두 묶음에서 우선순위가 높은 네 건을 읽는다', async t => {
  const f = setup(t, {rows: notices(125)});
  f.ask = input => {
    if (input.job === 'n2') return fit();
    if (f.asks.length > 1) return picks(2, 3, 4, 4, 61);
    return {ok: true, answer: {picks: [{n: 1, sure: 'maybe'}, {n: 0}, {n: 1.5}, {n: '2'}, {n: 61},
      {n: 3, sure: 'yes'}, {n: 3, sure: 'maybe'}, {n: 4, sure: 'maybe'}]}};
  };
  await f.enable();
  assert.deepEqual(f.reads, ['N3', 'N62', 'N63', 'N64']);
  assert.deepEqual(f.asks.slice(0, 2).map(req => req.rows.length), [60, 60]);
  assert.equal(f.load().seen.length, 118);
  assert.deepEqual(f.load().queue.map(x => [x.no, x.sure]), [['N1', 'maybe'], ['N4', 'maybe']]);
  assert.equal(f.load().rows.length, 4);
});

test('월요일 새 때에는 새 공고를 먼저 고른 뒤 밀린 원문부터 읽고 남은 후보는 넘긴다', async t => {
  const f = setup(t, {rows: notices(3), next: START + 7 * DAY});
  f.ask = input => input.job === 'n1' ? picks(1, 2, 3) : later(f.next);
  await f.enable();
  f.advance(7 * DAY);
  f.slot = '2026-12-21T09';
  f.next += 7 * DAY;
  f.rows = notices(6);
  f.ask = input => input.job === 'n1' ? picks(1, 2, 3) : fit();
  await f.tick();
  assert.deepEqual(f.reads, ['N1', 'N1', 'N2', 'N3', 'N4']);
  assert.deepEqual(f.asks.slice(2).map(x => x.job), ['n1', 'n2', 'n2', 'n2', 'n2']);
  assert.deepEqual(f.load().queue.map(x => x.no), ['N5', 'N6']);
  assert.equal(f.done.at(-1).slot, f.slot);
  assert.equal(f.done.at(-1).rows, 4);
});

test('내려간 공고는 읽은 것으로 치고, 꼴이 바뀐 원문은 다른 공고를 읽어 낸 시도에서만 그 공고에 세어 세 번째에 내려놓는다', async t => {
  const f = setup(t, {rows: notices(4)});
  f.ask = input => input.job === 'n1' ? picks(...input.rows.map((_, i) => i + 1)) : fit();
  f.body = no => no === 'N1' ? err('GONE') : no === 'N2' ? err('FORMAT') : {ok: true, text: '본문'};
  await f.enable();
  let p = f.load();
  assert.deepEqual(f.reads, ['N1', 'N2', 'N3', 'N4']);
  assert.deepEqual([p.work, p.failed, p.lastSlot, f.done[0].result, f.done[0].rows], [null, false, SLOT, 'ok', 2]);
  assert.ok(p.seen.includes('N1'), '내려간 공고는 본 것으로 적는다');
  assert.ok(!p.seen.includes('N2'), '꼴이 바뀐 공고는 본 것으로 적지 않는다');
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N2', 1]]);
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N3', 'N4']);
  assert.equal((await f.view()).later, '');
  for (const [n, slot] of [[5, '2026-12-15T09'], [6, '2026-12-16T09']]) {
    f.rows = [...f.rows, notice(n)];
    f.advance(DAY);
    f.slot = slot;
    await f.tick();
  }
  p = f.load();
  assert.deepEqual(f.reads.slice(4), ['N5', 'N2', 'N6', 'N2'], '새 후보를 먼저 읽고 실패한 공고는 뒤에 읽는다');
  assert.deepEqual(p.queue, []);
  assert.ok(p.seen.includes('N2'), '세 번 센 공고는 내려놓고 다시 고르지 않는다');
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N3', 'N4', 'N5', 'N6']);
  assert.deepEqual([p.failed, f.done.at(-1).result], [false, 'ok']);
});

test('한 공고가 거듭 실패해도 새로 고르기와 다른 후보를 막지 않고, 다른 공고를 읽어 낸 시도에서 세 번째면 내려놓는다', async t => {
  const f = setup(t, {rows: notices(2)});
  f.write({lastSlot: '2026-12-07T09', queue: [{...notice(9), sure: 'yes', fails: 1}]});
  f.body = no => no === 'N9' ? {ok: false, code: 'SOURCE'} : {ok: true, text: '본문'};
  f.ask = input => input.job === 'n1' ? picks(...input.rows.map((_, i) => i + 1)) : fit();
  await f.tick();
  let p = f.load();
  assert.deepEqual(f.asks.map(x => x.job), ['n1', 'n2', 'n2'], '막힌 공고가 남아 있어도 새 공고를 먼저 고른다');
  assert.deepEqual(f.reads, ['N1', 'N2', 'N9'], '실패한 적 있는 공고보다 새 후보를 먼저 읽는다');
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N9', 2]]);
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N1', 'N2']);
  assert.deepEqual([p.failed, f.done.at(-1).result], [false, 'ok']);
  f.rows = [...f.rows, notice(3)];
  f.advance(DAY);
  f.slot = '2026-12-15T09';
  await f.tick();
  p = f.load();
  assert.deepEqual(f.reads.slice(3), ['N3', 'N9']);
  assert.ok(p.seen.includes('N9'));
  assert.deepEqual([p.queue.length, p.failed, f.done.at(-1).result], [0, false, 'ok']);
});

test('통신이나 모델이 함께 멈추면 어느 공고에도 세지 않고, 세 번째 시도에서 그 회차를 실패로 마친 뒤 다음 때에 모두 읽는다', async t => {
  const f = setup(t, {rows: notices(3)});
  f.ask = input => { if (input.job === 'n1') return picks(1, 2, 3); throw fail(f.asks.length % 2 ? 'PROVIDER' : 'NETWORK'); };
  await f.enable();
  assert.deepEqual(f.reads, ['N1', 'N2'], '둘이 잇달아 실패하면 더 부르지 않는다');
  assert.equal(f.load().work.tries, 1);
  f.advance(HOUR / 2);
  await f.tick();
  assert.deepEqual(f.reads.slice(2), ['N3', 'N1'], '실패한 공고는 뒤로 돌려 다른 후보부터 읽는다');
  f.advance(HOUR / 2);
  await f.tick();
  let p = f.load();
  assert.deepEqual([p.failed, p.work, p.lastSlot, f.done[0].result], [true, null, SLOT, 'failed']);
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N1', 0], ['N2', 0], ['N3', 0]], '장애로 본 실패는 어느 공고에도 세지 않는다');
  assert.ok(!p.seen.some(no => ['N1', 'N2', 'N3'].includes(no)));
  const asked = f.asks.length;
  await f.tick();
  assert.equal(f.asks.length, asked, '마친 때에는 다시 돌지 않는다');
  f.advance(DAY);
  f.slot = '2026-12-15T09';
  f.ask = input => input.job === 'n1' ? picks() : fit();
  await f.tick();
  p = f.load();
  assert.equal(p.failed, false);
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N1', 'N2', 'N3']);
  assert.equal(f.done.at(-1).rows, 3);
});

test('후보가 하나뿐일 때 서버가 거듭 실패해도 그 공고를 내려놓지 않고 다음 때에 읽는다', async t => {
  const f = setup(t, {rows: notices(1)});
  let down = true;
  f.ask = input => { if (input.job === 'n1') return picks(1); if (down) throw fail('PROVIDER'); return fit(); };
  await f.enable();
  for (let i = 0; i < 2; i++) {
    f.advance(HOUR / 2);
    await f.tick();
  }
  let p = f.load();
  assert.deepEqual(f.reads, ['N1', 'N1', 'N1']);
  assert.deepEqual([p.failed, f.done.at(-1).result], [true, 'failed']);
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N1', 0]]);
  assert.ok(!p.seen.includes('N1'), '원문을 한 번도 읽지 못한 후보를 잃지 않는다');
  down = false;
  f.advance(DAY);
  f.slot = '2026-12-15T09';
  await f.tick();
  p = f.load();
  assert.deepEqual(p.rows.map(x => x.no), ['N1']);
  assert.deepEqual([p.failed, p.queue.length], [false, 0]);
});

test('확실하다고 고른 공고 둘이 거듭 실패해도 아마인 후보를 막지 않는다', async t => {
  const f = setup(t, {rows: notices(4)});
  const sure = ['yes', 'yes', 'maybe', 'maybe'];
  f.ask = input => input.job === 'n1' ? {ok: true, answer: {picks: sure.map((value, i) => ({n: i + 1, sure: value}))}} : fit();
  f.body = no => ['N1', 'N2'].includes(no) ? err('FORMAT') : {ok: true, text: '본문'};
  await f.enable();
  assert.deepEqual(f.reads, ['N1', 'N2']);
  assert.equal(f.load().work.tries, 1);
  f.advance(HOUR / 2);
  await f.tick();
  const p = f.load();
  assert.deepEqual(f.reads.slice(2), ['N3', 'N4', 'N1', 'N2'], '거듭 실패한 확실 후보보다 아마인 후보를 먼저 읽는다');
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N3', 'N4']);
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N1', 1], ['N2', 1]]);
  assert.deepEqual([p.failed, f.done.at(-1).result], [false, 'ok']);
});

test('실패한 원문도 연 횟수에 세어 한 회차에 여섯 번을 넘겨 열지 않는다', async t => {
  const f = setup(t, {rows: notices(8)});
  f.ask = input => input.job === 'n1' ? picks(...input.rows.map((_, i) => i + 1)) : fit();
  f.body = no => Number(no.slice(1)) % 2 ? err('FORMAT') : {ok: true, text: '본문'};
  await f.enable();
  const p = f.load();
  assert.deepEqual(f.reads, ['N1', 'N2', 'N3', 'N4', 'N5', 'N6']);
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N2', 'N4', 'N6']);
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [false, null, 'ok']);
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N7', 0], ['N8', 0], ['N1', 1], ['N3', 1], ['N5', 1]]);
});

test('원문을 읽은 뒤 판정이 거듭 실패하면 다시 할 때도 남은 횟수만 열고, 다 쓰면 그 회차를 실패로 마친다', async t => {
  const f = setup(t, {rows: notices(8)});
  f.ask = input => { if (input.job === 'n1') return picks(...input.rows.map((_, i) => i + 1)); throw fail('PROVIDER'); };
  await f.enable();
  for (let i = 0; i < 4; i++) {
    f.advance(HOUR / 2);
    await f.tick();
  }
  const p = f.load();
  assert.equal(f.reads.length, 6, '세 번 시도해 여섯 번 열고 그친다');
  assert.equal(f.asks.filter(x => x.job === 'n2').length, 6);
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [true, null, 'failed']);
  assert.ok(p.queue.every(x => x.fails === 0), '장애로 본 실패는 어느 공고에도 세지 않는다');
});

test('서버가 받지 않은 공고가 잇달아도 그 공고만 건너뛰고 같은 시도에서 아마인 후보를 읽는다', async t => {
  const f = setup(t, {rows: notices(4)});
  const sure = ['yes', 'yes', 'maybe', 'maybe'];
  f.ask = input => {
    if (input.job === 'n1') return {ok: true, answer: {picks: sure.map((value, i) => ({n: i + 1, sure: value}))}};
    if (/^사업[12]\n/.test(input.doc)) throw fail('INPUT');
    return fit();
  };
  await f.enable();
  const p = f.load();
  assert.deepEqual(f.reads, ['N1', 'N2', 'N3', 'N4']);
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N3', 'N4']);
  assert.deepEqual(p.queue.map(x => [x.no, x.fails]), [['N1', 1], ['N2', 1]], '다른 공고를 판정해 낸 시도라 받지 않은 공고에 센다');
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [false, null, 'ok']);
});

test('원문을 연 뒤 판정이 상한에 걸려도 그 원문을 연 횟수에 세어, 이어 할 때 여섯 번을 넘겨 열지 않는다', async t => {
  const f = setup(t, {rows: notices(8)});
  let judged = 0;
  f.ask = input => {
    if (input.job === 'n1') return picks(...input.rows.map((_, i) => i + 1));
    judged++;
    if (judged <= 2) throw fail('PROVIDER');
    return judged === 6 ? later(START + 3 * HOUR) : fit();
  };
  await f.enable();
  f.advance(HOUR / 2);
  await f.tick();
  assert.equal(f.load().later, iso(START + 3 * HOUR));
  assert.equal(f.reads.length, 6);
  f.advance(3 * HOUR);
  await f.tick();
  const p = f.load();
  assert.equal(f.reads.length, 6, '상한 뒤 이어 할 때 이미 연 여섯째 원문을 다시 열지 않는다');
  assert.equal(judged, 6);
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [false, null, 'ok']);
  assert.ok(p.queue.some(x => x.no === 'N6'), '판정하지 못한 공고는 다음 회차 후보로 남는다');
});

test('내려간 공고는 판정한 것으로 세지 않아, 나머지 판정이 모두 실패한 회차는 실패로 마친다', async t => {
  const f = setup(t, {rows: notices(6)});
  f.ask = input => { if (input.job === 'n1') return picks(...input.rows.map((_, i) => i + 1)); throw fail('PROVIDER'); };
  f.body = no => no === 'N1' ? err('GONE') : {ok: true, text: '본문'};
  await f.enable();
  for (let i = 0; i < 3; i++) {
    f.advance(HOUR / 2);
    await f.tick();
  }
  const p = f.load();
  assert.equal(f.reads.length, 6);
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [true, null, 'failed']);
});

for (const code of ['INPUT', 'PROVIDER']) {
  test('판정이 ' + code + '로만 실패하다 상한에 걸린 회차는 이어 한 뒤 판정 없이 마치면 실패로 적는다', async t => {
    const f = setup(t, {rows: notices(8)});
    let judged = 0;
    f.ask = input => {
      if (input.job === 'n1') return picks(...input.rows.map((_, i) => i + 1));
      judged++;
      if (judged <= 5) throw fail(code);
      return judged === 6 ? later(START + 3 * HOUR) : fit();
    };
    await f.enable();
    for (let i = 0; i < 3 && !f.load().later; i++) {
      f.advance(HOUR / 2);
      await f.tick();
    }
    assert.ok(f.load().later, '여섯째 판정에서 상한에 걸린다');
    f.advance(3 * HOUR);
    await f.tick();
    const p = f.load();
    assert.equal(f.reads.length, 6);
    assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [true, null, 'failed']);
  });
}

test('판정을 해낸 회차는 상한 뒤 남은 공고가 거듭 실패해도 실패로 적지 않는다', async t => {
  const f = setup(t, {rows: notices(2)});
  let judged = 0;
  f.ask = input => {
    if (input.job === 'n1') return picks(1, 2);
    judged++;
    if (judged === 1) return fit();
    if (judged === 2) return later(START + 3 * HOUR);
    throw fail('PROVIDER');
  };
  await f.enable();
  assert.equal(f.load().later, iso(START + 3 * HOUR));
  f.advance(3 * HOUR);
  await f.tick();
  for (let i = 0; i < 2; i++) {
    f.advance(HOUR / 2);
    await f.tick();
  }
  const p = f.load();
  assert.deepEqual(p.rows.map(x => x.no), ['N1']);
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [false, null, 'ok']);
});

test('내려간 공고뿐인 회차는 실패가 아니다', async t => {
  const f = setup(t, {rows: notices(2)});
  f.ask = input => input.job === 'n1' ? picks(1, 2) : fit();
  f.body = () => err('GONE');
  await f.enable();
  const p = f.load();
  assert.deepEqual(f.reads, ['N1', 'N2']);
  assert.deepEqual([p.failed, p.work, f.done.at(-1).result], [false, null, 'none']);
});

test('상태 묻기가 잠깐 실패한 동안에는 밀린 회차를 잇지 않고, 상태를 받은 뒤에 잇는다', async t => {
  const f = setup(t, {rows: notices(2)});
  f.ask = input => { if (input.job === 'n1') return picks(1, 2); throw fail('PROVIDER'); };
  await f.enable();
  assert.equal(f.load().work.tries, 1);
  f.ask = input => input.job === 'n1' ? picks() : fit();
  f.advance(6 * HOUR);
  f.statusError = 'NETWORK';
  const reads = f.reads.length;
  await f.tick();
  assert.equal(f.reads.length, reads, '상태를 확인하지 못한 채 회차를 잇지 않는다');
  assert.equal(f.load().work.tries, 1, '인터넷이 없는 동안 시도 횟수를 깎지 않는다');
  assert.equal((await f.view()).open, true);
  f.advance(HOUR / 2);
  f.statusError = null;
  await f.tick();
  const p = f.load();
  assert.deepEqual(p.rows.map(x => x.no).sort(), ['N1', 'N2']);
  assert.deepEqual([p.failed, p.work], [false, null]);
});

test('목록을 못 읽으면 30분 뒤 다시 묻고 잘못된 입력이면 그때를 마친다', async t => {
  const f = setup(t);
  f.fresh = () => err('SOURCE');
  await f.enable();
  assert.equal(f.load().work.until, iso(START + HOUR / 2));
  f.advance(HOUR / 2);
  f.fresh = null;
  f.ask = () => { throw fail('INPUT'); };
  await f.tick();
  assert.equal(f.load().failed, true);
  assert.equal(f.done.at(-1).result, 'failed');
});

test('지난 때라는 답이 오면 새 때를 물어 대기 중인 공고를 먼저 읽는다', async t => {
  const f = setup(t);
  f.ask = input => {
    if (input.job === 'n1') return picks(1);
    if (input.slot === SLOT) { f.slot = '2026-12-14T10'; throw fail('STALE'); }
    return fit();
  };
  await f.enable();
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.asks.map(x => x.slot), [SLOT, SLOT, f.slot]);
  assert.deepEqual(f.reads, ['N1', 'N1']);
  assert.equal(f.load().lastSlot, f.slot);
});

test('회차 중 닫히면 여섯 시간 동안 다시 부르지 않는다', async t => {
  const f = setup(t);
  f.ask = () => { throw fail('CLOSED'); };
  await f.enable();
  assert.equal((await f.view()).open, false);
  f.advance(6 * HOUR - 1);
  await f.tick();
  assert.equal(f.asks.length, 1);
  assert.equal(f.calls.length, 1);
  f.advance(1);
  f.ask = null;
  await f.tick();
  assert.equal(f.done.length, 1);
});

for (const code of ['LOGIN', 'AUTH_CHANGED', 'CANCELLED']) {
  test('첫 요청이 ' + code + '이면 파일에 시작 기록을 남기지 않는다', async t => {
    const f = setup(t);
    f.write({lastSlot: '2026-12-07T09', failed: true});
    const before = fs.readFileSync(f.file);
    f.ask = () => { throw fail(code); };
    await f.tick();
    assert.deepEqual(fs.readFileSync(f.file), before);
    assert.equal(f.done.length, 0);
  });
}

function hold(f) {
  const waiting = Promise.withResolvers(), finish = Promise.withResolvers();
  f.ask = (input, opts) => {
    if (input.job === 'n1') return picks(1, 2);
    waiting.resolve(opts);
    return finish.promise;
  };
  return {waiting: waiting.promise, release: () => finish.resolve(fit())};
}

test('원문 답을 기다리는 중 넘긴 번호가 남고 같은 회차가 겹치지 않는다', async t => {
  const f = setup(t, {rows: notices(2)});
  const h = hold(f);
  await f.tick();
  assert.deepEqual(await f.act(on), ok);
  await h.waiting;
  assert.equal((await f.view()).running, true);
  const pending = f.tick();
  await Promise.all([f.act({type: 'skip', no: 'N1'}), f.act({type: 'skip', no: 'N2'})]);
  h.release();
  await pending;
  assert.deepEqual(f.load().passed.sort(), ['N1', 'N2']);
  assert.deepEqual((await f.view()).rows, []);
  assert.equal(f.done.length, 1);
  assert.deepEqual(f.reads, ['N1']);
});

test('끄기는 답을 기다리지 않고 자료와 대기열을 구분해 정리한다', async t => {
  const f = setup(t, {rows: notices(2)});
  f.write({rows: [saved(5)], seen: ['N5'], passed: ['N6']});
  const h = hold(f), pending = f.tick();
  const opts = await h.waiting;
  assert.deepEqual(await f.act({type: 'off'}), ok);
  assert.equal(opts.signal.aborted, true);
  h.release();
  await pending;
  const p = f.load();
  assert.equal(p.on, false);
  assert.deepEqual(p.queue, []);
  assert.equal(p.work, null);
  assert.deepEqual(p.seen, ['N5']);
  assert.deepEqual(p.passed, ['N6']);
  assert.equal(p.rows[0].no, 'N5');
  assert.equal(f.done.length, 0);
});

for (const id of [null, 'b', 'a']) {
  test('처리 중 ' + (!id ? '로그아웃' : id === 'a' ? '다시 로그인' : '계정 변경') + ' 뒤 앞선 답이 저장되지 않는다', async t => {
    const f = setup(t);
    f.write({rows: [saved(2)]});
    const h = hold(f), pending = f.tick();
    const opts = await h.waiting;
    const before = fs.readFileSync(f.file);
    f.auth = id ? login(id, 2) : {signedIn: false};
    f.bot.accountChanged();
    assert.equal(opts.signal.aborted, true);
    assert.equal(opts.guard(), false);
    h.release();
    await pending;
    assert.deepEqual(fs.readFileSync(f.file), before);
    assert.equal(f.done.length, 0);
    const view = await f.view();
    if (id) {
      assert.equal(view.open, false);
      assert.equal(view.running, false);
      assert.equal(view.next, '');
      assert.equal(view.rows.length, id === 'a' ? 1 : 0);
    } else assert.deepEqual(view, err('LOGIN'));
  });
}

test('무료 계정은 30일이 넘으면 쉬고 창을 다시 열면 바로 돌며 날마다 한 번만 적는다', async t => {
  const f = setup(t);
  f.write({opened: iso(START - 30 * DAY - 1)});
  await f.tick();
  assert.equal(f.listings.length, 0);
  await f.bot.opened();
  await f.tick();
  assert.equal(f.done.length, 1);
  assert.equal(f.load().opened, iso(START));
  f.advance(HOUR);
  await f.bot.opened();
  assert.equal(f.load().opened, iso(START));
  f.advance(DAY);
  await f.bot.opened();
  assert.equal(f.load().opened, iso(f.time));
});

test('서버 시각을 받기 전에 열린 창은 로그인 확인 뒤에 그 시각으로 기록한다', async t => {
  const f = setup(t, {pc: START + 10 * DAY});
  f.write({opened: iso(START - 40 * DAY)});
  await f.bot.opened();
  assert.equal(f.calls.length, 0);
  await f.tick();
  assert.equal(f.load().opened, iso(START));
  assert.equal(f.done.length, 1);
});

test('동의가 오래되면 멈추고 지났거나 넘긴 줄은 가린다', async t => {
  const f = setup(t);
  f.write({consent: 0, rows: [saved(4), {...saved(2), deadline: '2026-12-13'},
    {...saved(1), deadline: '2026-12-14'}, saved(3)], passed: ['N3']});
  await f.tick();
  assert.equal(f.asks.length, 0);
  assert.deepEqual((await f.view()).rows.map(x => x.no), ['N1', 'N4']);
  f.advance(DAY);
  assert.deepEqual((await f.view()).rows.map(x => x.no), ['N4']);
  assert.equal((await f.view()).next, '');
});

function longPlan() {
  const note = '가'.repeat(120);
  const rows = notices(30).map((row, i) => ({...saved(i + 1), no: row.no.padStart(60, 'n'), title: note, period: note, agency: note,
    gain: note, why: note, check: note, ready: note, name: '가'.repeat(40)}));
  const names = (n, prefix) => Array.from({length: n}, (_, i) => prefix + String(i).padStart(59, '0'));
  return {rows, seen: names(400, 'a'), passed: names(200, 'b')};
}

test('긴 줄 서른 개와 번호 육백 개를 실제로 쓰고 다시 읽는다', async t => {
  const f = setup(t);
  f.write(longPlan());
  assert.deepEqual(await f.act({type: 'skip', no: 'N80'}), ok);
  assert.ok(fs.statSync(f.file).size <= 256 * 1024);
  f.start();
  assert.equal((await f.view()).rows.length, 30);
  assert.equal(f.load().seen.length, 400);
  assert.equal(f.load().passed.length, 200);
  assert.equal(f.load().rows[0].gain.length, 120);
});

test('대기 후보가 길어지면 후보부터 덜어 올린 줄과 넘긴 번호를 지키고, 읽지 못한 후보는 다음 회차에 먼저 읽는다', async t => {
  const long = '가'.repeat(250), q = no => no.padStart(60, 'q');
  const f = setup(t, {rows: notices(61).map(row => ({...row, no: q(row.no), title: long, period: long, agency: long}))});
  f.write(longPlan());
  f.ask = () => f.asks.length === 1 ? picks(...Array.from({length: 60}, (_, i) => i + 1)) : later(START + HOUR);
  await f.tick();
  const before = f.load();
  assert.ok(fs.statSync(f.file).size <= 256 * 1024);
  assert.ok(before.queue.length < 60 && before.queue.length > 40, String(before.queue.length));
  assert.deepEqual([before.rows.length, before.passed.length, before.seen.length], [30, 200, 400]);
  assert.equal(before.rows[0].no, 'N1'.padStart(60, 'n'));
  assert.deepEqual(before.queue.slice(0, 4).map(x => x.no), ['N1', 'N2', 'N3', 'N4'].map(q));
  f.start();
  assert.equal((await f.view()).rows.length, 30);
  f.ask = input => input.job === 'n1' ? picks() : fit();
  f.advance(HOUR);
  await f.tick();
  const after = f.load();
  assert.deepEqual(f.reads, before.queue.slice(0, 4).map(x => x.no));
  assert.equal(f.done.at(-1).rows, 4);
  assert.deepEqual(after.queue.map(x => x.no), before.queue.slice(4).map(x => x.no), '읽지 못한 후보는 그대로 남는다');
  assert.deepEqual([after.rows.length, after.passed.length], [30, 200]);
  f.advance(DAY);
  f.slot = '2026-12-15T09';
  f.next += DAY;
  await f.tick();
  assert.deepEqual(f.reads.slice(4), before.queue.slice(4, 8).map(x => x.no), '다음 회차는 남은 후보부터 읽는다');
});

test('깨졌거나 너무 큰 파일은 앞서 둔 것을 덮지 않고 따로 두며 꺼진 상태로 다시 만든다', async t => {
  const f = setup(t);
  fs.mkdirSync(f.root);
  const base = path.basename(f.file, '.json');
  const kept = () => fs.readdirSync(f.root).filter(name => name.startsWith(base + '.') && name.endsWith('.broken.json'))
    .map(name => fs.readFileSync(path.join(f.root, name), 'utf8')).sort();
  const texts = ['{', ' '.repeat(256 * 1024) + '{}'];
  for (const text of texts) {
    fs.writeFileSync(f.file, text);
    const view = await f.view();
    assert.equal(view.ok, true);
    assert.equal(view.on, false);
    assert.equal(f.load().on, false);
  }
  assert.deepEqual(kept(), [...texts].sort(), '두 번째로 깨져도 첫 보관본이 남는다');
});

test('잘못된 칸은 비우고 저장 폴더가 파일이면 저장 오류를 돌려준다', async t => {
  const f = setup(t);
  f.write({on: 'true', consent: '1', work: {slot: 1}, seen: {}, rows: [null, {no: '../'}], lastAt: 'X', passed: [0]});
  const view = await f.view();
  assert.equal(view.on, false);
  assert.equal(view.consent, 0);
  assert.equal(view.lastAt, '');
  assert.deepEqual(view.rows, []);
  fs.unlinkSync(f.file);
  fs.rmdirSync(f.root);
  fs.writeFileSync(f.root, 'x');
  assert.deepEqual(await f.view(), err('STORAGE'));
  assert.deepEqual(await f.act({type: 'off'}), err('STORAGE'));
});

test('가짜 페이지와 회사 서버를 거쳐 목록의 원래 번호로 열고 회원 파일에는 결과만 남긴다', async t => {
  const no = 'PBLN_000000000000024', calls = [], urls = [];
  const pages = new Map([
    [LIST, '<tbody><tr><td>1</td><td>분야</td><td><a href="/sii/siia/selectSIIA200Detail.do?pblancId=' +
      no + '">[경남] 창업 지원</a></td><td>2026-12-14까지</td><td>경상남도</td><td></td><td></td><td></td></tr></tbody>'],
    [LIST + '&cpage=2', '<tbody><tr><td colspan="8">공고가 없습니다</td></tr></tbody>'],
    [detail(no), '<h2>사업개요</h2><p>세부 안내 ' + '내용'.repeat(30) + '</p>※ 본 지원사업'],
  ]);
  const reader = createNoticeReader({fetcher: {read(url) {
    urls.push(url);
    return {status: 'ok', finalUrl: url, text: pages.get(url)};
  }}});
  const server = createWorkServer({getAccessToken: () => 'test', fetcher(url, init) {
    const input = JSON.parse(init.body);
    calls.push(input);
    const data = input.op === 'status' ? {open: true, plan: 'free', top: 1, level: 1, slot: SLOT, run: null,
      now: '2026-12-14T10:00:00+09:00', next: '2026-12-21T10:00:00+09:00'} :
      input.job === 'n1' ? picks(1) : input.job === 'n2' ? fit() : {};
    return new Response(JSON.stringify({version: 1, ...data}));
  }});
  const f = setup(t, {server, reader});
  await f.enable();
  assert.deepEqual(urls, [...pages.keys()]);
  assert.deepEqual(calls.map(x => x.job || x.op), ['status', 'n1', 'n2', 'done']);
  assert.deepEqual(calls[1].rows, ['[경남] 창업 지원 | 경상남도 | 2026-12-14까지']);
  assert.ok(calls[2].doc.includes('세부 안내'));
  assert.equal(calls[3].rows, 1);
  const view = await f.view();
  assert.equal(view.next, iso(START + 7 * DAY));
  assert.equal(view.rows[0].no, no);
  assert.equal(view.rows[0].deadline, '2026-12-14');
  assert.deepEqual(await f.act({type: 'source', no}), ok);
  assert.equal(f.source, no);
  assert.doesNotMatch(fs.readFileSync(f.file, 'utf8'), /세부 안내|하는 일|verdict|picks/);
});

test('회원 삭제는 깨진 파일까지 지우고 다른 회원과 삭제 뒤 늦게 온 답을 분리한다', async t => {
  const f = setup(t);
  f.write({});
  const broken = f.file.replace('.json', '.broken.json'), other = memberFile(f.root, 'b');
  const stamped = f.file.replace('.json', '.1765000000000-ab12cd34.broken.json');
  fs.writeFileSync(broken, '{');
  fs.writeFileSync(stamped, '{');
  fs.writeFileSync(other, '{}');
  const h = hold(f), pending = f.tick();
  await h.waiting;
  const wipe = createDataWipe({userData: f.userData});
  const result = await wipe.storedOnly({member: 'a', product: 'bots'});
  h.release();
  await pending;
  assert.equal(result.ok, true);
  assert.equal(fs.existsSync(broken), false);
  assert.equal(fs.existsSync(stamped), false);
  assert.equal(fs.existsSync(f.file), false);
  assert.equal(fs.existsSync(other), true);
  assert.equal(f.done.length, 0);
});

test('다른 로그인의 판에서 만든 부탁은 지금 계정에 적지 않는다', async t => {
  const f = setup(t);
  await f.enable();
  const old = await f.key();
  assert.deepEqual(await f.bot.act({type: 'off'}), err('AUTH_CHANGED'), '열쇠가 없으면 적지 않는다');
  assert.deepEqual(await f.act({type: 'off'}, 'x'.repeat(36)), err('AUTH_CHANGED'));
  assert.equal(f.load().on, true);
  // 계정이 바뀐 뒤 앞 계정 화면의 부탁이 닿아도 새 계정의 자리를 건드리지 않는다
  f.auth = login('b', 2);
  f.bot.accountChanged();
  const other = memberFile(f.root, 'b');
  fs.writeFileSync(other, JSON.stringify({v: 1, place, bots: {plan: {on: true, consent: 1, opened: iso(START), lastSlot: SLOT}}}));
  const before = fs.readFileSync(other);
  for (const input of [{type: 'off'}, {type: 'place', sido: '서울', sigungu: ''}, on, {type: 'skip', no: 'N1'}]) {
    assert.deepEqual(await f.act(input, old), err('AUTH_CHANGED'), input.type);
  }
  assert.deepEqual(fs.readFileSync(other), before);
  // 같은 계정이 다시 로그인해도 앞 판의 열쇠는 쓰지 않는다
  f.auth = login('a', 3);
  f.bot.accountChanged();
  assert.deepEqual(await f.act({type: 'off'}, old), err('AUTH_CHANGED'));
  assert.deepEqual(await f.act({type: 'off'}), ok);
  assert.equal(f.load().on, false);
});

test('켜기가 가게 정보를 읽는 사이 온 끄기는 켜기를 무르고 가게 정보를 보내지 않는다', async t => {
  const f = setup(t);
  await f.tick();
  const key = await f.key();
  const gate = Promise.withResolvers();
  f.canonGate = gate.promise;
  const turningOn = f.act(on, key);
  await settle();
  const turningOff = f.act({type: 'off'}, key);
  await settle();
  f.canonGate = null;
  gate.resolve();
  assert.deepEqual(await turningOff, ok);
  assert.deepEqual(await turningOn, err('CANCELLED'));
  await settle();
  await f.tick();
  assert.equal(f.load().on, false);
  assert.deepEqual([f.asks.length, f.listings.length], [0, 0]);
  assert.deepEqual(await f.act(on), ok, '끈 뒤에 다시 켜면 그때는 돈다');
  await f.tick();
  assert.equal(f.done.length, 1);
});

test('같은 곳을 다시 저장하면 마친 때와 기록을 그대로 두고 다시 돌지 않는다', async t => {
  const f = setup(t, {rows: notices(2)});
  f.ask = input => input.job === 'n1' ? picks(1) : fit();
  await f.enable();
  const before = fs.readFileSync(f.file, 'utf8'), was = f.load(), asks = f.asks.length;
  for (const sigungu of [place.sigungu, place.sigungu + ' ']) {
    assert.deepEqual(await f.act({type: 'place', sido: place.sido, sigungu}), ok);
    await f.tick();
    assert.equal(fs.readFileSync(f.file, 'utf8'), before, JSON.stringify(sigungu));
  }
  assert.deepEqual(await f.act(on), ok, '이미 켠 것을 다시 켜도 기록을 비우지 않는다');
  await f.tick();
  const p = f.load();
  assert.equal(f.asks.length, asks);
  assert.deepEqual([p.lastSlot, p.seen, p.rows, p.queue], [was.lastSlot, was.seen, was.rows, was.queue]);
});

test('상한으로 받은 다시 할 때는 새 회차가 와도 그때까지 묻지 않는다', async t => {
  const f = setup(t, {rows: notices(2), next: START + HOUR});
  const until = START + 3 * HOUR;
  f.ask = input => input.job === 'n1' ? later(until) : fit();
  await f.enable();
  assert.equal(f.load().later, iso(until));
  assert.equal((await f.view()).later, iso(until));
  const asks = f.asks.length;
  f.advance(HOUR);
  f.slot = '2026-12-14T10';
  f.next = START + 2 * HOUR;
  await f.tick();
  assert.equal(f.calls.length, 2, '새 회차를 물었다');
  assert.equal(f.asks.length, asks, '그래도 상한 때까지는 묻지 않는다');
  f.advance(2 * HOUR);
  f.slot = '2026-12-14T12';
  f.next = START + 4 * HOUR;
  f.ask = input => input.job === 'n1' ? picks(1) : fit();
  await f.tick();
  assert.ok(f.asks.length > asks);
  assert.deepEqual([f.load().later, f.load().lastSlot], ['', '2026-12-14T12']);
  assert.equal((await f.view()).later, '');
});

test('파일에 다음 주보다 먼 다시 할 때가 적혀 있으면 믿지 않고 돈다', async t => {
  const f = setup(t);
  f.write({later: iso(START + 30 * DAY)});
  await f.tick();
  assert.equal(f.done.length, 1);
  assert.equal(f.load().later, '');
});

test('창을 열어 날짜를 적어도 회차는 로그인이 5분 이어진 뒤에 시계가 시작한다', async t => {
  const f = setup(t, {realClock: true});
  f.write({opened: iso(START - DAY)});
  await f.view();
  await settle();
  assert.equal(f.calls.length, 1);
  f.advance(60000);
  await f.bot.opened();
  await settle();
  assert.equal(f.load().opened, iso(START + 60000));
  assert.deepEqual([f.listings.length, f.asks.length], [0, 0], '5분이 지나기 전에는 공고를 읽지 않는다');
  f.advance(240000);
  await f.tick();
  assert.equal(f.listings.length, 1);
});

test('서버 시각을 받기 전에 연 창은 화면이 미리 본 때에도 먼저 적어 다음 숨은 시작에도 남는다', async t => {
  const f = setup(t, {realClock: true});
  f.write({opened: iso(START - 40 * DAY)});
  await f.bot.opened();
  assert.equal(f.load().opened, iso(START - 40 * DAY));
  await f.view();
  // 미리 보기는 뒤에서 파일을 쓴다. 바이러스 검사 등으로 쓰기가 늦을 수 있어 실제 시간으로 2초까지 기다린다
  for (let i = 0; i < 200 && f.load().opened !== iso(START); i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(f.load().opened, iso(START));
  assert.equal(f.listings.length, 0, '미리 보기는 일을 시작하지 않는다');
  f.start();
  await new Promise(resolve => setImmediate(resolve));
  f.advance(300000);
  await f.tick();
  assert.equal(f.done.length, 1);
});

test('곳을 바꾸면 다른 시도라고 적힌 지난 줄은 오늘 목록에서 빠지고 기록은 남는다', async t => {
  const f = setup(t, {rows: []});
  f.write({rows: [{...saved(1), title: '[경남] 사업1'}, {...saved(2), agency: '경상남도'}, saved(3)]});
  assert.deepEqual((await f.view()).rows.map(x => x.no), ['N1', 'N2', 'N3']);
  assert.deepEqual(await f.act({type: 'place', sido: '부산', sigungu: ''}), ok);
  await f.tick();
  assert.deepEqual((await f.view()).rows.map(x => x.no), ['N3']);
  assert.equal(f.load().rows.length, 3);
});

test('회차 중 로그인이 거절되면 파일에 적지 않고 열림을 거둔 뒤 30분 쉬었다가 열렸는지부터 다시 묻는다', async t => {
  const f = setup(t);
  f.write({lastSlot: '2026-12-07T09'});
  const before = fs.readFileSync(f.file);
  f.ask = () => { throw fail('LOGIN'); };
  await f.tick();
  assert.deepEqual(fs.readFileSync(f.file), before);
  assert.equal((await f.view()).open, false);
  const seen = () => [f.calls.length, f.asks.length, f.listings.length];
  const was = seen();
  f.advance(HOUR / 2 - 1);
  for (let i = 0; i < 5; i++) await f.tick();
  assert.deepEqual(seen(), was, '2분마다 되풀이하지 않는다');
  f.advance(1);
  f.ask = null;
  await f.tick();
  assert.equal(f.calls.length, was[0] + 1);
  assert.equal(f.done.length, 1);
});

test('알 수 없는 실패는 2분마다 되풀이하지 않고 30분 쉰다', async t => {
  const f = setup(t);
  f.ask = () => { throw fail('ODD'); };
  await f.enable();
  const was = [f.asks.length, f.listings.length];
  f.advance(HOUR / 2 - 1);
  for (let i = 0; i < 5; i++) await f.tick();
  assert.deepEqual([f.asks.length, f.listings.length], was);
  f.advance(1);
  f.ask = null;
  await f.tick();
  assert.equal(f.done.length, 1);
});

test('열린 뒤 상태 묻기가 잠깐 실패해도 열림을 지키고 30분 뒤 다시 묻는다', async t => {
  const f = setup(t);
  await f.enable();
  f.advance(6 * HOUR);
  f.statusError = 'NETWORK';
  await f.tick();
  assert.equal(f.calls.length, 2);
  assert.equal((await f.view()).open, true, '잠깐 끊겨도 닫힌 것으로 보이지 않는다');
  assert.deepEqual(await f.act({type: 'off'}), ok);
  assert.deepEqual(await f.act(on), ok, '켜기도 닫혔다고 거절하지 않는다');
  f.advance(HOUR / 2 - 1);
  await f.tick();
  assert.equal(f.calls.length, 2);
  f.advance(1);
  f.statusError = null;
  await f.tick();
  assert.equal(f.calls.length, 3);
  f.advance(6 * HOUR);
  f.statusError = 'LOGIN';
  await f.tick();
  assert.equal((await f.view()).open, false, '서버가 로그인을 받지 않으면 열림을 거둔다');
});

test('남긴 새 줄을 다 고른 회차에서는 더 있음 표시를 내려 다음에는 본 쪽에서 멈춘다', async t => {
  const f = setup(t, {rows: notices(125)});
  f.fresh = args => ({ok: true, rows: f.rows.filter(row => !args.seen.has(row.no)), more: true});
  f.ask = input => input.job === 'n1' ? picks() : fit();
  await f.enable();
  assert.equal(f.load().more, true, '120줄을 넘겨 남긴 줄이 있다');
  f.advance(DAY);
  f.slot = '2026-12-15T09';
  f.next += DAY;
  await f.tick();
  assert.equal(f.listings[1].seen.size, 0, '남긴 줄을 찾으러 처음부터 읽는다');
  assert.equal(f.asks.filter(x => x.job === 'n1').at(-1).rows.length, 5);
  assert.equal(f.load().more, false, '열째 쪽에서 끊겼다는 표시만으로는 다시 세우지 않는다');
  f.advance(DAY);
  f.slot = '2026-12-16T09';
  f.next += DAY;
  await f.tick();
  assert.equal(f.listings[2].seen.size, 125, '본 번호를 넘겨 앞쪽에서 멈춘다');
});

test('창 열림 기록은 뒤에서 도는 일과 같은 쓰기 차례 안에서 적는다', async t => {
  const f = setup(t);
  f.write({opened: iso(START - DAY)});
  await f.tick();
  const tick = guard.tick, scopes = [];
  guard.tick = (scope, work) => { scopes.push(scope); return tick(scope, work); };
  t.after(() => { guard.tick = tick; });
  f.advance(DAY);
  await f.bot.opened();
  assert.deepEqual(scopes[0], {member: 'a', product: 'bots'});
  assert.equal(f.load().opened, iso(f.time));
  await settle();
});

test('이 PC에서 쓸 수 없는 때(닫는 중)는 저장 오류가 아니라 쓸 수 없음으로 답한다', async t => {
  const f = setup(t);
  await f.enable();
  const key = await f.key();
  f.available = false;
  assert.deepEqual(await f.view(), err('NOT_AVAILABLE'));
  for (const input of [{type: 'off'}, {type: 'source', no: 'N1'}]) assert.deepEqual(await f.act(input, key), err('NOT_AVAILABLE'), input.type);
  assert.equal(f.load().on, true);
});

test('서버가 마친 회차 수를 실어 보내도 봇은 그 값에 기대지 않고 정해진 때를 따른다', async t => {
  const f = setup(t, {run: {per: 'day', limit: 45, used: 44}});
  await f.enable();
  assert.equal(f.done.length, 1);
  assert.equal(Object.hasOwn(await f.view(), 'run'), false);
});

for (const code of ['FORMAT', 'SOURCE']) {
  test('목록을 ' + code + '로 세 번 못 읽으면 그 회차를 실패로 마친다', async t => {
    const f = setup(t);
    f.fresh = () => err(code);
    await f.enable();
    f.advance(HOUR / 2);
    await f.tick();
    f.advance(HOUR / 2);
    await f.tick();
    const p = f.load();
    assert.deepEqual([p.failed, p.lastSlot, f.done.at(-1).result, f.listings.length, f.asks.length], [true, SLOT, 'failed', 3, 0]);
    assert.equal((await f.view()).failed, true);
  });
}
