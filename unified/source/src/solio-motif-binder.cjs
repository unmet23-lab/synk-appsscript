'use strict';
// SYNK 모티프 원클릭 MCP 호스트 바인더(Claude 터미널, Claude 데스크톱, Codex, Gemini 터미널).
// - CA6: 설정 파일 존재 + tokens.json 유효성(미폐기·현재 계정·현재 칸·현재 wipe_epoch) 2중 정직 상태 판정
// - CA8: 심볼릭 링크 거부, 최초 1회 .synk-motif.bak 백업, 읽기-수정-쓰기 해시 검증 최대 3회 재시도, 파일 권한 보존
// - CA9: 패키징 Electron 호환(ELECTRON_RUN_AS_NODE=1, app.asar.unpacked 우선 해석)
// - UI 노출 이름에 가운뎃점, 줄표, Claude Code 문자열을 쓰지 않는다.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { assertNotSymlink, atomicWriteFile, ensureDirSafe, sha256Hex, withFileLock } = require('./solio-motif-lock.cjs');
const { verifyBundledNodeBinary } = require('./motif-node-pins.cjs');

const SERVER_KEY = 'synk_motif';
const MAX_CONFLICT_RETRIES = 3;
const RECENT_DELIVERY_WINDOW_MS = 15 * 60 * 1000; // GA8/CA9: 최근 15분 이내 전달만 '최근 작업에 전달됨'으로 표시

const MCP_HOSTS = Object.freeze([
  Object.freeze({ id: 'claude_cli', label: 'Claude 터미널', format: 'json', rootKey: 'mcpServers', fileLabel: '.claude.json' }),
  Object.freeze({ id: 'claude_desktop', label: 'Claude 데스크톱', format: 'json', rootKey: 'mcpServers', fileLabel: 'claude_desktop_config.json' }),
  Object.freeze({ id: 'codex', label: 'Codex', format: 'toml', rootKey: 'mcp_servers', fileLabel: '.codex/config.toml' }),
  Object.freeze({ id: 'gemini_cli', label: 'Gemini 터미널', format: 'json', rootKey: 'mcpServers', fileLabel: '.gemini/settings.json' }),
]);

const HOST_BY_ID = Object.freeze(Object.fromEntries(MCP_HOSTS.map(h => [h.id, h])));

// B6: homeDir을 명시적으로 격리 지정한 경우 appDataDir을 호스트 process.env.APPDATA로 누수하지 않고 homeDir 하위로 계산!
function resolveHostConfigPath(hostId, opts = {}) {
  const customHome = opts.homeDir !== undefined && opts.homeDir !== null;
  const homeDir = customHome ? opts.homeDir : os.homedir();
  const appDataDir = opts.appDataDir !== undefined
    ? opts.appDataDir
    : (customHome ? null : (process.env.APPDATA || null));
  const platform = opts.platform || process.platform;
  switch (hostId) {
    case 'claude_cli':
      return path.join(homeDir, '.claude.json');
    case 'claude_desktop':
      if (platform === 'win32') {
        const base = appDataDir || path.join(homeDir, 'AppData', 'Roaming');
        return path.join(base, 'Claude', 'claude_desktop_config.json');
      }
      if (platform === 'darwin') {
        return path.join(homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
      }
      return path.join(homeDir, '.config', 'Claude', 'claude_desktop_config.json');
    case 'codex':
      return path.join(homeDir, '.codex', 'config.toml');
    case 'gemini_cli':
      return path.join(homeDir, '.gemini', 'settings.json');
    default:
      throw Object.assign(new Error(`Unknown MCP host: ${hostId}`), { code: 'UNKNOWN_HOST' });
  }
}

/**
 * CA9/CB6: app.asar 패키징 환경에서는 반드시 app.asar.unpacked의 서버·락·코어 존재를 확인해 반환한다.
 */
function resolveServerScriptPath(rawScriptPath = path.join(__dirname, 'solio-motif-mcp-server.cjs'), { packaged = false } = {}) {
  const normalized = path.resolve(rawScriptPath);
  const asarToken = `${path.sep}app.asar${path.sep}`;
  if (normalized.includes(asarToken)) {
    const unpacked = normalized.replace(asarToken, `${path.sep}app.asar.unpacked${path.sep}`);
    const unpackedDir = path.dirname(unpacked);
    const hasDeps = fs.existsSync(unpacked) &&
      fs.existsSync(path.join(unpackedDir, 'solio-motif-lock.cjs')) &&
      fs.existsSync(path.join(unpackedDir, 'solio-motif-crypto.cjs')) &&
      fs.existsSync(path.join(unpackedDir, 'motif-core', 'index.mjs'));
    if (hasDeps) return unpacked;
    if (packaged) {
      throw Object.assign(
        new Error('설치판의 로컬 연결 서버 파일을 찾지 못했습니다. 앱을 다시 설치하거나 브리프 카드 복사를 이용해 주세요.'),
        { code: 'SERVER_SCRIPT_MISSING' },
      );
    }
  }
  return normalized;
}

// GA3: 비교용 경로 정규화(실경로 해석 → 절대 경로, Windows는 대소문자 무시)
function normalizeForCompare(p, platform = process.platform) {
  let out;
  try { out = fs.realpathSync.native(p); } catch { out = path.resolve(p); }
  out = path.resolve(out);
  return platform === 'win32' || process.platform === 'win32' ? out.toLowerCase() : out;
}

function findSystemNode(platform = process.platform, env = process.env, { excludeDir = null } = {}) {
  // GA3: 거절된 동봉 Node 폴더가 PATH에 있어도 그 바이너리를 system으로 다시 고르지 않는다
  const excluded = typeof excludeDir === 'string' && excludeDir ? normalizeForCompare(excludeDir, platform) : null;
  const isExcluded = candidate => {
    if (!excluded) return false;
    if (normalizeForCompare(path.dirname(candidate), platform) === excluded) return true;
    const real = normalizeForCompare(candidate, platform);
    return path.dirname(real) === excluded || real.startsWith(excluded + path.sep);
  };
  const names = platform === 'win32' ? ['node.exe'] : ['node'];
  const dirs = [];
  const pathVal = env?.PATH || env?.Path || '';
  for (const part of String(pathVal).split(path.delimiter)) {
    const trimmed = part.trim();
    if (trimmed) dirs.push(trimmed);
  }
  if (platform === 'win32') {
    if (env?.ProgramFiles) dirs.push(path.join(env.ProgramFiles, 'nodejs'));
    if (env?.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, 'Programs', 'nodejs'));
  } else {
    dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin');
  }
  for (const dir of [...new Set(dirs)]) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (fs.statSync(candidate).isFile() && !isExcluded(candidate)) return candidate;
      } catch { /* skip */ }
    }
  }
  return null;
}

