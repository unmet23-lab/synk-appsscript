import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, note, merge, forget, read, doubt, book, fit, say, next, answer, again, bridge, learn, shutsAfter, audit, without, may, seed, shelf, DAY } from './엔진.mjs';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const did = (app, act, more = {}, days = 0) => ({ at: NOW - days * DAY, app, act, ...more });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));

const axes = [
  { id: '말', how: 'latest', cross: 'free', from: [{ act: 'lang', of: 'pick' }] },
  { id: '해보기', how: 'share', cross: 'open', half: 60, need: 4, from: [{ act: 'skip', value: 1 }, { act: 'read', value: 0 }] },
  { id: '빠르기', how: 'pace', cross: 'open', half: 30, need: 8, from: [{ act: 'answer', of: 'pace' }] },
  { id: '한번에', how: 'middle', cross: 'open', half: 30, need: 3, from: [{ act: 'close', of: 'minutes' }] },
  { id: '마음', how: 'latest', cross: 'stay', from: [{ app: 'calm', act: 'mood', of: 'pick' }] },
  { id: '고른때', how: 'latest', cross: 'open', half: 30, same: (a, b) => a === b, from: [{ act: 'time', of: 'pick' }] },
  { id: '관심', how: 'liked', cross: 'open', half: 60, need: 3, from: [{ act: 'like', of: 'pick' }] },
  { id: '가는날', how: 'latest', cross: 'open', until: (v, now) => Date.parse(v) + DAY < now, from: [{ act: 'trip', of: 'pick' }] },
  { id: '문형', how: 'words', cross: 'open', from: [{ act: 'answer' }] },
  { id: '싫은것', how: 'never', cross: 'open', from: [{ act: 'hide' }] },
  { id: '오늘은가볍게', how: 'latest', cross: 'open', until: (v, now, at) => now - at > DAY / 2, from: [{ act: 'easy', of: 'pick' }] },
];
const needs = [
  { app: 'cafe', slot: '말', axis: '말', plain: 'ko', floor: 0.2, now: true },
  { app: 'cafe', slot: '설명', axis: '해보기', plain: true, floor: 0.4, glad: 1, use: (v) => !(v > 0.7), line: () => '바로 시작할게요' },
  { app: 'cafe', slot: '손님속도', axis: '빠르기', plain: 1, floor: 0.4, glad: 2, use: (v) => Math.round(v * 10) / 10, line: () => '손님이 기다려 줘요' },
  { app: 'cafe', slot: '손님말', axis: '문형', plain: null, floor: 0.4, glad: 3, use: (list) => list.find((w) => w.state === 'stuck')?.thing, line: (f) => `${f.value}` },
  { app: 'cafe', slot: '배경', axis: '마음', plain: 'day', floor: 0.1 },
  { app: 'shift', slot: '설명', axis: '해보기', plain: true, floor: 0.4, use: (v) => !(v > 0.7) },
];
const calls = [
  { app: 'cafe', axis: '문형', weight: 3, when: (list) => list.filter((w) => w.state === 'stuck').length, line: (_, n) => `놓친 말 ${n}개` },
  { app: 'calm', axis: '한번에', weight: 1, when: (v) => v <= 3, line: () => '3분이면 돼요' },
];
const bridges = { '해보기|*|*': { good: 4, bad: 1 }, '빠르기|*|*': { good: 2, bad: 1 } };
const kind = { topik: 'study', cafe: 'play', race: 'play', calm: 'rest', shift: 'work' };
const tables = { axes, needs, calls, bridges, kind, apps: Object.keys(kind).map((id) => ({ id })) };
const boxOf = (list, dev = '', box = empty()) => list.reduce((b, e) => note(b, tables, e, dev), box);
const opened = (box) => Object.assign(box, { open: { v: true, at: NOW } });
const slot = (box, name, app = 'cafe', t = tables) => fit(app, t, box, NOW).find((f) => f.slot === name);
const round = (v) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'number' ? Number(x.toPrecision(9)) : x)));

test('고른 말은 허락을 여쭙지 않고 어느 앱이든 따라간다', () => {
  const f = slot(boxOf([did('topik', 'lang', { pick: 'mn', by: 'said' })]), '말');
  assert.equal(f.value, 'mn');
  assert.deepEqual(f.from, ['topik']);
});

test('나머지는 함께 쓰기를 켜신 뒤에만 건너간다', () => {
  const box = boxOf(many(6, () => did('topik', 'skip')));
  assert.equal(slot(box, '설명').why, 'closed');
  assert.equal(slot(opened(box), '설명').value, false);
});

test('켜지 않으셨으면 이 앱에서 본 것만 놓고 읽는다. 다른 앱의 것이 합계에 섞이지도, 하신 말씀을 가리지도 않는다', () => {
  const own = many(8, () => did('cafe', 'read')), other = many(40, () => did('topik', 'skip'));
  const alone = slot(boxOf(own), '설명'), both = slot(boxOf([...own, ...other]), '설명');
  assert.deepEqual([both.value, both.trust, both.from], [alone.value, alone.trust, []]);
  assert.equal(slot(opened(boxOf([...own, ...other])), '설명').value, false);
  const t = { ...tables, needs: [{ app: 'cafe', slot: '때', axis: '고른때', plain: '', floor: 0.4 }] };
  const box = boxOf([did('cafe', 'time', { pick: '밤', by: 'said' }, 9), did('topik', 'time', { pick: '아침', by: 'said' }, 1)]);
  assert.equal(slot(box, '때', 'cafe', t).value, '밤'); assert.equal(slot(opened(box), '때', 'cafe', t).value, '아침');
  const words = boxOf([did('cafe', 'answer', { thing: 'a', result: 'wrong' }, 3), did('topik', 'answer', { thing: 'b', result: 'wrong' }, 1)]);
  assert.equal(slot(words, '손님말').value, 'a'); assert.equal(slot(opened(words), '손님말').value, 'b');
});

