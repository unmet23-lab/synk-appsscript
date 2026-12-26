// 한글 셈, 낱말, 둘이 만나는 문장, 부탁, 조사 바꾸기가 어긋나지 않는지. 화면 없이 돈다: node --test experiences/synk-hangul/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { closed, isFlat, isVowel, join, KEYS, spinWord, split } from '../app/hangul.mjs';
import { HANG, JAMO, known, LIST, REAL, SHELF, TAILS_ONLY, WORDS } from '../app/words.mjs';
import { createMime } from '../app/mime.mjs';
import { josa, MADE, meet, pair, PAIRS, texts } from '../app/lines.mjs';
import { ASKS, means, NOUNS, SAID, sentence, swaps, TAILS } from '../app/cast.mjs';
import { createActs, GONE } from '../app/acts.mjs';
import { createGags, PRANK } from '../app/gags.mjs';
import { LIPS, mouths, TUNES } from '../app/lump.mjs';
import { heatOf, LEAD, steps } from '../app/play.mjs';
import { tapSeat } from '../app/letters.mjs';
import { race } from './robots.mjs';

test('낱자를 모으고 푼다: 아는 말은 모두 열한 낱자로 만들어진다', () => {
  assert.equal(join('ㅂ', 'ㅜ', 'ㄹ'), '불'); assert.deepEqual(split('무'), ['ㅁ', 'ㅜ', '']); assert.equal(join('ㅏ', 'ㅂ'), null);
  for (const w of LIST) { const [a, v, b] = split(w); assert.equal(join(a, v, b), w); for (const ch of [a, v, b]) if (ch) assert.ok(JAMO.includes(ch), `${w}의 ${ch}가 줄에 없다`); }
  assert.deepEqual([...HANG.tall.join('')].sort(), [...JAMO].sort()); assert.deepEqual([...HANG.side.join('')].sort(), [...JAMO].sort()); assert.deepEqual(Object.values(KEYS).sort(), [...JAMO].sort());
  assert.deepEqual([...'ㅜㅗㅏ'].map(isFlat), [true, true, false]); assert.ok(isVowel('ㅏ') && !isVowel('ㅂ'));
});

test('틀을 반 바퀴 돌리면: 문은 곰, 곰은 문. 없는 꼴은 돌지 않는다', () => {
  assert.equal(spinWord('문'), '곰'); assert.equal(spinWord('곰'), '문'); assert.equal(spinWord('물'), '롬'); assert.equal(spinWord('불'), null); assert.equal(spinWord('무'), null);
  for (const w of LIST) { const s = spinWord(w); if (s) assert.equal(spinWord(s), w, `${w}를 두 번 돌리면 제자리다`); }
});

test('가방에는 아는 말이 한 번씩 다 있고, 뜻이 두 말로 적혀 있다', () => {
  assert.deepEqual([...SHELF].sort(), [...LIST].sort()); assert.ok(LIST.length >= 24); for (const w of LEAD) assert.ok(known(w));
  for (const [w, o] of Object.entries(WORDS)) { assert.match(o.mn, /^[\u0400-\u04FF ]+$/, `${w}의 몽골어`); assert.match(o.en, /^[a-zA-Z ,]+$/, `${w}의 영어`); }
});

test('그림이 없어도 진짜 있는 말은 걸린 낱자로 만들어지고 뜻이 두 말로 적혀 있으며, 모두 눈앞에서 뜻을 보여 준다', () => {
  const can = new Set(createMime({ stage: { M: {} }, sound: {}, clock: {}, lump: {} }).words), words = Object.keys(REAL); assert.ok(words.length >= 31); assert.deepEqual(words.filter((w) => known(w) || !split(w).every((ch) => !ch || JAMO.includes(ch)) || REAL[w].length !== 2 || !REAL[w].every(Boolean)), []); assert.deepEqual(words.filter((w) => !can.has(w)), []);
});

