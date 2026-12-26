'use strict';
// 공개 도구(tools/공개.js)가 새 판이 다 나간 뒤 이번에 바뀐 쪽만 손님처럼 걸어 보는 길이다(2026-12-26). 걷기 자체는 손님 걷기 도구의 시험이 본다.
// 자리와 판의 설명은 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { 도구, 속, sha12, 글, 새공개본, 공개서버 } = require('./lib/공개판.cjs');

const 끝줄 = (칸, 새것) => `걸은 칸 ${칸}, 링크 9, 새로 나온 것 ${새것}, 풀린 것 0, 그대로인 것 0, 41초. 기록 D:\\걷기\\방\n`;
/** 가짜 걷기: 부른 인자를 적고 정한 답을 준다 */
const 걷기판 = (답) => { const 부름 = []; return { 부름, _걷기: async (인자) => { 부름.push(인자); return { 코드: 0, 글: 끝줄(2, 0), 오류: '', ...답 }; } }; };
const 빠르게 = { 기다림: 0.01, 간격: 0.05, 걷기안함: false };

test('바뀐 쪽 걷기: 새 쪽, 글이 바뀐 쪽, 바뀐 스크립트의 가까운 쪽, 판 번호만 바뀐 쪽 차례로 고르고, 내린 쪽과 쪽이 아닌 것은 고르지 않는다', async (t) => {
  const 옛 = 'a{}\n', 새 = 'a{color:blue}\n', 쪽 = (판, 글자 = '') => `<link rel="stylesheet" href="/app.css?v=${sha12(글(판))}">${글자}\n`;
  const 놀이 = (판, 글자) => 쪽(판, `<script src="g.js?v=${sha12(글(글자))}"></script>`); // 판 번호만 바뀌지만 곁의 스크립트도 바뀐 쪽
  const 공 = 새공개본(t, { 'app.css': 옛, 'index.html': 쪽(옛), 'guides/index.html': 쪽(옛, '안내'), 'blog/index.html': 쪽(옛, '글'), 'game/index.html': 놀이(옛, '1\n'), 'game/g.js': '1\n', 'old/index.html': '옛\n', 'pic.jpg': 'j' });
  const 앞 = 공.머리();
  const 하나 = 공.올림({ 'app.css': 새, 'index.html': 쪽(새), 'guides/index.html': 쪽(새, '새 안내'), 'blog/index.html': 쪽(새, '글'), 'game/index.html': 놀이(새, '2\n'), 'game/g.js': '2\n', 'pic.jpg': 'jj', 'new/a.html': '새 쪽\n', 'gone/index.html': '곧 내릴 쪽\n' }, ['old/index.html'], '내 공개');
  const 둘 = 공.올림({ 'later/index.html': '뒤 쪽\n' }, ['gone/index.html'], '뒤 공개');
  const 서버 = await 공개서버(t);
  for (const p of ['app.css', 'index.html', 'guides/index.html', 'blog/index.html', 'game/index.html', 'game/g.js', 'pic.jpg', 'new/a.html', 'later/index.html']) 서버.파일.set(p, 공.파일(p));

  const 판 = 걷기판({});
  const r = await 도구.확인(공.옵션({ ...빠르게, 커밋: 하나, 주소: 서버.주소, ...판 }));
  assert.equal(r.결과, '확인함', JSON.stringify(r.대조));
  assert.deepEqual(판.부름, [['--바뀐쪽', ...['/new/a.html', '/guides/', '/', '/game/', '/blog/'].map((p) => 서버.주소 + p)]]);
  assert.match(속.확인결과글(r), /바뀐 쪽 걷기 5개: 처음 보는 흠이 없다\n {2}걸은 칸 2/);
  // --부터를 주면 그 뒤 바뀐 쪽을 모두 걷는다
  const 넓게 = 걷기판({});
  await 도구.확인(공.옵션({ ...빠르게, 커밋: 둘, 부터: 앞, 주소: 서버.주소, ...넓게 }));
  assert.deepEqual(넓게.부름[0].slice(1).map((u) => u.slice(서버.주소.length)).sort(), ['/', '/blog/', '/game/', '/guides/', '/later/', '/new/a.html']);
});

