'use strict';
// Wave 2C — 공용 계정 임대(tools/lib/계정임대.cjs) · 로컬 워커 임대 · 원격 --슬롯범위 · 0토큰 자원 장부(tools/자원장부.js) · origin-build 2트랙 예약.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const 임대 = require('../tools/lib/계정임대.cjs');
const 원격 = require('../tools/원격오푸스워커.js');
const 장부 = require('../tools/자원장부.js');
const C = require('../tools/클로드예약/lib/공통.js');
const 이관 = require('../tools/클로드예약/이관.js');
const { runScheduledTask } = require('../tools/클로드예약/실행.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');
const { cpuWindow, machineLoad, loaded, loadText } = require('./_부하판정.cjs');

const 워커 = path.join(__dirname, '..', 'tools', '오푸스워커.js');
const 장부CLI = path.join(__dirname, '..', 'tools', '자원장부.js');

const 임시 = (t, 이름) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `synk-w2c-${이름}-`));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  return d;
};
const 계정 = (뿌리, 폴더, email) => {
  const configDir = path.join(뿌리, 'accounts', 폴더);
  fs.mkdirSync(configDir, { recursive: true });
  return { 이름: 폴더, configDir, folder: 폴더, email };
};
/** 이미 끝난 프로세스의 PID — 죽은 임대를 만든다. */
const 죽은PID = () => spawnSync(process.execPath, ['-e', '0']).pid;

// ───────────────────────── 1) 공용 계정 임대 ─────────────────────────

test('계정임대 · 로컬(slot NULL)과 원격(slot 1)이 같은 DB에서 같은 계정을 노리면 두 번째는 곧바로 건너뛰고 다른 계정을 잡는다', t => {
  const 뿌리 = 임시(t, 'lease');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com');
  임대.임대표초기화(db);
  const 원격잡음 = 임대.계정빌리기(db, { 후보목록: [A, B], 작업ID: 'c-1-aaaa', 슬롯: 1 });
  assert.equal(원격잡음.계정, A);
  const 로컬ID = 임대.로컬작업ID();
  assert.match(로컬ID, /^local-\d+-[0-9a-f]{8}$/);
  const 로컬첫 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 로컬ID, 슬롯: null });
  assert.equal(로컬첫.계정, null, '원격이 쥔 계정을 로컬이 또 빌렸다');
  assert.deepEqual(로컬첫.건너뛴점유, [{ 이름: 'claude-aaa', 작업: 'c-1-aaaa' }]);
  const 로컬 = 임대.계정빌리기(db, { 후보목록: [A, B], 작업ID: 로컬ID, 슬롯: null });
  assert.equal(로컬.계정, B);
  const 행들 = 임대.임대행읽기(db);
  assert.deepEqual(행들.map(r => [r.alias, r.job_id.slice(0, 6), r.slot]).sort(), [['aaa', 'c-1-aa', 1], ['bbb', 'local-', null]]);
  assert.deepEqual(임대.임대조회(db).map(x => [x.별칭, 임대.임대종류(x), x.살아있음]).sort(), [['aaa', '원격', true], ['bbb', '로컬', true]]);
  // 이메일 · 토큰은 장부에 없다(별칭과 폴더 경로만).
  assert.ok(!JSON.stringify(행들).includes('@'));
  // 반납 — 내 leaseId만 놓는다.
  assert.equal(임대.임대반납(db, 로컬.열쇠, 원격잡음.leaseId), false, '남의 leaseId로 놓였다');
  assert.equal(임대.임대반납(db, 로컬.열쇠, 로컬.leaseId), true);
  assert.equal(임대.임대하트비트(db, 원격잡음.열쇠, 원격잡음.leaseId), true);
  assert.equal(임대.임대반납(db, 원격잡음.열쇠, 원격잡음.leaseId), true);
  assert.deepEqual(임대.임대행읽기(db), []);
});

test('계정임대 · 죽은 PID의 임대는 다음 작업이 회수하고 account_dirty에 남기며, 다른 PC의 임대는 24시간 전에는 빼앗지 않는다', t => {
  const 뿌리 = 임시(t, 'lease-dead');
  const db = path.join(뿌리, 'state.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com');
  const 죽은 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'local-1-deadbeef', pid: 죽은PID() });
  assert.equal(죽은.계정, A);
  const 새 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'c-2-bbbb', 슬롯: 2 });
  assert.equal(새.계정, A, '죽은 임대를 회수하지 않았다');
  assert.deepEqual(새.비정상회수이력목록.map(x => x.last_job_id), ['local-1-deadbeef']);
  임대.임대반납(db, 새.열쇠, 새.leaseId);
  // 다른 PC의 임대 — heartbeat가 24시간 안이면 산 것으로 둔다.
  const 남 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'c-3-cccc', 슬롯: 3, host: 'other-pc', pid: 4242 });
  assert.equal(남.계정, A);
  assert.equal(임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'local-4-dddd' }).계정, null);
  const 하루뒤 = new Date(Date.now() + 25 * 3600 * 1000);
  // 24시간 지난 다른 PC의 원격 임대(슬롯 3)는 회수하지만, 로컬 호출자는 그 슬롯의 정리가 확인되기 전에는 빌리지 않는다(P1-6 · 원격정리대기).
  const 로컬 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'local-5-eeee', 지금: 하루뒤 });
  assert.equal(로컬.계정, null, '정리 확인 전의 원격 계정을 로컬이 곧바로 빌렸다');
  assert.deepEqual(로컬.회수된원격슬롯.map(x => [x.작업, x.슬롯]), [['c-3-cccc', 3]]);
  assert.equal(로컬.건너뛴점유[0].원격정리대기, true);
  // 원격 호출자는 빌리고 그 슬롯의 이력을 받아 정리를 확인한다.
  const 원격 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'c-6-ffff', 슬롯: 4, 지금: 하루뒤 });
  assert.equal(원격.계정, A, '24시간 지난 다른 PC 임대를 회수하지 않았다');
  assert.ok(원격.비정상회수이력목록.some(x => x.last_job_id === 'c-3-cccc' && x.last_slot === 3));
});

test('계정임대 · 원격오푸스워커는 공용 모듈의 같은 함수를 쓴다(중복 구현 없음)', () => {
  for (const k of ['계정열쇠', '계정임대잡기', '계정임대풀기', '임대비정상표시', '임대유효확인', '임대슬롯기록', '임대심장', '임대목록', '남은사용가능계정있나', '이력지우기', '임대행낡음', '프로세스시작시각조회', '시작시각ms']) {
    assert.equal(원격[k], 임대[k], k);
  }
  const 소스 = fs.readFileSync(path.join(__dirname, '..', 'tools', '원격오푸스워커.js'), 'utf8');
  assert.ok(!소스.includes('CREATE TABLE IF NOT EXISTS account_leases'), '원격 워커에 임대 표 정의가 남았다');
  assert.match(소스, /require\('\.\/lib\/계정임대\.cjs'\)/);
});

// ───────────────────────── 2) 로컬 워커 임대 ─────────────────────────

// 기존 tests/오푸스워커.test.js의 가짜 claude를 그대로 가져온다(실측 모양을 한 곳에서만 고친다).
const 가짜claude = (() => {
  const 글 = fs.readFileSync(path.join(__dirname, '오푸스워커.test.js'), 'utf8').replace(/\r\n/g, '\n');
  const 시작 = 글.indexOf('const 가짜claude = `') + 'const 가짜claude = `'.length;
  const 끝 = 글.indexOf('\n`;\n', 시작);
  // eslint-disable-next-line no-eval
  return eval(`\`${글.slice(시작, 끝)}\n\``);
})();

function 로컬판(t) {
  const 뿌리 = 임시(t, 'local');
  const 홈환경 = { USERPROFILE: 뿌리, HOME: 뿌리 };
  const subs = path.join(뿌리, 'subs');
  for (const f of ['claude-aaa', 'claude-bbb']) fs.mkdirSync(path.join(subs, 'accounts', f), { recursive: true });
  const 내일 = Date.now() + 86400000;
  const 줄 = (folder, email, u) => ({ service: 'claude', source: 'auto', folder, email, state: 'ok', live: { weekly: { usedPercent: u, resetsAt: 내일 } } });
  fs.writeFileSync(path.join(subs, 'board.json'), JSON.stringify({ rows: [줄('claude-aaa', 'aaa@example.com', 10), 줄('claude-bbb', 'bbb@example.com', 20)] }));
  const bin = path.join(뿌리, 'fake-claude.js');
  fs.writeFileSync(bin, 가짜claude);
  const log = path.join(뿌리, 'calls.jsonl');
  const db = path.join(subs, 'opus-worker-active.sqlite');
  const 돌리기 = ({ 계획 = {}, 환경 = {} } = {}) => {
    const 바탕 = { ...process.env, ...홈환경 };
    for (const k of ['CLAUDE_CONFIG_DIR', 'SYNK_CLAUDE_NO_ROTATE', 'SYNK_OPUS_WORKER_STATE', 'SYNK_OPUS_LOCAL', 'SYNK_OPUS_REMOTE', 'SYNK_OPUS_LEASE_WAIT_SEC']) delete 바탕[k];
    fs.rmSync(log, { force: true });
    const env = { ...바탕, SYNK_CLAUDE_BIN: bin, SYNK_CLAUDE_SUBS_DIR: subs, FAKE_CLAUDE_PLAN: JSON.stringify(계획), FAKE_CLAUDE_AUTH: '{}', FAKE_CLAUDE_INIT: '{}',
      FAKE_CLAUDE_USAGE: '{}', FAKE_CLAUDE_LOG: log, FAKE_CLAUDE_EMAIL: 'base@example.com', ...환경 };
    const r = spawnSync(process.execPath, [워커, '--model', 'claude-haiku-test'], { input: '원래 지시', env, encoding: 'utf8' });
    const 모두 = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
    return { code: r.status, stdout: r.stdout, stderr: r.stderr, 부름: 모두.filter(c => !c.auth && c.지시문 != null) };
  };
  /**
   * 비동기로 띄우고 stderr에 「건너뜀」이 찍히면(= 이 워커가 임대 중인 계정을 실제로 보고 기다리기 시작했다) 곧바로 건너뜀때()를 부른다.
   * 고정 지연(setTimeout) 대신 워커의 실제 진행에 맞춰 반납하므로 부하가 큰 Windows에서도 결정론적이다.
   */
  const 비동기돌리기 = ({ 계획 = {}, 환경 = {}, 인자 = [], 건너뜀때, 건너뜀글 = /건너뜀/ } = {}) => new Promise((풀림, 거절) => {
    const 바탕 = { ...process.env, ...홈환경 };
    for (const k of ['CLAUDE_CONFIG_DIR', 'SYNK_CLAUDE_NO_ROTATE', 'SYNK_OPUS_WORKER_STATE', 'SYNK_OPUS_LOCAL', 'SYNK_OPUS_REMOTE', 'SYNK_OPUS_LEASE_WAIT_SEC']) delete 바탕[k];
    fs.rmSync(log, { force: true });
    const env = { ...바탕, SYNK_CLAUDE_BIN: bin, SYNK_CLAUDE_SUBS_DIR: subs, FAKE_CLAUDE_PLAN: JSON.stringify(계획), FAKE_CLAUDE_AUTH: '{}', FAKE_CLAUDE_INIT: '{}',
      FAKE_CLAUDE_USAGE: '{}', FAKE_CLAUDE_LOG: log, FAKE_CLAUDE_EMAIL: 'base@example.com', ...환경 };
    const c = spawn(process.execPath, [워커, '--model', 'claude-haiku-test', ...인자], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', 부름됨 = false;
    c.stdout.on('data', d => { stdout += d; });
    c.stderr.on('data', d => {
      stderr += d;
      if (!부름됨 && 건너뜀글.test(stderr)) { 부름됨 = true; try { 건너뜀때?.(); } catch (e) { 거절(e); } }
    });
    c.on('error', 거절);
    c.on('close', code => {
      const 모두 = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
      풀림({ code, stdout, stderr, 건너뜀봄: 부름됨, 부름: 모두.filter(x => !x.auth && x.지시문 != null) });
    });
    c.stdin.end('원래 지시');
  });
  // 부모가 빌리는 계정의 임대 열쇠도 자식 프로세스의 기본 계정과 같아야 한다.
  const 계정들 = { A: { 이름: 'aaa', configDir: path.join(subs, 'accounts', 'claude-aaa'), email: 'aaa@example.com' },
    B: { 이름: 'bbb', configDir: path.join(subs, 'accounts', 'claude-bbb'), email: 'bbb@example.com' }, 기본: { 이름: '기본', configDir: path.join(뿌리, '.claude') } };
  return { subs, db, 돌리기, 비동기돌리기, 계정들 };
}

test('로컬 워커 · 원격 빌드가 빌려 쓰는 고정 계정은 건너뛰고 다음 빈 계정으로 돌며, 고정은 깨지 않고 끝나면 반납한다', t => {
  const 판 = 로컬판(t);
  const 첫 = 판.돌리기();
  assert.equal(첫.code, 0, 첫.stderr);
  assert.deepEqual(첫.부름.map(c => c.누구), ['claude-aaa']);
  assert.deepEqual(임대.임대행읽기(판.db), [], '끝난 로컬 실행이 임대를 남겼다');
  const 고정 = require(워커).고정계정읽기(판.db);
  assert.equal(고정.alias, 'aaa');
  // 원격 빌드(슬롯 1)가 aaa를 쥐고 있다 — 이 시험 프로세스가 산 주인이다.
  const 남 = 임대.계정빌리기(판.db, { 후보목록: [판.계정들.A], 작업ID: 'c-9-remote', 슬롯: 1 });
  assert.ok(남.계정);
  const 둘 = 판.돌리기();
  assert.equal(둘.code, 0, 둘.stderr);
  assert.deepEqual(둘.부름.map(c => c.누구), ['claude-bbb']);
  assert.match(둘.stderr, /계정 aaa 건너뜀 · 다른 원격 작업이 빌려 쓰는 중\(고정은 그대로 둔다\)/);
  assert.equal(require(워커).고정계정읽기(판.db).pinId, 고정.pinId, '임대 때문에 고정이 바뀌었다');
  assert.deepEqual(임대.임대행읽기(판.db).map(r => r.job_id), ['c-9-remote'], '로컬 임대를 반납하지 않았거나 남의 임대를 지웠다');
  assert.ok(!/@example\.com/.test(둘.stderr));
  임대.임대반납(판.db, 남.열쇠, 남.leaseId);
});

test('로컬 워커 · 모든 후보가 임대 중이면 기다림(시험 0초) 뒤 한도라고 말하지 않고 종료 1로 안전하게 끝낸다 · NO_ROTATE도 공용 임대를 존중한다', async t => {
  const 판 = 로컬판(t);
  const 잡음 = [판.계정들.A, 판.계정들.B, 판.계정들.기본].map((a, i) => 임대.계정빌리기(판.db, { 후보목록: [a], 작업ID: `c-${i}-busy`, 슬롯: i + 1 }));
  assert.ok(잡음.every(x => x.계정));
  const r = 판.돌리기();
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.부름, [], '임대 중인 계정에 지시문을 보냈다');
  assert.match(r.stderr, /빌려 쓰는 중이라 쓰지 못했다/);
  // 기다리는 동안 원격이 반납하면 잡는다 — 워커가 「건너뜀」을 찍는 즉시 반납한다(고정 지연 없음 · Windows 부하에도 결정론적).
  const 다시 = await 판.비동기돌리기({ 환경: { SYNK_OPUS_LEASE_WAIT_SEC: '60', SYNK_OPUS_LEASE_POLL_MS: '100' }, 건너뜀글: /계정 기본\S* 건너뜀/,
    건너뜀때: () => assert.equal(임대.임대반납(판.db, 잡음[1].열쇠, 잡음[1].leaseId), true) });
  assert.equal(다시.code, 0, 다시.stderr);
  assert.ok(다시.건너뜀봄);
  assert.deepEqual(다시.부름.map(c => c.누구), ['claude-bbb']);
  // 첫 차례 직후 풀린 bbb는 기다림 없이 같은 회차의 공유 차례가 단독으로 잡는다(GA1 · 남은 후보 전체를 한 트랜잭션에 넘긴다) — 같이 쓰지 않는다.
  assert.ok(!/같이 씀/.test(다시.stderr), 다시.stderr);
  // r2 P1-4 · SYNK_CLAUDE_NO_ROTATE=1은 고정만 끄고, 구독 폴더(공용 장부)가 있으면 임대를 존중한다 — 기본 계정을 원격이 쥐었으니 지시문을 보내지 않는다.
  const 끔 = 판.돌리기({ 환경: { SYNK_CLAUDE_NO_ROTATE: '1' } });
  assert.equal(끔.code, 1, 끔.stderr);
  assert.deepEqual(끔.부름, [], 'NO_ROTATE가 남이 빌린 계정에 지시문을 보냈다');
  assert.match(끔.stderr, /계정 기본\S* 건너뜀 · 다른 원격 작업이 빌려 쓰는 중/);
  임대.임대반납(판.db, 잡음[2].열쇠, 잡음[2].leaseId);
  const 끔2 = 판.돌리기({ 환경: { SYNK_CLAUDE_NO_ROTATE: '1' } });
  assert.equal(끔2.code, 0, 끔2.stderr);
  assert.deepEqual(끔2.부름.map(c => c.누구), ['default']);
  assert.deepEqual(임대.임대행읽기(판.db).map(r => r.job_id).sort(), ['c-0-busy'], 'NO_ROTATE 실행이 임대를 남겼다');
  for (const x of 잡음) 임대.임대반납(판.db, x.열쇠, x.leaseId);
});

