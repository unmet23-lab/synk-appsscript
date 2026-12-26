// node experiences/synk-level/qa/link.mjs [장면 이름 앞글자,…] [--account=<폴더>]   폴더를 주면 계정 화면의 파일을 거기서 먼저 찾는다(공개본에 얹은 후보를 눌러 볼 때)
// 글을 맡기려는데 로그인이 끝나 있을 때, 진짜 통로(lib/link.mjs)와 진짜 계정 화면(experiences/synk-account의 dist/client.js)을 지나 쓰던 글로 돌아오는지 눌러 본다.
// 로그인 서버와 선생님만 가짜다. 바깥으로는 아무것도 나가지 않는다. 캡처는 .tmp/synk-level-link-qa/에 남긴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { buildBank } from '../tools/build-teacher-bank.mjs';
import { packUnit } from '../tools/pack-units.mjs';
import { run, shot, stored } from './kit.mjs';
import { at, btn, giveSound, walker } from './walk.mjs';

const HERE = path.join(import.meta.dirname, '..'), ACCOUNT = path.join(HERE, '../synk-account'), AUTH = 'https://auth.example.test', NOTE = 'u13-12';
const SHOTS = '.tmp/synk-level-link-qa', FLAG = process.argv.slice(2).find((x) => x.startsWith('--account')), GIVEN = FLAG?.startsWith('--account=') ? FLAG.slice(10) : ''; // 폴더가 틀렸는데 본선 것을 눌러 보고 통과라고 하지 않게 먼저 본다
if (FLAG && !(GIVEN && ['client.html', 'dist/client.js'].every((name) => fs.existsSync(path.join(GIVEN, name))))) throw new Error(`--account=<폴더>에 client.html과 dist/client.js가 없다: ${GIVEN || '빈칸'}`);
// 캡처 폴더는 시작할 때 통째로 비운다. 그 안에 둔 후보는 함께 지워진다
const real = (dir) => { try { return fs.realpathSync.native(dir); } catch { return path.resolve(dir); } }, shots = path.join(HERE, '../..', SHOTS);
if (GIVEN && [[shots, path.resolve(GIVEN)], [real(shots), real(GIVEN)]].some(([box, dir]) => { const way = path.relative(box, dir); return !way.startsWith('..') && !path.isAbsolute(way); })) throw new Error(`${SHOTS}은 시작할 때 비우는 폴더다. 후보를 다른 곳에 두고 다시 친다: ${GIVEN}`);
// 준 폴더에 없는 것은 모양과 그림만 본선에서 가져온다. 쪽과 코드가 없으면 없는 대로 보여야 한다
const accountFile = (name) => [GIVEN || ACCOUNT, /\.(css|webp|png|svg|woff2|webmanifest)$/.test(name) && ACCOUNT].filter(Boolean).map((dir) => path.join(dir, name)).find((file) => fs.existsSync(file));
const units = giveSound(['u13', 'u14'].map((name) => packUnit(name).data)), walk = walker(units), { hash } = buildBank();
const MINE = '다음 주 월요일부터 두 주 동안 아침 샌드위치를 팔아요. 주문은 카운터에서 받아 줘요.';
const CONFIG = { version: 1, supabaseUrl: AUTH, supabasePublishableKey: 'sb_publishable_synthetic', portalUrl: 'https://synk.im/id/', clients: { world: { clientId: 'world-web', redirectUri: 'https://synk.im/account/client.html?product=world' } } };
const LINK = buildSync({ stdin: { contents: "import { createLink } from './lib/link.mjs'; window.synkTeacherLink = createLink();", resolveDir: HERE }, bundle: true, write: false, format: 'iife', target: 'safari15' }).outputFiles[0].text;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/json' };

