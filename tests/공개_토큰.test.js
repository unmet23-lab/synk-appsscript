'use strict';
// 공개 도구(tools/공개.js)의 ?v= 토큰 갱신과 맞춤이다. 실제 올리기는 부르지 않는다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, sha, sha12, 글, 새공개본, 후보읽기, 종류들 } = require('./lib/공개판.cjs');

test('?v= 갱신: 바뀐 파일을 부르는 토큰만, 사슬 끝까지 · 다른 사이트·.github·안 바뀐 파일·64자·이름 토큰·꼬리 맞춤', async (t) => {
  const K1 = '{"q":1}\n', L1 = 'export const x = 1;\n', S = 'body{}\n', CS1 = '.care{}\n', W1 = Buffer.from([7, 7, 7]);
  const app1 = `import { x } from './lib.js?v=${sha12(글(L1))}';\nfetch('/knowledge.json?v=${sha12(글(K1))}');\n`;
  const 공개 = {
    'knowledge.json': K1, 'lib.js': L1, 'style.css': S, 'app.js': app1,
    'index.html': `<script type="module" src="./app.js?v=${sha12(글(app1))}"></script>\n<a href="https://www.youtube.com/watch?v=abcdefabcdef">영상</a>\n<link rel="stylesheet" href="/style.css?v=feedfacecafe">\n`,
    'world/index.html': '<script src="../app.js?v=atlas-20261017"></script>\n',
    'care/style.css': CS1,
    'care/index.html': `<link rel="stylesheet" href="./style.css?v=${sha(글(CS1))}">\n`,
    'world/assets/tutor-photos/onb/mongle-기본.webp': W1,
    'world/data/photos.mjs': `export default {"onb":{"기본":"onb/mongle-기본.webp?v=${sha12(W1)}"}};\n`,
    'world/data/app.mjs': "import 사진 from './photos.mjs';\n",
    '.github/desktop-preview/index.html': `<script src="/app.js?v=${sha12(글(app1))}"></script>\n`,
    // 어느 파일도 부르지 않는 옛 파일(루트 app.js 꼴) — 토큰을 고치지 않고 알린다. 주석 속 이름은 부르는 것이 아니다(site-bar.js 꼴).
    'legacy.js': "fetch('/knowledge.json?v=dec311b1711a');\n",
    'note.js': '// On the old page legacy.js and app.js did this.\nexport const 쉼 = 1;\n',
    // 쓰는 파일인데 토큰이 CRLF 작업본으로 계산됐거나(en/sites.js 꼴) 옛 판의 해시다 — 그래도 따라 바꾼다
    'en/sites.js': `fetch('/knowledge.json?v=${sha12(Buffer.from(K1.replace(/\n/g, '\r\n')))}');\n`,
    'en/index.html': '<script type="module" src="./sites.js"></script>\n',
  };
  const 공 = 새공개본(t, 공개);
  const K2 = '{"q":2}\n', CS2 = '.care{color:red}\n', W2 = Buffer.from([8, 8, 8, 8]);
  const 로컬 = 공.로컬('빌드', { 'knowledge.json': K2, 'care/style.css': CS2, 'world/assets/tutor-photos/onb/mongle-기본.webp': W2 });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['knowledge.json', 'care/style.css', 'world/assets/tutor-photos/onb/mongle-기본.webp'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(종류들(r), {
    'app.js': '토큰', 'care/index.html': '토큰', 'care/style.css': '바꿈', 'en/sites.js': '토큰', 'index.html': '토큰', 'knowledge.json': '바꿈',
    'world/assets/tutor-photos/onb/mongle-기본.webp': '바꿈', 'world/data/photos.mjs': '토큰', 'world/index.html': '토큰',
  });
  const app2 = 후보읽기(후보, 'app.js').toString('utf8');
  assert.equal(app2, `import { x } from './lib.js?v=${sha12(글(L1))}';\nfetch('/knowledge.json?v=${sha12(글(K2))}');\n`);
  const index = 후보읽기(후보, 'index.html').toString('utf8');
  assert.match(index, new RegExp(`\\./app\\.js\\?v=${sha12(글(app2))}"`), '사슬: knowledge.json → app.js → index.html');
  assert.match(index, /watch\?v=abcdefabcdef/, '다른 사이트 주소는 그대로');
  assert.match(index, /style\.css\?v=feedfacecafe/, '안 바뀐 파일의 토큰은 공개본 값 그대로');
  assert.equal(후보읽기(후보, 'world/index.html').toString('utf8'), `<script src="../app.js?v=${sha12(글(app2))}"></script>\n`, '이름 토큰은 sha256 12자로');
  assert.equal(후보읽기(후보, 'care/index.html').toString('utf8'), `<link rel="stylesheet" href="./style.css?v=${sha(글(CS2))}">\n`, '64자 토큰은 64자로');
  assert.match(후보읽기(후보, 'world/data/photos.mjs').toString('utf8'), new RegExp(`mongle-기본\\.webp\\?v=${sha12(W2)}`), '기준 폴더가 다른 데이터 모듈은 꼬리 맞춤');
  assert.ok(!r.항목.some((x) => x.경로.startsWith('.github/')), '.github 아래는 고치지 않는다');
  assert.ok(!r.항목.some((x) => x.경로 === 'legacy.js'), '어느 파일도 부르지 않는 옛 파일은 고치지 않는다');
  assert.ok(r.알림.some((x) => x.경로 === 'legacy.js' && /어느 파일도 부르지 않는/.test(x.이유)));
  assert.match(후보읽기(후보, 'en/sites.js').toString('utf8'), new RegExp(`knowledge\\.json\\?v=${sha12(글(K2)).slice(0, 12)}`),
    '쓰는 파일의 토큰은 공개본 값이 옛 내용 해시와 달라도(CRLF·옛 판) 따라 바꾼다');

  const 정한 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['knowledge.json'], 토큰: 'rel-20261019', 후보폴더: 공.후보폴더() }));
  const 앱 = 정한.항목.find((x) => x.경로 === 'app.js');
  assert.deepEqual(앱.토큰.map((x) => x.후), ['rel-20261019']);
  const 끔 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['knowledge.json'], 토큰안함: true }));
  assert.deepEqual(종류들(끔), { 'knowledge.json': '바꿈' });
});