test('바뀐 쪽 걷기: 열두 쪽까지 걷고 넘친 수를 적으며, 바이트가 아직 다르거나 --걷기안함이면 걷지 않는다', async (t) => {
  // 쪽은 그대로 두고 저마다의 스크립트만 바꾼 공개. 사이트가 하위 폴더에 있으면 걷는 주소도 그 아래다
  const 폴더들 = Array.from({ length: 15 }, (_, i) => `p${String(i).padStart(2, '0')}`), 모두 = (이름, 글자) => Object.fromEntries(폴더들.map((x) => [`${x}/${이름}`, 글자]));
  const 지도 = `<urlset>${폴더들.slice(0, 14).map((x) => `<url><loc>https://synk.im/${x}/</loc></url>`).join('')}</urlset>\n`; // 마지막 쪽은 초대받은 사람만 연다
  const 공 = 새공개본(t, { 'sitemap.xml': 지도, ...모두('index.html', '<script src="g.js"></script>\n'), ...모두('g.js', '1\n') });
  const 쪽들 = 모두('g.js', '2\n'), 커밋 = 공.올림(쪽들);
  const 서버 = await 공개서버(t), 주소 = `${서버.주소}/sub/`;
  const 아직 = 걷기판({});
  const a = await 도구.확인(공.옵션({ ...빠르게, 커밋, 주소, ...아직 }));
  assert.deepEqual([a.결과, a.걷기, 아직.부름], ['확인 덜 됨', null, []], '옛 화면을 걸으면 헛것을 본다');
  for (const [p, v] of Object.entries(쪽들)) 서버.파일.set(`sub/${p}`, 글(v));
  const 판 = 걷기판({});
  const b = await 도구.확인(공.옵션({ ...빠르게, 커밋, 주소, ...판 }));
  assert.deepEqual([판.부름[0].slice(1), b.걷기.넘친쪽], [폴더들.slice(0, 12).map((x) => `${주소}${x}/`), 3]);
  assert.ok(속.확인결과글(b).includes(`바뀐 쪽 걷기 12개: 처음 보는 흠이 없다. 나머지 2개는 새벽 걷기가 본다. 사이트맵에 없어 새벽에도 걷지 않는 쪽은 지금 걸어 본다: node tools/손님걷기.mjs --바뀐쪽 ${주소}p14/\n`), 속.확인결과글(b));
  const 안함 = 걷기판({});
  const c = await 도구.확인(공.옵션({ ...빠르게, 커밋, 주소, ...안함, 걷기안함: true }));
  assert.deepEqual([c.결과, 안함.부름], ['확인함', []]);
  assert.equal(도구.인자읽기(['확인', 'abc1234', '--걷기안함']).걷기안함, true);
});