test('로컬 워커 · r2 P1-4 · --resume + CLAUDE_CONFIG_DIR + SYNK_CLAUDE_NO_ROTATE=1도 공용 opus-worker-active.sqlite에 임대를 걸고 남의 임대를 존중한다', async t => {
  const 판 = 로컬판(t);
  const A = 판.계정들.A;
  const 세션폴더 = path.join(A.configDir, 'projects', 'p');
  fs.mkdirSync(세션폴더, { recursive: true });
  fs.writeFileSync(path.join(세션폴더, 'sess-r2.jsonl'), '{}\n');
  const 환경 = { CLAUDE_CONFIG_DIR: A.configDir, SYNK_CLAUDE_NO_ROTATE: '1' };
  // 임대 장부 자리 — NO_ROTATE여도 공용 자리를 쓴다(공용 자리가 없으면 null, NO_LEASE=1이면 null).
  const { 임대DB경로 } = require(워커);
  assert.equal(임대DB경로({ NODE_TEST_CONTEXT: '1', SYNK_CLAUDE_SUBS_DIR: 판.subs, ...환경 }), 판.db);
  assert.equal(임대DB경로({ NODE_TEST_CONTEXT: '1', SYNK_OPUS_WORKER_STATE: 판.db, ...환경 }), 판.db);
  assert.equal(임대DB경로({ NODE_TEST_CONTEXT: '1', ...환경 }), null);
  assert.equal(임대DB경로({ NODE_TEST_CONTEXT: '1', SYNK_CLAUDE_SUBS_DIR: path.join(판.subs, '없음'), ...환경 }), null);
  assert.equal(임대DB경로({ NODE_TEST_CONTEXT: '1', SYNK_CLAUDE_SUBS_DIR: 판.subs, SYNK_OPUS_NO_LEASE: '1', ...환경 }), null);
  // 원격 워커도 NO_ROTATE에서 같은 공용 장부를 쓴다(단일 슬롯으로 임대 없이 돌지 않는다).
  assert.equal(원격.임대DB자리(require(워커), { NODE_TEST_CONTEXT: '1', SYNK_CLAUDE_SUBS_DIR: 판.subs, ...환경 }), 판.db);
  // 원격 작업이 그 계정 폴더를 쥐고 있다 — 재개 실행은 기다리다(시험 0초) 지시문 없이 종료 1.
  const 남 = 임대.계정빌리기(판.db, { 후보목록: [A], 작업ID: 'c-77-remote', 슬롯: 2 });
  assert.ok(남.계정);
  const 막힘 = 판.돌리기({ 환경 });
  assert.equal(막힘.code, 1, 막힘.stderr);
  assert.deepEqual(막힘.부름, []);
  const 재개막힘 = await 판.비동기돌리기({ 환경, 인자: ['--', '--resume', 'sess-r2'] });
  assert.equal(재개막힘.code, 1, 재개막힘.stderr);
  assert.deepEqual(재개막힘.부름, [], '--resume이 남이 빌린 계정으로 지시문을 보냈다');
  // 반납하면 같은 재개가 그 계정으로 돌고, 끝나면 반납한다.
  const 다시 = await 판.비동기돌리기({ 환경: { ...환경, SYNK_OPUS_LEASE_WAIT_SEC: '60', SYNK_OPUS_LEASE_POLL_MS: '100' }, 인자: ['--', '--resume', 'sess-r2'],
    건너뜀때: () => assert.equal(임대.임대반납(판.db, 남.열쇠, 남.leaseId), true) });
  assert.equal(다시.code, 0, 다시.stderr);
  assert.ok(다시.건너뜀봄);
  assert.deepEqual(다시.부름.map(c => c.누구), ['claude-aaa']);
  assert.deepEqual(임대.임대행읽기(판.db), [], '재개 실행이 임대를 남겼다');
});

test('로컬 워커 · r2 P1-5 · 종료 신호에 자식 종료를 확인하지 못하면 임대를 놓지 않고 UNCONFIRMED_CHILD_EXIT 격리를 남겨 로컬 · 원격 모두 그 계정을 못 빌린다', async t => {
  const 뿌리 = 임시(t, 'quar');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com');
  const { 로컬임대준비 } = require(워커);
  const 준비 = 로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  assert.equal(준비.빌리기(A), true);
  // 아직 살아 있는 「자식」 — 이 시험 프로세스의 PID를 쓴다(끝나지 않은 자식을 흉내 낸다).
  const 결과 = await 준비.종료정리({ 끄기: async () => false, 남은PID: () => [process.pid] });
  assert.equal(결과, '격리');
  준비.놓기();
  assert.equal(임대.임대행읽기(db).length, 1, '자식 종료 미확인인데 임대를 반납했다');
  const 격리행 = (() => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(db); try { return d.prepare('SELECT * FROM account_quarantine').all(); } finally { d.close(); } })();
  assert.deepEqual(격리행.map(r => [r.reason, r.child_pid]), [['UNCONFIRMED_CHILD_EXIT', process.pid]]);
  assert.ok(Date.parse(격리행[0].until_at) - Date.parse(격리행[0].marked_at) === 5 * 60 * 1000);
  // 부모가 끝나 임대 행이 회수되어도(PID 죽음 흉내) 격리가 남아 로컬 · 원격 모두 A를 건너뛴다.
  const 죽음 = pid => pid !== process.pid;
  const 살아있나 = pid => pid === process.pid;
  const 원격 = 임대.계정빌리기(db, { 후보목록: [A, B], 작업ID: 'c-1-r', 슬롯: 1, 살아있나: p => 살아있나(p) && !죽음(p), 내시작: null });
  assert.equal(원격.계정, B, '격리된 계정을 원격이 빌렸다');
  assert.ok(원격.건너뛴점유.some(x => x.이름 === 'claude-aaa'));
  임대.임대반납(db, 원격.열쇠, 원격.leaseId);
  const 로컬 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 임대.로컬작업ID(), 슬롯: null, 원격정리가능: false });
  assert.equal(로컬.계정, null, '격리된 계정을 로컬이 빌렸다');
  assert.equal(임대.남은사용가능계정있나(db, [A]), false);
  // 격리 시간이 지나도 그 자식 PID가 살아 있으면 계속 막는다.
  const 나중 = new Date(Date.now() + 10 * 60 * 1000);
  const 아직 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'c-2-r', 슬롯: 2, 지금: 나중 });
  assert.equal(아직.계정, null, '자식이 살아 있는데 격리를 풀었다');
  // 격리 시간이 지났고 자식도 죽었으면 풀린다(앞 부모의 낡은 임대 행도 회수).
  const 풀림 = 임대.계정빌리기(db, { 후보목록: [A], 작업ID: 'c-3-r', 슬롯: 3, 지금: 나중, 살아있나: () => false, 내시작: '다른-시작' });
  assert.equal(풀림.계정, A);
  임대.임대반납(db, 풀림.열쇠, 풀림.leaseId);
  // 확인된 종료(끄기 → true)는 예전처럼 반납한다.
  const 준비2 = 로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비2.끝());
  assert.equal(준비2.빌리기(B), true);
  assert.equal(await 준비2.종료정리({ 끄기: async () => true, 남은PID: () => [] }), '반납');
  assert.deepEqual(임대.임대행읽기(db).filter(r => r.account_key === 임대.계정열쇠(B)), []);
  // 오푸스워커 소스는 신호 처리에서 반납 대신 격리를 쓴다.
  const 소스 = fs.readFileSync(워커, 'utf8');
  assert.match(소스, /임대격리표시\(db, x\.열쇠, \{ leaseId: x\.leaseId, childPid: pids, reason: 계정임대\.자식미확인사유, quarantineMs: 계정임대\.자식미확인격리ms \}\)/);
});

test('계정임대 · r2 P2-4 · 기본 ~/.claude 열쇠로 이력을 지우면 예전 판의 \'default\' 행도 함께 지운다', t => {
  const 뿌리 = 임시(t, 'dflt');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  임대.임대표초기화(db);
  const 때 = '2026-12-01T00:00:00.000Z';
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(db);
  d.prepare('INSERT INTO account_dirty (account_key, last_job_id, last_slot, marked_at) VALUES (?, ?, ?, ?)').run('default', 'c-old-1', 4, 때);
  d.close();
  const 기본열쇠 = 임대.계정임대열쇠(null);
  assert.equal(임대.이력지우기(db, 기본열쇠, 때, 'c-old-1'), true, '정규화된 기본 열쇠로 예전 default 이력을 지우지 못했다');
  const d2 = new DatabaseSync(db);
  try { assert.deepEqual(d2.prepare('SELECT * FROM account_dirty').all(), []); } finally { d2.close(); }
  // 계정임대.cjs의 JSDoc이 모두 닫혀 있다(열린 /** 안에 다른 /**가 없다).
  const 소스 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '계정임대.cjs'), 'utf8');
  for (const 덩이 of 소스.split('*/').slice(0, -1)) assert.ok((덩이.match(/\/\*\*/g) || []).length <= 1, `닫히지 않은 JSDoc: ${덩이.slice(-120)}`);
});

// ───────────────────────── 3) 원격 --슬롯범위 ─────────────────────────

test('원격 --슬롯범위 · 1-2 · 3-4 · 5-8을 읽고, 범위 초과 · 뒤집힘 · --슬롯 동시 지정은 종료 2로 거절한다', async () => {
  assert.deepEqual(원격.인자읽기(['--슬롯범위', '1-2']).슬롯범위, { 시작: 1, 끝: 2 });
  assert.deepEqual(원격.인자읽기(['--슬롯범위', '3-4']).슬롯범위, { 시작: 3, 끝: 4 });
  assert.deepEqual(원격.인자읽기(['--슬롯범위', '5-8']).슬롯범위, { 시작: 5, 끝: 8 });
  assert.equal(원격.인자읽기([]).슬롯범위, null);
  for (const 나쁨 of [['--슬롯범위', '0-2'], ['--슬롯범위', '3-9'], ['--슬롯범위', '4-3'], ['--슬롯범위', 'x'], ['--슬롯범위'], ['--슬롯', '1', '--슬롯범위', '1-2'], ['--슬롯범위', '1-2', '--슬롯', '3']]) {
    assert.throws(() => 원격.인자읽기(나쁨), { 종료: 2 }, 나쁨.join(' '));
  }
  assert.deepEqual(원격.범위슬롯들({ 시작: 5, 끝: 8 }), [5, 6, 7, 8]);
  // 이 PC로 대신 돌 때는 원격 전용 인자를 값까지 뺀다.
  assert.deepEqual(원격.로컬인자(['--슬롯범위', '3-4', '--model', 'm']), ['--model', 'm']);
  // 실행도 서버를 부르기 전에 종료 2로 끝낸다.
  const 덧 = { 일꾼서버: { 서버이름: 'x' }, 원래글: '지시' };
  assert.equal(await 원격.실행(['--슬롯범위', '9-9'], {}, 덧), 2);
  assert.equal(await 원격.실행(['--슬롯', '1', '--슬롯범위', '1-2'], {}, 덧), 2);
  assert.equal(await 원격.실행([], { SYNK_REMOTE_SLOT_RANGE: '7-2' }, 덧), 2, '잘못된 환경변수 범위를 조용히 넘겼다');
});

test('원격 --슬롯범위 · SYNK_REMOTE_SLOT_RANGE · SYNK_REMOTE_TIMEOUT_SEC는 기본값이고, 명시 인자가 이긴다', () => {
  const 빈 = 원격.인자읽기([]);
  assert.deepEqual(원격.슬롯범위정하기(빈, { SYNK_REMOTE_SLOT_RANGE: '3-4' }).슬롯범위, { 시작: 3, 끝: 4 });
  assert.deepEqual(원격.슬롯범위정하기(원격.인자읽기(['--슬롯범위', '1-2']), { SYNK_REMOTE_SLOT_RANGE: '3-4' }).슬롯범위, { 시작: 1, 끝: 2 });
  const 슬롯 = 원격.슬롯범위정하기(원격.인자읽기(['--슬롯', '6']), { SYNK_REMOTE_SLOT_RANGE: '3-4' });
  assert.deepEqual([슬롯.슬롯, 슬롯.슬롯범위], [6, null], '--슬롯을 직접 주면 환경변수 범위는 보지 않는다');
  // 아무것도 없으면 실시간 기본 1-8(5~8번 우선, 꽉 차면 4 → 3 → 2 → 1번 역순으로 빌린다 · 유호님 2026-12-10).
  const 기본 = 원격.슬롯범위정하기(빈, {});
  assert.deepEqual([기본.슬롯범위, 기본.슬롯범위기본], [{ 시작: 1, 끝: 8 }, true]);
  assert.deepEqual([...원격.실시간기본순서], [5, 6, 7, 8, 4, 3, 2, 1]);
  const 기본명령 = 원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: 기본.슬롯범위, 범위기본: 기본.슬롯범위기본 });
  // 우선 그룹(5~8 clean→dirty)이 모두 잠겨 있을 때만 공유 그룹(4→1 clean→dirty)을 본다(GA2).
  assert.match(기본명령, /^ {2}for grp in "5 6 7 8" "4 3 2 1"; do$/m);
  assert.match(기본명령, /^ {4}for pass in clean dirty; do$/m);
  assert.match(기본명령, /^ {6}for c in \$grp; do$/m);
  assert.match(기본명령, /; break 4; fi$/m);
  assert.ok(!/break 3/.test(기본명령), '두 그룹 루프인데 break 3이 남았다');
  assert.match(기본명령, /@@SLOT legacy/, '실시간 기본 범위는 8슬롯 준비가 없으면 단일 슬롯으로 내려간다');
  // 같은 1-8이라도 명시 범위면 예전처럼 1부터 오름차순이고 단일 슬롯으로 내려가지 않는다.
  const 명시명령 = 원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: { 시작: 1, 끝: 8 } });
  assert.match(명시명령, /^ {4}for c in 1 2 3 4 5 6 7 8; do$/m);
  assert.ok(!/@@SLOT legacy/.test(명시명령));
  assert.deepEqual(원격.슬롯범위정하기(빈, { SYNK_REMOTE_SLOT_RANGE: '1-8' }).슬롯범위, { 시작: 1, 끝: 8 });
  assert.deepEqual(원격.슬롯범위정하기(원격.인자읽기(['--슬롯범위', '1-8']), {}).슬롯범위, { 시작: 1, 끝: 8 });
  assert.equal(원격.슬롯범위정하기(원격.인자읽기(['--슬롯', '1']), {}).슬롯, 1);
  assert.throws(() => 원격.슬롯범위정하기(빈, { SYNK_REMOTE_SLOT_RANGE: '1-9' }), { 종료: 2 });
  assert.equal(원격.시간한도정하기(빈, { SYNK_REMOTE_TIMEOUT_SEC: '3600' }).시간한도, 3600);
  assert.equal(원격.시간한도정하기(원격.인자읽기(['--시간한도', '900']), { SYNK_REMOTE_TIMEOUT_SEC: '3600' }).시간한도, 900);
  assert.throws(() => 원격.시간한도정하기(빈, { SYNK_REMOTE_TIMEOUT_SEC: '5' }), { 종료: 2 });
});

test('원격 P2-1 · P1-15 · 중복 슬롯 옵션은 종료 2, SYNK_REMOTE_ALLOWED_SLOT_RANGE는 강제 상한이다', async () => {
  for (const 나쁨 of [['--슬롯', '1', '--슬롯', '2'], ['--슬롯범위', '1-2', '--슬롯범위', '3-4'], ['--슬롯범위', '1-2', '--슬롯범위', '1-2']]) {
    assert.throws(() => 원격.인자읽기(나쁨), { 종료: 2 }, 나쁨.join(' '));
  }
  const 허용 = { SYNK_REMOTE_ALLOWED_SLOT_RANGE: '1-2' };
  assert.deepEqual(원격.슬롯범위정하기(원격.인자읽기([]), 허용).슬롯범위, { 시작: 1, 끝: 2 }, '인자를 빼면 허용 범위를 쓴다');
  assert.equal(원격.슬롯범위정하기(원격.인자읽기([]), 허용).슬롯범위기본, undefined, '허용 범위는 단일 슬롯으로 내려가는 기본 범위가 아니다');
  assert.equal(원격.슬롯범위정하기(원격.인자읽기(['--슬롯', '2']), 허용).슬롯, 2);
  assert.deepEqual(원격.슬롯범위정하기(원격.인자읽기(['--슬롯범위', '2-2']), 허용).슬롯범위, { 시작: 2, 끝: 2 });
  for (const 밖 of [['--슬롯', '3'], ['--슬롯', '5'], ['--슬롯범위', '1-8'], ['--슬롯범위', '2-3'], ['--슬롯범위', '5-8']]) {
    assert.throws(() => 원격.슬롯범위정하기(원격.인자읽기(밖), 허용), { 종료: 2 }, 밖.join(' '));
  }
  assert.throws(() => 원격.슬롯범위정하기(원격.인자읽기([]), { ...허용, SYNK_REMOTE_SLOT_RANGE: '5-8' }), { 종료: 2 });
  assert.throws(() => 원격.슬롯범위정하기(원격.인자읽기([]), { SYNK_REMOTE_ALLOWED_SLOT_RANGE: '0-9' }), { 종료: 2 });
  // 실행도 서버를 부르기 전에 종료 2로 끝낸다.
  const 덧 = { 일꾼서버: { 서버이름: 'x' }, 원래글: '지시' };
  assert.equal(await 원격.실행(['--슬롯', '1', '--슬롯', '2'], {}, 덧), 2);
  assert.equal(await 원격.실행(['--슬롯범위', '5-8'], 허용, 덧), 2);
});

