// 관용구 말 쪽 88개와 목록 쪽(장 261212-MARKETING-idiom-pages-search-door)의 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = path.join(ROOT, 'tools', 'build-idiom-pages.js');
const { loadEntries, render, LIST_ROUTE, GAME, ATTRIBUTION } = require(TOOL);
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const DATA = require(path.join(ROOT, 'experiences', 'idiom-daily', 'data.json'));
const GLOSS_FILE = path.join(ROOT, 'docs', '마케팅', 'LAB_퀴즈은행', '영문풀이.json');

const fileOf = (route) => path.join(PUBLIC, route.replace(/^\//, ''), 'index.html');
const read = (route) => fs.readFileSync(fileOf(route), 'utf8').replace(/\r\n/g, '\n'); // 작업본이 CRLF로 받아도 같은 판정
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// 스크립트와 스타일과 head를 뺀, 자바스크립트 없이 읽히는 글
const bodyText = (html) => decode(html.replace(/<head>[\s\S]*?<\/head>/, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const hrefs = (html) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => decode(m[1]));
const graphOf = (html) => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  return JSON.parse(blocks[0][1])['@graph'];
};

const entries = loadEntries();
const routes = [LIST_ROUTE, ...entries.map((e) => e.route)];
const byId = new Map(DATA.items.map((x) => [x.id, x]));

test('말 쪽이 88개이고 slug가 겹치지 않으며 소문자와 붙임표뿐, 경로는 80자 이하', () => {
  assert.equal(entries.length, 88);
  assert.equal(entries.length, DATA.items.length);
  assert.equal(new Set(entries.map((e) => e.slug)).size, 88);
  for (const e of entries) {
    assert.match(e.slug, /^[a-z]+(?:-[a-z]+)*$/, e.id);
    assert.equal(e.slug, e.roman.replace(/ /g, '-'), e.id);
    assert.ok(e.route.length <= 80, e.route);
    assert.ok(fs.existsSync(fileOf(e.route)), e.route);
  }
  // 자료에 없는 쪽이 폴더에 남아 있지 않다
  const dirs = fs.readdirSync(path.join(PUBLIC, 'en/korean/idioms/w'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.deepEqual(dirs, entries.map((e) => e.slug).sort());
});

test('쪽마다 표제, 로마자, 영어 뜻, 글자 그대로, 예문 둘, 사전 뜻과 주소, 이용 조건이 HTML 글로 있다', () => {
  for (const e of entries) {
    const html = read(e.route), text = bodyText(html), src = byId.get(e.id);
    for (const [name, want] of [['표제', src.idiom], ['로마자', e.roman], ['영어 뜻', e.meaning], ['글자 그대로', e.literal],
      ['예문', src.example.ko.replace(/[[\]]/g, '')], ['예문 영어', e.exampleEn], ['따라 말할 토막', src.example.say],
      ['사전 표제', src.dict.headword], ['사전 뜻', src.dict.sense]]) {
      assert.ok(text.includes(want), `${e.id}: ${name} 「${want}」가 글에 없음`);
    }
    assert.ok(!/[[\]]/.test(html.match(/<p class="idiom-ex" lang="ko">([^<]*)<\/p>/)[1]), `${e.id}: 예문의 대괄호가 남음`);
    // 출처 링크 곁의 이용 조건은 링크 둘에 걸쳐 있어 태그를 지운 글로 본다
    const src2 = decode(html.match(/<p class="idiom-src">[\s\S]*?<\/p>/)[0].replace(/<[^>]+>/g, ''));
    assert.ok(src2.includes(ATTRIBUTION), `${e.id}: 이용 조건 「${ATTRIBUTION}」`);
    assert.ok(hrefs(html).includes(src.dict.url), `${e.id}: 사전 주소 링크`);
    assert.ok(hrefs(html).includes('https://creativecommons.org/licenses/by-sa/2.0/kr/'), `${e.id}: 이용 조건 링크`);
  }
});

test('html lang은 en, 한글 표제와 한국어 예문과 사전 뜻에 lang="ko"', () => {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  for (const e of entries) {
    const html = read(e.route), src = byId.get(e.id);
    assert.ok(html.startsWith('<!doctype html>\n<html lang="en">'), e.id);
    assert.ok(html.includes(`<h1 id="idiom-t"><span class="l2" lang="ko">${esc(src.idiom)}</span></h1>`), `${e.id}: 표제 lang`);
    assert.ok(html.includes(`<p class="idiom-ex" lang="ko">${esc(src.example.ko.replace(/[[\]]/g, ''))}</p>`), `${e.id}: 예문 lang`);
    assert.ok(html.includes(`<p class="idiom-dict" lang="ko">${esc(src.dict.sense)}</p>`), `${e.id}: 사전 뜻 lang`);
  }
  assert.ok(read(LIST_ROUTE).startsWith('<!doctype html>\n<html lang="en">'));
});

test('title과 description이 쪽끼리 겹치지 않고, canonical과 hreflang은 자기 주소의 en과 x-default 둘뿐', () => {
  const titles = new Set(), descs = new Set();
  for (const r of routes) {
    const html = read(r);
    const title = html.match(/<title>([^<]+)<\/title>/)[1], desc = html.match(/<meta name="description" content="([^"]+)">/)[1];
    assert.ok(!titles.has(title), `겹친 title ${title}`); titles.add(title);
    assert.ok(!descs.has(desc), `겹친 description ${r}`); descs.add(desc);
    const url = 'https://synk.im' + r;
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), r);
    const alts = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => m[1] + ' ' + m[2]);
    assert.deepEqual(alts, [`en ${url}`, `x-default ${url}`], r);
    assert.ok(html.includes(`<meta property="og:url" content="${url}">`), r);
    for (const p of ['og:title', 'og:description', 'og:image']) assert.match(html, new RegExp(`<meta property="${p}" content="[^"]+">`), r);
    assert.equal((html.match(/<script type="module" src="\/assets\/v10\/visit-count\.js\?v=[0-9a-f]+"><\/script>/g) || []).length, 1, `${r}: 방문 측정 1회`);
  }
  for (const e of entries) {
    const title = read(e.route).match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(title.startsWith(byId.get(e.id).idiom + ' meaning in English'), title);
  }
});

