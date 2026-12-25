'use strict';
// 낡은 곳(tools/낡은곳.js) — 새 결정 행이 옛 모습으로 남긴 줄 · 물러난 낱말 · 사라진 길은 알림만, 설계 문서 계획 표의 머리 줄은 막는지.
// 11-15 업무 백업 세션이 설계 문서의 11-12 일정표 · 「여쭐 것」 표를 읽고 끝난 일을 다시 여쭌 실수와, Fable 5.2 설계 검토(D5 닿은 절만 · D10 문턱 ·
// D11 표를 공개 관문과 떼기 · D13 한 번만 계산)를 시험으로 묶었다. 끝에 바로올리기를 실제로 돌려 알림 · 막음 · 건너뜀을 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const n = require('../tools/낡은곳.js');
const { 도구, 새판 } = require('./lib/바로올리기판.js');

const 행 = (날, 결정) => `| ${날} | 확정 | ${결정} | 근거 |`;
const 시안행 = 행('2026-11-13', '[1인 기업 업무 백업 앱 · 0.7.0 화면 시안 고르기 · 유호님 결정] 1단계 화면은 시안 A 「확인서」로 간다. 정본은 [README](../../experiences/solo-backup-rust/ui-mockups/README.md)');
const 비투행 = 행('2026-11-13', '[1인 기업 업무 백업 앱 · 손님용 B2 계정 준비 · Claude 판단(기술)] 손님 계정에 비공개 버킷 하나를 만들었다');

test('행을 풀어 주제 낱말과 문턱을 정한다 — 넷 넘으면 절반 넘게, 셋 · 둘이면 모두(D10)', () => {
  const r = n.행풀기(시안행);
  assert.deepEqual(r.낱말, ['0.7.0', '화면', '시안', '고르기']);
  assert.equal(r.필요, 3);
  assert.deepEqual(r.곳들, ['experiences/solo-backup-rust']);
  assert.deepEqual(r.새이름, ['확인서']);
  const b = n.행풀기(비투행);
  assert.deepEqual(b.낱말, ['손님용', 'B2', '계정']);
  assert.equal(b.필요, 3);
  assert.equal(n.행풀기(행('2026-11-13', '태그 없는 행 — 하지 않는다')), null);
  assert.equal(n.행풀기(행('2026-11-13', '[크기 · Claude 판단]')), null, '주제 낱말이 둘 아래면 하지 않는다');
  assert.equal(n.행풀기(시안행.replace('[1인', '[2026-11-20 결정으로 바뀜] [1인')), null, '뒤 결정으로 바뀐 행을 새 결정처럼 견주지 않는다');
  assert.deepEqual(n.낱말로('솔리오와의 관계와 로드맵'), ['솔리오', '관계', '로드맵'], '토씨를 뗀다');
});

/** 옛 판 b997a64e6의 STAGE1_DESIGN.md 세 줄(419 · 594 · 614)과 걸리면 안 되는 줄을 줄인 꼴. */
const 설계줄 = [
  { 경로: 'experiences/solo-backup-rust/STAGE1_DESIGN.md', 줄: 20, 글: '끝난 기준은 관문 1이다. 유호님 손은 화면 시안 고르기 한 번과 11장의 일뿐이다.' },
  { 경로: 'experiences/solo-backup-rust/STAGE1_DESIGN.md', 줄: 419, 글: '- 뼈대부터 다시 짠다 → 시안 둘(정적 HTML) → 유호님이 고른다 → Claude가 Tauri 화면으로 옮긴다. 5주차에 시안 · 고르기 · 구현을 넣으면 물러설 자리가 없다.' },
  { 경로: 'experiences/solo-backup-rust/STAGE1_DESIGN.md', 줄: 594, 글: '| 11-16 ~ 22 | 엔진 갈래 · 설치기. 화면 시안 둘 → 유호님 고르기. |' },
  { 경로: 'experiences/solo-backup-rust/STAGE1_DESIGN.md', 줄: 614, 글: '| 2주차 | 손님용 B2 계정을 새로 만든다(결제 수단 없이 무료 한도로 시작). 가입 뒤 Claude가 버킷을 만든다 | 가입 |' },
  { 경로: 'experiences/solo-backup-rust/STAGE1_DESIGN.md', 줄: 597, 글: '| 12-07 ~ 13 | 고른 시안으로 화면 구현 |' },
  { 경로: 'experiences/solo-backup-rust/ui-mockups/README.md', 줄: 3, 글: '시안 A 「확인서」로 정했다. 화면 고르기는 끝났다' },
  { 경로: 'experiences/solo-backup-rust/STAGE1_DESIGN.md', 줄: 700, 글: '| 11-13 | 화면 시안 고르기 | 끝 |' },
  { 경로: 'experiences/solo-backup-rust/QA.md', 줄: 5, 글: '화면 시안 고르기 0.7.0 기록' },
  { 경로: 'docs/WORLD_학교프론트_설계_20261108.md', 줄: 9, 글: '화면 시안 둘을 유호님이 고르기' },
  { 경로: 'AGENTS.md', 줄: 4, 글: '화면 시안을 고르기 전에 본다' },
  { 경로: 'AGENTS.md', 줄: 5, 글: '0.7.0 화면 시안 고르기는 유호님 차례다' },
];
const 가짜찾기 = (낱말, 범위) => 설계줄.filter((x) => 범위.some((g) => x.경로 === g || x.경로.startsWith(`${g}/`)) && 낱말.some((w) => x.글.includes(w)));

