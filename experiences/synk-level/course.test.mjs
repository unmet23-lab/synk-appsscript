// node --test experiences/synk-level/course.test.mjs
// 4급 과정의 셈을 본다: 오늘의 칸, 되살리기 물음, 15분 공부의 차례, 틀린 기록, 쓴 글 살피기, 하던 공부의 기록, 단원 검사와 공개 관문.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeUnit } from './fixture.mjs';
import { createPlayer } from './lib/player.mjs';
import { learnedOn, mark, missOf, stepsOf } from './lib/steps.mjs';
import { clean } from './lib/store.mjs';
import { bundled, citesOf, cut, knotsIn, nearOf, quoted, reasonsOf, sentencesIn } from './lib/text.mjs';
import { accepts, blockId, BLOCKS, leftOf, placeOf, RECALL, recallOf, todayOf } from './lib/unit.mjs';
import { endingOf, lengthOf, linesOf, look, passageOf, sentencesOf, spotsOf } from './lib/write.mjs';
import { checkFiles } from './tools/check-asks.mjs';
import { loadAll } from './tools/check-unit.mjs';
import { hashOf, judge, notReady, scriptOf, soundsOf } from './tools/pack-units.mjs';

const UNITS = [fakeUnit('u13'), fakeUnit('u14')], NAMES = ['u13', 'u14'];
const ALL = NAMES.flatMap((u) => Array.from({ length: BLOCKS }, (_, i) => blockId(u, i + 1)));
/** n번째 공부하는 날. 1월 18일은 월요일이고, 일요일은 쉬니 건너뛴다 */
const day = (n) => new Date(Date.UTC(2027, 0, 18 + n + Math.floor(n / 6))).toISOString().slice(0, 10);

test('AI 선생님이 고를 물음은 길이, 부호, 짝, 배운 말, 모범 답의 검사를 통과한다', () => assert.deepEqual(checkFiles(), []));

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
test('일요일은 쉬는 날이라 칸이 없고, 처음 온 날이 일요일이면 보통 날과 같다', () => {
  const sunday = '2027-01-24', at = (n, kept) => todayOf({ units: NAMES, done: ALL.slice(0, n), blocks: 4, day: kept, now: sunday });
  const rest = at(20, { on: '2027-01-23', left: 32 });
  assert.deepEqual([rest.rest, rest.cells, rest.filled, rest.did, rest.over, rest.next], [true, 0, 0, 0, true, 'u13-21']);
  const more = at(21, rest.day);
  assert.deepEqual([more.rest, more.cells, more.did, more.over], [true, 0, 1, true], '쉬는 날에도 하고 싶으면 한다');
  assert.deepEqual([at(0, null).rest, at(0, null).cells], [false, 4]);
  assert.deepEqual([at(1, at(0, null).day).rest, at(1, at(0, null).day).filled], [false, 1], '하나를 끝냈다고 쉬는 날로 바뀌지 않는다');
  const monday = todayOf({ units: NAMES, done: ALL.slice(0, 21), blocks: 4, day: more.day, now: '2027-01-25' });
  assert.deepEqual([monday.rest, monday.cells, monday.filled], [false, 4, 0], '일요일에 더 해도 월요일의 몫은 그대로다');
});
test('끝냈다고 적기 바로 전에 그날의 칸을 셈하면, 켜 둔 채 날이 바뀌어도 방금 한 공부가 오늘 칸에 든다', () => {
  const kept = { on: day(0), left: 48 }, at = (n, was) => todayOf({ units: NAMES, done: ALL.slice(0, n), blocks: 4, day: was, now: day(1) });
  assert.equal(at(5, kept).filled, 0, '끝낸 뒤에 셈하면 그 하나가 빠진다');
  assert.equal(at(5, at(4, kept).day).filled, 1);
});
test('공부 이름이 날과 갈래를 말한다', () => {
  assert.deepEqual(['u13-01', 'u13-04', 'u13-05', 'u14-24'].map((id) => { const p = placeOf(id); return [p.unit, p.day, p.part]; }), [['u13', 1, 'recall'], ['u13', 1, 'make'], ['u13', 2, 'recall'], ['u14', 6, 'make']]);
});

