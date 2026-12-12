// 자동화 서버의 15개 작업(bin/실행.mjs가 부른다. nightly-qa는 실행.mjs가 바로 잇는다). 작업마다 { status, code, detail, error }를 돌려준다.
// 돈이 드는 일(Claude)은 「할 일이 있나 → 이미 했나 → 대기 패치가 있나」를 AI 없이 먼저 본다.
// 시험은 맥락(c)의 run · runSync · sync · send · claude · 만들기 등을 바꿔 끼운다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import {
  HERE, 경로, 목록읽기, 꺼짐, 가리기, 가린끝, JSON읽기, 원자JSON, 원자복사, 잠그기, 무거운잠금, 상태기록, 상태들, 자식환경, 돌리기, git,
  리포맞추기, 임시워크트리만들기, 임시워크트리되돌리기, 임시워크트리지우기, 커밋있나, 대기패치있나, 작업대기패치있나, 대기패치빼기, 대기패치정리, 샌드박스실행준비, 못돈건너뜀, 서울날, 서울시, 서울자정, 서울요일,
} from './공통.mjs';
import { 클로드실행, 키폴더로 } from './클로드실행.mjs';
import { 패치내보내기, 패치검사, 변경수집, 경로검사, PATCH_POLICIES, 패치오류 } from './패치.mjs';
import { 메일훑기, 민감가리기, 링크가리기, 알린묶음읽기, 대기읽기, 대기쓰기, 대기최대, 초안알린묶음읽기, 초안대기읽기, 초안대기쓰기, 초안건열쇠, 초안부모열쇠, 초안대기최대, 초안알린묶음최대 } from '../bin/메일훑기.mjs';
import * as 지시 from './지시문.mjs';

const 분 = 60_000, 시간 = 3_600_000;

class 작업오류 extends Error { constructor(code, message = code) { super(message); this.code = code; } }

// ---------- 맥락 ----------

export function 맥락(deps = {}) {
  const env = deps.env || process.env;
  const p = deps.p || 경로(env);
  const c = {
    p, env, force: !!deps.force, now: deps.now || (() => Date.now()), node: deps.node || process.execPath,
    log: deps.log || ((s) => process.stdout.write(`${가리기(s)}\n`)),
    run: deps.run || 돌리기,
    runSync: deps.runSync || ((cmd, args, o) => { const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...o }); return { code: r.status ?? 127, stdout: r.stdout || '', stderr: r.stderr || String(r.error?.message || '') }; }),
    sync: deps.sync || (() => 리포맞추기(p)),
    claude: deps.claude || 클로드실행,
    sandbox: deps.sandbox || 샌드박스실행준비,
    selectTests: deps.selectTests || ((o) => { const file = 도구(p.repo, 'tools/관련시험.js'); return createRequire(file)(file).고르기({ ...o, 받기: false }); }),
    만들기: deps.만들기 || ((id) => 임시워크트리만들기(p, id, { now: c.now() })),
    지우기: deps.지우기 || ((dir) => 임시워크트리지우기(p, dir)),
    팁모듈: deps.팁모듈 || 팁모듈불러오기,
    importExpiry: deps.importExpiry || ((뿌리) => import(pathToFileURL(path.join(뿌리, 'tools', 'path자료만료.mjs')).href)),
    패치내보내기: deps.패치내보내기 || 패치내보내기,
    메일: deps.메일 || 메일훑기,
    sys: deps.sys || 기계상태,
    heavyWaitMs: deps.heavyWaitMs,
    // 원장 드레인은 앱 묶음의 도구만 쓴다(시험만 바꿔 끼운다, GA2)
    drainTool: deps.drainTool === undefined ? 원장드레인도구 : deps.drainTool,
    childEnv: (더할 = {}) => { const e = 자식환경({ LANG: 'C.UTF-8', TZ: 'Asia/Seoul', ...더할 }, env); delete e.CREDENTIALS_DIRECTORY; return e; },
    py: env.SYNK_TIP_PYTHON || '/opt/synk-auto/venv/bin/python',
  };
  c.send = deps.send || ((text) => 텔레그램보내기(c, text));
  return c;
}

function 자격(c, name) {
  if (!c.p.cred) throw new 작업오류('CREDENTIALS_DIRECTORY_MISSING', '자격 자리가 없다(systemd LoadCredential)');
  const file = path.join(c.p.cred, name);
  if (!fs.existsSync(file)) throw new 작업오류('CREDENTIAL_MISSING', `자격 파일이 없다: ${name}`);
  return file;
}

// 텔레그램 도구는 root만 고치는 앱 묶음의 것을 쓴다. 공용 리포 것은 synk-auto가 고칠 수 있어 다른 사용자가 실행하면 안 된다(CD3).
export const 텔레그램도구 = path.resolve(HERE, '../../lib/텔레그램보내기.js');

const 도구 = (뿌리, rel) => path.join(뿌리, ...rel.split('/'));

export function 결과로(r, extra = {}) {
  const ok = r.code === 0;
  return { status: ok ? 'ok' : 'failed', code: r.timedOut ? 'TIMEOUT' : ok ? null : `EXIT_${r.code}`, error: ok ? null : (가린끝(r.err, 300) || 가린끝(r.out, 300)), detail: { tail: 가린끝(r.out, 400), ...extra } };
}

/** 리포(또는 작업 사본)의 노드 도구 하나. 출력은 가려서 기록한다. */
async function 노드(c, 뿌리, rel, args, { env = {}, timeoutMs = 20 * 분 } = {}) {
  const r = await c.run(c.node, [도구(뿌리, rel), ...args], { env: c.childEnv(env), cwd: 뿌리, timeoutMs });
  c.log(`[${rel} ${args.slice(0, 2).join(' ')}] 끝 코드 ${r.code}${r.timedOut ? ' (시간 넘김)' : ''}\n${가린끝(r.out, 1200)}${r.err ? `\n${가린끝(r.err, 600)}` : ''}`);
  return r;
}

const JSON풀기 = (t) => { const s = String(t || ''); const i = s.indexOf('{'); if (i < 0) return null; try { return JSON.parse(s.slice(i, s.lastIndexOf('}') + 1)); } catch { return null; } };

