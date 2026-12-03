#!/usr/bin/env node
'use strict';
/* LAB 두 채널 자동 편성(2026-12-03) — 샤오훙수 간체(lab-cn-xiaohongshu) · 틱톡 버마어(lab-mm-tiktok)의 하루 한 칸을
 * 이미 검수를 넘긴 돌림 원본(이야기)의 나라 판본(CN · MM)으로 미리 채운다. 07 · 15시 제작 회차가 시간이 모자라 두 채널 칸을 비우던 것
 * (트랙 11-29 ~ 12-02 「두 채널 칸은 만들지 못했다」)을 판본 재고로 메운다.
 *
 *   node tools/두채널편성.js [--부터 YYYY-MM-DD] [--일수 N] [--계정 key1,key2] [--폴더 <마케팅 뿌리>] [--원장 <sns-계정.json>] [--지금 <ISO>] [--json] [--쓰기]
 *
 *   기본은 미리보기다 — 어느 준비.json도 쓰지 않는다. --쓰기면 고른 판을 그 원본 편 게시/준비.json 「판」 끝에 더한다
 *   (그 편과 같은 이야기 묶음 편들의 준비.json을 「준비.json.lock」으로 잠근 뒤 디스크에서 다시 읽고, 그 계정이 그새 이 편이나 같은 이야기를
 *   어느 날짜에든 받았거나 그날 다른 편 판이 생겼으면 건너뛴다. 임시 파일에 다 쓰고 바꿔 넣는다 — 12-03 교차 검수 GB2 · GB3).
 *   --부터 기본은 지금의 한국 날짜, --일수 기본 5(1~60). 종료 코드: 0 정상 · 1 실행 오류 · 2 인자 오류.
 *
 * 대상 계정: 원장(sns-계정.json)에서 brand LAB · dailyLine 「LAB 두 채널」 · dailyBlocked 없음 · status가 없거나 「active」
 *   (12-03 원장에는 status 칸을 쓰는 계정이 없다 — 칸이 없으면 살아 있는 계정으로 본다). --계정은 그 가운데서만 고른다.
 *   dailyFrom 「미정」인 계정은 건너뛰고, 날짜면 그 현지 날짜부터 채운다.
 * 칸: 계정 현지 날짜마다 한 칸. 시각은 그날 열린 칸의 첫 시각(T.slotsOn)이다 — 두 계정은 dailyTimesFrom 「미정」이라 앞 칸(13:00)이 닫혀 있어
 *   21:00이고(예약큐 · 돌림표도 21:00을 그 계정의 칸으로 센다. 13:00에 두면 닫힌 칸 판이 되고 21:00 칸은 빈 칸으로 남는다), 칸이 다 열리면
 *   dailyTimes[0]이다. 하루 칸(dailyTimes)이 없는 계정은 21:00.
 * 후보: LAB 편(버림 아님) 가운데 「돌림」.형식 이야기 · 멈춤 아님 · 예비 아님 · 쓸날 「미정」 아님(날짜면 그날부터)이고, 그 계정 판본 키
 *   (rotationVersion || countryCode) 판본이 돌림표 versionState로 「든다」(원장 labRotation.판본검수 — 기본 뜻 · 글자)이며 그 플랫폼 원고 파일이 있는 원본.
 *   차례는 쓸날 이른 것(없으면 뒤) → 폴더 이름 순이다.
 * 막는 것(같은 이야기를 한 계정에 두 번 내지 않는다):
 *   · 그 편이 그 계정에 이미 판(어느 상태든) · 게시결과 줄 · 「돌림」.이미받음 · 게시 장부 표(기본 뿌리일 때만 읽는다) 줄이 있음
 *   · 같은 이야기(「같은이야기」 정방향 · 역방향 · 건너 이어진 편까지 한 묶음)의 다른 편이 그 계정에 나갔거나 걸려 있음(나가지 않는 판 · 거둔 줄은 뺀다)
 *     · 그 편의 이미받음에 그 계정이 있음 · 적힌 편 폴더가 없음(확인할 수 없으면 내지 않는다)
 *   · 그 계정의 그 현지 날짜에 나가는 판이 이미 있음(어느 편이든 — 이미 찬 칸) · 칸 시각이 지금 이전(지나간 시각)
 *   · 같은 이야기의 같은 플랫폼 판과 20시간 안(같은 언어 묶음은 24시간 — tools/lib/돌림.js ①)
 *   · 그 계정의 앞뒤 두 이야기 판과 끝 줄이 같음(올리기 전 검사 ⑯ — 돌림표 endClashOf와 같은 셈)
 *   · 이번 편성에서 그 계정이 같은 이야기를 이미 받음(한 기간에 한 번)
 * 판에는 「돌림」을 달지 않는다 — 두 계정은 dailyTimesFrom 「미정」이라 돌림 판이면 돌림표 --다시가 닫힌 칸 판으로 지운다. 대신 「두채널자동」: true를 단다.
 * 새로 받는 편마다 게시/음악층.json(없거나 입력지문이 없거나 그 뒤 소리 입력이 바뀜)과 올리기 전 검사를 다시 돌릴 목록을 보인다.
 */
const fs = require('node:fs');
const path = require('node:path');
const T = require('./lib/계정시간.js');
const 돌림 = require('./lib/돌림.js');
const 장부 = require('./게시장부.js');
const 돌림표 = require('./돌림표.js');
const 음악층관문 = require('./lib/음악층관문.js');
const { 미디어경로 } = require('./lib/공용작업본.js');

const REPO = path.resolve(__dirname, '..');
const DEFAULT_ROOT = path.join(REPO, 'docs', '마케팅');
const LINE = 'LAB 두 채널';
const GONE = new Set(['보류', '취소됨', '지움']);
const DEFAULT_TIME = '21:00';
const DEFAULT_REQUIRED = ['뜻', '글자'];
const PENDING = '미정';
const USAGE = '사용: node tools/두채널편성.js [--부터 YYYY-MM-DD] [--일수 N] [--계정 key1,key2] [--폴더 <마케팅 뿌리>] [--원장 <sns-계정.json>] [--지금 <ISO>] [--json] [--쓰기]';

class UsageError extends Error {
  constructor(message) { super(message); this.name = 'UsageError'; this.exitCode = 2; }
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const norm = (p) => { const r = path.resolve(String(p || '')); return process.platform === 'win32' ? r.toLowerCase() : r; };
const samePath = (a, b) => norm(a) === norm(b);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

// 다 쓰고 바꿔 넣는다 — 쓰다 실패해 빈 준비.json이 남지 않게(돌림표 writeJson과 같은 길).
function writeJsonAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch { /* 이미 없음 */ } throw e; }
}

