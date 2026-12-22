// 4화와 5화 재생기를 실제 브라우저에서 눌러 본다(장 261219-LIFE-seoul-drama-ep4-5-play, 일꾼 계약 experiences/drama/qa/4화5화재생-20261219/계약.md 3절). 무대는 qa/stage.mjs다.
// 꼴마다의 재생(통화, 1:1 문자, 속말, 유리벽 너머, 대본 한 쪽, 해 보는 30초, 고친 대사 고르기, 합격 전화와 다리, 시즌 목표, 방, 멤버 색)과 5화 통로의 문 넷은
// 시험용 작은 강의(qa/sample-lessons.mjs)로 본다. 진짜 강의(world-lesson-s1e04.json, s1e05.json)가 있으면 그것으로도 처음부터 끝까지 지난다.
// 2화와 3화에서 함께 쓰는 길(저장 결과마다의 말, 자판, 받아쓰기 한도)은 story.browser.test.mjs와 story-ep03.browser.test.mjs가 본다.
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { closeBrowser, flaws, hasLesson, lessonFile, noBrowser, openStage, walk } from './qa/stage.mjs';
import { sampleLesson } from './qa/sample-lessons.mjs';
import { WORDS } from './words.mjs';
import { dramaLines, readEpisodes } from '../../../../tools/build-world-speaking-talk.mjs';

const skip = await noBrowser();
const opt = { skip, timeout: 420_000 };
const bank = new Map(dramaLines(await readEpisodes()).map((line) => [line.id, line]));
const base = JSON.parse(readFileSync(new URL('../world-lesson-s1e03.json', import.meta.url), 'utf8'));
const SAMPLE = { s1e04: sampleLesson('s1e04', { base, bank }), s1e05: sampleLesson('s1e05', { base, bank }) };
const RIVET = { call: '언니', team: 'rivet', addr: '언니' }, NOCTIN = { call: '누나', team: 'noctin', addr: '형' };
const ko = WORDS.ko;
const open = [];
async function stageFor(ep, options = {}) {
  const stage = await openStage({ ep, lesson: options.real ? null : SAMPLE[ep], sound: 'none', orb: false, ...options, host: { application: RIVET, ...options.host } });
  open.push(stage);
  stage.found = new Set();
  stage.look_ = async () => { for (const f of await flaws(stage)) stage.found.add(`${(await stage.look()).tag} ${f}`); };
  return stage;
}
// 멤버 색은 고른 뒤에도 색 단추가 그대로 있으므로 「정하기」(고르기 전에는 꺼져 있어 누를 수 없다)를 먼저 찾는다
const go = (stage, options = {}) => walk(stage, { limit: 360000, ...options, picks: ['color-ok', ...(options.picks ?? [])], each: async (now) => { await stage.look_(); return options.each?.(now); } });
async function clean(stage) {
  assert.deepEqual([...stage.found], [], '화면의 흠');
  assert.deepEqual(stage.errors, [], '콘솔 오류');
  assert.deepEqual(stage.missing, [], '없는 파일');
  assert.deepEqual(stage.outside, [], '바깥으로 나간 요청');
  await stage.close(); open.splice(open.indexOf(stage), 1);
}
after(async () => { for (const stage of open) await stage.close().catch(() => {}); await closeBrowser(); });
const flat = (list) => (list ?? []).join(' ').replace(/\s+/gu, ' ');
const names = (calls) => calls.map((c) => c.name);
const ROOM_CALLS = ['pass', 'roomInvite', 'roomDone', 'memberColor'];
// 지금 방 화면: 방 이름, 인원, 줄마다 [쓴 쪽, 글], 얼굴 그림 주소
const roomNow = (stage) => stage.frame.evaluate(() => {
  const glass = document.querySelector('.glass.room');
  if (!glass) return null;
  return { title: glass.querySelector('.room b').firstChild.textContent, count: glass.querySelector('.count').textContent,
    rows: [...glass.querySelectorAll('.says > *')].map((el) => [el.dataset.from, el.querySelector('.title')?.textContent ?? el.querySelector('.ko, span')?.textContent ?? '']),
    faces: [...glass.querySelectorAll('img.face')].map((img) => [img.getAttribute('src'), img.naturalWidth > 0]), heads: glass.querySelectorAll('.say.member:not(.cont)').length };
});

