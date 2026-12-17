'use strict';

const { readMail, MAX_BYTES } = require('./billing-assistant-mime.cjs');
const { createHash } = require('node:crypto');
const { normalizeParsedEvent } = require('./billing-assistant-schema.cjs');
const { identifyService, isProcessor, isMarketplace, isBillingSender } = require('./billing-assistant-catalog.cjs');

// Field extraction reads at most this many body characters. A receipt fits easily,
// and every scan below stays linear in this bound however the rest is crafted.
const SCAN_LIMIT = 64 * 1024;

function mailbox(from) {
  if (typeof from !== 'string' || from.length > 512 || /[\r\n\0]/.test(from)) return null;
  const field = from.trim();
  const match = /^(?:(?:"[^"\\]*"|[^<>,;@"]*)\s*<([^<>,;\s]+)>|([^<>,;\s]+))$/u.exec(field);
  const address = (match?.[1] || match?.[2] || '').toLowerCase();
  if (!/^[\w.!#$%&'*+/=?^_{}|~-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(address)) return null;
  return address;
}

const promotion = /\b(?:newsletter|webinar|tutorial|news digest|gift guide|special offer|limited.time offer|sale ends|save up to|coupon code|case study|product updates?|how to|sample (?:receipt|invoice)|test (?:payment|receipt))\b|(?:^|\s)[(［\[]\s*광고\s*[)］\]]|뉴스레터|할인\s*(?:행사|이벤트|쿠폰)|이용\s*가이드/iu;
const notCompleted = /\b(?:refund|cancellation) (?:request(?:ed)?|pending|policy|eligibility|application)|\b(?:request|apply for|eligible for|confirm) (?:a |your )?(?:refund|cancellation)|(?:환불|해지)\s*(?:신청|요청)\s*(?:접수|안내|방법|확인)|환불\s*규정/iu;
const suspicious = /(?:\b(?:reply|send|email|enter|provide|confirm)\b.{0,28}\b(?:your\s+)?(?:password|seed phrase|one.time (?:code|password)|entire card number|full card number|security code)\b|(?:비밀번호|인증번호|카드\s*전체\s*번호)(?:를|을)\s*(?:회신|보내|전송|입력))/iu;

const statusRules = [
  ['payment_failed', /\b(?:payment|charge|transaction)(?: (?:has|was|is|been|attempt|could))? (?:failed|declined|unsuccessful|not be (?:processed|completed))|\b(?:unable to|could(?:n.t| not)|could not) (?:process|charge|collect)|problem with your payment|\bcard(?: ending in \d{4})? was declined|(?:결제|승인|청구)\s*(?:실패|거절)|결제를?\s*완료하지\s*못/iu],
  ['refund', /\b(?:refund(?:ed)? (?:from|of|issued|processed|completed|confirmation|receipt)|(?:has been|was|amount) refunded|(?:full|partial) refund (?:was|has)|we(?:.ve| have) (?:issued a refund|refunded))\b|(?:부분\s*)?(?:환불|결제\s*취소)(?:이|가)?\s*(?:완료|처리되었습니다|되었습니다|확인)/iu],
  ['cancellation', /\b(?:subscription|membership|plan|auto.renewal) (?:has been |was |is |successfully )?(?:cancell?ed|terminated)|\bcancellation (?:confirmed|confirmation|complete)|\byour subscription will not renew|(?:구독|정기\s*결제|자동\s*결제|서비스)\s*(?:해지|취소)(?:가|를)?\s*(?:완료|확정|되었습니다)|해지(?:가)?\s*완료/iu],
  ['trial_end', /\btrial (?:is |will |period (?:is |will )?)?(?:end(?:s|ing)?|expir(?:e|es|ing|ation))\b|\bend of your (?:free )?trial\b|(?:무료\s*)?체험(?:\s*기간)?(?:이|가)?\s*(?:종료|만료|끝)/iu],
  ['price_increase', /\b(?:price|pricing|rate|subscription fee)(?:s)? (?:is |will (?:be )?|are |has |have )?(?:increas(?:e|es|ed|ing)|ris(?:e|ing)|going up)|\b(?:price|rate) increase\b|\bnew (?:subscription )?(?:price|rate) for your|(?:가격|요금|이용료|구독료)(?:이|가)?\s*인상/iu],
  ['receipt', /\b(?:receipt|(?:payment|purchase|transaction|order) (?:was |has been |is )?(?:successful|confirmed|received|complete[d]?)|payment confirmation|(?:subscription|membership|plan) (?:has been|was) (?:automatically |successfully )?renewed|successfully (?:paid|charged|renewed)|we(?:.ve| have) (?:charged|received your payment)|you(?:.ve| have) (?:paid|been charged)|invoice (?:is |was )?paid|paid invoice|amount paid|total paid)\b|영수증|(?:결제|납부|구매)(?:가|를)?\s*(?:완료|하셨습니다|되었습니다)|카드\s*승인\s*(?:완료|내역)/iu],
  ['renewal', /\b(?:upcoming (?:subscription |auto.)?renewal|upcoming (?:payment|charge)|(?:will|automatically) renew\b|(?:subscription|membership|plan) will be (?:automatically )?renewed|subscription renews|auto.renewal reminder|renewal (?:reminder|notice|is due)|next billing date|will be charged)\b|(?:정기\s*)?결제\s*(?:갱신|예정)|구독\s*갱신\s*(?:안내|예정)|다음\s*결제일/iu]
];

// Mentions, comments, invitations, shared and edited pages quote whatever the user wrote,
// including "구독 해지 완료" or "영수증". Their subject names a person's action.
const collaboration = /\b(?:mentioned you|(?:commented|replied|posted) (?:on|in|to)|left (?:a |an )?comment|new comments?|invited you|invitation (?:to|from)|shared\b[^\n]{0,160}?\bwith you|edited|assigned (?:you|to you)|added you to|requested (?:access|to edit)|event reminder|meeting reminder)\b|(?:언급|멘션)(?:했|하였|하셨)|댓글|답글|초대(?:했|하였|하셨|합니다|장)|(?:공유|수정)(?:했|하였|하셨)|할당(?:했|하였)|일정\s*알림|캘린더/iu;
// A page or file title in quotes is the user's text, not the provider's purpose.
const quotedTitle = /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』|(?<![\p{L}\d])'[^'\n]*'(?![\p{L}\d])/gu;

