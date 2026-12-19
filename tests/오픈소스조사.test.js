'use strict';
// node --test tests/오픈소스조사.test.js
// 허깅페이스 · GitHub 조사(tools/수집/오픈소스조사.js) — 모으기 · 지시문 · 답 고르기 · 합치기 · 보고 글. AI와 바깥을 부르지 않는다. 저장소 이름과 숫자는 모두 지어낸 값이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 조사 = require('../tools/수집/오픈소스조사.js');

const 뜨는줄 = (이름, 설명, 별, 오름, 말) => `<article class="Box-row">
  <div class="float-right"><a href="/login?return_to=%2F${이름.replace('/', '%2F')}">Star</a></div>
  <h2 class="h3 lh-condensed"><a data-hydro-click="{&quot;x&quot;:1}" href="/${이름}"> ${이름} </a></h2>
  <p class="col-9 color-fg-muted my-1 pr-4"> ${설명} </p>
  <span itemprop="programmingLanguage">Rust</span>
  <a class="Link Link--muted d-inline-block mr-3" href="/${이름}/stargazers"><svg><path d="M8 .25"></path></svg> ${별} </a>
  <a href="/${이름}/forks"> 12 </a>
  <span class="d-inline-block float-sm-right"><svg></svg> ${오름} stars ${말} </span>
</article>`;
const 쪽 = (...줄) => `<html><body>${줄.join('\n')}</body></html>`;

test('GitHub 뜨는 목록: 이름 · 설명 · 언어 · 별 · 오른 별을 읽고, 엔티티를 푼다', () => {
  const 줄 = 조사.깃허브뜨는줄(쪽(뜨는줄('acme/widget', 'Tools &amp; &quot;things&quot;', '15,787', '2,310', 'this week'), 뜨는줄('b.c/d-e_f', '', '901', '44', 'today')));
  assert.deepEqual(줄, [
    { 이름: 'acme/widget', 설명: 'Tools & "things"', 언어: 'Rust', 별: 15787, 오름: 2310 },
    { 이름: 'b.c/d-e_f', 설명: '', 언어: 'Rust', 별: 901, 오름: 44 },
  ]);
  assert.deepEqual(조사.깃허브뜨는줄('<html>꼴이 바뀐 쪽</html>'), []);
  assert.deepEqual(조사.깃허브뜨는줄(null), []);
});

const 가짜받기 = (못받는 = '') => async (url) => {
  if (못받는 && url.includes(못받는)) throw new Error('HTTP 503');
  if (url.includes('trending?since=weekly')) return 쪽(뜨는줄('acme/widget', '주간 설명', '1,000', '300', 'this week'), 뜨는줄('old/archived', '보관된 것', '50', '5', 'this week'));
  if (url.includes('trending?since=daily')) return 쪽(뜨는줄('acme/widget', '일간 설명', '1,000', '40', 'today'));
  if (url.includes('/search/repositories')) return { items: [{ full_name: 'new/thing', description: '새것', language: 'Go', stargazers_count: 400, license: { spdx_id: 'MIT' }, created_at: '2026-11-20T00:00:00Z', pushed_at: '2026-11-29T00:00:00Z', archived: false, topics: ['mcp'] }] };
  if (url.endsWith('/repos/acme/widget')) return { description: 'API 설명', language: 'Rust', stargazers_count: 1012, license: { spdx_id: 'Apache-2.0' }, created_at: '2026-01-01T00:00:00Z', pushed_at: '2026-11-30T01:00:00Z', archived: false, topics: [] };
  if (url.endsWith('/repos/old/archived')) return { description: '', language: 'C', stargazers_count: 50, license: null, created_at: '2020-01-01T00:00:00Z', pushed_at: '2021-01-01T00:00:00Z', archived: true };
  if (url.includes('/api/models?')) return [{ id: 'org/model-a', likes: 10, downloads: 2000, trendingScore: 7, pipeline_tag: 'text-to-speech', library_name: 'transformers', tags: ['license:apache-2.0', 'base_model:quantized:org/base', 'base_model:org/base'], createdAt: '2026-11-25T00:00:00.000Z' }];
  if (url.includes('/api/spaces?')) return [{ id: 'who/space-b', likes: 30, trendingScore: 9, sdk: 'gradio', tags: ['gradio', 'mcp-server'], cardData: { title: '공간 B', short_description: '무엇을 하는 곳', license: 'mit' }, createdAt: '2026-11-26T00:00:00.000Z' }];
  throw new Error(`시험에 없는 주소: ${url}`);
};

test('모으기: 주간 · 일간을 한 줄로 합치고, 저장소마다 라이선스와 마지막 올림을 붙이고, 보관된 저장소는 뺀다', async () => {
  const { 후보, 못받음 } = await 조사.모으기({ 지금: Date.parse('2026-11-30T03:00:00Z'), 받: 가짜받기(), 머리: () => ({}) });
  assert.deepEqual(못받음, []);
  assert.deepEqual(후보.map((c) => c.id), ['gh:acme/widget', 'hf:model:org/model-a', 'hf:space:who/space-b', 'gh:new/thing']);
  const w = 후보[0];
  assert.deepEqual([w.별, w.오름주, w.오름일, w.라이선스, w.올린날, w.설명, w.뜬곳], [1012, 300, 40, 'Apache-2.0', '2026-11-30', '일간 설명', ['주간', '일간']]);
  assert.deepEqual([후보[1].라이선스, 후보[1].바탕, 후보[1].갈래], ['apache-2.0', 'org/base', 'text-to-speech']);
  assert.deepEqual([후보[2].설명, 후보[2].MCP, 후보[2].라이선스], ['공간 B — 무엇을 하는 곳', true, 'mit']);
  assert.equal(후보[3].라이선스, 'MIT');
});

