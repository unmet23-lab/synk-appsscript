'use strict';
/*
 * 솔리오 디자인실 원클릭 MCP 호스트 바인더(설계 2.2 (5), 2026-12-08). 서버 키는 synk_design이다.
 * - 5개 호스트: Claude 터미널, Claude 데스크톱, Codex, Cursor, Gemini 터미널.
 * - 최초 1회 .synk-design.bak(0o600) 백업, 심볼릭 링크 거부, 읽기-수정-쓰기 해시 검증 최대 3회, 0o600 강화.
 * - 해제는 백업을 되살리지 않고 synk_design 항목만 외과적으로 지운다(사용자가 나중에 넣은 다른 MCP 설정 보존).
 * - 서버는 app.asar.unpacked의 얇은 소켓 프록시이고 시스템 node로 돈다. node가 없으면 NODE_MISSING.
 * - SKILL.md 글은 buildDesignSkillMarkdown이 만들고, 저장은 본체 saveFile → saveText만 쓴다(연결할 때 자동으로 쓰지 않는다).
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {randomBytes} = require('node:crypto');
const {assertNotSymlink, ensureDirSafe, sha256Hex, withFileLock} = require('./solio-motif-lock.cjs');

const execFileAsync = promisify(execFile);
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;
const READ_FLAGS = fs.constants.O_RDONLY | NOFOLLOW;
const TOML_RAW = Symbol('tomlRaw');
const TOML_RAW_BLOCKS = Symbol('tomlRawBlocks');
const BARE_TOML_KEY = /^[A-Za-z0-9_-]+$/;
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const hasProtoKey = segs => Array.isArray(segs) && segs.some(s => PROTO_KEYS.has(s));
const isSegPrefix = (prefix, segs) => segs.length >= prefix.length && prefix.every((p, idx) => segs[idx] === p);
const defineOwn = (obj, key, value) => Object.defineProperty(obj, key, {value, enumerable: true, writable: true, configurable: true});
const SERVER_SCRIPT_RE = /(?:^|[\\/])solio-design-mcp-server\.cjs$/i;
const MANAGED_ENV_KEYS = new Set(['SYNK_DESIGN_TOKEN', 'SYNK_DESIGN_SOCKET_PATH', 'ELECTRON_RUN_AS_NODE']);

const SERVER_KEY = 'synk_design';
const MAX_CONFLICT_RETRIES = 3;
const MCP_HOSTS = Object.freeze([
  Object.freeze({id: 'claude_cli', label: 'Claude 터미널', format: 'json', rootKey: 'mcpServers', fileLabel: '.claude.json'}),
  Object.freeze({id: 'claude_desktop', label: 'Claude 데스크톱', format: 'json', rootKey: 'mcpServers', fileLabel: 'claude_desktop_config.json'}),
  Object.freeze({id: 'codex', label: 'Codex', format: 'toml', rootKey: 'mcp_servers', fileLabel: '.codex/config.toml'}),
  Object.freeze({id: 'cursor', label: 'Cursor', format: 'json', rootKey: 'mcpServers', fileLabel: '.cursor/mcp.json'}),
  Object.freeze({id: 'gemini_cli', label: 'Gemini 터미널', format: 'json', rootKey: 'mcpServers', fileLabel: '.gemini/settings.json'}),
]);
const HOST_BY_ID = Object.freeze(Object.fromEntries(MCP_HOSTS.map(h => [h.id, h])));
const HOST_IDS = Object.freeze(MCP_HOSTS.map(h => h.id));
const fail = (code, message) => Object.assign(new Error(message || code), {code});

function resolveHostConfigPath(hostId, opts = {}) {
  const customHome = opts.homeDir !== undefined && opts.homeDir !== null;
  const homeDir = customHome ? opts.homeDir : os.homedir();
  const appDataDir = opts.appDataDir !== undefined ? opts.appDataDir : (customHome ? null : (process.env.APPDATA || null));
  const platform = opts.platform || process.platform;
  const envSource = opts.env !== undefined ? opts.env : process.env;
  const isAbs = platform === 'win32' ? path.win32.isAbsolute : path.posix.isAbsolute;
  const absDir = raw => { const s = typeof raw === 'string' ? raw.trim() : ''; return s && !s.includes('\0') && isAbs(s) ? s : ''; };
  switch (hostId) {
    case 'claude_cli': {
      const cfgDir = absDir(opts.claudeConfigDir !== undefined ? opts.claudeConfigDir : envSource?.CLAUDE_CONFIG_DIR);
      return path.join(cfgDir || homeDir, '.claude.json');
    }
    case 'claude_desktop':
      if (platform === 'win32') return path.join(appDataDir || path.join(homeDir, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
      if (platform === 'darwin') return path.join(homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
      return path.join(homeDir, '.config', 'Claude', 'claude_desktop_config.json');
    case 'codex': {
      const codexHome = absDir(opts.codexHome !== undefined ? opts.codexHome : envSource?.CODEX_HOME);
      return codexHome ? path.join(codexHome, 'config.toml') : path.join(homeDir, '.codex', 'config.toml');
    }
    case 'cursor': return path.join(homeDir, '.cursor', 'mcp.json');
    case 'gemini_cli': {
      const gemHome = absDir(opts.geminiCliHome !== undefined ? opts.geminiCliHome : envSource?.GEMINI_CLI_HOME);
      return path.join(gemHome || homeDir, '.gemini', 'settings.json');
    }
    default: throw fail('UNKNOWN_HOST');
  }
}

/* 설치판에서는 app.asar.unpacked의 프록시 파일을 쓴다(asarUnpack). 얇은 프록시라 딸린 파일이 없다 */
function resolveServerScriptPath(rawScriptPath = path.join(__dirname, 'solio-design-mcp-server.cjs'), {packaged = false} = {}) {
  const normalized = path.resolve(rawScriptPath);
  const asarToken = `${path.sep}app.asar${path.sep}`;
  if (normalized.includes(asarToken)) {
    const unpacked = normalized.replace(asarToken, `${path.sep}app.asar.unpacked${path.sep}`);
    if (fs.existsSync(unpacked)) return unpacked;
    if (packaged) throw fail('SERVER_SCRIPT_MISSING', '설치판의 로컬 연결 서버 파일을 찾지 못했습니다. 앱을 다시 설치하거나 디자인 스킬 파일을 이용해 주세요.');
  }
  return normalized;
}
function findSystemNode(platform = process.platform, env = process.env, {runnable = commandRunnable} = {}) {
  const names = platform === 'win32' ? ['node.exe'] : ['node'];
  const dirs = String(env?.PATH || env?.Path || '').split(path.delimiter).map(x => x.trim()).filter(Boolean);
  if (platform === 'win32') {
    if (env?.ProgramFiles) dirs.push(path.join(env.ProgramFiles, 'nodejs'));
    if (env?.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, 'Programs', 'nodejs'));
  } else dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin');
  for (const dir of [...new Set(dirs)]) for (const name of names) {
    const candidate = path.join(dir, name);
    if (runnable(candidate, platform)) return candidate;
  }
  return null;
}
/* 설치판(Electron)에서는 시스템 node만 쓴다. 개발 Electron은 ELECTRON_RUN_AS_NODE로 물러난다. 일반 node 시험에서는 이 node */
function resolveNodeRunner({nodeExecutable, platform = process.platform, env = process.env, packaged = false} = {}) {
  if (typeof nodeExecutable === 'string' && nodeExecutable) return {command: nodeExecutable, asNode: Boolean(process.versions.electron && nodeExecutable === process.execPath)};
  if (!process.versions.electron) return {command: process.execPath, asNode: false};
  const sysNode = findSystemNode(platform, env);
  if (sysNode) return {command: sysNode, asNode: false};
  if (!packaged) return {command: process.execPath, asNode: true};
  return null;
}
function buildServerEntry({nodeExecutable, serverScriptPath, socketPath, token, platform = process.platform, packaged = false, env = process.env}) {
  const runner = resolveNodeRunner({nodeExecutable, platform, env, packaged});
  if (!runner) throw fail('NODE_MISSING', '이 PC에서 Node 실행 파일을 찾지 못했습니다. Node를 설치하거나 아래 디자인 스킬 파일을 저장해 활용해 주세요.');
  const script = resolveServerScriptPath(serverScriptPath, {packaged});
  return {command: runner.command, args: [script], env: {...(runner.asNode ? {ELECTRON_RUN_AS_NODE: '1'} : {}), SYNK_DESIGN_SOCKET_PATH: socketPath, SYNK_DESIGN_TOKEN: token}};
}

// ── JSONC(Cursor · Gemini) ──
/*
 * GB12: 문자열 리터럴과 // · 블록 주석을 글자 단위로 구분하는 JSONC 스캐너. 정규식으로 쉼표를 지우지 않는다.
 * 값의 위치(start · end)와 객체 멤버(key, keyStart, comma)를 기록해 synk_design 항목만 최소 편집(다른 주석 · 서식 보존)한다.
 */
function scanJsonc(text, {allowComments = true} = {}) {
  const src = String(text ?? '');
  let i = 0;
  const bad = () => fail('INVALID_CONFIG');
  const ws = () => {
    for (;;) {
      while (i < src.length && /[\s\uFEFF]/.test(src[i])) i++;
      if (allowComments && src[i] === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (allowComments && src[i] === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); if (end < 0) throw bad(); i = end + 2; continue; }
      return;
    }
  };
  const str = () => {
    const start = i;
    if (src[i] !== '"') throw bad();
    i++;
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\') { i += 2; continue; }
      if (ch === '"') { i++; try { return {start, end: i, value: JSON.parse(src.slice(start, i))}; } catch { throw bad(); } }
      if (ch === '\n') throw bad();
      i++;
    }
    throw bad();
  };
  const value = (depth = 0) => {
    if (depth > 64) throw bad();
    ws();
    const start = i, ch = src[i];
    if (ch === '{') {
      i++;
      const members = [];
      for (;;) {
        ws();
        if (src[i] === '}') { i++; break; }
        if (members.length && members.at(-1).comma === null) throw bad();
        const k = str();
        ws();
        if (src[i] !== ':') throw bad();
        i++;
        const v = value(depth + 1);
        const m = {key: k.value, keyStart: k.start, value: v, comma: null};
        members.push(m);
        ws();
        if (src[i] === ',') { m.comma = i; i++; if (!allowComments) { ws(); if (src[i] === '}') throw bad(); } continue; }
        if (src[i] === '}') { i++; break; }
        throw bad();
      }
      return {type: 'object', start, end: i, members};
    }
    if (ch === '[') {
      i++;
      const items = [];
      for (;;) {
        ws();
        if (src[i] === ']') { i++; break; }
        const v = value(depth + 1);
        items.push(v);
        ws();
        if (src[i] === ',') { i++; if (!allowComments) { ws(); if (src[i] === ']') throw bad(); } continue; }
        if (src[i] === ']') { i++; break; }
        throw bad();
      }
      return {type: 'array', start, end: i, items};
    }
    if (ch === '"') { const t = str(); return {type: 'string', start, end: t.end, raw: t.value}; }
    const lit = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(src.slice(i, i + 400));
    if (!lit) throw bad();
    i += lit[0].length;
    return {type: 'literal', start, end: i, raw: JSON.parse(lit[0])};
  };
  const root = value();
  ws();
  if (i < src.length) throw bad();
  return root;
}
function jsoncValue(node) {
  if (node.type === 'object') {
    const o = {};
    for (const m of node.members) defineOwn(o, m.key, jsoncValue(m.value));
    return o;
  }
  if (node.type === 'array') return node.items.map(jsoncValue);
  return node.raw;
}
/* 주석 · 끝 쉼표를 문자열 안은 건드리지 않고 걷어 낸 순수 JSON 글 */
function stripJsonComments(input) { return JSON.stringify(jsoncValue(scanJsonc(input))); }
const STRICT_JSON = new Set(['claude_cli', 'claude_desktop']);
function parseHostJson(content, hostId) {
  if (STRICT_JSON.has(hostId)) return JSON.parse(content);
  return jsoncValue(scanJsonc(content));
}
const isPlainObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
function deepEqual(a, b) {
  if (a === b) return true;
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, k) => deepEqual(x, b[k]));
  if (isPlainObj(a) && isPlainObj(b)) {
    if (Object.hasOwn(a, TOML_RAW) || Object.hasOwn(b, TOML_RAW)) return a[TOML_RAW] === b[TOML_RAW];
    if (Object.hasOwn(a, TOML_RAW_BLOCKS) || Object.hasOwn(b, TOML_RAW_BLOCKS)) {
      if (!deepEqual(a[TOML_RAW_BLOCKS] || [], b[TOML_RAW_BLOCKS] || [])) return false;
    }
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}
const lineIndent = (text, pos) => { const ls = text.lastIndexOf('\n', pos - 1) + 1; return /^[ \t]*/.exec(text.slice(ls))[0]; };
const reindent = (json, indent) => json.split('\n').map((l, k) => (k ? indent + l : l)).join('\n');
/*
 * rootKey.serverKey를 entry로 바꾸거나(entry !== undefined) 지운다(entry === undefined). 다른 바이트는 그대로 둔다.
 * GB17: rootKey가 있는데 일반 객체가 아니면 INVALID_CONFIG. 같은 키가 겹쳐 있으면 어느 쪽이 쓰일지 몰라 INVALID_CONFIG.
 * 돌려주는 값: 새 글, 바뀔 것이 없으면 null
 */
