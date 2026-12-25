import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { 가리기, 가린끝, 무거운잠금, git, 임시워크트리되돌리기, 대기패치있나, 작업대기패치있나, 대기패치정리 } from '../lib/공통.mjs';
import { 링크없는폴더, 링크오류 } from '../../lib/원장스풀공유.mjs';
import { PATCH_POLICIES } from '../lib/패치.mjs';

const 분 = 60_000, 시간 = 3_600_000;

class 작업오류 extends Error { constructor(code, message = code) { super(message); this.code = code; } }

function 자격(c, name) {
  if (!c.p.cred) throw new 작업오류('CREDENTIALS_DIRECTORY_MISSING', '자격 자리가 없다(systemd LoadCredential)');
  const file = path.join(c.p.cred, name);
  if (!fs.existsSync(file)) throw new 작업오류('CREDENTIAL_MISSING', `자격 파일이 없다: ${name}`);
  return file;
}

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
      if (!fs.lstatSync(path.join(방, f), { throwIfNoEntry: false })?.isFile()) continue;
      const 실패 = 시험판정(await 가둔노드(c, 방, ['--check', '--', f], 분));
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

// ---------- 오리진 ----------

const 판환경 = (w) => ({ SYNK_ORIGIN_BOARD_DIR: path.join(w.dir, 'docs', '오리진', '판') });
const 판도구 = (...이름들) => 이름들.map((n) => `Bash(node tools/오리진판.js ${n}:*)`);

// ---------- 원장 드레인과 야간 QA ----------

const 꺼짐값 = (v) => String(v || '').trim().toLowerCase() === 'off';

/** exports/<칸> 폴더를 링크 아닌 폴더로 만든다 → 폴더 경로 */
function 내보낼방(c, 칸) {
  const dest = path.join(c.p.exports, 칸);
  fs.mkdirSync(dest, { recursive: true, mode: 0o750 });
  링크없는폴더(c.p.exports, dest);
  return dest;
}

export {
  분, 작업오류, 자격, 도구, 노드, 무겁게, 시한, 팁환경, JSON풀기, 알리기, 사본에서, 읽기도구, 모델, 대기중, 시간, 패치로, 작업대기중, 요약글, 관련시험,
  링크오류, 링크없는폴더, 시험, 판환경, 판도구, 가둔노드, 꺼짐값, 내보낼방,
};
