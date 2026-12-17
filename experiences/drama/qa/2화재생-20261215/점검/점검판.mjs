// 2화 점검판(장 261215-LIFE-seoul-drama-ep2-play). 진짜 WORLD 서버(계정 모드)와 가짜 계정 서버 하나를 띄우고 기기와 창을 여럿 붙인다.
// 공개판으로 보려면 환경값 SYNK_WORLD_PUBLIC_PAYLOAD에 빌드한 world 폴더를 준다. 밖으로 나가는 요청은 모두 막고 센다.
// 공개판이 사이트 뿌리에서 부르는 /atlas/와 /assets/ 파일은 SYNK_SITE_ROOT에 빌드한 사이트 폴더를 주면 그 폴더 안에서만 내준다.
// SYNK_WORLD_LIVE=https://synk.im을 주면 지금 공개된 파일을 받아 그대로 낸다(읽기만 한다). 계정 서버는 이때도 가짜다.
// 가짜 계정 서버는 실제 synk-play처럼 견줄 앞값이 다르면 409를 주고, 같은 요청 번호로 다시 오면 처음 답을 그대로 준다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const LIFE_KEY = 'synk.life-korean.progress.v1';
export const A = '11111111-1111-4111-8111-111111111111';
export const B = '33333333-3333-4333-8333-333333333333';
const C = '22222222-2222-4222-8222-222222222222';
const API = 'https://identity.example.test';
const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const at = (rel) => pathToFileURL(path.join(root, rel)).href;
const copy = (v) => JSON.parse(JSON.stringify(v));
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.glb': 'model/gltf-binary' };

async function freePort() {
  const socket = net.createServer();
  await new Promise((r) => socket.listen(0, '127.0.0.1', r));
  const { port } = socket.address();
  await new Promise((r) => socket.close(r));
  return port;
}

/** 저장소의 코드로 만든 생활 기록 글. make(progress)에서 서울행, 시즌 1 칸을 적는다. */
export async function lifeRecord(owner, make, { now = Date.now } = {}) {
  const { createLifeProgress } = await import(at('experiences/synk-world-app/life-progress.mjs'));
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, v), removeItem: (k) => void box.delete(k) };
  const progress = createLifeProgress({ storage, owner, now, mode: 'account' });
  await make(progress);
  return box.get(progress.key) ?? null;
}

/** 1화까지 마친 학생. 이름은 시험용이다. 튜터와 한글 물음에는 이미 답한 것으로 둔다(안 그러면 그 물음이 첫 화면을 덮는다). */
export const ep1Student = (over = {}) => (progress) => {
  const when = Date.now() - 3 * 86400e3;
  progress.selectTutor('marin');
  progress.setHangulReading('reads');
  progress.setArrival({ stage: 'card', dream: 'idol', name: '사라', nameEn: 'SARA', from: '몽골', call: '선배', look: 'mn_f', issuedAt: when, scenes: [{ id: 'booth', at: when }, { id: 's1e01.wrap', at: when + 60e3, lines: 6 }], best: { s1e01: { n: 6, t2: true, tr: true } }, lights: 8, momAnswer: 'ok', momAt: when + 90e3, ...over });
};

