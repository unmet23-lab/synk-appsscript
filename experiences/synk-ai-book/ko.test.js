// 1호 책 판매 쪽 한국어 시험: node --test experiences/synk-ai-book/ko.test.js
//   먼저 사는 곳이 원장 값 하나로 바뀌는지, 출시 값 하나로 사전예약과 판매 중 글이 모두 바뀌는지, 미리보기가 고른 열 쪽을 넘지 않는지, 주간 글과 작업 폴더가 원본 그대로인지 본다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HERE = __dirname;
const MANUAL = path.join(HERE, '..', 'synk-ai-manual', 'src');
const KO = path.join(HERE, 'src', 'ko');
const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const words = json(path.join(KO, 'book-ko-words.json'));
const text_mjs = () => import('./src/ko/text.mjs');
const won = (n) => n.toLocaleString('ko-KR');
const words_year = () => json(path.join(KO, 'book-ko-words-year.json'));
const ledger = json(path.join(MANUAL, 'data', 'channels.json'));
const KMONG = ledger.channels.find((c) => c.id === 'kmong').url;
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const textOf = (h) => decode(h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-book-ko-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

/** 판매처 원장을 바꿔 짓는다. 원본 원장은 건드리지 않는다. */
function build(name, { status, release, pack, table } = {}) {
  const file = path.join(TMP, `${name}.json`);
  const copy = structuredClone(ledger);
  for (const [id, s] of Object.entries(status || {})) copy.channels.find((c) => c.id === id).status = s;
  fs.writeFileSync(file, JSON.stringify(copy));
  const out = path.join(TMP, name), tableFile = path.join(TMP, `${name}-구성.json`);
  if (table) fs.writeFileSync(tableFile, JSON.stringify(table));
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--원장', file, '--나갈곳', out, ...(release ? ['--출시', release] : []), ...(pack ? ['--구성', pack] : []), ...(table ? ['--구성표', tableFile] : [])], { encoding: 'utf8' });
  const dir = path.join(out, 'ai', 'book');
  // html은 낱말을 묶는 표시를 뺀 글이다. 표시까지 볼 때는 raw를 쓴다
  const raw = r.status === 0 ? fs.readFileSync(path.join(dir, 'index.html'), 'utf8') : '';
  return { code: r.status, log: r.stdout + r.stderr, dir, raw, html: raw.replace(/<\/?keep-word>/g, '') };
}
const heroBuy = (html) => html.match(/<a class="btn" [^>]*data-hero-buy>[^<]*<\/a>/)[0];
const plans = (html) => [...html.matchAll(/<article class="plan(?: big)?">[\s\S]*?<a class="btn(?: line)?" ([^>]*)>/g)].map((m) => m[1]);
const publicPage = (html) => html.replace(/<div class="sheet-scrim"[\s\S]*<\/aside>/, '');
const normalized = (s) => s.replace(/\s+/g, ' ');

test('기본 판은 52주 세 구성 모두 크몽에서 판매 중이며 더하는 도움을 구성마다 밝힌다', async () => {
  const { SALE, PLANS } = await text_mjs();
  assert.equal(SALE.release, 'now');
  assert.deepEqual(PLANS, [
    { kmong: 'STANDARD', productId: null, weeks: 52, price: 59000, help: 0 },
    { kmong: 'DELUXE', productId: null, weeks: 52, price: 99000, help: 3 },
    { kmong: 'PREMIUM', productId: null, weeks: 52, price: 199000, help: 3, share: 1 },
  ]);
  const { code, html, log } = build('kmong');
  assert.equal(code, 0, log);
  assert.ok(heroBuy(html).includes(`href="${KMONG}"`) && heroBuy(html).includes('크몽에서 59,000원에 구매'));
  assert.equal(plans(html).length, PLANS.length);
  for (const a of plans(html)) assert.ok(a.includes(KMONG), a);
  assert.match(html, /data-release="now" data-pack="year"/);
  assert.match(html, /class="top-buy" href="#buy">가격과 구매</);
  assert.strictEqual((html.match(/\bid="cmp-h"/g) ?? []).length, 1);
  assert.match(html, /<section class="buy dark" id="buy" aria-labelledby="buy-h">\s*<div id="cmp-h" class="wrap">\s*<div class="head"><h2 id="buy-h">/);
  assert.deepEqual([...html.matchAll(/<p class="price"><b>([\d,]+)<\/b>원/g)].map((m) => m[1]), ['59,000', '99,000', '199,000']);
  const text = textOf(publicPage(html));
  assert.doesNotMatch(text, /사전예약 중|2027년 2월|값은 정하는 중|39,000원|12주|24주/);
  assert.doesNotMatch(text, /추가 옵션|40,000원|두 구성|자동으로 올라/);
  const w = words_year();
  for (const s of [w.buy_lead_three, w.plan2_for, w.plan3_for, w.plan3_note]) assert.ok(text.includes(normalized(s)), s);
  // 크몽에 적은 사실과 같다: 화면 공유 1시간, 질문 3회 포함, 한 달 다섯 분
  assert.match(w.plan3_for + w.plan3_note, /1시간[\s\S]*3회[\s\S]*한 달에 다섯\s분/);
  assert.match(html, /<\/article>\s*<\/div>\s*<dl class="terms"><div><dt>수수료<\/dt><dd>[^<]*4\.5%/);
});

test('크몽 전용 판에는 옛 홈페이지 구성과 주문 단추가 없고 영수증 자리만 있다', () => {
  const { html, dir } = build('kmong');
  const sheet = html.match(/<aside class="sheet"[\s\S]*<\/aside>/)[0];
  assert.doesNotMatch(html, /39,000|12주|24주|ai-manual-(?:12|24)w|주문 예약|data-qa="(?:opt|method|pay|email|agree)"|<form/);
  for (const qa of ['alert', 'alert-text', 'retry', 'result', 'sheet-x', 'sheet-stores']) assert.ok(sheet.includes(`data-qa="${qa}"`), qa);
  // 영어와 몽골어 쪽의 주문서는 그대로다
  for (const d of ['en', 'mn']) {
    const other = fs.readFileSync(path.join(dir, d, 'index.html'), 'utf8');
    assert.equal(other.match(/data-qa="opt"/g).length, 2);
    assert.match(other, /<form class="ck" id="ck"/);
    assert.doesNotMatch(other, /data-pack=/);
  }
});

test('홈페이지 결제는 상품이 있는 기간별 구성에서만 열리고 1년 기본 판은 잘못 연결하지 않는다', async () => {
  const status = { 'direct-ko': 'approved' };
  const blocked = build('direct-year', { status });
  assert.notEqual(blocked.code, 0);
  assert.match(blocked.log, /1년 구성은 홈페이지 결제 상품이 아직 없어/);
  const table = [
    { productId: 'ai-manual-12w', weeks: 12, price: 39000, help: 0 },
    { productId: 'ai-manual-24w', weeks: 24, price: 59000, help: 0 },
    { kmong: 'PREMIUM', weeks: 52, price: 99000, help: 3 },
  ];
  const { code, html, log } = build('direct', { status, table });
  assert.equal(code, 0, log);
  assert.ok(heroBuy(html).includes('data-open-checkout') && heroBuy(html).includes((await text_mjs()).wordsFor('now', table).cta_direct));
  const [a, b, c] = plans(html);
  assert.ok(a.includes('data-plan="ai-manual-12w"') && b.includes('data-plan="ai-manual-24w"') && c.includes(KMONG));
  const text = textOf(html);
  assert.ok(text.includes(words.hero_note_direct));
  // 받는 법, 환불, 증빙은 홈페이지 결제의 답으로 바뀐다
  const { FAQ_DIRECT } = await import('./src/ko/text.mjs');
  for (const i of [3, 4, 5, 6]) assert.ok(text.includes(FAQ_DIRECT[i].a) && !text.includes(words.faq[i].a), words.faq[i].q);
});

test('출시 값 하나로 안내, 받는 법의 답, 검색 자료가 함께 바뀐다', async () => {
  const feb = Object.values(words.feb);
  const now = [words.hero_note, words.faq[4].s];
  const year = (await text_mjs()).wordsFor('now');
  const both = [year.spec[0][1], year.weekly_lead, ...year.faq.map((x) => x.a), year.faq_update.a, year.buy_lead_three, year.buy_period];
  assert.deepEqual(Object.keys(words.feb).sort(), ['buy_note', 'faq_receive_s', 'hero_note']);
  for (const [release, yes, no, stock] of [['2027-02', feb, now, 'PreOrder'], ['now', now, feb, 'InStock']]) {
    const { code, html, log } = build(release, { release });
    assert.equal(code, 0, log);
    const text = textOf(html);
    for (const s of [...yes, ...both]) assert.ok(text.includes(normalized(s)), `${release}에 없음: ${s}`);
    for (const s of no) assert.ok(!text.includes(s), `${release}에 남음: ${s}`);
    // 업데이트 글이나 웹 페이지를 2027년 2월까지 기다려야 한다고 읽히는 말이 없다
    assert.doesNotMatch(text, /2월부터|2월 [가-힣 ]*(열리|열립|올라오|올라옵)|그때부터/);
    assert.ok(html.includes(`schema.org/${stock}`) && !html.includes(stock === 'InStock' ? 'PreOrder' : 'InStock'));
  }
  assert.notEqual(build('wrong', { release: '2027-03' }).code, 0);
});

test('매주 새 글 1년은 기본 공개 판이고 --구성 year와 같은 결과를 낸다', async () => {
  const { code, html, log, dir } = build('plain');
  assert.equal(code, 0, log);
  const explicit = build('year', { pack: 'year' });
  assert.equal(explicit.code, 0, explicit.log);
  assert.equal(explicit.html, html);
  const text = textOf(publicPage(html));
  const year = words_year();
  for (const s of [year.hero.line1, year.weekly_title, year.year_lead, year.buy_title, year.plan1_for, year.plan2_for]) assert.ok(text.includes(normalized(s)), s);
  assert.doesNotMatch(html, /noindex|nofollow/);
  assert.ok(html.indexOf('id="weekly"') < html.indexOf('id="peek"'));
  for (const f of ['hero-year-wide.webp', 'hero-year-tall.webp']) {
    assert.ok(html.includes(f) && fs.existsSync(path.join(dir, f)));
  }
  assert.ok(!fs.existsSync(path.join(dir, 'hero-wide.webp')));
  assert.ok(html.includes(year.meta_desc));
  const { wordsFor } = await text_mjs();
  // 새 글이 오는 요일은 약속하지 않고, 책이 매주 바뀐다거나 값을 깎아 준다고 읽히는 말이 없다. 질문에 답하기 시작하는 날(buy_start)의 요일만 적는다
  const said = [];
  const { buy_start, ...rest } = wordsFor('now');
  (function walk(v) { if (typeof v === 'string') { if (text.includes(v)) said.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(rest);
  assert.ok(said.length > 50, String(said.length));
  for (const s of said) assert.doesNotMatch(s, /월요일|12주|24주|할인|정가|원래 (?:값|가격)|한정|책이 매주|매주 바뀌는 책/, s);
  assert.match(build('wrong-pack', { pack: 'other' }).log, /모르는 구성/);
});

test('구성과 값은 표 하나만 바꾸면 첫 단추, 아래 띠, 값 칸, 검색 자료가 함께 바뀌고 옛 값이 남지 않는다', async () => {
  const { PLANS } = await text_mjs();
  const term = [{ kmong: 'A', weeks: 12, price: 41000, help: 0 }, { kmong: 'B', weeks: 24, price: 66000, help: 0 }, { kmong: 'C', weeks: 52, price: 88000, help: 3 }];
  const one = [{ weeks: 52, price: 62400, help: 0, sku: 'sku-a' }];
  const two = [...one, { weeks: 52, price: 97400, help: 3, sku: 'sku-b' }];
  const three = [...two, { weeks: 52, price: 187400, help: 3, share: 1, sku: 'sku-c' }];
  const old = PLANS.map((p) => p.price);
  for (const [name, table, pack, yes, no] of [
    ['셋', term, null, ['크몽에서 41,000원부터 구매', '12주 구성에 25,000원만 더해', '크몽에서 C 고르기'], []],
    // 질문과 화면 공유가 함께 든 구성표에서만 언제부터 도와드리는지 적는다
    ['하나', one, null, ['크몽에서 62,400원에 구매', '1년 62,400원', '한 주 약 1,200원', words_year().buy_lead_one], ['질문 3회', '두 구성', '세 구성', '12주', '24주', words_year().buy_start]],
    ['둘', two, null, ['크몽에서 62,400원에 구매', words_year().buy_lead], ['세 구성', '화면 공유', '12주', '24주', '추가 옵션', words_year().buy_start]],
    ['1년셋', three, null, ['크몽에서 62,400원에 구매', '187,400', words_year().buy_lead_three, words_year().plan3_for, words_year().buy_start], ['두 구성', '12주', '24주', '추가 옵션']],
    ['시안둘', two, 'year', ['크몽에서 62,400원에 구매', '97,400'], ['세 구성', '12주', '24주', '값은 정하는 중']],
  ]) {
    const { code, html, log } = build(`구성-${name}`, { table, pack });
    assert.equal(code, 0, log);
    // 결제 시트는 홈페이지 결제가 열리기 전이라 닫힌 채 실려 있다. 보이는 쪽만 본다
    const page = publicPage(html), text = textOf(page);
    assert.match(html, /<meta name="synk-visit-scope" content="excluded">\s*<meta name="robots" content="noindex,nofollow">/);
    assert.ok(!html.includes('visit-count'), `${name}: 후보 판은 방문을 세지 않는다`);
    assert.deepEqual([...page.matchAll(/<p class="price"><b>([\d,]+)<\/b>/g)].map((m) => m[1]), table.map((p) => won(p.price)), name);
    for (const s of yes) assert.ok(text.includes(normalized(s)), `${name}에 없음: ${s}`);
    for (const s of no) assert.ok(!text.includes(s), `${name}에 남음: ${s}`);
    const book = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find((x) => x['@type'] === 'Book');
    assert.deepEqual(book.offers.map((o) => [o.price, o.sku]), table.map((p) => [String(p.price), p.sku]), name);
    assert.equal(new Set(book.offers.map((o) => o.name)).size, table.length, name);
    for (const n of old) assert.ok(!page.includes(String(n)) && !text.includes(won(n)), `${name}에 옛 값 ${n}`);
  }
  // 맞는 글이 없는 꼴과 값이 빈 구성은 짓지 않는다
  assert.match(build('구성-모르는꼴', { table: [{ weeks: 26, price: 49000, help: 0 }] }).log, /맞는 글이 없습니다/);
  assert.match(build('구성-질문없는공유', { table: [...one, { weeks: 52, price: 187400, help: 0, share: 1 }] }).log, /맞는 글이 없습니다/);
  assert.match(build('구성-빈값', { table: [{ weeks: 52, price: null, help: 0 }] }).log, /값이 비어 있는 구성/);
  assert.match(build('구성-불일치', { pack: 'year', table: term }).log, /1년 구성표가 필요/);
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--구성표', path.join(TMP, '구성-하나-구성.json')], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /공개하는 dist\/에 짓지 않아요/);
});

test('살 수 있는 곳이 없으면 짓지 않는다', () => {
  const r = build('none', { status: { kmong: 'pending' } });
  assert.notEqual(r.code, 0);
  assert.match(r.log, /지금 살 수 있는 곳이 없습니다/);
});

test('미리보기는 고른 열 쪽뿐이고 독자 부록은 글로도 그림으로도 없다', () => {
  const { dir, html } = build('kmong');
  const peek = json(path.join(KO, 'peek.json'));
  const pages = peek.spreads.flat().sort((a, b) => a - b);
  assert.deepEqual(pages, [22, 23, 24, 25, 32, 33, 38, 39, 52, 53]);
  assert.deepEqual(Object.keys(peek.pages).map(Number).sort((a, b) => a - b), pages);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'pages')).sort(), fs.readdirSync(path.join(KO, 'pages')).sort());
  for (const f of fs.readdirSync(path.join(dir, 'pages'))) assert.ok(pages.includes(Number(f.match(/\d+/)[0])), f);
  assert.ok(!fs.readdirSync(dir, { recursive: true }).some((f) => /\.(pdf|zip)$/i.test(f)));
});

test('공개하는 한국어 판은 방문을 한 번 세고, 영어와 몽골어 쪽은 세지 않으며 공개 목록도 같다', () => {
  const { dir, html } = build('visits');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.equal(html.split('visit-count').length, 2, '방문 태그는 하나');
  assert.ok(head.includes('<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>'), '표준 방문 태그(type과 src 말고 다른 속성 없이)');
  assert.doesNotMatch(html, /synk-visit-scope/);
  const scope = json(path.join(HERE, '../synk-home-v2/public/site-visit-scope.json'));
  assert.ok(scope.measured.includes('/ai/book/') && !scope.excluded.includes('/ai/book/'));
  for (const lang of ['en', 'mn']) {
    const other = fs.readFileSync(path.join(dir, lang, 'index.html'), 'utf8');
    assert.ok(other.includes('<meta name="synk-visit-scope" content="excluded">') && !other.includes('visit-count'), lang);
    assert.ok(scope.excluded.includes(`/ai/book/${lang}/`), lang);
  }
});

test('단추 셋이 같은 크몽 화면을 여니, 거기서 누를 이름을 단추마다 적고 값과 함께 구매 칸에도 적는다. 값과 이름은 구성표를 따른다', async () => {
  const { PLANS } = await text_mjs();
  const w = words_year(), pick = (html) => textOf(html).match(new RegExp(`${w.buy_pick_name} (.*?)(?: ${w.buy_start_name}|$)`))[1];
  const buttons = (html) => [...html.matchAll(/<article class="plan(?: big)?">[\s\S]*?<a class="btn(?: line)?" [^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  // 이름은 그대로 두고 값만 바꾼 구성표도 함께 짓는다
  const changed = PLANS.map((p, i) => ({ ...p, price: [62000, 109000, 219000][i] }));
  for (const [name, table] of [['pick', null], ['pick-값', changed]]) {
    const { html, code, log } = build(name, { table });
    assert.equal(code, 0, log);
    assert.deepEqual(buttons(html), PLANS.map((p) => `크몽에서 ${p.kmong} 고르기`));
    for (const p of table || PLANS) assert.match(pick(html), new RegExp(`${won(p.price)}원[^,.]{0,14}${p.kmong}`), `${p.kmong} ${p.price}`);
    if (table) for (const p of PLANS) assert.ok(!pick(html).includes(won(p.price)), `옛 값 ${p.price}`);
  }
  const { html } = build('pick-지금');
  // 글을 여는 코드는 결제 뒤 메시지로 따로 온다. 사자마자 읽는다고 적지 않는다
  assert.match(w.year_lead, /코드/);
  assert.doesNotMatch(textOf(html), /구매하면 이미 나온 글부터 바로/);
});

test('질문에 답하기 시작하는 날은 구매 칸에 한 번만 적고 그날 0시(한국)부터 저절로 걷힌다', async () => {
  const { SALE } = await text_mjs();
  const { html, dir } = build('answers');
  const until = Date.parse(SALE.answersFrom);
  const day = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'full' }).format(until);
  assert.ok(words_year().buy_start.includes(`${day}부터`), `글의 날짜와 걷는 날이 다르다: ${day}`);
  assert.equal(new Date(until + 9 * 36e5).toISOString().slice(11), '00:00:00.000Z');
  assert.equal(textOf(html).split(words_year().buy_start).length, 2);
  // 수수료와 고르는 법 바로 다음, 곧 구매 단추에서 가까운 자리다
  assert.match(html, new RegExp(`<dl class="terms"><div><dt>수수료</dt><dd>[^<]*</dd></div><div><dt>${words_year().buy_pick_name}</dt><dd>[^<]*</dd></div><div data-until="${SALE.answersFrom.replace('+', '\\+')}"><dt>${words_year().buy_start_name}</dt>`));
  // 화면이 실제로 돌리는 그 줄을 시계만 바꿔 돌려 본다
  const line = fs.readFileSync(path.join(dir, 'book-ko.mjs'), 'utf8').match(/^.*\[data-until\].*$/m)[0];
  const kept = (now) => { let on = true; new Function('$$', 'Date', line)(() => [{ dataset: { until: SALE.answersFrom }, remove() { on = false; } }], { now: () => now, parse: Date.parse }); return on; };
  assert.deepEqual([until - 1, until, until + 864e5].map(kept), [true, false, false]);
  // 2027년 2월 출시 전 판은 같은 자리에 다른 안내가 있어 겹쳐 적지 않는다
  assert.ok(!build('answers-feb', { release: '2027-02' }).html.includes('data-until'));
});

test('두 줄로 갈라질 수 있는 낱말은 묶고 글은 한 글자도 바꾸지 않는다', async () => {
  const { keepWords } = await import('./src/ko/page.mjs');
  const kept = (s) => [...keepWords(`<p>${s}</p>`).matchAll(/<keep-word>(.*?)<\/keep-word>/g)].map((m) => m[1]);
  // 여는 따옴표와 괄호 뒤, 닫는 따옴표와 조사 사이, 파일 이름의 점, 마침표와 닫는 따옴표 사이
  assert.deepEqual(kept('내 깃허브 ‘비공개 보관함’에 연결해'), ['‘비공개', '보관함’에']);
  assert.deepEqual(kept('안 보이는 ‘비공개(Private)’ 자물쇠'), ['‘비공개', '(Private)’']);
  assert.deepEqual(kept('AGENTS.md와 .md(마크다운)는 0.0001%에'), ['AGENTS.md와', '.md', '(마크다운)는', '0.0001%에']);
  assert.deepEqual(kept('“복사본에서만 작업하자.” 03_references/reference_guide.md도'), ['“복사본에서만', '작업하자.”', 'reference_guide.md도']);
  // 여는 괄호 앞과 가운뎃점 뒤에서는 줄이 바뀌어도 되고, 갈라질 데가 없는 낱말은 그대로 둔다
  assert.deepEqual(kept('결제·신청을 마치면 59,000원입니다. 브라우저에서 봅니다'), []);
  // 빗금 명령과 곧은따옴표처럼 부호가 겹쳐도 부호만 떨어지지 않는다
  assert.deepEqual(kept('‘/init’을 치고 빗금(/)과 &#39;(마크다운)&#39;, (예: ‘비공개 보관함’)'), ['‘/init’을', '(/)과', '&#39;(마크다운)&#39;,', '(예:', '‘비공개', '보관함’)']);
  // 긴 주소와 긴 명령은 묶지 않는다. 묶으면 좁은 화면을 넘친다
  assert.deepEqual(kept('https://synk.im/ai/book/?from=ig-ad-book-reels&amp;utm_campaign=winter-2026 --dangerously-skip-permissions'), ['synk.im/']);
  // 태그의 속성, 스크립트, 쪽 제목, 영수증 칸은 건드리지 않는다
  const still = '<title>‘가’는</title><a title="‘나’는">다</a><script>f("‘라’는")</script><aside class="sheet"><p>‘마’는</p></aside>';
  assert.equal(keepWords(still), still);
  const { raw, html, dir } = build('words');
  assert.ok(raw !== html && keepWords(html) === raw, '표시를 빼고 다시 묶으면 같은 쪽이어야 한다');
  assert.match(fs.readFileSync(path.join(dir, 'page.css'), 'utf8'), /^keep-word\{white-space:nowrap\}$/m);
});

test('주간 글이 다섯 편이면 최근 네 편을 날짜순으로 표시하고 마지막 글을 연다', async () => {
  const { weeklyYear } = await import('./src/ko/page.mjs');
  const { wordsFor, UI, YEAR } = await text_mjs();
  const sample = json(path.join(MANUAL, 'data', 'patchnotes.json')).weeks[0];
  const weeks = ['2026-12-07', '2026-11-23', '2026-12-21', '2026-12-14', '2026-11-30'].map((week) => ({ ...sample, week }));
  const html = weeklyYear(wordsFor('now'), UI, { weeks }, YEAR);
  assert.deepEqual([...html.matchAll(/<time datetime="([^"]+)"/g)].map((m) => m[1]), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
  assert.match(html, /id="wt3"[^>]*aria-selected="true"/);
  assert.match(html, /id="wk3" aria-labelledby="wt3">/);
  assert.equal(html.match(/class="issue"[^>]+ hidden>/g).length, 3);
});

test('주간 글은 작업 폴더 파일명이 든 안내만 빼고 원문을 유지하고 작업 폴더는 열한 개다', async () => {
  const { html } = build('kmong');
  const text = decode(html.replaceAll(/<\/?span>/g, ''));
  const weeks = json(path.join(MANUAL, 'data', 'patchnotes.json')).weeks.sort((a, b) => b.week.localeCompare(a.week));
  const latest = weeks[0];
  assert.equal(html.match(/id="wt\d+"[^>]*aria-selected="true"[^>]*><time datetime="([^"]+)"/)[1], latest.week);
  const body = latest.verdict.body.split(/(?<=\.) /).filter((s) => !/\w_\w+\.md/.test(s)).join(' ');
  for (const s of [latest.verdict.headline, body, latest.waste.name, latest.waste.why, latest.waste.instead, latest.recipe.title, latest.recipe.when, latest.recipe.prompt]) assert.ok(text.includes(s), s.slice(0, 30));
  const { kitFiles } = await import('./build.mjs');
  const files = kitFiles();
  assert.equal(files.length, 11);
  for (const f of files) assert.ok(f.role && f.head.length > 40, f.name);
});

test('판매 문구: 자리 글이 없고 쓰지 않기로 한 부호와 말이 없다', () => {
  const all = [];
  (function walk(v) { if (typeof v === 'string') all.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })([words, words_year()]);
  assert.ok(all.length > 60);
  for (const s of all) {
    assert.ok(s.trim(), '빈 문구');
    assert.doesNotMatch(s, /자리 글|[·—–~!]|\p{Extended_Pictographic}|하네스|에이전트|워크플로|프롬프트|혁신|압도적|완벽|단 하나|5천만|3,000시간/u, s);
  }
});

test('공개 후보는 라이브의 유입 측정을 새 book.mjs에 그대로 옮기고 꼴이 다르면 멈춘다', async () => {
  const { carry } = await import('./공개후보.mjs');
  const source = fs.readFileSync(path.join(HERE, 'src', 'book.mjs'), 'utf8');
  const order = 'const made = parseOrderResponse(await deps.client.createOrder(body));';
  const head = 'function snsOrigin1219(){}\nconst snsCapture1219={};\ntry{if(new URL(window.location.href).searchParams.has("from"))snsOrigin1219("land")}catch{}\n';
  const live = `${head}옛 원천\n${order}\n  void snsCapture1219.order(made.order);\n`;
  const out = carry(live, source);
  assert.ok(out.startsWith(head));
  assert.ok(!out.includes('옛 원천'));
  assert.ok(out.replace(head, '').replace('\n  void snsCapture1219.order(made.order);', '') === source);
  assert.throws(() => carry(source, source), /꼴이 다릅니다/);
  assert.throws(() => carry(live, out), /이미 유입 측정이/);
});

test('값을 다 본 뒤 맨 끝에서 솔리오 웹 체험으로 이어지고, 영어와 몽골어 쪽에는 없다', () => {
  const { code, log, dir, html } = build('try-solio');
  assert.equal(code, 0, log);
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const last = main.slice(main.lastIndexOf('<section'));
  assert.match(last, /^<section class="try" id="try-solio"/);
  assert.ok(main.indexOf('id="buy"') < main.indexOf('id="try-solio"'));
  assert.deepEqual([...last.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ['/shift/solio/?from=book#solio-quote', '/shift/solio/?from=book#solio-quote']);
  // 예시 글은 낭독기가 읽고, 그 위를 덮은 두 번째 링크만 낭독기와 탭 순서에서 빠진다
  assert.match(last, /<div class="try-k">/);
  assert.match(last, /<a class="try-go"[^>]* tabindex="-1" aria-hidden="true"><\/a>/);
  // 단추는 내 상품과 단가를 넣는 구역에 닿고, 답장의 금액은 그 구역이 처음 여는 케이크 1개와 토퍼의 값이다
  const trial = fs.readFileSync(path.join(HERE, '../synk-home-v2/public/shift/solio/my-shop.mjs'), 'utf8');
  const [, item, price, extra] = trial.match(/cake: \{ product: '([^']+)', price: (\d+), quantity: 1, [^}]*?extra: (\d+)/);
  assert.match(last, new RegExp(`<b>${item} 1개</b>`));
  assert.match(last, new RegExp(`<b class="try-won">${(Number(price) + Number(extra)).toLocaleString('ko-KR')}원</b>`));
  // 링크가 쓰는 자리표 solio-quote는 그 구역의 맨 앞에 있어, 책에서 온 손님이 값을 고치는 자리에 바로 선다
  const solio = fs.readFileSync(path.join(HERE, '../synk-home-v2/public/shift/solio/index.html'), 'utf8');
  assert.match(solio, /<section class="mine" id="my-shop"[^>]*>(?:<span class="q-anchor" id="[\w-]+"><\/span>)*<span class="q-anchor" id="solio-quote"><\/span>/);
  for (const lang of ['en', 'mn']) assert.doesNotMatch(fs.readFileSync(path.join(dir, lang, 'index.html'), 'utf8'), /shift\/solio/);
});