function classify(subject, body, bodyIsEvidence) {
  // Receipts often contain cancellation instructions and an upcoming billing
  // date in their footer. Prefer the purpose in the subject over those lines.
  if (promotion.test(subject) || notCompleted.test(subject) || /^(?:re|fwd?|전달|답장)\s*:/i.test(subject)) return null;
  if (collaboration.test(subject)) return null;
  if (/\[(?:test|sandbox)\]|\b(?:test (?:payment|mode)|sandbox mode|no money was charged)\b|테스트\s*결제/iu.test(subject + '\n' + body.slice(0,500))) return null;
  if (suspicious.test(subject + '\n' + body) || /^(?:how |why |can |what |when )|\?\s*$/i.test(subject)) return null;
  const matchRule = value => statusRules.find(([, pattern]) => pattern.test(value))?.[0];
  // The body only supports the subject unless a billing mailbox sent the message.
  const kind = matchRule(subject.replace(quotedTitle, ' ')) || (bodyIsEvidence ? matchRule(body.slice(0, 1200)) : undefined);
  if (kind === 'refund' || kind === 'cancellation') {
    const firstLines = body.slice(0, 360);
    if (notCompleted.test(firstLines) && !/(?:has been|was) (?:refunded|cancell?ed)|(?:환불|해지)(?:이|가)?\s*완료/iu.test(firstLines)) return null;
  }
  if (kind === 'receipt' && /(?:결제|납부)(?:가|를)?\s*(?:완료되지|되지|되지도)\s*않|(?:아직\s*)?(?:미결제|입금\s*대기)|(?:payment|invoice) (?:is |was |has )?(?:not (?:paid|processed|completed)|unpaid|pending)/iu.test(body)) return null;
  return kind || null;
}

