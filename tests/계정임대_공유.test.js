'use strict';
// 구독 계정 같이 쓰기(2026-12-09) — 로컬 회차 2~3개가 한도 넉넉한 계정 하나를 함께 빌리는 규칙과 장부 잠김 재시도.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
const 임대 = require('../tools/lib/계정임대.cjs');

function 판만들기() {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-share-'));
  const 계정 = (이름, 사용률) => {
    const dir = path.join(뿌리, 이름);
    fs.mkdirSync(dir, { recursive: true });
    return { 이름, configDir: dir, folder: 이름, 사용률 };
  };
  return { 뿌리, db: path.join(뿌리, 'opus-worker-active.sqlite'), 계정 };
}
// PowerShell을 띄우지 않게 시작 시각 조회를 비우고, 내 시작 시각은 고정 글로 준다.
const 공통 = { 시작시각조회: () => new Map(), 내시작: 'T0', env: {} };
const 잡기 = (db, 후보, 작업ID, 덧 = {}) => 임대.계정임대잡기(db, { 후보목록: Array.isArray(후보) ? 후보 : [후보], 작업ID, ...공통, ...덧 });
const 행수 = (db, 열쇠) => { const x = new DatabaseSync(db); try { return x.prepare('SELECT COUNT(*) AS n FROM account_leases WHERE account_key = ?').get(열쇠).n; } finally { x.close(); } };
/**
 * fn을 돌리며 장부에 보낸 문장을 모아, 잠금을 기다리는 BEGIN과 COMMIT마다 바로 앞에서 잡은 busy_timeout이 그때 남은 예산 안인지 본다. 걸린 ms를 돌려준다.
 * 위쪽 한도는 걸린 시간으로 재지 않는다. 기계가 멈춘 시간까지 잠금을 기다린 시간으로 센다(2026-12-24 GitHub: 4.2초 멈춰 예산 2,000ms가 6,197ms로 나왔다).
 * 예산은 보류 격리 폴더에 쓸 수 있는지 본 바로 뒤에 시작하므로, 그 확인을 빌려 시작 시각을 잡는다. 50ms는 셈하고 적는 사이의 틈이다.
 */
function 예산안대기(총ms, fn) {
  const 원래 = DatabaseSync.prototype.exec;
  const 문장들 = [];
  let 예산시작 = null;
  DatabaseSync.prototype.exec = function (글) { 문장들.push({ 글, 때: Date.now() }); return 원래.call(this, 글); };
  const 시작 = Date.now();
  try { fn(() => { 예산시작 = Date.now(); return true; }); } finally { DatabaseSync.prototype.exec = 원래; }
  const 걸림 = Date.now() - 시작;
  assert.ok(예산시작 && 문장들.some(x => /^BEGIN/.test(x.글)), '예산을 열고 쓰기 묶음까지 가야 한다');
  문장들.forEach(({ 글 }, i) => {
    if (!/^(BEGIN|COMMIT)/.test(글)) return;
    const 앞 = 문장들[i - 1];
    const 잡은 = /^PRAGMA busy_timeout = (\d+);$/.exec(앞.글);
    assert.ok(잡은, `${글} 바로 앞에서 기다릴 시간을 남은 예산으로 다시 깎지 않았다`);
    const 남은 = Math.max(0, 예산시작 + 총ms - 앞.때);
    assert.ok(Number(잡은[1]) <= 남은 + 50, `남은 예산(${남은}ms)보다 오래(${잡은[1]}ms) 기다리게 잡았다: ${글}`);
  });
  const 늦은 = 문장들.filter(x => /^BEGIN/.test(x.글) && x.때 > 예산시작 + 총ms).length;
  assert.ok(늦은 <= 1, `예산이 끝난 뒤에 ${늦은}번 시도했다(이미 시작한 한 번까지만 된다)`);
  return 걸림;
}

test('(a) 로컬 둘이 보드 10% 계정 하나를 같이 빌린다 · 공유를 청하지 않으면 끼어들지 않는다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 하나 = 잡기(판.db, A, 'local-1-a', { 공유: true });
  assert.equal(하나.계정.이름, 'aaa');
  assert.equal(하나.공유, undefined, '빈 계정은 공유가 아니라 그냥 빌린다');
  assert.equal(잡기(판.db, A, 'local-2-b').계정, null, '공유를 청하지 않으면 지금처럼 단독');
  const 둘 = 잡기(판.db, A, 'local-2-b', { 공유: true });
  assert.equal(둘.계정.이름, 'aaa');
  assert.deepEqual(둘.공유, { 수: 2, 최대: 3, 사용률: 10 });
  assert.notEqual(둘.leaseId, 하나.leaseId);
  assert.equal(행수(판.db, 하나.열쇠), 2);
});

test('(a2) 빈 계정이 있으면 공유보다 빈 계정을 먼저 빌리고, 공유는 사용률 낮은 계정에 끼어든다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 40), B = 판.계정('bbb', 60), C = 판.계정('ccc', 20);
  잡기(판.db, A, 'local-1-a');
  const 빈것 = 잡기(판.db, [A, B], 'local-2-b', { 공유: true });
  assert.equal(빈것.계정.이름, 'bbb');
  assert.equal(빈것.공유, undefined);
  잡기(판.db, C, 'local-3-c');
  // A(40%) · B(60%) · C(20%) 모두 쥐었다 → 사용률 가장 낮은 C에 끼어든다.
  const 같이 = 잡기(판.db, [A, B, C], 'local-4-d', { 공유: true });
  assert.equal(같이.계정.이름, 'ccc');
  assert.equal(같이.공유.사용률, 20);
});

test('(b) 한 계정의 동시 임대가 상한(기본 3)에 닿으면 거절하고, SYNK_OPUS_SHARE_MAX=1이면 단독이다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  잡기(판.db, A, 'local-1');
  assert.equal(잡기(판.db, A, 'local-2', { 공유: true }).공유.수, 2);
  assert.equal(잡기(판.db, A, 'local-3', { 공유: true }).공유.수, 3);
  const 넷 = 잡기(판.db, A, 'local-4', { 공유: true });
  assert.equal(넷.계정, null);
  assert.equal(넷.건너뛴점유[0].이름, 'aaa');

  const 판2 = 판만들기();
  const B = 판2.계정('bbb', 10);
  잡기(판2.db, B, 'local-1');
  assert.equal(잡기(판2.db, B, 'local-2', { 공유: true, env: { SYNK_OPUS_SHARE_MAX: '1' } }).계정, null);
  assert.equal(잡기(판2.db, B, 'local-2', { 공유: true, env: { SYNK_OPUS_SHARE_MAX: '2' } }).공유.최대, 2);
  assert.equal(잡기(판2.db, B, 'local-3', { 공유: true, env: { SYNK_OPUS_SHARE_MAX: '2' } }).계정, null);
  assert.deepEqual(임대.공유설정({}), { 최대: 3, 상한: 70 });
  assert.deepEqual(임대.공유설정({ SYNK_OPUS_SHARE_MAX: 'x', SYNK_OPUS_SHARE_UNDER: '-1' }), { 최대: 3, 상한: 70 });
});

test('(c) 보드 80%이거나 사용률을 모르면 같이 쓰지 않는다 · SYNK_OPUS_SHARE_UNDER로 상한을 바꾼다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 80), U = 판.계정('uuu', null);
  잡기(판.db, A, 'local-1');
  잡기(판.db, U, 'local-1');
  assert.equal(잡기(판.db, A, 'local-2', { 공유: true }).계정, null);
  assert.equal(잡기(판.db, U, 'local-2', { 공유: true }).계정, null);
  const 경계 = 판.계정('edge', 70);
  잡기(판.db, 경계, 'local-1');
  assert.equal(잡기(판.db, 경계, 'local-2', { 공유: true }).공유.사용률, 70, '70%는 이하라 같이 쓴다');
  assert.equal(잡기(판.db, A, 'local-2', { 공유: true, env: { SYNK_OPUS_SHARE_UNDER: '85' } }).공유.사용률, 80);
});

