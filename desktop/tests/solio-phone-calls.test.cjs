'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createPhoneCalls, parseCallName, askedTopics, rowsOf, checkedDoc, PER_RUN, PER_DAY, VERSION, CALLS_CONSENT} = require('../src/solio-phone-calls.cjs');
const {fromApp} = require('../src/solio-ops-sources.cjs');
const {build} = require('../src/solio-ops-shop.cjs');
const {phoneRow} = require('../src/solio-ops-shop-faq.cjs');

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
    transcribe: async file => { calls.push(path.basename(file)); const a = answers[path.basename(file)]; return typeof a === 'function' ? a() : a || {state: 'done', topics: ['주차'], refused: false}; },
  };
}
/* 사람이 내 가게에서 켠 계정처럼 처음 읽을 때 그 계정을 켠다(on: false면 켜지 않는다) */
const service = (p, acct, stt, more = {}) => {
  const {on = true, ...rest} = more;
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt, now, ...rest});
  if (!on) return svc;
  const turned = new Map();
  const turnOn = () => {
    const who = acct.get()?.account?.synk_user_id + ':' + acct.get()?.sessionGeneration;
    if (!turned.has(who)) turned.set(who, svc.view().then(v => (v.ok && !v.on ? svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key}) : null)));
    return turned.get(who);
  };
  return {...svc, snapshot: async () => { await turnOn(); return svc.snapshot(); }, view: async () => { await turnOn(); return svc.view(); }};
};
/* ok()가 참이 될 때까지 기다린다. 60초 안에 오지 않으면 시험을 실패로 끝낸다(멈춘 시각의 영향을 받지 않는다) */
async function until(ok) { for (const end = performance.now() + 60e3; !ok();) { if (performance.now() > end) assert.fail('기다리던 일이 오지 않았다: ' + ok); await new Promise(r => setImmediate(r)); } }
async function run(svc) { const first = await svc.snapshot(); await svc.settle(); return first; }
/* 시각을 시험이 직접 넘긴다. 사람이 화면을 여는 일(snapshot, view) 없이 솔리오가 스스로 잇는지, 바쁜 PC에서도 흔들리지 않게 본다 */
function clock(t) {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
  const turns = async n => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
  return {
    /* ms가 지난 뒤 ok()가 참이 될 때까지, 그리고 그 회차가 끝날 때까지 기다린다 */
    async pass(svc, ms, ok) { t.mock.timers.tick(ms); await until(ok); await svc.settle(); await turns(20); await svc.settle(); },
    /* ms가 지나도 아무 일이 없는지 볼 때 */
    async idle(svc, ms) { t.mock.timers.tick(ms); assert.equal((await svc.act({type: 'on', key: '모르는 열쇠'})).ok, false); await svc.settle(); }, // 타이머가 부른 점검 뒤에 줄을 서서 기다린다
  };
}
const MIN = 60e3;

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

test('받아쓴 글에서 손님이 물은 주제만 뽑고 글은 넘기지 않는다', () => {
  assert.deepEqual(askedTopics(['네 안녕하세요 솔리오 공방입니다.', '주차는 어디에 하나요?', '제 번호는 010-1234-5678이에요.',
    '010 1234 5678로 문자 주실 수 있나요?', 'a.b@example.com으로 견적 보내 주실 수 있나요?', '카드 4111 1111 1111 1111 결제 가격이 얼마인가요?', '감사합니다.']),
  {topics: ['주차', '가격', '결제'], refused: false});
  for (const line of ['시간은 얼마나 걸려요?', '시간이 얼마나 걸리나요?', '시간 얼마나 걸려요?']) assert.deepEqual(askedTopics([line])?.topics, ['소요시간'], line);
  assert.equal(askedTopics(['네.', '알겠습니다.']), null);
  assert.equal(askedTopics('주차 되나요?'), null);
  // 물었지만 아는 주제가 없는 통화도 살핀 건수에 들도록 빈 목록으로 넘긴다. 수신 거부 말이 나오면 거부로 넘긴다
  assert.deepEqual(askedTopics(['혹시 그거 되나요?']), {topics: [], refused: false});
  assert.deepEqual(askedTopics(['이제 연락하지 마세요.']), {topics: [], refused: true});
});

test('가게 업무는 휴대폰 폴더나 받아쓰기를 기다리지 않는다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const stt = {ready: () => true, transcribe: () => new Promise(() => {})};
  const svc = service(p, acct, stt);
  // 받아쓰기는 끝나지 않는다. snapshot이 그것을 기다리면 이 경주에서 시간 초과가 이긴다
  const first = await Promise.race([svc.snapshot(), new Promise((_, no) => setTimeout(() => no(new Error('가게 업무가 기다렸다')), 10000))]);
  assert.equal(first.ok, true);
  assert.deepEqual(first.rows, []);
});

test('번호 통화만 받아쓰고 연락처 통화는 열지도 적지도 않으며 번호 원문은 장부에 남지 않는다', async () => {
  const p = place(), acct = account(), stt = fakeStt({
    [`통화 녹음 ${NUMBER_B}_261217_110000.m4a`]: {state: 'done', topics: ['가격'], refused: false},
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
  release({state: 'done', topics: ['주차'], refused: false});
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

test('장부 꼴이 다르거나 날짜가 지난 줄은 넘기지 않고, 첫 판 장부의 글은 주제로 바꿔 버린다', () => {
  const doc = checkedDoc({version: 1, salt: 'a'.repeat(64), days: {}, calls: {
    ['a'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: '김철수인데 주차 되나요?'},
    ['c'.repeat(24)]: {day: '2026-10-01', who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: '주차 되나요?'},
    ['d'.repeat(24)]: {day: today, who: NUMBER_A, state: 'done', tries: 0, text: '주차 되나요?'},
    ['e'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'skip', tries: 0},
    bad: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: 'x'},
  }});
  assert.equal(doc.version, VERSION);
  assert.deepEqual(rowsOf(doc, today).map(r => [r.문의번호, r.주제]), [['call-' + 'a'.repeat(24), ['주차']]]);
  assert.doesNotMatch(JSON.stringify(doc), /김철수|되나요/);
  assert.notEqual(checkedDoc({version: 1, salt: 'nope', calls: {}, days: {}}).salt, 'nope');
  // 지금 판 장부의 모르는 주제 열쇠와 겹친 열쇠는 버린다
  const v2 = checkedDoc({version: VERSION, salt: 'a'.repeat(64), days: {}, calls: {['a'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, topics: ['가격', '없는주제', '주차', '가격']}}});
  assert.deepEqual(v2.calls['a'.repeat(24)].topics, ['주차', '가격']);
});

test('가게 업무는 꼴이 맞는 전화 줄만 받는다', () => {
  const good = {문의번호: 'call-' + 'a'.repeat(24), 건번호: 'P' + 'b'.repeat(10), 고객: 'P' + 'b'.repeat(10), 날짜: today, 방향: '수신', 주제: ['주차'], 동의: ''};
  const no = {...good, 문의번호: 'call-' + 'f'.repeat(24), 주제: [], 동의: '아니오'};
  const rows = [good, good, {...good, 문의번호: 'call-x'}, {...good, 문의번호: 'call-' + 'c'.repeat(24), 고객: NUMBER_A, 건번호: NUMBER_A},
    {...good, 문의번호: 'call-' + 'd'.repeat(24), 방향: '발신'}, {...good, 문의번호: 'call-' + 'e'.repeat(24), 주제: ['없는주제']},
    {...good, 문의번호: 'call-' + '1'.repeat(24), 주제: ['주차', '주차']}, {...good, 문의번호: 'call-' + '2'.repeat(24), 주제: '주차'},
    {...good, 문의번호: 'call-' + '3'.repeat(24), 동의: '네'}, {...good, 문의번호: 'call-' + '4'.repeat(24), 내용: '주차 되나요?', 주제: undefined}, no, null];
  assert.deepEqual(fromApp({calls: {ok: true, rows}}, []).calls, [good, no]);
  assert.deepEqual(fromApp({calls: {ok: false, rows}}, []).calls, []);
  assert.deepEqual(fromApp({}, []).calls, []);
});

test('전화와 메일이 함께 있으면 반복 질문이 둘을 합쳐 세고, 메일만 있을 때의 집계는 그대로다', async () => {
  const mail = (id, 내용) => ({문의번호: 'm' + id, 건번호: '건' + id, 고객: '손님' + id, 날짜: today, 방향: '수신', 내용});
  const call = (id, 주제, who, 동의 = '') => phoneRow({문의번호: 'call-' + String(id).repeat(24).slice(0, 24), 건번호: who, 고객: who, 날짜: today, 방향: '수신', 주제, 동의});
  const ctx = more => ({today, nowHHmm: '09:00', tables: {가게정보: [{출처: '기준', 항목: '주차', 내용: '건물 지하 1층을 이용해 주세요.', 확인일: today}],
    문의: [mail(1, '주차는 어디에 하나요?'), mail(2, '주차 되나요? 가격이 얼마인가요?')]}, files: [], sites: [], ...more});
  const [, mailOnly] = await build(ctx());
  const [, both] = await build(ctx({faqRows: [call('a', ['주차'], 'P' + '1'.repeat(10)), call('b', ['주차', '가격'], 'P' + '2'.repeat(10))]}));
  assert.match(mailOnly.detail, /고객 메시지 2건을 살폈습니다\. 한 메시지/);
  assert.match(mailOnly.detail, /주차 질문 2건/);
  assert.doesNotMatch(mailOnly.detail, /휴대폰/);
  assert.match(both.detail, /고객 메시지 4건을 살폈습니다\. 그 가운데 2건은 휴대폰 통화를 이 PC에서 받아쓴 것입니다/);
  assert.match(both.detail, /주차 질문 4건/);
  assert.match(both.detail, /가격 질문 2건/);
  assert.doesNotMatch(JSON.stringify(both), /P1111111111|P2222222222/);
  // 같은 손님이 같은 날 같은 주제로 다시 건 통화는 한 번만 세고, 수신을 거부한 손님의 통화는 세지 않는다
  const [, again] = await build(ctx({faqRows: [call('a', ['주차'], 'P' + '1'.repeat(10)), call('c', ['주차'], 'P' + '1'.repeat(10)),
    call('d', [], 'P' + '3'.repeat(10)), call('e', ['가격'], 'P' + '4'.repeat(10)), call('f', [], 'P' + '4'.repeat(10), '아니오')]}));
  assert.match(again.detail, /고객 메시지 4건을 살폈습니다\. 그 가운데 2건은 휴대폰 통화를/);
  assert.match(again.detail, /주차 질문 3건/);
  assert.match(again.detail, /기록 1건을 제외했습니다/);
});

/* ── 검수 지적 뒤에 더한 시험(12-18) ── */
const {EventEmitter} = require('node:events');
const {findCallFolder, prune, TRIM_AT} = require('../src/solio-phone-calls.cjs');
const {createOps} = require('../src/solio-ops-host.cjs');

test('파일 이름의 머리말은 맨 앞 한 번만 빼고, 국제 번호 뒤의 날짜도 찾는다', () => {
  assert.deepEqual(parseCallName('통화 녹음 01012345678(통화녹음)_261218_143025.m4a'), {kind: 'contact'});
  assert.deepEqual(parseCallName('01012345678 통화 녹음_261218_143025.m4a'), {kind: 'contact'});
  assert.deepEqual(parseCallName('+821012345678_261218_143025.m4a'), {kind: 'number', number: NUMBER_A, day: '2026-12-18'});
  assert.deepEqual(parseCallName('통화 녹음 +821012051230_261218_143025.m4a'), {kind: 'number', number: '01012051230', day: '2026-12-18'}); // 번호가 달력에 맞아도 날짜로 읽지 않는다. 공개허용: 시험이 지어낸 번호로 어디에도 걸거나 보내지 않는다.
});

test('평서문은 묻는 문장으로 세지 않고, 평서형이어도 문의하고 부탁하는 말은 센다', () => {
  assert.equal(askedTopics(['주차장은 얼마 전에 옮겼습니다.', '주차는 어떻게 하시면 됩니다.']), null);
  // 묻는 낱말만 있고 평서문으로 끝나는 안내는 빼고, 평서형이어도 문의하고 부탁하는 말은 남긴다
  assert.equal(askedTopics(['주차비는 얼마 안 나와요.', '주차비는 얼마 안 받아요.', '주차는 어떻게든 돼요.']), null);
  for (const line of ['주차 관련해서 문의드립니다.', '주차 가능한지 궁금합니다.', '주차 안내 부탁드립니다.', '주차비 얼마인지 문의해요.', '주차비는 얼마인가요.'])
    assert.deepEqual(askedTopics([line]), {topics: ['주차'], refused: false}, line);
  assert.deepEqual(askedTopics(['이사 오면 주차 어떻게 하나요?', '3일 이상 맡기면 얼마인가요?']), {topics: ['주차', '가격'], refused: false});
});

test('휴대폰 폴더 찾기는 대소문자를 가리지 않고 깊이 상한 밖은 찾지 않는다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-find-'));
  fs.mkdirSync(path.join(root, 'CrossDevice', 'Phone', 'storage', 'RECORDINGS', 'call'), {recursive: true});
  assert.equal((await findCallFolder(fs.promises, root)).state, 'ready');
  const deep = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-find-'));
  fs.mkdirSync(path.join(deep, 'CrossDevice', 'Phone', 'a', 'b', 'c', 'd', 'e', 'f', 'Recordings', 'Call'), {recursive: true});
  assert.equal((await findCallFolder(fs.promises, deep)).state, 'no-folder');
});

