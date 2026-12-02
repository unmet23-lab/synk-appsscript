// Real /id/ UI and SDK, real Genie Edge handler and PostgreSQL; only GoTrue
// and the account portal's unrelated profile widgets use synthetic HTTP replies.
import assert from 'node:assert/strict';
import { guestRecord } from './guest-record.mjs';
import { randomUUID, createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createGenieServer } from '../server.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const mobile = process.argv.includes('--mobile');
const staticHost = process.argv.includes('--static');
const viewport = mobile ? {width:390,height:844} : {width:1440,height:900};
const screenshotDir = process.env.GENIE_QA_OUTPUT || path.join(root,'.tmp','genie-id-host-qa');
const talk = process.env.SYNK_TALK_ROOT || path.resolve(root,'../SYNK-talk');
const { createGenieBackend } = await import(pathToFileURL(path.join(talk,'supabase/functions/synk-genie/genie-runtime.mjs')));
const { createGenieDb } = await import(pathToFileURL(path.join(talk,'tests/lib/genie-db.mjs')));
const {sql,close} = await createGenieDb();
const key = 'sb_publishable_local_genie_browser_fixture_only';
const secret = randomUUID();
const accounts = ['first','second'].map(name=>({
  name, id:randomUUID(), owner:randomUUID(), email:name+'@example.invalid', session:randomUUID(),
}));
const tokens = new Map();
const calls = [], errors = [];
let origin, app, browser, handle;

function user(a) {
  return { id:a.id, aud:'authenticated',role:'authenticated',email:a.email,
    created_at:'2026-01-01T00:00:00Z',email_confirmed_at:'2026-01-01T00:00:00Z',
    app_metadata:{provider:'email',providers:['email']},user_metadata:{},identities:[{id:a.id,provider:'email'}] };
}
function issue(a) {
  const iat = Math.floor(Date.now()/1000);
  const encode = obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({alg:'HS256',typ:'JWT'});
  const payload = encode({sub:a.id,session_id:a.session,iat,exp:iat+3600,aud:'authenticated',role:'authenticated'});
  const token = header+'.'+payload+'.'+createHmac('sha256',secret).update(header+'.'+payload).digest('base64url');
  tokens.set(token,a);
  return {access_token:token,refresh_token:randomUUID(),expires_in:3600,expires_at:iat+3600,token_type:'bearer',user:user(a)};
}
async function serve(req,res) {
  const target = new URL(req.url,origin);
  const p = target.pathname;
  if (req.headers.origin && req.headers.origin !== app.url) {
    res.writeHead(403);return res.end();
  }
  if (!p.startsWith('/functions/v1/synk-genie/')) {
    res.setHeader('Access-Control-Allow-Origin',app.url);
    res.setHeader('Vary','Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204,{'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers':req.headers['access-control-request-headers']??''});
      return res.end();
    }
  }
  const json = (value,status=200)=>{
    res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
    res.end(JSON.stringify(value));
  };
  const body = async()=>{ const chunks=[]; for await(const chunk of req) chunks.push(chunk); return Buffer.concat(chunks); };
  const token = req.headers.authorization?.replace(/^Bearer /,'');
  const a = tokens.get(token);
  if (p.startsWith('/auth/v1/')) {
    assert.equal(req.headers.apikey,key);
    if (p==='/auth/v1/settings') return json({external:{email:true,google:false}});
    if (p==='/auth/v1/token' && target.searchParams.get('grant_type')==='password') {
      const login = JSON.parse(await body());
      const matched = accounts.find(row=>row.email===login.email && login.password==='synthetic-password');
      assert.ok(matched);
      calls.push({op:'login',owner:matched.owner});
      return json(issue(matched));
    }
    if (!a) return json({message:'Invalid session'},401);
    if (p==='/auth/v1/user') { calls.push({op:'user',owner:a.owner}); return json(user(a)); }
    if (p==='/auth/v1/logout') { calls.push({op:'logout',owner:a.owner}); tokens.delete(token); res.writeHead(204);return res.end(); }
    throw Error('Unexpected Auth endpoint '+p);
  }
  if (p==='/functions/v1/synk-account') {
    assert.ok(a);
    calls.push({op:'portal-account',owner:a.owner});
    if (target.searchParams.get('view')==='registration') return json({ok:true,required:false});
    return json({ok:true,account:{synk_user_id:a.owner,status:'active',profile:{display_name:a.name},providers:['email']},
      memberships:[],entitlements:[],sessions:[],dataRequests:[],learning:{enabled:false,revision:1},capabilities:{}});
  }
  if (p==='/functions/v1/synk-town/records' && req.method==='GET') {
    assert.ok(a);
    return json({ok:true,records:null});
  }
  if (p.startsWith('/functions/v1/synk-genie/')) {
    const response = await handle(new Request(target,{method:req.method,headers:req.headers,
      ...(req.method==='POST'?{body:await body()}:{})}));
    const data = await response.text();
    const op = p.split('/').at(-1);
    if (req.method!=='OPTIONS') calls.push({op,owner:a?.owner,status:response.status,returnedOwner:JSON.parse(data).owner});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    return res.end(data);
  }
  throw Error('Unexpected central endpoint '+p);
}
const host = http.createServer((req,res)=>serve(req,res).catch(e=>{
  errors.push(req.method+' '+req.url.split('?')[0]+' '+e.message);
  if (!res.headersSent) res.writeHead(500);
  res.end();
}));

