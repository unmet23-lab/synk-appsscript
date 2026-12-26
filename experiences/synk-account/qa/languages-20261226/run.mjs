// node experiences/synk-account/qa/languages-20261226/run.mjs [장면 이름 앞글자,…] [--site=<patch-live.mjs가 지은 공개 후보 폴더>]
// SYNK LEVEL과 /world/에서 영어나 몽골어로 쓰다가 로그인을 누른 사람이 돌아올 때까지 한국어를 만나지 않는지 진짜 화면을 눌러 본다.
// 앱과 계정 화면은 이 작업본의 것이고 로그인 서버와 선생님만 가짜다(server.mjs). 실제 계정은 만들지 않고 바깥으로는 아무것도 나가지 않는다.
// /world/ 장면은 형제 저장소 SYNK-talk이 있어야 돈다(SYNK_TALK_ROOT로 가리킨다). 캡처는 .tmp/synk-id-languages-qa/에 남는다.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { run } from '../../../synk-level/qa/kit.mjs';
import { NOW, at, btn, giveSound, walker } from '../../../synk-level/qa/walk.mjs';
import { buildBank } from '../../../synk-level/tools/build-teacher-bank.mjs';
import { packUnit } from '../../../synk-level/tools/pack-units.mjs';
import { CONFIG, NAME, PC, PEOPLE, RESET, SITE, serve } from './server.mjs';
import desktop from '../../../../desktop/src/auth-service.cjs';

const ROOT = path.resolve(import.meta.dirname, '../../../..'), LEVEL = path.join(ROOT, 'experiences/synk-level'), OUT = '.tmp/synk-id-languages-qa';
const units = giveSound(['u13', 'u14'].map((name) => packUnit(name).data)), walk = walker(units), { hash } = buildBank(), NOTE = 'u13-12', clock = Date.parse(NOW);
const LINK = buildSync({ stdin: { contents: "import { createLink } from './lib/link.mjs'; window.synkTeacherLink = createLink();", resolveDir: LEVEL }, bundle: true, write: false, format: 'iife', target: 'safari15' }).outputFiles[0].text;
// SYNK PC 앱의 본체가 로그인을 못 한 까닭으로 창에 넘기는 글 전부. 본체의 코드가 만드는 그대로 받는다
const REASONS = [...fs.readFileSync(path.join(ROOT, 'desktop/src/auth-service.cjs'), 'utf8').matchAll(/([A-Z_]+)[:=]'[^']*[가-힣]/g)].map(([, code]) => desktop.publicError({ code })).concat(desktop.publicError({ code: 'UNKNOWN' }));
const MINE = '다음 주 월요일부터 두 주 동안 아침 샌드위치를 팔아요. 주문은 카운터에서 받아 줘요.';

