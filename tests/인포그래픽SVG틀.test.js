'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const T = require('../tools/lib/인포그래픽SVG틀.js');
const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'tools', 'lib', '인포그래픽SVG틀.js');
const SLUG = 'synkbrief_흐린사진_20261207';

// 큰 숫자 칸은 실제처럼 짧은 수치를 넣는다(164px 칸에 긴 글을 넣으면 안전영역 검사가 막는 것이 맞다).
const SHORT = { metricBefore: '12초', metricAfter: '3초', metricDelta: '−75%', beforeLabel: 'BEFORE', afterLabel: 'AFTER', channelTag: 'SYNK BRIEF' };
function sampleData(tokens) {
  return Object.fromEntries(tokens.map((k) => [k, k === 'ctaUrl' ? `synk.im/brief/${SLUG}` : SHORT[k] || `채울 글 ${k}`]));
}

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svg-tpl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('6종 틀이 모두 있고 규격 속성 · 서체 자리 · 칸을 갖췄다', () => {
  assert.deepEqual(T.TEMPLATE_IDS, ['before_after', 'three_step', 'metric_card', 'checklist', 'compare_table', 'cta_destination']);
  assert.deepEqual(T.CLIP_SAFE_ZONE, { left: 64, top: 220, right: 950, bottom: 1560, width: 1080, height: 1920 });
  assert.deepEqual(T.SAFE_ZONE_LIMITS, { minX: 48, maxX: 960, minTop: 200, maxBaseline: 1560, maxBottom: 1575 });
  const list = T.listTemplates();
  assert.equal(list.length, 6);
  const need = {
    before_after: ['eyebrow', 'title', 'beforeLabel', 'beforeText', 'beforeSub', 'afterLabel', 'afterText', 'afterSub', 'takeaway', 'ctaUrl'],
    three_step: ['eyebrow', 'title', 'step1Title', 'step1Desc', 'step2Title', 'step2Desc', 'step3Title', 'step3Desc', 'ctaUrl'],
    metric_card: ['eyebrow', 'title', 'metricBefore', 'metricAfter', 'metricDelta', 'metricCaption', 'sourceNote', 'ctaUrl'],
    checklist: ['eyebrow', 'title', 'item1', 'item2', 'item3', 'item4', 'footerNote', 'ctaUrl'],
    compare_table: ['eyebrow', 'title', 'colALabel', 'colBLabel', 'row1Label', 'row1A', 'row1B', 'row2Label', 'row2A', 'row2B', 'row3Label', 'row3A', 'row3B', 'verdict', 'ctaUrl'],
    cta_destination: ['eyebrow', 'title', 'benefit1', 'benefit2', 'benefit3', 'ctaLabel', 'ctaUrl', 'channelTag'],
  };
  for (const t of list) {
    assert.ok(t.exists, t.id);
    assert.deepEqual([...t.tokens].sort(), [...need[t.id]].sort(), t.id);
    assert.deepEqual(t.computedTokens, t.id === 'metric_card' ? ['beforeStrikeWidth', 'beforeBarWidth', 'afterBarWidth'] : [], t.id);
    const raw = T.loadTemplate(t.id);
    const bytes = Buffer.byteLength(raw);
    assert.ok(bytes >= 3000 && bytes <= 8192, `${t.id} 원본 ${bytes}바이트(3~8KB)`);
    assert.match(raw, /viewBox="0 0 1080 1920" width="1080" height="1920" xmlns="http:\/\/www\.w3\.org\/2000\/svg"|xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1080 1920" width="1080" height="1920"/);
    assert.match(raw, new RegExp(`data-synk-template="${t.id}"`));
    assert.match(raw, /data-safe-zone="64,220,950,1560"/);
    assert.match(raw, /data-font-license="OFL-SUIT"/);
    assert.match(raw, /<defs>\s*<style>\/\* SYNK_SUIT_FONT_SLOT \*\//);
    for (const m of raw.matchAll(/<text\b[^>]*>/g)) assert.match(m[0], /font-family="'SUIT Variable', 'SUIT', sans-serif"/, `${t.id} ${m[0].slice(0, 60)}`);
    assert.doesNotMatch(raw, T.ADOBE_FONT_RE);
    const v = T.validateSvgTemplate(raw);
    assert.ok(v.ok, `${t.id}: ${v.errors.join(' / ')}`);
  }
  assert.throws(() => T.loadTemplate('nope'), /모르는 틀/);
});

test('6종 렌더링: SUIT Variable base64 임베드 · 안전영역 · 도착지 슬러그 통과', () => {
  for (const t of T.listTemplates()) {
    const r = T.renderSvgTemplate(t.id, sampleData(t.tokens), { strict: true });
    assert.equal(r.id, t.id);
    assert.deepEqual(r.unresolvedTokens, []);
    assert.doesNotMatch(r.svg, /\{\{/);
    assert.doesNotMatch(r.svg, /SYNK_SUIT_FONT_SLOT/);
    assert.match(r.svg, /@font-face\{font-family:'SUIT Variable';[^}]*src:url\(data:font\/woff2;base64,d09GMg/);
    assert.ok(r.validation.ok, `${t.id}: ${r.validation.errors.join(' / ')}`);
    assert.equal(r.validation.embeddedSuitFont, true);
    const v = T.validateSvgTemplate(r.svg, { requireEmbeddedFont: true, expectedSlug: SLUG });
    assert.ok(v.ok, `${t.id}: ${v.errors.join(' / ')}`);
    assert.deepEqual(v.detectedSlugs, [SLUG]);
  }
  // 서체를 빼고 구우면 폰트필수 검사가 거부한다
  const bare = T.renderSvgTemplate('checklist', {}, { embedFont: false });
  assert.ok(bare.unresolvedTokens.includes('item1'));
  assert.equal(bare.validation.ok, true);
  const need = T.validateSvgTemplate(bare.svg, { requireEmbeddedFont: true });
  assert.equal(need.ok, false);
  assert.ok(need.errors.some((e) => e.startsWith('FONT_NOT_EMBEDDED')));
  assert.throws(() => T.renderSvgTemplate('checklist', { title: '하나만' }, { strict: true }), /채우지 않은 칸/);
  // strict는 빈 글(공백뿐)도 채우지 않은 칸으로 본다
  const tokens = T.listTemplates().find((x) => x.id === 'checklist').tokens;
  assert.throws(() => T.renderSvgTemplate('checklist', { ...sampleData(tokens), item2: '   ' }, { strict: true }), /item2\(빈 글\)/);
});

test('XML 특수문자와 제어문자를 안전하게 이스케이프한다', () => {
  assert.equal(T.escapeXml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;');
  assert.equal(T.escapeXml('줄\n바꿈\u0001\u0007끝'), '줄 바꿈끝');
  assert.equal(T.escapeXml(null), '');
  const r = T.renderSvgTemplate('before_after', { title: '<script>alert("x")</script> & 1 > 0', takeaway: `"따옴표" 'ㅎ'`, ctaUrl: `synk.im/brief/${SLUG}` });
  assert.doesNotMatch(r.svg, /<script>/);
  assert.match(r.svg, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; 1 &gt; 0/);
  assert.match(r.svg, /&quot;따옴표&quot; &apos;ㅎ&apos;/);
  assert.ok(r.validation.ok, r.validation.errors.join(' / '));
});

test('Adobe Fonts와 바깥 서체 주소는 즉시 거부한다', () => {
  const base = T.renderSvgTemplate('three_step', sampleData(T.listTemplates()[1].tokens)).svg;
  const typekit = base.replace('<defs>', '<defs><style>@import url("https://use.typekit.net/abc123.css");</style>');
  const v1 = T.validateSvgTemplate(typekit, { requireEmbeddedFont: true });
  assert.equal(v1.ok, false);
  assert.ok(v1.errors.some((e) => e.startsWith('ADOBE_FONT_FORBIDDEN')), v1.errors.join(' / '));
  assert.ok(v1.errors.some((e) => e.startsWith('EXTERNAL_FONT_OR_ASSET')), v1.errors.join(' / '));

  const clean = T.renderSvgTemplate('metric_card', {}, { embedFont: false }).svg.replace(/'SUIT Variable', 'SUIT', sans-serif/, "'AdobeClean', sans-serif");
  const v2 = T.validateSvgTemplate(clean);
  assert.equal(v2.ok, false);
  assert.ok(v2.errors.some((e) => e.startsWith('ADOBE_FONT_FORBIDDEN')));
  for (const s of ['p.typekit.net/p.css', 'fonts.adobe.com', 'Myriad Pro', 'Acumin Pro', 'Source Han Sans']) {
    const v = T.validateSvgTemplate(T.loadTemplate('checklist').replace('</defs>', `<!-- ${s} --></defs>`));
    assert.ok(v.errors.some((e) => e.startsWith('ADOBE_FONT_FORBIDDEN')), s);
  }
  const ext = T.loadTemplate('checklist').replace('</defs>', '<style>@font-face{font-family:X;src:url(https://example.com/x.woff2)}</style></defs>');
  assert.ok(T.validateSvgTemplate(ext).errors.some((e) => e.startsWith('EXTERNAL_FONT_OR_ASSET')));
  const img = T.loadTemplate('checklist').replace('</svg>', '<image href="https://example.com/a.png" x="100" y="600" width="10" height="10"/></svg>');
  assert.ok(T.validateSvgTemplate(img).errors.some((e) => e.startsWith('EXTERNAL_FONT_OR_ASSET')));
});

test('9:16 안전영역 밖 글자를 SAFE_ZONE_BREACH로 잡고, chrome 장식은 뺀다', () => {
  const raw = T.loadTemplate('cta_destination');
  const add = (el) => raw.replace('</svg>', `${el}</svg>`);
  for (const [el, hint] of [
    ['<text x="100" y="50">위 바에 가림</text>', 'y=50'],
    ['<text x="100" y="1850">아래 버튼에 가림</text>', 'y=1850'],
    ['<text x="1020" y="900">오른쪽 버튼에 가림</text>', 'x=1020'],
    ['<text x="10" y="900">왼쪽 끝</text>', 'x=10'],
    ['<text x="100" y="900"><tspan x="980" y="900">오른쪽 tspan</tspan></text>', 'x=980'],
  ]) {
    const v = T.validateSvgTemplate(add(el));
    assert.equal(v.ok, false, hint);
    assert.ok(v.errors.some((e) => e.startsWith('SAFE_ZONE_BREACH') && e.includes(hint)), `${hint}: ${v.errors.join(' / ')}`);
  }
  assert.ok(T.validateSvgTemplate(add('<text data-zone="chrome" x="540" y="120">워터마크</text>')).ok);
  assert.ok(T.validateSvgTemplate(add('<g data-zone="chrome"><text x="540" y="1800">장식</text></g>')).ok);
  // 경계 안쪽 값은 통과(기준선 1560 · 오른쪽 끝 960까지)
  assert.ok(T.validateSvgTemplate(add('<text x="900" y="1560">경계</text>')).ok);
  // 기준선이 1560을 넘으면 안전영역 밖(틀의 data-safe-zone과 같은 값)
  assert.ok(T.validateSvgTemplate(add('<text x="100" y="1590">하단</text>')).errors.some((e) => e.includes('y=1590')));
  // 기준점은 안쪽이어도 글자 수 × 크기로 어림한 오른쪽 끝이 960을 넘으면 잡는다
  const wide = T.validateSvgTemplate(add('<text x="500" y="900" font-size="40">아주 긴 한국어 문장이 오른쪽 버튼까지 넘어간다</text>'));
  assert.ok(wide.errors.some((e) => e.startsWith('SAFE_ZONE_BREACH') && e.includes('예상 오른쪽 끝')), wide.errors.join(' / '));
  // 큰 글자의 윗선이 200 위로 올라가면 잡는다(y - 크기×0.8)
  assert.ok(T.validateSvgTemplate(add('<text x="100" y="240" font-size="64">위</text>')).errors.some((e) => e.includes('y=240')));
  assert.equal(T.validateSvgTemplate('<svg viewBox="0 0 1080 1080"></svg>').ok, false);
  assert.equal(T.validateSvgTemplate('그냥 글').ok, false);
});

test('다른 편 슬러그는 DESTINATION_SLUG_MISMATCH, 슬러그를 줬는데 링크가 없으면 DESTINATION_MISSING 오류', () => {
  const tokens = T.listTemplates().find((t) => t.id === 'before_after').tokens;
  const wrong = T.renderSvgTemplate('before_after', { ...sampleData(tokens), ctaUrl: 'synk.im/brief/wrong-ep' }).svg;
  const v = T.validateSvgTemplate(wrong, { expectedSlug: SLUG });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.startsWith('DESTINATION_SLUG_MISMATCH') && e.includes('wrong-ep')));
  assert.deepEqual(v.detectedSlugs, ['wrong-ep']);
  const none = T.renderSvgTemplate('before_after', { ...sampleData(tokens), ctaUrl: 'synk.im' }).svg;
  const v2 = T.validateSvgTemplate(none, { expectedSlug: SLUG });
  assert.equal(v2.ok, false);
  assert.ok(v2.errors.some((e) => e.startsWith('DESTINATION_MISSING')), v2.errors.join(' / '));
  // 슬러그를 주지 않으면 링크가 없어도 막지 않는다
  assert.equal(T.validateSvgTemplate(none).ok, true);
  // 대소문자 · 끝 문장부호 · 퍼센트 인코딩이 달라도 같은 편이다(슬러그풀기 + 소문자)
  const upper = T.renderSvgTemplate('before_after', { ...sampleData(tokens), ctaUrl: 'synk.im/brief/Synkbrief_ABC_20261207.' }).svg;
  assert.equal(T.validateSvgTemplate(upper, { expectedSlug: 'synkbrief_abc_20261207' }).ok, true);
});

test('Playwright 크롬으로 before_after · cta_destination을 1080×1920 PNG로 굽는다', async (t) => {
  const dir = scratch(t);
  for (const id of ['before_after', 'cta_destination']) {
    const tokens = T.listTemplates().find((x) => x.id === id).tokens;
    const r = T.renderSvgTemplate(id, sampleData(tokens), { strict: true });
    const out = path.join(dir, `${id}.png`);
    const p = await T.renderSvgToPng(r.svg, out);
    assert.equal(p.outPath, out);
    assert.equal(p.width, 1080);
    assert.equal(p.height, 1920);
    const buf = fs.readFileSync(out);
    assert.deepEqual(T.pngSize(buf), { width: 1080, height: 1920 });
    assert.ok(buf.length > 50000, `${id} ${buf.length}바이트`);
    assert.equal(p.bytes, buf.length);
    assert.match(p.sha256, /^[0-9a-f]{64}$/);
  }
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp-')), [], '.tmp 찌꺼기 없음');
});

test('CLI: 목록 · 굽기(svg) · 검사 · 슬러그 불일치 종료 코드', (t) => {
  const dir = scratch(t);
  const run = (args) => spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  const l = run(['--목록']);
  assert.equal(l.status, 0, l.stderr);
  assert.equal(l.stdout.trim().split('\n').length, 6);
  const out = path.join(dir, 'out.svg');
  const data = JSON.stringify({ title: '체크 4가지', ctaUrl: `synk.im/brief/${SLUG}` });
  // 기본은 strict: 빈 칸이 있으면 굽지 않는다
  const strict = run(['--굽기', 'checklist', '--데이터', data, '--밖', out, '--슬러그', SLUG]);
  assert.equal(strict.status, 1, strict.stderr);
  assert.match(strict.stderr, /채우지 않은 칸/);
  assert.equal(fs.existsSync(out), false);
  const empty = run(['--굽기', 'cta_destination', '--데이터', '{}', '--밖', path.join(dir, 'empty.svg'), '--슬러그', 'sample']);
  assert.equal(empty.status, 1, empty.stderr);
  const b = run(['--굽기', 'checklist', '--데이터', data, '--밖', out, '--슬러그', SLUG, '--빈칸허용']);
  assert.equal(b.status, 0, b.stderr);
  assert.match(fs.readFileSync(out, 'utf8'), /data:font\/woff2;base64,/);
  const c = run(['--검사', out, '--폰트필수', '--슬러그', SLUG]);
  assert.equal(c.status, 0, c.stdout + c.stderr);
  const bad = run(['--검사', out, '--슬러그', 'other-ep']);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /DESTINATION_SLUG_MISMATCH/);
  assert.equal(run(['--굽기', 'nope', '--밖', out]).status, 2);
  assert.equal(run(['--이상한']).status, 2);
});

test('깨진 XML과 실행 요소는 MALFORMED_XML · UNSAFE_SVG_ELEMENT로 즉시 거부한다', () => {
  const raw = T.loadTemplate('checklist');
  const codes = (svg) => T.errorCodes(T.validateSvgTemplate(svg));
  // <g> 닫는 태그 누락
  const unclosed = raw.replace('<g data-role="note">', '<g data-role="note"><g>');
  assert.ok(codes(unclosed).includes('MALFORMED_XML'), codes(unclosed).join(','));
  // 짝이 엇갈린 닫는 태그
  assert.ok(codes(raw.replace('</defs>', '</g></defs>')).includes('MALFORMED_XML'));
  // 태그 꼴이 아닌 맨 < 와 엔티티가 아닌 맨 &
  assert.ok(codes(raw.replace('</svg>', '<text x="100" y="900">1 < 2</text></svg>')).includes('MALFORMED_XML'));
  assert.ok(codes(raw.replace('</svg>', '<text x="100" y="900">A & B</text></svg>')).includes('MALFORMED_XML'));
  // 주석 · CDATA 안의 < 는 괜찮다
  assert.ok(T.validateSvgTemplate(raw.replace('</defs>', '<!-- a < b --></defs>')).ok);

  for (const [label, svg] of [
    ['<script>', raw.replace('</svg>', '<script>alert(1)</script></svg>')],
    ['<script> 대문자', raw.replace('</svg>', '<SCRIPT>alert(1)</SCRIPT></svg>')],
    ['<foreignObject>', raw.replace('</svg>', '<foreignObject width="10" height="10"><div>x</div></foreignObject></svg>')],
    ['onload', raw.replace('data-font-license="OFL-SUIT"', 'data-font-license="OFL-SUIT" onload="alert(1)"')],
    ['onclick', raw.replace('<g data-role="note">', '<g data-role="note" onclick="x()">')],
    ['javascript: href', raw.replace('</svg>', '<a href="javascript:alert(1)"><text x="100" y="900">a</text></a></svg>')],
    ['javascript: 엔티티', raw.replace('</svg>', '<a href="&#106;avascript:alert(1)"><text x="100" y="900">a</text></a></svg>')],
  ]) {
    const v = T.validateSvgTemplate(svg);
    assert.equal(v.ok, false, label);
    assert.ok(T.errorCodes(v).includes('UNSAFE_SVG_ELEMENT'), `${label}: ${v.errors.join(' / ')}`);
  }
  // 본문 글에 script라는 낱말 · 이스케이프된 태그가 있어도 실행 요소가 아니다
  const tokens = T.listTemplates().find((t) => t.id === 'checklist').tokens;
  const safe = T.renderSvgTemplate('checklist', { ...sampleData(tokens), item1: '<script> 태그와 onload= 속성 설명' });
  assert.ok(safe.validation.ok, safe.validation.errors.join(' / '));
});

test('Adobe Fonts 엔티티 우회 · 프로토콜 상대 · 상대 경로 자산을 막고, 보이는 글의 서체 이름은 통과시킨다', () => {
  const raw = T.loadTemplate('checklist');
  const codes = (svg) => T.errorCodes(T.validateSvgTemplate(svg));
  const ent = raw.replace(/font-family="'SUIT Variable', 'SUIT', sans-serif"/, 'font-family="&#65;cumin Pro, sans-serif"');
  assert.ok(codes(ent).includes('ADOBE_FONT_FORBIDDEN'), '10진 엔티티');
  const hex = raw.replace(/font-family="'SUIT Variable', 'SUIT', sans-serif"/, 'font-family="&#x4D;yriad Pro"');
  assert.ok(codes(hex).includes('ADOBE_FONT_FORBIDDEN'), '16진 엔티티');
  const css = raw.replace('text{font-family:', 'text{font-family:"\\41 cumin",');
  assert.ok(codes(css).includes('ADOBE_FONT_FORBIDDEN'), 'CSS 이스케이프');
  const styleAttr = raw.replace('<g data-role="note">', '<g data-role="note" style="font-family:&apos;Adobe Clean&apos;">');
  assert.ok(codes(styleAttr).includes('ADOBE_FONT_FORBIDDEN'), 'style 속성');

  for (const [label, svg] of [
    ['//cdn @font-face', raw.replace('</defs>', '<style>@font-face{font-family:X;src:url(//cdn.example.com/x.woff2)}</style></defs>')],
    ['//cdn image href', raw.replace('</svg>', '<image href="//cdn.example.com/a.png" x="100" y="600" width="10" height="10"/></svg>')],
    ['상대 경로 woff2', raw.replace('</defs>', '<style>@font-face{font-family:X;src:url("fonts/x.woff2")}</style></defs>')],
    ['상대 경로 image', raw.replace('</svg>', '<image xlink:href="../a.png" x="100" y="600" width="10" height="10"/></svg>')],
    ['fill url(http)', raw.replace('fill="url(#dots)"', 'fill="url(https://example.com/p.svg#d)"')],
    ['엔티티로 감춘 http', raw.replace('</svg>', '<image href="&#104;ttps://example.com/a.png" x="100" y="600" width="10" height="10"/></svg>')],
  ]) assert.ok(codes(svg).includes('EXTERNAL_FONT_OR_ASSET'), `${label}: ${codes(svg).join(',')}`);
  // 내부 #id 참조 · fill="url(#…)"는 그대로 통과(원본 틀이 이미 쓴다)
  assert.ok(T.validateSvgTemplate(raw).ok);

  // 본문 제목 · 항목에 서체 이름을 써도 오탐하지 않는다(속성 · style만 본다)
  const tokens = T.listTemplates().find((t) => t.id === 'checklist').tokens;
  const r = T.renderSvgTemplate('checklist', { ...sampleData(tokens), title: 'Acumin 대신 SUIT', item1: 'Myriad Pro · Source Han 비교' });
  assert.ok(r.validation.ok, r.validation.errors.join(' / '));
});

test('심은 woff2는 SUIT Variable 정본 SHA-256과 맞아야 한다(가짜 base64 · 주석 우회 차단)', () => {
  const { 지문 } = require('../tools/lib/브랜드폰트.js');
  assert.equal(지문, 'aa894a204d5a6fbae259dac6868d350cbd373a390caee0313f92946af741df23');
  const tokens = T.listTemplates().find((t) => t.id === 'checklist').tokens;
  const real = T.renderSvgTemplate('checklist', sampleData(tokens));
  assert.equal(real.validation.embeddedSuitFont, true);
  const bare = T.renderSvgTemplate('checklist', sampleData(tokens), { embedFont: false }).svg;
  const fake = Buffer.from('wOF2-가짜 서체 바이트').toString('base64');
  for (const [label, svg] of [
    ['가짜 woff2', bare.replace('/* SYNK_SUIT_FONT_SLOT */', `@font-face{font-family:'SUIT Variable';src:url(data:font/woff2;base64,${fake}) format('woff2');}`)],
    ['주석에만 적음', bare.replace('/* SYNK_SUIT_FONT_SLOT */', "/* @font-face{font-family:'SUIT Variable';src:url(data:font/woff2;base64,d09GMg==)} SUIT Variable data:font/woff2;base64, */")],
    ['다른 이름의 면에 진짜 서체', real.svg.replace("@font-face{font-family:'SUIT Variable'", "@font-face{font-family:'Other'")],
  ]) {
    const v = T.validateSvgTemplate(svg, { requireEmbeddedFont: true });
    assert.equal(v.embeddedSuitFont, false, label);
    assert.ok(T.errorCodes(v).includes('FONT_NOT_EMBEDDED'), `${label}: ${v.errors.join(' / ')}`);
  }
  assert.match(T.validateSvgTemplate(bare.replace('/* SYNK_SUIT_FONT_SLOT */', `@font-face{font-family:'SUIT Variable';src:url(data:font/woff2;base64,${fake})}`), { requireEmbeddedFont: true }).errors.join(' '), /지문/);
});

test('escapeXml은 짝 없는 서로게이트를 지우고 짝 맞는 이모지는 남긴다', () => {
  assert.equal(T.escapeXml('a\uD800b\uDC00c'), 'abc');
  assert.equal(T.escapeXml('😀'), '😀');
  const tokens = T.listTemplates().find((t) => t.id === 'checklist').tokens;
  const r = T.renderSvgTemplate('checklist', { ...sampleData(tokens), item1: '깨진\uD83D 글' });
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(r.svg));
});

test('metric_card: 수치 비율대로 막대 폭을 계산한다(100 → 50이면 절반)', () => {
  assert.deepEqual(T.metricBarWidths('100', '50'), { beforeBarWidth: 760, afterBarWidth: 380, parsed: true });
  assert.deepEqual(T.metricBarWidths('12초', '3초'), { beforeBarWidth: 760, afterBarWidth: 190, parsed: true });
  assert.deepEqual(T.metricBarWidths('1,200명', '3,000명'), { beforeBarWidth: 304, afterBarWidth: 760, parsed: true });
  assert.equal(T.metricBarWidths('1000', '1').afterBarWidth, 90, '최소 폭 90');
  assert.deepEqual(T.metricBarWidths('많음', '적음'), { beforeBarWidth: 300, afterBarWidth: 760, parsed: false }, '못 읽으면 기본 비율');
  const tokens = T.listTemplates().find((t) => t.id === 'metric_card').tokens;
  const r = T.renderSvgTemplate('metric_card', { ...sampleData(tokens), metricBefore: '100', metricAfter: '50' }, { strict: true });
  const w = (k) => Number(new RegExp(`width="(\\d+)"[^>]*data-bar="${k}"`).exec(r.svg)[1]);
  assert.ok(w('after') < w('before'), `${w('after')} < ${w('before')}`);
  assert.equal(w('after') * 2, w('before'));
  assert.doesNotMatch(r.svg, /\{\{/);
  assert.ok(r.validation.ok, r.validation.errors.join(' / '));
});

test('data-fit 칸은 긴 글을 최대 30%까지 줄여 맞춘다', () => {
  const tokens = T.listTemplates().find((t) => t.id === 'cta_destination').tokens;
  const longUrl = 'synk.im/brief/synkbrief_아주긴편이름으로자료주소가길어진경우_20261207';
  const r = T.renderSvgTemplate('cta_destination', { ...sampleData(tokens), ctaUrl: longUrl });
  const size = Number(/font-size="([\d.]+)"[^>]*>synk\.im\/brief\/synkbrief_아주긴/.exec(r.svg)[1]);
  assert.ok(size < 46 && size >= 46 * 0.7 - 0.01, `줄인 크기 ${size}`);
  const off = T.renderSvgTemplate('cta_destination', { ...sampleData(tokens), ctaUrl: longUrl }, { fit: false });
  assert.match(off.svg, /font-size="46"[^>]*>synk\.im\/brief\/synkbrief_아주긴/);
});

test('renderSvgToPng: 크롬 getBBox()로 실제 넘침을 잡고, 깨진 XML · <script>는 굽기 전에 막는다', async (t) => {
  const dir = scratch(t);
  const tokens = T.listTemplates().find((x) => x.id === 'three_step').tokens;
  // 64px 제목에 한글 30자 — 정적 어림과 상관없이 실제 글자 상자가 오른쪽 960을 넘는다
  const longTitle = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노';
  assert.equal([...longTitle].length, 30);
  const r = T.renderSvgTemplate('three_step', { ...sampleData(tokens), title: longTitle }, { fit: false });
  assert.match(r.svg, new RegExp(`font-size="64"[^>]*>${longTitle}<`));
  const out = path.join(dir, 'breach.png');
  await assert.rejects(() => T.renderSvgToPng(r.svg, out), (e) => {
    assert.equal(e.code, 'SAFE_ZONE_BREACH_RENDERED');
    assert.match(e.message, /SAFE_ZONE_BREACH_RENDERED/);
    assert.ok(e.breaches.some((b) => b.text.startsWith('가나다') && b.box.x + b.box.width > 960), JSON.stringify(e.breaches));
    return true;
  });
  assert.equal(fs.existsSync(out), false, '넘치면 PNG를 쓰지 않는다');
  // 명시적으로 끄면 굽는다
  const forced = await T.renderSvgToPng(r.svg, out, { checkSafeZone: false });
  assert.equal(forced.width, 1080);

  const raw = T.loadTemplate('checklist');
  await assert.rejects(() => T.renderSvgToPng(raw.replace('<g data-role="note">', '<g data-role="note"><g>'), path.join(dir, 'x.png')), (e) => e.code === 'MALFORMED_XML');
  await assert.rejects(() => T.renderSvgToPng(raw.replace('</svg>', '<script>1</script></svg>'), path.join(dir, 'y.png')), (e) => e.code === 'UNSAFE_SVG_ELEMENT');
  assert.equal(fs.existsSync(path.join(dir, 'x.png')) || fs.existsSync(path.join(dir, 'y.png')), false);
});

test('따옴표 안 > 뒤 on* 속성 · 중복 뿌리 <svg> · 중복 viewBox · <?xml-stylesheet?>를 막는다', () => {
  const raw = T.loadTemplate('checklist');
  const codes = (svg) => T.errorCodes(T.validateSvgTemplate(svg));
  // 따옴표 안의 > 에서 태그를 끊으면 뒤의 onload를 못 본다 — 글자 단위 토크나이저는 끝까지 읽는다
  for (const svg of [
    raw.replace('<g data-role="note">', '<g data-role="note" data-x="a>b" onload="alert(1)">'),
    raw.replace('<g data-role="note">', `<g data-role="note" data-x='>' onclick='x()'>`),
    raw.replace('<g data-role="note">', '<g data-role="note" data-x=">" href="java&#x73;cript:alert(1)">'),
  ]) assert.ok(codes(svg).includes('UNSAFE_SVG_ELEMENT'), codes(svg).join(','));
  // 따옴표 안 > 만 있고 실행 속성이 없으면 통과
  assert.ok(T.validateSvgTemplate(raw.replace('<g data-role="note">', '<g data-role="note" data-x="a>b">')).ok);

  const twoRoots = `${raw}\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920"></svg>`;
  assert.ok(codes(twoRoots).includes('MALFORMED_XML'), codes(twoRoots).join(','));
  assert.ok(codes(`${raw}<g/>`).includes('MALFORMED_XML'), '뿌리 바깥 요소');
  assert.ok(codes(`${raw}뒤에 붙은 글`).includes('MALFORMED_XML'), '뿌리 바깥 글');
  const dupVb = raw.replace('viewBox="0 0 1080 1920"', 'viewBox="0 0 1080 1920" viewBox="0 0 10 10"');
  assert.notEqual(dupVb, raw);
  const vDup = T.validateSvgTemplate(dupVb);
  assert.ok(T.errorCodes(vDup).includes('MALFORMED_XML') && vDup.errors.join(' ').includes('viewBox'), vDup.errors.join(' / '));

  for (const pi of ['<?xml-stylesheet href="https://example.com/a.css" type="text/css"?>', '<?xml-stylesheet type="text/css" href="a.css"?>']) {
    const v = T.validateSvgTemplate(`<?xml version="1.0" encoding="UTF-8"?>\n${pi}\n${raw}`);
    assert.ok(T.errorCodes(v).includes('EXTERNAL_STYLESHEET_PI'), v.errors.join(' / '));
  }
  // 보통 XML 선언과 주석 속 글은 막지 않는다
  assert.ok(T.validateSvgTemplate(`<?xml version="1.0" encoding="UTF-8"?>\n${raw}`).ok);
  assert.ok(T.validateSvgTemplate(raw.replace('</defs>', '<!-- xml-stylesheet 설명 --></defs>')).ok);
});

test('CSS url("a(1).png")처럼 괄호 든 따옴표 주소 · 주석 속 가짜 <style> 우회를 막는다', () => {
  const raw = T.loadTemplate('checklist');
  for (const u of ['url("a(1).png")', "url('bg(2).webp')", 'url( "https://example.com/x(1).woff2" )']) {
    const v = T.validateSvgTemplate(raw.replace('</defs>', `<style>rect{fill:${u}}</style></defs>`));
    assert.ok(T.errorCodes(v).includes('EXTERNAL_FONT_OR_ASSET'), `${u}: ${v.errors.join(' / ')}`);
  }
  const attr = T.validateSvgTemplate(raw.replace('fill="url(#dots)"', `fill="url('a(1).svg#p')"`));
  assert.ok(T.errorCodes(attr).includes('EXTERNAL_FONT_OR_ASSET'), attr.errors.join(' / '));
  assert.ok(T.validateSvgTemplate(raw).ok, '내부 url(#id)는 그대로 통과');

  // 정본 SUIT 면을 주석 안 <style>에만 넣으면 서체가 심긴 것이 아니다
  const 면 = require('../tools/lib/브랜드폰트.js').면();
  const tokens = T.listTemplates().find((t) => t.id === 'checklist').tokens;
  const bare = T.renderSvgTemplate('checklist', sampleData(tokens), { embedFont: false }).svg;
  const inComment = bare.replace('</defs>', `<!-- <style>${면}</style> --></defs>`);
  const v = T.validateSvgTemplate(inComment, { requireEmbeddedFont: true });
  assert.equal(v.embeddedSuitFont, false);
  assert.ok(T.errorCodes(v).includes('FONT_NOT_EMBEDDED'), v.errors.join(' / '));
  // 주석 속 <style>의 바깥 주소는 불러오지 않으니 막지 않는다(주석 속 Adobe 흔적은 여전히 막는다)
  assert.ok(T.validateSvgTemplate(raw.replace('</defs>', '<!-- <style>a{b:url(x.png)}</style> --></defs>')).ok);
});

test('도착지 슬러그는 화면에 그려지는 <text>에서만 찾는다(<defs> · 숨김 · 주석 속 슬러그 우회 차단)', () => {
  const tokens = T.listTemplates().find((t) => t.id === 'before_after').tokens;
  const none = T.renderSvgTemplate('before_after', { ...sampleData(tokens), ctaUrl: 'synk.im' }).svg;
  for (const [label, svg] of [
    ['<defs> 속 <text>', none.replace('</defs>', `<text x="100" y="900">synk.im/brief/${SLUG}</text></defs>`)],
    ['display="none"', none.replace('</svg>', `<text x="100" y="900" display="none">synk.im/brief/${SLUG}</text></svg>`)],
    ['주석', none.replace('</svg>', `<!-- synk.im/brief/${SLUG} --></svg>`)],
    ['<title>', none.replace('</svg>', `<title>synk.im/brief/${SLUG}</title></svg>`)],
  ]) {
    const v = T.validateSvgTemplate(svg, { expectedSlug: SLUG });
    assert.ok(T.errorCodes(v).includes('DESTINATION_MISSING'), `${label}: ${v.errors.join(' / ')}`);
    assert.deepEqual(v.detectedSlugs, [], label);
  }
  // 보이는 <text>(안쪽 <tspan> 포함)에 있으면 통과
  const shown = none.replace('</svg>', `<text x="100" y="900">자료 <tspan>synk.im/brief/${SLUG}</tspan></text></svg>`);
  assert.deepEqual(T.validateSvgTemplate(shown, { expectedSlug: SLUG }).detectedSlugs, [SLUG]);
  // <defs>에 숨긴 다른 편 슬러그는 오탐하지 않고, 보이는 다른 편 슬러그는 여전히 잡는다
  const ok = T.renderSvgTemplate('before_after', sampleData(tokens)).svg.replace('</defs>', '<text x="100" y="900">synk.im/brief/other-ep</text></defs>');
  assert.ok(T.validateSvgTemplate(ok, { expectedSlug: SLUG }).ok);
});

test('metric_card: 한국어 · 영문 단위를 환산해 막대 비율을 정한다(1.2만 회 → 9,000회는 줄어든 막대)', () => {
  assert.equal(T.parseMetricNumber('1.2만 회'), 12000);
  assert.equal(T.parseMetricNumber('9,000회'), 9000);
  assert.equal(T.parseMetricNumber('3억'), 3e8);
  assert.equal(T.parseMetricNumber('1억 2천만 원'), 1.2e8);
  assert.equal(T.parseMetricNumber('5천'), 5000);
  assert.equal(T.parseMetricNumber('2.5M'), 2.5e6);
  assert.equal(T.parseMetricNumber('800k'), 8e5);
  assert.equal(T.parseMetricNumber('12K'), 12000);
  assert.equal(T.parseMetricNumber('250ms'), 0.25);
  assert.equal(T.parseMetricNumber('1.5s'), 1.5);
  assert.equal(T.parseMetricNumber('1분 30초'), 90);
  assert.equal(T.parseMetricNumber('많음'), null);
  assert.deepEqual(T.metricBarWidths('1.2만 회', '9,000회'), { beforeBarWidth: 760, afterBarWidth: 570, parsed: true });
  assert.deepEqual(T.metricBarWidths('1.2s', '300ms'), { beforeBarWidth: 760, afterBarWidth: 190, parsed: true }, 'ms는 s의 1/1000');
  assert.deepEqual(T.metricBarWidths('5천', '1.5만'), { beforeBarWidth: 253, afterBarWidth: 760, parsed: true });
  const tokens = T.listTemplates().find((t) => t.id === 'metric_card').tokens;
  const r = T.renderSvgTemplate('metric_card', { ...sampleData(tokens), metricBefore: '1.2만 회', metricAfter: '9,000회' }, { strict: true });
  const w = (k) => Number(new RegExp(`width="(\\d+)"[^>]*data-bar="${k}"`).exec(r.svg)[1]);
  assert.ok(w('after') < w('before'), `감소 막대: ${w('after')} < ${w('before')}`);
  assert.deepEqual([w('before'), w('after')], [760, 570]);
});

test('compare_table: 25자 행 제목도 x=300 구분선 안에 들어간다(최소 14px 축소 + 「…」)', async () => {
  const tokens = T.listTemplates().find((t) => t.id === 'compare_table').tokens;
  const longLabel = '가나다라마바사아자차카타파하거너더러머버서어저처커';
  assert.equal([...longLabel].length, 25);
  const mid = '응답 속도와 첫 화면 체감';
  const r = T.renderSvgTemplate('compare_table', { ...sampleData(tokens), row1Label: longLabel, row2Label: mid, row3Label: '가격' }, { strict: true });
  assert.ok(r.validation.ok, r.validation.errors.join(' / '));
  const rowText = (y) => {
    const m = new RegExp(`<text x="92" y="${y}"[^>]*font-size="([\\d.]+)"[^>]*>([^<]*)</text>`).exec(r.svg);
    return { size: Number(m[1]), text: T.decodeEntities(m[2]) };
  };
  const r1 = rowText(700);
  assert.ok(r1.size >= 14 && r1.size < 24, `줄인 크기 ${r1.size}`);
  assert.ok(r1.text.endsWith('…') && longLabel.startsWith(r1.text.slice(0, -1)), r1.text);
  assert.ok(92 + T.estimateTextWidth(r1.text, r1.size) <= 300, `어림 오른쪽 끝 ${92 + T.estimateTextWidth(r1.text, r1.size)}`);
  const r2 = rowText(870);
  assert.equal(r2.text, mid, '줄이면 들어가는 글은 자르지 않는다');
  assert.ok(92 + T.estimateTextWidth(r2.text, r2.size) <= 300);
  assert.deepEqual(rowText(1040), { size: 24, text: '가격' }, '짧은 글은 그대로');

  // 크롬 실측으로도 x=300 구분선을 넘지 않는다
  const browser = await T.launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.setContent(`<!doctype html><html><body style="margin:0">${r.svg}</body></html>`);
    const rights = await page.evaluate(async () => {
      await document.fonts.ready;
      return [700, 870, 1040].map((y) => { const b = document.querySelector(`text[x="92"][y="${y}"]`).getBBox(); return b.x + b.width; });
    });
    for (const x of rights) assert.ok(x <= 300, `실측 오른쪽 끝 ${x}`);
  } finally {
    await browser.close();
  }
});

test('renderSvgToPng: 540×960 축소 굽기도 viewBox 좌표로 재서 정상 통과하고, 넘침은 그대로 잡는다', async (t) => {
  const dir = scratch(t);
  const tokens = T.listTemplates().find((x) => x.id === 'before_after').tokens;
  const r = T.renderSvgTemplate('before_after', sampleData(tokens), { strict: true });
  const out = path.join(dir, 'small.png');
  const p = await T.renderSvgToPng(r.svg, out, { width: 540, height: 960 });
  assert.deepEqual([p.width, p.height], [540, 960]);
  assert.deepEqual(T.pngSize(fs.readFileSync(out)), { width: 540, height: 960 });
  // 축소해도 넘치는 글은 viewBox 기준(오른쪽 960 초과)으로 잡는다
  const ts = T.listTemplates().find((x) => x.id === 'three_step').tokens;
  const wide = T.renderSvgTemplate('three_step', { ...sampleData(ts), title: '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노' }, { fit: false });
  await assert.rejects(() => T.renderSvgToPng(wide.svg, path.join(dir, 'wide.png'), { width: 540, height: 960 }), (e) => {
    assert.equal(e.code, 'SAFE_ZONE_BREACH_RENDERED');
    assert.ok(e.breaches.some((b) => b.box.x + b.box.width > 960), JSON.stringify(e.breaches));
    return true;
  });
  assert.equal(fs.existsSync(path.join(dir, 'wide.png')), false);
});
