// node --test experiences/synk-home-v2/solio-consult.test.mjs
// 솔리오 쪽의 「내 상품으로 바꿔 보기」와 「유료 맞춤 설정」이 온전히 들어 있고, 앞서 있던 칸들의 주소와 길이 이어지는지 본다.
// 누르고 접수하는 일은 solio-my-shop-check.cjs가 브라우저로 보고, 보내는 글은 solio-ask.test.mjs가 본다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { FORM } from './public/shift/solio/ask.mjs';

const read = (name) => readFileSync(new URL(`./public/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const mark = (name) => createHash('sha256').update(read(name)).digest('hex').slice(0, 12);
const html = read('shift/solio/index.html');
const area = (id) => html.match(new RegExp(`<section\\b[^>]*id="${id}"[^>]*>[\\s\\S]*?</section>`))[0];
const ask = (id) => html.match(new RegExp(`<details\\b[^>]*id="${id}"[^>]*>[\\s\\S]*?</details>`))[0];
const count = (text, piece) => text.split(piece).length - 1;

test('밖에서 들어오는 옛 주소가 한 번씩 남아 있고, 견적과 상담 주소는 새 구역에 닿는다', () => {
  for (const id of ['solio-trial', 'solio-cake', 'solio-ledger', 'solio-practice', 'synk-id', 'platform', 'my-shop', 'solio-consult', 'other-work', 'setup-example']) assert.equal(count(html, `id="${id}"`), 1, id);
  for (const [id, home] of [['solio-quote', 'my-shop'], ['own-quote', 'my-shop'], ['solio-inquiry', 'solio-consult'], ['solio-workshop', 'solio-consult'], ['solio-fit', 'solio-consult']]) {
    assert.equal(count(html, `id="${id}"`), 1, id);
    assert.ok(area(home).includes(`id="${id}"`), `#${id}는 ${home}에 닿는다`);
  }
  assert.ok(area('my-shop').includes('href="#solio-consult"'));
  assert.ok(html.indexOf('id="my-shop"') < html.indexOf('id="solio-consult"'));
});

test('다섯 업종을 모두 고를 수 있고, 값을 고치는 자리는 어디로도 보내지 않는다', () => {
  const mine = area('my-shop');
  assert.deepEqual([...mine.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]), ['cake', 'flower', 'nail', 'photo', 'cup']);
  assert.match(mine, /<form class="q-vals" method="dialog"/);
  assert.doesNotMatch(mine, /\baction=/);
  assert.match(mine, /data-app href="synk-solio:open"/);
});

test('손님이 적은 상품과 이메일이 보이는 두 구역은 화면 기록에서 가린다', () => {
  for (const id of ['my-shop', 'solio-consult']) assert.match(area(id), /^<section\b[^>]*\bdata-clarity-mask="true"/, id);
});

test('상담 신청은 문의 폼의 칸 이름과 동의 글을 그대로 쓰고, 값과 약속을 신청 전에 보여 준다', () => {
  const care = area('solio-consult');
  assert.ok(care.includes(`action="${FORM.action}"`));
  for (const k of ['type', 'email', 'body', 'consent']) assert.equal(count(care, `name="${FORM[k]}"`), 1, k);
  for (const k of ['typeValue', 'consentValue']) assert.ok(care.includes(`value="${FORM[k]}"`), k);
  assert.doesNotMatch(care, /id="ask-agree"[^>]*\bchecked/, '동의는 손님이 직접 누른다');
  // 스크립트가 안 뜬 때는 브라우저가 이메일과 동의를 확인하고 막는다
  for (const id of ['ask-email', 'ask-agree']) assert.match(care, new RegExp(`id="${id}"[^>]*\\brequired\\b`), id);
  assert.doesNotMatch(care, /novalidate/);
  const shown = care.slice(0, care.indexOf('type="submit"'));
  for (const said of ['49만 원', '1회 비용입니다', 'Windows PC 1대', '세금과 총액, 지원 기간, 작업 범위는 시작 전에 서면으로 정합니다', '상담을 신청할 때는 결제하지 않습니다']) assert.ok(shown.includes(said), said);
  assert.ok(shown.includes('href="/privacy/#website-contact"'));
  assert.doesNotMatch(html, /href="[^"]*checkout\//, '결제로 바로 가는 길은 없다');
});

