'use strict';
// 토큰 제외 이어 하기 (RECOVERY_VAULT_AND_CONTINUITY_DESIGN.md 3.2): .env의 키 이름 체크리스트, Claude 프로젝트 기억과 AI 스킬 참고
// 사본, 최근 AI 대화 세션 고르기, Git 저장소의 가벼운 상태. 값 · 로그인 토큰 · 비밀 모양 글은 어떤 결과에도 담지 않는다. 스킬과 훅이
// 든 문서는 라이브 실행 자리가 아니라 「따로 둔 것/AI 스킬」 참고 자리로만 간다(Fable D3).
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile, spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
const { looksSecret } = require('./move-apps.cjs');

const MiB = 1024 * 1024;
// The walk's own default stays private (Fable P3): the exported SKIP_DIRS is a copy, so changing it changes no walk.
const DEFAULT_SKIP_DIRS = new Set(['node_modules', '.git', '.tmp']);
const SKIP_DIRS = new Set(DEFAULT_SKIP_DIRS);
const ENV_NAME = /^\.env(?:\..+)?$/i;
const KEY = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const SIDE_MEMORY = '따로 둔 것/AI 기억';
const SIDE_SKILLS = '따로 둔 것/AI 스킬';
const slash = p => p.split(path.sep).join('/');
const lstat = p => fs.lstat(p).catch(() => null);
/** The error a cancelled collection ends with (`signal` aborted): the window's 「그만두기」 on the continuity scan. */
const canceled = () => Object.assign(new Error('작업이 취소되었습니다.'), { code: 'CANCELED' });
const stopIfAborted = signal => { if (signal?.aborted) throw canceled(); };

/**
 * Whether the start folder `base` and every folder from it down to `target` is a real folder — no symbolic link or
 * junction anywhere on the way (GA12: a `.claude` that is itself a junction to another drive is never read through).
 * A part that is not there yet ends the check with false: there is nothing to read.
 */
async function chainFree(base, target = base) {
  const from = path.resolve(base), to = path.resolve(target);
  const rel = path.relative(from, to);
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return false;
  let cur = from;
  for (const part of ['', ...(rel ? rel.split(path.sep) : [])]) {
    if (part) cur = path.join(cur, part);
    const st = await lstat(cur);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return false;
  }
  return true;
}

/** Folders under `root` (no links or junctions, none of `skip`), files handed to `onFile(abs, stat, rel)`. */
async function walk(root, { skip = DEFAULT_SKIP_DIRS, maxDepth = 16, maxEntries = 200000, onFile, onDir, signal }) {
  stopIfAborted(signal);
  const top = await lstat(root);
  stopIfAborted(signal);
  if (!top || top.isSymbolicLink() || !top.isDirectory()) return { truncated: false };
  let seen = 0, truncated = false;
  const queue = [[root, 0]];
  while (queue.length) {
    stopIfAborted(signal);
    const [dir, depth] = queue.shift();
    let names;
    try { names = await fs.readdir(dir, { withFileTypes: true }); } catch { stopIfAborted(signal); continue; }
    stopIfAborted(signal);
    if (onDir && (await onDir(dir, names)) === false) continue;
    for (const d of names) {
      if (++seen > maxEntries) { stopIfAborted(signal); truncated = true; return { truncated }; }
      const abs = path.join(dir, d.name);
      if (d.isSymbolicLink()) continue;
      // r5 GB10: a folder past the depth limit is told as a cut walk, not passed over in silence.
      if (d.isDirectory()) { if (!skip.has(d.name.toLowerCase())) { if (depth < maxDepth) queue.push([abs, depth + 1]); else truncated = true; } continue; }
      if (!d.isFile()) continue;
      stopIfAborted(signal);
      const st = await lstat(abs);
      stopIfAborted(signal);
      if (!st || st.isSymbolicLink() || !st.isFile()) continue;
      if ((await onFile(abs, st, slash(path.relative(root, abs)))) === false) { stopIfAborted(signal); return { truncated: true }; }
      stopIfAborted(signal);
    }
  }
  stopIfAborted(signal);
  return { truncated };
}

/**
 * The key names one .env dialect reads (r3 GA13 · Fable 축 4). `escapes: false` is Node's own parser (`--env-file`,
 * util.parseEnv): no escape inside quotes, a quote that does not close on its line reaches to the same quote anywhere
 * later. `escapes: true` is the dotenv-style reading that keeps a value open longest: `\` escapes the next character (\"
 * \' \` \\). Both: a quote never closed before the end of the file ends at its own line, so it swallows no key after it.
 */
