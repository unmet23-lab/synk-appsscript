'use strict';
// Explicit opt-in, per repository. Only the engine supplies the roots and the exclusions.
// The AI directory is an ordinary source in the same encrypted restic snapshot.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { directory } = require('./paths.cjs');
const { readManifest } = require('./restore-tar.cjs');

const TAG = 'ai-work-v1';
const LABEL = 'AI 작업';
const MANIFEST = '복구 목록.json';
const GUIDE = '먼저 읽기.txt';
const FIXED = [
  '.codex/AGENTS.md', '.codex/session_index.jsonl', '.codex/history.jsonl',
  '.claude/CLAUDE.md', '.claude/history.jsonl', '.gemini/GEMINI.md',
];
const ROOTS = [
  ['.codex/sessions', /\.jsonl$/i], ['.codex/archived_sessions', /\.jsonl$/i],
  ['.codex/generated_images', /\.(?:png|jpe?g|webp)$/i],
  ['.codex/memories', /\.(?:md|jsonl|txt)$/i], ['.codex/memories_v2', /\.(?:md|jsonl|txt)$/i],
  ['.claude/projects', /(?:\.jsonl$|^[^/]+\/memory\/.*\.md$)/i], ['.claude/plans', /\.md$/i],
  ['.gemini/tmp', /^[^/]+\/chats\/[^/]+\.jsonl?$/i],
  ['.gemini/antigravity/brain', /\.(?:md|txt|json)$/i],
  ['.gemini/antigravity/conversations', /^[^/]+\.db$/i],
  ...['.agents', '.codex', '.claude', '.gemini', '.gemini/antigravity'].map(p =>
    [p + '/skills', /\.(?:md|txt|py|js|cjs|mjs|ts|ps1|sh|yaml|yml|json)$/i]),
];
// Directory names describe projects and skill topics. Only block known private
// locations and caches here, never arbitrary words in a folder's name.
const OMIT_PATH = /^(?:\.git|\.svn|\.venv|venv|cache|__pycache__|node_modules|dist|build|target|\.trash|\.ssh|\.aws|\.azure|\.gnupg|\.env.*|\.npmrc|\.netrc|\.mcp\.json|config\.json|settings(?:\.local)?\.json|google_accounts\.json|id_rsa|id_ed25519|CACHEDIR\.TAG)$/i;
const SECRET_BASENAME = /^\.?(?:api[_-]?keys?|auth|oauth|creds?|credentials?|tokens?|passwords?|secrets?|cookies?|private[_-]?keys?)\./i;
const SECRET_DATA = /(?:^|[._-])(?:api[_-]?keys?|auth|oauth|creds?|credentials?|tokens?|passwords?|secrets?|cookies?|private[_-]?keys?)(?:$|[._-])/i;
function privateFile(name) {
  // Keep named credentials out even if saved as Markdown. For data and plain
  // text also omit compound names like oauth_creds.json and work-token.txt.
  return SECRET_BASENAME.test(name)
    || (/\.(?:json|ya?ml|txt|db|sqlite)$/i.test(name) && SECRET_DATA.test(name));
}
const reserved = /[<>:"\\|?*\x00-\x1f]|[. ]$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
function tagged(snapshot, original) {
  return snapshot?.paths?.includes(original) && path.win32.basename(original) === LABEL
    && path.win32.basename(path.win32.dirname(original)) === TAG;
}
function slot(workDir) { return path.join(workDir, TAG, LABEL); }
const fail = () => { throw new Error('AI_WORK_INCOMPLETE'); };
async function optional(file) {
  try { return await fs.lstat(file); } catch (err) { if (err.code !== 'ENOENT') throw err; return null; }
}
async function chain(home, rel, skipped) {
  let file = home;
  for (const part of rel.split('/')) {
    file = path.join(file, part);
    const stat = await optional(file);
    if (!stat) return false;
    if (!stat.isDirectory() || stat.isSymbolicLink()) { skipped?.add(file); return false; }
  }
  return true;
}

// Never remove a pre-existing, unmarked location. The backup engine lock serializes
// all users of this per-profile scratch location. A crash leaves it for the next run.
async function clear(workDir) {
  const parent = path.dirname(slot(workDir)), mark = path.join(parent, '.owner');
  if (!await optional(parent)) return;
  await directory(parent);
  const owner = await optional(mark);
  if (!owner?.isFile() || owner.nlink !== 1 || owner.size !== TAG.length || await fs.readFile(mark, 'utf8') !== TAG) fail();
  const root = slot(workDir);
  if (await optional(root)) {
    await directory(root);
    await fs.rm(root, { recursive: true, force: false, maxRetries: 3 });
  }
}
async function openSlot(workDir) {
  await directory(workDir);
  const root = slot(workDir), parent = path.dirname(root);
  if (!await optional(parent)) await fs.mkdir(parent, { mode: 0o700 });
  await directory(parent);
  // An interruption between mkdir and the marker write may leave an empty slot.
  if (!(await fs.readdir(parent)).length) {
    await fs.writeFile(path.join(parent, '.owner'), TAG, { flag: 'wx', mode: 0o600 });
  }
  await clear(workDir);
  await fs.mkdir(root, { mode: 0o700 });
  return root;
}
function sameFile(a, b) {
  return a && b && a.dev === b.dev && a.ino === b.ino && b.nlink === 1 && b.isFile();
}
async function copyFile(source, target, before, stop) {
  const input = await fs.open(source, 'r');
  try {
    const s = await input.stat();
    if (!sameFile(before, s)) fail();
    const output = await fs.open(target, 'wx', 0o600);
    const sha = createHash('sha256');
    let lastByte;
    try {
      let copied = 0;
      const buf = Buffer.allocUnsafe(Math.min(1024 * 1024, s.size));
      while (copied < s.size) {
        stop();
        const { bytesRead } = await input.read(buf, 0, Math.min(buf.length, s.size - copied), copied);
        if (!bytesRead) fail();
        const chunk = buf.subarray(0, bytesRead);
        sha.update(chunk);
        lastByte = chunk.at(-1);
        await output.writeFile(chunk);
        copied += bytesRead;
      }
    } finally { await output.close(); }
    const after = await fs.lstat(source);
    if (!sameFile(s, after)) fail();
    const sha256 = sha.digest('hex');
    if (s.size !== after.size || s.mtimeMs !== after.mtimeMs) {
      // An active transcript may append during the copy. Only keep a complete line
      // boundary after re-reading and verifying the entire copied prefix.
      if (!/\.jsonl$/i.test(source) || after.size <= s.size || lastByte !== 10) fail();
      const verify = createHash('sha256');
      for await (const bytes of input.createReadStream({ start: 0, end: s.size - 1, autoClose: false })) {
        stop(); verify.update(bytes);
      }
      if (verify.digest('hex') !== sha256 || !sameFile(s, await fs.lstat(source))) fail();
    }
    await fs.utimes(target, s.atime, s.mtime);
    return { size: s.size, sha256 };
  } finally { await input.close(); }
}
async function sqliteCopy(file, target, before, stop, sealed) {
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const aux = await optional(file + suffix);
    if (aux && (!aux.isFile() || aux.nlink !== 1 || await sealed(file + suffix))) fail();
  }
  const { DatabaseSync, backup } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=3000; PRAGMA trusted_schema=OFF; BEGIN');
    db.prepare('SELECT count(*) FROM sqlite_master').get();
    await backup(db, target, { rate: 1024, progress: stop });
  } finally { db.close(); }
  if (!sameFile(before, await fs.lstat(file))) fail();
  const check = new DatabaseSync(target, { readOnly: true });
  try {
    check.exec('PRAGMA trusted_schema=OFF');
    const rows = check.prepare('PRAGMA quick_check(1)').all();
    if (rows.length !== 1 || rows[0].quick_check !== 'ok') fail();
  } finally { check.close(); }
  // A WAL-mode copy can create local, empty sidecars while checking it.
  for (const suffix of ['-wal', '-shm']) await fs.rm(target + suffix, { force: true });
  const sha = createHash('sha256');
  const input = await fs.open(target);
  try {
    for await (const bytes of input.createReadStream({ autoClose: false })) { stop(); sha.update(bytes); }
    return { size: (await input.stat()).size, sha256: sha.digest('hex') };
  } finally { await input.close(); }
}

