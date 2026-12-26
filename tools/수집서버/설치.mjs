#!/usr/bin/env node
// 수집 서버 설치(PC에서 돈다) — 설계 docs/수집서버_24시간_설계.md 7 · 8절.
// 자동화 노드 synk-auto-1(yuhobuilds 16GB, 옛 예비 노드 synk-company-2에서 2026-12-04 이전)의 지금 주소를 tools/자동화서버/노드.mjs로
// 읽고(scan-read.cjs와 같은 길, 프로젝트 · 이름 · 영역 · 고정한 인스턴스 id · 고정 IP를 아래 NODE 정본과 대조), 고정 호스트 키(별칭 synk-auto)로
// synk 사용자에 붙어 tools/수집서버/서버준비.sh를 표준 입력으로 보내 `sudo bash -s -- <명령>`으로 돌린다. 서버에 이 PC의 비밀값을 두지 않는다.
// 서버를 바꾸는 명령(--실행 · --도구 · --로그인 gpt · --켜기)은 서버의 설치 잠금 하나를 잡고 돈다. 다른 설치 명령이 쥐고 있으면 아무것도
// 바꾸지 않고 누가 언제부터 쥐었는지 보인다. --끄기는 잠금 없이 언제나 돈다. 연결이 끊겨도 서버는 정해진 끝까지 가니 --확인으로 본다.
//
//   node tools/수집서버/설치.mjs --확인                       서버 상태(마지막 설치 결과 · 잠금 · 표시 · 사용자 · 폴더 · 도구 · 로그인 · 타이머)
//   node tools/수집서버/설치.mjs --실행 [--설정 <json>] [--켜기]  올린 뒤 서버 한 프로세스가 멈춤 · 준비 · 설정 · 코드 · 단위 검증 · 다시 켬(· 켜기)을 끝까지 한다(실패하면 멈춘 채)
//   node tools/수집서버/설치.mjs --도구 codex <npm tgz>          npm 공식 꾸러미(@openai/codex@<판>-linux-x64)를 npm 저장소의 무결성 값과 대조해 올려 둔다
//   node tools/수집서버/설치.mjs --도구 grok <판>                서버가 x.ai 공식 주소에서 그 판의 실행 파일만 받는다
//   node tools/수집서버/설치.mjs --도구 muse [판]                PC가 Meta 공식 채널에서 지금 판의 주소 · 크기 · sha256을 읽고, 서버가 받아 대조한 뒤에만 깐다
//   node tools/수집서버/설치.mjs --로그인 gpt [계정] [--브라우저]  PC에서 로그인을 받아 장부의 그 계정 메일과 맞을 때만 auth.json을 서버로 옮긴다(--브라우저: 코드 대신 이 PC 브라우저로 승인)
//   node tools/수집서버/설치.mjs --로그인 grok                   서버에서 그록 기기 로그인을 띄우고 주소와 코드를 보인다(승인은 유호님)
//   node tools/수집서버/설치.mjs --로그인 muse <라벨>             서버에서 그 라벨 자리로 muse 로그인을 띄우고 로그 꼬리를 보인다(승인은 유호님)
//   node tools/수집서버/설치.mjs --로그인확인 | --로그인기록 grok|muse | --망확인
//   node tools/수집서버/설치.mjs --켜기 | --끄기                 타이머 · 경로 단위를 켜고 끈다(끄기는 /etc/synk-collect/off를 두고 잠금 없이 돈다, 검증 전 설치면 켜기는 거절)
//   node tools/수집서버/설치.mjs --토큰해시                      주 노드에 넣을 판 올리기 토큰의 sha256만 보인다
//   node tools/수집서버/설치.mjs --묶음목록                      서버에 올릴 파일 목록만 보인다(서버에 붙지 않는다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 판단추가경로, 판단묶음확인 } from '../lib/판단모델묶음.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..');
const require = createRequire(import.meta.url);

