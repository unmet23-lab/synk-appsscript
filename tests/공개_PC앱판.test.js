'use strict';
// 공개 도구(tools/공개.js)가 올릴 쪽의 PC 앱 판 번호 줄을 라이브 피드에 맞추는 길이다. 피드를 함께 올리는 시험은 _피드 조각에 있다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 원도구, 도구, 속, 글, 새공개본, 후보읽기 } = require('./lib/공개판.cjs');
const { PC공개, PC주소, PC태그, PC피드, PC홈, PC솔리오, PCllms, PC쪽들, PC판내기, PC항목 } = require('./lib/공개PC앱판.cjs');

test('PC 앱 판 번호 줄: 옛 판 원고를 다시 올려도 판 번호 줄만 라이브 피드로 맞추고 나머지는 원고대로 — 올린 뒤에도 판이 되돌아가지 않는다', async (t) => {
  const 공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  // 원고: 0.5.97 때 지은 쪽에 홈 제목 · 솔리오 소개 · llms 한 줄을 고쳤다
  const 원고 = 공.로컬('원고', { 'index.html': PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '새 제목' }),
    'shift/solio/index.html': PC솔리오({ v: '0.5.97', 바닥: '2026-12-16', 소개: '새 소개' }), 'llms.txt': PCllms({ v: '0.5.97', 덧: '- 새 줄\n' }) });
  // 그사이 PC 앱 공개가 이튿날 0.5.99를 냈다 — planSite가 판 번호 줄, 홈 소식 날짜, 바닥 기준일을 고친다(본 쪽 모양이 planSite의 결과와 같은지도 함께 본다)
  PC판내기(공, '0.5.99');
  assert.equal(공.파일('index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-17' }));
  assert.equal(공.파일('shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-17' }));
  assert.equal(공.파일('llms.txt').toString('utf8'), PCllms({ v: '0.5.99' }));

  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 원고, 항목: PC항목, 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  // 판 번호 줄(주소 · Preview 글 · data-platform-version · 홈 소식의 PC 앱 줄)은 0.5.99, 바닥 기준일과 내 고침은 원고 그대로
  assert.equal(후보읽기(후보, 'index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-16', 제목: '새 제목' }));
  assert.equal(후보읽기(후보, 'shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-16', 소개: '새 소개' }));
  assert.equal(후보읽기(후보, 'llms.txt').toString('utf8'), PCllms({ v: '0.5.99', 덧: '- 새 줄\n' }));
  const 방법 = Object.fromEntries(r.항목.map((x) => [x.경로, x.방법]));
  assert.match(방법['index.html'], /PC 앱 판 번호 1줄을 공개본 피드\(0\.5\.99\)에 맞춤/);
  assert.match(방법['shift/solio/index.html'], /PC 앱 판 번호 3줄을/);
  assert.match(방법['llms.txt'], /PC 앱 판 번호 5줄을/);
  assert.ok(!r.알림.some((x) => x.검사 === 'PC 판 번호'), JSON.stringify(r.알림));
  const 덮음 = r.알림.find((x) => x.검사 === '덮어쓰기');
  assert.match(덮음.이유, /Publish unified Platform 0\.5\.99/);
  assert.match(덮음.이유, /PC 앱 판 번호 줄은 공개본 피드\(0\.5\.99\)에 맞춰 두었다/, '손으로 원고를 맞추러 가지 않게 알린다');

  // 실제로 올려도(검수 생략 운영과 같게) 라이브 판은 0.5.99 그대로, 내 고침은 실린다
  const 올림 = await 원도구.올리기(공.옵션({ 원본: 원고, 항목: PC항목, 실행: true, 계획: r.계획, 메시지: '홈 원고 다시 올림', 검수없이: '시험', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/, 올림.이유);
  assert.equal(공.파일('shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-16', 소개: '새 소개' }));
  assert.match(공.파일('index.html').toString('utf8'), /<b>PC 앱 Preview 0\.5\.99<\/b>/);
  assert.match(공.파일('llms.txt').toString('utf8'), /SYNK Platform Preview 0\.5\.99\n[\s\S]*- 새 줄\n$/);
  assert.equal(JSON.parse(공.파일(PC공개.FEED).toString('utf8')).version, '0.5.99', '피드는 건드리지 않는다');
});

