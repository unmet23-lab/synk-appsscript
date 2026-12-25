// 서버 운영 자동화(tools/서버자동화) 공통 — 자동화 노드(synk-auto-1)에서 Node 24 내장 모듈만으로 돈다.
// 경로 · 꺼짐 표시 · 잠금 · 원자적 쓰기 · 비밀값 가리기 · 실행 상태 · 얇은 리포 맞추기 · 수집 서버 공모 보고서 합치기.
// 비밀값(토큰 · 비밀번호 · 키)은 어떤 출력에도 싣지 않는다. 바깥으로 나가는 글은 모두 가리기()를 거친다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const APP = path.resolve(HERE, '..');
export const REPO_URL = 'https://github.com/unmet23-lab/synk-appsscript.git';
export const 수집내보내기공모 = '/srv/synk-collect/exports/contest';

/** 설정과 뿌리 경로. 시험은 SYNK_OPS_ROOT · SYNK_OPS_ETC로 임시 폴더를 준다. */
export function 경로(env = process.env) {
  const root = path.resolve(env.SYNK_OPS_ROOT || '/srv/synk-ops');
  const etc = path.resolve(env.SYNK_OPS_ETC || '/etc/synk-ops');
  return {
    root, etc,
    // 비밀 파일은 /etc/synk-ops/secrets(root 0700)에만 둔다. /etc/synk-ops 자체는 서비스 사용자가 off · off.install을 읽을 수 있게 연다(GPT GA2).
    secrets: path.join(etc, 'secrets'),
    repo: path.join(root, 'repo'),
    state: path.join(root, 'state'),
    runs: path.join(root, 'state', 'runs'),
    history: path.join(root, 'state', 'history.jsonl'),
    inbox: path.join(root, 'inbox'),
    // PC가 올려 두는 신청 장부 한 장(bin/내보내기읽기.py의 ledger 갈래). contest-alert가 꼴을 보고 contest/로 옮긴다.
    inboxPc: path.join(root, 'inbox-pc'),
    data: path.join(root, 'data'),
    homeMetrics: path.join(root, 'home-metrics'),
    contest: path.join(root, 'contest'),
    // 수집 서버의 화면 만들기(사용자 synk-collect)가 읽는 자리. 이 그룹에만 연다(서버준비.sh ensure_dirs).
    contestShare: path.join(root, 'contest-share'),
    exports: path.join(root, 'exports'),
    // systemd LoadCredential이 넘긴 자리. 사람이 손으로 돌릴 때만 SYNK_OPS_CRED_DIR을 쓴다(/etc/synk-ops를 직접 읽지 않는다).
    cred: env.CREDENTIALS_DIRECTORY || env.SYNK_OPS_CRED_DIR || null,
    collectContest: env.SYNK_OPS_COLLECT_CONTEST || 수집내보내기공모,
  };
}

export function 목록읽기() {
  return JSON.parse(fs.readFileSync(path.join(APP, '목록.json'), 'utf8'));
}

// ---------- 꺼짐 ----------

/**
 * /etc/synk-ops/off(사람이 끔) · off.install(설치 중)이 있으면 까닭을 준다. systemd 조건과 같은 것을 손으로 돌릴 때도 본다.
 * 없음은 ENOENT일 때만이다. 권한 없음(EACCES · EPERM) 같은 다른 오류는 「읽지 못함」('etc-unreadable')으로 돌려 작업을 막는다(GPT GA2, fail-closed).
 */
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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  const fd = fs.openSync(tmp, 'wx', mode);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.renameSync(tmp, file); } catch (e) {
    fs.rmSync(tmp, { force: true });
    // POSIX(서버)에서는 대체 쓰기를 하지 않는다 — sticky 폴더의 남의 심볼릭 링크를 따라 엉뚱한 파일을 덮을 수 있다(GPT GB2).
    // Windows만 이름 바꾸기가 EPERM · EACCES로 막히는 일(백신 · 색인기가 잠깐 쥠)이 있어, 그 자리가 보통 파일일 때만 다시 쓴다.
    if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(e.code)) throw e;
    let st;
    try { st = fs.lstatSync(file); } catch { throw e; }
    if (!st.isFile() || st.isSymbolicLink()) throw e;
    fs.writeFileSync(file, data);
  }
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
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o660);
    fs.writeFileSync(fd, body); fs.fsyncSync(fd);
  } finally { if (fd !== undefined) fs.closeSync(fd); }
  try {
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
      try { if (!같으면치우기(file, seen)) return null; } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return take() ? 풀기만들기(file, token) : null;
  } finally { 회수풀기(); }
}