test('모으기: 한 곳을 못 받아도 나머지는 모으고, 못 받은 곳을 적는다', async () => {
  const { 후보, 못받음 } = await 조사.모으기({ 지금: Date.parse('2026-11-30T03:00:00Z'), 받: 가짜받기('/api/models?'), 머리: () => ({}) });
  assert.ok(후보.some((c) => c.id === 'gh:acme/widget') && !후보.some((c) => c.곳 === '허깅페이스 모델'));
  assert.equal(못받음.length, 1);
  assert.match(못받음[0], /^허깅페이스 모델: HTTP 503/);
});

const 후보들 = [
  { id: 'gh:acme/widget', 곳: 'GitHub', 이름: 'acme/widget', 주소: 'https://github.com/acme/widget', 언어: 'Rust', 별: 1012, 오름주: 300, 라이선스: 'Apache-2.0', 올린날: '2026-11-30', 설명: '설명 '.repeat(60) },
  { id: 'hf:model:org/model-a', 곳: '허깅페이스 모델', 이름: 'org/model-a', 주소: 'https://huggingface.co/org/model-a', 갈래: 'text-to-speech', 좋아요: 10, 내려받기: 2000, 라이선스: 'apache-2.0' },
  { id: 'hf:space:who/space-b', 곳: '허깅페이스 Space', 이름: 'who/space-b', 주소: 'https://huggingface.co/spaces/who/space-b', sdk: 'gradio', 좋아요: 30, 설명: '공간 B' },
  { id: 'gh:new/thing', 곳: 'GitHub', 이름: 'new/thing', 주소: 'https://github.com/new/thing', 언어: 'Go', 별: 400, 라이선스: 'MIT', 만든날: '2026-11-20' },
];
const 맵 = new Map(후보들.map((c) => [c.id, c]));