test('(가) 새 결정 행 → 그 곳의 옛 모습 줄을 잡고, 새 이름 · 「끝」 · 기록류 · 다른 제품 · 더한 줄은 뺀다', () => {
  const r = n.결정낡은줄({ 새행들: [시안행, 비투행], 찾기: 가짜찾기, 바뀐곳들: ['experiences/solo-backup-rust'], 핵심: ['AGENTS.md'] });
  const 시안 = r.find((x) => /시안/.test(x.주제));
  assert.deepEqual(시안.모두.map((x) => `${x.경로.split('/').pop()}:${x.줄}`).sort(), ['AGENTS.md:5', 'STAGE1_DESIGN.md:20', 'STAGE1_DESIGN.md:419', 'STAGE1_DESIGN.md:594']);
  assert.deepEqual(시안.걸림.map((x) => `${x.경로.split('/').pop()}:${x.줄}`), ['AGENTS.md:5', 'STAGE1_DESIGN.md:20', 'STAGE1_DESIGN.md:419'], 'push 알림의 셋 — 늘 읽히는 문서의 옛 사실, 그다음 그 행의 곳 설계 문서');
  const 비투 = r.find((x) => /B2/.test(x.주제));
  assert.deepEqual(비투.모두.map((x) => x.줄), [614]);
  const 고친뒤 = n.결정낡은줄({ 새행들: [비투행], 찾기: 가짜찾기, 바뀐곳들: ['experiences/solo-backup-rust'], 더한줄: new Map([['experiences/solo-backup-rust/STAGE1_DESIGN.md', new Set([설계줄[3].글])]]) });
  assert.deepEqual(고친뒤, [], '이 push가 더한 줄(이미 고친 줄)은 뺀다');
  const 이름만 = n.결정낡은줄({ 새행들: [비투행], 찾기: 가짜찾기, 이름곳: (이름) => (이름 === '1인 기업 업무 백업 앱' ? ['experiences/solo-backup-rust'] : []) });
  assert.equal(이름만[0].수, 1, '행에 경로가 없으면 태그 이름의 곳에서 찾는다');
});

test('(나) 물러난 낱말 — 산문만 보고, 백틱 · 링크 · 인용 · 물러났다고 적은 줄 · 그 결정 앞의 기록 · 코드 주석은 걸리지 않는다', () => {
  const 표 = n.물러난표(fs.readFileSync(path.join(__dirname, '..', n.표길), 'utf8'));
  assert.ok(표.length >= 1);
  const 줄들 = [
    { 경로: 'AGENTS.md', 줄: 1, 글: '화면 검수는 아르곤에게 먼저 보인다' },
    { 경로: 'AGENTS.md', 줄: 2, 글: '`tools/아르곤웹.js`를 돌린다 · [계정](AI.md#아르곤-계정)' },
    { 경로: 'AGENTS.md', 줄: 3, 글: '검수자 이름은 카본이다. 「아르곤」이라 쓰지 않는다' },
    { 경로: 'AGENTS.md', 줄: 4, 글: '유호님 「예약작업 … 아르곤이라고 뜨네」' },
    { 경로: 'docs/설계.md', 줄: 5, 글: '11-08 아르곤 검수 P1 2 반영' },
    { 경로: 'docs/설계.md', 줄: 6, 글: '아르곤웹 점검을 돌린다' },
    { 경로: 'tools/검수묶음.mjs', 줄: 7, 글: "      ? '아르곤이 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다'" },
    { 경로: 'tools/검수묶음.mjs', 줄: 8, 글: "  아르곤: { 출처: '아르곤', 번호앞: '' }, // 아르곤 묶음" },
    { 경로: 'tools/검수묶음.mjs', 줄: 9, glob: '', 글: '// 아르곤이 막히면 그록' },
  ];
  assert.deepEqual(n.물러난말({ 표, 줄들 }).map((x) => x.줄), [1, 7]);
});

test('(다) 줄이 가리키는 경로 — 백틱 속 경로와 md 링크, 자리 표시와 「없다」고 적은 것은 뺀다', () => {
  assert.deepEqual(n.줄의길들('`tools/a.js`로 본다 · [설계](../experiences/b/R.md) · `tools/<이름>.js` · `tools/c.js`는 없다', 'docs/x.md').sort(), ['experiences/b/R.md', 'tools/a.js']);
});

const 설계글 = (머리줄) => [
  '# 설계', '', '## 4. 화면', '', '- 시안 둘 → 유호님이 고른다', '',
  '## 10. 일정 · 담당', '', ...(머리줄 ? ['이 표는 11월 12일의 계획이다. 지금 상태는 [트랙](../../docs/_ops/트랙.md)에 있다.', ''] : []),
  '| 주 | 하는 일 |', '|---|---|', '| 11-16 ~ 22 | 엔진 |', '',
  '## 11. 유호님께 여쭐 것', '', ...(머리줄 ? ['이 표는 2026-11-12의 계획이다. 지금 상태는 트랙에 있다.', ''] : []), '- 손님용 B2 계정 가입', '',
  '## 12. 여행 일정 짜기', '', '| 단계 | 하는 일 |', '|---|---|', '| 고르기 | 장소 |', '',
].join('\n');

