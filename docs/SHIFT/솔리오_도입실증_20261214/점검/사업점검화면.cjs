'use strict';
// 사업 점검 화면과 저장 코드를 직접 연결한다. 로그인, 폴더 선택과 열기, 날짜는 시험용으로 대신한다.
// Windows의 Chrome, 저장소의 Playwright를 쓰는 별도 실기 시험이다. 실제 앱의 창과 자료는 열지 않는다.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {chromium} = require(process.env.SOLIO_DEMO_PLAYWRIGHT || 'playwright');
const {createSolioCanon, LABELS, SECTIONS} = require('../../../../desktop/src/solio-canon.cjs');
const {createOps} = require('../../../../desktop/src/solio-ops-host.cjs');
const panel = require.resolve('../../../../desktop/renderer/solio-ops-panel.mjs');
const read = async file => (await fs.readFile(file,'utf8')).replaceAll('\r\n','\n');

// 정본 예시의 입력 내용을 읽는다. 실제 앱의 파일 가져오기 기능으로 해석하지 않는다.
function manualFields(text) {
  const parts = text.trimEnd().split(/\n\n/);
  const canon = {identity:{brandName:parts[0].slice(2), oneLiner:parts[1]}};
  for (const [section,fields] of Object.entries(SECTIONS)) {
    for (const key of Object.keys(fields)) {
      if (key === 'brandName' || key === 'oneLiner') continue;
      const index = parts.indexOf('### ' + LABELS[key]);
      assert.ok(index > 0, key);
      const value = parts[index + 1];
      if (value === '[확인 필요]') continue;
      if (key === 'stage') assert.equal(value,'운영 중');
      (canon[section] ||= {})[key] = key === 'stage' ? 'operating' : value;
    }
  }
  assert.equal(Object.values(canon).flatMap(Object.keys).length,11);
  return canon;
}

// 문의가 없는 날도 '문의 확인 결과' 안내 카드는 한 장 남는다.
function expectNoLeads(data) {
  const cards = data.cards.filter(c => c.kind === 'lead');
  assert.equal(cards.length,1);
  assert.equal(cards[0].title,'문의 확인 결과');
  assert.match(cards[0].detail,/새로 처리할 건은 없습니다/);
  assert.ok(!cards[0].canExport);
}