function editJsoncMember(text, rootKey, serverKey, entry, {strict = false} = {}) {
  const src = String(text ?? '');
  if (!src.trim()) {
    if (entry === undefined) return null;
    return JSON.stringify({[rootKey]: {[serverKey]: entry}}, null, 2) + '\n';
  }
  if (strict) { try { JSON.parse(src); } catch { throw fail('INVALID_CONFIG'); } }
  const root = scanJsonc(src, {allowComments: !strict});
  if (root.type !== 'object') throw fail('INVALID_CONFIG');
  const before = jsoncValue(root);
  const one = (obj, key) => { const hits = obj.members.filter(m => m.key === key); if (hits.length > 1) throw fail('INVALID_CONFIG'); return hits[0] || null; };
  const splice = (a, b, ins) => src.slice(0, a) + ins + src.slice(b);
  const insertInto = (obj, key, val) => {
    const json = JSON.stringify(val, null, 2);
    if (!obj.members.length) {
      const base = lineIndent(src, obj.start), mi = base + '  ';
      const inner = src.slice(obj.start + 1, obj.end - 1);
      return splice(obj.start + 1, obj.end - 1, `\n${mi}${JSON.stringify(key)}: ${reindent(json, mi)}${inner.trim() ? '\n' + mi + inner.trim() : ''}\n${base}`);
    }
    const last = obj.members.at(-1);
    const compact = !src.slice(obj.start, last.keyStart).includes('\n');
    if (compact) return splice(last.value.end, last.value.end, `,${JSON.stringify(key)}:${JSON.stringify(val)}`);
    const mi = lineIndent(src, last.keyStart);
    return splice(last.value.end, last.value.end, `,\n${mi}${JSON.stringify(key)}: ${reindent(json, mi)}`);
  };
  const removeFrom = (obj, m) => {
    const k = obj.members.indexOf(m);
    const lineStart = src.lastIndexOf('\n', m.keyStart - 1) + 1;
    const ownLine = /^[ \t]*$/.test(src.slice(lineStart, m.keyStart));
    if (m.comma !== null) {
      // GC11: 다음 형제 키 앞의 // · /* */ 주석은 지우지 않고 이 항목과 쉼표(그리고 그 줄의 공백 · 줄바꿈)까지만 지운다
      let end = m.comma + 1;
      while (end < src.length && (src[end] === ' ' || src[end] === '\t')) end++;
      let start = m.keyStart;
      if (ownLine && (src[end] === '\n' || (src[end] === '\r' && src[end + 1] === '\n'))) {
        start = lineStart;
        end += src[end] === '\r' ? 2 : 1;
      }
      return splice(start, end, '');
    }
    const prev = obj.members[k - 1];
    if (prev) {
      const between = src.slice(prev.comma + 1, m.keyStart);
      if (/^[ \t\r\n]*$/.test(between)) return splice(prev.comma, m.value.end, '');
      // 앞 쉼표와 이 항목 사이에 주석이 있으면 쉼표 한 글자와 이 항목만 따로 지워 주석을 보존한다
      let mStart = m.keyStart, mEnd = m.value.end;
      const tailNl = /^[ \t]*\r?\n/.exec(src.slice(m.value.end));
      if (ownLine && tailNl) { mStart = lineStart; mEnd = m.value.end + tailNl[0].length; }
      return src.slice(0, prev.comma) + src.slice(prev.comma + 1, mStart) + src.slice(mEnd);
    }
    const tailNl = /^[ \t]*\r?\n/.exec(src.slice(m.value.end));
    if (ownLine && tailNl) return splice(lineStart, m.value.end + tailNl[0].length, '');
    return splice(m.keyStart, m.value.end, '');
  };
  const group = one(root, rootKey);
  let out;
  if (!group) {
    if (entry === undefined) return null;
    out = insertInto(root, rootKey, {[serverKey]: entry});
  } else {
    if (group.value.type !== 'object') throw fail('INVALID_CONFIG');
    const cur = one(group.value, serverKey);
    if (entry === undefined) {
      if (!cur) return null;
      out = removeFrom(group.value, cur);
    } else if (cur) {
      const mi = lineIndent(src, cur.keyStart);
      const compact = !src.slice(group.value.start, cur.keyStart).includes('\n');
      out = splice(cur.value.start, cur.value.end, compact ? JSON.stringify(entry) : reindent(JSON.stringify(entry, null, 2), mi));
    } else out = insertInto(group.value, serverKey, entry);
  }
  // 편집 결과 검증: 바란 바뀜 말고는 아무 값도 달라지지 않았다
  let after;
  try { after = jsoncValue(scanJsonc(out, {allowComments: !strict})); if (strict) JSON.parse(out); } catch { throw fail('INVALID_CONFIG'); }
  const expect = structuredClone(before);
  if (entry === undefined) delete expect[rootKey][serverKey];
  else { if (!isPlainObj(expect[rootKey])) expect[rootKey] = {}; expect[rootKey][serverKey] = entry; }
  if (!deepEqual(after, expect)) throw fail('INVALID_CONFIG');
  return out;
}

