// SYNK HANGUL 365의 Day 8부터, 카페 골목(Day 8~14), 새 친구 거리(Day 15~21), 편의점 골목(Day 22~28), 분식집 거리(Day 29~35), 고시원과 내 방(Day 36~42), 지하철역(Day 43~49), 시장(Day 50~56)의 하루 자료와 주문 읽기 (2026-12-16, 편의점 골목부터 12-19)
// 놓은 조각을 말한 대로 주문으로 읽는지, 몽골어 주문 뜻의 꼴, 하루의 차례, 보이는 말의 뜻과 나는 말의 소리가 빠짐없는지,
// 엔진이 받는 길이의 문항 열쇠인지를 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../experiences/mongle-app/week-days.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';
import { PARTS, groupsOf, readOrder } from '../experiences/mongle-app/lib/order.mjs';
import { fileOfLine } from '../experiences/mongle-app/lib/voice-key.mjs';
import { bandOver, cardsView, deskFrame, deskOf, isDesk, phoneOf, streetY } from '../experiences/mongle-app/lib/frame.mjs';
import { STREET_COPY } from '../experiences/mongle-app/street-copy.mjs';
import { join, split } from '../experiences/mongle-app/lib/compose.mjs';
import { GLUE, OB, PRICE, STREET_DAYS, STREET_PICS, STREET_SIGNS, cardSay, endingSay, haveRights, hourSay, joinTiles, linesIn, meanOf, numberMean, orderMean, placeSay, placeShort, sayPrice, saysOf, shownIn, spoken, topicOf, totalOf, totalsOf, unitsFor, wordsMet } from '../experiences/mongle-app/street-days.mjs';
import { itemFor } from '../experiences/mongle-app/street-steps.mjs';
import { allItems } from '../experiences/mongle-app/lib/bank.mjs';
import { parseKey } from '../experiences/mongle-app/lib/record.mjs';
import { MEMO } from '../experiences/mongle-app/street-8.mjs';

const APP = new URL('../experiences/mongle-app/', import.meta.url);
const CAFE = [8, 9, 10, 11, 12, 13, 14];
const MEETUP = [15, 16, 17, 18, 19, 20];
const SHOPS = [22, 23, 24, 25, 26, 27, 28];
const MEALS = [29, 30, 31, 32, 33, 34, 35];
const ROOMS = [36, 37, 38, 39, 40, 41, 42];
const RAILS = [43, 44, 45, 46, 47, 48, 49];
const STALLS = [50, 51, 52, 53, 54, 55, 56];
const SHORT = [...SHOPS, ...MEALS, ...ROOMS, ...RAILS, ...STALLS]; // 닫는 몫이 짧은 하루들(Day 22부터)
const STREET = [...CAFE, ...MEETUP, 21, ...SHORT];
// 하루의 걸음과, 그날을 닫은 뒤의 더 하기
const stepsAll = (day) => [...STREET_DAYS[day].steps, ...(STREET_DAYS[day].more ?? [])];
const CYR = /[Ѐ-ӿ]/;

test('놓은 조각을 말한 대로 주문으로 읽는다', () => {
  assert.deepEqual(readOrder(['아이스', '아메리카노', '두', '잔', '주세요']).items, [{ ob: 'iceame', n: 2, odd: false }]);
  assert.deepEqual(readOrder(['빵', '두', '잔', '주세요']).items, [{ ob: 'breadcup', n: 2, odd: true, of: 'bread' }], '잔으로 센 빵은 잔에 담겨 나온다');
  assert.deepEqual(readOrder(['이거', '주세요'], { point: 'cake' }).items, [{ ob: 'cake', n: 1, odd: false }]);
  assert.deepEqual(readOrder(['물', '그리고', '물', '주세요']).items, [{ ob: 'water', n: 2, odd: false }], '같은 것은 한 줄로 모은다');
  assert.equal(readOrder([]).why, 'empty');
  assert.equal(readOrder(['아메리카노']).why, 'give');
  assert.equal(readOrder(['아메리카노', '주세요', '주세요']).why, 'order');
  assert.equal(readOrder(['라테', '두', '주세요']).why, 'unit', '「두」 뒤에는 잔이나 개가 온다');
  assert.equal(readOrder(['아이스', '빵', '주세요']).why, 'iced', '아이스 빵은 없다: 이 가게가 아이스로 내지 않는 것');
  assert.equal(readOrder(['아이스', '주스', '주세요']).why, 'iced', '주스는 아이스로 고르지 않는다(차례 탓이 아니다)');
  assert.equal(readOrder(['따뜻한', '주스', '주세요']).why, 'hot');
  assert.equal(readOrder(['아이스', '물', '주세요']).why, 'iced', '물은 따뜻한만 고른다');
  assert.deepEqual(readOrder(['따뜻한', '물', '주세요']).items, [{ ob: 'water', n: 1, odd: false }], '카페에서 흔한 따뜻한 물은 받는다');
  assert.equal(readOrder(['비행기', '주세요']).why, 'thing');
  assert.equal(readOrder(['그리고', '초코 케이크', '하나', '주세요']).why, 'order', '「그리고」는 두 묶음 사이에만 온다');
  assert.equal(readOrder(['아이스', '이거', '주세요'], { point: 'bread' }).why, 'order', '아이스 이거는 없다');
  assert.equal(readOrder(['버거', '두 잔', '콜라', '두 개', '주세요']).why, 'unit', '버거는 잔으로 세지 않는다');
  assert.deepEqual(readOrder(['물', '두 개', '주세요']).items, [{ ob: 'water', n: 2, odd: false }], '물은 개로도 센다');
});

test('잇는 주문은 묶음마다 끊어 읽고, 잔에 담은 케이크도 값을 받고, 세 가지를 시켜도 점원이 값을 말한다', () => {
  assert.deepEqual(groupsOf(['콜라', '하나', '버거', '하나', '주세요']), [['콜라', '하나'], ['버거', '하나', '주세요']]);
  assert.deepEqual(groupsOf(['물', '빵', '주세요']), [['물'], ['빵', '주세요']]);
  assert.deepEqual(groupsOf(['아이스', '라테', '한 잔', '그리고', '초코 케이크', '하나', '주세요']), [['아이스', '라테', '한 잔'], ['그리고'], ['초코 케이크', '하나', '주세요']]);
  assert.equal(totalOf(readOrder(['초코 케이크', '두 잔', '주세요']).items), 10000, '잔에 담은 케이크도 케이크 값이다');
  const free14 = STREET_DAYS[14].steps.flatMap(([k, x]) => (k === 'talk' ? x.turns : [])).find((t) => t.free).tiles;
  assert.ok(totalsOf(free14).has(16000), '아메리카노 한 잔, 라테 두 잔, 초코 케이크 하나를 한 번에 시킨 값');
  // 마음대로 시키는 걸음에 놓인 것을 「하고」로 모두 이어 시켜도 점원이 말할 값이 구울 소리에 들어 있다(Day 28의 네 가지)
  for (const [day, d] of Object.entries(STREET_DAYS)) for (const [k, x] of d.steps) {
    if (k !== 'talk' || !x.turns.some((t) => t.total)) continue;
    for (const { tiles } of x.turns.filter((t) => t.free && t.tiles.includes('하고'))) {
      const goods = tiles.filter((w) => w !== '하고' && w !== '주세요'), glue = tiles.length - goods.length - 1, all = goods.slice(0, glue + 1);
      const sum = totalOf(readOrder([...all.flatMap((w, i) => (i ? ['하고', w] : [w])), '주세요']).items);
      assert.ok(totalsOf(tiles).has(sum), `Day ${day}: ${all.join(', ')}를 다 시킨 값 ${sum}`);
    }
  }
  assert.ok(unitsFor('사천 원이에요').includes('ko.grammar.G212'));
  assert.ok(unitsFor('버거 하나 주세요').includes('ko.word.w0784'));
});

test('몽골어 주문 뜻은 잔이면 аяга, 개면 ширхэг를 수사 뒤에 둔다', () => {
  const mn = (ko) => orderMean(ko)?.[0];
  assert.equal(mn('아이스 아메리카노 한 잔 주세요'), 'Нэг аяга мөстэй американо авъя.');
  assert.equal(mn('따뜻한 라테 두 잔 주세요'), 'Хоёр аяга халуун латте авъя.');
  assert.equal(mn('크림빵 네 개 주세요'), 'Дөрвөн ширхэг кремтэй талх авъя.');
  assert.equal(mn('아이스 아메리카노 한 잔 그리고 케이크 하나 주세요'), 'Нэг аяга мөстэй американо, бас нэг бялуу авъя.');
  assert.equal(mn('이거 두 개 주세요'), 'Үүнээс хоёрыг авъя.');
  assert.equal(mn('이거 주세요'), 'Үүнийг авъя.');
  assert.match(mn('빨대 두 개 주세요'), /өгнө үү\.$/);
  assert.equal(orderMean('안녕하세요'), null);
  // 수사 바로 뒤에 -тай 꼴이 오면 「얼음 한 개 든」으로 읽힌다
  for (const ko of ['아이스 아메리카노 두 잔 주세요', '크림빵 세 개 주세요', '아아 네 잔 주세요']) assert.doesNotMatch(mn(ko), /(нэг|хоёр|гурван|дөрвөн) \S+(тай|тэй|той)(?![Ѐ-ӿ])/i, ko);
});

test('거리의 하루는 아침 길로 열고 오늘 할 수 있게 된 말로 닫는다', () => {
  assert.equal(D.BUILT, 56);
  for (const day of [...CAFE, ...MEETUP, ...SHORT]) {
    const steps = STREET_DAYS[day].steps, kinds = steps.map(([k]) => k);
    assert.equal(kinds[0], 'recall', `Day ${day}`);
    assert.equal(kinds.at(-1), 'finish', `Day ${day}`);
    // Day 22부터 밤 정리는 하루의 몫이 아니라 「더 하기」의 첫 줄이다
    if (SHORT.includes(day)) { assert.ok(!kinds.includes('night'), `Day ${day}`); assert.equal(D.moreOf(day)[0][0], 'night', `Day ${day} 더 하기의 첫 줄`); } else assert.equal(kinds.at(-2), 'night', `Day ${day}`);
    assert.equal(STREET_DAYS[day].parts.reduce((s, n) => s + n, 0), steps.length, `Day ${day} 칸마다의 걸음 수`);
    assert.deepEqual(D.stepsOf(day, 'mn'), steps);
  }
});

