'use strict';
// 「홈페이지 제작」(유료 4, 12-04) 본체: 브랜드와 사업계획서 이어받기, 자립형 HTML, 이스케이프, 위험한 링크 차단, 빈 사실 지어내기 금지, 스스로 검증, 내보내기.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, YUHO, OTHER} = require('./fixtures/office-next3.cjs');
const {features, attached, createFeatureStore} = require('../src/office-features.cjs');
const H = require('../src/office-feature-homepage.cjs');
const C = require('../src/office-feature-common.cjs');

const FULL = {brandName: '배움터', tagline: '퇴근 뒤의 공부', summary: '직장인을 위한 강의입니다.', offerItems: ['온라인 강의', '맞춤 코칭'], hours: '평일 저녁', address: '손님이 적은 주소', contactLink: 'tel:02-000-0000', contactLabel: ''};
const gen = async o => { const r = await o.act('homepage', 'generate', {}); assert.equal(r.ok, true, JSON.stringify(r)); return r.readId; };

test('홈페이지: 유료 기능으로 등록되고 이름에 맞는 부서에만 붙는다', () => {
  assert.deepEqual([features().homepage.name, features().homepage.tier], ['홈페이지 제작', 'paid']);
  for (const name of ['개발부', '웹팀', '홈페이지 담당', '디자인부', '마케팅부']) assert.ok(attached({id: 'x001', name}).some(f => f.id === 'homepage'), name);
  for (const name of ['회계부', '기획부']) assert.ok(!attached({id: 'x001', name}).some(f => f.id === 'homepage'), name);
});