test('(라) 계획 표 머리 — 설계 문서의 일정표 · 여쭐 것 목록에 머리 줄이 없으면 걸리고, 있으면 · 여행 일정 같은 제품 절 · 설계 문서가 아니면 지난다', () => {
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 설계글(false)).map((x) => x.머리), ['10. 일정 · 담당', '11. 유호님께 여쭐 것']);
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 설계글(true)), []);
  assert.deepEqual(n.계획표검사('experiences/a/README.md', 설계글(false)), [], '설계 문서가 아니다');
  assert.deepEqual(n.계획표검사('docs/마케팅/편/게시/계획.md', 설계글(false)), [], '게시 폴더는 예약 작업이 올린다');
  assert.deepEqual(n.계획표검사('experiences/a/ROADMAP.md', 설계글(false), { 닿은줄: new Set([5, 19]) }), [], 'D5 이 push가 닿은 절만 본다(4절 · 여행 일정 절)');
  assert.deepEqual(n.계획표검사('experiences/a/ROADMAP.md', 설계글(false), { 닿은줄: new Set([15]) }).map((x) => x.줄), [13]);
});

test('diff -U0에서 더한 줄과 그 새 줄 번호를 읽는다', () => {
  const m = n.더한줄읽기('diff --git a/x.md b/x.md\n--- a/x.md\n+++ b/x.md\n@@ -3,0 +4,2 @@\n+가\n+나\n@@ -9 +11 @@\n-옛\n+새\n');
  assert.deepEqual([...m.get('x.md').글], ['가', '나', '새']);
  assert.deepEqual([...m.get('x.md').번호], [4, 5, 11]);
  assert.deepEqual(m.get('x.md').뺀, ['옛']);
});

test('(나) 물러난 낱말 — 고친 줄에 같은 앞뒤 글로 원래 있던 낱말은 세지 않고, 새로 든 낱말만 알린다(11-16)', () => {
  const 표 = n.물러난표(fs.readFileSync(path.join(__dirname, '..', n.표길), 'utf8'));
  const 꼴 = n.물러난말({ 표, 줄들: [{ 경로: 'AGENTS.md', 줄: 1, 글: '화면 검수는 아르곤에게 먼저 보인다' }] })[0].꼴;
  // 코드: console.log를 감싸기만 한 줄 — 지운 줄에도 같은 낱말이 있었다
  const 옛줄 = "  글쓰기(path.join(폴더, 'x.md'), `# 아르곤 지적과 Claude의 처리 — ${이름}`);";
  const 새줄 = "  md쓰기(path.join(폴더, 'x.md'), `# 아르곤 지적과 Claude의 처리 — ${이름}`);";
  const 코드걸림 = n.물러난말({ 표, 줄들: [{ 경로: 'tools/검수묶음.mjs', 줄: null, 글: 새줄 }] });
  assert.equal(코드걸림.length, 1, '줄 하나만 보면 걸린다');
  assert.deepEqual(n.새로든낱말(코드걸림, { 표, 뺀글: new Map([['tools/검수묶음.mjs', [옛줄]]]) }), []);
  // 문서: 낱말이 든 줄 하나는 끝에 마침표만 더했고, 다른 하나는 새로 썼다 — 새로 쓴 줄만 알린다
  const 줄들 = [{ 경로: 'AGENTS.md', 줄: null, 글: '화면 검수는 아르곤에게 먼저 보인다.' }, { 경로: 'AGENTS.md', 줄: null, 글: '백엔드도 그 다음 아르곤에게 보인다' }];
  const 걸림 = n.물러난말({ 표, 줄들 });
  assert.equal(걸림.length, 2); assert.ok(걸림.every((x) => x.꼴 === 꼴));
  assert.deepEqual(n.새로든낱말(걸림, { 표, 뺀글: new Map([['AGENTS.md', ['화면 검수는 아르곤에게 먼저 보인다']]]) }).map((x) => x.글), ['백엔드도 그 다음 아르곤에게 보인다']);
  // 하나를 지우고 다른 자리에 새로 써도(수는 같다) 새로 쓴 줄은 알린다 — 지운 줄 하나는 더한 줄 하나만 덮는다
  assert.equal(n.새로든낱말(걸림, { 표, 뺀글: new Map([['AGENTS.md', ['코드 검수는 아르곤이 본다', '화면 검수는 아르곤에게 먼저 보인다']]]) }).length, 1);
  // 지운 줄이 없는 파일(새로 쓴 줄만)은 그대로 알린다
  assert.equal(n.새로든낱말(걸림, { 표, 뺀글: new Map() }).length, 2);
  // GPT 검수 GA1 — 한 줄을 지우고 같은 줄 둘을 더하면, 지운 줄은 하나만 덮고 하나는 알린다(더한 줄을 겹친 것까지 센다)
  const d = n.더한줄읽기('diff --git a/A.md b/A.md\n--- a/A.md\n+++ b/A.md\n@@ -3 +3,2 @@\n-화면 검수는 아르곤에게 먼저 보인다\n+화면 검수는 아르곤에게 먼저 보인다.\n+화면 검수는 아르곤에게 먼저 보인다.\n').get('A.md');
  assert.equal(d.목록.length, 2); assert.equal(d.글.size, 1);
  const 겹침 = n.물러난말({ 표, 줄들: d.목록.map((글) => ({ 경로: 'AGENTS.md', 줄: null, 글 })) });
  assert.equal(n.새로든낱말(겹침, { 표, 뺀글: new Map([['AGENTS.md', d.뺀]]) }).length, 1);
  // GPT 검수 GA2 — 원래 있던 낱말 뒤에 같은 낱말을 한 줄 안에 새로 더하면 그 줄을 알린다
  const 둘 = n.물러난말({ 표, 줄들: [{ 경로: 'AGENTS.md', 줄: null, 글: '화면 검수는 아르곤에게 먼저 보인다. 백엔드 검수도 아르곤에게 보인다.' }] });
  assert.equal(둘[0].문맥들.length, 2);
  assert.equal(n.새로든낱말(둘, { 표, 뺀글: new Map([['AGENTS.md', ['화면 검수는 아르곤에게 먼저 보인다']]]) }).length, 1);
});

