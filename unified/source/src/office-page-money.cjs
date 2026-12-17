'use strict';

function fold(value) {
  return String(value ?? '').normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/gu, '')
    .replace(/&nbsp;/gi, ' ').replace(/[‘’]/gu, "'").replace(/[“”]/gu, '"').replace(/\s+/gu, ' ').trim();
}

const numeric = String.raw`(?:\d{1,3}(?:,\d{3}){1,4}|\d{1,13})`;
const thousands = numeric + String.raw`(?:\s*천(?:\s*${numeric})?)?`;
const tenThousands = numeric + String.raw`\s*만(?:\s*${thousands})?`;
const lowerAmount = `(?:${tenThousands}|${thousands})`;
const amount = `(?:${numeric}\\s*억(?:\\s*${lowerAmount})?|${lowerAmount})`;
const won = amount + String.raw`(?:\.0+)?`;
const money = new RegExp(String.raw`(?<![\d.,])(?:₩\s*(${won})(?:\s*원)?|(${won})\s*원)(?!\d|[.,]\d)`, 'gu');
const saleLabel = /(?:할인가|판매가|특가|혜택가|최종가)(?:격)?\s*[:：]?\s*$/u;
const particle = /(?:[은는이가을를도만]|(?:으)?로(?:는|도)?|에(?:는|도)?)?/.source;
const feeName = /(?:배송비|택배비)/.source + particle + /\s*[:：]?\s*/.source;
const feePrefix = new RegExp(feeName + '$','u');
const feeLabel = new RegExp('^' + feeName + '$','u');
const excludedPrice = /(?:적립(?:금|액)?|포인트|쿠폰(?:값|가|금액|할인)?|정가|소비자가|원가)(?:은|는|이|가)?\s*[:：]?\s*$/u;
// A compact count and classifier (1켤레당) or a standard per-person/per-unit label is a unit price.
const unitPrice = /(?:\d+(?:[.,]\d+)?[가-힣a-z]+|[가-힣]+(?:인|인원|회원|사람)|(?<![가-힣a-z])(?:\d+(?:[.,]\d+)?\s*)?(?:kg|g|mg|ml|l|그램|리터|주문|상품|개|인|명|회|일|팩|박스|매|장|롤|병|캔|포|봉|정|통|세트|묶음|인분|벌|쌍|입|마리|켤레|포기|근|사람|회원|어린이|청소년|유아))\s*당\s*[:：]?\s*$/iu;
const spacedUnit = /(?<![\d.,])(\d+(?:[.,]\d+)*)\s+[가-힣a-z]+\s*당\s*[:：]?\s*$/iu;
const orderContext = /(?:\s*(?:주문|구매|결제))?(?:\s*(?:시|일\s*때|인\s*경우))?(?:에(?:는|도)?|는|도)?/.source;
const thresholdTail = new RegExp('(?:이상|미만)' + orderContext + '$','u');
const thresholdBeforeShipping = new RegExp('^\\s*(?:이상|미만)' + orderContext + '\\s*(?:무료|배송|택배)','u');
const freeTier = new RegExp('^\\s*이상' + orderContext + '\\s*(?:배송비?\\s*)?무료','u');
const feeTier = new RegExp('^\\s*(미만|이상)' + orderContext + '\\s*' + feeName + '$','u');
const relief = /^\s*(?:[을를은는이가의]|까지|만큼)?\s*[(（]?\s*(?:(?<extent>전액|일부|전부|부분|\d+(?:\.\d+)?\s*%)(?:[을를은는이가]|만큼)?\s*)?(?<action>면제|할인|감면|지원|차감|절감)/u;
const negated = /^\s*(?:(?:[은는이가을를]|대상|에서|혜택|적용|할\s*수|받을\s*수)\s*){0,4}(?:불가|제외|없|아니|아닙|아님|미적용|안\s*(?:됨|되)|(?:되지|하지)(?:는)?\s*않)/u;
function affirmative(pattern, text) {
  const match=pattern.exec(text);
  return match && !negated.test(text.slice(match.index+match[0].length)) ? match : null;
}
function reliefExtent(text) {
  const match=affirmative(relief,text);
  if (!match) return null;
  const {extent,action}=match.groups;
  if (extent?.endsWith('%')) return Number.parseFloat(extent)===100?'full':'partial';
  if (extent==='일부' || extent==='부분') return 'partial';
  return extent==='전액' || extent==='전부' || action==='면제' ? 'full' : 'amount';
}

function wonValue(text) {
  const raw = text.replace(/\.0+$/u, '').replace(/[,\s]/gu, '');
  const parts = /^(?:(\d+)억)?(?:(\d+)만)?(?:(\d+)천)?(\d+)?$/u.exec(raw);
  if (!parts) return;
  const value = Number(parts[1] || 0) * 100_000_000 + Number(parts[2] || 0) * 10_000 +
    Number(parts[3] || 0) * 1000 + Number(parts[4] || 0);
  if (Number.isSafeInteger(value)) return value;
}

function moneyTokens(text) {
  const result = [];
  for (const match of text.matchAll(money)) {
    // Do not accept just the tail of an unsupported denomination (e.g. 조).
    if (/\d\s*[조억만천]\s*$/u.test(text.slice(Math.max(0, match.index - 16), match.index))) continue;
    const value = wonValue(match[1] || match[2]);
    if (value !== undefined) result.push({value, start: match.index, end: match.index + match[0].length});
  }
  return result;
}

function one(values) {
  const unique = new Set(values);
  if (unique.size === 1) return unique.values().next().value;
}

function endsShippingThreshold(text) {
  const condition = thresholdTail.exec(text);
  if (!condition) return false;
  const prefix = text.slice(Math.max(0, condition.index - 64), condition.index).trimEnd();
  return moneyTokens(prefix).at(-1)?.end === prefix.length;
}

function priceRole(text, token) {
  const left = text.slice(Math.max(0, token.start - 64), token.start);
  const label = saleLabel.exec(left), context = label ? left.slice(0, label.index) : left;
  const spaced = spacedUnit.exec(context);
  // A year and a shop name ("2026 성심당") do not describe one item per unit.
  const perCount = spaced && !/^(?:19|20)\d{2}$/u.test(spaced[1]);
  if (excludedPrice.test(context) || feePrefix.test(context) || unitPrice.test(context) ||
      perCount || thresholdBeforeShipping.test(text.slice(token.end, token.end + 64))) return null;
  return label ? 'sale' : 'amount';
}

function markedSales(text) {
  return moneyTokens(text).filter(t => priceRole(text,t) === 'sale').map(t => t.value);
}

function priceCandidates(input) {
  const text = fold(input), sales = [], other = [];
  for (const token of moneyTokens(text)) {
    const role = priceRole(text,token);
    if (role === 'sale') sales.push(token.value);
    if (role === 'amount') other.push(token.value);
  }
  return sales.length ? sales : other;
}
const parsePrice = input => one(priceCandidates(input));

const localScope = /(?:반품|교환|환불|왕복|도서\s*산간|제주|정기\s*배송|회원\s*전용)/u;
const special = new RegExp(localScope.source+'|추가(?:\\s*배송)?','u');
const ordinaryHeading = /(?:(?:기본|일반|국내|전국|공통|주문)\s*){1,3}(?:배송|택배)/u;
const startsOrdinary = new RegExp('^'+ordinaryHeading.source,'u');
const shippingBoundary = new RegExp('[/|·;]|(?<=원)\\s*[,，.!]\\s*|[.!?。！？]\\s*(?='+ordinaryHeading.source+')|(?:(?<=[\\d원)）])|(?<=무료))(?:\\s*[,，.!]\\s*|\\s+)(?='+ordinaryHeading.source+')','u');
const feeWithNote = new RegExp('('+feeName+money.source+')\\s*[(（]([^()（）]+)[)）]','gu');
const noteBoundary = new RegExp(/(?<!\d)[,，]|[,，](?!\d)|[/|·;+&]|[.!?](?!\d)|(?:하며|하고|이며|하되|이고|되며|되고)\s+/.source+
  '|(?<=(?:적용|해당|부담|한정|전용|청구|부과)(?:(?:하|되)(?:고|며|지만|거나))?)\\s+(?='+localScope.source+')','u');
const exclusive = /(?:에만|에서만|때만|경우만|전용|한정|만\s*(?:적용|해당|포함)|에\s*한해)/u;
const surchargeNotice = /추가(?:\s*(?:배송비|택배비|운임|운송비|요금|비용|금액)(?:[이가은는을를])?)?\s*(?:발생|부과|청구|있[는음습]|됩|되|될|필요)/u;
const statedFee = /(?:^|[\s\p{P}])(?:이|위(?:의)?|상기|앞의|표시된|명시한)\s*(?:금액|요금|배송비|택배비)/u;
const chargeVerb = /(?:적용|청구|부과|부담|결제)/u;
const chargesStatedFee = new RegExp(statedFee.source+/(?:[을를이가은는]|만|으로|로)?\s*(?:(?:그대로|전액|추가(?:로)?|별도로)\s*)*/.source+chargeVerb.source,'u');
const statedFeeSubject = new RegExp(statedFee.source+'(?:은|는|이|가)\\s*$','u');
const benefit = /무료(?:\s*배송)?|면제|할인|감면|지원|차감/u;
const benefitWords = new RegExp(benefit.source,'gu');
const benefitOwner = /^\s*(?:대상|상품|제품|품목|쿠폰|주문|회원|금액|한도)|(?:[이가을를]\s+[가-힣]+[는은]|[가-힣]+[던된한])\s+(?:상품|제품|품목|주문|회원)(?:에|은|는|도|만)/u;
// Checkout can be the condition for a benefit. It is a shipping charge only
// when the payment takes a fee (or a reference to the stated fee) as its object.
const collectsCharge = new RegExp('청구|부과|부담|(?:'+statedFee.source+'|배송비|택배비|운임|요금)'+particle+'\\s*결제','u');
const exceptRegion = /(?:도서\s*산간|제주(?:도)?)(?:\s*지역)?(?:[을를은는])?\s*(?:제외|이외|외의|외\s*지역)/u;
const separateRateLabel = /(?:별도(?:의)?|지역(?:별)?|추가)\s*(?:요금|운임|배송비|택배비|비용|금액)/u;
const separateCharge = new RegExp(separateRateLabel.source+/(?:[이가을를은는])?\s*(?:적용|청구|부과|발생)/.source,'u');
const additionalAmountSubject = /^\s*[이가]\s*추가(?:로)?\s*(?:청구|부과|발생|적용)/u;
const combinesCharges = /합산|합계|합쳐|더해/u;
const otherAmountLabel = /(?:판매가|상품가(?:격)?|상품권|쿠폰(?:\s*(?:금액|액면가))?|할인액|적립금|포인트|(?:주문|결제|구매|상품)\s*(?:금액|가격|합계))(?:[이가은는을를의])?\s*[:：]?\s*$/u;
const otherAmountUse = /^\s*(?:[이가은는을를의]|짜리|어치)?\s*(?:이상|미만|초과|이하|쿠폰|상품권|상품|제품|할인|감면|면제|적립|포인트|주문|구매)/u;

function offersShippingBenefit(condition) {
  for (const word of condition.matchAll(benefitWords)) {
    const tail = condition.slice(word.index + word[0].length);
    // A discount on goods being charged, or a waiver of a previously stated returns
    // charge, cannot turn that charge into the price of normal shipping.
    if (!negated.test(tail) && !benefitOwner.test(tail) && !affirmative(collectsCharge,tail) &&
        !affirmative(collectsCharge,condition.slice(0,word.index))) return true;
  }
  return false;
}

function feeNoteRole(part, scope, baseValue) {
  const condition = scope < 0 ? part : part.slice(scope);
  // Removing an excluded region leaves any other condition (such as returns only) in force.
  const outside = exceptRegion.exec(condition);
  if (outside) {
    const remainder = condition.slice(0,outside.index) + condition.slice(outside.index + outside[0].length);
    if (!localScope.test(remainder)) {
      const application = chargeVerb.exec(remainder);
      if (application && negated.test(remainder.slice(application.index + application[0].length))) {
        const subject = remainder.slice(0,application.index);
        if (!separateRateLabel.test(subject) && !benefit.test(subject)) return 'base';
      }
      return 'separate';
    }
  }
  if (affirmative(chargesStatedFee,condition)) return 'base';
  if (offersShippingBenefit(condition)) return 'separate';

  // Only a local rate may replace the regular charge. A minimum spend or a coupon's
  // face value elsewhere in a note is not a second rate, even if its amount differs.
  const baseSubject = scope > 0 && statedFeeSubject.test(part.slice(0,scope));
  const limited = exclusive.test(condition);
  const rates = moneyTokens(condition).filter(token =>
    !otherAmountLabel.test(condition.slice(0,token.start)) && !otherAmountUse.test(condition.slice(token.end)));
  const combination = baseSubject && limited && combinesCharges.exec(condition);
  if (combination && rates[1]?.end <= combination.index &&
      affirmative(collectsCharge,condition.slice(combination.index))) return 'base';
  for (const token of rates) {
    const tail = condition.slice(token.end);
    if (token.value !== baseValue || additionalAmountSubject.test(tail) && !(baseSubject && limited)) return 'separate';
  }
  if (baseSubject && limited) return 'base';
  if (affirmative(separateCharge,condition)) return 'separate';
  if (baseSubject && affirmative(chargeVerb,condition)) return 'base';

  const surcharge = surchargeNotice.test(condition) || condition.includes('추가') &&
    (rates.length > 0 || condition.indexOf('추가') > 0 && /추가\s*$/u.test(condition));
  if (surcharge) return 'separate';
  if (limited) return 'base';
  if (rates.length || /포함|별도|제외|(?:시|경우|때)[^()]{0,24}부담/u.test(condition)) return 'separate';
  return 'unknown';
}

function feeHasException(note, baseValue) {
  let independent=false,inLocalScope=false;
  for (const raw of note.split(noteBoundary)) {
    const part=raw.trim();
    const start=part.search(localScope);
    if (start>=0) inLocalScope=true;
    else if (startsOrdinary.test(part)) inLocalScope=false;
    if (!inLocalScope && !special.test(part)) continue;
    const role = feeNoteRole(part,start,baseValue);
    if (role === 'base') return false;
    if (role === 'separate') independent=true;
  }
  return independent;
}

function* ordinaryParts(text) {
  let restricted=false;
  for (let part of text.split(shippingBoundary)) {
    part=part.trim();
    if (startsOrdinary.test(part)) restricted=false;
    if (restricted) continue;
    const stop=part.search(special);
    if (stop!==-1) {
      restricted=true;
      part=part.slice(0,stop);
      if (/[(（]\s*$/u.test(part)) continue;
    }
    if (part) yield part;
  }
}

function* ordinaryShippingClauses(input) {
  for (const paragraph of String(input ?? '').split(/[\r\n]/u)) {
    const text = fold(paragraph).replace(feeWithNote, (whole,fee,prefixedWon,suffixedWon,note) => {
      const stop=note.search(special);
      if (stop<0) return whole;
      if (!feeHasException(note,wonValue(prefixedWon || suffixedWon))) return note.slice(stop);
      if (stop === 0 && !ordinaryHeading.test(note)) return fee;
      return [fee,...ordinaryParts(note)].join(' / ');
    });
    yield* ordinaryParts(text);
  }
}

// Every suffix of a digit run ends at the same unit. Try only its first digit,
// including the first digit after a decimal separator.
const durationBound = /(?<!\d)\d+(?:[.,]\d+)?\s*(?:영업일|일|시간|분|주|개월)\s*(?:이상|이하|초과|미만)/.source;
const statedDuration = new RegExp(durationBound+'\\s*(?=소요|걸[립릴리]|걸림)','gu');
const labeledDuration = new RegExp('(?:배송|발송|출고|도착)\\s*(?:기간|시간)(?:은|는|이|가)?\\s*[:：]?\\s*'+durationBound+'(?=\\s*(?:[)）.,!]|$))','gu');

function parseShipping(input) {
  const free = [], inferred = [], fees = [], credits = [];
  let highestPaidFloor = -1, highestAdjustedFloor = -1;
  for (const part of ordinaryShippingClauses(input)) {
    // A stated dispatch or delivery duration does not set a minimum purchase.
    const orderTerms = part.replace(statedDuration,'').replace(labeledDuration,'');
    const allOrders = /(?:전\s*상품|모든\s*상품|전\s*품목|조건\s*없이)[^.!?]{0,20}무료\s*배송/u.test(orderTerms);
    if (allOrders && !/이상|이하|초과|미만/u.test(orderTerms)) free.push(0);
    const tokens = moneyTokens(part);
    for (const [index,t] of tokens.entries()) {
      // All fee/threshold markers are adjacent to the amount in folded text.
      const left = part.slice(Math.max(0, t.start - 24), t.start), right = part.slice(t.end, t.end + 64);
      const next = tokens[index + 1];
      const tier = next && feeTier.exec(part.slice(t.end, next.start));
      if (tier && next.value > 0) {
        const reduced = reliefExtent(part.slice(next.end, next.end + 64));
        if (tier[1] === '미만' && !reduced) inferred.push(t.value);
        if (tier[1] === '이상') {
          if (reduced) {
            highestAdjustedFloor = Math.max(highestAdjustedFloor,t.value);
            if (reduced==='partial') highestPaidFloor=Math.max(highestPaidFloor,t.value);
            if (reduced==='amount') credits.push({floor:t.value,amount:next.value});
          } else highestPaidFloor = Math.max(highestPaidFloor,t.value);
        }
      }
      if (freeTier.test(right) || /무료\s*배송\s*[(（]\s*$/u.test(left) && /^\s*이상/u.test(right)) free.push(t.value);
      else if (!/^\s*(?:미만|이상|이하|초과)/u.test(right) && feePrefix.test(left) && !reliefExtent(right)) fees.push(t.value);
    }
  }
  const fee = one(fees);
  for (const credit of credits) {
    if (fee===undefined || credit.amount<fee) highestPaidFloor=Math.max(highestPaidFloor,credit.floor);
  }
  const freeOver = one(free.concat(inferred.filter(v=>v>highestAdjustedFloor)).filter(v=>v>highestPaidFloor));
  return {...(freeOver !== undefined && {freeOver}), ...(fee !== undefined && {fee})};
}

module.exports = {fold, moneyTokens, priceCandidates, parsePrice, parseShipping, markedSales, feeLabel, endsShippingThreshold};
