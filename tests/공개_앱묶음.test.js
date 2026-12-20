'use strict';
// 공개 도구(tools/공개.js)가 PATH 앱 묶음의 명세(tools/lib/묶음명세.cjs)를 보는 길이다. 실제 올리기는 부르지 않는다. 명세 판정만 보는 시험은 따로 있다(묶음명세 시험).
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, sha, 글, 새공개본, 후보읽기, 종류들 } = require('./lib/공개판.cjs');

/** PATH 앱 묶음 흉내: 화면 코드, 첫 쪽(앱의 해시를 꼬리표로 부른다), 홈 자료와, 묶음 도구가 적는 꼴의 명세(원본, 파일, 화면 해시, 지을 때 본 공개 커밋, 봉인). */
function 앱묶음({ 화면 = '옛 겉', 마감 = '5월 20일', 바탕 = null, 공유그림 = 'https://synk.im/assets/og/path-app.jpg', 더 = {} } = {}) {
  const 앱 = `export const 화면 = '${화면}';\nexport const 마감 = '${마감}';\n`;
  const 파일들 = { 'app.mjs': 앱, 'home-feed.json': `{"마감":"${마감}"}\n`,
    'index.html': `<!doctype html>\n<meta name="synk-visit-scope" content="excluded">\n<meta property="og:image" content="${공유그림}">\n<script type="module" src="./app.mjs?v=${sha(글(앱))}"></script>\n`, ...더 };
  const files = Object.entries(파일들).map(([name, 몸]) => ({ name, sha256: sha(글(몸)) }));
  const 명세 = { version: 1, builtOn: 바탕, sourceFiles: [['app.mjs', 화면], ['study-data.mjs', 마감]].map(([이름, 몸]) => ({ file: `experiences/path-app/${이름}`, sha256: sha(글(`원본 ${몸}`)) })),
    files, outputFiles: files.filter((x) => ['app.mjs', 'index.html'].includes(x.name)).map(({ name, sha256 }) => ({ file: name, sha256 })) };
  명세.seal = require('../tools/lib/묶음명세.cjs').봉인(명세);
  return Object.fromEntries([...Object.entries(파일들), ['build-manifest.json', `${JSON.stringify(명세, null, 2)}\n`]].map(([이름, 몸]) => [`path/app/${이름}`, 몸]));
}

test('3방향(PATH 앱): 지을 때의 공개 커밋을 기준으로 주면, 그 뒤 올라온 정정한 자료를 덮지 않고 멈춘다(2026-12-15)', async (t) => {
  const { 공개기준찾기 } = await import('../tools/path자료/공개판짓기.mjs');
  const 열린판 = 앱묶음(), 항목 = Object.keys(열린판), 공 = 새공개본(t, 열린판);
  const 원본 = 공.로컬('새 겉', 앱묶음({ 화면: '새 겉', 바탕: 공.바탕 }));
  const 받아둠 = await 도구.올리기(공.옵션({ 원본, 항목 })); // 도구가 사본을 받아 둔다
  assert.equal(받아둠.결과, '미리 보기', JSON.stringify(받아둠.걸림));
  const 본파일들 = new Map(항목.map((p) => [p.slice('path/app/'.length), 글(열린판[p])]));
  const 기준 = await 공개기준찾기(본파일들, { 사본: 공.사본 });
  assert.equal(기준, 공.바탕);
  const 첫후보 = 공.후보폴더(), 첫미리 = await 도구.올리기(공.옵션({ 원본, 항목, 기준, 후보폴더: 첫후보 }));
  assert.deepEqual(첫미리.걸림, [], '그사이 바뀐 것이 없으면 그대로 올라간다');
  for (const p of ['path/app/index.html', 'path/app/app.mjs']) assert.equal(sha(후보읽기(첫후보, p)), sha(후보읽기(원본, p)), '공개 도구가 새로 맞춘 꼬리표도 묶음에 적힌 것과 같다');

  // 새 겉을 짓고 올리기 전에 자료 회차가 같은 날 정정한 마감을 올렸다
  const 정정 = 공.올림(앱묶음({ 마감: '5월 25일', 바탕: 공.바탕 }), [], 'PATH 자료 확인');
  const 멈춘 = await 도구.올리기(공.옵션({ 원본, 항목, 기준 }));
  assert.ok(멈춘.걸림.some((x) => x.경로 === 'path/app/build-manifest.json' && x.검사 === '3방향'), JSON.stringify(멈춘.걸림));
  // 올릴 때 새로 받은 커밋을 기준으로 주거나 기준을 아예 주지 않으면 3방향은 걸리지 않는다. 그대로 두면 옛 마감으로 덮으므로 명세가 적은 바탕에서 멈춘다
  for (const 덧 of [{ 기준: 정정 }, {}]) {
    const 덮음 = await 도구.올리기(공.옵션({ 원본, 항목, ...덧 }));
    assert.deepEqual(덮음.걸림.map((x) => `${x.경로} ${x.검사}`), ['path/app/build-manifest.json 묶음 명세'], JSON.stringify(덮음.걸림));
    assert.match(덮음.걸림[0].이유, new RegExp(`${공.바탕.slice(0, 8)} 위에서 지은 묶음인데 지금 공개본은 ${정정.slice(0, 8)}`));
  }
  // 정정한 자료 위에서 다시 지은 묶음은 올라간다. path/app 밖의 공개가 뒤에 더 나가도 바탕은 그대로다
  공.올림({ 'index.html': '다른 쪽의 공개\n' });
  const 다시 = 공.로컬('다시 지은 새 겉', 앱묶음({ 화면: '새 겉', 마감: '5월 25일', 바탕: 정정 })), 후보 = 공.후보폴더();
  const 올라감 = await 도구.올리기(공.옵션({ 원본: 다시, 항목, 기준: 정정, 후보폴더: 후보 }));
  assert.deepEqual([올라감.걸림, 종류들(올라감)], [[], { 'path/app/app.mjs': '바꿈', 'path/app/build-manifest.json': '바꿈', 'path/app/index.html': '토큰' }], '이미 같은 홈 자료는 건너뛰고, 첫 쪽은 꼬리표만 갈린다');
  assert.match(후보읽기(후보, 'path/app/app.mjs').toString('utf8'), /새 겉[\s\S]*5월 25일/);
});

