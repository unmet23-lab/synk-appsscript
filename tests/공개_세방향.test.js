'use strict';
// 공개 도구(tools/공개.js)의 3방향 합치기(--기준, --기준폴더)와 지움이다. 실제 올리기는 부르지 않는다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { 도구, 블롭id, sha12, 글, 새공개본, 후보읽기, 종류들 } = require('./lib/공개판.cjs');

test('3방향(--기준): 기준 뒤 남이 같은 파일을 고쳤으면 둘 다 살리고, 겹치면 멈춘다', async (t) => {
  const 줄들 = Array.from({ length: 10 }, (_, i) => `줄 ${i + 1}`);
  const 판 = (고침) => `${줄들.map((l, i) => 고침[i] ?? l).join('\n')}\n`;
  const 공 = 새공개본(t, { 'page.html': 판({}), 'logo.webp': Buffer.from([1, 0, 2, 3]) });
  const 기준 = 공.바탕;
  공.올림({ 'page.html': 판({ 1: '줄 2 — 남이 공개본에서 고침' }), 'logo.webp': Buffer.from([1, 0, 9, 9]) });
  const 내판 = 공.로컬('내판', { 'page.html': 판({ 8: '줄 9 — 내가 고침' }), 'logo.webp': Buffer.from([1, 0, 7, 7]) });

  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['page.html'], 기준, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기');
  assert.match(r.항목[0].방법, /3방향/);
  const 합친 = 후보읽기(후보, 'page.html').toString('utf8');
  assert.match(합친, /줄 2 — 남이 공개본에서 고침/);
  assert.match(합친, /줄 9 — 내가 고침/);

  // 앞 공개본을 후보 곁에 남긴다 — 검수는 달라진 곳만 읽고, manifest에는 들지 않는다. 같은 폴더로 다시 미리 봐도 멈추지 않는다
  const 기록 = JSON.parse(fs.readFileSync(path.join(후보, '후보.json'), 'utf8'));
  const 앞글 = fs.readFileSync(path.join(후보, '.앞판', 'page.html'));
  assert.equal(기록.앞판['page.html'], 블롭id(앞글));
  assert.match(앞글.toString('utf8'), /줄 2 — 남이 공개본에서 고침/);
  assert.doesNotMatch(앞글.toString('utf8'), /내가 고침/);
  assert.equal(기록.항목.some((x) => x.경로.startsWith('.앞판')), false);
  assert.equal((await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['page.html'], 기준, 후보폴더: 후보 }))).결과, '미리 보기');

  // 기준 없이 덮으면 남의 변경이 되돌아간다 — 하루 안에 남이 고친 파일이라고 알린다
  const 덮기 = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['page.html'] }));
  assert.ok(덮기.알림.some((x) => x.검사 === '덮어쓰기' && x.경로 === 'page.html'));

  // 같은 줄을 둘 다 고치면 멈춘다 · 그림을 둘 다 바꿔도 멈춘다
  const 겹침 = 공.로컬('겹침', { 'page.html': 판({ 1: '줄 2 — 나도 고침' }) });
  const g = await 도구.올리기(공.옵션({ 원본: 겹침, 항목: ['page.html'], 기준 }));
  assert.equal(g.결과, '걸림');
  assert.match(g.걸림[0].이유, /1곳 겹친다/);
  const 그림 = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['logo.webp'], 기준 }));
  assert.equal(그림.결과, '걸림');
  assert.match(그림.걸림[0].이유, /그림·바이너리/);
  assert.equal(공.머리() !== 기준, true);
});

