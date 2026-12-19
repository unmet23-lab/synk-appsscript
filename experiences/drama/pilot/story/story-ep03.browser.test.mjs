// 3화 재생기를 실제 브라우저에서 눌러 본다(장 261217-LIFE-seoul-drama-ep3-play의 시험 계획: 재생기, 마지막 장면, 브라우저). 무대는 qa/stage.mjs다.
// 강의는 실제 world-lesson-s1e03.json이다. 가짜는 이야기 통로, 말하기 통로의 받아 적은 글, 학습 기록 문, 마이크뿐이다.
// 저장 결과마다의 말, 자판, 받아쓰기 한도처럼 2화와 같은 길은 story.browser.test.mjs가 보고, 여기서는 3화에서 새로 생긴 것과 3화 강의로 다시 볼 것을 본다.
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { STR } from '../strings.mjs';
import { readMs } from './flow.mjs';
import { closeBrowser, flaws, lessonFile, noBrowser, openStage, walk } from './qa/stage.mjs';

const skip = await noBrowser(), file = lessonFile('s1e03'), { lesson } = file;
const opt = { skip, timeout: 300_000 };                  // 컴퓨터가 붐벼도 멀쩡한 판이 시간이 모자라 깨진 것으로 나오지 않게 제 한도를 적는다
const RIVET = { call: '언니', team: 'rivet', addr: '언니' }, NOCTIN = { call: '누나', team: 'noctin', addr: '형' };
const open = [];
async function stageFor(options = {}) {
  const stage = await openStage({ ep: 's1e03', sound: 'none', orb: false, ...options, host: options.host === null ? null : { application: RIVET, ...options.host } });
  open.push(stage);
  stage.found = new Set();
  stage.look_ = async () => { for (const f of await flaws(stage)) stage.found.add(f); };
  return stage;
}
const go = (stage, options = {}) => walk(stage, { picks: ['pick-who'], ...options, each: async (now) => { await stage.look_(); return options.each?.(now); } });
async function close(stage) { await stage.close(); open.splice(open.indexOf(stage), 1); }
async function clean(stage) {
  assert.deepEqual([...stage.found], [], '화면의 흠');
  assert.deepEqual(stage.errors, [], '콘솔 오류');
  assert.deepEqual(stage.missing, [], '없는 파일');
  assert.deepEqual(stage.outside, [], '바깥으로 나간 요청');
  await close(stage);
}
after(async () => { for (const stage of open) await stage.close().catch(() => {}); await closeBrowser(); });

const items = (n) => lesson.scenes[n - 1].items;
const item = (id) => lesson.scenes.flatMap((s) => s.items ?? []).find((x) => x.id === id);
const spoken = (n, team = 'rivet') => items(n).filter((x) => x.type === 'actor').map((x) => ({ ...x, ...x.byTeam?.[team] }));
const mine = (n) => items(n).filter((x) => x.type === 'student').map((x) => x.id);
const flat = (list) => list.join(' ').replace(/\s+/gu, ' ');
const told = (seen) => flat(seen['#subs .told'] ?? []);
// index.html에 적힌 1화 꼬리표는 재생기가 뜨는 순간 3화 것으로 바뀐다
const tags = (seen) => { const first = 'EP.01 · Scene 2', all = seen['#epTag']; assert.ok(all.lastIndexOf(first) <= 0, '1화 꼬리표가 나왔다'); return all.filter((x) => x !== first); };
// 냉장고 문에 지금 붙은 것: 쪽지마다 [쓴 사람, 한국어], 그어진 글자, 문 글
const fridge = (stage) => stage.frame.evaluate(() => {
  const door = document.querySelector('.fridge');
  return door && { sign: door.querySelector('.sign .ko').textContent, notes: [...door.querySelectorAll('.note')].map((el) => [el.classList.contains('me') ? 'me' : 'neighbor', el.querySelector('.ko').textContent]), pen: [...door.querySelectorAll('.pen')].map((el) => el.textContent) };
});

