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
  return { code: r.status, log: r.stdout + r.stderr, dir, html: r.status === 0 ? fs.readFileSync(path.join(dir, 'index.html'), 'utf8') : '' };
}
const heroBuy = (html) => html.match(/<a class="btn" [^>]*data-hero-buy>[^<]*<\/a>/)[0];
const plans = (html) => [...html.matchAll(/<article class="plan">[\s\S]*?<a class="btn" ([^>]*)>/g)].map((m) => m[1]);

test('홈페이지 결제가 열리기 전: 사는 단추는 모두 크몽이고, 값을 주지 않으면 사전예약으로 짓는다', async () => {
  const { wordsFor, PLANS } = await text_mjs();
  const { code, html, log } = build('kmong');
  assert.equal(code, 0, log);
  assert.ok(heroBuy(html).includes(`href="${KMONG}"`) && heroBuy(html).includes(wordsFor('2027-02').cta_kmong));
  assert.equal(plans(html).length, PLANS.length);
  for (const a of plans(html)) assert.ok(a.includes(KMONG), a);
  assert.ok(html.includes('data-release="2027-02"') && textOf(html).includes(words.feb.hero_note));
});

test('홈페이지 결제가 열리면 원장의 상태 하나로 첫 단추가 뒤집힌다(52주는 크몽)', async () => {
  const { code, html, log } = build('direct', { status: { 'direct-ko': 'approved' }, release: 'now' });
  assert.equal(code, 0, log);
  assert.ok(heroBuy(html).includes('data-open-checkout') && heroBuy(html).includes((await text_mjs()).wordsFor('now').cta_direct));
  const [a, b, c] = plans(html);
  assert.ok(a.includes('data-plan="ai-manual-12w"') && b.includes('data-plan="ai-manual-24w"') && c.includes(KMONG));
  const text = textOf(html);
  assert.ok(text.includes(words.hero_note_direct));
  // 받는 법, 환불, 증빙은 홈페이지 결제의 답으로 바뀐다
  const { FAQ_DIRECT } = await import('./src/ko/text.mjs');
  for (const i of [3, 4, 5, 6]) assert.ok(text.includes(FAQ_DIRECT[i].a) && !text.includes(words.faq[i].a), words.faq[i].q);
});

test('출시 값 하나로 안내, 받는 법의 답, 검색 자료가 함께 바뀌고 어느 상태든 산 사람은 기다리지 않는다', () => {
  const feb = Object.values(words.feb);
  const now = [words.hero_note, words.faq[4].s];
  const both = [words.spec_update, words.weekly_lead, ...words.faq.map((x) => x.a), words.buy_lead, words.buy_period];
  assert.deepEqual(Object.keys(words.feb).sort(), ['buy_note', 'faq_receive_s', 'hero_note']);
  for (const [release, yes, no, stock] of [['2027-02', feb, now, 'PreOrder'], ['now', now, feb, 'InStock']]) {
    const { code, html, log } = build(release, { release });
    assert.equal(code, 0, log);
    const text = textOf(html);
    for (const s of [...yes, ...both]) assert.ok(text.includes(s), `${release}에 없음: ${s}`);
    for (const s of no) assert.ok(!text.includes(s), `${release}에 남음: ${s}`);
    // 업데이트 글이나 웹 페이지를 2027년 2월까지 기다려야 한다고 읽히는 말이 없다
    assert.doesNotMatch(text, /2월부터|2월 [가-힣 ]*(열리|열립|올라오|올라옵)|그때부터/);
    assert.ok(html.includes(`schema.org/${stock}`) && !html.includes(stock === 'InStock' ? 'PreOrder' : 'InStock'));
  }
  assert.notEqual(build('wrong', { release: '2027-03' }).code, 0);
});

