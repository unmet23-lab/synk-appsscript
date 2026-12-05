'use strict';
/**
 * OS 커널 잠금(2026-12-05 교차 검수 telegram-preview-impl-r2 GA6 · GA10) — Node 내장 node:sqlite의 BEGIN IMMEDIATE로 잠근다.
 *
 * 왜: .lock 파일을 wx로 만들고 낡으면 rename · unlink · link로 회수하는 방식은 PID 재사용 · 회수 경합 · 복원 틈이 남았다.
 *   SQLite의 RESERVED 잠금은 OS 파일 잠금이라 프로세스가 끝나거나 죽으면 커널이 바로 거둔다 — 낡은 잠금 자체가 생기지 않는다.
 *   잠금 DB에는 아무것도 쓰지 않으므로 저널도 남지 않는다(PRAGMA journal_mode = DELETE).
 *
 *   const 잠금 = OS잠금(<파일.lock.sqlite>, { 기다림ms });   // → 손잡이 { 파일, 확인(), 지키기(), 풀기() } 또는 { busy: true }
 */
const fs = require('node:fs');
const path = require('node:path');

let DatabaseSync = null;
function 드라이버() {
  if (!DatabaseSync) ({ DatabaseSync } = require('node:sqlite'));
  return DatabaseSync;
}

class 잠금잃음 extends Error {}

const 바쁨인가 = (e) => Boolean(e && (e.errcode === 5 || e.errcode === 6 || /database is locked|SQLITE_BUSY|database table is locked/i.test(String(e.message || ''))));

/** 기다림ms 동안(SQLite busy_timeout) BEGIN IMMEDIATE를 시도한다. 바쁘면 { busy: true } */
function OS잠금(파일, { 기다림ms = 0 } = {}) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const ms = Math.max(0, Math.floor(Number(기다림ms) || 0));
  const Db = 드라이버();
  let db;
  try {
    db = new Db(파일, { timeout: ms });
    db.exec(`PRAGMA busy_timeout = ${ms}`);
    db.exec('PRAGMA journal_mode = DELETE');
    db.exec('CREATE TABLE IF NOT EXISTS lock (id INTEGER PRIMARY KEY)');
    db.exec('BEGIN IMMEDIATE');
  } catch (e) {
    try { db?.close(); } catch { /* 무시 */ }
    if (바쁨인가(e)) return { busy: true, 주인: null };
    throw e;
  }
  let 열림 = true;
  return {
    파일,
    확인: () => 열림,
    지키기() { if (!열림) throw new 잠금잃음(`${path.basename(파일)} 잠금이 이미 풀렸다 — 쓰지 않고 멈춘다`); },
    풀기() {
      if (!열림) return;
      열림 = false;
      try { db.exec('ROLLBACK'); } catch { /* 이미 끝남 */ }
      try { db.close(); } catch { /* 무시 */ }
    },
  };
}

module.exports = { OS잠금, 잠금잃음, 바쁨인가 };
