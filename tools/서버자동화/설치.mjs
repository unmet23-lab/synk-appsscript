#!/usr/bin/env node
// 서버 운영 자동화 설치(PC에서 돈다) — 예비 노드(synk-company-2)에 tools/서버자동화를 올리고, 주 노드(synk-company-1)에 게시 성과 스냅샷 내보내기를 건다.
// 두 노드의 지금 주소는 GCE에서 읽고(사설 주소 · 인스턴스 id 대조), 고정 호스트 키로만 붙는다. 서버 준비 글은 ssh 표준 입력으로 보내
// `sudo -n bash -s -- <명령>`으로 돌린다. 수집 서버(tools/수집서버)와 경로 · 단위 · 사용자를 나눈다.
//
//   node tools/서버자동화/설치.mjs --확인                 사용자 · 폴더 · 리포 · 자격 있음/없음(값은 안 보임) · 타이머 · 최근 실행
//   node tools/서버자동화/설치.mjs --실행 [--켜기] [--원격무시]  (미커밋 변경이 있으면 멈춤) 묶음 올림 → 서버 deploy 한 번: 멈춤 → 준비 → 코드(parse5 포함) → 단위 → 얇은 리포(PC 커밋 대조) → 다시 켬
//   node tools/서버자동화/설치.mjs --자격올리기           PC 자격 · 보관함을 디스크 임시 파일 없이 SSH 표준 입력으로 넣는다
//   node tools/서버자동화/설치.mjs --주노드설치           주 노드에 스냅샷 내보내기와 타이머를 걸고 두 노드 키를 서로 고정한다
//   node tools/서버자동화/설치.mjs --지금실행 <이름>      synk-ops-<이름>.service를 지금 돌리고 상태와 최근 기록 20줄을 본다(시한은 그 단위 timeoutMin + 3분)
//   node tools/서버자동화/설치.mjs --켜기 | --끄기        타이머를 켜고 끈다(끄기는 /etc/synk-ops/off도 만든다)
//   node tools/서버자동화/설치.mjs --ytdlp갱신              수요 스캔이 쓰는 서버 yt-dlp를 최신 판으로 올린다
//   node tools/서버자동화/설치.mjs --묶음목록             서버에 올릴 파일 목록만 보인다(서버에 붙지 않는다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..');
const require = createRequire(import.meta.url);

const PROJECT = 'synk-bake-unmet27';
export const STANDBY = Object.freeze({ name: 'synk-company-2', zone: 'asia-northeast3-b', id: '8318146427425792493', privateIp: '10.77.0.3' });
export const PRIMARY = Object.freeze({ name: 'synk-company-1', zone: 'asia-northeast3-a', id: '6695198820229895670', privateIp: '10.77.0.2' });
const KEY = path.join(os.homedir(), '.ssh', 'synk_company_20261008');
const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts_synk_argon');
const PREP = path.join(HERE, '서버준비.sh');
const PRIMARY_PREP = path.join(HERE, 'primary', '주노드준비.sh');
// 서버(예비 노드 app)에 올리지 않는 파일: PC 도구 · 문서 · 주 노드 몫(primary/는 --주노드설치가 따로 보낸다).
export const PC_ONLY = new Set(['설치.mjs', '서버준비.sh', '받기.cjs', '받기예약.ps1', '단위만들기.mjs', 'README.md']);
const PC_ONLY_DIRS = new Set(['primary']);
const CODE_EXT = /\.(c|m)?js$/;
const MAX_BUNDLE = 12 * 1024 * 1024;
const MAX_CREDS = 24 * 1024 * 1024;

// ---------- 올릴 파일 고르기(시험이 부른다) ----------

function walk(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.isFile()) out.push(p);
  }
  return out;
}

