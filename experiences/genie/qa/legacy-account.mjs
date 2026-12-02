// Local Chromium, a frozen pre-IndexedDB client, and the current Edge handler with disposable PostgreSQL.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { builder } from '../../../packages/genie/test/helpers.mjs';
import { taskKey } from '../../../packages/genie/src/index.mjs';
import { createGenieServer } from '../server.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const talk = process.env.SYNK_TALK_ROOT || path.resolve(root, '../SYNK-talk');
const { createGenieBackend } = await import(pathToFileURL(path.join(talk, 'supabase/functions/synk-genie/genie-runtime.mjs')));
const { createGenieDb } = await import(pathToFileURL(path.join(talk, 'tests/lib/genie-db.mjs')));
const predecessor = 'f0e7cab8d539e13be5f056280c8369a1bf6dd283';
const oldModules = new Map(['app.mjs', 'cloud-adapter.mjs', 'id-session.mjs'].map(name => [
  '/' + name, execFileSync('git', ['-C', root, 'show', predecessor + ':experiences/genie/public/' + name]),
]));
const local = createGenieServer({port:0, mode:'demo', env:{}});
const {url} = await local.listen(0);
const base = url + '/functions/v1/synk-genie/';
const {sql, close} = await createGenieDb();
const accounts = new Map();
async function newAccount() {
  const auth = randomUUID(), owner = randomUUID(), iat = Math.floor(Date.now()/1000);
  const claims = {sub:auth, session_id:randomUUID(), iat, exp:iat+900};
  const accessToken = 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.fixture';
  accounts.set(accessToken, auth);
  await sql`insert into engine.synk_accounts(synk_user_id) values(${owner}::uuid)`;
  await sql`insert into engine.synk_auth_links(auth_user_id,synk_user_id) values(${auth}::uuid,${owner}::uuid)`;
  return {owner, accessToken};
}
const handle = createGenieBackend({sql, env:{SUPABASE_URL:'https://auth.invalid',
  SUPABASE_ANON_KEY:'fixture', GENIE_ALLOWED_ORIGINS:url, GENIE_GUEST_TICKET_SECRET:'synthetic-legacy-browser-fixture-only'},
  authFetch:async (target,{headers}) => {
    assert.equal(target, 'https://auth.invalid/auth/v1/user');
    const id = accounts.get(headers.authorization.slice(7));
    return id ? Response.json({id, identities:[]}) : new Response(null,{status:401});
  }, modelFetch:assert.fail, log(){}});
