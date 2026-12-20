// 6화 재생기를 실제 브라우저에서 눌러 본다(장 261220-LIFE-seoul-drama-ep6-8-play). 무대는 qa/stage.mjs이고 진짜 강의(world-lesson-s1e06.json)로 본다.
// 6화에서 새로 생긴 것: 이미 들어와 있는 방, 부분 카드 「촬영하는 날」, 5화에서 고친 대사 다시 부르기, 그림으로 고르는 빈 줄, 카드 없이 말하기, 고른 말투의 갈래,
// 감독의 한 번 더(보내지 않는 녹음)와 두 녹음 고르기, 모니터로 장면 다시 보기, 공고의 낱말 뜻, 단톡방의 날짜 줄.
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrowser, flaws, hasLesson, lessonFile, noBrowser, openStage, walk } from './qa/stage.mjs';
import { WORDS } from './words.mjs';
import { dramaLines, readEpisodes } from '../../../../tools/build-world-speaking-talk.mjs';

const skip = (await noBrowser()) || (!hasLesson('s1e06') && 's1e06 강의가 아직 없다');
const opt = { skip, timeout: 420_000 };
const bank = new Map(dramaLines(await readEpisodes()).map((line) => [line.id, line]));
const RIVET = { call: '언니', team: 'rivet', addr: '언니' }, NOCTIN = { call: '누나', team: 'noctin', addr: '형' };
const ko = WORDS.ko, open = [];
async function stageFor(options = {}) {
  const stage = await openStage({ ep: 's1e06', sound: 'none', orb: false, ...options, host: { door: 'idol', ownLine: 's1e05-a3-c2', application: RIVET, ...options.host } });
  open.push(stage);
  stage.found = new Set();
  stage.look_ = async () => { for (const f of await flaws(stage)) stage.found.add(`${(await stage.look()).tag} ${f}`); };
  return stage;
}
const go = (stage, options = {}) => walk(stage, { limit: 360000, ...options, picks: ['take-ok', ...(options.picks ?? [])], each: async (now) => { await stage.look_(); return options.each?.(now); } });
async function clean(stage) {
  assert.deepEqual([...stage.found], [], '화면의 흠');
  assert.deepEqual(stage.errors, [], '콘솔 오류');
  assert.deepEqual(stage.missing, [], '없는 파일');
  assert.deepEqual(stage.outside, [], '바깥으로 나간 요청');
  await stage.close(); open.splice(open.indexOf(stage), 1);
}
after(async () => { for (const stage of open) await stage.close().catch(() => {}); await closeBrowser(); });
const sentencesOf = (line) => line.split(/(?<=[.!?])\s/u);
const flat = (list) => (list ?? []).join(' ').replace(/\s+/gu, ' ');
const names = (calls) => calls.map((c) => c.name);
// 줄바꿈 자리를 지키는 붙임 빈칸은 여느 빈칸으로 본다
const text = (stage, at) => stage.frame.evaluate((q) => document.querySelector(q)?.textContent.replace(/\u00a0/gu, ' ').trim() ?? null, at);
const shown = (stage, at) => stage.frame.evaluate((q) => [...document.querySelectorAll(q)].map((el) => el.textContent.replace(/\u00a0/gu, ' ').trim()), at);
const count = (file) => file.lesson.scenes.flatMap((s) => s.items ?? []).filter((x) => x.type === 'student').length;

