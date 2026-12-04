// episode_state.json 가변 N코너 상태 머신 · 재개 규칙 · ego Notebook 실행기 · 공유 다운로드 잠금(설계 v4 §5-1).
//   pending → submitted(notebookUrl, createdAt) → ready → downloaded(rawPath, sha256) → normalized(wavPath, wavSha256, samples) / failed(reason, retries)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { readJson, writeJsonAtomic, sha256File, readWavInfo, withFileLock } from './공용.mjs';
import { DEFAULT_CORNERS, RESERVE_CORNER, SOURCE_FILES, FOCUS_PROMPT_MAX } from './브리프.mjs';

export const CORNER_STATES = ['pending', 'submitted', 'ready', 'downloaded', 'normalized', 'failed'];
export const MAX_CORNERS = 5;
export const CORNER_TIMEOUT_MS = 25 * 60 * 1000;
export const MAX_RETRIES = 2;
export const MIN_CORNER_SEC = 3 * 60; // 이보다 짧은 코너는 한 번만 다시 만든다(설계 §2)
export const EGO_PROFILE = 'Profile 7';
// 공유 받기 잠금(현장노트 브라우저_게시 「같은 ego 브라우저에서 두 세션이 받기를 하면」). 다른 도구(tools/플로우영상/lib.mjs)와 같은 파일을 쓴다.
// 그 공유 폴더가 없는 PC나 사용자에서는 임시 폴더를 쓴다.
export function resolveDownloadLock({ env = process.env, home = os.homedir(), tmp = os.tmpdir(), exists = fs.existsSync } = {}) {
  if (env.SYNK_EGO_DOWNLOAD_LOCK) return env.SYNK_EGO_DOWNLOAD_LOCK;
  const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const shared = path.join(localAppData, 'Claude-Data', 'claude_pzs8sxrjxfjjc', 'side-session-notes', 'local_129d6aba-b501-42b0-a446-c2f175d042cb');
  return exists(shared) ? path.join(shared, 'ego_받기.lock') : path.join(tmp, 'synk-ego', 'ego_받기.lock');
}
export const DEFAULT_DOWNLOAD_LOCK = resolveDownloadLock();

const ALLOWED = {
  pending: ['submitted', 'failed'],
  submitted: ['submitted', 'ready', 'failed'],
  ready: ['downloaded', 'failed'],
  downloaded: ['normalized', 'ready', 'submitted', 'failed'], // 원본이 사라졌으면 기존 Notebook에서 다시 받기
  normalized: ['normalized', 'ready', 'submitted', 'failed'], // 검증 실패 시 원본에서 다시 정규화하거나 다시 받기
  failed: ['pending', 'submitted', 'ready', 'downloaded', 'normalized', 'failed'],
};

const isHeld = (c) => !!c.gate && c.gate.status !== 'ok';
export function createEpisodeState({ episodeId, corners = DEFAULT_CORNERS, now = () => new Date() } = {}) {
  if (corners.length < 1 || corners.length > MAX_CORNERS) throw new Error(`코너는 1~${MAX_CORNERS}개입니다(받음 ${corners.length}).`);
  const at = now().toISOString();
  return {
    schema: 'synkbrief-radio-episode/v1', episodeId, createdAt: at, updatedAt: at,
    corners: corners.map((c, i) => ({ index: i + 1, title: c.title, format: c.format, length: c.length, role: c.role || null, reserve: !!c.reserve, state: 'pending', retries: 0, briefHash: c.briefHash ?? null, ...(isHeld(c) ? { held: true } : {}) })),
  };
}
export const loadEpisodeState = (file) => readJson(file);
export function saveEpisodeState(file, state, now = () => new Date()) {
  state.updatedAt = now().toISOString();
  return writeJsonAtomic(file, state);
}

