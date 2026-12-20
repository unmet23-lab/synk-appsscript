'use strict';
// 공개 도구(tools/공개.js)의 미리 보기다. 무엇을 올릴지 고르고, 후보를 검사하고, 후보 폴더를 쓰는 길을 본다. 실제 올리기는 부르지 않는다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { 도구, 쓰기, 새공개본, 종류들 } = require('./lib/공개판.cjs');

test('미리 보기: 공개본 + 내 파일만 · 같은 파일과 줄끝만 다른 파일은 뺀다 · 원격은 그대로 · 사본은 bare', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': 'A\n', 'b.txt': 'B\n', 'c.txt': 'C1\nC2\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': 'A2\n', 'b.txt': 'B\n', 'c.txt': 'C1\r\nC2\r\n', 'new/d.txt': 'D\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt', 'b.txt', 'c.txt', 'new/d.txt'] }));
  assert.equal(r.결과, '미리 보기');
  assert.deepEqual(종류들(r), { 'a.txt': '바꿈', 'new/d.txt': '새' });
  assert.match(r.건너뜀.find((x) => x.경로 === 'b.txt').이유, /이미 공개본과 같다/);
  assert.match(r.건너뜀.find((x) => x.경로 === 'c.txt').이유, /줄끝만 다르다/);
  assert.match(r.계획, /^[0-9a-f]{12}$/);
  assert.equal(공.머리(), 공.바탕, '미리 보기는 push하지 않는다');
  assert.equal(execFileSync('git', ['--git-dir', 공.사본, 'rev-parse', '--is-bare-repository'], { encoding: 'utf8' }).trim(), 'true');
  const 다시 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt', 'b.txt', 'c.txt', 'new/d.txt'] }));
  assert.equal(다시.계획, r.계획, '같은 입력·같은 공개본이면 계획 해시가 같다');
  const 줄끝도 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['c.txt'], 줄끝도: true }));
  assert.deepEqual(종류들(줄끝도), { 'c.txt': '바꿈' });
});

test('기준 없이 폴더를 주면 목록만 보이고 멈춘다(--전부면 미리 보기)', async (t) => {
  const 공 = 새공개본(t, { 'site/a.css': 'a{}\n', 'site/b.css': 'b{}\n', 'site/live.css': 'live{}\n' });
  const 빌드 = 공.로컬('빌드', { 'a.css': 'a{color:red}\n', 'b.css': 'b{}\n' });
  const r = await 도구.올리기(공.옵션({ 원본: 빌드, 공개폴더: 'site', 항목: ['.'] }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /목록만/);
  assert.deepEqual(종류들(r), { 'site/a.css': '바꿈' });
  assert.ok(r.알림.some((x) => /공개본에만 있는 파일 1개/.test(x.이유)));
  const 전부 = await 도구.올리기(공.옵션({ 원본: 빌드, 공개폴더: 'site', 항목: ['.'], 전부: true }));
  assert.equal(전부.결과, '미리 보기');
});

test('도구 이름: 후보의 check.mjs 규칙·MP3 태그·그림 제작 표시·더한 줄의 AI 이름을 막는다(--허용은 AI 이름만)', async (t) => {
  const 공 = 새공개본(t, { 'app.js': '// 기존 주석: gemini 이야기\nconst a = 1;\n', 'pulse/index.html': '<p>모델</p>\n' });
  const 로컬 = 공.로컬('빌드', {
    'lab/index.html': '<p>금지낱말로 만든 노래</p>\n',
    'privacy/index.html': '<p>처리 위탁: 금지낱말 주식회사</p>\n',
    'song.mp3': Buffer.concat([Buffer.from('ID3\u0003\u0000'), Buffer.from('TSSE Made with Suno', 'latin1'), Buffer.alloc(64)]),
    'pic.png': Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), Buffer.from('caBX c2pa.manifest', 'latin1')]),
    'app.js': '// 기존 주석: gemini 이야기\nconst a = 1;\n// see https://claude.ai/x\n',
    'pulse/index.html': '<p>모델</p>\n<p>AI로 만든 모델입니다</p>\n',
    'lab2/index.html': '<p>AI로 만든 그림</p>\n',
    'builds/manual/view.js': 'const 안내 = "계속 쓸 때는 ChatGPT와 Claude는 프로젝트의 지침, Gemini는 스킬";\n',
  });
  const 항목 = ['lab/index.html', 'privacy/index.html', 'song.mp3', 'pic.png', 'app.js', 'pulse/index.html', 'lab2/index.html', 'builds/manual/view.js'];
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목 }));
  assert.equal(r.결과, '걸림');
  assert.equal(r.규칙출처, '.github/site-check/check.mjs', '배포 점검 규칙을 후보의 check.mjs에서 읽는다');
  assert.ok(r.알림.some((x) => x.검사 === '도구 이름' && /사본과 다르다/.test(x.이유)), 'check.mjs 목록이 도구 사본과 다르면 알린다');
  const 걸린 = (p) => r.걸림.filter((x) => x.경로 === p).map((x) => x.검사);
  assert.deepEqual(걸린('lab/index.html'), ['도구 이름'], '도구에 든 사본 목록에 없는 낱말도 check.mjs 목록으로 잡는다');
  assert.deepEqual(걸린('privacy/index.html'), [], '처리 위탁 업체를 적는 페이지는 점검처럼 뺀다');
  assert.deepEqual(걸린('song.mp3'), ['도구 이름']);
  assert.deepEqual(걸린('pic.png'), ['제작 표시']);
  assert.deepEqual(걸린('app.js'), ['AI 이름'], '더한 줄만 본다(이미 있던 줄의 이름은 다른 검사 몫)');
  assert.deepEqual(걸린('pulse/index.html'), [], 'PULSE 가상 모델 고지는 남긴다');
  assert.deepEqual(걸린('lab2/index.html'), ['AI 이름']);
  assert.deepEqual(걸린('builds/manual/view.js'), [], 'AI 도구 사용법이 내용인 맞춤 도구 페이지는 AI 이름 검사에서 뺀다');
  assert.equal(공.머리(), 공.바탕);

  const 허용 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['app.js', 'song.mp3'], 허용: ['app.js', 'song.mp3'] }));
  assert.deepEqual(허용.걸림.map((x) => `${x.경로}:${x.검사}`), ['song.mp3:도구 이름'], '배포 점검 규칙은 --허용으로 넘기지 않는다');
  assert.ok(허용.알림.some((x) => x.경로 === 'app.js' && /--허용으로 넘김/.test(x.이유)));
});

