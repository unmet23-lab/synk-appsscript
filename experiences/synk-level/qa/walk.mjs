// 15분 공부를 사람처럼 눌러 지나가는 손. 가짜 단원으로 도는 qa/study.mjs와 진짜 원고로 도는 qa/course.mjs가 함께 쓴다.
import assert from 'node:assert/strict';
import { stepsOf } from '../lib/steps.mjs';
import { open, view } from './kit.mjs';

/** 말하기 과제마다 학생이 적을 만한 짧은 답. 화면을 사람에게 보일 때 물음과 맞아야 한다 */
const SAID = {
  'u13-08': ['네, 월요일에 서른 개, 금요일에 스무 개 만들어요.', '아니요, 두 주만 해 봐요.', '네, 카운터를 부탁드려요.', '창가에서 받아요.', '오늘 저녁에 단체방에 올려요.'],
  'u13-20': ['네, 모두 팔았습니다.', '아침에 일할 사람이 적었습니다.', '다음 회의에서 정하겠습니다.', '금요일 네 시에 3층에서 합니다.', '네, 오늘 보내 드리겠습니다.'],
  'u14-08': ['학생 삼백 명이 응답했어요.', '샌드위치를 제일 먹고 싶어 해요.', '아니요, 저녁에는 음료가 좋아요.', '학생 이십오 퍼센트가 디저트를 골랐어요.', '삼백 명에게 물었다고 써 주세요.'],
  'u14-20': ['학년마다 일흔다섯 명씩 물었습니다.', '아침은 샌드위치, 저녁은 음료가 일 위입니다.', '빼지 않는 게 좋습니다.', '아침보다 적게 주문하면 됩니다.', '다음에는 기숙사 앞에서도 묻겠습니다.'],
};
export const PLAN = { round: 111, start: '2027-01-18', blocks: 4, at: 1 }, NOW = '2027-01-18T09:00:00+09:00';
export const at = (page, name) => page.waitForSelector(`#app[data-view=${name}]`);
export const btn = (page) => page.locator('.dock .btn:not(.quiet)').last();
export const kind = (page) => page.evaluate(() => document.querySelector('.study')?.dataset.kind ?? null);
export const big = (page) => page.locator('.big strong').innerText();

/** 모든 소리를 묶음에 이미 있는 확인용 소리 하나로 바꾼다. 줄마다 토막만 다르다 */
export function giveSound(units) {
  const url = './audio/hello.mp3', sound = (n) => ({ url, cues: Array.from({ length: n }, (_, i) => [(i % 7) * 0.12, (i % 7) * 0.12 + 0.1]) });
  for (const u of units) {
    for (const item of u.items) item.sound = sound(2);
    for (const d of u.days) {
      for (const scene of d.scenes ?? []) scene.sound = sound(scene.lines.length);
      if (d.take?.kind === 'listen') d.take.sound = sound(d.take.lines.length);
      if (d.make.kind === 'speak') d.make.sound = sound(d.make.turns.length * 3);
      for (const q of d.listen ?? []) q.sound = { url };
    }
  }
  return units;
}

export function walker(units) {
  const doneTo = (n) => units.flatMap((u) => Array.from({ length: 24 }, (_, i) => `${u.unit}-${String(i + 1).padStart(2, '0')}`)).slice(0, n);
  /** 오늘 화면에서 시작한다. 아직 하나도 안 했으면 고른 시험 화면이 먼저 나오니 한 번 누른다 */
  async function start(o = {}) {
    const s = await open({ now: NOW, record: { v: 1, plan: PLAN, done: doneTo(o.done ?? 0), ...o.more }, ...o });
    if (await view(s.page) === 'plan') { await btn(s.page).click(); await at(s.page, 'today'); }
    return s;
  }
  /** 지금 물음에 답한다. ok가 거짓이면 틀리게 */
  async function answer(page, step, ok = true) {
    const { q } = step;
    if (q.kind === 'type') { await page.fill('.fill', ok ? q.accept[0] : '아무 말'); await page.keyboard.press('Enter'); } else await page.locator('.study .choice').nth(ok ? q.answer : (q.answer + 1) % 4).click();
    await page.waitForSelector('.why');
  }
  /** 공부 하나를 끝까지. each는 화면마다, 답하거나 쓴 뒤에 한 번 더 부른다 */
  async function through(page, id, { wrong = () => false, each = async () => {}, missed = [] } = {}) {
    const steps = stepsOf(units, id, { missed });
    await page.locator('.dock .btn').last().click(); await page.waitForSelector('.study'); // 다 한 날과 일요일에는 흰 단추다
    for (const [i, step] of steps.entries()) {
      assert.equal(await kind(page), step.kind, `${id} ${i + 1}째`);
      await each(step, i, '앞');
      if (step.kind === 'ask') { await answer(page, step, !wrong(i)); await each(step, i, '뒤'); }
      if (step.kind === 'hear') for (let k = 0; k < 2; k += 1) { const was = await page.locator('.study .fine').innerText(); await page.locator('.play').click(); await page.waitForFunction((n) => { const play = document.querySelector('.play'), left = document.querySelector('.study .fine'); return play && left && !play.dataset.on && left.textContent !== n; }, was); }
      if (step.kind === 'write') {
        if (step.task.kind === 'gap') for (const [n, gap] of step.task.gaps.entries()) await page.locator('.slot textarea').nth(n).fill(gap.models[0]);
        else await page.fill('.writer textarea', step.task.models[0]);
        await each(step, i, '뒤');
      }
      if (step.kind === 'talk') { await page.fill('.writer textarea', SAID[id]?.[step.n] ?? '네, 제가 사 올게요.'); for (const when of ['뒤', '둘째']) { await btn(page).click(); await page.waitForSelector('.study .turns'); await each(step, i, when); } } // 모범 답 둘이 하나씩 선다
      if (step.kind === 'fix') { // 스스로 확인할 물음을 끝까지 넘긴다. 그다음에 모범 답과 견주는 걸음이 하나 더 있다
        const turns = step.task.check.length + 1;
        for (let c = 2; c <= turns; c += 1) { await btn(page).click(); await each(step, i, c < turns ? `${c}째` : '뒤'); }
      }
      await btn(page).click();
    }
    await at(page, 'today');
  }
  return { doneTo, start, answer, through };
}
