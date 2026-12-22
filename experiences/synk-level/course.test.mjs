// node --test experiences/synk-level/course.test.mjs
// 4급 과정의 셈을 본다: 오늘의 칸, 되살리기 물음, 15분 공부의 차례, 틀린 기록, 쓴 글 살피기, 하던 공부의 기록, 단원 검사와 공개 관문.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeUnit } from './fixture.mjs';
import { createPlayer } from './lib/player.mjs';
import { learnedOn, mark, missOf, stepsOf } from './lib/steps.mjs';
import { clean } from './lib/store.mjs';
import { citesOf, cut, lit, quoted, reasonsOf, sentencesIn } from './lib/text.mjs';
import { accepts, blockId, BLOCKS, leftOf, placeOf, RECALL, recallOf, todayOf } from './lib/unit.mjs';
import { endingOf, lengthOf, linesOf, look, sentencesOf, spotsOf } from './lib/write.mjs';
import { loadAll } from './tools/check-unit.mjs';
import { hashOf, judge, notReady, scriptOf, soundsOf } from './tools/pack-units.mjs';

const UNITS = [fakeUnit('u13'), fakeUnit('u14')], NAMES = ['u13', 'u14'];
const ALL = NAMES.flatMap((u) => Array.from({ length: BLOCKS }, (_, i) => blockId(u, i + 1)));
const day = (n) => new Date(Date.UTC(2027, 0, 18 + n)).toISOString().slice(0, 10);

test('하루에 몇 개를 고르든 마흔여덟 공부가 한 번씩, 차례대로 나온다', () => {
  for (const blocks of [2, 3, 4, 5, 6]) {
    const seen = [];
    let kept = null, n = 0;
    for (; n < 60 && seen.length < ALL.length; n += 1) {
      let t = todayOf({ units: NAMES, done: seen, blocks, day: kept, now: day(n) });
      assert.deepEqual([t.filled, t.cells], [0, Math.min(blocks, ALL.length - seen.length)], `하루 ${blocks}개, ${n + 1}일째`);
      while (!t.over) { seen.push(t.next); t = todayOf({ units: NAMES, done: seen, blocks, day: t.day, now: day(n) }); }
      assert.equal(t.filled, t.cells);
      kept = t.day;
    }
    assert.deepEqual(seen, ALL, `하루 ${blocks}개`);
    assert.equal(n, Math.ceil(ALL.length / blocks));
    assert.deepEqual(todayOf({ units: NAMES, done: seen, blocks, day: kept, now: day(n) }).next, null);
  }
});
test('더 한 공부는 다음 날의 몫을 줄이지 않고, 다른 기기에서 옮겨 온 공부도 오늘의 칸을 어긋나게 하지 않는다', () => {
  const start = todayOf({ units: NAMES, done: [], blocks: 4, day: null, now: day(0) });
  const more = todayOf({ units: NAMES, done: ALL.slice(0, 5), blocks: 4, day: start.day, now: day(0) });
  assert.deepEqual([more.cells, more.filled, more.over, more.next], [4, 4, true, 'u13-06']);
  const next = todayOf({ units: NAMES, done: ALL.slice(0, 5), blocks: 4, day: more.day, now: day(1) });
  assert.deepEqual([next.cells, next.filled, next.over, next.next], [4, 0, false, 'u13-06']);
  // 기록을 지우고 다시 시작하면 남은 수가 늘어난다. 앞의 셈을 버리고 새로 센다
  const again = todayOf({ units: NAMES, done: [], blocks: 4, day: next.day, now: day(1) });
  assert.deepEqual([again.day.left, again.filled], [48, 0]);
  assert.deepEqual(leftOf(NAMES, ['u14-02', 'u13-01']).length, 46);
});
test('공부 이름이 날과 갈래를 말한다', () => {
  assert.deepEqual(['u13-01', 'u13-04', 'u13-05', 'u14-24'].map((id) => { const p = placeOf(id); return [p.unit, p.day, p.part]; }), [['u13', 1, 'recall'], ['u13', 1, 'make'], ['u13', 2, 'recall'], ['u14', 6, 'make']]);
});

