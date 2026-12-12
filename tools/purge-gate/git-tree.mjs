import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CANONICAL = Object.freeze({
  appsscript: { slug: 'unmet23-lab/synk-appsscript', https: 'https://github.com/unmet23-lab/synk-appsscript.git' },
  talk: { slug: 'unmet23-lab/SYNK-talk', https: 'https://github.com/unmet23-lab/SYNK-talk.git' },
});

export const FINGERPRINT_SQL = 'supabase/migrations/20261202020000_genie_quota_c18.sql';
/** SYNK-talk 정본 지문 파일에 봉인된 migration-checksum (2026-12-10 실측). */
export const FINGERPRINT_CHECKSUM = '3f3a9a8de6b13ede6d87993198c99e6856e488bbaf5936a066d71c98bf70eb6d';
export const MIGRATION_TOOL_CANDIDATES = ['tools/마이그레이션_합본.js', '마이그레이션_합본.js'];

// ───────────────────────── 공용: git ─────────────────────────

const GIT_BASE_ENV = { ...process.env };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_PREFIX', 'GIT_COMMON_DIR']) delete GIT_BASE_ENV[k];

/**
 * GA1: 자식 git 환경. 본 저장소(appsscript)는 호출자가 GIT_INDEX_FILE로 지정한 후보 인덱스를 그대로(절대경로로) 쓰고,
 * 형제 저장소(talk)와 그 밖의 호출에는 본 저장소용 인덱스가 섞이지 않게 뺀다.
 */
function gitEnv(which = null) {
  const env = { ...GIT_BASE_ENV };
  delete env.GIT_INDEX_FILE;
  const idx = process.env.GIT_INDEX_FILE;
  if (which === 'appsscript' && idx) env.GIT_INDEX_FILE = path.resolve(process.cwd(), idx);
  return env;
}

function git(cwd, args, { input, env, allowFail = false, encoding = 'utf8', maxBuffer = 1 << 30 } = {}) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', '--no-replace-objects', ...args], {
    cwd, input, env: env || gitEnv(null), encoding: encoding === 'buffer' ? undefined : encoding, maxBuffer, windowsHide: true,
  });
  if (r.error) {
    if (allowFail) return r;
    throw new Error(`git ${args.join(' ')} 실행 실패: ${r.error.message}`);
  }
  if (r.status !== 0 && !allowFail) {
    const err = Buffer.isBuffer(r.stderr) ? r.stderr.toString('utf8') : r.stderr;
    throw new Error(`git ${args.join(' ')} 종료 ${r.status}: ${String(err).trim()}`);
  }
  return r;
}
const gitRaw = git;

const SHA40 = /^[0-9a-f]{40}$/;

/**
 * URL 안의 사용자 정보(`user:token@`)를 지운다. `scheme://` 꼴 URL은 사용자 이름까지 통째로 지우고,
 * scp형(`git@github.com:…`)은 자격 증명이 아닌 고정 사용자라 둔다. 글 속에 섞인 URL도 모두 지운다.
 */
export function sanitizeGitUrl(value) {
  return String(value ?? '').replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@'"`]*@/giu, '$1')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`?#]*)[?#][^\s'"`]*/giu, '$1');
}

/** 결과 객체 전체(위반·info·오류 글)의 문자열에서 자격 증명을 지운다. */
function sanitizeDeep(v) {
  if (typeof v === 'string') return sanitizeGitUrl(v);
  if (Array.isArray(v)) return v.map(sanitizeDeep);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = sanitizeDeep(x);
    return out;
  }
  return v;
}