/** 가짜 로그인 서버와 선생님. says는 로그인 화면이 차례로 하는 일이다: ok 허락, no 취소, cut 허락했지만 토큰을 받다가 끊김 */
async function serve({ page }, says) {
  const seen = { login: 0, renew: 0, teacher: [] }, good = new Set(['token-0']);
  let codes = 0;
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(body) });
  await page.context().route((url) => url.origin === AUTH || /^\/(account|(try\/)?learning-hub)\//.test(url.pathname), async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (request.method() === 'OPTIONS') return json(route, 200, {});
    if (url.pathname.includes('/learning-hub/')) return route.fulfill({ contentType: 'text/javascript', body: '' });
    if (url.pathname === '/account/config.json') return json(route, 200, CONFIG);
    if (url.pathname.startsWith('/account/')) { const file = accountFile(url.pathname.slice(9)); return file ? route.fulfill({ contentType: MIME[path.extname(file)], body: fs.readFileSync(file) }) : route.fulfill({ status: 404, body: '' }); }
    if (url.pathname === '/auth/v1/oauth/authorize') {
      seen.login += 1;
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.searchParams.set('state', url.searchParams.get('state')); back.searchParams.set(...(says[0] === 'no' ? ['error', 'access_denied'] : ['code', `code-${codes += 1}`]));
      if (says[0] === 'no') says.shift();
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>로그인</title><script>location.replace(${JSON.stringify(back.href)})</script>` });
    }
    if (url.pathname === '/auth/v1/oauth/token') {
      const asked = new URLSearchParams(request.postData());
      if (asked.get('grant_type') === 'refresh_token') { seen.renew += 1; return json(route, 400, { error: 'invalid_grant' }); }
      if (says.shift() === 'cut') return route.abort();
      good.add('token-1');
      return json(route, 200, { access_token: 'token-1', refresh_token: 'renew-1', expires_in: 3600 });
    }
    const body = JSON.parse(request.postData()), token = request.headers().authorization.slice(7), ok = good.has(token);
    seen.teacher.push({ where: url.pathname, token, ok, ...body });
    if (!ok) return json(route, 401, { ok: false });
    if (body.action === 'status') return json(route, 200, url.pathname.endsWith('/world-teacher') ? { ok: true, accountId: 'qa', open: { fix: true, talk: false }, left: { fix: 2, talk: 0 }, content_hash: hash } : { ok: true, accountId: 'qa', enabled: false });
    return json(route, 200, { ok: true, accountId: 'qa', status: 'ok', resend: false, covers: ['m1', 'm2', 'm3', 'm4', 'm5'].map((id) => ({ id, ok: true })), fixes: [{ at: 2, from: '줘요', to: '드려요', rule_id: null }] });
  });
  return { seen, expire: () => good.clear() };
}

/** 글을 쓰고 맡기려는 순간에 로그인이 끝난다 → 로그인 단추가 선 화면 */
async function stopped(says, size) {
  const s = await walk.start({ size, done: Number(NOTE.slice(4)) - 1, init: [{ content: LINK }] }), { page } = s, { seen, expire } = await serve(s, says);
  await page.evaluate(() => sessionStorage.setItem('synk.oauth.session.world', JSON.stringify({ access_token: 'token-0', refresh_token: 'renew-0', expires_at: Date.now() + 3600000 })));
  await btn(page).click(); await page.waitForSelector('.study[data-kind=brief]'); await btn(page).click(); await page.waitForSelector('.study[data-kind=write]');
  await page.fill('.writer textarea', MINE); await btn(page).click(); await page.waitForSelector('.facts.terms');
  expire(); await btn(page).click();
  await page.waitForFunction(() => document.querySelectorAll('.dock .btn').length === 2 && !document.querySelector('.heed[role], .terms'));
  assert.equal(await page.evaluate(() => sessionStorage.getItem('synk.oauth.session.world')), null, '끝난 로그인은 치운다');
  assert.deepEqual([seen.teacher.filter((x) => !x.ok).map((x) => x.action), seen.renew], [['fix'], 1], '거절된 글은 한 번만 보냈고 새 토큰도 한 번만 물었다');
  return { s, page, seen };
}
/** 돌아와서 쓰던 글을 맡기고 공부를 끝낸다 */
async function finish({ s, page, seen }, logins) {
  await page.waitForURL('https://synk.im/level/'); await at(page, 'today');
  await btn(page).click(); await page.waitForSelector('.facts.terms');
  assert.equal(await page.locator('.sheet').textContent(), MINE, '쓰던 글이 그대로 있다');
  await btn(page).click(); await page.waitForSelector('.edit');
  const bad = await shot(s, '돌아와서고침'), last = seen.teacher.at(-1);
  assert.deepEqual([last.where, last.token, last.action, last.texts[0]], ['/functions/v1/world-teacher', 'token-1', 'fix', MINE]);
  assert.equal(seen.login, logins);
  await btn(page).click(); await btn(page).click(); await at(page, 'today');
  assert.ok((await stored(page)).done.includes(NOTE));
  assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('synk.')).sort()), ['synk.oauth.session.world'], '쓰고 난 로그인 표는 남지 않는다');
  assert.ok(!JSON.stringify(await page.evaluate(() => ({ ...localStorage }))).includes('token-'), '토큰은 이 탭 밖에 적지 않는다');
  // 거절된 토큰, 거절된 갱신, 끊긴 교환은 이 점검이 일부러 낸 것이다
  const mine = s.errors.filter((x) => !/status of 40[01] |net::ERR_FAILED/.test(x));
  s.errors.splice(0, s.errors.length, ...mine);
  return bad;
}
const account = (page) => page.waitForSelector('#connect:not([hidden])');
const scenes = {};
for (const size of [[390, 844], [1440, 900]]) scenes[`로그인-${size[0]}`] = async () => {
  const t = await stopped(['ok'], size); await btn(t.page).click();
  return { s: t.s, bad: await finish(t, 1) };
};
scenes['취소하고다시'] = async () => {
  const t = await stopped(['no', 'ok']), { page } = t; await btn(page).click(); await account(page);
  assert.match(await page.locator('#product-copy').innerText(), /SYNK LEVEL로 돌아가요/);
  assert.equal(await page.getByRole('link', { name: 'SYNK LEVEL로 돌아가기' }).evaluate((el) => el.href), 'https://synk.im/level/');
  await page.screenshot({ path: path.join(HERE, '../../.tmp/synk-level-link-qa/계정화면-취소.png') });
  await page.locator('#connect').click();
  return { s: t.s, bad: await finish(t, 2) };
};
scenes['끊겼다가다시'] = async () => {
  const t = await stopped(['cut', 'ok']), { page } = t; await btn(page).click(); await page.waitForSelector('#retry-connect:not([hidden])');
  await page.screenshot({ path: path.join(HERE, '../../.tmp/synk-level-link-qa/계정화면-끊김.png') });
  await page.locator('#retry-connect').click(); 
  return { s: t.s, bad: await finish(t, 1) };
};
await run(scenes, { out: SHOTS, minutes: 5, make: { fake: units, fakeTeacher: true } });
