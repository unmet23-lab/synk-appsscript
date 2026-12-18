'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createPhoneCalls, parseCallName, keepAsks, rowsOf, checkedDoc, PER_RUN} = require('../src/solio-phone-calls.cjs');
const {fromApp} = require('../src/solio-ops-sources.cjs');
const {build} = require('../src/solio-ops-shop.cjs');

const today = '2026-12-18';
const now = () => new Date(2026, 11, 18, 15, 0, 0);
const NUMBER_A = '01012345678', NUMBER_B = '01098765432';

function place() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-calls-'));
  const home = path.join(root, 'home'), userData = path.join(root, 'userData');
  const folder = path.join(home, 'CrossDevice', 'Galaxy S27', '내장 메모리', 'Recordings', 'Call');
  fs.mkdirSync(folder, {recursive: true});
  fs.mkdirSync(userData, {recursive: true});
  const add = (name, when = now()) => { const f = path.join(folder, name); fs.writeFileSync(f, 'audio:' + name); fs.utimesSync(f, when, when); return f; };
  const ledgerBytes = () => {
    const dir = path.join(userData, 'SolioCalls');
    return fs.existsSync(dir) ? fs.readdirSync(dir).map(n => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n') : '';
  };
  return {root, home, userData, folder, add, ledgerBytes};
}
function account(id = 'acct-a') {
  const state = {signedIn: true, account: {synk_user_id: id}, sessionGeneration: 1};
  return {state, get: () => state, become(next) { state.account = {synk_user_id: next}; state.sessionGeneration++; }};
}
function fakeStt(answers = {}) {
  const calls = [];
  return {
    calls,
    ready: () => true,
    transcribe: async file => { calls.push(path.basename(file)); const a = answers[path.basename(file)]; return typeof a === 'function' ? a() : a || {state: 'done', text: '주차는 어디에 하나요?'}; },
  };
}
const service = (p, acct, stt, more = {}) => createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt, now, ...more});
async function run(svc) { const first = await svc.snapshot(); await svc.settle(); return first; }

test('파일 이름이 번호와 날짜뿐일 때만 번호 통화로 읽고, 그 밖의 꼴은 모두 열지 않는다', () => {
  assert.deepEqual(parseCallName('통화 녹음 010-1234-5678_261218_143025.m4a'), {kind: 'number', number: NUMBER_A, day: '2026-12-18'});
  assert.deepEqual(parseCallName('Call recording +82 10 1234 5678_20261217_090000.m4a'), {kind: 'number', number: NUMBER_A, day: '2026-12-17'});
  assert.deepEqual(parseCallName('01012345678.m4a'), {kind: 'number', number: NUMBER_A, day: null});
  assert.equal(parseCallName('0212345678_261218_101010.amr').number, '0212345678');
  for (const name of ['통화 녹음 김민수_261218_143025.m4a', 'Call recording Mom_261218_143025.m4a', '田中_261218_143025.m4a',
    '❤_261218_143025.m4a', '1004_261218_143025.m4a', '통화 녹음 엄마 010-1234-5678_261218_143025.m4a', 'recording_261218_143025.m4a', '녹음 010-1234-5678.m4a'])
    assert.deepEqual(parseCallName(name), {kind: 'contact'}, name);
  assert.equal(parseCallName('01012345678_261218_143025.txt'), null);
  assert.deepEqual(parseCallName('01012345678_261318_143025.m4a'), {kind: 'contact'}); // 13월은 날짜가 아니라 남은 글이라 열지 않는다
});

test('받아쓴 글에서 묻는 문장만 남기고 번호와 메일 주소는 지운다', () => {
  const text = keepAsks(['네 안녕하세요 솔리오 공방입니다.', '주차는 어디에 하나요?', '제 번호는 010-1234-5678이에요.',
    '010 1234 5678로 문자 주실 수 있나요?', 'a.b@example.com으로 견적 보내 주실 수 있나요?', '카드 4111 1111 1111 1111 결제 가격이 얼마인가요?', '감사합니다.']);
  assert.equal(text, '주차는 어디에 하나요?\n[번호]로 문자 주실 수 있나요?\n[주소]으로 견적 보내 주실 수 있나요?\n카드 [번호] 결제 가격이 얼마인가요?');
  assert.equal(keepAsks(['네.', '알겠습니다.']), '');
  assert.equal(keepAsks('주차 되나요?'), '');
});

