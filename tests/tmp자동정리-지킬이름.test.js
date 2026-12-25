'use strict';
// 지킬 이름 설정(tools/tmp지킬이름.json) — 문서가 줄거나 옮겨져도 여기 적힌 임시 폴더는 자동 정리가 남긴다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 자동 = require('../tools/tmp자동정리.js');
const { 트랙들 } = require('../tools/lib/트랙파일.js');

const 설정파일 = path.join(__dirname, '..', 'tools', 'tmp지킬이름.json');
const 설정 = JSON.parse(fs.readFileSync(설정파일, 'utf8'));
const 늘 = 설정['늘 쓰는 폴더'], 끝나면 = 설정['일이 끝나면 뺄 폴더'];
const 열쇠들 = [...Object.keys(늘), ...Object.keys(끝나면)];
const 폴더이름 = (열쇠) => 열쇠.slice('.tmp/'.length).replace(/\*/g, '20261225');

test('적힌 폴더는 하나도 빠짐없이 지켜지고, 적히지 않은 폴더는 지켜지지 않는다', () => {
  for (const [열쇠, 까닭] of [...Object.entries(늘), ...Object.entries(끝나면)]) {
    assert.match(열쇠, /^\.tmp\/[^/]+(?:\/[^/]+)?$/, 열쇠);
    assert.ok(까닭.trim(), `${열쇠}에 까닭이 없다`);
  }
  assert.equal(new Set(열쇠들).size, 열쇠들.length, '두 묶음에 같은 폴더가 있다');
  const 글 = fs.readFileSync(설정파일, 'utf8').toLowerCase();
  const 이름들 = new Set([...열쇠들.map(폴더이름), '남의폴더', '검수/남의묶음-20261225']);
  const { 지킬 } = 자동.지킬이름({}, 글, 이름들);
  assert.deepEqual([...이름들].filter((이름) => !지킬.has(이름)), ['남의폴더', '검수/남의묶음-20261225']);
});

test('문서에 한 줄도 없어도 설정에 적힌 폴더는 옮길 것에 오르지 않는다', (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-keep-names-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 옛날 = new Date(Date.now() - 30 * 86400000);
  const 지킬것 = ['게시장부', '.company-local-qa-20261225', '검수/그림', 폴더이름(Object.keys(끝나면).find((k) => k.startsWith('.tmp/검수/')))];
  const 남의것 = ['남의폴더', '검수/남의묶음-20261101'];
  for (const 이름 of [...지킬것, ...남의것]) {
    const 폴더 = path.join(방, '.tmp', 이름);
    fs.mkdirSync(폴더, { recursive: true });
    fs.writeFileSync(path.join(폴더, 'a.txt'), '합성 자료');
    for (const p of [path.join(폴더, 'a.txt'), 폴더]) fs.utimesSync(p, 옛날, 옛날);
  }
  const 결과 = 자동.고르기({ 임시: path.join(방, '.tmp'), 대기: path.join(방, '대기'), 먼대기: path.join(방, '먼대기'),
    문서들: [설정파일], 장부: path.join(방, '자동.jsonl'), 저장소: 방, 명령줄들: () => '' });
  assert.equal(결과.멈춤, null);
  assert.deepEqual(결과.옮길.map((c) => c.이름).sort(), 남의것.sort());
});

test('기본으로 트랙 세 장과 지킬 이름 설정을 함께 읽는다', () => {
  const 끝 = 자동.기본.문서들.map((p) => p.split(path.sep).join('/'));
  for (const 길 of [...트랙들, 'docs/_ops/관문_자동화.md', 'tools/tmp지킬이름.json']) assert.ok(끝.some((p) => p.endsWith(길)), 길);
});
