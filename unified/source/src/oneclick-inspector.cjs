'use strict';
// 솔리오 점검실 원클릭의 본체 점검(2026-12-07 설계: docs/디자인/솔리오_점검실사무실원클릭_20261207/설계.md 0절 P1-5 · 6 · 7 · 10 · 12, P2-3).
// - run({scope}): AI 도구 5종(claude · codex · gemini/agy · node · git)의 설치와 판, 구독 로그인 상태를 합치고(ai-runtime),
//   등록 폴더의 Git 저장소에서 비밀키처럼 보이는 파일 이름과 AI · 개발 캐시 크기를 잰다(pc-hygiene). 읽기만 하고 아무것도 지우거나 바꾸지 않는다.
// - refreshOffice({target}): 사무실 원클릭의 SNS 상태를 이 PC의 진단 도구(tools/계정건강.js --요약쓰기)로 최신화한다.
//   설치판은 운영 사본만 쓰고, 볼 계정(viewers.json)만 띄우며, 같은 대상은 한 번에 하나만 돈다. 방문자는 외부 API 부담 때문에 띄우지 않는다.
// - 로그인 묶음(synk_user_id + sessionGeneration)을 시작과 끝에 모두 본다. 결과는 그 묶음의 메모리에만 두고 계정이 바뀌면 비운다.
// - 화면으로 가는 값에는 절대 경로, 이메일, 토큰, 파일 내용이 없다. 저장소는 폴더 이름, 파일은 저장소 안 상대 경로만 넘긴다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { candidatePaths, commandFor, stripAnsi } = require('./subscription-common.cjs');
const { defaultViewersFile } = require('./sns-health.cjs');
const { ID } = require('./site-visits.cjs');

const SCOPES = Object.freeze(['ai-runtime', 'pc-hygiene', 'all']);
const TARGETS = Object.freeze(['sns', 'visits']);
const LIMITS = Object.freeze({
  versionMs: 5000, versionBytes: 8 * 1024,
  gitMs: 4000, gitBytes: 256 * 1024, repos: 8, secretItems: 20,
  cacheDepth: 6, cacheEntries: 3000, cacheMs: 2500,
  refreshMs: 25000, refreshBytes: 1024 * 1024,
});
// 구독 판의 공급자 이름과 도구 이름의 짝. node · git은 로그인이 없다
const TOOLS = Object.freeze([
  { id: 'claude', label: 'Claude', bins: ['claude'], service: 'claude' },
  { id: 'codex', label: 'Codex', bins: ['codex'], service: 'gpt' },
  { id: 'gemini', label: 'Gemini', bins: ['gemini', 'agy'], service: 'gemini' },
  { id: 'node', label: 'Node.js', bins: ['node'], service: null },
  { id: 'git', label: 'Git', bins: ['git'], service: null },
]);
const fail = code => ({ ok: false, code });
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ── 볼 계정(viewers.json): 계정 건강 · 방문자 분석 · 시스템 건강과 같은 목록이다 ── */
function viewerAllowed(viewersFile, account, fsImpl = fs) {
  const id = isObject(account) ? account.synk_user_id : null;
  if (!viewersFile || typeof id !== 'string' || !ID.test(id)) return false;
  try {
    const v = JSON.parse(fsImpl.readFileSync(viewersFile, 'utf8'));
    return Array.isArray(v?.synk_user_ids) && v.synk_user_ids.some(x => typeof x === 'string' && ID.test(x) && x === id);
  } catch { return false; }
}

