// 자동화 전용 서버(tools/자동화서버, synk-auto-1) 공통 — Node 24 내장 모듈만 쓴다.
// 경로 · 꺼짐 · 비밀값 가리기 · 원자적 쓰기 · 잠금 · 실행 상태 · 얇은 리포 · 격리 작업 사본 · 대기 패치.
// 잠금과 원자적 쓰기는 tools/서버자동화/lib/공통.mjs(GPT 3차 검수 통과)와 같은 방식이다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const APP = path.resolve(HERE, '..');
export const REPO_URL = 'https://github.com/unmet23-lab/synk-appsscript.git';

/** 설정과 뿌리 경로. 시험은 SYNK_AUTO_ROOT · SYNK_AUTO_ETC로 임시 폴더를 준다. */
export function 경로(env = process.env) {
  const root = path.resolve(env.SYNK_AUTO_ROOT || '/srv/synk-auto');
  const etc = path.resolve(env.SYNK_AUTO_ETC || '/etc/synk-auto');
  const state = path.join(root, 'state');
  return {
    root, etc,
    secrets: path.join(etc, 'secrets'),
    repo: path.join(root, 'repo'),
    state,
    runs: path.join(state, 'runs'),
    history: path.join(state, 'history.jsonl'),
    pending: path.join(state, 'pending-patches.json'),
    data: path.join(root, 'data'),
    exports: path.join(root, 'exports'),
    work: path.join(root, 'work'),
    // systemd LoadCredential이 넘긴 자리. /etc/synk-auto/secrets는 직접 읽지 않는다.
    cred: env.CREDENTIALS_DIRECTORY || env.SYNK_AUTO_CRED_DIR || null,
  };
}

export function 목록읽기() {
  return JSON.parse(fs.readFileSync(path.join(APP, '목록.json'), 'utf8'));
}

// ---------- 꺼짐 ----------

/** off(사람이 끔) · off.install(설치 중)이 있으면 까닭을 준다. 없음(ENOENT)이 아닌 읽기 오류는 'etc-unreadable'로 막는다. */
export function 꺼짐(p = 경로()) {
  for (const name of ['off', 'off.install']) {
    try { fs.statSync(path.join(p.etc, name)); return name; } catch (e) {
      if (e && e.code === 'ENOENT') continue;
      return 'etc-unreadable';
    }
  }
  return null;
}

// ---------- 비밀값 가리기 ----------

const 가릴꼴 = [
  // 헤더 줄은 통째로 가린다 — `Cookie: a=1; sid=…`처럼 세미콜론 뒤 값이 남지 않게(GPT GB3).
  [/\b((?:set-)?cookie|authorization)\s*:\s*[^\r\n]+/gi, '$1: [가림]'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[개인키]'],
  [/\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g, '[텔레그램토큰]'],
  [/\bya29\.[A-Za-z0-9._-]{10,}/g, '[구글토큰]'],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, '[구글키]'],
  [/\b(?:sk|xai|rk)-[A-Za-z0-9_-]{10,}/g, '[API키]'],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/g, '[GitHub토큰]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[JWT]'],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [가림]'],
  [/("?(?:password|passwd|pass|secret|token|access_token|refresh_token|id_token|api[_-]?key|private_key|client_secret|authorization|cookie)"?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;}&]+)/gi, '$1[가림]'],
  [/([?&](?:token|key|access_token|password|sig|signature)=)[^&\s]+/gi, '$1[가림]'],
];

/** 글에서 비밀값 꼴을 가린다. 글이 아니면 글로 바꾼다. 길면 자른다(기본 4000자, 앞에서부터). */
export function 가리기(v, 길이 = 4000) {
  let s = typeof v === 'string' ? v : v instanceof Error ? (v.message || String(v)) : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
  for (const [꼴, 바꿀] of 가릴꼴) s = s.replace(꼴, 바꿀);
  return s.length > 길이 ? `${s.slice(0, 길이)}…(잘림)` : s;
}

/** 글의 끝 n자. 자르기 전에 반드시 전체 원문을 가린다(자른 경계에서 `password=`만 잘리고 값이 남지 않게, GPT GA9). */
export function 가린끝(v, n = 600) {
  const t = 가리기(v ?? '', Infinity).trim();
  return t.length > n ? t.slice(-n) : t;
}

const 비밀칸 = /^(password|passwd|secret|token|access_token|refresh_token|id_token|api[_-]?key|private_key|client_secret|authorization|cookie)$/i;

/** 값 안의 글을 모두 가린다(비밀 이름의 칸은 통째로). 깊이 6 · 배열 200개까지만 담는다. */
export function 깊이가리기(v, 깊이 = 0) {
  if (typeof v === 'string') return 가리기(v, 1000);
  if (v === null || typeof v !== 'object') return v;
  if (깊이 > 6) return '[깊음]';
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => 깊이가리기(x, 깊이 + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, 비밀칸.test(k) ? '[가림]' : 깊이가리기(x, 깊이 + 1)]));
}

// ---------- 파일 ----------

export function JSON읽기(file, 기본 = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return 기본; }
}

