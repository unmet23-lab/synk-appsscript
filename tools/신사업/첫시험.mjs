// 네 사업의 사내 견본. 외부 호출, 주문, 게시, 고객 원문 입력 경로가 없다.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { publicCatalog } from '../../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';
import * as ko from '../../experiences/synk-ai-book/src/copy.mjs';
import * as en from '../../experiences/synk-ai-book/src/copy_en.mjs';
import * as mn from '../../experiences/synk-ai-book/src/copy_mn.mjs';
import { validateJob } from '../../experiences/path-vr/workday/engine/job-schema.mjs';
import names from '../lib/다국어이름한글.js';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const storefronts = { ko, en, mn };
const check = (ok, why) => { if (!ok) throw new Error(why); };
const ledger = read('../../experiences/synk-ai-manual/src/data/channels.json');
const hotel = read('../../experiences/path-vr/workday/jobs/hotel-front/job.json');

// 2026-12-14 보관함의 개정 1.3 자체결제용 PDF 실측. 다른 판에 옮겨 쓰지 않는다.
const pages = new Map([['개정 1.3판', 84], ['English Edition Rev 1.3', 102], ['Монгол хэвлэл 1.3', 114]]);

// 자사몰이 주문을 받는 이용 기간(주). 한국어판은 크몽에서만 판다(유호님 12-22). 옛 12주와 24주가 상품표에 다시 보이면 멈춘다.
const terms = { ko: [], en: [12, 24], mn: [12, 24] };

export function markets(books = publicCatalog(), source = ledger) {
  check(source.bookId === 'ai-manual-v1' && source.version === 1, '판매처 원장 확인 필요');
  check(books.length === 3 && new Set(books.map(b => b.lang)).size === 3, '언어판 누락 또는 중복');
  const seen = new Set();
  const routes = source.channels.map(c => {
    check(typeof c.id === 'string' && c.id && !seen.has(c.id) && Object.hasOwn(storefronts, c.lang), '판매처 중복 또는 언어 불명');
    seen.add(c.id);
    const external = c.externalMarket === true;
    const listed = external && c.status === 'approved' && validLink(c.url);
    // 외부 승인과 실구매는 별개다. 외부 SKU, 가격, 재고를 자사 옵션에서 복사하지 않는다.
    const review = external && (listed || ['pending', 'planned'].includes(c.status));
    check(review || (c.externalMarket === false && c.id === 'direct-' + c.lang &&
      c.status === 'preorder' && c.url === storefronts[c.lang].LOCALE.canonical), '판매 조건 재확인 필요 ' + c.id);
    return { channel: c.id, lang: c.lang, status: c.status, external,
      listing: listed || !external ? c.url : null };
  });
  const variants = books.map(book => {
    const { lang, bookId, currency, title, edition, plans } = book;
    const { LOCALE, UI } = storefronts[lang];
    const direct = routes.find(r => !r.external && r.lang === lang);
    check(direct && LOCALE.bookId === bookId && LOCALE.currency === currency &&
      UI.title.split(' | ')[0] === title && UI.description, '자사몰과 원장 불일치 ' + lang);
    check(plans.length === terms[lang].length && terms[lang].every(w => plans.some(p => p.weeks === w)), '기간 확인 필요 ' + lang);
    const options = plans.map(p => {
      const sku = bookId.replace(/-v1$/, '') + '-' + p.weeks + 'w';
      check(p.productId === sku && Number.isSafeInteger(p.price) && p.price > 0, '상품 식별자 또는 가격 확인 필요');
      return { sku, weeks: p.weeks, price: p.price, currency };
    });
    const verified = pages.get(edition);
    return { lang, title, edition, description: UI.description, direct, options,
      channels: routes.filter(r => r.lang === lang && r.external),
      ...(verified === book.pages && verified ? { pages: verified } :
        { withheld: { field: 'pages', source: book.pages, measured: verified ?? null, asOf: '2026-12-14' } }) };
  });
  return { scope: 'internal-only', ledgerDate: source.updatedAt, variants };
}

function validLink(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}