// ── 준비.json 잠금(12-03 교차 검수 GB2) ─────────────────────────────────────────────────────────────
// 두 회차가 같이 --쓰기를 돌리면 둘 다 옛 준비.json을 읽고 판을 더해 바꿔 넣어, 늦게 쓴 쪽이 먼저 쓴 쪽의 판을 지웠다. 「<준비.json>.lock」을
// 'wx'(없을 때만 만든다)로 잡고, 잡혀 있으면 잠깐씩 기다린다. 쓰다 죽은 회차의 잠금(LOCK_STALE_MS보다 오래됨)은 치운다. 다 쓰면 finally에서 지운다.
const LOCK_WAIT_MS = 10000;
const LOCK_STALE_MS = 60000;
const LOCK_RETRY = new Set(['EEXIST', 'EPERM', 'EBUSY']);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

class LockBusyError extends Error {
  constructor(piece) { super(`다른 회차가 ${piece}의 준비.json을 쓰는 중이다`); this.name = 'LockBusyError'; this.code = 'LOCK_BUSY'; this.piece = piece; }
}

// 잠금 파일 하나를 잡는다 — 못 잡고 waitMs가 지나면 LockBusyError(메시지에는 편 폴더 이름만 — JSON 출력에 개인 폴더 경로가 실리지 않게)
function takeLock(lock, { waitMs = LOCK_WAIT_MS, staleMs = LOCK_STALE_MS } = {}) {
  const until = Date.now() + Math.max(0, waitMs);
  for (;;) {
    try { fs.closeSync(fs.openSync(lock, 'wx')); return; } catch (e) {
      if (!LOCK_RETRY.has(e.code)) throw e;
    }
    let made = null;
    try { made = fs.statSync(lock).mtimeMs; } catch { made = null; } // 그새 풀렸으면 바로 다시 잡는다
    if (made !== null && Date.now() - made > staleMs) {
      // 쓰다 죽은 회차의 잠금 — 그새 다른 회차가 새로 잡았으면(시각이 다르면) 두고 기다린다
      let removed = false;
      try { if (fs.statSync(lock).mtimeMs === made) { fs.unlinkSync(lock); removed = true; } } catch { removed = false; }
      if (removed) continue;
    }
    if (Date.now() >= until) throw new LockBusyError(path.basename(path.dirname(path.dirname(lock))));
    pause(made === null ? 5 : 20 + Math.floor(Math.random() * 60));
  }
}

/** files(준비.json 경로들)의 「.lock」을 이름 순으로 다 잡은 뒤 fn을 돌린다. 못 잡으면 { locked: false, error }(잡은 것은 푼다), 잡으면 { locked: true, value }.
 *  fn이 던진 오류는 그대로 던진다(잠금은 finally에서 푼다). */
function withPrepLocks(files, fn, opts = {}) {
  const locks = [...new Set(files.map((f) => `${f}.lock`))].sort(cmp);
  const held = [];
  try {
    for (const lock of locks) {
      try { takeLock(lock, opts); } catch (error) { return { locked: false, error }; }
      held.push(lock);
    }
    return { locked: true, value: fn() };
  } finally {
    for (const lock of held.reverse()) { try { fs.unlinkSync(lock); } catch { /* 이미 없음 */ } }
  }
}

const isDay = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const ms = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v;
};
const ISO_RE = /^(\d{4}-\d{2}-\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const isIso = (v) => { const m = ISO_RE.exec(String(v || '')); return Boolean(m) && isDay(m[1]) && Number.isFinite(Date.parse(v)); };

// 편 폴더 기준 경로 — 이 작업본에 없으면 공용 작업본의 같은 경로(워크트리에는 git 밖 판본 영상이 없다)
const resolveIn = (dir, p) => (p ? 미디어경로(path.isAbsolute(p) ? p : path.join(dir, p)) : null);

// ── 인자 ──────────────────────────────────────────────────────────────────────────────────────────
const FLAGS = new Set(['--json', '--쓰기']);
const VALUES = new Set(['--부터', '--일수', '--계정', '--폴더', '--원장', '--지금']);

/** argv(process.argv.slice(2) 꼴) → { from, days, now, accounts, root, ledger, json, write }. 틀리면 UsageError(종료 2). */
function parseArgs(argv = []) {
  const raw = {};
  let json = false;
  let write = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (FLAGS.has(a)) { if (a === '--json') json = true; else write = true; continue; }
    if (VALUES.has(a)) {
      const v = argv[i + 1];
      if (v === undefined || (typeof v === 'string' && v.startsWith('--'))) throw new UsageError(`${a}에 값이 없다`);
      if (raw[a] !== undefined) throw new UsageError(`${a}를 두 번 줬다`);
      raw[a] = String(v);
      i += 1;
      continue;
    }
    throw new UsageError(`모르는 옵션: ${a}`);
  }
  let now = Date.now();
  if (raw['--지금'] !== undefined) {
    if (!isIso(raw['--지금'])) throw new UsageError(`--지금은 ISO 시각이다(예 2026-12-03T14:00:00+09:00): ${raw['--지금']}`);
    now = Date.parse(raw['--지금']);
  }
  const from = raw['--부터'] !== undefined ? raw['--부터'] : T.localDate(now, 'Asia/Seoul');
  if (!isDay(from)) throw new UsageError(`--부터는 있는 날짜(YYYY-MM-DD)다: ${from}`);
  let days = 5;
  if (raw['--일수'] !== undefined) {
    const n = Number(raw['--일수']);
    if (!/^\d+$/.test(raw['--일수']) || !Number.isInteger(n)) throw new UsageError(`--일수는 1~60 사이 정수다: ${raw['--일수']}`);
    days = Math.max(1, Math.min(60, n));
  }
  let accounts = null;
  if (raw['--계정'] !== undefined) {
    accounts = [...new Set(raw['--계정'].split(',').map((s) => s.trim()).filter(Boolean))];
    if (!accounts.length) throw new UsageError('--계정에 계정 키가 없다');
  }
  return {
    from, days, now, accounts,
    root: raw['--폴더'] !== undefined ? path.resolve(raw['--폴더']) : DEFAULT_ROOT,
    ledger: raw['--원장'] !== undefined ? path.resolve(raw['--원장']) : null,
    json, write,
  };
}

