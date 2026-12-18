'use strict';
// 검수 묶음 도구의 전후 화면 캡처: 배포 후보(11-01)를 끼운 캡처 — 후보 없음은 바탕, 앞판과 후보와 증명, 최종 검수의 후 캡처, 앞판 증명이나 앞판 파일이 없는 후보의 전.
// 12-18 tests/검수묶음.test.js에서 글자 그대로 옮겼다. 캡처 판은 tests/lib/검수묶음캡처판.cjs, 나눈 까닭은 tests/lib/검수묶음판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { 블롭, 넣기 } = require('./lib/검수묶음판.cjs');
const { 후보캡처시험 } = require('./lib/검수묶음캡처판.cjs');

const root = path.resolve(__dirname, '..');

test('화면 캡처(배포 후보, 11-01): 후보가 없으면 바탕 판을 끼운다', async t => {
  const f = await 후보캡처시험(t, false); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const 없음 = await 준비하기({ 이름: '바탕전', 폴더: path.join(r.뿌리, 'out-base'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕,
    화면: [`영어=${서버.주소}/en/`, '정적=dist/en/index.html'] });
  assert.match(글(없음.폴더, 없음.목록, '전', '영어'), /바탕 영어 줄이기 전/, '후보가 없으면 지금처럼 바뀐 파일만 바탕 판');
  assert.match(글(없음.폴더, 없음.목록, '전', '정적'), /바탕 영어 줄이기 전/);
  assert.equal(없음.목록.화면.전앞판, undefined);
  assert.match(fs.readFileSync(path.join(없음.폴더, 'fable.md'), 'utf8'), /전 = 바탕 판, 후 = 지금 판/);
});

test('화면 캡처(배포 후보, 11-01): 앞판과 후보를 주소와 정적 경로에 끼우고 증명에 묶는다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const 있음 = await 준비하기({ 이름: '앞판전', 폴더: path.join(r.뿌리, 'out-cand'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 배포후보: 후보폴더, 경로: ['site', 'dist'],
    화면: [`영어=${서버.주소}/en/`, `새쪽=${서버.주소}/en/new/`, '정적=dist/en/index.html'] });
  assert.deepEqual(있음.목록.파일.map(f => f.경로), ['dist/en/index.html', 'site/content.mjs']);
  assert.match(글(있음.폴더, 있음.목록, '전', '영어'), /공개본 영어 줄인 뒤/, '주소 화면의 전 = 후보의 .앞판(지금 공개본)');
  assert.doesNotMatch(글(있음.폴더, 있음.목록, '전', '영어'), /바탕 영어|합친 가지/);
  assert.match(글(있음.폴더, 있음.목록, '후', '영어'), /후보 영어/, '후는 낡은 서버 대신 검수 후보');
  assert.match(글(있음.폴더, 있음.목록, '전', '정적'), /공개본 영어 줄인 뒤/, '저장소 경로 화면도 후보 뿌리(dist/)로 이어 공개본');
  assert.match(글(있음.폴더, 있음.목록, '후', '정적'), /후보 영어/);
  assert.match(글(있음.폴더, 있음.목록, '전', '새쪽'), /그 판에 없음/, '후보가 「새」로 적은 쪽은 공개본에 없다(404)');
  assert.match(글(있음.폴더, 있음.목록, '후', '새쪽'), /새 쪽/);
  assert.deepEqual(있음.목록.화면.전앞판, { 앞판: 2, 새: 1, 끼움: ['en/index.html', 'en/new/index.html'], 뿌리찾기: { 뿌리: 'dist/', 동률: [] } });
  assert.deepEqual(있음.목록.화면.후후보.끼움, ['en/index.html', 'en/new/index.html']);
  assert.match(있음.목록.화면.후후보.manifestSha256, /^[a-f0-9]{64}$/);
  assert.ok(!있음.목록.화면.못끼움.includes('dist/en/index.html'), '공개본으로 끼운 파일은 못 끼운 것으로 세지 않는다');
  assert.deepEqual(있음.목록.증명.후보앞판, { 위: 'abc123', 항목: Object.fromEntries(Object.entries(공개본).map(([경로, v]) => [경로, 블롭(v)])) }, '전 캡처가 쓴 앞판이 증명에 묶인 그 판이다');
  const 묶음글 = 있음.목록.묶음.map(b => fs.readFileSync(path.join(있음.폴더, b.파일), 'utf8')).join('\n');
  assert.match(묶음글, /화면 「영어」[^\n]*\(전: 같은 주소에 배포 후보의 파일은 지금 공개본\(\.앞판\), 그 밖의 바뀐 파일은 바탕 판\)/);
  assert.match(fs.readFileSync(path.join(있음.폴더, 'fable.md'), 'utf8'), /전 = 지금 공개본\(배포 후보의 \.앞판 2개를 끼움/);
});

