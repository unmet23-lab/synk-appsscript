// 7화 재생기를 실제 브라우저에서 눌러 본다(장 261220-LIFE-seoul-drama-ep6-8-play). 무대는 qa/stage.mjs이고 진짜 강의(world-lesson-s1e07.json)로 본다.
// 7화에서 새로 생긴 것: 1화 소리 다시 듣기, 글로 보내는 말과 엄마에게 쓰는 문자(넘어가기), 종이와 고친 줄, 다섯 번 세는 막대, 자막을 띄우지 않는 하린의 줄, 갈래 셋 고르기.
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrowser, flaws, hasLesson, lessonFile, noBrowser, openStage, walk } from './qa/stage.mjs';
import { WORDS } from './words.mjs';

const skip = (await noBrowser()) || (!hasLesson('s1e07') && 's1e07 강의가 아직 없다');
const opt = { skip, timeout: 420_000 };
const RIVET = { call: '언니', team: 'rivet', addr: '언니' }, NOCTIN = { call: '누나', team: 'noctin', addr: '형' };
const ko = WORDS.ko, open = [];
const lesson = hasLesson('s1e07') ? lessonFile('s1e07').lesson : null;
const item = (id) => lesson.scenes.flatMap((s) => s.items ?? []).find((x) => x.id === id);
async function stageFor(options = {}) {
  const stage = await openStage({ ep: 's1e07', sound: 'none', orb: false, ...options, host: { door: 'idol', ownLine: 's1e05-a3-c2', application: RIVET, ...options.host } });
  open.push(stage);
  stage.found = new Set();
  stage.look_ = async () => { for (const f of await flaws(stage)) stage.found.add(`${(await stage.look()).tag} ${f}`); };
  return stage;
}
const go = (stage, options = {}) => walk(stage, { limit: 360000, ...options, picks: options.picks ?? ['pick-mom'], each: async (now) => { await stage.look_(); return options.each?.(now); } });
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

