'use strict';
// 공개 도구(tools/공개.js)의 배포 점검 6단계(기준 이미지·접근성, 10-21)와 기준 명령이다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 도구, 속, 글, 새공개본, 공개서버, 가짜gh, 실행, 종류들 } = require('./lib/공개판.cjs');

const 견줌결과 = (덧 = {}) => ({ status: 'passed', problems: [], notes: [], visual: { baseline: { commit: 'abc1234', run: 3 }, run: 41, checked: 66, same: 64, tiny: [],
  changed: [{ route: '/lab/', device: 'mobile', percent: 3.21, rows: [120, 860], height: [5000, 5100] }], layout: [], missing: [{ route: '/new/', device: 'desktop' }],
  unstable: [], removed: [], errors: [], envChanged: null, ...덧 },
  a11y: { baseline: true, checked: 66, fresh: [{ key: '/lab/|desktop', id: 'button-name', impact: 'critical', count: 1, was: 0, targets: ['#go'] }], known: 40, errors: [] } });

test('배포 점검 결과: 끝난 회차의 site-check-result에서 기준 이미지·접근성 줄을 보이고, 못 받으면 판정은 그대로 둔다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 서버 = await 공개서버(t);
  const 커밋 = 공.올림({ 'a.txt': '2\n' });
  서버.파일.set('a.txt', 글('2\n'));
  const 짧게 = { 커밋, 주소: 서버.주소, 기다림: 0.05, 간격: 0.05, 점검안함: false };
  const gh = 가짜gh(() => [실행(41, 커밋, 'completed', 'success')], { 아티팩트: { 'site-check-result': { 'result.json': JSON.stringify(견줌결과()) } } });
  const r = await 도구.확인(공.옵션({ ...짧게, gh }));
  assert.equal(r.결과, '확인함');
  assert.ok(gh.부름.some((a) => a.startsWith('run download 41') && a.includes('-n site-check-result')));
  const 글줄 = 속.확인결과글(r);
  assert.match(글줄, /기준 이미지 — 쪽 66장 · 같음 64 · 달라짐 1 · 기준 없음 1 · 흔들림 0/);
  assert.match(글줄, /달라짐 \/lab\/ 휴대폰 3\.21% \(위에서 120~860px\)/);
  assert.match(글줄, /node tools\/공개\.js 기준 --점검 41 <쪽 경로…>/);
  assert.match(글줄, /접근성\(axe\) — 기준에 없던 위반 치명 1 · 심각 0/);
  // 아티팩트가 없으면(6단계 전의 점검·만료) 세부 없이 그대로 통과
  const 옛 = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => [실행(41, 커밋, 'completed', 'success')]) }));
  assert.equal(옛.결과, '확인함');
  assert.equal(옛.점검.세부, undefined);
  // 기준이 아직 없으면 처음 올리는 명령을 보인다
  const 처음 = await 도구.확인(공.옵션({ ...짧게, gh: 가짜gh(() => [실행(42, 커밋, 'completed', 'success')], { 아티팩트: { 'site-check-result': { 'result.json': JSON.stringify(견줌결과({ baseline: null })) } } }) }));
  assert.match(속.확인결과글(처음), /기준 이미지 — 아직 없다.*node tools\/공개\.js 기준 --점검 42 --전부/);
});