describe('3화 재생기', { concurrency: 3 }, () => {
  for (const [dream, application, pick] of [['idol', RIVET, 'who'], ['actor', NOCTIN, 'thanks']]) {
    test(`처음부터 끝까지: ${dream === 'idol' ? '아이돌' : '배우'}로 오디션을 본 ${application.team} 팀, ${pick === 'who' ? '누구인지 밝힌다' : '고맙다고 하고 사 오라고 한다'}`, opt, async () => {
      const { team } = application, boards = [], calls_ = [];
      const stage = await (await stageFor({ orb: pick === 'who', host: { dream, application } })).enter();
      await go(stage, { picks: [`pick-${pick}`], each: async (now) => {
        if (now.view === 'fridge') boards.push({ gos: now.gos.filter((x) => x.startsWith('pick-')).length, ...await fridge(stage) });
        if (/통화 중/u.test(await stage.frame.evaluate(() => { const el = document.querySelector('#subs .who'); return el ? getComputedStyle(el, '::after').content : ''; }))) calls_.push(now.subs);
      } });
      const { calls, state, roads } = await stage.fake(), seen = await stage.seen(), records = await stage.records();
      // 저장: 장면마다 한 번씩 네 번, 꿈은 넘기지 않고, 지원서는 부르지 않는다
      assert.deepEqual(calls, [{ name: 'open' }, ...[5, 3, 0, 0].map((said, i) => ({ name: 'sceneEnd', scene: i + 1, said })), { name: 'finish', t2: true, tr: true }]);
      assert.deepEqual([state.done, state.counted], [true, 0]);
      // 말한 줄: 내 줄 여덟, 다시 하기 한 줄, 처음 보는 대사 둘. 일부러 틀린 말은 보내지도 기록하지도 않는다
      const order = [...mine(1), ...mine(2), 's1e03-6', 's1e03-t1', 's1e03-t2'];
      assert.deepEqual(stage.takes.map((t) => t.line), order);
      assert.ok(stage.takes.every((t) => t.version === file.linesVersion));
      assert.deepEqual(records.filter((r) => r.shown).map((r) => r.shown), order, '말한 줄이 모두 학습 기록에 남는다');
      assert.deepEqual(records.filter((r) => r.set).map((r) => r.set), [11], '한 판에 보일 줄은 열하나다');
      assert.ok(!JSON.stringify([stage.takes, records]).includes('s1e03-wrong'));
      // 상대 대사가 대본 차례로 다 나오고, 전화를 먼저 받는 사람은 낸 팀의 리더다
      let at = 0;
      const all = flat(seen['#subs .ko']);
      for (const x of [1, 2, 4].flatMap((n) => spoken(n, team))) { const i = all.indexOf(x.text, at); assert.ok(i >= 0, `차례대로 나오지 않았다: ${x.text}`); at = i + 1; }
      const label = (who) => lesson.speakers[`leader-${who}`].label, rival = team === 'rivet' ? 'noctin' : 'rivet';
      assert.ok(seen['#subs .who'].includes(label(team)) && !seen['#subs .who'].includes(label(rival)), `${label(team)}이 받아야 한다`);
      assert.deepEqual(seen['#subs[data-call] .who'], [label(team), lesson.speakers.jung.label], '통화 표시는 전화로 들리는 두 사람에게만 붙는다');
      assert.ok(calls_.length >= 2 && calls_.every((text) => /밥부터|자리가 났어요/u.test(text)), `통화 중이라고 적힌 자막 ${calls_}`);
      // 빈 연습실의 지문은 첫 오디션의 꿈대로다
      const room = item('practice-room').byDream;
      assert.ok(told(seen).includes(flat([room[dream].ko])) && !told(seen).includes(flat([room[dream === 'idol' ? 'actor' : 'idol'].ko])));
      // 냉장고: 쪽지가 하나씩 늘고, 빨간 줄은 옆방이 고친 뒤부터 「꺼」 한 글자에만 있고, 고르는 동안에도 쪽지가 보인다
      const [first, reply] = [item('fridge-notes'), items(3).at(-1).options.find((o) => o.id === pick).items];
      const notes = [['me', first.notes[0].text], ['neighbor', item('fridge-answer').notes[0].text], ['me', reply[0].notes[0].text]];
      assert.deepEqual(boards.map((b) => [b.notes.length, b.gos, b.pen.join('')]), [[1, 0, ''], [2, 0, '꺼'], [2, 2, '꺼'], [3, 0, '꺼']]);
      assert.deepEqual(boards.at(-1).notes, notes);
      assert.ok(boards.every((b) => b.sign === first.door.text));
      assert.ok(told(seen).includes(flat([reply[1].caption.ko])));
      const other = items(3).at(-1).options.find((o) => o.id !== pick).items;
      assert.ok(!told(seen).includes(flat([other[1].caption.ko])) && !seen['.fridge .ko'].includes(other[0].notes[0].text), '고르지 않은 답장이 나왔다');
      assert.ok(seen['.bubble .ko'].includes(item('chat-mirror').messages[0].text));
      assert.deepEqual(tags(seen), ['EP.03', 'EP.03 Scene 1', 'EP.03 Scene 2', 'EP.03 Scene 3', 'EP.03 Scene 4', 'EP.03 Scene 5', 'EP.03 Today']);
      assert.ok(!/사라|SARA|몽골/u.test(JSON.stringify([calls, stage.takes, records])), '이름이나 나라가 나갔다');
      // 끝 화면: 높이는 네 줄과 4화 예고가 있고, 「내 길로」 하나로 닫고, 저절로 넘어가지 않는다
      await stage.waitFor((now) => now.gos.includes('road'));
      const end = await stage.frame.locator('.today').innerText();
      for (const text of [...lesson.card.lines.map((x) => x.text), lesson.next.title.ko, lesson.next.line.ko]) assert.ok(flat([end]).includes(flat([text])), text);
      await new Promise((res) => { setTimeout(res, 2000); });
      const still = await stage.look();
      assert.deepEqual([still.wrap, still.gos, roads], [true, ['road'], 0]);
      await stage.look_();
      await stage.click('road');
      assert.equal((await stage.fake()).roads, 1);
      // 받은 강의는 3화 것 하나다
      assert.deepEqual(stage.asked.filter((x) => /world-lesson|화면조각/u.test(x)), ['experiences/drama/pilot/world-lesson-s1e03.json']);
      await clean(stage);
    });
  }

  test('다섯 자리에서 이어서 한다: 열린 장면의 처음부터이고, 냉장고 쪽지도 그 장면의 처음 모습이다', opt, async () => {
    for (const n of [2, 3, 4, 5]) {
      const stage = await (await stageFor({ host: { scene: n, dream: 'actor' } })).enter();
      assert.equal((await stage.waitFor((now) => now.gos.includes('resume'))).tag, 'EP.03');
      const boards = [];
      await go(stage, { until: (now) => (n < 5 ? now.tag === `EP.03 Scene ${n + 1}` : now.wrap), each: async (now) => { if (now.view === 'fridge') boards.push((await fridge(stage)).notes.length); } });
      const { calls } = await stage.fake(), seen = await stage.seen();
      assert.equal(tags(seen)[1], `EP.03 Scene ${n}`);
      for (const { text } of [1, 2].filter((x) => x < n).flatMap((x) => spoken(x)).filter((x) => n < 5 || x.id !== 'ep03-seoha-03')) assert.ok(!flat(seen['#subs .ko'] ?? []).includes(text), `${n}번에서 열었는데 앞 장면의 대사가 나왔다: ${text}`);
      if (n < 5) assert.equal(calls.find((c) => c.name === 'sceneEnd').scene, n);
      else assert.deepEqual(stage.takes.map((t) => t.line), ['s1e03-6', 's1e03-t1', 's1e03-t2'], '마지막 장면만 열어도 세 줄이 나온다');
      if (n === 3) {
        assert.deepEqual(boards, [1, 2, 2, 3]);
        // 같은 장면을 닫았다가 다시 열면 쪽지 하나에서 다시 시작한다
        await stage.page.evaluate(() => { window.fake.state.scene = 3; });
        await stage.leave();
        await stage.enter();
        await go(stage, { until: (now) => now.view === 'fridge' });
        assert.deepEqual((await fridge(stage)).notes.map(([from]) => from), ['me']);
      }
      await clean(stage);
    }
  });

  test('일부러 틀린 내 말: 내 카드로 보이지만 마이크가 없고, 소리가 있으면 들려준 뒤 저절로 넘어간다', opt, async () => {
    // 다른 줄의 소리는 모두 비우고, 이 줄의 소리만 그대로 둔다(1.6초). 깨진 소리는 2화 소리 하나를 이 자리에 놓고 그것만 못 받게 한다
    // (모든 소리를 막으면 앞 줄이 먼저 「소리를 못 들려줬다」고 한 번 알리므로 이 카드에서는 다시 알리지 않는다)
    const patch = (audio) => (l) => { l.lesson.scenes[1].items.find((x) => x.type === 'self').audio = audio; return l; };
    for (const [sound, audio, auto] of [['none', null, false], ['all', item('s1e03-wrong').audio, true], ['broken', 'media/ep02-jiho-01.mp3', false]]) {
      const stage = await (await stageFor({ sound: 'none', patch: patch(audio), host: { scene: 2 }, miss: sound === 'broken' ? { 'ep02-jiho-01.mp3': 99 } : {} })).enter();
      await go(stage, { until: (now) => now.subs.includes('따뜻한 아메리카노'), limit: 60000 });
      await stage.click('next');
      const card = stage.frame.locator('#panel .turn.self');
      await card.waitFor({ timeout: 8000 });
      const shownAt = Date.now();
      const now = await stage.look();
      assert.equal(now.orb, null, '마이크가 켜져 있다');
      assert.equal(await stage.frame.locator('#mic').isVisible(), false);
      assert.ok(now.gos.every((x) => ['next', 'replay'].includes(x)), `넘기기 말고 다른 단추가 있다: ${now.gos}`);
      const text = await card.innerText();
      for (const part of ['커피 나오셨습니다!', 'Your coffee has arrived!', item('s1e03-wrong').how.ko]) assert.ok(text.includes(part), part);
      // 카드는 유리 판 위에 있다(판을 걷는 것은 다음으로만 있는 줄이다)
      assert.equal(await stage.frame.locator('#panel').evaluate((el) => el.classList.contains('bare')), false);
      await stage.look_();
      if (sound === 'broken') { await stage.waitFor((x) => x.gos.includes('replay')); assert.match(await card.innerText(), /소리/u); await stage.look_(); }
      if (auto) {
        await stage.waitFor((x) => x.subs.includes('커피님이 나오셨네요'), { what: '소리가 끝난 뒤의 정 실장' });
        // 소리는 1.6초뿐이라, 예전처럼 소리가 끝나고 0.7초 뒤에 넘어가면 2.3초다. 한국어와 뜻을 읽을 시간만큼은 남아야 한다
        const stayed = Date.now() - shownAt, need = readMs('커피 나오셨습니다!') + readMs('Your coffee has arrived!');
        assert.ok(stayed >= need - 400, `카드가 ${stayed}ms 만에 넘어갔다(읽을 시간 ${need}ms)`);
      } else { await stage.click('next'); await stage.waitFor((x) => x.subs.includes('커피님이 나오셨네요')); }
      assert.deepEqual([stage.takes, (await stage.records()).filter((r) => r.shown || r.help)], [[], []], '판정이나 기록이 남았다');
      stage.missing.length = 0;
      await clean(stage);
    }
  });

  test('냉장고 쪽지의 손글씨 글꼴은 냉장고 장면보다 먼저 와 있고, 냉장고가 없는 2화는 받지 않는다', opt, async () => {
    const pen = (stage) => stage.frame.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/["']/gu, '') === 'Fridge Pen').map((f) => f.status));
    for (const [ep, want] of [['s1e03', 'loaded'], ['s1e02', 'unloaded']]) {
      const stage = await (await stageFor({ ep })).enter();
      await stage.waitFor((now) => now.gos.includes('start') || now.gos.includes('resume'));
      for (let left = 40; left && (await pen(stage))[0] === 'loading'; left -= 1) await new Promise((res) => { setTimeout(res, 100); });
      assert.deepEqual(await pen(stage), [want], ep);
      await clean(stage);
    }
  });

  test('하린이 올린 연습실 사진은 말풍선 안에 보이고, 아직 없으면 자리를 비워 두지 않는다', opt, async () => {
    for (const photo of ['media/ep02-still-01.webp', null]) {
      for (const [size, lang] of [[[390, 780], 'ko'], [[320, 568], 'mn']]) {
        const stage = await (await stageFor({ size, lang, host: { scene: 2 }, patch: (l) => { l.lesson.scenes[1].items.find((x) => x.view === 'chat').messages[0].photo = photo; return l; } })).enter();
        await go(stage, { until: (now) => now.view === 'phone' && now.gos.includes('next') });
        const shown = await stage.frame.evaluate(async () => {
          const img = document.querySelector('.bubble img, .say img, .story-layer[data-view="phone"] img.photo, .photo img');
          if (img && !img.complete) await new Promise((res) => { img.addEventListener('load', res, { once: true }); setTimeout(res, 4000); });
          const r = img?.getBoundingClientRect(), phone = document.querySelector('.story-layer[data-view="phone"] .phone, .story-layer .phone')?.getBoundingClientRect();
          return { img: !!img, natural: img?.naturalWidth ?? 0, inside: !img || !phone || (r.left >= phone.left && r.right <= phone.right), alt: img?.getAttribute('alt') ?? null };
        });
        assert.equal(shown.img, !!photo);
        if (photo) { assert.ok(shown.natural > 0 && shown.inside, JSON.stringify(shown)); assert.equal(typeof shown.alt, 'string'); }
        await stage.look_();
        await clean(stage);
      }
    }
  });

  test('시작하지 못하는 까닭마다 3화의 말과 갈 곳을 보인다', opt, async () => {
    for (const [reason, again, text] of [['앞화안마침', false, /2화를 마치면 3화가 열려요/u], ['저장못함', true, /3화를 시작하지 못했어요/u], ['불러오는중', true, /\S/u], ['고를것있음', false, /\S/u]]) {
      const stage = await (await stageFor({ host: { answers: { open: [reason, 'ok'] } } })).enter();
      assert.deepEqual((await stage.waitFor((x) => x.gos.includes('road'))).gos, again ? ['retry', 'road'] : ['road'], reason);
      const lead = await stage.frame.locator('#panel .lead').innerText();
      assert.match(lead, text);
      assert.doesNotMatch(lead, /2화를 시작/u);
      await stage.look_();
      if (again) { await stage.click('retry'); await stage.waitFor((x) => x.gos.includes('start')); }
      await clean(stage);
    }
    const alone = await (await stageFor({ host: null })).enter();
    await alone.waitFor((x) => x.gos.includes('road'));
    assert.equal(await alone.frame.locator('[data-go="road"]').getAttribute('href'), '../?seoul=road');
    assert.match(await alone.frame.locator('#panel .lead').innerText(), /3화/u);
    await clean(alone);
    const lost = await (await stageFor({ miss: { 'world-lesson-s1e03.json': 1 } })).enter();
    await lost.waitFor((x) => x.gos.includes('retry'));
    assert.deepEqual((await lost.fake()).calls, []);
    await lost.click('retry');
    await lost.waitFor((x) => x.gos.includes('start'));
    assert.equal((await lost.fake()).calls.length, 1);
    await clean(lost);
  });

  test('저장이 안 돼도 이야기는 끝까지 가고, 마침을 못 적었으면 저장했다고 하지 않는다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 3, answers: { sceneEnd: false, finish: ['failed', 'device'] } } })).enter();
    await go(stage, { picks: ['pick-thanks'] });
    await stage.waitFor((now) => now.gos.includes('save-again'));
    const row = () => stage.frame.locator('.save-row').innerText();
    assert.match(await row(), /아직 저장하지 못했어요/u);
    await stage.look_();
    await stage.click('save-again');
    await stage.waitFor((now) => now.gos.includes('road'));
    assert.match(await row(), /기기/u);
    assert.deepEqual((await stage.fake()).calls.map((c) => c.name), ['open', 'sceneEnd', 'sceneEnd', 'finish', 'finish']);
    await clean(stage);
    for (const [name, scene] of [['sceneEnd', 3], ['finish', 5]]) {
      const other = await (await stageFor({ host: { scene, answers: { [name]: 'changed' } } })).enter();
      const end = (now) => now.gos.length === 1 && now.gos[0] === 'road' && !now.wrap;
      await go(other, { until: end });
      assert.equal(await other.frame.locator('[data-go="road"]').getAttribute('href'), '../?seoul=road', `${name}에서 계정이 바뀌었다`);
      await clean(other);
    }
  });

  for (const [scene, line, wrong, want] of [[2, 's1e03-6', '주문하신 커피 나왔어. 맛있게 먹어.', /'-요'나 '-습니다'로 끝내요/u], [2, 's1e03-7', '우리요? 제 엄마는 아니잖아요.', /친구에게는/u], [1, 's1e03-4', '미안해. 잠깐 기다려.', /'요'를 붙여 말해요/u]]) {
    test(line + '에서 막히면 마지막 장면에서 그 줄을, 듣는 사람에 맞는 안내와 함께 다시 한다', opt, async () => {
      let spoiled = 3;                                        // 되묻고 모범을 들려줘도 틀린 채 지나간 줄이 막힌 줄이다
      const stage = await (await stageFor({ host: { scene }, speaking: { hear: (id) => (id === line && spoiled-- > 0 ? wrong : null) } })).enter();
      await go(stage, { until: (now) => now.gos.includes('again-start') });
      const card = await stage.frame.locator('#panel').innerText();
      assert.ok(flat([card]).includes(item(line).text), `${line}을 다시 한다\n${card}`);
      assert.match(card, want);
      assert.match(card, /상대가 먼저 말해요/u);
      await stage.look_();
      await go(stage, { until: (now) => now.wrap });
      assert.equal(stage.takes.filter((t) => t.line === line).length, 4, '이야기에서 세 번, 마지막 장면에서 한 번');
      await clean(stage);
    });
  }

  test('도중에 화면 언어를 바꾸면 새 화면들의 글도 그 자리에서 바뀌고, 이야기는 다시 돌지 않는다', opt, async () => {
    const stage = await (await stageFor({ lang: 'mn', host: { scene: 2, application: NOCTIN } })).enter();
    const cyr = /[А-Яа-яӨөҮү]/u, flipped = new Set();
    const words = () => stage.frame.evaluate(() => {
      const call = document.querySelector('#subs[data-call] .who'), text = (at) => [...document.querySelectorAll(at)].map((el) => el.textContent).join(' ');
      return { self: text('.turn.self .k b'), fridge: document.querySelector('.fridge')?.getAttribute('aria-label') ?? '', gloss: text('.fridge .gloss'), choice: text('.pick .lead'), call: call ? getComputedStyle(call, '::after').content : '', tag: document.querySelector('#epTag').textContent };
    });
    await go(stage, { until: (now) => now.tag === 'EP.03 Scene 5', each: async (now) => {
      const before = await words(), kind = before.self ? 'self' : before.choice ? 'choice' : before.fridge ? 'fridge' : before.call ? 'call' : null;
      if (!kind || flipped.has(kind)) return;
      const where = JSON.stringify([now.gos, now.tag, now.view]), notes = (await fridge(stage))?.notes ?? null;
      await stage.frame.locator('#langBtn').click();
      const ko = await words();
      await stage.look_();
      await stage.frame.locator('#langBtn').click();
      const back = await words(), after = await stage.look();
      flipped.add(kind);
      assert.match(before[kind], cyr, `${kind}의 몽골어`);
      assert.notEqual(ko[kind], before[kind], `${kind}의 글이 그대로다`);
      assert.equal(back[kind], before[kind]);
      assert.match(ko.tag, /^3화 \S/u);
      assert.match(back.tag, /^3-р анги \S/u);
      if (kind === 'fridge') assert.ok(cyr.test(before.gloss) && ko.gloss === before.gloss, '쪽지의 뜻은 학습자의 말 그대로다(2화와 같은 약속: 화면 언어는 이름표와 안내만 바꾼다)');
      assert.equal(JSON.stringify([after.gos, after.tag, after.view]), where, '언어를 바꾸니 자리가 달라졌다');
      assert.deepEqual((await fridge(stage))?.notes ?? null, notes, '언어를 바꾸니 쪽지가 달라졌다');
    } });
    assert.deepEqual([...flipped].sort(), ['call', 'choice', 'fridge', 'self']);
    await clean(stage);
  });

  test('새 화면들도 자판만으로 지나간다', opt, async () => {
    const stage = await (await stageFor({ host: { scene: 2 } })).enter();
    const { page } = stage, far = [];
    await stage.frame.locator('body').press('Tab');
    const at = () => stage.frame.evaluate(() => document.activeElement?.dataset?.go ?? (document.activeElement?.id || null));
    async function reach(want) {
      for (let i = 0; i < 40; i += 1) { if (await at() === want) return i; await page.keyboard.press('Tab'); }
      throw new Error(`자판으로 닿지 않는다: ${want} ${JSON.stringify(await stage.look())}`);
    }
    Object.assign(stage, {
      click: async (name) => { const n = await reach(name); if (n > 3) far.push([name, n]); await page.keyboard.press('Enter'); },
      speak: async () => {
        await reach('orbBtn');
        await page.keyboard.press('Enter');
        await stage.frame.waitForFunction(() => document.body.classList.contains('is-recording'), null, { timeout: 8000 });
        await new Promise((res) => { setTimeout(res, 800); });
        await page.keyboard.press('Enter');
      },
    });
    await go(stage, { picks: ['pick-thanks'], until: (now) => now.tag === 'EP.03 Scene 5' });
    assert.deepEqual(far, [], '주 단추가 초점에서 멀다');
    await clean(stage);
  });

  test('움직임을 줄이면 빨간 줄과 쪽지가 멈춘 채 보이고, 줄이지 않아도 같은 글이 다 온다', opt, async () => {
    const run = async (motion) => {
      const stage = await (await stageFor({ motion, host: { scene: 3 } })).enter();
      let moving = 0;
      const strokes = [];
      await go(stage, { until: (now) => now.tag === 'EP.03 Scene 5', each: async (now) => {
        moving += await stage.frame.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().duration ?? 0) > 50).length);
        if (now.view === 'fridge' && (await fridge(stage)).pen.length) {
          await new Promise((res) => { setTimeout(res, 900); });                // 긋는 움직임이 끝난 모습을 잰다
          strokes.push(await stage.frame.evaluate(() => { const el = document.querySelector('.fridge .pen .stroke'), r = el.getBoundingClientRect(), p = el.parentElement.getBoundingClientRect(); return { wide: r.width >= p.width * .8, over: r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top, color: getComputedStyle(el).backgroundColor }; }));
        }
      } });
      const seen = await stage.seen();
      await clean(stage);
      return { moving, strokes, notes: seen['.fridge .ko'], told: seen['#subs .told'] };
    };
    const still = await run(false), moved = await run(true);
    assert.equal(still.moving, 0);
    assert.ok(moved.moving > 0);
    for (const { strokes } of [still, moved]) { assert.ok(strokes.length >= 1); for (const x of strokes) assert.deepEqual([x.wide, x.over], [true, true], '「꺼」 위에 그어져 있다'); }
    assert.deepEqual([...new Set(still.notes)].sort(), [...new Set(moved.notes)].sort());
    assert.deepEqual(still.told, moved.told);
  });

  // 작은 휴대폰을 가로로 눕힌 크기다. 새로 붙은 쪽지가 단추 뒤로 들어가거나 판 밖에 있으면 읽을 수 없다.
  test('눕힌 휴대폰의 낮은 화면에서도 새로 붙은 쪽지가 보인다', opt, async () => {
    for (const lang of ['ko', 'mn']) {
      const stage = await (await stageFor({ size: [568, 320], lang, host: { scene: 3 } })).enter();
      let seen = 0;
      await walk(stage, { picks: ['pick-thanks'], until: (now) => now.tag === 'EP.03 Scene 4', each: async (now) => {
        if (now.view !== 'fridge') return;
        await new Promise((res) => { setTimeout(res, 500); });
        seen += 1;
        assert.deepEqual((await flaws(stage)).filter((x) => /쪽지|냉장고/u.test(x)), [], `${lang} ${seen}번째`);
      } });
      assert.ok(seen >= 3);
      await close(stage);
    }
  });

  for (const [size, lang, dream, application, pick] of [[[320, 640], 'mn', 'actor', NOCTIN, 'thanks'], [[390, 780], 'en', 'idol', RIVET, 'thanks'], [[1440, 900], 'ko', 'actor', NOCTIN, 'who']]) {
    test(size[0] + 'px ' + lang + ' 화면에서 넘치거나 잘리거나 가린 글이 없다', opt, async () => {
      const stage = await (await stageFor({ size, lang, orb: true, host: { dream, application } })).enter();
      await go(stage, { picks: [`pick-${pick}`] });
      await stage.waitFor((now) => now.gos.includes('road'));
      await stage.look_();
      assert.deepEqual([...stage.found], [], `${size.join('x')} ${lang}`);
      await clean(stage);
    });
  }

  // 12-17: 리눅스 시험 서버의 넓은 글꼴에서 2화 3번 장면의 몽골어 이름이 320 너비에 1px 모자라 잘렸다. 3화의 몽골어 이름은 더 길다.
  test('320 너비의 위 띠: 2화부터 5화까지 장면 이름이 세 언어 모두, 글꼴이 넓은 기기에서도 여유 10px을 두고 들어간다', opt, async () => {
    for (const ep of ['s1e02', 's1e03', 's1e04', 's1e05']) for (const lang of ['ko', 'en', 'mn']) {
      const { lesson: one } = lessonFile(ep), { epNo, wrapTitle } = STR[lang];
      const names = [...new Set([one.title[lang], ...one.scenes.map((s) => s.title[lang]), wrapTitle])].map((name) => [epNo(Number(ep.slice(-1))), name]);
      const stage = await (await stageFor({ ep, size: [320, 640], lang })).enter();
      await stage.waitFor((now) => now.gos.includes('start') || now.gos.includes('resume'));
      for (const font of [null, 'Verdana, "DejaVu Sans"']) {
        const rows = await stage.frame.evaluate(({ names, font }) => {
          if (font) document.documentElement.style.setProperty('--sans', `'Pilot Inter', 'Pilot SUIT', ${font}, sans-serif`);
          const ep = document.querySelector('#epTag'), chip = document.querySelector('#langBtn'), tools = document.querySelector('.tools'), top = document.querySelector('.top');
          return names.map(([no, name]) => {
            const b = Object.assign(document.createElement('b'), { textContent: no }), span = Object.assign(document.createElement('span'), { textContent: name });
            ep.replaceChildren(b, ' ', span);
            const range = document.createRange();
            range.selectNodeContents(span);
            const text = range.getBoundingClientRect(), room = tools.getBoundingClientRect().left - 8, box = top.getBoundingClientRect(), c = chip.getBoundingClientRect();
            // 12-19부터 진행 띠는 맨 위 가장자리에 있다. 두 줄이 된 이름도 그 아래에서 시작해 띠에 닿지 않아야 한다
            return { name: `${no} ${name}`, slack: room - text.right, cut: span.scrollWidth > span.clientWidth + 1, band: box.bottom, chip: [Math.round(c.top), Math.round(innerWidth - c.right)], clear: text.top >= document.querySelector('#prog').getBoundingClientRect().bottom };
          });
        }, { names, font });
        for (const x of rows) {
          assert.ok(x.slack >= 10 && !x.cut, `${lang} ${font ?? '이 PC 글꼴'} 「${x.name}」 여유 ${x.slack.toFixed(1)}px${x.cut ? ' 잘림' : ''}`);
          assert.ok(x.band <= 67.5 + 14 && x.clear, `「${x.name}」에서 위 띠가 높아졌거나 이름이 진행 띠에 닿는다 ${JSON.stringify(x)}`);
        }
        assert.equal(new Set(rows.map((x) => String(x.chip))).size, 1, '이름에 따라 언어 단추가 움직인다');
      }
      // 언어 단추와 그 아래 「내 말 글로 보기」는 8px 떨어져 있다. 누르는 자리는 그 한가운데에서 나뉘어, 언어 단추 바로 아래를 눌러도 다른 단추가 눌리지 않는다(12-19 교차 검수 A1)
      const taps = await stage.frame.evaluate(() => {
        const lang = document.querySelector('#langBtn'), note = document.querySelector('#analysisChip');
        Object.assign(note, { hidden: false, disabled: false });
        note.textContent ||= 'Aa';
        const a = lang.getBoundingClientRect(), b = note.getBoundingClientRect(), hit = (y) => document.elementFromPoint(a.right - 6, y)?.id;
        const tall = (id) => Array.from({ length: 120 }, (_, y) => hit(y + .5)).filter((x) => x === id).length;
        return { near: [hit(a.bottom + 3), hit(b.top - 3)], lang: tall('langBtn'), note: tall('analysisChip') };
      });
      assert.deepEqual(taps.near, ['langBtn', 'analysisChip'], JSON.stringify(taps));
      assert.ok(taps.lang >= 43 && taps.note >= 24, `누르는 자리가 낮다 ${JSON.stringify(taps)}`);   // 320 너비의 첫 화면은 아래 판이 높아 글로 보기의 아래쪽 몇 px이 판에 든다
      await close(stage);
    }
  });
});