test('취향은 하나씩 고르시면 모이고, 목록째 주시면 그것으로 바뀌고, 고치신 뒤에는 새로 고르신 것만 더해진다', () => {
  const like = (app, pick, days) => did(app, 'like', { pick, by: 'said' }, days), at = (box) => read(box, tables, NOW)['관심'].value;
  const box = boxOf([like('race', '걷기', 9), like('race', '차', 8), like('cafe', '빵', 7)]);
  assert.deepEqual(at(box), ['빵', '차', '걷기']);
  assert.deepEqual(at(boxOf([like('race', '차', 8), like('cafe', '빵', 7), like('race', '걷기', 9)])), at(box)); // 적는 차례가 달라도 같다
  note(box, tables, like('race', ['국수'], 6));
  assert.deepEqual(at(box), ['국수', '빵']);
  note(box, tables, like('race', '미술', 7.5)); // 목록을 바꾸시기 전에 고르신 것이 늦게 닿아도 되살아나지 않는다
  assert.deepEqual(at(box), ['국수', '빵']);
  box.fixed['관심'] = { v: ['차'], at: NOW - 5 * DAY };
  assert.deepEqual(at(box), ['차']);
  assert.deepEqual(at(note(box, tables, like('race', '한강', 1))), ['한강', '차']);
  box.fixed['관심'] = { v: null, at: NOW };
  assert.equal('관심' in read(box, tables, NOW), false);
});

test('목록째 주신 것은 적힌 차례를 지킨다. 가장 약한 영역이 가나다순으로 밀리지 않는다', () => {
  const list = (v, box = empty(), days = 0) => { note(box, tables, did('topik', 'like', { pick: v, by: 'said' }, days)); return box; };
  const box = list(['쓰기', '듣기', '읽기'], undefined, 3);
  assert.deepEqual(read(box, tables, NOW)['관심'].value, ['쓰기', '듣기', '읽기']);
  assert.deepEqual(read(merge(box, list(['읽기', '쓰기'], undefined, 1)), tables, NOW)['관심'].value, ['읽기', '쓰기']); // 나중 목록이 통째로 이긴다
  assert.deepEqual(read(list('영화', box, 0), tables, NOW)['관심'].value, ['영화', '쓰기', '듣기', '읽기']);
});

test('그 앱 안에 두기로 한 것은 켜셨어도 건너가지 않는다', () => {
  assert.equal(slot(opened(boxOf([did('calm', 'mood', { pick: 'rain', by: 'said' })])), '배경').why, 'closed');
});

test('배우는 나와 일하는 나는 섞이지 않는다', () => {
  assert.equal(slot(opened(boxOf(many(9, () => did('topik', 'skip')))), '설명', 'shift').why, 'closed');
  assert.equal(may(axes[0], 'topik', 'shift', { open: false, kind }), true); // 말은 따라간다
});

test('한두 번으로는 바꾸지 않는다', () => {
  assert.equal(slot(opened(boxOf([did('topik', 'skip')])), '설명').used, false);
  assert.equal(slot(opened(boxOf(many(5, () => did('topik', 'skip')))), '설명').used, true);
});

test('셋을 한 번씩 고르신 것은 하나를 세 번 고르신 것이 아니다', () => {
  const like = (...list) => read(boxOf(list.map((pick) => did('topik', 'like', { pick }))), tables, NOW)['관심'], one = like('차', '차', '차'), all = like('차', '빵', '국수');
  assert.deepEqual([one.value, one.sure, all.sure], [['차'], 0.5, 0.25]); assert.deepEqual(like('차', '차', '차', '빵').value, ['차'], '어쩌다 한 번 고르신 것은 뺀다');
  const box = boxOf([did('topik', 'like', { pick: '빵' }), ...many(4, () => did('cafe', 'like', { pick: '차' }))]); assert.deepEqual(Object.keys(read(box, tables, NOW)['관심'].by), ['cafe'], '뽑힌 것을 고르신 앱만 온 곳으로 댄다');
  // 횟수가 같아도 늘 같은 때 여시는 분만 「늘 오시던 때」가 있다
  const at = (list) => read(boxOf(list.map((pick) => did('topik', 'time', { pick }))), tables, NOW)['고른때']; assert.ok(at(many(12, () => '밤')).sure > 0.7); assert.ok(at(many(12, (i) => ['아침', '낮', '저녁', '밤'][i % 4])).sure < 0.2);
  // 늘 같은 묶음을 고르시면 묶음도 값 하나처럼 온 곳을 센다
  const pair = at(many(20, () => ['가', '나'])); assert.deepEqual([pair.value, pair.n, Object.keys(pair.by)], [['가', '나'], 20, ['topik']]);
});

test('말씀이 행동을 이기고, 행동이 어긋나면 바꾸지 않고 되묻는다', () => {
  const said = did('topik', 'time', { pick: '아침', by: 'said' }, 20);
  const box = boxOf([said, ...many(6, (i) => did('cafe', 'time', { pick: '밤' }, 5 - i * 0.5))]);
  assert.equal(read(box, tables, NOW)['고른때'].value, '아침');
  assert.deepEqual(doubt(box, axes[5], NOW), { axis: '고른때', said: '아침', seen: '밤' });
  assert.equal(doubt(boxOf([said, did('cafe', 'time', { pick: '밤' }, 1)]), axes[5], NOW), null);
  assert.equal(doubt(boxOf([said, ...many(8, () => did('cafe', 'time', { pick: '아침' }))]), axes[5], NOW), null);
});

