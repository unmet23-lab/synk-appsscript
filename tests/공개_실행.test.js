'use strict';
// 공개 도구(tools/공개.js)의 --실행이다. 계획이 같을 때만 커밋하고 push하는지, 그사이 남이 올린 것을 어떻게 다루는지 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, sha12, 글, 새공개본, 공개서버 } = require('./lib/공개판.cjs');

test('--실행: 계획이 같을 때만 별도 인덱스로 커밋·push하고, 공개 주소의 바이트를 끝까지 본다', async (t) => {
  const 옛 = 'a{}\n';
  const 공 = 새공개본(t, { 'app.css': 옛, 'index.html': `<link rel="stylesheet" href="/app.css?v=${sha12(글(옛))}">\n`, 'gone.txt': '지울 파일\n' });
  const 서버 = await 공개서버(t);
  const 새 = 'a{color:blue}\n';
  const 로컬 = 공.로컬('빌드', { 'app.css': 새 });
  const 입력 = { 원본: 로컬, 항목: ['app.css'], 지움: ['gone.txt'] };
  const 미리 = await 도구.올리기(공.옵션(입력));
  assert.equal(미리.결과, '미리 보기');

  const 틀린계획 = await 도구.올리기(공.옵션({ ...입력, 실행: true, 계획: '000000000000', 메시지: 'x' }));
  assert.equal(틀린계획.결과, '멈춤');
  assert.match(틀린계획.이유, /계획이 미리 보기와 다르다/);
  assert.equal(공.머리(), 공.바탕);

  // Pages가 새 판을 내준다고 친다
  서버.파일.set('app.css', 글(새));
  서버.파일.set('index.html', 글(`<link rel="stylesheet" href="/app.css?v=${sha12(글(새))}">\n`));
  const r = await 도구.올리기(공.옵션({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'Publish app.css\n\nSource: 시험', 주소: 서버.주소, 기다림: 0.1, 간격: 0.2 }));
  assert.equal(r.결과, '올림', JSON.stringify(r.확인));
  assert.equal(공.머리(), r.커밋);
  assert.equal(r.원격머리, r.커밋);
  assert.equal(공.og('rev-parse', `${r.커밋}^`).toString().trim(), 공.바탕, '부모는 미리 보기 때의 공개본');
  assert.equal(공.og('log', '-1', '--format=%an <%ae>|%s', r.커밋).toString().trim(), 'yuho <301381929+unmet23-lab@users.noreply.github.com>|Publish app.css');
  const 바뀜 = 공.og('diff-tree', '-r', '--no-renames', '--name-status', `${r.커밋}^`, r.커밋).toString().trim().split('\n').sort();
  assert.deepEqual(바뀜, ['D\tgone.txt', 'M\tapp.css', 'M\tindex.html']);
  assert.deepEqual({ 통과: r.확인.대조.통과, 같음: r.확인.대조.같음, 전체: r.확인.대조.전체 }, { 통과: true, 같음: 3, 전체: 3 }, '지운 파일은 404로 확인');

  // 확인이 오류로 끝나도(망이 끊김) push 결과와 커밋은 남는다
  const 로컬2 = 공.로컬('빌드2', { 'a.txt': '4\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['a.txt'] }));
  const 끊김 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['a.txt'], 실행: true, 계획: 미리2.계획, 메시지: 'x', 받기: () => { throw new Error('망 끊김'); } }));
  assert.equal(끊김.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), 끊김.커밋);
  assert.match(속.올리기글(끊김, []), /확인 중 오류\(push는 됐다\): 망 끊김/);
});

test('--실행: 그사이 남이 다른 파일을 올렸으면 새 판 위에, 내 경로를 고쳤으면 멈춘다', async (t) => {
  const 공 = 새공개본(t, { 'mine.txt': '1\n', 'other.txt': 'o\n' });
  const 로컬 = 공.로컬('빌드', { 'mine.txt': '2\n' });
  const 입력 = { 원본: 로컬, 항목: ['mine.txt'], 메시지: 'Publish mine' };
  const 미리 = await 도구.올리기(공.옵션(입력));
  const 남 = 공.올림({ 'other.txt': 'o2\n' });
  const r = await 도구.올리기(공.옵션({ ...입력, 실행: true, 계획: 미리.계획, 기다림: 0.01, 간격: 0.1 }));
  assert.match(r.결과, /^올림/);
  assert.equal(공.og('rev-parse', `${r.커밋}^`).toString().trim(), 남, '새 공개본 위에 얹는다');
  assert.equal(공.파일('other.txt').toString(), 'o2\n', '남의 변경을 지키고');
  assert.equal(공.파일('mine.txt').toString(), '2\n');

  const 로컬2 = 공.로컬('빌드2', { 'mine.txt': '3\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['mine.txt'] }));
  공.올림({ 'mine.txt': '남이 같은 파일을 고침\n' });
  const 머리 = 공.머리();
  const 멈춤 = await 도구.올리기(공.옵션({ 원본: 로컬2, 항목: ['mine.txt'], 실행: true, 계획: 미리2.계획, 메시지: 'x' }));
  assert.equal(멈춤.결과, '멈춤');
  assert.match(멈춤.이유, /계획이 미리 보기와 다르다/);
  assert.equal(공.머리(), 머리, '아무것도 올리지 않았다');
});
