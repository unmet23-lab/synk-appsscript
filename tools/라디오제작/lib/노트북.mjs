// episode_state.json 가변 N코너 상태 머신 · 재개 규칙 · ego Notebook 실행기 · 공유 다운로드 잠금(설계 v4 §5-1).
//   pending → submitted(notebookUrl, createdAt) → ready → downloaded(rawPath, sha256) → normalized(wavPath, wavSha256, samples) / failed(reason, retries)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { REPO_ROOT, readJson, writeJsonAtomic, sha256File, readWavInfo, withFileLock, renameWithRetry } from './공용.mjs';
import { DEFAULT_CORNERS, RESERVE_CORNER, SOURCE_FILES, GUIDE_SOURCE_FILE, FOCUS_PROMPT_MAX } from './브리프.mjs';

export const CORNER_STATES = ['pending', 'submitted', 'ready', 'downloaded', 'normalized', 'failed'];
export const MAX_CORNERS = 5;
export const CORNER_TIMEOUT_MS = 25 * 60 * 1000;
export const MAX_RETRIES = 2;
export const MIN_CORNER_SEC = 3 * 60; // 이보다 짧은 코너는 한 번만 다시 만든다(설계 §2)
// NotebookLM은 로그인을 마친 뒤에도 계정 표식을 늦게 채울 수 있다.
export function accountWaitMs(value = process.env.SYNK_RADIO_ACCOUNT_WAIT_MS) {
  const ms = Number(value);
  return Number.isSafeInteger(ms) && ms > 0 && ms <= 30 * 60_000 ? ms : 120_000;
}
export const EGO_PROFILE = 'Profile 7';
/** 받기 스크립트 안의 대기 상한. 바깥 실행기 제한(file + RUNNER_SLACK)보다 합이 1분 넘게 짧아야 받기 설정을 되돌릴 시간이 남는다. */
export const DOWNLOAD_WAIT_MS = Object.freeze({ play: 40000, more: 30000, menu: 15000, file: 150000 });
export const RUNNER_SLACK_MS = 150000;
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
    // 제출하다 실패했어도 「지금 생성」까지 눌렀으면 그 Notebook부터 확인한다
    return corner.notebookUrl && (corner.failedAt !== 'submit' || corner.generateClicked) ? 'check_submitted' : 'generate';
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
 * ego의 page에는 Playwright 선택자 도우미가 없다. 요소는 page.evaluate로 찾고, 누르기는 CDP 마우스로 한다(숨은 창에서도 isTrusted 클릭).
 */
