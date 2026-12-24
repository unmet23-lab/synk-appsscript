// 자사몰 원장과 실제 표시를 대조한다. 구매자에게 판매처를 연결하며 주문과 결제는 각 상점에서만 한다.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import { markets } from './첫시험.mjs';
import { publicCatalog } from '../../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';
import { PLANS, UI, wordsFor, SALE, planKind } from '../../experiences/synk-ai-book/src/ko/text.mjs';
import { yearName } from '../../experiences/synk-ai-book/src/ko/page.mjs';
import { COPY as en } from '../../experiences/synk-ai-book/src/copy_en.mjs';
import { COPY as mn } from '../../experiences/synk-ai-book/src/copy_mn.mjs';

const source = JSON.parse(readFileSync(new URL('../../experiences/synk-ai-manual/src/data/channels.json', import.meta.url)));
const copy = { en, mn };
export const liveURL = 'https://workspace.synk.im/api/store/books';
export const feedURL = 'https://synk.im/products/ai-manual.json';
const kmongURL = 'https://kmong.com/gig/899460';
const external = {
  gumroad: 'https://unmet.gumroad.com/l/vibe-coding-manual',
  whop: 'https://whop.com/synk-ef6a/practical-ai-vibe-coding-manual-rev-1-3'
};
class SourceMismatch extends Error {}
const check = (ok, reason) => { if (!ok) throw new SourceMismatch(reason); };
const sameLink = (a,b) => a === b || a === b + '/';

const HTML_NS = 'http://www.w3.org/1999/xhtml';
const INERT_TAGS = new Set(['template', 'noscript']);
const NON_RENDERED_TAGS = new Set(['style', 'title', 'meta', 'link', 'base', 'noframes', 'noembed', 'datalist', 'param', 'source', 'track']);
const attr = (node, name) => node.attrs?.find(a => !a.namespace && a.name === name)?.value;

const hidden = node => (node.tagName === 'dialog' && attr(node,'open') === undefined) ||
  attr(node,'hidden') !== undefined ||
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!important\s*)?(?:;|$)/i.test(attr(node,'style') || '');
const inactive = node => ['inert','disabled'].some(k => attr(node,k) !== undefined) ||
  ['aria-hidden','aria-disabled'].some(k => attr(node,k)?.trim().toLowerCase() === 'true') ||
  /(?:^|;)\s*pointer-events\s*:\s*none\s*(?:!important\s*)?(?:;|$)/i.test(attr(node,'style') || '');
function purchaseLink(href, vendor, text) {
  if (vendor === 'kmong') return true;
  if (href === '#buy' || href === '#cmp-h') return false;
  let url;
  try { url = new URL(href, 'https://synk.im/ai/book/'); } catch { return true; }
  if (/(^|\.)kmong\.com$/i.test(url.hostname) && /^\/gig(?:\/|$)/i.test(url.pathname)) return true;
  if (/도움말|자주 묻는 질문|FAQ/i.test(text)) return false;
  return /구매/.test(text) && (url.origin !== 'https://synk.im' || /크몽|구매하기/.test(text));
}
function visibleText(node) {
  if (node.nodeName === '#text') return node.value;
  if (hidden(node) || ['script','style','noscript','template'].includes(node.tagName)) return '';
  return (node.childNodes || []).map(visibleText).join('');
}

