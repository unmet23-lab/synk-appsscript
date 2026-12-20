/* 묶음 명세 — 화면 묶음(path/app)이 공개한 뒤에도 자기 명세와 맞고, 지을 때 본 공개본 위에 올라가는지 보는 판정(2026-12-15).
 * 공개 도구에 걸린 자리는 tests/공개_앱묶음.test.js의 「묶음 명세」 시험이 본다. 여기서는 파일과 git 없이 판정만 본다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { checkCandidate, 봉인, 같은판, crlf } = require('../tools/lib/묶음명세.cjs');

const 바이트 = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v));
const sha = (b) => crypto.createHash('sha256').update(바이트(b)).digest('hex');
const 커밋 = (글자) => 글자.repeat(40);

/** 파일들로 명세를 지어 path/app/ 아래의 한 판을 만든다. 고침은 봉인하기 전의 명세를, 손댐은 도구가 봉인한 뒤의 명세를 바꾼다. */
const 판 = (파일들, builtOn = 커밋('a'), { 고침 = (x) => x, 손댐 = (x) => x } = {}) => {
  const 명세 = 고침({ version: 1, builtOn, sourceFiles: ['app.mjs', 'study-data.mjs'].map((x) => ({ file: `experiences/path-app/${x}`, sha256: sha(`원본 ${x}`) })), files: Object.entries(파일들).map(([name, 몸]) => ({ name, sha256: sha(몸) })) });
  명세.seal = 봉인(명세);
  return Object.fromEntries([...Object.entries(파일들), ['build-manifest.json', `${JSON.stringify(손댐(명세), null, 2)}\n`]].map(([이름, 몸]) => [`path/app/${이름}`, 바이트(몸)]));
};

/** 공개본에 바꿀 것을 얹었을 때의 걸림. 값이 null이면 지우는 것이고, 토큰은 공개 도구가 스스로 꼬리표만 갈아 끼운 경로다. */
function 걸림(공개본, 바꿀, { 토큰 = [], 마지막 = 커밋('a') } = {}) {
  const changed = new Map(Object.entries(바꿀).map(([경로, v]) => [경로, { 경로, 종류: v === null ? '지움' : 토큰.includes(경로) ? '토큰' : 공개본[경로] ? '바꿈' : '새' }]));
  const 뒤 = { ...공개본, ...바꿀 }, 본폴더 = [];
  const r = checkCandidate({ changed, read: (p) => (뒤[p] ? 바이트(뒤[p]) : null), previous: (p) => (공개본[p] ? 바이트(공개본[p]) : null), lastCommit: (폴더) => { 본폴더.push(폴더); return 마지막; } });
  assert.ok(본폴더.every((x) => x === 'path/app/'));
  assert.ok(r.every((x) => x.검사 === '묶음 명세' && x.이유));
  return r.map((x) => `${x.경로.slice('path/app/'.length)}: ${x.이유}`);
}

const 파일들 = { 'app.mjs': 'export const 겉 = "지금";\n', 'index.html': '<title>지금</title>\n', 'assets/a.webp': Buffer.from([1, 0, 2]) };
const 공개본 = 판(파일들);

test('명세 없이 화면 파일만 바꾼 공개는 막고, 같은 바이트나 줄 끝만 다른 파일은 받는다', () => {
  for (const [이름, 새것] of [['index.html', '<title>첫 쪽만 고침</title>\n'], ['app.mjs', 'export const 겉 = "새";\n'], ['assets/a.webp', Buffer.from([9, 0, 9])], ['index.html', null]]) {
    const r = 걸림(공개본, { [`path/app/${이름}`]: 새것 });
    assert.equal(r.length, 1, 이름);
    assert.match(r[0], new RegExp(`^${이름.replaceAll('.', '\\.')}: 올린 뒤의 파일이 명세와 다르다\\(${이름.replaceAll('.', '\\.')}\\)`));
    assert.match(r[0], /공개판짓기\.mjs.*명세까지 함께 올린다/, '무엇을 하면 되는지 적는다');
  }
  assert.deepEqual(걸림(공개본, { 'path/app/index.html': '<title>지금</title>\r\n' }), []);
  assert.equal(걸림(공개본, { 'path/app/assets/a.webp': Buffer.from([1, 0, 2, 13, 10]) }).length, 1, '그림은 글자까지 같아야 한다');
});