test('GPT 검수 GA1 — 지우기만 한 덩어리(+8,0)도 그 자리를 닿은 줄로 센다', () => {
  const m = n.더한줄읽기('diff --git a/a/ROADMAP.md b/a/ROADMAP.md\n--- a/a/ROADMAP.md\n+++ b/a/ROADMAP.md\n@@ -9 +8,0 @@\n-이 표는 11월 12일의 계획이다. 지금 상태는 트랙에 있다.\n');
  assert.deepEqual([...m.get('a/ROADMAP.md').글], []);
  assert.deepEqual([...m.get('a/ROADMAP.md').번호], [8, 9]);
  const 글 = '# 로드맵\n\n## 3. 가설\n\n- 하나\n\n## 9. 일정\n\n| 주 | 하는 일 |\n|---|---|\n| 1주 | 뼈대 |\n';
  assert.deepEqual(n.계획표검사('experiences/a/ROADMAP.md', 글, { 닿은줄: m.get('a/ROADMAP.md').번호 }).map((x) => x.줄), [7]);
});

test('GPT 검수 GA2 · GA3 — 일정 절의 설명 목록 뒤 표와 하위 절의 표도 보고, 머리 줄은 그 표를 품은 절에서만 찾는다', () => {
  const 목록뒤 = '# 설계\n\n## 9. 일정\n\n- 기간은 아래와 같다.\n\n| 주 | 하는 일 |\n|---|---|\n| 1주 | 뼈대 |\n';
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 목록뒤).map((x) => x.머리), ['9. 일정'], 'GA2');
  const 하위 = '# 설계\n\n## 9. 일정\n\n### 1차\n\n| 주 | 하는 일 |\n|---|---|\n| 1주 | 뼈대 |\n\n### 2차 일정\n\n| 주 | 하는 일 |\n|---|---|\n| 3주 | 마감 |\n\n## 10. 화면\n\n| 주 | 하는 일 |\n|---|---|\n| 1주 | 시안 |\n';
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 하위).map((x) => [x.줄, x.머리]), [[5, '1차'], [11, '2차 일정']], 'GA3 — 하위 절의 표마다, 10절은 일정 절이 아니다');
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 하위, { 닿은줄: new Set([16]) }).map((x) => x.줄), [5, 11], '바깥 일정 절의 어디든 닿으면 그 안의 표를 모두 본다');
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 하위, { 닿은줄: new Set([18]) }), [], '10절만 닿으면 보지 않는다');
  const 머리줄 = '이 표는 11월 12일의 계획이다. 지금 상태는 [트랙](../../docs/_ops/트랙.md)에 있다.';
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 하위.replace('## 9. 일정\n', `## 9. 일정\n\n${머리줄}\n`)), [], '바깥 절 머리의 한 줄이 하위 절의 표를 모두 덮는다');
  // GPT 다시 검수 GA1 · GA3 — 앞 하위 절에만 머리 줄이 있으면 둘째 하위 절의 표는 걸린다
  const 첫만 = 하위.replace('### 1차\n', `### 1차\n\n${머리줄}\n`);
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 첫만, { 닿은줄: new Set([15]) }).map((x) => x.머리), ['2차 일정']);
  // GPT 다시 검수 GA1 · GA4 — 「## 일정 → ### 유호님께 여쭐 것 → 목록」의 목록도 계획이다
  const 여쭐하위 = '# 설계\n\n## 9. 일정\n\n### 유호님께 여쭐 것\n\n- 예산 승인\n';
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', 여쭐하위).map((x) => x.머리), ['유호님께 여쭐 것']);
  assert.deepEqual(n.계획표검사('experiences/a/STAGE1_DESIGN.md', '# 설계\n\n## 9. 일정\n\n```\n| 주 | 하는 일 |\n|---|---|\n| 1주 | 뼈대 |\n```\n'), [], '코드 울타리 속 표는 보지 않는다');
});