test('Day 21은 아침 길과 밤 정리 없이 혼자 확인하고 닫는다', () => {
  const steps = STREET_DAYS[21].steps, kinds = steps.map(([k]) => k);
  assert.ok(!kinds.includes('recall') && !kinds.includes('night'), kinds.join(' '));
  assert.equal(kinds.at(-1), 'quiz');
  assert.equal(STREET_DAYS[21].parts.reduce((s, n) => s + n, 0), steps.length);
});

test('보이는 말은 모두 몽골어와 영어 뜻이 있다', () => {
  const mean = (ko, lang) => meanOf(ko, lang) ?? D.WORDS[ko]?.[lang][1] ?? D.WORDS[ko.replace(/[.!?]$/, '')]?.[lang][1] ?? '';
  // 걸음에 보이는 말에 더해, 그날의 새 낱말(아침 길과 낱말 카드가 다시 꺼낸다)도 뜻이 있어야 한다
  for (const day of STREET) for (const step of [...stepsAll(day), ['words', { list: STREET_DAYS[day].words ?? [] }]]) for (const ko of step[0] === 'words' ? step[1].list : shownIn(step)) {
    assert.ok(CYR.test(mean(ko, 'mn')), `Day ${day} ${step[0]} 「${ko}」의 몽골어 뜻`);
    assert.ok(mean(ko, 'en').trim(), `Day ${day} ${step[0]} 「${ko}」의 영어 뜻`);
  }
});

// 낱말 소리(받아쓰기, 글쇠, 틀리게 지은 말)는 build/bake_lines.mjs --list와 걷기 시험이 센다
test('점원과 나의 말은 모두 구운 소리가 있다', () => {
  for (const day of STREET) for (const step of stepsAll(day))
    for (const [who, text] of linesIn(step)) assert.ok(fs.existsSync(new URL(`assets/voice/${fileOfLine(`${who}:${text}`)}`, APP)), `Day ${day} ${step[0]} ${who}: ${text}`);
});

test('화면 글은 몽골어와 영어가 같은 자리에 다 있다', () => {
  const shape = (o, p = '') => (o && typeof o === 'object' ? Object.keys(o).sort().flatMap((k) => shape(o[k], `${p}.${k}`)) : [`${p}:${typeof o}`]);
  assert.deepEqual(shape(STREET_COPY.mn), shape(STREET_COPY.en));
});

test('이미 읽을 줄 아는 사람은 Day 8부터 걷고, 건너뛴 날도 남는다', () => {
  const s = C.openAfter(C.fresh(), 7);
  assert.equal(C.doneCount(s), 7);
  assert.equal(C.isDone(s, 3), false, '건너뛴 날은 마친 날로 치지 않는다');
  const store = new Map([[C.STORAGE_KEY, JSON.stringify({ ...s, from: 5 })]]);
  assert.equal(C.load({ getItem: (k) => store.get(k) ?? null }).from, 0, '7이 아닌 시작 Day는 받지 않는다');
});

// 엔진은 문항 이름(itemKey)과 'family:' 머리말을 붙인 묶음 이름을 120자까지 받는다. 넘으면 기록이 조용히 빠진다(Day 14의 긴 주문이 아침 길에서 그랬다)
test('걸음과 아침 길의 문항 열쇠는 엔진이 받는 길이다', () => {
  const ok = (it) => it.itemKey.length <= 120 && `family:${it.familyKey}`.length <= 120;
  const texts = (v, f) => { if (typeof v === 'string') f(v); else if (Array.isArray(v)) v.forEach((x) => texts(x, f)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => texts(x, f)); };
  for (const day of STREET) for (const [, data] of stepsAll(day)) texts(data, (t) => {
    if (!/[가-힣]/.test(t) || /[A-Za-z\u0400-\u04FF]/.test(t)) return;
    for (const kind of ['line', 'turn', 'said', 'word', 'talk']) assert.ok(ok(itemFor(kind, t, 'single-choice')), `Day ${day} ${kind} ${t}`);
  });
  for (let day = 9; day <= D.BUILT + 1; day += 1) for (const ko of new Set([...saysOf(day - 1), ...wordsMet(day - 1)]))
    for (const kind of ['said', 'word']) assert.ok(ok(itemFor(kind, ko, 'single-choice')), `아침 길 Day ${day} ${kind} ${ko}`);
  assert.ok(itemFor('said', '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요', 'single-choice').itemKey.length <= 113, 'Day 14의 긴 주문');
});

test('대본 속 합계는 값표 합계와 같다(주문 다음에 점원이 말하는 값, 하루 머리의 주문과 값)', () => {
  // 놓는 조각으로 자른다: 두 낱말 조각(두 잔, 딸기 주스)을 먼저 본다
  const tilesOf = (s) => { const w = s.replace(/[.!?]$/, '').replace(/([가-힣]+)하고 /g, '$1 하고 ').split(' '), out = []; for (let i = 0; i < w.length; i += 1) { const two = `${w[i]} ${w[i + 1]}`; if (w[i + 1] && PARTS[two]) { out.push(two); i += 1; } else out.push(w[i]); } return out; };
  const wonOf = (s) => { const m = numberMean(s.replace(/[.!?]$/, '')); return m ? Number(m[1].replace(/[^0-9]/g, '')) : null; };
  let seen = 0;
  const check = (order, price, where) => {
    const r = readOrder(tilesOf(order)), n = wonOf(price);
    if (r.why || n == null) return;
    seen += 1;
    assert.equal(n, totalOf(r.items), `${where}: 「${order}」 다음 「${price}」`);
  };
  for (const day of Object.keys(STREET_DAYS).map(Number)) {
    const { says = [], steps } = STREET_DAYS[day];
    if (says.length > 1) check(says[0], says[1], `Day ${day} 머리`);
    for (const [kind, d] of [...steps, ...(STREET_DAYS[day].more ?? [])]) if (kind === 'voice') d.talk.forEach((x, i) => { const y = d.talk[i + 1]; if (x.me && y && !y.me) check(x.t, y.t, `Day ${day} voice`); });
  }
  assert.ok(seen >= 2, `견준 합계 ${seen}`);
});

/* ── 편의점 골목(Day 22~28) ── */
test('「하고」는 앞 물건에 붙어 두 가지를 잇고, 잇는 것이 없으면 차례 틀림이다', () => {
  const read = (...tiles) => readOrder(tiles), got = (r) => r.items?.map((x) => [x.ob, x.n]);
  assert.deepEqual(got(read('사과', '하고', '배', '주세요')), [['apple', 1], ['pear', 1]]);
  assert.deepEqual(got(read('배', '두 개', '하고', '사과', '하나', '주세요')), [['pear', 2], ['apple', 1]]);
  assert.deepEqual(got(read('사과', '하고', '배', '하고', '포도', '주세요')), [['apple', 1], ['pear', 1], ['grapes', 1]]);
  assert.deepEqual(got(read('콜라', '하나', '그리고', '버거', '하나', '주세요')), [['cola', 1], ['burger', 1]]);
  assert.deepEqual(got(read('사과', '하고', '배', '하고', '주세요')), [['apple', 1], ['pear', 1]], '이은 것마다 「하고」를 붙인 말도 받는다');
  for (const bad of [['하고', '사과', '주세요'], ['사과', '하고', '하고', '배', '주세요'], ['사과', '배', '하고', '주세요'], ['사과', '하고', '주세요']]) assert.equal(read(...bad).why, 'order', bad.join(' '));
  assert.deepEqual(groupsOf(['사과', '하고', '배', '주세요']), [['사과', '하고'], ['배', '주세요']], '소리는 「사과하고」에서 끊는다');
  assert.deepEqual(groupsOf(['사과', '하고', '배', '하고', '주세요']), [['사과', '하고'], ['배', '하고'], ['주세요']], '「배하고」와 「주세요」는 굽지 않은 한 덩이로 읽지 않는다');
  for (const x of ['을', '를', '과', '와', '하고', '이랑', '랑']) assert.ok(GLUE.has(x), `${x}는 앞말에 붙여 쓴다`);
});

test('짧은 하루: 닫는 몫은 열 걸음 안이고 숙제는 하나이며, 새 낱말은 여섯에서 아홉(거리의 마지막 날은 없음)이며, 나머지는 더 하기로 뗀다', () => {
  for (const day of SHORT) {
    const { steps, parts, words, says, more } = STREET_DAYS[day], kinds = steps.map(([k]) => k);
    assert.ok(steps.length <= 10, `Day ${day} ${steps.length}걸음`);
    assert.equal(parts.length, 4, `Day ${day} 칸 수`);
    assert.ok(!kinds.includes('rest'), `Day ${day}는 쉬는 자리가 따로 없다`);
    assert.equal(kinds[1], 'sign'); assert.equal(steps[1][1].word, STREET_DAYS[day].sign, `Day ${day} 간판`);
    assert.equal(steps[0][1].n, 5); assert.equal(more[0][1].list.length, 4, `Day ${day} 밤 정리`);
    assert.equal(parts.reduce((a, b) => a + b, 0), steps.length, `Day ${day} 칸의 합`);
    // 숙제: 짓는 것(받아쓰기, 문자 답)이 하나이고, 없으면 읽고 답하는 문자가 하나다(Day 28). 읽기만 하는 문자가 장면으로 더 있는 날(Day 35)은 짓는 것만 센다
    assert.equal(steps.filter(([k, d]) => k === 'write' || (k === 'chat' && d.reply)).length || kinds.filter((k) => k === 'chat').length, 1, `Day ${day} 숙제는 문자 답이나 받아쓰기 하나`);
    for (const [kind, d] of steps) if (kind === 'have') assert.ok(d.rounds.length <= 3, `Day ${day} 같은 물음을 세 번 넘게 되풀이하지 않는다`);
    assert.equal(new Set(words).size, words.length);
    if (day % 7 === 0) { assert.deepEqual([words, says], [[], []]); } else { assert.ok(words.length >= 6 && words.length <= 9, `Day ${day} 새 낱말 ${words.length}`); assert.ok(says.length); }
    // 새 낱말은 앞에서 만난 적이 없고, 그날 화면에 나온다
    const before = new Set(wordsMet(day - 1)), shown = new Set([...steps.flatMap(shownIn), ...steps.flatMap(linesIn).map((x) => x[1]), ...steps.filter(([k]) => k === 'chat').flatMap(([, d]) => [...(d.msgs ?? []), ...(d.after ?? [])].map((m) => m.text))].flatMap((x) => [x, ...x.replace(/[.,!?]/g, '').split(' ')]));
    for (const w of words) { assert.ok(!before.has(w), `Day ${day} 「${w}」는 앞에서 만났다`); assert.ok([...shown].some((x) => x === w || x.startsWith(w) || x.includes(w)), `Day ${day} 「${w}」가 화면에 나오지 않는다`); }
    assert.ok(more.length >= 2 && more.length <= 4, `Day ${day} 더 하기 ${more.length}`);
    for (const [kind] of more) assert.ok(STREET_COPY.mn.moreKind[kind] && STREET_COPY.en.moreKind[kind], `더 하기 ${kind}의 이름`);
    assert.deepEqual(D.moreOf(day), more);
  }
  for (const day of [...CAFE, ...MEETUP, 21]) assert.deepEqual(D.moreOf(day), [], `Day ${day}`);
});

