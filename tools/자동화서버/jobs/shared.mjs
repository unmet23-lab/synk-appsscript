import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { 가리기, 가린끝, 원자복사, 무거운잠금, git, 임시워크트리되돌리기, 대기패치있나, 작업대기패치있나, 대기패치정리 } from '../lib/공통.mjs';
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

// ---------- 무비용 Node 단위 3종(트랙 5, 12-12) ----------
// 셋 모두 AI · 유료 API 없이 리포의 결정론 도구만 자식 프로세스로 부른다(설치.mjs는 tools/자동화서버 · tools/lib 밖 정적 import를 막는다).
// 고객 원문은 읽지 않는다: 자율 엔진은 집계 입력(data/autonomy/input.json)만, 기술 흡수 관문은 후보 JSON만, 드레인은 스풀 세그먼트만 본다.

const 꺼짐값 = (v) => String(v || '').trim().toLowerCase() === 'off';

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

/** 같은 runId 회차는 덧붙이지 않고 그 자리를 갱신한다(r4 GA3 · GA8). runId가 없는 구형 회차는 그대로 둔다. */
function 회차넣기(runs, entry) {
  const i = runs.findIndex((x) => x && x.runId && x.runId === entry.runId);
  if (i < 0) return [...runs, entry];
  const out = [...runs];
  out[i] = entry;
  return out;
}

export {
  분, 작업오류, 자격, 도구, 노드, 무겁게, 시한, 팁환경, JSON풀기, 알리기, 사본에서, 읽기도구, 모델, 대기중, 시간, 패치로, 작업대기중, 요약글, 관련시험,
  링크오류, 링크없는폴더, 보통파일들, 시험, 판환경, 판도구, 가둔노드, 꺼짐값, 링크없이만들기, 원자내보내기, 내보낼방, 날판정읽기, 시각꼴, 덮지않고옮기기, 정한자리로,
  링크비켜두기, 회차넣기, 원래이름, 줄기, 안전이름,
};