test('사업 점검은 휴대폰 폴더나 받아쓰기를 기다리지 않는다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const stt = {ready: () => true, transcribe: () => new Promise(() => {})};
  const svc = service(p, acct, stt);
  // 받아쓰기는 끝나지 않는다. snapshot이 그것을 기다리면 이 경주에서 시간 초과가 이긴다
  const first = await Promise.race([svc.snapshot(), new Promise((_, no) => setTimeout(() => no(new Error('사업 점검이 기다렸다')), 10000))]);
  assert.equal(first.ok, true);
  assert.deepEqual(first.rows, []);
});

test('번호 통화만 받아쓰고 연락처 통화는 열지도 적지도 않으며 번호 원문은 장부에 남지 않는다', async () => {
  const p = place(), acct = account(), stt = fakeStt({
    [`통화 녹음 ${NUMBER_B}_261217_110000.m4a`]: {state: 'done', text: '[번호]로 연락 주실 수 있나요?\n가격이 얼마인가요?'},
  });
  p.add(`통화 녹음 ${NUMBER_A}_261218_100000.m4a`);
  p.add(`통화 녹음 ${NUMBER_B}_261217_110000.m4a`);
  p.add('통화 녹음 김민수_261218_120000.m4a');
  p.add('메모.txt');
  const svc = service(p, acct, stt);
  await run(svc);
  assert.deepEqual(stt.calls.sort(), [`통화 녹음 ${NUMBER_A}_261218_100000.m4a`, `통화 녹음 ${NUMBER_B}_261217_110000.m4a`].sort());
  const snap = await svc.snapshot();
  assert.equal(snap.state, 'ready');
  assert.equal(snap.rows.length, 2);
  assert.equal(snap.skipped, 1);
  for (const r of snap.rows) {
    assert.match(r.문의번호, /^call-[0-9a-f]{24}$/);
    assert.match(r.고객, /^P[0-9a-f]{10}$/);
    assert.equal(r.방향, '수신');
  }
  assert.notEqual(snap.rows[0].고객, snap.rows[1].고객);
  const bytes = p.ledgerBytes();
  assert.ok(bytes.length > 0);
  for (const secret of [NUMBER_A, NUMBER_B, '1234-5678', '김민수', '통화 녹음']) assert.ok(!bytes.includes(secret), secret);
});

test('같은 녹음은 다시 받아쓰지 않고, 30일 지난 녹음과 미래 날짜는 열지 않는다', async () => {
  const p = place(), acct = account(), stt = fakeStt();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  p.add(`${NUMBER_A}_261101_100000.m4a`, new Date(2026, 10, 1));
  p.add(`${NUMBER_A}_261219_100000.m4a`);
  p.add(`${NUMBER_B}.m4a`, new Date(2026, 9, 1)); // 이름에 날짜가 없으면 수정 시각으로 본다
  const svc = service(p, acct, stt);
  await run(svc);
  assert.deepEqual(stt.calls, [`${NUMBER_A}_261218_100000.m4a`]);
  const again = service(p, acct, stt);
  await run(again);
  assert.equal(stt.calls.length, 1);
});

test('한 번에 다섯 통까지만 받아쓰고 실패는 두 번까지만 다시 해 본다', async () => {
  const p = place(), acct = account();
  for (let i = 0; i < 7; i++) p.add(`0101234${String(5670 + i)}_26121${i % 8}_10000${i}.m4a`);
  const stt = fakeStt();
  await run(service(p, acct, stt));
  assert.equal(stt.calls.length, PER_RUN);

  const q = place(), broken = {ready: () => true, tries: 0, transcribe: async () => { broken.tries++; throw Object.assign(new Error('x'), {code: 'STT_FAILED'}); }};
  q.add(`${NUMBER_A}_261218_100000.m4a`);
  for (let i = 0; i < 4; i++) await run(service(q, account(), broken));
  assert.equal(broken.tries, 2);
});

