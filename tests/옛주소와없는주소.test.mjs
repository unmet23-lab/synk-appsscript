// 짐작해서 치는 주소와 닫은 주소의 넘김, 사이트맵, 없는 주소에 뜨는 404 화면 시험(2026-12-25)
// 보는 파일: experiences/synk-legacy-redirects/build.mjs 와 그 public/, experiences/synk-home-v2/public/404.html, experiences/synk-home-v2/public/sitemap.xml
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 넘김자리 = path.join(ROOT, 'experiences/synk-legacy-redirects');
const 홈 = path.join(ROOT, 'experiences/synk-home-v2/public');
const 부르기 = createRequire(import.meta.url);
const { checkCandidate } = 부르기('../tools/lib/사이트방문범위.js');
const 브랜드폰트 = 부르기('../tools/lib/브랜드폰트.js');
const 읽기 = (...p) => fs.readFileSync(path.join(...p), 'utf8').replace(/\r\n/g, '\n');
const 머리 = (html) => html.slice(0, html.indexOf('</head>'));

// 옛 주소, 닿는 화면, 해시 없이 왔을 때 붙이는 자리
const 넘길곳 = [
  ['solio', '/shift/solio/', ''],
  ['book', '/ai/book/', ''],
  ['noctin', '/entertainment/artist/', '#noctin'],
  ['rivet', '/entertainment/artist/', '#rivet'],
  ['hangul', '/korean/', '#hangul-365'],
  ['topik', '/level/', ''],
  ['shift/lectures', '/ai/', ''],
  ['ub', '/study-abroad/mn/', ''],
];

test('짐작한 주소와 닫은 주소 여덟 곳은 열려 있는 화면으로 넘기고, 검색과 방문 수에서 빠지며, 검색어와 해시를 지킨다', () => {
  for (const [옛, 곳, 자리] of 넘길곳) {
    const html = 읽기(넘김자리, 'public', 옛, 'index.html');
    const h = 머리(html);
    assert.match(h, /<meta name="robots" content="noindex">/u, 옛);
    assert.match(h, /<meta name="synk-visit-scope" content="excluded">/u, 옛);
    assert.ok(h.includes(`<link rel="canonical" href="https://synk.im${곳}${자리}">`), `${옛}: canonical`);
    // 스크립트가 꺼져 있어도 넘어가고, 그마저 막히면 누를 링크가 있다
    assert.ok(h.includes(`<meta http-equiv="refresh" content="0; url=${곳}${자리}">`), `${옛}: refresh`);
    assert.ok(html.includes(`<a href="${곳}${자리}">`), `${옛}: 링크`);
    const script = html.match(/<script>([\s\S]*?)<\/script>/u)[1];
    const 가기 = (search, hash) => {
      const 간곳 = [];
      vm.runInNewContext(script, { location: { search, hash, replace: (u) => 간곳.push(u) } });
      assert.equal(간곳.length, 1, `${옛}: 한 번만 넘긴다`);
      return 간곳[0];
    };
    assert.equal(가기('', ''), 곳 + 자리, 옛);
    assert.equal(가기('?from=bio&lang=mn', ''), `${곳}?from=bio&lang=mn${자리}`, `${옛}: 검색어`);
    assert.equal(가기('?from=bio', '#here'), `${곳}?from=bio#here`, `${옛}: 검색어와 해시`);
  }
});

test('자리까지 넘기는 주소는 닿는 화면에 그 자리가 있다', () => {
  const 아티스트 = 읽기(홈, 'entertainment/artist/index.html');
  for (const id of ['noctin', 'rivet']) assert.ok(아티스트.includes(` id="${id}"`), `/entertainment/artist/#${id}`);
  // HANGUL 365 이야기는 한국어 소개의 자주 묻는 질문 가운데 접힌 답 안에 있다. 자리가 답 안에 있어야 브라우저가 그 답을 펼쳐 보인다
  assert.match(읽기(홈, 'korean/index.html'), /<div class="faq-a"><p>[^\n]*<span id="hangul-365"[^>]*>SYNK HANGUL 365<\/span>/u, '/korean/#hangul-365');
});