test('묶음 명세(PATH 앱): 명세 없이 첫 쪽만 고친 공개와 검수용 묶음은 막고, 공유 그림만 올리는 공개는 막지 않는다(2026-12-15)', async (t) => {
  const 그림주소 = 'https://synk.im/assets/og/path-app.jpg', 옛그림 = Buffer.from([1, 0, 2]), 그림 = Buffer.from([1, 0, 3]);
  const 열린판 = 앱묶음(), 공 = 새공개본(t, { ...열린판, 'assets/og/path-app.jpg': 옛그림 });
  const 막힌곳 = (r) => r.걸림.filter((x) => x.검사 === '묶음 명세').map((x) => x.경로);
  // 12-06부터 12-10까지 여섯 번 있었던 일: 첫 쪽의 검색용 두 줄만 고쳐 명세 없이 올렸다
  const 첫쪽만 = 공.로컬('첫 쪽만', { 'path/app/index.html': 열린판['path/app/index.html'].replace('<script', '<link rel="canonical" href="https://synk.im/path/app/">\n<script') });
  const r = await 도구.올리기(공.옵션({ 원본: 첫쪽만, 항목: ['path/app/index.html'] }));
  assert.equal(r.결과, '걸림');
  assert.deepEqual(막힌곳(r), ['path/app/index.html']);
  // 잠금 없이 지은 검수용 묶음은 바탕이 없다
  const 검수용 = 공.로컬('검수용', 앱묶음({ 화면: '새 겉' }));
  const 검수용결과 = await 도구.올리기(공.옵션({ 원본: 검수용, 항목: Object.keys(열린판) }));
  assert.deepEqual(막힌곳(검수용결과), ['path/app/build-manifest.json'], JSON.stringify(검수용결과.걸림));
  // 공유 그림을 새로 올린다. 첫 쪽이 그림을 꼬리표 없이 부르면 첫 쪽은 그대로다. 꼬리표로 부르던 판이어도 명세째 올리는 첫 쪽이라 꼬리표를 갈지 않고 알린다(4차 교차 검수 GA1)
  const 새그림 = 공.로컬('새 그림', { 'assets/og/path-app.jpg': 그림 }), 그림만 = { 원본: 새그림, 항목: ['assets/og/path-app.jpg'] };
  const 그대로 = await 도구.올리기(공.옵션(그림만));
  assert.deepEqual([막힌곳(그대로), 종류들(그대로)], [[], { 'assets/og/path-app.jpg': '바꿈' }]);
  공.올림(앱묶음({ 바탕: 공.바탕, 공유그림: `${그림주소}?v=${sha(옛그림).slice(0, 10)}` }));
  const 꼬리표 = await 도구.올리기(공.옵션(그림만));
  assert.deepEqual([막힌곳(꼬리표), 종류들(꼬리표)], [[], { 'assets/og/path-app.jpg': '바꿈' }]);
  assert.ok(꼬리표.알림.some((x) => x.경로 === 'path/app/index.html' && x.검사 === '?v=' && /명세째 올리는 묶음의 파일이라 꼬리표를 갈지 않았다.*assets\/og\/path-app\.jpg/.test(x.이유)), JSON.stringify(꼬리표.알림));
  // 이름만 비슷한 다른 폴더(path/application)는 묶음 명세가 보지 않는다(4차 교차 검수 GA7)
  const 다른앱 = 공.로컬('이름이 비슷한 폴더', { 'path/application/index.html': '<!doctype html>\n<meta name="synk-visit-scope" content="excluded">\n<title>다른 앱</title>\n' });
  assert.deepEqual(막힌곳(await 도구.올리기(공.옵션({ 원본: 다른앱, 항목: ['path/application/index.html'] }))), []);
});