test('있는지, 어디 있는지 답하기(have): 손님마다 맞는 답이 하나이고, 답마다 한 번은 쓰이고, 그림이 있다', () => {
  let seen = 0;
  for (const day of SHOPS) for (const [kind, d] of stepsAll(day)) {
    if (kind !== 'have') continue;
    seen += 1;
    const rights = haveRights(d);
    d.rounds.forEach(([, , ob], i) => { if (d.rounds.slice(0, i).some((r) => r[2] === ob)) assert.equal(rights[i], d.answers.at(-1), `Day ${day}: 앞 손님이 가져간 물건은 없다`); });
    assert.deepEqual([...new Set(rights)].sort(), [...d.answers].sort(), `Day ${day}: 쓰이지 않는 답이 있다`);
    assert.equal(new Set(d.rounds.map(([, said]) => said)).size, d.rounds.length, `Day ${day}: 같은 물음`);
    for (const ob of [...d.shelf, ...(d.near ?? []), ...d.rounds.map((r) => r[2])]) { assert.ok(OB[ob], ob); assert.ok(fs.existsSync(new URL(`assets/img/ob-${ob}.webp`, APP)), `그림 ob-${ob}`); }
    assert.ok(!(d.near ?? []).some((ob) => d.shelf.includes(ob)), `Day ${day}: 한 물건이 두 자리에 있다`);
    for (const [, said] of d.rounds) { assert.match(said, /(있어요|어디 있어요)\?$/); for (const L of ['mn', 'en']) assert.ok(meanOf(said, L), `「${said}」의 뜻`); }
  }
  assert.equal(seen, 2);
});

test('가게에서 오가는 값은 그날의 값표와 영수증에 맞는다', () => {
  const sum = (put) => put.reduce((s, [ob, n = 1]) => s + PRICE[ob] * n, 0), won = (s) => Number((numberMean(s.replace(/^모두 /, '').replace(/^.+에 /, '').replace(/[.!?]$/, '')) ?? ['', ''])[1].replace(/[^0-9]/g, ''));
  let checked = 0;
  for (const day of SHORT) for (const [kind, d] of stepsAll(day)) {
    if (kind === 'talk') d.turns.forEach((t, i) => { if (t.price) { assert.equal(won(d.turns[i - 1].s), t.price, `Day ${day} 들은 값과 답`); if (t.opts) assert.ok(t.opts.includes(t.price) && new Set(t.opts).size === 4, `Day ${day} 값 보기`); checked += 1; } });
    if (kind === 'cards') for (const n of d.cards) assert.ok(d.shelf.some((ob) => PRICE[ob] === n), `Day ${day} 값표 ${n}`);
    const bills = kind === 'quiz' ? d.items.filter((it) => it.rows) : d.rows && kind === 'reading' ? [d] : [];
    for (const { id, rows } of bills) { const all = rows.find(([k]) => k === '모두'); if (!all) continue; const n = (x) => Number(x.replace(/,/g, '')); assert.equal(rows.filter((r) => r !== all).reduce((s, r) => s + n(r[1]), 0), n(all[1]), `${id} 영수증 합계`); checked += 1; }
  }
  assert.ok(checked >= 15, `견준 값 ${checked}`);
  // 계산대에 놓인 것과 점원이 말한 값
  assert.equal(sum([['cupnoodle']]), 2000, 'Day 22');
  assert.equal(sum([['ramen'], ['milk'], ['kimchi'], ['eggs']]), 12400, 'Day 23');
  assert.equal(sum([['scissors'], ['eraser'], ['notebook']]), 5300, 'Day 25');
  assert.equal(sum([['textbook'], ['comic']]), 17500, 'Day 27');
  assert.equal(sum([['milk'], ['snack'], ['ramen', 2], ['pouch']]), 4600, 'Day 28');
  assert.equal(sum([['tteok'], ['twigim']]), 8000, 'Day 29');
  assert.equal(sum([['halfchick'], ['cola']]), 22000, 'Day 32');
  assert.equal(sum([['bingsu']]), 12000, 'Day 34');
  assert.equal(sum([['tteok'], ['eomuk', 2], ['gimbap'], ['cola']]), 11500, 'Day 35');
  assert.equal(sum([['tteokbox', 4]]), 12000, 'Day 40');
  assert.equal(sum([['khuushuur1', 2], ['suutei', 2]]), 13000, 'Day 48');
  assert.equal(sum([['cucumber'], ['potato']]), 1800, 'Day 51');
  assert.equal(sayPrice(22000), '이만 이천 원'); assert.equal(sayPrice(20000), '이만 원'); assert.equal(sayPrice(11500), '만 천오백 원');
  assert.equal(sayPrice(12400), '만 이천사백 원'); assert.equal(sayPrice(900), '구백 원'); assert.equal(sayPrice(17500), '만 칠천오백 원');
});

test('을, 를과 하고, 과, 와는 첫 만남 뒤에도 다른 장면에서 스스로 짓고, 듣거나 읽는다', () => {
  // 지도 번호 하나마다: 짓기(line)는 첫 만남의 날 말고도 두 날 넘게, 듣기나 읽기(said, page, talk)는 한 번 넘게 나온다
  const where = (id, kinds) => { const days = new Set(); for (const day of SHOPS) for (const [kind, d] of stepsAll(day)) {
    const built = [], heard = [];
    if (kind === 'talk') d.turns.forEach((t) => { for (const x of [t.order, t.build]) if (typeof x === 'string') built.push(x); if (t.s) heard.push(t.s); });
    if (kind === 'chat') { [d.reply ?? []].flat().forEach((r) => built.push(r.build)); (d.msgs ?? []).forEach((m) => heard.push(m.text)); }
    if (kind === 'write') built.push(d.word);
    if (kind === 'serve') d.rounds.forEach(([, said]) => heard.push(said));
    if (kind === 'menu' || kind === 'reading') d.rows.forEach(([k]) => heard.push(k));
    if (kind === 'listen') d.talk.forEach((x) => heard.push(x.t));
    if ((kinds === 'built' ? built : heard).some((x) => unitsFor(x).includes(id))) days.add(day);
  } return [...days]; };
  assert.deepEqual(where('ko.grammar.G203', 'built')[0], 23);
  assert.ok(where('ko.grammar.G203', 'built').length >= 3, `을/를 짓기 ${where('ko.grammar.G203', 'built')}`);
  assert.deepEqual(where('ko.grammar.G210', 'built')[0], 24);
  assert.ok(where('ko.grammar.G210', 'built').length >= 4, `하고 짓기 ${where('ko.grammar.G210', 'built')}`);
  assert.ok(where('ko.grammar.G203', 'heard').length >= 1 && where('ko.grammar.G210', 'heard').length >= 2, `듣기와 읽기 ${where('ko.grammar.G203', 'heard')} / ${where('ko.grammar.G210', 'heard')}`);
  // 문항 은행에도 그 번호로 남는다
  const bank = allItems(), count = (id, kind) => bank.filter((it) => it.units.includes(id) && parseKey(it.itemKey).kind === kind).length;
  assert.ok(count('ko.grammar.G203', 'line') >= 6 && count('ko.grammar.G210', 'line') >= 8, `${count('ko.grammar.G203', 'line')} ${count('ko.grammar.G210', 'line')}`);
  assert.deepEqual(unitsFor('원 플러스 원'), [], '「원 플러스 원」의 원은 돈이 아니다');
  assert.ok(unitsFor('모두 이천삼백 원이에요').includes('ko.word.w0165'));
});