/** 기본 4부 합이 35분 미만일 때만 corners[4]에 예비 코너를 더한다(징글 4개). */
export function addReserveCorner(state, corner = RESERVE_CORNER) {
  if (state.corners.length >= MAX_CORNERS) throw new Error('이미 5코너입니다. 더 붙이지 않습니다.');
  if (state.corners.length !== 4) throw new Error('예비 코너는 기본 4부 뒤에만 붙입니다.');
  state.corners.push({ index: 5, title: corner.title, format: corner.format, length: corner.length, role: corner.role || 'reserve', reserve: true, state: 'pending', retries: 0 });
  return state.corners[4];
}

export function updateCorner(state, index, next, patch = {}) {
  const corner = state.corners.find((c) => c.index === index);
  if (!corner) throw new Error(`코너 ${index}가 없습니다.`);
  if (!CORNER_STATES.includes(next)) throw new Error(`모르는 상태: ${next}`);
  if (!ALLOWED[corner.state].includes(next)) throw new Error(`코너 ${index}: ${corner.state} → ${next} 전환은 허용되지 않습니다.`);
  const required = { submitted: ['notebookUrl', 'createdAt'], downloaded: ['rawPath', 'sha256'], normalized: ['wavPath', 'wavSha256', 'samples'], failed: ['reason'] }[next] || [];
  for (const key of required) if (patch[key] === undefined && corner[key] === undefined) throw new Error(`코너 ${index}: ${next}에는 ${key}가 필요합니다.`);
  Object.assign(corner, patch, { state: next });
  return corner;
}

/** 브리프가 바뀐 코너를 처음(pending)으로 되돌려 옛 오디오가 새 브리프와 섞이지 않게 한다. 되돌린 코너 번호를 돌려준다. */
export function applyBriefToState(state, briefCorners, previousBrief = null) {
  const reset = [];
  for (const b of briefCorners) {
    const corner = state.corners.find((c) => c.index === b.index);
    if (!corner) continue;
    const hash = b.briefHash ?? null;
    const known = corner.briefHash !== undefined ? corner.briefHash : previousBrief?.corners?.find((c) => c.index === b.index)?.briefHash;
    if (corner.state !== 'pending' && known !== hash) {
      const { index, role, reserve } = corner;
      for (const key of Object.keys(corner)) delete corner[key];
      Object.assign(corner, { index, role, reserve, state: 'pending', retries: 0 });
      reset.push(index);
    }
    Object.assign(corner, { title: b.title, format: b.format, length: b.length, briefHash: hash });
    if (isHeld(b)) corner.held = true; else delete corner.held;
  }
  return reset;
}

const resolveIn = (base, p) => (p ? (path.isAbsolute(p) ? p : path.join(base, p)) : null);

/** normalized 코너가 정말 끝났는지: WAV 존재 + wavSha256 + 실제 헤더 샘플 수 일치. */
export function verifyNormalized(corner, baseDir = '.') {
  const file = resolveIn(baseDir, corner.wavPath);
  if (!file || !fs.existsSync(file)) return { ok: false, reason: 'wav_missing' };
  if (sha256File(file) !== corner.wavSha256) return { ok: false, reason: 'wav_sha256_mismatch' };
  let info;
  try { info = readWavInfo(file); } catch (e) { return { ok: false, reason: `wav_unreadable:${e.message}` }; }
  if (info.totalSamples !== corner.samples) return { ok: false, reason: 'samples_mismatch' };
  return { ok: true };
}
function rawUsable(corner, baseDir) {
  const raw = resolveIn(baseDir, corner.rawPath);
  return !!raw && fs.existsSync(raw) && (!corner.sha256 || sha256File(raw) === corner.sha256);
}

/**
 * 재개 규칙(설계 §5-1): normalized(검증 통과)만 전부 건너뜀, downloaded는 생성·받기를 건너뛰고 정규화로,
 * submitted/ready는 기존 notebookUrl 완료 확인부터, 나머지는 새로 생성. 재시도 상한을 넘은 failed는 포기.
 */
