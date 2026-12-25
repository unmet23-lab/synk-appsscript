// node experiences/synk-level/qa/screen.mjs [장면 이름,…] [--미리]   --미리는 검수 기록이 아직 없는 원고로도 지어 본다
// 문(공부를 시작하기 전까지의 화면 일곱)을 세 언어와 일곱 크기에서 처음부터 끝까지 눌러 본다. 공부 화면은 qa/study.mjs가 본다.
// 늘 보는 것: 가로 넘침과 잘린 글 0, 콘솔 오류와 실패 요청 0, 하늘의 글이 위 띠와 판에 닿지 않는지, 단추가 가려지지 않는지.
// 캡처와 결과는 .tmp/synk-level-qa/에 남긴다. 1분 남짓 걸린다.
import assert from 'node:assert/strict';
import { linkOf } from '../lib/carry.mjs';
import { actions, again, clock, file, hashOf, open, PAGE, run, saidIn, shot, SITE, stored, UA, view } from './kit.mjs';

const SCORES = { listening: 58, writing: 22, reading: 52 }; // 132점, 3급, 쓰기가 28점 모자란다
const fill = async (page, scores = SCORES) => { for (const [k, v] of Object.entries(scores)) await page.fill(`#p-${k}`, String(v)); };
const main = (page) => page.locator('.dock .btn').first();
const quiet = (page) => page.locator('.dock .btn.quiet').first(), quiet2 = (page) => page.locator('dialog .btn.quiet').last();
const JANUARY = '2027-01-18T10:00:00+09:00'; // 4월, 5월, 7월 시험을 모두 고를 수 있는 날
/** 점수가 요청의 주소, 본문, 보낸 곳 어디에도 없다. 푼 글에서 찾는다(%22는 따옴표이지 점수 22가 아니다). 날짜와 파일의 지문은 뺀다 */
const noScores = (requests) => { for (const r of requests) for (const text of saidIn(r)) assert.doesNotMatch(text.replace(/\?v=[\w-]+|\d{4}-\d{2}-\d{2}[T\d:.+Z-]*/g, ''), /listening|writing|reading|\b(58|22|52|132)\b/); };

