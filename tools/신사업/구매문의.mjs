// 기존 문의함과 자사몰 관리자 조회를 익명 건수로 요약. 원문, 주소, 주문번호와 개인별 답은 저장하거나 출력하지 않는다.
import { pathToFileURL } from 'node:url';
import workspace from '../작업실예약.js';
import { 문의목록 } from '../문의답장/실행.mjs';
import { publicCatalog } from '../../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';

export const offers = {
  name: { labels:['[한글 이름 선물 견적]','[Hangul name gift quote]'], legacy:/한글.{0,8}이름|이름.{0,8}(카드|선물|포스터)|korean name|hangul name|солонгос нэр|нэрээ|нэрийг/iu },
  hotel: { labels:['[호텔 프런트 교육 견적]','[Hotel front desk training quote]'], legacy:/호텔|숙박|hotel|буудал/iu }
};
const labels = {
  budget:['예산(통화 포함)','Budget (with currency)'],
  when:['희망 구매 시기','Purchase timing']
};
function field(text, key) {
  const match = text.split('\n').map(l=>l.trim()).filter(l=>labels[key].some(label=>l.startsWith(label+':')));
  return match.length===1 ? match[0].slice(match[0].indexOf(':')+1).trim() : '';
}
function filled(text) {
  const price = field(text,'budget'), when = field(text,'when');
  if (!/[1-9]/.test(price) || !/(?:[0-9만천억백]\s*(?:원|엔)(?=$|[\s,.~∼()/-]|대|입니|정도|선|부터|까지|내외|안팎|이하|미만|으로|에서|이상|쯤|예상|정도)|[₩$₮€£¥]|KRW|USD|MNT|төг|EUR|GBP|JPY|달러|투그릭|(?:^|[^a-z])(?:dollars?|won|tugriks?|togrogs?|yen|pounds?|euros?)\b)/i.test(price)
      || /미정|모름|무료|공짜|협의|unknown|undecided|\bfree\b|tbd|no budget|^(?:(?:[A-Z]{3}|[₩$₮€£¥])\s*)?[-−]\s*[\d$₩₮€£¥]|^(?:[₩$₮€£¥]|[A-Z]{3})?\s*0(?:\D|$)/i.test(price)) return false;
  if (!when || /미정|모름|모르|미확정|협의|언젠가|unknown|undecided|someday|tbd|not sure/i.test(when))return false;
  return /20\d\d|\d{1,2}\s*[./-]\s*\d{1,2}|(?:\d+|다음|이번|내|금|한|두|세)\s*(?:주|월|달|년|일|개월)|일주일|금주|올해|내년|(?:이번|다음|[1-4])\s*분기|즉시|바로|오늘|내일|모레|\b(?:asap|q[1-4]|days?|weeks?|months?|years?|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(when);
}
const result = () => ({mentions:0, requests:0, fieldsComplete:0, needsReview:0, qualified:0, contracts:0, payments:null});
const synthetic = address => /@(?:[^@]*\.)?(?:example\.(?:org|com|net)|test|example|invalid|localhost|synk\.im)$/i.test(address);
const day = s => typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;

export function summarize(rows) {
  if (!Array.isArray(rows)) throw new Error('문의 자료 없음');
  const out={rows:rows.length, eligible:0, name:result(), hotel:result()};
  const ids=new Set(), seen={name:new Set(),hotel:new Set()}, contracted={name:new Set(),hotel:new Set()};
  for (const r of rows) {
    const category=r.classification?.category;
    if (!r.id || ids.has(r.id) || r.classification?.isTest || ['test','privacy','solio-app'].includes(category)
      || ['privacy','other'].includes(r.salesPurpose?.decision) || r.salesPurpose?.suspected || r.consent===false) continue;
    const email=String(r.email||'').trim().toLowerCase();
    if(synthetic(email))continue;
    ids.add(r.id);
    const text=String(r.message||'').normalize('NFC').replaceAll('\r','').trim();
    if (/\[SYNK 기능 점검|실제 문의 아님|^\[TEST\]/im.test(text)) continue;
    out.eligible++;
    for(const [key,offer] of Object.entries(offers)){
      const o=out[key];
      if (!offer.labels.includes(text.split('\n')[0].trim())) {
        if(offer.legacy.test(text))o.mentions++;
        continue;
      }
      o.requests++;
      const complete=filled(text);
      if(complete)o.fieldsComplete++;
      if (r.salesPurpose?.decision!=='product' || r.salesPurpose?.eligible!==true
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        o.needsReview++;
        continue;
      }
      if (day(r.salesOutcome?.contract))contracted[key].add(email);
      if (complete)seen[key].add(email);
      else o.needsReview++;
    }
  }
  for (const key of Object.keys(offers)) {
    out[key].qualified=seen[key].size;
    out[key].contracts=contracted[key].size;
  }
  return out;
}

export function orders(data) {
  if(!Array.isArray(data?.orders))throw new Error('주문 자료 없음');
  const states={RESERVED:'reserved',PENDING_PAYMENT:'pending',PAID:'paid',REFUNDED:'refunded'};
  // 새로 팔지 않는 한국어 옛 구성도 넣는다. 이미 받은 예약과 결제를 예외로 빼지 않는다.
  const grouped=Object.fromEntries(publicCatalog(()=>true).flatMap(b=>b.plans.map(p=>[p.productId,{reserved:0,pending:0,paid:0,refunded:0}])));
  const ids=new Set();
  let exceptions=0;
  for (const o of data.orders) {
    if(o.isTest||o.test||synthetic(String(o.email||'').trim()))continue;
    if(!o.orderId||ids.has(o.orderId)||!Object.hasOwn(grouped,o.productId)||!Object.hasOwn(states,o.status)){
      exceptions++;continue;
    }
    ids.add(o.orderId);
    grouped[o.productId][states[o.status]]++;
  }
  return {grouped,exceptions,external:null};
}

export async function readDemand(connect=()=>workspace.connect()) {
  const ws=await connect();
  const inquiries = summarize(await 문의목록(ws));
  const direct = orders(await ws.get('/api/admin/book-orders'));
  return {at:new Date().toISOString(), inquiries,direct};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {console.log(JSON.stringify(await readDemand(),null,2));}
  catch {console.error('문의 또는 자사몰을 읽지 못했습니다. 수요 미확인.');process.exitCode=1;}
}
