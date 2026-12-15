// tools/seo/seo-audit.mjs — 합성 픽스처만 쓰는 시험. node --test tests/seo-audit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  extractJsonLd, extractVisibleText, extractDetailsPairs, extractHeadingPairs, parseInlineStyle, auditHtmlPage, auditSitemapAndScope, auditLlmsTxt, LLMS_REQUIRED, 금지식, DEFAULTS, parseArgs,
  runAudit, EXTRA_FILES, DYNAMIC_H1_ROUTES,
} from '../tools/seo/seo-audit.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(REPO, 'tools/seo/seo-audit.mjs');
const links = (n) => Array.from({ length: n }, (_, i) => `https://example.com/${i}`);
const org = (more = {}) => ({ '@type': 'Organization', '@id': 'https://synk.im/#org', name: 'SYNK', ...more });
const site = { '@type': 'WebSite', '@id': 'https://synk.im/#website' };
const founder = (more = {}) => ({ '@type': 'Person', '@id': 'https://synk.im/#founder', ...more });
const faq = (name = '얼마인가요?', text = '15초 광고는 29만원부터입니다.') => ({ '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } }] });
const ld = (...graph) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })}</script>`;
const HEAD = '<title>제목</title><meta name="description" content="설명"><link rel="canonical" href="https://synk.im/">';
const html = ({ head = HEAD, data = '', body = '<h1>머리</h1>' } = {}) => `<!doctype html><html lang="ko"><head>${head}${data}</head><body>${body}</body></html>`;
const audit = (parts, options = {}) => auditHtmlPage({ file: 'index.html', route: '/', html: html(parts), ...options });
const rules = (errors) => errors.map((e) => e.rule);

test('extractJsonLd — 모든 블록을 읽고 깨진 블록은 오류로 알린다', () => {
  const r = extractJsonLd(html({ data: `${ld(org())}<script type="application/ld+json">{"a":,}</script><script>var x = {}</script>${ld(site)}` }));
  assert.equal(r.blocks.length, 2);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /2번째/);
  assert.deepEqual(rules(audit({ data: '<script type="application/ld+json"></script>' })), ['json-ld']);
});

test('extractVisibleText — 보이는 글만 남기고 공백을 고른다', () => {
  const text = extractVisibleText(html({ body: `<h1>머리</h1><p>15초는\n  <b>29만원</b>부터&nbsp;&amp; 끝</p><p>다음</p>
    <details><summary>질문</summary>접힌 답</details>
    <p hidden>숨김1</p><div hidden="until-found"><b>숨김2</b></div><script>숨김3</script><style>숨김4</style><template>숨김5</template><noscript>숨김6</noscript>` }));
  assert.equal(text, '머리 15초는 29만원부터 & 끝 다음 질문 접힌 답');
});

test('기본 태그 — 갖추면 통과하고, 빠지거나 겹치면 막는다', () => {
  assert.deepEqual(audit(), []);
  assert.deepEqual(rules(audit({ head: '', body: '' })), ['title', 'description', 'canonical', 'h1']);
  assert.deepEqual(rules(audit({ body: '<h1>하나</h1><h1>둘</h1>' })), ['h1']);
  assert.deepEqual(audit({ body: '<h1>하나</h1><template><h1>둘</h1></template><svg><title>그림</title></svg>' }), []);
  assert.deepEqual(rules(audit({ head: HEAD.replace('제목', ' ') })), ['title']);
  for (const href of ['https://synk.im.example/', 'http://synk.im/', '/', 'https://synk.im/other/']) {
    assert.deepEqual(rules(audit({ head: HEAD.replace('https://synk.im/', href) })), ['canonical'], href);
  }
  assert.deepEqual(audit({ head: HEAD.replace('https://synk.im/', 'https://synk.im/other/') }, { route: null }), [], '경로를 모르면 도메인만 본다');
});

test('noindex — 검색에서 뺀 쪽은 설명, <h1>, 정규 주소를 요구하지 않고 제목과 도메인만 본다', () => {
  const robots = '<meta name="robots" content="noindex">';
  assert.deepEqual(audit({ head: `<title>넘김</title>${robots}<link rel="canonical" href="https://synk.im/korean/">`, body: '' }, { route: '/classroom/' }), [], '옛 주소 넘김 쪽');
  assert.deepEqual(audit({ head: `<title>결제</title><meta name="robots" content="noindex, nofollow">`, body: '' }), [], '정규 주소 없는 앱 화면');
  assert.deepEqual(rules(audit({ head: robots, body: '' })), ['title'], '제목은 그대로 본다');
  assert.deepEqual(rules(audit({ head: `<title>넘김</title>${robots}<link rel="canonical" href="https://example.com/">`, body: '' })), ['canonical'], '다른 도메인은 막는다');
  assert.deepEqual(rules(audit({ head: `<title>넘김</title>${robots}<link rel="canonical" href="https://synk.im/a/"><link rel="canonical" href="https://synk.im/b/">`, body: '' })), ['canonical'], '둘 이상은 막는다');
  assert.deepEqual(rules(audit({ head: `${HEAD.replace('<meta name="description" content="설명">', '')}<meta name="robots" content="index, follow">` })), ['description'], 'index는 그대로 엄격하다');
});

test('allowDynamicH1 — SPA 껍데기는 <h1> 0개만 허용하고 나머지는 그대로 엄격하게 본다', () => {
  const spa = { allowDynamicH1: true };
  assert.deepEqual(audit({ body: '<div id="app"></div>' }, spa), [], '런타임이 그리는 <h1> 부재는 통과');
  assert.deepEqual(audit({}, spa), [], '정적 <h1> 1개도 통과');
  assert.deepEqual(rules(audit({ body: '<h1>하나</h1><h1>둘</h1>' }, spa)), ['h1'], '2개 이상은 막는다');
  assert.deepEqual(rules(audit({ head: '', body: '' }, spa)), ['title', 'description', 'canonical'], '제목 · 설명 · 정규 주소는 그대로 본다');
  assert.deepEqual(rules(audit({ body: '', data: ld(org({ '@id': 'https://synk.im/#organization' })) }, spa)), ['organization'], 'JSON-LD도 그대로 본다');
  assert.deepEqual(rules(audit({ body: '' })), ['h1'], '옵션이 없으면 정적 쪽은 정확히 1개');
});

test('기본 경로 — 방문 범위는 공개 정본, SPA 6쪽만 allowDynamicH1', () => {
  assert.equal(DEFAULTS.scope, 'experiences/synk-home-v2/public/site-visit-scope.json');
  assert.equal(DEFAULTS.dynamicH1.length, 6);
  const extraFiles = DEFAULTS.extra.map(([f]) => f);
  for (const f of DEFAULTS.dynamicH1) assert.ok(extraFiles.includes(f), f);
  for (const [f, r] of DEFAULTS.extra) assert.equal(DEFAULTS.dynamicH1.includes(f), DYNAMIC_H1_ROUTES.has(r), `${f} ↔ ${r}`);
  assert.ok(!DEFAULTS.dynamicH1.includes('experiences/boss-diagnosis/index.html'), '정적 쪽은 넣지 않는다');
  const o = parseArgs([]);
  assert.equal(o.scopeFile, path.join(REPO, DEFAULTS.scope));
  assert.deepEqual(o.dynamicH1Files, DEFAULTS.dynamicH1.map((f) => path.join(REPO, f)));
  assert.deepEqual(o.extraFiles, DEFAULTS.extra.map(([f, r]) => [path.join(REPO, f), r]));
});

test('GA7 — 독립 화면은 [파일, 공개 경로] 쌍이고 canonical이 그 경로와 달라지면 막는다', (t) => {
  assert.equal(EXTRA_FILES, DEFAULTS.extra);
  assert.deepEqual(DEFAULTS.extra.map((x) => [...x]), [
    ['experiences/boss-diagnosis/index.html', '/diagnosis/'],
    ['experiences/synk-ai-book/dist/ai/book/index.html', '/ai/book/'],
    ['experiences/synk-ai-book/dist/ai/book/en/index.html', '/ai/book/en/'],
    ['experiences/synk-ai-book/dist/ai/book/mn/index.html', '/ai/book/mn/'],
    ['experiences/studio-fit/index.html', '/studio/fit/'],
    ['experiences/study-cost-check/index.html', '/study-abroad/check/'],
    ['experiences/idiom-daily/index.html', '/korean/idioms/'],
    ['experiences/ai-one-task/index.html', '/shift/ai-one-task/'],
    ['experiences/path-app/index.html', '/path/app/'],
    ['experiences/solio-community/public/index.html', '/solio/community/'],
  ]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-audit-ga7-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pub = path.join(dir, 'public');
  fs.mkdirSync(pub, { recursive: true });
  fs.writeFileSync(path.join(pub, 'index.html'), html({ data: ld(org({ sameAs: links(15) }), site) }));
  fs.writeFileSync(path.join(pub, 'sitemap.xml'), sitemap(url('/')));
  fs.writeFileSync(path.join(pub, 'llms.txt'), LLMS_REQUIRED.join('\n'));
  const scopeFile = path.join(dir, 'scope.json');
  fs.writeFileSync(scopeFile, JSON.stringify(scope));
  const boss = path.join(dir, 'boss-diagnosis.html');
  const run = () => runAudit({ publicDir: pub, scopeFile, extraFiles: [[boss, '/diagnosis/']] });
  fs.writeFileSync(boss, html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/diagnosis/') }));
  assert.deepEqual(run().errors, []);
  fs.writeFileSync(boss, html());
  const r = run();
  assert.deepEqual(rules(r.errors), ['canonical']);
  assert.equal(r.errors[0].route, '/diagnosis/');
  assert.deepEqual(runAudit({ publicDir: pub, scopeFile, extraFiles: [boss] }).errors, [], '경로 없이 준 파일은 도메인만 본다');
});

test('Organization — @id가 #org가 아니면 객체와 참조 모두 막는다', () => {
  assert.deepEqual(audit({ data: ld(org()) }), []);
  assert.deepEqual(rules(audit({ data: ld(org({ '@id': 'https://synk.im/#organization' })) })), ['organization']);
  assert.deepEqual(rules(audit({ data: ld({ '@type': 'Organization', name: 'SYNK' }) })), ['organization']);
  assert.deepEqual(rules(audit({ data: ld({ '@type': 'Service', provider: { '@id': 'https://synk.im/#organization' } }) })), ['organization']);
  assert.deepEqual(rules(audit({ data: ld({ '@type': 'Article', publisher: org({ '@id': 'https://synk.im/en/#org' }) }) })), ['organization'], '중첩 객체도 본다');
});

test('홈 — Organization sameAs 15개와 WebSite가 있어야 한다', () => {
  const check = (...graph) => rules(audit({ data: ld(...graph) }, { requireSameAsOrg: true }));
  assert.deepEqual(check(org({ sameAs: links(15) }), site), []);
  assert.deepEqual(check(org(), site), ['sameAs']);
  assert.deepEqual(check(org({ sameAs: links(14) }), site), ['sameAs']);
  assert.deepEqual(check(org({ sameAs: [...links(14), links(1)[0]] }), site), ['sameAs'], '같은 주소는 한 번만 센다');
  assert.deepEqual(check(org({ sameAs: [...links(15), 'http://example.com/'] }), site), ['sameAs']);
  assert.deepEqual(check(org({ sameAs: links(15) })), ['website']);
  assert.deepEqual(check(), ['organization', 'website']);
});

test('창업자 쪽 — Person #founder와 sameAs 5개가 있어야 한다', () => {
  const check = (...graph) => rules(audit({ data: ld(...graph) }, { requireFounderPerson: true }));
  assert.deepEqual(check(founder({ sameAs: links(5) })), []);
  assert.deepEqual(check(founder()), ['sameAs']);
  assert.deepEqual(check(founder({ sameAs: links(4) })), ['sameAs']);
  assert.deepEqual(check(founder({ '@id': 'https://synk.im/founder/', sameAs: links(5) })), ['founder']);
});

test('GA5 — 인라인 스타일, 숨김 클래스로 감춘 글은 보이는 글이 아니다(접힌 <details>와 aria-hidden은 보인다)', () => {
  const hidden = ['<p style="display:none">감춤</p>', '<p style="color:red; display : none">감춤</p>', '<p style="visibility:hidden">감춤</p>',
    '<p style="opacity:0">감춤</p>', '<p style="font-size:0">감춤</p>', '<span class="sr-only">감춤</span>',
    '<p style="visibility:collapse">감춤</p>', '<p style="font-size:0px">감춤</p>', '<p style="display:block; display:none">감춤</p>',
    '<p style="display:none !important; display:block">감춤</p>',
    '<div class="a visually-hidden b"><b>감춤</b></div>'];
  for (const h of hidden) assert.equal(extractVisibleText(html({ body: `<h1>머리</h1>${h}` })), '머리', h);
  const shown = ['<p style="opacity:0.5">보임</p>', '<p style="font-size:0.9rem">보임</p>', '<p aria-hidden="false">보임</p>', '<p aria-hidden="true">보임</p>', '<p class="sr-only-focusable">보임</p>',
    '<p style="display:none; display:block">보임</p>', '<p style="opacity:0; opacity:1">보임</p>', '<p style="font-size:10px">보임</p>',
    '<details><summary>보임</summary></details>'];
  for (const h of shown) assert.equal(extractVisibleText(html({ body: `<h1>머리</h1>${h}` })), '머리 보임', h);
  assert.equal(extractVisibleText(html({ body: '<details><summary>질문</summary><div class="faq-a"><p>답</p></div></details>' })), '질문 답');
  const check = (body) => rules(audit({ data: ld(faq()), body: `<h1>머리</h1>${body}` }));
  assert.deepEqual(check('<h3>얼마인가요?</h3><p style="display:none">15초 광고는 29만원부터입니다.</p>'), ['faq']);
  assert.deepEqual(check('<h3>얼마인가요?</h3><p class="sr-only">15초 광고는 29만원부터입니다.</p>'), ['faq']);
  assert.deepEqual(check('<details><summary>얼마인가요?</summary><div class="faq-a" style="display:none">15초 광고는 29만원부터입니다.</div></details>'), ['faq']);
  assert.deepEqual(check('<details><summary>얼마인가요?</summary><div class="faq-a"><p>15초 광고는 29만원부터입니다.</p></div></details>'), []);
});

test('GA6 — 화면에 <details>가 있으면 FAQ 질문과 답이 같은 <details>에 짝지어 있어야 한다', () => {
  const two = { '@type': 'FAQPage', mainEntity: [
    { '@type': 'Question', name: '질문 하나?', acceptedAnswer: { '@type': 'Answer', text: '답 하나입니다.' } },
    { '@type': 'Question', name: '질문 둘?', acceptedAnswer: { '@type': 'Answer', text: '답 둘입니다.' } },
  ] };
  const d = (q, a) => `<details class="faq-item"><summary>${q}</summary><div class="faq-a"><p>${a}</p></div></details>`;
  const check = (body) => audit({ data: ld(two), body: `<h1>머리</h1>${body}` });
  assert.deepEqual(extractDetailsPairs(html({ body: d('질문 하나?', '답 하나입니다.') })), [{ q: '질문 하나?', a: '답 하나입니다.' }]);
  assert.deepEqual(check(d('질문 하나?', '답 하나입니다.') + d('질문 둘?', '답 둘입니다.')), []);
  const swapped = check(d('질문 하나?', '답 둘입니다.') + d('질문 둘?', '답 하나입니다.'));
  assert.deepEqual(rules(swapped), ['faq', 'faq'], '전체 글에는 다 있어도 엇갈리면 막는다');
  assert.match(swapped[0].message, /엇갈려/);
  assert.deepEqual(rules(check(d('질문 하나?', '답 하나입니다.') + '<h3>질문 둘?</h3><p>답 둘입니다.</p>')), ['faq'], '<details>가 있는 쪽은 짝을 강제한다');
  assert.deepEqual(check('<h3>질문 하나?</h3><p>답 하나입니다.</p><h3>질문 둘?</h3><p>답 둘입니다.</p>'), [], '<details>가 없는 쪽은 전체 글로 본다');
  assert.deepEqual(rules(check(`<div hidden>${d('질문 하나?', '답 하나입니다.')}</div>${d('질문 둘?', '답 둘입니다.')}`)), ['faq'], '숨긴 <details>는 세지 않는다');
});

test('FAQ — 화면에 그대로 보이면 통과하고, 숨기거나 다르게 쓰거나 비면 막는다', () => {
  const check = (data, body) => rules(audit({ data: ld(data), body: `<h1>머리</h1>${body}` }));
  const q = '<h3>얼마인가요?</h3>';
  assert.deepEqual(check(faq(), `${q}<p>15초 광고는\n <strong>29만원</strong>부터입니다.</p>`), []);
  assert.deepEqual(check(faq(), `<details><summary>얼마인가요?</summary><p>15초 광고는 29만원부터입니다.</p></details>`), []);
  assert.deepEqual(check(faq(), `${q}<p hidden>15초 광고는 29만원부터입니다.</p>`), ['faq']);
  assert.deepEqual(check(faq(), `${q}<template><p>15초 광고는 29만원부터입니다.</p></template>`), ['faq']);
  assert.deepEqual(check(faq(), `${q}<p>15초 광고는 39만원부터입니다.</p>`), ['faq']);
  assert.deepEqual(check(faq(), ''), ['faq', 'faq']);
  assert.deepEqual(check(faq('얼마인가요?', ' '), q), ['faq'], '빈 답을 포함 검사로 통과시키지 않는다');
  assert.deepEqual(check({ '@type': 'FAQPage', mainEntity: [] }, q), ['faq']);
  assert.deepEqual(check({ '@type': ['WebPage', 'FAQPage'], mainEntity: faq().mainEntity }, q), ['faq'], '종류가 목록이어도 본다');
});

test('GA4 · GA9 — 인라인 style은 주석을 걷고 선언을 차례로 읽어 마지막 값으로 판정한다', () => {
  assert.deepEqual([...parseInlineStyle('display:none; display:block')], [['display', 'block']]);
  assert.deepEqual([...parseInlineStyle('/* FAQ 숨김 */ display:none')], [['display', 'none']]);
  assert.deepEqual([...parseInlineStyle('color:red;/* a;b */Display : NONE !important;display:block')], [['display', 'none']], '!important는 뒤 보통 선언에 지지 않는다');
  const check = (body) => rules(audit({ data: ld(faq()), body: `<h1>머리</h1>${body}` }));
  assert.deepEqual(check('<h3>얼마인가요?</h3><p style="display:none; display:block">15초 광고는 29만원부터입니다.</p>'), [], 'GA4: 뒤 선언이 보이게 하면 통과');
  assert.deepEqual(check('<h3>얼마인가요?</h3><p style="/* FAQ 숨김 */ display:none">15초 광고는 29만원부터입니다.</p>'), ['faq'], 'GA9: 주석 뒤 숨김은 막는다');
  assert.deepEqual(check('<details><summary>얼마인가요?</summary><p style="/* FAQ 숨김 */ display:none">15초 광고는 29만원부터입니다.</p></details>'), ['faq']);
});

test('GA3 — aria-hidden="true"는 화면에 보이므로 FAQ 답으로 센다(sr-only와 함께여도)', () => {
  const data = ld(faq('가격은?', '29만원'));
  assert.deepEqual(audit({ data, body: '<h1>머리</h1><h3>가격은?</h3><p aria-hidden="true">29만원</p><span class="sr-only">29만원부터 시작합니다</span>' }), []);
  assert.deepEqual(rules(audit({ data, body: '<h1>머리</h1><h3>가격은?</h3><p class="sr-only">29만원</p>' })), ['faq'], 'sr-only만 있으면 막는다');
});

test('GA2 — FAQ와 무관한 <details>만 있으면 <details>를 강제하지 않고 질문 요소 뒤 구역으로 짝을 본다', () => {
  const two = { '@type': 'FAQPage', mainEntity: [
    { '@type': 'Question', name: '가격은?', acceptedAnswer: { '@type': 'Answer', text: '29만원' } },
    { '@type': 'Question', name: '기간은?', acceptedAnswer: { '@type': 'Answer', text: '2주' } },
  ] };
  const terms = '<details><summary>이용약관</summary><p>약관</p></details>';
  const check = (data, body) => rules(audit({ data: ld(data), body: `<h1>머리</h1>${body}` }));
  assert.deepEqual(check(faq('가격은?', '29만원'), `<h3>가격은?</h3><p>29만원</p>${terms}`), []);
  assert.deepEqual(check(two, `<h3>가격은?</h3><p>29만원</p><h3>기간은?</h3><p>2주</p>${terms}`), []);
  assert.deepEqual(check(two, `<h3>가격은?</h3><p>2주</p><h3>기간은?</h3><p>29만원</p>${terms}`), ['faq', 'faq'], '<h3> 답이 서로 바뀌면 막는다');
  assert.deepEqual(check(two, '<h3>가격은?</h3><p>2주</p><h3>기간은?</h3><p>29만원</p>'), ['faq', 'faq'], '<details>가 없어도 바뀐 답은 막는다');
  assert.deepEqual(check(two, '<dl><dt>가격은?</dt><dd>29만원</dd><dt>기간은?</dt><dd>2주</dd></dl>'), [], 'dt · dd 짝도 본다');
  assert.deepEqual(check(two, '<h2>FAQ</h2><h3>가격은?</h3><p>15초는 <strong>29만원</strong></p><h3>기간은?</h3><p>2주</p>'), [], '답 안의 <strong>은 구역을 끊지 않는다');
  assert.deepEqual(extractHeadingPairs(html({ body: '<h3>가격은?</h3><p>29만원</p><h3>기간은?</h3><p>2주</p>' })).filter((p) => p.q.endsWith('?')),
    [{ q: '가격은?', a: '29만원' }, { q: '기간은?', a: '2주' }]);
  const scoped = `<details><summary>가격은?</summary><p>29만원</p></details><section id="faq"><details><summary>기간은?</summary><p>2주</p></details></section>`;
  assert.deepEqual(extractDetailsPairs(html({ body: scoped })), [{ q: '기간은?', a: '2주' }], 'id="faq" 안의 <details>를 먼저 고른다');
});

test('GA10 — <details> 하나는 JSON-LD 질문 하나에만 짝지어지고 질문은 정확히 같아야 한다', () => {
  const two = { '@type': 'FAQPage', mainEntity: [
    { '@type': 'Question', name: '가격은?', acceptedAnswer: { '@type': 'Answer', text: '29만원' } },
    { '@type': 'Question', name: '첫 제작 가격은?', acceptedAnswer: { '@type': 'Answer', text: '29만원' } },
  ] };
  const d = (q, a) => `<details class="faq-item"><summary>${q}</summary><p>${a}</p></details>`;
  const check = (body) => rules(audit({ data: ld(two), body: `<h1>머리</h1>${body}` }));
  assert.deepEqual(check(d('첫 제작 가격은?', '29만원')), ['faq'], '「가격은?」이 「첫 제작 가격은?」 <details>에 겹쳐 짝지어지지 않는다');
  assert.deepEqual(check(d('가격은?', '29만원') + d('첫 제작 가격은?', '29만원')), []);
  assert.deepEqual(check(d('가격은 ', '29만원') + d('첫 제작 가격은?', '29만원')), [], '말미 구두점 · 공백만 다르면 같은 질문');
  const dup = { '@type': 'FAQPage', mainEntity: [two.mainEntity[0], two.mainEntity[0]] };
  assert.deepEqual(rules(audit({ data: ld(dup), body: `<h1>머리</h1>${d('가격은?', '29만원')}` })), ['faq'], '같은 <details>를 두 번 쓰지 않는다');
});

const url = (route, lastmod = '<lastmod>2026-12-10</lastmod>') => `<url><loc>https://synk.im${route}</loc>${lastmod}</url>`;
const sitemap = (...urls) => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
const scope = { version: 1, measured: ['/', '/guides/'], excluded: ['/privacy/'], retiredMeasured: [{ path: '/lab/', until: '2026-11-30T07:50:51.000Z' }] };

