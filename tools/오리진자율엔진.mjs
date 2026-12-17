#!/usr/bin/env node
// 오리진 자율 엔진(ORIGIN v3, 2026-12-10) — 마스터 설계 7-3절 · 7-5절.
//
// 세 자율 사이클을 결정론으로 발의하고, 헌장의 상한과 승인 경계를 코드로 강제한다. 워커를 직접 띄우지 않고 「들여보낼 일」만 판정해 남긴다.
//   DEPT_UPGRADE           부서 약점(내부 지연 · 에스컬레이션 집계)을 겨냥한 업그레이드 장
//   D14_REACTION_FOLLOWUP  배포 14일 뒤 반응 — 방문 ≥ 60 · 전환율 < 5%면 D14_DEPRECATE(청소), 확장 · 수정 판정이면 후속 장
//   SYSTEM_SELF_OPTIMIZE   비성역 도구 자가 최적화 — KST 하루 1건 하드 캡
// 무인 빌드는 KST 하루 5건 하드 캡이다(동시 착수에도 원장 잠금 안에서 센다 — Runaway Spawn 방지).
//
// 격리: 고객 원문 테이블을 조회하는 경로가 아예 없다. 지표는 get_origin_sanitized_task_metrics 집계 RPC 어댑터 하나로만 받고,
//   회원 버킷은 distinct 회원 < 10이면 클라이언트에서 한 번 더 버린다(k-익명 이중 드롭). 원문 · 식별 칸이 섞인 줄도 버린다.
// 헌장: 크기 「큼」 · 신규 유료 계약 · 성역 변경 · 실사용자 데이터 외부 신규 호스트 전송은 APPROVAL_REQUIRED(approval_bundle_sha256 봉인)로 멈추고,
//   오너 브리핑은 KST 하루 3건까지만 올린다(넘으면 다음 날로 미룸 — 실행은 어느 쪽이든 하지 않는다).
// 원복 스위치: SYNK_AGENT_LOOP_V1=off 또는 SYNK_ORIGIN_AUTONOMY_V3=off → { mode: 'manual_paused' } (발의 · 승격 즉시 중단).
//
//   node tools/오리진자율엔진.mjs 돌리기 [--입력 <json>] [--드라이런] [--json]
//   node tools/오리진자율엔진.mjs 상태 [--json]
//   --입력 JSON: { metrics?: RPC 결과, reactions?: [...], cards?: [판 발의], comprehension?: { <발의 key>: 점수 }, departments?: [...] }
import 성과 from './lib/오리진성과.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { acquireWarmWorktree, releaseWarmWorktree } from './lib/따뜻한사본풀.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDeadline, formatKstDate, KST_OFFSET_MS, readJsonSafeSync, sha256Hex, stripUtf8Bom, writeFileAtomicSync } from './lib/cortex-common.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const bridgeMod = await import(pathToFileURL(path.join(REPO, 'packages', 'origin-kernel', 'src', 'board-bridge.mjs')).href);

export const DAILY_BUILD_CAP = 5;
export const DAILY_SELF_OPTIMIZE_CAP = 1;
export const DAILY_OWNER_BRIEFING_CAP = 3;
export const K_ANON_MIN = 10;
export const D14_MS = 성과.기준.관찰일수 * 24 * 3600_000;
export const COMPREHENSION_THRESHOLD = 0.85;
export const SANITIZED_RPC = 'get_origin_sanitized_task_metrics';
export const CYCLES = Object.freeze(['DEPT_UPGRADE', 'D14_REACTION_FOLLOWUP', 'SYSTEM_SELF_OPTIMIZE']);
export const DEPARTMENTS = Object.freeze(['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT']);

/** 원복 스위치. */
export function autonomyMode(env = process.env) {
  const off = (v) => String(v ?? '').trim().toLowerCase() === 'off';
  return off(env.SYNK_AGENT_LOOP_V1) || off(env.SYNK_ORIGIN_AUTONOMY_V3) ? 'manual_paused' : 'autonomous';
}

export const kstDay = (ms = Date.now()) => formatKstDate(new Date(ms).getTime());
// 06시와 18시의 빈 발의를 구분하고 같은 반일 재실행은 기존 UUID를 유지한다.
export const kstCycleSlot = now => new Date(new Date(now).getTime() + KST_OFFSET_MS).getUTCHours() < 12 ? 'am' : 'pm';

// ── 원장(하루 상한) ──

function emptyLedger() { return { schema: 'synk-origin-autonomy-ledger/v1', days: {} }; }

/** once면 다른 날짜에 이미 적힌 같은 key도 중복으로 본다(GE12 · GE13). 상한에 밀린 오너 브리핑은 owner_briefing_deferred에 남겨 다음에 먼저 올린다. */
const booked = (ledger, day, kind, key, once) => !!key && (((ledger.days[day] || {})[kind] || []).includes(key) || (once && Object.values(ledger.days).some((x) => (x[kind] || []).includes(key))));
function reserveIn(ledger, day, kind, cap, key, once = false, spec = null) {
  const d = (ledger.days[day] ||= {});
  const used = (d[kind] ||= []);
  if (booked(ledger, day, kind, key, once)) return { ok: true, used: used.length, already: true };
  if (used.length >= cap) {
    if (!key || kind !== 'owner_briefing' || (d.owner_briefing_deferred || []).includes(key)) return { ok: false, used: used.length };
    (d.owner_briefing_deferred ||= []).push(key);
    // GC8 — 다음 날 새 카드가 없어도 이월 발의를 다시 올릴 수 있게 정제된 스펙을 함께 남긴다
    if (typeof spec === 'string') (d.owner_briefing_deferred_spec ||= []).push(spec);
    return { ok: false, used: used.length, deferred: true };
  }
  used.push(key || `#${used.length + 1}`);
  return { ok: true, used: used.length };
}

/**
 * 여러 상한을 한꺼번에(전부 또는 전무) 예약한다 — 하나라도 넘으면 아무것도 기록하지 않는다.
 * items: [{ kind, cap, key }]. 돌려줌 { ok, already, results, failedKind, ledger }.
 */
function reserveManyIn(ledger, day, items) {
  // GC7 — 어느 버킷에든 이미 잡힌 작업이면 나머지 버킷을 새로 차감하지 않고 중복으로 돌려준다
  if (items.some((it) => booked(ledger, day, it.kind, it.key, it.once))) return { ok: true, already: true, results: [], ledger };
  const draft = JSON.parse(JSON.stringify(ledger));
  const results = [];
  for (const it of items) {
    const r = reserveIn(draft, day, it.kind, it.cap, it.key, it.once);
    results.push({ kind: it.kind, ...r });
    if (!r.ok) return { ok: false, failedKind: it.kind, results, ledger };
  }
  return { ok: true, already: results.every((r) => r.already), results, ledger: draft };
}

/** 메모리 원장(시험 · 드라이런). */
export function createMemoryStore(seed = null) {
  let ledger = seed ? JSON.parse(JSON.stringify(seed)) : emptyLedger();
  return {
    reserve: (dayOrFn, kind, cap, key, { once = false, spec = null } = {}) => { const day = typeof dayOrFn === 'function' ? dayOrFn() : dayOrFn; return { ...reserveIn(ledger, day, kind, cap, key, once, spec), day }; },
    reserveMany: (dayOrFn, items) => { const day = typeof dayOrFn === 'function' ? dayOrFn() : dayOrFn; const r = reserveManyIn(ledger, day, items); ledger = r.ledger; return { ok: r.ok, already: r.already, results: r.results, failedKind: r.failedKind, day }; },
    count: (day, kind) => ((ledger.days[day] || {})[kind] || []).length,
    snapshot: () => JSON.parse(JSON.stringify(ledger)),
  };
}

const corruptLedger = (file, why) => Object.assign(new Error(`CORRUPT_AUTONOMY_LEDGER: ${file} — ${why}(손상 파일은 그대로 두었다)`), { code: 'CORRUPT_AUTONOMY_LEDGER', file });

/** 잠금 파일 원문을 시각 · 토큰으로 푼다. 첫 줄이 시각(옛 꼴 `String(Date.now())`도 그대로 읽힌다), 둘째 줄이 보유자 토큰. */
function parseLock(raw) {
  const [first = '', second = ''] = String(raw).split(/\r?\n/);
  const t = Number(first.trim());
  return { t: Number.isFinite(t) && t > 0 ? t : null, token: second.trim() || null };
}
/**
 * GA16 — 잠금 시각. 돌려줌 { t, raw } · 사라졌으면 { gone: true } · 읽을 수 없거나(EACCES · EPERM · EBUSY …) 방금 만들어져 비어 있으면 null(기다린다).
 */
