// 붙는 꼴 시험: node --test experiences/synk-level/press/attach.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { packUnit } from '../tools/pack-units.mjs';
import { attach } from './attach.mjs';

const read = (name) => JSON.parse(fs.readFileSync(new URL(name, import.meta.url), 'utf8')), FITS = read('./fits.json'), JOINS = read('./joins.json');
const WHYS = ['past', 'noun', 'adj', 'end', 'mod', 'verb'];
const units = ['u13', 'u14'].map((u) => packUnit(u).data), asked = new Map(units.flatMap((u) => [...(u.recall ?? []), ...(u.fill ?? []), ...u.days.flatMap((d) => d.drill ?? [])]).map((q) => [q.id, q]));

test('맞춰 붙이는 물음은 어미의 차례와 붙은 말이 보기와 똑같다', () => {
  assert.ok(Object.keys(FITS).length > 30);
  for (const [id, [base, ends]] of Object.entries(FITS)) {
    const q = asked.get(id); assert.ok(q, `${id} 물음이 없다`); assert.equal(q.kind, 'pick', id); assert.equal(new Set(ends).size, ends.length, `${id} 어미가 겹친다`);
    assert.deepEqual(ends.map((e) => attach(base, e).word), q.options, id);
  }
});
test('꼴이 바뀌는 자리만 두 박자로 붙는다', () => {
  const both = (base, end) => { const { word, loose } = attach(base, end); return loose ? `${loose} ${word}` : word; };
  for (const [base, end, want] of [['사다', '-으며', '사으며 사며'], ['먹다', '-으며', '먹으며'], ['가볍다', '-으며', '가볍으며 가벼우며'], ['가볍다', '-은 반면', '가볍은 반면 가벼운 반면'], ['열다', '-는 대로', '열는 대로 여는 대로'], ['열다', '-으려면', '열으려면 열려면'], ['열다', '-은 결과', '열은 결과 연 결과'], ['열다', '-느라고', '열느라고 여느라고'], ['만들다', '-는다', '만들는다 만든다'], ['먹다', '-는다', '먹는다'], ['모이다', '-는다', '모이는다 모인다'], ['보다', '-은 결과', '보은 결과 본 결과'], ['싸다', '-을', '싸을 쌀'], ['값', '때문에', '값 때문에'], ['작년', '에 비해', '작년에 비해']]) assert.equal(both(base, end), want);
});
test('통째로 빠지는 글자만 따로 떨어진다', () => {
  const gone = (base, end) => { const { loose, lost } = attach(base, end); if (lost && lost.ch !== 'ㄹ') assert.equal([...loose][lost.at].normalize('NFD').slice(0, 2), '으'.normalize('NFD'), `${base} ${end}`); return lost?.ch ?? ''; };
  for (const [base, end, want] of [['사다', '-으며', '으'], ['열다', '-으려면', '으'], ['싸다', '-은', '으'], ['보다', '-을', '으'], ['열다', '-는 대로', 'ㄹ'], ['열다', '-느라고', 'ㄹ'], ['먹다', '-으며', ''], ['가볍다', '-으며', ''], ['열다', '-은 결과', ''], ['모이다', '-는다', ''], ['만들다', '-는다', ''], ['알리다', '-고자', ''], ['값', '때문에', '']]) assert.equal(gone(base, end), want, `${base} ${end}`);
});
test('새 문형을 붙여 보는 카드: 맞는 말은 붙어서 문장에 있고, 안 붙는 말은 둘이며 붙는 말과 다르다', () => {
  for (const [key, [base, made, off = []]] of Object.entries(JOINS)) {
    const [unit, id] = key.split('/'), item = units.find((u) => u.unit === unit).items.find((x) => x.id === id), form = item.show ?? item.ko;
    assert.ok(item.line.ko.replace(/\[\[|\]\]/g, '').includes(made), `${key} 문장에 없다`); assert.equal(attach(base, form).word, made, key); assert.equal(off.length, 2, `${key} 안 붙는 말`); for (const [word, why] of off) { assert.ok(word !== base && WHYS.includes(why), `${key} ${word}`); }
  }
});
