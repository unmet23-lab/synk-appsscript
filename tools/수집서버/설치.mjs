#!/usr/bin/env node
// 수집 서버 설치(PC에서 돈다) — 설계 docs/수집서버_24시간_설계.md 7 · 8절.
// 예비 노드(synk-company-2)의 지금 주소를 GCE에서 읽고(scan-read.cjs와 같은 길), 고정 호스트 키로 synk 사용자에 붙어
// tools/수집서버/서버준비.sh를 표준 입력으로 보내 `sudo bash -s -- <명령>`으로 돌린다. 서버에 이 PC의 비밀값을 두지 않는다.
//
//   node tools/수집서버/설치.mjs --확인                       서버 상태만 읽는다(사용자 · 폴더 · 도구 · 로그인 · 타이머)
//   node tools/수집서버/설치.mjs --실행 [--설정 <json>] [--켜기]  타이머를 멈추고 준비 · 설정 · 코드 · 단위를 올린 뒤 다시 켠다(실패하면 멈춘 채). --켜기면 타이머까지 켠다
//   node tools/수집서버/설치.mjs --도구 codex <npm tgz>          npm 공식 꾸러미(@openai/codex@<판>-linux-x64)를 npm 저장소의 무결성 값과 대조해 올려 둔다
//   node tools/수집서버/설치.mjs --도구 grok <판>                서버가 x.ai 공식 주소에서 그 판의 실행 파일만 받는다
//   node tools/수집서버/설치.mjs --로그인 gpt [계정] | grok       기기 로그인을 띄우고 주소와 코드를 보인다(승인은 유호님)
//   node tools/수집서버/설치.mjs --로그인 gpt-pc [계정]           PC에서 기기 로그인을 받아 auth.json만 서버로 옮긴다(서버 로그인이 끊길 때)
//   node tools/수집서버/설치.mjs --로그인확인
//   node tools/수집서버/설치.mjs --켜기 | --끄기                 타이머 · 경로 단위를 켜고 끈다(끄기는 /etc/synk-collect/off도 만든다)
//   node tools/수집서버/설치.mjs --토큰해시                      주 노드에 넣을 판 올리기 토큰의 sha256만 보인다
//   node tools/수집서버/설치.mjs --묶음목록                      서버에 올릴 파일 목록만 보인다(서버에 붙지 않는다)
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
const NODE = { name: 'synk-company-2', zone: 'asia-northeast3-b', id: '8318146427425792493', privateIp: '10.77.0.3' };
const KEY = path.join(os.homedir(), '.ssh', 'synk_company_20261008');
const KNOWN = path.join(os.homedir(), '.ssh', 'known_hosts_synk_argon');
const PREP = path.join(HERE, '서버준비.sh');
// 서버에 올리지 않는 PC 전용 파일.
const PC_ONLY = new Set(['설치.mjs', '서버준비.sh', '받기.cjs']);
const CODE_EXT = /\.(c|m)?js$/;
const MAX_BUNDLE = 8 * 1024 * 1024;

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

// 코드가 상대 경로로 부르는 파일을 따라가 tools/ 안의 것만 더한다(예: tools/lib/grok-contests.cjs → 공개쪽읽기.js).
export function collectFiles(repo = REPO) {
  const base = path.join(repo, 'tools', '수집서버');
  const toolsRoot = path.join(repo, 'tools') + path.sep;
  const chosen = new Set();
  const queue = [];
  for (const f of walk(base, [])) {
    const rel = path.relative(base, f);
    if (!rel.includes(path.sep) && PC_ONLY.has(rel)) continue;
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
      if (!chosen.has(target)) { chosen.add(target); queue.push(target); }
    }
  }
  return [...chosen].map((f) => path.relative(repo, f).split(path.sep).join('/')).sort();
}

export function buildBundle(files, repo = REPO, commit = null) {
  const out = { schema: 'synk-collect-bundle/v1', builtAt: new Date().toISOString(), commit, files: [] };
  for (const rel of files) {
    const buf = fs.readFileSync(path.join(repo, ...rel.split('/')));
    out.files.push({ path: rel, mode: rel.endsWith('.sh') ? 0o755 : 0o644, sha256: crypto.createHash('sha256').update(buf).digest('hex'), b64: buf.toString('base64') });
  }
  const text = JSON.stringify(out);
  if (Buffer.byteLength(text) > MAX_BUNDLE) throw Error('묶음이 너무 크다');
  return text;
}

// ---------- 서버에 붙기 ----------

