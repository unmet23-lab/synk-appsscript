'use strict';
// 대기 패치 자동 검증 · 원클릭 반영(tools/자동화서버/대기패치처리.cjs) — 설계 docs/설계_자동화_3대파이프라인_20261206.md 4절(CA1 · CA6 · CA10).
//   실제 임시 git 저장소(맨 origin + PC 작업본)와 가짜 텔레그램 fetch로 돈다. 운영 액션 state · 실제 봇 · 실제 push 대상은 건드리지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 처리 = require('../tools/자동화서버/대기패치처리.cjs');
const 받기모듈 = require('../tools/자동화서버/받기.cjs');
const 액션 = require('../tools/lib/텔레그램액션.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');
const { 공용작업본 } = require('../tools/lib/공용작업본.js');

const 나 = 9990001; // 가짜 chat_id
const 토큰 = `123456789:${'A'.repeat(32)}`;
const 운영토큰 = `444444444:${'P'.repeat(32)}`;
const 읽 = (f) => fs.readFileSync(f, 'utf8');
const JSON읽 = (f) => JSON.parse(읽(f));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const tmp = (t, name) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `synk-stage-${name}-`))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };
// 부모 프로세스의 GIT_* 변수(GIT_DIR · GIT_WORK_TREE · GIT_INDEX_FILE · GIT_CONFIG_PARAMETERS · GIT_CONFIG_COUNT · GIT_CONFIG_KEY_* · GIT_CONFIG_VALUE_* ·
// GIT_CONFIG_GLOBAL …)를 대소문자 없이 모두 지우고, 시스템 · 사용자 전역 설정을 읽지 않게 한다 — 훅 · 다른 git 안에서 시험을 돌리거나 이 PC의
// 전역 설정(훅 경로 · insteadOf · 서명)이 있어도 임시 저장소가 아닌 바깥 저장소 · 설정을 건드리지 않게(auto-3p-t2-patch-v2 GA2 · r2 GA8)
const git환경 = () => {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (/^git_/i.test(k)) delete e[k];
  return { ...e, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-stage-no-global-config'), GIT_TERMINAL_PROMPT: '0' };
};
const 임시뿌리 = fs.realpathSync(os.tmpdir());
const 임시안인가 = (p) => { let q; try { q = fs.realpathSync(p); } catch { q = path.resolve(p); } const r = path.relative(임시뿌리, q); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };
// 쓰기 명령 전 검사(r2 GA8 · t2-r3 GA8) — 부르는 자리 · 작업 트리 · git-dir · common-dir(연결 워크트리면 바깥 .git/worktrees의 주인)의
// 실경로가 모두 OS 임시 폴더 아래일 때만 쓴다. 경로 실수나 바깥 저장소에 매단 임시 연결 워크트리로 바깥 .git에 쓰지 않게
function 쓰기자리검사(dir, 명령) {
  assert.ok(임시안인가(dir), `임시 폴더 밖 저장소에 git ${명령} 금지: ${dir}`);
  const 위 = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'], { encoding: 'utf8', windowsHide: true, env: git환경() });
  assert.equal(위.status, 0, `git rev-parse(${dir}): ${위.stderr}`);
  const 줄 = 위.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  assert.equal(줄.length, 3, `git rev-parse(${dir}) 출력: ${위.stdout}`);
  for (const p of 줄.map((x) => path.resolve(dir, x))) assert.ok(임시안인가(p), `임시 폴더 밖 저장소에 git ${명령} 금지: ${p}`);
}
function git(dir, ...args) {
  if (['add', 'commit', 'rm'].includes(args[0])) 쓰기자리검사(dir, args[0]);
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-C', dir, ...args], { encoding: 'utf8', windowsHide: true, env: git환경() });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
// index 줄을 뺀 diff(손으로 만든 diff 흉내) — 바탕 판 대조(t2-r3 GA9) 없이 오프셋 0 방어만 받는다
const index없이 = (buf) => Buffer.from(String(buf).split('\n').filter((l) => !/^index [0-9a-f]/.test(l)).join('\n'));
// 실제 공개 검사에 걸리는 휴대폰 꼴 — 이 시험 파일 자체가 공개 검사에 걸리지 않게 나눠 적는다
const 가짜휴대폰 = ['010', '3847', '2956'].join('-');

/** origin(맨 저장소) · seed · PC 작업본(공용 작업본 흉내) */
function 세상(t) {
  const d = tmp(t, 'world');
  const seed = path.join(d, 'seed'), origin = path.join(d, 'origin.git'), pc = path.join(d, 'pc');
  fs.mkdirSync(seed);
  git(seed, 'init', '-q', '-b', 'master');
  const 기본 = {
    '.gitignore': '.tmp/\n', 'AGENTS.md': '# 안내\n', 'docs/a.md': '# 문서\n줄1\n줄2\n', 'src/a.js': 'const a = 1;\n', 'experiences/path-app/data.json': '{"a":1}\n',
    'tools/lib/x.js': 'module.exports = 1;\n', 'tools/공개검사_허용.json': '{"판":1,"허용":[]}\n',
  };
  for (const [k, v] of Object.entries(기본)) write(path.join(seed, ...k.split('/')), v);
  git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', 'seed');
  git(d, 'clone', '-q', '--bare', seed, origin);
  git(d, 'clone', '-q', origin, pc);
  const 커밋 = (rel, text, msg = 'human') => { git(seed, 'pull', '-q', '--ff-only', origin, 'master'); write(path.join(seed, ...rel.split('/')), text); git(seed, 'add', '-A'); git(seed, 'commit', '-q', '-m', msg); git(seed, 'push', '-q', origin, 'master'); };
  const 방 = path.join(pc, '.tmp', '자동화서버');
  return { d, seed, origin, pc, 방, 커밋, 대기: path.join(방, '대기패치'), 충돌: path.join(방, '충돌'), 거절: path.join(방, '거절'), 적용: path.join(방, '적용') };
}

const 모드 = (jobId) => (['tip-judge', 'origin-plan', 'origin-chief'].includes(jobId) ? 'auto-doc' : 'staged-review');
let 차례 = 0;
/** origin/master 위에서 바꿈을 패치로 뽑아 PC 대기패치/<id>/에 받기처럼 둔다 → { id, manifest, buf } */
function 패치두기(w, jobId, 바꿈, { commitMessage = `feat: ${jobId} 시험` } = {}) {
  const s = path.join(w.d, `scratch-${++차례}`);
  git(w.d, 'clone', '-q', w.origin, s);
  for (const [rel, text] of Object.entries(바꿈)) write(path.join(s, ...rel.split('/')), text);
  git(s, 'add', '-A');
  const base = git(s, 'rev-parse', 'HEAD');
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-C', s, 'diff', '--cached', '--binary', '--full-index', '--no-renames', '--no-ext-diff', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', base], { windowsHide: true, env: git환경() });
  assert.equal(r.status, 0);
  const buf = r.stdout;
  fs.rmSync(s, { recursive: true, force: true });
  const patchSha256 = sha(buf);
  const id = `${jobId}-20261206010${String(차례).padStart(3, '0')}-${patchSha256.slice(0, 8)}`;
  const manifest = { schema: 'synk-auto-patch/v1', patchId: id, jobId, targetKey: 'k', mode: 모드(jobId), baseSha: base, patchSha256, patchBytes: buf.length, commitMessage, createdAt: '2026-12-06T01:00:00.000Z', files: Object.keys(바꿈).sort() };
  const dir = path.join(w.대기, id);
  write(path.join(dir, 'patch.diff'), buf);
  write(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  return { id, manifest, buf, dir };
}

/** 시험 텔레그램 판: 별도 액션 state · 시험 봇 설정 · 가짜 fetch */
function 판짜기(t) {
  const 폴더 = tmp(t, 'tg');
  const 로컬 = path.join(폴더, 'local');
  write(path.join(로컬, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 시험설정 = write(path.join(폴더, 'test-telegram.env'), `TELEGRAM_BOT_TOKEN=${토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 상태 = path.join(폴더, 'ta', 'state.json');
  const env = { SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬, SYNK_TELEGRAM_ACTIONS_STATE: 상태 };
  const 호출 = [];
  let 번호 = 50000;
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    const body = init.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '(파일)'])) : JSON.parse(init.body);
    호출.push({ method, body });
    const ok = (result) => ({ ok: true, status: 200, json: async () => ({ ok: true, result }) });
    return method.startsWith('send') ? ok({ message_id: 번호++ }) : ok(true);
  };
  return { env, 상태, 호출, fetchImpl, 보낸글: () => 호출.filter((c) => c.method === 'sendMessage') };
}

function 판(t, 더 = {}) {
  const w = 세상(t);
  const g = 판짜기(t);
  const 알림 = [];
  let 지금 = Date.now();
  const 옵 = (o = {}) => ({
    작업본: w.pc, env: g.env, fetchImpl: g.fetchImpl, 대상: `telegram:${나}`, 지금: () => 지금,
    알림: (글) => { 알림.push(글); return { ok: true }; },
    관련시험: () => { throw new Error('이 시험에서는 관련시험을 부르면 안 된다'); },
    올리기: () => { throw new Error('이 시험에서는 올리기를 부르면 안 된다'); },
    ...더, ...o,
  });
  return { w, g, 알림, 옵, 흐름: (ms) => { 지금 += ms; }, 지금: () => 지금 };
}

const 항목들 = (g) => (fs.existsSync(g.상태) ? Object.values(JSON읽(g.상태).items) : []);
function 상태로(g, id, status) {
  const s = JSON읽(g.상태);
  const it = Object.values(s.items).find((x) => x.refId === id);
  assert.ok(it, `${id} 승인 항목이 없다`);
  it.status = status; it.decidedAt = new Date().toISOString();
  fs.writeFileSync(g.상태, JSON.stringify(s));
  return it;
}
const 남은사본 = (w) => { try { return fs.readdirSync(path.join(w.방, '대기사본')); } catch { return []; } };
const 전용ref = (w) => git(w.pc, 'for-each-ref', 'refs/synk-auto-stage/');
/** 승인 뒤 관련시험 관문 — 끝까지 돌아 통과했다고 답하는 가짜(부른 횟수를 센다) */
const 통과시험 = (기록 = []) => (사본, 파일들) => { 기록.push({ 사본, 파일들 }); return { ok: true, 완주: true, 출력: '통과 — 1/1' }; };
/** 실제로 commit · push하는 가짜 올리기(바로올리기 대신) */
const 진짜올리기 = (기록) => (사본, 파일들, 메시지) => { 기록.push({ 파일들, 메시지 }); git(사본, 'add', '--', ...파일들); git(사본, 'commit', '-q', '-m', 메시지); git(사본, 'push', '-q', 'origin', 'HEAD:master'); return { ok: true }; };

async function 승인받음(p, 바꿈 = { 'src/b.js': 'const b = 1;\n' }, 상태 = 'approved', jobId = 'origin-build') {
  const x = 패치두기(p.w, jobId, 바꿈, { commitMessage: 'feat: 서버 반영 시험' });
  const r = await 처리.사전검증(p.옵());
  assert.deepEqual(r.사전검증, [{ id: x.id, 할일: '승인 요청' }], JSON.stringify(r));
  const it = 상태로(p.g, x.id, 상태);
  return { ...x, token: it.token };
}
const 내항목 = (p, token) => JSON읽(p.g.상태).items[token];
const 답장들 = (p) => p.g.보낸글().filter((c) => c.body.reply_to_message_id || c.body.reply_parameters);

function 받기옵션(w, 더 = {}) {
  return {
    작업본: w.pc, 집: path.join(w.d, 'home'), 로컬: path.join(w.d, 'local'), 읽기: () => ({ present: false }),
    알림: () => { throw new Error('실제 알림 금지'); }, 올리기: () => { throw new Error('실제 올리기 금지'); }, ...더,
  };
}

const 대기패치CLI = path.join(__dirname, '..', 'tools', '자동화서버', '대기패치처리.cjs');
const 충돌까닭 = (p, id) => JSON읽(path.join(p.w.충돌, id, '까닭.json'));

/** 시험 자리 표시를 뺀 바깥 환경 — 자식 CLI가 운영 판정 길을 그대로 밟게 */
const 바깥env = (더 = {}) => { const e = { ...process.env, ...더 }; delete e.NODE_TEST_CONTEXT; delete e.SYNK_TELEGRAM_ACTIONS_STATE; return { ...e, ...더 }; };

const 원격글 = (w, ref = 'master') => spawnSync('git', ['-C', w.origin, 'log', '-1', '--format=%B', ref], { encoding: 'utf8', env: git환경() }).stdout;
const 원격파일 = (w, rel) => spawnSync('git', ['-C', w.origin, 'show', `master:${rel}`], { encoding: 'utf8', env: git환경() }).stdout;
const 시도기록 = (p, id) => JSON읽(path.join(p.w.적용, `${id}.시도.json`));
/** 충돌/<id>로 간 패치를 사람이 대기로 되돌리고 같은 버튼을 다시 승인한 것처럼 만든다 */
function 다시승인(p, x) {
  fs.rmSync(x.dir, { recursive: true, force: true });
  fs.renameSync(path.join(p.w.충돌, x.id), x.dir);
  for (const f of ['까닭.json', '알림.json']) fs.rmSync(path.join(x.dir, f), { force: true });
  const s = JSON읽(p.g.상태);
  const it = s.items[x.token];
  it.status = 'approved'; delete it.execId; delete it.execStartedAt; delete it.result; delete it.closedAt;
  fs.writeFileSync(p.g.상태, JSON.stringify(s));
}
const 살아있나 = (pid) => {
  try { process.kill(pid, 0); } catch { return false; }
  try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; }
};
async function 끝나길(pid, ms = 5000) { const 끝 = Date.now() + ms; while (Date.now() < 끝) { if (!살아있나(pid)) return true; await new Promise((r) => setTimeout(r, 50)); } return !살아있나(pid); }

const 받기CLI = path.join(__dirname, '..', 'tools', '자동화서버', '받기.cjs');

module.exports = {
  test, assert, fs, path, 처리, 받기모듈, 나, 읽, JSON읽, write, git환경, git, 가짜휴대폰, 패치두기, 판,
  항목들, 남은사본, 전용ref, 통과시험, 진짜올리기, 승인받음, 내항목, 답장들, spawnSync, OS잠금, os, tmp, 세상, 판짜기,
  받기옵션, 충돌까닭, 액션, 토큰, sha, 대기패치CLI, 바깥env, 공용작업본, 원격파일, 시도기록, 끝나길, 원격글, 다시승인,
  index없이, 상태로, 받기CLI, 임시안인가, 운영토큰,
};