test('장부가 상한을 넘으면 가장 오래된 줄부터 던다', () => {
  const doc = checkedDoc({version: VERSION, salt: 'a'.repeat(64), days: {}, calls: {}});
  for (let i = 0; i < 12000; i++) doc.calls[String(i).padStart(24, '0')] = {day: `2026-12-${String(1 + (i % 18)).padStart(2, '0')}`, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, topics: ['주차', '가격']};
  prune(doc, today);
  assert.ok(Buffer.byteLength(JSON.stringify(doc)) <= TRIM_AT);
  assert.ok(Object.values(doc.calls).some(c => c.day === '2026-12-18'));
  assert.ok(!Object.values(doc.calls).some(c => c.day === '2026-12-01'));
});

test('장부의 한 칸이 상해도 받아쓴 줄은 살린다', () => {
  const kept = checkedDoc({version: 1, salt: 'x', calls: {['a'.repeat(24)]: {day: today, who: 'P' + 'b'.repeat(10), state: 'done', tries: 0, text: '주차 되나요?'}}});
  assert.equal(rowsOf(kept, today).length, 1);
  assert.match(kept.salt, /^[0-9a-f]{64}$/);
});

// 폴더가 오늘 녹음을 맨 뒤에 돌려주는 경우(휴대폰 폴더가 이름을 돌려주는 차례는 정해져 있지 않다)
const lastOne = (folder, target) => ({...fs.promises, readdir: async (dir, opts) => {
  const list = await fs.promises.readdir(dir, opts);
  return dir === folder ? [...list.filter(d => d.name !== target), ...list.filter(d => d.name === target)] : list;
}});
test('큰 녹음 폴더에서도 오늘 녹음을 놓치지 않는다', async () => {
  const p = place(), acct = account(), stt = fakeStt();
  // 지난달의 번호 통화 2,500개가 앞에 오고 오늘 녹음이 맨 뒤에 온다. 이름을 먼저 잘랐다면 오늘 녹음이 빠진다
  for (let i = 0; i < 2500; i++) fs.writeFileSync(path.join(p.folder, `010${90000000 + i}_261101_100000.m4a`), '');
  const target = `통화 녹음 ${NUMBER_A}_261218_100000.m4a`;
  p.add(target);
  await run(service(p, acct, stt, {io: lastOne(p.folder, target)}));
  assert.deepEqual(stt.calls, [target]);
});

test('이름에 날짜가 없는 지난 녹음이 많아도 오늘 녹음을 읽고, 30일 밖으로 본 이름은 다시 읽지 않는다', async () => {
  const p = place(), acct = account(), stt = fakeStt();
  for (let i = 0; i < 2100; i++) p.add(`0109${String(i).padStart(7, '0')}.m4a`, new Date(2026, 9, 1));
  const target = `${NUMBER_A}.m4a`;
  p.add(target);
  let stats = 0;
  const io = {...lastOne(p.folder, target), lstat: (...a) => { stats++; return fs.promises.lstat(...a); }};
  const svc = service(p, acct, stt, {io, gapMs: 0});
  await run(svc);
  assert.deepEqual(stt.calls, [target]);
  stats = 0;
  await run(svc);
  assert.ok(stats < 50, `둘째 회차가 시각을 ${stats}번 읽었다`);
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
  assert.equal((await other.snapshot()).state, 'storage'); // 「점검 중」에 머물지 않고 저장소 문제로 보인다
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
  release({state: 'done', topics: ['주차'], refused: false});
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
  const v = await svc.view();
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key})).ok, true);
  const first = await svc.snapshot();
  assert.equal(first.state, 'checking');
  await new Promise(r => setTimeout(r, 40));
  hang = false;
  await svc.snapshot();
  await svc.settle();
  assert.equal(stt.calls.length, 1);
  assert.equal((await svc.snapshot()).rows.length, 1);
});

test('가게 업무: 업무 폴더 없이도 전화 줄이 반복 질문 카드에 들어가고 글에 전화 건수가 나온다', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-calls-ops-'));
  t.after(() => fs.rmSync(home, {recursive: true, force: true}));
  const row = (id, who, 주제) => ({문의번호: 'call-' + id.repeat(24), 건번호: who, 고객: who, 날짜: '2026-12-14', 방향: '수신', 주제, 동의: ''});
  const api = createOps({userData: home, getAuthState: () => ({signedIn: true, account: {synk_user_id: 'owner'}, sessionGeneration: 1}),
    pick: async () => null, open: async () => '', now: () => new Date(2026, 11, 14, 10), checkSites: async u => u.map(x => ({...x, mobile: true, status: 'down'})),
    readApp: async () => ({plan: {ok: true, canon: {identity: {brandName: '연습관'}}},
      calls: {ok: true, rows: [row('a', 'P' + '1'.repeat(10), ['주차']), row('b', 'P' + '2'.repeat(10), ['주차'])]}})});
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

/* ── GPT 재검수 지적 뒤에 더한 시험(12-18) ── */
test('머리말 바로 뒤에 괄호로 감싼 번호도 번호 통화로 읽는다', () => {
  assert.deepEqual(parseCallName(`통화 녹음(${NUMBER_A})_261218_143025.m4a`), {kind: 'number', number: NUMBER_A, day: '2026-12-18'});
  assert.deepEqual(parseCallName('통화 녹음(김민수)_261218_143025.m4a'), {kind: 'contact'});
});

test('묻는 낱말로 끝나는 말은 물음표가 없어도 세고, 묻는 낱말 뒤에 다른 말로 끝나는 안내는 뺀다', () => {
  for (const line of ['주차 요금은 얼마예요', '주차가 가능한지 궁금해요', '주차는 몇 시간에 얼마예요.'])
    assert.deepEqual(askedTopics([line]), {topics: ['주차'], refused: false}, line);
  assert.equal(askedTopics(['주차장은 얼마 전에 옮겼다.', '주차장은 얼마 전에 옮겼는데요.', '주차비는 얼마 안 돼요.']), null);
});

test('처음 연 빈 장부에서도 같은 번호는 회차가 달라도 같은 손님으로 적는다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const svc = service(p, acct, fakeStt(), {gapMs: 0});
  await run(svc);
  p.add(`${NUMBER_A}_261218_120000.m4a`);
  await run(svc);
  const rows = (await svc.snapshot()).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].고객, rows[1].고객);
});