test('되살리기는 언제나 서로 다른 스물네 물음이고, 기기가 달라도 같은 물음이다', () => {
  for (const unit of UNITS) for (let d = 1; d <= 6; d += 1) {
    const id = blockId(unit.unit, (d - 1) * 4 + 1), units = unit.unit === 'u13' ? UNITS.slice(0, 1) : UNITS, list = recallOf(units, id);
    assert.equal(list.length, RECALL, id);
    assert.equal(new Set(list.map((q) => q.id)).size, RECALL, `${id} 물음이 겹친다`);
    assert.deepEqual(list.map((q) => q.step), list.map((q) => q.step).sort(), `${id} 쉬운 물음이 먼저`);
    assert.deepEqual(recallOf(units, id).map((q) => q.id), list.map((q) => q.id));
    if (d === 6) assert.ok(list.every((q) => q.id.startsWith(`${unit.unit}-`)), '여섯째 날은 이 단원의 물음만');
    if (d > 1) for (const x of unit.items.filter((y) => y.day === d - 1)) assert.ok(d > 5 || list.some((q) => q.item === x.id), `${id} 어제 배운 ${x.ko}`);
  }
  assert.deepEqual(recallOf(UNITS, 'u13-02'), [], '되살리기가 아닌 공부');
});
test('틀린 물음은 다음 되살리기에 꼭 나오고, 여섯째 날에는 이 단원에서 틀린 것만 앞선다', () => {
  const plain = recallOf(UNITS, 'u14-05').map((q) => q.id), out = UNITS[0].recall.map((q) => q.id).filter((id) => !plain.includes(id)).slice(0, 3);
  const list = recallOf(UNITS, 'u14-05', out).map((q) => q.id);
  for (const id of out) assert.ok(list.includes(id), id);
  assert.equal(list.length, RECALL);
  assert.ok(!recallOf(UNITS, 'u14-21', out).some((q) => out.includes(q.id)));
  assert.equal(recallOf(UNITS, 'u14-05', ['u99-w01-1', '없는것']).length, RECALL, '모르는 물음은 지나친다');
});

test('마흔여덟 공부가 모두 화면 차례로 펴진다', () => {
  const kinds = new Set(['ask', 'scene', 'card', 'read', 'hear', 'echo', 'talk', 'brief', 'write', 'fix']);
  for (const id of ALL) {
    const steps = stepsOf(UNITS, id), { part, day: d } = placeOf(id);
    assert.ok(steps.length > 0 && steps.length <= 99 && steps.every((x) => kinds.has(x.kind)), id);
    const asks = steps.filter((x) => x.kind === 'ask').length;
    if (part === 'recall') assert.equal(asks, 24, id);
    if (part === 'learn') assert.equal(asks, d === 5 ? 20 : 10, id);
    if (part === 'take') assert.equal(asks, d === 6 ? 10 : 5, id);
  }
  assert.deepEqual(stepsOf(UNITS, 'u13-04').map((x) => x.kind), ['brief', 'write', 'fix']);
  assert.deepEqual(stepsOf(UNITS, 'u13-16').map((x) => x.kind), Array(5).fill('talk'));
  assert.equal(learnedOn(UNITS[0], 1)[0].kind, 'form', '문형을 먼저 배운다');
});
test('하던 되살리기는 물음의 차례를 그대로 잇고, 사라진 물음이 있어도 멈추지 않는다', () => {
  const ids = stepsOf(UNITS, 'u13-09').map((x) => x.q.id);
  const other = stepsOf(UNITS, 'u13-09', { ids, missed: [ids.at(-1)] }).map((x) => x.q.id);
  assert.deepEqual(other, ids);
  assert.deepEqual(stepsOf(UNITS, 'u13-09', { ids: ['지운것', ids[3]] }).map((x) => x.q.id), [ids[3]]);
  assert.equal(stepsOf(UNITS, 'u13-09', { ids: ['지운것'] }).length, 24);
});
test('연습에서 틀리면 그 말의 되살리기 물음이 남고, 되살리기에서 맞혀야 지워진다', () => {
  const drill = stepsOf(UNITS, 'u13-02').find((x) => x.kind === 'ask'), id = missOf(UNITS, drill);
  assert.equal(UNITS[0].recall.find((q) => q.id === id).item, drill.q.item);
  const read = stepsOf(UNITS, 'u13-03').find((x) => x.kind === 'ask');
  assert.equal(missOf(UNITS, read), null, '글의 물음은 남기지 않는다');
  let missed = mark({}, id, false, false);
  assert.deepEqual(missed, { u13: [id] });
  assert.equal(mark(missed, id, true, false), missed, '연습에서 맞혀도 그대로');
  assert.deepEqual(mark(missed, id, false, true), { u13: [id] }, '또 틀려도 한 번만 적는다');
  missed = mark(missed, id, true, true);
  assert.deepEqual(missed, { u13: [] });
  assert.equal(mark(missed, null, false, false), missed);
});
test('써 넣은 답은 띄어쓰기와 문장 부호를 보지 않는다', () => {
  const q = { accept: ['끝나는 대로', '마치는 대로'] };
  for (const ok of ['끝나는 대로', '끝나는대로', ' 마치는  대로. ']) assert.ok(accepts(q, ok), ok);
  for (const no of ['', '끝나는', '끝나는 데로', null]) assert.ok(!accepts(q, no), String(no));
});

