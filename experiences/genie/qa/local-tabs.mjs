// Two independent renderer pages share the production IndexedDB ledger in an isolated browser profile.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createGenieServer} from '../server.mjs';

const fixtures = ['합성 첫 과제', '합성 두 번째 과제'];
const exe = [process.env.GENIE_QA_CHROME, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
const server = createGenieServer({port:0, mode:'demo', env:{}});
const {url} = await server.listen(0);
const browser = await chromium.launch({executablePath:exe, headless:true});
const qa = (page, id) => page.locator('[data-qa="' + id + '"]');
try {
  const context = await browser.newContext({reducedMotion:'reduce'});
  await context.addInitScript(() => {
    window.qaReadLedger = async () => {
      const {BrowserLedger} = await import('/local-ledger.mjs');
      const db = window.qaReader ??= await new BrowserLedger(localStorage,indexedDB).open();
      await db.reload();
      return db.load();
    };
  });
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  const errors = [];
  for (const page of tabs) {
    page.on('pageerror', error => errors.push(error.message));
    // Deliver no storage events, as can happen to a suspended tab. CAS must still work.
    await page.addInitScript(() => addEventListener('storage', e => e.stopImmediatePropagation(), true));
  }
  await Promise.all(tabs.map((page,i) => page.goto(url).then(() => qa(page,'topic').fill(fixtures[i]))));
  const [left,right] = tabs;
  await left.evaluate(async () => {
    await window.qaReadLedger();
    // Test-only gate: both clicks must start from the same revision.
    const tx = window.qaReader.db.transaction('snapshots','readwrite');
    let held = true;
    window.releaseTestLock = () => { held = false; };
    await new Promise(started => {
      function next() {
        started();
        if (held) tx.objectStore('snapshots').get('synk-genie:v1').onsuccess = next;
      }
      tx.objectStore('snapshots').get('synk-genie:v1').onsuccess = next;
    });
  });
  await Promise.all(tabs.map(page => qa(page,'start').click()));
  await left.evaluate(() => window.releaseTestLock());
  await left.waitForFunction(async () => (await window.qaReadLedger()).events
    .some(e => e.type === 'ab.presented'));
  const topics = await left.evaluate(async () => (await window.qaReadLedger()).events
    .filter(e => e.type === 'context.stated').map(e => e.payload.topic));
  assert.equal(topics.length, 1);
  const winner = tabs[fixtures.indexOf(topics[0])];
  const stale = winner === left ? right : left;
  await stale.reload();
  assert.equal(await qa(stale,'topic').inputValue(), fixtures[tabs.indexOf(stale)]);
  // Keep a tab with a saved draft offline while the other tab retracts.
  const privateText = topics[0];
  await qa(stale,'topic').fill(privateText + ' 오프라인');
  await winner.locator('#open-drawer').click();
  const item = winner.locator('[data-qa="memory-item"]').filter({hasText:privateText}).first();
  await item.locator('[data-qa="memory-retract"]').click();
  await winner.waitForFunction(async text => !JSON.stringify((await window.qaReadLedger()).events).includes(text), privateText);
  await qa(stale,'start').click();
  await stale.waitForFunction(() => document.querySelector('#topic')?.value === '');
  await stale.reload();
  assert.ok(!(await qa(stale,'topic').inputValue()).includes(privateText));
  assert.ok(!(await stale.evaluate(async () => JSON.stringify((await window.qaReadLedger()).events))).includes(privateText));
  await qa(stale,'topic').fill('합성 초기화 전 초안');
  await qa(winner,'reset-all').click();
  await qa(winner,'reset-all').click();
  await winner.waitForFunction(async () => (await window.qaReadLedger()).events.length === 0);
  await qa(stale,'start').click();
  await stale.waitForFunction(() => document.querySelector('#topic')?.value === '');
  assert.deepEqual(await stale.evaluate(async () => (await window.qaReadLedger()).events), []);
  for (const capability of ['locks','indexedDB']) {
    const fallback = await browser.newContext();
    const page = await fallback.newPage();
    await page.addInitScript(name => Object.defineProperty(name === 'locks' ? navigator : window, name, {value:undefined}), capability);
    await page.goto(url);
    await qa(page,'topic').fill('합성 임시 체험');
    if (capability === 'indexedDB') assert.match(await qa(page,'banner-storage').innerText(), /이 탭에서만/);
    else assert.equal(await qa(page,'banner-storage').count(), 0);
    await qa(page,'start').click();
    await qa(page,'round-label').waitFor();
    const oldKey = await page.evaluate(() => JSON.parse(localStorage.getItem('synk-genie:v1')));
    assert.deepEqual(oldKey, capability === 'indexedDB' ? null : {events:[],rev:Number.MAX_SAFE_INTEGER,migrated:'indexeddb'});
    if (capability === 'locks') {
      await page.reload();
      assert.equal(await qa(page,'topic').inputValue(), '합성 임시 체험');
    }
    await fallback.close();
  }
  assert.deepEqual(errors, []);
  const migrated = await browser.newContext();
  const login = await migrated.newPage();
  await login.addInitScript(() => {
    localStorage.setItem('synk-genie:v1', JSON.stringify({rev:8, events:[{id:'guest-old',type:'context.stated',payload:{topic:'합성 이전 저장본'}}],settings:{}}));
    localStorage.setItem('synk-genie:guest-visit:v1', JSON.stringify({guest_id:'1'.repeat(32),guest_ticket:'fixture',emptyRev:0}));
  });
  await login.goto(url);
  await qa(login,'topic').waitFor();
  await login.evaluate(async () => {
    const {BrowserLedger,legacyMarker} = await import('/local-ledger.mjs');
    const {GenieCloudAdapter} = await import('/cloud-adapter.mjs');
    const guest = await new BrowserLedger(localStorage,indexedDB).open();
    if (guest.peekRev() !== 8 || !guest.store.getItem('synk-genie:guest-visit:v1') ||
        localStorage.getItem('synk-genie:v1') !== legacyMarker || localStorage.getItem('synk-genie:guest-visit:v1') !== null)
      throw new Error('Legacy migration or cleanup failed');
    const owner = 'synthetic-a';
    const cloud = new GenieCloudAdapter({apiBase:location.origin+'/functions/v1/synk-genie',getSession:()=>({owner,accessToken:'synthetic'})},
      {fetcher: async path => {
        if (path.endsWith('/ledger')) return Response.json({owner,server_rev:1,reset_rev:0,full:true,events:[]});
        await new Promise(resolve => {window.releaseImport = resolve;});
        return Response.json({error:'GUEST_CONTEXT_REQUIRED'}, {status:409});
      }});
    window.importCompleted = cloud.connect({guest});
  });
  await login.waitForFunction(() => Boolean(window.releaseImport));
  const guestPage = await migrated.newPage();
  await guestPage.goto(url);
  await guestPage.locator('#open-drawer').click();
  const confirmReset = async () => {
    await qa(guestPage,'reset-all').click();
    await qa(guestPage,'reset-all').click();
  };
  await confirmReset();
  await guestPage.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('이관 중'));
  await login.evaluate(async () => { window.releaseImport(); await window.importCompleted; });
  await confirmReset();
  await qa(guestPage,'act1').waitFor();
  await guestPage.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('모두 지웠어요'));
  assert.equal(await guestPage.evaluate(async () => {
    const {BrowserLedger} = await import('/local-ledger.mjs');
    const guest = await new BrowserLedger(localStorage,indexedDB).open();
    return !guest.load().events.length && !guest.store.getItem('synk-genie:guest-claim:v1') && !guest.store.getItem('synk-genie:guest-visit:v1');
  }), true);
  await migrated.close();
  const formerSource = await readFile(new URL('./fixtures/local-storage-v1.mjs', import.meta.url), 'utf8');
  for (const operation of ['reset','multiple-retractions']) {
    const windowCase = await browser.newContext();
    await windowCase.route('**/former-adapter.mjs', route => route.fulfill({contentType:'text/javascript',body:formerSource}));
    await windowCase.route('**/migration.html', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Migration window</title>'}));
    const [oldTab,newTab] = await Promise.all([windowCase.newPage(),windowCase.newPage()]);
    await Promise.all([oldTab,newTab].map(tab=>tab.goto(new URL('migration.html',url).href)));
    await oldTab.evaluate(async () => {
      const {LocalStorageAdapter} = await import('/former-adapter.mjs');
      window.core = await import('/packages/genie/src/index.mjs');
      window.previous = new LocalStorageAdapter();
      window.topic = (ledger, text) => core.appendEvent(ledger, {id:crypto.randomUUID(),origin:'demo',type:'context.stated',
        timestamp:new Date().toISOString(),payload:{topic:text,frustration:'',skillLevel:'advanced',inputMethod:'text',capturedDate:'2026-12-03'}}).ledger;
      const ledger = topic(topic(core.createLedger(),'민감 이전 A'),'민감 이전 B');
      if (ledger.events.length !== 2 || !previous.save({events:ledger.events,settings:{}},0).ok) throw new Error('Invalid v1 seed');
      window.initial = previous.load();
    });
    await newTab.evaluate(async () => {
      const {BrowserLedger} = await import('/local-ledger.mjs');
      window.reader = new BrowserLedger(localStorage,indexedDB);
      const original = reader.protectLegacy.bind(reader);
      let first = true;
      reader.protectLegacy = async (...args) => {
        if (first) { first = false; await new Promise(done=>{window.finishMigration = done;}); }
        return original(...args);
      };
      window.opening = reader.open();
    });
    await newTab.waitForFunction(() => typeof window.finishMigration === 'function');
    await oldTab.evaluate(op => {
      if (op === 'reset') { previous.reset(initial.rev); return; }
      for (const name of ['민감 이전 A','민감 이전 B']) {
        const base = previous.load();
        const result = core.retractMemory(core.createLedger(base.events), {targetLayer:'context',canonicalKey:core.taskKey(name),
          timestamp:new Date().toISOString(),id:crypto.randomUUID(),origin:'demo'});
        previous.save({events:result.ledger.events,settings:{}},base.rev);
      }
      const base = previous.load();
      previous.save({events:topic(core.createLedger(base.events),'남겨 둔 새 과제').events,settings:{}},base.rev);
    }, operation);
    await newTab.waitForFunction(rev => JSON.parse(localStorage.getItem('synk-genie:v1')).rev === rev, operation === 'reset' ? 2 : 4);
    const result = await newTab.evaluate(async () => { finishMigration(); await opening; return reader.load().events; });
    assert.ok(!JSON.stringify(result).includes('민감 이전'));
    if (operation === 'reset') {
      assert.deepEqual(result, []);
      await newTab.evaluate(async () => {
        // A queued storage notification from before the marker contains an old positive snapshot.
        const raw = JSON.stringify({format:'synk-genie-ledger',schemaVersion:1,rev:3,events:[{id:'old',payload:{topic:'민감 이전 A'}}],settings:{}});
        await reader.protectLegacy(raw, JSON.stringify({rev:2}), true);
        if (reader.load().events.length) throw new Error('Pre-reset history returned');
      });
    } else {
      assert.equal(result.filter(e=>e.type === 'memory.retracted').length, 2);
      assert.ok(JSON.stringify(result).includes('남겨 둔 새 과제'));
    }
    await windowCase.close();
  }
  for (const intervening of ['none','new-event','reserved-import']) {
    const versions = await browser.newContext();
    await versions.route('**/former-adapter.mjs', route => route.fulfill({contentType:'text/javascript',body:formerSource}));
    await versions.route('**/former-tab.html', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>v1 fixture</title>'}));
    const former = await versions.newPage();
    await former.goto(new URL('former-tab.html',url).href);
    await former.evaluate(async () => {
      const {LocalStorageAdapter} = await import('/former-adapter.mjs');
      window.oldWriter = new LocalStorageAdapter();
      const saved = oldWriter.save({events:[{id:'old',type:'context.stated',payload:{topic:'합성 이전 탭 과제'}}],settings:{}},0);
      window.beforeMigration = oldWriter.load();
      if (!saved.ok) throw new Error('Fixture did not persist');
    });
    const current = await versions.newPage();
    await current.goto(url);
    await qa(current,'topic').waitFor();
    await current.evaluate(async action => {
      const {BrowserLedger, guestClaim} = await import('/local-ledger.mjs');
      window.newReader = await new BrowserLedger(localStorage,indexedDB).open();
      window.obsoleteSeen = 0;
      addEventListener('storage', e => {
        if (e.key === 'synk-genie:v1' && JSON.parse(e.newValue)?.migrated !== 'indexeddb') window.obsoleteSeen++;
      });
      if (action === 'none') return;
      await newReader.transact(() => {
        const data = newReader.load();
        if (action === 'new-event') newReader.save({events:[...data.events,{id:'new',type:'session.started'}],settings:{}},data.rev);
        else newReader.store.setItem(guestClaim, JSON.stringify({owner:'a',guest_rev:data.rev,base_rev:0,reset_rev:0}));
      });
    }, intervening);
    const staleResults = await former.evaluate(() => {
      const prev = window.beforeMigration;
      return [prev.events, [{id:'t',type:'memory.retracted'}]].map(events => oldWriter.save({events,settings:{}},prev.rev));
    });
    assert.ok(staleResults.every(r => r.conflict && !r.ok));
    assert.equal(await former.evaluate(() => oldWriter.reset(beforeMigration.rev).ok), true);
    await current.waitForFunction(() => window.obsoleteSeen >= 1 && JSON.parse(localStorage.getItem('synk-genie:v1'))?.migrated === 'indexeddb');
    const remaining = await current.evaluate(async () => { await newReader.reload(); return newReader.load().events.map(e => e.id); });
    assert.deepEqual(remaining, intervening === 'none' ? [] : intervening === 'new-event' ? ['old','new'] : ['old']);
    // The previous release force-restores even an obsolete snapshot. It must never enter IDB.
    await former.evaluate(() => oldWriter.save({events:[{id:'forced',payload:{topic:'합성 구판 강제 복원'}}],settings:{}},beforeMigration.rev,{force:true}));
    await current.waitForFunction(() => window.obsoleteSeen >= 2 && JSON.parse(localStorage.getItem('synk-genie:v1'))?.migrated === 'indexeddb');
    assert.ok(!await current.evaluate(async () => { await newReader.reload(); return JSON.stringify(newReader.load()).includes('합성 구판 강제 복원'); }));
    await versions.close();
  }
  const account = await browser.newContext();
  const owner = 'synthetic-owner';
  let serverRev = 4, rows = [], resetRequests = 0;
  await account.addInitScript(() => {
    window.SYNK_GENIE = {apiBase:location.origin+'/functions/v1/synk-genie',getSession:()=>({owner:'synthetic-owner',accessToken:'synthetic'})};
  });
  await account.route('**/functions/v1/synk-genie/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/push')) {
      const {base_rev,events} = route.request().postDataJSON();
      assert.equal(base_rev,serverRev);
      rows.push(...events);
      serverRev++;
    }
    if (path.endsWith('/reset')) { resetRequests++; rows = []; serverRev++; }
    await route.fulfill({json:{owner,server_rev:serverRev,reset_rev:0,full:true,events:rows}});
  });
  const [armed,writer] = await Promise.all([account.newPage(),account.newPage()]);
  await Promise.all([armed.goto(url),writer.goto(url)]);
  await armed.locator('#open-drawer').click();
  await qa(armed,'reset-all').click();
  await writer.evaluate(async () => {
    const {GenieCloudAdapter} = await import('/cloud-adapter.mjs');
    const remote = new GenieCloudAdapter(window.SYNK_GENIE);
    const {appendEvent,createLedger} = await import('/packages/genie/src/index.mjs');
    await remote.connect();
    const snapshot = remote.load();
    const added = appendEvent(createLedger(),{id:'new-event',type:'session.started',origin:'demo',
      timestamp:new Date().toISOString(),payload:{character:'mongle',domain:'work'}});
    remote.save({events:added.ledger.events,settings:{}}, snapshot.rev);
    await remote.sync();
  });
  await armed.evaluate(() => dispatchEvent(new Event('focus')));
  await armed.waitForFunction(() => document.querySelector('[data-qa=drawer-stats]')?.textContent.includes('모은 기록 1개'));
  assert.equal(await qa(armed,'reset-all').innerText(), '정말 모두 지우기');
  await qa(armed,'reset-all').click();
  await armed.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('최신 기록을 확인'));
  assert.equal(resetRequests, 0);
  assert.equal(rows.length, 1);
  await qa(armed,'reset-all').click();
  await qa(armed,'reset-all').click();
  await armed.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('모두 지웠어요'));
  assert.equal(resetRequests, 1);
  assert.equal(rows.length, 0);
  await account.close();
  const timings = (await Promise.all(tabs.map(tab => tab.evaluate(async () => {
    const {BrowserLedger, editGuestLedger} = await import('/local-ledger.mjs');
    const ledger = await new BrowserLedger(localStorage,indexedDB,'synk-genie:synthetic-qa-bench').open();
    const events = Array.from({length:1000}, (_,i) => ({id:String(i), type:'context.stated', payload:{topic:'합성 부하 자료'}}));
    const samples = [];
    for (let i=0; i<20; i++) {
      const base = ledger.peekRev(), start = performance.now();
      const result = await editGuestLedger(ledger, navigator.locks, base, () => ledger.save({events,settings:{}},base));
      samples.push({ms:performance.now()-start, saved:result.value?.ok === true});
    }
    return samples;
  })))).flat();
  const committed = timings.filter(t => t.saved).length;
  const storedRev = await left.evaluate(async () => {
    const {BrowserLedger} = await import('/local-ledger.mjs');
    return (await new BrowserLedger(localStorage,indexedDB,'synk-genie:synthetic-qa-bench').open()).peekRev();
  });
  assert.equal(committed, storedRev);
  const ordered = timings.map(t => t.ms).sort((a,b) => a-b);
  console.log(`비로그인 2개 탭, 1,000건 원장 저장 40회 중 ${committed}회 커밋, 나머지 판 충돌. 대기 포함 p95 ${ordered[37].toFixed(1)}ms`);
  console.log('두 탭 경쟁·철회·초기화, 초안 재접속, 기존 원장 이관·원본 제거, 로그인 이관 중 초기화 차단·확정 거절 뒤 파기, 미지원 브라우저 체험 통과');
} finally {
  await browser.close();
  await server.close();
}
