// node experiences/synk-level/qa/screen.mjs [장면 이름,…]
// 문(4급 과정을 열기 전에 보이는 화면 일곱)을 세 언어와 일곱 크기에서 처음부터 끝까지 눌러 본다. 공부 화면은 qa/study.mjs가 본다.
// 늘 보는 것: 가로 넘침과 잘린 글 0, 콘솔 오류와 실패 요청 0, 하늘의 글이 위 띠와 판에 닿지 않는지, 단추가 가려지지 않는지.
// 캡처와 결과는 .tmp/synk-level-qa/에 남긴다. 1분 남짓 걸린다.
import assert from 'node:assert/strict';
import { actions, file, KEY, open, PAGE, run, shot, SITE, stored, UA, view } from './kit.mjs';

const SCORES = { listening: 58, writing: 22, reading: 52 }; // 132점, 3급, 쓰기가 28점 모자란다
const fill = async (page, scores = SCORES) => { for (const [k, v] of Object.entries(scores)) await page.fill(`#p-${k}`, String(v)); };
const main = (page) => page.locator('.dock .btn').first();
const quiet = (page) => page.locator('.dock .btn.quiet').first();
/** 점수가 요청의 주소, 본문, 보낸 곳 어디에도 없다. 폼으로 나가는 글은 %로 적혀 있어 푼 글에서 찾는다(%22는 따옴표이지 점수 22가 아니다). 날짜와 파일의 지문은 뺀다 */
const plain = (text) => { try { return decodeURIComponent(text.replace(/\+/g, ' ')); } catch { return text.replace(/%[\da-f]{2}/gi, ' '); } };
const noScores = (requests) => { for (const r of requests) for (const text of [r.url, r.body, r.referer].flatMap((x) => [plain(x), plain(plain(x))])) assert.doesNotMatch(text.replace(/\?v=[\w-]+|\d{4}-\d{2}-\d{2}[T\d:.+Z-]*/g, ''), /listening|writing|reading|\b(58|22|52|132)\b/); };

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
    for (const [i, minutes] of [60, 45, 30].entries()) { await page.locator('.exam').nth(i).click(); assert.equal(await page.locator('.big strong').innerText(), String(minutes)); await see(`4시험${i + 1}`); }
    await page.locator('#body').evaluate((el) => el.scrollTo(0, 9999)); await see('5시험끝');
    await page.locator('.exams + .link').click(); await see('5접수창'); await page.keyboard.press('Escape');
    assert.equal(await main(page).getAttribute('href'), `/reserve/?from=level-plan&app=world&lang=${lang}`);
    await page.goBack(); assert.equal(await view(page), 'score', '뒤로 가기는 앞 화면으로 간다');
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
scenes.하던데서 = async () => {
  const s = await open(), { page } = s;
  await page.locator('.pick').nth(1).click(); await main(page).click(); await page.locator('.dock .btn').nth(1).click();
  for (let i = 0; i < 2; i += 1) { await page.locator('.choice').first().click(); await page.locator('#next').click(); }
  const step = await page.locator('.of').innerText(), ask = await page.locator('.ask').innerText();
  await page.reload({ waitUntil: 'networkidle' }); await main(page).click();
  assert.deepEqual([await page.locator('.of').innerText(), await page.locator('.ask').innerText()], [step, ask]);
  await page.locator('.steps .icon').click(); // 닫으면 남은 것을 알리고 들어가기로 돌아간다
  assert.equal(await page.isVisible('#toast'), true);
  return { s, bad: await shot(s, '하던데서') };
};
scenes.다른기기로 = async () => {
  const a = await open(), { page } = a;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.locator('.exam').nth(1).click();
  assert.equal(new URL(page.url()).hash, '', '누르기 전에는 주소에 기록을 붙이지 않는다');
  await page.locator('.top .icon').last().click(); await page.locator('dialog .row').nth(1).click();
  const link = await page.locator('.url').inputValue();
  assert.match(link, /^https:\/\/synk\.im\/level\/\?lang=ko#c=1\./);
  assert.ok(link.length < 160, `주소가 길다: ${link.length}`);
  await a.context.close();
  const s = await open({ hash: link.slice((SITE + PAGE).length) });
  const bad = await shot(s, '이어받기');
  await s.page.locator('dialog .btn').first().click();
  assert.equal(await view(s.page), 'plan');
  assert.equal(new URL(s.page.url()).hash, '');
  const kept = await stored(s.page);
  assert.deepEqual([kept.plan.round, kept.scores ?? null, kept.moved], [112, null, null], '점수는 옮기지 않는다. 끝낸 공부가 함께 오지 않으면 옮겨 왔다는 표도 없다');
  return { s, bad: [...bad, ...await shot(s, '이어받음')] };
};
scenes.안드로이드인스타 = async () => {
  const s = await open({ userAgent: UA.android }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click(); await page.goBack(); await page.goBack();
  await page.locator('.pick').nth(1).click();
  const href = await main(page).getAttribute('href');
  assert.match(href, /^intent:\/\/synk\.im\/level\/\?lang=ko/); assert.match(href, /scheme=https/); assert.match(href, /com\.android\.chrome/);
  const bad = await shot(s, '안드로이드인스타');
  await quiet(page).click(); await main(page).click();
  assert.equal(await view(page), 'sound', '그냥 하기로 이어진다');
  return { s, bad };
};
scenes.아이폰인스타 = async () => {
  const s = await open({ userAgent: UA.iphone, record: { v: 1, plan: { round: 111, start: '2027-01-18', blocks: 4, at: 1 } } }), { page } = s;
  await page.locator('.head .icon').click(); await page.locator('.pick').nth(1).click(); await main(page).click();
  assert.match(new URL(page.url()).hash, /^#c=1\./, '여는 법을 누르면 주소에 기록을 붙인다');
  const bad = await shot(s, '아이폰인스타');
  const how = await page.locator('.lead').innerText();
  await page.goBack(); await page.locator('.pick').nth(1).click();
  assert.notEqual(await page.locator('.lead').innerText(), how, '나갔다가 다시 들어오면 주소에 기록이 없으니 여는 법도 처음부터 보인다');
  await main(page).click(); await quiet(page).click();
  assert.equal(new URL(page.url()).hash, '', '그냥 하면 뗀다');
  return { s, bad };
};
scenes.인스타에서하던확인 = async () => {
  const a = await open(); await a.page.locator('.pick').nth(1).click(); await main(a.page).click(); await a.page.locator('.dock .btn').nth(1).click();
  await a.page.locator('.choice').first().click(); await a.page.locator('#next').click();
  const record = await stored(a.page); await a.context.close();
  const s = await open({ userAgent: UA.android, record }), { page } = s;
  let send; const gate = new Promise((ok) => { send = ok; });
  await page.route(/check[^/]*\.json/, async (route) => { await gate; await route.fallback(); });
  await page.reload({ waitUntil: 'load' });
  assert.equal(await main(page).isDisabled(), true, '문항을 받는 동안에는 다른 앱으로 옮기라고 하지 않는다');
  send(); await page.waitForFunction(() => document.querySelector('.dock .btn:not(:disabled)'));
  await main(page).click(); assert.equal(await view(page), 'quiz', '하던 데서 잇는다');
  return { s, bad: [] };
};
scenes.소리화면 = async () => {
  const s = await open(), { page } = s, stopped = () => page.waitForFunction(() => !document.querySelector('.play').dataset.on);
  await page.locator('.pick').nth(1).click(); await main(page).click(); assert.equal(await view(page), 'sound');
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await view(page), 'check', '새로 고치면 문항을 다시 받는 앞 화면에 선다');
  await main(page).click(); await page.locator('.play').click(); await page.waitForFunction(() => document.querySelector('.play').dataset.on);
  await page.locator('.top .lang').nth(1).click();
  assert.equal(await page.locator('.play').getAttribute('data-on'), null, '말을 바꾸면 나던 소리가 멈춘다');
  assert.equal(await main(page).isDisabled(), true);
  await page.locator('.play').click(); await stopped();
  assert.equal(await main(page).isDisabled(), false, '바꾼 말에서도 끝까지 들으면 들린다고 할 수 있다');
  await quiet(page).click(); assert.equal(await view(page), 'quiz');
  return { s, bad: [] };
};
scenes.점수화면 = async () => {
  const s = await open(), { page } = s, shown = () => page.locator('#back .shot').last().getAttribute('class');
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
  return { s, bad: [] };
};
scenes.문항에서처음쪽으로 = async () => {
  const s = await open({ size: [1440, 900] }), { page } = s;
  await page.locator('.pick').nth(1).click(); await main(page).click(); await page.locator('.dock .btn').nth(1).click();
  await page.keyboard.press('1'); await page.locator('.brand').focus(); await page.keyboard.press('Enter');
  await page.waitForURL(SITE + '/', { waitUntil: 'commit' });
  return { s, bad: [] };
};
scenes.저장막힘 = async () => {
  const s = await open({ blocked: true }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page);
  assert.equal(await page.isVisible('#toast'), true, '남지 않는다고 알린다');
  await main(page).click(); assert.equal(await page.locator('.big strong').innerText(), '60');
  return { s, bad: await shot(s, '저장막힘') };
};
scenes.늦게온때 = async () => {
  const s = await open({ now: '2027-03-20T10:00:00+09:00' }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click();
  assert.equal(await page.locator('.exam').nth(0).isDisabled(), true, '하루 90분을 넘으면 고를 수 없다');
  assert.match(await page.locator('.exam[aria-checked=true]').getAttribute('aria-label'), /2027년 제112회/);
  assert.equal(await page.locator('.course').count(), 0, '여는 날이 지났는데 아직 안 열렸으면 말하지 않는다');
  return { s, bad: await shot(s, '늦게온때') };
};
scenes.시험없음 = async () => {
  const s = await open({ now: '2027-11-20T10:00:00+09:00' }), { page } = s;
  await page.locator('.pick').nth(0).click(); await fill(page); await main(page).click();
  assert.equal(await main(page).getAttribute('href'), 'https://www.topik.go.kr/');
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
  await page.locator('.top .icon').last().click(); await page.locator('dialog .row').nth(2).click();
  const bad = await shot(s, '지우기');
  await page.locator('dialog .btn').first().click();
  assert.equal(await view(page), 'ask');
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), null);
  return { s, bad };
};
scenes.움직임 = async () => {
  const s = await open({ calm: false }), { page } = s;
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

await run(scenes, { out: '.tmp/synk-level-qa' });