test('상담 신청은 2027년 1월 4일 0시부터 받고, 그날이 되면 시작일 안내가 저절로 걷힌다', () => {
  const day = '2027-01-04T00:00:00+09:00', en = read('en/shift/index.html');
  // 쪽에 든 짧은 스크립트만 시계를 바꿔 돌려 본다
  const run = (page, at) => {
    const later = [...page.matchAll(/<(\w+)(?: [^<>]*)? data-from[ >]/g)].map(([, tag]) => ({ tag, hidden: false })), notes = [...page.matchAll(/<\w+(?: [^<>]*?)? data-until="([^"]+)"/g)].map(([, until]) => ({ until, gone: false, remove() { this.gone = true; } }));
    const document = { querySelectorAll: (s) => ({ '[data-until]': notes, '[data-from]': later })[s] };
    class Clock extends Date { static now() { return Date.parse(at); } }
    for (const [, code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (code.includes('2027-01-04')) runInNewContext(code, { document, Date: Clock });
    return { hidden: later.filter((n) => n.hidden).map((n) => n.tag), left: notes.filter((n) => !n.gone).length, days: [...new Set(notes.map((n) => n.until))] };
  };
  assert.deepEqual(run(html, '2027-01-03T23:59:59+09:00'), { hidden: ['p', 'div', 'a', 'form'], left: 5, days: [day] });
  assert.deepEqual(run(html, day), { hidden: [], left: 0, days: [day] });
  assert.deepEqual(run(en, '2027-01-03T23:59:59+09:00'), { hidden: [], left: 1, days: [day] });
  assert.deepEqual(run(en, day), { hidden: [], left: 0, days: [day] });
  // 시작일은 걷히는 자리에만 적는다
  assert.match(area('solio-consult'), /<div class="q-soon" data-until="[^"]+">[\s\S]*상담 신청은 2027년[\s\S]*1월 4일 월요일부터[\s\S]*href="#solio-trial"/);
  for (const id of ['other-work', 'setup-example']) assert.match(ask(id), /<span data-until="[^"]+">[^<]*1월 4일 월요일부터[^<]*<\/span>/, id);
  assert.match(html, /id="trial-complete"[\s\S]*?<p class="cw-complete-text" data-from>[\s\S]*?상담 칸에 적힙니다[\s\S]*?id="trial-use"[^>]* data-from>[\s\S]*?data-until="[^"]+">유료 맞춤 설정 상담 신청은 2027년[\s\S]*?href="#platform" data-until/, '체험을 마친 안내도 그날 전에는 숨은 상담 칸을 말하지 않는다');
  assert.equal(count(html, '1월 4일'), 4);
  assert.match(en, /<p class="soon" data-until="[^"]+"[^>]*>.*January 4, 2027.*<\/p>/);
  assert.equal(count(en, 'January 4'), 1);
  for (const page of [html, en]) assert.doesNotMatch(page, /현재는 상담만|지금은 결제 없이|currently take inquiries/);
});

test('주문 업무가 아닌 세 업무는 자주 묻는 질문에서 메일이나 문의 양식으로 이어진다', () => {
  const work = ask('other-work');
  const links = [...work.matchAll(/<a\b[^>]*\bdata-solio-task="([^"]+)"[^>]*>/g)];
  assert.deepEqual(links.map((m) => m[1]), ['setup', 'marketing', 'company']);
  const subjects = ['업무용 AI 환경 초기 설정', '홍보 글과 고객 답장 초안', '기업 업무 자동화'];
  for (const [i, [tag, task]] of links.entries()) {
    assert.match(tag, /class="[^"]*\bsc-link\b/);
    const url = new URL(tag.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
    assert.equal(url.protocol + url.pathname, 'mailto:hello@synk.im');
    assert.equal(url.searchParams.get('subject'), `솔리오 ${subjects[i]} 문의`);
    assert.deepEqual([...url.searchParams.keys()], task === 'setup' ? ['subject', 'body'] : ['subject']);
    if (task !== 'setup') continue;
    const body = url.searchParams.get('body');
    assert.match(body, /막히는 점 한 줄/);
    assert.match(body, /공개 공고 링크 한 개.*공고 검토일 때만/);
    assert.match(body, /\r\n/);
    for (const term of ['개인정보', '원본', '계정']) assert.ok(body.includes(term), term);
  }
  assert.match(work, /class="sc-alt"[\s\S]*?href="https:\/\/docs\.google\.com\/forms\/d\/e\/[^"]+\/viewform"/);
  assert.match(work, /일회성 구축은 월 구독과 별개입니다[\s\S]*이 메일 상담도 2027년 1월 4일 월요일부터 시작합니다/);
  assert.doesNotMatch(work, /<(?:form|script|iframe|input)\b/i);
});

test('초기 설정 예시는 원문 공고와 한계를 같은 자리에서 보여 준다', () => {
  const example = ask('setup-example'), said = example.replace(/<[^>]+>/g, ''); // 줄 묶음 같은 꼬리표를 걷고 글만 본다
  assert.match(example, /href="https:\/\/www\.bizinfo\.go\.kr\/[^"]+PBLN_000000000125648"/);
  for (const words of ['가상 도예 공방', '접수 마감', '유료', '자동 자격 판정이나 선정 보장은 아닙니다', '주최 측에 직접 확인', 'SHIFT · AI 업무 자동화']) assert.ok(said.includes(words), words);
  assert.ok(example.includes('href="#other-work"'), '예시가 가리키는 업무는 바로 위 질문에 있다');
});

test('손님이 모루의 색을 바꾸면 틀린 말이 되니, 장면 설명에는 고를 수 있는 색의 이름을 넣지 않는다', () => {
  const moru = area('moru'), colors = [...moru.matchAll(/data-c="\w+" aria-pressed="\w+">(?:<[^>]+>)*([가-힣]+)/g)].map((m) => m[1]);
  assert.equal(colors.length, 4);
  for (const [, alt] of moru.matchAll(/\balt="([^"]+)"/g)) for (const c of colors) assert.ok(!alt.includes(c), `${c}: ${alt}`);
});

test('쪽이 부르는 파일의 지문이 지금 파일과 같고, 걷어 낸 옛 견적 계산기는 부르지 않는다', () => {
  for (const name of ['shift/solio/my-shop.css', 'shift/solio/my-shop.mjs', 'shift/solio/daily.js', 'shift/solio/workshop.css', 'shift/solio/workshop.mjs', 'shift/solio/practice.mjs', 'assets/v13/solio.css', 'assets/v13/solio.js', 'assets/v13/office-live.css', 'assets/v13/office-live.js']) assert.equal(count(html, `/${name}?v=${mark(name)}"`), 1, name);
  assert.ok(read('shift/solio/my-shop.mjs').includes(`./ask.mjs?v=${mark('shift/solio/ask.mjs')}'`));
  assert.ok(read('shift/solio/daily.js').includes("'solio:asked'"), '접수를 방문 집계가 센다');
  assert.doesNotMatch(html, /own-quote\.(?:css|mjs)/);
});