test('지시문: 오늘 날짜 · 우리 일 · 이미 추천한 것 · 후보 줄이 들어가고, 한도를 넘으면 설명을 줄이고 뒤 후보를 뺀다', () => {
  const { 글, 실은후보 } = 조사.지시문(후보들, { 지금: Date.parse('2026-11-30T03:00:00Z'), 추천한것: ['gh:old/pick'] });
  assert.equal(실은후보, 4);
  assert.match(글, /오늘은 한국 시각 2026-11-30 12:00이다\./);
  assert.match(글, /## 우리 일\n\nSYNK는/);
  assert.match(글, /## 이미 추천한 것\n\n- gh:old\/pick/);
  assert.match(글, /\ngh:acme\/widget \| Rust \| 별 1,012 · 이번 주 \+300 \| Apache-2\.0 \| 설명/);
  assert.match(글, /\nhf:model:org\/model-a \| text-to-speech \| 좋아요 10 · 내려받기 2,000 \| apache-2\.0 \|/);
  const 머리길이 = 조사.지시문([], { 지금: 0 }).글.length;
  const 좁게 = 조사.지시문(후보들, { 지금: 0, 한도: 머리길이 + 260 });
  assert.ok(좁게.글.length <= 머리길이 + 260 && 좁게.실은후보 < 4 && 좁게.실은후보 >= 1, `실은 후보 ${좁게.실은후보}`);
  assert.match(좁게.글, /gh:acme\/widget/, '앞 후보부터 남긴다');
});

test('주소에서id · id찾기: 저장소 · 모델 · Space 주소를 id로 바꾸고, 대소문자와 빠진 앞머리를 맞춘다', () => {
  assert.equal(조사.주소에서id('https://github.com/Acme/Widget/tree/main#readme'), 'gh:Acme/Widget');
  assert.equal(조사.주소에서id('https://github.com/acme/widget.git'), 'gh:acme/widget');
  assert.equal(조사.주소에서id('https://github.com/trending/rust'), '');
  assert.equal(조사.주소에서id('https://huggingface.co/spaces/who/space-b'), 'hf:space:who/space-b');
  assert.equal(조사.주소에서id('https://huggingface.co/org/model-a/tree/main'), 'hf:model:org/model-a');
  assert.equal(조사.주소에서id('https://huggingface.co/docs/hub'), '');
  assert.equal(조사.주소에서id('https://example.com/acme/widget'), '');
  assert.equal(조사.id찾기('GH:Acme/Widget', 맵), 'gh:acme/widget');
  assert.equal(조사.id찾기('org/model-a', 맵), 'hf:model:org/model-a');
  assert.equal(조사.id찾기('nobody/nothing', 맵), '');
  assert.equal(조사.id찾기('', 맵), '');
});

const 답A = {
  hot: [{ id: 'gh:acme/widget', what: '무엇 A', why: '까닭 A' }, { id: 'hf:model:org/model-a', what: '모델', why: '새로 나옴' }, { id: 'gh:made/up', what: '지어낸 것', why: '' }, { id: 'gh:acme/widget', what: '겹침', why: '' }],
  fit: [
    { id: 'acme/widget', where: '솔리오', how: '이렇게 쓴다', gain: '빨라진다', effort: '중', risks: ['GPU가 필요하다'], license: 'Apache-2.0, 상업 이용 가능', evidence: { url: 'https://github.com/acme/widget#readme', quote: '원문 구절' } },
    { id: 'gh:made/up', where: '없는 것' },
  ],
  extra: [{ url: 'https://github.com/extra/one', what: '후보 밖', whyUs: '쓸모' }, { url: 'https://github.com/acme/widget', what: '후보에 이미 있음' }, { url: 'https://example.com/x', what: '다른 곳' }],
  unavailable: ['https://github.com/closed/page'],
};
const 답B = {
  hot: [{ id: 'hf:space:who/space-b', what: '공간', why: '데모' }, { id: 'gh:acme/widget', what: '무엇 B', why: '까닭 B' }],
  fit: [{ id: 'gh:new/thing', where: 'PULSE', how: '저렇게', effort: '아주 쉬움', risks: [], evidence: { url: 'javascript:alert(1)' } }, { id: 'gh:acme/widget', where: '백업 엔진', how: '다르게 쓴다', effort: '하', risks: ['GPU가 필요하다', '문서가 적다'], evidence: {} }],
};

test('답고르기: 후보에 없는 id · 겹친 id · 후보 밖이 아닌 주소를 버리고, 꼴이 아닌 답은 null이다', () => {
  const a = 조사.답고르기(답A, 맵);
  assert.deepEqual(a.hot.map((h) => h.id), ['gh:acme/widget', 'hf:model:org/model-a']);
  assert.deepEqual(a.fit.map((f) => f.id), ['gh:acme/widget']);
  assert.deepEqual(a.extra.map((e) => e.id), ['gh:extra/one']);
  assert.equal(a.버림.length, 5);
  assert.deepEqual(a.못연곳, ['https://github.com/closed/page']);
  const b = 조사.답고르기(답B, 맵);
  assert.equal(b.fit[0].effort, '', '정한 세 값이 아니면 비운다');
  assert.equal(b.fit[0].evidence.url, '', 'https가 아닌 주소는 싣지 않는다');
  assert.equal(조사.답고르기({ hot: [] }, 맵), null);
  assert.equal(조사.답고르기('글', 맵), null);
  assert.deepEqual(조사.JSON꺼내기('앞말\n```json\n{"hot":[],"fit":[]}\n```\n뒷말'), { hot: [], fit: [] });
});

test('합치기: 뜨는 것은 차례 점수의 합으로, 쓸 만한 것은 함께 고른 것이 먼저다', () => {
  const 합 = 조사.합치기({ carbon: 조사.답고르기(답A, 맵), sol: 조사.답고르기(답B, 맵) }, 후보들);
  assert.deepEqual(합.hot.map((h) => [h.id, h.점, h.고른]), [
    ['gh:acme/widget', 19, ['carbon', 'sol']],
    ['hf:space:who/space-b', 10, ['sol']],
    ['hf:model:org/model-a', 9, ['carbon']],
  ]);
  assert.deepEqual([합.hot[0].말.what, 합.hot[0].말.누가], ['무엇 A', 'carbon'], '더 앞에 둔 조사관의 말을 쓴다');
  assert.deepEqual(합.fit.map((f) => [f.id, f.의견.map((o) => o.누가)]), [['gh:acme/widget', ['carbon', 'sol']], ['gh:new/thing', ['sol']]]);
  const 혼자 = 조사.합치기({ carbon: 조사.답고르기(답A, 맵), sol: null }, 후보들);
  assert.deepEqual(혼자.fit.map((f) => f.id), ['gh:acme/widget']);
});

test('보고 글: 첫 문장이 결론이고, 숫자와 라이선스는 모은 값으로 쓰며, 못 부른 조사관을 밝힌다', () => {
  const 합 = 조사.합치기({ carbon: 조사.답고르기(답A, 맵), sol: 조사.답고르기(답B, 맵) }, 후보들);
  const 글 = 조사.보고글({ 날짜: '2026-11-30', 합침: 합, 후보목록: 후보들, 조사: { carbon: { 결과: '받음', 걸린초: 600, 못연곳: ['https://github.com/closed/page'] }, sol: { 결과: '받음', 걸린초: 1500 } }, 못받음: ['허깅페이스 모델: HTTP 503'], 처음본: new Set(['gh:new/thing']) });
  const 줄 = 글.split('\n');
  assert.equal(줄[2], '우리 일에 쓸 만한 것은 2개입니다. 두 조사관이 함께 고른 것은 1개입니다.');
  assert.match(글, /### 1\. \[acme\/widget\]\(https:\/\/github\.com\/acme\/widget\) · GitHub · 둘 다 추천/);
  assert.match(글, /- 드는 일: 카본 「중」, GPT 「하」/);
  assert.match(글, /- 걸리는 것: GPU가 필요하다 \/ 문서가 적다/);
  assert.match(글, /- 라이선스: Apache-2\.0\(GitHub에 적힌 값\)\. 조사관\(카본\)이 본 것: Apache-2\.0, 상업 이용 가능/);
  assert.match(글, /- 지금: 별 1,012 · 이번 주 \+300 · 마지막 올림 2026-11-30/);
  assert.match(글, /- GPT의 생각: 백업 엔진. 다르게 쓴다./);
  assert.match(글, /### 2\. \[new\/thing\]\(https:\/\/github\.com\/new\/thing\) · GitHub · GPT 추천 · 처음 봄/);
  assert.match(글, /- 지금: 별 400 · 만든 지 10일/, '만든 지 30일이 안 된 저장소는 날수를 적는다');
  assert.match(글, /\| 1 \| \[acme\/widget\]\(https:\/\/github\.com\/acme\/widget\) \| 무엇 A \| 까닭 A \| 별 1,012 · 이번 주 \+300 · 마지막 올림 2026-11-30 \| 카본 · GPT \|/);
  assert.match(글, /- 모으지 못함: 허깅페이스 모델: HTTP 503/);
  assert.match(글, /- 조사관이 열지 못함: https:\/\/github\.com\/closed\/page/);
  const 혼자 = 조사.보고글({ 날짜: '2026-11-30', 합침: 조사.합치기({ carbon: 조사.답고르기(답A, 맵), sol: null }, 후보들), 후보목록: 후보들, 조사: { carbon: { 결과: '받음' }, sol: { 결과: '못 부름', 까닭: '한도: 계정이 모두 막힘' } } });
  assert.match(혼자, /우리 일에 쓸 만한 것은 1개입니다\. 카본 혼자 골랐습니다\./);
  assert.match(혼자, /GPT의 답은 받지 못했습니다\. 까닭은 「한도: 계정이 모두 막힘」입니다\./);
  const 없음 = 조사.보고글({ 날짜: '2026-11-30', 합침: { hot: [], fit: [], extra: [] }, 후보목록: 후보들, 조사: { carbon: { 결과: '못 부름', 까닭: '로그인' }, sol: null } });
  assert.match(없음, /조사관이 답하지 못해 추천이 없습니다\./);
});

test('후보 밖 확인: 실제로 있는 주소만 이름과 숫자를 붙여 남긴다', async () => {
  const 받 = async (url) => {
    if (url.endsWith('/repos/extra/one')) return { full_name: 'Extra/One', html_url: 'https://github.com/Extra/One', stargazers_count: 77, license: { spdx_id: 'MIT' }, pushed_at: '2026-11-28T00:00:00Z' };
    throw new Error('HTTP 404');
  };
  const out = await 조사.밖확인([{ id: 'gh:extra/one', url: 'https://github.com/extra/one', 의견: [] }, { id: 'hf:model:no/such', url: 'https://huggingface.co/no/such', 의견: [] }], { 받, 머리: () => ({}) });
  assert.deepEqual(out.map((e) => [e.id, e.이름, e.지금]), [['gh:extra/one', 'Extra/One', '별 77 · 마지막 올림 2026-11-28 · MIT']]);
});

test('인용 대조: README에 같은 구절이 있으면 참, 없으면 거짓, 원문을 못 받으면 견주지 않는다', async () => {
  const 받 = async (url) => {
    if (url.endsWith('/repos/acme/widget/readme')) return '# Widget\n\n<p align="center">Edits your **footage** with\nlocal `FFmpeg`, then [checks](https://x.y) its own output.</p>';
    if (url === 'https://huggingface.co/org/model-a/raw/main/README.md') return '모델 카드 본문';
    throw new Error('HTTP 404');
  };
  const 의견 = (누가, url, quote) => ({ 누가, evidence: { url, quote } });
  const fit = [
    { id: 'gh:acme/widget', 의견: [의견('carbon', 'https://github.com/acme/widget#readme', 'edits your footage with local FFmpeg'), 의견('sol', 'https://github.com/acme/widget', '없는 구절')] },
    { id: 'hf:model:org/model-a', 의견: [의견('sol', 'https://huggingface.co/org/model-a', '')] },
    { id: 'hf:space:who/space-b', 의견: [의견('sol', 'https://huggingface.co/spaces/who/space-b', '공간 구절'), 의견('carbon', 'https://example.com/elsewhere', '다른 곳 구절')] },
  ];
  await 조사.인용대조(fit, { 받, 머리: () => ({}) });
  assert.deepEqual(fit.map((f) => f.의견.map((o) => o.evidence.확인)), [[true, false], [null], [null, null]]);
  const 글 = 조사.보고글({ 날짜: '2026-11-30', 합침: { hot: [], fit: [{ id: 'gh:acme/widget', 점: 8, 의견: fit[0].의견.map((o) => ({ ...o, where: '', how: '', gain: '', effort: '', risks: [], license: '' })) }], extra: [] }, 후보목록: 후보들, 조사: { carbon: { 결과: '받음' }, sol: { 결과: '받음' } } });
  assert.match(글, /조사관이 든 인용 2개 가운데 1개를 README에서 그대로 찾았습니다\./);
  assert.match(글, /「edits your footage with local FFmpeg」 README에 이 구절이 있다\./);
  assert.match(글, /「없는 구절」 README에서 이 구절을 찾지 못했다\./);
});

test('인자: 명령과 조사관을 읽고, 모르는 인자는 멈춘다', () => {
  assert.deepEqual([조사.인자(['조사', 'sol', '--시간분', '60', '--날짜', '2026-11-30']).누가, 조사.인자(['전부', '--다시']).다시], ['sol', true]);
  assert.throws(() => 조사.인자([]), /무엇을 할지/);
  assert.throws(() => 조사.인자(['조사']), /조사관을 적어/);
  assert.throws(() => 조사.인자(['전부', '--날짜', '11-30']), /날짜 꼴/);
  assert.throws(() => 조사.인자(['전부', 'opus']), /모르는 인자/);
});

test('거르기: 해로운 낱말 · 복제 무리 · 갓 만든 빈 계정 무리를 빼고 까닭을 적는다', async () => {
  const 줄 = (id, 곳, 값) => ({ id, 곳, 이름: id.replace(/^(?:gh|hf:model|hf:space):/, ''), 뜬곳: ['주간'], ...값 });
  const 후보 = [
    줄('gh:acme/widget', 'GitHub', { 설명: 'Video editor for coding agents', 만든날: '2026-01-01' }),
    줄('gh:bad/gta-vi-port', 'GitHub', { 설명: 'Run GTA VI on PC', 만든날: '2026-11-25' }),
    줄('gh:copy/widget-fork', 'GitHub', { 설명: 'something else entirely different words here', 만든날: '2026-11-26' }),
    줄('hf:model:org/base-model', '허깅페이스 모델', { 만든날: '2026-11-17', 바탕들: [] }),
    줄('hf:model:quant/tiny-GGUF', '허깅페이스 모델', { 만든날: '2026-11-20', 바탕들: ['org/base-model'] }),
    { ...줄('gh:newbie1/free-tool', 'GitHub', { 설명: 'alpha beta gamma delta', 만든날: '2026-11-20' }), 뜬곳: ['새 저장소'] },
    { ...줄('gh:newbie2/other-app', 'GitHub', { 설명: 'epsilon zeta eta theta', 만든날: '2026-11-22' }), 뜬곳: ['새 저장소'] },
    { ...줄('gh:veteran/solid-lib', 'GitHub', { 설명: 'iota kappa lambda omega', 만든날: '2026-11-21' }), 뜬곳: ['새 저장소'] },
  ];
  const 읽은계정 = [];
  const 받 = async (url) => {
    const 이름 = url.split('/users/')[1];
    읽은계정.push(이름);
    if (이름 === 'veteran') return { created_at: '2015-03-01T00:00:00Z', public_repos: 40, followers: 300, type: 'User' };
    return { created_at: '2026-11-18T00:00:00Z', public_repos: 1, followers: 0, type: 'User' };
  };
  const { 남김, 뺀것 } = await 조사.거르기(후보, { 받, 머리: () => ({}) });
  assert.deepEqual(남김.map((c) => c.id), ['gh:acme/widget', 'hf:model:org/base-model', 'gh:veteran/solid-lib']);
  assert.deepEqual(뺀것, [
    { id: 'gh:bad/gta-vi-port', 까닭: '거름 낱말: 게임 치트 · 불법 실행' },
    { id: 'gh:copy/widget-fork', 까닭: '복제 무리: gh:acme/widget와 같은 것' },
    { id: 'hf:model:quant/tiny-GGUF', 까닭: '복제 무리: hf:model:org/base-model와 같은 것' },
    { id: 'gh:newbie1/free-tool', 까닭: '갓 만든 빈 계정 무리' },
    { id: 'gh:newbie2/other-app', 까닭: '갓 만든 빈 계정 무리' },
  ]);
  assert.deepEqual(읽은계정.sort(), ['newbie1', 'newbie2', 'veteran'], '뜨는 목록에 있는 저장소의 계정은 읽지 않는다');
  const 글 = 조사.보고글({ 날짜: '2026-11-30', 합침: { hot: [], fit: [], extra: [] }, 후보목록: 남김, 조사: { carbon: { 결과: '받음' }, sol: null }, 뺀것 });
  assert.match(글, /모으면서 5개를 걸렀습니다\. 같은 것을 베낀 무리 2개, 해로운 낱말이 든 것 1개, 갓 만든 빈 계정 무리 2개입니다\./);
});

test('알림 글: 첫 줄이 결론이고 쓸 만한 것 다섯까지와 보고서 자리를 싣는다', () => {
  const 합 = 조사.합치기({ carbon: 조사.답고르기(답A, 맵), sol: 조사.답고르기(답B, 맵) }, 후보들);
  const 글 = 조사.알림글({ 날짜: '2026-12-04', 합침: 합, 후보목록: 후보들, 조사: { carbon: { 결과: '받음' }, sol: { 결과: '받음' } }, 보고파일: 'C:\보관함\보고.md' });
  assert.deepEqual(글.split('\n'), [
    '[허깅페이스 · GitHub 조사 12-04] 우리 일에 쓸 만한 것은 2개입니다. 두 조사관이 함께 고른 것은 1개입니다.',
    '',
    '1. acme/widget: 솔리오',
    '2. new/thing: PULSE',
    '',
    '보고서: C:\보관함\보고.md',
  ]);
  assert.equal(조사.인자(['전부', '--알림']).알림, true);
});

test('시험 자료: 주인 이름을 같은 주인은 같은 이름으로 가리고, id · 주소 · 바탕 · 주제 · 계정 열쇠까지 바꾼다', () => {
  const 모은 = [
    { id: 'gh:alice/tool', 곳: 'GitHub', 이름: 'alice/tool', 주소: 'https://github.com/alice/tool', 주제: ['Alice', 'video'], 뜬곳: ['새 저장소'] },
    { id: 'gh:alice/other', 곳: 'GitHub', 이름: 'alice/other', 주소: 'https://github.com/alice/other', 뜬곳: ['주간'] },
    { id: 'hf:model:bob/m-ft', 곳: '허깅페이스 모델', 이름: 'bob/m-ft', 주소: 'https://huggingface.co/bob/m-ft', 바탕: 'carol/m', 바탕들: ['carol/m'], 뜬곳: ['허깅페이스 모델'] },
  ];
  const 자료 = 조사.시험자료(모은, { alice: { created_at: '2026-11-01T00:00:00Z', public_repos: 1, followers: 0, type: 'User' } }, Date.parse('2026-12-01T00:00:00Z'));
  assert.deepEqual(자료.후보.map((c) => [c.id, c.이름, c.주소]), [
    ['gh:o001/tool', 'o001/tool', 'https://github.com/o001/tool'],
    ['gh:o001/other', 'o001/other', 'https://github.com/o001/other'],
    ['hf:model:o002/m-ft', 'o002/m-ft', 'https://huggingface.co/o002/m-ft'],
  ]);
  assert.deepEqual(자료.후보[0].주제, ['o001', 'video']);
  assert.deepEqual([자료.후보[2].바탕, 자료.후보[2].바탕들], ['o003/m', ['o003/m']]);
  assert.deepEqual(Object.keys(자료.계정), ['o001']);
  assert.ok(!JSON.stringify(자료).includes('alice') && !JSON.stringify(자료).includes('bob/'));
  assert.equal(모은[0].이름, 'alice/tool', '원본은 그대로 둔다');
});

test('시험 자료: 설명 글 속 계정 주소와 @이름도 가린다(GPT 검수 GB2). 낱말 가운데의 같은 글자는 둔다', () => {
  const 모은 = [
    { id: 'gh:review-owner/video-tool', 곳: 'GitHub', 이름: 'review-owner/video-tool', 주소: 'https://github.com/review-owner/video-tool',
      설명: 'Fork of https://github.com/review-owner by @review-owner — not preview-ownership', 뜬곳: ['새 저장소'] },
  ];
  const 자료 = 조사.시험자료(모은, { 'review-owner': { created_at: '2026-11-01T00:00:00Z', public_repos: 1, followers: 44, type: 'User' } }, Date.parse('2026-12-01T00:00:00Z'));
  assert.equal(자료.후보[0].설명, 'Fork of https://github.com/o001 by @o001 — not preview-ownership');
  assert.ok(!/github.com.review-owner|@review-owner|"review-owner/.test(JSON.stringify(자료)));
});

test('시험 자료: 두 글자 이름은 주소 뒤와 @ 뒤에서만 가린다(GPT 다시 검수 GA17)', () => {
  const 모은 = [{ id: 'gh:ab/tool', 곳: 'GitHub', 이름: 'ab/tool', 주소: 'https://github.com/ab/tool', 설명: 'Made by @ab, see https://github.com/ab — abc and ab testing', 뜬곳: ['주간'] }];
  const 자료 = 조사.시험자료(모은, {}, Date.parse('2026-12-01T00:00:00Z'));
  assert.equal(자료.후보[0].설명, 'Made by @o001, see https://github.com/o001 — abc and ab testing');
});

test('시험 자료: --시험자료는 값을 받지 않고, 쓰는 자리가 링크면 거절한다(Fable 설계 검토 C)', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  assert.equal(조사.인자(['모으기', '--시험자료']).시험자료, true);
  assert.throws(() => 조사.인자(['모으기', '--시험자료', 'C:/x/본것.json']), /값을 받지 않는다/);
  const 보관함 = fs.mkdtempSync(path.join(os.tmpdir(), '오픈소스-보관함-'));
  assert.equal(조사.시험자료자리(보관함), path.join(보관함, '시험자료', 'oss-filter-fixture.json'));
  const 딴곳 = fs.mkdtempSync(path.join(os.tmpdir(), '오픈소스-딴곳-'));
  fs.symlinkSync(딴곳, path.join(보관함, '시험자료'), 'junction');
  assert.throws(() => 조사.시험자료자리(보관함), /링크/);
});

test('시험 자료: 임시 자리에 무엇이 있으면 따라가지 않고 멈춘다(GPT 4차 GA5)', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const 보관함 = fs.mkdtempSync(path.join(os.tmpdir(), '오픈소스-보관함-'));
  const 자리 = 조사.시험자료자리(보관함);
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  const 그때 = Date.now, 고정 = 1764547200000;
  const 임시 = `${자리}.${process.pid}.${고정}.tmp`;
  fs.writeFileSync(임시, '남의 파일');
  Date.now = () => 고정;
  try { assert.throws(() => 조사.새로쓰기(자리, { v: 1 }), { code: 'EEXIST' }); } finally { Date.now = 그때; }
  assert.equal(fs.readFileSync(임시, 'utf8'), '남의 파일');
  assert.equal(fs.existsSync(자리), false);
  조사.새로쓰기(자리, { v: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(자리, 'utf8')), { v: 1 });
});

// 12-16 유호님 「이것도 전부 옮겨」: PC 오픈소스 조사(collectOss)의 기본 카본은 웹 카본이 먼저 받고, 던지면 agy로 한 번 넘긴다.
// 솔리오 IPC는 SOLIO_WORKFLOW_ENDPOINT를 비워 거절하게 해 기본 모델로 부른다. 진짜 웹 · agy는 부르지 않는다.
test('부르기(carbon): 웹 카본이 먼저 받아 예전 답 꼴(사용모델 · 모델출처 포함)로 돌려주고, 던지면 같은 의뢰로 agy를 한 번 띄운다(12-16)', async (t) => {
  const 줄 = [];
  const 옛 = console.error;
  console.error = (...a) => { 줄.push(a.join(' ')); };
  t.after(() => { console.error = 옛; });
  const 설정env = { SOLIO_WORKFLOW_ENDPOINT: '' };
  const 띄움 = [];
  const 실행 = async (파일, 인자들) => { 띄움.push(인자들); return { code: 0, out: JSON.stringify({ status: 'SUCCESS', response: '{"hot":[],"fit":[]}' }), err: '', 초: 4 }; };
  const 받은 = [];
  const 웹묻기 = async (r) => { 받은.push(r); return { text: '{"hot":[],"fit":[],"unavailable":[]}', 초: 7, selectedModel: 'gemini-4-carbon-web' }; };
  const r = await 조사.부르기('carbon', '의뢰 전문', 60 * 60_000, { 설정env, 실행, 웹묻기, 웹통로: '웹' });
  assert.deepEqual(r, { 답글: '{"hot":[],"fit":[],"unavailable":[]}', 초: 7, 통로: '웹', 사용모델: 'gemini-4-carbon-high', 사용추론: null, 모델출처: '기본' },
    '같은 날 답 다시 쓰기(답재사용)가 보는 사용모델은 agy와 같다');
  assert.equal(띄움.length, 0);
  const [q] = 받은;
  assert.deepEqual([q.받을꼴, q.역할, q.답분, q.제한ms], ['json', '기본', 20, 35 * 60_000]);
  assert.deepEqual(q.글자료, [{ 이름: '오픈소스의뢰', 글: '의뢰 전문' }]);
  assert.ok(q.지시.length < 4000 && /Google 검색/.test(q.지시) && /답의 꼴/.test(q.지시));
  // 웹이 던지면 까닭 한 줄 → 예전 agy 인자 그대로 한 번
  const 둘째 = await 조사.부르기('carbon', '의뢰 전문', 60 * 60_000, { 설정env, 실행, 웹묻기: async () => { throw new Error('카본 웹 답이 JSON이 아니다'); }, 웹통로: '웹' });
  assert.deepEqual(둘째, { 답글: '{"hot":[],"fit":[]}', 초: 4, 사용모델: 'gemini-4-carbon-high', 사용추론: null, 모델출처: '기본' });
  assert.equal(띄움.length, 1);
  assert.deepEqual(띄움[0].slice(0, 4), ['-p', '의뢰 전문', '--model', 'gemini-4-carbon-high']);
  assert.ok(줄.some((s) => s.includes('카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다(카본 웹 답이 JSON이 아니다)')), 줄.join('\n'));
});

test('부르기(carbon): 디자인 참고(collectDesign) · 손 스위치(웹통로 agy) · 실행만 바꿔 끼운 시험은 웹을 부르지 않고 예전처럼 agy다(12-16)', async (t) => {
  const 설정env = { SOLIO_WORKFLOW_ENDPOINT: '' };
  const 띄움 = [];
  const 실행 = async (파일, 인자들) => { 띄움.push(인자들); return { code: 0, out: JSON.stringify({ status: 'SUCCESS', response: '{"sites":[]}' }), err: '', 초: 1 }; };
  const 안씀 = async () => assert.fail('웹을 부르면 안 된다');
  // 이 PC에서는 웹 통로가 기본으로 켜져 있으니, 바꿔 끼우지 않은 진짜 웹 함수를 가로채 부른 횟수를 센다
  const 진짜웹 = t.mock.method(require('../tools/lib/카본웹부르기.js'), '카본웹묻기', async () => { throw new Error('진짜 웹을 불렀다'); });
  await 조사.부르기('carbon', '의뢰', 60_000, { 노드: 'collectDesign', 설정env, 실행, 웹묻기: 안씀, 웹통로: '웹' });
  await 조사.부르기('carbon', '의뢰', 60_000, { 설정env, 실행, 웹묻기: 안씀, 웹통로: 'agy' });
  await 조사.부르기('carbon', '의뢰', 60_000, { 설정env, 실행 });
  assert.equal(띄움.length, 3);
  assert.equal(진짜웹.mock.callCount(), 0, '실행만 바꿔 끼운 시험은 진짜 웹(카본웹묻기)에 가지 않는다');
});

// 실행 함수는 바꾸지 않는다. 실제 계정 선택기와 /usage, -p가 모두 임시 홈만 쓴다.
function 임시카본(t, 응답들) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-oss-agy-'));
  const homes = 응답들.map((_, i) => path.join(dir, 'fake' + i));
  for (const home of homes) fs.mkdirSync(home);
  const bin = path.join(dir, 'fake.cjs'), calls = path.join(dir, 'calls'), cache = path.join(dir, 'cache');
  const 표시 = path.join(dir, 'inflight');
  const env = { SYNK_AGY_BIN: bin, SYNK_AGY_HOMES: homes.join(','), SYNK_AGY_SINGLE_ACCOUNT: '1',
    SYNK_AGY_ACCOUNT: '', SYNK_AGY_ACCOUNTS_DIR: dir, SYNK_AGY_INFLIGHT_DIR: 표시, SYNK_AGY_ACCOUNTS_CACHE: cache,
    GOOGLE_API_KEY: 'test-value', SYNK_ALLOW_PAID_API: 'test-value' };
  const old = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const k of Object.keys(env)) {
      if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k];
    }
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  fs.writeFileSync(bin, `
    const fs = require('node:fs'), path = require('node:path');
    const home = process.env.HOME, name = path.basename(home);
    const print = value => fs.writeSync(1, JSON.stringify(value));
    if (process.argv[3] === '/usage') {
      const log = process.argv.indexOf('--log-file');
      if (log !== -1) fs.writeFileSync(process.argv[log + 1], 'authenticated successfully as mock@example.invalid');
      print({command:{data:{groups:[{name:'Gemini',buckets:[{id:'gemini-weekly',remaining_fraction:1}]}]}}});
      process.exit(0);
    }
    if (process.env.GOOGLE_API_KEY || process.env.SYNK_ALLOW_PAID_API || process.env.AGY_CLI_DISABLE_AUTO_UPDATE !== 'true'
        || !process.argv.includes('--sandbox') || !process.argv.includes('--disable-slash-commands')) process.exit(2);
    const calls = ${JSON.stringify(calls)};
    const n = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\\n').length : 0;
    const reply = ${JSON.stringify(응답들)}[n];
    fs.appendFileSync(calls, name + '\\n');
    if (process.env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE === '1') {
      if (process.env.USERPROFILE !== home) process.exit(2);
      fs.writeFileSync(process.argv[process.argv.indexOf('--log-file') + 1], 'authenticated successfully as mock@example.invalid');
    }
    if (reply === 'ok') print({status:'SUCCESS',response:'{"hot":[],"fit":[]}'});
    else if (reply === 'deny') print({status:'SUCCESS',response:'',denied_actions:[{action:'quota'}]});
    else { fs.writeSync(2, 'RAW_PRIVATE_TEXT ' + reply); process.exit(reply === 'install 429' ? 127 : 1); }
  `);
  const 옵션 = { 설정env: { SOLIO_WORKFLOW_ENDPOINT: '' }, 웹통로: 'agy' };
  return { dir, homes, calls: () => fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n') : [],
    쉼: () => JSON.parse(fs.readFileSync(cache)).쉼, 표시: () => fs.existsSync(표시) ? fs.readdirSync(표시) : [],
    부름: (시간ms = 240_000, options = {}) => 조사.부르기('carbon', '시험 의뢰', 시간ms, { ...옵션, ...options }) };
}