test('HTML: 한 장으로 열리고 지침을 지킨다(글자 꼴, 폭, 바깥 스크립트 없음, 바꿀 자리 주석, 두 초안이 다르다)', () => {
  const a = H.buildHomepageHtml(FULL, null, 'editorial'), b = H.buildHomepageHtml(FULL, null, 'product');
  assert.notEqual(a, b);
  for (const html of [a, b]) {
    assert.deepEqual(H.validateHomepageHtml(html), {ok: true, problems: [], charset: true, viewport: true, noScript: true, closed: true, missingFields: []});
    assert.match(html, /<meta charset="utf-8">/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.ok(!/<script|<link|<img|@import|url\(|https?:\/\//i.test(html), '바깥 주소에 기대지 않는다');
    for (const k of ['상호', '한 줄 소개', '메뉴와 상품', '영업시간', '주소', '연락 방법']) assert.ok(html.includes(`<!-- 여기를 바꾸세요: ${k} -->`), k);
    assert.match(html, /@media\(min-width:760px\)/);
    assert.match(html, /<a class="cta" href="tel:02-000-0000">전화하기<\/a>/);
    assert.ok(!html.includes('알려 주세요'));
  }
});

test('HTML: 손님 글은 모두 이스케이프되고, 주석이나 속성을 빠져나가지 못한다', () => {
  const evil = '"><script>alert(1)</script><img src=x onerror=alert(1)>--><!-- \' ` </style></title>';
  const facts = {brandName: evil, tagline: evil, summary: evil, offerItems: [evil, evil], hours: evil, address: evil, contactLink: 'https://a.example/?q=1&b=2', contactLabel: evil};
  const brand = {palette: [{role: 'background', hex: '#FFFFFF;}</style><script>'}, {role: 'accent', hex: 'javascript:1'}], fonts: {display: '";}</style><script>x', body: 'a"b'}};
  for (const v of ['editorial', 'product']) {
    const html = H.buildHomepageHtml(facts, brand, v, {copy: {headline: evil, intro: evil, action: evil}, layout: 2});
    assert.ok(!/<script|<img|onerror=alert\(1\)>/i.test(html.replace(/&lt;[\s\S]*?&gt;/g, '')));
    assert.ok(!/<script/i.test(html));
    assert.equal((html.match(/<\/style>/g) || []).length, 1);
    assert.equal((html.match(/<!--/g) || []).length, (html.match(/-->/g) || []).length);
    assert.equal(H.validateHomepageHtml(html).ok, true, JSON.stringify(H.validateHomepageHtml(html)));
    assert.ok(html.includes('href="https://a.example/?q=1&amp;b=2"'));
  }
  // 손님 글이 빈자리 표시를 흉내 내도 세지 않는다
  assert.deepEqual(H.validateHomepageHtml(H.buildHomepageHtml({...FULL, summary: '<span data-missing="address">'}, null, 'editorial')).missingFields, []);
});

test('연락 링크: https, 메일, 전화만 받고 나머지 꼴은 모두 막는다', async t => {
  assert.equal(H.safeContact('tel:+82-2-000-0000'), 'tel:+82-2-000-0000');
  assert.equal(H.safeContact('MAILTO:a@b.co'), 'mailto:a@b.co');
  assert.equal(H.safeContact('https://booking.example.com/a'), 'https://booking.example.com/a');
  const bad = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///c:/x', 'http://a.example', 'https://u:p@a.example', 'https://localhost', '//a.example',
    'mailto:a@b.co?bcc=c@d.co', 'tel:javascript', 'https://a.example/"><script>', 'tel:02"onclick="x', null, 3];
  const o = fixture(t);
  for (const link of bad) {
    assert.equal(H.safeContact(link), null, String(link));
    const html = H.buildHomepageHtml({...FULL, contactLink: link}, null, 'editorial');
    assert.ok(!/href=/.test(html), String(link));
    assert.deepEqual(H.validateHomepageHtml(html).missingFields, ['contactLink']);
    assert.equal((await o.act('homepage', 'facts-save', {contactLink: link})).ok, false, String(link));
  }
});

test('빈 사실: 주소, 시간, 연락처, 상품을 지어내지 않고 자리표시로 남긴다', () => {
  const html = H.buildHomepageHtml({}, null, 'product');
  for (const w of ['상호를', '한 줄 소개를', '하는 일을', '메뉴나 상품을', '영업시간을', '주소를', '연락 방법을']) assert.ok(html.includes(`「(${w} 알려 주세요)」`), w);
  const v = H.validateHomepageHtml(html);
  assert.equal(v.ok, true);
  assert.deepEqual(v.missingFields.sort(), ['address', 'brandName', 'contactLink', 'hours', 'offerItems', 'summary', 'tagline']);
  const visible = html.replace(/<style>[\s\S]*<\/style>/, '').replace(/<[^>]+>/g, ' ');
  assert.ok(!/\d{2,4}-\d{3,4}|\d+\s*원|@|후기|별점/.test(visible), '전화번호, 값, 메일, 후기가 없다');
});

test('스스로 검증: 빠진 글자 꼴, 스크립트, 안 닫힌 태그, 이벤트 속성, 위험한 주소를 잡는다', () => {
  const good = H.buildHomepageHtml(FULL, null, 'editorial');
  const has = (html, p) => { const v = H.validateHomepageHtml(html); assert.equal(v.ok, false, p); assert.ok(v.problems.includes(p), p + ' ' + v.problems); };
  has(good.replace('<meta charset="utf-8">', ''), 'charset');
  has(good.replace(/<meta name="viewport"[^>]*>/, ''), 'viewport');
  has(good.replace('</main>', '<script src="https://cdn.example/x.js"></script></main>'), 'script');
  has(good.replace('</section>', ''), 'unclosed');
  has(good.slice(0, -20), 'unclosed');
  has(good.replace('<main>', '<main onclick="x()">'), 'handler');
  has(good.replace('href="tel:02-000-0000"', 'href="javascript:alert(1)"'), 'link');
  has(good.replace('<main>', '<main><iframe></iframe>'), 'external');
  has(good.replace('<style>', '<style>@import "https://cdn.example/x.css";'), 'external');
  has('', 'charset');
});

test('이어받기: 확정한 브랜드의 색과 글꼴, 사업계획서의 상품이 초안에 들어가고, 쓰지 않기로 하면 빠진다', async t => {
  const o = fixture(t); o.plan();
  const r = await o.act('branding', 'generate', {});
  await o.act('branding', 'select', {readId: r.readId, optionId: 'a'});
  await o.act('branding', 'customize', {name: '배움터', slogan: '퇴근 뒤의 공부', palette: ['#FAFAFA', '#101010', '#0A5C4F', '#666666']});
  await gen(o);
  let s = await o.snap('homepage');
  assert.deepEqual([s.ok, s.effective.brandName, s.effective.tagline, s.useBrandGuide], [true, '배움터', '퇴근 뒤의 공부', true]);
  assert.deepEqual(s.effective.offerItems, ['온라인 강의']);
  assert.deepEqual(s.missing.map(m => m.key), ['hours', 'address', 'contactLink'], '사업계획서에 없는 사실은 비어 있다');
  for (const x of s.read.options) { assert.ok(x.html.includes('--accent:#0A5C4F') && x.html.includes('"MaruBuri"') && x.html.includes('퇴근 뒤의 공부') && x.html.includes('<li>온라인 강의</li>')); assert.equal(x.ok, true); }
  // 다른 부서의 방도 같은 브랜드를 이어받는다
  assert.equal((await o.snap('homepage', 'dev001')).brand.name, '배움터');
  await o.act('homepage', 'facts-save', {useBrandGuide: false, brandName: '새 상호'});
  s = await o.snap('homepage');
  assert.equal(s.brand, null);
  assert.ok(!s.read.options[0].html.includes('#0A5C4F') && s.read.options[0].html.includes('새 상호'));
  // 읽히지 않는 브랜드 색이면 글자색을 바꾼다
  const html = H.buildHomepageHtml(FULL, {palette: [{role: 'background', hex: '#FFFFFF'}, {role: 'text', hex: '#FFFFFE'}, {role: 'accent', hex: '#FFFF00'}, {role: 'support', hex: '#EEEEEE'}]}, 'editorial');
  const color = k => new RegExp(`--${k}:(#[0-9A-F]{6})`).exec(html)[1];
  for (const [ink, on] of [['ink', 'bg'], ['sub', 'bg'], ['accent-ink', 'bg'], ['on-accent', 'accent']]) assert.ok(C.contrast(color(ink), color(on)) >= 4.5, ink);
});

test('동작: 사실 저장, 고르기, 문구 다듬기가 남고, 다시 만들면 짜임만 바뀌고 다듬은 문구는 이어진다', async t => {
  const o = fixture(t);
  for (const bad of [{}, {offerItems: Array(7).fill('x')}, {offerItems: ['x'.repeat(121)]}, {brandName: 'a\nb'}, {useBrandGuide: 'yes'}, {folder: 'C:\\x'}, {hours: 3}]) assert.equal((await o.act('homepage', 'facts-save', bad)).code, 'VALUE', JSON.stringify(bad));
  assert.equal((await o.act('homepage', 'facts-save', {...FULL, offerItems: ['하나', ' ', '둘']})).ok, true);
  const readId = await gen(o);
  assert.equal((await o.act('homepage', 'select', {readId, optionId: 'b'})).ok, true);
  assert.equal((await o.act('homepage', 'refine', {readId, optionId: 'b', headline: '새 제목', action: '상담 신청'})).ok, true);
  for (const bad of [{readId, optionId: 'b'}, {readId, optionId: 'z', headline: 'x'}, {readId: 'x', optionId: 'a', headline: 'x'}, {readId, optionId: 'a', headline: 'x'.repeat(121)}]) assert.equal((await o.act('homepage', 'refine', bad)).code, 'VALUE');
  let s = await o.snap('homepage');
  assert.deepEqual([s.selected, s.facts.offerItems], ['b', ['하나', '둘']]);
  assert.ok(s.read.options[1].html.includes('<h1>새 제목</h1>') && s.read.options[1].html.includes('>상담 신청</a>'));
  assert.ok(!s.read.options[0].html.includes('새 제목'));
  const before = s.read.options[1].html;
  await gen(o);
  s = await o.snap('homepage');
  assert.equal(s.selected, 'b');
  assert.ok(s.read.options[1].html.includes('<h1>새 제목</h1>'));
  assert.notEqual(s.read.options[1].html, before, '짜임이 바뀐다');
  for (let i = 0; i < 9; i += 1) await gen(o);
  assert.equal(fs.readdirSync(path.join(o.dir('homepage'), 'reads')).length, 8, '이력은 8개까지다');
  assert.ok(!o.files().some(n => n.endsWith('.tmp') || n.endsWith('.html')));
});

test('내보내기: 고른 초안을 index.html로 저장하고 미리보기와 같으며, 계정이 바뀌면 쓰지 않는다', async t => {
  let target, during = () => {};
  const asked = [];
  const o = fixture(t, {saveFile: async opt => { asked.push(opt); during(); return target; }});
  assert.equal((await o.act('homepage', 'export-html', {})).code, 'NOT_SELECTED');
  await o.act('homepage', 'facts-save', {brandName: '배움터'});
  const readId = await gen(o);
  await o.act('homepage', 'select', {readId, optionId: 'b'});
  target = path.join(o.userData, 'index.html');
  const r = await o.act('homepage', 'export-html', {});
  assert.deepEqual([r.ok, r.name, r.missingFields.includes('address'), Object.keys(r).sort().join()], [true, 'index.html', true, 'missingFields,name,ok']);
  assert.equal(asked[0].defaultName, 'index.html');
  assert.equal(fs.readFileSync(target, 'utf8'), (await o.snap('homepage')).read.options[1].html);
  assert.equal((await o.act('homepage', 'export-html', {path: 'C:\\x'})).code, 'VALUE');
  target = path.join(o.userData, 'late.html'); during = () => o.as(OTHER);
  assert.equal((await o.act('homepage', 'export-html', {})).code, 'AUTH_CHANGED');
  assert.equal(fs.existsSync(target), false);
  assert.equal((await o.act('homepage', 'generate', {})).code, 'NOT_ALLOWED');
  assert.equal((await o.snap('homepage', 'mkt001', OTHER)).read, null, '다른 회원은 앞 회원의 초안을 보지 못한다');
  o.as(YUHO);
  const noDialog = fixture(t);
  await gen(noDialog);
  assert.equal((await noDialog.act('homepage', 'export-html', {})).code, 'NOT_AVAILABLE');
});

/* ── GPT 6.2 1차 검수 지적(12-04) ── */
test('고른 이전 이력: 화면과 저장한 파일이 같은 초안이다(구형 저장본 포함)', async t => {
  let target;
  const o = fixture(t, {saveFile: async () => target});
  await o.act('homepage', 'facts-save', {brandName: '배움터'});
  const first = await gen(o);
  await o.act('homepage', 'refine', {readId: first, optionId: 'b', headline: '첫 이력의 나안'});
  const second = await gen(o);
  assert.notEqual(first, second);
  await o.act('homepage', 'refine', {readId: second, optionId: 'b', headline: '둘째 이력의 나안'});
  assert.equal((await o.act('homepage', 'select', {readId: first, optionId: 'b'})).ok, true);
  const s = await o.snap('homepage');
  assert.deepEqual([s.read.id, s.selected], [first, 'b']);
  target = path.join(o.userData, 'index.html');
  assert.equal((await o.act('homepage', 'export-html', {})).ok, true);
  const saved = fs.readFileSync(target, 'utf8');
  assert.equal(saved, s.read.options[1].html);
  assert.ok(saved.includes('<h1>첫 이력의 나안</h1>'));
  // 고른 초안 번호가 없으면 커밋된 최신이다. 그 칸도 없으면 폴더에 남은 파일을 초안으로 세우지 않는다
  const file = path.join(o.dir('homepage'), 'list.json'), v = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({...v, selected: null, latestReadId: first}));
  assert.deepEqual([(await o.snap('homepage')).read.id, (await o.snap('homepage')).selected], [first, 'a']);
  const {latestReadId: _drop, ...old} = v;
  fs.writeFileSync(file, JSON.stringify({...old, selected: null}));
  assert.deepEqual([(await o.snap('homepage')).broken, (await o.snap('homepage')).read], [false, null]);
});

test('다시 만들다 list.json을 쓰는 순간 계정이 바뀌어도 고른 초안이 그대로다', async t => {
  let flip = false;
  const o = fixture(t, {io: {...fs.promises, open: async (...a) => { const h = await fs.promises.open(...a); if (flip && path.basename(a[0]).startsWith('.list.json')) o.as(OTHER); return h; }}});
  await gen(o);
  const readId = await gen(o);
  await o.act('homepage', 'select', {readId, optionId: 'b'});
  const before = await o.snap('homepage');
  flip = true;
  assert.equal((await o.act('homepage', 'generate', {})).code, 'AUTH_CHANGED');
  flip = false; o.as(YUHO);
  assert.equal(fs.readdirSync(path.join(o.dir('homepage'), 'reads')).length, 3, '새 이력 파일만 남은 상태다');
  const s = await o.snap('homepage');
  assert.deepEqual([s.read.id, s.selected, s.read.options[1].html], [readId, 'b', before.read.options[1].html]);
  // 다음 생성은 고아 이력보다 뒤 번호로 선다
  const next = await gen(o);
  assert.ok(next > fs.readdirSync(path.join(o.dir('homepage'), 'reads')).sort().at(-2));
  assert.deepEqual([(await o.snap('homepage')).read.id, (await o.snap('homepage')).selected], [next, 'b']);
});

test('이력 정리: 파일을 살피는 사이 계정이 바뀌면 지우지 않고 멈추며, 고른 이력은 지우지 않는다', async t => {
  const o = fixture(t), dir = o.dir('homepage');
  const ids = [];
  for (let i = 0; i < 4; i += 1) ids.push(await gen(o));
  const record = id => ({...JSON.parse(fs.readFileSync(path.join(dir, 'reads', ids[0] + '.json'), 'utf8')), id});
  for (const way of ['save', 'trim']) {
    let live = true, removed = 0;
    const io = {...fs.promises, lstat: async p => { if (p.endsWith('.json')) live = false; return fs.promises.lstat(p); }, rm: async () => { removed += 1; }, unlink: async () => { removed += 1; }};
    const run = way === 'trim' ? C.trimReads(dir, io, 2, () => live) : C.saveRead(o.store, dir, io, record(ids[3]), 2, () => live);
    await assert.rejects(run, {code: 'AUTH_CHANGED'}, way);
    assert.equal(removed, 0, way);
  }
  await C.trimReads(dir, fs.promises, 2, () => true, [ids[0]]);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'reads')).sort(), [ids[0] + '.json', ids[3] + '.json'], '고른 이력과 가장 새 이력, 모두 두 개');
});