test('요즘 여시는 때가 흩어져 있으면 어느 한 때로 바뀌었느냐고 되묻지 않는다', () => {
  const asks = (seen) => doubt(boxOf([did('topik', 'time', { pick: '아침', by: 'said' }, 10), ...[...seen].map((pick, i) => did('topik', 'time', { pick }, (i + 1) / 24))]), axes[5], NOW)?.seen;
  assert.deepEqual(['밤밤밤밤밤밤', '낮낮저밤새아', '낮저밤낮저밤', '밤밤밤밤밤낮낮낮저저저'].map(asks), ['밤', undefined, undefined, undefined]);
});

test('말씀하시기 전의 행동은 말씀과 다투지 않는다', () => {
  const box = boxOf([...many(9, () => did('topik', 'time', { pick: '밤' }, 30)), did('topik', 'time', { pick: '아침', by: 'said' }, 2)]);
  assert.equal(doubt(box, axes[5], NOW), null);
});

test('본인이 고친 값이 먼저고, 지우신 칸은 새로 말씀하시기 전까지 비워 둔다', () => {
  const box = boxOf([did('topik', 'lang', { pick: 'mn', by: 'said' }, 3)]);
  box.fixed['말'] = { v: 'en', at: NOW - DAY };
  assert.equal(read(box, tables, NOW)['말'].value, 'en');
  box.fixed['말'] = { v: null, at: NOW - DAY };
  assert.equal('말' in read(box, tables, NOW), false);
  note(box, tables, did('cafe', 'lang', { pick: 'ko', by: 'said' }));
  assert.equal(read(box, tables, NOW)['말'].value, 'ko');
});

test('오래된 행동은 옅어져 요즘 행동에 자리를 내준다', () => {
  const box = boxOf([...many(6, () => did('topik', 'skip', {}, 240)), ...many(4, () => did('topik', 'read', {}, 1))]);
  assert.ok(read(box, tables, NOW)['해보기'].value < 0.4);
});

test('지난 날짜는 저절로 빠진다', () => {
  assert.equal('가는날' in read(boxOf([did('topik', 'trip', { pick: '2026-12-20', by: 'said' }, 30)]), tables, NOW), false);
  assert.equal(read(boxOf([did('topik', 'trip', { pick: '2027-01-08', by: 'said' }, 30)]), tables, NOW)['가는날'].value, '2027-01-08');
});

test('빠르기는 그 앱의 보통과 견준 값만 건너간다', () => {
  const slow = (app, base) => read(boxOf(many(24, () => did(app, 'answer', { ms: base * 1.8, expect: base }))), tables, NOW)['빠르기'].value;
  assert.equal(slow('topik', 4000).toFixed(4), slow('topik', 60000).toFixed(4)); // 4초짜리 문제든 1분짜리 글이든 같은 뜻
  assert.ok(slow('topik', 4000) > 1.4 && slow('topik', 4000) < 1.8);
});

test('한 번에 쓰는 시간은 가운데 값으로 읽어, 하루 길게 쓴 날에 흔들리지 않는다', () => {
  assert.equal(read(boxOf([...many(6, () => did('topik', 'close', { ms: 5 * 60000 })), did('topik', 'close', { ms: 90 * 60000 })]), tables, NOW)['한번에'].value, 6);
});

test('말 대장: 놀다가 알아들으면 사흘 미뤄지고, 문제로 맞혀야 지워진다', () => {
  const miss = did('topik', 'answer', { thing: '는대로', result: 'wrong' }, 2);
  const play = did('cafe', 'order', { thing: '는대로', result: 'right' }, 1);
  const proof = did('topik', 'answer', { thing: '는대로', result: 'right' }, 0);
  const of = (...list) => book(boxOf(list), NOW)[0];
  assert.equal(of(miss).state, 'stuck');
  assert.deepEqual([of(miss, play).state, of(miss, play).rest, of(miss, play).app], ['eased', true, 'cafe']);
  assert.equal(of(miss, play, proof).state, 'known');
  assert.equal(of(miss, { ...play, help: 1 }).state, 'stuck'); // 도움을 보고 맞힌 것은 치지 않는다
  assert.equal(book(boxOf([miss, play]), NOW + 5 * DAY)[0].rest, false);
});

test('카페 손님은 함께 쓰기를 켜신 뒤에만 놓친 말을 쓴다', () => {
  const box = boxOf([did('topik', 'answer', { thing: 'S447', result: 'wrong' })]);
  assert.equal(slot(box, '손님말').used, false);
  assert.equal(slot(opened(box), '손님말').value, 'S447');
  // 까닭은 뽑힌 말이 온 앱만 댄다. 공부에서 다 맞히고 카페에서 놓치신 말을 공부에서 놓치셨다고 하지 않는다
  const mixed = opened(boxOf([did('topik', 'answer', { thing: 'S416', result: 'right' }), did('cafe', 'order', { thing: 'S447', result: 'wrong' })]));
  assert.deepEqual([slot(mixed, '손님말').value, slot(mixed, '손님말').from, slot(opened(box), '손님말').from], ['S447', [], ['topik']]);
});

test('여럿이 달라져도 말은 하나만, 한 번 한 말은 다시 하지 않는다', () => {
  const box = opened(boxOf([...many(9, () => did('topik', 'skip')), ...many(40, () => did('topik', 'answer', { ms: 18000, expect: 10000 }))]));
  const got = fit('cafe', tables, box, NOW);
  assert.equal(got.filter((f) => f.changed).length, 2);
  assert.equal(say(got, box).slot, '손님속도');
  box.told['cafe|손님속도'] = NOW;
  assert.equal(say(got, box).slot, '설명');
  box.told['cafe|설명'] = NOW;
  assert.equal(say(got, box), null);
});

