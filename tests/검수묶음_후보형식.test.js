'use strict';
// 검수 묶음 도구의 전후 화면 캡처: 배포 후보 응답의 MIME과 문자셋 — 리다이렉트로 받은 HTML 네 가지와 CSS 두 가지.
// 12-18 tests/검수묶음.test.js에서 글자 그대로 옮겼다. 캡처 판은 tests/lib/검수묶음캡처판.cjs, 나눈 까닭은 tests/lib/검수묶음판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { 넣기 } = require('./lib/검수묶음판.cjs');
const { 후보캡처시험 } = require('./lib/검수묶음캡처판.cjs');

for (const [이름, 형식, 인정] of [
  ['plain', 'text/plain; charset=utf-8', false],
  ['html', 'text/html; charset=utf-8', true],
  ['latin1', 'text/html; charset=windows-1252', false],
  ['charset없음', 'text/html', false],
]) test(`후보 응답 MIME: 리다이렉트 HTML ${이름}`, async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, r, 후보, 옵션, 글 } = f;
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/jump') { res.writeHead(302, { location: '/preview/en/index.html' }); res.end(); }
    else { res.writeHead(200, { 'content-type': 형식, 'x-content-type-options': 'nosniff' }); res.end(후보['en/index.html']); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const 주소 = `http://127.0.0.1:${server.address().port}`;
  const 실행 = () => 준비하기({ ...옵션(`MIME-${이름}`), 화면: [`본문=${주소}/jump`], 주소뿌리: [`${주소}/preview/=dist/`] });
  if (!인정) await assert.rejects(실행, /후보 파일을 하나도 끼우지 못했다/);
  else {
    const 결과 = await 실행();
    assert.equal(글(결과.폴더, 결과.목록, '후', '본문'), '후보 영어');
    assert.ok(결과.목록.화면.장들.filter(x => x.판 === '후').every(x => x.후보끼움.includes('en/index.html') && x.문서덧));
  }
});

for (const 잘못된형식 of [false, true]) test(`후보 응답 MIME: CSS ${잘못된형식 ? 'plain nosniff는 제외' : '정상 route는 적용'}`, async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, r, 후보, 후보폴더, 옵션 } = f;
  const css = 'body { color: rgb(17, 34, 51); }';
  const html = 후보['en/index.html'] + `<link rel="stylesheet" href="${잘못된형식 ? '/style-jump' : '/preview/style.css'}">`;
  넣기(후보폴더, { 'en/index.html': html, 'style.css': css });
  const manifestPath = path.join(후보폴더, '후보.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.항목.find(x => x.경로 === 'en/index.html').sha256 = crypto.createHash('sha256').update(html).digest('hex');
  manifest.항목.push({ 경로: 'style.css', 종류: '새', sha256: crypto.createHash('sha256').update(css).digest('hex'), 모드: '100644' });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/style-jump') { res.writeHead(302, { location: '/preview/style.css' }); res.end(); }
    else if (req.url === '/preview/style.css') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }); res.end(css); }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const 주소 = `http://127.0.0.1:${server.address().port}`;
  const 장면 = path.join(r.뿌리, 'mime-css-scene.mjs');
  fs.writeFileSync(장면, `export default async ({page,찍기,주소들,판})=>{await page.goto(주소들.본문);await 찍기('CSS형식');if(판==='후'){const color=await page.evaluate(()=>getComputedStyle(document.body).color);if(color!==${JSON.stringify(잘못된형식 ? 'rgb(0, 0, 0)' : 'rgb(17, 34, 51)')})throw new Error('CSS 색이 다르다: '+color);}}`);
  const 결과 = await 준비하기({ ...옵션('CSS형식'), 화면: [`본문=${주소}/preview/en/index.html`], 주소뿌리: [`${주소}/preview/=dist/`], 장면 });
  const 장들 = 결과.목록.화면.장들.filter(x => x.판 === '후');
  assert.equal(장들.length, 2);
  assert.ok(장들.every(x => x.후보끼움.includes('en/index.html') && x.문서덧));
  assert.ok(장들.every(x => x.후보끼움.includes('style.css') === !잘못된형식));
});