test('(d) 원격이 쥔 계정에는 로컬이 못 끼어들고, 로컬이 쥔 계정은 원격이 못 빌린다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10), B = 판.계정('bbb', 10);
  assert.equal(잡기(판.db, A, 'c-1-remote', { 슬롯: 2 }).계정.이름, 'aaa');
  const 로컬 = 잡기(판.db, A, 'local-1', { 공유: true });
  assert.equal(로컬.계정, null);
  assert.equal(로컬.건너뛴점유[0].작업, 'c-1-remote');
  // 원격이 슬롯을 잡기 전(slot NULL)이어도 job_id가 c-이면 원격이다.
  assert.equal(잡기(판.db, B, 'c-2-remote').계정.이름, 'bbb');
  assert.equal(잡기(판.db, B, 'local-1', { 공유: true }).계정, null);

  const 판2 = 판만들기();
  const C = 판2.계정('ccc', 10);
  잡기(판2.db, C, 'local-1');
  assert.equal(잡기(판2.db, C, 'c-3-remote', { 슬롯: 1, 공유: true }).계정, null, '원격 호출은 공유를 청해도 단독');
  assert.equal(잡기(판2.db, C, 'c-3-remote', { 공유: true }).계정, null);
  // 다른 PC의 로컬 행에는 끼어들지 않는다.
  const 판3 = 판만들기();
  const D = 판3.계정('ddd', 10);
  잡기(판3.db, D, 'local-other', { host: 'other-pc', pid: 1234 });
  assert.equal(잡기(판3.db, D, 'local-1', { 공유: true }).계정, null);
});

test('(e) 한 임대를 풀어도 다른 공유 행은 남고, 낡은 공유 행 회수도 자기 행만 지운다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 하나 = 잡기(판.db, A, 'local-1');
  const 둘 = 잡기(판.db, A, 'local-2', { 공유: true });
  assert.equal(임대.계정임대풀기(판.db, 하나.열쇠, 하나.leaseId), true);
  assert.equal(임대.임대유효확인(판.db, 둘.열쇠, 둘.leaseId), true);
  assert.equal(임대.임대유효확인(판.db, 하나.열쇠, 하나.leaseId), false);
  assert.equal(행수(판.db, 둘.열쇠), 1);
  assert.equal(임대.임대심장(판.db, 둘.열쇠, 둘.leaseId), true);

  // 죽은 PID가 쥔 공유 행만 회수된다.
  const 죽은 = 4194301;
  const 살아있나 = pid => pid !== 죽은 && 임대.프로세스살아있나(pid);
  const 셋 = 잡기(판.db, A, 'local-3', { 공유: true, pid: 죽은 });
  assert.equal(셋.공유.수, 2);
  const 넷 = 잡기(판.db, A, 'local-4', { 공유: true, 살아있나 });
  assert.equal(넷.공유.수, 2, '죽은 행을 회수한 뒤 둘(local-2)과 같이 쓴다');
  assert.equal(임대.임대유효확인(판.db, 셋.열쇠, 셋.leaseId), false);
  assert.equal(임대.임대유효확인(판.db, 둘.열쇠, 둘.leaseId), true);
  // 격리 표시는 lease_id 단위이고, 격리된 계정에는 끼어들지 않는다.
  임대.임대격리표시(판.db, 둘.열쇠, { leaseId: 둘.leaseId, childPid: null, 시작시각조회: () => new Map() });
  assert.equal(잡기(판.db, A, 'local-5', { 공유: true, 살아있나 }).계정, null);
  assert.equal(임대.임대유효확인(판.db, 넷.열쇠, 넷.leaseId), true);
});

test('(f) 예전 단일 키 표(account_key PRIMARY KEY)는 행을 잃지 않고 (account_key, lease_id) 표로 옮긴다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 열쇠 = 임대.계정열쇠(A);
  const x = new DatabaseSync(판.db);
  x.exec('CREATE TABLE account_leases (account_key TEXT PRIMARY KEY, alias TEXT NOT NULL, job_id TEXT NOT NULL, lease_id TEXT NOT NULL, pid INTEGER NOT NULL, host TEXT NOT NULL, slot INTEGER, acquired_at TEXT NOT NULL, heartbeat_at TEXT NOT NULL)');
  x.exec('CREATE TABLE account_dirty (account_key TEXT PRIMARY KEY, last_job_id TEXT NOT NULL, last_slot INTEGER, marked_at TEXT NOT NULL)');
  const 때 = new Date().toISOString();
  x.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(열쇠, 'aaa', 'local-old', 'lease-old', process.pid, os.hostname(), null, 때, 때);
  x.prepare('INSERT INTO account_dirty VALUES (?, ?, ?, ?)').run('/x/other', 'c-old', 3, 때);
  x.close();

  assert.equal(임대.임대표초기화(판.db), true);
  const y = new DatabaseSync(판.db);
  try {
    const pk = y.prepare('PRAGMA table_info(account_leases)').all().filter(c => Number(c.pk) > 0).sort((p, q) => p.pk - q.pk).map(c => c.name);
    assert.deepEqual(pk, ['account_key', 'lease_id']);
    const 행 = y.prepare('SELECT account_key, job_id, lease_id, pid, proc_start, child_pids FROM account_leases').all().map(r => ({ ...r }));
    assert.deepEqual(행, [{ account_key: 열쇠, job_id: 'local-old', lease_id: 'lease-old', pid: process.pid, proc_start: null, child_pids: null }]);
    assert.equal(y.prepare('SELECT COUNT(*) AS n FROM account_dirty').get().n, 1);
    assert.ok(!y.prepare("SELECT 1 FROM sqlite_master WHERE name = 'account_leases_old'").get());
  } finally { y.close(); }
  // 옮긴 표에서 예전 행(내 PID · proc_start 없음 · 산 것)과 같이 쓴다.
  const 둘 = 잡기(판.db, A, 'local-new', { 공유: true, 내시작: null });
  assert.equal(둘.공유.수, 2);
  assert.equal(임대.임대유효확인(판.db, 열쇠, 'lease-old'), true);
});

test('(g) 장부가 잠겨 있으면 곧바로 멈추지 않고 다시 시도해 잠금이 풀린 뒤 빌린다', async () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  임대.임대표초기화(판.db);
  const 앞 = 임대.잠김설정바꾸기({ busyMs: 50, 총ms: 15000 });
  try {
    const 쥔이 = new Worker(`
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData.db);
      db.exec('BEGIN IMMEDIATE');
      parentPort.postMessage('locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.ms);
      db.exec('COMMIT');
      db.close();
      parentPort.postMessage('released');
    `, { eval: true, workerData: { db: 판.db, ms: 1200 } });
    const 끝남 = new Promise((res, rej) => { 쥔이.on('message', m => { if (m === 'released') res(); }); 쥔이.on('error', rej); });
    await new Promise(res => 쥔이.on('message', m => { if (m === 'locked') res(); }));
    const 시작 = Date.now();
    const r = 잡기(판.db, A, 'local-1');
    const 걸림 = Date.now() - 시작;
    assert.equal(r.계정.이름, 'aaa');
    assert.ok(걸림 >= 800, `잠금이 풀릴 때까지 기다렸어야 한다(${걸림}ms)`);
    await 끝남;
    await 쥔이.terminate();

    // 시간 안에 풀리지 않으면 잠김 오류를 그대로 던진다.
    임대.잠김설정바꾸기({ busyMs: 20, 총ms: 300 });
    const 쥔이2 = new Worker(`
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData.db);
      db.exec('BEGIN IMMEDIATE');
      parentPort.postMessage('locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.ms);
      db.exec('ROLLBACK');
      db.close();
    `, { eval: true, workerData: { db: 판.db, ms: 1500 } });
    await new Promise(res => 쥔이2.on('message', m => { if (m === 'locked') res(); }));
    assert.throws(() => 잡기(판.db, 판.계정('bbb', 10), 'local-2'), e => 임대.잠김오류인가(e));
    await 쥔이2.terminate();
  } finally { 임대.잠김설정바꾸기(앞); }
});

test('잠김재시도는 잠김 오류만 다시 돌리고 다른 오류는 곧바로 던진다', () => {
  const 앞 = 임대.잠김설정바꾸기({ 총ms: 5000, 쉼ms: [5] });
  try {
    let n = 0;
    assert.equal(임대.잠김재시도(() => { n++; if (n < 3) { const e = new Error('database is locked'); e.errcode = 5; throw e; } return 'ok'; }), 'ok');
    assert.equal(n, 3);
    let m = 0;
    assert.throws(() => 임대.잠김재시도(() => { m++; throw new Error('no such table'); }), /no such table/);
    assert.equal(m, 1);
  } finally { 임대.잠김설정바꾸기(앞); }
});