/* ── 분식집 거리(Day 29~35) ── */
test('아요와 어요, 만은 첫 만남 뒤에도 다른 장면에서 스스로 짓고, 듣거나 읽는다', () => {
  const where = (id, side) => { const days = new Set(); for (const day of MEALS) for (const [kind, d] of stepsAll(day)) {
    const built = [], heard = [], line = [];
    if (kind === 'talk') d.turns.forEach((t) => { for (const x of [t.order, t.build]) if (typeof x === 'string') built.push(x); if (t.s) heard.push(...t.s.split(/(?<=[.?!])\s+/)); });
    if (kind === 'chat') { [d.reply ?? []].flat().forEach((r) => built.push(r.build)); d.msgs.forEach((m) => heard.push(m.text)); }
    if (kind === 'write') built.push(d.word);
    if (kind === 'ending') d.items.forEach(([w, e, , own, merged]) => line.push(endingSay(d, w, e, own, merged)));
    if (kind === 'serve' || kind === 'share') d.rounds.forEach(([, said]) => heard.push(...said.split(/(?<=[.?!])\s+/)));
    if (kind === 'listen') d.talk.forEach((x) => heard.push(...x.t.split(/(?<=[.?!])\s+/)));
    if ((side === 'built' ? [...built.map((x) => unitsFor(x)), ...line.map((x) => unitsFor(x, 'line'))] : heard.map((x) => unitsFor(x))).some((u) => u.includes(id))) days.add(day);
  } return [...days]; };
  // 지도 번호: G205 아요/어요, S107 만. 첫 만남의 날 말고도 두 날 넘게 스스로 짓고, 듣기나 읽기로도 만난다
  assert.equal(where('ko.grammar.G205', 'built')[0], 29); assert.ok(where('ko.grammar.G205', 'built').length >= 5, `아요/어요 짓기 ${where('ko.grammar.G205', 'built')}`);
  assert.equal(where('ko.grammar.S107', 'built')[0], 30); assert.ok(where('ko.grammar.S107', 'built').length >= 3, `만 짓기 ${where('ko.grammar.S107', 'built')}`);
  assert.ok(where('ko.grammar.G205', 'heard').length >= 3 && where('ko.grammar.S107', 'heard').length >= 3, `듣기와 읽기 ${where('ko.grammar.G205', 'heard')} / ${where('ko.grammar.S107', 'heard')}`);
  const bank = allItems(), count = (id, kind) => bank.filter((it) => it.units.includes(id) && parseKey(it.itemKey).kind === kind).length;
  assert.ok(count('ko.grammar.G205', 'line') >= 12 && count('ko.grammar.S107', 'line') >= 4, `${count('ko.grammar.G205', 'line')} ${count('ko.grammar.S107', 'line')}`);
  // 낱말 하나의 뜻을 묻는 문항은 낱말로만 세고, 꼬리를 골라 지은 문항은 문법으로도 센다
  assert.deepEqual(unitsFor('먹어요'), ['ko.word.w0083']); assert.deepEqual(unitsFor('와요', 'line'), ['ko.word.w0082', 'ko.grammar.G205']);
  assert.deepEqual(unitsFor('사요'), ['ko.word.w0100'], '앞 거리에서 낱말로 배운 사요의 문항은 그대로다');
  assert.ok(!unitsFor('매워요', 'line').includes('ko.grammar.G205'), '매워요는 줄기가 바뀌는 낱말이라 문법으로 세지 않는다');
  assert.deepEqual(unitsFor('만 원이에요').filter((u) => u.includes('S107')), [], '만 원의 만은 숫자다');
});

test('아요와 어요는 줄기의 끝 홀소리를 따르고, 만나서 줄어든 꼴이 맞다', () => {
  let seen = 0;
  for (const day of MEALS) for (const [kind, d] of stepsAll(day)) {
    if (kind !== 'ending' || !d.pair.includes('아요')) continue;
    for (const [stem, tail, merged] of [...d.rule.show.map(([w, e, , m]) => [w, e, m]), ...d.items.map(([w, e, , , m]) => [w, e, m])]) {
      seen += 1;
      const [first, vowel, last] = split([...stem].at(-1));
      assert.equal(tail, ['ㅏ', 'ㅗ'].includes(vowel) ? '아요' : '어요', `${stem}의 꼬리`);
      // 받침이 없으면 줄어든다: ㅏ와 ㅏ는 하나로, ㅗ와 ㅏ는 ㅘ로, ㅣ와 ㅓ는 ㅕ로
      const met = last ? null : { 'ㅏㅏ': 'ㅏ', 'ㅗㅏ': 'ㅘ', 'ㅣㅓ': 'ㅕ' }[`${vowel}${tail === '아요' ? 'ㅏ' : 'ㅓ'}`];
      assert.equal(merged, last ? stem + tail : [...stem].slice(0, -1).join('') + join(first, met) + '요', `${stem} + ${tail}`);
    }
  }
  assert.ok(seen >= 6, `본 줄기 ${seen}`);
});

test('키오스크와 건네기: 시킬 것과 건넬 것이 화면에 있고, 값은 값표와 같고, 그림이 있다', () => {
  const pic = (ob) => { assert.ok(OB[ob], `물건 ${ob}`); assert.ok(fs.existsSync(new URL(`assets/img/ob-${ob}.webp`, APP)), `그림 ob-${ob}`); };
  let kiosks = 0, shares = 0;
  for (const day of MEALS) for (const [kind, d] of stepsAll(day)) {
    if (kind === 'kiosk') {
      kiosks += 1;
      assert.equal(d.where.length, 2); assert.ok(d.where.includes(d.here)); assert.equal(d.list.length, 4); assert.ok(STREET_PICS[d.pic].slot, '카드가 들어갈 자리');
      for (const [w, ob, price] of d.list) { pic(ob); assert.equal(price, PRICE[ob], `Day ${day} ${w}의 값`); assert.ok(meanOf(w, 'mn') ?? D.WORDS[w], w); }
      for (const [w, n] of d.order) { assert.ok(d.list.some((x) => x[0] === w), w); assert.ok(n >= 1 && n <= 4); }
      assert.equal((d.push ?? []).length, (d.text.push ?? []).length, '권하는 창마다 안내가 하나');
      for (const x of d.push ?? []) assert.match(x, /도 드릴까요\?$/, '음식을 더 권하는 말');
      assert.equal(Boolean(d.pay), Boolean(d.text.pay)); if (d.pay) pic(d.pay);
    }
    if (kind === 'share') {
      shares += 1;
      assert.equal(STREET_PICS[d.pic].seats.length, 4); assert.equal(d.foods.length, 6); assert.equal(new Set(d.foods).size, 6); d.foods.forEach(pic);
      assert.deepEqual(d.rounds.map(([who]) => who).sort(), ['bito', 'noya', 'solio', 'yuzu'], '친구마다 한 번');
      for (const [, , ob] of d.rounds) assert.ok(d.foods.includes(ob), ob);
      assert.equal(new Set(d.rounds.map((r) => r[2])).size, 4, '네 사람이 서로 다른 것을 바란다');
    }
  }
  assert.deepEqual([kiosks, shares], [2, 2]);
});

test('먹기(eat): 가득한 그릇과 빈 그릇은 너비가 같아 먹는 동안 그릇이 커지거나 작아지지 않는다', () => {
  let seen = 0;
  for (const day of MEALS) for (const [kind, d] of stepsAll(day)) if (kind === 'talk') d.turns.forEach((t, i) => {
    if (!t.eat) return;
    seen += 1;
    const [full, empty] = t.eat, wide = (ob) => OB[ob].h * OB[ob].r;
    assert.ok(Math.abs(wide(full) / wide(empty) - 1) < .42, `Day ${day} ${full} ${wide(full).toFixed(1)} / ${empty} ${wide(empty).toFixed(1)}`);
    for (const ob of t.eat) assert.ok(fs.existsSync(new URL(`assets/img/ob-${ob}.webp`, APP)), ob);
    const put = d.turns.slice(0, i).findLast((x) => x.put)?.put ?? []; assert.ok(put.some(([ob]) => ob === full), `Day ${day} 먹을 ${full}이 상에 놓여 있다`);
  });
  assert.ok(seen >= 6, `먹는 차례 ${seen}`);
});

/* ── 고시원과 내 방(Day 36~42) ── */
test('에와 의는 첫 만남 뒤에도 다른 장면에서 스스로 짓고, 듣거나 읽는다', () => {
  const cut = (x) => x.split(/(?<=[.?!])\s+/);
  const where = (id, side) => { const days = new Set(); for (const day of ROOMS) for (const [kind, d] of stepsAll(day)) {
    const built = [], heard = [];
    if (kind === 'talk') d.turns.forEach((t) => { for (const x of [t.order, t.build]) if (typeof x === 'string') built.push(x); if (t.s) heard.push(...cut(t.s)); if (t.line && t.face) heard.push(...cut(t.line)); });
    if (kind === 'chat') { [d.reply ?? []].flat().forEach((r) => built.push(r.build)); d.msgs.forEach((m) => heard.push(m.text)); }
    if (kind === 'write') built.push(d.word);
    if (kind === 'place') d.spots.forEach((p) => built.push(`${p}에 있어요`));
    if (kind === 'spot') (d.finds ?? []).forEach((f) => heard.push(...cut(f.say)));
    if (kind === 'tags') (d.rounds ?? []).forEach((r) => heard.push(...cut(r.say)));
    if (kind === 'listen') d.talk.forEach((x) => heard.push(...cut(x.t)));
    if ((side === 'built' ? built : heard).some((x) => unitsFor(x).includes(id))) days.add(day);
  } return [...days]; };
  // 지도 번호: G206 에, S106 의. 첫 만남의 날 말고도 두 날 넘게 스스로 짓고, 듣기나 읽기로도 만난다
  assert.equal(where('ko.grammar.G206', 'built')[0], 36); assert.ok(where('ko.grammar.G206', 'built').length >= 5, `에 짓기 ${where('ko.grammar.G206', 'built')}`);
  assert.equal(where('ko.grammar.S106', 'built')[0], 39); assert.ok(where('ko.grammar.S106', 'built').length >= 3, `의 짓기 ${where('ko.grammar.S106', 'built')}`);
  assert.ok(where('ko.grammar.G206', 'heard').length >= 4 && where('ko.grammar.S106', 'heard').length >= 2, `듣기와 읽기 ${where('ko.grammar.G206', 'heard')} / ${where('ko.grammar.S106', 'heard')}`);
  const bank = allItems(), count = (id, kind) => bank.filter((it) => it.units.includes(id) && parseKey(it.itemKey).kind === kind).length;
  assert.ok(count('ko.grammar.G206', 'line') >= 10 && count('ko.grammar.S106', 'line') >= 4, `${count('ko.grammar.G206', 'line')} ${count('ko.grammar.S106', 'line')}`);
  // 자리의 에만 센다: 「한 달에」는 「-마다」이고, 앞말이 자리가 아닌 조각은 세지 않는다
  assert.ok(!unitsFor('한 달에 사십만 원이에요').includes('ko.grammar.G206')); assert.ok(unitsFor('한 달에 사십만 원이에요').includes('ko.grammar.G212'));
  assert.deepEqual(unitsFor('이사'), ['ko.word.w1649'], '이사는 이와 사가 아니다');
  assert.deepEqual(unitsFor('몽글의 우유예요'), ['ko.grammar.S106', 'ko.word.w0012', 'ko.grammar.G204']);
  assert.ok(unitsFor('제 방은 사백일 호예요').includes('ko.grammar.G212') && unitsFor('302호').includes('ko.word.w0575') && unitsFor('2층').includes('ko.word.w0459'));
  // 의를 뺀 답은 바로 맞음으로 닫지 않는다. 통하는 말이라 틀림으로 적지 않고, 붙여서 한 번 더 말하게 한다(withOf)
  let seen = 0;
  for (const day of ROOMS) for (const [kind, d] of stepsAll(day)) for (const r of kind === 'talk' ? d.turns.filter((t) => t.build) : kind === 'chat' ? [d.reply ?? []].flat() : []) {
    if (!r.tiles?.includes('의')) continue;
    const all = [r.build, ...(r.also ?? [])]; seen += 1;
    for (const x of all) if (/의 /.test(x)) assert.ok(!all.includes(x.replace('의 ', ' ')), `Day ${day}: ${x}`);
  }
  assert.ok(seen >= 3, '의를 스스로 붙이는 자리');
});