function envKeysByDialect(text, escapes) {
  // r5 GB1: only CRLF is a line end — a lone CR stays inside its value, as Node's util.parseEnv reads it.
  const s = String(text).replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const keys = [];
  for (let i = 0; i < s.length;) {
    let eol = s.indexOf('\n', i); if (eol < 0) eol = s.length;
    const m = /^\s*(?:export\s+)?([^\s=#]+)\s*=/.exec(s.slice(i, eol));
    if (!m) { i = eol + 1; continue; }
    if (KEY.test(m[1]) && !keys.includes(m[1])) keys.push(m[1]);
    let j = i + m[0].length;
    while (j < eol && (s[j] === ' ' || s[j] === '\t')) j++;
    const q = s[j];
    if (q !== '"' && q !== "'" && q !== '`') { i = eol + 1; continue; }
    let close = -1;
    for (let k = j + 1; k < s.length; k++) {
      if (escapes && s[k] === '\\') { k++; continue; }
      if (s[k] === q) { close = k; break; }
    }
    if (close < 0) { i = eol + 1; continue; }
    const after = s.indexOf('\n', close);
    i = after < 0 ? s.length : after + 1;
  }
  return keys;
}
// npm dotenv's own line rule (lib/main.js LINE, r4 GB1), used as written: inside quotes `\"` never closes, whatever number
// of backslashes is before it, so `MESSAGE="start\\"` goes on over the next lines to a later closing quote.
const DOTENV_LINE = /(?:^|^)\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?(?:$|$)/mg;
/** The key names npm dotenv reads from a .env text (its LINE rule over the text with line ends made `\n`). */
function envKeysDotenv(text) {
  // r5 GB1: only CRLF is a line end — a lone CR stays inside its value, as Node's util.parseEnv reads it.
  const s = String(text).replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const keys = [], re = new RegExp(DOTENV_LINE.source, DOTENV_LINE.flags);
  for (let m; (m = re.exec(s)) !== null;) {
    if (m[0] === '') { re.lastIndex++; continue; }
    if (KEY.test(m[1]) && !keys.includes(m[1])) keys.push(m[1]);
  }
  return keys;
}
/**
 * The key names of a .env text — never a value (r3 GA13 · r4 GB1). The text is read by three dialects: Node's own
 * (`nodeStyle`), the escaping reading (`escapeStyle`) and npm dotenv's rule as written (`dotenvStyle`). A name all three
 * read as a key is in `keys` (in order); a name only some of them read is never named — `uncertainKeys` counts them and
 * `dialectConflict` says there were some. So no value is ever given out as a name, whichever dialect the program uses,
 * and nothing is left out without saying so. Shell-only syntax (heredoc, $'…') is not read.
 */
function parseEnvKeys(text) {
  const nodeStyle = envKeysByDialect(text, false), escapeStyle = envKeysByDialect(text, true), dotenvStyle = envKeysDotenv(text);
  const keys = nodeStyle.filter(k => escapeStyle.includes(k) && dotenvStyle.includes(k));
  const uncertainKeys = new Set([...nodeStyle, ...escapeStyle, ...dotenvStyle].filter(k => !keys.includes(k))).size;
  return { keys, uncertainKeys, dialectConflict: uncertainKeys > 0 };
}
/** The key names both .env dialects agree on (parseEnvKeys().keys). */
const parseEnvKeyNames = text => parseEnvKeys(text).keys;

/** `.env` files under the work folders (≤ maxFiles, each ≤ maxFileBytes): their paths and key names only. */
async function collectEnvChecklist(roots, { maxFiles = 200, maxFileBytes = MiB, signal } = {}) {
  stopIfAborted(signal);
  const files = [];
  let truncated = false;
  for (const root of roots || []) {
    stopIfAborted(signal);
    if (files.length >= maxFiles) { truncated = true; break; }
    if (!(await chainFree(root))) continue;
    const r = await walk(root, {
      signal,
      onFile: async (abs, st) => {
        if (!ENV_NAME.test(path.basename(abs))) return true;
        if (files.length >= maxFiles) { truncated = true; return false; }
        if (st.size > maxFileBytes) { files.push({ path: abs, keys: [], skipped: 'too_large' }); return true; }
        let text = '';
        try { text = await fs.readFile(abs, 'utf8'); } catch { files.push({ path: abs, keys: [], skipped: 'unreadable' }); return true; }
        const r = parseEnvKeys(text);
        files.push({ path: abs, keys: r.keys, ...(r.dialectConflict ? { uncertainKeys: r.uncertainKeys, dialectConflict: true } : {}) });
        return true;
      },
    });
    if (r.truncated) truncated = true;
  }
  stopIfAborted(signal);
  return { files, truncated };
}

/** Claude Code's project folder name for a path: every character that is not a letter or digit becomes `-`. */
const encodeClaudeProjectDir = p => String(p).replace(/[^A-Za-z0-9]/g, '-');
const encodeClaudePath = encodeClaudeProjectDir;
/** path.win32 for a drive or UNC path, path.posix otherwise. */
const flavor = p => /^[A-Za-z]:[\\/]|^\\\\/.test(p) ? path.win32 : path.posix;
const trimSep = p => p.replace(/[\\/]+$/, '');
/**
 * The part of `p` under `base`, segment by segment ('' when it is `base` itself), or null. `D:\Projects\app-admin` is
 * not under `D:\Projects\app`, nor `C:\Users\yu-Documents` under `C:\Users\yu` (GA14). Windows paths compare without case.
 */
function underPath(p, base) {
  if (typeof p !== 'string' || typeof base !== 'string' || !p || !base) return null;
  const P = flavor(p);
  if (flavor(base) !== P || !P.isAbsolute(p) || !P.isAbsolute(base)) return null;
  const a = trimSep(P.normalize(p)), b = trimSep(P.normalize(base));
  const cmp = P === path.win32 ? x => x.toLowerCase() : x => x;
  if (cmp(a) === cmp(b)) return '';
  return cmp(a).startsWith(cmp(b) + P.sep) ? a.slice(b.length + 1) : null;
}
/**
 * A Claude project folder's name on the new PC (GA14). An encoded name cannot tell `\` from a `-` in a folder name
 * (`D--Projects-app-admin` is `D:\Projects\app-admin` or `D:\Projects\app\admin`), so the name alone is never guessed from:
 * - with `originalProjectPath` (the real path, read from the folder's own session `cwd`, see collectAiKnowledge) that
 *   encodes to this very name: the path is mapped segment by segment — the longest `pathMap` entry ([{ from, to }] or
 *   { from: to }) it is under, else `oldHome → newHome` — and the new name is that mapped path encoded;
 * - without it: only the old home's own name maps (to the new home's); anything else stays apart,
 *   { mapped: false, reason: 'ambiguous_encoded_path', sideRelPath }.
 * - `pathConflict` or `projectPathConflict` (r5 GB4 · r6 GA12: the sessions named two paths that encode to this name): it stays apart, the old home's name too.
 */
function remapClaudeProjectDir(encodedName, { originalProjectPath, oldHome, newHome, pathMap, pathConflict = false, projectPathConflict = false } = {}) {
  const side = reason => ({ mapped: false, reason, sideRelPath: `${SIDE_MEMORY}/${String(encodedName).replace(/[\\/:*?"<>|]/g, '_')}` });
  if (typeof encodedName !== 'string' || !/^[A-Za-z0-9-]{1,255}$/.test(encodedName)) return side('invalid_name');
  // r6 GA12: collectAiKnowledge names it `projectPathConflict` — both names are taken, so its entry can be handed in as it is.
  if (pathConflict === true || projectPathConflict === true) return side('ambiguous_encoded_path');
  const low = encodedName.toLowerCase();
  const homes = typeof oldHome === 'string' && oldHome && typeof newHome === 'string' && newHome;
  if (typeof originalProjectPath !== 'string' || !originalProjectPath) {
    if (homes && low === encodeClaudeProjectDir(trimSep(oldHome)).toLowerCase()) return { mapped: true, name: encodeClaudeProjectDir(trimSep(newHome)), from: oldHome, to: newHome };
    return side('ambiguous_encoded_path');
  }
  if (encodeClaudeProjectDir(trimSep(originalProjectPath)).toLowerCase() !== low) return side('path_mismatch');
  const pairs = (Array.isArray(pathMap) ? pathMap.map(x => [x?.from, x?.to]) : Object.entries(pathMap || {})).filter(([f, t]) => typeof f === 'string' && f && typeof t === 'string' && t);
  if (homes) pairs.push([oldHome, newHome]);
  let best = null;
  for (const [from, to] of pairs) {
    const rest = underPath(originalProjectPath, from);
    if (rest !== null && (!best || trimSep(from).length > trimSep(best.from).length)) best = { from, to, rest };
  }
  if (!best) return side('no_mapping');
  const T = flavor(best.to);
  const mappedPath = best.rest ? T.join(best.to, ...best.rest.split(/[\\/]/)) : trimSep(T.normalize(best.to));
  return { mapped: true, name: encodeClaudeProjectDir(trimSep(mappedPath)), from: best.from, to: best.to, originalProjectPath, mappedPath };
}
/**
 * The real path a Claude project folder stands for: the `cwd` of a session line in its `.jsonl` files, taken only when
 * that path encodes back to the folder's name (case aside). Reads the first lines of a few files, never more than 64 KiB each.
 * Every sampled file is read to the end of its lines (r4 GB6): when two different paths encode to the same name
 * (`D:\Projects\app-admin` and `D:\Projects\app\admin`), null — the folder stays apart (`ambiguous_encoded_path`) rather
 * than mapped by whichever session file sorts first.
 */
async function claudeProjectPath(dir, encodedName, opts) { return (await claudeProjectPathInfo(dir, encodedName, opts)).path; }
/** claudeProjectPath with `conflict`: true when the sessions named two different paths (r5 GB4). { path, conflict }. */
async function claudeProjectPathInfo(dir, encodedName, { maxFiles = 5, maxBytes = 64 * 1024, maxLines = 20 } = {}) {
  const names = (await fs.readdir(dir, { withFileTypes: true }).catch(() => [])).filter(f => f.isFile() && !f.isSymbolicLink() && /\.jsonl$/i.test(f.name)).map(f => f.name).sort().slice(0, maxFiles);
  const found = new Map(); // normalized path → first path as written
  const norm = p => { const P = flavor(p); const n = trimSep(P.normalize(p)); return P === path.win32 ? n.toLowerCase() : n; };
  for (const n of names) {
    let fh;
    try {
      fh = await fs.open(path.join(dir, n), 'r');
      const buf = Buffer.alloc(maxBytes);
      const { bytesRead } = await fh.read(buf, 0, maxBytes, 0);
      for (const line of buf.subarray(0, bytesRead).toString('utf8').split(/\r?\n/).slice(0, maxLines)) {
        let cwd;
        try { cwd = JSON.parse(line)?.cwd; } catch { continue; }
        if (typeof cwd === 'string' && cwd && flavor(cwd).isAbsolute(cwd) && encodeClaudeProjectDir(trimSep(cwd)).toLowerCase() === encodedName.toLowerCase()) {
          const k = norm(cwd);
          if (!found.has(k)) found.set(k, cwd);
        }
      }
    } catch { /* unreadable: try the next */ } finally { await fh?.close().catch(() => {}); }
  }
  return { path: found.size === 1 ? [...found.values()][0] : null, conflict: found.size > 1 };
}

const SKILL_ROOTS = Object.freeze(['.agents/skills', '.codex/skills', '.claude/skills', '.gemini/antigravity/skills']);
const HOOKS = /^\s*["']?hooks["']?\s*:/im;

/**
 * Claude project memory (`.claude/projects/<name>/memory/*.md`) and the AI skill documents (`.md` only), each
 * passed through the move kit's secret-shape check. Skills are always `sideOnly`: a copy to read, never put back
 * where an agent would run it; `hasHooks` says when one declares hooks.
 */
async function collectAiKnowledge({ homeDir, maxProjects = 100, maxFilesPerProject = 100, maxTotalBytes = 16 * MiB, signal } = {}) {
  stopIfAborted(signal);
  if (typeof homeDir !== 'string' || !path.isAbsolute(homeDir)) throw new Error('사용자 폴더 경로가 필요합니다.');
  const memories = [], skills = [], left = [], projectPaths = [];
  let total = 0, truncated = false;
  const take = async (abs, st, relPath) => {
    stopIfAborted(signal);
    if (total + st.size > maxTotalBytes) { truncated = true; left.push({ relPath, reason: 'total_limit' }); return null; }
    let data;
    try { data = await fs.readFile(abs); } catch { left.push({ relPath, reason: 'unreadable' }); return null; }
    // r5 GB8: a file that grew after its size was read is measured by what was read.
    if (total + data.length > maxTotalBytes) { data.fill(0); truncated = true; left.push({ relPath, reason: 'total_limit' }); return null; }
    if (looksSecret(data.toString('utf8'))) { left.push({ relPath, reason: 'secret-looking' }); return null; }
    total += data.length;
    return data;
  };
  // Claude project memory.
  const projects = path.join(homeDir, '.claude', 'projects');
  if (await chainFree(homeDir, projects)) {
    const dirs = (await fs.readdir(projects, { withFileTypes: true }).catch(() => [])).filter(d => d.isDirectory() && !d.isSymbolicLink() && !d.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name));
    if (dirs.length > maxProjects) truncated = true;
    for (const d of dirs.slice(0, maxProjects)) {
      stopIfAborted(signal);
      const mem = path.join(projects, d.name, 'memory');
      const ms = await lstat(mem);
      if (!ms || ms.isSymbolicLink() || !ms.isDirectory()) continue;
      // The real folder this project stands for, so the new PC's name is mapped from it, not guessed (GA14).
      const { path: originalProjectPath, conflict } = await claudeProjectPathInfo(path.join(projects, d.name), d.name);
      const clash = conflict ? { projectPathConflict: true } : {};
      projectPaths.push({ project: d.name, originalProjectPath, ...clash });
      const files = (await fs.readdir(mem, { withFileTypes: true }).catch(() => [])).filter(f => f.isFile() && !f.isSymbolicLink() && !f.name.startsWith('.') && /\.md$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
      if (files.length > maxFilesPerProject) truncated = true;
      for (const f of files.slice(0, maxFilesPerProject)) {
        stopIfAborted(signal);
        const abs = path.join(mem, f.name), st = await lstat(abs);
        if (!st || st.isSymbolicLink() || !st.isFile()) continue;
        const relPath = `.claude/projects/${d.name}/memory/${f.name}`;
        const data = await take(abs, st, relPath);
        if (data) memories.push({ project: d.name, originalProjectPath, ...clash, name: f.name, relPath, size: data.length, data });
      }
    }
  }
  // Skill documents: reference copies only.
  for (const root of SKILL_ROOTS) {
    stopIfAborted(signal);
    const abs = path.join(homeDir, ...root.split('/'));
    if (!(await chainFree(homeDir, abs))) continue;
    const r = await walk(abs, {
      skip: new Set([...DEFAULT_SKIP_DIRS]), maxDepth: 8, signal,
      onDir: (dir) => !path.basename(dir).startsWith('.') || dir === abs,
      onFile: async (file, st, rel) => {
        if (!/\.md$/i.test(file) || rel.split('/').some(x => x.startsWith('.'))) return true;
        const relPath = `${root}/${rel}`;
        const data = await take(file, st, relPath);
        if (data) skills.push({ root, relPath, sideRelPath: `${SIDE_SKILLS}/${root.replace(/^\./, '').replace(/\//g, '-')}/${rel}`, size: data.length, sideOnly: true, hasHooks: HOOKS.test(data.toString('utf8')), data });
        return true;
      },
    });
    if (r.truncated) truncated = true;
  }
  stopIfAborted(signal);
  return { memories, skills, projects: projectPaths, left, totalBytes: total, truncated };
}

const SESSION_ROOTS = Object.freeze(['.claude/projects', '.codex/sessions', '.gemini/antigravity/brain', '.gemini/antigravity/conversations']);
const NEVER_FILES = new Set(['.credentials.json', 'auth.json', 'oauth_creds.json', '.claude.json', 'google_accounts.json']);
const CACHE_DIRS = new Set(['cache', 'caches', 'tmp', 'temp', '.tmp', 'node_modules', '.git', 'gpucache', 'code cache']);

// A file whose name says it holds a secret is never picked, whatever is in it (GA11).
const SECRET_NAME = /^\.env(?:\..*)?$|credential|oauth|(?:^|[._-])auth\.json$|token|secret|(?:^|[._-])key\.json$|\.(?:pem|key|p12|pfx)$|^id_(?:rsa|ed25519|ecdsa|dsa)$/i;
// Every file picked is read whole and checked like the move kit does, whatever its name or size (GA11 · GA12 · r3 GA9).
// 128 KiB chunks, each with the last 32 KiB of the one before (r3 GA10): a token up to 32 KiB long that straddles a
// boundary is still seen whole. A single token longer than that is past what an HTTP header carries, so not a working
// credential — a limit the design names, rather than a longer re-read that a longer token would beat again.
const SCAN_CHUNK = 128 * 1024, SCAN_OVERLAP = 32 * 1024;

/**
 * Whether any part of a file looks secret: read in 128 KiB chunks, each checked together with the last 32 KiB of the one
 * before (a token split across two chunks is still seen), the UTF-8 kept whole across chunks. null when unreadable.
 */
async function fileLooksSecret(file, { chunk = SCAN_CHUNK, overlap = SCAN_OVERLAP } = {}) {
  let fh;
  try {
    fh = await fs.open(file, 'r');
    const buf = Buffer.alloc(chunk), dec = new StringDecoder('utf8');
    let tail = '';
    for (;;) {
      const { bytesRead } = await fh.read(buf, 0, chunk, null);
      const text = tail + (bytesRead ? dec.write(buf.subarray(0, bytesRead)) : dec.end());
      if (looksSecret(text)) return true;
      if (!bytesRead) return false;
      tail = text.slice(-overlap);
    }
  } catch { return null; } finally { await fh?.close().catch(() => {}); }
}

/**
 * One session file read through like fileLooksSecret, on one open handle whose size and time are taken before and after
 * the read (r4 GB8): { secret, size, mtimeMs, changed } — `size` is what was there when the read ended, `changed` says the
 * file grew or was written while it was read. null when unreadable.
 */
async function scanSessionFile(file, { chunk = SCAN_CHUNK, overlap = SCAN_OVERLAP, maxBytes = Infinity, signal } = {}) {
  let fh, out = null;
  try {
    stopIfAborted(signal);
    fh = await fs.open(file, 'r');
    const before = await fh.stat();
    stopIfAborted(signal);
    // r5 GB9: past `maxBytes` (what is left of the plan) the read stops — `over`, the file is cut, not read to its end.
    if (before.size > maxBytes) { out = { secret: false, size: before.size, mtimeMs: before.mtimeMs, changed: false, over: true }; }
    else {
      const buf = Buffer.alloc(chunk), dec = new StringDecoder('utf8');
      let tail = '', secret = false, readTotal = 0, over = null;
      for (;;) {
        // A 「그만두기」 is seen between every chunk, a large file never read to its end first.
        stopIfAborted(signal);
        const { bytesRead } = await fh.read(buf, 0, chunk, null);
        stopIfAborted(signal);
        readTotal += bytesRead;
        // r6 GA7: the size the open file really has now, not only what was read before stopping.
        if (readTotal > maxBytes) { const st = await fh.stat().catch(() => null); stopIfAborted(signal); over = { secret: false, size: st?.size ?? readTotal, mtimeMs: before.mtimeMs, changed: true, over: true }; break; }
        const text = tail + (bytesRead ? dec.write(buf.subarray(0, bytesRead)) : dec.end());
        if (looksSecret(text)) { secret = true; break; }
        if (!bytesRead) break;
        tail = text.slice(-overlap);
      }
      if (over) out = over;
      else {
        const after = await fh.stat();
        stopIfAborted(signal);
        out = { secret, size: after.size, mtimeMs: after.mtimeMs, changed: before.size !== after.size || before.mtimeMs !== after.mtimeMs };
      }
    }
  } catch (e) { if (e?.code === 'CANCELED') throw e; stopIfAborted(signal); out = null; } finally { await fh?.close().catch(() => {}); }
  stopIfAborted(signal);
  return out;
}

/**
 * Recent AI conversation files (newest first, cut at `maxBytes`), with sign-in files, caches and links left out. A file
 * named like a secret is left out unread; every other file, whatever its extension (`.jsonc`, `.pb` … — r3 GA9) and
 * size, is read through (fileLooksSecret) and left out when any part looks secret or it cannot be read — both counted
 * in `excludedSecrets`. Files are checked newest first and only while they still fit in `maxBytes`: one cut for size is
 * not read. UTF-16, compressed or encoded content is not seen into (a limit the design names).
 * r4: a Claude project's own `memory` folder is collectAiKnowledge's, never a session here (GB9); the size counted is the
 * one the read ended on — a file that changed while read is read once more and left out (or cut) if it changes again, and
 * one that grew past what is left of `maxBytes` is cut, so `totalBytes` never passes `maxBytes` (GB8); a walk stopped at
 * its entry limit is told in `truncated` (GB10).
 */
async function planRecentAiSessions({ homeDir, recentDays = 14, maxBytes = 2 * 1024 ** 3, now = Date.now(), maxEntries = 200000, signal } = {}) {
  stopIfAborted(signal);
  if (typeof homeDir !== 'string' || !path.isAbsolute(homeDir)) throw new Error('사용자 폴더 경로가 필요합니다.');
  const since = now - recentDays * 86400000, found = [], roots = [];
  let excluded = 0, excludedSecrets = 0, truncated = false;
  for (const root of SESSION_ROOTS) {
    stopIfAborted(signal);
    const abs = path.join(homeDir, ...root.split('/'));
    if (!(await chainFree(homeDir, abs))) continue;
    roots.push(root);
    const wr = await walk(abs, {
      skip: CACHE_DIRS, maxEntries, signal,
      onFile: async (file, fst, rel) => {
        if (root === '.claude/projects' && rel.split('/')[1]?.toLowerCase() === 'memory') return true;
        const name = path.basename(file).toLowerCase();
        if (NEVER_FILES.has(name) || /\.(tmp|lock|part)$/i.test(name) || name.startsWith('~')) { excluded++; return true; }
        if (fst.mtimeMs < since || fst.mtimeMs > now + 86400000) return true;
        if (SECRET_NAME.test(name)) { excludedSecrets++; return true; }
        found.push({ path: file, relPath: slash(path.relative(homeDir, file)), size: fst.size, mtime: new Date(fst.mtimeMs).toISOString(), at: fst.mtimeMs });
        return true;
      },
    });
    if (wr.truncated) truncated = true;
  }
  found.sort((a, b) => b.at - a.at || a.relPath.localeCompare(b.relPath));
  const files = [];
  let totalBytes = 0, cutFiles = 0, cutBytes = 0;
  for (const f of found) {
    stopIfAborted(signal);
    if (totalBytes + f.size > maxBytes) { cutFiles++; cutBytes += f.size; continue; }
    const room = { maxBytes: maxBytes - totalBytes };
    let scanned = await scanSessionFile(f.path, { ...room, signal });
    if (scanned && !scanned.secret && !scanned.over && scanned.changed) scanned = await scanSessionFile(f.path, { ...room, signal });
    if (!scanned || scanned.secret) { excludedSecrets++; continue; }
    if (scanned.over || totalBytes + scanned.size > maxBytes) { cutFiles++; cutBytes += scanned.size; continue; }
    // Still being written after a second read: what is carried could differ from what was checked, so it is left out.
    if (scanned.changed) { excluded++; continue; }
    totalBytes += scanned.size;
    const { at, ...rest } = f;
    files.push({ ...rest, size: scanned.size, mtime: new Date(scanned.mtimeMs).toISOString() });
  }
  stopIfAborted(signal);
  return { roots, files, totalBytes, cutFiles, cutBytes, excluded, excludedSecrets, truncated };
}


// Query parameters that carry a credential: dropped from any remote URL (GA13).
const TOKEN_PARAMS = new Set(['token', 'access_token', 'private_token', 'key', 'password', 'secret', 'api_key', 'apikey', 'auth', 'sig', 'signature']);
/** `url` without the query parameters TOKEN_PARAMS names (kept as written otherwise; works on a string URL() refuses). */
function dropTokenParams(url) {
  const q = url.indexOf('?');
  if (q < 0) return url;
  const h = url.indexOf('#', q);
  const query = url.slice(q + 1, h < 0 ? undefined : h), hash = h < 0 ? '' : url.slice(h);
  const name = p => { const k = p.split('=')[0]; try { return decodeURIComponent(k.replace(/\+/g, ' ')).trim().toLowerCase(); } catch { return k.trim().toLowerCase(); } };
  const kept = query.split(/[&;]/).filter(p => p && !TOKEN_PARAMS.has(name(p)));
  return url.slice(0, q) + (kept.length ? '?' + kept.join('&') : '') + hash;
}
/**
 * A remote URL without its user:password part or a credential in its query, or null when what is left still looks like
 * a secret (GA13). Surrounding spaces and quotes — `"…"`, `'…'` and the escaped `\"…\"` a config may hold — come off
 * first; a scheme URL that URL() cannot read loses its `user[:pass]@` and token parameters by pattern all the same.
 */
function sanitizeGitUrl(url) {
  if (typeof url !== 'string') return null;
  let s = url.trim();
  for (let prev = null; prev !== s;) { prev = s; s = s.replace(/^(?:\\?["'])+/, '').replace(/(?:\\?["'])+$/, '').trim(); }
  if (!s) return null;
  let out;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    let u = null;
    try { u = new URL(s); } catch { /* read by pattern below */ }
    if (u) {
      // A web URL's user part is a token (https://ghp_…@github.com); an ssh one's is the account name, kept unless with a password.
      if (/^https?:$/i.test(u.protocol) || u.password) { u.username = ''; u.password = ''; }
      for (const k of [...u.searchParams.keys()]) if (TOKEN_PARAMS.has(k.toLowerCase())) u.searchParams.delete(k);
      out = u.toString();
    } else out = s.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/?#]*@/i, '$1');
    out = dropTokenParams(out);
  } else {
    // scp-like `host:path` (r4 GB7). Git reads the host up to the first `:`, so an `@` after it belongs to the path:
    // `host.example:repo@v2.git` is kept whole. Only the `user:pass@host:path` form — the part after the `@` is itself a
    // `host:path`, and neither the password nor that host holds a `/` or a space — loses its password.
    const colon = s.indexOf(':'), at = s.indexOf('@');
    out = s;
    // r5 GB5: a dot or `[` before the first `:` names a host (`git.example:release@team:app.git`): the path is kept whole.
    if (colon > 0 && at > colon && !/[/.[]/.test(s.slice(0, colon))) {
      const pass = s.slice(colon + 1, at), rest = s.slice(at + 1), hostEnd = rest.indexOf(':');
      if (pass && !/[/\s]/.test(pass) && hostEnd > 0 && !/[/\s@]/.test(rest.slice(0, hostEnd))) out = s.slice(0, colon) + '@' + rest;
    }
  }
  return looksSecret(out) ? null : out;
}

/**
 * One git config value as git reads it (GA14): `#` or `;` outside quotes starts a comment, quotes are removed, and
 * \" \\ \n \t \b are unescaped — so `url = "https://u:p@host/r.git" # work` gives the URL alone.
 */
function gitConfigValue(raw) {
  let out = '', quoted = false, pending = '';
  const s = String(raw);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length) {
      const n = s[++i];
      out += pending + ({ n: '\n', t: '\t', b: '\b' }[n] ?? n); pending = '';
      continue;
    }
    if (ch === '"') { out += pending; pending = ''; quoted = !quoted; continue; }
    if (!quoted && (ch === '#' || ch === ';')) break;
    if (!quoted && /\s/.test(ch)) { pending += ch; continue; } // kept only when something follows
    out += pending + ch; pending = '';
  }
  return out.trim();
}

/** The git folder of a work tree (a `.git` file points elsewhere), and its common folder for a linked worktree (GA16). */
async function gitDirs(repo) {
  let gitDir = path.join(repo, '.git');
  const st = await lstat(gitDir);
  if (st && st.isFile()) {
    const m = /^gitdir:\s*(.+)$/m.exec(await fs.readFile(gitDir, 'utf8').catch(() => ''));
    if (m) gitDir = path.resolve(repo, m[1].trim());
  }
  let commonDir = null;
  const common = (await fs.readFile(path.join(gitDir, 'commondir'), 'utf8').catch(() => '')).trim();
  if (common) commonDir = path.resolve(gitDir, common);
  return { gitDir, commonDir };
}
/** The config texts that apply: the worktree's own and the common one (remotes live there for `git worktree add`). */
async function configTexts(repo) {
  const { gitDir, commonDir } = await gitDirs(repo);
  const files = [path.join(gitDir, 'config')];
  if (commonDir) { const c = path.join(commonDir, 'config'); if (!files.some(f => path.resolve(f) === path.resolve(c))) files.push(c); }
  const texts = [];
  for (const f of files) texts.push(await fs.readFile(f, 'utf8').catch(() => ''));
  return { gitDir, commonDir, texts };
}
const SECTION = /^\s*\[\s*([A-Za-z0-9.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/;
const subsection = s => s.replace(/\\(.)/g, '$1');

/**
 * How one physical line of a value ends, as git reads it (move-apps.cjs gitLine, r3 GA8): whether it goes on to the next
 * line (a `\` that ends the line outside a comment) and whether a quote is still open there.
 */
function gitLine(raw, quoted = false) {
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') { if (i === raw.length - 1) return { goesOn: true, quoted }; i++; continue; }
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '#' || ch === ';')) return { goesOn: false, quoted };
  }
  return { goesOn: false, quoted };
}
/** `.git/HEAD` and the config read as files (no git run): branch or detached commit, and remotes without credentials. */
async function readGitMeta(repo) {
  const { gitDir, texts } = await configTexts(repo);
  const head = (await fs.readFile(path.join(gitDir, 'HEAD'), 'utf8').catch(() => '')).trim();
  const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
  const remotes = [];
  const add = item => { if (!remotes.some(r => r.name === item.name && r.url === item.url)) remotes.push(item); };
  for (const text of texts) {
    let section = null;
    const lines = text.split(/\r?\n/);
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      const sec = SECTION.exec(line);
      if (sec) { section = sec[1].toLowerCase() === 'remote' && sec[2] !== undefined ? subsection(sec[2]) : null; continue; }
      const kv = /^\s*([A-Za-z][A-Za-z0-9-]*)\s*=\s*(.*)$/.exec(line);
      if (!kv) continue;
      // A value goes on over the lines a `\` at the end joins to it (GA8): one logical value, as git reads it.
      let raw = kv[2], state = gitLine(raw);
      while (state.goesOn && n + 1 < lines.length) { raw = raw.slice(0, -1) + lines[++n]; state = gitLine(lines[n], state.quoted); }
      if (section === null || kv[1].toLowerCase() !== 'url') continue;
      // A value this reading cannot close (a quote left open, a `\` on the last line) is never shown, even in part.
      if (state.goesOn || state.quoted) { add({ name: section, url: null, redacted: true }); continue; }
      // A URL still secret-looking once cleaned is never shown: the remote is named, its URL withheld (GA13).
      const url = sanitizeGitUrl(gitConfigValue(raw));
      add(url ? { name: section, url } : { name: section, url: null, redacted: true });
    }
  }
  return { branch: ref ? ref[1] : null, head: ref ? null : (/^[a-f0-9]{40,64}$/.test(head) ? head : null), detached: !ref, remotes };
}
/**
 * The remotes as git itself resolved them, from the `git config --list --null` output already read (r3 GA8 · Fable 축 4):
 * every `remote.<name>.url`, joined lines, quotes, escapes and includes all handled by git. Each URL is cleaned like the
 * file reading's; one still secret-looking is named without its URL.
 */
function remotesFromConfigNull(out) {
  const remotes = [];
  for (const entry of (Buffer.isBuffer(out) ? out.toString('utf8') : String(out || '')).split('\0')) {
    const nl = entry.indexOf('\n');
    if (nl < 0) continue;
    const m = /^remote\.(.+)\.url$/i.exec(entry.slice(0, nl));
    if (!m) continue;
    const url = sanitizeGitUrl(entry.slice(nl + 1));
    const item = url ? { name: m[1], url } : { name: m[1], url: null, redacted: true };
    if (!remotes.some(r => r.name === item.name && r.url === item.url)) remotes.push(item);
  }
  return remotes;
}

/**
 * The environment git runs with (r3 GA6 · GB6): every `GIT_*` variable of the caller removed — GIT_DIR, GIT_WORK_TREE,
 * GIT_INDEX_FILE, GIT_EXEC_PATH, GIT_CONFIG_COUNT … none can point git elsewhere or add a setting — and only
 * GIT_OPTIONAL_LOCKS: '0' (no optional lock taken) and GIT_TERMINAL_PROMPT: '0' (never wait for a prompt) set.
 */
function cleanGitEnv(baseEnv = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(baseEnv || {})) if (!/^GIT_/i.test(k)) env[k] = v;
  return { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
}
let gitBinCache;
/**
 * The git program by its absolute path (r3 GA6): each absolute folder of PATH (an empty or relative entry — `.` among
 * them — is passed over, so a work folder's own `git.exe` is never taken), then on Windows the usual install places. null
 * when there is none; the answer is kept unless options are handed in (a test).
 */
function resolveGitBinary({ env, platform, statSync } = {}) {
  const custom = env !== undefined || platform !== undefined || statSync !== undefined;
  if (!custom && gitBinCache !== undefined) return gitBinCache;
  env ??= process.env; platform ??= process.platform; statSync ??= require('node:fs').statSync;
  const win = platform === 'win32', P = win ? path.win32 : path.posix;
  const pathVar = env?.PATH ?? env?.Path ?? (win ? Object.entries(env || {}).find(([k]) => k.toLowerCase() === 'path')?.[1] : undefined) ?? '';
  const dirs = String(pathVar).split(win ? ';' : ':').map(d => d.trim().replace(/^"(.*)"$/, '$1')).filter(d => d && P.isAbsolute(d) && (!win || /^(?:[A-Za-z]:[\\/]|\\\\)/.test(d)));
  const candidates = dirs.map(d => P.join(d, win ? 'git.exe' : 'git'));
  if (win) for (const base of [env?.ProgramFiles, env?.ProgramW6432, env?.['ProgramFiles(x86)'], env?.LOCALAPPDATA && P.join(env.LOCALAPPDATA, 'Programs')]) if (typeof base === 'string' && P.isAbsolute(base)) candidates.push(P.join(base, 'Git', 'cmd', 'git.exe'));
  let found = null;
  for (const c of candidates) { try { if (statSync(c).isFile()) { found = c; break; } } catch { /* not here */ } }
  if (!custom) gitBinCache = found;
  return found;
}
/**
 * A git runner (r3 GA6): the absolute git program (resolveGitBinary — none: nothing runs, GIT_NOT_FOUND), started from a
 * fixed folder (the temp folder, never the repository) with the repository named by `-C`, in cleanGitEnv's environment.
 * `extraEnv` is what a test adds (its own empty global config); the product adds nothing.
 */
function makeRunGit({ extraEnv = {}, gitBinary } = {}) {
  // `opts.env`: what one call adds (STATUS_ENV for the status run, r4 GB3) — set after extraEnv, so it always holds.
  // `opts.signal`: an AbortSignal — aborted, the running git child is ended at once and the call rejects with CANCELED.
  return function runGit(cwd, args, opts = {}) {
    // Only a real AbortSignal goes to execFile (Fable P2): anything else handed in is not a signal at all.
    const signal = typeof AbortSignal !== 'undefined' && opts.signal instanceof AbortSignal ? opts.signal : null;
    if (signal?.aborted) return Promise.reject(canceled());
    const gitBin = gitBinary === undefined ? resolveGitBinary() : gitBinary;
    if (!gitBin) return Promise.resolve({ code: -1, stdout: Buffer.alloc(0), error: 'GIT_NOT_FOUND' });
    const full = args[0] === '-C' ? [...args] : ['-C', cwd, ...args];
    return new Promise((resolve, reject) => {
      // The abort is handled here on every system (P1): the call rejects with CANCELED at once — never waiting for a child
      // that kept git's output open — and the process is ended beside it.
      let settled = false, onAbort = null;
      const done = fn => { if (settled) return; settled = true; if (onAbort) signal.removeEventListener('abort', onAbort); fn(); };
      const child = execFile(gitBin, full, { cwd: os.tmpdir(), encoding: 'buffer', windowsHide: true, timeout: 60000, maxBuffer: 64 * MiB, env: { ...cleanGitEnv(process.env), ...extraEnv, ...(opts.env || {}) } },
        (err, stdout) => done(() => {
          if (signal?.aborted) return reject(canceled());
          resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: stdout || Buffer.alloc(0) });
        }));
      if (signal) {
        onAbort = () => {
          done(() => reject(canceled()));
          endGitChild(child);
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  };
}
/**
 * Ends a git child after a cancel. Windows (Fable P3 · P1): `taskkill /T /F` first, so git.exe's own children (a credential
 * helper, ssh …) go with it — ending git.exe first would orphan them out of the tree; the child itself is ended after
 * taskkill is done, or at once if taskkill cannot start. Elsewhere SIGTERM.
 */
function endGitChild(child) {
  const fallback = () => { try { child.kill(); } catch { /* already gone */ } };
  if (process.platform !== 'win32') { try { child.kill('SIGTERM'); } catch { /* already gone */ } return; }
  if (!child?.pid) return fallback();
  const taskkillBin = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
  let tk;
  try { tk = spawn(taskkillBin, ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, stdio: 'ignore' }); } catch { return fallback(); }
  let once = false;
  const after = () => { if (once) return; once = true; fallback(); };
  tk.once('exit', after);
  tk.once('error', after);
  tk.unref();
}
/** Runs git as makeRunGit does, with nothing added. */
const defaultRunGit = makeRunGit();
// Nothing outside git itself runs (GA15): no fsmonitor, hooks, external diff, nor an attributes file from elsewhere.
const NO_RUN = Object.freeze(['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=']);
const NO_RUN_STATUS = Object.freeze([...NO_RUN, '-c', 'diff.external=', '-c', 'core.attributesfile=']);
/** The repository's effective config as git reads it — local, commondir, [include] · [includeIf], global, system — with nothing run. */
const configArgs = repo => ['-C', repo, ...NO_RUN, 'config', '--list', '--null'];
// Used only when no clean or process filter is configured anywhere (GA3 · GA15). Submodules are not looked into (r3 GA7): a
// filter configured only inside one would run while status compared its files; each nested repository is its own entry.
// The Git LFS filter is emptied on the command line too (r4 GB3): one installed after the config was read never runs.
const STATUS_ARGS = Object.freeze([...NO_RUN_STATUS, '-c', 'filter.lfs.clean=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all', '--no-renames']);
/**
 * The environment the status run adds (r4 GB3): no system config and an empty global one (`NUL` on Windows — Git for
 * Windows refuses `\\.\nul` — `/dev/null` elsewhere), so a filter set up in either after the config was read is not seen.
 */
const STATUS_ENV = Object.freeze({ GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null' });
// With a filter configured, nothing reads the work tree's tracked files (a filter would run, and with it turned off an
// LFS pointer would differ from the real bytes): untracked files and the index alone, no filter ever involved.
const UNTRACKED_ARGS = Object.freeze([...NO_RUN, 'ls-files', '--others', '--exclude-standard', '-z']);
// The index against HEAD — or the empty tree before the first commit (r4 GB4) — never the work tree, so no filter runs; a
// submodule's commit staged in the parent (a gitlink change) is listed (r4 GB5: `--cached` never looks into a submodule).
// r5 GB3 · GB6 · GB7: `--raw` shows each side's mode (160000 is a gitlink, its work tree folder inactive or not), and
// `--no-renames` keeps git from comparing contents — a partial clone would fetch missing blobs for that — and lists a
// rename as the old path deleted and the new one added.
const STAGED_ARGS = Object.freeze([...NO_RUN_STATUS, 'diff', '--cached', '--raw', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none']);

/** `git config --list --null` output → the filter drivers with a non-empty `clean` or `process` (Git LFS included). */
function configuredFilters(out) {
  const names = [];
  for (const entry of (Buffer.isBuffer(out) ? out.toString('utf8') : String(out || '')).split('\0')) {
    const nl = entry.indexOf('\n');
    const key = nl < 0 ? entry : entry.slice(0, nl), value = nl < 0 ? '' : entry.slice(nl + 1);
    const m = /^filter\.(.+)\.(clean|process)$/i.exec(key);
    if (m && value.trim() && !names.includes(m[1])) names.push(m[1]);
  }
  return names;
}
/**
 * The settings the status run keeps from the config already read (r4 GB3), as `-c` arguments: the ignore file alone
 * (`core.excludesfile`, a global setting most often) — nothing that runs a program, and nothing else from outside.
 */
function frozenConfigArgs(out) {
  const args = [];
  for (const entry of (Buffer.isBuffer(out) ? out.toString('utf8') : String(out || '')).split('\0')) {
    const nl = entry.indexOf('\n');
    if (nl < 0 || entry.slice(0, nl).toLowerCase() !== 'core.excludesfile') continue;
    const value = entry.slice(nl + 1);
    if (value && !/[\0\r\n]/.test(value)) args.splice(0, args.length, '-c', `core.excludesFile=${value}`);
  }
  return args;
}
/** `ls-files -z` output → [{ status: '??', path }]. */
const parseUntrackedZ = buf => buf.toString('utf8').split('\0').filter(Boolean).map(p => ({ status: '??', path: p }));
/** `diff-index --name-status -z` output → [{ status: '<X> ', path }] (the index column, as porcelain writes it). */
function parseNameStatusZ(buf) {
  const parts = buf.toString('utf8').split('\0'), out = [];
  for (let i = 0; i + 1 < parts.length; i++) {
    const st = parts[i];
    if (!/^[A-Z][0-9]*$/.test(st)) continue;
    // A rename or copy names the old path, then the new one (r5 GB7: the old one is kept).
    let oldPath = null;
    if ('RC'.includes(st[0])) { oldPath = parts[++i]; if (i + 1 >= parts.length) break; }
    out.push({ status: `${st[0]} `, path: parts[++i], ...(st[0] === 'R' && oldPath ? { oldPath } : {}) });
  }
  return out;
}
/** `diff --cached --raw -z` output (`:<old mode> <new mode> <old> <new> <status>\0<path>\0`) → [{ status: '<X> ', path, submodule? }] (r5 GB6). */
function parseDiffRawZ(buf) {
  const parts = buf.toString('utf8').split('\0'), out = [];
  for (let i = 0; i + 1 < parts.length; i++) {
    const m = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])[0-9]*$/.exec(parts[i]);
    if (!m) continue;
    let oldPath = null;
    if ('RC'.includes(m[3])) { oldPath = parts[++i]; if (i + 1 >= parts.length) break; }
    out.push({ status: `${m[3]} `, path: parts[++i], ...((m[3] === 'D' ? m[1] : m[2]) === '160000' ? { submodule: true } : {}), ...(m[3] === 'R' && oldPath ? { oldPath } : {}) });
  }
  return out;
}
const leftOutPath = rel => { const parts = rel.split('/'); return parts.some(x => x === '.tmp' || x === 'node_modules') || /^\.env(\..*)?$/i.test(parts.at(-1)); };

function parsePorcelainZ(buf) {
  const parts = buf.toString('utf8').split('\0'), out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.length < 4) continue;
    const status = p.slice(0, 2), file = p.slice(3);
    // A rename or copy in either column is followed by the original name (GA18; r5 GB7: kept for a rename).
    const oldPath = 'RC'.includes(status[0]) || 'RC'.includes(status[1]) ? parts[++i] : null;
    out.push({ status, path: file, ...((status[0] === 'R' || status[1] === 'R') && oldPath ? { oldPath } : {}) });
  }
  return out;
}

/**
 * Git repositories under the work folders: branch, remotes (credentials removed) and the uncommitted changes worth
 * carrying (no .tmp, node_modules, .env*, files over `maxDirtyFileBytes`, binary or secret-looking files). A repository
 * inside another (a submodule, a nested clone) is found too: only `.git`, node_modules and .tmp are not walked (GA17).
 * Each repository's effective config is read first (`git config --list --null`, nothing run, includes followed):
 * - any clean or process filter configured (Git LFS included): the work tree's tracked files are not compared at all
 *   — untracked files from `ls-files --others` and staged changes from `diff --cached`, neither of which runs a
 *   filter — and `trackedScanSkipped: 'filters_configured'` says so (GA3 · GA15);
 * - none: `git status` with fsmonitor, hooks, external diff and outside attributes off, the LFS filter emptied and no
 *   system or global config read (r4 GB3), then the staged list merged in for a submodule commit staged in the parent (GB5).
 * A deletion is listed by name without opening anything; any other path is read only when every folder above it is a real
 * folder of the repository (r4 GB2). A walk stopped at its entry limit sets `truncated` (r4 GB10).
 */
async function collectGitContinuity(roots, { maxRepos = 200, maxDirtyFiles = 500, maxDirtyFileBytes = MiB, runGit: givenRunGit = defaultRunGit, maxEntries = 200000, signal } = {}) {
  stopIfAborted(signal);
  const repos = [];
  let truncated = false;
  const asBuf = out => Buffer.isBuffer(out) ? out : Buffer.from(String(out ?? ''));
  // Each git run gets the signal (the default runner ends its child with it) and the scan stops right after one that was
  // cancelled, whatever runner was handed in. Without a signal the runner is called exactly as before.
  const runGit = !signal ? givenRunGit : async (dir, args, opts) => {
    stopIfAborted(signal);
    let r;
    try { r = await givenRunGit(dir, args, { ...(opts || {}), signal }); } catch (e) { if (signal.aborted || e?.name === 'AbortError') throw canceled(); throw e; }
    stopIfAborted(signal);
    return r;
  };
  for (const root of roots || []) {
    stopIfAborted(signal);
    if (repos.length >= maxRepos) { truncated = true; break; }
    if (!(await chainFree(root))) continue;
    const wr = await walk(root, {
      skip: new Set(['node_modules', '.tmp', '.git']), maxEntries, signal,
      onDir: async (dir, names) => {
        stopIfAborted(signal);
        if (!names.some(d => d.name === '.git' && (d.isDirectory() || d.isFile()))) return true;
        if (repos.length >= maxRepos) { truncated = true; return false; }
        const meta = await readGitMeta(dir);
        const repo = { path: dir, ...meta, dirty: [], dirtyCut: 0, excluded: 0, statusError: null, trackedScanSkipped: null };
        repos.push(repo);
        const conf = await runGit(dir, configArgs(dir));
        // No git found by its absolute path: nothing runs, and that is what is told (r3 GA6).
        if (conf.error === 'GIT_NOT_FOUND') { repo.statusError = 'GIT_NOT_FOUND'; return true; }
        if (conf.code !== 0) { repo.statusError = `git-config-exit-${conf.code}`; return true; }
        // The remotes as git resolved them, when it names any (r3 GA8); else the file reading's stay.
        const resolved = remotesFromConfigNull(asBuf(conf.stdout));
        if (resolved.length) repo.remotes = resolved;
        const filters = configuredFilters(asBuf(conf.stdout));
        let items = [];
        // r5 GB2: an [includeIf] (onbranch: …) may turn a filter on between this reading and a status run: handled as one.
        const conditional = !filters.length && (await configTexts(dir)).texts.some(t => /^\s*\[\s*includeif\b/im.test(t));
        if (filters.length || conditional) {
          repo.trackedScanSkipped = conditional ? 'conditional_include' : 'filters_configured';
          if (filters.length) repo.filters = filters;
          const untracked = await runGit(dir, [...UNTRACKED_ARGS]);
          if (untracked.code !== 0) repo.statusError = `git-exit-${untracked.code}`;
          else for (const item of parseUntrackedZ(asBuf(untracked.stdout))) items.push(item);
          const staged = await runGit(dir, [...STAGED_ARGS]);
          if (staged.code !== 0) repo.stagedError = `git-exit-${staged.code}`;
          else { const staged0 = parseDiffRawZ(asBuf(staged.stdout)); for (const item of items) staged0.push(item); items = staged0; }
        } else {
          // The global ignore file read with the config is handed on (the status run reads no global config itself).
          const r = await runGit(dir, [...frozenConfigArgs(asBuf(conf.stdout)), ...STATUS_ARGS], { env: STATUS_ENV });
          if (r.code !== 0) repo.statusError = `git-exit-${r.code}`;
          else {
            items = parsePorcelainZ(asBuf(r.stdout));
            // Status ignores submodules: a submodule commit staged in the parent comes from the index alone (r4 GB5).
            const staged = await runGit(dir, [...STAGED_ARGS]);
            if (staged.code !== 0) repo.stagedError = `git-exit-${staged.code}`;
            else {
              const seen = new Set(items.map(x => x.path));
              for (const item of parseDiffRawZ(asBuf(staged.stdout))) if (!seen.has(item.path)) { seen.add(item.path); items.push(item); }
            }
          }
        }
        for (const item of items) {
          stopIfAborted(signal);
          const rel = item.path.replace(/\/$/, '');
          // r5 GB7: a rename still tells its old path gone, even when the new one is left out (`git mv config.example .env`).
          if (typeof item.oldPath === 'string' && item.oldPath && !leftOutPath(item.oldPath)) {
            if (repo.dirty.length >= maxDirtyFiles) repo.dirtyCut++;
            else repo.dirty.push({ status: 'D ', path: item.oldPath, size: null });
          }
          if (leftOutPath(rel)) { repo.excluded++; continue; }
          // A deletion is told by name alone (r4 GB2): what is at that path now — maybe reached through a link — is never opened.
          if (item.status[0] === 'D' || item.status[1] === 'D') {
            if (repo.dirty.length >= maxDirtyFiles) { repo.dirtyCut++; continue; }
            repo.dirty.push({ status: item.status, path: rel, size: null });
            continue;
          }
          // r5 GB6: a gitlink change (mode 160000) is named whatever its work tree folder holds — an inactive one is empty.
          if (item.submodule === true) {
            if (repo.dirty.length >= maxDirtyFiles) { repo.dirtyCut++; continue; }
            repo.dirty.push({ status: item.status, path: rel, size: null, submodule: true });
            continue;
          }
          const abs = path.join(dir, ...rel.split('/'));
          // Every folder above it must be a real folder inside the repository (r4 GB2): a `docs` turned into a link to
          // another drive is never read through.
          if (!(await chainFree(dir, path.dirname(abs)))) { repo.excluded++; continue; }
          const st = await lstat(abs);
          // A submodule's new commit staged in the parent: its folder is named, nothing in it read (r4 GB5).
          if (st && !st.isSymbolicLink() && st.isDirectory() && item.status[0] !== '?' && (await lstat(path.join(abs, '.git')))) {
            if (repo.dirty.length >= maxDirtyFiles) { repo.dirtyCut++; continue; }
            repo.dirty.push({ status: item.status, path: rel, size: null, submodule: true });
            continue;
          }
          if (st && (st.isSymbolicLink() || !st.isFile())) { repo.excluded++; continue; }
          if (st) {
            if (st.size > maxDirtyFileBytes) { repo.excluded++; continue; }
            const data = await fs.readFile(abs).catch(() => null);
            if (!data || data.subarray(0, 8000).includes(0) || looksSecret(data.toString('utf8'))) { repo.excluded++; continue; }
          }
          if (repo.dirty.length >= maxDirtyFiles) { repo.dirtyCut++; continue; }
          repo.dirty.push({ status: item.status, path: rel, size: st ? st.size : null });
        }
        return true; // keep walking: a submodule or nested repository below is its own entry
      },
      onFile: () => true,
    });
    if (wr.truncated) truncated = true;
  }
  stopIfAborted(signal);
  return { repos, truncated };
}

module.exports = {
  SIDE_MEMORY, SIDE_SKILLS, SKILL_ROOTS, SESSION_ROOTS, STATUS_ARGS, STATUS_ENV, UNTRACKED_ARGS, STAGED_ARGS, SCAN_CHUNK, SCAN_OVERLAP,
  ENV_NAME, SKIP_DIRS, walk, parseEnvKeys, parseEnvKeyNames, envKeysDotenv, scanSessionFile, frozenConfigArgs, cleanGitEnv, resolveGitBinary, makeRunGit, defaultRunGit, remotesFromConfigNull, parseUntrackedZ, collectEnvChecklist, encodeClaudePath, encodeClaudeProjectDir, underPath, remapClaudeProjectDir, claudeProjectPath, collectAiKnowledge,
  fileLooksSecret, planRecentAiSessions, sanitizeGitUrl, gitConfigValue, readGitMeta, configArgs, configuredFilters, parsePorcelainZ, parseNameStatusZ, parseDiffRawZ, claudeProjectPathInfo, collectGitContinuity, chainFree,
};