test('문의 시트에 전화 꼴의 문의번호를 적어도 전화 건수로 세지 않는다', async () => {
  const sheet = {문의번호: 'call-0123456789abcdef01234567', 건번호: '건1', 고객: '손님1', 날짜: today, 방향: '수신', 내용: '주차는 어디에 하나요?'};
  const [, card] = await build({today, nowHHmm: '09:00', files: [], sites: [], tables: {가게정보: [{출처: '기준', 항목: '주차', 내용: '건물 지하 1층을 이용해 주세요.', 확인일: today}],
    문의: [sheet, {...sheet, 문의번호: 'm2', 건번호: '건2', 고객: '손님2'}]}});
  assert.match(card.detail, /고객 메시지 2건을 살폈습니다\. 한 메시지/);
  assert.doesNotMatch(card.detail, /휴대폰/);
});

test('꺼 둘 때 주인 파일을 잠깐 못 읽으면 다 지웠다고 적지 않고 다음 점검에서 다시 놓는다', async () => {
  const p = place();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, account('acct-a'), fakeStt()));
  const dir = path.join(p.userData, 'SolioCalls');
  const owner = fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => /"owner"/.test(fs.readFileSync(f, 'utf8')));
  let busy = true;
  const io = {...fs.promises, open: (file, ...a) => (busy && path.resolve(String(file)) === path.resolve(owner) ? Promise.reject(Object.assign(new Error('busy'), {code: 'EBUSY'})) : fs.promises.open(file, ...a))};
  const off = service(p, account('acct-a'), fakeStt(), {io, enabled: () => false});
  const failed = await off.snapshot();
  assert.deepEqual([failed.ok, failed.state], [false, 'storage']); // 못 지운 것을 「꺼짐」으로 덮지 않고 알린다
  assert.equal(fs.existsSync(owner), true);
  busy = false;
  assert.equal((await off.snapshot()).state, 'off');
  assert.equal(fs.existsSync(owner), false);
});

test('회원 자료를 지울 때 주인 파일을 잠깐 못 읽으면 지우기 결과에 실패로 남긴다', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-forget-'));
  const owner = path.join(userData, 'SolioCalls', 'm-' + require('node:crypto').createHash('sha256').update('solio-phone-owner').digest('hex') + '.json');
  fs.mkdirSync(path.dirname(owner), {recursive: true});
  fs.writeFileSync(owner, JSON.stringify({version: 1, owner: require('node:crypto').createHash('sha256').update('solio-phone-owner:member-a').digest('hex')}));
  const io = {...fs.promises, open: () => Promise.reject(Object.assign(new Error('busy'), {code: 'EBUSY'}))};
  const calls = createPhoneCalls({userData, getAuthState: () => null, home: userData, io, stt: fakeStt()});
  await assert.rejects(calls.forget('member-a'));
  assert.equal(fs.existsSync(owner), true);
  fs.writeFileSync(owner, '{상함');
  // 상한 주인 파일은 누구 것인지 몰라 지우지 않고 실패로 남긴다(지우면 다른 계정이 새 주인이 될 수 있다)
  await assert.rejects(createPhoneCalls({userData, getAuthState: () => null, home: userData, stt: fakeStt()}).forget('member-a'));
  assert.equal(fs.readFileSync(owner, 'utf8'), '{상함');
});

/* ── 셋째 회차 GPT 지적 뒤에 더한 시험(12-18) ── */
test('장부에는 받아쓴 글이 한 글자도 남지 않고, 첫 판 장부는 다음 점검에서 덮인다', async () => {
  const p = place(), acct = account();
  const said = ['제 번호는 공일공 일이삼사 오육칠팔이고 김철수예요.', '서울시 강남구 테헤란로 12길 5로 배송 되나요?', '주차는 어디에 하나요?'];
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const svc = service(p, acct, {ready: () => true, transcribe: async () => ({state: 'done', ...askedTopics(said)})}, {gapMs: 0});
  await run(svc);
  const first = await svc.snapshot();
  await svc.settle();
  assert.deepEqual(first.rows[0].주제, ['주차', '배송']);
  for (const secret of ['공일공', '김철수', '테헤란로', '어디에', '되나요']) assert.ok(!p.ledgerBytes().includes(secret), secret);
  // 첫 판(글을 두던 장부)으로 되돌려 놓아도 다음 점검이 주제만 남기고 글을 지운다. 휴대폰 녹음을 다른 계정이 쥐고 있어도 같다
  const dir = path.join(p.userData, 'SolioCalls');
  const ledger = fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => !/"owner"/.test(fs.readFileSync(f, 'utf8')));
  const doc = JSON.parse(fs.readFileSync(ledger, 'utf8'));
  doc.version = 1;
  for (const c of Object.values(doc.calls)) { delete c.topics; c.text = '김철수인데 주차는 어디에 하나요?'; }
  fs.writeFileSync(ledger, JSON.stringify(doc));
  const owner = fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => /"owner"/.test(fs.readFileSync(f, 'utf8')));
  fs.writeFileSync(owner, JSON.stringify({version: 1, owner: 'f'.repeat(64)}));
  await run(svc);
  assert.doesNotMatch(fs.readFileSync(ledger, 'utf8'), /김철수|어디에/);
  assert.equal(JSON.parse(fs.readFileSync(ledger, 'utf8')).version, VERSION);
});

test('끄는데 상한 주인 파일이 있으면 누구 것인지 모르니 지우지 않고, 켜지 않은 계정의 점검은 막지 않는다(3판 카본 A3)', async () => {
  const p = place();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, account('acct-a'), fakeStt()));
  const dir = path.join(p.userData, 'SolioCalls');
  const owner = fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => /"owner"/.test(fs.readFileSync(f, 'utf8')));
  fs.writeFileSync(owner, '{상함');
  const off = service(p, account('acct-b'), fakeStt(), {enabled: () => false});
  const got = await off.snapshot();
  assert.deepEqual([got.ok, got.state], [true, 'off']);
  assert.equal(fs.readFileSync(owner, 'utf8'), '{상함');
  // 그 뒤 B가 다시 켜도 A의 휴대폰 녹음을 가져가지 않는다
  const stt = fakeStt();
  await run(service(p, account('acct-b'), stt));
  assert.equal(stt.calls.length, 0);
  assert.equal(fs.readFileSync(owner, 'utf8'), '{상함');
});

test('날짜 없는 이름에 새 녹음이 덮이면 다음 점검에서 읽는다', async () => {
  const p = place(), acct = account(), stt = fakeStt();
  const file = p.add(`${NUMBER_A}.m4a`, new Date(2026, 9, 1));
  const svc = service(p, acct, stt, {gapMs: 0});
  await run(svc);
  assert.equal(stt.calls.length, 0);
  fs.writeFileSync(file, 'audio:새 통화');
  fs.utimesSync(file, now(), now());
  await run(svc);
  assert.deepEqual(stt.calls, [`${NUMBER_A}.m4a`]);
});

test('사람이 켜기 전에는 휴대폰 폴더를 훑지 않고, 켜면 그 계정만 돌며 끄면 장부와 주인 파일을 지운다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const stt = fakeStt();
  let told = 0;
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt, now, gapMs: 0, onChanged: () => { told++; }});
  const off = await svc.view();
  assert.deepEqual([off.ok, off.on, off.state, off.consent], [true, false, 'off', CALLS_CONSENT]);
  assert.match(off.key, /^[0-9a-f]{16}$/);
  await svc.snapshot(); await svc.settle();
  assert.equal(stt.calls.length, 0);
  assert.equal(p.ledgerBytes(), '');
  // 안내 판이 다르거나 계정 열쇠가 다르면 켜지 않는다
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT + 1, key: off.key})).code, 'CONSENT');
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT, key: 'f'.repeat(16)})).code, 'AUTH_CHANGED');
  assert.equal((await svc.act({type: 'nope', key: off.key})).code, 'BAD_INPUT');
  assert.equal(p.ledgerBytes(), '');
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT, key: off.key})).ok, true);
  await svc.settle();
  assert.equal(stt.calls.length, 1);
  assert.ok(told >= 2); // 켠 때와 회차가 끝난 때
  const on = await svc.view();
  assert.deepEqual([on.on, on.state, on.read], [true, 'ready', 1]);
  assert.equal(on.last.n, 1);
  assert.ok(on.last.at > 0);
  assert.equal(on.rows, undefined); // 구역과 오늘 목록에는 주제 줄을 넘기지 않는다
  // 끄면 장부(켠 상태 포함)와 주인 파일이 모두 사라지고, 다시 읽어도 꺼져 있다
  assert.equal((await svc.act({type: 'off', key: on.key})).ok, true);
  assert.equal(p.ledgerBytes(), '');
  const again = await svc.view();
  assert.deepEqual([again.on, again.state, again.last], [false, 'off', undefined]);
  p.add(`${NUMBER_B}_261218_110000.m4a`);
  await svc.snapshot(); await svc.settle();
  assert.equal(stt.calls.length, 1);
});

test('계정이 바뀐 뒤 늦게 닿은 켜기는 거절하고, 다른 계정의 장부에 닿지 않는다', async () => {
  const p = place(), acct = account('acct-a');
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt: fakeStt(), now, gapMs: 0});
  const seen = await svc.view();
  acct.become('acct-b');
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT, key: seen.key})).code, 'AUTH_CHANGED');
  assert.equal((await svc.act({type: 'off', key: seen.key})).code, 'AUTH_CHANGED');
  assert.equal(p.ledgerBytes(), '');
  assert.equal((await svc.view()).on, false);
  // 로그아웃이면 읽지도 켜지도 않는다
  acct.state.signedIn = false;
  assert.equal((await svc.view()).code, 'SIGN_IN_REQUIRED');
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT, key: seen.key})).code, 'SIGN_IN_REQUIRED');
});