// ── 원장 · 계정 ────────────────────────────────────────────────────────────────────────────────────
// 원장 파일 — 준 것, 없으면 그 뿌리의 sns-계정.json, 그것도 없으면 저장소 기본 원장
function ledgerFileOf(root, given) {
  if (given) {
    if (!fs.existsSync(given)) throw new UsageError(`--원장 파일이 없다: ${path.basename(given)}`);
    return given;
  }
  const own = path.join(root, 'sns-계정.json');
  return fs.existsSync(own) ? own : path.join(DEFAULT_ROOT, 'sns-계정.json');
}

function loadLedger(file) {
  const j = readJson(file);
  if (!j || typeof j !== 'object' || !j.accounts || typeof j.accounts !== 'object' || Array.isArray(j.accounts)) {
    throw new Error(`계정 원장을 읽지 못했다(${path.basename(file)} — accounts 객체가 없다)`);
  }
  const cfg = j.labRotation && typeof j.labRotation === 'object' ? j.labRotation : {};
  return { accounts: j.accounts, cfg };
}

const isTarget = (a) => Boolean(a) && typeof a === 'object' && a.brand === 'LAB' && a.dailyLine === LINE && !a.dailyBlocked
  && (a.status === undefined || a.status === null || a.status === 'active');

/** 원장 accounts → 두 채널 대상 계정 목록(키 순). only(키 배열)를 주면 그 키만 — 원장에 없거나 대상이 아닌 키가 있으면 UsageError. */
function loadTargetAccounts(accounts, only = null) {
  const all = Object.keys(accounts || {}).filter((k) => isTarget(accounts[k])).sort(cmp);
  if (only) {
    const bad = only.filter((k) => !all.includes(k));
    if (bad.length) {
      throw new UsageError(`LAB 두 채널 대상 계정이 아니다: ${bad.map((k) => `${k}(${accounts?.[k] ? `대상 아님 — dailyLine ${accounts[k].dailyLine || '없음'}${accounts[k].dailyBlocked ? ' · 막힘' : ''}` : '원장에 없음'})`).join(', ')}`);
    }
  }
  const keys = only ? [...new Set(only)].sort(cmp) : all;
  return keys.map((key) => {
    const a = accounts[key];
    return {
      key, raw: a, platform: a.platform || null, timeZone: T.tzOf(a), language: a.language || null,
      group: a.languageGroup || a.language || null, versionKey: a.rotationVersion || a.countryCode || null,
      time: Array.isArray(a.dailyTimes) && a.dailyTimes[0] ? a.dailyTimes[0] : DEFAULT_TIME,
      dailyFrom: a.dailyFrom === undefined ? null : a.dailyFrom,
    };
  });
}

/** 그 계정의 그 현지 날짜 칸 시각(HH:MM) — 그날 열린 첫 칸. 하루 칸이 없으면 기본 시각, 그날 열린 칸이 없으면 null. */
function slotTimeOn(target, day) {
  const a = target.raw || {};
  if (!Array.isArray(a.dailyTimes) || !a.dailyTimes.length) return target.time || DEFAULT_TIME;
  const open = T.slotsOn(a, day).filter((s) => s.time);
  return open.length ? open[0].time : null;
}

// ── 편 폴더 ────────────────────────────────────────────────────────────────────────────────────────
function loadPieces(root) {
  let ents;
  try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { throw new Error(`편 폴더 뿌리를 읽지 못했다(${path.basename(root)}): ${e.code || e.message}`); }
  const out = [];
  for (const d of ents) {
    if (!d.isDirectory()) continue;
    const dir = path.join(root, d.name);
    const prep = readJson(path.join(dir, '게시', '준비.json'));
    if (!prep || typeof prep !== 'object' || Array.isArray(prep)) continue;
    const result = readJson(path.join(dir, '게시', '게시결과.json'));
    out.push({ name: d.name, dir, prep, result: result && typeof result === 'object' ? result : {}, dead: /^버림/.test(String(prep.상태 || '')) });
  }
  return out.sort((x, y) => cmp(x.name, y.name));
}

const platesOf = (piece) => (Array.isArray(piece.prep?.판) ? piece.prep.판.filter((p) => p && typeof p === 'object') : []);
const rowsOf = (piece) => (Array.isArray(piece.result?.판) ? piece.result.판.filter((r) => r && typeof r === 'object') : []);
const rowFor = (piece, account) => 장부.rowOf(rowsOf(piece), account);
const receivedOf = (piece) => [].concat(piece.prep?.돌림?.이미받음 || []).map((x) => (typeof x === 'string' ? { account: x, at: null } : x && typeof x === 'object' ? { account: x.계정, at: x.때 || null } : null)).filter((x) => x && x.account);
const isOriginal = (piece) => Boolean(piece.prep?.돌림) && 돌림.FORMATS.includes(piece.prep.돌림.형식);

// 그 편의 나가는 판(나간 · 걸린 · 걸 차례) — 계정 · 시각. 나가지 않는 판(보류 · 취소됨 · 지움)은 뺀다. 판 없이 게시결과에만 걸린 줄도 넣는다.
// 버린 편은 걸린 줄(예약됨 · 게시됨 · 거는 중 …)만 — 안 건 판은 나가지 않는다.
// 시각은 판의 예정 시각이 먼저다. 다만 이미 「게시됨」이고 게시결과 줄에 시각이 있으면 실제로 나간 그 시각이다(12-03 교차 검수 GB4 — 예정일 밤 칸이
// 넘어가 다음 날 새벽에 나간 판이 예정일 칸을 채우고, 실제로 나간 날은 빈 칸으로 남아 같은 날 두 편이 나갈 뻔했다). 예약됨 · 안 건 판은 예정 시각 그대로.
function livePlates(piece) {
  const out = [];
  const plated = new Set();
  for (const p of platesOf(piece)) {
    if (!p.계정) continue;
    plated.add(p.계정);
    const row = rowFor(piece, p.계정);
    const held = 장부.held(row);
    if (!held && GONE.has(row?.상태)) continue;
    if (piece.dead && !held) continue;
    const postedMs = row?.상태 === '게시됨' ? Date.parse(row.시각 || '') : NaN;
    const ms = Number.isFinite(postedMs) ? postedMs : Date.parse(p.시각 || '') || Date.parse(row?.시각 || '');
    if (Number.isFinite(ms)) out.push({ account: p.계정, ms, piece: piece.name, held });
  }
  for (const account of new Set(rowsOf(piece).map((r) => r.계정).filter(Boolean))) {
    if (plated.has(account)) continue;
    const row = rowFor(piece, account);
    if (!장부.held(row)) continue;
    const ms = Date.parse(row.시각 || '');
    if (Number.isFinite(ms)) out.push({ account, ms, piece: piece.name, held: true });
  }
  return out;
}