test('JSON-LD가 풀리고 DefinedTerm과 BreadcrumbList가 보이는 글과 맞으며, 빵부스러기 링크가 모두 실제 쪽을 가리킨다', () => {
  const exists = (u) => fs.existsSync(fileOf(u.replace(/^https:\/\/synk\.im/, '')));
  for (const e of entries) {
    const html = read(e.route), graph = graphOf(html);
    const term = graph.find((n) => n['@type'] === 'DefinedTerm');
    assert.equal(term.name, byId.get(e.id).idiom);
    assert.equal(term.alternateName, e.roman);
    assert.equal(term.description, e.meaning);
    const crumb = graph.find((n) => n['@type'] === 'BreadcrumbList').itemListElement.map((x) => x.item);
    assert.deepEqual(crumb, ['https://synk.im/en/', 'https://synk.im/en/korean/', 'https://synk.im' + LIST_ROUTE, 'https://synk.im' + e.route]);
    for (const u of crumb) assert.ok(exists(u), `${e.id}: 빵부스러기 ${u}가 없는 쪽`);
    const nav = html.match(/<nav class="crumb"[\s\S]*?<\/nav>/)[0];
    assert.deepEqual(hrefs(nav), ['/en/', '/en/korean/', LIST_ROUTE]);
    for (const h of hrefs(nav)) assert.ok(exists(h), h);
  }
  const listGraph = graphOf(read(LIST_ROUTE));
  assert.equal(listGraph.find((n) => n['@type'] === 'DefinedTermSet').hasDefinedTerm.length, 88);
});

test('쪽이 부르는 소리 주소 둘이 data.json의 example.audio와 글자 그대로 같고 그 파일이 있다', () => {
  for (const e of entries) {
    const html = read(e.route), src = byId.get(e.id);
    const says = [...html.matchAll(/data-say="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(says, [GAME + src.example.audio.normal, GAME + src.example.audio.slow], e.id);
    for (const a of [src.example.audio.normal, src.example.audio.slow]) assert.ok(fs.existsSync(path.join(ROOT, 'experiences/idiom-daily', a)), a);
    // 누르기 전에는 소리를 받지 않는다: audio 요소와 자동 재생이 없다
    assert.ok(!/<audio|autoplay|preload=/i.test(html), e.id);
  }
});

test('하루 세 문제로 가는 단추는 쪽마다 꼭 하나이고 이웃 말 링크는 모두 실제 쪽을 가리킨다', () => {
  for (const r of routes) {
    const html = read(r);
    const go = [...html.matchAll(/<a [^>]*href="\/korean\/idioms\/"[^>]*>/g)];
    assert.equal(go.length, 1, `${r}: /korean/idioms/ 링크 ${go.length}개`);
    assert.match(go[0][0], /class="btn"/);
    assert.match(html, />Try today's 3 idiom questions </);
    // 문제의 보기가 한국어라, 영어로만 읽는 손님께는 그 사실을 미리 알리고 영어로 열리는 길을 하나 더 둔다
    assert.match(html, /The answers to choose from are in Korean\./);
    assert.equal([...html.matchAll(/<a class="btn ghost" href="\/level\/\?lang=en">/g)].length, 1, `${r}: 4급 안내로 가는 단추`);
  }
  for (const e of entries) {
    const near = read(e.route).match(/<div class="idiom-near">[\s\S]*?<\/div>/)[0];
    const links = hrefs(near);
    assert.equal(links.length, 3, e.id);
    for (const h of links) {
      assert.ok(h !== e.route && h.startsWith(LIST_ROUTE) && fs.existsSync(fileOf(h)), `${e.id}: 이웃 ${h}`);
    }
  }
  // 이웃 링크와 목록만 따라가도 88쪽 모두에 닿는다
  const listed = hrefs(read(LIST_ROUTE)).filter((h) => h.startsWith(LIST_ROUTE) && h !== LIST_ROUTE);
  assert.deepEqual(new Set(listed), new Set(entries.map((e) => e.route)));
});

test('화면 글에 내부 용어가 없다', () => {
  for (const r of routes) {
    const text = bodyText(read(r));
    assert.doesNotMatch(text, /은행|빌드|슬러그|프로그래매틱|\bslug\b|\bbuild\b|programmatic/i, r);
  }
});

test('사이트맵과 공개 측정 범위의 measured에 89개 주소가 다 있다', () => {
  const map = fs.readFileSync(path.join(PUBLIC, 'sitemap.xml'), 'utf8');
  const scope = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'site-visit-scope.json'), 'utf8'));
  assert.equal(routes.length, 89);
  for (const r of routes) {
    assert.equal(map.split(`<loc>https://synk.im${r}</loc>`).length - 1, 1, `사이트맵 ${r}`);
    assert.equal(scope.measured.filter((x) => x === r).length, 1, `measured ${r}`);
  }
  // 동봉 스냅숏(tools/사이트방문/site-visit-scope.json)은 장 기록 ①대로 손대지 않는다
  const snapshot = require(path.join(ROOT, 'tools/사이트방문/site-visit-scope.json'));
  assert.ok(!snapshot.measured.some((x) => x.startsWith(LIST_ROUTE)));
});