function 풀기만들기(file, token) {
  return () => { try { if (JSON읽기(file, {})?.token === token) fs.unlinkSync(file); } catch { /* 이미 치움 */ } };
}

// ---------- 실행 상태 ----------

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
    consecutiveFailures: status === 'failed' ? (old.consecutiveFailures || 0) + 1 : 0,
    firstRunAt: old.firstRunAt || endedAt,
    lastError: error ? 가리기(error, 300) : null,
    detail: detail ? 깊이가리기(detail) : null,
    durationMs: startedAt ? Math.max(0, Date.parse(endedAt) - Date.parse(startedAt)) : null,
  };
  원자JSON(file, next, 0o660);
  fs.mkdirSync(path.dirname(p.history), { recursive: true });
  fs.appendFileSync(p.history, JSON.stringify({ at: endedAt, id, status, code, ms: next.durationMs, ...(next.lastError ? { error: next.lastError } : {}) }) + '\n', { mode: 0o660 });
  // 서비스 UMask(synk-ops 0027)에 깎여도 두 서비스 사용자가 함께 덧붙일 수 있게 그룹 쓰기를 연다(주인일 때만 된다).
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
    let out = '', err = '', done = false, timedOut = false;
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out = (out + d).slice(-4_000_000); });
    child.stderr.on('data', (d) => { err = (err + d).slice(-256_000); });
    const timer = setTimeout(() => {
      timedOut = true;
      try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else process.kill(-child.pid, 'SIGKILL'); }
      catch { try { child.kill('SIGKILL'); } catch { /* 이미 끝 */ } }
    }, timeoutMs);
    const end = (code) => { if (done) return; done = true; clearTimeout(timer); resolve({ code, out, err, ms: Date.now() - start, timedOut }); };
    child.on('error', (e) => { err += `\n${e.message}`; end(127); });
    child.on('close', (code) => end(code ?? 1));
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? undefined);
  });
}

// ---------- 얇은 리포 ----------

export const SPARSE = Object.freeze([
  '/tools/',
  // 게시성과고유진단 → 판단모델의 필수 의존성
  '/packages/motif/src/gate.mjs',
  '/packages/motif/src/constants.mjs',
  '/experiences/path-app/',
  '/desktop/src/',
  '/docs/_ops/',
  '/docs/마케팅/sns-계정.json',
  '/docs/마케팅/게시성과.md',
  '/docs/마케팅/채널성과.md',
  '/docs/마케팅/온라인마케팅지도/engagement/company/',
  // 채널 팔로워 재기(channel-followers): 계정성과점검.js가 company/account-catalog.mjs와 이 analytics.mjs(shiftDate)를 불러온다.
  '/docs/마케팅/온라인마케팅지도/engagement/company/account-catalog.mjs',
  '/docs/마케팅/온라인마케팅지도/engagement/analytics.mjs',
  '/docs/_ops/채널성과.jsonl',
  '/docs/마케팅/*/기획.md',
  '/docs/마케팅/*/게시글.md',
  '/docs/마케팅/*/게시/*.json',
  '/docs/마케팅/*/게시/*.md',
  '/docs/마케팅/*/게시/*.txt',
  '!/docs/마케팅/온라인마케팅지도/engagement/company/**/*.mp4',
  '!/docs/마케팅/온라인마케팅지도/engagement/company/**/*.webm',
  '!/docs/마케팅/온라인마케팅지도/engagement/company/**/*.png',
  '!/docs/마케팅/온라인마케팅지도/engagement/company/**/*.jpg',
]);

function git(repo, args, timeoutMs = 300_000) {
  // 리포 주인과 도는 사용자가 다를 수 있다(synk-ops · synk-argon-ultra) — safe.directory를 그 리포 하나에만 연다.
  const r = spawnSync('git', ['-c', `safe.directory=${repo}`, '-C', repo, ...args], { encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: 자식환경({ GIT_TERMINAL_PROMPT: '0' }) });
  return { code: r.status ?? (r.error ? 127 : 1), out: r.stdout || '', err: r.stderr || '' };
}