test('로컬 워커: 같이쓸차례는 로컬만 쥔 상한 이하 계정을 사용률 순으로 내고, 공유로 빌리면 「같이 씀」 한 줄을 남긴다', () => {
  const 판 = 판만들기();
  const { 로컬임대준비 } = require('../tools/오푸스워커.js');
  const A = 판.계정('aaa', 50), B = 판.계정('bbb', 10), C = 판.계정('ccc', 90), R = 판.계정('rrr', 5), N = 판.계정('nnn', null);
  // 워커는 내 진짜 시작 시각으로 행을 견주므로 같은 값으로 넣는다.
  const 진짜 = { 내시작: 임대.내프로세스시작시각() };
  for (const a of [A, B, C, N]) 잡기(판.db, a, 'local-other', 진짜);
  잡기(판.db, R, 'c-remote', { 슬롯: 1, ...진짜 });
  const 워커 = 로컬임대준비(판.db, {});
  const 글 = [];
  const 원래 = process.stderr.write;
  process.stderr.write = (s, ...rest) => { 글.push(String(s)); return true; };
  try {
    assert.deepEqual(워커.같이쓸차례([A, B, C, R, N]).map(a => a.이름), ['bbb', 'aaa']);
    assert.equal(워커.빌리기(B, { 공유: true }), true);
  } finally { process.stderr.write = 원래; 워커.끝(); }
  assert.ok(글.some(s => s.includes('[오푸스워커] 계정 bbb 같이 씀(2/최대 3 · 보드 10%)')), 글.join(''));
  assert.deepEqual(로컬임대준비(판.db, { SYNK_OPUS_SHARE_MAX: '1' }).같이쓸차례([A, B]), []);
});

test('GA2 · 앞 회차가 적은 같이 쓰기 상한을 뒤 회차가 넘지 않는다(단독 1은 기본 3이 끼어들지 못한다)', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 단독 = 잡기(판.db, A, 'local-1', { 공유: true, env: { SYNK_OPUS_SHARE_MAX: '1' } });
  assert.equal(단독.계정.이름, 'aaa');
  const x = new DatabaseSync(판.db);
  try { assert.equal(x.prepare('SELECT share_max FROM account_leases WHERE lease_id = ?').get(단독.leaseId).share_max, 1); } finally { x.close(); }
  const 끼기 = 잡기(판.db, A, 'local-2', { 공유: true });
  assert.equal(끼기.계정, null, '단독(1)으로 빌린 계정에 기본(3) 회차가 끼어들었다');
  assert.equal(행수(판.db, 단독.열쇠), 1);

  // 첫 회차가 2로 빌리면 기본(3) 회차는 둘째까지만 같이 쓴다.
  const 판2 = 판만들기();
  const B = 판2.계정('bbb', 10);
  잡기(판2.db, B, 'local-1', { env: { SYNK_OPUS_SHARE_MAX: '2' } });
  const 둘 = 잡기(판2.db, B, 'local-2', { 공유: true });
  assert.deepEqual(둘.공유, { 수: 2, 최대: 2, 사용률: 10 });
  assert.equal(잡기(판2.db, B, 'local-3', { 공유: true }).계정, null, '첫 회차의 상한 2를 넘어 셋째가 끼어들었다');
  assert.equal(행수(판2.db, 둘.열쇠), 2);

  // 로컬 워커의 같이쓸차례도 쥔 회차의 상한을 본다.
  const { 로컬임대준비 } = require('../tools/오푸스워커.js');
  const 판3 = 판만들기();
  const C = 판3.계정('ccc', 10);
  잡기(판3.db, C, 'local-other', { env: { SYNK_OPUS_SHARE_MAX: '1' }, 내시작: 임대.내프로세스시작시각() });
  const 워커 = 로컬임대준비(판3.db, {});
  try { assert.deepEqual(워커.같이쓸차례([C]), []); } finally { 워커.끝(); }
});

test('GA3 · 부모와 다른 로컬 회차가 유일한 후보를 같이 쓰면 원격 자식(단독)은 교착이고, 로컬 자식은 기다린다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 부모 = 잡기(판.db, A, 'local-parent');
  잡기(판.db, A, 'local-other-1', { 공유: true });
  잡기(판.db, A, 'local-other-2', { 공유: true });
  assert.equal(행수(판.db, 부모.열쇠), 3);
  const 점유 = 임대.후보점유조회(판.db, [A], 공통);
  const env = { SYNK_OPUS_PARENT_LEASE_KEY: 부모.열쇠, SYNK_OPUS_PARENT_LEASE_ID: 부모.leaseId };
  assert.equal(임대.자기부모교착(점유, env, { 단독: true }), true, '원격 자식은 부모 임대가 남은 계정을 끝내 빌리지 못한다');
  assert.equal(임대.자기부모교착(점유, env), false, '로컬 자식은 다른 회차가 끝나면 같이 쓰기로 들어갈 수 있다');
  // 부모 임대가 없는 계정(다른 회차만 쥠)은 원격 자식에게도 교착이 아니다.
  const 남 = { SYNK_OPUS_PARENT_LEASE_KEY: 부모.열쇠, SYNK_OPUS_PARENT_LEASE_ID: 'not-parent' };
  assert.equal(임대.자기부모교착(점유, 남, { 단독: true }), false);
});

test('GA4 · 둘 다 쥔 채 건너뛴 뒤 B가 풀리면 공유 차례는 A에 끼어들지 않고 빈 B를 단독으로 빌린다', () => {
  const 판 = 판만들기();
  const { 로컬임대준비 } = require('../tools/오푸스워커.js');
  const A = 판.계정('aaa', 10), B = 판.계정('bbb', 20);
  const 진짜 = { 내시작: 임대.내프로세스시작시각() };
  const a쥔 = 잡기(판.db, A, 'local-other-a', 진짜);
  const b쥔 = 잡기(판.db, B, 'local-other-b', 진짜);
  const 워커 = 로컬임대준비(판.db, {});
  const 글 = [];
  const 원래 = process.stderr.write;
  process.stderr.write = (s, ..._rest) => { 글.push(String(s)); return true; };
  try {
    // 첫 차례(공유 아님): 둘 다 쥐어 건너뛴다.
    assert.equal(워커.빌리기(A), false);
    assert.equal(워커.빌리기(B), false);
    // 그 직후 B가 반납된다.
    assert.equal(임대.계정임대풀기(판.db, b쥔.열쇠, b쥔.leaseId), true);
    // 공유 차례: 빈 B가 맨 앞이다.
    const 차례 = 워커.같이쓸차례([A, B]);
    assert.deepEqual(차례.map(a => a.이름), ['bbb', 'aaa']);
    assert.equal(워커.빌리기(차례[0], { 공유: true }), true);
  } finally { process.stderr.write = 원래; 워커.끝(); }
  assert.ok(!글.some(s => s.includes('같이 씀')), `빈 B를 두고 같이 썼다: ${글.join('')}`);
  assert.equal(행수(판.db, a쥔.열쇠), 1, 'A에 끼어들었다');
});

test('GA5 · 잠김 재시도는 busy_timeout을 마감까지 남은 시간으로 깎아 총 대기가 마감을 크게 넘지 않는다', async t => {
  const 판 = 판만들기();
  임대.임대표초기화(판.db);
  const 앞 = 임대.잠김설정바꾸기({ busyMs: 5000, 총ms: 400 });
  try {
    // 잠김재시도가 fn에 넘기는 busy_timeout은 남은 시간 이하다.
    const 받은 = [];
    assert.throws(() => 임대.잠김재시도(busy => { 받은.push(busy); const e = new Error('database is locked'); e.errcode = 5; throw e; }), /locked/);
    assert.ok(받은.length >= 1 && 받은.every(b => b <= 400), `busy_timeout이 마감보다 길다: ${받은}`);

    const 쥔이 = new Worker(`
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData.db);
      db.exec('BEGIN IMMEDIATE');
      parentPort.postMessage('locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.ms);
      db.exec('ROLLBACK');
      db.close();
    `, { eval: true, workerData: { db: 판.db, ms: 60000 } });
    t.after(() => 쥔이.terminate());
    await new Promise(res => 쥔이.on('message', m => { if (m === 'locked') res(); }));
    예산안대기(400, 보류쓰기확인 => assert.throws(() => 잡기(판.db, 판.계정('aaa', 10), 'local-1', { 보류쓰기확인 }), e => 임대.잠김오류인가(e)));
  } finally { 임대.잠김설정바꾸기(앞); }
});

// ── 핵심 검수 지적 수정(2026-12-10) — GA1 · GA2 · GA3 · GA4 · A1(GA5) · GA6 ──