test('공개 경로·제작 자료·저장 용량: 밑줄 폴더·qa/·-original 그림·큰 파일은 막고 Jekyll 머리말은 알린다', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '<p>홈</p>\n' });
  const 로컬 = 공.로컬('빌드', {
    '_shared/x.js': 'export {}\n', 'try/racing/qa/play.cjs': '//\n', 'art/mongle-original.png': Buffer.from([1, 0, 1]),
    'notes/README.md': '# 안내\n', 'feed.xml': '---\ntitle: x\n---\n<rss/>\n', 'big.bin': Buffer.alloc(100, 1), 'mid.bin': Buffer.alloc(50, 1),
  });
  const 항목 = ['_shared/x.js', 'try/racing/qa/play.cjs', 'art/mongle-original.png', 'notes/README.md', 'feed.xml', 'big.bin', 'mid.bin'];
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목, 한도: { 파일: 60, 파일경고: 45 } }));
  const 걸린 = r.걸림.map((x) => `${x.경로}:${x.검사}`).sort();
  assert.deepEqual(걸린, ['_shared/x.js:공개 경로', 'art/mongle-original.png:제작 자료', 'big.bin:저장 용량', 'try/racing/qa/play.cjs:제작 자료']);
  const 알린 = r.알림.map((x) => `${x.경로 || ''}:${x.검사}`);
  for (const a of ['feed.xml:공개 경로', 'mid.bin:저장 용량']) assert.ok(알린.includes(a), a);
  assert.ok(!알린.includes('notes/README.md:공개 경로'), '머리말 없는 .md는 그대로 나가니 알리지 않는다');
  const 허용 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['art/mongle-original.png'], 허용: ['art/mongle-original.png'] }));
  assert.equal(허용.결과, '미리 보기');
});

test('후보폴더: 이 도구가 써 둔 폴더면 다시 쓰고, 다른 파일이 섞였으면 멈춘다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n', 'b.txt': 'b\n' });
  const 후보 = 공.후보폴더();
  assert.equal((await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt', 'b.txt'], 후보폴더: 후보 }))).결과, '미리 보기');
  const 다시 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 후보폴더: 후보 }));
  assert.equal(다시.결과, '미리 보기');
  assert.ok(!fs.existsSync(path.join(후보, 'b.txt')), '전에 쓴 후보를 비우고 다시 쓴다');
  쓰기(후보, '남의파일.txt', 'x');
  const 막힘 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 후보폴더: 후보 }));
  assert.equal(막힘.결과, '멈춤');
  assert.ok(fs.existsSync(path.join(후보, '남의파일.txt')), '남의 파일은 지우지 않는다');
});