const monthNames = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const monthWord = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
const dates = new RegExp('(\\d{4})\\s*(?:[-/.]|년)\\s*(\\d{1,2})\\s*(?:[-/.]|월)\\s*(\\d{1,2})(?:일)?(?!\\d)|\\b('+monthWord+')\\s+(\\d{1,2})(?:st|nd|rd|th)?[,]?\\s+(\\d{4})\\b|\\b(\\d{1,2})\\s+('+monthWord+')\\s+(\\d{4})\\b', 'iu');

function calendarDay(year, month, day) {
  if (year < 1900 || year > 9999) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

function dateIn(value) {
  const m = dates.exec(value);
  if (!m) return null;
  if (m[1]) return calendarDay(+m[1], +m[2], +m[3]);
  const month = monthNames.indexOf((m[4] || m[8]).slice(0, 3).toLowerCase()) + 1;
  return calendarDay(+(m[6] || m[9]), month, +(m[5] || m[7]));
}

function messageDay(value) {
  if (typeof value !== 'string' || value.length > 160) return null;
  const s = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/u.test(s)) return dateIn(s);
  // Date.parse treats an absent timezone as host-local. An instant must be
  // explicit so different machines calculate the same UTC day.
  if (!/(?:Z|UTC|GMT|[+-]\d{2}:?\d{2})(?:\s+\([^)]+\))?$/iu.test(s)) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !dateIn(s)) return null;
  const time = Date.parse(s);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
}

const renewalDateLabel = /(?:next (?:billing|charge|payment|renewal)(?: date)?|renew(?:s|ing|al date)? (?:automatically )?on|(?:will be|to be) charged on|다음\s*(?:정기\s*)?(?:결제|갱신|청구)(?:\s*(?:예정)?일)?|(?:결제|갱신|청구)\s*예정일)\s*[:：]?\s*/giu;
const trialDateLabel = /(?:trial (?:period )?(?:end date|expiration date|(?:is |will )?(?:ending|ends?|expires?|expiring))(?: on)?|체험(?:\s*기간)?\s*(?:종료|만료)(?:일자|일)?)(?:\s*[:：])?\s*/giu;

function dueDate(text, kind, occurredOn) {
  if (['cancellation','refund'].includes(kind)) return null;
  for (const label of kind === 'trial_end' ? [trialDateLabel, renewalDateLabel] : [renewalDateLabel]) {
    for (const found of text.matchAll(label)) {
      const start = found.index + found[0].length;
      const rest = text.slice(start, start + 60);
      const date = dates.exec(rest);
      if (date?.index === 0) return dateIn(rest);
      const relative = /^(?:in\s+(\d{1,2})\s+days?|(\d{1,2})일\s*(?:후|뒤)|tomorrow\b|today\b)/iu.exec(rest);
      if (relative) {
        const offset = Number(relative[1] || relative[2] || (/tomorrow/i.test(relative[0]) ? 1 : 0));
        const time = Date.parse(occurredOn) + offset * 86400000;
        return new Date(time).toISOString().slice(0,10);
      }
    }
  }
  return null;
}