/** 같은 폴더의 새 임시 파일에 다 쓴 뒤 이름 바꾸기로 바꾼다(읽는 쪽이 반쯤 쓴 파일을 보지 않게). */
export function 원자쓰기(file, data, mode = 0o640) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o750 });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  const fd = fs.openSync(tmp, 'wx', mode);
  // 쓰다가 ENOSPC가 나도 반쯤 쓴 임시 파일을 남기지 않는다(GC8).
  try {
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (e) {
    if (e.syscall !== 'rename') throw e;
    // POSIX(서버)에서는 대체 쓰기를 하지 않는다 — sticky 폴더의 남의 심볼릭 링크를 따라 엉뚱한 파일을 덮을 수 있다(GPT GB2).
    // Windows만 이름 바꾸기가 EPERM · EACCES로 막히는 일(백신 · 색인기가 잠깐 쥠)이 있어, 그 자리가 보통 파일일 때만 다시 쓴다.
    if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(e.code)) throw e;
    let st;
    try { st = fs.lstatSync(file); } catch { throw e; }
    if (!st.isFile() || st.isSymbolicLink()) throw e;
    fs.writeFileSync(file, data);
  } finally { fs.rmSync(tmp, { force: true }); }
}

export function 원자JSON(file, value, mode = 0o640) {
  원자쓰기(file, JSON.stringify(value, null, 1) + '\n', mode);
}

const 오류 = (code, msg) => Object.assign(new Error(`${code}: ${msg}`), { code });

/**
 * 파일을 원자적으로 베낀다. 원본이 없으면 false.
 * 원본은 O_NOFOLLOW로 열고 열린 것이 보통 파일인지 fstat으로 본다 — 원본 자리에 심볼릭 링크를 두어
 * 이 작업 사용자만 읽을 수 있는 파일을 내보내기 폴더로 끌어내지 못하게 한다(GPT GB1). 링크 · 보통 파일 아님은 오류로 거절한다.
 */
export function 원자복사(src, dest, mode = 0o644) {
  let fd;
  try { fd = fs.openSync(src, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)); } catch (e) {
    if (e.code === 'ENOENT') return false;
    if (e.code === 'ELOOP') throw 오류('SOURCE_IS_SYMLINK', src);
    throw e;
  }
  let buf;
  try {
    if (!fs.fstatSync(fd).isFile()) throw 오류('SOURCE_NOT_FILE', src);
    // O_NOFOLLOW가 없는 플랫폼(Windows)은 lstat으로 한 번 더 막는다.
    if (!fs.constants.O_NOFOLLOW && fs.lstatSync(src).isSymbolicLink()) throw 오류('SOURCE_IS_SYMLINK', src);
    buf = fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
  원자쓰기(dest, buf, mode);
  return true;
}

