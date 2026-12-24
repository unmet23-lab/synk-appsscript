import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markets, gift, catalog, practice, lookup, sample } from '../tools/신사업/첫시험.mjs';
import { publicCatalog } from '../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const channelFile = '../experiences/synk-ai-manual/src/data/channels.json';

test('판매처를 언어별로 한 번씩 나누고 외부 심사 중인 링크나 자사 가격을 섞지 않는다', () => {
  const original = read(channelFile);
  const { variants } = markets();
  const all = variants.flatMap(v => [v.direct, ...v.channels]);
  assert.deepEqual(all.map(r => r.channel).sort(), original.channels.map(c => c.id).sort());
  for (const v of variants) {
    assert.equal(v.direct.status, 'preorder');
    assert.equal(v.direct.lang, v.lang);
    for (const c of v.channels) {
      assert.equal(c.lang, v.lang);
      assert.ok(!('price' in c) && !('submissionId' in c) && !('note' in c));
      if (c.status !== 'approved') assert.equal(c.listing, null);
    }
  }
});

test('승인 전 판매처에 URL이 남아 있어도 공급하지 않는다', () => {
  const source = read(channelFile);
  const row = source.channels.find(c => c.externalMarket);
  row.status = 'pending';
  row.url = 'https://example.org/preview';
  assert.doesNotMatch(JSON.stringify(markets(undefined, source)), /example\.org/);
});

test('언어판 누락, 중복 SKU, 통화 혼선, 가격 누락, 잘못 연결한 판매처에서 중지한다', () => {
  const changes = [
    b => b.pop(), b => { b[0].lang = b[1].lang; }, b => { b[1].plans[0].productId = b[2].plans[0].productId; },
    b => { b[1].currency = 'KRW'; }, b => { b[1].plans[0].price = null; },
    b => { b[2].plans[1].weeks = 12; }, b => { b[0].plans = publicCatalog(() => true)[0].plans; }
  ];
  for (const change of changes) {
    const books = publicCatalog();
    change(books);
    assert.throws(() => markets(books));
  }
  const source = read(channelFile);
  source.channels.find(c => c.id === 'direct-en').url = 'https://synk.im/ai/book/mn/';
  assert.throws(() => markets(undefined, source));
});

test('실측과 다른 쪽수는 배포용 항목에서 빼고 차이를 대조표에만 남긴다', () => {
  const books = publicCatalog();
  books.find(b => b.lang === 'en').pages = 84;
  const market = markets(books);
  const v = market.variants.find(b => b.lang === 'en');
  assert.equal(v.withheld.measured, 102);
  const items = catalog(market)['@graph'].filter(o => o.inLanguage === 'en');
  assert.equal(items.length, 2);
  assert.ok(items.every(o => !('numberOfPages' in o)));
});

test('저장 후에도 언어와 기간이 구분되며 예약을 즉시 판매로 내지 않고, 크몽에서만 파는 한국어판은 예약 조건에 넣지 않는다', () => {
  const { commerce, catalog: feed } = JSON.parse(JSON.stringify(sample()));
  assert.deepEqual(commerce.variants.map(v => [v.lang, v.options.length]), [['ko', 0], ['en', 2], ['mn', 2]]);
  assert.equal(new Set(feed['@graph'].map(b => b.sku)).size, 4);
  for (const weeks of [12, 24, 52]) assert.equal(lookup(feed, { lang: 'ko', weeks, currency: 'KRW' }), null);
  assert.doesNotMatch(JSON.stringify(feed), /offers|BuyAction|InStock|gumroad|whop\.com/);
  for (const v of commerce.variants) for (const o of v.options) {
    const query = { lang: v.lang, weeks: o.weeks, currency: o.currency };
    assert.deepEqual(lookup(feed, query), {
      sku: o.sku, price: o.price, currency: o.currency, status: 'preorder', url: v.direct.listing
    });
    assert.equal(lookup(feed, { ...query, currency: 'XXX' }), null);
    assert.equal(lookup(feed, { ...query, weeks: 52 }), null);
  }
  feed['@graph'].push(feed['@graph'][0]);
  const { lang, options: [o] } = commerce.variants.find(v => v.lang === 'en');
  assert.equal(lookup(feed, { lang, weeks: o.weeks, currency: o.currency }), null);
});

test('받는 사람이 고른 표기로만 다시 분해하고 후보 밖의 표기는 쓰지 않는다', () => {
  assert.deepEqual(gift('Наран'), { state: 'choose', options: ['나란', '나랑'] });
  assert.deepEqual(gift('Наран', '나랑').letters[1].parts, ['ㄹ', 'ㅏ', 'ㅇ']);
  assert.equal(gift('Анужин').state, 'choose');
  assert.throws(() => gift('Наран', '나림'));
});

test('연락처, 감상과 빈값을 버리고 원문을 결과에 남기지 않는다', () => {
  for (const text of ['@sample', '1234', 'Nice video', '']) assert.deepEqual(gift(text), { state: 'skip' });
});

test('호텔 과제 두 개의 답과 선택지별 피드백이 원문에 있다', () => {
  const cases = practice();
  assert.deepEqual(cases.map(t => t.options.find(o => o.id === t.answer).label), ['1150호', '11시 50분 버스']);
  assert.ok(cases.every(t => t.options.length === 3 && t.options.every(o => o.feedback) && t.help && t.example));
});

test('교육용 시간표가 바뀌면 종전 답을 재사용하지 않는다', () => {
  const job = read('../experiences/path-vr/workday/jobs/hotel-front/job.json');
  job.scenes.find(s => s.id === 'checkout').steps.find(t => t.id === 'bus').tool.rows[1][1] = '약 90분';
  assert.throws(() => practice(job));
});
