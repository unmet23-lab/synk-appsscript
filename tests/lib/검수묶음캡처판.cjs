'use strict';
/* 검수 묶음 도구의 전후 화면 캡처 시험 판이다. tests/검수묶음_화면캡처 · _후보캡처1 · _후보캡처2 · _접두후보 · _후보형식.test.js가 함께
 * 쓴다(12-18 tests/검수묶음.test.js에서 옮김, 나눈 까닭은 tests/lib/검수묶음판.cjs 머리). 임시 사이트 저장소, 배포 후보와 이 PC 정적 서버,
 * 접두 주소 서버를 만든다. 브라우저를 띄울 수 있나는 파일마다 한 번만 본다. 이 PC에서 Chrome을 띄웠다 닫는 데 3~5초가 들어(닫을 때 임시
 * 프로필 정리가 길다) 시험마다 보면 31건에 2분 가까이 더 든다. 띄울 수 없으면(playwright · Chrome 없음) 시험마다 건너뛴다.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { 임시저장소, 블롭, 넣기 } = require('./검수묶음판.cjs');

const root = path.resolve(__dirname, '..', '..');
const tool = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'tools', '검수묶음.mjs')));

// 한 번 띄워 보고 닫는다. 띄웠으면 그 뒤 시험은 다시 띄워 보지 않는다 — 다음 시험의 찍기가 못 띄우면 건너뜀 대신 깨진다.
let 브라우저확인 = null;
function 브라우저있나() {
  브라우저확인 ??= (async () => {
    let browser;
    try {
      const { chromium } = require('playwright');
      browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
    } catch { /* 없으면 건너뜀 */ }
    if (!browser) return false;
    await browser.close();
    return true;
  })();
  return 브라우저확인;
}

async function 화면캡처시험(t) {
  if (!await 브라우저있나()) { t.skip('브라우저를 띄울 수 없다(playwright·Chrome 없음)'); return null; }
  const { 준비하기, 페이블하기 } = await tool();
  const 쪽 = (글, 꾸밈 = 'style.css') => `<!doctype html><html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><title>시험</title><link rel="stylesheet" href="./${꾸밈}"><main><h1>SYNK</h1><p id="p">${글}</p></main><script src="./app.js"></script></html>`;
  const r = 임시저장소(t, { 'site/index.html': 쪽('옛 글'), 'site/style.css': 'main{font:20px sans-serif;padding:30px;margin:0 auto;max-width:900px}', 'site/app.js': 'document.title = "시험";\n' });
  // 꾸밈 파일 이름을 바꾼다(git mv) — 「전」의 바탕 HTML이 옛 이름을 부르면 그 판 바이트를 내줘야 한다(아르곤 A2)
  r.g('mv', 'site/style.css', 'site/look.css');
  r.쓰기('site/look.css', 'main{font:20px sans-serif;padding:30px;margin:0 auto;max-width:900px;background:#fde}');
  r.쓰기('site/index.html', 쪽('새 글 — 길게 바꾼 글', 'look.css'));
  r.쓰기('site/app.js', 'console.error("새로 생긴 오류");\n');
  return { r, 준비하기, 페이블하기 };
}