test('첫 판 장부(켠 칸 없음)와 옛 안내로 켠 장부는 꺼진 것으로 보고 지운다', async () => {
  for (const on of [undefined, {consent: CALLS_CONSENT + 1}]) {
    const p = place(), acct = account();
    p.add(`${NUMBER_A}_261218_100000.m4a`);
    const stt = fakeStt();
    const svc = service(p, acct, stt, {on: false});
    await run(service(p, acct, fakeStt())); // 한 번 켜서 장부를 만든다
    const dir = path.join(p.userData, 'SolioCalls');
    const ledger = fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => !/"owner"/.test(fs.readFileSync(f, 'utf8')));
    const doc = JSON.parse(fs.readFileSync(ledger, 'utf8'));
    if (on) doc.on = on; else delete doc.on;
    fs.writeFileSync(ledger, JSON.stringify(doc));
    const v = await svc.view();
    assert.deepEqual([v.ok, v.on], [true, false]);
    await svc.settle();
    assert.equal(stt.calls.length, 0);
    assert.equal(p.ledgerBytes(), '');
  }
});

test('이 판에서 쓸 수 없으면 구역을 세우지 않고 켜기도 거절한다', async () => {
  const p = place(), acct = account();
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt: fakeStt(), now, enabled: () => false});
  assert.deepEqual(await svc.view(), {ok: false, code: 'NOT_AVAILABLE'});
  assert.deepEqual(await svc.act({type: 'on', consent: CALLS_CONSENT, key: 'a'.repeat(16)}), {ok: false, code: 'NOT_AVAILABLE'});
});

test('켜 둔 채 받아쓰는 사이에 끄면 끝난 결과를 적지 않고 장부를 다시 만들지 않는다', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let release;
  const stt = fakeStt({[`${NUMBER_A}_261218_100000.m4a`]: () => new Promise(r => { release = r; })});
  const svc = service(p, acct, stt);
  await svc.snapshot();
  await until(() => release);
  const v = await svc.view();
  assert.equal((await svc.act({type: 'off', key: v.key})).ok, true);
  release({state: 'done', topics: ['주차'], refused: false});
  await svc.settle();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(p.ledgerBytes(), '');
});

/* ── 3판 교차 검수 지적 뒤에 더한 시험(12-19, 사슬 solio-calls-v3-1219) ── */
const {fsp} = require('../src/solio-member-file.cjs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* 파일 일을 그대로 하되 어떤 경로를 열었는지 적고, 원하면 한 일을 막거나 멈춘다 */
function watchedIo(hook = () => null) {
  const seen = [];
  const io = new Proxy(fsp, {get(t, k) {
    const f = t[k];
    if (typeof f !== 'function') return f;
    return (...a) => { seen.push([k, String(a[0])]); const h = hook(k, a); return h ? h.then(() => f.apply(t, a)) : f.apply(t, a); };
  }});
  return {io, seen, phone: () => seen.filter(([, p]) => p.includes('CrossDevice'))};
}
const ledgerPath = p => { const dir = path.join(p.userData, 'SolioCalls'); return fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => !/"owner"/.test(fs.readFileSync(f, 'utf8'))); };
const ownerPath = p => { const dir = path.join(p.userData, 'SolioCalls'); return fs.readdirSync(dir).map(n => path.join(dir, n)).find(f => /"owner"/.test(fs.readFileSync(f, 'utf8'))); };

test('켜기 전과 쓸 수 없는 판에서는 휴대폰 폴더(CrossDevice)를 한 번도 열지 않는다(GA13)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  for (const enabled of [() => true, () => false]) {
    const w = watchedIo();
    const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, io: w.io, stt: fakeStt(), now, gapMs: 0, enabled});
    await svc.view(); await svc.snapshot(); await svc.settle();
    assert.deepEqual(w.phone(), [], String(enabled()));
  }
  assert.deepEqual(await findCallFolder(fsp, p.home, () => false), {state: 'cancelled'});
});

test('켜 둔 장부가 상하면 끈 것으로 보지 않고 저장소 문제로 알리며, 주인 파일을 놓지 않아 다른 계정이 켜지 못한다(GA2)', async () => {
  const p = place(), acctA = account('acct-a');
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, acctA, fakeStt()));
  fs.writeFileSync(ledgerPath(p), '{상한 장부');
  const stt = fakeStt();
  const a = createPhoneCalls({userData: p.userData, getAuthState: acctA.get, home: p.home, stt, now, gapMs: 0});
  const v = await a.view();
  assert.deepEqual([v.ok, v.on, v.state], [true, true, 'storage']);
  await a.settle();
  assert.equal(stt.calls.length, 0);
  assert.ok(ownerPath(p), '주인 파일이 남아 있다');
  // 같은 PC의 다른 계정은 켜도 휴대폰 녹음을 읽지 못한다
  const acctB = account('acct-b'), sttB = fakeStt();
  const b = service(p, acctB, sttB, {gapMs: 0});
  await run(b);
  assert.equal((await b.view()).state, 'other-account');
  await b.settle(); // 보기는 새 점검도 부른다. 그 점검이 도는 사이에 앞 계정이 끄면 이 계정이 빈자리를 잡아, 아래에서 남의 주인 파일을 보게 된다
  assert.equal(sttB.calls.length, 0);
  // 그 계정 사람이 끄면 상한 장부와 주인 파일이 함께 지워진다
  assert.equal((await a.act({type: 'off', key: v.key})).ok, true);
  assert.equal(ownerPath(p), undefined);
  assert.deepEqual([(await a.view()).on], [false]);
});

test('끄기에서 장부를 지우지 못해도 다시 읽을 때 켜진 것으로 돌아가지 않고 녹음을 더 읽지 않으며, 다음 점검에서 다시 지운다(GA3)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let stuck = false;
  const w = watchedIo(k => (k === 'rm' && stuck ? Promise.reject(Object.assign(new Error('EBUSY'), {code: 'EBUSY'})) : null));
  const stt = fakeStt();
  const svc = service(p, acct, stt, {io: w.io, gapMs: 0});
  await run(svc);
  assert.equal(stt.calls.length, 1);
  const v = await svc.view();
  stuck = true;
  assert.deepEqual(await svc.act({type: 'off', key: v.key}), {ok: false, code: 'STORAGE'});
  assert.ok(p.ledgerBytes().length > 0, '지우지 못한 장부가 남아 있다');
  assert.ok(!p.ledgerBytes().includes('"on"'), '남은 장부도 켠 칸은 빠져 있다(2회차 GA6)');
  p.add(`${NUMBER_B}_261218_110000.m4a`);
  const before = w.phone().length;
  assert.deepEqual(await svc.view(), {ok: false, code: 'STORAGE'});
  await svc.snapshot(); await svc.settle();
  assert.equal(stt.calls.length, 1);
  assert.equal(w.phone().length, before);
  stuck = false;
  const after = await svc.view();
  assert.deepEqual([after.ok, after.on], [true, false]);
  assert.equal(p.ledgerBytes(), '');
});

test('켜기와 끄기, 점검이 겹쳐도 마지막 부탁대로 남는다(GA4)', async () => {
  const p = place(), acct = account();
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt: fakeStt(), now, gapMs: 0});
  const v = await svc.view(); // 꺼진 계정을 읽어 지운 표시가 남는다
  const [on, off] = await Promise.all([svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key}), svc.act({type: 'off', key: v.key})]);
  assert.deepEqual([on.ok, off.ok], [true, true]);
  await svc.settle();
  assert.equal(p.ledgerBytes(), '');
  assert.equal((await svc.view()).on, false);
  // 켜는 사이에 점검이 읽어도 켠 장부를 지우지 않는다
  const [again] = await Promise.all([svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key}), svc.snapshot(), svc.view()]);
  assert.equal(again.ok, true);
  await svc.settle();
  assert.equal((await svc.view()).on, true);
  assert.ok(p.ledgerBytes().includes('"on"'));
});

test('녹음 목록을 읽는 사이에 끄면 남은 녹음의 크기와 시각을 더 읽지 않는다(GA5)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`); p.add(`${NUMBER_B}_261218_090000.m4a`);
  let hold = null, open = null;
  const w = watchedIo((k, a) => (k === 'lstat' && String(a[0]).startsWith(p.folder) && !hold ? (hold = new Promise(r => { open = r; })) : null));
  const svc = service(p, acct, fakeStt(), {io: w.io, gapMs: 0});
  await svc.snapshot();
  for (let i = 0; !open && i < 400; i++) await sleep(5);
  assert.ok(open, '첫 녹음의 시각을 읽는 자리에서 멈췄다');
  const v = await svc.view();
  assert.equal((await svc.act({type: 'off', key: v.key})).ok, true);
  open();
  await svc.settle();
  assert.equal(w.seen.filter(([k, f]) => k === 'lstat' && f.startsWith(p.folder)).length, 1);
  assert.equal(p.ledgerBytes(), '');
});

test('묻는 말이 없던 통화도 받아쓴 수에 들어 내 가게의 수와 영업 봇 일지의 수가 같다(GA7)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`); p.add(`${NUMBER_B}_261218_090000.m4a`);
  const svc = service(p, acct, fakeStt({[`${NUMBER_B}_261218_090000.m4a`]: {state: 'empty'}}), {gapMs: 0});
  await run(svc);
  const v = await svc.view();
  assert.deepEqual([v.read, v.last.n], [2, 2]);
  assert.equal((await svc.snapshot()).rows.length, 1); // 반복 질문으로 넘기는 줄은 물은 말이 있던 통화뿐이다
});