function lockTimeOf(f, staleMs) {
  let st, raw;
  try { st = fs.statSync(f); raw = fs.readFileSync(f, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? { gone: true } : null; }
  const { t } = parseLock(raw);
  if (t !== null) return { t, raw };
  // 비어 있거나 시각을 못 읽으면 mtime — 단 만든 지 얼마 안 된 빈 잠금은 쓰는 중일 수 있어 기다린다
  if (Date.now() - st.mtimeMs <= Math.min(staleMs, 5000)) return null;
  return { t: st.mtimeMs, raw };
}
/**
 * GE23 · GA70 — 오래된 잠금 회수. 남의 잠금을 잠깐이라도 옮기지 않는다: 회수 전용 배타 가드 `<lock>.reap`('wx')를 쥔 한 회수자만
 * 잠금을 다시 읽어 여전히 낡았고 앞서 읽은 원문과 같을 때만 지운다. 돌려줌: 곧바로 다시 시도할지(사라졌거나 지웠으면 true).
 */
/** GC11 — 회수와 원장 교체(rename)를 직렬화하는 배타 디렉터리 가드. 못 쥐면 { busy: true }. */
// GA13 · GA31 — 가드는 만든 쪽이 소유 표식(owner.json)을 넣는다. 오래된 가드도 소유 표식 하나만 든 가드만 치우고, 표식 없는 빈 폴더 · 내용물이 든 폴더는 남의 것으로 두고 건드리지 않는다
const GUARD_OWNER = 'owner.json', GUARD_KIND = 'synk-origin-reap-guard/v1';
const guardOwner = (g) => { try { const j = readJsonSafeSync(path.join(g, GUARD_OWNER)); return j && j.kind === GUARD_KIND && typeof j.token === 'string' ? j.token : null; } catch { return null; } };
const dropGuard = (g, token = null) => {
  let names;
  try { names = fs.readdirSync(g); } catch { return false; }
  const owner = guardOwner(g);
  if (names.length !== 1 || names[0] !== GUARD_OWNER || owner === null || (token !== null && owner !== token)) return false;
  try { fs.unlinkSync(path.join(g, GUARD_OWNER)); fs.rmdirSync(g); return true; } catch { return false; /* 이미 없다 · 그사이 남이 채웠다 */ }
};
function withReapGuard(lockFile, staleMs, fn, waitMs = 0) {
  const g = `${lockFile}.reap.d`;
  const deadline = createDeadline(waitMs);
  const token = `${process.pid}-${crypto.randomUUID()}`;
  for (;;) {
    try { fs.mkdirSync(g); break; } catch (e) {
      if (!e || e.code !== 'EEXIST') return { busy: true };
      try { if (Date.now() - fs.statSync(g).mtimeMs > staleMs && dropGuard(g)) continue; } catch { /* 이미 없다 */ }
      if (deadline.expired()) return { busy: true };
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  try { fs.writeFileSync(path.join(g, GUARD_OWNER), JSON.stringify({ kind: GUARD_KIND, token, pid: process.pid, t: Date.now() }), { flag: 'wx' }); } catch { try { fs.rmdirSync(g); } catch { /* 남김 */ } return { busy: true }; }
  try { return { value: fn() }; } finally { dropGuard(g, token); }
}
const { resolveTargetRealRel } = await import(pathToFileURL(path.join(HERE, '기술흡수관문.mjs')).href);
const { OS잠금 } = (await import('node:module')).createRequire(import.meta.url)('./lib/OS잠금.js');
function withOsLock(file, waitMs, fn) {
  const h = OS잠금(`${file}.oslock.sqlite`, { 기다림ms: Math.max(200, Math.min(waitMs, 5000)) });
  if (h.busy) return { busy: true };
  try { return { value: fn() }; } finally { h.풀기(); }
}
export function reclaimStaleLock(lockFile, staleMs, lockWaitMs = 10_000) {
  const seen = lockTimeOf(lockFile, staleMs);
  if (!seen) return false;
  if (seen.gone) return true;
  if (Date.now() - seen.t <= staleMs) return false;
  const r = withReapGuard(lockFile, staleMs, () => withOsLock(lockFile.replace(/\.lock$/, ''), lockWaitMs, () => reclaimGuarded(lockFile, staleMs, seen)));
  return r.busy || r.value.busy ? false : r.value.value;
}
function reclaimGuarded(lockFile, staleMs, seen) {
  const reap = `${lockFile}.reap`;
  let raw;
  try { raw = fs.readFileSync(lockFile, 'utf8'); } catch (e) { return !!(e && e.code === 'ENOENT'); }
  if (raw !== seen.raw) return false;
  const again = lockTimeOf(lockFile, staleMs);
  if (!again || again.gone) return !!(again && again.gone);
  if (Date.now() - again.t <= staleMs) return false;
  // GE10 — 지우지 않고 고유 이름으로 옮긴 뒤 여전히 그 만료 잠금인지 확인한다. 새 보유자 것이면 되돌리고 물러난다
  const aside = `${reap}.${process.pid}.${Date.now()}`;
  try { fs.renameSync(lockFile, aside); } catch (e) { return !!(e && e.code === 'ENOENT'); }
  let moved = null;
  try { moved = fs.readFileSync(aside, 'utf8'); } catch { /* 못 읽으면 남의 것으로 본다 */ }
  // 되돌릴 자리를 또 다른 보유자가 쥐었으면, 옮겨진 잠금의 주인은 쓰기 직전 assertHeld에서 멈춘다
  if (moved !== seen.raw) { try { fs.linkSync(aside, lockFile); } catch { /* 이미 새 보유자 */ } }
  fs.rmSync(aside, { force: true });
  return moved === seen.raw;
}
const lockTokenNow = (lockFile) => { try { return parseLock(fs.readFileSync(lockFile, 'utf8')).token; } catch { return null; } };

/** 파일 원장 — 'wx' 잠금 파일 안에서 읽고-더하고-원자 쓰기(동시 착수 레이스에도 상한을 넘지 않는다). */
export function createFileStore(file, { lockWaitMs = 10_000, staleMs = 60_000 } = {}) {
  const lockFile = `${file}.lock`;
  // 파일이 없을 때(ENOENT)만 빈 원장이다. 파싱 실패 · 모양 틀림은 CORRUPT_AUTONOMY_LEDGER, EPERM · EBUSY 등은 그대로 던진다(Fail-Closed — 당일 상한을 0으로 되돌리지 않는다).
  const readText = () => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; } };
  let seenText = null;
  const read = () => {
    const text = readText();
    if (text === null) return emptyLedger();
    let j;
    try { j = JSON.parse(stripUtf8Bom(text)); } catch (e) { throw corruptLedger(file, `JSON 파싱 실패: ${e.message}`); }
    if (!j || typeof j !== 'object' || !j.days || typeof j.days !== 'object' || Array.isArray(j.days)) throw corruptLedger(file, 'days 칸이 없다');
    // GE22 — 날짜 칸은 plain object, 카운터 버킷은 문자열 배열이어야 한다
    for (const [d, v] of Object.entries(j.days)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw corruptLedger(file, `days.${d}가 객체가 아니다`);
      for (const [k, b] of Object.entries(v)) if (!Array.isArray(b) || b.some((x) => typeof x !== 'string')) throw corruptLedger(file, `days.${d}.${k}가 문자열 배열이 아니다`);
    }
    return j;
  };
  let held = null;
  let heldSince = 0;
  // GE10 — 토큰이 내 것이어도 만료(회수 가능 시각)에 가까우면 쓰지 않는다
  const assertHeld = () => {
    if (!held || lockTokenNow(lockFile) !== held || Date.now() - heldSince > staleMs * 0.8) throw Object.assign(new Error(`AUTONOMY_LEDGER_LOCK_LOST: ${lockFile}`), { code: 'AUTONOMY_LEDGER_LOCK_LOST' });
  };
  const write = (ledger) => {
    const next = JSON.stringify(ledger, null, 1) + '\n';
    writeFileAtomicSync(file, next, {
      mode: 0o666,
      commit(rename) {
        const g = withReapGuard(lockFile, staleMs, () => withOsLock(file, lockWaitMs, () => {
          assertHeld();
          if (readText() !== seenText) return false;
          rename();
          seenText = next;
          return true;
        }), Math.max(50, staleMs * 0.1));
        if (g.busy || g.value.busy || !g.value.value) {
          throw Object.assign(new Error(`AUTONOMY_LEDGER_LOCK_LOST: ${lockFile}`), { code: 'AUTONOMY_LEDGER_LOCK_LOST' });
        }
      },
    });
  };
  const withLock = (fn) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const deadline = createDeadline(lockWaitMs);
    // GA70 — 고유 토큰을 시각 다음 줄에 적는다(첫 줄은 시각이라 옛 꼴과 호환)
    const token = `${process.pid}-${crypto.randomUUID()}`;
    for (;;) {
      try { const fd = fs.openSync(lockFile, 'wx'); try { heldSince = Date.now(); fs.writeSync(fd, `${heldSince}\n${token}`); } finally { fs.closeSync(fd); } break; } catch (e) {
        if (e.code !== 'EEXIST' && e.code !== 'EPERM') throw e; // EPERM — Windows 삭제 대기 중인 잠금
        if (reclaimStaleLock(lockFile, staleMs, lockWaitMs)) continue;
        if (deadline.expired()) throw Object.assign(new Error('AUTONOMY_LEDGER_LOCK_BUSY'), { code: 'AUTONOMY_LEDGER_LOCK_BUSY' });
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
    held = token;
    try { assertHeld(); seenText = readText(); return fn(); } finally {
      held = null;
      // 내 토큰일 때만 지운다 — 그사이 회수 · 재획득된 남의 잠금은 건드리지 않는다
      if (lockTokenNow(lockFile) === token) fs.rmSync(lockFile, { force: true });
    }
  };
  const dayOf = (dayOrFn) => (typeof dayOrFn === 'function' ? dayOrFn() : dayOrFn);
  return {
    // GA71 — 날짜는 잠금을 쥔 뒤 안에서 정한다(잠금 대기 중 자정이 넘어가도 실제 기록한 날짜를 함께 돌려준다)
    reserve: (dayOrFn, kind, cap, key, { once = false, spec = null } = {}) => withLock(() => {
      const day = dayOf(dayOrFn);
      const ledger = read();
      const r = reserveIn(ledger, day, kind, cap, key, once, spec);
      if ((r.ok && !r.already) || r.deferred) write(ledger);
      return { ...r, day };
    }),
    // 검사와 예약을 잠금 하나 안에서 원자적으로 — 자가 최적화(build + self_optimize)가 동시에 들어와도 둘 다 들어가지 않는다
    reserveMany: (dayOrFn, items) => withLock(() => {
      const day = dayOf(dayOrFn);
      const r = reserveManyIn(read(), day, items);
      if (r.ok && !r.already) write(r.ledger);
      return { ok: r.ok, already: r.already, results: r.results, failedKind: r.failedKind, day };
    }),
    count: (day, kind) => ((read().days[day] || {})[kind] || []).length,
    snapshot: () => read(),
  };
}

// ── 고객 원문 무접근 지표 ──

const RAW_FIELD = /(^|_)(synk_user_id|user_id|member_id|account_id|author_id|session_id|email|phone|raw|text|content|message|prompt|원문|대화|메모)($|_)/i;
// GE19 — memberId · synkUserId · rawText · phoneNumber 같은 카멜케이스 키도 뱀 표기로 풀어 같은 규칙에 건다
const snakeKey = (k) => String(k).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
// GE8 — 밑줄 · 글자에 붙은 번호(sms_010-…)와 국제 번호(+82 10-…)도 잡는다(숫자 경계만 본다)
const PII_VALUE = /[^\s@/\\]+@[^\s@/\\]+\.[^\s@/\\]+|(?<!\d)(?:\+?82[-\s.]?0?1|01)[016789][-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)|(?<!\d)(?:02|0[3-6][1-5]|070|050\d)[-\s.]\d{3,4}[-\s.]\d{4}(?!\d)/;
// GA21 · GA44 — 국내 대표번호는 15xx · 16xx · 18xx 전체(1522-1234 · 15881234 · 1661-1234 · 1800-1234)
// GD7 — 괄호 표기 전화번호
const PII_KR = /(?<!\d)1(?:5|6|8)\d{2}[-\s.]?\d{4}(?!\d)|(?<!\d)(?:02\d{7,8}|0(?:[3-6][1-5]|70|80|50\d)\d{7,8})(?!\d)|\((?:0(?:2|[3-6][1-5]|70|80|50\d)|01[016789])\)[-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/;

const isScalar = (v) => v === undefined || v === null || ['string', 'number', 'boolean'].includes(typeof v);
/** 행 전체(중첩 객체 · 배열 포함)에서 원문 · 식별 칸 이름이나 이메일 · 전화번호 꼴 문자열 값이 있는가. 고정 코드만 돌려준다. */
function rawOrPii(v, depth = 0) {
  if (depth > 20) return 'too_deep';
  if (typeof v === 'string') return PII_VALUE.test(v) || PII_KR.test(v) ? 'pii_value' : null;
  if (!v || typeof v !== 'object') return null;
  if (Array.isArray(v)) { for (const x of v) { const r = rawOrPii(x, depth + 1); if (r) return r; } return null; }
  for (const [k, x] of Object.entries(v)) {
    if (RAW_FIELD.test(k) || RAW_FIELD.test(snakeKey(k))) return 'raw_field';
    const r = rawOrPii(x, depth + 1);
    if (r) return r;
  }
  return null;
}

// GA67 — 집계 행 허용 칸(화이트리스트). 이 밖의 칸(customerId · uid …)이 하나라도 있으면 행 전체를 버린다
export const ALLOWED_INTERNAL_METRIC_KEYS = Object.freeze(new Set(['business_unit', 'task_signature', 'execution_layer', 'sample_count', 'escalated_count', 'p95_latency_ms', 'p50_latency_ms', 'error_count', 'success_count', 'cost_usd', 'window_hours', 'bucket_start', 'metric_date']));
export const ALLOWED_MEMBER_METRIC_KEYS = Object.freeze(new Set(['business_unit', 'task_signature', 'execution_layer', 'metric_key', 'metric_name', 'cohort_bucket', 'distinct_user_count', 'sample_count', 'event_count', 'conversion_count', 'escalated_count', 'value_sum', 'value_mean', 'p95_latency_ms', 'window_hours', 'bucket_start', 'metric_date']));

/**
 * 집계 RPC 결과를 한 번 더 거른다 — 회원 버킷 k < 10 · 원문 · 식별 칸(중첩 포함) · 이메일 같은 값이 섞인 줄은 버린다.
 * 버린 까닭(dropped.why)에는 원래 값을 절대 적지 않고 고정 코드만 남긴다.
 */
export function sanitizeMetrics(payload) {
  const dropped = [];
  const clean = (row, kind) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) { dropped.push({ kind, why: 'not_object' }); return false; }
    const bad = rawOrPii(row);
    if (bad) { dropped.push({ kind, why: bad }); return false; }
    const allowed = kind === 'member' ? ALLOWED_MEMBER_METRIC_KEYS : ALLOWED_INTERNAL_METRIC_KEYS;
    if (Object.keys(row).some((k) => !allowed.has(k))) { dropped.push({ kind, why: 'unknown_metric_field' }); return false; }
    // GE7 — 허용 칸의 값은 원시 스칼라뿐이다(중첩 객체 · 배열로 식별자를 싣지 못하게)
    if (!Object.values(row).every(isScalar)) { dropped.push({ kind, why: 'non_scalar_metric_value' }); return false; }
    return true;
  };
  const internal = (Array.isArray(payload && payload.internal_ops_metrics) ? payload.internal_ops_metrics : []).filter((r) => clean(r, 'internal'));
  const member = (Array.isArray(payload && payload.member_k_anon_metrics) ? payload.member_k_anon_metrics : []).filter((r) => {
    if (!clean(r, 'member')) return false;
    // 숫자 꼴이 아닌 값(문자열 등)은 RPC 계약 밖이라 버린다(Fail-Closed)
    const k = r.distinct_user_count;
    if (typeof k !== 'number' || !Number.isInteger(k)) { dropped.push({ kind: 'member', why: 'k_anon_invalid_type' }); return false; }
    if (k < K_ANON_MIN) { dropped.push({ kind: 'member', why: 'k_anon_below_10' }); return false; }
    return true;
  });
  return { internal, member, dropped };
}

/** 지표 어댑터 — 허용된 집계 RPC 하나만 부른다. rpc(name, args) → Promise<payload>. */
export function createSanitizedMetricsAdapter({ rpc }) {
  if (typeof rpc !== 'function') throw new Error('rpc 함수가 없다');
  return Object.freeze({
    rpcName: SANITIZED_RPC,
    async fetch(hours = 24) {
      const h = Math.max(1, Math.min(720, Math.trunc(Number(hours) || 24)));
      return sanitizeMetrics(await rpc(SANITIZED_RPC, { p_window_hours: h }));
    },
  });
}

// ── 헌장 ──

// JSON 직렬화와 같은 규칙 — 객체의 undefined 칸은 빼고, 배열의 undefined는 null
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** 저장 뒤 덧붙는 런타임 칸 — 지문에서 언제나 뺀다(저장된 결정으로 다시 계산해도 같은 지문). */
export const RUNTIME_FIELDS = Object.freeze(['status', 'approval_bundle_sha256', 'approvalReasons', 'executed', 'comprehension_preflight_score', 'reason', 'ledger_key']);

/** 승인 묶음 지문 — 발의의 정규 JSON(키 정렬 · undefined 제외) SHA-256. 승인 뒤 설계 · 범위 바꿔치기를 막는다. 멱등이다. */
export function approvalBundleSha256(proposal) {
  const rest = {};
  for (const [k, v] of Object.entries(proposal || {})) if (!RUNTIME_FIELDS.includes(k) && v !== undefined) rest[k] = v;
  return sha256Hex(canonical(rest));
}

/** 승인이 필요한 발의인가. */
// GC5 — 위험 플래그는 false · 빠짐(null · undefined)만 꺼짐이다. "true" · 1 같은 값은 켜짐(Fail-Closed)
const riskOn = (v) => v !== undefined && v !== null && v !== false;
// C4 — 소 · 중형 허용 목록 밖(빠짐 · 큼 · XL · 대 …)은 모두 대형 · 미확인
export const SMALL_SIZES = Object.freeze(['작음', 'small', '중간', 'medium']);
export function charterReasons(p) {
  const r = [];
  if (!SMALL_SIZES.includes(p.size)) r.push('크기: 큼 또는 미확인');
  if (riskOn(p.newPaidContract) || riskOn(p.requiresPaidContract)) r.push('신규 유료 계약');
  if (riskOn(p.touchesSanctuary)) r.push('성역 변경');
  if (riskOn(p.sendsUserDataExternal)) r.push('실사용자 데이터 외부 신규 호스트 전송');
  if (p.unverifiedScope) r.push('원 카드 범위 미확인(승인 필요)');
  return r;
}

// ── 세 사이클 발의 ──

// GE14 — key에는 날짜를 넣지 않는다. 발의 날짜와 예약 날짜가 자정에 갈려도 같은 작업은 같은 key라 당일 원장에서 중복으로 잡힌다
const keyOf = (...parts) => sha256Hex(parts.join('|')).slice(0, 16);

/** DEPT_UPGRADE — 부서별 내부 지표에서 에스컬레이션 비율 ≥ 20% 또는 P95 > 목표인 작업을 겨냥. */
export function planDeptUpgrade({ metrics, departments = DEPARTMENTS, p95TargetMs = 2000 }) {
  const out = [];
  for (const row of (metrics && metrics.internal) || []) {
    const dept = String(row.business_unit || '').toUpperCase();
    if (!departments.includes(dept)) continue;
    const n = Number(row.sample_count) || 0;
    if (n < 20) continue;
    const esc = Number(row.escalated_count) || 0;
    const p95 = Number(row.p95_latency_ms) || 0;
    const escHigh = esc * 5 >= n; // ≥ 20%
    const slow = p95 > p95TargetMs;
    if (!escHigh && !slow) continue;
    out.push({
      cycle: 'DEPT_UPGRADE', dept, signature: String(row.task_signature || ''), size: escHigh && slow ? '중간' : '작음',
      title: `${dept} ${row.task_signature} ${escHigh ? `에스컬레이션 ${Math.round((esc / n) * 100)}%` : ''}${escHigh && slow ? ' · ' : ''}${slow ? `P95 ${p95}ms` : ''} 줄이기`.trim(),
      key: keyOf('DEPT_UPGRADE', dept, row.task_signature),
    });
  }
  return out;
}

const D14_RISK_FLAGS = ['touchesSanctuary', 'requiresPaidContract', 'newPaidContract', 'sendsUserDataExternal'];
const SIZE_RANK = { 중간: 2, medium: 2, 작음: 1, small: 1 };
/** GC4 — 유한한 양수 배포 시각(deployedAtMs 우선, 아니면 Date.parse(deployedAt) > 0). 없으면 null. */
const deployedAtOf = (r) => {
  if (typeof r.deployedAtMs === 'number' && Number.isFinite(r.deployedAtMs) && r.deployedAtMs > 0) return r.deployedAtMs;
  const t = typeof r.deployedAt === 'string' && r.deployedAt.trim() ? Date.parse(r.deployedAt) : NaN;
  return Number.isFinite(t) && t > 0 ? t : null;
};

/** 원 카드 찾기 — Map · 배열(cardId · id · key, 맞는 것 모두) · { [cardId]: card } 객체. */
function findOriginalCards(originalCards, cardId) {
  if (!originalCards || !cardId) return [];
  let found = [];
  if (originalCards instanceof Map) found = [originalCards.get(cardId)];
  else if (Array.isArray(originalCards)) found = originalCards.filter((c) => c && canonCardId(c) === cardId);
  else if (Object.hasOwn(originalCards, cardId)) found = [originalCards[cardId]];
  return found.filter((c) => c && typeof c === 'object');
}

/**
 * GE1 ~ GE4 — 후속 카드의 헌장 칸을 원 카드와 합친다. 어느 쪽도 위험을 지우지 못한다: 위험 플래그는 OR, 파일은 합집합, 크기는 큰 쪽.
 * 파일 범위도 위험 표시도 없으면 unverifiedScope: true(승인 대기).
 */
/** GA16 · GA33 — 정본 카드 ID 하나(cardId → id → key). 원본 조회 · 발의 · 제목 · 예약 키가 모두 이 값을 쓴다. */
const canonCardId = (c) => String(c.cardId ?? c.id ?? c.key ?? '').trim();
// GA14 · GA29 — 투영한 카드 → 투영 전 입력 객체. 같은 입력 객체를 originalCards로 다시 준 자기 참조만 뺀다
const SOURCE = new WeakMap();
const depIds = (c) => [['at', deployedAtOf(c)], ['rel', c.releaseId], ['com', c.deployedCommit]].filter(([k, v]) => (k === 'at' ? v !== null : typeof v === 'string' && !!v.trim())).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]);
const deployedMark = (c) => c.deployed === true || [c.deployedCommit, c.releaseId].some((v) => typeof v === 'string' && !!v.trim());
/**
 * r3 GA15 · GA28 — 카드 자체의 뜻으로 「배포 완료 원본 스냅샷」과 「D14 후속 평가 · 조치 카드」를 가른다(originalCards 인자 유무와 무관).
 * 후속 표식(cardRole: 'followup' · d14Action · outcome · followupOf · evaluationRequest)이 있으면 언제나 후속 카드다.
 * D14 카드는 원본 표식(cardRole: 'original' · status: 'DEPLOYED' · deployed: true · deployedCommit)이 있을 때만 원본이다 —
 * 대조용 참조값(releaseId · deployedAt)만 든 D14 카드는 후속 카드로 대기열에 남는다. D14 밖 카드는 배포 표식이나 배포 시각이 있으면 원본이다.
 */
