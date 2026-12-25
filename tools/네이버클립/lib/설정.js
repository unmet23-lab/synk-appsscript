'use strict';
/**
 * 네이버 클립 자동화 공용 설정과 도우미.
 *
 * - 공개 저장소다. Aside 계정 칸(u0:… / u1:…)과 이메일, 비밀번호는 여기 적지 않는다.
 *   런타임에 ~/SYNK_보안/naver_clip_accounts.json(환경변수 SYNK_NAVER_CLIP_ACCOUNTS로 바꿀 수 있음)에서 읽는다.
 * - 장부는 docs/마케팅/SHIFT_네이버클립_기획_20261204/자동화_장부.json이 정본이고, 저장은 .tmp → rename으로 원자적으로 한다.
 *
 * 비밀 파일 모양(예시, 실제 값은 저장소에 두지 않는다):
 * {
 *   "channels": {
 *     "shift": { "asideAccount": "u<번호>:<프로필 id>", "sessionsRoot": "C:/Users/<나>/.aside/u/<번호>/sessions" },
 *     "brief": { "asideAccount": "u<번호>:<프로필 id>", "sessionsRoot": "C:/Users/<나>/.aside/u/<번호>/sessions" }
 *   }
 * }
 * 채널마다 blogId · clipHandle · blogCategory · clipCat1 · clipCat2를 함께 적으면 아래 CHANNEL_DEFAULTS를 덮어쓴다.
 */
const fs = require('node:fs');
const os = require('node:os');
const { 공용임시 } = require('../../lib/공용임시.js');
const net = require('node:net');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { startBrowser, asideRunning, startLock } = require('../../lib/브라우저시작.cjs');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const PLAN_DIR_REL = 'docs/마케팅/SHIFT_네이버클립_기획_20261204';
const LEDGER_PATH = path.join(REPO_ROOT, ...PLAN_DIR_REL.split('/'), '자동화_장부.json');
const DEFAULT_ACCOUNTS_PATH = path.join(os.homedir(), 'SYNK_보안', 'naver_clip_accounts.json');
const DEFAULT_LOCK_PATH = path.join(공용임시(), 'synk-naver-clip.lock');
const ASIDE_EXE = 'C:\\Program Files\\Aside\\Application\\Aside.exe';
const ASIDE_PORT = 21420;
// 크로미움은 뒤에 있는 탭을 「유휴」 차례와 절전으로 낮춘다. 자동화는 늘 뒤에 있는 탭에서 돌아, PC가 붐비면 한 단계가 30초, 120초 한도에 끝났다(12-25).
// 두 번째 인수가 그 낮추기만 끈다. 뒤 탭의 타이머를 늦추는 절약은 그대로 둔다.
const ASIDE_ARGS = ['--profile-directory=Default', '--disable-renderer-backgrounding'];
const CHANNELS = ['shift', 'brief'];

/** 공개 정보만 담은 채널 기본값(블로그 주소와 클립 핸들은 이미 공개된 값이다). */
const CHANNEL_DEFAULTS = {
  shift: {
    blogId: 'shiftclass',
    clipHandle: '@synkshift_ai',
    blogCategory: '커리큘럼·수업 자료',
    clipCat1: '테크',
    clipCat2: '인터넷, AI',
    sourcePrefix: 'yuhobuilds_',
  },
  brief: {
    blogId: 'synkshift',
    clipHandle: '@synkbrief',
    blogCategory: '작업 기록',
    clipCat1: '테크',
    clipCat2: '인터넷, AI',
    sourcePrefix: 'synkbrief_',
  },
};

function accountsPath(customPath) {
  return customPath || process.env.SYNK_NAVER_CLIP_ACCOUNTS || DEFAULT_ACCOUNTS_PATH;
}