async function verifyStaticGuestFlow(browser, permitted) {
  const guest = await browser.newContext({locale:'ko-KR', viewport, isMobile:mobile, hasTouch:mobile});
  try {
    guest.setDefaultTimeout(9000);
    await guest.route('**/*', route => {
      const url = new URL(route.request().url());
      const allowed = url.origin === app.url || (permitted.has(url.origin) && url.pathname.endsWith('/guest-start'));
      if (allowed && !url.pathname.startsWith('/api/')) return route.continue();
      errors.push('Unexpected guest request ' + url.pathname);
      return route.abort();
    });
    const page = await guest.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', res => { if (res.status() >= 400) errors.push('Guest HTTP ' + res.status() + ' ' + new URL(res.url()).pathname); });
    await page.goto(app.url + '/genie/');
    await page.getByRole('link', {name:'SYNK ID로 로그인'}).waitFor();
    await page.locator('[data-qa=topic]').fill('정적 체험 합성 과제');
    await page.locator('[data-qa=start]').click();
    for (let round = 1; round <= 3; round++) {
      await page.locator('[data-qa=round-label]').filter({hasText:'라운드 ' + round + ' / 3'}).waitFor();
      await page.locator('[data-qa=ab-choose]').first().click();
      await page.locator('[data-qa=reject-tag]').first().click();
      await page.locator('[data-qa=next-round]').click();
    }
    for (let i = 1; i <= 3; i++) {
      await page.locator('[data-qa=dilemma-label]').filter({hasText:'질문 ' + i + ' / 3'}).waitFor();
      await page.locator('[data-qa=dilemma-choice]:enabled').first().click();
    }
    await page.locator('[data-qa=proof-fetch]').click();
    await page.locator('[data-qa=proof-card]').nth(1).waitFor();
    assert.equal(await page.locator('[data-qa=proof-origin]').count(),0);
    await page.locator('[data-qa=proof-choose]').first().click();
    await page.locator('[data-qa=proof-reveal]').waitFor();
    await page.locator('[data-qa=proof-fix]').fill('결론부터 말해 줘요');
    await page.locator('[data-qa=proof-fix]').press('Enter');
    await page.locator('[data-qa=proof-fix-apply]').click();
    await page.locator('[data-qa=proof-fix-saved]').waitFor();
    await page.locator('[data-qa=to-export]').click();
    for (const id of ['genieMd','claude','chatgpt','gemini']) {
      const tab = page.locator('[data-qa=export-tabs] [data-id="' + id + '"]');
      await tab.click();
      await page.locator('[data-qa=export-tabs] [data-id="' + id + '"][aria-selected=true]').waitFor();
    }
  } finally { await guest.close(); }
}