// 작업 공간은 지정한 프로필에만 연다. 이미 있는 공간이라 새로 못 만든 경우에만 다시 잇고, 그때는 프로필이나 계정을 확인한 뒤 쓴다.
const OPEN_TASK = String.raw`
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page = null, downloadSet = false;
const openPage = async (url) => {
  const { task } = await openTask();
  page = await task.newPage();
  await page.goto(url);
  if (J.expectedEmail) {
    let label = '';
    const deadline = Date.now() + J.accountWaitMs;
    do {
      label = await page.evaluate(() => document.querySelector('[aria-label*="@"]')?.getAttribute('aria-label') || '');
      if (!label) await sleep(Math.min(500, Math.max(0, deadline - Date.now())));
    } while (!label && Date.now() < deadline);
    if (!label) throw new Error('Notebook 계정 표시를 제한 시간 안에 확인하지 못했습니다.');
    // 이메일에 쓸 수 있는 글자(' · + 등)에서 자르지 않고 구분 기호로만 나눠 주소 전체를 견준다.
    const emails = String(label || '').toLowerCase().split(/[\s()<>\[\],;:"：（）]+/).map((x) => x.replace(/[.]+$/, '')).filter((x) => x.includes('@'));
    if (!emails.includes(String(J.expectedEmail).toLowerCase())) throw new Error('Notebook 계정이 기대한 계정이 아닙니다.');
  }
  return page;
};
const PANEL = 'studio-panel, section.studio-panel';
const DIALOG = 'mat-dialog-container, [role="dialog"]';
const MORE = 'button[aria-label="더보기"], button[aria-label="More"]';
// 화면에서 q에 맞는 보이는 요소 하나를 찾아 중앙 좌표를 준다.
//   scope 안에서 sel을 고르고, text(정규식)는 아이콘 글자를 뺀 이름이나 aria-label, line은 글의 한 줄과 똑같은지, not은 뺄 이름이다.
//   checked는 골라진 상태(true)가 화면에 적힌 것만 본다.
//   near(정규식)는 요소 둘레 제목(가장 가까운 것부터 세 겹)에 그 말이 있는지, pick은 'first' · 'last' · 'small'(글이 가장 짧은 것).
const find = (q) => page.evaluate((q) => {
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const name = (el) => { const c = el.cloneNode(true); c.querySelectorAll('mat-icon, .material-icons, .material-symbols-outlined, .google-symbols').forEach((x) => x.remove()); return clean(c.textContent); };
  let roots = [document];
  if (q.scope) {
    roots = [...document.querySelectorAll(q.scope)].filter(visible);
    if (q.dialog) roots = roots.filter((d) => !d.querySelector('input[placeholder*="이모티콘"], input[aria-label*="이모티콘"], input[placeholder*="emoji" i], input[aria-label*="emoji" i]')).slice(-1);
  }
  const re = q.text ? new RegExp(q.text, 'i') : null, not = q.not ? new RegExp(q.not, 'i') : null, near = q.near ? new RegExp(q.near, 'i') : null;
  let hits = roots.flatMap((root) => [...root.querySelectorAll(q.sel)]).filter((el, i, all) => all.indexOf(el) === i && visible(el)).filter((el) => {
    const names = [name(el), clean(el.getAttribute('aria-label'))].filter(Boolean);
    if (not && names.some((n) => not.test(n))) return false;
    if (re && !names.some((n) => re.test(n))) return false;
    if (q.line && !String(el.innerText || el.textContent || '').split(/\n/).map(clean).concat(names).includes(q.line)) return false;
    if (near) {
      let up = el, hit = false;
      for (let k = 0; k < 3 && up.parentElement && !hit; k += 1) {
        up = up.parentElement;
        const around = clean(up.textContent).replace(clean(el.textContent), ' ');
        if (clean(around)) { hit = near.test(around); break; }
      }
      if (!hit && !names.some((n) => near.test(n))) return false;
    }
    return true;
  });
  // 라디오나 선택지의 상태는 그 요소, 안쪽 입력, 감싼 요소, 이름표가 가리키는 입력 중 하나에 적혀 있다.
  const stateOf = (el) => {
    const wrap = el.closest('mat-radio-button, [role="radio"], [role="option"], [aria-checked], [aria-selected], [aria-pressed]');
    for (const box of [el, el.control, el.querySelector('input[type="radio"], [role="radio"]'), wrap, wrap && wrap.querySelector('input[type="radio"]')]) {
      if (!box) continue;
      const s = box.getAttribute('aria-checked') || box.getAttribute('aria-selected') || box.getAttribute('aria-pressed') || (box.matches('input[type="radio"], input[type="checkbox"]') ? String(box.checked) : null);
      if (s) return s;
    }
    return null;
  };
  if (q.checked) hits = hits.filter((el) => stateOf(el) === 'true');
  if (!hits.length) return null;
  if (q.pick === 'small') hits.sort((a, b) => name(a).length - name(b).length);
  const el = q.pick === 'last' ? hits[hits.length - 1] : hits[0];
  if (q.focus) el.focus();
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, name: name(el), count: hits.length, state: stateOf(el), dropdown: el.matches('mat-select, [role="combobox"], [aria-haspopup]'), value: 'value' in el ? el.value : null, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true' };
}, q);
const waitFind = async (q, what, ms = 20000) => {
  const until = Date.now() + ms;
  for (;;) {
    const hit = await find(q);
    if (hit && !hit.disabled) return hit;
    if (Date.now() >= until) throw new Error(what + (hit ? ' 단추가 눌리지 않는 상태입니다.' : '을(를) 화면에서 찾지 못했습니다.'));
    await sleep(500);
  }
};
const cdpClick = async (pos) => {
  const at = { x: pos.x, y: pos.y };
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
  await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 });
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 });
};
const clickWhen = async (q, what, ms) => { const hit = await waitFind(q, what, ms); await cdpClick(hit); await sleep(400); return hit; };
const exactly = (s) => '^' + String(s).replace(/[.*+?^$()|[\]{}\\]/g, '\\$&') + '$';
`;
const SUBMIT = String.raw`
await openPage('https://notebook.google.com/');
// 1) 새 노트북
const create = await find({ sel: 'button[aria-label="새 노트북"], button[aria-label="노트북 만들기"]' }) || await waitFind({ sel: 'button, [role="button"]', text: '새 노트북|노트북 만들기|새로 만들기|Create new' }, '「새 노트북」', 30000);
await cdpClick(create);
const NOTEBOOK = /\/notebook\/[0-9a-f-]{20,}(?:[/?#]|$)/i; // 만드는 동안 잠깐 뜨는 /notebook/creating은 아직 주소가 아니다
for (let i = 0; !NOTEBOOK.test(await page.url()); i += 1) { if (i >= 120) throw new Error('새 노트북 주소로 넘어가지 않았습니다.'); await sleep(500); }
log({ progress: { notebookUrl: await page.url() } }); // 이 뒤에서 실패해도 만든 노트북 주소는 남는다
// 2) 소스 올리기
const upload = { scope: DIALOG, dialog: true, sel: 'button, [role="button"]', text: '파일 업로드|Upload files' };
let pos = null;
for (let i = 0; i < 16 && !pos; i += 1) { pos = await find(upload); if (!pos) await sleep(500); }
if (!pos) {
  await clickWhen({ sel: 'button[aria-label="출처 추가"], button[aria-label="Add sources"]' }, '「출처 추가」');
  pos = await waitFind(upload, '「파일 업로드」');
}
const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 15000 }), cdpClick(pos)]);
await chooser.setFiles(J.sources);
const names = J.sources.map((f) => String(f).split(/[\\/]/).pop().replace(/\.[^.]+$/, ''));
let loaded = 0;
for (let i = 0; loaded < 3; i += 1) {
  if (i >= 180) throw new Error('소스 ' + names.length + '개가 시간 안에 올라가지 않았습니다.');
  await sleep(1000);
  const ok = await page.evaluate((names) => {
    const panel = document.querySelector('section.source-panel');
    if (!panel) return false;
    const spinning = [...panel.querySelectorAll('mat-spinner, mat-progress-spinner, mat-progress-bar, [role="progressbar"]')].some((el) => el.getClientRects().length > 0);
    const text = panel.textContent || '';
    return !spinning && names.every((n) => text.includes(n));
  }, names);
  loaded = ok ? loaded + 1 : 0; // 잠깐 멈춘 것을 끝으로 보지 않게 세 번 이어서 본다(names.every라 00 안내까지 소스 전부가 패널에 떠야 센다)
}
// 3) 오디오 맞춤설정
const modal = { scope: DIALOG, dialog: true };
await clickWhen({ scope: PANEL, sel: '[data-artifact-type="1"]', text: 'AI 오디오 오버뷰|Audio Overview' }, 'AI 오디오 오버뷰', 30000);
await waitFind({ ...modal, sel: 'textarea' }, '맞춤설정 창');
const CHOICES = 'mat-radio-button, [role="radio"], mat-card, label, button, [role="button"], [role="option"]';
const format = { ...modal, sel: CHOICES, line: J.format, pick: 'small' };
await clickWhen(format, '형식 ' + J.format);
// 상태가 적히지 않은 것을 골라진 것으로 치지 않는다. 확인되는 요소가 없으면 생성 전에 멈춘다.
const confirmed = async (queries) => {
  for (let i = 0; i < 6; i += 1) {
    for (const q of queries) if (await find(q)) return true;
    await sleep(500);
  }
  return false;
};
if (!await confirmed([{ ...format, checked: true }])) throw new Error('형식 ' + J.format + '이(가) 골라졌는지 확인할 수 없습니다.');
const DROPDOWN = 'mat-select, [role="combobox"], button[aria-haspopup]';
const DROP = DROPDOWN + ', button';
const OPTION = 'mat-option, [role="option"], [role="menuitem"], [role="menuitemradio"], .mat-mdc-menu-item';
const choose = async (what, near, now, want) => {
  const drop = await find({ ...modal, sel: DROP, text: now, not: '생성|Generate', pick: 'small' }) || await find({ ...modal, sel: DROP, near, not: '생성|Generate', pick: 'small' });
  if (!drop) throw new Error(what + ' 고르는 칸을 찾지 못했습니다.');
  // 펼치는 칸은 지금 값이 이름으로 보인다. 나란히 놓인 단추는 골라진 상태가 적혀 있을 때만 그대로 둔다.
  const named = new RegExp(want, 'i').test(drop.name);
  if (named && (drop.dropdown || drop.state === 'true')) return;
  await cdpClick(drop);
  await sleep(400);
  // 펼친 목록은 창 밖에 뜬다. 목록 없이 나란히 놓인 단추면 창 안에서 바로 누른다.
  let option = null, viaMenu = false;
  for (let i = 0; i < 10 && !option; i += 1) { option = await find({ sel: OPTION, text: want }); viaMenu = !!option; if (!option && named) break; option = option || (i > 3 ? await find({ ...modal, sel: CHOICES, text: want, pick: 'small' }) : null); if (!option) await sleep(500); }
  if (!option && !named) throw new Error(what + ' 값을 목록에서 찾지 못했습니다.');
  if (option) await cdpClick(option);
  await sleep(600);
  const shown = { ...modal, sel: viaMenu ? DROP : DROPDOWN, text: want };
  if (!await confirmed([{ ...modal, sel: CHOICES, text: want, checked: true }, shown])) throw new Error(what + ' 값이 골라졌는지 확인할 수 없습니다.');
};
await choose('언어', '언어|Language', '^(?:한국어|Korean|English|영어|日本語|일본어|中文|Español|Français|Deutsch)', '^(?:한국어|Korean)');
await choose('길이', '길이|Length', '^(?:기본값|더 길게|더 짧게|짧게|길게|Default|Longer|Shorter|Short|Long)$', exactly(J.length));
// 4) 지시문
await page.evaluate((prompt) => {
  const el = [...document.querySelectorAll('mat-dialog-container, [role="dialog"]')].filter((d) => d.getClientRects().length > 0).flatMap((d) => [...d.querySelectorAll('textarea')]).filter((t) => t.getClientRects().length > 0).pop();
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, prompt);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, J.prompt);
await sleep(500);
const written = await find({ ...modal, sel: 'textarea', pick: 'last' });
if (!written || written.value.replace(/\r\n/g, '\n') !== String(J.prompt).replace(/\r\n/g, '\n')) throw new Error('지시문이 그대로 들어가지 않았습니다.');
// 5) 만들기 — 「나중에 생성」은 누르지 않는다
const generate = { ...modal, sel: 'button, [role="button"]', text: '^(?:지금 생성|Generate)$', not: '나중에|later' };
const go = await waitFind(generate, '「지금 생성」');
log({ progress: { notebookUrl: await page.url(), generateClicked: true } }); // 이 뒤의 실패는 새로 만들지 않고 이 노트북부터 확인한다
await cdpClick(go);
await sleep(400);
for (let i = 0; await find(generate); i += 1) { if (i >= 60) throw new Error('「지금 생성」을 눌렀지만 창이 닫히지 않았습니다.'); await sleep(500); }
await sleep(3000); // 탭을 닫기 전에 생성 요청이 나갈 시간을 준다
log({ result: { notebookUrl: await page.url() } });`;
const CHECK = String.raw`
await openPage(J.notebookUrl);
const deadline = Date.now() + J.timeoutMs;
let state = { ready: false, failed: false };
// 완료도 실패 문구도 스튜디오 칸에서만 찾는다(소스 요약이나 채팅 글에 같은 말이 나올 수 있다).
while (Date.now() < deadline) {
  state = await page.evaluate(() => {
    const panels = [...document.querySelectorAll('studio-panel, section.studio-panel')];
    const shown = (sel) => panels.some((p) => [...p.querySelectorAll(sel)].some((el) => el.offsetParent !== null));
    const ready = shown('button[aria-label="재생"], button[aria-label="Play"]') && shown('button[aria-label="더보기"], button[aria-label="More"]');
    const failed = !ready && panels.some((p) => /생성하지 못했|생성할 수 없|생성에 실패|couldn.t generate|failed to generate|generation failed|오류가 발생/i.test(p.innerText || p.textContent || ''));
    return { ready, failed };
  });
  if (state.ready || state.failed) break;
  await sleep(Math.min(30000, Math.max(0, deadline - Date.now())));
}
log({ result: { ready: state.ready, failed: state.failed } });`;
const DOWNLOAD = String.raw`
const fs = await import('node:fs');
await openPage(J.notebookUrl);
const more = { scope: PANEL, sel: MORE, pick: 'last' };
await waitFind({ scope: PANEL, sel: 'button[aria-label="재생"], button[aria-label="Play"]' }, '완성된 오디오의 「재생」', ${DOWNLOAD_WAIT_MS.play});
downloadSet = true;
await page.cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: J.downloadDir, eventsEnabled: true });
await clickWhen(more, '「더보기」', ${DOWNLOAD_WAIT_MS.more});
const item = await waitFind({ sel: '.mat-mdc-menu-item, [role="menuitem"]', text: '다운로드|download' }, '「다운로드」', ${DOWNLOAD_WAIT_MS.menu});
const startedAt = Date.now();
await cdpClick(item);
// 받기가 끝날 때까지 이 페이지를 닫지 않는다. 내용 검사와 옮기기는 부른 쪽이 pickDownloadedAudio로 한다.
let last = '', same = 0;
while (same < 2) {
  if (Date.now() - startedAt > J.timeoutMs) throw new Error('오디오가 시간 안에 받아지지 않았습니다.');
  await sleep(1000);
  const files = fs.readdirSync(J.downloadDir).map((n) => ({ n, size: fs.statSync(J.downloadDir + '/' + n, { throwIfNoEntry: false })?.size ?? 0 }));
  const busy = !files.some((f) => f.size > 0) || files.some((f) => /\.(?:crdownload|tmp)$/i.test(f.n));
  const now = JSON.stringify(files);
  same = !busy && now === last ? same + 1 : 0;
  last = now;
}
log({ result: { startedAt, downloadDir: J.downloadDir, saveAs: J.saveAs } });`;
// 받기 폴더 설정은 탭이 아니라 브라우저 전체에 걸린다. 되돌리지 않으면 같은 ego를 쓰는 다른 도구(플로우영상)의 받기가 깨진다.
const CLEANUP = String.raw`
if (downloadSet) { try { await page.cdp('Browser.setDownloadBehavior', { behavior: 'default' }); } catch (e) { log({ progress: { cleanupWarning: 'download folder reset failed: ' + String(e && e.message || e) } }); } }
try { await page?.close(); } catch {}`;
export function buildEgoScript(action, job) {
  const body = { submit: SUBMIT, check: CHECK, download: DOWNLOAD }[action];
  if (!body) throw new Error(`모르는 ego 작업: ${action}`);
  return `globalThis.JOB = ${JSON.stringify({ ...job, accountWaitMs: accountWaitMs(job.accountWaitMs) })};\nconst J = globalThis.JOB;\nconst log = (o) => console.log(JSON.stringify(o));\ntry {${OPEN_TASK}try {${body}\n} finally {${CLEANUP}\n}\n} catch (e) { log({ result: { error: String(e && e.message || e) } }); }\n`;
}