test('알림 줄을 남기고, 나중에 그 줄이 고쳐졌는지 센다', () => {
  const 폴더 = fs.mkdtempSync(path.join(require('node:os').tmpdir(), '낡은곳알림-'));
  const 옛 = process.env.SYNK_낡은곳폴더;
  process.env.SYNK_낡은곳폴더 = 폴더;
  try {
    assert.equal(n.알림남기기([], {}), false);
    assert.ok(n.알림남기기([{ 종류: '결정', 경로: 'a.md', 글: '시안 둘 → 유호님이 고르기' }, { 종류: '낱말', 경로: 'b.md', 글: '아르곤에게 보인다' }], { 머리: 'abc', 때: Date.parse('2026-11-16T01:00:00Z') }));
    n.알림남기기([{ 종류: '결정', 경로: 'a.md', 글: '시안 둘 → 유호님이 고르기' }, { 종류: '길', 경로: 'c.md', 글: '`tools/x.js`' }], { 때: Date.parse('2026-11-16T02:00:00Z') });
    const 파일 = { 'a.md': '# a\n시안 A로 간다\n', 'b.md': '# b\n아르곤에게 보인다\n' };
    const git = (a) => { const p = a[1].split(':')[1]; if (!(p in 파일)) throw new Error('없음'); return 파일[p]; };
    const r = n.알림재기({ git, 판: 'origin/master' });
    assert.deepEqual([r.전체, r.고쳐짐, r.그대로, r.파일없음], [3, 1, 1, 1], '같은 줄은 한 번, a는 고쳐짐 · b는 그대로 · c는 파일 없음');
    assert.deepEqual(r.종류별.결정, { 전체: 1, 고쳐짐: 1, 그대로: 0, 파일없음: 0 });
    assert.equal(n.알림재기({ git, 판: 'x', 부터: Date.parse('2026-11-16T01:30:00Z') }).전체, 2, '부터 뒤의 것만');
  } finally {
    if (옛 === undefined) delete process.env.SYNK_낡은곳폴더; else process.env.SYNK_낡은곳폴더 = 옛;
    fs.rmSync(폴더, { recursive: true, force: true });
  }
});

// ── 전체 점검: 파일 목록 공유 · 코드 파일 사전 거르기(2026-12-03) ─────────────────

test('지금 읽히는 문서 — 지도와 상세 색인의 「지금 쓰는 원문」은 보고 「기록」은 넘긴다', () => {
  const 글 = {
    'docs/문서_지도.md': '| 앱 | [앱](앱.md) |\n',
    'docs/자료안내/상세_색인.md': '## 지금 쓰는 원문\n| 서버 | [서버](../서버.md) |\n\n## 기록\n| 옛 앱 | [옛 앱](../옛앱.md) |\n',
  };
  assert.deepEqual(n.읽히는문서들(['docs/서버.md', 'docs/앱.md', 'docs/옛앱.md'], p => 글[p] || ''), ['docs/서버.md', 'docs/앱.md']);
});

test('메모 위치 계산이나 목록 읽기가 실패해도 Git 밖의 전달받은 파일은 검사한다', t => {
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'stale-memo-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const previous = process.env.SYNK_MEMORY_DIR;
  t.after(() => {
    if (previous === undefined) delete process.env.SYNK_MEMORY_DIR;
    else process.env.SYNK_MEMORY_DIR = previous;
  });
  delete process.env.SYNK_MEMORY_DIR;
  const common = t.mock.method(require('../tools/lib/공용작업본.js'), '공용작업본', () => { throw Error('no worktree'); });
  const file = 'docs/계획.md';
  fs.mkdirSync(path.join(tmp, 'docs'));
  fs.writeFileSync(path.join(tmp, file), '## 여쭐 것\n- 확인할 내용');
  const scan = () => n.전체점검(tmp, { 파일목록: [file] });
  const result = scan();
  assert.equal(common.mock.callCount(), 1);
  assert.equal(result.메모, 0);
  assert.deepEqual(result.계획표.map(x => x.경로), [file]);
  process.env.SYNK_MEMORY_DIR = path.join(tmp, file);
  assert.deepEqual(scan(), result);
});