// "12월 결제" names a calendar month, and "할부: 12개월" or "할부개월: 12개월" is an installment plan.
// "일시불" only says the card charge was not split, so it says nothing about renewal.
// The installment lookbehind is bounded and has no two adjacent runs, so it stays linear.
const periods = [
  ['quarterly', /\bquarterly\b|\bevery (?:three|3) months\b|\/\s*quarter\b|분기(?:별|마다)?|3\s*개월(?:마다|\s*주기)/iu],
  ['yearly', /\b(?:annual(?:ly)?|yearly|every year|per year)\b|\/\s*(?:yr|year)\b|연간|연\s*결제|연\s*단위|매년|(?<![\d.,])(?<!할부[\s:：]{0,8}(?:(?:기간|개월(?:[ \t]?수)?)[\s:：]{0,8})?)(?:1\s*년|12\s*개월)(?!\s*(?:\d|무이자|할부))/iu],
  ['monthly', /\b(?:monthly|every month|per month)\b|\/\s*(?:mo|month)\b|(?<!\d\s*)월(?:간|\s*결제|\s*단위)|매월|매달/iu],
  ['once', /\bone[ -](?:time|off)\b|일회성|1\s*회성/iu]
];
function cycleOf(text) {
  const explicit = /(?:billing (?:cycle|frequency)|결제\s*주기)\s*[:：]\s*([^\r\n]{1,40})/iu.exec(text);
  if (explicit) {
    const cycle = periods.find(([,pattern]) => pattern.test(explicit[1]));
    if (cycle) return cycle[0];
  }
  const found = periods.filter(([,pattern]) => pattern.test(text));
  return found.length === 1 ? found[0][0] : null;
}

const currencyAliases = new Map(Object.entries({ USD:'USD', 'US$':'USD', '$':'USD', EUR:'EUR', '€':'EUR', KRW:'KRW', '₩':'KRW', '원':'KRW', JPY:'JPY', '¥':'JPY', '円':'JPY' }));
// French and other locales group thousands with (narrow) spaces: "1 234,56".
// For whole amounts, require a price boundary; "€9 100 GB" is not €9,100.
const groupSpace = '[ \\u00a0\\u202f\\u2009]';
const thousands = `\\d{1,3}(?:${groupSpace}\\d{3}){1,6}`;
const wholeEnds = '(?=[ \\t]*(?:$|[\\r\\n;:!?)|/]|[.,](?!\\d)|(?:USD|EUR|KRW|JPY|원|円|€)(?![\\p{L}\\d])|(?:monthly|yearly|annually|quarterly|per (?:month|year|quarter))\\b))';
const amountNumber = `-?${thousands}(?:[.,]\\d{1,2}(?!\\d)|${wholeEnds})|-?\\d+(?:[.,]\\d+)*`;
// "Qty 1 €12.99" and "24,99 €" use the same symbol on opposite sides.
const moneyToken = new RegExp(`(?<![\\p{L}\\d$])((?:USD|US\\$|EUR|KRW|JPY|[$₩€¥]))\\s*(${amountNumber})(?![\\d.,]\\d)|(?<![\\d.,\\w])(${amountNumber})(?:\\s*(USD|EUR|KRW|JPY|원|円)(?![A-Za-z])|[ \\t]*(€)(?![A-Za-z\\d]))`, 'giu');
// "$" and "¥" are shared by many currencies. A qualifier such as "CAD $49.95",
// "C$49.95", "CNY ¥130" or "49.95 CAD" is not USD or JPY and must not be shown as one.
const foreignCodes = 'AUD|CAD|NZD|HKD|SGD|TWD|MXN|BRL|ARS|CLP|COP|CNY|CNH|RMB|GBP|CHF|INR|SEK|NOK|DKK|PLN|CZK|HUF|RUB|ZAR|THB|IDR|MYR|VND|ILS|AED|SAR';
// Each gap is one whitespace run with an optional symbol after it. Two adjacent runs
// around an optional "$" would retry every split of a long blank stretch.
const foreignMoney = new RegExp(`(?<![\\p{L}\\d])(?:(?:${foreignCodes})\\s*(?:[$¥]\\s*)?|(?:C|CA|A|AU|NZ|HK|S|SG|NT|MX|R|CN|RMB)[$¥]\\s*|[£₹₽₺₱฿₫₪]\\s*)(?:${amountNumber})|(?<![\\d.,\\w])(?:${amountNumber})\\s*(?:[$¥]\\s*)?(?:${foreignCodes})(?![\\p{L}\\d])`, 'gu');