test('다음에 열 하나는 까닭과 함께, 「다른 것」을 누르시면 이레 동안 권하지 않는다', () => {
  const box = opened(boxOf([...many(5, () => did('topik', 'close', { ms: 120000 })), did('topik', 'answer', { thing: 'S447', result: 'wrong' })]));
  assert.deepEqual(next(tables, box, NOW, { here: 'shift' }), []); // 배우신 이야기를 일하는 화면에서 꺼내지 않는다
  const list = next(tables, box, NOW, { here: 'topik' });
  assert.deepEqual([list[0].app, list[0].why, list[1].app], ['cafe', '놓친 말 1개', 'calm']);
  box.off['next|cafe'] = { v: true, at: NOW };
  assert.equal(next(tables, box, NOW, { here: 'topik' })[0].app, 'calm');
  assert.equal(next(tables, box, NOW + 8 * DAY, { here: 'topik' })[0].app, 'cafe');
  assert.deepEqual(next(tables, empty(), NOW), []); // 까닭이 없으면 권하지 않는다
});

test('오늘 이미 여신 앱은 빼지 않고 뒤로 보내고, 이튿날에는 제자리로 돌아온다', () => {
  const t = { ...tables, axes: [...axes, { id: 'gone', how: 'latest', cross: 'open', half: 0, need: 0, from: [{ act: 'open', value: 1 }] }] };
  const box = opened([...many(5, () => did('topik', 'close', { ms: 120000 })), did('topik', 'answer', { thing: 'S447', result: 'wrong' }), did('cafe', 'open')].reduce((b, e) => note(b, t, e), empty()));
  assert.deepEqual(next(t, box, NOW).map((x) => [x.app, x.been]), [['calm', false], ['cafe', true]]);
  assert.deepEqual(next(t, box, NOW + DAY).map((x) => x.app), ['cafe', 'calm']);
});

test('찜하고 담으신 것은 한 번이어도 말씀으로 읽는다. 그렇게 할지는 앱이 아니라 표가 정한다', () => {
  const one = (said) => { const t = { ...tables, axes: [{ id: '담은곳', how: 'liked', cross: 'open', half: 60, need: 1, from: [{ act: 'save', of: 'spot', said }] }], needs: [{ app: 'race', slot: '첫길', axis: '담은곳', plain: '한강', floor: 0.45, use: (v) => v[0] }], bridges: {} }; return fit('race', t, opened(note(empty(), t, did('topik', 'save', { spot: '북촌' }))), NOW)[0]; };
  assert.deepEqual([one(true).value, one(true).cell.said, one(false).value, one(false).why], ['북촌', true, '한강', 'unsure']);
});

test('한 번 되돌리시면 그 칸은 그분께 다시 쓰지 않고, 표에는 사람이 남지 않는다', () => {
  const box = opened(boxOf(many(9, () => did('topik', 'skip'))));
  const votes = answer(box, [slot(box, '설명')], 'undid', NOW);
  assert.equal(slot(box, '설명').why, 'undone');
  assert.deepEqual(votes, [{ axis: '해보기', from: 'topik', to: 'cafe', side: 'bad', vote: 1 }]);
});

test('되돌리심이 쌓이면 다리가 닫히고, 그대로 쓰심이 쌓이면 단단해진다', () => {
  const fresh = () => opened(boxOf(many(30, () => did('topik', 'skip'))));
  const seat = (b) => slot(fresh(), '설명', 'cafe', { ...tables, bridges: b });
  const vote = (b, r) => learn({ bridges: b, kind }, answer(fresh(), [seat(b)], r, NOW));
  let b = bridges;
  for (let i = 0; i < 4; i += 1) b = vote(b, 'kept');
  assert.ok(seat(b).trust > seat(bridges).trust);
  b = bridges;
  let n = 0;
  while (seat(b).used) { b = vote(b, 'undid'); n += 1; }
  assert.equal(n, shutsAfter({ good: 4, bad: 1 }, read(fresh(), tables, NOW)['해보기'].sure, 0.4));
  assert.deepEqual(bridges['해보기|*|*'], { good: 4, bad: 1 }); // 사람이 정한 원래 표는 그대로다
});

test('같은 무리의 답은 처음 만난 앱에도 도움이 되고, 다른 무리에는 번지지 않는다', () => {
  const votes = many(12, () => ({ axis: '해보기', from: 'topik', to: 'cafe', side: 'bad', vote: 1 }));
  const after = { bridges: learn(tables, votes), kind };
  assert.ok(bridge(after, '해보기', 'topik', 'race') < 0.5); // 배우기에서 놀이로 가는 길 전체가 약해진다
  assert.ok(bridge(after, '해보기', 'topik', 'cafe') < bridge(after, '해보기', 'topik', 'race')); // 직접 답이 모인 쌍이 더 약하다
  assert.equal(bridge(after, '해보기', 'cafe', 'race'), 0.8); // 놀이에서 놀이로 가는 길은 그대로다
});

test('본인이 말씀하신 값은 남의 되돌림으로 닫히지 않는다', () => {
  const box = boxOf([did('topik', 'lang', { pick: 'mn', by: 'said' })]);
  assert.deepEqual(answer(box, [slot(box, '말')], 'undid', NOW), []);
});