const D14_FOLLOWUP_FIELDS = ['d14Action', 'outcome', 'followupOf', 'evaluationRequest'];
const isFollowupCard = (c) => c.cardRole === 'followup' || D14_FOLLOWUP_FIELDS.some((k) => c[k] !== undefined && c[k] !== null);
export function isDeployedOriginalCard(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c) || isFollowupCard(c)) return false;
  if (c.cardRole === 'original') return true;
  if (isD14(c)) return c.status === 'DEPLOYED' || c.deployed === true || (typeof c.deployedCommit === 'string' && !!c.deployedCommit.trim());
  return c.status === 'DEPLOYED' || deployedMark(c) || deployedAtOf(c) !== null;
}
/** 원본 목록(배열 · Map · { [cardId]: card })을 배열로 편다. 키로만 이어진 카드는 그 키를 cardId로 붙인 사본을 쓴다. */
const originalList = (o) => {
  if (o == null) return [];
  const entries = o instanceof Map ? [...o.entries()] : Array.isArray(o) ? o.map((c) => [null, c]) : typeof o === 'object' ? Object.entries(o) : [];
  return entries.filter(([, c]) => c && typeof c === 'object').map(([k, c]) => (k === null || canonCardId(c) === String(k) ? c : { ...c, cardId: String(k) }));
};
function mergeD14Scope(card, originalCards, repo = REPO) {
  const src = SOURCE.get(card) ?? card, self = new Set([canonical(card), canonical(src)]);
  // GA8 — 객체 동일성에 더해 직렬화해도 남는 원본 자격을 본다: D14 밖 카드, 또는 배포 완료 표식이 있는 D14. 접수 카드와 같은 내용의 사본(JSON 왕복)은 원본이 아니다
  const origs = originalCards == null ? [] : findOriginalCards(originalCards, canonCardId(card))
    .filter((c) => c !== card && c !== src && (!isD14(c) || deployedMark(c)) && !self.has(canonical(c)))
    // GD1 · GA22 — 배포 식별자가 양쪽에 있으면 같은 배포의 원본만. 원본에 식별자가 있으면 같은 종류(releaseId끼리 · 배포 시각끼리 · 커밋끼리)가
    // 최소 하나 실제로 일치해야 하고(종류가 다른 식별자끼리 같은 배포로 추정하지 않는다) 명시된 같은 종류는 하나도 어긋나지 않아야 한다
    .filter((c) => { const mine = depIds(src), theirs = depIds(c); if (!theirs.length) return true;
      const same = mine.filter(([k, v]) => { const o = theirs.find(([x]) => x === k); return o && o[1] === v; });
      return same.length > 0 && mine.every(([k, v]) => { const o = theirs.find(([x]) => x === k); return !o || o[1] === v; }); });
  const all = [card, ...origs];
  const out = {};
  for (const k of D14_RISK_FLAGS) if (all.some((c) => c[k] !== undefined)) out[k] = all.some((c) => riskOn(c[k]));
  // GC3 — 경로 꼴 시그니처가 성역이면 성역 접촉
  if (all.some((c) => sanctuaryTouched(c, bridgeMod, repo))) out.touchesSanctuary = true;
  // GC12 — 동결 원 카드의 범주를 물려받아 filterFrozen이 후속 발의도 거른다
  const frozen = bridgeMod.filterFrozen(all).dropped[0];
  for (const k of ['category', 'kind', '범주']) { const v = all.map((c) => c[k]).find((x) => x !== undefined && x !== null); if (v !== undefined) out[k] = v; }
  if (frozen) out.category = 'frozen_drop';
  for (const k of ['targetFiles', 'newFiles']) {
    const given = all.map((c) => c[k]).filter((v) => v !== undefined);
    const bad = given.find((v) => !Array.isArray(v)); // 모양이 틀린 범위는 그대로 남겨 성역 판정이 막게 한다
    if (given.length) out[k] = bad !== undefined ? bad : [...new Set(given.flat())];
  }
  const sig = all.map((c) => c.signature).find((v) => typeof v === 'string' && v.trim());
  if (sig !== undefined) out.signature = sig;
  // GA19 · GA43 — 반응 · 원본 전체의 signature를 빠짐없이 모아 승인 범위에 봉인한다(첫 값만 남기면 원본의 경로형 signature가 빠진다)
  const sigs = [...new Set(all.flatMap((c) => [c.signature, ...(Array.isArray(c.signatures) ? c.signatures : [])]).filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()))].sort();
  if (sigs.length) out.signatures = sigs;
  const sizes = [...all.map((c) => c.size).filter((s) => s !== undefined && s !== null), ...origs.filter((c) => c.size === undefined || c.size === null).map(() => '미확인')];
  const size = sizes.some((s) => typeof s !== 'string' || !Object.hasOwn(SIZE_RANK, s)) ? '큼' : sizes.sort((a, b) => SIZE_RANK[b] - SIZE_RANK[a])[0];
  if (size) out.size = size;
  const hasTargets = [out.targetFiles, out.newFiles].flat().some((f) => typeof f === 'string' && f.trim());
  // GC1 — 원 카드가 없으면 위험 속성을 확인할 수 없다(반응에 범위가 적혀 있어도 승인 대기)
  // D1 — 범위 미상 원 카드가 하나라도 있으면 승인 대기
  const ownScope = (c) => [c.targetFiles, c.newFiles].some((v) => pathList(v) && v.length > 0) || [c.signature, ...(Array.isArray(c.signatures) ? c.signatures : [])].some(looksLikePath) || D14_RISK_FLAGS.some((k) => riskOn(c[k]));
  if (!origs.length || origs.some((c) => !ownScope(c)) || all.some((c) => c.unverifiedScope) || (!hasTargets && !D14_RISK_FLAGS.some((k) => out[k]))) out.unverifiedScope = true;
  return out;
}