const scenes = {};
// 세 언어 × 일곱 크기: 물음 → 점수 → 시험 셋 → 10분 확인 → 시작할 곳 → 창
for (const lang of ['ko', 'en', 'mn']) for (const size of [[320, 568], [375, 667], [390, 844], [1024, 768], [1280, 680], [1440, 900], [1920, 1080]]) {
  scenes[`${lang}-${size[0]}`] = async () => {
    const s = await open({ lang, size }), { page } = s, bad = [];
    const see = async (name) => bad.push(...await shot(s, name, lang));
    assert.equal(await page.getAttribute('html', 'lang'), lang);
    await see('1물음');
    if (size[0] === 390 || size[0] === 1440) assert.equal(await page.locator('.marks:not(.off) .flag').count(), 2, '첫 화면의 사진에 「지금」과 「4급」 깃발이 선다');
    await page.locator('.pick').nth(0).click(); await see('2점수빈칸');
    await fill(page); await page.evaluate(() => document.activeElement.blur()); await see('3점수');
    assert.equal(await page.locator('.big strong').innerText(), '18');
    await main(page).click();
    assert.equal(await page.locator('.exam').nth(0).isDisabled(), true, '1월 10일 시험은 너무 가까워 고를 수 없다');
    for (const [i, minutes] of [[1, 60], [2, 45]]) { await page.locator('.exam').nth(i).click(); assert.equal(await page.locator('.big strong').innerText(), String(minutes)); await see(`4시험${i}`); }
    await page.locator('#body').evaluate((el) => el.scrollTo(0, 9999)); await see('5시험끝');
    await page.locator('.exams + .link').click(); await see('5접수창'); await page.keyboard.press('Escape');
    await main(page).click(); await page.waitForFunction(() => document.getElementById('app').dataset.view === 'today'); await see('5오늘');
    await page.goBack(); assert.equal(await view(page), 'plan'); await page.goBack(); assert.equal(await view(page), 'score', '뒤로 가기는 앞 화면으로 간다');
    await page.locator('.head .icon').click(); assert.equal(await view(page), 'ask');
    await page.locator('.pick').nth(1).click(); await see('6확인');
    await main(page).click(); await see('7소리');
    await page.locator('.dock .btn').nth(1).click(); await see('8문항');
    await page.locator('.choice').nth(1).click();
    assert.equal(await page.locator('.choice').nth(1).locator('i').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(10, 10, 10)', '고른 답의 번호는 검정이다');
    await see('9고른답');
    for (let i = 0; i < 12 && await view(page) === 'quiz'; i += 1) await quiet(page).click();
    assert.equal(await view(page), 'seat');
    for (const k of [0, 1, 2, 3, 4]) { await page.locator('.stairs button').nth(k).click(); await see(`자리${k}`); }
    await page.locator('.top .icon').last().click(); await see('메뉴');
    await page.locator('dialog .row').nth(1).click(); await see('옮기기');
    noScores(s.requests);
    assert.deepEqual(actions(s.requests).map((r) => r.행동), ['level_seat'], '행동은 한 브라우저에서 한 번만 나간다');
    return { s, bad };
  };
}
scenes.소리로끝까지 = async () => {
  const s = await open(), { page } = s, set = file('check.json');
  await page.locator('.pick').nth(1).click(); await main(page).click();
  assert.equal(await main(page).isDisabled(), true, '들어 보기 전에는 들린다고 할 수 없다');
  await page.locator('.play').click();
  await page.waitForFunction(() => !document.querySelector('.dock .btn').disabled);
  await main(page).click();
  let asked = 0;
  while (await view(page) === 'quiz') {
    const text = await page.locator('.choices').innerText(), item = set.items.find((x) => x.choices.every((c) => text.includes(c)));
    if (item.audio) { await page.locator('.play').click(); await page.waitForFunction(() => document.querySelector('.play').dataset.on); }
    await page.keyboard.press(String(item.answer + 1)); await page.locator('#next').click(); asked += 1;
    assert.ok(asked <= 12);
  }
  assert.ok(asked >= 8, `문항 ${asked}`);
  assert.equal((await stored(page)).seat.at, 5);
  assert.equal(await page.locator('.dock .btn').count(), 1);
  return { s, bad: await shot(s, '모두맞음'), 문항: asked };
};
scenes.소리못받음 = async () => {
  const s = await open(), { page } = s, set = file('check.json');
  await page.locator('.pick').nth(1).click(); await main(page).click();
  await page.locator('.play').click(); await page.waitForFunction(() => !document.querySelector('.dock .btn').disabled); await main(page).click();
  s.state.audio = false;
  for (let i = 0; i < 12 && !(await page.locator('.quiz .play').count()); i += 1) { const text = await page.locator('.choices').innerText(), item = set.items.find((x) => x.choices.every((c) => text.includes(c))); await page.locator('.choice').nth(item.answer).click(); await page.locator('#next').click(); }
  const step = await page.locator('.of').innerText();
  await page.locator('.quiz .play').click(); await page.waitForSelector('.swap');
  assert.equal(await page.locator('.quiz .play').count(), 0, '읽기 문항으로 바뀐다');
  assert.equal(await page.locator('.of').innerText(), step, '걸음 수는 그대로다');
  return { s, bad: await shot(s, '소리못받음') };
};
scenes.첫소리못받음 = async () => {
  const s = await open({ audio: false }), { page } = s;
  await page.locator('.pick').nth(1).click(); await main(page).click();
  await page.locator('.play').click(); await page.waitForSelector('#toast:not([hidden])');
  assert.match((await page.locator('#toast').innerText()).replace(/\u00a0/g, ' '), /불러오지 못했어요/); assert.equal(await main(page).isDisabled(), true, '못 들었으면 들린다고 할 수 없다');
  const bad = await shot(s, '첫소리못받음');
  s.state.audio = true; await page.locator('.play').click();
  await page.waitForFunction(() => !document.querySelector('.dock .btn').disabled); // 다시 누르면 다시 받는다
  return { s, bad };
};
scenes.하던데서 = async () => {
  const s = await open(), { page } = s;
  await page.locator('.pick').nth(1).click(); await main(page).click(); await page.locator('.dock .btn').nth(1).click();
  for (let i = 0; i < 2; i += 1) { await page.locator('.choice').first().click(); await page.locator('#next').click(); }
  const step = await page.locator('.of').innerText(), ask = await page.locator('.ask').innerText();
  await again(page); await main(page).click();
  assert.deepEqual([await page.locator('.of').innerText(), await page.locator('.ask').innerText()], [step, ask]);
  await page.locator('.steps .icon').click(); // 닫으면 남은 것을 알리고 들어가기로 돌아간다
  assert.equal(await page.isVisible('#toast'), true);
  return { s, bad: await shot(s, '하던데서') };
};
scenes.다른기기로 = async () => {
  const a = await open(), { page } = a;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.locator('.exam').nth(2).click();
  assert.equal(await hashOf(page), '', '누르기 전에는 주소에 기록을 붙이지 않는다');
  await page.locator('.top .icon').last().click(); await page.locator('dialog .row').nth(1).click();
  const link = await page.locator('.url').inputValue();
  assert.match(link, /^https:\/\/synk\.im\/level\/\?lang=ko#c=1\./);
  assert.ok(link.length < 160, `주소가 길다: ${link.length}`);
  await a.context.close();
  const s = await open({ hash: link.slice((SITE + PAGE).length) });
  const bad = await shot(s, '이어받기');
  assert.equal(await s.page.locator('dialog .lead').count(), 0, '이 기기에 끝낸 공부가 없으면 더한 수라고 말하지 않는다');
  await s.page.locator('dialog .btn').first().click();
  assert.equal(await view(s.page), 'plan');
  assert.equal(await hashOf(s.page), '');
  const kept = await stored(s.page);
  assert.deepEqual([kept.plan.round, kept.scores ?? null, kept.moved], [112, null, null], '점수는 옮기지 않는다. 끝낸 공부가 함께 오지 않으면 옮겨 왔다는 표도 없다');
  return { s, bad: [...bad, ...await shot(s, '이어받음')] };
};
scenes.안드로이드인스타 = async () => {
  const s = await open({ userAgent: UA.android }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.goBack(); await page.goBack();
  await page.locator('.pick').nth(1).click();
  const href = await main(page).getAttribute('href');
  assert.match(href, /^intent:\/\/synk\.im\/level\/\?lang=ko/); assert.match(href, /&check#Intent;scheme=https/); assert.match(href, /com\.android\.chrome/);
  const bad = await shot(s, '안드로이드인스타');
  await quiet(page).click(); await main(page).click();
  assert.equal(await view(page), 'sound', '그냥 하기로 이어진다');
  return { s, bad };
};
// 인스타그램에서 10분 확인을 골라 크롬이나 사파리로 옮긴 사람. 기록이 없으면 묻지 않고, 있으면 물은 다음에 그 화면에 선다
scenes.옮겨서확인 = async () => {
  const at = (data) => linkOf(SITE + PAGE, data, true).slice((SITE + PAGE).length);
  const a = await open({ hash: at({}) });
  assert.deepEqual([await a.page.isVisible('dialog'), await view(a.page), await hashOf(a.page)], [false, 'check', ''], '고르던 것을 다시 고르지 않는다');
  await main(a.page).click(); assert.equal(await view(a.page), 'sound');
  await a.page.goBack(); await a.page.locator('.head .icon').click(); assert.equal(await view(a.page), 'ask', '앞 화면은 첫 화면이다');
  await a.context.close();
  const s = await open({ hash: at({ plan: { round: 112, start: '2026-12-24', blocks: 4, at: 5 } }) }), { page } = s;
  assert.equal(await page.isVisible('dialog'), true);
  await page.locator('dialog .btn').first().click();
  assert.deepEqual([await view(page), (await stored(page)).plan.round, await hashOf(page)], ['check', 112, '']);
  return { s, bad: [] };
};
scenes.아이폰인스타 = async () => {
  const s = await open({ userAgent: UA.iphone, record: { v: 1, plan: { round: 111, start: '2027-01-18', blocks: 4, at: 1 } } }), { page } = s;
  await page.locator('.head .icon').click(); await page.locator('.pick').nth(1).click(); await main(page).click();
  assert.match(await hashOf(page, /^#c=1\./), /^#c=1\./, '여는 법을 누르면 주소에 기록을 붙인다');
  const bad = await shot(s, '아이폰인스타');
  const how = await page.locator('.lead').innerText();
  await page.goBack(); await page.locator('.pick').nth(1).click();
  assert.notEqual(await page.locator('.lead').innerText(), how, '나갔다가 다시 들어오면 주소에 기록이 없으니 여는 법도 처음부터 보인다');
  await main(page).click(); await quiet(page).click();
  assert.equal(await hashOf(page), '', '그냥 하면 뗀다');
  return { s, bad };
};
scenes.인스타에서하던확인 = async () => {
  const a = await open(); await a.page.locator('.pick').nth(1).click(); await main(a.page).click(); await a.page.locator('.dock .btn').nth(1).click();
  await a.page.locator('.choice').first().click(); await a.page.locator('#next').click();
  const record = await stored(a.page); await a.context.close();
  const s = await open({ userAgent: UA.android, record }), { page } = s;
  let send; const gate = new Promise((ok) => { send = ok; });
  await page.route(/check[^/]*\.json/, async (route) => { await gate; await route.fallback(); });
  await again(page, 'load');
  assert.equal(await main(page).isDisabled(), true, '문항을 받는 동안에는 다른 앱으로 옮기라고 하지 않는다');
  send(); await page.waitForFunction(() => document.querySelector('.dock .btn:not(:disabled)'));
  await main(page).click(); assert.equal(await view(page), 'quiz', '하던 데서 잇는다');
  return { s, bad: [] };
};
scenes.소리화면 = async () => {
  const s = await open(), { page } = s, stopped = () => page.waitForFunction(() => !document.querySelector('.play').dataset.on);
  await page.locator('.pick').nth(1).click(); await main(page).click(); assert.equal(await view(page), 'sound');
  await again(page);
  assert.equal(await view(page), 'check', '새로 고치면 문항을 다시 받는 앞 화면에 선다');
  await main(page).click(); await page.locator('.play').click(); await page.waitForFunction(() => document.querySelector('.play').dataset.on);
  await page.locator('.top .lang').nth(1).click();
  assert.equal(await page.locator('.play').getAttribute('data-on'), null, '말을 바꾸면 나던 소리가 멈춘다');
  assert.equal(await main(page).isDisabled(), true);
  await page.locator('.play').click(); await stopped();
  assert.equal(await main(page).isDisabled(), false, '바꾼 말에서도 끝까지 들으면 들린다고 할 수 있다');
  await quiet(page).click(); assert.equal(await view(page), 'quiz');
  await page.locator('.steps .icon').click();
  assert.deepEqual([await view(page), await page.isVisible('#toast')], ['check', false], '낸 답이 없으면 나중에 이어서 할 수 있다고 말하지 않는다');
  return { s, bad: [] };
};
scenes.점수화면 = async () => {
  const s = await open({ now: JANUARY }), { page } = s, shown = () => page.locator('#back .shot').last().getAttribute('class');
  await page.locator('.pick').nth(0).click();
  assert.equal(await page.evaluate(() => document.activeElement.matches('#sky .n h1')), true, '휴대폰에서는 큰 숫자가 초점을 받는다');
  await page.goBack(); await page.waitForTimeout(900);
  assert.equal(await page.locator('#sky [role=status]').textContent(), '', '앞 화면의 숫자를 늦게 읽어 주지 않는다');
  await page.locator('.pick').nth(0).click(); await fill(page);
  await page.locator('.ways .link').nth(1).click();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-expanded')), 'true', '펼친 단추가 초점을 지킨다');
  s.state.stop = /july/;
  await main(page).click(); await page.waitForTimeout(300); await page.locator('.exam').nth(2).click(); await page.waitForTimeout(300);
  assert.doesNotMatch(await shown(), /july/, '사진을 못 받으면 보이던 사진을 둔다');
  s.state.stop = null;
  await page.locator('.exam').nth(1).click(); await page.locator('.exam').nth(2).click();
  await page.waitForFunction(() => document.querySelector('#back .shot:last-child').classList.contains('july'));
  await page.goBack(); await page.waitForFunction(() => document.querySelector('#back .shot:last-child').classList.contains('winter'));
  return { s, bad: [] };
};
scenes.창 = async () => {
  const s = await open(), { page } = s, box = () => page.locator('dialog').boundingBox(), openIt = async () => { await page.locator('.top .icon').last().click(); await page.locator('dialog .row').first().click(); await page.waitForSelector('dialog .url'); };
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('막힘'); }; document.execCommand = () => false; });
  await openIt();
  const at = await box(), copy = page.locator('dialog .btn').first(), name = await copy.innerText();
  await copy.click(); assert.equal(await copy.innerText(), name, '복사하지 못했으면 복사했다고 하지 않는다');
  await page.mouse.click(at.x + 5, at.y + at.height / 2); assert.equal(await page.isVisible('dialog'), true, '창 안쪽의 여백을 눌러도 닫히지 않는다');
  await page.mouse.click(at.x + at.width / 2, Math.max(4, at.y - 30)); assert.equal(await page.isVisible('dialog'), false, '창 밖을 누르면 닫힌다');
  const held = () => page.evaluate(() => { const el = document.activeElement; return document.querySelector('dialog').contains(el) ? `${el.tagName} ${el.textContent}` : el.tagName; });
  await openIt(); assert.equal(await held(), `H2 ${await page.locator('dialog h2').innerText()}`, '메뉴에서 다른 창으로 바뀌면 새 제목으로 초점이 간다');
  return { s, bad: [] };
};
// 점수를 다 적고 곧바로 돌아가 처음부터 배우겠다고 했다. 늦게 끝난 셈이 고른 자리를 덮지 않는다
scenes.서둘러고른자리 = async () => {
  const s = await open(), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await page.locator('.head .icon').first().click();
  await page.waitForSelector('#app[data-view=ask]'); await page.locator('.pick').nth(2).click(); await page.waitForSelector('#app[data-view=seat]');
  await page.waitForTimeout(1800); assert.equal((await stored(page)).seat.from, 'zero');
  return { s, bad: [] };
};
scenes.문항에서처음쪽으로 = async () => {
  const s = await open({ size: [1440, 900] }), { page } = s;
  await page.locator('.pick').nth(1).click(); await main(page).click(); await page.locator('.dock .btn').nth(1).click();
  await page.keyboard.press('1'); await page.locator('.brand').focus(); await page.keyboard.press('Enter');
  await page.waitForURL(SITE + '/', { waitUntil: 'commit' });
  return { s, bad: [] };
};
for (const [lang, size] of [['ko', [390, 844]], ['mn', [390, 844]], ['en', [320, 568]], ['mn', [320, 568]], ['ko', [1440, 900]]]) scenes[`저장막힘-${lang}-${size[0]}`] = async () => {
  const s = await open({ blocked: true, lang, size, linger: true }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page);
  await main(page).click(); assert.equal(await page.locator('.big strong').innerText(), '60');
  assert.equal(await page.isVisible('#toast'), true, '남지 않는다고 알린다');
  const bad = await shot(s, '저장막힘', lang), told = await page.locator('#toast').innerText();
  await s.context.setOffline(true); await page.waitForFunction((was) => document.getElementById('toast').innerText !== was, told); // 저장도 막히고 인터넷도 끊겼다. 화면을 닫지 말라고 한다
  return { s, bad: [...bad, ...await shot(s, '저장막힘-끊김', lang)] };
};
// 전에 고른 시험이 하루 90분으로도 모자라게 가까워졌다. 다 못 끝낸다고 말하고, 고른 시험과 하던 분량은 그대로 둔다. 이미 접수한 시험일 수 있다. 다른 시험을 눌러 본 뒤에도 돌아올 수 있다
for (const [lang, size] of [['ko', [390, 844]], ['en', [320, 568]], ['mn', [320, 568]], ['ko', [1440, 900]], ['mn', [1440, 900]]]) scenes[`가까워진시험-${lang}-${size[0]}`] = async () => {
  const s = await open({ lang, size, record: { v: 1, seat: { at: 4, from: 'check', when: 1 }, plan: { round: 110, start: '2026-12-01', blocks: 6, at: 1 } } }), { page } = s;
  const now = async () => { const { plan } = await stored(page); return [await page.locator('.tight').count(), await page.locator('.big strong').innerText(), await page.locator('.exam[aria-checked=true]').evaluate((el) => [...el.parentElement.querySelectorAll('.exam')].indexOf(el)), plan.round, plan.blocks]; };
  assert.equal(await view(page), 'plan');
  assert.deepEqual(await now(), [1, '90', 0, 110, 6], '고른 시험이 첫 칸에 그대로 골라져 있다');
  let bad = await shot(s, '가까워진시험', lang);
  await page.locator('.link[aria-haspopup=dialog]').click(); await page.waitForSelector('dialog[open]');
  assert.equal(await page.locator('dialog .basis').nth(1).locator('p').count(), 2, '하던 분량 그대로인데 오늘부터 나눈 값이라고 하지 않는다');
  bad = [...bad, ...await shot(s, '가까워진시험-셈한법', lang)]; await page.keyboard.press('Escape'); await page.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
  await main(page).click(); await page.waitForSelector('#app[data-view=today]');
  assert.deepEqual([(await stored(page)).plan.round, (await stored(page)).plan.blocks], [110, 6], '공부로 가도 시험을 바꿔 적지 않는다');
  await page.goBack(); await page.waitForSelector('#app[data-view=plan]');
  await page.locator('.exam').nth(1).click(); assert.deepEqual(await now(), [0, '60', 1, 111, 4]);
  await page.locator('.exam').nth(0).click(); assert.deepEqual(await now(), [1, '90', 0, 110, 6], '눌러 본 뒤에도 하던 시험으로 돌아온다');
  return { s, bad };
};
// 고른 시험이 지났다. 지났다고 말하고 다음 시험을 가리켜 두되, 사람이 고르거나 공부로 갈 때 적는다
for (const [lang, size] of [['ko', [390, 844]], ['en', [320, 568]], ['mn', [320, 568]], ['ko', [1440, 900]]]) scenes[`지난시험-${lang}-${size[0]}`] = async () => {
  const s = await open({ lang, size, now: '2027-04-20T10:00:00+09:00', record: { v: 1, seat: { at: 4, from: 'check', when: 1 }, plan: { round: 111, start: '2026-12-24', blocks: 4, at: 1 } } }), { page } = s;
  assert.deepEqual([await view(page), await page.locator('.tight').count(), (await stored(page)).plan.round], ['plan', 1, 111]);
  const bad = await shot(s, '지난시험', lang);
  await main(page).click(); await page.waitForSelector('#app[data-view=today]');
  assert.equal((await stored(page)).plan.round, 113, '하루 90분 안에 끝낼 수 있는 다음 시험이다');
  return { s, bad };
};
// 시험 날에는 아직 지나지 않았다. 끝났다고 하지 않고 오늘이 시험 날이라고 말한다. 다음 시험은 사람이 누를 때만 적는다
for (const [lang, size] of [['ko', [390, 844]], ['en', [320, 568]], ['mn', [320, 568]]]) scenes[`시험날계획-${lang}-${size[0]}`] = async () => {
  const s = await open({ lang, size, now: '2027-04-11T07:00:00+09:00', record: { v: 1, seat: { at: 4, from: 'check', when: 1 }, plan: { round: 111, start: '2026-12-24', blocks: 4, at: 1 } } }), { page } = s;
  assert.deepEqual([await view(page), await page.locator('.tight').count(), (await stored(page)).plan.round], ['plan', 1, 111]);
  if (lang === 'ko') assert.match(await page.locator('.tight').innerText(), /오늘은.*시험.*날이에요/);
  const bad = await shot(s, '시험날계획', lang);
  await main(page).click(); await page.waitForSelector('#app[data-view=today]');
  assert.equal((await stored(page)).plan.round, 111, '시험 날에 공부로 가도 고른 시험은 그대로다');
  return { s, bad };
};
// 두 번 두드리면 둘째 두드림이 같은 자리에 새로 선 것을 누른다. 문항을 건너뛰지도, 막 뜬 창의 줄을 누르지도 않는다
scenes.두번두드림 = async () => {
  const s = await open(), { page } = s, after = clock(page), of = () => page.locator('.of').innerText();
  await page.locator('.pick').nth(1).click(); await after(1000); await main(page).click(); await after(2000); await page.locator('.dock .btn').nth(1).click();
  const first = await of();
  await after(3000); await quiet(page).click(); const second = await of(); assert.notEqual(second, first);
  await after(3100); await quiet(page).click(); assert.equal(await of(), second, '「모르겠어요」를 두 번 두드려도 한 문항만 넘어간다');
  await after(4000); await quiet(page).click(); assert.notEqual(await of(), second);
  await after(5000); await page.locator('.top .icon').last().click(); await page.waitForSelector('dialog[open]');
  await after(5100); await page.locator('dialog .row').nth(2).click(); assert.equal(await page.locator('dialog .row').count() > 2, true, '막 뜬 창의 줄은 아직 눌리지 않는다');
  await after(6000); await page.locator('dialog .row').nth(2).click(); await page.waitForFunction(() => document.querySelectorAll('dialog .row').length === 0);
  return { s, bad: [] };
};
// 창이 열려 있을 때 휴대폰의 뒤로 단추를 누르면 창만 닫힌다. 하던 화면은 그대로고, 한 번 더 누르면 앞 화면이다
scenes.창에서뒤로가기 = async () => {
  const s = await open(), { page } = s, still = async (name) => { await page.waitForTimeout(400); assert.deepEqual([await page.isVisible('dialog'), await view(page)], [false, name]); };
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.waitForSelector('#app[data-view=plan]');
  for (let i = 0; i < 2; i += 1) { await page.locator('.exams + .link').click(); await page.waitForSelector('dialog[open]'); await page.evaluate(() => history.back()); await still('plan'); }
  await main(page).click(); await page.waitForSelector('#app[data-view=today]');
  await page.locator('.top .icon').last().click(); await page.waitForSelector('dialog[open]'); await page.evaluate(() => history.back()); await still('today');
  await page.goBack(); await page.waitForSelector('#app[data-view=plan]'); await page.goBack(); await page.waitForSelector('#app[data-view=score]');
  await page.goForward(); await page.waitForSelector('#app[data-view=plan]');
  return { s, bad: [] };
};
// 메신저에서 옮기다 뒤가 잘린 주소. 말없이 첫 화면을 보이면 기록이 사라진 줄 안다
for (const [lang, size] of [['ko', [390, 844]], ['mn', [320, 568]], ['en', [1440, 900]]]) scenes[`잘린주소-${lang}-${size[0]}`] = async () => {
  const s = await open({ lang, size, hash: '#c=1.13DAAA.111_2026' }), { page } = s;
  assert.equal(await page.isVisible('dialog'), true);
  const bad = await shot(s, '잘린주소', lang);
  await page.locator('dialog .btn').click();
  assert.deepEqual([await view(page), await hashOf(page)], ['ask', '']);
  return { s, bad };
};
// 이 기기에도 기록이 있는데 다른 기록이 든 주소로 열었다. 그대로 두겠다고 하면 이 기기의 것이 남는다
for (const [lang, size] of [['ko', [390, 844]], ['en', [320, 568]], ['mn', [320, 568]], ['mn', [1440, 900]]]) scenes[`기록이둘-${lang}-${size[0]}`] = async () => {
  const plan = (round) => ({ round, start: '2026-12-24', blocks: 4, at: round }), link = linkOf(SITE + PAGE, { done: ['u13-01', 'u13-02', 'u13-03'], plan: plan(112), seat: null, sent: [] });
  const s = await open({ lang, size, hash: link.slice((SITE + PAGE).length), record: { v: 1, done: ['u13-01'], plan: plan(111) } }), { page } = s;
  assert.equal(await page.isVisible('dialog'), true);
  assert.equal(await page.locator('dialog .lead').count(), 1, '이 기기의 것까지 더한 수이고 지워지는 것은 없다고 알린다');
  const bad = await shot(s, '기록이둘', lang);
  await quiet2(page).click();
  const kept = await stored(page);
  assert.deepEqual([kept.done, kept.plan.round, await hashOf(page), await view(page)], [['u13-01'], 111, '', 'today']);
  return { s, bad };
};
// 하다 만 10분 확인이 남아 있어도 공부를 시작한 사람은 오늘부터 선다
scenes.확인하다만사람의오늘 = async () => {
  const s = await open({ record: { v: 1, check: { rev: 'r', sound: true, lost: [], answers: [] }, done: ['u13-01'], plan: { round: 111, start: '2026-12-24', blocks: 4, at: 1 } } });
  assert.equal(await view(s.page), 'today');
  return { s, bad: [] };
};
// 1월 시험이 지나면 7월 시험이 셋째 칸에 들어온다. 묶음에 7월 화면의 그림이 늘 있게 여기서 찍는다
for (const lang of ['ko', 'mn']) for (const size of [[390, 844], [1440, 900]]) scenes[`칠월시험-${lang}-${size[0]}`] = async () => {
  const s = await open({ now: JANUARY, lang, size }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.locator('.exam').nth(2).click();
  await page.waitForFunction(() => document.querySelector('#back .shot:last-child').classList.contains('july'));
  assert.equal(await page.locator('.big strong').innerText(), '30');
  return { s, bad: await shot(s, '칠월시험', lang) };
};
scenes.늦게온때 = async () => {
  const s = await open({ now: '2027-03-20T10:00:00+09:00' }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click();
  assert.equal(await page.locator('.exam').nth(0).isDisabled(), true, '하루 90분을 넘으면 고를 수 없다');
  assert.equal(await page.locator('.exam').nth(1).isDisabled(), false, '112회는 접수가 끝났지만 이미 접수한 사람이 고를 수 있다');
  assert.match(await page.locator('.exam[aria-checked=true]').getAttribute('aria-label'), /2027년 제113회/, '접수할 수 있는 첫 시험을 권한다');
  return { s, bad: await shot(s, '늦게온때') };
};
scenes.시험없음 = async () => {
  const s = await open({ now: '2027-11-20T10:00:00+09:00' }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click();
  assert.equal(await main(page).getAttribute('href'), 'https://www.topik.go.kr/');
  await again(page); assert.equal(await view(page), 'plan', '적어 둔 계획이 없어도 자리가 있으면 새로 고친 뒤에도 그 화면이다');
  return { s, bad: await shot(s, '시험없음') };
};
scenes.점수갈래 = async () => {
  const s = await open(), { page } = s, bad = [];
  await page.locator('.pick').nth(0).click();
  for (const [name, scores, where, big] of [['백이십미만', { listening: 30, writing: 10, reading: 40 }, 'check', '70'], ['이미땀', { listening: 90, writing: 80, reading: 95 }, 'expiry', '6'], ['고르게', { listening: 50, writing: 50, reading: 49 }, 'plan', '1'], ['영점', { listening: 0, writing: 0, reading: 0 }, 'check', '150']]) {
    await fill(page, scores);
    assert.equal(await page.locator('#act').getAttribute('data-name'), `${where}:ko`, name);
    assert.equal(await page.locator('.big strong').innerText(), big, name);
    bad.push(...await shot(s, `점수-${name}`));
  }
  await page.fill('#p-writing', '1a'); assert.equal(await main(page).isDisabled(), true);
  await page.locator('.ways .link').nth(1).click(); bad.push(...await shot(s, '점수-인터넷시험'));
  assert.equal(await page.locator('#act').getAttribute('data-name'), 'ibt:ko', '인터넷시험이면 말한 대로 10분 확인으로 갈 단추를 준다');
  const kept = (await stored(page)).seat ?? null; await main(page).click(); assert.equal(await view(page), 'check'); assert.deepEqual((await stored(page)).seat ?? null, kept, '적다 만 점수로 자리를 정하지 않는다'); await page.goBack();
  await fill(page); assert.equal(await page.locator('#act').getAttribute('data-name'), 'plan:ko', '점수를 다 넣으면 그 점수의 길로 간다');
  await page.locator('.ways .link').nth(0).click();
  assert.equal(await page.locator('.field').count(), 2, '토픽 I은 두 칸이다');
  for (const [name, scores, big] of [['일급', { listening: 50, reading: 40 }, '1'], ['이급', { listening: 80, reading: 70 }, '2'], ['영급', { listening: 30, reading: 20 }, '50']]) { await fill(page, scores); assert.equal(await page.locator('.big strong').innerText(), big, name); bad.push(...await shot(s, `토픽1-${name}`)); }
  return { s, bad };
};
scenes.자판으로만 = async () => {
  const s = await open({ size: [1440, 900] }), { page } = s, here = () => page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
  await page.keyboard.press('1'); assert.equal(await here(), 'p-listening', '첫 칸에 초점이 간다');
  for (const v of ['58', '22', '52']) { await page.keyboard.type(v); await page.keyboard.press('Enter'); }
  await page.waitForFunction(() => document.getElementById('app').dataset.view === 'plan');
  assert.equal(await here(), 'exam', '고른 시험에 초점이 간다');
  await page.keyboard.press('ArrowDown'); assert.equal(await page.locator('.big strong').innerText(), '45');
  const bad = await shot(s, '자판');
  await page.keyboard.press('Escape'); assert.equal(await view(page), 'score');
  await page.keyboard.press('Escape'); assert.equal(await view(page), 'ask');
  return { s, bad };
};
scenes.지우기 = async () => {
  const s = await open({ record: { v: 1, seat: { at: 3, from: 'check', when: 1 }, scores: { exam: 2, listening: 10, writing: 10, reading: 10 } } }), { page } = s;
  assert.equal(await view(page), 'seat', '다시 오면 시작할 곳부터 보인다');
  await page.evaluate(() => localStorage.setItem('synk.level.offer', '13'));
  await page.locator('.top .icon').last().click(); await page.locator('dialog .row').nth(2).click();
  const bad = await shot(s, '지우기');
  await page.locator('dialog .btn').first().click();
  assert.equal(await view(page), 'ask');
  const kept = await stored(page);
  assert.deepEqual([kept.done, kept.seat, kept.scores, kept.plan, kept.sent], [[], null, null, null, ['level_seat']], '이미 보낸 익명 행동의 이름만 남는다');
  assert.equal(await page.evaluate(() => localStorage.getItem('synk.level.offer')), null, '몇 개째에 알렸는지도 지운다. 남으면 처음부터 다시 하는 사람에게 열세 개가 넘도록 알리지 않는다');
  await page.locator('.pick').nth(2).click(); assert.equal(await view(page), 'seat');
  assert.equal(actions(s.requests).length, 1, '지우고 다시 시작해도 한 브라우저에서 두 번 세지 않는다');
  return { s, bad };
};
// 다 지운 뒤 뒤로 가거나, 시험 화면을 켜 둔 채 다른 창에서 지웠다. 어느 쪽이든 권하는 시험이 다시 적히지 않는다
scenes.지운뒤뒤로 = async () => {
  const s = await open(), { page } = s, left = async (p = page) => { const { plan, seat, done } = await stored(p); return [plan, seat, done]; };
  const toPlan = async () => { await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.waitForSelector('#app[data-view=plan]'); };
  await toPlan(); await main(page).click(); await page.waitForSelector('#app[data-view=today]');
  await page.locator('.top .icon').last().click(); await page.locator('dialog button.row').filter({ hasText: '기록 지우고' }).click(); await page.locator('dialog .btn').first().click();
  assert.equal(await view(page), 'ask');
  const seen = [];
  for (let i = 0; i < 4; i += 1) { await page.goBack(); await page.waitForTimeout(80); seen.push(await view(page)); assert.deepEqual(await left(), [null, null, []], `뒤로 ${i + 1}번`); }
  assert.deepEqual(seen, ['ask', 'ask', 'score', 'ask'], '공부와 시험 화면이던 자리에는 첫 화면이 선다');
  await toPlan(); assert.ok((await stored(page)).plan, '단추를 눌러 들어서면 권하는 시험을 적는다');
  await page.evaluate((key) => { const old = localStorage.getItem(key); localStorage.removeItem(key); dispatchEvent(new StorageEvent('storage', { key, oldValue: old, newValue: null })); }, 'synk.level.v1');
  await page.waitForSelector('#app[data-view=ask]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('synk.level.v1'))?.plan ?? null), null, '다른 창에서 지운 기록을 이 창이 되살리지 않는다');
  return { s, bad: [] };
};
scenes.움직임 = async () => {
  const s = await open({ calm: false, now: JANUARY }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.locator('.exam').nth(2).click();
  await page.waitForFunction(() => document.querySelectorAll('#back .shot').length === 1 && document.querySelector('#back .shot').classList.contains('july'));
  await page.waitForFunction(() => document.getAnimations().length === 0);
  assert.equal(await page.locator('.big strong').innerText(), '30');
  return { s, bad: await shot(s, '움직인뒤') };
};
// 글꼴은 따로 연 화면에서 본다. 개발자 도구가 스타일을 다시 물어 콘솔에 헛오류를 남긴다
for (const lang of ['ko', 'en', 'mn']) scenes[`글꼴-${lang}`] = async () => {
  const s = await open({ lang }), { page } = s, names = new Map();
  await page.locator('.pick').nth(0).click(); await fill(page);
  const cdp = await s.context.newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 }), { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'h1 *, h2, p, button, label span, .btn' });
  for (const nodeId of nodeIds) for (const f of (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts) names.set(f.familyName + (f.isCustomFont ? '' : '(기기)'), (names.get(f.familyName + (f.isCustomFont ? '' : '(기기)')) ?? 0) + f.glyphCount);
  s.errors.length = 0;
  return { s, bad: [...names.keys()].filter((n) => n.endsWith('(기기)')).map((n) => `기기 글꼴 ${n}`), 글꼴: Object.fromEntries(names) };
};

await run(scenes, { out: '.tmp/synk-level-qa', make: { draft: process.argv.includes('--미리') } });