// ── TOML(Codex) ──
function escapeToml(s) {
  let out = '"';
  for (const ch of String(s)) {
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else {
      const cp = ch.codePointAt(0);
      if (cp < 0x20 || cp === 0x7f) out += '\\u' + cp.toString(16).padStart(4, '0');
      else out += ch;
    }
  }
  return out + '"';
}
const formatTomlKey = k => (BARE_TOML_KEY.test(String(k)) ? String(k) : escapeToml(k));
const formatTomlPath = segs => segs.map(formatTomlKey).join('.');
function unescapeBasicTomlString(inner) {
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\') { out += ch; continue; }
    i++;
    if (i >= inner.length) throw fail('INVALID_CONFIG');
    const esc = inner[i];
    if (esc === 'b') out += '\b';
    else if (esc === 't') out += '\t';
    else if (esc === 'n') out += '\n';
    else if (esc === 'f') out += '\f';
    else if (esc === 'r') out += '\r';
    else if (esc === '"') out += '"';
    else if (esc === '\\') out += '\\';
    else if (esc === 'u' || esc === 'U') {
      const len = esc === 'u' ? 4 : 8;
      const hex = inner.slice(i + 1, i + 1 + len);
      if (hex.length !== len || !/^[0-9a-fA-F]+$/.test(hex)) throw fail('INVALID_CONFIG');
      const cp = parseInt(hex, 16);
      if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw fail('INVALID_CONFIG');
      out += String.fromCodePoint(cp);
      i += len;
    } else throw fail('INVALID_CONFIG');
  }
  return out;
}
function unescapeToml(raw) {
  const t = String(raw ?? '').trim();
  if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
    try { return unescapeBasicTomlString(t.slice(1, -1)); } catch { return t.slice(1, -1); }
  }
  if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) return t.slice(1, -1);
  return t;
}
/* 점으로 이은 키를 세그먼트 배열로(따옴표 안 점은 이름의 일부). 빈 세그먼트나 불법 bare 키는 null */
function splitTomlKey(rawName) {
  const segs = [];
  let cur = '', quote = null, escaped = false;
  const pushSeg = part => {
    const t = part.trim();
    if (!t) return false;
    if (t.startsWith('"')) {
      if (t.length < 2 || !t.endsWith('"')) return false;
      try { segs.push(unescapeBasicTomlString(t.slice(1, -1))); return true; } catch { return false; }
    }
    if (t.startsWith("'")) {
      if (t.length < 2 || !t.endsWith("'")) return false;
      const inner = t.slice(1, -1);
      if (inner.includes("'")) return false;
      segs.push(inner);
      return true;
    }
    if (!BARE_TOML_KEY.test(t)) return false;
    segs.push(t);
    return true;
  };
  for (const ch of String(rawName)) {
    if (quote === '"') { cur += ch; if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') quote = null; }
    else if (quote === "'") { cur += ch; if (ch === "'") quote = null; }
    else if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
    else if (ch === '.') { if (!pushSeg(cur)) return null; cur = ''; }
    else cur += ch;
  }
  if (quote) return null;
  if (!pushSeg(cur)) return null;
  return segs;
}
/* GB14: [표 이름] 머리 줄. 이름을 세그먼트 배열(segs)로 돌려준다. 배열 표([[...]])는 isArray */
function parseTomlHeader(line) {
  const s = String(line || '');
  let i = 0;
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  if (s[i] !== '[') return null;
  const isArray = s[i + 1] === '[';
  const start = i + (isArray ? 2 : 1);
  let quote = null, escaped = false, end = -1;
  for (let j = start; j < s.length; j++) {
    const ch = s[j];
    if (quote === '"') { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') quote = null; continue; }
    if (quote === "'") { if (ch === "'") quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === ']') { if (isArray && s[j + 1] !== ']') return null; end = j; i = j + (isArray ? 2 : 1); break; }
  }
  if (end < 0) return null;
  const trailing = s.slice(i).trim();
  if (trailing && !trailing.startsWith('#')) return null;
  const rawName = s.slice(start, end).trim();
  if (!rawName) return null;
  const segs = splitTomlKey(rawName);
  if (!segs) return null;
  return {isArray, segs, normalized: segs.join('.')};
}
function findTomlEquals(line) {
  let quote = null;
  for (let j = 0; j < line.length; j++) {
    const ch = line[j];
    if (quote === '"') { if (ch === '\\') j++; else if (ch === '"') quote = null; continue; }
    if (quote === "'") { if (ch === "'") quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '#') return -1;
    if (ch === '=') return j;
  }
  return -1;
}
/* 한 줄(또는 값 부분)을 읽어 여러 줄 문자열 · 괄호 깊이 상태를 넘긴다 */
function scanTomlLine(seg, multi, depth) {
  let j = 0;
  while (j < seg.length) {
    if (multi) {
      const end = seg.indexOf(multi, j);
      if (end < 0) return {multi, depth};
      if (multi === '"""') { let bs = 0, k = end - 1; while (k >= j && seg[k] === '\\') { bs++; k--; } if (bs % 2) { j = end + 1; continue; } }
      j = end + 3;
      while (seg[j] === multi[0]) j++;
      multi = null;
      continue;
    }
    const ch = seg[j];
    if (ch === '#') break;
    if (seg.startsWith('"""', j) || seg.startsWith("'''", j)) { multi = seg.slice(j, j + 3); j += 3; continue; }
    if (ch === '"') { j++; while (j < seg.length && seg[j] !== '"') { if (seg[j] === '\\') j++; j++; } j++; continue; }
    if (ch === "'") { j++; while (j < seg.length && seg[j] !== "'") j++; j++; continue; }
    if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    j++;
  }
  return {multi, depth};
}
/*
 * GB13: 줄마다 여러 줄 문자열("""...""" · '''...''')과 값 배열 · 인라인 표의 괄호 깊이를 따라가,
 * 문자열이나 값 안에 적힌 [mcp_servers.synk_design] 같은 글을 표 머리로 오인하지 않는다.
 * 돌려주는 값: [{text, kind:'header'|'kv'|'cont'|'blank', header?, keySegs?, table}]
 */
function scanToml(text) {
  const lines = String(text || '').split(/\r?\n/);
  const out = [];
  let multi = null, depth = 0, table = [];
  for (const line of lines) {
    if (multi || depth > 0) { out.push({text: line, kind: 'cont', table}); ({multi, depth} = scanTomlLine(line, multi, depth)); continue; }
    const h = parseTomlHeader(line);
    if (h) { table = h.segs; out.push({text: line, kind: 'header', header: h, table}); continue; }
    const t = line.trim();
    if (!t || t.startsWith('#')) { out.push({text: line, kind: 'blank', table}); continue; }
    if (t.startsWith('[')) throw fail('INVALID_CONFIG');
    const eq = findTomlEquals(line);
    const keySegs = eq >= 0 ? splitTomlKey(line.slice(0, eq).trim()) : null;
    out.push({text: line, kind: 'kv', keySegs, table});
    ({multi, depth} = scanTomlLine(eq >= 0 ? line.slice(eq + 1) : line, null, 0));
  }
  if (multi || depth > 0) throw fail('INVALID_CONFIG');
  return out;
}
/* GC1 · GC8: TOML 값(문자열 · 여러 줄 문자열 · 배열 · 인라인 표 · 불리언 · 숫자 · 날짜) 파서 */
function parseTomlValue(src, start = 0, depth = 0) {
  if (depth > 32) throw fail('INVALID_CONFIG');
  const s = String(src ?? '');
  let i = start;
  const skipHws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++; };
  const skipWsAndComments = () => {
    for (;;) {
      while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\r' || s[i] === '\n')) i++;
      if (s[i] === '#') { while (i < s.length && s[i] !== '\n') i++; continue; }
      return;
    }
  };
  skipHws();
  const vStart = i;
  if (i >= s.length) throw fail('INVALID_CONFIG');
  // 여러 줄 기본 문자열 """..."""
  if (s.startsWith('"""', i)) {
    i += 3;
    if (s[i] === '\r' && s[i + 1] === '\n') i += 2;
    else if (s[i] === '\n') i++;
    let buf = '';
    while (i < s.length) {
      if (s.startsWith('"""', i)) {
        let q = 0;
        while (s[i + 3 + q] === '"' && q < 2) q++;
        buf += '"'.repeat(q);
        i += 3 + q;
        return {value: buf, raw: s.slice(vStart, i), isTable: false, end: i};
      }
      const ch = s[i];
      if (ch === '\\') {
        if (s[i + 1] === '\n' || (s[i + 1] === '\r' && s[i + 2] === '\n') || ((s[i + 1] === ' ' || s[i + 1] === '\t') && /^[ \t]*\r?\n/.test(s.slice(i + 1)))) {
          i++;
          while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\r' || s[i] === '\n')) i++;
          continue;
        }
        const esc = s[i + 1];
        if (esc === 'u' || esc === 'U') {
          const len = esc === 'u' ? 4 : 8;
          buf += unescapeBasicTomlString(s.slice(i, i + 2 + len));
          i += 2 + len;
          continue;
        }
        buf += unescapeBasicTomlString(s.slice(i, i + 2));
        i += 2;
        continue;
      }
      buf += ch;
      i++;
    }
    throw fail('INVALID_CONFIG');
  }
  // 여러 줄 리터럴 문자열 '''...'''
  if (s.startsWith("'''", i)) {
    i += 3;
    if (s[i] === '\r' && s[i + 1] === '\n') i += 2;
    else if (s[i] === '\n') i++;
    const bodyStart = i;
    while (i < s.length) {
      if (s.startsWith("'''", i)) {
        let q = 0;
        while (s[i + 3 + q] === "'" && q < 2) q++;
        const value = s.slice(bodyStart, i) + "'".repeat(q);
        i += 3 + q;
        return {value, raw: s.slice(vStart, i), isTable: false, end: i};
      }
      i++;
    }
    throw fail('INVALID_CONFIG');
  }
  // 기본 문자열 "..."
  if (s[i] === '"') {
    i++;
    const bodyStart = i;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\n' || ch === '\r') throw fail('INVALID_CONFIG');
      if (ch === '\\') { i += 2; continue; }
      if (ch === '"') {
        const value = unescapeBasicTomlString(s.slice(bodyStart, i));
        i++;
        return {value, raw: s.slice(vStart, i), isTable: false, end: i};
      }
      i++;
    }
    throw fail('INVALID_CONFIG');
  }
  // 리터럴 문자열 '...'
  if (s[i] === "'") {
    i++;
    const bodyStart = i;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\n' || ch === '\r') throw fail('INVALID_CONFIG');
      if (ch === "'") {
        const value = s.slice(bodyStart, i);
        i++;
        return {value, raw: s.slice(vStart, i), isTable: false, end: i};
      }
      i++;
    }
    throw fail('INVALID_CONFIG');
  }
  // 배열 [...]
  if (s[i] === '[') {
    i++;
    const items = [];
    for (;;) {
      skipWsAndComments();
      if (i >= s.length) throw fail('INVALID_CONFIG');
      if (s[i] === ']') { i++; break; }
      const item = parseTomlValue(s, i, depth + 1);
      items.push(item);
      i = item.end;
      skipWsAndComments();
      if (s[i] === ',') { i++; continue; }
      if (s[i] === ']') { i++; break; }
      throw fail('INVALID_CONFIG');
    }
    return {value: items.map(x => x.value), items, raw: s.slice(vStart, i), isTable: false, end: i};
  }
  // 인라인 표 {...}
  if (s[i] === '{') {
    i++;
    const entries = [];
    const obj = {};
    const defined = new Set();
    const skipInlineWs = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\r' || s[i] === '\n')) i++; };
    skipInlineWs();
    if (s[i] === '}') { i++; return {value: obj, entries, raw: s.slice(vStart, i), isTable: true, end: i}; }
    for (;;) {
      skipInlineWs();
      if (i >= s.length) throw fail('INVALID_CONFIG');
      // 키 읽기(= 직전까지, 따옴표 존중)
      const kStart = i;
      let q = null;
      while (i < s.length) {
        const ch = s[i];
        if (q === '"') { if (ch === '\\') i++; else if (ch === '"') q = null; i++; continue; }
        if (q === "'") { if (ch === "'") q = null; i++; continue; }
        if (ch === '"' || ch === "'") { q = ch; i++; continue; }
        if (ch === '=' || ch === '}' || ch === '\n') break;
        i++;
      }
      if (s[i] !== '=') throw fail('INVALID_CONFIG');
      const keySegs = splitTomlKey(s.slice(kStart, i).trim());
      if (!keySegs || hasProtoKey(keySegs)) throw fail('INVALID_CONFIG');
      i++; // skip '='
      skipInlineWs();
      const parsed = parseTomlValue(s, i, depth + 1);
      i = parsed.end;
      entries.push({keySegs, parsed});
      // obj에 점 경로로 반영하며 중복/충돌 검사
      let cur = obj;
      let prefix = '';
      for (let k = 0; k < keySegs.length - 1; k++) {
        const seg = keySegs[k];
        prefix = prefix ? `${prefix}\0${seg}` : seg;
        if (defined.has(prefix)) throw fail('INVALID_CONFIG');
        if (!Object.hasOwn(cur, seg)) defineOwn(cur, seg, {});
        else if (!isPlainObj(cur[seg])) throw fail('INVALID_CONFIG');
        cur = cur[seg];
      }
      const last = keySegs[keySegs.length - 1];
      const fullKey = prefix ? `${prefix}\0${last}` : last;
      if (Object.hasOwn(cur, last) || defined.has(fullKey)) throw fail('INVALID_CONFIG');
      defineOwn(cur, last, parsed.value);
      defined.add(fullKey);
      skipInlineWs();
      if (s[i] === ',') {
        i++;
        skipInlineWs();
        if (s[i] === '}') throw fail('INVALID_CONFIG');
        continue;
      }
      if (s[i] === '}') { i++; break; }
      throw fail('INVALID_CONFIG');
    }
    return {value: obj, entries, raw: s.slice(vStart, i), isTable: true, end: i};
  }
  // 스칼라: 불리언 · 숫자 · 날짜/시간
  while (i < s.length && !/[\s,\]\}#]/.test(s[i])) i++;
  // RFC 3339 날짜에 공백 구분 시간(예: 2026-12-08 10:00:00)이 올 수 있다
  if (/^\d{4}-\d{2}-\d{2}$/.test(s.slice(vStart, i)) && s[i] === ' ' && /^\d{2}:\d{2}/.test(s.slice(i + 1))) {
    i++;
    while (i < s.length && !/[\s,\]\}#]/.test(s[i])) i++;
  }
  const tok = s.slice(vStart, i);
  if (!tok) throw fail('INVALID_CONFIG');
  if (tok === 'true') return {value: true, raw: tok, isTable: false, end: i};
  if (tok === 'false') return {value: false, raw: tok, isTable: false, end: i};
  const parseTomlInt = raw => {
    const big = BigInt(raw.replace(/_/g, '').replace(/^\+/, ''));
    return big >= BigInt(Number.MIN_SAFE_INTEGER) && big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : {[TOML_RAW]: raw};
  };
  if (/^[+-]?(?:0|[1-9](?:_?[0-9])*)$/.test(tok)) return {value: parseTomlInt(tok), raw: tok, isTable: false, end: i};
  if (/^0x[0-9a-fA-F](?:_?[0-9a-fA-F])*$/.test(tok)) return {value: parseTomlInt(tok), raw: tok, isTable: false, end: i};
  if (/^0o[0-7](?:_?[0-7])*$/.test(tok)) return {value: parseTomlInt(tok), raw: tok, isTable: false, end: i};
  if (/^0b[01](?:_?[01])*$/.test(tok)) return {value: parseTomlInt(tok), raw: tok, isTable: false, end: i};
  if (/^[+-]?(?:inf|nan)$/i.test(tok)) {
    const low = tok.toLowerCase();
    const num = low.endsWith('nan') ? Number.NaN : (low.startsWith('-') ? -Infinity : Infinity);
    return {value: num, raw: tok, isTable: false, end: i};
  }
  if (/^[+-]?(?:0|[1-9](?:_?[0-9])*)(?:\.[0-9](?:_?[0-9])*(?:[eE][+-]?[0-9](?:_?[0-9])*)?|[eE][+-]?[0-9](?:_?[0-9])*)$/.test(tok)) {
    const cleanF = tok.replace(/_/g, '');
    const num = Number(cleanF);
    return {value: Number.isFinite(num) && String(num) === cleanF ? num : {[TOML_RAW]: tok}, raw: tok, isTable: false, end: i};
  }
  if (/^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})?)?$/.test(tok) || /^\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(tok)) {
    return {value: {[TOML_RAW]: tok}, raw: tok, isTable: false, end: i};
  }
  throw fail('INVALID_CONFIG');
}
function parseFullTomlValue(rawValue) {
  const parsed = parseTomlValue(rawValue, 0);
  const rest = String(rawValue).slice(parsed.end).trim();
  if (rest && !rest.startsWith('#')) throw fail('INVALID_CONFIG');
  return parsed;
}
/* 줄 목록을 논리 문장(header · kv(이어진 줄 포함) · blank)으로 묶는다 */
function parseTomlStatements(text) {
  const rows = scanToml(text);
  const stmts = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.kind === 'header' || r.kind === 'blank') {
      stmts.push({kind: r.kind, lines: [r.text], header: r.header, table: r.table});
      continue;
    }
    if (r.kind === 'kv') {
      if (!r.keySegs) throw fail('INVALID_CONFIG');
      const eq = findTomlEquals(r.text);
      if (eq < 0) throw fail('INVALID_CONFIG');
      const lines = [r.text];
      const rhs = [r.text.slice(eq + 1)];
      while (i + 1 < rows.length && rows[i + 1].kind === 'cont') {
        i++;
        lines.push(rows[i].text);
        rhs.push(rows[i].text);
      }
      stmts.push({kind: 'kv', lines, keySegs: r.keySegs, table: r.table, rawValue: rhs.join('\n')});
      continue;
    }
    throw fail('INVALID_CONFIG');
  }
  return stmts;
}
/* GC1: 쓰기 전 TOML 문법과 표 · 인라인 표 · 중복 키 충돌을 검증한다 */
function validateToml(text) {
  const stmts = parseTomlStatements(text);
  const root = {kind: 'implicit', children: new Map()};
  let curTable = root;
  for (const s of stmts) {
    if (s.kind === 'blank') continue;
    if (s.kind === 'header') {
      let node = root;
      for (let k = 0; k < s.header.segs.length - 1; k++) {
        const seg = s.header.segs[k];
        let child = node.children.get(seg);
        if (!child) { child = {kind: 'implicit', children: new Map()}; node.children.set(seg, child); }
        else if (child.kind === 'array') { child = child.items[child.items.length - 1]; }
        else if (child.kind === 'inline' || child.kind === 'value') throw fail('INVALID_CONFIG');
        node = child;
      }
      const last = s.header.segs[s.header.segs.length - 1];
      const existing = node.children.get(last);
      if (s.header.isArray) {
        if (!existing) {
          const arr = {kind: 'array', items: [{kind: 'explicit', children: new Map()}]};
          node.children.set(last, arr);
          curTable = arr.items[0];
        } else if (existing.kind === 'array') {
          const item = {kind: 'explicit', children: new Map()};
          existing.items.push(item);
          curTable = item;
        } else throw fail('INVALID_CONFIG');
      } else {
        if (!existing) {
          const tbl = {kind: 'explicit', children: new Map()};
          node.children.set(last, tbl);
          curTable = tbl;
        } else if (existing.kind === 'implicit') {
          existing.kind = 'explicit';
          curTable = existing;
        } else throw fail('INVALID_CONFIG');
      }
      continue;
    }
    if (s.kind === 'kv') {
      const parsed = parseFullTomlValue(s.rawValue);
      let node = curTable;
      for (let k = 0; k < s.keySegs.length - 1; k++) {
        const seg = s.keySegs[k];
        let child = node.children.get(seg);
        if (!child) { child = {kind: 'dotted', children: new Map()}; node.children.set(seg, child); }
        else if (child.kind !== 'dotted' && child.kind !== 'implicit' && child.kind !== 'explicit') throw fail('INVALID_CONFIG');
        node = child;
      }
      const last = s.keySegs[s.keySegs.length - 1];
      if (node.children.has(last)) throw fail('INVALID_CONFIG');
      node.children.set(last, parsed.isTable ? {kind: 'inline', children: new Map()} : {kind: 'value'});
    }
  }
  return stmts;
}
/* GC1: 최상위 인라인 표 `mcp_servers = { ... }`를 표준 `[mcp_servers.<key>]` 절들로 풀어 기존 항목을 보존한다 */
function renderInlineTableAsSections(prefixSegs, parsedTable) {
  const tree = {scalars: [], tables: new Map()};
  const insert = (target, segs, parsed) => {
    let cur = target;
    for (let k = 0; k < segs.length - 1; k++) {
      const seg = segs[k];
      if (!cur.tables.has(seg)) cur.tables.set(seg, {scalars: [], tables: new Map()});
      cur = cur.tables.get(seg);
    }
    const last = segs[segs.length - 1];
    if (parsed.isTable) {
      if (!cur.tables.has(last)) cur.tables.set(last, {scalars: [], tables: new Map()});
      const sub = cur.tables.get(last);
      for (const e of parsed.entries) insert(sub, e.keySegs, e.parsed);
    } else {
      cur.scalars.push([last, parsed.raw]);
    }
  };
  for (const e of parsedTable.entries) insert(tree, e.keySegs, e.parsed);
  const blocks = [];
  const emit = (segs, node, isRoot) => {
    if (node.scalars.length || (!isRoot && node.tables.size === 0)) {
      blocks.push([`[${formatTomlPath(segs)}]`, ...node.scalars.map(([k, raw]) => `${formatTomlKey(k)} = ${raw}`)].join('\n'));
    }
    for (const [k, child] of node.tables) emit([...segs, k], child, false);
  };
  emit(prefixSegs, tree, true);
  return blocks.join('\n\n');
}
function expandInlineMcpServers(text) {
  if (!String(text || '').trim()) return String(text || '');
  const stmts = validateToml(text);
  let inlineStmt = null;
  for (const s of stmts) {
    if (s.kind === 'kv' && s.table.length === 0 && s.keySegs.length === 1 && s.keySegs[0] === 'mcp_servers') {
      inlineStmt = s;
      break;
    }
  }
  if (!inlineStmt) return text;
  const parsed = parseFullTomlValue(inlineStmt.rawValue);
  if (!parsed.isTable) throw fail('INVALID_CONFIG');
  const keptLines = [];
  for (const s of stmts) {
    if (s === inlineStmt) continue;
    keptLines.push(...s.lines);
  }
  while (keptLines.length && keptLines[keptLines.length - 1].trim() === '') keptLines.pop();
  const base = keptLines.length ? keptLines.join('\n') + '\n' : '';
  const expandedSections = renderInlineTableAsSections(['mcp_servers'], parsed);
  const out = expandedSections ? `${base}${base ? '\n' : ''}${expandedSections}\n` : base;
  validateToml(out);
  return out;
}
const isSynkPath = segs => Array.isArray(segs) && segs[0] === 'mcp_servers' && segs[1] === SERVER_KEY;
/* GB15 · GC1: 머리 표 · [mcp_servers] 아래 인라인 표 · 점 표기 · 최상위 mcp_servers = { synk_design = ... } 모두 센다 */
function tomlSynkDefinitions(text) {
  const stmts = parseTomlStatements(text);
  let headers = 0, subHeaders = 0, kv = 0;
  for (const s of stmts) {
    if (s.kind === 'header' && isSynkPath(s.header.segs)) {
      if (s.header.isArray && s.header.segs.length === 2) headers += 2;
      else if (!s.header.isArray && s.header.segs.length === 2) headers++;
      else subHeaders++;
    }
    if (s.kind === 'kv' && s.keySegs) {
      const full = [...s.table, ...s.keySegs];
      if (!isSynkPath(s.table) && isSynkPath(full)) kv++;
      else if (full.length === 1 && full[0] === 'mcp_servers') {
        try {
          const parsed = parseFullTomlValue(s.rawValue);
          if (parsed.isTable && Object.hasOwn(parsed.value, SERVER_KEY)) kv++;
        } catch { /* invalid value caught by validateToml */ }
      }
    }
  }
  return {headers, kv, total: headers + kv + (headers === 0 && subHeaders > 0 ? 1 : 0)};
}
/* GD11: synk_design 정의만 지우고 다음 표 머리 앞의 # 주석과 빈 줄은 보존한다 */
function stripTomlSection(text) {
  const rows = scanToml(text);
  const kept = [];
  let pending = [];
  let skipping = false, skippingValue = false;
  for (const r of rows) {
    if (r.kind === 'header') {
      const nextSkip = isSynkPath(r.header.segs);
      if (skipping && !nextSkip && pending.length) {
        while (pending.length && pending[0].trim() === '' && (!kept.length || kept[kept.length - 1].trim() === '')) pending.shift();
        kept.push(...pending);
      }
      pending = [];
      skipping = nextSkip;
      skippingValue = false;
      if (skipping) continue;
    }
    if (skipping) {
      if (r.kind === 'blank') pending.push(r.text);
      else pending = [];
      continue;
    }
    if (r.kind === 'kv') skippingValue = !!r.keySegs && isSynkPath([...r.table, ...r.keySegs]);
    else if (r.kind !== 'cont') skippingValue = false;
    if (skippingValue) continue;
    kept.push(r.text);
  }
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();
  return kept.length ? kept.join('\n') + '\n' : '';
}
function formatTomlValue(v) {
  if (v && typeof v === 'object' && Object.hasOwn(v, TOML_RAW)) return v[TOML_RAW];
  if (typeof v === 'string') return escapeToml(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'nan';
    if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
    return String(v);
  }
  if (Array.isArray(v)) return `[${v.map(formatTomlValue).join(', ')}]`;
  if (isPlainObj(v)) return `{ ${Object.entries(v).map(([k, val]) => `${formatTomlKey(k)} = ${formatTomlValue(val)}`).join(', ')} }`;
  return escapeToml(String(v));
}
function renderTomlSubtable(prefixSegs, obj) {
  const scalars = [], subtables = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (isPlainObj(v) && !Object.hasOwn(v, TOML_RAW)) subtables.push([k, v]);
    else scalars.push([k, v]);
  }
  const blocks = [];
  if (scalars.length || !subtables.length) {
    blocks.push([`[${formatTomlPath(prefixSegs)}]`, ...scalars.map(([k, v]) => `${formatTomlKey(k)} = ${formatTomlValue(v)}`)].join('\n'));
  }
  for (const [k, sub] of subtables) blocks.push(renderTomlSubtable([...prefixSegs, k], sub));
  return blocks.join('\n\n');
}
function renderTomlEntry(entry) {
  const mainLines = [`[mcp_servers.${SERVER_KEY}]`];
  if (entry.command !== undefined && entry.command !== null) mainLines.push(`command = ${escapeToml(entry.command)}`);
  if (Array.isArray(entry.args)) mainLines.push(`args = [${entry.args.map(formatTomlValue).join(', ')}]`);
  const extraSubtables = [];
  for (const [k, v] of Object.entries(entry)) {
    if (k === 'command' || k === 'args' || k === 'env' || v === undefined) continue;
    if (isPlainObj(v) && !Object.hasOwn(v, TOML_RAW)) extraSubtables.push([k, v]);
    else mainLines.push(`${formatTomlKey(k)} = ${formatTomlValue(v)}`);
  }
  const blocks = [mainLines.join('\n')];
  if (isPlainObj(entry.env) && Object.keys(entry.env).length > 0) {
    blocks.push([`[mcp_servers.${SERVER_KEY}.env]`, ...Object.entries(entry.env).map(([k, v]) => `${formatTomlKey(k)} = ${formatTomlValue(v)}`)].join('\n'));
  }
  for (const [k, sub] of extraSubtables) blocks.push(renderTomlSubtable(['mcp_servers', SERVER_KEY, k], sub));
  if (Array.isArray(entry[TOML_RAW_BLOCKS])) {
    for (const rawBlock of entry[TOML_RAW_BLOCKS]) if (typeof rawBlock === 'string' && rawBlock.trim()) blocks.push(rawBlock);
  }
  return blocks.join('\n\n') + '\n';
}
function assertSafeObjectKeys(v) {
  if (Array.isArray(v)) { for (const x of v) assertSafeObjectKeys(x); return; }
  if (!isPlainObj(v) || Object.hasOwn(v, TOML_RAW)) return;
  for (const [k, val] of Object.entries(v)) {
    if (PROTO_KEYS.has(k)) throw fail('INVALID_CONFIG');
    assertSafeObjectKeys(val);
  }
}
/* GD2: __proto__ · constructor · prototype 키를 거부하고 own 속성만 탐색해 프로토타입 오염을 막는다 */
function assignNested(target, segs, val) {
  if (!Array.isArray(segs) || !segs.length || hasProtoKey(segs)) throw fail('INVALID_CONFIG');
  assertSafeObjectKeys(val);
  let cur = target;
  for (let k = 0; k < segs.length - 1; k++) {
    const seg = segs[k];
    if (!Object.hasOwn(cur, seg) || !isPlainObj(cur[seg]) || Object.hasOwn(cur[seg], TOML_RAW)) defineOwn(cur, seg, {});
    cur = cur[seg];
  }
  const last = segs[segs.length - 1];
  if (isPlainObj(val) && !Object.hasOwn(val, TOML_RAW) && Object.hasOwn(cur, last) && isPlainObj(cur[last]) && !Object.hasOwn(cur[last], TOML_RAW)) {
    for (const [k, v] of Object.entries(val)) {
      if (PROTO_KEYS.has(k)) throw fail('INVALID_CONFIG');
      defineOwn(cur[last], k, v);
    }
  } else {
    defineOwn(cur, last, val);
  }
}
/* GC1 · GC2 · GC8 · GD2 · GD10: [mcp_servers.synk_design]과 하위 표 · [[...]] 배열 표 블록까지 안전하게 읽는다 */
function parseTomlServerEntry(text) {
  let stmts;
  try { stmts = parseTomlStatements(text); } catch { return null; }
  let found = false;
  const entry = {command: null, args: [], env: {}};
  const rawArrayRoots = [];
  const rawBlocks = [];
  let curRawBlock = null;
  let pendingRawBlank = [];
  const flushRawBlock = () => {
    if (curRawBlock) { rawBlocks.push(curRawBlock.join('\n')); curRawBlock = null; }
    pendingRawBlank = [];
  };
  const safeAssignEnv = obj => {
    assertSafeObjectKeys(obj);
    for (const [k, v] of Object.entries(obj)) defineOwn(entry.env, k, v);
  };
  const applyTable = obj => {
    assertSafeObjectKeys(obj);
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'command') entry.command = v;
      else if (k === 'args' && Array.isArray(v)) entry.args = v;
      else if (k === 'env' && isPlainObj(v) && !Object.hasOwn(v, TOML_RAW)) safeAssignEnv(v);
      else defineOwn(entry, k, v);
    }
  };
  for (const s of stmts) {
    if (s.kind === 'blank') {
      if (curRawBlock) pendingRawBlank.push(...s.lines);
      continue;
    }
    if (s.kind === 'header') {
      const synk = isSynkPath(s.header.segs);
      if (synk && hasProtoKey(s.header.segs.slice(2))) throw fail('INVALID_CONFIG');
      if (synk && s.header.isArray) {
        if (s.header.segs.length === 2 || ['command', 'args', 'env'].includes(s.header.segs[2])) throw fail('INVALID_CONFIG');
        found = true;
        rawArrayRoots.push(s.header.segs);
        const carry = curRawBlock ? pendingRawBlank.slice() : [];
        while (carry.length && carry[0].trim() === '') carry.shift();
        flushRawBlock();
        curRawBlock = [...carry, ...s.lines];
        continue;
      }
      if (synk && !s.header.isArray && rawArrayRoots.some(r => isSegPrefix(r, s.header.segs))) {
        found = true;
        const carry = curRawBlock ? pendingRawBlank.slice() : [];
        while (carry.length && carry[0].trim() === '') carry.shift();
        flushRawBlock();
        curRawBlock = [...carry, ...s.lines];
        continue;
      }
      flushRawBlock();
      if (synk) found = true;
      continue;
    }
    if (s.kind !== 'kv' || !s.keySegs) continue;
    if (curRawBlock) {
      if (pendingRawBlank.length) { curRawBlock.push(...pendingRawBlank); pendingRawBlank = []; }
      curRawBlock.push(...s.lines);
      continue;
    }
    const full = [...s.table, ...s.keySegs];
    if (full.length === 1 && full[0] === 'mcp_servers') {
      let parsed;
      try { parsed = parseFullTomlValue(s.rawValue); } catch (err) {
        if (err?.code === 'INVALID_CONFIG') throw err;
        continue;
      }
      if (parsed.isTable && Object.hasOwn(parsed.value, SERVER_KEY) && isPlainObj(parsed.value[SERVER_KEY])) {
        found = true;
        applyTable(parsed.value[SERVER_KEY]);
      }
      continue;
    }
    if (!isSynkPath(full)) continue;
    found = true;
    const sub = full.slice(2);
    if (hasProtoKey(sub)) throw fail('INVALID_CONFIG');
    let parsed;
    try { parsed = parseFullTomlValue(s.rawValue); } catch (err) {
      if (err?.code === 'INVALID_CONFIG') throw err;
      continue;
    }
    assertSafeObjectKeys(parsed.value);
    if (sub.length === 0) {
      if (parsed.isTable) applyTable(parsed.value);
    } else if (sub.length === 1 && sub[0] === 'command') {
      entry.command = parsed.value;
    } else if (sub.length === 1 && sub[0] === 'args') {
      if (Array.isArray(parsed.value)) entry.args = parsed.value;
    } else if (sub.length === 1 && sub[0] === 'env') {
      if (parsed.isTable) safeAssignEnv(parsed.value);
    } else if (sub[0] === 'env' && sub.length >= 2) {
      assignNested(entry.env, sub.slice(1), parsed.value);
    } else {
      assignNested(entry, sub, parsed.value);
    }
  }
  flushRawBlock();
  if (rawBlocks.length) entry[TOML_RAW_BLOCKS] = rawBlocks;
  return found ? entry : null;
}
function cloneEntryVal(v) {
  if (v && typeof v === 'object' && Object.hasOwn(v, TOML_RAW)) return {[TOML_RAW]: v[TOML_RAW]};
  if (Array.isArray(v)) return v.map(cloneEntryVal);
  if (isPlainObj(v)) {
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      if (PROTO_KEYS.has(k)) continue;
      defineOwn(out, k, cloneEntryVal(val));
    }
    if (Array.isArray(v[TOML_RAW_BLOCKS]) && v[TOML_RAW_BLOCKS].length) out[TOML_RAW_BLOCKS] = [...v[TOML_RAW_BLOCKS]];
    return out;
  }
  return v;
}
/* GC2 · GD3 · GC7 · Carbon-C1: 재연결 시 기존 추가 키 · 사용자 env는 보존하되 비활성 플래그(enabled:false / disabled:true)는 해제한다 */
function mergeEntryForBind(previous, nextEntry) {
  if (!isPlainObj(previous)) return nextEntry;
  const merged = {};
  for (const [k, v] of Object.entries(previous)) {
    if (k === 'command' || k === 'args' || k === 'env' || PROTO_KEYS.has(k)) continue;
    if ((k === 'enabled' && v === false) || (k === 'disabled' && v === true)) continue;
    defineOwn(merged, k, cloneEntryVal(v));
  }
  if (Array.isArray(previous[TOML_RAW_BLOCKS]) && previous[TOML_RAW_BLOCKS].length) merged[TOML_RAW_BLOCKS] = [...previous[TOML_RAW_BLOCKS]];
  merged.command = nextEntry.command;
  merged.args = [...nextEntry.args];
  const prevEnv = isPlainObj(previous.env) ? previous.env : {};
  const nextEnv = cloneEntryVal(prevEnv);
  if (Object.hasOwn(nextEntry.env, 'ELECTRON_RUN_AS_NODE')) nextEnv.ELECTRON_RUN_AS_NODE = nextEntry.env.ELECTRON_RUN_AS_NODE;
  else delete nextEnv.ELECTRON_RUN_AS_NODE;
  if (Object.hasOwn(nextEntry.env, 'SYNK_DESIGN_SOCKET_PATH')) nextEnv.SYNK_DESIGN_SOCKET_PATH = nextEntry.env.SYNK_DESIGN_SOCKET_PATH;
  if (Object.hasOwn(prevEnv, 'SYNK_DESIGN_SOCKET') && nextEntry.env.SYNK_DESIGN_SOCKET_PATH !== undefined) {
    nextEnv.SYNK_DESIGN_SOCKET = nextEntry.env.SYNK_DESIGN_SOCKET_PATH;
  }
  nextEnv.SYNK_DESIGN_TOKEN = nextEntry.env.SYNK_DESIGN_TOKEN;
  merged.env = nextEnv;
  return merged;
}
/* GD6: 롤백 시 바인드 이후 사용자가 바꾼 추가 키 · 사용자 env 키는 보존하고 우리 연결/토큰 칸만 되돌린다 */
function mergeEntryForRollback(cur, target, expectedEntry = null) {
  const out = cloneEntryVal(cur);
  if (!expectedEntry || cur.command === expectedEntry.command) {
    if (target.command === undefined) delete out.command;
    else out.command = target.command;
  }
  if (!expectedEntry || deepEqual(cur.args, expectedEntry.args)) {
    if (target.args === undefined) delete out.args;
    else out.args = cloneEntryVal(target.args);
  }
  if (target.enabled === false && (!expectedEntry || cur.enabled === expectedEntry.enabled)) out.enabled = false;
  if (target.disabled === true && (!expectedEntry || cur.disabled === expectedEntry.disabled)) out.disabled = true;
  const curEnv = isPlainObj(out.env) ? out.env : {};
  const targetEnv = isPlainObj(target.env) ? target.env : {};
  for (const k of MANAGED_ENV_KEYS) {
    if (Object.hasOwn(targetEnv, k)) curEnv[k] = targetEnv[k];
    else delete curEnv[k];
  }
  if (Object.hasOwn(targetEnv, 'SYNK_DESIGN_SOCKET')) curEnv.SYNK_DESIGN_SOCKET = targetEnv.SYNK_DESIGN_SOCKET;
  if (Object.keys(curEnv).length > 0 || Object.hasOwn(target, 'env')) out.env = curEnv;
  else delete out.env;
  return out;
}
function hasUserExtraFields(entry) {
  if (!isPlainObj(entry)) return false;
  if (Array.isArray(entry[TOML_RAW_BLOCKS]) && entry[TOML_RAW_BLOCKS].length) return true;
  for (const k of Object.keys(entry)) if (k !== 'command' && k !== 'args' && k !== 'env') return true;
  if (isPlainObj(entry.env)) {
    for (const k of Object.keys(entry.env)) if (!MANAGED_ENV_KEYS.has(k)) return true;
  }
  return false;
}