try {
  await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
  origin = 'http://127.0.0.1:'+host.address().port;
  if (staticHost) {
    const {openStaticSite} = await import('./static-site.mjs');
    app = await openStaticSite(origin, key);
  } else {
    app = createGenieServer({port:0,mode:'demo',env:{GENIE_CLOUD_API_BASE:origin+'/functions/v1/synk-genie',
      GENIE_AUTH_URL:origin,GENIE_AUTH_PUBLISHABLE_KEY:key}});
    await app.listen(0);
  }
  for (const a of accounts) {
    await sql`insert into engine.synk_accounts(synk_user_id) values(${a.owner}::uuid)`;
    await sql`insert into engine.synk_auth_links(auth_user_id,synk_user_id) values(${a.id}::uuid,${a.owner}::uuid)`;
  }
  handle = createGenieBackend({sql,env:{SUPABASE_URL:origin,SUPABASE_ANON_KEY:key,GENIE_ALLOWED_ORIGINS:app.url,
    GENIE_GUEST_TICKET_SECRET:secret},modelFetch:async()=>assert.fail('unexpected provider call'),log(){}});
  const executablePath = [process.env.GENIE_QA_CHROME,chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p=>p && existsSync(p));
  browser = await chromium.launch({headless:true,executablePath});
  const context = await browser.newContext({locale:'ko-KR',viewport,isMobile:mobile,hasTouch:mobile});
  context.setDefaultTimeout(9000);
  const permitted = new Set([origin,app.url]);
  if (staticHost) await verifyStaticGuestFlow(browser, permitted);
  await context.route('**/*',route=>permitted.has(new URL(route.request().url()).origin)?route.continue():route.abort());
  context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
  const genie = await context.newPage(), topic = '로그인 전 입력한 합성 출판 과제';
  if (staticHost) {
    genie.on('request', req => {
      const url = new URL(req.url());
      if (!permitted.has(url.origin) || url.pathname.startsWith('/api/')) errors.push('unexpected Genie request ' + url.pathname);
    });
    genie.on('response', res => {
      if (new URL(res.url()).pathname.startsWith('/genie/') && !res.ok()) errors.push('package asset HTTP ' + res.status());
    });
  }
  await genie.goto(staticHost ? app.url + '/genie/' : app.url);
  const loginLink = genie.getByRole('link',{name:'SYNK ID로 로그인'});
  await loginLink.waitFor();
  await genie.waitForFunction(() => document.getElementById('genie-face')?.src.endsWith('/scenes/mongle-welcome.webp'));
  await genie.locator('#genie-face').evaluate(img => img.decode());
  const openingFaces = await genie.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => entry.initiatorType === 'img')
    .map(entry => decodeURIComponent(new URL(entry.name).pathname)));
  assert.ok(openingFaces.some(name => name.endsWith('/scenes/mongle-welcome.webp')));
  assert.ok(!openingFaces.some(name => name.endsWith('/몽글_눈웃음.webp')), 'The initial HTML must load the welcome scene directly');
  const box = await loginLink.boundingBox();
  assert.ok(box && box.x>=0 && box.y>=0 && box.x+box.width<=viewport.width+1 && box.y+box.height<=viewport.height,
    'Login control must be inside the initial viewport');
  if (process.argv.includes('--screenshots')) {
    await mkdir(screenshotDir,{recursive:true});
    await genie.evaluate(()=>document.fonts.ready);
    await genie.screenshot({path:path.join(screenshotDir,(staticHost?'static-':'')+(mobile?'mobile-login.png':'pc-login.png'))});
  }
  assert.equal(await genie.locator('meta[name=genie-api-base]').getAttribute('content'),origin+'/functions/v1/synk-genie');
  assert.equal(await genie.evaluate(()=>Object.hasOwn(window,'SYNK_GENIE')),false);
  await genie.locator('[data-qa=topic]').fill(topic);
  await genie.locator('[data-qa=start]').click();
  await genie.locator('[data-qa=ab-card]').first().waitFor();
  const [portal,portalDocument] = await Promise.all([
    context.waitForEvent('page'),
    context.waitForEvent('response',r=>r.url()===app.url+'/id/' && r.request().resourceType()==='document'),
    genie.getByRole('link',{name:'SYNK ID로 로그인'}).click(),
  ]);
  assert.equal(portalDocument.status(),200,'The standalone Genie server must serve the SYNK ID document');
  assert.equal(portal.url(),app.url+'/id/');
  async function login(a) {
    await portal.locator('#email-method').click();
    await portal.locator('#email').fill(a.email);
    await portal.locator('#password').fill('synthetic-password');
    await portal.locator('#auth-submit').click();
    await portal.locator('[data-action=sign-out]').waitFor();
  }
  const imported = genie.waitForResponse(r=>r.url().endsWith('/import') && r.ok());
  await Promise.all([imported,login(accounts[0])]);
  await genie.waitForFunction(guestRecord, {field:'matchesCount', expected:0});
  const legacy = await genie.evaluate(() => JSON.parse(localStorage.getItem('synk-genie:v1')));
  assert.deepEqual(legacy, { events: [], rev: Number.MAX_SAFE_INTEGER, migrated: 'indexeddb' });
  await genie.waitForFunction(expected=>document.getElementById('topic')?.value===expected,topic);
  const verifiedSession = owner=>calls.some(c=>c.op==='session' && c.owner===owner && c.returnedOwner===owner && c.status===200);
  assert.ok(verifiedSession(accounts[0].owner));
  const rows = await sql`select event from engine.genie_events where synk_user_id=${accounts[0].owner}::uuid`;
  assert.ok(rows.some(r=>r.event.payload.topic===topic));
  const persisted = await portal.evaluate(()=>JSON.parse(localStorage.getItem('sb-127-auth-token'))?.user?.id);
  assert.equal(persisted,accounts[0].id);
  await portal.locator('[data-action=sign-out]').click();
  await genie.getByRole('link',{name:'SYNK ID로 로그인'}).waitFor();
  assert.equal(await portal.evaluate(()=>localStorage.getItem('sb-127-auth-token')),null);
  const second = genie.waitForResponse(r=>r.url().endsWith('/ledger') && r.ok());
  await Promise.all([second,login(accounts[1])]);
  await genie.locator('#topic').waitFor();
  assert.equal(await genie.locator('#topic').inputValue(),'');
  assert.ok(verifiedSession(accounts[1].owner));
  assert.equal(calls.filter(c=>c.op==='import').length,1);
  assert.deepEqual(await sql`select event from engine.genie_events where synk_user_id=${accounts[1].owner}::uuid`,[]);
  for (const a of accounts) for (const op of ['login','user','portal-account','session','ledger']) assert.ok(calls.some(c=>c.op===op && c.owner===a.owner),op);
  assert.ok(calls.some(c=>c.op==='logout' && c.owner===accounts[0].owner));
  assert.deepEqual(errors,[]);
  console.log(viewport.width+'×'+viewport.height+(staticHost?' 정적 /genie/ 네 단계 체험·정정·내보내기,':' 단독 지니 서버')+' 몽글 첫 장면, /id/ 로그인·로그아웃, 게스트 과제 복원, 두 번째 계정 격리 통과');
} catch(error) {
  throw new Error(error.message+'\nLocal calls: '+calls.map(c=>c.op+(c.status?'@'+c.status:'')).join(', ')+'\n'+errors.join('\n'),{cause:error});
} finally {
  await browser?.close();
  await new Promise(resolve=>host.close(resolve));
  await app?.close();
  await close();
}
