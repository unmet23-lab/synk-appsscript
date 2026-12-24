'use strict';
// 공개 도구(tools/공개.js)가 검수를 다루는 길이다. 깨 본 기록은 막지 않고 커밋 글에 적으며, 예전 검수묶음을 준 공개는 검수한 소스와 후보가 그대로인지 본다.
// 고치지 않은 흠이 그대로 나갈 때 멈추는 판정은 tests/검수.test.mjs가 본다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { REPO, 원도구, 검수증거, 쓰기, 새공개본, 실행 } = require('./lib/공개판.cjs');

test('검수: 깨 본 기록이 없어도 나가고, 어떤 검수를 거쳤는지는 도구가 커밋 글에 적는다', async t => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n' });
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'a.txt': '새\n' }), 항목: ['a.txt'] });
  const 미리 = await 원도구.올리기(입력);
  assert.equal(미리.결과, '미리 보기');
  assert.equal(미리.검수.줄, '깨 보지 않고 나감');
  const 없음 = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수: path.join(공.뿌리, '없는검수') });
  assert.equal(없음.결과, '멈춤', '예전 검수 이름을 줬는데 그 검수가 없으면 멈춘다');
  assert.equal(공.머리(), 공.바탕);
  const 나감 = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: '글자 하나 고침', 검수없이: '글자만 고침', 받기: async () => ({ 상태: 200, 버퍼: Buffer.from('새\n'), 머리: '' }) });
  assert.equal(나감.결과, '올림', JSON.stringify(나감.이유));
  assert.match(공.og('log', '-1', '--format=%B', 'main').toString(), /^글자 하나 고침\n\n검수: 깨 보지 않고 나감\. 글자만 고침/);
});

test('검수: 도구가 ?v= 꼬리표를 고쳐 넣어도, 고치지 않은 흠이 든 원고가 그대로 나가려 하면 멈춘다', async t => {
  const 깃 = (...a) => require('node:child_process').execFileSync('git', ['-C', REPO, ...a], { maxBuffer: 1 << 26 });
  const 쪽 = 'experiences/path-reserve/index.html', 꾸밈 = 'experiences/path-reserve/style.css', 쪽글 = 깃('cat-file', 'blob', `HEAD:${쪽}`), 꾸밈글 = 깃('cat-file', 'blob', `HEAD:${꾸밈}`);
  const 공 = 새공개본(t, { 'index.html': 쪽글, 'style.css': 꾸밈글 }), 때 = new Date().toISOString(), 앞 = process.env.SYNK_REVIEW_HOME;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_REVIEW_HOME; else process.env.SYNK_REVIEW_HOME = 앞; });
  process.env.SYNK_REVIEW_HOME = path.join(공.뿌리, '기록');
  쓰기(process.env.SYNK_REVIEW_HOME, 'path-reserve/기록.json', JSON.stringify({ 이름: 'path-reserve', 만든때: 때, 파일들: [쪽, 꾸밈], 회차: [{ 때, 끝: 깃('rev-parse', 'HEAD').toString().trim(), 눈들: [] }],
    지적: [{ 번호: 'G-1', 제목: '예약이 두 번 들어간다', 곳: `${쪽}:66`, 판정: '이번에깨짐', 얼마나: '가끔', 상태: '열림' }] }));
  const 원본 = 공.로컬('사본/experiences/path-reserve', { 'index.html': 쪽글, 'style.css': Buffer.concat([꾸밈글, Buffer.from('\n.x{color:red}\n')]) });
  const 미리 = await 원도구.올리기(공.옵션({ 원본, 항목: ['index.html', 'style.css'] }));
  assert.equal(미리.결과, '미리 보기');
  assert.match(String(미리.검수.사유), /예약이 두 번 들어간다/);
  // 고친 글로 후보를 지은 뒤에는, 그사이 원고가 되돌아가도 나가는 것은 고친 글이다
  const 고친글 = Buffer.concat([쪽글, Buffer.from('<!-- 고침 -->\n')]);
  쓰기(원본, 'index.html', 고친글);
  const 고친 = 공.옵션({ 원본, 항목: ['index.html'] }), 둘째 = await 원도구.올리기(고친);
  const 나감 = await 원도구.올리기({ ...고친, 실행: true, 계획: 둘째.계획, 메시지: '예약 쪽을 고침', 검수없이: '시험', _밀기전: async () => 쓰기(원본, 'index.html', 쪽글), 받기: async () => ({ 상태: 200, 버퍼: 고친글, 머리: '' }) });
  assert.equal(나감.결과, '올림', JSON.stringify(나감.이유));
});

