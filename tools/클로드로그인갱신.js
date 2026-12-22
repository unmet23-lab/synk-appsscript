#!/usr/bin/env node
'use strict';
// node tools/클로드로그인갱신.js --드라이런 --json
// 계정 식별과 승인에는 보드의 주소를 쓰고, 외부로 내보내는 결과에는 별칭과 폴더만 남긴다.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { acquireAuthLock } = require('../desktop/src/claude-auth-lock.cjs');
const { 기본구독폴더, 구독정보, 끝난정보인가 } = require('./lib/클로드구독계정.js');
const { OS잠금 } = require('./lib/OS잠금.js');
const { ego실행감싸기 } = require('./lib/ego차례.js');

const DAY = 86400_000;
const SCHEMA = 'synk-claude-login-renew/v1';
const lower = s => typeof s === 'string' ? s.trim().toLowerCase() : '';
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function fail(code) { throw Object.assign(new Error(code), { code }); }

function 인자파싱(argv) {
  const opts = { dryRun: false, force: false, threshold: 23, accounts: [], profileId: null, silent: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const value = () => {
      const v = argv[++i]?.trim();
      if (!v || v.startsWith('-') || /[\r\n\0]/.test(v)) fail('INVALID_ARGUMENT');
      return v;
    };
    switch (argv[i]) {
      case '--드라이런': case '--dry-run': opts.dryRun = true; break;
      case '--강제': opts.force = true; break;
      case '--무알림': opts.silent = true; break;
      case '--json': opts.json = true; break;
      case '--프로필': opts.profileId = value(); break;
      case '--계정':
        opts.accounts = value().split(',').map(lower);
        if (opts.accounts.some(a => !a || /[@\\/]/.test(a))) fail('INVALID_ARGUMENT');
        break;
      case '--만료임박일': {
        const n = value();
        if (!/^\d+$/.test(n) || +n < 1 || +n > 60) fail('INVALID_ARGUMENT');
        opts.threshold = +n;
        break;
      }
      default: fail('INVALID_ARGUMENT');
    }
  }
  return opts;
}

function 이메일별칭(email, folder = '') {
  const value = typeof email === 'string' ? email.trim() : '';
  return value.indexOf('@') > 0 ? value.split('@')[0] : folder;
}

function 만료정보(auth, now) {
  const raw = auth?.loginExpiresAt;
  const exp = new Date(typeof raw === 'number' ? raw : typeof raw === 'string' ? Date.parse(raw) : NaN);
  const valid = Number.isFinite(+exp);
  return { loggedIn: auth?.loggedIn === true, loginExpiresAt: valid ? exp.toISOString() : null,
    daysLeft: valid ? Math.floor((+exp - now) / DAY) : null };
}

function 자동계정(row) {
  return row?.service === 'claude' && row.source === 'auto' && row.active !== false &&
    row.enabled !== false && !row.disabled && row.state !== 'disabled';
}

function 대상줄(row, accounts = []) {
  return 자동계정(row) && (!accounts.length || accounts.includes(lower(row.folder)) ||
    accounts.includes(lower(이메일별칭(row.email))));
}

function 갱신대상선별(row, auth, { force = false, threshold = 23, accounts = [] } = {}, now = Date.now()) {
  const { loggedIn, daysLeft } = 만료정보(auth, now);
  const mismatch = loggedIn && ((auth?.email !== undefined && lower(auth.email) !== lower(row.email)) ||
    (auth?.authMethod !== undefined && auth.authMethod !== 'claude.ai'));
  return 대상줄(row, accounts) && (force || !loggedIn || mismatch || daysLeft === null || daysLeft < threshold);
}

function 보드줄들(board) {
  const rows = Array.isArray(board) ? board : board?.rows;
  if (!Array.isArray(rows)) fail('BOARD_INVALID');
  return rows;
}

function 보드줄갱신(board, row, auth, now = Date.now()) {
  const rows = 보드줄들(board);
  const matches = rows.filter(r => lower(r?.folder) === lower(row.folder));
  const email = lower(row.email);
  const exp = 만료정보(auth, now).loginExpiresAt;
  if (!row.folder || matches.length !== 1 || !자동계정(matches[0]) || matches[0].folder !== row.folder ||
      !email || lower(matches[0].email) !== email ||
      (row.id && matches[0].id !== row.id)) fail('board_changed');
  if (auth?.loggedIn !== true || (auth.authMethod !== undefined && auth.authMethod !== 'claude.ai') ||
      lower(auth.email) !== email || !exp || Date.parse(exp) <= +now) fail('auth_mismatch');
  const updated = rows.map(r => r !== matches[0] ? r : { ...r,
    ...(!r.state || r.state === 'needs-login' || r.state === 'ok' ? { state: 'ok', stateMessage: null, stateAt: +now } : {}),
    loginUntil: Date.parse(exp),
    ...(typeof auth.planTier === 'string' && auth.planTier.trim() ? { plan: auth.planTier } : {}) });
  return Array.isArray(board) ? updated : { ...board, rows: updated };
}

function 원자저장(file, value) {
  원자교체(file, JSON.stringify(value, null, 2) + '\n');
}

function 원자교체(file, bytes) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}

function Gmail캐시(stateDir, emails) {
  const file = path.join(stateDir, 'gmail-index.json');
  const keys = emails.map(email => createHash('sha256').update(email).digest('hex'));
  const valid = idx => Number.isInteger(idx) && idx >= 0 && idx < 12;
  let indexes = {};
  try {
    const data = readJson(file);
    if (object(data)) indexes = Object.fromEntries(Object.entries(data).filter(([key, idx]) =>
      /^[a-f0-9]{64}$/.test(key) && valid(idx)));
  } catch { /* 캐시는 없어도 새로 찾을 수 있다. */ }
  return {
    cache: keys.map(key => indexes[key] ?? null),
    저장(cache) {
      if (!Array.isArray(cache)) return;
      let changed = false;
      for (const [slot, key] of keys.entries()) {
        const idx = cache[slot];
        if ((indexes[key] ?? null) === idx) continue;
        if (valid(idx)) indexes[key] = idx;
        else delete indexes[key];
        changed = true;
      }
      if (changed) {
        try { 원자저장(file, indexes); } catch { /* 다음 회차에 다시 찾는다. */ }
      }
    },
  };
}