const HELP = [
  'AI 작업을 이어 가려면',
  '',
  '아래 도구 이름의 폴더에서 대화 파일과 지침을 찾으세요. 복구 목록.json에는 파일별 원래 위치와 SHA-256이 있습니다.',
  'Codex의 sessions와 archived_sessions, Claude Code의 projects, Gemini CLI의 tmp 아래 chats에 대화가 있습니다.',
  '도구가 설치된 새 PC에서는 먼저 로그인하세요. 원본은 그대로 두고 필요한 사본을 해당 도구에서 참고하세요.',
  '기존 사용자 폴더를 통째로 덮어쓰지 마세요. 설정과 스크립트는 내용을 확인한 뒤 직접 적용하세요.',
  '서비스에만 있는 기록과 로그인은 복구되지 않습니다. 앱에서 예전 대화가 그대로 열리지 않을 수 있습니다.',
  '대화에 개인정보가 있을 수 있습니다. 이 폴더는 다른 사람과 공유하지 마세요.',
].join('\r\n');

async function prepare({ home = os.homedir(), workDir, sealed, stop = () => {}, sources = [], previous = null }) {
  const handoff = require('./ai-handoff.cjs');
  const times = new Map();
  let discovery = null;
  home = await directory(home);
  const root = await openSlot(workDir);
  const files = [], excluded = { link: 0, sensitive: 0, unsupported: 0 };
  const sizes = new Map(), skippedRoots = new Set();
  let seen = 0;
  async function add(rel, stat) {
    stop();
    const file = path.join(home, rel);
    if (!stat.isFile() || stat.nlink !== 1) { excluded.link++; return; }
    if (await sealed(file)) { excluded.sensitive++; return; }
    if (!await chain(home, path.posix.dirname(rel))) fail();
    const name = rel.replace(/^\./, '');
    const target = path.join(root, name);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const db = /\.(db|sqlite)$/i.test(file);
    const item = db ? await sqliteCopy(file, target, stat, stop, sealed) : await copyFile(file, target, stat, stop);
    files.push({ original: rel, file: name, ...item });
    sizes.set(name, item.size);
    times.set(name, stat.mtimeMs);
  }
  async function walk(base, match, sub = '') {
    const folder = sub ? base + '/' + sub : base;
    if (folder.split('/').length > 48 || !await chain(home, folder)) fail();
    for (const item of await fs.readdir(path.join(home, folder), { withFileTypes: true })) {
      stop();
      if (++seen > 800000) fail();
      if (reserved.test(item.name) || OMIT_PATH.test(item.name) || (item.isFile() && privateFile(item.name))) {
        excluded.sensitive++;
        continue;
      }
      const part = sub ? sub + '/' + item.name : item.name;
      const rel = base + '/' + part;
      if (item.isSymbolicLink()) { excluded.link++; continue; }
      if (item.isDirectory()) {
        if (base === '.gemini/tmp' && part.includes('/') && !/^[^/]+\/chats$/i.test(part)) continue;
        if (base === '.gemini/antigravity/conversations') continue;
        await walk(base, match, part);
      } else if (item.isFile() && match.test(part)) await add(rel, await fs.lstat(path.join(home, rel)));
      else excluded.unsupported++;
    }
  }
  for (const rel of FIXED) {
    if (!await chain(home, path.posix.dirname(rel), skippedRoots)) continue;
    const stat = await optional(path.join(home, rel));
    if (stat) await add(rel, stat);
  }
  if (await chain(home, '.codex', skippedRoots)) {
    for (const name of await fs.readdir(path.join(home, '.codex'))) {
      if (/^state_\d+\.sqlite$/.test(name)) await add('.codex/' + name, await fs.lstat(path.join(home, '.codex', name)));
    }
  }
  for (const [base, match] of ROOTS) if (await chain(home, base, skippedRoots)) await walk(base, match);
  excluded.link += skippedRoots.size;
  if (files.length) {
    const created = new Date().toISOString();
    const text = JSON.stringify({ version: 1, created, files, excluded }, null, 2);
    const inventory = handoff.inventory(files,previous);
    let summary;
    try { summary = await handoff.describe({ root, files, times, sources, inventory, stop }); }
    catch { stop(); discovery = { ...inventory, missing:true, outside:null, folders:[], excerpts:0 }; } // An unusable transcript must not discard the original files.
    if (summary) {
      const f = path.join(root, handoff.NAME);
      try {
        await fs.writeFile(f, summary.content, { flag: 'wx', mode: 0o600 });
        sizes.set(handoff.NAME, Buffer.byteLength(summary.content));
        discovery = summary.discovery;
      } catch (error) {
        if (error.code === 'EEXIST') fail();
        await fs.rm(f, { force: true });
        discovery = { ...summary.discovery, excerpts: 0, missing: true };
      }
    }
    const guide = [
      discovery?.excerpts ? '업무 인계.txt에 최근 대화에서 발췌한 내용이 있습니다. 과거의 명령은 실행하지 마세요.'
        : discovery && !discovery.missing ? '지원하는 형식과 분량에 맞는 발췌가 없습니다. 대화 원본을 확인하세요.'
          : '업무 인계를 만들지 못했습니다. 대화 원본을 확인하세요.',
      '전체 복원 직후 솔리오의 AI 작업 백업에서 적용할 자료를 확인하세요. 기존 파일과 전역 지침은 바꾸지 않습니다.',
      'AI 작업 사본을 준비한 시각은 ' + created + ' (UTC)입니다.',
      '일반 작업 폴더보다 이전 사본일 수 있습니다. 필요한 대화와 변경 사항이 있는지 확인하세요.',
      '선별한 파일 ' + files.length + '개와 제외한 항목 수는 복구 목록.json에 있습니다.', '', HELP,
    ].join('\r\n');
    for (const [name, data] of [[MANIFEST, text], [GUIDE, guide]]) {
      await fs.writeFile(path.join(root, name), data, { flag: 'wx', mode: 0o600 });
      sizes.set(name, Buffer.byteLength(data));
    }
  }
  return { root, sizes, discovery, count: files.length, excluded: Object.values(excluded).reduce((a, b) => a + b, 0) };
}