test('명세까지 올리는 공개는 명세에 적힌 파일 전부를 본다', () => {
  const 새것 = { ...파일들, 'app.mjs': 'export const 겉 = "새";\n', 'assets/b.webp': Buffer.from([3, 0, 4]) }, 새판 = 판(새것);
  assert.deepEqual(걸림(공개본, 새판), []);
  // 새 그림을 빠뜨렸거나, 바뀐 화면을 빠뜨렸거나, 명세만 올린 때
  const 빼고 = (...이름들) => Object.fromEntries(Object.entries(새판).filter(([p]) => !이름들.includes(p.slice('path/app/'.length))));
  assert.match(걸림(공개본, 빼고('assets/b.webp')).join(), /^build-manifest\.json: 올린 뒤의 파일이 명세와 다르다\(assets\/b\.webp\)/);
  assert.match(걸림(공개본, 빼고('app.mjs', 'assets/b.webp')).join(), /다르다\(app\.mjs, assets\/b\.webp\)/);
  assert.deepEqual(걸림(공개본, 빼고('index.html', 'assets/a.webp')), [], '그대로인 파일은 다시 올리지 않아도 된다');
  const 많이 = 판(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`assets/${i}.webp`, Buffer.from([i, 0])])));
  assert.match(걸림(공개본, { 'path/app/build-manifest.json': 많이['path/app/build-manifest.json'] }).join(), /다르다\(assets\/0\.webp, .*assets\/4\.webp …\)/);
  for (const 깨진 of ['{', '{}', '{"files":[]}', '{"files":[{"name":"app.mjs"}]}', 'null'])
    assert.match(걸림(공개본, { 'path/app/build-manifest.json': 깨진 }).join(), /파일 목록을 읽지 못했다/, 깨진);
});

test('묶음은 지을 때 본 공개 커밋 위에만 올라간다', () => {
  const 새화면 = { ...파일들, 'app.mjs': 'export const 겉 = "새";\n' };
  assert.deepEqual(걸림(공개본, 판(새화면, 커밋('b')), { 마지막: 커밋('b') }), []);
  const 늦음 = 걸림(공개본, 판(새화면, 커밋('a')), { 마지막: 커밋('b') });
  assert.equal(늦음.length, 1);
  assert.match(늦음[0], /^build-manifest\.json: aaaaaaaa 위에서 지은 묶음인데 지금 공개본은 bbbbbbbb이다.*다시 지어 올린다/);
  // 바탕이 비었거나 온전한 커밋이 아니면, 글이 아닌 값이어도 예외가 아니라 걸림으로 끝난다
  for (const 바탕 of [null, '', 123, true, {}, [커밋('a')], 커밋('a').slice(0, 12), 커밋('A'), `${커밋('a')}\n`, 'main'])
    assert.match(걸림(공개본, 판(새화면, 바탕)).join(), /^build-manifest\.json: 어느 공개본 위에서 지었는지 적혀 있지 않은/, JSON.stringify(바탕));
  assert.match(걸림(공개본, 판(새화면, null, { 고침: ({ builtOn, ...x }) => x })).join(), /적혀 있지 않은/, '칸이 아예 없어도 같다');
  // 바탕 없이 올리는 것은 한 번도 올린 적 없는 폴더뿐이다. 명세가 없던 때의 앱이나 통째로 지웠던 폴더에도 마지막 공개 커밋은 있다
  assert.deepEqual(걸림({}, 판(파일들, null), { 마지막: '' }), []);
  assert.match(걸림({}, 판(파일들), { 마지막: '' }).join(), /aaaaaaaa 위에서 지은 묶음인데 이 폴더를 올린 적이 없다/);
  for (const 전 of [{}, { 'path/app/index.html': 바이트('명세가 없던 때의 앱') }]) {
    assert.match(걸림(전, 판(파일들, null), { 마지막: 커밋('b') }).join(), /적혀 있지 않은/);
    assert.match(걸림(전, 판(파일들), { 마지막: 커밋('b') }).join(), /지금 공개본은 bbbbbbbb이다/);
    assert.deepEqual(걸림(전, 판(파일들, 커밋('b')), { 마지막: 커밋('b') }), []);
  }
});