test('내보내기: 정션이나 링크 안, 저장 창 뒤에 정션으로 바뀐 폴더에는 쓰지 않는다', async t => {
  const o = fixture(t), kind = process.platform === 'win32' ? 'junction' : 'dir';
  const out = path.join(o.userData, 'outside'), spec = {defaultName: 'index.html', filters: [], data: '<p>'};
  fs.mkdirSync(path.join(out, 'sub'), {recursive: true});
  const link = path.join(o.userData, 'link');
  fs.symlinkSync(out, link, kind);
  for (const target of [path.join(link, 'index.html'), path.join(link, 'sub', 'index.html'), path.join(o.userData, 'none', 'index.html')])
    await assert.rejects(C.exportText({saveFile: async () => target}, spec), {code: 'UNSAFE_PATH'}, target);
  // 임시 파일을 쓴 뒤(두 번째 이후 확인)에 윗폴더가 바뀌는 경우까지 차례로
  for (const at of [2, 3]) {
    const dir = path.join(o.userData, 'real' + at);
    fs.mkdirSync(dir);
    let n = 0;
    const current = () => { n += 1; if (n === at) { fs.renameSync(dir, dir + '-moved'); fs.symlinkSync(out, dir, kind); } return true; };
    await assert.rejects(C.exportText({saveFile: async () => path.join(dir, 'index.html'), current}, spec), {code: 'UNSAFE_PATH'}, String(at));
    assert.ok(n >= at);
    assert.ok(!fs.existsSync(path.join(dir + '-moved', 'index.html')));
  }
  assert.deepEqual(fs.readdirSync(out), ['sub']);
  assert.deepEqual(fs.readdirSync(path.join(out, 'sub')), []);
  const good = path.join(o.userData, 'index.html');
  assert.deepEqual(await C.exportText({saveFile: async () => good}, spec), {ok: true, name: 'index.html'});
  assert.equal(fs.readFileSync(good, 'utf8'), '<p>');
});