/** 지금 보이는 한국어. 읽어 주는 이름과 자리표 글, 펼친 목록, 창 제목까지 본다. 한국어로 두기로 한 구역은 lang="ko"가 붙어 있다 */
const korean = (page) => page.evaluate(() => {
  const H = /[ㄱ-ㆎ가-힣]/, out = [], shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden', mine = (el) => el.closest('[lang]')?.lang === 'ko';
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) { const { data, parentElement: el } = texts.currentNode; if (H.test(data) && !el.closest('script, style, noscript, template') && !mine(el) && shown(el.closest('select') ?? el)) out.push(data.trim()); }
  for (const el of document.querySelectorAll('[aria-label], [placeholder], [title], [alt]')) for (const name of ['aria-label', 'placeholder', 'title', 'alt']) if (H.test(el.getAttribute(name) ?? '') && shown(el) && !mine(el)) out.push(`${name} ${el.getAttribute(name)}`);
  if (H.test(document.title)) out.push(`창 제목 ${document.title}`);
  return out;
});
/** 옆으로 넘친 것, 잘린 글, 석 줄이 된 단추, 두 번 보이는 알림 */
const fit = (page) => page.evaluate(() => {
  const out = [], wide = document.documentElement.clientWidth, shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const said = [...document.querySelectorAll('.notice')].filter((el) => shown(el) && el.getBoundingClientRect().width > 1).map((el) => el.innerText.trim()).filter(Boolean);
  out.push(...said.filter((text, i) => said.indexOf(text) !== i).map((text) => `두 번 보이는 알림 「${text}」`));
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (!shown(el) || r.width <= 1 || el.closest('svg')) continue; // 읽어 주기만 하는 글은 한 점으로 접혀 있다
    const name = `${el.tagName}#${el.id || '-'}.${typeof el.className === 'string' ? el.className.split(' ')[0] : ''}`;
    if ((r.right > wide + 1 || r.left < -1) && el.innerText?.trim()) out.push(`넘침 ${name} ${Math.round(r.left)}~${Math.round(r.right)} / ${wide}`);
    if (el.matches('button, a, label, select, h1, h2, p') && el.scrollWidth > el.clientWidth + 1 && el.clientWidth && getComputedStyle(el).overflowX !== 'visible') out.push(`잘림 ${name} ${el.scrollWidth}>${el.clientWidth}`);
    if (el.matches('button, a.sb-btn') && el.innerText?.trim()) { const range = document.createRange(); range.selectNodeContents(el); const lines = new Set([...range.getClientRects()].filter((x) => x.width > 2).map((x) => Math.round(x.top / 8))); if (lines.size > 2) out.push(`석 줄 단추 ${name} ${el.innerText.trim().slice(0, 40)}`); }
  }
  return [...new Set(out)];
});
/** 화면 하나를 찍고 걸린 것을 모은다 */
async function see(t, name) {
  const { page, lang } = t; await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(ROOT, OUT, `${lang}-${t.size[0]}-${name}.png`), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.lang), lang, `${name}: 화면의 말`);
  t.bad.push(...(await korean(page)).map((x) => `${name}: 한국어 「${x}」`), ...(await fit(page)).map((x) => `${name}: ${x}`));
  if (/\bWORLD\b/.test(await page.evaluate(() => document.body.innerText))) t.bad.push(`${name}: 옛 이름 WORLD`); // 학생이 부르는 이름은 어디서나 SYNK LEVEL이다
}
const says = (page, text) => page.waitForFunction((want) => document.getElementById('notice')?.textContent.trim() && (!want || document.getElementById('notice').textContent.includes(want)), text ?? '');
const signIn = async (page, who, then) => { if (await page.isVisible('#email-method') && !await page.isVisible('#email')) await page.click('#email-method'); await page.fill('#email', who.email); await page.fill('#password', who.password); await page.click('#auth-submit'); if (then) await page.waitForSelector(then); };

const teacher = (body, session) => !session?.live ? { status: 401, body: { ok: false } } : body.action === 'status' ? { status: 200, body: { ok: true, accountId: 'qa', open: { fix: true, talk: false }, left: { fix: 2, talk: 0 }, content_hash: hash } }
  : { status: 200, body: { ok: true, accountId: 'qa', status: 'ok', resend: false, covers: ['m1', 'm2', 'm3', 'm4', 'm5'].map((id) => ({ id, ok: true })), fixes: [{ at: 2, from: '줘요', to: '드려요', rule_id: null }] } };

