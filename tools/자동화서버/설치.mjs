#!/usr/bin/env node
// 자동화 서버 설치(PC에서 돈다). synk-auto-1에 tools/자동화서버를 올리고 자격을 넣고 켜고 끈다.
// 주소는 GCE에서 읽고(고정한 인스턴스 id 대조) 고정 호스트 키로만 붙는다. 서버 준비 글은 ssh 표준 입력으로 보낸다.
//
//   node tools/자동화서버/설치.mjs --확인                 사용자 · 폴더 · 자격 있음/없음(값은 안 보임) · 타이머 · 최근 실행
//   node tools/자동화서버/설치.mjs --실행 [--켜기] [--원격무시]  (미커밋 변경이 있으면 늘 멈춤. --원격무시는 push 여부만 안 본다) 묶음 올림 → 멈춤 → 준비 → 코드 → 단위 → 얇은 리포 → 다시 켬
//   node tools/자동화서버/설치.mjs --받기열쇠             PC 받기 전용 열쇠(읽기만)를 만들어 서버에 심는다(--실행도 함께 한다)
//   node tools/자동화서버/설치.mjs --자격올리기           PC 자격을 디스크 임시 파일 없이 SSH 표준 입력으로 넣는다
//   node tools/자동화서버/설치.mjs --지금실행 <이름>      synk-auto-<이름>.service를 지금 돌리고 최근 기록 20줄을 본다
//   node tools/자동화서버/설치.mjs --켜기 | --끄기        타이머를 켜고 끈다(끄기는 /etc/synk-auto/off도 만든다)
//   node tools/자동화서버/설치.mjs --고유엔진동기화       발행된 정책팩과 매니페스트만 갱신
//   node tools/자동화서버/설치.mjs --묶음목록             서버에 올릴 파일 목록만 보인다
//   node tools/자동화서버/설치.mjs --네이티브올리기 <ELF>   Linux 핀과 일치하는 실행 파일만 설치한다
//   node tools/자동화서버/설치.mjs --실행 --네이티브 <ELF>  실행 파일을 먼저 설치한 뒤 앱을 바꾼다
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertNoSymlinkChain } from '../lib/cortex-common.mjs';
import { sovereignSyncError } from '../lib/고유엔진동기화오류.mjs';
import { readArtifact } from '../cortex-native/install.cjs';
import { 판단추가경로, 판단묶음확인 } from '../lib/판단모델묶음.mjs';
import { currentAddress, sshArgs, PULL_KEY } from './노드.mjs';
import { 계정묶음 } from './메일연결.mjs';
import { 잠그기 } from './lib/공통.mjs';
import { 비밀있나 } from './lib/패치.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..');
const PREP = path.join(HERE, '서버준비.sh');
export const PC_ONLY = new Set(['설치.mjs', '서버준비.sh', '받기.cjs', '대기패치처리.cjs', '받기예약.ps1', '단위만들기.mjs', '메일연결.mjs', '노드.mjs', 'README.md']);
const CODE_EXT = /\.(c|m)?js$/;
const MAX_BUNDLE = 12 * 1024 * 1024;
const MAX_CREDS = 8 * 1024 * 1024;
const PREP_REL = 'tools/자동화서버/서버준비.sh';
// 상대 경로로 부르지 않지만 서버가 자식 프로세스로 돌리는 공용 도구(CD3). 원장 드레인(ledger-drain)은 앱 묶음의 tools/원장드레인.mjs만 돌린다(GA2).
const PINS_REL = 'tools/cortex-native/pins.json';
const EXTRA = ['tools/lib/텔레그램보내기.js', 'tools/원장드레인.mjs', PINS_REL,
  'tools/원장스크럽검증.mjs', 'tools/결정론리허설.mjs', 'tools/고유엔진주간증류.mjs', 'tools/고유엔진증류팩.mjs'];
/** Windows 공용 파일은 LF로 보내고 tools/자동화서버/ 안은 처음부터 LF만 받는다. */
export const LF로맞춤 = (rel) => /^tools\/lib\//.test(rel) || EXTRA.includes(rel) || 판단추가경로.includes(rel);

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