test('싫다고 하신 것은 어느 앱에서든 빠지고, 다시 고르시면 풀린다', () => {
  const box = boxOf([did('topik', 'hide', { pick: 'noya' }, 3), did('cafe', 'hide', { pick: 'cat' }, 2)]);
  assert.deepEqual(read(box, tables, NOW)['싫은것'].value, ['cat', 'noya']);
  assert.deepEqual(read(note(box, tables, did('race', 'show', { pick: 'noya' }, 1)), tables, NOW)['싫은것'].value, ['cat']);
  assert.equal('싫은것' in read(forget(box, 'cafe'), tables, NOW), false);
});

test('「오늘은 가볍게」는 그날로 끝난다', () => {
  const box = boxOf([did('topik', 'easy', { pick: true, by: 'said' })]);
  assert.equal(read(box, tables, NOW)['오늘은가볍게'].value, true);
  assert.equal('오늘은가볍게' in read(box, tables, NOW + DAY), false);
  // 말씀이 아니라 그날치로 고르신 것도, 오늘 다른 것을 고르셨다고 어제 것이 되살아나지 않는다
  const seen = (...list) => read(boxOf(list.map(([pick, days, app = 'topik']) => did(app, 'easy', { pick }, days))), tables, NOW)['오늘은가볍게']?.value;
  assert.deepEqual([seen(['일식', 1]), seen(['일식', 2], ['일식', 1], ['한식', 0]), seen(['한식', 0], ['일식', 1], ['일식', 2]), seen(['일식', 1, 'cafe'], ['일식', 2, 'cafe'], ['한식', 0]), seen([true, 3], [true, 2], [false, 0])], [undefined, '한식', '한식', '한식', false]);
});

test('빼다가 다 빠지면 원래대로', () => {
  assert.deepEqual(without([{ id: 'a' }, { id: 'b' }], ['a']), [{ id: 'b' }]);
  assert.deepEqual(without(['a'], ['a']), ['a']);
});

const LONG = many(120, (i) => did(['topik', 'cafe'][i % 2], ['skip', 'read', 'answer', 'close', 'like'][i % 5], { ms: 3000 + i * 700, expect: 9000, thing: `w${i % 5}`, pick: `t${i % 4}`, result: i % 3 ? 'right' : 'wrong' }, 40 - i / 3));

test('같은 기록이면 적는 차례가 달라도 같은 답이 나온다', () => {
  const mixed = LONG.map((e, i) => [Math.sin(i * 12.9898) * 43758.5453 % 1, e]).sort((x, y) => x[0] - y[0]).map(([, e]) => e);
  assert.deepEqual(round(read(boxOf(mixed), tables, NOW)), round(read(boxOf(LONG), tables, NOW)));
});

test('기기 두 대의 상자는 어느 쪽에서 합쳐도 같고, 한 대에서 쓴 것과 같은 답을 낸다', () => {
  const a = boxOf(LONG.filter((_, i) => i % 3), '폰'), b = boxOf(LONG.filter((_, i) => !(i % 3)), '집');
  const ab = read(merge(a, b), tables, NOW), one = read(boxOf(LONG), tables, NOW);
  assert.deepEqual(round(ab), round(read(merge(b, a), tables, NOW)));
  for (const id of ['해보기', '빠르기', '한번에', '관심']) assert.deepEqual(round([ab[id].value, ab[id].sure, ab[id].by]), round([one[id].value, one[id].sure, one[id].by]));
  assert.deepEqual(round(read(merge(merge(a, b), a), tables, NOW)), round(ab)); // 두 번 합쳐도 두 번 세지 않는다
});

test('상자에는 한 일의 원본이 없고, 아무리 써도 커지지 않는다', () => {
  const small = JSON.stringify(boxOf(LONG)).length;
  const big = boxOf(many(5000, (i) => ({ ...LONG[i % LONG.length], at: NOW - (5000 - i) * 60000 })));
  assert.ok(JSON.stringify(big).length < small * 1.6, `${JSON.stringify(big).length} / ${small}`);
  assert.equal(JSON.stringify(big).includes('expect'), false);
});

test('한 앱에서 온 것을 지우면 그 앱의 자취가 모두 빠진다', () => {
  const box = forget(boxOf(LONG), 'topik', NOW);
  assert.equal(JSON.stringify([box.rows, box.words, box.never]).includes('topik'), false);
  assert.ok(read(box, tables, NOW)['해보기']);
});

test('지우신 것은 옛 상자와 합쳐도 돌아오지 않고, 지우신 뒤에 새로 하신 말씀은 남는다', () => {
  const list = [did('topik', 'time', { pick: '밤', by: 'said' }, 9), did('topik', 'like', { pick: ['걷기', '빵'], by: 'said' }, 9), did('topik', 'answer', { thing: 'a', result: 'wrong' }, 9), did('topik', 'hide', { pick: '민재' }, 9), did('cafe', 'answer', { thing: 'a', result: 'wrong' }, 8)];
  const old = boxOf(list, '집'), phone = forget(boxOf(list, '폰'), 'topik', NOW - 5 * DAY);
  for (const box of [merge(phone, old), merge(old, phone), merge(merge(phone, old), old)]) {
    const me = read(box, tables, NOW);
    assert.deepEqual(Object.keys(me), ['문형']); assert.deepEqual([me['문형'].value[0].app, me['문형'].value[0].wrong], ['cafe', 2]); // 두 기기에서 한 번씩
  }
  // 지운 줄 모르는 집 컴퓨터에서 그 뒤에 새로 고르신 것
  note(old, tables, did('topik', 'time', { pick: '아침', by: 'said' }, 2), '집'); note(old, tables, did('topik', 'like', { pick: '바다', by: 'said' }, 2), '집');
  const me = read(merge(old, phone), tables, NOW);
  assert.deepEqual([me['고른때'].value, me['관심'].value], ['아침', ['바다']]);
  note(phone, tables, did('topik', 'time', { pick: '새벽', by: 'said' }, 7)); assert.equal(read(phone, tables, NOW)['고른때'], undefined, '지우신 때보다 앞선 일은 늦게 와도 적지 않는다');
  // 모두 지우시면 허락까지 처음으로 돌아간다
  const all = forget(opened(boxOf(LONG)), '*', NOW + 1); assert.deepEqual({ ...all, cut: {} }, empty()); assert.equal(merge(opened(boxOf(LONG)), all).open, null);
});

