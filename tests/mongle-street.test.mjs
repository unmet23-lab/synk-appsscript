// 미리 서울 Day 8부터, 카페 골목(Day 8~14)과 새 친구 거리(Day 15~21)의 하루 자료와 주문 읽기 (2026-12-16)
// 놓은 조각을 말한 대로 주문으로 읽는지, 몽골어 주문 뜻의 꼴, 하루의 차례, 보이는 말의 뜻과 나는 말의 소리가 빠짐없는지,
// 엔진이 받는 길이의 문항 열쇠인지를 본다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../experiences/mongle-app/week-days.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';
import { PARTS, groupsOf, readOrder } from '../experiences/mongle-app/lib/order.mjs';
import { fileOfLine } from '../experiences/mongle-app/lib/voice-key.mjs';
import { STREET_COPY } from '../experiences/mongle-app/street-copy.mjs';
import { STREET_DAYS, linesIn, meanOf, numberMean, orderMean, saysOf, shownIn, totalOf, totalsOf, unitsFor, wordsMet } from '../experiences/mongle-app/street-days.mjs';
import { itemFor } from '../experiences/mongle-app/street-steps.mjs';

const APP = new URL('../experiences/mongle-app/', import.meta.url);
const CAFE = [8, 9, 10, 11, 12, 13, 14];
const MEETUP = [15, 16, 17, 18, 19, 20];
const STREET = [...CAFE, ...MEETUP, 21];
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
  assert.ok(D.BUILT >= 21);
  for (const day of [...CAFE, ...MEETUP]) {
    const steps = STREET_DAYS[day].steps, kinds = steps.map(([k]) => k);
    assert.equal(kinds[0], 'recall', `Day ${day}`);
    assert.equal(kinds.at(-1), 'finish', `Day ${day}`);
    assert.equal(kinds.at(-2), 'night', `Day ${day}`);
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
  for (const day of STREET) for (const step of [...STREET_DAYS[day].steps, ['words', { list: STREET_DAYS[day].words ?? [] }]]) for (const ko of step[0] === 'words' ? step[1].list : shownIn(step)) {
    assert.ok(CYR.test(mean(ko, 'mn')), `Day ${day} ${step[0]} 「${ko}」의 몽골어 뜻`);
    assert.ok(mean(ko, 'en').trim(), `Day ${day} ${step[0]} 「${ko}」의 영어 뜻`);
  }
});

// 낱말 소리(받아쓰기, 글쇠, 틀리게 지은 말)는 build/bake_lines.mjs --list와 걷기 시험이 센다
test('점원과 나의 말은 모두 구운 소리가 있다', () => {
  for (const day of STREET) for (const step of STREET_DAYS[day].steps)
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
  for (const day of STREET) for (const [, data] of STREET_DAYS[day].steps) texts(data, (t) => {
    if (!/[가-힣]/.test(t) || /[A-Za-z\u0400-\u04FF]/.test(t)) return;
    for (const kind of ['line', 'turn', 'said', 'word', 'talk']) assert.ok(ok(itemFor(kind, t, 'single-choice')), `Day ${day} ${kind} ${t}`);
  });
  for (let day = 9; day <= 21; day += 1) for (const ko of new Set([...saysOf(day - 1), ...wordsMet(day - 1)]))
    for (const kind of ['said', 'word']) assert.ok(ok(itemFor(kind, ko, 'single-choice')), `아침 길 Day ${day} ${kind} ${ko}`);
  assert.ok(itemFor('said', '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요', 'single-choice').itemKey.length <= 113, 'Day 14의 긴 주문');
});

test('대본 속 합계는 값표 합계와 같다(주문 다음에 점원이 말하는 값, 하루 머리의 주문과 값)', () => {
  // 놓는 조각으로 자른다: 두 낱말 조각(두 잔, 딸기 주스)을 먼저 본다
  const tilesOf = (s) => { const w = s.replace(/[.!?]$/, '').split(' '), out = []; for (let i = 0; i < w.length; i += 1) { const two = `${w[i]} ${w[i + 1]}`; if (w[i + 1] && PARTS[two]) { out.push(two); i += 1; } else out.push(w[i]); } return out; };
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
    for (const [kind, d] of steps) if (kind === 'voice') d.talk.forEach((x, i) => { const y = d.talk[i + 1]; if (x.me && y && !y.me) check(x.t, y.t, `Day ${day} voice`); });
  }
  assert.ok(seen >= 2, `견준 합계 ${seen}`);
});

test('주문을 틀린 까닭으로 머리 글이 길어지면 아래 판을 다시 재어 키운다', () => {
  const steps = fs.readFileSync(new URL('street-steps.mjs', APP), 'utf8'), week = fs.readFileSync(new URL('week.mjs', APP), 'utf8');
  const head = steps.match(/const setHead = \(n, text\) => \{[^\n]*\n/)?.[0] ?? '';
  assert.match(head, /K\.fitLines\(p\); K\.growSheet\(n\);/, '글자를 줄인 뒤 판을 잰다');
  assert.match(week.match(/const KIT = \{[^\n]*/)?.[0] ?? '', /\bgrowSheet\b/, '걸음 도구에 판 키우기를 넘긴다');
  // 이 가게 차림표를 말하는 두 줄은 주문 그림이 있는 칸에서 세 줄까지 간다(머리 글은 두 줄을 넘으면 세 줄로 줄인다)
  for (const k of ['iced', 'hot']) assert.ok(STREET_COPY.mn.why[k].split('\n').length === 2 && STREET_COPY.en.why[k].split('\n').length === 2, k);
});

test('점원이 소리 내어 판에 남기는 말은 들은 말(S.said)로 남아, 그 말을 듣고 답하는 다음 걸음이 센다', () => {
  // 바로 그 자리에서 기다려 끝나는 「네?」 말고는, 점원의 글자 그대로의 말(「네!」)도 소리 결과를 S.said에 남긴다(12-18 Fable F1: Day 9, 11의 「네!」 뒤 고르기)
  const steps = fs.readFileSync(new URL('street-steps.mjs', APP), 'utf8');
  const bare = steps.split(/\r?\n/).filter((l) => /sayAs\(S\.who, '[^']+'\)/.test(l)
    && !/S\.said = \{ text: '([^']+)', p: sayAs\(S\.who, '\1'\) \}/.test(l) && !/await sayAs\(S\.who, '네\?'\)/.test(l));
  assert.deepEqual(bare, [], '점원의 말을 S.said 없이 내는 줄');
  assert.equal((steps.match(/S\.said = \{ text: '네!', p: sayAs\(S\.who, '네!'\) \}/g) ?? []).length, 2, '고르기 맞힘(yesNo 끝)과 주문(order)의 「네!」');
});