test('원격 --슬롯범위 · 잠금 명령은 범위 안 슬롯만 후보로 보고, 8슬롯 준비가 없으면 단일 슬롯으로 내려가지 않고 90으로 끝낸다', () => {
  const 범위명령 = 원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: { 시작: 3, 끝: 4 } });
  assert.match(범위명령, /^ {4}for c in 3 4; do$/m);
  assert.ok(!/@@SLOT legacy/.test(범위명령), '범위를 줬는데 단일 슬롯으로 내려간다');
  assert.match(범위명령, /exit 90/);
  assert.match(원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: { 시작: 5, 끝: 8 } }), /^ {4}for c in 5 6 7 8; do$/m);
  assert.match(원격.멀티슬롯잠금명령('c-1', 5, {}), /^ {4}for c in 1 2 3 4 5 6 7 8; do$/m, '범위가 없으면 예전처럼 8슬롯 모두');
  assert.match(원격.멀티슬롯잠금명령('c-1', 5, {}), /@@SLOT legacy/);
  // --슬롯이 있으면 범위보다 그 슬롯 하나다(인자읽기가 둘을 함께 받지 않는다).
  assert.match(원격.멀티슬롯잠금명령('c-1', 5, { 슬롯: 2, 슬롯범위: { 시작: 3, 끝: 4 } }), /^ {4}for c in 2; do$/m);
});

const 배시 = process.platform === 'win32' ? null : (spawnSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).status === 0 ? 'bash' : null);
test('원격 --슬롯범위 · 흉내 서버에서 3-4 범위 작업은 3 · 4만 쥐고, 둘 다 쓰는 중이면 1 · 2 · 5~8이 비어 있어도 침범하지 않고 기다리다 75로 끝낸다', { skip: 배시 ? false : 'bash · flock이 없다' }, async t => {
  const 집 = 임시(t, 'slots');
  const 빈 = path.join(집, 'bin');
  fs.mkdirSync(빈);
  const 가짜 = {
    id: '#!/bin/bash\nif [ "$1" = -u ]; then case "$2" in claude-worker) echo 1001; exit 0;; claude-worker-[1-8]) echo $((2000 + ${2##*-})); exit 0;; esac; fi\nexec /usr/bin/id "$@"\n',
    ps: '#!/bin/bash\nif [ "$1" = -u ] && [ "$3" = -o ]; then exit 1; fi\nexec /usr/bin/ps "$@"\n',
    pkill: '#!/bin/bash\nexit 1\n',
    sudo: '#!/bin/bash\nwhile [ $# -gt 0 ]; do case "$1" in -u) shift 2;; -*) shift;; *) break;; esac; done\nexec "$@"\n',
  };
  for (const [이름, 글] of Object.entries(가짜)) fs.writeFileSync(path.join(빈, 이름), 글, { mode: 0o755 });
  const env = { ...process.env, PATH: `${빈}:${process.env.PATH}` };
  const 자리 = { 인증루트: `${집}/ram`, 잠금루트: `${집}/claude-lock`, 작업루트: `${집}/claude-jobs`, 미러루트: `${집}/claude-repo.git`, 노드캐시: `${집}/claude-node-cache`,
    슬롯잠금루트: `${집}/slots-lock`, 슬롯작업루트: `${집}/slots-jobs`, 슬롯인증루트: `${집}/slots-ram`, 슬롯준비표식: `${집}/slots.ready` };
  for (let n = 1; n <= 8; n += 1) for (const r of ['slots-lock', 'slots-jobs', 'slots-ram']) fs.mkdirSync(path.join(집, r, `slot-${n}`), { recursive: true });
  fs.mkdirSync(path.join(집, 'ram'));
  fs.writeFileSync(path.join(집, 'slots.ready'), '8\n');
  const 띄운것 = [];
  t.after(() => { for (const p of 띄운것) { try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } } });
  const 잡기 = (id, 대기초 = 30) => {
    const p = spawn('bash', ['-c', 원격.멀티슬롯잠금명령(id, 대기초, { ...자리, 슬롯범위: { 시작: 3, 끝: 4 } })], { env, cwd: 집, stdio: ['pipe', 'pipe', 'pipe'] });
    띄운것.push(p);
    let 글 = '';
    p.stdout.on('data', d => { 글 += d; });
    p.stdin.on('error', () => {});
    const 닫힘 = new Promise(끝 => p.once('close', code => 끝(code)));
    return { p, 글: () => 글, 닫힘 };
  };
  const 나올때까지 = async (f, re, ms = 20000) => {
    const 끝 = Date.now() + ms;
    while (!re.test(f())) {
      if (Date.now() > 끝) throw new Error(`기다린 글이 나오지 않았다: ${f()}`);
      await new Promise(r => setTimeout(r, 30));
    }
  };
  const 가 = 잡기('c-range-a');
  await 나올때까지(가.글, /^@@LOCKED$/m);
  const 나 = 잡기('c-range-b');
  await 나올때까지(나.글, /^@@LOCKED$/m);
  assert.deepEqual([/^@@SLOT (\d+)$/m.exec(가.글())[1], /^@@SLOT (\d+)$/m.exec(나.글())[1]], ['3', '4']);
  const 다 = 잡기('c-range-c', 2);
  const 다끝 = await 다.닫힘;
  assert.equal(다끝, 75, `범위 밖 슬롯을 잡았거나 기다리지 않았다: ${다.글()}`);
  assert.match(다.글(), /^@@WAIT$/m);
  assert.ok(!/^@@SLOT/m.test(다.글()));
  for (const n of [1, 2, 5, 6, 7, 8]) assert.ok(!fs.existsSync(path.join(집, 'slots-lock', `slot-${n}`, 'coding.owner')), `범위 밖 슬롯 ${n}을 건드렸다`);
  for (const j of [가, 나]) { j.p.stdin.end('@@CLEAN_RELEASE\n'); assert.equal(await j.닫힘, 0); }
  // 8슬롯 준비 표식이 없으면 범위 작업은 단일 슬롯으로 내려가지 않는다.
  fs.rmSync(path.join(집, 'slots.ready'));
  const 라 = 잡기('c-range-d', 2);
  assert.equal(await 라.닫힘, 90);
});

// ───────────────────────── 4) 자원 장부 ─────────────────────────

const 하루 = 24 * 3600 * 1000;
function 장부판(t, { rows, gpt, flow, 설정 } = {}) {
  const 뿌리 = 임시(t, 'ledger');
  const subs = path.join(뿌리, 'subs');
  const state = path.join(뿌리, 'state');
  const sched = path.join(뿌리, 'sched');
  fs.mkdirSync(state, { recursive: true });
  fs.mkdirSync(sched, { recursive: true });
  for (const r of rows || []) fs.mkdirSync(path.join(subs, 'accounts', r.folder), { recursive: true });
  if (rows) fs.writeFileSync(path.join(subs, 'board.json'), JSON.stringify({ rows }));
  if (gpt) fs.writeFileSync(path.join(state, 'gpt-usage.json'), JSON.stringify(gpt));
  if (flow) fs.writeFileSync(path.join(state, 'flow-shots.json'), JSON.stringify(flow));
  if (설정) fs.writeFileSync(path.join(state, '설정.json'), JSON.stringify(설정));
  const 옵션 = { 구독폴더: subs, 상태폴더: state, 예약상태: sched, env: {} };
  return { 뿌리, subs, state, sched, 옵션, db: path.join(subs, 'opus-worker-active.sqlite'), 모으기: (덧 = {}) => 장부.장부모으기({ ...옵션, ...덧 }) };
}
const 클로드줄 = (folder, { 주간 = 10, 세션 = 0, fable = null, fable초기화 = Date.now() + 5 * 하루 } = {}) => ({
  service: 'claude', source: 'auto', folder, email: `${folder.replace('claude-', '')}@example.com`, state: 'ok',
  live: { weekly: { usedPercent: 주간, resetsAt: Date.now() + 3 * 하루 }, session: { usedPercent: 세션, resetsAt: Date.now() + 3600000 },
    ...(fable == null ? {} : { weeklyFable: { usedPercent: fable, resetsAt: fable초기화 } }) },
});
const KST오늘 = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

test('자원장부 · GPT 주간 평균이나 가용 최고 사용률이 70%를 넘으면 gpt_benchmark_throttle', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa')], gpt: { updatedAt: new Date().toISOString(), accounts: { bake1: { weekly: { usedPercent: 80 } }, bake2: 75, bake3: { usedPercent: 72 } } } });
  const 높음 = 판.모으기();
  assert.equal(높음.gpt.평균사용률, 75.7);
  assert.equal(높음.backpressure.gpt_benchmark_throttle, true);
  assert.equal(높음.backpressure.verified.gpt_benchmark_throttle, true);
  fs.writeFileSync(path.join(판.state, 'gpt-usage.json'), JSON.stringify({ accounts: { bake1: 30, bake2: 40, bake3: 50 } }));
  assert.equal(판.모으기().backpressure.gpt_benchmark_throttle, false);
  fs.writeFileSync(path.join(판.state, 'gpt-usage.json'), JSON.stringify({ accounts: { bake1: 10, bake2: 20, bake3: 71 } }));
  assert.equal(판.모으기().backpressure.gpt_benchmark_throttle, true, '가용 최고 사용률 71%');
  fs.writeFileSync(path.join(판.state, 'gpt-usage.json'), JSON.stringify({ updatedAt: new Date(Date.now() - 8 * 하루).toISOString(), accounts: { bake1: 99 } }));
  const 낡음 = 판.모으기();
  assert.equal(낡음.gpt.상태, '미확인');
  assert.equal(낡음.backpressure.gpt_benchmark_throttle, false, '못 읽은 자료로 감속하지 않는다');
  // 무료 OpenAI API 만료 — 기본값과 설정, D-7 경보.
  const 오늘 = Date.parse(`${KST오늘()}T00:00:00+09:00`);
  const 날 = n => new Date(오늘 + n * 하루 + 9 * 3600 * 1000).toISOString().slice(0, 10);
  fs.writeFileSync(path.join(판.state, '설정.json'), JSON.stringify({ openaiFree: [{ 이름: 'q121235', 만료: 날(5) }, { 이름: 'lalamerrose', 만료: 날(20) }] }));
  const 만료 = 판.모으기().gpt;
  assert.deepEqual(만료.무료API.map(x => [x.이름, x.남은일, x.상태]), [['q121235', 5, 'D-7 경보'], ['lalamerrose', 20, '정상']]);
  assert.deepEqual(만료.만료경보, ['q121235 D-7 경보(5일)']);
  fs.rmSync(path.join(판.state, '설정.json'));
  assert.deepEqual(판.모으기().gpt.무료API.map(x => [x.이름, x.만료]), [['q121235', '2026-12-15'], ['lalamerrose', '2026-12-25']]);
});

test('자원장부 · Fable 90% 초과 또는 주 초 3일 안 60% 초과면 fable_use_opus_fallback, 그 밖은 정상 · 모르면 미확인', t => {
  const 주초 = Date.now() + 6.5 * 하루; // 주가 풀린 지 반나절
  const 주중 = Date.now() + 2 * 하루; // 풀린 지 닷새
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { fable: 65, fable초기화: 주초 }), 클로드줄('claude-bbb', { fable: 70, fable초기화: 주초 })] });
  let r = 판.모으기();
  assert.equal(r.claude.fable.가드, '주초60초과');
  assert.equal(r.claude.fable.대표사용률, 65);
  assert.equal(r.claude.fable.대표계정, 'aaa');
  assert.equal(r.backpressure.fable_use_opus_fallback, true);
  fs.writeFileSync(path.join(판.subs, 'board.json'), JSON.stringify({ rows: [클로드줄('claude-aaa', { fable: 65, fable초기화: 주중 })] }));
  r = 판.모으기();
  assert.equal(r.claude.fable.가드, '정상');
  assert.equal(r.backpressure.fable_use_opus_fallback, false);
  fs.writeFileSync(path.join(판.subs, 'board.json'), JSON.stringify({ rows: [클로드줄('claude-aaa', { fable: 95, fable초기화: 주중 })] }));
  assert.equal(판.모으기().claude.fable.가드, '90초과');
  assert.equal(판.모으기().backpressure.fable_use_opus_fallback, true);
  fs.writeFileSync(path.join(판.subs, 'board.json'), JSON.stringify({ rows: [클로드줄('claude-aaa')] }));
  assert.equal(판.모으기().claude.fable.가드, '미확인');
  assert.equal(장부.fable가드(60, 주초, Date.now()), '정상', '60%는 넘은 것이 아니다');
});

test('자원장부 · r2 P1-11 · 폴더의 지금 로그인이 보드 줄과 다른 계정(재로그인)이면 그 소진 근거를 쓰지 않고 미확인(재로그인 불일치) · build_pause 미확인', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 주간: 100 })] });
  const 로그인 = (폴더, email, org = null) => fs.writeFileSync(path.join(판.subs, 'accounts', 폴더, '.claude.json'),
    JSON.stringify({ oauthAccount: { emailAddress: email, ...(org ? { organizationUuid: org } : {}) } }));
  // 둘 다 보드와 같은 로그인 — 모두 소진이 확인돼 build_pause(verified).
  // (r3 P1-11) 로그인에 조직이 있으면 보드 줄도 그 조직을 적어야 증명되고, 보드는 로그인보다 뒤에 갱신돼 있어야 한다.
  로그인('claude-aaa', 'aaa@example.com', 'org-a');
  로그인('claude-bbb', 'BBB@example.com', 'org-b');
  const 보드쓰기 = (rows) => {
    const f = path.join(판.subs, 'board.json');
    fs.writeFileSync(f, JSON.stringify({ rows }));
    const 뒤 = new Date(Date.now() + 1000);
    fs.utimesSync(f, 뒤, 뒤);
  };
  보드쓰기([{ ...클로드줄('claude-aaa', { 주간: 100 }), orgId: 'org-a' }, { ...클로드줄('claude-bbb', { 주간: 100 }), organizationUuid: 'ORG-B' }]);
  let r = 판.모으기();
  assert.equal(r.backpressure.build_pause, true, JSON.stringify(r.backpressure));
  assert.equal(r.backpressure.verified.build_pause, true);
  // bbb 폴더에 다른 계정으로 재로그인 — 보드의 bbb 줄은 낡았다.
  로그인('claude-bbb', 'new@example.com', 'org-n');
  r = 판.모으기();
  assert.equal(r.backpressure.build_pause, false);
  assert.equal(r.backpressure.verified.build_pause, false, '재로그인으로 낡은 보드를 소진 근거로 썼다');
  assert.match(r.backpressure.참고.build_pause_unverified, /재로그인 불일치/);
  const bbb = r.claude.계정들.find(a => a.별칭 === 'bbb');
  assert.deepEqual([bbb.재로그인불일치, bbb.상태, bbb.소진, bbb.보드근거], [true, '미확인(재로그인 불일치)', false, false]);
  // 보드 줄에 조직 칸이 있으면 같은 email이라도 조직이 다르면 불일치다.
  fs.writeFileSync(path.join(판.subs, 'board.json'), JSON.stringify({ rows: [클로드줄('claude-aaa', { 주간: 100 }), { ...클로드줄('claude-bbb', { 주간: 100 }), orgId: 'org-old' }] }));
  로그인('claude-bbb', 'bbb@example.com', 'org-b');
  r = 판.모으기();
  assert.equal(r.backpressure.verified.build_pause, false);
  assert.equal(r.claude.계정들.find(a => a.별칭 === 'bbb').재로그인불일치, true);
  // 출력에 이메일은 없다.
  assert.ok(!JSON.stringify(r).includes('@'));
});