describe('4화와 5화 재생기', { concurrency: 3 }, () => {
  for (const size of [[390, 844], [1440, 900]]) {
    test(`5화 처음부터 끝까지(${size[0]}): 아이돌 문의 리벳 팀, 고친 대사는 둘째 후보, 멤버 색은 레몬`, opt, async () => {
      const stage = await (await stageFor('s1e05', { size })).enter();
      // 인원 숫자가 바뀌는 차례를 적는다(움직임을 줄인 화면에서는 초대 알림과 함께 바로 바뀌어 화면을 볼 틈이 없다)
      await stage.frame.evaluate(() => { window.counts = []; new MutationObserver((list) => { for (const m of list) if (m.target.classList?.contains('count')) window.counts.push([...m.removedNodes].map((n) => n.textContent).join(''), [...m.addedNodes].map((n) => n.textContent).join('')); }).observe(document.body, { subtree: true, childList: true }); });
      const rooms = [], goals = [];
      await go(stage, { picks: ['pick-2', 'color-lemon'], each: async (now) => {
        if (now.view === 'phone' && await stage.frame.locator('.glass.room').count()) rooms.push(await roomNow(stage));
        if (await stage.frame.locator('#subs .goal').count()) goals.push(await stage.frame.locator('#subs .goal').innerText());
      } });
      const { calls, state } = await stage.fake(), seen = await stage.seen(), records = await stage.records();
      // 2장면에서 고른 고친 대사는 6화가 다시 부르도록 그 자리에서 통로에 적는다
      // 저장 차례: 장면 다섯 → 합격 → 장면 여섯 → 방 초대 → 방 첫 대화 → 멤버 색 → 장면 일곱 → 마침
      assert.deepEqual(calls.filter((c) => c.name === 'ownLine').map((c) => c.id), ['s1e05-a3-c2']);
      assert.deepEqual(names(calls), ['open', 'sceneEnd', 'ownLine', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'pass', 'sceneEnd', 'sceneEnd', 'roomInvite', 'roomDone', 'memberColor', 'sceneEnd', 'finish']);
      assert.deepEqual(calls.filter((c) => c.name === 'sceneEnd').map((c) => [c.scene, c.said]), [[1, 1], [2, 3], [3, 1], [4, 2], [5, 1], [6, 2], [7, 4]]);
      assert.deepEqual(calls.find((c) => c.name === 'roomDone').model, Object.fromEntries(['s1e05-8', 's1e05-9', 's1e05-10', 's1e05-11'].map((id) => [id, bank.get(`${id}:idol.eonni.rivet`).line])));
      assert.deepEqual([state.door, state.memberColor, state.done], ['idol', 'lemon', true]);
      // 판정은 칸 id와 고른 후보 id로 보내고, 학습 기록에는 줄 id로 남는다
      const sent = ['s1e05-1', 's1e05-a1', 's1e05-a2', 's1e05-a3-c2', 's1e05-2', 's1e05-3', 's1e05-4', 's1e05-5', 's1e05-7', 's1e05-6', ...['8', '9', '10', '11'].map((n) => `s1e05-${n}:idol.eonni.rivet`), 's1e05-2', 's1e05-t1', 's1e05-t2'];
      assert.deepEqual(stage.takes.map((t) => t.line), sent);
      assert.deepEqual(records.filter((r) => r.shown).map((r) => r.shown), sent.map((id) => id.replace(/:.*/u, '')));
      assert.deepEqual(records.filter((r) => r.set).map((r) => r.set), [17]);
      // 고른 후보가 대본의 고친 줄이 되고, 원래 줄에는 연필이 그어진다
      assert.ok(flat(seen['.sline.revised .ko']).includes(bank.get('s1e05-a3-c2').line));
      assert.ok(flat(seen['.sline.struck .ko']).includes('서울 생활은 매우 만족스럽습니다.'));
      // 다리 줄은 방향이 없어 나오지 않고, 시즌 목표는 아이돌 문의 글이다
      assert.ok(!flat(seen['#subs .ko']).includes('결국'), '방향이 없는 다리 줄이 나왔다');
      assert.deepEqual([...new Set(goals)], ['봄 축제 무대에서 팀과 함께 데뷔하기']);
      // 방: 이름은 팀, 인원은 4에서 5, 초대 알림에 내 이름, 멤버 얼굴은 PULSE 얼굴, 내 답 넷이 방에 남는다
      const last = rooms.at(-1);
      assert.equal(last.title, '리벳');
      assert.deepEqual([await stage.frame.evaluate(() => window.counts), last.count], [['4', '5'], '5'], '인원이 4에서 5로 바뀌지 않았다');
      assert.deepEqual(last.rows[0], ['sys', '카린 님이 사라 님을 초대했습니다.']);
      assert.deepEqual(last.rows.filter(([from]) => from === 'me').map(([, text]) => text), ['8', '9', '10', '11'].map((n) => bank.get(`s1e05-${n}:idol.eonni.rivet`).line));
      // 얼굴과 이름은 메신저처럼 한 사람이 이어 보낸 말의 첫 줄에만 있다(내 말 뒤에 다시 말하면 다시 붙는다). 얼굴은 리벳 넷의 PULSE 얼굴이다
      assert.equal(last.faces.length, last.heads);
      assert.deepEqual([...new Set(last.faces.map(([src]) => src.replace(/^.*\//u, '')))].sort(), ['F08.webp', 'F12.webp', 'F13.webp', 'F14.webp']);
      assert.ok(last.faces.every(([, ok]) => ok), '얼굴 그림이 깨졌다');
      assert.ok(flat(seen['.notice-card .title']).includes('우리 약속') && flat(seen['.doc-card .title']).includes('「안녕, 서울」 대본 1권'));
      assert.ok(flat(seen['#panel h2']).includes(ko.colorTitle) && flat(seen['#panel h2']).includes('레몬'));
      assert.ok(!/사라|SARA|몽골/u.test(JSON.stringify([calls.filter((c) => c.name !== 'roomDone'), stage.takes, records])), '이름이나 나라가 나갔다');
      await stage.waitFor((now) => now.gos.includes('road'));
      await stage.look_();
      await clean(stage);
    });
  }

  test('대본 한 쪽이 떠 있을 때 화면 언어를 바꾸면 고친 줄의 머리표도 그 자리에서 바뀐다', opt, async () => {
    const stage = await (await stageFor('s1e05', { lang: 'mn' })).enter(), mark = () => stage.frame.evaluate(() => document.querySelector('.paper.script .sline.revised .rev')?.textContent ?? null);
    let seen = null;
    await go(stage, { picks: ['pick-2'], until: () => seen !== null, each: async () => {
      const before = await mark();
      if (before === null || seen) return;
      await stage.frame.locator('#langBtn').click(); const korean = await mark();
      await stage.frame.locator('#langBtn').click(); seen = [before, korean, await mark()];
    } });
    assert.deepEqual(seen, [WORDS.mn.revised, ko.revised, WORDS.mn.revised]);
    await clean(stage);
  });

  test('5화 배우 문: 첫 오디션이 아이돌이면 다리 줄이 「배우로」이고, 방은 출연진 방이며 멤버 색을 고르지 않는다', opt, async () => {
    const stage = await (await stageFor('s1e05', { lang: 'en', host: { dream: 'actor', firstAudition: 'idol', application: NOCTIN } })).enter();
    const rooms = [];
    await go(stage, { picks: ['pick-3'], each: async (now) => { if (now.view === 'phone' && await stage.frame.locator('.glass.room').count()) rooms.push(await roomNow(stage)); } });
    const { calls, state } = await stage.fake(), seen = await stage.seen();
    assert.deepEqual(names(calls).filter((x) => ROOM_CALLS.includes(x)), ['pass', 'roomInvite', 'roomDone']);
    assert.deepEqual([state.door, state.memberColor, state.done], ['actor', null, true]);
    assert.ok(flat(seen['#subs .ko']).includes('결국 카메라 앞이구나.'), '다리 줄');
    assert.ok(flat(seen['#subs .goal']).includes('Make it through the first shoot'), '시즌 목표는 화면 언어로');
    assert.equal(rooms.at(-1).title, '「안녕, 서울」 출연진');
    assert.ok(!flat(seen['#panel h2']).includes(WORDS.en.colorTitle));
    assert.ok(stage.takes.some((t) => t.line === 's1e05-8:actor.hyeong.noctin') && stage.takes.some((t) => t.line === 's1e05-a3-c3'));
    assert.ok(rooms.at(-1).rows.some(([from, text]) => from === 'me' && text.startsWith('선배님, ')));
    await clean(stage);
  });

  test('방에서 부르는 말을 틀리면 무엇이라고 부를지 화면 언어로 보이고, 맞게 부르면 사라진다. 낮은 화면에서도 되묻는 말풍선이 보인다', opt, async () => {
    const lead = 's1e05-8:idol.eonni.rivet', stage = await (await stageFor('s1e05', { size: [320, 500], lang: 'mn', host: { scene: 7, door: 'idol' }, speaking: { hear: (id, n, text) => (id === lead && n === 0 ? text.replace('언니', '형') : text) } })).enter();
    // 멤버 말풍선이 붙고 조금 뒤에 방이 보이는지와 구가 서 있는지를 적는다
    await stage.frame.evaluate(() => { window.said = []; new MutationObserver((list) => { for (const n of list.flatMap((m) => [...m.addedNodes])) if (n.matches?.('.say.member')) setTimeout(() => window.said.push([n.querySelector('.ko')?.textContent, getComputedStyle(n).visibility]), 250); }).observe(document.body, { childList: true, subtree: true }); });
    const note = () => stage.frame.evaluate(() => document.querySelector('.call-note')?.textContent ?? null), words = [];
    let after = null;
    await go(stage, { picks: ['color-lemon'], until: () => after !== null, each: async () => {
      const now = await note();
      if (now && !words.length) { words.push(now); await stage.look_(); await stage.frame.locator('#langBtn').click(); words.push(await note()); }
      else if (words.length && stage.takes.some((t) => t.line === 's1e05-9:idol.eonni.rivet')) after = now ?? '없음';
    } });
    assert.deepEqual(stage.takes.filter((t) => t.line === lead).map((t) => t.note), ['call-wrong', null]);
    assert.deepEqual([...words, after], ['«형» биш, «언니» гэж дуудаад үзэх үү?', '「형」 말고 「언니」로 불러 볼까요?', '없음']);
    const texts = Object.values(SAMPLE.s1e05.lesson.reasks).map((list) => list[0].text), said = await stage.frame.evaluate(() => window.said);
    assert.ok(said.some(([text, seen]) => texts.includes(text) && seen === 'visible'), `되묻는 말풍선이 보인다 ${JSON.stringify(said)}`);
    await clean(stage);
  });

  test('「한 번 더」 장면에서 방 줄을 다시 할 때는 되묻는 말이 자막으로 보인다', opt, async () => {
    const line = 's1e05-9:idol.eonni.rivet', stage = await (await stageFor('s1e05', { host: { scene: 7, door: 'idol' }, speaking: { hear: (id, n, text) => (id === line ? n < 3 ? '좋아, 우리 좋아요.' : n === 3 ? '' : text : text) } })).enter();
    let asked = null;
    await go(stage, { picks: ['color-lemon'], until: () => asked !== null, each: async (now) => { 
      const text = flat((await stage.seen())['#subs .ko']);
      if (text.includes('한 번만 더!')) asked = text; else if (now.tag === 'EP.05 Today') asked = '';
    } });
    assert.ok(asked, `다시 하기의 되묻기가 자막에 있다 ${JSON.stringify(stage.takes.map((t) => [t.line, t.transcript, t.verdict, t.note]))}`);
    await clean(stage);
  });

  test('5화의 문 넷은 막히면 그 자리에 멈추고, 다시 저장해야 다음으로 간다(건너뛰지 않는다)', opt, async () => {
    const answers = { pass: ['저장못함', 'ok'], roomInvite: ['저장충돌', 'ok'], roomDone: ['저장못함', 'ok'], memberColor: ['저장못함', 'ok'] };
    const stage = await (await stageFor('s1e05', { lang: 'mn', host: { scene: 5, answers } })).enter();
    const stops = [], roads = [], told = () => stage.frame.evaluate(() => ['#panel .lead', '#panel .fine', '[data-go="save-again"]'].map((q) => document.querySelector(q)?.textContent));
    let words = null;
    await go(stage, { picks: ['color-coral'], until: (now) => now.tag === 'EP.05 Scene 8', each: async (now) => {
      if (!now.gos.includes('save-again')) return undefined;
      // 막힌 화면에서 화면 언어를 바꾸면 안내와 까닭과 단추가 함께 바뀐다. 남은 판은 한국어로 본다
      if (!words) { words = [await told()]; await stage.frame.locator('#langBtn').click(); words.push(await told()); }
      const { calls } = await stage.fake();
      const lead = await stage.frame.locator('#panel .lead').innerText();
      stops.push([lead, names(calls).at(-1), now.gos.join(',')]);
      roads.push(await stage.frame.locator('[data-go="road"]').innerText());
      await stage.look_();
      await stage.click('save-again');
      return undefined;
    } });
    assert.deepEqual(words, [WORDS.mn, ko].map((w) => [w.doorFail.pass, w.saveWhy['저장못함'] ?? w.doorLead, w.saveAgain]));
    assert.deepEqual(stops.map(([lead]) => lead), [ko.doorFail.pass, ko.doorFail.room, ko.doorFail.roomDone, ko.doorFail.color]);
    assert.deepEqual(stops.map(([, last]) => last), ['pass', 'roomInvite', 'roomDone', 'memberColor'], '막힌 뒤에는 다른 저장을 부르지 않는다');
    assert.ok(stops.every(([, , gos]) => gos === 'save-again,road'), '다시 저장하기와 내 길로만 있다');
    assert.deepEqual(roads, ['내 길로', '그룹 활동 일정으로', '그룹 활동 일정으로', '그룹 활동 일정으로'], '합격이 적히기 전에는 내 길, 적힌 뒤에는 문의 일정으로 돌아간다');
    const { calls, state } = await stage.fake();
    assert.deepEqual(names(calls).filter((x) => x !== 'open'), ['pass', 'pass', 'sceneEnd', 'sceneEnd', 'roomInvite', 'roomInvite', 'roomDone', 'roomDone', 'memberColor', 'memberColor', 'sceneEnd']);
    assert.deepEqual([state.door, state.roomInvite, !!state.roomDone, state.memberColor], ['idol', true, true, 'coral']);
    await clean(stage);
  });

  test('5화 이어 하기: 합격 뒤 장면에 들어오면 문을 다시 받고, 방 장면은 문을 다시 불러도 되며, 이미 고른 멤버 색은 그대로다', opt, async () => {
    // 6번 장면, 적힌 문을 모르는 판: 합격을 다시 불러 문을 받는다(다리 줄은 이미 지나 나오지 않는다)
    const six = await (await stageFor('s1e05', { host: { scene: 6, dream: 'actor', firstAudition: 'idol' } })).enter();
    await six.waitFor((now) => now.gos.includes('resume'));
    await go(six, { until: (now) => now.tag === 'EP.05 Scene 7' });
    assert.deepEqual(names((await six.fake()).calls), ['open', 'pass', 'sceneEnd']);
    assert.ok(flat((await six.seen())['#subs .ko']).includes('촬영 때문에 수업 빠지면 안 돼요.'), '꿈마다 갈린 국제처의 말은 문의 것');
    await clean(six);
    // 7번 장면, 이미 초대와 첫 대화와 색까지 적힌 판: 같은 값으로 다시 부르고, 다른 색은 「이미 고름」으로 받는다
    const seven = await (await stageFor('s1e05', { host: { scene: 7, door: 'idol', joined: { roomInvite: true, roomDone: {}, memberColor: 'lime' } } })).enter();
    let taken = null;
    await go(seven, { picks: ['color-coral'], until: (now) => now.tag === 'EP.05 Scene 8', each: async () => { if (await seven.frame.locator('.member-color.done').count()) taken ??= await seven.frame.locator('.member-color.done h2').innerText(); } });
    const { calls, state } = await seven.fake();
    assert.deepEqual(names(calls).filter((x) => ROOM_CALLS.includes(x)), ['roomInvite', 'roomDone', 'memberColor']);
    assert.equal(state.memberColor, 'lime');
    assert.equal(taken, ko.colorTaken);
    await clean(seven);
  });

  test('높이가 낮은 휴대폰에서는 방의 말을 다 읽은 뒤에 내 차례 판이 오고, 키가 큰 화면은 단추 없이 이어진다', opt, async () => {
    for (const [size, lang, stops] of [[[320, 640], 'mn', true], [[390, 844], 'ko', false]]) {
      const stage = await (await stageFor('s1e05', { size, lang, host: { scene: 7, door: 'idol' } })).enter();
      let read = null;
      await walk(stage, { limit: 120000, picks: ['color-ok'], until: (now) => now.room !== null && now.orb !== null, each: async (now) => {
        if (read === null && now.room !== null && now.gos.includes('next')) read = await flaws(stage);
      } });
      if (stops) assert.deepEqual(read, [], `${size.join('x')}: 방의 마지막 말이 내 차례 전에 보여야 한다`);
      else assert.equal(read, null, `${size.join('x')}: 방에서 내 차례 전에 단추를 묻지 않는다`);
      await stage.close(); open.splice(open.indexOf(stage), 1);
    }
  });

  // 320×568 몽골어는 내 차례 판이 가장 높다(360px). 그때도 휴대폰의 마지막 말이 판에 가리지 않고 마지막 줄이 온전히 보이며, 목록이 끝까지 밀려 있다(12-22). 글꼴에 따라 판의 높이가 달라 보이는 폭은 줄 높이로 잰다
  test('작은 휴대폰의 몽골어에서도 내 차례 판 위에 대답할 말이 보인다', opt, async () => {
    const stage = await (await stageFor('s1e05', { size: [320, 568], lang: 'mn', host: { scene: 7, door: 'actor', dream: 'actor' } })).enter();
    const tight = [];
    await go(stage, { until: (now) => now.tag === 'EP.05 Scene 8', each: async (now) => {
      if (!now.orb) return;
      const at = await stage.frame.evaluate(() => { const list = document.querySelector('.glass.room .scroll'), last = [...document.querySelectorAll('.glass.room .bubble')].at(-1); if (!last || !document.querySelector('.app.crowded')) return null; const css = getComputedStyle(last), box = list.getBoundingClientRect(), r = last.getBoundingClientRect(), dock = document.querySelector('.dock').getBoundingClientRect(); return { left: Math.round(list.scrollHeight - list.clientHeight - list.scrollTop), under: Math.round(r.bottom - dock.top), seen: Math.round(Math.min(r.bottom, dock.top) - Math.max(r.top, box.top)), line: Math.ceil(parseFloat(css.lineHeight) + parseFloat(css.paddingBottom)), over: Math.round(list.getBoundingClientRect().height - list.parentElement.getBoundingClientRect().bottom + box.top) }; });
      if (at) tight.push(at);
    } });
    assert.ok(tight.length >= 2, '판이 높은 때를 보았다');
    for (const at of tight) assert.ok(Math.abs(at.left) <= 1 && at.under <= 0 && at.seen >= at.line && at.over <= 1, JSON.stringify(at));
    await clean(stage);
  });

  test('말하는 동안 창의 높이만 줄어도 휴대폰의 마지막 말이 단추 판 위로 다시 밀린다', opt, async () => {
    const stage = await (await stageFor('s1e05', { size: [1000, 900], host: { scene: 7, door: 'idol', dream: 'idol' } })).enter();
    const left = () => stage.frame.evaluate(() => { const s = document.querySelector('.glass.room .scroll'); return s && Math.round(s.scrollHeight - s.clientHeight - s.scrollTop); });
    await go(stage, { until: (now) => !!now.orb, each: async () => {} });
    assert.ok(Math.abs(await left()) <= 1);
    for (const h of [780, 700]) { await stage.page.setViewportSize({ width: 1000, height: h }); await new Promise((r) => setTimeout(r, 500)); assert.ok(Math.abs(await left()) <= 1, `${h}: ${await left()}`); }
    await clean(stage);
  });

  test('합격한 학생이 2화부터 4화를 다시 하면 끝 단추가 돌아갈 화면의 이름을 부르고, 합격 전에는 내 길이다', opt, async () => {
    for (const [ep, scene, door, lang, want] of [['s1e02', 5, 'idol', 'ko', '그룹 활동 일정으로'], ['s1e03', 5, 'actor', 'en', 'To shooting schedule'], ['s1e04', 6, 'idol', 'mn', 'Хамтлагийн хуваарь руу'], ['s1e02', 5, null, 'ko', '내 길로'], ['s1e04', 6, null, 'en', 'To my road']]) {
      const stage = await (await stageFor(ep, { lang, host: { scene, door, again: !!door, done: !!door } })).enter();
      await go(stage, { until: (now) => now.gos.includes('road') });
      assert.equal(await stage.frame.locator('[data-go="road"]').innerText(), want, `${ep} ${door} ${lang}`);
      await clean(stage);
    }
  });

  test('5화 마침이 모자라면 끝 화면이 까닭을 말하고, 그 장면으로 되돌아가 다시 한 뒤 다시 하기 장면 없이 마친다', opt, async () => {
    // 방 초대가 적히지 않은 판(다른 기기에서 저장이 끊긴 것처럼): 방 장면으로 돌아가 초대부터 멤버 색까지 다시 적는다
    const room = await (await stageFor('s1e05', { host: { scene: 8, door: 'idol' } })).enter();
    let lead = null;
    await go(room, { limit: 150000, picks: ['scene-back', 'color-lime'], until: (now) => now.gos.includes('road'), each: async (now) => { if (now.gos.includes('scene-back')) lead ??= await room.frame.locator('.save-row .lead').innerText(); } });
    assert.equal(await room.frame.locator('[data-go="road"]').innerText(), '그룹 활동 일정으로', '합격한 뒤 5화의 끝 단추는 돌아갈 화면의 이름을 부른다');
    const after = await room.fake();
    assert.equal(lead, ko.joinWhy.초대없음);
    assert.deepEqual(names(after.calls).filter((x) => x !== 'sceneEnd'), ['open', 'finish', 'roomInvite', 'roomDone', 'memberColor', 'finish']);
    assert.deepEqual([after.state.memberColor, after.state.done], ['lime', true]);
    await room.waitFor((now) => now.gos.includes('road'));
    await clean(room);
    // 통로가 합격이 없다고 하면 합격 전화가 오는 5번 장면부터 다시 한다(영어 화면)
    const pass = await (await stageFor('s1e05', { lang: 'en', host: { scene: 8, door: 'idol', joined: { roomInvite: true, roomDone: {}, memberColor: 'coral' }, answers: { finish: [{ reason: '합격없음' }, 'account'] } } })).enter();
    let button = null, review = false;
    await go(pass, { limit: 150000, picks: ['scene-back', 'color-coral'], until: (now) => now.gos.includes('road'), each: async (now) => {
      if (now.gos.includes('scene-back')) button ??= await pass.frame.locator('[data-go="scene-back"]').innerText();
      else if (button && now.tag === 'EP.05 Scene 8') review = true;
    } });
    assert.equal(review, false, '되돌아간 뒤에 다시 하기 장면이 다시 나왔다');
    const { calls, state } = await pass.fake();
    assert.equal(button, WORDS.en.sceneBack(SAMPLE.s1e05.lesson.scenes[4].title.en));
    assert.deepEqual(calls.filter((c) => c.name === 'sceneEnd').map((c) => c.scene), [5, 6, 7], '되돌아간 뒤 5번부터 7번 장면만 다시 하고 다시 하기 장면은 건너뛴다');
    assert.deepEqual(names(calls).filter((x) => ['pass', 'finish'].includes(x)), ['finish', 'pass', 'finish']);
    assert.deepEqual(pass.takes.filter((t) => /^s1e05-t[12]$/u.test(t.line)).length, 2, '처음 보는 대사를 다시 하지 않는다');
    assert.equal(state.done, true);
    await clean(pass);
  });

  test('4화: 통화, 1:1 문자, 속말, 유리벽 너머의 말, 대본 여백, 해 보는 30초를 차례로 보인다', opt, async () => {
    const stage = await (await stageFor('s1e04', { host: { dream: 'idol', application: NOCTIN } })).enter();
    const views = [];
    await go(stage, { each: async () => {
      const at = await stage.frame.evaluate(() => [document.querySelector('.glass')?.className ?? null, !!document.querySelector('.paper.script'), document.querySelector('#slate.on .t')?.textContent ?? null]);
      views.push(at.join('|'));
    } });
    const { calls } = await stage.fake(), seen = await stage.seen();
    assert.deepEqual(names(calls), ['open', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'sceneEnd', 'finish']);
    assert.ok(views.some((v) => v.startsWith('glass call')), '통화 화면');
    assert.equal(flat(seen['.glass.call .caller']), '엄마');
    assert.deepEqual(seen['#subs[data-call] .who'], ['Mom'], '통화 표시는 전화로 들리는 엄마에게만');
    assert.deepEqual(seen['#subs[data-far] .who'], [SAMPLE.s1e04.lesson.speakers['leader-noctin'].label], '유리벽 너머 표시는 리더의 말에만');
    assert.ok(flat(seen['#subs .thought']).includes('괜찮아. 3시까지는 나을 거야.'));
    assert.ok(flat(seen['.paper .ko']).includes('천천히, 내 말처럼.'), '대본 여백');
    assert.ok(flat(seen['#slate .t']).includes(ko.take), '해 보는 30초');
    assert.ok(seen['.bubble .ko'].includes('내일 3시 잊지 마!'));
    assert.deepEqual(stage.takes.map((t) => t.line), ['s1e04-1', 's1e04-2', 's1e04-a1', 's1e04-a2', 's1e04-a3', 's1e04-6', 's1e04-1', 's1e04-t1', 's1e04-t2']);
    await clean(stage);
  });

  for (const ep of ['s1e04', 's1e05']) {
    test(`진짜 강의로 ${Number(ep.at(-1))}화를 처음부터 끝까지 지난다(390)`, { ...opt, skip: skip || (!hasLesson(ep) && `${ep} 강의가 아직 없다`) }, async () => {
      const file = lessonFile(ep);
      const stage = await (await stageFor(ep, { real: true, host: { dream: 'idol' } })).enter();
      // 고르기의 갈래 이름은 강의의 것이다(4화 답장 thanks와 통역 own, 5화 공연장 rule). 없는 이름은 누르지 않는다
      // 강의는 대본 쪽 전체를 다시 보내기도 한다. 쪽에는 같은 글의 줄이 한 번만 있어야 한다
      const twice = new Set();
      await go(stage, { picks: ['pick-1', 'color-coral', 'pick-thanks', 'pick-own', 'pick-rule'], each: async () => {
        const lines = await stage.frame.evaluate(() => [...document.querySelectorAll('.paper.script .sline')].map((el) => el.dataset.text));
        for (const text of lines.filter((t, i) => lines.indexOf(t) !== i)) twice.add(text);
      } });
      assert.deepEqual([...twice], [], '대본 쪽에 같은 줄이 두 번 있다');
      const { calls, state } = await stage.fake();
      assert.equal(names(calls).at(-1), 'finish');
      assert.equal(state.done, true);
      assert.ok(stage.takes.every((t) => bank.has(t.line)), '은행에 없는 줄을 보냈다');
      assert.equal(calls.filter((c) => c.name === 'sceneEnd').length, file.lesson.scenes.length - 1);
      await clean(stage);
    });
  }
});