export function decideCornerAction(corner, { baseDir = '.', maxRetries = MAX_RETRIES } = {}) {
  if (corner.state === 'normalized') {
    if (verifyNormalized(corner, baseDir).ok) return 'skip';
    return rawUsable(corner, baseDir) ? 'normalize' : 'generate';
  }
  if (corner.state === 'downloaded') return rawUsable(corner, baseDir) ? 'normalize' : (corner.notebookUrl ? 'check_submitted' : 'generate');
  if (corner.state === 'submitted' || corner.state === 'ready') return 'check_submitted';
  if (corner.state === 'failed') {
    if ((corner.retries || 0) > maxRetries) return 'give_up';
    // 정규화가 실패한 원본은 다시 써 봐야 같으므로 기존 Notebook에서 새로 받는다
    if (corner.failedAt === 'normalize') return corner.notebookUrl ? 'check_submitted' : 'generate';
    if (rawUsable(corner, baseDir)) return 'normalize';
    // 생성 실패가 되풀이되면 notebookUrl을 비워 두므로 여기서 새 Notebook을 만든다
    return corner.notebookUrl && corner.failedAt !== 'submit' ? 'check_submitted' : 'generate';
  }
  return 'generate';
}

// ── 공유 다운로드 잠금(받기 클릭 직전 ~ 저장 · 머리 검증 끝까지만) ─────────────
// 첫 낱말이 주인이다. 낡은 것으로 보는 시간(6분)은 받기 시간 한도(5분)보다 길고, 쥔 동안 1분마다 수정 시각을 갱신한다.
export const withDownloadLock = (lockPath, owner, fn, options = {}) => withFileLock(lockPath, owner, fn, {
  retryMs: 2000, maxWaitMs: 8 * 60 * 1000, staleMs: 6 * 60 * 1000, heartbeatMs: 60 * 1000, ...options,
});
/** 회차 하나는 한 번에 한 실행만 만진다. 이미 도는 중이면 기다리지 않고 바로 알린다(주인이 죽은 잠금은 치운다). */
export const withEpisodeLock = (episodeDir, owner, fn, options = {}) => withFileLock(path.join(episodeDir, 'episode.lock'), owner, fn, {
  retryMs: 100, maxWaitMs: 0, staleMs: 6 * 60 * 1000, checkPid: true, waitMessage: `이 회차를 다른 실행이 다루는 중입니다: ${path.join(episodeDir, 'episode.lock')}`, ...options,
});

