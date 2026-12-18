'use strict';
// SYNK HANGUL 365 계정 잇기 걷기(설계 11절 「걷기」 · 「앱」). 쪽 안에 가짜 계정 입구와 서버를 두고(window.SynkMongleAccount 대역 — 진짜 계정 화면과
// 서버는 부르지 않는다) 사람처럼 눌러 걸으며 장면마다 화면을 찍는다. 콘솔 오류와 실패한 요청은 끝에 모아 보인다.
//
//   node docs/디자인/몽글앱_계정잇기_20261218/걷기.cjs <찍을 폴더> [--말 en|mn] [--넓게] [--포트 5447] [--엔진 <엔진을 지은 폴더의 atlas>]
//   --넓게: 휴대폰(390×844) 대신 넓은 화면(1440×900, 마우스)으로 같은 장면을 걷는다.
//   엔진 폴더는 node packages/atlas/tools/build.mjs --out <빈 폴더>로 짓는다(그 아래 atlas/를 준다). 이 걷기가 앱 서버를 띄우고 끝에 닫는다.
//
// 장면
//   ① Day 5까지 한 손님(이름 카드 있음)에게 세션이 생기면 돌아옴 물음이 서고, 옮기면 계정 칸 홈으로 간다. 설정에 계정 줄이 있고 로그아웃한다.
//      서버로 나간 앱 문서와 사건 몸에는 두 이름과 책 이름이 없다(GB10). 로그인한 설정의 비우기 확인 단추가 화면 안에서 눌린다(GPT 화면 GB7).
//   ② 새 기기에서 같은 계정으로 들어가면 묻지 않고 Day 5가 이어진다. 이름 카드는 오지 않는다.
//   ③ ①의 기기에서 둘째 사람이 손님으로 Day 1을 하고 다른 계정으로 들어가면 그 책만 그 계정으로 간다.
//   ④ 두 탭 — 한 탭이 옮기면 다른 손님 탭은 「다른 창에서 옮겼다」를 보이고 새 책에 선다.
//   ⑩ 두 탭 로그아웃 — 계정으로 연 두 탭 중 한 탭이 로그아웃하면 다른 탭은 그 계정 칸에 쓰지 않고 손님으로 돌아간다(3-B8, 5-GA12).
//   ⑤ 학습 저장이 꺼진 계정은 묻고, 기록 지우기는 가린 이메일과 함께 한 번 더 묻는다(GPT 화면 GB6). 「나중에」는 로그인 표시와 이은 기기 표지를
//      적지 않고 탭 세션을 지운다(6-GA17).
//   ⑥ learningSync가 꺼진 계정은 안내하고 손님으로 잇는다.
//   ⑪ 진도가 없는 계정으로 로그인해도 첫 화면에 설정 단추가 있어 계정을 보고 로그아웃할 수 있다(GPT 화면 GB3). 그때 머리줄은 앱 이름과 설정 단추이고 한 줄이다.
//   ⑨ 계정으로 공부하는 중에 다른 곳에서 저장을 끄면, 다음 올리기에서 알아채 손님으로 돌아가고 진도는 계정 칸에 남는다(2-A6).
//   ⑦ 권유 스위치를 켠 판(12-19부터 나가는 판): 이은 기기를 세션 없이 열면 「SYNK ID로 이어서 하기」와 손님 줄, 손님 설정의 「계정에 저장하기」,
//      이은 기기의 손님 비우기는 「이 기기의 기록만」으로 알린다(F5).
//   ⑧ 권유 스위치를 끈 판에는 들어가는 길 셋이 없다(스위치가 길 셋을 모두 닫는지 본다).
//   두 장면은 스위치를 쪽에 넣을 때 바꿔 친다. 나머지 장면은 나가는 판의 스위치 그대로 걷는다.
// 찍은 그림은 저장소 밖에 둔다.
const path = require('node:path');
const fs = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const ROOT = path.resolve(__dirname, '../../..');
const SHARED = path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim());
const { chromium } = require(require.resolve('playwright', { paths: [ROOT, SHARED] }));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs'));