test('기준: 쪽을 안 고르면 달라진 쪽만 보이고, 고른 쪽만 옛 기준 위에 올리며(--점검 고정), --전부는 없어진 쪽 그림을 지운다', async (t) => {
  const 옛목록 = { createdAt: '2026-10-21T00:00:00Z', commit: 'old', run: 3, env: { os: 'ubuntu24' }, shots: {
    '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h1', cssHeight: 900 } }, '/gone/': { desktop: { file: 'desktop/gone.jpg', sha256: 'g1', cssHeight: 900 } } } };
  const 공 = 새공개본(t, { '.github/site-check/baseline/manifest.json': JSON.stringify(옛목록), '.github/site-check/baseline/desktop/home.jpg': '옛 첫 쪽',
    '.github/site-check/baseline/desktop/gone.jpg': '없어진 쪽', '.github/site-check/baseline/axe.json': JSON.stringify({ '/|desktop': { region: { impact: 'moderate', count: 1 } } }) });
  const 커밋 = 공.머리();
  const 이번 = { createdAt: '2026-10-22T00:00:00Z', commit: 커밋, run: 77, env: { os: 'ubuntu24' }, shots: {
    '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h2', cssHeight: 950 }, mobile: { file: 'mobile/home.jpg', sha256: 'm2', cssHeight: 1800 } },
    '/lab/': { desktop: { file: 'desktop/lab.jpg', sha256: 'l2', cssHeight: 4000 } } } };
  const 아티팩트 = {
    'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'axe.json': JSON.stringify({ '/|desktop': {}, '/lab/|desktop': { 'color-contrast': { impact: 'serious', count: 2 } } }),
      'baseline-before.json': JSON.stringify(옛목록), 'baseline-axe-before.json': JSON.stringify({ '/|desktop': { region: { impact: 'moderate', count: 1 } } }),
      'desktop/home.jpg': '새 첫 쪽', 'mobile/home.jpg': '새 첫 쪽 휴대폰', 'desktop/lab.jpg': '새 랩' },
    'site-check-result': { 'result.json': JSON.stringify(견줌결과({ changed: [{ route: '/', device: 'desktop', percent: 2.5 }], missing: [{ route: '/', device: 'mobile' }, { route: '/lab/', device: 'desktop' }],
      removed: [{ route: '/gone/', device: 'desktop' }], near: [{ route: '/', device: 'mobile' }] })) },
  };
  const gh = () => 가짜gh(() => [실행(78, 'x', 'completed', 'cancelled'), 실행(77, 커밋, 'completed', 'success')], { 아티팩트 });

  const 고를 = await 도구.기준(공.옵션({ gh: gh() }));
  assert.equal(고를.결과, '고를 것');
  assert.equal(고를.실행, 77, '취소된 회차는 건너뛴다');
  assert.deepEqual(고를.쪽, ['/', '/lab/']);
  assert.match(속.기준글(고를, ['기준']), /달라짐 \/ 컴퓨터 2\.50%[\s\S]*node tools\/공개\.js 기준 --점검 77 lab\/ home/);
  assert.match(속.기준글(고를, ['기준']), /거의 같음으로 안정\(고르면 올리기 전에 그림을 열어 끝까지 그려졌는지 본다\): \/ 휴대폰/, '거의 같음으로 안정한 쪽을 고를 것 목록에 보인다(11-29)');
  // Git Bash가 바꿔 넘긴 쪽 경로(/lab/ → C:/Program Files/Git/lab/)를 되살리고, 앞 / 없는 쪽·home도 받는다
  const 되살리기 = (p) => 속.쪽되살리기(p, 'C:/Program Files/Git');
  assert.deepEqual(['C:/Program Files/Git/lab/topik4/', 'C:/Program Files/Git/', 'lab/topik4', 'home', '/en/'].map(되살리기), ['/lab/topik4/', '/', '/lab/topik4/', '/', '/en/']);
  assert.throws(() => 되살리기('D:/somewhere/x'), /Windows 경로로 바뀌어 왔다/);
  await assert.rejects(도구.기준(공.옵션({ gh: gh(), 항목: ['/없음/'] })), /캡처에 없는 쪽/);

  const 전부 = await 도구.기준(공.옵션({ gh: gh(), 전부: true }));
  assert.equal(전부.결과, '미리 보기', JSON.stringify(전부.걸림));
  assert.equal(종류들(전부)['.github/site-check/baseline/desktop/gone.jpg'], '지움', '그 회차가 없어진 쪽으로 본 그림은 지운다');
  assert.equal(종류들(전부)['.github/site-check/baseline/desktop/lab.jpg'], '새');

  const 미리 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/'] }));
  assert.equal(미리.결과, '미리 보기');
  assert.deepEqual(Object.keys(종류들(미리)).sort(), ['.github/site-check/baseline/axe.json', '.github/site-check/baseline/desktop/home.jpg',
    '.github/site-check/baseline/manifest.json', '.github/site-check/baseline/mobile/home.jpg']);
  assert.deepEqual(미리.기준갱신.axe못돎, ['/|mobile'], '그 회차 axe에 열쇠가 없는 쪽은 옛 접근성 기준을 둔다(Fable F3)');
  const 미리글 = 속.기준글(미리, ['기준', '/']);
  assert.match(미리글, /axe가 안 돈 쪽 1개는 접근성 기준을 옛것으로 둔다: \/\|mobile/);
  // 거의 같음으로 안정한 그림은 막지 않고 열어 볼 그림으로 알린다(11-29) — 후보 폴더가 없으면 아티팩트 받는 명령을
  assert.deepEqual(미리.기준갱신.거의같음, [{ route: '/', device: 'mobile', file: 'mobile/home.jpg' }]);
  assert.match(미리글, /거의 같음으로 안정한 그림 1장 — 그리다 만 그림일 수 있다[^\n]*\n {4}\/ 휴대폰: mobile\/home\.jpg\n {4}그림 받기: gh run download 77 -R unmet23-lab\/synk-policy -n site-check-shots -D <폴더>/);
  assert.equal(미리.결과, '미리 보기', '거의 같음은 막지 않는다');
  const 랩미리 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/lab/'] }));
  assert.deepEqual(랩미리.기준갱신.거의같음, [], '고르지 않은 쪽의 거의 같음은 알리지 않는다');
  assert.ok(!/거의 같음/.test(속.기준글(랩미리, ['기준', '/lab/'])));
  const 후보방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-baseline-near-'));
  t.after(() => fs.rmSync(후보방, { recursive: true, force: true }));
  const 후보미리 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/'], 후보폴더: path.join(후보방, '후보') }));
  const 후보그림 = path.join(후보방, '후보', '.github', 'site-check', 'baseline', 'mobile', 'home.jpg');
  assert.equal(fs.readFileSync(후보그림, 'utf8'), '새 첫 쪽 휴대폰');
  assert.ok(속.기준글(후보미리, ['기준', '/']).includes(`/ 휴대폰: ${후보그림}`), '후보 폴더가 있으면 거기 쓴 그림 자리를 보인다');
  assert.ok(!/그림 받기/.test(속.기준글(후보미리, ['기준', '/'])));
  assert.match(미리글, /git diff --quiet origin\/master -- tools\/공개\.js && node tools\/공개\.js 기준 \/ --점검 77 -m '<메시지>' --검수없이 '깨 보지 않고 나감' --실행 --계획 [0-9a-f]+/, '올리는 명령이 같은 회차와 검수 증거를 잡고, 판정기 상시 허락 꼴 그대로다');
  const 메시지준글 = 속.기준글(미리, ['기준', '/', '-m', '한 번에 올림', '--후보폴더', 'x']);
  assert.match(메시지준글, / 기준 \/ --점검 77 -m '<메시지>' --검수없이 '깨 보지 않고 나감' --실행/, '미리 보기에 준 메시지 · 후보 폴더는 다시 찍지 않는다(허용 줄은 작은따옴표 글자 그대로만 덮는다)');
  assert.ok(!메시지준글.includes('한 번에 올림'));
  assert.match(미리글, /알림 \[공개 경로\]\s+— 배포 점검의 기준 이미지 4개를 바꾼다/);
  assert.ok(!/baseline\/desktop\/home\.jpg — 배포 점검·워크플로/.test(미리글), '기준 그림마다 알리지 않는다');
  const 올림 = await 도구.기준(공.옵션({ gh: gh(), 항목: ['/'], 점검: '77', 실행: true, 계획: 미리.계획, 메시지: 'Site check baseline: home' }));
  assert.match(올림.결과, /^올림/, JSON.stringify(올림));
  assert.equal(공.파일('.github/site-check/baseline/desktop/home.jpg').toString(), '새 첫 쪽');
  assert.equal(공.파일('.github/site-check/baseline/desktop/gone.jpg').toString(), '없어진 쪽', '고른 쪽만 바꾸고 나머지 옛 기준은 둔다');
  const 새목록 = JSON.parse(공.파일('.github/site-check/baseline/manifest.json').toString());
  assert.deepEqual(Object.keys(새목록.shots), ['/', '/gone/']);
  assert.deepEqual({ ...새목록.shots['/'].desktop }, { file: 'desktop/home.jpg', sha256: 'h2', cssHeight: 950, run: 77 });
  assert.deepEqual(JSON.parse(공.파일('.github/site-check/baseline/axe.json').toString()), { '/|desktop': {} }, '고른 쪽의 axe도 그 회차 것으로');
});