/** 로컬 비밀 JSON을 읽고 채널 구조를 검증한다. 채널 기본값과 합친 설정을 돌려준다. */
function loadAccounts(customPath) {
  const p = accountsPath(customPath);
  const guide = `네이버 클립 계정 설정 파일을 만들어 주세요: ${p}\n`
    + '  모양: {"channels":{"shift":{"asideAccount":"u<번호>:<프로필 id>","sessionsRoot":"<~/.aside/u/<번호>/sessions>"},"brief":{...}}}\n'
    + '  (공개 저장소에는 넣지 않습니다. 경로는 환경변수 SYNK_NAVER_CLIP_ACCOUNTS로 바꿀 수 있습니다.)';
  let raw;
  try {
    raw = fs.readFileSync(p, 'utf8');
  } catch (e) {
    const err = new Error(`네이버 클립 계정 설정 파일이 없습니다.\n${guide}`);
    err.code = 'ACCOUNTS_MISSING';
    throw err;
  }
  let data;
  try {
    data = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (e) {
    const err = new Error(`네이버 클립 계정 설정 파일이 올바른 JSON이 아닙니다(${e.message}).\n${guide}`);
    err.code = 'ACCOUNTS_INVALID';
    throw err;
  }
  const channels = data && typeof data === 'object' ? data.channels : null;
  if (!channels || typeof channels !== 'object') {
    const err = new Error(`계정 설정에 "channels" 칸이 없습니다.\n${guide}`);
    err.code = 'ACCOUNTS_INVALID';
    throw err;
  }
  const out = {};
  for (const ch of CHANNELS) {
    const c = channels[ch];
    if (!c) continue;
    if (typeof c.asideAccount !== 'string' || !/^u\d+(?::[\w-]+)?$/.test(c.asideAccount)) {
      const err = new Error(`계정 설정의 channels.${ch}.asideAccount가 비었거나 형식(u<번호> 또는 u<번호>:<프로필 id>)이 아닙니다.\n${guide}`);
      err.code = 'ACCOUNTS_INVALID';
      throw err;
    }
    if (typeof c.sessionsRoot !== 'string' || !c.sessionsRoot.trim()) {
      const err = new Error(`계정 설정의 channels.${ch}.sessionsRoot가 비었습니다(Aside 세션 폴더, 예: ~/.aside/u/<번호>/sessions).\n${guide}`);
      err.code = 'ACCOUNTS_INVALID';
      throw err;
    }
    out[ch] = { ...CHANNEL_DEFAULTS[ch], ...c, sessionsRoot: path.normalize(c.sessionsRoot.replace(/^~(?=[\\/])/, os.homedir())) };
  }
  if (!Object.keys(out).length) {
    const err = new Error(`계정 설정에 shift · brief 채널이 하나도 없습니다.\n${guide}`);
    err.code = 'ACCOUNTS_INVALID';
    throw err;
  }
  return out;
}

function loadLedger(customPath) {
  const p = customPath || LEDGER_PATH;
  const ledger = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  if (!ledger || !Array.isArray(ledger.items)) throw new Error(`장부 형식이 올바르지 않습니다(items 배열 없음): ${p}`);
  if (!Array.isArray(ledger.excludePrefixes)) ledger.excludePrefixes = [];
  return ledger;
}

/** 같은 폴더의 .tmp 파일에 쓰고 rename으로 갈아 끼운다. */
function writeFileAtomic(p, text) {
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text);
  try {
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 이미 없음 */ }
    throw e;
  }
}