function endpoint(account, op, body) {
  const init = {headers:{Authorization:'Bearer '+account.accessToken, 'X-Genie-Owner':account.owner}};
  if (body !== undefined) Object.assign(init, {method:'POST',
    headers:{...init.headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
  return handle(new Request(base+op, init));
}
async function call(account, op, body) {
  const response = await endpoint(account, op, body);
  assert.equal(response.status, 200, op);
  return response.json();
}
const topic = '구판 복원과 계정 이관의 합성 과제';
async function hasOriginal(account) {
  const rows = await sql`select event from engine.genie_events where synk_user_id=${account.owner}::uuid`;
  return rows.some(({event}) => JSON.stringify(event).includes(topic));
}
let browser;
try {
  const executablePath = [process.env.GENIE_QA_CHROME,chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(file => file && existsSync(file));
  browser = await chromium.launch({headless:true,executablePath});
  const owner = await newAccount(), fresh = await newAccount();
  const source = builder('demo');
  source.context(topic);
  const task = await call(owner, 'push', {base_rev:0,events:source.events});
  const backup = await call(owner, 'backup');
  assert.equal(backup.owner,owner.owner);
  const withdrawal = source.add('memory.retracted',{targetLayer:'context',canonicalKey:taskKey(topic)});
  const erased = await call(owner, 'push',{base_rev:task.server_rev,events:[withdrawal.ledger.events.at(-1)]});
  assert.equal(await hasOriginal(owner),false);

  // The expired guest UI deliberately reopens the old release after login. No new page observes the restore.
  async function loginAfterRestore(account, label, {previousMigration = false, staleClaim = false} = {}) {
    const context = await browser.newContext();
    try {
      const calls = [];
      await context.route('**/*', async route => {
        const req = route.request(), target = new URL(req.url());
        assert.equal(target.origin,url);
        if (oldModules.has(target.pathname)) return route.fulfill({contentType:'text/javascript',body:oldModules.get(target.pathname)});
        if (target.pathname === '/qa-account-snapshot') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>snapshot</title>'});
        if (!req.url().startsWith(base)) return route.continue();
        const res = await handle(new Request(req.url(), {method:req.method(),headers:req.headers(),body:req.postDataBuffer()}));
        calls.push({op:target.pathname.split('/').at(-1),status:res.status});
        return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
      });
      await context.addInitScript(({base,account}) => {
        let changed;
        window.SYNK_GENIE = {apiBase:base, getSession:() => sessionStorage.getItem('qa:login') ? account : null,
          subscribeSession(listener) { changed = listener; }};
        window.signInForTest = () => { sessionStorage.setItem('qa:login','yes'); changed(); };
      },{base,account});
      const old = await context.newPage();
      await old.goto(url);
      await old.locator('#topic').waitFor();
      const current = await context.newPage();
      await current.goto(url + '/qa-account-snapshot');
      await current.evaluate(async ({previousMigration,staleClaim,owner}) => {
        if (previousMigration) {
          // The previous migration left only the empty v1 ledger marker. No live
          // upgraded page is present when the frozen v1 client restores or logs in.
          localStorage.setItem('synk-genie:v1', JSON.stringify({events:[],rev:Number.MAX_SAFE_INTEGER,migrated:'indexeddb'}));
          localStorage.removeItem('synk-genie:guest-claim:v1');
          return;
        }
        if (staleClaim) {
          // A v1 client that previously got no import response can leave behind
          // its claim for a post-marker snapshot. Run just the early page guard.
          localStorage.setItem('synk-genie:v1',JSON.stringify({events:[],rev:Number.MAX_SAFE_INTEGER,migrated:'indexeddb'}));
          localStorage.setItem('synk-genie:guest-claim:v1',JSON.stringify({owner,guest_rev:2 ** 53,base_rev:0,reset_rev:0}));
          await import('/legacy-restore-guard.mjs');
          return;
        }
        const {BrowserLedger} = await import('/local-ledger.mjs');
        const ledger = await new BrowserLedger(localStorage,indexedDB).open();
        ledger.db.close();
      }, {previousMigration,staleClaim,owner:account.owner});
      await current.close();
      await old.locator('#open-drawer').click();
      const chooser = old.waitForEvent('filechooser');
      await old.locator('[data-qa=restore-replace]').click();
      await (await chooser).setFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
      await old.locator('[data-qa=restore-confirm-yes]').click();
      await old.waitForFunction(text => localStorage.getItem('synk-genie:v1')?.includes(text),topic);
      await Promise.all([old.waitForEvent('load'),old.evaluate(() => window.signInForTest())]);
      await old.locator('#topic').waitFor();
      assert.ok(calls.some(call => call.op==='ledger' && call.status===200));
      const statuses = calls.filter(call => call.op==='import').map(call => call.status);
      const persisted = await hasOriginal(account);
      console.log(label, '구판 이관 HTTP', statuses, 'SQL 원문', persisted);
      assert.deepEqual(statuses,previousMigration ? [200] : [], '구판 게스트 자동 이관 요청');
      assert.equal(persisted,previousMigration);
    } finally { await context.close(); }
  }
  await loginAfterRestore(await newAccount(),'이전 표식만 둔 대조군',{previousMigration:true});
  await loginAfterRestore(owner,'철회한 계정');
  const res = await call(owner, 'reset',{base_rev:erased.server_rev});
  await loginAfterRestore(owner,'초기화한 계정');
  await loginAfterRestore(fresh,'다른 첫 계정');
  await loginAfterRestore(await newAccount(),'구판 복원 판에 남은 이관 예약',{staleClaim:true});

  // An upgraded browser cannot cancel an import which the old client already submitted.
  // The receiving account's own erasures and the format of the submitted backup still matter.
  const oldImport = {base_rev:res.server_rev,events:backup.events,channel:'web'};
  assert.equal((await endpoint(owner,'import',oldImport)).status,409);
  assert.equal((await endpoint(fresh,'restore',{base_rev:0,backup,mode:'replace'})).status,403);
  assert.equal(await hasOriginal(fresh),false);
  const submitted = await call(fresh,'import',{...oldImport,base_rev:0});
  assert.ok(submitted.events.some(e => e.payload.topic===topic));
  assert.equal(await hasOriginal(fresh),true);
  assert.equal(await hasOriginal(owner),false);
  console.log('이미 제출한 소유자 없는 사건은 빈 계정의 정상 이관. 소유자 있는 백업의 다른 계정 직접 복원은 403, 초기화한 원계정의 옛 사건 이관은 409.');
} finally {
  await browser?.close();
  await local.close();
  await close();
}