/* ── 비밀키처럼 보이는 파일 이름. 내용은 읽지 않고 이름만 본다 ── */
// Git에는 이 후보 경로만 묻는다. 저장소 전체 목록(수만 개)을 받으면 출력 상한에 걸려 「확인 못함」이 된다
const SECRET_PATHSPECS = Object.freeze([
  ':(glob,icase)**/.env',
  ':(glob,icase)**/.env.*',
  ':(glob,icase)**/*.pem',
  ':(glob,icase)**/*.key',
  ':(glob,icase)**/*.p12',
  ':(glob,icase)**/*.pfx',
  ':(glob,icase)**/id_rsa',
  ':(glob,icase)**/id_ed25519',
  ':(glob,icase)**/credentials*',
  ':(glob,icase)**/service-account*',
  ':(glob,icase)**/*secret*.json',
  ':(glob,icase)**/*token*.json',
]);
const ENV_SAMPLES = new Set(['.env.example', '.env.sample', '.env.template']);
const ENV_SAMPLE_TAIL = /\.(?:example|sample|template|dist|defaults|schema|types)$/;
// credentials · service-account로 시작해도 소스 · 문서 · 그림 파일(CredentialsForm.tsx 등)은 비밀값이 아니다.
// 그 밖의 확장자(.json.bak, .old, 확장자 없음 등)는 모두 비밀값 후보로 본다
const NON_SECRET_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.md', '.mdx',
  '.css', '.scss', '.less', '.html', '.htm', '.py', '.go', '.rs',
  '.java', '.kt', '.swift', '.c', '.cc', '.cpp', '.h', '.hpp',
  '.cs', '.rb', '.php', '.vue', '.svelte', '.svg', '.png', '.jpg',
  '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.map', '.lock',
]);
// 머신러닝 저장소의 토크나이저 파일(tokenizer.json, special_tokens_map.json 등)과 디자인 토큰 파일(design-tokens.json 등)만 비밀값이 아니다.
// tokens.json, deploy-tokens.json, gmail-tokens.json 같은 이름은 인증 토큰일 수 있어 잡는다
const TOKEN_FALSE = /^(?:tokenizer(?:[_.-].*)?|special_tokens_map|added_tokens|.*tokens?_config|(?:design|style|theme|ui|color|font|spacing|typography|brand)[_-]tokens)\.json$/;
function secretKind(file) {
  const name = String(file).split('/').pop().toLowerCase();
  if (name === '.env' || (name.startsWith('.env.') && !ENV_SAMPLES.has(name) && !ENV_SAMPLE_TAIL.test(name))) return 'env';
  if (name === 'id_rsa' || name === 'id_ed25519') return 'ssh-key';
  if (/\.(?:pem|key|p12|pfx)$/.test(name)) return 'key-file';
  if (name.startsWith('credentials') || name.startsWith('service-account')) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot) : '';
    return NON_SECRET_EXT.has(ext) ? null : 'credentials';
  }
  if (name.endsWith('.json') && (name.includes('secret') || (name.includes('token') && !TOKEN_FALSE.test(name)))) return 'secret-json';
  return null;
}
// 화면에 넘기는 상대 경로: 슬래시로 모으고, 위로 가거나 절대 경로면 넘기지 않는다
function relativeOnly(file) {
  const rel = String(file).replace(/\\/g, '/');
  if (!rel || rel.length > 300 || rel.startsWith('/') || /^[A-Za-z]:/.test(rel) || rel.split('/').includes('..') || /[\u0000-\u001f\u007f]/.test(rel)) return null;
  return rel;
}

/* ── 판 글 정리: 첫 줄의 판 번호만 남긴다(경로 · 계정 글이 섞이지 않게) ── */
function versionOf(stdout) {
  const text = stripAnsi(String(stdout || '')).slice(0, LIMITS.versionBytes);
  const m = /\bv?(\d+\.\d+(?:\.\d+)?(?:[-+.][0-9A-Za-z]+){0,3})/.exec(text);
  return m ? m[1].slice(0, 40) : null;
}

/* ── 캐시 자리: OS마다 알려진 곳만. 위치는 화면에 넘기지 않는다 ── */
function cacheSpots({ platform, env, home }) {
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const spots = [];
  const hf = env.HF_HOME || path.join(home, '.cache', 'huggingface');
  spots.push({ id: 'huggingface', label: 'Hugging Face 모델', dir: hf });
  if (platform === 'win32') {
    spots.push({ id: 'npm', label: 'npm 캐시', dir: path.join(local, 'npm-cache') });
    spots.push({ id: 'pip', label: 'pip 캐시', dir: path.join(local, 'pip', 'Cache') });
    spots.push({ id: 'playwright', label: 'Playwright 브라우저', dir: path.join(local, 'ms-playwright') });
  } else if (platform === 'darwin') {
    spots.push({ id: 'npm', label: 'npm 캐시', dir: path.join(home, '.npm') });
    spots.push({ id: 'pip', label: 'pip 캐시', dir: path.join(home, 'Library', 'Caches', 'pip') });
    spots.push({ id: 'playwright', label: 'Playwright 브라우저', dir: path.join(home, 'Library', 'Caches', 'ms-playwright') });
  } else {
    spots.push({ id: 'npm', label: 'npm 캐시', dir: path.join(home, '.npm') });
    spots.push({ id: 'pip', label: 'pip 캐시', dir: path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'pip') });
    spots.push({ id: 'playwright', label: 'Playwright 브라우저', dir: path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'ms-playwright') });
  }
  // OLLAMA_MODELS로 다른 곳(보통 다른 드라이브)에 옮긴 모델은 사용자가 이미 정리한 것이라 재지 않는다
  if (!env.OLLAMA_MODELS) spots.push({ id: 'ollama', label: 'Ollama 모델', dir: path.join(home, '.ollama', 'models') });
  return spots;
}