/** 받은 오디오 파일 머리 확인(mp3 ID3/프레임 · WAV RIFF · mp4/m4a ftyp · Ogg · FLAC). */
export function sniffAudio(file) {
  const b = Buffer.alloc(12);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, b, 0, 12, 0); } finally { fs.closeSync(fd); }
  if (b.toString('ascii', 0, 3) === 'ID3' || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0)) return 'mp3';
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (b.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (b.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  if (b.toString('ascii', 0, 4) === 'fLaC') return 'flac';
  return null;
}

// ── ego-browser nodejs 실행기 ──────────────────────────────────────────
/**
 * ego 페이지 스크립트(표준 입력). JOB을 앞에 붙이고 마지막 줄에 {"result":…}를 찍는다.
 * Notebook 화면 단추 이름은 실제 화면에서 처음 돌릴 때 확인해 현장노트에 남긴다(첫 실행 전 미검증).
 */
// 작업 공간은 지정한 프로필에만 연다. 이미 있는 공간이라 새로 못 만든 경우에만 다시 잇고, 그때는 프로필이나 계정을 확인한 뒤 쓴다.
const OPEN_TASK = `
const openTask = async () => {
  try { return { task: await taskSpace(J.space, { profileId: J.profile }), verified: true }; } catch (e) {
    if (!/already exists/i.test(String(e && e.message || e))) throw e;
    const found = typeof listTaskSpaces === 'function' ? (await listTaskSpaces()).find((s) => s.name === J.space) : null;
    if (found && found.profileId && found.profileId !== J.profile) throw new Error('작업 공간이 다른 프로필에 있습니다: ' + found.profileId);
    const verified = !!(found && found.profileId === J.profile);
    if (!verified && !J.expectedEmail) throw new Error('작업 공간의 프로필을 확인할 수 없어 멈춥니다.');
    return { task: await taskSpace(J.space), verified };
  }
};
const openPage = async (url) => {
  const { task } = await openTask();
  const page = await task.newPage();
  await page.goto(url);
  if (J.expectedEmail) {
    const label = await page.locator('[aria-label*="@"]').first().getAttribute('aria-label');
    // 이메일에 쓸 수 있는 글자(' · + 등)에서 자르지 않고 구분 기호로만 나눠 주소 전체를 견준다.
    const emails = String(label || '').toLowerCase().split(/[\\s()<>\\[\\],;:"：（）]+/).map((x) => x.replace(/[.]+$/, '')).filter((x) => x.includes('@'));
    if (!emails.includes(String(J.expectedEmail).toLowerCase())) throw new Error('Notebook 계정이 기대한 계정이 아닙니다.');
  }
  return page;
};`;
export function buildEgoScript(action, job) {
  const body = {
    submit: `
const page = await openPage('https://notebooklm.google.com/');
await page.getByRole('button', { name: /새로 만들기|Create new/ }).click();
for (const f of J.sources) await page.locator('input[type=file]').setInputFiles(f);
await page.getByRole('button', { name: /맞춤설정|Customize/ }).click();
await page.getByText(J.format, { exact: true }).click();
await page.getByText(J.length, { exact: true }).click();
await page.locator('textarea').fill(J.prompt);
await page.getByRole('button', { name: /생성|Generate/ }).click();
log({ result: { notebookUrl: await page.url() } });`,
    check: `
const page = await openPage(J.notebookUrl);
const deadline = Date.now() + J.timeoutMs;
let ready = false, failed = false;
// 실패 문구는 오디오 · 스튜디오 칸에서만 찾는다(소스 요약이나 채팅 글에 같은 말이 나올 수 있다).
const panel = page.locator('aside, [role="complementary"], [aria-label*="Studio" i], [aria-label*="스튜디오"], [aria-label*="Audio" i], [aria-label*="오디오"]');
while (Date.now() < deadline) { ready = await page.getByRole('button', { name: /다운로드|Download/ }).isVisible().catch(() => false); if (ready) break; failed = await panel.getByText(/생성하지 못했|생성할 수 없|생성에 실패|couldn.t generate|failed to generate|generation failed/i).first().isVisible().catch(() => false); if (failed) break; await new Promise((r) => setTimeout(r, 30000)); }
log({ result: { ready, failed } });`,
    download: `
const page = await openPage(J.notebookUrl);
const wait = page.waitForEvent('download');
await page.getByRole('button', { name: /다운로드|Download/ }).click();
const dl = await wait;
await dl.saveAs(J.saveAs);
log({ result: { rawPath: J.saveAs } });`,
  }[action];
  if (!body) throw new Error(`모르는 ego 작업: ${action}`);
  return `globalThis.JOB = ${JSON.stringify(job)};\nconst J = globalThis.JOB;\nconst log = (o) => console.log(JSON.stringify(o));\ntry {${OPEN_TASK}${body}\n} catch (e) { log({ result: { error: String(e && e.message || e) } }); }\n`;
}

function killTree(child) {
  if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  try { child.kill('SIGTERM'); } catch { /* 이미 끝남 */ }
  const force = setTimeout(() => { try { if (child.exitCode === null) child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }, 5000);
  force.unref?.();
  child.once?.('close', () => clearTimeout(force));
}
/** ego 스크립트를 돌린다. 시간이 다 되거나 signal이 끊기면 자식 프로세스까지 끝낸다. */
export function spawnEgo(script, { timeoutMs = CORNER_TIMEOUT_MS, server = '', signal, spawnImpl = spawn } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve({ code: null, out: '시간 초과로 시작하지 않음' }); return; }
    const child = spawnImpl(server ? `ego-browser --ego-server-name=${server} nodejs` : 'ego-browser nodejs', { shell: true, windowsHide: true });
    let out = '';
    const take = (d) => { out += d.toString('utf8'); };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.stdin.on('error', () => {});
    const stop = () => killTree(child);
    const kill = setTimeout(stop, timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    const done = () => { clearTimeout(kill); signal?.removeEventListener('abort', stop); };
    child.on('close', (code) => { done(); resolve({ code, out }); });
    child.on('error', (e) => { done(); resolve({ code: null, out: `${out}\n${e.message}` }); });
    child.stdin.end(script);
  });
}