test('풀이를 문장으로 나눌 때 「」와 괄호와 따옴표 안은 건드리지 않는다', () => {
  assert.deepEqual(sentencesIn('동사 뒤에 붙여요. 「가요. 와요.」처럼 써요. 비율은 4.5%예요'), ['동사 뒤에 붙여요.', '「가요. 와요.」처럼 써요.', '비율은 4.5%예요']);
  assert.deepEqual(sentencesIn('It’s right (see 1. and 2.). Don’t stop. “Yes. No.” is fine.'), ['It’s right (see 1. and 2.).', 'Don’t stop.', '“Yes. No.” is fine.']);
  assert.deepEqual([sentencesIn(''), sentencesIn('하나')], [[], ['하나']]);
});
test('원고의 「」는 화면에서 따옴표가 된다. 짧은 말은 홑따옴표, 통째로 옮긴 문장은 겹따옴표', () => {
  assert.equal(quoted('「-고자」를 붙여요. 「-\u2060고자 합니다」도 돼요.'), '‘-고자’를 붙여요. ‘-\u2060고자 합니다’도 돼요.');
  assert.equal(quoted('「봄 학기에 있었던 일을 돌아보고 준비하고자」 모였다'), '“봄 학기에 있었던 일을 돌아보고 준비하고자” 모였다');
  assert.equal(quoted('낫표가 없는 글'), '낫표가 없는 글');
});
test('답의 근거가 된 토막만 짚고, 나머지 글은 한 글자도 바뀌지 않는다', () => {
  const text = '먼저 왔다. 그다음에 갔다. 끝으로 쉬었다.';
  assert.deepEqual(lit(text, ['끝으로 쉬었다.', '그다음에 갔다.']), [['먼저 왔다. ', false], ['그다음에 갔다.', true], [' ', false], ['끝으로 쉬었다.', true]]);
  assert.deepEqual(lit(text, ['다른 마디의 말']), [[text, false]]);
  // 큰 화면에서 답한 뒤: 근거가 든 문장과 그 앞뒤 한 문장만 남는다
  const long = '하나를 봤다. 둘을 봤다. 셋을 보고 넷을 봤다. 다섯을 봤다. 여섯을 봤다. 일곱을 봤다.';
  assert.deepEqual(citesOf(long, ['셋을 보고']), [{ on: false, parts: [['둘을 봤다.', false]] }, { on: true, parts: [['셋을 보고', true], [' 넷을 봤다.', false]] }, { on: false, parts: [['다섯을 봤다.', false]] }]);
  assert.deepEqual(citesOf(long, ['하나를 봤다. 둘을 봤다.']), [{ on: true, parts: [['하나를 봤다. 둘을 봤다.', true]] }, { on: false, parts: [['셋을 보고 넷을 봤다.', false]] }], '이어진 근거 문장은 한 덩이다');
  assert.deepEqual(citesOf(long, ['하나를', '여섯을']).map((x) => x.on), [true, false, false, true, false], '멀리 떨어진 두 곳은 저마다 앞뒤를 데리고 선다');
  assert.equal(citesOf(long, ['다른 문단의 말']), null);
  assert.equal(lit(text, ['먼저 왔다. 그다음', '그다음에 갔다.']).map(([part]) => part).join(''), text, '겹쳐도 글이 두 번 나오지 않는다');
});

