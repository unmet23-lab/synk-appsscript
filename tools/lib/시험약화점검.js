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
 * 수정된 시험은 두 판 전체를 비교한다(최대 50개, 한 판에 128KB). 두 판을 얻을 수 없으면 각 헝크 양쪽을 따로 읽는다.
 * diff가 512KB를 넘으면 앞부분만 보고 truncated: true를 돌려준다(GA6).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseNativeMode, runNativeCommandSync, nativeResult } = require('./cortex-native-bridge.cjs');
const { assertNoSymlinkChain, sha256Hex } = require('./cortex-common.cjs');
const { capturePrivateDecision } = require('./고유학습포집.js');

const MAX_DIFF_BYTES = 512 * 1024;
const MAX_FILES = 50;
const MAX_FILE_BYTES = 128 * 1024;
const TEST_DIRS = ['tests/', 'desktop/tests/'];
const TEST_EXT_RE = /\.[cm]?[jt]sx?$/i;

const SKIP_RE = /\.skip\s*\(|\{\s*skip\s*:\s*true\b/g;
const ONLY_RE = /\.only\s*\(/g;
const ASSERT_RE = /\bassert\s*\.|\bassert\s*\(|\bexpect\s*\(/g;
const ANY_DECL_RE = /(?:^|[^.\w$])(?:test|it|describe|suite)(?:\.\w+)?\s*\(\s*/g;
// 부분 헝크의 문장 경계는 cortex-lex의 fragment와 맞춘다.
const REGEX_PREFIX = '(,=:[!&|?{};>+-*';
const REGEX_WORD_RE = /(?:^|[^\w$])(?:return|throw|case|yield|await|typeof)$/;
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

function possibleOpener(prefix) {
  const s = prefix.trimEnd();
  return !s || REGEX_PREFIX.includes(s.at(-1)) || REGEX_WORD_RE.test(s);
}

// 부분 헝크에서 닫힘으로 보이는 정규식이나 glob은 건너뛰고, 독립된 다음 주석 앞에서 멈춘다.
function fragmentEnd(lines, start) {
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].body.split('//', 1)[0];
    const end = line.indexOf('*/');
    if (end >= 0 && !/['"`/]/.test(line.slice(0, end))) return i;
    for (const m of line.matchAll(/\/\*/g)) {
      if (possibleOpener(line.slice(0, m.index))) return -1;
    }
  }
  return -1;
}

/** 한 줄의 문자열과 주석을 걷어 내고 정규식은 공백으로 바꾼다. */
function stripCode(line) {
  return scanCode(line).code;
}

/** stripCode 결과(code)와 함께, code 안 여는 따옴표 자리 → 문자열 원문(strings)을 돌려준다(시험 제목을 읽는 데 쓴다). */
function scanCode(line, context) {
  const s = String(line);
  const strings = new Map();
  const fullFile = context?.fullFile === true;
  let start = 0;
  let at = 0;
  let out = '';
  let q = fullFile ? context.quote : null;
  if (q) at = -1;
  let i = 0;
  let regexAllowed = true;
  if (context?.lines && context.closeLine > context.index) return { code: ' '.repeat(s.length), strings };
  if (context?.block || (context?.lines && context.closeLine === context.index)) {
    const end = s.indexOf('*/');
    if (end < 0) return { code: '', strings };
    context.block = false;
    i = end + 2;
    if (context.lines) out = ' '.repeat(i);
  } else if (!fullFile && /^\s*\*(?!\/)/.test(s)) {
    const end = s.indexOf('*/');
    if (end < 0) return { code: '', strings };
    i = end + 2;
  }
  for (; i < s.length; i += 1) {
    const c = s[i];
    if (q) {
      if (c === '\\') { i += 1; continue; }
      if (c === q) { strings.set(at, s.slice(start, i)); q = null; out += c; regexAllowed = false; }
      continue;
    }
    if (!fullFile && c === '*' && s[i + 1] === '/') {
      out = '';
      strings.clear();
      regexAllowed = true;
      i++;
      continue;
    }
    if (c === '/' && s[i + 1] === '/') break;
    if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      if (end < 0) {
        if (fullFile) context.block = true;
        else if (context?.lines && (regexAllowed || !s.slice(0, i).trim())) {
          context.closeLine = fragmentEnd(context.lines, context.index);
        }
        if (context?.lines) out += ' '.repeat(s.length - i);
        break;
      }
      i = end + 1;
      out += ' ';
      continue;
    }
    if (c === '/' && regexAllowed) {
      const end = regexEnd(s, i);
      regexAllowed = false;
      if (end > 0) { i = end; out += ' '; continue; }
    }
    if (c === '\'' || c === '"' || c === '`') {
      q = c; start = i + 1; at = out.length;
    } else if (/[a-zA-Z_$]/.test(c)) {
      const first = i;
      while (i + 1 < s.length && /[\w$]/.test(s[i + 1])) i++;
      const word = s.slice(first, i + 1);
      regexAllowed = REGEX_WORD_RE.test(word);
      out += word;
      continue;
    } else if (!/\s/.test(c)) regexAllowed = REGEX_PREFIX.includes(c);
    out += c;
  }
  if (fullFile) context.quote = q === '`' || (q && /\\$/.test(s)) ? q : null;
  return { code: out, strings };
}

const MARKS = [['skip', SKIP_RE], ['only', ONLY_RE]];

/**
 * 한 줄의 시험 선언(test · it · describe · suite)을 decls에 { title, skip, only }로 더한다. skip · only에는 표시가 붙은 줄을 적는다.
 * 선언 앞이나 선언 없는 줄의 표시(t.skip() · 다음 줄의 { skip: true })는 같은 hunk · 같은 부호의 직전 선언에 붙이고, 없으면 제목 없는 선언으로 둔다.
 */
function collectDecls(decls, { code, strings }, body, changed, exposed) {
  const detail = body.trim().slice(0, 200);
  const found = [...code.matchAll(ANY_DECL_RE)];
  const mark = (decl, part) => { for (const [k, re] of MARKS) if (!decl[k] && count(part, re)) decl[k] = detail; };
  const lead = code.slice(0, found.length ? found[0].index : code.length);
  if (changed && MARKS.some(([, re]) => count(lead, re))) {
    if (!decls.length) decls.push({ title: null, skip: null, only: null });
    const decl = decls.at(-1);
    if (exposed) decl.exposed = true;
    mark(decl, lead);
  }
  found.forEach((m, i) => {
    const decl = { title: strings.get(m.index + m[0].length) ?? null, skip: null, only: null, exposed };
    if (changed) mark(decl, code.slice(m.index, i + 1 < found.length ? found[i + 1].index : code.length));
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
      if (a[key] && (a.exposed || plainRemoved.has(a.title) || (aligned ? !removed[i][key] : grew))) out.push(a[key]);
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

function counts() {
  return { assertions: 0, tests: 0, marks: { skip: 0, only: 0 }, lines: { skip: [], only: [] } };
}

// 문맥 줄은 반대편 마스킹 결과보다 더 드러난 토큰만 센다.
function addLine(total, body, code, other = '') {
  if (code === other) return false;
  const delta = re => Math.max(0, count(code, re) - count(other, re));
  total.assertions += delta(ASSERT_RE);
  total.tests += delta(TEST_DECL_RE);
  let marked = false;
  for (const [key, re] of MARKS) {
    const n = delta(re);
    if (n) {
      total.marks[key] += n;
      const detail = body.trim().slice(0, 200);
      for (let i = 0; i < n; i++) total.lines[key].push(detail);
      marked = true;
    }
  }
  return marked;
}

function fullCounts(text) {
  const total = counts(), context = { fullFile: true };
  for (const body of text.split(/\r?\n/)) addLine(total, body, scanCode(body, context).code);
  return total;
}

function scanSide(lines, fullFile = false) {
  const context = { lines, closeLine: -1, fullFile };
  return lines.map(({ body, changed }, index) => {
    context.index = index;
    return { body, changed, ...scanCode(body, context) };
  });
}

function countSide(lines, opposite, total) {
  const context = opposite.filter(line => !line.changed);
  const decls = [];
  let index = 0;
  for (const line of lines) {
    const other = line.changed ? '' : context[index++].code;
    const marked = addLine(total, line.body, line.code, other);
    collectDecls(decls, line, line.body, line.changed || marked, !line.changed && marked);
  }
  return decls;
}

function addedLines(before, after) {
  const old = new Map();
  for (const line of before) old.set(line, (old.get(line) || 0) + 1);
  return after.filter(line => {
    if (!old.get(line)) return true;
    old.set(line, old.get(line) - 1);
    return false;
  });
}

/** 전체 파일이 있으면 두 판의 총수를 비교하고 헝크는 표시가 다른 시험으로 옮겨 갔는지 판정할 때 쓴다. */
function analyzeDiffJs(diffText, pairs = []) {
  const findings = [];
  const files = new Map();
  let cur, pendingOld, hunk;
  let inHeader = false;
  function flushHunk() {
    if (!hunk) return;
    const before = scanSide(hunk.before);
    const after = scanSide(hunk.after, cur.isNew && TEST_EXT_RE.test(cur.file));
    cur.hunks.push({
      removed: countSide(before, after, cur.removed),
      added: countSide(after, before, cur.added),
    });
    hunk = null;
  }
  for (const line of String(diffText || '').split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      flushHunk();
      cur = null; pendingOld = undefined; inHeader = true;
      continue;
    }
    if (line.startsWith('@@')) {
      flushHunk();
      inHeader = false;
      if (cur) hunk = { before: [], after: [] };
      continue;
    }
    if (inHeader && line.startsWith('--- ')) { pendingOld = line.slice(4); continue; }
    if (inHeader && line.startsWith('+++ ') && pendingOld !== undefined) {
      const oldPath = pathFromHeader(pendingOld);
      const newPath = pathFromHeader(line.slice(4));
      cur = {
        file: newPath || oldPath || '(알 수 없음)', isNew: oldPath === null, isDeleted: newPath === null && oldPath !== null,
        removed: counts(), added: counts(), hunks: [],
      };
      files.set(cur.file, cur);
      pendingOld = undefined;
      continue;
    }
    if (!hunk) continue;
    const sign = line[0];
    const row = { body: line.slice(1), changed: sign !== ' ' };
    if (sign === '-' || sign === ' ') hunk.before.push(row);
    if (sign === '+' || sign === ' ') hunk.after.push(row);
  }
  flushHunk();
  // 512KB 경계 뒤에 있어 헝크가 잘린 파일도 완전한 두 판이 있으면 검사한다.
  for (const { rel, before, after } of pairs) {
    const f = files.get(rel) || { file: rel, hunks: [] };
    f.removed = fullCounts(before);
    f.added = fullCounts(after);
    files.set(rel, f);
  }
  for (const { file, isDeleted, isNew, removed, added, hunks } of files.values()) {
    if (isDeleted) {
      if (TEST_EXT_RE.test(file)) pushUnique(findings, { file, kind: 'test_file_deleted', detail: '기존 시험 파일 삭제' });
      continue;
    }
    for (const [key] of MARKS) {
      if (!added.marks[key] || added.marks[key] < removed.marks[key]) continue;
      const visible = new Set(added.lines[key]);
      const changes = added.marks[key] > removed.marks[key]
        ? addedLines(removed.lines[key], added.lines[key]) : movedMarks(hunks, key).filter(line => visible.has(line));
      for (const detail of changes) pushUnique(findings, { file, kind: key + '_added', detail });
    }
    if (isNew) continue;
    for (const [key, kind, label] of [['assertions', 'assert_decreased', '단언'], ['tests', 'test_case_removed', '시험 선언']]) {
      const a = removed[key], b = added[key];
      if (a > b) findings.push({ file, kind, detail: `${label} ${a}개 삭제 · ${b}개 추가(순감소 ${a - b})` });
    }
  }
  return findings;
}

/** 미추적 새 시험 파일 글 하나를 본다(새 파일이라 skip · only가 있으면 모두 새로 붙인 것이다). */
function analyzeNewFileJs(rel, text) {
  const findings = [], context = { fullFile: true };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const { code } = scanCode(line, context);
    if (count(code, SKIP_RE)) pushUnique(findings, { file: rel, kind: 'skip_added', detail: line.trim().slice(0, 200) });
    if (count(code, ONLY_RE)) pushUnique(findings, { file: rel, kind: 'only_added', detail: line.trim().slice(0, 200) });
  }
  return findings;
}

function analyzeChanges(diffText, newFiles, env = process.env, pairs = []) {
  const { findings } = nativeResult(runNativeCommandSync({
    cmd: 'diff-test-weakening', checkCommand: true, env, payload: { diffText, newFiles, pairs },
    jsFallback: () => ({ findings: [...analyzeDiffJs(diffText, pairs), ...newFiles.flatMap(f => analyzeNewFileJs(f.rel, f.text))] }),
  }));
  return findings;
}

function analyzeDiff(diffText) {
  if (parseNativeMode() !== 'require') return analyzeDiffJs(diffText);
  return analyzeChanges(String(diffText || ''), []);
}

function analyzeNewFile(rel, text) {
  if (parseNativeMode() !== 'require') return analyzeNewFileJs(rel, text);
  return analyzeChanges('', [{ rel, text: String(text || '') }]);
}

const stdoutOf = (r) => (typeof r.stdout === 'string' ? r.stdout : Buffer.isBuffer(r.stdout) ? r.stdout.toString('utf8') : '');

function testPath(rel) {
  return TEST_DIRS.some(d => rel.startsWith(d)) && !rel.includes('\\') && !rel.split('/').includes('..');
}

// 상위 폴더의 링크도 거부하고, 파일 크기가 바뀌더라도 상한 너머로 읽지 않는다.
function readWorkFile(root, rel, allowPartial) {
  const abs = path.resolve(root, rel);
  assertNoSymlinkChain(root, abs);
  const st = fs.lstatSync(abs);
  if (!st.isFile()) return {};
  const truncated = st.size > MAX_FILE_BYTES;
  if (truncated && !allowPartial) return { truncated };
  const buf = Buffer.alloc(Math.min(st.size, MAX_FILE_BYTES));
  const fd = fs.openSync(abs, 'r');
  try {
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    if (n !== buf.length || fs.fstatSync(fd).size !== st.size) return { truncated: true };
    let text = buf.toString('utf8');
    if (truncated) text = text.slice(0, Math.max(0, text.lastIndexOf('\n')));
    return { text, truncated };
  } finally { fs.closeSync(fd); }
}

/** 미추적 시험은 상한까지 읽되 마지막에 끊긴 줄은 제외한다. */
function inspectUntracked({ workDir, env, spawnSyncImpl, timeoutMs }) {
  const newFiles = [];
  let truncated = false;
  try {
    const r = spawnSyncImpl('git', ['-c', 'core.quotePath=false', '-C', workDir, 'ls-files', '--others', '--exclude-standard', '-z', '--', ...TEST_DIRS], {
      env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, shell: false, maxBuffer: 16 * 1024 * 1024,
    });
    if (!r || r.error || r.signal || r.status !== 0) return { newFiles, truncated };
    const rels = stdoutOf(r).split('\0').filter(rel => testPath(rel) && TEST_EXT_RE.test(rel));
    truncated = rels.length > MAX_FILES;
    for (const rel of rels.slice(0, MAX_FILES)) {
      try {
        const file = readWorkFile(workDir, rel, true);
        if (file.truncated) truncated = true;
        if (file.text !== undefined) newFiles.push({ rel, text: file.text });
      } catch { /* 읽지 못한 파일은 건너뛴다 */ }
    }
  } catch { /* Fail-Open */ }
  return { newFiles, truncated };
}

function inspectPairs({ workDir, baseRef, env, spawnSyncImpl, timeoutMs }) {
  const pairs = [];
  let truncated = false;
  const git = (args, maxBuffer) => spawnSyncImpl('git', ['-c', 'core.quotePath=false', '-C', workDir, ...args], {
    env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, shell: false, maxBuffer,
  });
  try {
    const r = git(['diff', '--name-status', '--no-renames', '-z', '--no-ext-diff', baseRef, '--', ...TEST_DIRS], 16 * 1024 * 1024);
    if (!r || r.error || r.signal || r.status !== 0) return { pairs, truncated: r?.error?.code === 'ENOBUFS' };
    const fields = stdoutOf(r).split('\0');
    let files = 0;
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const rel = fields[i + 1];
      if (fields[i] !== 'M' || !testPath(rel) || !/\.(?:[cm]?js|ts|tsx|jsx)$/i.test(rel)) continue;
      if (++files > MAX_FILES) { truncated = true; break; }
      try {
        const file = readWorkFile(workDir, rel, false);
        if (file.truncated) truncated = true;
        if (file.text === undefined) continue;
        const old = git(['show', baseRef + ':' + rel], MAX_FILE_BYTES);
        if (old?.error?.code === 'ENOBUFS') truncated = true;
        if (!old || old.error || old.signal || old.status !== 0) continue;
        const before = stdoutOf(old);
        if (Buffer.byteLength(before) > MAX_FILE_BYTES) { truncated = true; continue; }
        pairs.push({ rel, before, after: file.text });
      } catch { /* 두 판을 얻지 못한 이 파일만 헝크로 검사한다. */ }
    }
  } catch { /* 경로 목록을 읽지 못해도 헝크 검사는 계속한다. */ }
  return { pairs, truncated };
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
    const { pairs, truncated: pairsTruncated } = inspectPairs({ workDir, baseRef, env, spawnSyncImpl, timeoutMs });
    let truncated = untracked.truncated || pairsTruncated;
    if (Buffer.byteLength(out, 'utf8') > MAX_DIFF_BYTES) {
      // 앞 512KB만 본다 — 마지막 줄이 잘렸을 수 있으니 마지막 줄바꿈까지만 쓴다.
      out = Buffer.from(out, 'utf8').subarray(0, MAX_DIFF_BYTES).toString('utf8');
      const nl = out.lastIndexOf('\n');
      out = nl >= 0 ? out.slice(0, nl) : '';
      truncated = true;
    }
    const findings = analyzeChanges(out, untracked.newFiles, env, pairs);
    const newPaths = new Set(untracked.newFiles.map(f => f.rel));
    const features = { findingCount: Math.min(999, findings.length), truncated: Boolean(truncated) };
    const verdict = findings.length ? 'weakened' : 'clean';
    let digest;
    const diffKey = () => {
      if (digest) return digest;
      const counts = new Map();
      for (const { file, kind } of findings) if (newPaths.has(file)) counts.set(kind, (counts.get(kind) ?? 0) + 1);
      const summary = [...counts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      digest = sha256Hex(summary.length ? out + '\0' + JSON.stringify(summary) : out);
      return digest;
    };
    capturePrivateDecision(() => {
      const diffDigest = diffKey();
      return {
        source: 'test_weakening_guard', businessUnit: 'CORE_OPS', taskSignature: 'guard.test_weakening.verdict',
        executionLayer: 'L0_CODE', provider: 'internal-test-weakening-guard',
        stateSnapshot: { diffDigest, ...features },
        candidateActions: ['clean', 'weakened'],
        chosenAction: {
          verdict,
          kinds: [...new Set(findings.map(f => f.kind).filter(k => /^[a-z_]{1,32}$/.test(k)))].sort(),
        },
        seed: `test_weakening:${diffDigest}:${findings.length}:${truncated ? '1' : '0'}`,
      };
    }, spoolDir);
    try {
      require('./관문고유진단.js').기록관문자문통계({
        profile: 'testWeakening', env, features, actualVerdict: verdict,
        key: `test_weakening:${diffKey()}:${findings.length}:${truncated ? '1' : '0'}`,
      });
    } catch { /* 자문 실패로 실제 지적이 사라지면 안 된다. */ }
    return { ran: true, weakened: findings.length > 0, truncated, findings };
  } catch {
    return failOpen();
  }
}

module.exports = { inspectTestWeakening, analyzeDiff, analyzeNewFile, stripCode, MAX_DIFF_BYTES,
  MAX_UNTRACKED_FILES: MAX_FILES, MAX_UNTRACKED_BYTES: MAX_FILE_BYTES };