/** 다른 스레드가 장부를 배타 잠금으로 쥔다 — 돌려준 함수를 부르면 놓는다. */
async function 배타잠금(db) {
  const 신호 = new Int32Array(new SharedArrayBuffer(4));
  const w = new Worker(`
    const { workerData, parentPort } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(workerData.db);
    db.exec('BEGIN EXCLUSIVE');
    parentPort.postMessage('locked');
    Atomics.wait(workerData.신호, 0, 0, 20000);
    db.exec('ROLLBACK');
    db.close();
    parentPort.postMessage('released');
  `, { eval: true, workerData: { db, 신호 } });
  const 놓임 = new Promise((res, rej) => { w.on('message', m => { if (m === 'released') res(); }); w.on('error', rej); });
  await new Promise((res, rej) => { w.on('message', m => { if (m === 'locked') res(); }); w.on('error', rej); });
  return async () => { Atomics.store(신호, 0, 1); Atomics.notify(신호, 0); await 놓임; await w.terminate(); };
}
const 보류파일들 = db => { try { return fs.readdirSync(임대.보류격리폴더(db)).filter(f => f.endsWith('.json') && !f.startsWith('.')); } catch { return []; } };
const 격리수 = db => { const x = new DatabaseSync(db); try { return x.prepare('SELECT COUNT(*) AS n FROM account_quarantine').get().n; } finally { x.close(); } };

test('GA1 · 같이쓸차례를 본 직후 B가 풀리면 공유빌리기는 남은 후보 전체를 한 트랜잭션에 넘겨 A에 끼어들지 않고 빈 B를 단독으로 빌린다', () => {
  const 판 = 판만들기();
  const { 로컬임대준비 } = require('../tools/오푸스워커.js');
  const A = 판.계정('aaa', 10), B = 판.계정('bbb', 20);
  const 진짜 = { 내시작: 임대.내프로세스시작시각() };
  const a쥔 = 잡기(판.db, A, 'local-other-a', 진짜);
  const b쥔 = 잡기(판.db, B, 'local-other-b', 진짜);
  const 워커 = 로컬임대준비(판.db, {});
  const 글 = [];
  const 원래 = process.stderr.write;
  process.stderr.write = (s, ..._rest) => { 글.push(String(s)); return true; };
  let 빌린;
  try {
    assert.equal(워커.빌리기(A), false);
    assert.equal(워커.빌리기(B), false);
    // 조회 시점에는 둘 다 쥐어 A(10%)가 맨 앞이다 — 예전 흐름은 이 목록의 [A]만 트랜잭션에 넘겨 A에 공유 임대를 찍었다.
    assert.deepEqual(워커.같이쓸차례([A, B]).map(a => a.이름), ['aaa', 'bbb']);
    // 조회 직후 · 트랜잭션 직전에 B가 반납된다.
    assert.equal(임대.계정임대풀기(판.db, b쥔.열쇠, b쥔.leaseId), true);
    빌린 = 워커.공유빌리기([A, B]);
  } finally { process.stderr.write = 원래; 워커.끝(); }
  assert.equal(빌린, B, '빈 B를 두고 다른 계정을 빌렸다');
  assert.ok(!글.some(s => s.includes('같이 씀')), `빈 B를 단독으로 잡았는데 같이 씀을 남겼다: ${글.join('')}`);
  assert.equal(행수(판.db, a쥔.열쇠), 1, 'A에 공유 임대를 찍었다');

  // 빈 계정이 하나도 없을 때만 같이 쓴다 — 그때는 「같이 씀」을 남긴다.
  잡기(판.db, B, 'local-other-b2', 진짜);
  const 워커2 = 로컬임대준비(판.db, {});
  const 글2 = [];
  process.stderr.write = (s, ..._rest) => { 글2.push(String(s)); return true; };
  try { assert.equal(워커2.공유빌리기([A, B]), A); } finally { process.stderr.write = 원래; 워커2.끝(); }
  assert.ok(글2.some(s => s.includes('[오푸스워커] 계정 aaa 같이 씀(2/최대 3 · 보드 10%)')), 글2.join(''));
});

test('GA2 · 예전 단일 키 표에 제약을 어기는 행(account_key NULL)이 있으면 옮기지 않고 실패해 예전 표와 행을 그대로 둔다', () => {
  const 판 = 판만들기();
  const x = new DatabaseSync(판.db);
  x.exec('CREATE TABLE account_leases (account_key TEXT PRIMARY KEY, alias TEXT NOT NULL, job_id TEXT NOT NULL, lease_id TEXT NOT NULL, pid INTEGER NOT NULL, host TEXT NOT NULL, slot INTEGER, acquired_at TEXT NOT NULL, heartbeat_at TEXT NOT NULL)');
  const 때 = new Date().toISOString();
  x.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('/x/aaa', 'aaa', 'local-old', 'lease-1', process.pid, os.hostname(), null, 때, 때);
  x.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(null, 'nul', 'local-null', 'lease-2', process.pid, os.hostname(), null, 때, 때);
  x.close();
  assert.throws(() => 임대.임대표초기화(판.db), /NOT NULL/i);
  const y = new DatabaseSync(판.db);
  try {
    const 열 = y.prepare('PRAGMA table_info(account_leases)').all();
    assert.equal(열.filter(c => Number(c.pk) > 0).length, 1, '예전 표가 남아 있지 않다');
    assert.ok(!열.some(c => c.name === 'proc_start'), '되돌려지지 않은 열 추가가 남았다');
    assert.deepEqual(y.prepare('SELECT account_key, lease_id FROM account_leases ORDER BY lease_id').all().map(r => ({ ...r })),
      [{ account_key: '/x/aaa', lease_id: 'lease-1' }, { account_key: null, lease_id: 'lease-2' }]);
    assert.ok(!y.prepare("SELECT 1 FROM sqlite_master WHERE name = 'account_leases_old'").get());
  } finally { y.close(); }

  // account_dirty도 같다.
  const 판2 = 판만들기();
  const z = new DatabaseSync(판2.db);
  z.exec('CREATE TABLE account_dirty (account_key TEXT PRIMARY KEY, last_job_id TEXT NOT NULL, last_slot INTEGER, marked_at TEXT NOT NULL)');
  z.prepare('INSERT INTO account_dirty VALUES (?, ?, ?, ?)').run('/x/aaa', 'c-1', 2, 때);
  z.prepare('INSERT INTO account_dirty VALUES (?, ?, ?, ?)').run(null, 'c-2', 3, 때);
  z.close();
  assert.throws(() => 임대.임대표초기화(판2.db), /NOT NULL/i);
  const w = new DatabaseSync(판2.db);
  try {
    assert.equal(w.prepare('PRAGMA table_info(account_dirty)').all().filter(c => Number(c.pk) > 0).length, 1);
    assert.equal(w.prepare('SELECT COUNT(*) AS n FROM account_dirty').get().n, 2);
    assert.ok(!w.prepare("SELECT 1 FROM sqlite_master WHERE name = 'account_dirty_old'").get());
  } finally { w.close(); }
});

test('GA3 · 잠김재시도는 이미 지난 마감이면 busy 0으로 한 번만 시도하고 다시 돌리지 않는다', () => {
  const 앞 = 임대.잠김설정바꾸기({ 총ms: 5000, busyMs: 1000, 쉼ms: [5] });
  try {
    const 받은 = [];
    assert.throws(() => 임대.잠김재시도(busy => { 받은.push(busy); const e = new Error('database is locked'); e.errcode = 5; throw e; }, { 마감: Date.now() - 10 }), /locked/);
    assert.deepEqual(받은, [0]);
    assert.equal(임대.잠김재시도(busy => busy, { 마감: Date.now() - 10 }), 0);
  } finally { 임대.잠김설정바꾸기(앞); }
});

// 12-25 아침 한 시간 반에 검수 일꾼 26개가 이 까닭으로 아무 일도 못 하고 끝났다. 실제 한도를 30분의 1로 줄여 그대로 겪게 한다.
test('프로세스 시작 시각을 묻는 데 30초가 넘게 걸려도, 잠깐 잠긴 장부는 기다렸다가 빌린다', async t => {
  const 판 = 판만들기();
  assert.ok(잡기(판.db, 판.계정('aaa', 90), 'local-1-other', { pid: process.ppid }).계정, '남이 쥔 자리가 있어야 시작 시각을 묻는다');
  const 기본 = 임대.잠김설정바꾸기();
  임대.잠김설정바꾸기({ 총ms: 기본.총ms / 30, 잡기ms: 기본.잡기ms / 30, busyMs: 80, 쉼ms: [30] });
  try {
    const 쥔이 = new Worker(`
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData);
      db.exec('BEGIN IMMEDIATE');
      parentPort.postMessage('locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
      db.exec('ROLLBACK');
      db.close();
    `, { eval: true, workerData: 판.db });
    t.after(() => 쥔이.terminate());
    await new Promise((res, rej) => { 쥔이.on('message', res); 쥔이.on('error', rej); });
    const 시작시각조회 = () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200); return new Map(); };
    assert.equal(잡기(판.db, 판.계정('bbb', 10), 'local-2-b', { 시작시각조회 }).계정?.이름, 'bbb');
  } finally { 임대.잠김설정바꾸기(기본); }
});