/**
 * 얇은 리포를 origin/master에 맞춘다 → { ok, head, warning }. 리포 잠금(state/repo.lock)을 다른 작업(게시 성과)이 잡고 있거나
 * 네트워크가 끊기면 경고만 남기고 지금 사본으로 이어 간다. 리포가 아예 없으면 실패다(서버준비 init-repo가 먼저다).
 * 이미 잠금을 잡은 쪽은 { 잠금쥠: true }로 부른다.
 */
export function 리포맞추기(p = 경로(), { 잠금쥠 = false, 돌림 = git } = {}) {
  if (!fs.existsSync(path.join(p.repo, '.git'))) return { ok: false, warning: 'REPO_MISSING' };
  let 풀기 = null;
  if (!잠금쥠) {
    풀기 = 잠그기(path.join(p.state, 'repo.lock'), { maxAgeMs: 2 * 3600_000 });
    if (!풀기) return { ok: true, warning: 'REPO_BUSY', head: 돌림(p.repo, ['rev-parse', '--short=12', 'HEAD']).out.trim() || null };
  }
  try {
    const f = 돌림(p.repo, ['fetch', '--quiet', '--depth', '1', 'origin', 'master']);
    if (f.code !== 0) return { ok: true, warning: 'FETCH_FAILED', head: 돌림(p.repo, ['rev-parse', '--short=12', 'HEAD']).out.trim() || null };
    const r = 돌림(p.repo, ['reset', '--quiet', '--hard', 'origin/master']);
    if (r.code !== 0) return { ok: true, warning: 'RESET_FAILED', head: 돌림(p.repo, ['rev-parse', '--short=12', 'HEAD']).out.trim() || null };
    return { ok: true, warning: null, head: 돌림(p.repo, ['rev-parse', '--short=12', 'HEAD']).out.trim() || null };
  } finally { if (풀기) 풀기(); }
}

/** 리포의 작업 사본을 HEAD로 되돌린다(게시 성과가 장부를 잠시 합쳐 쓴 뒤). */
export function 리포되돌리기(p = 경로(), { 돌림 = git } = {}) {
  return 돌림(p.repo, ['reset', '--quiet', '--hard', 'HEAD']).code === 0;
}

// ---------- 수집 서버 공모 보고서 합치기 ----------

const 보고서이름 = /^report-[A-Za-z0-9._-]{1,120}\.json$/;
const 보고서상한 = 4 * 1024 * 1024;

/**
 * /srv/synk-collect/exports/contest/report-*.json을 <contestDir>/그록공모전/report-<본문 sha256>.json으로 들인다.
 * 같은 본문은 같은 이름이라 두 번 들어가지 않는다(덮지 않는다). 링크 · 보통 파일 아님 · 4MB 넘음 · JSON 아님 · items 배열 없음은 건너뛴다.
 * → { 받음, 이미있음, 건너뜀, 없음 }
 */
export function 공모보고서합치기(src, contestDir) {
  const 결과 = { 받음: 0, 이미있음: 0, 건너뜀: 0, 없음: false };
  let names;
  try { names = fs.readdirSync(src); } catch { 결과.없음 = true; return 결과; }
  const dest = path.join(contestDir, '그록공모전');
  for (const name of names.sort()) {
    if (!보고서이름.test(name)) continue;
    const file = path.join(src, name);
    let st;
    try { st = fs.lstatSync(file); } catch { continue; }
    if (!st.isFile() || st.size > 보고서상한) { 결과.건너뜀 += 1; continue; }
    let buf;
    try { buf = fs.readFileSync(file); } catch { 결과.건너뜀 += 1; continue; }
    let v;
    try { v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch { 결과.건너뜀 += 1; continue; }
    if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.items)) { 결과.건너뜀 += 1; continue; }
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    const target = path.join(dest, `report-${hash}.json`);
    if (fs.existsSync(target)) { 결과.이미있음 += 1; continue; }
    fs.mkdirSync(dest, { recursive: true });
    const tmp = path.join(dest, `.report-${hash}.${process.pid}.tmp`);
    try {
      fs.writeFileSync(tmp, buf, { flag: 'wx', mode: 0o660 });
      try { fs.linkSync(tmp, target); 결과.받음 += 1; } catch (e) {
        if (e.code === 'EEXIST') 결과.이미있음 += 1;
        else { fs.renameSync(tmp, target); 결과.받음 += 1; }
      }
    } finally { fs.rmSync(tmp, { force: true }); }
  }
  return 결과;
}

// ---------- 시각 ----------

export const 서울날 = (ms = Date.now()) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