test('검수 관문: 고객 index.html을 내부라고 적어 검수를 생략할 수 없고 정상 화면 증거는 반영한다', async t => {
  const 공 = 새공개본(t, { 'index.html': '<main>시작</main>\n' });
  const 새 = '<main><h1>학습 시작</h1><a href="/join/">가입하고 계속</a></main>\n';
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'index.html': 새 }), 항목: ['index.html'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const { 준비하기, 검수확인 } = await import(require('node:url').pathToFileURL(path.join(REPO, 'tools/검수묶음.mjs')));
  const 내부 = path.join(공.뿌리, 'internal-review');
  await 준비하기({ 이름: 'internal-review', 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: 내부,
    종류: '화면', 예외: '내부', 대상: 'index.html', 사유: '운영 확인' });
  assert.equal(검수확인(내부, { 저장소: 공.작업 }).통과, true, '내부 도구용 공통 후검수 정책 자체는 유지한다');
  const 실행 = { ...입력, 실행: true, 계획: 미리.계획, 메시지: 'Publish learning entry' };
  const 막힘 = await 원도구.올리기({ ...실행, 검수: 내부 });
  assert.equal(막힘.결과, '멈춤');
  assert.match(막힘.이유, /synk\.im 공개 후보에는 내부 예외/);
  assert.equal(공.머리(), 공.바탕, '검수자 응답 없는 내부 표기로는 공개 저장소를 바꾸지 않는다');
  const 정상 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'screen-review') });
  const 반영 = await 원도구.올리기({ ...실행, 검수: 정상, 받기: async () => ({ 상태: 200, 버퍼: Buffer.from(새), 머리: '' }) });
  assert.equal(반영.결과, '올림', '실제 Argon→Fable 응답 schema와 입력 증명을 갖춘 정상 경로는 통과한다');
  assert.equal(공.파일('index.html').toString(), 새);
});

test('검수 관문: 검수한 소스 변경과 새 계획의 후보 바이트 변경을 각각 막는다', async t => {
  const 공 = 새공개본(t, { 'source.txt': '원천 옛\n', 'a.txt': '옛\n' });
  쓰기(공.작업, 'source.txt', '검수할 원천\n');
  const 빌드 = 공.로컬('build', { 'a.txt': '새\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 빌드, 항목: ['a.txt'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'review') });
  쓰기(공.작업, 'source.txt', '검수 뒤 소스 변경\n');
  const 소스 = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수 });
  assert.equal(소스.결과, '멈춤');
  쓰기(공.작업, 'source.txt', '검수할 원천\n');
  쓰기(빌드, 'a.txt', '다른 최종 바이트\n');
  const 새계획 = await 원도구.올리기({ ...입력, 후보폴더: undefined });
  const 다름 = await 원도구.올리기({ ...입력, 실행: true, 계획: 새계획.계획, 메시지: 'x', 검수 });
  assert.equal(다름.결과, '멈춤');
  assert.match(다름.이유, /최종 바이트/);
  assert.equal(공.머리(), 공.바탕);
});

test('검수 관문: 자동 토큰 파일·삭제·모드를 포함한 최종 후보 전체가 검수에 있어야 한다', async t => {
  const 공 = 새공개본(t, { 'app.css': 'a{}\n', 'index.html': '<link href="app.css?v=1111">\n', 'gone.txt': '없앨 것\n' });
  const 후보 = 공.후보폴더();
  const 입력 = 공.옵션({ 원본: 공.로컬('build', { 'app.css': 'a{color:red}\n' }), 항목: ['app.css'], 지움: ['gone.txt'], 후보폴더: 후보 });
  const 미리 = await 원도구.올리기(입력);
  const manifest = JSON.parse(fs.readFileSync(path.join(후보, '후보.json')));
  assert.equal(manifest.종류, 'synk.im');
  assert.deepEqual(manifest.항목.find(x => x.경로 === 'gone.txt'), { 경로: 'gone.txt', 종류: '지움', sha256: null, 모드: null });
  assert.equal(manifest.항목.find(x => x.경로 === 'index.html').모드, '100644');
  // 불완전한 후보를 검수한 경우: 검수 자체가 정상 완료돼도 실제 공개 범위와 다르다.
  manifest.항목 = manifest.항목.filter(x => x.경로 !== 'index.html');
  fs.writeFileSync(path.join(후보, '후보.json'), JSON.stringify(manifest));
  const 검수 = await 검수증거({ 저장소: 공.작업, 바탕: 공.바탕, 배포후보: 후보, 폴더: path.join(공.뿌리, 'review') });
  const r = await 원도구.올리기({ ...입력, 실행: true, 계획: 미리.계획, 메시지: 'x', 검수 });
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /최종 바이트/);
  assert.equal(공.머리(), 공.바탕);
});
