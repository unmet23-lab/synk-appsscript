#!/usr/bin/env node
// 구글 계정을 읽기 전용으로 한 번 연결한다(PC에서 유호님이 돌린다). 브라우저에서 구글 동의 화면이 열린다.
//   node tools/자동화서버/메일연결.mjs --목록
//   node tools/자동화서버/메일연결.mjs --연결            여러 계정이면 계정마다 한 번씩
//   node tools/자동화서버/메일연결.mjs --삭제 <이메일>
// 토큰은 디스크에 평문으로 남기지 않고 Windows 자격 보관소에만 둔다(CA6). 한 칸이 2,560바이트까지라 목록은 SYNK/AUTO/mail-accounts,
// 계정마다의 토큰은 SYNK/AUTO/mail-accounts/<번호>에 나눠 둔다. 서버로는 설치.mjs --자격올리기가 옮긴다.
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 잠그기 } from './lib/공통.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const require = createRequire(import.meta.url);
export const 자격이름 = 'SYNK/AUTO/mail-accounts';
const 메일꼴 = /^[^\s@"'<>]{1,64}@[A-Za-z0-9.-]{3,190}$/;

/** Windows 자격 보관소(tools/sns-자격.ps1). 값은 표준 입력 · 출력으로만 오간다. */
export const 보관소 = Object.freeze({
  부르기(mode, name, input) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(REPO, 'tools', 'sns-자격.ps1'), mode, name], { encoding: 'utf8', input, windowsHide: true, maxBuffer: 1024 * 1024, timeout: 60_000 });
    if (mode === 'get' && r.status === 3) return null;
    if (r.status !== 0) throw new Error(`Windows 자격 보관소 ${mode} 실패`);
    return r.stdout;
  },
  읽기(name) { const t = this.부르기('get', name); if (t === null) return null; try { return JSON.parse(t); } catch { throw new Error('자격 보관소 값이 깨져 있다'); } },
  쓰기(name, v) { this.부르기('set', name, JSON.stringify(v)); },
  지우기(name) { this.부르기('delete', name); },
});

export const 기본잠금 = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'auto-mail-connect.lock');

/** 두 계정을 동시에 연결해도 목록을 하나씩 읽고 쓴다(GC8). 잠금 안에서 최신 목록을 다시 읽어 합친다. */
function 잠금안에서(fn, { lockFile = 기본잠금, waitMs = 60_000 } = {}) {
  const 끝 = Date.now() + waitMs;
  for (;;) {
    const 풀기 = 잠그기(lockFile, { maxAgeMs: 10 * 60_000 });
    if (풀기) { try { return fn(); } finally { 풀기(); } }
    if (Date.now() >= 끝) throw Object.assign(new Error('다른 메일 연결이 저장하는 중이다. 잠시 뒤 다시 해 주세요'), { code: 'MAIL_CONNECT_BUSY' });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}

const 칸 = (email) => crypto.createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 16);
export function 목록읽기(store = 보관소) {
  const v = store.읽기(자격이름);
  if (v === null) return null;
  if (!v || v.schema !== 'synk-auto-mail-index/v1' || !Array.isArray(v.accounts)) throw new Error('메일 계정 목록의 꼴이 틀리다');
  return v;
}

/** 서버로 보낼 한 덩어리 → { schema, client, accounts } 또는 null(연결한 적 없음). */
export function 계정묶음(store = 보관소) {
  const v = 목록읽기(store);
  if (!v) return null;
  const accounts = v.accounts.map((a) => {
    const t = store.읽기(`${자격이름}/${a.slot}`);
    if (!t || t.email !== a.email || typeof t.refreshToken !== 'string') throw new Error('메일 계정 토큰을 읽지 못했다(다시 연결해 주세요)');
    return { email: a.email, refreshToken: t.refreshToken };
  });
  return { schema: 'synk-auto-mail-accounts/v1', client: v.client || null, accounts };
}

export function 저장(grant, client, store = 보관소, 옵션 = {}) {
  if (!메일꼴.test(grant.address) || typeof grant.refreshToken !== 'string' || !grant.refreshToken) throw new Error('연결 결과의 꼴이 틀리다');
  return 잠금안에서(() => {
    const v = 목록읽기(store) || { schema: 'synk-auto-mail-index/v1', client: null, accounts: [] };
    if (v.client && v.client.id !== client.id && v.accounts.length) throw new Error('OAuth 앱이 바뀌었다. 먼저 옛 계정을 모두 --삭제하고 다시 연결해 주세요');
    const email = grant.address.toLowerCase(), slot = 칸(email);
    store.쓰기(`${자격이름}/${slot}`, { email, refreshToken: grant.refreshToken });
    store.쓰기(자격이름, { ...v, client: { id: client.id, secret: client.secret || '' }, accounts: [...v.accounts.filter((a) => a.email !== email), { email, slot }] });
    return email;
  }, 옵션);
}

export function 삭제(email, store = 보관소, 옵션 = {}) {
  return 잠금안에서(() => {
    const v = 목록읽기(store), key = String(email).toLowerCase();
    const a = v?.accounts.find((x) => x.email === key);
    if (!a) return false;
    store.쓰기(자격이름, { ...v, accounts: v.accounts.filter((x) => x.email !== key) });
    store.지우기(`${자격이름}/${a.slot}`);
    return true;
  }, 옵션);
}

function 브라우저(url) {
  // 주소를 셸에 넘기지 않는다(& 같은 글자가 명령으로 읽히지 않게).
  const c = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true });
  c.unref();
}

export async function 연결({ store = 보관소, authorize, clients, open = 브라우저, lockFile } = {}) {
  const 승인 = authorize || require(path.join(REPO, 'desktop', 'src', 'office-mail-oauth.cjs')).authorize;
  const 앱 = (await (clients || require(path.join(REPO, 'desktop', 'src', 'office-mail-vault.cjs')).readMailClients)()).gmail;
  if (!앱) throw new Error('솔리오 메일 OAuth 앱 설정(mail-oauth-clients.json)이 없다');
  return 저장(await 승인({ provider: 'gmail', client: 앱, open, timeoutMs: 300_000 }), 앱, store, lockFile ? { lockFile } : {});
}

async function main(argv) {
  if (argv[0] === '--목록' && argv.length === 1) {
    const v = 목록읽기();
    console.log(v?.accounts.length ? v.accounts.map((a) => `· ${a.email}`).join('\n') : '연결한 계정이 없어요.');
    return 0;
  }
  if (argv[0] === '--연결' && argv.length === 1) {
    console.log('브라우저에서 연결할 구글 계정을 고르고 「읽기」를 허용해 주세요.');
    console.log(`${await 연결()} 연결됨. 다 연결한 뒤: node tools/자동화서버/설치.mjs --자격올리기`);
    return 0;
  }
  if (argv[0] === '--삭제' && argv.length === 2) {
    console.log(삭제(argv[1]) ? '지웠어요. 서버에도 반영하려면: node tools/자동화서버/설치.mjs --자격올리기' : '그 계정은 목록에 없어요.');
    return 0;
  }
  console.error('쓰는 법: node tools/자동화서버/메일연결.mjs --목록 | --연결 | --삭제 <이메일>');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`메일 연결 실패: ${e.code || e.message}`); process.exitCode = 1; });
}