// 정본 노드(2026-12-04 synk-company-2에서 이전). 노드.mjs의 값이 여기와 하나라도 다르면 붙지 않는다.
export const PROJECT = 'project-8e081299-8708-4cc1-9aa';
export const NODE = Object.freeze({ name: 'synk-auto-1', project: PROJECT, zone: 'asia-northeast3-a', id: '2686786313402650558', staticIp: '34.47.95.47' });
export const KEY = path.join(os.homedir(), '.ssh', 'synk_auto');
export const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts_synk_auto');
export const ALIAS = 'synk-auto';
const NODE_MODULE = path.join(REPO, 'tools', '자동화서버', '노드.mjs');
const PREP = path.join(HERE, '서버준비.sh');
// 서버에 올리는 파일은 아래 목록으로만 고른다(작업본에 남은 운영 설정 사본 같은 다른 파일이 섞이지 않게). 단위가 돌리는 입구 넷과 그
// 코드가 상대 경로로 부르는 tools 안 코드, 서버 코드가 읽는 자료(목록 · 스키마 · 카드 규칙 · 판정 틀, 목록의 일마다 요청문, 칸마다
// 조건표), systemd 단위가 전부다. 서버 코드가 새 자료를 읽게 되면 여기에 더한다.
const ENTRIES = ['bin/줄.mjs', 'bin/선별.mjs', 'bin/올리기.mjs', 'bin/목록보기.mjs'];
const DATA = ['목록.json', '카드스키마.json', '판정스키마.json', '요청문/_카드규칙.md', '요청문/판정.md'];
const SECTIONS = ['contest', 'content', 'info', 'benchmark', 'lecturer'];
const PROMPT = /^요청문\/[^/\\]+\.md$/;
const UNIT_FILE = /^systemd\/(?:[^/]+\.(?:service|timer|path|slice)|[^/]+\.service\.d\/[^/]+\.conf)$/;
// 설정 파일은 코드 묶음에 싣지 않는다. 묶음은 서버 판 폴더에 누구나 읽는 0644로 풀리고, 설정에는 비공개 문서 id가 있다(전용 자리는
// /etc/synk-collect/config.json 0640). 코드가 이 이름을 부르면 멈추고, --설정 파일은 tools/수집서버 밖에 둔다(readConfig).
const CONFIG_NAME = /^config\.json$/i;
const CODE_EXT = /\.(c|m)?js$/;
const MAX_BUNDLE = 8 * 1024 * 1024;
// 서버가 도는 수집 · 선별 · 올리기 회차를 기다리는 한도(서버준비.sh WAIT_DEFAULT와 같다). ssh는 그보다 넉넉히 기다린다.
export const WAIT_SEC = 1200;
const LONG_TIMEOUT = (WAIT_SEC + 900) * 1000;
// 서버가 잠금을 못 잡았을 때의 끝 코드(서버준비.sh take_lock).
const BUSY = 75;
// muse는 서버가 회차를 기다리기 전에 약 470MB를 먼저 받으므로(받기 한도 1500초, 서버준비.sh install_muse) 그만큼 더 기다린다.
const MUSE_TIMEOUT = LONG_TIMEOUT + 1500 * 1000;
// muse 공식 채널과, 매니페스트 · 실행 파일을 받는 곳(서버준비.sh MUSE_URL_PREFIX와 같다). 12-04 실측으로 둘 다 리디렉트 없이 이 자리에서 바로 받힌다.
const MUSE_CHANNEL = 'https://api.meta.ai/muse-code/channels/muse-stable';
export const MUSE_URL_PREFIX = 'https://lookaside.facebook.com/lookaside/muse/download/?';
const MUSE_URL = /^https:\/\/[A-Za-z0-9./?=&%_-]+$/;
const MUSE_VERSION = /^\d+\.\d+\.\d+(-[A-Za-z0-9.]{1,40})?$/;
const LABEL = /^[a-z0-9-]{2,24}$/;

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
// 따옴표 · 백틱 안의 글(묶음 1) 또는 주석. 주석만 골라 지우는 데 쓴다.
const NOTE = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[^]|[^`\\])*`)|\/\/.*|\/\*[^]*?\*\//g;

// 올릴 파일(목록은 위 ENTRIES · DATA · SECTIONS · UNIT_FILE). 입구에서 부르는 tools/ 코드와 판단용 정본 두 파일만 따라 더한다
// (예: tools/lib/grok-contests.cjs → 공개쪽읽기.js). 목록에 없는 파일은 작업본에 있어도 싣지 않고, 코드가 목록 밖 자료나 설정 파일을
// 부르면 멈춘다. 서버가 읽을 자료나 입구, 코드가 부르는 파일(주석 속 글은 빼고)이 없으면 올리기 전에 멈춘다.
export function collectFiles(repo = REPO) {
  const base = path.join(repo, 'tools', '수집서버');
  const toolsRoot = path.join(repo, 'tools') + path.sep;
  const at = (rel) => path.join(base, ...rel.split('/'));
  const need = (rel, why) => {
    const f = at(rel);
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) throw Error(`올릴 파일이 없다(${why}): tools/수집서버/${rel}`);
    return f;
  };
  const chosen = new Set();
  for (const rel of DATA) chosen.add(need(rel, '서버 코드가 읽는 자료'));
  let jobs;
  try { jobs = JSON.parse(fs.readFileSync(at('목록.json'), 'utf8')).jobs; } catch (e) { throw Error(`목록.json을 읽지 못했다: ${e.message}`); }
  if (!Array.isArray(jobs)) throw Error('목록.json에 jobs가 없다');
  for (const job of jobs) {
    if (typeof job?.prompt !== 'string' || !PROMPT.test(job.prompt)) throw Error(`목록.json의 요청문 자리 꼴이 틀리다: ${job?.prompt}`);
    chosen.add(need(job.prompt, `${job.id ?? '일'}의 요청문`));
  }
  // 칸마다 조건표 — 다섯 칸 모두 싣는다. 없거나 비었으면 올리기 전에 멈춘다(서버 판정이 「조건표 없음」으로 돌지 않게, 12-18 GB2).
  for (const s of SECTIONS) {
    const file = need(`조건표/${s}.md`, `${s} 칸의 조건표`);
    if (!fs.readFileSync(file, 'utf8').trim()) throw Error(`조건표가 비었다: tools/수집서버/조건표/${s}.md`);
    chosen.add(file);
  }
  // systemd 단위(서버가 새 판의 systemd 폴더에서 깐다).
  if (fs.existsSync(at('systemd'))) {
    for (const f of walk(at('systemd'), [])) if (UNIT_FILE.test(path.relative(base, f).split(path.sep).join('/'))) chosen.add(f);
  }
  const queue = ENTRIES.map((rel) => need(rel, '서버 단위가 돌리는 입구'));
  for (const f of queue) chosen.add(f);
  while (queue.length) {
    const f = queue.shift();
    const text = fs.readFileSync(f, 'utf8');
    const code = text.replace(NOTE, (all, str) => str ?? ' '.repeat(all.length));
    for (const m of text.matchAll(SPEC)) {
      let target = path.resolve(path.dirname(f), m[2]);
      if (!fs.existsSync(target)) {
        const withExt = ['.js', '.cjs', '.mjs', '.json'].map((e) => target + e).find((p) => fs.existsSync(p));
        if (!withExt && code.startsWith(m[0], m.index)) throw Error(`코드가 부르는 파일이 작업본에 없다: ${path.relative(repo, f)} → ${m[2]}`);
        if (!withExt) continue;
        target = withExt;
      }
      if (fs.statSync(target).isDirectory()) continue;
      if (!target.startsWith(toolsRoot) && !판단추가경로.includes(path.relative(repo, target).split(path.sep).join('/'))) throw Error(`tools 밖을 부른다: ${path.relative(repo, f)} → ${m[2]}`);
      if (CONFIG_NAME.test(path.basename(target))) throw Error(`코드가 설정 파일을 부른다(묶음에 싣지 않는다): ${path.relative(repo, f)} → ${m[2]}`);
      if (chosen.has(target)) continue;
      if (!CODE_EXT.test(target)) throw Error(`코드가 올릴 목록 밖의 자료를 부른다(서버가 읽을 자료면 설치.mjs DATA에 더한다): ${path.relative(repo, f)} → ${m[2]}`);
      chosen.add(target); queue.push(target);
    }
  }
  return 판단묶음확인(repo, [...chosen].map((f) => path.relative(repo, f).split(path.sep).join('/')).sort());
}