function saveLedgerAtomic(ledger, customPath) {
  const p = customPath || LEDGER_PATH;
  writeFileAtomic(p, JSON.stringify(ledger, null, 2) + '\n');
  return p;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/**
 * 파일 잠금으로 클립 자동화 실행을 하나씩만 돌린다. staleMs보다 오래된 잠금은 죽은 실행이 남긴 것으로 보고 회수한다.
 * 잠금을 얻지 못하면 code === 'LOCKED' 오류를 던진다.
 */
async function withClipLock(fn, { lockPath = DEFAULT_LOCK_PATH, staleMs = 20 * 60 * 1000 } = {}) {
  const tryAcquire = () => {
    const fd = fs.openSync(lockPath, 'wx');
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    fs.closeSync(fd);
  };
  try {
    tryAcquire();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let stale = false;
    try {
      const st = fs.statSync(lockPath);
      stale = Date.now() - st.mtimeMs > staleMs;
    } catch {
      stale = true; // 그 사이에 풀렸다
    }
    if (!stale) {
      const err = new Error(`다른 네이버 클립 자동화가 실행 중입니다(잠금: ${lockPath})`);
      err.code = 'LOCKED';
      throw err;
    }
    try { fs.unlinkSync(lockPath); } catch { /* 이미 없음 */ }
    try {
      tryAcquire();
    } catch (e2) {
      if (e2.code === 'EEXIST') {
        const err = new Error(`다른 네이버 클립 자동화가 잠금을 먼저 회수했습니다(잠금: ${lockPath})`);
        err.code = 'LOCKED';
        throw err;
      }
      throw e2;
    }
  }
  try {
    return await fn();
  } finally {
    try { fs.unlinkSync(lockPath); } catch { /* 이미 없음 */ }
  }
}

/** Aside 데몬(127.0.0.1:21420)이 HTTP로 답하는지, 안 되면 TCP 연결만이라도 되는지 본다. */
async function isAsideAlive(port = ASIDE_PORT, { timeoutMs = 3000 } = {}) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: ctl.signal });
      return res.status > 0;
    } finally {
      clearTimeout(t);
    }
  } catch {
    return new Promise((resolve) => {
      const sock = net.connect({ host: '127.0.0.1', port });
      const done = (v) => { sock.destroy(); resolve(v); };
      sock.setTimeout(timeoutMs, () => done(false));
      sock.once('connect', () => done(true));
      sock.once('error', () => done(false));
    });
  }
}

function defaultLocalStatePath() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'Aside', 'User Data', 'Local State');
}

/**
 * Aside 2.0.2649.138은 두 프로필을 동시에 복원하면 0x80000003으로 죽는다.
 * Local State의 profile.last_active_profiles가 2개 이상이면 ["Default"]로 정리한다. 쿠키와 사용자 데이터는 건드리지 않는다.
 * 돌려주는 값: { changed, before, after, reason? }
 */
function fixAsideLocalState(localStatePath = defaultLocalStatePath()) {
  let raw;
  try {
    raw = fs.readFileSync(localStatePath, 'utf8');
  } catch {
    return { changed: false, reason: 'missing' };
  }
  let data;
  try {
    data = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    return { changed: false, reason: 'invalid-json' };
  }
  const before = data && data.profile && Array.isArray(data.profile.last_active_profiles)
    ? [...data.profile.last_active_profiles] : [];
  if (before.length < 2) return { changed: false, before, after: before };
  data.profile.last_active_profiles = ['Default'];
  writeFileAtomic(localStatePath, JSON.stringify(data));
  return { changed: true, before, after: ['Default'] };
}

/** Aside 본체가 켜져 있는가. 크로미움은 켜져 있는 동안만 프로필 폴더에 lockfile을 두고, 본체가 죽어도 Windows가 치운다. */
function isAsideOpen({ platform = process.platform, statePath = defaultLocalStatePath() } = {}) {
  return platform !== 'win32' || fs.existsSync(path.join(path.dirname(statePath), 'lockfile'));
}

/**
 * 데몬이 느려도 열린 Aside를 재실행하거나 실행 중인 프로필 설정을 덮지 않는다.
 * 데몬은 본체가 꺼져도 혼자 남아 답하므로, 본체까지 켜져 있을 때만 이미 준비된 것으로 본다(12-25).
 */
async function ensureAsideReady({ exePath = ASIDE_EXE, port = ASIDE_PORT, waitMs = 25000, log = console.log,
  open = isAsideOpen, alive = isAsideAlive, running = asideRunning, start = startBrowser, prepare = fixAsideLocalState,
  pause = sleep, lock = () => startLock('aside') } = {}) {
  if (open() && await alive(port)) return { alreadyRunning: true };
  const hold = lock();
  let started = false;
  try {
    if (!hold.busy && !(await running())) {
      if (!fs.existsSync(exePath)) throw new Error(`Aside 실행 파일을 찾지 못했습니다: ${exePath}`);
      const fix = prepare?.();
      if (fix?.changed) log(`Aside Local State 정리: ${JSON.stringify(fix.before)} → ["Default"]`);
      await start(exePath, ASIDE_ARGS);
      started = true;
    }
  } finally {
    if (!hold.busy) hold.풀기();
  }
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await pause(1000);
    if (await alive(port)) return started ? { alreadyRunning: false, started: true } : { alreadyRunning: true };
  }
  throw new Error(`Aside가 열려 있지만 ${Math.round(waitMs / 1000)}초 안에 127.0.0.1:${port}가 답하지 않았습니다`);
}