test('전체점검 — 파일목록 · 폴더집합을 넘겨도 결과가 같고, 코드 원문 사전 거르기는 걸리는 파일과 안 걸리는 파일(템플릿 보간 포함)을 예전과 똑같이 가른다', () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const 환경 = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete 환경[k];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '낡은곳전체-'));
  try {
    const 쓰기 = (rel, 글) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), 글); };
    const 표글 = fs.readFileSync(path.join(__dirname, '..', n.표길), 'utf8');
    쓰기(n.표길, 표글);
    쓰기('AGENTS.md', '# 입구\n\n- 화면 검수는 아르곤에게 먼저 보인다.\n- `tools/없는도구.js`를 본다.\n');
    쓰기('docs/문서_지도.md', '# 지도\n');
    const 코드 = {
      'tools/걸림.js': "log('화면 검수는 아르곤에게 먼저 보인다');\n",
      'tools/보간걸림.js': 'log(`${이름} 검수는 아르곤에게 보인다`);\n',
      'tools/보간무관.js': 'log(`${이름} 카본이 먼저 본다`);\n',
      'tools/주석.js': '// 아르곤 검수는 옛말이다\nconst x = 1;\n',
      'tools/키.js': "const 묶음 = { 아르곤: { 출처: '아르곤' } };\n",
      'tools/웹점검.js': "log('아르곤웹 점검을 돌린다');\n",
      'tools/무관.js': "log('카본 검수는 먼저 본다');\n",
      'tools/영문.py': "print('the Argon reviewer reads it')\nprint('Argon백업 경로 그대로')\n",
    };
    for (const [rel, 글] of Object.entries(코드)) 쓰기(rel, 글);
    const g = (args) => execFileSync('git', args, { cwd: tmp, env: 환경, encoding: 'utf8', windowsHide: true });
    g(['init', '-q', '-b', 'master']);
    g(['add', '-A']);

    // 원문 사전 거르기는 지금 표의 코드 꼴에서 켜진다
    const 표 = n.물러난표(표글);
    assert.ok(표.filter((e) => e.코드).length >= 1);
    assert.ok(표.filter((e) => e.코드).every((e) => n.원문거름안전(e.틀)), '지금 표의 코드 꼴은 모두 원문으로 거를 수 있다');

    const 단독 = n.전체점검(tmp, { 모두: true });
    const 목록 = g(['-c', 'core.quotePath=false', 'ls-files']).split('\n').filter(Boolean);
    const 폴더 = new Set();
    for (const f of 목록) { let d = path.posix.dirname(f); while (d && d !== '.' && !폴더.has(d)) { 폴더.add(d); d = path.posix.dirname(d); } }
    assert.deepEqual(n.전체점검(tmp, { 모두: true, 파일목록: 목록, 폴더집합: 폴더 }), 단독, '목록 · 폴더 집합을 넘겨도 같다');
    assert.deepEqual(n.전체점검(tmp, { 모두: true, 파일목록: 목록 }), 단독, '폴더 집합은 없으면 만든다');
    assert.ok(단독.사라짐.some((x) => x.경로 === 'AGENTS.md' && x.길 === 'tools/없는도구.js'));

    // 사전 거르기 없이 모든 코드 줄을 본 예전 셈과 코드 파일 걸림이 같다
    const 예전코드걸림 = n.물러난말({
      표,
      줄들: 목록.filter(n.코드파일).flatMap((p) => fs.readFileSync(path.join(tmp, p), 'utf8').split(/\r?\n/).map((글, i) => ({ 경로: p, 줄: i + 1, 글 }))),
    });
    const 코드걸림 = 단독.물러남.filter((x) => n.코드파일(x.경로));
    assert.deepEqual(코드걸림, 예전코드걸림);
    assert.deepEqual(코드걸림.map((x) => x.경로).sort(), ['tools/걸림.js', 'tools/보간걸림.js', 'tools/영문.py']);

    // 넘긴 목록을 그대로 쓴다(git을 다시 읽지 않는다) — 목록에서 뺀 코드 파일은 보지 않는다
    const 뺀목록 = 목록.filter((p) => p !== 'tools/걸림.js');
    assert.equal(n.전체점검(tmp, { 모두: true, 파일목록: 뺀목록 }).물러남.some((x) => x.경로 === 'tools/걸림.js'), false);

    // 공백이나 줄 머리처럼 코드글(문자열을 공백으로 이은 글)에서만 맞을 수 있는 꼴은 원문으로 거르지 않고 모든 줄을 본다
    for (const 꼴 of ['보인다 아르곤', '^아르곤', '아르곤$', '아르곤.검수', '아르곤\\s', '[^가]아르곤', "아르곤(?!')", '아르곤(?![!-~])', '(?=\\W)아르곤', '아르곤\\x20']) {
      assert.equal(n.원문거름안전(new RegExp(꼴)), false, 꼴);
    }
    assert.equal(n.원문거름안전(/아르곤/g), false, '전역 · 끈끈이 깃발은 거르지 않는다');
    assert.equal(n.원문거름안전(/아르곤(?![웹_\-.A-Za-z0-9]|웹)/), true);
    쓰기('tools/이음.js', "log('먼저 보인다', '아르곤에게 넘긴다');\n");
    g(['add', '-A']);
    쓰기(n.표길, JSON.stringify({ 말: [{ 꼴: '보인다 아르곤', 코드: true, 결정: '2026-11-11', 까닭: '시험' }] }));
    const 이음 = n.전체점검(tmp, { 모두: false });
    assert.ok(이음.물러남.some((x) => x.경로 === 'tools/이음.js'), '문자열 둘을 이은 코드글에서만 맞는 꼴도 놓치지 않는다');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('rsi-opt GA1 — 템플릿 리터럴 밖의 `${`(정규식 /[${]/)가 뒤 `}`까지 지워도 문자열 속 물러난 말은 사전 거르기에서 빠지지 않는다', () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const 환경 = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete 환경[k];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '낡은곳GA1-'));
  try {
    const 쓰기 = (rel, 글) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), 글); };
    const 표글 = fs.readFileSync(path.join(__dirname, '..', n.표길), 'utf8');
    쓰기(n.표길, 표글);
    쓰기('AGENTS.md', '# 입구\n');
    쓰기('docs/문서_지도.md', '# 지도\n');
    const 줄 = "log(/[${]/, '화면 검수는 아르곤에게 먼저 보인다', {});";
    쓰기('tools/정규식.js', `const a = 1;\n${줄}\n`);
    쓰기('tools/정규식무관.js', "log(/[${]/, '카본이 먼저 본다', {});\n");
    const g = (args) => execFileSync('git', args, { cwd: tmp, env: 환경, encoding: 'utf8', windowsHide: true });
    g(['init', '-q', '-b', 'master']);
    g(['add', '-A']);

    const 표 = n.물러난표(표글);
    assert.ok(표.filter((e) => e.코드).every((e) => n.원문거름안전(e.틀)), '원문 사전 거르기가 켜진 상태에서 본다');
    // 예전 거르기(`${…}` 치환본만 보기)는 이 줄의 물러난 말을 지워 파일 · 줄을 모두 놓쳤다
    const 꼴맞나 = (s) => 표.filter((e) => e.코드).some((e) => { e.틀.lastIndex = 0; return e.틀.test(s); });
    assert.equal(꼴맞나(줄.replace(/\$\{[^}\r\n]*\}/g, ' ')), false, '치환본만으로는 맞지 않는 줄이어야 회귀 시험이 된다');
    assert.equal(꼴맞나(줄), true);

    const r = n.전체점검(tmp, { 모두: true });
    const 걸림 = r.물러남.filter((x) => x.경로 === 'tools/정규식.js');
    assert.equal(걸림.length, 1, '사전 거르기를 지나 물러남에 정확히 한 번 잡힌다');
    assert.deepEqual([걸림[0].줄, 걸림[0].글], [2, 줄]);
    assert.equal(r.물러남.some((x) => x.경로 === 'tools/정규식무관.js'), false, '물러난 말이 없는 같은 꼴 줄은 걸리지 않는다');

    // 사전 거르기 없이 모든 코드 줄을 본 셈과 코드 파일 걸림이 같다
    const 예전코드걸림 = n.물러난말({
      표,
      줄들: ['tools/정규식.js', 'tools/정규식무관.js'].flatMap((p) => fs.readFileSync(path.join(tmp, p), 'utf8').split(/\r?\n/).map((글, i) => ({ 경로: p, 줄: i + 1, 글 }))),
    });
    assert.deepEqual(r.물러남.filter((x) => n.코드파일(x.경로)), 예전코드걸림);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ── 바로올리기로 실제 push ───────────────────────────────────────────────

