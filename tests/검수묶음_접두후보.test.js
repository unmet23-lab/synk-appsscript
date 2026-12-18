'use strict';
// 검수 묶음 도구의 전후 화면 캡처: 배포 후보(11-01) 캡처를 접두 주소 서버로 — 낡은 주 문서 리다이렉트, 다운로드 뒤 CSS, 인증 쿼리, 후보 CSS 인정과 거절, 캡처 중 이동.
// 12-18 tests/검수묶음.test.js에서 글자 그대로 옮겼다. 캡처 판은 tests/lib/검수묶음캡처판.cjs, 나눈 까닭은 tests/lib/검수묶음판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { 접두후보캡처시험 } = require('./lib/검수묶음캡처판.cjs');

test('화면 캡처(배포 후보, 11-01): 리다이렉트가 낡은 주 문서를 반환하면 거절한다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  await assert.rejects(() => 준비하기({ ...옵션('접두주소이동거절'), 화면: [`본문=${prefix주소}/jump`], 주소뿌리: [`${prefix주소}/preview/=dist/`] }), /후 주 문서를 끼우지 못했다/);
});

test('화면 캡처(배포 후보, 11-01): 다운로드 뒤에 받은 CSS로 낡은 주 문서를 증명하지 않는다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const 다운로드장면 = 추가장면('download-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/jump')});if(판==='후'){await Promise.all([page.waitForEvent('download'),page.evaluate(()=>{const a=document.createElement('a');a.href='/report.csv';document.body.append(a);a.click();})]);await page.addStyleTag({url:'/preview/style.css'});}await 찍기('다운로드뒤');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('다운로드거절'), 장면: 다운로드장면 }), /후 주 문서를 끼우지 못했다/);
});

test('화면 캡처(배포 후보, 11-01): 인증 쿼리는 오류와 캡처 묶음에 남기지 않는다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  // 인증값은 장면에서만 만들고 주소에서 지운다. 응답·실패 오류와 모든 캡처/묶음 기록에도 다시 나타나면 안 된다.
  const 비밀 = 'SYNTHETIC_AUTH_SECRET_ONLY_FOR_TEST';
  const 비밀장면 = 추가장면('secret-scene', `export default async ({page,찍기,주소들,판})=>{await page.goto(주소들.본문+'?code=${비밀}');await page.evaluate(()=>history.replaceState({},'', '/clean'));if(판==='후')await page.evaluate(async()=>{await fetch('/callback?code=${비밀}');await fetch('/network?token=${비밀}').catch(()=>{});console.error('/callback?code=${비밀}');});await 찍기('인증뒤');}`);
  const 비밀결과 = await 준비하기({ ...접두옵션('비밀없음'), 장면: 비밀장면 });
  assert.equal(비밀결과.목록.화면.장들.filter(x => x.판 === '후').length, 2);
  assert.ok(비밀결과.목록.화면.장들.filter(x => x.판 === '후').every(x => x.문서경로 === 'en/index.html' && x.오류.some(s => s.includes('HTTP 400')) && x.오류.some(s => s.includes('요청 실패'))));
  const 글파일확인 = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) 글파일확인(f); else if (/\.(?:json|md|txt|patch|tap)$/.test(e.name)) assert.ok(!fs.readFileSync(f, 'utf8').includes(비밀), `비밀 문자열이 남은 파일: ${e.name}`); } };
  글파일확인(비밀결과.폴더);
});

test('화면 캡처(배포 후보, 11-01): 현재 문서의 후보 CSS를 인정한다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const CSS장면 = 추가장면('css-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/plain-a')});if(판==='후')await page.addStyleTag({url:'/preview/style.css'});await 찍기('CSS후보');}`);
  const CSS결과 = await 준비하기({ ...접두옵션('CSS정상'), 장면: CSS장면 });
  assert.ok(CSS결과.목록.화면.장들.filter(x => x.판 === '후').every(x => x.후보끼움.includes('style.css')));
});

test('화면 캡처(배포 후보, 11-01): 리다이렉트로 받은 서버 CSS를 후보로 인정하지 않는다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const CSS이동 = 추가장면('css-redirect-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/plain-a')});if(판==='후')await page.addStyleTag({url:'/style-redirect'});await 찍기('CSS서버');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('CSS서버거절'), 장면: CSS이동 }), /하나도 끼우지 못했다.*CSS서버/);
});

test('화면 캡처(배포 후보, 11-01): 이전 문서의 후보 CSS는 다음 문서 증거에서 뺀다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const CSS다음 = 추가장면('css-next-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/plain-a')});if(판==='후')await page.addStyleTag({url:'/preview/style.css'});await page.goto(${JSON.stringify(prefix주소+'/plain-b')});await 찍기('다음문서');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('이전CSS거절'), 장면: CSS다음 }), /하나도 끼우지 못했다.*다음문서/);
});

test('화면 캡처(배포 후보, 11-01): 캡처 중 주 문서가 바뀌면 거절한다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const 캡처이동 = 추가장면('capture-navigation-scene', `export default async ({page,찍기,주소들,판})=>{await page.goto(주소들.본문);if(판==='후')await page.evaluate(()=>{const old=scrollTo;let moved=false;window.scrollTo=(...a)=>{old(...a);if(!moved){moved=true;location.href='/plain-b';}}});await 찍기('도중이동');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('캡처도중이동거절'), 장면: 캡처이동 }), /후 화면 캡처가 끝나지 않았다/);
});