test('PC 앱 판 번호 줄: 원고가 판 번호 줄만 옛 판이면(줄끝이 CRLF여도) 올릴 것이 없고, 같은 날 판은 planSite와 바이트까지 같다', async (t) => {
  const 공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  PC판내기(공, '0.5.98');
  const 옛 = PC쪽들('0.5.97', '2026-12-16', '2026-12-16');
  const 같은 = await 도구.올리기(공.옵션({ 원본: 공.로컬('원고', Object.fromEntries(PC항목.map((p) => [p, 옛[p]]))), 항목: PC항목 }));
  assert.equal(같은.결과, '올릴 것 없음', JSON.stringify(같은.항목));
  assert.deepEqual(같은.건너뜀.map((x) => x.이유), PC항목.map(() => 'PC 앱 판 번호 줄만 공개본과 달랐다(공개본 그대로)'), '맞춘 결과가 PC 앱 공개가 쓴 바이트와 같다');
  // Windows에서 git archive로 지은 원고(CRLF)도 판 번호 줄을 맞추면 줄끝만 다르다
  const crlf = await 도구.올리기(공.옵션({ 원본: 공.로컬('원고crlf', Object.fromEntries(PC항목.map((p) => [p, 옛[p].replace(/\n/g, '\r\n')]))), 항목: PC항목 }));
  assert.equal(crlf.결과, '올릴 것 없음');
  assert.ok(crlf.건너뜀.every((x) => /줄끝만 다르다/.test(x.이유)), JSON.stringify(crlf.건너뜀));
  // 판 번호 줄이 없는 쪽 · 목록 밖 쪽은 그대로 간다
  const 밖 = await 도구.올리기(공.옵션({ 원본: 공.로컬('밖', { 'about/index.html': '<p>PC 앱 Preview 0.5.97</p>\n' }), 항목: ['about/index.html'], 후보폴더: 공.후보폴더() }));
  assert.equal(밖.결과, '미리 보기');
  assert.equal(밖.항목[0].방법, '내 판');
});