const SPEC = /(?:require\(\s*|import\s*\(\s*|from\s+|import\s+)(['"])(\.{1,2}\/[^'"]+)\1/g;

/** tools/서버자동화에서 서버에 올릴 파일(PC 전용 · primary/ 뺌). 상대 경로로 부르는 tools/ 안의 파일도 따라 더한다. */
export function collectFiles(repo = REPO) {
  const base = path.join(repo, 'tools', '서버자동화');
  const toolsRoot = path.join(repo, 'tools') + path.sep;
  const chosen = new Set();
  const queue = [];
  for (const f of walk(base, [])) {
    const rel = path.relative(base, f);
    const parts = rel.split(path.sep);
    if (parts.length === 1 && PC_ONLY.has(rel)) continue;
    if (PC_ONLY_DIRS.has(parts[0])) continue;
    chosen.add(f); queue.push(f);
  }
  while (queue.length) {
    const f = queue.shift();
    if (!CODE_EXT.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(SPEC)) {
      let target = path.resolve(path.dirname(f), m[2]);
      if (!fs.existsSync(target)) {
        const withExt = ['.js', '.cjs', '.mjs', '.json'].map((e) => target + e).find((p) => fs.existsSync(p));
        if (!withExt) continue;
        target = withExt;
      }
      if (fs.statSync(target).isDirectory()) continue;
      if (!target.startsWith(toolsRoot)) throw Error(`tools 밖을 부른다: ${path.relative(repo, f)} → ${m[2]}`);
      if (!target.startsWith(base + path.sep)) throw Error(`서버자동화 밖을 부른다(서버 app에는 tools/서버자동화만 간다): ${path.relative(repo, f)} → ${m[2]}`);
      if (!chosen.has(target)) { chosen.add(target); queue.push(target); }
    }
  }
  return [...chosen].map((f) => path.relative(repo, f).split(path.sep).join('/')).sort();
}

// 서버 리포의 도구가 import하는 npm 패키지(계정 통계 · RUTUBE 공개 수집기의 parse5와 그 의존 entities, GPT GA10).
// 서버에는 npm이 없으므로 PC의 node_modules에서 실행에 필요한 파일(package.json · LICENSE · dist/**/*.js)만 실어 /srv/synk-ops/node_modules에 둔다.
export const DEP_PACKAGES = Object.freeze(['parse5', 'entities']);

/** node_modules가 있는 자리: 이 작업본 → 공용 작업본 순. 없으면 null. */
export function depsRoot(repo = REPO) {
  const 후보 = [repo];
  try { 후보.push(require(path.join(REPO, 'tools', 'lib', '공용작업본.js')).공용작업본(repo)); } catch { /* 공용 작업본을 모름 */ }
  return 후보.find((r) => fs.existsSync(path.join(r, 'node_modules', 'parse5', 'package.json'))) || null;
}

/** 실을 의존 파일 → [{ path: 'node_modules/<패키지>/…', abs }]. parse5가 없으면 던진다. */
export function collectDeps(repo = REPO) {
  const root = depsRoot(repo);
  if (!root) throw Error('node_modules/parse5가 이 작업본에도 공용 작업본에도 없다(npm install 먼저)');
  const out = [];
  for (const pkg of DEP_PACKAGES) {
    const base = path.join(root, 'node_modules', pkg);
    if (!fs.existsSync(path.join(base, 'package.json'))) throw Error(`의존 패키지가 없다: ${pkg}`);
    const add = (abs) => out.push({ path: path.relative(root, abs).split(path.sep).join('/'), abs });
    add(path.join(base, 'package.json'));
    if (fs.existsSync(path.join(base, 'LICENSE'))) add(path.join(base, 'LICENSE'));
    const dist = path.join(base, 'dist');
    for (const f of fs.existsSync(dist) ? walk(dist, []) : []) if (f.endsWith('.js')) add(f);
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function buildBundle(files, repo = REPO, commit = null, deps = []) {
  const out = { schema: 'synk-ops-bundle/v1', builtAt: new Date().toISOString(), commit, files: [], deps: [] };
  for (const d of deps) {
    if (!/^node_modules\/(parse5|entities)\/(package\.json|LICENSE|dist\/.+\.js)$/.test(d.path)) throw Error(`올리지 않는 의존 파일: ${d.path}`);
    const buf = fs.readFileSync(d.abs);
    out.deps.push({ path: d.path, mode: 0o644, sha256: crypto.createHash('sha256').update(buf).digest('hex'), b64: buf.toString('base64') });
  }
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(repo, ...rel.split('/')));
    // 서버(리눅스 bash · systemd)가 읽는 파일은 LF여야 한다. CRLF가 섞이면 올리지 않는다(.gitattributes eol=lf).
    if (/\.(sh|py|service|timer|slice|mjs|cjs|js|json)$/.test(rel) && buf.includes(13)) throw Error(`CRLF가 섞였다: ${rel}`);
    out.files.push({ path: rel, mode: rel.endsWith('.sh') ? 0o755 : 0o644, sha256: crypto.createHash('sha256').update(buf).digest('hex'), b64: buf.toString('base64') });
  }
  const text = JSON.stringify(out);
  if (Buffer.byteLength(text) > MAX_BUNDLE) throw Error('묶음이 너무 크다');
  return text;
}

/** 서버 준비 글 앞에 base64 한 줄 변수들을 붙인다(내보내지 않는 셸 변수라 자식 환경으로 가지 않는다). */
export function scriptWithVars(script, vars) {
  const head = Object.entries(vars).map(([k, v]) => {
    if (!/^SYNK_[A-Z0-9_]+_B64$/.test(k)) throw Error('변수 이름 꼴이 틀리다');
    const b = Buffer.isBuffer(v) ? v : Buffer.from(String(v));
    return `${k}='${b.toString('base64')}'\n`;
  }).join('');
  return Buffer.concat([Buffer.from(head), Buffer.isBuffer(script) ? script : Buffer.from(script)]);
}

// ---------- 서버에 붙기 ----------

async function gceAddress(node) {
  const { 벌텍스토큰, 벌텍스프로젝트 } = require(path.join(REPO, 'tools', '모델정책.js'));
  if (벌텍스프로젝트() !== PROJECT) throw Error('VERTEX_PROJECT_MISMATCH');
  const url = `https://compute.googleapis.com/compute/v1/projects/${PROJECT}/zones/${node.zone}/instances/${node.name}`;
  const r = await fetch(url, { headers: { authorization: 'Bearer ' + await 벌텍스토큰(), 'x-goog-user-project': PROJECT }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error('GCE_READ_FAILED ' + r.status);
  const v = await r.json();
  const nic = (v.networkInterfaces || []).find((x) => x.name === 'nic0');
  const nat = nic && nic.accessConfigs && nic.accessConfigs[0] && nic.accessConfigs[0].natIP;
  if (v.id !== node.id || v.status !== 'RUNNING' || !nic || nic.networkIP !== node.privateIp || !/^\d{1,3}(\.\d{1,3}){3}$/.test(nat || '')) throw Error('NODE_MISMATCH ' + node.name);
  return nat;
}

/** 고정 호스트 키: 예비 노드는 수집 서버와 같은 ~/.ssh/known_hosts_synk_argon(별칭 synk-argon-standby), 주 노드는 tools/server-backup/read-status.cjs의 고정 키. */
function pinned(which) {
  if (which === 'standby') return { known: KNOWN, alias: 'synk-argon-standby', temp: null };
  const { NODES } = require(path.join(REPO, 'tools', 'server-backup', 'read-status.cjs'));
  const n = NODES.find((x) => x.role === 'company');
  if (!n || n.id !== PRIMARY.id || n.privateIp !== PRIMARY.privateIp) throw Error('PRIMARY_PIN_MISMATCH');
  const temp = path.join(os.tmpdir(), `synk-ops-primary-known-${crypto.randomBytes(6).toString('hex')}`);
  fs.writeFileSync(temp, `${n.alias} ${n.hostKey}\n`, { flag: 'wx', mode: 0o600 });
  return { known: temp, alias: n.alias, temp };
}

/** 예비 노드의 고정 호스트 키(주 노드 known_hosts에 넣는다). */
export function standbyHostKey() {
  const { NODES } = require(path.join(REPO, 'tools', 'server-backup', 'read-status.cjs'));
  const n = NODES.find((x) => x.id === STANDBY.id);
  if (!n || !/^ssh-ed25519 [A-Za-z0-9+/=]{60,}$/.test(n.hostKey)) throw Error('STANDBY_PIN_MISSING');
  return n.hostKey;
}

export const SSH_DEFAULT_MS = 900000;

function ssh(which, host, remote, input, timeout = SSH_DEFAULT_MS) {
  const pin = pinned(which);
  try {
    const args = ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + pin.known.replaceAll('\\', '/'),
      '-o', 'HostKeyAlias=' + pin.alias, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20', 'synk@' + host, remote];
    const r = spawnSync('ssh', args, { input, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
  } finally { if (pin.temp) fs.rmSync(pin.temp, { force: true }); }
}

function upload(host, buf, remote) {
  if (!/^\/tmp\/synk-ops-[a-z0-9.-]+$/.test(remote)) throw Error('올리는 자리 꼴이 틀리다');
  const pin = pinned('standby');
  const r = spawnSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + pin.known.replaceAll('\\', '/'),
    '-o', 'HostKeyAlias=' + pin.alias, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', 'synk@' + host, `umask 077; cat > ${remote}`], { input: buf, timeout: 1200000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw Error('올리기 실패 ' + r.status + ' ' + String(r.stderr || '').slice(-300));
}

function prepOn(which, host, args, vars = null, quiet = false, timeout = SSH_DEFAULT_MS) {
  for (const a of args) if (!/^[A-Za-z0-9@._:\/=+-]+$/.test(a)) throw Error('서버 명령 인자 꼴이 틀리다: ' + a);
  const script = fs.readFileSync(which === 'standby' ? PREP : PRIMARY_PREP);
  const r = ssh(which, host, 'sudo -n bash -s -- ' + args.join(' '), vars ? scriptWithVars(script, vars) : script, timeout);
  if (!quiet) process.stdout.write(r.out);
  if (r.code !== 0) {
    process.stderr.write(r.err.slice(-2000));
    throw Error(`서버 명령 실패(${which} ${args[0]}, 끝 코드 ${r.code})`);
  }
  return r.out;
}

const rand = () => crypto.randomBytes(6).toString('hex');

/** PC 코드 커밋(전체 40자 SHA). 서버 리포가 이 커밋을 품는지 대조한다(GPT GB3). */
function gitCommit() {
  const r = spawnSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  const v = r.status === 0 ? r.stdout.trim() : '';
  return /^[0-9a-f]{40}$/.test(v) ? v : null;
}

/**
 * --실행 차례(시험이 부른다): 묶음만 먼저 올린 뒤, 서버의 `deploy` 한 번(SSH 1회)으로
 * 멈춤 → 준비 → 코드 · 의존성 → 단위 → 리포(PC 커밋 대조) → 다시 켬 → (--켜기면) 켜기를 노드 설치 잠금(/run/synk-ops-install.lock) 안에서 끝까지 한다(GPT GC3).
 * 두 설치가 겹쳐도 한쪽의 resume이 다른 쪽의 교체 도중 타이머를 다시 돌리지 않는다. 중간에 실패하면 off.install을 둔 채 던진다.
 * 리포 origin/master에 PC 커밋이 없으면 서버가 REPO_BEHIND_LOCAL로 멈춘다(ignoreRemote: --원격무시일 때만 경고 뒤 잇는다).
 */
export function installSteps(run, { bundle, enable = false, commit = null, ignoreRemote = false }) {
  if (commit !== null && !/^[0-9a-f]{40}$/.test(commit)) throw Error('커밋 꼴이 틀리다(전체 SHA)');
  const sha = crypto.createHash('sha256').update(bundle).digest('hex');
  const remote = `/tmp/synk-ops-bundle-${rand()}.json`;
  run.upload(Buffer.from(bundle), remote);
  run.prep(['deploy', remote, sha, commit || 'none', ...(enable ? ['enable'] : []), ...(commit && ignoreRemote ? ['ignore-remote'] : [])]);
  return sha;
}

/**
 * 올릴 파일이 모두 커밋된 그대로인지 본다(GPT GC2). 서버는 PC HEAD 커밋만 대조하므로, 작업 트리에 커밋하지 않은 수정 · 추적하지 않는 파일이
 * 묶음에 섞이면 「검증된 커밋」과 다른 코드가 올라간다. → 걸린 경로 목록(비면 통과).
 * git(args) → { code, out }는 시험이 바꿔 끼운다.
 */
export function 미커밋확인(files, { repo = REPO, git = null, readFile = null } = {}) {
  const run = git || ((args) => { const r = spawnSync('git', ['-c', 'core.quotepath=false', '-C', repo, ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 }); return { code: r.status ?? 1, out: r.stdout || '' }; });
  const read = readFile || ((rel) => fs.readFileSync(path.join(repo, ...rel.split('/'))));
  const st = run(['status', '--porcelain', '--untracked-files=all', '--', 'tools/서버자동화', ...files]);
  if (st.code !== 0) throw Error('git status를 읽지 못했다');
  const 걸림 = st.out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''));
  const ls = run(['ls-files', '-z', '--', 'tools/서버자동화', ...files]);
  if (ls.code !== 0) throw Error('git ls-files를 읽지 못했다');
  const 추적 = new Set(ls.out.split('\0').filter(Boolean));
  for (const f of files) if (!추적.has(f) && !걸림.includes(f)) 걸림.push(f);
  // status는 assume-unchanged · skip-worktree로 숨긴 수정을 보지 못한다(GPT GB2). 묶을 디스크 바이트의 blob sha1을 HEAD 트리의 blob과 직접 견준다.
  const tree = run(['ls-tree', '-z', 'HEAD', '--', ...files]);
  if (tree.code !== 0) throw Error('git ls-tree를 읽지 못했다');
  const head = new Map();
  for (const row of tree.out.split('\0').filter(Boolean)) {
    const m = /^\d+ blob ([0-9a-f]{40,64})\t(.+)$/.exec(row);
    if (m) head.set(m[2], m[1]);
  }
  for (const f of files) {
    if (걸림.includes(f)) continue;
    const want = head.get(f);
    let buf = null;
    try { buf = read(f); } catch { /* 아래에서 걸림 */ }
    if (!want || !buf || 깃blob(buf, want.length === 64 ? 'sha256' : 'sha1') !== want) 걸림.push(f);
  }
  return [...new Set(걸림)].sort();
}

/** git blob 해시(「blob <길이>\0」 + 본문). */
export function 깃blob(buf, algo = 'sha1') {
  return crypto.createHash(algo).update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

// ---------- 자격 모으기(PC) ----------

function readCredentialStore() {
  // 작업실 자동화 자격(Windows 자격 보관소 SYNK/SNS/workspace-automation). 값은 화면에 찍지 않는다.
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(REPO, 'tools', 'sns-자격.ps1'), 'get', 'SYNK/SNS/workspace-automation'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: 1024 * 1024 });
  if (r.status === 3) return null;
  if (r.status !== 0) throw Error('Windows 자격 보관소를 읽지 못했다');
  const v = JSON.parse(String(r.stdout || ''));
  if (!v.email || !v.password) throw Error('작업실 자동화 자격에 이메일 · 비밀번호가 없다');
  return Buffer.from(JSON.stringify({ email: v.email, password: v.password }));
}

const 있으면 = (f) => { try { return fs.readFileSync(f); } catch { return null; } };

export const TELEGRAM_KEYS = Object.freeze(['TELEGRAM_BOT_TOKEN', 'TELEGRAM_ALLOWED_USERS']);

/**
 * telegram.env · hermes .env에서 TELEGRAM_BOT_TOKEN · TELEGRAM_ALLOWED_USERS 두 키만 뽑아 최소 내용으로 다시 쓴다(GPT GB6).
 * 다른 API 키 · 비밀번호는 서버로 가지 않는다. 토큰이 없으면 null.
 */
export function telegramMinimal(buf) {
  if (!buf || !buf.length) return null;
  const v = {};
  for (const raw of buf.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(raw);
    if (!m || !TELEGRAM_KEYS.includes(m[1])) continue;
    let val = m[2];
    if (/^(['"]).*\1$/.test(val)) val = val.slice(1, -1);
    if (/[\r\n]/.test(val)) continue;
    v[m[1]] = val;
  }
  if (!v.TELEGRAM_BOT_TOKEN) return null;
  return Buffer.from(TELEGRAM_KEYS.filter((k) => v[k] !== undefined).map((k) => `${k}=${v[k]}\n`).join(''));
}

/** LAB YouTube 자격(Windows 자격 보관소, 없으면 옛 .env)에서 서버가 쓸 세 칸만. 없으면 null. */
function readYoutube() {
  const v = require(path.join(REPO, 'tools', 'lib', 'sns-publisher.js')).readCredential('lab-youtube', { allowLegacy: true });
  return v ? Buffer.from(JSON.stringify({ clientId: v.clientId, clientSecret: v.clientSecret, refreshToken: v.refreshToken })) : null;
}

/** 새 묶음의 키 파일 이름 규칙. 서버 검사(서버준비.sh CREDS_JS)와 같다. 풀기(lib/작업.mjs 클로드키풀기)는 앞판의 한글 이름도 받는다. */
export const 키이름맞나 = (n) => typeof n === 'string' && /^[A-Za-z0-9._-]{1,120}$/.test(n) && !n.startsWith('.') && !n.includes('..');

/**
 * ~/SYNK_보안/클로드_키목록.json의 「키」 배열(결제 수단 없는 조직)만 한 파일로 묶는다. 한도키(카드 조직 · 프로모션) · 뺀키 · 메모는 보내지 않는다.
 * 키 파일이 없는 항목은 뺀다. 남는 키가 없으면 null.
 * 점으로 시작하거나 ..이 든 이름은 거절한다. PC의 한글 이름(실제 키 파일이 모두 그렇다)은 묶음 안에서만 key-<이름 해시>.txt로 바꿔 규칙에 맞춘다.
 */
export function claudeKeysBundle(listFile) {
  const raw = 있으면(listFile);
  if (!raw) return null;
  const src = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
  const list = { 키: [] }, keys = {};
  for (const k of Array.isArray(src.키) ? src.키 : []) {
    if (!k || typeof k.이름 !== 'string' || typeof k.키파일 !== 'string' || k.한도USD != null) continue;
    const buf = 있으면(path.resolve(path.dirname(listFile), k.키파일));
    if (!buf || !/^\s*sk-ant-\S+\s*$/.test(buf.toString('utf8').replace(/^\uFEFF/, ''))) continue;
    const 원이름 = path.basename(k.키파일);
    if (원이름.startsWith('.') || 원이름.includes('..')) throw Error('Claude 키 파일 이름이 규칙에 어긋난다(점으로 시작하거나 ..이 있음)');
    const name = 키이름맞나(원이름) ? 원이름 : `key-${crypto.createHash('sha256').update(원이름.normalize('NFC')).digest('hex').slice(0, 16)}.txt`;
    if (Object.hasOwn(keys, name) && keys[name] !== buf.toString('base64')) throw Error('Claude 키 파일 이름이 겹친다');
    keys[name] = buf.toString('base64');
    list.키.push({ 이름: k.이름, 키파일: name, 갱신일: k.갱신일 ?? null, ...(k.만료일 ? { 만료일: k.만료일 } : {}) });
  }
  return list.키.length ? Buffer.from(JSON.stringify({ schema: 'synk-claude-keys-bundle/v1', list, keys })) : null;
}

/**
 * 서버로 보낼 자격 묶음(JSON) — 경로는 바꿔 끼울 수 있다(시험). 그록 보고서는 최근 60일만.
 * → { payload(Buffer), 목록: [이름 · 크기] } 값은 목록에 싣지 않는다.
 */
export function credsPayload({ home = os.homedir(), local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), workspace = readCredentialStore, youtube = readYoutube, shared = null, now = Date.now(), grants = null } = {}) {
  const 보관함 = path.join(home, 'Documents', 'SYNK-보관함');
  const etc = {};
  const 목록 = [];
  const add = (obj, name, buf, label = name) => { if (buf && buf.length) { obj[name] = buf.toString('base64'); 목록.push([label, buf.length]); } else 목록.push([label, 0]); };
  add(etc, 'workspace.json', workspace());
  add(etc, 'telegram.env', telegramMinimal(있으면(path.join(local, 'synk', 'telegram.env'))) || telegramMinimal(있으면(path.join(local, 'hermes', '.env'))));
  add(etc, 'clarity_z67ez8kfp3.txt', 있으면(path.join(home, 'SYNK_보안', 'clarity_z67ez8kfp3.txt')));
  add(etc, 'google-site-visits.json', 있으면(path.join(home, 'SYNK_보안', '구글_사이트방문_읽기.json')));
  add(etc, 'lab-youtube.json', youtube());
  add(etc, 'claude-keys.json', claudeKeysBundle(path.join(home, 'SYNK_보안', '클로드_키목록.json')));
  const contest = {};
  // 받기.cjs와 같은 자리: SYNK_GRANTS_DIR이 먼저다(GPT GB11).
  const 지원 = grants || process.env.SYNK_GRANTS_DIR || path.join(보관함, '지원사업');
  for (const n of ['신청현황.json', '신청자조건.json', '자격판정.json', '공모지도.json', '멈춤감시.json', '통합목록.json']) add(contest, n, 있으면(path.join(지원, n)), `contest/${n}`);
  let reports = 0;
  try {
    for (const f of fs.readdirSync(path.join(지원, '그록공모전'))) {
      const file = path.join(지원, '그록공모전', f);
      if (!/^report-.+\.json$/.test(f) || now - fs.statSync(file).mtimeMs > 60 * 86_400_000) continue;
      const buf = fs.readFileSync(file);
      contest[`그록공모전/report-${crypto.createHash('sha256').update(buf).digest('hex')}.json`] = buf.toString('base64');
      reports += 1;
    }
  } catch { /* 없음 */ }
  목록.push(['contest/그록공모전(60일)', reports]);
  const metrics = 있으면(path.join(home, '.synk', 'account-metrics', 'config.json'));
  목록.push(['home-metrics/config.json', metrics ? metrics.length : 0]);
  const seen = 있으면(path.join(보관함, '오픈소스조사', '본것.json'));
  목록.push(['data/opensource/본것.json', seen ? seen.length : 0]);
  // AI 재기(site-visits-ai): 질문 세트는 늘 PC 것으로, 지난 회차 장부는 서버에 없을 때만.
  const 공용 = shared || require(path.join(REPO, 'tools', 'lib', '공용작업본.js')).공용작업본(REPO);
  const questions = 있으면(path.join(보관함, 'PULSE_마케팅_내부검증', 'AI검색_기준선', '질문세트_v1.json'));
  목록.push(['data/site-visits-ai/질문세트_v1.json', questions ? questions.length : 0]);
  const aiLedger = 있으면(path.join(공용, '.tmp', '사이트방문', 'AI재기.jsonl'));
  목록.push(['data/site-visits-ai/AI재기.jsonl', aiLedger ? aiLedger.length : 0]);
  const b64 = (v) => (v && v.length ? v.toString('base64') : null);
  const payload = Buffer.from(JSON.stringify({ schema: 'synk-ops-creds/v1', etc, contest, metricsConfig: b64(metrics), opensourceSeen: b64(seen), siteVisitsQuestions: b64(questions), siteVisitsAiLedger: b64(aiLedger) }));
  if (payload.length > MAX_CREDS) throw Error('자격 묶음이 너무 크다');
  return { payload, 목록 };
}

/** --지금실행 시한(ms): 목록.json의 그 단위 timeoutMin(없으면 15분) + 180초. 서버 timeout 초도 함께 준다(GPT GB12). */
export function runNowTimeout(name, units = JSON.parse(fs.readFileSync(path.join(HERE, '목록.json'), 'utf8')).units) {
  const u = units.find((x) => x.id === name || x.unit === `synk-ops-${name}`);
  const sec = (u && Number.isFinite(u.timeoutMin) ? u.timeoutMin : 15) * 60 + 180;
  return { ms: sec * 1000 + 60_000, serverSec: sec };
}

// ---------- 명령 ----------

async function main(argv) {
  const has = (f) => argv.includes(f);
  const after = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };

  if (has('--묶음목록')) {
    const files = collectFiles();
    for (const f of files) console.log(f);
    console.log(`${files.length}개`);
    return 0;
  }
  const modes = ['--확인', '--실행', '--자격올리기', '--주노드설치', '--지금실행', '--켜기', '--끄기', '--ytdlp갱신'].filter(has);
  if (!modes.length) { console.error(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 14).join('\n')); return 1; }

  if (has('--주노드설치')) {
    const [standby, primary] = [await gceAddress(STANDBY), await gceAddress(PRIMARY)];
    // 1. 예비 노드의 실제 호스트 키가 고정 키와 같은지 본다 → 주 노드 known_hosts에 고정 키를 넣는다.
    const hk = /HOSTKEY=(ssh-ed25519 [A-Za-z0-9+/=]+)/.exec(prepOn('standby', standby, ['host-key'], null, true))?.[1];
    const pin = standbyHostKey();
    if (hk !== pin) throw Error('예비 노드 호스트 키가 고정 키와 다르다(멈춤)');
    const read = (f) => fs.readFileSync(path.join(HERE, 'primary', f));
    const out = prepOn('primary', primary, ['install'], {
      SYNK_PY_B64: read('post-perf-export.py'),
      SYNK_SVC_B64: read('synk-ops-post-perf-export.service'),
      SYNK_TIMER_B64: read('synk-ops-post-perf-export.timer'),
      SYNK_KNOWN_B64: `${STANDBY.privateIp} ${pin}\n`,
    });
    const pub = /PUBKEY=(ssh-ed25519 [A-Za-z0-9+/=]{60,80})/.exec(out)?.[1];
    if (!pub) throw Error('주 노드 공개키를 읽지 못했다');
    // 2. 예비 노드 synk-ops-ingest에 forced-command로 건다(주 노드 사설 주소에서만).
    prepOn('standby', standby, ['install-ingest-key', Buffer.from(pub).toString('base64')]);
    // 3. 먼저 한 번 보내 본다. 실패하면(prepOn이 던진다) 타이머를 켜지 않고 멈춘다(GPT GB4).
    prepOn('primary', primary, ['run-now', 'clear-off']);
    prepOn('primary', primary, ['enable']);
    return 0;
  }

  const host = await gceAddress(STANDBY);
  if (has('--확인')) { prepOn('standby', host, ['status']); return 0; }
  if (has('--ytdlp갱신')) { prepOn('standby', host, ['upgrade-ytdlp']); return 0; }
  if (has('--끄기')) { prepOn('standby', host, ['disable']); return 0; }
  if (has('--지금실행')) {
    const name = after('--지금실행');
    if (!name || !/^[a-z][a-z0-9-]{1,40}$/.test(name)) throw Error('--지금실행 <이름>(예: health · post-perf · path-diff)');
    const unit = name.replace(/^synk-ops-/, '').replace(/\.service$/, '');
    const t = runNowTimeout(unit);
    prepOn('standby', host, ['run-now', unit, String(t.serverSec)], null, false, t.ms);
    return 0;
  }
  if (has('--자격올리기')) {
    const { payload, 목록 } = credsPayload();
    for (const [n, size] of 목록) console.log(`${n}: ${size ? `${size}바이트` : '없음(건너뜀)'}`);
    prepOn('standby', host, ['install-creds'], { SYNK_CREDS_B64: payload });
    return 0;
  }
  if (has('--실행')) {
    const files = collectFiles();
    const commit = gitCommit();
    if (!commit) throw Error('PC 커밋을 읽지 못했다(git rev-parse HEAD)');
    if (!has('--원격무시')) {
      const 걸림 = 미커밋확인(files);
      if (걸림.length) throw Error(`UNCOMMITTED_CHANGES: 먼저 커밋·push한 뒤 --실행하세요(시험 시 --원격무시): ${걸림.slice(0, 10).join(', ')}${걸림.length > 10 ? ` 외 ${걸림.length - 10}개` : ''}`);
    }
    const deps = collectDeps();
    const bundle = buildBundle(files, REPO, commit, deps);
    const sha = installSteps({ prep: (args) => prepOn('standby', host, args), upload: (buf, remote) => upload(host, buf, remote) }, { bundle, enable: has('--켜기'), commit, ignoreRemote: has('--원격무시') });
    console.log(`올린 파일 ${files.length}개 · 의존 ${deps.length}개, 묶음 ${sha.slice(0, 16)}, 커밋 ${commit.slice(0, 12)}`);
    return 0;
  }
  if (has('--켜기')) { prepOn('standby', host, ['enable']); return 0; }
  return 1;
}

if (process.argv[1] && path.basename(process.argv[1]) === path.basename(fileURLToPath(import.meta.url)) && path.basename(path.dirname(process.argv[1])) === '서버자동화') {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 2; });
}