test('GA3 · 계정임대잡기의 사전 조회와 쓰기 트랜잭션은 잠김 대기 예산 하나(총ms)를 함께 써 두 배로 기다리지 않는다', async t => {
  const 판 = 판만들기();
  임대.임대표초기화(판.db);
  const 앞 = 임대.잠김설정바꾸기({ 총ms: 1000, busyMs: 80, 쉼ms: [30] });
  try {
    // 읽기까지 막는 배타 잠금 700ms → 곧바로 쓰기 잠금(RESERVED)을 끝까지 쥔다.
    const 쥔이 = new Worker(`
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData.db);
      db.exec('BEGIN EXCLUSIVE');
      parentPort.postMessage('locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.읽기ms);
      db.exec('COMMIT');
      db.exec('BEGIN IMMEDIATE');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.쓰기ms);
      db.exec('ROLLBACK');
      db.close();
    `, { eval: true, workerData: { db: 판.db, 읽기ms: 700, 쓰기ms: 60000 } });
    t.after(() => 쥔이.terminate());
    await new Promise((res, rej) => { 쥔이.on('message', m => { if (m === 'locked') res(); }); 쥔이.on('error', rej); });
    // 따로 총ms를 쓰면 예산 1000ms가 끝난 뒤의 시도도 80ms씩 기다린다.
    const 걸림 = 예산안대기(1000, 보류쓰기확인 => assert.throws(() => 잡기(판.db, 판.계정('aaa', 10), 'local-1', { 보류쓰기확인 }), e => 임대.잠김오류인가(e)));
    assert.ok(걸림 >= 600, `사전 조회가 배타 잠금을 기다리지 않았다(${걸림}ms)`);
  } finally { 임대.잠김설정바꾸기(앞); }
});

test('GA4 · 격리 표시를 장부에 못 쓰면 보류 격리로 남겨, 잠금이 풀린 뒤 남은 임대 행에 공유 · 단독 임대를 내주지 않고 만료 뒤 깨끗이 지운다', async () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10), B = 판.계정('bbb', 10), C = 판.계정('ccc', 10);
  const 쥔 = 잡기(판.db, A, 'local-1');
  const 자식 = 4194301;
  const 살아있나 = pid => pid !== 자식 && 임대.프로세스살아있나(pid);
  const 열쇠B = 임대.계정열쇠(B), 열쇠C = 임대.계정열쇠(C);
  const 앞 = 임대.잠김설정바꾸기({ 총ms: 200, busyMs: 50, 쉼ms: [20] });
  let 놓기 = await 배타잠금(판.db);
  try {
    assert.throws(() => 임대.임대격리표시(판.db, 쥔.열쇠, { leaseId: 쥔.leaseId, childPid: 자식, 시작시각조회: () => new Map() }), e => 임대.잠김오류인가(e),
      '장부 오류를 삼켰다(호출자의 오류 로그가 사라진다)');
    assert.throws(() => 임대.임대격리표시(판.db, 열쇠B, { leaseId: 'lease-b', childPid: 자식, 시작시각조회: () => new Map() }), e => 임대.잠김오류인가(e));
  } finally { await 놓기(); 임대.잠김설정바꾸기(앞); }
  assert.equal(보류파일들(판.db).length, 2);
  assert.equal(격리수(판.db), 0, '장부에는 아직 격리가 없다');
  // 읽기만 하는 판정도 보류 격리를 본다.
  const 활성 = 임대.활성격리열쇠들(판.db, { 살아있나, 시작시각조회: () => new Map() });
  assert.ok(활성.has(쥔.열쇠) && 활성.has(열쇠B), [...활성].join(','));
  assert.equal(임대.남은사용가능계정있나(판.db, [B], { ...공통, 살아있나 }), false, '보류 격리된 빈 계정을 빌릴 수 있다고 봤다');
  assert.equal(임대.후보점유조회(판.db, [A], { ...공통, 살아있나 })[0].격리, true);

  // 다음 워커: 사용률 10% · 임대 1건인 A에 같이 쓰기를 청해도 격리로 건너뛴다.
  const 다음 = 잡기(판.db, A, 'local-2', { 공유: true, 살아있나 });
  assert.equal(다음.계정, null, '격리가 필요했던 계정에 공유 임대를 내줬다');
  assert.equal(다음.건너뛴점유[0].격리, 임대.자식미확인사유);
  assert.equal(행수(판.db, 쥔.열쇠), 1);
  assert.equal(보류파일들(판.db).length, 0, '장부에 흡수한 보류 격리 파일이 남았다');
  assert.equal(격리수(판.db), 2);
  // 단독 임대도 막는다.
  const 단독 = 잡기(판.db, B, 'local-3', { 살아있나 });
  assert.equal(단독.계정, null);
  assert.equal(단독.건너뛴점유[0].격리, 임대.자식미확인사유);

  // 만료되고 자식도 죽은 보류 격리는 흡수하지 않고 파일만 지운다.
  const 앞2 = 임대.잠김설정바꾸기({ 총ms: 200, busyMs: 50, 쉼ms: [20] });
  놓기 = await 배타잠금(판.db);
  try {
    assert.throws(() => 임대.임대격리표시(판.db, 열쇠C, { leaseId: 'lease-c', childPid: 자식, 시작시각조회: () => new Map() }), e => 임대.잠김오류인가(e));
  } finally { await 놓기(); 임대.잠김설정바꾸기(앞2); }
  assert.equal(보류파일들(판.db).length, 1);
  const 뒤 = new Date(Date.now() + 임대.자식미확인격리ms + 60000);
  assert.ok(!임대.활성격리열쇠들(판.db, { 지금: 뒤, 살아있나, 시작시각조회: () => new Map() }).has(열쇠C));
  const 만료뒤 = 잡기(판.db, C, 'local-4', { 지금: 뒤, 살아있나 });
  assert.equal(만료뒤.계정?.이름, 'ccc');
  assert.equal(보류파일들(판.db).length, 0, '만료된 보류 격리 파일이 남았다');
});

test('A1 · GA5 · 공유로 끼어들 수 없는 로컬 자식은 부모가 다른 회차와 같이 쓰는 유일 계정에서 곧바로 교착이고, 끼어들 수 있으면 기다린다', () => {
  const 판 = 판만들기();
  const { 로컬임대준비 } = require('../tools/오푸스워커.js');
  const 진짜 = { 내시작: 임대.내프로세스시작시각() };
  const 부모 = 잡기(판.db, 판.계정('aaa', 10), 'local-parent', 진짜);
  잡기(판.db, 판.계정('aaa', 10), 'local-other-1', { 공유: true, ...진짜 });
  const 부모env = { SYNK_OPUS_PARENT_LEASE_KEY: 부모.열쇠, SYNK_OPUS_PARENT_LEASE_ID: 부모.leaseId };
  const 본다 = (env, 사용률) => { const w = 로컬임대준비(판.db, { ...부모env, ...env }); try { return w.부모교착([판.계정('aaa', 사용률)]); } finally { w.끝(); } };
  assert.equal(본다({ SYNK_OPUS_SHARE_MAX: '1' }, 10), true, '① 단독 설정');
  assert.equal(본다({}, 80), true, '② 사용률 80% > 상한 70%');
  assert.equal(본다({}, null), true, '③ 사용률 모름');
  assert.equal(본다({ SYNK_OPUS_SHARE_UNDER: '85' }, 80), false, '상한을 올리면 같이 쓸 수 있다');
  // 3/3 가득 찼어도 같이 쓸 수 있는 자식은 다른 회차가 끝나면 끼어들 수 있으니 기다린다.
  잡기(판.db, 판.계정('aaa', 10), 'local-other-2', { 공유: true, ...진짜 });
  assert.equal(행수(판.db, 부모.열쇠), 3);
  assert.equal(본다({ SYNK_OPUS_SHARE_MAX: '3' }, 10), false);
  // 부모 행 자신이 단독(share_max 1)이면 같이 쓸 수 있는 자식에게도 교착이다.
  const x = new DatabaseSync(판.db);
  try { x.prepare('UPDATE account_leases SET share_max = 1 WHERE lease_id = ?').run(부모.leaseId); } finally { x.close(); }
  assert.equal(임대.자기부모교착(임대.후보점유조회(판.db, [판.계정('aaa', 10)], { ...공통, ...진짜 }), 부모env), true);
  assert.equal(본다({}, 10), true);
  // 공유가능 배열은 후보마다 본다.
  const 점유 = [{ 열쇠: 부모.열쇠, 임대들: [{ leaseId: 부모.leaseId, 최대: 3 }, { leaseId: 'other', 최대: 3 }] }];
  assert.equal(임대.자기부모교착(점유, 부모env, { 공유가능: [true] }), false);
  assert.equal(임대.자기부모교착(점유, 부모env, { 공유가능: [false] }), true);
});