test('받아쓰는 사이 계정이 바뀌면 끝난 글을 어느 장부에도 적지 않고, 다른 계정은 그 휴대폰 녹음을 읽지 않는다', async () => {
  const p = place(), acct = account('acct-a');
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let release, started;
  const begun = new Promise(r => { started = r; });
  const stt = {ready: () => true, calls: 0, transcribe: () => { stt.calls++; started(); return new Promise(r => { release = r; }); }};
  const svc = service(p, acct, stt);
  await svc.snapshot();
  await begun;
  assert.equal(stt.calls, 1);
  acct.become('acct-b');
  release({state: 'done', text: '주차는 어디에 하나요?'});
  await svc.settle();
  assert.ok(!p.ledgerBytes().includes('주차'));

  const other = service(p, acct, fakeStt());
  const first = await other.snapshot();
  await other.settle();
  const snap = await other.snapshot();
  assert.deepEqual(snap.rows, []);
  assert.equal(snap.state, 'other-account');
  assert.equal(first.rows.length, 0);
});

test('꺼 두면 그 계정의 받아쓴 장부를 지우고 휴대폰 녹음도 놓는다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let on = true;
  const svc = service(p, acct, fakeStt(), {enabled: () => on});
  await run(svc);
  assert.match(p.ledgerBytes(), /주차/);
  on = false;
  const off = await svc.snapshot();
  assert.equal(off.state, 'off');
  assert.equal(p.ledgerBytes(), '');
  acct.become('acct-b');
  on = true;
  const fresh = service(p, acct, fakeStt());
  await run(fresh);
  assert.equal((await fresh.snapshot()).state, 'ready');
});

test('휴대폰 연결이 없거나 녹음 폴더가 없으면 조용히 상태만 알린다', async () => {
  const p = place();
  fs.rmSync(path.join(p.home, 'CrossDevice'), {recursive: true});
  const svc = service(p, account(), fakeStt());
  await run(svc);
  assert.equal((await svc.snapshot()).state, 'no-link');
  const q = place();
  fs.rmSync(path.join(q.folder, '..'), {recursive: true});
  const svc2 = service(q, account(), fakeStt());
  await run(svc2);
  assert.equal((await svc2.snapshot()).state, 'no-folder');
  const signedOut = createPhoneCalls({userData: q.userData, getAuthState: () => ({signedIn: false}), home: q.home, stt: fakeStt(), now});
  assert.equal((await signedOut.snapshot()).state, 'off');
});

test('장부 꼴이 다르거나 날짜가 지난 줄은 넘기지 않는다', () => {
  const doc = checkedDoc({version: 1, salt: 'a'.repeat(64), days: {}, calls: {
    ['a'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: '주차 되나요?'},
    ['c'.repeat(24)]: {day: '2026-10-01', who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: '주차 되나요?'},
    ['d'.repeat(24)]: {day: today, who: NUMBER_A, state: 'done', tries: 0, text: '주차 되나요?'},
    ['e'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'skip', tries: 0},
    bad: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: 'x'},
  }});
  assert.deepEqual(rowsOf(doc, today).map(r => r.문의번호), ['call-' + 'a'.repeat(24)]);
  assert.notEqual(checkedDoc({version: 1, salt: 'nope', calls: {}, days: {}}).salt, 'nope');
});

test('사업 점검은 꼴이 맞는 전화 줄만 받는다', () => {
  const good = {문의번호: 'call-' + 'a'.repeat(24), 건번호: 'P' + 'b'.repeat(10), 고객: 'P' + 'b'.repeat(10), 날짜: today, 방향: '수신', 내용: '주차 되나요?', 동의: ''};
  const rows = [good, good, {...good, 문의번호: 'call-x'}, {...good, 문의번호: 'call-' + 'c'.repeat(24), 고객: NUMBER_A, 건번호: NUMBER_A},
    {...good, 문의번호: 'call-' + 'd'.repeat(24), 방향: '발신'}, {...good, 문의번호: 'call-' + 'e'.repeat(24), 내용: 'x'.repeat(16001)}, null];
  assert.deepEqual(fromApp({calls: {ok: true, rows}}, []).calls, [good]);
  assert.deepEqual(fromApp({calls: {ok: false, rows}}, []).calls, []);
  assert.deepEqual(fromApp({}, []).calls, []);
});