test('손이 갈 차례: 받침을 떼어야 하면 null, 이미 맞은 글자는 다시 놓지 않는다', () => {
  assert.deepEqual(steps({}, '불').map(([k]) => k), ['a', 'v', 'b']); assert.deepEqual(steps({ a: 'ㅂ', v: 'ㅜ', b: 'ㄹ' }, '물'), [['a', 'ㅁ']]); assert.equal(steps({ a: 'ㅁ', v: 'ㅜ', b: 'ㄹ' }, '무'), null);
});

test('들썩이는 글자: 지금 놓으면 말이 되는 글자만 밝아지고, 처음 만들 말이 더 들썩이며, 어디서 시작해도 길이 있다', () => {
  const all = new Set(JAMO), h = heatOf({ a: 'ㅂ', v: 'ㅏ' }, all); assert.deepEqual(h, { ㅂ: 2, ㅁ: 2, ㄹ: 2, ㅇ: 2, ㄴ: 1, ㄱ: 1, ㅅ: 1 });      // 밥, 밤, 발, 방은 밝게, 몸짓만 있는 반과 박과, 첫소리를 바꿔 되는 사는 옅게
  assert.deepEqual(heatOf({ a: 'ㅂ', v: 'ㅏ', b: 'ㄹ' }, all, new Set(['발'])).ㅁ, 2); assert.equal(heatOf({ a: 'ㅂ', v: 'ㅏ' }, all, new Set(['발'])).ㄹ, 1);
  for (const ch of JAMO) assert.ok(Object.keys(heatOf({ [isVowel(ch) ? 'v' : TAILS_ONLY.has(ch) ? 'b' : 'a']: ch }, all)).length, `${ch} 하나만 놓으면 갈 데가 없다`); assert.deepEqual([...TAILS_ONLY], ['ㄹ']);
});

test('덩이는 말이 안 되는 글자도 저마다의 입 모양으로 말하고, 가락은 짧다', () => {
  const lips = (ch) => mouths(ch).map(([, m]) => m); assert.deepEqual(lips('몹'), ['m', 'o', 'm']); assert.deepEqual(lips('아'), ['a']); assert.deepEqual(lips('ㅂ'), ['rest']);
  const [vowels, rest] = [JAMO.filter(isVowel), JAMO.filter((ch) => !isVowel(ch))]; for (const a of rest) for (const v of vowels) for (const b of ['', ...rest]) for (const m of lips(join(a, v, b))) assert.ok(m in LIPS, `${join(a, v, b)}: ${m}`);
  assert.ok(TUNES.length >= 7); for (const t of TUNES) assert.ok(t.notes.reduce((n, [, k]) => n + k, 0) * t.unit < 4, `${t.name}이 길다`);
});

test('말마다 친구에게 거는 장난이 있다', () => {
  const { kinds } = createGags({ clock: {}, stage: { M: {} }, sound: {}, K: {}, edge: () => [-1, 1], guestX: () => 0.6 }); assert.deepEqual(Object.keys(PRANK).sort(), [...LIST].sort());
  for (const [w, k] of Object.entries(PRANK)) assert.equal(typeof kinds[k], 'function', `${w}: ${k}`); assert.ok(new Set(Object.values(PRANK)).size >= 20, '저마다 달라야 웃긴다');
});