/**
 * 계정(u<번호>:<프로필 id>)의 브라우저 프로필이 데몬에 붙어 있는가. 조회가 안 되거나 답에 그 프로필이 없으면 null(모름)이다.
 * isAsideAlive는 데몬이 답하는지만 본다. 데몬이 멀쩡해도 프로필이 끊겨 있으면 모든 repl이 「not connected to the daemon」으로 끝난다.
 */
async function isAsideProfileConnected(account, { execute = promisify(execFile), timeoutMs = 30000 } = {}) {
  try {
    const { stdout } = await execute('aside', ['host', 'profiles', '--account', account, '--json'],
      { windowsHide: true, timeout: timeoutMs });
    const id = String(account).split(':')[1];
    const row = JSON.parse(stdout).profiles.find((p) => p.profileId === id);
    return typeof row?.connected === 'boolean' ? row.connected : null;
  } catch {
    return null;
  }
}

/**
 * Aside를 준비하고 이 계정의 프로필이 데몬에 붙을 때까지 기다린다.
 * 붐비는 PC에서는 연결이 잠깐씩 끊긴다(12-20~25에 88번, 가운데 42초, 열에 아홉은 234초 안에 저절로 돌아왔다).
 * 그보다 오래 안 붙으면 창을 새로 열어도 소용없고 Aside를 껐다 켜야 풀린다(12-25). 다른 세션의 탭까지 닫히므로 여기서는 끄지 않고 알린다.
 */
async function waitAsideProfile(account, { waitMs = 240000, ensure = ensureAsideReady,
  connected = isAsideProfileConnected, pause = sleep, now = Date.now, log = () => {} } = {}) {
  const until = now() + waitMs;
  await ensure({ log, waitMs, prepare: null }); // 다른 프로필도 쓰는 앱이라 네이버 전용 정리는 하지 않는다
  for (;;) {
    const linked = await connected(account);
    if (linked) return;
    if (now() >= until) {
      if (linked === null) return; // 끝내 물을 수 없었으면 막지 않는다. 정말 끊겼다면 그다음 실행이 까닭을 말한다
      throw Object.assign(new Error('Aside는 켜져 있지만 이 프로필의 연결이 돌아오지 않았습니다'), { code: 'ASIDE_PROFILE_OFFLINE' });
    }
    await pause(5000);
  }
}

/** sessionsRoot 아래 최대 2단계에서 markerName 파일이 있는 폴더를 찾는다. */
function findMarkerDirs(sessionsRoot, markerName) {
  const found = [];
  const scan = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isFile() && e.name === markerName) found.push(dir);
    }
    if (depth >= 2) return;
    for (const e of entries) {
      if (e.isDirectory()) scan(path.join(dir, e.name), depth + 1);
    }
  };
  scan(sessionsRoot, 0);
  return found;
}

/** srcPath를 dir/dstName으로 .tmp → rename 스테이징한다. */
function stageFileInto(dir, srcPath, dstName) {
  const dst = path.join(dir, dstName);
  const tmp = `${dst}.staging.tmp`;
  fs.copyFileSync(srcPath, tmp);
  fs.renameSync(tmp, dst);
  return dst;
}

/**
 * Aside REPL로 스크립트를 돌린다.
 * stageFiles: [{ markerName, srcPath, dstName }] — 스크립트가 세션 폴더에 markerName 파일을 쓰면,
 * Node 타이머(200ms)가 sessionsRoot 하위 2단계까지 찾아 그 폴더에 dstName으로 원자적 스테이징한다.
 * Aside는 세션 폴더 밖 파일을 읽지 못하므로(「escapes the session directory」) 이 길로 넘긴다.
 * 돌려주는 값: { code, stdout, stderr, staged: [경로…], timedOut }
 */
