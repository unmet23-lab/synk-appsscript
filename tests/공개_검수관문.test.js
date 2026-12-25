'use strict';
// 공개 도구(tools/공개.js)가 검수를 다루는 길이다. 깨 본 기록은 막지 않고 커밋 글에 적으며, --검수에 적은 이름의 기록이 없으면 멈춘다.
// 고치지 않은 흠이 그대로 나갈 때 멈추는 판정은 tests/검수.test.mjs가 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { REPO, 도구, 속, 쓰기, 새공개본 } = require('./lib/공개판.cjs');

/** 이 시험 동안만 검수 기록 자리를 바꾸고, 기록 하나를 써 주는 함수를 돌려준다. */
function 기록자리(t, 공) {
  const 앞 = process.env.SYNK_REVIEW_HOME, 때 = new Date().toISOString();
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_REVIEW_HOME; else process.env.SYNK_REVIEW_HOME = 앞; });
  process.env.SYNK_REVIEW_HOME = path.join(공.뿌리, '기록');
  return (이름, 끝, 덧) => 쓰기(process.env.SYNK_REVIEW_HOME, `${이름}/기록.json`, JSON.stringify({ 이름, 만든때: 때, 회차: [{ 때, 끝, 눈들: [] }], 지적: [], ...덧 }));
}

test('검수: 깨 본 기록이 없어도 나가고, 어떤 검수를 거쳤는지는 도구가 커밋 글에 적는다', async t => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'a.txt': '새\n' }), 항목: ['a.txt'] });
  const 미리 = await 도구.올리기(입력);
  assert.equal(미리.결과, '미리 보기');
  assert.equal(미리.검수.줄, '깨 보지 않고 나감');
  const 나감 = await 도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: '글자 하나 고침', 검수없이: '글자만 고침', 받기: async () => ({ 상태: 200, 버퍼: Buffer.from('새\n'), 머리: '' }) });
  assert.equal(나감.결과, '올림', JSON.stringify(나감.이유));
  assert.match(공.og('log', '-1', '--format=%B', 'main').toString(), /^글자 하나 고침\n\n검수: 깨 보지 않고 나감\. 글자만 고침/);
});

test('검수: --검수에 적은 이름의 기록이 없으면 미리 보기부터 알리고 멈추며, 있으면 그 이름을 커밋 글에 남기고 나간다', async t => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' }), 기록 = 기록자리(t, 공);
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'a.txt': '새\n' }), 항목: ['a.txt'] });
  const 미리 = await 도구.올리기({ ...입력, 검수: 'text-fix' });
  assert.equal(미리.결과, '미리 보기');
  assert.match(속.올리기글(미리, ['올리기', 'a.txt', '--검수', 'text-fix']), /검수: 「text-fix」이라는 검수 기록이 없다\. 이름은 node tools\/검수\.mjs 보기로 본다/);
  const 실행 = { ...입력, 실행: true, 계획: 미리.계획, 메시지: '글자 하나 고침', 받기: async () => ({ 상태: 200, 버퍼: Buffer.from('새\n'), 머리: '' }) };
  // 예전 검수묶음의 이름과 폴더 경로도 새 기록이 아니니 똑같이 멈춘다
  for (const 이름 of ['text-fix', 'Text-Fix-r2', path.join(공.뿌리, 'review')]) {
    const 없음 = await 도구.올리기({ ...실행, 검수: 이름 });
    assert.equal(없음.결과, '멈춤', 이름);
    assert.match(없음.이유, /이라는 검수 기록이 없다.*--검수없이 "<까닭>"을 쓴다/, 이름);
  }
  assert.equal(공.머리(), 공.바탕);
  기록('text-fix', 공.바탕, { 파일들: ['tools/다른것.js'], 닫음: { 때: new Date().toISOString(), 나무: 공.바탕, 바탕: 공.바탕 } });
  const 나감 = await 도구.올리기({ ...실행, 검수: 'text-fix' });
  assert.equal(나감.결과, '올림', JSON.stringify(나감.이유));
  assert.equal(공.og('log', '-1', '--format=%B', 'main').toString().trim(), '글자 하나 고침\n\n검수: 깨 보지 않고 나감(--검수 text-fix)', '그 기록이 이번에 나가는 파일을 본 것이 아니면 그대로 드러난다');
});