describe('7화 재생기', { concurrency: 3 }, () => {
  for (const [size, door, pick] of [[[390, 844], 'idol', 'pick-class'], [[1440, 900], 'actor', 'pick-mom']]) {
    test(`7화 처음부터 끝까지(${size[0]}): ${door === 'idol' ? '아이돌 문의 리벳 팀' : '배우 문의 녹틴 팀'}`, opt, async () => {
      const stage = await (await stageFor({ size, host: door === 'idol' ? {} : { door, dream: door, application: NOCTIN } })).enter();
      const asks = [], mine = [];
      let status = null;
      await go(stage, { picks: [pick], each: async (now) => {
        if (now.gos.includes('pick-mom')) asks.push(await shown(stage, '.pick .choice .ko, .pick .choice'));
        if (now.gos.includes('send')) mine.push([await text(stage, '.typed .cardline'), now.gos.includes('send-skip'), (await shown(stage, '.glass .say')).length > 0]);
        if (await text(stage, '.sent')) status = await text(stage, '.sent [lang="ko"]') ?? await text(stage, '.sent');
      } });
      const { calls, state } = await stage.fake(), records = await stage.records(), seen = await stage.seen();
      // 방에 오간 글은 적지 않는다. 통로가 부르는 것은 열기, 장면 마침, 화 마침뿐이다
      assert.deepEqual(calls.map((c) => c.name), ['open', ...Array(7).fill('sceneEnd'), 'finish']);
      assert.equal(await text(stage, '[data-go="road"]'), door === 'idol' ? '그룹 활동 일정으로' : '촬영 일정으로');
      assert.equal(state.done, true);
      const sent = ['s1e07-i1', 's1e07-i2', 's1e07-a3', 's1e07-a4', 's1e07-a5-c2', 's1e07-2', 's1e07-3', 's1e07-4', 's1e07-5', 's1e07-6', 's1e07-7', 's1e07-8', 's1e07-2', 's1e07-t1', 's1e07-t2'];
      assert.deepEqual(stage.takes.map((t) => t.line), sent);
      assert.deepEqual(records.filter((r) => r.shown).map((r) => r.shown), sent);
      assert.deepEqual(records.filter((r) => r.set).map((r) => r.set), [15]);
      // 글로 보낸 셋: 엄마에게 쓰는 문자만 넘어갈 수 있고, 저마다 앞선 말 아래에 이어진다. 어디에도 싣지 않는다
      const mom = item('s1e07-text-mom').byDream[door].text;
      assert.deepEqual(mine.map(([line, canSkip, after_]) => [line, canSkip, after_]), [[item('s1e07-text-late').text, false, true], [item('s1e07-text-ate').text, false, true], [mom, true, true]]);
      assert.ok(status?.startsWith(item('s1e07-text-mom').status.text), status);
      assert.ok(!JSON.stringify([calls, records, stage.takes]).includes('합격자는 나야'), '엄마에게 쓴 문자가 기록이나 요청에 실렸다');
      assert.equal(asks[0].length, 3, '갈래 셋');
      assert.ok(flat(seen['#subs .ko']).replace(/\s/gu, '').includes('태오야,저학생아침도못먹은얼굴이다.'), '1화 이모의 말이 글로 남는다');
      await clean(stage);
    });
  }

  test('다시 듣기: 누르기 전에는 글이 없고, 누르면 1화의 그 소리가 글과 함께 나며, 끝나면 다음으로와 다시 듣기가 선다', opt, async () => {
    const stage = await (await stageFor({ sound: 'all', host: { scene: 7 } })).enter();
    const asked = [];
    stage.page.on('request', (r) => { if (/ep07-imo-ep01\.mp3/u.test(r.url())) asked.push(r.url()); });
    const first = async () => { const now = await stage.look(); return now.gos.includes('again-play') ? now : null; };
    await go(stage, { until: (now) => now.gos.includes('again-play') });
    const before = await first();
    assert.deepEqual([before.gos, before.subs], [['again-play'], ''], '아직 아무 말도 보이지 않는다');
    assert.equal(await text(stage, '[data-go="again-play"]'), ko.againPlay);
    await stage.click('again-play');
    await stage.waitFor((now) => now.subs.includes('태오야'), { what: '소리와 함께 나온 글' });
    const after_ = await stage.waitFor((now) => now.gos.includes('next') && now.gos.includes('again-play'), { what: '소리가 끝난 뒤의 두 단추' });
    assert.ok(after_.subs.includes('태오야'), '소리가 끝나도 글이 남는다');
    assert.equal(await text(stage, '[data-go="again-play"]'), ko.againMore);
    await stage.click('again-play');
    await stage.waitFor((now) => !now.gos.includes('next'), { what: '같은 자리에서 한 번 더' });
    await stage.waitFor((now) => now.gos.includes('next'), { what: '한 번 더 들은 뒤' });
    assert.ok(asked.length >= 1);
    await clean(stage);
  });

  test('다시 듣기의 소리를 받지 못하면 글과 다시 받기와 다음으로가 함께 서고, 다시 받으면 들린다', opt, async () => {
    const file = 'ep07-imo-ep01.mp3', patch = (value) => JSON.parse(JSON.stringify(value, (key, v) => ((key === 'audio' || key === 'modelAudio') && v !== `media/${file}` ? null : v)));
    const stage = await (await stageFor({ sound: undefined, patch, miss: { [file]: 1 }, host: { scene: 7 } })).enter();
    await go(stage, { until: (now) => now.gos.includes('again-play') });
    await stage.click('again-play');
    const now = await stage.waitFor((x) => x.gos.includes('next'), { what: '받지 못한 자리' });
    assert.ok(now.subs.includes('태오야') && now.gos.includes('again-play'));
    assert.equal(await text(stage, '[data-go="again-play"]'), ko.againGet);
    await stage.look_();
    await stage.click('again-play');
    await stage.waitFor((x) => !x.gos.includes('next'), { what: '다시 받아 트는 중' });
    await stage.waitFor((x) => x.gos.includes('next'), { what: '들은 뒤' });
    assert.equal(await text(stage, '[data-go="again-play"]'), ko.againMore);
    stage.errors.length = 0;                          // 일부러 막은 소리의 기록이다
    await clean(stage);
  });

  test('엄마에게 쓰는 문자를 이야기에 맡겨도 막히지 않고, 문자는 이야기대로 나가며, 안 한 일로 세지 않는다', opt, async () => {
    const stage = await (await stageFor({ lang: 'mn', host: { scene: 7 } })).enter();
    await go(stage, { until: (now) => now.gos.includes('send-skip') });
    assert.deepEqual(await shown(stage, '.glass .say .ko, .glass .say [lang="ko"]').then((x) => x.slice(0, 1)), [item('note-mom').messages[0].text]);
    await stage.click('send-skip');
    let left = null, status = null;
    await go(stage, { each: async (now) => { status = await text(stage, '.sent [lang="ko"]') ?? status; if (now.wrap) left = await text(stage, '.today'); } });
    assert.equal((await stage.fake()).state.done, true);
    assert.ok(left && !left.includes(WORDS.mn.sendSkip));
    assert.ok(status, '누르지 않아도 8화에서 읽음 표시가 바뀔 문자는 나가 있다');
    await clean(stage);
  });

  test('자막을 띄우지 않는 하린의 줄: 소리만 나고, 「대사 보기」를 누르면 글이 나오며 누를 때까지 기다린다', opt, async () => {
    const keep = 'ep07-harin-02.mp3', patch = (value) => JSON.parse(JSON.stringify(value, (key, v) => ((key === 'audio' || key === 'modelAudio') && v !== `media/${keep}` ? null : v)));
    const stage = await (await stageFor({ sound: undefined, patch, host: { scene: 6 } })).enter();
    await go(stage, { until: (now) => now.gos.includes('quiet-open') });
    assert.equal((await stage.look()).subs, '', '글 없이 듣는다');
    await stage.click('quiet-open');
    const now = await stage.waitFor((x) => x.gos.includes('next'), { what: '대사 보기' });
    assert.ok(now.subs.includes('바보야'));
    await new Promise((res) => { setTimeout(res, 3500); });
    assert.ok((await stage.look()).subs.includes('바보야'), '글을 연 뒤에는 저절로 넘어가지 않는다');
    await clean(stage);
  });

  test('종이와 셈: 고친 줄이 그은 줄과 함께 보이고, 화면 언어를 바꾸면 무슨 종이인지도 그 언어로 바뀌며, 셈은 다섯까지 차고 장면이 바뀌면 걷힌다', opt, async () => {
    const stage = await (await stageFor({ lang: 'en', host: { scene: 2 } })).enter();
    let paper = null, count = null;
    await go(stage, { until: (now) => now.tag === 'EP.07 Scene 4' && now.gos.length > 0, each: async () => {
      if (!paper && await text(stage, '.paper .row-line.revised')) {
        const struck = await stage.frame.evaluate(() => getComputedStyle(document.querySelector('.paper .row-line.struck del')).textDecorationLine), en = await shown(stage, '.paper .gloss'), label = await text(stage, '.paper .head');
        await stage.frame.locator('#langBtn').click();
        paper = [struck, en, label, await text(stage, '.paper .head')];
        await stage.frame.locator('#langBtn').click();
      }
      const on = (await shown(stage, '.tally i.on')).length; if (on) count = Math.max(count ?? 0, on);
    } });
    assert.equal(paper[0], 'line-through');
    assert.ok(paper[1].length >= 3 && paper[1].every((x) => !/[가-힣]/u.test(x)));
    assert.deepEqual(paper.slice(2), [item('new-schedule').label.en, item('new-schedule').label.ko]);
    assert.equal(count, 5);
    assert.equal((await shown(stage, '.tally')).length, 0, '장면이 바뀌면 걷힌다');
    await clean(stage);
  });

  test('5화에서 고른 대사가 없으면 셋 가운데 고르고 통로에 적는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 3, ownLine: null } })).enter();
    await go(stage, { picks: ['pick-3'], until: () => stage.takes.length > 0 });
    assert.equal(stage.takes[0].line, 's1e07-a5-c3');
    assert.deepEqual((await stage.fake()).calls.filter((c) => c.name === 'ownLine').map((c) => c.id), ['s1e05-a3-c3']);
    await clean(stage);
  });

  test('부분 카드 「바보야」에서 쉬면 내 길로 돌아가고, 다시 열면 첫 화면이 그 부분의 이야기를 말한다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 5 } })).enter();
    await go(stage, { until: (now) => now.gos.includes('go-on') });
    assert.deepEqual(await shown(stage, '.part h2'), [lesson.parts[0].title.ko]);
    await stage.click('rest');
    await stage.page.waitForFunction(() => window.roads === 1);
    await stage.enter();
    await stage.waitFor((now) => now.gos.includes('resume'), { what: '이어 하기' });
    assert.deepEqual(await shown(stage, '.part .why, .part .lead'), [lesson.parts[0].last.ko, lesson.parts[0].goal.ko]);
    await clean(stage);
  });

  test('마이크를 거절하거나 말하기 통로가 없거나 소리를 하나도 받지 못해도 7화를 마친다', opt, async () => {
    const off = await (await stageFor({ speaking: null, host: { scene: 4 } })).enter();
    await go(off, { picks: ['skip', 'pick-meal'] });
    assert.deepEqual([(await off.fake()).state.done, off.takes.length], [true, 0]);
    await clean(off);
    const deaf = await (await stageFor({ size: [390, 667], mic: false, sound: 'broken', host: { scene: 6 } })).enter();
    await go(deaf, { picks: ['pick-meal', 'read-done', 'skip-line'] });
    assert.equal((await deaf.fake()).state.done, true);
    deaf.errors.length = 0;
    await clean(deaf);
  });
});