// 그 편이 그 계정에 나갔거나 걸려 있거나 걸 차례인가(나가지 않는 판 · 거둔 줄은 빼고) — 같은 이야기 막기
function wentTo(piece, account) {
  const row = rowFor(piece, account);
  if (장부.held(row)) return true;
  if (piece.dead) return false;
  const any = platesOf(piece).some((p) => p.계정 === account) || rowsOf(piece).some((r) => r.계정 === account);
  return any && !(row && GONE.has(row.상태));
}

// 그 계정이 이 편이나 같은 이야기(같은이야기 묶음의 다른 편)를 이미 받았는가 — 날짜와 상관없이. 받았으면 { code, why }, 아니면 null.
// 셈(planTwoChannel staticCheck)과 쓰기 직전 다시 보기(writeTwoChannel — 12-03 교차 검수 GB3)가 같은 셈을 쓴다.
// ctx = { byName(편 이름 → 편), stories(storyGroups), holds(게시 장부 표) }
function receivedWhy(piece, account, { byName, stories, holds }) {
  if (platesOf(piece).some((p) => p.계정 === account)) return { code: 'already', why: '이 편에 그 계정 판이 있다' };
  if (rowsOf(piece).some((r) => r.계정 === account)) return { code: 'already', why: '게시결과에 그 계정 줄이 있다' };
  if (receivedOf(piece).some((r) => r.account === account)) return { code: 'already', why: '「돌림」.이미받음에 그 계정이 있다' };
  if (holds.byPlate.has(`${piece.name}|${account}`)) return { code: 'already', why: '게시 장부 표에 그 계정 판이 잡혀 있다' };
  const missing = stories.missingOf(piece.name);
  if (missing.length) return { code: 'twinMissing', why: `같은이야기 편 폴더가 없다(${missing.join(', ')})` };
  for (const sib of stories.membersOf(piece.name)) {
    if (sib === piece.name) continue;
    const s = byName.get(sib);
    if (s && wentTo(s, account)) return { code: 'twin', why: `같은 이야기 ${sib}가 그 계정에 나갔거나 걸려 있다` };
    if (s && receivedOf(s).some((r) => r.account === account)) return { code: 'twin', why: `같은 이야기 ${sib}의 이미받음에 그 계정이 있다` };
    if (holds.byPlate.has(`${sib}|${account}`)) return { code: 'twin', why: `같은 이야기 ${sib}를 게시 장부 표가 그 계정에 잡고 있다` };
  }
  return null;
}

// 같은 이야기 묶음 — 「같은이야기」를 정방향 · 역방향으로 잇고, 건너 이어진 편까지 한 묶음(합집합 찾기). 적힌 이름의 폴더가 없으면 missing.
function storyGroups(pieces) {
  const parent = new Map();
  const add = (x) => { if (!parent.has(x)) parent.set(x, x); };
  const find = (x) => { add(x); let r = x; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(x) !== r) { const n = parent.get(x); parent.set(x, r); x = n; } return r; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) { if (cmp(ra, rb) < 0) parent.set(rb, ra); else parent.set(ra, rb); } };
  const names = new Set(pieces.map((p) => p.name));
  const missing = [];
  for (const p of pieces) {
    add(p.name);
    for (const sib of [].concat(p.prep?.돌림?.같은이야기 || [])) {
      if (typeof sib !== 'string' || !sib.trim()) continue;
      union(p.name, sib.trim());
      if (!names.has(sib.trim())) missing.push(sib.trim());
    }
  }
  const members = new Map();
  for (const n of parent.keys()) { const r = find(n); if (!members.has(r)) members.set(r, []); members.get(r).push(n); }
  const missingSet = new Set(missing);
  return {
    rootOf: (name) => find(name),
    membersOf: (name) => (members.get(find(name)) || [name]).slice().sort(cmp),
    missingOf: (name) => (members.get(find(name)) || []).filter((n) => missingSet.has(n)).sort(cmp),
  };
}

// 게시 장부 표(다른 작업본까지 걸린 판) — `${편}|${계정}`, 계정 → (현지 날짜 → 편)
function registryHoldsOf(root) {
  const byPlate = new Set();
  const byCell = new Map();
  for (const h of 장부.registryHolds(root)) {
    byPlate.add(`${h.piece}|${h.account}`);
    if (!byCell.has(h.account)) byCell.set(h.account, new Map());
    if (h.day && !byCell.get(h.account).has(h.day)) byCell.get(h.account).set(h.day, h.piece);
  }
  return { byPlate, byCell };
}

// 계정마다 현지 날짜 → 그날 나가는 판을 둔 편(이미 찬 칸)
function occupancy(pieces, targets, holds) {
  const out = new Map(targets.map((t) => [t.key, new Map()]));
  const tz = new Map(targets.map((t) => [t.key, t.timeZone]));
  for (const piece of pieces) {
    for (const lp of livePlates(piece)) {
      const days = out.get(lp.account);
      if (!days) continue;
      const day = T.localDate(lp.ms, tz.get(lp.account));
      if (!days.has(day)) days.set(day, piece.name);
    }
  }
  for (const [account, cells] of holds.byCell) {
    const days = out.get(account);
    if (!days) continue;
    for (const [day, piece] of cells) if (!days.has(day)) days.set(day, piece);
  }
  return out;
}