test('자원장부 · r3 P1-11 · 실제 board.json(조직 칸 없음)에서 같은 email의 조직만 바꿔 재로그인하면 예전 조직의 100%로 build_pause를 켜지 않는다(fail-open) · 보드보다 새 로그인 파일도 미확인', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 주간: 100 })] });
  const 보드 = path.join(판.subs, 'board.json');
  const 로그인 = (폴더, email, org = null) => fs.writeFileSync(path.join(판.subs, 'accounts', 폴더, '.claude.json'),
    JSON.stringify({ oauthAccount: { emailAddress: email, ...(org ? { organizationUuid: org } : {}) } }));
  const 때맞춤 = (f, ms) => fs.utimesSync(f, new Date(ms), new Date(ms));
  const 앞 = Date.now() - 60 * 60 * 1000;
  // 조직을 모르는 로그인(organizationUuid 없음)이고 보드가 로그인보다 새로우면 예전처럼 소진 근거다.
  로그인('claude-aaa', 'aaa@example.com');
  로그인('claude-bbb', 'bbb@example.com');
  for (const n of ['claude-aaa', 'claude-bbb']) 때맞춤(path.join(판.subs, 'accounts', n, '.claude.json'), 앞);
  let r = 판.모으기();
  assert.equal(r.backpressure.verified.build_pause, true, JSON.stringify(r.backpressure));
  // 같은 email로 다른 조직에 재로그인 — 실제 Solio board.json은 orgId가 없어 조직 일치를 증명할 수 없다.
  로그인('claude-bbb', 'bbb@example.com', 'org-new');
  때맞춤(path.join(판.subs, 'accounts', 'claude-bbb', '.claude.json'), 앞);
  r = 판.모으기();
  assert.equal(r.backpressure.build_pause, false);
  assert.equal(r.backpressure.verified.build_pause, false, '조직 칸 없는 보드로 다른 조직의 100%를 소진 근거로 썼다');
  assert.equal(r.claude.계정들.find(a => a.별칭 === 'bbb').재로그인불일치, true);
  // 조직 없는 로그인이어도 .credentials.json이 board.json보다 새로우면(재로그인 뒤 보드 미갱신) 미확인이다.
  로그인('claude-bbb', 'bbb@example.com');
  때맞춤(path.join(판.subs, 'accounts', 'claude-bbb', '.claude.json'), 앞);
  const 열쇠파일 = path.join(판.subs, 'accounts', 'claude-bbb', '.credentials.json');
  fs.writeFileSync(열쇠파일, '{}');
  때맞춤(보드, 앞 + 1000);
  때맞춤(열쇠파일, 앞 + 5000);
  r = 판.모으기();
  assert.equal(r.backpressure.verified.build_pause, false, '보드보다 새 로그인 파일인데 소진 근거로 썼다');
  // 보드가 다시 갱신되면 확인된다.
  때맞춤(보드, 앞 + 9000);
  assert.equal(판.모으기().backpressure.verified.build_pause, true);
});

test('자원장부 · r2 P1-12 · 같은 (email, 조직) 실계정의 중복 폴더는 하나로 세고, 한 폴더가 임대 중이면 그 실계정은 빌릴 수 없다', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa'), { ...클로드줄('claude-aa2'), email: 'aaa@example.com' }, 클로드줄('claude-bbb')] });
  const 로그인 = (폴더, email, org) => fs.writeFileSync(path.join(판.subs, 'accounts', 폴더, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: email, organizationUuid: org } }));
  로그인('claude-aaa', 'aaa@example.com', 'org-a');
  로그인('claude-aa2', 'AAA@example.com', 'ORG-A');
  로그인('claude-bbb', 'bbb@example.com', 'org-b');
  let r = 판.모으기();
  assert.deepEqual([r.claude.등록계정수, r.claude.가용계정수, r.claude.빌릴수있는계정수, r.claude.중복제외수], [2, 2, 2, 1]);
  // 중복 폴더(aa2)가 임대 중이면 같은 실계정(aaa)도 빌릴 수 없다.
  const 잡음 = 임대.계정빌리기(판.db, { 후보목록: [{ 이름: 'claude-aa2', configDir: path.join(판.subs, 'accounts', 'claude-aa2'), email: 'aaa@example.com' }], 작업ID: 'c-1-x', 슬롯: 1 });
  assert.ok(잡음.계정);
  r = 판.모으기();
  assert.deepEqual([r.claude.등록계정수, r.claude.빌릴수있는계정수], [2, 1], JSON.stringify(r.claude.계정들));
  assert.equal(r.claude.계정들.find(a => a.별칭 === 'aaa').임대중, true);
  임대.임대반납(판.db, 잡음.열쇠, 잡음.leaseId);
  // 조직을 모르면(같은 email이라도) 합치지 않는다(오푸스워커 중복 제거와 같은 기준).
  fs.writeFileSync(path.join(판.subs, 'accounts', 'claude-aa2', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'aaa@example.com' } }));
  assert.equal(판.모으기().claude.등록계정수, 3);
});

test('자원장부 · 구독이 끝난 계정(billingType none)은 후보로 세지 않는다 — 옛 100%가 초기화를 지나 여유로 읽히지 않는다(12-19)', t => {
  const 끝난줄 = 클로드줄('claude-aaa', { 주간: 100, fable: 100, fable초기화: Date.now() - 1000 });
  끝난줄.live.weekly.resetsAt = Date.now() - 1000;
  const 판 = 장부판(t, { rows: [끝난줄, 클로드줄('claude-bbb', { 주간: 100, fable: 95 })] });
  const 로그인 = (폴더, 종류, { 때 = Date.now() - 3600e3, 메일 = `${폴더.replace('claude-', '')}@example.com`, 조직 } = {}) =>
    fs.writeFileSync(path.join(판.subs, 'accounts', 폴더, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 메일, organizationUuid: 조직, billingType: 종류, profileFetchedAt: 때 } }));
  로그인('claude-aaa', 'stripe_subscription'); 로그인('claude-bbb', 'stripe_subscription');
  const 앞 = new Date(Date.now() - 60_000);
  for (const n of ['claude-aaa', 'claude-bbb']) fs.utimesSync(path.join(판.subs, 'accounts', n, '.claude.json'), 앞, 앞);
  let c = 판.모으기().claude;
  assert.deepEqual([c.등록계정수, c.가용계정수, c.fable.대표사용률], [2, 1, 0], '구독 중이면 초기화가 지난 계정이 여유 계정이다');
  로그인('claude-aaa', 'none');
  fs.utimesSync(path.join(판.subs, 'accounts', 'claude-aaa', '.claude.json'), 앞, 앞);
  c = 판.모으기().claude;
  assert.deepEqual([c.등록계정수, c.가용계정수, c.fable.대표사용률], [1, 0, null]);
  assert.ok(!c.계정들.some(a => a.별칭 === 'aaa'));
  // 이메일이 없는 정보도 검수 목록과 같게 끝난 것으로 본다 · 이틀 넘게 낡은 「끝남」은 믿지 않는다
  로그인('claude-aaa', 'none', { 메일: null });
  assert.equal(판.모으기().claude.등록계정수, 1);
  로그인('claude-aaa', 'none', { 때: Date.now() - 3 * 24 * 3600e3 });
  assert.equal(판.모으기().claude.등록계정수, 2);
  // 같은 실계정이 두 폴더에 있으면 어느 폴더든 가장 새로 적힌 정보로 본다(대표 폴더의 옛 「끝남」이 다시 구독한 계정을 지우지 않고, 옛 「구독 중」이 끝난 계정을 살리지 않는다)
  fs.mkdirSync(path.join(판.subs, 'accounts', 'claude-aa2'));
  const 둘 = (대표, 옆) => {
    로그인('claude-aaa', 대표[0], { 때: Date.now() - 대표[1] * 3600e3, 조직: 'org-a' });
    로그인('claude-aa2', 옆[0], { 때: Date.now() - 옆[1] * 3600e3, 메일: 'aaa@example.com', 조직: 'org-a' });
    return 판.모으기().claude.등록계정수;
  };
  assert.equal(둘(['none', 20], ['stripe_subscription', 1]), 2);
  assert.equal(둘(['stripe_subscription', 20], ['none', 1]), 1);
  // 기본 로그인의 두 파일에 서로 다른 계정이 적혀 있으면 지금 계정(aaa)의 정보만 본다 — 다른 계정의 새 「끝남」이 살아 있는 계정을 지우지 않는다
  assert.equal(둘(['stripe_subscription', 2], ['stripe_subscription', 2]), 2);
  const 기본로그인 = path.join(판.뿌리, '.claude');
  fs.mkdirSync(기본로그인);
  fs.writeFileSync(path.join(기본로그인, '.credentials.json'), '{}');
  const 기본적기 = (파일, 메일, 종류, 시간) => fs.writeFileSync(파일, JSON.stringify({ oauthAccount: { emailAddress: 메일, organizationUuid: 메일 === 'aaa@example.com' ? 'org-a' : 'org-z', billingType: 종류, profileFetchedAt: Date.now() - 시간 * 3600e3 } }));
  기본적기(path.join(기본로그인, '.claude.json'), 'aaa@example.com', 'stripe_subscription', 3);
  기본적기(path.join(판.뿌리, '.claude.json'), 'zzz@example.com', 'none', 1);
  assert.equal(판.모으기({ 기본로그인 }).claude.등록계정수, 2);
  기본적기(path.join(판.뿌리, '.claude.json'), 'aaa@example.com', 'none', 1);
  assert.equal(판.모으기({ 기본로그인 }).claude.등록계정수, 1, '같은 계정이면 새로 적힌 「끝남」을 따른다');
});

test('자원장부 · 모든 실제 후보가 신선한 보드에서 100%이고 미래 초기화가 확인될 때만 build_pause(verified) · 임대 중 · 그룹 만석은 참고만', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 세션: 100 })] });
  let r = 판.모으기();
  assert.deepEqual([r.claude.등록계정수, r.claude.가용계정수, r.claude.빌릴수있는계정수], [2, 0, 0]);
  assert.equal(r.backpressure.build_pause, true);
  assert.equal(r.backpressure.verified.build_pause, true);
  assert.match(r.backpressure.까닭.build_pause, /한도 100%이고 초기화 전/);
  // 하나는 여유지만 원격 슬롯 1이 빌려 쓰는 중이다 — 임대는 곧 풀리므로 막지 않고 참고만 남긴다.
  fs.writeFileSync(path.join(판.subs, 'board.json'), JSON.stringify({ rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 주간: 30 })] }));
  const 남 = 임대.계정빌리기(판.db, { 후보목록: [{ 이름: 'bbb', configDir: path.join(판.subs, 'accounts', 'claude-bbb'), email: 'bbb@example.com' }], 작업ID: 'c-7-busy', 슬롯: 1 });
  r = 판.모으기();
  assert.deepEqual([r.claude.가용계정수, r.claude.빌릴수있는계정수], [1, 0]);
  assert.deepEqual(r.claude.임대.활성, [{ 별칭: 'bbb', 작업: 'c-7-busy', 슬롯: 1, 종류: '원격' }]);
  assert.deepEqual([r.backpressure.build_pause, r.backpressure.verified.build_pause], [false, true]);
  assert.match(r.backpressure.참고.claude_all_leased, /빌릴 수 있는 Claude 계정이 없다/);
  임대.임대반납(판.db, 남.열쇠, 남.leaseId);
  r = 판.모으기();
  assert.equal(r.backpressure.build_pause, false);
  // origin-build 그룹 정원 2가 모두 잡혔다 — 실행기가 그룹 슬롯을 기다리므로 막지 않는다.
  const 잠금들 = [0, 1].map(i => OS잠금(path.join(판.sched, 'locks', `group-origin-build-slot-${i}.lock.sqlite`)));
  try {
    r = 판.모으기();
    assert.deepEqual(r.schedules.그룹['origin-build'], { 정원: 2, 사용중: 2, 만석: true });
    assert.equal(r.backpressure.build_pause, false);
    assert.match(r.backpressure.참고.origin_build_group_full, /만석/);
  } finally { for (const l of 잠금들) l.풀기(); }
  assert.deepEqual(판.모으기().schedules.그룹['origin-build'], { 정원: 2, 사용중: 0, 만석: false });
  // 보드를 못 읽으면 판정하지 않는다(verified false · 실행기는 막지 않는다).
  fs.rmSync(path.join(판.subs, 'board.json'));
  r = 판.모으기();
  assert.equal(r.claude.확인됨, false);
  assert.deepEqual([r.backpressure.build_pause, r.backpressure.verified.build_pause], [false, false]);
  // 별칭만 낸다 — 전체 이메일 · 계정 폴더 경로가 장부 출력에 없다.
  fs.writeFileSync(path.join(판.subs, 'board.json'), JSON.stringify({ rows: [클로드줄('claude-aaa')] }));
  const 글 = JSON.stringify(판.모으기());
  assert.ok(!글.includes('@example.com') && !글.includes(path.join(판.subs, 'accounts')));
});

test('자원장부 P1-17 · P3-2 · 낡은 보드 · 근거 없는 기본 로그인 · 보드 밖 폴더 · 초기화 시각 없는 100%는 build_pause를 막지 않는다(fail-open)', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 세션: 100 })] });
  const 보드 = path.join(판.subs, 'board.json');
  assert.equal(판.모으기().backpressure.build_pause, true, '대조 — 신선한 보드 · 모두 소진');
  // (1) 보드가 6시간 넘게 갱신되지 않았다.
  const 일곱시간전 = new Date(Date.now() - 7 * 3600 * 1000);
  fs.utimesSync(보드, 일곱시간전, 일곱시간전);
  let r = 판.모으기();
  assert.deepEqual([r.backpressure.build_pause, r.backpressure.verified.build_pause, r.claude.보드.상태], [false, false, '낡음']);
  assert.match(r.backpressure.참고.build_pause_unverified, /낡았다/);
  fs.utimesSync(보드, new Date(), new Date());
  // (2) 기본 로그인(.credentials.json)이 있는데 보드에 그 계정의 근거가 없다.
  const 기본 = path.join(판.뿌리, 'home', '.claude');
  fs.mkdirSync(기본, { recursive: true });
  fs.writeFileSync(path.join(기본, '.credentials.json'), '{}');
  r = 판.모으기({ 기본로그인: 기본 });
  assert.deepEqual([r.claude.등록계정수, r.backpressure.build_pause, r.backpressure.verified.build_pause], [3, false, false]);
  assert.match(r.backpressure.참고.build_pause_unverified, /근거가 없는 후보.*기본/);
  // 기본 로그인의 email 줄이 보드에 있고 그것도 소진이면 다시 막는다(email은 출력에 나가지 않는다).
  fs.writeFileSync(path.join(판.뿌리, 'home', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'Base@Example.com' } }));
  const 기본줄 = { ...클로드줄('claude-base', { 주간: 100 }), source: 'manual', folder: null, email: 'base@example.com' };
  fs.writeFileSync(보드, JSON.stringify({ rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 세션: 100 }), 기본줄] }));
  r = 판.모으기({ 기본로그인: 기본 });
  assert.deepEqual([r.backpressure.build_pause, r.backpressure.verified.build_pause], [true, true]);
  assert.ok(!JSON.stringify(r).includes('@'), '기본 로그인 email이 장부에 나갔다');
  // .credentials.json이 없는 ~/.claude는 후보가 아니다.
  fs.rmSync(path.join(기본, '.credentials.json'));
  assert.equal(판.모으기({ 기본로그인: 기본 }).claude.등록계정수, 2);
  // (3) 보드에 없는 accounts/claude-* 폴더는 사용률을 몰라 막지 않는다.
  fs.mkdirSync(path.join(판.subs, 'accounts', 'claude-ccc'));
  r = 판.모으기();
  assert.deepEqual([r.claude.등록계정수, r.backpressure.build_pause, r.backpressure.verified.build_pause], [3, false, false]);
  fs.rmSync(path.join(판.subs, 'accounts', 'claude-ccc'), { recursive: true });
  // 보드 줄이 있어도 accounts/ 폴더가 없으면 계정 모으기처럼 후보가 아니다.
  fs.rmSync(path.join(판.subs, 'accounts', 'claude-bbb'), { recursive: true });
  r = 판.모으기();
  assert.deepEqual([r.claude.등록계정수, r.backpressure.build_pause], [1, true]);
  fs.mkdirSync(path.join(판.subs, 'accounts', 'claude-bbb'));
  // (4) 100%인데 미래 resetsAt이 없다(고착 위험) — 막지 않는다. 지난 resetsAt은 풀린 것이다.
  const 고착 = 클로드줄('claude-bbb', { 주간: 100 }); delete 고착.live.weekly.resetsAt;
  fs.writeFileSync(보드, JSON.stringify({ rows: [클로드줄('claude-aaa', { 주간: 100 }), 고착] }));
  r = 판.모으기();
  assert.deepEqual([r.backpressure.build_pause, r.backpressure.verified.build_pause], [false, false]);
  assert.match(r.backpressure.참고.build_pause_unverified, /고착/);
  const 지남 = 클로드줄('claude-bbb', { 주간: 100 }); 지남.live.weekly.resetsAt = Date.now() - 1000;
  fs.writeFileSync(보드, JSON.stringify({ rows: [클로드줄('claude-aaa', { 주간: 100 }), 지남] }));
  r = 판.모으기();
  assert.deepEqual([r.backpressure.build_pause, r.backpressure.verified.build_pause], [false, true], '초기화가 지난 계정을 소진으로 셌다');
});