test('연락 링크: 숫자가 모자란 전화와 주소 없는 링크를 막는다', async t => {
  const o = fixture(t);
  for (const ok of ['tel:1588-1234', 'tel:02-123-4567', 'tel:+82-10-1234-5678', 'tel:01012345678', 'tel:+82 (10) 1234-5678', 'https://a.example.com:8443/x', 'mailto:a@b.co']) { assert.ok(H.safeContact(ok), ok); assert.equal((await o.act('homepage', 'facts-save', {contactLink: ok})).ok, true, ok); }
  for (const bad of ['tel:1--', 'tel:--', 'tel:12', 'tel:02--123', 'tel:02..123', 'tel:02()123', 'tel:02(123', 'tel:02)123(', 'tel:123-', 'tel:1234567890123456', 'https://', 'https://.', 'https://a..b', 'https://a.example.', 'https://1.2.3.4', 'https://-a.example', 'mailto:a@b', 'mailto:a@b.c']) {
    assert.equal(H.safeContact(bad), null, bad);
    assert.equal((await o.act('homepage', 'facts-save', {contactLink: bad})).code, 'CONTACT', bad);
  }
});

test('글자색: 어떤 바탕이어도 보정한 글자색은 4.5 이상이다', () => {
  const html = H.buildHomepageHtml(FULL, {palette: ['#777777', '#787878', '#777777', '#797979'].map((hex, i) => ({role: ['background', 'text', 'accent', 'support'][i], hex}))}, 'editorial');
  const color = k => new RegExp(`--${k}:(#[0-9A-F]{6})`).exec(html)[1];
  for (const k of ['ink', 'sub', 'on-accent', 'accent-ink']) { assert.equal(color(k), '#000000', k); assert.ok(C.contrast('#777777', color(k)) >= 4.5, k); }
});