/**
 * D14_REACTION_FOLLOWUP — 배포 14일이 지난 장만. 웹에서 폐기로 판정하고 유입과 집계 조건까지 확인한 경우에만 종료 검토.
 * GA68 · GE20 — 언제나 originalCards의 원 카드와 범위 · 위험 칸을 합쳐(mergeD14Scope) 후속 카드도 헌장(APPROVAL_REQUIRED)을 탄다.
 */
export function planD14Followup({ reactions, originalCards = null, now = Date.now(), repo = REPO }) {
  const out = [], unique = new Map();
  if (!Number.isFinite(now)) return out;
  for (const r of Array.isArray(reactions) ? reactions : []) {
    if (!r || typeof r !== 'object') continue;
    const id = canonCardId(r);
    if (id) unique.set(id, unique.has(id) ? null : r);
  }
  const counted = v => Number.isSafeInteger(v) && v >= 0;
  const g = 성과.기준;
  for (const [cardId, r] of unique) {
    if (!r || !['폐기', '확장', '수정'].includes(r.verdict)) continue;
    const deployed = deployedAtOf(r);
    if (deployed === null || now - deployed < D14_MS) continue;
    const visits = r.visits ?? null, conv = r.conversions ?? null;
    // 범위 확인용 옛 수동 수정안은 집계가 전혀 없을 수 있다. 일부만 있거나 잘못된 수치는 쓰지 않는다.
    if (r.verdict !== '수정' || 'visits' in r || 'conversions' in r || 'measuredDays' in r) {
      if (!counted(visits) || !counted(conv) || visits < g.최소방문
        || !counted(r.measuredDays) || r.measuredDays > g.관찰일수
        || (g.관찰일수 - r.measuredDays) / g.관찰일수 > g.결측한도) continue;
      if (conv / visits < g.수정하한전환율 && visits < g.폐기최소방문) continue;
      if (r.verdict === '확장' && (conv / visits < g.확장전환율 || conv < g.최소핵심행동)) continue;
    }
    if (r.verdict === '폐기' && (visits < g.폐기최소방문 || conv / visits >= g.수정하한전환율
      || !counted(r.activeDays) || r.activeDays < g.폐기주소일수)) continue;
    const base = { cycle: 'D14_REACTION_FOLLOWUP', cardId, dept: String(r.dept || 'ALL').toUpperCase(), size: '작음', visits, conversions: conv, deployedAtMs: deployed, ...mergeD14Scope(r, originalCards, repo) };
    // GE13 — 같은 장 · 같은 배포 · 같은 행동이면 실행일이 달라도 같은 key
    const key = (act) => keyOf('D14', cardId, deployed, act);
    if (r.verdict === '확장') out.push({ ...base, action: 'D14_EXPAND', title: `${base.cardId} 심화 후속`, key: key('EXPAND') });
    else if (r.verdict === '수정') out.push({ ...base, action: 'D14_FIX', title: `${base.cardId} 병목 교정`, key: key('FIX') });
    else if (r.verdict === '폐기') out.push({ ...base, action: 'D14_DEPRECATE', title: `${base.cardId} 실험 종료 검토`, key: key('DEPRECATE') });
  }
  return out;
}

