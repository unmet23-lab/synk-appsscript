'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ocrFolder } = require('../tools/lib/글자인식.js');

const word = { t: '한글', x: 4, y: 2, w: 3, h: 5 };
const line = { text: '한글', words: [word] };
const image = { name: '표지.png', width: 100, height: 80, lines: [line] };

test('OCR 두 실행이 한 기한을 나눠 쓰고 PowerShell은 남은 시간만 받는다', () => {
  let time = 100;
  const seen = [];
  const result = ocrFolder('.', { timeout: 1000, maxBuffer: 2048 }, {
    now: () => time,
    native(command, input, options) {
      seen.push(options);
      time += 810;
      throw new Error('native failed');
    },
    legacy(dir, lang, options) {
      seen.push(options);
      return [image];
    },
  });
  assert.deepStrictEqual(seen, [{ timeout: 1000, maxBuffer: 2048 }, { timeout: 190, maxBuffer: 2048 }]);
  assert.deepStrictEqual(result, [image]);
});

test('기한을 다 썼으면 무제한 PowerShell을 시작하지 않고 시간 초과를 낸다', () => {
  for (const output of [[image], [null]]) {
    let time = 0;
    let fallback = false;
    assert.throws(() => ocrFolder('.', { timeout: 100 }, {
      now: () => time,
      native() { time = 100; return output; },
      legacy() { fallback = true; },
    }), { code: 'ETIMEDOUT' });
    assert.equal(fallback, false);
  }
});

test('명시적으로 시간 제한을 끄면 두 실행 모두 제한이 없다', () => {
  let time = 0;
  const result = ocrFolder('.', { timeout: 0 }, {
    now: () => time,
    native(command, input, options) { assert.equal(options.timeout, 0); time += 1000000; return null; },
    legacy(dir, lang, options) { assert.equal(options.timeout, 0); return []; },
  });
  assert.deepStrictEqual(result, []);
});

test('그림 · 줄 · 단어 · 좌표가 잘못된 응답은 기존 OCR로 다시 읽는다', () => {
  const invalid = [
    null, {}, [null], [1], [{ ...image, name: 5 }], [{ ...image, width: 0 }], [{ ...image, height: '80' }],
    [{ ...image, lines: null }], [{ ...image, lines: [null] }], [{ ...image, lines: [{ ...line, text: null }] }],
    [{ ...image, lines: [{ ...line, words: {} }] }],
  ];
  for (const badWord of [null, {}, { ...word, t: 5 }, { ...word, x: 1.2 }, { ...word, y: -1 }, { ...word, w: NaN }, { ...word, h: '5' }]) {
    invalid.push([{ ...image, lines: [{ ...line, words: [badWord] }] }]);
  }
  for (const value of invalid) {
    assert.deepStrictEqual(ocrFolder('.', {}, { native: () => value, legacy: () => [image] }), [image]);
  }
  for (const value of [[], [image], [{ ...image, lines: [] }], [{ ...image, lines: [{ text: '', words: [] }] }]]) {
    assert.deepStrictEqual(ocrFolder('.', {}, { native: () => value, legacy: () => assert.fail('unexpected fallback') }), value);
  }
});
