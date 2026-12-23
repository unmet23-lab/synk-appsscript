// node --test experiences/synk-home-v2/owners.test.mjs
// 브라우저의 모든 요청을 가로채므로 실제 접수함에는 아무것도 쓰지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./public/', import.meta.url);
const local = 'https://synk.test';
const action = 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse';
const consent = '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
const group = 'SHIFT · 학교·기업·기관 AI 강의';
const email = 'test@example.invalid';
const dates = ['2027-02-23', '2027-03-02', '2027-03-09', '2027-03-16'];
const source = name => fs.readFileSync(new URL(name, root), 'utf8');
const opening = new Date('2027-02-01T00:00:00+09:00').valueOf();
// 무료 1회반 날짜는 아직 정하지 않아 화면에 회차가 없다. 회차가 있을 때의 동작은 시험에서만 위 네 날짜를 넣어 확인한다.
function withDates(html) {
  const day = d => Number(d.slice(5,7)) + '.' + Number(d.slice(8));
  const options = dates.map(d => '<option value="' + d + '">2027년 ' + day(d).replace('.', '월 ') + '일 (화) 14:00~17:00 (정원 3명)</option>').join('');
  const rows = dates.map(d => '<li data-session-row="' + d + '"><span class="date"><b>' + day(d) + '</b> 화요일</span><span class="seat-note">정원 3명</span></li>').join('');
  const parts = html.split(/(?=<article class="course-item")/);
  const free = parts.findIndex(s => s.includes('id="card-free"'));
  parts[free] = parts[free].replace('<dl class="spec-list">', '<ul class="date-list" aria-label="무료 실습 4회 일정, 2027년">' + rows + '</ul>$&');
  const out = parts.join('').replace('<option value="">날짜 미정</option>', '<option value="">남은 실습일 중 하루를 선택해 주세요</option>' + options);
  assert.equal(out.split('2027-03-16').length, 3, '회차를 넣을 자리');
  return out;
}
const firstClose = html => {
  const out = html.replace('id="path-first-go" data-close=""', 'id="path-first-go" data-close="2026-12-30T18:00:00+09:00"');
  assert.notEqual(out, html, '1기 마감을 넣을 자리');
  return out;
};

test('강의 소개에서 별도로 신청하고 이전 문의 경로도 유지한다', () => {
  const page = source('ai/index.html');
  for (const link of ['/ai/owners/', '#curriculum', '#ask', 'mailto:hello@synk.im', 'https://pf.kakao.com/']) {
    assert.ok(page.includes(link), link);
  }
  const code = ['index.html', 'app.js'].map(file => source('ai/owners/' + file)).join('\n');
  assert.ok(code.includes('/privacy/#website-contact'));
  assert.match(code, /<meta name="synk-visit-scope" content="excluded"/);
  assert.doesNotMatch(code, /localStorage|sessionStorage|sendBeacon|no-cors|clarity\.ms/);
});