test('사진 속 자리(spot, place): 누르는 자리와 놓는 자리가 그림에 있고, 맞는 답이 하나이며, 놓을 수 있는 모든 짝에 문장과 뜻이 있다', () => {
  const inside = ([l, t, w, h]) => l >= 0 && t >= 0 && l + w <= 100 && t + h <= 100;
  const apart = (a, b) => a[0] + a[2] <= b[0] + .01 || b[0] + b[2] <= a[0] + .01 || a[1] + a[3] <= b[1] + .01 || b[1] + b[3] <= a[1] + .01;
  let finds = 0, placed = 0;
  for (const day of ROOMS) for (const [kind, d] of stepsAll(day)) {
    const P = STREET_PICS[d.pic], turns = d.turns ?? [];
    for (const t of turns) {
      if (t.on) { assert.ok((turns.findLast?.((x, i) => i < turns.indexOf(t) && x.pic) ? true : P.places?.[t.on]), `Day ${day} 놓는 자리 ${t.on}`); t.put.forEach(([ob]) => assert.ok(OB[ob], ob)); }
      if (t.open) { assert.ok(P.zones[t.zone] && STREET_PICS[t.open], `Day ${day} 여는 자리 ${t.zone}`); assert.deepEqual(P.box, STREET_PICS[t.open].box, '앞뒤 사진의 판이 같은 자리다'); }
      if (t.face) assert.ok(fs.existsSync(new URL(`assets/img/f-${t.face}.webp`, APP)), t.face);
    }
    if (kind === 'say' && d.on) assert.ok(P.places[d.on]);
    if (kind === 'spot') {
      const names = Object.keys(P.zones);
      names.forEach((x, i) => { assert.ok(inside(P.zones[x]), x); names.slice(i + 1).forEach((y) => assert.ok(apart(P.zones[x], P.zones[y]), `${d.pic}의 ${x}와 ${y}가 겹친다`)); });
      (d.words ?? []).forEach((w) => assert.ok(P.zones[w], `Day ${day} ${w}`));
      if (d.cards) assert.deepEqual(Object.keys(d.cards).sort(), names.slice().sort(), `Day ${day} 팻말`);
      for (const f of d.finds ?? []) {
        finds += 1; assert.ok(P.zones[f.right], `Day ${day} ${f.right}`);
        if (f.knock || f.gift) assert.ok(P.doors[f.right] && (f.knock || (f.gift && f.give?.length === 2)), `Day ${day} 문 ${f.right}`);
        if (f.asks) assert.ok(f.knock && f.gift && f.give?.length === 2, `Day ${day} 안에서 묻는 말 ${f.asks}`);
        if (f.label) assert.equal(d.cards[f.right], '', '빈 팻말에만 적는다');
      }
      assert.equal(new Set((d.finds ?? []).map((f) => f.right)).size, (d.finds ?? []).length, `Day ${day} 찾는 곳은 저마다 다르다`);
    }
    if (kind === 'place') {
      assert.ok(d.spots.length > d.things.length, '마지막 물건도 고를 자리가 둘이다');
      for (const p of [...d.spots, ...d.fixed.map(([, , at]) => at)]) assert.ok(P.places[p], p);
      d.spots.forEach((p, i) => { assert.ok(inside(P.places[p].zone), p); d.spots.slice(i + 1).forEach((q) => assert.ok(apart(P.places[p].zone, P.places[q].zone), `${p}와 ${q}가 겹친다`)); });
      for (const [w, ob] of d.things) { assert.ok(OB[ob], ob); for (const p of d.spots) { placed += 1; for (const L of ['mn', 'en']) assert.ok(meanOf(placeSay(w, p), L), `${placeSay(w, p)} ${L}`); } }
      for (const p of d.spots) { const ts = [...p.split(' '), '에', '있어요']; assert.ok(ts.every((x) => d.tiles.includes(x)), p); assert.equal(joinTiles(ts), `${p}에 있어요`); }
      assert.ok(d.asks.every((w) => d.things.some(([x]) => x === w)));
      for (const p of d.spots) placeShort(p).forEach((x) => assert.ok(linesIn(['place', d]).some(([w, t]) => w === 'hana' && t === x), `줄여 말한 ${x}의 소리`));
    }
  }
  assert.ok(finds >= 11 && placed >= 12, `${finds} ${placed}`);
  assert.deepEqual([placeShort('침대 위'), placeShort('가방 안'), placeShort('책상 아래'), placeShort('방')], [['침대에 있어요'], ['가방에 있어요'], [], []]);
  // 문의 팻말과 방 번호는 세 사진(열쇠 칸, 밤의 두 층, 떡을 돌리는 두 층)에서 같다. 위층 셋은 친구의 방, 아래층은 내 방과 부엌과 화장실이다
  const keys = stepsAll(37).find(([k]) => k === 'tags')[1].cards, doors = stepsAll(40).find(([k]) => k === 'spot')[1].cards;
  assert.deepEqual(keys.slice().sort(), Object.keys(doors).filter((x) => /호$/.test(x)).sort());
  assert.equal(cardSay('302호'), '삼백이 호'); assert.equal(cardSay('2층'), '이 층'); assert.equal(cardSay(12), '십이 번'); assert.equal(topicOf('책'), '책은'); assert.equal(topicOf('의자'), '의자는');
});

/* ── 지하철역(Day 43~48) ── */
test('에서, 부터, 까지는 첫 만남 뒤에도 다른 장면에서 스스로 짓고 듣거나 읽으며, 입니다와 십시오는 듣고 읽기만 한다', () => {
  const cut = (x) => x.split(/(?<=[.?!])\s+/);
  const where = (id, side) => { const days = new Set(); for (const day of RAILS) for (const [kind, d] of stepsAll(day)) {
    const built = [], heard = [];
    if (kind === 'talk') d.turns.forEach((t) => { for (const x of [t.order, t.build]) if (typeof x === 'string') built.push(x); for (const x of [t.s, t.hear, t.face ? t.line : null]) if (x) heard.push(...cut(x)); });
    if (kind === 'chat') { [d.reply ?? []].flat().forEach((r) => built.push(r.build)); d.msgs.forEach((m) => heard.push(...cut(m.text))); }
    if (kind === 'write') built.push(d.word);
    if (kind === 'map' || kind === 'span') (d.rounds ?? []).forEach((r) => heard.push(...cut(r.say)));
    if (kind === 'ride') [...d.stops.map((x) => x.say), d.door?.say].filter(Boolean).forEach((x) => heard.push(...cut(x)));
    if (kind === 'menu') d.rows.forEach(([x]) => heard.push(x));
    if (kind === 'listen') d.talk.forEach((x) => heard.push(...cut(x.t)));
    if ((side === 'built' ? built : heard).some((x) => unitsFor(x).includes(id))) days.add(day);
  } return [...days]; };
  // 지도 번호: G207 에서, S104 부터, S105 까지. 첫 만남의 날 말고도 두 날 넘게 스스로 짓고, 듣기나 읽기로도 만난다
  for (const [id, first] of [['ko.grammar.G207', 44], ['ko.grammar.S104', 46], ['ko.grammar.S105', 46]]) {
    const built = where(id, 'built'), heard = where(id, 'heard');
    assert.equal(built[0], first, id); assert.ok(built.length >= 3, `${id} 짓기 ${built}`); assert.ok(heard.length >= 2, `${id} 듣기와 읽기 ${heard}`);
  }
  // 에는 앞 거리의 있는 곳에 이어 가는 곳과 때에도 붙는다
  assert.ok(where('ko.grammar.G206', 'built').length >= 4, `에 짓기 ${where('ko.grammar.G206', 'built')}`);
  const bank = allItems(), of = (id) => bank.filter((it) => it.units.includes(id)).map((it) => parseKey(it.itemKey));
  for (const id of ['ko.grammar.S111', 'ko.grammar.S113']) { assert.ok(of(id).length >= 1, id); assert.ok(of(id).every((x) => ['said', 'page', 'talk'].includes(x.kind)), `${id}는 짓지 않는다`); assert.deepEqual(where(id, 'built'), []); }
  assert.ok(unitsFor('이번 역은 시청, 시청역입니다.').includes('ko.grammar.S111') && unitsFor('기대지 마십시오').includes('ko.grammar.S113'));
  assert.deepEqual(unitsFor('월요일에 쉬어요'), ['ko.word.w0746', 'ko.grammar.G206', 'ko.word.w0479', 'ko.grammar.G205']);
  assert.ok(unitsFor('화요일부터 일요일까지예요').includes('ko.grammar.S104') && unitsFor('화요일부터 일요일까지예요').includes('ko.grammar.S105'));
  assert.ok(unitsFor('두 시 반이에요').includes('ko.grammar.G212') && !unitsFor('시청역이에요').includes('ko.grammar.G212'));
});