/** SYSTEM_SELF_OPTIMIZE — 내부 지표 가운데 가장 느린(에스컬레이션 동률이면 이름순) 작업 하나. */
export function planSelfOptimize({ metrics }) {
  const rows = ((metrics && metrics.internal) || []).filter((r) => Number(r.sample_count) >= 20 && Number.isFinite(r.p95_latency_ms) && r.p95_latency_ms > 0);
  if (!rows.length) return [];
  const worst = [...rows].sort((a, b) => (Number(b.p95_latency_ms) || 0) - (Number(a.p95_latency_ms) || 0)
    || (Number(b.escalated_count) || 0) - (Number(a.escalated_count) || 0) || String(a.task_signature).localeCompare(String(b.task_signature)))[0];
  return [{
    // 성역 여부를 고정하지 않는다 — 회차가 대상 경로 · 시그니처를 성역 판정에 다시 건다
    cycle: 'SYSTEM_SELF_OPTIMIZE', dept: 'ALL', signature: String(worst.task_signature || ''), size: '작음',
    title: `${worst.task_signature} 결정론 코드 증류 · 지연 P95 ${worst.p95_latency_ms}ms 줄이기`, key: keyOf('SELF_OPT', worst.task_signature),
  }];
}

/**
 * 한 회차. comprehension(proposal) → 0~1 점수(이해도검문 결과). 없으면 0으로 보아 들여보내지 않는다(Fail-Closed).
 * 돌려줌: { mode, day, decisions: [{ ...발의, status, … }], caps, dropped }.
 */
const looksLikePath = (s) => typeof s === 'string' && /[\\/]|\.[A-Za-z0-9]{1,6}$/.test(s.trim());

/** 이해도 점수 — 유한한 number이고 0~1 안일 때만 점수다(true · '0.9' · 2는 점수가 아니다). */
export function validComprehension(raw) {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : null;
}

/** GE21 — 카드 스펙 지문(대상 · 새 파일 · 요약 · 제목 포함). 이해도 점수 맵은 이 지문이 같을 때만 점수를 인정한다. */
export function cardSpecSha256(p, repo = REPO) {
  return sha256Hex(canonical({
    cycle: p.cycle, key: p.key, cardId: p.cardId ?? null, title: p.title ?? null, summary: p.summary ?? null, targetFiles: p.targetFiles ?? null, newFiles: p.newFiles ?? null,
    // GA69 — 같은 key · 제목 · 대상이라도 행동 · 부서 · 크기 · 시그니처 · 검증 명령이 다르면 다른 스펙이다
    action: p.action ?? null, dept: p.dept ?? null, size: p.size ?? null, signature: p.signature ?? null, verificationCommands: p.verificationCommands ?? null,
    requiredSymbols: p.requiredSymbols ?? null, forbiddenPatterns: p.forbiddenPatterns ?? null,
    // GD3
    signatures: Array.isArray(p.signatures) ? [...p.signatures].sort() : p.signatures ?? null, resolved: scopePaths(p).map((f) => resolveTargetRealRel(f, repo).realRel),
  }));
}

const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); } return v; };
/** GE6 — 검문 함수에 넘기는 깊은 동결 복제본(검문이 발의를 고쳐 승인 관문을 비켜 가지 못하게). */
const deepFreezeClone = (v) => deepFreeze(structuredClone(v));

// GE9 — 바깥 카드에서 옮기는 칸. 이 밖의 칸(member_id · message …)은 발의 · 결정 로그로 복사하지 않는다
const CARD_LISTS = ['targetFiles', 'newFiles', 'verificationCommands', 'requiredSymbols', 'forbiddenPatterns', 'signatures'];
const CARD_KEYS = ['cycle', 'action', 'cardId', 'id', 'dept', 'title', 'summary', 'size', 'key', 'signature', 'category', 'kind', '범주', ...D14_RISK_FLAGS, 'unverifiedScope', 'visits', 'conversions', 'deployedAt', 'deployedAtMs', ...CARD_LISTS];
/** 허용 칸만 옮긴 카드. 값 모양이 틀리면 null. */
function projectCard(c, lenient = false) {
  const out = {};
  for (const k of CARD_KEYS) {
    let v = c[k];
    if (v === undefined) continue;
    if (k === 'targetFiles' || k === 'newFiles') { if (!pathList(v)) { if (lenient !== true) return null; out[k] = []; out.touchesSanctuary = true; out.unverifiedScope = true; continue; } } // C3
    else if (CARD_LISTS.includes(k)) {
      // D2 · GD2 — 목록 칸은 배열, signatures는 문자열 배열만
      if (!Array.isArray(v) || (k === 'signatures' && !pathList(v))) { if (lenient !== true) return null; out.touchesSanctuary = true; out.unverifiedScope = true; continue; }
      v = v.map((x) => (x && typeof x === 'object' ? Object.fromEntries(['cmd', 'expect', 'file', 'name'].filter((n) => x[n] !== undefined).map((n) => [n, x[n]])) : x));
      if (!v.every((x) => isScalar(x) || Object.values(x).every(isScalar))) { if (lenient !== true) return null; continue; }
    } else if (!isScalar(v)) { if (lenient !== true) return null; continue; }
    out[k] = v;
  }
  SOURCE.set(out, c);
  return out;
}
const pathList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '');
function isD14(c) { return c.cycle === 'D14_REACTION_FOLLOWUP' || String(c.action ?? '').startsWith('D14_'); }