// 끝 줄 겹침(돌림 ⑧ · 올리기 전 검사 ⑯) — 돌림표 endClashOf와 같은 셈(그 함수는 내보내지 않아 같은 셈을 여기 둔다).
// 두 이야기 원본의 그 키 판본 끝 줄(준비.json 「끝줄」 · 나레이션 마지막 줄 · 판본 글의 끝 장면 줄)이 「같음」(LINE_SAME 이상)인가.
// 판본 글을 못 읽는 쪽이 있으면 모른다(거짓 — 14시 검사가 본다). 「돌림」.끝줄되부름에 적은 짝은 겹침으로 세지 않는다.
function endClashOf(pieces) {
  let 무대;
  try { 무대 = require('./무대반복.js'); } catch { return () => false; }
  const byName = new Map(pieces.filter((p) => isOriginal(p) && !p.dead).map((p) => [p.name, p]));
  const narr = new Map();
  const ends = new Map();
  const endingOf = (p, key) => {
    const id = `${p.name}|${key}`;
    if (ends.has(id)) return ends.get(id);
    let lines = null;
    try {
      const v = p.prep.돌림.판본?.[key];
      const file = v?.글 ? resolveIn(p.dir, v.글) : null;
      lines = file && fs.existsSync(file) ? 무대.versionEnding(readJson(file)) : null;
      if (lines) {
        if (!narr.has(p.name)) narr.set(p.name, 무대.narrationEnding(p.dir));
        lines = [...[].concat(p.prep.끝줄 || []).filter((x) => typeof x === 'string' && x.trim()), ...narr.get(p.name), ...lines];
      }
    } catch { lines = null; }
    ends.set(id, lines);
    return lines;
  };
  const called = (x, y) => [].concat(x.prep.돌림.끝줄되부름 || []).some((c) => (typeof c === 'string' ? c : c?.편) === y.name);
  const memo = new Map();
  return (a, b, key) => {
    const id = `${[a, b].sort(cmp).join('|')}|${key}`;
    if (memo.has(id)) return memo.get(id);
    const x = byName.get(a), y = byName.get(b);
    let hit = false;
    try {
      if (x && y && key && !called(x, y) && !called(y, x)) {
        const ex = endingOf(x, key), ey = endingOf(y, key);
        hit = Boolean(ex && ey && 무대.closestEnding(ex, ey).score >= 무대.LINE_SAME);
      }
    } catch { hit = false; }
    memo.set(id, hit);
    return hit;
  };
}

/** 그 편의 음악층 기록을 다시 재야 하나 — 게시/음악층.json이 없거나, 입력지문이 없는 옛 기록이거나, 잰 뒤 소리 입력이 바뀌었으면 need. */
function musicLayerNeed(dir) {
  const file = path.join(dir, '게시', '음악층.json');
  if (!fs.existsSync(file)) return { need: true, why: '음악층.json 없음' };
  const r = readJson(file);
  if (!r || typeof r !== 'object') return { need: true, why: '음악층.json을 못 읽음' };
  const recorded = typeof r.입력지문 === 'string' ? r.입력지문.trim() : '';
  if (!recorded) return { need: true, why: '입력지문 없는 옛 기록' };
  let current = null;
  try { current = 음악층관문.소리입력지문(dir); } catch { current = null; }
  if (!current || current !== recorded) return { need: true, why: '잰 뒤 소리 입력(장면 코드 · 소리 파일)이 바뀜' };
  return { need: false, why: null };
}

function firstPlateValue(prep, key) {
  for (const p of Array.isArray(prep?.판) ? prep.판 : []) if (p && p[key] !== undefined) return p[key];
  return undefined;
}

/** 칸 하나 → 그 원본 편 준비.json에 더할 판. 「돌림」은 달지 않는다(머리말). */
function plateFor(piece, target, v, sha, ms) {
  const manuscript = v.원고?.[target.platform] || null;
  const plate = { 계정: target.key, 파일: v.파일, 시각: T.isoAt(ms, target.timeZone) };
  const lang = target.language || v.언어 || null;
  if (lang) plate.언어 = lang;
  if (v.표지) plate.표지 = v.표지;
  if (manuscript) plate[/\.json$/i.test(manuscript) ? '원고' : '게시글'] = manuscript;
  const ai = firstPlateValue(piece.prep, 'AI표시');
  if (ai !== undefined) plate.AI표시 = ai;
  if (sha) plate.지문 = sha;
  plate.두채널자동 = true;
  return plate;
}