test('GA6 · 같이쓸차례는 장부를 읽지 못하면 빈 목록으로 삼키지 않고 던진다', () => {
  const 판 = 판만들기();
  const { 로컬임대준비 } = require('../tools/오푸스워커.js');
  const A = 판.계정('aaa', 10);
  잡기(판.db, A, 'local-other', { 내시작: 임대.내프로세스시작시각() });
  const 워커 = 로컬임대준비(판.db, {});
  try {
    fs.writeFileSync(판.db, 'not a database '.repeat(512));
    assert.throws(() => 워커.같이쓸차례([A]), /not a database|malformed/i);
  } finally { 워커.끝(); }
});

// ── 아스트라 재검수 지적 수정(2026-12-10 · r2) — GA1 ~ GA6 ──

test('r2 GA4 · 예전 단일 키 표를 옮겨도 share_max(단독 1)를 지켜 기본 상한 3 회차가 끼어들지 못한다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 열쇠 = 임대.계정열쇠(A);
  const x = new DatabaseSync(판.db);
  x.exec('CREATE TABLE account_leases (account_key TEXT PRIMARY KEY, alias TEXT NOT NULL, job_id TEXT NOT NULL, lease_id TEXT NOT NULL, pid INTEGER NOT NULL, host TEXT NOT NULL, slot INTEGER, acquired_at TEXT NOT NULL, heartbeat_at TEXT NOT NULL, proc_start TEXT, child_pids TEXT, share_max INTEGER)');
  const 때 = new Date().toISOString();
  x.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(열쇠, 'aaa', 'local-old', 'lease-old', process.pid, os.hostname(), null, 때, 때, null, null, 1);
  x.close();
  assert.equal(임대.임대표초기화(판.db), true);
  const y = new DatabaseSync(판.db);
  try {
    assert.equal(y.prepare('PRAGMA table_info(account_leases)').all().filter(c => Number(c.pk) > 0).length, 2);
    assert.equal(y.prepare('SELECT share_max FROM account_leases WHERE lease_id = ?').get('lease-old').share_max, 1, '이관하며 share_max가 사라졌다');
  } finally { y.close(); }
  const 둘 = 잡기(판.db, A, 'local-new', { 공유: true, 내시작: null });
  assert.equal(둘.계정, null, '단독(1) 행에 기본 상한 3 회차가 끼어들었다');
  assert.equal(행수(판.db, 열쇠), 1);
});

test('r2 GA5 · 사전 조회가 예산 일부를 쓴 뒤 BEGIN과 COMMIT이 각각 잠겨도 COMMIT은 남은 예산만 기다린다', async t => {
  const 판 = 판만들기();
  임대.임대표초기화(판.db);
  const 앞 = 임대.잠김설정바꾸기({ 총ms: 2000, busyMs: 1500, 쉼ms: [30] });
  try {
    // ① 배타 잠금 1000ms(사전 조회가 기다린다) → ② 쓰기 잠금(RESERVED) 700ms(BEGIN IMMEDIATE가 기다린다)
    // → ③ 다른 연결의 읽기 잠금(SHARED)을 끝까지 쥔다(COMMIT이 기다린다). 읽기 잠금은 ②와 함께 잡아 차례가 엇갈리지 않게 한다.
    const 쥔이 = new Worker(`
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const 쉼 = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      const a = new DatabaseSync(workerData.db), b = new DatabaseSync(workerData.db);
      a.exec('BEGIN EXCLUSIVE');
      parentPort.postMessage('locked');
      쉼(1000);
      a.exec('COMMIT');
      a.exec('BEGIN IMMEDIATE');
      b.exec('BEGIN');
      b.prepare('SELECT COUNT(*) AS n FROM account_leases').get();
      쉼(700);
      a.exec('ROLLBACK');
      쉼(60000);
      b.exec('ROLLBACK');
      a.close(); b.close();
    `, { eval: true, workerData: { db: 판.db } });
    t.after(() => 쥔이.terminate());
    await new Promise((res, rej) => { 쥔이.on('message', m => { if (m === 'locked') res(); }); 쥔이.on('error', rej); });
    // 고치기 전: 사전 조회 1000 + BEGIN 700 + COMMIT(열 때 깎은 1000) = 약 2700ms. 고친 뒤: COMMIT은 남은 약 300ms만 기다려 약 2000ms.
    const 걸림 = 예산안대기(2000, 보류쓰기확인 => assert.throws(() => 잡기(판.db, 판.계정('aaa', 10), 'local-1', { 보류쓰기확인 }), e => 임대.잠김오류인가(e)));
    assert.ok(걸림 >= 1600, `BEGIN · COMMIT이 잠금을 기다리지 않았다(${걸림}ms)`);
    assert.equal(행수(판.db, 임대.계정열쇠(판.계정('aaa', 10))), 0, '실패한 COMMIT의 임대가 남았다');
  } finally { 임대.잠김설정바꾸기(앞); }
});

test('r2 GA6 · 임대격리표시는 장부를 기다리는 동안에도 보류 격리 파일을 먼저 게시해 다른 워커가 곧바로 그 계정을 막는다', async () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 쥔 = 잡기(판.db, A, 'local-1');
  const 자식 = 4194301;
  const 살아있나 = pid => pid !== 자식 && 임대.프로세스살아있나(pid);
  // 다른 스레드가 쓰기 잠금(RESERVED)을 쥔다 — 읽기는 되고 BEGIN IMMEDIATE만 기다린다.
  const 신호 = new Int32Array(new SharedArrayBuffer(4));
  const 쥔이 = new Worker(`
    const { workerData, parentPort } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(workerData.db);
    db.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('locked');
    Atomics.wait(workerData.신호, 0, 0, 20000);
    db.exec('ROLLBACK');
    db.close();
  `, { eval: true, workerData: { db: 판.db, 신호 } });
  await new Promise((res, rej) => { 쥔이.on('message', m => { if (m === 'locked') res(); }); 쥔이.on('error', rej); });
  const 표시이 = new Worker(`
    const { workerData, parentPort } = require('node:worker_threads');
    const 임대 = require(workerData.모듈);
    임대.잠김설정바꾸기({ 총ms: 15000, busyMs: 200, 쉼ms: [20] });
    try { parentPort.postMessage({ 됨: 임대.임대격리표시(workerData.db, workerData.열쇠, { leaseId: workerData.leaseId, childPid: workerData.자식, 시작시각조회: () => new Map() }) }); }
    catch (e) { parentPort.postMessage({ 오류: String(e?.message || e) }); }
  `, { eval: true, workerData: { db: 판.db, 모듈: path.resolve(__dirname, '../tools/lib/계정임대.cjs'), 열쇠: 쥔.열쇠, leaseId: 쥔.leaseId, 자식 } });
  const 끝 = new Promise((res, rej) => { 표시이.on('message', res); 표시이.on('error', rej); });
  try {
    const 마감 = Date.now() + 5000;
    while (!보류파일들(판.db).length && Date.now() < 마감) await new Promise(r => setTimeout(r, 10));
    assert.equal(보류파일들(판.db).length, 1, '장부에 쓰기 전에 보류 격리 파일을 게시하지 않았다');
    assert.equal(격리수(판.db), 0, '아직 장부에는 격리가 없어야 한다(커밋 전)');
    assert.ok(임대.격리열쇠읽기(판.db, { 살아있나, 시작시각조회: () => new Map() }).has(쥔.열쇠), '커밋 전 다른 워커가 격리를 보지 못했다');
    assert.equal(임대.후보점유조회(판.db, [A], { ...공통, 살아있나 })[0].격리, true);
  } finally { Atomics.store(신호, 0, 1); Atomics.notify(신호, 0); }
  assert.deepEqual(await 끝, { 됨: true });
  await 쥔이.terminate(); await 표시이.terminate();
  assert.equal(격리수(판.db), 1);
  assert.equal(보류파일들(판.db).length, 0, '커밋한 뒤 내가 쓴 보류 격리 파일을 지우지 않았다');
});