/** 텔레그램 무음 한 통 → { ok, error }. 보내기 전에 비밀값을 가린다. */
export async function 텔레그램보내기(c, text) {
  const envFile = 자격(c, 'telegram.env');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-auto-tg-'));
  try {
    const file = path.join(dir, '글.txt');
    fs.writeFileSync(file, 가리기(text, 3800), { mode: 0o600 });
    const r = await c.run(c.node, [텔레그램도구, '--파일', file, '--무음'], { env: c.childEnv({ SYNK_TELEGRAM_ENV: envFile }), cwd: dir, timeoutMs: 90_000 });
    let j = null;
    try { j = JSON.parse(String(r.out).trim().split(/\r?\n/).pop()); } catch { /* 아래 */ }
    return r.code === 0 && j?.ok === true ? { ok: true } : { ok: false, error: 가린끝(j?.error || r.err, 200) || `EXIT_${r.code}` };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function 알리기(c, text) {
  try { return (await c.send(text)).ok === true; } catch (e) { c.log(`텔레그램을 보내지 못함(${가리기(e?.code || e?.message || '', 80)})`); return false; }
}

// ---------- 작업 사본 · 무거운 일 ----------

/** 격리 사본을 만들어 fn을 돌리고 늘 지운다. 사본의 최신 master에 반영된 대기 패치를 먼저 정리한다. */
async function 사본에서(c, id, fn) {
  const w = c.만들기(id);
  try {
    // 낡은 master로 일하면 이미 한 일을 다시 해 크레딧을 쓴다(GB13).
    if (w.warning === 'FETCH_FAILED') return { status: 'failed', code: 'FETCH_FAILED', error: '최신 origin/master를 받지 못해 작업을 건너뜀' };
    대기패치정리(c.p, { headSha: w.baseSha, repo: w.dir, now: c.now() });
    return await fn(w);
  } finally { c.지우기(w.dir); }
}

async function 무겁게(c, 기다림ms, fn) {
  const 풀기 = await 무거운잠금(c.p, { maxWaitMs: c.heavyWaitMs ?? 기다림ms });
  if (!풀기) return { status: 'skipped', code: 'HEAVY_BUSY', detail: { why: '다른 무거운 회차가 돌고 있음' } };
  try { return await fn(); } finally { 풀기(); }
}

/** 이 단위의 시한까지 남은 시간(뒤에 할 일의 몫을 뺀다). */
const 남은ms = (c, 여유분 = 4) => Math.max(0, (c.deadline || Date.now() + 40 * 분) - Date.now() - 여유분 * 분);
const 시한 = (c, 많아야분, 여유분 = 2) => Math.max(분, Math.min(많아야분 * 분, 남은ms(c, 여유분)));

const 읽기도구 = ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Bash(git diff:*)', 'Bash(git status:*)', 'Bash(git log:*)'];

async function 모델(c, w, { 뒤분 = 4, ...o }) {
  return c.claude({
    credFile: 자격(c, 'claude-keys.json'), stateDir: c.p.state, cwd: w.dir, baseEnv: c.env, timeoutMs: 남은ms(c, 뒤분),
    다시전: () => { if (!임시워크트리되돌리기(w.dir)) throw new 작업오류('WORKTREE_RESET'); }, ...o,
  });
}

/** 패치를 내고 알린다. 바꾼 것이 없으면 NO_CHANGES로 끝난다. */
async function 패치로(c, w, { jobId, targetKey, commitMessage, 제목, 요약, 더할 = {} }) {
  const r = c.패치내보내기(w.dir, { jobId, targetKey, baseSha: w.baseSha, commitMessage, exportsDir: c.p.exports, stateDir: c.p.state, now: c.now() });
  if (!r.ok) {
    await 알리기(c, `[${제목}] 바꾼 것이 없어요.\n${요약}`);
    return { status: 'ok', code: 'NO_CHANGES', detail: 더할 };
  }
  const 길 = PATCH_POLICIES[jobId].mode === 'auto-doc' ? 'PC가 켜지면 저절로 올라가요.' : `PC에서 검토해 주세요: node tools/자동화서버/받기.cjs --패치보기 ${r.patchId}`;
  const sent = await 알리기(c, `[${제목}] 파일 ${r.manifest.files.length}개를 바꿨어요. ${길}\n${요약}`);
  return { status: 'ok', code: 'PATCH_EXPORTED', detail: { ...더할, patchId: r.patchId, files: r.manifest.files.length, sent } };
}

const 대기중 = (c, jobId, key) => {
  const e = 대기패치있나(c.p, jobId, key, c.now());
  return e ? { status: 'skipped', code: 'PENDING_PATCH_EXISTS', detail: { patchId: e.patchId } } : null;
};
/** 날짜 열쇠 작업: 어느 날 것이든 아직 반영되지 않은 패치가 있으면 멈춘다. 쌓인 패치끼리 같은 줄을 고쳐 부딪치기 때문이다(CB3). */
const 작업대기중 = (c, jobId) => {
  const e = 작업대기패치있나(c.p, jobId, c.now());
  return e ? { status: 'skipped', code: 'PENDING_PATCH_EXISTS', detail: { patchId: e.patchId } } : null;
};
const 요약글 = (v) => 가리기(String(v || '').trim(), 2400);

/**
 * 모델이 고친 코드를 node로 돌린다. Linux 서버에서는 네트워크도 자격도 보이지 않는 bwrap 안에서만 돈다(GB1 · CB1).
 * .git은 읽기 전용으로 묶는다: 시험이 git 설정을 바꿔 두면 뒤에 밖에서 도는 git이 그 명령을 실행하기 때문이다.
 */
async function 가둔노드(c, 방, args, timeoutMs, { env = {}, rwBinds = [] } = {}) {
  const s = c.sandbox(c.node, args, {
    cwd: 방, net: false, rwBinds, roBinds: [path.join(방, '.git')], root: c.p.root, etc: c.p.etc,
    require: process.platform === 'linux' && !!c.env?.CREDENTIALS_DIRECTORY,
  });
  return c.run(s.cmd, s.args, { env: c.childEnv(env), cwd: 방, timeoutMs });
}
const 시험판정 = (r) => (r.code === 0 && !r.timedOut ? null : { status: 'failed', code: r.timedOut ? 'TIMEOUT' : 'TEST_FAILED', error: 가린끝(r.out, 300) || 가린끝(r.err, 300) });

/** 작업 사본의 바뀐 파일과 그 내용의 지문. 시험이 원본을 건드렸는지 견준다(GD9). */
function 사본지문(dir) {
  const r = git(dir, ['status', '--porcelain=v1', '-z', '-uall', '--no-renames']);
  if (r.code !== 0) throw new 작업오류('GIT_STATUS', '작업 사본의 바뀐 파일을 읽지 못했다');
  return JSON.stringify(r.out.split('\0').filter(Boolean).sort().map((row) => {
    const f = path.join(dir, ...row.slice(3).split('/'));
    let st = null;
    try { st = fs.lstatSync(f); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return [row, !st ? '없음' : st.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : st.isSymbolicLink() ? fs.readlinkSync(f) : '파일 아님'];
  }));
}

/**
 * 시험은 작업 사본의 복제에서만 돌린다(GD9). 시험이 파일을 써도 내보낼 원본은 한 바이트도 바뀌지 않는다.
 * 복제는 늘 지우고, 그래도 원본이 달라졌으면 TEST_MUTATED로 막는다.
 */
async function 시험사본에서(c, w, fn) {
  const before = 사본지문(w.dir);
  const testDir = path.join(c.p.work, `test-${path.basename(w.dir)}-${crypto.randomBytes(4).toString('hex')}`);
  let 실패;
  try {
    fs.cpSync(w.dir, testDir, { recursive: true, verbatimSymlinks: true });
    실패 = await fn(testDir);
  } finally { fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  if (사본지문(w.dir) !== before) return { status: 'failed', code: 'TEST_MUTATED', error: '시험이 내보낼 작업 사본을 바꿨다' };
  return 실패;
}

/** 사본 안의 시험 파일들을 돌린다. 하나도 없으면 실패다(시험 없이 통과시키지 않는다). */
async function 시험(c, w, 꼴) {
  let names = [];
  try { names = fs.readdirSync(path.join(w.dir, 'tests')).filter((n) => 꼴.test(n)).sort(); } catch { /* 아래 */ }
  if (!names.length) return { status: 'failed', code: 'TESTS_MISSING', error: '돌릴 시험이 없다' };
  return 시험사본에서(c, w, async (방) => 시험판정(await 가둔노드(c, 방, ['--test', ...names.map((n) => path.join('tests', n))], 시한(c, 12))));
}

/**
 * 바꾼 파일과 이어진 시험을 골라 돌린다. 고르는 도구는 모델이 고칠 수 없는 공용 리포 것만 쓴다(GB7).
 * 이어진 시험이 하나도 없으면 바꾼 JS 파일의 문법이라도 본다.
 */
async function 관련시험(c, w, 파일들) {
  let 고름;
  try {
    고름 = await c.selectTests({ root: w.dir, 바뀐: 파일들 });
    if (!고름 || !Array.isArray(고름.시험) || 고름.시험.some((t) => typeof t !== 'string' || !t || t.startsWith('-'))) throw new Error('고른 시험의 꼴이 틀리다');
  } catch (e) { return { status: 'failed', code: 'TEST_SELECT_FAILED', error: 가리기(e?.message || e, 200) }; }
  if (고름.시험.length) return 시험사본에서(c, w, async (방) => 시험판정(await 가둔노드(c, 방, ['--test', ...고름.시험], 시한(c, 20))));
  const 문법 = 고름.기록전용 ? [] : 파일들.filter((x) => /\.[cm]?js$/.test(x));
  if (!문법.length) return null;
  return 시험사본에서(c, w, async (방) => {
    for (const f of 문법) {
      const 실패 = 시험판정(await 가둔노드(c, 방, ['--check', f], 분));
      if (실패) return 실패;
    }
    return null;
  });
}

// ---------- 팁 ----------

const 팁환경 = (c) => ({
  SYNK_TIP_LEDGER_CONFIG: 자격(c, 'tip-ledger.json'),
  SYNK_TIP_LEDGER_STATUS_FILE: 자격(c, 'tip-ledger-status.json'),
  SYNK_WORKSPACE_CREDENTIAL_FILE: 자격(c, 'workspace.json'),
  SYNK_TIP_CACHE: path.join(c.p.data, 'tip-cache'),
  SYNK_TIP_SYNC_STATE: path.join(c.p.data, 'tip-sync-state'),
  SYNK_TIP_PYTHON: c.py,
  SYNK_PYTHON_BIN: c.py,
  SYNK_YTDLP_BIN: '/opt/synk-auto/venv/bin/yt-dlp',
  SYNK_WHISPER_BIN: '/opt/synk-auto/venv/bin/whisper-ctranslate2',
  SYNK_WHISPER_MODELS: 'small',
  SYNK_TIP_TRIGGER_FILE: path.join(c.p.state, 'tip-judge.trigger'),
});

async function tipSync(c) {
  const sync = c.sync();
  const env = 팁환경(c);
  return 무겁게(c, 6 * 분, async () => 결과로(await 노드(c, c.p.repo, 'tools/팁장부동기.js', ['--실행'], { env, timeoutMs: 시한(c, 15, 1) }), { repo: sync.head || null, syncWarning: sync.warning || null }));
}

function 팁모듈불러오기(뿌리, env) {
  Object.assign(process.env, env); // 모듈이 불릴 때 환경변수를 읽는다(이 프로세스는 이 작업 하나만 한다).
  const file = 도구(뿌리, 'tools/크레딧작업/팁적용안.js');
  return createRequire(file)(file);
}

const 팁이어받기 = (c) => path.join(c.p.state, 'tip-judge-review.json');
const 카드README = 'docs/참고카드/README.md';

/** 카드 검증 → 패치 원자 저장. 여기서 던지면 시트에는 한 줄도 적히지 않는다(GA7 · CA2). */
function 카드내보내기(c, w, ctx, 카드들, targetKey) {
  // 목록 도구가 다시 쓴 README는 카드가 아니다. 바탕 판으로 되돌린다.
  if (git(w.dir, ['cat-file', '-e', `${w.baseSha}:${카드README}`]).code === 0 && git(w.dir, ['checkout', '-q', w.baseSha, '--', 카드README]).code !== 0) throw new 작업오류('README_RESTORE');
  for (const k of 카드들) 경로검사('tip-judge', k);
  const 새것 = 변경수집(w.dir, 'tip-judge').map((x) => x.path);
  // 이번 답에 쓰이지 않은 새 카드는 내보내지 않는다.
  for (const f of 새것) if (!카드들.includes(f)) fs.rmSync(path.join(w.dir, ...f.split('/')));
  const 표 = ctx.실행(c.node, ['tools/참고카드_목록.js', '--json']);
  let 목록;
  try { 목록 = JSON.parse(표.stdout); } catch { throw new 작업오류('CARD_LIST', '카드 목록을 읽지 못했다'); }
  const 이름들 = new Set(카드들.map((k) => path.posix.basename(k)));
  const 틀린 = 목록.filter((x) => x.오류 && 이름들.has(x.파일));
  if (틀린.length) throw new 작업오류('CARD_INVALID', `머리 정보가 틀린 카드 ${틀린.length}장`);
  if (!새것.some((f) => 카드들.includes(f))) return { ok: true, patchId: null }; // 이미 master에 있는 카드만 가리킨다
  const r = c.패치내보내기(w.dir, { jobId: 'tip-judge', targetKey, baseSha: w.baseSha, commitMessage: `docs(참고카드): 서버 판단 카드 ${카드들.length}장`, exportsDir: c.p.exports, stateDir: c.p.state, now: c.now() });
  if (!r.ok) throw new 작업오류('CARD_EXPORT', r.code);
  return r;
}

/** 이 열쇠로 이미 나간 카드 패치의 번호(대기 장부 → 내보낸 폴더 차례로 찾는다). 없으면 null. */
function 나간카드패치(c, 이어) {
  const 방 = path.join(c.p.exports, 'patches');
  const 맞나 = (id) => { const m = JSON읽기(path.join(방, id, 'manifest.json'), null); return m?.jobId === 'tip-judge' && m.targetKey === 이어.targetKey && m.patchId === id; };
  const e = 대기패치있나(c.p, 'tip-judge', 이어.targetKey, c.now());
  if (e && 맞나(e.patchId)) return e.patchId;
  // 대기 장부에만 적고 파일을 못 낸 채 끊겼다. 이 작업은 하나만 도니 바로 치우고 새로 판단한다.
  if (e) 대기패치빼기(c.p, e.patchId);
  let ids = [];
  try { ids = fs.readdirSync(방).filter((x) => /^tip-judge-\d{14}-[0-9a-f]{8}$/.test(x)).sort().reverse(); } catch { /* 없음 */ }
  return ids.find((id) => 맞나(id) && Date.parse(JSON읽기(path.join(방, id, 'manifest.json'), {}).createdAt) >= Date.parse(이어.at)) || null;
}

/** 이어받기 표시를 읽는다. 내보내는 중에 끊겼으면(exporting) 나간 패치를 찾아 잇고, 없으면 표시를 지워 새로 판단하게 한다(GB5). */
function 이어받기(c) {
  const v = JSON읽기(팁이어받기(c), null);
  if (!v || v.stage !== 'exporting') return v;
  const patchId = 나간카드패치(c, v);
  if (!patchId) { fs.rmSync(팁이어받기(c), { force: true }); return null; }
  const next = { ...v, stage: 'exported', patchId };
  원자JSON(팁이어받기(c), next, 0o600);
  return next;
}

async function tipJudge(c) {
  const env = 팁환경(c);
  const 이어 = 이어받기(c);
  if (!이어) {
    const r = await c.run(c.py, [도구(c.p.repo, 'tools/팁수집/ledger.py'), 'pending'], { env: c.childEnv(env), cwd: c.p.repo, timeoutMs: 3 * 분 });
    const j = r.code === 0 ? JSON풀기(r.out) : null;
    if (!j || !Array.isArray(j.rows)) return { status: 'failed', code: 'LEDGER_PENDING', error: 가린끝(r.err, 200) || '장부를 읽지 못했다' };
    if (!j.rows.length) return { status: 'skipped', code: 'NO_PENDING' };
  }
  자격(c, 'claude-keys.json');
  return 사본에서(c, 'tip-judge', async (w) => {
    const modEnv = { ...env, SYNK_TIP_NO_COMMIT: '1', SYNK_TIP_EXPORT_BEFORE_REVIEW: '1' };
    const mod = c.팁모듈(w.dir, modEnv);
    const 알림들 = [];
    const ctx = {
      루트: w.dir, 방: path.join(c.p.state, 'tip-judge'), 지금: new Date(c.now()), 경로: '크레딧',
      실행: (cmd, args = [], o = {}) => c.runSync(cmd, args, { cwd: w.dir, timeout: 10 * 분, env: c.childEnv(modEnv), ...o }),
      알림: (t) => { 알림들.push(t); return { code: 0 }; },
    };
    const 사후 = async (글, 자료, 내보내기) => {
      const r = await mod.사후({ 글, 비용: 0, 오류: false }, 자료, { ...ctx, 패치내보내기: 내보내기 });
      const 못적음 = (r.문제 || []).some((x) => /장부 기록 실패/.test(x));
      // 시트에 다 적었을 때만 이어받기 표시를 지운다.
      if (!못적음) fs.rmSync(팁이어받기(c), { force: true });
      let sent = true;
      for (const t of 알림들) sent = (await 알리기(c, t)) && sent;
      return { status: 못적음 ? 'failed' : 'ok', code: 못적음 ? 'LEDGER_WRITE' : null, detail: { recorded: r.기록 ?? 0, judged: r.판단 || [], sent, problems: (r.문제 || []).length } };
    };

    // 카드 패치는 나갔는데 시트 기록 전에 멈춘 회차: 모델을 다시 부르지 않고 기록만 잇는다.
    if (이어) {
      const 방 = path.join(c.p.exports, 'patches', String(이어.patchId || ''));
      const manifest = JSON읽기(path.join(방, 'manifest.json'), null);
      let buf = null;
      try { buf = fs.readFileSync(path.join(방, 'patch.diff')); } catch { /* 아래 */ }
      const 카드만 = 이어.stage === 'exported' && 이어.patchId === null; // 이미 master에 있던 카드만 가리킨 답
      if (!카드만 && (!manifest || !buf || manifest.patchId !== 이어.patchId || manifest.jobId !== 'tip-judge' || !패치검사(manifest, buf).ok)) {
        fs.rmSync(팁이어받기(c), { force: true });
        return { status: 'failed', code: 'RESUME_PATCH_MISSING', error: '이어 적을 카드 패치가 없다(다음 회차에 다시 판단)' };
      }
      // 일부 카드만 master에 들어갔으면 빠진 카드만 얹는다(GB6).
      const 빠진 = 카드만 ? [] : manifest.files.filter((f) => !fs.existsSync(path.join(w.dir, ...f.split('/'))));
      if (빠진.length) {
        const a = git(w.dir, ['apply', '--whitespace=nowarn', ...빠진.map((f) => `--include=${f}`), '-'], { input: buf });
        if (a.code !== 0) return { status: 'failed', code: 'RESUME_APPLY', error: 가린끝(a.err, 200) };
      }
      return 사후(이어.글, 이어.자료, async () => ({ ok: true }));
    }

    const 자료 = await mod.사전확인(ctx);
    if (!자료?.할일) return { status: 'skipped', code: /쓸 줄 없음/.test(자료?.이유 || '') ? 'NO_PENDING' : 'WAITING', detail: { why: 가리기(자료?.이유 || '', 160) } };
    const ids = 자료.줄.map((x) => `${x.row}:${x.게시물ID}`).sort().join(',');
    const targetKey = `tips-${crypto.createHash('sha256').update(ids).digest('hex').slice(0, 24)}`;
    const 있음 = 대기중(c, 'tip-judge', targetKey);
    if (있음) return 있음;
    return 무겁게(c, 15 * 분, async () => {
      let perm = {};
      try { const a = mod.인자({ 크레딧: true }); perm = JSON.parse(a[a.indexOf('--settings') + 1]).permissions || {}; } catch { perm = {}; }
      const 그림자리 = path.join(w.dir, '.tmp', 'tip-frames');
      fs.mkdirSync(그림자리, { recursive: true });
      const r = await 모델(c, w, {
        용도: 'tip-judge', 입력: `${mod.지시문(자료, ctx)}\n\n# 이 서버에서만\n팁 캐시 폴더는 읽기만 된다. 장면을 더 뽑을 때는 ${그림자리}에 두고 거기서 본다.\n`, allow: perm.allow || [...읽기도구, 'Edit(docs/참고카드/카드/**)'], deny: perm.deny || [], effort: mod.노력 || 'high', 비용상한USD: mod.비용상한USD || 15,
        읽기추가폴더: [env.SYNK_TIP_CACHE, path.join(w.dir, 'tools', '팁수집')].filter((d) => fs.existsSync(d)), 뒤분: 8,
      });
      return 사후(r.글, 자료, async ({ 카드 }) => {
        // 먼저 「내보내는 중」을 적고, 내보낸 뒤 번호를 적는다. 어느 사이에 끊겨도 다음 회차가 시트 기록을 잇는다(GB5).
        const 표시 = { targetKey, at: new Date(c.now()).toISOString(), 글: r.글, 자료: { 줄: 자료.줄, 받기그림: null }, 카드 };
        원자JSON(팁이어받기(c), { stage: 'exporting', ...표시 }, 0o600);
        let e;
        try { e = 카드내보내기(c, w, ctx, 카드, targetKey); } catch (err) {
          if (!나간카드패치(c, 표시)) fs.rmSync(팁이어받기(c), { force: true });
          throw err;
        }
        원자JSON(팁이어받기(c), { stage: 'exported', patchId: e.patchId, ...표시 }, 0o600);
        return { ok: true, patchId: e.patchId };
      });
    });
  });
}

// ---------- 디자인 참고 ----------

const 디자인간격ms = 70 * 시간; // 3일에서 시작이 조금 늦어질 여유 2시간을 뺀다
const 디자인주기 = (c) => path.join(c.p.state, 'design-ref-cadence.json');

/** 타이머는 매일 깨우고, 마지막 성공 뒤 3일이 지났을 때만 돈다. 달이 바뀌어도 간격이 그대로다(GB12). */
async function designRef(c) {
  const 시작 = c.now();
  const 지난 = JSON읽기(디자인주기(c), {}) || {};
  if (!c.force && Number.isFinite(지난.lastOkMs) && 지난.lastOkMs <= 시작 && 시작 - 지난.lastOkMs < 디자인간격ms) return { status: 'skipped', code: 'CADENCE_SKIP', detail: { lastOkDate: 지난.lastOkDate || null } };
  const sync = c.sync();
  const cred = 자격(c, 'workspace.json');
  const 오늘 = 서울날(c.now());
  return 무겁게(c, 8 * 분, async () => {
    const r = await 노드(c, c.p.repo, 'tools/수집/디자인참고.js', ['전부', '--보관함', path.join(c.p.data, 'design'), '--날짜', 오늘], {
      env: { PLAYWRIGHT_BROWSERS_PATH: '/opt/synk-auto/playwright', NODE_PATH: '/opt/synk-auto/cli/node_modules', SYNK_WORKSPACE_CREDENTIAL_FILE: cred, SYNK_DESIGN_REVIEWERS: 'none' }, timeoutMs: 시한(c, 28),
    });
    const a = 결과로(r, { exported: 디자인내보내기(c, 오늘), repo: sync.head || null, syncWarning: sync.warning || null });
    const 끝 = JSON풀기(String(r.out).trim().split(/\r?\n/).pop());
    // 도구는 워크스페이스에 못 올려도 0으로 끝난다. 성공으로 적지 않는다.
    if (a.status === 'ok' && /^못 올림/.test(끝?.올림 || '')) return { ...a, status: 'failed', code: 'UPLOAD_FAILED', error: 가리기(끝.올림, 200) };
    if (a.status === 'ok') 원자JSON(디자인주기(c), { lastOkDate: 오늘, lastOkMs: 시작 }, 0o660);
    return a;
  });
}

/** exports/design/<날짜>/에 내보낸다. PC는 두 겹까지만 읽으므로 shots/<이름>.jpg는 shot__<이름>.jpg로 편다 → 낸 수. */
export function 디자인내보내기(c, 날) {
  const src = path.join(c.p.data, 'design', 날), dest = path.join(c.p.exports, 'design', 날);
  let n = 0;
  for (const f of ['모음.json', '실측.json', '판.json']) if (원자복사(path.join(src, f), path.join(dest, f), 0o640)) n += 1;
  let shots = [];
  try { shots = fs.readdirSync(path.join(src, 'shots')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const f of shots.filter((x) => /^[A-Za-z0-9가-힣_-][A-Za-z0-9가-힣_.-]{0,119}\.jpg$/.test(x))) if (원자복사(path.join(src, 'shots', f), path.join(dest, `shot__${f}`), 0o640)) n += 1;
  return n;
}

// ---------- 시스템 건강 ----------

async function rsiHealth(c) {
  const 오늘 = 서울날(c.now());
  const 방 = path.join(c.p.data, 'rsi');
  const 토큰 = 자격(c, 'rsi-upload-token.json');
  return 사본에서(c, 'rsi-health', async (w) => {
    const 스냅 = path.join(방, 'snapshots', `${오늘}.json`);
    const r1 = await 노드(c, w.dir, 'tools/시스템건강.js', ['--저장소', w.dir, '--공용', w.dir, '--기준날', 오늘, '--저장', 스냅], { env: { SYNK_RSI_DIR: 방 }, timeoutMs: 시한(c, 10) });
    if (r1.code !== 0 || !fs.existsSync(스냅)) return { ...결과로(r1), status: 'failed', code: r1.code === 0 ? 'SNAPSHOT_MISSING' : `EXIT_${r1.code}` };
    const r2 = await 노드(c, w.dir, 'tools/크레딧작업/자기개선동기.js', ['--실행', '--조용히', '--rsi방', 방], { env: { SYNK_RSI_DIR: 방, SYNK_RSI_UPLOAD_TOKEN_FILE: 토큰 }, timeoutMs: 시한(c, 5) });
    let n = 0;
    const 전체날짜파일들 = fs.readdirSync(path.join(방, 'snapshots')).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    const 파일들 = 전체날짜파일들.slice(-14);
    for (const f of 파일들) if (원자복사(path.join(방, 'snapshots', f), path.join(c.p.exports, 'rsi', f), 0o640)) n += 1;
    // 순수 POSIX 공유 칸(2750 synk-auto-agent:synk-auto-shared): 날짜 스냅샷만 복사해 origin-autonomy(synk-auto)가 읽는다.
    // workspace-decisions.json 같은 다른 파일은 절대 두지 않는다. 칸이 링크면 쓰지 않고, 오늘을 포함한 달력 14일 창 밖 옛 스냅샷은 지운다(GA1).
    // 공유 칸의 링크 · I/O 오류(EIO · EACCES …)는 sharedError로만 남기고 아래 내보내기를 멈추지 않는다(GA2).
    const 공유방 = path.join(c.p.data, 'rsi-snapshots');
    const 시작날 = 서울날(c.now() - 13 * 86400_000);
    const 공유파일들 = 전체날짜파일들.filter((f) => { const 날짜 = f.slice(0, 10); return 날짜 >= 시작날 && 날짜 <= 오늘; });
    let 공유 = 0, 공유오류 = null;
    try {
      if (링크없는폴더(c.p.data, 공유방) === 'ok') {
        for (const f of 공유파일들) if (원자복사(path.join(방, 'snapshots', f), path.join(공유방, f), 0o640)) 공유 += 1;
        for (const old of 보통파일들(공유방, (x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) if (!공유파일들.includes(old)) fs.rmSync(path.join(공유방, old), { force: true });
      } else 공유오류 = 'SHARED_DIR_MISSING';
    } catch (e) {
      공유오류 = e instanceof 링크오류 ? e.code : (e?.code || 'SHARED_IO_ERROR');
      c.log(`[rsi-health] 공유 칸 건너뜀(${공유오류})`);
    }
    if (원자복사(path.join(방, 'workspace-decisions.json'), path.join(c.p.exports, 'rsi', 'workspace-decisions.json'), 0o640)) n += 1;
    const 올림 = 결과로(r2);
    const detail = { exported: n, shared: 공유, ...(공유오류 ? { sharedError: 공유오류 } : {}), upload: 올림.code || 'ok' };
    if (올림.status === 'failed') return { status: 'failed', code: `UPLOAD_${올림.code}`, error: 올림.error, detail };
    // 문서 정리는 수 · 일요일(또는 --강제)에만 한다.
    if (!c.force && ![0, 3].includes(서울요일(c.now()))) return { status: 'ok', code: null, detail };
    const key = `doc-diet-${오늘}`;
    const 있음 = 작업대기중(c, 'rsi-health');
    if (있음) return { ...있음, detail: { ...detail, ...있음.detail } };
    const 스냅값 = JSON읽기(스냅, {}) || {};
    return 무겁게(c, 8 * 분, async () => {
      const m = await 모델(c, w, {
        용도: 'rsi-health', 입력: 지시.문서정리({ 오늘, 후보: 가리기(JSON.stringify(스냅값.후보 || 스냅값.지침 || {}, null, 1), 8000) }),
        allow: ['Read', 'Glob', 'Grep', 'Edit(docs/**)', 'Bash(git diff:*)'], 비용상한USD: 8, 뒤분: 14,
      });
      const 바뀐 = 변경수집(w.dir, 'rsi-health').map((x) => x.path);
      const 실패 = 바뀐.length ? await 관련시험(c, w, 바뀐) : null;
      if (실패) { await 알리기(c, '[시스템 건강] 문서 정리를 했지만 시험이 통과하지 않아 내보내지 않았어요.'); return { ...실패, detail }; }
      return 패치로(c, w, { jobId: 'rsi-health', targetKey: key, commitMessage: `docs: 근거 있는 문서 정리 ${오늘}`, 제목: '시스템 건강 · 문서 정리', 요약: 요약글(m.글), 더할: detail });
    });
  });
}

// ---------- 서울 하루 ----------

async function seoulDay(c) {
  const m = await c.importExpiry(c.p.repo);
  const 지금 = new Date(c.now());
  const 오늘 = m.오늘KST(지금);
  const 잰 = await m.만료확인({ 뿌리들: [c.p.repo], 오늘, 지금: +지금 });
  const detail = { checked: 잰.확인일, left: 잰.남은날, basis: 잰.기준 };
  // 만료되는 것은 공개본이다. 공개본을 못 읽은 날에 모델을 깨우면 출처도 못 열어 크레딧만 쓴다.
  // 이때의 남은 날은 저장소 기준이라 믿을 수 없으므로 NOT_DUE보다 먼저 본다(GD12).
  if (잰.기준 !== '공개본') return { status: 'failed', code: 'PUBLIC_UNREADABLE', error: 가리기(잰.공개본?.오류 || '공개본을 읽지 못했다', 160), detail };
  if (!잰.깨울까 && !c.force) return { status: 'skipped', code: 'NOT_DUE', detail };
  return 사본에서(c, 'seoul-day', async (w) => {
    let 새확인일 = 잰.저장소확인일;
    try { if (m.저장소자료) 새확인일 = m.저장소자료(w.dir).확인일 || 새확인일; } catch { /* 위 값 */ }
    if (새확인일 && 새확인일 > 잰.확인일 && !c.force) return { status: 'skipped', code: 'WAITING_PUBLISH', detail: { ...detail, repo: 새확인일 } };
    const key = `recheck-${잰.확인일}`;
    const 있음 = 대기중(c, 'seoul-day', key);
    if (있음) return 있음;
    return 무겁게(c, 10 * 분, async () => {
      let 지난폴더 = null;
      try { 지난폴더 = fs.readdirSync(path.join(w.dir, 'experiences', 'path-travel', 'qa')).filter((x) => /^recheck-\d{8}$/.test(x)).sort().at(-1) || null; } catch { /* 없음 */ }
      const r = await 모델(c, w, {
        용도: 'seoul-day', 입력: 지시.서울하루({ ...잰, 오늘, 지난폴더 }),
        allow: [...읽기도구, 'Edit(experiences/path-travel/**)', 'Edit(experiences/path-app/**)'], 비용상한USD: 40, 뒤분: 16,
      });
      const 실패 = await 시험(c, w, /^path-travel-.*\.test\.mjs$/);
      if (실패) { await 알리기(c, `[서울 하루] 자료를 고쳤지만 시험이 통과하지 않아 내보내지 않았어요(남은 날 ${잰.남은날}일).`); return { ...실패, detail }; }
      return 패치로(c, w, { jobId: 'seoul-day', targetKey: key, commitMessage: `PATH 서울 하루 장소 자료 재확인 ${오늘}`, 제목: `서울 하루 · 남은 날 ${잰.남은날}일`, 요약: 요약글(r.글), 더할: detail });
    });
  });
}

// ---------- 오리진 ----------

const 판환경 = (w) => ({ SYNK_ORIGIN_BOARD_DIR: path.join(w.dir, 'docs', '오리진', '판') });
const 판도구 = (...이름들) => 이름들.map((n) => `Bash(node tools/오리진판.js ${n}:*)`);

async function originPlan(c) {
  const 오늘 = 서울날(c.now());
  return 사본에서(c, 'origin-plan', async (w) => {
    if (!c.force && 커밋있나(w.dir, /^오리진 기획/, 서울자정(c.now()))) return { status: 'skipped', code: 'ALREADY_DONE' };
    const 있음 = 작업대기중(c, 'origin-plan');
    if (있음) return 있음;
    return 무겁게(c, 20 * 분, async () => {
      const r = await 모델(c, w, {
        용도: 'origin-plan', 입력: 지시.기획({ 오늘 }), allow: [...읽기도구, 'Edit(docs/오리진/판/**)', 'Edit(docs/오리진/수집함/**)', ...판도구('보기', '다음', '새로', '적기', '점검', '숫자')],
        비용상한USD: 20, env: 판환경(w), 뒤분: 7,
      });
      const t = await 노드(c, w.dir, 'tools/오리진판.js', ['점검'], { env: 판환경(w), timeoutMs: 시한(c, 3) });
      if (t.code !== 0) { await 알리기(c, '[오리진 기획] 장이 점검을 통과하지 않아 내보내지 않았어요.'); return { status: 'failed', code: 'BOARD_CHECK', error: 가린끝(t.out || t.err, 300) }; }
      return 패치로(c, w, { jobId: 'origin-plan', targetKey: 오늘, commitMessage: `오리진 기획 ${오늘}: 서버 회차`, 제목: '오리진 기획', 요약: 요약글(r.글) });
    });
  });
}

/** 작업 장부 「한눈에」 표에 오늘 총괄 줄(| 12-04 | 총괄 |)이 있나. 다른 회차가 같은 날 쓴 줄은 세지 않는다. */
export function 장부오늘줄(글, 오늘) {
  return new RegExp(`^\\|\\s*(?:${오늘}|${오늘.slice(5)})[^|\\n]*\\|[^|\\n]*총괄`, 'm').test(String(글 || ''));
}

/** 「| 12-04 | 총괄 |」 같은 날짜 행의 날짜와 구분 칸마다 몇 줄 있나. */
const 장부행들 = (글) => {
  const 수 = new Map();
  for (const l of String(글 || '').split(/\r?\n/)) {
    const m = /^\|\s*((?:\d{4}-)?\d{2}-\d{2})\b[^|]*\|\s*([^|]*?)\s*(?:\||$)/.exec(l);
    if (m) { const k = `${m[1]}|${m[2]}`; 수.set(k, (수.get(k) || 0) + 1); }
  }
  return 수;
};
/** 옛 장부의 날짜 행이 새 장부에 모두 남아 있나 → 사라진 행 열쇠들(GD8). */
export function 사라진장부행(옛글, 새글) {
  const 새 = 장부행들(새글);
  return [...장부행들(옛글)].filter(([k, n]) => (새.get(k) || 0) < n).map(([k]) => k);
}

async function originChief(c) {
  const 오늘 = 서울날(c.now());
  return 사본에서(c, 'origin-chief', async (w) => {
    let 장부 = '';
    try { 장부 = fs.readFileSync(path.join(w.dir, 'docs', '오리진', '작업장부.md'), 'utf8'); } catch { /* 새 장부 */ }
    if (!c.force && (장부오늘줄(장부, 오늘) || 커밋있나(w.dir, /^오리진 총괄/, 서울자정(c.now())))) return { status: 'skipped', code: 'ALREADY_DONE' };
    const 있음 = 작업대기중(c, 'origin-chief');
    if (있음) return 있음;
    return 무겁게(c, 12 * 분, async () => {
      const r = await 모델(c, w, { 용도: 'origin-chief', 입력: 지시.총괄({ 오늘 }), allow: [...읽기도구, 'Edit(docs/오리진/작업장부.md)', ...판도구('보기', '다음', '숫자')], 비용상한USD: 12, env: 판환경(w) });
      const 장부길 = 'docs/오리진/작업장부.md';
      if (git(w.dir, ['cat-file', '-e', `${w.baseSha}:${장부길}`]).code === 0) {
        const 옛 = git(w.dir, ['cat-file', 'blob', `${w.baseSha}:${장부길}`]);
        if (옛.code !== 0) return { status: 'failed', code: 'LEDGER_UNREADABLE', error: 가린끝(옛.err, 200) };
        let 새 = '';
        try { 새 = fs.readFileSync(도구(w.dir, 장부길), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        const 빠짐 = 사라진장부행(옛.out, 새);
        if (빠짐.length) {
          await 알리기(c, '[오리진 총괄] 작업 장부의 옛 줄이 사라져 내보내지 않았어요.');
          return { status: 'failed', code: 'LEDGER_HISTORY_DROPPED', error: '작업 장부 기존 행이 사라져 내보내지 않음', detail: { dropped: 빠짐.length } };
        }
      }
      return 패치로(c, w, { jobId: 'origin-chief', targetKey: 오늘, commitMessage: `오리진 총괄 ${오늘}: 서버 회차`, 제목: '오리진 총괄', 요약: 요약글(r.글) });
    });
  });
}

const 구현시도 = (c) => path.join(c.p.state, 'build-attempts.json');
const 쿨다운ms = 7 * 24 * 시간, 쿨다운횟수 = 2;
// 장 자체 때문에 생기는 실패만 센다. 키가 떨어졌거나 서버가 바쁜 것은 장의 탓이 아니다.
const 장탓 = new Set(['TEST_FAILED', 'NO_CHANGES', 'TIMEOUT', 'BUDGET_EXCEEDED']);

function 시도적기(c, id, code) {
  const all = JSON읽기(구현시도(c), {}) || {};
  if (code === null) { if (!Object.hasOwn(all, id)) return; delete all[id]; } else {
    const 옛 = Object.hasOwn(all, id) && c.now() - all[id].lastAt < 쿨다운ms ? all[id].count : 0;
    all[id] = { count: 옛 + 1, lastAt: c.now(), lastCode: code };
  }
  원자JSON(구현시도(c), all, 0o660);
}

async function originBuild(c) {
  return 사본에서(c, 'origin-build', async (w) => {
    const n = await 노드(c, w.dir, 'tools/오리진판.js', ['다음', '--수', '5', '--json'], { env: 판환경(w), timeoutMs: 2 * 분 });
    const j = n.code === 0 ? JSON풀기(n.out) : null;
    if (!j || !Array.isArray(j.장)) return { status: 'failed', code: 'BOARD_NEXT', error: 가린끝(n.err, 200) || '판을 읽지 못했다' };
    if (!j.장.length) return { status: 'skipped', code: 'NO_CARD' };
    const 시도 = JSON읽기(구현시도(c), {}) || {};
    let id = null, 기다림 = null, 쉼 = 0, 틀림 = 0;
    for (const x of j.장.slice(0, 5)) {
      const 장 = x?.id;
      if (typeof 장 !== 'string' || !/^[A-Za-z0-9가-힣_.-]{1,120}$/.test(장) || !fs.existsSync(path.join(w.dir, 'docs', '오리진', '판', `${장}.md`))) { 틀림 += 1; continue; }
      const 있음 = 대기중(c, 'origin-build', `card-${장}`);
      if (있음) { 기다림 ||= 있음; continue; }
      // 일주일 안에 두 번 실패한 장은 일주일 쉬게 하고 다음 장으로 간다(CB4).
      const s = Object.hasOwn(시도, 장) ? 시도[장] : null;
      if (s && s.count >= 쿨다운횟수 && c.now() - s.lastAt < 쿨다운ms) { 쉼 += 1; continue; }
      id = 장; break;
    }
    if (!id) return 기다림 || (쉼 || !틀림 ? { status: 'skipped', code: 'NO_ELIGIBLE_CARD', detail: { cooling: 쉼 } } : { status: 'failed', code: 'CARD_ID' });
    const key = `card-${id}`;
    return 무겁게(c, 15 * 분, async () => {
      try {
        const r = await 모델(c, w, {
          용도: 'origin-build', 입력: 지시.구현({ id }), allow: [...읽기도구, 'Edit', 'Write'], deny: ['Edit(AGENTS.md)', 'Edit(docs/_ops/**)', 'Edit(docs/AI_운영원칙.md)', 'Edit(docs/AI_계정과_크레딧.md)'],
          비용상한USD: 30, env: 판환경(w), 뒤분: 24,
        });
        const 바뀐 = 변경수집(w.dir, 'origin-build').map((x) => x.path);
        const 실패 = 바뀐.length ? await 관련시험(c, w, 바뀐) : null;
        if (실패) {
          if (장탓.has(실패.code)) 시도적기(c, id, 실패.code);
          await 알리기(c, `[오리진 구현] ${id}: 시험이 통과하지 않아 내보내지 않았어요.`);
          return { ...실패, detail: { card: id } };
        }
        const 끝 = await 패치로(c, w, { jobId: 'origin-build', targetKey: key, commitMessage: `오리진 구현: ${id} (서버 회차, 검토 뒤 반영)`, 제목: `오리진 구현 · ${id}`, 요약: 요약글(r.글), 더할: { card: id } });
        시도적기(c, id, 끝.code === 'PATCH_EXPORTED' ? null : 끝.code);
        return 끝;
      } catch (e) {
        if (e instanceof 패치오류 ? e.code !== 'GIT_FAILED' && e.code !== 'GIT_STATUS' : 장탓.has(e?.code)) 시도적기(c, id, e.code);
        throw e;
      }
    });
  });
}

// ---------- PATH 자료 ----------

async function pathRefresh(c) {
  const 오늘 = 서울날(c.now());
  const 시 = 서울시(c.now());
  // 정해진 때가 아니면 돌지 않는다. 밀린 오전 회차가 낮에 깨어나 오후 회차 자리를 차지하지 못하게 한다(GB11).
  if (!c.force && !((시 >= 4 && 시 < 12) || 시 >= 16)) return { status: 'skipped', code: 'OUT_OF_WINDOW', detail: { hour: 시 } };
  const 오전 = 시 < 12;
  const 회차 = 오전 ? '05' : '17';
  const 부터 = 서울자정(c.now()) + (오전 ? 0 : 12 * 시간);
  return 사본에서(c, 'path-refresh', async (w) => {
    if (!c.force && 커밋있나(w.dir, new RegExp(`^PATH 자료 확인 ${오늘} ${회차}(?:\\D|$)`), 부터)) return { status: 'skipped', code: 'ALREADY_DONE', detail: { round: 회차 } };
    const key = `${오늘}-${회차}`;
    const 있음 = 작업대기중(c, 'path-refresh');
    if (있음) return 있음;
    const 방 = path.join(c.p.data, 'path-refresh');
    const env = { SYNK_PATH_REFRESH_ROOT: 방 };
    // 이번 모델이 쓴 판단만 쓴다. 앞서 끊긴 회차의 판단 파일은 먼저 치운다.
    const 판단파일 = path.join(방, `판단_${오늘}-${회차}.json`);
    fs.rmSync(판단파일, { force: true });
    const r0 = await 노드(c, w.dir, 'tools/path자료/원문대조.mjs', ['받기', '--브라우저안함', '--json'], { env, timeoutMs: 시한(c, 30) });
    const j = r0.code === 0 ? JSON풀기(r0.out) : null;
    if (!j || !Array.isArray(j.판정)) return { status: 'failed', code: r0.code === 0 ? 'DIFF_OUTPUT' : `EXIT_${r0.code}`, error: 가린끝(r0.err, 200) };
    const 볼것 = j.판정.filter((x) => x && !x.같음).map((x) => ({ id: x.id, 종류: x.종류, 까닭: x.까닭 }));
    const detail = { round: 회차, items: j.판정.length, review: 볼것.length };
    const 마무리 = async (요약) => {
      // 확정은 모델이 고쳤을 수 있는 experiences/path-app 자료 모듈을 불러온다. 시험과 같은 샌드박스 안에서만 돌린다.
      // 확정은 장부를 바꾸므로 회차마다 꼭 한 번만 돌린다(GD6 · GD7 · CD2).
      const 판단 = fs.existsSync(판단파일) ? ['--판단', 판단파일] : [];
      const f = await 가둔노드(c, w.dir, [도구(w.dir, 'tools/path자료/원문대조.mjs'), '확정', '--같음', ...판단, '--실행'], 시한(c, 5), { env, rwBinds: [방] });
      if (f.code !== 0) return { status: 'failed', code: 'CONFIRM_FAILED', error: 가린끝(f.err || f.out, 300), detail };
      const 실패 = await 시험(c, w, /^(path자료_|path유학자료|prepare-path-app).*\.test\.m?js$/);
      if (실패) { await 알리기(c, `[PATH 자료 확인 ${오늘} ${회차}] 시험이 통과하지 않아 내보내지 않았어요.`); return { ...실패, detail }; }
      return 패치로(c, w, { jobId: 'path-refresh', targetKey: key, commitMessage: `PATH 자료 확인 ${오늘} ${회차}: 서버 회차(검토 뒤 반영)`, 제목: `PATH 자료 확인 ${오늘} ${회차}`, 요약, 더할: detail });
    };
    // 모두 같으면 확인일만 올린다(모델을 부르지 않아 비용이 없다).
    if (!볼것.length) return 마무리('공식 원문이 모두 지난번과 같아 확인일만 올렸어요.');
    return 무겁게(c, 15 * 분, async () => {
      const r = await 모델(c, w, {
        용도: 'path-refresh', 입력: 지시.PATH확인({ 오늘, 회차, 볼것: 볼것.slice(0, 80), 결과파일: j.파일, 방 }), env, 추가폴더: [방].filter((d) => fs.existsSync(d)),
        allow: [...읽기도구, 'Edit(experiences/path-app/**)', `Edit(/${방.replaceAll('\\', '/')}/**)`],
        비용상한USD: 20, 뒤분: 18,
      });
      return 마무리(요약글(r.글));
    });
  });
}

// ---------- 메일 · 건강 ----------

export const 알린묶음최대 = 200;

export const 알림줄상한 = 20, 알림글상한 = 3000, 낮출횟수 = 3, 뺄횟수 = 5;

/**
 * 중요 메일 무음 알림 글(순수). 줄마다 다시 가리고 링크를 지우고 길이를 자른다.
 * 제목 1줄을 더해 줄수 · 글자수 상한을 넘지 않는다(기본 20줄 · 3000자, 「…(잘림)」 꼬리까지 안에 든다).
 */
export function 중요메일글(important, now, { 줄상한 = 알림줄상한, 글상한 = 알림글상한 } = {}) {
  const 시각 = new Date(now + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  const 줄 = important.filter((l) => typeof l === 'string' && l.trim()).slice(0, Math.max(0, 줄상한 - 1))
    .map((l) => `- ${가리기(링크가리기(민감가리기(l.replace(/\s+/g, ' ').trim())), 300)}`);
  const 글 = 가리기([`[중요 메일] ${시각}`, ...줄].join('\n'), Infinity);
  return 글.length > 글상한 ? `${글.slice(0, 글상한 - 1)}…` : 글;
}

const 남은꼬리 = (남김) => `\n(남은 중요 알림 ${new Set(남김.flatMap((b) => b.lines)).size}건은 다음 회차에 이어서 보내요.)`;
const 줄수 = (글) => 글.split('\n').length;

/**
 * 대기 묶음들을 오래된 순으로 한 통에 담는다(순수) → { 이번, 남김, 글 }.
 * 제목 1줄 + 알림 줄 + (뒤에 남는 묶음이 있으면) 꼬리 1줄을 합친 실제 글이 20줄 · 3000자 안일 때만 묶음을 싣고, 넘치는 묶음부터는 남김으로 미룬다(GPT GA7).
 * 첫 묶음 하나는 예산보다 커도 늘 싣되 꼬리 자리를 비우고 잘라 싣는다(영구 정체 방지). 시스템 안내는 맨 앞에 둔다(Fable #1).
 */
export function 중요묶음고르기(보낼, now) {
  const 앞 = (x) => (x.system || x.batchKey == null ? -Infinity : x.at);
  const 차례 = 보낼.map((b, i) => [b, i]).sort(([x, i], [y, j]) => 앞(x) - 앞(y) || i - j).map(([b]) => b);
  const 이번 = [], 남김 = [];
  let 줄 = [];
  차례.forEach((b, i) => {
    if (남김.length) { 남김.push(b); return; }
    // 시스템 안내 · 자동 복구 줄은 다른 묶음과 문구가 같아도 합치지 않는다. 묶음마다 한 줄씩 남아야 몇 묶음을 놓쳤는지 보인다(GPT GA2).
    const 새줄 = [...new Set(b.lines)];
    const 합 = b.system || b.downgraded ? [...줄, ...새줄] : [...줄, ...새줄.filter((l) => !줄.includes(l))];
    const 뒤 = 차례.slice(i + 1);
    const 후보 = 중요메일글(합, now, { 줄상한: Infinity, 글상한: Infinity }) + (뒤.length ? 남은꼬리(뒤) : '');
    if (!이번.length || (줄수(후보) <= 알림줄상한 && 후보.length <= 알림글상한)) { 이번.push(b); 줄 = 합; } else 남김.push(b);
  });
  const 꼬리 = 남김.length ? 남은꼬리(남김) : '';
  const 글 = 중요메일글(줄, now, { 줄상한: 알림줄상한 - (꼬리 ? 1 : 0), 글상한: 알림글상한 - 꼬리.length }) + 꼬리;
  return { 이번, 남김, 글 };
}

/**
 * 같은 묶음이 3번 실패하면 안전 평문 1줄로 낮춘다(독성 묶음 격리).
 * 묶음 열쇠 전체를 붙여, 앞 여섯 자가 같은 서로 다른 묶음도 낮춘 줄이 한 통에서 합쳐지지 않게 한다(GPT GA5 · GA8).
 */
const 낮추기 = (b) => {
  const origCount = b.origCount ?? b.lines.length;
  const 표식 = typeof b.batchKey === 'string' && b.batchKey ? ` #${b.batchKey}` : '';
  return { ...b, downgraded: true, origCount, lines: [`[자동 복구${표식}] 중요 알림 ${origCount}건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요`] };
};

// ---------- 답장 초안 무음 알림 ----------

const 세겹 = (l, n) => 가리기(링크가리기(민감가리기(String(l ?? ''))), n);

/**
 * 답장 초안 무음 알림 글(순수). 항목은 초안 { 계정, 대상, 제목, 본문, 확인필요 } 또는 평문 안내 { system: true, 줄 }(문자열도 평문)이다.
 * 보내기 직전에 모든 칸을 다시 가리고 링크를 지운다. 글상한을 넘으면 「…」로 자른다.
 */
export function 초안메일글(drafts, now, { 글상한 = 알림글상한 } = {}) {
  const 시각 = new Date(now + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  const 덩이 = [];
  let 번 = 0;
  for (const d of Array.isArray(drafts) ? drafts : []) {
    if (typeof d === 'string' || d?.system || d?.downgraded) {
      const 줄 = typeof d === 'string' ? d : d.줄;
      if (typeof 줄 === 'string' && 줄.trim()) 덩이.push(`- ${세겹(줄.replace(/\s+/g, ' ').trim(), 300)}`);
      continue;
    }
    if (!d || typeof d.본문 !== 'string' || !d.본문.trim()) continue;
    번 += 1;
    const 한줄 = (v, n) => 세겹(String(v ?? '').replace(/\s+/g, ' ').trim(), n);
    const 본문 = String(d.본문).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').split('\n').slice(0, 12).map((l) => 세겹(l.trim(), 600)).join('\n').trim();
    const 확인 = Array.isArray(d.확인필요) ? d.확인필요.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5).map((x) => 한줄(x, 60)) : [];
    덩이.push([`[${번}] ${한줄(d.계정, 120)} → ${한줄(d.대상, 200)}`, `제목: ${한줄(d.제목, 150)}`, ...(확인.length ? [`확인 필요: ${확인.join(', ')}`] : []), 본문].join('\n'));
  }
  const 글 = 가리기([`[답장 초안] ${시각}`, ...덩이].join('\n\n'), Infinity);
  return 글.length > 글상한 ? `${글.slice(0, 글상한 - 1)}…` : 글;
}

/** 대기 묶음 하나의 알림 항목들: 안내 · 낮춘 묶음은 평문 줄, 보통 묶음은 초안들. */
const 초안항목 = (b) => (b.system || b.downgraded ? (b.lines || []).map((줄) => ({ system: true, 줄 })) : (b.drafts || []));
const 초안건수 = (b) => (b.system ? 0 : b.downgraded ? (b.origCount || 1) : (b.drafts || []).length);
const 초안꼬리 = (남김, 이어서 = false) => `\n(남은 답장 초안 ${남김.reduce((s, b) => s + 초안건수(b), 0)}건은 ${이어서 ? '바로 이어서' : '다음 회차에 이어서'} 보내요.)`;
/** 한 회차에 [답장 초안]을 많아야 몇 통 보내나. 긴 초안 3건도 잘리지 않고 2통에 다 간다(GA6). */
export const 최대초안전송 = 2;

/**
 * 답장 초안 대기 묶음들을 오래된 순으로 한 통(3000자)에 담는다(순수) → { 이번, 남김, 글 }.
 * 꼬리까지 합친 실제 글이 3000자 안일 때만 싣고, 넘치는 묶음부터는 남긴다.
 * 첫 묶음이 커도 싣는다(영구 정체 방지). 다만 초안이 여럿 든 옛 묶음이면 들어가는 앞 초안만 싣고 나머지는 <열쇠>:r<k> 묶음으로 남겨 잘려 사라지지 않게 한다(GA6).
 * 이어서가 참이면 같은 회차에 한 통 더 보낸다는 꼬리를 단다.
 */
export function 초안묶음고르기(보낼, now, { 이어서 = false } = {}) {
  const 앞 = (x) => (x.system || x.batchKey == null ? -Infinity : x.at);
  const 차례 = 보낼.map((b, i) => [b, i]).sort(([x, i], [y, j]) => 앞(x) - 앞(y) || i - j).map(([b]) => b);
  const 이번 = [], 남김 = [];
  let 항목 = [];
  const 들어감 = (합, 뒤) => 초안메일글(합, now, { 글상한: Infinity }).length + (뒤.length ? 초안꼬리(뒤, 이어서).length : 0) <= 알림글상한;
  // 옛 다건 묶음을 앞 n건과 나머지로 나눈다. 나머지는 새 열쇠 · 시도 횟수 0으로 남는다.
  const 나눔 = (b, 초안들, n) => {
    const { tries: _t, ...r } = b;
    return { 앞b: { ...b, drafts: 초안들.slice(0, n) }, 뒤b: { ...r, batchKey: b.batchKey ? `${b.batchKey}:r${n}` : b.batchKey, drafts: 초안들.slice(n) } };
  };
  차례.forEach((b, i) => {
    if (남김.length) { 남김.push(b); return; }
    const 합 = [...항목, ...초안항목(b)];
    const 뒤 = 차례.slice(i + 1);
    if (들어감(합, 뒤)) { 이번.push(b); 항목 = 합; return; }
    if (이번.length) { 남김.push(b); return; }
    const 초안들 = !b.system && !b.downgraded && Array.isArray(b.drafts) ? b.drafts : [];
    if (초안들.length > 1) {
      let k = 1;
      while (k + 1 < 초안들.length && 들어감(초안들.slice(0, k + 1), [나눔(b, 초안들, k + 1).뒤b, ...뒤])) k += 1;
      const { 앞b, 뒤b } = 나눔(b, 초안들, k);
      이번.push(앞b); 항목 = 초안항목(앞b); 남김.push(뒤b);
      return;
    }
    이번.push(b); 항목 = 합;
  });
  const 꼬리 = 남김.length ? 초안꼬리(남김, 이어서) : '';
  const 글 = 초안메일글(항목, now, { 글상한: 알림글상한 - 꼬리.length }) + 꼬리;
  return { 이번, 남김, 글 };
}

/** 같은 초안 묶음이 3번 실패하면 안전 평문 한 줄로 낮춘다(본문은 요약 파일에 남아 있다). */
const 초안낮추기 = (b) => {
  const origCount = b.origCount ?? (b.drafts || []).length;
  const 표식 = typeof b.batchKey === 'string' && b.batchKey ? ` #${b.batchKey}` : '';
  const { drafts: _d, ...나머지 } = b;
  return { ...나머지, downgraded: true, origCount, lines: [`[자동 복구${표식}] 답장 초안 ${origCount}건 전송이 반복 실패했어요 — 요약 파일에서 확인해 주세요`] };
};

/** [답장 초안] 대기열을 보낸다. [중요 메일]과 같은 규칙(중복 막기 · 손상 · 만료 안내 · 3번 낮춤 · 5번 뺌 · 동시 추가 보존)을 따른다. */
async function 초안보내기(c, r, dir, now, 더적기) {
  const 초안 = Array.isArray(r?.drafts) ? r.drafts.filter((d) => d && typeof d === 'object') : [];
  const 키 = typeof r?.batchKey === 'string' && r.batchKey ? r.batchKey : null;
  let 보낸묶음 = [], 대기 = { 묶음: [], 정리할것: false, 만료수: 0, 손상: false };
  try { 보낸묶음 = 초안알린묶음읽기(dir); 대기 = 초안대기읽기(dir, now, 보낸묶음); } catch (e) { c.log(`답장 초안 대기열을 읽지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  // 대기 묶음은 늘 1건이다(초안대기읽기가 옛 다건 묶음을 <열쇠>:d<i>로 펼친다). 그래도 여러 건이 오면 여기서 다시 건별로 펼쳐, 부모 열쇠를 보낸 기록에 적지 않는다(GA1 · GA8).
  const 보낼 = 대기.묶음.flatMap((b) => (!b.system && !b.downgraded && Array.isArray(b.drafts) && b.drafts.length > 1 && b.batchKey
    ? b.drafts.map((d, i) => ({ ...b, batchKey: 초안건열쇠(b.batchKey, i), drafts: [d] })).filter((x) => !보낸묶음.includes(x.batchKey))
    : [b]));
  let 중복 = false;
  if (초안.length) {
    // 초안은 건마다 따로 큐잉한다(<batchKey>:d<i>, GA6). 예전처럼 묶음 열쇠 하나로 이미 보냈으면 모두 중복이다.
    if (키 && 보낸묶음.includes(키)) 중복 = true;
    else {
      초안.forEach((d, i) => {
        const 건키 = 키 ? 초안건열쇠(키, i) : null;
        if (건키 && 보낸묶음.includes(건키)) { 중복 = true; return; }
        // 옛 1건 묶음(<열쇠>)으로 대기 중이면 같은 초안이다(GA4).
        if (건키 && 보낼.some((b) => b.batchKey === 초안부모열쇠(건키))) return;
        if (!건키 || !보낼.some((b) => b.batchKey === 건키)) 보낼.push({ batchKey: 건키, at: now, drafts: [d] });
      });
    }
  }
  const 손상 = !!(대기.손상 || r?.detail?.pendingDraftsCorrupt);
  const 만료수 = (대기.만료수 || 0) + (Number(r?.detail?.pendingDraftsExpired) || 0);
  if (손상 || 만료수 > 0) 보낼.unshift({ batchKey: `sys-draft-loss-${now}`, system: true, at: now, lines: [`답장 초안 일부(만료 ${만료수}묶음${손상 ? ' · 대기열 파일 손상' : ''})를 보내지 못했어요 — 요약 파일을 확인해 주세요`] });
  if (!보낼.length) {
    if (중복) 더적기({ draftsNotified: 'duplicate' });
    if (대기.정리할것) try { 초안대기쓰기(dir, []); } catch { /* 다음 회차가 다시 정리한다 */ }
    return;
  }
  // 3000자를 넘으면 같은 회차에 최대초안전송(2)통까지 이어 보내고, 그래도 남으면 다음 회차로 넘긴다(GA6).
  // 한 통이라도 실패하면 거기서 멈추고, 실패한 통의 묶음만 시도 횟수를 올린다.
  let 보낼남은 = 보낼, 남은대기 = [], 뺀수 = 0, ok = true;
  const 보낸키 = [];
  for (let 통 = 0; 보낼남은.length && 통 < 최대초안전송; 통 += 1) {
    const { 이번, 남김, 글 } = 초안묶음고르기(보낼남은, now, { 이어서: 통 + 1 < 최대초안전송 });
    if (await 알리기(c, 글)) { 보낸키.push(...이번.map((b) => b.batchKey).filter(Boolean)); 보낼남은 = 남김; continue; }
    ok = false;
    for (const b of 이번) {
      if (!b.batchKey) continue;
      const tries = (b.tries || 0) + 1;
      if (tries >= 뺄횟수) { 뺀수 += 1; continue; }
      남은대기.push(tries >= 낮출횟수 && !b.downgraded ? 초안낮추기({ ...b, tries }) : { ...b, tries });
    }
    남은대기.push(...남김.filter((b) => b.batchKey));
    보낼남은 = [];
  }
  남은대기.push(...보낼남은.filter((b) => b.batchKey));
  let 떨군 = 0;
  try {
    let 새보낸묶음 = 보낸묶음;
    if (보낸키.length) {
      새보낸묶음 = [...보낸묶음, ...보낸키.filter((k) => !보낸묶음.includes(k))].slice(-초안알린묶음최대);
      원자JSON(path.join(dir, 'notified-draft-batches.json'), { schema: 'synk-auto-mail-notified-drafts/v1', batches: 새보낸묶음 }, 0o600);
    }
    // 보내는 동안 다른 실행이 넣은 묶음은 덮어쓰지 않고 함께 남긴다.
    const 다룬 = new Set([...보낼, ...남은대기].map((b) => b.batchKey).filter(Boolean));
    for (const b of 초안대기읽기(dir, now, 새보낸묶음).묶음) if (!다룬.has(b.batchKey)) { 다룬.add(b.batchKey); 남은대기.push(b); }
    const { 밀린수 } = 초안대기쓰기(dir, 남은대기);
    if (밀린수) { c.log(`답장 초안 대기열이 넘쳐 옛 묶음 ${밀린수}개를 뺐음`); 떨군 += 밀린수; }
  } catch (e) { c.log(`답장 초안 알림 기록을 쓰지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  더적기({ draftsNotified: ok });
  if (뺀수) { c.log(`답장 초안 ${뺀수}묶음이 다섯 번 실패해 대기열에서 뺐음`); 떨군 += 뺀수; }
  if (떨군) 더적기({ droppedDrafts: (r.detail?.droppedDrafts || 0) + 떨군 });
  const 남은 = 남은대기.slice(-초안대기최대);
  if (남은.length) 더적기({ pendingDrafts: 남은.length, oldestPendingDraftAgeHours: Math.max(0, Math.floor((now - Math.min(...남은.map((b) => b.at))) / 3_600_000)) });
}

async function mailSweep(c) {
  const r = await c.메일({ p: c.p, now: c.now() });
  // 중요 문구 · 답장 초안 원문은 실행 기록으로 넘기지 않는다(CA4). 건수(detail.important · drafts)와 notified만 남긴다.
  const 반환 = ({ important: _imp, drafts: _drafts, ...나머지 }) => 나머지;
  if (r?.status === 'skipped' && r.code === 'NO_ACCOUNTS') return 반환(r);
  const dir = path.join(c.p.state, 'mail');
  const now = c.now();
  const 중요 = Array.isArray(r?.important) ? r.important.filter((l) => typeof l === 'string' && l.trim()) : [];
  const 키 = typeof r?.batchKey === 'string' && r.batchKey ? r.batchKey : null;
  const 더적기 = (o) => { r.detail = { ...(r.detail || {}), ...o }; };
  // 지난 회차에 못 보낸 묶음(pending-alerts.json)과 이번 묶음을 합쳐 보낸다. 같은 batchKey는 한 번만(GA1 · CA1).
  let 보낸묶음 = [], 대기 = { 묶음: [], 정리할것: false, 만료수: 0, 손상: false };
  try { 보낸묶음 = 알린묶음읽기(dir); 대기 = 대기읽기(dir, now, 보낸묶음); } catch (e) { c.log(`중요 메일 대기열을 읽지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  const 보낼 = [...대기.묶음];
  let 중복 = false;
  if (중요.length) {
    if (키 && 보낸묶음.includes(키)) 중복 = true;
    else if (!키 || !보낼.some((b) => b.batchKey === 키)) 보낼.push({ batchKey: 키, at: now, lines: 중요 });
  }
  // 대기열이 깨졌거나 7일이 지나 빠진 알림이 있으면 침묵하지 않고 안내 한 줄을 싣는다(Fable #1).
  const 손상 = !!(대기.손상 || r?.detail?.pendingCorrupt);
  const 만료수 = (대기.만료수 || 0) + (Number(r?.detail?.pendingExpired) || 0);
  // 안내에도 고유 열쇠를 붙여, 전송이 실패하면 대기열에 남아 다음 회차에 다시 보낸다(GPT GA6).
  if (손상 || 만료수 > 0) 보낼.unshift({ batchKey: `sys-loss-${now}`, system: true, at: now, lines: [`중요 알림 일부(만료 ${만료수}묶음${손상 ? ' · 대기열 파일 손상' : ''})를 보내지 못했어요 — 요약 파일을 확인해 주세요`] });
  if (보낼.length) {
    const { 이번, 남김, 글 } = 중요묶음고르기(보낼, now);
    const ok = await 알리기(c, 글);
    let 남은대기 = [], 뺀수 = 0;
    if (ok) 남은대기 = 남김.filter((b) => b.batchKey);
    else {
      // 실패하면 이번에 실었던 묶음만 시도 횟수를 올린다. 3번이면 안전 평문으로 낮추고, 5번이면 대기열에서 뺀다.
      for (const b of [...이번, ...남김]) {
        if (!b.batchKey) continue;
        if (!이번.includes(b)) { 남은대기.push(b); continue; }
        const tries = (b.tries || 0) + 1;
        if (tries >= 뺄횟수) { 뺀수 += 1; continue; }
        남은대기.push(tries >= 낮출횟수 && !b.downgraded ? 낮추기({ ...b, tries }) : { ...b, tries });
      }
    }
    try {
      let 새보낸묶음 = 보낸묶음;
      if (ok) {
        const 키들 = 이번.map((b) => b.batchKey).filter(Boolean);
        if (키들.length) {
          새보낸묶음 = [...보낸묶음, ...키들.filter((k) => !보낸묶음.includes(k))].slice(-알린묶음최대);
          원자JSON(path.join(dir, 'notified-batches.json'), { schema: 'synk-auto-mail-notified/v1', batches: 새보낸묶음 }, 0o600);
        }
      }
      // 보내는 동안 다른 실행이 대기열에 새 묶음을 넣었을 수 있다. 다시 읽어 이번에 다루지 않은 묶음은 덮어쓰지 않고 함께 남긴다(GPT GA1).
      const 다룬 = new Set(보낼.map((b) => b.batchKey).filter(Boolean));
      for (const b of 대기읽기(dir, now, 새보낸묶음).묶음) if (!다룬.has(b.batchKey)) { 다룬.add(b.batchKey); 남은대기.push(b); }
      // 알림이 실패해도 요약과 커서는 되돌리지 않고, 다음 회차가 다시 보낸다. 못 실은 묶음(남김)도 그대로 남겨 이어 보낸다.
      const { 밀린수 } = 대기쓰기(dir, 남은대기);
      if (밀린수) { c.log(`중요 메일 대기열이 넘쳐 옛 묶음 ${밀린수}개를 뺐음`); 더적기({ droppedAlerts: (r.detail?.droppedAlerts || 0) + 밀린수 }); }
    } catch (e) { c.log(`중요 메일 알림 기록을 쓰지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
    더적기({ notified: ok });
    if (뺀수) { c.log(`중요 메일 알림 ${뺀수}묶음이 다섯 번 실패해 대기열에서 뺐음`); 더적기({ droppedAlerts: (r.detail?.droppedAlerts || 0) + 뺀수 }); }
    // 건강 신호: 아직 못 보낸 묶음 수와 가장 오래 기다린 시간.
    const 남은 = 남은대기.slice(-대기최대);
    if (남은.length) 더적기({ pendingAlerts: 남은.length, oldestPendingAgeHours: Math.max(0, Math.floor((now - Math.min(...남은.map((b) => b.at))) / 3_600_000)) });
  } else {
    if (중복) 더적기({ notified: 'duplicate' });
    if (대기.정리할것) try { 대기쓰기(dir, []); } catch { /* 다음 회차가 다시 정리한다 */ }
  }
  // [중요 메일] 다음에 [답장 초안]을 보낸다. 여기서 무엇이 실패해도 메일 결과는 바꾸지 않는다.
  try { await 초안보내기(c, r, dir, now, 더적기); } catch (e) { c.log(`답장 초안을 보내지 못함(${가리기(e?.code || e?.message || '', 80)})`); }
  if (r.status === 'failed') await 알리기(c, `[메일 훑기] 다 읽지 못했어요(${r.code}). 다음 회차에 이어서 읽어요.`);
  return 반환(r);
}

/** 디스크 · 스왑을 읽는다(못 읽으면 null). */
export function 기계상태(p) {
  const out = { diskFree: null, diskTotal: null, swapTotalKB: null, swapFreeKB: null };
  try { const s = fs.statfsSync(p.root); out.diskFree = s.bavail * s.bsize; out.diskTotal = s.blocks * s.bsize; } catch { /* 못 읽음 */ }
  try {
    const t = fs.readFileSync('/proc/meminfo', 'utf8');
    out.swapTotalKB = Number(/^SwapTotal:\s+(\d+)/m.exec(t)?.[1]);
    out.swapFreeKB = Number(/^SwapFree:\s+(\d+)/m.exec(t)?.[1]);
  } catch { /* 리눅스 아님 */ }
  return out;
}

/** 건강 판정(순수). 할 일이 없어 건너뛴 회차도 제대로 돈 것으로 센다. 처음 본 뒤 max(24시간, 기한)까지는 기다린다. 일시정지(paused) 단위는 보지 않는다. */
export function 건강판정(units, runs, firstSeen = {}, now = Date.now(), sys = {}, keyHealth = null) {
  const 걸림 = [], seen = { ...firstSeen };
  for (const u of units) {
    if (u.id === 'health' || u.paused === true) continue;
    if (!seen[u.id]) seen[u.id] = new Date(now).toISOString();
    const r = runs[u.id] || null;
    if (r && r.consecutiveFailures >= 2) { 걸림.push({ id: u.id, 까닭: `${r.consecutiveFailures}번 잇달아 실패했어요(${r.lastCode || '까닭 코드 없음'})` }); continue; }
    if (r?.lastHealthyAt) {
      const h = (now - Date.parse(r.lastHealthyAt)) / 시간;
      if (h > u.maxAgeHours) 걸림.push({ id: u.id, 까닭: `제대로 돈 지 ${Math.floor(h)}시간 지났어요(기한 ${u.maxAgeHours}시간${못돈건너뜀.has(r.lastCode) ? ', 다른 회차가 길어 밀림' : ''})` });
    } else if (now - Date.parse(r?.firstRunAt || seen[u.id]) > Math.max(24, u.maxAgeHours) * 시간) {
      걸림.push({ id: u.id, 까닭: r ? `아직 한 번도 성공하지 못했어요(${r.lastCode || r.lastStatus})` : '한 번도 돌지 않았어요' });
    }
  }
  if (Number.isFinite(sys.diskFree) && sys.diskTotal && (sys.diskFree < 3e9 || sys.diskFree / sys.diskTotal < 0.1)) 걸림.push({ id: '디스크', 까닭: `남은 자리가 ${(sys.diskFree / 1e9).toFixed(1)}GB예요` });
  if (Number.isFinite(sys.swapTotalKB)) {
    if (!sys.swapTotalKB) 걸림.push({ id: '스왑', 까닭: '꺼져 있어요(4GB여야 해요)' });
    else if (sys.swapFreeKB / sys.swapTotalKB < 0.05) 걸림.push({ id: '스왑', 까닭: '거의 다 찼어요' });
  }
  if (keyHealth && keyHealth.ok === false) 걸림.push({ id: 'Claude 키', 까닭: '쓸 수 있는 무료 크레딧 키가 없어요' });
  return { 걸림, firstSeen: seen };
}

// ---------- SNS 댓글 자동 소통 ----------

/**
 * 5분마다 리포의 tools/sns댓글소통/실행.js를 한 번 돌린다(12-07). 기본은 섀도(--초안만) — 답글은 워크스페이스 초안에만 쌓인다.
 * 실제 게시는 환경변수 SYNK_SNS_COMMENT_MODE=run 또는 /etc/synk-auto/sns-comment-mode 파일 내용 「run」일 때만 --실행으로 돈다(배포 직후 안전 가동).
 * 스위치 파일은 root만 쓰는 /etc/synk-auto(c.p.etc)에만 둔다 — 서비스 사용자들이 함께 쓰는 state/ 안의 mode 파일은 읽지 않는다(GC1 · CC4).
 * 키 묶음(claude-keys.json)은 PrivateTmp에 잠깐 펴서 무료 크레딧 키로만 부른다(CLI · 구독 폴백 없음). 킬 스위치 SYNK_SNS_COMMENT_AUTO=off는 그대로 넘긴다.
 */
export function 댓글모드(c) {
  const env = String(c.env.SYNK_SNS_COMMENT_MODE || '').trim().toLowerCase();
  let file = '';
  try { if (c.p?.etc) file = fs.readFileSync(path.join(c.p.etc, 'sns-comment-mode'), 'utf8').trim().toLowerCase(); } catch { /* 없으면 섀도 */ }
  return (env || file) === 'run' ? '--실행' : '--초안만';
}

async function snsCommentAuto(c) {
  const sync = c.sync();
  const 방 = path.join(c.p.state, 'sns-comment-auto');
  let 이름방 = c.p?.exports ? path.join(c.p.exports, 'name-queue') : null;
  // 원장에 댓글 원문 · 답글이 있다 — synk-auto만 읽고 쓰게 0700(메일 · 에이전트 사용자 차단, GC1). 서버에서는 tmpfiles가 먼저 만든다.
  fs.mkdirSync(방, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(방, 0o700); } catch { /* 남의 폴더면 tmpfiles 설정을 따른다 */ }
  // 이름 후보 내보내기는 비차단 — 폴더 준비 실패로 SNS 댓글 자동 소통 전체가 멈추지 않는다
  if (이름방) {
    try { fs.mkdirSync(이름방, { recursive: true }); } catch (e) {
      c.log(`sns-comment-auto: 이름 후보 내보내기 폴더 준비 실패(비차단): ${e?.code || e?.message || 'ERROR'}`);
      이름방 = null;
    }
  }
  const 모드 = 댓글모드(c);
  const keys = 자격(c, 'claude-keys.json');
  const env = {
    SYNK_WORKSPACE_CREDENTIAL_FILE: 자격(c, 'workspace.json'),
    SYNK_TELEGRAM_ENV: 자격(c, 'telegram.env'),
    SYNK_SNS_COMMENT_STATE: 방,
    ...(이름방 ? { SYNK_HANDWRITING_EXPORT_DIR: 이름방 } : {}),
    SYNK_CLAUDE_KEY_STATE: path.join(c.p.state, 'claude-key-state.json'),
    SYNK_CLAUDE_KEY_LEDGER: path.join(c.p.state, 'claude-key-ledger.jsonl'),
    ...(c.env.SYNK_SNS_COMMENT_AUTO ? { SYNK_SNS_COMMENT_AUTO: c.env.SYNK_SNS_COMMENT_AUTO } : {}),
    // 스팸 · 광고 자동 삭제 킬 스위치(off) — 설정돼 있을 때만 넘긴다(12-08)
    ...(c.env.SYNK_SNS_SPAM_DELETE ? { SYNK_SNS_SPAM_DELETE: c.env.SYNK_SNS_SPAM_DELETE } : {}),
  };
  return 키폴더로(keys, async (목록경로) => {
    const r = await 노드(c, c.p.repo, 'tools/sns댓글소통/실행.js', [모드, '--json'], { env: { ...env, SYNK_CLAUDE_KEYS: 목록경로 }, timeoutMs: 시한(c, 9, 1) });
    const j = JSON풀기(r.out);
    return 결과로(r, { mode: 모드, counts: j?.counts || null, status: j?.status || null, repo: sync.head || null, syncWarning: sync.warning || null });
  });
}

// ---------- 무비용 Node 단위 3종(트랙 5, 12-12) ----------
// 셋 모두 AI · 유료 API 없이 리포의 결정론 도구만 자식 프로세스로 부른다(설치.mjs는 tools/자동화서버 · tools/lib 밖 정적 import를 막는다).
// 고객 원문은 읽지 않는다: 자율 엔진은 집계 입력(data/autonomy/input.json)만, 기술 흡수 관문은 후보 JSON만, 드레인은 스풀 세그먼트만 본다.

const 꺼짐값 = (v) => String(v || '').trim().toLowerCase() === 'off';

// 원장 드레인 도구는 root만 고치는 앱 묶음의 것만 쓴다. 공용 리포(synk-auto가 쓸 수 있는 자리)의 스크립트는 드레인 자격과 함께 실행하지 않는다(GA2).
export const 원장드레인도구 = path.resolve(HERE, '../../원장드레인.mjs');

class 링크오류 extends Error { constructor(where) { super(`심볼릭 링크를 따라가지 않는다: ${where}`); this.code = 'SYMLINK_REJECTED'; } }

/**
 * 뿌리(뿌리 자체는 systemd가 만든 자리) 아래 dir까지 이어지는 폴더들이 심볼릭 링크가 아닌지 본다(GA1).
 * → 'ok' | 'missing'. 링크이거나 폴더가 아니면 링크오류를 던진다. 다른 I/O 오류는 그대로 던진다.
 */
function 링크없는폴더(뿌리, dir) {
  const rel = path.relative(뿌리, dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new 링크오류(dir);
  let cur = 뿌리;
  for (const part of ['', ...rel.split(path.sep).filter(Boolean)]) {
    cur = part ? path.join(cur, part) : cur;
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return 'missing'; throw e; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw new 링크오류(path.relative(뿌리, cur) || '.');
  }
  return 'ok';
}

/** 링크 아닌 폴더를 만든다(이미 있으면 링크가 아닌지 다시 본다). */
function 링크없이만들기(뿌리, dir, mode = 0o750) {
  fs.mkdirSync(dir, { recursive: true, mode });
  링크없는폴더(뿌리, dir);
  return dir;
}

/** 값을 PrivateTmp에 먼저 쓰고 dest로 원자 복사한다. */
function 원자내보내기(dest, 값, 칸) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `synk-auto-${칸}-`));
  try {
    const tmp = path.join(dir, 'out.json');
    fs.writeFileSync(tmp, JSON.stringify(값, null, 1) + '\n', { mode: 0o600 });
    원자복사(tmp, dest, 0o640);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** exports/<칸> 폴더를 링크 아닌 폴더로 만든다 → 폴더 경로 */
function 내보낼방(c, 칸) {
  const dest = path.join(c.p.exports, 칸);
  fs.mkdirSync(dest, { recursive: true, mode: 0o750 });
  링크없는폴더(c.p.exports, dest);
  return dest;
}

/**
 * exports/<칸>/<날>.json을 링크를 따르지 않고 읽는다. 없으면 null.
 * 있는데 링크 · 폴더이거나 못 풀면 지우지 않고 <날>.json.broken-<시각>-<랜덤>으로 비켜 두고 null(앞 회차 원문을 덮어 잃지 않는다).
 */
function 날판정읽기(c, 칸, 날) {
  const dir = path.join(c.p.exports, 칸);
  if (링크없는폴더(c.p.exports, dir) !== 'ok') return null;
  const file = path.join(dir, `${날}.json`);
  let st;
  try { st = fs.lstatSync(file); } catch (e) { if (e?.code === 'ENOENT') return null; throw e; }
  if (st.isFile()) {
    try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* 아래에서 비켜 둔다 */ }
  }
  fs.renameSync(file, path.join(dir, `${날}.json.broken-${시각꼴(c.now())}-${crypto.randomBytes(4).toString('hex')}`));
  return null;
}

/** 보통 파일만(심볼릭 링크 · 폴더 제외) 이름순으로 고른다. 폴더가 없으면 빈 목록, 폴더 자체가 링크면 빈 목록이다(GA1). */
function 보통파일들(dir, 맞나) {
  try { const st = fs.lstatSync(dir); if (st.isSymbolicLink() || !st.isDirectory()) return []; } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return []; throw e; }
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return []; throw e; }
  return names.filter((n) => 맞나(n) && !n.startsWith('.')).sort().filter((n) => { try { return fs.lstatSync(path.join(dir, n)).isFile(); } catch { return false; } });
}

const 시각꼴 = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
/** UTF-8 바이트 기준으로 글자를 깨지 않고 max 바이트 이하로 자른다. */
export function 바이트자르기(s, max) {
  const t = String(s);
  if (Buffer.byteLength(t, 'utf8') <= max) return t;
  let out = '', n = 0;
  for (const ch of t) { const l = Buffer.byteLength(ch, 'utf8'); if (n + l > max) break; out += ch; n += l; }
  return out;
}
export const 보관줄기최대 = 160;
/**
 * 겹치지 않는 보관 · 선점 이름 <base>-<시각>-<랜덤 8hex>.json(r3 GA4 — 순번 한도가 없다).
 * r4 GA6: base를 UTF-8 160바이트 이하로 잘라 뒤 31바이트를 붙여도 191바이트 이하(255바이트 ENAMETOOLONG 원천 차단)다.
 */
export const 보관이름 = (base, ms) => `${바이트자르기(base, 보관줄기최대) || 'candidate'}-${시각꼴(ms)}-${crypto.randomBytes(4).toString('hex')}.json`;
/** 보관 · 선점 이름에서 원래 후보 이름을 되찾는다(<줄기>-<시각>-<8hex>.json → <줄기>.json). */
const 원래이름 = (n) => String(n).replace(/-\d{8}T\d{6}Z-[0-9a-f]{8}\.json$/i, '.json');
const 줄기 = (이름) => String(이름).replace(/\.json$/i, '');
const 안전이름 = (이름) => 줄기(이름).replace(/[^\p{L}\p{N}._-]/gu, '_').slice(0, 120) || 'candidate';

/** 덮어쓰지 않고 옮긴다: 하드 링크를 만들고 원본을 지운다(dest 자리에 이미 파일이 있으면 EEXIST로 실패한다). */
function 덮지않고옮기기(src, dest) {
  fs.linkSync(src, dest);
  fs.unlinkSync(src);
}

/** 파일 하나를 같은 파일 시스템의 보관 폴더로 덮어쓰지 않고 옮긴다 → 옮긴 이름(<base>-<시각>-<랜덤>.json). 랜덤이 겹치면 새로 뽑는다(r3 GA4). */
export function 보관하기(src, destDir, base, ms) {
  for (;;) {
    const n = 보관이름(base, ms);
    try { 덮지않고옮기기(src, path.join(destDir, n)); return n; } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  }
}

/** 미리 정한 이름으로 옮기되, 그 자리가 이미 차 있으면 새 보관 이름으로 옮긴다 → 실제 이름 */
function 정한자리로(src, destDir, n, base, ms) {
  try { 덮지않고옮기기(src, path.join(destDir, n)); return n; } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  return 보관하기(src, destDir, base, ms);
}

/** 선점 뒤 링크로 바뀐 파일(링크 자체)을 failed/로 비켜 둔다. 링크 너머는 읽지도 옮기지도 않는다. */
function 링크비켜두기(c, 칸, claimed, base) {
  const 실패방 = 링크없이만들기(c.p.data, path.join(칸, 'failed'));
  fs.renameSync(claimed, path.join(실패방, `${보관이름(base, c.now())}.symlink`));
}

// ---------- origin-autonomy ----------

/** 돌리기 판정에 엔진이 늘 내는 핵심 키(mode 문자열 · decisions 배열)가 있나(r3 GA6). 상태 판정은 { mode, day, caps }다. */
const 자율판정맞나 = (j) => !!j && typeof j === 'object' && !Array.isArray(j) && typeof j.mode === 'string' && j.mode.trim() !== '' && Array.isArray(j.decisions);

/** r4 GA5 · GA11: mode가 없는 구형 회차는 command로 추론한다(돌리기 → run, 그 밖 → status). */
const 자율모드 = (x) => (typeof x?.mode === 'string' && x.mode ? x.mode : x?.command === '돌리기' ? 'run' : 'status');
/** 같은 runId 회차는 덧붙이지 않고 그 자리를 갱신한다(r4 GA3 · GA8). runId가 없는 구형 회차는 그대로 둔다. */
function 회차넣기(runs, entry) {
  const i = runs.findIndex((x) => x && x.runId && x.runId === entry.runId);
  if (i < 0) return [...runs, entry];
  const out = [...runs];
  out[i] = entry;
  return out;
}

/** 앞 날짜 파일을 회차 목록으로 올린다: 신형 { runs } 그대로, 구형 단일 { ranAt, command, mode, result, lastStatusCheck? }는 회차 1~2개로(r3 GA5 · GA11). */
function 자율회차들(앞) {
  if (!앞) return [];
  if (Array.isArray(앞.runs)) return 앞.runs.filter((x) => x && typeof x === 'object').map((x) => (typeof x.mode === 'string' && x.mode ? x : { ...x, mode: 자율모드(x) }));
  const out = [];
  if (앞.result !== undefined || 앞.mode || 앞.command) out.push({ ranAt: 앞.ranAt ?? null, command: 앞.command ?? null, mode: 자율모드(앞), result: 앞.result ?? null, archived: 앞.archived ?? null });
  if (앞.lastStatusCheck && typeof 앞.lastStatusCheck === 'object') out.push({ ranAt: 앞.lastStatusCheck.checkedAt ?? null, command: '상태', mode: 'status', result: 앞.lastStatusCheck.statusPayload ?? null, archived: null });
  return out;
}

/** 엔진이 실패한 선점 입력: input.json 자리가 비어 있으면 그 자리로 되돌리고(덮지 않는다), 새 입력이 이미 있으면 failed/로 격리한다. */
function 자율입력되돌리기(c, 방, claimed, inputPath) {
  try { 덮지않고옮기기(claimed, inputPath); return 'input.json'; } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  return 자율입력격리(c, 방, claimed);
}
function 자율입력격리(c, 방, claimed) {
  return `failed/${보관하기(claimed, 링크없이만들기(c.p.data, path.join(방, 'failed')), 'input', c.now())}`;
}

async function originAutonomy(c) {
  if (꺼짐값(c.env.SYNK_ORIGIN_AUTONOMY_V3)) return { status: 'ok', code: 'MANUAL_PAUSED', detail: { pausedByEnv: true, mode: 'manual_paused' } };
  const 방 = path.join(c.p.data, 'autonomy');
  const inputPath = path.join(방, 'input.json');
  let 입력있음 = false;
  try {
    if (링크없는폴더(c.p.data, 방) === 'ok') {
      let st = null;
      try { st = fs.lstatSync(inputPath); } catch (e) {
        // GA12: 없음(ENOENT)만 「입력 없음」이다. 권한 · 디스크 오류는 숨기지 않는다
        if (e?.code !== 'ENOENT') return { status: 'failed', code: 'INPUT_STAT_ERROR', error: 가리기(e?.code || e?.message || 'ERROR', 80), detail: { input: 'input.json' } };
      }
      if (st?.isSymbolicLink()) throw new 링크오류('autonomy/input.json');
      입력있음 = !!st?.isFile();
    }
  } catch (e) { if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message }; throw e; }
  const sync = c.sync();
  // GA9: 엔진 도구가 리포에 아직 없으면 실패 대신 조용히 건너뛴다
  if (!fs.existsSync(도구(c.p.repo, 'tools/오리진자율엔진.mjs'))) return { status: 'skipped', code: 'NO_ORIGIN_SCRIPT', detail: { repo: sync.head || null } };
  // r3 GA2 · GA9: 엔진을 부르기 전에 input.json을 processing/<고유 이름>으로 원자 선점한다. 실행 중 생산자가 새 input.json을 써도 그것은 남고, 선점한 것만 판정한다
  let claimed = null;
  if (입력있음) {
    try {
      링크없는폴더(c.p.data, 방);
      const st = fs.lstatSync(inputPath);
      if (st.isSymbolicLink() || !st.isFile()) throw new 링크오류('autonomy/input.json');
      const 처리방 = 링크없이만들기(c.p.data, path.join(방, 'processing'));
      const dest = path.join(처리방, 보관이름('input', c.now()));
      fs.renameSync(inputPath, dest);
      const st2 = fs.lstatSync(dest);
      if (st2.isSymbolicLink() || !st2.isFile()) { 링크비켜두기(c, 방, dest, 'input'); throw new 링크오류('autonomy/input.json'); }
      claimed = dest;
    } catch (e) {
      if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message };
      if (e?.code !== 'ENOENT') throw e; // 그새 다른 회차가 가져갔으면 상태만 본다
    }
  }
  // r4 GA4: 단위 잠금 안에서 시작했는데 processing/에 보통 .json이 남아 있으면 앞 회차가 선점 직후 비정상 종료한 입력이다.
  // input.json이 없을 때 가장 오래된 잔여 입력을 이어서 돌린다(링크는 따라가지 않는다)
  let 이어받음 = false;
  if (!claimed) {
    try {
      if (링크없는폴더(c.p.data, 방) === 'ok') {
        const 처리방 = path.join(방, 'processing');
        if (링크없는폴더(c.p.data, 처리방) === 'ok') {
          const 남은 = 보통파일들(처리방, (n) => n.endsWith('.json'));
          if (남은.length) { claimed = path.join(처리방, 남은[0]); 이어받음 = true; }
        }
      }
    } catch (e) { if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message }; throw e; }
  }
  // 트랙 2(12-12): 수동 input.json도 processing/ 잔여도 없을 때만, 리포에 공급기(tools/오리진자율공급.mjs)가 있으면 공개 · 집계 원천으로 입력을 만들어 돌린다.
  // 공급 파일은 processing/<auto-feed-…>.json에 바로 만들어 선점 입력과 같은 길(processed/ · failed/)을 탄다. 공급기가 실패하면 상태 조회로 물러난다(Fail-Open)
  let 자동공급 = false, 공급실패 = null;
  const rsi후보오류 = [];
  if (!claimed && fs.existsSync(도구(c.p.repo, 'tools/오리진자율공급.mjs'))) {
    let feedDest = null;
    try {
      const 처리방 = 링크없이만들기(c.p.data, path.join(방, 'processing'));
      feedDest = path.join(처리방, 보관이름('auto-feed', c.now()));
      // A1 · GA7: 이 단위가 읽을 수 있는 RSI 스냅샷 폴더를 운영 지표 원천으로 넘긴다. 1) rsi-health가 날짜 스냅샷만 복사한 순수 POSIX 공유 칸
      // data/rsi-snapshots(2750 synk-auto-agent:synk-auto-shared), 2) exports/rsi, 3) 원본 data/rsi/snapshots(서버에서는 0750이라 못 읽는다) 순이다.
      // 링크 · 못 읽음 · 날짜 스냅샷 없음이면 다음 후보로 넘어간다
      const rsi인자 = (() => {
        for (const [이름, root, dir] of [['rsi-snapshots', c.p.data, path.join(c.p.data, 'rsi-snapshots')], ['exports/rsi', c.p.exports, path.join(c.p.exports, 'rsi')], ['data/rsi/snapshots', c.p.data, path.join(c.p.data, 'rsi', 'snapshots')]]) {
          try {
            if (링크없는폴더(root, dir) !== 'ok') continue;
            fs.accessSync(dir, fs.constants.R_OK);
            if (보통파일들(dir, (n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).length > 0) return ['--rsi', dir];
          } catch (e) { rsi후보오류.push(`${이름}:${e?.code || 'ERR'}`); } // GA3: 링크 · 권한 오류를 삼키지 않고 남긴 뒤 다음 후보로
        }
        return [];
      })();
      if (rsi후보오류.length > 0) c.log(`[origin-autonomy] RSI 후보 건너뜀(${rsi후보오류.join(', ')})`);
      const fr = await 노드(c, c.p.repo, 'tools/오리진자율공급.mjs', ['--저장소', c.p.repo, '--출력', feedDest, '--현재', String(c.now()), '--json', ...rsi인자], { timeoutMs: 시한(c, 3, 1) });
      let st = null;
      try { st = fs.lstatSync(feedDest); } catch { /* 안 생겼다 */ }
      if (fr.code === 0 && !fr.timedOut && st && !st.isSymbolicLink() && st.isFile()) { claimed = feedDest; 자동공급 = true; }
      else 공급실패 = fr.timedOut ? 'TIMEOUT' : fr.code !== 0 ? `EXIT_${fr.code}` : st ? 'NOT_REGULAR_FILE' : 'NO_OUTPUT';
    } catch (e) {
      if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message };
      공급실패 = 가리기(e?.code || e?.message || 'ERROR', 80);
    }
    if (!자동공급 && feedDest) { try { fs.rmSync(feedDest, { force: true }); } catch { /* 다음 회차가 잔여로 보지 않게 지우려 했다 */ } }
    if (공급실패) c.log(`[origin-autonomy] 자동 공급 실패(${공급실패}) — 상태 조회로 물러난다`);
  }
  const mode = claimed ? 'run' : 'status';
  const args = claimed ? ['돌리기', '--입력', claimed, '--json'] : ['상태', '--json'];
  // 원장은 공용 리포(.git) 대신 이 단위의 data 칸에 둔다(리포 맞추기와 섞이지 않게)
  const env = {
    SYNK_ORIGIN_AUTONOMY_LEDGER: path.join(방, '자율엔진_원장.json'),
    ...(c.env.SYNK_AGENT_LOOP_V1 ? { SYNK_AGENT_LOOP_V1: c.env.SYNK_AGENT_LOOP_V1 } : {}),
    ...(c.env.SYNK_ORIGIN_AUTONOMY_V3 ? { SYNK_ORIGIN_AUTONOMY_V3: c.env.SYNK_ORIGIN_AUTONOMY_V3 } : {}),
  };
  const r = await 노드(c, c.p.repo, 'tools/오리진자율엔진.mjs', args, { env, timeoutMs: 시한(c, 8, 1) });
  const extra = { command: args[0], mode, repo: sync.head || null, syncWarning: sync.warning || null, ...(이어받음 ? { recoveredFromProcessing: true } : {}), ...(자동공급 ? { autoFed: true } : {}), ...(공급실패 ? { autoFeedError: 공급실패 } : {}), ...(rsi후보오류.length ? { rsiCandidateErrors: rsi후보오류 } : {}) };
  if (r.code !== 0) {
    const 결과 = 결과로(r, extra);
    // 자동 공급 입력은 수동 input.json 자리로 되돌리지 않고 failed/로 격리한다(다음 회차가 새로 공급한다)
    if (claimed) 결과.detail.input = 자동공급 || path.basename(claimed).startsWith('auto-feed-') ? 자율입력격리(c, 방, claimed) : 자율입력되돌리기(c, 방, claimed, inputPath);
    return 결과;
  }
  const j = JSON풀기(r.out);
  if (!j || typeof j !== 'object' || Array.isArray(j)) {
    return { status: 'failed', code: 'BAD_OUTPUT', error: 가린끝(r.out, 200) || '판정 JSON이 없다', detail: { ...extra, ...(claimed ? { input: 자율입력격리(c, 방, claimed) } : {}) } };
  }
  // r3 GA6: 돌리기가 끝 코드 0으로 {} 같은 빈 판정을 내면 성공으로 치지 않고, 선점 입력은 processed/가 아니라 failed/로 격리한다(엔진이 이미 반영했을 수 있어 자동 재시도하지 않는다)
  if (mode === 'run' && !자율판정맞나(j)) {
    return { status: 'failed', code: 'INVALID_ORIGIN_OUTPUT', error: '돌리기 판정에 mode · decisions가 없다', detail: { ...extra, input: 자율입력격리(c, 방, claimed) } };
  }
  const ranAt = new Date(c.now()).toISOString();
  const 날 = 서울날(c.now());
  // 선점 이름은 이미 고유하니 processed/에도 같은 이름으로 옮긴다(내보내기에 미리 적는다)
  const archived = claimed ? path.basename(claimed) : null;
  // r3 GA5 · GA11: <날>.json은 그날 모든 회차(06시 돌리기 · 18시 돌리기 · 상태 조회)를 runs에 쌓고, latest.json은 가장 최신 회차만 가리킨다
  // r4 GA3 · GA8: 돌리기 회차의 runId는 선점 이름으로 정한다 — 앞 회차가 <날>.json을 쓴 뒤 processed/로 옮기기 전에 멈춰 잔여 입력을 다시 돌려도 같은 회차를 갱신할 뿐 두 번 쌓지 않는다
  const runId = archived ? `run:${archived}` : `status:${시각꼴(c.now())}-${crypto.randomBytes(4).toString('hex')}`;
  const entry = { runId, ranAt, command: args[0], mode, result: j, archived, ...(이어받음 ? { recoveredFromProcessing: true } : {}) };
  const dest = 내보낼방(c, 'autonomy');
  const runs = 회차넣기(자율회차들(날판정읽기(c, 'autonomy', 날)), entry);
  const lastRun = [...runs].reverse().find((x) => x.mode === 'run') || null;
  const 스키마 = 'synk-auto-origin-autonomy/v2';
  원자내보내기(path.join(dest, `${날}.json`), { schema: 스키마, date: 날, ...entry, runCount: runs.length, lastRun, runs }, 'autonomy');
  // A6 · r4 GA8: 돌리기를 마친 입력은 <날>.json에 판정이 남은 뒤 processed/로 옮겨 다음 회차에 다시 적용되지 않게 한다.
  // latest.json이 실패해도 이미 기록한 입력은 되돌리지 않는다(되돌리면 엔진이 같은 입력을 두 번 적용한다)
  let 보관 = archived;
  if (claimed) 보관 = 정한자리로(claimed, 링크없이만들기(c.p.data, path.join(방, 'processed')), archived, 'input', c.now());
  원자내보내기(path.join(dest, 'latest.json'), { schema: 스키마, ...entry, todayDate: 날, todayRunCount: runs.length }, 'autonomy');
  return { status: 'ok', code: j.mode === 'manual_paused' ? 'MANUAL_PAUSED' : null, detail: { ...extra, engineMode: j.mode || null, decisions: Array.isArray(j.decisions) ? j.decisions.length : null, day: 날, runCount: runs.length, ...(보관 ? { archived: 보관 } : {}) } };
}

// ---------- frontier-radar ----------

export const 후보최대 = 20;
export const 후보오류최대 = 3;

/** 관문 출력의 판정값(GA4): status · decision · verdict 가운데 비어 있지 않은 문자열이 하나는 있어야 한다. */
function 판정키(j) {
  if (!j || typeof j !== 'object') return null;
  for (const k of ['status', 'decision', 'verdict']) if (typeof j[k] === 'string' && j[k].trim()) return j[k].trim();
  return null;
}

/**
 * 끝 코드 0으로만 나올 수 있는 진행 · 통과 판정(r3 GA1 · GA10). 앞 넷은 tools/기술흡수관문.mjs가 실제로 끝 코드 0으로 내는 값이고,
 * 나머지는 다른 판본 관문의 통과 계열 이름이다. 관문은 이 밖의 모든 판정(REJECTED_WITH_REOPEN · BLOCKED · APPROVAL_REQUIRED · ROLLED_BACK · FROZEN_DROP …)을 끝 코드 3으로 낸다.
 */
export const 통과판정 = Object.freeze(['SANDBOX_BENCHMARKING', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED', 'PASS', 'PASSED', 'APPROVED', 'CANARY', 'AUTO_ADOPTED', 'OBSERVE', 'SHADOW', 'ADOPT', 'ADOPTED']);

/**
 * 끝 코드 3으로만 나올 수 있는 정상 거절 · 보류 · 멈춤 판정(r4 GA1 · GA7 · GA10). 앞 여덟은 tools/기술흡수관문.mjs가 실제로 끝 코드 3으로 내는 값
 * (REJECTED_WITH_REOPEN · REJECTED · FROZEN_DROP · BENCHMARK_APPROVAL_REQUIRED · APPROVAL_REQUIRED · BLOCKED · CANARY_STATE_INVALID · ROLLED_BACK)이고,
 * 나머지는 다른 판본 관문의 거절 계열 이름이다. 이 목록 밖의 값(SUCCESS 등)이 끝 코드 3으로 오면 모순으로 보고 오류로 다시 시도한다.
 */
export const 거절판정 = Object.freeze([
  'REJECTED_WITH_REOPEN', 'REJECTED', 'FROZEN_DROP', 'BENCHMARK_APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'BLOCKED', 'CANARY_STATE_INVALID', 'ROLLED_BACK',
  'REJECT', 'DENIED', 'HOLD', 'PAUSED', 'MANUAL_REVIEW', 'FAILED', 'STOP', 'VETOED', 'DEFERRED', 'FROZEN_REJECTED', 'BENCHMARK_FAILED',
]);
const 승인지문맞나 = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);

/** 끝 코드와 판정값을 함께 본다 → 정상 판정 { status, reason, … } 또는 { status: 'ERROR', reason } */
function 관문판정(r, j) {
  if (r.timedOut) return { status: 'ERROR', reason: 'TIMEOUT' };
  if (r.code !== 0 && r.code !== 3) return { status: 'ERROR', reason: `EXIT_${r.code}` };
  const 값 = 판정키(j);
  if (!값) return { status: 'ERROR', reason: 'NO_VERDICT' };
  const 큰 = 값.toUpperCase();
  if (큰 === 'ERROR') return { status: 'ERROR', reason: 'GATE_ERROR', gateStatus: 값 };
  // 끝 코드 0은 통과 목록만, 끝 코드 3은 거절 목록만 정상이다. 어긋나거나 어느 목록에도 없으면 모순이라 오류로 다시 시도한다
  if (!(r.code === 0 ? 통과판정 : 거절판정).includes(큰)) return { status: 'ERROR', reason: 'EXIT_VERDICT_MISMATCH', gateStatus: 값 };
  // r4 GA7: 승인 대기 판정은 64자 hex 승인 지문이 꼭 있어야 하고, 다른 판정도 지문 칸이 있으면 같은 형식이어야 한다(true · 빈 값 · 짧은 값은 오류)
  const 지문있음 = j.approval_bundle_sha256 !== undefined && j.approval_bundle_sha256 !== null;
  if ((큰 === 'APPROVAL_REQUIRED' || 지문있음) && !승인지문맞나(j.approval_bundle_sha256)) return { status: 'ERROR', reason: 'INVALID_APPROVAL_SHA256', gateStatus: 값 };
  return { status: 값, reason: j.reason || null, assimilation_id: j.assimilation_id || null, ...(지문있음 ? { approval_bundle_sha256: j.approval_bundle_sha256.toLowerCase() } : {}) };
}

/** 앞 날짜 파일을 회차 목록으로 올린다: 신형 { runs } 그대로, 구형 단일 판정({ verdicts } 또는 { items })은 회차 하나로(r3 GA3). */
function 레이더회차들(앞) {
  if (!앞) return [];
  if (Array.isArray(앞.runs)) return 앞.runs.filter((x) => x && typeof x === 'object');
  const 목록 = Array.isArray(앞.verdicts) ? 앞.verdicts : Array.isArray(앞.items) ? 앞.items : null;
  if (!목록) return [];
  const { schema: _s, items: _i, ...rest } = 앞;
  return [{ ...rest, verdicts: 목록, processed: Number.isFinite(앞.processed) ? 앞.processed : 목록.length }];
}

/**
 * 선점 · 보관 파일을 candidates/<이름>으로 되돌린다(r4 GA2 · GA9). 되돌리기 직전에 data/frontier/candidates까지 링크가 아닌지 다시 보고,
 * 링크이거나 폴더가 없거나 같은 이름 자리가 이미 차 있으면(링크 포함) candidates/에 쓰지 않고 data/frontier/failed/로 격리한다 → 'candidates/<이름>' | 'failed/<보관 이름>'
 */
function 후보로되돌리기(c, 칸, 후보방, src, 이름, ms) {
  try {
    if (링크없는폴더(c.p.data, 후보방) === 'ok') {
      const dest = path.join(후보방, 이름);
      let 빔 = false;
      try { fs.lstatSync(dest); } catch (e) { if (e?.code === 'ENOENT') 빔 = true; else throw e; }
      if (빔) { 덮지않고옮기기(src, dest); return `candidates/${이름}`; }
    }
  } catch (e) { if (!(e instanceof 링크오류) && e?.code !== 'EEXIST' && e?.code !== 'ENOENT') throw e; }
  return `failed/${보관하기(src, 링크없이만들기(c.p.data, path.join(칸, 'failed')), 줄기(이름), ms)}`;
}

/**
 * GA5: 공급기가 성공한 회차의 리포 머리 · 날을 feeder-seen.json에 덧붙인다(공급기가 쓴 seen은 그대로 둔다).
 * 이력이 링크 · 깨짐이면 손대지 않는다(다음 회차가 그냥 다시 훑는다). 같은 폴더 임시 파일 → rename으로 원자 저장한다.
 */
function 공급머리적기(c, 파일, head, day) {
  try {
    if (!fs.lstatSync(파일).isFile()) return;
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    if (!j || typeof j !== 'object' || !j.seen || typeof j.seen !== 'object') return;
    const tmp = path.join(path.dirname(파일), `.feeder-seen.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(tmp, `${JSON.stringify({ ...j, lastSyncedRepoHead: String(head).slice(0, 80), lastFedDay: day }, null, 1)}\n`, { flag: 'wx', mode: 0o640 });
      fs.renameSync(tmp, 파일);
    } finally { fs.rmSync(tmp, { force: true }); }
  } catch (e) { c.log(`[frontier-radar] 공급 머리 기록 건너뜀(${가리기(e?.code || 'ERROR', 40)})`); }
}

async function frontierRadar(c) {
  const 칸 = path.join(c.p.data, 'frontier');
  const 후보방 = path.join(칸, 'candidates');
  const 처리방경로 = path.join(칸, 'processing');
  const 링크실패 = (e) => ({ status: 'failed', code: e.code, error: e.message });
  let 잔여 = [];
  try {
    링크없는폴더(c.p.data, 후보방);
    // r4 GA4: 단위 잠금 안에서 시작했는데 processing/에 남은 보통 .json은 앞 회차가 선점 직후 비정상 종료하며 남긴 후보다. 링크는 따라가지 않는다
    if (링크없는폴더(c.p.data, 처리방경로) === 'ok') 잔여 = 보통파일들(처리방경로, (n) => n.endsWith('.json'));
  } catch (e) { if (e instanceof 링크오류) return 링크실패(e); throw e; }
  let 전체 = 보통파일들(후보방, (n) => n.endsWith('.json'));
  let 찾음 = 전체.length + 잔여.length;
  const 공급기 = () => fs.existsSync(도구(c.p.repo, 'tools/신기술후보공급.mjs'));
  // GA11: 후보가 없고 공급기(tools/신기술후보공급.mjs)도 없으면 리포를 맞추지 않고 바로 끝낸다(잔여 후보가 있으면 끝내지 않는다)
  if (!찾음 && !공급기()) return { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0 } };
  const sync = c.sync();
  if (!fs.existsSync(도구(c.p.repo, 'tools/기술흡수관문.mjs'))) return { status: 'skipped', code: 'NO_FRONTIER_SCRIPT', detail: { totalFound: 찾음, repo: sync.head || null } };
  // 트랙 2(12-12): 공급기가 있으면 공개 원천의 새 후보를 candidates/에 덧붙인다(이미 공급한 항목은 feeder-seen.json으로 거른다).
  // 공급기 오류는 로그만 남기고(Fail-Open) 이미 있는 후보 심사를 이어 간다. 링크 폴더는 기존 규율대로 거부한다
  let autoFedCount = 0, 공급경고 = null, 공급함 = false, 공급생략 = false;
  if (공급기()) {
    공급함 = true;
    const 이력자리 = path.join(칸, 'feeder-seen.json');
    const 오늘 = new Date(c.now() + 9 * 3600_000).toISOString().slice(0, 10);
    // GA5: 리포 머리와 날이 앞 회차 공급 때와 같고 후보도 없으면 공개 원천이 그대로이니 다시 훑지 않는다(머리가 바뀌거나 모르면 늘 훑는다)
    if (!찾음 && sync.head) {
      const 앞 = (() => { try { return fs.lstatSync(이력자리).isFile() ? JSON읽기(이력자리, null) : null; } catch { return null; } })();
      공급생략 = 앞?.lastSyncedRepoHead === sync.head && 앞?.lastFedDay === 오늘;
    }
    // GA4: 공급 전에 이미 있던 후보 이름을 기억한다. 공급기가 실패하면(비0 · 시한) 그새 생긴 후보는 이번 회차에 심사하지 않는다
    const 기존후보 = new Set(전체);
    if (!공급생략) {
      try {
        링크없이만들기(c.p.data, 후보방);
        const fr = await 노드(c, c.p.repo, 'tools/신기술후보공급.mjs', ['--저장소', c.p.repo, '--후보방', 후보방, '--이력', 이력자리, '--최대', '10', '--현재', String(c.now()), '--json'], { timeoutMs: 시한(c, 3, 1) });
        if (fr.code === 0 && !fr.timedOut) {
          const fOut = JSON풀기(fr.out);
          autoFedCount = Math.max(0, Math.trunc(Number(fOut?.written) || 0));
          // A1 · GA2: 상한(--최대 10)에 걸려 못 쓴 후보가 남았으면 머리 · 날을 적지 않는다(다음 회차가 같은 머리 · 같은 날에도 11번째부터 이어 공급한다)
          const 소진 = !!fOut && fOut.truncated !== true && !(Number(fOut.remaining) > 0) && autoFedCount < 10;
          if (sync.head && 소진) 공급머리적기(c, 이력자리, sync.head, 오늘);
        } else 공급경고 = fr.timedOut ? 'TIMEOUT' : `EXIT_${fr.code}`;
      } catch (e) {
        if (e instanceof 링크오류) return 링크실패(e);
        공급경고 = 가리기(e?.code || e?.message || 'ERROR', 80);
      }
    }
    if (공급경고) c.log(`[frontier-radar] 후보 자동 공급 실패(${공급경고}) — 공급 전부터 있던 후보만 심사한다`);
    전체 = 보통파일들(후보방, (n) => n.endsWith('.json'));
    if (공급경고) 전체 = 전체.filter((n) => 기존후보.has(n));
    찾음 = 전체.length + 잔여.length;
    if (!찾음) return { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0, autoFedCount, ...(공급경고 ? { autoFeedError: 공급경고, feederError: 공급경고 } : {}), ...(공급생략 ? { feederSkipped: 'SAME_REPO_HEAD' } : {}), repo: sync.head || null } };
  }
  const 공급표시 = 공급함 ? { autoFedCount, ...(공급경고 ? { autoFeedError: 공급경고, feederError: 공급경고 } : {}) } : {};
  // GA3 · A3: 오류 이력(errors.json)이 없는 후보를 먼저, 오류 난 후보는 적게 실패한 것부터 고른다 — 앞쪽 실패 후보가 뒤를 영구히 막지 않는다
  const 이력파일 = path.join(칸, 'errors.json');
  const 이력 = (() => { try { return fs.lstatSync(이력파일).isFile() ? (JSON읽기(이력파일, {}) || {}) : {}; } catch { return {}; } })();
  const 오류수 = (n) => Number(이력[n]?.count) || 0;
  // r4 GA4: 잔여 후보를 예산(후보최대) 안에서 먼저 넣는다
  const 고른잔여 = 잔여.slice(0, 후보최대);
  const 고름 = [...전체].sort((a, b) => 오류수(a) - 오류수(b) || (a < b ? -1 : a > b ? 1 : 0)).slice(0, 후보최대 - 고른잔여.length);
  let 처리방;
  try { 처리방 = 링크없이만들기(c.p.data, 처리방경로); } catch (e) { if (e instanceof 링크오류) return 링크실패(e); throw e; }
  const 판정 = [];
  let 멈춤 = null, 사라짐 = 0;
  const 대상 = [...고른잔여.map((n) => ({ n, 잔여: true })), ...고름.map((n) => ({ n, 잔여: false }))];
  for (const { n: 원, 잔여: 이어 } of 대상) {
    // r3 GA2 · GA9: 실행 직전마다 data/frontier · candidates · 대상 파일이 링크가 아닌지 다시 보고, processing/<고유 이름>으로 원자 선점한다.
    // 관문에는 선점한 불변 파일만 넘긴다(실행 중 candidates를 링크로 바꾸거나 같은 이름으로 덮어써도 판정 대상이 바뀌지 않는다)
    const n = 이어 ? 원래이름(원) : 원;
    let claimed;
    try {
      링크없는폴더(c.p.data, 후보방);
      링크없는폴더(c.p.data, 처리방);
      if (이어) {
        claimed = path.join(처리방, 원);
        const st = fs.lstatSync(claimed);
        if (st.isSymbolicLink() || !st.isFile()) { 사라짐 += 1; continue; }
      } else {
        const src = path.join(후보방, n);
        const st = fs.lstatSync(src);
        if (st.isSymbolicLink() || !st.isFile()) { 사라짐 += 1; continue; } // 링크 파일은 따라가지도 옮기지도 않는다
        claimed = path.join(처리방, 보관이름(안전이름(n), c.now()));
        fs.renameSync(src, claimed);
        const st2 = fs.lstatSync(claimed);
        if (st2.isSymbolicLink() || !st2.isFile()) { 링크비켜두기(c, 칸, claimed, 안전이름(n)); throw new 링크오류(`frontier/candidates/${n}`); }
      }
    } catch (e) {
      if (e?.code === 'ENOENT') { 사라짐 += 1; continue; } // 그새 다른 곳으로 옮겨졌다
      if (e instanceof 링크오류) { 멈춤 = e; break; }
      throw e;
    }
    const r = await 노드(c, c.p.repo, 'tools/기술흡수관문.mjs', [claimed, '--카나리원장', path.join(칸, '활성카나리.json'), '--json'], { timeoutMs: 시한(c, 8, 1) });
    판정.push({ file: n, exit: r.code, ...관문판정(r, JSON풀기(r.out)), ...(이어 ? { recoveredFromProcessing: true } : {}), claimed });
  }
  if (!판정.length) return 멈춤 ? 링크실패(멈춤) : { status: 'ok', code: 'NO_CANDIDATES', detail: { count: 0, totalFound: 찾음, vanished: 사라짐, ...공급표시 } };
  const now = c.now(), ranAt = new Date(now).toISOString();
  const 되돌리기 = (src, 이름) => 후보로되돌리기(c, 칸, 후보방, src, 이름, now);
  // r3 GA3 · r4 GA8: 내보낼 자리와 앞 회차를 먼저 준비한다. 여기서 실패하면 아무것도 옮기지 않았으니 선점 후보를 모두 candidates/로(링크면 failed/로) 되돌린다
  let 날, dest, 앞회차;
  try {
    날 = 서울날(now);
    dest = 내보낼방(c, 'frontier');
    앞회차 = 레이더회차들(날판정읽기(c, 'frontier', 날));
  } catch (e) {
    for (const v of 판정) { try { 되돌리기(v.claimed, v.file); } catch { /* processing/에 남으면 다음 회차가 이어받는다 */ } }
    throw e;
  }
  // r4 GA8: 정상 판정 후보는 먼저 done/으로 옮겨 실제로 안착한 이름을 적는다. 옮기기가 실패한 후보만 ERROR(ARCHIVE_FAILED)로 바꾼다
  const 끝방 = 링크없이만들기(c.p.data, path.join(칸, 'done'));
  const 끝 = [];
  for (const v of 판정) {
    if (v.status === 'ERROR') continue;
    try {
      const 이름 = 보관하기(v.claimed, 끝방, 줄기(v.file), now);
      v.archived = `done/${이름}`;
      끝.push({ v, at: path.join(끝방, 이름) });
    } catch (e) {
      Object.assign(v, { status: 'ERROR', reason: 'ARCHIVE_FAILED', archiveError: 가리기(e?.code || e?.message || 'ERROR', 80) });
    }
  }
  // 오류 후보는 done/으로 보내지 않는다: 후보오류최대번 쌓이면 failed/로(<날>.json을 쓴 뒤 옮긴다), 아니면 candidates/로 되돌려 다시 시도한다
  const 새이력 = { ...이력 };
  const 실패로 = [];
  for (const v of 판정) {
    if (v.status !== 'ERROR') { delete 새이력[v.file]; continue; }
    v.errorCode = v.reason;
    const count = 오류수(v.file) + 1;
    if (count < 후보오류최대) {
      v.archived = 되돌리기(v.claimed, v.file);
      if (v.archived.startsWith('candidates/')) { 새이력[v.file] = { count, lastAt: ranAt, lastReason: v.reason }; continue; }
      delete 새이력[v.file];
      continue;
    }
    v.archived = `failed/${보관이름(줄기(v.file), now)}`;
    실패로.push(v);
    delete 새이력[v.file];
  }
  const 오류 = 판정.filter((x) => x.status === 'ERROR').length;
  const 옮김 = 판정.filter((x) => !String(x.archived || '').startsWith('candidates/')).length;
  const remaining = Math.max(0, 찾음 - 옮김 - 사라짐);
  const 요약 = { totalFound: 찾음, totalPending: 찾음, processed: 판정.length, remaining, truncated: 찾음 > 후보최대, ...(고른잔여.length ? { recoveredFromProcessing: 고른잔여.length } : {}) };
  const 남길 = 판정.map(({ claimed: _c, ...v }) => v);
  const runId = `${시각꼴(now)}-${crypto.randomBytes(4).toString('hex')}`;
  const 이번 = { runId, ranAt, count: 판정.length, errors: 오류, ...요약, ...공급표시, ...(멈춤 ? { stoppedBy: 멈춤.code } : {}), verdicts: 남길 };
  const runs = 회차넣기(앞회차, 이번);
  const totalDayProcessed = runs.reduce((s, x) => s + (Number(x.processed) || (Array.isArray(x.verdicts) ? x.verdicts.length : 0)), 0);
  const 스키마 = 'synk-auto-frontier-radar/v2';
  // <날>.json을 원자 저장한다. 실패하면 done/에 옮긴 후보와 failed/로 갈 후보를 candidates/로(링크면 failed/로) 되돌려 판정을 잃지 않는다
  try {
    원자내보내기(path.join(dest, `${날}.json`), { schema: 스키마, date: 날, ...이번, totalDayProcessed, runCount: runs.length, runs }, 'frontier');
  } catch (e) {
    for (const { v, at } of 끝) { try { 되돌리기(at, v.file); } catch { /* done/에 남는다 */ } }
    for (const v of 실패로) { try { 되돌리기(v.claimed, v.file); } catch { /* processing/에 남으면 다음 회차가 이어받는다 */ } }
    throw e;
  }
  // r4 GA8: <날>.json에 기록한 뒤에는 되돌리지 않는다. 오류 이력 · 마지막 오류 후보의 failed/ 이동을 마치고 latest.json을 쓴다(실패하면 오류만 전파한다)
  for (const n of Object.keys(새이력)) if (!전체.includes(n)) delete 새이력[n];
  원자JSON(이력파일, 새이력, 0o640);
  const 실패방 = 실패로.length ? 링크없이만들기(c.p.data, path.join(칸, 'failed')) : null;
  for (const v of 실패로) v.archived = `failed/${정한자리로(v.claimed, 실패방, v.archived.slice('failed/'.length), 줄기(v.file), now)}`;
  원자내보내기(path.join(dest, 'latest.json'), { schema: 스키마, ...이번, todayDate: 날, todayRunCount: runs.length, totalDayProcessed }, 'frontier');
  const detail = { runId, count: 판정.length, errors: 오류, ...요약, day: 날, repo: sync.head || null, syncWarning: sync.warning || null, ...공급표시 };
  if (멈춤) return { ...링크실패(멈춤), detail };
  if (오류 === 판정.length) return { status: 'failed', code: 'ALL_CANDIDATES_FAILED', detail };
  // GA10: 일부만 실패한 회차는 운영 상태에서 따로 보이게 한다
  return { status: 'ok', code: 오류 > 0 ? 'PARTIAL_ERRORS' : null, detail };
}

/** 드레인 자격: 환경(SYNK_SUPABASE_URL + SYNK_SUPABASE_SERVICE_ROLE_KEY) 또는 LoadCredential 자리의 tier4-drain.json. 비밀 폴더(InaccessiblePaths)는 직접 읽지 않는다. */
export function 드레인자격(c) {
  const url = String(c.env.SYNK_SUPABASE_URL || '').trim(), key = String(c.env.SYNK_SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (url && key) return { url, serviceRoleKey: key };
  if (!c.p.cred) return null;
  const j = JSON읽기(path.join(c.p.cred, 'tier4-drain.json'), null);
  return j && typeof j.url === 'string' && j.url.trim() && typeof j.serviceRoleKey === 'string' && j.serviceRoleKey.trim() ? { url: j.url.trim(), serviceRoleKey: j.serviceRoleKey.trim() } : null;
}

/**
 * 원장 드레인: 공용 리포를 맞추지도(c.sync) 실행하지도 않는다(GA2). root 소유 앱 묶음의 원장드레인도구(c.drainTool)가 있을 때만 돈다.
 * 자격 · 도구가 없으면 skipped(건강 판정에서 정상 가동으로 센다, A5).
 */
async function ledgerDrain(c) {
  if (꺼짐값(c.env.SYNK_TIER4_TRACE_V1)) return { status: 'ok', code: 'MANUAL_PAUSED', detail: { pausedByEnv: true } };
  const spoolDir = path.join(c.p.data, 'ledger-spool');
  try { 링크없는폴더(c.p.data, spoolDir); } catch (e) { if (e instanceof 링크오류) return { status: 'failed', code: e.code, error: e.message }; throw e; }
  const segments = 보통파일들(spoolDir, (n) => /^seg-.*\.jsonl$/.test(n)).length;
  if (!segments) return { status: 'ok', code: 'EMPTY_SPOOL', detail: { segments: 0 } };
  const 자격값 = 드레인자격(c);
  if (!자격값) return { status: 'skipped', code: 'NO_DRAIN_CREDENTIALS', detail: { segments } };
  const tool = c.drainTool;
  if (!tool || !fs.existsSync(tool)) return { status: 'skipped', code: 'NO_DRAIN_SCRIPT', detail: { segments } };
  const drainEnv = { SYNK_SUPABASE_URL: 자격값.url, SYNK_SUPABASE_SERVICE_ROLE_KEY: 자격값.serviceRoleKey };
  if (c.env.SYNK_AGENT_LOOP_V1) drainEnv.SYNK_AGENT_LOOP_V1 = c.env.SYNK_AGENT_LOOP_V1;
  if (typeof c.env.SYNK_SUPABASE_ALLOWED_REFS === 'string') drainEnv.SYNK_SUPABASE_ALLOWED_REFS = c.env.SYNK_SUPABASE_ALLOWED_REFS;
  const args = ['--스풀', spoolDir, '--json'];
  const r = await c.run(c.node, [tool, ...args], { env: c.childEnv(drainEnv), cwd: path.dirname(tool), timeoutMs: 시한(c, 8, 1) });
  c.log(`[원장드레인 ${args.slice(0, 2).join(' ')}] 끝 코드 ${r.code}${r.timedOut ? ' (시간 넘김)' : ''}\n${가린끝(r.out, 1200)}${r.err ? `\n${가린끝(r.err, 600)}` : ''}`);
  const j = JSON풀기(r.out);
  return 결과로(r, { segments, drained: j?.drained ?? null });
}

async function health(c) {
  const file = path.join(c.p.state, 'health.json');
  const old = JSON읽기(file, {}) || {};
  const { 걸림, firstSeen } = 건강판정(목록읽기().units, 상태들(c.p), old.firstSeen || {}, c.now(), c.sys(c.p), JSON읽기(path.join(c.p.state, 'claude-key-health.json'), null));
  let ok = true;
  if (걸림.length) ok = await 알리기(c, [`[SYNK 자동화 서버] 점검에서 ${걸림.length}건이 걸렸어요.`, ...걸림.map((x) => `· ${x.id}: ${x.까닭}`), '자세히: node tools/자동화서버/설치.mjs --확인'].join('\n'));
  원자JSON(file, { firstSeen, checkedAt: new Date(c.now()).toISOString(), issues: 걸림 }, 0o660);
  return ok ? { status: 'ok', code: 걸림.length ? 'NOTIFIED' : null, detail: { issues: 걸림.length } } : { status: 'failed', code: 'SEND_FAILED', detail: { issues: 걸림.length } };
}

export const 작업표 = Object.freeze({
  'tip-sync': tipSync, 'tip-judge': tipJudge, 'design-ref': designRef, 'rsi-health': rsiHealth, 'seoul-day': seoulDay,
  'origin-plan': originPlan, 'origin-chief': originChief, 'origin-build': originBuild, 'path-refresh': pathRefresh, 'mail-sweep': mailSweep, 'sns-comment-auto': snsCommentAuto, health,
  'origin-autonomy': originAutonomy, 'frontier-radar': frontierRadar, 'ledger-drain': ledgerDrain,
});

/**
 * 작업 하나를 꺼짐 확인 · 잠금 · 상태 기록과 함께 돌린다 → { 끝코드, 결과 }.
 * 일시정지(목록 paused: true) 단위는 --강제일 때만 돈다 — 아니면 상태를 적지 않고 바로 PAUSED(끝 코드 3)로 끝난다(12-06 앱 · 서버 중복 정리).
 * deps.목록은 시험용(목록.json 대신 쓸 { units }).
 */
export async function 실행(id, { force = false } = {}, deps = {}) {
  const u = (deps.목록 || 목록읽기()).units.find((x) => x.id === id);
  if (!u || !Object.hasOwn(작업표, id)) throw new 작업오류('UNKNOWN_JOB', `모르는 작업: ${id}`);
  const c = 맥락({ ...deps, force });
  if (u.paused === true && !force) {
    // 일반 셸에는 LoadCredential 자격이 없어 --강제로 돌려도 실패한다 — 다른 비활성 타이머를 건드리지 않는 --실행 재개 절차를 안내한다(2차 교차 검수 GB2 · r2 GA2).
    c.log(`${id}: 일시정지(${가리기(u.pauseReason || '까닭 없음', 200)}) — 재개하려면 목록.json의 paused를 해제하고 설치.mjs --실행으로 반영한다`);
    // 끝 코드 3: --강제 없이 systemctl start · 설치.mjs --지금실행으로 누른 일시정지 작업을 성공(0)으로 오인하지 않게 막힘으로 끝낸다(12-06 GPT 검수 GA8).
    return { 끝코드: 3, 결과: { status: 'paused', code: 'PAUSED' } };
  }
  const off = 꺼짐(c.p);
  if (off) { c.log(`꺼져 있어 돌지 않음(${off})`); return { 끝코드: off === 'etc-unreadable' ? 1 : 0, 결과: { status: 'off', code: off } }; }
  const 풀기 = 잠그기(path.join(c.p.state, `${id}.lock`), { maxAgeMs: (u.timeoutMin + 10) * 분 });
  if (!풀기) { c.log(`${id}: 다른 실행이 돌고 있어 건너뜀`); return { 끝코드: 0, 결과: { status: 'locked', code: 'LOCKED' } }; }
  const startedAt = new Date(c.now()).toISOString();
  c.deadline = Date.now() + u.timeoutMin * 분;
  let 결과;
  try { 결과 = await 작업표[id](c); } catch (e) {
    결과 = { status: 'failed', code: typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]{1,60}$/.test(e.code) ? e.code : 'EXCEPTION', error: 가리기(e?.message || e, 300) };
  } finally { 풀기(); }
  상태기록(c.p, id, { ...결과, job: id, startedAt, endedAt: new Date(c.now()).toISOString() });
  c.log(JSON.stringify({ id, status: 결과.status, code: 결과.code || null, ...(결과.error ? { error: 가리기(결과.error, 300) } : {}), ...(결과.detail ? { detail: 결과.detail } : {}) }));
  return { 끝코드: 결과.status === 'failed' ? 1 : 0, 결과 };
}