// ── Windows NTFS ACL(GC5) · 안전한 스냅샷 · 백업(GC6 · GC7 · GC13) ──
let windowsPrincipalPromise = null;
function winSysExe(name) {
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const candidate = path.join(sysRoot, 'System32', name);
  return fs.existsSync(candidate) ? candidate : name;
}
function getWindowsUserPrincipal() {
  if (!windowsPrincipalPromise) {
    windowsPrincipalPromise = (async () => {
      try {
        const {stdout} = await execFileAsync(winSysExe('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {windowsHide: true, timeout: 4000});
        const m = /S-1-[0-9-]+/.exec(String(stdout || ''));
        if (m) return `*${m[0]}`;
      } catch { /* fallback to username */ }
      try {
        const user = os.userInfo().username;
        if (user) return user;
      } catch { /* ignore */ }
      return null;
    })();
  }
  return windowsPrincipalPromise;
}
/* GC5: Windows에서 토큰이 담긴 설정 · 백업 파일의 NTFS ACL을 현재 사용자 전용으로 좁힌다 */
async function restrictWindowsAcl(filePath) {
  if (process.platform !== 'win32') return false;
  const principal = await getWindowsUserPrincipal();
  if (!principal) return false;
  try {
    await execFileAsync(winSysExe('icacls.exe'), [filePath, '/inheritance:r', '/grant:r', `${principal}:(F)`], {windowsHide: true, timeout: 5000});
    return true;
  } catch {
    return false;
  }
}
const sameDev = (a, b) => (process.platform === 'win32'
  ? BigInt.asUintN(32, BigInt(a)) === BigInt.asUintN(32, BigInt(b))
  : BigInt(a) === BigInt(b));
const sameFileStat = (a, b) => !!a && !!b && BigInt(a.ino) === BigInt(b.ino) && sameDev(a.dev, b.dev);

/* GD8 · D1: 잘못된 UTF-8 바이트는 INVALID_ENCODING으로 중단하고, 유효한 선행 UTF-8 BOM은 제거한다 */
function decodeStrictUtf8(buf) {
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); }
  catch { throw fail('INVALID_ENCODING'); }
}