test('묶음 도구가 적은 뒤 손으로 고친 명세는 받지 않는다', () => {
  const 손댐들 = {
    '파일 줄을 뺌': (m) => ({ ...m, files: m.files.filter((x) => x.name !== 'index.html') }),
    '다음 회차가 되살릴 자료 원본을 뺌': (m) => ({ ...m, sourceFiles: m.sourceFiles.filter((x) => !x.file.endsWith('/study-data.mjs')) }),
    '원본 목록을 통째로 지움': ({ sourceFiles, ...m }) => m,
    '다른 공개본 위에서 지은 것을 지금 커밋으로 고쳐 적음': (m) => ({ ...m, builtOn: 커밋('b') }),
    '봉인이 없음(옛 도구)': ({ seal, ...m }) => m,
    '봉인이 글이 아님': (m) => ({ ...m, seal: true }),
  };
  for (const [까닭, 손댐] of Object.entries(손댐들))
    assert.match(걸림(공개본, 판({ ...파일들, 'app.mjs': '새 앱' }, 커밋('a'), { 손댐 }), { 마지막: 커밋(까닭.includes('고쳐 적음') ? 'b' : 'a') }).join(), /^build-manifest\.json: 묶음 도구가 적은 그대로의 명세가 아니다.*공개판짓기\.mjs/, 까닭);
  // 앱을 지우면서 명세에서도 그 줄을 뺐다. 남은 파일은 모두 명세와 같다
  const 앱없는 = 판(파일들, 커밋('a'), { 손댐: (m) => ({ ...m, files: m.files.filter((x) => x.name !== 'app.mjs') }) });
  assert.match(걸림(공개본, { ...앱없는, 'path/app/app.mjs': null }).join(), /그대로의 명세가 아니다/);
  // 봉인은 적은 글자가 아니라 내용을 본다. 공개 저장소가 줄 끝을 바꿔도 같은 명세다
  const 새판 = 판({ ...파일들, 'app.mjs': '새 앱' });
  새판['path/app/build-manifest.json'] = 바이트(String(새판['path/app/build-manifest.json']).replaceAll('\n', '\r\n'));
  assert.deepEqual(걸림(공개본, 새판), []);
  // 봉인이 없던 때의 공개본도 명세를 건드리지 않는 공개는 막지 않는다
  const 옛공개본 = 판(파일들, 커밋('a'), { 손댐: ({ seal, ...m }) => m });
  assert.deepEqual(걸림(옛공개본, { 'path/app/assets/a.webp': 파일들['assets/a.webp'] }), []);
});

test('이번 공개가 손대지 않은 어긋남은 남의 공개를 막지 않는다', () => {
  const 어긋난 = { ...공개본, 'path/app/index.html': 바이트('<title>전부터 다른 첫 쪽</title>\n') };
  assert.deepEqual(걸림(어긋난, { 'index.html': '홈', 'path/vr/index.html': '다른 앱', 'path/application/x.html': '이름이 비슷한 폴더' }), []);
  assert.deepEqual(걸림(어긋난, { 'path/app/명세에 없는 파일.txt': '새 파일' }), []);
  assert.deepEqual(걸림(어긋난, { 'path/app/assets/a.webp': 파일들['assets/a.webp'] }), [], '손댄 파일만 본다');
  // 꼬리표만 갈린 첫 쪽도 손댄 것이다. 공개 도구는 명세를 함께 올리지 않는 공개에서 묶음 안 꼬리표를 갈지 않으니, 갈린 채로 오면 명세와 어긋나 막는다(4차 교차 검수 GA1)
  assert.match(걸림(공개본, { 'assets/v13/og/path-app.jpg': '새 그림', 'path/app/index.html': '<title>꼬리표만 바뀜</title>\n' }, { 토큰: ['path/app/index.html'] }).join(), /^index\.html: 올린 뒤의 파일이 명세와 다르다\(index\.html\)/);
  // 명세까지 올리는 공개에서 꼬리표가 갈리면 명세와 어긋나므로 막는다
  assert.match(걸림(공개본, { ...판({ ...파일들, 'app.mjs': '새 앱' }), 'path/app/index.html': '<title>꼬리표만 바뀜</title>\n' }, { 토큰: ['path/app/index.html'] }).join(), /다르다\(index\.html\)/);
  assert.deepEqual(걸림({ 'path/app/index.html': 바이트('명세가 없던 때의 앱') }, { 'path/app/index.html': '명세가 없던 때의 앱을 고침' }), []);
  const 못읽는 = { ...공개본, 'path/app/build-manifest.json': 바이트('{') };
  assert.deepEqual(걸림(못읽는, { 'path/app/index.html': '고침' }), [], '전부터 못 읽는 명세는 이 공개의 탓이 아니다');
});

