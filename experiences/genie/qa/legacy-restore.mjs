// Run both releases at the same loopback origin, with a temporary, restartable Chromium profile.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createGenieServer} from '../server.mjs';
import {guestRecord} from './guest-record.mjs';

const release = 'f0e7cab8d539e13be5f056280c8369a1bf6dd283';
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const originalFiles = new Map();
const task = '구판 복원 동작 검증용 합성 과제';
const key = 'synk-genie:v1';
const failures = [];
const qa = (page, name) => page.locator(`[data-qa="${name}"]`);
const temp = await mkdtemp(path.join(os.tmpdir(), 'synk-genie-old-restore-'));
const backupPath = path.join(temp, 'downloaded-guest.json');
const app = createGenieServer({port:0, mode:'demo', env:{}});
const {url} = await app.listen(0);
const executablePath = [process.env.GENIE_QA_CHROME, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(item => item && existsSync(item));
let context;

async function startProfile() {
  const profile = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
    executablePath, headless:true, reducedMotion:'reduce', acceptDownloads:true, serviceWorkers:'block',
  });
  profile.setDefaultTimeout(10000);
  await profile.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.origin !== url) {
      failures.push('unexpected external request');
      return route.abort();
    }
    if (target.pathname === '/qa-legacy-observer') {
      return route.fulfill({contentType:'text/html', body:'<!doctype html><title>Storage observation</title>'});
    }
    return route.continue();
  });
  profile.on('page', page => page.on('pageerror', error => failures.push(error.name)));
  return profile;
}

// Load the frozen document, all its browser code and the engine from local Git. Assets
// and demo API requests are served by the loopback server. The old tab never navigates again.
async function openOld() {
  const page = await context.newPage();
  await page.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.origin !== url) return route.fallback();
    const requestPath = target.pathname;
    let file;
    if (requestPath === '/') file = 'experiences/genie/public/index.html';
    else if (/^\/(app\.mjs|cloud-adapter\.mjs|id-session\.mjs|genie\.css)$/.test(requestPath)) {
      file = 'experiences/genie/public' + requestPath;
    } else if (/^\/packages\/genie\/src\/[a-z]+\.mjs$/.test(requestPath)) file = requestPath.slice(1);
    else return route.fallback();
    if (!originalFiles.has(file)) {
      originalFiles.set(file, execFileSync('git', ['show', release + ':' + file], {cwd:repo, encoding:'utf8'}));
    }
    const source = originalFiles.get(file);
    if (requestPath === '/') {
      return route.fulfill({contentType:'text/html; charset=utf-8',
        body:source.replace('__GENIE_TOKEN__', app.token).replace('__GENIE_MODE__', 'demo')});
    }
    return route.fulfill({contentType:file.endsWith('.css') ? 'text/css' : 'text/javascript', body:source});
  });
  await page.goto(url);
  return page;
}

async function observe() {
  const page = await context.newPage();
  await page.goto(url + '/qa-legacy-observer');
  await page.evaluate(({key, task}) => {
    window.restoreWrites = 0;
    addEventListener('storage', event => {
      if (event.key === key && event.newValue?.includes(task)) window.restoreWrites++;
    });
  }, {key, task});
  return page;
}

const oldHasText = page => page.evaluate(({key, task}) => localStorage.getItem(key)?.includes(task) ?? false, {key, task});
const hasMarker = key => JSON.parse(localStorage.getItem(key))?.migrated === 'indexeddb';
async function readTombstone(page) {
  const events = await page.evaluate(guestRecord, {field:'events'});
  assert.ok(events.some(event => event.type === 'memory.retracted'));
  assert.ok(events.some(event => event.type === 'context.stated' && event.redacted));
  assert.equal(JSON.stringify(events).includes(task), false);
  return events;
}

async function drawer(page) {
  if (!await qa(page,'restore-replace').isVisible()) await page.locator('#open-drawer').click();
}

async function restoreOld(old, observer) {
  const count = await observer.evaluate(() => window.restoreWrites);
  await drawer(old);
  const [chooser] = await Promise.all([old.waitForEvent('filechooser'), qa(old,'restore-replace').click()]);
  await chooser.setFiles(backupPath);
  // The old UI downloads its own pre-replacement backup before it writes the selected file.
  const [backup] = await Promise.all([old.waitForEvent('download'), qa(old,'restore-confirm-yes').click()]);
  assert.match(backup.suggestedFilename(), /^synk-genie-before-restore-/);
  await observer.waitForFunction(n => window.restoreWrites > n, count);
}