test('쓴 글에서는 글자 수, 꼭 들어갈 말, 말투만 본다', () => {
  assert.equal(lengthOf('  가 나\n다  '), 5, '띄어쓰기는 한 칸으로 센다');
  assert.deepEqual(sentencesOf('비율은 4.5%다. 늘었다!\n끝'), ['비율은 4.5%다.', '늘었다!', '끝']);
  assert.deepEqual(['했어요.', '하죠?', '합니다.', '하십시오.', '한다.', '많다', '세 시', '(좋아요)', '없어진 것은 아니다.', '아닙니다', '먼저 만듭시다.', '해 봅시다'].map(endingOf), ['yo', 'yo', 'nida', 'nida', 'da', 'da', null, 'yo', 'da', 'nida', 'nida', 'nida']);
  const task = { least: 10, most: 20, ending: 'yo', must: [{ any: ['30개', '서른 개'] }, { any: ['열 시'] }] };
  const r = look('컵은 서른개 사요. 열시에 만난다.', task);
  assert.deepEqual([r.length, r.must, r.ending], [{ n: 19, ok: true }, [true, true], { ok: false, odd: ['열시에 만난다.'] }]);
  assert.deepEqual(look('', task), { length: { n: 0, ok: false }, must: [false, false], ending: { ok: true, odd: [] } });
  assert.equal(look('제목\n컵을 사요.', { ending: 'yo' }).ending.ok, true, '이름으로 끝난 줄은 말투로 보지 않는다');
});

test('스스로 확인할 물음이 보라는 곳을 글에서 짚는다', () => {
  const text = '첫째 주에는 8 건이 빠졌다. 새 주문표를 썼다.\n그래서 두 건으로 줄고 늘었다!', at = (see, task) => spotsOf(text, see, task).map(([a, b]) => text.slice(a, b));
  assert.deepEqual(at('ends'), ['빠졌다.', '썼다.', '늘었다!'], '문장마다 마지막 낱말');
  assert.deepEqual([at('first'), at('last')], [['첫째 주에는 8 건이 빠졌다.'], ['그래서 두 건으로 줄고 늘었다!']]);
  assert.deepEqual(at([1, 0], { must: [{ any: ['2건', '두 건'] }, { any: ['8건'] }] }), ['8 건', '두 건'], '띄어쓰기가 달라도 찾고 그 말만 짚는다');
  assert.deepEqual([at(['주문표', '~고']), at(['없는 말'])], [['주문표를', '줄고'], []]);
  assert.deepEqual([spotsOf('', 'first'), spotsOf('글', null)], [[], []]);
  assert.deepEqual(linesOf(text).map(([a, b]) => text.slice(a, b)), ['첫째 주에는 8 건이 빠졌다.', '새 주문표를 썼다.', '그래서 두 건으로 줄고 늘었다!'], '짚은 말이 든 문장을 살리려고 문장의 자리도 안다');
  assert.equal(cut(text, spotsOf(text, 'ends')).map(([part]) => part).join(''), text, '짚어도 글은 한 글자도 바뀌지 않는다');
});