test('사라진 길 묶음은 같은 줄의 두 길, 접두어, 경로마다 마지막 줄의 공백을 보존한다', t => {
  const { 공용 } = 새판(t, { 파일: { 'AGENTS.md': 'old/x old/xx 같이   \nold/x만   \nold/xx도   \nother   \n', 'old/x': 'x', 'old/xx': 'xx', 'other': 'other' } });
  const O = 공용.머리();
  공용.g('rm', '--', 'old/x', 'old/xx', 'other');
  공용.g('commit', '-qm', '삭제');
  const 머리 = 공용.머리();
  const 보기 = (열, 단건만) => {
    let 묶음 = 0, 단건 = 0;
    const git = args => {
      if (args.filter(a => a === '-e').length > 1) {
        묶음++;
        if (단건만) throw new Error('묶음 출력 한도');
      } else if (args.includes('grep')) 단건++;
      return 공용.g('-c', `grep.column=${열}`, ...args).trim();
    };
    return { 결과: n.push검사({ git, O, 머리 }), 묶음, 단건 };
  };
  for (const 열 of [false, true]) {
    const { 결과, 묶음, 단건 } = 보기(열, false);
    assert.equal(묶음, 1);
    assert.equal(단건, 열 ? 3 : 0);
    assert.deepEqual(결과, 보기(열, true).결과);
    assert.equal(결과.알림.length, 3);
    assert.match(결과.알림.join('\n'), /old\/x를 지금 읽히는 문서 3줄/);
  }
});

test('사라진 길 묶음은 원래 Git의 경로 정규화와 경로별 출력 끝 처리를 보존한다', () => {
  const 보기 = (길들, 본문들) => {
    const 호출 = [];
    const git = args => {
      if (args.includes('--name-status')) return 길들.map(p => 'D\t' + p).join('\n');
      if (args.includes('ls-tree')) return 'AGENTS.md';
      if (!args.includes('grep')) return '';
      const 찾을 = args.flatMap((a, i) => a === '-e' ? [args[i + 1].normalize('NFC')] : []);
      호출.push(찾을.length);
      return 본문들.flatMap((s, i) => 찾을.some(p => s.includes(p)) ? [`head:AGENTS.md:${i + 1}:${s}`] : []).join('\n').trim();
    };
    return { 결과: n.push검사({ git, O: 'base', 머리: 'head' }), 호출 };
  };
  for (const 끝 of ['\r', '\u2028', '\u2029']) {
    const { 결과, 호출 } = 보기(['a.txt', 'b.txt'], ['a.txt' + 끝, 'b.txt' + 끝]);
    assert.deepEqual(호출, [2, 1, 1]);
    assert.deepEqual(결과.항목.map(x => x.글), ['a.txt', 'b.txt']);
  }
  const 원판 = Object.getOwnPropertyDescriptor(process, 'platform');
  try {
    Object.defineProperty(process, 'platform', { ...원판, value: 'darwin' });
    const { 결과, 호출 } = 보기(['cafe\u0301.txt', 'b.txt'], ['café.txt']);
    assert.deepEqual(호출, [1, 1]);
    assert.deepEqual(결과.항목.map(x => x.글), ['café.txt']);
  } finally { Object.defineProperty(process, 'platform', 원판); }
});

const 결정머리 = '# 결정\n\n| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n';
const 바탕파일 = () => ({
  'AGENTS.md': '# 입구\n\n- 검수는 `tools/x.js`로 본다.\n',
  'docs/문서_지도.md': '# 지도\n\n| 내용 | 원문 |\n|---|---|\n| 백업 | [로드맵](../experiences/solo-backup-rust/ROADMAP.md) |\n',
  'docs/_ops/결정.md': `${결정머리}${행('2026-11-01', '[옛 · 행] 옛 행')}\n`,
  'docs/_ops/트랙.md': '# 트랙\n',
  'tools/x.js': '// x\n',
  'tools/lib/물러난말.json': fs.readFileSync(path.join(__dirname, '..', n.표길), 'utf8'),
  'experiences/solo-backup-rust/ROADMAP.md': '# 로드맵\n\n## 3. 이기는 가설\n\n- 가설 하나\n\n## 7. 유호님 차례와 돈\n\n| 때 | 할 일 |\n|---|---|\n| 1단계 | 손님용 B2 계정 만들기 |\n',
  'experiences/solo-backup-rust/STAGE1_DESIGN.md': '# 설계\n\n## 4. 화면\n\n- 뼈대부터 다시 짠다 → 화면 시안 둘 → 유호님이 고르기\n',
});