test('노선도, 시계, 요일, 열차: 자료가 그림의 자리와 맞고, 맞는 답이 하나이며, 역은 실제 차례다', () => {
  const inside = ([l, t, w, h]) => l >= 0 && t >= 0 && l + w <= 100 && t + h <= 100, pic = (f) => assert.ok(fs.existsSync(new URL(`assets/img/${f}.webp`, APP)), f);
  // 2호선에서 이 거리가 지나는 두 토막(역 번호 240~243과 201, 202~205)
  const LINE = [['이대', '아현', '충정로', '시청'], ['을지로입구', '을지로3가', '을지로4가', '동대문역사문화공원']];
  const seen = { map: 0, clock: 0, span: 0, ride: 0 };
  for (const day of RAILS) for (const [kind, d] of stepsAll(day)) {
    const P = STREET_PICS[d.pic]; if (kind in seen) seen[kind] += 1;
    if (kind === 'map') {
      assert.equal(d.cards.length, P.cards.length, `Day ${day} 이름표`); P.cards.forEach((x) => assert.ok(inside(x)));
      for (const r of d.rounds) assert.ok(cardSay(d.cards[r.right]) && r.say.includes(d.cards[r.right]), r.say);
      assert.equal(new Set(d.ride.ways.map((w) => w.at)).size, d.ride.ways.length);
      for (const w of [...d.ride.ways.flatMap((x) => x.legs)]) { pic(`ob-${w.ob}`); assert.ok(w.path.length >= 2 && w.path.flat().every((x) => x > 0 && x < 100)); }
      for (const w of d.ride.ways) w.legs.forEach((x, i) => assert.equal(x.to === undefined, i === w.legs.length - 1, '갈아타는 역은 끝 역이 아니다'));
    }
    if (kind === 'clock') assert.ok(inside(P.dial) && d.hours[0] >= 2 && d.hours[0] < d.hours[1] && d.hours[1] <= 12);
    if (kind === 'span') for (const r of d.rounds) { assert.equal(d.rows.length, P.slots.length); assert.ok(r.from < r.to); assert.ok(r.say.includes(`${d.rows[r.from][0]}부터 ${d.rows[r.to][0]}까지`), r.say); }
    if (kind === 'ride') {
      assert.deepEqual(d.stops.map((x) => Boolean(x.off)), d.stops.map((_, i) => i === d.stops.length - 1), '내릴 곳은 마지막 하나다');
      assert.ok(LINE.some((x) => x.slice(-d.stops.length).join() === d.stops.map((y) => y.show).join()), `Day ${day} 역의 차례`); if (d.first?.[2]) assert.equal(d.first[2], d.stops.at(-1).show);
      assert.notEqual(d.stay, d.off);
      if (d.door) { assert.ok(inside(P.zones.왼쪽) && inside(P.zones.오른쪽)); assert.ok(d.door.say.includes(d.door.right)); }
    }
    let wall = P; // 말 차례에서 장면이 바뀌면 벽시계도 그 장면의 것이다
    if (kind === 'talk') for (const t of d.turns) { if (t.pic) wall = STREET_PICS[t.pic]; if (t.clock || t.hands) assert.ok(inside(wall.dial)); if (t.open) assert.ok(P.zones[t.zone] && STREET_PICS[t.open]); if (t.hear) assert.ok(t.opts.length === 4 && new Set(t.opts.map((x) => [x].flat().join('|'))).size === 4 && t.right < 4); if (t.face) pic(`f-${t.face}`); }
  }
  assert.deepEqual(seen, { map: 2, clock: 1, span: 1, ride: 3 });
  assert.equal(STREET_SIGNS[7].length, RAILS.length, '하루에 간판 하나');
  // 박물관의 여는 때는 안내판, 직원의 말, 요일 긋기, 이튿날의 문자 답이 같고, 몽골 거리 식당의 답도 안내 글에 적은 시각과 같다
  const span24 = (open) => open.split('–').map((x) => Number(x.split(':')[0])), in12 = (h) => (h > 12 ? h - 12 : h);
  const spoke = (open) => { const [a, z] = span24(open); return `${hourSay(in12(a))}부터 ${hourSay(in12(z))}까지예요`; }, english = (open) => { const [a, z] = span24(open); return `${a} a.m. to ${z - 12} p.m.`; };
  const oneLine = (x) => x.replace(/\s+/g, ' '), reply = (day) => [stepsAll(day).find(([k, d]) => k === 'chat' && d.reply)[1].reply].flat()[0];
  const hours = stepsAll(46).find(([k]) => k === 'menu')[1].rows, turns46 = stepsAll(46).filter(([k]) => k === 'talk').flatMap(([, d]) => d.turns), museum = hours[1][1];
  assert.deepEqual(hours.map((x) => x[1]), ['휴관', ...Array(6).fill(museum)]);
  assert.ok(turns46.some((t) => t.s?.includes(`박물관은 ${hours[0][0]}에 쉬어요`)), '쉬는 날');
  const told = turns46.find((t) => t.hear?.includes('부터')); assert.equal(told.hear, `${spoke(museum)}.`); assert.equal(told.opts[told.right], museum);
  assert.equal(stepsAll(46).find(([k]) => k === 'span')[1].rounds[0].say, `박물관은 ${hours[1][0]}부터 ${hours.at(-1)[0]}까지예요.`);
  assert.equal(reply(47).build, spoke(museum)); assert.ok(reply(47).text[0].includes(museum) && oneLine(reply(47).text[1]).includes(english(museum)), reply(47).text.join());
  const diner = /\d+:00–\d+:00/.exec(reply(48).text[0])[0]; assert.equal(reply(48).build, spoke(diner)); assert.ok(oneLine(reply(48).text[1]).includes(english(diner)), reply(48).text.join());
  assert.equal(hourSay(2, 30), '두 시 반'); assert.equal(meanOf('열두 시예요', 'mn'), '12 цаг болж байна.'); assert.equal(meanOf('두 시 반이에요.', 'en'), 'It’s 2:30.'); assert.equal(meanOf('다섯 시', 'en'), '5 o’clock');
});

/* ── 유실물센터(Day 49)와 시장(Day 50~56) ── */
test('이랑과 랑, 안, 고 싶어요는 첫 만남 뒤에도 다른 장면에서 스스로 짓고, 듣거나 읽는다', () => {
  const cut = (x) => x.split(/(?<=[.?!])\s+/);
  const where = (id, side) => { const days = new Set(); for (const day of STALLS) for (const [kind, d] of stepsAll(day)) {
    const built = [], heard = [], turns = kind === 'talk' ? d.turns : kind === 'errand' ? d.stops.flatMap((s) => s.turns) : [];
    turns.forEach((t) => { for (const x of [t.order, t.build]) if (typeof x === 'string') built.push(x); for (const x of [t.s, t.hear, t.face ? t.line : null]) if (x) heard.push(...cut(x)); });
    if (kind === 'chat') { [d.reply ?? []].flat().forEach((r) => built.push(r.build)); [...d.msgs, ...(d.after ?? [])].forEach((m) => heard.push(...cut(m.text))); }
    if (kind === 'write') built.push(d.word);
    if (['offer', 'wipe', 'press'].includes(kind)) d.rounds.forEach((r) => heard.push(...cut(r.say)));
    if (kind === 'cart') d.rounds.forEach((r) => heard.push(...r.say));
    if (kind === 'errand') d.stops.forEach((s) => heard.push(...cut(s.line)));
    if (kind === 'have') d.rounds.forEach(([, x]) => heard.push(x));
    if (kind === 'listen') d.talk.forEach((x) => heard.push(...cut(x.t)));
    if ((side === 'built' ? built : heard).some((x) => unitsFor(x).includes(id))) days.add(day);
  } return [...days]; };
  // 지도 번호: S103 이랑/랑, G209 안, G301 고 싶어요. 첫 만남의 날 말고도 두 날 넘게 스스로 짓고, 듣기나 읽기로도 만난다
  for (const [id, first] of [['ko.grammar.S103', 50], ['ko.grammar.G209', 51], ['ko.grammar.G301', 52]]) {
    const built = where(id, 'built'), heard = where(id, 'heard');
    assert.equal(built[0], first, id); assert.ok(built.length >= 3, `${id} 짓기 ${built}`); assert.ok(heard.length >= 2, `${id} 듣기와 읽기 ${heard}`);
  }
  // 이가 붙은 이름(오이)에서 자르고, 세는 말 뒤의 에는 자리가 아니며, 안쪽의 안과 아니다의 안을 가른다
  assert.deepEqual(unitsFor('오이랑 감자 주세요').slice(0, 2), ['ko.word.w0019', 'ko.grammar.S103']);
  assert.ok(unitsFor('귤이랑 배 주세요').includes('ko.grammar.S103') && !unitsFor('귤이 많아요').includes('ko.grammar.S103'));
  for (const x of ['사과 세 개에 오천 원이에요', '두 마리에 칠천 원이에요']) assert.ok(!unitsFor(x).includes('ko.grammar.G206'), x);
  const room = unitsFor('방 안에서 신발을 안 신어요');
  assert.ok(['ko.word.w0148', 'ko.grammar.G207', 'ko.grammar.G209'].every((x) => room.includes(x)), `안쪽의 안과 아니다의 안 ${room}`);
  assert.ok(!unitsFor('가방 안에 있어요').includes('ko.grammar.G209'));
  assert.ok(unitsFor('만두를 먹고 싶어요').includes('ko.grammar.G301') && unitsFor('무슨 만두를 먹고 싶어요?').includes('ko.grammar.G301'));
});