export function readPage(html) {
  const doc = parse(html);
  let anchors = 0, visibleAnchor = false;
  const scripts = [], storeButtons = [], cards = [], marketLinks = new Set();
  // 문서의 첫 번째 같은 id가 이동 대상이다. 숨은 요소도 중복으로 세되 template 안은 문서에 포함되지 않는다.
  const walk = (node, visible = true, inComparison = false, card = null, active = true) => {
    if (node.tagName) {
      const tag = node.tagName, htmlElement = node.namespaceURI === HTML_NS;
      const target = attr(node, 'id') === 'cmp-h';
      if (target) anchors++;
      if (htmlElement && tag === 'script' && attr(node, 'src') === undefined &&
          attr(node, 'type')?.trim().toLowerCase() === 'application/ld+json') {
        scripts.push((node.childNodes || []).filter(n => n.nodeName === '#text').map(n => n.value).join(''));
      }
      visible = visible && htmlElement && tag !== 'head' && tag !== 'script' &&
        !INERT_TAGS.has(tag) && !NON_RENDERED_TAGS.has(tag) && !hidden(node);
      active = active && visible && !inactive(node);
      if (active && target) visibleAnchor = true;
      inComparison = inComparison || target;
      if (visible && inComparison && tag === 'article') {
        card = { titles:[], prices:[], buttons:[] };
        cards.push(card);
      }
      if (visible && card && tag === 'h3') card.titles.push(visibleText(node).trim());
      if (visible && card && (tag === 'p' || tag === 'div' || tag === 'span' || attr(node, 'class')?.split(/\s+/).includes('price'))) {
        const value = visibleText(node).trim();
        if (attr(node, 'class')?.split(/\s+/).includes('price') || /^[0-9,]+\s*원$/.test(value)) card.prices.push(value);
      }
      if (htmlElement && tag === 'a') {
        const href = attr(node, 'href') || '', vendor = attr(node, 'data-store');
        const text = visibleText(node).trim();
        const purchase = purchaseLink(href, vendor, text);
        if (visible && purchase) storeButtons.push(href);
        if (active && card && (vendor || purchase)) card.buttons.push({vendor, href, text});
        if (visible && /^https:\/\/(?:unmet\.gumroad\.com|whop\.com)\//.test(href)) marketLinks.add(href);
      }
    }
    for (const child of node.childNodes || []) walk(child, visible, inComparison, card, active);
  };
  walk(doc);
  check(anchors === 1 && visibleAnchor, '기간 비교표 위치 확인 필요');
  const books = scripts.flatMap(text => {
    const d = JSON.parse(text);
    return Array.isArray(d) ? d : d?.['@graph'] || [d];
  }).filter(g => g?.['@type'] === 'Book');
  check(books.length === 1, '상점의 도서 식별 실패');
  if (books[0].inLanguage === 'ko') {
    const names = PLANS.map(p => yearName(UI, p));
    const displayed = wordsFor(SALE.release);
    const labels = PLANS.map((_, i) => displayed[`plan${i + 1}_btn`]);
    check(cards.length === PLANS.length && cards.every(({titles,prices,buttons},i) =>
      titles.length === 1 && titles[0] === names[i] && titles[0] === books[0].offers?.[i]?.name &&
      prices.length === 1 && prices[0] === Number(books[0].offers[i].price).toLocaleString('ko-KR') + '원' &&
      buttons.length === 1 && buttons[0].vendor === 'kmong' && buttons[0].href === kmongURL &&
      buttons[0].text === labels[i]) && storeButtons.every(href => href === kmongURL),
      '한국어 구성과 가격, 크몽 구매 링크 확인 필요');
  }
  return { book: books[0], links: [...marketLinks] };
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

export function build({store, pages, sellers}, {books=publicCatalog(), ledger=source, plans=PLANS}={}) {
  check(store?.version===1 && store.mode==='preorder_ready', '판매 상태 변경, 예약 안내 중지');
  // 한국어판은 크몽에서만 판다(유호님 12-22). 회사 서버 상품표에 한국어 구성이 보이면 서버가 옛 판이다.
  const koPlans = Array.isArray(store.books) ? store.books.find(b=>b?.lang==='ko')?.plans : null;
  check(Array.isArray(koPlans), '회사 서버 상품표에서 한국어판을 읽지 못함');
  check(koPlans.length===0, '회사 서버 상품표에 한국어 구성이 남아 있음 ('+koPlans.map(p=>p?.productId||'번호 없는 구성').join(', ')+')');
  const expected = markets(books,ledger);
  for (const item of ledger.channels.filter(c=>c.id in external)) {
    check(item.externalMarket===true && item.lang==='en','외부 판매처 언어 확인');
  }
  const kmongs = ledger.channels.filter(c=>c.id==='kmong');
  check(kmongs.length===1, '크몽 판매처 확인 필요');
  const kmong = kmongs[0];
  check(kmong.externalMarket===true && kmong.status==='approved' && kmong.lang==='ko' && kmong.url===kmongURL, '크몽 판매처 조건 불일치');
  const koSpecs = [{kmong:'STANDARD', help:0}, {kmong:'DELUXE', help:3}, {kmong:'PREMIUM', help:3, share:1}];
  check(SALE.release==='now' && Array.isArray(plans) && plans.length===koSpecs.length &&
    plans.every((p,i)=>p && typeof p==='object' && p.weeks===52 && p.productId===null &&
      Number.isSafeInteger(p.price) && p.price>0 && p.kmong===koSpecs[i].kmong && p.help===koSpecs[i].help &&
      p.share===koSpecs[i].share && p.addon===undefined) &&
    planKind(plans)==='year', '한국어 판매 구성 확인 필요');
  const observed = markets(store.books,ledger);
  const graph = expected.variants.map(v => {
    const {lang, title, edition, direct} = v, url=direct.listing;
    const current = observed.variants.find(b=>b.lang===lang);
    const page = pages[lang]?.book;
    check(current?.edition===edition && current.title===title && page?.url===url && page.inLanguage===lang &&
      page.name===title && Array.isArray(page.offers) && page.offers.length===(lang==='ko' ? plans.length : 2) && (v.pages || v.withheld?.measured) &&
      store.books.find(b=>b.lang===lang).kitCount===11, '판본 또는 표시 확인 필요 ' + lang);
    let offers;
    if (lang==='ko') {
      const used = new Set();
      offers = plans.map(p => {
        const name = yearName(UI, p);
        check(typeof name==='string' && name.length>0 && !name.includes('{회}'), '한국어 구성 이름 확인 필요');
        const matches = page.offers.filter(shown =>
          shown?.['@type']==='Offer' && shown.name===name && shown.price===String(p.price) &&
          shown.priceCurrency==='KRW' && shown.url===kmong.url &&
          shown.availability==='https://schema.org/InStock' && !('sku' in shown)
        );
        check(matches.length===1 && !used.has(matches[0]), '한국어 표시 옵션 불일치 ' + name);
        used.add(matches[0]);
        const shown = matches[0];
        return {'@type':'Offer', name:shown.name, url:url+'#cmp-h'};
      });
      check(used.size===page.offers.length, '한국어 표시 옵션 수 불일치');
    } else {
      offers = v.options.map(o => {
        const plan = copy[lang].plans.find(p=>p.productId===o.sku);
        const live = current.options.find(p=>p.sku===o.sku);
        const shown = page.offers.find(p=>p.sku===o.sku);
        check(plan && plan.price===o.price && live?.price===o.price && live.currency===o.currency &&
          live.weeks===o.weeks && shown?.price===String(o.price) && shown.priceCurrency===o.currency &&
          shown.url===url && (!shown.availability || shown.availability==='https://schema.org/PreOrder'), '옵션 불일치 ' + o.sku);
        return {'@type':'Offer', sku:o.sku, name:plan.name, price:String(o.price), priceCurrency:o.currency,
          availability:'https://schema.org/PreOrder', url:url+'#cmp-h', seller:{'@id':'https://synk.im/#org'}};
      });
    }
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
    if (lang==='ko') {
      const plans = options?.plans ?? PLANS;
      if (currency!=='KRW' || weeks!==52) return null;
      if (!plans.every(p=>p.weeks===weeks) || v.offers.length!==plans.length || !v.offers.every(o=>o.url===v.url+'#cmp-h')) return null;
      return {url:v.url+'#cmp-h', status:'compare'};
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