/** 발의가 성역을 건드리는가 — 카드가 적은 touchesSanctuary: false는 믿지 않고 대상 · 새 파일 · (경로 꼴) 시그니처를 다시 본다. */
export function sanctuaryTouched(p, bridge, repo = REPO) {
  if (riskOn(p.touchesSanctuary)) return true;
  const lists = [p.targetFiles, p.newFiles];
  if (lists.some((x) => x !== undefined && !pathList(x))) return true; // 모양이 틀리면 검사할 수 없다 — 성역으로 본다
  // GA28 — 공유 해석기로 실제 경로를 본다(풀 수 없거나 저장소 밖이면 성역으로 본다)
  return scopePaths(p).some((f) => { if (bridge.isSanctuaryPath(f, { repoRoot: repo })) return true; const r = resolveTargetRealRel(f, repo); return !r.ok || bridge.isSanctuaryPath(r.realRel, { repoRoot: repo }); });
}
const scopePaths = (p) => [...(pathList(p.targetFiles) ? p.targetFiles : []), ...(pathList(p.newFiles) ? p.newFiles : []),
  ...[...new Set([p.signature, ...(Array.isArray(p.signatures) ? p.signatures : [])])].filter(looksLikePath)];

/** 기본 원장 — 여러 작업본이 같은 하루 상한을 쓰도록 공용 .git(--git-common-dir) 안에 둔다. 못 찾으면 ~/SYNK_보안/오리진. */
export function ledgerPath(repo = REPO, env = process.env) {
  if (env && env.SYNK_ORIGIN_AUTONOMY_LEDGER) return path.resolve(env.SYNK_ORIGIN_AUTONOMY_LEDGER);
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo, encoding: 'utf8', windowsHide: true, timeout: 15_000 });
  const common = r && r.status === 0 ? String(r.stdout || '').trim() : '';
  if (common) return path.join(path.resolve(repo, common), 'synk-origin', '자율엔진_원장.json');
  // GE24 — Git 저장소 안인데 공용 .git을 못 찾으면 홈 폴더의 따로 노는 원장으로 빠지지 않고 멈춘다
  for (let d = path.resolve(repo); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) throw Object.assign(new Error(`AUTONOMY_LEDGER_GIT_UNAVAILABLE: ${repo}에서 git rev-parse --git-common-dir 실패`), { code: 'AUTONOMY_LEDGER_GIT_UNAVAILABLE' });
    if (path.dirname(d) === d) break;
  }
  return path.join(os.homedir(), 'SYNK_보안', '오리진', '자율엔진_원장.json');
}

// 실제 판정은 고정한 커밋 위에서 한다. 원장과 사전 검사 직후의 재확인은 항상 원본 기준이다.
export async function runAutonomyCycle(options = {}) {
  const { repo = REPO, env = process.env, useWarmPool, poolDir } = options;
  // 저장소를 지정하지 않고 원장만 주입한 순수 판정은 작업본을 만들지 않는다.
  const isolated = options.isolatedWorktree ?? Boolean(options.repo || poolDir || useWarmPool === true || (!options.store && !options.ledgerFile));
  if (!isolated || autonomyMode(env) === 'manual_paused' || !fs.existsSync(path.join(repo, '.git'))) return decideCycle(options);
  // 공용 원장을 찾지 못하면 무거운 사본을 준비하기 전에 기존 원장 오류로 멈춘다.
  const ledgerFile = options.store || options.ledgerFile ? options.ledgerFile : ledgerPath(repo, env);
  const lease = acquireWarmWorktree({ repoRoot: repo, poolDir, env, useWarmPool, lightSparse: false, reconnectNodeModules: false, targetCommit: 'HEAD', fetchRemote: null, holderId: 'origin-' + process.pid });
  try {
    return await decideCycle({ ...options, ledgerFile }, lease.slotDir);
  } finally {
    try { releaseWarmWorktree(lease, { reset: false }); }
    catch (err) { console.warn(`판정 사본 반납 실패 (${lease.slotDir}) ${err.message}`); }
  }
}