function minorUnits(raw, currency) {
  const n = raw.replace(/^-/, '').replace(new RegExp(groupSpace, 'gu'), ' ');
  if (n.length > 24) return null;
  const decimals = currency === 'USD' || currency === 'EUR' ? 2 : 0;
  let whole = n;
  let fraction = '';
  const last = Math.max(n.lastIndexOf('.'), n.lastIndexOf(','));
  if (decimals && last >= 0 && n.length - last - 1 <= decimals) {
    whole = n.slice(0,last);
    fraction = n.slice(last+1);
    if (whole.includes(n[last])) return null;
  }
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)$/u.test(whole)) return null;
  // Avoid accidentally interpreting USD 1.234 as $1,234 or EUR 1,23 as €123.
  if (!fraction && decimals && whole.includes(currency === 'USD' ? '.' : ',') && !whole.includes(currency === 'USD' ? ',' : '.')) return null;
  const value = Number(whole.replace(/[,. ]/g,'') + fraction.padEnd(decimals,'0'));
  return Number.isSafeInteger(value) ? value : null;
}

const amountLabels = {
  receipt: /(?:\b(?:grand total|total(?: paid| charged)?|amount (?:paid|charged)|you(?: have|.ve) paid|(?:your card )?was charged)|(?:최종\s*)?(?:결제|납부|승인)\s*금액)\s*[:：]?\s*$/iu,
  price_increase: /(?:\b(?:new (?:price|rate|amount)|increase(?:d)? to|to)|(?:변경\s*후|인상\s*후|새로운?)\s*(?:금액|요금|이용료|가격))\s*[:：]?\s*$/iu,
  refund: /(?:\b(?:amount refunded|refund(?:ed)?(?: amount| issued| of)?|refunded to you)|(?:부분\s*)?(?:환불|취소)\s*금액)\s*[:：]?\s*$/iu,
  renewal: /(?:\b(?:renewal (?:amount|price)|amount due|will be charged|renew at)|(?:예정|갱신|청구)\s*금액)\s*[:：]?\s*$/iu,
  trial_end: /(?:\b(?:will be charged|renew at|then)|이후\s*(?:월간\s*)?(?:요금|금액))\s*[:：]?\s*$/iu,
  payment_failed: /(?:amount due|attempted charge|(?:미납|청구|결제)\s*금액)\s*[:：]?\s*$/iu
};

// "원 결제금액" is a label only as its own word on one line. The 원 ending "회원" or
// "16,500원" on the line above must not turn the paid amount into a secondary one.
const secondaryAmount = /(?:\b(?:tax|subtotal|discount|previous price|original (?:payment|price|amount|charge)|balance remaining)|(?:부가세|할인|기존\s*요금|(?<![\p{L}\d])원[ \t]*결제[ \t]*금액))\s*[:：]?\s*$/iu;
const originalAmount = /(?:\boriginal (?:payment|amount|charge|price|total)(?: amount)?|(?:(?<![\p{L}\d])원|최초)[ \t]*(?:결제|거래)[ \t]*금액)\s*[:：]?\s*$/iu;

const nextColumnNumber = new RegExp('[ \\t]+(?:' + amountNumber + ')', 'iyu');
const nextColumnCurrency = /[ \t]*(?:€|EUR|USD|KRW|JPY|원|円)(?![\p{L}\d])/iyu;
const quantityUnit = /[ \t]*(?:[KMGT]i?B|seats?|licen[cs]es?|users?|minutes?|months?|명|개월|분)(?![\p{L}\d])/iyu;