export const MIN_AUDIO_BYTES = 10 * 1024;
/**
 * 격리된 받기 폴더에서 이번에 받은 오디오 하나를 고른다. 받는 중이거나 아직 없으면 pending, 둘 이상이면 ambiguous,
 * 하나인데 오디오가 아니면 _섞임_ 이름으로 치우고 invalid_header. 고르기만 하고 옮기지는 않는다.
 */
export function pickDownloadedAudio(dir, { sinceMs = 0, minBytes = MIN_AUDIO_BYTES, exclude = new Set() } = {}) {
  const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  if (names.some((n) => /\.(?:crdownload|tmp)$/i.test(n))) return { status: 'pending' };
  const files = names.filter((n) => !exclude.has(n) && !n.startsWith('_섞임_')).map((n) => path.join(dir, n)).filter((f) => {
    const st = fs.statSync(f, { throwIfNoEntry: false });
    return !!st && st.isFile() && st.mtimeMs >= sinceMs && st.size >= minBytes;
  });
  if (!files.length) return { status: 'pending' };
  if (files.length > 1) return { status: 'ambiguous', files };
  const format = sniffAudio(files[0]);
  if (!format) {
    const quarantined = path.join(dir, `_섞임_${Date.now()}_${path.basename(files[0])}`);
    renameWithRetry(files[0], quarantined);
    return { status: 'invalid_header', file: quarantined };
  }
  return { status: 'ok', file: files[0], format, size: fs.statSync(files[0]).size };
}
/** 크기가 두 번 이어서 같을 때까지 기다렸다가 받은 오디오를 돌려준다. */
async function waitDownloadedAudio(dir, { sinceMs, timeoutMs = 20000, pollMs = 500 }) {
  const until = Date.now() + timeoutMs;
  let last = null;
  for (;;) {
    const got = pickDownloadedAudio(dir, { sinceMs });
    if (got.status === 'ambiguous') throw new Error(`받은 파일이 ${got.files.length}개라 어느 것인지 알 수 없습니다: ${got.files.map((f) => path.basename(f)).join(', ')}`);
    if (got.status === 'invalid_header') throw new Error(`받은 파일 머리가 오디오가 아닙니다(섞임 의심): ${got.file}`);
    if (got.status === 'ok' && last?.file === got.file && last.size === got.size) return got;
    last = got.status === 'ok' ? got : null;
    if (Date.now() >= until) throw new Error('받은 오디오 파일이 없거나 너무 작습니다.');
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

function killTree(child) {
  if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  try { child.kill('SIGTERM'); } catch { /* 이미 끝남 */ }
  const force = setTimeout(() => { try { if (child.exitCode === null) child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }, 5000);
  force.unref?.();
  child.once?.('close', () => clearTimeout(force));
}
/** ego 스크립트를 돌린다. 시간이 다 되거나 signal이 끊기면 자식 프로세스까지 끝낸다. {"progress":…} 줄은 오는 즉시 onProgress로 넘긴다. */
export function spawnEgo(script, { timeoutMs = CORNER_TIMEOUT_MS, server = '', signal, onProgress, spawnImpl = spawn } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve({ code: null, out: '시간 초과로 시작하지 않음' }); return; }
    const child = spawnImpl(server ? `ego-browser --ego-server-name=${server} nodejs` : 'ego-browser nodejs', { shell: true, windowsHide: true });
    let out = '', line = '';
    const take = (d) => { out += d.toString('utf8'); };
    child.stdout.on('data', (d) => {
      take(d);
      const lines = (line + d.toString('utf8')).split(/\r?\n/);
      line = lines.pop(); // 아직 끝나지 않은 줄
      for (const l of lines) if (onProgress && l.includes('{"progress"')) {
        try { onProgress(parseEgoProgress(l)); } catch { /* 저장이 실패해도 작업이 끝나면 결과로 다시 적는다 */ }
      }
    });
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
  const { cleanupWarning } = parseEgoProgress(out);
  if (r?.error) throw Object.assign(new Error(`ego 오류: ${r.error}`), cleanupWarning ? { cleanupWarning } : {});
  return cleanupWarning ? { ...r, cleanupWarning } : r;
}

/** 중간 기록({"progress":…}) 줄을 모두 합쳐 준다. 없으면 빈 객체, 끊긴 줄은 건너뛴다. */
export function parseEgoProgress(out) {
  const found = {};
  for (const line of String(out).split(/\r?\n/)) {
    const at = line.indexOf('{"progress"');
    if (at < 0) continue;
    try { Object.assign(found, JSON.parse(line.slice(at)).progress); } catch { /* 끊긴 줄 */ }
  }
  return found;
}

/**
 * 확인할 Notebook 계정: 환경 변수, 없으면 운영 프로필(Profile 7)에서만 SNS 계정 장부의 synkbrief-youtube 로그인 별칭. 시험 중에는 끈다.
 * 운영 프로필인데 찾지 못하면 계정 확인 없이 돌지 않게 멈춘다.
 */
export function notebookEmail(profile, { env = process.env, accountsFile = path.join(REPO_ROOT, 'docs', '마케팅', 'sns-계정.json') } = {}) {
  if (env.SYNK_RADIO_NOTEBOOK_EMAIL) return env.SYNK_RADIO_NOTEBOOK_EMAIL;
  if (profile !== EGO_PROFILE || env.NODE_TEST_CONTEXT) return null;
  const alias = String(readJson(accountsFile, {}).accounts?.['synkbrief-youtube']?.loginAlias ?? '').trim();
  if (!alias) throw new Error('Notebook 계정을 확인할 수 없습니다 — SYNK_RADIO_NOTEBOOK_EMAIL에 계정 주소를 넣으세요.');
  return alias.includes('@') ? alias : `${alias}@gmail.com`;
}

/** 실행기: submit · waitReady · download. executor(script, opts)를 주입하면 시험에서 실제 브라우저 없이 돈다. */
export function createEgoRunner({ executor = spawnEgo, profile = EGO_PROFILE, space = `${profile.toLowerCase().replace(/[^a-z0-9]+/g, '')}-synkbrief-radio`, baseDir = '.', expectedEmail = notebookEmail(profile), connectionWaitMs = accountWaitMs() } = {}) {
  const connectionMs = accountWaitMs(connectionWaitMs);
  const run = async (action, job, timeoutMs, { signal, onProgress } = {}) => {
    const { out } = await executor(buildEgoScript(action, { ...job, accountWaitMs: connectionMs, profile, space, ...(expectedEmail ? { expectedEmail } : {}) }), { timeoutMs: timeoutMs + connectionMs, signal, onProgress });
    try { return parseEgoResult(out); } catch (error) {
      const { notebookUrl, generateClicked } = parseEgoProgress(out);
      throw Object.assign(error, notebookUrl ? { notebookUrl, generateClicked: !!generateClicked } : {});
    }
  };
  return {
    connectionWaitMs: connectionMs,
    async submit({ corner, sources, prompt, onProgress }) { return run('submit', { format: corner.format, length: corner.length, sources: sources.map((f) => path.resolve(f)), prompt, timeoutMs: 5 * 60 * 1000 }, 10 * 60 * 1000, { onProgress }); },
    async waitReady({ corner, timeoutMs, signal }) { return run('check', { notebookUrl: corner.notebookUrl, timeoutMs }, timeoutMs + 60 * 1000, { signal }); },
    async download({ corner, saveAs }) {
      const target = path.resolve(baseDir, saveAs);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const downloadDir = fs.mkdtempSync(path.join(path.dirname(target), `받기_${path.basename(target)}_`));
      try {
        const r = await run('download', { notebookUrl: corner.notebookUrl, saveAs: target, downloadDir, timeoutMs: DOWNLOAD_WAIT_MS.file }, DOWNLOAD_WAIT_MS.file + RUNNER_SLACK_MS);
        // 방금 만든 빈 폴더라 시각을 보지 않는다. 크롬은 파일 시각을 서버의 옛 시각(Last-Modified)으로 맞추기도 한다.
        const got = await waitDownloadedAudio(downloadDir, { sinceMs: 0 });
        renameWithRetry(got.file, target);
        return { rawPath: target, format: got.format, size: got.size, ...(r?.cleanupWarning ? { cleanupWarning: r.cleanupWarning } : {}) };
      } finally {
        // 비었을 때만 치운다. 섞였거나 둘 이상인 파일은 사람이 볼 수 있게 남긴다.
        try { fs.rmdirSync(downloadDir); } catch { /* 남은 파일이 있음 */ }
      }
    },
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
  if (next === 'submitted' || next === 'ready') { delete corner.generateClicked; delete corner.draftNotebookUrl; }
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

/** 제출 직전 검사: 보류 코너가 아니고 사실 소스 4종(+ 있으면 00 진행 안내)과 500자 이하 지시문이 지금 디스크에 있어야 한다. 방금 읽은 값을 그대로 제출한다. */
export function readSubmission(corner, briefDir) {
  if (corner.held) throw new Error('보류(held)된 코너입니다 — 브리프 카드를 보강한 뒤 다시 하세요.');
  // 00 진행 안내는 2026-12-06에 더했다. 그 전에 쓴 브리프 폴더(안내 없음)는 사실 소스 4종만 올린다.
  // 다만 지시문이 00 안내를 가리키면 안내 파일이 꼭 있어야 한다(없는 소스를 따르라는 지시로 만들지 않게).
  const present = (f) => fs.existsSync(f) && !!fs.readFileSync(f, 'utf8').trim();
  const promptFile = path.join(briefDir, 'focus_prompt.txt');
  const prompt = fs.existsSync(promptFile) ? fs.readFileSync(promptFile, 'utf8') : '';
  if (!prompt.trim()) throw new Error('focus_prompt.txt가 없거나 비었습니다.');
  const guideFile = path.join(briefDir, GUIDE_SOURCE_FILE);
  const needsGuide = prompt.includes(GUIDE_SOURCE_FILE.replace(/\.txt$/, ''));
  if (needsGuide && !present(guideFile)) throw new Error(`focus_prompt.txt가 ${GUIDE_SOURCE_FILE}를 따르라고 하는데 그 파일이 없거나 비었습니다 — 브리프를 다시 쓰세요.`);
  const sources = SOURCE_FILES.map((f) => path.join(briefDir, f)).filter((f) => path.basename(f) !== GUIDE_SOURCE_FILE || needsGuide || present(f));
  const missing = sources.filter((f) => !present(f));
  if (missing.length) throw new Error(`소스 파일이 없거나 비었습니다: ${missing.map((f) => path.basename(f)).join(', ')}`);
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
          delete corner.generateClicked;
          // 중간에 프로세스가 죽어도 다시 만들지 않게, 주소와 「지금 생성」을 누른 것을 듣는 즉시 적는다.
          const onProgress = (p) => {
            if (!p.notebookUrl) return;
            if (p.generateClicked) updateCorner(state, corner.index, 'submitted', { notebookUrl: p.notebookUrl, createdAt: now().toISOString(), generateClicked: true });
            else corner.draftNotebookUrl = p.notebookUrl;
            save();
          };
          const { notebookUrl } = await runner.submit({ corner, ...submission, onProgress });
          if (!notebookUrl) throw new Error('Notebook 주소를 받지 못했습니다.');
          advance(state, corner.index, 'submitted', { notebookUrl, createdAt: now().toISOString() });
          save();
        }
        if (action === 'generate' || action === 'check_submitted') {
          if (corner.state !== 'ready') {
            stage = 'wait';
            const { ready, failed } = await withTimeout((signal) => runner.waitReady({ corner, timeoutMs, signal }), timeoutMs + WAIT_BUFFER_MS + (runner.connectionWaitMs || 0), `코너 ${corner.index} 생성 대기`);
            if (failed) throw Object.assign(new Error('Notebook이 생성 실패를 알렸습니다.'), { deadNotebook: true });
            if (!ready) throw Object.assign(new Error('생성이 끝나지 않았습니다.'), { deadNotebook: !!corner.generateClicked }); // 눌렀다고만 적힌 Notebook은 한 번 기다려 안 되면 버린다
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
            if (r.cleanupWarning) log({ corner: corner.index, cleanupWarning: r.cleanupWarning });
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
        if (stage === 'submit') {
          const clickedUrl = error.generateClicked ? error.notebookUrl : corner.generateClicked ? corner.notebookUrl : null;
          delete corner.generateClicked;
          if (clickedUrl) Object.assign(corner, { notebookUrl: clickedUrl, createdAt: now().toISOString(), generateClicked: true });
          else if (error.notebookUrl) corner.draftNotebookUrl = error.notebookUrl; // 생성 전에 멈춘 빈 Notebook(사람이 찾을 수 있게 주소만 남긴다)
        }
        // 생성 실패가 확실하거나 같은 Notebook 확인이 두 번 실패하면 그 주소를 버리고 새로 만든다.
        if (stage === 'wait') {
          corner.waitFailures = (corner.waitFailures || 0) + 1;
          if (error.deadNotebook || corner.waitFailures >= 2) { delete corner.notebookUrl; delete corner.waitFailures; delete corner.generateClicked; }
        }
        corner.failedRank = Math.max(corner.failedRank || STAGE_RANK[corner.failedAt] || 0, STAGE_RANK[stage] || 0);
        updateCorner(state, corner.index, 'failed', { reason: `${stage}: ${error.message}`, failedAt: stage });
        save();
        log({ corner: corner.index, failed: stage, error: error.message, retries: corner.retries, ...(error.notebookUrl ? { notebookUrl: error.notebookUrl } : {}), ...(error.cleanupWarning ? { cleanupWarning: error.cleanupWarning } : {}) });
      }
    }
  }
  return { status: 'ok', summary, state };
}

export const defaultStatePath = (episodeDir) => path.join(episodeDir, 'episode_state.json');
export const homeDir = () => os.homedir();
