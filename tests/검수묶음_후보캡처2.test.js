'use strict';
// 검수 묶음 도구의 전후 화면 캡처: 배포 후보(11-01) 캡처의 거절 — SPA 이동과 외부 주소, 다른 탭, 후보 없는 화면, 외부 리다이렉트, 후보 밖 페이지, 주 문서 누락.
// 12-18 tests/검수묶음.test.js에서 글자 그대로 옮겼다. 캡처 판은 tests/lib/검수묶음캡처판.cjs, 나눈 까닭은 tests/lib/검수묶음판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { 넣기 } = require('./lib/검수묶음판.cjs');
const { 후보캡처시험 } = require('./lib/검수묶음캡처판.cjs');

test('화면 캡처(배포 후보, 11-01): SPA 이동은 같은 문서를 인정하고 외부 주소는 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const spa장면 = path.join(r.뿌리, 'spa-scene.mjs');
  fs.writeFileSync(spa장면, `export default async ({page,찍기,주소들})=>{await page.goto(주소들.정상);await page.evaluate(()=>history.pushState({},'', '/en/new/'));await 찍기('같은문서');}`);
  const spa = await 준비하기({ ...옵션('SPA정상'), 화면: [`정상=${서버.주소}/en/`], 장면: spa장면 });
  assert.match(글(spa.폴더, spa.목록, '후', '같은문서'), /후보 영어/);
  assert.ok(spa.목록.화면.장들.filter(x => x.판 === '후').every(x => x.문서경로 === 'en/index.html' && x.주소.endsWith('/en/new/')));
  await assert.rejects(() => 준비하기({ ...옵션('외부거절'), 화면: ['외부=https://synk.im/en/'] }), /외부 라이브 주소 불가/);
});

test('화면 캡처(배포 후보, 11-01): 다른 탭이 받은 후보로 원래 탭을 증명하지 않는다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  넣기(공개트리, { 'unmapped.html': 쪽('후보 밖 화면') });
  const 다른탭장면 = path.join(r.뿌리, 'other-tab-scene.mjs');
  fs.writeFileSync(다른탭장면, `export default async ({page,찍기,주소들})=>{await page.goto(${JSON.stringify(서버.주소+'/unmapped.html')});const other=await page.context().newPage();await other.goto(주소들.정상);await 찍기('원래탭');}`);
  await assert.rejects(() => 준비하기({ ...옵션('다른탭거절'), 화면: [`정상=${서버.주소}/en/`], 장면: 다른탭장면 }), /하나도 끼우지 못했다.*원래탭/);
});

test('화면 캡처(배포 후보, 11-01): 후보가 없는 화면 한 장도 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  넣기(공개트리, { 'unmapped.html': 쪽('후보 밖 화면') });
  await assert.rejects(() => 준비하기({ ...옵션('한장누락거절'), 화면: [`정상=${서버.주소}/en/`, `누락=${서버.주소}/unmapped.html`] }), /하나도 끼우지 못했다.*누락/);
});

test('화면 캡처(배포 후보, 11-01): 외부 주소로의 리다이렉트를 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const http = require('node:http');
  const outside = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('리다이렉트 뒤')); });
  await new Promise(resolve => outside.listen(0, '127.0.0.2', resolve));t.after(() => outside.close());
  const 외부주소 = `http://127.0.0.2:${outside.address().port}/landing`;
  assert.match(await (await fetch(외부주소)).text(), /리다이렉트 뒤/);
  const redirect = http.createServer((req, res) => {
    if (req.url === '/jump') { res.writeHead(302, { location: 외부주소 }); res.end(); }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('리다이렉트 뒤')); }
  });
  await new Promise(resolve => redirect.listen(0, '127.0.0.1', resolve));t.after(() => redirect.close());
  await assert.rejects(() => 준비하기({ ...옵션('이동거절'), 화면: [`정상=${서버.주소}/en/`, `이동=http://127.0.0.1:${redirect.address().port}/jump`] }), /외부 라이브 주소 불가/);
});

test('화면 캡처(배포 후보, 11-01): 장면이 후보 밖 페이지로 옮기면 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  넣기(공개트리, { 'unmapped.html': 쪽('후보 밖 화면') });
  const 장면 = path.join(r.뿌리, 'scene.mjs');
  fs.writeFileSync(장면, `export default async ({page,찍기,주소들})=>{await page.goto(주소들.정상);await 찍기('처음');await page.goto(${JSON.stringify(서버.주소+'/unmapped.html')});await 찍기('장면누락');}`);
  await assert.rejects(() => 준비하기({ ...옵션('장면거절'), 화면: [`정상=${서버.주소}/en/`], 장면 }), /하나도 끼우지 못했다.*장면누락/);
});

test('화면 캡처(배포 후보, 11-01): CSS가 적용돼도 주 문서 후보가 누락되면 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  // CSS 후보 하나가 적용돼도, 잘못된 주소뿌리로 주 문서 후보를 놓치면 거절한다.
  넣기(공개트리, { 'en/index.html': 쪽('낡은 본문')+'<link rel="stylesheet" href="/style.css">' });
  넣기(후보폴더, { 'style.css': 'body { color: #123; }' });
  const 메타 = JSON.parse(fs.readFileSync(path.join(후보폴더, '후보.json'), 'utf8'));
  메타.항목.push({ 경로: 'style.css', 종류: '새', sha256: crypto.createHash('sha256').update('body { color: #123; }').digest('hex'), 모드: '100644' });
  fs.writeFileSync(path.join(후보폴더, '후보.json'), JSON.stringify(메타));
  await assert.rejects(() => 준비하기({ ...옵션('주문서누락거절'), 화면: [`본문=${서버.주소}/en/`], 주소뿌리: [`${서버.주소}/en/=site/en/`] }), /후 주 문서를 끼우지 못했다/);
});
