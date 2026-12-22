// node experiences/synk-level/qa/study.mjs [장면 이름,…]
// 4급 과정의 오늘 화면과 15분 공부를 시험용 단원(fixture.mjs)으로 끝까지 눌러 본다. 소리는 이 자리에서 지은 가짜 소리다.
// 캡처와 결과는 .tmp/synk-level-study-qa/에 남긴다. 늘 보는 것은 qa/kit.mjs의 look과 같다.
import assert from 'node:assert/strict';
import { fakeUnit } from '../fixture.mjs';
import { stepsOf } from '../lib/steps.mjs';
import { actions, open, run, shot, stored, view } from './kit.mjs';
import { NOW, PLAN, at, big, btn, giveSound, walker } from './walk.mjs';

const units = giveSound([fakeUnit('u13'), fakeUnit('u14')]), { doneTo, start, answer, through } = walker(units);
/** 누른 뒤 차례로 보내는 행동을 기다린다 */
const sent = async (s, name) => { for (let i = 0; i < 40; i += 1) { if (actions(s.requests).some((r) => r.행동 === name)) return true; await s.page.waitForTimeout(50); } return false; };

const scenes = {};
// 크기와 말마다: 오늘 → 하루 네 공부의 모든 화면 → 다 한 오늘
const SIZES = { ko: [[320, 568], [375, 667], [390, 844], [1024, 768], [1280, 680], [1440, 900], [1920, 1080]], en: [[390, 844], [1440, 900]], mn: [[320, 568], [390, 844], [1440, 900]] };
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
  await through(page, id, { each: async (step, i, when) => { const at = `${name}-${step.kind}-${when}`; if (!seen.has(at)) { seen.add(at); bad.push(...await shot(s, at, lang)); } } });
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
        if (step.kind === 'fix') { seen = true; await peek(s.page.locator('.probe .link'), step.task.table ? '표' : '과제'); }
        if (step.kind === 'ask' && when === '뒤' && (step.sound || size[0] < 1000)) { seen = true; await peek(s.page.locator('.why .link').last(), step.sound ? '대본' : '글', step.q.proof); }
      } });
      assert.ok(seen || (id === 'u13-03' && size[0] >= 1000), id);
    }
  }
  return { s, bad };
};
scenes.틀린것이먼저 = async () => {
  const s = await start(), { page } = s, wrong = new Set([0, 5, 9]);
  const first = stepsOf(units, 'u13-01');
  await through(page, 'u13-01', { wrong: (i) => wrong.has(i) });
  const ids = [...wrong].map((i) => first[i].q.id), kept = await stored(page);
  assert.deepEqual(kept.missed.u13.sort(), ids.sort());
  assert.match(await page.locator('.just').innerText(), /21/);
  for (const id of ['u13-02', 'u13-03', 'u13-04']) await through(page, id);
  // 다음 날 처음 되살리기에는 틀린 셋이 들어 있다
  const next = stepsOf(units, 'u13-05', { missed: ids }).map((x) => x.q.id);
  for (const id of ids) assert.ok(next.includes(id), id);
  return { s, bad: [] };
};
scenes.하던데서이어 = async () => {
  const s = await start({ done: 1 }), { page } = s;
  await btn(page).click();
  for (let i = 0; i < 4; i += 1) await btn(page).click(); // 장면 셋과 카드 하나를 지난다
  const where = await page.locator('.of').innerText(), word = await page.locator('.q.word h1').innerText();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await view(page), 'today', '다시 열면 오늘부터 보인다');
  await btn(page).click();
  assert.deepEqual([await page.locator('.of').innerText(), await page.locator('.q.word h1').innerText()], [where, word]);
  await page.locator('.steps .icon').click(); await at(page, 'today');
  assert.equal(await page.isVisible('#toast'), true);
  return { s, bad: await shot(s, '이어서') };
};
scenes.쓰던글이남는다 = async () => {
  const s = await start({ done: 7 }), { page } = s;
  await btn(page).click(); await btn(page).click();
  await page.fill('.writer textarea', '토요일 오전 열 시에 학생회관 앞에서 모여요. 컵은 30개를 사기로 했습니다. 못 오는 분은 금요일까지 저에게 알려 주세요.');
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: 'networkidle' }); await btn(page).click();
  assert.match(await page.locator('.writer textarea').inputValue(), /30개/);
  await btn(page).click();
  const bad = await shot(s, '고치기');
  assert.equal(await page.locator('.seen .no').count(), 1, '말투가 다른 문장 하나를 찾는다');
  // 물음을 넘겨도 쓰던 글은 그 자리에 있다
  const paper = page.locator('.draft .sheet'), [first, own] = [await page.locator('.probe h2').innerText(), await paper.textContent()];
  assert.match(own, /30개/); assert.ok(await paper.locator('[data-proof]').count(), '물음이 보라는 곳이 진하게 선다');
  await btn(page).click();
  assert.notEqual(await page.locator('.probe h2').innerText(), first); assert.equal(await paper.textContent(), own);
  await paper.click({ position: { x: 60, y: 30 } });
  assert.equal(await page.evaluate(() => document.activeElement.value), own, '글을 누르면 그 자리에서 고친다');
  bad.push(...await shot(s, '고치는중'));
  await page.fill('.writer textarea', '토요일에 학생회관 앞에서 모여요. 컵을 사기로 했어요. 못 오는 분은 금요일까지 저에게 꼭 말해 주시면 고맙겠어요. 잘 부탁해요.');
  assert.equal(await page.locator('.seen .no').count(), 2, '개수와 시간이 안 보인다고 말한다');
  return { s, bad: [...bad, ...await shot(s, '고치기-빠짐')] };
};
scenes.빈칸을그자리에서고친다 = async () => {
  const s = await start({ done: 3 }), { page } = s;
  await btn(page).click(); await btn(page).click();
  for (const n of [0, 1]) await page.locator('.slot textarea').nth(n).fill('아무 말');
  await btn(page).click();
  const missing = await page.locator('.seen .no').count();
  assert.ok(missing > 0);
  const gap = stepsOf(units, 'u13-04').at(-1).task.gaps[0];
  await page.locator('.slot textarea').nth(0).fill(gap.models[0]);
  assert.ok(await page.locator('.seen .no').count() < missing, '고치면 바로 찾았다고 말한다');
  return { s, bad: await shot(s, '빈칸고치기') };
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
  assert.equal(await page.locator('.next p').count(), 3);
  const bad = await shot(s, '옮겨온기록'), later = await start({ done: 44, more: { moved: 'u13' } });
  assert.equal(await later.page.locator('.next p').count(), 2);
  return { s, bad };
};
scenes.소리없는날 = async () => {
  const s = await start({ done: 6 }), { page } = s;
  s.state.audio = false;
  await btn(page).click(); await page.locator('.play').click(); await page.waitForSelector('.script');
  const bad = await shot(s, '소리없음');
  await btn(page).click();
  await answer(page, stepsOf(units, 'u13-07')[1], false);
  assert.equal((await stored(page)).now?.asked ?? 0, 0, '소리가 안 난 문항은 세지 않는다');
  assert.equal(Object.keys((await stored(page)).missed).length, 0);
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
scenes.두주를다끝냄 = async () => {
  const s = await start({ done: 47 }), { page } = s;
  await through(page, 'u14-24');
  const bad = await shot(s, '끝');
  await btn(page).click();
  assert.ok(await sent(s, 'level_keep_going'));
  return { s, bad: [...bad, ...await shot(s, '끝-누름')] };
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
