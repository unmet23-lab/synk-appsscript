// 2화 재생기를 실제 브라우저에서 눌러 본다(장 261215-LIFE-seoul-drama-ep2-play의 시험 계획: 재생기, 마지막 장면, 브라우저). 무대는 stage.mjs다.
// 강의는 실제 world-lesson-s1e02.json이고 지원서도 실제 조각이다. 가짜는 이야기 통로, 말하기 통로의 받아 적은 글, 학습 기록 문, 마이크뿐이다.
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { stillAt } from './flow.mjs';
import { closeBrowser, flaws, lessonFile, noBrowser, openStage, walk } from './qa/stage.mjs';

const skip = await noBrowser(), file = lessonFile(), { lesson } = file;
// 이야기를 끝까지 걷는 데 보통 1분이 든다. 올리기 전 시험은 시험 하나에 120초를 주어서, 컴퓨터가 붐비면 멀쩡한 판도 시간이 모자라 깨진 것으로 나온다. 그래서 제 한도를 따로 적는다.
const opt = { skip, timeout: 300_000 };
const APPLIED = { call: '언니', team: 'rivet', addr: '언니' };
const open = [];
// 무대를 열고, 눌러 가는 동안 만난 화면의 흠을 모은다. 시험이 끝나면 모두 닫는다.
async function stageFor(options) {
  const stage = await openStage({ sound: 'none', orb: false, ...options });
  open.push(stage);
  stage.found = new Set();
  stage.look_ = async () => { for (const f of await flaws(stage)) stage.found.add(f); };
  return stage;
}
const go = (stage, options = {}) => walk(stage, { ...options, each: async (now) => { await stage.look_(); return options.each?.(now); } });
async function clean(stage) {
  assert.deepEqual([...stage.found], [], '화면의 흠');
  assert.deepEqual(stage.errors, [], '콘솔 오류');
  assert.deepEqual(stage.missing, [], '없는 파일');
  assert.deepEqual(stage.outside, [], '바깥으로 나간 요청');
  await stage.close();
  open.splice(open.indexOf(stage), 1);
}
after(async () => { for (const stage of open) await stage.close().catch(() => {}); await closeBrowser(); });

// 뒤에 깔린 사진이 이것인지(강의에 적힌 주소 그대로). 사진은 다 받은 뒤에 바뀌므로 잠깐 기다린다.
async function behind(stage, src, what) {
  const now = () => stage.frame.evaluate(() => document.querySelector('.stage .shot.on')?.getAttribute('src') ?? null);
  for (let i = 0; i < 50 && await now() !== src; i += 1) await new Promise((res) => { setTimeout(res, 100); });
  assert.equal(await now(), src, what);
}

const items = (n, dream) => (n === 3 ? lesson.scenes[2].byDream[dream] : lesson.scenes[n - 1].items);
const spoken = (n, { dream = 'idol', team = 'rivet' } = {}) => items(n, dream).filter((x) => x.type === 'actor').map((x) => ({ ...x, ...x.byTeam?.[team] }));
const mine = (n, dream = 'idol') => items(n, dream).filter((x) => x.type === 'student').map((x) => x.id);
const flat = (list) => list.join(' ').replace(/\s+/gu, ' ').replaceAll('{이름}', '사라');
// 자막에 그 대사들이 차례대로 다 나왔는지
function inOrder(shown, lines, what) {
  const all = flat(shown); let at = 0;
  for (const line of lines.filter((x) => !x.garbled)) {
    const found = all.indexOf(flat([line.text]), at);
    assert.ok(found >= 0, `${what}: 「${line.text}」이 차례대로 나오지 않았다`);
    at = found + 1;
  }
}

// index.html에 적힌 1화 꼬리표는 재생기가 뜨는 순간 2화 것으로 바뀐다. 그 뒤로는 1화 꼬리표가 나오지 않는다.
const tags = (seen) => { const first = 'EP.01 · Scene 2', all = seen['#epTag']; assert.ok(all.lastIndexOf(first) <= 0, '1화 꼬리표가 나왔다'); return all.filter((x) => x !== first); };