test('솔리오 카본은 답글과 실행 실패 모두 종료 후 세션을 재검증한다', async t => {
  const 모델 = require('../tools/수집/모델.js');
  const f = 임시카본(t, ['ok']);
  t.mock.method(모델, '노드모델', async () => ({ 모델: 'test-carbon', 출처: 'solio', 세션ID: 'session' }));
  let 끝남 = false;
  const 확인 = t.mock.method(모델, '세션그대로', async id => {
    assert.equal(id, 'session');
    assert.ok(끝남);
    return false;
  });
  for (const code of [0, 1, 127]) {
    끝남 = false;
    const r = await f.부름(120_000, { 실행: async () => {
      await new Promise(resolve => setImmediate(resolve));
      끝남 = true;
      return { code, 초: 3, err: '', out: code ? '' : JSON.stringify({ status: 'SUCCESS', response: 'private' }) };
    } });
    if (code === 127) assert.equal(r.막힘, '설치');
    else assert.deepEqual(r, { ...모델.세션바뀜, 초: 3 });
  }
  assert.equal(확인.mock.callCount(), 2);
});

test('솔리오 카본은 첫 실행 뒤 다음 계정에서 127이 나와도 세션을 다시 확인한다', async t => {
  const f = 임시카본(t, ['429', 'install 429']);
  const 모델 = require('../tools/수집/모델.js');
  t.mock.method(모델, '노드모델', async () => ({ 모델: 'test-carbon', 출처: 'solio', 세션ID: 'session' }));
  const 확인 = t.mock.method(모델, '세션그대로', async () => f.calls().length < 2);
  const result = await f.부름();
  assert.equal(f.calls().length, 2);
  assert.equal(확인.mock.callCount(), 3);
  assert.deepEqual(result, { ...모델.세션바뀜, 초: result.초 });
});