const argv = process.argv.slice(2), has = (k) => argv.includes(`--${k}`), val = (k, d) => (has(k) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const OUT = argv[0];
if (!OUT || OUT.startsWith('--')) { console.error('쓰는 법: node 걷기.cjs <찍을 폴더> [--말 en|mn] [--넓게] [--포트 5447] [--엔진 <atlas 폴더>]'); process.exit(2); }
const L = val('말', 'en'), PORT = Number(val('포트', 5447)), ENGINE = val('엔진', null), BASE = `http://127.0.0.1:${PORT}`;
const SCREEN = has('넓게') ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const ID = '0b6f3c1e-9d2a-4b7c-8e1f-2a3b4c5d6e7f', ID2 = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';
const SESSION_KEY = 'synk.oauth.session.mongle', LINKED = 'synk.miri-week.linked', RELOGIN = 'synk.miri-week.relogin';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
fs.mkdirSync(OUT, { recursive: true });

// 쪽 안의 가짜 계정 입구와 서버. 서버 상태는 계정마다 localStorage 'fake.server.<계정>'에 두어 같은 브라우저의 탭들이 함께 본다.
// 학습 사건의 받기와 올리기는 늘 끊긴 것으로 답한다(엔진은 기기 안에 두고 물러서며 다시 보낸다)
const FAKE = `(() => {
  const subOf = (token) => { try { const p = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(p)).sub; } catch { return null; } };
  const base = () => ({ learning: true, sync: true, revision: 3, gen: 0, version: 0, doc: null, revoked: [], calls: [] });
  const read = (sub) => { try { return JSON.parse(localStorage.getItem('fake.server.' + sub)) || base(); } catch { return base(); } };
  const write = (sub, s) => localStorage.setItem('fake.server.' + sub, JSON.stringify(s));
  const net = () => Object.assign(new Error('offline'), { code: 'NETWORK' });
  const make = (hooks) => {
    const hit = (name, body) => { const sub = subOf(hooks.getAccessToken()); const s = read(sub); s.calls.push({ name, body: body === undefined ? null : body }); write(sub, s); return [sub, s]; };
    return {
      load: async () => { const [sub, s] = hit('load'); return { ok: true, account: { synk_user_id: sub, status: 'active' }, learning: { enabled: s.learning, revision: s.revision }, capabilities: { learningSync: s.sync }, sessions: [{ id: 'sess-' + sub.slice(0, 4), current: true, revoked: false }] }; },
      setLearning: async (on) => { const [sub, s] = hit('setLearning', { on }); s.learning = on; s.revision += 1; write(sub, s); return { learning: { enabled: on, revision: s.revision } }; },
      revokeSession: async (id) => { const [sub, s] = hit('revokeSession', { id }); s.revoked.push(id); write(sub, s); return { refreshRevoked: true }; },
      trail: {
        get: async () => { throw net(); },
        // 사건 올리기는 늘 끊긴 것으로 답하되, 나가려던 몸은 적어 둔다(이름과 책 이름이 없는지 본다, GPT 화면 GA12)
        post: async (events) => { hit('post', Array.isArray(events) ? events : null); throw net(); },
        appState: async () => { const [, s] = hit('appState'); return { app: 'mongle-app', gen: s.gen, version: s.version, doc: s.doc }; },
        saveAppState: async (q) => {
          const [sub, s] = hit('saveAppState', { gen: q.gen, version: q.version, doc: q.doc });
          if (!s.learning) throw Object.assign(new Error('off'), { code: 'LEARNING_DISABLED', status: 403 });
          if (!s.sync) throw Object.assign(new Error('off'), { code: 'WRITES_DISABLED', status: 403 });
          if (q.gen !== s.gen) throw Object.assign(new Error('gen'), { code: 'APP_GEN', status: 409, gen: s.gen });
          if (q.version !== s.version) throw Object.assign(new Error('ver'), { code: 'APP_STATE_VERSION', status: 409, gen: s.gen, version: s.version, doc: s.doc });
          s.version += 1; s.doc = q.doc; write(sub, s); return { gen: s.gen, version: s.version };
        },
        lastClear: async () => ({ lastClear: null }),
        lastClearApp: async () => { const [, s] = hit('lastClearApp'); return { gen: s.gen, lastClear: null }; },
        clearApp: async (q) => { const [sub, s] = hit('clearApp', q); if (q.gen !== s.gen) throw Object.assign(new Error('gen'), { code: 'APP_GEN', status: 409, gen: s.gen }); s.gen += 1; s.doc = null; s.version = 0; write(sub, s); return { gen: s.gen }; },
      },
    };
  };
  window.SynkMongleAccount = Object.freeze({
    loadConfig: async () => ({ fake: true }),
    startMongleLogin: async () => '/?fake-login=1',
    refreshMongleSession: async (config, session) => ({ ...session, expires_at: Date.now() + 3600000 }),
    mongleClient: (config, hooks) => make(hooks),
  });
})();`;

const faults = [];
const findings = [];
const check = (ok, what) => { findings.push(`${ok ? 'ok' : '흠'}  ${what}`); if (!ok) process.exitCode = 1; };
function watch(page, tag) {
  page.on('pageerror', (e) => faults.push(`${tag} 쪽 오류: ${e.message}`));
  // 빈 쪽(sw.js 글)의 파비콘 요청은 앱과 무관하다
  page.on('console', (m) => { if (m.type() === 'error' && !String(m.location()?.url ?? '').endsWith('/favicon.ico')) faults.push(`${tag} 콘솔: ${m.text()} ${m.location()?.url ?? ''}`.trim()); });
  page.on('requestfailed', (r) => faults.push(`${tag} 요청 실패: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) faults.push(`${tag} http ${r.status()}: ${r.url()}`); });
}
const textOf = (page) => page.evaluate(() => document.body.innerText);
async function seen(page, s, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await textOf(page)).includes(s)) return true; await wait(120); }
  return false;
}
let shotN = 0;
// 찍기 전에 도는 전환(그림 바꾸기, 화면 밝아지기)이 끝나기를 1.5초까지 기다린다 — 넓은 화면에서 두 그림이 겹친 채로 찍혔다. 끝없이 도는 움직임은 기다리지 않는다
const settle = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming?.().endTime !== Infinity).map((a) => a.finished.catch(() => null))),
  new Promise((r) => setTimeout(r, 1500)),
]));
const shot = async (page, name) => { await settle(page); return page.screenshot({ path: path.join(OUT, `${String(++shotN).padStart(2, '0')}-${name}.png`) }); };
const press = async (page, sel) => { await page.locator(sel).first().click(); };
// 판 안의 단추가 (내려서라도) 화면 안에 들어오고 다른 것에 가리지 않아 실제로 눌리는 자리인지 본다(GPT 화면 GB7)
// 머리줄의 글(앱 이름과 단추)이 낱말 가운데서 끊기지 않고 저마다 한 줄인가 — 글 범위의 줄 상자 윗변이 하나뿐이면 한 줄이다
const headOneLine = (page) => page.evaluate(() => [...document.querySelectorAll('#hud .brand, #hud button')].filter((n) => n.textContent.trim()).every((n) => {
  const r = document.createRange(); r.selectNodeContents(n);
  return new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size <= 1;
}));
const reachable = (page, sel) => page.evaluate((q) => {
  const b = document.querySelector(q); if (!b) return false;
  b.scrollIntoView({ block: 'nearest' });
  const r = b.getBoundingClientRect(), h = window.visualViewport ? window.visualViewport.height : innerHeight;
  if (r.top < 0 || r.bottom > h + 0.5) return false;
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return Boolean(hit && hit.closest(q));
}, sel);
const localOf = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
const serverOf = async (page, sub) => JSON.parse((await page.evaluate((k) => localStorage.getItem(k), `fake.server.${sub}`)) ?? 'null');

async function main() {
  const C = await import(pathToFileURL(path.join(ROOT, 'experiences/mongle-app/lib/course.mjs')).href);
  const { ACCOUNT_COPY } = await import(pathToFileURL(path.join(ROOT, 'experiences/mongle-app/account-copy.mjs')).href);
  const T = ACCOUNT_COPY[L];
  const now = Date.now();
  const days = (state, n, from = 1) => { let s = state; for (let d = from; d <= n; d += 1) s = C.finish(s, d, now - (n - d + 1) * 86400000); return s; };
  let guest = days(C.setPref(C.fresh(), 'language', L), 5);
  guest = { ...C.setName(guest, '사라', L === 'mn' ? 'Сара' : 'Sara'), book: 'book-walk-0001' };
  const seed = { [C.slotKey(0)]: JSON.stringify(guest) };
  const tokenOf = (email, sub) => `h.${Buffer.from(JSON.stringify({ email, sub })).toString('base64url')}.s`;
  const sessionOf = (email, sub) => ({ access_token: tokenOf(email, sub), refresh_token: 'r1', expires_at: now + 3600000, at: Date.now() + 1000 });
  const serverState = (over = {}) => ({ learning: true, sync: true, revision: 3, gen: 0, version: 0, doc: null, revoked: [], calls: [], ...over });

  const server = spawn(process.execPath, [path.join(ROOT, 'experiences/mongle-app/server.mjs'), '--port', String(PORT), ...(ENGINE ? ['--atlas', ENGINE] : [])], { stdio: 'ignore' });
  await wait(800);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--font-render-hinting=none', '--force-color-profile=srgb', '--hide-scrollbars'] });
  try {
    // invite: true · false면 권유 스위치를 그 값으로 바꿔 친다. 주지 않으면 나가는 판의 스위치 그대로다
    const device = async ({ invite } = {}) => {
      // 서비스 워커는 막는다 — 워커가 받은 요청은 아래 바꿔치기(route)를 거치지 않는다
      // 걷는 말의 휴대폰처럼 연다 — 손님 칸에 말이 없는 장면(⑤ ⑥ ⑦)도 그 말로 선다
      const context = await browser.newContext({ ...SCREEN, serviceWorkers: 'block', locale: L === 'mn' ? 'mn-MN' : 'en-US' });
      await context.addInitScript(FAKE);
      if (typeof invite === 'boolean') {
        await context.route('**/lib/account.mjs', async (route) => {
          const r = await route.fetch();
          const body = (await r.text()).replace(/export const INVITE_ON = (true|false);/, `export const INVITE_ON = ${invite};`);
          if (!body.includes(`export const INVITE_ON = ${invite};`)) throw new Error('lib/account.mjs에서 권유 스위치 줄을 못 찾았다');
          await route.fulfill({ response: r, body });
        });
      }
      return context;
    };
    // 빈 쪽에서 저장소를 채운 뒤 앱을 연다
    const start = async (context, tag, local = {}) => {
      const page = await context.newPage();
      watch(page, tag);
      await page.goto(`${BASE}/sw.js`, { waitUntil: 'load' });
      await page.evaluate((local) => { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v); }, local);
      return page;
    };
    // 로그인에서 돌아온 탭: 탭 세션을 적고 다시 연다(진짜로는 계정 화면의 mongle 갈래가 적고 앱으로 돌려보낸다). 「다시 확인」 표시가 있으면
    // 앱이 다시 로그인 길로 보내고 그 길로 받은 세션에는 relogin이 붙는다(experiences/synk-account/src/mongle-login.mjs)
    const signIn = async (page, email, sub) => {
      await page.evaluate(([k, s, r]) => { const again = localStorage.getItem(r) != null; sessionStorage.setItem(k, JSON.stringify(again ? { ...s, relogin: true } : s)); }, [SESSION_KEY, sessionOf(email, sub), RELOGIN]);
      await page.reload();
    };
    // 한 장면이 멈춰도 다음 장면을 걷고 끝에 모아 보인다
    const scene = async (name, fn) => {
      try { await fn(); } catch (e) { check(false, `${name} 멈춤: ${String(e?.message ?? e).split('\n')[0]}`); }
    };

    // ① 손님 책 → 로그인 → 돌아옴 물음 → 옮기기 → 계정 홈 → 설정의 계정 줄 → 로그아웃
    const one = await device();
    const page = await start(one, '①', { ...seed, [`fake.server.${ID}`]: JSON.stringify(serverState()) });
    let local;
    await scene('①', async () => {
    await page.goto(`${BASE}/`); await wait(1500);
    await shot(page, '손님-홈');
    await signIn(page, 'sara@example.com', ID);
    check(await seen(page, T.moveAsk), '① 세션이 생기면 돌아옴 물음이 선다');
    const ask = await textOf(page);
    check(ask.includes(T.moveDay(5)) && ask.includes(T.moveName) && ask.includes('s•••@e•••'), '① 물음에 Day 5, 이름 카드, 가린 이메일이 보인다');
    check(!ask.includes('sara@example.com'), '① 이메일 전체는 보이지 않는다');
    await shot(page, '돌아옴-물음');
    await press(page, '[data-move]');
    check(await seen(page, T.moved), '① 옮기면 옮겼다고 알린다');
    await wait(300);
    await shot(page, '옮긴-뒤-홈');
    local = await localOf(page);
    const acct = JSON.parse(local[C.slotKey(0, ID)] ?? 'null');
    const next = JSON.parse(local[C.slotKey(0)] ?? 'null');
    check(acct != null && C.isDone(acct, 5) && acct.name?.ko === '사라', '① 계정 칸에 Day 5와 이름 카드가 넘어갔다');
    check(next != null && next.book && next.book !== 'book-walk-0001' && C.isEmpty(next) && next.prefs?.language === L, '① 손님 칸에는 화면 언어만 남은 새 이름의 빈 책이 섰다');
    check(local[C.onKey(ID)] != null && local[LINKED] != null, '① 로그인 표시와 이은 기기 표지가 있다');
    await wait(4000); // 모아 올리는 때
    const calls = (await serverOf(page, ID)).calls;
    const sent = calls.filter((c) => c.name === 'saveAppState');
    check(sent.length > 0, '① 계정 칸을 서버에 올렸다');
    // 이 장면이 넣은 두 이름(한국어와 화면 언어의 것)과 책 이름이 앱 문서와 사건 올리기의 몸 어디에도 없다(GB10, GPT 화면 GA12)
    const clean = (c) => !['사라', 'Sara', 'Сара', 'book-'].some((bad) => JSON.stringify(c.body).includes(bad));
    check(sent.every(clean), '① 올린 앱 문서에 이름 카드와 책 이름이 없다(GB10)');
    check(calls.filter((c) => c.name === 'post').every(clean), '① 나가려던 사건 몸에 이름 카드와 책 이름이 없다(GPT 화면 GA12)');
    await press(page, '[data-set]'); await wait(500);
    check((await textOf(page)).includes(T.signedInAs('s•••@e•••')), '① 설정에 로그인한 계정 줄이 있다');
    await shot(page, '설정-계정줄');
    // 로그인한 설정에서 비우기 확인을 열어도 두 단추가 화면 안에서 눌린다(GPT 화면 GB7)
    await press(page, '[data-wipe]'); await wait(300);
    check(await reachable(page, '[data-yes]') && await reachable(page, '[data-no]'), '① 로그인한 설정의 비우기 확인 단추가 화면 안에서 눌린다(GB7)');
    await shot(page, '설정-계정비우기확인');
    await press(page, '[data-no]'); await wait(300);
    await press(page, '[data-signout]');
    check(await seen(page, T.signedOut), '① 로그아웃하면 알린다');
    await wait(600);
    await shot(page, '로그아웃-뒤');
    local = await localOf(page);
    check(await page.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY) == null, '① 탭 세션을 지웠다');
    check(local[C.onKey(ID)] == null && local[LINKED] == null && local[RELOGIN] != null, '① 로그인 표시와 이은 기기 표지를 지우고 다음 로그인은 다시 확인 길로 간다');
    check(JSON.parse(local[C.slotKey(0, ID)] ?? 'null')?.name == null, '① 로그아웃은 계정 칸의 이름 카드를 지운다');
    check((await serverOf(page, ID)).revoked.length === 1, '① 서버에 세션 폐기를 불렀다');
    check(local[C.slotKey(0, ID)] == null, '① 서버가 받은 계정 칸은 로그아웃 때 이 기기에서 지운다(3-GB9)');
    });

    const firstCalls = (await serverOf(page, ID))?.calls.length ?? 0;
    // ② 새 기기, 같은 계정: 묻지 않고 Day 5가 이어지며 이름 카드는 오지 않는다
    await scene('②', async () => {
      const two = await device();
      const p2 = await start(two, '②', { [`fake.server.${ID}`]: JSON.stringify({ ...(await serverOf(page, ID)), calls: [], revoked: [] }) });
      await p2.goto(`${BASE}/`); await wait(1200);
      await signIn(p2, 'sara@example.com', ID);
      await wait(2500);
      check(!(await textOf(p2)).includes(T.moveAsk), '② 빈 손님 책으로는 묻지 않는다');
      const slot = JSON.parse((await localOf(p2))[C.slotKey(0, ID)] ?? 'null');
      check(slot != null && C.isDone(slot, 5) && slot.name == null, '② 새 기기의 계정 칸에 Day 5가 이어지고 이름 카드는 없다');
      await shot(p2, '새기기-이어짐');
      await two.close();
    });

    // ③ 같은 기기의 둘째 사람: 손님 Day 1 → 다른 계정으로 들어가 그 책만 옮긴다
    await scene('③', async () => {
      local = await localOf(page);
      const mine = JSON.parse(local[C.slotKey(0)]);
      await page.evaluate(([k, v, s]) => { localStorage.setItem(k, v); localStorage.setItem(`fake.server.${s.id}`, JSON.stringify(s.state)); }, [C.slotKey(0), JSON.stringify(days(mine, 1)), { id: ID2, state: serverState() }]);
      await page.reload(); await wait(1200);
      await signIn(page, 'tuya@example.com', ID2);
      check(await seen(page, T.moveAsk), '③ 둘째 사람에게도 묻는다');
      const ask2 = await textOf(page);
      check(ask2.includes(T.moveDay(1)) && ask2.includes('t•••@e•••') && !ask2.includes(T.moveName), '③ 물음은 둘째 사람의 Day 1과 그 계정만 보인다');
      await press(page, '[data-move]');
      check(await seen(page, T.moved), '③ 옮겼다');
      local = await localOf(page);
      check(C.isDone(JSON.parse(local[C.slotKey(0, ID2)]), 1) && !C.isDone(JSON.parse(local[C.slotKey(0, ID2)]), 2), '③ 둘째 계정 칸에는 Day 1만 있다');
      const firstServer = await serverOf(page, ID);
      check(local[C.slotKey(0, ID)] == null && !firstServer.calls.slice(firstCalls).some((c) => c.name === 'saveAppState'), '③ 첫째 계정에는 이 기기에서 아무것도 쓰지 않았다');
      await shot(page, '둘째사람-옮김');
    });
    await one.close();

    // ④ 두 탭: 한 탭이 옮기면 다른 손님 탭은 새 책으로 선다
    await scene('④', async () => {
      const ctx = await device();
      const a = await start(ctx, '④A', { ...seed, [`fake.server.${ID}`]: JSON.stringify(serverState()) });
      await a.goto(`${BASE}/`); await wait(1200);
      const b = await ctx.newPage(); watch(b, '④B');
      await b.goto(`${BASE}/`); await wait(1500);
      await signIn(a, 'sara@example.com', ID);
      check(await seen(a, T.moveAsk), '④ 물음이 선다');
      await press(a, '[data-move]');
      check(await seen(a, T.moved), '④ 누른 탭은 옮겼다');
      await b.bringToFront();
      check(await seen(b, T.movedElsewhere, 9000), '④ 다른 손님 탭은 다른 창에서 옮겼다고 알린다');
      await shot(b, '다른탭-옮김알림');
      await ctx.close();
    });

    // ⑩ 두 탭 로그아웃: 계정으로 연 두 탭 중 한 탭이 로그아웃하면 다른 탭은 그 계정 칸에 쓰지 않고 손님으로 돌아간다
    await scene('⑩', async () => {
      const ctx = await device();
      const a = await start(ctx, '⑩A', { ...seed, [`fake.server.${ID}`]: JSON.stringify(serverState()) });
      await a.goto(`${BASE}/`); await wait(800);
      await signIn(a, 'sara@example.com', ID);
      check(await seen(a, T.moveAsk), '⑩ 물음이 선다');
      await press(a, '[data-move]');
      check(await seen(a, T.moved), '⑩ 옮겨 계정으로 들어왔다');
      await wait(4500); // 첫 올리기가 끝나게
      const b = await ctx.newPage(); watch(b, '⑩B');
      await b.goto(`${BASE}/`); await wait(1200);
      await signIn(b, 'sara@example.com', ID);
      await wait(2500);
      check(!(await textOf(b)).includes(T.moveAsk), '⑩ 둘째 탭은 빈 손님 책이라 묻지 않고 계정으로 연다');
      await press(b, '[data-set]'); await wait(400);
      check((await textOf(b)).includes(T.signedInAs('s•••@e•••')), '⑩ 둘째 탭도 계정으로 열렸다');
      await press(b, '[data-x]').catch(() => {}); await wait(300);
      await a.bringToFront();
      await press(a, '[data-set]'); await wait(400);
      await press(a, '[data-signout]');
      check(await seen(a, T.signedOut), '⑩ 한 탭이 로그아웃했다');
      const before = (await serverOf(a, ID)).calls.length;
      await b.bringToFront(); await wait(1500);
      check(await seen(b, T.signedOut), '⑩ 다른 탭도 로그아웃했다고 알린다');
      check(await b.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY) == null, '⑩ 다른 탭의 탭 세션도 지웠다');
      await shot(b, '다른탭-로그아웃-손님');
      // 로그아웃은 맨 끝에 이은 기기 표지를 지운다. 먼저 손님으로 선 다른 탭의 첫 화면도 그 표지를 따라 다시 선다(스위치를 켠 판)
      check(!(await textOf(b)).includes(T.resume), '⑩ 로그아웃이 끝나면 다른 탭의 첫 화면에도 「SYNK ID로 이어서 하기」가 없다');
      // 손님 책이 비어 있어 첫 화면이 선다(설정 단추가 없다). 손님으로 걸음을 시작해도 그 계정에는 쓰지 않는다
      await press(b, '[data-go]'); await wait(4500);
      const after = (await serverOf(b, ID)).calls.slice(before);
      check(!after.some((c) => c.name === 'saveAppState'), '⑩ 로그아웃 뒤 다른 탭은 그 계정에 올리지 않는다');
      local = await localOf(b);
      check(local[C.slotKey(0, ID)] == null && local[C.onKey(ID)] == null, '⑩ 그 계정 칸과 로그인 표시는 지운 채로 남는다');
      check(JSON.parse(local[C.slotKey(0)] ?? 'null')?.book != null, '⑩ 다른 탭은 손님 칸의 새 책으로 이어 간다');
      await ctx.close();
    });

    // ⑤ 학습 저장이 꺼진 계정: 묻고, 「나중에」는 표지를 적지 않고 탭 세션을 지운다
    await scene('⑤', async () => {
      const ctx = await device();
      const p5 = await start(ctx, '⑤', { [`fake.server.${ID}`]: JSON.stringify(serverState({ learning: false })) });
      await p5.goto(`${BASE}/`); await wait(800);
      await signIn(p5, 'sara@example.com', ID);
      check(await seen(p5, T.consent), '⑤ 저장 동의를 묻는다');
      check((await textOf(p5)).includes(T.clearServer), '⑤ 계정에 남은 이 앱 기록 지우기 줄이 있다');
      await shot(p5, '동의-물음');
      // 계정에 남은 기록 지우기는 어느 계정의 무엇을 지우는지 보이고 한 번 더 묻는다. 취소하면 서버를 부르지 않는다(GPT 화면 GB6)
      await press(p5, '[data-clear]'); await wait(300);
      const ask5 = await textOf(p5);
      check(ask5.includes(T.signedInAs('s•••@e•••')) && ask5.includes(T.wipeAccountAsk) && await reachable(p5, '[data-clearyes]'), '⑤ 기록 지우기는 가린 이메일과 함께 한 번 더 묻는다(GB6)');
      await shot(p5, '동의-기록지우기확인');
      await press(p5, '[data-clearno]'); await wait(300);
      check(!(await serverOf(p5, ID)).calls.some((c) => c.name === 'clearApp'), '⑤ 취소하면 서버의 이 앱 기록을 지우지 않는다(GB6)');
      await press(p5, '[data-later]');
      check(await seen(p5, T.later), '⑤ 「나중에」는 이 기기에서 잇는다고 알린다');
      local = await localOf(p5);
      check(await p5.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY) == null, '⑤ 탭 세션을 지웠다');
      check(local[C.onKey(ID)] == null && local[LINKED] == null, '⑤ 로그인 표시와 이은 기기 표지를 적지 않았다');
      await ctx.close();
    });

    // ⑥ learningSync가 꺼진 계정: 안내하고 손님으로 잇는다
    await scene('⑥', async () => {
      const ctx = await device();
      const p6 = await start(ctx, '⑥', { [`fake.server.${ID}`]: JSON.stringify(serverState({ sync: false })) });
      await p6.goto(`${BASE}/`); await wait(800);
      await signIn(p6, 'sara@example.com', ID);
      check(await seen(p6, T.syncOff), '⑥ 지금은 저장할 수 없다고 안내한다');
      await shot(p6, '동기화꺼짐-안내');
      await press(p6, '[data-later]');
      await wait(400);
      check(await p6.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY) == null, '⑥ 탭 세션을 지웠다');
      await ctx.close();
    });

    // ⑪ 진도가 없는 계정으로 로그인해도 첫 화면에 설정 단추가 있어 계정을 보고 로그아웃할 수 있다(GPT 화면 GB3)
    await scene('⑪', async () => {
      const ctx = await device();
      const p11 = await start(ctx, '⑪', { [`fake.server.${ID}`]: JSON.stringify(serverState()) });
      await p11.goto(`${BASE}/`); await wait(800);
      await signIn(p11, 'sara@example.com', ID);
      await wait(1500);
      check(await p11.locator('#hud [data-set]').count() === 1, '⑪ 로그인한 빈 첫 화면의 머리줄에 설정 단추가 있다(GB3)');
      check(await p11.locator('#hud [data-l]').count() === 0, '⑪ 그때 언어는 진도가 있는 홈처럼 설정에서 바꾼다');
      check(await headOneLine(p11), '⑪ 머리줄의 글이 끊기지 않고 한 줄이다');
      await shot(p11, '빈계정-첫화면');
      await press(p11, '#hud [data-set]'); await wait(500);
      check((await textOf(p11)).includes(T.signedInAs('s•••@e•••')), '⑪ 설정에 로그인한 계정 줄이 있다');
      await press(p11, '[data-signout]');
      check(await seen(p11, T.signedOut), '⑪ 그 자리에서 로그아웃된다');
      await wait(400);
      check(await p11.locator('#hud [data-set]').count() === 0, '⑪ 로그아웃한 빈 첫 화면에는 설정 단추가 없다');
      check(await p11.locator('#hud [data-l]').count() === 2, '⑪ 로그아웃하면 언어 단추 둘이 돌아온다');
      check(await headOneLine(p11), '⑪ 로그아웃한 머리줄도 한 줄이다');
      await ctx.close();
    });

    // ⑨ 공부하는 중에 저장이 꺼지면 손님으로 돌아간다
    await scene('⑨', async () => {
      const ctx = await device();
      const p9 = await start(ctx, '⑨', { ...seed, [`fake.server.${ID}`]: JSON.stringify(serverState()) });
      await p9.goto(`${BASE}/`); await wait(800);
      await signIn(p9, 'sara@example.com', ID);
      check(await seen(p9, T.moveAsk), '⑨ 물음이 선다');
      await press(p9, '[data-move]');
      check(await seen(p9, T.moved), '⑨ 옮겨 계정으로 들어왔다');
      await wait(4500); // 첫 올리기가 끝나게
      await p9.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...s, learning: false, revision: s.revision + 1 })); }, `fake.server.${ID}`);
      await press(p9, '[data-set]'); await wait(400);
      await press(p9, '[data-k="tutor"][data-v="noya"]');
      check(await seen(p9, T.turnedOff, 20000), '⑨ 다음 올리기에서 저장이 꺼진 것을 알아채 손님으로 이어 간다고 알린다');
      await shot(p9, '저장꺼짐-손님으로');
      local = await localOf(p9);
      check(await p9.evaluate((k) => sessionStorage.getItem(k), SESSION_KEY) == null && local[C.onKey(ID)] == null, '⑨ 탭 세션과 로그인 표시를 거뒀다');
      check(JSON.parse(local[C.slotKey(0, ID)] ?? 'null')?.prefs?.tutor === 'noya', '⑨ 그 계정 칸의 진도와 설정은 남는다');
      await ctx.close();
    });

    // ⑦ 권유 스위치를 켠 판
    await scene('⑦', async () => {
      const ctx = await device({ invite: true });
      const p7 = await start(ctx, '⑦', { [LINKED]: JSON.stringify({ v: 1, at: now }) });
      await p7.goto(`${BASE}/`); await wait(1500);
      const first = await textOf(p7);
      check(first.includes(T.resume) && first.includes(T.guest), '⑦ 이은 기기를 세션 없이 열면 「SYNK ID로 이어서 하기」와 손님 줄이 있다');
      await shot(p7, '이은기기-첫화면');
      await p7.evaluate(([k, v]) => localStorage.setItem(k, v), [C.slotKey(0), JSON.stringify(guest)]);
      await p7.reload(); await wait(1500);
      await press(p7, '[data-set]'); await wait(500);
      check((await textOf(p7)).includes(T.saveToAccount), '⑦ 손님 설정에 「계정에 저장하기」가 있다');
      await shot(p7, '손님설정-계정에저장');
      await press(p7, '[data-wipe]'); await wait(300);
      await press(p7, '[data-yes]');
      check(await seen(p7, T.wipeDeviceOnly), '⑦ 이은 기기의 손님 비우기는 이 기기의 기록만 비웠다고 알린다(F5)');
      await ctx.close();
    });

    // ⑧ 권유 스위치를 끈 판: 들어가는 길 셋이 없다
    await scene('⑧', async () => {
      const ctx = await device({ invite: false });
      const p8 = await start(ctx, '⑧', { [LINKED]: JSON.stringify({ v: 1, at: now }) });
      await p8.goto(`${BASE}/`); await wait(1500);
      check(!(await textOf(p8)).includes(T.resume), '⑧ 스위치가 꺼지면 「SYNK ID로 이어서 하기」가 없다');
      await p8.evaluate(([k, v]) => localStorage.setItem(k, v), [C.slotKey(0), JSON.stringify(guest)]);
      await p8.reload(); await wait(1500);
      await press(p8, '[data-set]'); await wait(500);
      check(!(await textOf(p8)).includes(T.saveToAccount), '⑧ 스위치가 꺼지면 손님 설정에 「계정에 저장하기」가 없다');
      await ctx.close();
    });
  } finally {
    await 닫기(browser);
    server.kill();
  }
  console.log(findings.join('\n'));
  // 쪽 오류, 콘솔 오류, 실패한 요청, 400 이상 응답이 하나라도 있으면 실패로 끝낸다(카본 화면 A4)
  if (faults.length) { console.log(`\n콘솔 · 요청 (${new Set(faults).size})`); console.log([...new Set(faults)].join('\n')); process.exitCode = 1; }
}
화면시험({ 분: 9 }, main);