const wordOf = (q) => q.item ?? q.id;
test('되살리기는 언제나 서로 다른 스물네 물음이고, 기기가 달라도 같은 물음이다', () => {
  for (const unit of UNITS) for (let d = 1; d <= 6; d += 1) {
    const id = blockId(unit.unit, (d - 1) * 4 + 1), units = unit.unit === 'u13' ? UNITS.slice(0, 1) : UNITS, list = recallOf(units, id);
    assert.equal(list.length, RECALL, id);
    assert.equal(new Set(list.map((q) => q.id)).size, RECALL, `${id} 물음이 겹친다`);
    // 쉬운 물음이 먼저다. 뒤로 밀린 것은 바로 앞에 같은 낱말이 서 있던 것뿐이다
    list.forEach((q) => { const at = list.findIndex((p) => p.step > q.step); if (at >= 0 && at < list.indexOf(q)) assert.ok(list.slice(Math.max(0, at - 2), at).some((p) => wordOf(p) === wordOf(q)), `${id} 까닭 없이 밀림 ${q.id}`); });
    list.forEach((q, i) => assert.ok(!list.slice(Math.max(0, i - 2), i).some((p) => wordOf(p) === wordOf(q)), `${id} 같은 낱말이 가까이 섬 ${q.id}`));
    assert.deepEqual(recallOf(units, id).map((q) => q.id), list.map((q) => q.id));
    if (d === 6) assert.ok(list.every((q) => q.id.startsWith(`${unit.unit}-`)), '여섯째 날은 이 단원의 물음만');
    if (d > 1) for (const x of unit.items.filter((y) => y.day === d - 1)) assert.ok(d > 5 || list.some((q) => q.item === x.id), `${id} 어제 배운 ${x.ko}`);
  }
  assert.deepEqual(recallOf(UNITS, 'u13-02'), [], '되살리기가 아닌 공부');
});
test('틀린 물음은 다음 되살리기의 맨 앞에 서고, 여섯째 날에는 이 단원에서 틀린 것만 앞선다', () => {
  const plain = recallOf(UNITS, 'u14-05').map((q) => q.id), unseen = UNITS[0].recall.filter((q) => !plain.includes(q.id)), words = [...new Set(unseen.map(wordOf))];
  const out = words.slice(0, 3).map((w) => unseen.find((q) => wordOf(q) === w).id), list = recallOf(UNITS, 'u14-05', out);
  assert.deepEqual(list.slice(0, 3).map((q) => q.id).sort(), [...out].sort(), '틀린 셋이 앞의 셋이다');
  assert.equal(new Set(list.map((q) => q.id)).size, RECALL);
  assert.ok(!recallOf(UNITS, 'u14-21', out).some((q) => out.includes(q.id)));
  // 써 넣는 물음처럼 어려운 꼴에서 틀려도 뜻을 고르는 물음보다 앞선다. 틀린 것끼리는 쉬운 꼴이 먼저다
  for (const [unit, id] of [[UNITS[0], 'u13-21'], [UNITS[1], 'u14-21']]) {
    const last = Math.max(...unit.recall.map((q) => q.step)), two = unit.recall.filter((q) => q.step === last).slice(0, 2), hard = two.map((q) => q.id), easy = unit.recall.find((q) => q.step === 1 && !two.some((x) => wordOf(x) === wordOf(q))).id;
    const first = recallOf(unit === UNITS[0] ? UNITS.slice(0, 1) : UNITS, id, [...hard, easy]).slice(0, 3).map((q) => q.id);
    assert.deepEqual([first[0], first.slice(1).sort()], [easy, [...hard].sort()], id);
  }
  // 한 낱말의 세 꼴을 다 틀렸으면 사이에 다른 물음을 둘씩 끼운다. 나란히 서면 앞의 풀이가 뒤의 답을 알려 준다
  const one = UNITS[0].recall.filter((q) => wordOf(q) === wordOf(UNITS[0].recall[0])).map((q) => q.id), spread = recallOf(UNITS, 'u14-05', one).map((q) => q.id);
  assert.deepEqual([one.length, one.map((id) => spread.indexOf(id))], [3, [0, 3, 6]]);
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
  assert.deepEqual(sentencesIn('1위는 ‘늦어서’로 36%였다. 2위는 ‘더 자서’였다. 끝이다.'), ['1위는 ‘늦어서’로 36%였다.', '2위는 ‘더 자서’였다.', '끝이다.'], '닫는 작은따옴표 뒤에 조사가 붙어도 문장이 나뉜다');
  assert.deepEqual([sentencesIn(''), sentencesIn('하나')], [[], ['하나']]);
});
test('원고의 「」는 화면에서 따옴표가 된다. 짧은 말은 홑따옴표, 통째로 옮긴 문장은 겹따옴표', () => {
  assert.equal(quoted('「-고자」를 붙여요. 「-\u2060고자 합니다」도 돼요.'), '‘-고자’를 붙여요. ‘-\u2060고자 합니다’도 돼요.');
  assert.equal(quoted('「봄 학기에 있었던 일을 돌아보고 준비하고자」 모였다'), '“봄 학기에 있었던 일을 돌아보고 준비하고자” 모였다');
  assert.equal(quoted('낫표가 없는 글'), '낫표가 없는 글');
});
test('답의 근거가 된 토막만 짚고, 나머지 글은 한 글자도 바뀌지 않는다', () => {
  const text = '먼저 왔다. 그다음에 갔다. 끝으로 쉬었다.';
  assert.deepEqual(nearOf(text, ['쉬었다', '그다음에 갔다.']), ['먼저 왔다. ', [['그다음에 갔다.', true]], ' ', [['끝으로 ', false], ['쉬었다', true], ['.', false]]]);
  assert.deepEqual(nearOf(text, ['다른 마디의 말']), [text]);
  // 큰 화면에서 답한 뒤: 근거가 든 문장만 크게 선다
  const long = '하나를 봤다. 둘을 봤다. 셋을 보고 넷을 봤다. 다섯을 봤다. 여섯을 봤다. 일곱을 봤다.';
  assert.deepEqual(citesOf(long, ['셋을 보고']), [[['셋을 보고', true], [' 넷을 봤다.', false]]]);
  assert.deepEqual(citesOf(long, ['하나를 봤다. 둘을 봤다.']), [[['하나를 봤다.', true]], [['둘을 봤다.', true]]], '두 문장에 걸친 근거는 문장마다 선다');
  assert.deepEqual(citesOf(long, ['여섯을', '하나를']).map((x) => x.map(([part]) => part).join('')), ['하나를 봤다.', '여섯을 봤다.'], '글에 나온 차례로 선다');
  assert.deepEqual(citesOf(long, ['다른 문단의 말']), []);
  assert.deepEqual(bundled([['1위는 ‘', false], ['습관이 되어서', true], ['’로 36%였고, ', false], ['2위는', true], [' 다르다.', false]]), ['1위는 ', ['‘', '습관이 되어서', '’로'], ' 36%였고, ', ['', '2위는', ''], ' 다르다.'], '짚은 말에 붙은 따옴표와 조사는 함께 선다');
  assert.deepEqual(bundled([['하나', true], [',', false], ['둘', true], ['.', false]]), [['', '하나', ','], ['', '둘', '.']]);
  assert.equal(nearOf(text, ['먼저 왔다. 그다음', '그다음에 갔다.']).flat().map((x) => (Array.isArray(x) ? x[0] : x)).join(''), text, '겹쳐도 글이 두 번 나오지 않는다');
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
  const rank = '아침에는 샌드위치가 50%로 1위였고 오늘은 더 늘었다. 두 사람이 셌다.';
  assert.deepEqual(spotsOf(rank, ['위', '늘', '%']).map(([a, b]) => rank.slice(a, b)), ['1위였고', '늘었다', '50%로'], '한 글자 말은 다른 낱말의 속에서 찾지 않는다');
  assert.deepEqual(knotsIn(rank).map(([a, b]) => rank.slice(a, b)), ['50%로', '두 사람이'], '수와 단위는 줄 끝에서 갈라지지 않는다');
  const why = (said) => { const t = `이름을 쓰는 ${said} 빠뜨리지 않았다. 둘이 확인했다.`; return spotsOf(t, ['칸이 있', '확인']).map(([a, b]) => t.slice(a, b)); };
  assert.deepEqual([why('칸이 있는 종이라서'), why('칸이 있어서,'), why('칸이있어서')], [['칸이 있는', '확인했다'], ['칸이 있어서', '확인했다'], ['칸이있어서', '확인했다']], '빈칸이 든 말은 그 말로 시작해 낱말이 끝나는 데까지 짚는다');
  assert.deepEqual([spotsOf('', 'first'), spotsOf('글', null)], [[], []]);
  assert.deepEqual(linesOf(text).map(([a, b]) => text.slice(a, b)), ['첫째 주에는 8 건이 빠졌다.', '새 주문표를 썼다.', '그래서 두 건으로 줄고 늘었다!'], '짚은 말이 든 문장을 살리려고 문장의 자리도 안다');
  assert.equal(cut(text, spotsOf(text, 'ends')).map(([part]) => part).join(''), text, '짚어도 글은 한 글자도 바뀌지 않는다');
});