export async function openLab({ out, channel = 'msedge', say = console.log } = {}) {
  fs.mkdirSync(out, { recursive: true });
  const require = createRequire(import.meta.url);
  let playwright;
  try { playwright = require('playwright'); } catch { playwright = require(process.env.SYNK_PLAYWRIGHT || path.join(os.homedir(), 'Documents/SYNK-appsscript/node_modules/playwright')); }
  const { emptyPlayState, validatePlayChanges, PLAY_RECORD_KEYS } = await import(at('experiences/play-common/play-data.mjs'));
  const { serverReady } = await import(at('experiences/synk-world-app/qa/server-ready.mjs'));
  const { openTrailFixture } = await import(at('experiences/synk-world-app/qa/trail-fixture.mjs'));
  const { closedPhotoStatus } = await import(at('experiences/synk-world-app/qa/photo-status-fixture.mjs'));
  const { createAccountTownHost } = await import(at('experiences/synk-world-app/town-host.mjs'));
  const talkRoot = [process.env.SYNK_TALK_ROOT, path.resolve(root, '../SYNK-talk'), path.join(os.homedir(), 'Documents/SYNK-talk')].filter(Boolean).find((p) => fs.existsSync(path.join(p, 'lib/world-v1-server.js')));
  if (!talkRoot) throw Error('형제 저장소 SYNK-talk이 없다(SYNK_TALK_ROOT로 가리킨다)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ep2-lab-'));
  const config = { version: 1, supabaseUrl: API, supabasePublishableKey: 'sb_publishable_browser_fixture', accountApiUrl: API, portalUrl: `${API}/`, clients: { world: { clientId: 'world-browser', redirectUri: 'https://world.example.test/world/' } } };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config));
  const port = await freePort(), url = `http://127.0.0.1:${port}`;
  const payload = process.env.SYNK_WORLD_PUBLIC_PAYLOAD ? path.resolve(process.env.SYNK_WORLD_PUBLIC_PAYLOAD) : null;
  const live = process.env.SYNK_WORLD_LIVE ? new URL(process.env.SYNK_WORLD_LIVE).origin : null;
  const published = live ? await (await fetch(`${live}/world/world-config.json`)).json() : payload ? JSON.parse(fs.readFileSync(path.join(payload, 'world-config.json'), 'utf8')) : null;
  const api = published ? new URL(published.account.accountApiUrl).origin : API;
  let server, output = '';
  if (live) {
    server = http.createServer(async (req, res) => {
      const u = new URL(req.url, url);
      if (u.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"mode":"account"}'); return; }
      if (u.pathname === '/assets/launch-notice.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(''); return; }
      try {
        const got = await fetch(`${live}${u.pathname}${u.search}`, { headers: req.headers.range ? { range: req.headers.range } : {} }), body = Buffer.from(await got.arrayBuffer());
        const headers = { 'Cache-Control': 'no-store' };
        for (const name of ['content-type', 'content-range', 'accept-ranges']) if (got.headers.get(name)) headers[name] = got.headers.get(name);
        res.writeHead(got.status, headers); res.end(req.method === 'HEAD' ? undefined : body);
      } catch { res.writeHead(502).end(); }
    });
    await new Promise((r) => server.listen(port, '127.0.0.1', r));
  } else if (payload) {
    server = http.createServer((req, res) => {
      const u = new URL(req.url, url);
      if (u.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"mode":"account"}'); return; }
      if (u.pathname === '/assets/launch-notice.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(''); return; }
      let rel = u.pathname.startsWith('/world/') ? decodeURIComponent(u.pathname.slice(7)) : null;
      const site = process.env.SYNK_SITE_ROOT ? path.resolve(process.env.SYNK_SITE_ROOT) : null;
      if (rel === null && site && /^\/(atlas|assets)\//.test(u.pathname)) {
        const file = path.resolve(site, decodeURIComponent(u.pathname.slice(1))), within = path.relative(site, file);
        if (!within.startsWith('..') && !path.isAbsolute(within) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
          if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
          return;
        }
      }
      if (rel === null) { res.writeHead(404).end(); return; }
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(payload, rel), within = path.relative(payload, file);
      if (within.startsWith('..') || path.isAbsolute(within) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
    });
    await new Promise((r) => server.listen(port, '127.0.0.1', r));
  } else {
    server = spawn(process.execPath, [path.join(root, 'experiences/synk-world-app/server.mjs')], { cwd: root, stdio: 'pipe', env: { ...process.env, SYNK_TALK_ROOT: talkRoot, SYNK_WORLD_PORT: String(port), SYNK_WORLD_MODE: 'account', SYNK_WORLD_BASE_PATH: '/world/', SYNK_WORLD_ACCOUNT_CONFIG: path.join(dir, 'config.json'), SYNK_WORLD_DATA_DIR: path.join(dir, 'data') } });
    server.stderr.on('data', (c) => { output += c; }); server.stdout.on('data', (c) => { output += c; });
    await serverReady(`${url}/health`, { signal: AbortSignal.timeout(60e3), exited: () => server.exitCode !== null, output: () => output });
  }
  const browser = await playwright.chromium.launch({ channel, headless: true, timeout: 180e3, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

  /** 가짜 계정 서버 한 벌. 기기와 창이 여럿 붙어도 기록은 하나다. */
  async function openAccount(id = A, { records = {} } = {}) {
    const state = emptyPlayState(), commands = new Map(), events = [], calls = [], unknown = [];
    Object.assign(state.records, records);
    const trail = await openTrailFixture(id);
    const town = createAccountTownHost({ directory: path.join(dir, `town-${id}-${Math.random().toString(36).slice(2)}`) });
    const binding = { kind: 'academy', classId: C, townId: C, learnerId: id, membershipRevision: 1, sharing: { enabled: false, revision: 1, blockedByLearningSharing: false } };
    const account = { id, state, calls, unknown, revision: Object.keys(records).length ? 1 : 0, learning: await trail.consent(false), offline: false, refuse: null, hold: null, speaking: null,
      life() { const raw = state.records[LIFE_KEY]; return raw ? JSON.parse(raw) : null; },
      /** 다른 기기가 먼저 적은 것처럼 서버 기록을 바꾼다. */
      writeLife(change) { const next = account.life(); change(next); next.revision = (next.revision || 0) + 1; state.records[LIFE_KEY] = JSON.stringify(next); account.revision += 1; } };
    const answer = () => ({ ok: true, scope: 'synk-play', accountId: id, revision: account.revision, state: copy(state), recordKeys: [...PLAY_RECORD_KEYS] });
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    account.handle = async (route) => {
      const req = route.request(), target = new URL(req.url());
      let body = null; try { body = req.postDataJSON(); } catch { /* 소리처럼 글이 아닌 것 */ }
      calls.push({ at: Date.now(), path: target.pathname, view: target.searchParams.get('view'), method: req.method(), body });
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data), headers });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (account.offline) return route.abort('internetdisconnected');
      const photo = closedPhotoStatus(req, target, body, id); if (photo) return json(photo);
      if (target.pathname.endsWith('/synk-account')) {
        if (body?.action === 'learning-consent') account.learning = await trail.consent(body.enabled);
        return json(body ? { ok: true, refreshRevoked: true } : { ok: true, account: { synk_user_id: id, status: 'active' }, learning: account.learning, capabilities: { learningSync: true }, sessions: [{ id: C, current: true, revoked: false, product: 'world' }] });
      }
      if (target.pathname.endsWith('/synk-play')) {
        if (account.hold) await account.hold;
        if (!body) return json(answer());
        if (commands.has(body.id)) return json(commands.get(body.id));
        if (account.refuse && body.action === 'progress') return json({ ok: false, error: { code: account.refuse, message: '서버가 받지 않았어요.' } }, 400);
        if (body.action === 'progress') {
          const changes = validatePlayChanges(body.changes);
          if (changes.some((c) => (state.records[c.key] ?? null) !== c.previous)) return json({ ok: false, error: { code: 'REVISION_CONFLICT', message: '다른 기기에서 진도가 바뀌었어요.' } }, 409);
          for (const c of changes) if (c.value === null) delete state.records[c.key]; else state.records[c.key] = c.value;
        }
        account.revision += 1; const reply = answer(); commands.set(body.id, reply); return json(reply);
      }
      if (target.pathname.endsWith('/synk-learning')) {
        if (target.searchParams.get('view')?.startsWith('trail')) { const reply = await trail.reply(req); return json(reply.body, reply.status); }
        if (target.searchParams.get('view') === 'memory' || body?.memory) return json({ ok: true, revision: account.learning.revision, entries: body?.memory || [] });
        if (body?.events) { events.push(...body.events); return json({ ok: true, revision: account.learning.revision, accepted: body.events.map((e) => e.id) }); }
        return json({ ok: true, revision: account.learning.revision, events: events.slice(Number(target.searchParams.get('after')) || 0), cursor: events.length, hasMore: false });
      }
      if (target.pathname.endsWith('/synk-world-v1/bootstrap')) return json({ ok: true, accountId: id, revision: 1, avatar: { characterId: 'mongle', slots: { body: '', neck: '' } }, inventory: [{ itemId: 'mongle-apron-starter' }], activeRun: null });
      if (target.pathname.endsWith('/synk-town/entry')) return json({ ok: true, accountId: id, allowed: true, entryVerified: true, access: 'trial' });
      if (target.pathname.includes('/synk-town/')) { const reply = town.handle(id, target.pathname.split('/').at(-1), req.method(), body); return json({ ...reply.body, ok: true, accountId: id, binding }); }
      if (target.pathname.endsWith('/api/world/homework')) return json({ ok: true, mode: 'account-linked', accountId: id, classes: [], emptyReason: 'NO_CLASS' });
      if (target.pathname.endsWith('/functions/v1/classroom')) return json({ contract_ver: 'c16', ok: false, error: { code: 'AUTH_REQUIRED', message: '다시 로그인해 주세요', retryable: false } }, 401);
      if (target.pathname.endsWith('/synk-personal')) return json({ ok: false, error: { code: 'PRODUCT_FORBIDDEN' } }, 403);
      if (target.pathname.endsWith('/synk-classroom/api/classes')) return json({ ok: true, mode: 'account-linked', classes: [], learnerId: null, staffId: null });
      if (target.pathname.startsWith('/auth/v1/')) return json({ ok: true });
      if (account.speaking) { const reply = await account.speaking(req, target, body); if (reply) return json(reply.body, reply.status || 200); }
      unknown.push(`${req.method()} ${target.pathname}`);
      return json({ ok: false, error: { code: 'NOT_AVAILABLE', message: '점검판에 없는 곳' } }, 404);
    };
    return account;
  }

  /** 기기 하나(브라우저 자리). account가 없으면 손님이다. signIn으로 나중에 로그인시킨다. */
  async function newDevice({ account = null, viewport = { width: 390, height: 844 }, lang = 'ko', reducedMotion = 'reduce', opening = false, label = '', rate = 1, scale = 1 } = {}) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'ko-KR', timezoneId: 'Asia/Seoul', reducedMotion, permissions: ['microphone'] });
    context.setDefaultTimeout(25e3);
    const device = { context, account, label, problems: [], external: [], posts: [], visits: [] };
    await context.route('**/*', (route) => {
      const u = new URL(route.request().url());
      // 방문 셈: 세는 조건과 받는 곳만 흉내 내고, 보낸 글은 visits에 모은다(실제로는 아무 데도 가지 않는다).
      if (u.origin === url && u.pathname === '/assets/v10/visit-count.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: `export const FORM={action:'https://visit.example.test/form',record:'record'};export const counting=()=>true;export const pageOf=()=>'/world/';` });
      if (u.origin === 'https://visit.example.test') { device.visits.push(new URLSearchParams(route.request().postData() || '').get('record')); return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } }); }
      if (u.origin === url) return route.continue();
      if (u.origin === api && device.account) return device.account.handle(route);
      if (u.href.startsWith('https://synk.im/account/client.html')) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>로그인 자리</title><p>로그인 자리</p>' });
      device.external.push(`${route.request().method()} ${u.href.slice(0, 160)}`);
      return route.abort('blockedbyclient');
    });
    // rate: 대사 소리를 몇 배로 틀지. 끝난 때와 차례는 그대로이고 기다리는 때만 준다.
    if (rate !== 1) await context.addInitScript((speed) => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.playbackRate = speed; return play.call(this); }; }, rate);
    await context.addInitScript(({ lang, opening }) => {
      if (window.top !== window) return;
      try {
        if (!opening) sessionStorage.setItem('synk.brand-opening.v1.seen', '1');
        if (localStorage.getItem('qa.lang') !== lang) { localStorage.setItem('synk.world.lang', lang); localStorage.setItem('qa.lang', lang); }
        if (localStorage.getItem('qa.signed') === '1' && !sessionStorage.getItem('synk.oauth.session.world')) sessionStorage.setItem('synk.oauth.session.world', JSON.stringify({ access_token: 'synthetic-browser-token', refresh_token: null, expires_at: Date.now() + 3600e3 }));
      } catch { /* 빈 쪽 */ }
    }, { lang, opening });
    device.window = async (query = '') => {
      const page = await context.newPage();
      page.on('pageerror', (e) => device.problems.push(`${label} 쪽 오류: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT|ERR_INTERNET_DISCONNECTED|status of 40[0-9]|status of 503/.test(m.text())) device.problems.push(`${label} 콘솔: ${m.text().slice(0, 240)}`); });
      page.on('response', (r) => { if (new URL(r.url()).origin === url && r.status() >= 400) device.problems.push(`${label} HTTP ${r.status()} ${r.url().replace(url, '')}`); });
      page.on('request', (r) => { if (r.method() !== 'GET' && new URL(r.url()).origin !== api) device.posts.push(`${r.method()} ${r.url().replace(url, '')} ${(r.postData() || '').slice(0, 300)}`); });
      if (query !== null) await page.goto(`${url}/world/${query}`, { waitUntil: 'domcontentloaded' });
      return page;
    };
    device.signIn = async (who) => { device.account = who; const page = await context.newPage(); await page.goto(`${url}/health`); await page.evaluate(() => localStorage.setItem('qa.signed', '1')); await page.close(); };
    if (account) await device.signIn(account);
    return device;
  }
  const shot = async (page, name) => { const file = path.join(out, `${name}.png`); await page.screenshot({ path: file }); return file; };
  const frameAt = async (page, part, ms = 25e3) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(60)) { const f = page.frames().find((x) => { try { return new URL(x.url(), url).pathname.includes(part); } catch { return false; } }); if (f) return f; } throw Error(`틀이 없다: ${part}`); };
  async function close() {
    await browser.close().catch(() => {});
    if (payload || live) { server.closeAllConnections?.(); server.close(); } else server.kill('SIGKILL');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 윈도우가 잠깐 쥐고 있을 때 */ }
  }
  say(`점검판 ${url}${live ? ` · 지금 공개된 ${live}` : payload ? ` · 공개판 ${payload}` : ''}`);
  return { url, root, browser, openAccount, newDevice, shot, frameAt, close, log: () => output };
}