test('사이트맵 — 날짜, 중복, 미등록 경로와 깨진 파일을 막는다', () => {
  const check = (xml, scopeJson = JSON.stringify(scope)) => rules(auditSitemapAndScope({ sitemapXml: xml, scopeJson }));
  assert.deepEqual(check(sitemap(url('/'), url('/guides/'), url('/privacy/'))), []);
  assert.deepEqual(check(sitemap(url('/')), scope), [], '객체로 줘도 된다');
  assert.deepEqual(check(sitemap(url('/', ''))), ['lastmod']);
  for (const bad of ['2026-12-10T00:00:00Z', '2026-02-30', '2026-1-1', '']) assert.deepEqual(check(sitemap(url('/', `<lastmod>${bad}</lastmod>`))), ['lastmod'], bad);
  assert.deepEqual(check(sitemap(url('/'), url('/'))), ['sitemap']);
  assert.deepEqual(check(sitemap(url('/'), url('/new/'))), ['scope']);
  assert.deepEqual(check(sitemap(url('/lab/'))), ['scope'], '퇴역 경로는 등록된 것으로 보지 않는다');
  assert.deepEqual(check(sitemap(url('/').replace('https://synk.im/', 'https://example.com/'))), ['sitemap']);
  assert.deepEqual(check(sitemap('<url><lastmod>2026-12-10</lastmod></url>')), ['sitemap']);
  assert.deepEqual(check(sitemap()), ['sitemap']);
  assert.deepEqual(check('<urlset>'), ['sitemap']);
  assert.deepEqual(check(sitemap(url('/')), '{'), ['scope']);
  assert.deepEqual(check(sitemap(url('/')), { ...scope, excluded: ['/'] }), ['scope'], 'measured와 excluded 중복');
});

