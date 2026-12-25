import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chars } from '../fonts/chars.mjs';

test('화면에 뜨는 글자가 줄인 글꼴 안에 다 있다. 빠졌으면 python -X utf8 experiences/synk-hangul/fonts/make.py', () => {
  const kept = JSON.parse(fs.readFileSync(new URL('../fonts/chars.json', import.meta.url), 'utf8')), have = new Set(Object.values(kept).join('')), none = '녿룯몯';      // 이 셋은 본디 글꼴에도 없고, 자막에 뜨는 말도 아니다
  assert.equal([...chars()].filter((ch) => !have.has(ch) && !none.includes(ch)).join(''), ''); assert.ok(kept['alley-ko'].length > 400);
});