test('자원장부 P1-3 · openaiFree · Flow · GPT · Claude · 임대 별칭 어디에서도 전체 이메일이 JSON · 경보 · stdout에 나가지 않는다', t => {
  const 오늘 = Date.parse(`${KST오늘()}T00:00:00+09:00`);
  const 날 = n => new Date(오늘 + n * 하루 + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const 판 = 장부판(t, {
    rows: [{ ...클로드줄('claude-aaa'), email: 'aaa.person@example.com' }],
    gpt: { updatedAt: new Date().toISOString(), accounts: { 'bake1@corp.example.com': 50 } },
    flow: { date: KST오늘(), accounts: { 'flow.one@example.com': 3, 'flow.two@example.com': 2, 'two\u0007 ': 1 } },
    설정: { openaiFree: [{ name: 'free.key@openai-mail.com', expires: 날(3) }], gptAccounts: ['bake1@corp.example.com'] },
  });
  // 예전 판이 이메일을 alias로 적은 임대 행도 별칭만 낸다.
  const 행 = 임대.계정빌리기(판.db, { 후보목록: [{ 이름: 'x', configDir: path.join(판.subs, 'accounts', 'claude-aaa'), email: 'aaa.person@example.com' }], 작업ID: 'c-1-mail', 슬롯: 1 });
  const { DatabaseSync } = require('node:sqlite');
  const x = new DatabaseSync(판.db); try { x.prepare('UPDATE account_leases SET alias = ?').run('legacy.person@example.com'); } finally { x.close(); }
  const r = 판.모으기();
  const 글 = JSON.stringify(r);
  assert.ok(!글.includes('@'), 글);
  assert.deepEqual(r.gpt.무료API.map(x => x.이름), ['free.key']);
  assert.deepEqual(r.gpt.만료경보, ['free.key D-7 경보(3일)']);
  assert.deepEqual(r.gpt.계정들.map(a => [a.이름, a.주간사용률]), [['bake1', 50]]);
  assert.deepEqual(r.media.flow.계정, { 'flow.one': 3, 'flow.two': 2, two: 1 });
  assert.deepEqual(r.claude.계정들.map(a => a.별칭), ['aaa.person']);
  assert.deepEqual(r.claude.임대.활성.map(a => a.별칭), ['legacy.person']);
  const 환경 = { ...process.env, SYNK_CLAUDE_SUBS_DIR: 판.subs, SYNK_RESOURCE_STATE_DIR: 판.state, SYNK_CLAUDE_SCHED_DIR: 판.sched };
  for (const k of ['SYNK_OPUS_WORKER_STATE', 'CLAUDE_CONFIG_DIR', 'SYNK_RESOURCE_DEFAULT_LOGIN_DIR']) delete 환경[k];
  for (const 인자 of [['--json'], [], ['--json', '--감속판정'], ['--감속판정']]) {
    const 출력 = spawnSync(process.execPath, [장부CLI, ...인자], { env: 환경, encoding: 'utf8' });
    assert.equal(출력.status, 0, 출력.stderr);
    assert.ok(!출력.stdout.includes('@'), `${인자.join(' ')}: ${출력.stdout}`);
  }
  assert.equal(장부.별칭화(' a.b@c.d '), 'a.b');
  assert.equal(장부.별칭화('@only', '대체'), '대체');
  assert.equal(장부.이메일세척('x q.w@e.co.kr y'), 'x q.w y');
  임대.임대반납(판.db, 행.열쇠, 행.leaseId);
});

test('자원장부 · Flow 오늘 잔여가 12샷 미만이면 flow_pause, 다른 날 기록은 오늘 0샷, 파일이 없으면 미확인 · Dreamina 기준선', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa')], flow: { date: KST오늘(), accounts: { '77yuhbs': 12, unmet23: 12, yuhobuilds: 10, unmet25: 6 } } });
  let r = 판.모으기();
  assert.deepEqual([r.media.flow.상한, r.media.flow.소모, r.media.flow.잔여], [48, 40, 8]);
  assert.equal(r.backpressure.flow_pause, true);
  fs.writeFileSync(path.join(판.state, 'flow-shots.json'), JSON.stringify({ days: { [KST오늘()]: { '77yuhbs': 20, unmet23: 16 } } }));
  r = 판.모으기();
  assert.deepEqual([r.media.flow.잔여, r.backpressure.flow_pause], [12, false]);
  fs.writeFileSync(path.join(판.state, 'flow-shots.json'), JSON.stringify({ date: '2000-01-01', accounts: { '77yuhbs': 48 } }));
  assert.equal(판.모으기().media.flow.잔여, 48);
  fs.rmSync(path.join(판.state, 'flow-shots.json'));
  r = 판.모으기();
  assert.equal(r.media.flow.확인됨, false);
  assert.deepEqual([r.backpressure.flow_pause, r.backpressure.verified.flow_pause], [false, false]);
  assert.equal(r.media.dreamina.월기준선, 23500);
  assert.equal(r.aiCalls, 0);
});

test('자원장부 · CLI --json · --감속판정은 0토큰으로 결정론적으로 돌고, 모르는 인자는 종료 2', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { 주간: 100 })], flow: { date: KST오늘(), accounts: { a: 1 } } });
  const 환경 = { ...process.env, SYNK_CLAUDE_SUBS_DIR: 판.subs, SYNK_RESOURCE_STATE_DIR: 판.state, SYNK_CLAUDE_SCHED_DIR: 판.sched };
  for (const k of ['SYNK_OPUS_WORKER_STATE', 'CLAUDE_CONFIG_DIR', 'SYNK_RESOURCE_DEFAULT_LOGIN_DIR']) delete 환경[k];
  const 전체 = spawnSync(process.execPath, [장부CLI, '--json'], { env: 환경, encoding: 'utf8' });
  assert.equal(전체.status, 0, 전체.stderr);
  const j = JSON.parse(전체.stdout);
  for (const k of ['claude', 'gpt', 'media', 'schedules', 'backpressure']) assert.ok(j[k], k);
  assert.deepEqual(Object.keys(j.schedules.그룹).sort(), ['browser-publish', 'final-check', 'general', 'origin-build', 'video-heavy']);
  assert.equal(j.schedules.그룹['origin-build'].정원, 2);
  const 판정 = spawnSync(process.execPath, [장부CLI, '--json', '--감속판정'], { env: 환경, encoding: 'utf8' });
  const b = JSON.parse(판정.stdout);
  assert.deepEqual([b.build_pause, b.verified.build_pause, b.flow_pause], [true, true, false]);
  const 사람 = spawnSync(process.execPath, [장부CLI], { env: 환경, encoding: 'utf8' });
  assert.match(사람.stdout, /빌드 쉼 권고/);
  assert.equal(spawnSync(process.execPath, [장부CLI, '--모름'], { env: 환경, encoding: 'utf8' }).status, 2);
});

// ───────────────────────── 5) origin-build 2트랙 예약 ─────────────────────────

test('클로드예약 · origin-build 전용 그룹 정원 2, shift(02:30 · 14:30 · 1-2 · 180분)와 enter(02:30 · 14:30 · 3-4 · 180분)', () => {
  const cat = C.loadCatalog();
  assert.equal(cat.concurrencyGroups['origin-build'], 2);
  assert.equal(cat.concurrencyGroups.general, 2);
  const 그룹 = cat.tasks.filter(t => t.concurrencyGroup === 'origin-build');
  assert.deepEqual(그룹.map(t => t.id), ['origin-build-shift', 'origin-build-enter']);
  assert.ok(!cat.tasks.some(t => t.concurrencyGroup === 'general' && /^origin-build/.test(t.id)), 'origin-build가 general 그룹에 남았다');
  for (const [id, track, range] of [['origin-build-shift', 'shift', '1-2'], ['origin-build-enter', 'enter', '3-4']]) {
    const t = cat.tasks.find(x => x.id === id);
    assert.deepEqual({ taskName: t.taskName, schedule: t.schedule, concurrencyGroup: t.concurrencyGroup, timeoutMin: t.timeoutMin, worktree: t.worktree, model: t.model,
      precheck: t.precheck, track: t.track, remoteSlotRange: t.remoteSlotRange, remoteTimeoutSec: t.remoteTimeoutSec, mode: t.mode },
    { taskName: `SYNK 클로드예약 ${id}`, schedule: { type: 'daily', times: ['02:30', '14:30'] }, concurrencyGroup: 'origin-build', timeoutMin: 180, worktree: 'light',
      model: 'gemini-4-neon-high', precheck: 'origin-board-next', track, remoteSlotRange: range, remoteTimeoutSec: 3600, mode: 'local-rotate' });
  }
  // 목록 검사 — 잘못된 줄기 · 범위 · 겹치는 범위 · 시간 한도는 거절한다.
  const base = () => JSON.parse(fs.readFileSync(C.CATALOG_PATH, 'utf8'));
  const shift = c => c.tasks.find(t => t.id === 'origin-build-shift');
  for (const 고침 of [c => { shift(c).track = 'both'; }, c => { shift(c).remoteSlotRange = '2-1'; }, c => { shift(c).remoteSlotRange = '0-2'; },
    c => { shift(c).remoteSlotRange = '3-5'; }, c => { shift(c).remoteTimeoutSec = 30; }, c => { shift(c).skillFrom = 'origin-build-shift'; }]) {
    const c = base();
    고침(c);
    assert.throws(() => C.validateCatalog(c), /목록\.json 검사 실패/);
  }
});

const FAKE_WORKER = `const fs = require('fs'); const argv = process.argv.slice(2); const get = k => argv[argv.indexOf(k) + 1];
fs.writeFileSync(process.env.FAKE_ARGS_OUT, JSON.stringify({ argv, prompt: fs.readFileSync(get('--지시문'), 'utf8'),
  track: process.env.SYNK_ORIGIN_TRACK ?? null, range: process.env.SYNK_REMOTE_SLOT_RANGE ?? null,
  allowedRange: process.env.SYNK_REMOTE_ALLOWED_SLOT_RANGE ?? null,
  remoteEnabled: process.env.SYNK_ORIGIN_REMOTE_ENABLED ?? null,
  timeout: process.env.SYNK_REMOTE_TIMEOUT_SEC ?? null }));`;
const FAKE_BOARD = `require('fs').writeFileSync(process.env.FAKE_BOARD_ARGS, JSON.stringify(process.argv.slice(2))); process.stdout.write(process.env.FAKE_BOARD_OUT || '');`;
const FAKE_LEDGER = 'process.stdout.write(process.env.FAKE_LEDGER_OUT || ""); process.exit(Number(process.env.FAKE_LEDGER_CODE || 0));';
const SKILL = '---\nname: origin-build\ndescription: 시험\n---\n\n# 구현 회차\n\ndocs/오리진/역할/구현.md를 읽고 돈다.\n';

function 예약판(t, { ledger = true } = {}) {
  const dir = 임시(t, 'sched');
  const f = { dir, stateDir: path.join(dir, 'state'), appTasksDir: path.join(dir, 'app'), codeRoot: path.join(dir, 'code'), mainRepo: path.join(dir, 'main'), ext: path.join(dir, 'ext') };
  for (const d of [path.join(f.codeRoot, 'tools'), path.join(f.mainRepo, 'tools'), f.ext]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(f.codeRoot, 'tools', '오푸스워커.js'), FAKE_WORKER);
  if (ledger) fs.writeFileSync(path.join(f.codeRoot, 'tools', '자원장부.js'), FAKE_LEDGER);
  fs.writeFileSync(path.join(f.mainRepo, 'tools', '오리진판.js'), FAKE_BOARD);
  f.writeSkill = (id, text = SKILL) => { fs.mkdirSync(path.join(f.stateDir, 'skills', id), { recursive: true }); fs.writeFileSync(path.join(f.stateDir, 'skills', id, 'SKILL.md'), text); };
  f.writeApp = (id, text) => { fs.mkdirSync(path.join(f.appTasksDir, id), { recursive: true }); fs.writeFileSync(path.join(f.appTasksDir, id, 'SKILL.md'), text); };
  f.args = path.join(dir, 'args.json');
  f.boardArgs = path.join(dir, 'board-args.json');
  // 본인 전용 폴더 보호(Windows PowerShell)는 실제 코드에서 30초 한도로 끊긴다. 12-17 CPU가 100%인 PC에서 33.7초 만에
  // ACL_PROTECT_FAILED(종료 null)로 멈춰 시험이 깨졌다. 이 시험들이 보는 것은 슬롯과 계정 판단이라, 그 한도를 넘긴 때만
  // 실행하는 동안과 그 뒤의 부하로 판정한다(tests/_부하판정.cjs). 측정이 30초를 넘으므로 앞의 부하는 따로 재지 않는다.
  // 바빴으면 건너뜀을 걸고 같은 오류를 다시 던진다. TAP에는 not ok N - 이름 # SKIP으로 찍히고 node와 tools/관련시험.js 모두 건너뜀으로 센다.
  f.run = async (id, env = {}, 덧 = {}) => {
    fs.rmSync(f.args, { force: true });
    fs.rmSync(f.boardArgs, { force: true });
    const 바탕 = { ...process.env };
    for (const k of ['SYNK_ORIGIN_TRACK', 'SYNK_REMOTE_SLOT_RANGE', 'SYNK_REMOTE_ALLOWED_SLOT_RANGE', 'SYNK_ORIGIN_REMOTE_ENABLED', 'SYNK_REMOTE_TIMEOUT_SEC']) delete 바탕[k];
    const 동안 = cpuWindow();
    try {
      return await runScheduledTask({
      // 이 fixture는 Claude 구독 경로와 기존 워커 계약을 검사한다. 실제 구독 분기는 네온 통합 시험에서 확인한다.
      catalog: { ...C.loadCatalog(), tasks: C.loadCatalog().tasks.map(t => t.mode === 'local-rotate' ? { ...t, model: 'claude-opus-5-5' } : t) }, id, stateDir: f.stateDir, appTasksDir: f.appTasksDir, repoRoot: f.codeRoot, mainRepo: f.mainRepo, workDir: f.ext,
        notifyImpl: async () => ({ ok: true }), slotWaitMs: 200, slotPollMs: 20,
        env: { ...바탕, FAKE_ARGS_OUT: f.args, FAKE_BOARD_ARGS: f.boardArgs, FAKE_BOARD_OUT: JSON.stringify({ 장: [{ id: 'x' }], 뺀것: [] }), ...env }, ...덧 });
    } catch (e) {
      if (e?.code === 'ACL_PROTECT_FAILED' && e.cause?.code === 'ETIMEDOUT') {
        const 동안값 = 동안();
        const 뒤 = machineLoad();
        const 바쁨 = loaded(동안값) || loaded(뒤);
        const 글 = `${바쁨 ? 'loaded' : 'standalone'}, during cpu ${동안값.cpu ?? '?'}%, after ${loadText(뒤)}`;
        t.diagnostic(`본인 전용 폴더 보호 30초 한도 missed; ${글}`);
        if (바쁨) t.skip(`본인 전용 폴더 보호 30초 한도 not judged in a loaded run: ${글}`);
      }
      throw e;
    }
  };
  f.읽기 = () => JSON.parse(fs.readFileSync(f.args, 'utf8'));
  return f;
}

test('클로드예약 · 두 줄기 회차는 --줄기로 그 줄기 장만 사전 점검하고, 공용 origin-build 정본에 줄기 · 원격 안내를 붙이며, 환경변수를 넘긴다', async t => {
  const f = 예약판(t);
  f.writeSkill('origin-build');
  for (const [id, track, range] of [['origin-build-shift', 'shift', '1-2'], ['origin-build-enter', 'enter', '3-4']]) {
    const r = await f.run(id, { SYNK_ORIGIN_TRACK: 'stale', SYNK_REMOTE_SLOT_RANGE: '5-8', SYNK_REMOTE_ALLOWED_SLOT_RANGE: '5-8' });
    assert.equal(r.status, 'ok', JSON.stringify(r));
    assert.deepEqual(JSON.parse(fs.readFileSync(f.boardArgs, 'utf8')), ['다음', '--수', '1', '--줄기', track, '--강제상한', '--원격', '--json']);
    const w = f.읽기();
    assert.deepEqual([w.track, w.range, w.allowedRange, w.remoteEnabled, w.timeout], [track, range, range, '1', '3600'], '부모 환경변수를 덮지 않았다');
    assert.match(w.prompt, /docs\/오리진\/역할\/구현\.md를 읽고 돈다/, '공용 구현 정본을 읽지 않았다');
    assert.match(w.prompt, new RegExp(`오리진판\\.js 다음 --수 1 --줄기 ${track} --강제상한 --원격`));
    assert.match(w.prompt, new RegExp(`원격오푸스워커\\.js --슬롯범위 ${range} --시간한도 3600`));
    assert.match(w.prompt, /SYNK_REMOTE_ALLOWED_SLOT_RANGE/);
    assert.match(w.prompt, /SELF_PARENT_LEASE_DEADLOCK/);
    assert.match(w.prompt, /적기 <id> --놓음 --글/, '원격 중단 때의 체크포인트 안내가 없다');
  }
  // 줄기 장이 없으면 0토큰으로 건너뛴다.
  const 없음 = await f.run('origin-build-enter', { FAKE_BOARD_OUT: JSON.stringify({ 장: [], 뺀것: [] }) });
  assert.equal(없음.status, 'skipped_no_work');
  assert.equal(fs.existsSync(f.args), false);
  // 줄기가 없는 작업은 줄기 · 원격 환경변수를 물려주지 않는다.
  f.writeSkill('session-retro', '---\nname: s\n---\n\n본문\n');
  const 일반 = await f.run('session-retro', { SYNK_ORIGIN_TRACK: 'stale', SYNK_REMOTE_SLOT_RANGE: '5-8', SYNK_REMOTE_ALLOWED_SLOT_RANGE: '5-8', SYNK_ORIGIN_REMOTE_ENABLED: '1', SYNK_REMOTE_TIMEOUT_SEC: '60' });
  assert.equal(일반.status, 'ok');
  assert.deepEqual([f.읽기().track, f.읽기().range, f.읽기().allowedRange, f.읽기().remoteEnabled, f.읽기().timeout], [null, null, null, null, null]);
  // 드라이런 계획에도 줄기 · 범위가 보인다.
  const 계획 = await f.run('origin-build-shift', {}, { dryRun: true });
  assert.deepEqual([계획.plan.track, 계획.plan.remoteSlotRange, 계획.plan.remoteTimeoutSec, 계획.plan.concurrencyGroup, 계획.plan.skillId], ['shift', '1-2', 3600, 'origin-build', 'origin-build']);
});