test('검수: 도구가 ?v= 꼬리표를 고쳐 넣어도, 고치지 않은 흠이 든 원고가 그대로 나가려 하면 멈춘다', async t => {
  const 깃 = (...a) => require('node:child_process').execFileSync('git', ['-C', REPO, ...a], { maxBuffer: 1 << 26 });
  const 쪽 = 'experiences/path-reserve/index.html', 꾸밈 = 'experiences/path-reserve/style.css', 쪽글 = 깃('cat-file', 'blob', `HEAD:${쪽}`), 꾸밈글 = 깃('cat-file', 'blob', `HEAD:${꾸밈}`);
  const 공 = 새공개본(t, { 'index.html': 쪽글, 'style.css': 꾸밈글 }), 기록 = 기록자리(t, 공);
  기록('path-reserve', 깃('rev-parse', 'HEAD').toString().trim(), { 파일들: [쪽, 꾸밈],
    지적: [{ 번호: 'G-1', 제목: '예약이 두 번 들어간다', 곳: `${쪽}:66`, 판정: '이번에깨짐', 얼마나: '가끔', 상태: '열림' }] });
  const 원본 = 공.로컬('사본/experiences/path-reserve', { 'index.html': 쪽글, 'style.css': Buffer.concat([꾸밈글, Buffer.from('\n.x{color:red}\n')]) });
  const 미리 = await 도구.올리기(공.옵션({ 원본, 항목: ['index.html', 'style.css'] }));
  assert.equal(미리.결과, '미리 보기');
  assert.match(String(미리.검수.사유), /예약이 두 번 들어간다/);
  for (const 덧 of [{ 검수: 'path-reserve' }, { 검수없이: '시험' }]) {
    const 막힘 = await 도구.올리기(공.옵션({ 원본, 항목: ['index.html', 'style.css'], 실행: true, 계획: 미리.계획, 메시지: 'x', ...덧 }));
    assert.equal(막힘.결과, '멈춤', '어느 깃발을 적어도 열린 흠이 그대로면 나가지 않는다');
    assert.match(막힘.이유, /예약이 두 번 들어간다/);
  }
  assert.equal(공.머리(), 공.바탕);
  // 고친 글로 후보를 지은 뒤에는, 그사이 원고가 되돌아가도 나가는 것은 고친 글이다
  const 고친글 = Buffer.concat([쪽글, Buffer.from('<!-- 고침 -->\n')]);
  쓰기(원본, 'index.html', 고친글);
  const 고친 = 공.옵션({ 원본, 항목: ['index.html'], 검수: 'path-reserve' }), 둘째 = await 도구.올리기(고친);
  const 나감 = await 도구.올리기({ ...고친, 실행: true, 계획: 둘째.계획, 메시지: '예약 쪽을 고침', _밀기전: async () => 쓰기(원본, 'index.html', 쪽글), 받기: async () => ({ 상태: 200, 버퍼: 고친글, 머리: '' }) });
  assert.equal(나감.결과, '올림', JSON.stringify(나감.이유));
  assert.equal(공.og('log', '-1', '--format=%B', 'main').toString().trim(), '예약 쪽을 고침\n\n검수: 깨보기 path-reserve 닫지 않고 나감');
});

test('후보 폴더: 자동으로 꼬리표를 간 파일, 지운 파일, 모드까지 이번에 나가는 것이 후보.json에 모두 적힌다', async t => {
  const 공 = 새공개본(t, { 'app.css': 'a{}\n', 'index.html': '<link href="app.css?v=1111">\n', 'gone.txt': '없앨 것\n' });
  const 후보 = 공.후보폴더();
  await 도구.올리기(공.옵션({ 원본: 공.로컬('build', { 'app.css': 'a{color:red}\n' }), 항목: ['app.css'], 지움: ['gone.txt'], 후보폴더: 후보 }));
  const manifest = JSON.parse(fs.readFileSync(path.join(후보, '후보.json')));
  assert.equal(manifest.종류, 'synk.im');
  assert.deepEqual(manifest.항목.map(x => x.경로).sort(), ['app.css', 'gone.txt', 'index.html']);
  assert.deepEqual(manifest.항목.find(x => x.경로 === 'gone.txt'), { 경로: 'gone.txt', 종류: '지움', sha256: null, 모드: null });
  assert.equal(manifest.항목.find(x => x.경로 === 'index.html').모드, '100644');
});