/** SYNK LEVEL에서 말을 고르고, 글을 써서 선생님께 맡기려다 로그인 단추를 누른다 → 로그인 화면 */
async function fromLevel(lang, size) {
  const s = await walk.start({ size, done: Number(NOTE.slice(4)) - 1, init: [{ content: LINK }] }), { page } = s, server = await serve(page.context(), { now: clock, teacher });
  if (!await page.locator(`.lang[lang=${lang}]`).first().isVisible()) await page.locator('#top button').last().click();
  await page.locator(`.lang[lang=${lang}]`).first().click(); await page.waitForFunction((want) => document.documentElement.lang === want, lang);
  if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape');
  await page.evaluate((until) => sessionStorage.setItem('synk.oauth.session.world', JSON.stringify({ access_token: 'example-old', refresh_token: 'example-old', expires_at: until })), clock + 3600000);
  await btn(page).click(); await page.waitForSelector('.study[data-kind=brief]'); await btn(page).click(); await page.waitForSelector('.study[data-kind=write]');
  await page.fill('.writer textarea', MINE); await btn(page).click(); await page.waitForSelector('.facts.terms');
  server.end(); await btn(page).click(); await page.waitForFunction(() => document.querySelectorAll('.dock .btn').length === 2 && !document.querySelector('.heed[role], .terms'));
  await btn(page).click(); await page.waitForURL(`${SITE}/id/**`); await page.waitForSelector('#auth-panel:not([hidden])');
  return { s, page, server, lang, size, bad: [] };
}
/** 가짜 서버가 일부러 낸 거절은 화면의 오류가 아니다 */
function done(t) { const mine = t.s.errors.filter((x) => !/status of (40\d|500) |net::ERR_FAILED/.test(x)); t.s.errors.splice(0, t.s.errors.length, ...mine); assert.deepEqual(t.server.seen.sent.filter((x) => /\/auth\/|synk-account/.test(x.url) && /[?&]lang=|"lang"/.test(x.url + x.body)).map((x) => x.url), [], '고른 말은 로그인 서버로 가지 않는다'); return { s: t.s, bad: t.bad }; }

