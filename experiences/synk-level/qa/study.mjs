// node experiences/synk-level/qa/study.mjs [장면 이름,…]
// 4급 과정의 오늘 화면과 15분 공부를 시험용 단원(fixture.mjs)으로 끝까지 눌러 본다. 소리는 이 자리에서 지은 가짜 소리다.
// 캡처와 결과는 .tmp/synk-level-study-qa/에 남긴다. 늘 보는 것은 qa/kit.mjs의 look과 같다.
import assert from 'node:assert/strict';
import { fakeUnit } from '../fixture.mjs';
import { readHash } from '../lib/carry.mjs';
import { stepsOf } from '../lib/steps.mjs';
import { actions, again, boxes, clock, hashOf, open, run, saidIn, shot, stored, UA, view } from './kit.mjs';
import { NOW, PLAN, at, big, btn, giveSound, walker } from './walk.mjs';

const units = giveSound([fakeUnit('u13'), fakeUnit('u14')]), { doneTo, start, answer, through } = walker(units);
/** 누른 뒤 차례로 보내는 행동을 기다린다 */
const sent = async (s, name) => { for (let i = 0; i < 40; i += 1) { if (actions(s.requests).some((r) => r.행동 === name)) return true; await s.page.waitForTimeout(50); } return false; };

const scenes = {};
// 크기와 말마다: 오늘 → 하루 네 공부의 모든 화면 → 다 한 오늘
const SIZES = { ko: [[320, 568], [375, 667], [390, 844], [1024, 768], [1280, 680], [1440, 900], [1920, 1080]], en: [[360, 740], [390, 844], [1440, 900]], mn: [[320, 568], [390, 844], [1440, 900]] };
for (const [lang, sizes] of Object.entries(SIZES)) for (const size of sizes) scenes[`${lang}-${size[0]}`] = async () => {
  const s = await start({ lang, size, done: 4 }), { page } = s, bad = [];
  const see = async (name) => bad.push(...await shot(s, name, lang));
  assert.equal(await view(page), 'today');
  await see('0오늘');
  for (const [k, id] of ['u13-05', 'u13-06', 'u13-07', 'u13-08'].entries()) {
    assert.equal(await big(page), String(60 - 15 * k));
    const seen = new Set();
    await through(page, id, { wrong: (i) => i === 1, each: async (step, i, when) => {
      const name = `${k + 1}${step.kind}${step.q ? `-${step.q.kind ?? 'bank'}${step.text ? '글' : step.sound ? '소리' : ''}` : ''}-${when}`;
      if (i === 1 && step.q && when === '뒤') await see(`${k + 1}틀림`);
      if (seen.has(name)) return;
      seen.add(name); await see(name);
    } });
    if (k < 3) await see(`${k + 1}끝`);
  }
  assert.equal(await page.locator('.q h1').count(), 1, '다 하면 다 했다고 말한다');
  await see('9다함');
  const kept = await stored(page);
  assert.equal(kept.done.length, 8); assert.equal(kept.now, null);
  return { s, bad };
};
// 다른 날의 화면: 말하기, 표 보고 쓰기, 토픽 꼴 문항, 53번 글
for (const [lang, size] of [['ko', [390, 844]], ['ko', [1440, 900]], ['mn', [390, 844]], ['en', [1440, 900]]]) for (const [name, id] of [['넷째날말하기', 'u13-16'], ['셋째날표', 'u13-12'], ['여섯째날듣기', 'u13-22'], ['여섯째날읽기', 'u13-23'], ['여섯째날글', 'u13-24']]) scenes[`${name}-${lang}-${size[0]}`] = async () => {
  const s = await start({ lang, size, done: Number(id.slice(4)) - 1 }), { page } = s, bad = [], seen = new Set();
  await through(page, id, { each: async (step, i, when) => {
    const at = `${name}-${step.kind}-${when}`;
    if (step.kind === 'talk' && lang === 'ko') assert.equal(await page.locator('.of').innerText(), `${i + 1} / 5`, '말하기는 다섯 번이다');
    if (step.kind === 'talk' && ['뒤', '둘째'].includes(when)) { const n = when === '뒤' ? 0 : 1, big = page.locator('.q h1'), plain = (x) => x.replace(/\u00a0/g, ' ').replace(/\u2060/g, ''); assert.deepEqual([plain(await big.textContent()), (await big.locator('b').allTextContents()).map(plain)], [step.turn.models[n], [step.turn.keep[n]]], '따라 말할 답이 다 서고 가져다 쓸 말만 굵다'); }
    if (step.kind === 'write') assert.equal(await page.locator('.writer + .fine').isVisible(), when === '앞', '「다 썼어요」가 흐린 동안에만 그 까닭이 보인다');
    if (step.kind === 'fix' && when === '뒤' && size[0] < 900) assert.ok(await page.locator('.mine-found .seen p').count(), '휴대폰에서 모범 답을 보는 동안에도 내 글에서 찾은 것이 보인다');
    if (step.kind === 'fix') assert.equal(await page.locator('.study table').count(), step.task.see[Number.parseInt(when, 10) - 1 || 0]?.[0] === 0 && when !== '뒤' ? 1 : 0, `${when}: 표의 수를 보라는 물음에만 표가 곁에 선다`);
    if (!seen.has(at)) { seen.add(at); bad.push(...await shot(s, at, lang)); }
  } });
  return { s, bad };
};
// 고치는 동안에는 과제와 표를, 답한 뒤에는 읽은 글과 들은 말을 다시 연다. 닫으면 하던 화면이 그대로다
for (const [lang, size] of [['ko', [390, 844]], ['mn', [320, 568]], ['en', [1440, 900]]]) scenes[`다시보기-${lang}-${size[0]}`] = async () => {
  const bad = []; let s;
  const peek = async (link, name, proof) => {
    const { page } = s, was = await page.locator('.study').innerText();
    await link.click(); await page.waitForSelector('dialog[open]');
    if (proof) assert.ok(await page.locator('dialog [data-proof]').count(), `${name}: 근거 문장이 진하게 보인다`);
    bad.push(...await shot(s, `다시보기-${name}`, lang));
    await page.locator('dialog .btn').click(); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    assert.equal(await page.locator('.study').innerText(), was);
  };
  for (const [done, ids] of [[2, ['u13-03']], [6, ['u13-07', 'u13-08']], [11, ['u13-12']]]) {
    s = await start({ lang, size, done });
    for (const id of ids) {
      let seen = false;
      await through(s.page, id, { wrong: () => true, each: async (step, i, when) => {
        if (seen) return;
        if (step.kind === 'fix') { seen = true; await peek(s.page.locator(step.task.kind === 'gap' ? '.dock .btn.tool' : '.steps .link'), step.task.table ? '표' : '과제'); }
        if (step.kind === 'ask' && when === '뒤' && (step.sound || size[0] < 1000)) { seen = true; await peek(s.page.locator(step.sound ? '.steps .link' : '.dock .btn.tool'), step.sound ? '대본' : '글', step.q.proof); }
      } });
      assert.ok(seen || (id === 'u13-03' && size[0] >= 1000), id);
    }
  }
  return { s, bad };
};
// 큰 화면의 지면: 답하면 물러나고 근거가 된 문장만 사진 위에 크게 선다. 풀이 아래를 누르면 글이 그 문장이 보이는 자리에서 다시 펴지고, 다음 물음으로 넘어가도 그 자리에 그대로 있다. 펴지 않고 넘어가면 읽던 자리로 돌아온다
scenes.지면 = async () => {
  const s = await start({ size: [1000, 640], done: 2 }), { page } = s, steps = stepsOf(units, 'u13-03'), leaf = page.locator('.page'), top = () => leaf.evaluate((el) => el.scrollTop);
  await btn(page).click(); await page.waitForSelector('.leaf');
  assert.equal(await page.locator('.page .para').count(), steps[0].text.paras.length);
  await btn(page).click();
  await leaf.evaluate((el) => { el.scrollTop = 90; }); assert.equal(await top(), 90, '글이 길면 지면 안에서 밀린다');
  await answer(page, steps[1], false);
  assert.equal(await page.locator('.leaf').count(), 0);
  assert.deepEqual([...new Set((await page.locator('.q h1 [data-proof]').allTextContents()).map((x) => x.replace(/\u00a0/g, ' ')))], steps[1].q.proof.map((p) => p.replace(/\[\[|\]\]/g, ''))); // 시험용 글은 같은 문단이 되풀이된다
  // 사진 위에 크게 선 문장을 풀이가 되풀이하지 않는다. 휴대폰에서도 그렇다
  const why = () => page.locator('.why .point').first().innerText().then((t) => ['절반을 넘었다고', '더 사기로'].map((x) => t.includes(x)));
  assert.ok(steps[1].q.same); assert.deepEqual(await why(), [false, true]);
  const bad = await shot(s, '지면-근거');
  await page.locator('.dock .btn.tool').click();
  assert.equal(await page.locator('.q').count(), 0); assert.equal(await page.locator('.dock .btn').count(), 1, '펴고 나면 다시 볼 글이 없다');
  const [box, pane] = [await page.locator('.para [data-proof]').first().boundingBox(), await leaf.boundingBox()];
  assert.ok(box.y >= pane.y && box.y + box.height <= pane.y + pane.height, '근거 문장이 보인다');
  bad.push(...await shot(s, '지면-글다시'));
  const was = await top();
  await btn(page).click();
  assert.deepEqual([await page.locator('.para[data-lit]').count(), await top()], [0, was], '다음 물음에서는 글이 다시 고르게 보이고 자리는 그대로다');
  // 글을 다시 펴지 않고 넘어가도 읽던 자리가 남는다
  await leaf.evaluate((el) => { el.scrollTop = 40; }); await page.waitForTimeout(80);
  await answer(page, steps[2]); await btn(page).click();
  assert.equal(await top(), 40);
  const small = await start({ size: [390, 844], done: 2 });
  await btn(small.page).click(); await btn(small.page).click(); await answer(small.page, steps[1], false);
  assert.equal(await small.page.locator('.q h1 [data-proof]').count() > 0, true, '휴대폰에서도 근거 문장이 사진 위에 선다');
  assert.doesNotMatch(await small.page.locator('.why .point').first().innerText(), /절반을 넘었다고/);
  await small.context.close();
  return { s, bad };
};
// 고른 시험의 날에는 남은 날을 세지 않고 시험 날이라고 말한다. 시험은 일요일이라 쉬는 날이라는 말보다 앞선다. 지나고 나면 끝났다고만 말한다
scenes.시험날과지난시험 = async () => {
  const bad = [], says = async (now, name) => { const s = await start({ now, done: 4 }); await s.page.waitForSelector('.next'); bad.push(...await shot(s, name)); return [s, (await s.page.locator('#sky > div').first().innerText()).replace(/\u00a0/g, ' ')]; };
  const [before, yesterday] = await says('2027-04-10T21:00:00+09:00', '시험전날'), [on, today] = await says('2027-04-11T07:00:00+09:00', '시험날'), [s, after] = await says('2027-04-12T09:00:00+09:00', '시험다음날');
  assert.match(yesterday, /4월 11일 시험까지 1일/); assert.match(today, /오늘은 4월 11일 시험 날/); assert.doesNotMatch(today, /0일|시험까지|일요일/); assert.match(after, /4월 11일 시험이 끝났어요/); assert.doesNotMatch(after, /-1|시험까지/);
  await before.context.close(); await on.context.close();
  return { s, bad };
};
for (const [lang, size] of [['en', [360, 740]], ['mn', [320, 568]], ['mn', [1440, 900]]]) for (const [name, now] of [['시험날', '2027-04-11T07:00:00+09:00'], ['시험뒤', '2027-04-12T09:00:00+09:00']]) scenes[`${name}-${lang}-${size[0]}`] = async () => { const s = await start({ lang, size, now, done: 4 }); await s.page.waitForSelector('.next'); return { s, bad: await shot(s, name, lang) }; };
scenes.틀린것이먼저 = async () => {
  const s = await start(), { page } = s, wrong = new Set([0, 5, 9]);
  const first = stepsOf(units, 'u13-01');
  await through(page, 'u13-01', { wrong: (i) => wrong.has(i) });
  const ids = [...wrong].map((i) => first[i].q.id), kept = await stored(page);
  assert.deepEqual(kept.missed.u13.sort(), ids.sort());
  assert.match(await page.locator('.just').innerText(), /21/);
  for (const id of ['u13-02', 'u13-03', 'u13-04']) await through(page, id);
  // 다음 날 처음 되살리기는 틀린 셋부터다
  const next = stepsOf(units, 'u13-05', { missed: ids });
  assert.deepEqual(next.slice(0, 3).map((x) => x.q.id).sort(), [...ids].sort());
  await page.clock.setFixedTime(new Date('2027-01-19T09:00:00+09:00')); await again(page);
  await btn(page).click(); assert.match((await page.locator('.q h1').innerText()).replace(/\u00a0/g, ' '), new RegExp(next[0].q.ko.slice(0, 4).replace(/[[\]().?*+]/g, '.')));
  return { s, bad: [] };
};
scenes.하던데서이어 = async () => {
  const s = await start({ done: 1 }), { page } = s;
  await btn(page).click();
  for (let i = 0; i < 4; i += 1) await btn(page).click(); // 장면 셋과 카드 하나를 지난다
  const where = await page.locator('.of').innerText(), word = await page.locator('.q.word h1').innerText();
  await again(page);
  assert.equal(await view(page), 'today', '다시 열면 오늘부터 보인다');
  await btn(page).click();
  assert.deepEqual([await page.locator('.of').innerText(), await page.locator('.q.word h1').innerText()], [where, word]);
  await page.waitForFunction(() => /\broom-/.test(document.querySelector('#back .shot:last-child')?.className)); // 지나온 장면의 사진 위에서 잇는다
  await page.locator('.steps .icon').click(); await at(page, 'today');
  assert.equal(await page.isVisible('#toast'), true);
  return { s, bad: await shot(s, '이어서') };
};
// 답하고 풀이를 보다가 닫았다. 그 물음은 다시 나오지 않고 두 번 세지 않는다. 마지막 풀이에서 나가면 그 공부는 다 한 것이다
scenes.풀이에서닫기 = async () => {
  const s = await start({ done: 4 }), { page } = s, steps = stepsOf(units, 'u13-05'), of = (n) => page.waitForFunction((x) => document.querySelector('.of')?.textContent.startsWith(x), `${n} /`);
  await btn(page).click(); await page.waitForSelector('.study');
  await answer(page, steps[0], false); await page.locator('.steps .icon').click(); await at(page, 'today');
  const { now, missed } = await stored(page);
  assert.deepEqual([now.at, now.asked, now.right, Object.values(missed).flat().length], [1, 1, 0, 1]);
  await btn(page).click(); await of(2);
  for (let i = 1; i < steps.length; i += 1) { await answer(page, steps[i]); if (i + 1 < steps.length) { await btn(page).click(); await of(i + 2); } }
  await page.goBack(); await at(page, 'today');
  const after = await stored(page);
  assert.deepEqual([after.now, after.done.includes('u13-05'), Object.values(after.missed).flat().length], [null, true, 1]);
  assert.match(await page.locator('.just').innerText(), new RegExp(`${steps.length}\\D+${steps.length - 1}\\D`));
  return { s, bad: await shot(s, '풀이에서닫기') };
};
// 모범 답과 견주는 화면의 링크에 초점을 두고 엔터를 누르면 링크가 열린다. 공부는 그대로 남는다
scenes.링크에서엔터 = async () => {
  const { task } = stepsOf(units, 'u13-24').at(-1), s = await start({ done: 23, more: { now: { id: 'u13-24', at: 2, asked: 0, right: 0, words: { w: task.models[0] } } } }), { page } = s;
  await btn(page).click(); await page.waitForSelector('.study');
  for (let i = 0; i < task.check.length; i += 1) await btn(page).click();
  await page.locator('.help a').focus();
  const [other] = await Promise.all([s.context.waitForEvent('page'), page.keyboard.press('Enter')]);
  await other.waitForURL(/\/world\//); assert.equal(await view(page), 'study');
  return { s, bad: [] };
};
scenes.쓰던글이남는다 = async () => {
  const s = await start({ done: 7 }), { page } = s;
  await btn(page).click(); await btn(page).click();
  await page.fill('.writer textarea', '토요일 오전 열 시에 학생회관 앞에서 모여요. 컵은 30개를 사기로 했습니다. 못 오는 분은 금요일까지 저에게 알려 주세요.');
  await page.waitForTimeout(700);
  await again(page); await btn(page).click();
  assert.match(await page.locator('.writer textarea').inputValue(), /30개/);
  await btn(page).click();
  const bad = await shot(s, '고치기');
  assert.equal(await page.locator('.seen .no').count(), 1, '말투가 다른 문장 하나를 찾는다');
  // 물음을 넘겨도 쓰던 글은 그 자리에 있다
  const paper = page.locator('.draft .sheet'), [first, own] = [await page.locator('.q h1').innerText(), await paper.textContent()];
  assert.match(own, /30개/); assert.ok(await paper.locator('[data-proof]').count(), '물음이 보라는 곳이 진하게 선다');
  await btn(page).click();
  assert.notEqual(await page.locator('.q h1').innerText(), first); assert.equal(await paper.textContent(), own);
  await paper.click({ position: { x: 60, y: 30 } });
  assert.equal(await page.evaluate(() => document.activeElement.value), own, '글을 누르면 그 자리에서 고친다');
  assert.equal(await page.locator('.btn.tool').isDisabled(), true, '고치는 동안 「고치기」는 자리만 지킨다');
  bad.push(...await shot(s, '고치는중'));
  await page.fill('.writer textarea', '토요일에 학생회관 앞에서 모여요. 컵을 사기로 했어요. 못 오는 분은 금요일까지 저에게 꼭 말해 주시면 고맙겠어요. 잘 부탁해요.');
  assert.equal(await page.locator('.seen .no').count(), 2, '개수와 시간이 안 보인다고 말한다');
  bad.push(...await shot(s, '고치기-빠짐'));
  // 다 확인하면 모범 답이 나온다. 모범 답을 보다가 「고치기」를 누르면 내 글이 열려 바로 고친다
  const { task } = stepsOf(units, 'u13-08').at(-1);
  for (let c = 2; c <= task.check.length; c += 1) await btn(page).click();
  assert.equal(await page.locator('.study .sheet').textContent(), task.models[0]);
  bad.push(...await shot(s, '모범답'));
  await page.locator('.btn.tool').click();
  assert.match(await page.evaluate(() => document.activeElement.value), /꼭 말해 주시면/);
  assert.equal((await page.locator('.seg [aria-checked=true]').innerText()).replace(/\u00a0/g, ' '), '내 글');
  bad.push(...await shot(s, '모범답에서고침'));
  // 창이 넓어지면 내 글과 모범 답이 지면에 나란히 선다
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForSelector('.leaf .both');
  assert.equal(await page.locator('.both .sheet').count(), 2);
  await page.locator('.btn.tool').click();
  assert.match(await page.evaluate(() => document.activeElement.value), /꼭 말해 주시면/);
  // 학생이 쓴 글은 이 기기를 떠나지 않는다
  for (const r of s.requests) for (const text of saidIn(r)) assert.doesNotMatch(text, /학생회관|말해 주시면|30개/);
  return { s, bad };
};
// 켜 둔 채 날이 바뀌면 오늘의 몫을 새로 세고 어제의 결과는 거둔다. 자정을 넘겨 끝낸 공부는 끝낸 날의 칸에 든다. 날짜는 기기가 있는 곳(점검은 울란바토르)의 것이다
scenes.날이바뀌면다시센다 = async () => {
  const s = await start({ done: 4 }), { page } = s, tick = (now) => page.clock.setFixedTime(new Date(now)), last = stepsOf(units, 'u13-06').length - 1;
  await through(page, 'u13-05');
  assert.deepEqual([await big(page), await page.locator('.just').count(), (await stored(page)).day.on], ['45', 1, '2027-01-18']);
  await tick('2027-01-19T08:00:00+08:00'); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => document.querySelector('.big strong').textContent === '60');
  assert.equal(await page.locator('.just').count(), 0);
  await through(page, 'u13-06', { each: async (step, i, when) => { if (i === last && when === '앞') await tick('2027-01-20T00:10:00+08:00'); } });
  assert.deepEqual([await big(page), (await stored(page)).day.on], ['45', '2027-01-20']);
  const early = await start({ now: '2027-01-18T00:30:00+09:00' }); // 서울은 1월 18일이지만 울란바토르는 아직 17일이다
  await early.page.waitForSelector('.cells');
  assert.equal((await stored(early.page)).day.on, '2027-01-17');
  return { s, bad: [] };
};
// 일요일에는 칸이 없다. 하고 싶으면 하고, 해도 쉬는 날로 남는다
for (const [lang, size] of [['ko', [390, 844]], ['en', [360, 740]], ['mn', [320, 568]], ['ko', [1440, 900]]]) scenes[`일요일-${lang}-${size[0]}`] = async () => {
  const s = await start({ lang, size, now: '2027-01-24T10:00:00+09:00', done: 20 }), { page } = s;
  assert.equal(await page.locator('.cells').count(), 0);
  const bad = await shot(s, '일요일', lang), name = await page.locator('.q h1').innerText();
  await through(page, 'u13-21', { wrong: (i) => i === 3 });
  assert.deepEqual([await page.locator('.q h1').innerText(), await page.locator('.cells').count(), await page.locator('.just').count()], [name, 0, 1]);
  return { s, bad: [...bad, ...await shot(s, '일요일-하나함', lang)] };
};
// 하루에 넷이 아닌 계획: 칸과 남은 분이 그 수를 따른다
for (const [lang, size, blocks] of [['ko', [320, 568], 6], ['mn', [320, 568], 5], ['en', [1440, 900], 2]]) scenes[`하루${blocks}개-${lang}-${size[0]}`] = async () => {
  const s = await start({ lang, size, done: 4, more: { plan: { ...PLAN, blocks } } }), { page } = s;
  assert.deepEqual([await big(page), await page.locator('.cells i').count()], [String(blocks * 15), blocks]);
  const bad = await shot(s, `하루${blocks}`, lang);
  await through(page, 'u13-05');
  assert.equal(await big(page), String((blocks - 1) * 15));
  return { s, bad };
};
// 화면이 바뀐 바로 뒤의 둘째 두드림은 새로 선 단추를 누르지 않는다
scenes.두번두드려도한번 = async () => {
  const s = await start({ done: 1 }), { page } = s, of = async () => Number((await page.locator('.of').innerText()).split(' ')[0]), after = clock(page, NOW);
  await btn(page).click(); await page.waitForSelector('.study');
  await after(100); await btn(page).click(); assert.equal(await of(), 1);
  await after(1000); await btn(page).click(); assert.equal(await of(), 2);
  await after(1100); await page.keyboard.press('Enter'); assert.equal(await of(), 2);
  await after(2000); await page.keyboard.press('Enter'); assert.equal(await of(), 3);
  return { s, bad: [] };
};
// 기록이 지워지기 쉬운 곳에서 공부하면 첫 공부를 끝낸 뒤에 한 번, 그 뒤로는 열두 개마다 알린다
for (const [name, lang, size, more] of [['안드로이드인스타', 'mn', [390, 844], { userAgent: UA.android }], ['아이폰인스타', 'en', [390, 844], { userAgent: UA.iphone }], ['아이폰사파리', 'ko', [390, 844], { userAgent: UA.safari }], ['아이폰사파리', 'mn', [320, 568], { userAgent: UA.safari }], ['맥사파리', 'en', [1024, 768], { userAgent: UA.mac }], ['저장막힘', 'en', [320, 568], { blocked: true }], ['저장막힘', 'ko', [1440, 900], { blocked: true }], ['보통크롬', 'ko', [390, 844], {}], ['보통크롬', 'en', [1440, 900], { userAgent: UA.macChrome }]]) scenes[`알림-${name}-${lang}-${size[0]}`] = async () => {
  const s = await start({ lang, size, ...more }), { page } = s, calmly = async (why) => { await page.waitForTimeout(1300); assert.equal(await page.isVisible('dialog'), false, why); };
  await calmly('공부를 끝내기 전에는 묻지 않는다');
  await through(page, 'u13-01');
  if (name === '보통크롬') { await calmly('기록이 남는 브라우저에서는 묻지 않는다'); return { s, bad: [] }; }
  await page.waitForSelector('dialog[open]');
  const bad = await shot(s, `알림-${name}`, lang);
  if (name === '안드로이드인스타') assert.match(await page.locator('dialog .btn').first().getAttribute('href'), /^intent:\/\/synk\.im\/level\/.*com\.android\.chrome/);
  else if (name === '아이폰인스타') {
    await page.locator('dialog .btn').first().click(); assert.match(await hashOf(page, /^#c=1\.13/), /^#c=1\.13/, '여는 법을 보이는 동안에는 주소에 기록이 있다');
    bad.push(...await shot(s, `알림-${name}-여는법`, lang));
  } else assert.deepEqual(readHash(new URL(await page.locator('.url').inputValue()).hash).done, ['u13-01'], '주소에 방금 끝낸 공부가 들어 있다');
  await page.locator('dialog .btn.quiet').last().click(); assert.equal(await hashOf(page), '');
  await through(page, 'u13-02'); await calmly('닫은 뒤에는 공부마다 다시 묻지 않는다');
  if (more.blocked) return { s, bad };
  await page.evaluate((key) => { const r = JSON.parse(localStorage.getItem(key)); r.done = Array.from({ length: 13 }, (_, i) => `u13-${String(i + 1).padStart(2, '0')}`); localStorage.setItem(key, JSON.stringify(r)); }, 'synk.level.v1');
  await again(page); await page.waitForSelector('dialog[open]'); // 열두 개를 더 했다
  return { s, bad };
};
// 소리를 못 받아 글로 보다가 연결이 돌아오면 다시 받는다. 글을 이미 봤으니 그 소리의 물음은 세지 않는다. 물음에서는 긴 소리가 저절로 나지 않는다
scenes.소리를다시불러온다 = async () => {
  const s = await start({ done: 6 }), { page } = s, steps = stepsOf(units, 'u13-07');
  s.state.audio = false;
  await btn(page).click(); await page.locator('.play').click(); await page.waitForSelector('.script');
  const bad = await shot(s, '다시불러오기');
  s.state.audio = true;
  await page.locator('.study .link').click(); await page.waitForFunction(() => document.querySelector('.play') && !document.querySelector('.play').dataset.on && !document.querySelector('.dock .btn').disabled);
  await page.locator('.dock .btn').last().click();
  const row = page.locator('.play'); await row.waitFor(); await page.waitForTimeout(300);
  assert.deepEqual([await row.getAttribute('data-on'), (await row.innerText()).replace(/\u00a0/g, ' ').trim()], [null, '다시 듣기']);
  await answer(page, steps[1]);
  const { now } = await stored(page); assert.deepEqual([now.at, now.asked], [2, 0]);
  return { s, bad };
};
// 소리가 나다가 연결이 느려져 한자리에 멈췄다. 오류도 끝도 오지 않지만 글로 볼 길이 열리고, 다시 누르면 끝까지 난다
scenes.소리가도중에멈춘다 = async () => {
  const s = await start({ done: 6 }), { page } = s;
  await page.evaluate(() => {
    const real = window.setTimeout, Real = window.Audio; window.setTimeout = (fn, ms, ...rest) => real(fn, ms === 12000 ? 2500 : ms, ...rest);
    window.Audio = function () { const a = new Real(); a.addEventListener('playing', () => { a.playbackRate = 1; }); a.addEventListener('timeupdate', () => { if (window.stuck && a.currentTime > 0.1) a.playbackRate = 0; }); return a; }; window.stuck = true;
  });
  await btn(page).click(); await page.locator('.play').click();
  await page.waitForFunction(() => Number(document.querySelector('.play')?.style.getPropertyValue('--t')) > 0); // 소리가 나다가 멈춘 것이지 처음부터 못 받은 것이 아니다
  await page.waitForSelector('.script'); assert.equal(await page.locator('.dock .btn').last().isDisabled(), false, '글로 보면 문제로 갈 수 있다');
  await page.evaluate(() => { window.stuck = false; });
  await page.locator('.study .link').click(); await page.waitForFunction(() => document.querySelector('.play') && !document.querySelector('.play').dataset.on && !document.querySelector('.dock .btn').disabled);
  return { s, bad: [] };
};
// 쓰고 바로 다른 앱으로 가거나 창을 닫았다. 마지막 글자까지 남는다
scenes.쓰다가바로나간다 = async () => {
  const s = await start({ done: 7 }), { page } = s, words = async () => (await stored(page)).now?.words?.w ?? null;
  await btn(page).click(); await btn(page).click();
  await page.fill('.writer textarea', '토요일 오전 열 시에');
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await words(), '토요일 오전 열 시에', '창을 닫는 순간에 적는다');
  await page.evaluate(() => { const a = document.querySelector('.writer textarea'); a.value += ' 모여요.'; a.dispatchEvent(new Event('input', { bubbles: true })); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(await words(), '토요일 오전 열 시에 모여요.', '다른 앱으로 가는 순간에도 적는다');
  return { s, bad: [] };
};
// 공부를 여럿 끝내도 휴대폰의 뒤로 단추 한 번이면 앞 화면이다
scenes.끝낸만큼뒤로가지않는다 = async () => {
  const s = await start(), { page } = s;
  for (const id of ['u13-01', 'u13-02']) await through(page, id);
  await page.goBack(); await at(page, 'plan');
  return { s, bad: [] };
};
// 마지막 물음의 풀이를 보다가 창을 닫아도 다 한 공부다
scenes.마지막풀이에서창닫기 = async () => {
  const s = await start({ done: 4 }), { page } = s, steps = stepsOf(units, 'u13-05');
  await btn(page).click(); await page.waitForSelector('.study');
  for (const [i, step] of steps.entries()) { await answer(page, step); if (i + 1 < steps.length) await btn(page).click(); }
  await again(page);
  const kept = await stored(page);
  assert.deepEqual([await view(page), kept.now, kept.done.includes('u13-05'), await big(page)], ['today', null, true, '45']);
  return { s, bad: [] };
};
// 태블릿을 눕히거나 창을 넓혀 짜임이 바뀌어도 빈칸에 쓰던 말이 남는다
scenes.창을넓혀도쓰던말이남는다 = async () => {
  const steps = stepsOf(units, 'u13-01'), n = steps.findIndex((x) => x.q.kind === 'type'), s = await start({ size: [820, 1100], more: { now: { id: 'u13-01', at: n, asked: 0, right: 0, ids: steps.map((x) => x.q.id) } } }), { page } = s;
  await btn(page).click(); await page.fill('.fill', '참');
  for (const width of [1000, 820]) { await page.setViewportSize({ width, height: 1100 }); await page.waitForTimeout(200); assert.deepEqual([await page.locator('.fill').inputValue(), await btn(page).isDisabled()], ['참', false], String(width)); }
  return { s, bad: [] };
};
// 물음의 화살표는 초점만 옮긴다. 고르는 순간 답이 되는 줄이라 엔터로 답한다
scenes.화살표는초점만옮긴다 = async () => {
  const steps = stepsOf(units, 'u13-01'), n = steps.findIndex((x) => x.q.kind === 'pick'), s = await start({ size: [1440, 900], more: { now: { id: 'u13-01', at: n, asked: 0, right: 0, ids: steps.map((x) => x.q.id) } } }), { page } = s;
  await btn(page).click(); await page.locator('.choice').first().focus();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  assert.deepEqual([await page.evaluate(() => document.activeElement.dataset.choice), await page.locator('.why').count()], ['2', 0]);
  await page.keyboard.press('Enter'); await page.waitForSelector('.why');
  return { s, bad: [] };
};
// 자판이 올라온 동안: 물음은 사진 위에 작게 남고, 글 칸이 자판 위에 다 보인다
scenes.자판이올라옴 = async () => {
  const s = await start({ done: 7 }), { page } = s, bad = [];
  await btn(page).click(); await btn(page).click();
  await page.fill('.writer textarea', '토요일 오전 열 시에 학생회관 앞에서 모여요. 컵은 30개를 사기로 했어요. 못 오는 분은 금요일까지 저에게 알려 주세요.');
  await btn(page).click();
  await page.locator('.draft .sheet').click({ position: { x: 60, y: 20 } });
  await page.evaluate(() => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => 460 }); visualViewport.dispatchEvent(new Event('resize')); });
  await page.waitForSelector('#app.writing');
  const [q, pane, area, next] = await boxes(page, ['.q h1', '#pane', '.writer textarea', '.dock .btn:last-child']);
  assert.ok(q.y >= 0 && q.y + q.height <= pane.y, `물음이 판 위에 보인다 ${Math.round(q.y + q.height)} ${Math.round(pane.y)}`);
  assert.ok(area.y >= pane.y && next.y + next.height <= 460, '글 칸과 단추가 자판 위에 있다');
  bad.push(...await shot(s, '자판'));
  return { s, bad };
};
// 휴대폰에서 읽는 글: 제목이 사진 위에 서 있고, 글을 밀면 흰 종이가 사진과 제목을 덮는다. 맨 위로 돌아오면 다시 드러난다
scenes.읽는글이사진을덮는다 = async () => {
  const s = await start({ done: 2 }), { page } = s, bad = [];
  await btn(page).click(); await page.waitForSelector('.app[data-rise] .flat');
  const at = () => page.evaluate(() => { const y = (q) => document.querySelector(q).getBoundingClientRect(); return { title: y('.q h1').bottom, sheet: y('.flat').top, top: y('#top').bottom, up: document.getElementById('app').hasAttribute('data-up') }; });
  const roll = async (y) => { await page.evaluate((v) => { document.getElementById('body').scrollTop = v; }, y); await page.waitForTimeout(260); };
  const rest = await at();
  assert.ok(rest.title <= rest.sheet && !rest.up, `제목이 종이 위에 다 보인다 ${Math.round(rest.title)} ${Math.round(rest.sheet)}`);
  await roll(9999);
  const up = await at();
  assert.ok(up.sheet <= up.top && up.up, '밀면 종이가 위 띠까지 올라온다');
  bad.push(...await shot(s, '읽기-끝까지밂'));
  await roll(0);
  assert.equal((await at()).up, false, '맨 위로 돌아오면 사진과 제목이 다시 드러난다');
  return { s, bad };
};
// 휴대폰에서 쓰는 동안: 자판이 올라와도 글자 수, 내 글, 단추가 다 보인다. 과제를 다시 보고 닫으면 쓰던 칸으로 돌아온다
scenes.쓰는동안자판 = async () => {
  const s = await start({ done: 7 }), { page } = s, bad = [], text = '토요일 오전 열 시에 학생회관 앞에서 모여요. 컵은 30개를 사기로 했어요. 못 오는 분은 금요일까지 저에게 알려 주세요.';
  await btn(page).click(); await btn(page).click();
  assert.equal(await page.locator('.n strong').innerText(), '0');
  await page.locator('.writer textarea').click(); await page.fill('.writer textarea', text);
  await page.evaluate(() => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => 460 }); visualViewport.dispatchEvent(new Event('resize')); });
  await page.waitForSelector('#app.writing'); await page.waitForTimeout(450);
  const [n, pane, area, next] = await boxes(page, ['.n strong', '#pane', '.writer textarea', '.dock .btn:last-child']);
  assert.equal(await page.locator('.n strong').innerText(), String([...text].length), '쓰는 대로 글자 수가 는다');
  assert.ok(n.y >= 0 && n.y + n.height <= pane.y + 1, `글자 수가 판 위에 보인다 ${Math.round(n.y + n.height)} ${Math.round(pane.y)}`);
  assert.ok(area.y >= pane.y && next.y + next.height <= 460, '글 칸과 단추가 자판 위에 있다');
  bad.push(...await shot(s, '쓰기-자판'));
  await page.locator('.btn.tool').click(); await page.waitForSelector('dialog[open]');
  await page.locator('dialog .btn').last().click(); await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.activeElement.value), text, '과제를 닫으면 쓰던 칸으로 돌아온다');
  return { s, bad };
};
scenes.빈칸을그자리에서고친다 = async () => {
  const s = await start({ done: 3 }), { page } = s;
  await btn(page).click(); await btn(page).click();
  for (const n of [0, 1]) await page.locator('.slot textarea').nth(n).fill('아무 말');
  await btn(page).click();
  const missing = await page.locator('.seen .no').count();
  assert.ok(missing > 0);
  const { task } = stepsOf(units, 'u13-04').at(-1);
  await page.locator('.slot textarea').nth(0).fill(task.gaps[0].models[0]);
  assert.ok(await page.locator('.seen .no').count() < missing, '고치면 빠졌다는 말이 바로 걷힌다');
  const bad = await shot(s, '빈칸고치기');
  for (const _ of task.check) { assert.equal(await page.locator('.model, .seen .ok').count(), 0, '물음을 보는 동안에는 모범 답이 없다'); await btn(page).click(); }
  await page.waitForSelector('.model');
  assert.equal(await page.locator('.model').count(), task.gaps.flatMap((g) => g.models).length, '마지막 걸음에서 빈칸마다 모범 답과 견준다');
  assert.ok(await page.locator('.seen .ok').count() > 0, '찾은 것은 마지막에 알린다');
  return { s, bad: [...bad, ...await shot(s, '빈칸견주기')] };
};
// 표의 수를 보라는 물음: 내 글에 아직 없는 수는 표에서 가늘고, 고쳐 쓰면 그 자리에서 굵어진다
scenes.표의수가글과이어진다 = async () => {
  const s = await start({ done: 11 }), { page } = s, thin = () => page.locator('.aid td[data-yet]').allInnerTexts();
  await btn(page).click(); await btn(page).click();
  await page.fill('.writer textarea', '주말 저녁 손님이 가장 많았다. 평일에는 오후 손님이 많았고 오전에는 손님이 적었다. 앞으로 저녁에 더 준비해야 한다.');
  await btn(page).click(); await btn(page).click();
  assert.deepEqual(await thin(), ['40', '65', '120', '180', '90', '210'], '글에 없는 수는 모두 가늘다');
  const bad = await shot(s, '빠진수');
  await page.locator('.draft .sheet').click();
  await page.fill('.writer textarea', '주말 저녁 손님이 210명으로 가장 많았다. 평일에는 오후 손님이 120명으로 많았고 오전에는 손님이 적었다. 앞으로 저녁에 더 준비해야 한다.');
  assert.deepEqual(await thin(), ['40', '65', '180', '90'], '고쳐 쓰면 바로 굵어진다. 꼭 들어갈 말이 아닌 수도 글에 쓰면 굵다');
  return { s, bad };
};
scenes.메뉴에서시험바꾸기 = async () => {
  const s = await start({ done: 4 }), { page } = s;
  await page.locator('.top .icon').last().click();
  const bad = await shot(s, '오늘메뉴');
  await page.locator('dialog button.row').first().click(); await at(page, 'plan');
  return { s, bad };
};
scenes.옮겨온기록 = async () => {
  // 공부를 옮겨 온 단원의 6일. 틀린 기록은 앞 기기에 있다고 시작하기 전에 알린다. 이 기기에서 한 다음 단원에는 알리지 않는다
  const s = await start({ done: 20, more: { moved: 'u13' } }), { page } = s;
  const told = async (x) => (await x.page.locator('.next p').last().innerText()).replace(/\u00a0/g, ' ');
  assert.equal(await page.locator('.next p').count(), 2); assert.match(await told(s), /전에 틀린 기록은/);
  const bad = await shot(s, '옮겨온기록'), later = await start({ done: 44, more: { moved: 'u13' } });
  assert.equal(await later.page.locator('.next p').count(), 2); assert.doesNotMatch(await told(later), /전에 틀린 기록은/);
  return { s, bad };
};
scenes.소리없는날 = async () => {
  const s = await start({ done: 6 }), { page } = s;
  s.state.audio = false;
  await btn(page).click(); await page.locator('.play').click(); await page.waitForSelector('.script');
  const bad = await shot(s, '소리없음');
  await btn(page).click();
  assert.ok(await page.locator('.study .script .who').count() > 1, '글로 볼 때도 누가 한 말인지 보인다');
  await answer(page, stepsOf(units, 'u13-07')[1], false);
  const { now } = await stored(page); assert.deepEqual([now.at, now.asked], [2, 0], '넘어가되, 소리가 안 난 문항은 세지 않는다');
  return { s, bad: [...bad, ...await shot(s, '소리없음-문제')] };
};
scenes.공부화면을못받음 = async () => {
  const s = await open({ now: NOW, stop: /\/(study-\w+\.js|units\/)/, record: { v: 1, plan: PLAN, done: doneTo(4) } }), { page } = s;
  await page.waitForSelector('[role=alert]');
  assert.equal(await view(page), 'today');
  const bad = await shot(s, '못받음');
  s.state.stop = null;
  await btn(page).click(); await page.waitForSelector('.cells');
  assert.equal(await big(page), '60', '다시 받으면 오늘이 그대로 있다');
  return { s, bad };
};
scenes.자판으로만 = async () => {
  const s = await start({ size: [1440, 900] }), { page } = s, steps = stepsOf(units, 'u13-01');
  await page.keyboard.press('Enter'); await page.waitForSelector('.study');
  for (const step of steps) {
    if (step.q.kind === 'type') { await page.keyboard.type(step.q.accept[0]); await page.keyboard.press('Enter'); } else await page.keyboard.press(String(step.q.answer + 1));
    await page.waitForSelector('.why'); await page.keyboard.press('Enter');
  }
  assert.equal(await view(page), 'today'); assert.equal(await big(page), '45');
  return { s, bad: await shot(s, '자판') };
};
// 오늘 화면은 공부하는 사람의 첫 화면이다. Esc를 눌러도 맨 처음 물음으로 돌아가지 않는다. 공부 중의 Esc는 닫기 단추와 같다
scenes.Esc로멈추기 = async () => {
  const s = await start({ done: 4 }), { page } = s;
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); assert.equal(await view(page), 'today');
  await btn(page).click(); await page.waitForSelector('.study');
  await page.keyboard.press('Escape'); await at(page, 'today');
  assert.equal((await stored(page)).now.id, 'u13-05', '하던 자리를 적어 둔다'); assert.equal(await page.locator('#toast').isVisible(), true, '적어 두었다고 알린다');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400); assert.equal(await view(page), 'today');
  // 메뉴에서 말을 바꾸면 메뉴의 글이 새로 그려진다. 초점은 고른 말에 남는다
  await page.locator('.top .icon').last().click(); await page.locator('dialog .lang').nth(2).click();
  assert.equal(await page.evaluate(() => document.activeElement.closest('dialog') && document.activeElement.lang), 'mn');
  return { s, bad: [] };
};
for (const [lang, size] of [['ko', [390, 844]], ['mn', [320, 568]], ['en', [1440, 900]]]) scenes[`두주를다끝냄-${lang}-${size[0]}`] = async () => {
  const s = await start({ lang, size, done: 47 }), { page } = s, after = clock(page, NOW);
  await through(page, 'u14-24');
  const bad = await shot(s, '끝', lang);
  assert.equal(await page.locator('.dock .btn').count(), 1, '먼저 이어 하고 싶은지만 묻는다');
  await btn(page).click();
  assert.ok(await sent(s, 'level_keep_going'));
  await after(100); await btn(page).click(); await page.waitForTimeout(300); // 두 번 두드렸다. 같은 자리에 새로 선 메일 단추를 누르지 않는다
  assert.deepEqual([new URL(page.url()).pathname, await page.locator('.dock .btn').count()], ['/level/', 2]);
  return { s, bad: [...bad, ...await shot(s, '끝-누름', lang)] };
};
// 다 끝낸 사람은 한동안 열지 않아 기록이 지워지기 가장 쉽다. 바로 앞에서 알렸어도 한 번 더 알린다
scenes.다끝낸뒤한번더알린다 = async () => {
  const s = await start({ done: 47, userAgent: UA.safari }), { page } = s, close = async () => { await page.waitForSelector('dialog[open]'); await page.locator('dialog .btn.quiet').last().click(); };
  await close(); await through(page, 'u14-24'); await close();
  await again(page); await page.waitForTimeout(1300); assert.equal(await page.isVisible('dialog'), false, '다시 열 때마다 묻지는 않는다');
  return { s, bad: [] };
};
scenes.처음오는사람 = async () => {
  const s = await open({ now: NOW }), { page } = s;
  await page.locator('.pick').nth(0).click();
  for (const [k, v] of [['listening', 58], ['writing', 22], ['reading', 52]]) await page.fill(`#p-${k}`, String(v));
  await btn(page).click(); assert.equal(await view(page), 'plan');
  const bad = await shot(s, '열린계획');
  await btn(page).click(); assert.equal(await view(page), 'today');
  bad.push(...await shot(s, '첫날'));
  await through(page, 'u13-01');
  assert.deepEqual(actions(s.requests).map((r) => r.행동).sort(), ['level_first_block', 'level_seat']);
  return { s, bad };
};
scenes.움직임 = async () => {
  const s = await start({ calm: false, done: 5 }), { page } = s;
  await through(page, 'u13-06');
  await page.waitForFunction(() => document.getAnimations().length === 0);
  assert.equal(await big(page), '45');
  return { s, bad: await shot(s, '움직인뒤') };
};

await run(scenes, { out: '.tmp/synk-level-study-qa', make: { fake: units } });