test('?v= 토큰 맞춤: 빌드 HTML의 토큰은 공개본 값으로 되돌리고 바뀐 파일만 새 값 · 지우는 파일을 부르면 알린다', async (t) => {
  const 공 = 새공개본(t, {
    'page.html': `<link href="a.css?v=${sha12(글('a{}\n'))}"><link href="b.css?v=222222222222">\n<p>x</p>\n`,
    'a.css': 'a{}\n', 'b.css': 'b{}\n', 'gone.js': '1\n', 'uses-gone.html': '<script src="gone.js?v=333333333333"></script>\n',
  });
  const 빌드 = 공.로컬('빌드', {
    'page.html': '<link href="a.css?v=aaaaaaaaaaaa"><link href="b.css?v=bbbbbbbbbbbb">\n<p>y</p>\n',
    'a.css': 'a{color:red}\n',
  });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 빌드, 항목: ['page.html', 'a.css'], 지움: ['gone.js'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'page.html').toString('utf8'), `<link href="a.css?v=${sha12(글('a{color:red}\n'))}"><link href="b.css?v=222222222222">\n<p>y</p>\n`);
  assert.match(r.항목.find((x) => x.경로 === 'page.html').방법, /공개본 값으로/);
  assert.ok(r.알림.some((x) => x.경로 === 'uses-gone.html' && /지우는 파일/.test(x.이유)));
  assert.equal(r.항목.find((x) => x.경로 === 'gone.js').종류, '지움');

  // 토큰만 다른 빌드 HTML은 공개본 그대로
  const 공2 = 새공개본(t, { 'page.html': '<link href="a.css?v=111111111111">\n<p>x</p>\n', 'a.css': 'a{}\n' });
  const 빌드2 = 공2.로컬('빌드', { 'page.html': '<link href="a.css?v=aaaaaaaaaaaa">\n<p>x</p>\n' });
  const 같음 = await 도구.올리기(공2.옵션({ 원본: 빌드2, 항목: ['page.html'] }));
  assert.equal(같음.결과, '올릴 것 없음');
  assert.match(같음.건너뜀[0].이유, /토큰만/);
  const 그대로 = await 도구.올리기(공2.옵션({ 원본: 빌드2, 항목: ['page.html'], 토큰안함: true }));
  assert.deepEqual(종류들(그대로), { 'page.html': '바꿈' });
});