const scenes = {};
for (const lang of ['mn', 'en']) for (const size of [[390, 844], [1440, 900]]) {
  const scene = (name, go) => { scenes[`${name}-${lang}-${size[0]}`] = go; };
  scene('레벨왕복', async () => {
    const t = await fromLevel(lang, size), { page } = t;
    await see(t, '01-처음'); await page.click('#email-method'); await see(t, '02-이메일');
    await signIn(page, { ...PEOPLE.a, password: 'example-wrong' }); await says(page); await see(t, '03-틀린비밀번호');
    // 웹에서 온 요청은 로그인하면 바로 돌아간다. 그 허락이 한 번 실패하면 「연결하기」가 선다
    t.server.refuse = true; await signIn(page, PEOPLE.a, '#consent:not([hidden])'); await says(page); await see(t, '04-연결하기');
    await page.click('#approve'); await page.waitForURL(`${SITE}/level/`); await at(page, 'today');
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang); assert.equal(t.server.seen.token, 1);
    return done(t);
  });
  scene('가입', async () => {
    const t = await fromLevel(lang, size), { page } = t;
    await page.click('#switch-row [data-view="signup"]'); await see(t, '10-가입'); await page.click('#email-method'); await see(t, '11-가입이메일');
    await page.fill('#email', 'hana.park@example.com'); await page.fill('#password', 'example-pass-9'); await page.click('#auth-submit'); await says(page); await see(t, '12-나이확인');
    await page.check('#signup-age'); await page.click('#auth-submit'); await page.waitForSelector('#resend-confirm:not([hidden])'); await see(t, '13-메일보냄');
    return done(t);
  });
  scene('구글첫가입', async () => {
    const t = await fromLevel(lang, size), { page } = t;
    await signIn(page, PEOPLE.o, '#google-onboarding:not([hidden])'); await see(t, '20-구글첫가입');
    const said = () => page.textContent('#google-phone-status'), next = async (go) => { const was = await said(); await go(); await page.waitForFunction((old) => document.getElementById('google-phone-status').textContent !== old, was); };
    await page.fill('#google-phone', '+97699112233'); await page.click('#google-phone-send'); await says(page); await see(t, '21-동의먼저');
    await page.check('#google-privacy'); await next(() => page.click('#google-phone-send')); await see(t, '22-번호보냄');
    await page.fill('#google-phone-code', '123456'); await next(() => page.click('#google-phone-verify')); await see(t, '23-번호확인');
    await page.selectOption('#google-country', 'MN'); await page.fill('#google-age', '21'); await page.selectOption('#google-gender', 'other'); await page.waitForSelector('#google-gender-text-label:not([hidden])'); await see(t, '24-성별직접');
    await page.selectOption('#google-gender', 'female'); await page.click('#google-complete'); await page.waitForURL(`${SITE}/level/`); await at(page, 'today');
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang); assert.equal(t.server.seen.token, 1);
    return done(t);
  });
  scene('기존계정', async () => {
    const t = await fromLevel(lang, size), { page } = t;
    await signIn(page, PEOPLE.o, '#google-onboarding:not([hidden])'); await page.click('#google-existing'); await page.waitForSelector('#auth-panel:not([hidden])'); await says(page); await see(t, '25-기존계정으로');
    return done(t);
  });
  scene('비밀번호찾기', async () => {
    const t = await fromLevel(lang, size), { page } = t;
    await page.click('#email-method'); await page.click('#forgot-row [data-view="recover"]'); await see(t, '30-비밀번호찾기');
    await page.fill('#email', PEOPLE.a.email); await page.click('#auth-submit'); await says(page); await see(t, '31-메일보냄');
    // 메일의 링크는 새 탭에서 열린다. 앱에서 고른 말이 거기까지 이어져야 한다
    const mail = await page.context().newPage(); await mail.clock.setFixedTime(new Date(clock)); await mail.goto(`${SITE}/id/?view=reset&token_hash=${RESET}&type=recovery`, { waitUntil: 'networkidle' });
    const u = { ...t, page: mail }; await mail.waitForSelector('#auth-submit'); await see(u, '32-메일링크'); await mail.click('#auth-submit'); await mail.waitForSelector('#password-confirm-label:not([hidden])'); await see(u, '33-새비밀번호');
    await mail.fill('#password', 'example-next-1'); await mail.fill('#password-confirm', 'example-next-2'); await mail.click('#auth-submit'); await says(mail); await see(u, '34-두칸이다름');
    // 저장하면 내 계정이 열리고 그 위에 알림이 뜬다. 공개본의 이 알림에는 옛 이름(WORLD)이 남아 있어 후보에서 새 이름으로 바뀌는지 본다. 내 계정은 아직 한국어라 알림만 본다
    const was = await mail.textContent('#notice'); await mail.fill('#password-confirm', 'example-next-1'); await mail.click('#auth-submit'); await mail.waitForSelector('#account:not([hidden])');
    const saved = await (await mail.waitForFunction((old) => { const now = document.getElementById('notice').textContent.trim(); return now !== old.trim() && now; }, was)).jsonValue();
    await mail.screenshot({ path: path.join(ROOT, OUT, `${lang}-${size[0]}-35-새비밀번호저장.png`) }); assert.ok(!/[가-힣]/.test(saved) && saved.includes('SYNK LEVEL'), `새 비밀번호를 저장했다는 알림: ${saved}`);
    return done(t);
  });
  scene('막힌길', async () => {
    const t = await fromLevel(lang, size), { page } = t;
    await signIn(page, PEOPLE.u, '#resend-confirm:not([hidden])'); await see(t, '40-메일확인전'); await page.click('#resend-confirm'); await page.waitForTimeout(400); await see(t, '41-다시보냄');
    t.server.refuse = true; await signIn(page, PEOPLE.a, '#consent:not([hidden])'); await page.waitForFunction(() => !document.getElementById('deny').disabled); await page.click('#deny'); await page.waitForURL(`${SITE}/account/client.html**`); await page.waitForSelector('#connect:not([hidden])'); await see(t, '42-연결취소');
    t.server.cut = true; await page.click('#connect'); await page.waitForSelector('#retry-connect:not([hidden])'); await see(t, '43-끊김');
    await page.goto(PC, { waitUntil: 'networkidle' }); await page.waitForSelector('#consent:not([hidden])'); await see(t, '45-PC앱연결');
    await page.goto(`${SITE}/id/?authorization_id=gone-1`, { waitUntil: 'networkidle' }); await page.waitForSelector('#connection-restart:not([hidden])'); await see(t, '44-만료된연결');
    return done(t);
  });
  scene('끊긴인터넷', async () => {
    const t = await fromLevel(lang, size), { page } = t, home = `${SITE}/account/client.html?product=world`;
    await signIn(page, PEOPLE.a); await page.waitForURL(`${SITE}/level/`); await at(page, 'today');
    // 로그인은 됐는데 계정을 불러오지 못했다(표에 있는 오류와 없는 오류). 로그인이나 비밀번호를 탓하지 않고, 화면에 있는 단추를 누르라고 말해야 한다
    for (const [down, name] of [[true, '46-돌아온뒤끊김'], ['반', '47-모르는오류']]) {
      t.server.down = down; await page.goto(home); await page.waitForSelector('#notice.error'); await see(t, name);
      const [said, button] = [await page.textContent('#notice'), (await page.textContent('#retry-connect')).trim()]; assert.ok(said.includes(button), `누를 단추를 말하지 않는다: ${said}`);
    }
    t.server.down = true; await page.goto(`${SITE}/id/`); await page.waitForSelector('#notice.error'); await see(t, '48-로그인뒤끊김');
    // 다시 이어져 내 계정이 열리면, 거기서 여는 확인 창은 한 가지 말로만 보인다(내 계정은 아직 한국어라 단추까지 한국어다)
    t.server.down = false; await page.goto(home); await page.locator('.wp-tabs button').last().click(); assert.equal(await page.textContent('.wp-idcard h3'), NAME, '회원 이름은 옮기지 않는다'); await page.locator('#account button', { hasText: /계정 삭제|[Dd]elete/ }).first().click(); await page.waitForSelector('dialog[open]');
    const asked = await page.textContent('dialog[open]'), buttons = await page.locator('dialog[open] button').allTextContents(); assert.ok(!/[а-яөүё]/i.test(asked) && buttons.length > 1 && buttons.every((text) => /[가-힣]/.test(text)), `확인 창에 두 말이 섞였다: ${asked}`);
    assert.equal(await page.getAttribute('dialog[open]', 'lang'), 'ko');
    return done(t);
  });
  scene('PC앱창', async () => {
    // SYNK PC 앱은 돌아오는 화면을 자기 창에 띄우고, 로그인은 앱 본체가 맡아 못 한 까닭을 한국어로 넘긴다. 까닭마다 그 뜻이 고르신 말로 보여야 한다
    const s = await walk.start({ size, done: 0 }), { page } = s, t = { s, page, server: await serve(page.context(), { now: clock }), lang, size, bad: [] }, out = { configured: true, signedIn: false, status: 'signed-out' }, said = [];
    await page.addInitScript((out) => { window.synkDesktop = { getEnvironment: async () => ({ clientId: 'world' }), authStatus: async () => out, authSignIn: async () => ({ ...out, status: 'signing-in' }), authCancelSignIn: async () => out, onAuthChanged: (tell) => { window.tellAuth = tell; return () => {}; } }; }, out);
    await page.goto(`${SITE}/account/client.html?product=world&lang=${lang}`); await page.waitForSelector('#connect:not([hidden])'); await see(t, '60-PC앱창');
    await page.click('#connect'); await page.waitForSelector('#cancel-connect:not([hidden])'); await see(t, '61-PC앱로그인중');
    for (const error of REASONS) {
      const was = await page.textContent('#notice'); await page.evaluate((state) => window.tellAuth(state), { ...out, status: 'error', error });
      said.push(await page.waitForFunction((old) => { const now = document.getElementById('notice').textContent; return now !== old && now; }, was).then((now) => now.jsonValue()));
      await see(t, `62-PC앱-${error.code}`);
    }
    assert.ok(REASONS.length > 12 && new Set(said).size === REASONS.length, `까닭이 하나로 뭉개졌다: ${said.join(' / ')}`);
    return done(t);
  });
}