/** JSONL 줄들(빈 줄 · 앞뒤 공백 뺌). 없으면(ENOENT만) []. 권한 오류 등은 던진다 — 빈 장부로 오인해 종전 줄을 날리지 않게(GPT GB8). */
export function 줄읽기(file) {
  let t;
  try { t = fs.readFileSync(file, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return []; throw e; }
  return t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

// ---------- 잠금 ----------

function 살아있나(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const 빈잠금유예ms = 5000;

function 잠금본(file) {
  let st;
  try { st = fs.statSync(file, { bigint: true }); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  let v = null;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { v = null; }
  return { v, ino: String(st.ino), dev: String(st.dev), mtimeMs: Number(st.mtimeMs) };
}

const 회수잠금낡음ms = 30_000;
const 링크못씀 = ['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EMLINK'];

/** 본문을 다 쓴 임시 파일을 linkSync(임시, target)로 한 번에 건다 → 잡았나. 링크를 못 쓰는 파일 시스템이면 wx로 만든다. */
function 링크로잡기(target, body) {
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const fd = fs.openSync(tmp, 'wx', 0o660);
  try {
    try { fs.writeFileSync(fd, body); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.linkSync(tmp, target);
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    if (!링크못씀.includes(e.code)) throw e;
    // 링크가 안 되는 곳: wx로 만들고 쓴다(빈 파일 틈은 아래 5초 유예가 막는다).
    try { fs.writeFileSync(target, body, { flag: 'wx', mode: 0o660 }); return true; } catch (e2) { if (e2.code === 'EEXIST') return false; throw e2; }
  } finally { fs.rmSync(tmp, { force: true }); }
}

/**
 * 회수 메타 잠금(<잠금>.reap)을 잡는다 → 풀기 함수 또는 null. 회수는 이 메타 잠금을 쥔 한 실행만 한다(GPT GB10).
 * 쥔 쪽은 몇 밀리초 안에 놓으므로, 30초 넘은 .reap은 회수 도중 죽은 실행이 남긴 것으로 보고 치운 뒤 한 번 더 잡아 본다.
 */
function 회수잠금(file) {
  const reap = `${file}.reap`;
  const token = `${process.pid}:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`;
  const body = JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token });
  let 잡음 = 링크로잡기(reap, body);
  if (!잡음) {
    let st = null;
    try { st = fs.lstatSync(reap, { bigint: true }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (st && Date.now() - Number(st.mtimeMs) > 회수잠금낡음ms) {
      // 낡은 .reap은 「내 고유 이름으로 옮기기」에 성공한 한 실행만 치운다(GPT GA6). 이름 바꾸기는 원자적이라 두 실행이 같은 낡은 .reap을
      // 보았어도 하나만 옮기고, 옮긴 것이 내가 본 그 파일(ino · dev)이 아니면(그새 새 .reap이 들어섰으면) 제자리로 돌려놓는다.
      const grave = 무덤이름(reap);
      let 옮김 = false;
      try { fs.renameSync(reap, grave); 옮김 = true; } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (옮김) {
        const moved = fs.lstatSync(grave, { bigint: true });
        if (moved.ino === st.ino && moved.dev === st.dev) fs.unlinkSync(grave);
        else 되돌리기(grave, reap);
      }
      잡음 = 링크로잡기(reap, body);
    } else if (!st) 잡음 = 링크로잡기(reap, body);
  }
  if (!잡음) return null;
  return () => { try { if (JSON읽기(reap, {})?.token === token) fs.unlinkSync(reap); } catch { /* 이미 치움 */ } };
}

/** 치울 파일을 옮겨 둘 이 실행만의 이름. */
const 무덤이름 = (file) => `${file}.dead.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;

/** 잘못 옮긴(살아 있는) 파일을 제자리로 돌린다. 그 자리에 이미 새 파일이 있으면 그것을 지키고 옮긴 것만 치운다. */
function 되돌리기(grave, file) {
  try { fs.linkSync(grave, file); } catch (e) {
    if (e.code !== 'EEXIST' && 링크못씀.includes(e.code) && !fs.existsSync(file)) { try { fs.renameSync(grave, file); return; } catch { /* 아래 */ } }
  }
  fs.rmSync(grave, { force: true });
}

/** 본 잠금본(seen)과 같은 파일일 때만 치운다: 고유 이름으로 옮긴 뒤 ino · dev를 다시 보고 지운다. 다르면 되돌린다. → 치웠나 */
function 같으면치우기(file, seen) {
  const now = fs.lstatSync(file, { bigint: true });
  if (String(now.ino) !== seen.ino || String(now.dev) !== seen.dev || Number(now.mtimeMs) !== seen.mtimeMs) return false;
  const grave = 무덤이름(file);
  fs.renameSync(file, grave);
  const moved = fs.lstatSync(grave, { bigint: true });
  if (String(moved.ino) !== seen.ino || String(moved.dev) !== seen.dev) { 되돌리기(grave, file); return false; }
  fs.unlinkSync(grave);
  return true;
}

/**
 * 잠금 파일을 원자적으로 잡는다 → 풀기 함수 또는 null(다른 실행이 잡고 있음).
 * 1. 본문(PID · 시각 · 토큰)을 다 쓴 임시 파일을 만들고 linkSync(임시, 잠금)로 한 번에 건다 — 빈 잠금 파일이 보이는 틈이 없다(GPT GA3).
 *    링크를 못 쓰는 파일 시스템이면 wx로 만들고 쓴다. 이때 만든 지 5초 안 된 빈 · 깨진 잠금은 죽은 것으로 보지 않는다.
 * 2. 잡은 프로세스가 죽었거나(PID 없음) maxAgeMs가 지났으면 치운다. 치우기는 회수 메타 잠금(<잠금>.reap)을 쥔 안에서만 한다(GPT GB10):
 *    쥔 뒤 잠금을 다시 읽어 여전히 죽었는지 확인하고, 같은 파일(ino · dev)일 때만 지우고 곧바로 잡는다.
 *    그사이 남이 새로 잡은 살아 있는 잠금이면 지우지 않고 물러난다. 회수하는 실행이 늘 하나라서 「A가 B의 새 잠금을 치우는」 경합이 없다.
 * 옵션 사이(시험용): 죽은 잠금이라 처음 판단한 뒤 · 회수 메타 잠금을 잡기 전에 부른다(경합 재현).
 */
export function 잠그기(file, { maxAgeMs = 6 * 3600_000, 지금 = Date.now(), 사이 = null } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const token = `${process.pid}:${지금}:${crypto.randomBytes(6).toString('hex')}`;
  const body = JSON.stringify({ pid: process.pid, at: new Date(지금).toISOString(), token });
  const take = () => 링크로잡기(file, body);
  /** 이 잠금본을 치워도 되나(주인이 죽었거나 너무 오래됨 · 5초 지난 빈 잠금). */
  const 죽음 = (s) => {
    const v = s.v;
    if (!v || typeof v !== 'object') return 지금 - s.mtimeMs >= 빈잠금유예ms;
    const age = Date.parse(v.at) ? 지금 - Date.parse(v.at) : Infinity;
    return !(살아있나(v.pid) && age <= maxAgeMs);
  };
  if (take()) return 풀기만들기(file, token);
  const first = 잠금본(file);
  if (first && !죽음(first)) return null;
  if (사이) 사이();
  const 회수풀기 = 회수잠금(file);
  if (!회수풀기) return null;
  try {
    const seen = 잠금본(file);
    if (seen) {
      if (!죽음(seen)) return null;
      // .reap 안에서도 지우기는 「같은 파일(ino · dev) 재확인 → 고유 이름으로 옮김 → 지움」으로 한다(GPT GA6).
      try { if (!같으면치우기(file, seen)) return null; } catch (e) {
        if (['EPERM', 'EACCES'].includes(e.code)) return null; // sticky 폴더의 남의 죽은 잠금은 주인 단위(ExecStopPost)나 재부팅이 치운다
        if (e.code !== 'ENOENT') throw e;
      }
    }
    return take() ? 풀기만들기(file, token) : null;
  } finally { 회수풀기(); }
}

function 풀기만들기(file, token) {
  return () => { try { if (JSON읽기(file, {})?.token === token) fs.unlinkSync(file); } catch { /* 이미 치움 */ } };
}

// ---------- 실행 상태 ----------

/** 할 일이 있었는데 못 돈 건너뜀. 나머지 건너뜀은 건강한 회차로 센다. */
export const 못돈건너뜀 = new Set(['HEAVY_BUSY']);

export function 상태파일(p, id) {
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(id)) throw new Error('BAD_RUN_ID');
  return path.join(p.runs, `${id}.json`);
}

/**
 * 한 번의 실행 결과를 적는다. status: ok | skipped | failed. ok만 lastSuccessAt을 바꾼다(skipped는 「돌았지만 할 일이 없었음」).
 * 실패는 consecutiveFailures를 하나 올리고, ok · skipped는 0으로 돌린다. 오류 글은 가려서 300자까지만 둔다.
 */
export function 상태기록(p, id, { status, startedAt, endedAt = new Date().toISOString(), code = null, detail = null, error = null, job = null, mode = null }) {
  const file = 상태파일(p, id);
  const old = JSON읽기(file, {}) || {};
  const next = {
    id, job, mode,
    lastRunAt: endedAt,
    lastStartedAt: startedAt || endedAt,
    lastStatus: status,
    lastCode: code,
    lastSuccessAt: status === 'ok' ? endedAt : (old.lastSuccessAt || null),
    lastFailureAt: status === 'failed' ? endedAt : (old.lastFailureAt || null),
    // 할 일이 없어 건너뛴 회차(NO_PENDING 등)도 「제대로 돌았음」이다. 바빠서 못 돈 건너뜀은 아니다.
    lastHealthyAt: status === 'ok' || (status === 'skipped' && !못돈건너뜀.has(code)) ? endedAt : (old.lastHealthyAt || null),
    consecutiveFailures: status === 'failed' ? (old.consecutiveFailures || 0) + 1 : 0,
    firstRunAt: old.firstRunAt || endedAt,
    lastError: error ? 가리기(error, 300) : null,
    detail: detail ? 깊이가리기(detail) : null,
    durationMs: startedAt ? Math.max(0, Date.parse(endedAt) - Date.parse(startedAt)) : null,
  };
  원자JSON(file, next, 0o660);
  fs.mkdirSync(path.dirname(p.history), { recursive: true });
  // 성공한 업무의 개수만 보존한다. 계정, 제목, 본문, 행 번호는 이력에 넣지 않는다.
  const 숫자=k=>Number.isSafeInteger(detail?.[k])&&detail[k]>=0?detail[k]:0;
  const counts=status!=='ok'?null:id==='mail-sweep'&&!detail?.summaryInvalidFallback?
    [숫자('summarized'),숫자('l0Routine'),숫자('l1Routine'),숫자('decisionMs')]:
    id==='tip-judge'?[숫자('recorded'),숫자('compared'),숫자('different'),숫자('decisionMs')]:null;
  fs.appendFileSync(p.history, JSON.stringify({ at: endedAt, id, status, code, ms: next.durationMs, ...(counts&&{counts}), ...(next.lastError ? { error: next.lastError } : {}) }) + '\n', { mode: 0o660 });
  // 세 서비스 사용자가 함께 덧붙일 수 있게 그룹 쓰기를 연다(주인일 때만 된다).
  try { fs.chmodSync(p.history, 0o660); } catch { /* 남의 파일 */ }
  return next;
}

export function 상태들(p) {
  let names = [];
  try { names = fs.readdirSync(p.runs).filter((f) => /^[a-z][a-z0-9-]{1,40}\.json$/.test(f)); } catch { return {}; }
  return Object.fromEntries(names.map((f) => [f.replace(/\.json$/, ''), JSON읽기(path.join(p.runs, f), null)]).filter(([, v]) => v));
}

// ---------- 자식 실행 ----------

/** 자식 환경: 비밀 환경 이름을 걷고 필요한 것만 더한다. */
export function 자식환경(더할 = {}, base = process.env) {
  const keep = ['PATH', 'LANG', 'LC_ALL', 'TZ', 'HOME', 'USER', 'LOGNAME', 'SYSTEMD_EXEC_PID', 'TMPDIR', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'COMSPEC', 'PATHEXT'];
  const env = {};
  for (const k of keep) if (base[k] !== undefined) env[k] = base[k];
  for (const [k, v] of Object.entries(더할)) if (v !== undefined && v !== null) env[k] = String(v);
  return env;
}

/**
 * 명령 하나를 돌린다 → { code, out, err, ms, timedOut }. 출력은 끝 4MB까지만 모은다. 시간을 넘기면 묶음째 끈다.
 * 출력은 가리지 않은 원문이다 — 밖으로 낼 때는 가리기()를 거친다.
 */
export function 돌리기(cmd, args, { env = 자식환경(), cwd, timeoutMs = 30 * 60_000, input = null } = {}) {
  const start = Date.now();
  return new Promise((resolve) => {
    let child;
    try { child = spawn(cmd, args, { env, cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch (e) { resolve({ code: 127, out: '', err: e.message, ms: 0, timedOut: false }); return; }
    let out = '', err = '', done = false, timedOut = false, 포기 = null;
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out = (out + d).slice(-4_000_000); });
    child.stderr.on('data', (d) => { err = (err + d).slice(-256_000); });
    const timer = setTimeout(() => {
      timedOut = true;
      try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else process.kill(-child.pid, 'SIGKILL'); }
      catch { try { child.kill('SIGKILL'); } catch { /* 이미 끝 */ } }
      // 떨어져 나간 손자가 출력 파이프를 계속 쥐어도 여기서 끝낸다.
      포기 = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); end(124); }, 10_000);
    }, timeoutMs);
    // 시간을 넘긴 실행은 부모가 0으로 끝났어도 성공이 아니다(GB8).
    const end = (code) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(포기); resolve({ code: timedOut ? 124 : (code ?? 1), out, err, ms: Date.now() - start, timedOut }); };
    child.on('error', (e) => { err += `\n${e.message}`; end(127); });
    child.on('close', (code) => end(code));
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? undefined);
  });
}

// ---------- 샌드박스(GB1 · CB1) ----------

/**
 * bwrap 인자. 이 회차의 작업 사본 하나만 고칠 수 있고 나머지 파일은 모두 읽기 전용이다.
 * 자격(/run/credentials) · 설정 · 내보내기 · 상태 · 다른 회차 사본은 빈 tmpfs로 덮어 보이지 않는다. net이 거짓이면 네트워크도 없다.
 * /run 전체를 덮으면 DNS(/run/systemd/resolve)가 끊기므로 /run/credentials만 덮는다.
 */
export function 샌드박스인자(cmd, args, { cwd, roBinds = [], rwBinds = [], net = false, root = '/srv/synk-auto', etc = '/etc/synk-auto', 있나 = fs.existsSync } = {}) {
  if (!cwd) throw 오류('SANDBOX_CWD', '작업 폴더가 없다');
  const 깃 = `${cwd}/.git`;
  const 민감 = [etc, ...['exports', 'state', 'work'].map((x) => path.posix.join(root, x)), '/var/lib/synk-auto', '/var/lib/synk-auto-agent', '/var/lib/synk-auto-mail', '/var/lib/synk-auto-pull'];
  return [
    '--unshare-user', '--unshare-pid', '--unshare-ipc', '--unshare-uts', ...(net ? [] : ['--unshare-net']), '--die-with-parent', '--new-session',
    '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--tmpfs', '/run/credentials',
    ...민감.filter((d) => 있나(d)).flatMap((d) => ['--tmpfs', d]),
    '--bind', cwd, cwd,
    ...rwBinds.filter((d) => 있나(d)).flatMap((d) => ['--bind', d, d]),
    ...roBinds.filter((d) => d !== 깃 && 있나(d)).flatMap((d) => ['--ro-bind', d, d]),
    // 맨 뒤에 건다: 방 안에서 .git의 설정을 고쳐 두면 뒤에 밖에서 도는 git이 그 설정을 따른다(GC1 · CC1).
    ...(있나(깃) ? ['--ro-bind', 깃, 깃] : []),
    '--chdir', cwd, '--', cmd, ...args,
  ];
}

/** 실제로 띄울 명령 → { cmd, args }. 꼭 가둬야 하는데(require) bwrap이 없으면 SANDBOX_MISSING으로 막는다. Windows와 시험 환경은 그대로 띄운다. */
export function 샌드박스실행준비(cmd, args, opt = {}) {
  const { bwrap = '/usr/bin/bwrap', require: 꼭 = false, platform = process.platform, 있나 = fs.existsSync } = opt;
  const 있음 = platform === 'linux' && 있나(bwrap);
  if (꼭 && !있음) throw 오류('SANDBOX_MISSING', `${bwrap}이 없어 돌리지 않는다`);
  return 있음 ? { cmd: bwrap, args: 샌드박스인자(cmd, args, opt) } : { cmd, args };
}

// ---------- 무거운 일 잠금 ----------

/**
 * 브라우저 · Claude · Whisper 회차가 겹치지 않게 하나씩만 돈다 → 풀기 또는 null(기다리다 포기).
 * 두 시간 지난 잠금과 죽은 프로세스의 잠금은 치운다.
 */
export async function 무거운잠금(p, { maxWaitMs = 20 * 60_000, 사이ms = 5000, 잠 = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const 끝 = Date.now() + maxWaitMs;
  for (;;) {
    const 풀기 = 잠그기(path.join(p.state, 'heavy.lock'), { maxAgeMs: 2 * 3600_000 });
    if (풀기) return 풀기;
    if (Date.now() >= 끝) return null;
    await 잠(Math.min(사이ms, Math.max(1, 끝 - Date.now())));
  }
}

/** 강제로 죽은 실행이 남긴 잠금을 같은 사용자가 치운다(단위의 ExecStopPost). 산 잠금은 건드리지 않는다. */
export function 남은잠금치우기(p, id) {
  for (const f of ['heavy.lock', `${id}.lock`, 'repo.lock', 'pending-patches.lock']) {
    const file = path.join(p.state, f);
    if (!fs.existsSync(file)) continue;
    try { const 풀기 = 잠그기(file, { maxAgeMs: Infinity }); if (풀기) 풀기(); } catch { /* 남의 것 */ }
  }
  // 강제로 끝난 회차의 작업 사본도 치운다(같은 작업이 돌고 있지 않을 때만).
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(id) || fs.existsSync(path.join(p.state, `${id}.lock`))) return;
  let names = [];
  try { names = fs.readdirSync(p.work); } catch { return; }
  const 것 = new RegExp(`^(?:${id}-[0-9a-f]{10}|test-${id}-[0-9a-f]{10}-[0-9a-f]{8})$`); // 작업 사본과 시험용 사본
  for (const n of names) if (것.test(n)) fs.rmSync(path.join(p.work, n), { recursive: true, force: true, maxRetries: 3 });
}

// ---------- 얇은 리포 ----------

// 글과 코드는 모두 받고, 크기만 큰 그림 · 소리 · 영상 · 글꼴은 뺀다. 앱 폴더(experiences)의 작은 그림과 PATH 공개 시험이 복사하는 브랜드 폰트는 남긴다.
export const SPARSE = Object.freeze([
  '/*',
  '!/docs/캐릭터/', '!/docs/홍보물/', '!/docs/라디오/', '!/output/',
  ...['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'm4a', 'pdf', 'ttf', 'otf', 'woff', 'woff2', 'onnx', 'psd', 'zip']
    .flatMap((e) => [`!/docs/**/*.${e}`]),
  '/docs/브랜드_폰트/**',
  '!/experiences/path-vr/models/',
]);

// 리포 설정이 프로그램을 띄우거나 다른 폴더에 쓰게 하는 길을 명령줄에서 덮는다(GC1 · CC1).
const git보호 = Object.freeze(['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'core.quotepath=false', 'core.autocrlf=false', 'core.attributesfile=/dev/null', 'diff.external=', 'core.sshCommand=false', 'core.worktree=', 'log.showSignature=false'].flatMap((v) => ['-c', v]));

// 비공개 저장소를 읽는 열쇠(tools/저장소읽기열쇠.mjs)가 달린 서버에서만 켠다. 리포 설정의 core.sshCommand는 위에서 늘 막고, 이 고정 명령만 환경으로 준다.
export const 읽기열쇠자리 = '/etc/synk-repo-key';
export const 저장소접속 = (있나 = fs.existsSync) => (있나(`${읽기열쇠자리}/id_ed25519`)
  ? { GIT_SSH_COMMAND: `ssh -F /dev/null -i ${읽기열쇠자리}/id_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${읽기열쇠자리}/known_hosts` }
  : {});

/** 이 리포의 git 하나. 훅 · 파일 감시자 · 외부 비교기는 끈다(에이전트가 고친 설정이 실행되지 않게). */
export function git(repo, args, { timeoutMs = 300_000, input = null, env = {}, buffer = false } = {}) {
  // diff.external을 빈 값으로 덮으면 깃발 없는 diff는 빈 명령을 띄우려다 멈춘다. 외부 비교기는 늘 쓰지 않는다.
  const 인자 = args[0] === 'diff' && !args.includes('--no-ext-diff') ? ['diff', '--no-ext-diff', ...args.slice(1)] : args;
  const r = spawnSync('git', ['-c', `safe.directory=${repo}`, ...git보호, '-C', repo, ...인자], {
    ...(buffer ? {} : { encoding: 'utf8' }), timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...(input === null ? {} : { input }),
    env: 자식환경({ GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', ...저장소접속(), ...env }),
  });
  return { code: r.status ?? (r.error ? 127 : 1), out: r.stdout ?? (buffer ? Buffer.alloc(0) : ''), err: String(r.stderr || '') };
}

/** 공용 리포를 origin/master에 맞춘다(synk-auto만 쓴다) → { ok, head, warning }. 네트워크가 끊기면 지금 사본으로 잇는다. */
export function 리포맞추기(p = 경로(), { 돌림 = git } = {}) {
  if (!fs.existsSync(path.join(p.repo, '.git'))) return { ok: false, warning: 'REPO_MISSING', head: null };
  const 머리 = () => 돌림(p.repo, ['rev-parse', 'HEAD']).out.trim() || null;
  const 풀기 = 잠그기(path.join(p.state, 'repo.lock'), { maxAgeMs: 2 * 3600_000 });
  if (!풀기) return { ok: true, warning: 'REPO_BUSY', head: 머리() };
  // 서비스 UMask(0007)로 받으면 파일이 그룹 쓰기가 되어 synk-auto-agent가 이 코드를 고칠 수 있다.
  const 옛 = process.umask(0o027);
  try {
    if (돌림(p.repo, ['fetch', '--quiet', '--depth', '1', 'origin', 'master']).code !== 0) return { ok: true, warning: 'FETCH_FAILED', head: 머리() };
    if (돌림(p.repo, ['reset', '--quiet', '--hard', 'origin/master']).code !== 0) return { ok: true, warning: 'RESET_FAILED', head: 머리() };
    return { ok: true, warning: null, head: 머리() };
  } finally { process.umask(옛); 풀기(); }
}

/**
 * 격리 작업 사본을 만든다 → { dir, baseSha, warning }.
 * 공용 리포(synk-auto 것)에 쓰지 않는 따로 선 git 폴더다. 글 덩이(object)는 공용 리포에서 읽기만 빌리고, 최신 master는 여기서 직접 받는다.
 * 그래서 Claude가 도는 synk-auto-agent가 공용 리포의 코드나 git 설정을 바꿀 수 없다. 어제까지의 커밋도 함께 받아 「오늘 했나」를 본다.
 */
export function 임시워크트리만들기(p, jobId, { now = Date.now(), 돌림 = git } = {}) {
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(jobId)) throw 오류('BAD_JOB', jobId);
  if (!fs.existsSync(path.join(p.repo, '.git'))) throw 오류('REPO_MISSING', p.repo);
  fs.mkdirSync(p.work, { recursive: true, mode: 0o700 });
  const dir = path.join(p.work, `${jobId}-${crypto.randomBytes(5).toString('hex')}`);
  const 꼭 = (args, opt) => { const r = 돌림(dir, args, opt); if (r.code !== 0) throw 오류('WORKTREE_FAILED', `${args[0]} ${가린끝(r.err, 200)}`); return r.out; };
  const 원 = (args) => 돌림(p.repo, args);
  fs.mkdirSync(dir, { mode: 0o700 });
  try {
    꼭(['init', '-q']);
    const 머리 = 원(['rev-parse', 'HEAD']).out.trim();
    if (!/^[0-9a-f]{40}$/.test(머리)) throw 오류('REPO_UNREADABLE', 'HEAD');
    const 원격 = 원(['config', '--get', 'remote.origin.url']).out.trim() || REPO_URL;
    fs.mkdirSync(path.join(dir, '.git', 'objects', 'info'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.git', 'objects', 'info', 'alternates'), path.join(p.repo, '.git', 'objects').replaceAll('\\', '/') + '\n');
    try { fs.copyFileSync(path.join(p.repo, '.git', 'shallow'), path.join(dir, '.git', 'shallow')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    꼭(['remote', 'add', 'origin', 원격]);
    if (원(['config', '--get', 'remote.origin.promisor']).out.trim() === 'true') {
      for (const [k, v] of [['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin'], ['remote.origin.promisor', 'true'], ['remote.origin.partialclonefilter', 'blob:none']]) 꼭(['config', k, v]);
    }
    꼭(['config', 'user.name', 'SYNK auto']); 꼭(['config', 'user.email', 'auto@invalid']); 꼭(['config', 'gc.auto', '0']);
    const sparse = path.join(p.repo, '.git', 'info', 'sparse-checkout');
    if (원(['config', '--get', 'core.sparseCheckout']).out.trim() === 'true' && fs.existsSync(sparse)) {
      꼭(['config', 'core.sparseCheckout', 'true']); 꼭(['config', 'core.sparseCheckoutCone', 'false']);
      fs.mkdirSync(path.join(dir, '.git', 'info'), { recursive: true });
      fs.copyFileSync(sparse, path.join(dir, '.git', 'info', 'sparse-checkout'));
    }
    꼭(['update-ref', 'refs/remotes/origin/master', 머리]);
    const 이틀전 = new Date(now - 2 * 86_400_000).toISOString();
    let warning = null;
    const 가지 = '+refs/heads/master:refs/remotes/origin/master';
    if (돌림(dir, ['fetch', '-q', `--shallow-since=${이틀전}`, 'origin', 가지]).code !== 0
      && 돌림(dir, ['fetch', '-q', '--depth', '1', 'origin', 가지]).code !== 0) warning = 'FETCH_FAILED';
    꼭(['checkout', '-q', '-f', '-B', 'master', 'origin/master'], { timeoutMs: 900_000 });
    return { dir, baseSha: 꼭(['rev-parse', 'HEAD']).trim(), warning };
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); throw e; }
}

export function 임시워크트리되돌리기(dir) {
  // .git과 작업 트리를 명령줄로 못 박는다. 설정의 core.worktree가 바뀌었어도 사본 밖에 쓰지 않는다(GC1).
  const 여기 = ['--git-dir', path.join(dir, '.git'), '--work-tree', dir];
  return git(dir, [...여기, 'reset', '-q', '--hard', 'HEAD']).code === 0 && git(dir, [...여기, 'clean', '-q', '-ffdx']).code === 0;
}

export function 임시워크트리지우기(p, dir) {
  const rel = path.relative(p.work, dir);
  if (!rel || rel.includes('..') || path.isAbsolute(rel) || rel.includes(path.sep)) throw 오류('BAD_WORKTREE', rel);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** sinceMs 뒤 origin/master에 제목이 꼴과 맞는 커밋이 있나(오늘 이미 한 일인지 확인). */
export function 커밋있나(dir, 꼴, sinceMs, { 돌림 = git } = {}) {
  const r = 돌림(dir, ['log', '-n', '400', '--format=%ct %s', 'origin/master']);
  return r.code === 0 && r.out.split('\n').some((l) => { const m = /^(\d+) (.*)$/.exec(l); return m && Number(m[1]) * 1000 >= sinceMs && 꼴.test(m[2]); });
}

// ---------- 대기 패치(GA6 · CA1) ----------

export const 대기기한ms = 7 * 86_400_000;

const 대기읽기 = (p) => {
  let t;
  try { t = fs.readFileSync(p.pending, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const v = JSON.parse(t);
  // 깨진 장부를 빈 것으로 보면 같은 일을 다시 해 크레딧을 쓴다 — 멈춘다.
  if (!v || !Array.isArray(v.patches)) throw 오류('PENDING_CORRUPT', 'pending-patches.json');
  return v.patches;
};
const 대기쓰기 = (p, patches) => 원자JSON(p.pending, { schema: 'synk-auto-pending/v1', patches }, 0o660);

function 대기잠금(p, fn) {
  const 끝 = Date.now() + 10_000;
  for (;;) {
    const 풀기 = 잠그기(path.join(p.state, 'pending-patches.lock'), { maxAgeMs: 60_000 });
    if (풀기) { try { return fn(); } finally { 풀기(); } }
    if (Date.now() > 끝) throw 오류('PENDING_BUSY', '대기 패치 잠금');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}

const 살았나 = (e, now) => now - Date.parse(e.createdAt) < 대기기한ms;

/** 같은 (작업, 열쇠)의 패치가 아직 반영되지 않았으면 그 항목, 아니면 null. 열쇠가 null이면 그 작업의 어떤 패치든 본다. */
export function 대기패치있나(p, jobId, targetKey, now = Date.now()) {
  return 대기읽기(p).find((e) => e.jobId === jobId && (targetKey === null || e.targetKey === targetKey) && 살았나(e, now)) || null;
}

/** 날짜가 달라도 같은 작업의 패치가 하나라도 기다리면 그 항목(CB3). */
export const 작업대기패치있나 = (p, jobId, now = Date.now()) => 대기패치있나(p, jobId, null, now);

/** 대기 패치를 적는다. 같은 (작업, 열쇠)가 이미 있으면 PENDING_PATCH_EXISTS. */
export function 대기패치적기(p, entry) {
  for (const k of ['jobId', 'targetKey', 'patchId', 'baseSha', 'createdAt']) if (typeof entry[k] !== 'string' || !entry[k]) throw 오류('PENDING_SHAPE', k);
  return 대기잠금(p, () => {
    const now = Date.parse(entry.createdAt);
    const list = 대기읽기(p).filter((e) => 살았나(e, now));
    if (list.some((e) => e.jobId === entry.jobId && e.targetKey === entry.targetKey)) throw 오류('PENDING_PATCH_EXISTS', entry.targetKey);
    대기쓰기(p, [...list, entry]);
    return entry;
  });
}

/** 내보내기가 실패했을 때 방금 적은 항목을 되돌린다. */
export function 대기패치빼기(p, patchId) {
  대기잠금(p, () => 대기쓰기(p, 대기읽기(p).filter((e) => e.patchId !== patchId)));
}

const 줄지문 = (l) => crypto.createHash('sha256').update(l).digest('hex').slice(0, 16);
/** 패치가 더한 줄들의 지문(빈 줄 · 아주 짧은 줄 뺌). 나중에 origin/master에 들어갔는지 견준다. */
/** 글에서 줄 지문마다 나온 횟수. 같은 줄이 이미 있던 파일에 한 줄 더한 패치를 반영된 것으로 잘못 보지 않게 센다(GC6). */
export function 줄세기(글) {
  const 수 = new Map();
  for (const l of String(글).split('\n')) { const h = 줄지문(l.trim()); 수.set(h, (수.get(h) || 0) + 1); }
  return 수;
}
export const 더한줄지문 = (lines) => [...new Set(lines.map((l) => l.trim()).filter((l) => l.length >= 4).map(줄지문))].slice(0, 2000);

/**
 * 이 패치가 headSha에 들어갔나(GB3 · CA4).
 * 먼저 패치를 거꾸로 걸어 본다. 되면 그대로 들어간 것이다(줄 순서만 바꾼 패치, 지우기만 한 패치도 정확하다).
 * 뒤 커밋이 둘레 글을 바꿔 거꾸로 걸리지 않을 때만 파일마다 덩이와 줄 지문으로 본다. 확실하지 않으면 기다리는 쪽으로 둔다.
 */
export function 반영됐나(e, headSha, repo) {
  if (!Array.isArray(e.files) || !e.files.length) return false;
  let buf = null;
  if (e.exportPath) { try { buf = fs.readFileSync(path.join(e.exportPath, 'patch.diff')); } catch { /* 아래 보조 판정 */ } }
  // 작업 트리가 headSha일 때만 거꾸로 걸어 볼 수 있다.
  if (buf?.length && git(repo, ['rev-parse', 'HEAD']).out.trim() === headSha && git(repo, ['apply', '--check', '-R', '--whitespace=nowarn', '-'], { input: buf }).code === 0) return true;
  return e.files.every((f) => {
    const blob = git(repo, ['rev-parse', '--verify', '-q', `${headSha}:${f.path}`]);
    if (blob.code !== 0) return false;
    if (blob.out.trim() === f.blob) return true;
    const added = f.added || [], removed = f.removed || [];
    const 더한 = new Set(added), 뺀 = new Set(removed);
    if (f.reordered || (더한.size === 뺀.size && [...더한].every((h) => 뺀.has(h)))) return false;
    const body = git(repo, ['cat-file', 'blob', `${headSha}:${f.path}`]);
    if (body.code !== 0) return false;
    const 있는 = 줄세기(body.out);
    if (!added.length) return removed.every((h) => !있는.has(h));
    const 있어야 = (h) => (f.addedCounts && Number.isInteger(f.addedCounts[h]) ? f.addedCounts[h] : 1);
    return added.every((h) => (있는.get(h) || 0) >= 있어야(h)) && removed.filter((h) => !더한.has(h)).every((h) => !있는.has(h));
  });
}

/**
 * 7일이 지났거나 headSha(origin/master)에 들어간 패치를 정리한다 → 치운 patchId들.
 * git 조회는 잠금 밖에서 하고(GB4), 지울 것이 있을 때만 다시 잠가 최신 목록에서 그 항목만 뺀다. 그 사이 새로 적힌 항목은 남는다.
 * 옵션 사이(시험용): 판정이 끝나고 다시 잠그기 전에 부른다.
 */
export function 대기패치정리(p, { headSha, repo, now = Date.now(), 사이 = null }) {
  if (!fs.existsSync(p.pending)) return [];
  const list = 대기잠금(p, () => 대기읽기(p));
  // 적기만 하고 파일을 못 낸 항목(그 사이 강제 종료)은 다음 회차를 막지 않게 치운다.
  const 빈것 = (e) => e.exportPath && now - Date.parse(e.createdAt) > 10 * 60_000 && !fs.existsSync(path.join(e.exportPath, 'manifest.json'));
  const 지울 = new Set(list.filter((e) => !살았나(e, now) || 빈것(e) || (headSha && repo && 반영됐나(e, headSha, repo))).map((e) => e.patchId));
  if (사이) 사이();
  if (지울.size) 대기잠금(p, () => 대기쓰기(p, 대기읽기(p).filter((e) => !지울.has(e.patchId))));
  return [...지울];
}

// ---------- 시각 ----------

export const 서울날 = (ms = Date.now()) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
export const 서울시 = (ms = Date.now()) => new Date(ms + 9 * 3600_000).getUTCHours();
export const 서울자정 = (ms = Date.now()) => Date.parse(`${서울날(ms)}T00:00:00+09:00`);
export const 서울요일 = (ms = Date.now()) => new Date(ms + 9 * 3600_000).getUTCDay();