test('r2 GA6 · 보류 격리 파일도 못 쓰고 장부도 실패하면 보류실패를 붙여 던지고, 장부가 되면 그대로 참이다', () => {
  const 판 = 판만들기();
  임대.임대표초기화(판.db);
  // 보류 폴더 자리에 일반 파일이 있어 보류 격리 파일을 쓸 수 없다.
  fs.writeFileSync(임대.보류격리폴더(판.db), 'x');
  assert.equal(임대.임대격리표시(판.db, '/x/aaa', { leaseId: 'lease-a', 시작시각조회: () => new Map() }), true, '장부에 썼으면 보류 실패는 결과를 바꾸지 않는다');
  assert.equal(격리수(판.db), 1);
  fs.writeFileSync(판.db, 'not a database '.repeat(512));
  assert.throws(() => 임대.임대격리표시(판.db, '/x/bbb', { leaseId: 'lease-b', 시작시각조회: () => new Map() }),
    e => e.보류실패 === true && /보류 격리 파일 기록도 실패/.test(e.message) && /not a database|malformed/i.test(e.message), '차단 기록이 하나도 없음을 가를 수 없다');
  // 보류 파일을 쓸 수 있으면 장부 실패에도 보류실패가 붙지 않고 파일이 남는다.
  const 판2 = 판만들기();
  fs.writeFileSync(판2.db, 'not a database '.repeat(512));
  assert.throws(() => 임대.임대격리표시(판2.db, '/x/ccc', { leaseId: 'lease-c', 시작시각조회: () => new Map() }), e => !e.보류실패 && /not a database|malformed/i.test(e.message));
  assert.equal(보류파일들(판2.db).length, 1);
});

test('r2 GA3 · 보류 격리 파일은 게시마다 고유 이름이라, 흡수 중 새로 게시된 같은 임대의 파일을 지우지 않는다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10), B = 판.계정('bbb', 10);
  const 열쇠 = 임대.계정열쇠(A);
  const 자식 = 4194301;
  const 항목 = 분 => [{ account_key: 열쇠, lease_id: 'lease-a', child_pid: 자식, child_start: null, host: os.hostname(), reason: 임대.자식미확인사유,
    marked_at: new Date().toISOString(), until_at: new Date(Date.now() + 분 * 60000).toISOString() }];
  const 첫 = 임대.보류격리쓰기(판.db, 열쇠, 'lease-a', 항목(5));
  let 둘째 = null;
  // 흡수가 보류 파일을 읽은 뒤(자식 시작 시각을 읽을 때) 다른 워커가 같은 계정 · 임대로 새로 게시한다.
  const 시작시각조회 = pids => { if (!둘째 && pids.includes(자식)) 둘째 = 임대.보류격리쓰기(판.db, 열쇠, 'lease-a', 항목(10)); return new Map(); };
  const 살아있나 = pid => pid === 자식 || 임대.프로세스살아있나(pid);
  const r = 임대.계정임대잡기(판.db, { 후보목록: [A, B], 작업ID: 'local-1', 내시작: 'T0', env: {}, 시작시각조회, 살아있나 });
  assert.equal(r.계정?.이름, 'bbb', '격리된 A를 빌렸다');
  assert.ok(둘째 && 둘째 !== 첫, '같은 임대의 두 게시가 같은 파일 이름이다');
  assert.ok(!fs.existsSync(첫), '흡수한 첫 파일이 남았다');
  assert.ok(fs.existsSync(둘째), '흡수 뒤 새로 게시된 파일까지 지웠다');
  assert.equal(보류파일들(판.db).length, 1);
});

test('r2 GA2 · 옛 보류 격리 파일을 뒤늦게 흡수해도 장부에서 연장된 until_at을 되돌리지 않는다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10), B = 판.계정('bbb', 10);
  const 열쇠 = 임대.계정열쇠(A);
  const 옛때 = new Date(Date.now() - 60000);
  const 옛 = [{ account_key: 열쇠, lease_id: 'lease-a', child_pid: null, child_start: null, host: os.hostname(), reason: 임대.자식미확인사유,
    marked_at: 옛때.toISOString(), until_at: new Date(옛때.getTime() + 임대.자식미확인격리ms).toISOString() }];
  임대.보류격리쓰기(판.db, 열쇠, 'lease-a', 옛);
  // 장부에는 같은 임대의 격리가 한 시간으로 연장돼 있다(보류 파일이 흡수되기 전에 다른 경로로 커밋).
  const x = new DatabaseSync(판.db);
  try {
    x.exec('CREATE TABLE account_quarantine (account_key TEXT NOT NULL, lease_id TEXT NOT NULL, child_pid INTEGER, child_start TEXT, host TEXT NOT NULL, reason TEXT NOT NULL, marked_at TEXT NOT NULL, until_at TEXT NOT NULL, PRIMARY KEY (account_key, lease_id))');
  } finally { x.close(); }
  const 늦은까지 = new Date(Date.now() + 3600000).toISOString();
  const y = new DatabaseSync(판.db);
  try { y.prepare('INSERT INTO account_quarantine VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(열쇠, 'lease-a', null, null, os.hostname(), 임대.자식미확인사유, new Date().toISOString(), 늦은까지); } finally { y.close(); }
  const r = 잡기(판.db, [A, B], 'local-1');
  assert.equal(r.계정?.이름, 'bbb');
  assert.equal(보류파일들(판.db).length, 0, '흡수한 보류 파일이 남았다');
  const z = new DatabaseSync(판.db);
  try { assert.equal(z.prepare('SELECT until_at FROM account_quarantine WHERE account_key = ? AND lease_id = ?').get(열쇠, 'lease-a').until_at, 늦은까지, '연장된 격리를 옛 값으로 되돌렸다'); } finally { z.close(); }
  // 보류 파일이 더 늦으면 그 값으로 늘린다.
  const 더늦은 = new Date(Date.now() + 7200000).toISOString();
  임대.보류격리쓰기(판.db, 열쇠, 'lease-a', [{ ...옛[0], marked_at: new Date().toISOString(), until_at: 더늦은 }]);
  잡기(판.db, [A], 'local-2');
  const w = new DatabaseSync(판.db);
  try { assert.equal(w.prepare('SELECT until_at FROM account_quarantine WHERE account_key = ? AND lease_id = ?').get(열쇠, 'lease-a').until_at, 더늦은); } finally { w.close(); }
});

test('r2 GA1 · 보류 격리 폴더를 읽지 못하거나 깨진 보류 파일이 있으면 빈 목록으로 넘기지 않고 임대를 멈춘다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  임대.임대표초기화(판.db);
  const 읽기 = () => 임대.격리열쇠읽기(판.db, { 시작시각조회: () => new Map() });
  // 폴더 자리에 일반 파일(ENOTDIR 등).
  fs.writeFileSync(임대.보류격리폴더(판.db), 'x');
  assert.throws(() => 잡기(판.db, A, 'local-1'), e => e?.code && e.code !== 'ENOENT');
  assert.throws(읽기, e => e?.code && e.code !== 'ENOENT');
  assert.throws(() => 임대.남은사용가능계정있나(판.db, [A], 공통));
  assert.equal(행수(판.db, 임대.계정열쇠(A)), 0);
  // 깨진 .json 보류 파일.
  fs.rmSync(임대.보류격리폴더(판.db));
  fs.mkdirSync(임대.보류격리폴더(판.db));
  fs.writeFileSync(path.join(임대.보류격리폴더(판.db), '0123456789abcdef-lease-x-1-aa.json'), '{ 깨짐');
  // 쓰는 중인 임시 파일은 읽지 않는다.
  fs.writeFileSync(path.join(임대.보류격리폴더(판.db), '.0123456789abcdef-lease-y-1-bb.json.1.cc.tmp'), '{ 쓰는 중');
  assert.throws(() => 잡기(판.db, A, 'local-1'), /보류 격리 파일을 풀지 못했다/);
  assert.throws(읽기, /보류 격리 파일을 풀지 못했다/);
  assert.equal(행수(판.db, 임대.계정열쇠(A)), 0);
  // 깨진 파일을 치우면(임시 파일만 남음) 다시 빌린다.
  fs.rmSync(path.join(임대.보류격리폴더(판.db), '0123456789abcdef-lease-x-1-aa.json'));
  assert.equal(잡기(판.db, A, 'local-1').계정?.이름, 'aaa');
});

