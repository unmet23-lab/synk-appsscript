#!/usr/bin/env node
// node tools/정리경로점검.mjs [--대조]
// 12월 14일 정리한 파일의 이름만 가져온다. 예전 본문을 열지 않는다.
// 현재 인덱스의 실행 코드·시험·작업 지침에서 정적 경로를 찾는다. 동적 로더는 살생부검증이 맡는다.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import bridge from './lib/cortex-native-bridge.cjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const cleanup = '7742dfc723ea5f45b444cd6e6c7bb3b6ccff0ae2';
// 인덱스와 커밋만 조회한다. 부분 체크아웃에서 생략한 파일의 디스크 존재 여부는 검사하지 않는다.
const exec = ({ cwd, env }, args, input) => execFileSync('git', ['-c', 'core.sparseCheckout=false', ...args], { cwd, env, input, windowsHide: true,
  stdio: ['pipe','pipe','inherit'], maxBuffer: 320 * 1024 * 1024 });
const git = (options, ...args) => exec(options, args).toString().split('\0').filter(Boolean);

export function normalize(file, text) {
  const dir = path.posix.dirname(file);
  const escapes = [];
  if (/\\u[\da-f]{4}/i.test(text)) {
    for (const line of text.split('\n')) {
      if (/\\u[\da-f]{4}/i.test(line)) escapes.push(line.replace(/\\u([\da-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
  }
  const percent = [text, ...escapes].join('\n').replace(/(?:%[\da-f]{2})+/gi, s => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  const slash = s => s.replace(/\\+(?=["'`])/g, '').replace(/\\+/g, '/');
  // Windows의 한 겹 역슬래시와 JSON의 제어 이스케이프를 한 가지 해석으로 덮지 않는다.
  const plain = slash(percent);
  const controls = [];
  if (/\\[nrt]/.test(percent)) {
    for (const line of percent.split('\n')) {
      if (!/\\[nrt]/.test(line)) continue;
      const cooked = slash(line.replace(/\\([\\nrt])/g, (_, ch) => ch === '\\' ? '/' : ' '));
      if (cooked !== slash(line)) controls.push(cooked);
    }
  }
  const decoded = [plain, ...controls].join('\n');
  const modules = [];
  const calls = /\b(?:require(?:\.resolve)?|import)\s*\(\s*(['"])(\.\.?\/[^'"\n\r]+)\1\s*\)|\b(?:from|import)\s*(['"])(\.\.?\/[^'"\n\r]+)\3/g;
  for (const match of decoded.matchAll(calls)) {
    const base = path.posix.join(dir, match[2] ?? match[4]);
    modules.push(base);
    if (!/\.(?:[mc]?jsx?|tsx?|node|json)$/i.test(base)) {
      for (const suffix of ['.js','.json','.node','.cjs','.mjs','.jsx','.ts','.tsx']) {
        modules.push(base + suffix, path.posix.join(base, 'index' + suffix));
      }
    }
  }
  // 인자 전체를 이어 붙이면 배열의 뒤쪽 상대 경로가 사라진다. 원문과 조립 경로를 따로 본다.
  for (const group of decoded.matchAll(/(?<![\p{L}\p{N}_])(?:['"`][^'"`\r\n,()]+['"`]\s*,\s*)+['"`][^'"`\r\n,()]+['"`]/gu)) {
    const joined = group[0].slice(1,-1).replace(/['"`]\s*,\s*['"`]/g, '/');
    modules.push(path.posix.normalize(joined), path.posix.join(dir, joined));
  }
  // 원문, 저장소 루트 기준, 파일 기준을 독립적으로 색인한다. 경로 본문은 소비하지 않는다.
  // 한 줄에 여러 명령과 링크가 있어도 앞 경로가 다음 경로의 시작을 숨기지 않는다.
  for (const line of decoded.split('\n')) {
    // 설정, HTML 속성과 문자열 안의 접두 없는 파일 이름도 파일 기준 후보로 본다.
    if (line.includes('.')) {
      for (const q of line.matchAll(/(["'`])([^"'`\r\n]*?\.[a-z\d]{1,12})(?:[#?][^"'`\r\n]*)?\1/gi)) {
        if (!q[2].includes('://')) modules.push(path.posix.join(dir, q[2]), path.posix.normalize(q[2]));
      }
    }
    if (!line.includes('/') && !line.includes('](') && !line.includes(']:')) continue;
    const anchored = line.replace(/(?:\$[\w:]+|\$\{[\w:]+\}|[)}"'`])\/((?:\.{1,2}\/)*)/g,
      (_, prefix) => {
        const base = path.posix.join(dir, prefix, './');
        return ' ' + (base === './' ? '' : base);
      });
    if (anchored !== line) modules.push(anchored);
    const cwdForm = line
      .replace(/https?:\/\/(?:github\.com\/[^\s/]+\/[^\s/]+\/(?:blob|tree|raw)|raw\.githubusercontent\.com\/[^\s/]+\/[^\s/]+)\/[^\s/]+\//gi, ' ')
      .replace(/\/SYNK-appsscript\//gi, ' ')
      .replace(/\$[\w:]+\//g, ' ')
      .replace(/(^|[^\p{L}\p{N}_.\/-])(?:\/|\.\.?\/)+/gu, '$1 ');
    if (cwdForm !== line) modules.push(cwdForm);
    // %29와 %23을 포함한 파일 이름도 그대로 둔다. 링크의 접두만 바꾼다.
    const relative = line
      .replace(/(\]\(<?|\]:[ \t]+<?)(?![a-z]+:|[\/< \t]|\.\.?\/)/gi,
        (_, open) => open + (dir === '.' ? '' : dir + '/'))
      .replace(/(^|[\s('"`=:<>]|\]\(<?)((?:\.\.?\/)+)(?!\.\.?\/)/g, (_, quote, prefix) => {
        const base = path.posix.join(dir, prefix);
        return quote + (base === './' ? '' : base);
      });
    if (relative !== line && relative !== cwdForm) modules.push(relative);
  }
  return [decoded, ...modules].join('\n');
}

export function sources(entries = git({ cwd: repo }, 'ls-files','-s','-z')) {
  return entries.flatMap(entry => {
    const m = /^100(?:644|755) ([0-9a-f]{40}) 0\t(.+)$/s.exec(entry);
    if (!m) return [];
    const [, hash, file] = m;
    const code = /^(?:(?:tools|tests|packages|desktop|\.github|\.claude|experiences\/[^/]+\/(?:src|scripts))\/|[^/]+$)/.test(file)
      && /\.(?:[mc]?jsx?|tsx?|py|rs|sh|ps1|ya?ml|json|toml|html|bat|cmd|css|gs)$/i.test(file)
      && !/(?:^|\/)(?:package-lock\.json$|vendor\/|dist\/|node_modules\/)/.test(file);
    const guide = /^(?:(?:AGENTS|DESIGN|README|CLAUDE)\.md|\.githooks\/[^/]+|(?:tools|tests|packages)\/(?:[^/]+\/)*README\.md|docs\/(?:문서_지도|AI_운영원칙|오리진\/[^/]+)\.md|docs\/현장카드\/[^/]+\.json|\.claude\/.+\.md)$/.test(file);
    return code || (guide && !/(?:^|\/)(?:vendor|dist|node_modules)\//.test(file)) ? [{ file, hash }] : [];
  });
}

// cat-file은 작업 트리 밖 링크를 따라가지 않고 인덱스에 기록된 바이트만 반환한다.
function readIndex(files, options) {
  const data = exec(options, ['cat-file', '--batch'], files.map(f => f.hash + '\n').join(''));
  return parseIndex(files, data);
}

export function parseIndex(files, data) {
  let offset = 0;
  const texts = files.map(({ file, hash }) => {
    const end = data.indexOf(10, offset);
    const [oid, type, size] = data.toString('ascii', offset, end).split(' ');
    const next = end + 1 + Number(size);
    if (end < offset || oid !== hash || type !== 'blob' || data[next] !== 10) throw Error('INDEX_BLOB_INVALID');
    offset = next + 1;
    return Buffer.from(normalize(file, data.toString('utf8', end + 1, next)));
  });
  assert.equal(offset, data.length);
  return texts;
}

function includesPath(text, needle) {
  const within = b => b === 45 || b === 46 || b === 47 || b === 95 ||
    (b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122);
  let start = -1;
  while ((start = text.indexOf(needle, start + 1)) >= 0) {
    const end = start + needle.length;
    if (!within(text[start - 1]) && (!within(text[end]) ||
        (text[end] === 46 && !within(text[end + 1])))) return true;
  }
  return false;
}

export function reference(paths, texts) {
  const hits = [];
  const needles = paths.map(x => Buffer.from(x));
  for (const [i, text] of texts.entries()) {
    for (const [j, needle] of needles.entries()) if (includesPath(text, needle)) hits.push([i, j]);
  }
  return hits;
}

function measured(run) {
  const t = performance.now(), hits = run();
  return { hits, ms: Math.round(performance.now() - t) };
}

export function checkedMatches(hits, files, paths) {
  if (!Array.isArray(hits)) throw Error('INVALID_SCAN_RESULT');
  return hits.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)
        || !files[pair[0]] || !paths[pair[1]]) throw Error('INVALID_SCAN_RESULT');
    return { file: files[pair[0]].file, path: paths[pair[1]] };
  });
}

export function batchHeader(paths, texts) {
  return Buffer.from(JSON.stringify({ paths, sizes: texts.map(t => t.length) }) + '\n');
}

// Older pins can still match the normalized texts in bounded JSON frames.
function scanner(paths, { cwd, env, pinsPath, binDir }) {
  if (!bridge.verifyForCommand(pinsPath, binDir, 'retired-paths').available) return null;
  return input => {
    const hits = [];
    // Keep the JSON frame and its UTF-8 copy bounded even on large checkouts.
    for (let start = 0; start < input.length;) {
      let end = start, bytes = 0;
      while (end < input.length && bytes < (16 << 20)) bytes += input[end++].length;
      const payload = { paths, texts: input.slice(start, end).map(t => t.toString('utf8')) };
      const frame = bridge.runNativeCommandSync({
        cmd: 'retired-paths', payload, workspaceRoot: cwd, timeoutMs: 120_000, checkCommand: true,
        env, pinsPath, binDir, jsFallback: () => null,
      });
      if (frame.meta.engine === 'js') return null;
      const result = bridge.nativeResult(frame);
      if (!frame.ok || !Array.isArray(result?.hits)) throw Error('INVALID_SCAN_RESULT');
      for (const pair of result.hits) {
        if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)
            || pair[0] < 0 || pair[0] >= end - start) throw Error('INVALID_SCAN_RESULT');
        hits.push([start + pair[0], pair[1]]);
      }
      start = end;
    }
    return hits;
  };
}

export function audit(compare = false, {
  cwd = repo, env = process.env, pinsPath, binDir = bridge.defaultNativeBinDir({ env }), deletedPaths,
} = {}) {
  const options = { cwd, env, pinsPath, binDir };
  const mode = bridge.parseNativeMode(env);
  if (compare && mode === 'off') throw Error('COMPARE_REQUIRES_NATIVE');
  const entries = git(options, 'ls-files','-s','-z');
  const tracked = new Set(entries.map(entry => entry.slice(entry.indexOf('\t') + 1)));
  let deleted = deletedPaths;
  if (!Array.isArray(deleted)) {
    deleted = git(options, 'diff-tree','-r','--no-commit-id','--diff-filter=D','--name-only','-z',cleanup);
    if (deleted.length !== 1446) throw Error('CLEANUP_COMMIT_MISSING');
  }
  const paths = deleted.filter(p => !tracked.has(p));
  const files = sources(entries);
  if (!files.length || !paths.length) throw Error('EMPTY_SCAN');
  if (paths.some(p => /%[\da-f]{2}|\\/i.test(p) || p.normalize('NFC') !== p)) throw Error('UNSUPPORTED_DELETED_NAME');

  const start = performance.now();
  // The bridge checks command support before sending the request. Only auto
  // can return null here. A rejected input is never retried as another scan.
  let scanned = mode === 'off' || (compare && !bridge.retiredPathsScan) ? null
    : bridge.retiredPathsScan({ paths, files, workspaceRoot: cwd, env, pinsPath, binDir });
  let rustMs = scanned ? Math.round(performance.now() - start) : undefined;
  const legacy = mode !== 'off' && (!scanned || compare) ? scanner(paths, options) : null;
  let jsMs;
  if (!scanned || compare) {
    const texts = readIndex(files, options);
    const bytes = texts.reduce((n, t) => n + t.length, 0);
    if (!scanned && legacy) {
      const run = measured(() => legacy(texts));
      if (run.hits) {
        scanned = { hits: run.hits, bytes };
        rustMs = run.ms;
      }
    }
    if (compare && (!scanned || rustMs === undefined)) throw Error('COMPARE_REQUIRES_NATIVE');
    if (!scanned || compare) {
      const before = measured(() => reference(paths, texts));
      jsMs = before.ms;
      if (scanned) {
        assert.deepEqual(scanned.hits, before.hits);
        assert.equal(scanned.bytes, bytes);
      } else {
        scanned = { hits: before.hits, bytes };
      }
    }
  }
  // 실제 삭제 경로를 메모리에서만 각기 한 문서에 넣어 적중과 문서 번호까지 대조한다.
  if (compare) {
    const probes = paths.map(p => Buffer.from('[' + p + '] ' + p));
    const expected = reference(paths, probes);
    const seen = new Set(expected.map(([i, j]) => i === j ? i : -1));
    assert.ok(paths.every((_, i) => seen.has(i)));
    const actual = legacy?.(probes);
    if (!actual) throw Error('COMPARE_REQUIRES_NATIVE');
    assert.deepEqual(actual, expected);
  }
  const matches = checkedMatches(scanned.hits, files, paths);
  const selected = new Set(files.map(f => f.file));
  const excluded = {};
  for (const p of tracked) if (!selected.has(p)) {
    const ext = path.posix.extname(p) || '(none)';
    excluded[ext] = (excluded[ext] ?? 0) + 1;
  }
  return { deleted: deleted.length, absent: paths.length, tracked: tracked.size, files: files.length,
    positiveChecks: compare ? paths.length : undefined, bytes: scanned.bytes,
    rustMs, jsMs, matches, excluded };
}

if (typeof import.meta.main !== 'boolean') throw Error('SCAN_NODE_RUNTIME_UNSUPPORTED');
if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--대조')) throw Error('BAD_ARGS');
  const report = audit(args.length === 1);
  console.log(JSON.stringify(report, null, 2));
  if (report.matches.length) process.exitCode = 1;
}