// 공급 전 로컬 대조용. 비구속 예약과 결제 가능 여부를 섞지 않도록 판매 제안(Offer)은 내보내지 않는다.
export function catalog(market) {
  const items = market.variants.flatMap(v => v.options.map(o => ({
    '@type': ['Book', 'Product'], inLanguage: v.lang, name: v.title,
    bookEdition: v.edition, sku: o.sku, url: v.direct.listing,
    ...(v.pages ? { numberOfPages: v.pages } : {}),
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'webbookWeeks', value: o.weeks },
      { '@type': 'PropertyValue', name: 'reservationPrice', value: o.price, unitText: o.currency },
      { '@type': 'PropertyValue', name: 'channelStatus', value: v.direct.status }
    ]
  })));
  return { '@context': 'https://schema.org', '@graph': items };
}

// 소비자 쪽에서 JSON-LD만 읽어 조건에 맞는 자사 예약안을 찾는 왕복 시험이다.
export function lookup(feed, { lang, weeks, currency }) {
  const matches = feed['@graph'].flatMap(item => {
    if (item.inLanguage !== lang) return [];
    const find = key => item.additionalProperty.find(p => p.name === key);
    const price = find('reservationPrice');
    if (find('webbookWeeks')?.value !== weeks || price?.unitText !== currency ||
        find('channelStatus')?.value !== 'preorder') return [];
    return [{ sku: item.sku, price: price.value, currency, status: 'preorder', url: item.url }];
  });
  return matches.length === 1 ? matches[0] : null;
}

// 사전 후보도 사용자 선택 전에는 확정하지 않는다. 선택한 후보로 자모를 다시 조립한다.
export function gift(raw, selected) {
  const result = names.변환하기(raw, { 언어: 'mn' });
  if (!result.허용 || result.이름 !== raw || !/^[А-Яа-яЁёӨөҮү-]{1,18}$/u.test(raw)) return { state: 'skip' };
  if (selected === undefined) return { state: 'choose', options: result.후보 };
  check(result.후보.includes(selected) && /^[가-힣]{1,8}$/u.test(selected), '표기 확인 필요');
  const letters = names.음절분해(selected).map(({ 음절, 초성, 중성, 종성 }) => ({
    syllable: 음절, parts: [초성, 중성, 종성].filter(Boolean)
  }));
  return { state: 'proof', name: raw, selected, letters };
}

export function practice(job = hotel) {
  const result = validateJob(job);
  check(result.ok, result.errors.join('\n'));
  const steps = job.scenes.find(s => s.id === 'checkout').steps;
  const byId = id => steps.find(s => s.id === id);
  // 정답은 선배 대사나 선택지 순서에서 유추하지 않는다. 연습용 두 장면의 확인표를 대조한다.
  return [['minibar', 'r1150', 'bill'], ['bus', 'at-1150', 'bus-tell']].map(([id, answer, sayId]) => {
    const t = byId(id), next = byId(sayId);
    const options = t.options.map(o => ({ id: o.id, label: o.label, feedback: o.then[0].text }));
    const expected = id === 'minibar' ? '1150호' : '11시 50분 버스';
    const rows = t.tool.rows;
    const fits = id === 'minibar'
      ? rows.length === 3 && rows[2][0] === expected && rows[2][1] === '맥주 2' &&
        rows[1][0] === '1105호' && rows[1][1] === '사용 없음'
      : rows.length === 2 && rows[0][1] === '11:20 · 11:50 · 12:20 · 12:50' && rows[1][1] === '약 50분';
    check(fits && options.length === 3 && options.find(o => o.id === answer)?.label === expected &&
      options.every(o => o.feedback) && next.example && t.hint.mn, '현장 자료와 답 대조 필요');
    return { id, question: t.prompt, tool: t.tool, options, answer,
      task: next.prompt, example: next.example, help: t.hint.mn };
  });
}

export function sample() {
  const commerce = markets();
  return { commerce, card: gift('Анужин', '아누진'), training: practice(), catalog: catalog(commerce) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outputs = sample();
  const part = process.argv[2];
  check(!part || Object.hasOwn(outputs, part), 'commerce | card | training | catalog');
  console.log(JSON.stringify(part ? outputs[part] : outputs, null, 2));
}
