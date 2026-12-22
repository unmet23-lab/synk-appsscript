// 8화 재생기를 실제 브라우저에서 눌러 본다(장 261220-LIFE-seoul-drama-ep6-8-play). 무대는 qa/stage.mjs이고 진짜 강의(world-lesson-s1e08.json)로 본다.
// 8화에서 새로 생긴 것: 가족 이야기를 볼지 묻기, 엄마에게 소리 내어 하는 말(판정 없음), 들은 말로 갈리는 인터뷰, 뜻이 없는 무대 인사, 이어져 있던 통화, 저장한 뒤의 내 객석과 보상과 되감기와 쿠키.
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrowser, flaws, hasLesson, lessonFile, noBrowser, openStage, walk } from './qa/stage.mjs';
import { WORDS } from './words.mjs';

const skip = (await noBrowser()) || (!hasLesson('s1e08') && 's1e08 강의가 아직 없다');
const opt = { skip, timeout: 420_000 };
const RIVET = { call: '언니', team: 'rivet', addr: '언니' }, NOCTIN = { call: '누나', team: 'noctin', addr: '형' };
const ko = WORDS.ko, en = WORDS.en, open = [];
const lesson = hasLesson('s1e08') ? lessonFile('s1e08').lesson : null;
const item = (id) => lesson.scenes.flatMap((s) => s.items ?? []).find((x) => x.id === id);
async function stageFor(options = {}) {
  const stage = await openStage({ ep: 's1e08', sound: 'none', orb: false, ...options, host: { door: 'idol', ownLine: 's1e05-a3-c2', joined: { memberColor: 'lime' }, application: RIVET, ...options.host } });
  open.push(stage);
  stage.found = new Set();
  stage.look_ = async () => { for (const f of await flaws(stage)) stage.found.add(`${(await stage.look()).tag} ${f}`); };
  return stage;
}
const go = (stage, options = {}) => walk(stage, { limit: 400000, until: (now) => now.gos.includes('road'), ...options, picks: [...(options.picks ?? []), 'family-see', 'pick-how', 'pick-first', 'pick-bow', 'take-ok'], each: async (now) => { await stage.look_(); return options.each?.(now); } });
async function clean(stage) {
  assert.deepEqual([...stage.found], [], '화면의 흠');
  assert.deepEqual(stage.errors, [], '콘솔 오류');
  assert.deepEqual(stage.missing, [], '없는 파일');
  assert.deepEqual(stage.outside, [], '바깥으로 나간 요청');
  await stage.close(); open.splice(open.indexOf(stage), 1);
}
after(async () => { for (const stage of open) await stage.close().catch(() => {}); await closeBrowser(); });
const flat = (list) => (list ?? []).join(' ').replace(/\s+/gu, ' ');
const tidy = (s) => s?.replace(/\u00a0/gu, ' ').replace(/\s+/gu, ' ').trim() ?? null;
const text = async (stage, at) => tidy(await stage.frame.evaluate((q) => document.querySelector(q)?.textContent ?? null, at));
const shown = async (stage, at) => (await stage.frame.evaluate((q) => [...document.querySelectorAll(q)].map((el) => el.textContent), at)).map(tidy);