describe('6화 재생기', { concurrency: 3 }, () => {
  for (const [size, how] of [[[390, 844], 'ban'], [[1440, 900], 'jon']]) {
    test(`6화 처음부터 끝까지(${size[0]}): ${how === 'ban' ? '아이돌 문의 리벳 팀, 반말' : '배우 문의 녹틴 팀, 존댓말'}`, opt, async () => {
      const banmal = how === 'ban', stage = await (await stageFor({ size, host: banmal ? {} : { door: 'actor', dream: 'actor', application: NOCTIN } })).enter();
      const monitor = [];
      let part = null;
      await go(stage, { picks: [`pick-${how}`, 'pick-again', 'pick-2'], each: async (now) => {
        if (now.view === 'monitor') monitor.push(await text(stage, '#subs .ko, #subs .told') ?? '');
        if (now.gos.includes('go-on')) part = [await shown(stage, '.part h2'), await shown(stage, '.part .why, .part .lead')];
      } });
      const { calls, state } = await stage.fake(), seen = await stage.seen(), records = await stage.records(), file = lessonFile('s1e06').lesson;
      // 방 초대나 합격은 다시 부르지 않고, 방에서 나눈 말만 4장면 앞에 적는다
      assert.deepEqual(names(calls), ['open', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'roomDone', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'finish']);
      assert.deepEqual(calls.filter((c) => c.name === 'sceneEnd').map((c) => [c.scene, c.said]), [[1, 2], [2, 3], [3, 0], [4, 2], [5, 1], [6, 4], [7, 4]]);
      assert.equal(state.done, true);
      const cell = banmal ? 'idol.eonni.rivet' : 'actor.hyeong.noctin', yo = banmal ? '' : '-yo';
      assert.deepEqual(calls.find((c) => c.name === 'roomDone').model, Object.fromEntries(['s1e06-10', 's1e06-11'].map((id) => [id, bank.get(`${id}:${cell}`).line])));
      const sent = ['s1e06-8', `s1e06-9:${cell}`, 's1e06-5', 's1e06-6', 's1e06-7', `s1e06-10:${cell}`, `s1e06-11:${cell}`, `s1e06-12:${cell}`,
        's1e06-a1', 's1e06-a2-c2', 's1e06-a3-c2', 's1e06-a4', `s1e06-a5${yo}-c2`, `s1e06-a6${yo}-c2`, `s1e06-a7${yo}`, `s1e06-a8${yo}`, `s1e06-12:${cell}`, 's1e06-t1', 's1e06-t2'];
      assert.deepEqual(stage.takes.map((t) => t.line), sent, '감독의 한 번 더는 보내지 않는다');
      assert.deepEqual(records.filter((r) => r.shown).map((r) => r.shown), sent.map((id) => id.replace(/:.*/u, '')));
      assert.deepEqual(records.filter((r) => r.set).map((r) => r.set), [19]);
      // 부분 카드: 제목과 지난 이야기 한 줄, 이번에 할 일 한 줄
      assert.deepEqual(part, [[file.parts[0].title.ko], [file.parts[0].last.ko, file.parts[0].goal.ko]]);
      // 카드 없이 말하는 두 줄: 대사 대신 뜻이 보이고 머리표가 다르다
      assert.ok(flat(seen['.choice .name']).includes('지하철 길 찾기'));
      // 모니터: 6장면과 7장면에서 지나온 줄이 차례대로 흐른다. 카드 없이 말한 줄은 들린 글로 나온다
      const said = flat(monitor), want = ['와, 서울이 다 보이네요!', '서울, 어때요?', bank.get('s1e06-a2-c2').line, bank.get('s1e06-a3-c2').line, '진짜요? 저만 그런 줄 알았어요!'];
      let from = -1;
      for (const line of want) { const at = said.indexOf(line.split(/(?<=[.!?])\s/u)[0], from + 1); assert.ok(at > from, `모니터에 「${line}」이 차례대로 없다`); from = at; }
      await clean(stage);
    });
  }

  test('부분 카드에서 쉬면 내 길로 돌아가고, 다시 열면 첫 화면이 그 부분의 이야기를 말하며 같은 카드를 두 번 보이지 않는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 4 } })).enter();
    await go(stage, { until: (now) => now.gos.includes('go-on') });
    await stage.waitFor(() => true);
    await stage.click('rest');
    await stage.page.waitForFunction(() => window.roads === 1);
    assert.deepEqual((await stage.fake()).calls.filter((c) => c.name === 'sceneEnd').map((c) => c.scene), [4]);
    await stage.enter();
    const first = await stage.waitFor((now) => now.gos.includes('resume'), { what: '이어 하기' }), part = lessonFile('s1e06').lesson.parts[0];
    assert.equal(first.title, part.title.ko);
    assert.deepEqual(await shown(stage, '.part .why, .part .lead'), [part.last.ko, part.goal.ko]);
    const cards = [];
    await go(stage, { until: (now) => now.tag === 'EP.06 Scene 5' && !!now.orb, each: (now) => { if (now.gos.includes('go-on')) cards.push(now.title); } });
    assert.deepEqual(cards, []);
    await clean(stage);
  });

  test('5화에서 고른 대사가 없으면 어느 줄이었는지 묻고, 다른 대사였다고 하면 다시 고르며, 고른 줄을 통로에 적는다', opt, async () => {
    const none = await (await stageFor({ host: { scene: 6, ownLine: null } })).enter();
    let asked = null;
    await go(none, { picks: ['pick-3'], until: () => none.takes.some((t) => t.line.startsWith('s1e06-a2')), each: async (now) => { if (now.gos.includes('pick-1') && asked === null) asked = [await text(none, '.pick .lead'), await shown(none, '.pick.lines .choice .ko')]; } });
    assert.equal(asked[0], lessonFile('s1e06').lesson.scenes[5].items.find((x) => x.id === 's1e06-a2').pick.ko);
    assert.deepEqual(asked[1], ['s1e06-a2', 's1e06-a2-c2', 's1e06-a2-c3'].map((id) => bank.get(id).line));
    assert.deepEqual(none.takes.at(-1).line, 's1e06-a2-c3');
    assert.deepEqual((await none.fake()).calls.filter((c) => c.name === 'ownLine').map((c) => c.id), ['s1e05-a3-c3']);
    await clean(none);

    const other = await (await stageFor({ host: { scene: 6 } })).enter();
    await go(other, { until: (now) => now.gos.includes('other-line') && !!now.orb });
    assert.ok(flat([await text(other, '.cardline')]).length > 0);
    await other.click('other-line');
    await go(other, { picks: ['pick-1'], until: () => other.takes.some((t) => t.line.startsWith('s1e06-a2')) });
    assert.equal(other.takes.at(-1).line, 's1e06-a2');
    assert.deepEqual((await other.fake()).calls.filter((c) => c.name === 'ownLine').map((c) => c.id), ['s1e05-a3']);
    // 고쳐 고른 뒤에도 줄 수와 저장은 그대로다
    await go(other, { picks: ['pick-1', 'pick-ban'], until: (now) => now.tag === 'EP.06 Scene 7' });
    assert.deepEqual((await other.fake()).calls.filter((c) => c.name === 'sceneEnd').map((c) => [c.scene, c.said]), [[6, 4]]);
    await clean(other);
  });

  test('카드 없는 줄은 뜻과 안내만 보이다가, 두 번 어긋나거나 마이크를 못 쓰면 대사를 보인다', opt, async () => {
    const stage = await (await stageFor({ lang: 'en', host: { scene: 6 }, speaking: { hear: (id, n, line) => (id === 's1e06-a3' && n < 2 ? '지하철이 너무 어려워.' : line) } })).enter();
    const cards = [];
    await go(stage, { picks: ['pick-1'], until: () => stage.takes.filter((t) => t.line === 's1e06-a3').length === 3, each: async (now) => {
      if (now.orb && (stage.takes.at(-1)?.line === 's1e06-a3' || cards.length || /blank/iu.test(flat(await shown(stage, '#panel .turn .fine'))))) cards.push(await text(stage, '.cardline'));
    } });
    const line = bank.get('s1e06-a3').line;
    assert.ok(cards.length && !cards[0]?.includes('지하철'), `처음부터 대사가 보인다: ${cards[0]}`);
    assert.ok(cards.some((x) => x?.replace(/\s+/gu, ' ').includes(line.slice(0, 5))), '두 번 어긋난 뒤에 대사가 열린다');
    await clean(stage);

    const deaf = await (await stageFor({ mic: false, host: { scene: 6 } })).enter();
    let read = null;
    await go(deaf, { picks: ['pick-1', 'read-done', 'skip-line'], limit: 120000, until: (now) => read !== null || now.tag === 'EP.06 Scene 7', each: async () => {
      const at = await text(deaf, '.cardline');
      if (at?.includes('지하철')) read = at;
    } });
    assert.ok(read, '마이크를 못 쓰면 보고 읽을 대사가 있어야 한다');
    await clean(deaf);
  });

  test('고른 말투와 다르게 끝맺으면 주원이 말투를 짚어 되묻는다', opt, async () => {
    const lesson = lessonFile('s1e06').lesson, ban = lesson.scenes[6].items.find((x) => x.id === 'register').options.find((o) => o.id === 'ban').items, want = ban.find((x) => x.id === 's1e06-a7').mismatch;
    const stage = await (await stageFor({ host: { scene: 7 }, speaking: { hear: (id, n, line) => (id === 's1e06-a7' && n === 0 ? bank.get('s1e06-a7-yo').line : line) } })).enter();
    await go(stage, { picks: ['pick-ban', 'pick-1'], until: () => stage.takes.filter((t) => t.line === 's1e06-a7').length === 2 });
    const seen = await stage.seen();
    assert.ok(flat([...(seen['#subs .ko'] ?? [])]).replace(/\s/gu, '').includes(want.rivet.text.replace(/\s/gu, '').slice(0, 8)), `되묻는 말 「${want.rivet.text}」이 없다`);
    await clean(stage);
  });

  test('한 번 더: 방금 한 말이 보이고, 그냥 가면 앞 녹음이 쓰이며, 모니터는 멈추고 이어 보고 넘어갈 수 있다', opt, async () => {
    const mine = '엄마한테는 공부하러 왔다고 했어. 사실 사람들 앞에서 노래하고 싶어서 왔어.';
    const stage = await (await stageFor({ host: { scene: 7 }, speaking: { hear: (id, n, line) => (id === 's1e06-a8' ? mine : line) } })).enter();
    await go(stage, { picks: ['pick-ban', 'pick-1'], until: (now) => now.gos.includes('one-more-skip') });
    assert.equal(await text(stage, '.one-more .cardline'), '사실 사람들 앞에서 노래하고 싶어서 왔어.');
    assert.equal(await text(stage, '.one-more .k b'), ko.oneMoreMine);
    const sent = stage.takes.length;
    await stage.click('one-more-skip');
    await go(stage, { until: (now) => now.gos.includes('monitor-stop') });
    await stage.click('monitor-stop');
    const held = await stage.waitFor((now) => now.gos.includes('monitor-go'));
    assert.equal(held.subs, '', '멈추면 자막도 접는다');
    await new Promise((res) => { setTimeout(res, 1500); });
    assert.ok((await stage.look()).gos.includes('monitor-go'), '멈춘 채로 있다');
    await stage.click('monitor-go');
    await stage.waitFor((now) => now.gos.includes('monitor-stop') && now.subs !== '', { what: '이어 보기' });
    await stage.click('monitor-skip');
    await stage.waitFor((now) => now.view !== 'monitor', { what: '넘어가기' });
    assert.equal(stage.takes.length, sent, '한 번 더와 모니터는 아무것도 보내지 않는다');
    await go(stage, { until: (now) => now.tag === 'EP.06 Scene 8' });
    assert.deepEqual((await stage.fake()).calls.filter((c) => c.name === 'sceneEnd').map((c) => [c.scene, c.said]), [[7, 4]]);
    await clean(stage);
  });

  test('다른 날 7장면부터 이어 해도 모니터는 6장면부터 흐르고(고친 대사는 고른 것으로), 소리를 못 받은 줄에는 다시 받는 단추가 있다', opt, async () => {
    const first = 'ep06-partner-rivet-02.mp3';
    // 6장면의 첫 상대 줄만 소리를 남긴다. 그 소리는 두 번 실패하고 세 번째에 온다
    const patch = (file) => JSON.parse(JSON.stringify(file, (key, v) => ((key === 'audio' || key === 'modelAudio') && v !== `media/${first}` ? null : v)));
    const stage = await (await stageFor({ sound: undefined, patch, miss: { [first]: 2 }, host: { scene: 7, ownLine: 's1e05-a3-c3' } })).enter();
    await go(stage, { picks: ['pick-ban', 'pick-1', 'one-more-skip'], until: (now) => now.view === 'monitor' });
    await stage.waitFor((now) => now.gos.includes('monitor-again') && now.subs.includes('서울, 어때요?'), { what: '소리를 못 받은 줄의 다시 듣기' });
    await stage.click('monitor-again');
    await stage.waitFor((now) => now.gos.includes('monitor-again'), { what: '두 번째도 못 받았다' });
    await stage.click('monitor-again');
    await stage.waitFor((now) => now.view === 'monitor' && !now.gos.includes('monitor-again') && now.subs.includes('서울, 어때요?'), { what: '소리가 온 줄' });
    const said = [];
    await go(stage, { picks: ['monitor-again'], until: (now) => now.view !== 'monitor', each: async () => { said.push(await text(stage, '#subs .ko, #subs .told') ?? ''); } });
    const all = flat([...said, ...((await stage.seen())['#subs .ko'] ?? [])]);
    for (const id of ['s1e06-a1', 's1e06-a2-c3', 's1e06-a3', 's1e06-a4']) assert.ok(all.includes(sentencesOf(bank.get(id).line)[0]), `모니터에 ${id}의 말이 없다`);
    assert.ok(!all.includes(sentencesOf(bank.get('s1e06-a2').line)[0]), '고르지 않은 첫 후보는 흐르지 않는다');
    stage.errors.length = 0;                          // 일부러 막은 소리의 기록이다
    await clean(stage);
  });

  test('단톡방의 날짜 줄과 공고의 낱말 뜻은 화면 언어를 따르고, 「철거」는 눌러야 뜻이 보인다', opt, async () => {
    const stage = await (await stageFor({ lang: 'mn', host: { scene: 2 } })).enter();
    let days = null, word = null;
    await go(stage, { until: () => word !== null, each: async (now) => {
      if (now.view === 'phone' && days === null && (await shown(stage, '.says .day')).length === 2) { const mn = await shown(stage, '.says .day'); await stage.frame.locator('#langBtn').click(); days = [mn, await shown(stage, '.says .day')]; await stage.frame.locator('#langBtn').click(); }
      if (now.gos.includes('lookup')) { const before = await text(stage, 'button.lookup'); await stage.click('lookup'); word = [before, await text(stage, '.lookup.told')]; await stage.look_(); }
    } });
    const chat = lessonFile('s1e06').lesson.scenes[1].items.find((x) => x.id === 'chat-oo').messages.filter((m) => m.day).map((m) => m.day);
    assert.deepEqual(days, [chat.map((d) => d.mn), chat.map((d) => d.ko)]);
    assert.equal(word[0], WORDS.mn.lookup('철거'));
    assert.ok(word[1].startsWith('철거') && word[1].length > 3);
    await clean(stage);
  });

  test('말하기 통로가 없거나 줄을 모두 넘겨도 6화를 마친다', opt, async () => {
    const stage = await (await stageFor({ speaking: null, host: { scene: 4 } })).enter();
    await go(stage, { picks: ['skip', 'pick-jon', 'pick-1', 'one-more-skip', 'monitor-skip'] });
    assert.equal((await stage.fake()).state.done, true);
    assert.equal(stage.takes.length, 0);
    await clean(stage);
  });

  test('방에서 나눈 말이 저장되지 않으면 그 자리에 멈추고 다시 저장한다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 4, answers: { roomDone: ['failed', 'ok'] } } })).enter();
    const alerts = [];
    await go(stage, { picks: ['save-again'], until: (now) => now.tag === 'EP.06 Scene 5', each: async (now) => { if (now.gos.includes('save-again')) alerts.push(await text(stage, '#panel [role="alert"]')); } });
    assert.ok(alerts.length >= 1);
    assert.deepEqual(names((await stage.fake()).calls), ['open', 'roomDone', 'roomDone', 'sceneEnd']);
    await clean(stage);
  });

  test('강의의 학생 줄 수가 기록 묶음과 맞는다', { skip: !hasLesson('s1e06') }, () => assert.ok(count(lessonFile('s1e06')) >= 10));
});