export function parseEgoResult(out) {
  const lines = String(out).split(/\r?\n/).map((l) => l.slice(Math.max(0, l.indexOf('{"result"')))).filter((l) => l.startsWith('{"result"'));
  if (!lines.length) throw new Error('ego 결과 줄이 없습니다.');
  const r = JSON.parse(lines[lines.length - 1]).result;
  if (r?.error) throw new Error(`ego 오류: ${r.error}`);
  return r;
}

/** 실행기: submit · waitReady · download. executor(script, opts)를 주입하면 시험에서 실제 브라우저 없이 돈다. */
export function createEgoRunner({ executor = spawnEgo, profile = EGO_PROFILE, space = `${profile.toLowerCase().replace(/[^a-z0-9]+/g, '')}-synkbrief-radio`, baseDir = '.', expectedEmail = process.env.SYNK_RADIO_NOTEBOOK_EMAIL || null } = {}) {
  const run = async (action, job, timeoutMs, signal) => parseEgoResult((await executor(buildEgoScript(action, { ...job, profile, space, ...(expectedEmail ? { expectedEmail } : {}) }), { timeoutMs, signal })).out);
  return {
    async submit({ corner, sources, prompt }) { return run('submit', { format: corner.format, length: corner.length, sources, prompt, timeoutMs: 5 * 60 * 1000 }, 10 * 60 * 1000); },
    async waitReady({ corner, timeoutMs, signal }) { return run('check', { notebookUrl: corner.notebookUrl, timeoutMs }, timeoutMs + 60 * 1000, signal); },
    async download({ corner, saveAs }) { return run('download', { notebookUrl: corner.notebookUrl, saveAs: path.resolve(baseDir, saveAs) }, 5 * 60 * 1000); },
  };
}

/** 시간이 다 되면 signal을 끊어 실행 중인 자식 프로세스도 끝낸다. */
export const withTimeout = (start, ms, what) => {
  const controller = new AbortController();
  let t;
  return Promise.race([start(controller.signal), new Promise((_, reject) => { t = setTimeout(() => { controller.abort(); reject(new Error(`${what} ${Math.round(ms / 60000)}분 시간 초과`)); }, ms); })]).finally(() => clearTimeout(t));
};
export const WAIT_BUFFER_MS = 90 * 1000; // 접속 시간과 마지막 확인 간격(30초)을 넉넉히 덮는다

const STAGE_RANK = { submit: 1, wait: 2, download: 3, normalize: 4 };
const STATE_RANK = { submitted: 1, ready: 2, downloaded: 3, normalized: 4 };
/** 지난번에 막힌 단계를 지나면 실패 횟수를 0으로 되돌린다. 막힌 단계 앞의 되풀이로는 지우지 않아 끝없이 돌지 않는다. */
function advance(state, index, next, patch) {
  const corner = updateCorner(state, index, next, patch);
  if ((STATE_RANK[next] || 0) >= (corner.failedRank ?? STAGE_RANK[corner.failedAt] ?? 0)) {
    corner.retries = 0;
    delete corner.failedRank;
    delete corner.failedAt;
    delete corner.reason;
  }
  if (next === 'ready') delete corner.waitFailures;
  return corner;
}