describe('8화 재생기', { concurrency: 3 }, () => {
  for (const [size, door] of [[[390, 844], 'idol'], [[1440, 900], 'actor']]) {
    test(`8화 처음부터 쿠키까지(${size[0]}): ${door === 'idol' ? '아이돌 문의 리벳 팀' : '배우 문의 녹틴 팀'}`, opt, async () => {
      const stage = await (await stageFor({ size, host: door === 'idol' ? {} : { door, dream: door, application: NOCTIN } })).enter();
      const asked = [], views = [], meant = [];
      let aloud = null, reward = null, lit = null, cookie = null, time = null;
      await go(stage, { each: async (now) => {
        if (now.gos.includes('family-see')) asked.push([now.tag, await stage.frame.evaluate(() => [...document.querySelectorAll('.pick.family .choice')].map((b) => b.getAttribute('aria-pressed')))]);
        if (now.gos.includes('family-skip')) aloud = [await text(stage, '.aloud .cardline'), now.orb];
        if (now.view && views.at(-1) !== now.view && /Today/u.test(now.tag)) views.push(now.view);
        if (/Scene 7/u.test(now.tag)) meant.push([now.subs, await text(stage, '#subs .mean'), await text(stage, '#panel .mean')]);
        time ??= await text(stage, '.glass.call .time');
        if (now.view === 'reward') reward = await text(stage, '.reward');
        if (now.view === 'seats') lit = await stage.frame.evaluate(() => document.querySelector('.seats').getAttribute('aria-label'));
        if (now.gos.includes('road')) cookie = await shown(stage, '.glass .say [lang="ko"]');
      } });
      const { calls, state } = await stage.fake(), records = await stage.records();
      assert.deepEqual(calls.map((c) => c.name), ['open', ...Array(8).fill('sceneEnd'), 'finish'], '가족 이야기를 볼지, 엄마에게 말했는지, 어느 쪽으로 답했는지는 통로에 적지 않는다');
      assert.equal(state.done, true);
      const stageLines = door === 'idol' ? ['s1e08-i4', 's1e08-i5-c2', 's1e08-i6', 's1e08-i7'] : ['s1e08-a4', 's1e08-a7-c2', 's1e08-a5', 's1e08-a6'];
      const sent = ['s1e08-1', 's1e08-2', 's1e08-3', 's1e08-4', 's1e08-5', 's1e08-6', 's1e08-i1', 's1e08-i2', door === 'idol' ? 's1e08-i3' : 's1e08-a3', 's1e08-7', 's1e08-8', ...stageLines, 's1e08-9', 's1e08-1', 's1e08-t1', 's1e08-t2'];
      assert.deepEqual(stage.takes.map((x) => x.line), sent);
      assert.deepEqual(records.filter((r) => r.set).map((r) => r.set), [17]);
      assert.ok(!records.some((r) => /^s1e08-[56]/u.test(r.shown ?? '')), '발표의 어느 판을 말했는지는 학습 기록에 남지 않는다');
      // 가족 이야기는 들어올 때와 뒤 부분 앞에서 한 번씩 묻고, 두 번째에는 앞에서 고른 것이 골라져 있다
      assert.deepEqual(asked.map(([, pressed]) => pressed), [[null, null], ['true', 'false']]);
      assert.deepEqual(aloud, [item('s1e08-to-mom').text, null], '마이크 없이 소리 내어 말한다');
      assert.ok(!JSON.stringify([calls, records]).includes('엄마는 밥'), '엄마에게 한 말이 기록이나 요청에 실렸다');
      // 무대 위에는 뜻이 없고, 막이 내린 뒤 무대감독의 말부터 돌아온다
      const at = meant.findIndex(([subs]) => subs.includes('잘했어'));
      assert.ok(at > 0 && meant.slice(0, at).every(([, a, b]) => !a && !b), JSON.stringify(meant.slice(0, at).find(([, a, b]) => a || b)));
      assert.ok(meant[at][1], '뜻이 돌아온다');
      assert.equal(time, '47:00');
      // 저장한 뒤: 객석, 보상, 되감기, 쿠키
      assert.deepEqual(views, ['seats', 'reward', 'monitor', 'phone']);
      assert.match(lit, /^내 객석에 불이 \d+개 켜졌어요$/u);
      assert.match(reward, door === 'idol' ? /라임으로 켜졌어요/u : /주연\s*사라/u);
      assert.deepEqual(cookie, ['도착.']);
      assert.equal(await text(stage, '[data-go="road"]'), '내 일정으로', '8화를 마치면 돌아갈 화면의 이름을 부른다');
      await stage.click('road');
      await stage.page.waitForFunction(() => window.roads === 1);
      await clean(stage);
    });
  }

  test('가족 이야기를 넘어가면: 가족을 묻는 고르기가 없고, 가족 줄은 글로만 서며, 화는 그대로 끝까지 간다', opt, async () => {
    const stage = await (await stageFor({ lang: 'en', host: { scene: 3 } })).enter();
    const cards = [];
    await go(stage, { picks: ['family-pass'], each: async (now) => {
      assert.ok(!now.gos.includes('pick-how'), '어머니 물음을 묻지 않는다');
      if (now.gos.includes('next') && await text(stage, '.turn.self .cardline')) cards.push(await text(stage, '.turn.self .cardline'));
    } });
    const said = stage.takes.map((x) => x.line);
    for (const id of ['s1e08-5', 's1e08-8', 's1e08-9']) assert.ok(!said.includes(id), `${id}는 판정하지 않는다`);
    assert.ok(said.includes('s1e08-6') && said.includes('s1e08-7'), '가족을 말하지 않는 줄은 그대로 한다');
    for (const id of ['s1e08-8', 's1e08-to-mom', 's1e08-9']) assert.ok(cards.includes(item(id).text), `${id}는 글로 선다`);
    assert.ok(!said.includes('s1e08-t3'), '가족을 말하는 새 대사는 내지 않는다');
    assert.equal((await stage.fake()).state.done, true);
    await clean(stage);
  });

  test('보기로 한 학생도 가족 줄 하나를 말하지 않고 넘길 수 있고, 안 한 일로 세지 않는다', opt, async () => {
    const stage = await (await stageFor({ lang: 'en', host: { scene: 8 } })).enter();
    await go(stage, { until: (now) => now.orb && now.gos.includes('skip') });
    assert.equal(await text(stage, '[data-go="skip"]'), en.familyLine);
    await stage.click('skip');
    let left = null;
    await go(stage, { until: (now) => now.wrap, each: async (now) => { if (now.wrap) left = await text(stage, '.today'); } });
    assert.ok(!stage.takes.some((x) => x.line === 's1e08-9'));
    assert.ok(left?.includes('0 lines spoken out loud'), left);          // 여덟째 장면부터 연 판이라 이 줄이 하나뿐이다
    await clean(stage);
  });

  test('인터뷰 「혼자 해낸 거죠?」: 분명하지 않게 두 번 답하면 두 대답을 보이고 고르게 하고, 「혼자」로 가면 이름을 묻지 않는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 4 }, speaking: { hear: (id) => (id === 's1e08-i1' ? '네 저는 오늘 정말 열심히 했어요' : undefined) } })).enter();
    const heard = [];
    let asked = null;
    await go(stage, { picks: ['pick-alone', 'take-ok'], until: (now) => now.tag === 'EP.08 Scene 5' && now.gos.length > 0, each: async (now) => {
      heard.push(now.subs);
      if (now.gos.includes('pick-alone')) asked = [await text(stage, '.pick .lead'), await shown(stage, '.choice.line .ko')];
    } });
    const options = item('s1e08-i1').branch.options;
    assert.deepEqual(asked, [ko.branchAsk, options.map((o) => o.items[0].text)]);
    const all = heard.join(' ');
    assert.ok(all.includes('혼자 다 해낸 거 맞죠?'), '한 번 되묻는다');
    assert.ok(all.includes('기대할게요') && !all.includes('그 동기가 누구예요?'));
    assert.ok(!stage.takes.some((x) => x.line === 's1e08-i2'));
    await clean(stage);
  });

  test('5화에서 고른 대사가 없으면 무대에 오르기 전에 뜻과 함께 고르고 통로에 적는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 7, ownLine: null } })).enter();
    let first = null;
    await go(stage, { picks: ['pick-3'], until: () => stage.takes.length > 1, each: async (now) => { if (now.gos.includes('pick-3')) first ??= [now.tag, (await shown(stage, '.choice.line .mean')).length]; } });
    assert.deepEqual(first?.[1], 3, '뜻이 붙은 세 줄');
    assert.deepEqual(stage.takes.map((x) => x.line), ['s1e08-i4', 's1e08-i5-c3']);
    assert.deepEqual((await stage.fake()).calls.filter((c) => c.name === 'ownLine').map((c) => c.id), ['s1e05-a3-c3']);
    await clean(stage);
  });

  test('통화 화면에서 부분 카드가 서고, 쉬었다 다시 열면 뒤 부분이 그 자리에서 이어진다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 7 } })).enter();
    await go(stage, { until: (now) => now.gos.includes('go-on') });
    const now = await stage.look();
    assert.deepEqual([now.view, await shown(stage, '.part h2')], ['phone', [lesson.parts[0].title.ko]], '통화가 화면에 남아 있다');
    await stage.look_();
    await stage.click('rest');
    await stage.page.waitForFunction(() => window.roads === 1);
    await stage.enter();
    await stage.waitFor((x) => x.gos.includes('resume'), { what: '이어 하기' });
    assert.deepEqual(await shown(stage, '.part .why, .part .lead'), [lesson.parts[0].last.ko, lesson.parts[0].goal.ko]);
    await clean(stage);
  });

  test('저장하지 못하면 끝 화면에서 멈추고, 저장하지 않고 이어 보면 보상 없이 쿠키까지 간다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 9, answers: { finish: 'failed' } } })).enter();
    const views = [];
    await go(stage, { until: (now) => now.gos.includes('save-again') });
    assert.equal(await text(stage, '[data-go="go-unsaved"]'), ko.goUnsaved);
    await go(stage, { picks: ['go-unsaved'], each: async (now) => { if (now.view && views.at(-1) !== now.view) views.push(now.view); } });
    assert.deepEqual(views, ['seats', 'monitor', 'phone']);
    await clean(stage);
  });

  test('마이크를 거절하거나 말하기 통로가 없거나 소리를 하나도 받지 못해도 8화를 마친다', opt, async () => {
    const off = await (await stageFor({ speaking: null, host: { scene: 4 } })).enter();
    await go(off, { picks: ['skip'] });
    assert.deepEqual([(await off.fake()).state.done, off.takes.length], [true, 0]);
    await clean(off);
    const deaf = await (await stageFor({ size: [390, 667], mic: false, sound: 'broken', host: { scene: 7 } })).enter();
    await go(deaf, { picks: ['read-done', 'skip-line'] });
    assert.equal((await deaf.fake()).state.done, true);
    deaf.errors.length = 0;
    await clean(deaf);
  });
});