// Receipt tables put the currency on either side of each price. A run ending
// in a currency has suffixes ("9,99 € 1,90 €"). A run ending in a price can
// start with a quantity or date ("Qty 1 € 12,99 € 12,99").
function suffixRunEnd(text, token, end, kind) {
  if (token[4] === '원' || token[4] === '円') return end;
  let suffixEnd = end;
  while (true) {
    nextColumnNumber.lastIndex = suffixEnd;
    const number = nextColumnNumber.exec(text);
    if (!number) return suffixEnd;
    nextColumnCurrency.lastIndex = nextColumnNumber.lastIndex;
    if (nextColumnCurrency.test(text)) {
      suffixEnd = nextColumnCurrency.lastIndex;
      continue;
    }
    // Keep labelled totals and decimal prices followed by a whole quantity
    // ("Total: 9 € 2 seats", "9,99 € 9,99 € 100 GB").
    quantityUnit.lastIndex = nextColumnNumber.lastIndex;
    if (quantityUnit.test(text)) return suffixEnd;
    if (/[.,]\d{1,2}$/.test(token[3]) && !/[.,]/.test(number[0])) return suffixEnd;
    if (amountLabels[kind]?.test(text.slice(Math.max(0,token.index-64),token.index))) return suffixEnd;
    return null;
  }
}

function amountsIn(text, kind) {
  // Both match lists come out in text order without overlaps within a list,
  // so one forward pointer finds every overlap in linear time.
  const foreign = [...text.matchAll(foreignMoney)].map(m => ({ index: m.index, end: m.index + m[0].length, foreign: true }));
  const known = [];
  let next = 0;
  let suffixEnd = 0;
  const tokens = new RegExp(moneyToken);
  let m;
  while ((m = tokens.exec(text))) {
    const end = m.index + m[0].length;
    // Each run is inspected once, even in a long line of suffix prices.
    if (!m[1] && m.index >= suffixEnd) {
      const last = suffixRunEnd(text, m, end, kind);
      if (last === null) {
        tokens.lastIndex = end - (m[4] || m[5]).length;
        continue;
      }
      suffixEnd = last;
    }
    while (next < foreign.length && foreign[next].end <= m.index) next++;
    if (next < foreign.length && foreign[next].index < end) continue;
    const currency = currencyAliases.get((m[1] || m[4] || m[5]).toUpperCase());
    const raw = m[2] || m[3];
    known.push({ index: m.index, end, raw, currency, amountMinor: minorUnits(raw, currency) });
  }
  return [...foreign, ...known].sort((a, b) => a.index - b.index);
}

function chargeOf(text, kind) {
  let bestRank = -1;
  let best = null;
  let ambiguous = false;
  for (const m of amountsIn(text, kind)) {
    if (!m.foreign && (m.amountMinor === null || (m.raw.startsWith('-') && kind !== 'refund'))) continue;
    const prefix = text.slice(Math.max(0,m.index-64),m.index);
    // With multiple prices use the semantic label closest to this amount.
    let rank = amountLabels[kind]?.test(prefix) ? 2 : 0;
    if (secondaryAmount.test(prefix)) rank = -1;
    if (rank < 0 || rank < bestRank) continue;
    if (rank > bestRank) {
      bestRank = rank;
      best = m;
      ambiguous = false;
    } else if (m.foreign || best.foreign || best.amountMinor !== m.amountMinor || best.currency !== m.currency) {
      ambiguous = true;
    }
  }
  // An amount in an unsupported currency is unknown, never a USD or JPY guess.
  return best && !best.foreign && !ambiguous
    ? {amountMinor: best.amountMinor, currency: best.currency}
    : {amountMinor:null,currency:null};
}

// A refund smaller than the labelled original charge in the same currency is partial.
function refundsPart(text, charge) {
  if (charge.amountMinor === null) return false;
  return amountsIn(text, 'refund').some(m => !m.foreign && m.currency === charge.currency && m.amountMinor !== null &&
    m.amountMinor > charge.amountMinor && originalAmount.test(text.slice(Math.max(0, m.index - 64), m.index)));
}