export function buildBundle(files, repo = REPO, commit = null) {
  const out = { schema: 'synk-collect-bundle/v1', builtAt: new Date().toISOString(), commit, files: [] };
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(repo, ...rel.split('/')));
    // 조건표는 묶음에 싣는 바로 그 바이트로 빈 파일인지 다시 본다 — 모을 때 검사한 뒤 바뀐 빈 조건표가 실리지 않게(수집 서버 c 검수 GD2).
    if (/^tools\/수집서버\/조건표\/[^/]+\.md$/.test(rel) && !buf.toString('utf8').trim()) throw Error(`조건표가 비었다: ${rel}`);
    out.files.push({ path: rel, mode: rel.endsWith('.sh') ? 0o755 : 0o644, sha256: crypto.createHash('sha256').update(buf).digest('hex'), b64: buf.toString('base64') });
  }
  const text = JSON.stringify(out);
  if (Buffer.byteLength(text) > MAX_BUNDLE) throw Error('묶음이 너무 크다');
  return text;
}

/**
 * --설정 파일을 읽는다(시험이 부른다). 실제 자리(고리 · 정션을 푼 곳)가 tools/수집서버 안이면 받지 않는다: 그 폴더는 코드 묶음으로
 * 서버에 누구나 읽는 0644로 풀리므로 설정이 섞이지 않게 한다. JSON이 아니면 멈춘다.
 */
export function readConfig(file, repo = REPO) {
  const real = fs.realpathSync.native(path.resolve(file));
  const base = fs.realpathSync.native(path.join(repo, 'tools', '수집서버'));
  const rel = path.relative(base, real);
  if (rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))) {
    throw Error('설정 파일이 tools/수집서버 안에 있다. 코드 묶음과 섞이지 않게 그 밖에 두고 --설정으로 준다');
  }
  const buf = fs.readFileSync(real);
  JSON.parse(buf.toString('utf8'));
  return buf;
}

// ---------- 서버에 붙기 ----------

const SPARE = 'SPARE_NODE_MISMATCH';
// 노드.mjs가 던진 글은 GCE 응답 문구나 파일 경로를 담을 수 있어 밖으로 옮기지 않는다. 대문자 고정 코드만 그대로 둔다.
const 고정코드 = (e, 대신) => { const m = String(e?.message || ''); return /^[A-Z][A-Z0-9_]{1,80}$/.test(m) ? m : 대신; };

/** synk-auto-1의 지금 공인 주소. 노드 모듈(시험은 바꿔 끼운다)의 정본 값 · `${KNOWN}.id` · GCE 주소가 NODE와 모두 같을 때만 준다. */
export async function address({ 노드 = null } = {}) {
  const m = 노드 || await import(pathToFileURL(NODE_MODULE).href);
  if (m.PROJECT !== NODE.project || m.NAME !== NODE.name || m.ZONE !== NODE.zone) throw Error(SPARE);
  const known = m.KNOWN || KNOWN;
  let id = null;
  try { id = fs.readFileSync(`${known}.id`, 'utf8').trim(); } catch { id = null; }
  if (id !== NODE.id) throw Error(SPARE);
  let tok;
  try { tok = await m.토큰(); } catch { throw Error('GCE_TOKEN_FAILED'); }
  if (typeof tok !== 'string' || !tok) throw Error('GCE_TOKEN_FAILED');
  let nat;
  try { nat = await m.currentAddress({ tok, known, expectedId: NODE.id }); } catch (e) { throw Error(고정코드(e, 'GCE_READ_FAILED')); }
  if (nat !== NODE.staticIp) throw Error(SPARE);
  return nat;
}