test('바로올리기 — 낡은 곳은 알리기만 하고, 닿은 절의 계획 표 머리 줄이 없으면 막고, --계획표건너뜀이면 까닭을 남기고 올린다', async (t) => {
  const 판 = 새판(t, { 파일: 바탕파일() });
  const 워 = 판.워크트리('wt');
  // 1) 로드맵의 다른 절만 고친 push — §7의 머리 줄이 없어도 막지 않는다(D5)
  워.쓰기('experiences/solo-backup-rust/ROADMAP.md', 바탕파일()['experiences/solo-backup-rust/ROADMAP.md'].replace('- 가설 하나', '- 가설 하나\n- 가설 둘'));
  const 다른절 = await 도구.올리기({ 저장소: 워.폴더, 모두: true, 메시지: '가설', 실행: true });
  assert.equal(다른절.결과, '올림', JSON.stringify(다른절));
  assert.equal(다른절.계획표, undefined);
  // 2) §7을 고친 push — 멈춘다
  워.쓰기('experiences/solo-backup-rust/ROADMAP.md', fs.readFileSync(path.join(워.폴더, 'experiences/solo-backup-rust/ROADMAP.md'), 'utf8').replace('| 1단계 | 손님용 B2 계정 만들기 |', '| 1단계 | 손님용 B2 계정 만들기 |\n| 2단계 | 시범 5명 |'));
  const 막힘 = await 도구.올리기({ 저장소: 워.폴더, 모두: true, 메시지: '차례' });
  assert.equal(막힘.결과, '멈춤', JSON.stringify(막힘));
  assert.match(막힘.이유, /머리 줄이 없다/);
  assert.equal(막힘.계획표.막음[0].머리, '7. 유호님 차례와 돈');
  assert.match(도구._시험.올리기글(막힘), /✗ 계획 표 머리 줄 없음: experiences\/solo-backup-rust\/ROADMAP\.md:\d+ 「7\. 유호님 차례와 돈」/);
  const 건너뜀 = await 도구.올리기({ 저장소: 워.폴더, 모두: true, 메시지: '차례', 계획표건너뜀: '시험 — 표 주인이 머리 줄을 단다', 실행: true });
  assert.equal(건너뜀.결과, '올림', JSON.stringify(건너뜀));
  assert.match(require('node:child_process').execFileSync('git', ['--git-dir', 판.원격, 'log', '-1', '--format=%B', 'master'], { encoding: 'utf8' }), /계획표 검사 건너뜀: 시험 — 표 주인이 머리 줄을 단다/);
  // 3) 결정 행 · 물러난 낱말 · 지운 파일 — 알림만, push는 된다
  워.쓰기('docs/_ops/결정.md', `${결정머리}${[행('2026-11-01', '[옛 · 행] 옛 행'), 행('2026-11-13', '[1인 기업 업무 백업 앱 · 0.7.0 화면 시안 고르기 · 유호님 결정] 시안 A 「확인서」로 간다. [README](../../experiences/solo-backup-rust/ui-mockups/README.md)')].join('\n')}\n`);
  워.쓰기('AGENTS.md', '# 입구\n\n- 검수는 `tools/x.js`로 본다.\n- 화면 검수는 아르곤에게 먼저 보인다.\n');
  fs.rmSync(path.join(워.폴더, 'tools/x.js'));
  const 알림 = await 도구.올리기({ 저장소: 워.폴더, 모두: true, 메시지: '결정', 실행: true });
  assert.equal(알림.결과, '올림', JSON.stringify(알림));
  const 글 = 알림.낡은곳.join('\n');
  assert.match(글, /결정 「0\.7\.0 화면 시안 고르기」\(11-13\)와 낱말이 겹치는데 이번 push에서 그대로인 줄 1개 — experiences\/solo-backup-rust\/STAGE1_DESIGN\.md:5/);
  assert.match(글, /물러난 낱말이 든 줄을 더했다 1개 — AGENTS\.md 「아르곤」/);
  assert.match(글, /이 push가 지우거나 옮긴 tools\/x\.js를 지금 읽히는 문서 1줄이 아직 가리킨다 — AGENTS\.md:3/);
  assert.match(도구._시험.올리기글(알림), /낡은 곳\(막지 않음\): 결정 「0\.7\.0 화면 시안 고르기」/);
  // 실제로 올린 push의 알림 줄은 시험 폴더(바로올리기판이 정한 SYNK_낡은곳폴더)에 남는다 — 실제 기록에는 섞이지 않는다
  const 남긴 = fs.readFileSync(path.join(process.env.SYNK_낡은곳폴더, '알림.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(남긴.some((x) => x.종류 === '결정' && x.경로 === 'experiences/solo-backup-rust/STAGE1_DESIGN.md'), JSON.stringify(남긴));
  assert.ok(남긴.some((x) => x.종류 === '낱말' && x.경로 === 'AGENTS.md'));
  assert.ok(남긴.some((x) => x.종류 === '길' && x.경로 === 'AGENTS.md'));
});