function 자격읽기(file) {
  try { return fs.readFileSync(file); }
  catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

function 자격백업(folderPath) {
  const backup = new Map();
  for (const name of ['.credentials.json', '.claude.json']) {
    const file = path.join(folderPath, name);
    try { backup.set(file, 자격읽기(file)); }
    catch { fail('backup_failed'); }
  }
  return backup;
}

function 상태읽기(file) {
  let state;
  try { state = readJson(file); }
  catch (e) {
    if (e.code === 'ENOENT') return null;
    fail('STATE_CORRUPT');
  }
  if (!상태유효검사(state)) fail('STATE_CORRUPT');
  return state;
}

function 상태유효검사(state) {
  if (!object(state) || (state.schema !== undefined && state.schema !== SCHEMA)) return false;
  const { status, accounts, needsManualAliases, consecutiveFailures } = state;
  if (status !== undefined && !['ok', 'partial', 'needs_manual', 'error', 'busy', 'disabled'].includes(status)) return false;
  for (const key of ['lastRunAt', 'lastSuccessAt', 'lastAlertAt', 'lastSkippedAt', 'firstSeenAt']) {
    const value = state[key];
    if (value != null && (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) return false;
  }
  if (accounts !== undefined && (!object(accounts) || !Object.values(accounts).every(object))) return false;
  if (needsManualAliases !== undefined && (!Array.isArray(needsManualAliases) ||
      needsManualAliases.some(a => typeof a !== 'string' || /[@\r\n]/.test(a)))) return false;
  return consecutiveFailures === undefined || (Number.isSafeInteger(consecutiveFailures) && consecutiveFailures >= 0);
}

function 계정집계(accounts, reason) {
  const entries = Object.values(accounts);
  const needsManualAliases = Object.keys(accounts).filter(k => accounts[k].status === 'needs_manual');
  const hasErrors = Boolean(reason) || entries.some(a => a.status === 'error');
  let status = 'ok';
  if (hasErrors || needsManualAliases.length) {
    status = entries.some(a => a.status === 'ok') ? 'partial' : hasErrors ? 'error' : 'needs_manual';
  }
  return { status, needsManualAliases, hasErrors };
}

function 상태갱신계산(previous, result, now = Date.now(), partial = false) {
  const at = new Date(now).toISOString();
  const state = { schema: SCHEMA, lastRunAt: null, lastSuccessAt: null, status: 'busy', consecutiveFailures: 0,
    needsManualAliases: [], accounts: {}, lastAlertAt: null, lastSkippedAt: null, lastSkipReason: null,
    firstSeenAt: at, ...previous };
  if (result.status === 'busy') {
    const kept = { ...(previous || state), lastSkippedAt: at, lastSkipReason: 'busy' };
    // 양보한 회차라도 끝난 계정의 옛 「직접 확인」은 지운다. 살아 있는 계정의 앞 결과는 그대로 둔다.
    const ended = Object.entries(result.accounts ?? {}).filter(([, a]) => a.reason === 'subscription_ended');
    if (!ended.length) return kept;
    const accounts = { ...kept.accounts, ...Object.fromEntries(ended) };
    const merged = 계정집계(accounts);
    return { ...kept, accounts, needsManualAliases: merged.needsManualAliases,
      status: ['partial', 'needs_manual'].includes(kept.status) ? merged.status : kept.status };
  }
  const accounts = partial ? { ...state.accounts, ...result.accounts } : result.accounts ?? state.accounts;
  const run = 계정집계(result.accounts ?? {}, result.reason);
  const merged = partial ? 계정집계(accounts, result.reason) : run;
  const failed = run.hasErrors || (!result.accounts && result.status === 'error');
  // 타 계정에 남은 오류는 이번 재시도의 실패 횟수에 더하지 않는다.
  const consecutiveFailures = failed ? state.consecutiveFailures + 1 :
    merged.hasErrors ? Math.max(1, state.consecutiveFailures) : 0;
  return { ...state, schema: SCHEMA, lastRunAt: at, accounts, consecutiveFailures,
    lastSuccessAt: consecutiveFailures ? state.lastSuccessAt : at,
    status: result.accounts ? merged.status : result.status,
    needsManualAliases: result.accounts ? merged.needsManualAliases : state.needsManualAliases };
}

// 바쁜 회차도 양보 시각을 남기므로 읽기부터 교체까지의 짧은 구간은 따로 잠근다.
function 상태저장(file, update) {
  const lock = OS잠금(path.join(path.dirname(file), 'state.lock'), { 기다림ms: 10000 });
  if (lock.busy) fail('STATE_BUSY');
  try {
    const state = update(상태읽기(file));
    원자저장(file, state);
    return state;
  } finally { lock.풀기(); }
}

function CLI환경(env, folderPath) {
  const clean = { ...env };
  for (const key of Object.keys(clean)) {
    if (/^(?:ANTHROPIC_|CLAUDE_|CLAUDECODE$|BROWSER$|CAPTURE_URL_OUT$)|(?:API_KEY|AUTH_TOKEN|ACCESS_TOKEN)$/i.test(key)) delete clean[key];
  }
  clean.CLAUDE_CONFIG_DIR = fs.realpathSync.native(folderPath);
  return clean;
}

function 로그인상태({ env, folderPath, spawnSyncImpl = spawnSync }) {
  const r = spawnSyncImpl('claude', ['auth', 'status', '--json'], {
    env: CLI환경(env, folderPath), windowsHide: true, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'],
  });
  // 로그아웃은 종료 코드가 0이 아니어도 JSON에 명시된다.
  const auth = JSON.parse(r.stdout);
  if (r.error || typeof auth?.loggedIn !== 'boolean' || (auth.loggedIn && r.status !== 0)) fail('status_failed');
  return auth;
}

function OAuth주소검증(raw) {
  try {
    if (!/^https:\/\/claude\.(ai|com)\//.test(raw)) return false;
    const url = new URL(raw);
    const redirects = url.searchParams.getAll('redirect_uri');
    if (redirects.length !== 1) return false;
    const cb = new URL(redirects[0]);
    return cb.hostname === 'localhost' && /^https?:$/.test(cb.protocol) && !cb.username && !cb.password;
  } catch { return false; }
}

function 매직링크검증(sender, href) {
  if (!/^[^\s@]+@(?:mail\.)?anthropic\.com$/i.test(sender)) return false;
  try {
    const url = new URL(href);
    return ['https://claude.ai', 'https://claude.com'].includes(url.origin) &&
      !url.username && !url.password && url.pathname.startsWith('/magic-link');
  } catch { return false; }
}

// ego의 표준 입력으로 보내는 함수들이다. 페이지 안에서는 현재 출처와 수동 확인 화면을
// 매 동작 직전에 다시 검사한다. 이메일 확인용 일회성 화면 이외의 인증 칸은 건드리지 않는다.
function 메일시각(date, timestamp) {
  if (Number(timestamp)) return Number(timestamp);
  const local = date.match(/\b(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\b/);
  if (local) {
    const [, y, m, d, h, min, sec] = local;
    return +new Date(+y, m - 1, +d, +h, +min, +sec);
  }
  const parts = date.match(/(\d{4})\D+(\d+)\D+(\d+)\D+(\d+):(\d+)/);
  if (!parts || !/[년월일]|오전|오후/.test(date)) return Date.parse(date);
  const [, y, m, d, h, min] = parts;
  const hour = /오전|오후/.test(date) ? h % 12 + (date.includes('오후') ? 12 : 0) : +h;
  return +new Date(+y, m - 1, +d, hour, +min);
}

function 화면({ action, email, code, since }) {
  const gmail = location.origin === 'https://mail.google.com';
  if (action === 'mailbox' && !gmail) return { unknown: true };
  const all = selector => Array.from(document.querySelectorAll(selector));
  const visible = el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0';
  };
  const find = selector => all(selector).find(visible);
  const text = document.body?.innerText || '';
  const route = location.pathname;
  if (all('iframe').some(el => {
    const r = el.getBoundingClientRect();
    return visible(el) && r.width > 50 && r.height > 50 && r.y >= 0 && r.y < window.innerHeight && /captcha|turnstile/i.test(el.src);
  })) return { manual: 'captcha' };
  if (find('input[type="password"]')) return { manual: 'password' };
  // 받은편지함에는 다른 서비스의 2단계 인증 안내도 있을 수 있다.
  const secondFactor = /two[- ](?:factor|step)|2[- ]step verification|authenticator app|security key|2단계 인증|이중 인증|인증 앱|보안 키|다단계 인증/i;
  const otp = find('input[autocomplete="one-time-code"],input[name*="otp" i]');
  const emailStep = /^\/login\/?$/.test(route) &&
    /이메일 확인|이메일 주소 확인|이메일로|인증 코드 입력|check your email|enter (?:verification )?code|verify (your )?email|sent to your email/i.test(text);
  if ((!gmail && secondFactor.test(text)) || /\/(?:mfa|2fa|challenge)(?:\/|$)/i.test(route) ||
      (otp && !emailStep) || find('input[name*="totp" i],input[name*="mfa" i],input[name*="2fa" i],input[id*="totp" i]')) {
    return { manual: 'two_factor' };
  }

  if (gmail) {
    const idx = route.match(/^\/mail\/u\/(\d+)\//)?.[1];
    if (action === 'mailbox' && document.title === 'Gmail') return { idx, title: document.title };
    // 스레드 제목에도 주소가 들어가므로 끝의 계정과 서비스 표시만 짝으로 읽는다.
    const titleAccount = /(?:^|\s[-–]\s)([^\s<>()]+@[^\s<>()]+)\s*[-–]\s*(?:Gmail|[^-–]+?\s*(?:메일|Mail))\s*$/i;
    const accountLabel = el => el && !el.closest?.('main,[role="main"],tr.zA,tr.zE,div.adn,.a3s')
      ? el.getAttribute('aria-label') : null;
    const address = /[^\s()<>]+@[^\s()<>]+/;
    let account = document.title.match(titleAccount)?.[1] ||
      accountLabel(document.querySelector('a[href*="accounts.google.com/SignOutOptions"]'))?.match(address)?.[0];
    if (!account) {
      for (const el of all('a[aria-label],button[aria-label]')) {
        const label = accountLabel(el);
        if (!label || !/^Google\s+(?:계정|Account)\s*:/i.test(label)) continue;
        account = label.match(address)?.[0];
        if (account) break;
      }
    }
    const mailbox = account?.toLowerCase();
    if (action === 'mailbox' || mailbox !== email) return { mailbox, idx };
    if (action === 'inbox') {
      // Gmail의 받은 시각은 분 단위다. 오래된 스레드를 새 편지로 오인하지 않는다.
      const fresh = row => {
        const date = row.querySelector('td.xW span[title]')?.title || '';
        const timestamp = row.querySelector('[data-time]')?.dataset?.time;
        const subject = row.innerText.match(/\b\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\b/)?.[0];
        return [메일시각(date), Number(timestamp), 메일시각(subject || '')]
          .some(ms => ms >= since - 60000 && ms <= Date.now() + 60000);
      };
      const rows = all('tr.zE, tr.zA').filter(r => visible(r) &&
        /Claude의 보안 링크|Sign in to Claude|Anthropic/i.test(r.innerText) && fresh(r));
      const row = rows.find(r => r.classList.contains('zE')) || rows[0];
      const clickTarget = row?.querySelector?.('.bog, .y6, td.a4W') || row;
      clickTarget?.click();
      return { opened: !!row };
    }
    if (action === 'message') {
      const msg = all('div.adn').at(-1);
      const body = msg?.querySelector('.a3s');
      if (!body || !visible(body)) return {};
      const sender = msg.querySelector('.gE span[email],span.gD[email]')?.getAttribute('email');
      const links = Array.from(body.querySelectorAll('a[href]'), a => a.href);
      return { sender, links };
    }
  }
  if (location.origin === 'https://platform.claude.com' && /^\/oauth\/code\/success\/?$/.test(route)) return { success: true };
  if (!['https://claude.ai', 'https://claude.com'].includes(location.origin)) return { unknown: true };
  const login = /^\/login\/?$/.test(route);
  const authorize = /^\/oauth\/authorize\/?$/.test(route);
  const magic = route.startsWith('/magic-link');
  const button = re => all('button,a,[role=button]').find(el => visible(el) && re.test(el.innerText.trim()));
  const ready = el => !!el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getAttribute('aria-busy') !== 'true';
  const again = button(/^(다시 로그인|Sign in again|Log in again)$/i);
  if (again) {
    if (action !== 'reauth' || !ready(again)) return { reauth: true };
    again.click();
    return { reauth: true, done: true };
  }
  const other = find('[data-testid="login-use-another-account"]');
  const next = find('[data-testid="continue"]');
  const field = find('input[type="email"]');
  const approve = button(/^(승인|Authorize)$/i);
  const addresses = text.toLowerCase().match(/[\w.+%'-]+@[\w.-]+\.[a-z]{2,}/g) || [];
  const matched = addresses.includes(email);
  const set = (input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    for (const event of ['input', 'change']) input.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const status = { login, authorize, matched, ready: authorize && matched && ready(approve), approveLabel: approve?.innerText.trim(),
    sent: login && /이메일 확인|이메일 주소 확인|인증 코드 입력|check your email|enter verification code|sent to your email/i.test(text),
    form: !!(other || field), other: !!other && !next };
  if (action === 'magic' && magic) return { code: text.match(/\b(\d{6})\b/)?.[1] };
  if (action === 'inspect' || action === 'magic') return status;
  if (status.sent && (action === 'email' || action === 'continue')) return { done: false, sent: true };
  let target;
  if (action === 'logout' && authorize && !matched) {
    const link = find('a[href*="/logout"]');
    if (link && new URL(link.href).origin === location.origin) target = link;
  }
  if (login && action === 'other' && !next) target = other;
  if (login && action === 'email' && field) { set(field, email); return { done: true }; }
  if (login && action === 'continue' && field?.value.toLowerCase() === email) target = next;
  const codeField = find('input#code,input[data-testid="code"]') || find('input:is([type=text],[type=number],[type=tel],:not([type]))');
  const hasCodeField = codeField && !['password', 'email'].includes(codeField.type);
  if (login && action === 'enter') {
    if (hasCodeField) return { done: true };
    target = button(/^(인증 코드 입력|Enter verification code|Enter code)$/i);
  }
  if (login && action === 'code' && hasCodeField && /^\d{6}$/.test(code)) {
    set(codeField, code);
    return { done: true };
  }
  if (login && action === 'verify') {
    target = button(/^(이메일 주소 확인|계속|확인|Verify(?: email(?: address)?)?|Continue)$/i) || (hasCodeField ? next : null);
  }
  if (action === 'approve' && status.ready) target = approve;
  if (!ready(target)) return { done: false };
  target.click();
  return { done: true };
}

async function 브라우저갱신(task, job) {
  const { email, oauthUrl, cache, emails } = job;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const manual = reason => { throw Object.assign(new Error('manual'), { reason }); };
  const p1 = task.page('p1');
  async function safeGoto(targetPage, url) {
    const timedOut = e => e?.name === 'PageNavigationTimeoutError' ||
      /PageNavigationTimeoutError|navigation committed|timed out.*waiting for/i.test(String(e?.message || e || ''));
    try {
      await targetPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    } catch (e) {
      if (timedOut(e)) return;
      // 이동 옵션을 받지 않는 구판에서는 주소만 넘긴다.
      const argumentError = e instanceof TypeError &&
        /\bargs?\b|argument|parameter|option|waitUntil|arity|인자|인수|옵션|매개변수/i.test(e.message);
      if (!argumentError) throw e;
      try {
        await targetPage.goto(url);
      } catch (retryError) {
        if (!timedOut(retryError)) throw retryError;
      }
    }
  }
  async function fastNavigate(targetPage, url) {
    if (typeof targetPage.cdp === 'function') {
      try {
        const nav = await targetPage.cdp('Page.navigate', { url });
        if (!nav?.errorText) {
          await sleep(2500);
          return;
        }
      } catch { /* Page.navigate를 지원하지 않으면 goto를 쓴다. */ }
    }
    await safeGoto(targetPage, url);
    await sleep(1200);
  }
  async function activate(pageLabel) {
    const tab = (await task.tabs()).find(t => t.label === pageLabel);
    if (!tab?.targetId) manual('tab_missing');
    const page = task.page(pageLabel);
    await task.cdp('Target.activateTarget', { targetId: tab.targetId });
    if (typeof page.cdp !== 'function') return;
    await page.cdp('Page.setWebLifecycleState', { state: 'active' });
    await page.cdp('Page.bringToFront', {});
  }
  async function check(page, action = 'inspect', extra = {}) {
    const result = await page.evaluate(화면, { action, email, ...extra });
    if (result.manual) manual(result.manual);
    return result;
  }
  async function poll(ms, fn, reason, interval = 500) {
    const end = Date.now() + ms;
    for (;;) {
      const result = await fn();
      if (result) return result;
      const remaining = end - Date.now();
      if (remaining <= 0) break;
      await sleep(Math.min(interval, remaining));
    }
    if (reason) manual(reason);
    return null;
  }
  let page = p1;
  const act = (action, extra) => poll(4000, async () => (await check(page, action, extra)).done, 'form_unavailable');

  async function 받은편지함() {
    const p4 = job.gmailLabel ? task.page(job.gmailLabel) : await task.newPage();
    job.gmailLabel = p4.label;
    await activate(p4.label);
    const slot = emails.indexOf(email);
    const cached = cache[slot];
    async function 조회(idx) {
      await fastNavigate(p4, 'https://mail.google.com/mail/u/' + idx + '/#inbox');
      const box = await poll(8000, async () => {
        const b = await check(p4, 'mailbox');
        return b.unknown || (b.mailbox && b.title !== 'Gmail') ? b : null;
      });
      if (box && !box.unknown && Number(box.idx) === idx) {
        const found = emails.indexOf(box.mailbox);
        if (found >= 0) cache[found] = idx;
      }
      return box;
    }
    // 캐시가 낡아 0번으로 돌아와도 순차 탐색은 처음부터 진행한다.
    if (Number.isInteger(cached) && cached >= 0 && cached < 12) {
      const box = await 조회(cached);
      if (box && !box.unknown && Number(box.idx) === cached && box.mailbox === email) return { p4, inboxIdx: cached };
      cache[slot] = null;
    }
    for (let idx = 0; idx < 12; idx++) {
      const box = await 조회(idx);
      if (!box || box.unknown) continue;
      if (idx > 0 && Number(box.idx) === 0) break;
      if (Number(box.idx) === idx && box.mailbox === email) return { p4, inboxIdx: idx };
    }
    manual('gmail_not_logged_in');
  }

  const usedLinks = new Set();
  async function 보안링크(since) {
    const { p4, inboxIdx } = await 받은편지함();
    const mailbox = 'https://mail.google.com/mail/u/' + inboxIdx + '/';
    const inbox = mailbox + '#inbox';
    // Gmail이 보안 메일을 업데이트 탭으로 나누면 받은편지함 첫 화면에 없다(12-20 실측). 최근 하루 발신자 검색과 번갈아 본다.
    const search = mailbox + '#search/from%3Aanthropic.com+newer_than%3A1d';
    let misses = 0, onSearch = false;
    const switchView = () => safeGoto(p4, (onSearch = !onSearch) ? search : inbox);
    return poll(45000, async () => {
      await check(page);
      const { opened } = await check(p4, 'inbox', { since });
      if (opened === false && ++misses % 3 === 0) await switchView();
      if (!opened) return null;
      const msg = await poll(8000, async () => {
        const message = await check(p4, 'message');
        return message.links ? message : null;
      });
      if (!msg) return null;
      const trusted = msg.links.filter(link => 매직링크검증(msg.sender, link));
      // 검색에는 Anthropic의 일반 안내 메일도 나온다. 보낸 곳이 맞고 링크만 없으면 지나가고, 다른 발신자는 그대로 막는다.
      const notice = onSearch && /^[^\s@]+@(?:mail\.)?anthropic\.com$/i.test(msg.sender);
      if (!trusted.length && !notice) manual('untrusted_link');
      const href = trusted.findLast(link => !usedLinks.has(link));
      if (href) return href;
      // 이미 쓴 메일이나 안내 메일이 이 화면에 있으면 새 메일은 다른 화면에만 있을 수 있다.
      await switchView();
      return null;
    }, 'mail_timeout', 1650);
  }

  const magicPages = new Set();
  async function 이메일인증(state) {
    if (state.other) { await act('other'); await sleep(2000); }
    await act('email');
    let since = Date.now();
    await act('continue');
    let current;
    const sent = async () => {
      current = await check(page);
      return current.sent;
    };
    if (!await poll(12000, sent)) {
      if (!current.login || !current.form) manual('form_unavailable');
      for (const action of ['email', 'continue']) {
        await poll(4000, async () => {
          const attemptAt = Date.now();
          current = await check(page, action);
          if (action === 'continue' && current.done && !current.sent) since = attemptAt;
          return current.sent || current.done;
        }, 'form_unavailable');
        if (current.sent) break;
      }
      if (!current.sent) await poll(8000, sent, 'form_unavailable');
    }
    const magicHref = await 보안링크(since);
    const p5 = await task.newPage();
    magicPages.add(p5);
    usedLinks.add(magicHref);
    await safeGoto(p5, magicHref);
    await sleep(5000);
    const magic = await check(p5, 'magic');
    if (magic.code) {
      await p5.close();
      magicPages.delete(p5);
      await activate(page.label);
      await act('enter');
      await act('code', { code: magic.code });
      await act('verify');
      await sleep(6000);
    } else if (magic.authorize || magic.reauth) {
      if ((await check(page)).login) page = p5;
      else { await p5.close(); magicPages.delete(p5); }
    } else manual('magic_failed');
  }

  async function 로그인대기(reason) {
    return poll(15000, async () => {
      const s = await check(page);
      return s.login && s.form ? s : null;
    }, reason);
  }

  async function 승인() {
    await activate(page.label);
    const state = await poll(30000, async () => {
      const s = await check(page);
      return s.ready || s.reauth ? s : null;
    }, 'approval_unavailable');
    if (state.reauth) return state;
    const label = state.approveLabel || '승인';
    try { await page.click('loc=role:button[name="' + label + '"]'); } catch { /* 화면을 재확인한다 */ }
    await sleep(5000);
    let after = await check(page);
    if (after.ready) {
      const click = await check(page, 'approve');
      if (click.reauth) return click;
      await sleep(5000);
    }
    if (!after.success && !after.reauth) after = await check(page);
    return after;
  }

  try {
    await activate('p1');
    await safeGoto(p1, oauthUrl);
    await sleep(4500);
    let state = await check(p1);
    if (!state.reauth && state.authorize && !state.matched) {
      await act('logout');
      state = await 로그인대기('switch_timeout');
    }
    let retried = false;
    for (;;) {
      if (state.reauth) {
        if (retried) manual('reauth_required');
        retried = true;
        await act('reauth');
        state = await 로그인대기('reauth_required');
      }
      if (state.login) await 이메일인증(state);
      state = await 승인();
      if (state.success) return { status: 'ok' };
      if (!state.reauth) manual('success_missing');
    }
  } catch (e) {
    return e.reason ? { status: 'needs_manual', reason: e.reason } : { status: 'error', reason: 'browser_failed' };
  } finally {
    for (const tab of magicPages) await tab.close().catch(() => {});
  }
}

function 트리정리(child, spawnImpl) {
  if (!child.pid || child.exitCode != null || child.signalCode != null) return;
  if (process.platform === 'win32' && spawnImpl === spawn) {
    spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
  }
  if (child.exitCode == null) child.kill();
}

function 자식종료(child) {
  return new Promise(resolve => {
    child.once('error', () => resolve(-1));
    child.once('close', code => resolve(code ?? -1));
  });
}

async function 한도대기(child, done, ms, spawnImpl) {
  const timer = setTimeout(() => 트리정리(child, spawnImpl), ms);
  try { return await done; } finally { clearTimeout(timer); }
}

function 캡처도우미(dir) {
  const exe = path.join(dir, 'capture-url.exe');
  if (fs.existsSync(exe)) return exe;
  const compiler = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const source = path.join(dir, 'capture-url.cs');
  const tmp = path.join(dir, randomUUID() + '.exe');
  try {
    fs.writeFileSync(source, [
      'using System;', 'using System.IO;', 'class Capture {',
      '  static void Main(string[] args) {',
      '    File.WriteAllLines(Environment.GetEnvironmentVariable("CAPTURE_URL_OUT"), args);',
      '  } }',
    ].join('\n'));
    const r = spawnSync(compiler, ['/nologo', '/target:winexe', '/out:' + tmp, source],
      { windowsHide: true, stdio: 'ignore', timeout: 30000 });
    if (r.status !== 0) fail('capture_build_failed');
    fs.renameSync(tmp, exe);
    return exe;
  } finally {
    fs.rmSync(source, { force: true });
    fs.rmSync(tmp, { force: true });
  }
}

async function 주소대기(out, child) {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    let raw = '';
    try { raw = fs.readFileSync(out, 'utf8'); }
    catch (e) { if (!['ENOENT', 'EBUSY', 'EPERM'].includes(e.code)) throw e; }
    const url = raw.trim().split(/\r?\n/).find(OAuth주소검증);
    if (url) return url;
    if (!child.pid || child.exitCode !== null) break;
    await sleep(150);
  }
  fail('capture_failed');
}

// 한 회차 동안 같은 공간을 쓰되 CLI 종료와 검증을 마친 뒤 다음 계정을 시작한다.
// ego가 출력하는 원문은 로그로 보내지 않는다. 캐시에는 보드 순번과 Gmail 번호만 담는다.
async function ego스크립트(scriptText, timeout = 180000, spawnImpl = spawn) {
  const child = spawnImpl('ego-browser', ['nodejs'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const done = 자식종료(child);
  // Windows의 ego는 정상 결과도 stderr로 보낸다. 두 스트림의 미완성 줄은 섞지 않는다.
  let line;
  const limit = 32 * 1024;
  for (const stream of [child.stdout, child.stderr]) {
    let tail = Buffer.alloc(0);
    stream.on('data', chunk => {
      const data = Buffer.concat([tail, chunk]);
      // 줄바꿈이 없는 마지막 출력도 스트림이 닫히는 순서가 아닌 수신 순서로 처리한다.
      const last = data.toString('utf8').split(/\r?\n/).findLast(s => s.startsWith('RENEW='));
      if (last) line = Buffer.byteLength(last) <= limit ? last : undefined;
      const end = data.lastIndexOf(10) + 1;
      tail = Buffer.from(data.subarray(Math.max(end, data.length - limit)));
    });
  }
  child.stdin.on('error', () => {});
  child.stdin.end(scriptText);
  if (await 한도대기(child, done, timeout, spawnImpl) !== 0) fail('browser_failed');
  if (!line) fail('browser_failed');
  return JSON.parse(line.slice(6));
}

function ego원고(job) {
  return [
    매직링크검증.toString(),
    // evaluate는 함수만 직렬화하므로 페이지에서 쓰는 시각 파서도 그 안에 넣는다.
    'function 화면(args) {', 메일시각.toString(), 'return (' + 화면.toString() + ')(args);', '}',
    브라우저갱신.toString(),
    'const job = ' + JSON.stringify(job) + ';',
    'const profileId = job.profileId || (await profiles()).find(p => p.name === "유호")?.id || "Profile 7";',
    'const existing = (await listTaskSpaces()).find(s => s.name === "claude-login-renew" && s.ownership === "agent");',
    'let task;',
    'if (existing && existing.profileId === profileId) {',
    '  task = await taskSpace(existing.id);',
    '} else {',
    '  if (existing) await (await taskSpace(existing.id)).finish({ keep: [] });',
    '  task = await taskSpace("claude-login-renew", { profileId });',
    '}',
    'const result = await 브라우저갱신(task, job);',
    'console.log("RENEW=" + JSON.stringify({ result, cache: job.cache, gmailLabel: job.gmailLabel }));',
  ].join('\n');
}

async function 공간닫기(spawnImpl) {
  await ego스크립트([
    'const space = (await listTaskSpaces()).find(s => s.name === "claude-login-renew" && s.ownership === "agent");',
    'if (space) await (await taskSpace(space.id)).finish({ keep: [] });',
    'console.log("RENEW={}");',
  ].join('\n'), 30000, spawnImpl);
}

async function 계정로그인({ row, env, folderPath, stateDir, session, spawnImpl = spawn, captureHelperImpl = 캡처도우미 }) {
  const out = path.join(stateDir, randomUUID() + '.url');
  const loginEnv = CLI환경(env, folderPath);
  loginEnv.BROWSER = captureHelperImpl(stateDir);
  loginEnv.CAPTURE_URL_OUT = out;
  const email = lower(row.email);
  const child = spawnImpl('claude', ['auth', 'login', '--claudeai', '--email', email],
    { env: loginEnv, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  const done = 자식종료(child);
  try {
    const oauthUrl = await 주소대기(out, child);
    fs.rmSync(out, { force: true });
    session.opened = true;
    const reply = await ego스크립트(ego원고({ ...session, email, oauthUrl }), 180000, spawnImpl);
    session.cache = reply.cache;
    session.gmailLabel = reply.gmailLabel;
    if (reply.result.status !== 'ok') return reply.result;
    if (await 한도대기(child, done, 20000, spawnImpl) !== 0) fail('login_failed');
    return { status: 'ok' };
  } finally {
    트리정리(child, spawnImpl);
    await done;
    fs.rmSync(out, { force: true });
  }
}

async function 기본알림(text, options) {
  const telegram = require('./lib/텔레그램보내기.js');
  return telegram.보내기(telegram.기본대상, text, options);
}

async function 알림검사(file, state, now, notify) {
  const manual = state.needsManualAliases;
  if (!manual.length && state.consecutiveFailures < 2) return;
  if (now - Date.parse(state.lastAlertAt) < DAY) return;
  const reason = manual.length ? '수동 확인 필요(' + manual.join(', ') + ')' : '연속 실패 ' + state.consecutiveFailures + '회';
  let sent;
  try { sent = await notify('클로드 로그인 자동 갱신 ' + reason, { silent: true }); }
  catch { return; }
  if (sent?.ok === true) 상태저장(file, prev => ({ ...prev, lastAlertAt: new Date(now).toISOString() }));
}

const 사유 = new Set(['captcha', 'password', 'two_factor', 'reauth_required', 'tab_missing', 'form_unavailable',
  'gmail_not_logged_in', 'mail_timeout', 'untrusted_link', 'switch_timeout', 'magic_failed', 'approval_unavailable',
  'success_missing', 'auth_mismatch', 'board_changed', 'capture_build_failed', 'capture_failed', 'browser_failed',
  'login_failed', 'status_failed', 'invalid_account', 'board_write_failed', 'backup_failed',
  'expiry_not_extended', 'time_budget_exceeded', 'account_busy', 'auth_lock_failed']);

function 계정목록(env, opts) {
  const subs = 기본구독폴더(env);
  if (!subs) fail('BOARD_UNAVAILABLE');
  const file = path.join(subs, 'board.json');
  const all = 보드줄들(readJson(file)).filter(자동계정);
  if (opts.accounts.some(name => !all.some(row => 대상줄(row, [name])))) fail('UNKNOWN_ACCOUNT');
  const aliases = all.map(r => 이메일별칭(r.email, r.folder));
  const selected = [];
  for (const [i, row] of all.entries()) {
    if (!대상줄(row, opts.accounts)) continue;
    const folder = typeof row.folder === 'string' && /^[\w.-]+$/.test(row.folder) && !/^\.+$/.test(row.folder) ? row.folder : null;
    const name = 이메일별칭(row.email);
    const unique = name && !/[@\r\n]/.test(name) && aliases.filter(a => lower(a) === lower(name)).length === 1;
    let alias = unique ? name : folder;
    if (!alias || selected.some(a => a.alias === alias)) alias = 'invalid-' + i;
    const valid = folder && all.filter(a => lower(a.folder) === lower(folder)).length === 1;
    selected.push({ row, alias, folder, valid });
  }
  return { subs, file, rows: selected };
}

/**
 * 유호님이 그만 쓰기로 한 Claude 계정 — 별칭(@ 앞) → 끊은 날(서울). 로그아웃된 계정은 결제 정보가 새로 적히지 않아 구독끝났나로 알 수 없어 표로 둔다.
 * 다시 쓰려면 `node tools/클로드로그인갱신.js --계정 <별칭>`으로 한 번 로그인한다. 그때 새로 적힌 구독 정보가 끊은 날보다 뒤면 표보다 앞선다(같은 날이면 표에서 뺀다).
 */
const 끊은계정 = { hoyoointernational: '2026-12-22' };

/** 로그인을 이어 둘 까닭이 없는 계정인가 — 구독이 끝났거나(이틀 안 정보) 끊은계정 표에 있다. 다른 계정이 적힌 정보는 보지 않는다. */
function 구독쉬나(configDir, email, { now = Date.now(), 표 = 끊은계정 } = {}) {
  const 주소 = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!configDir || !주소) return false;
  const 정보 = 구독정보([path.join(configDir, '.claude.json')], { email: 주소 });
  if (끝난정보인가(정보, now)) return true;
  const 이름 = 주소.split('@')[0];
  if (!Object.hasOwn(표, 이름)) return false;
  const 다음날 = Date.parse(`${표[이름]}T00:00:00+09:00`) + 24 * 3600e3;
  return !(정보?.종류 === 'stripe_subscription' && 정보.때 >= 다음날 && 정보.때 <= now + 60e3);
}

async function 계정처리(opts, deps, env, stateDir, now, deadline) {
  const { subs, file, rows } = 계정목록(env, opts);
  const accounts = Object.create(null);
  const targets = [];
  const status = deps.statusImpl || 로그인상태;
  let skipped = 0;
  for (const { row, alias, folder, valid } of rows) {
    let auth, context;
    // 구독이 끝났거나 유호님이 끊은 계정은 승인이 되지 않아 매주 「직접 확인」만 울린다. 이름을 대고 부르면(--계정) 그대로 시도한다.
    if (valid && !opts.accounts.length && 구독쉬나(path.join(subs, 'accounts', folder), row.email, { now: now() })) {
      accounts[alias] = { folder, status: 'skipped', reason: 'subscription_ended', daysLeftBefore: null, daysLeftAfter: null,
        loginExpiresAt: null, ...(opts.dryRun ? { loggedIn: null, daysLeft: null, target: false } : {}) };
      skipped++;
      continue;
    }
    try {
      if (!valid) fail('invalid_account');
      context = { row, env, stateDir, folderPath: path.join(subs, 'accounts', folder), spawnSyncImpl: deps.spawnSyncImpl };
      auth = await status(context);
      if (typeof auth?.loggedIn !== 'boolean') fail('status_failed');
    } catch {
      accounts[alias] = { folder, status: 'error', reason: valid ? 'status_failed' : 'invalid_account', daysLeftBefore: null,
        daysLeftAfter: null, loginExpiresAt: null, ...(opts.dryRun ? { loggedIn: null, daysLeft: null, target: false } : {}) };
      continue;
    }
    const at = now();
    const before = 만료정보(auth, at);
    const target = 갱신대상선별(row, auth, opts, at);
    if (opts.dryRun) accounts[alias] = { folder, ...before, target };
    else accounts[alias] = { folder, status: target ? 'error' : 'skipped', daysLeftBefore: before.daysLeft,
      daysLeftAfter: target ? null : before.daysLeft, loginExpiresAt: before.loginExpiresAt, reason: target ? 'login_failed' : null };
    const beforeExpMs = before.loggedIn && before.loginExpiresAt ? Date.parse(before.loginExpiresAt) : null;
    if (target) targets.push({ ...context, entry: accounts[alias], beforeExpMs });
    else skipped++;
  }
  const summary = { status: 'ok', renewed: 0, skipped, accounts, needsManualAliases: [] };
  if (opts.dryRun) {
    const failures = Object.values(accounts).filter(a => a.status === 'error').length;
    if (failures) summary.status = failures === rows.length ? 'error' : 'partial';
    return { ...summary, dryRun: true, targets: targets.length };
  }
  let busyCount = 0;
  if (targets.length) {
    const accountReserveMs = deps.accountReserveMs ?? 240_000;
    const authLockImpl = deps.authLockImpl || acquireAuthLock;
    const authLockTimeoutMs = Number.isSafeInteger(deps.authLockTimeoutMs) && deps.authLockTimeoutMs >= 0
      ? deps.authLockTimeoutMs : 5_000;
    const emails = targets.map(t => lower(t.row.email));
    const gmail = Gmail캐시(stateDir, emails);
    const session = { profileId: opts.profileId, emails, cache: gmail.cache };
    const guard = deps.egoImpl || ego실행감싸기;
    await guard({ tag: 'claude-login-renew', log: () => {} }, async () => {
      try {
        for (const [index, ctx] of targets.entries()) {
          if (deadline - now() < accountReserveMs) {
            for (const { entry } of targets.slice(index)) {
              Object.assign(entry, { status: 'error', reason: 'time_budget_exceeded' });
            }
            break;
          }
          const { row, entry, beforeExpMs } = ctx;
          let authLock, backup;
          try {
            if (!/^[^\s@]+@[^\s@]+$/.test(lower(row.email))) fail('invalid_account');
            try {
              authLock = await authLockImpl(ctx.folderPath, { purpose: 'login-replace', timeoutMs: authLockTimeoutMs, now });
            } catch { fail('auth_lock_failed'); }
            if (!authLock?.ok) {
              if (authLock?.reason !== 'busy' && authLock?.reason !== 'timeout') fail('auth_lock_failed');
              Object.assign(entry, { status: 'skipped', daysLeftAfter: entry.daysLeftBefore, reason: 'account_busy' });
              summary.skipped++;
              busyCount++;
              continue;
            }
            backup = 자격백업(ctx.folderPath);
            const result = await (deps.renewImpl || 계정로그인)({ ...ctx, session,
              spawnImpl: deps.spawnImpl, captureHelperImpl: deps.captureHelperImpl });
            if (result?.status !== 'ok') {
              if (result?.status === 'needs_manual') entry.status = 'needs_manual';
              entry.reason = 사유.has(result?.reason) ? result.reason : 'login_failed';
              continue;
            }
            let auth;
            try { auth = await status(ctx); } catch { fail('status_failed'); }
            if (typeof auth?.loggedIn !== 'boolean') fail('status_failed');
            const at = now();
            const board = 보드줄갱신(readJson(file), row, auth, at);
            const after = 만료정보(auth, at);
            if (beforeExpMs !== null && Date.parse(after.loginExpiresAt) <= beforeExpMs && after.daysLeft < opts.threshold) {
              fail('expiry_not_extended');
            }
            try { 원자저장(file, board); } catch { fail('board_write_failed'); }
            Object.assign(entry, { status: 'ok', daysLeftAfter: after.daysLeft, loginExpiresAt: after.loginExpiresAt, reason: null });
            summary.renewed++;
          } catch (e) {
            entry.reason = 사유.has(e?.code) ? e.code : 'login_failed';
          } finally {
            if (backup && entry.status !== 'ok') {
              for (const [file, bytes] of backup) {
                try {
                  if (bytes === null) fs.rmSync(file, { force: true });
                  else if (!자격읽기(file)?.equals(bytes)) 원자교체(file, bytes);
                } catch { entry.status = 'error'; entry.reason = 'restore_failed'; }
              }
            }
            if (authLock?.ok && typeof authLock.release === 'function') {
              try { await authLock.release(); } catch {}
            }
          }
        }
      } finally {
        gmail.저장(session.cache);
        if (session.opened) {
          try { await 공간닫기(deps.spawnImpl); }
          catch { summary.reason = 'cleanup_failed'; }
        }
      }
    });
  }
  const { status: overall, needsManualAliases, hasErrors } = 계정집계(accounts, summary.reason);
  if (targets.length && busyCount === targets.length && !hasErrors && !needsManualAliases.length) {
    return { ...summary, status: 'busy', reason: 'account_busy', needsManualAliases: [] };
  }
  return { ...summary, status: overall, needsManualAliases };
}

async function 실행(options = {}, deps = {}) {
  const opts = Array.isArray(options) ? 인자파싱(options) : { ...인자파싱([]), ...options };
  const env = deps.env || process.env;
  if (/^(off|0|false|끔)$/i.test(env.SYNK_CLAUDE_RENEW_ENABLED?.trim())) return { status: 'disabled' };
  const test = !!(process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT);
  const now = () => +(deps.nowImpl ? new Date(deps.nowImpl()) : new Date());
  if (test && (!env.SYNK_CLAUDE_SUBS_DIR || !(deps.statusImpl || deps.spawnSyncImpl))) fail('TEST_ISOLATION');
  if (opts.dryRun) {
    try { return await 계정처리(opts, deps, env, null, now); }
    catch (e) { return { status: 'error', dryRun: true, reason: 보드오류(e), accounts: {} }; }
  }
  if (test && (!env.SYNK_CLAUDE_RENEW_DIR || !deps.egoImpl ||
      !(deps.renewImpl || (deps.spawnImpl && deps.captureHelperImpl)))) fail('TEST_ISOLATION');
  if (test && !deps.spawnImpl) deps = { ...deps, spawnImpl: () => fail('TEST_ISOLATION') };
  const budget = deps.budgetMs ?? Number(env.SYNK_CLAUDE_RENEW_BUDGET_MS);
  const minimum = test && deps.budgetMs !== undefined ? 1 : 60_000;
  const budgetMs = Number.isSafeInteger(budget) && budget >= minimum ? budget : 1500_000;
  const deadline = now() + budgetMs;
  const stateDir = path.resolve(env.SYNK_CLAUDE_RENEW_DIR || path.join(env.LOCALAPPDATA, 'synk', 'claude-login-renew'));
  const file = path.join(stateDir, 'state.json');
  const lock = (deps.lockImpl || OS잠금)(path.join(stateDir, 'renew.lock'));
  if (lock.busy) {
    if (opts.accounts.length) {
      try { 계정목록(env, opts); }
      catch (e) { return { status: 'error', reason: 보드오류(e), accounts: {} }; }
    }
    상태저장(file, prev => 상태갱신계산(prev, { status: 'busy' }, now()));
    return { status: 'busy' };
  }
  try {
    상태읽기(file);
    let result;
    try { result = await 계정처리(opts, deps, env, stateDir, now, deadline); }
    catch (e) {
      if (e?.code === 'UNKNOWN_ACCOUNT') return { status: 'error', reason: e.code, accounts: {} };
      result = { status: 'error', reason: 보드오류(e) };
    }
    const state = 상태저장(file, prev => 상태갱신계산(prev, result, now(), opts.accounts.length > 0));
    if (result.status !== 'busy' && !opts.silent && (!test || deps.notifyImpl)) {
      await 알림검사(file, state, now(), deps.notifyImpl || 기본알림);
    }
    return result;
  } finally { lock.풀기(); }
}

function 보드오류(e) {
  if (e?.code === 'UNKNOWN_ACCOUNT') return e.code;
  if (['EACCES', 'EPERM'].includes(e?.code)) return 'BOARD_ACCESS_DENIED';
  if (e?.code === 'ENOENT') return 'BOARD_NOT_FOUND';
  if (e instanceof SyntaxError || e?.code === 'BOARD_INVALID') return 'BOARD_INVALID';
  return 'RENEW_FAILED';
}

module.exports = { 갱신대상선별, 보드줄갱신, 매직링크검증, 이메일별칭, 상태유효검사, 상태갱신계산, 인자파싱, 실행,
  OAuth주소검증, CLI환경, ego원고, ego스크립트, 화면, 메일시각, 구독쉬나 };

if (require.main === module) {
  const argv = process.argv.slice(2);
  실행(argv).then(result => {
    if (argv.includes('--json')) console.log(JSON.stringify(result));
    else {
      console.log('클로드 로그인 갱신', result.status, result.reason || '', '갱신', result.renewed || 0, '건너뜀', result.skipped || 0);
      for (const [alias, entry] of Object.entries(result.accounts || {})) console.log(alias, JSON.stringify(entry));
    }
    if (!result.dryRun && ['partial', 'error', 'needs_manual'].includes(result.status)) process.exitCode = 1;
  }).catch(e => {
    if (e.code === 'INVALID_ARGUMENT') {
      console.error('사용법  node tools/클로드로그인갱신.js [--드라이런|--dry-run] [--강제] [--만료임박일 1~60] [--계정 별칭1,별칭2] [--프로필 id] [--무알림] [--json]');
      process.exitCode = 2;
    } else {
      const reason = ['STATE_CORRUPT', 'STATE_BUSY', 'TEST_ISOLATION', 'UNKNOWN_ACCOUNT'].includes(e.code) ? e.code : 'RENEW_FAILED';
      if (argv.includes('--json')) console.log(JSON.stringify({ status: 'error', reason }));
      else console.error('클로드 로그인 갱신 실패', reason);
      process.exitCode = 1;
    }
  });
}