export function sshArgs() {
  return ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + KNOWN.replaceAll('\\', '/'),
    '-o', 'HostKeyAlias=' + ALIAS, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20'];
}

function ssh(host, remote, input, timeout = 600000) {
  const r = spawnSync('ssh', [...sshArgs(), 'synk@' + host, remote], { input, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return { code: r.status, signal: r.signal, out: r.stdout || '', err: r.stderr || '', error: r.error };
}

// PC가 서버 /tmp에 올리는 사본의 이름(서버준비.sh keep_upload가 이 꼴만 받아 어디서 끝나든 지운다).
const UPLOAD_NAME = /^\/tmp\/synk-collect-(bundle|config|codex)-[0-9a-f]{12}\.(json|tgz)$/;
const uploadName = (kind, ext) => `/tmp/synk-collect-${kind}-${crypto.randomBytes(6).toString('hex')}.${ext}`;

// 파일 올리기: scp의 윈도 드라이브 글자 문제를 피하려고 ssh 표준 입력으로 보낸다. 받는 쪽은 synk 사용자 0600.
function upload(host, buf, remote) {
  if (!UPLOAD_NAME.test(remote)) throw Error('올리는 자리 꼴이 틀리다');
  const r = spawnSync('ssh', [...sshArgs(), 'synk@' + host, `umask 077; cat > ${remote}`], { input: buf, timeout: 1200000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw Error('올리기 실패 ' + (r.status ?? r.signal ?? r.error?.code) + ' ' + String(r.stderr || '').slice(-300));
}

// 서버 준비 글이 맡지 못한 올린 사본을 지운다(올리다 실패했거나, 글이 돌지 못하고 끝났을 때). 글이 받은 사본은 서버가 어디서
// 끝나든 지운다. 지우지 못하면 알리기만 한다(synk 사용자 0600이고 재부팅 때 비워진다).
function removeUploads(host, remotes) {
  const list = remotes.filter((x) => UPLOAD_NAME.test(x));
  if (!list.length) return;
  const r = spawnSync('ssh', [...sshArgs(), 'synk@' + host, 'rm -f -- ' + list.join(' ')], { encoding: 'utf8', timeout: 60000, windowsHide: true });
  if (r.status !== 0) console.error(`올린 사본을 지우지 못했다(${list.join(' ')}). 서버 /tmp에 남았다(synk 사용자만 읽고 재부팅 때 비워진다)`);
}

/**
 * 서버 준비 글 앞에 GPT 로그인 파일을 base64 한 줄(SYNK_AUTH_B64)로 붙인다. 로그인은 서버 /tmp나 명령 인자를 거치지 않고
 * 준비 글과 같은 표준 입력 하나로 간다(install-gpt-auth가 읽고 바로 지운다). 내보내지 않는 셸 변수라 자식 환경에도 넘어가지 않는다.
 */
export function scriptWithAuth(script, auth) {
  if (!Buffer.isBuffer(auth) || auth.length < 100 || auth.length > 65536) throw Error('로그인 파일 크기가 이상하다');
  return Buffer.concat([Buffer.from(`SYNK_AUTH_B64='${auth.toString('base64')}'\n`), Buffer.from(script)]);
}

/**
 * 서버 명령의 결과를 읽는다(시험이 부른다). 성공이면 null, 아니면 던질 Error(code로 갈래). 연결이 끊기거나 시간이 넘어 결과를 받지 못한
 * 것과(서버는 정해진 끝까지 간다), 잠금에 거절되어 아무것도 바꾸지 않은 것과, 서버가 실패를 알린 것을 가른다.
 */
export function sshVerdict(args, r) {
  const what = args[0];
  if (!r.error && r.signal == null && r.code === 0) return null;
  if (r.error || r.signal != null || r.code == null || r.code === 255) {
    const why = r.error?.code || r.signal || (r.code === 255 ? 'ssh 끝 코드 255' : '끝 코드 없음');
    return Object.assign(Error(`서버 결과를 받지 못했다(${what}, ${why}). 연결이 끊겼거나 시간이 넘었다. 서버 쪽 명령은 정해진 끝까지 가니 --확인으로 마지막 설치 결과와 잠금, 표시를 본다`), { code: 'SERVER_NO_RESULT' });
  }
  if (r.code === BUSY) {
    return Object.assign(Error(`서버에서 다른 설치 명령이 돌고 있어 ${what}은 아무것도 바꾸지 않았다(누가 언제부터 쥐었는지는 위 글). 그 명령이 끝난 뒤 다시 하고, 진행은 --확인으로 본다`), { code: 'SERVER_BUSY' });
  }
  return Object.assign(Error(`서버 명령 실패(${what}, 끝 코드 ${r.code})`), { code: 'SERVER_FAILED' });
}

/**
 * 서버에서 돌릴 명령 줄(시험이 부른다). 인자는 정한 글자만 받고(따옴표 · 빈칸 · $ 없음), 하나씩 홑따옴표로 감싸
 * 원격 셸이 muse 받을 주소의 ? & 같은 글자를 풀지 않고 그대로 넘긴다.
 */
export function remoteCommand(args) {
  for (const a of args) if (typeof a !== 'string' || !/^[A-Za-z0-9@._:\/=+?&%-]+$/.test(a)) throw Error('서버 명령 인자 꼴이 틀리다: ' + a);
  return 'sudo -n bash -s -- ' + args.map((a) => `'${a}'`).join(' ');
}

function prep(host, args, { auth = null, timeout = 600000 } = {}) {
  const remote = remoteCommand(args);
  const script = fs.readFileSync(PREP);
  const r = ssh(host, remote, auth ? scriptWithAuth(script, auth) : script, timeout);
  process.stdout.write(r.out);
  const bad = sshVerdict(args, r);
  if (bad) {
    process.stderr.write(r.err.slice(-2000));
    throw bad;
  }
  return r.out;
}

function gitCommit() {
  const r = spawnSync('git', ['-C', REPO, 'rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.trim() : null;
}

function tgzVersion(file) {
  const m = /codex-(\d+\.\d+\.\d+)-linux-x64\.tgz$/.exec(path.basename(file));
  if (!m) throw Error('codex 꾸러미 이름이 openai-codex-<판>-linux-x64.tgz 꼴이 아니다');
  return m[1];
}

/**
 * codex 꾸러미의 기대 무결성 값은 PC 파일이 아니라 npm 공식 저장소의 그 판(@openai/codex@<판>-linux-x64) dist.integrity다.
 * PC 파일의 sha512가 그 값과 같을 때만 그 값을 돌려준다(서버가 받은 뒤 같은 값으로 한 번 더 대조한다).
 */
export async function codexIntegrity(buf, version, fetchFn = fetch) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('codex 판 꼴이 틀리다');
  const want = `${version}-linux-x64`;
  const r = await fetchFn(`https://registry.npmjs.org/@openai%2fcodex/${want}`, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error(`npm 저장소에서 codex ${want}을 읽지 못했다(${r.status})`);
  const meta = await r.json();
  const integrity = meta?.dist?.integrity;
  if (meta?.name !== '@openai/codex' || meta?.version !== want || typeof integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
    throw Error(`npm 저장소의 codex ${want}에 sha512 무결성 값이 없다`);
  }
  const got = 'sha512-' + crypto.createHash('sha512').update(buf).digest('base64');
  if (got !== integrity) throw Error(`codex 꾸러미가 npm 공식 배포본(${want})과 다르다. 올리지 않았다`);
  return integrity;
}

/**
 * 올린 사본을 넘기는 서버 명령(시험이 부른다). 서버 준비 글이 돌면 그 사본은 서버가 어디서 끝나든 지운다(keep_upload · on_exit). 글이
 * 돌지 못하고 끝난 실패(sudo 권한 오류 같은)는 사본이 서버 /tmp에 남으므로 PC가 지운다(글이 이미 지웠으면 아무 일도 없다). 결과를 받지
 * 못한 실패(연결 끊김 · 시간 넘김)는 서버가 아직 그 사본을 쓰고 있을 수 있어 지우지 않는다(서버 글이 끝에 지운다).
 * run은 { prep(args, 선택), remove(remotes) }.
 */
export function prepWithUploads(run, args, remotes, opt) {
  try {
    return run.prep(args, opt);
  } catch (e) {
    if (e?.code !== 'SERVER_NO_RESULT') run.remove(remotes);
    throw e;
  }
}

/**
 * --실행 차례(시험이 부른다): 설정 올리기 → 묶음 올리기 → install-all 한 번 → token-hash. 차례의 주인은 서버다. install-all 한
 * 프로세스가 잠금을 쥔 채 멈춤 → 준비 → 설정 → 코드 → 단위 검증 → 다시 켬(→ 켜기)을 끝까지 하고, 어디서 멈추든 설치 표시(off.install)를
 * 남겨 서비스가 돌지 않게 하며(멈춤의 실패만 처음대로 켠다) 결과를 install.last에 남긴다. 올리기는 서버를 바꾸지 않으므로 먼저 하고,
 * 올리다 실패하면 올린 사본을 지우고 서버 명령을 부르지 않는다. install-all이 실패하면 사본 정리는 prepWithUploads를 따른다.
 * run은 { prep(args, 선택), upload(buf, remote), remove(remotes) }.
 */
export function installSteps(run, { config = null, bundle, enable = false }) {
  const sha = crypto.createHash('sha256').update(bundle).digest('hex');
  const remote = uploadName('bundle', 'json');
  const configRemote = config ? uploadName('config', 'json') : null;
  const sent = [];
  try {
    if (configRemote) { sent.push(configRemote); run.upload(config, configRemote); }
    sent.push(remote); run.upload(Buffer.from(bundle), remote);
  } catch (e) {
    run.remove(sent);
    throw e;
  }
  prepWithUploads(run, ['install-all', remote, sha, configRemote || '-', ...(enable ? ['enable'] : [])], sent, { timeout: LONG_TIMEOUT });
  run.prep(['token-hash']);
  return sha;
}

/**
 * muse 실행 파일의 받을 주소 · 크기 · sha256 · 판(시험이 부른다). Meta 공식 채널이 가리키는 매니페스트에서 x86_linux를 고른다.
 * 매니페스트와 실행 파일은 MUSE_URL_PREFIX 아래에만 있어야 하고(리디렉트는 받지 않는다), [판]을 주면 매니페스트의 판과 같아야 한다.
 * 서버는 이 주소에서만 받고, 같은 크기 · sha256과 맞을 때만 깐다.
 */
export async function museArtifact(want = null, fetchFn = fetch) {
  if (want != null && !MUSE_VERSION.test(want)) throw Error('muse 판 꼴이 틀리다: ' + want);
  const read = async (url, what) => {
    const r = await fetchFn(url, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Error(`muse ${what}을 읽지 못했다(${r.status})`);
    return r.json();
  };
  const placed = (u) => typeof u === 'string' && u.startsWith(MUSE_URL_PREFIX) && MUSE_URL.test(u);
  const channel = await read(MUSE_CHANNEL, '채널');
  if (!placed(channel?.manifest_url)) throw Error('muse 채널의 매니페스트 주소가 정한 곳이 아니다. 받지 않았다');
  const manifest = await read(channel.manifest_url, '매니페스트');
  const version = manifest?.version;
  if (typeof version !== 'string' || !MUSE_VERSION.test(version)) throw Error('muse 매니페스트의 판 꼴이 틀리다');
  if (channel.version !== version) throw Error(`muse 채널의 판과 매니페스트의 판(${version})이 다르다. 잠시 뒤 다시 한다`);
  if (want != null && want !== version) throw Error(`muse 공식 채널의 지금 판은 ${version}이다(${want}이 아니다). 받지 않았다`);
  if (manifest.checksum_algorithm !== 'sha256') throw Error('muse 매니페스트의 대조 값이 sha256이 아니다');
  const a = manifest.artifacts?.x86_linux;
  if (!placed(a?.url)) throw Error('muse x86_linux 받을 주소가 정한 곳이 아니다. 받지 않았다');
  if (!Number.isSafeInteger(a.size) || a.size <= 0 || a.size > 4 * 1024 ** 3) throw Error('muse x86_linux 크기가 이상하다');
  const sha256 = typeof a.checksum === 'string' ? a.checksum.toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw Error('muse x86_linux sha256 꼴이 틀리다');
  return { url: a.url, size: a.size, sha256, version };
}

// ---------- GPT 로그인을 PC에서 받아 서버로 옮기기(12-03) ----------
// 서버에서 띄운 codex 기기 로그인은 승인을 기다리며 5초마다 묻는 요청 가운데 하나만 끊겨도 로그인 전체를 버린다(12-03 두 번,
// 6분 · 2분 42초에 「error sending request」). 같은 서버에서 같은 꼴로 40번 물었을 때는 끊김이 0번이라 망 고장은 아니다.
// 그래서 같은 판의 공식 codex로 PC에서 기기 로그인을 받고, 생긴 auth.json만 서버의 그 계정 자리로 옮긴 뒤 PC 사본은 지운다.
// PC 계정 폴더(~/.codex-bake/<계정>)와는 따로 받은 새 로그인이라 갱신 토큰을 나눠 쓰지 않는다.
// 받은 로그인의 메일이 장부(~/.codex-bake/계정.json)의 그 계정 메일과 다르면 옮기지 않는다. 메일과 토큰은 화면에 찍지 않는다.

/** JWT 가운데 토막의 메일(검증 없이 읽기만 한다 — 서버로 보낼지 고르는 데만 쓴다). */
export function idTokenEmail(idToken) {
  try {
    const part = String(idToken).split('.')[1];
    const claims = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    const mail = claims.email || claims['https://api.openai.com/profile']?.email;
    return typeof mail === 'string' ? mail.trim().toLowerCase() : null;
  } catch { return null; }
}

/** 옮겨도 되는 auth.json인지: 구독 로그인(갱신 토큰 있음, API 키 없음)이고 메일이 기대한 계정이다. 까닭 코드나 null. */
export function gptAuthProblem(text, wantMail) {
  let j;
  try { j = JSON.parse(text); } catch { return 'AUTH_NOT_JSON'; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return 'AUTH_NOT_OBJECT';
  if (j.OPENAI_API_KEY) return 'AUTH_HAS_API_KEY';
  const t = j.tokens;
  if (!t || typeof t.refresh_token !== 'string' || t.refresh_token.length < 20 || typeof t.id_token !== 'string') return 'AUTH_NO_TOKENS';
  const mail = idTokenEmail(t.id_token);
  if (!mail) return 'AUTH_NO_EMAIL';
  if (!wantMail || mail !== String(wantMail).trim().toLowerCase()) return 'AUTH_OTHER_ACCOUNT';
  return null;
}

function wipe(dir) {
  const auth = path.join(dir, 'auth.json');
  try { const n = fs.statSync(auth).size; fs.writeFileSync(auth, Buffer.alloc(n)); } catch { /* 없음 */ }
  fs.rmSync(dir, { recursive: true, force: true });
}

/** PC에서 받는 codex 로그인의 인자: 기기 코드(어느 기기에서든 승인)나 이 PC 브라우저(계정의 「기기 코드 로그인」이 꺼져 있어도 된다). */
export const gptLoginArgs = (browser) => (browser ? ['login'] : ['login', '--device-auth']);

async function gptLoginOnPc(host, account, { browser = false } = {}) {
  if (!/^[a-z0-9-]{2,24}$/.test(account)) throw Error('계정 이름 꼴이 틀리다');
  const bake = fs.realpathSync.native(path.join(os.homedir(), '.codex-bake'));
  const ledger = JSON.parse(fs.readFileSync(path.join(bake, '계정.json'), 'utf8'));
  const want = (ledger.계정 || []).find((x) => x.이름 === account)?.메일;
  if (!want) throw Error(`장부(~/.codex-bake/계정.json)에 ${account}의 메일이 없다`);
  const { candidatePaths, commandFor } = require(path.join(REPO, 'desktop', 'src', 'ai-subscriptions.cjs'));
  const bin = candidatePaths('codex', { platform: process.platform, env: process.env, home: os.homedir() }).find((p) => fs.existsSync(p));
  if (!bin) throw Error('PC에서 codex를 찾지 못했다');
  // 승인을 기다리는 15분을 버리지 않게, 기기 로그인을 띄우기 전에 서버의 설치 잠금이 비었는지 본다(넣을 때 다시 잡는다).
  try { prep(host, ['lock-check']); } catch (e) {
    if (e.code === 'SERVER_BUSY') throw Error('서버에서 다른 설치 명령이 돌고 있어 GPT 로그인을 띄우지 않았다(누가 언제부터 쥐었는지는 위 글). 그 명령이 끝난 뒤 다시 한다');
    throw e;
  }
  // 정션을 거치지 않는 실제 자리(현장 카드 OPS-CLI-03).
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-gpt-login-')));
  try {
    fs.writeFileSync(path.join(tmp, 'config.toml'), 'forced_login_method = "chatgpt"\ncli_auth_credentials_store = "file"\n');
    const env = { ...process.env, CODEX_HOME: tmp };
    for (const k of Object.keys(env)) if (['OPENAI_API_KEY', 'CODEX_API_KEY'].includes(k.toUpperCase())) delete env[k];
    const { command, argv, verbatim } = commandFor(bin, gptLoginArgs(browser), { platform: process.platform, env });
    console.log(browser ? `이 PC 브라우저에 ${account} 로그인 화면을 띄운다(승인은 유호님, 15분 안).` : `PC에서 ${account} 기기 로그인을 띄운다(승인은 유호님, 15분 안).`);
    const r = spawnSync(command, argv, { env, stdio: ['ignore', 'inherit', 'inherit'], timeout: 17 * 60 * 1000, windowsHide: true, windowsVerbatimArguments: verbatim });
    if (r.status !== 0) throw Error(`PC 로그인이 끝나지 않았다(끝 코드 ${r.status ?? r.signal ?? r.error?.code})`);
    const authFile = path.join(tmp, 'auth.json');
    if (!fs.existsSync(authFile)) throw Error('PC 로그인 뒤 auth.json이 없다(자격 저장 방식 확인)');
    const buf = fs.readFileSync(authFile);
    const problem = gptAuthProblem(buf.toString('utf8'), want);
    if (problem === 'AUTH_OTHER_ACCOUNT') throw Error(`${account}가 아닌 다른 계정으로 로그인했다. 서버로 옮기지 않았다(${problem})`);
    if (problem) throw Error(`받은 로그인을 옮길 수 없다(${problem})`);
    // 올리기와 넣기를 ssh 한 번으로 한다: 서버 /tmp에 사본을 두지 않아, 넣기가 실패하거나 연결이 끊겨도 남는 사본이 없다.
    // 서버는 설치 잠금을 잡고 타이머를 멈춰 도는 GPT 회차가 끝나기를 기다린 뒤에 바꾸고 다시 켠다(그래서 넉넉히 기다린다).
    // 그사이 다른 설치가 잠금을 잡았으면 아무것도 바꾸지 않고 거절되며, 이 PC 사본은 지운다(로그인을 다시 받는다).
    console.log(`서버가 도는 회차를 최대 ${WAIT_SEC / 60}분 기다린 뒤 로그인을 바꾼다.`);
    prep(host, ['install-gpt-auth', account], { auth: buf, timeout: LONG_TIMEOUT });
    console.log(`서버 ${account} 자리로 옮겼다. PC 사본은 지운다.`);
    return 0;
  } finally { wipe(tmp); }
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
  const modes = ['--확인', '--실행', '--도구', '--로그인', '--로그인확인', '--로그인기록', '--망확인', '--켜기', '--끄기', '--토큰해시'].filter(has);
  if (!modes.length) { console.error(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 19).join('\n')); return 1; }

  const host = await address();

  if (has('--확인')) { prep(host, ['status']); return 0; }
  if (has('--토큰해시')) { prep(host, ['token-hash']); return 0; }
  if (has('--로그인확인')) { prep(host, ['login-status']); return 0; }
  if (has('--로그인기록')) {
    const lane = after('--로그인기록') || 'grok';
    if (lane !== 'grok' && lane !== 'muse') throw Error('--로그인기록 grok | --로그인기록 muse');
    prep(host, ['login-log', lane]);
    return 0;
  }
  if (has('--망확인')) { prep(host, ['net-check']); return 0; }
  if (has('--끄기')) { prep(host, ['disable']); return 0; }

  if (has('--도구')) {
    const which = after('--도구');
    // 서버가 설치 잠금을 잡고 타이머를 멈춰 도는 회차가 끝나기를 기다린 뒤 깔고 다시 켜므로 ssh를 넉넉히 기다린다.
    if (which === 'codex' || which === 'grok') console.log(`서버가 도는 회차를 최대 ${WAIT_SEC / 60}분 기다린 뒤 바꾼다.`);
    if (which === 'codex') {
      const file = argv[argv.indexOf('--도구') + 2];
      if (!file || !fs.existsSync(file)) throw Error('codex 꾸러미 파일을 주어야 한다');
      const version = tgzVersion(file);
      const buf = fs.readFileSync(file);
      const integrity = await codexIntegrity(buf, version);
      const remote = uploadName('codex', 'tgz');
      try { upload(host, buf, remote); } catch (e) { removeUploads(host, [remote]); throw e; }
      // 올린 꾸러미는 서버 글이 어디서 끝나든(잠금에 거절되어도) 지우고, 글이 돌지 못하고 끝나면 PC가 지운다.
      const run = { prep: (args, opt) => prep(host, args, opt), remove: (remotes) => removeUploads(host, remotes) };
      prepWithUploads(run, ['install-codex', remote, integrity, version], [remote], { timeout: LONG_TIMEOUT });
      return 0;
    }
    if (which === 'grok') {
      const version = argv[argv.indexOf('--도구') + 2];
      if (!version) throw Error('--도구 grok <판>');
      prep(host, ['install-grok', version], { timeout: LONG_TIMEOUT });
      return 0;
    }
    if (which === 'muse') {
      const v = argv[argv.indexOf('--도구') + 2];
      const art = await museArtifact(v && !v.startsWith('--') ? v : null);
      console.log(`서버가 muse ${art.version}(${Math.round(art.size / 1024 / 1024)}MB)을 Meta 공식 주소에서 받아 크기 · sha256을 대조하고, 도는 회차를 최대 ${WAIT_SEC / 60}분 기다린 뒤 바꾼다.`);
      prep(host, ['install-muse', art.url, String(art.size), art.sha256, art.version], { timeout: MUSE_TIMEOUT });
      return 0;
    }
    throw Error('--도구 codex <tgz> | --도구 grok <판> | --도구 muse [판]');
  }

  if (has('--로그인')) {
    const which = after('--로그인');
    // GPT 로그인 길은 하나다: PC에서 받아 장부의 계정 메일과 대조한 뒤에만 서버로 옮긴다(서버 직접 기기 로그인은 없앴다, 12-03 두 번째 검수).
    // gpt-pc는 예전 이름이라 같은 길로 보낸다.
    if (which === 'gpt' || which === 'gpt-pc') {
      const name = argv[argv.indexOf('--로그인') + 2];
      return gptLoginOnPc(host, name && !name.startsWith('--') ? name : 'bake1', { browser: has('--브라우저') });
    }
    if (which === 'grok') { prep(host, ['login-grok']); return 0; }
    // muse 로그인은 라벨마다 따로 둔다(같은 라벨로 다시 하면 그 자리의 로그인만 바뀐다). 서버가 줄 사용자로 띄우고, 메일 · tier 글은 서버가 빼고 보인다.
    if (which === 'muse') {
      const label = argv[argv.indexOf('--로그인') + 2];
      if (!label || !LABEL.test(label)) throw Error('--로그인 muse <라벨>(소문자 · 숫자 · - 2~24자, 예: muse1)');
      prep(host, ['login-muse', label]);
      return 0;
    }
    throw Error('--로그인 gpt [계정] | --로그인 grok | --로그인 muse <라벨>');
  }

  if (has('--실행')) {
    const configFile = after('--설정');
    const config = configFile ? readConfig(configFile) : null;
    const files = collectFiles();
    const bundle = buildBundle(files, REPO, gitCommit());
    console.log(`올린 뒤 서버가 도는 회차를 최대 ${WAIT_SEC / 60}분 기다리고 바꾼다. 서버 출력은 설치가 끝난 뒤 한 번에 보인다.`);
    const sha = installSteps({
      prep: (args, opt) => prep(host, args, opt),
      upload: (buf, remote) => upload(host, buf, remote),
      remove: (remotes) => removeUploads(host, remotes),
    }, { config, bundle, enable: has('--켜기') });
    console.log(`올린 파일 ${files.length}개, 묶음 ${sha.slice(0, 16)}`);
    return 0;
  }

  if (has('--켜기')) { prep(host, ['enable']); return 0; }
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 2; });
}