function runAsideScript({ accountId, sessionsRoot, scriptText, stageFiles = [], timeoutMs = 210000, asideBin = 'aside', log = () => {} }) {
  if (!accountId) throw new Error('runAsideScript: accountId가 필요합니다');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-naver-clip-'));
  const jsFile = path.join(tmpDir, 'run.js');
  fs.writeFileSync(jsFile, scriptText);
  const startedAt = Date.now();
  const pending = stageFiles.map((s) => ({ ...s, done: false }));
  const staged = [];

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let finished = false;
    const child = spawn(asideBin, ['repl', '--account', accountId, '--file', jsFile], {
      windowsHide: true,
      shell: process.platform === 'win32',
    });
    child.stdout.on('data', (d) => { const s = d.toString(); stdout += s; log(s); });
    child.stderr.on('data', (d) => { const s = d.toString(); stderr += s; log(s); });

    const poller = pending.length && sessionsRoot ? setInterval(() => {
      for (const s of pending) {
        if (s.done) continue;
        for (const dir of findMarkerDirs(sessionsRoot, s.markerName)) {
          // 이번 실행보다 먼저 남은 마커는 무시한다(지난 실행 찌꺼기).
          let mt = 0;
          try { mt = fs.statSync(path.join(dir, s.markerName)).mtimeMs; } catch { continue; }
          if (mt + 2000 < startedAt) continue;
          try {
            staged.push(stageFileInto(dir, s.srcPath, s.dstName));
            s.done = true;
            break;
          } catch (e) {
            log(`스테이징 실패(${s.dstName}): ${e.message}\n`);
          }
        }
      }
      if (pending.every((s) => s.done)) clearInterval(poller);
    }, 200) : null;

    const killer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch { /* 이미 끝남 */ }
    }, timeoutMs);

    const finish = (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(killer);
      if (poller) clearInterval(poller);
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* 남아도 무해 */ }
      resolve({ code: timedOut ? 124 : code, stdout, stderr, staged, timedOut });
    };
    child.on('error', (e) => { stderr += String(e.message); finish(127); });
    child.on('close', (code) => finish(code ?? 1));
  });
}

/** 비로그인으로 공개 글을 읽어 짜임을 센다. */
async function verifyBlogPublic(blogId, logNo, { expectOgLink = false, expectShareUrl = '', minImages = 0, minSectionTitles = 0, fetchImpl = fetch } = {}) {
  const url = `https://blog.naver.com/PostView.naver?blogId=${encodeURIComponent(blogId)}&logNo=${encodeURIComponent(logNo)}`;
  const out = { url, ok: false, status: 0, sectionTitles: 0, images: 0, ogLinks: 0, oembeds: 0, leftoverMarks: 0, hasShareUrl: null, problems: [] };
  let html = '';
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
    out.status = res.status;
    html = await res.text();
  } catch (e) {
    out.problems.push(`조회 실패: ${e.message}`);
    return out;
  }
  const count = (re) => (html.match(re) || []).length;
  out.sectionTitles = count(/se-component se-sectionTitle/g) || count(/se-sectionTitle/g);
  out.images = count(/se-image-resource/g);
  out.ogLinks = count(/se-component se-oglink/g) || count(/se-oglink/g);
  out.oembeds = count(/se-component se-oembed/g) || count(/se-oembed/g);
  out.leftoverMarks = count(/〔그림/g);
  if (expectShareUrl) out.hasShareUrl = html.includes(expectShareUrl);

  if (out.status !== 200) out.problems.push(`HTTP ${out.status}`);
  if (out.sectionTitles < Math.max(1, minSectionTitles)) out.problems.push(`소제목 ${out.sectionTitles}개`);
  if (out.images < minImages) out.problems.push(`이미지 ${out.images}개(기준 ${minImages})`);
  if (expectOgLink && out.ogLinks + out.oembeds < 1) out.problems.push('링크 카드 없음');
  if (out.leftoverMarks) out.problems.push(`〔그림 표시 ${out.leftoverMarks}곳 남음`);
  if (expectShareUrl && !out.hasShareUrl) out.problems.push(`공유 주소 ${expectShareUrl} 없음`);
  out.ok = out.problems.length === 0;
  return out;
}

function cleanInline(s) {
  return String(s)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 $2')
    .trim();
}