test('배포 점검 결과·기준: 칸이 빠진 결과 JSON도 출력이 터지지 않고, 목록을 못 읽거나 --전부에 견줌 결과가 없으면 기준은 멈춘다', async (t) => {
  // 옛·부분 결과(목록 칸 없음)를 보여도 TypeError 없이 줄을 낸다 — push 뒤 출력이라 터지면 종료 코드가 깨진다
  const 부분 = { 결과: '확인함', 커밋: 'a'.repeat(40), 요약: { 시각: 0, 제목: 't' }, main에있음: true, 빠짐: [], 대조: { 통과: true, 같음: 0, 전체: 0, 바퀴: 0, 초: 0 },
    점검: { 결과: '통과', 실행: 5, 세부: { 실행: 5, 기준이미지: { baseline: { commit: 'x' } }, 접근성: { baseline: true, fresh: [{ impact: 'critical', id: 'x' }] } } } };
  const 글줄 = 속.확인결과글(부분);
  assert.match(글줄, /기준 이미지 — 쪽 \?장 · 같음 \? · 달라짐 0/);
  assert.match(글줄, /치명 1/);
  assert.match(속.기준글({ 결과: '고를 것', 실행: 5, 견줌: { baseline: null } }, ['기준']), /찍힌 쪽 0개/);

  const 공 = 새공개본(t, { '.github/site-check/baseline/manifest.json': JSON.stringify({ shots: { '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h1' } } } }) });
  const 커밋 = 공.머리();
  const 회차 = () => [실행(90, 커밋, 'completed', 'success')];
  const 깨짐 = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': '{깨진' } } }), 전부: true }));
  assert.equal(깨짐.결과, '멈춤');
  assert.match(깨짐.이유, /캡처 목록\(manifest\.json\)을 못 읽었다/);
  const 이번 = { createdAt: '2026-10-22T00:00:00Z', commit: 커밋, run: 90, env: {}, shots: { '/': { desktop: { file: 'desktop/home.jpg', sha256: 'h2' } } } };
  const 견줌없음 = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'baseline-before.json': JSON.stringify({ shots: { '/': { desktop: { file: 'desktop/home.jpg' } } } }), 'desktop/home.jpg': '새' } } }), 전부: true }));
  assert.equal(견줌없음.결과, '멈춤');
  assert.match(견줌없음.이유, /견줌 결과\(site-check-result\)를 못 받아/);
  // 쪽을 고르면 견줌 결과 없이도 올릴 수 있다 — 거의 같음인지 모른다고 알린다(11-29)
  const 견줌없이고름 = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'desktop/home.jpg': '새' } } }), 항목: ['/'] }));
  assert.equal(견줌없이고름.결과, '미리 보기', JSON.stringify(견줌없이고름.걸림));
  assert.match(속.기준글(견줌없이고름, ['기준', '/']), /견줌 결과\(site-check-result\)를 못 받아 거의 같음으로 안정한 그림인지 모른다/);
  // near 칸이 배열이 아니거나 빈 자리가 섞여도 미리 보기가 멈추지 않는다(GPT GA2)
  for (const near of [{}, [null, 3, { route: '/', device: 'desktop' }]]) {
    const 깨진near = await 도구.기준(공.옵션({ gh: 가짜gh(회차, { 아티팩트: { 'site-check-shots': { 'manifest.json': JSON.stringify(이번), 'desktop/home.jpg': '새' },
      'site-check-result': { 'result.json': JSON.stringify(견줌결과({ near })) } } }), 항목: ['/'] }));
    assert.equal(깨진near.결과, '미리 보기', JSON.stringify(near));
    assert.deepEqual(깨진near.기준갱신.거의같음, Array.isArray(near) ? [{ route: '/', device: 'desktop', file: 'desktop/home.jpg' }] : []);
  }
  // 거의 같음 그림은 줄이지 않고 다 적는다(GPT GA1)
  const 아홉 = Array.from({ length: 9 }, (_, i) => ({ route: `/p${i}/`, device: 'desktop', file: `desktop/p${i}.jpg` }));
  const 아홉글 = 속.기준글({ 결과: '미리 보기', 기준갱신: { 실행: 5, 쪽: 아홉.map((x) => x.route), 거의같음: 아홉 } }, ['기준']);
  assert.match(아홉글, /거의 같음으로 안정한 그림 9장/);
  assert.match(아홉글, /\/p8\/ 컴퓨터: desktop\/p8\.jpg/);
  assert.ok(!/… 외/.test(아홉글));
  // 캡처를 못 받으면 gh 오류를 까닭으로 보인다(10-31 — 있는 아티팩트를 못 받았는데 「없다」로만 나왔다)
  const 못받음 = await 도구.기준(공.옵션({ gh: 가짜gh(회차) }));
  assert.equal(못받음.결과, '멈춤');
  assert.match(못받음.이유, /점검 90의 캡처 아티팩트\(site-check-shots\)를 못 받았다 — gh run download 실패 — no artifact matches site-check-shots/);
});