/**
 * 코너들을 재개 규칙대로 끝까지 민다. 코너마다 생성 대기 25분 타임아웃, 재시도 상한 2회(넘으면 중단 · 알림).
 * 회차 잠금(episode.lock)을 쥐고 돌며, resetFailed면 멈춘 코너의 실패 횟수를 지우고 다시 시도한다.
 * runner: { submit, waitReady, download }, normalize(rawAbs, wavAbs) → { wavSha256, samples }.
 */
export async function runEpisodeCorners(options) {
  return withEpisodeLock(options.episodeDir, options.owner || `radio-${process.pid}`, () => runCorners(options));
}
export const runEpisodeNotebooks = runEpisodeCorners;

/** 제출 직전 검사: 보류 코너가 아니고 4종 소스와 500자 이하 지시문이 지금 디스크에 있어야 한다. 방금 읽은 값을 그대로 제출한다. */
export function readSubmission(corner, briefDir) {
  if (corner.held) throw new Error('보류(held)된 코너입니다 — 브리프 카드를 보강한 뒤 다시 하세요.');
  const sources = SOURCE_FILES.map((f) => path.join(briefDir, f));
  const missing = sources.filter((f) => !fs.existsSync(f) || !fs.readFileSync(f, 'utf8').trim());
  if (missing.length) throw new Error(`소스 파일이 없거나 비었습니다: ${missing.map((f) => path.basename(f)).join(', ')}`);
  const promptFile = path.join(briefDir, 'focus_prompt.txt');
  const prompt = fs.existsSync(promptFile) ? fs.readFileSync(promptFile, 'utf8') : '';
  if (!prompt.trim()) throw new Error('focus_prompt.txt가 없거나 비었습니다.');
  if (prompt.length > FOCUS_PROMPT_MAX) throw new Error(`focus_prompt.txt가 ${prompt.length}자로 ${FOCUS_PROMPT_MAX}자(UTF-16)를 넘습니다.`);
  return { sources, prompt };
}