test('클로드예약 · 자원 장부 build_pause는 verified일 때만 막고(skipped_backpressure), 못 읽거나 확인 안 된 판정이면 경고만 남기고 돈다', async t => {
  const f = 예약판(t);
  f.writeSkill('origin-build');
  const 막음 = await f.run('origin-build-shift', { FAKE_LEDGER_OUT: JSON.stringify({ build_pause: true, verified: { build_pause: true }, 까닭: { build_pause: '빌릴 계정 없음' } }) });
  assert.equal(막음.status, 'skipped_backpressure');
  assert.equal(막음.exitCode, 0);
  assert.equal(막음.backpressure, '빌릴 계정 없음');
  assert.equal(fs.existsSync(f.args), false, '막았는데 워커를 불렀다');
  for (const env of [
    { FAKE_LEDGER_OUT: JSON.stringify({ build_pause: true, verified: { build_pause: false } }) },
    { FAKE_LEDGER_OUT: 'not json' },
    { FAKE_LEDGER_OUT: '', FAKE_LEDGER_CODE: '9' },
    { FAKE_LEDGER_OUT: JSON.stringify({ backpressure: { build_pause: false, verified: { build_pause: true } } }) },
  ]) {
    const r = await f.run('origin-build-enter', env);
    assert.equal(r.status, 'ok', JSON.stringify(env));
  }
  const 없는장부 = 예약판(t, { ledger: false });
  없는장부.writeSkill('origin-build');
  assert.equal((await 없는장부.run('origin-build-shift')).status, 'ok', '장부가 없으면 막지 않는다');
});

test('클로드예약 · 공용 정본의 원래 앱 예약(origin-build)이 살아 있으면 두 줄기 모두 이중 실행으로 멈추고, 이관은 그 줄기의 정지 파일을 풀지 않는다', async t => {
  const f = 예약판(t);
  f.writeSkill('origin-build');
  f.writeApp('origin-build', SKILL);
  const r = await f.run('origin-build-shift');
  assert.equal(r.status, 'app_not_stopped');
  const 계획 = 이관.planMigration({ catalog: C.loadCatalog(), stateDir: f.stateDir, appTasksDir: f.appTasksDir });
  const 줄기 = 계획.filter(x => x.skillFrom === 'origin-build');
  assert.deepEqual(줄기.map(x => [x.id, x.action]), [['origin-build-shift', 'shared_app_active'], ['origin-build-enter', 'shared_app_active']]);
  // 앱이 정지 스텁이면 정본을 함께 써서 켤 수 있다.
  f.writeApp('origin-build', C.makeStoppedStub({ id: 'origin-build', title: 'origin-build', targetDesc: '시험', migratedAt: new Date().toISOString() }));
  assert.deepEqual(이관.planMigration({ catalog: C.loadCatalog(), stateDir: f.stateDir, appTasksDir: f.appTasksDir }).filter(x => x.skillFrom).map(x => x.action), ['app_missing', 'app_missing']);
  assert.equal((await f.run('origin-build-shift')).status, 'ok');
  // 정본이 없으면 missing_source(경고)로 두고 켜지 않는다.
  fs.rmSync(path.join(f.stateDir, 'skills', 'origin-build'), { recursive: true });
  assert.deepEqual(이관.planMigration({ catalog: C.loadCatalog(), stateDir: f.stateDir, appTasksDir: f.appTasksDir }).filter(x => x.skillFrom).map(x => x.action), ['missing_source', 'missing_source']);
});

test('클로드예약 P1-18 · 계정 여유가 1개면 원격 위임 없이 직접 실행(=0), 짝 줄기 활성 중 3개 미만이면 양보(origin_build_account_headroom)', async t => {
  const f = 예약판(t);
  f.writeSkill('origin-build');
  // 1) 여유 1개뿐: 로컬 직접 실행(SYNK_ORIGIN_REMOTE_ENABLED=0)
  const 하나 = JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: 1 }, backpressure: { build_pause: false, verified: { build_pause: true } } });
  const r1 = await f.run('origin-build-shift', { FAKE_LEDGER_OUT: 하나 });
  assert.equal(r1.status, 'ok', JSON.stringify(r1));
  const w1 = f.읽기();
  assert.equal(w1.remoteEnabled, '0');
  assert.match(w1.prompt, /원격오푸스워커\.js.*중첩해 부르지 말고/);
  // 2) 짝 줄기가 이미 origin-build 그룹 슬롯 0을 쥐고 있고 여유 계정이 2개(3개 미만): 양보
  const 둘 = JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: 2 }, backpressure: { build_pause: false, verified: { build_pause: true } } });
  const 짝잠금 = OS잠금(path.join(f.stateDir, 'locks', 'group-origin-build-slot-0.lock.sqlite'));
  try {
    const r2 = await f.run('origin-build-enter', { FAKE_LEDGER_OUT: 둘 });
    assert.equal(r2.status, 'skipped_backpressure', JSON.stringify(r2));
    assert.equal(r2.reason, 'origin_build_account_headroom');
    assert.equal(fs.existsSync(f.args), false);
    // 여유 계정이 3개 이상이면 짝 줄기가 돌아도 정상 원격 2단 실행(=1)
    const 셋 = JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: 3 }, backpressure: { build_pause: false, verified: { build_pause: true } } });
    const r3 = await f.run('origin-build-enter', { FAKE_LEDGER_OUT: 셋 });
    assert.equal(r3.status, 'ok', JSON.stringify(r3));
    assert.equal(f.읽기().remoteEnabled, '1');
  } finally {
    짝잠금.풀기();
  }
});

test('클로드예약 Claude r2 P2-1 · 0번 슬롯 주인은 짝 줄기가 돌고 여유가 3개 미만이어도 양보하지 않고 원격 없이(=0) 직접 진행한다 · 후발 슬롯만 양보', async t => {
  const { decideAccountHeadroom } = require('../tools/클로드예약/실행.js');
  const 장 = n => ({ claude: { 확인됨: true, 빌릴수있는계정수: n } });
  assert.deepEqual([decideAccountHeadroom({ ledger: 장(2), activeSiblings: 1, mySlot: 0 })].map(h => [h.skip, h.remoteEnabled]), [[false, false]]);
  assert.deepEqual([decideAccountHeadroom({ ledger: 장(1), activeSiblings: 1, mySlot: 0 })].map(h => [h.skip, h.remoteEnabled]), [[false, false]]);
  assert.equal(decideAccountHeadroom({ ledger: 장(2), activeSiblings: 1, mySlot: 1 }).skip, true);
  assert.equal(decideAccountHeadroom({ ledger: 장(3), activeSiblings: 1, mySlot: 1 }).skip, false);
  // 두 줄기가 함께 깨는 경우를 흉내: 짝 줄기가 후발 슬롯(1)을 쥐고 있어도 0번 슬롯을 잡은 이 회차는 양보하지 않는다.
  const f = 예약판(t);
  f.writeSkill('origin-build');
  const 둘 = JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: 2 }, backpressure: { build_pause: false, verified: { build_pause: true } } });
  const 짝잠금 = OS잠금(path.join(f.stateDir, 'locks', 'group-origin-build-slot-1.lock.sqlite'));
  try {
    const r = await f.run('origin-build-shift', { FAKE_LEDGER_OUT: 둘 });
    assert.equal(r.status, 'ok', JSON.stringify(r));
    assert.equal(f.읽기().remoteEnabled, '0', '0번 슬롯 주인이 짝 줄기의 원격 몫을 썼다');
  } finally { 짝잠금.풀기(); }
});

test('원격 r2 P1-12 · SYNK_ORIGIN_REMOTE_ENABLED=0이면 슬롯 · 계정 임대를 잡기 전에 REMOTE_DISABLED_BY_HEADROOM으로 종료 2 · 로컬 자동 라우팅은 이 PC에서 돈다', async t => {
  let 부름 = 0;
  const 덧 = { 일꾼서버: new Proxy({}, { get: () => { 부름 += 1; throw new Error('서버를 건드렸다'); } }), 원래글: '지시', 오푸스: { 고정파일경로: () => { 부름 += 1; return null; } } };
  const 원래쓰기 = process.stderr.write;
  let 글 = '';
  process.stderr.write = (c, ...a) => { 글 += c; return true; };
  let code;
  try { code = await 원격.실행(['--슬롯범위', '1-2'], { SYNK_ORIGIN_REMOTE_ENABLED: '0' }, 덧); } finally { process.stderr.write = 원래쓰기; }
  assert.equal(code, 2);
  assert.equal(부름, 0, '원격을 끈 회차가 서버나 임대 장부를 건드렸다');
  assert.match(글, /REMOTE_DISABLED_BY_HEADROOM/);
  assert.equal(require(워커).원격모드판정({}, { SYNK_ORIGIN_REMOTE_ENABLED: '0' }), 'local');
  assert.equal(require(워커).원격모드판정({}, { SYNK_ORIGIN_REMOTE_ENABLED: '1' }), 'auto');
});

test('클로드예약 P1-16 · P3-1 · 공용 origin-build 앱 원본 일괄 이관 · deprecatedIds 원복 · disabled-origin-build.flag 승계 · 예약설치 BOM', async t => {
  const f = 예약판(t);
  const cat = C.loadCatalog();
  assert.deepEqual(C.deprecatedIdsOf(cat), ['origin-build']);
  // 1) 앱에 원본 origin-build만 살아 있고 새 두 줄기에 pending restored flag가 걸려 있을 때 runMigration이 한 번에 전환한다.
  f.writeApp('origin-build', SKILL);
  fs.mkdirSync(f.stateDir, { recursive: true });
  fs.writeFileSync(path.join(f.stateDir, 'restored-origin-build-shift.flag'), 'pending\n');
  fs.writeFileSync(path.join(f.stateDir, 'restored-origin-build-enter.flag'), 'pending\n');
  const mig = 이관.runMigration({ catalog: cat, stateDir: f.stateDir, appTasksDir: f.appTasksDir, skipSchedulerCheck: true });
  assert.ok(mig.items.some(x => x.id === 'origin-build' && x.action === 'migrated'), JSON.stringify(mig));
  assert.ok(mig.items.some(x => x.id === 'origin-build-shift' && x.action === 'shared_migrated'), JSON.stringify(mig));
  assert.ok(mig.items.some(x => x.id === 'origin-build-enter' && x.action === 'shared_migrated'), JSON.stringify(mig));
  assert.ok(mig.backupDir, '백업 폴더가 만들어지지 않았다');
  assert.ok(C.validateCanonicalSkill(path.join(f.stateDir, 'skills', 'origin-build', 'SKILL.md')).ok);
  assert.ok(C.isStoppedStub(fs.readFileSync(path.join(f.appTasksDir, 'origin-build', 'SKILL.md'), 'utf8')));
  assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-origin-build-shift.flag')), false);
  assert.equal(fs.existsSync(path.join(f.stateDir, 'restored-origin-build-enter.flag')), false);
  // 2) 사람이 disabled-origin-build.flag를 두면 두 줄기 모두 disabled로 멈춘다.
  fs.writeFileSync(path.join(f.stateDir, 'disabled-origin-build.flag'), 'manual\n');
  for (const id of ['origin-build-shift', 'origin-build-enter']) {
    const d = await f.run(id);
    assert.equal(d.status, 'disabled', `${id}: ${JSON.stringify(d)}`);
    assert.equal(d.flag, 'disabled-origin-build.flag');
  }
  fs.rmSync(path.join(f.stateDir, 'disabled-origin-build.flag'));
  // 3) deprecatedIds(origin-build) 백업으로 --되돌리기가 성공하고 앱 원본이 복원되며 두 줄기가 restored 정지된다.
  const rev = 이관.restoreBackup({ catalog: cat, stateDir: f.stateDir, appTasksDir: f.appTasksDir, backupDir: mig.backupDir });
  assert.deepEqual(rev.restored, ['origin-build']);
  assert.equal(fs.readFileSync(path.join(f.appTasksDir, 'origin-build', 'SKILL.md'), 'utf8'), SKILL);
  assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-origin-build.flag')));
  assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-origin-build-shift.flag')));
  assert.ok(fs.existsSync(path.join(f.stateDir, 'restored-origin-build-enter.flag')));
  // 4) 예약설치.ps1 UTF-8 BOM 유지 및 Windows에서 -Remove -Only origin-build -DryRun 허용 확인
  const ps1Path = path.join(__dirname, '..', 'tools', '클로드예약', '예약설치.ps1');
  const bom = fs.readFileSync(ps1Path).subarray(0, 3);
  assert.deepEqual([...bom], [0xEF, 0xBB, 0xBF], '예약설치.ps1에 UTF-8 BOM이 없다');
  if (process.platform === 'win32') {
    // 예약 작업에서 시작한 Windows PowerShell도 한글 미리보기를 UTF-8로 내보내도록 한다.
    const 명령 = [
      '$ErrorActionPreference = "Stop"',
      '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
      '& $env:SYNK_TEST_INSTALLER -Remove -Only origin-build -DryRun -RepoRoot $env:SYNK_TEST_ROOT',
    ].join('\n');
    // 끊김 한도는 멈춘 판을 막는 안전장치다. 윈도우 CI 러너에서는 Windows PowerShell과 작업 스케줄러 조회가 30초를 넘겨 아무것도 내지 못한 채
    // 끊긴 일이 있어(12-18 f5eb74b74 시도 2, 이 PC에서는 2초 안팎) 시험 한도(120초) 안에서 넉넉히 둔다. 종료 코드와 출력 판정은 그대로다.
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 명령], {
      env: { ...process.env, SYNK_TEST_INSTALLER: ps1Path, SYNK_TEST_ROOT: path.join(__dirname, '..') },
      encoding: 'utf8', windowsHide: true, timeout: 90_000,
    });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /Would remove deprecated: SYNK 클로드예약 origin-build/);
  }
});

test('클로드예약 r2 P1-10 · 공용 원본 origin-build를 --끄기 · --켜기로 다루고, 줄기만 켜면 stillBlockedBy로 알리며 --상태에 승계 정지 사유를 보인다', async t => {
  const f = 예약판(t);
  const cat = C.loadCatalog();
  f.writeApp('origin-build', SKILL);
  const mig = 이관.runMigration({ catalog: cat, stateDir: f.stateDir, appTasksDir: f.appTasksDir, skipSchedulerCheck: true });
  assert.ok(mig.items.some(x => x.id === 'origin-build' && x.action === 'migrated'), JSON.stringify(mig));
  const o = { stateDir: f.stateDir, appTasksDir: f.appTasksDir };
  const flag = path.join(f.stateDir, 'disabled-origin-build.flag');
  // --끄기 origin-build — 두 줄기를 한 번에 멈춘다.
  const 끔 = 이관.run(['--끄기', 'origin-build'], o);
  assert.equal(끔.shared, true);
  assert.deepEqual(끔.sharedFor.sort(), ['origin-build-enter', 'origin-build-shift']);
  assert.ok(fs.existsSync(flag));
  for (const id of ['origin-build-shift', 'origin-build-enter']) {
    const d = await f.run(id);
    assert.equal(d.status, 'disabled', JSON.stringify(d));
    assert.equal(d.flag, 'disabled-origin-build.flag');
  }
  // --상태 — 승계된 정지 사유가 보인다.
  const st = 이관.run(['--상태'], o);
  for (const id of ['origin-build-shift', 'origin-build-enter']) {
    const x = st.tasks.find(y => y.id === id);
    assert.deepEqual([x.disabled, x.disabledReason, x.inheritedDisabled], [true, 'disabled-origin-build.flag', true], JSON.stringify(x));
  }
  const 남 = st.tasks.find(y => y.mode === 'local-rotate' && !y.id.startsWith('origin-build'));
  assert.deepEqual([남.disabled, 남.disabledReason, 남.inheritedDisabled], [false, null, false]);
  // 줄기만 켜면 조용히 성공하지 않는다.
  fs.writeFileSync(path.join(f.stateDir, 'disabled-origin-build-shift.flag'), 'manual\n');
  const 줄기켬 = 이관.run(['--켜기', 'origin-build-shift'], o);
  assert.equal(fs.existsSync(path.join(f.stateDir, 'disabled-origin-build-shift.flag')), false);
  assert.equal(줄기켬.stillBlockedBy, 'disabled-origin-build.flag');
  assert.equal(줄기켬.inheritedDisabled, true);
  assert.match(줄기켬.warning, /INHERITED_DISABLED.*--켜기 origin-build/);
  // restored-origin-build.flag가 있거나 정본이 깨졌으면 공용 원본 --켜기를 거절한다.
  fs.writeFileSync(path.join(f.stateDir, 'restored-origin-build.flag'), 'restored\n');
  assert.throws(() => 이관.run(['--켜기', 'origin-build'], o), e => e.code === 'ENABLE_REFUSED' && /원복 상태/.test(e.message));
  fs.rmSync(path.join(f.stateDir, 'restored-origin-build.flag'));
  f.writeApp('origin-build', SKILL);
  assert.throws(() => 이관.run(['--켜기', 'origin-build'], o), e => e.code === 'ENABLE_REFUSED' && /앱 예약이 아직 살아 있음/.test(e.message));
  fs.rmSync(path.join(f.appTasksDir, 'origin-build'), { recursive: true });
  // 정상이면 공용 정지를 지우고, 두 줄기가 다시 돈다.
  const 켬 = 이관.run(['--켜기', 'origin-build'], o);
  assert.equal(켬.disabled, false);
  assert.equal(fs.existsSync(flag), false);
  assert.equal(이관.run(['--켜기', 'origin-build-enter'], o).stillBlockedBy, undefined);
  assert.equal(이관.run(['--상태'], o).tasks.find(y => y.id === 'origin-build-shift').disabled, false);
  // 목록에 없는 다른 id는 여전히 거절한다.
  assert.throws(() => 이관.run(['--끄기', 'origin-plan'], o), /UNKNOWN_ID/);
});