test('되돌려 둔 변경이 원고에 일부라도 남아 있거나 그 자리를 다시 고쳤으면 멈춘다. 말끔히 뺐으면 그대로 나간다', async (t) => {
  const 판 = (고침, 토큰 = 'aaaaaaaaaaaa') => `<script src="a.js?v=${토큰}"></script>\n${Array.from({ length: 10 }, (_, i) => 고침[i] ?? `줄 ${i + 1}`).join('\n')}\n`;
  const 공 = 새공개본(t, { 'page.html': 판({}), 'logo.webp': Buffer.from([1, 0, 2, 3]) });
  const 깨짐 = { 'page.html': 판({ 1: '깨진 줄' }, 'bbbbbbbbbbbb'), 'logo.webp': Buffer.from([1, 0, 9, 9]) };
  공.올림(깨짐, [], '새 소개');
  const 되돌림 = 공.올림({ 'page.html': 판({}), 'logo.webp': Buffer.from([1, 0, 2, 3]) }, [], '되돌림: 새 소개');
  let n = 0;
  const 보기 = (파일들, 덧 = {}) => 도구.올리기(공.옵션({ 원본: 공.로컬(`원고${n++}`, 파일들), 항목: Object.keys(파일들), 기준: 되돌림, ...덧 }));
  // 깨진 줄은 그대로 두고 딴 곳만 고쳤다. 그사이 다른 파일이 바뀌어 ?v= 값은 다르다
  const 모르고 = { 'page.html': 판({ 1: '깨진 줄', 8: '딴 곳' }, 'cccccccccccc'), 'logo.webp': 깨짐['logo.webp'] };
  const r = await 보기(모르고);
  assert.equal(r.결과, '걸림');
  assert.deepEqual(r.걸림.map((x) => [x.검사, x.경로]), [['되돌린 것', '2개 파일(logo.webp, page.html)']]);
  assert.match(r.걸림[0].이유, new RegExp(`되돌림: 새 소개.*--되돌림풀기 ${되돌림.slice(0, 7)}`));
  assert.equal((await 보기(모르고, { 되돌림풀기: [되돌림.slice(0, 8)] })).결과, '미리 보기');
  assert.equal((await 보기(모르고, { 되돌림풀기: ['0'.repeat(8)] })).결과, '걸림', '다른 되돌림을 보고 푼 것이다');
  assert.deepEqual(도구.인자읽기(['올리기', 'a=b', '--되돌림풀기', 'abcdef0,1234567', '--되돌림풀기', '7654321']).되돌림풀기, ['abcdef0', '1234567', '7654321']);
  assert.throws(() => 도구.인자읽기(['올리기', 'a=b', '--되돌림풀기', '--실행']), /되돌림 커밋을 적는다/);
  assert.equal((await 보기({ 'page.html': 판({ 8: '딴 곳' }) })).결과, '미리 보기', '원고에서도 뺐다');
  // 고친 것인지 도구는 모른다. 다른 배포 도구와 똑같이 한 번 묻는다
  assert.equal((await 보기({ 'page.html': 판({ 1: '고친 줄', 8: '딴 곳' }) })).결과, '걸림');
  // 알고 다시 낸 뒤에는 되묻지 않는다
  const 다시낸 = 공.올림(모르고, [], '고친 소개');
  assert.equal((await 보기({ 'page.html': 판({ 1: '깨진 줄', 5: '또 딴 곳', 8: '딴 곳' }, 'cccccccccccc') }, { 기준: 다시낸 })).결과, '미리 보기');
});

