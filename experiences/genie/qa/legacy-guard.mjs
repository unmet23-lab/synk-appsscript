// Exercise the normal page entries when storage or account bootstrap cannot finish.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
import {createGenieServer} from '../server.mjs';
import {openStaticSite} from './static-site.mjs';
import {STORAGE_KEY, guestClaim, legacyMarker, legacyImportMarker} from '../public/legacy-restore-guard.mjs';
import {LEDGER_FORMAT, SCHEMA_VERSION} from '../../../packages/genie/src/index.mjs';
import {builder} from '../../../packages/genie/test/helpers.mjs';

const local = createGenieServer({port:0, mode:'demo', env:{}});
const {url} = await local.listen(0);
const site = await openStaticSite(url, 'sb_publishable_synthetic_guard');
const executablePath = [process.env.GENIE_QA_CHROME, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(file => file && existsSync(file));
const restored = JSON.stringify({format:LEDGER_FORMAT, schemaVersion:SCHEMA_VERSION, rev:2 ** 53,
  events:[{id:'synthetic',type:'context.stated',payload:{topic:'합성 전환 회귀'}}], settings:{}});
let browser;
try {
  browser = await chromium.launch({headless:true, executablePath});
  for (const mode of ['idb-absent','idb-denied','idb-pending','static-config-failed','storage-write-denied','visible','pageshow']) {
    const context = await browser.newContext();
    try {
      await context.route('**/*', route => {
        const target = new URL(route.request().url());
        if (target.origin !== url && target.origin !== site.url) return route.abort();
        if (mode === 'static-config-failed' && target.pathname === '/id/config.json') {
          return route.fulfill({status:503, body:'{}'});
        }
        return route.continue();
      });
      await context.addInitScript(({mode, key, restored, marker, claimKey, claimMarker}) => {
        const late = mode === 'visible' || mode === 'pageshow';
        localStorage.setItem(key, late ? marker : restored);
        if (mode === 'storage-write-denied') {
          localStorage.setItem(claimKey, claimMarker);
          const write = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k,v) {
            if (this === window.localStorage && !window.qaWritesEnabled) throw new DOMException('Disabled','QuotaExceededError');
            write.call(this,k,v);
          };
        }
        if (mode === 'idb-absent' || mode === 'storage-write-denied') {
          Object.defineProperty(window,'indexedDB',{value:undefined});
        } else if (mode === 'idb-pending' || mode === 'idb-denied') {
          Object.defineProperty(window,'indexedDB',{value:{open() {
            if (mode === 'idb-denied') throw new DOMException('Disabled','SecurityError');
            return new EventTarget();
          }}});
        }
      },{mode,key:STORAGE_KEY,restored,marker:legacyMarker,claimKey:guestClaim,claimMarker:legacyImportMarker});
      const page = await context.newPage();
      await page.goto(mode === 'static-config-failed' ? site.url + '/genie/' : url);
      if (mode === 'static-config-failed') await page.getByRole('button',{name:'다시 연결'}).waitFor();
      else if (mode !== 'idb-pending') await page.locator('#topic').waitFor();
      if (mode === 'storage-write-denied') {
        assert.equal(await page.locator('#topic').inputValue(),'');
        assert.equal(await page.evaluate(key => localStorage.getItem(key),STORAGE_KEY),restored);
        await page.evaluate(() => { window.qaWritesEnabled = true; dispatchEvent(new Event('focus')); });
      }
      if (mode === 'visible' || mode === 'pageshow') {
        // Same-tab setup delivers no storage event. Only a lifecycle check can clean it.
        await page.evaluate(({mode,key,restored}) => {
          localStorage.setItem(key,restored);
          if (mode === 'visible') document.dispatchEvent(new Event('visibilitychange'));
          else dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
        },{mode,key:STORAGE_KEY,restored});
      }
      await page.waitForFunction(({k,m,c,cm}) => localStorage.getItem(k) === m && localStorage.getItem(c) === cm,
        {k:STORAGE_KEY,m:legacyMarker,c:guestClaim,cm:legacyImportMarker},{timeout:5000});
      console.log(mode + ' OK');
    } finally { await context.close(); }
  }
  const source = builder('demo');
  const topic = '이전 판에만 있던 합성 과제';
  source.context(topic);
  const resetContext = await browser.newContext();
  try {
    await resetContext.addInitScript(({key,value}) => localStorage.setItem(key,value), {
      key:STORAGE_KEY, value:JSON.stringify({format:LEDGER_FORMAT,schemaVersion:SCHEMA_VERSION,
        events:source.events,settings:{},rev:1}),
    });
    const page = await resetContext.newPage();
    await page.goto(url);
    await page.waitForFunction(topic => document.querySelector('#topic')?.value === topic,topic);
    await page.evaluate(({key,value}) => {
      localStorage.setItem(key,value);
      dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    },{key:STORAGE_KEY,value:JSON.stringify({format:LEDGER_FORMAT,schemaVersion:SCHEMA_VERSION,
      events:[],settings:{},rev:2 ** 53})});
    await page.waitForFunction(({key,marker}) => document.querySelector('#topic')?.value === '' &&
      localStorage.getItem(key) === marker,{key:STORAGE_KEY,marker:legacyMarker},{timeout:5000});
    console.log('storage 알림을 놓친 구판의 빈 초기화도 페이지 복귀 시 반영 OK');
  } finally { await resetContext.close(); }
  // A real v1 reservation must survive migration, including when the previous
  // client is still inside its Web Lock. Only the legacy namespace gets a fence.
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.route(url + '/guard-fixture', r => r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    await page.goto(url + '/guard-fixture');
    const flags = await page.evaluate(async ({key,claimKey,claimMarker,marker,restored}) => {
      const {BrowserLedger, guestVisit} = await import('/local-ledger.mjs');
      const record = JSON.stringify({...JSON.parse(restored),rev:7});
      const reservation = JSON.stringify({owner:'synthetic-account',guest_rev:7,base_rev:0,reset_rev:0});
      localStorage.setItem(key, record);
      localStorage.setItem(claimKey, reservation);
      localStorage.setItem(guestVisit, 'synthetic-visit');
      let opened;
      await navigator.locks.request(claimKey, async () => {
        opened = new BrowserLedger(localStorage,indexedDB).open();
        // Wait for the real migration request to queue behind the old caller.
        const deadline = performance.now() + 5000;
        while (!(await navigator.locks.query()).pending.some(q => q.name === claimKey)) {
          if (performance.now() > deadline) throw Error('Migration did not queue behind the v1 lock');
          await new Promise(resolve => setTimeout(resolve,10));
        }
        if (localStorage.getItem(claimKey) !== reservation || localStorage.getItem(key) !== record) {
          throw Error('Migration altered an active v1 reservation');
        }
      });
      const guest = await opened;
      const retained = guest.load().rev === 7 && guest.store.getItem(claimKey) === reservation &&
        guest.store.getItem(guestVisit) === 'synthetic-visit';
      const fenced = localStorage.getItem(key) === marker && localStorage.getItem(claimKey) === claimMarker &&
        localStorage.getItem(guestVisit) === null;
      guest.db.close();
      await new Promise((resolve,reject) => {
        const request = indexedDB.deleteDatabase('synk-genie');
        request.onsuccess = resolve;
        request.onerror = () => reject(request.error);
      });
      localStorage.setItem(key,record);
      const reopened = await new BrowserLedger(localStorage,indexedDB).open();
      // Without the authoritative DB, this low revision could be the only copy
      // of a disputed first migration. Retain it for backup, never for automatic import.
      const protectedBackup = reopened.migrationOutcome === 'conflict' && !reopened.load().events.length &&
        !reopened.store.getItem(claimKey) && localStorage.getItem(key) === record;
      reopened.db.close();
      const again = await new BrowserLedger(localStorage,indexedDB).open();
      const stable = again.migrationOutcome === 'conflict' && localStorage.getItem(key) === record;
      // A v1 forced restore over the high marker is unambiguous, even after eviction.
      localStorage.setItem(key,restored);
      await again.protectLegacy();
      const fresh = !again.load().events.length && !again.store.getItem(claimKey) &&
        localStorage.getItem(key) === marker && localStorage.getItem(claimKey) === claimMarker;
      again.db.close();
      localStorage.clear();
      localStorage.setItem(key,record);
      const write = Storage.prototype.setItem;
      let quotaFailures = 0;
      Storage.prototype.setItem = function (k,v) {
        if (k === claimKey && this.getItem(key) !== marker) {
          quotaFailures++;
          throw new DOMException('Synthetic quota','QuotaExceededError');
        }
        write.call(this,k,v);
      };
      await new Promise((resolve,reject) => {
        const request = indexedDB.deleteDatabase('synk-genie');
        request.onsuccess = resolve;
        request.onerror = () => reject(request.error);
      });
      const constrained = await new BrowserLedger(localStorage,indexedDB).open();
      const quota = quotaFailures > 0 && constrained.load().rev === 7 && constrained.load().events.length === 1 &&
        localStorage.getItem(key) === marker && localStorage.getItem(claimKey) === claimMarker;
      constrained.db.close();
      return {retained,fenced,protectedBackup,stable,fresh,quota};
    },{key:STORAGE_KEY,claimKey:guestClaim,claimMarker:legacyImportMarker,marker:legacyMarker,restored});
    assert.deepEqual(flags,{retained:true,fenced:true,protectedBackup:true,stable:true,fresh:true,quota:true});
    console.log('진행 중 구판 예약 보존, IndexedDB 단독 삭제 후 불명확한 백업 보존·강제 복원본 차단, 할당량 부족 재시도 OK');
  } finally { await context.close(); }
} finally {
  await browser?.close();
  await site.close();
  await local.close();
}