test('?v= 토큰 맞춤: 다른 사이트 주소(유튜브 watch?v=)는 그대로 두고 이 사이트 자산 ?v=만 공개본 값으로(10-30 prompts)', async (t) => {
  // 10-30 공개본 꼴: 앞 공개에서 두 영상이 이미 같은 id로 틀려 있었다 — 참조 글이 모두 https://www.youtube.com/watch 하나라 맞춤이 새 id를 그 값으로 되돌렸다
  const 영상 = (id, 앞 = 'https:') => `<a href="${앞}//www.youtube.com/watch?v=${id}">영상</a>`;
  const 공 = 새공개본(t, {
    'prompts/index.html': '<link href="style.css?v=111111111111"><script src="https://synk.im/prompts/app.js?v=222222222222"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('5xb_pMP0QRo')}\n<p>x</p>\n`,
    'prompts/style.css': 'p{}\n', 'prompts/app.js': '1\n',
  });
  const 빌드 = 공.로컬('빌드', {
    'prompts/index.html': '<link href="style.css?v=aaaaaaaaaaaa"><script src="https://synk.im/prompts/app.js?v=bbbbbbbbbbbb"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('Ab-cd_EF012')}${영상('Zz9_yy8-XX7', '')}\n<p>y</p>\n`,
  });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 빌드, 항목: ['prompts/index.html'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'prompts/index.html').toString('utf8'),
    '<link href="style.css?v=111111111111"><script src="https://synk.im/prompts/app.js?v=222222222222"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('Ab-cd_EF012')}${영상('Zz9_yy8-XX7', '')}\n<p>y</p>\n`,
    '상대 경로·synk.im 주소 토큰은 공개본 값, 영상 id는 빌드 그대로');
  assert.match(r.항목.find((x) => x.경로 === 'prompts/index.html').방법, /\?v= 2개 공개본 값으로/);

  // 영상 id만 바뀐 빌드는 토큰만 다른 것이 아니다 — 고친 링크를 올린다
  const 빌드2 = 공.로컬('빌드2', {
    'prompts/index.html': '<link href="style.css?v=111111111111"><script src="https://synk.im/prompts/app.js?v=222222222222"></script>\n'
      + `${영상('5xb_pMP0QRo')}${영상('Ab-cd_EF012')}\n<p>x</p>\n`,
  });
  const 후보2 = 공.후보폴더();
  const r2 = await 도구.올리기(공.옵션({ 원본: 빌드2, 항목: ['prompts/index.html'], 후보폴더: 후보2 }));
  assert.deepEqual(종류들(r2), { 'prompts/index.html': '바꿈' });
  assert.match(후보읽기(후보2, 'prompts/index.html').toString('utf8'), /watch\?v=Ab-cd_EF012/);
});

test('?v= 슬래시 없는 참조: 이름이 하나뿐이면 꼬리 맞춤으로 고치고, 여럿이면 고치지 않고 알린다', async (t) => {
  const 사진 = Buffer.from([1, 2, 3]);
  const 공 = 새공개본(t, {
    'world/brand-opening/assets/tutors/marin-기본.webp': 사진,
    'world/brand-opening/tutor-profiles.mjs': `export default {"기본":"marin-기본.webp?v=${sha12(사진)}","표정":"face.webp?v=${sha12(사진)}","눈":"eye.webp?v=${sha12(사진)}"};\n`,
    'world/brand-opening/app.mjs': "import 프로필 from './tutor-profiles.mjs';\n",
    'world/a/face.webp': 사진, 'world/b/face.webp': 사진,
    // 같은 이름 둘 중 하나만 토큰 해시와 맞는다 — 그쪽이 대상이다
    'world/c/eye.webp': 사진, 'world/d/eye.webp': Buffer.from([5, 5]),
  });
  const 새사진 = Buffer.from([9, 9, 9, 9]);
  const 로컬 = 공.로컬('빌드', { 'world/brand-opening/assets/tutors/marin-기본.webp': 새사진, 'world/a/face.webp': 새사진, 'world/c/eye.webp': 새사진 });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['world/brand-opening/assets/tutors/marin-기본.webp', 'world/a/face.webp', 'world/c/eye.webp'], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  const 프로필 = 후보읽기(후보, 'world/brand-opening/tutor-profiles.mjs').toString('utf8');
  assert.match(프로필, new RegExp(`marin-기본\\.webp\\?v=${sha12(새사진)}`));
  assert.match(프로필, new RegExp(`eye\\.webp\\?v=${sha12(새사진)}`), '같은 이름이 여럿이어도 토큰 해시가 맞는 하나를 고른다');
  assert.match(프로필, new RegExp(`face\\.webp\\?v=${sha12(사진)}`), '어느 face.webp인지 모르면(둘 다 맞으면) 그대로 둔다');
  assert.ok(r.알림.some((x) => x.경로 === 'world/brand-opening/tutor-profiles.mjs' && /가리킬 수 있는 파일이 2개/.test(x.이유)));
});

test('?v= 순환: 서로를 부르는 두 파일이 같이 바뀌면 멈춘다(--토큰안함이면 그대로 올린다)', async (t) => {
  const 공 = 새공개본(t, {
    'a.js': "import './b.js?v=111111111111';\n", 'b.js': "import './a.js?v=222222222222';\n",
    'index.html': '<script type="module" src="a.js?v=333333333333"></script>\n',
  });
  const 로컬 = 공.로컬('빌드', { 'a.js': "import './b.js?v=111111111111';\n// 새 줄\n" });
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.js'] }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /서로를 부르며/);
  const 끔 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.js'], 토큰안함: true }));
  assert.equal(끔.결과, '미리 보기');
});