test('길 묻기와 시장의 손짓: 자료가 그림의 자리와 맞고, 맞는 답이 하나다', () => {
  const inside = ([l, t, w, h]) => l >= 0 && t >= 0 && l + w <= 100 && t + h <= 100, apart = (list) => list.every((a, i) => list.every((b, j) => j <= i || a[0] + a[2] <= b[0] || b[0] + b[2] <= a[0] || a[1] + a[3] <= b[1] || b[1] + b[3] <= a[1]));
  const ob = (x) => { assert.ok(OB[x], `물건 ${x}`); assert.ok(fs.existsSync(new URL(`assets/img/ob-${x}.webp`, APP)), `그림 ob-${x}`); };
  const zonesOf = (pic, names) => { const z = STREET_PICS[pic].zones; assert.deepEqual(Object.keys(z).sort(), [...names].sort(), `${pic}의 누를 자리`); Object.values(z).forEach((x) => assert.ok(inside(x), `${pic} ${x}`)); assert.ok(apart(Object.values(z)), `${pic}의 누를 자리가 겹친다`); };
  const cardsOf = (pic, n) => { const c = STREET_PICS[pic].cards; assert.equal(c.length, n, `${pic} 이름표`); c.forEach((x) => assert.ok(inside(x))); assert.ok(apart(c), `${pic} 이름표가 겹친다`); };
  const won = (s) => Number(numberMean(s.replace(/^.+(에|가|이) /, '').replace(/[.!?]$/, ''))[1].replace(/[^0-9]/g, '')), SIDES = ['왼쪽', '오른쪽'];
  const seen = { memo: 0, cart: 0, offer: 0, wipe: 0, press: 0, way: 0, errand: 0 };
  for (const day of [49, ...STALLS]) for (const [kind, d] of stepsAll(day)) {
    const P = STREET_PICS[d.pic]; if (kind in seen) seen[kind] += 1;
    if (kind === 'memo') {
      assert.equal(d.n, day - 49, `Day ${day}에 펴는 줄`); const { src, r, folds } = STREET_PICS.memo.strip;
      assert.ok(fs.existsSync(new URL(`assets/img/${src}.webp`, APP)), src); assert.ok(r > 1); assert.equal(folds.length, MEMO.length + 1); assert.equal(folds[0], 0); assert.equal(folds.at(-1), 100); assert.ok(folds.every((x, i) => !i || x > folds[i - 1]), '접힌 선은 아래로 갈수록 크다');
    }
    if (kind === 'cart') {
      zonesOf(d.pic, SIDES); cardsOf(d.pic, 2); ob('cart'); assert.ok(P.stalls[0] < 50 && P.stalls[1] > 50 && P.shelf < P.floor && d.who.length === 2);
      for (const r of d.rounds) { ob(r.ob[0]); r.say.forEach((x, k) => assert.equal(won(x), r.cost[k], x)); assert.notEqual(...r.cost); }
      assert.equal(new Set(d.rounds.map((r) => r.cost[0] < r.cost[1])).size, 2, '싼 가게가 늘 같은 쪽이 아니다');
    }
    if (kind === 'offer') { // 들은 말이 답이고, 빨가면 맵다는 짐작과는 어긋난다
      assert.equal(d.answers.length, 2);
      for (const r of d.rounds) { ob(r.ob); assert.equal(Boolean(r.take), /(^| )안 매워요/.test(r.say), r.say); for (const L of ['mn', 'en']) assert.ok(meanOf(r.say, L), r.say); }
      assert.ok(d.rounds.every((r) => r.say.endsWith('드릴까요?')), '드리냐고 물어야 괜찮아요가 사양으로 들린다'); assert.equal(new Set(d.rounds.map((r) => Boolean(r.take))).size, 2);
      assert.ok(d.rounds.every((r) => (r.ob === 'pepperred') === Boolean(r.take)), '색으로 짐작하면 어긋난다');
    }
    if (kind === 'wipe') {
      zonesOf(d.pic, d.cards); cardsOf(d.pic, d.cards.length); const [l, t, w, h] = P.glass; assert.ok(inside(P.glass));
      P.cards.forEach(([x, y, cw, ch]) => assert.ok(x >= l && y >= t && x + cw <= l + w && y + ch <= t + h, '이름표는 김이 끼는 유리 안에 있다'));
      for (const r of d.rounds) assert.deepEqual(d.cards.filter((c) => r.say.startsWith(c)), [r.right], r.say);
    }
    if (kind === 'press') {
      zonesOf(d.pic, ['호떡']); ['dough', 'hotteokraw', 'hotteok', 'press'].forEach(ob); assert.equal((d.learn.length + d.rounds.length) % 2, 0, '두 번 누르면 한 장이 된다');
      for (const r of [...d.learn, ...d.rounds]) { assert.equal(Boolean(r.slow), r.say.includes('천천히'), r.say); assert.notEqual(r.say.includes('천천히'), r.say.includes('빨리'), r.say); }
      assert.equal(new Set(d.rounds.map((r) => Boolean(r.slow))).size, 2);
    }
    if (kind === 'way') for (const l of d.legs) { const names = Object.keys(STREET_PICS[l.pic ?? d.pic].zones); zonesOf(l.pic ?? d.pic, names); assert.deepEqual(names.filter((x) => l.say.includes(x)), [l.right], l.say); }
    if (kind === 'errand') {
      zonesOf(d.pic, d.signs); cardsOf(d.pic, d.signs.length);
      for (const s of d.stops) { assert.ok(d.signs.includes(s.at), s.at); assert.ok(STREET_PICS[s.pic], s.pic); assert.ok(fs.existsSync(new URL(`assets/img/f-${s.face}.webp`, APP)), s.face); }
      assert.equal(new Set(d.stops.map((s) => s.at)).size, d.stops.length, '같은 가게를 두 번 보내지 않는다');
    }
    if (kind === 'talk') for (const t of d.turns) { if (t.open) assert.ok(P.zones[t.zone] && STREET_PICS[t.open], t.open); if (t.face) assert.ok(fs.existsSync(new URL(`assets/img/f-${t.face}.webp`, APP)), t.face); }
    if (kind === 'have') { const rights = haveRights(d); d.rounds.forEach(([, said], i) => { assert.ok(d.answers.includes(rights[i]), said); for (const L of ['mn', 'en']) assert.ok(meanOf(said, L), said); }); assert.deepEqual([...new Set(rights)].sort(), [...d.answers].sort(), '쓰이지 않는 답이 있다'); }
  }
  assert.deepEqual(seen, { memo: 7, cart: 1, offer: 1, wipe: 1, press: 1, way: 1, errand: 1 });
  assert.equal(MEMO.length, STALLS.length); assert.equal(STREET_SIGNS[8].length, STALLS.length, '하루에 간판 하나');
  for (const x of MEMO) for (const L of ['mn', 'en']) assert.ok(meanOf(x, L), `목록의 「${x}」`);
  // 생선 가게에서는 고등어만 판다. 호떡집이 끝나는 때는 전단과 이튿날의 문자 답이 같다
  assert.deepEqual(haveRights(stepsAll(53).find(([k]) => k === 'have')[1]), ['네, 팔아요', '아니요, 안 팔아요']);
  const flyer = stepsAll(55).find(([k]) => k === 'reading')[1], reply = stepsAll(55).find(([k]) => k === 'chat')[1].reply;
  assert.ok(flyer.rows.some(([x]) => x.endsWith(reply.build)), '전단의 때'); assert.equal(flyer.opts[flyer.right], /^(\S+) 개$/.exec(flyer.rows.find((r) => r[1] === '5,000')[0])[1] === '세' ? '3' : '', '가진 돈으로 사는 수');
});

test('넓은 창의 어떤 크기에서도 간판과 이름표, 누르는 자리가 사진 칸 안에 다 보인다', () => {
  // 1440×900에서 Day 39의 냉장고 아래 이름표 둘이 화면 밖으로 나가 하루가 닫히지 않았다(12-20). 창이 옆으로 길수록 그림의 위아래가 덜 보인다
  const SIZES = [[900, 640], [1024, 600], [1280, 640], [1366, 650], [1440, 900], [1536, 730], [1680, 930], [1920, 950], [1920, 1080], [2560, 1300], [3440, 1320]];
  for (const [vw, vh] of SIZES) {
    assert.ok(isDesk(vw, vh));
    const d = deskOf(vw, vh);
    for (const [name, P] of Object.entries(D.PICS)) {
      if (P.box[3] >= 95) continue; // 길 사진은 오늘 간판에 맞춘다
      const a = deskFrame(P, { bw: P.bw, see: P.cards ? cardsView(P, true) : null }, d);
      const must = [P.box, ...(P.src === 'hw-phone' ? [[P.box[0], 13.9, P.box[2], 3]] : []), ...(P.cards ?? []), ...Object.values(P.zones ?? {}), ...Object.values(P.plates ?? {}), ...Object.values(P.places ?? {}).flatMap((x) => (x.zone ? [x.zone] : [])), ...[P.dial, P.slip, P.frame, P.glass].filter(Boolean)];
      for (const [l, top, w, h] of must) {
        const up = a.y + (top / 100) * a.Hp, down = a.y + ((top + h) / 100) * a.Hp, left = a.x + (l / 100) * a.W, right = a.x + ((l + w) / 100) * a.W;
        assert.ok(up >= -1 && down <= a.ph + 1, `${vw}×${vh} ${name}: 위 ${Math.round(up)}, 아래 ${Math.round(down)} / ${Math.round(a.ph)}`);
        assert.ok(left >= -1 && right <= d.pw + 1, `${vw}×${vh} ${name}: 왼쪽 ${Math.round(left)}, 오른쪽 ${Math.round(right)} / ${Math.round(d.pw)}`);
      }
      assert.ok(a.W <= d.pw + .5 ? Math.abs(a.x - (d.pw - a.W) / 2) < 1 : a.x <= .5, `${name}: 줄인 사진은 칸 가운데에 선다`);
      assert.ok(a.y <= .5 && a.y + a.Hp >= a.ph - .5, `${vw}×${vh} ${name}: 사진 위아래에 빈 자리가 없다`);
    }
  }
});