test('전화와 메일이 함께 있으면 반복 질문이 둘을 합쳐 세고, 메일만 있을 때의 집계는 그대로다', async () => {
  const mail = (id, 내용) => ({문의번호: 'm' + id, 건번호: '건' + id, 고객: '손님' + id, 날짜: today, 방향: '수신', 내용});
  const call = (id, 내용, who) => ({문의번호: 'call-' + String(id).repeat(24).slice(0, 24), 건번호: who, 고객: who, 날짜: today, 방향: '수신', 내용, 동의: ''});
  const ctx = more => ({today, nowHHmm: '09:00', tables: {가게정보: [{출처: '기준', 항목: '주차', 내용: '건물 지하 1층을 이용해 주세요.', 확인일: today}],
    문의: [mail(1, '주차는 어디에 하나요?'), mail(2, '주차 되나요? 가격이 얼마인가요?')]}, files: [], sites: [], ...more});
  const [, mailOnly] = await build(ctx());
  const [, both] = await build(ctx({faqRows: [call('a', '주차는 어디에 하나요?', 'P' + '1'.repeat(10)), call('b', '주차 되나요?\n가격이 얼마인가요?', 'P' + '2'.repeat(10))]}));
  assert.match(mailOnly.detail, /고객 메시지 2건을 살폈습니다\. 한 메시지/);
  assert.match(mailOnly.detail, /주차 질문 2건/);
  assert.doesNotMatch(mailOnly.detail, /휴대폰/);
  assert.match(both.detail, /고객 메시지 4건을 살폈습니다\. 그 가운데 2건은 휴대폰 통화를 이 PC에서 받아쓴 것입니다/);
  assert.match(both.detail, /주차 질문 4건/);
  assert.match(both.detail, /가격 질문 2건/);
  assert.doesNotMatch(JSON.stringify(both), /P1111111111|P2222222222/);
});

/* ── 검수 지적 뒤에 더한 시험(12-18) ── */
const {EventEmitter} = require('node:events');
const {createTranscriber, findCallFolder, prune, TRIM_AT} = require('../src/solio-phone-calls.cjs');
const {createOps} = require('../src/solio-ops-host.cjs');

function fakeLaunch(behave) {
  const seen = [];
  const launch = (bin, args) => {
    const proc = new EventEmitter();
    proc.stdout = new EventEmitter(); proc.stdout.setEncoding = () => {};
    proc.killed = false; proc.kill = () => { proc.killed = true; setImmediate(() => proc.emit('close', null)); };
    let input = '';
    proc.stdin = {on: () => {}, end: b => { input = String(b); setImmediate(() => behave(proc, input)); }};
    seen.push({bin, args, proc, get input() { return input; }});
    return proc;
  };
  return {launch, seen};
}
const exitWith = (code, out = '') => proc => { if (out) proc.stdout.emit('data', out); proc.emit('close', code); };

