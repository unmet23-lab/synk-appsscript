// 짧은 글을 AI 선생님에게 보여 주는 화면의 셈과 스위치. 화면을 눌러 보는 것은 qa/teach.mjs가 한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import STUDY from './content/study-copy.json' with { type: 'json' };
import TEACH from './content/teacher-copy.json' with { type: 'json' };
import { COPY, LANGS } from './copy.mjs';
import { fakeUnit } from './fixture.mjs';
import { fixedIn, withCovers } from './lib/fixes.mjs';
import { build } from './tools/build-synk-level.mjs';
import { buildBank } from './tools/build-teacher-bank.mjs';

const read = (name) => fs.readFileSync(path.join(import.meta.dirname, name), 'utf8');
const say = (parts) => parts.map(([part, on]) => (on ? `[${part}]` : part)).join('');
const see = (texts, fixes, gap) => fixedIn(texts, fixes.map(([at, from, to, rule_id = null]) => ({ at, from, to, rule_id })), gap).map(({ at, old, now, rules }) => [at, say(old), say(now), rules]);

test('고침을 그 문장에 올린다. 한 문장의 고침은 함께 서고 문장 차례대로다', () => {
  const text = ['월요일에 30개를 만들어요. 금요일에는 20개를 만들어요. 창가에서 줘요.'];
  assert.deepEqual(see(text, [[3, '줘요', '드려요'], [1, '만들어요', '팔아요', 'u13/g01'], [1, '월요일에', '월요일에는', 'u13/g01']]), [
    [1, '[월요일에] 30개를 [만들어요].', '[월요일에는] 30개를 [팔아요].', ['u13/g01']], [3, '창가에서 [줘요].', '창가에서 [드려요].', []]]);
  assert.deepEqual(see(['더 만들고자 해요', '내 주세요'], [[2, '주세요', '주십시오']], true), [[2, '내 [주세요]', '내 [주십시오]', []]]);
});
test('빈칸 하나만 써도 그 칸의 차례가 어긋나지 않는다', () => {
  assert.deepEqual(see(['', '내 주세요'], [[2, '주세요', '주십시오']], true), [[2, '내 [주세요]', '내 [주십시오]', []]]);
  assert.deepEqual(see(['', '내 주세요'], [[1, '주세요', '주십시오']], true), [[null, '주세요', '[주십시오]', []]]);
});
test('같은 말이 두 번 나오거나 없는 자리를 가리키거나 겹치면 엉뚱한 데를 고치지 않고 그 말만 세운다', () => {
  const text = ['주문은 카운터에서 받고 물은 창가에서 받고 가요.'];
  for (const at of [0, 2, 99, -1]) assert.deepEqual(see(text, [[at, '가요', '가세요']]), [[null, '가요', '[가세요]', []]]);
  assert.deepEqual(see(text, [[1, '받고', '받으며']]), [[null, '받고', '[받으며]', []]]);
  assert.deepEqual(see(text, [[1, '받고 가요', '받아요'], [1, '가요', '가세요']]), [[1, '주문은 카운터에서 받고 물은 창가에서 [받고 가요].', '주문은 카운터에서 받고 물은 창가에서 [받아요].', []], [null, '가요', '[가세요]', []]]);
});
test('빼는 고침은 빈 토막을 남기지 않는다', () => {
  assert.deepEqual(see(['제가 정말 갈게요.'], [[1, '정말 ', '']]), [[1, '제가 [정말 ]갈게요.', '제가 갈게요.', []]]);
  assert.deepEqual(see(['제가 갈게요.'], [[4, '정말', '']]), [[null, '정말', '', []]]);
});
test('선생님이 찾은 말은 보낸 글 그대로일 때만 있는 것으로 본다', () => {
  const covers = [{ id: 'm1', ok: true }, { id: 'm2', ok: false }];
  assert.deepEqual(withCovers([false, false, true], ['m1', 'm2', 'm3'], covers, true), [true, false, true]);
  assert.deepEqual(withCovers([false, false, true], ['m1', 'm2', 'm3'], covers, false), [null, false, true]);
});
test('선생님 화면의 글은 세 언어에 모두 있고, 부르는 글과 있는 글이 같다', () => {
  const ids = Object.keys(TEACH.ko), code = read('teach.mjs'), holes = (x) => [...x.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((x) => x !== 's').join();
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(TEACH[lang]), ids);
    for (const id of ids) { const text = TEACH[lang][id]; assert.equal(holes(text), holes(TEACH.ko[id]), `${lang} ${id}`); assert.ok(text && text === text.trim()); assert.doesNotMatch(text, /[·—–!~…]/, `${lang} ${id}`); }
    assert.match(TEACH[lang].teach_ask_2, /30/, '얼마 동안 보관되는지 숫자로 알린다');
    assert.match(TEACH[lang].teach_ask_h, /AI/);
  }
  const called = new Set(code.match(/'teach_[a-z0-9_]+'/g).map((x) => x.slice(1, -1)));
  assert.deepEqual([[...called].sort(), ids.filter((id) => id in COPY.ko || id in STUDY.ko)], [[...ids].sort(), []]);
  for (const [, id] of code.matchAll(/\bT\('([a-z0-9_]+)'/g)) assert.ok(id in TEACH.ko || id in STUDY.ko || id in COPY.ko, id);
  assert.ok(!/\(\?<[=!]/.test(code));
});
test('스위치는 꺼져 있다. 공개 묶음과 시험 단원의 묶음에 선생님의 코드도 글도 통로도 없다', (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-level-teach-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const code = (out) => fs.readdirSync(out).filter((x) => x.endsWith('.js')).map((x) => [x, fs.readFileSync(path.join(out, x), 'utf8')]);
  const all = (list) => list.map(([, text]) => text).join('\n'), marks = [TEACH.ko.teach_ask_2, TEACH.mn.teach_ask_2, 'world-teacher', 'synkTeacherLink', '__TEACHER', buildBank().hash];
  for (const make of [{}, { fake: [fakeUnit('u13')] }]) {
    const off = code(build(path.join(dir, 'off'), make));
    for (const x of marks) assert.ok(!all(off).includes(x), x);
    assert.ok(!off.some(([name]) => name.startsWith('teach-')));
  }
  // 켜고 지으면 따로 떼어 싣는다. 문이 처음 받는 양은 거의 그대로다
  const on = code(build(path.join(dir, 'on'), { fake: [fakeUnit('u13')], fakeTeacher: true }));
  assert.ok(on.some(([name, text]) => name.startsWith('teach-') && text.includes(TEACH.ko.teach_ask_2)));
  assert.ok(all(on).includes(buildBank().hash));
});