const statUnchanged = (a, b) => sameFileStat(a, b) && BigInt(a.size) === BigInt(b.size) && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs && (Number(a.mode) & 0o777) === (Number(b.mode) & 0o777);
async function snapshotFile(filePath) {
  await assertNotSymlink(filePath);
  let lst;
  try { lst = await fsp.lstat(filePath, {bigint: true}); } catch (err) {
    if (err?.code === 'ENOENT') return {exists: false, content: '', sha256: null, mode: 0o600, mtimeMs: 0, size: 0, ino: 0n, dev: 0n};
    throw err;
  }
  if (lst.isSymbolicLink() || !lst.isFile()) throw fail('SYMLINK_FORBIDDEN');
  let fh;
  try { fh = await fsp.open(filePath, READ_FLAGS); } catch (err) {
    if (err?.code === 'ENOENT') return {exists: false, content: '', sha256: null, mode: 0o600, mtimeMs: 0, size: 0, ino: 0n, dev: 0n};
    if (err?.code === 'ELOOP') throw fail('SYMLINK_FORBIDDEN');
    throw err;
  }
  try {
    const fst = await fh.stat({bigint: true});
    if (fst.isSymbolicLink() || !fst.isFile() || !sameFileStat(lst, fst)) throw fail('SYMLINK_FORBIDDEN');
    const raw = await fh.readFile();
    const [fstAfter, lstAfter] = await Promise.all([fh.stat({bigint: true}), fsp.lstat(filePath, {bigint: true}).catch(() => null)]);
    if (!lstAfter || lstAfter.isSymbolicLink() || !lstAfter.isFile()) throw fail(lstAfter?.isSymbolicLink() ? 'SYMLINK_FORBIDDEN' : 'CONFLICT');
    if (!statUnchanged(fst, fstAfter) || !statUnchanged(fst, lstAfter)) throw fail('CONFLICT');
    const content = decodeStrictUtf8(raw);
    return {exists: true, content, sha256: sha256Hex(content), mode: Number(fst.mode) & 0o777, uid: Number(fst.uid), mtimeMs: Number(fst.mtimeMs), mtimeNs: fst.mtimeNs, ctimeNs: fst.ctimeNs, size: Number(fst.size), ino: fst.ino, dev: fst.dev};
  } finally {
    await fh.close().catch(() => {});
  }
}
/* GC6 · GD8 · GC2: rename/link 바로 앞 동기 재검증(열린 핸들 읽는 동안의 교체까지 post-read fstat+lstat으로 차단) */
function snapshotFileSync(filePath, {onAfterOpen = null} = {}) {
  let lst;
  try { lst = fs.lstatSync(filePath, {bigint: true}); } catch (err) {
    if (err?.code === 'ENOENT') return {exists: false, content: '', sha256: null, mode: 0o600, mtimeMs: 0, size: 0, ino: 0n, dev: 0n};
    throw err;
  }
  if (lst.isSymbolicLink() || !lst.isFile()) throw fail('SYMLINK_FORBIDDEN');
  let fd;
  try { fd = fs.openSync(filePath, READ_FLAGS); } catch (err) {
    if (err?.code === 'ENOENT') return {exists: false, content: '', sha256: null, mode: 0o600, mtimeMs: 0, size: 0, ino: 0n, dev: 0n};
    if (err?.code === 'ELOOP') throw fail('SYMLINK_FORBIDDEN');
    throw err;
  }
  try {
    const fst = fs.fstatSync(fd, {bigint: true});
    if (fst.isSymbolicLink() || !fst.isFile() || !sameFileStat(lst, fst)) throw fail('SYMLINK_FORBIDDEN');
    const raw = fs.readFileSync(fd);
    if (typeof onAfterOpen === 'function') onAfterOpen();
    const fstAfter = fs.fstatSync(fd, {bigint: true});
    let lstAfter;
    try { lstAfter = fs.lstatSync(filePath, {bigint: true}); } catch { throw fail('CONFLICT'); }
    if (lstAfter.isSymbolicLink()) throw fail('SYMLINK_FORBIDDEN');
    if (!lstAfter.isFile() || !statUnchanged(fst, fstAfter) || !statUnchanged(fst, lstAfter)) throw fail('CONFLICT');
    const content = decodeStrictUtf8(raw);
    return {exists: true, content, sha256: sha256Hex(content), mode: Number(fst.mode) & 0o777, uid: Number(fst.uid), mtimeMs: Number(fst.mtimeMs), mtimeNs: fst.mtimeNs, ctimeNs: fst.ctimeNs, size: Number(fst.size), ino: fst.ino, dev: fst.dev};
  } finally {
    fs.closeSync(fd);
  }
}
/* GD1 · GD7: 임시 파일을 생성하고(Windows는 본문 쓰기 전에 ACL 제한 필수) 실패 시 핸들 닫기 · 임시 파일 정리까지 보장한다 */
async function writePrivateTempFile(tmpPath, content, mode, {restrictAcl = restrictWindowsAcl, platform = process.platform} = {}) {
  const fh = await fsp.open(tmpPath, 'wx', mode);
  let closed = false;
  try {
    if (platform === 'win32') {
      const ok = await restrictAcl(tmpPath);
      if (!ok) throw fail('ACL_FAILED');
    }
    await fh.writeFile(content, 'utf8');
    await fh.sync();
    await fh.close();
    closed = true;
    if (platform !== 'win32') await fsp.chmod(tmpPath, mode);
  } catch (err) {
    if (!closed) await fh.close().catch(() => {});
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  }
}
/* GC5 · GC13: 최초 1회 백업. 이미 있으면 일반 파일(링크 아님)인지 검증하고, 새로 쓸 때는 현재 사용자 전용 권한으로 저장한다 */
async function ensureBackupOnce(filePath, content, {restrictAcl = restrictWindowsAcl} = {}) {
  const backupPath = `${filePath}.synk-design.bak`;
  let st = null;
  try { st = await fsp.lstat(backupPath); } catch (err) { if (err?.code !== 'ENOENT') throw err; }
  if (st) {
    if (st.isSymbolicLink()) throw fail('SYMLINK_FORBIDDEN');
    if (!st.isFile()) throw fail('UNSAFE_PATH');
    return;
  }
  const dir = path.dirname(backupPath);
  const tmpPath = path.join(dir, `.${path.basename(backupPath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  let created = false;
  try {
    await writePrivateTempFile(tmpPath, content, 0o600, {restrictAcl});
    created = true;
    try {
      fs.linkSync(tmpPath, backupPath);
      fs.unlinkSync(tmpPath);
      created = false;
    } catch (linkErr) {
      if (linkErr?.code === 'EEXIST') {
        const again = fs.lstatSync(backupPath);
        if (again.isSymbolicLink()) throw fail('SYMLINK_FORBIDDEN');
        if (!again.isFile()) throw fail('UNSAFE_PATH');
        fs.unlinkSync(tmpPath);
        created = false;
        return;
      }
      if (!['EXDEV', 'ENOTSUP', 'ENOSYS', 'EPERM'].includes(linkErr?.code)) throw linkErr;
      try {
        const again = fs.lstatSync(backupPath);
        if (again.isSymbolicLink()) throw fail('SYMLINK_FORBIDDEN');
        if (!again.isFile()) throw fail('UNSAFE_PATH');
        fs.unlinkSync(tmpPath);
        created = false;
        return;
      } catch (stErr) {
        if (stErr?.code !== 'ENOENT') throw stErr;
      }
      fs.renameSync(tmpPath, backupPath);
      created = false;
    }
  } catch (e) {
    if (created) await fsp.unlink(tmpPath).catch(() => {});
    throw e;
  }
}
/* GC7: 호스트 외부 차단 목록(Claude disabledMcpServers, Gemini mcp.excluded/allowed)에 의해 비활성인지 확인 */
function isExternallyDisabled(hostId, content) {
  if (!String(content || '').trim() || (hostId !== 'gemini_cli' && hostId !== 'claude_cli')) return false;
  let root;
  try { root = parseHostJson(content, hostId); } catch { return false; }
  if (!isPlainObj(root)) return false;
  if (hostId === 'claude_cli') return Array.isArray(root.disabledMcpServers) && root.disabledMcpServers.includes(SERVER_KEY);
  const mcp = isPlainObj(root.mcp) ? root.mcp : null;
  if (!mcp) return false;
  return (Array.isArray(mcp.excluded) && mcp.excluded.includes(SERVER_KEY))
    || (Array.isArray(mcp.allowed) && mcp.allowed.length > 0 && !mcp.allowed.includes(SERVER_KEY));
}
async function readBoundEntry(hostId, envOpts = {}) {
  const host = HOST_BY_ID[hostId];
  if (!host) return {exists: false, entry: null};
  let snap;
  try { snap = await snapshotFile(resolveHostConfigPath(hostId, envOpts)); } catch (err) { return {exists: false, entry: null, error: err?.code || 'READ_FAILED'}; }
  if (!snap.exists) return {exists: false, entry: null};
  if (host.format === 'json') {
    try {
      const root = parseHostJson(snap.content || '{}', hostId);
      const group = isPlainObj(root) && Object.hasOwn(root, host.rootKey) ? root[host.rootKey] : null;
      const entry = isPlainObj(group) && Object.hasOwn(group, SERVER_KEY) ? group[SERVER_KEY] : null;
      return {exists: !!entry, entry, disabledExternally: isExternallyDisabled(hostId, snap.content)};
    } catch { return {exists: false, entry: null, error: 'INVALID_JSON'}; }
  }
  /* GD14: Codex TOML은 파싱 전에 validateToml로 문법 · 중복 키를 먼저 검증한다 */
  try {
    validateToml(snap.content);
    const entry = parseTomlServerEntry(snap.content);
    return {exists: !!entry, entry};
  } catch (err) {
    return {exists: false, entry: null, error: err?.code || 'INVALID_CONFIG'};
  }
}
const MESSAGES = Object.freeze({
  INVALID_CONFIG: '외부 도구 설정 파일 형식이 손상되어 안전하게 중단했습니다.',
  INVALID_ENCODING: '외부 도구 설정 파일의 문자 인코딩(UTF-8)이 올바르지 않아 안전하게 중단했습니다.',
  ACL_FAILED: '설정 파일의 접근 권한을 안전하게 제한하지 못해 쓰기를 중단했습니다.',
  SYMLINK_FORBIDDEN: '심볼릭 링크가 연결된 설정 파일에는 안전을 위해 쓰지 않습니다.',
  UNSAFE_PATH: '안전하지 않은 설정 또는 백업 경로가 감지되어 쓰기를 중단했습니다.',
  LOCK_TIMEOUT: '다른 프로그램이 설정 파일을 사용 중입니다. 잠시 후 다시 눌러 주세요.',
  CONFLICT: '외부 도구가 설정 파일을 동시에 수정하고 있어 덮어쓰지 않았습니다. 잠시 후 다시 눌러 주세요.',
  CONCURRENT_MODIFICATION: '외부 도구가 설정 파일을 동시에 수정하고 있어 덮어쓰지 않았습니다. 잠시 후 다시 눌러 주세요.',
  READ_ONLY_CONFIG: '외부 도구 설정 파일이 읽기 전용이라 바꾸지 않았습니다. 파일 권한을 확인한 뒤 다시 시도해 주세요.',
  NOT_OWNER: '이 연결은 지금 로그인한 회원이 만든 것이 아니라 해제하지 않았습니다.',
  HOST_OWNED_BY_OTHER: '다른 솔리오 회원이 이미 이 도구에 연결해 두고 있어 덮어쓰지 않았습니다. 먼저 기존 연결을 해제해 주세요.',
  HOST_DISABLED: '외부 도구 설정에서 synk_design이 차단되어 있어 연결할 수 없습니다. 외부 도구의 MCP 비활성화 목록에서 해제한 뒤 다시 시도해 주세요.',
  NODE_MISSING: '이 PC에서 Node 실행 파일을 찾지 못했습니다. Node를 설치하거나 아래 디자인 스킬 파일을 저장해 활용해 주세요.',
  SERVER_SCRIPT_MISSING: '설치판의 로컬 연결 서버 파일을 찾지 못했습니다. 디자인 스킬 파일을 이용해 주세요.',
  EPERM: '외부 도구가 설정 파일을 점유하고 있습니다. 잠시 후 다시 시도해 주세요.',
  EBUSY: '외부 도구가 설정 파일을 점유하고 있습니다. 잠시 후 다시 시도해 주세요.',
  EACCES: '설정 파일에 쓸 권한이 부족합니다. 파일 권한을 확인한 뒤 다시 시도해 주세요.',
});
/* GC4 · GA34: 커밋 직후 최종 파일의 소유자(POSIX uid)와 권한(0o600 / Windows ACL)을 항상 검증·강화하고 실패하면 ACL_FAILED */
async function verifyFinalFilePermissions(filePath, post, {platform = process.platform, uid = typeof process.getuid === 'function' ? process.getuid() : null, chmodPost = null, restrictAcl = restrictWindowsAcl, resnapshot = snapshotFileSync} = {}) {
  if (platform !== 'win32') {
    if (uid !== null && post.uid !== undefined && post.uid !== uid) throw fail('ACL_FAILED');
    if ((post.mode & 0o077) !== 0) {
      const targetMode = (post.mode & 0o600) || 0o600;
      try {
        if (typeof chmodPost === 'function') {
          if ((await chmodPost(filePath, targetMode)) === false) throw fail('ACL_FAILED');
        } else {
          const fd = fs.openSync(filePath, READ_FLAGS);
          try {
            const fst = fs.fstatSync(fd, {bigint: true});
            if (fst.isSymbolicLink() || !fst.isFile() || (uid !== null && Number(fst.uid) !== uid)) throw fail('ACL_FAILED');
            fs.fchmodSync(fd, targetMode);
          } finally { fs.closeSync(fd); }
        }
      } catch (e) { throw e?.code === 'ACL_FAILED' ? e : fail('ACL_FAILED'); }
      const checked = resnapshot(filePath);
      if (!checked.exists) throw fail('CONFLICT');
      if ((uid !== null && checked.uid !== undefined && checked.uid !== uid) || (checked.mode & 0o077) !== 0) throw fail('ACL_FAILED');
      return checked;
    }
    return post;
  }
  if (!(await restrictAcl(filePath))) throw fail('ACL_FAILED');
  const checked = resnapshot(filePath);
  if (!checked.exists) throw fail('CONFLICT');
  return checked;
}
/* GC7: 파일 권한(mode)과 장치(dev) · 나노초 시각까지 비교해 동시 수정과 권한 변화를 놓치지 않는다 */
const sameSnapshot = (a, b) => a.exists === b.exists && a.sha256 === b.sha256 && a.size === b.size && a.mtimeMs === b.mtimeMs
  && (a.mtimeNs === undefined || b.mtimeNs === undefined || a.mtimeNs === b.mtimeNs)
  && (a.ctimeNs === undefined || b.ctimeNs === undefined || a.ctimeNs === b.ctimeNs)
  && BigInt(a.ino) === BigInt(b.ino) && a.mode === b.mode && (!a.exists || sameDev(a.dev, b.dev));
/*
 * 호스트 설정 쓰기(GB16 · GB18 · GB22 · GC5 · GC6 · GC7).
 * - 호스트별 락 안에서 읽기 → 변환 → stat + 해시 + mode 재검증. 변환/임시쓰기 중 외부 편집이 보이면 최대 3회 재시도한다.
 * - 임시 파일은 Windows에서 본문 쓰기 전에 현재 사용자 전용 NTFS ACL로 좁힌다.
 * - 교체 직전 동기 스냅샷으로 재검증한 뒤 await 없이 즉시 교체(신규는 원자 linkSync, 기존은 renameSync)하고 쓰기 뒤 해시를 검증한다.
 * - 읽기 전용(소유자 쓰기 비트 없음) 파일은 바꾸지 않고 READ_ONLY_CONFIG. 쓸 수 있는 파일은 existingMode & 0o600으로 토큰 노출을 막는다.
 */
async function mutateHostConfig(hostId, transformFn, envOpts = {}, {hooks = {}, onCommitted = null} = {}) {
  const host = HOST_BY_ID[hostId];
  if (!host) return {ok: false, code: 'UNKNOWN_HOST'};
  const filePath = resolveHostConfigPath(hostId, envOpts);
  try {
    await ensureDirSafe(path.dirname(filePath));
    return await withFileLock(`${filePath}.synk-design.lock`, async () => {
      for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt++) {
        let before;
        try { before = await snapshotFile(filePath); } catch (e) { if (e?.code === 'CONFLICT') continue; throw e; }
        if (before.exists && (before.mode & 0o200) === 0) throw fail('READ_ONLY_CONFIG');
        const nextContent = transformFn(before.content, host, before);
        if (nextContent === null) return {ok: true, changed: false, fileLabel: host.fileLabel};
        const expectedHash = sha256Hex(nextContent);
        await hooks.afterTransform?.(attempt);
        // 변환하는 동안 외부 편집 · 권한 변경이 있었으면 다시 읽는다
        let afterTx;
        try { afterTx = await snapshotFile(filePath); } catch (e) { if (e?.code === 'CONFLICT') continue; throw e; }
        if (afterTx.exists && (afterTx.mode & 0o200) === 0) throw fail('READ_ONLY_CONFIG');
        if (!sameSnapshot(before, afterTx)) continue;
        const restrictAcl = typeof hooks.restrictAcl === 'function' ? hooks.restrictAcl : restrictWindowsAcl;
        if (before.exists) await ensureBackupOnce(filePath, before.content, {restrictAcl});
        const mode = before.exists ? (before.mode & 0o600) || 0o600 : 0o600;
        const dir = path.dirname(filePath);
        const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
        let created = false;
        try {
          await writePrivateTempFile(tmpPath, nextContent, mode, {restrictAcl});
          created = true;
          // 임시 파일 쓰는 사이 외부 변경이 있었으면 정리 후 재시도
          const afterTmp = await snapshotFile(filePath);
          if (afterTmp.exists && (afterTmp.mode & 0o200) === 0) throw fail('READ_ONLY_CONFIG');
          if (!sameSnapshot(before, afterTmp)) {
            await fsp.unlink(tmpPath).catch(() => {});
            created = false;
            continue;
          }
          await hooks.beforeRename?.(attempt);
          // GC2 · GC6 · GC7 · GD4 · GD15: 교체 직전 동기 검증(post-read stat 포함) → 즉시 최종 lstat 재확인 후 교체 → 충돌 시 재시도
          const commitOnce = () => {
            const check = snapshotFileSync(filePath, {onAfterOpen: hooks.onCommitOpen ? () => hooks.onCommitOpen(attempt) : null});
            if (check.exists && (check.mode & 0o200) === 0) throw fail('READ_ONLY_CONFIG');
            if (!sameSnapshot(before, check)) throw fail('CONFLICT');
            if (!before.exists) {
              let linked = false;
              try {
                fs.linkSync(tmpPath, filePath);
                linked = true;
              } catch (linkErr) {
                if (linkErr?.code === 'EEXIST') throw fail('CONFLICT');
                if (!['EXDEV', 'ENOTSUP', 'ENOSYS', 'EPERM'].includes(linkErr?.code)) throw linkErr;
                try { fs.lstatSync(filePath); throw fail('CONFLICT'); } catch (stErr) { if (stErr?.code !== 'ENOENT') throw stErr; }
                fs.renameSync(tmpPath, filePath);
                created = false;
              }
              if (linked) {
                try { fs.unlinkSync(tmpPath); } catch { /* best-effort */ }
                created = false;
              }
            } else {
              let preLst;
              try { preLst = fs.lstatSync(filePath, {bigint: true}); } catch { throw fail('CONFLICT'); }
              if (preLst.isSymbolicLink()) throw fail('SYMLINK_FORBIDDEN');
              if (!preLst.isFile() || !statUnchanged(before, preLst)) throw fail('CONFLICT');
              fs.renameSync(tmpPath, filePath);
              created = false;
            }
          };
          for (let r = 0; ; r++) {
            try { commitOnce(); break; } catch (commitErr) {
              if (process.platform === 'win32' && (commitErr?.code === 'EPERM' || commitErr?.code === 'EBUSY') && r < 3) {
                await new Promise(resolve => setTimeout(resolve, 25 * (r + 1)));
                continue;
              }
              throw commitErr;
            }
          }
          onCommitted?.(attempt);
          await hooks.afterRename?.(attempt);
          // GC4 · GD5: 커밋 뒤 소유자 · 권한(0o600/ACL)을 검증·강화하고, 우리 synk_design 항목/토큰이 그대로 살아 있는지 확인한다
          let post = snapshotFileSync(filePath);
          if (!post.exists) throw fail('CONFLICT');
          post = await verifyFinalFilePermissions(filePath, post, {restrictAcl, expectedHash, chmodPost: hooks.chmodPost, ...(hooks.permOpts || {})});
          if (post.sha256 !== expectedHash) {
            let entryMatches = false;
            try {
              const intended = currentEntry(nextContent, host);
              const actual = currentEntry(post.content, host);
              if (intended !== null) entryMatches = actual !== null && deepEqual(actual, intended);
              else entryMatches = currentEntry(before.content, host) !== null && actual === null;
            } catch { entryMatches = false; }
            if (!entryMatches) throw fail('CONFLICT');
          }
          return {ok: true, changed: true, fileLabel: host.fileLabel};
        } catch (e) {
          if (created) await fsp.unlink(tmpPath).catch(() => {});
          if (e?.code === 'CONFLICT') continue;
          throw e;
        }
      }
      return {ok: false, code: 'CONFLICT', message: MESSAGES.CONFLICT};
    });
  } catch (err) {
    const code = err?.code || 'BIND_FAILED';
    return {ok: false, code, message: MESSAGES[code] || '외부 설정 파일을 수정하지 못했습니다. 잠시 후 다시 시도해 주세요.'};
  }
}
/* 설정 글에서 synk_design 항목을 entry로 바꾸거나(entry=null이면 지운다) 새 글을 돌려준다. 바뀔 것이 없으면 null */
function transformEntry(content, host, entry, {preserveExisting = false} = {}) {
  if (host.format === 'json') {
    if (entry === null) return editJsoncMember(content, host.rootKey, SERVER_KEY, undefined, {strict: STRICT_JSON.has(host.id)});
    const existing = preserveExisting ? currentEntry(content, host) : null;
    const effectiveEntry = preserveExisting && isPlainObj(existing) ? mergeEntryForBind(existing, entry) : entry;
    return editJsoncMember(content, host.rootKey, SERVER_KEY, effectiveEntry, {strict: STRICT_JSON.has(host.id)});
  }
  if (entry === null) {
    if (!content.trim()) return null;
    if (tomlSynkDefinitions(content).total === 0) return null;
    const expanded = expandInlineMcpServers(content);
    const out = stripTomlSection(expanded);
    if (out.trim()) validateToml(out);
    if (tomlSynkDefinitions(out).total !== 0) throw fail('INVALID_CONFIG');
    return out;
  }
  const expanded = expandInlineMcpServers(content);
  const existing = preserveExisting ? parseTomlServerEntry(expanded) : null;
  const effectiveEntry = preserveExisting && existing ? mergeEntryForBind(existing, entry) : entry;
  const stripped = stripTomlSection(expanded);
  const out = `${stripped}${stripped ? '\n' : ''}${renderTomlEntry(effectiveEntry)}`;
  // GC1 · GC10 · GB15: 쓰기 전 TOML 유효성, 유일성, 추가 설정 값 무손실 라운드트립까지 검증
  validateToml(out);
  const defs = tomlSynkDefinitions(out);
  if (defs.headers !== 1 || defs.kv !== 0) throw fail('INVALID_CONFIG');
  const parsed = parseTomlServerEntry(out);
  const normTomlEntry = e => {
    const o = {command: e.command ?? null, args: Array.isArray(e.args) ? e.args : [], env: isPlainObj(e.env) ? e.env : {}};
    for (const [k, v] of Object.entries(e)) if (k !== 'command' && k !== 'args' && k !== 'env' && v !== undefined) defineOwn(o, k, v);
    if (Array.isArray(e[TOML_RAW_BLOCKS]) && e[TOML_RAW_BLOCKS].length) o[TOML_RAW_BLOCKS] = e[TOML_RAW_BLOCKS];
    return o;
  };
  if (!parsed || !deepEqual(normTomlEntry(parsed), normTomlEntry(effectiveEntry))) throw fail('INVALID_CONFIG');
  return out;
}
/* 지금 설정 글의 synk_design 항목(없으면 null). 형식이 깨졌으면 INVALID_CONFIG */
function currentEntry(content, host) {
  if (!String(content || '').trim()) return null;
  if (host.format === 'json') {
    let obj;
    try { obj = parseHostJson(content, host.id); } catch { throw fail('INVALID_CONFIG'); }
    if (!isPlainObj(obj)) throw fail('INVALID_CONFIG');
    const group = obj[host.rootKey];
    if (group === undefined) return null;
    if (!isPlainObj(group)) throw fail('INVALID_CONFIG');
    return group[SERVER_KEY] ?? null;
  }
  validateToml(content);
  return parseTomlServerEntry(content);
}
async function bindHost({hostId, nodeExecutable, serverScriptPath, socketPath, token, packaged = false, envOpts = {}, onPrevious = null, hooks, ownedTokenHashes = null, verifyOwner = null, allowTakeover = false}) {
  let entry;
  try { entry = buildServerEntry({nodeExecutable, serverScriptPath, socketPath, token, platform: envOpts.platform || process.platform, packaged, env: envOpts.env || process.env}); }
  catch (err) { return {ok: false, code: err?.code || 'BIND_FAILED', message: MESSAGES[err?.code] || '연결 설정을 만들지 못했습니다.'}; }
  const ownedSet = ownedTokenHashes ? (ownedTokenHashes instanceof Set ? ownedTokenHashes : new Set(ownedTokenHashes)) : null;
  let previous = null;
  let pinnedPrevious = false;
  let writtenEntry = null;
  let committedEntry = null;
  const res = await mutateHostConfig(hostId, (content, host) => {
    const cur = currentEntry(content, host);
    if (!pinnedPrevious) previous = cur;
    // GD1: 기존 synk_design 항목이 있으면 토큰이 없더라도 소유권 확인을 거쳐 확인 불가 시 교체를 거부한다
    if (!allowTakeover && cur) {
      const existingTok = typeof cur?.env?.SYNK_DESIGN_TOKEN === 'string' && cur.env.SYNK_DESIGN_TOKEN.trim() ? cur.env.SYNK_DESIGN_TOKEN : null;
      if (existingTok !== token) {
        if (ownedSet && (!existingTok || !ownedSet.has(sha256Hex(existingTok)))) throw fail('HOST_OWNED_BY_OTHER');
        if (typeof verifyOwner === 'function' && verifyOwner(cur, {host, token: existingTok, tokenSha256: existingTok ? sha256Hex(existingTok) : null}) !== true) throw fail('HOST_OWNED_BY_OTHER');
      }
    }
    if (isExternallyDisabled(host.id, content)) throw fail('HOST_DISABLED');
    const out = transformEntry(content, host, entry, {preserveExisting: true});
    writtenEntry = out !== null ? currentEntry(out, host) : null;
    return out;
  }, envOpts, {hooks, onCommitted: () => { pinnedPrevious = true; committedEntry = writtenEntry; }});
  if (typeof onPrevious === 'function') onPrevious(previous);
  if (res.ok) return {...res, previous, ...(committedEntry ? {writtenEntry: committedEntry} : {})};
  // GA4 · GD6 · GD7: 교체 뒤 검증 실패 시 실제 기록 항목(expectedEntry)으로 복원을 시도하고, 복원이 실제 완료된 경우에만 restored: true 반환
  if (pinnedPrevious) {
    const rb = await restoreHostEntry({hostId, entry: previous, onlyIfToken: token, expectedEntry: committedEntry, envOpts, ...(hooks?.rollbackHooks ? {hooks: hooks.rollbackHooks} : {})}).catch(() => null);
    const restored = Boolean(rb?.ok && rb?.changed && !rb?.skipped);
    return {
      ...res, previous, written: true, restored,
      ...(rb?.skipped ? {rollbackConflict: true, rollbackReason: rb.reason} : {}),
      ...(committedEntry ? {writtenEntry: committedEntry} : {}),
    };
  }
  return res;
}
/*
 * GD6 · GD7: synk_design 항목을 주어진 entry로 되돌린다(entry=null이면 지운다).
 * onlyIfToken / expectedEntry 불일치로 건너뛴 경우 skipped: true, restored: false로 실제 복원과 구분한다.
 */
async function restoreHostEntry({hostId, entry = null, onlyIfToken = null, expectedEntry = null, envOpts = {}, hooks = {}}) {
  let skippedReason = null;
  const res = await mutateHostConfig(hostId, (content, host) => {
    skippedReason = null;
    const cur = currentEntry(content, host);
    if (onlyIfToken !== null && cur?.env?.SYNK_DESIGN_TOKEN !== onlyIfToken) { skippedReason = 'TOKEN_MISMATCH'; return null; }
    if (expectedEntry !== null) {
      if (!cur || cur.env?.SYNK_DESIGN_TOKEN !== expectedEntry.env?.SYNK_DESIGN_TOKEN) { skippedReason = 'TOKEN_MISMATCH'; return null; }
      if (cur.command !== expectedEntry.command || !deepEqual(cur.args, expectedEntry.args)) { skippedReason = 'ENTRY_MODIFIED'; return null; }
    }
    if (entry === null) {
      if (!cur) { skippedReason = 'ALREADY_ABSENT'; return null; }
      if (onlyIfToken !== null && hasUserExtraFields(cur)) {
        const cleaned = cloneEntryVal(cur);
        if (isPlainObj(cleaned.env)) {
          for (const k of MANAGED_ENV_KEYS) delete cleaned.env[k];
          if (Object.keys(cleaned.env).length === 0) delete cleaned.env;
        }
        return transformEntry(content, host, cleaned, {preserveExisting: false});
      }
      return transformEntry(content, host, null);
    }
    const effective = onlyIfToken !== null && isPlainObj(cur) ? mergeEntryForRollback(cur, entry, expectedEntry) : entry;
    return transformEntry(content, host, effective, {preserveExisting: false});
  }, envOpts, {hooks});
  if (res.ok && skippedReason) return {...res, restored: false, skipped: true, reason: skippedReason};
  return res.ok ? {...res, restored: Boolean(res.changed)} : {...res, restored: false};
}
/*
 * synk_design 항목만 지운다. 백업은 되살리지 않는다.
 * GB19 · GC6 · GD8: 형식 손상 INVALID_CONFIG, verify 불일치 NOT_OWNER, 삭제 커밋 뒤 사후 검증 실패 시 written: true · previous를 반환한다.
 */
async function unbindHost({hostId, envOpts = {}, verify = null, hooks} = {}) {
  let previous = null;
  let pinnedPrevious = false;
  const res = await mutateHostConfig(hostId, (content, host) => {
    if (!content.trim()) return null;
    const cur = currentEntry(content, host);
    if (!cur) return null;
    if (!pinnedPrevious) previous = cur;
    if (typeof verify === 'function' && verify(cur) !== true) throw fail('NOT_OWNER');
    return transformEntry(content, host, null);
  }, envOpts, {hooks, onCommitted: () => { pinnedPrevious = true; }});
  if (res.ok) return {...res, ...(pinnedPrevious ? {changed: true, previous} : {})};
  if (pinnedPrevious) return {...res, written: true, previous};
  return res;
}
/* 설정의 실행 파일이 실제로 있고 실행할 수 있는지 */
function commandRunnable(command, platform = process.platform) {
  if (typeof command !== 'string' || !command || !path.isAbsolute(command)) return false;
  try {
    if (!fs.statSync(command).isFile()) return false;
    if (platform !== 'win32') fs.accessSync(command, fs.constants.X_OK);
    else fs.accessSync(command, fs.constants.R_OK);
    return true;
  } catch { return false; }
}
/* GC9 · GD12: args에 실제 존재하는 solio-design-mcp-server.cjs 절대 경로가 있어야 실행 가능하다 */
function proxyScriptRunnable(entry) {
  if (!entry || !Array.isArray(entry.args) || entry.args.length === 0) return false;
  const script = entry.args.find(a => typeof a === 'string' && SERVER_SCRIPT_RE.test(a));
  if (typeof script !== 'string' || !script || !path.isAbsolute(script)) return false;
  try { return fs.statSync(script).isFile(); } catch { return false; }
}
function socketMatchesEntry(entry, expectedSocketPath, platform = process.platform) {
  if (!expectedSocketPath) return true;
  const raw = entry?.env?.SYNK_DESIGN_SOCKET_PATH;
  if (typeof raw !== 'string' || !raw.trim()) return false;
  if (platform === 'win32') return raw.trim().toLowerCase() === String(expectedSocketPath).trim().toLowerCase();
  return path.resolve(raw.trim()) === path.resolve(String(expectedSocketPath).trim());
}
/*
 * 설정 파일 항목 + tokens.json의 지금 회원 · 지금 wipe_epoch 유효 토큰이 함께 맞고,
 * GB20 · GC8 · GC9 · GD12 · GD13: 비활성화가 아니고 저장된 실행 파일(command) · 프록시 · 소켓 주소가 맞을 때만 「연결됨」.
 * 기존 연결은 저장된 command 실행 가능 여부로 직접 판정하고, nodeAvailable은 미연결(신규 연결) 호스트에만 적용한다.
 */
async function inspectHostStatuses({tokens = [], subjectHash, wipeEpoch = 0, nodeAvailable = true, socketPath = null, envOpts = {}} = {}) {
  const out = [];
  const platform = envOpts.platform || process.platform;
  for (const host of MCP_HOSTS) {
    const bound = await readBoundEntry(host.id, envOpts);
    const raw = bound.entry?.env?.SYNK_DESIGN_TOKEN || null;
    let status = 'disconnected', statusLabel = '연결 안 됨', tokenId = null;
    if (bound.exists && raw) {
      const hash = sha256Hex(raw);
      const matched = tokens.find(t => t && !t.revoked_at && t.token_sha256 === hash && t.host_id === host.id && t.subject_hash === subjectHash && Number(t.wipe_epoch) === Number(wipeEpoch));
      if (matched) {
        tokenId = matched.token_id;
        if (bound.entry?.enabled === false || bound.entry?.disabled === true || bound.disabledExternally) {
          status = 'disconnected'; statusLabel = '연결 안 됨';
        } else if (!commandRunnable(bound.entry.command, platform)) {
          status = 'node_missing'; statusLabel = 'Node 설치 필요';
        } else if (!proxyScriptRunnable(bound.entry)) {
          status = 'disconnected'; statusLabel = '연결 안 됨';
        } else if (socketPath && !socketMatchesEntry(bound.entry, socketPath, platform)) {
          status = 'disconnected'; statusLabel = '재연결 필요';
        } else {
          status = 'connected'; statusLabel = '연결됨';
        }
      }
    }
    if (!tokenId && status === 'disconnected' && !nodeAvailable) { status = 'node_missing'; statusLabel = 'Node 설치 필요'; }
    out.push({id: host.id, label: host.label, fileLabel: host.fileLabel, status, statusLabel, bound: bound.exists, tokenId});
  }
  return out;
}

/* 외부 코딩 도구에 붙이는 디자인 스킬 원문. 토큰 · 경로 · 회원 정보가 없다 */
function buildDesignSkillMarkdown() {
  return ['---', 'name: synk-design', 'description: 솔리오 디자인실에 화면 시안을 맡깁니다. 랜딩 페이지, 웹 앱, 모바일 화면, 슬라이드 시안이 필요할 때 씁니다. 사업계획서 정본과 브랜드 키트가 자동으로 들어갑니다.', '---', '',
    '# 솔리오 디자인실', '',
    '화면 디자인이 필요할 때 직접 HTML과 CSS를 짜기 전에 솔리오 디자인실 MCP 서버(synk_design)를 먼저 부릅니다.', '',
    '## 먼저 갖출 것(MCP 도구를 부르기 위한 전제)', '',
    '- 이 PC에 Node(node 실행 파일)가 설치되어 있어야 합니다. synk_design 서버는 Node로 돕니다.',
    '- 솔리오 PC 앱이 실행 중이고 로그인되어 있어야 합니다.',
    '- 솔리오 디자인실의 외부 도구 연결에서 이 도구를 연결해 두어야 합니다. 연결을 해제하거나 다른 계정으로 바꾸면 도구 호출이 멈춥니다.',
    '- 위 조건을 갖추지 못했으면 MCP 도구를 부르지 말고 아래 「Node 없이 쓰는 점검표」만 따릅니다.', '',
    '## 순서', '',
    '1. `get_design_context`로 사업계획서 정본 요약, 확정 브랜드 키트, 고른 참고 디자인, 피할 규칙을 읽습니다.',
    '2. `generate_design`에 `format`(landing, webapp, mobile, slides)과 만들고 싶은 화면을 한두 문장으로 적은 `brief`를 넘깁니다. React 컴포넌트가 필요하면 `returnReact: true`를 씁니다.',
    '3. 받은 시안을 고칠 때는 직접 고치기보다 `revise_design`에 `designId`와 고칠 점을 넘깁니다.',
    '4. 직접 만든 HTML은 `check_design_slop`으로 뻔한 배치, 낮은 대비, 반응형 누락을 점검합니다. 이 점검은 AI를 부르지 않습니다.',
    '5. 지난 시안은 `list_recent_designs`로 찾습니다.', '',
    '## 지킬 것', '',
    '- 받은 HTML은 외부 주소를 부르지 않는 자립형 문서입니다. 프로젝트에 넣을 때 외부 글꼴이나 스크립트를 덧붙이지 않습니다.',
    '- 확인되지 않은 실적이나 숫자를 시안에 넣지 않습니다.',
    '- 맞춤 이미지는 솔리오에서 회원이 허용했을 때만 만들어집니다. 허용하지 않았으면 맞춤 SVG로 옵니다.',
    '- 생성과 수정은 30분에 10건, 하루 40건까지입니다. 한도에 닿으면 잠시 기다립니다.', '',
    '## Node 없이 쓰는 점검표(디자인 원칙과 AI 티 방지)', '',
    'Node나 솔리오 연결이 없어도 이 절만으로 화면을 만들고 점검할 수 있습니다.', '',
    '### 디자인 원칙', '',
    '- 자립형 HTML 하나로 만들고 script, iframe, 외부 이미지, 외부 글꼴, 외부 CSS, @import를 쓰지 않습니다.',
    "- 글꼴은 Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui 순서의 시스템 글꼴만 씁니다.",
    '- 브랜드 주색을 단추와 강조에 쓰고, 바탕은 차분한 단색으로 둡니다.',
    '- 본문 글자와 바탕의 대비를 4.5:1 이상으로 맞춥니다.',
    '- @media 규칙으로 폭 640px 이하 모바일 배치를 반드시 넣고, 누르는 단추는 44px 이상으로 둡니다.',
    '- 한국어 문구는 담백하고 구체적으로 쓰고, 고객이 얻는 이득을 먼저 말합니다.', '',
    '### AI 티 방지 점검표', '',
    '- [ ] 보라색 계열 그라데이션이 없다.',
    '- [ ] 모든 구역을 똑같은 3열 카드로 채우지 않았다.',
    '- [ ] 회색 위 연회색 글씨 같은 낮은 대비가 없다.',
    '- [ ] 가운뎃점과 줄표를 화면 문구에 쓰지 않았다.',
    '- [ ] "혁신적인", "차원이 다른", "최고의" 같은 뻔한 수식어가 없다.',
    '- [ ] lorem ipsum, 회사명, Your Brand 같은 자리표시자가 남지 않았다.',
    '- [ ] 확인되지 않은 실적, 매출, 고객 수, 후기 숫자를 지어내지 않았다.',
    '- [ ] 외부 주소에서 그림, 글꼴, CSS를 불러오지 않는다.',
    '- [ ] 브랜드 이름이 첫 화면에 보인다.', ''].join('\n');
}

module.exports = {MCP_HOSTS, HOST_IDS, SERVER_KEY, resolveHostConfigPath, resolveServerScriptPath, findSystemNode, resolveNodeRunner, buildServerEntry, bindHost, unbindHost, restoreHostEntry,
  readBoundEntry, inspectHostStatuses, buildDesignSkillMarkdown, parseTomlServerEntry, parseTomlHeader, stripTomlSection, tomlSynkDefinitions, validateToml, expandInlineMcpServers,
  scanJsonc, editJsoncMember, stripJsonComments, parseHostJson, mutateHostConfig, commandRunnable, proxyScriptRunnable, socketMatchesEntry, restrictWindowsAcl, writePrivateTempFile, verifyFinalFilePermissions, sameSnapshot, MESSAGES};