test('받아쓰기 프로세스: 경로는 표준 입력으로만 가고, 종료 꼴마다 정해진 결과를 낸다', async () => {
  const file = 'C:\\phone\\통화 녹음 010-1234-5678_261218_100000.m4a';
  const run = async (behave, opts = {}) => {
    const f = fakeLaunch(behave);
    const t = createTranscriber({python: () => 'C:\\py\\python.exe', launch: f.launch, ...opts});
    const got = await t.transcribe(file, opts).then(v => ({v}), e => ({e: e.code}));
    return {...got, call: f.seen[0]};
  };
  const ok = await run(exitWith(0, JSON.stringify({lines: ['주차는', '어디에 하나요?', '제 번호는 010-1234-5678이에요.']})));
  assert.deepEqual(ok.v, {state: 'done', text: '주차는 어디에 하나요?'});
  assert.equal(ok.call.input, file);
  assert.ok(!ok.call.args.some(a => a.includes('5678')));
  assert.deepEqual((await run(exitWith(0, JSON.stringify({lines: ['네 감사합니다.']})))).v, {state: 'empty', text: ''});
  assert.equal((await run(exitWith(23))).e, 'STT_SETUP');
  assert.deepEqual((await run(exitWith(24))).v, {state: 'long', text: ''});
  assert.equal((await run(exitWith(25))).e, 'STT_OPEN');
  assert.equal((await run(exitWith(1))).e, 'STT_FAILED');
  assert.equal((await run(exitWith(0, '{깨짐'))).e, 'STT_FAILED');
  const slow = await run(() => {}, {timeoutMs: 30});
  assert.deepEqual(slow.v, {state: 'long', text: ''});
  assert.ok(slow.call.proc.killed);
  const gone = await run(() => {}, {alive: () => false});
  assert.equal(gone.e, 'STT_CANCELLED');
  assert.ok(gone.call.proc.killed);
  assert.equal(await createTranscriber({python: () => null}).transcribe(file).catch(e => e.code), 'STT_SETUP');
});

test('파일 이름의 머리말은 맨 앞 한 번만 빼고, 국제 번호 뒤의 날짜도 찾는다', () => {
  assert.deepEqual(parseCallName('통화 녹음 01012345678(통화녹음)_261218_143025.m4a'), {kind: 'contact'});
  assert.deepEqual(parseCallName('01012345678 통화 녹음_261218_143025.m4a'), {kind: 'contact'});
  assert.deepEqual(parseCallName('+821012345678_261218_143025.m4a'), {kind: 'number', number: NUMBER_A, day: '2026-12-18'});
  assert.deepEqual(parseCallName('통화 녹음 +821012051230_261218_143025.m4a'), {kind: 'number', number: '01012051230', day: '2026-12-18'}); // 번호가 달력에 맞아도 날짜로 읽지 않는다. 공개허용: 시험이 지어낸 번호로 어디에도 걸거나 보내지 않는다.
});

test('말로 부르거나 쉼표로 끊어 부른 번호도 지우고, 평서문은 묻는 문장으로 세지 않는다', () => {
  assert.equal(keepAsks(['공일공 일이삼사 오육칠팔로 연락 주실 수 있나요?', '010, 1234, 5678로 문자 주실 수 있나요?', '010에 1234에 5678로 주실 수 있나요?']),
    '[번호]로 연락 주실 수 있나요?\n[번호]로 문자 주실 수 있나요?\n[번호]로 주실 수 있나요?');
  // 한 자씩 띄어 부르거나, 숫자와 말이 섞이거나, 「에」로 끊어 불러도 지운다
  assert.equal(keepAsks(['공일공 일 이 삼 사 오 육 칠 팔로 연락 주실 수 있나요?', '010 일이삼사 5678로 문자 주실 수 있나요?', '공일공에 일이삼사에 오육칠팔로 연락 주실 수 있나요?']),
    '[번호]로 연락 주실 수 있나요?\n[번호]로 문자 주실 수 있나요?\n[번호]로 연락 주실 수 있나요?');
  assert.equal(keepAsks(['주차장은 얼마 전에 옮겼습니다.', '주차는 어떻게 하시면 됩니다.']), '');
  // 묻는 낱말만 있고 평서문으로 끝나는 안내는 빼고, 평서형이어도 문의하고 부탁하는 말은 남긴다
  assert.equal(keepAsks(['주차비는 얼마 안 나와요.', '주차비는 얼마 안 받아요.', '주차는 어떻게든 돼요.']), '');
  assert.equal(keepAsks(['주차 관련해서 문의드립니다.', '주차 가능한지 궁금합니다.', '주차 안내 부탁드립니다.', '주차비 얼마인지 문의해요.', '주차비는 얼마인가요.']),
    '주차 관련해서 문의드립니다.\n주차 가능한지 궁금합니다.\n주차 안내 부탁드립니다.\n주차비 얼마인지 문의해요.\n주차비는 얼마인가요.');
  assert.equal(keepAsks(['이사 오면 주차 어떻게 하나요?', '3일 이상 맡기면 얼마인가요?']), '이사 오면 주차 어떻게 하나요?\n3일 이상 맡기면 얼마인가요?');
});