test('어떤 둘이 만나도 문장 하나와 움직임 하나가 있고, 뜻이 낱말마다 있다', () => {
  const { ACT } = createActs({ clock: { wait: () => Promise.resolve() }, stage: { M: {} }, sound: { play() {} } }); let n = 0;
  for (let i = 0; i < LIST.length; i += 1) for (let j = i; j < LIST.length; j += 1) {
    const m = meet(LIST[i], LIST[j]); assert.ok(m, `빈 짝: ${LIST[i]} ${LIST[j]}`); n += 1; assert.ok(ACT[m.act], `없는 움직임: ${m.act}`); assert.equal(meet(LIST[j], LIST[i]).text, m.text);
    for (const [ko, mn, en] of m.parts) { assert.ok(ko && mn && en, `뜻이 빈 자리: ${m.text} / ${ko}`); assert.ok(!/[$#<]/.test(ko), m.text); }
  }
  assert.equal(n, PAIRS.length); assert.equal(PAIRS.length, LIST.length * (LIST.length + 1) / 2); for (const k of Object.keys(GONE)) assert.ok(ACT[k], k); assert.equal(pair('물', '불'), pair('불', '물'));
  assert.ok(new Set(PAIRS.map((k) => meet(k[0], k.at(-1)).act)).size >= 10);
});

test('조사는 받침을 따라 바뀐다', () => {
  assert.equal(josa('곰', '이'), '곰이'); assert.equal(josa('소', '이'), '소가'); assert.equal(josa('무', '을'), '무를'); assert.equal(josa('말', '로'), '말로'); assert.equal(josa('손', '로'), '손으로'); assert.equal(josa('소', '과'), '소와'); assert.ok(closed('곰') && !closed('소'));
  for (const t of texts()) for (const w of LIST) for (const bad of closed(w) ? [`${w}가`, `${w}를`] : [`${w}이`, `${w}을`]) assert.ok(!t.split(' ').includes(bad) || Object.keys(MADE).some((m) => t.includes(m)), `${t}: ${bad}`);
});

test('두 주 뒤: 조사 둘을 맞바꾸면 먹는 쪽이 바뀐다', () => {
  assert.equal(sentence('곰', '물고기', '먹어요', false), '곰이 물고기를 먹어요'); assert.equal(sentence('곰', '물고기', '먹어요', true), '곰을 물고기가 먹어요');
  const a = means('곰', '물고기', '먹어요', false), b = means('곰', '물고기', '먹어요', true), c = means('물고기', '곰', '먹어요', false); assert.notDeepEqual(a, b); assert.deepEqual(b, c, '차례가 달라도 조사가 같은 말을 한다'); assert.equal(swaps().length, Object.keys(NOUNS).length * (Object.keys(NOUNS).length - 1) * 4);
});

test('4급: 끝을 바꾸면 세 가지로 끝난다', () => { assert.deepEqual(Object.keys(TAILS).sort(), ['졌어요', '진 척했어요', '질 뻔했어요'].sort()); });

test('부탁 다섯: 답은 모두 아는 말이고 저마다 둘이 넘으며, 처음 나누는 말마다 뜻이 있다', () => {
  assert.equal(ASKS.length, 5); for (const q of ASKS) { assert.ok(q.want.length >= 2, q.who); for (const w of q.want) assert.ok(known(w), w); assert.equal(new Set(q.want).size, q.want.length); }
  assert.ok(ASKS.filter((q) => q.want.length >= 5).length >= 3); for (const [id, [who, ko, mn, en]] of Object.entries(SAID)) assert.ok(who && ko && mn && en, id);
});

test('말을 모르면 부탁이 풀리지 않는다: 아무렇게나 놓는 로봇도, 만들 줄만 아는 로봇도 아는 로봇의 절반을 넘지 못한다', () => {
  for (const o of [{ slack: 1 }, { slack: 2 }, { slack: 5 }]) { const r = race({ trials: 1500, ...o }); assert.ok(r.모름 < r.앎 / 2, `모르는 로봇 ${r.모름}`); assert.ok(r.말만 < r.앎 / 2, `말만 아는 로봇 ${r.말만}`); assert.ok(r.모름 < r.말만, '한국어를 만들 줄 알면 조금은 낫다'); }
  assert.ok(race({ trials: 1500, hands: 12 }).모름 < 2.5);
});

test('받침이 빈 틀에서 톡 누른 닿소리는, 받침으로는 말이 안 되고 첫소리를 바꾸면 진짜 있는 말이 될 때 첫소리로 간다', () => {
  for (const [word, ch, want] of [['바', 'ㅅ', '사'], ['보', 'ㅇ', '오'], ['마', 'ㄱ', '가'], ['무', 'ㅅ', '수'], ['누', 'ㄱ', '구'], ['소', 'ㅇ', '오'], ['두', 'ㅅ', '수'], ['부', 'ㅁ', '무'], ['바', 'ㄹ', '발'], ['무', 'ㄴ', '문']]) { const [a, v, b] = split(word), p = { a, v, b: b || undefined }; p[tapSeat(p, ch, known)] = ch; assert.equal(join(p.a, p.v, p.b ?? ''), want, `${word}에 ${ch}`); }
});