test('PC 앱 판 번호 줄: 피드를 못 읽거나 쪽 모양이 달라 못 맞추면 알리고 내 판 그대로 — 피드가 없는 공개본은 조용히 그대로', async (t) => {
  const 공 = 새공개본(t, { ...PC쪽들('0.5.97', '2026-12-16', '2026-12-16'), [PC공개.FEED]: '{' });
  const 원고 = 공.로컬('원고', { 'llms.txt': PCllms({ v: '0.5.96', 덧: '- 새 줄\n' }) });
  const 깨진 = await 도구.올리기(공.옵션({ 원본: 원고, 항목: ['llms.txt'] }));
  assert.equal(깨진.항목[0].방법, '내 판');
  assert.ok(깨진.알림.some((x) => x.검사 === 'PC 판 번호' && /공개본 피드를 쓸 수 없어\(JSON 객체가 아니다\)/.test(x.이유)), JSON.stringify(깨진.알림));
  const 없는 = 새공개본(t, { 'llms.txt': PCllms({ v: '0.5.97' }) });
  const 조용 = await 도구.올리기(없는.옵션({ 원본: 원고, 항목: ['llms.txt'] }));
  assert.equal(조용.항목[0].방법, '내 판');
  assert.ok(!조용.알림.some((x) => x.검사 === 'PC 판 번호'));

  // 피드 모양 · 쪽 모양 · 글자 바이트
  const 읽기 = (v) => 속.PC피드읽기(글(v));
  assert.equal(읽기('{').문제, 'JSON 객체가 아니다');
  assert.equal(읽기('[]').문제, 'JSON 객체가 아니다');
  const 피드 = JSON.parse(PC피드('0.5.99'));
  assert.equal(읽기(JSON.stringify({ ...피드, version: '0.5' })).문제, '판(version)이 x.y.z 꼴이 아니다');
  assert.equal(읽기(JSON.stringify({ ...피드, releaseId: 'a"b' })).문제, 'releaseId가 판과 맞지 않는다(기대: platform-preview-0.5.99)');
  assert.equal(읽기(JSON.stringify({ ...피드, releaseId: 'platform-preview-0.5.98' })).문제, 'releaseId가 판과 맞지 않는다(기대: platform-preview-0.5.99)');
  assert.equal(읽기(JSON.stringify({ ...피드, publishedAt: undefined })).문제, '낸 시각(publishedAt)이 없다');
  const 세OS = '세 OS(win32-x64 · darwin-arm64 · darwin-x64) 항목이 하나씩 있지 않다', 남주소 = '내려받기 주소가 이 판 릴리스의 파일이 아니다';
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.slice(1) })).문제, 세OS);
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [...피드.artifacts, null] })).문제, 세OS);
  // 교차 검수 r2 GA2: 글자가 아닌 OS 값(이어 붙이면 던지는 값)도 던지지 않고 문제로 알린다
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [{ ...피드.artifacts[0], platform: { toString: null } }, ...피드.artifacts.slice(1)] })).문제, 세OS);
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [{ ...피드.artifacts[0], arch: ['x64'] }, ...피드.artifacts.slice(1)] })).문제, 세OS);
  // 교차 검수 GA3: 같은 OS 항목이 겹치면 updateSiteText가 마지막 항목의 주소를 쓰므로 PC 앱 공개 도구(validateRelease)처럼 받지 않는다
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: [...피드.artifacts, { ...피드.artifacts[0], url: PC주소('0.5.99', 'missing.exe') }] })).문제, 세OS);
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: 'https://x/"><b>' })) })).문제, 남주소, '주소가 쪽 모양을 깨면 쓰지 않는다');
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: a.url.replace('-0.5.99-', '-0.5.98-') })) })).문제, 남주소, '파일 이름의 판이 다르다');
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: PC주소('0.5.98', 'win-x64.exe') })) })).문제, 남주소, '다른 판 릴리스의 파일이다');
  assert.equal(읽기(JSON.stringify({ ...피드, artifacts: 피드.artifacts.map((a, i) => (i ? a : { ...a, url: a.url.replace('.exe', '.dmg') })) })).문제, 남주소, 'Windows 파일이 exe가 아니다');
  assert.equal(읽기(PC피드('0.5.99')).문제, undefined, 'PC 앱 공개가 내는 피드는 받는다');
  // 교차 검수 GA4: 마크다운 링크의 태그 주소는 판 부분만 바꾸고 닫는 괄호와 문장 끝 마침표는 그대로 둔다(같은 판이면 바이트도 그대로)
  const 문서 = (v) => `- [판 안내](${PC태그(v)}).\n- 내려받기: ${PC태그(v)}, 끝\n`;
  assert.equal(PC공개.alignVersionLines(문서('0.5.98'), 피드, 'docs/platform.md'), 문서('0.5.99'));
  assert.equal(PC공개.alignVersionLines(문서('0.5.99'), 피드, 'docs/platform.md'), 문서('0.5.99'));
  const 판피드 = { 피드, 출처: '공개본 피드', 파일들: PC공개.VERSION_FILES, 맞추기: PC공개.alignVersionLines };
  const 알림 = [];
  assert.equal(속.판번호맞춤('index.html', Buffer.from([0xff, 0x0a]), 판피드, 알림), null);
  assert.match(알림.pop().이유, /UTF-8로 읽을 수 없는/);
  const 띄운소식 = PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16' }).replace('</li><li>', '</li> <li>');
  assert.equal(속.판번호맞춤('index.html', 글(띄운소식), 판피드, 알림), null);
  assert.match(알림.pop().이유, /판 번호 줄을 맞추지 못해\(Unexpected home news markup\)/);
  assert.equal(속.판번호맞춤('about/index.html', 글('Preview 0.5.97'), 판피드, 알림), null, '목록 밖 파일');
  assert.deepEqual(속.판번호맞춤('llms.txt', 글(PCllms({ v: '0.5.99' })), 판피드, 알림), { 버퍼: null, 줄: 0 }, '이미 맞는 파일은 맞춘 것으로 센다(덮어쓰기 덧글)');
  assert.deepEqual(알림, []);
});