test('휴대폰 폴더 찾기는 대소문자를 가리지 않고 깊이 상한 밖은 찾지 않는다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-find-'));
  fs.mkdirSync(path.join(root, 'CrossDevice', 'Phone', 'storage', 'RECORDINGS', 'call'), {recursive: true});
  assert.equal((await findCallFolder(fs.promises, root)).state, 'ready');
  const deep = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-find-'));
  fs.mkdirSync(path.join(deep, 'CrossDevice', 'Phone', 'a', 'b', 'c', 'd', 'e', 'f', 'Recordings', 'Call'), {recursive: true});
  assert.equal((await findCallFolder(fs.promises, deep)).state, 'no-folder');
});

test('장부가 상한을 넘으면 오래된 줄의 글부터 덜고 번호는 남겨 다시 받아쓰지 않는다', () => {
  const doc = checkedDoc({version: 1, salt: 'a'.repeat(64), days: {}, calls: {}});
  const long = ('주차는 어디에 하나요? ' + '가'.repeat(280) + '?\n').repeat(13).slice(0, 4000);
  for (let i = 0; i < 120; i++) doc.calls[String(i).padStart(24, '0')] = {day: `2026-12-${String(1 + (i % 18)).padStart(2, '0')}`, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: long};
  prune(doc, today);
  assert.ok(Buffer.byteLength(JSON.stringify(doc)) <= TRIM_AT);
  assert.equal(Object.keys(doc.calls).length, 120);
  assert.ok(Object.values(doc.calls).filter(c => c.state === 'empty').every(c => !c.text));
  assert.ok(Object.values(doc.calls).some(c => c.day === '2026-12-18' && c.state === 'done'));
});

test('장부의 한 칸이 상해도 받아쓴 줄은 살린다', () => {
  const kept = checkedDoc({version: 1, salt: 'x', calls: {['a'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: '주차 되나요?'}}});
  assert.equal(rowsOf(kept, today).length, 1);
  assert.match(kept.salt, /^[0-9a-f]{64}$/);
});