// ---- /world/: 진짜 서버(server.mjs)를 이 PC에 띄우고 https://synk.im/world/ 자리에 얹는다 ----
const talk = [process.env.SYNK_TALK_ROOT, path.resolve(ROOT, '../SYNK-talk'), path.join(os.homedir(), 'Documents/SYNK-talk')].filter(Boolean).find((dir) => fs.existsSync(path.join(dir, 'lib/world-v1-server.js')));
let worldServer = null;
async function startWorld() {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-id-languages-')), config = path.join(box, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ ...CONFIG, clients: { world: { clientId: 'world-web', redirectUri: `${SITE}/world/` } }, authorizationClients: [] }));
  const probe = net.createServer(); await new Promise((ok) => probe.listen(0, '127.0.0.1', ok)); const { port } = probe.address(); await new Promise((ok) => probe.close(ok));
  const child = spawn(process.execPath, [path.join(ROOT, 'experiences/synk-world-app/server.mjs')], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, SYNK_TALK_ROOT: talk, SYNK_WORLD_PORT: String(port), SYNK_WORLD_MODE: 'account', SYNK_WORLD_BASE_PATH: '/world/', SYNK_WORLD_ACCOUNT_CONFIG: config, SYNK_WORLD_DATA_DIR: path.join(box, 'data') } });
  worldServer = { child, box, home: `http://127.0.0.1:${port}` };
  for (let i = 0; ; i += 1) { if (child.exitCode !== null) throw new Error('/world/ 서버가 켜지기 전에 꺼졌다'); try { if ((await fetch(`${worldServer.home}/health`)).ok) return; } catch { /* 아직이다 */ } if (i > 300) throw new Error('/world/ 서버가 30초 안에 켜지지 않았다'); await new Promise((ok) => setTimeout(ok, 100)); }
}
const world = async (route, url) => { const response = await route.fetch({ url: worldServer.home + url.pathname + url.search, headers: {} }).catch(() => null); return response ? route.fulfill({ response }) : route.abort(); };
let starting = null;
for (const lang of ['mn', 'en']) for (const size of [[390, 844], [1440, 900]]) if (talk) scenes[`월드왕복-${lang}-${size[0]}`] = async () => {
  await (starting ??= startWorld());
  const s = await walk.start({ size, done: 0 }), { page } = s, server = await serve(page.context(), { now: clock, world }), t = { s, page, server, lang, size, bad: [] };
  await page.evaluate(() => localStorage.clear()); await page.goto(`${SITE}/world/?opening=off`, { waitUntil: 'domcontentloaded' });
  // 처음 온 사람의 세 물음(말, 한글, 튜터)을 지나 오른쪽 위의 계정 단추로 로그인한다
  const reads = 'dialog[open] [data-first-hangul=reads]', tutor = 'dialog[open] .tutor-option[data-tutor-id=mongle]';
  for (const clicks of [[`[data-lang-choice=${lang}]`, '[data-lang-confirm]'], [reads], [tutor, '.tutor-primary', '.tutor-primary[data-tutor-action=finish]']]) for (const at of clicks) await page.locator(at).first().click({ timeout: 60000 });
  await page.waitForSelector('.world-shell[data-entry=ready]'); await page.locator('.profile-control').click(); await page.locator('[data-world=account-login]').click();
  await page.waitForURL(`${SITE}/id/**`); await page.waitForSelector('#auth-panel:not([hidden])'); await see(t, '50-월드에서로그인');
  await signIn(page, PEOPLE.a); await page.waitForURL(`${SITE}/world/`); await page.waitForFunction((want) => document.documentElement.lang === want, lang); await page.waitForTimeout(500); assert.equal(server.seen.token, 1);
  s.errors.length = 0; // 가짜 서버에는 /world/의 기록이 없다. 여기서 보는 것은 로그인 길뿐이다
  return { s, bad: t.bad };
};
if (!talk) console.log('형제 저장소 SYNK-talk이 없어 /world/ 장면은 건너뛴다');

try { await run(scenes, { out: OUT, minutes: 8, make: { fake: units, fakeTeacher: true } }); }
finally { if (worldServer) { worldServer.child.kill(); await new Promise((ok) => worldServer.child.once('exit', ok)); fs.rmSync(worldServer.box, { recursive: true, force: true }); } }