test('llms.txt — 필수 글, 금지 문자, AI 이름과 표현', () => {
  const good = LLMS_REQUIRED.join('\n');
  assert.deepEqual(auditLlmsTxt(good), []);
  for (const s of LLMS_REQUIRED) assert.ok(auditLlmsTxt(good.replace(s, '')).some((e) => e.rule === 'llms-required' && e.message.includes(s)), s);
  for (const c of ['·', '—', '–']) assert.deepEqual(rules(auditLlmsTxt(`${good}\n하나 ${c} 둘`)), ['llms-char'], c);
  for (const s of ['ChatGPT로 묻기', '클로드', 'AI로 만든 영상', 'made with AI']) assert.deepEqual(rules(auditLlmsTxt(`${good}\n${s}`)), ['llms-ai'], s);
});

test('llms.txt 금지식은 tools/공개.js의 정규식과 같다', () => {
  const source = fs.readFileSync(path.join(REPO, 'tools/공개.js'), 'utf8');
  for (const [name, re] of Object.entries(금지식)) assert.ok(source.includes(`const ${name} = ${re};`), `${name}이 tools/공개.js와 다르다`);
});

test('CLI — 오류 0건이면 0, 있으면 목록과 함께 1, 틀린 인자는 2', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-audit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, text) => { const p = path.join(dir, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
  write('public/index.html', html({ data: ld(org({ sameAs: links(15) }), site) }));
  write('public/guides/index.html', html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/guides/') }));
  write('public/sitemap.xml', sitemap(url('/'), url('/guides/')));
  write('public/llms.txt', LLMS_REQUIRED.join('\n'));
  const scopeFile = write('scope.json', JSON.stringify(scope));
  const extra = write('extra/index.html', html());
  const run = (...args) => spawnSync(process.execPath, [CLI, '--public', path.join(dir, 'public'), '--scope', scopeFile, ...args], { encoding: 'utf8' });

  const pass = run('--extra', `${extra},${path.join(dir, 'missing.html')}`, '--json');
  assert.equal(pass.status, 0, pass.stdout + pass.stderr);
  const result = JSON.parse(pass.stdout);
  assert.deepEqual([result.ok, result.pages, result.skipped.length], [true, 3, 1]);

  write('public/index.html', html());
  write('public/founder/index.html', html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/founder/') }));
  const fail = run('--extra', extra);
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, /\[organization\]/);
  assert.match(fail.stdout, /\[founder\]/);
  fs.rmSync(path.join(dir, 'public/llms.txt'));
  assert.match(run('--extra', extra).stdout, /llms\.txt \[file\]/);
  assert.equal(run('--nope').status, 2);
});

test('GA8 — --public만 주면 방문 범위는 <public>/site-visit-scope.json, --scope를 주면 그 값', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-audit-ga8-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pub = path.join(dir, 'public');
  assert.equal(parseArgs(['--public', pub]).scopeFile, path.join(pub, 'site-visit-scope.json'));
  assert.equal(parseArgs(['--scope', path.join(dir, 's.json'), '--public', pub]).scopeFile, path.join(dir, 's.json'));
  assert.equal(parseArgs([]).scopeFile, path.join(REPO, DEFAULTS.scope));
  fs.mkdirSync(pub, { recursive: true });
  fs.writeFileSync(path.join(pub, 'index.html'), html({ data: ld(org({ sameAs: links(15) }), site) }));
  fs.writeFileSync(path.join(pub, 'sitemap.xml'), sitemap(url('/'), url('/new/')));
  fs.writeFileSync(path.join(pub, 'llms.txt'), LLMS_REQUIRED.join('\n'));
  fs.writeFileSync(path.join(pub, 'site-visit-scope.json'), JSON.stringify({ ...scope, measured: [...scope.measured, '/new/'] }));
  const res = spawnSync(process.execPath, [CLI, '--public', pub, '--extra', path.join(dir, 'none.html'), '--json'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  fs.rmSync(path.join(pub, 'site-visit-scope.json'));
  const miss = spawnSync(process.execPath, [CLI, '--public', pub, '--extra', path.join(dir, 'none.html')], { encoding: 'utf8' });
  assert.equal(miss.status, 1);
  assert.match(miss.stdout, /site-visit-scope\.json \[file\]/);
});

test('GA9 — --public 후보 폴더의 studio/fit/index.html은 경로로 allowDynamicH1을 받는다', (t) => {
  assert.deepEqual([...DYNAMIC_H1_ROUTES].sort(), ['/korean/idioms/', '/path/app/', '/shift/ai-one-task/', '/solio/community/', '/studio/fit/', '/study-abroad/check/']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-audit-ga9-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pub = path.join(dir, 'public');
  const write = (name, text) => { const p = path.join(pub, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
  write('index.html', html({ data: ld(org({ sameAs: links(15) }), site) }));
  write('studio/fit/index.html', html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/studio/fit/'), body: '<div id="app"></div>' }));
  write('sitemap.xml', sitemap(url('/')));
  write('llms.txt', LLMS_REQUIRED.join('\n'));
  write('site-visit-scope.json', JSON.stringify(scope));
  const ok = runAudit({ publicDir: pub });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.pages, 2);
  write('studio/fit/index.html', html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/studio/fit/'), body: '<h1>하나</h1><h1>둘</h1>' }));
  assert.deepEqual(rules(runAudit({ publicDir: pub }).errors), ['h1'], '2개 이상은 그대로 막는다');
  write('studio/fit/index.html', html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/studio/fit/'), body: '<div id="app"></div>' }));
  write('studio/other/index.html', html({ head: HEAD.replace('https://synk.im/', 'https://synk.im/studio/other/'), body: '<div id="app"></div>' }));
  assert.deepEqual(rules(runAudit({ publicDir: pub }).errors), ['h1'], '목록에 없는 경로는 정확히 1개');
});