test('되돌려 둔 변경: 함께 되돌린 고침 가운데 하나만 남았거나, 내린 파일이 고쳐져 다시 올라와도 멈춘다. 지운 파일을 되살린 뒤의 고침은 지나간다', async (t) => {
  const 줄들 = Array.from({ length: 40 }, (_, i) => `const v${i} = ${i};`);
  const 판 = (고침) => `${줄들.map((l, i) => 고침[i] ?? l).join('\n')}\n`;
  const 공 = 새공개본(t, { 'app.js': 판({}), 'keep.js': 판({}) });
  공.올림({ 'app.js': 판({ 1: 'const limit = 0;', 30: "const say = '새 안내';" }), 'new.js': 'let n = 1;\n' }, ['keep.js'], '목록과 안내');
  const 되돌림 = 공.올림({ 'app.js': 판({}), 'keep.js': 판({}) }, ['new.js'], '되돌림: 목록과 안내');
  let n = 0;
  const 걸린 = async (파일들) => (await 도구.올리기(공.옵션({ 원본: 공.로컬(`원고${n++}`, 파일들), 항목: Object.keys(파일들), 기준: 되돌림 }))).걸림?.filter((x) => x.검사 === '되돌린 것').map((x) => x.경로) || [];
  assert.deepEqual(await 걸린({ 'app.js': 판({ 1: 'const limit = 0;' }) }), ['app.js'], '안내만 빼고 깨진 한도는 남았다');
  assert.deepEqual(await 걸린({ 'app.js': 판({ 20: 'const other = 1;' }) }), []);
  assert.deepEqual(await 걸린({ 'new.js': 'let n = 2;\n' }), ['new.js']);
  assert.deepEqual(await 걸린({ 'keep.js': 판({ 3: 'const other = 1;' }) }), []);
});

test('3방향(--기준폴더): 원고 빌드끼리 견줘 내가 바꾼 파일만 올리고 남의 직접 수정은 둔다 · 원고에서 지운 파일은 지운다', async (t) => {
  const 공 = 새공개본(t, {
    'world/a.js': 'A\n', 'world/b.js': 'B-공개본에서 직접 고침\n', 'world/c.js': 'C\n', 'world/old.js': 'OLD\n',
    'world/index.html': `<script src="a.js?v=${sha12(글('A\n'))}"></script>\n<p>hi</p>\n<footer>f</footer>\n<!-- 공개본에만 -->\n`,
    'world/live-only.txt': '남이 공개본에만 올린 파일\n',
  });
  const 기준빌드 = 공.로컬('기준빌드', {
    'a.js': 'A\n', 'b.js': 'B\n', 'c.js': 'C\n', 'old.js': 'OLD\n',
    'index.html': '<script src="a.js?v=aaaaaaaaaaaa"></script>\n<p>hi</p>\n<footer>f</footer>\n',
  });
  const 내빌드 = 공.로컬('내빌드', {
    'a.js': 'A2\n', 'b.js': 'B\n', 'c.js': 'C\n',
    'index.html': '<script src="a.js?v=bbbbbbbbbbbb"></script>\n<p>hi there</p>\n<footer>f</footer>\n',
  });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 내빌드, 공개폴더: 'world', 항목: ['.'], 기준폴더: 기준빌드, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(종류들(r), { 'world/a.js': '바꿈', 'world/index.html': '바꿈', 'world/old.js': '지움' });
  assert.match(r.건너뜀.find((x) => x.경로 === 'world/b.js').이유, /기준과 같다/);
  assert.equal(후보읽기(후보, 'world/index.html').toString('utf8'),
    `<script src="a.js?v=${sha12(글('A2\n'))}"></script>\n<p>hi there</p>\n<footer>f</footer>\n<!-- 공개본에만 -->\n`,
    '빌드 토큰은 공개본 값으로 맞춘 뒤 합치고, 바뀐 a.js 토큰만 새 값');
  assert.ok(!r.항목.some((x) => x.경로 === 'world/live-only.txt'), '공개본에만 있는 남의 파일은 지우지 않는다');
});