test('같은 말을 두 앱에서 놓쳤으면 앱마다 제 몫이 따로 남는다', () => {
  const miss = (app, days) => did(app, 'answer', { thing: 'a', result: 'wrong' }, days), phone = boxOf([miss('cafe', 5), miss('cafe', 4), miss('topik', 1)], '폰');
  assert.equal(slot(phone, '손님말').value, 'a', '함께 쓰기를 켜지 않으셨어도 카페에서 놓친 말은 카페에 보인다');
  assert.equal(book(phone, NOW)[0].wrong, 3); assert.equal(book(phone, NOW, (app) => app === 'cafe')[0].wrong, 2);
  assert.equal(book(merge(phone, structuredClone(phone)), NOW)[0].wrong, 3, '같은 상자의 사본은 두 번 세지 않는다');
  assert.equal(book(merge(phone, boxOf([miss('cafe', 3), miss('cafe', 2)], '집')), NOW)[0].wrong, 5, '다른 기기에서 놓치신 것은 더한다');
  const left = book(forget(phone, 'topik', NOW), NOW)[0]; assert.deepEqual([left.app, left.wrong, left.state], ['cafe', 2, 'stuck']);
});

test('되돌리신 자리는 내 SYNK에서 다시 켜실 수 있고, 두 기기 가운데 나중 말씀이 이긴다', () => {
  const box = opened(boxOf(many(8, () => did('topik', 'skip')))); answer(box, [slot(box, '설명')], 'undid', NOW);
  const other = again(structuredClone(box), 'cafe', '설명', NOW + 5);
  assert.equal(slot(box, '설명').why, 'undone'); assert.equal(slot(other, '설명').used, true);
  for (const m of [merge(box, other), merge(other, box)]) assert.equal(slot(m, '설명').used, true);
});

// 브라우저의 저장 칸을 흉내 낸다. full이면 적지 못한다
const disk = (data = {}) => ({ data, full: false, getItem: (k) => data[k] ?? null, setItem(k, v) { if (this.full) throw new Error('꽉 참'); data[k] = v; }, removeItem(k) { delete data[k]; } });
let made = 0;
const put = (s, ...list) => s.change((b) => { for (const e of list) note(b, tables, e); }), lang = (s) => read(s.box(), tables, NOW)['말']?.value;
const olds = [{ key: 'old.lang', app: 'topik', to: ['말'], read: (raw) => [{ act: 'lang', pick: raw, by: 'said' }] }];
const desk = (store) => shelf(store, tables, { now: () => NOW, id: () => `기기${(made += 1)}`, stores: olds, old: (k) => store.getItem(k) });

test('로그아웃하셔도 쌓은 것이 사라지지 않고, 다음 분께 넘어가지도 않는다', () => {
  const store = disk({ 'old.lang': 'mn' }), s = desk(store);
  s.catchUp(); put(s, ...many(6, () => did('topik', 'skip'))); assert.equal(lang(s), 'mn');
  s.enter('사라', true); s.enter('사라', false); assert.equal(lang(s), 'mn', '화면을 열 때마다 불러도 그대로다');
  assert.equal(s.leave(), true); s.catchUp();
  assert.deepEqual(read(s.box(), tables, NOW), {}, '빈 상자다. 앞사람의 옛 칸이 다시 들어오지 않는다');
  put(s, did('topik', 'lang', { pick: 'en', by: 'said' })); // 다음 분이 로그인하지 않고 고르셨다
  s.enter('사라', false); assert.deepEqual([lang(s), read(s.box(), tables, NOW)['해보기'].n], ['mn', 6], '돌아오시면 그대로다');
  s.leave(); assert.equal(lang(s), 'en', '로그인하지 않으신 분의 것도 제자리로 돌아온다'); assert.equal(s.leave(), true); assert.equal(lang(s), 'en');
  s.enter('사라', true); assert.equal(read(s.box(), tables, NOW)['해보기'].n, 6); assert.equal(Object.keys(store.data).some((k) => k.includes('@')), false);
  s.enter('바트', true); assert.deepEqual(read(s.box(), tables, NOW), {}, '로그아웃하지 않고 계정만 바꾸셔도 섞이지 않는다');
  s.enter('사라', true); assert.equal(read(s.box(), tables, NOW)['해보기'].n, 6);
});

test('로그인 전에 하신 것도 본인 것이면 두 번 세지 않고 합쳐진다', () => {
  const s = desk(disk()); put(s, ...many(5, () => did('topik', 'skip'))); s.enter('사라', true); s.leave();
  put(s, ...many(3, () => did('topik', 'skip'))); s.enter('사라', true);
  assert.equal(read(s.box(), tables, NOW)['해보기'].n, 8); s.leave(); s.enter('사라', true); assert.equal(read(s.box(), tables, NOW)['해보기'].n, 8);
});