test('명세만 지우는 공개는 막고, 폴더째 지우는 것은 막지 않는다', () => {
  assert.match(걸림(공개본, { 'path/app/build-manifest.json': null }).join(), /^build-manifest\.json: 명세만 사라지고 app\.mjs은 남는다/);
  assert.match(걸림(공개본, { 'path/app/build-manifest.json': null, 'path/app/app.mjs': null, 'path/app/index.html': null }).join(), /assets\/a\.webp은 남는다/);
  assert.deepEqual(걸림(공개본, Object.fromEntries(Object.keys(공개본).map((p) => [p, null]))), []);
});

test('명세 없이 묶음 폴더에 올리는 것은 명세가 없던 때의 앱을 고칠 때뿐이다(4차 교차 검수 GB5)', () => {
  // 통째로 지운 폴더에 옛 화면을 명세 없이 되살리면 바탕 검사도 건너뛰고, 다음 자료 확인은 명세를 받지 못한다. 처음 여는 폴더도 같다
  const 되살림 = { 'path/app/index.html': '<title>지우기 전 첫 쪽</title>\n', 'path/app/app.mjs': 'export const 겉 = "지우기 전";\n' };
  for (const 마지막 of [커밋('b'), '']) assert.match(걸림({}, 되살림, { 마지막 }).join(), /^index\.html: 명세 없이 묶음 폴더에 파일을 올린다.*공개판짓기\.mjs/, 마지막 || '처음 여는 폴더');
  // 명세와 그 파일을 모두 지우면서 명세에 없던 파일을 올려도 명세 없는 폴더가 된다
  assert.match(걸림(공개본, { ...Object.fromEntries(Object.keys(공개본).map((p) => [p, null])), 'path/app/new.html': '새 쪽' }).join(), /^new\.html: 명세 없이 묶음 폴더에 파일을 올린다/);
  // 명세가 없던 때의 앱을 고치는 것은 전부터 있던 어긋남이다
  assert.deepEqual(걸림({ 'path/app/index.html': 바이트('명세가 없던 때의 앱') }, { 'path/app/index.html': '명세가 없던 때의 앱을 고침' }), []);
  // 옛 파일 하나를 지우거나 고치는 김에 없던 파일을 더하면 막는다. 지운 옛 파일이 있다고 새 앱을 통째로 들이지 않는다(5차 교차 검수 GB3)
  const 옛앱 = { 'path/app/old.html': 바이트('옛 쪽'), 'path/app/index.html': 바이트('옛 첫 쪽') };
  assert.match(걸림({ 'path/app/old.html': 바이트('옛 쪽') }, { 'path/app/old.html': null, 'path/app/index.html': '새 첫 쪽', 'path/app/app.mjs': '새 앱' }).join(), /^index\.html: 명세 없이 묶음 폴더에 파일을 올린다/);
  assert.match(걸림(옛앱, { 'path/app/index.html': '옛 첫 쪽 고침', 'path/app/app.mjs': '새 앱' }).join(), /^app\.mjs: 명세 없이 묶음 폴더에 파일을 올린다/);
  assert.deepEqual(걸림(옛앱, { 'path/app/old.html': null, 'path/app/index.html': '옛 첫 쪽 고침' }), [], '옛 파일을 지우고 고치기만 하면 받는다');
});

test('같은 판: 글 파일은 줄 끝만 다른 것도 같은 판이고 바이너리는 글자까지 같아야 한다', () => {
  for (const b of ['a\nb\n', 'a\r\nb\r\n', 'a\r\nb\n']) assert.equal(같은판(바이트(b), sha('a\nb\n')), true);
  assert.equal(같은판(바이트('a\nb\n'), sha('a\r\nb\r\n')), true);
  assert.equal(같은판(바이트('a\nb'), sha('a\nb\n')), false);
  assert.equal(같은판(Buffer.from([0, 10]), sha(Buffer.from([0, 13, 10]))), false);
  assert.equal(crlf(Buffer.from([0, 10])), null);
  assert.deepEqual([String(crlf(바이트('한\n글\r\n'))), String(crlf(바이트('한\r\n글\n'), '\n'))], ['한\r\n글\r\n', '한\n글\n']);
});