/**
 * 블로그글_*.md 원고를 { title, blocks, tags }로 푼다.
 * blocks: heading(## 소제목) · para(문단, 목록 줄은 줄마다 한 문단) · image(〔그림N〕, slotIndex = N)
 */
function parseBlogMarkdown(mdText) {
  const lines = String(mdText).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let title = '';
  const blocks = [];
  let tags = [];
  let buf = [];
  const flush = () => {
    if (!buf.length) return;
    const text = buf.join(' ').trim();
    if (text) blocks.push({ type: 'para', text });
    buf = [];
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { flush(); continue; }
    let m;
    if (!title && (m = /^#\s+(.+)$/.exec(line))) { title = cleanInline(m[1]); continue; }
    if ((m = /^#{2,3}\s+(.+)$/.exec(line))) { flush(); blocks.push({ type: 'heading', text: cleanInline(m[1]) }); continue; }
    if ((m = /^〔그림\s*(\d+)〕$/.exec(line))) {
      flush();
      blocks.push({ type: 'image', text: `〔그림${m[1]}〕`, slotIndex: Number(m[1]) });
      continue;
    }
    if ((m = /^(?:태그|해시태그)\s*[:：]\s*(.+)$/.exec(line))) {
      flush();
      tags = (m[1].match(/#?[^\s#,`]+/g) || []).map((t) => t.replace(/^#/, '')).filter(Boolean);
      continue;
    }
    if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      flush();
      blocks.push({ type: 'para', text: cleanInline(line.replace(/^[-*]\s+/, '')) });
      continue;
    }
    const quoted = line.replace(/^>\s?/, '');
    buf.push(cleanInline(quoted));
  }
  flush();
  return { title, blocks, tags };
}

/** 클립_업로드_패키지.md에서 클립 제목, 설명란, 해시태그, 〔그림N〕 경로를 꺼낸다. */
function parseUploadPackage(mdText) {
  const text = String(mdText).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const section = (name) => {
    const re = new RegExp(`^##\\s+${name}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'm');
    const m = re.exec(text);
    return m ? m[1] : '';
  };
  const codeIn = (s) => {
    const m = /```[^\n]*\n([\s\S]*?)\n```/.exec(s);
    return m ? m[1].trim() : '';
  };
  const title = codeIn(section('클립 제목'));
  const description = codeIn(section('클립 설명란'));
  const tagSec = section('해시태그');
  const firstTagLine = tagSec.split('\n').find((l) => /#\S/.test(l) && !/^\s*-\s*\*\*/.test(l)) || '';
  const hashtags = (firstTagLine.match(/#[^\s`#,]+/g) || []);
  const images = {};
  const imgRe = /〔그림(\d+)〕\s*`([^`]+)`/g;
  let m;
  while ((m = imgRe.exec(text))) {
    if (!images[m[1]]) images[m[1]] = m[2];
  }
  return { title, description, hashtags, images };
}

function kstParts(date) {
  const k = new Date(date.getTime() + 9 * 3600 * 1000);
  return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate() };
}

/** 채널의 마지막 예약일과 오늘(KST) 중 늦은 날의 다음 날 19:00 KST. */
function nextScheduleSlot(ledger, channel, now = new Date()) {
  let latest = now;
  for (const it of ledger.items || []) {
    if (it.channel !== channel || !it.scheduledAt) continue;
    const d = new Date(it.scheduledAt);
    if (!Number.isNaN(d.getTime()) && d > latest) latest = d;
  }
  const p = kstParts(latest);
  const next = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
  const y = next.getUTCFullYear();
  const mo = next.getUTCMonth() + 1;
  const d = next.getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    iso: `${y}-${pad(mo)}-${pad(d)}T19:00:00+09:00`,
    dateLabel: `${mo}월 ${d}일`,
    dateText: `${y}.${pad(mo)}.${pad(d)}`,
    hour: '19',
    min: '00',
  };
}

const PASS_VERDICTS = new Set(['통과', '작은 흠', '작은흠']);

function isFinalCheckPass(j) {
  if (!j || typeof j !== 'object') return false;
  return PASS_VERDICTS.has(j.결과) || PASS_VERDICTS.has(j.판정) || j.pass === true;
}

function normRel(p) { return String(p || '').replace(/\\/g, '/').replace(/\/+$/, ''); }

/** 최종 확인 통과·작은 흠(미흡 제외)이고 제외 접두어에 걸리지 않으며 아직 장부에 없는 편(최신 날짜 우선). */
function findReadyCandidates(repoRoot, ledger) {
  const base = path.join(repoRoot, 'docs', '마케팅');
  const registered = new Set((ledger.items || []).map((it) => normRel(it.sourceDir)));
  const excludes = ledger.excludePrefixes || [];
  const out = [];
  let names = [];
  try { names = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return out; }
  const dateKey = (n) => { const m = /(\d{8})$/.exec(n); return m ? m[1] : '00000000'; };
  for (const ch of CHANNELS) {
    const prefix = CHANNEL_DEFAULTS[ch].sourcePrefix;
    const sorted = names.filter((n) => n.startsWith(prefix)).sort((a, b) => dateKey(b).localeCompare(dateKey(a)) || b.localeCompare(a));
    for (const name of sorted) {
      const rest = name.slice(prefix.length);
      const sourceDir = `docs/마케팅/${name}`;
      const excludedBy = excludes.find((p) => rest.startsWith(p) || name.startsWith(p));
      if (excludedBy) continue;
      if (registered.has(sourceDir)) continue;
      let check;
      try {
        check = JSON.parse(fs.readFileSync(path.join(base, name, '게시', '최종확인.json'), 'utf8').replace(/^\uFEFF/, ''));
      } catch { continue; }
      if (!isFinalCheckPass(check)) continue;
      out.push({ channel: ch, name, sourceDir });
    }
  }
  return out;
}

/** 제외 접두어에 걸린(수동 확인) 편 이름. 드라이런 보고용. */
function findExcluded(repoRoot, ledger) {
  const base = path.join(repoRoot, 'docs', '마케팅');
  const excludes = ledger.excludePrefixes || [];
  let names = [];
  try { names = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
  const out = [];
  for (const ch of CHANNELS) {
    const prefix = CHANNEL_DEFAULTS[ch].sourcePrefix;
    for (const name of names.filter((n) => n.startsWith(prefix))) {
      const rest = name.slice(prefix.length);
      const by = excludes.find((p) => rest.startsWith(p) || name.startsWith(p));
      if (by) out.push({ channel: ch, name, excludedBy: by });
    }
  }
  return out;
}

/** tools/lib/텔레그램보내기.js가 있을 때만 1통 보낸다. 실패해도 본 작업에는 영향을 주지 않는다. */
async function notifyTelegram(text, { silent = false } = {}) {
  const modPath = path.join(REPO_ROOT, 'tools', 'lib', '텔레그램보내기.js');
  if (!fs.existsSync(modPath)) return { ok: false, skipped: 'module-missing' };
  try {
    const tg = require(modPath);
    return await tg.보내기(tg.기본대상, text, { silent });
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** 아주 작은 인자 풀이: 값 받는 인자 이름 목록을 받는다. */
function parseArgs(argv, valued = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    if (valued.includes(key)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a}에는 값이 필요합니다`);
      out[key] = v;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

module.exports = {
  notifyTelegram,
  parseArgs,
  REPO_ROOT,
  PLAN_DIR_REL,
  LEDGER_PATH,
  DEFAULT_ACCOUNTS_PATH,
  DEFAULT_LOCK_PATH,
  ASIDE_EXE,
  ASIDE_PORT,
  CHANNELS,
  CHANNEL_DEFAULTS,
  accountsPath,
  loadAccounts,
  loadLedger,
  saveLedgerAtomic,
  writeFileAtomic,
  sleep,
  withClipLock,
  isAsideAlive,
  defaultLocalStatePath,
  fixAsideLocalState,
  isAsideOpen,
  ensureAsideReady,
  isAsideProfileConnected,
  waitAsideProfile,
  findMarkerDirs,
  stageFileInto,
  runAsideScript,
  verifyBlogPublic,
  parseBlogMarkdown,
  parseUploadPackage,
  nextScheduleSlot,
  isFinalCheckPass,
  findReadyCandidates,
  findExcluded,
  normRel,
};