test('손봐야 할 상태가 이어지는 동안은 시작한 때가 그대로이고, 풀렸다가 다시 생기면 새로 시작한다(GA8)', async () => {
  const p = place(), acct = account();
  const link = path.join(p.home, 'CrossDevice'), away = path.join(p.home, 'CrossDevice-away');
  fs.renameSync(link, away);
  const svc = service(p, acct, fakeStt(), {gapMs: 0});
  await run(svc);
  const a = await svc.view(); await svc.settle();
  await sleep(5); await run(svc);
  const b = await svc.view(); await svc.settle();
  assert.deepEqual([a.state, b.state], ['no-link', 'no-link']);
  assert.ok(a.since > 0 && b.since === a.since);
  fs.renameSync(away, link);
  await sleep(5); await run(svc);
  assert.equal((await svc.view()).state, 'ready'); await svc.settle();
  fs.renameSync(link, away);
  await sleep(5); await run(svc);
  const c = await svc.view(); await svc.settle();
  assert.equal(c.state, 'no-link');
  assert.ok(c.since > a.since);
});

test('끈 뒤에도 물린 회차가 실제로 끝날 때까지 settle이 기다린다(GA12)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let release = null;
  const stt = fakeStt({[`${NUMBER_A}_261218_100000.m4a`]: () => new Promise(r => { release = r; })});
  const svc = service(p, acct, stt, {gapMs: 0});
  await svc.snapshot();
  for (let i = 0; !release && i < 400; i++) await sleep(5);
  assert.ok(release, '받아쓰기가 시작됐다');
  const v = await svc.view();
  assert.equal((await svc.act({type: 'off', key: v.key})).ok, true);
  let settled = false;
  const waiting = svc.settle().then(() => { settled = true; });
  await sleep(30);
  assert.equal(settled, false);
  release({state: 'done', topics: ['주차'], refused: false});
  await waiting;
  assert.equal(p.ledgerBytes(), '');
});

test('상한 주인 파일은 지우지 않고, 켠 계정의 끄기는 저장소 문제로 알리되 켜지 않은 계정의 읽기는 막지 않는다(카본 A3, 2회차 GA2)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, acct, fakeStt()));
  const owner = ownerPath(p);
  fs.writeFileSync(owner, '{상한 주인');
  // 켠 계정은 저장소 문제로 알리고 녹음을 더 읽지 않는다
  const stt = fakeStt();
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt, now, gapMs: 0});
  p.add(`${NUMBER_B}_261218_110000.m4a`);
  await svc.snapshot(); await svc.settle();
  const v = await svc.view();
  assert.deepEqual([v.on, v.state], [true, 'storage']);
  assert.equal(stt.calls.length, 0);
  // 끄면 그 계정의 장부는 지우고, 상한 주인 파일은 놓지 못했으니 성공이라고 하지 않는다
  assert.deepEqual(await svc.act({type: 'off', key: v.key}), {ok: false, code: 'STORAGE'});
  assert.ok(fs.existsSync(owner));
  assert.ok(!p.ledgerBytes().includes('"on"'));
  // 다시 읽으면 꺼진 구역이다(녹음은 더 읽지 않는다)
  assert.deepEqual([(await svc.view()).on], [false]);
  // 켜지 않은 다른 계정도 꺼진 구역을 그대로 본다
  const other = createPhoneCalls({userData: p.userData, getAuthState: account('acct-b').get, home: p.home, stt: fakeStt(), now, gapMs: 0});
  const o = await other.view();
  assert.deepEqual([o.ok, o.on], [true, false]);
});

test('켜는 사이에 회원 자료 지우기가 돌면 장부를 쓰지 않는다(카본 A1)', async () => {
  const p = place(), acct = account();
  let hold = false, open = null;
  const w = watchedIo(k => (k === 'mkdir' && hold ? new Promise(r => { open = r; }) : null));
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, io: w.io, stt: fakeStt(), now, gapMs: 0});
  const v = await svc.view();
  hold = true;
  const turning = svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key});
  for (let i = 0; !open && i < 400; i++) await sleep(5);
  assert.ok(open, '장부를 쓰기 직전에 멈췄다');
  hold = false;
  await svc.forget('acct-a');
  open();
  assert.deepEqual(await turning, {ok: false, code: 'AUTH_CHANGED'});
  await svc.settle();
  assert.equal(p.ledgerBytes(), '');
});

/* ── 3판 둘째 회차 검수 뒤에 더한 시험(12-19, 사슬 solio-calls-v3-1219b) ── */
test('점검을 부른 뒤 차례를 기다리는 사이에 계정이 바뀌면 바뀐 계정의 줄을 넘기지 않는다(2회차 GA1)', async () => {
  const p = place(), acct = account('acct-b');
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt: fakeStt(), now, gapMs: 0});
  const v = await svc.view();
  assert.equal((await svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key})).ok, true);
  await svc.settle();
  assert.equal((await svc.snapshot()).rows.length, 1);
  acct.become('acct-a');
  const asked = svc.snapshot(); // 꺼진 계정 A의 점검
  acct.become('acct-b');
  const got = await asked;
  assert.deepEqual([got.on, got.rows.length], [false, 0]);
  await svc.settle();
});

test('켜기를 부른 뒤 차례를 기다리는 사이에 회원 자료 지우기가 돌면 장부를 쓰지 않는다(2회차 GA4)', async () => {
  const p = place(), acct = account();
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt: fakeStt(), now, gapMs: 0});
  const v = await svc.view();
  const turning = svc.act({type: 'on', consent: CALLS_CONSENT, key: v.key});
  await svc.forget('acct-a');
  assert.deepEqual(await turning, {ok: false, code: 'AUTH_CHANGED'});
  await svc.settle();
  assert.equal(p.ledgerBytes(), '');
});

test('끄기에서 장부를 지우지 못하고 앱을 다시 열어도 켠 칸이 빠진 장부라 녹음을 읽지 않는다(2회차 GA6)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let stuck = false;
  const w = watchedIo(k => (k === 'rm' && stuck ? Promise.reject(Object.assign(new Error('EBUSY'), {code: 'EBUSY'})) : null));
  const stt = fakeStt();
  const svc = service(p, acct, stt, {io: w.io, gapMs: 0});
  await run(svc);
  const v = await svc.view();
  stuck = true;
  assert.deepEqual(await svc.act({type: 'off', key: v.key}), {ok: false, code: 'STORAGE'});
  // 앱을 다시 연다(메모리의 끄기 표시가 없다)
  p.add(`${NUMBER_B}_261218_110000.m4a`);
  const stt2 = fakeStt();
  const again = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, io: w.io, stt: stt2, now, gapMs: 0});
  assert.deepEqual(await again.view(), {ok: false, code: 'STORAGE'});
  await again.snapshot(); await again.settle();
  assert.equal(stt2.calls.length, 0);
  stuck = false;
  assert.deepEqual([(await again.view()).on], [false]);
  assert.equal(p.ledgerBytes(), '');
});

test('모르는 판의 장부는 끈 것으로 보지 않고 저장소 문제로 알리며, 시작한 때가 있다(2회차 GA3, GA7)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(p, acct, fakeStt()));
  const doc = JSON.parse(fs.readFileSync(ledgerPath(p), 'utf8'));
  fs.writeFileSync(ledgerPath(p), JSON.stringify({...doc, version: 3}));
  const stt = fakeStt();
  const svc = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, stt, now, gapMs: 0});
  const v = await svc.view();
  assert.deepEqual([v.ok, v.on, v.state], [true, true, 'storage']);
  assert.ok(v.since > 0);
  await svc.settle();
  assert.equal(stt.calls.length, 0);
  assert.ok(ownerPath(p), '주인 파일이 남아 있다');
  // 같은 일이 이어지면 시작한 때도 그대로다
  assert.equal((await svc.view()).since, v.since);
});

test('장부를 덮지도 지우지도 못하는 저장소에서는 앱을 다시 열어도 녹음을 한 통도 열지 않는다(3회차 GPT GA2)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let stuck = false;
  const refuse = () => Promise.reject(Object.assign(new Error('EPERM'), {code: 'EPERM'}));
  // 읽기는 되고 덮어쓰기(임시 파일 만들기)와 지우기만 막힌 저장소
  const w = watchedIo((k, a) => (stuck && (k === 'rm' || (k === 'open' && String(a[0]).endsWith('.tmp'))) ? refuse() : null));
  const svc = service(p, acct, fakeStt(), {io: w.io, gapMs: 0});
  await run(svc);
  const v = await svc.view();
  stuck = true;
  assert.deepEqual(await svc.act({type: 'off', key: v.key}), {ok: false, code: 'STORAGE'});
  assert.ok(p.ledgerBytes().includes('"on"'), '덮지 못해 켠 칸이 남았다');
  // 앱을 다시 연다. 새 녹음이 있어도 장부를 쓸 수 없으니 열지 않는다
  p.add(`${NUMBER_B}_261218_110000.m4a`);
  const stt2 = fakeStt();
  const again = createPhoneCalls({userData: p.userData, getAuthState: acct.get, home: p.home, io: w.io, stt: stt2, now, gapMs: 0});
  const opened = w.phone().length;
  await again.snapshot(); await again.settle();
  assert.equal(stt2.calls.length, 0);
  assert.equal((await again.view()).state, 'storage');
  assert.equal(w.phone().length, opened, '다시 연 앱은 휴대폰 폴더 이름도 읽지 않는다(설계 검토 1219)');
});

/* Windows는 읽는 손잡이가 열린 파일을 이름 바꾸기로 덮지 못한다(EPERM). 그 꼴을 흉내 내는 대역(설계 검토 1219 뒤 찾음) */
function windowsIo() {
  const {fsp: real, READ_FLAGS} = require('../src/solio-member-file.cjs');
  const open = new Map(), key = f => path.resolve(String(f)).toLowerCase();
  let refused = 0;
  const io = new Proxy(real, {get(t, k) {
    if (k === 'renameSync') return (a, b) => { if (open.get(key(b))) { refused++; throw Object.assign(new Error('EPERM'), {code: 'EPERM'}); } return fs.renameSync(a, b); };
    if (k === 'open') return async (f, flags, ...r) => {
      const h = await real.open(f, flags, ...r);
      if (flags !== READ_FLAGS) return h;
      open.set(key(f), (open.get(key(f)) || 0) + 1);
      const close = h.close.bind(h);
      h.close = async () => { open.set(key(f), open.get(key(f)) - 1); return close(); };
      await sleep(5); // 읽는 손잡이가 잠깐 열려 있다
      return h;
    };
    const f = t[k];
    return typeof f === 'function' ? f.bind(t) : f;
  }});
  return {io, refused: () => refused};
}

