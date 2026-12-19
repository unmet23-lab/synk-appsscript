// 3화 냉장고 쪽지와 4화 방문 앞 쪽지의 손글씨 서체(fridge-pen.woff2)에 강의의 쪽지 글자가 다 들었는지 본다. 빠진 글자는 다른 글꼴로 그려져 한 쪽지 안에서 글씨가 섞인다.
// 쪽지 글을 고쳐 이 시험이 깨지면 node experiences/drama/pilot/story/qa/서체굽기.mjs로 다시 굽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fridgeChars, PEN_LESSONS } from './qa/fridge-pen-chars.mjs';

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

test('쪽지의 글자는 모두 손글씨 서체에 들어 있다', () => {
  const inFont = new Set(read('fridge-pen.chars.txt').replace(/\r?\n$/, ''));
  for (const name of PEN_LESSONS) {
    const used = fridgeChars(JSON.parse(read(`../${name}`)));
    assert.ok(used.length > 20, `${name}에서 쪽지의 글을 찾지 못했다`);
    assert.deepEqual([...new Set(used)].filter((c) => !inFont.has(c)), [], name);
  }
});

test('쪽지 화면이 있는 강의는 빠짐없이 서체 명단에 있다', () => {
  const found = fs.readdirSync(new URL('../', import.meta.url)).filter((name) => /^world-lesson-.*\.json$/.test(name) && /"view":\s*"fridge"/.test(read(`../${name}`)));
  assert.deepEqual(found.sort(), [...PEN_LESSONS].sort());
});

test('손글씨 서체는 냉장고 쪽지에만 쓰고 라이선스 글이 곁에 있다', () => {
  const css = read('story.css');
  assert.match(css, /@font-face\s*\{[^}]*'Fridge Pen'[^}]*url\('fridge-pen\.woff2'\)/);
  for (const rule of css.match(/[^{}]+\{[^}]*'Fridge Pen'[^}]*\}/g).filter((r) => !r.includes('@font-face'))) assert.match(rule, /\.fridge\b|\[data-view="fridge"\]/, rule);
  assert.match(read('fridge-pen-OFL.txt'), /SIL Open Font License/);
  assert.ok(fs.statSync(new URL('fridge-pen.woff2', import.meta.url)).size < 40_000);
});