test('물음이 보라는 대목은 끊기지 않고, 앞을 이어받는 문장은 앞 문장과 함께 보인다', () => {
  const text = '두 주를 세어 보았다. 첫째 주에는 8건이었다. 칸이 없었기 때문이다. 새 주문표를 썼다. 그래서 2건으로 줄었다. 이름은 다 있었다.';
  const at = (...see) => { const p = passageOf(text, spotsOf(text, see)); return p && [text.slice(p.from, p.to), p.near.map(([a, b]) => text.slice(a, b))]; };
  assert.deepEqual(at('8건', '2건'), ['첫째 주에는 8건이었다. 칸이 없었기 때문이다. 새 주문표를 썼다. 그래서 2건으로 줄었다.', ['첫째 주에는 8건이었다.', '그래서 2건으로 줄었다.']], '사이의 문장도 이어서 나온다');
  assert.deepEqual(at('그래서'), ['새 주문표를 썼다. 그래서 2건으로 줄었다.', ['그래서 2건으로 줄었다.']], '이어받는 말 앞의 문장');
  assert.deepEqual(at('이름'), ['이름은 다 있었다.', ['이름은 다 있었다.']], '「이름」은 이어받는 말이 아니다');
  assert.deepEqual([at('없는 말'), at('었다', '때문')], [null, null], '볼 곳이 없거나 절반이 넘으면 글을 다 보인다');
  assert.equal(passageOf('그래서 갔다. 왔다.', spotsOf('그래서 갔다. 왔다.', 'first')).from, 0);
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
    '(16자까지)': (u) => { const t = u.days[0].take; t.questions[0].proof = [t.paras[0].replace(/\[\[|\]\]/g, '').slice(0, 24)]; },
    '어절 가운데서 끊긴다': (u) => { const t = u.days[0].take; t.questions[0].proof = [t.paras[0].replace(/\[\[|\]\]/g, '').slice(1, 12)]; },
    '풀이의 첫 문장이 근거 문장과 다른 말인데': (u) => { u.days[0].take.questions[0].why.ko = '다른 이야기예요. 둘째 문장이에요.'; },
    '틀린 보기마다의 까닭이 없거나': (u) => { const q = u.days[0].take.questions[0]; q.no[q.answer] = q.why; },
    '둘째 문장이 없다': (u) => { u.recall.find((q) => q.no?.includes('why')).why.en = 'One line.'; },
    '.no: 틀린 보기마다의 까닭이 없거나': (u) => { delete u.recall.find((q) => q.kind === 'pick').no; },
    '한국어가 「」 없이 섞였다': (u) => { const q = u.days[1].take.questions[1]; q.no[(q.answer + 1) % 4].en = 'It says 회의.'; },
    '누가 묻는지({who})가 없다': (u) => { u.days[1].make.scene.mn = 'Харин'; },
    '쓰지 않는 부호': (u) => { u.days[0].scenes[0].lines[0].ko += ' … 네.'; },
    '꼭 들어갈 말이 없는 빈칸이다': (u) => { delete u.days[0].make.gaps[1].must; },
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
  assert.equal(judge(hash, [row('카본'), row(' 카본 ')]).pass, false, '빈칸만 다른 이름도 같은 사람이다');
  for (const nobody of [undefined, '', '  ']) assert.equal(judge(hash, [row('카본'), row('페이블'), row(nobody)]).pass, false, '누가 봤는지 없는 줄이 있다');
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