test('r3 GA1 · GA4 · JSON은 맞지만 항목에 until_at이 빠진 보류 파일이 있으면 걸러 버리지 않고 임대 · 읽기를 멈추며 그 파일을 지우지 않는다', () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  const 열쇠 = 임대.계정열쇠(A);
  임대.임대표초기화(판.db);
  const 온전 = { account_key: 열쇠, lease_id: 'lease-a', child_pid: null, child_start: null, host: os.hostname(), reason: 임대.자식미확인사유,
    marked_at: new Date().toISOString(), until_at: new Date(Date.now() + 600000).toISOString() };
  const { until_at: _u, ...빠진 } = 온전;
  const 파일 = 임대.보류격리쓰기(판.db, 열쇠, 'lease-a', [빠진]);
  const 읽기 = () => 임대.격리열쇠읽기(판.db, { 시작시각조회: () => new Map() });
  assert.throws(() => 잡기(판.db, A, 'local-1'), /필수 필드가 없다/);
  assert.throws(() => 잡기(판.db, A, 'local-1', { 공유: true }), /필수 필드가 없다/);
  assert.throws(읽기, /필수 필드가 없다/);
  assert.ok(fs.existsSync(파일), '필수 필드가 빠진 유일한 보류 기록을 지웠다');
  assert.equal(행수(판.db, 열쇠), 0, '보류 파일을 읽지 못했는데 임대를 내줬다');
  // 온전한 항목과 섞여 있어도 하나라도 빠지면 멈춘다 · 빈 항목 배열 · 날짜가 아닌 until_at · lease_id 없음도 같다.
  fs.rmSync(파일);
  for (const 항목들 of [[온전, 빠진], [], [{ ...온전, until_at: 'nope' }], [{ ...온전, lease_id: ' ' }], [{ ...온전, marked_at: undefined }], [{ ...온전, host: null }]]) {
    const f = path.join(임대.보류격리폴더(판.db), `0123456789abcdef-lease-z-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    fs.writeFileSync(f, JSON.stringify({ version: 1, 항목들 }));
    assert.throws(() => 잡기(판.db, A, 'local-1'), /보류 격리 파일/, JSON.stringify(항목들));
    assert.throws(읽기, /보류 격리 파일/);
    assert.ok(fs.existsSync(f));
    fs.rmSync(f);
  }
  assert.equal(행수(판.db, 열쇠), 0);
  // 온전한 보류 파일만 남으면 흡수해 막는다.
  임대.보류격리쓰기(판.db, 열쇠, 'lease-a', [온전]);
  assert.equal(잡기(판.db, A, 'local-1').계정, null);
  assert.equal(격리수(판.db), 1);
});

test('r3 GA2 · GA5 · 늦게 재개된 옛 임대격리표시 직접 호출은 장부의 연장된 until_at과 최신 자식 정보를 되돌리지 않는다', () => {
  const 판 = 판만들기();
  임대.임대표초기화(판.db);
  const 열쇠 = '/x/aaa';
  const 늦은까지 = new Date(Date.now() + 3600000).toISOString();
  const 최신때 = new Date().toISOString();
  const x = new DatabaseSync(판.db);
  try { x.prepare('INSERT INTO account_quarantine VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(열쇠, 'lease-a', 4194309, 'START-NEW', os.hostname(), 임대.자식미확인사유, 최신때, 늦은까지); } finally { x.close(); }
  const 옛때 = new Date(Date.now() - 60000);
  assert.equal(임대.임대격리표시(판.db, 열쇠, { leaseId: 'lease-a', childPid: 4194301, 지금: 옛때, 시작시각조회: () => new Map([[4194301, 'START-OLD']]) }), true);
  const 행 = () => { const y = new DatabaseSync(판.db); try { return y.prepare('SELECT * FROM account_quarantine WHERE account_key = ? AND lease_id = ?').get(열쇠, 'lease-a'); } finally { y.close(); } };
  const 뒤 = 행();
  assert.equal(뒤.until_at, 늦은까지, '연장된 격리를 옛 만료 시각으로 되돌렸다');
  assert.equal(뒤.marked_at, 최신때);
  assert.equal(뒤.child_pid, 4194309, '최신 자식 정보를 옛 값으로 덮었다');
  assert.equal(뒤.child_start, 'START-NEW');
  assert.equal(보류파일들(판.db).length, 0, '장부 쓰기가 성공했는데 보류 파일이 남았다');
  // 더 늦은 호출은 그 값으로 늘린다.
  const 새때 = new Date(Date.now() + 7200000);
  임대.임대격리표시(판.db, 열쇠, { leaseId: 'lease-a', childPid: 4194310, 지금: 새때, 시작시각조회: () => new Map() });
  assert.equal(행().until_at, new Date(새때.getTime() + 임대.자식미확인격리ms).toISOString());
  assert.equal(행().child_pid, 4194310);
});

test('r3 GA3 · GA6 · 보류 폴더에 쓸 수 없으면 로컬 임대를 단독(share_max 1)으로 적어, 격리 기록 이중 실패 뒤 잠금이 풀려도 다음 워커가 공유로 끼어들지 못한다', async () => {
  const 판 = 판만들기();
  const A = 판.계정('aaa', 10);
  // 실제 프로브: 폴더 자리에 일반 파일이 있으면 쓸 수 없다고 본다.
  임대.임대표초기화(판.db);
  fs.writeFileSync(임대.보류격리폴더(판.db), 'x');
  assert.equal(임대.보류격리쓰기가능(판.db), false);
  fs.rmSync(임대.보류격리폴더(판.db));
  assert.equal(임대.보류격리쓰기가능(판.db), true);
  assert.deepEqual(fs.readdirSync(임대.보류격리폴더(판.db)), [], '프로브 파일이 남았다');
  // 보류 폴더에 쓸 수 없는 워커가 A를 빌린다 — 같이 쓰기 상한(기본 3)이어도 단독으로 적는다.
  const 쥔 = 잡기(판.db, A, 'local-1', { 보류쓰기확인: () => false });
  assert.equal(쥔.계정?.이름, 'aaa');
  const 상한 = () => { const x = new DatabaseSync(판.db); try { return x.prepare('SELECT share_max FROM account_leases WHERE lease_id = ?').get(쥔.leaseId).share_max; } finally { x.close(); } };
  assert.equal(상한(), 1, '보류 격리를 보장할 수 없는데 같이 쓰기 상한을 적었다');
  // 격리 기록 이중 실패: 보류 폴더 자리를 막고 장부 쓰기 잠금도 만료된다.
  fs.rmSync(임대.보류격리폴더(판.db), { recursive: true, force: true });
  fs.writeFileSync(임대.보류격리폴더(판.db), 'x');
  const 앞 = 임대.잠김설정바꾸기({ 총ms: 200, busyMs: 50, 쉼ms: [20] });
  const 놓기 = await 배타잠금(판.db);
  try {
    assert.throws(() => 임대.임대격리표시(판.db, 쥔.열쇠, { leaseId: 쥔.leaseId, childPid: 4194301, 시작시각조회: () => new Map() }), e => e.보류실패 === true);
  } finally { await 놓기(); 임대.잠김설정바꾸기(앞); }
  // 잠금이 풀린 뒤 다른 워커는 빈 보류 폴더와 A의 기존 임대만 본다 — 그래도 share_max 1 때문에 A에 끼어들지 못한다.
  fs.rmSync(임대.보류격리폴더(판.db));
  fs.mkdirSync(임대.보류격리폴더(판.db));
  assert.equal(격리수(판.db), 0);
  const 다음 = 잡기(판.db, A, 'local-2', { 공유: true });
  assert.equal(다음.계정, null, '격리 기록이 하나도 없는 계정에 공유 임대를 내줬다');
  assert.equal(행수(판.db, 쥔.열쇠), 1);
  // 대조: 보류 폴더에 쓸 수 있는 워커는 예전처럼 같이 쓰기 상한을 적어 공유가 된다.
  const 판2 = 판만들기();
  const B = 판2.계정('bbb', 10);
  const 첫 = 잡기(판2.db, B, 'local-1');
  assert.ok(잡기(판2.db, B, 'local-2', { 공유: true }).공유, '쓸 수 있는 보류 폴더에서 공유가 막혔다');
  const y = new DatabaseSync(판2.db);
  try { assert.equal(y.prepare('SELECT share_max FROM account_leases WHERE lease_id = ?').get(첫.leaseId).share_max, 3); } finally { y.close(); }
});
