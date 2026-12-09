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
