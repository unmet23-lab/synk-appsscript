'use strict';
// 검수 묶음 도구의 전후 화면 캡처: 「전」은 바뀐 파일만 바탕 판으로 끼우기, 고친 뒤 후만 다시 찍기, 장면의 404와 같은 이름 장면, 긴 쪽을 나눠 찍어 잇기.
// 12-18 tests/검수묶음.test.js에서 글자 그대로 옮겼다. 캡처 판은 tests/lib/검수묶음캡처판.cjs, 나눈 까닭은 tests/lib/검수묶음판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { 화면캡처시험 } = require('./lib/검수묶음캡처판.cjs');

const root = path.resolve(__dirname, '..');

test('화면 캡처: 「전」은 바뀐 파일만 바탕 판으로 끼우고, 두 폭의 그림 차이·보이는 글 차이·새 콘솔 오류를 묶음에 싣는다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기 } = fixture;
  const { 폴더, 목록 } = await 준비하기({ 이름: '화면시험', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'] });
  const 장 = (판, 기기) => 목록.화면.장들.find(x => x.판 === 판 && x.기기 === 기기 && x.이름 === '홈');
  for (const 판 of ['전', '후']) for (const 기기 of ['1440', '390']) assert.ok(fs.existsSync(path.join(폴더, 장(판, 기기).그림)), `${판} ${기기} 그림`);
  assert.match(fs.readFileSync(path.join(폴더, 장('전', '1440').그림.replace(/\.png$/, '.txt')), 'utf8'), /옛 글/, '전은 바탕 판 HTML');
  assert.ok(장('후', '1440').오류.some(e => /새로 생긴 오류/.test(e)), '후는 지금 판 JS');
  assert.deepEqual(장('전', '1440').오류, [], '전은 바뀐 JS와 이름이 바뀐 옛 CSS까지 바탕 판으로 끼운다(404 없음)');
  assert.ok(목록.화면.차이들.every(x => !x.같음 && fs.existsSync(path.join(폴더, x.그림))));
  assert.deepEqual(목록.화면.못끼움, []);
  const 묶음글 = 목록.묶음.map(b => fs.readFileSync(path.join(폴더, b.파일), 'utf8')).join('\n');
  assert.match(묶음글, /화면 「홈」/);
  assert.match(묶음글, /새 오류: 콘솔 새로 생긴 오류/);
  assert.match(묶음글, /-.*옛 글[\s\S]*\+.*새 글/);
  assert.match(fs.readFileSync(path.join(폴더, 'fable.md'), 'utf8'), /\| 홈 \| 1440 \| `캡처\/전\/1440\/홈\.png` \| `캡처\/후\/1440\/홈\.png` \|/);
});

test('화면 캡처: Fable 앞에서는 고친 후만 다시 찍고 준비 때의 전을 보존한다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기, 페이블하기 } = fixture;
  const { 폴더 } = await 준비하기({ 이름: '화면시험', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'] });
  // 고친 뒤(Fable 앞): 후만 다시 찍어 준비 때의 전과 견준다
  r.쓰기('site/app.js', 'document.title = "고침";\n');
  await 페이블하기(폴더, { 시험: false });
  const 페 = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'), 'utf8'));
  assert.ok(!페.화면.장들.find(x => x.판 === '후' && x.기기 === '1440').오류.length, '고친 뒤 후 그림에는 오류가 없다');
  assert.ok(페.화면.장들.some(x => x.판 === '전' && x.그림.startsWith('캡처/전/')), '전은 준비 때 그림');
});

test('화면 캡처: 장면이 연 첫 문서의 404도 오류로 센다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기 } = fixture;
  const 장면 = path.join(r.뿌리, '장면.mjs');
  fs.writeFileSync(장면, "export default async ({ page, 찍기, 주소들 }) => {\n  await page.goto(주소들['홈'].replace('index.html', 'missing.html'));\n  await 찍기('없음');\n  await page.goto(주소들['홈']);\n  await 찍기('첫');\n};\n");
  const 둘 = await 준비하기({ 이름: '장면시험', 폴더: path.join(r.뿌리, 'out2'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'], 장면 });
  assert.deepEqual(둘.목록.화면.화면들.map(x => x.이름), ['없음', '첫']);
  assert.match(둘.목록.화면.화면들[1].주소.후, /site\/index\.html$/, '404 뒤의 정상 장면은 자기 문서 주소를 보존한다');
  assert.ok(둘.목록.화면.장들.find(x => x.이름 === '없음' && x.판 === '후').오류.some(e => /^HTTP 404 /.test(e)), '장면이 연 첫 문서의 404도 센다(Fable F5)');
});

test('화면 캡처: 같은 이름의 장면 둘을 구분하고 바뀐 글을 묶음에 싣는다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기 } = fixture;
  r.쓰기('site/app.js', 'document.title = "고침";\n');
  // --장면: 장면이 찍은 이름(같은 이름 두 번이면 -2)이 화면 목록·묶음 항목이 된다(아르곤 A1)
  const 장면 = path.join(r.뿌리, '장면.mjs');
  fs.writeFileSync(장면, "export default async ({ page, 찍기, 주소들 }) => {\n  await page.goto(주소들['홈']);\n  await 찍기('첫');\n  await page.evaluate(() => { document.querySelector('#p').textContent = '눌러서 바뀐 글'; });\n  await 찍기('첫');\n};\n");
  const 둘 = await 준비하기({ 이름: '장면시험', 폴더: path.join(r.뿌리, 'out2'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'], 장면 });
  assert.deepEqual(둘.목록.화면.화면들.map(x => x.이름), ['첫', '첫-2']);
  assert.match(둘.목록.화면.화면들[0].주소.후, /site\/index\.html$/);
  const 둘글 = 둘.목록.묶음.map(b => fs.readFileSync(path.join(둘.폴더, b.파일), 'utf8')).join('\n');
  assert.match(둘글, /화면 「첫」/);
  assert.match(둘글, /화면 「첫-2」[\s\S]*눌러서 바뀐 글/);
});

test('긴 쪽 캡처: 배율 2로 그림이 16,384화소를 넘는 쪽은 나눠 찍어 바닥글까지 잇고, 짧은 전과 같은 배율로 견준다', async t => {
  let browser;
  try {
    const { chromium } = require('playwright');
    browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  } catch { /* 아래에서 건너뜀 */ }
  if (!browser) return t.skip('브라우저를 띄울 수 없다(playwright·Chrome 없음)');
  await browser.close();
  const 캡 = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-tall-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  // 머리(파랑 200) + 100px 줄들(줄마다 다른 색, 글은 왼쪽 100px 밖) + 바닥글(빨강 300). 전 25줄 = CSS 3,000 · 후 90줄 = CSS 9,500(×2 = 19,000화소)
  const 줄색 = i => [0, i * 2 % 256, i % 2 ? 0 : 128];
  const 쪽 = 줄수 => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>긴 쪽</title>
<style>body{margin:0;font:16px sans-serif}header{height:200px;background:#00f}.r{height:100px;padding-left:100px;box-sizing:border-box;color:#fff}footer{height:300px;background:#f00}</style>
<header></header>${Array.from({ length: 줄수 }, (_, i) => `<div class="r" style="background:rgb(${줄색(i)})">줄 ${i}</div>`).join('')}<footer></footer></html>`;
  const 사이트 = path.join(뿌리, 'site');
  fs.mkdirSync(사이트);
  fs.writeFileSync(path.join(사이트, '전.html'), 쪽(25));
  fs.writeFileSync(path.join(사이트, '후.html'), 쪽(90));
  const 서버 = await 캡.정적서버(사이트);
  let r;
  try {
    r = await 캡.찍기({ 화면들: [{ 이름: '긴', 주소: { 전: `${서버.주소}/전.html`, 후: `${서버.주소}/후.html` } }], 판들: [{ 이름: '전', 덧: null }, { 이름: '후', 덧: null }], 폴더: path.join(뿌리, '캡처') });
  } finally { await 서버.닫기(); }
  assert.deepEqual(r.못연, []);
  const 장 = (판, 기기) => r.장들.find(x => x.판 === 판 && x.기기 === 기기);
  const 그림 = x => 캡.png풀기(fs.readFileSync(x.그림));
  const 색 = (p, x, y) => { const 점 = p.색 === 6 ? 4 : 3, i = (y * p.폭 + x) * 점; return [...p.화소.subarray(i, i + 3)]; };
  const 후 = 그림(장('후', '390'));
  assert.equal(장('후', '390').높이, 9500);
  assert.equal(장('후', '390').조각, 2, '9,500 × 2는 한 장 한계를 넘어 두 조각으로 찍는다');
  assert.deepEqual([후.폭, 후.높이], [780, 19000], '기기 배율(2) 그대로 CSS 높이 전체');
  assert.deepEqual(색(후, 10, 후.높이 - 5), [255, 0, 0], '맨 아래는 바닥글');
  assert.deepEqual(색(후, 10, 16450), 줄색(80), '16,384화소 아래도 제 줄(CSS 8,225px = 80번 줄) — 페이지 머리가 다시 찍히지 않는다');
  assert.deepEqual(색(후, 10, 5), [0, 0, 255], '맨 위는 머리');
  const 전 = 그림(장('전', '390'));
  assert.ok(!장('전', '390').조각, '한 장에 들어가는 쪽은 그대로 한 번에 찍는다');
  assert.deepEqual([전.폭, 전.높이], [780, 6000]);
  const 큰 = 그림(장('후', '1440'));
  assert.deepEqual([큰.폭, 큰.높이, 장('후', '1440').조각], [1440, 9500, undefined], '배율 1은 9,500px도 한 장');
  // 짧은 전(한 장)과 긴 후(이은 그림)를 같은 배율로 견준다 — 처음 달라지는 곳은 전의 바닥글 자리(CSS 2,700px)
  const 차 = r.차이들.find(x => x.기기 === '390');
  assert.equal(차.같음, false);
  assert.equal(차.위, 2700);
  assert.equal(캡.png풀기(fs.readFileSync(차.그림)).폭, 780);
  // 풀었다 다시 묶어도 화소가 같다 — Chromium이 묶은 그림을 odiff(따로 푸는 쪽)로 견준다
  const { compare } = require('odiff-bin');
  const 다시 = path.join(뿌리, '다시.png');
  fs.writeFileSync(다시, 캡.그림잇기([fs.readFileSync(장('후', '1440').그림)]));
  assert.equal((await compare(장('후', '1440').그림, 다시, path.join(뿌리, '다시-차이.png'), { threshold: 0 })).match, true);
});