test('카본은 서버 다섯 홈의 한도 초과를 기록하고 여섯째 홈의 정상 응답을 받는다', async t => {
  const f = 임시카본(t, [...Array(5).fill('RESOURCE_EXHAUSTED'), 'ok']);
  const r = await f.부름();
  assert.equal(r.답글, '{"hot":[],"fit":[]}');
  assert.deepEqual(f.calls(), f.homes.map(h => path.basename(h)));
  assert.deepEqual(Object.values(f.쉼()).map(x => x.꼴), Array(5).fill('한도'));
  assert.doesNotMatch(JSON.stringify(f.쉼()), /RAW_PRIVATE_TEXT/);
  assert.deepEqual(f.표시(), []);
});

test('카본은 여섯 홈이 모두 막히면 마지막 종류와 시도 수만 설명하고 같은 홈을 다시 부르지 않는다', async t => {
  const f = 임시카본(t, ['429', '401', '503', 'quota', 'usage limit', 'login required']);
  const r = await f.부름();
  assert.equal(r.막힘, '로그인');
  assert.match(r.까닭, /시도한 계정 6개/);
  assert.doesNotMatch(JSON.stringify(r), /RAW_PRIVATE_TEXT|fake[0-5]/);
  assert.equal(new Set(f.calls()).size, 6);
  assert.equal(f.calls().length, 6);
  assert.deepEqual(Object.values(f.쉼()).map(x => x.꼴), ['한도', '로그인', '서버오류', '한도', '한도', '로그인']);
  assert.deepEqual(f.표시(), []);
});