test('사장님 수업 신청', async t => {
  let browser;
  try { browser = await chromium.launch({channel:'chrome'}); }
  catch { try { browser = await chromium.launch(); } catch (e) {
    if (/not found|doesn.t exist|not installed/i.test(e.message)) return t.skip('Chromium이 필요합니다.');
    throw e;
  } }
  t.after(() => browser.close());
  async function visit(t, time = opening, width = 390, js = true, change = withDates) {
    const page = await browser.newPage({ viewport:{ width, height: 844 }, timeZoneId: 'America/New_York', javaScriptEnabled:js });
    page.setDefaultTimeout(3000);
    const posts = [], errors = [];
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const r = route.request(), url = new URL(r.url());
      if (r.method() === 'POST') {
        posts.push({ url:r.url(), data:r.postData(), ref:r.headers().referer });
        return route.fulfill({contentType:'text/html',body:'<title>fixture</title>'});
      }
      if (url.origin !== local) { errors.push(url.origin); return route.abort(); }
      const path = new URL(url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : ''), root);
      if (!path.href.startsWith(root.href) || !fs.existsSync(path)) {
        errors.push(url.pathname);
        return route.fulfill({ status:404 });
      }
      if (url.pathname === '/ai/owners/' && change) return route.fulfill({contentType:'text/html; charset=utf-8', body:change(source('ai/owners/index.html'))});
      return route.fulfill({path:fileURLToPath(path)});
    });
    if (js) await page.clock.setFixedTime(time);
    await page.goto(local + '/ai/owners/');
    if (js) {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    return {page, posts};
  }
  async function sessions(p) {
    return p.locator('#session option').evaluateAll(list => list.filter(o => o.value && !o.disabled).map(o => o.value));
  }
  await t.test('안내와 접수 때 첫 화면 단추가 읽히고 선택한 위치로 이동한다', async t => {
    for (const [time, width] of [[opening-1,390], [opening,320], [opening,1440]]) {
      const {page} = await visit(t, time, width);
      const actions = page.locator('#ask-line .btn-line:visible');
      assert.equal(await actions.count(), time < opening ? 3 : 4);
      assert.equal(await actions.first().getAttribute('href'), '/ai/owners/desk/');
      for (const action of await actions.all()) {
        for (const hover of [false,true]) {
          if (hover) await action.hover();
          const contrast = await action.evaluate(el => {
            const lightness = rgb => rgb.match(/[\d.]+/g).slice(0,3).reduce((v,n,i) => {
              const x = Number(n)/255;
              return v + [0.2126,0.7152,0.0722][i] * (x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4);
            }, 0);
            const style = getComputedStyle(el);
            let bg = el;
            while (bg.parentElement && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement;
            const a = lightness(style.color), b = lightness(getComputedStyle(bg).backgroundColor);
            return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
          });
          assert.ok(contrast >= 4.5, await action.innerText() + ' 대비 ' + contrast);
        }
        await page.mouse.move(0,0);
      }
      const id = time < opening ? '#card-custom' : '#apply';
      await page.locator('#ask-line a[href="'+id+'"]').click();
      assert.equal(new URL(page.url()).hash, id);
      await page.waitForFunction(id => document.querySelector(id).getBoundingClientRect().top < innerHeight, id);
    }
  });
  async function task(p) {
    const field = p.locator('#task');
    if (await p.isChecked('#free')) {
      assert.ok(await field.isHidden());
      assert.ok(await p.locator('#task-custom').isHidden());
      return;
    }
    if (await field.evaluate(e=>e.tagName === 'SELECT')) await field.selectOption({index:1});
    else await field.fill('주간 공고 마감 확인');
  }
  async function submit(p, posts) {
    await Promise.all([p.waitForURL(action), p.locator('#apply [type=submit]').click()]);
    assert.equal(posts.length,1);
    assert.equal(posts[0].url,action);
    assert.ok(!posts[0].ref?.includes(email));
    const fields = new URLSearchParams(posts[0].data);
    assert.deepEqual([...fields.keys()].sort(), ['emailAddress','entry.1000387687','entry.1372278933','entry.1425474537']);
    assert.equal(fields.get('emailAddress'), email);
    assert.equal(fields.get('entry.1000387687'),consent);
    assert.equal(fields.get('entry.1425474537'),group);
    return fields.get('entry.1372278933');
  }
  const topics = {
    profile: '가게 비서', grants: '지원사업', order: '주문 가능 수량', quote: '견적서',
    cash: '하루 결산', leads: '놓친 매출 찾기', promo: '사진 홍보', reviews: '리뷰 분석',
    site: '가게 홈페이지', guide: '직원 교육',
  };
  const topic = (page, id, section = '#topics') =>
    page.locator(section + ' input[type=checkbox][data-topic="' + id + '"]');
  async function finishCustom(p) {
    await p.fill('#day', '2027-04-08');
    await p.fill('#people', '2');
    await p.selectOption('#mode', 'online');
    await p.fill('#email', email);
    await p.check('#consent');
  }
  await t.test('무료 1회반 날짜가 없을 때는 고르지 못하고 마감이라고 하지 않으며 1기 사전 신청으로 안내한다', async t => {
    for (const [time, width] of [[Date.parse('2026-12-24T12:00:00+09:00'),390], [opening-1,1440], [opening,390], [Date.parse('2027-03-17T10:00:00+09:00'),1440]]) {
      const {page:p, posts} = await visit(t, time, width, true, null);
      const words = (await p.locator('body').innerText()).replace(/[ \u00a0]+/g, ' ');
      assert.doesNotMatch(words, /12월|2월 (9|10|16|23)일|3월 (2|9|16)일|2\.23|3\.16|\[\[/);
      assert.doesNotMatch(words, /1회반[^.\n]{0,24}마감|전 회차 마감/);
      const link = p.locator('#pre-free');
      assert.ok(await link.isVisible());
      assert.equal(await link.getAttribute('href'), '/ai/owners/first/?course=owner1#apply-start');
      assert.match(await p.innerText('#path-first-go'), /1기 사전 신청/);
      for (const id of ['#pick-free', '#closed-free', '#flag-free']) assert.ok(await p.isHidden(id), id);
      assert.ok(!await p.locator('#card-free').evaluate(el => el.classList.contains('is-closed')));
      assert.ok(await p.locator('#free').isDisabled());
      assert.equal(await p.locator('#session').evaluate(el => el.disabled), true);
      if (time < opening) { assert.ok(await p.isHidden('#apply')); continue; }
      assert.match(await p.innerText('#tab-free'), /날짜 미정/);
      // 고를 수 없는 칸이라 화면 도구가 기다리지 않게 바로 누른다.
      await p.locator('#tab-free').click({force:true});
      await p.locator('#custom').focus();
      await p.keyboard.press('ArrowRight');
      await p.evaluate(() => { document.querySelector('#custom').checked = false; document.querySelector('#free').checked = true; dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true})); });
      assert.ok(await p.isChecked('#custom'));
      assert.ok(await p.isHidden('#free-panel'));
      await topic(p, 'quote').check();
      await finishCustom(p);
      assert.match(await submit(p, posts), /^\[사장님 출강 신청\]/);
    }
  });
  await t.test('무료 1회반 날짜가 없어도 1기 사전 신청이 마감되면 신청 링크를 거둔다', async t => {
    const {page:p} = await visit(t, Date.parse('2026-12-30T17:59:59+09:00'), 390, true, firstClose);
    for (const id of ['#pre-free', '#pre-free-note']) assert.ok(await p.isVisible(id), id);
    await p.clock.setFixedTime(Date.parse('2026-12-30T18:00:00+09:00'));
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    for (const id of ['#pre-free', '#pre-free-note']) assert.ok(await p.isHidden(id), id);
    assert.doesNotMatch(await p.innerText('#card-free'), /마감 없이|사전 신청을 받/);
    assert.match(await p.innerText('#path-first-note'), /마감/);
    assert.match(await p.innerText('#path-first-go'), /1기 안내 보기/);
  });
  await t.test('무료 1회반 날짜가 있고 1기 사전 신청이 마감되면 신청서가 열리는 날에 맞춰 안내한다', async t => {
    const both = html => firstClose(withDates(html));
    for (const [time, words] of [[opening-1, /남은 무료 1회반 자리는 2027년 2월 1일부터 아래에서 받습니다/], [opening, /무료 1회반 빈자리는 아래 신청서에서 받습니다/]]) {
      const {page:p} = await visit(t, time, 390, true, both);
      assert.match(await p.innerText('#path-first-note'), words);
      assert.equal(await p.isHidden('#apply'), time < opening);
      for (const id of ['#pre-free', '#pre-free-note']) assert.ok(await p.isHidden(id), id);
    }
  });
  await t.test('개방 전에는 고른 기능을 전송하지 않고 자정이 되면 같은 화면의 신청서와 연결한다', async t => {
    const { page: p, posts } = await visit(t, opening - 1000, 390);
    await p.locator('a[href="#topics"]').first().click();
    assert.equal(new URL(p.url()).hash, '#topics');
    await topic(p, 'quote').focus();
    await p.keyboard.press('Space');
    assert.ok(await topic(p, 'quote').isChecked());
    assert.ok(await p.isHidden('#apply'));
    await p.evaluate(() => document.querySelector('#apply').requestSubmit());
    assert.deepEqual(posts, []);
    await p.clock.setFixedTime(opening);
    await p.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    assert.ok(await topic(p, 'quote', '#apply').isChecked());
    await p.click('#topics-apply');
    assert.ok(await p.isChecked('#custom'));
    await finishCustom(p);
    const body = await submit(p, posts);
    assert.match(body, /^먼저 배울 기능 견적서$/m);
    assert.doesNotMatch(body, /함께 배우고 싶은 기능|undefined|null/);
  });
  await t.test('열 가지 모두 양쪽에서 고르고 풀 수 있고 본문에 우선순위와 나머지가 한 번씩만 들어간다', async t => {
    const { page: p, posts } = await visit(t, opening, 1440);
    for (const group of ['#topics','#apply']) {
      assert.equal(await p.locator(group+' input[type=checkbox][data-topic]').count(), 10);
    }
    assert.equal(await p.locator('#topics-summary[aria-live="polite"], #form-topics-status[aria-live="polite"]').count(), 1);
    for (const [id, name] of Object.entries(topics)) {
      const guide = topic(p, id), form = topic(p, id, '#apply');
      for (const control of [guide, form]) {
        assert.ok(await control.isVisible(), name);
        assert.equal(await control.getAttribute('name'), null);
        assert.ok(await control.evaluate((e, title) => Array.from(e.labels).some(l => l.innerText.includes(title)), name));
      }
      await guide.check();
      assert.ok(await form.isChecked());
      await form.uncheck();
      assert.ok(!await guide.isChecked());
      await form.check();
      assert.ok(await guide.isChecked());
    }
    assert.equal(await p.inputValue('#topic-primary'), 'profile');
    await p.selectOption('#topic-primary', 'guide');
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    assert.equal(await p.inputValue('#topic-primary'), 'guide');
    await finishCustom(p);
    await p.fill('#task-custom', '두 매장에서 함께 쓸 안내문');
    const body = await submit(p,posts);
    const rows = body.split(/\r?\n/);
    assert.deepEqual(rows.filter(line => line.startsWith('먼저 배울 기능 ')), ['먼저 배울 기능 직원 교육']);
    assert.deepEqual(rows.filter(line => line.startsWith('실습 과제 ')), ['실습 과제 두 매장에서 함께 쓸 안내문']);
    const more = rows.filter(line => line.startsWith('함께 배우고 싶은 기능 '));
    assert.equal(more.length, 1);
    assert.deepEqual(more[0].slice('함께 배우고 싶은 기능 '.length).split(/,\s*/).sort(),
      Object.values(topics).filter(n => n !== '직원 교육').sort());
  });
  await t.test('브라우저가 체크 상태를 잃어도 같은 항목의 주제만 되살리고 사용한 값을 지운다', async t => {
    const {page:p,posts} = await visit(t);
    await p.evaluate(()=>history.replaceState({previous:'keep'},''));
    for (const id of ['guide','profile','order','cash','quote']) await topic(p,id).check();
    await p.selectOption('#topic-primary','order');
    await finishCustom(p);
    // 결과 페이지로 넘어가기 전과 뒤로 돌아온 직후의 상태를 읽는다.
    await p.addInitScript(()=>{
      addEventListener('pageshow',()=>{
        if (location.origin !== 'https://synk.test') return;
        window.initialState = history.state;
        for (const el of document.querySelectorAll('input[data-topic]')) el.checked=false;
        const primary=document.querySelector('#topic-primary');
        if (primary) primary.value='';
      },true);
    });
    await submit(p,posts);
    await p.goBack();
    await p.locator('#topic-primary').waitFor({state:'visible'});
    assert.equal(await p.inputValue('#topic-primary'),'order');
    const [before,after]=await p.evaluate(()=>[window.initialState,history.state]);
    assert.deepEqual(Object.keys(before).sort(),['__customTopics','previous']);
    assert.deepEqual(Object.keys(before.__customTopics).sort(),['exp','keys','primary']);
    assert.deepEqual(before.__customTopics.keys,['guide','profile','order','cash','quote']);
    assert.equal(before.__customTopics.primary,'order');
    assert.deepEqual(after,{previous:'keep'});
    await p.reload();
    assert.equal(await p.evaluate(()=>history.state?.__customTopics),undefined);
  });

  await t.test('같은 주제 묶음의 우선 선택만 유실됐을 때 복구하고 부분 선택은 유지한다',async t=>{
    for (const [keys,want] of [[['order','guide','profile'],'order'],[['order','profile'],'']]) {
      const {page:p}=await visit(t);
      await p.evaluate(keys=>{
        for (const el of document.querySelectorAll('input[data-topic]')) el.checked=keys.includes(el.dataset.topic);
        document.querySelector('#topic-primary').value='';
        history.replaceState({__customTopics:{keys:['guide','profile','order'],primary:'order',exp:Date.now()+60000}},'');
        dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      },keys);
      assert.equal(await p.inputValue('#topic-primary'),want);
      assert.equal(await p.evaluate(()=>history.state?.__customTopics),undefined);
    }
  });

  await t.test('유효 기간이 지나거나 주제가 잘못된 기록은 뒤로 가도 폼에 들어오지 않는다',async t=>{
    for (const [keys,primary,exp] of [[['guide','order'],'order',opening-1],
      [['guide','guide'],'guide',opening+1000],[['guide','bogus'],'bogus',opening+1000]]) {
      const {page:p}=await visit(t);
      await p.evaluate(snapshot=>{
        history.replaceState({__customTopics:snapshot},'');
        dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
      },{keys,primary,exp});
      assert.equal(await p.locator('input[data-topic]:checked').count(),0);
      assert.equal(await p.evaluate(()=>history.state?.__customTopics),undefined);
    }
  });

  await t.test('결과 화면에서 뒤로 가면 첫 주제를 그대로 복원하거나 재확인하며 다른 주제로 임의로 바꾸지 않는다', async t => {
    for (const first of ['order','guide']) {
      const {page:p,posts} = await visit(t);
      for (const id of ['guide','profile','order']) await topic(p,id).check();
      if (first === 'order') await p.selectOption('#topic-primary', first);
      assert.equal(await p.inputValue('#topic-primary'), first);
      await finishCustom(p);
      const expected = '먼저 배울 기능 ' + topics[first];
      assert.ok((await submit(p,posts)).split(/\r?\n/).includes(expected));
      await p.goBack();
      await p.locator('#topic-primary').waitFor({state:'visible'});
      const restored = await p.inputValue('#topic-primary');
      assert.ok(restored === first || restored === '', '다른 주제로 바뀜 ' + restored);
      for (const group of ['#topics','#apply']) {
        const checked = await p.locator(group+' [data-topic]:checked').evaluateAll(list=>list.map(el=>el.dataset.topic));
        assert.deepEqual(checked.sort(), ['guide','order','profile']);
      }
      posts.length = 0;
      await finishCustom(p);
      if (!restored) {
        assert.match(await p.innerText('#form-topics-status'), /다시/);
        await p.click('#submit-btn');
        assert.deepEqual(posts, []);
        assert.match(await p.innerText('#form-error'), /가장 먼저/);
        assert.ok(await p.locator('#topic-primary').evaluate(el=>document.activeElement===el));
        await p.selectOption('#topic-primary', first);
        assert.ok(await p.isHidden('#form-error'));
      }
      assert.equal(await p.inputValue('#topic-primary'), first);
      assert.ok((await submit(p,posts)).split(/\r?\n/).includes(expected));
    }
  });
  await t.test('무료 실습과 맞춤 출강 사이를 오가도 희망 기능이나 메모가 무료 신청에 섞이지 않는다', async t => {
    const {page:p,posts} = await visit(t);
    await topic(p,'cash').check();
    await p.fill('#task-custom','포장 안내를 준비해요');
    await p.check('#free');
    assert.ok(await topic(p,'cash','#apply').isHidden());
    await topic(p,'promo').check();
    assert.ok(await p.isChecked('#free'));
    await p.click('#topics-apply');
    assert.ok(await p.isChecked('#custom'));
    assert.equal(await p.inputValue('#topic-primary'),'cash');
    assert.ok(await topic(p,'promo','#apply').isChecked());
    await p.check('#free');
    await p.selectOption('#session',dates[1]);
    await p.check('#follow');
    await p.fill('#email',email);
    await p.check('#consent');
    const body = await submit(p,posts);
    assert.match(body,/^\[사장님 무료 실습 신청\]/);
    assert.match(body,/주간 지원사업 공고 마감과 자격 선별/);
    assert.doesNotMatch(body,/하루 결산|사진 홍보|배울 기능|배우고 싶은 기능|포장 안내/);
  });
  await t.test('모두 해제하면 신청을 막고 마지막 무료반 이후에도 맞춤 출강의 한 기능만으로 신청된다', async t => {
    const {page:p,posts}=await visit(t,Date.parse('2027-03-17T10:00:00+09:00'),320);
    await finishCustom(p);
    await topic(p,'site','#apply').check();
    await topic(p,'profile').check();
    await topic(p,'site').uncheck();
    await p.fill('#task-custom', '임시 설명');
    await p.fill('#task-custom', '');
    await topic(p,'profile','#apply').uncheck();
    await p.click('#submit-btn');
    assert.deepEqual(posts,[]);
    assert.ok(await p.isVisible('#form-error'));
    await topic(p,'reviews').check();
    assert.ok(await p.isHidden('#form-error'));
    assert.ok(await p.evaluate(()=> document.documentElement.scrollWidth<=innerWidth+1));
    const body = await submit(p,posts);
    assert.match(body,/^먼저 배울 기능 리뷰 분석$/m);
    assert.doesNotMatch(body,/가게 홈페이지|가게 비서|임시 설명|함께 배우고 싶은 기능/);
  });
  await t.test('개방 전과 스크립트 비활성 상태에서는 신청할 수 없다', async t=>{
    for (const js of [true,false]) {
      const {page,posts}=await visit(t,js ? opening-1 : opening,390,js);
      assert.equal(await page.locator('#apply [type=submit]:visible:enabled').count(),0);
      assert.match(await page.locator('body').innerText(),/hello@synk.im|문의/);
      assert.deepEqual(posts,[]);
    }
  });
  await t.test('한국 시간 자정에 이미 열어 둔 페이지도 신청을 받는다', async t=>{
    const {page:p}=await visit(t,opening-1000);
    await p.clock.setFixedTime(opening);
    await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
    await p.locator('#free').click();
    assert.deepEqual(await sessions(p),dates);
  });
  await t.test('당일인 실습은 마감하고 마지막 날 뒤에도 출강은 받는다', async t=>{
    for (let i=0;i<dates.length;i++) {
      const now = Date.parse(dates[i]+'T00:00:00+09:00');
      const {page:p}=await visit(t,now,i%2?390:1440);
      if (i<3) {
        await p.locator('#free').click();
        assert.deepEqual(await sessions(p),dates.slice(i+1));
      } else {
        assert.equal(await p.locator('#session:visible:enabled').count(),0);
        await p.locator('#custom').click();
        assert.equal(await p.locator('#day').getAttribute('min'),'2027-03-17');
      }
    }
  });
  await t.test('마지막 무료 실습일 직전에 입력하다가 자정을 넘겨도 다른 수업으로 전송하지 않는다',async t=>{
    const edge = Date.parse('2027-03-16T00:00:00+09:00');
    const {page:p,posts}=await visit(t,edge-1);
    await p.locator('#free').click();
    await p.selectOption('#session',dates.at(-1));
    await task(p);
    await p.fill('#email',email);
    await p.check('#consent');
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.deepEqual(posts,[]);
    await p.check('#follow');
    await p.clock.setFixedTime(edge);
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.deepEqual(posts,[]);
    assert.equal(await p.locator('#session:enabled').count(),0);
    assert.ok(await p.isChecked('#free'));
  });
  await t.test('마감된 과정의 안내를 누르거나 화살표로 옮겨도 작성 중인 출강 신청이 그대로 남는다',async t=>{
    const {page:p,posts}=await visit(t,Date.parse('2027-03-16T00:00:00+09:00'));
    await p.fill('#day','2027-03-24');
    await p.fill('#people','7');
    await p.fill('#task-custom','견적 비교');
    await p.locator('#card-free h3').click();
    assert.ok(await p.isChecked('#custom'));
    assert.ok(await p.locator('#free').isDisabled());
    await p.locator('#custom').focus();
    await p.keyboard.press('ArrowRight');
    assert.ok(await p.isChecked('#custom'));
    assert.equal(await p.inputValue('#day'),'2027-03-24');
    assert.equal(await p.inputValue('#people'),'7');
    assert.equal(await p.inputValue('#task-custom'),'견적 비교');
    assert.equal(await p.locator('#card-free button:visible:enabled').count(),0);
    assert.deepEqual(posts,[]);
  });
  await t.test('과정 안내의 제목과 목록이 유지되고 버튼으로 신청서에 갈 수 있다',async t=>{
    const {page:p}=await visit(t);
    assert.equal(await p.locator('.course-item[role=button]').count(),0);
    assert.equal(await p.locator('#card-free').getByRole('list').count(),1);
    await p.locator('#card-free').getByRole('button').click();
    assert.ok(await p.isChecked('#free'));
    await p.locator('#card-custom').getByRole('button').click();
    assert.ok(await p.isChecked('#custom'));
    assert.ok(await p.locator('#task').getByRole('option',{name:/견적/}).count());
    await p.selectOption('#task','direct');
    assert.match(await p.locator('label[for=task-custom]').innerText(),/필수|반드시|꼭/);
  });
  await t.test('오류가 입력칸과 함께 보이고 값을 바꾸면 이전 오류를 지운다',async t=>{
    const {page:p,posts}=await visit(t);
    for(const [field,value] of [['day','2027-02-20'],['people','3'],['session',dates[0]]]){
      if(field==='session') await p.locator('#free').click();
      await p.locator('#submit-btn').click();
      const input=p.locator('#'+field), problem=p.locator('#form-error');
      assert.ok(await problem.isVisible());
      assert.equal(await input.getAttribute('aria-invalid'),'true');
      assert.ok((await input.getAttribute('aria-describedby'))?.split(' ').includes('form-error'));
      const rect=await problem.boundingBox();
      assert.ok(rect.y>=0 && rect.y+rect.height<845, '화면 안 오류 '+field+' '+JSON.stringify(rect));
      if(field==='session') await input.selectOption(value);
      else await input.fill(value);
      assert.notEqual(await input.getAttribute('aria-invalid'),'true');
      assert.ok(await problem.isHidden());
    }
    assert.deepEqual(posts,[]);
  });
  await t.test('인원 오류가 떠도 인원과 방식은 두 칸 배치를 유지한다',async t=>{
    for (const width of [421,1440]) {
      const {page:p,posts}=await visit(t,opening,width);
      await p.fill('#day','2027-02-20');
      await p.locator('#submit-btn').click();
      const [people,mode,error]=await Promise.all(['#people','#mode','#form-error'].map(id=>p.locator(id).boundingBox()));
      assert.ok(Math.abs(people.y-mode.y)<2);
      assert.ok(mode.x>people.x);
      assert.ok(error.y>=people.y+people.height);
      assert.equal(posts.length,0);
    }
  });
  await t.test('브라우저에서 이동이 취소되면 성공을 단정하거나 다시 전송하지 않고 재시도를 허용한다',async t=>{
    const {page:p,posts}=await visit(t);
    await p.fill('#day','2027-02-20');
    await p.fill('#people','2');
    await p.fill('#task-custom','포장 문의');
    await p.fill('#email',email);
    await p.check('#consent');
    await p.evaluate(()=>{
      const form = document.querySelector('#apply');
      form.addEventListener('submit', e => e.preventDefault(),{once:true});
      form.requestSubmit();
    });
    await p.locator('#submit-btn:disabled').waitFor();
    assert.ok(await p.isDisabled('#free'));
    assert.ok(await p.isDisabled('#custom'));
    await p.evaluate(()=>{
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.ok(await p.isDisabled('#custom') && await p.isDisabled('#free'));
    assert.ok(await p.isChecked('#custom') && !await p.isChecked('#free'));
    await p.locator('#submit-btn:enabled').waitFor({timeout:21000});
    assert.deepEqual(posts,[]);
    assert.ok(await p.locator('#form-error').isVisible());
    assert.ok(await p.isEnabled('#free'));
    assert.ok(await p.isEnabled('#custom'));
    assert.equal(await p.inputValue('#day'),'2027-02-20');
    const body=await submit(p,posts);
    assert.match(body,/포장 문의/);
  });
  await t.test('방문 출강은 지역과 과제, 올바른 인원을 요구한다',async t=>{
    const {page:p,posts}=await visit(t,opening,320);
    await p.locator('#custom').click();
    await p.fill('#day','2027-02-24');
    await p.fill('#email',email);
    await p.check('#consent');
    await p.selectOption('#mode','visit');
    await p.selectOption('#task','direct');
    for(const [count,area,task] of [['3','  ','마감 확인'],['3','가상시','   '],['0','가상시','문의 답변'],['1.5','가상시','공고 확인']]){
      await p.fill('#people',count);
      await p.fill('#area',area);
      await p.fill('#task-custom',task);
      await p.locator('#submit-btn').click();
      assert.deepEqual(posts,[]);
      assert.ok(await p.locator('#form-error').isVisible());
    }
  });
  await t.test('키보드로 선택하고 제출을 두 번 눌러도 한 건만 보낸다',async t=>{
    const {page:p,posts}=await visit(t,opening,390);
    await p.locator('#custom').focus();
    await p.keyboard.press('ArrowRight');
    assert.ok(await p.isChecked('#free'));
    await p.selectOption('#session',dates[2]);
    await task(p);
    await p.fill('#email',email);
    await p.check('#consent');
    await p.check('#follow');
    await Promise.all([p.waitForURL(action),p.evaluate(()=>{
      const form = document.getElementById('apply');
      form.requestSubmit();
      form.requestSubmit();
    })]);
    assert.equal(posts.length,1);
    assert.match(new URLSearchParams(posts[0].data).get('entry.1372278933'), /2027-03-09/);
  });
  await t.test('무료 실습에 다른 지역과 인원이 섞이지 않고 동의가 필수다',async t=>{
    const {page:p,posts}=await visit(t);
    await p.locator('#custom').click();
    await p.selectOption('#mode','visit');
    await p.fill('#area','가상시');
    await p.fill('#people','17');
    await p.locator('#free').click();
    await p.selectOption('#session',dates[0]);
    await task(p);
    await p.check('#follow');
    await p.fill('#email',email);
    assert.ok(!await p.isChecked('#consent'));
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.deepEqual(posts,[]);
    await p.check('#consent');
    const body=await submit(p,posts);
    assert.ok(body.startsWith('[사장님 무료 실습 신청]'));
    assert.match(body,/2027-02-23/);
    assert.match(body,/지원사업 공고/);
    assert.doesNotMatch(body,/가상시|17명/);
    await p.goBack();
    assert.ok(await p.locator('#apply [type=submit]').isEnabled());
  });
  for (const mode of ['online','visit']) await t.test('출강 요청과 지역 입력 ' +mode,async t=>{
    const {page:p,posts}=await visit(t,opening,1440);
    await p.locator('#custom').click();
    await p.selectOption('#mode','visit');
    await p.fill('#area','가상시');
    await p.selectOption('#mode',mode);
    await p.fill('#people','3');
    await task(p);
    await p.fill('#task-custom','신청 조건 표로 정리');
    await p.check('#consent');
    await p.fill('#email','bad');
    await p.fill('#day','2027-02-10');
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.deepEqual(posts,[]);
    await p.fill('#email',email);
    await p.fill('#day','2027-02-01');
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.deepEqual(posts,[]);
    await p.fill('#day','2027-02-11');
    const body=await submit(p,posts);
    assert.ok(body.startsWith('[사장님 출강 신청]'));
    assert.equal(body.includes('가상시'),mode==='visit');
    assert.match(body,/2027-02-11/);
    assert.ok(body.includes('신청 조건 표로 정리'));
    assert.doesNotMatch(body,/2027-02-23/);
  });
});