/**
 * GA14: 앱 번들보다 위 조상 폴더를 루트(/)까지 올라가며 본다(POSIX 전용).
 * 링크는 거부한다(macOS 루트 소유 /tmp · /var 같은 OS 표준 링크만 실제 경로를 이어서 본다).
 * 타인 쓰기는 root 또는 현재 사용자 소유 sticky 임시 루트만, 그룹 쓰기는 root 소유 /Applications와 root 소유 sticky 루트만 허용한다.
 * @returns {string|null}
 */
function checkBundleAncestors(startDir) {
  const myUid = typeof process.getuid === 'function' ? process.getuid() : null;
  let cur = startDir;
  const seen = new Set();
  for (let guard = 0; guard < 256; guard++) {
    if (seen.has(cur)) return 'MOTIF_NODE_SYMLINK';
    seen.add(cur);
    const s = fs.lstatSync(cur);
    if (s.isSymbolicLink()) {
      const osRootLink = process.platform === 'darwin' && s.uid === 0 && (cur === '/tmp' || cur === '/var');
      if (!osRootLink) return 'MOTIF_NODE_SYMLINK';
      cur = fs.realpathSync(cur);
      continue;
    }
    const sticky = (s.mode & 0o1000) !== 0;
    if ((s.mode & 0o002) !== 0 && !(sticky && (s.uid === 0 || (myUid !== null && s.uid === myUid)))) return 'MOTIF_NODE_WRITABLE';
    if ((s.mode & 0o020) !== 0 && !((cur === '/Applications' && s.uid === 0) || (sticky && s.uid === 0))) return 'MOTIF_NODE_WRITABLE';
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
  return 'MOTIF_NODE_UNREADABLE';
}

/**
 * GA1: 해시가 맞더라도 실행 파일·폴더가 심볼릭 링크이거나(비-Windows) 타인 쓰기 권한이 있으면 bundled로 채택하지 않는다.
 * 설정 파일에 실행 경로를 적는 것은 외부 AI 호스트 규격상 한계이므로, 경로가 가리키는 바이너리를 바꿀 수 없는 상태일 때만 등록한다.
 * @returns {string|null} 거절 코드 또는 null(통과)
 */
function checkBundledBinaryGuard(binaryPath, dirPath, platform = process.platform) {
  try {
    const dirStat = fs.lstatSync(dirPath);
    const st = fs.lstatSync(binaryPath);
    if (dirStat.isSymbolicLink() || st.isSymbolicLink()) return 'MOTIF_NODE_SYMLINK';
    if (!st.isFile()) return 'MOTIF_NODE_MISSING';
    if (platform !== 'win32' && process.platform !== 'win32') {
      // GA1: 상위 resources 폴더도 링크가 아니고 그룹 · 타인 쓰기가 막혀 있어야 한다(0777이면 motif-node 폴더를 통째로 바꿔치기할 수 있다)
      const resourcesDir = path.dirname(dirPath);
      const parentStat = fs.lstatSync(resourcesDir);
      if (parentStat.isSymbolicLink()) return 'MOTIF_NODE_SYMLINK';
      // CA8: 그룹 · 타인 쓰기 비트 모두 막는다
      if ((st.mode & 0o022) !== 0 || (dirStat.mode & 0o022) !== 0 || (parentStat.mode & 0o022) !== 0) return 'MOTIF_NODE_WRITABLE';
      // GA3: 실행 비트가 없는 동봉 바이너리는 고르지 않고 시스템 Node로 넘긴다
      if ((st.mode & 0o111) === 0) return 'MOTIF_NODE_NOT_EXECUTABLE';
      // GA4: 모드 비트가 있어도 지금 프로세스가 실행할 수 없으면(ACL · noexec 등) 고르지 않는다
      try { fs.accessSync(binaryPath, fs.constants.X_OK); } catch { return 'MOTIF_NODE_NOT_EXECUTABLE'; }
      // A9 · GA14: 앱 번들 자체 경로(Resources의 부모 = Contents 또는 설치 폴더, macOS면 *.app 루트)는 sticky 예외 없이
      // 링크 · 그룹 · 타인 쓰기를 모두 막는다(타인 소유 0o1777 Contents · *.app로 motif-node를 바꿔치기하지 못하게 한다)
      const bundleCode = s => {
        if (s.isSymbolicLink()) return 'MOTIF_NODE_SYMLINK';
        if ((s.mode & 0o022) !== 0) return 'MOTIF_NODE_WRITABLE';
        return null;
      };
      let topBundle = resourcesDir;
      if (path.basename(resourcesDir).toLowerCase() === 'resources') {
        const parent2 = path.dirname(resourcesDir);
        const code2 = bundleCode(fs.lstatSync(parent2));
        if (code2) return code2;
        topBundle = parent2;
        if (path.basename(parent2) === 'Contents') {
          const appRoot = path.dirname(parent2);
          const code3 = bundleCode(fs.lstatSync(appRoot));
          if (code3) return code3;
          topBundle = appRoot;
        }
      }
      // GA14: 번들 위 조상 폴더도 파일 시스템 루트까지 링크 · 쓰기 권한을 본다
      const ancestorCode = checkBundleAncestors(path.dirname(path.resolve(topBundle)));
      if (ancestorCode) return ancestorCode;
    }
    return null;
  } catch (err) {
    return err?.code === 'ENOENT' ? 'MOTIF_NODE_MISSING' : 'MOTIF_NODE_UNREADABLE';
  }
}

/**
 * 동봉 Node 검사(핀 대조 + GA1 권한 가드). resourcesPath가 없으면 null, 통과하면 { path }, 거절이면 { code }.
 */
function probeBundledNode({ resourcesPath = null, motifNodeSha256 = null, platform = process.platform } = {}) {
  if (typeof resourcesPath !== 'string' || !resourcesPath) return null;
  const dir = path.join(resourcesPath, 'motif-node');
  const bundled = verifyBundledNodeBinary(dir, { platform, expectedBinarySha256: motifNodeSha256 });
  if (!bundled.ok) return { code: bundled.code };
  const guard = checkBundledBinaryGuard(bundled.path, dir, platform);
  return guard === null ? { path: bundled.path } : { code: guard };
}

/**
 * 설계서 4절 실행기 우선순위: injected → bundled(resources/motif-node, 심볼릭 링크 거부 + 서명된 runtime.json 핀 SHA-256 대조)
 * → system(PATH · 표준 설치 경로) → electron_dev(비패키징 Electron 전용, ELECTRON_RUN_AS_NODE) → null(NODE_MISSING).
 * 패키징 Solio는 PLATFORM_FUSES.runAsNode=false라 Electron 자신을 Node로 쓰지 않는다.
 */
function resolveNodeRunner({
  nodeExecutable,
  resourcesPath = null,
  motifNodeSha256 = null,
  platform = process.platform,
  env = process.env,
  packaged = false,
} = {}) {
  if (typeof nodeExecutable === 'string' && nodeExecutable) {
    return { command: nodeExecutable, asNode: Boolean(process.versions.electron && nodeExecutable === process.execPath), source: 'injected' };
  }
  const probe = probeBundledNode({ resourcesPath, motifNodeSha256, platform });
  if (probe && probe.path) return { command: probe.path, asNode: false, source: 'bundled' };
  const bundledCode = probe ? probe.code : null;
  if (!process.versions.electron) {
    return { command: process.execPath, asNode: false, source: 'system', ...(bundledCode ? { bundledCode } : {}) };
  }
  // GA3: 동봉 Node가 거절됐으면 같은 폴더의 바이너리가 PATH로 다시 채택되지 않게 제외한다
  const sysNode = findSystemNode(platform, env, bundledCode ? { excludeDir: path.join(resourcesPath, 'motif-node') } : {});
  if (sysNode) return { command: sysNode, asNode: false, source: 'system', ...(bundledCode ? { bundledCode } : {}) };
  if (!packaged) return { command: process.execPath, asNode: true, source: 'electron_dev', ...(bundledCode ? { bundledCode } : {}) };
  return null;
}

// 「내 모티프」 실행 환경 표시(runtime_status). 경로는 화면으로 보내지 않는다.
function inspectRuntimeStatus({ nodeExecutable, resourcesPath = null, motifNodeSha256 = null, platform = process.platform, env = process.env, packaged = false } = {}) {
  let runner = null;
  try { runner = resolveNodeRunner({ nodeExecutable, resourcesPath, motifNodeSha256, platform, env, packaged }); } catch { runner = null; }
  const source = runner ? runner.source : 'missing';
  // A6: 실행기를 못 찾은 경우에도 동봉 Node 거절 사유(예: MOTIF_NODE_HASH_MISMATCH)를 그대로 보여 준다
  let missingCode = null;
  if (!runner && resourcesPath) {
    try { missingCode = probeBundledNode({ resourcesPath, motifNodeSha256, platform })?.code || null; } catch { missingCode = null; }
  }
  const labels = {
    bundled: '실행 환경: 솔리오 내장 Node 런타임 사용 중',
    injected: '실행 환경: 이 PC의 Node.js 사용 중',
    system: '실행 환경: 이 PC의 Node.js 사용 중',
    electron_dev: '실행 환경: 개발용 Electron 런타임 사용 중',
    missing: '실행 환경: Node.js가 없어 브리프 카드 복사를 안내합니다.',
  };
  return {
    source,
    ok: source !== 'missing',
    label: labels[source],
    bundled_rejected: runner?.bundledCode || (source === 'missing' && resourcesPath ? (missingCode || 'MOTIF_NODE_UNAVAILABLE') : null),
  };
}

function buildServerEntry({ nodeExecutable, serverScriptPath, storeDir, token, platform = process.platform, packaged = false, resourcesPath = null, motifNodeSha256 = null, env = process.env }) {
  const runner = resolveNodeRunner({ nodeExecutable, platform, packaged, resourcesPath, motifNodeSha256, env });
  if (!runner) {
    throw Object.assign(
      new Error('Node.js 실행 파일을 찾지 못했습니다. Node.js를 설치하거나 아래 브리프 카드 복사를 이용해 주세요.'),
      { code: 'NODE_MISSING' },
    );
  }
  const script = resolveServerScriptPath(serverScriptPath, { packaged });
  return {
    command: runner.command,
    args: [script],
    env: {
      ...(runner.asNode ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      SYNK_MOTIF_STORE_DIR: path.resolve(storeDir),
      SYNK_MOTIF_TOKEN: token,
      // GA2: 동봉 런타임이면 서명된 핀을 함께 넘겨 MCP 서버가 기동 직후 자기 실행 파일 해시를 다시 대조하게 한다
      ...(runner.source === 'bundled' && typeof motifNodeSha256 === 'string' ? { SYNK_MOTIF_NODE_SHA256: motifNodeSha256 } : {}),
    },
  };
}

// CB4: Gemini ~/.gemini/settings.json 등의 JSONC 주석(//, /* */)과 끝 쉼표를 문자열 안전하게 제거해 파싱
function stripJsonComments(input) {
  const str = String(input || '');
  let out = '';
  let inStr = false;
  let escaped = false;
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    const next = str[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < str.length && str[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < str.length && !(str[i] === '*' && str[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function parseHostJson(content, hostId) {
  try {
    return JSON.parse(content);
  } catch (err) {
    if (hostId === 'gemini_cli') {
      return JSON.parse(stripJsonComments(content));
    }
    throw err;
  }
}

// ── TOML 정밀 파서/편집기(Codex ~/.codex/config.toml의 [mcp_servers.synk_motif] 블록만 편집) ──
function escapeTomlString(str) {
  return `"${String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n')}"`;
}

function unescapeTomlString(raw) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

// GA1/CA3/GB1: 따옴표 안의 대괄호([projects.'C:\Work\Pilot [2026]'])와 [[skills.config]] 모두 정확히 파싱하는 문자 단위 스캐너!
function parseTomlHeader(line) {
  const s = String(line || '');
  let i = 0;
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  if (s[i] !== '[') return null;
  const isArray = s[i + 1] === '[';
  const start = i + (isArray ? 2 : 1);
  let quote = null;
  let escaped = false;
  let end = -1;
  for (let j = start; j < s.length; j++) {
    const ch = s[j];
    if (quote === '"') {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quote = null;
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ']') {
      if (isArray) {
        if (s[j + 1] !== ']') return null;
        end = j;
        i = j + 2;
      } else {
        end = j;
        i = j + 1;
      }
      break;
    }
  }
  if (end < 0) return null;
  const trailing = s.slice(i).trim();
  if (trailing && !trailing.startsWith('#')) return null;

  const rawName = s.slice(start, end).trim();
  if (!rawName) return null;
  // 따옴표 바깥의 '.'으로만 세그먼트 분리
  const segs = [];
  let cur = '';
  quote = null;
  escaped = false;
  for (let k = 0; k < rawName.length; k++) {
    const ch = rawName[k];
    if (quote === '"') {
      cur += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quote = null;
    } else if (quote === "'") {
      cur += ch;
      if (ch === "'") quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '.') {
      segs.push(unescapeTomlString(cur.trim()));
      cur = '';
    } else {
      cur += ch;
    }
  }
  segs.push(unescapeTomlString(cur.trim()));
  return { isArray, rawName, normalized: segs.join('.') };
}

function stripTomlSection(tomlText, tablePrefixes) {
  const lines = String(tomlText || '').split(/\r?\n/);
  const kept = [];
  let skipping = false;

  for (const line of lines) {
    const header = parseTomlHeader(line);
    if (header) {
      // 배열 표 머리([[skills.config]])가 나오면 즉시 skipping 해제!
      skipping = !header.isArray && tablePrefixes.some(p => header.normalized === p || header.normalized.startsWith(`${p}.`));
      if (skipping) continue;
    }
    if (!skipping) kept.push(line);
  }

  while (kept.length > 0 && kept[kept.length - 1].trim() === '') kept.pop();
  return kept.length ? kept.join('\n') + '\n' : '';
}

const TOML_BARE_KEY_RE = /^[A-Za-z0-9_-]+$/;

// P1-1: 하드코딩 3개가 아니라 entry.env 전체(SYNK_MOTIF_NODE_SHA256 포함)를 Codex config.toml env 표에 빠짐없이 기록한다
function renderTomlEntry(entry) {
  const envLines = [];
  for (const [key, value] of Object.entries(entry?.env || {})) {
    if (value === undefined || value === null) continue;
    const tomlKey = TOML_BARE_KEY_RE.test(key) ? key : escapeTomlString(key);
    envLines.push(`${tomlKey} = ${escapeTomlString(value)}`);
  }
  const lines = [
    `[mcp_servers.${SERVER_KEY}]`,
    `command = ${escapeTomlString(entry.command)}`,
    `args = [${entry.args.map(escapeTomlString).join(', ')}]`,
    '',
    `[mcp_servers.${SERVER_KEY}.env]`,
    ...envLines,
  ];
  return lines.join('\n') + '\n';
}

function parseTomlServerEntry(tomlText) {
  const lines = String(tomlText || '').split(/\r?\n/);
  let section = null;
  let found = false;
  const entry = { command: null, args: [], env: {} };

  for (const line of lines) {
    const header = parseTomlHeader(line);
    if (header) {
      section = header.isArray ? null : header.normalized;
      if (section === `mcp_servers.${SERVER_KEY}`) found = true;
      continue;
    }
    if (section !== `mcp_servers.${SERVER_KEY}` && section !== `mcp_servers.${SERVER_KEY}.env`) continue;
    const kv = line.match(/^\s*([A-Za-z0-9_.-]+)\s*=\s*(.+?)\s*$/);
    if (!kv) continue;
    const key = kv[1];
    const valRaw = kv[2];
    if (section === `mcp_servers.${SERVER_KEY}`) {
      if (key === 'command') entry.command = unescapeTomlString(valRaw);
      else if (key === 'args') {
        const arrMatch = valRaw.match(/^\[(.*)\]$/);
        if (arrMatch) {
          const items = arrMatch[1].match(/"(?:\\.|[^"\\])*"|'(?:[^']*)'/g) || [];
          entry.args = items.map(unescapeTomlString);
        }
      }
    } else if (section === `mcp_servers.${SERVER_KEY}.env`) {
      entry.env[key] = unescapeTomlString(valRaw);
    }
  }
  return found ? entry : null;
}

async function snapshotFile(filePath) {
  await assertNotSymlink(filePath);
  try {
    const st = await fsp.lstat(filePath);
    if (st.isSymbolicLink() || !st.isFile()) {
      throw Object.assign(new Error('Target is not a regular file'), { code: 'SYMLINK_FORBIDDEN' });
    }
    const content = await fsp.readFile(filePath, 'utf8');
    return {
      exists: true,
      content,
      sha256: sha256Hex(content),
      mode: st.mode & 0o777,
      mtimeMs: st.mtimeMs,
      size: st.size,
      dev: st.dev,
      ino: st.ino,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return { exists: false, content: '', sha256: null, mode: 0o600, mtimeMs: 0, size: 0, dev: 0, ino: 0 };
    }
    throw err;
  }
}

async function ensureBackupOnce(filePath, content, mode) {
  const backupPath = `${filePath}.synk-motif.bak`;
  try {
    await fsp.lstat(backupPath);
    return; // 최초 1회 백업 유지
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
  await atomicWriteFile(backupPath, content, { mode: mode || 0o600 });
}

async function readBoundEntry(hostId, envOpts = {}) {
  const host = HOST_BY_ID[hostId];
  if (!host) return { exists: false, entry: null };
  const filePath = resolveHostConfigPath(hostId, envOpts);
  let snap;
  try {
    snap = await snapshotFile(filePath);
  } catch (err) {
    return { exists: false, entry: null, error: err?.code || 'READ_FAILED' };
  }
  if (!snap.exists) return { exists: false, entry: null };

  if (host.format === 'json') {
    try {
      const parsed = parseHostJson(snap.content || '{}', hostId);
      const entry = parsed?.[host.rootKey]?.[SERVER_KEY] || null;
      return { exists: !!entry, entry };
    } catch {
      return { exists: false, entry: null, error: 'INVALID_JSON' };
    }
  }
  const entry = parseTomlServerEntry(snap.content);
  return { exists: !!entry, entry };
}

/**
 * CA8: 읽기 시점 스냅샷 해시 대조 + 최대 3회 재시도 + 권한 보존 + 최초 1회 .bak 백업.
 */
async function mutateHostConfig(hostId, transformFn, envOpts = {}) {
  const host = HOST_BY_ID[hostId];
  if (!host) throw Object.assign(new Error(`Unknown host: ${hostId}`), { code: 'UNKNOWN_HOST' });
  const filePath = resolveHostConfigPath(hostId, envOpts);
  const bindLockPath = `${filePath}.synk-motif.lock`;

  // GA2/CA8/GB2/GB13/CB3: 파일 락 + 임시파일 선기록·fsync 뒤 최종 해시 대조 후 단일 rename + 0600 권한 강화 + 안전 한국어 오류!
  try {
    return await withFileLock(bindLockPath, async () => {
      for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt++) {
        const before = await snapshotFile(filePath);
        const nextContent = transformFn(before.content, host);
        if (nextContent === null) {
          return { ok: true, changed: false, fileLabel: host.fileLabel };
        }

        if (before.exists) {
          await ensureBackupOnce(filePath, before.content, 0o600);
        }

        // GB2: 임시 파일 쓰기·fsync를 해시 재확인 이전에 끝내 rename 직전 창을 단일 시스템 콜로 최소화!
        const dir = path.dirname(filePath);
        await ensureDirSafe(dir);
        const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
        const fh = await fsp.open(tmpPath, 'wx', 0o600);
        try {
          await fh.writeFile(nextContent, 'utf8');
          await fh.sync();
        } finally {
          await fh.close();
        }
        try {
          // GB13: 평문 열쇠를 담는 설정 파일은 기존 0644 권한을 그대로 두지 않고 0600으로 강화!
          try { await fsp.chmod(tmpPath, 0o600); } catch { /* ignore on win32 */ }
          const check = await snapshotFile(filePath);
          if (
            check.exists !== before.exists ||
            check.sha256 !== before.sha256 ||
            check.size !== before.size ||
            check.mtimeMs !== before.mtimeMs ||
            check.ino !== before.ino
          ) {
            try { await fsp.unlink(tmpPath); } catch { /* ignore */ }
            continue;
          }
          await fsp.rename(tmpPath, filePath);
          return { ok: true, changed: true, fileLabel: host.fileLabel };
        } catch (renameErr) {
          try { await fsp.unlink(tmpPath); } catch { /* ignore */ }
          throw renameErr;
        }
      }

      return {
        ok: false,
        code: 'CONCURRENT_MODIFICATION',
        message: '외부 AI 앱이 설정 파일을 동시에 수정하고 있어 덮어쓰지 않았습니다. 잠시 후 다시 눌러 주세요.',
      };
    });
  } catch (err) {
    // CB3: 내부 영문 오류나 로컬 절대 경로를 절대 사용자 메시지에 노출하지 않는다!
    const code = err?.code || 'BIND_FAILED';
    const messageMap = {
      INVALID_CONFIG: '외부 AI 설정 파일 형식이 손상되어 안전하게 중단했습니다.',
      SYMLINK_FORBIDDEN: '심볼릭 링크가 연결된 설정 파일에는 안전을 위해 쓰지 않습니다.',
      LOCK_TIMEOUT: '다른 AI 프로그램이 설정 파일을 사용 중입니다. 잠시 후 다시 눌러 주세요.',
      CONCURRENT_MODIFICATION: '외부 AI 앱이 설정 파일을 동시에 수정하고 있어 덮어쓰지 않았습니다. 잠시 후 다시 눌러 주세요.',
      NODE_MISSING: 'Node.js 실행 파일을 찾지 못했습니다. Node.js를 설치하거나 브리프 카드 복사를 이용해 주세요.',
      SERVER_SCRIPT_MISSING: '설치판의 로컬 연결 서버 파일을 찾지 못했습니다. 브리프 카드 복사를 이용해 주세요.',
      EPERM: '외부 AI 앱이 설정 파일을 점유하고 있습니다. 잠시 후 다시 시도해 주세요.',
      EBUSY: '외부 AI 앱이 설정 파일을 점유하고 있습니다. 잠시 후 다시 시도해 주세요.',
      EACCES: '설정 파일에 쓸 권한이 부족합니다. 파일 권한을 확인한 뒤 다시 시도해 주세요.',
    };
    return { ok: false, code, message: messageMap[code] || '외부 설정 파일을 수정하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
}

async function bindMcpHost({ hostId, nodeExecutable, serverScriptPath, storeDir, token, packaged = false, envOpts = {}, resourcesPath = null, motifNodeSha256 = null }) {
  let entry;
  try {
    entry = buildServerEntry({
      nodeExecutable,
      serverScriptPath,
      storeDir,
      token,
      platform: envOpts.platform || process.platform,
      packaged,
      resourcesPath,
      motifNodeSha256,
      env: envOpts.env || process.env,
    });
  } catch (err) {
    return { ok: false, code: err?.code || 'BIND_FAILED', message: err?.message || '연결 설정을 만들지 못했습니다.' };
  }
  return mutateHostConfig(hostId, (content, host) => {
    if (host.format === 'json') {
      let obj = {};
      if (content.trim()) {
        try {
          obj = parseHostJson(content, hostId);
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
            throw Object.assign(new Error('Invalid JSON root'), { code: 'INVALID_CONFIG' });
          }
        } catch {
          throw Object.assign(new Error('Invalid JSON config'), { code: 'INVALID_CONFIG' });
        }
      }
      if (!obj[host.rootKey] || typeof obj[host.rootKey] !== 'object' || Array.isArray(obj[host.rootKey])) {
        obj[host.rootKey] = {};
      }
      obj[host.rootKey][SERVER_KEY] = entry;
      return JSON.stringify(obj, null, 2) + '\n';
    }
    const stripped = stripTomlSection(content, [`mcp_servers.${SERVER_KEY}`]);
    const sep = stripped ? '\n' : '';
    return `${stripped}${sep}${renderTomlEntry(entry)}`;
  }, envOpts);
}

async function unbindMcpHost({ hostId, envOpts = {} }) {
  return mutateHostConfig(hostId, (content, host) => {
    if (!content.trim()) return null;
    if (host.format === 'json') {
      let obj;
      try { obj = parseHostJson(content, hostId); } catch { return null; }
      if (!obj?.[host.rootKey]?.[SERVER_KEY]) return null;
      delete obj[host.rootKey][SERVER_KEY];
      return JSON.stringify(obj, null, 2) + '\n';
    }
    if (!parseTomlServerEntry(content)) return null;
    return stripTomlSection(content, [`mcp_servers.${SERVER_KEY}`]);
  }, envOpts);
}

/**
 * CA6: 2중 정직 상태 판정(호스트 설정 항목 존재 + 토큰 해시가 tokens.json의 현재 계정·칸·wipe_epoch 유효 토큰과 일치).
 */
async function inspectHostStatuses({
  tokens = [],
  subjectHash,
  compartmentId,
  wipeEpoch,
  lastDeliveryByHost = {},
  nowMs = Date.now(),
  envOpts = {},
  runnerOpts = null,
} = {}) {
  // P1-2: 앱 업데이트로 동봉 런타임 경로·핀이 바뀌면 옛 설정은 기동 즉시 막히므로 '재연결 필요'로 정직하게 알린다
  let runner = null;
  if (runnerOpts && typeof runnerOpts === 'object') {
    try {
      runner = resolveNodeRunner({
        platform: envOpts?.platform || process.platform,
        env: envOpts?.env || process.env,
        ...runnerOpts,
      });
    } catch { runner = null; }
  }
  const bundledPin = runner && runner.source === 'bundled' && typeof runnerOpts?.motifNodeSha256 === 'string'
    ? { command: runner.command, sha256: runnerOpts.motifNodeSha256 }
    : null;
  // A4: 실행기 옵션에 플랫폼이 없으면 호스트 환경 옵션의 플랫폼을 쓴다
  const hostPlatform = typeof runnerOpts?.platform === 'string'
    ? runnerOpts.platform
    : (typeof envOpts?.platform === 'string' ? envOpts.platform : process.platform);
  // GA2: Windows 경로는 대소문자를 구분하지 않으므로 NODE.EXE와 node.exe를 같은 파일로 본다
  const sameCommand = (a, b) => hostPlatform === 'win32'
    ? path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase()
    : a === b;
  // GA2: win32에서는 대소문자만 다른 이름도 같은 파일로 찾는다(대소문자를 구분하는 파일 시스템에서 흉내낼 때 포함)
  const commandExists = cmd => {
    if (fs.existsSync(cmd)) return true;
    // GA8: 실제 Windows 호스트는 파일 시스템이 이미 대소문자를 무시하므로 existsSync 결과를 그대로 믿는다
    if (hostPlatform !== 'win32' || process.platform === 'win32') return false;
    try {
      const want = path.basename(cmd).toLowerCase();
      return fs.readdirSync(path.dirname(cmd)).some(name => name.toLowerCase() === want);
    } catch { return false; }
  };
  const results = [];
  for (const host of MCP_HOSTS) {
    const bound = await readBoundEntry(host.id, envOpts);
    const rawToken = bound.entry?.env?.SYNK_MOTIF_TOKEN || null;
    // CA9: 미연결 호스트에 칸 단위 카드 복사 이력을 덮어쓰지 않고 솔직하게 '미연결'로 표시한다
    let status = 'disconnected';
    let statusLabel = '미연결';
    let tokenId = null;

    if (bound.exists && rawToken) {
      const hash = sha256Hex(rawToken);
      const matched = (tokens || []).find(t =>
        t &&
        !t.revoked_at &&
        t.token_sha256 === hash &&
        t.host_id === host.id &&
        t.subject_hash === subjectHash &&
        t.compartment_id === compartmentId &&
        Number(t.wipe_epoch) === Number(wipeEpoch),
      );
      const entryPin = bound.entry?.env?.SYNK_MOTIF_NODE_SHA256;
      const entryCommand = bound.entry?.command;
      // A1 · GA4: 핀이 적힌 설정인데 지금 동봉 런타임을 쓸 수 없거나(없음 · 변조 · 권한 거부 → 대체 실행기),
      // 설정의 실행 파일이 디스크에 없으면 MCP 서버가 뜨지 않으므로 '연결됨'이 아니라 재연결 필요로 판정한다
      const commandMissing = typeof entryCommand !== 'string' || !entryCommand ||
        (path.isAbsolute(entryCommand) && !commandExists(entryCommand));
      // GA3: 핀이 적힌 설정만 동봉 런타임과 대조한다. 핀 없이 시스템 · 주입 Node로 등록된 설정은
      // 동봉 런타임이 나중에 복구되어도 그 설정이 동봉 경로를 가리킬 때만 다시 묶으라고 알린다
      const hasEntryPin = typeof entryPin === 'string' && entryPin.length > 0;
      let pinMismatch;
      if (commandMissing) pinMismatch = true;
      else if (hasEntryPin) {
        pinMismatch = bundledPin
          ? (!sameCommand(entryCommand, bundledPin.command) || entryPin !== bundledPin.sha256)
          : Boolean(runnerOpts);
      } else {
        pinMismatch = Boolean(bundledPin) && sameCommand(entryCommand, bundledPin.command) && entryPin !== bundledPin.sha256;
      }
      if (!matched) {
        status = 'reconnect_required';
        statusLabel = '재연결 필요';
      } else if (pinMismatch) {
        status = 'needs_rebind';
        statusLabel = '재연결 필요';
        tokenId = matched.token_id;
      } else {
        tokenId = matched.token_id;
        const delivery = lastDeliveryByHost?.[host.id];
        const deliveredMs = delivery?.at ? Date.parse(delivery.at) : NaN;
        const isFreshDelivery =
          delivery &&
          Number(delivery.wipe_epoch) === Number(wipeEpoch) &&
          Number.isFinite(deliveredMs) &&
          nowMs - deliveredMs >= -60_000 &&
          nowMs - deliveredMs <= RECENT_DELIVERY_WINDOW_MS;
        // GA8/CA9: 최근 15분 이내 전달만 '최근 작업에 전달됨'으로 표시하고, 지나면 '연결됨'으로 정직 복귀
        if (isFreshDelivery) {
          status = 'delivered';
          statusLabel = '최근 작업에 전달됨';
        } else {
          status = 'connected';
          statusLabel = '연결됨';
        }
      }
    } else if (bound.exists) {
      status = 'reconnect_required';
      statusLabel = '재연결 필요';
    }

    results.push({
      id: host.id,
      label: host.label,
      fileLabel: host.fileLabel,
      status,
      statusLabel,
      bound: bound.exists,
      tokenId,
      lastDeliveredAt: lastDeliveryByHost?.[host.id]?.at || null,
    });
  }
  return results;
}

module.exports = {
  MCP_HOSTS,
  SERVER_KEY,
  resolveHostConfigPath,
  resolveServerScriptPath,
  resolveNodeRunner,
  checkBundledBinaryGuard,
  inspectRuntimeStatus,
  findSystemNode,
  buildServerEntry,
  bindMcpHost,
  unbindMcpHost,
  readBoundEntry,
  inspectHostStatuses,
  renderTomlEntry,
};