function createOneclickInspector({
  getAuthState, getOfficeRoots = async () => [], getSubscriptionsSnapshot = null, isPackaged = false,
  env = process.env, platform = process.platform, home = null, viewersFile = defaultViewersFile(),
  repoRoot = path.resolve(__dirname, '..', '..'), now = Date.now, execFileImpl = execFile, fsImpl = fs, onChanged = () => {},
} = {}) {
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState is required');
  const homeDir = home || env.USERPROFILE || env.HOME || os.homedir();
  let cache = null; // { id, generation, aiRuntime, pcHygiene, checkedAt: { aiRuntime, pcHygiene } }
  const running = new Map(); // part -> { held, promise }
  const refreshing = new Map(); // target -> { held, promise, abort }

  function login() {
    let auth = null;
    try { auth = getAuthState(); } catch { auth = null; }
    const id = auth?.signedIn === true ? auth.account?.synk_user_id : null;
    return typeof id === 'string' && id ? { id, generation: auth.sessionGeneration, account: auth.account } : null;
  }
  const sameHeld = (a, b) => !!a && !!b && a.id === b.id && a.generation === b.generation;
  const same = held => sameHeld(login(), held);
  // 같은 계정 · 같은 세대의 토큰 재발급(status 'restoring', 잠시 signedIn false)도 같은 묶음으로 본다.
  // 실제 로그아웃(signed_out) · 다른 계정 · 다른 세대는 false다
  function sameOrRestoring(held) {
    if (same(held)) return true;
    let raw = null;
    try { raw = getAuthState(); } catch { raw = null; }
    return raw?.status === 'restoring'
      && (!raw?.account?.synk_user_id || raw.account.synk_user_id === held.id)
      && (raw?.sessionGeneration === undefined || raw.sessionGeneration === held.generation);
  }
  const mine = held => (cache && sameHeld(cache, held) ? cache : null);
  function changed() { try { onChanged(); } catch { /* 알림 실패는 점검을 막지 않는다 */ } }
  const isFile = file => { try { return fsImpl.statSync(file).isFile(); } catch { return false; } };

  /* 자식 프로세스 하나. 셸 없이, 시간 · 출력 상한 안에서 */
  // signal이 끊기면 execFile이 돌던 자식을 바로 끝낸다(로그아웃 · 계정 전환 때 남의 묶음으로 도는 도구를 멈춘다)
  function exec(file, args, { timeout, maxBuffer, cwd, childEnv, verbatim = false, encoding = 'utf8', signal = null }) {
    return new Promise(resolve => {
      if (signal?.aborted) { resolve({ ok: false, code: 'ABORTED' }); return; }
      try {
        execFileImpl(file, args, {
          cwd, env: childEnv, timeout, maxBuffer, windowsHide: true, shell: false, encoding, windowsVerbatimArguments: verbatim, ...(signal ? { signal } : {}),
        }, (error, stdout) => {
          if (signal?.aborted) { resolve({ ok: false, code: 'ABORTED' }); return; }
          if (!error) { resolve({ ok: true, stdout }); return; }
          const timedOut = error.killed === true || error.code === 'ETIMEDOUT' || (error.signal && error.code == null);
          const tooBig = error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
          resolve({ ok: false, code: timedOut ? 'TIMEOUT' : tooBig ? 'TOO_LARGE' : 'FAILED' });
        });
      } catch { resolve({ ok: false, code: 'FAILED' }); }
    });
  }
  const cleanEnv = extra => {
    const out = {};
    for (const [k, v] of Object.entries(env || {})) if (!/^ELECTRON_/i.test(k)) out[k] = v;
    return { ...out, ...extra };
  };

  /* ── AI 도구 ── */
  function findBin(bins) {
    for (const bin of bins) {
      for (const file of candidatePaths(bin, { platform, env, home: homeDir })) if (path.isAbsolute(file) && isFile(file)) return file;
    }
    return null;
  }
  // 구독 판 → 서비스별 로그인 상태. 판을 못 읽었으면 null(모름)이다
  function loginStates(snapshot) {
    if (!snapshot || snapshot.ok === false || !Array.isArray(snapshot.rows)) return null;
    const out = {};
    for (const service of ['claude', 'gpt', 'gemini']) {
      const serviceRows = snapshot.rows.filter(r => isObject(r) && r.service === service);
      const states = serviceRows.map(r => r.state);
      out[service] = states.includes('needs-login') ? 'needs-login'
        : states.includes('error') ? 'error'
          : states.includes('ok') ? 'ok'
            // 다른 곳에 있다는데 그 까닭이 없으면 이 PC에서 로그아웃된 것이다(Gemini 등)
            : serviceRows.some(r => r.state === 'elsewhere' && r.awayReason === 'none') ? 'needs-login'
              : states.includes('elsewhere') ? 'elsewhere'
                : serviceRows.length === 0 ? 'unlinked' : null;
    }
    return out;
  }
  async function checkTool(tool) {
    const file = findBin(tool.bins);
    if (!file) return { status: 'missing', version: null };
    const { command, argv, verbatim } = commandFor(file, ['--version'], { platform, env });
    const got = await exec(command, argv, { timeout: LIMITS.versionMs, maxBuffer: LIMITS.versionBytes, childEnv: cleanEnv({}), verbatim, cwd: homeDir });
    // 찾았지만 답하지 않은 도구는 「미설치」가 아니라 「확인 못함」이다
    return got.ok ? { status: 'ok', version: versionOf(got.stdout) } : { status: 'unknown', version: null, reason: got.code };
  }
  async function aiRuntime() {
    // 구독 판 읽기와 CLI 확인은 서로 기다리지 않는다
    const loginsP = typeof getSubscriptionsSnapshot === 'function'
      ? Promise.resolve().then(getSubscriptionsSnapshot).then(loginStates, () => null) : Promise.resolve(null);
    const [logins, checked] = await Promise.all([loginsP, Promise.all(TOOLS.map(checkTool))]);
    const checksLogin = typeof getSubscriptionsSnapshot === 'function';
    const tools = TOOLS.map((tool, i) => {
      const authState = tool.service && logins ? logins[tool.service] ?? null : null;
      const got = checked[i];
      let judged = {};
      if (tool.service && checksLogin && got.status === 'ok') {
        // 로그인을 확인하지 못한 AI 도구는 설치만 됐다고 「정상」으로 보지 않는다
        if (authState === 'needs-login' || authState === 'error') judged = { status: 'warn' };
        else if (authState !== 'ok') {
          judged = { status: 'unknown', reason: authState === 'unlinked' ? 'LOGIN_UNLINKED' : authState === 'elsewhere' ? 'LOGIN_ELSEWHERE' : 'LOGIN_UNVERIFIED' };
        }
      }
      return { id: tool.id, label: tool.label, ...(tool.service ? { authState } : {}), ...got, ...judged };
    });
    const has = s => tools.some(t => t.status === s);
    const status = has('warn') || has('missing') ? 'warn' : has('unknown') ? 'unknown' : 'ok';
    return { status, tools };
  }

  /* ── 비밀키 위생 ── */
  // 사무실 폴더 목록을 읽지 못했으면 null(모름), 등록 폴더가 없으면 빈 목록이다
  async function officeRepos() {
    let list;
    try { list = await getOfficeRoots(); } catch { return null; }
    if (list === null || list === undefined) return null;
    const seen = new Set(), repos = [];
    for (const dir of Array.isArray(list) ? list : []) {
      if (repos.length >= LIMITS.repos) break;
      if (typeof dir !== 'string' || dir.length > 1024 || !path.isAbsolute(dir)) continue;
      const resolved = path.resolve(dir);
      const key = platform === 'win32' ? resolved.toLowerCase() : resolved;
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const st = fsImpl.lstatSync(resolved);
        if (!st.isDirectory() || st.isSymbolicLink()) continue;
        const git = fsImpl.lstatSync(path.join(resolved, '.git'));
        if (git.isSymbolicLink() || (!git.isDirectory() && !git.isFile())) continue;
      } catch { continue; }
      repos.push(resolved);
    }
    return repos;
  }
  function gitBinary() {
    // Windows는 .cmd 껍데기 없이 git.exe만 셸 없이 띄운다
    for (const file of candidatePaths('git', { platform, env, home: homeDir })) {
      if (path.isAbsolute(file) && (platform !== 'win32' || path.extname(file).toLowerCase() === '.exe') && isFile(file)) return file;
    }
    return null;
  }
  // harness-clean-git.cjs와 같은 안전 환경: 시스템 설정 · 잠금 · 자격 증명 묻기 · fsmonitor 훅을 쓰지 않는다
  const GIT_ENV = { GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
  const GIT_SAFE = ['-c', 'core.fsmonitor=false'];
  async function scanRepo(git, root) {
    const opts = { timeout: LIMITS.gitMs, maxBuffer: LIMITS.gitBytes, cwd: root, childEnv: cleanEnv(GIT_ENV), encoding: 'buffer' };
    // 인덱스에서 지운 항목(git rm --cached .env)은 「올릴 예정」이 아니다(ACMRT만. T는 링크를 일반 파일로 바꿔 올린 것이다)
    const [listed, staged] = await Promise.all([
      exec(git, [...GIT_SAFE, 'ls-files', '-z', '-t', '--cached', '--others', '--exclude-standard', '--', ...SECRET_PATHSPECS], opts),
      exec(git, [...GIT_SAFE, 'diff', '--cached', '--name-only', '--diff-filter=ACMRT', '--no-ext-diff', '--no-textconv', '-z', '--', ...SECRET_PATHSPECS], opts),
    ]);
    if (!listed.ok || !staged.ok) return null;
    const stagedSet = new Set(Buffer.from(staged.stdout).toString('utf8').split('\0').filter(Boolean));
    const found = new Map();
    for (const record of Buffer.from(listed.stdout).toString('utf8').split('\0')) {
      if (record.length < 3 || record[1] !== ' ') continue;
      const tag = record[0], file = record.slice(2);
      const type = secretKind(file);
      if (!type) continue;
      const rel = relativeOnly(file);
      if (!rel) continue;
      const kind = stagedSet.has(file) ? 'staged' : tag === '?' ? 'untracked' : 'tracked';
      found.set(rel, { file: rel, kind, type });
    }
    return [...found.values()];
  }
  async function secrets() {
    const repos = await officeRepos();
    if (!repos) return { status: 'unknown', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [], reason: 'FOLDERS_UNREADABLE' };
    if (!repos.length) return { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] };
    const git = gitBinary();
    if (!git) return { status: 'unknown', reposChecked: 0, failedRepos: repos.length, riskCount: 0, items: [], reason: 'GIT_MISSING' };
    const results = await Promise.all(repos.map(root => scanRepo(git, root).catch(() => null)));
    const order = { staged: 0, tracked: 1, untracked: 2 };
    let failedRepos = 0, reposChecked = 0;
    const all = [];
    results.forEach((items, i) => {
      if (!items) { failedRepos++; return; }
      reposChecked++;
      const repoName = path.basename(repos[i]).slice(0, 80);
      for (const item of items) all.push({ repoName, ...item });
    });
    all.sort((a, b) => order[a.kind] - order[b.kind] || a.repoName.localeCompare(b.repoName) || a.file.localeCompare(b.file));
    const riskCount = all.length;
    const status = riskCount > 0 ? 'warn' : failedRepos > 0 ? 'unknown' : 'ok';
    return { status, reposChecked, failedRepos, riskCount, items: all.slice(0, LIMITS.secretItems) };
  }

  /* ── AI · 개발 캐시 크기: lstat으로만 재고 링크 · 정션은 따라가지 않는다 ── */
  async function aiCaches() {
    const io = fsImpl.promises || fs.promises;
    const deadline = now() + LIMITS.cacheMs;
    const budget = { entries: 0 };
    const items = [];
    for (const spot of cacheSpots({ platform, env, home: homeDir })) {
      let st;
      // 캐시 자리 자체가 없으면 잴 것이 없다
      try { st = await io.lstat(spot.dir); } catch { continue; }
      // 다른 드라이브로 옮기고 링크만 남긴 자리는 이 PC 공간을 쓰지 않는다
      if (st.isSymbolicLink() || !st.isDirectory()) continue;
      const item = { id: spot.id, label: spot.label, bytes: 0, capped: false };
      const stack = [{ dir: spot.dir, depth: 0 }];
      while (stack.length) {
        if (budget.entries >= LIMITS.cacheEntries || now() >= deadline) { item.capped = true; break; }
        const { dir, depth } = stack.pop();
        let names;
        // 있는 캐시 안의 폴더를 못 읽었으면 일부만 잰 값이라 전체처럼 보이지 않게 capped로 알린다
        try { names = await io.readdir(dir, { withFileTypes: true }); } catch { item.capped = true; continue; }
        for (const entry of names) {
          if (budget.entries >= LIMITS.cacheEntries || now() >= deadline) { item.capped = true; break; }
          budget.entries++;
          if (entry.isSymbolicLink()) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (depth + 1 > LIMITS.cacheDepth) { item.capped = true; continue; }
            stack.push({ dir: full, depth: depth + 1 });
          } else if (entry.isFile()) {
            try { const fst = await io.lstat(full); if (fst.isFile()) item.bytes += fst.size; } catch { /* 사이에 지워진 파일 */ }
          }
        }
      }
      items.push(item);
    }
    return { totalBytes: items.reduce((n, i) => n + i.bytes, 0), capped: items.some(i => i.capped), items };
  }

  async function pcHygiene() {
    const [s, c] = await Promise.all([secrets(), aiCaches().catch(() => ({ totalBytes: 0, capped: true, items: [] }))]);
    return { secrets: s, aiCaches: c };
  }

  /* ── 묶음과 상태 ── */
  const IDLE_RUNTIME = Object.freeze({ status: 'idle', tools: [] });
  const IDLE_HYGIENE = Object.freeze({ secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null });
  function view(held) {
    const c = mine(held);
    return {
      ok: true,
      aiRuntime: structuredClone(c?.aiRuntime ?? IDLE_RUNTIME),
      pcHygiene: structuredClone(c?.pcHygiene ?? IDLE_HYGIENE),
      running: [...running.entries()].filter(([, r]) => sameHeld(r.held, held)).map(([part]) => part)
        .concat([...refreshing.entries()].filter(([, r]) => sameHeld(r.held, held)).map(([t]) => 'office:' + t)),
      checkedAt: { aiRuntime: c?.checkedAt.aiRuntime ?? null, pcHygiene: c?.checkedAt.pcHygiene ?? null },
    };
  }
  async function snapshot() {
    const held = login();
    return held ? view(held) : fail('SIGN_IN_REQUIRED');
  }
  function collect(part, held) {
    const live = running.get(part);
    if (live && sameHeld(live.held, held)) return live.promise;
    const work = part === 'aiRuntime' ? aiRuntime : pcHygiene;
    const promise = Promise.resolve().then(work).then(value => {
      if (!same(held)) return false;
      if (!mine(held)) cache = { id: held.id, generation: held.generation, aiRuntime: null, pcHygiene: null, checkedAt: { aiRuntime: null, pcHygiene: null } };
      cache[part] = value;
      cache.checkedAt[part] = now();
      return true;
    }, () => false).finally(() => { if (running.get(part)?.promise === promise) running.delete(part); });
    running.set(part, { held: { id: held.id, generation: held.generation }, promise });
    return promise;
  }
  async function run(input) {
    const scope = isObject(input) ? input.scope ?? 'all' : input === undefined ? 'all' : null;
    if (!SCOPES.includes(scope)) return fail('VALUE');
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    const parts = scope === 'all' ? ['aiRuntime', 'pcHygiene'] : [scope === 'ai-runtime' ? 'aiRuntime' : 'pcHygiene'];
    const promises = parts.map(part => collect(part, held));
    changed();
    const results = await Promise.all(promises);
    if (!same(held)) return fail('AUTH_CHANGED');
    changed();
    return results.every(Boolean) ? view(held) : { ...view(held), ok: false, code: 'INSPECT_FAILED' };
  }

  /* ── 사무실 최신화 ── */
  function snsScript() {
    const roots = [];
    if (platform === 'win32' && env.LOCALAPPDATA) roots.push(path.join(env.LOCALAPPDATA, 'synk', 'ops', 'SYNK-appsscript'));
    // 설치판에는 저장소가 없다. 개발 실행만 이 앱을 지은 저장소로 물러선다
    if (isPackaged !== true && repoRoot) roots.push(repoRoot);
    for (const root of roots) {
      const file = path.join(root, 'tools', '계정건강.js');
      if (isFile(file)) return { file, cwd: root };
    }
    return null;
  }
  function nodeBinary() {
    const list = candidatePaths('node', { platform, env, home: homeDir }).filter(f => path.isAbsolute(f) && (platform !== 'win32' || path.extname(f).toLowerCase() === '.exe'));
    if (platform === 'win32') for (const root of [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]) if (root) list.push(path.join(root, 'nodejs', 'node.exe'));
    for (const file of new Set(list)) if (isFile(file)) return file;
    return null;
  }
  async function refreshOffice(input) {
    const target = isObject(input) ? input.target : null;
    if (!TARGETS.includes(target)) return fail('VALUE');
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    if (!viewerAllowed(viewersFile, held.account, fsImpl)) return { ok: true, skipped: true, reason: 'NOT_ALLOWED' };
    if (target === 'visits') return { ok: true, skipped: true, reason: 'SNAPSHOT_ONLY' };
    const live = refreshing.get(target);
    if (live) return sameHeld(live.held, held) ? live.promise : fail('BUSY');
    const script = snsScript();
    if (!script) return fail('SCRIPT_MISSING');
    const node = nodeBinary();
    if (!node) return fail('NODE_MISSING');
    const controller = new AbortController();
    const promise = (async () => {
      // 요약 쓰기는 예약(run-hidden.py)과 똑같이 진단 도구 하나(--요약쓰기)가 맡는다. 도구가 `<자리>.lock.sqlite`(OS 잠금) 안에서
      // 장부 읽기, 앞 요약과 견주기, 쓰기를 한 번에 하므로 옛 장부로 늦게 끝난 쪽이 새 요약을 덮지 못한다.
      // 로그인이 바뀌면 accountChanged가 controller를 끊어 자식을 바로 멈춘다. 잠금은 커널이 거둔다
      if (!sameOrRestoring(held)) return fail('AUTH_CHANGED');
      const got = await exec(node, [script.file, '--요약쓰기'], { timeout: LIMITS.refreshMs, maxBuffer: LIMITS.refreshBytes, cwd: script.cwd, childEnv: cleanEnv({}), signal: controller.signal });
      if (!sameOrRestoring(held)) return fail('AUTH_CHANGED');
      return got.ok ? { ok: true, target, refreshedAt: now() } : fail(got.code);
    })().finally(() => {
      if (refreshing.get(target)?.promise === promise) refreshing.delete(target);
      changed();
    });
    refreshing.set(target, { held: { id: held.id, generation: held.generation }, promise, abort: () => controller.abort() });
    changed();
    const result = await promise;
    return sameOrRestoring(held) ? result : fail('AUTH_CHANGED');
  }

  function accountChanged() {
    const held = login();
    if (!held || !mine(held)) cache = null;
    // 이전 묶음의 실행은 끝까지 돌아도 결과를 남기지 않는다(collect가 same(held)로 버린다). 목록에서는 바로 뺀다
    for (const [part, r] of [...running]) if (!sameHeld(r.held, held)) running.delete(part);
    // 이전 묶음으로 돌던 사무실 최신화는 자식 프로세스까지 바로 멈추고 목록에서 뺀다(그 호출은 AUTH_CHANGED로 끝난다)
    // 다만 같은 계정의 토큰 재발급(status 'restoring', 잠시 signedIn false)은 같은 계정 · 같은 세대로 곧 돌아오므로 자식을 끊지 않는다.
    // 끝나는 시점에도 refreshOffice가 sameOrRestoring(held)로 다시 본다(복원 중이면 정상 결과를 그대로 돌려준다)
    for (const [target, r] of [...refreshing]) {
      if (sameOrRestoring(r.held)) continue;
      try { r.abort?.(); } catch { /* 이미 끝났다 */ }
      refreshing.delete(target);
    }
    changed();
  }

  return { snapshot, run, refreshOffice, accountChanged };
}

module.exports = { createOneclickInspector, viewerAllowed, secretKind, versionOf, cacheSpots, SCOPES, TARGETS, LIMITS, TOOLS, SECRET_PATHSPECS };