test('화면이 장부를 읽는 사이에도 회차의 저장이 저장소 문제로 떨어지지 않는다(Windows 읽기 손잡이)', async () => {
  const p = place(), acct = account();
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  p.add(`${NUMBER_B}_261218_110000.m4a`);
  const w = windowsIo(), stt = fakeStt();
  const svc = service(p, acct, stt, {io: w.io, gapMs: 0});
  await svc.view();
  // 켜자마자 화면이 바뀜 알림을 받고 여러 번 다시 읽는다
  await Promise.all(Array.from({length: 12}, () => svc.view()));
  await svc.settle();
  const got = await svc.view();
  await svc.settle();
  assert.equal(w.refused(), 0, '이름 바꾸기가 열린 읽기 손잡이에 막혔다');
  assert.equal(got.state, 'ready');
  assert.equal(stt.calls.length, 2);
});

/* ── 4판(12-19): 받아쓰기 파일을 한 번 받는 PC ── */
test('휴대폰의 녹음 폴더를 찾기 전에는 받아쓰기 파일을 받지 않고, 찾으면 받아쓸 통화가 없어도 받으며 받는 만큼 수를 보인다', async () => {
  const p = place(), acct = account(), asked = [];
  let go, notes = 0;
  const stt = {...fakeStt(), ready: ({onGet}) => { asked.push(1); onGet(0); onGet(40); onGet(40); return new Promise(r => { go = r; }); }};
  const away = path.join(p.root, 'away');
  fs.renameSync(path.join(p.home, 'CrossDevice'), away);
  const svc = service(p, acct, stt, {gapMs: 0, onChanged: () => { notes++; }});
  await run(svc);
  assert.equal(asked.length, 0);
  fs.renameSync(away, path.join(p.home, 'CrossDevice'));
  p.add(`통화 녹음 가족_261218_100000.m4a`);
  await svc.snapshot();
  await until(() => go);
  const before = notes;
  assert.ok(before >= 2);
  const v = await svc.view();
  assert.deepEqual([v.state, v.percent, v.pending, v.busy], ['getting', 40, 0, undefined]);
  go(true);
  await svc.settle();
  assert.deepEqual([(await svc.view()).percent, stt.calls.length], [undefined, 0]);
});

test('받아쓰는 동안에는 받아쓰는 중으로 알리고 기다리는 수가 한 통씩 준다', async () => {
  const p = place(), acct = account(), seen = [];
  p.add(`${NUMBER_A}_261218_100000.m4a`); p.add(`${NUMBER_B}_261218_110000.m4a`);
  let svc;
  const stt = {...fakeStt(), transcribe: async () => { const v = await svc.view(); seen.push([v.state, v.busy, v.pending]); return {state: 'empty'}; }};
  svc = service(p, acct, stt);
  await run(svc);
  assert.deepEqual(seen, [['ready', true, 2], ['ready', true, 1]]);
  const done = await svc.view();
  assert.deepEqual([done.state, done.busy, done.pending], ['ready', undefined, 0]);
});

test('다섯 통이 넘으면 사람이 화면을 다시 열지 않아도 쉬었다가 남은 통화를 잇고, 하루 몫을 다 쓰면 남은 통화가 있어도 더 잇지 않는다', async t => {
  const p = place(), acct = account(), stt = fakeStt(), c = clock(t);
  for (let i = 0; i < PER_DAY + 2; i++) p.add(`${NUMBER_A}_261218_10${String(i).padStart(2, '0')}00.m4a`);
  const svc = service(p, acct, stt);
  await run(svc);
  assert.equal(stt.calls.length, PER_RUN);
  for (let n = 2; n * PER_RUN <= PER_DAY; n++) { await c.pass(svc, 2 * MIN, () => stt.calls.length >= n * PER_RUN); assert.equal(stt.calls.length, n * PER_RUN); }
  for (let i = 0; i < 3; i++) await c.idle(svc, 20 * MIN);
  assert.equal(stt.calls.length, PER_DAY);
  const v = await svc.view();
  assert.deepEqual([v.read, v.pending], [PER_DAY, 2]);
});

test('받지 못한 받아쓰기 파일은 뒤에 스스로 다시 받아 보고, 또 못 받아도 같은 일로 남는다. 끄면 다시 해 보지 않는다', async t => {
  const p = place(), acct = account(), c = clock(t);
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let tries = 0;
  const stt = {...fakeStt(), ready: async ({onGet}) => { onGet(10); return ++tries < 3 ? {why: 'offline'} : true; }};
  const svc = service(p, acct, stt);
  await run(svc);
  const first = await svc.view(); // 1분 안에 다시 본 것이라 새 회차를 열지 않는다
  assert.deepEqual([first.state, tries], ['stt-offline', 1]);
  await c.idle(svc, 5 * MIN);
  assert.equal(tries, 1);
  await c.pass(svc, 6 * MIN, () => tries === 2);
  const second = await svc.view();
  assert.deepEqual([second.state, second.since, tries], ['stt-offline', first.since, 2]);
  await c.pass(svc, 11 * MIN, () => stt.calls.length === 1);
  assert.deepEqual([tries, stt.calls.length], [3, 1]);
  const q = place(), b = account();
  q.add(`${NUMBER_A}_261218_100000.m4a`);
  let asked = 0;
  const down = service(q, b, {...fakeStt(), ready: async () => { asked++; return {why: 'offline'}; }});
  await run(down);
  await down.act({type: 'off', key: (await down.view()).key});
  for (let i = 0; i < 3; i++) await c.idle(down, 20 * MIN);
  assert.equal(asked, 1);
});

/* 이름과 크기는 보이는데 내용만 읽히지 않는 녹음들 */
const farIo = (far, tried = []) => ({...fs.promises, open: async (file, ...rest) => { const n = path.basename(file); if (n.endsWith('.m4a')) tried.push(n); if (far.has(n)) throw Object.assign(new Error('멀다'), {code: 'EIO'}); return fs.promises.open(file, ...rest); }});
const farStt = () => ({...fakeStt(), tried: []});

test('읽히지 않는 최신 녹음이 다섯 통이어도 그다음 녹음까지 스스로 간다', async t => {
  const p = place(), acct = account(), c = clock(t), far = new Set();
  for (let i = 0; i < PER_RUN + 1; i++) { const n = `${NUMBER_A}_261218_10000${i}.m4a`, at = new Date(now().getTime() - i * 1000); p.add(n, at); if (i < PER_RUN) far.add(n); }
  const stt = farStt(), svc = service(p, acct, stt, {io: farIo(far, stt.tried)});
  await run(svc);
  assert.deepEqual([stt.calls.length, (await svc.view()).state], [0, 'no-link']);
  await c.idle(svc, 9 * MIN); // 하나도 읽히지 않으면 1분마다 다시 열지 않고 10분을 쉰다
  assert.equal(stt.tried.length, PER_RUN);
  await c.pass(svc, 2 * MIN, () => stt.calls.length === 1);
  assert.deepEqual(stt.calls, [`${NUMBER_A}_261218_10000${PER_RUN}.m4a`]);
  // 모두 한 번씩 해 본 뒤에는 오래전에 해 본 것부터 돌아가며 본다
  assert.equal(new Set(stt.tried.slice(0, PER_RUN + 1)).size, PER_RUN + 1);
  assert.doesNotMatch(p.ledgerBytes(), /"failed"/);
});

test('한 통만 읽히지 않아도 사람이 다시 열지 않고 10분 뒤 이어서 받아쓴다', async t => {
  const p = place(), acct = account(), c = clock(t), far = new Set([`${NUMBER_A}_261218_100000.m4a`]);
  p.add(`${NUMBER_A}_261218_100000.m4a`); p.add(`${NUMBER_B}_261218_090000.m4a`);
  const stt = farStt(), svc = service(p, acct, stt, {io: farIo(far, stt.tried)});
  await run(svc);
  const v = await svc.view();
  assert.deepEqual([v.state, v.read, v.pending], ['ready', 1, 1]);
  await c.idle(svc, 9 * MIN);
  assert.equal(stt.tried.length, 2);
  far.clear();
  await c.pass(svc, 2 * MIN, () => stt.calls.length === 2);
  const done = await svc.view();
  assert.deepEqual([done.state, done.read, done.pending], ['ready', 2, 0]);
});

test('내용이 계속 읽히지 않는 동안은 같은 일로 남고, 한 통이라도 읽은 뒤 다시 끊기면 새 일이 된다', async t => {
  const p = place(), acct = account(), c = clock(t), far = new Set([`${NUMBER_A}_261218_100000.m4a`]);
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const stt = farStt(), svc = service(p, acct, stt, {io: farIo(far, stt.tried)});
  await run(svc);
  const first = await svc.view();
  assert.equal(first.state, 'no-link');
  for (let n = 2; n <= 3; n++) { await c.pass(svc, 11 * MIN, () => stt.tried.length === n); const v = await svc.view(); assert.deepEqual([v.state, v.since], ['no-link', first.since]); }
  far.clear();
  await c.pass(svc, 11 * MIN, () => stt.calls.length === 1);
  assert.equal((await svc.view()).state, 'ready');
  far.add(`${NUMBER_B}_261218_110000.m4a`); p.add(`${NUMBER_B}_261218_110000.m4a`);
  t.mock.timers.tick(11 * MIN);
  await run(svc);
  const again = await svc.view();
  assert.equal(again.state, 'no-link');
  assert.notEqual(again.since, first.since);
});