test('창을 둘 열어 두고 번갈아 쓰셔도 앞의 것이 남고, 저장이 막혀도 그 창에서는 이어진다', () => {
  const store = disk(), a = desk(store), b = desk(store);
  put(a, did('topik', 'skip')); put(b, did('topik', 'skip')); put(a, did('topik', 'lang', { pick: 'mn', by: 'said' })); put(b, did('topik', 'skip'));
  assert.deepEqual([read(b.box(), tables, NOW)['해보기'].n, lang(b)], [3, 'mn']);
  store.full = true; put(a, did('topik', 'skip')); assert.equal(read(a.box(), tables, NOW)['해보기'].n, 4);
  const blocked = desk({ getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); }, removeItem() { throw new Error('막힘'); } });
  put(blocked, did('topik', 'lang', { pick: 'mn', by: 'said' })); blocked.enter('사라', true); assert.equal(lang(blocked), 'mn'); assert.equal(blocked.leave(), false); assert.equal(lang(blocked), undefined);
});

test('새 판의 상자를 옛 화면이 덮어쓰지 않는다', () => {
  const store = disk({ 'synk.me.v1': '{"v":2,"새것":1}' }), s = desk(store);
  put(s, did('topik', 'lang', { pick: 'mn', by: 'said' })); assert.equal(lang(s), 'mn'); assert.equal(store.data['synk.me.v1'], '{"v":2,"새것":1}');
});

test('표가 스스로 살핀다: 안 읽는 기록, 새는 칸, 지금과 설계 뒤의 자리 수', () => {
  const a = audit(tables);
  assert.deepEqual(a.unread.sort(), ['고른때', '관심', '가는날', '싫은것', '오늘은가볍게'].sort());
  assert.deepEqual(a.leaks, ['cafe.배경']); // 안에 두기로 한 것을 다른 앱이 부르면 짚어 준다
  assert.equal(a.today, 1);
  assert.equal(a.seats, 4); // 말, 설명, 손님속도, 손님말. 일하는 쪽의 설명은 세지 않는다
  assert.deepEqual(audit({ ...tables, needs: [{ app: 'x', slot: 'y', axis: '없는축' }], calls: [] }).unknown, ['x.y']);
});

test('묻지 않고 건너뛰는 칸은 다른 앱에서 본 행동으로는 열리지 않고, 말씀으로는 열린다', () => {
  const t = { ...tables, needs: [{ app: 'cafe', slot: '첫설명', axis: '해보기', plain: '보임', risk: 'skip', floor: 0.6, use: (v) => (v === true || v > 0.7 ? '건너뜀' : undefined) }] };
  assert.equal(fit('cafe', t, opened(boxOf(many(60, () => did('topik', 'skip')))), NOW)[0].why, 'unsure');
  assert.equal(fit('cafe', t, opened(boxOf([{ at: NOW - 1000, app: 'topik', act: 'skip', by: 'said' }])), NOW)[0].value, '건너뜀');
  assert.equal(fit('cafe', t, boxOf(many(60, () => did('cafe', 'skip'))), NOW)[0].value, '건너뜀');
  // 이 앱에서 본 것만으로 건너뛰던 칸은, 다른 앱에서 무엇을 하셔도 그대로다
  const see = (own, other) => fit('cafe', t, opened(boxOf([...many(own, () => did('cafe', 'skip')), ...many(other, () => did('topik', 'skip'))])), NOW)[0].value;
  assert.deepEqual([[60, 1], [60, 60], [12, 5], [0, 60]].map(([a, b]) => see(a, b)), ['건너뜀', '건너뜀', '건너뜀', '보임']);
});

test('말 대장은 앱을 열 때 오래된 말을 비운다', () => {
  const word = (thing, result, ago, help = 0) => ({ at: NOW - ago * DAY, app: 'topik', act: 'answer', thing, result, help });
  const box = boxOf([word('늘맞힌말', 'right', 40), word('요즘맞힌말', 'right', 5), word('놓친말', 'wrong', 300), word('넘긴말', 'wrong', 200), word('넘긴말', 'right', 150), word('도움본말', 'right', 90, 1)]);
  note(box, tables, { at: NOW, app: 'topik', act: 'open' });
  assert.deepEqual(Object.keys(box.words).sort(), ['놓친말', '도움본말', '요즘맞힌말'].sort());
});

/* ── 검수에서 걸렸던 것들 ── */

test('한쪽에서 지우신 뒤 새로 하신 일은 옛 사본과 합쳐도 남고, 지우신 것은 돌아오지 않는다', () => {
  const miss = (days) => did('topik', 'answer', { thing: 'a', result: 'wrong' }, days), old = boxOf([...many(8, () => did('topik', 'skip', {}, 9)), miss(9), miss(8), miss(7)]);
  const phone = boxOf([...many(6, () => did('topik', 'skip', {}, 1)), miss(1)], '', forget(structuredClone(old), 'topik', NOW - 5 * DAY));
  for (const box of [merge(phone, old), merge(old, phone), merge(merge(old, phone), old)]) { const me = read(box, tables, NOW); assert.deepEqual([me['해보기'].n, me['문형'].value[0].wrong], [6, 1]); }
});

test('바꾸신 날이 지나면 비워 둔다. 바꾸시기 전의 날로 돌아가지 않는다', () => {
  const day = (n) => new Date(NOW + n * DAY).toISOString().slice(0, 10), trip = (app, n, ago) => did(app, 'trip', { pick: day(n), by: 'said' }, ago), when = (box) => read(box, tables, NOW)['가는날']?.value;
  const first = boxOf([trip('topik', 60, 9)], '집'); assert.equal(when(first), day(60));
  for (const box of [boxOf([trip('topik', 60, 9), trip('cafe', -4, 8)]), merge(first, boxOf([trip('topik', -4, 8)], '폰')), { ...first, fixed: { '가는날': { v: day(-4), at: NOW - 8 * DAY } } }]) assert.equal(when(box), undefined);
});