test('휴대폰의 집 화면에서 오늘 간판은 거리 이름 줄과 아래 판 사이에 다 보이고, 그 줄에 걸치는 간판은 되도록 없다', () => {
  // 아래 판은 두 줄 인사까지 326, 사진은 판 밑으로 40 더 내려간다(week.mjs home)
  const sizes = [[320, 568], [360, 640], [360, 740], [375, 667], [390, 693], [390, 844], [412, 915], [430, 932], [768, 1024]], sh = 326;
  let clear = 0, all = 0;
  for (const [vw, vh] of sizes) for (let st = 2; st <= Math.ceil(D.BUILT / 7); st += 1) {
    const signs = D.signsOf(st), { H, pw, bleed } = phoneOf(vw, vh), ph = H - sh + 40, W = Math.max(430 / .98, pw, ph / 1.5), Hp = W * 1.5, x = Math.max(pw - W, Math.min(0, pw / 2 - .51 * W)), band = [bleed, 0, bleed + 370, 52];
    signs.forEach((today, i) => {
      const first = Math.max(ph - Hp, Math.min(0, (H - sh) * .52 - (today[1] / 100) * Hp)), y = streetY({ x, y: first, W, Hp }, signs, band, { keep: today, ph, foot: ph - 46 });
      const top = y + (today[1] / 100) * Hp, over = (v) => bandOver({ x, y: v, W, Hp }, signs, band), label = `${vw}×${vh} Day ${(st - 1) * 7 + i + 1}`;
      assert.ok(y <= 0 && y >= ph - Hp - .01, `${label}: 사진이 칸을 다 채운다`);
      assert.ok(top + (today[3] / 100) * Hp <= ph - 40, `${label}: 오늘 간판이 아래 판 위에 있다`);
      assert.ok(top >= 52 || y === 0, `${label}: 오늘 간판이 거리 이름 줄 아래에 있다(그림 맨 위의 간판은 사진을 다 내린 자리까지)`);
      assert.ok(over(y) <= over(first) + .01, `${label}: 옮긴 자리가 처음보다 나쁘지 않다`);
      all += 1; if (over(y) < 1) clear += 1;
    });
  }
  assert.ok(clear / all > .85, `이름 줄에 아무 간판도 걸치지 않는 화면이 ${clear} / ${all}`);
});

test('방과 자리와 임자를 말하는 말의 뜻은 조각으로 짓고, 앞 거리의 뜻은 그대로다', () => {
  const both = (x) => [meanOf(x, 'mn'), meanOf(x, 'en')];
  assert.deepEqual(both('방에 침대가 있어요'), ['Өрөөнд ор байна.', 'There’s a bed in the room.']);
  assert.deepEqual(both('방에 침대하고 책상 있어요'), both('방에 침대하고 책상이 있어요'), '이, 가를 빼도 같은 뜻이다');
  assert.equal(meanOf('네, 와이파이가 아주 좋아요!', 'mn'), 'Тийм, Wi-Fi маш сайн.', '로마자 이름은 첫 글자를 낮추지 않는다');
  assert.deepEqual(both('우산은 침대 아래에 있어요'), ['Шүхэр орон доор байна.', 'The umbrella is under the bed.']);
  assert.deepEqual(both('저는 부엌에 있어요.'), ['Би гал тогоонд байна.', 'I’m in the kitchen.']);
  assert.deepEqual(both('몽글의 우유예요'), ['Монглийн сүү.', 'It’s Mongle’s milk.']);
  assert.deepEqual(both('제 방은 사백일 호예요'), ['Миний өрөө 401 тоот.', 'My room is 401.']);
  assert.deepEqual(numberMean('한 달에 사십만 원이에요'), ['Сард 400,000 вон.', 'It’s 400,000 won a month.']);
  assert.deepEqual(numberMean('삼 층'), ['3 давхар', '3rd floor']); assert.deepEqual(numberMean('삼백이 호'), ['302 тоот', 'Room 302']); assert.deepEqual(numberMean('이십칠 번'), ['Дугаар 27', 'Number 27']);
  // 물건을 찾는 앞 거리의 말은 가게의 뜻 그대로다(이름에 조각이 붙지 않은 것)
  assert.deepEqual(both('우산 어디 있어요?'), ['Шүхэр хаана байна вэ?', 'Where are the umbrellas?']);
});

test('묻고, 사고, 찾는 말의 뜻은 조각으로 짓는다', () => {
  for (const [ko, mn, en] of [
    ['우산 있어요?', 'Шүхэр байна уу?', 'Do you have umbrellas?'], ['사과하고 포도 있어요?', 'Алим, усан үзэм хоёр байна уу?', 'Do you have apples and grapes?'], ['우유를 사요', 'Сүү авч байна.', 'I’m buying milk.'],
    ['가위 어디 있어요?', 'Хайч хаана байна вэ?', 'Where are the scissors?'], ['사과하고 배를 사요', 'Алим, лийр хоёрыг авч байна.', 'I’m buying an apple and a pear.'], ['저도 계란을 사요', 'Би ч бас өндөг авч байна.', 'I’m buying eggs, too.'], ['모두 이천삼백 원이에요', 'Нийт 2,300 вон.', '2,300 won in all.'],
    ['김밥만 주세요', 'Зөвхөн кимбап авъя.', 'Just gimbap, please.'], ['떡볶이를 먹어요', 'Токпокки идэж байна.', 'I’m having tteokbokki.'], ['저는 콜라만 마셔요.', 'Би зөвхөн кола ууна.', 'I’ll just have cola.'], ['만두도 드릴까요?', 'Бас бууз авах уу?', 'Would you like dumplings, too?'], ['만두 하나 주세요', 'Нэг порц бууз авъя.', 'One plate of dumplings, please.'], ['숟가락 하나하고 젓가락 두 개 주세요', 'Нэг халбага, бас хоёр хос савх өгнө үү.', 'One spoon and two pairs of chopsticks, please.'],
    ['어서 오세요. 몇 분이세요?', 'Тавтай морилно уу. Хэдүүлээ вэ?', 'Welcome. How many people?'], ['콜라는 괜찮아요. 물만 주세요.', 'Кола хэрэггүй. Зөвхөн ус авъя.', 'No cola, thanks. Just water, please.'], ['저녁은 치킨을 먹어요', 'Орой шарсан тахиа иддэг.', 'I have fried chicken for dinner.'], ['국수 두 개 주세요', 'Хоёр гоймон авъя.', 'Two bowls of noodles, please.'],
  ]) { assert.equal(meanOf(ko, 'mn'), mn, ko); assert.equal(meanOf(ko, 'en'), en, ko); }
  // 과일 배와 타는 배: 거리의 뜻은 과일이고, 첫 주의 낱말은 타는 배다
  assert.equal(meanOf('배', 'mn'), 'лийр'); assert.notEqual(D.WORDS['배'].mn[1], meanOf('배', 'mn'));
});

test('소리로 내는 말은 세는 말 뒤에서만 쉰다 — 「지우개」의 개는 세는 말이 아니다', () => {
  assert.equal(spoken('지우개 어디 있어요?'), '지우개 어디 있어요?');
  assert.equal(spoken('버거 하나 콜라 하나 주세요'), '버거 하나, 콜라 하나 주세요');
  assert.equal(spoken('네, 국 하나 더 주세요.'), '네, 국 하나 더 주세요.', '「하나 더」는 이어 말한다');
});

test('주문을 틀린 까닭으로 머리 글이 길어지면 아래 판을 다시 재어 키운다', () => {
  const steps = fs.readFileSync(new URL('street-steps.mjs', APP), 'utf8'), week = fs.readFileSync(new URL('week.mjs', APP), 'utf8');
  const head = steps.match(/const setHead = \(n, text\) => \{[^\n]*\n/)?.[0] ?? '';
  assert.match(head, /K\.fitLines\(p\); K\.growSheet\(n\);/, '글자를 줄인 뒤 판을 잰다');
  assert.match(week.match(/const KIT = \{[^\n]*/)?.[0] ?? '', /\bgrowSheet\b/, '걸음 도구에 판 키우기를 넘긴다');
  // 이 가게 차림표를 말하는 두 줄은 주문 그림이 있는 칸에서 세 줄까지 간다(머리 글은 두 줄을 넘으면 세 줄로 줄인다)
  for (const k of ['iced', 'hot']) assert.ok(STREET_COPY.mn.why[k].split('\n').length === 2 && STREET_COPY.en.why[k].split('\n').length === 2, k);
});

test('화면이 부르는 코드에는 iOS 16.4보다 앞선 아이폰이 못 읽는 뒤돌아보기 식이 없다', () => {
  // 식 하나만 있어도 그 파일을 읽지 못해 앱이 아예 열리지 않는다(아이폰 7은 iOS 15까지다). 글 하나하나가 아니라 파일 전체를 본다
  const list = ['', 'lib/'].flatMap((d) => fs.readdirSync(new URL(d, APP)).filter((f) => f.endsWith('.mjs')).map((f) => d + f));
  const seen = list.map((f) => [f, fs.readFileSync(new URL(f, APP), 'utf8')]).filter(([, s]) => !/from 'node:/.test(s));
  assert.ok(seen.some(([f]) => f === 'week.mjs') && seen.some(([f]) => f === 'lib/frame.mjs'), '화면 코드를 읽었다');
  assert.deepEqual(seen.filter(([, s]) => /\(\?<[=!]/.test(s)).map(([f]) => f), []);
});

test('점원이 소리 내어 판에 남기는 말은 들은 말(S.said)로 남아, 그 말을 듣고 답하는 다음 걸음이 센다', () => {
  // 바로 그 자리에서 기다려 끝나는 「네?」 말고는, 점원의 글자 그대로의 말(「네!」)도 소리 결과를 S.said에 남긴다(12-18 Fable F1: Day 9, 11의 「네!」 뒤 고르기)
  const steps = fs.readFileSync(new URL('street-steps.mjs', APP), 'utf8');
  const bare = steps.split(/\r?\n/).filter((l) => /sayAs\(S\.who, '[^']+'\)/.test(l)
    && !/S\.said = \{ text: '([^']+)', p: sayAs\(S\.who, '\1'\) \}/.test(l) && !/await sayAs\(S\.who, '네\?'\)/.test(l));
  assert.deepEqual(bare, [], '점원의 말을 S.said 없이 내는 줄');
  assert.equal((steps.match(/S\.said = \{ text: '네!', p: sayAs\(S\.who, '네!'\) \}/g) ?? []).length, 2, '고르기 맞힘(yesNo 끝)과 주문(order)의 「네!」');
});

test('시작 단추에 적는 시간은 모든 Day에 있고, 짧은 하루는 여덟 분을 넘지 않는다', () => {
  for (let day = 1; day <= D.BUILT; day += 1) assert.ok(Number.isInteger(D.DAYS[day].mins) && D.DAYS[day].mins > 0 && D.DAYS[day].mins <= (day < 22 ? 16 : 8), `Day ${day}: ${D.DAYS[day].mins}`);
});