test('매주 새 글 1년 시안: 유호님이 화면을 보시기 전이라 공개하는 자리에는 지어지지 않고, 정해지지 않은 값은 적지 않는다', async () => {
  const now = build('plain');
  assert.ok(!now.html.includes('data-pack') && !now.html.includes('noindex') && !now.html.includes('hero-year'));
  const year = words_year();
  for (const s of [year.hero.line1, year.weekly_title, year.buy_title, year.plan1_for]) assert.ok(!textOf(now.html).includes(s), s);

  const { code, html, log, dir } = build('year', { pack: 'year' });
  assert.equal(code, 0, log);
  // 결제 시트는 홈페이지 결제가 열리기 전이라 닫힌 채 실려 있다. 보이는 쪽만 본다
  const text = textOf(html.replace(/<div class="sheet-scrim"[\s\S]*<\/aside>/, ''));
  const { yearWords, planKind, PLANS, UI } = await text_mjs();
  if (planKind(PLANS) !== 'year') assert.ok(text.split(UI.priceOpen).length === 3 && !/\d,\d{3}원/.test(textOf(html.match(/<section class="hero"[\s\S]*?<\/section>|$/)[0] + html.match(/<section class="buy[\s\S]*?<\/section>/)[0])) && !html.includes('"Offer"'));
  assert.ok(html.includes('<meta name="robots" content="noindex,nofollow">'));
  assert.ok(html.indexOf('id="weekly"') < html.indexOf('id="peek"'));
  assert.ok(fs.existsSync(path.join(dir, 'hero-year-wide.webp')) && !fs.existsSync(path.join(dir, 'hero-wide.webp')));
  // 요일은 약속하지 않고, 책이 매주 바뀐다거나 값을 깎아 준다고 읽히는 말이 없다
  const said = [];
  (function walk(v) { if (typeof v === 'string') { if (text.includes(v)) said.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(yearWords('2027-02'));
  assert.ok(said.length > 50, String(said.length));
  for (const s of said) assert.doesNotMatch(s, /월요일|12주|24주|할인|정가|원래 (?:값|가격)|한정|책이 매주|매주 바뀌는 책/, s);
  // 나갈 곳을 적지 않으면 공개하는 dist/가 되므로 짓지 않는다
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--구성', 'year'], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /공개하는 dist\/에 짓지 않아요/);
});

test('구성과 값은 표 하나만 바꾸면 첫 단추, 아래 띠, 값 칸, 검색 자료가 함께 바뀌고 옛 값이 남지 않는다', async () => {
  const { PLANS } = await text_mjs();
  const term = [{ kmong: 'A', weeks: 12, price: 41000, help: 0 }, { kmong: 'B', weeks: 24, price: 66000, help: 0 }, { kmong: 'C', weeks: 52, price: 88000, help: 3 }];
  const one = [{ weeks: 52, price: 62400, help: 0, sku: 'sku-a' }];
  const two = [...one, { weeks: 52, price: 97400, help: 3, addon: true, sku: 'sku-b' }];
  const old = PLANS.map((p) => p.price);
  for (const [name, table, pack, yes, no] of [
    ['셋', term, null, ['크몽에서 41,000원부터 구매', '12주 구성에 25,000원만 더해', '크몽에서 C 고르기'], []],
    ['하나', one, null, ['크몽에서 62,400원에 구매', '1년 62,400원', '한 주 약 1,200원', words_year().buy_lead_one], ['질문 3회', '두 구성', '세 구성', '12주', '24주']],
    ['둘', two, null, ['크몽에서 62,400원에 구매', '1:1 질문 3회(35,000원)를 더하면 모두 97,400원입니다.', words_year().buy_lead], ['세 구성', '셋 다', '12주', '24주']],
    ['따로파는둘', two.map(({ addon, ...p }) => p), null, ['97,400'], ['결제 화면 옵션']],
    ['시안둘', two, 'year', ['크몽에서 62,400원에 구매', '97,400'], ['세 구성', '12주', '24주', '값은 정하는 중']],
  ]) {
    const { code, html, log } = build(`구성-${name}`, { table, pack });
    assert.equal(code, 0, log);
    // 결제 시트는 홈페이지 결제가 열리기 전이라 닫힌 채 실려 있다. 보이는 쪽만 본다
    const page = html.replace(/<div class="sheet-scrim"[\s\S]*<\/aside>/, ''), text = textOf(page);
    assert.deepEqual([...page.matchAll(/<p class="price"><b>([\d,]+)<\/b>/g)].map((m) => m[1]), table.map((p) => won(p.price)), name);
    for (const s of yes) assert.ok(text.includes(s), `${name}에 없음: ${s}`);
    for (const s of no) assert.ok(!text.includes(s), `${name}에 남음: ${s}`);
    const book = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find((x) => x['@type'] === 'Book');
    assert.deepEqual(book.offers.map((o) => [o.price, o.sku]), table.map((p) => [String(p.price), p.sku]), name);
    assert.equal(new Set(book.offers.map((o) => o.name)).size, table.length, name);
    for (const n of old) assert.ok(!page.includes(String(n)) && !text.includes(won(n)), `${name}에 옛 값 ${n}`);
  }
  // 맞는 글이 없는 꼴과 값이 빈 구성은 짓지 않는다
  assert.match(build('구성-모르는꼴', { table: [{ weeks: 26, price: 49000, help: 0 }] }).log, /맞는 글이 없습니다/);
  assert.match(build('구성-빈값', { table: [{ weeks: 52, price: null, help: 0 }] }).log, /값이 비어 있는 구성/);
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--구성표', path.join(TMP, '구성-하나-구성.json')], { encoding: 'utf8' });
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
  assert.match(html, /<meta name="synk-visit-scope" content="excluded">/);
});

test('주간 글과 작업 폴더는 웹북 원본 그대로다', async () => {
  const { html } = build('kmong');
  const text = decode(html);
  const latest = json(path.join(MANUAL, 'data', 'patchnotes.json')).weeks.sort((a, b) => (a.week < b.week ? 1 : -1))[0];
  assert.match(html, new RegExp(`id="wt0"[^>]*aria-selected="true"[^>]*><time datetime="${latest.week}">`));
  for (const s of [latest.verdict.headline, latest.verdict.body, latest.waste.name, latest.waste.why, latest.waste.instead, latest.recipe.title, latest.recipe.when, latest.recipe.prompt]) assert.ok(text.includes(s), s.slice(0, 30));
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
