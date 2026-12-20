import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import source from '../../tools/lib/몽골이름한글.js';
import { build } from './build.mjs';

test('공개용 변환 결과는 댓글 정본과 일치하고 획과 펜은 원본 그대로다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-hangul-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const out = build(join(dir, 'site'));
  const { convert } = await import(pathToFileURL(join(out, 'engine.mjs')).href);
  const dictionary = Object.keys(source.정본사전);
  assert.ok(dictionary.length >= 134);
  const extra = ['Bat', 'Anujin', 'Saruul', 'Bolor', 'Tungalag', 'Дэлгэртуяа', 'Номинцэцэг', 'Мөнхгэрэлт', 'Батишиг', 'Gerelsuvd', 'Tsagaantsetseg', 'Батмөрөн', 'Мөнхнасанбаяржаргал', 'Бат-Эрдэнэ', 'Туул', 'Отгонбаясгалан', 'Наран'];
  for (const name of [...dictionary, ...extra]) {
    const expected = source.변환하기(name, { 이름게시물:true });
    assert.equal(expected.허용, true, name);
    const got = convert(name);
    assert.equal(got.후보[0], expected.한글, name);
    assert.deepEqual(got.후보, expected.후보, name);
  }
  assert.deepEqual(convert('Наран').후보, ['나란', '나랑']);
  assert.equal(convert('Bat').한글, '바트');
  assert.equal(convert('Бат-Эрдэнэ').한글, '바트에르데네');
  for (const name of ['Б.Анужин', 'Батболд Анужин', 'Bat Erdene']) {
    assert.match(convert(name).사유, /전체 이름/);
  }
  for (const name of ['', 'Г', '☀', '漢字', 'Чингис', 'Jennie', 'Бат'.repeat(1000)]) {
    const result = convert(name);
    assert.equal(result.허용, false, name);
    assert.doesNotMatch(result.사유, /전체 이름/);
  }
  for (const file of ['hangul-strokes.mjs', 'name-ink.mjs']) {
    assert.deepEqual(readFileSync(join(out, file)), readFileSync(join(import.meta.dirname, '../seoul-arrival', file)));
  }
  assert.throws(() => build(dir), /새 출력/);
  assert.throws(() => build(out), /새 출력/);
});