// 각 회귀는 독립 후보와 서버를 쓴다. 한 시험에 캡처를 누적해 CI의 120초 제한을 넘기지 않는다.
async function 후보캡처시험(t, 후보만들기 = true) {
  if (!await 브라우저있나()) return t.skip('브라우저를 띄울 수 없다(playwright·Chrome 없음)');
  const { 준비하기 } = await tool();
  const { 정적서버 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  const 쪽 = 글 => `<!doctype html><html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><title>시험</title><main><p id="p">${글}</p></main></html>`;
  // 10-31 home-slim-20261031-c 꼴: 바탕 커밋의 dist는 공개본보다 낡았고, 합친 다른 가지가 dist/en/index.html을 바꿔 바탕과 작업본이 다르다
  const r = 임시저장소(t, { 'dist/index.html': 쪽('바탕 홈'), 'dist/en/index.html': 쪽('바탕 영어 줄이기 전'), 'dist/en/new/index.html': 쪽('바탕에만 있는 새 쪽'), 'site/content.mjs': "export const 홈 = '옛';\n" });
  r.쓰기('site/content.mjs', "export const 홈 = '새';\n");
  r.쓰기('dist/en/index.html', 쪽('합친 가지의 영어'));
  const 후보 = { 'index.html': 쪽('후보 홈'), 'en/index.html': 쪽('후보 영어'), 'en/new/index.html': 쪽('후보 새 쪽 전용') };
  const 공개본 = { 'index.html': 쪽('공개본 홈'), 'en/index.html': 쪽('공개본 영어 줄인 뒤') };
  // 후 = 공개 트리(지금 공개본 + 후보)를 내주는 이 PC 서버 — 전도 같은 주소다(바꿔 끼우는 것은 도구)
  const 공개트리 = path.join(r.뿌리, 'pub');
  넣기(공개트리, 공개본); // 서버가 낡은 판이어도 후 캡처는 후보 바이트여야 한다.
  const 서버 = await 정적서버(공개트리);
  t.after(() => 서버.닫기());
  const 글 = (폴더, 목록, 판, 이름) => fs.readFileSync(path.join(폴더, 목록.화면.장들.find(x => x.판 === 판 && x.기기 === '1440' && x.이름 === 이름).그림.replace(/\.png$/, '.txt')), 'utf8');
  // 공개 도구(--후보폴더)가 쓴 꼴: 후보 바이트 · .앞판(그 공개 커밋의 blob) · 후보.json. 원고 안의 무시 안 된 qa/에 둔다 —
  // 후보 자신(과 그 .앞판)이 모든 공개 경로를 품어도 후보 뿌리로 뽑히면 안 된다(GPT GA1). 검수 범위는 --경로로 원고만.
  const 후보폴더 = path.join(r.저장소, 'qa', 'pub-cand');
  if (후보만들기) {
    넣기(후보폴더, 후보); 넣기(path.join(후보폴더, '.앞판'), 공개본);
    fs.writeFileSync(path.join(후보폴더, '후보.json'), JSON.stringify({ 판: 1, 종류: 'synk.im', 위: 'abc123', 계획: '0abf52b987c8',
      항목: Object.entries(후보).map(([경로, v]) => ({ 경로, 종류: 공개본[경로] ? '바꿈' : '새', sha256: crypto.createHash('sha256').update(v).digest('hex'), 모드: '100644' })),
      앞판: Object.fromEntries(Object.entries(공개본).map(([경로, v]) => [경로, 블롭(v)])) }));
  }
  const 옵션 = 이름 => ({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 배포후보: 후보폴더, 경로: ['site', 'dist'] });
  const api = await tool();
  return { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 };
}

async function 접두후보캡처시험(t) {
  const f = await 후보캡처시험(t); if (!f) return null;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const http = require('node:http');
  // CSS 후보 하나가 적용돼도, 잘못된 주소뿌리로 주 문서 후보를 놓치면 거절한다.
  넣기(공개트리, { 'en/index.html': 쪽('낡은 본문')+'<link rel="stylesheet" href="/style.css">' });
  넣기(후보폴더, { 'style.css': 'body { color: #123; }' });
  const 메타 = JSON.parse(fs.readFileSync(path.join(후보폴더, '후보.json'), 'utf8'));
  메타.항목.push({ 경로: 'style.css', 종류: '새', sha256: crypto.createHash('sha256').update('body { color: #123; }').digest('hex'), 모드: '100644' });
  fs.writeFileSync(path.join(후보폴더, '후보.json'), JSON.stringify(메타));
  const prefix = http.createServer((req, res) => {
    if (req.url === '/jump') { res.writeHead(302, { location: '/preview/en/index.html' }); res.end(); }
    else if (req.url === '/report.csv') { res.writeHead(200, { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="report.csv"' }); res.end('test,value\n1,2'); }
    else if (req.url.startsWith('/callback?')) { res.writeHead(400); res.end('bad request'); }
    else if (req.url.startsWith('/network?')) { req.socket.destroy(); }
    else if (req.url === '/style-redirect') { res.writeHead(302, { location: '/preview/style.css' }); res.end(); }
    else if (req.url === '/preview/style.css') { res.writeHead(200, { 'content-type': 'text/css' }); res.end('body { color: blue; }'); }
    else if (req.url.startsWith('/plain')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('후보 없는 문서')); }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('리다이렉트의 낡은 본문')+'<link rel="stylesheet" href="/preview/style.css"><iframe src="/preview/en/index.html"></iframe>'); }
  });
  await new Promise(resolve => prefix.listen(0, '127.0.0.1', resolve));t.after(() => prefix.close());
  const prefix주소 = `http://127.0.0.1:${prefix.address().port}`;
  const 추가장면 = (이름, 내용) => { const f = path.join(r.뿌리, 이름+'.mjs'); fs.writeFileSync(f, 내용); return f; };
  const 접두옵션 = 이름 => ({ ...옵션(이름), 화면: [`본문=${prefix주소}/preview/en/index.html`], 주소뿌리: [`${prefix주소}/preview/=dist/`] });
  return { ...f, prefix주소, 접두옵션, 추가장면 };
}

module.exports = { 화면캡처시험, 후보캡처시험, 접두후보캡처시험 };