test('계속 읽히지 않거나 실행기가 열리지 않는 동안에는 받아쓰는 중이라고 했다가 되돌리지 않는다', async t => {
  clock(t);
  const name = `${NUMBER_A}_261218_100000.m4a`;
  for (const [why, gets] of [['no-link', false], ['no-stt', false], ['no-stt', true]]) { // gets: 실행기 파일을 다시 받은 뒤에 또 열리지 않는다
    const p = place(), acct = account(), seen = [];
    p.add(name);
    let bad = true, svc = null;
    // 앱이 녹음을 열거나 실행기를 띄우는 바로 그때 화면이 읽는 상태
    const look = async () => { seen.push((await svc.snapshot()).state); };
    const io = {...fs.promises, open: async (file, ...rest) => { if (path.basename(file) === name) { await look(); if (bad && why === 'no-link') throw Object.assign(new Error('멀다'), {code: 'EIO'}); } return fs.promises.open(file, ...rest); }};
    const stt = {...fakeStt(), ready: async ({onGet}) => { if (gets) { onGet(37); assert.equal((await svc.snapshot()).percent, 37); } return true; }, transcribe: async () => { await look(); if (bad) throw Object.assign(new Error('x'), {code: 'STT_SETUP'}); return {state: 'empty'}; }};
    svc = service(p, acct, stt, {io});
    await run(svc);
    const first = await svc.view();
    assert.equal(first.state, why);
    seen.length = 0;
    for (let i = 0; i < 2; i++) { t.mock.timers.tick(11 * MIN); await run(svc); }
    assert.ok(seen.length >= 2 && seen.every(x => x === why), why + ': ' + seen);
    assert.equal((await svc.view()).since, first.since);
    bad = false;
    t.mock.timers.tick(11 * MIN);
    await run(svc);
    const done = await svc.view();
    assert.deepEqual([done.state, done.read, done.pending], ['ready', 1, 0], why);
  }
});

test('받기가 끝나면 이미 풀린 앞의 까닭을 다시 보이지 않고 받아쓰는 중으로 넘어간다', async t => {
  clock(t);
  for (const why of ['', 'offline', 'space']) { // 처음 켠 때, 받지 못한 뒤, 저장 공간이 모자랐던 뒤
    const p = place(), seen = [];
    p.add(`${NUMBER_A}_261218_100000.m4a`);
    let bad = why !== '', svc = null;
    const look = async () => { const v = await svc.view(); seen.push([v.state, v.busy, v.pending]); };
    const io = {...fs.promises, open: async (file, ...rest) => { if (file.endsWith('.m4a')) await look(); return fs.promises.open(file, ...rest); }};
    const stt = {...fakeStt(), ready: async ({onGet}) => { if (bad) return {why}; onGet(99); assert.equal((await svc.snapshot()).state, 'getting'); return true; }, transcribe: async () => { await look(); return {state: 'empty'}; }};
    svc = service(p, account(), stt, {io});
    await run(svc);
    if (bad) { assert.equal((await svc.view()).state, 'stt-' + why); bad = false; t.mock.timers.tick(11 * MIN); await run(svc); }
    assert.deepEqual(seen, [['ready', true, 1], ['ready', true, 1]], why);
  }
});

test('회차가 상태를 바꿀 때마다 알려, 알림 뒤에 읽은 화면이 지금 상태와 늘 같다', async t => {
  clock(t);
  const p = place(), far = new Set(), at = {};
  let svc = null, step = '', why = '', gets = false, broken = false, screen = null, reading = Promise.resolve();
  const pick = v => [v.state, v.busy === true, v.pending, v.percent];
  const look = async where => { await reading; const v = pick(await svc.view()); assert.deepEqual(screen, v, step + ' ' + where); (at[step] ??= []).push([where, ...v.slice(0, 3)]); };
  const farOf = farIo(far), io = {...farOf, open: async (file, ...rest) => { if (file.endsWith('.m4a')) await look('열기'); return farOf.open(file, ...rest); }};
  const stt = {...fakeStt(), ready: async ({onGet}) => { if (gets) for (const n of [0, 40, 99]) { onGet(n); await look('받기'); } return why ? {why} : true; },
    transcribe: async () => { await look('쓰기'); if (broken) throw Object.assign(new Error('x'), {code: 'STT_SETUP'}); return {state: 'empty'}; }};
  svc = service(p, account(), stt, {io, onChanged: () => { reading = svc.view().then(v => { screen = pick(v); }); }});
  const round = async (name, ms = 0) => { step = name; if (ms) t.mock.timers.tick(ms); await run(svc); await look('끝'); };
  for (let i = 1; i <= 6; i++) p.add(`${NUMBER_A}_261218_10000${i}.m4a`);
  gets = true; await round('처음 여섯 통');
  gets = false; await round('남은 한 통', 2 * MIN);
  assert.deepEqual(at['남은 한 통'], [['열기', 'ready', true, 1], ['쓰기', 'ready', true, 1], ['끝', 'ready', false, 0]]);
  p.add(`${NUMBER_A}_261218_110000.m4a`); await round('새 한 통', 2 * MIN); // 받을 것이 없고 앞 회차가 ready, 0통으로 끝난 뒤
  assert.deepEqual(at['새 한 통'], [['열기', 'ready', true, 1], ['쓰기', 'ready', true, 1], ['끝', 'ready', false, 0]]);
  const last = `${NUMBER_A}_261218_120000.m4a`;
  far.add(last); p.add(last); await round('끊김', 2 * MIN);
  far.clear(); await round('다시 이어짐', 11 * MIN);
  assert.deepEqual(at['끊김'].at(-1), ['끝', 'no-link', false, 1]);
  assert.deepEqual(at['다시 이어짐'], [['열기', 'no-link', false, 1], ['쓰기', 'ready', true, 1], ['끝', 'ready', false, 0]]);
  broken = true; p.add(`${NUMBER_A}_261218_130000.m4a`); await round('실행기가 열리지 않음', 11 * MIN);
  broken = false; gets = true; await round('다시 받아 열림', 11 * MIN);
  assert.deepEqual(at['다시 받아 열림'].slice(-2), [['쓰기', 'no-stt', false, 1], ['끝', 'ready', false, 0]]);
  why = 'offline'; p.add(`${NUMBER_A}_261218_140000.m4a`); await round('받지 못함', 11 * MIN);
  why = ''; await round('이어 받음', 11 * MIN);
  assert.deepEqual([at['받지 못함'].at(-1), at['이어 받음'].at(-1)], [['끝', 'stt-offline', false, 1], ['끝', 'ready', false, 0]]);
});

test('다시 이어진 휴대폰이 한 통을 끝내기 전에 또 끊기면 같은 일로 남는다', async t => {
  const p = place(), acct = account(), c = clock(t), name = `${NUMBER_A}_261218_100000.m4a`, far = new Set([name]);
  p.add(name);
  let drops = 0;
  far.add(`${NUMBER_B}_261218_090000.m4a`); p.add(`${NUMBER_B}_261218_090000.m4a`, new Date(now().getTime() - 1000)); // 다음 회차에도 A 다음 차례다
  const at = [];
  const io = farIo(far), open = io.open;
  io.open = async (file, ...rest) => { if (drops && path.basename(file).startsWith(NUMBER_B)) at.push((await svc.snapshot()).state); return open(file, ...rest); };
  const svc = service(p, acct, {...fakeStt(), transcribe: async () => { drops++; far.add(name); throw Object.assign(new Error('x'), {code: 'STT_OPEN'}); }}, {io});
  await run(svc);
  const first = await svc.view();
  far.delete(name);
  await c.pass(svc, 11 * MIN, () => drops === 1);
  const v = await svc.view();
  assert.deepEqual([v.state, v.since], ['no-link', first.since]);
  assert.ok(at.length && at.every(x => x === 'no-link'), String(at)); // 끊긴 뒤에 다음 녹음을 열 때는 받아쓰는 중이 아니다
  assert.doesNotMatch(p.ledgerBytes(), /"failed"/);
});

test('다시 로그인한 뒤의 회차가 먼저 끝났으면, 늦게 멈춘 앞 회차가 그 시각을 지워 곧바로 또 열지 않는다', async t => {
  clock(t);
  const p = place(), a = account('acct-a'), name = `${NUMBER_A}_261218_100000.m4a`, far = new Set(), tried = [];
  p.add(name);
  let stop = null;
  const svc = service(p, a, {...fakeStt(), transcribe: () => new Promise((_go, no) => { stop = () => no(Object.assign(new Error('x'), {code: 'STT_CANCELLED'})); })}, {io: farIo(far, tried)});
  await svc.snapshot();
  await until(() => stop);
  far.add(name);
  a.state.signedIn = false; a.state.signedIn = true; a.state.sessionGeneration++;
  await svc.snapshot();
  await until(() => tried.length === 2);
  for (let i = 0; i < 200; i++) await new Promise(r => setImmediate(r));
  assert.equal((await svc.view()).state, 'no-link');
  stop();
  await svc.settle();
  await svc.snapshot(); await svc.snapshot();
  await svc.settle();
  assert.equal(tried.length, 2);
});

test('다른 계정에 잠깐 다녀와도 이미 끝난 결과는 1분 안에 다시 보지 않는다', async t => {
  clock(t);
  const p = place(), a = account('acct-a'), held = [];
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let saved = 0;
  const io = {...fs.promises, renameSync: (from, to) => { saved++; return fs.renameSync(from, to); }};
  const svc = service(p, a, {...fakeStt(), transcribe: () => new Promise(r => held.push(() => r({state: 'empty'})))}, {io});
  const seesOther = async () => { for (let i = 0; i < 4000; i++) if ((await svc.snapshot()).state === 'other-account') return; assert.fail('다른 계정으로 보이지 않는다'); };
  await svc.snapshot(); // acct-a가 휴대폰 녹음을 쥐고 받아쓰는 중
  await until(() => held.length === 1);
  a.become('acct-b');
  await seesOther(); // acct-b의 회차는 끝났다
  a.state.account = {synk_user_id: 'acct-a'}; a.state.sessionGeneration = 1;
  t.mock.timers.tick(2 * MIN); // 1분이 지나 acct-a의 새 회차가 돈다
  await svc.snapshot();
  await until(() => held.length === 2);
  a.state.account = {synk_user_id: 'acct-b'}; a.state.sessionGeneration = 2;
  const at = saved;
  await svc.snapshot(); // 1분이 지난 뒤라 acct-b도 새로 본다
  await until(() => saved > at);
  for (let i = 0; i < 50; i++) await svc.snapshot();
  a.state.account = {synk_user_id: 'acct-a'}; a.state.sessionGeneration = 1;
  await svc.snapshot(); // 끝내지 못한 acct-a는 바로 새로 본다
  await until(() => held.length === 3);
  a.state.account = {synk_user_id: 'acct-b'}; a.state.sessionGeneration = 2;
  const was = saved;
  assert.equal((await svc.snapshot()).state, 'other-account');
  for (const end of held) end();
  await svc.settle(); // 새로 연 회차가 있었다면 여기서 끝나 장부를 썼을 것이다
  assert.equal(saved, was); // 방금 끝난 acct-b는 다시 보지 않는다
});