test('3방향 지움: 지우려는 파일을 기준 뒤 남이 고쳤으면 멈추고, 그대로면 지운다', async (t) => {
  const 공 = 새공개본(t, { 'site/old.txt': 'v1\n', 'site/keep.txt': 'k\n', 'site/gone.txt': 'g\n' });
  const 기준 = 공.바탕;
  공.올림({ 'site/old.txt': 'v2 — 남이 공개본에서 고침\n' });
  const 직접 = await 도구.올리기(공.옵션({ 지움: ['site/old.txt', 'site/gone.txt'], 기준 }));
  assert.equal(직접.결과, '걸림');
  assert.deepEqual(직접.걸림.map((x) => `${x.경로}:${x.검사}`), ['site/old.txt:3방향']);
  assert.match(직접.걸림[0].이유, /남이 바꿨다/);
  // 기준폴더: 기준 빌드에만 있는 파일(원고에서 지운 파일)도 같은 규칙
  const 기준빌드 = 공.로컬('기준빌드', { 'old.txt': 'v1\n', 'keep.txt': 'k\n', 'gone.txt': 'g\n' });
  const 내빌드 = 공.로컬('내빌드', { 'keep.txt': 'k\n' });
  const 폴더 = await 도구.올리기(공.옵션({ 원본: 내빌드, 공개폴더: 'site', 항목: ['.'], 기준폴더: 기준빌드 }));
  assert.equal(폴더.결과, '걸림');
  assert.deepEqual(폴더.걸림.map((x) => x.경로), ['site/old.txt']);
  assert.deepEqual(종류들(폴더), { 'site/gone.txt': '지움' }, '남이 안 고친 파일은 지운다');
  assert.equal(공.있나('site/old.txt'), true);
});

test('3방향 줄끝: 공개본이 CRLF면 합친 뒤 CRLF로 돌리고, 줄끝이 섞인 판은 LF로 맞춰 합친다', async (t) => {
  const 판 = (고침, 끝 = '\n') => `${['줄 1', '줄 2', '줄 3', '줄 4', '줄 5', '줄 6'].map((l, i) => 고침[i] ?? l).join(끝)}${끝}`;
  const 공 = 새공개본(t, { 'p.html': 판({}), 'q.html': 판({}) });
  const 기준 = 공.바탕;
  // 남이 CRLF 작업본에서 줄 2를 고쳐 올렸다(q는 한 줄만 CRLF로 섞임)
  공.올림({ 'p.html': 판({ 1: '줄 2 남' }, '\r\n'), 'q.html': `줄 1\r\n${판({ 1: '줄 2 남' }).slice('줄 1\n'.length)}` });
  const 내판 = 공.로컬('내판', { 'p.html': 판({ 4: '줄 5 나' }), 'q.html': 판({ 4: '줄 5 나' }) });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 내판, 항목: ['p.html', 'q.html'], 기준, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'p.html').toString('utf8'), 판({ 1: '줄 2 남', 4: '줄 5 나' }, '\r\n'));
  assert.equal(후보읽기(후보, 'q.html').toString('utf8'), 판({ 1: '줄 2 남', 4: '줄 5 나' }));
  assert.match(r.항목.find((x) => x.경로 === 'q.html').방법, /섞인/);
});

test('지움: 밑줄 경로도 지울 수 있고, 기준 빌드와 공개본이 줄끝만 다르면 남이 바꾼 것으로 보지 않는다', async (t) => {
  const 공 = 새공개본(t, { '_shared/x.js': 'x\n', 'site/crlf.txt': 'c1\r\nc2\r\n', 'site/keep.txt': 'k\n' });
  const 밑줄 = await 도구.올리기(공.옵션({ 지움: ['_shared/x.js'] }));
  assert.equal(밑줄.결과, '미리 보기', JSON.stringify(밑줄.걸림));
  assert.deepEqual(종류들(밑줄), { '_shared/x.js': '지움' });
  const 기준빌드 = 공.로컬('기준빌드', { 'crlf.txt': 'c1\nc2\n', 'keep.txt': 'k\n' });
  const 내빌드 = 공.로컬('내빌드', { 'keep.txt': 'k\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 내빌드, 공개폴더: 'site', 항목: ['.'], 기준폴더: 기준빌드 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.deepEqual(종류들(r), { 'site/crlf.txt': '지움' });
  assert.match(r.항목[0].방법, /줄끝/);
});