for (const 이름 of ['영어', '새쪽', '정적']) test(`화면 캡처(배포 후보, 11-01): 최종 검수의 ${이름} 후 캡처도 후보 뿌리를 찾는다`, async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const 있음 = await 준비하기({ 이름: '앞판전', 폴더: path.join(r.뿌리, 'out-cand'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 배포후보: 후보폴더, 경로: ['site', 'dist'],
    화면: [{ 영어: `영어=${서버.주소}/en/`, 새쪽: `새쪽=${서버.주소}/en/new/`, 정적: '정적=dist/en/index.html' }[이름]] });
  // 최종 검수는 「후」만 다시 찍는다. 정적 경로도 후보 뿌리를 계속 찾아야 한다.
  await api.페이블하기(있음.폴더, { 시험: false });
  const 최종 = JSON.parse(fs.readFileSync(path.join(있음.폴더, '페이블자료.json'), 'utf8'));
  const 캡처 = 최종.화면 || 최종.자료?.화면;
  assert.ok(캡처, '최종 캡처 자료');
  const 후장들 = 캡처.장들.filter(x => x.판 === '후');
  assert.deepEqual(후장들.map(x => `${x.기기}/${x.이름}`).sort(), [`1440/${이름}`, `390/${이름}`].sort());
  assert.ok(후장들.every(x => x.후보끼움.length > 0));
});

test('화면 캡처(배포 후보, 11-01): 앞판 증명이 없는 후보의 전은 지정한 바탕이다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const { 후보읽기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 있음 = { 목록: { 설정: api.설정만들기(옵션('화면계약')), 파일: [{ 경로: 'dist/en/index.html' }, { 경로: 'site/content.mjs' }], 증명: { 배포후보: 후보읽기(후보폴더) } } };
  // 앞판 증명이 없으면, 공개본에 없는 새 후보라도 전은 지정 바탕이다.
  const 사용자폴더 = path.join(r.뿌리, 'out-custom');
  const 사용자화면 = await api.화면찍기({ ...있음.목록.설정, 파일경로들: 있음.목록.파일.map(x => x.경로), 화면: [{ 이름: '새쪽', 전: { 종류: '경로', 값: 'dist/en/new/index.html' }, 후: { 종류: '경로', 값: 'dist/en/new/index.html' } }] }, 사용자폴더,
    { 후보: 있음.목록.증명.배포후보, 후보앞판: { 판: new Map(), 증명: null } });
  assert.equal(사용자화면.전앞판, undefined);
  assert.match(글(사용자폴더, { 화면: 사용자화면 }, '전', '새쪽'), /바탕에만 있는 새 쪽/);
  assert.match(글(사용자폴더, { 화면: 사용자화면 }, '후', '새쪽'), /후보 새 쪽 전용/);
  assert.doesNotMatch(글(사용자폴더, { 화면: 사용자화면 }, '후', '새쪽'), /바탕에만/);
});

test('화면 캡처(배포 후보, 11-01): 앞판 파일이 없는 새 후보의 전은 404다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const { 후보읽기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 있음 = { 목록: { 설정: api.설정만들기(옵션('화면계약')), 파일: [{ 경로: 'dist/en/index.html' }, { 경로: 'site/content.mjs' }], 증명: { 배포후보: 후보읽기(후보폴더) } } };
  // 새 파일만 있어 .앞판 증명이 없는 일반 후보도 전은 404다.
  const 새폴더 = path.join(r.뿌리, 'new-only-candidate');
  넣기(새폴더, { 'en/new/index.html': 후보['en/new/index.html'] });
  const 새후보 = { ...있음.목록.증명.배포후보, 항목: 있음.목록.증명.배포후보.항목.filter(x => x.경로 === 'en/new/index.html') };
  const 새출력 = path.join(r.뿌리, 'out-new-only');
  const 새화면 = await api.화면찍기({ ...있음.목록.설정, 배포후보: 새폴더, 파일경로들: 있음.목록.파일.map(x => x.경로), 화면: [{ 이름: '새쪽', 전: { 종류: '경로', 값: 'dist/en/new/index.html' }, 후: { 종류: '경로', 값: 'dist/en/new/index.html' } }] }, 새출력,
    { 후보: 새후보, 후보앞판: { 판: new Map(), 증명: null }, 앞판씀: true });
  assert.match(글(새출력, { 화면: 새화면 }, '전', '새쪽'), /그 판에 없음/);
  assert.match(글(새출력, { 화면: 새화면 }, '후', '새쪽'), /후보 새 쪽 전용/);
});