test('--check는 지금 파일과 자료가 같을 때만 통과한다', () => {
  const r = spawnSync(process.execPath, [TOOL, '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('영어 풀이 파일이 없거나 88개를 다 채우지 않았으면 쓰지 않고 멈춘다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idiom-pages-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const gloss = JSON.parse(fs.readFileSync(GLOSS_FILE, 'utf8'));
  const missing = spawnSync(process.execPath, [TOOL, '--풀이', path.join(dir, '없음.json')], { encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /영어 풀이 파일이 없습니다/);
  const short = { ...gloss, items: { ...gloss.items } };
  delete short.items[DATA.items[5].id];
  fs.writeFileSync(path.join(dir, '87.json'), JSON.stringify(short));
  const r = spawnSync(process.execPath, [TOOL, '--풀이', path.join(dir, '87.json'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /87개만 찼습니다/);
  const bad = { ...gloss, items: { ...gloss.items, [DATA.items[0].id]: { ...gloss.items[DATA.items[0].id], slug: 'Bad_Slug' } } };
  fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify(bad));
  assert.throws(() => loadEntries({ glossFile: path.join(dir, 'bad.json') }), /slug/);
});

test('HTML 특수문자와 따옴표가 든 풀이는 이스케이프되어 글자 그대로 보인다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idiom-pages-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const gloss = JSON.parse(fs.readFileSync(GLOSS_FILE, 'utf8'));
  const id = DATA.items[0].id;
  const nasty = 'Tom & "Jerry" <script>alert(1)</script> it\'s';
  gloss.items[id] = { ...gloss.items[id], meaning: nasty };
  fs.writeFileSync(path.join(dir, 'g.json'), JSON.stringify(gloss));
  const { files, entries: es } = render({ glossFile: path.join(dir, 'g.json') });
  const html = files.get(path.join(PUBLIC, 'en/korean/idioms/w', es[0].slug, 'index.html'));
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(bodyText(html).includes(nasty));
  // JSON-LD 안에서도 </script>로 끊기지 않는다
  assert.equal(graphOf(html).find((n) => n['@type'] === 'DefinedTerm').description, nasty);
});

test('말 쪽에 내린 방문 수는 방문 기록 시트에서 /en/korean/idioms/w/로 시작하는 들어옴만 센다', () => {
  const { 말쪽세기 } = require(path.join(ROOT, 'tools/사이트방문/말쪽방문.js'));
  const 줄 = (쪽, 때, 덧 = {}) => [때, JSON.stringify({ 판: 'visit-v1', 기록: '들어옴', 쪽, '쪽 언어': '영어 쪽', '들어온 곳': '검색', '들어온 곳 이름': '구글', '처음 들어온 곳': '검색', 기기: '휴대폰', ...덧 })];
  const 말 = entries[0].route;
  const values = [['타임스탬프', '기록'],
    줄(말, '2026-12-14T10:00:00+09:00'),
    줄(LIST_ROUTE, '2026-12-14T11:00:00+09:00', { '들어온 곳': 'SYNK 안', '들어온 곳 이름': '' }),
    줄(말, '2026-12-14T12:00:00+09:00', { '다시 연 쪽': '새로 고침' }),
    줄('/korean/idioms/', '2026-12-14T12:00:00+09:00'),
    줄(말, '2026-12-12T12:00:00+09:00'),
    ['2026-12-14T12:00:00+09:00', '{"판":"visit-v1","기록":"들어옴"'],
  ];
  const s = 말쪽세기(values, { 부터: '2026-12-13' });
  assert.equal(s.합, 2);
  assert.equal(s.쪽수, 2);
  assert.deepEqual(Object.fromEntries(s.갈래마다), { 검색: 1, 'SYNK 안': 1 });
  assert.equal(말쪽세기(values).합, 3);
});
