// 자사몰 원장과 실제 표시를 대조한다. 구매자에게 판매처를 연결하며 주문과 결제는 각 상점에서만 한다.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { markets } from './첫시험.mjs';
import { publicCatalog } from '../../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';
import { COPY as ko } from '../../experiences/synk-ai-book/src/copy.mjs';
import { COPY as en } from '../../experiences/synk-ai-book/src/copy_en.mjs';
import { COPY as mn } from '../../experiences/synk-ai-book/src/copy_mn.mjs';

const source = JSON.parse(readFileSync(new URL('../../experiences/synk-ai-manual/src/data/channels.json', import.meta.url)));
const copy = { ko, en, mn };
export const liveURL = 'https://workspace.synk.im/api/store/books';
export const feedURL = 'https://synk.im/products/ai-manual.json';
const external = {
  gumroad: 'https://unmet.gumroad.com/l/vibe-coding-manual',
  whop: 'https://whop.com/synk-ef6a/practical-ai-vibe-coding-manual-rev-1-3'
};
class SourceMismatch extends Error {}
const check = (ok, reason) => { if (!ok) throw new SourceMismatch(reason); };
const sameLink = (a,b) => a === b || a === b + '/';

export function readPage(html) {
  check(/\bid=["']cmp-h["']/.test(html),'기간 비교표 위치 확인 필요');
  const books = [...html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .flatMap(m => JSON.parse(m[1])['@graph'] || []).filter(g => g['@type'] === 'Book');
  check(books.length === 1, '상점의 도서 식별 실패');
  const links = [...new Set([...html.matchAll(/\bhref="(https:\/\/(?:unmet\.gumroad\.com|whop\.com)\/[^"]*)"/g)].map(m => m[1]))];
  return { book: books[0], links };
}

export function readMarket(html) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replaceAll('&amp;', '&').trim().replace(/\s+/g,' ');
  return !!title && /^Practical AI & Vibe Coding Manual \(Rev 1\.3\)( \| Whop)?$/.test(title)
    && !/schema\.org\/(?:SoldOut|OutOfStock|Discontinued)|[>"]\s*(?:sold\s+out|out of stock|no longer for sale|not available)\s*[<"]/i.test(html)
    && /102[ -]page/i.test(html) && /11-file/i.test(html) && /12[ -]week/i.test(html) && /24[ -]week/i.test(html);
}

async function get(url, fetcher) {
  const response = await fetcher(url, {signal: AbortSignal.timeout(18000), cache:'no-store', redirect:'manual'});
  if (response.status >= 300 && response.status < 400 && url === external.whop &&
      new URL(response.headers.get('location'), url).href === url + '/') return get(url+'/', fetcher);
  check(response.ok && sameLink(response.url, url), '공개 주소 확인 실패 ' + new URL(url).hostname);
  return response.text();
}

// 한 호출의 값만 사용한다. 로컬 복사본이나 전날 파일로 대신하지 않는다.
export async function observe(fetcher = fetch) {
  const items = markets().variants;
  const [store,pages,sellers] = await Promise.all([
    get(liveURL, fetcher).then(JSON.parse),
    Promise.all(items.map(async v => [v.lang, readPage(await get(v.direct.listing, fetcher))])),
    Promise.all(Object.entries(external).map(async ([id,url]) => {
      try { return [id, readMarket(await get(url, fetcher))]; } catch { return [id,false]; }
    }))
  ]);
  return {store, pages:Object.fromEntries(pages), sellers:Object.fromEntries(sellers)};
}

export function build({store, pages, sellers}, {books=publicCatalog(), ledger=source}={}) {
  check(store?.version===1 && store.mode==='preorder_ready', '판매 상태 변경, 예약 안내 중지');
  const expected = markets(books,ledger);
  for (const item of ledger.channels.filter(c=>c.id in external)) {
    check(item.externalMarket===true && item.lang==='en','외부 판매처 언어 확인');
  }
  const observed = markets(store.books,ledger);
  const graph = expected.variants.map(v => {
    const {lang, title, edition, direct} = v, url=direct.listing;
    const current = observed.variants.find(b=>b.lang===lang);
    const page = pages[lang]?.book;
    check(current?.edition===edition && current.title===title && page?.url===url && page.inLanguage===lang &&
      page.name===title && page.offers?.length===2 && (v.pages || v.withheld?.measured) &&
      store.books.find(b=>b.lang===lang).kitCount===11, '판본 또는 표시 확인 필요 ' + lang);
    const offers = v.options.map(o => {
      const plan = copy[lang].plans.find(p=>p.productId===o.sku);
      const live = current.options.find(p=>p.sku===o.sku);
      const shown = page.offers.find(p=>p.sku===o.sku);
      check(plan && plan.price===o.price && live?.price===o.price && live.currency===o.currency &&
        live.weeks===o.weeks && shown?.price===String(o.price) && shown.priceCurrency===o.currency &&
        shown.url===url && (!shown.availability || shown.availability==='https://schema.org/PreOrder'), '옵션 불일치 ' + o.sku);
      return {'@type':'Offer', sku:o.sku, name:plan.name, price:String(o.price), priceCurrency:o.currency,
        availability:'https://schema.org/PreOrder', url:url+'#cmp-h', seller:{'@id':'https://synk.im/#org'}};
    });
    // 외부몰 링크는 언어판에만 연결한다. 자사 가격/기간으로 외부몰 결제 가능하다고 단정하지 않는다.
    const sameAs = v.channels.filter(c=>lang==='en' && c.status==='approved' && Object.hasOwn(external,c.channel)
      && c.listing===external[c.channel] && sellers[c.channel]===true && pages[lang].links.includes(c.listing)).map(c=>c.listing);
    return {'@type':'Book','@id':url+'#book', name:title,inLanguage:lang, bookEdition:edition,
      bookFormat:'https://schema.org/EBook',url,
      ...(v.pages && current.pages===v.pages ? {numberOfPages:v.pages}:{}),offers,...(sameAs.length?{sameAs}:{})};
  });
  return {'@context':'https://schema.org','@id':feedURL,'@graph':graph};
}

// 외부몰은 자체 옵션 선택 페이지까지, 자사몰은 고객이 해당 기간을 직접 확인하는 비교표까지 연결한다.
export function route(snapshot, {lang,currency,weeks,channel='direct'}, options) {
  try {
    const v = build(snapshot,options)['@graph'].find(b=>b.inLanguage===lang);
    if (!v) return null;
    if (channel!=='direct') {
      if (weeks!==undefined || currency!==undefined || !Object.hasOwn(external,channel) ||
          !v.sameAs?.includes(external[channel])) return null;
      return {channel, url:external[channel], status:'select-on-market'};
    }
    if (![12,24].includes(weeks)) return null;
    const offer=v.offers.find(o=>o.priceCurrency===currency && o.sku.endsWith('-'+weeks+'w'));
    return offer ? {channel, url:offer.url, sku:offer.sku, price:offer.price, currency, weeks, status:'preorder'} : null;
  } catch { return null; }
}

export const formatFeed = data => JSON.stringify(data,null,2)+'\n';
export async function audit(fetcher=fetch) {
  const fresh = build(await observe(fetcher));
  const text = await get(feedURL,fetcher);
  const links = fresh['@graph'].flatMap(v=>v.sameAs||[]);
  return {matches:JSON.stringify(fresh)===JSON.stringify(JSON.parse(text)),direct:fresh['@graph'].flatMap(v=>v.offers).length,
    markets:Object.keys(external).filter(k=>links.includes(external[k])),missing:Object.keys(external).filter(k=>!links.includes(external[k]))};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [action,lang,a,b] = process.argv.slice(2);
    if(action==='audit') {
      const result=await audit();
      console.log(JSON.stringify(result));
      if(!result.matches||result.missing.length)process.exitCode=2;
    } else if(action==='route') {
      const hit=route(await observe(),b ? {lang,currency:a,weeks:Number(b)} : {lang,channel:a});
      console.log(JSON.stringify(hit));
      if(!hit)process.exitCode=2;
    } else if(action==='export') {
      const data=build(await observe());
      if(data['@graph'].flatMap(b=>b.sameAs||[]).length!==Object.keys(external).length) {
        console.error('일부 외부 경로 보류. 유효 경로만 내보냅니다.');
        process.exitCode=2;
      }
      process.stdout.write(formatFeed(data));
    }
    else throw new SourceMismatch('audit | route en USD 12 | route en gumroad | export');
  } catch(error) {
    console.error('판매 경로 확인 중지',error instanceof SourceMismatch?error.message:error.name);
    process.exitCode=1;
  }
}
