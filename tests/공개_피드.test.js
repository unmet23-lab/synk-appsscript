'use strict';
// 공개 도구(tools/공개.js)로 피드를 함께 올리는 길이다. 업무 백업 피드는 공개된 판보다 높을 때만 덮고, PC 앱 피드는 판 번호 줄을 그 피드에 맞춘다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 원도구, 도구, 새공개본, 후보읽기 } = require('./lib/공개판.cjs');
const { PC공개, PC피드, PC홈, PC솔리오, PCllms, PC쪽들, PC판내기, PC항목 } = require('./lib/공개PC앱판.cjs');

test('업무 백업 피드의 판 — 실제 후보: 공개본보다 낮은 판 · 지움은 걸리고 높은 판은 실제로 올라간다', async (t) => {
  const F = 'desktop/releases/workbackup.json';
  const 피드 = (version) => JSON.stringify({ version, notes: '', platforms: {} }, null, 2) + '\n';
  const 공 = 새공개본(t, { [F]: 피드('0.7.2') });
  const 낮은 = await 도구.올리기(공.옵션({ 원본: 공.로컬('낮은', { 'workbackup.json': 피드('0.7.1') }), 공개폴더: 'desktop/releases', 항목: ['workbackup.json'], 허용: [F] }));
  assert.equal(낮은.결과, '걸림');
  assert.deepEqual(낮은.걸림.map((x) => `${x.경로}:${x.검사}`), [`${F}:피드 판`]);
  const 지움 = await 도구.올리기(공.옵션({ 지움: [F] }));
  assert.deepEqual(지움.걸림.map((x) => `${x.경로}:${x.검사}`), [`${F}:피드 판`]);
  assert.equal(공.머리(), 공.바탕, '걸리면 아무것도 올리지 않는다');
  const 높은원본 = 공.로컬('높은', { 'workbackup.json': 피드('0.7.3') });
  const 높은 = await 도구.올리기(공.옵션({ 원본: 높은원본, 공개폴더: 'desktop/releases', 항목: ['workbackup.json'] }));
  assert.deepEqual(높은.걸림, []);
  // 실제로 올린다(GPT publish-feed GA5)
  const 올림 = await 도구.올리기(공.옵션({ 원본: 높은원본, 공개폴더: 'desktop/releases', 항목: ['workbackup.json'], 실행: true, 계획: 높은.계획, 메시지: '피드 0.7.3', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/);
  assert.equal(JSON.parse(공.파일(F).toString('utf8')).version, '0.7.3');
});

test('PC 앱 판 번호 줄: 피드를 함께 올리면 그 피드로 맞추고(--만으로 피드를 빼면 공개본 피드), 3방향(--기준)은 판 번호 줄로 겹치지 않는다', async (t) => {
  const 공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  PC판내기(공, '0.5.98');
  // 교차 검수 GA1 · 카본 A2: 원고 쪽이 공개본(0.5.98)과 바이트까지 같아도 피드(0.5.99)와 함께 올리면 판 번호 줄만 맞춘 내 판이 된다(전에는 미리 보기가 죽었다)
  const 같은쪽 = 공.로컬('같은쪽', { 'llms.txt': 공.파일('llms.txt'), [PC공개.FEED]: PC피드('0.5.99') });
  const 같은 = await 도구.올리기(공.옵션({ 원본: 같은쪽, 항목: ['llms.txt', PC공개.FEED], 후보폴더: 공.후보폴더() }));
  assert.equal(같은.결과, '미리 보기', JSON.stringify(같은.걸림));
  assert.equal(같은.항목.find((x) => x.경로 === 'llms.txt').방법, '내 판 · PC 앱 판 번호 5줄을 올릴 피드(0.5.99)에 맞춤');
  // 교차 검수 GA2 · 카본 A1: 내 피드가 기준과 같아 후보에서 빠지면 공개본 피드로 맞춘다 — 기준(0.5.97) 때 피드와 새 en/llms.txt(이미 0.5.98)를 올린다
  const 기준피드 = 공.로컬('기준피드', { [PC공개.FEED]: PC피드('0.5.97'), 'en/llms.txt': PCllms({ v: '0.5.98' }) });
  const 빠짐후보 = 공.후보폴더();
  const 빠짐 = await 도구.올리기(공.옵션({ 원본: 기준피드, 항목: [PC공개.FEED, 'en/llms.txt'], 기준: 공.바탕, 후보폴더: 빠짐후보 }));
  assert.equal(빠짐.결과, '미리 보기', JSON.stringify(빠짐.걸림));
  assert.ok(빠짐.건너뜀.some((x) => x.경로 === PC공개.FEED && /기준과 같다/.test(x.이유)), JSON.stringify(빠짐.건너뜀));
  assert.deepEqual(빠짐.항목.map((x) => [x.경로, x.방법]), [['en/llms.txt', '내 판(기준 뒤 공개본 그대로)']], '후보에 남는 공개본 피드(0.5.98)와 이미 맞아 그대로 간다');
  assert.equal(후보읽기(빠짐후보, 'en/llms.txt').toString('utf8'), PCllms({ v: '0.5.98' }));
  // PC 앱 공개가 공개.js로 피드와 함께 옛 홈 원고를 올리면 홈은 올리는 피드(0.5.99)로 맞는다
  const 피드와 = 공.로컬('피드와', { 'index.html': PC홈({ v: '0.5.98', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '새 제목' }), [PC공개.FEED]: PC피드('0.5.99') });
  const 후보 = 공.후보폴더();
  const r = await 도구.올리기(공.옵션({ 원본: 피드와, 항목: ['index.html', PC공개.FEED], 후보폴더: 후보 }));
  assert.equal(r.결과, '미리 보기', JSON.stringify(r.걸림));
  assert.equal(후보읽기(후보, 'index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-16', 제목: '새 제목' }));
  assert.match(r.항목.find((x) => x.경로 === 'index.html').방법, /올릴 피드\(0\.5\.99\)에 맞춤/);
  const 올림 = await 원도구.올리기(공.옵션({ 원본: 피드와, 항목: ['index.html', PC공개.FEED], 실행: true, 계획: r.계획, 메시지: 'PC 0.5.99', 검수없이: '시험', 기다림: 0.01, 간격: 0.1 }));
  assert.match(올림.결과, /^올림/, 올림.이유);
  assert.match(공.파일('index.html').toString('utf8'), /<b>PC 앱 Preview 0\.5\.99<\/b>/);
  // --만으로 피드를 이번에 올리지 않으면 공개본 피드(이제 0.5.99)로 맞춘다
  const 만 = await 도구.올리기(공.옵션({ 원본: 공.로컬('만', { 'index.html': PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '또 새 제목' }), [PC공개.FEED]: PC피드('0.5.98') }),
    항목: ['index.html', PC공개.FEED], 만: ['index.html'], 후보폴더: 공.후보폴더() }));
  assert.match(만.항목[0].방법, /공개본 피드\(0\.5\.99\)에 맞춤/);

  // 3방향: 기준(0.5.98) 뒤 공개본은 이튿날 0.5.99(바닥 기준일도 고침)로 갔고, 원고는 기준보다도 옛 0.5.97 + 내 고침이다.
  // 맞추지 않으면 판 번호 줄을 두 쪽이 다르게 고쳐 겹친다. 맞추면 두 쪽이 같게 고친 줄이라 겹치지 않는다.
  const 셋공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  const 기준 = PC판내기(셋공, '0.5.98');
  PC판내기(셋공, '0.5.99');
  const 원고 = 셋공.로컬('원고', { 'index.html': PC홈({ v: '0.5.97', 날: '2026-12-16', 바닥: '2026-12-16', 제목: '3방향 제목' }), 'shift/solio/index.html': PC솔리오({ v: '0.5.97', 바닥: '2026-12-16', 소개: '3방향 소개' }), 'llms.txt': PCllms({ v: '0.5.97', 덧: '- 3방향 줄\n' }) });
  const 셋후보 = 셋공.후보폴더();
  const 셋 = await 도구.올리기(셋공.옵션({ 원본: 원고, 항목: PC항목, 기준, 후보폴더: 셋후보 }));
  assert.equal(셋.결과, '미리 보기', JSON.stringify(셋.걸림));
  assert.ok(셋.항목.every((x) => /3방향/.test(x.방법)), JSON.stringify(셋.항목.map((x) => x.방법)));
  // 기준이 있으면 PC 앱 공개가 고친 바닥 기준일도 3방향으로 살아난다
  assert.equal(후보읽기(셋후보, 'index.html').toString('utf8'), PC홈({ v: '0.5.99', 날: '2026-12-17', 바닥: '2026-12-17', 제목: '3방향 제목' }));
  assert.equal(후보읽기(셋후보, 'shift/solio/index.html').toString('utf8'), PC솔리오({ v: '0.5.99', 바닥: '2026-12-17', 소개: '3방향 소개' }));
  assert.equal(후보읽기(셋후보, 'llms.txt').toString('utf8'), PCllms({ v: '0.5.99', 덧: '- 3방향 줄\n' }));

  // 기준 뒤 공개본이 판 번호 줄 바로 옆 줄을 고쳤고(피드만 0.5.98로 가고 쪽은 0.5.97로 남음) 원고가 그 공개본과 같으면,
  // 3방향은 붙은 줄을 겹침으로 잡는다(git merge-file 겹침 1곳) — 공개본 위에 판 번호 줄만 맞춘 내 판을 바로 쓴다
  const 넷공 = 새공개본(t, PC쪽들('0.5.97', '2026-12-16', '2026-12-16'));
  const 옆줄 = (v) => PCllms({ v }).replace('- 문의: synk.im', '- 문의: hello@synk.im');
  넷공.올림({ 'llms.txt': 옆줄('0.5.97'), [PC공개.FEED]: PC피드('0.5.98') });
  const 넷후보 = 넷공.후보폴더();
  const 넷 = await 도구.올리기(넷공.옵션({ 원본: 넷공.로컬('원고', { 'llms.txt': 넷공.파일('llms.txt') }), 항목: ['llms.txt'], 기준: 넷공.바탕, 후보폴더: 넷후보 }));
  assert.equal(넷.결과, '미리 보기', JSON.stringify(넷.걸림));
  assert.equal(넷.항목[0].방법, '내 판(공개본과 같은 판에 판 번호 줄만 맞춤) · PC 앱 판 번호 5줄을 공개본 피드(0.5.98)에 맞춤');
  assert.equal(후보읽기(넷후보, 'llms.txt').toString('utf8'), 옆줄('0.5.98'));

  // 교차 검수 r2 GA1: 기준의 쪽이 이미 새 판(0.5.99)이고 공개본 쪽은 옛 판(0.5.98)일 때 새 피드(0.5.99)와 함께 올리면
  // ① 판을 맞춘 내 판이 기준과 같아 「기준과 같다」로 빠지던 쪽은 공개본 위에 판 번호 줄만 맞추고
  // ② 내 판 번호 줄이 기준과 같아 3방향이 공개본의 옛 판 줄을 고르던 쪽은 합친 결과의 판 번호 줄도 맞춘다
  // 영어 쪽은 실제처럼 한국어 쪽과 바이트가 다르게 둔다(경로가 다른 같은 바이트는 3방향이 사본에 없는 blob을 읽는 다른 문제를 밟는다)
  const 영 = (v, 덧) => PCllms({ v, 덧 }).replace('# SYNK\n', '# SYNK (English)\n');
  const 다섯공 = 새공개본(t, { ...PC쪽들('0.5.98', '2026-12-16', '2026-12-16'), 'llms.txt': PCllms({ v: '0.5.99' }), 'en/llms.txt': 영('0.5.99') });
  다섯공.올림({ 'llms.txt': PCllms({ v: '0.5.98' }), 'en/llms.txt': 영('0.5.98') });
  const 다섯후보 = 다섯공.후보폴더();
  const 다섯원고 = 다섯공.로컬('원고', { 'llms.txt': PCllms({ v: '0.5.98' }), 'en/llms.txt': 영('0.5.99', '- 3방향 줄\n'), [PC공개.FEED]: PC피드('0.5.99') });
  const 다섯 = await 도구.올리기(다섯공.옵션({ 원본: 다섯원고, 항목: ['llms.txt', 'en/llms.txt', PC공개.FEED], 기준: 다섯공.바탕, 후보폴더: 다섯후보 }));
  assert.equal(다섯.결과, '미리 보기', JSON.stringify(다섯.걸림));
  const 다섯방법 = Object.fromEntries(다섯.항목.map((x) => [x.경로, x.방법]));
  assert.equal(다섯방법[PC공개.FEED], '내 판(기준 뒤 공개본 그대로)');
  assert.equal(다섯방법['llms.txt'], '기준과 같은 내 판 · 공개본의 PC 앱 판 번호 5줄만 올릴 피드(0.5.99)에 맞춤');
  assert.equal(다섯방법['en/llms.txt'], '3방향(기준 뒤 남의 변경 보존) · 합친 결과의 PC 앱 판 번호 5줄을 올릴 피드(0.5.99)에 맞춤');
  assert.equal(후보읽기(다섯후보, 'llms.txt').toString('utf8'), PCllms({ v: '0.5.99' }));
  assert.equal(후보읽기(다섯후보, 'en/llms.txt').toString('utf8'), 영('0.5.99', '- 3방향 줄\n'));
});