test('하던 공부와 오늘의 칸은 꼴이 맞을 때만 남는다', () => {
  const now = { id: 'u13-04', at: 1, asked: 3, right: 2, words: { w: '가'.repeat(2500), 'BAD KEY': 'x', g1: '' }, left: 300, extra: 1 };
  const c = clean({ day: { on: '2027-01-18', left: 48 }, now });
  assert.deepEqual(c.day, { on: '2027-01-18', left: 48 });
  assert.deepEqual([c.now.id, c.now.at, c.now.words.w.length, Object.keys(c.now.words), c.now.left, 'extra' in c.now], ['u13-04', 1, 2000, ['w'], 300, false]);
  for (const bad of [{ id: 'u13-25' }, { at: -1 }, { right: 4 }, { asked: 1.5 }]) assert.equal(clean({ now: { ...now, ...bad } }).now, null, JSON.stringify(bad));
  for (const bad of [{ on: '어제', left: 3 }, { on: '2027-01-18', left: -1 }, 3]) assert.equal(clean({ day: bad }).day, null);
  assert.equal(clean({ now: { ...now, ids: Array.from({ length: 40 }, (_, i) => `q${i}`) } }).now.ids.length, 24);
});

test('소리의 한 토막만 내고, 같은 소리의 다른 토막은 다시 받지 않는다', async () => {
  const el = { src: '', dataset: {}, duration: 10, currentTime: 0, readyState: 0, sets: 0, play() { return Promise.resolve(); }, pause() { this.paused = true; } };
  const p = createPlayer({ make: () => el, timer: { setTimeout: () => 1, clearTimeout() {} } }), seen = [];
  const first = p.play('a.mp3', (n, s) => seen.push([Math.round(n * 100) / 100, s]), { from: 2, to: 4 });
  el.readyState = 4; el.onloadedmetadata();
  assert.equal(el.currentTime, 2);
  el.currentTime = 3; el.ontimeupdate();
  el.currentTime = 4.05; el.ontimeupdate();
  assert.deepEqual([await first, seen, el.paused], ['ended', [[0.5, 3], [1, 4]], true]);
  el.src = '그대로';
  const second = p.play('a.mp3', () => {}, { from: 6, to: 7 });
  assert.deepEqual([el.src, el.currentTime], ['그대로', 6]);
  p.stop();
  assert.equal(await second, 'stopped');
});

test('답한 뒤에는 맞는 답과 고른 보기에 까닭이 하나씩 선다', () => {
  const why = '값이 내려가서예요. 「늘다」는 많아지는 거예요.', no = [null, 'why', '「가다」는 다른 말이에요.', '「오다」도 달라요.'], first = '값이 내려가서예요.', rest = '「늘다」는 많아지는 거예요.';
  assert.deepEqual(reasonsOf(why, no), { first, then: [rest], mine: null }, '맞혔을 때는 풀이가 모두 한자리에 선다');
  assert.deepEqual(reasonsOf(why, no, 1), { first, then: [], mine: rest }, '풀이의 둘째 문장이 고른 보기의 까닭이면 그 곁으로 내려간다');
  assert.deepEqual(reasonsOf(why, no, 2), { first, then: [], mine: no[2] }, '다른 보기의 까닭은 거둔다');
  assert.deepEqual(reasonsOf(why, [null, ...no.slice(2), '셋'], 1), { first, then: [rest], mine: no[2] }, '보기의 까닭이 아닌 둘째 문장은 그대로 둔다');
  assert.deepEqual(reasonsOf(why, undefined, 2), { first, then: [rest], mine: null });
});