test('큰 녹음 폴더에서도 오늘 녹음을 놓치지 않는다', async () => {
  const p = place(), acct = account(), stt = fakeStt();
  for (let i = 0; i < 2500; i++) fs.writeFileSync(path.join(p.folder, `통화 녹음 손님${String(i).padStart(4, '0')}_261101_100000.m4a`), '');
  p.add(`통화 녹음 ${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, acct, stt));
  assert.deepEqual(stt.calls, [`통화 녹음 ${NUMBER_A}_261218_100000.m4a`]);
});

test('주인 파일이 상하면 다른 계정이 휴대폰 녹음을 가져가지 않는다', async () => {
  const p = place();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, account('acct-a'), fakeStt()));
  const dir = path.join(p.userData, 'SolioCalls');
  const owner = fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => /"owner"/.test(fs.readFileSync(f, 'utf8')));
  fs.writeFileSync(owner, '{상함');
  const stt = fakeStt();
  const other = service(p, account('acct-b'), stt);
  await run(other);
  assert.equal(stt.calls.length, 0);
  assert.equal(fs.readFileSync(owner, 'utf8'), '{상함');
});

test('휴대폰이 끊겨 있어도 30일 지난 받아쓴 글은 지운다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, acct, fakeStt()));
  assert.match(p.ledgerBytes(), /주차/);
  fs.rmSync(path.join(p.home, 'CrossDevice'), {recursive: true});
  const later = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt: fakeStt(), now: () => new Date(2027, 0, 20)});
  await run(later);
  assert.doesNotMatch(p.ledgerBytes(), /주차/);
});

test('받아쓰는 사이 꺼지면 받아쓰기를 물리고 장부를 지운다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let on = true, started, release;
  const begun = new Promise(r => { started = r; });
  const stt = {ready: () => true, transcribe: () => { started(); return new Promise(r => { release = r; }); }};
  const svc = service(p, acct, stt, {enabled: () => on});
  await svc.snapshot();
  await begun;
  on = false;
  assert.equal((await svc.snapshot()).state, 'off');
  release({state: 'done', text: '주차는 어디에 하나요?'});
  await new Promise(r => setTimeout(r, 50));
  assert.doesNotMatch(p.ledgerBytes(), /주차/);
});

test('휴대폰 폴더 읽기가 멈추면 다음 점검이 그 회차를 물리고 다시 시작한다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let hang = true;
  const io = {...fs.promises, readdir: (dir, o) => (hang && dir.endsWith('CrossDevice') ? new Promise(() => {}) : fs.promises.readdir(dir, o))};
  const stt = fakeStt();
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, io, stt, now, gapMs: 0, stuckMs: 20});
  const first = await svc.snapshot();
  assert.equal(first.state, 'checking');
  await new Promise(r => setTimeout(r, 40));
  hang = false;
  await svc.snapshot();
  await svc.settle();
  assert.equal(stt.calls.length, 1);
  assert.equal((await svc.snapshot()).rows.length, 1);
});

test('사업 점검: 업무 폴더 없이도 전화 줄이 반복 질문 카드에 들어가고 글에 전화 건수가 나온다', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-calls-ops-'));
  t.after(() => fs.rmSync(home, {recursive: true, force: true}));
  const row = (id, who, 내용) => ({문의번호: 'call-' + id.repeat(24), 건번호: who, 고객: who, 날짜: '2026-12-14', 방향: '수신', 내용, 동의: ''});
  const api = createOps({userData: home, getAuthState: () => ({signedIn: true, account: {synk_user_id: 'owner'}, sessionGeneration: 1}),
    pick: async () => null, open: async () => '', now: () => new Date(2026, 11, 14, 10), checkSites: async u => u.map(x => ({...x, mobile: true, status: 'down'})),
    readApp: async () => ({plan: {ok: true, canon: {identity: {brandName: '연습관'}}},
      calls: {ok: true, rows: [row('a', 'P' + '1'.repeat(10), '주차는 어디에 하나요?'), row('b', 'P' + '2'.repeat(10), '주차 되나요?')]}})});
  const r = await api.snapshot();
  assert.ok(r.ok);
  const faq = r.data.cards.find(c => c.kind === 'faq');
  assert.match(faq.detail, /그 가운데 2건은 휴대폰 통화를 이 PC에서 받아쓴 것입니다/);
  assert.match(faq.detail, /주차 질문 2건/);
});

test('회원 자료를 지우면 돌던 회차를 물리고, 그 계정이 쥔 휴대폰 녹음 주인 파일을 놓는다', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-forget-'));
  const owner = path.join(userData, 'SolioCalls', 'm-' + require('node:crypto').createHash('sha256').update('solio-phone-owner').digest('hex') + '.json');
  const mine = id => require('node:crypto').createHash('sha256').update('solio-phone-owner:' + id).digest('hex');
  fs.mkdirSync(path.dirname(owner), {recursive: true});
  const calls = createPhoneCalls({userData, getAuthState: () => null, home: userData, stt: {transcribe: async () => ({ok: false, code: 'STT_FAILED'})}});
  fs.writeFileSync(owner, JSON.stringify({version: 1, owner: mine('other')}));
  await calls.forget('member-a');
  assert.equal(fs.existsSync(owner), true); // 다른 계정의 주인 파일은 그대로 둔다
  fs.writeFileSync(owner, JSON.stringify({version: 1, owner: mine('member-a')}));
  await calls.forget('member-a');
  assert.equal(fs.existsSync(owner), false);
  await calls.forget(undefined); // 회원 번호 없이 불려도 RAM만 비우고 끝난다
});
