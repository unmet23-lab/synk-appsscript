// 새 화면의 글: 세 언어가 짝이 맞는지, 화면이 부르는 글이 모두 있는지, 아무도 안 쓰는 글이 남지 않았는지, 화면에 안 쓰기로 한 부호가 없는지 본다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { strays } from './fonts/strays.mjs';

const HERE = import.meta.dirname, json = (rel) => JSON.parse(fs.readFileSync(path.join(HERE, rel), 'utf8'));
const PRESS = json('copy.json'), SHARED = [json('../content/copy.json'), json('../content/study-copy.json')], LANGS = ['ko', 'en', 'mn'];
const code = fs.readdirSync(HERE).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs') && f !== 'dev.mjs').map((f) => fs.readFileSync(path.join(HERE, f), 'utf8')).join('\n');
const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');

test('세 언어의 글이 같은 열쇠와 같은 빈칸을 갖는다', () => {
  const keys = Object.keys(PRESS.ko), holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((x) => x !== 's').sort().join();
  for (const lang of LANGS) assert.deepEqual(Object.keys(PRESS[lang]).filter((x) => !keys.includes(x)).concat(keys.filter((x) => !(x in PRESS[lang]))), [], lang);
  for (const key of keys) for (const lang of LANGS) { assert.ok(String(PRESS[lang][key]).trim(), `${lang} ${key}가 비었다`); assert.equal(holes(PRESS[lang][key]), holes(PRESS.ko[key]), `${lang} ${key}의 빈칸`); }
});

test('화면이 부르는 글은 세 언어에 모두 있다', () => {
  const asked = new Set([...code.matchAll(/\bT\('([a-z0-9_]+)'/g)].map((m) => m[1])); assert.ok(asked.size > 60, `부르는 글을 ${asked.size}개만 찾았다`);
  for (const key of asked) for (const lang of LANGS) assert.ok(PRESS[lang][key] ?? SHARED.map((t) => t[lang][key]).find(Boolean), `${lang} ${key}가 없다`);
});

test('새 화면의 글은 어딘가에서 모두 쓰인다', () => {
  const made = [...code.matchAll(/`([a-z]+_(?:[a-z]+_)?)\$\{/g)].map((m) => m[1]); // `k_next_${…}`처럼 지어 부르는 글
  const idle = Object.keys(PRESS.ko).filter((key) => !new RegExp(`['"\`]${key}['"\`]`).test(code) && !made.some((head) => key.startsWith(head)));
  assert.deepEqual(idle, []);
});

test('화면 글에는 줄표, 가운뎃점, 말줄임표, 느낌표, 물결을 쓰지 않는다', () => {
  for (const lang of LANGS) for (const [key, text] of Object.entries(PRESS[lang])) assert.ok(!/[—–·…!~]/.test(text), `${lang} ${key}: ${text}`);
});

test('화면 글의 글자는 모두 작은 글꼴에 들어 있다', () => {
  assert.equal(strays([PRESS, ...SHARED].map((x) => JSON.stringify(x)).join('')).join(' '), '', '먼저 묶고(press/build.mjs) 글꼴을 다시 추린다(press/fonts/make.py)');
});
test('쪽의 제목과 설명은 화면의 한국어 글과 같다', () => {
  const meta = (name) => new RegExp(`(?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1];
  assert.equal(/<title>([^<]*)<\/title>/.exec(html)[1], `${PRESS.ko.k_title} | SYNK LEVEL`); assert.equal(meta('og:title'), PRESS.ko.k_title);
  assert.equal(meta('description'), PRESS.ko.k_desc); assert.equal(meta('og:description'), PRESS.ko.k_desc);
});
