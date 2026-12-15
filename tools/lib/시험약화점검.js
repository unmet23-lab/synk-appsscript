'use strict';
/**
 * 시험 약화 점검(2026-12-12, SYNK CORTEX 폐루프 트랙 1) — 예약 워커가 끝난 작업 폴더의 tests/ · desktop/tests/ 변경에서
 * 시험을 약하게 만든 흔적을 찾는다. 기록 · 경고용이며 무엇이든 실패하면 Fail-Open.
 *
 *   inspectTestWeakening({ workDir, baseRef = 'origin/master' }) → { ran, weakened, truncated, findings: [{ file, kind, detail }] }
 *
 * 찾는 것(kind):
 *   - skip_added · only_added: 파일에서 .skip · .only(그리고 { skip: true })가 순증가했거나, 총수가 같아도 hunk 안에서 일반 시험이
 *     skip · only로 바뀌었거나 지운 skip · only가 다른 hunk에 있을 때(GA2 — 다른 시험으로 옮기기). 같은 hunk에서 제목만 바꾼 기존 skip은 무오탐.
 *     git이 아직 모르는 새 시험 파일(미추적, 최대 50개 · 파일당 128KB)도 본다(GA3).
 *   - assert_decreased: 기존 시험 파일의 단언(assert · expect) 순감소.
 *   - test_case_removed: 기존 시험 파일의 test( · it( 선언 순감소(GA2).
 *   - test_file_deleted: 기존 코드 시험 파일(.js · .ts 따위)을 통째로 지운 경우, 단언 수와 무관하게(A4 · GA4 — README 같은 문서는 제외).
 * 줄을 세기 전에 한 줄 주석(// …, /* … *\/)과 문자열 · 정규식 리터럴 안쪽을 걷어 낸다(GA3 · GA4 — 주석 처리한 단언은 삭제로 잡고, 문자열 속 test.skip은 무시).
 * diff가 512KB를 넘으면 앞부분만 보고 truncated: true를 돌려준다(GA6).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { sha256Hex } = require('./cortex-common.cjs');
const { capturePrivateDecision } = require('./고유학습포집.js');

const MAX_DIFF_BYTES = 512 * 1024;
const MAX_UNTRACKED_FILES = 50;
const MAX_UNTRACKED_BYTES = 128 * 1024;
const TEST_DIRS = ['tests/', 'desktop/tests/'];
const TEST_EXT_RE = /\.[cm]?[jt]sx?$/i;

const SKIP_RE = /\.skip\s*\(|\{\s*skip\s*:\s*true\b/g;
const ONLY_RE = /\.only\s*\(/g;
const ASSERT_RE = /\bassert\s*\.|\bassert\s*\(|\bexpect\s*\(/g;
const ANY_DECL_RE = /(?:^|[^.\w$])(?:test|it|describe|suite)(?:\.\w+)?\s*\(\s*/g;
// 이 토큰 바로 뒤의 /는 나눗셈이 아니라 정규식 시작이다.
const REGEX_PREFIX_RE = /(?:^|[(,=:[!&|?{;]|=>|(?:^|[^.\w$])(?:return|throw|case))\s*$/;
const TEST_DECL_RE = /(?:^|[^.\w$])(?:test|it)(?:\.(?:skip|only|todo))?\s*\(/g;

const count = (line, re) => (line.match(re) || []).length;
const failOpen = () => ({ ran: false, weakened: false, truncated: false, findings: [] });

/** s[i]가 정규식 리터럴의 여는 /일 때 닫는 /의 자리를 돌려준다([…] 문자 클래스 · 이스케이프 처리, 이 줄에서 닫히지 않으면 -1). */
function regexEnd(s, i) {
  let inClass = false;
  for (let k = i + 1; k < s.length; k += 1) {
    if (s[k] === '\\') k += 1;
    else if (s[k] === '[') inClass = true;
    else if (s[k] === ']') inClass = false;
    else if (s[k] === '/' && !inClass) return k;
  }
  return -1;
}

/**
 * 한 줄에서 문자열 · 정규식 리터럴 안쪽과 주석을 걷어 낸다(따옴표 자체는 남기고 정규식은 공백 하나로 바꾼다).
 * 블록 주석이 이어지는 줄(* 로 시작)도 주석으로 본다. 여러 줄에 걸친 템플릿 문자열은 줄 단위라 보지 못한다.
 */
function stripCode(line) {
  return scanCode(line).code;
}

/** stripCode 결과(code)와 함께, code 안 여는 따옴표 자리 → 문자열 원문(strings)을 돌려준다(시험 제목을 읽는 데 쓴다). */
function scanCode(line) {
  const s = String(line);
  const strings = new Map();
  if (/^\s*\*/.test(s)) return { code: '', strings };
  let start = 0;
  let at = 0;
  let out = '';
  let q = null;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (q) {
      if (c === '\\') { i += 1; continue; }
      if (c === q) { strings.set(at, s.slice(start, i)); q = null; out += c; }
      continue;
    }
    if (c === '/' && s[i + 1] === '/') break;
    if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      if (end < 0) break;
      i = end + 1;
      out += ' ';
      continue;
    }
    if (c === '/' && REGEX_PREFIX_RE.test(out)) {
      const end = regexEnd(s, i);
      if (end > 0) { i = end; out += ' '; continue; }
    }
    if (c === '\'' || c === '"' || c === '`') { q = c; start = i + 1; at = out.length; }
    out += c;
  }
  return { code: out, strings };
}

const MARKS = [['skip', SKIP_RE], ['only', ONLY_RE]];

/**
 * 한 줄의 시험 선언(test · it · describe · suite)을 decls에 { title, skip, only }로 더한다. skip · only에는 표시가 붙은 줄을 적는다.
 * 선언 앞이나 선언 없는 줄의 표시(t.skip() · 다음 줄의 { skip: true })는 같은 hunk · 같은 부호의 직전 선언에 붙이고, 없으면 제목 없는 선언으로 둔다.
 */
function collectDecls(decls, { code, strings }, body) {
  const detail = body.trim().slice(0, 200);
  const found = [...code.matchAll(ANY_DECL_RE)];
  const mark = (decl, part) => { for (const [k, re] of MARKS) if (!decl[k] && count(part, re)) decl[k] = detail; };
  const lead = code.slice(0, found.length ? found[0].index : code.length);
  if (MARKS.some(([, re]) => count(lead, re))) {
    if (!decls.length) decls.push({ title: null, skip: null, only: null });
    mark(decls[decls.length - 1], lead);
  }
  found.forEach((m, i) => {
    const decl = { title: strings.get(m.index + m[0].length) ?? null, skip: null, only: null };
    mark(decl, code.slice(m.index, i + 1 < found.length ? found[i + 1].index : code.length));
    decls.push(decl);
  });
}

/**
 * GA2 — 총수가 늘지 않아도 일반 시험에 새로 붙은 key(skip · only) 줄을 hunk 단위로 찾는다.
 * 제목이 같은 선언끼리 먼저 짝짓고, 남은 선언은 수가 같으면 순서대로, 다르면 수로 비교한다.
 */
function movedMarks(hunks, key) {
  const out = [];
  const rest = hunks.map((h) => {
    const removed = [...h.removed];
    const added = h.added.filter((a) => {
      const i = a.title === null ? -1 : removed.findIndex((r) => r.title === a.title);
      if (i < 0) return true;
      const [r] = removed.splice(i, 1);
      if (a[key] && !r[key]) out.push(a[key]);
      return false;
    });
    return { removed, added };
  });
  const plainRemoved = new Set(rest.flatMap((h) => h.removed.filter((r) => !r[key] && r.title !== null).map((r) => r.title)));
  for (const { removed, added } of rest) {
    const n = (list, on) => list.filter((x) => Boolean(x[key]) === on).length;
    const aligned = removed.length === added.length;
    const grew = n(added, true) > n(removed, true) || n(removed, false) > n(added, false);
    added.forEach((a, i) => {
      if (a[key] && (plainRemoved.has(a.title) || (aligned ? !removed[i][key] : grew))) out.push(a[key]);
    });
  }
  return out;
}

/** diff 머리의 b/ 경로(또는 a/)를 읽는다. 따옴표로 감싼 경로(비 ASCII · 공백)는 C 이스케이프를 풀지 않고 그대로 둔다. */
function pathFromHeader(s) {
  const t = String(s).trim();
  if (t === '/dev/null') return null;
  const unq = t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
  return unq.replace(/^[ab]\//, '');
}

function pushUnique(findings, f) {
  if (!findings.some((x) => x.file === f.file && x.kind === f.kind && x.detail === f.detail)) findings.push(f);
}

/** unified diff 글을 분석한다(시험 대역에서 쓰려고 따로 둔다). */
function analyzeDiff(diffText) {
  const findings = [];
  const files = [];
  let cur = null;
  let pendingOld;
  let inHeader = false;
  for (const raw of String(diffText || '').split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line.startsWith('diff --git ')) { cur = null; pendingOld = undefined; inHeader = true; continue; }
    if (line.startsWith('@@')) { inHeader = false; if (cur) cur.hunks.push({ added: [], removed: [] }); continue; }
    if (inHeader && line.startsWith('--- ')) { pendingOld = line.slice(4); continue; }
    if (inHeader && line.startsWith('+++ ') && pendingOld !== undefined) {
      const oldPath = pathFromHeader(pendingOld);
      const newPath = pathFromHeader(line.slice(4));
      cur = {
        file: newPath || oldPath || '(알 수 없음)', oldPath, isNew: oldPath === null, isDeleted: newPath === null && oldPath !== null,
        added: 0, removed: 0, addedTests: 0, removedTests: 0, addedSkip: 0, removedSkip: 0, addedOnly: 0, removedOnly: 0, skipLines: [], onlyLines: [], hunks: [],
      };
      files.push(cur);
      pendingOld = undefined;
      continue;
    }
    if (!cur) continue;
    const sign = line[0];
    if (sign !== '+' && sign !== '-') continue;
    const body = line.slice(1);
    const scanned = scanCode(body);
    const { code } = scanned;
    const hunk = cur.hunks[cur.hunks.length - 1];
    if (hunk) collectDecls(sign === '+' ? hunk.added : hunk.removed, scanned, body);
    const nSkip = count(code, SKIP_RE);
    const nOnly = count(code, ONLY_RE);
    const nAssert = count(code, ASSERT_RE);
    const nTests = count(code, TEST_DECL_RE);
    if (sign === '+') {
      cur.added += nAssert; cur.addedTests += nTests; cur.addedSkip += nSkip; cur.addedOnly += nOnly;
      if (nSkip) cur.skipLines.push(body.trim().slice(0, 200));
      if (nOnly) cur.onlyLines.push(body.trim().slice(0, 200));
    } else {
      cur.removed += nAssert; cur.removedTests += nTests; cur.removedSkip += nSkip; cur.removedOnly += nOnly;
    }
  }
  for (const f of files) {
    if (f.isDeleted) {
      if (TEST_EXT_RE.test(f.oldPath)) pushUnique(findings, { file: f.oldPath, kind: 'test_file_deleted', detail: '기존 시험 파일 삭제' });
      continue;
    }
    for (const d of f.addedSkip > f.removedSkip ? f.skipLines : movedMarks(f.hunks, 'skip')) pushUnique(findings, { file: f.file, kind: 'skip_added', detail: d });
    for (const d of f.addedOnly > f.removedOnly ? f.onlyLines : movedMarks(f.hunks, 'only')) pushUnique(findings, { file: f.file, kind: 'only_added', detail: d });
    if (f.isNew) continue;
    if (f.removed > f.added) findings.push({ file: f.file, kind: 'assert_decreased', detail: `단언 ${f.removed}개 삭제 · ${f.added}개 추가(순감소 ${f.removed - f.added})` });
    if (f.removedTests > f.addedTests) findings.push({ file: f.file, kind: 'test_case_removed', detail: `시험 선언 ${f.removedTests}개 삭제 · ${f.addedTests}개 추가(순감소 ${f.removedTests - f.addedTests})` });
  }
  return findings;
}

/** 미추적 새 시험 파일 글 하나를 본다(새 파일이라 skip · only가 있으면 모두 새로 붙인 것이다). */
function analyzeNewFile(rel, text) {
  const findings = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const code = stripCode(line);
    if (count(code, SKIP_RE)) pushUnique(findings, { file: rel, kind: 'skip_added', detail: line.trim().slice(0, 200) });
    if (count(code, ONLY_RE)) pushUnique(findings, { file: rel, kind: 'only_added', detail: line.trim().slice(0, 200) });
  }
  return findings;
}

const stdoutOf = (r) => (typeof r.stdout === 'string' ? r.stdout : Buffer.isBuffer(r.stdout) ? r.stdout.toString('utf8') : '');

/** git이 모르는 새 시험 파일(.js · .mjs · .cjs · .ts · .tsx · .jsx)을 읽어 skip · only를 찾는다. 실패하면 조용히 빈 결과. */
function inspectUntracked({ workDir, env, spawnSyncImpl, timeoutMs }) {
  const findings = [];
  let truncated = false;
  try {
    const r = spawnSyncImpl('git', ['-c', 'core.quotePath=false', '-C', workDir, 'ls-files', '--others', '--exclude-standard', '-z', '--', ...TEST_DIRS], {
      env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, shell: false, maxBuffer: 16 * 1024 * 1024,
    });
    if (!r || r.error || r.signal || r.status !== 0) return { findings, truncated };
    const rels = stdoutOf(r).split('\0').filter((x) => x && TEST_EXT_RE.test(x) && TEST_DIRS.some((d) => x.startsWith(d)) && !x.split('/').includes('..'));
    if (rels.length > MAX_UNTRACKED_FILES) truncated = true;
    const root = path.resolve(workDir);
    for (const rel of rels.slice(0, MAX_UNTRACKED_FILES)) {
      const abs = path.resolve(root, rel);
      if (!abs.startsWith(root + path.sep)) continue;
      let fd = null;
      try {
        const st = fs.lstatSync(abs);
        if (!st.isFile()) continue;
        if (st.size > MAX_UNTRACKED_BYTES) truncated = true;
        const buf = Buffer.alloc(Math.min(st.size, MAX_UNTRACKED_BYTES));
        fd = fs.openSync(abs, 'r');
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        let text = buf.subarray(0, n).toString('utf8');
        if (st.size > MAX_UNTRACKED_BYTES) { const nl = text.lastIndexOf('\n'); text = nl >= 0 ? text.slice(0, nl) : ''; }
        findings.push(...analyzeNewFile(rel, text));
      } catch { /* 읽지 못한 파일은 건너뛴다 */ } finally {
        if (fd !== null) try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
      }
    }
  } catch { /* Fail-Open */ }
  return { findings, truncated };
}

function inspectTestWeakening({ workDir, baseRef = 'origin/master', env = process.env, spawnSyncImpl = spawnSync, timeoutMs = 10_000, spoolDir } = {}) {
  try {
    if (typeof workDir !== 'string' || !workDir) return failOpen();
    if (typeof baseRef !== 'string' || !baseRef || baseRef.startsWith('-')) return failOpen();
    const untracked = inspectUntracked({ workDir, env, spawnSyncImpl, timeoutMs });
    const r = spawnSyncImpl('git', ['-c', 'core.quotePath=false', '-C', workDir, 'diff', '--unified=0', '--no-color', '--no-ext-diff', baseRef, '--', ...TEST_DIRS], {
      env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, shell: false, maxBuffer: 64 * 1024 * 1024,
    });
    if (!r || r.error || r.signal || r.status !== 0) return failOpen();
    let out = stdoutOf(r);
    let truncated = untracked.truncated;
    if (Buffer.byteLength(out, 'utf8') > MAX_DIFF_BYTES) {
      // 앞 512KB만 본다 — 마지막 줄이 잘렸을 수 있으니 마지막 줄바꿈까지만 쓴다.
      out = Buffer.from(out, 'utf8').subarray(0, MAX_DIFF_BYTES).toString('utf8');
      const nl = out.lastIndexOf('\n');
      out = nl >= 0 ? out.slice(0, nl) : '';
      truncated = true;
    }
    const findings = [...analyzeDiff(out), ...untracked.findings];
    capturePrivateDecision(() => {
      const counts = new Map();
      for (const { kind } of untracked.findings) counts.set(kind, (counts.get(kind) ?? 0) + 1);
      const summary = [...counts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      const diffDigest = sha256Hex(summary.length ? out + '\0' + JSON.stringify(summary) : out);
      return {
        source: 'test_weakening_guard', businessUnit: 'CORE_OPS', taskSignature: 'guard.test_weakening.verdict',
        executionLayer: 'L0_CODE', provider: 'internal-test-weakening-guard',
        stateSnapshot: { diffDigest, findingCount: Math.min(999, findings.length), truncated: Boolean(truncated) },
        candidateActions: ['clean', 'weakened'],
        chosenAction: {
          verdict: findings.length ? 'weakened' : 'clean',
          kinds: [...new Set(findings.map(f => f.kind).filter(k => /^[a-z_]{1,32}$/.test(k)))].sort(),
        },
        seed: `test_weakening:${diffDigest}:${findings.length}:${truncated ? '1' : '0'}`,
      };
    }, spoolDir);
    return { ran: true, weakened: findings.length > 0, truncated, findings };
  } catch {
    return failOpen();
  }
}

module.exports = { inspectTestWeakening, analyzeDiff, analyzeNewFile, stripCode, MAX_DIFF_BYTES, MAX_UNTRACKED_FILES, MAX_UNTRACKED_BYTES };