test('결합 이모지는 지키고 방향 제어와 제로폭 공백은 막는다', () => {
  assert.equal(C.lineOk('개발자 👩‍💻', 60), true);
  assert.equal(C.textOk('서명 👩‍💻\n안녕', 200), true);
  assert.equal(C.cleanLine('개발자 👩‍💻 안내', 60), '개발자 👩‍💻 안내');
  for (const c of ['\u200b', '\u200e', '\u200f', '\u202e', '\u2066', '\ufeff', '\u0000', '\u0085']) { assert.equal(C.lineOk('a' + c + 'b', 60), false); assert.equal(C.textOk('a' + c + 'b', 60), false); }
  assert.equal(H.safeContact('https://a.example/\u200dx'), null);
});

/* ── GPT 6.2 2차 검수 지적(12-04) ── */
test('이력 정리: 실제 파일은 기다림 없이 지우고, 지우기 직전 계정이 바뀌면 하나도 지우지 않는다', async t => {
  const o = fixture(t), dir = o.dir('homepage'), ids = [];
  for (let i = 0; i < 4; i += 1) ids.push(await gen(o));
  let asked = 0, removed = 0;
  const io = {...fs.promises, unlinkSync: () => { removed += 1; }};
  await assert.rejects(C.trimReads(dir, io, 2, () => { asked += 1; return asked < 2; }), {code: 'AUTH_CHANGED'});
  assert.deepEqual([asked, removed], [2, 0], '살핀 뒤 지우기 바로 앞에서 다시 본다');
  const rm = fs.promises.rm, unlink = fs.promises.unlink;
  let slow = 0;
  fs.promises.rm = async () => { slow += 1; }; fs.promises.unlink = async () => { slow += 1; };
  try { await C.trimReads(dir, fs.promises, 2, () => true); } finally { fs.promises.rm = rm; fs.promises.unlink = unlink; }
  assert.equal(slow, 0, '비동기 지우기를 쓰지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'reads')).sort(), [ids[2] + '.json', ids[3] + '.json']);
});

/* name 파일을 쓰려고 여는 순간 계정을 바꾸는 저장소 */
const flipping = (t, opt = {}) => {
  let at = '';
  const o = fixture(t, {...opt, io: {...fs.promises, open: async (...a) => { const h = await fs.promises.open(...a); if (at && path.basename(a[0]).startsWith(at)) o.as(OTHER); return h; }}});
  return Object.assign(o, {flip: v => { at = v; }});
};
test('첫 생성: list.json을 쓰기 전에 계정이 바뀌면 남은 이력 파일을 초안으로 세우지 않는다', async t => {
  const o = flipping(t);
  o.flip('.list.json');
  assert.equal((await o.act('homepage', 'generate', {})).code, 'AUTH_CHANGED');
  o.flip(''); o.as(YUHO);
  assert.equal(fs.readdirSync(path.join(o.dir('homepage'), 'reads')).length, 1);
  const s = await o.snap('homepage');
  assert.deepEqual([s.ok, s.read, s.selected, s.lastGeneratedAt], [true, null, null, null]);
  assert.equal((await o.act('homepage', 'export-html', {})).code, 'NOT_SELECTED');
});

test('list.json을 남긴 뒤에는 계정이 바뀌어도 응답과 저장 상태가 모두 성공이다', async t => {
  let after = true;
  const o = fixture(t, {io: {...fs.promises, renameSync: (a, b) => { fs.renameSync(a, b); if (after && path.basename(b) === 'list.json') o.as(OTHER); }}});
  const r = await o.act('homepage', 'generate', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  o.as(YUHO);
  let s = await o.snap('homepage');
  assert.deepEqual([s.read.id, s.selected, s.lastGeneratedAt], [r.readId, 'a', s.read.at]);
  assert.equal((await o.act('homepage', 'select', {readId: r.readId, optionId: 'b'})).ok, true);
  after = false; o.as(YUHO);
  s = await o.snap('homepage');
  assert.deepEqual([s.selected, s.lastGeneratedAt], ['b', s.read.at]);
  assert.equal(fs.existsSync(path.join(o.dir('homepage'), 'state.json')), false);
  // 정리하려는 때 계정이 바뀌면 지우지 않고, 이미 남은 생성은 성공이다
  let arm = false;
  const p = fixture(t, {io: {...fs.promises, lstat: async f => { if (arm && f.endsWith('.json')) p.as(OTHER); return fs.promises.lstat(f); }}});
  for (let i = 0; i < 8; i += 1) await gen(p);
  const before = fs.readdirSync(path.join(p.dir('homepage'), 'reads'));
  const real = C.trimReads;
  C.trimReads = async (...a) => { arm = true; return real(...a); };
  try { assert.equal((await p.act('homepage', 'generate', {})).ok, true); } finally { C.trimReads = real; }
  for (const n of before) assert.ok(fs.existsSync(path.join(p.dir('homepage'), 'reads', n)), n);
});

test('내보내기: 검사와 열기 사이에 폴더가 바뀌면 본문을 한 글자도 쓰지 않는다', async t => {
  const o = fixture(t), kind = process.platform === 'win32' ? 'junction' : 'dir', open = fs.openSync;
  t.after(() => { fs.openSync = open; });
  for (const back of [false, true]) {
    const dir = path.join(o.userData, 'pick' + back), out = path.join(o.userData, 'out' + back);
    fs.mkdirSync(dir); fs.mkdirSync(out);
    fs.openSync = (...a) => {
      fs.openSync = open;
      fs.renameSync(dir, dir + '-moved'); fs.symlinkSync(out, dir, kind);
      const fd = open(...a);
      if (back) { (process.platform === 'win32' ? fs.rmdirSync : fs.unlinkSync)(dir); fs.renameSync(dir + '-moved', dir); }
      return fd;
    };
    await assert.rejects(C.exportText({saveFile: async () => path.join(dir, 'index.html')}, {defaultName: 'index.html', filters: [], data: '비밀 본문'}), {code: 'UNSAFE_PATH'}, String(back));
    for (const n of fs.readdirSync(out)) assert.equal(fs.statSync(path.join(out, n)).size, 0, n);
    assert.equal(fs.existsSync(path.join(out, 'index.html')), false);
  }
  // 이름이 여럿인 파일(하드 링크)은 덮지 않는다
  const one = path.join(o.userData, 'one.html');
  fs.writeFileSync(one, '원본'); fs.linkSync(one, path.join(o.userData, 'two.html'));
  await assert.rejects(C.exportText({saveFile: async () => one}, {defaultName: 'index.html', filters: [], data: 'x'}), {code: 'UNSAFE_PATH'});
  assert.equal(fs.readFileSync(one, 'utf8'), '원본');
  assert.ok(!fs.readdirSync(o.userData).some(n => n.endsWith('.tmp')));
});

test('옛 저장본: 잘못된 연락처 하나만 비우고 상호, 상품, 고른 초안을 지킨다', async t => {
  const o = fixture(t);
  await o.act('homepage', 'facts-save', {...FULL});
  const readId = await gen(o);
  await o.act('homepage', 'select', {readId, optionId: 'b'});
  const file = path.join(o.dir('homepage'), 'list.json'), v = JSON.parse(fs.readFileSync(file, 'utf8'));
  v.facts.contactLink = 'tel:1--'; delete v.lastGeneratedAt;
  fs.writeFileSync(file, JSON.stringify(v));
  const look = async () => { const s = await o.snap('homepage'); return [s.broken, s.facts.contactLink, s.facts.brandName, s.facts.offerItems, s.facts.hours, s.selected, s.read?.id]; };
  assert.deepEqual(await look(), [false, '', '배움터', ['온라인 강의', '맞춤 코칭'], '평일 저녁', 'b', readId]);
  assert.equal((await o.act('homepage', 'facts-save', {contactLink: 'tel:1--'})).code, 'CONTACT');
  assert.equal((await o.act('homepage', 'facts-save', {contactLink: 'tel:02-000-0000'})).ok, true);
  assert.deepEqual(await look(), [false, 'tel:02-000-0000', '배움터', ['온라인 강의', '맞춤 코칭'], '평일 저녁', 'b', readId]);
});

/* ── GPT 6.2 3차 검수 지적(12-04) ── */
test('홈페이지: 읽을 수 없는 state.json이 있어도 화면이 열리고, list.json을 남긴 뒤에는 더 쓰지 않는다', async t => {
  const o = fixture(t, {io: {...fs.promises, stat: async f => { if (path.basename(f) === 'state.json') throw Object.assign(new Error('x'), {code: 'EACCES'}); return fs.promises.stat(f); }}}); o.plan();
  const readId = (await o.act('homepage', 'generate', {})).readId, file = path.join(o.dir('homepage'), 'state.json');
  for (const put of [() => fs.mkdirSync(file), () => { fs.rmdirSync(file); fs.writeFileSync(file, '{깨짐'); }]) {
    put();
    const s = await o.snap('homepage');
    assert.deepEqual([s.ok, s.read.id, s.lastGeneratedAt], [true, readId, s.read.at]);
  }
  // 실제 저장소: 저장(이름 바꾸기)한 순간부터 답이 올 때까지 이벤트 루프를 한 번도 넘기지 않는다
  const opened = [], open = fs.promises.open, rm = fs.promises.rm;
  t.after(() => { fs.promises.open = open; fs.promises.rm = rm; });
  const p = fixture(t); p.plan();
  for (let i = 0; i < 8; i += 1) await p.act('homepage', 'generate', {});
  let tick = 0, slow = 0;
  fs.promises.open = async (...a) => { opened.push(path.basename(a[0])); return open(...a); };
  fs.promises.rm = async (...a) => { slow += 1; return rm(...a); };
  const real = C.trimReadsSync;
  let trimmed = 0;
  C.trimReadsSync = (...a) => { trimmed += 1; setImmediate(() => { tick += 1; }); return real(...a); };
  try { const r = await p.act('homepage', 'generate', {}); assert.deepEqual([r.ok, tick, trimmed], [true, 0, 1]); }
  finally { C.trimReadsSync = real; fs.promises.open = open; fs.promises.rm = rm; }
  assert.equal(slow, 0, '저장한 뒤 임시 파일을 치우려고 기다리지 않는다');
  assert.match(opened.at(-1), /^\.list\.json\./);
  assert.equal(opened.length, 2, '이력과 list.json뿐이다');
  assert.equal(fs.readdirSync(path.join(p.dir('homepage'), 'reads')).length, 8);
});

test('내보내기: 본문을 쓰는 사이 다른 앱이 만들거나 고친 파일을 덮지 않는다', async t => {
  const o = fixture(t), sync = fs.fsyncSync, link = fs.linkSync, spec = {defaultName: 'index.html', filters: [], data: '새 본문'};
  t.after(() => { fs.fsyncSync = sync; fs.linkSync = link; });
  const run = (target, during) => { fs.fsyncSync = fd => { fs.fsyncSync = sync; sync(fd); during?.(); }; return C.exportText({saveFile: async () => target}, spec); };
  const clean = () => assert.ok(!fs.readdirSync(o.userData).some(n => n.endsWith('.tmp')));
  // 비어 있던 자리에 새로 생긴 파일
  const a = path.join(o.userData, 'index.html');
  await assert.rejects(run(a, () => fs.writeFileSync(a, '다른 앱')), {code: 'UNSAFE_PATH'});
  assert.equal(fs.readFileSync(a, 'utf8'), '다른 앱'); clean();
  // 마지막 확인과 넣기 사이에 생긴 파일
  const b = path.join(o.userData, 'b.html');
  fs.linkSync = (...x) => { fs.linkSync = link; fs.writeFileSync(b, '끼어든 앱'); return link(...x); };
  await assert.rejects(run(b), {code: 'UNSAFE_PATH'});
  assert.equal(fs.readFileSync(b, 'utf8'), '끼어든 앱'); clean();
  // 덮어쓰기를 허락받은 파일이 그사이 바뀌거나 사라지거나 다른 파일이 되면 멈춘다
  const c = path.join(o.userData, 'c.html');
  for (const [change, left] of [[() => fs.writeFileSync(c, '고친 글이 더 길다'), '고친 글이 더 길다'], [() => fs.unlinkSync(c), null], [() => { fs.renameSync(c, c + '.old'); fs.writeFileSync(c, '원본'); }, '원본']]) {
    fs.writeFileSync(c, '원본');
    await assert.rejects(run(c, change), {code: 'UNSAFE_PATH'});
    assert.equal(fs.existsSync(c) ? fs.readFileSync(c, 'utf8') : null, left); clean();
  }
  // 그대로면 덮고, 하드링크가 없는 저장소에서도 저장한다
  assert.equal((await run(c)).ok, true);
  assert.equal(fs.readFileSync(c, 'utf8'), '새 본문');
  for (const code of ['EPERM', 'EISDIR', 'ENOTSUP']) {
    const d = path.join(o.userData, code + '.html');
    fs.linkSync = () => { throw Object.assign(new Error('x'), {code}); };
    assert.equal((await run(d)).ok, true, code);
    assert.equal(fs.readFileSync(d, 'utf8'), '새 본문');
    const e = path.join(o.userData, code + '2.html');
    fs.linkSync = () => { fs.writeFileSync(e, '끼어든 앱'); throw Object.assign(new Error('x'), {code}); };
    await assert.rejects(run(e), {code: 'UNSAFE_PATH'});
    assert.equal(fs.readFileSync(e, 'utf8'), '끼어든 앱');
  }
  fs.linkSync = link;
  const n = path.join(o.userData, 'n.html');
  assert.equal((await run(n)).ok, true);
  assert.equal(fs.statSync(n).nlink, 1, '임시 이름이 남지 않는다'); clean();
});

/* ── GPT 6.2 4차 검수 지적(12-04) ── */
test('이력 읽기: 디스크 오류를 「없음」으로 보지 않아 고른 초안이 첫째로 바뀌지 않는다', async t => {
  const o = fixture(t);
  await o.act('homepage', 'facts-save', FULL);
  const readId = await gen(o);
  assert.equal((await o.act('homepage', 'select', {readId, optionId: 'b'})).ok, true);
  const ctx = io => ({store: createFeatureStore(o.userData, io), io, member: YUHO.synk_user_id, dept: {id: 'mkt001'}});
  for (const name of ['lstat', 'stat', 'readFile']) for (const code of ['EIO', 'EACCES', 'EBUSY']) {
    let left = 1;
    const io = {...fs.promises, [name]: async (file, ...a) => { if (left && String(file).endsWith(readId + '.json')) { left -= 1; throw Object.assign(new Error(code), {code}); } return fs.promises[name](file, ...a); }};
    await assert.rejects(H.snapshot(ctx(io)), {code: 'STORAGE'}, name + code);
    assert.equal(left, 0);
    const s = await H.snapshot(ctx(io));
    assert.deepEqual([s.selected, s.read.id], ['b', readId], '다음 읽기는 고른 초안이다');
  }
  // 진짜 없거나 깨진 파일은 없음이다
  const file = path.join(o.dir('homepage'), 'reads', readId + '.json');
  fs.writeFileSync(file, '{');
  assert.equal((await H.snapshot(ctx(fs.promises))).read, null);
  fs.rmSync(file);
  assert.equal((await H.snapshot(ctx(fs.promises))).read, null);
});