async function address() {
  const { 벌텍스토큰, 벌텍스프로젝트 } = require(path.join(REPO, 'tools', '모델정책.js'));
  if (벌텍스프로젝트() !== PROJECT) throw Error('VERTEX_PROJECT_MISMATCH');
  const url = `https://compute.googleapis.com/compute/v1/projects/${PROJECT}/zones/${NODE.zone}/instances/${NODE.name}`;
  const r = await fetch(url, { headers: { authorization: 'Bearer ' + await 벌텍스토큰(), 'x-goog-user-project': PROJECT }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error('GCE_READ_FAILED ' + r.status);
  const v = await r.json();
  const nic = (v.networkInterfaces || []).find((x) => x.name === 'nic0');
  const nat = nic && nic.accessConfigs && nic.accessConfigs[0] && nic.accessConfigs[0].natIP;
  if (v.id !== NODE.id || v.status !== 'RUNNING' || !nic || nic.networkIP !== NODE.privateIp || !nat) throw Error('SPARE_NODE_MISMATCH');
  return nat;
}

function sshArgs() {
  return ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + KNOWN.replaceAll('\\', '/'),
    '-o', 'HostKeyAlias=synk-argon-standby', '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20'];
}

function ssh(host, remote, input, timeout = 600000) {
  const r = spawnSync('ssh', [...sshArgs(), 'synk@' + host, remote], { input, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '', error: r.error };
}

// 파일 올리기: scp의 윈도 드라이브 글자 문제를 피하려고 ssh 표준 입력으로 보낸다. 받는 쪽은 synk 사용자 0600.
function upload(host, buf, remote) {
  if (!/^\/tmp\/synk-collect-[a-z0-9.-]+$/.test(remote)) throw Error('올리는 자리 꼴이 틀리다');
  const r = spawnSync('ssh', [...sshArgs(), 'synk@' + host, `umask 077; cat > ${remote}`], { input: buf, timeout: 1200000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw Error('올리기 실패 ' + r.status + ' ' + String(r.stderr || '').slice(-300));
}

/**
 * 서버 준비 글 앞에 GPT 로그인 파일을 base64 한 줄(SYNK_AUTH_B64)로 붙인다. 로그인은 서버 /tmp나 명령 인자를 거치지 않고
 * 준비 글과 같은 표준 입력 하나로 간다(install-gpt-auth가 읽고 바로 지운다). 내보내지 않는 셸 변수라 자식 환경에도 넘어가지 않는다.
 */
export function scriptWithAuth(script, auth) {
  if (!Buffer.isBuffer(auth) || auth.length < 100 || auth.length > 65536) throw Error('로그인 파일 크기가 이상하다');
  return Buffer.concat([Buffer.from(`SYNK_AUTH_B64='${auth.toString('base64')}'\n`), Buffer.from(script)]);
}

function prep(host, args, auth = null) {
  for (const a of args) if (!/^[A-Za-z0-9@._:\/=+-]+$/.test(a)) throw Error('서버 명령 인자 꼴이 틀리다: ' + a);
  const script = fs.readFileSync(PREP);
  const r = ssh(host, 'sudo -n bash -s -- ' + args.join(' '), auth ? scriptWithAuth(script, auth) : script);
  process.stdout.write(r.out);
  if (r.code !== 0) {
    process.stderr.write(r.err.slice(-2000));
    throw Error(`서버 명령 실패(${args[0]}, 끝 코드 ${r.code})`);
  }
  return r.out;
}

const rand = () => crypto.randomBytes(6).toString('hex');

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
 * --실행 차례(시험이 부른다). 타이머를 멈추고(꺼짐 표시) 설정 · 코드 · 단위를 바꾼 뒤, 단위까지 성공했을 때만 다시 켠다.
 * 중간에 실패하면 멈춘 채 던진다 — 옛 단위와 새 코드 · 설정이 섞여 돌지 않는다. run은 { prep(args), upload(buf, remote) }.
 */
export function installSteps(run, { config = null, bundle, enable = false }) {
  run.prep(['prepare']);
  run.prep(['pause']);
  if (config) {
    const remote = `/tmp/synk-collect-config-${rand()}.json`;
    run.upload(config, remote);
    run.prep(['install-config', remote]);
  }
  const sha = crypto.createHash('sha256').update(bundle).digest('hex');
  const remote = `/tmp/synk-collect-bundle-${rand()}.json`;
  run.upload(Buffer.from(bundle), remote);
  run.prep(['install-app', remote, sha]);
  run.prep(['install-units']);
  run.prep(['resume']);
  if (enable) run.prep(['enable']);
  run.prep(['token-hash']);
  return sha;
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

async function gptLoginOnPc(host, account) {
  if (!/^[a-z0-9-]{2,24}$/.test(account)) throw Error('계정 이름 꼴이 틀리다');
  const bake = fs.realpathSync.native(path.join(os.homedir(), '.codex-bake'));
  const ledger = JSON.parse(fs.readFileSync(path.join(bake, '계정.json'), 'utf8'));
  const want = (ledger.계정 || []).find((x) => x.이름 === account)?.메일;
  if (!want) throw Error(`장부(~/.codex-bake/계정.json)에 ${account}의 메일이 없다`);
  const { candidatePaths, commandFor } = require(path.join(REPO, 'desktop', 'src', 'ai-subscriptions.cjs'));
  const bin = candidatePaths('codex', { platform: process.platform, env: process.env, home: os.homedir() }).find((p) => fs.existsSync(p));
  if (!bin) throw Error('PC에서 codex를 찾지 못했다');
  // 정션을 거치지 않는 실제 자리(현장 카드 OPS-CLI-03).
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-gpt-login-')));
  try {
    fs.writeFileSync(path.join(tmp, 'config.toml'), 'forced_login_method = "chatgpt"\ncli_auth_credentials_store = "file"\n');
    const env = { ...process.env, CODEX_HOME: tmp };
    for (const k of Object.keys(env)) if (['OPENAI_API_KEY', 'CODEX_API_KEY'].includes(k.toUpperCase())) delete env[k];
    const { command, argv, verbatim } = commandFor(bin, ['login', '--device-auth'], { platform: process.platform, env });
    console.log(`PC에서 ${account} 기기 로그인을 띄운다(승인은 유호님, 15분 안).`);
    const r = spawnSync(command, argv, { env, stdio: ['ignore', 'inherit', 'inherit'], timeout: 17 * 60 * 1000, windowsHide: true, windowsVerbatimArguments: verbatim });
    if (r.status !== 0) throw Error(`PC 로그인이 끝나지 않았다(끝 코드 ${r.status ?? r.signal ?? r.error?.code})`);
    const authFile = path.join(tmp, 'auth.json');
    if (!fs.existsSync(authFile)) throw Error('PC 로그인 뒤 auth.json이 없다(자격 저장 방식 확인)');
    const buf = fs.readFileSync(authFile);
    const problem = gptAuthProblem(buf.toString('utf8'), want);
    if (problem === 'AUTH_OTHER_ACCOUNT') throw Error(`${account}가 아닌 다른 계정으로 로그인했다. 서버로 옮기지 않았다(${problem})`);
    if (problem) throw Error(`받은 로그인을 옮길 수 없다(${problem})`);
    // 올리기와 넣기를 ssh 한 번으로 한다: 서버 /tmp에 사본을 두지 않아, 넣기가 실패하거나 연결이 끊겨도 남는 사본이 없다.
    prep(host, ['install-gpt-auth', account], buf);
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
  if (!modes.length) { console.error(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 16).join('\n')); return 1; }

  const host = await address();

  if (has('--확인')) { prep(host, ['status']); return 0; }
  if (has('--토큰해시')) { prep(host, ['token-hash']); return 0; }
  if (has('--로그인확인')) { prep(host, ['login-status']); return 0; }
  if (has('--로그인기록')) { prep(host, ['login-log', after('--로그인기록')]); return 0; }
  if (has('--망확인')) { prep(host, ['net-check']); return 0; }
  if (has('--끄기')) { prep(host, ['disable']); return 0; }

  if (has('--도구')) {
    const which = after('--도구');
    if (which === 'codex') {
      const file = argv[argv.indexOf('--도구') + 2];
      if (!file || !fs.existsSync(file)) throw Error('codex 꾸러미 파일을 주어야 한다');
      const version = tgzVersion(file);
      const buf = fs.readFileSync(file);
      const integrity = await codexIntegrity(buf, version);
      const remote = `/tmp/synk-collect-codex-${rand()}.tgz`;
      upload(host, buf, remote);
      prep(host, ['install-codex', remote, integrity, version]);
      return 0;
    }
    if (which === 'grok') {
      const version = argv[argv.indexOf('--도구') + 2];
      prep(host, ['install-grok', version]);
      return 0;
    }
    throw Error('--도구 codex <tgz> | --도구 grok <판>');
  }

  if (has('--로그인')) {
    const which = after('--로그인');
    if (which === 'gpt') { prep(host, ['login-gpt', argv[argv.indexOf('--로그인') + 2] || 'bake1']); return 0; }
    if (which === 'gpt-pc') return gptLoginOnPc(host, argv[argv.indexOf('--로그인') + 2] || 'bake1');
    if (which === 'grok') { prep(host, ['login-grok']); return 0; }
    throw Error('--로그인 gpt [계정] | --로그인 gpt-pc [계정] | --로그인 grok');
  }

  if (has('--실행')) {
    const configFile = after('--설정');
    let config = null;
    if (configFile) {
      config = fs.readFileSync(configFile);
      JSON.parse(config.toString('utf8'));
    }
    const files = collectFiles();
    const bundle = buildBundle(files, REPO, gitCommit());
    const sha = installSteps({ prep: (args) => prep(host, args), upload: (buf, remote) => upload(host, buf, remote) }, { config, bundle, enable: has('--켜기') });
    console.log(`올린 파일 ${files.length}개, 묶음 ${sha.slice(0, 16)}`);
    return 0;
  }

  if (has('--켜기')) { prep(host, ['enable']); return 0; }
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 2; });
}