test('카본은 불안전한 설정을 쉬게 하고 다음 서버 홈을 쓴다', async t => {
  const f = 임시카본(t, ['ok', 'ok']);
  const here = path.join(f.homes[0], '.gemini', 'antigravity-cli');
  fs.mkdirSync(here, { recursive: true });
  fs.writeFileSync(path.join(here, 'settings.json'), '{"useG1Credits":true}');
  assert.ok((await f.부름()).답글);
  assert.deepEqual(f.calls(), ['fake1']);
  assert.equal(f.쉼()[f.homes[0]].꼴, '설정');
});

test('카본은 허용 밖 도구와 시간 초과를 재시도하지 않고 90초 미만이면 한도도 넘기지 않는다', async t => {
  const f = 임시카본(t, ['deny', '시간 넘김 429', 'install 429', '429', 'ok']);
  assert.match((await f.부름()).까닭, /허용되지 않은 도구/);
  assert.equal((await f.부름()).까닭, '시간 넘김');
  assert.equal((await f.부름()).막힘, '설치');
  assert.equal((await f.부름(89_999)).막힘, '한도');
  assert.deepEqual(f.calls(), ['fake0', 'fake0', 'fake0', 'fake0']);
  assert.deepEqual(Object.values(f.쉼()).map(x => x.꼴), ['한도']);
  assert.deepEqual(f.표시(), []);
});

