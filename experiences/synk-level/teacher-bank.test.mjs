// AI 선생님의 서버 묶음: 지문이 원고만 따라 바뀌는지, 옮긴 기계 검사가 화면의 것과 같은지, 틀린 꼴 목록에 바른 말이 섞이지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { buildBank, hashOf, lookModule, modules, wrongForms } from './tools/build-teacher-bank.mjs';
import { look } from './lib/write.mjs';

const load = (text) => { const m = new Module('teacher-bank-test'); m.require = createRequire(import.meta.url); m._compile(text, 'teacher-bank-test.cjs'); return m.exports; };
const { teacher, hash, essays, essayHash } = buildBank();

test('짧은 글 과제 다섯, 장면 넷, 되살리기 항목 서른아홉이 빠짐없이 실린다', () => {
  assert.deepEqual(teacher.tasks.map((t) => t.id), ['u13-1', 'u13-3', 'u13-4', 'u14-1', 'u14-4']);
  assert.deepEqual(teacher.scenes.map((s) => s.asks.length), [10, 10, 10, 10]);
  assert.ok(teacher.scenes.every((s) => s.asks.every((a) => a.say && a.easy && a.models.length === 2)));
  assert.equal(teacher.items.length, 39);
  assert.ok(teacher.items.every((i) => i.asks.length === 2 && i.asks.every((a) => a.say && a.easy && a.model)));
  assert.ok(teacher.rules.length === 8 && teacher.rules.every((r) => r.how));
});

test('지문은 열쇠의 차례와 상관없고 내용이 바뀌면 달라진다', () => {
  assert.equal(hashOf({ a: 1, b: [2] }), hashOf({ b: [2], a: 1 }));
  assert.notEqual(hashOf(teacher), hashOf({ ...teacher, names: [] }));
  const out = modules();
  assert.equal(load(out['world-teacher-bank.js']).CONTENT_HASH, hash);
  assert.equal(load(out['world-writing-level-items.js']).LEVEL_BANK_HASH, essayHash);
});

test('서버로 옮긴 기계 검사가 화면의 검사와 같은 답을 낸다', () => {
  const server = load(lookModule());
  const texts = ['월요일에는 서른 개를 만들어요. 금요일에는 20개예요!\n주문은 카운터에서 받습니다.', '평균은 4.5개다. 늘었다', '', ...teacher.tasks.flatMap((t) => t.models ?? t.gaps.flatMap((g) => g.models))];
  for (const task of teacher.tasks.filter((t) => t.must)) for (const text of texts) assert.deepEqual(server.look(text, task), look(text, task));
});

test('모범 답은 제 과제의 기계 검사를 모두 넘는다', () => {
  for (const t of teacher.tasks) {
    if (t.gaps) for (const g of t.gaps) for (const m of g.models) assert.ok(look(m, g).must.every(Boolean), `${t.id} ${m}`);
    else for (const m of t.models) { const r = look(m, t); assert.ok(r.length.ok && r.ending.ok && r.must.every(Boolean), `${t.id} ${m}`); }
  }
});

test('틀린 꼴은 형용사에서만 나오고 동사로 맞는 꼴과 모범 답의 말은 들어 있지 않다', () => {
  assert.deepEqual(['높다', '크다', '새롭다', '필요하다'].flatMap(wrongForms), ['높는다', '큰다', '새롭는다', '필요한다']);
  assert.equal(essays.length, 2);
  for (const e of essays) {
    assert.ok(e.wrongForms.length >= 7 && !e.wrongForms.includes('적는다') && !e.wrongForms.includes('큰다'));
    assert.ok(!e.wrongForms.some((w) => e.model.includes(w)));
    assert.ok(e.modelLength >= e.min && e.modelLength <= e.max && /^w53-[a-z0-9-]{1,40}$/.test(e.id));
  }
});