test('끈 뒤에 끝난 소리 풀기를 실패로 돌려받아도 휴대폰의 녹음을 다시 열지 않는다', async () => {
  const p = place(), acct = account();
  const file = p.add(`${NUMBER_A}_261218_100000.m4a`);
  let opened = 0, stop = null;
  const io = {...fs.promises, open: async (f, ...rest) => { if (f === file) opened++; return fs.promises.open(f, ...rest); }};
  const svc = service(p, acct, {...fakeStt(), transcribe: () => new Promise((_r, no) => { stop = () => no(Object.assign(new Error('x'), {code: 'STT_OPEN'})); })}, {io});
  await svc.snapshot();
  await until(() => stop);
  const before = opened;
  await svc.act({type: 'off', key: (await svc.view()).key});
  stop();
  await svc.settle();
  assert.equal(opened, before);
});

test('이름은 보이는데 내용이 읽히지 않는 녹음은 휴대폰이 끊긴 것으로 보고 실패로 적지 않는다', async () => {
  const p = place(), acct = account();
  const far = p.add(`${NUMBER_A}_261218_100000.m4a`);
  const open = async () => { throw Object.assign(new Error('x'), {code: 'STT_OPEN'}); };
  const io = {...fs.promises, open: async (file, ...rest) => { if (file === far) throw Object.assign(new Error('멀다'), {code: 'EIO'}); return fs.promises.open(file, ...rest); }};
  const svc = service(p, acct, {...fakeStt(), transcribe: open}, {io, gapMs: 0});
  for (let i = 0; i < 3; i++) await run(svc);
  assert.equal((await svc.view()).state, 'no-link');
  assert.doesNotMatch(p.ledgerBytes(), /"failed"/);
  await svc.settle(); // 위에서 본 것으로 시작된 회차가 같은 장부를 쓰고 있다. 끝난 뒤에 다음 서비스를 연다
  // 하나만 읽히지 않으면 나머지는 받아쓴다
  p.add(`${NUMBER_B}_261218_090000.m4a`);
  const some = service(p, acct, {...fakeStt(), transcribe: async file => (file === far ? open() : {state: 'done', topics: ['주차'], refused: false})}, {io, gapMs: 0});
  await run(some);
  const v = await some.view();
  assert.deepEqual([v.state, v.read, v.pending], ['ready', 1, 1]);
  assert.doesNotMatch(p.ledgerBytes(), /"failed"/);
  // 읽히는데 열지 못하면 그 녹음의 실패다. 빈 파일도 그렇다
  const z = place();
  fs.writeFileSync(z.add(`${NUMBER_A}_261218_100000.m4a`), ''); fs.utimesSync(path.join(z.folder, `${NUMBER_A}_261218_100000.m4a`), now(), now());
  await run(service(z, account(), {...fakeStt(), transcribe: open}));
  assert.match(z.ledgerBytes(), /"failed"/);
  const q = place();
  q.add(`${NUMBER_A}_261218_100000.m4a`);
  await run(service(q, account(), {...fakeStt(), transcribe: open}));
  assert.match(q.ledgerBytes(), /"failed"/);
});

test('받는 중에 계정이 바뀌면 받던 표시를 남기지 않는다', async () => {
  const p = place(), acct = account('acct-a');
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let go = null;
  const svc = service(p, acct, {...fakeStt(), ready: ({onGet}) => { onGet(37); return new Promise(r => { go = r; }); }}, {on: true});
  await svc.snapshot();
  await until(() => go);
  const id = acct.state.account.synk_user_id;
  acct.become('acct-b');
  await svc.snapshot();
  go({why: 'cancelled'}); go = null;
  await svc.settle().catch(() => {});
  acct.become(id);
  assert.notEqual((await svc.snapshot()).percent, 37);
  // 로그아웃했다가 바로 다시 들어와도 그렇다
  const q = place(), b = account('acct-c');
  let stop = null;
  q.add(`${NUMBER_A}_261218_100000.m4a`);
  const again = service(q, b, {...fakeStt(), ready: ({onGet}) => { onGet(37); return new Promise(r => { stop = r; }); }});
  await again.snapshot();
  await until(() => stop);
  b.state.signedIn = false;
  stop({why: 'cancelled'});
  await again.settle();
  b.state.signedIn = true; b.state.sessionGeneration++;
  assert.notEqual((await again.snapshot()).percent, 37);
});

test('받거나 받아쓰는 중에 로그아웃했다가 앞 회차가 멈추기 전에 다시 들어와도 곧바로 새로 본다', async t => {
  clock(t); // 시각이 흐르지 않으니 새 회차는 1분 간격이 지나서 열린 것이 아니다
  for (const where of ['ready', 'transcribe']) for (const early of [true, false]) {
    const p = place(), a = account('acct-a'), runs = [];
    p.add(`${NUMBER_A}_261218_100000.m4a`);
    const hold = ({alive, onGet}) => { if (!runs.length) onGet?.(37); return new Promise((go, no) => runs.push({alive, go, stop: () => (where === 'ready' ? go({why: 'cancelled'}) : no(Object.assign(new Error('x'), {code: 'STT_CANCELLED'})))})); };
    const stt = {...fakeStt(), ...(where === 'ready' ? {ready: hold} : {transcribe: (_f, o) => hold(o)})};
    const svc = service(p, a, stt);
    await svc.snapshot();
    await until(() => runs.length === 1);
    a.state.signedIn = false;
    assert.equal(runs[0].alive(), false);
    if (!early) { runs[0].stop(); await svc.settle(); }
    a.state.signedIn = true; a.state.sessionGeneration++;
    assert.notEqual((await svc.snapshot()).percent, 37, where);
    await until(() => runs.length === 2);
    if (early) runs[0].stop();
    assert.equal(runs[1].alive(), true);
    runs[1].go(where === 'ready' ? true : {state: 'empty'});
    await svc.settle();
    const v = await svc.view();
    assert.deepEqual([v.state, v.read, v.pending], ['ready', 1, 0], where + early);
  }
});

test('받아쓰기 파일을 받지 못한 까닭을 상태로 나누고, 녹음은 실패로 적지 않는다', async () => {
  for (const [why, state] of [['offline', 'stt-offline'], ['space', 'stt-space'], ['setup', 'no-stt'], ['처음 보는 까닭', 'no-stt']]) {
    const p = place(), acct = account();
    p.add(`${NUMBER_A}_261218_100000.m4a`);
    const svc = service(p, acct, {...fakeStt(), ready: async () => ({why})});
    await run(svc);
    const s = await svc.snapshot();
    assert.deepEqual([s.state, s.pending, s.read], [state, 1, 0], why);
    assert.doesNotMatch(p.ledgerBytes(), /"failed"/);
  }
});

test('오래 걸리는 받기는 나아가는 동안 멈춘 회차로 물리지 않고, 나아가지 않으면 물린다', async t => {
  const p = place(), acct = account(), STUCK = 60e3;
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  const runs = [];
  const svc = service(p, acct, {...fakeStt(), ready: ({alive, onGet}) => new Promise(go => runs.push({alive, onGet, go}))}, {gapMs: 0, stuckMs: STUCK});
  // 시각은 시험이 직접 넘긴다(바쁜 PC에서도 흔들리지 않는다)
  t.mock.timers.enable({apis: ['Date'], now: Date.now()});
  await svc.snapshot();
  await until(() => runs.length);
  for (let i = 1; i <= 4; i++) { t.mock.timers.tick(STUCK - 1000); runs[0].onGet(i); await svc.snapshot(); }
  assert.deepEqual([runs.length, runs[0].alive()], [1, true]);
  t.mock.timers.tick(STUCK + 1000);
  await svc.snapshot();
  await until(() => !(runs.length < 2));
  assert.equal(runs[0].alive(), false);
  for (const r of runs) r.go({why: 'cancelled'});
  await svc.settle();
});

test('휴대폰 녹음을 읽던 계정이 끄면 받아쓰기 파일도 지우고, 다른 계정이 끄면 그대로 둔다', async () => {
  const p = place(), a = account('acct-a'), b = account('acct-b');
  p.add(`${NUMBER_A}_261218_100000.m4a`);
  let cleared = 0;
  const stt = () => ({...fakeStt(), clear: async () => { cleared++; }});
  const mine = service(p, a, stt()), other = service(p, b, stt());
  await run(mine); await run(other);
  assert.equal((await other.snapshot()).state, 'other-account');
  const off = async svc => svc.act({type: 'off', key: (await svc.view()).key});
  assert.equal((await off(other)).ok, true);
  assert.equal(cleared, 0);
  assert.equal((await off(mine)).ok, true);
  assert.equal(cleared, 1);
  // 지우기가 실패하거나 끝나지 않아도 끄기는 끝난다
  const q = place(), c = account();
  q.add(`${NUMBER_A}_261218_100000.m4a`);
  const stuck = service(q, c, {...fakeStt(), clear: () => new Promise(() => {})});
  await run(stuck);
  assert.equal((await off(stuck)).ok, true);
});