// ───────────────────────── r3 잔존 · 신규 P1 ─────────────────────────

test('자원장부 · r3 P1-D · 부모 임대 행이 회수됐어도 UNCONFIRMED_CHILD_EXIT 격리가 남은 계정은 빌릴수있는계정수에서 빼고 격리중으로 표기한다', t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa'), 클로드줄('claude-bbb')] });
  let r = 판.모으기();
  assert.deepEqual([r.claude.가용계정수, r.claude.빌릴수있는계정수], [2, 2]);
  const A = { 이름: 'claude-aaa', configDir: path.join(판.subs, 'accounts', 'claude-aaa'), email: 'aaa@example.com' };
  const B = { 이름: 'claude-bbb', configDir: path.join(판.subs, 'accounts', 'claude-bbb'), email: 'bbb@example.com' };
  임대.임대표초기화(판.db);
  // 부모 임대 행 없이 격리만 남는다(부모가 끝나 임대 행이 회수된 상태).
  임대.임대격리표시(판.db, 임대.계정열쇠(A), { leaseId: 'gone-parent', childPid: process.pid });
  assert.deepEqual(임대.임대행읽기(판.db), []);
  assert.deepEqual([...임대.활성격리열쇠들(판.db, { 지금: new Date() })], [임대.계정열쇠(A)]);
  r = 판.모으기();
  assert.deepEqual([r.claude.가용계정수, r.claude.빌릴수있는계정수], [2, 1], JSON.stringify(r.claude.계정들));
  assert.equal(r.claude.계정들.find(a => a.별칭 === 'aaa').격리중, true);
  assert.equal(r.claude.계정들.find(a => a.별칭 === 'bbb').격리중, undefined);
  // 실제 임대 함수와 같은 판정이다 — 격리된 A는 거절하고 B를 준다.
  const 잡음 = 임대.계정빌리기(판.db, { 후보목록: [A, B], 작업ID: 'c-9-r', 슬롯: 1 });
  assert.equal(잡음.계정, B);
  임대.임대반납(판.db, 잡음.열쇠, 잡음.leaseId);
  // 격리 시간이 지났고 자식도 죽었으면 다시 센다.
  assert.deepEqual([...임대.활성격리열쇠들(판.db, { 지금: new Date(Date.now() + 10 * 60 * 1000), 살아있나: () => false })], []);
});

test('로컬 워커 · r3 P1-4 · 일반 워커와 NO_ROTATE · --resume이 같은 임대DB경로결정 하나로 같은 장부(구독 폴더 없으면 홈 대체)를 쓴다 · NO_LEASE=1만 끈다', t => {
  const 워커모듈 = require(워커);
  assert.equal(워커모듈.임대DB경로, 워커모듈.임대DB경로결정, '임대 장부 자리 함수가 둘로 갈라졌다');
  // 구독 폴더 설정이 없는 합성 환경(시험 표식 없음): 일반 워커와 CLAUDE_CONFIG_DIR + NO_ROTATE가 똑같은 홈 대체 DB를 쓴다.
  const 합성 = {};
  if (process.platform === 'win32' && process.env.APPDATA) 합성.APPDATA = process.env.APPDATA;
  const 일반 = 워커모듈.임대DB경로결정(합성);
  const 고정끔 = 워커모듈.임대DB경로결정({ ...합성, CLAUDE_CONFIG_DIR: path.join(os.tmpdir(), 'acct-x'), SYNK_CLAUDE_NO_ROTATE: '1' });
  assert.ok(일반, '일반 워커가 임대 장부 자리를 정하지 못했다');
  assert.equal(고정끔, 일반, 'NO_ROTATE + CLAUDE_CONFIG_DIR가 일반 워커와 다른 임대 장부를 썼다');
  if (process.platform === 'linux') assert.equal(일반, 임대.임대DB파일(path.join(os.homedir(), '.claude', 'opus-worker-active.sqlite')));
  // 고정 표(pin)는 NO_ROTATE에서 끄지만 임대는 끄지 않는다.
  assert.equal(워커모듈.고정파일경로({ ...합성, SYNK_CLAUDE_NO_ROTATE: '1' }), null);
  assert.equal(워커모듈.임대DB경로결정({ ...합성, SYNK_CLAUDE_NO_ROTATE: '1', SYNK_OPUS_NO_LEASE: '1' }), null);
  // 실행로컬은 이 함수 하나만 부른다.
  const 소스 = fs.readFileSync(워커, 'utf8');
  assert.match(소스, /로컬임대준비\(임대DB경로결정\(env\), env\)/);
});

test('로컬 워커 · r3 P1-5 · 종료 신호 중에는 메인 루프 finally · 끝()이 임대를 놓지 못하고, 등록된 자식(재인증 포함)이 하나라도 남으면 반납 대신 격리한다', async t => {
  const 뿌리 = 임시(t, 'sigflag');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com');
  const 워커모듈 = require(워커);
  const 준비 = 워커모듈.로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  assert.equal(준비.빌리기(A), true);
  assert.equal(준비.신호종료중, false);
  // 본 실행 자식이 먼저 닫혀 메인 루프 finally가 놓기()를 부르는 사이, 재인증 자식은 아직 살아 있다(끄기가 끝나지 않았다).
  const 결과 = await 준비.종료정리({
    끄기: async () => {
      준비.놓기();
      준비.끝();
      assert.equal(임대.임대행읽기(db).length, 1, '신호 정리 중 메인 루프 finally가 임대를 반납했다');
      return false;
    },
    남은PID: () => [process.pid],
  });
  assert.equal(결과, '격리');
  assert.equal(준비.신호종료중, true);
  준비.놓기();
  assert.equal(임대.임대행읽기(db).length, 1, '자식 종료 미확인인데 임대를 반납했다');
  assert.ok(임대.활성격리열쇠들(db).has(임대.계정열쇠(A)));
  // 끄기가 참을 돌려도 활성자식들에 등록된 재인증 자식이 살아 있으면 확인된 종료가 아니다.
  const 준비2 = 워커모듈.로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비2.끝());
  assert.equal(준비2.빌리기(B), true);
  const 재인증 = 워커모듈.자식등록(spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }));
  t.after(() => { try { 재인증.kill('SIGKILL'); } catch { /* 이미 끝남 */ } });
  assert.ok(워커모듈.활성자식들.has(재인증));
  assert.equal(await 준비2.종료정리({ 끄기: async () => true }), '격리');
  assert.equal(임대.임대행읽기(db).filter(r => r.account_key === 임대.계정열쇠(B)).length, 1, '재인증 자식이 살아 있는데 임대를 반납했다');
  재인증.kill('SIGKILL');
  await new Promise(r => (재인증.exitCode != null || 재인증.signalCode != null ? r() : 재인증.once('exit', r)));
  assert.equal(워커모듈.활성자식들.has(재인증), false);
  // 소스: 신호 수신 즉시 플래그를 세우고, 메인 루프 finally의 놓기는 신호 중이면 아무것도 하지 않는다.
  const 소스 = fs.readFileSync(워커, 'utf8');
  assert.match(소스, /신호종료중 = true; \/\/ 즉시/);
  assert.match(소스, /const 놓기 = \(\) => \{ if \(신호종료중\) return; 반납\(\); \};/);
});

/* ── Wave 2 r4 최종 무결성 마감 ─────────────────────────────── */

test('[r4 병합 P1-4] 그룹 슬롯을 얻은 뒤 계정 여유는 슬롯 대기 전 캐시가 아니라 새로 읽은 자원 장부로 판정한다', async t => {
  const f = 예약판(t);
  f.writeSkill('origin-build');
  // 장부를 부를 때마다 차례로 다른 값을 낸다: 사전 점검(슬롯 전)은 여유 3개, 슬롯을 얻은 뒤는 여유 2개.
  const 차례파일 = path.join(f.dir, 'ledger-seq.txt');
  fs.writeFileSync(path.join(f.codeRoot, 'tools', '자원장부.js'), `const fs = require('fs'); const n = fs.existsSync(process.env.FAKE_SEQ) ? Number(fs.readFileSync(process.env.FAKE_SEQ, 'utf8')) : 0;
fs.writeFileSync(process.env.FAKE_SEQ, String(n + 1)); const outs = JSON.parse(process.env.FAKE_LEDGER_SEQ_OUTS); process.stdout.write(outs[Math.min(n, outs.length - 1)]);`);
  const 장부글 = n => JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: n }, backpressure: { build_pause: false, verified: { build_pause: true } } });
  const 짝잠금 = OS잠금(path.join(f.stateDir, 'locks', 'group-origin-build-slot-0.lock.sqlite'));
  try {
    const r = await f.run('origin-build-enter', { FAKE_SEQ: 차례파일, FAKE_LEDGER_SEQ_OUTS: JSON.stringify([장부글(3), 장부글(2)]) });
    assert.equal(Number(fs.readFileSync(차례파일, 'utf8')), 2, '슬롯을 얻은 뒤 장부를 다시 읽지 않았다');
    assert.equal(r.status, 'skipped_backpressure', `캐시한 여유 3개로 판정했다: ${JSON.stringify(r)}`);
    assert.equal(r.reason, 'origin_build_account_headroom');
    assert.equal(fs.existsSync(f.args), false);
  } finally { 짝잠금.풀기(); }
  // 반대로 슬롯 대기 사이 여유가 늘었으면 그 새 값으로 돈다.
  fs.rmSync(차례파일, { force: true });
  const 짝잠금2 = OS잠금(path.join(f.stateDir, 'locks', 'group-origin-build-slot-0.lock.sqlite'));
  try {
    const r2 = await f.run('origin-build-enter', { FAKE_SEQ: 차례파일, FAKE_LEDGER_SEQ_OUTS: JSON.stringify([장부글(2), 장부글(3)]) });
    assert.equal(r2.status, 'ok', JSON.stringify(r2));
    assert.equal(f.읽기().remoteEnabled, '1');
  } finally { 짝잠금2.풀기(); }
});

test('[r4 P1-11] 재로그인 판정은 board.json 파일 mtime이 아니라 그 줄의 관측 시각(live.readAt → checkedAt)으로 본다', t => {
  const 뿌리 = 임시(t, 'rowobs');
  const 폴더 = path.join(뿌리, 'claude-aaa');
  fs.mkdirSync(폴더, { recursive: true });
  const 신원 = { email: 'aaa@example.com', orgId: null };
  const 줄 = (live) => ({ email: 'aaa@example.com', live });
  const 지금 = Date.now();
  // 로그인 파일이 이 줄의 관측보다 새롭다 — 다른 계정이 board.json을 덮어써 파일 mtime이 더 새로워도 재로그인 전 관측이다.
  const 로그인ms = 지금 - 60_000;
  const 보드파일ms = 지금; // 다른 계정 갱신으로 최신
  assert.equal(장부.줄로그인일치(줄({ readAt: new Date(지금 - 10 * 60_000).toISOString() }), 신원, { 보드파일ms, 로그인파일ms: 로그인ms }), false, 'readAt보다 새 로그인인데 일치로 봤다');
  assert.equal(장부.줄로그인일치(줄({ checkedAt: new Date(지금 - 10 * 60_000).toISOString() }), 신원, { 보드파일ms, 로그인파일ms: 로그인ms }), false, 'checkedAt보다 새 로그인인데 일치로 봤다');
  // readAt이 checkedAt보다 앞선다.
  assert.equal(장부.줄로그인일치(줄({ readAt: new Date(지금 - 10_000).toISOString(), checkedAt: new Date(지금 - 10 * 60_000).toISOString() }), 신원, { 보드파일ms, 로그인파일ms: 로그인ms }), true);
  // 줄에 관측 시각이 없을 때만 board.json mtime으로 본다.
  assert.equal(장부.줄로그인일치(줄({}), 신원, { 보드파일ms, 로그인파일ms: 로그인ms }), true);
  assert.equal(장부.줄로그인일치(줄({}), 신원, { 보드파일ms: 지금 - 10 * 60_000, 로그인파일ms: 로그인ms }), false);
});

test('[r4 P1-5] 일반 종료에서도 남은 재인증 · 보조 자식이 있으면 곧바로 반납하지 않고, 끝난 것을 확인해야 반납하며 못 하면 child_pid를 담아 격리한다 · error 이벤트에도 산 PID는 남긴다', async t => {
  const 뿌리 = 임시(t, 'normalexit');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com'), C2 = 계정(뿌리, 'claude-ccc', 'ccc@example.com');
  const 워커모듈 = require(워커);
  const 준비 = 워커모듈.로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  // 1) 남은 자식이 없으면 그대로 반납한다.
  assert.equal(준비.빌리기(A), true);
  assert.equal(await 준비.놓기확인({ 남은: () => [] }), '반납');
  assert.deepEqual(임대.임대행읽기(db), []);
  // 2) 남은 자식을 끄고 끝난 것을 확인했으면 반납한다.
  assert.equal(준비.빌리기(B), true);
  let 남음 = [{}];
  assert.equal(await 준비.놓기확인({ 남은: () => 남음, 끄기: async () => { 남음 = []; return true; } }), '반납');
  assert.deepEqual(임대.임대행읽기(db), []);
  // 3) 확인하지 못하면 반납하지 않고 UNCONFIRMED_CHILD_EXIT 격리(child_pid 포함)를 남긴다. 다음 계정 임대의 반납은 그대로 된다.
  assert.equal(준비.빌리기(C2), true);
  assert.equal(await 준비.놓기확인({ 남은: () => [{}], 끄기: async () => false, 남은PID: () => [process.pid] }), '격리');
  assert.equal(임대.임대행읽기(db).length, 1, '자식 종료 미확인인데 임대를 반납했다');
  const 격리행 = (() => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(db); try { return d.prepare('SELECT * FROM account_quarantine').all(); } finally { d.close(); } })();
  assert.deepEqual(격리행.map(r => [r.reason, r.child_pid]), [['UNCONFIRMED_CHILD_EXIT', process.pid]]);
  assert.ok(임대.활성격리열쇠들(db).has(임대.계정열쇠(C2)));
  assert.equal(준비.빌리기(A), true);
  assert.equal(await 준비.놓기확인({ 남은: () => [] }), '반납');
  assert.deepEqual(임대.임대행읽기(db).map(r => r.account_key), [임대.계정열쇠(C2)]);
  // 4) 실제 남은 재인증 자식(활성자식들)으로도 같다: 살아 있는 자식을 끄고 확인한 뒤 반납한다.
  assert.equal(준비.빌리기(B), true);
  const 재인증 = 워커모듈.자식등록(spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }));
  t.after(() => { try { 재인증.kill('SIGKILL'); } catch { /* 이미 끝남 */ } });
  assert.ok(워커모듈.남은자식들().includes(재인증));
  assert.equal(await 준비.놓기확인(), '반납');
  assert.equal(재인증.exitCode != null || 재인증.signalCode != null, true, '남은 재인증 자식을 끄지 않고 반납했다');
  assert.deepEqual(임대.임대행읽기(db).filter(r => r.account_key === 임대.계정열쇠(B)), []);
  // 5) error 이벤트: 띄우기 실패(PID 없음)는 빼고, 아직 살아 있는 PID는 남겨 격리의 child_pid가 빠지지 않게 한다.
  const { EventEmitter } = require('node:events');
  const 실패 = Object.assign(new EventEmitter(), { pid: undefined, exitCode: null, signalCode: null });
  워커모듈.자식등록(실패);
  실패.emit('error', new Error('spawn ENOENT'));
  assert.equal(워커모듈.활성자식들.has(실패), false);
  const 산것 = Object.assign(new EventEmitter(), { pid: process.pid, exitCode: null, signalCode: null });
  워커모듈.자식등록(산것);
  산것.emit('error', new Error('kill EPERM'));
  try {
    assert.equal(워커모듈.활성자식들.has(산것), true, 'error 이벤트로 산 자식을 뺐다');
    assert.ok(워커모듈.남은자식PID().includes(process.pid));
  } finally { 워커모듈.활성자식들.delete(산것); }
  // 메인 루프 finally는 일반 종료에서 놓기확인을 기다린다.
  assert.match(fs.readFileSync(워커, 'utf8'), /\} finally \{ await 임대\.놓기확인\(\); \}/);
});