const PC_READER = 'tools/lib/tier4-read.mjs';
const SPEC = /\b(?:require\s*\(\s*|import\s*\(\s*|createRequire\(import\.meta\.url\)\(\s*|from\s*|import\s*)(['"`])(\.{1,2}\/[^'"`]+)\1/g;

/** tools/자동화서버에서 서버에 올릴 파일(PC 전용 뺌). 상대 경로로 부르는 tools/ 안의 파일도 따라 더한다. */
export function collectFiles(repo = REPO) {
  const base = path.join(repo, 'tools', '자동화서버');
  const toolsRoot = path.join(repo, 'tools') + path.sep;
  const chosen = new Set();
  const queue = [];
  for (const f of walk(base, [])) {
    const rel = path.relative(base, f);
    const parts = rel.split(path.sep);
    if (parts.length === 1 && PC_ONLY.has(rel)) continue;
    chosen.add(f); queue.push(f);
  }
  for (const rel of EXTRA) {
    const f = path.join(repo, ...rel.split('/'));
    if (!fs.existsSync(f)) throw Error(`서버에 올릴 파일이 없다: ${rel}`);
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
        if (withExt) target = withExt;
      }
      const rel = path.relative(repo, target).split(path.sep).join('/');
      // 서버에서 파일이 빠져 있어도 참조를 검사한다. PC 리허설 CLI의 지연 import만 예외다.
      if (rel === PC_READER) {
        if (f === path.join(toolsRoot, '결정론리허설.mjs') && /^import\s*\(/.test(m[0])) continue;
        throw Error('TIER4_READ_FORBIDDEN_ON_SERVER');
      }
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) continue;
      if (!판단추가경로.includes(rel) && !EXTRA.includes(rel)) {
        if (!target.startsWith(toolsRoot)) throw Error(`tools 밖을 부른다: ${path.relative(repo, f)} → ${m[2]}`);
        if (!target.startsWith(base + path.sep) && !target.startsWith(path.join(toolsRoot, 'lib') + path.sep)) throw Error(`서버에 올리지 않는 곳을 부른다: ${path.relative(repo, f)} → ${m[2]}`);
      }
      if (!chosen.has(target)) { chosen.add(target); queue.push(target); }
    }
  }
  const files = 판단묶음확인(repo, [...chosen].map((f) => path.relative(repo, f).split(path.sep).join('/')).sort());
  if (files.includes(PC_READER)) throw Error('TIER4_READ_FORBIDDEN_ON_SERVER');
  return files;
}

/** buffers(검증을 통과한 바이트)를 주면 디스크를 다시 읽지 않고 그 바이트로만 묶는다(GC3). */
export function buildBundle(files, repo = REPO, commit = null, { buffers = null } = {}) {
  const out = { schema: 'synk-auto-bundle/v1', builtAt: new Date().toISOString(), commit, files: [] };
  for (const rel of files) {
    let buf = buffers ? buffers.get(rel) : fs.readFileSync(path.join(repo, ...rel.split('/')));
    if (!buf) throw Error(`검증하지 않은 파일은 묶지 않는다: ${rel}`);
    if (/^tools\/자동화서버\//.test(rel) && buf.includes(13)) throw Error(`CRLF가 섞였다: ${rel}`);
    if (LF로맞춤(rel)) buf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'));
    out.files.push({ path: rel, mode: 0o644, sha256: crypto.createHash('sha256').update(buf).digest('hex'), b64: buf.toString('base64') });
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

function ssh(host, remote, input, timeout = 900_000) {
  const r = spawnSync('ssh', [...sshArgs(host), remote], { input, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

function upload(host, buf, remote) {
  if (!/^\/tmp\/synk-auto-[a-z0-9.-]+$/.test(remote)) throw Error('올리는 자리 꼴이 틀리다');
  const r = ssh(host, `umask 077; cat > ${remote}`, buf, 1_200_000);
  if (r.code !== 0) throw Error(`올리기 실패 ${r.code} ${r.err.slice(-300)}`);
}

/** 서버 준비 글을 서버에서 돌린다. prep(검증을 통과한 바이트)을 주면 디스크에서 다시 읽지 않는다(GE3). */
function prepOn(host, args, vars = null, timeout = 1_800_000, prep = null) {
  for (const a of args) if (!/^[A-Za-z0-9@._:/=+-]+$/.test(a)) throw Error('서버 명령 인자 꼴이 틀리다: ' + a);
  const script = prep || Buffer.from(fs.readFileSync(PREP, 'utf8').replace(/\r\n/g, '\n'));
  const r = ssh(host, 'sudo -n bash -s -- ' + args.join(' '), vars ? scriptWithVars(script, vars) : script, timeout);
  if (args[0] === 'install-sovereign' && r.code !== 0) throw Error(sovereignSyncError(r.err));
  process.stdout.write(r.out);
  if (r.code !== 0) { process.stderr.write(r.err.slice(-2000)); throw Error(`서버 명령 실패(${args[0]}, 끝 코드 ${r.code})`); }
  return r.out;
}

function linuxPin(pins) {
  const pin = pins?.binaries?.['linux-x64'];
  if (pins?.schema !== 'synk-cortex-native-pins/v1' || pins.protocolVersion !== 1 ||
      !pin || typeof pin !== 'object' || Array.isArray(pin) || typeof pin.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(pin.sha256) || !Number.isSafeInteger(pin.size) || pin.size < 4) {
    throw Error('CORTEX_LINUX_PIN_INVALID: linux-x64 핀을 먼저 설정하세요');
  }
  return pin;
}

export function verifyNativeUpload(file, pins = JSON.parse(fs.readFileSync(path.join(REPO, PINS_REL), 'utf8'))) {
  const expected = linuxPin(pins);
  const artifact = readArtifact('linux-x64', file);
  if (artifact.pin.size !== expected.size) throw Error('CORTEX_BINARY_SIZE_MISMATCH');
  if (artifact.pin.sha256 !== expected.sha256) throw Error('CORTEX_BINARY_HASH_MISMATCH');
  for (const sidecar of new Set([file + '.refs', file.replace(/\.bin$/, '') + '.refs'])) {
    const stat = fs.lstatSync(sidecar, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile()) throw Error('CORTEX_INDEX_INVALID');
    const bytes = fs.readFileSync(sidecar);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const expectedHash = fs.readFileSync(path.join(REPO, 'tools/cortex-native/solio-index-linux.sha256'), 'utf8').trim();
    if (sha256 !== expectedHash) throw Error('CORTEX_INDEX_HASH_MISMATCH');
    return { ...artifact, refs: { bytes, sha256, size: bytes.length } };
  }
  return artifact;
}

function installNative(run, { bytes, pin, refs }) {
  const prefix = `/tmp/synk-auto-native-${crypto.randomBytes(12).toString('hex')}`;
  const remote = prefix + '.bin';
  run.upload(bytes, remote);
  const args = ['install-native', remote, pin.sha256, String(pin.size)];
  if (refs) {
    const remoteRefs = prefix + '.refs';
    run.upload(refs.bytes, remoteRefs);
    args.push(remoteRefs, refs.sha256, String(refs.size));
  }
  run.prep(args);
}

/** 실행 파일 배치가 성공한 뒤에만 새 핀이 든 앱을 활성화한다. */
export function installSteps(run, { bundle, enable = false, commit = null, ignoreRemote = false, pullKey = null, native = null }) {
  if (commit !== null && !/^[0-9a-f]{40}$/.test(commit)) throw Error('커밋 꼴이 틀리다(전체 SHA)');
  // 앱만 올릴 때도 잘못된 핀은 서버를 멈추기 전에 거른다.
  const entries = JSON.parse(bundle).files?.filter(f => f.path === PINS_REL) ?? [];
  if (entries.length > 1) throw Error('CORTEX_BUNDLE_PIN_MISMATCH');
  const pins = entries.length ? JSON.parse(Buffer.from(entries[0].b64, 'base64')) : null;
  const pin = native || (entries.length && pins?.binaries?.['linux-x64'] !== null) ? linuxPin(pins) : null;
  if (native) {
    if (pin.sha256 !== native.pin.sha256 || pin.size !== native.pin.size) throw Error('CORTEX_BUNDLE_PIN_MISMATCH');
    installNative(run, native);
  }
  const sha = crypto.createHash('sha256').update(bundle).digest('hex');
  const remote = `/tmp/synk-auto-bundle-${crypto.randomBytes(6).toString('hex')}.json`;
  run.upload(Buffer.from(bundle), remote);
  run.prep(['deploy', remote, sha, commit || 'none', ...(enable ? ['enable'] : []), ...(commit && ignoreRemote ? ['ignore-remote'] : [])], ...(pullKey ? [{ SYNK_PULL_PUBKEY_B64: pullKey }] : []));
  return sha;
}

function gitCommit() {
  const r = spawnSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  const v = r.status === 0 ? r.stdout.trim() : '';
  return /^[0-9a-f]{40}$/.test(v) ? v : null;
}

/**
 * 올릴 파일이 모두 커밋된 그대로인지 본다. 서버는 PC HEAD 커밋만 대조하므로, 작업 트리에 커밋하지 않은 수정 · 추적하지 않는 파일이
 * 묶음에 섞이면 「검증된 커밋」과 다른 코드가 올라간다. → { 걸림: 걸린 경로 목록(비면 통과), 버퍼: 통과한 파일의 바이트(Map) }.
 * 서버에서 root로 도는 서버준비.sh도 함께 본다(GE3). 커밋에는 있는데 묶음에서 빠진 파일이 있으면 MISSING_COMMITTED_FILES로 던진다(GE4).
 * git(args) → { code, out }는 시험이 바꿔 끼운다.
 */
export function 검증된파일(묶을, { repo = REPO, git = null, readFile = null, commit = 'HEAD' } = {}) {
  const 버퍼 = new Map();
  const files = [...new Set([...묶을, PREP_REL])];
  const run = git || ((args) => { const r = spawnSync('git', ['-c', 'core.quotepath=false', '-C', repo, ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 }); return { code: r.status ?? 1, out: r.stdout || '' }; });
  const read = readFile || ((rel) => fs.readFileSync(path.join(repo, ...rel.split('/'))));
  const 전체 = run(['ls-tree', '-r', '--name-only', '-z', commit, '--', 'tools/자동화서버']);
  if (전체.code !== 0) throw Error('git ls-tree를 읽지 못했다');
  const 빠짐 = 전체.out.split('\0').filter((f) => f && !PC_ONLY.has(f.slice('tools/자동화서버/'.length)) && !files.includes(f));
  if (빠짐.length) throw Error(`MISSING_COMMITTED_FILES: 커밋에 있는 파일이 이 작업본에 펼쳐져 있지 않다: ${빠짐.slice(0, 10).join(', ')}${빠짐.length > 10 ? ` 외 ${빠짐.length - 10}개` : ''}`);
  const st = run(['status', '--porcelain', '--untracked-files=all', '--', 'tools/자동화서버', ...files]);
  if (st.code !== 0) throw Error('git status를 읽지 못했다');
  const 걸림 = st.out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''));
  const ls = run(['ls-files', '-z', '--', 'tools/자동화서버', ...files]);
  if (ls.code !== 0) throw Error('git ls-files를 읽지 못했다');
  const 추적 = new Set(ls.out.split('\0').filter(Boolean));
  for (const f of files) if (!추적.has(f) && !걸림.includes(f)) 걸림.push(f);
  // status는 assume-unchanged · skip-worktree로 숨긴 수정을 보지 못한다. 묶을 디스크 바이트의 blob sha1을 HEAD 트리의 blob과 직접 견준다.
  const tree = run(['ls-tree', '-z', commit, '--', ...files]);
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
    const algo = want?.length === 64 ? 'sha256' : 'sha1';
    // 공용 파일의 줄끝만 다르면 같은 것으로 본다(묶음도 LF로 만든다).
    const 같음 = want && buf && (깃blob(buf, algo) === want || (LF로맞춤(f) && 깃blob(Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n')), algo) === want));
    if (같음) 버퍼.set(f, buf); else 걸림.push(f);
  }
  return { 걸림: [...new Set(걸림)].sort(), 버퍼 };
}

/** 걸린 경로 목록만(비면 통과). */
export const 미커밋확인 = (files, o = {}) => 검증된파일(files, o).걸림;

/** --실행이 올릴 { bundle, prep }: 미커밋 검사를 늘 하고, 통과한 그 바이트로만 만든다. --원격무시도 이 검사는 건너뛰지 못한다(GC3). */
export function 검증한묶음(files, commit, o = {}) {
  const { 걸림, 버퍼 } = 검증된파일(files, { commit, ...o });
  if (걸림.length) throw Error(`UNCOMMITTED_CHANGES: 먼저 커밋 · push한 뒤 --실행하세요: ${걸림.slice(0, 10).join(', ')}${걸림.length > 10 ? ` 외 ${걸림.length - 10}개` : ''}`);
  return { bundle: buildBundle(files, o.repo || REPO, commit, { buffers: 버퍼 }), prep: 버퍼.get(PREP_REL) };
}

export const 받기열쇠꼴 = /^ssh-ed25519 [A-Za-z0-9+/=]{50,140}( [A-Za-z0-9@._-]+)?$/;

/** PC 받기 전용 열쇠의 공개키. 없으면 만든다(개인키는 이 PC 밖으로 나가지 않는다). */
export function 받기공개키({ key = PULL_KEY, run = (args) => spawnSync('ssh-keygen', args, { encoding: 'utf8', windowsHide: true, timeout: 60_000 }) } = {}) {
  const 꼭 = (args) => { const r = run(args); if (r.status !== 0) throw Error(`ssh-keygen 실패: ${String(r.stderr || r.error?.message || '').slice(-200)}`); return String(r.stdout || ''); };
  if (!fs.existsSync(key)) { fs.mkdirSync(path.dirname(key), { recursive: true, mode: 0o700 }); 꼭(['-t', 'ed25519', '-N', '', '-C', 'synk-auto-pull', '-f', key]); }
  const pub = (fs.existsSync(`${key}.pub`) ? fs.readFileSync(`${key}.pub`, 'utf8') : 꼭(['-y', '-f', key])).trim();
  if (!받기열쇠꼴.test(pub)) throw Error('받기 공개키의 꼴이 틀리다');
  return pub;
}

/** git blob 해시(「blob <길이>\0」 + 본문). */
export function 깃blob(buf, algo = 'sha1') {
  return crypto.createHash(algo).update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

// ---------- 자격 모으기(PC) ----------

const 있으면 = (f) => { try { return fs.readFileSync(f); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

/** Windows 자격 보관소의 JSON 한 칸. 없으면 null. 값은 찍지 않는다. */
export function 보관소읽기(name) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(REPO, 'tools', 'sns-자격.ps1'), 'get', name], { encoding: 'utf8', windowsHide: true, maxBuffer: 1024 * 1024, timeout: 60_000 });
  if (r.status === 3) return null;
  if (r.status !== 0) throw Error(`Windows 자격 보관소를 읽지 못했다(${name})`);
  try { return JSON.parse(String(r.stdout)); } catch { throw Error(`Windows 자격 보관소 값이 깨져 있다(${name})`); }
}

/** 객체에서 정한 칸만 남긴다. 꼭 있어야 할 칸이 비면 null. */
export function 칸만(v, 꼭, 있으면좋음 = []) {
  if (!v || typeof v !== 'object' || 꼭.some((k) => typeof v[k] !== 'string' || !v[k])) return null;
  return Buffer.from(JSON.stringify(Object.fromEntries([...꼭, ...있으면좋음].filter((k) => v[k] != null).map((k) => [k, v[k]]))));
}

export const TELEGRAM_KEYS = Object.freeze(['TELEGRAM_BOT_TOKEN', 'TELEGRAM_ALLOWED_USERS']);

/**
 * telegram.env · hermes .env에서 TELEGRAM_BOT_TOKEN · TELEGRAM_ALLOWED_USERS 두 키만 뽑아 최소 내용으로 다시 쓴다.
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

/**
 * ~/SYNK_보안/클로드_키목록.json의 「키」 배열(결제 수단 없는 조직)만 한 파일로 묶는다. 한도키(카드 조직 · 프로모션) · 뺀키 · 메모는 보내지 않는다.
 * 키 파일이 없는 항목은 뺀다. 남는 키가 없으면 null.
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
    // 한글 파일 이름이 서버의 글자 설정에 걸리지 않게 ASCII 이름으로 바꿔 담는다.
    const name = `key-${crypto.createHash('sha256').update(path.basename(k.키파일)).update(buf).digest('hex').slice(0, 12)}.txt`;
    if (Object.hasOwn(keys, name) && keys[name] !== buf.toString('base64')) throw Error('Claude 키 파일 이름이 겹친다');
    keys[name] = buf.toString('base64');
    list.키.push({ 이름: k.이름, 키파일: name, 갱신일: k.갱신일 ?? null, ...(k.만료일 ? { 만료일: k.만료일 } : {}) });
  }
  return list.키.length ? Buffer.from(JSON.stringify({ schema: 'synk-claude-keys-bundle/v1', list, keys })) : null;
}

const 디자인파일 = ['판.json', '모음.json', '실측.json', '답_sol.json', '답_carbon.json'];

/**
 * 이 PC에 모인 최근 60일 디자인 자료(JSON만, 그림 뺌). 서버의 첫 업로드가 워크스페이스의 옛 카드를 지우지 않게 서버에 심는다(GD4).
 * 답_*.json은 카드에 붙는 의견이라 함께 보낸다. 비밀값 꼴이 있거나 깨진 파일은 뺀다.
 */
export function 디자인씨앗({ home = os.homedir(), now = Date.now() } = {}) {
  const 뿌리 = path.join(home, 'Documents', 'SYNK-보관함', '디자인수집');
  let 날들 = [];
  try { 날들 = fs.readdirSync(뿌리); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const files = [];
  let total = 0;
  for (const date of 날들.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Date.parse(d) >= now - 61 * 86_400_000 && Date.parse(d) <= now + 86_400_000).sort().reverse()) {
    for (const name of 디자인파일) {
      const buf = 있으면(path.join(뿌리, date, name));
      if (!buf || !buf.length || buf.length > 1024 * 1024 || total + buf.length > 4 * 1024 * 1024 || files.length >= 400) continue;
      const 글 = buf.toString('utf8');
      try { JSON.parse(글); } catch { continue; }
      if (비밀있나(글)) continue;
      total += buf.length;
      files.push({ date, name, b64: buf.toString('base64') });
    }
  }
  return files.length ? { keep: true, files } : null;
}

/** 자격을 모으기 시작할 때부터 올리기가 끝날 때까지 쥐는 이 PC의 잠금(GE8). 두 올리기가 엇갈려 옛 자격이 나중에 닿지 않게 한다. */
export function 자격잠금(fn, { lockFile = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'auto-creds-upload.lock') } = {}) {
  const 풀기 = 잠그기(lockFile, { maxAgeMs: 60 * 60_000 });
  if (!풀기) throw Error('CREDS_UPLOAD_BUSY: 다른 자격올리기가 돌고 있다');
  try { return fn(); } finally { 풀기(); }
}

/** 서버로 보낼 자격 묶음 → { payload, 목록: [이름, 크기] }. 값은 목록에 싣지 않는다. 자리는 시험이 바꿔 끼운다. */
export function credsPayload({ home = os.homedir(), local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), store = 보관소읽기, mail = () => 계정묶음(), now = Date.now() } = {}) {
  // 값을 읽기 전에 시각을 정한다. 먼저 읽기 시작한 묶음이 나중에 닿으면 서버가 거절한다(GE8).
  const issuedAt = now;
  const etc = {}, 목록 = [];
  const add = (name, buf) => { if (buf && buf.length) { etc[name] = buf.toString('base64'); 목록.push([name, buf.length]); } else 목록.push([name, 0]); };
  const 글JSON = (f) => { const b = 있으면(f); if (!b) return null; try { return JSON.parse(b.toString('utf8').replace(/^\uFEFF/, '')); } catch { throw Error(`${path.basename(f)}이 깨져 있다`); } };
  add('workspace.json', 칸만(store('SYNK/SNS/workspace-automation'), ['email', 'password']));
  add('telegram.env', telegramMinimal(있으면(path.join(local, 'synk', 'telegram.env'))) || telegramMinimal(있으면(path.join(local, 'hermes', '.env'))));
  add('tip-ledger.json', 칸만(글JSON(path.join(local, 'synk', 'tip-ledger.json')) || 글JSON(path.join(local, 'hermes', 'synk-tip-ledger.json')), ['url', 'token']));
  add('tip-ledger-status.json', 칸만(store('SYNK/SNS/tip-ledger-status'), ['token']));
  add('rsi-upload-token.json', 칸만(store('SYNK/RSI/workspace-upload-token'), ['token'], ['origin']));
  add('claude-keys.json', claudeKeysBundle(path.join(home, 'SYNK_보안', '클로드_키목록.json')));
  const m = mail();
  add('mail-accounts.json', m ? Buffer.from(JSON.stringify(m)) : null);
  // 원장 드레인 자격(선택) — 파일이 있고 url · serviceRoleKey가 모두 있을 때만 그 두 칸만 싣는다. 없으면 0바이트로 건너뛴다.
  add('tier4-drain.json', tier4DrainMinimal(있으면(path.join(home, 'SYNK_보안', 'supabase-tier4-drain.json'))));
  const designSeed = 디자인씨앗({ home, now });
  if (designSeed) 목록.push([`디자인 자료 ${designSeed.files.length}개(서버에 없을 때만)`, designSeed.files.reduce((s, f) => s + Buffer.byteLength(f.b64, 'base64'), 0)]);
  const payload = Buffer.from(JSON.stringify({ schema: 'synk-auto-creds/v1', issuedAt, etc, ...(designSeed ? { designSeed } : {}) }));
  if (payload.length > MAX_CREDS) throw Error('자격 묶음이 너무 크다');
  return { payload, 목록 };
}

/**
 * ~/SYNK_보안/supabase-tier4-drain.json에서 서버 드레인에 필요한 { url, serviceRoleKey } 두 칸만 뽑는다.
 * url은 https://<ref>.supabase.co(자격 증명 · 경로 없음)만 받는다. 키 · 주소가 비었거나 꼴이 틀리거나 깨졌으면 null(건너뜀) — 값은 찍지 않는다.
 */
export function tier4DrainMinimal(buf) {
  if (!buf || !buf.length) return null;
  let j;
  try { j = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')); } catch { return null; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const url = typeof j.url === 'string' ? j.url.trim() : '';
  const key = typeof j.serviceRoleKey === 'string' ? j.serviceRoleKey.trim() : '';
  if (!url || !key || /[\s]/.test(key) || key.length > 4096) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !/^[a-z0-9-]+\.supabase\.co$/i.test(u.hostname) || (u.pathname !== '/' && u.pathname !== '') || u.search || u.hash) return null;
  return Buffer.from(JSON.stringify({ url: u.origin, serviceRoleKey: key }));
}

const MAX_SOVEREIGN_FILE = 2 * 1024 * 1024;
export function sovereignSyncPayload({ home = os.homedir(), env = process.env } = {}) {
  const read = (override, name) => {
    const file = path.resolve(override ?? path.join(home, 'SYNK_보안', name));
    assertNoSymlinkChain(path.parse(file).root, file);
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!st) return null;
    if (st.isSymbolicLink() || !st.isFile()) throw Error('INVALID_SOVEREIGN_FILE');
    if (st.size > MAX_SOVEREIGN_FILE) throw Error('SOVEREIGN_TOO_LARGE');
    const bytes = fs.readFileSync(file);
    if (bytes.length > MAX_SOVEREIGN_FILE) throw Error('SOVEREIGN_TOO_LARGE');
    const text = bytes.toString('utf8');
    if (비밀있나(text)) throw Error('SOVEREIGN_SECRET');
    let value;
    try { value = JSON.parse(text); } catch { throw Error('INVALID_SOVEREIGN_JSON'); }
    if (비밀있나(JSON.stringify(value))) throw Error('SOVEREIGN_SECRET');
    return { bytes, value };
  };
  const manifest = read(env.SYNK_SOVEREIGN_MANIFEST_PATH, '고유엔진_매니페스트.json');
  const pack = read(env.SYNK_SOVEREIGN_PACK_PATH, '고유엔진_정책팩.json');
  if (!manifest || !pack) return null;
  const models = manifest.value?.models, rules = pack.value?.rules;
  if (manifest.value?.schema !== 'synk-sovereign-manifest/v1' || !Array.isArray(models) ||
      pack.value?.schema !== 'synk-sovereign-pack/v1' || pack.value.mode !== 'ACTIVE' || !Array.isArray(rules) ||
      Boolean(rules.length) !== Boolean(models.length)) {
    throw Error('INVALID_SOVEREIGN_SCHEMA');
  }
  const roles = new Set(models.map(m => typeof m?.role === 'string' && m.role ? m.role : null));
  if (roles.has(null) || roles.size !== models.length ||
      !rules.every(r => typeof r?.engine === 'string' && roles.has(r.engine)) ||
      !models.every(m => rules.some(r => r?.engine === m.role))) {
    throw Error('INVALID_SOVEREIGN_SCHEMA');
  }
  const digest = crypto.createHash('sha256').update(pack.bytes).digest('hex');
  if (models.some(m => m?.artifact_sha256 !== digest)) throw Error('SOVEREIGN_HASH_MISMATCH');
  const payload = Buffer.from(JSON.stringify({ schema: 'synk-sovereign-sync/v1',
    manifestB64: manifest.bytes.toString('base64'), packB64: pack.bytes.toString('base64') }));
  return { payload, models: models.length, rules: rules.length };
}

function syncSovereign(host, s, prep) {
  prepOn(host, ['install-sovereign'], { SYNK_SOVEREIGN_B64: s.payload }, undefined, prep);
  console.log(`고유엔진 동기화: 모델 ${s.models}개, 규칙 ${s.rules}개`);
}

/** --지금실행 시한: 그 단위 timeoutMin + 3분. */
export function runNowTimeout(name, units = JSON.parse(fs.readFileSync(path.join(HERE, '목록.json'), 'utf8')).units) {
  const u = units.find((x) => x.id === name || x.unit === name);
  const sec = (u && Number.isFinite(u.timeoutMin) ? u.timeoutMin : 15) * 60 + 180;
  return { ms: sec * 1000 + 60_000, serverSec: sec, id: u?.id || name, unit: u?.unit || `synk-auto-${name}` };
}

// ---------- 명령 ----------

async function main(argv) {
  const has = (f) => argv.includes(f);
  const nativeOnly = has('--네이티브올리기');
  let native = null;
  if (nativeOnly || has('--네이티브')) {
    const flag = nativeOnly ? '--네이티브올리기' : '--네이티브';
    const file = argv[argv.indexOf(flag) + 1];
    if (!file || file.startsWith('--') || (nativeOnly ? argv.length !== 2 :
        !has('--실행') || argv.lastIndexOf(flag) !== argv.indexOf(flag) ||
        argv.some(arg => ![flag, file, '--실행', '--켜기', '--원격무시', '--받기열쇠'].includes(arg)))) {
      throw Error('--네이티브올리기 <ELF> 또는 --실행 --네이티브 <ELF>');
    }
    native = verifyNativeUpload(file);
  }
  if (has('--묶음목록')) { const files = collectFiles(); for (const f of files) console.log(f); console.log(`${files.length}개`); return 0; }
  if (has('--고유엔진동기화') && !has('--실행')) {
    try {
      const s = sovereignSyncPayload();
      if (s) syncSovereign(await currentAddress(), s);
      return 0;
    } catch (err) {
      console.error(sovereignSyncError(err));
      return 1;
    }
  }
  if (!nativeOnly && !['--확인', '--실행', '--자격올리기', '--받기열쇠', '--지금실행', '--켜기', '--끄기'].some(has)) { console.error(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 15).join('\n')); return 2; }
  const host = await currentAddress();
  if (nativeOnly) {
    installNative({ prep: args => prepOn(host, args), upload: (buf, remote) => upload(host, buf, remote) }, native);
    return 0;
  }
  if (has('--확인')) { prepOn(host, ['status']); return 0; }
  if (has('--끄기')) { prepOn(host, ['disable']); return 0; }
  if (has('--지금실행')) {
    const name = argv[argv.indexOf('--지금실행') + 1];
    if (!name || !/^[a-z][a-z0-9-]{1,40}$/.test(name)) throw Error('--지금실행 <이름>(예: health · tip-sync)');
    const t = runNowTimeout(name.replace(/\.service$/, ''));
    const id = t.id.replace(/^synk-auto-/, '');
    prepOn(host, ['run-now', id, String(t.serverSec), ...(t.unit !== `synk-auto-${id}` ? [t.unit] : [])], null, t.ms);
    return 0;
  }
  if (has('--받기열쇠') && !has('--실행')) { prepOn(host, ['install-pull-key'], { SYNK_PULL_PUBKEY_B64: 받기공개키() }); return 0; }
  if (has('--자격올리기')) {
    자격잠금(() => {
      const { payload, 목록 } = credsPayload();
      for (const [n, size] of 목록) console.log(`${n}: ${size ? `${size}바이트` : '없음(건너뜀)'}`);
      prepOn(host, ['install-creds'], { SYNK_CREDS_B64: payload });
    });
    return 0;
  }
  if (has('--실행')) {
    const files = collectFiles();
    const commit = gitCommit();
    if (!commit) throw Error('PC 커밋을 읽지 못했다(git rev-parse HEAD)');
    const { bundle, prep } = 검증한묶음(files, commit);
    const sha = installSteps({ prep: (args, vars) => prepOn(host, args, vars, undefined, prep), upload: (buf, remote) => upload(host, buf, remote) }, { bundle, native, enable: has('--켜기'), commit, ignoreRemote: has('--원격무시'), pullKey: 받기공개키() });
    console.log(`올린 파일 ${files.length}개, 묶음 ${sha.slice(0, 16)}, 커밋 ${commit.slice(0, 12)}`);
    try {
      const s = sovereignSyncPayload();
      if (s) syncSovereign(host, s, prep);
    } catch (err) {
      console.warn(`고유엔진 동기화 실패(${sovereignSyncError(err)}). 다음 원장 스크럽에서 다시 시도합니다.`);
    }
    return 0;
  }
  if (has('--켜기')) { prepOn(host, ['enable']); return 0; }
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