test('바뀐 쪽 걷기: 처음 보는 흠이 있으면 공개는 된 채로 「화면에 흠」이고 줄을 그대로 보이며, 걷지 못하면 알리기만 한다', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '옛\n' });
  const 서버 = await 공개서버(t);
  const 올리기 = async (내용, 답) => {
    const 로컬 = 공.로컬(`빌드-${내용}`, { 'index.html': `${내용}\n` }), 입력 = { 원본: 로컬, 항목: ['index.html'] };
    const 미리 = await 도구.올리기(공.옵션(입력));
    서버.파일.set('index.html', 글(`${내용}\n`));
    return 도구.올리기(공.옵션({ ...입력, ...빠르게, 실행: true, 계획: 미리.계획, 메시지: 'x', 주소: 서버.주소, ...걷기판(답) }));
  };
  const 흠줄 = ['새로 깨짐 [글자 잘림] synk.im/ 폭 390: 「메뉴」', '처음 걸어 찾음 [안 열림] synk.im/ 폭 1440: 404', '풀림 [넘침] synk.im/ 폭 390: 「표」'].join('\n');
  const 흠 = await 올리기('흠', { 코드: 1, 글: `${흠줄}\n${끝줄(2, 2)}` });
  assert.deepEqual([흠.결과, 흠.커밋, 흠.확인.통과, 흠.확인.걷기.흠], ['올림·화면에 흠', 공.머리(), false, 2]);
  const 보임 = 속.올리기글(흠, []);
  assert.match(보임, /^\[올림·화면에 흠\] origin\/main ← [0-9a-f]{7}/);
  assert.match(보임, /처음 보는 흠 2개\. 캡처를 열어 보고, 이번에 깨졌으면 고쳐 다시 올리거나 node tools\/되돌리기\.js로/);
  for (const 줄 of 흠줄.split('\n')) assert.ok(보임.includes(`  ${줄}`), 줄);
  const 다시 = await 도구.확인(공.옵션({ ...빠르게, 커밋: 흠.커밋, 주소: 서버.주소, ...걷기판({ 코드: 1, 글: `${흠줄}\n${끝줄(2, 2)}` }) }));
  assert.equal(다시.결과, '화면에 흠');
  // 브라우저가 없거나 걷다가 죽어도 이미 나간 공개를 실패로 적지 않는다
  const 진행 = 'o synk.im/|ko|390 9초 누름 3\n';
  for (const [내용, 답, 까닭] of [
    ['꾸러미', { 코드: 2, 글: '', 오류: "Cannot find module 'playwright'\nRequire stack:\n- D:\\빈곳\\tools\\손님걷기.mjs\n" }, "Cannot find module 'playwright'"],
    ['한도', { 코드: 124, 글: '', 오류: `${진행}[화면시험] 한도 660초를 넘겨 끝낸다\n` }, '[화면시험] 한도 660초를 넘겨 끝낸다'],
    ['끊음', { 코드: null, 글: '', 오류: 진행 }, '15분이 지나도 끝나지 않아 멈췄다'], ['죽음', { 코드: 134, 글: '', 오류: 진행 }, '도중에 끊겼다(끝 코드 134)'],
    ['꺼짐', { 글: 끝줄('2, 다 보지 못한 칸 2', 0), 오류: '? synk.im/|ko|390 0초 누름 0 page.goto: Page crashed\n? synk.im/|ko|1440 0초 누름 0 page.goto: Page crashed\n' }, '한 칸도 제대로 보지 못했다: page.goto: Page crashed'],
  ]) {
    const r = await 올리기(내용, 답);
    assert.deepEqual([r.결과, r.확인.걷기.못걸음], ['올림', 까닭]);
    assert.ok(속.올리기글(r, []).includes(`바뀐 쪽 걷기: 못 걸었다(${까닭}). 이 쪽 1개는 새벽 걷기가 본다`)); // 첫 화면은 길 목록에 있다
  }
  const 막힘 = await 올리기('못엶', { 글: `서버 사정(흠이 아님): https://synk.im/ HTTP 503\n${끝줄('0, 서버가 답하지 않아 못 연 칸 2', 0)}` });
  assert.match(속.올리기글(막힘, []), /못 걸었다\(한 칸도 제대로 보지 못했다\)\. 이 쪽 1개는 새벽 걷기가 본다\n {2}서버 사정\(흠이 아님\): https:\/\/synk\.im\/ HTTP 503/);
  const 던짐 = await 도구.확인(공.옵션({ ...빠르게, 커밋: 공.머리(), 주소: 서버.주소, _걷기: async () => { throw new Error('못 띄움'); } }));
  assert.deepEqual([던짐.결과, 던짐.걷기.못걸음], ['확인함', '못 띄움']);
});

test('바뀐 쪽 걷기: 걷기 도구를 제자리에서 띄우고 한글 답과 끝 코드를 그대로 받는다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'synk-publish-walk-')), 앞 = process.env.LOCALAPPDATA;
  t.after(() => { if (앞 === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = 앞; fs.rmSync(방, { recursive: true, force: true }); });
  process.env.LOCALAPPDATA = 방; // 이 PC에 쌓인 진짜 걷기 기록을 읽지 않는다
  const 지금 = await 속.걷기띄우기(['--지금']);
  assert.deepEqual([지금.코드, 지금.글.trim()], [0, '지금 깨져 있는 것이 없어요'], 지금.오류);
  const 틀림 = await 속.걷기띄우기(['--없는깃발']);
  assert.equal(틀림.코드, 2);
  assert.match(틀림.오류, /모르는 인자 --없는깃발/);
});
