// Isolated organization acceptance checks; every person and record is synthetic.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { createCompanyApp } from '../server.mjs';
import { saveMemberOrganization } from '../member-organization.mjs';
import { organizationDeadline, finishOrganizationQa } from './member-organization-support.mjs';
import { 크롬환경 } from '../../../../../../tools/lib/크롬조종.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.MESSENGER_PLAYWRIGHT || join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const directory = await mkdtemp(join(tmpdir(), 'synk-organization-browser-'));
const output = resolve(process.env.ORGANIZATION_QA_OUT || '.tmp/workspace-organization-20261113/browser');
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const report = { checks: [], errors: [], screenshots: [], blockedBrowserRequests: 0, blockedServerRequests: 0 };
const originalFetch = globalThis.fetch;
let app,browser,failure;
const heldRequestReleases=[];
function heldRequest(){let release;const promise=new Promise(resolve=>{release=resolve;});heldRequestReleases.push(release);return {promise,release};}
const visibleIds=page=>page.locator('.org-results .org-tag [data-org-action="detail"]').evaluateAll(elements=>elements.map(element=>element.dataset.id).sort());
function check(label, value = true) { assert.ok(value, label); report.checks.push(label); }
try {
  // The browser talks to the disposable server; that server must never call another service.
  globalThis.fetch = async () => { report.blockedServerRequests++; throw new Error('External requests are disabled in organization QA'); };
  app = createCompanyApp({
    dataDir: directory, messengerDataDir: join(directory, 'messenger'),
    host: '127.0.0.1', port, origin: `http://127.0.0.1:${port}`, platformUrl: `http://127.0.0.1:${port}`,
    allowTestHost: true, schedule: false, workNotificationsEnabled: false, webPushEnabled: false,
    synkIdentityConfig: null, teachingConfig: null, synkCustomerIdentityConfig: null,
    messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    collector: async () => { throw new Error('Collection is not part of organization QA'); }
  });
  await mkdir(output, { recursive: true });
  const person = (id, name, role = 'member', teamId = null) => app.store.createUser({ email: `${id}@example.test`, name, role, teamId, password: 'organization-browser-fixture' });
  for (const [id, name] of [['learning', '교육팀'], ['production', '제작팀']]) app.store.put('teams', id, { id, name, active: true });
  const admin = person('admin', '검증 관리자', 'admin');
  const lab = person('lab', '검증 교육 담당', 'member', 'learning');
  const manager = person('manager', '검증 교육 팀장', 'manager', 'learning');
  const pulse = person('pulse', '검증 영상 담당', 'member', 'production');
  const path = person('path', '검증 여행 담당');
  const inactive = person('inactive', '검증 이전 직원', 'member', 'production');
  const escaped = person('escaped', '검증 <img src=x onerror=alert(1)>');
  const seed = (who, brands, jobTitle, responsibilities) => {
    const roles={SHIFT:'instructor',PULSE:'producer',PATH:'counselor'};
    app.store.put('users',who.id,{...app.store.get('users',who.id),workspaceProfile:{version:1,memberships:brands.map(company=>({company,role:roles[company]})),duties:[]}});
    return saveMemberOrganization(app.store, admin, who.id, { jobTitle, responsibilities, expectedRevision: null });
  };
  // 교육 담당 둘은 ACADEMY 강사다(오프라인 학원 LAB 소속은 2026-12-16에 걷어 냈다)
  seed(lab, ['SHIFT'], '교육 운영', '과정 운영\n학습 자료 정리');
  seed(manager, ['SHIFT'], '교육 기획', '강의 기획과 운영 지원');
  seed(pulse, ['PULSE'], '영상 제작', '촬영 및 편집 · 고객 수정 요청 확인');
  seed(path, ['PATH'], '여행 안내', '여행 일정과 현지 안내');
  seed(inactive, ['PULSE'], '', '현재 이용하지 않는 계정');
  const inactiveUser=app.store.get('users',inactive.id);
  app.store.put('users', inactive.id, { ...inactiveUser, active: false,workspaceProfile:{...inactiveUser.workspaceProfile,revision:7} });
  const address = await app.start(), base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.MESSENGER_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', env: 크롬환경() });
  async function session(user, viewport = { width: 1440, height: 1000 }, options = {}) {
    const context = await browser.newContext({ viewport,...options,serviceWorkers: 'block' });
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===base||['data:','blob:'].includes(url.protocol))return route.continue();
      report.blockedBrowserRequests++;return route.abort();
    });
    await context.addCookies([{ name: 'synk_company_session', value: app.store.mint('session', user.id, { csrfToken: 'org-browser-csrf' }, 30), url: base }]);
    const page = await context.newPage();
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('dialog', async dialog => { report.errors.push('Unexpected dialog: ' + dialog.message()); await dialog.dismiss(); });
    await page.goto(base + '/?tab=members');
    await page.locator('.organization-page').waitFor();
    return { context, page };
  }
  const { context, page } = await session(admin);
  async function reloadDetail(){
    const previous=await page.locator('[data-org-form]').elementHandle();
    await page.locator('[data-org-action="reload-detail"]').click();
    await page.waitForFunction(form=>!form.isConnected,previous);await previous.dispose();
  }
  async function saveDetail(id){
    const url=`/api/members/${id}/organization`;
    const request=page.waitForRequest(request=>request.url().endsWith(url)&&request.method()==='POST');
    const response=page.waitForResponse(response=>response.url().endsWith(url)&&response.request().method()==='POST');
    await page.locator('[data-org-form] [type="submit"]').click();
    const sent=(await request).postDataJSON(),received=await response;
    assert.equal(received.status(),200,await received.text());
    await page.locator('[data-org-form]').waitFor({state:'hidden'});return sent;
  }
  async function incompleteIs(expected,pressed,ids){
    const button=page.locator('[data-org-action="incomplete"]');
    assert.equal(await button.textContent(),`업무 정보 미완성 ${expected}`);
    assert.equal(await button.getAttribute('aria-pressed'),String(pressed));
    if(ids)assert.deepEqual(await visibleIds(page),ids.map(person=>person.id).sort());
  }
  check('direct URL opens the organization screen', await page.locator('.org-heading h1').textContent() === '사람·조직');
  check('Side menu exposes the People destination', await page.locator('.ws-side [data-tab="members"]').count() === 1);
  check('active people are counted once', await page.locator('.org-heading p strong').textContent() === '6명');
  // 2026-12-15 부서 거르기: 부서를 고르지 않은 직원은 회사 권한에서 처음 값을 채운다(SHIFT는 ACADEMY, PULSE는 PULSE, PATH는 LIFE)
  check('department count fills from company access for people who have not picked one', (await page.locator('[data-org-action="department"][data-department="ACADEMY"] .org-seg-n').textContent()) === '2');
  check('inactive people are excluded by default', await page.locator('.org-results .org-tag').count() === 6);
  check('employee names cannot inject markup', await page.locator('.org-results img').count() === 0 && await page.locator(`.org-results .org-tag[data-id="${escaped.id}"] img`).count() === 0 && (await page.locator(`.org-results .org-tag[data-id="${escaped.id}"] .org-tag-person`).textContent()).includes('<img'));
  check('department filters expose a named accessibility group',await page.getByRole('group',{name:'부서로 직원 찾기',exact:true}).count()===1);
  assert.equal(await page.evaluate(()=>organizationNormalizeText('첫째\r\n둘째\r셋째')),'첫째\n둘째\n셋째');
  check('line endings normalize without literal backslash corruption');
  await page.locator('[data-org-action="department"][data-department="ACADEMY"]').click();
  check('department filter finds both ACADEMY staff', await page.locator('.org-results .org-tag').count() === 2);
  const search = page.locator('[data-org-filter="query"]');
  // 두 사람 모두 ACADEMY (AI 강의) 소속이라, 담당 업무에만 있는 낱말로 찾는다
  await search.fill('지원');
  check('search matches responsibilities', await page.locator('.org-results .org-tag').count() === 1);
  check('typing keeps search focus', await search.evaluate(element => element === document.activeElement));
  await search.fill('아무도 없는 검색');
  check('empty search has a recovery action', await page.locator('[data-org-action="reset"]').count() === 1);
  await page.locator('[data-org-action="reset"]').click();
  check('reset includes inactive accounts as promised', await page.locator('.org-results .org-tag').count() === 7);
  await page.locator('[data-org-filter="status"]').selectOption('active');
  await page.locator('[data-org-filter="team"]').selectOption('learning');
  check('team filter is independent from departments', await page.locator('.org-results .org-tag').count() === 2);
  await page.locator('[data-org-filter="team"]').selectOption('all');
  await page.locator('[data-org-filter="status"]').selectOption('inactive');
  check('inactive filter retains historical assignments', await page.locator('.org-results .org-tag').count() === 1 && (await page.locator('.org-results').textContent()).includes('검증 이전 직원'));
  await incompleteIs(1,false,[inactive]);
  await page.locator('[data-org-action="incomplete"]').click();await incompleteIs(1,true,[inactive]);
  check('inactive incomplete count agrees with the selected rows');
  await page.locator('[data-org-filter="status"]').selectOption('all');await incompleteIs(3,true,[admin,inactive,escaped]);
  await page.locator('[data-org-action="department"][data-department="PULSE"]').click();await incompleteIs(1,true,[inactive]);
  check('incomplete count respects department filters without counting the toggle itself');
  await page.locator('[data-org-filter="team"]').selectOption('learning');await incompleteIs(0,true,[]);
  await page.locator('[data-org-filter="team"]').selectOption('production');await incompleteIs(1,true,[inactive]);
  await search.fill('영상');await incompleteIs(0,true,[]);
  await page.locator('[data-org-action="incomplete"]').click();await incompleteIs(0,false,[pulse]);
  check('team and search filters update count, rows and incomplete toggle together');
  await search.fill('이전');await incompleteIs(1,false,[inactive]);
  await page.locator(`[data-org-action="detail"][data-id="${inactive.id}"]`).click();
  check('inactive detail displays its saved company role',(await page.locator('.org-profile-summary').textContent()).includes('PULSE (광고 제작) 제작 담당'));
  await page.locator('.org-account-management summary').click();await page.locator('[data-action="wa-member"]').click();
  assert.equal(await page.locator('[data-form="wa-member"]').getAttribute('data-revision'),'7');
  assert.equal(await page.locator('[name="waCompany"][value="PULSE"]').isChecked(),true);
  assert.equal(await page.locator('[name="waRole_PULSE"]').inputValue(),'producer');
  check('inactive company editor retains saved assignments and revision seven');
  await page.locator('[data-action="close-modal"]').first().click();
  await search.fill('');await page.locator('[data-org-filter="team"]').selectOption('all');
  await page.locator('[data-org-action="department"][data-department="all"]').click();
  await page.locator('[data-org-filter="status"]').selectOption('active');
  await page.locator('[data-org-action="incomplete"]').click();
  check('missing information is actionable', await page.locator('.org-results .org-tag').count() === 2);
  await page.locator('[data-org-action="incomplete"]').click();
  await page.locator(`[data-org-action="detail"][data-id="${admin.id}"]`).click();
  check('description editor cannot independently change company assignments', await page.locator('[data-org-form] input[name="brands"]').count() === 0);
  await page.locator('[name="jobTitle"]').fill('운영 총괄');
  await page.locator('[name="responsibilities"]').fill('브랜드 운영과 담당 업무 조율');
  const stateReadHeld=heldRequest(),stateReadRelease=heldRequest();
  let heldState = false;
  await page.route('**/api/state', async route => {
    if (heldState) return route.continue();
    heldState = true;
    const response = await route.fetch(); stateReadHeld.release();
    await stateReadRelease.promise; await route.fulfill({ response });
  });
  const oldRefresh = page.evaluate(() => loadState());
  await organizationDeadline(stateReadHeld.promise,'pre-save state response');
  const saveHeld=heldRequest(),saveRelease=heldRequest();
  await page.route(`**/api/members/${admin.id}/organization`, async route => {
    const response = await route.fetch(); saveHeld.release();
    await saveRelease.promise; await route.fulfill({ response });
  });
  const savedResponse = page.waitForResponse(response => response.url().endsWith(`/api/members/${admin.id}/organization`) && response.request().method() === 'POST');
  await page.locator('[data-org-form] [type="submit"]').click();
  await organizationDeadline(saveHeld.promise,'first save response');
  check('pending save does not accept edits it cannot save', await page.locator('[data-org-form]').evaluate(form => Array.from(form.elements).every(element => element.disabled)));
  saveRelease.release();
  const savedHttp = await savedResponse;
  assert.equal(savedHttp.status(), 200, await savedHttp.text());
  await page.locator('[data-org-form]').waitFor({ state: 'hidden' });
  check('saving updates the directory', (await page.locator('.org-results').textContent()).includes('운영 총괄'));
  stateReadRelease.release(); await organizationDeadline(oldRefresh,'pre-save refresh completion');
  check('a pre-save state response cannot roll back a successful save', (await page.locator('.org-results').textContent()).includes('운영 총괄'));
  await page.unroute('**/api/state');
  await page.unroute(`**/api/members/${admin.id}/organization`);
  await page.reload(); await page.locator('.organization-page').waitFor();
  check('saved assignments survive reload', (await page.locator('.org-results').textContent()).includes('운영 총괄'));
  await page.locator(`[data-org-action="detail"][data-id="${admin.id}"]`).click();
  check('account identity remains visible before account actions', (await page.locator('.org-profile-summary').textContent()).includes(admin.email));
  const olderSaved=heldRequest(),olderSaveRelease=heldRequest();
  await page.route(`**/api/members/${admin.id}/organization`, async route => {
    const response = await route.fetch(); olderSaved.release();
    await olderSaveRelease.promise; await route.fulfill({ response });
  });
  await page.locator('[name="jobTitle"]').fill('지연된 첫 저장');
  await page.locator('[data-org-form] [type="submit"]').click();
  await organizationDeadline(olderSaved.promise,'delayed older save response');
  const prior = app.store.get('memberOrganization', admin.id);
  saveMemberOrganization(app.store,admin,admin.id,{jobTitle:'다른 관리자 최신 저장',responsibilities:'최신 서버 정보',expectedRevision:prior.revision});
  await page.locator('[data-action="close-modal"]').click();
  await page.locator('[data-org-action="refresh"]').click();
  await page.waitForFunction(() => document.querySelector('.org-results')?.textContent.includes('다른 관리자 최신 저장'));
  const canonicalStateHeld=heldRequest(),canonicalStateRelease=heldRequest();
  await page.route('**/api/state',async route=>{
    const response=await route.fetch();canonicalStateHeld.release();
    await canonicalStateRelease.promise;await route.fulfill({response});
  });
  const refreshAfterDelayedSave = page.waitForResponse(response => response.url().endsWith('/api/state'));
  olderSaveRelease.release();
  await organizationDeadline(canonicalStateHeld.promise,'automatic canonical GET after delayed save');
  check('a delayed earlier POST cannot replace newer data before its automatic GET returns',(await page.locator('.org-results').textContent()).includes('다른 관리자 최신 저장'));
  canonicalStateRelease.release();
  await refreshAfterDelayedSave;
  await page.unroute('**/api/state');
  await page.unroute(`**/api/members/${admin.id}/organization`);
  check('a delayed earlier save cannot replace another administrators newer update', (await page.locator('.org-results').textContent()).includes('다른 관리자 최신 저장'));
  await page.locator(`[data-org-action="detail"][data-id="${admin.id}"]`).click();
  const current = app.store.get('memberOrganization', admin.id);
  saveMemberOrganization(app.store, admin, admin.id, { jobTitle: '최신 운영 역할', responsibilities: '다른 탭에서 저장한 내용', expectedRevision: current.revision });
  await page.locator('[name="jobTitle"]').fill('오래된 폼의 수정');
  await page.locator('[data-org-form] [type="submit"]').click();
  await page.locator('[data-org-form] .form-error').filter({ hasText: '다른 곳에서' }).waitFor();
  check('conflict preserves the editor and never overwrites newer data', app.store.get('memberOrganization', admin.id).jobTitle === '최신 운영 역할');
  const reloadHeld=heldRequest(),reloadRelease=heldRequest();
  await page.route('**/api/state',async route => { const response=await route.fetch();reloadHeld.release();await reloadRelease.promise;await route.fulfill({response}); });
  await page.locator('[data-org-action="reload-detail"]').click();
  await organizationDeadline(reloadHeld.promise,'conflicting detail reload');
  check('reload cannot discard typing accepted during the request', await page.locator('[data-org-form]').evaluate(form=>Array.from(form.elements).every(element=>element.disabled)));
  reloadRelease.release();
  await page.locator('[data-org-conflict]').waitFor();
  await page.unroute('**/api/state');
  check('conflicting reload preserves the draft and shows the latest server information',await page.locator('[name="jobTitle"]').inputValue()==='오래된 폼의 수정'&&(await page.locator('[data-org-conflict]').textContent()).includes('최신 운영 역할'));
  assert.equal(await page.locator('[data-org-form] [type="submit"]').isDisabled(),true);
  const beforeChoice=app.store.get('memberOrganization',admin.id);
  await page.locator('[data-org-form]').dispatchEvent('submit');
  await page.locator('[data-org-form] .form-error').filter({hasText:'먼저 골라'}).waitFor();
  assert.deepEqual(app.store.get('memberOrganization',admin.id),beforeChoice);
  check('pending conflict cannot save or silently adopt the newer revision');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>{const toast=document.querySelector('#toast');return !toast||getComputedStyle(toast).opacity==='0';});
  await page.screenshot({path:join(output,'conflict-390.png'),fullPage:true});report.screenshots.push('conflict-390.png');
  check('mobile conflict choices have no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.modal').scrollWidth<=document.querySelector('.modal').clientWidth));
  await page.locator('[data-org-action="keep-draft"]').click();
  const kept=await saveDetail(admin.id);
  assert.equal(kept.expectedRevision,beforeChoice.revision);
  assert.equal(app.store.get('memberOrganization',admin.id).jobTitle,'오래된 폼의 수정');
  check('explicitly keeping the draft saves against the reviewed latest revision');
  await page.locator(`[data-org-action="detail"][data-id="${admin.id}"]`).click();
  const beforeLatest=app.store.get('memberOrganization',admin.id);
  saveMemberOrganization(app.store,admin,admin.id,{jobTitle:'다음 최신 역할',responsibilities:'서버의 첫 줄\n서버의 둘째 줄',expectedRevision:beforeLatest.revision});
  await page.locator('[name="jobTitle"]').fill('보류한 초안');await page.locator('[name="responsibilities"]').fill('초안의 첫 줄\n초안의 둘째 줄');
  await reloadDetail();await page.locator('[data-org-conflict]').waitFor();
  assert.equal(await page.locator('[name="responsibilities"]').inputValue(),'초안의 첫 줄\n초안의 둘째 줄');
  await page.locator('[data-org-action="apply-latest"]').click();
  assert.equal(await page.locator('[name="jobTitle"]').inputValue(),'다음 최신 역할');
  assert.equal(await page.locator('[name="responsibilities"]').inputValue(),'서버의 첫 줄\n서버의 둘째 줄');
  const latestRevision=app.store.get('memberOrganization',admin.id).revision;
  const applied=await saveDetail(admin.id);assert.equal(applied.expectedRevision,latestRevision);
  assert.equal(app.store.get('memberOrganization',admin.id).jobTitle,'다음 최신 역할');
  check('explicit latest-value choice replaces both fields before saving its revision');
  await page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
  const unchanged=app.store.get('memberOrganization',lab.id);
  await page.locator('[name="jobTitle"]').fill('새 교육 역할');await page.locator('[name="responsibilities"]').fill('보존할 첫 줄\n보존할 둘째 줄');
  await reloadDetail();
  assert.equal(await page.locator('[name="jobTitle"]').inputValue(),'새 교육 역할');
  assert.equal(await page.locator('[name="responsibilities"]').inputValue(),'보존할 첫 줄\n보존할 둘째 줄');
  assert.equal(await page.locator('[data-org-conflict]').count(),0);
  assert.deepEqual(app.store.get('memberOrganization',lab.id),unchanged);
  const unchangedSave=await saveDetail(lab.id);assert.equal(unchangedSave.expectedRevision,unchanged.revision);
  check('unchanged-server reload preserves a multiline draft and saves with the original revision');
  await page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
  const otherModalHeld=heldRequest(),otherModalRelease=heldRequest();
  await page.route('**/api/state',async route=>{const response=await route.fetch();otherModalHeld.release();await otherModalRelease.promise;await route.fulfill({response});});
  await page.locator('[name="jobTitle"]').fill('닫힌 화면의 초안');
  await page.locator('[data-org-action="reload-detail"]').click();await organizationDeadline(otherModalHeld.promise,'reload before opening another employee');
  await page.locator('[data-action="close-modal"]').first().click();
  await page.locator(`[data-org-action="detail"][data-id="${path.id}"]`).click();
  const pathBefore=await page.locator('[name="jobTitle"]').inputValue();
  const oldModalResponse=page.waitForResponse(response=>response.url().endsWith('/api/state'));
  otherModalRelease.release();await oldModalResponse;
  await page.waitForFunction(()=>document.querySelector('[data-org-form]')?.elements.namedItem('jobTitle')?.disabled===false);
  assert.equal(await page.locator('[data-org-form]').getAttribute('data-id'),path.id);
  assert.equal(await page.locator('[name="jobTitle"]').inputValue(),pathBefore);
  check('late detail reload cannot replace a different employees open editor');
  await page.unroute('**/api/state');
  await page.locator('[name="jobTitle"]').fill('연결 오류 뒤 남길 초안');
  await page.route('**/api/state',route=>route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'합성 새로고침 실패'})}));
  await page.locator('[data-org-action="reload-detail"]').click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('합성 새로고침 실패'));
  assert.equal(await page.locator('[name="jobTitle"]').inputValue(),'연결 오류 뒤 남길 초안');
  assert.equal(await page.locator('[data-org-form]').evaluate(form=>Array.from(form.elements).every(element=>!element.disabled)),true);
  await page.unroute('**/api/state');await reloadDetail();
  assert.equal(await page.locator('[name="jobTitle"]').inputValue(),'연결 오류 뒤 남길 초안');
  check('failed detail reload preserves the draft, unlocks controls and can be retried');
  await page.locator('[data-action="close-modal"]').first().click();
  await page.locator(`[data-org-action="detail"][data-id="${pulse.id}"]`).click();
  await page.locator('.org-account-management summary').click();
  await page.locator('[data-action="wa-member"]').click();
  await page.locator('[name="waCompany"][value="PULSE"]').uncheck();
  await page.locator('[name="waCompany"][value="SHIFT"]').check();
  await page.locator('[name="waRole_SHIFT"]').selectOption('instructor');
  const assigned = page.waitForResponse(response=>response.url().endsWith(`/api/members/${pulse.id}/workspace-profile`));
  await page.locator('[data-form="wa-member"] [type="submit"]').click();
  assert.equal((await assigned).status(),200);
  await page.locator('[data-form="wa-member"]').waitFor({state:'hidden'});
  // 부서를 고르지 않은 직원의 사원증은 새 회사 권한을 따라 부서가 바뀐다(SHIFT는 ACADEMY)
  await page.waitForFunction(id=>document.querySelector(`[data-org-action="detail"][data-id="${id}"]`)?.closest('.org-tag')?.dataset.co==='ACADEMY',pulse.id);
  const directoryDepartment=await page.locator(`[data-org-action="detail"][data-id="${pulse.id}"]`).evaluate(element=>element.closest('.org-tag').dataset.co);
  assert.equal(directoryDepartment,'ACADEMY');
  assert.deepEqual(app.store.get('users',pulse.id).workspaceProfile.memberships,[{company:'SHIFT',role:'instructor'}]);
  check('company editor and directory use exactly the same membership without the previous company',!Object.hasOwn(app.store.get('memberOrganization',pulse.id),'brands'));
  await page.waitForFunction(()=>{const toast=document.querySelector('#toast');return !toast||getComputedStyle(toast).opacity==='0';});
  // The People wall: on PC the detail opens beside the wall without covering the picked badge; on phones it rises from the bottom with the save button in reach.
  const settled=()=>page.waitForFunction(()=>document.getAnimations().every(motion=>motion.playState!=='running'||motion.effect?.getTiming().iterations===Infinity));
  await page.setViewportSize({width:1440,height:900});
  await page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
  await page.locator('#overlay .org-sheet').waitFor();await settled();
  const side=await page.evaluate(id=>{const sheet=document.querySelector('#overlay .org-sheet').getBoundingClientRect(),tag=document.querySelector(`.organization-page .org-tag[data-id="${id}"]`),box=tag.getBoundingClientRect();return {picked:tag.hasAttribute('data-picked'),gap:sheet.left-box.right,edge:innerWidth-sheet.right,top:box.top,bottom:box.bottom,height:innerHeight,inert:document.getElementById('main')?.inert===true};},lab.id);
  check('PC detail opens beside the wall and keeps the picked badge in view',side.picked&&side.gap>=0&&side.edge<=40&&side.top>=0&&side.bottom<=side.height&&side.inert);
  await page.keyboard.press('Escape');
  await page.locator('#overlay .org-sheet').waitFor({state:'detached'});
  await page.waitForFunction(id=>document.activeElement?.matches?.(`[data-org-action="detail"][data-id="${id}"]`)===true,lab.id,{timeout:3000}).catch(()=>{});
  check('Escape closes the side panel, clears the picked badge and returns focus to that badge',await page.locator('.organization-page .org-tag[data-picked]').count()===0&&await page.evaluate(id=>document.activeElement?.matches?.(`[data-org-action="detail"][data-id="${id}"]`)===true,lab.id));
  // 12-05 Fable F2: a click on the clear backdrop beside the panel keeps an unsaved work note; with nothing unsaved it closes the panel.
  const backdropKeepsDraft=async label=>{
    await page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
    await page.locator('#overlay .org-sheet').waitFor();await settled();
    const before=await page.locator('[name="responsibilities"]').inputValue(),edited=before+'\n바탕을 눌러도 남을 줄';
    await page.locator('[name="responsibilities"]').fill(edited);
    const spot=await page.evaluate(()=>{const sheet=document.querySelector('#overlay .org-sheet').getBoundingClientRect();for(let y=24;y<innerHeight-24;y+=24)for(let x=24;x<innerWidth-24;x+=24){if(x>=sheet.left&&x<=sheet.right&&y>=sheet.top&&y<=sheet.bottom)continue;const top=document.elementFromPoint(x,y);if(top?.classList?.contains('org-sheet-backdrop')&&!organizationTagAt(x,y))return {x,y};}return null;});
    assert.ok(spot,label+': a blank backdrop spot');
    await page.mouse.click(spot.x,spot.y);await page.waitForTimeout(250);
    check(label+': backdrop click keeps the panel and the unsaved work note',await page.locator('#overlay .org-sheet').count()===1&&await page.locator('[name="responsibilities"]').inputValue()===edited&&/작성 중인 업무 정보가 있어요/.test(await page.locator('#toast').textContent()));
    await page.locator('[name="responsibilities"]').fill(before);
    await page.mouse.click(spot.x,spot.y);
    await page.locator('#overlay .org-sheet').waitFor({state:'detached'});
    check(label+': backdrop click closes the panel when nothing is unsaved',await page.locator('.organization-page .org-tag[data-picked]').count()===0);
  };
  await backdropKeepsDraft('PC');
  await page.locator('[data-org-action="layout"][data-org-layout="list"]').click();
  check('list layout shows the same people as the wall',await page.locator('.org-wall[data-layout="list"] .org-tag').count()===6&&await page.locator('[data-org-action="layout"][data-org-layout="list"]').getAttribute('aria-pressed')==='true');
  await page.locator('[data-org-action="layout"][data-org-layout="wall"]').click();
  check('wall layout returns',await page.locator('.org-wall[data-layout="wall"] .org-tag').count()===6);
  await page.setViewportSize({width:390,height:844});
  await page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
  await page.locator('#overlay .org-sheet').waitFor();await settled();
  const bottomSheet=await page.evaluate(()=>{const sheet=document.querySelector('#overlay .org-sheet').getBoundingClientRect(),submit=document.querySelector('#overlay [data-org-form] [type="submit"]'),box=submit.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);return {flush:Math.abs(innerHeight-sheet.bottom)<=1,full:sheet.width>=innerWidth-1,reach:box.top>=innerHeight*.5&&box.bottom<=innerHeight,hit:submit===hit||submit.contains(hit)};});
  check('mobile detail rises from the bottom with the save button in thumb reach',bottomSheet.flush&&bottomSheet.full&&bottomSheet.reach&&bottomSheet.hit);
  await page.locator('[data-action="close-modal"]').first().click();
  await page.locator('#overlay .org-sheet').waitFor({state:'detached'});
  await backdropKeepsDraft('mobile');
  for (const [width, height] of [[1440,1000],[390,844],[844,390]]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: join(output, `directory-${width}x${height}.png`), fullPage: true });
    report.screenshots.push(`directory-${width}x${height}.png`);
    check(`no horizontal overflow at ${width}x${height}`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const lastDetail=page.locator('.org-results .org-tag [data-org-action="detail"]').last();
    await lastDetail.scrollIntoViewIfNeeded();
    check(`the last employee remains reachable at ${width}x${height}`,await lastDetail.evaluate(element=>{const box=element.getBoundingClientRect();return element.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));}));
    // 761~1023px 창(844x390 가로 휴대폰 포함)은 메뉴가 접혀 있어서 제목줄의 메뉴 단추로 덮개 메뉴를 열고 고른다(2026-12-14부터)
    const go=async tab=>{if(await page.locator('.ws-side').isVisible()){await page.locator(`.ws-side .ws-side-link[data-tab="${tab}"]`).first().click();return;}if(await page.locator('#ws-tools-toggle').isVisible()){await page.locator('#ws-tools-toggle').click();await page.locator(`#ws-tools-drawer [data-tab="${tab}"]`).click();return;}await page.locator('.ws-titlebar [data-action="ws-side-toggle"]').click();await page.locator(`#ws-side .ws-side-link[data-tab="${tab}"]`).first().click();};
    await go('home');
    await page.locator('.organization-page').waitFor({state:'hidden'});
    await go('members');
    check(`People tab remains reachable at ${width}x${height}`, await page.locator('.organization-page').isVisible());
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
  await page.screenshot({ path: join(output, 'editor-390.png'), fullPage: true }); report.screenshots.push('editor-390.png');
  check('mobile editor has no overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.modal').scrollWidth <= document.querySelector('.modal').clientWidth));
  await context.close();
  const leadSession = await session(manager);
  assert.deepEqual(await visibleIds(leadSession.page),[manager.id,lab.id].sort());
  check('team lead sees exactly own team and no employee from another team');
  await leadSession.page.locator(`[data-org-action="detail"][data-id="${manager.id}"]`).click();
  check('team lead cannot edit work information', await leadSession.page.locator('[data-org-form]').count() === 0 && await leadSession.page.locator('.org-read-profile').count() === 1);
  await leadSession.context.close();
  const staffSession = await session(lab);
  assert.deepEqual(await visibleIds(staffSession.page),[lab.id]);
  check('employee sees exactly the permitted directory entry');
  await staffSession.page.locator('[data-org-action="detail"]').click();
  check('employee profile is read only', await staffSession.page.locator('[data-org-form]').count() === 0 && await staffSession.page.locator('.org-read-profile').count() === 1);
  await staffSession.context.close();
  const turkishSession=await session(admin,{width:390,height:844},{locale:'tr-TR'});
  assert.equal(await turkishSession.page.evaluate(()=>navigator.language),'tr-TR');
  for(const query of ['shift','SHIFT']){
    await turkishSession.page.locator('[data-org-filter="query"]').fill(query);
    assert.deepEqual(await visibleIds(turkishSession.page),[lab.id,manager.id,pulse.id].sort());
  }
  check('Turkish locale finds the same SHIFT access and SYNK SHIFT department employees with either search case');
  await turkishSession.context.close();
  const signedOut=await session(admin);
  await signedOut.page.locator(`[data-org-action="detail"][data-id="${lab.id}"]`).click();
  await signedOut.page.locator('[name="jobTitle"]').fill('이전 로그인에서 작성한 초안');
  const authHeld=heldRequest(),authRelease=heldRequest();
  await signedOut.page.route('**/api/state',async route=>{const response=await route.fetch();authHeld.release();await authRelease.promise;await route.fulfill({response});});
  await signedOut.page.locator('[data-org-action="reload-detail"]').click();await organizationDeadline(authHeld.promise,'detail reload before sign-out');
  await signedOut.page.locator('[data-action="close-modal"]').first().click();
  await signedOut.page.locator('[data-action="marin-account"]').click();await signedOut.page.locator('.modal [data-action="logout"]').click();
  await signedOut.page.waitForFunction(()=>state.user===null&&document.querySelector('[data-org-form]')===null);
  const authResponse=signedOut.page.waitForResponse(response=>response.url().endsWith('/api/state'));
  authRelease.release();await authResponse;
  await signedOut.page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await signedOut.page.locator('.organization-page').count(),0);
  assert.equal(await signedOut.page.locator('[data-org-form]').count(),0);
  assert.equal(await signedOut.page.evaluate(()=>state.user),null);
  check('late reload after real sign-out cannot restore the directory or old editor');
  await signedOut.context.close();
  check('no browser runtime errors', report.errors.length === 0);
  check('no requests outside the disposable QA server', report.blockedBrowserRequests === 0 && report.blockedServerRequests === 0);
} catch(error){
  failure=error;report.failure={name:error.name,message:error.message};
} finally {
  for(const release of heldRequestReleases)release();
  try { await finishOrganizationQa({failure,
    writeReport:()=>writeFile(join(output,'report.json'),JSON.stringify(report,null,2)),
    closeBrowser:async()=>{if(browser)await browser.close();},
    stopApp:()=>app?.stop(),
    removeDirectory:()=>rm(directory,{recursive:true,force:true})
  }); } finally { globalThis.fetch = originalFetch; }
}
console.log(JSON.stringify({ checks: report.checks.length, errors: report.errors, output }, null, 2));