// 빠진 까닭 코드 → 사람이 읽는 말
const REJECT_LABEL = Object.freeze({
  stopped: '멈춘 원본', spare: '예비편', pending: '쓸날 「미정」', badDay: '쓸날 꼴이 틀림', already: '그 계정이 이미 받음',
  twin: '같은 이야기를 이미 받음', twinMissing: '같은이야기 편 폴더 없음', version: '판본 못 듦', manuscript: '원고 없음',
  early: '쓸날 전', run: '이번 편성에서 같은 이야기를 받음', overlap: '같은 플랫폼 20시간 겹침', ending: '끝 줄 겹침',
});
const countLine = (counts) => Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${REJECT_LABEL[k] || k} ${n}`).join(' · ');

/**
 * 셈 — 준비.json은 읽기만 한다.
 *   { root, ledger(원장 파일), from, days, now(ms), accounts(키 배열 | null), registry(게시 장부 표를 읽나 — 기본: 뿌리가 저장소 기본 뿌리일 때만) }
 *   → { from, days, now, range, accounts, cells, assigned, rejected, 음악층필요, 검사필요, registry }
 */
function planTwoChannel({ root = DEFAULT_ROOT, ledger = null, from, days = 5, now = Date.now(), accounts: only = null, registry } = {}) {
  root = path.resolve(root);
  if (!isDay(from)) throw new UsageError(`--부터는 있는 날짜(YYYY-MM-DD)다: ${from}`);
  if (!Number.isFinite(now)) throw new UsageError('지금 시각을 읽을 수 없다');
  const span = Math.max(1, Math.min(60, Number.isInteger(days) ? days : 5));
  const { accounts, cfg } = loadLedger(ledgerFileOf(root, ledger));
  const targets = loadTargetAccounts(accounts, only);
  const required = Array.isArray(cfg.판본검수) && cfg.판본검수.length ? cfg.판본검수 : DEFAULT_REQUIRED;
  const 셈 = { ...돌림.DEFAULTS, ...(cfg.셈 && typeof cfg.셈 === 'object' ? cfg.셈 : {}) };
  const useRegistry = registry === undefined ? samePath(root, DEFAULT_ROOT) : Boolean(registry);
  const pieces = loadPieces(root);
  const byName = new Map(pieces.map((p) => [p.name, p]));
  const holds = useRegistry ? registryHoldsOf(root) : { byPlate: new Set(), byCell: new Map() };
  const stories = storyGroups(pieces);
  const occ = occupancy(pieces, targets, holds);
  let 뜻기록 = [];
  try { 뜻기록 = 돌림표.뜻기록들(root); } catch { 뜻기록 = []; }
  const range = Array.from({ length: span }, (_, k) => 돌림.addDays(from, k));

  const stateMemo = new Map();
  const versionStateOf = (piece, key, v) => {
    const id = `${piece.name}|${key}`;
    if (!stateMemo.has(id)) {
      let st;
      try { st = 돌림표.versionState(piece.dir, v, required, key, { accounts, 뜻기록 }); } catch (e) { st = { ready: false, why: `판본 상태를 못 읽음(${String(e.message).split('\n')[0].slice(0, 120)})` }; }
      stateMemo.set(id, st);
    }
    return stateMemo.get(id);
  };

  // 같은 이야기 묶음의 시각 있는 나가는 판(같은 플랫폼 20시간 셈) — 묶음 안 모든 편의 판 · 걸린 줄 · 때를 적은 이미받음
  const groupPlates = new Map();
  const platesOfGroup = (name) => {
    const g = stories.rootOf(name);
    if (!groupPlates.has(g)) {
      const list = [];
      for (const member of stories.membersOf(name)) {
        const piece = byName.get(member);
        if (!piece) continue;
        for (const lp of livePlates(piece)) {
          const a = accounts[lp.account];
          if (a?.platform) list.push({ account: lp.account, platform: a.platform, group: a.languageGroup || a.language || null, ms: lp.ms });
        }
        for (const r of receivedOf(piece)) {
          const ms = Date.parse(r.at || '');
          const a = accounts[r.account];
          if (Number.isFinite(ms) && a?.platform) list.push({ account: r.account, platform: a.platform, group: a.languageGroup || a.language || null, ms });
        }
      }
      groupPlates.set(g, list);
    }
    return groupPlates.get(g);
  };

  // 계정마다 이야기 원본 판(끝 줄 겹침) — 나가지 않는 판 · 버린 편은 뺀다
  const storyAt = new Map(targets.map((t) => [t.key, []]));
  for (const piece of pieces) {
    if (piece.dead || piece.prep?.돌림?.형식 !== '이야기') continue;
    for (const lp of livePlates(piece)) if (storyAt.has(lp.account)) storyAt.get(lp.account).push({ ms: lp.ms, name: piece.name });
  }
  const endClash = endClashOf(pieces);

  // 받을 수 있는 원본(날짜와 상관없는 조건) — 계정마다
  const rejected = {};
  const candidates = new Map();
  const no = (code, why) => ({ ok: false, code, why });
  const staticCheck = (piece, t) => {
    const o = piece.prep.돌림;
    if (o.멈춤) return no('stopped', '「돌림」.멈춤');
    if (o.예비) return no('spare', '「돌림」.예비');
    if (o.쓸날 === PENDING) return no('pending', '쓸날 「미정」');
    if (o.쓸날 !== undefined && o.쓸날 !== null && o.쓸날 !== '' && !isDay(o.쓸날)) return no('badDay', `쓸날 꼴이 틀림(${o.쓸날})`);
    const got = receivedWhy(piece, t.key, { byName, stories, holds });
    if (got) return no(got.code, got.why);
    if (!t.versionKey) return no('version', '계정에 판본 키(rotationVersion · countryCode)가 없다');
    const v = o.판본?.[t.versionKey];
    if (!v || typeof v !== 'object') return no('version', `${t.versionKey} 판본 없음`);
    const manuscript = v.원고?.[t.platform];
    if (typeof manuscript !== 'string' || !manuscript.trim()) return no('manuscript', `${t.versionKey} 판본에 ${t.platform} 원고 칸 없음`);
    const mfile = resolveIn(piece.dir, manuscript);
    if (!mfile || !fs.existsSync(mfile)) return no('manuscript', `${t.platform} 원고 파일 없음(${manuscript})`);
    const st = versionStateOf(piece, t.versionKey, v);
    if (!st.ready) return no('version', `${t.versionKey} 판본: ${st.why || '검수가 서 있지 않다'}`);
    return { ok: true, cand: { piece, v, sha: st.sha || null, readyFrom: isDay(o.쓸날) ? o.쓸날 : null } };
  };
  for (const t of targets) {
    const list = [];
    rejected[t.key] = [];
    for (const piece of pieces) {
      if (piece.dead || piece.prep.브랜드 !== 'LAB' || piece.prep.돌림?.형식 !== '이야기') continue;
      const r = staticCheck(piece, t);
      if (r.ok) list.push(r.cand); else rejected[t.key].push({ piece: piece.name, code: r.code, why: r.why });
    }
    // 쓸날 이른 것(없으면 뒤) → 폴더 이름
    list.sort((x, y) => (x.readyFrom && y.readyFrom ? cmp(x.readyFrom, y.readyFrom) : x.readyFrom ? -1 : y.readyFrom ? 1 : 0) || cmp(x.piece.name, y.piece.name));
    candidates.set(t.key, list);
  }

  const runGroups = new Map(targets.map((t) => [t.key, new Set()])); // 이번 편성에서 그 계정이 받은 이야기 묶음
  const runPlates = new Map(); // 묶음 → 이번 편성 판(20시간 셈)
  const cells = [];
  const musicMemo = new Map();
  for (const day of range) {
    for (const t of targets) {
      const cell = { account: t.key, platform: t.platform, day, slot: null, time: null, piece: null, taken: false, why: null, whyCode: null };
      cells.push(cell);
      if (t.dailyFrom === PENDING) { cell.why = '시작 날 미정(dailyFrom)'; cell.whyCode = 'notStarted'; continue; }
      if (isDay(t.dailyFrom) && day < t.dailyFrom) { cell.why = `시작 전(dailyFrom ${t.dailyFrom})`; cell.whyCode = 'beforeStart'; continue; }
      const slot = slotTimeOn(t, day);
      if (!slot) { cell.why = '그날 열린 칸 없음(dailyTimesFrom · dailyFormatsFrom)'; cell.whyCode = 'closed'; continue; }
      const ms = T.zonedMs(day, slot, t.timeZone);
      cell.slot = slot;
      cell.time = T.isoAt(ms, t.timeZone);
      const owner = occ.get(t.key)?.get(day);
      if (owner) { cell.taken = true; cell.takenBy = owner; cell.why = '이미 찬 칸'; cell.whyCode = 'taken'; continue; }
      if (ms <= now) { cell.why = '지나간 시각'; cell.whyCode = 'past'; continue; }
      const counts = {};
      const miss = (code) => { counts[code] = (counts[code] || 0) + 1; };
      let pick = null;
      for (const c of candidates.get(t.key) || []) {
        const name = c.piece.name;
        if (c.readyFrom && day < c.readyFrom) { miss('early'); continue; }
        const g = stories.rootOf(name);
        if (runGroups.get(t.key).has(g)) { miss('run'); continue; }
        const near = [...platesOfGroup(name), ...(runPlates.get(g) || [])];
        if (돌림.clashes(near, { platform: t.platform, group: t.group }, ms, 셈)) { miss('overlap'); continue; }
        const mine = [...(storyAt.get(t.key) || [])].filter((x) => x.name !== name);
        const before = mine.filter((x) => x.ms < ms).sort((x, y) => y.ms - x.ms).slice(0, 2);
        const after = mine.filter((x) => x.ms > ms).sort((x, y) => x.ms - y.ms).slice(0, 2);
        if ([...before, ...after].some((x) => endClash(name, x.name, t.versionKey))) { miss('ending'); continue; }
        pick = c;
        break;
      }
      if (!pick) {
        const pool = (candidates.get(t.key) || []).length;
        cell.why = pool ? `후보 없음 — ${countLine(counts)}` : '후보 없음 — 받을 수 있는 이야기 원본 0';
        cell.whyCode = 'none';
        continue;
      }
      const name = pick.piece.name;
      const g = stories.rootOf(name);
      cell.piece = name;
      cell.plate = plateFor(pick.piece, t, pick.v, pick.sha, ms);
      if (!musicMemo.has(name)) musicMemo.set(name, musicLayerNeed(pick.piece.dir));
      cell.음악층필요 = musicMemo.get(name).need;
      if (cell.음악층필요) cell.음악층까닭 = musicMemo.get(name).why;
      runGroups.get(t.key).add(g);
      if (!runPlates.has(g)) runPlates.set(g, []);
      runPlates.get(g).push({ account: t.key, platform: t.platform, group: t.group, ms });
      storyAt.get(t.key).push({ ms, name });
    }
  }
  cells.sort((x, y) => cmp(x.account, y.account) || cmp(x.day, y.day));
  const assigned = cells.filter((c) => c.piece);
  const assignedPieces = [...new Set(assigned.map((c) => c.piece))].sort(cmp);
  const plan = {
    from, days: span, now: T.isoAt(now, 'Asia/Seoul'), range, registry: useRegistry, required,
    accounts: targets.map((t) => ({ account: t.key, platform: t.platform, timeZone: t.timeZone, version: t.versionKey, language: t.language, candidates: (candidates.get(t.key) || []).map((c) => c.piece.name) })),
    cells, assigned, rejected,
    음악층필요: assignedPieces.filter((n) => musicMemo.get(n)?.need).map((n) => ({ piece: n, why: musicMemo.get(n).why })),
    검사필요: assignedPieces,
  };
  // 쓰기에 쓰는 것(JSON 출력에는 싣지 않는다 — 개인 폴더 경로)
  Object.defineProperty(plan, '_ctx', { value: { root, targets, useRegistry }, enumerable: false });
  return plan;
}

const prepFileOf = (root, name) => path.join(root, name, '게시', '준비.json');

/**
 * 셈한 판을 준비.json에 더한다. 편마다 그 편과 같은 이야기 묶음 편들의 준비.json을 잠근 뒤(GB2) 디스크에서 다시 읽고 — 그 계정이 그새
 * 이 편이나 같은 이야기를 어느 날짜에든 받았거나(판 · 게시결과 줄 · 이미받음 · 게시 장부 표 — GB3), 그 계정의 그 현지 날짜를 다른 편이
 * 잡았으면 건너뛴다. 잠금을 못 잡은 편(다른 회차가 쓰는 중)도 건너뛴다 — 다음 편성이 다시 본다.
 *   opts: { lockWaitMs, lockStaleMs, onLocked({ piece }) — 잠근 뒤 다시 읽기 전에 부른다(시험 훅) }
 * → { written: [{ piece, added, accounts }], skipped: [{ piece, account, day, why }] }
 */
function writeTwoChannel(plan, { lockWaitMs = LOCK_WAIT_MS, lockStaleMs = LOCK_STALE_MS, onLocked = null } = {}) {
  const ctx = plan && plan._ctx;
  if (!ctx) throw new Error('planTwoChannel의 결과를 준다');
  const byPiece = new Map();
  for (const c of plan.cells) {
    if (!c.piece || !c.plate) continue;
    if (!byPiece.has(c.piece)) byPiece.set(c.piece, []);
    byPiece.get(c.piece).push(c);
  }
  const written = [];
  const skipped = [];
  if (!byPiece.size) return { written, skipped };
  const skip = (name, c, why) => skipped.push({ piece: name, account: c.account, day: c.day, why });
  // 잠글 묶음 — 셈한 뒤의 디스크로 센 같은 이야기 묶음(적힌 폴더가 없는 이름은 잠그지 않는다 — 다시 보기가 twinMissing으로 건너뛴다)
  const before = storyGroups(loadPieces(ctx.root));

  // 잠근 안에서 — 편 폴더 · 표를 다시 읽고 그 편 하나를 쓴다
  const writeOne = (name, cells) => {
    if (onLocked) onLocked({ piece: name });
    const fresh = loadPieces(ctx.root);
    const piece = fresh.find((p) => p.name === name);
    if (!piece || !isOriginal(piece)) { for (const c of cells) skip(name, c, '준비.json을 다시 읽지 못했다(돌림 원본이 아니다)'); return; }
    if (piece.dead) { for (const c of cells) skip(name, c, '그새 버린 편이 됐다'); return; }
    const holds = ctx.useRegistry ? registryHoldsOf(ctx.root) : { byPlate: new Set(), byCell: new Map() };
    const occ = occupancy(fresh, ctx.targets, holds);
    const look = { byName: new Map(fresh.map((p) => [p.name, p])), stories: storyGroups(fresh), holds };
    const prep = piece.prep;
    const list = Array.isArray(prep.판) ? prep.판 : [];
    const add = [];
    for (const c of cells) {
      if (add.some((p) => p.계정 === c.account)) { skip(name, c, '이 편에 그 계정 판이 이미 있다'); continue; }
      // 그 계정이 이 편이나 같은 이야기를 다른 날짜에라도 이미 받았으면 쓰지 않는다(GB3 — 그날 칸만 보던 동안에는 셈 뒤에 다른 날 받은 같은 이야기를 못 봤다)
      const got = receivedWhy(piece, c.account, look);
      if (got) { skip(name, c, `쓰기 직전에 다시 보니 ${got.why}`); continue; }
      const other = occ.get(c.account)?.get(c.day);
      if (other && other !== name) { skip(name, c, `그날(${c.day})을 ${other}가 잡고 있다`); continue; }
      add.push(c.plate);
    }
    if (!add.length) return;
    prep.판 = [...list, ...add];
    writeJsonAtomic(prepFileOf(ctx.root, name), prep);
    written.push({ piece: name, added: add.length, accounts: add.map((p) => p.계정) });
  };

  for (const [name, cells] of [...byPiece].sort(([x], [y]) => cmp(x, y))) {
    const files = before.membersOf(name).map((n) => prepFileOf(ctx.root, n)).filter((f) => fs.existsSync(path.dirname(f)));
    if (!files.includes(prepFileOf(ctx.root, name))) { for (const c of cells) skip(name, c, '준비.json을 다시 읽지 못했다(게시 폴더 없음)'); continue; }
    const r = withPrepLocks(files, () => writeOne(name, cells), { waitMs: lockWaitMs, staleMs: lockStaleMs });
    if (!r.locked) {
      const why = r.error instanceof LockBusyError ? `${r.error.message} — 쓰지 않았다(다음 편성에서 다시 본다)` : `준비.json을 잠그지 못했다(${r.error.code || String(r.error.message).split('\n')[0].slice(0, 80)})`;
      for (const c of cells) skip(name, c, why);
    }
  }
  return { written, skipped };
}

// ── 보이기 ─────────────────────────────────────────────────────────────────────────────────────────
const WEEK = '일월화수목금토';
const dayLabel = (day) => `${day.slice(5)}(${WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()]})`;
const PLATFORM_NAME = { xiaohongshu: '샤오훙수', tiktok: '틱톡', youtube: '유튜브', instagram: '인스타그램', facebook: '페이스북', douyin: '더우인' };
function pieceRef(root, name) {
  const rel = path.relative(REPO, path.join(root, name));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : path.join(root, name);
}

function printPlan(plan, write, opts) {
  const { root } = plan._ctx;
  const log = (s = '') => console.log(s);
  log(`LAB 두 채널 편성 · ${plan.from}부터 ${plan.days}일 · ${opts.write ? '쓰기' : '미리보기(준비.json을 쓰지 않는다)'} · 지금 ${plan.now.slice(0, 16).replace('T', ' ')} 한국`);
  if (!plan.accounts.length) { log('대상 계정이 없다(원장에 LAB 두 채널 계정 없음)'); return; }
  for (const a of plan.accounts) {
    log(`\n${a.account} — ${PLATFORM_NAME[a.platform] || a.platform} · ${a.version || '판본 키 없음'} 판본 · ${a.timeZone} · 받을 수 있는 이야기 원본 ${a.candidates.length}편`);
    for (const c of plan.cells.filter((x) => x.account === a.account)) {
      const at = c.slot ? `${dayLabel(c.day)} ${c.slot}` : `${dayLabel(c.day)}      `;
      if (c.piece) log(`  ${at}  새로 ← ${c.piece}${c.음악층필요 ? ` (음악층 다시 잼 — ${c.음악층까닭})` : ''}`);
      else if (c.taken) log(`  ${at}  이미 찬 칸 · ${c.takenBy}`);
      else log(`  ${at}  빈 칸 · ${c.why}`);
    }
    const rej = plan.rejected[a.account] || [];
    if (rej.length) {
      const counts = {};
      for (const r of rej) counts[r.code] = (counts[r.code] || 0) + 1;
      log(`  후보에서 빠진 이야기 원본 ${rej.length}: ${countLine(counts)}`);
      const notReady = rej.filter((r) => r.code === 'version' || r.code === 'manuscript' || r.code === 'twinMissing');
      if (notReady.length) log(`    아직 못 드는 판본: ${notReady.slice(0, 6).map((r) => `${r.piece}(${r.why.slice(0, 80)})`).join(' · ')}${notReady.length > 6 ? ` 밖 ${notReady.length - 6}` : ''}`);
    }
  }
  const filled = plan.assigned.length;
  const taken = plan.cells.filter((c) => c.taken).length;
  const empty = plan.cells.length - filled - taken;
  log(`\n새로 채울 칸 ${filled} · 이미 찬 칸 ${taken} · 빈 칸 ${empty}`);
  const why = new Map();
  for (const c of plan.cells) if (!c.piece && !c.taken) why.set(c.whyCode, (why.get(c.whyCode) || 0) + 1);
  const WHY = { past: '지나간 시각', none: '후보 없음', closed: '열린 칸 없음', notStarted: '시작 날 미정', beforeStart: '시작 전' };
  if (why.size) log(`빈 칸 까닭: ${[...why].map(([k, n]) => `${WHY[k] || k} ${n}`).join(' · ')}`);
  if (plan.음악층필요.length) {
    log(`\n음악층을 다시 잴 편 ${plan.음악층필요.length}:`);
    for (const m of plan.음악층필요) log(`  node tools/음악층.js --편 ${pieceRef(root, m.piece)}   (${m.why})`);
  }
  if (plan.검사필요.length) {
    log(`\n판이 더해지면 올리기 전 검사를 다시 돌릴 편 ${plan.검사필요.length}:`);
    for (const n of plan.검사필요) log(`  node tools/올리기전검사.js ${pieceRef(root, n)}`);
  }
  if (write) {
    log(write.written.length ? `\n준비.json에 썼다: ${write.written.map((w) => `${w.piece} +${w.added}(${w.accounts.join(', ')})`).join(' · ')}` : '\n더한 판 없음');
    if (write.skipped.length) log(`쓰기 직전에 건너뛴 판 ${write.skipped.length}: ${write.skipped.map((s) => `${s.piece} ${s.account} ${s.day}(${s.why})`).join(' · ')}`);
  } else if (filled) log('\n미리보기다 — 준비.json에 넣으려면 같은 명령에 --쓰기를 붙인다.');
}

function main(argv = process.argv.slice(2)) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) {
    if (e instanceof UsageError) { console.error(e.message); console.error(USAGE); return 2; }
    throw e;
  }
  let plan;
  let write = null;
  try {
    plan = planTwoChannel({ root: opts.root, ledger: opts.ledger, from: opts.from, days: opts.days, now: opts.now, accounts: opts.accounts });
    if (opts.write) write = writeTwoChannel(plan);
  } catch (e) {
    if (e instanceof UsageError) { console.error(e.message); console.error(USAGE); return 2; }
    console.error(`두 채널 편성 실패: ${String(e && e.message || e).split('\n')[0]}`);
    return 1;
  }
  if (opts.json) console.log(JSON.stringify({ mode: opts.write ? '쓰기' : '미리보기', ...plan, ...(write ? { write } : {}) }, null, 2));
  else printPlan(plan, write, opts);
  return 0;
}

module.exports = {
  parseArgs, loadTargetAccounts, planTwoChannel, writeTwoChannel, slotTimeOn, plateFor, musicLayerNeed, storyGroups, livePlates,
  isTarget, main, UsageError, LINE, DEFAULT_ROOT,
};

if (require.main === module) process.exitCode = main();
