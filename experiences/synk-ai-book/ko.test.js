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
const words_year = () => json(path.join(KO, 'book-ko-words-year.json'));
const ledger = json(path.join(MANUAL, 'data', 'channels.json'));
const KMONG = ledger.channels.find((c) => c.id === 'kmong').url;
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const textOf = (h) => decode(h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-book-ko-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

/** 판매처 원장을 바꿔 짓는다. 원본 원장은 건드리지 않는다. */
function build(name, { status, release, pack } = {}) {
  const file = path.join(TMP, `${name}.json`);
  const copy = structuredClone(ledger);
  for (const [id, s] of Object.entries(status || {})) copy.channels.find((c) => c.id === id).status = s;
  fs.writeFileSync(file, JSON.stringify(copy));
  const out = path.join(TMP, name);
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--원장', file, '--나갈곳', out, ...(release ? ['--출시', release] : []), ...(pack ? ['--구성', pack] : [])], { encoding: 'utf8' });
  const dir = path.join(out, 'ai', 'book');
  return { code: r.status, log: r.stdout + r.stderr, dir, html: r.status === 0 ? fs.readFileSync(path.join(dir, 'index.html'), 'utf8') : '' };
}
const heroBuy = (html) => html.match(/<a class="btn" [^>]*data-hero-buy>[^<]*<\/a>/)[0];
const plans = (html) => [...html.matchAll(/<article class="plan">[\s\S]*?<a class="btn" ([^>]*)>/g)].map((m) => m[1]);

test('홈페이지 결제가 열리기 전: 사는 단추는 모두 크몽이고, 값을 주지 않으면 사전예약으로 짓는다', () => {
  const { code, html, log } = build('kmong');
  assert.equal(code, 0, log);
  assert.ok(heroBuy(html).includes(`href="${KMONG}"`) && heroBuy(html).includes(words.cta_kmong));
  assert.equal(plans(html).length, 3);
  for (const a of plans(html)) assert.ok(a.includes(KMONG), a);
  assert.ok(html.includes('data-release="2027-02"') && textOf(html).includes(words.feb.hero_note));
});

test('홈페이지 결제가 열리면 원장의 상태 하나로 첫 단추가 뒤집힌다(52주는 크몽)', async () => {
  const { code, html, log } = build('direct', { status: { 'direct-ko': 'approved' }, release: 'now' });
  assert.equal(code, 0, log);
  assert.ok(heroBuy(html).includes('data-open-checkout') && heroBuy(html).includes(words.cta_direct));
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

test('매주 새 글 1년 시안: 유호님이 화면을 보시기 전이라 공개하는 자리에는 지어지지 않고, 따로 적지 않으면 지금 세 구성 그대로다', async () => {
  const now = build('plain');
  assert.equal(plans(now.html).length, 3);
  assert.ok(!now.html.includes('data-pack') && !now.html.includes('noindex') && !now.html.includes('hero-year'));
  const year = words_year();
  for (const s of [year.hero.line1, year.weekly_title, year.buy_title, year.plan1_for]) assert.ok(!textOf(now.html).includes(s), s);

  const { code, html, log, dir } = build('year', { pack: 'year' });
  assert.equal(code, 0, log);
  // 결제 시트는 홈페이지 결제가 열리기 전이라 닫힌 채 실려 있다. 보이는 쪽만 본다
  const text = textOf(html.replace(/<div class="sheet-scrim"[\s\S]*<\/aside>/, ''));
  assert.deepEqual([...html.matchAll(/<article class="plan[^"]*">[\s\S]*?<p class="price"><b>([\d,]+)<\/b>/g)].map((m) => m[1]), ['59,000', '99,000']);
  assert.ok(!text.includes('39,000') && html.includes('<meta name="robots" content="noindex,nofollow">'));
  assert.ok(html.indexOf('id="weekly"') < html.indexOf('id="peek"'));
  assert.ok(fs.existsSync(path.join(dir, 'hero-year-wide.webp')) && !fs.existsSync(path.join(dir, 'hero-wide.webp')));
  // 요일은 약속하지 않고, 책이 매주 바뀐다거나 값을 깎아 준다고 읽히는 말이 없다
  const { yearWords } = await import('./src/ko/text.mjs');
  const said = [];
  (function walk(v) { if (typeof v === 'string') { if (text.includes(v)) said.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(yearWords('2027-02'));
  assert.ok(said.length > 50, String(said.length));
  for (const s of said) assert.doesNotMatch(s, /월요일|12주|24주|할인|정가|원래 (?:값|가격)|한정|책이 매주|매주 바뀌는 책/, s);
  // 나갈 곳을 적지 않으면 공개하는 dist/가 되므로 짓지 않는다
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--구성', 'year'], { encoding: 'utf8' });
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
