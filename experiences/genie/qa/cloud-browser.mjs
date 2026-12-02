// 두 개의 독립 브라우저 저장소와 같은 합성 HTTP 계정을 사용한다. 운영 세션/모델 호출 없음.
import assert from 'node:assert/strict';
import { guestRecord } from './guest-record.mjs';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createGenieServer } from '../server.mjs';
import { builder } from '../../../packages/genie/test/helpers.mjs';
import { taskKey } from '../../../packages/genie/src/index.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const talk = process.env.SYNK_TALK_ROOT || fileURLToPath(new URL('../../../../SYNK-talk/', import.meta.url));
const { createGenieBackend } = await import(pathToFileURL(path.join(talk, 'supabase/functions/synk-genie/genie-runtime.mjs')));
const { createGenieDb } = await import(pathToFileURL(path.join(talk, 'tests/lib/genie-db.mjs')));
const database = await createGenieDb();
const executablePath = [process.env.GENIE_QA_CHROME, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const app = createGenieServer({ port: 0, mode: 'demo', env: {} });
const browser = await chromium.launch({ headless: true, executablePath });
const { url } = await app.listen(0);
try {
  const guest = builder('demo');
  guest.session();
  guest.context('합성 과제 PC에서 휴대폰으로 이어 보기', '합성 과제의 첫 줄을 고르는 중', 'advanced');
  const sessions = [];
  const { sql } = database;
  await database.db.exec(await readFile(path.join(talk, 'supabase/migrations/20261202020000_genie_quota_c18.sql'), 'utf8'));
  for (let i = 0; i < 2; i++) {
    const auth = randomUUID(), owner = randomUUID();
    const iat = Math.floor(Date.now() / 1000);
    const payload = { sub: auth, session_id: randomUUID(), iat, exp: iat + 3600 };
    const accessToken = 'fixture.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.fixture';
    sessions.push({ auth, owner, accessToken });
    await sql`insert into engine.synk_accounts(synk_user_id) values(${owner}::uuid)`;
    await sql`insert into engine.synk_auth_links(auth_user_id,synk_user_id) values(${auth}::uuid,${owner}::uuid)`;
  }
  const handle = createGenieBackend({
    sql, env: { SUPABASE_URL: 'https://auth.invalid', SUPABASE_ANON_KEY: 'fixture', GENIE_ALLOWED_ORIGINS: new URL(url).origin },
    authFetch: async (target, { headers }) => {
      assert.equal(target, 'https://auth.invalid/auth/v1/user');
      const session = sessions.find(s => 'Bearer ' + s.accessToken === headers.authorization);
      return session ? Response.json({ id: session.auth, identities: [] }) : new Response(null, { status: 401 });
    },
    modelFetch: async () => assert.fail('unexpected model call'), log() {},
  });
  const calls = [], errors = [];
  async function open(viewport, firstGuest) {
    const context = await browser.newContext({ viewport });
    await context.route('**/functions/v1/synk-genie/**', async route => {
      const request = route.request();
      const account = request.headers()['x-genie-owner'];
      const path = new URL(request.url()).pathname.split('/').at(-1);
      calls.push({ account, path });
      const response = await handle(new Request(request.url(), {
        method: request.method(), headers: request.headers(), body: request.postDataBuffer(),
      }));
      const body = await response.text();
      if (!response.ok) errors.push(path + ' ' + response.status + ' ' + JSON.parse(body).error);
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body });
    });
    await context.addInitScript(({ events, identities }) => {
      if (events && !localStorage.getItem('qa:legacy-guest-seeded')) {
        localStorage.setItem('synk-genie:v1', JSON.stringify({ events, rev: 3, settings: {} }));
        localStorage.setItem('qa:legacy-guest-seeded', '1');
      }
      let listener;
      window.SYNK_GENIE = {
        apiBase: location.origin + '/functions/v1/synk-genie',
        getSession() {
          return identities[Number(sessionStorage.getItem('test-account')) || 0];
        },
        subscribeSession(fn) { listener = fn; },
      };
      window.switchTestAccount = () => { sessionStorage.setItem('test-account', '1'); listener(); };
    }, { events: firstGuest, identities: sessions.map(({ owner, accessToken }) => ({ owner, accessToken })) });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(url);
    try { await page.waitForSelector('#topic', { timeout: 8000 }); }
    catch { throw new Error('화면 시작 실패 ' + JSON.stringify({ errors, paths: calls.map(c => c.path), text: await page.locator('#main').innerText() })); }
    return page;
  }
  const text = guest.events[1].payload.topic;
  const pc = await open({ width: 1440, height: 900 }, guest.events);
  assert.equal(await pc.locator('#topic').inputValue(), text);
  const phone = await open({ width: 390, height: 844 }, null);
  assert.equal(await phone.locator('#topic').inputValue(), text);
  await pc.waitForFunction(guestRecord, {field:'matchesCount', expected:0});
  const legacy = await pc.evaluate(() => JSON.parse(localStorage.getItem('synk-genie:v1')));
  assert.deepEqual(legacy, { events: [], rev: Number.MAX_SAFE_INTEGER, migrated: 'indexeddb' });
  await pc.locator('#open-drawer').click();
  const [download] = await Promise.all([pc.waitForEvent('download'), pc.locator('[data-qa="backup-download"]').click()]);
  const bytes = await readFile(await download.path());
  const backup = JSON.parse(bytes.toString('utf8'));
  assert.equal(backup.owner, sessions[0].owner);
  assert.equal(bytes.toString('utf8'), JSON.stringify(backup));
  await Promise.all([
    pc.waitForResponse(r => r.url().endsWith('/restore') && r.status() === 200),
    pc.locator('[data-qa="restore-file"]').setInputFiles({ name: 'genie.json', mimeType: 'application/json', buffer: bytes }),
  ]);
  await pc.locator('#close-drawer').click();
  async function appendFromPhone(type, payload) {
    const status = await phone.evaluate(async ({ type, payload }) => {
      const { owner, accessToken } = window.SYNK_GENIE.getSession();
      const headers = { authorization: 'Bearer ' + accessToken, 'x-genie-owner': owner, 'content-type': 'application/json' };
      const base = window.SYNK_GENIE.apiBase;
      const ledger = await (await fetch(base + '/ledger', { headers })).json();
      const event = { id: crypto.randomUUID(), type, payload, origin: 'live', timestamp: new Date().toISOString(),
        seq: 1, schemaVersion: 1, source: type === 'memory.retracted' ? 'retracted' : 'declared' };
      return (await fetch(base + '/events', { method: 'POST', headers, body: JSON.stringify({ base_rev: ledger.server_rev, event }) })).status;
    }, { type, payload });
    assert.equal(status, 200);
  }
  await appendFromPhone('memory.retracted', { targetLayer: 'context', canonicalKey: 'skill' });
  await pc.reload();
  await pc.waitForSelector('#topic');
  assert.equal(await pc.locator('#topic').inputValue(), text);
  assert.equal(await pc.locator('#frustration').inputValue(), guest.events[1].payload.frustration);
  await appendFromPhone('memory.retracted', { targetLayer: 'context', canonicalKey: taskKey(text) });
  await pc.evaluate(() => window.dispatchEvent(new Event('focus')));
  await pc.waitForFunction(() => document.querySelector('#topic')?.value === '' && document.querySelector('#frustration')?.value === '');
  const nextTopic = '새로운 합성 과제';
  await appendFromPhone('context.stated', { ...guest.events[1].payload, topic: nextTopic, frustration: '' });
  for (const page of [pc, phone]) {
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(topic => document.querySelector('#topic')?.value === topic, nextTopic);
  }
  await phone.locator('#open-drawer').click();
  await phone.locator('[data-qa="reset-all"]').click();
  await Promise.all([phone.waitForResponse(r => r.url().endsWith('/reset')), phone.locator('[data-qa="reset-all"]').click()]);
  await pc.evaluate(() => window.dispatchEvent(new Event('focus')));
  await pc.waitForFunction(() => document.querySelector('#topic')?.value === '');
  await Promise.all([pc.waitForEvent('load'), pc.evaluate(() => window.switchTestAccount())]);
  await pc.waitForSelector('#topic');
  assert.equal(await pc.locator('#topic').inputValue(), '');
  assert.ok(calls.some(c => c.path === 'ledger' && c.account === sessions[1].owner));
  assert.equal(calls.filter(c => c.path === 'import').length, 1);
  assert.deepEqual(errors, []);
  console.log('PC 체험 이관, 모바일 이어 보기, 연속 부분 철회·재접속, 원격 새 과제, 초기화, 계정 전환 확인');
} finally {
  await browser.close();
  await app.close();
  await database.close();
}