for (const name of ['꽃집','소기업']) test(name + ' / 첫 세팅부터 일주일 뒤 다시 읽고 저장하기', async t => {
  const dir = path.join(__dirname,'..',name);
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'solio-panel-demo-'));
  t.after(() => fs.rm(root,{recursive:true,force:true,maxRetries:3,retryDelay:100}));
  const userData = path.join(root,'가상회원');
  const folder = path.join(root,'연습');
  const target = path.join(root,'정본.md');
  const input = path.join(folder,'문의.csv');
  await fs.mkdir(folder);
  await fs.copyFile(path.join(dir,'첫날','문의.csv'),input);
  if (name === '꽃집') await fs.copyFile(path.join(dir,'첫날','가게정보.csv'),path.join(folder,'가게정보.csv'));
  const button = name === '꽃집' ? '꽃다발 문의 확인' : '시제품 문의 확인';
  const plan = await read(path.join(dir,'정본.md'));
  const account = {synk_user_id:'11111111-1111-4111-8111-111111111111'};
  const getAuthState = () => ({signedIn:true, sessionGeneration:1, account});
  const clock = day => new Date(2026,11,14 + day,9);
  const store = day => createSolioCanon({userData, getAuthState, saveFile:async () => target, now:() => +clock(day)});
  const canon = store(0);
  const {expectedVersion,sessionStamp} = await canon.snapshot();
  assert.equal(expectedVersion,0);
  assert.equal((await canon.save({canon:manualFields(plan),expectedVersion,sessionStamp})).ok,true);
  assert.equal((await canon.exportMarkdown({sessionStamp})).ok,true);
  assert.equal(await read(target),plan);
  const baseline = (await canon.snapshot()).canon;
  const source = await read(panel);
  const browser = await chromium.launch({channel:'chrome', headless:true});
  t.after(() => browser.close());
  const errors = [];
  const outputs = [];
  let savedButton;

  for (let day = 0; day <= 7; day++) {
    const current = store(day);
    const api = createOps({userData, getAuthState, now:() => clock(day),
      readApp:async () => ({plan:await current.snapshot()}),
      pick:async () => ({path:folder,online:false}),
      open:async p => {outputs.push(p); return '';}});
    const page = await browser.newPage({viewport:{width:1440,height:900}, serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.route('**/*', route => route.abort());
    let response;
    await page.exposeFunction('opsRead',async () => response = await api.snapshot());
    await page.exposeFunction('opsRun',async payload => response = await api.run(payload));
    assert.deepEqual((await current.snapshot()).canon, baseline);
    await page.addScriptTag({type:'module',content:source +
      '\nwindow.instance = createOpsPanel({accountKey:"fixture",api:{snapshot:window.opsRead,run:window.opsRun}});'});
    // 연락 거절자와 이미 끝낸 문의가 안내, 다른 종류의 카드, 실제 화면에 섞여도 잡는다.
    let handled = false;
    const settle = async () => {
      await page.waitForFunction(() => window.instance && !window.instance.getState().loading);
      assert.deepEqual(errors,[]);
      const shown = await page.locator('body').innerText();
      const model = response?.data ?? await page.evaluate(() => window.instance.getState().data);
      const contents = JSON.stringify([model?.cards,model?.notices,model?.message,shown]);
      assert.doesNotMatch(contents,/연습나|연락하지 말아 주세요|재연락은 받지 않겠습니다/);
      if (day > 0 || handled) assert.doesNotMatch(contents,/연습가/);
      if (day === 7 && handled) assert.doesNotMatch(contents,/연습다/);
    };
    const click = async (action, expected = '') => {
      response = null;
      const control = page.locator('[data-ops-action="' + action + '"]:visible').first();
      const label = {refresh:'오늘 점검', runRecipe:'일괄 저장', saveRecipe:'전용 버튼 저장', connect:'기존 업무 폴더 연결'};
      assert.equal(await control.innerText(), label[action]);
      await control.click();
      await settle();
      if (expected) assert.equal(response?.code,expected);
      else assert.equal(response?.ok,true,JSON.stringify(response?.message));
    };
    await settle();
    assert.equal(response?.ok,true);
    assert.equal(response.data.asOf,'2026-12-' + (14 + day));
    if (day === 0) {
      await click('connect');
      await click('refresh');
      await page.locator('[data-recipe-kind="lead"]').click();
      await page.getByLabel('전용 버튼 이름').fill(button);
      await click('saveRecipe');
      savedButton = response.data.recipes[0];
      assert.deepEqual(savedButton.kinds,['lead']);
      assert.equal(savedButton.name,button);
    } else {
      assert.deepEqual(response.data.recipes,[savedButton]);
      assert.equal(response.data.source,'연습');
      expectNoLeads(response.data);
      assert.equal(await read(path.join(outputs[0],'연락문.txt')), (await read(path.join(dir,'첫날','연락문.txt'))).trimEnd());
      assert.equal(outputs.length,1);
      if (day < 7) { await page.close(); continue; }
      const next = await read(path.join(dir,'7일뒤','문의.csv'));
      const before = await read(input);
      assert.equal(next.split('\n')[0],before.split('\n')[0]);
      await fs.appendFile(input,(before.endsWith('\n') ? '' : '\n') + next.slice(next.indexOf('\n')+1));
      await click('runRecipe','STALE');
      assert.equal(outputs.length,1);
      assert.equal(await page.evaluate(() => window.instance.getState().bannerKind),'stale');
      assert.ok(await page.getByText('새로고침 필요',{exact:true}).isVisible());
      await click('refresh');
    }
    const leads = response.data.cards.filter(c => c.kind === 'lead');
    assert.equal(leads.length,1);
    const expected = (await read(path.join(dir,day ? '7일뒤' : '첫날','연락문.txt'))).trimEnd();
    const lead = leads[0];
    assert.ok(lead.canExport);
    assert.equal(lead.draft,expected);
    await page.locator('button[data-card-id="' + lead.id + '"]').first().click();
    await settle();
    assert.equal(await page.locator('pre.sops-draft').innerText(),expected);
    await click('runRecipe');
    assert.equal(outputs.length,day ? 2 : 1);
    const out = outputs.at(-1);
    assert.equal(path.dirname(out),folder);
    assert.deepEqual(await fs.readdir(out),['연락문.txt']);
    assert.equal(await read(path.join(out,'연락문.txt')),expected);
    response = null;
    await page.getByRole('button',{name:'이 연락은 처리했어요',exact:true}).click();
    handled = true;
    await settle();
    assert.equal(response?.ok,true);
    expectNoLeads(response.data);
    await page.close();
  }
  assert.notEqual(outputs[0],outputs[1]);
  assert.equal(await read(path.join(outputs[0],'연락문.txt')),(await read(path.join(dir,'첫날','연락문.txt'))).trimEnd());
  assert.deepEqual(errors,[]);
  t.diagnostic(name + ' / ' + browser.version() + ' / 첫날과 이후 7회 열기, 오래된 화면 거부, 오늘 점검 후 2번째 저장, 화면 오류 0');
});