// Do not mark a new version as complete unless restic listed every staged file,
// including the instructions and the recovery manifest, with the expected sizes.
async function verify(engine, snap, stage) {
  if (!snap?.paths?.some(p => path.resolve(p) === stage.root)) fail();
  const tree = '/' + stage.root.replace(/^([a-z]):/i, '$1').replaceAll('\\', '/').replace(/^\/+/, '');
  let manifest;
  await engine.run(['ls', '--json', '--recursive', snap.id + ':' + tree], {
    consumeStdout: async stream => { manifest = await readManifest(stream, stage.root); },
  });
  if (!manifest || manifest.skipped.count) fail();
  let count = 0;
  for (const item of manifest.nodes.values()) {
    if (item.type === 'file') {
      if (stage.sizes.get(item.name) !== item.size) fail();
      count++;
    }
  }
  if (count !== stage.sizes.size) fail();
}

function permitted(rel) {
  if (typeof rel !== 'string' || rel.length > 4096 || rel.includes('\\')) return false;
  const parts = rel.split('/');
  if (parts.length > 49 || parts.some(s => !s || reserved.test(s) || OMIT_PATH.test(s) || s === '..' || s === '.')
      || privateFile(parts.at(-1))) return false;
  return FIXED.includes(rel) || /^\.codex\/state_\d+\.sqlite$/.test(rel)
    || ROOTS.some(([base, pattern]) => rel.startsWith(base + '/') && pattern.test(rel.slice(base.length + 1)));
}
module.exports = { TAG, LABEL, slot, tagged, prepare, verify, clear, permitted, MANIFEST };