test('두 단원의 원고가 작성 기준을 지킨다', async () => {
  for (const { unit, bad } of await loadAll(NAMES)) assert.deepEqual(bad.slice(0, 5), [], unit.unit);
});
test('작성 기준의 검사가 어긋난 원고를 놓치지 않는다', async () => {
  const [{ unit }] = await loadAll(['u13']);
  const { checkUnit } = await import('./tools/check-unit.mjs');
  const base = new Set(checkUnit(unit, { first: true }));
  const breaks = {
    '보기가 겹친다': (u) => { const q = u.days[0].take.questions[0]; q.options[1] = q.options[0]; },
    '연습이 9개다': (u) => { u.days[1].drill.pop(); },
    'answer가 0부터 3이 아니다': (u) => { u.recall.find((q) => q.kind === 'pick').answer = 4; },
    '장면이 셋이 아니다': (u) => { u.days[2].scenes.pop(); },
    '몽골어가 아니다': (u) => { u.items[0].mean.mn = 'meeting'; },
    '몽골어가 아니다: agenda': (u) => { const q = u.recall.find((x) => x.kind === 'mean'); q.options.mn[(q.answer + 1) % 4] = 'agenda'; },
    '근거가 하나에서 셋이 아니다': (u) => { delete u.days[0].take.questions[0].proof; },
    '글에 꼭 한 번 나오는 토막이나 있는 줄의 번호가 아니다': (u) => { u.days[1].take.questions[0].proof = [99]; },
    '틀린 보기마다의 까닭이 없거나': (u) => { const q = u.days[0].take.questions[0]; q.no[q.answer] = q.why; },
    '둘째 문장이 없다': (u) => { u.recall.find((q) => q.no?.includes('why')).why.en = 'One line.'; },
    '.no: 틀린 보기마다의 까닭이 없거나': (u) => { delete u.recall.find((q) => q.kind === 'pick').no; },
    '한국어가 「」 없이 섞였다': (u) => { const q = u.days[1].take.questions[1]; q.no[(q.answer + 1) % 4].en = 'It says 회의.'; },
    '누가 묻는지({who})가 없다': (u) => { u.days[1].make.scene.mn = 'Харин'; },
    '쓰지 않는 부호': (u) => { u.days[0].scenes[0].lines[0].ko += ' … 네.'; },
  };
  for (const [what, spoil] of Object.entries(breaks)) {
    const u = structuredClone(unit);
    spoil(u);
    assert.ok(checkUnit(u, { first: true }).some((x) => !base.has(x) && x.includes(what)), what);
  }
});

test('검수는 그때 본 내용에 묶이고, 서로 다른 둘이 통과시켜야 연다', () => {
  const unit = structuredClone(UNITS[0]), hash = hashOf(unit);
  assert.equal(hashOf({ ...Object.fromEntries(Object.entries(unit).reverse()) }), hash, '칸의 차례는 지문을 바꾸지 않는다');
  const row = (by, pass = true, of = hash) => ({ by, pass, of });
  assert.equal(judge(hash, [row('카본'), row('페이블')]).pass, true);
  assert.equal(judge(hash, [row('카본'), row('카본')]).pass, false, '같은 사람이 두 번');
  assert.equal(judge(hash, [row('카본'), row('페이블', false)]).pass, false);
  assert.equal(judge(hash, [row('카본', false), row('카본'), row('페이블')]).pass, true, '고친 뒤의 마지막 말을 본다');
  unit.items[0].mean.mn += ' ';
  assert.notEqual(hashOf(unit), hash);
  assert.equal(judge(hashOf(unit), [row('카본'), row('페이블')]).pass, false, '한 글자만 바뀌어도 다시 본다');
  assert.match(notReady('u13', { silent: [] }, { pass: false }), /검수가 둘이 아니다/);
  assert.match(notReady('u13', { silent: ['w03'] }, { pass: true }), /소리가 없거나.*w03/);
  assert.equal(notReady('u13', { silent: [] }, { pass: true }), null);
});
test('녹음 목록은 이름이 겹치지 않고 대본이 바뀌면 지문이 바뀐다', () => {
  const sounds = soundsOf(UNITS[0]);
  assert.equal(new Set(sounds.map((s) => s.key)).size, sounds.length);
  assert.ok(sounds.every((s) => s.lines.length > 0 && s.lines.every((l) => l.ko && !/\[\[|\]\]/.test(l.ko))), '눈여겨볼 말의 묶음표를 읽히지 않는다');
  const talk = sounds.find((s) => s.key === 'p4');
  assert.deepEqual([talk.lines.length, talk.lines.slice(0, 3).map((l) => l.who)], [15, ['harin', 'me', 'me']]);
  assert.notEqual(scriptOf(sounds[0]), scriptOf({ lines: [...sounds[0].lines, { who: 'word', ko: '하나 더' }] }));
  assert.deepEqual(soundsOf({ items: [{ id: 'w01', kind: 'word', ko: '참석', line: {} }], days: [] }), [], '아직 예문이 없는 말은 건너뛴다');
});