test('묶음 명세(PATH 앱): 명세가 없던 옛 앱을 고치면 첫 쪽의 꼬리표를 여느 때처럼 간다(5차 교차 검수 카본 C2)', async (t) => {
  const 옛앱 = "export const 화면 = '명세가 없던 옛 앱';\n", 새앱 = "export const 화면 = '명세가 없던 옛 앱을 고침';\n";
  const 첫쪽 = `<!doctype html>\n<meta name="synk-visit-scope" content="excluded">\n<script type="module" src="./app.mjs?v=${sha(글(옛앱))}"></script>\n`;
  const 공 = 새공개본(t, { 'path/app/app.mjs': 옛앱, 'path/app/index.html': 첫쪽 }), 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 공.로컬('옛 앱 고침', { 'path/app/app.mjs': 새앱 }), 항목: ['path/app/app.mjs'], 후보폴더: 후보 }));
  assert.deepEqual([r.걸림, 종류들(r)], [[], { 'path/app/app.mjs': '바꿈', 'path/app/index.html': '토큰' }], JSON.stringify(r.걸림));
  assert.ok(!r.알림.some((x) => /명세째 올리는 묶음/.test(x.이유)), JSON.stringify(r.알림));
  const 새첫쪽 = 후보읽기(후보, 'path/app/index.html').toString('utf8');
  assert.ok(!새첫쪽.includes(sha(글(옛앱))) && 새첫쪽.includes(`./app.mjs?v=${sha(글(새앱)).slice(0, 8)}`), 새첫쪽);
});

test('묶음 명세(PATH 앱): 바탕 없이 올리는 것은 한 번도 올린 적 없는 폴더뿐이고, 지웠던 폴더에는 지운 공개 위에서 지은 것만 올린다(2026-12-15)', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '홈\n' }), 첫판 = 앱묶음(), 항목 = Object.keys(첫판);
  const 막힌글 = async (이름, 묶음) => (await 도구.올리기(공.옵션({ 원본: 공.로컬(이름, 묶음), 항목 }))).걸림.filter((x) => x.검사 === '묶음 명세').map((x) => x.이유).join();
  assert.equal(await 막힌글('첫 판', 첫판), '');
  const 올린 = 공.올림(첫판), 지운 = 공.올림({}, 항목, 'PATH 앱을 내린다');
  assert.match(await 막힌글('첫 판을 다시', 첫판), /적혀 있지 않은/);
  assert.match(await 막힌글('지우기 전 위에서', 앱묶음({ 바탕: 올린 })), new RegExp(`지금 공개본은 ${지운.slice(0, 8)}이다`));
  assert.equal(await 막힌글('지운 뒤에', 앱묶음({ 바탕: 지운 })), '');
  // 지운 폴더에 명세 없이 옛 화면만 되살리는 공개도 막는다(4차 교차 검수 GB5)
  const 명세없이 = Object.fromEntries(Object.entries(앱묶음({ 바탕: 지운 })).filter(([p]) => !p.endsWith('/build-manifest.json')));
  const 되살림 = await 도구.올리기(공.옵션({ 원본: 공.로컬('명세 없이 되살림', 명세없이), 항목: Object.keys(명세없이) }));
  assert.match(되살림.걸림.filter((x) => x.검사 === '묶음 명세').map((x) => x.이유).join(), /명세 없이 묶음 폴더에 파일을 올린다/, JSON.stringify(되살림.걸림));
});