async function runCorners({ episodeDir, stateFile = path.join(episodeDir, 'episode_state.json'), runner, normalize, lockPath = DEFAULT_DOWNLOAD_LOCK, owner = `radio-${process.pid}`, timeoutMs = CORNER_TIMEOUT_MS, maxRetries = MAX_RETRIES, now = () => new Date(), log = () => {}, notify = () => {}, lockOptions, resetFailed = false, minCornerSec = MIN_CORNER_SEC }) {
  const state = loadEpisodeState(stateFile);
  const save = () => saveEpisodeState(stateFile, state, now);
  const summary = [];
  if (resetFailed) {
    for (const c of state.corners) if (c.state === 'failed') {
      c.retries = 0; delete c.failedRank; delete c.waitFailures;
      if (c.failedAt === 'wait') delete c.notebookUrl; // 막힌 Notebook은 버리고 새로 만든다
    }
    save();
  }
  for (const corner of state.corners) {
    const n = String(corner.index).padStart(2, '0');
    const briefDir = path.join(episodeDir, 'brief', `corner_${n}`);
    for (;;) {
      const action = decideCornerAction(corner, { baseDir: episodeDir, maxRetries });
      log({ corner: corner.index, state: corner.state, action });
      if (action === 'skip') { summary.push({ index: corner.index, action: 'skip' }); break; }
      if (action === 'give_up') {
        notify({ corner: corner.index, reason: corner.reason, retries: corner.retries });
        save();
        return { status: 'failed', corner: corner.index, reason: corner.reason, summary };
      }
      // 입력이 잘못된 것은 다시 해도 같으므로 재시도 횟수를 쓰거나 빈 Notebook을 만들지 않고 바로 멈춘다.
      let submission = null;
      if (action === 'generate') {
        try { submission = readSubmission(corner, briefDir); } catch (error) {
          corner.reason = `submit: ${error.message}`;
          notify({ corner: corner.index, reason: corner.reason, retries: corner.retries });
          save();
          return { status: 'failed', corner: corner.index, reason: corner.reason, summary };
        }
      }
      let stage = action;
      try {
        if (action === 'generate') {
          stage = 'submit';
          const { notebookUrl } = await runner.submit({ corner, ...submission });
          if (!notebookUrl) throw new Error('Notebook 주소를 받지 못했습니다.');
          advance(state, corner.index, 'submitted', { notebookUrl, createdAt: now().toISOString() });
          save();
        }
        if (action === 'generate' || action === 'check_submitted') {
          if (corner.state !== 'ready') {
            stage = 'wait';
            const { ready, failed } = await withTimeout((signal) => runner.waitReady({ corner, timeoutMs, signal }), timeoutMs + WAIT_BUFFER_MS, `코너 ${corner.index} 생성 대기`);
            if (failed) throw Object.assign(new Error('Notebook이 생성 실패를 알렸습니다.'), { deadNotebook: true });
            if (!ready) throw new Error('생성이 끝나지 않았습니다.');
            advance(state, corner.index, 'ready');
            save();
          }
          stage = 'download';
          const rawRel = `raw/corner_${n}_raw`;
          const rawAbs = path.join(episodeDir, rawRel);
          fs.mkdirSync(path.dirname(rawAbs), { recursive: true });
          const got = await withDownloadLock(lockPath, `${owner} 라디오제작 corner_${n}`, async () => {
            fs.rmSync(rawAbs, { force: true }); // 새로 받지 못했는데 옛 파일을 받은 것으로 보지 않게
            const r = await runner.download({ corner, saveAs: rawAbs });
            const file = r.rawPath ? path.resolve(episodeDir, r.rawPath) : rawAbs;
            if (!fs.existsSync(file) || fs.statSync(file).size < 1024) throw new Error('받은 오디오 파일이 없거나 너무 작습니다.');
            const kind = sniffAudio(file);
            if (!kind) throw new Error('받은 파일 머리가 오디오가 아닙니다(섞임 의심).');
            return { file, kind };
          }, lockOptions);
          advance(state, corner.index, 'downloaded', { rawPath: path.relative(episodeDir, got.file).split(path.sep).join('/'), rawKind: got.kind, sha256: sha256File(got.file) });
          save();
        }
        stage = 'normalize';
        const wavRel = `corners/corner_${n}.wav`;
        const result = await normalize(path.join(episodeDir, corner.rawPath), path.join(episodeDir, wavRel));
        if (result.samples / 48000 < minCornerSec && !corner.shortRegenerated) {
          const reason = `short: ${(result.samples / 48000).toFixed(1)}초라 한 번 다시 만듭니다`;
          for (const key of ['notebookUrl', 'rawPath', 'sha256', 'failedRank']) delete corner[key];
          updateCorner(state, corner.index, 'failed', { reason, failedAt: 'short', shortRegenerated: true });
          save();
          log({ corner: corner.index, regenerate: reason });
          continue;
        }
        advance(state, corner.index, 'normalized', { wavPath: wavRel, wavSha256: result.wavSha256, samples: result.samples, durationSec: result.samples / 48000 });
        save();
        summary.push({ index: corner.index, action });
        break;
      } catch (error) {
        corner.retries = (corner.retries || 0) + 1;
        // 생성 실패가 확실하거나 같은 Notebook 확인이 두 번 실패하면 그 주소를 버리고 새로 만든다.
        if (stage === 'wait') {
          corner.waitFailures = (corner.waitFailures || 0) + 1;
          if (error.deadNotebook || corner.waitFailures >= 2) { delete corner.notebookUrl; delete corner.waitFailures; }
        }
        corner.failedRank = Math.max(corner.failedRank || STAGE_RANK[corner.failedAt] || 0, STAGE_RANK[stage] || 0);
        updateCorner(state, corner.index, 'failed', { reason: `${stage}: ${error.message}`, failedAt: stage });
        save();
        log({ corner: corner.index, failed: stage, error: error.message, retries: corner.retries });
      }
    }
  }
  return { status: 'ok', summary, state };
}

export const defaultStatePath = (episodeDir) => path.join(episodeDir, 'episode_state.json');
export const homeDir = () => os.homedir();