test('놓치신 까닭은 나중에 놓치신 것을 따른다', () => {
  const miss = (why, days) => did('topik', 'answer', { thing: 'a', result: 'wrong', why }, days), a = boxOf([miss('audio', 5)]), b = boxOf([miss('audio', 5), miss(undefined, 1)]);
  for (const box of [b, merge(a, b), merge(b, a)]) assert.equal(book(box, NOW)[0].why, undefined);
});

test('옛 칸 여럿에 나눠 적힌 취향을 하나도 버리지 않고 적힌 차례대로 모은다', () => {
  const t = { ...tables, axes: [{ id: '관심', how: 'liked', cross: 'open', from: [{ act: 'pick', of: 'pick' }] }] }, cells = { x: 'a,b', y: 'b,c', z: 'd' };
  const like = (key, app = 'topik') => ({ key, app, to: ['관심'], read: (raw) => [{ act: 'pick', pick: raw.split(','), by: 'said' }] });
  assert.deepEqual(read(seed(empty(), t, [like('x'), like('y'), like('z', 'cafe')], (k) => cells[k], NOW), t, NOW)['관심'].value, ['a', 'b', 'c', 'd']);
});

test('모양이 다른 옛 칸 하나가 상자를 여는 일도, 나머지 옛 칸을 옮기는 일도 막지 않는다', () => {
  const run = (bad) => { const store = disk({ 'old.lang': 'mn', bad: '{}' }), open = () => lang((() => { const s = shelf(store, tables, { now: () => NOW, stores: [{ key: 'bad', app: 'cafe', to: ['말'], read: bad }, ...olds], old: (k) => store.getItem(k) }); s.catchUp(); return s; })()); return [open(), open()]; };
  for (const bad of [(r) => JSON.parse(`${r}}`), (r) => JSON.parse(r).list, () => null, (r) => JSON.parse(r), () => 3, () => [null], () => [undefined, { act: 'x' }]]) assert.deepEqual(run(bad), ['mn', 'mn'], String(bad)); // 처음 열 때와 다시 열 때
});

test('쓰시는 동안 앱이 제 칸에 적은 것은 이분의 상자에 담기고, 다음 분께 넘어가지 않는다', () => {
  const store = disk(), s = desk(store); s.enter('사라', true); store.data['old.lang'] = 'mn';
  s.leave(); s.catchUp(); assert.equal(lang(s), undefined); s.enter('사라', false); assert.equal(lang(s), 'mn');
});

test('이미 스스로 적기 시작한 앱의 옛 칸은 읽지 않는다. 같은 일을 두 번 세지 않는다', () => {
  const late = (app) => { const store = disk(), s = desk(store); put(s, did(app, 'lang', { pick: 'en', by: 'said' }, 9)); store.data['old.lang'] = 'mn'; s.catchUp(); s.catchUp(); return Object.keys(s.box().rows).filter((k) => k.startsWith('말|')).length; };
  assert.deepEqual([late('topik'), late('cafe')], [1, 2]);
});

test('저장이 빠듯하거나 막힌 동안에도 먼저 쓰시던 분의 것과 다른 창이 적은 것이 사라지지 않는다', () => {
  const tight = disk(), set = tight.setItem; let room = Infinity; tight.setItem = (k, v) => { if (Object.entries({ ...tight.data, [k]: v }).reduce((n, [a, b]) => n + a.length + b.length, 0) > room) throw new Error('꽉 참'); set.call(tight, k, v); };
  const s = desk(tight); put(s, did('topik', 'lang', { pick: 'mn', by: 'said' })); room = JSON.stringify(tight.data).length + 40;
  s.enter('바트', false); s.leave(); assert.equal(lang(s), 'mn');
  // 꽉 찬 채 더 고르시고 로그아웃한 뒤 창을 닫으셔도, 그전에 적혀 있던 것은 남는다
  room = Infinity; s.enter('사라', false); put(s, ...many(9, () => did('topik', 'skip'))); room = JSON.stringify(tight.data).length + 20;
  put(s, did('topik', 'like', { pick: ['국립중앙박물관', '경복궁', '북촌한옥마을'], by: 'said' })); assert.equal(s.leave(), false);
  room = Infinity; const back = desk(tight); back.enter('사라', false); assert.equal(read(back.box(), tables, NOW)['해보기'].n, 9);
  const store = disk(), a = desk(store), b = desk(store); put(a, did('topik', 'skip')); store.full = true; put(a, did('topik', 'lang', { pick: 'mn', by: 'said' })); store.full = false;
  put(b, did('topik', 'like', { pick: '바다', by: 'said' })); put(a, did('topik', 'skip')); const me = read(desk(store).box(), tables, NOW);
  assert.deepEqual([me['말'].value, me['관심'].value, me['해보기'].n], ['mn', ['바다'], 2]);
  const blocked = shelf(disk(), tables, { stores: olds, old: () => { throw new Error('막힘'); } }); assert.doesNotThrow(() => blocked.catchUp());
});

test('까닭이 빈 줄은 말하지 않고, 권하는 줄은 값이 온 곳을 안다', () => {
  const box = opened(boxOf([...many(10, () => did('topik', 'skip')), did('topik', 'answer', { thing: 'a', result: 'wrong' })])), t = { ...tables, needs: needs.map((n) => (n.slot === '손님말' ? { ...n, line: () => '' } : n)) };
  assert.equal(say(fit('cafe', tables, box, NOW), box).slot, '손님말'); assert.equal(say(fit('cafe', t, box, NOW), box).slot, '설명');
  assert.equal(next({ ...tables, calls: [{ ...calls[0], line: (v, n, cell) => Object.keys(cell.by).join() }] }, box, NOW)[0].why, 'topik');
});
