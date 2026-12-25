import assert from 'node:assert/strict';
import test from 'node:test';
import { ROWS, createTyper, jamoOf, strokesOf } from './hangul.mjs';

const typed = (text, max = 40) => { const t = createTyper({ max }); for (const j of strokesOf(text)) if (j === ' ') t.space(); else t.type(j); return t; };

test('단원의 말과 까다로운 말이 친 대로 나온다', () => {
  for (const word of ['회의', '참석하다', '논의', '의견', '진행', '공지', '확인', '운영', '업무', '늘리고자 합니다', '값이', '읽어요', '앉아요', '닭', '괜찮아요', '꾹', '있었다', '뭐', '웬', '의외', '내 주십시오']) assert.equal(typed(word).text, word);
});
test('가부터 힣까지 모두 되돌아온다', () => {
  for (let c = 0xac00; c <= 0xd7a3; c += 1) { const ch = String.fromCharCode(c); assert.equal(typed(ch).text, ch); }
});
test('받침이 다음 글자로 넘어간다', () => {
  const run = (jamo) => { const t = createTyper(); for (const j of jamo) t.type(j); return t.text; };
  assert.equal(run('ㄱㅏㅂㅅㅣ'), '갑시'); assert.equal(run('ㅇㅣㄹㄱㅓ'), '일거'); assert.equal(run('ㄱㅏㄴㅏ'), '가나'); assert.equal(run('ㄱㅅ'), 'ㄱㅅ'); assert.equal(run('ㅗㅏ'), 'ㅘ'); assert.equal(run('ㅏㄱ'), 'ㅏㄱ'); assert.equal(run('ㄱㅏㄸㅏ'), '가따');
});
test('지우기는 조립 중이면 자모 하나, 끝난 글자는 통째로', () => {
  const t = typed('값'); assert.ok(t.composing);
  assert.deepEqual([...Array(4)].map(() => { t.back(); return t.text; }), ['갑', '가', 'ㄱ', '']); assert.equal(t.back(), false);
  const w = typed('회의'); w.back(); assert.equal(w.text, '회으'); w.back(); w.back(); assert.equal(w.text, '회'); w.back(); assert.equal(w.text, '');
});
test('글자 수를 넘기지 않지만 조립 중인 글자에는 붙는다', () => {
  const t = createTyper({ max: 1 }); for (const j of 'ㄱㅏㄴ') assert.ok(t.type(j)); assert.equal(t.type('ㅏ'), false); assert.equal(t.text, '간'); assert.equal(t.type('ㅈ'), true); assert.equal(t.text, '갅');
  assert.equal(t.space(), false);
});
test('빈칸은 맨 앞과 이어서는 들지 않는다', () => { const t = createTyper(); assert.equal(t.space(), false); t.type('ㅏ'); assert.ok(t.space()); assert.equal(t.space(), false); assert.equal(t.text, 'ㅏ '); });
test('컴퓨터 자판의 자리를 두벌식으로 읽는다', () => {
  assert.equal(ROWS.flat().length, 26); assert.equal(jamoOf('KeyR'), 'ㄱ'); assert.equal(jamoOf('KeyR', true), 'ㄲ'); assert.equal(jamoOf('KeyK', true), 'ㅏ'); assert.equal(jamoOf('Digit1'), null);
});