// 브라우저 하나에 창 셋을 나란히 띄운다. 이야기는 거의 기다리는 시간이라 차례로 돌면 20분이 넘는다.
describe('2화 재생기', { concurrency: 3 }, () => {
  for (const [dream, call, team, pick] of [['idol', '언니', 'rivet', 'now'], ['idol', '선배', 'noctin', 'later'], ['actor', '누나', 'noctin', 'now'], ['actor', '선배', 'rivet', 'later']]) {
    test(`처음부터 끝까지: ${dream === 'idol' ? '아이돌' : '배우'}, 「${call}」로 낸 ${team} 팀, ${pick === 'now' ? '지금 답장한다' : '내일 말씀드린다'}`, opt, async () => {
      const stage = await (await stageFor({ orb: pick === 'now', host: { dream } })).enter();
      await go(stage, { call, team: call === '선배' ? team : null, picks: [`pick-${pick}`] });
      const { calls, state, roads } = await stage.fake(), seen = await stage.seen(), records = await stage.records();
      assert.deepEqual(calls.map((c) => c.name), ['open', 'sceneEnd', 'apply', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'finish']);
      assert.deepEqual(calls.filter((c) => c.name === 'sceneEnd'), [1, 2, 3, 4].map((n) => ({ name: 'sceneEnd', scene: n, ...(n === 3 ? { dream } : {}), said: mine(n, dream).length })));
      assert.deepEqual(calls.at(-1), { name: 'finish', t2: true, tr: true });
      assert.deepEqual([state.application.call, state.application.team, state.counted, state.done], [call, team, 1, true]);
      // 네 장면의 내 줄을 대본 차례로, 이어서 목표 줄 하나와 처음 보는 대사 둘을 말했다
      const order = [1, 2, 3, 4].flatMap((n) => mine(n, dream));
      assert.deepEqual(stage.takes.map((t) => t.line), [...order, 's1e02-8', 's1e02-t1', 's1e02-t2']);
      assert.ok(stage.takes.every((t) => t.version === file.linesVersion));
      assert.deepEqual(records.filter((r) => r.shown).map((r) => r.shown), [...order, 's1e02-8', 's1e02-t1', 's1e02-t2'], '말한 줄이 모두 학습 기록에 남는다');
      inOrder(seen['#subs .ko'], [1, 2, 3, 4].flatMap((n) => spoken(n, { dream, team })), '상대 대사');
      // 팀에 따라 갈리는 줄: 글이 다르면 남의 팀 글이, 말하는 사람만 다르면 남의 팀 리더 이름이 나오지 않는다.
      const rival = team === 'rivet' ? 'noctin' : 'rivet', label = (x, who) => lesson.speakers[{ ...x, ...x.byTeam[who] }.speaker].label;
      const split = [3, 4].flatMap((n) => items(n, dream)).filter((x) => x.byTeam);
      assert.ok(split.length >= 1);
      for (const x of split) {
        const otherText = x.byTeam[rival].text !== x.byTeam[team].text, otherVoice = label(x, rival) !== label(x, team);
        assert.ok(otherText || otherVoice, `${x.id}의 두 벌이 같다`);
        if (otherText) assert.ok(!flat(seen['#subs .ko']).includes(flat([x.byTeam[rival].text])), `다른 팀의 대사가 나왔다: ${x.byTeam[rival].text}`);
        if (otherVoice) { assert.ok(seen['#subs .who'].includes(label(x, team)), `${label(x, team)}이 말하지 않았다`); assert.ok(!seen['#subs .who'].includes(label(x, rival)), `다른 팀의 ${label(x, rival)}이 말했다`); }
      }
      // 고른 갈래만 나오고, 두 갈래는 다음 날 아침 복도에서 만난다
      const fork = Object.fromEntries(items(4).find((x) => x.type === 'choice').options.map((o) => [o.id, o.items[0]]));
      const told = flat(seen['#subs .told']), corridor = items(4).find((x) => x.id === 'corridor').caption.ko;
      assert.equal((seen['.bubble .ko'] ?? []).includes(fork.now.messages[0].text), pick === 'now');
      assert.equal(told.includes(flat([fork.later.caption.ko])), pick === 'later');
      assert.ok(told.includes(flat([corridor])));
      assert.deepEqual(tags(seen), ['EP.02', 'EP.02 Scene 1', 'EP.02 Scene 2', 'EP.02 Scene 3', 'EP.02 Scene 4', 'EP.02 Scene 5', 'EP.02 Today']);
      // 이름과 나라는 화면에만 있다
      const sent = JSON.stringify([calls, stage.takes, records]);
      assert.ok(!/사라|SARA|몽골/u.test(sent), '이름이나 나라가 나갔다');
      // 저장한 뒤에만 저장했다고 하고, 저절로 넘어가지 않고, 「내 길로」 하나다
      await stage.waitFor((now) => now.gos.includes('road'));
      assert.deepEqual((await stage.look()).gos, ['road']);
      assert.equal(roads, 0);
      await new Promise((res) => { setTimeout(res, 3000); });   // 3초를 둬도 끝 화면에 머문다
      const still = await stage.look();
      assert.deepEqual([still.wrap, still.gos, (await stage.fake()).roads], [true, ['road'], 0], '끝 화면이 저절로 넘어갔다');
      await stage.look_();
      await stage.click('road');
      assert.equal((await stage.fake()).roads, 1);
      await clean(stage);
    });
  }

  test('다섯 자리에서 이어서 한다: 열린 장면의 처음부터이고 지난 장면은 다시 세지 않는다', opt, async () => {
    for (const n of [2, 3, 4, 5]) {
      const stage = await (await stageFor({ host: { scene: n, dream: 'actor', application: n > 2 ? APPLIED : null } })).enter();
      const first = await stage.waitFor((now) => now.gos.includes('resume'));
      assert.equal(first.tag, 'EP.02');
      await go(stage, { until: (now) => (n < 5 ? now.tag === `EP.02 Scene ${n + 1}` : now.wrap) });
      const { calls } = await stage.fake(), seen = await stage.seen();
      assert.equal(tags(seen)[1], `EP.02 Scene ${n}`);
      const before = [1, 2, 3, 4].filter((x) => x < n).flatMap((x) => spoken(x, { dream: 'actor' })).map((x) => x.text);
      for (const text of before) assert.ok(!flat(seen['#subs .ko'] ?? []).includes(flat([text])), `${n}번에서 열었는데 앞 장면의 대사가 나왔다`);
      if (n < 5) assert.deepEqual(calls.find((c) => c.name === 'sceneEnd').scene, n);
      else assert.deepEqual(stage.takes.map((t) => t.line), ['s1e02-8', 's1e02-t1', 's1e02-t2'], '마지막 장면만 열어도 세 줄이 나온다');
      await clean(stage);
    }
  });

  test('오디션 가운데에서 닫으면 오디션 처음부터, 끝내고 쉬면 다음 장면부터다. 합격은 말하지 않는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 3, dream: 'idol', application: APPLIED } })).enter();
    await go(stage, { until: () => stage.takes.length === 2 });
    await stage.leave();
    await stage.enter();
    assert.equal((await stage.waitFor((now) => now.gos.includes('resume'))).tag, 'EP.02');
    await go(stage, { until: (now) => now.gos.includes('rest') });
    assert.deepEqual(stage.takes.map((t) => t.line), ['s1e02-i1', 's1e02-i2', 's1e02-i1', 's1e02-i2', 's1e02-i3']);
    await stage.waitFor((now) => /다음에는 이 다음 장면|저장했어요/u.test(now.title + now.gos) || now.gos.length === 2);
    const text = await stage.frame.evaluate(() => document.querySelector('#app').innerText);
    assert.ok(!/합격|통과|pass/iu.test(text), text);
    assert.deepEqual((await stage.seen())['#subs .mean'] ?? [], [], '뜻 보기를 누르지 않았는데 들은 말의 뜻이 보였다');
    assert.deepEqual((await stage.look()).gos.sort(), ['go-on', 'rest']);
    await stage.click('rest');
    assert.equal((await stage.fake()).roads, 1);
    await stage.enter();
    await go(stage, { until: (now) => now.view === 'phone' });
    assert.equal(tags(await stage.seen())[1], 'EP.02 Scene 4');
    assert.deepEqual((await stage.fake()).calls.filter((c) => c.name === 'sceneEnd').map((c) => c.scene), [3]);
    await clean(stage);
  });

  test('이미 낸 지원서는 다시 적지 않고 「다음으로」로 지나고, 지원서 뒤에 닫으면 오디션부터다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 2, application: APPLIED } })).enter();
    await go(stage, { until: (now) => now.apply });
    assert.deepEqual([(await stage.look()).apply.state, (await stage.look()).apply.can], ['낸', ['다음']]);
    await go(stage, { until: (now) => now.tag === 'EP.02 Scene 3' });
    const { calls, state } = await stage.fake();
    assert.equal(calls.filter((c) => c.name === 'apply').length, 0);
    assert.deepEqual([state.application, state.counted], [APPLIED, 0]);
    await stage.leave();
    await stage.enter();
    await stage.waitFor((now) => now.gos.includes('resume'));
    assert.match(await stage.frame.locator('#panel').innerText(), /Scene 3/iu); // 보이는 글은 꾸밈이 대문자로 바꾼다
    await clean(stage);
  });

  test('지원서의 저장 결과 넷: 막히거나 갈리면 냈다고 하지 않고 나아가지 않는다', opt, async () => {
    for (const [answers, after] of [[['failed', { reason: '저장충돌' }, 'account'], '낸'], [['device'], '낸'], [['choose'], '빈']]) {
      const stage = await (await stageFor({ host: { scene: 2, answers: { apply: answers } } })).enter();
      await go(stage, { until: (now) => now.apply });
      const sheet = () => stage.frame.locator('.apply-sheet').innerText();
      await stage.act('부르는말', '누나');
      for (const [i, answer] of answers.entries()) {
        if (i) await new Promise((res) => { setTimeout(res, 450); });   // 답이 온 바로 뒤의 누름은 조각이 두 번 누른 것으로 본다
        await stage.act('내기');
        await stage.frame.waitForFunction((n) => window.parent.fake.calls.filter((c) => c.name === 'apply').length === n, i + 1);
        const now = await stage.waitFor((x) => !x.apply || x.apply.state === '낸' || answer === 'choose' || x.apply.can.includes('내기'));
        const ok = answer === 'account' || answer === 'device';
        assert.equal(now.apply.state === '낸', ok, JSON.stringify(answer));
        if (!ok) assert.ok(!/냈어요/u.test(await sheet()), '저장 전에 냈다고 했다');
      }
      await stage.look_();
      if (after === '낸') {
        assert.match(await sheet(), answers.at(-1) === 'device' ? /기기/u : /냈어요/u);
        await go(stage, { until: (now) => now.tag === 'EP.02 Scene 3' });
      } else {
        await new Promise((res) => { setTimeout(res, 700); });
        assert.equal((await stage.look()).tag, 'EP.02 Scene 2');
        assert.ok(!(await stage.look()).apply.can.includes('다음'));
      }
      assert.equal((await stage.fake()).state.counted, after === '낸' ? 1 : 0);
      await clean(stage);
    }
  });

  test('마침의 저장 결과 넷: 답이 오기 전과 못 했을 때는 저장했다고 하지 않는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 5, application: APPLIED, delay: { finish: 2500 }, answers: { finish: ['failed', { reason: '저장충돌' }, 'account'] } } })).enter();
    const row = () => stage.frame.locator('.save-row').innerText();
    await go(stage);
    assert.deepEqual((await stage.look()).gos, ['saving']);
    assert.ok(!/저장했어요/u.test(await row()));
    for (let i = 0; i < 2; i += 1) {
      await stage.waitFor((now) => now.gos.includes('save-again'));
      assert.match(await row(), /아직 저장하지 못했어요/u);
      await stage.look_();
      await stage.click('save-again');
      await stage.waitFor((now) => now.gos.includes('saving'));
    }
    await stage.waitFor((now) => now.gos.includes('road'));
    const account = await row();
    assert.match(account, /저장했어요/u);
    assert.deepEqual((await stage.fake()).calls.filter((c) => c.name === 'finish').length, 3);
    await clean(stage);
    for (const [answer, gos, text] of [['device', ['road'], /기기/u], ['choose', [], /골라/u]]) {
      const other = await (await stageFor({ host: { scene: 5, application: APPLIED, answers: { finish: answer } } })).enter();
      await go(other);
      await other.waitFor((now) => JSON.stringify(now.gos) === JSON.stringify(gos));
      const said = await other.frame.locator('.save-row').innerText();
      assert.match(said, text);
      assert.notEqual(said, account);
      await other.look_();
      await clean(other);
    }
  });

  test('저장한 자리가 안 남아도 이야기는 이어 가고, 계정이 바뀌면 어디서든 멈춘다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 3, application: APPLIED, answers: { sceneEnd: false } } })).enter();
    await go(stage, { until: (now) => now.gos.includes('rest') });
    await stage.frame.waitForFunction(() => !/저장하고/u.test(document.querySelector('#panel .why').textContent));
    assert.match(await stage.frame.locator('#panel .why').innerText(), /아직/u);
    await stage.look_();
    await stage.click('go-on');
    await go(stage, { until: (now) => now.tag === 'EP.02 Scene 4' });
    await clean(stage);
    for (const [name, scene] of [['open', 1], ['sceneEnd', 3], ['apply', 2], ['finish', 5]]) {
      const other = await (await stageFor({ host: { scene, application: scene > 2 ? APPLIED : null, answers: { [name]: 'changed' } } })).enter();
      const end = (now) => now.gos.length === 1 && now.gos[0] === 'road' && !now.wrap;
      await go(other, { until: end });
      await other.waitFor((now) => end(now) && !now.apply);
      assert.equal(await other.frame.locator('[data-go="road"]').getAttribute('href'), '../?seoul=road', `${name}에서 계정이 바뀌었다`);
      await other.look_();
      await clean(other);
    }
  });

  test('시작하지 못하는 까닭마다 그 말과 갈 곳을 보이고, 다시 해 볼 수 있는 것은 다시 한다', opt, async () => {
    const told = new Set();
    // 까닭 뒤에는 첫 장면의 사진이 깔려 있다(검은 화면에 글만 두지 않는다)
    const pictured = (stage) => stage.frame.locator('.stage .shot.on[src$="ep02-still-01.webp"]').waitFor({ state: 'attached', timeout: 8000 });
    for (const [reason, again] of [['1화안마침', false], ['불러오는중', true], ['고를것있음', false], ['읽지못함', true], ['저장못함', true], ['모르는까닭', true]]) {
      const stage = await (await stageFor({ host: { answers: { open: [reason, 'ok'] } } })).enter();
      const now = await stage.waitFor((x) => x.gos.includes('road'));
      assert.deepEqual(now.gos, again ? ['retry', 'road'] : ['road'], reason);
      await pictured(stage);
      told.add(await stage.frame.locator('#panel .lead').innerText());
      await stage.look_();
      if (again) { await stage.click('retry'); await stage.waitFor((x) => x.gos.includes('start')); }
      await clean(stage);
    }
    assert.equal(told.size, 5, '모르는 까닭만 「읽지못함」과 같은 말을 쓴다');
    const alone = await (await stageFor({ host: null })).enter();
    await alone.waitFor((x) => x.gos.includes('road'));
    assert.equal(await alone.frame.locator('[data-go="road"]').getAttribute('href'), '../?seoul=road');
    await pictured(alone);
    await clean(alone);
    // 강의를 못 받으면 통로를 부르지 않는다: 시작한 것으로 남지 않는다
    const lost = await (await stageFor({ miss: { 'world-lesson-s1e02.json': 1 } })).enter();
    await lost.waitFor((x) => x.gos.includes('retry'));
    assert.deepEqual((await lost.fake()).calls, []);
    await lost.click('retry');
    await lost.waitFor((x) => x.gos.includes('start'));
    assert.equal((await lost.fake()).calls.length, 1);
    await clean(lost);
  });

  // 한 경로마다 새 브라우저 환경에서 끝까지 간다. 앞 경로의 대기 시간이 다음 시험의 제한에 포함되지 않게 한다.
  for (const [name, options] of [
    ['말하기 통로 없음', { speaking: false }],
    ['옛 서버 판', { speaking: { status: { linesVersions: undefined } } }],
    ['마이크 거절', { mic: false }],
    ['학습 기록 통로 없음', { atlas: false }],
  ]) {
    test(name + ' 상태에서도 마지막까지 진행하고 저장한다', opt, async () => {
      const stage = await (await stageFor({ ...options, host: { scene: 2 } })).enter();
      await go(stage, { call: '언니' });
      await stage.waitFor((now) => now.gos.includes('road'));
      const { calls, state } = await stage.fake();
      assert.deepEqual(calls.map((c) => c.name), ['open', 'apply', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'finish'], JSON.stringify(options));
      assert.equal(state.done, true);
      if (!('atlas' in options)) assert.deepEqual(stage.takes, []);
      await clean(stage);
    });
  }

  test('받아쓰기가 하루 횟수로 막힌 채 마지막 세 줄을 지나도 2화의 오늘 기록이 나온다', opt, async () => {
    for (const limit of [0, 1]) {                             // 처음부터 다 쓴 날과, 마지막 장면 가운데에서 다 쓴 날
      const stage = await (await stageFor({ host: { scene: 5, application: APPLIED }, speaking: { limit } })).enter();
      await go(stage, { each: (now) => assert.deepEqual(now.gos.filter((x) => ['held', 'later'].includes(x)), [], '1화의 「나중에 다시」로 빠지는 길이 열렸다') });
      await stage.waitFor((now) => now.gos.includes('road'));
      assert.equal(stage.takes.length, limit);
      assert.deepEqual((await stage.fake()).calls.map((c) => c.name), ['open', 'finish']);
      assert.equal((await stage.look()).tag, 'EP.02 Today');
      const log = await stage.frame.locator('.today').innerText();
      assert.ok(log.includes(lesson.card.lines[0].text) && log.includes(lesson.next.title.ko), '2화의 끝 화면이다');
      assert.deepEqual((await stage.records()).filter((r) => r.shown).map((r) => r.shown), ['s1e02-8', 's1e02-t1', 's1e02-t2'], '받아 적지 못해도 보인 줄은 본 줄로 남는다');
      await clean(stage);
    }
  });

  test('소리가 있으면 자막이 소리를 따라 저절로 넘어가고, 받지 못하면 글로 이어 간다', opt, async () => {
    const stage = await (await stageFor({ sound: 'all', host: { scene: 3, dream: 'actor', application: { ...APPLIED, team: 'noctin', call: '누나', addr: '형' } } })).enter();
    await go(stage, { until: (now) => now.gos.includes('rest') });
    inOrder((await stage.seen())['#subs .ko'], spoken(3, { dream: 'actor', team: 'noctin' }), '소리가 있는 대사');
    assert.deepEqual((await stage.seen())['.form-line'], ['고향몽골'], '정 실장이 고향을 읽을 때 지원서의 고향 칸이 보인다');
    await clean(stage);
    const broken = await (await stageFor({ sound: 'broken', host: { scene: 3, dream: 'idol', application: APPLIED } })).enter();
    let said = 0;
    await go(broken, { until: (now) => now.gos.includes('rest'), each: async () => { said += await broken.frame.locator('.go-row .fine').count(); } });
    assert.ok(said >= 1, '소리를 못 튼다는 말을 한 번 한다');
    inOrder((await broken.seen())['#subs .ko'], spoken(3), '소리를 못 받은 대사');
    broken.missing.length = 0;
    await clean(broken);
  });

  test('오디션의 뜻 보기는 세 번까지다. 누르기 전에는 뜻이 없고, 누르면 들은 말과 내 대사의 뜻이 함께 보인다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 3, dream: 'actor', application: APPLIED } })).enter();
    let used = 0, before = null;
    await go(stage, { until: (now) => now.gos.includes('rest'), each: async (now) => {
      if (now.tag !== 'EP.02 Scene 3') return;
      const means = () => stage.frame.evaluate(() => [...document.querySelectorAll('#subs .mean, #panel .mean')].filter((el) => el.textContent.trim()).length);
      if (now.gos.includes('interp') && now.orb) {
        assert.equal(await means(), 0, '누르기 전에 뜻이 보였다');
        before = now;
        await stage.click('interp');
        used += 1;
        assert.equal(await means(), 2, '들은 말과 내 대사의 뜻이 함께 보인다');
        assert.equal((await stage.look()).gos.includes('interp'), false);
        await stage.look_();
      }
    } });
    assert.equal(used, 3);
    assert.ok(before);
    await stage.leave();
    // 세 번을 다 쓴 뒤에는 단추 대신 글이다
    const spent = await (await stageFor({ host: { scene: 3, dream: 'actor', application: APPLIED } })).enter();
    let none = 0;
    await go(spent, { picks: ['interp'], until: (now) => now.gos.includes('rest'), each: async () => { none += await spent.frame.locator('[data-go="interp-none"]').count(); } });
    assert.ok(none >= 1);
    await clean(spent);
    await clean(stage);
  });

  const want = { plain: /친구에게는/u, polite: /'요'를 붙여 말해요/u, formal: /'-요'나 '-습니다'로 끝내요/u };
  for (const [scene, line, wrong, kind] of [[2, 's1e02-7', '응, 나도 낼 거예요. 같이 내요!', 'plain'], [2, 's1e02-4', '아니, 카페 동아리에 가입하러 왔어.', 'polite'], [4, 's1e02-9', '응, 앞으로 꼭 확인할게.', 'formal']]) {
    test(line + '에서 막히면 이번 판과 지난 기록을 확인하고 말끝에 맞춰 안내한다', opt, async () => {
      let spoiled = 3;                                        // 되묻고 모범을 들려줘도 틀린 채 지나간 줄이 막힌 줄이다
      const stage = await (await stageFor({ host: { scene, application: scene > 2 ? APPLIED : null }, speaking: { hear: (id) => (id === line && spoiled-- > 0 ? wrong : null) } })).enter();
      await go(stage, { call: '언니', until: (now) => now.gos.includes('again-start') });
      const card = await stage.frame.locator('#panel').innerText();
      assert.ok(card.includes(lesson.scenes.flatMap((s) => s.items ?? []).find((x) => x.id === line).text), `${line}을 다시 한다`);
      assert.match(card, want[kind], card);
      for (const [other, text] of Object.entries(want)) if (other !== kind) assert.doesNotMatch(card, text);
      assert.doesNotMatch(card, /처음 만난 선배/u);
      assert.match(card, /내 녹음을 들어 보고 확인해 봐요/u);
      assert.doesNotMatch(card, /제가 한 말과 달라요/u, '이 카드에 없는 단추를 누르라고 하지 않는다');
      assert.match(card, /상대가 먼저 말해요/u);
      await behind(stage, stillAt(lesson, { dream: 'idol', team: 'rivet' }, line), '그 말을 하던 자리로 돌아간다');
      await stage.look_();
      if (kind === 'plain') {
        // 같은 자리를 닫았다가 마지막 장면만 다시 열어도 지난 기록에서 그 줄을 고른다
        await stage.page.evaluate(() => { window.fake.state.scene = 5; });
        await stage.leave();
        await stage.enter();
        await go(stage, { until: (now) => now.gos.includes('again-start') });
        const past = await stage.frame.locator('#panel').innerText();
        assert.ok(past.includes(lesson.scenes[1].items.find((x) => x.id === line).text), '지난 기록에서 고른 줄');
        assert.match(past, /전에 말끝이 달랐던/u);
      }
      await clean(stage);
    });
  }

  test('되묻자 바로 고친 줄은 막힌 줄에서 빼고 지난 기록에 남긴다', opt, async () => {
    // 되묻자 바로 고친 줄은 막힌 줄이 아니지만 틀린 기록은 남는다: 노트 없이 그 줄을 한 번 더 한다
    let once = 1;
    const mended = await (await stageFor({ host: { scene: 4, application: APPLIED }, speaking: { hear: (id) => (id === 's1e02-9' && once-- > 0 ? '응, 앞으로 꼭 확인할게.' : null) } })).enter();
    await go(mended, { until: (now) => now.gos.includes('again-start') });
    const card = await mended.frame.locator('#panel').innerText();
    assert.ok(card.includes(lesson.scenes[3].items.find((x) => x.id === 's1e02-9').text));
    assert.match(card, /전에 말끝이 달랐던/u);
    for (const text of Object.values(want)) assert.doesNotMatch(card, text);
    await mended.look_();
    await clean(mended);
  });

  test('네 번을 이어서 마쳐도 늘 세 줄이 나오고, 둘 다 안 본 줄일 때만 「처음 보는 대사」라고 한다', opt, async () => {
    const stage = await stageFor({ host: { scene: 5, application: APPLIED } });
    for (const [first, second, fresh] of [['s1e02-t1', 's1e02-t2', true], ['s1e02-t3', 's1e02-t4', true], ['s1e02-t5', 's1e02-t1', false], ['s1e02-t1', 's1e02-t2', false]]) {
      await stage.page.evaluate(() => { window.fake.state.scene = 5; window.records.length = 0; });
      stage.takes.length = 0;
      await stage.enter();
      const names = new Set();
      let places = 0;
      await go(stage, { each: async (now) => {
        if (/대사/u.test(now.title)) names.add(now.title);
        // 목표 줄에는 먼저 말을 거는 사람이 없다: 그렇다고 하지 않고, 교수님을 만난 복도에서 한다
        if (now.gos.includes('again-start')) {
          assert.doesNotMatch(await stage.frame.locator('#panel').innerText(), /상대가 먼저/u);
          await behind(stage, items(4).find((x) => x.id === 'corridor').still, '교수님 앞');
          places += 1;
        }
        if (now.gos.includes('hint')) { await behind(stage, lesson.scenes[4].still, '새 대사는 다시 마지막 장면의 사진 앞이다'); places += 1; }
      } });
      assert.ok(places >= 2);
      assert.deepEqual(stage.takes.map((t) => t.line), ['s1e02-8', first, second]);
      const log = await stage.frame.locator('.today-log').innerText();
      for (const text of [...names, log]) {
        if (fresh) assert.doesNotMatch(text, /다시 해 보는 대사/u); else assert.doesNotMatch(text, /처음 보는 대사/u);
      }
      assert.match(log, fresh ? /처음 보는 대사/u : /다시 해 보는 대사/u);
      await stage.waitFor((now) => now.gos.includes('road'));
    }
    await clean(stage);
  });

  test('자판만으로 처음부터 끝까지 간다', opt, async () => {
    const stage = await (await stageFor({ host: { dream: 'idol' } })).enter();
    const { page, frame } = stage;
    await frame.locator('body').press('Tab');
    const press = async (key) => { await page.keyboard.press(key); };
    const active = () => stage.frame.evaluate(() => { const el = document.activeElement; return { go: el?.dataset?.go ?? (el?.id || null), act: el?.dataset?.act ? `${el.dataset.act}${el.dataset.arg ? `:${el.dataset.arg}` : ''}` : null }; });
    // 초점이 그 단추에 있으면 Enter, 없으면 Tab으로 찾아간다(40번 안에 닿아야 한다).
    async function reach(want) {
      for (let i = 0; i < 40; i += 1) {
        const at = await active();
        if (at.go === want || at.act === want) return i;
        await press('Tab');
      }
      throw new Error(`자판으로 닿지 않는다: ${want} ${JSON.stringify(await stage.look())}`);
    }
    const tabs = [];
    const stay = {
      click: async (go_) => { tabs.push([go_, await reach(go_)]); await press('Enter'); },
      act: async (name, arg) => { await reach(arg ? `${name}:${arg}` : name); await press('Enter'); },
      speak: async () => {
        tabs.push(['orb', await reach('orbBtn')]);
        await press('Enter');
        await stage.frame.waitForFunction(() => document.body.classList.contains('is-recording'), null, { timeout: 8000 });
        await new Promise((res) => { setTimeout(res, 800); });
        await press('Enter');
      },
    };
    Object.assign(stage, stay);
    await go(stage, { call: '언니' });
    await stage.waitFor((now) => now.gos.includes('road'));
    const far = tabs.filter(([, n]) => n > 3);
    assert.deepEqual(far, [], '주 단추가 초점에서 멀다');
    await stage.click('road');
    assert.equal((await stage.fake()).roads, 1);
    await clean(stage);
  });

  test('도중에 화면 언어를 바꿔도 이야기가 다시 돌지 않고 그 자리의 글만 바뀐다', opt, async () => {
    const stage = await (await stageFor({ lang: 'mn', host: { scene: 2 } })).enter();
    const cyr = /[А-Яа-яӨөҮү]/u;
    let flips = 0;
    const flip = async (now) => {
      if (now.dialog || now.tag === 'EP.02') return;
      const where = JSON.stringify([now.gos, now.tag, now.view, !!now.orb, now.apply?.state ?? null]);
      const asked = (await stage.fake()).calls.length;
      await stage.frame.locator('#langBtn').click();
      const label = () => stage.frame.evaluate(() => document.querySelector('.apply-sheet [data-act], #panel .pill, #panel [data-go]')?.textContent ?? '');
      const ko = await stage.look(), said = await label();
      // 위 띠도 화면 말로 바뀐다(12-17 맹검 「EP.02 SCENE 3」 「EN」): 한국어 화면은 「2화 …」와 넘어갈 언어 「Монгол」
      const top = () => stage.frame.evaluate(() => [document.querySelector('#epTag').textContent, document.querySelector('#langBtn').textContent]);
      const [tagKo, langKo] = await top();
      await stage.look_();
      await stage.frame.locator('#langBtn').click();
      const back = await stage.look();
      const [tagMn, langMn] = await top();
      assert.match(tagKo, /^2화 \S/u, '한국어 화면의 회차 표');
      assert.match(tagMn, /^2-р анги \S/u, '몽골어 화면의 회차 표');
      assert.deepEqual([langKo, langMn], ['Монгол', '한국어']);
      assert.notEqual(await label(), said, '단추의 글이 그대로다');
      for (const x of [ko, back]) assert.equal(JSON.stringify([x.gos, x.tag, x.view, !!x.orb, x.apply?.state ?? null]), where, '언어를 바꾸니 자리가 달라졌다');
      assert.equal((await stage.fake()).calls.length, asked);
      flips += 1;
    };
    // 지문처럼 저절로 넘어가는 화면은 바꾸는 사이에 넘어갈 수 있어, 눌러야 넘어가는 화면에서만 바꿔 본다
    await go(stage, { call: '언니', each: async (now) => { if (now.apply || now.gos.includes('pick-now') || now.gos.includes('again-start') || now.gos.includes('rest') || ['notice', 'postit', 'result'].includes(now.view) || now.gos.includes('road')) await flip(now); } });
    await stage.waitFor((now) => now.gos.includes('road'));
    await flip(await stage.look());
    assert.ok(flips >= 8, `${flips}번 바꿔 봤다`);
    assert.match(await stage.frame.locator('#panel').innerText(), cyr);
    await clean(stage);
  });

  // 작은 휴대폰을 가로로 눕힌 크기다. 쪽지가 단추 뒤로 들어가면 마지막 줄을 읽을 수 없다.
  test('눕힌 휴대폰의 낮은 화면에서도 방문 쪽지가 단추에 가리지 않는다', opt, async () => {
    for (const lang of ['ko', 'mn']) {
      const stage = await (await stageFor({ size: [568, 320], lang, host: { scene: 4, application: APPLIED } })).enter();
      await walk(stage, { until: (now) => now.view === 'postit' });
      await new Promise((res) => { setTimeout(res, 700); });             // 나타나는 움직임이 끝난 자리를 잰다
      assert.equal((await stage.look()).view, 'postit');
      assert.deepEqual((await flaws(stage)).filter((x) => x.includes('쪽지')), [], lang);
      await stage.close();
      open.splice(open.indexOf(stage), 1);
    }
  });

  test('움직임을 줄이면 멈춘 화면만 보이고, 줄이지 않아도 같은 글이 다 온다', opt, async () => {
    const run = async (motion) => {
      const stage = await (await stageFor({ motion, host: { scene: 4, application: APPLIED } })).enter();
      let moving = 0;
      await go(stage, { until: (now) => now.tag === 'EP.02 Scene 5', each: async () => {
        moving += await stage.frame.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().duration ?? 0) > 50).length);
      } });
      const seen = await stage.seen();
      await clean(stage);
      return { moving, bubbles: seen['.bubble .ko'], unread: seen['.unread b'], paper: seen['.paper .ko'] };
    };
    const still = await run(false), moved = await run(true);
    assert.equal(still.moving, 0);
    assert.ok(moved.moving > 0);
    const chats = lesson.scenes[3].items.filter((x) => x.view === 'chat').flatMap((x) => x.messages.map((m) => m.text.replaceAll('{이름}', '사라')));
    for (const { bubbles, unread } of [still, moved]) {
      for (const text of chats) assert.ok(bubbles.includes(text), text);
      assert.deepEqual(unread, lesson.scenes[3].items.find((x) => x.view === 'unread').counts.map(String));
    }
    assert.deepEqual(still.paper, moved.paper);
  });

  for (const [size, lang, dream, call, team] of [[[320, 640], 'mn', 'actor', '선배', 'noctin'], [[390, 780], 'en', 'idol', '누나', null], [[1440, 900], 'ko', 'actor', '언니', null]]) {
    test(size[0] + 'px ' + lang + ' 화면에서 넘치거나 잘리거나 가린 글이 없다', opt, async () => {
      const stage = await (await stageFor({ size, lang, orb: true, host: { dream } })).enter();
      await go(stage, { call, team });
      await stage.waitFor((now) => now.gos.includes('road'));
      await stage.look_();
      assert.deepEqual([...stage.found], [], `${size.join('x')} ${lang}`);
      await clean(stage);
    });
  }

  test('1화는 2화부터 5화의 것을 받지 않고, 정한 이름이 아닌 회차는 1화다', opt, async () => {
    for (const query of ['', 'ep=s1e01', 'ep=s1e06', 'ep=S1E02']) {   // 4화와 5화도 이야기판이 되었으므로 아직 없는 6화를 정하지 않은 이름으로 본다
      const stage = await (await stageFor({ host: {} })).enter(query);
      await stage.frame.waitForFunction(() => document.querySelector('#panel button'));
      assert.doesNotMatch((await stage.look()).tag, /EP\.0[2-9]/u);
      assert.deepEqual(stage.asked.filter((x) => /story\/|s1e0[2-9]|ep0[2-9]|화면조각/u.test(x) && !x.endsWith('fake-host.mjs')), [], query);
      assert.deepEqual((await stage.fake()).calls, []);
      await stage.close();
      open.splice(open.indexOf(stage), 1);
    }
  });
});
