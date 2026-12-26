// 눈을 감고 물소리만 따라가는 동안 소리가 끊기면 어떻게 되나. 이 PC의 크롬으로만 돈다: node --test 소리끊김.test.mjs
// 앞의 둘은 켜져 있다면서 시계가 서 있는 아이폰을 흉내 낸다. 재우라는 말을 듣고도 켜진 척하고, 한 번 더 재웠다 깨워야 다시 흐른다
import test from 'node:test';
import assert from 'node:assert/strict';
import { only, phone } from './화면.mjs';

/** 소리를 켜고 숨을 따라가 화면이 어두워진 데까지 간다 */
async function dark(page) {
  await page.touchscreen.tap(195, 700);
  await page.waitForFunction(() => __물.sound.ready && __물.sound.flowing, null, { timeout: 15000 });
  await page.evaluate(async () => { const w = __물; w.hold(); await w.sound.sea(); w.run(12, () => [0, 0]); w.s.step = 'whole'; w.s.at = 4.79; w.s.whole = 1; });
  // 제 숨으로 들이쉬고(2.1초) 내쉰다(2.6초). 0.5초씩 나누어 넘겨 소리 장치의 시계가 따라올 틈을 준다
  for (let i = 0; i < 60; i++) if (await page.evaluate((i) => { const w = __물; w.run(0.5, (t) => { const u = (t + i * 0.5) % 4.7; return [0, -0.17 * (u < 2.1 ? 0.5 - 0.5 * Math.cos(Math.PI * u / 2.1) : 0.5 + 0.5 * Math.cos(Math.PI * (u - 2.1) / 2.6))]; }); return w.s.shut > 6; }, i)) break;
  return page.evaluate(() => document.querySelector('.calm').dataset.dim);
}
/** 소리 장치의 시계를 세운다. 재웠다 깨우면 다시 간다 */
const freeze = (page) => page.evaluate(() => {
  const ac = __물.sound.ac, at = ac.currentTime; window.__재움 = 0; let stuck = true, slept = 0;
  Object.defineProperty(ac, 'state', { configurable: true, get: () => 'running' });
  Object.defineProperty(ac, 'currentTime', { configurable: true, get: () => (stuck ? at : at + (performance.now() - slept) / 1000) });
  ac.suspend = async () => { window.__재움++; }; ac.resume = async () => { if (window.__재움 > (window.__떠남 || 0) && stuck) { stuck = false; slept = performance.now(); } };
});

test('눈을 감은 동안 켜진 척하는 소리 장치의 시계가 서면, 1초쯤 뒤 다시 밝아져 글이 이끈다', only, async () => {
  await phone(async (page) => {
    assert.equal(await dark(page), 'on', '먼저 어두워져 있어야 한다');
    await freeze(page); for (let i = 0; i < 20; i++) { await page.evaluate(() => { __물.run(0.1); }); await page.waitForTimeout(100); }      // 화면의 시간과 진짜 시간을 함께 2초 흘린다
    const r = await page.evaluate(() => ({ dim: document.querySelector('.calm').dataset.dim, words: __물.words(), say: document.getElementById('say').textContent, light: __물.s.light }));
    assert.ok(r.dim !== 'on' && r.words > 0.5 && r.light > 0.9 && /들이쉬고|내쉬고/.test(r.say), JSON.stringify(r));
  });
});
test('다른 앱에 다녀온 뒤 소리 장치가 켜진 척만 하면 한 번 더 재웠다 깨운다', only, async () => {
  await phone(async (page) => {
    await dark(page); await freeze(page);
    const go = (hidden) => page.evaluate((hidden) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); if (hidden) window.__떠남 = window.__재움; }, hidden);
    await go(true); await page.waitForTimeout(200); await go(false);
    const back = await page.waitForFunction(() => window.__재움 > window.__떠남 && __물.sound.flowing, null, { timeout: 5000 }).then(() => true, () => false);
    assert.ok(back, `재운 횟수 ${await page.evaluate(() => window.__재움)}`);
  });
});
test('기기가 배터리를 아끼려고 화면 붙들기를 도로 거둬 가면, 숨을 권할 때 다시 붙든다', only, async () => {
  const got = await phone((page) => page.evaluate(async () => {
    const held = [], w = __물, rest = () => new Promise((k) => setTimeout(k, 60));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { const l = new EventTarget(); l.release = async () => l.dispatchEvent(new Event('release')); held.push(l); return l; } } });
    w.hold(); w.wake(); await rest(); const first = held.length; await held[0]?.release(); await rest(); w.invite(); await rest(); return `${first}, ${held.length}`;
  }));
  assert.equal(got, '1, 2');
});