test('[r4 병합 P1-1] 원격 임대 DB 자리는 로컬 임대DB경로결정(env)과 같다 — 구독 폴더 없는 NO_ROTATE에서도 같은 공용 DB, NO_LEASE · 시험 격리만 예외', t => {
  const 뿌리 = 임시(t, 'leasepath');
  const 오푸스모듈 = require(워커);
  const 바탕 = { HOME: 뿌리, USERPROFILE: 뿌리, CLAUDE_CONFIG_DIR: path.join(뿌리, 'claude-x'), SYNK_CLAUDE_NO_ROTATE: '1' };
  const 로컬 = 오푸스모듈.임대DB경로결정(바탕);
  assert.ok(로컬, '로컬은 공용 자리를 정한다');
  assert.equal(원격.임대DB자리(오푸스모듈, 바탕), 로컬, '원격이 NO_ROTATE에서 로컬과 다른 임대 DB(또는 null)를 봤다');
  const 상태 = { ...바탕, SYNK_OPUS_WORKER_STATE: path.join(뿌리, 'pin.sqlite') };
  assert.equal(원격.임대DB자리(오푸스모듈, 상태), 오푸스모듈.임대DB경로결정(상태));
  assert.equal(원격.임대DB자리(오푸스모듈, { ...상태, SYNK_OPUS_NO_LEASE: '1' }), null);
  // 원격 실행이 쓰는 꼴(기본 오푸스를 펼친 도구)도 같다.
  assert.equal(원격.임대DB자리({ ...오푸스모듈 }, 바탕), 로컬);
  // 명시 시험 격리: 주입한 고정파일경로가 그 자리를 정한다.
  assert.equal(원격.임대DB자리({ ...오푸스모듈, 고정파일경로: () => null }, 상태), null);
});

// ───────────────────────── Wave 2 r5 ─────────────────────────

test('[r5 P1-5] .claude.json 없이 .credentials.json만 있어 신원을 못 읽어도, 그 mtime이 줄의 live.readAt보다 새로우면 재로그인 미갱신 줄이라 build_pause를 확정하지 않는다', t => {
  const 앞 = Date.now() - 60 * 60 * 1000;
  const 줄 = (folder) => { const r = 클로드줄(folder, { 주간: 100 }); r.live.readAt = new Date(앞).toISOString(); return r; };
  const 판 = 장부판(t, { rows: [줄('claude-aaa'), 줄('claude-bbb')] });
  const 때맞춤 = (f, ms) => fs.utimesSync(f, new Date(ms), new Date(ms));
  const 열쇠 = (폴더) => path.join(판.subs, 'accounts', 폴더, '.credentials.json');
  for (const n of ['claude-aaa', 'claude-bbb']) { fs.writeFileSync(열쇠(n), '{}'); 때맞춤(열쇠(n), 앞 - 5000); }
  // 대조: 로그인 파일이 두 줄의 관측보다 오래면 소진이 확인된다.
  assert.equal(판.모으기().backpressure.verified.build_pause, true);
  // bbb만 줄 관측 뒤에 다시 로그인했다(.credentials.json만 갱신, .claude.json 없음 → 신원 null).
  때맞춤(열쇠('claude-bbb'), 앞 + 5000);
  const 보드파일ms = fs.statSync(path.join(판.subs, 'board.json')).mtimeMs;
  assert.equal(장부.줄로그인일치(줄('claude-bbb'), null, { 보드파일ms, 로그인파일ms: 앞 + 5000 }), false, '신원이 없다고 로그인 최신성 검사를 건너뛰었다');
  assert.equal(장부.줄로그인일치(줄('claude-bbb'), null, { 보드파일ms, 로그인파일ms: 앞 - 5000 }), true);
  const r = 판.모으기();
  assert.equal(r.backpressure.build_pause, false);
  assert.equal(r.backpressure.verified.build_pause, false, '재로그인 뒤 미갱신 줄의 100%를 소진 근거로 썼다');
});

test('[r5 P1-7] 슬롯을 얻은 뒤 새로 읽은 장부가 확인된 build_pause면 곧바로 skipped_backpressure로 끝내고 워커를 띄우지 않는다', async t => {
  const f = 예약판(t);
  f.writeSkill('origin-build');
  const 차례파일 = path.join(f.dir, 'ledger-seq.txt');
  fs.writeFileSync(path.join(f.codeRoot, 'tools', '자원장부.js'), `const fs = require('fs'); const n = fs.existsSync(process.env.FAKE_SEQ) ? Number(fs.readFileSync(process.env.FAKE_SEQ, 'utf8')) : 0;
fs.writeFileSync(process.env.FAKE_SEQ, String(n + 1)); const outs = JSON.parse(process.env.FAKE_LEDGER_SEQ_OUTS); process.stdout.write(outs[Math.min(n, outs.length - 1)]);`);
  const 사전 = JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: 3 }, backpressure: { build_pause: false, verified: { build_pause: true } } });
  const 슬롯뒤 = JSON.stringify({ claude: { 확인됨: true, 빌릴수있는계정수: 0 }, backpressure: { build_pause: true, verified: { build_pause: true }, 까닭: { build_pause: '전 계정 100% 소진' } } });
  const r = await f.run('origin-build-shift', { FAKE_SEQ: 차례파일, FAKE_LEDGER_SEQ_OUTS: JSON.stringify([사전, 슬롯뒤]) });
  assert.equal(Number(fs.readFileSync(차례파일, 'utf8')), 2, '슬롯을 얻은 뒤 장부를 다시 읽지 않았다');
  assert.equal(r.status, 'skipped_backpressure', JSON.stringify(r));
  assert.equal(r.exitCode, 0);
  assert.equal(r.backpressure, '전 계정 100% 소진');
  assert.equal(fs.existsSync(f.args), false, '확인된 build_pause인데 워커를 띄웠다');
});

test('[r5 P1-3] 자식은 임대별로 추적한다: 앞 계정(A)이 남은 자식으로 격리돼도 그 자식이 다음 계정(B)의 놓기확인을 막거나 B를 격리하지 않는다', async t => {
  const 뿌리 = 임시(t, 'perlease');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com');
  const 워커모듈 = require(워커);
  const 준비 = 워커모듈.로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  const 끝남 = c => new Promise(r => (c.exitCode != null || c.signalCode != null ? r() : c.once('exit', r)));
  // A: 살아 있는 자식A를 끄지 못해 A가 그 PID와 함께 격리된다.
  assert.equal(준비.빌리기(A), true);
  const 자식A = 워커모듈.자식등록(spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }));
  t.after(async () => { try { 자식A.kill('SIGKILL'); } catch { /* 이미 끝남 */ } await 끝남(자식A); });
  assert.equal(await 준비.놓기확인({ 끄기: async () => false }), '격리');
  assert.equal(워커모듈.활성자식들.has(자식A), true, '자식A는 여전히 프로세스 전체 정리 대상이다');
  const 격리행 = () => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(db); try { return d.prepare('SELECT * FROM account_quarantine').all(); } finally { d.close(); } };
  assert.deepEqual(격리행().map(r => [r.account_key, r.reason, r.child_pid]), [[임대.계정열쇠(A), 'UNCONFIRMED_CHILD_EXIT', 자식A.pid]]);
  // B: 자식B가 정상 종료한 뒤 기본 놓기확인은 B의 자식만 보고 반납한다(남은 자식A 때문에 B를 격리하지 않는다).
  assert.equal(준비.빌리기(B), true);
  const 자식B = 워커모듈.자식등록(spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' }));
  await 끝남(자식B);
  await new Promise(r => setImmediate(r));
  assert.equal(워커모듈.활성자식들.has(자식B), false);
  assert.ok(워커모듈.남은자식들().includes(자식A));
  assert.equal(await 준비.놓기확인(), '반납');
  assert.equal(자식A.exitCode == null && 자식A.signalCode == null, true, 'B의 놓기확인이 A의 자식을 껐다');
  assert.deepEqual(임대.임대행읽기(db).filter(r => r.account_key === 임대.계정열쇠(B)), [], 'B 임대를 반납하지 않았다');
  assert.deepEqual(격리행().map(r => r.account_key), [임대.계정열쇠(A)], 'B까지 격리했다');
});

// ───────────────────────── Wave 2 배포 전 재검수(Astra · Fable) 회귀 ─────────────────────────

test('[W2 Astra P1 · r5 P1-3] 종료정리 기본 경로: 앞 계정(A)의 남은 자식 때문에 자식모두끄기가 false여도 자식 없는 지금 임대(B)는 반납하고 격리는 A만 남는다', async t => {
  const 뿌리 = 임시(t, 'sigperlease');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com');
  const 워커모듈 = require(워커);
  const 준비 = 워커모듈.로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  const 끝남 = c => new Promise(r => (c.exitCode != null || c.signalCode != null ? r() : c.once('exit', r)));
  assert.equal(준비.빌리기(A), true);
  const 자식A = 워커모듈.자식등록(spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }));
  t.after(async () => { try { 자식A.kill('SIGKILL'); } catch { /* 이미 끝남 */ } await 끝남(자식A); });
  assert.equal(await 준비.놓기확인({ 끄기: async () => false }), '격리');
  // B: 정상 종료한 자식만 있다.
  assert.equal(준비.빌리기(B), true);
  const 자식B = 워커모듈.자식등록(spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' }));
  await 끝남(자식B);
  await new Promise(r => setImmediate(r));
  // 실제 신호 경로와 같이 남은PID 없이 부른다 — 전역 끄기는 A의 자식 때문에 false.
  assert.equal(await 준비.종료정리({ 끄기: async () => false }), '반납');
  assert.equal(자식A.exitCode == null && 자식A.signalCode == null, true);
  assert.deepEqual(임대.임대행읽기(db).filter(r => r.account_key === 임대.계정열쇠(B)), [], 'B 임대를 반납하지 않았다');
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(db);
  try { assert.deepEqual(d.prepare('SELECT account_key FROM account_quarantine').all().map(r => r.account_key), [임대.계정열쇠(A)], 'B까지 격리했다'); } finally { d.close(); }
});

test('[W2 Astra P1] 부모가 SIGKILL로 죽은 로컬 임대 행에 살아 있는 자식 PID(child_pids)가 남았으면 다음 계정임대잡기는 그 계정을 재임대하지 않고 UNCONFIRMED_CHILD_EXIT로 격리한다', async t => {
  const 뿌리 = 임시(t, 'childpids');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com'), B = 계정(뿌리, 'claude-bbb', 'bbb@example.com');
  임대.임대표초기화(db);
  // 죽은 부모 PID로 A를 빌린 로컬 임대 + 그 자식(여기서는 살아 있는 이 시험 프로세스)을 child_pids에 기록한다.
  const 부모 = 죽은PID();
  const 앞 = 임대.계정임대잡기(db, { 후보목록: [A], 작업ID: 임대.로컬작업ID(), 슬롯: null, pid: 부모 });
  assert.equal(앞.계정, A);
  assert.equal(임대.임대자식기록(db, 앞.열쇠, 앞.leaseId, [process.pid, -1, 'x']), true);
  assert.equal(임대.임대행읽기(db)[0].child_pids, JSON.stringify([process.pid]));
  // 회수 전: 읽기 전용 조회도 A를 빈 계정으로 보지 않는다.
  assert.equal(임대.남은사용가능계정있나(db, [A]), false, '부모가 죽었어도 자식이 살아 있는 계정을 빈 것으로 봤다');
  assert.ok(임대.후보점유조회(db, [A])[0], '후보점유조회가 A를 비었다고 봤다');
  assert.equal(임대.임대목록(db)[0].살아있음, true);
  // 다음 작업: A는 격리 · 건너뛰고 B를 잡는다.
  const 다음 = 임대.계정임대잡기(db, { 후보목록: [A, B], 작업ID: 임대.로컬작업ID(), 슬롯: null });
  assert.equal(다음.계정, B, 'A를 재임대했다');
  assert.deepEqual(다음.건너뛴점유.map(x => [x.이름, x.격리, x.자식PID]), [['claude-aaa', 'UNCONFIRMED_CHILD_EXIT', process.pid]]);
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(db);
  try {
    assert.deepEqual(d.prepare('SELECT account_key, reason, child_pid FROM account_quarantine').all().map(r => [r.account_key, r.reason, r.child_pid]), [[앞.열쇠, 'UNCONFIRMED_CHILD_EXIT', process.pid]]);
    assert.equal(d.prepare('SELECT COUNT(*) AS n FROM account_leases WHERE account_key = ?').get(앞.열쇠).n, 0, '낡은 A 임대 행은 회수됐다');
  } finally { d.close(); }
  // 또 빌려도 A는 격리 중이다.
  assert.equal(임대.계정임대잡기(db, { 후보목록: [A], 작업ID: 임대.로컬작업ID(), 슬롯: null }).계정, null);
  // 자식 PID가 기록되지 않은(또는 이미 죽은) 낡은 임대는 예전처럼 곧바로 회수해 빌린다.
  임대.계정임대풀기(db, 다음.열쇠, 다음.leaseId);
  const 또 = 임대.계정임대잡기(db, { 후보목록: [B], 작업ID: 임대.로컬작업ID(), 슬롯: null, pid: 죽은PID() });
  임대.임대자식기록(db, 또.열쇠, 또.leaseId, [죽은PID()]);
  assert.equal(임대.계정임대잡기(db, { 후보목록: [B], 작업ID: 임대.로컬작업ID(), 슬롯: null }).계정, B);
});

test('[W2 Astra P1] 오푸스워커 자식등록은 지금 임대 행의 child_pids에 산 자식 PID를 적고, 자식이 끝나면 지운다(best-effort)', async t => {
  const 뿌리 = 임시(t, 'childsync');
  const db = path.join(뿌리, 'opus-worker-active.sqlite');
  const A = 계정(뿌리, 'claude-aaa', 'aaa@example.com');
  const 워커모듈 = require(워커);
  const 준비 = 워커모듈.로컬임대준비(db, { NODE_TEST_CONTEXT: '1' });
  t.after(() => 준비.끝());
  assert.equal(준비.빌리기(A), true);
  const 자식 = 워커모듈.자식등록(spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }));
  t.after(() => { try { 자식.kill('SIGKILL'); } catch { /* 이미 끝남 */ } });
  assert.equal(임대.임대행읽기(db)[0].child_pids, JSON.stringify([자식.pid]));
  자식.kill('SIGKILL');
  await new Promise(r => (자식.exitCode != null || 자식.signalCode != null ? r() : 자식.once('exit', r)));
  await new Promise(r => setImmediate(r));
  assert.equal(임대.임대행읽기(db)[0].child_pids, null);
  assert.equal(await 준비.놓기확인(), '반납');
});

test('[W2 Astra P1] 7시간 된 낡은 board.json(전 계정 100% · 가용 0)은 claude.확인됨 false · build_pause 미확인이고, 짝 줄기가 슬롯 0을 쥐어도 후발 origin-build-enter(슬롯 1)는 양보로 멈추지 않는다', async t => {
  const 판 = 장부판(t, { rows: [클로드줄('claude-aaa', { 주간: 100 }), 클로드줄('claude-bbb', { 주간: 100 })] });
  const 보드 = path.join(판.subs, 'board.json');
  const 일곱시간전 = new Date(Date.now() - 7 * 3600 * 1000);
  fs.utimesSync(보드, 일곱시간전, 일곱시간전);
  const r = 판.모으기();
  assert.equal(r.claude.확인됨, false, '낡은 보드를 확인된 값으로 썼다');
  assert.match(r.claude.까닭, /^board\.json이 \d+분 전에 갱신돼 낡았다\(6시간 넘음 · 미확인\)$/);
  assert.equal(r.claude.빌릴수있는계정수, 0, '시험 전제: 낡은 숫자로는 가용 0개');
  assert.equal(r.backpressure.verified.build_pause, false);
  assert.equal(r.backpressure.build_pause, false);
  assert.equal(장부.클로드쉼판정(r.claude).까닭, r.claude.까닭);
  const { decideAccountHeadroom } = require('../tools/클로드예약/실행.js');
  const h = decideAccountHeadroom({ ledger: r, activeSiblings: 1, mySlot: 1 });
  assert.deepEqual([h.skip, h.freeCount], [false, null]);
  assert.equal(decideAccountHeadroom({ ledger: { claude: { 확인됨: true, 빌릴수있는계정수: 0, 보드: { 신선: false } } }, activeSiblings: 1, mySlot: 1 }).skip, false, '보드가 낡았다고 적혀 있으면 확정값으로 쓰지 않는다');
  // 예약 실행: 짝 줄기가 그룹 슬롯 0을 쥔 상태에서 낡은 장부로 후발 회차를 돌린다.
  const f = 예약판(t);
  f.writeSkill('origin-build');
  const 짝잠금 = OS잠금(path.join(f.stateDir, 'locks', 'group-origin-build-slot-0.lock.sqlite'));
  try {
    const 결과 = await f.run('origin-build-enter', { FAKE_LEDGER_OUT: JSON.stringify(r) });
    assert.notEqual(결과.status, 'skipped_backpressure', JSON.stringify(결과));
    assert.equal(결과.status, 'ok', JSON.stringify(결과));
  } finally { 짝잠금.풀기(); }
});