export function normalizeRemoteSlug(url) {
  const s = String(url || '').trim();
  const m = s.match(/^https?:\/\/(?:[^@/]+@)?github\.com(?::\d+)?\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
    || s.match(/^ssh:\/\/(?:[^@/]+@)?github\.com(?::\d+)?\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
    || s.match(/^(?:[^@/:]+@)?github\.com:([^/:][^/]*)\/([^/]+?)(?:\.git)?\/?$/i);
  if (!m || /^(?:(?:https?|ssh):\/\/[^@/]*|[^@/:]*)[?#\\\s][^@/]*@/iu.test(s)) return null; // GA9
  return `${m[1]}/${m[2]}`.toLowerCase();
}

function slugMatches(url, canonicalSlug) {
  const n = normalizeRemoteSlug(url);
  return !!n && n === canonicalSlug.toLowerCase();
}

/**
 * 격리 전에 사용자의 전역·시스템 `credential.helper` 값만 읽어 둔다.
 * SYNK-talk은 비공개라 자격 도우미 없이는 ls-remote가 늘 실패한다. 주소를 바꾸는 insteadOf 등 다른 설정은 옮기지 않는다.
 */
function credentialHelpers() {
  const out = [];
  for (const scope of ['--system', '--global']) {
    const r = spawnSync('git', ['config', scope, '--get-all', 'credential.helper'], { encoding: 'utf8', windowsHide: true, cwd: os.tmpdir() });
    if (r.status !== 0) continue;
    for (const line of String(r.stdout).replace(/\r?\n$/, '').split(/\r?\n/)) { const v = line.trim(); if (v) out.push(v); else out.length = 0; }
  }
  return [...new Set(out)];
}

/** 실제 CLI 기본 원격 확인: 저장소 밖 빈 임시 폴더에서 전역·시스템·로컬 설정(insteadOf)을 모두 떼고 정본 HTTPS를 직접 묻는다. */
export function defaultRemoteCheck({ url }) {
  const helpers = credentialHelpers();
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-purge-lsremote-'));
  try {
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: '',
      SSH_ASKPASS: '',
      GIT_CEILING_DIRECTORIES: path.dirname(empty),
    };
    for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR']) delete env[k];
    for (const k of Object.keys(env)) if (k.startsWith('GIT_CONFIG_') && !['GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_GLOBAL'].includes(k)) delete env[k];
    const helperArgs = helpers.length ? ['-c', 'credential.helper=', ...helpers.flatMap((h) => ['-c', `credential.helper=${h}`])] : [];
    const r = spawnSync('git', [...helperArgs, '-c', 'protocol.file.allow=never', 'ls-remote', '--exit-code', url, 'refs/heads/master'], {
      cwd: empty, env, encoding: 'utf8', timeout: 45000, windowsHide: true,
    });
    if (r.error) throw new Error(`ls-remote 실행 실패: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`ls-remote 종료 ${r.status}: ${String(r.stderr || '').trim()}`);
    const line = String(r.stdout).split('\n').find((l) => /\trefs\/heads\/master$/.test(l.trim()));
    const sha = line ? line.split('\t')[0].trim() : '';
    if (!SHA40.test(sha)) throw new Error(`ls-remote 결과에서 master SHA를 못 읽었다: ${r.stdout}`);
    return sha;
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
}

// ───────────────────────── 공용: 마이그레이션 체크섬 (마이그레이션_합본.js validateChecksum 동등) ─────────────────────────

const CHECKSUM_SLOT = /'([0-9a-f]{64})'([;]?\s*--\s*migration-checksum\b)/g;
const ZERO_CHECKSUM = '0'.repeat(64);

export function validateMigrationChecksum(buffer, label = 'migration') {
  const source = buffer.toString('utf8');
  if (!Buffer.from(source, 'utf8').equals(buffer)) throw new Error(`${label}: UTF-8 SQL만 허용한다`);
  const declared = [];
  const normalized = source.replace(CHECKSUM_SLOT, (_all, checksum, suffix) => {
    declared.push(checksum);
    return `'${ZERO_CHECKSUM}'${suffix}`;
  });
  if (declared.length < 2) throw new Error(`${label}: migration-checksum 슬롯이 2개보다 적다`);
  if (new Set(declared).size !== 1) throw new Error(`${label}: migration-checksum 슬롯끼리 값이 갈렸다`);
  const calculated = crypto.createHash('sha256').update(Buffer.from(normalized, 'utf8')).digest('hex');
  if (declared[0] !== calculated) throw new Error(`${label}: checksum 불일치 (적힘 ${declared[0]}, 계산 ${calculated})`);
  return { declared: declared[0], calculated, slots: declared.length };
}

// ───────────────────────── 트리 읽기 ─────────────────────────

function lsTree(repo, treeish) {
  const r = git(repo, ['ls-tree', '-r', '-l', '-z', '--full-tree', treeish], { encoding: 'buffer' });
  const out = new Map();
  for (const rec of r.stdout.toString('utf8').split('\0')) {
    if (!rec) continue;
    const tab = rec.indexOf('\t');
    const [mode, type, sha, size] = rec.slice(0, tab).trim().split(/\s+/);
    out.set(rec.slice(tab + 1), { mode, type, sha, size: size === '-' ? 0 : Number(size) });
  }
  return out;
}

/**
 * blob 묶음 읽기. 결과 Map에 `.missing`(읽지 못한 sha 목록)을 붙인다.
 * cat-file이 실패하면 던지고(호출부가 차단), `missing`으로 돌아온 blob은 조용히 건너뛰지 않도록 기록한다(GC5).
 */
export function readBlobs(repo, shas) {
  const result = new Map();
  const uniq = [...new Set(shas)];
  const CHUNK = 1500;
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const part = uniq.slice(i, i + CHUNK);
    const r = git(repo, ['cat-file', '--batch'], { input: `${part.join('\n')}\n`, encoding: 'buffer' });
    const buf = r.stdout;
    let pos = 0;
    while (pos < buf.length) {
      const nl = buf.indexOf(0x0a, pos);
      if (nl < 0) break;
      const header = buf.slice(pos, nl).toString('utf8').split(' ');
      if (header[1] === 'missing') { pos = nl + 1; continue; }
      const size = Number(header[2]);
      if (!Number.isFinite(size) || nl + 1 + size > buf.length) break;
      result.set(header[0], buf.slice(nl + 1, nl + 1 + size));
      pos = nl + 1 + size + 1;
    }
  }
  result.missing = uniq.filter((s) => !result.has(s));
  return result;
}

/**
 * blob 바이트를 글로 바꾼다. UTF-16LE/BE(BOM 또는 짝·홀 자리 NUL 무늬, Windows PowerShell `.ps1`에 흔함)는
 * 해독해서 스캔하고, 그 밖에 NUL이 있으면 바이너리로 본다(null).
 */
export function decodeTextBlob(buf) {
  if (!buf) return null;
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return swap16(buf.slice(2)).toString('utf16le');
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  const n = Math.min(buf.length, 8192);
  let nul = 0; let evenNul = 0; let oddNul = 0;
  for (let i = 0; i < n; i++) if (buf[i] === 0) { nul += 1; if (i % 2 === 0) evenNul += 1; else oddNul += 1; }
  if (!nul) return buf.toString('utf8');
  const pairs = Math.floor(n / 2);
  if (pairs >= 2 && n % 2 === 0) {
    // ASCII 위주 UTF-16: 한쪽 자리에 NUL이 몰리고 다른 쪽은 거의 없다
    if (oddNul >= pairs * 0.3 && evenNul <= pairs * 0.02) return buf.toString('utf16le');
    if (evenNul >= pairs * 0.3 && oddNul <= pairs * 0.02) return swap16(buf).toString('utf16le');
  }
  return null;
}

function swap16(b) {
  const c = Buffer.from(b.slice(0, b.length - (b.length % 2)));
  c.swap16();
  return c;
}

// ───────────────────────── 저장소 신원·상태 ─────────────────────────

function repoIdentity(repoRoot, which, canonical, remoteCheckFn, violations, strictUntracked) {
  const info = { repo: which, root: repoRoot };
  const env = gitEnv(which);
  const git = (cwd, args, opts = {}) => gitRaw(cwd, args, { ...opts, env });
  const top = git(repoRoot, ['rev-parse', '--show-toplevel'], { allowFail: true });
  if (top.status !== 0) { violations.push({ rule: 'not_git_repo', repo: which, path: repoRoot }); return info; }
  const realOf = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const fold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  if (fold(realOf(String(top.stdout).trim())) !== fold(realOf(repoRoot))) {
    violations.push({ rule: 'not_repo_toplevel', repo: which, path: repoRoot, toplevel: String(top.stdout).trim() });
    return info;
  }

  const rawUrl = String(git(repoRoot, ['config', '--get', 'remote.origin.url'], { allowFail: true }).stdout || '').trim();
  const expandedUrl = String(git(repoRoot, ['ls-remote', '--get-url', 'origin'], { allowFail: true }).stdout || '').trim();
  info.originUrl = sanitizeGitUrl(rawUrl);
  info.originUrlExpanded = sanitizeGitUrl(expandedUrl);
  if (!slugMatches(rawUrl, canonical.slug) || !slugMatches(expandedUrl, canonical.slug)) {
    violations.push({ rule: 'origin_not_canonical', repo: which, rawUrl: sanitizeGitUrl(rawUrl), expandedUrl: sanitizeGitUrl(expandedUrl), expected: canonical.slug });
  }
  // GD15: 삭제가 실제로 전달될 push 주소(remote.origin.pushurl 포함)도 모두 정본이어야 한다
  const pushUrls = [
    ...String(git(repoRoot, ['remote', 'get-url', '--push', '--all', 'origin'], { allowFail: true }).stdout || '').split(/\r?\n/u),
    ...String(git(repoRoot, ['config', '--get-all', 'remote.origin.pushurl'], { allowFail: true }).stdout || '').split(/\r?\n/u),
  ].map((u) => u.trim()).filter(Boolean);
  const badPush = pushUrls.filter((u) => !slugMatches(u, canonical.slug));
  if (!violations.some((v) => v.rule === 'origin_not_canonical' && v.repo === which) && (!pushUrls.length || badPush.length)) violations.push({ rule: 'origin_push_not_canonical', repo: which, pushUrls: pushUrls.map(sanitizeGitUrl), expected: canonical.slug });

  const diff = git(repoRoot, ['diff', '--quiet'], { allowFail: true });
  if (diff.status !== 0) {
    const files = String(git(repoRoot, ['diff', '--name-only'], { allowFail: true }).stdout || '').split('\n').filter(Boolean);
    violations.push({ rule: 'unstaged_changes', repo: which, files: files.slice(0, 50) });
  }
  const ut = git(repoRoot, ['ls-files', '--others', '--exclude-standard'], { allowFail: true });
  if (ut.status !== 0) violations.push({ rule: 'untracked_list_failed', repo: which, error: String(ut.stderr || '').trim() });
  const untracked = String(ut.stdout || '').split('\n').filter(Boolean);
  info.untracked = untracked.length;
  if (untracked.length && strictUntracked) violations.push({ rule: 'untracked_files', repo: which, files: untracked.slice(0, 50) });

  const head = String(git(repoRoot, ['rev-parse', 'HEAD'], { allowFail: true }).stdout || '').trim();
  info.head = head;
  let remoteSha = null;
  try {
    remoteSha = String(remoteCheckFn({ repo: which, url: canonical.https, cwd: os.tmpdir() }) || '').trim();
  } catch (e) {
    violations.push({ rule: 'remote_check_failed', repo: which, url: canonical.https, error: e.message });
  }
  info.remoteMaster = remoteSha;
  if (remoteSha !== null) {
    if (!SHA40.test(remoteSha)) violations.push({ rule: 'remote_sha_invalid', repo: which, remoteSha });
    else if (remoteSha !== head) violations.push({ rule: 'head_not_remote_master', repo: which, head, remoteMaster: remoteSha });
  }

  const wt = git(repoRoot, ['write-tree'], { allowFail: true });
  const tree = String(wt.stdout || '').trim();
  if (wt.status !== 0 || !SHA40.test(tree)) violations.push({ rule: 'write_tree_failed', repo: which, error: String(wt.stderr || '').trim() });
  else info.candidateTreeSha = tree;
  return info;
}

export { git, lsTree, repoIdentity, sanitizeDeep };