test('저장된 넘김 화면은 build.mjs를 다시 돌린 결과와 같다(손으로 고친 화면이 없다)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-redirects-'));
  try {
    fs.copyFileSync(path.join(넘김자리, 'build.mjs'), path.join(tmp, 'build.mjs'));
    const r = spawnSync(process.execPath, [path.join(tmp, 'build.mjs')], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    const 목록 = (d) => fs.readdirSync(d, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.html')).sort();
    const 새것 = 목록(path.join(tmp, 'public'));
    assert.deepEqual(목록(path.join(넘김자리, 'public')), 새것);
    for (const f of 새것) assert.equal(읽기(넘김자리, 'public', f), 읽기(tmp, 'public', f), f);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('사이트맵은 넘기는 주소 대신 닿는 화면을 싣는다', () => {
  const 지도 = 읽기(홈, 'sitemap.xml');
  for (const [옛] of 넘길곳) assert.ok(!지도.includes(`<loc>https://synk.im/${옛}/</loc>`), `/${옛}/`);
  assert.ok(!지도.includes('404'), '404 화면은 싣지 않는다');
  // /name/은 한국어와 영어로도 쓰는 이름 화면이라 넘기지 않고 그대로 싣는다
  for (const p of ['/name/', '/korean/name/', '/study-abroad/mn/']) assert.ok(지도.includes(`<loc>https://synk.im${p}</loc>`), p);
});

test('404 화면은 검색과 방문 수에서 빠지고, 어느 깊이에서 떠도 자원과 링크가 열린다', () => {
  const html = 읽기(홈, '404.html');
  assert.match(머리(html), /<meta name="robots" content="noindex">/u);
  assert.match(머리(html), /<meta name="synk-visit-scope" content="excluded">/u);
  // 주소는 모두 /로 시작한다. 상대 주소면 /a/b/c 같은 깊은 주소에서 깨진다
  const 주소 = [...html.matchAll(/(?:href|src)="([^"]*)"|url\(([^)]*)\)/gu)].map((m) => m[1] ?? m[2]);
  assert.ok(주소.length > 25);
  for (const u of 주소) assert.match(u, /^(?:\/(?!\/)|mailto:hello@synk\.im$)/u, u);
  assert.doesNotMatch(html, /https?:\/\//u, '바깥에서 불러오는 것이 없다');
  for (const f of ['/assets/v13/fonts/SUIT.woff2', '/assets/v13/fonts/InterTight-Variable.woff2', '/study-abroad/mn/assets/inter-tight-mn.woff2', '/assets/v13/img/synk-master-white.svg', '/assets/v13/img/favicon.svg']) {
    assert.ok(주소.includes(f), f);
    assert.ok(fs.existsSync(path.join(홈, f)), `${f} 파일이 있다`);
  }
  // 한글은 SYNK Sans라는 이름으로 정본 SUIT를 싣는다. 싣지 않는 이름은 적지 않는다(tests/지면폰트.test.js ⑦과 같은 뜻)
  assert.ok(html.includes("@font-face{font-family:'SYNK Sans';src:url(/assets/v13/fonts/SUIT.woff2) format('woff2')"));
  assert.ok(fs.readFileSync(path.join(홈, 'assets/v13/fonts/SUIT.woff2')).equals(브랜드폰트.woff2()), '정본 서체와 같은 파일이다');
  assert.doesNotMatch(html, /['"]SUIT/u);
  for (const 이름 of ['--latin', '--kr']) assert.match(html, new RegExp(`${이름}:[^;]*'SYNK Sans'`, 'u'), 이름);
  // 새 쪽을 올릴 때 도는 방문 측정 관문을 넘김 화면과 함께 지난다
  const 새쪽 = new Map([['404.html', html], ...넘길곳.map(([옛]) => [`${옛}/index.html`, 읽기(넘김자리, 'public', 옛, 'index.html')])]);
  // 관문이 요구하는 가장 작은 범위와 사이트맵이다. 새 쪽은 어느 목록에도 없으니 head의 제외 표시로만 지난다
  새쪽.set('site-visit-scope.json', JSON.stringify({ version: 1, measured: ['/'], excluded: [] }));
  새쪽.set('sitemap.xml', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://synk.im/</loc></url></urlset>');
  const 관문 = (바꾼 = {}) => checkCandidate({
    changed: new Map([...새쪽.keys()].filter((f) => f.endsWith('.html')).map((f) => [f, { 후: true }])),
    read: (f) => 바꾼[f] ?? 새쪽.get(f) ?? null,
    previous: () => null,
  });
  assert.deepEqual(관문(), []);
  assert.equal(관문({ '404.html': html.replace('<meta name="synk-visit-scope" content="excluded">', '') }).length, 1, '제외 표시가 빠지면 관문이 막는다');
});

test('404 화면을 휴대폰에서 가로로 누여도 긴 몽골어 이름이 옆 설명에 닿지 않게 화면 폭에 맞춰 줄인다', () => {
  const page = 읽기(홈, '404.html');
  const landscape = page.slice(page.indexOf('@media (max-height:560px)'), page.indexOf('@media (max-width:560px)'));
  assert.match(landscape, /\n  nav b\{font-size:18px!important\}[\s\S]*\n  \[lang=mn\] nav b\{font-size:min\(18px,2\.7vw\)!important\}/);
});

test('404 화면은 /en/ 주소와 영어 브라우저에 영어, 몽골어 브라우저에 몽골어, 그 밖에는 한국어를 보인다', () => {
  const html = 읽기(홈, '404.html');
  assert.match(html, /<html lang="ko" data-lang="ko">/u, '스크립트가 꺼져 있으면 한국어다');
  const script = html.match(/<script>([\s\S]*?)<\/script>/u)[1];
  const 고르기 = (pathname, language) => {
    const 문서 = { title: '한국어 제목', documentElement: { lang: 'ko', dataset: { lang: 'ko' } } };
    vm.runInNewContext(script, { document: 문서, location: { pathname }, navigator: { language } });
    assert.equal(문서.documentElement.dataset.lang, 문서.documentElement.lang);
    return [문서.documentElement.lang, 문서.title];
  };
  const 영어 = ['en', 'Page not found | SYNK']; const 몽골어 = ['mn', 'Хуудас олдсонгүй | SYNK']; const 한국어 = ['ko', '한국어 제목'];
  for (const [길, 말, 바람] of [
    ['/en/nope/', 'ko-KR', 영어], ['/en', 'ko-KR', 영어], ['/en/a/b', 'mn-MN', 영어], ['/nope/', 'en-GB', 영어], ['/nope/', 'EN', 영어],
    ['/nope/', 'mn', 몽골어], ['/study-abroad/mn/nope/', 'mn-MN', 몽골어],
    ['/nope/', 'ko-KR', 한국어], ['/entry/', 'ko', 한국어], ['/a/en/b', 'ko', 한국어], ['/nope/', 'ja-JP', 한국어], ['/nope/', undefined, 한국어],
  ]) assert.deepEqual(고르기(길, 말), 바람, `${길} ${말}`);
  // 고른 말이 아닌 두 벌은 감춘다. 브라우저 번역이 lang을 바꿔도 흔들리지 않게 data-lang으로 가린다
  for (const l of ['ko', 'en', 'mn']) assert.ok(html.includes(`html[data-lang=${l}] .page:not([lang=${l}])`), l);
});

test('404 화면은 말마다 제목, 홈으로 가는 단추 하나, 많이 찾는 곳 다섯, 문의 메일을 갖춘다', () => {
  const html = 읽기(홈, '404.html');
  const 벌 = [...html.matchAll(/<div class="page" lang="(ko|en|mn)">([\s\S]*?)\n<\/div>/gu)];
  assert.deepEqual(벌.map((m) => m[1]), ['ko', 'en', 'mn']);
  const 홈주소 = { ko: '/', en: '/en/', mn: '/en/' };
  const 곳 = {
    ko: ['/studio/', '/shift/solio/', '/ai/book/', '/ai/', '/study-abroad/'],
    en: ['/en/studio/', '/en/shift/#products', '/ai/book/en/', '/en/ai/', '/en/study-abroad/'],
    mn: ['/study-abroad/mn/', '/level/?lang=mn', '/korean/name/', '/ai/book/mn/', '/en/studio/'],
  };
  for (const [, 말, 글] of 벌) {
    assert.equal([...글.matchAll(/<h1>/gu)].length, 1, `${말}: 제목`);
    const 단추 = [...글.matchAll(/<a class="home" href="([^"]+)"/gu)].map((m) => m[1]);
    assert.deepEqual(단추, [홈주소[말]], `${말}: 홈 단추`);
    const 줄 = 글.slice(글.indexOf('<nav'), 글.indexOf('</nav>'));
    assert.deepEqual([...줄.matchAll(/<a href="([^"]+)"[^>]*><b>[^<]+<\/b><span>[^<]+<\/span><\/a>/gu)].map((m) => m[1]), 곳[말], `${말}: 많이 찾는 곳`);
    assert.ok(글.includes('href="mailto:hello@synk.im"'), `${말}: 메일`);
  }
  // 내려받기 단추가 있는 구역이다. #solio 자리는 제목 아래라 그리로 가면 제목과 설명이 화면 위로 숨는다
  assert.match(읽기(홈, 'en/shift/index.html'), /<section id="products"/u, '/en/shift/#products 구역이 있다');
  // 손님 화면의 글에 쓰지 않는 가운뎃점과 줄표
  assert.doesNotMatch(html, /[\u00b7\u2013\u2014]/u);
});