test('카본은 10분 넘게 실행된 뒤 끊긴 서버 응답을 다시 보내거나 계정 탓으로 기록하지 않는다', async t => {
  const f = 임시카본(t, ['stream was interrupted', 'ok']);
  const now = performance.now.bind(performance);
  t.mock.method(performance, 'now', () => now() + (f.calls().length ? 601_000 : 0));
  const r = await f.부름(2400_000);
  assert.equal(r.막힘, '실패');
  assert.deepEqual(f.calls(), ['fake0']);
  assert.deepEqual(f.쉼(), {});
  assert.deepEqual(f.표시(), []);
});

test('카본은 PC 계정 폴더의 로그인과 실행 환경을 확인하며 실행 주입 시에는 한 번만 부른다', async t => {
  const f = 임시카본(t, ['ok', 'ok']);
  let count = 0;
  const single = await f.부름(120_000, { 실행: async () => {
    count++;
    return { code: 1, err: 'quota', out: '', 초: 1 };
  } });
  assert.equal(single.막힘, '한도');
  assert.equal(count, 1);
  process.env.SYNK_AGY_HOMES = '';
  process.env.SYNK_AGY_SINGLE_ACCOUNT = '';
  const account = path.join(f.dir, 'gemini-aaaaaaaa', '.gemini', 'antigravity-cli');
  fs.mkdirSync(account, { recursive: true });
  fs.writeFileSync(path.join(account, 'antigravity-oauth-token'), 'synthetic');
  assert.ok((await f.부름()).답글);
  assert.deepEqual(f.calls(), ['gemini-aaaaaaaa']);
  assert.deepEqual(f.표시(), []);
});