function cardOf(text) {
  // Require a masking marker or an explicit last-four label. An unmasked
  // number, an invoice number and the first group of a PAN are never last4.
  const match = /(?:\b(?:card|visa|mastercard|amex|discover)\s*(?:number\s*)?(?:ending(?:\s+in)?|ends in|last\s*(?:4|four)(?:\s*digits)?|[•*x]{2,})|(?:카드(?:번호)?\s*)?(?:끝\s*(?:자리|번호)|뒷\s*(?:자리|번호)|마지막\s*(?:네|4)\s*자리)|(?<![•*])[•*]{3,})\s*(?:[:#-]\s*)?(\d{4})(?!\d|[ -]\d{4})/iu.exec(text);
  return match?.[1] || null;
}

// A provider's invoice number has a digit. "View invoice: https://…" and
// "Order notes" name a link and a heading, and are never an invoice number.
const invoiceNumber = /(?:\b(?:invoice|receipt|order)\s*(?:(?:number|no|id)\b\.?(?:\s*[:#])?|[#:]|(?=[A-Z]{2,8}-\d))|(?:인보이스|청구서|영수증|주문|거래)\s*(?:번호|ID)(?:\s*[:#])?)\s*(?!https?:|www\.)((?=[a-z._-]*\d)[a-z0-9][a-z0-9._-]{1,95})(?![a-z0-9._-]|:\/\/)/iu;

function invoiceOf(text) {
  const m = invoiceNumber.exec(text);
  return m ? m[1].replace(/[.]$/,'') : null;
}

// Several subscriptions at one store are told apart by the product line. The name
// stays in memory and only its digest is stored, like the account and invoice.
const itemLabel = /(?:^|\n)[ \t]*(?:item(?:[ \t]+name)?|product(?:[ \t]+name)?|subscription(?:[ \t]+name)?|app(?:[ \t]+name)?|plan|상품(?:[ \t]*(?:명|이름))?|구독[ \t]*(?:상품|항목|명)|항목|앱(?:[ \t]*이름)?)[ \t]*[:：][ \t]*([^\r\n]{1,120})/iu;
const itemPhrase = /\b(?:thanks for subscribing to|you(?:.ve| have) subscribed to|(?:your )?subscription (?:to|for)|refund (?:of[ \t]+\S+[ \t]+)?for)[ \t]+([^\r\n.,;!?]{1,80})/iu;
const itemNoise = new RegExp([
  `\\s+(?:was|were|has|have|is|are|will|renews?|ends?|expires?)\\b.*$`,
  `(?:USD|EUR|KRW|JPY|US\\$|[$₩€¥£])\\s*\\d[\\d.,]*|\\d[\\d.,]*\\s*(?:원|円|USD|EUR|KRW|JPY)`,
  `\\b(?:monthly|yearly|annual(?:ly)?|quarterly|weekly|subscription|plan|per|month|year|mo|yr)\\b`,
  `월간|연간|분기|정기|구독|요금제?|이용권`,
].join('|'), 'giu');

function itemOf(text) {
  for (const pattern of [itemLabel, itemPhrase]) {
    const m = pattern.exec(text);
    if (!m) continue;
    // "YouTube Premium (YouTube)" and "YouTube Premium" are the same product line.
    const name = m[1].replace(/\([^()]*\)/gu, ' ').replace(itemNoise, ' ').replace(/[()[\]{}"'“”‘’「」『』|·•:：/,]+/gu, ' ')
      .replace(/\s+/gu, ' ').trim().toLowerCase();
    if (name.length >= 2 && /\p{L}/u.test(name)) return name.slice(0, 80);
  }
  return null;
}

function parseBillingMail(mail) {
  // Set only by the trusted connector after validating sender alignment.
  // Authentication-Results and other attacker-supplied headers are not proof.
  if (mail?.authenticated !== true) return null;
  return parseMessage(mail, readMail(mail));
}

// A file has no trusted transport envelope. Only a native user confirmation can
// commit this candidate, and its source remains manual when it reaches disk.
function parseManualCandidate(raw) {
  if (!Buffer.isBuffer(raw) || raw.length > MAX_BYTES) return null;
  // Some local editors prefix exported EML files with a UTF-8 signature. It is
  // outside the message, including when the message needs a content-based ID.
  if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) raw = raw.subarray(3);
  const message = readMail({raw});
  if (!message) return null;
  const id = message.messageId || createHash('sha256').update(raw).digest('hex');
  // A mail file's relative dates refer to the calendar day printed in its own Date header.
  const occurredOn = messageDay(message.date) && dateIn(message.date);
  if (!occurredOn) return null;
  const recipient = mailbox(message.to);
  const mailboxId = recipient ? 'local-eml-v1/' + recipient : 'local-eml-v1';
  const candidate = parseMessage({id, mailboxId, receivedAt:occurredOn}, message);
  return candidate ? {...candidate, source:'manual'} : null;
}

function parseMessage(mail, message) {
  if (!message || message.bulk) return null;
  const address = mailbox(message.from);
  if (!address) return null;
  const senderDomain = address.split('@')[1];
  const subject = message.subject.normalize('NFKC').trim();
  const body = message.text.normalize('NFKC').replace(/\r/g,'').trim();
  const scanned = body.slice(0, SCAN_LIMIT);
  const service = identifyService(senderDomain, address, subject, scanned);
  if (!service) return null;
  const localPart = address.slice(0,address.indexOf('@'));
  if (/^(?:marketing|offers|news(?:letter)?|community|noreply-issues)(?:[+._-]|$)/i.test(localPart)) return null;
  // Collaboration mailboxes relay what other people wrote, never a charge.
  if (/(?:^|[+._-])(?:notifications?|calendar|invites?|invitations?|comments?|mentions?)(?:[+._-]|$)/i.test(localPart)) return null;
  // notify@, noreply@ and support@ also send product notices, so only a billing
  // mailbox lets the body alone decide what kind of billing message this is.
  const kind = classify(subject, body, isBillingSender(address, service));
  if (!kind) return null;
  const mailId = mail.id || message.messageId;
  const occurredOn = messageDay(mail.receivedAt || message.date);
  if (!mailId || !occurredOn) return null;

  // A body date takes precedence over relative language in the subject.
  const text = scanned + '\n' + subject;
  const nextBillingDate = dueDate(text,kind,occurredOn);
  const cycle = cycleOf(text);
  const charge = chargeOf(text,kind);
  const invoiceId = invoiceOf(text);
  if (kind === 'receipt' && charge.amountMinor === null && !invoiceId) return null;
  // A renewal or trial notice without a calendar date ("next week", "soon") is
  // still kept. The ledger keeps any earlier due date and raises no dated alert.
  if (isProcessor(service) && (kind !== 'receipt' || (cycle && cycle !== 'once'))) return null;

  // A merchant account printed in a statement can distinguish two subscriptions
  // in one mailbox. A later unlabelled message remains in the unlabelled group.
  const scope = mail.accountId ?? mail.mailboxId ?? null;
  if (scope !== null && (typeof scope !== 'string' || !scope.trim())) return null;
  // One line, or a value on the next line. A "\s*" run at every line start would rescan a long blank stretch.
  const accountLabel = /^[ \t]*(?:billing account(?:[ \t]+(?:id|number))?|account (?:id|number)|(?:결제[ \t]*)?계정[ \t]*(?:ID|번호))[ \t]*[:：][ \t]*(?:\n[ \t]*)?([a-z0-9][a-z0-9._@+-]{0,127})[ \t]*$/imu.exec(scanned)?.[1];
  const accountKey = accountLabel ? JSON.stringify([scope, accountLabel]) : scope;
  // The ledger compares the scope with the account so an unlabelled notice can
  // join the only labelled account in the same mailbox.
  return normalizeParsedEvent({
    mailId, accountKey, scope, mailboxKey: mail.mailboxId ?? mail.accountId, senderDomain, service, kind,
    item: isMarketplace(service) ? itemOf(text) : null,
    occurredOn, nextBillingDate, cycle, ...charge, cardLast4: cardOf(text), invoiceId,
    partialRefund: kind === 'refund' && (/partial(?:ly)?\s+refund|refund(?:ed)? (?:in part|part of)|부분\s*(?:환불|취소)|일부\s*(?:환불|취소)/iu.test(text) ||
      refundsPart(text, charge))
  });
}

module.exports = { parseBillingMail, parseManualCandidate };