async function decideCycle({ env = process.env, now: nowIn = Date.now(), store = null, ledgerFile = null, metricsAdapter = null, metrics = null, reactions = [], comprehension = null, departments = DEPARTMENTS, cards = [], originalCards = null, repo = REPO } = {}, workDir = repo) {
  const mode = autonomyMode(env);
  // GE25 — 예약 날짜는 비동기 조회 · 이해도 검사가 끝난 뒤 잠금 직전 시각으로 다시 계산한다(고정 숫자 now는 경과 벽시계를 더한다)
  const t0 = Date.now();
  const nowAt = () => (typeof nowIn === 'function' ? nowIn() : nowIn + (Date.now() - t0));
  const now = nowAt();
  const day = kstDay(now);
  // store를 생략하면 매번 빈 메모리 원장이 아니라 기본 영속 파일 원장을 쓴다(시험은 store · ledgerFile을 주입한다)
  if (!store) store = createFileStore(ledgerFile || ledgerPath(repo, env));
  if (mode === 'manual_paused') return { mode, day, decisions: [], caps: capsOf(store, day), dropped: [] };
  const m = metricsAdapter ? await metricsAdapter.fetch(24) : sanitizeMetrics(metrics || {});
  // cards: 판 · 본질 시안에서 넘어온 발의(크기 · 대상 파일이 적힌 장) — 같은 헌장과 상한을 거친다
  const dropped = [];
  // r3 GA15 · GA28 — cards 안의 배포 완료 원본 스냅샷은 originalCards를 주든 말든 같은 뜻(isDeployedOriginalCard)으로 가려 원본 대조 풀에만 둔다.
  // 대조 원본은 명시한 originalCards와 cards 안 원본 스냅샷의 합집합이다
  const snapshots = (cards || []).filter((c) => isDeployedOriginalCard(c));
  const originals = originalCards == null ? snapshots : [...originalList(originalCards), ...snapshots.filter((c) => !originalList(originalCards).includes(c))];
  const origPool = new Set(snapshots), genKey = new WeakSet();
  // GC4 — 바깥 D14 카드도 유효한 배포 시각과 14일 경과를 확인한다
  const d14Due = (c) => !isD14(c) || (deployedAtOf(c) !== null && now - deployedAtOf(c) >= D14_MS) || (dropped.push({ kind: 'card', why: 'd14_not_due' }), false);
  // GA25 — 배포 완료 원본 스냅샷(cards 안의 배포 표식 카드)은 D14라도 원본 대조 풀에만 두고 새 발의로 다시 받지 않는다(자기 자신만 원본으로 삼아 슬롯을 쓰지 않게)
  const outside = (cards || []).filter((c) => c && CYCLES.includes(c.cycle) && !origPool.has(c)).map(projectCard).filter((c) => c || (dropped.push({ kind: 'card', why: 'invalid_card_field' }), false)).filter(d14Due)
    .map((c) => { const o = { ...c, ...(isD14(c) ? { ...(canonCardId(c) ? { cardId: canonCardId(c) } : {}), ...mergeD14Scope(c, originals, repo) } : {}), key: c.key || keyOf(c.cycle, c.cardId || '', c.action || '', c.dept || '', c.title || '') }; if (!c.key) genKey.add(o); return o; });
  // GC8 · GA17 · GA42 — 아직 브리핑되지 않은 이월 발의는 저장된 복원 스펙으로만 되살린다(원래 예약 키 그대로). 스펙 없이 키만 남은 옛 이월 건은
  // 가짜 카드로 슬롯을 쓰거나 브리핑 완료로 찍지 않고 owner_briefing_deferred에 그대로 두어, 원본 카드가 다시 들어오면 이월 순위로 올린다
  const snap = store.snapshot ? store.snapshot().days : {};
  const briefed = new Set(Object.values(snap).flatMap((v) => v.owner_briefing || []));
  const carried = new Map();
  // GA10 · CA1 — 이월 스펙은 아직 브리핑되지 않은 기록이다. 복원에만 쓰고 브리핑 완료 증거로는 쓰지 않는다
  const str = (v) => (typeof v === 'string' ? v : null);
  for (const v of Object.values(snap)) for (const raw of v.owner_briefing_deferred_spec || []) {
    try {
      const j = JSON.parse(raw); const c = j && projectCard(j.p || {}, true);
      if (!c || typeof j.ledgerKey !== 'string' || typeof j.briefKey !== 'string') continue;
      // GA23 — 엔진이 만든 키였다고 명시 저장된(keyGenerated: true) 이월 건만 키 개인정보 검사에서 뺀다(옛 원장 · 외부 키는 다시 검사)
      if (!briefed.has(j.briefKey)) carried.set(c, { ledgerKey: j.ledgerKey, briefKey: j.briefKey, legacyBriefKeyV2: str(j.legacyBriefKeyV2), legacyBriefKeyV1: str(j.legacyBriefKeyV1), keyGenerated: j.keyGenerated === true });
    } catch { /* 깨진 줄은 건너뛴다 */ }
  }
  const dept = planDeptUpgrade({ metrics: m, departments });
  const selfOpt = store.count(day, 'self_optimize') < DAILY_SELF_OPTIMIZE_CAP ? planSelfOptimize({ metrics: m }) : [];
  const planned = new Set([...dept, ...selfOpt]);
  // 로그에 남을 발의 칸에 이메일 · 전화번호 · 원문 칸이 있으면 값 없이 고정 코드만 남기고 버린다(GE9)
  const d14 = planD14Followup({ reactions, originalCards: originals, now, repo });
  // GD6 — 엔진이 만든 해시 키만 키 검사에서 뺀다
  for (const p of [...[...carried].filter(([, v]) => v.keyGenerated).map(([k]) => k), ...dept, ...d14, ...selfOpt]) genKey.add(p);
  let proposals = [...carried.keys(), ...dept, ...d14, ...outside, ...selfOpt].filter((p) => {
    const bad = rawOrPii(genKey.has(p) ? { ...p, key: '' } : p);
    if (bad) dropped.push({ kind: 'card', why: bad });
    return !bad;
  });
  // 동결 범주(장기 하드웨어) 제외
  const bridge = bridgeMod;
  const frozen = bridge.filterFrozen(proposals);
  proposals = frozen.kept;
  const decisions = [];
  // GA71 · GA10 — 예약 날짜는 원장 잠금 안에서 정하고, 실제 기록된 마지막 날짜로 반환 day · caps를 맞춘다
  const dayFn = () => kstDay(nowAt());
  let lastBookedDay = null;
  // GE12 — 앞서 상한에 밀린 브리핑을 먼저 본다(오래 밀린 차례대로, 그 밖은 발의 순서 그대로)
  const deferred = [...new Set(Object.entries(snap).sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([, v]) => v.owner_briefing_deferred || []))];
  const seenBrief = new Set();
  const sha16 = (o) => approvalBundleSha256(o).slice(0, 16);
  // GC9 — 브리핑 키에 위험 플래그 · 범위 지문을 넣는다(범위가 넓어지면 새 브리핑). A3 · GA18 · GA30 — 직전 판 꼴(signature · resolved 이전) 지문도 함께 계산한다
  // GA19 · GA43 — 모든 경로형 signature와 실제 해석 경로까지 봉인한다. GA9 — 직전 판(V2: signature · resolved, signatures 없음) 지문도 계산한다
  const scopesOf = (p, resolved) => {
    const v1 = { size: p.size ?? null, targetFiles: p.targetFiles ?? null, newFiles: p.newFiles ?? null, unverifiedScope: p.unverifiedScope ?? null };
    for (const k of D14_RISK_FLAGS) v1[k] = p[k] ?? null;
    const v2 = { ...v1, signature: p.signature ?? null, resolved };
    return { v1, v2, cur: { ...v2, signatures: p.signatures ?? null } };
  };
  const briefKeysOf = (ledgerKey, p, resolved) => { const s = scopesOf(p, resolved); return { briefKey: `${ledgerKey}:${sha16(s.cur)}`, legacyBriefKeyV2: `${ledgerKey}:${sha16(s.v2)}`, legacyBriefKeyV1: `${ledgerKey}:${sha16(s.v1)}` }; };
  // 실제 경로가 입력 표기와 같은 범위인가(링크 · 별칭이 없다)
  const sameScopeOf = (p0, resolved) => scopePaths(p0).every((f, i) => resolved[i] === path.posix.normalize(bridge.normalizeRepoPath(f)));
  const entries = proposals.map((p0) => {
    // GD4 — 해석한 실제 경로를 승인 지문 · 브리핑 키에 봉인
    const resolved = scopePaths(p0).map((f) => resolveTargetRealRel(f, workDir).realRel);
    // GA10 — 해석한 실제 경로(링크 뒤 파일명)도 결정 로그에 남기 전에 개인정보 검사를 한다
    const badScope = rawOrPii(resolved);
    if (badScope) { dropped.push({ kind: 'card', why: badScope }); return null; }
    const p = { ...p0, touchesSanctuary: sanctuaryTouched(p0, bridge, workDir) || (workDir !== repo && sanctuaryTouched(p0, bridge, repo)), resolvedScope: resolved };
    for (const k of D14_RISK_FLAGS) if (p[k] !== undefined) p[k] = riskOn(p[k]); // GC5
    const spec = approvalBundleSha256(p);
    // GA11 · CA5 — 예약 키의 스펙 지문은 resolvedScope를 넣기 전 원래 꼴(baseSpec)로 계산해 옛 원장의 완료 기록 · 이월 순위와 이어지게 한다.
    // 실제 경로는 브리핑 키(scopeV2 · 현재 꼴)에 봉인되어 있어 링크 대상이 바뀌면 여전히 새 브리핑(재승인)이다
    const baseSpec = approvalBundleSha256({ ...p, resolvedScope: undefined });
    const sameScope = sameScopeOf(p0, resolved);
    const followup = isD14(p);
    const at = deployedAtOf(p);
    // 예약 키 — D14는 장 · 배포 · 행동(GE13), 지표가 낸 발의는 부서 · 시그니처(제목의 수치가 바뀌어도 같은 작업), 바깥 카드는 key + 스펙 지문
    const cr = carried.get(p0);
    const keyFor = (sp) => (followup && p.cardId && p.action ? `D14:${p.cardId}:${at ?? ''}:${String(p.action).replace(/^D14_/, '')}`
      : `${p.cycle}:${p.key}${planned.has(p0) ? '' : `:${sp.slice(0, 16)}`}`);
    const ledgerKey = cr ? cr.ledgerKey : keyFor(baseSpec);
    const fresh = briefKeysOf(ledgerKey, p, resolved);
    const briefKey = cr?.briefKey ?? fresh.briefKey;
    const legacyBriefKeyV2 = cr?.legacyBriefKeyV2 ?? fresh.legacyBriefKeyV2;
    const legacyBriefKeyV1 = cr?.legacyBriefKeyV1 ?? fresh.legacyBriefKeyV1;
    // resolvedScope를 지문에 넣었던 판의 키도 같은 범위(실제 경로 봉인)의 호환 키로 본다
    const specKey = cr ? null : keyFor(spec), compatKeys = specKey && specKey !== ledgerKey ? [briefKeysOf(specKey, p, resolved).briefKey] : [];
    // A2 · A3 — 이월 원장에 정본 · 직전 판 · 원시 키 중 하나로 있으면 그 이월 순위를 이어받는다
    const idx = [briefKey, legacyBriefKeyV2, legacyBriefKeyV1, ledgerKey, ...compatKeys].map((k) => deferred.indexOf(k)).filter((i) => i >= 0);
    return { p, p0, resolved, spec, followup, ledgerKey, briefKey, legacyBriefKeyV2, legacyBriefKeyV1, compatKeys, sameScope, rank: idx.length ? Math.min(...idx) : deferred.length, carried: !!cr, oldFormat: !!cr && (cr.legacyBriefKeyV2 === null || cr.legacyBriefKeyV1 === null) };
  }).filter(Boolean);
  // 직전 판 지문은 경로형 signature · 실제 경로 별칭이 없는 카드에서만 같은 범위를 뜻한다
  const v1Same = (p) => ![p.signature, ...(Array.isArray(p.signatures) ? p.signatures : [])].some(looksLikePath)
    && [...(pathList(p.targetFiles) ? p.targetFiles : []), ...(pathList(p.newFiles) ? p.newFiles : [])].every((f) => resolveTargetRealRel(f, repo).realRel === path.posix.normalize(bridge.normalizeRepoPath(f)));
  // GA9 — V2 지문은 signature 밖의 경로형 signatures가 없는 카드에서만 같은 범위를 뜻한다
  const v2Same = (p) => (Array.isArray(p.signatures) ? p.signatures : []).every((s) => !looksLikePath(s) || String(s).trim() === String(p.signature ?? '').trim());
  // GA10 · CA1 — 완료 증거는 실제 슬롯을 받은 브리핑 키(정본 · V2 · V1)뿐이다. 접미 지문 없는 옛 원시 키는 D14 후속이 아닌 고정 카드에만 중복으로 본다
  // GD9 — 옛 키 호환은 과거 원장의 완료 건에만
  const pastBriefed = new Set(briefed);
  // GA11 — 원시 예약 키는 실제 경로를 봉인하지 않으므로 링크 · 별칭이 없는 카드에서만 같은 범위다
  const alreadyBriefed = (e) => briefed.has(e.briefKey) || e.compatKeys.some((k) => briefed.has(k)) || (pastBriefed.has(e.legacyBriefKeyV2) && v2Same(e.p)) || (pastBriefed.has(e.legacyBriefKeyV1) && v1Same(e.p))
    || (pastBriefed.has(e.ledgerKey) && !e.followup && e.sameScope);
  // A2 · GA11 · GD8 — 현재 형식 이월 건은 briefKey로만, 옛 형식은 범위가 같은 옛 키로 대체
  const liveCur = new Set(entries.filter((e) => !e.carried).map((e) => e.briefKey));
  // GA24 — 옛 형식 이월 건은 옛 키가 같고 정규화한 경로형 signature 집합까지 같을 때만 오늘 카드와 같은 범위다
  const sigSet = (p) => canonical([...new Set([p.signature, ...(Array.isArray(p.signatures) ? p.signatures : [])].filter(looksLikePath).map((s) => path.posix.normalize(bridge.normalizeRepoPath(s))))].sort());
  const liveOld = new Map();
  for (const e of entries.filter((x) => !x.carried)) for (const k of [...(v2Same(e.p) ? [e.legacyBriefKeyV2] : []), ...(v1Same(e.p) ? [e.legacyBriefKeyV1] : [])]) (liveOld.get(k) ?? liveOld.set(k, new Set()).get(k)).add(sigSet(e.p));
  const queue = entries.filter((e) => !e.carried || !(liveCur.has(e.briefKey) || (e.oldFormat && !!liveOld.get(e.briefKey)?.has(sigSet(e.p)))))
    .sort((a, b) => a.rank - b.rank).filter((q) => !charterReasons(q.p).length || (!seenBrief.has(q.briefKey) && seenBrief.add(q.briefKey)));
  for (const e of queue) {
    const { p, p0, resolved, spec, followup, ledgerKey, briefKey, legacyBriefKeyV2, legacyBriefKeyV1 } = e;
    const reasons = charterReasons(p);
    if (reasons.length) {
      if (alreadyBriefed(e)) { decisions.push({ ...p, status: 'DUPLICATE_REPLAY', approval_bundle_sha256: spec, approvalReasons: reasons, ledger_key: ledgerKey, executed: false }); continue; }
      const pc = projectCard(p, true);
      const b = store.reserve(dayFn, 'owner_briefing', DAILY_OWNER_BRIEFING_CAP, briefKey, { once: true, spec: pc ? JSON.stringify({ briefKey, ledgerKey, legacyBriefKeyV2, legacyBriefKeyV1, keyGenerated: genKey.has(p0), p: pc }) : null });
      if (b && typeof b.day === 'string') lastBookedDay = b.day;
      // A2 — 슬롯을 받은 즉시 같은 회차의 브리핑 집합에도 넣는다
      if (b.ok) briefed.add(briefKey);
      const status = b.already ? 'DUPLICATE_REPLAY' : b.ok ? 'APPROVAL_REQUIRED' : 'APPROVAL_REQUIRED_DEFERRED';
      decisions.push({ ...p, status, approval_bundle_sha256: spec, approvalReasons: reasons, ledger_key: ledgerKey, executed: false });
      continue;
    }
    const ent = comprehension && typeof comprehension === 'object' && typeof comprehension !== 'function' ? comprehension[p.key] : undefined;
    // 맵은 { score, specSha256 } 꼴이고 지문이 같을 때만 — key만 같은 다른 스펙에 옛 점수를 쓰지 않는다
    const raw = typeof comprehension === 'function' ? await comprehension(deepFreezeClone(p), { workDir }) : ent && typeof ent === 'object' && ent.specSha256 === cardSpecSha256(p, workDir) ? ent.score : undefined;
    const score = validComprehension(raw);
    if (score === null || !(score >= COMPREHENSION_THRESHOLD)) {
      decisions.push({ ...p, status: 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD', comprehension_preflight_score: score, ...(score === null && raw !== undefined && raw !== null ? { reason: 'INVALID_COMPREHENSION_SCORE' } : {}), executed: false });
      continue;
    }
    // GD5 — 예약 직전에 실제 경로 · 성역을 다시 본다
    const nowTouches = sanctuaryTouched(p0, bridge, repo), nowResolved = scopePaths(p0).map((f) => resolveTargetRealRel(f, repo).realRel);
    if (nowTouches !== p.touchesSanctuary || canonical(nowResolved) !== canonical(resolved)) {
      // GA12 — 바뀐 범위의 최신 스펙을 승인 대기(범위 미확인)로 이월 원장에 남겨 다음 회차 오너 브리핑에서 사라지지 않게 한다
      const badNow = rawOrPii(nowResolved);
      if (badNow) { dropped.push({ kind: 'card', why: badNow }); continue; }
      const p2 = { ...p, touchesSanctuary: nowTouches, resolvedScope: nowResolved, unverifiedScope: true };
      const k2 = briefKeysOf(ledgerKey, p2, nowResolved), pc2 = projectCard(p2, true);
      const b = pc2 ? store.reserve(dayFn, 'owner_briefing', 0, k2.briefKey, { once: true, spec: JSON.stringify({ ...k2, ledgerKey, keyGenerated: genKey.has(p0), p: pc2 }) }) : null;
      if (b && typeof b.day === 'string') lastBookedDay = b.day;
      decisions.push({ ...p2, status: 'APPROVAL_REQUIRED_DEFERRED', reason: 'SCOPE_CHANGED_DURING_PREFLIGHT', comprehension_preflight_score: score, ledger_key: ledgerKey, executed: false });
      continue;
    }
    const items = [{ kind: 'build', cap: DAILY_BUILD_CAP, key: ledgerKey, once: followup }];
    if (p.cycle === 'SYSTEM_SELF_OPTIMIZE') items.push({ kind: 'self_optimize', cap: DAILY_SELF_OPTIMIZE_CAP, key: ledgerKey, once: followup });
    const b = store.reserveMany(dayFn, items);
    if (b && typeof b.day === 'string') lastBookedDay = b.day;
    if (!b.ok) {
      decisions.push({ ...p, status: b.failedKind === 'self_optimize' ? 'DAILY_SELF_OPTIMIZE_CAP_REACHED' : 'DAILY_BUILD_CAP_REACHED', reason: 'CAP_EXCEEDED', ledger_key: ledgerKey, executed: false });
      continue;
    }
    if (b.already) { decisions.push({ ...p, status: 'DUPLICATE_REPLAY', comprehension_preflight_score: score, ledger_key: ledgerKey, executed: false }); continue; }
    decisions.push({ ...p, status: 'ADMITTED', comprehension_preflight_score: score, ledger_key: ledgerKey, executed: false });
  }
  const finalDay = lastBookedDay || kstDay(nowAt());
  return { mode, day: finalDay, decisions, caps: capsOf(store, finalDay), dropped: [...frozen.dropped.map((d) => ({ title: d.card.title, reason: d.reason })), ...dropped, ...m.dropped] };
}

function capsOf(store, day) {
  return {
    build: { used: store.count(day, 'build'), cap: DAILY_BUILD_CAP },
    selfOptimize: { used: store.count(day, 'self_optimize'), cap: DAILY_SELF_OPTIMIZE_CAP },
    ownerBriefing: { used: store.count(day, 'owner_briefing'), cap: DAILY_OWNER_BRIEFING_CAP },
  };
}

export async function main(argv, { log = console.log, env = process.env, now = Date.now(), repo = REPO, spoolDir } = {}) {
  const cmd = argv[0];
  const json = argv.includes('--json');
  const dry = argv.includes('--드라이런');
  const ii = argv.indexOf('--입력');
  if (cmd === '상태') {
    const store = createFileStore(ledgerPath(repo, env));
    const out = { mode: autonomyMode(env), day: kstDay(now), caps: capsOf(store, kstDay(now)) };
    log(json ? JSON.stringify(out) : `${out.mode} · ${out.day} · 빌드 ${out.caps.build.used}/${out.caps.build.cap} · 자가 최적화 ${out.caps.selfOptimize.used}/${out.caps.selfOptimize.cap} · 오너 브리핑 ${out.caps.ownerBriefing.used}/${out.caps.ownerBriefing.cap}`);
    return 0;
  }
  if (cmd !== '돌리기') { log('사용: node tools/오리진자율엔진.mjs 돌리기 [--입력 <json>] [--드라이런] [--json] · 상태 [--json]'); return 2; }
  if (ii >= 0 && (!argv[ii + 1] || argv[ii + 1].startsWith('--'))) { log('--입력 뒤에 파일이 없다'); return 2; }
  const input = ii >= 0 ? readJsonSafeSync(argv[ii + 1]) : {};
  const fileStore = createFileStore(ledgerPath(repo, env));
  const store = dry ? createMemoryStore(fileStore.snapshot()) : fileStore;
  const logDir = path.join(repo, '.tmp', '오리진', '자율엔진');
  if (!dry && autonomyMode(env) !== 'manual_paused') {
    // GE11 — 슬롯을 예약하기 전에 결정 로그를 쓸 수 있는지 본다(로그 실패로 슬롯만 소진되지 않게)
    fs.mkdirSync(logDir, { recursive: true });
    fs.closeSync(fs.openSync(path.join(logDir, `${kstDay(now)}.jsonl`), 'a'));
  }
  const r = await runAutonomyCycle({ env, now, store, isolatedWorktree: !dry, metrics: input.metrics || {}, reactions: input.reactions || [], comprehension: input.comprehension || null, departments: input.departments || DEPARTMENTS, cards: input.cards || [], originalCards: input.originalCards ?? null, repo });
  if (!dry && r.mode !== 'manual_paused') {
    fs.appendFileSync(path.join(logDir, `${r.day}.jsonl`), JSON.stringify({ t: new Date(now).toISOString(), ...r }) + '\n');
    try {
      const { default: capture } = await import('./lib/고유학습포집.js');
      const admittedCount = r.decisions.filter(d => d.status === 'ADMITTED').length;
      const approvalRequiredCount = r.decisions.filter(d => d.status === 'APPROVAL_REQUIRED' || d.status === 'APPROVAL_REQUIRED_DEFERRED').length;
      const route = approvalRequiredCount ? 'require_owner_approval' : admittedCount ? 'admit_autonomous' : 'idle_no_proposal';
      const slot = kstCycleSlot(now);
      const digest = sha256Hex(JSON.stringify(r.decisions.map(d => [d.cycle, d.status, d.ledger_key || ''])));
      capture.captureDecisionTrace({
        spoolDir, source: 'origin_autonomy_v3', businessUnit: 'CORE_OPS', taskSignature: 'motif.origin_autonomy.cycle',
        executionLayer: 'L0_CODE', provider: 'origin-v3-kernel',
        stateSnapshot: { day: r.day, totalDecisions: r.decisions.length, droppedCount: r.dropped.length },
        candidateActions: ['admit_autonomous', 'require_owner_approval', 'idle_no_proposal'],
        chosenAction: { route, admittedCount, approvalRequiredCount },
        seed: `motif:origin_autonomy:${r.day}:${slot}:${digest}`,
      });
      await capture.flushLearningCaptures();
    } catch { /* 결정 로그는 이미 기록했다. */ }
  }
  if (json) log(JSON.stringify(r));
  else {
    log(`${r.mode} · ${r.day} · 발의 ${r.decisions.length}건`);
    for (const d of r.decisions) log(`  ${d.status} · ${d.cycle} · ${d.title}`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