try {
  context = await startProfile();
  const old = await openOld();
  let navigations = 0;
  old.on('framenavigated', frame => { if (frame === old.mainFrame()) navigations++; });
  await qa(old,'topic').fill(task);
  await qa(old,'start').click();
  await qa(old,'ab-card').first().waitFor();
  await drawer(old);
  const [download] = await Promise.all([old.waitForEvent('download'), qa(old,'backup-download').click()]);
  await download.saveAs(backupPath);
  const original = await readFile(backupPath);
  assert.ok(JSON.parse(original).events.some(event => event.payload.topic === task));

  let observer = await observe();
  const latest = await context.newPage();
  // A suspended renderer can miss storage notifications. Keep this switch off for the
  // first restore to exercise normal delivery, then trigger a pageshow-only return.
  await latest.addInitScript(() => addEventListener('storage', e => {
    if (window.suppressStorage) e.stopImmediatePropagation();
  }, true));
  await latest.goto(url);
  await qa(latest,'topic').waitFor();
  await latest.locator('#open-drawer').click();
  await qa(latest,'memory-item').filter({hasText:task}).first().locator('[data-qa="memory-retract"]').click();
  await latest.waitForFunction(() => document.querySelector('#topic')?.value === '');
  const tombstone = await readTombstone(observer);
  await observer.waitForFunction(hasMarker, key);

  await restoreOld(old, observer);
  await observer.waitForFunction(hasMarker, key);
  assert.deepEqual(await readTombstone(observer), tombstone);
  console.log('활성 신판 탭: 구판 강제복원의 원문 쓰기를 관찰, 옛 키가 본문 없는 표식으로 복구, IndexedDB 묘비 유지');

  await latest.evaluate(() => { window.suppressStorage = true; });
  await restoreOld(old, observer);
  assert.ok(await oldHasText(observer), 'Missed notification must leave a stale legacy value to clean');
  await latest.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true})));
  try { await observer.waitForFunction(hasMarker, key, {timeout:3500}); }
  catch { failures.push('pageshow after missed storage event left plaintext in the legacy key'); }
  assert.deepEqual(await readTombstone(observer), tombstone);
  console.log('storage 알림 누락 뒤 pageshow: 옛 키 원문 잔류=' + await oldHasText(observer));

  // Restore afresh with no active Genie protection, then close every page and the browser.
  await latest.close();
  // If the pageshow-only regression failed, its stale value may be byte-identical to
  // another restore. A normally opened current page establishes a fresh marker first.
  if (await oldHasText(observer)) {
    const cleanup = await context.newPage();
    await cleanup.goto(url);
    await observer.waitForFunction(hasMarker, key);
    await cleanup.close();
  }
  await restoreOld(old, observer);
  assert.ok(await oldHasText(observer));
  assert.deepEqual(await readTombstone(observer), tombstone);
  assert.equal(navigations, 0);
  await context.close();
  context = await startProfile();
  observer = await observe();
  assert.ok(await oldHasText(observer), 'Browser restart alone cannot run the current application');
  assert.deepEqual(await readTombstone(observer), tombstone);
  console.log('신판이 닫힌 상태: 구판 원문이 브라우저 재시작 후에도 옛 키에 남음, IndexedDB 원문 없음');

  const restricted = await context.newPage();
  await restricted.addInitScript(() => Object.defineProperty(window, 'indexedDB', {value:undefined}));
  await restricted.goto(url);
  await qa(restricted,'topic').waitFor();
  const visible = (await qa(restricted,'topic').inputValue()).includes(task);
  if (visible) failures.push('IndexedDB-unavailable current page displayed the restored legacy plaintext');
  if (await oldHasText(observer)) failures.push('IndexedDB-unavailable current page left the restored legacy plaintext');
  console.log('IndexedDB 사용 불가 신판: 화면 원문=' + visible + ', 옛 키 원문=' + await oldHasText(observer));
  await restricted.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await qa(reopened,'topic').waitFor();
  await observer.waitForFunction(hasMarker, key);
  assert.deepEqual(await readTombstone(observer), tombstone);
  assert.equal(await qa(reopened,'topic').inputValue(),'');
  assert.deepEqual(await readFile(backupPath), original);
  console.log('정상 재진입: 화면·옛 키·현재 원장에서 원문 없음, 묘비와 내려받은 사용자 백업 일치');
  assert.deepEqual(failures, []);
} finally {
  try { await context?.close(); }
  finally {
    await app.close();
    await rm(temp, {recursive:true,force:true});
  }
}
