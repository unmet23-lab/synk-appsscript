'use strict';
/**
 * tools/현장노트닫기.js 시험 — os.tmpdir() 아래 임시 폴더만 쓰고 끝나면 지운다. 저장소의 실제 docs/는 읽지 않는다.
 *   node --test tests/현장노트닫기.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 도구 = require('../tools/현장노트닫기.js');

const 오늘 = '2026-12-02';
const 슬 = 도구.슬러그;

function 방만들기(t, 이름) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), `synk-fieldnote-${이름}-`));
  t.after(() => fs.rmSync(방, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return 방;
}
const 쓰기 = (뿌리, 상대, 글) => { const p = path.join(뿌리, ...상대.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 글); };
const 읽기 = (뿌리, 상대) => fs.readFileSync(path.join(뿌리, ...상대.split('/')), 'utf8');
const 있나 = (뿌리, 상대) => fs.existsSync(path.join(뿌리, ...상대.split('/')));
const 절 = (제목, ...본문) => [`### ${제목}`, ...(본문.length ? 본문 : ['- 증상: 본문']), ''];
const 노트 = ({ 먼저 = ['- 핵심 한 줄'], 절이름 = '셸', 절들 = [] } = {}) => ['# 현장 노트 · 시험', '', '> 머리말', '', '## 먼저 볼 것', '', ...먼저, '', `## ${절이름}`, '', ...절들.flat()].join('\n');
const 제목들 = (r) => r.옮김.map((x) => x.제목);

test('슬러그: 깃허브 꼴로 기호를 빼고 빈칸마다 붙임표를 쓴다 — 실제 노트의 앵커와 같다', () => {
  assert.equal(슬('유호님께 드린 bash 꼴 명령이 앱 터미널(PowerShell 7)에서 `C:\\c\\Users\\…` 경로 오류로 끝난다 — 유호님이 칠 명령은 PowerShell 꼴로 드린다 (2026-11-12 Claude)'),
    '유호님께-드린-bash-꼴-명령이-앱-터미널powershell-7에서-ccusers-경로-오류로-끝난다--유호님이-칠-명령은-powershell-꼴로-드린다-2026-11-12-claude');
  assert.equal(슬('[링크](x.md) 제목 · `코드` (10-01 GPT)'), '링크-제목--코드-10-01-gpt');
});

test('30일 기준: 제목 날짜가 30일을 넘긴 절만 옮기고, 30일째와 때를 모르는 절은 남긴다 — 연도 없는 날짜는 가장 가까운 과거', () => {
  const 글 = [
    '# 현장 노트 · 시험', '', '## 먼저 볼 것', '', '- 핵심 한 줄', '', '## 셸', '',
    ...절('옛 가 (2026-11-01 Claude)'),
    ...절('경계 나 (2026-11-02)'),
    ...절('연도 없는 다 (10-01 GPT)'),
    ...절('달과 날로 적은 사 (10월 28일)'),
    ...절('달과 날로 적은 아 (11월 28일 Claude)'),
    ...절('날짜 없는 라'),
    ...절('작년 마 (12-20)'),
    '## 다른 절', '',
    ...절('옛 바 (2026-09-30)'),
  ].join('\n');
  const r = 도구.노트넘기기(글, null, { 이름: '시험.md', 오늘 });
  assert.deepEqual(제목들(r), ['옛 가 (2026-11-01 Claude)', '연도 없는 다 (10-01 GPT)', '달과 날로 적은 사 (10월 28일)', '작년 마 (12-20)', '옛 바 (2026-09-30)']);
  assert.equal(r.셈.기간안, 2);
  assert.equal(r.셈.날짜없음, 1);
  assert.equal(r.문, ['# 현장 노트 · 시험', '', '## 먼저 볼 것', '', '- 핵심 한 줄', '', '## 셸', '', ...절('경계 나 (2026-11-02)'), ...절('달과 날로 적은 아 (11월 28일 Claude)'), ...절('날짜 없는 라'), '## 다른 절', ''].join('\n'));
  // 새 지난기록은 원본 큰 제목에 「지난 기록」을 달고, 원래 ## 절 이름으로 묶는다
  assert.ok(r.보관글.startsWith('# 현장 노트 · 시험 · 지난 기록\n\n> [시험](../시험.md)에서 옮긴 항목이다'));
  assert.ok(r.보관글.includes(`\n## 셸에서 (${오늘} 자동 이관 · 30일 지남)\n\n### 옛 가 (2026-11-01 Claude)\n- 증상: 본문\n\n### 연도 없는 다 (10-01 GPT)`));
  assert.ok(r.보관글.includes(`\n## 다른 절에서 (${오늘} 자동 이관 · 30일 지남)\n\n### 옛 바 (2026-09-30)\n- 증상: 본문\n`));
  // 일수를 줄이면 경계도 따라간다
  assert.ok(제목들(도구.노트넘기기(글, null, { 이름: '시험.md', 오늘, 일수: 29 })).includes('경계 나 (2026-11-02)'));
  // 마지막 절을 빼도 끝 줄바꿈은 그대로다(빈 줄 없이 붙은 절)
  const 붙은 = '# 노트\n\n## 셸\n\n### 남음\n- 가\n### 옛 (2026-01-01)\n- 나\n';
  assert.equal(도구.노트넘기기(붙은, null, { 이름: '시험.md', 오늘 }).문, '# 노트\n\n## 셸\n\n### 남음\n- 가\n');
  assert.equal(도구.노트넘기기(붙은.replace(/\n/g, '\r\n'), null, { 이름: '시험.md', 오늘 }).문, '# 노트\r\n\r\n## 셸\r\n\r\n### 남음\r\n- 가\r\n');
});

test('날짜 없는 제목은 그 절의 줄을 마지막으로 고친 날로 보고, 이력을 못 읽거나 커밋하지 않은 줄이 있으면 남긴다', () => {
  const 글 = 노트({ 절들: [절('오래 그대로인 절'), 절('얼마 전에 고친 절'), 절('이력이 빈 절'), 절('오래된 절에 막음만 새로 적음', '- 증상: 가', '- 막음: tools/공개.js')] });
  const 줄 = 글.split('\n'), 날 = (v) => Date.parse(`${v}T00:00:00Z`);
  const 자리 = (제목) => 줄.indexOf(`### ${제목}`);
  const 줄날 = 줄.map(() => 날('2026-10-05'));
  줄날[자리('얼마 전에 고친 절') + 1] = 날('2026-11-20');
  delete 줄날[자리('이력이 빈 절') + 1];
  줄날[자리('오래된 절에 막음만 새로 적음') + 2] = 날('2026-12-01');
  const r = 도구.노트넘기기(글, null, { 이름: '시험.md', 오늘, 고친날: () => 줄날 });
  assert.deepEqual(제목들(r), ['오래 그대로인 절', '오래된 절에 막음만 새로 적음']);
  assert.deepEqual([r.셈.기간안, r.셈.날짜없음], [1, 1]);
  assert.equal(도구.노트넘기기(글, null, { 이름: '시험.md', 오늘, 고친날: () => null }).셈.날짜없음, 4);
});

test('도구가 막는다고 적은 절은 이레만 지나면 옮기고, 유호님 말씀이 든 절은 담당 원문을 적은 것만 옮긴다', () => {
  const 말씀 = '- 유호님이 09-01에 「창을 띄우지 마」라고 하셨다';
  const r = 도구.노트넘기기(노트({ 절들: [
    절('막힌 함정 (2026-11-24)', '- 증상: 가', '- 막음: tools/공개.js'),
    절('막은 지 이레 안 된 함정 (2026-11-25)', '- 증상: 가', '- 막음: tools/공개.js'),
    절('말씀이 든 절 (2026-09-01)', 말씀),
    절('말씀을 담당 원문으로 옮긴 절 (2026-09-01)', 말씀, '- 말씀 원문: [운영 원칙](../AI_운영원칙.md)'),
  ] }), null, { 이름: '시험.md', 오늘 });
  assert.deepEqual(제목들(r), ['막힌 함정 (2026-11-24)', '말씀을 담당 원문으로 옮긴 절 (2026-09-01)']);
  assert.deepEqual([r.셈.기간안, r.셈.말씀], [1, 1]);
});

test('남는 절은 오래된 덧붙임을 지난기록으로 접고, 말씀이나 누가 가리키는 앵커가 든 덧붙임은 남긴다', (t) => {
  const 방 = 방만들기(t, 'fold');
  const 접는줄 = '- 앞선 기록은 [지난기록](지난기록/시험.md)에 있다.';
  const 남는줄 = ['- 증상: 지금도 본다 (2026-11-30)', '- 09-02 유호님이 「그대로 둬」라고 하셨다', '- <a id="pinned"></a>09-03 덧붙임: 카드가 가리킨다'];
  쓰기(방, 'docs/현장노트/시험.md', 노트({ 절들: [
    절('고쳐 쓰는 절 (2026-08-01)', 남는줄[0], '- 09-01 덧붙임: 옛 이야기 [옆](#pinned)', '  - 들여 쓴 줄', '- 증상: 덧붙임에 이어진 줄', '- 다시 확인: 절에 처음 나온 이름표', 남는줄[1], 남는줄[2]),
    절('짧은 절 (2026-11-30)', '- 증상: 가', '- 11-20 덧붙임: 아직 이르다'),
    절('6KB를 넘는 절 (2026-11-30)', `- 증상: ${'가'.repeat(2100)}`, '- 11-20 덧붙임: 큰 절은 이레면 접는다'),
  ] }));
  쓰기(방, 'docs/다른.md', '[보기](현장노트/시험.md#pinned)\n');
  const r = 도구.닫기(방, { 오늘, 실행: true });
  assert.deepEqual(r.파일별[0].접음, ['고쳐 쓰는 절 (2026-08-01)', '6KB를 넘는 절 (2026-11-30)']);
  const 뒤 = 읽기(방, 'docs/현장노트/시험.md'), 보관 = 읽기(방, 'docs/현장노트/지난기록/시험.md');
  assert.ok(뒤.includes([남는줄[0], '- 다시 확인: 절에 처음 나온 이름표', 남는줄[1], 남는줄[2], 접는줄, ''].join('\n')));
  assert.ok(뒤.includes('- 11-20 덧붙임: 아직 이르다') && !뒤.includes('큰 절은 이레면 접는다'));
  assert.ok(보관.includes(`## 남은 항목의 앞선 기록 (${오늘} 자동 이관)\n\n### 고쳐 쓰는 절 (2026-08-01) (앞선 기록)\n- 09-01 덧붙임: 옛 이야기 [옆](../시험.md#pinned)\n  - 들여 쓴 줄\n- 증상: 덧붙임에 이어진 줄\n`));
  // 다시 돌리면 그대로고, 지난기록만 쓰고 끊긴 회차는 원본에서만 뺀다
  assert.equal(도구.닫기(방, { 오늘, 실행: true }).옮긴총수, 0);
  쓰기(방, 'docs/현장노트/시험.md', 뒤.replace(접는줄, `- 09-01 덧붙임: 옛 이야기 [옆](#pinned)\n  - 들여 쓴 줄\n- 증상: 덧붙임에 이어진 줄\n${접는줄}`));
  assert.deepEqual(도구.닫기(방, { 오늘, 실행: true }).바뀐경로, ['docs/현장노트/시험.md']);
  assert.equal(읽기(방, 'docs/현장노트/시험.md'), 뒤);
  assert.equal(읽기(방, 'docs/현장노트/지난기록/시험.md'), 보관);
});

test('덧붙임의 나이는 줄 머리의 날짜로만 재고, 들여 쓰지 않은 표가 이어진 덧붙임은 접지 않는다', () => {
  const 접힘 = (...줄들) => 도구.절접기(`# 노트\n\n## 셸\n\n### 절 (2026-11-20)\n- 증상: 멈춘다\n${줄들.join('\n')}\n`, null, { 이름: '시험.md', 오늘 }).접음.length > 0;
  const 표 = [
    ['- 덧붙임: 창이 뜰 때까지 10-20초 기다린다', false],
    ['- 정정: 한 번에 10-15개만 올린다', false],
    ['- 덧붙임: 12-31에 다시 잰다', false],
    ['- 다시 겪음: 1월 5일 갱신 뒤 다시 본다', false],
    ['- 덧붙임: 날짜 없는 말', false],
    ['- 11-29 덧붙임: 어제 적은 말', false],
    ['- 09-01 덧붙임: 오래된 말', true],
    ['- 덧붙임(09-01): 오래된 말', true],
    ['- **09-01** 오래된 말', true],
    ['- 9월 1일 다시 겪었다', true],
    ['- 9월 1일에는 첫 시도에서 같은 오류가 났다', true],
    ['- 9월 1일. 원문이 늘었다', true],
    ['- **9월 1일** 다시 겪었다', true],
    ['- 덧붙임(9월 1일) 다시 겪었다', true],
    ['- 9월 1일 덧붙임: 다시 겪었다', true],
    ['- 11월 20일에 다시 겪었다', false],
    ['- 09-01 덧붙임: 11-28에 다시 고쳤다', false],
    ['- 09-01 덧붙임: 표\n| 가 | 나 |\n|---|---|', false],
  ];
  assert.deepEqual(표.map(([줄]) => [줄, 접힘(줄)]), 표);
});

test('함께 옮긴 항목끼리의 링크와, 먼저 옮겨진 항목이 가리키던 링크는 지난기록 안의 앵커로 바꾼다', (t) => {
  const 나 = ['### 나 함정 (2026-09-02)', '<a id="na"></a>', '- 고침: 다시 켠다', ''];
  const 방 = 방만들기(t, 'anchors');
  쓰기(방, 'docs/현장노트/시험.md', ['# 노트', '', '## 셸', '', '### 가 함정 (2026-09-01)', '- 고침은 [나](#na)와 같다. `[그대로](#na)`', '', ...나].join('\n'));
  쓰기(방, 'docs/현장노트/지난기록/시험.md', '# 노트 · 지난 기록\r\n\r\n### 옛 함정 (2026-08-01)\r\n- [나](../시험.md#na)와 [다](../시험.md#da)\r\n');
  도구.닫기(방, { 오늘, 실행: true });
  const 보관 = 읽기(방, 'docs/현장노트/지난기록/시험.md');
  assert.ok(보관.includes('- 고침은 [나](#na)와 같다. `[그대로](#na)`\r\n'));
  assert.ok(보관.includes('- [나](#na)와 [다](../시험.md#da)\r\n'), '옮기지 않은 앵커는 원본을 그대로 가리킨다');
  assert.equal(도구.닫기(방, { 오늘, 실행: true }).옮긴총수, 0);
  // 지난기록만 쓰고 끊긴 회차를 다시 돌려도 본문이 다르다고 보지 않는다
  쓰기(방, 'docs/현장노트/시험.md', ['# 노트', '', '## 셸', '', '### 가 함정 (2026-09-01)', '- 고침은 [나](#na)와 같다. `[그대로](#na)`', '', ...나].join('\n'));
  assert.equal(도구.닫기(방, { 오늘, 실행: true }).옮긴총수, 2);
  assert.equal(읽기(방, 'docs/현장노트/지난기록/시험.md'), 보관);
});

test('항목을 옮기면 다른 노트의 지난기록과 트랙, 결정 보관에서 그 항목을 가리키던 링크도 새 자리로 돌린다', (t) => {
  const 방 = 방만들기(t, 'other-notes');
  쓰기(방, 'docs/현장노트/셸.md', '# 셸\n\n## 셸\n\n### 옮길 함정 (2026-09-01)\n<a id="move"></a>\n- 고침: 다시 켠다\n\n### 남는 함정 (2026-11-28)\n<a id="stay"></a>\n- 고침: 기다린다\n');
  쓰기(방, 'docs/현장노트/깃.md', '# 깃\n');
  쓰기(방, 'docs/현장노트/지난기록/깃.md', '# 깃 지난 기록\n\n- [셸](../셸.md#move)과 `[셸](../셸.md#move)`, [남는 것](../셸.md#stay)\n');
  쓰기(방, 'docs/_ops/보관/트랙_2026-09.md', '# 끝난 작업\r\n\r\n- 고쳤다. [셸](../../현장노트/%EC%85%B8.md#move)\r\n');
  도구.닫기(방, { 오늘, 실행: true });
  assert.equal(읽기(방, 'docs/현장노트/지난기록/깃.md'), '# 깃 지난 기록\n\n- [셸](셸.md#move)과 `[셸](../셸.md#move)`, [남는 것](../셸.md#stay)\n');
  assert.equal(읽기(방, 'docs/_ops/보관/트랙_2026-09.md'), '# 끝난 작업\r\n\r\n- 고쳤다. [셸](../../현장노트/지난기록/셸.md#move)\r\n');
});

test('카드 원장 보호: 현장 카드 `원문`이 가리키는 절(제목 슬러그 · 빈 줄이 끼어도 바로 위의 앵커)은 옮기지 않는다', (t) => {
  const 방 = 방만들기(t, 'card');
  const 제목 = '카드가 제목으로 가리킴 (2026-09-02)';
  쓰기(방, 'docs/현장노트/시험.md', 노트({ 절들: [
    ['<a id="card-anchor"></a>', '', ...절('카드가 앵커로 가리킴 (2026-09-01)')],
    절(제목),
    절('아무도 안 가리킴 (2026-09-03)'),
  ] }));
  쓰기(방, 'docs/현장카드/운영.json', JSON.stringify({ 카드: [
    { id: 'T-1', 원문: 'docs/현장노트/시험.md#card-anchor' },
    { id: 'T-2', 원문: `docs/현장노트/시험.md#${슬(제목)}` },
  ] }, null, 2));
  const 모음 = new Map();
  도구.카드가리킴(읽기(방, 'docs/현장카드/운영.json'), ['시험.md'], 모음);
  assert.deepEqual([...모음.get('시험.md')].sort(), [도구.느슨('card-anchor'), 도구.느슨(슬(제목))].sort());
  const r = 도구.닫기(방, { 오늘 });
  assert.deepEqual(r.파일별[0].옮김.map((x) => x.제목), ['아무도 안 가리킴 (2026-09-03)']);
  assert.equal(r.파일별[0].셈.가리킴, 2);
});

test('가리킴 보호: 활성 문서 · 코드의 <파일명>#앵커와 같은 파일 남는 줄의 연쇄 ](#앵커)는 지키고, 지난기록 · 보관 쪽 가리킴과 옮겨지는 절의 가리킴은 지키지 않는다', (t) => {
  const 방 = 방만들기(t, 'refs');
  const F = '다른 문서가 가리킴 (2026-09-02)', L = '인코딩으로 가리킴 (2026-09-03)', K = '지난기록만 가리킴 (2026-09-04)';
  const G = '먼저 볼 것이 가리킴 (2026-09-05)', H = '연쇄로 지켜짐 (2026-09-06)', I = '옮겨질 절이 가리킴 (2026-09-07)', J = '옮겨지는 절만 가리킴 (2026-09-08)';
  const B = '보관만 가리킴 (2026-09-09)', N = '모듈만 가리킴 (2026-09-10)', W = '기다리는 일이 가리킴 (2026-09-11)';
  쓰기(방, 'docs/현장노트/시험.md', 노트({ 먼저: [`- 핵심 ([자세히](#${슬(G)}))`], 절들: [
    ['<a id="tool-anchor"></a>', ...절('도구가 가리킴 (2026-09-01)')],
    절(F), 절(L), 절(K),
    절(G, `- 이어서 [다음](#${슬(H)})`),
    절(H),
    절(I, `- [저쪽](#${슬(J)})`),
    절(J), 절(B), 절(N), 절(W),
  ] }));
  쓰기(방, 'tools/x.js', '// 근거: docs/현장노트/시험.md#tool-anchor\n');
  쓰기(방, 'docs/다른.md', `[보기](현장노트/시험.md#${슬(F)}).\n`);
  쓰기(방, 'AGENTS.md', `[인코딩](docs/현장노트/${encodeURIComponent('시험.md')}#${encodeURIComponent(슬(L))})\n`);
  쓰기(방, 'docs/지난.md', `[옛](현장노트/지난기록/시험.md#${슬(K)})\n`);
  쓰기(방, 'docs/_ops/보관/옛.md', `[옛](../../현장노트/시험.md#${슬(B)})\n`);
  쓰기(방, 'docs/_ops/보관/트랙_기다림.md', `- [기다림](../../현장노트/시험.md#${슬(W)})\n`);
  쓰기(방, 'tools/node_modules/m/README.md', `시험.md#${슬(N)}\n`);
  const r = 도구.닫기(방, { 오늘 });
  assert.deepEqual(r.파일별[0].옮김.map((x) => x.제목), [K, I, J, B, N]);
  assert.equal(r.파일별[0].셈.가리킴, 4);
  assert.equal(r.파일별[0].셈.안쪽가리킴, 2);
  // 함께 옮겨지는 절을 가리키던 링크는 지난기록 안에서 이어진다
  assert.ok(r.쓸.get('docs/현장노트/지난기록/시험.md').includes(`- [저쪽](#${슬(J)})`));
});

test('최근 덧붙임 보호: 본문에 30일 안 날짜(MM-DD · YYYY-MM-DD · M월 D일 · 앞날)가 있으면 남기고, 옛 덧붙임만 있으면 옮긴다', () => {
  const 글 = 노트({ 절들: [
    절('덧붙임 있음 (2026-09-01)', '- 증상: 가', '- 11-25 덧붙임: 다시 났다'),
    절('정정 있음 (2026-09-02)', '- 2026-11-28 정정: 원인이 달랐다'),
    절('다시 확인 있음 (2026-09-03)', '- 다시 확인(11월 20일): 그대로다'),
    절('옛 덧붙임만 (2026-09-04)', '- 10-01 덧붙임: 옛 이야기'),
    절('앞날 예정 (2026-09-05)', '- 2027-01-05에 다시 볼 것'),
    절('제목에 재발 (2026-09-06 · 11-30 재발)'),
  ] });
  const r = 도구.노트넘기기(글, null, { 이름: '시험.md', 오늘 });
  assert.deepEqual(제목들(r), ['옛 덧붙임만 (2026-09-04)']);
  assert.equal(r.셈.최근덧붙임, 5);
});

test('옮길 때: 상대 링크만 지난기록에 맞추고, 원본 CRLF · 지난기록 LF를 각각 지키며, 있던 지난기록은 앞에 그대로 둔다 — 다시 돌리면 그대로다', (t) => {
  const 방 = 방만들기(t, 'links');
  const 원문 = 노트({ 절들: [
    절('링크 많은 절 (2026-09-01)',
      '- [앵커](#somewhere) · [지난](지난기록/시험.md#old) · [옆](./README.md) · [위](../AI.md) · [밖](https://example.com/a) · `[백틱](#x)` · [뿌리](/docs/a.md) · [꺾쇠](<#y>)',
      '```js', '[울타리 안](#fence)', '```'),
    절('남는 절 (2026-11-30)'),
  ] }).replace(/\n/g, '\r\n');
  const 옛보관 = '# 현장 노트 · 시험 · 지난 기록\n\n> 옛 머리\n\n### 옛 항목\n- 옛 본문\n\n\n';
  쓰기(방, 'docs/현장노트/시험.md', 원문);
  쓰기(방, 'docs/현장노트/지난기록/시험.md', 옛보관);
  const r = 도구.닫기(방, { 오늘, 실행: true });
  assert.deepEqual(r.바뀐경로.sort(), ['docs/현장노트/시험.md', 'docs/현장노트/지난기록/시험.md']);
  const 뒤원본 = 읽기(방, 'docs/현장노트/시험.md'), 뒤보관 = 읽기(방, 'docs/현장노트/지난기록/시험.md');
  assert.equal(/[^\r]\n/.test(뒤원본), false, '원본은 CRLF 그대로');
  assert.ok(!뒤원본.includes('링크 많은 절') && 뒤원본.includes('### 남는 절 (2026-11-30)'));
  assert.equal(뒤보관.includes('\r'), false, '지난기록은 LF 그대로');
  assert.equal(뒤보관, `${옛보관.replace(/\n+$/, '')}\n\n## 셸에서 (${오늘} 자동 이관 · 30일 지남)\n\n### 링크 많은 절 (2026-09-01)\n`
    + '- [앵커](../시험.md#somewhere) · [지난](시험.md#old) · [옆](../README.md) · [위](../../AI.md) · [밖](https://example.com/a) · `[백틱](#x)` · [뿌리](/docs/a.md) · [꺾쇠](<../시험.md#y>)\n'
    + '```js\n[울타리 안](#fence)\n```\n');
  // 다시 돌리면 옮길 것이 없고 파일은 그대로다
  const 둘 = 도구.닫기(방, { 오늘, 실행: true });
  assert.equal(둘.옮긴총수, 0);
  assert.equal(읽기(방, 'docs/현장노트/시험.md'), 뒤원본);
  assert.equal(읽기(방, 'docs/현장노트/지난기록/시험.md'), 뒤보관);
});

test('멱등성: 지난기록만 쓰고 끊긴 회차를 다시 돌리면 다시 붙이지 않고 원본에서만 빼며, 같은 제목인데 본문이 다르면 남긴다', (t) => {
  const 방 = 방만들기(t, 'idem');
  const 원문 = 노트({ 절들: [절('옛 절 (2026-09-01)', '- 증상: 가', '- [옆](#a)'), 절('남는 절 (2026-11-30)')] });
  쓰기(방, 'docs/현장노트/시험.md', 원문);
  const 첫 = 도구.노트넘기기(원문, null, { 이름: '시험.md', 오늘 });
  쓰기(방, 'docs/현장노트/지난기록/시험.md', 첫.보관글);   // 지난기록을 쓴 뒤 원본을 쓰기 전에 끊겼다
  const 다시 = 도구.닫기(방, { 오늘, 실행: true });
  assert.deepEqual(다시.바뀐경로, ['docs/현장노트/시험.md']);
  assert.equal(다시.파일별[0].옮김[0].붙임, false);
  assert.equal(읽기(방, 'docs/현장노트/시험.md'), 첫.문);
  assert.equal(읽기(방, 'docs/현장노트/지난기록/시험.md'), 첫.보관글);
  assert.equal(읽기(방, 'docs/현장노트/지난기록/시험.md').split('### 옛 절 (2026-09-01)').length, 2, '제목은 한 번만');
  // 같은 제목이 지난기록에 있는데 본문이 다르면(되돌려 고친 항목) 원본에서 빼지 않는다
  const 다른보관 = '# 지난\n\n### 옛 절 (2026-09-01)\n- 증상: 옛 판\n';
  const r = 도구.노트넘기기(원문, 다른보관, { 이름: '시험.md', 오늘 });
  assert.deepEqual(제목들(r), []);
  assert.equal(r.문, 원문);
  assert.equal(r.셈.본문다름, 1);
  assert.match(r.남김[0].까닭, /본문이 다르다/);
});

test('검산: 옛 지난기록이 바뀌었거나 빠진 절의 제목 · 줄이 새 지난기록에 없으면 던진다', () => {
  const 글 = 노트({ 절들: [절('옛 가 (2026-09-01)'), 절('남는 절 (2026-11-30)')] });
  const 옛보관 = '# 지난\n\n옛 줄\n';
  const r = 도구.노트넘기기(글, 옛보관, { 이름: '시험.md', 오늘 });
  assert.doesNotThrow(() => 도구.노트검산('시험.md', 글, r, 옛보관));
  assert.throws(() => 도구.노트검산('시험.md', 글, { ...r, 보관글: r.보관글.replace('옛 줄', '바뀐 줄') }, 옛보관), /옛 내용이 바뀌었다/);
  assert.throws(() => 도구.노트검산('시험.md', 글, { ...r, 보관글: r.보관글.replace('### 옛 가', '### 엉뚱') }, 옛보관), /보관에 없다|지난기록에 없다/);
  assert.throws(() => 도구.노트검산('시험.md', 글, { ...r, 문: r.문.replace('### 남는 절', '### 지워진') }, 옛보관), /빠진 줄|없던 줄/);
});

test('가리킴 보호: 가벼운 사본이 꺼내지 않은 폴더의 문서가 가리키는 절도 옮기지 않는다', (t) => {
  const 방 = 방만들기(t, 'sparse');
  const A = '꺼내지 않은 문서가 가리킴 (2026-09-01)', B = '아무도 안 가리킴 (2026-09-02)';
  g(방, ['init', '-q']);
  쓰기(방, 'docs/현장노트/시험.md', 노트({ 절들: [절(A), 절(B)] }));
  쓰기(방, 'docs/마케팅/옛편/기록.md', `[근거](../../현장노트/시험.md#${슬(A)})\n`);
  g(방, ['add', '-A']); g(방, ['commit', '-q', '-m', '처음']);
  g(방, ['sparse-checkout', 'set', '--no-cone', '/docs/현장노트/']);
  assert.equal(있나(방, 'docs/마케팅/옛편/기록.md'), false);
  assert.deepEqual(제목들(도구.닫기(방, { 오늘 }).파일별[0]), [B]);
});

// ── origin 판에서 고쳐 올리기 ────────────────────────────────────────────────

const g = (폴더, 인자) => {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...인자], { cwd: 폴더, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${인자.join(' ')} 실패: ${r.stderr}`);
  return r.stdout;
};
const 카드 = (id, 원문) => ({ id, 단계: ['시험'], 도구: ['시험'], 스택: '', 상태: '활성', 중요도: '보통', 확인일: '2026-11-30', 유통일: 60, 제목: `시험 카드 ${id}`, 행동: '시험 행동', 원문 });
/** 맨 저장소(origin) + 공용 작업본. 옮길 절 넷(두 노트), 카드 · 도구가 지키는 절 둘, 노트 밖 카드 원문(AGENTS.md)을 올려 둔다. */
function 저장소만들기(t, 이름) {
  const 방 = 방만들기(t, 이름);
  const origin = path.join(방, 'origin.git'), 공용 = path.join(방, 'main');
  g(방, ['init', '-q', '--bare', '-b', 'master', origin]);
  g(방, ['clone', '-q', origin, 공용]);
  g(공용, ['config', 'core.autocrlf', 'false']);
  g(공용, ['config', 'user.name', '시험']); g(공용, ['config', 'user.email', 't@example.invalid']);
  쓰기(공용, 'docs/현장노트/시험.md', 노트({ 절들: [
    ['<a id="card-anchor"></a>', ...절('카드가 지킴 (2026-09-01)')],
    ['<a id="tool-anchor"></a>', ...절('도구가 지킴 (2026-09-02)')],
    절('옮길 가 (2026-09-03)'), 절('옮길 나 (2026-09-04)', '- [옆](./README.md)'), 절('옮길 다 (09-05)'),
    절('최근 절 (2026-11-30)'),
  ] }));
  쓰기(공용, 'docs/현장노트/둘.md', 노트({ 절이름: '둘', 절들: [절('둘의 옮길 라 (2026-08-01)'), 절('둘의 최근 (2026-11-29)')] }));
  쓰기(공용, 'docs/현장노트/README.md', '# 현장 노트\n');
  쓰기(공용, 'docs/현장노트/지난기록/시험.md', '# 현장 노트 · 시험 · 지난 기록\n\n> 옛 머리\n');
  쓰기(공용, 'docs/현장카드/운영.json', `${JSON.stringify({ 판: 1, 설명: '시험', 기본유통일: 60, 활성스택: {}, 은퇴스택: [], 카드: [카드('T-1', 'docs/현장노트/시험.md#card-anchor'), 카드('T-2', 'AGENTS.md#시작')] }, null, 2)}\n`);
  쓰기(공용, 'AGENTS.md', '# 안내\n\n## 시작\n');
  쓰기(공용, 'tools/x.js', '// 근거: docs/현장노트/시험.md#tool-anchor\n');
  g(공용, ['add', '-A']); g(공용, ['commit', '-q', '-m', '처음']); g(공용, ['push', '-q', 'origin', 'HEAD:master']);
  return { 방, origin, 공용, 사본자리: path.join(방, '사본자리') };
}
/** 시험용 올리기 — 사본에서 그 경로만 커밋해 origin에 올린다(실제 길은 tools/lib/git-publish-core.cjs 올리기). push 직전 고리도 부른다. */
const 가짜올리기 = (본것) => async ({ 저장소, 경로들, 메시지, 실행, 공용안따라감, 시험고리 }) => {
  본것.push({ 저장소, 경로들: [...경로들].sort(), 실행, 공용안따라감, 사본파일: fs.readdirSync(저장소).sort(), 메시지 });
  g(저장소, ['add', '--', ...경로들]); g(저장소, ['commit', '-q', '-m', 메시지]);
  시험고리.push직전();
  g(저장소, ['push', '-q', 'origin', 'HEAD:master']);
  return { 결과: '올림', 머리: g(저장소, ['rev-parse', 'HEAD']).trim() };
};
const 사본수 = (공용) => g(공용, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree ')).length;
const 옮길넷 = ['docs/현장노트/둘.md', 'docs/현장노트/시험.md', 'docs/현장노트/지난기록/둘.md', 'docs/현장노트/지난기록/시험.md'];

test('올려닫기: 미리 보기는 사본 · 잠금 없이 세고, --최소보다 적으면 사본 · 커밋 없이 건너뛰고, 넘으면 sparse 사본에서 카드 점검 뒤 올린다', async (t) => {
  const s = 저장소만들기(t, 'push');
  const 본것 = [];
  const 상태 = path.join(s.방, '카드상태');
  const 점검들 = [];
  const 카드점검함수 = (o) => { const r = require('../tools/현장주입.js').점검({ ...o, 상태폴더: 상태 }); 점검들.push({ 뿌리: o.뿌리, 노트확인: o.노트확인, 기준일: o.기준일, 오류: r.오류, 사본파일: fs.readdirSync(o.뿌리).sort() }); return r; };
  const 옵션 = { 저장소: s.공용, 오늘, 사본자리: s.사본자리, 올리기함수: 가짜올리기(본것), 카드점검함수 };
  const 처음머리 = g(s.공용, ['rev-parse', 'origin/master']).trim();

  // 작업본(git grep)과 origin 판 모두 같은 넷을 센다
  assert.equal(도구.닫기(s.공용, { 오늘 }).옮긴총수, 4);
  const 미리 = await 도구.올려닫기(옵션);
  assert.equal(미리.옮긴총수, 4);
  assert.deepEqual([...미리.바뀐경로].sort(), 옮길넷);
  assert.deepEqual(미리.파일별.find((f) => f.이름 === '시험.md').옮김.map((x) => x.제목), ['옮길 가 (2026-09-03)', '옮길 나 (2026-09-04)', '옮길 다 (09-05)']);
  assert.equal(본것.length, 0);
  assert.equal(fs.existsSync(s.사본자리), false, '미리 보기는 사본도 잠금도 만들지 않는다');

  // --최소보다 적으면 조용히 건너뛴다
  const 건너뜀 = await 도구.올려닫기({ ...옵션, 실행: true, 최소: 5 });
  assert.equal(건너뜀.건너뜀, true);
  assert.equal(건너뜀.멈춤, undefined);
  assert.equal(본것.length, 0);
  assert.equal(점검들.length, 0);
  assert.equal(사본수(s.공용), 1);
  assert.deepEqual(fs.readdirSync(s.사본자리), [], '잠금은 풀리고 사본은 없다');
  assert.equal(g(s.공용, ['rev-parse', 'origin/master']).trim(), 처음머리);

  // 그대로 두면 한 절이라도 올린다
  const r = await 도구.올려닫기({ ...옵션, 실행: true });
  assert.equal(r.멈춤, undefined);
  assert.equal(r.올림.결과, '올림');
  assert.equal(본것.length, 1);
  assert.deepEqual(본것[0].경로들, 옮길넷);
  assert.equal(본것[0].공용안따라감, true);
  assert.deepEqual(본것[0].사본파일.filter((n) => n !== '.git'), ['AGENTS.md', 'docs'], 'sparse 사본에는 노트 · 카드 · 카드 원문만');
  assert.match(본것[0].메시지, /^chore\(현장 노트 닫기\): 30일 지난 항목과 덧붙임 4절을 지난기록으로/);
  assert.equal(점검들.length, 1);
  assert.equal(점검들[0].노트확인, true);
  assert.equal(점검들[0].기준일, 오늘);
  assert.deepEqual(점검들[0].오류, [], '사본에서 카드 원문 파일이 모두 보인다');
  // origin에 올라간 내용
  g(s.공용, ['fetch', '-q', 'origin']);
  const 본 = (p) => g(s.공용, ['show', `origin/master:${p}`]);
  const 노트뒤 = 본('docs/현장노트/시험.md');
  assert.ok(!노트뒤.includes('옮길 가') && 노트뒤.includes('카드가 지킴') && 노트뒤.includes('도구가 지킴') && 노트뒤.includes('최근 절'));
  assert.ok(본('docs/현장노트/지난기록/시험.md').startsWith('# 현장 노트 · 시험 · 지난 기록\n\n> 옛 머리\n\n## 셸에서'));
  assert.ok(본('docs/현장노트/지난기록/시험.md').includes('- [옆](../README.md)'));
  assert.ok(본('docs/현장노트/지난기록/둘.md').includes('### 둘의 옮길 라 (2026-08-01)'));
  assert.equal(본('tools/x.js'), '// 근거: docs/현장노트/시험.md#tool-anchor\n', '사본에 안 꺼낸 파일은 그대로');
  // 사본은 치워졌고 공용 작업본의 파일은 그대로다
  assert.equal(사본수(s.공용), 1);
  assert.deepEqual(fs.readdirSync(s.사본자리), []);
  assert.ok(읽기(s.공용, 'docs/현장노트/시험.md').includes('옮길 가'));

  // 다시 돌리면 옮길 것이 없고 올리기를 부르지 않는다
  const 둘 = await 도구.올려닫기({ ...옵션, 실행: true });
  assert.equal(둘.옮긴총수, 0);
  assert.equal(본것.length, 1);
});

test('올려닫기: 사본의 카드 점검에 오류가 있으면 올리지 않고 멈추며 사본은 치운다 · 다른 회차가 잠금을 쥐고 있으면 돌지 않는다', async (t) => {
  const s = 저장소만들기(t, 'audit');
  const 본것 = [];
  const 처음머리 = g(s.공용, ['rev-parse', 'origin/master']).trim();
  const 옵션 = { 저장소: s.공용, 오늘, 실행: true, 최소: 1, 사본자리: s.사본자리, 올리기함수: 가짜올리기(본것) };
  const r = await 도구.올려닫기({ ...옵션, 카드점검함수: () => ({ 오류: ['T-9: 원문 파일 없음(docs/없는.md)'] }) });
  assert.match(r.멈춤, /현장 카드 점검 오류 1건이라 올리지 않았다/);
  assert.equal(본것.length, 0);
  assert.equal(사본수(s.공용), 1);
  assert.deepEqual(fs.readdirSync(s.사본자리), []);
  g(s.공용, ['fetch', '-q', 'origin']);
  assert.equal(g(s.공용, ['rev-parse', 'origin/master']).trim(), 처음머리);

  fs.writeFileSync(path.join(s.사본자리, '자동.lock'), JSON.stringify({ pid: process.pid, at: new Date().toISOString(), 표: '남의 것' }));
  assert.deepEqual(await 도구.올려닫기({ ...옵션, 카드점검함수: () => { throw new Error('불리면 안 된다'); } }), { 멈춤: '다른 회차가 돌고 있다' });
});

test('올려닫기: 부르는 쪽의 마감을 넘기면 새 시도를 시작하지 않고, 멈춤이 아니라 미룸으로 돌려준다', async (t) => {
  const s = 저장소만들기(t, 'deadline');
  let 번 = 0;
  const 그새움직임 = async ({ 시험고리 }) => {
    번 += 1;
    쓰기(s.공용, `딴일${번}.txt`, '다른 창이 올린 글\n');
    g(s.공용, ['add', '-A']); g(s.공용, ['commit', '-q', '-m', '다른 창']); g(s.공용, ['push', '-q', 'origin', 'HEAD:master']);
    시험고리.push직전();
  };
  const 옵션 = { 저장소: s.공용, 오늘, 실행: true, 최소: 1, 사본자리: s.사본자리, 올리기함수: 그새움직임, 카드점검함수: () => ({ 오류: [] }) };
  assert.deepEqual(await 도구.올려닫기({ ...옵션, 마감: Date.now() - 1 }), { 미룸: true });
  assert.equal(번, 0);

  const r = await 도구.올려닫기(Object.defineProperty({ ...옵션 }, '마감', { get: () => (번 ? 1 : Date.now() + 60_000) }));
  assert.equal(번, 1);
  assert.equal(r.미룸, true);
  assert.equal(r.멈춤, undefined);
  assert.equal(r.올림, null);
  assert.equal(사본수(s.공용), 1);
});

test('실행: 공용 작업본에서 --실행은 거절하고, 모르는 선택지 · 잘못된 --최소는 쓰는 법과 함께 던진다', async (t) => {
  const s = 저장소만들기(t, 'cli');
  const r = await 도구.실행(['--실행', '--저장소', s.공용, '--오늘', 오늘]);
  assert.equal(r.코드, 1);
  assert.match(r.글, /공용 작업본에서는 파일을 고치지 않는다/);
  assert.ok(읽기(s.공용, 'docs/현장노트/시험.md').includes('옮길 가'));
  const 미리 = await 도구.실행(['--저장소', s.공용, '--오늘', 오늘]);
  assert.equal(미리.코드, 0);
  assert.match(미리.글, /^\[미리 보기\] 현장 노트 닫기 · 2026-12-02 · 30일 기준/);
  assert.match(미리.글, /모두 4절/);
  assert.equal(JSON.parse((await 도구.실행(['--저장소', s.공용, '--오늘', 오늘, '--json'])).글).옮긴총수, 4);
  assert.throws(() => 도구.인자읽기(['--모름']), /모르는 선택지: --모름\n쓰는 법/);
  assert.throws(() => 도구.인자읽기(['--최소', '-1']), /--최소는 0 이상의 정수다/);
  assert.equal(도구.인자읽기(['--최소', '3', '--일수', '20']).최소, 3);
  assert.ok(!있나(s.공용, 'docs/현장노트/지난기록/둘.md'));
});
