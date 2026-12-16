'use strict';

// Extract only the commercial fields from the current, unquoted message.
// Unknown clauses are significant: a second item, exception or discount can change the price.
const REQUEST_VERSION = 26;
const UNITS = ['편', '개', '장', '건', '세트', '부', '종'];
const countOnes = ['','한','두','세','네','다섯','여섯','일곱','여덟','아홉'];
const countTens = ['','열','스물','서른','마흔','쉰','예순','일흔','여든','아흔'];
const COUNTS = { 스무: 20 };
for (const [t, tens] of countTens.entries()) {
  for (const [u, ones] of countOnes.entries()) if (t || u) COUNTS[tens + ones] = 10*t + u;
}
const nativeCounts = Object.keys(COUNTS).sort((a,b) => b.length-a.length).map(word => {
  const tens = countTens.find(t => t && word.startsWith(t) && word !== t);
  return tens ? tens + '\\s*' + word.slice(tens.length) : word;
}).join('|');
const countOf = word => {
  const normalized = word.replace(/\s/g,'');
  return Object.hasOwn(COUNTS, normalized) ? COUNTS[normalized] : Number(normalized);
};
// A joined native numeral may also be an ordinary word, such as '세부 견적'.
const number = '(\\d{1,6}|(?<![가-힣])(?!(?:세부|세종|두부))(?:' + nativeCounts + '))';
const unit = '(' + UNITS.join('|') + ')';
const requestEnding = '(?:의?\\s*견적(?:서)?(?:을|를|이|가)?\\s*(?:부탁(?:드립니다|해요)|(?:요청|문의)(?:드립니다|합니다|드려요)|(?:회신|답변|회답)(?:을|를)?\\s*바랍니다|보내\\s*주세요|알려\\s*주세요|궁금(?:해요|합니다))?)?';
const orderLine = new RegExp('^(.{1,100}?)\\s+' + number + '\\s*' + unit + '(?:의|에\\s*대한|으로|에)?\\s*' + requestEnding + '$');
const orderCountEnd = '(?=$|[\\s,，;·+/)\\]}]|(?:이)?랑|과|와|및|하고|씩|도|만|으로|에|을|를|은|는|뿐|짜리|부터|까지)';
const embeddedOrder = new RegExp(number + '\\s*' + unit + orderCountEnd, 'u');
const quantityPeriod = String.raw`(?:매\s*(?:일|주|월|달|분기|반기|년|해)|(?:일|주|월|분기|반기|년)(?:\s*(?:마다|당|에))?)`;
const recurringOrder = new RegExp(String.raw`(?<![\p{L}\p{N}])`+quantityPeriod+String.raw`\s*`+number+String.raw`\s*`+unit+orderCountEnd+
  '|'+number+String.raw`\s*`+unit+String.raw`\s*씩\s*`+quantityPeriod+String.raw`(?=$|[^\p{L}\p{N}])`,'u');
const quantityLine = new RegExp('^(?:수량|주문\\s*수량)\\s*[:：은는]?\\s*' + number + '\\s*' + unit + '(?:입니다|이에요|예요)?$');
const revisionNumber = '(\\d{1,6}|' + nativeCounts + ')';
const revisionUpperLimit = new RegExp(String.raw`(?:최대\s*)?수정(?:\s*횟수)?\s*[:：]?\s*` + revisionNumber +
  String.raw`\s*회\s*(?:까지|이내|이하)(?:\s*(?:을|를)?\s*(기준)(?:으로|인|의)?)?(?![\p{L}\p{N}])`, 'gu');
// Consume one grammatical particle only together with the verified quantity or item it qualifies.
const oneParticle = '(?:\\s*(?:에\\s*대한|으로|의|에|로|을|를|은|는|이|가)(?=$|[\\s.,:;|·!?()[\\]。！？]))?';
const revisionHint = new RegExp('수정(?:\\s*횟수)?\\s*[:：]?\\s*' + revisionNumber + '\\s*회'+oneParticle+'(?:\\s*포함(?=$|[\\s)\\],·]))?', 'gu');
const revisionLine = new RegExp('^(?:수정(?:은|을|\\s*횟수(?:는)?)?\\s*[:：]?\\s*)' + revisionNumber + '\\s*회(?:를|로|가)?\\s*(?:원합니다|요청합니다|부탁드립니다|포함(?:해\\s*주세요)?|입니다|희망합니다)?$');
const titleDate=String.raw`(?<!\d)((?:\d{4}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|\d{4}\s*-\s*\d{2}\s*-\s*\d{2})`;
const paymentCondition=new RegExp(String.raw`(?<![\p{L}])(?:결제|입금|지급|납부)(?:\s*(?:일정|일자|날짜|기한|시기|조건|마감|일)(?:은|는|이|가|을|를)?(?!\p{L})|(?:은|는|이|가)?\s*[:：]?\s*(?=`+titleDate+'))','u');
const otherDate=new RegExp(String.raw`(?<![\p{L}])(?:촬영|행사|전시|회의|공연|결제|게시|방송)(?:은|는|이|가)?(?:\s*(?:일정|일자|날짜|기간|일)(?:은|는|이|가)?(?=$|[\s:：\d])|\s*[:：]|\s*(?=`+titleDate+'))','u');
const bareDelivery=/(?<![\p{L}])납품(?:은|는|이|가|을|를)?(?=$|[\s:：\d])/u;
const dateOrCorrection=new RegExp(titleDate+'|날짜|기한|일정|정정|변경|바꾸|바꿔|미루|미뤄|당기','u');
const weekday=String.raw`(?:\s*(?:\(\s*[월화수목금토일](?:요일)?\s*\)|\[\s*[월화수목금토일](?:요일)?\s*\]|\s+[월화수목금토일]요일))?`;
const dateLine=new RegExp(String.raw`^(?:희망\s*)?(?:납품일|납기일?|납품\s*일정)(?:은|는|이|가)?\s*[:：]?\s*`+titleDate+weekday+String.raw`(?:\s*(까지))?`+weekday+String.raw`\s*(?:입니다|이에요|예요|(?:을|를)?\s*희망(?:합니다|해요)|로\s*부탁드립니다)?$`,'u');
const calendarRole=String.raw`((?:(?:고객\s*)?희망\s*)?(?:납품\s*일정|납품일?|납기일?)|(?:행사|촬영|전시|회의|공연|방송|게시|발표|접수|신청|문의|결제|주문)\s*(?:일정|일자|날짜|기간|일)|행사|촬영|전시|회의|공연)(?:은|는|이|가)?(?![\p{L}])`;
const titleDateToken=new RegExp(titleDate+weekday+String.raw`(?:\s*(까지))?`+weekday+String.raw`(?:에(?:는)?|은|는)?(?!\d)|`+calendarRole,'gu');
const normalize = text => text.normalize('NFKC').replace(/\s+/g, ' ').trim();
const desiredDelivery = /^(?:고객\s*)?희망|희망(?:합니다|해요)$/u;

function deliveryDateLimit(label, until) {
  const desired = desiredDelivery.test(label);
  if (desired && until) return null;
  return Boolean(until) || (!desired && /^납기/u.test(label));
}

function titleDeliveries(title) {
  const entries=[],events=[];
  let ambiguous=false, weekdayIssue='', group=[];
  function finish(){
    if(group.some(t=>t.name) && group.some(t=>t.date)){
      // A bare project noun may describe the item. Every date and explicit role still needs its own partner.
      const choices=Array.from({length:group.length+1},()=>[]);
      choices[group.length]=[[]];
      for(let i=group.length-1;i>=0;i--){
        const left=group[i],right=group[i+1];
        const options=left.optional ? [...choices[i+1]] : [];
        if(right && Boolean(left.date)!==Boolean(right.date) && (!left.optional || left.mayIntroduceDate || left.colon)){
          const label=left.date?right:left, date=left.date?left:right;
          // Keep a possible deliverable (e.g. 촬영 견적) in the product-scope check.
          const entry={start:label.keepName?date.start:left.start,end:label.keepName?date.end:right.end,dateAt:date.start,
            date:date.date,delivery:label.delivery,shooting:/^촬영/u.test(label.name),limit:label.delivery && deliveryDateLimit(label.name,date.until),labelled:left.colon===true};
          for(const tail of choices[i+2])options.push([entry,...tail]);
        }
        const unique=new Map();
        for(const path of options){
          const key=path.map(x=>x.dateAt+'/'+x.delivery+'/'+x.limit+'/'+x.shooting).join(' ');
          const previous=unique.get(key);
          if(!previous || path.filter(x=>x.labelled).length>previous.filter(x=>x.labelled).length)unique.set(key,path);
        }
        choices[i]=[...unique.values()].slice(0,2);
      }
      if(choices[0].length===1){
        for(const entry of choices[0][0])(entry.delivery ? entries : events).push(entry);
      } else if(group.some(t=>t.delivery))ambiguous=true;
    }
    group=[];
  }
  const tokens=new RegExp(titleDateToken);
  let match;
  while((match=tokens.exec(title))){
    const [,date,until,name]=match;
    if(date && !weekdayIssue)weekdayIssue=weekdayConflict(date,match[0].slice(date.length));
    const previous=group.at(-1);
    const before=title.slice(0,match.index);
    if(name && /\p{L}$/u.test(before) && !(previous?.date && previous.end===match.index)){
      tokens.lastIndex=match.index+1;
      continue;
    }
    const after=title.slice(tokens.lastIndex);
    const token={start:match.index,end:match.index+match[0].length,date,until:Boolean(until),name,
      delivery:Boolean(name && /납품|납기/u.test(name)),optional:/^(?:행사|촬영|전시|회의|공연)$/u.test(name||''),
      colon:!!name && /^\s*[:：]/u.test(after),keepName:name==='촬영' || !!name && !/납품|납기/u.test(name) && /^\s*(?:견적|제작|의뢰|요청|영상|촬영비|비용)/u.test(after),
      mayIntroduceDate:!before.trim() || /[\p{P}\p{S}]\s*$/u.test(before) || !!previous && /^[\s:：]*$/u.test(title.slice(previous.end,match.index))};
    if(previous && !/^[\s:：]*$/u.test(title.slice(previous.end,token.start)))finish();
    group.push(token);
  }
  finish();
  return {entries,events,ambiguous,weekdayIssue};
}

function calendarKey(value){
  const compact=value.replace(/\s+/gu,'');
  const match=/^(?:(\d{4})년)?(\d{1,2})월(\d{1,2})일$/u.exec(compact) ||
    /^(\d{4})-(\d{2})-(\d{2})$/u.exec(compact);
  if(!match)return '';
  const year=match[1] ? Number(match[1]) : null, month=Number(match[2]), day=Number(match[3]);
  const leap=year===null || year%4===0 && (year%100!==0 || year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(year===0 || month<1 || month>12 || day<1 || day>days[month-1])return '';
  return [year??'',month,day].join('/');
}

function weekdayConflict(date,suffix){
  const [year,month,day]=calendarKey(date).split('/').map(Number);
  if(!year)return '';
  const calendar=new Date(0);
  calendar.setUTCFullYear(year,month-1,day);
  const expected='일월화수목금토'[calendar.getUTCDay()];
  for(const mark of suffix.matchAll(/[([]\s*([월화수목금토일])(?:요일)?\s*[)\]]|([월화수목금토일])요일/gu)){
    const written=mark[1]||mark[2];
    if(written!==expected)return '메일에는 '+written+'요일이라고 적혀 있어요. '+date+'의 요일은 '+expected+'요일이니 일정을 확인해 주세요.';
  }
  return '';
}

function displayName(value) {
  const label = typeof value === 'string' ? value.replace(/\t/gu,' ') : '';
  return /[<>"\u0000-\u001f]/u.test(label) ? '' : normalize(label);
}

const linkWrappers=new Map([['(',')'],['<','>'],['〈','〉']]);
function referenceDisplay(token) {
  // Only formatting outside the URL is normalized. An explicit link which ends in punctuation keeps it inside.
  // An unwrapped query or fragment can end in punctuation that is part of its value.
  const bareWithQuery=/^https?:\/\/[^\s<>]*[?#]/iu.test(token);
  const suffix=bareWithQuery ? '' : token.match(/[.,!?;:。．，！？；：]+$/u)?.[0] || '';
  const main=suffix ? token.slice(0,-suffix.length) : token;
  const closing=linkWrappers.get(main[0]?.normalize('NFKC'));
  if(closing && main.at(-1)?.normalize('NFKC')!==closing)return null;
  const url=closing ? main.slice(1,-1) : main;
  if(!/^https?:\/\/[^\s<>]+$/iu.test(url))return null;
  try { if(!new URL(url).hostname)return null; } catch {return null;}
  return '<'+url+'>'+(closing ? suffix.normalize('NFKC') : suffix);
}
function portfolioReference(line) {
  const match=/^\s*((?:참고용\s*)?(?:포트폴리오|작품집|작업 사례))\s*(\S+)\s*$/u.exec(line);
  if(!match)return null;
  const url=referenceDisplay(match[2]);
  return url ? match[1]+' '+url : null;
}
function mentionsDeliveryDate(line, hasOtherDate = false) {
  return /납품\s*(?:일정|일자|날짜|일)|납기/u.test(line) ||
    (bareDelivery.test(line) && dateOrCorrection.test(line)) || (!hasOtherDate && /날짜/u.test(line));
}

function readQuoteRequest(body, subject, sender = '') {
  const facts = { version: REQUEST_VERSION, scope: '', quantity: null, unit: '', revisions: null, deadline: '', review: false };
  const disputed = new Set();
  let sawOrderLine=false, sawScopeLabel=false, sawQuantityLabel=false;
  function addCondition(reason){
    facts.conditionConflict=[facts.conditionConflict,reason].filter(Boolean).join(' ');
  }
  function disputeDeadline(reason){
    if(reason)addCondition(reason);
    disputed.add('deadline');
    facts.review=true;
    facts.deadline='';
    delete facts.deadlineIsLimit;
  }
  function put(key, value) {
    if (disputed.has(key)) return;
    if (facts[key] !== '' && facts[key] !== null && facts[key] !== value) {
      facts.review = true;
      disputed.add(key);
      facts[key] = typeof value === 'number' ? null : '';
    } else facts[key] = value;
  }
  function putOrder(scope, qty, measure) {
    if (scope) put('scope', normalize(scope));
    const value = countOf(qty);
    if (value < 1 || value > 100000) facts.review = true;
    else { put('quantity', value); put('unit', measure); }
  }
  const otherCount = /(?:촬영|회의|공연|방문|결제|배송|주문)(?:\s*횟수)?(?:은|는|이|가)?\s*[:：]?\s*\S+\s*회/u;
  let previousDateWasOther=false,previousCountWasOther=false;
  const clauses = body.normalize('NFKC')
    .split('\n').filter(line=>!portfolioReference(line)).join('\n')
    .replace(/[,，]\s*(?=(?:수정(?:은|을|\s*횟수)?|(?:희망\s*)?(?:납품일|납기일?|납품\s*일정))(?:은|는|[:：\s]))/gu, '\n')
    .replace(/회로\s*(?:바꾸고|변경하고)\s*,?\s*(?=(?:희망\s*)?(?:납품일|납기))/gu, '회\n')
    .replace(/\?/gu, '?\n').split(/[\n;!。！]+|[.](?!\d)/u);
  for (let index=0;index<clauses.length;index++) {
    const line = normalize(clauses[index]).replace(/^[-*•]\s+/u, '');
    const correction=/^(?:정정(?:합니다|할게요|드립니다)?|바로잡습니다)\s*[:,，：]?\s*(.*)$/u.exec(line);
    if(correction){
      const next=normalize(correction[1] || clauses[index+1] || '').replace(/^[-*•]\s*/u,'')
        .replace(/(?:으)?로\s*(?:변경(?:합니다|해\s*주세요)|바꿉니다|바꿔\s*주세요)$/u,'로 부탁드립니다');
      // An unlabelled correction follows the most recent role for that value (e.g. a shoot date, not delivery).
      const nextOtherDate=otherDate.test(next);
      const labelledDate=dateLine.exec(next);
      const date=labelledDate || dateLine.exec('납품일 '+next);
      if(nextOtherDate || otherCount.test(next) ||
         previousDateWasOther && !labelledDate && date ||
         previousCountWasOther && !revisionLine.test(next) && revisionLine.test('수정 '+next)){
        if(nextOtherDate)previousDateWasOther=true;
        facts.review=true;
        if(!correction[1])index++;
        continue;
      }
      const revisions=revisionLine.exec(next) || revisionLine.exec('수정 '+next);
      facts.review=true;
      const weekdayIssue=date && weekdayConflict(date[1],date[0]);
      const limit=date && deliveryDateLimit(next,date[2]);
      if(weekdayIssue)disputeDeadline(weekdayIssue);
      else if(date && limit===null)disputeDeadline('메일의 날짜가 희망 납품일인지 꼭 지켜야 할 기한인지 확인해 주세요.');
      else if(date && facts.deadline && calendarKey(date[1]) && !disputed.has('deadline')){
        previousDateWasOther=false;
        facts.deadline=date[1];
        if(limit)facts.deadlineIsLimit=true;
        else if(labelledDate || desiredDelivery.test(next))delete facts.deadlineIsLimit;
      } else if(revisions && facts.revisions!==null && !disputed.has('revisions')){
        facts.revisions=countOf(revisions[1]);
      } else {
        const dateCorrection=mentionsDeliveryDate(next) || /월|\d{4}-/u.test(next);
        if(/수정|회/u.test(next) || !dateCorrection){
          facts.revisions=null;disputed.add('revisions');
        }
        if(dateCorrection || !/수정|회/u.test(next))disputeDeadline();
      }
      if(!correction[1] && (date || revisions))index++;
      continue;
    }
    const hasOtherDate=otherDate.test(line);
    if(hasOtherDate)previousDateWasOther=true;
    else if(dateLine.test(line))previousDateWasOther=false;
    if(otherCount.test(line))previousCountWasOther=true;
    else if(revisionLine.test(line))previousCountWasOther=false;
    if (/^(?:안녕하세요|감사합니다)[,，]?$/u.test(line)) continue;
    if (line.includes('?')) {
      facts.review = true;
      if (/수정/u.test(line)) { disputed.add('revisions'); facts.revisions = null; }
      if (mentionsDeliveryDate(line,hasOtherDate)) disputeDeadline();
      continue;
    }
    if (!line || /^(?:견적(?:서)?(?:을|를)?\s*(?:부탁드립니다|(?:요청|문의)(?:드립니다|합니다|드려요))|고맙습니다)$/u.test(line)) continue;
    let match = quantityLine.exec(line);
    if (match) {
      if (sawQuantityLabel) facts.review=true;
      sawQuantityLabel=true;
      putOrder('', match[1], match[2]); continue;
    }
    match = /^(?:품목|납품물|제작물|납품 범위)\s*[:：]\s*(.{1,100})$/u.exec(line);
    if (match) {
      if (sawScopeLabel) facts.review=true;
      sawScopeLabel=true;
      if (embeddedOrder.test(match[1])) facts.review=true;
      put('scope', normalize(match[1])); continue;
    }
    match = orderLine.exec(line);
    if (match) {
      if (sawOrderLine || embeddedOrder.test(match[1])) facts.review = true;
      sawOrderLine=true;
      putOrder(match[1], match[2], match[3]); continue;
    }
    match = revisionLine.exec(line.replace(/회(?:로|로\s*변경해|로\s*바꿔)\s*주세요$/u,'회'));
    if (match) { put('revisions', countOf(match[1])); continue; }
    if (/^수정(?:은)?\s*(?:없음|없이|없습니다)$/u.test(line)) { put('revisions', 0); continue; }
    match = dateLine.exec(line);
    if (match) {
      const key=calendarKey(match[1]);
      const limit=deliveryDateLimit(line,match[2]);
      const weekdayIssue=weekdayConflict(match[1],line);
      if(weekdayIssue){disputeDeadline(weekdayIssue);continue;}
      if(limit===null)disputeDeadline('메일의 날짜가 희망 납품일인지 꼭 지켜야 할 기한인지 확인해 주세요.');
      else if(!key || facts.deadline && (key!==calendarKey(facts.deadline) || limit!==Boolean(facts.deadlineIsLimit)))disputeDeadline();
      else if(!disputed.has('deadline') && !facts.deadline){
        facts.deadline=match[1];
        if(limit)facts.deadlineIsLimit=true;
      }
      continue;
    }
    if (/수정/u.test(line)) { disputed.add('revisions'); facts.revisions=null; }
    if (mentionsDeliveryDate(line,hasOtherDate)) disputeDeadline('납품일 변경 내용을 원문에서 확인해 주세요.');
    facts.review = true;
  }
  // A complete labelled order and a separate order line can be two orders at the same unit price.
  if (sawOrderLine && sawScopeLabel && sawQuantityLabel) facts.review = true;
  // An explicit replacement in the subject contributes the requested count only. A range word before or
  // after it (최대 · 까지 · 이내 …) keeps the whole phrase, so the title is checked as a qualified count.
  const correctedRevision=new RegExp('(?<!(?:최대|최소|약)\\s*)수정\\s*'+revisionNumber+'\\s*회(?:가|이)?\\s*(?:아닌|아니라|말고)\\s*(?:수정\\s*)?'+revisionNumber+'\\s*회(?!\\s*(?:까지|이내|이상|이하|미만|초과|내외|정도|쯤))','gu');
  subject=String(subject || '').replace(correctedRevision,(_match,oldCount,newCount)=>'수정 '+newCount+'회');
  const normalizedTitle=normalize(subject);
  const hasPaymentCondition=paymentCondition.test(normalizedTitle) || clauses.some(line=>paymentCondition.test(line));
  if (unitJoinedToItem(subject, facts)) facts.review = true;
  const heading = subjectAssessment(subject, facts, sender);
  if (heading === 'conflict' && !exactInquiryTitle(subject, facts, sender)) {
    facts.review = true;
    if (/수정/u.test(subject)) {
      const hints=[...subject.matchAll(revisionHint)];
      const qualified=/(?:아닌|아니라|말고|정정)/u.test(subject) || hints.some(match=>/^\s*(?:까지|이내|이상|이하|미만|초과|내외|정도|쯤)/u.test(subject.slice(match.index+match[0].length)) || /(?:최대|최소|약)\s*$/u.test(subject.slice(0,match.index)));
      const counts=[...new Set(hints.map(match=>countOf(match[1])))];
      if(qualified)addCondition('제목의 수정 범위와 본문에 적힌 횟수를 확인해 주세요.');
      else if (facts.revisions !== null && counts.some(value=>value!==facts.revisions)) {
        addCondition('제목에는 수정 '+counts.join('회·')+'회, 본문에는 수정 '+facts.revisions+'회로 적혀 있어요. 이번 수정 횟수를 확인해 주세요.');
      }
      if(qualified || !counts.length || counts.some(value=>value!==facts.revisions) || /수정/u.test(subject.replace(revisionHint,'')))facts.revisions=null;
    }
    const {entries:deliveries,ambiguous,weekdayIssue}=titleDeliveries(normalize(subject));
    if (weekdayIssue || ambiguous || deliveries.length || /납품일|납기|납품\s*일정/u.test(subject)) {
      const dates=[...new Set(deliveries.map(entry=>entry.date))];
      const bodyDate=calendarKey(facts.deadline);
      const differentDate=dates.some(value=>!bodyDate || calendarKey(value)!==bodyDate);
      const differentMeaning=deliveries.some(entry=>entry.limit!==Boolean(facts.deadlineIsLimit));
      if(weekdayIssue){
        disputeDeadline(weekdayIssue);
      } else if(ambiguous){
        addCondition('제목에 여러 일정이 적혀 있어요. 원문에서 납품일을 확인해 주세요.');
      } else if (bodyDate && differentDate) {
        const particle = /[036]$/u.test(facts.deadline) ? '으로' : '로';
        addCondition('제목에는 '+dates.join('·')+', 본문에는 '+facts.deadline+particle+' 적혀 있어요. 납품일을 확인해 주세요.');
      } else if (bodyDate && differentMeaning) {
        addCondition('메일에 적힌 날짜('+facts.deadline+')가 희망 납품일인지 꼭 지켜야 할 기한인지 확인해 주세요.');
      }
      if(ambiguous || !dates.length || differentDate || differentMeaning)disputeDeadline();
    }
  }
  if(recurringOrder.test(normalizedTitle) || clauses.some(line=>recurringOrder.test(line))){
    facts.review=true;
    facts.quantity=null;
    addCondition('기간별 수량이 적혀 있어요. 이번 견적의 총수량을 확인해 주세요.');
  }
  if(hasPaymentCondition){
    facts.review=true;
    addCondition('메일에 적힌 결제 조건을 확인하고 견적 작성에서 반영해 주세요.');
  }
  if (heading === 'confirm') facts.checkTitle = true;
  // 「지난번처럼 해줘」의 금액은 닫힌 꼴의 제목(exactInquiryTitle)일 때만 제목 확인 없이 낸다. 제목 낱말을 하나씩 지워
  // 'clear'로 읽는 길은 검수마다 새 빈틈이 나왔다(0.5.8 검수 GPT-O). 목록 요약은 checkTitle만 본다.
  // 보낸 사람 이름 앞붙임은 금지 낱말로 거르는 열린 칸이라 여기서는 받지 않는다(0.5.8 Fable 설계 검토 — 「[당일] … 견적」).
  if (heading !== 'confirm' && exactInquiryTitle(subject, facts, sender, false)) facts.exactTitle = true;
  return facts;
}

// 답장 초안이 손님에게 무엇을 물을지 정할 때만 쓴다. 금액에 쓰는 값은 readQuoteRequest가 따로 엄격하게 읽는다.
// 이미 적어 준 조건을 되묻는 쪽이 빠진 조건을 덜 묻는 쪽보다 나빠서, 값을 확정하지 못해도 적은 흔적이 있으면 말한 것으로 본다.
const either = (...parts) => '(?:'+parts.join('|')+')';
const roughCount=String.raw`(?<![가-힣])(?:한두|두어|두세|세네|서너|대여섯|예닐곱|열댓|수[십백천]|[일이삼사오육칠팔구]?[십백천]여)`;
const amount=either(String.raw`(?<![\d,])(?<!제\s?)\d[\d,]{0,9}`,'(?<![가-힣])(?!(?:세부|세종|두부))(?:'+nativeCounts+')',roughCount)+String.raw`(?:\s*[백천만]){0,2}(?:\s*여)?\s*`;
const length=String.raw`(?<!당\s*(?:약\s*)?)(?<!\d)\d{1,3}\s*(?:초|분)`;
const footage=either('영상','광고','릴스','쇼츠','숏츠','숏폼','필름','애니','인트로','뮤비','뮤직비디오','음원','음악','노래','곡','녹음','내레이션','나레이션','자막','더빙')+String.raw`(?!\s*(?:통화|회의|미팅))`;
const countTail=String.raw`(?=$|[^\p{L}\p{N}]|[이인입가은는을를의씩도만에께과와랑로면]|한테|예요|으로|하고|정도|쯤|분량|가량|내외|짜리|까지|부터|뿐|기준|(?:고요?|라|나)(?=[\s,~]|$)|라서|네요|지만|니까|(?<!\d\s개)요(?![가-힣]))`;
// 「수량은 아직 모르겠어요」, 「일정은 알아서 해 주세요」처럼 정하지 않았다는 답도 답이다.
const undecided='(?:미정|모르|모름|몰라|알아서|고민|나중|추후|아직|협의|상의|[안못]\\s*정|정하지|정해지지)';
const saidCount=new RegExp(either(
  amount+either(...UNITS,'종류','개소','칸','켤레','병','판','화','팩','롤','상자','묶음','마리','송이','다발','쌍','접시','매','컷','점','권','쪽','페이지','벌','박스','통','자루','봉지','캔','채(?![가-힣])','동(?!안|시|네|일|영상)','명분','명','식구','인분','곡','강','차시','회차','부작','버전','자','단어','문항')+countTail,
  // 「3개고요」, 「20장이거든요」처럼 숫자에 붙여 쓴 말은 꼬리를 가리지 않는다.
  String.raw`(?<![\d,/.])(?<!제\s?)\d[\d,]{0,9}[백천만]{0,2}(?:개(?![월년국]|사(?!이))|장(?!소)|편|부(?![터탁])|명(?!함)|세트|벌|권|매|컷|인분|상자|박스|마리|송이|페이지)(?!당)`,
  // 「매장 3곳」, 「여덟 사람」, 「이웃 열 집」. 「두 곳에 문의했어요」와 「한 곳에 맡기고 싶어요」는 수량이 아니다.
  either(String.raw`(?<![\d,.])(?!1\s?[곳군])\d{1,4}\s?(?:곳|군데|호실|교실|객실|사람)`,'(?<![가-힣])(?!한|네\\s?집)(?:'+nativeCounts+')\\s?(?:곳|군데|호실|교실|객실|사람|가정|가구|세대|집|인)')+countTail+String.raw`(?!(?:에|에도|을|은|과|정도)?\s*(?:문의|비교|알아|물어|연락))`,
  // 「하객 아흔 분」, 「수강생 12분께」, 「어르신 70분 점심」. 「한 분」과 홀로 선 「12분」은 사람 수로 보지 않는다.
  '(?<![가-힣])(?!한)(?:'+nativeCounts+')\\s?분(?=$|[^가-힣]|[께이의을은도씩만들]|에게|정도|쯤)',String.raw`(?<!\d)\d{1,4}\s?분(?:께|에게|한테|들)`,
  // 「떡 한 말」, 「쌀 두 되」. 「제가 한 말」과 섞이지 않게 곡식과 떡 이름 뒤에서만 본다. 「로고 2안 정도」는 시안 수다.
  String.raw`(?:떡|쌀|콩|팥|깨|송편|백설기|절편|인절미)[^\n]{0,8}?\s?(?:반|한|두|세|네|닷|\d{1,2})\s?(?:말|되)(?=$|[^가-힣]|쯤|정도|만|로|을|를|이|요|씩|짜리|반)`,
  String.raw`(?<![\d,.])[2-9]\s?안(?:이?요)?(?![가-힣])(?!\s*(?:중|대로|로))`,String.raw`(?:명함|전단지?|스티커|포스터|리플[렛릿]|엽서|카드|봉투|쿠폰|라벨)\s?천장(?!에|용|형|등|으로|\s*(?:부착|시공|도배))`,
  // 「에어컨 두 대」, 「스무 평」, 「세 시간」처럼 말로 적은 수. 「세대」, 「열대」, 「한 팀으로」, 「한 시간 뒤」는 수량이 아니다.
  '(?<![가-힣])(?!(?:[세열한]대|한\\s?[면석팀층]))(?:'+nativeCounts+'|한두|두어|두세|세네|서너|대여섯)\\s?(?:평|대|줄|면|석|팀|층|세대|가구|부스|슬라이드|장면|트랙|챕터|꼭지|문장|글자|그루|미터|시간(?!\\s*(?:이내|안(?!내)|내(?![년일용부외])|뒤|후|전(?![체부])|만에|거리)))'+countTail,
  String.raw`(?<![가-힣])(?:원|투|쓰리)\s?룸`,String.raw`(?:(?<![가-힣])(?:하루|이틀|사흘|나흘|일주일)|(?<![\d/.월]\s?)\d{1,2}\s?일)\s?(?:동안|간(?![가-힣])|짜리|내내|종일|일정(?:이고|이에요|이며|입니다|으로))(?![^\n]{0,8}(?:답|연락|회신|기다|걸[리려]|고민))`,String.raw`\d\s?층(?:짜리|\s?(?:기준|규모|전체))`,
  // 「명함 오백 장」, 「이십 명」, 「원고 이백 쪽」. 「천장」, 「천부」와 「이십 개월」은 뺀다.
  String.raw`(?<![가-힣])(?:(?:[일이삼사오육칠팔구]?[천백십]){1,3}[일이삼사오육칠팔구]?|[일이삼사오]?만)(?:\s|(?<!(?<![이삼사오육칠팔구])천)|(?=개|권|매|벌|병|세트|박스|상자))(?:장|개(?!월)|부|명|인|벌|세트|박스|인분|명분|매|쪽|페이지|컷|평|줄|권|종|편|건|곳|석|가구|세대|병|상자|마리|송이|다발|그루|단어|문항|글자|자|미터|시간)`+countTail,
  either('어르신','손님','하객','고객','내빈','선생님','참석자','참가자','수강생','학부모','부모님','교직원','직원','사원','회원','봉사자','관객')+String.raw`(?:님|들)?\s*(?:약|총|모두)?\s*(?:\d{1,4}|(?:[이삼사오육칠팔구]?[백십]){1,2})\s?분(?!\s*(?:거리|분량|짜리|동안|뒤|후|전))`,
  // 「1식」, 「33평」, 「4인 가족」, 「에어컨 3대」처럼 숫자 뒤에서만 세는 말로 본다. 「한식」, 「20대 여성」, 「1인 기업」은 수량이 아니다.
  String.raw`(?<![\d,.])\d[\d,]{0,6}\s?(?:식|평대?|면|줄|석|팀|세대|가구|가정|(?<=\d{2}\s?)집|호실|부스|슬라이드|장면|씬|트랙|챕터|꼭지|문장|글자)`+countTail,
  String.raw`(?<![\d,.])(?:[2-9]|\d{2,4})\s?인`+countTail+String.raw`(?!\s*(?:규모|기업|회사|사업|창업|스튜디오|체제))`,
  String.raw`(?<![\d,.])(?![1-9]0\s?대)\d{1,4}\s?대`+countTail,String.raw`\d\s?박\s?\d\s?일`,
  // 촬영, 강의, 진행처럼 시간으로 맡기는 일. 「24시간 이내 회신」은 뺀다.
  String.raw`(?<![\d,.])\d{1,3}\s?시간(?!\s*(?:이내|안(?!내)|내(?![년일용부외])|뒤|후|전(?![체부])|만에|거리|[가-힣]{0,3}\s*(?:운영|영업|상담|대기)))`,
  String.raw`\d\s*(?:초|분)\s*으로\s*(?:[^\s]{1,6}\s+)?(?:압축|줄|편집|만들|제작|요약)`,
  // 거래처가 줄여 적는 「10EA」, 「300pcs」, 「서브 5P」. 영상 해상도 1080p는 수량이 아니다.
  String.raw`(?<![\d,.])(?!(?:240|360|480|540|720|1080|1440|2160|4320)\s?[Pp])\d[\d,]{0,6}\s?(?:[Ee][Aa]|[Pp][Cc][Ss]?|[Pp]|[Ss][Ee][Tt]|[Bb][Oo][Xx])(?![A-Za-z\d])`,
  either(String.raw`\d`,'(?<![가-힣])(?:세|네|다섯|여섯|일곱|여덟|아홉|열)')+String.raw`\s*가지(?!고|\s*(?:문의|질문|여쭤|여쭙|궁금))`,
  // 「하나도 없어요」와 「얼마나 하나요」는 수량이 아니고 「테이블 하나도 필요합니다」와 「포스터 하나요」는 수량이다.
  String.raw`(?:수량[은이]?\s*|(?<![가-힣])(?<!(?:[은는을를이가도서게나제마야쯤마]|정도)\s))하나요(?![가-힣])`,
  String.raw`(?<![가-힣])하나(?:만|씩|를|로|랑|와|하고|면|이면|예요|입니다|(?:고요?|라)(?=[\s,~]|$)|[\s,]|$|도(?=\s*(?:더|또|같이|따로|필요(?!\s*없)|부탁|주문|의뢰|제작|만들|맞추|맡기|견적)))(?!\s*(?:더\s*)?(?:여쭤|여쭙|물어|문의|궁금|확인))`,
  String.raw`(?<![가-힣])단\s?건(?=$|[^\p{L}\p{N}]|[이입으])`,String.raw`수량[^\n\d]{0,6}(?:\d|협의|미정|추후)`,String.raw`(?<![가-힣])(?:반나절|반일|한나절)(?!권)`,
  // 「로고 1, 명함 200, 1월 중」처럼 이름 뒤에 숫자만 적은 답. 「성수이로 12, 3층」은 주소고 「예산 100, 최대 150」은 금액이다.
  String.raw`(?:^|[,/])\s?(?!수정|교정|납기|납품|예산|날짜|마감|희망|최대|최소|예상|금액|가격|비용|전화|연락처|팩스)[가-힣A-Za-z]{2,8}(?<![로길동]|번호)\s?:?\s?[1-9]\d{0,4}(?:\s?(?:정도|쯤|가량|이상|내외))?(?=\s?(?:$|[,/](?!\d)))`,
  // 우리 물음에 「200 정도」, 「소량」, 「90초」만 적은 답과 치수별로 적은 「S 3 M 5 L 2」. 「1/20」의 1은 수량이 아니다.
  String.raw`(?:^|,|(?<!\d\s?)/)\s?(?:(?:총|약|대략)\s?)?(?:[1-9]\d{0,4}(?:\s?(?:정도|쯤|가량))?|소량|대량|\d{1,3}\s?(?:초|분)(?:\s?\d{1,2}\s?초)?)(?:이?요|이에요|예요|입니다)?(?=\s?(?:$|,|/(?!\s?\d)))`,
  String.raw`(?<![A-Za-z])(?:X{0,3}[SL]|M|[2-5]XL)\s?[:-]?\s?\d{1,3}\s?[장벌개]?[,/ ]\s?(?:X{0,3}[SL]|M|[2-5]XL)\s?[:-]?\s?\d`,
  String.raw`(?<![가-힣])(?:몇|여러)\s?(?:개|장|벌|편|명|권|부|세트)(?:만(?!에)|씩|이?요(?![가-힣])|\s?(?:정도\s?)?(?:필요|만들|주문|생각|부탁|맞추))`,
  // 「3개월치 편집」, 「4주 과정」, 「5kg」, 「100㎡」
  String.raw`(?:\d{1,2}\s?(?:개월|주일?|일)|(?<![가-힣])(?:한|두|세)\s?달|일주일|보름)\s?치(?![가-힣]{2})`,String.raw`\d{1,2}\s?(?:주|개월)\s?(?:과정|코스|프로그램)`,String.raw`\d\s?(?:제곱미터|평방미터|m2(?!\d)|kg|킬로|톤)(?![A-Za-z])`,
  // 「강의 3회 수정 없이」의 3회는 강의 수다.
  String.raw`(?:강의|수업|교육|레슨|클래스|특강|강연|촬영|공연|세션|워크[숍샵]|코칭|청소)\s?(?:총\s?)?\d{1,3}\s?회(?!차)`,
  // 「1월 23일 오후 1시부터 5시까지」처럼 행사 날에 시간을 적은 일은 그 시간이 맡길 분량이다.
  String.raw`(?:\d\s?일|\d/\d{1,2})[^\n]{0,12}?(?:\d{1,2}\s?시(?:\s?반)?|\d{1,2}:\d{2})\s?(?:부터|에서|[~-])\s?(?:오전|오후|저녁|밤)?\s?(?:\d{1,2}\s?시|\d{1,2}:\d{2})(?![^\n]{0,12}(?:사이|통화|전화|연락|미팅|방문|회의|상담))`,
  String.raw`(?:수량|(?<![가-힣])[개부편장매권건종곡]\s?수|인원(?:\s?수)?|분량|길이)[은는도이가]\s*[^\n\d]{0,8}?`+undecided,
  // 「몇 장 할지는 아직 못 정했고 단가가 궁금해요」
  String.raw`(?<![가-힣])몇\s?(?:개|장|명|벌|권|부|편|쪽|페이지|분|곡|대|세트)[^\n]{0,10}(?:모르|몰라|[안못]\s?정|고민|미정)`,
  // 「3분짜리 소개 영상」, 「분량: 30초」처럼 길이를 적은 일은 그 길이가 맡길 분량이다.
  String.raw`\d\s*(?:초|분|시간)\s*(?:분량|짜리)`,String.raw`(?:길이|러닝\s*타임|분량)[^\n\d]{0,6}\d`,
  length+String.raw`\s*(?:내외|이내|안팎|안쪽|이하)(?!\s*(?:에|거리|통화|상담|미팅))`,
  // 「강연은 40분이고」, 「어르신 40분입니다」
  length+String.raw`(?:\s?(?:정도|쯤))?(?:이고|입니다|이에요|예요|이며)`,
  String.raw`(?:공연|강의|강연|특강|연주|축가|통역|수업|레슨|무대)[^\n]{0,8}?`+length+String.raw`(?!\s*(?:거리|뒤|후|전|만에))`,
  length+String.raw`(?:\s*(?:내외|이내|안팎|정도|쯤|가량))?[의인]?\s*(?:[^\s]{1,8}\s+){0,3}[^\s]{0,8}`+footage,
  footage+String.raw`[^\n]{0,14}?`+length+String.raw`(?!\s*(?:거리|뒤|후|전|만에))`),'u');
// 「직원 12명 도시락」과 「매장 3곳 간판」의 수는 맡길 양이고, 「직원 5명인 작은 회사」와 「매장 3곳을 운영합니다」의 수는 소개다.
const venue='[^\\s,]{0,6}'+either('회사','기업','업체','스타트업','가게','카페','식당','공방','학원','병원','스튜디오','브랜드','프랜차이즈','체인','커뮤니티','채널','블로그','사이트','서비스','쇼핑몰','여행사','출판사','기획사','대행사','팀')+String.raw`(?:[입이예인로에를을가는은고의,]|\s*(?:$|소개|홍보|대표|사장|원장))`;
const introducing=(names, counter) => new RegExp(names+String.raw`(?:\s*수)?[은는이가만도]?\s*(?:약|총|현재|모두|전부)?\s*`+amount+counter+either(
  String.raw`(?=[가-힣]{0,2}\s*(?:(?:정도|남짓|안팎|규모의?|모두|다|함께|같이)\s*)?`+either(String.raw`(?:[^\s,]{1,8}\s+){0,2}`+venue,'일하','(?:재택\\s?)?근무','운영','보유','가진','있','넘','돌파','다녀','규모','되','됩','돼')+')',
  String.raw`(?=\s*(?:정도|쯤)?\s*(?:입니다|이에요|예요|이[고며요]|인데|[,)]|$))`),'gu');
const staffCount=introducing(String.raw`(?<!(?<![가-힣])전\s?)`+either('회원','고객','직원','팀원','구성원','사원'),'명'), shopCount=introducing(either('매장','지점','가맹점','점포'),'(?:개|곳|군데)');
// 「강사가 15명인 학원」, 「손님이 한 달에 500명쯤 오는 공방」, 「학생이 45명인 피아노 교습소입니다」
const venueSize=new RegExp(amount+'(?:명|곳|군데)'+either(
  String.raw`인\s+(?:[^\s,]{1,8}\s+){0,2}[가-힣]{1,8}(?:숍|샵|소|실|점|집|원|관|방|장|센터|펜션|호텔|마트|약국)(?:입니다|이에요|예요|인데|이고)`,
  String.raw`(?:[인의]|[가-힣]{0,2}\s*(?:정도\s*)?(?:있는|되는|넘는|오는|오시는|찾는|찾아오는|다녀가는|방문하는|이용하는))\s*(?:[^\s,]{1,8}\s+){0,2}`+venue),'gu');
// 사람이나 가게마다 하나씩 맡기는 일이면 「직원은 14명입니다」처럼 적은 수도 맡길 양으로 본다.
const perPerson=new RegExp(either(String.raw`사무실\s?(?:이사|이전)`,'이사(?=\\s|견적|비용)','도시락','케이터링','다과','간식','식사','회식','뷔페','티셔츠','유니폼','명함','명찰','이름표','사원증','답례품','선물','송년회','체육대회','야유회','워크[숍샵]','마다','각각',
  String.raw`단체\s?(?:티|복|사진)`,String.raw`(?:증명|프로필)\s?(?:사진|촬영)`,String.raw`(?:교육|강의|강연|특강|클래스)(?!\s*(?:용|영상|자료|교재|콘텐츠|홍보|실))`),'u');
const perShop=/간판|청소|방역|메뉴판|안내판|현수막|배너|포스터|인테리어|설치|마다|각각/u;
const everyDay=String.raw`(?:하루|한\s?달|매일|매달|월)(?:에)?\s*(?:평균\s*)?`, customers=either('주문','방문','손님','고객','문의','예약','배송','택배','판매')+String.raw`(?:\s*손님)?[은는이가도]?\s*`;
// 구독자 10만 명처럼 회사를 소개하는 수, 이미 만들었거나 보고 온 작업의 수는 이번 수량이 아니다.
const manyPeople=either(amount,String.raw`(?<![가-힣])(?:[일이삼사오육칠팔구]?[천백십]){1,3}\s?`,String.raw`(?<![가-힣])[일이삼사오]?만\s?`);
const otherCount=new RegExp(either('하나\\s?하나',String.raw`(?:(?:마케팅|영업|기획|총무|개발|홍보|운영|사업|경영|인사|생산|관리|지원|구매)\s?\d\s?(?:팀|부|본부|실)|디자인\s?\d\s?(?:팀|본부|실))`,
  either('구독자','팔로워','가입자','이용자','사용자','방문자','방문객','이용객',String.raw`블로그\s?이웃`,String.raw`채널\s?친구`,'다운로드','조회\\s?수?','후기','리뷰','단골')+String.raw`(?:\s*수)?[은는이가만도]?\s*(?:하루\s*|한\s?달\s*|월\s*)?(?:약|총|현재|평균)?\s*`+manyPeople+String.raw`(?:\d{1,4}\s*[백천]?\s*)?`+
    String.raw`(?:명|건|회|개)(?!\s*(?:정도)?[이가]?\s*(?:대상|기준|참|들을|배울|교육|촬영|쓸|입을|받을|먹을|볼|사용할|이용할))`,
  // 「하루 주문이 40건쯤」, 「주문이 하루 평균 80건」
  either(everyDay+customers,customers+everyDay)+String.raw`(?:약|총|평균)?\s*`+amount+'(?:건|명|개)',
  amount+String.raw`(?:[명인평석]|사람)(?:이서|이|의)?\s*(?:규모(?:의|인)?\s*(?:작은\s*)?(?:회사|기업|스타트업|업체|조직|사업장|가게|카페|식당|학원|병원|팀)|일하|운영|근무|쓰는|이용하)`,
  // 「3개 업체 비교」, 「참고 링크 2개」, 「궁금한 점 2가지」
  amount+String.raw`(?:개|곳)\s*(?:의\s*)?(?:업체|회사|제작사|스튜디오|에이전시|대행사)`,String.raw`(?:업체|회사|제작사|대행사)\s*`+amount+'(?:개|곳)',
  String.raw`(?:참고|레퍼런스|링크(?!드인))[^\n]{0,14}?`+amount+'(?:개|장|편|건|종|컷)',
  String.raw`(?:질문|궁금한\s*(?:점|것|게)|문의\s*(?:사항|드릴\s*(?:것|점|게)))[^\n]{0,8}?(?:\d|두|세|네)\s*(?:가지|개)`,
  // 「한 페이지에 얼마인가요」, 「1개당 가격」은 낱개 값을 묻는 말이다.
  String.raw`(?:(?<![가-힣])한|(?<!\d)1)\s?[가-힣]{1,3}\s?(?:당|에)\s*(?:얼마|단가|가격|비용|금액|견적)`,
  // 「미팅 1시간」, 「30분 통화」, 「주차 1시간」, 「걸어서 10분」
  String.raw`주차[^\n]{0,8}?\d{1,2}\s*시간`,String.raw`(?:걸어서|도보로?|차로|까지|에서)\s*(?:약\s*)?\d{1,3}\s*분`,
  String.raw`(?:미팅|통화|회의|상담|방문)[은는이을를]?\s*(?:약\s*)?(?:\d{1,3}|한|두)\s*(?:시간|분)`,String.raw`(?:\d{1,3}|(?<![가-힣])[한두])\s*(?:시간|분)\s*(?:정도\s*|쯤\s*)?(?:미팅|통화|회의|상담)`,
  amount+either(...UNITS,'곳','군데')+String.raw`[을를]?\s*(?:운영|(?:만들었|제작했|진행했|맡겼|올렸)(?!으면)|보고\s+(?:[^\s]{1,12}\s+){0,3}(?:연락|문의|메일))`),'gu');
const saidTimes=/(?<!제\s?\d{0,3})\d\s*회(?=$|[^\p{L}\p{N}]|[이인입가는를로요]|씩|정도)/u;
const times=String.raw`(?:\d\s*(?:[~-]\s*\d\s*)?(?:회|번(?!호|역|째|\s*(?:페이지|컷|장|파일|시안))|차(?!\s*시안)|[Rr](?![A-Za-z\d])|라운드|교(?![가-힣])|교(?=까지|로|를|이|정도|쯤|씩))|(?:`+roughCount+String.raw`|(?<![가-힣])(?:한|두|세|네|다섯))\s*(?:번(?!호|역|째)|차례|회))`;
const countedRevision=either(
  String.raw`(?:수정|피드백|교정|보정|컨펌|리터치|리비전|시안\s*(?:확인|변경|교체))[^\n]{0,24}?`+times,
  // 「시안은 두 번 보고 싶어요」
  String.raw`시안[은을이]?\s*(?:[^\s]{1,6}\s+)?`+times+String.raw`\s*(?:정도\s*|쯤\s*|까지\s*|이상\s*)?(?:보|받|확인|검토)`,
  // 「메뉴 바꾸는 건 한두 번은」, 「맛 조정은 첫 주에 두 번」, 「한 번 정도 검토하고 고칠 수 있으면」
  String.raw`(?:바꾸|바꿀|변경|고치|고칠|(?<!(?:금액|가격|예산|단가|비용) ?)조정)[^\n]{0,8}?`+times,
  times+String.raw`\s*(?:정도|쯤|까지|이내|이하|씩)?(?:의|은|는|만|도)?\s*(?:더|무료|무상)?\s*(?:(?:검토|확인|보)[가-힣]{0,3}\s+)?(?:수정|피드백|교정|보정|고치|고칠|고쳐|고쳤|조율|조정|변경|바꾸|바꿀|바꿔|바뀔|다듬|손보|손봐|재작업|다시\s*(?:작업|제작|그려|만들|봐))`,
  // 우리 물음에 「2편, 20일, 2회요」나 번호 목록으로 답하면 홀로 선 「2회」는 수정 횟수다.
  String.raw`(?:^|[,/])\s?(?:\d\s?회|(?<![가-힣])(?:한|두|세)\s?번)(?:이?[요면]|입니다|정도)?(?=\s?(?:$|[,/]))`,
  // 「로고 1개 1월 말 3회」처럼 빈칸으로만 이은 답. 「월 2회」와 「강의 3회」는 뺀다.
  String.raw`(?:\d\s?(?:개|장|편|부|일|종)|월\s?(?:말|초|중순)|까지)\s(?:\d\s?회|(?:한|두|세)\s?번)(?:이?요|입니다|정도)?(?=\s?(?:$|[,/]))`,
  String.raw`때까지\s*(?:계속\s*)?(?:수정|고치|고쳐)`,String.raw`(?:수정|교정)[^\n]{0,14}?(?:들|될|나올)\s?때까지`,
  // 책을 만드는 일에서는 수정을 「2교까지」처럼 센다.
  String.raw`(?:\d|초|재|삼)\s?교(?:까지|\s*포함)`);
const saidRevision=new RegExp(either(countedRevision,
  String.raw`(?:수정|변경)[은는이도]?\s*(?:(?:따로|굳이)\s*)?(?:불가|안\s*(?:합|해도|하[셔려]|할))`,String.raw`고칠\s?(?:부분|곳|데|것|거|점)[은는이도]?\s*(?:따로\s*|별로\s*|거의\s*)?없`,
  String.raw`(?:수정|교정)[은는이도]\s*(?:아마\s*|좀\s*|꽤\s*)?(?:거의|많지|많이|많을|자주|여러|넉넉|충분|크게|소폭|조금|약간|최소|적게)`,
  // 줄여 적은 「수정두번」, 「수정2」, 「수정횟수 3」, 「수정: 2」, 「수정x」
  String.raw`(?:수정|교정)(?:\s?(?:횟수|범위))?\s?[:은는]?\s?(?:(?:한|두|세|네|다섯|여러)\s?(?:번|차례)|\d(?=\s?(?:이?요|$|[,/.]))|[xX×](?![A-Za-z]))`,
  // 「수정 몇 번이든 괜찮으니」, 「수정 사항은 출시 전까지 계속 있을 것 같은데」
  String.raw`(?:수정|교정)[^\n]{0,10}?몇\s?(?:번|회)\s?(?:이든|이라도|하는)`,String.raw`(?:수정|교정)[^\n]{0,16}?계속`,
  // 「수정은 몰라요」, 「수정도 알아서 해 주세요」처럼 횟수 없이 답한 말. 「로고 수정은」은 맡길 일이라 뺀다.
  String.raw`(?:^|[요고며다서데만,)])\s?(?:수정|교정)\s*(?:횟수|범위)?\s*(?:[은는도]|:)(?=[^\n]{0,30}`+undecided+String.raw`|(?![^\n]{0,40}(?:나요|까요|가요|[은는한]지|궁금|여쭤|여쭙|문의|알려\s?주|얼마|몇|어떻|어떤|어디|비용))\s*[^\s])`,
  // 「수정은 몇 번까지 괜찮으세요?」, 「무제한 수정 가능한가요?」는 손님이 묻는 말이다.
  String.raw`무제한\s*수정(?!\s*(?:이\s*)?(?:가능|되|인가|인지))`,
  String.raw`(?:수정|교정)(?![^\n]{0,30}몇)[^\n]{0,24}?(?:없|괜찮|협의|상의|의논|논의|얘기|이야기|추후|상관|알아서|(?:무제한|무상|무료)(?!\s*(?:으로\s*)?(?:제공\s*)?(?:인가|인지|가능(?!한\s)|되|해\s*주시나)))`),'u');
const everyRevision=new RegExp(countedRevision,'gu');
// 횟수 없이 「디자인 수정은 자유롭게 하고 싶어요」, 「문구는 여러 번 바꿔 볼게요」처럼 이번 일의 수정을 입에 올린 손님에게도 되묻지 않는다.
// 「수정은 몇 번까지 되나요」는 우리에게 묻는 말이고, 「홈페이지 수정 부탁드립니다」와 「로고를 수정하고 싶어요」는 맡길 일이다.
const often=either(String.raw`(?:여러|몇)\s?(?:번|차례)`,'자주','자유롭게','계속','중간에',String.raw`마음에\s*안`,'부족한','완성','마감','마무리','확인');
const revisionTalk=new RegExp(either(
  String.raw`(?<!(?:^|\s)(?:저희|저|우리|이번에|지금|현재|여기|내용|작업|의뢰|용건))[은는]\s[^\n]{0,30}?(?:수정|교정)(?!쇄|\s?교열)`,String.raw`(?:(?:수정|교정)(?:\s?(?:횟수|범위))?|고치는\s?(?:것|거|일))[은는]|고치는\s?건`,String.raw`[은는]\s한\s?번만\s?(?:더\s?)?(?:봐|확인|검토)`,
  String.raw`(?:수정|교정)[이을를]?\s*(?:요청|사항)?[이을를은는]?\s*(?:많|자주|여러|조금|약간|자유|몇|계속|있을|생길|드릴|드리|받)`,
  often+String.raw`(?!\s?고장)[^\n]{0,16}?(?:수정|교정|고치|고쳐|고칠|바꾸|바꿔|바꿀|바뀔|바뀌|다듬|손보|손봐|손볼)`,String.raw`[은는]\s(?:조금|약간|살짝)\s?(?:고쳐|바꿔|바뀔|다듬|손봐)`),'u');
const revisionElse=new RegExp(either(
  String.raw`(?:나요|까요|가요|[은는한인]지|은가|죠|궁금|여쭤|여쭙|문의|얼마|어떻|어디)`,String.raw`알려\s?주`,String.raw`몇\s?(?:번|회)\s?(?:까지|정도\s?(?:까지|가능|되)|가능|되)`,
  String.raw`(?:수정|교정)[은는도]?\s*(?:의뢰|부탁|견적|비용|작업|건(?![가-힣])|이요|요(?![가-힣]))`,String.raw`(?:수정|교정)\s?(?:이\s*)?(?:가능한|할\s?수\s?있는|되는)\s`),'u');
// 「수정 넉넉히」, 「수정 시안 보고 정할게요」처럼 쉼표나 줄로 나눠 적은 답. 「수정 부탁드립니다」와 「수정 전 파일」은 아니다.
const revisionPiece=/(?:^|[,\/])\s?(?:수정|교정)\s(?!(?:좀\s?)?(?:부탁|의뢰|견적|비용|작업|건(?![가-힣])|문의|요청|가능|원[해합]|필요[해합]|[해하]|및|후|전|본|사항|업체|전문|내용|교열))[^\n,\/]{1,16}(?=$|[,\/])/u;
const clauses=line => line.split(/,|(?<=[은는인던]데|(?<!보)고|며)\s(?!나[서면])/u);
const mentionsRevision=line => revisionPiece.test(line) && !asksUs.test(line) || clauses(line).some(part => revisionTalk.test(part) && !revisionElse.test(part));
// 「수량은 정해지면 말씀드릴게요」, 「납품일: 편하실 때」처럼 물은 것에 어떤 말로든 답했으면 들은 것이다. 「납기는 얼마나 걸리나요」는 우리에게 묻는 말이다.
const asksUs=new RegExp(either('나요','까요','가요','[은는한인]지','은가','죠','궁금','여쭤','여쭙','문의','얼마','어떻','어디','언제(?!든|라도)','몇',String.raw`알려\s?주`),'u');
const quantityTopic=/(?:수량|(?<![가-힣])[개갯부편장매권건종곡쪽벌]\s?수|(?:페이지|글자|단어|하객|손님|참석자|참가자|학생|사람)\s?수|인원|분량|면적|평수)(?:[은는도]\s|\s?:\s?(?=[^\s:]))/u;
const dateTopic=/(?:날짜|일정|납기일?|납품일|희망일|기한|마감일|시기|(?<![가-힣])날|일시)(?:[은는도]\s|\s?:\s?(?=[^\s:]))/u;
const answers=(line, topic) => clauses(line).some(part => topic.test(part) && !asksUs.test(part.replace(topic,' ')));

// 「납품일은 1/20, 수정은 2회」처럼 쉼표로 이은 답도 날짜다. 쉼표 뒤에 천 단위 금액이나 또 다른 분수가 이어질 때만 뺀다.
const notAmount=String.raw`(?![\d/만]|,\d{3}|,\s?\d{1,2}\s?[/.]\s?\d)`;
const monthDay=mark=>String.raw`(?<![\d.,:/])(?:0?[1-9]|1[0-2])\s?`+mark+String.raw`\s?(?:0?[1-9]|[12]\d|3[01])`+notAmount;
const date=either(String.raw`(?!(?:1\s?/\s?[2-4]|2\s?/\s?3|3\s?/\s?4)(?!\d))`+monthDay('/')+String.raw`(?:\s?일)?(?!\s*(?:분기|크기|사이즈|스케일|페이지|쪽|지면|분량|[Pp]))`,
  String.raw`\d{4}\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}(?:\s*일)?`,String.raw`(?<![\d.,/-])2[5-9]\s?[./-]\s?(?:0?[1-9]|1[0-2])\s?[./-]\s?(?:0?[1-9]|[12]\d|3[01])(?![\d-])`,
  String.raw`\d{1,2}\s*월(?!호)(?:\s*\d{1,2}\s*일|\s*(?:초|중순|하순|말|(?:첫|둘|셋|넷)째\s*주|마지막\s*주))?`,
  String.raw`(?:(?:이번|다음|다다음)\s*주\s*)?[월화수목금토일](?:요일|욜)`,String.raw`(?:이번|다음|다다음|(?<![가-힣])다?담)\s*(?:주말?|달)`,'내일모레','내일','모레',String.raw`(?<![가-힣])낼(?=\s?(?:까지|오전|오후|아침|점심|저녁|당장|바로))`,String.raw`(?<![가-힣])(?:금|차|내)주(?=$|\s|까지|중|내|안|에|말|초)`,'(?:월|연|주)말(?!반|마다|농장|부부|\\s?결산)','(?<![가-힣])연내','(?<![가-힣])급건','[Aa][Ss][Aa][Pp]|A[.]S[.]A[.]P');
const season=String.raw`(?:(?:올해|내년|이번|다음)\s*)?(?:봄|여름|가을|겨울|(?:상|하)반기|[1-4]\s*(?:/\s*4\s*)?분기|(?:연|월)초|새해)|올해|내년`;
// 「3개월치 편집」, 「오픈 10주년」, 「1.5배」처럼 납품일이 아닐 수도 있어 앞뒤 말까지 본다.
const span=either(String.raw`(?<![\d.,:])\d{1,2}\s*[/.]\s*\d{1,2}`+notAmount,String.raw`(?<!\d)\d{1,3}\s*(?:일|주(?!년)일?|개월|달|영업일)`,
  String.raw`(?:한|두|세|일|이|삼)\s*(?:주일?|달|개월)`,'보름(?!달)',String.raw`(?<![가-힣])(?:이틀|사흘|나흘|닷새|열흘)`,'오늘',season);
const event=either('행사','팬미팅','콘서트','페스티벌','시상식','총회','오픈','개업','출시','런칭','론칭','발표','전시회?','박람회','축제','공연','대회','세미나','워크[숍샵]','모임','예식','결혼식?','돌잔치','생일','생신','기념일','이사','입주','개강','개학','신학기','(?:새\\s?)?학기(?:\\s?시작)?','입학식?','졸업식?','방학','크리스마스','송년회','신년회','연말','명절','추석','설날?','새해','휴가','장마','성수기','시즌','수능','시험')+String.raw`(?:\s*연휴)?`;
const clock=String.raw`(?:자(?=\s)|\s*\([^)\n]{1,4}\)|\s*(?:오전|오후|저녁|아침)|\s*(?:\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*시(?:\s*반)?(?:쯤|경)?)*`;
const until=String.raw`\s*(?:까지|이전|전까지|전에|안에|안으로|안(?=\s?(?:$|[,/]|이?요))|이내|내로|내에|중으로|중에|중)`;
const hurry=either(String.raw`(?:(?:최대한|가능한\s*한?|되도록)\s*)?(?:빨리|빠르게|빠를수록|빠른(?:\s*시일)?(?:\s*[내안]에?)?)`,String.raw`(?<![가-힣])(?:긴|시)?급(?:하게|히)`,'서둘러');
// 「11/20 아침회의 도시락」, 「화요일 회의 통역」의 회의는 우리와 만나는 자리가 아니라 손님의 행사다.
const replies=['회신','답변','답장',String.raw`답(?:을|\s)?\s?(?:주|부탁)`,'연락','통화','전화','메일','미팅',String.raw`회의(?!용|에\s?쓸|\s(?!가능|때(?!\s?쓸)|하|잡|어떠|괜찮|되|될|좋|일정|시간|전|후|부탁|원하|희망|요청|중)[가-힣])`,'상담','방문(?!\\s*수령)','보낸','보내드린','말씀','드린','드렸',String.raw`알(?:고\s*싶|려\s*주|아야)`];
const reply=either('견적','문의',...replies);
// 문의를 그날까지 할 수는 없으니 「12월 20일까지 견적 문의드려요」, 「얼마인가요」의 날짜는 일의 날짜다.
const replyBy=either(String.raw`견적(?!(?:서|이|은|을|도)?\s*(?:문의|얼마|궁금|어떻))`,String.raw`문의(?!\s?(?:드립니다|합니다|드려요|드리|해요|요))`,String.raw`(?:비용|가격|단가|금액)[을를은는]?\s*(?:좀\s*)?(?:알려|보내|회신|답)`,...replies);
// 요일이나 내일처럼 가까운 날만 「금요일까지 제품 영상 견적」에서 견적을 받을 날로 본다. 「4월 안에 홈페이지 비용」은 일의 날짜다.
const near=either(String.raw`(?:(?:이번|다음)\s*주\s*)?[월화수목금토일](?:요일|욜)`,String.raw`(?:이번|다음|(?<![가-힣])[금차내담])\s*주말?`,'내일모레','내일','모레','오늘',String.raw`(?<![\d월/.]\s?)\d{1,2}\s*(?:일|영업일)`);
const began='(?:오픈|개업|개점|창업|설립|시작|출시|론칭|런칭|운영)';
const past='(?:한(?!다)|했(?!으면)|된(?!다)|됐(?!으면))';
// 날짜 뒤에 이런 말이나 수량(「천 장」, 「열 개」)이 오면 견적이나 답장이 아니라 일의 날짜다.
const jobWord=String.raw`(?:납품|납기|마감|일정|기한|오픈|개업|출시|행사|업로드|공개|인쇄|설치|제작|완성|완료|필요|가능|받|쓸|사용|\d|(?<![가-힣])(?:`+nativeCounts+String.raw`|[백천만])\s(?!번|차례)[가-힣]{1,2}(?=\s))`;
const otherTime=new RegExp(either(
  // 「금요일까지 회신」, 「최대한 빨리 견적」: 견적이나 답장을 달라는 때. 「명함 500장 12월 20일까지 견적」처럼 수량 뒤에 이어 적은 날은 일의 날짜다.
  String.raw`(?<!\d|(?:\d|(?<![가-힣])(?:`+nativeCounts+String.raw`|[백천만]))\s?(?!번|차례)[가-힣]{1,2},?\s)`+either(date,span)+clock+`(?:${until}|에)?`+String.raw`[는은도만로]?\s*(?:다시\s*|이\s+)?`+replyBy,hurry+String.raw`[는은도만로]?\s*(?:다시\s*|이\s+)?`+reply,
  // 「금요일까지 제품 영상 견적」. 「1월 10일 행사에 케이터링 견적」처럼 「까지」가 없으면 쓸 날을 적은 것이다.
  either(near+clock+until,hurry)+
    String.raw`[는은도만로]?\s+(?:(?![^\s]{0,12}`+jobWord+String.raw`)(?!비용|가격|단가|금액)[^\s]{1,12}(?<![이가을를은는야서면한할된될]|(?<![로광원창])고)\s+){1,2}(?!비용|가격|단가|금액)`+replyBy,
  // 「12월 4일에 홍보 영상 문의드렸던」: 지난 연락의 날짜
  either(date,span)+clock+String.raw`에?\s+(?:(?![^\s]{0,12}`+jobWord+String.raw`)[^\s]{1,12}\s+){0,2}(?:문의|연락|메일|전화|통화|말씀|상담|방문)[^\s]{0,3}(?:드렸|드린|보냈|보낸|했|하신|주신|주셨)`,
  // 「견적서는 금요일까지」, 「견적 금요일까지 부탁」, 「견적은 빠를수록 좋습니다」
  String.raw`(?:견적서?|회신|답변|답장|연락)[을를은는이가만도]?\s*`+hurry,
  either(String.raw`(?:견적서?|회신|답변|답장|연락)[을를은는이가만도]`,'견적서')+String.raw`\s*(?:먼저\s*|우선\s*)?`+either(date,span)+clock+until+String.raw`(?!\s*(?:납품|완성|완료|제작|촬영))`,
  String.raw`(?:견적|회신|답변|답장|연락)\s*`+either(date,span)+clock+until+String.raw`\s*(?:부탁|보내|주[시세])`,
  // 「촬영일은 12월 28일」, 「다음 주 화요일에 촬영」: 찍는 날이고 받는 날은 아직 모른다.
  String.raw`촬영\s*(?:일시|일정|날짜|일자|예정일|일)?\s*[은는이가:]?\s*`+date+clock,
  date+clock+String.raw`\s*(?:에\s*)?(?:(?!까지|전|안에|이내|내|이고|이라|이며|인데|입니다)[^\s]{1,8}\s+)?촬영`,
  // 「작년 12월」, 「3월에 오픈한 카페」, 「오픈한 지 3개월 된 식당」: 이미 지난 일
  String.raw`(?:작년|재작년|지난해?|저번)\s*`+either(date,span),
  either(date,String.raw`\d{4}\s*년`,'올해',String.raw`올\s?(?:봄|여름|가을|겨울)`)+String.raw`에?\s*(?:새로\s*)?`+began+past,
  began+String.raw`(?:[한된]\s*지)?\s*(?:이제|벌써|약)?\s*(?:\d{1,3}|한|두|세|네)\s*(?:일|주일?|달|개월|년)\s*(?:정도\s*|쯤\s*)?[째차됐된되]`),'gu');
// 끝인사와 영업시간, 문의 양식의 접수일, 만나거나 통화할 날, 돈을 보낼 날, 자료를 보내겠다는 날은 납품일이 아니다.
const pay=either('입금','결제','송금','지급','정산','계산서','계약금','선금','잔금','대금',String.raw`계약(?=[은는을를])`);
const asideTime=new RegExp(either(
  String.raw`(?:즐거운|행복한|편안한|평안한|따뜻한|포근한|활기찬|알찬|좋은|멋진|남은)\s*`+date,
  date+String.raw`(?:연시)?\s*[도은을]?\s*(?:잘\s*|[가-힣]{1,4}게\s*)?(?:보내|되)(?:세요|시[고길기는]|셨|십)`,
  date+String.raw`(?:(?:\s?[과와,/]\s?|\s)`+either(date,'공휴일')+String.raw`){0,3}[은는이엔에]?\s*(?:정기\s*)?(?:휴무|휴일|쉽니다|쉬어요|쉬고)`,
  String.raw`(?:(?:영업|운영|업무|상담|근무|점심)\s*시간|휴무일)[^\n]*`,
  String.raw`(?:접수|작성|문의|신청|등록|수신|보낸|발신)\s*(?:일시|일자|날짜|일|시간|시각)\s*[:은는]?\s*`+date,date+String.raw`\s*(?:의\s*)?예산`,
  String.raw`(?:(?<!팬)미팅|통화|전화|회의|상담|방문|연락|실측|답사)\s*(?:가능\s*)?(?:일정|시간|날짜|일)?\s*[은는이을를도만:]*\s*`+either(date,span)+clock+String.raw`(?:\s?(?:이?나|또는|혹은|~)\s?`+either(date,span)+clock+String.raw`|\s?[,-]\s?(?![^,\n]{0,24}?(?:까지|이전|전에|안에|안으로|이내|내로|내에|납품|납기|마감|오픈|개업|출시|설치|제작|완성|완료|필요|받|쓸|사용|행사|업로드|공개|인쇄|발송|배송))`+either(date,span)+clock+'){0,3}',
  either(date,span)+clock+String.raw`(?:에|쯤|경)?\s*(?:혹시\s*)?(?:시간|스케줄)\s*(?:이\s*)?(?:되|괜찮|있으|어떠|비)`,
  // 「계약금 입금 후 2주 안에 완성」, 「지급하고 납품은 1월 10일까지」의 날짜는 일의 날짜로 남긴다.
  pay+`(?:(?!${jobWord}|했|끝났|마쳤)[^\\n]){0,14}?`+either(date,span)+clock+`(?!(?:${until}|에)?\\s*${jobWord})(?:${until})?`,
  either(date,span)+clock+`(?:${until}|에)?`+String.raw`\s*(?:(?![^\s]{0,8}`+jobWord+String.raw`)[^\s]{1,8}\s+)?`+pay,
  either(date,span)+clock+`(?:${until}|에|으로)?`+String.raw`\s*(?:(?![^\s]{0,8}`+jobWord+String.raw`)[^\s]{1,8}\s+)?(?:(?:보내|전달|공유|넘겨|송부)\s?(?:해\s?)?(?:드[리릴림립]|하?겠|할게)|보낼게)`),'gu');
const saidTime=new RegExp(either(date,
  // 「제작에 일주일 정도 걸리나요」는 우리에게 묻는 말이다.
  span+clock+either(until,String.raw`\s*(?:쯤|경|정도|후|뒤|부터|이?면|말|초)`)+String.raw`(?!\s?(?:걸[리릴려]|소요))`,
  either('(?<!버전\\s?)'+monthDay('[/.]'),season,'오늘')+clock+String.raw`\s*(?:에\s*)?(?:납품|완료|완성|마감|오픈|설치|행사|필요|희망|발송|배송|인쇄|게시|업로드|공개|출시|개최|예정)`,
  // 글머리에 홀로 적은 「3.14 도시락」, 쉼표 사이의 「배너 3개, 4.12, 수정 1번」과 「올가을에」. 「올여름 신상」은 물건 이름이다.
  String.raw`(?:^|[,/]) ?(?:0?[1-9]|1[0-2])[.](?:0[1-9]|[12]\d|3[01])(?= (?!배|인치|버전)[가-힣]| ?(?:$|[,/]))`,
  String.raw`(?<![가-힣])올\s?(?:봄|여름|가을|겨울)(?!\s*(?:신상|신제품|시즌|컬렉션|옷|의류))`,String.raw`(?<!(?:지난|작년)\s?)(?<![가-힣])(?:봄|여름|가을|겨울)(?:쯤|까지|에\s?(?:내[고려면]|출간|결혼|필요|예정|받[고아으]|쓰려|쓸|하려|(?:오픈|개업|시작)(?!한|했|하신)))`,String.raw`(?:내년|이번|오는|다음)\s?(?:봄|여름|가을|겨울)(?:에(?!는)|쯤|\s?(?:안|중|전)|$|[,/])`,
  // 「겨울방학 때」, 「추석에 맞춰」처럼 달력에 있는 때는 날짜를 적지 않아도 언제인지 안다.
  String.raw`(?<![가-힣])(?:크리스마스|성탄절|추석|설날?|명절|(?:(?:여름|겨울|봄)\s?)?방학|(?:어린이|어버이|스승의\s?)날|[발밸]런타인데이|화이트데이|수능|새\s?학기|신학기|개학)(?:\s*연휴)?\s*(?:때(?!문)|에(?!도)|용|맞이|시즌|기간|중에|전|안에|안으로|이브|첫|선물|이벤트|행사|파티|음식|쓸|입을|필요|지나|이후|쇠고)`,
  // 「설명회 전날까지」, 「그 전에 받고 싶어요」, 「성수기 전에 끝내고 싶어요」. 「마음에 들 때까지 수정」과 「인쇄 전에 확인이 필요해요」는 기한이 아니다.
  String.raw`(?:전날|전일|하루\s?전)(?:\s?까지|에?\s*(?:받|필요|도착|설치))`,String.raw`(?<!들\s?)때까지(?![^\n]{0,10}(?:수정|고치|고쳐|바꿔))`,
  String.raw`(?:(?<![가-힣])그\s?|(?<![가-힣])(?!(?:시안|며칠|얼마|일주일|한참|오래|예전|조금|방금)\s)[가-힣]{1,8}(?<!제작|계약|결제|진행|작업|인쇄|촬영|입금|미팅|확정|납품|발주|주문|확인|상담|발행)\s)전(?:에|까지)(?:는|만|면)?\s*(?:[^\s]{1,8}\s+){0,2}(?:필요|되|돼|괜찮|충분|끝[나내낼]|마치|마쳐|마무리|완성|나와|나왔|받아야|받고|받았|걸어야|달아야|설치|도착|있어야|돼야|되어야|해야|해\s?주|쓰려|쓰고|내고\s?싶)`,
  // 날짜 없이 「행사 중」, 「개업 후」라고만 하면 언제인지 아직 모른다.
  event+String.raw`\s*(?:(?:전날|당일|하루\s*전)\s*(?:(?:아침|오전|오후|저녁)\s*)?)?(?:까지|이전|전까지|전에)`,event+String.raw`식?\s*(?:전날?|하루\s*전|당일|날)(?=\s?(?:$|[,/]|이?요))`,String.raw`다음\s?날\s?(?:까지|안에)`,
  String.raw`(?:납품|납기|마감|완료|완성|일정|기한|기간|날짜|업로드|오픈|개업|희망일|인쇄)[^\n]{0,14}?`+either(span,event),
  String.raw`(?:일정|납기|납품일?|마감|날짜|기한|기간|시기)[^\n]{0,10}?(?:협의|상의|의논|논의|여유|상관|무관|자유|미정|맞추|맞춰|맞출|조율|넉넉|촉박|확정|`+undecided+String.raw`|없(?!이)|편(?:하신|한)\s*대로|괜찮(?!으[신실]))`,
  // 「시간 여유 되실 때 회신」, 「언제든 연락 주세요」는 일정 이야기가 아니다.
  String.raw`시간[^\n]{0,6}?(?:여유|넉넉|촉박|충분)(?!\s*(?:되|있으|나|생기)[^\n]{0,4}때)`,String.raw`여유\s*(?:있(?!으[신실시])|롭)`,
  String.raw`(?<!(?:통화|전화|연락|미팅|방문|상담)[은는도]?\s?)(?:언제든지?\s*(?:괜찮|상관|좋)|아무\s?때나(?!\s*(?:연락|전화|통화|방문|오|와|회신|답)))`,
  String.raw`언제(?:까지|쯤)?(?:인지|일지|로?\s?할지|[가로]?\s?될지)[는은도]?\s[^\n]{0,10}(?:모르|몰라|[안못]\s?정)`,
  // 「저희는 20일이 마감입니다」, 「2편, 20일, 2회요」처럼 달 없이 적은 날
  String.raw`(?<![\d.])(?:[12]?\d|3[01])\s?일(?:이|에|날)?\s*(?:마감|납기|납품|오픈|행사|개업)`,
  String.raw`(?:^|[,/])\s?(?:[12]?\d|3[01])\s?일(?:이?[요면]|이?에요|입니다|쯤|경)?(?=\s?(?:$|[,/]))`,String.raw`(?<![\d.])(?:[12]?\d|3[01])\s?일\s?(?:\d{1,2}\s?시|새벽|아침|오전|점심|오후|저녁|밤)`,
  hurry,String.raw`(?<![가-힣])(?:긴|시)?급(?:합니다|해(?:요|서)?(?![가-힣])|한|하지|하진|함(?![가-힣]))`,'서두르','천천히'),'u');
// 우리가 조건을 물은 뒤에 온 답장에서 「캐릭터 인형 키링이요」, 「제품 사진 찍으려구요」처럼 맡길 일을 적은 말.
// 첫 문의에서는 결과물 이름만으로 모자라 자세한 내용을 묻지만, 한 번 물은 뒤에는 같은 말로 또 묻지 않는다.
const otherTalk='(?:견적|문의|미팅|상담|통화|전화|회의|방문|연락|답변|회신|확인|결제|입금|계약|비교|결정|선택|진행|시작|참고|부탁|요청|전달|말씀|고민|생각)';
// 「안녕하세요 김하늘이에요」, 「다음주 금요일이요」, 「수정은 두번이요」, 「빠듯한 상황이에요」는 맡길 일이 아니다.
const notWork='(?:안녕|감사|반갑|저는|저희는|제가|담당자|수정|수량|개수|납품|납기|일정|날짜|마감|기한|빨리|미정|아직|처음|정도|기준|예정|계획|동일|내년|올해|이번|다음|오늘|내일|모레|[월화수목금토일]요일|주말|평일|오전|오후|월말|연말|초반|초순|중순|하순|상황|사정|경우|이유|때문|문제|단계|예산|가격|금액|비용)';
const workAnswer=new RegExp(either(
  '(?:만들|찍으|뽑으|꾸미|바꾸|맡기|(?!'+otherTalk+')[가-힣]{2}하)려(?:[고구]|합)',
  '(?:만들|찍|뽑|꾸미|바꾸|맡기|(?!'+otherTalk+')[가-힣]{2}하)고 ?싶',
  '(?<![가-힣])(?!'+otherTalk+'|'+notWork+')[가-힣]{2,12} 하(?:려(?:[고구]|합)|고 ?싶)',
  '(?:만들|찍을|뽑을|꾸밀|바꿀|맡길|(?!'+otherTalk+')[가-힣]{2}할) ?(?:예정|계획|생각|거예요|겁니다|건데)',
  '(?<![가-힣])(?!'+otherTalk+'|'+notWork+')[가-힣A-Za-z]{2,12} (?!'+otherTalk+'|'+notWork+'|어디|누구|언제|얼마|무엇)[가-힣A-Za-z]{2,12}(?:이[요고구에]|예요)(?!요? ?[?？])',
  // 「김하늘 대리입니다」와 섞이지 않게 「입니다」는 결과물 낱말 뒤에서만 본다.
  '(?:영상|광고|사진|촬영|제작|디자인|로고|포스터|현수막|배너|전단지?|명함|책자|홈페이지|사이트|페이지|번역|편집|인쇄|강의|교육|음악|음원|굿즈|케이크|도시락|가구|선물|행사|클래스|작업)(?:입니다|이에요|예요|이?요(?![가-힣]))'),'u');
// 「하늘상사 김하늘이에요」, 「박지민 과장이에요」, 「작은 카페예요」는 자기소개다.
const introduction=new RegExp(either(
  '(?:하는|다니는|일하는|운영하는|맡은) [가-힣]{2,4}',
  '[가-힣A-Za-z]{2,12}(?:상사|회사|기업|산업|상점|상회|스튜디오|컴퍼니|공방|학원|병원|식당|재단|협회|센터|[팀점]) (?:[가-힣]{1,4} )?(?=[김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공])[가-힣]{2,4}',
  '(?:[가-힣A-Za-z]{2,12} )?(?:[가-힣]{2,4} ?)?(?:대표|사장|실장|부장|차장|과장|대리|팀장|주임|사원|매니저|원장|점장|담당자?|직원|회사|업체|기업|단체|학교|가게|매장|카페|식당|공방|학원|병원|쇼핑몰|스튜디오)')+'(?:님)?(?=이에요|예요|입니다|이[고구요]|인데)','gu');
const spaced=text => String(text || '').normalize('NFKC').replace(/[^\S\n]+/gu,' ');
const namesWork=text => workAnswer.test(spaced(text).replace(introduction,'저는'));

const dottedDates=value=>value
  .replace(/(?<!\d)(20\d\d)\s?\.\s?(0?[1-9]|1[0-2])\s?\.\s?(0?[1-9]|[12]\d|3[01])(?!\d)\s?\.?/gu,'$1/$2/$3')
  .replace(/(?<!\d)(20\d\d)\s?\.\s?(0?[1-9]|1[0-2])\s?\.(?!\s?\d)/gu,'$1년 $2월')
  .replace(/(?<![\d.])(0?[1-9]|1[0-2])\s?\.\s?(0?[1-9]|[12]\d|3[01])(?=\s?\([월화수목금토일]\)|\s?(?:까지|이전|전))/gu,'$1/$2')
  .replace(/(?<![\d.])(0?[1-9]|1[0-2])(?:\.\s(0?[1-9]|[12]\d|3[01])|\.([12]\d|3[01]|0[1-9]))\s?\.(?!\d)/gu,(_, month, spaced, joined) => month+'/'+(spaced || joined)+' ');
// 「1) 로고 2) 1개 3) 1월 말 4) 3회」처럼 번호를 단 답은 번호를 떼고 줄로 나눈다. 번호가 수량으로 읽히면 안 된다.
// 「시안은 1.15, 최종본은 2.10」의 달은 번호가 아니다. 점 뒤의 수는 「2.1개」, 「3.1월 말」처럼 세는 말이 붙었을 때만 번호 다음 답으로 본다.
const marker=String.raw`\s?(?:[)]|[.](?!\s?(?:0?[1-9]|[12]\d|3[01])(?!\d|[./]\d|,\d{3}|\s?월(?!요|욜)|\s?(?:개월|시간|페이지|세트|박스|[개장편부명종건회번분초권곳매벌평컷쪽일주])`+countTail+String.raw`)))\s?(?=\S)`;
const listed=new RegExp(String.raw`(?:^|\s)1`+marker+String.raw`[^]{1,200}?\s2`+marker,'u'), numbers=new RegExp(String.raw`(^|\s)[1-9]`+marker,'gu');
const unlisted=value=>(listed.test(value) ? value.replace(numbers,'$1\n') : value).replace(/(^|\n)[^\S\n]*(?:\d{1,2}\s?[.)]|[-*•·▪▶●○■□◆◇✔✓])\s+/gu,'$1');
// 도시락, 청소, 강의처럼 시안을 고쳐 가며 만들지 않는 일(nodraft)에는 수정 횟수를 묻지 않는다.
// 통역, 행사 사회, 축가, 수선, 과외, 도배처럼 그 자리에서 하거나 있는 것을 손보는 일도 같다. 「건축가」, 「수선화」, 「사회보장」처럼
// 다른 낱말 속 글자는 빼고, 공연, 공사, 수업은 「공연이 잡혀서」, 「공사 끝나면」처럼 손님 사정으로도 자주 나와 「공사 견적」,
// 「수업도 하시나요」처럼 맡기는 말이 바로 붙을 때만 본다(「한국전력공사」는 이름이다).
const withoutDrafts=/도시락|케이터링|뷔페|다과|간식|식사|떡(?!볶이)|케이크|쿠키|답례품|꽃다발|꽃바구니|화환|화분|청소(?!년)|방역|소독|이삿짐|포장 ?이사|(?<!대표|상무|전무)이사(?= ?(?:견적|비용|업체|날|예정|준비|문의|를|하(?:는|려|게|고|기)|해|합|할|가(?:는|려)|얼마))|대여|렌탈|렌트|대관|시공|수리|강의|강연|특강|교육|클래스|레슨|(?<!교)과외|(?<!유)통역|(?<![가-힣])축가|(?:결혼식?|웨딩|예식) ?축가|레크리에이션|섭외|강사료|출강료|(?:사회|진행)자(?![본료원산])|(?:사회|진행)(?:를|을|도|와)? ?(?:봐|볼|보(?=실|시|신|셨|셔|아|는|며|기|던)|맡)|사회와 ?진행|수선(?!화)|도배|장판(?![매단])|철거|(?:(?<![가-힣])공사|공연|수업|강좌|연주|반주|출강)(?:팀|자)?(?:을|를|도)? ?(?:견적|비용|가격|단가|얼마|섭외|부탁|문의|의뢰|요청|해 ?주|가능|알아보|찾|구하|맡|하고 ?싶|받고 ?싶|하시|하세)/u;
// 「떡집인데 스티커 제작」처럼 손님의 업종에 그 낱말이 들었을 수 있어, 만들거나 고쳐 가는 결과물이 함께 있으면 예전처럼 묻는다.
const withDrafts=new RegExp(either('디자인|제작|개발|인쇄|편집|번역|촬영|녹음|수정|보정|교정|시안|브랜딩|네이밍','영상|사진|음악|노래|로고|캐릭터|이모티콘|일러스트|그림|레터링|문구|원고|블로그|콘텐츠|카드 ?뉴스|썸네일',
  '명함|포스터|현수막|배너|전단|리플[렛릿]|팜플[렛릿]|팸플[렛릿]|책자|브로[슈셔]어|카탈로그|소개서|룩북|도록|보고서|제안서|자료|교재|교안|달력|다이어리|스티커|라벨|패키지|엽서|초대장|청첩장|메뉴판|간판|표지판|안내판|상패',
  '홈페이지|홈피|사이트|쇼핑몰|랜딩|상세 ?페이지|앱(?![가-힣])|PPT|ppt|피피티|굿즈|키링|티셔츠|단체티|단체복|유니폼'),'u');
function saidConditions(text, facts) {
  // 「2026년 12월 15일 / 하늘상사 드림」처럼 편지를 쓴 날은 일의 날짜가 아니다.
  const said=new Set(), letter=String(text || '').replace(/[①-⑳]/gu,'\n').normalize('NFKC').replace(/(?<=\n)[^\S\n]*20\d\d\s?[년./-]\s?\d{1,2}\s?[월./-]\s?\d{1,2}\s?[일.]?[^\S\n]*(?=\n+[^\n]{1,30}(?:드림|올림|배상)[^\S\n]*(?:\n|$))/gu,'');
  if (withoutDrafts.test(letter) && !withDrafts.test(letter)) said.add('revisions').add('nodraft');
  if (facts?.scope) said.add('scope');
  // 수량을 적은 손님은 무엇을 세는지도 적었다.
  if (facts?.quantity) said.add('scope').add('quantity');
  if (facts?.deadline) said.add('deadline');
  if (Number.isInteger(facts?.revisions)) said.add('revisions');
  // 값을 다 읽은 한 줄 문의도 글을 다시 본다. 「12월 20일 납품 명함 500장」이나 「수정 2회 포함 로고 1개」에서는 날짜와 횟수가 결과물 이름에 들어가 있다.
  const others=[otherCount, ...(perPerson.test(letter) ? [] : [staffCount, venueSize]), ...(perShop.test(letter) ? [] : [shopCount])];
  // 번호를 떼다 달까지 떨어져도 날짜를 잃지 않게, 날짜와 수정 횟수는 떼기 전 글에서도 듣는다.
  const pieces=value => value.split(/[\n;!?。！]+|[.](?!\d)/u), written=dottedDates(letter), bare=unlisted(written);
  for (const [clause, numbered] of [...pieces(bare).map(piece => [piece,false]), ...(bare === written ? [] : pieces(written).map(piece => [piece,true]))]) {
    // 「수정 2회,4편,1/20」처럼 붙여 적은 쉼표를 띄운다. 「1,000장」의 쉼표는 그대로 둔다.
    // 「네 20일이요」의 네는 대답이고 「네 편이요」의 네는 수량이다.
    const line=clause.replace(/\s+/gu,' ').replace(/(?<!\d),(?=\d)|,(?=\d{1,2}(?!\d))/gu,', ').replace(/^ ?(?:한편(?:으로(?:는)?)?[ ,]+|(?:네네?|넵|넹|예)[ ,~]*(?=\d))/u,'');
    if (!numbered && !said.has('quantity') && (saidCount.test(others.reduce((rest,other) => rest.replace(other,' '),line)) || saidTimes.test(line.replace(everyRevision,' ')) || answers(line,quantityTopic))) said.add('scope').add('quantity');
    if (!said.has('revisions') && (saidRevision.test(line) || mentionsRevision(line))) said.add('revisions');
    const when=line.replace(asideTime,' ').replace(otherTime,' ');
    if (!said.has('deadline') && (saidTime.test(when) || answers(when,dateTopic))) said.add('deadline');
  }
  return [...said];
}

const TITLE_UNITS = UNITS.join('|');
const countEnd = '(?=$|[^가-힣]|(?:으로|에|의|은|는|이|가|을|를|만|씩|도|로|부터|까지|짜리|미만|이상|이하|초과|정도|뿐))';
const pricedCount = new RegExp('(?<![가-힣\\da-z])(' + nativeCounts + '|\\d{1,6})\\s*(' + TITLE_UNITS + ')' + countEnd + oneParticle, 'giu');
// Only complete combinations of known heading words can be price-neutral.
const headingWords = new Set((
  '견적 견적서 견적문의 견적요청 견적서요청 견적드립니다 문의 문의드립니다 문의합니다 문의드려요 요청 요청드립니다 요청합니다 부탁 부탁드립니다 ' +
  '신청 의뢰 확인 수량 주문 계약 판매 제작 건 건의 대한 에대한 신규 새 신상품 제품 봄 작업 기준 세부 내용 사항 일정 간단한 상세 어제 문의한 ' +
  '부분 대표 담당자 안녕하세요 감사합니다 드립니다 바랍니다 합니다 주 외부 외부메일 솔리오'
).trim().split(/\s+/u));
const quoteWording = /^(?:세부|상세)?견적(?:서)?(?:(?:문의|요청|의뢰|부탁)(?:드립니다|합니다|드려요)?)?$/u;
const otherHeadings = new Set(['re','fw','fwd','대한','입니다','건으로','견적을','견적서를','견적을부탁드립니다','견적서를요청드립니다']);
const productionHeadings = new Set(['제작','제작에','제작에대한','제작건','제작문의','제작견적','제작에대한견적']);
const sinoNumber = '[일이삼사오육칠팔구십백천만一二三四五六七八九十]+';
const quantityBoundary = '(?=$|[^\\p{L}\\p{N}]|뿐|만|의|에|은|는|을|를|으로|로|부터|까지|이상|이하|쯤)';
const uncertainSeparated = new RegExp(sinoNumber+'(?:여)?\\s+(?:'+TITLE_UNITS+'|회)'+quantityBoundary,'u');
const uncertainJoined = new RegExp('(?<![가-힣])'+sinoNumber+'(?:'+TITLE_UNITS+'|회)'+quantityBoundary,'u');
const anyUnit = new RegExp(TITLE_UNITS+'|회','u');
// Only a whole neutral word or an explicit combination of this item and a quote phrase is eligible.
function scopeInHeading(word, names) {
  for (const scope of names.keys()) {
    if (!word.startsWith(scope)) continue;
    const remaining = word.slice(scope.length);
    if (!remaining || remaining === '제작' || quoteWording.test(remaining)) return names.get(scope);
  }
  return null;
}
const surnames = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차우주';
const escapePattern = text => text.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&');
const priceLanguage = /[\d%₩$€]|원본|썸네일|할인|급행|긴급|납품|예산|부가세|비용|장비비|인쇄|양면|단면|가로|세로|고화질|코팅|수정|차감|가격|추가|포함|사용권|제외|이상|이하|제공|규격|무료|유료|제작|별도|사양|견적|각각|마다/u;
const labelledProject = /^(?:[가-힣A-Za-z]{1,20}\s+){1,3}프로젝트$/u;
const labelledContact = /^담당자\s*[:：]\s*[가-힣A-Za-z]{2,12}$/u;

const caseSubject = /(?:^| )(?:행사|프로젝트|작업|영상|디자인|인터뷰|촬영|전시|인쇄|교육)$/u;
function unitJoinedToItem(subject, facts) {
  if (!facts.scope || caseSubject.test(facts.scope)) return false;
  const ending = facts.scope.split(' ').at(-1);
  const left = /^\d/u.test(ending) ? '(?<!\\d)' : '';
  const full = facts.scope.split(' ').map(escapePattern).join('\\s*');
  const abbreviated = left+escapePattern(ending);
  const gap = '[^\\p{L}\\p{N}]';
  // The whole item may abut a unit. A lone ordinary suffix must be a separate word (홍보 in 홍보부 is not one).
  const needsGap = /^\d|[\d]$/u.test(ending) || Object.hasOwn(COUNTS,ending) ? '*' : '+';
  const sequence = new RegExp('(?:'+full+gap+'*|'+abbreviated+gap+needsGap+')('+TITLE_UNITS+'|회)'+quantityBoundary,'giu');
  for (const match of normalize(subject).matchAll(sequence)) {
    if (countOf(ending) !== facts.quantity || match[1] !== facts.unit) return true;
  }
  return false;
}

function subjectAssessment(subject, facts, sender) {
  const originalTitle = normalize(subject);
  // Price-related ambiguity is terminal and is checked before consuming a name, quantity or particle.
  const exactScope = facts.scope && new RegExp('(?<![\\p{L}\\p{N}])'+
    facts.scope.split(' ').map(escapePattern).join('\\s*')+'(?=$|[^\\p{L}\\p{N}])','giu');
  const outsideScope = exactScope ? originalTitle.replace(exactScope,' ') : originalTitle;
  if (uncertainSeparated.test(originalTitle) || uncertainJoined.test(outsideScope) ||
      (facts.unit !== '부' || facts.quantity !== 3) && /(?<![가-힣])세\s+부(?=$|[^\p{L}\p{N}])/u.test(originalTitle)) return 'conflict';
  let title = originalTitle
    .replace(/\[(?:문의|접수|관리)\s*번호\s*[:#：]?\s*[A-Z0-9-]{1,36}\]/giu,' ')
    .replace(/^(?:(?:re|fw|fwd)\s*(?:\[\d+\]|\(\d+\))?\s*:\s*)+/i,' ').trim();
  const scopeWords = (facts.scope || '').split(' ').filter(Boolean);
  const product = scopeWords.at(-1) || '';
  const delivery=titleDeliveries(title);
  if(delivery.ambiguous || delivery.weekdayIssue)return 'conflict';
  for(const term of [...delivery.entries,...delivery.events].sort((a,b)=>b.start-a.start)){
    const {start,end,date,limit}=term;
    if(term.shooting && (!/촬영/u.test(facts.scope) || /촬영\s*(?:은|을|이|비)?\s*(?:제외|별도|없이|미포함|불포함|없음|불필요)|(?:제외|별도)\s*촬영/u.test(facts.scope)))return 'conflict';
    if(!calendarKey(date) || term.delivery && (calendarKey(facts.deadline)!==calendarKey(date) || limit!==Boolean(facts.deadlineIsLimit)))return 'conflict';
    title=title.slice(0,start)+' '+title.slice(end);
  }
  // Ignore an empty section left after removing the customer's dates.
  if(delivery.entries.length || delivery.events.length)title=title.replace(/^(?:\s*[/·,;|]\s*)+/u,'');
  title=title.replace(/(?:\s*[/·,;|]\s*)+$/u,'').trim();
  const senderName = displayName(sender);
  // A label may not conceal any possible count, even if it has an unresolved suffix such as '쯤'.
  const labelCount = new RegExp('(?:'+nativeCounts+'|[일이삼사오육칠팔구십백천만一二三四五六七八九十]+|\\d+)\\s*(?:'+TITLE_UNITS+'|회)','iu');
  const safeIdentity = value => !priceLanguage.test(value) && !labelCount.test(value);
  const senderWords = senderName.toLowerCase().split(' ');
  let needsCheck = facts.unit === '부' && /세부\s*(?:견적|문의|내역|내용|사항|일정)/u.test(originalTitle);
  const safeSender = safeIdentity(senderName) && !anyUnit.test(senderName) && !Object.hasOwn(COUNTS,senderName.replace(/\s/g,'')) && !senderWords.some(word =>
    scopeWords.some(item => item.toLowerCase() === word) || /^(?:가로|세로|양면|단면|고화질|고급|각|약)$/u.test(word));
  if (/^[가-힣A-Za-z]{1,30}(?: [가-힣A-Za-z]{1,30}){0,3}$/u.test(senderName) && safeSender) {
    const literal = escapePattern(senderName);
    const prefix = new RegExp('^(?:\\[\\s*'+literal+'\\s*\\]|\\(\\s*'+literal+'\\s*\\)|'+literal+'(?=\\s|[:：]))','u').exec(title);
    if (prefix) {
      const after = title.slice(prefix[0].length).trim();
      // An unmarked name can itself describe the item. The rest of the title must independently identify this product.
      const hasItem = product && after.toLowerCase().includes(product.toLowerCase());
      const startsWithScope = exactScope && after.search(exactScope) === 0;
      const startsWithUnit = new RegExp('^(?:'+TITLE_UNITS+'|회)'+quantityBoundary,'u').test(after);
      if (!startsWithScope && startsWithUnit) return 'conflict';
      if (!hasItem) {
        // If only a neutral request follows the sender, the owner can check the label. A price or item cannot disappear.
        const onlyRequest = after.replace(/\s+/gu,'').replace(/[.!?。！？]+$/u,'');
        if (!quoteWording.test(onlyRequest) && !(onlyRequest==='' && delivery.entries.length)) return 'conflict';
        if (!/(?:상사|기업|주식회사)$/u.test(senderName)) needsCheck = true;
      }
      title = after;
    }
  }
  let quantities = 0, revisions = 0, itemGroup = -1;
  const mentioned = new Set();
  // A project label cannot carry any priced unit, even if its preceding approximate count is unknown.
  const isProject = value => labelledProject.test(value) && safeIdentity(value) &&
    !anyUnit.test(value) && !(product.length > 1 && value.includes(product));
  if (scopeWords.length > 1 && title.toLowerCase().startsWith('['+scopeWords[0].toLowerCase()+']')) {
    const rest = title.slice(scopeWords[0].length+2).trimStart();
    if (rest.toLowerCase().startsWith(scopeWords[1].toLowerCase())) title = scopeWords[0]+' '+rest;
  }
  // An unbracketed project label is allowed only as its own leading phrase before the quote heading.
  title = title.replace(/^((?:[가-힣A-Za-z]{1,20}\s+){1,3}프로젝트)\s+(?=(?:견적|문의|요청))/u,(all,label) => {
    if (!isProject(label)) return all;
    needsCheck = true;
    return ' ';
  });
  const phrases = [...new Set([scopeWords.join(' '),scopeWords.slice(-2).join(' '),...scopeWords])]
    .filter(word => word && !/^\d+$/.test(word) && !Object.hasOwn(COUNTS,word)).sort((a,b)=>b.length-a.length);
  const scopeNames = new Map(phrases.map(phrase => [phrase.replace(/\s/g,'').toLowerCase(), phrase.split(' ')]));
  const scopePatterns = phrases.map(phrase => {
    const literal = phrase.split(' ').map(escapePattern).join('\\s*');
    const suffix = /\d$/.test(phrase) ? '' : '|(?:\\d{1,6}|'+nativeCounts+')\\s*(?:'+TITLE_UNITS+')';
    const pattern = new RegExp('(?<![가-힣\\da-z])'+literal+'(?=$|[^가-힣\\da-z]'+suffix+'|(?:으로|에|의|을|를|은|는|이|가|로)(?=\\s|$))'+oneParticle,'giu');
    return {pattern, words:phrase.split(' ')};
  });
  const titledName = new RegExp('^\\s*['+surnames+']\\s+(?:대표|사장|이사|실장|팀장)님(?=\\s|$)','u');
  // Keep each parenthesis, bracket and clause separate. An identified label can never clear a different clause.
  const groups = title.match(/\([^()[\]]*\)|\[[^()[\]]*\]|[^()[\],;|·]+|[()[\]]/gu) || [];
  for (const [groupIndex, original] of groups.entries()) {
    const bracketed = (original.startsWith('(') && original.endsWith(')')) ||
      (original.startsWith('[') && original.endsWith(']'));
    let part = (bracketed ? original.slice(1,-1) : original).trim();
    if (!part) continue;
    if (itemGroup !== -1 && /^제작(?:에대한)?견적(?:서)?(?:(?:문의|요청)(?:드립니다|합니다)?)?$/u.test(part.replace(/\s+/gu,''))) continue;
    if (bracketed && (isProject(part) || labelledContact.test(part) && safeIdentity(part))) {
      needsCheck = true;
      continue;
    }
    if (!scopeWords.includes('매장')) part=part.replace(/(?<![가-힣])세종\s+매장(?=\s|$)/gu,' ');
    part = part.replace(/(?<![가-힣])이\s+부분(?=$|\s)/gu,'부분');
    part = part.replace(titledName,' ').replace(/(?<![가-힣])[가-힣]{2,5}님(?=$|[\s.,])/gu,' ');
    part = part.replace(/(?<![가-힣])세부(?=\s*(?:견적|문의|내역|내용|사항|일정))|(?<![가-힣])세종(?=\s*(?:매장|시청|지역))/gu, term => {
      if (facts.unit === (term === '세부' ? '부' : '종')) needsCheck = true;
      return ' ';
    });
    let conflict = false;
    function mention(words) {
      if ((itemGroup !== -1 && itemGroup !== groupIndex) || words.some(word => mentioned.has(word))) conflict = true;
      itemGroup = groupIndex;
      for (const word of words) mentioned.add(word);
    }
    // The longest complete item is a single mention. A second clause cannot hide a partial repeat of that item.
    for (const {pattern,words} of scopePatterns) {
      part = part.replace(pattern,() => { mention(words); return ' '; });
    }
    part = part.replace(revisionUpperLimit,(_full,n,basis,index,text) => {
      const max = countOf(n);
      const quotedBasis = basis || /(?:^|[\s:：])기준\s*[:：]?\s*$/u.test(text.slice(0,index));
      if (++revisions > 1 || facts.revisions === null || (quotedBasis ? facts.revisions !== max : facts.revisions > max)) conflict = true;
      return ' ';
    });
    part = part.replace(revisionHint,(_full,n) => {
      if (++revisions > 1 || facts.revisions !== countOf(n)) conflict = true;
      return ' ';
    });
    part = part.replace(pricedCount,(_full,n,unit) => {
      if (++quantities > 1 || facts.quantity !== countOf(n) || facts.unit !== unit) conflict = true;
      return ' ';
    });
    if (conflict || /[\d%₩$€]|(?:원본\s*파일|할인|급행|긴급|납품일|예산|부가세|추가비|사용권|미포함|무료로|유료로|초과|미만|이내|넘는)/u.test(part)) return 'conflict';
    part = part.replace(/[-–—](?=\s*(?:견적|문의|요청))/gu,' ');
    const remaining = part.split(/[\s:：.,;|·!?。！？]+/u).filter(Boolean);
    for (const raw of remaining) {
      const word = raw.toLowerCase();
      const item = scopeInHeading(word,scopeNames);
      if (item) { mention(item); if (conflict) return 'conflict'; continue; }
      if (/^(?:제품|신상품|상품)$/u.test(word) && !/(?:제품|상품)/u.test(facts.scope)) return 'conflict';
      if (/^(?:신상품|신규|새)$/u.test(word) && /기존|구형|이전|중고|구제품|구상품/u.test(facts.scope)) return 'conflict';
      if (productionHeadings.has(word)) {
        if (itemGroup !== -1 && itemGroup !== groupIndex) return 'conflict';
        itemGroup = groupIndex;
        continue;
      }
      if (groups.length > 1 && itemGroup !== groupIndex && /^(?:매장|진열|신상품|제품|판매|작업)$/u.test(word)) return 'conflict';
      if (headingWords.has(word) || otherHeadings.has(word) || quoteWording.test(word) || /^[-–—]+$/u.test(word)) continue;
      return 'conflict';
    }
  }
  return needsCheck ? 'confirm' : 'clear';
}


// 반복 견적의 금액 앞에서 제목 확인이 필요한지. 닫힌 꼴의 제목이 아니면 대표가 제목과 원문을 대조한다.
function titleNeedsConfirmation(facts) {
  return facts?.version === REQUEST_VERSION && !facts.review && (!!facts.checkTitle || facts.exactTitle !== true);
}

// This positive form compares the complete title. Neither a second item nor a different quantity can be dropped.
// withSender: 'conflict' 판정을 거두는 데는 보낸 사람 이름 앞붙임도 받는다. 금액을 확인 없이 내는 데(exactTitle)는 받지 않는다.
function exactInquiryTitle(subject, facts, sender, withSender = true) {
  if (facts.review || !facts.scope || !facts.quantity || !facts.unit || facts.revisions === null) return false;
  const scope = normalize(facts.scope).toLowerCase();
  if (!/^[가-힣a-z0-9 ]{2,100}$/u.test(scope) || /\d$/u.test(scope) ||
      (facts.unit === '부' && scope.includes('세부')) || (facts.unit === '종' && scope.includes('세종'))) return false;
  // A price or separate quantity inside the item itself needs the ordinary editor.
  const explicitUnit = new RegExp('(?:\\d+|(?<![가-힣])(?:'+nativeCounts+'|'+sinoNumber+'))\\s+(?:'+TITLE_UNITS+'|회)'+quantityBoundary,'u');
  if (explicitUnit.test(scope) || /(?:\d+\s*(?:편|장|개|건|세트|부|종|회)|추가|할인|별도|미포함|급행|긴급)/u.test(scope)) return false;
  const title = normalize(subject).toLowerCase();
  const name = displayName(sender).toLowerCase();
  const company = /^([가-힣a-z]{2,18}?)\s*(?:주식회사|상사|기업|건설|건축|협회|연구소)$/u.exec(name);
  const stem = company ? company[1] : name;
  const safeName = withSender && /^[가-힣a-z]{2,24}$/u.test(stem) && stem !== scope && !scope.split(' ').includes(stem) && !anyUnit.test(stem) && !priceLanguage.test(stem) &&
    !new RegExp('^(?:'+nativeCounts+'|'+sinoNumber+')(?:여|쯤)?$','u').test(stem);
  const requests = ['견적','견적 문의','견적 요청','견적 문의드립니다','견적 요청드립니다','견적을 부탁드립니다'];
  const quantity = facts.quantity+facts.unit;
  const items = [scope, scope+'에 대한', scope+' '+quantity, scope+' '+quantity+'에 대한'];
  // Joining '건으로' to a number would manufacture a second quantity from the product suffix.
  if (caseSubject.test(scope)) items.push(scope+' 건으로');
  const prefixes = [''];
  if (safeName) {
    prefixes.push('['+name+'] ', '('+name+') ');
    if (company) prefixes.push(name+' ');
  }
  for (const prefix of prefixes) {
    for (const request of requests) {
      if (prefix && company && title === prefix+request) return true;
      if (items.some(item => title === prefix+item+' '+request)) return true;
    }
  }
  return false;
}

function repeatProposal(source, thread, options, quoteFields) {
  const method = source.repeatMethod;
  const facts = thread.quoteRequest;
  const format = source.replyFormat || 'paragraph';
  const notes = [], lines = [], questions = [];
  // 같은 대화에서 다시 부탁한 일이면 앞선 일의 조건이 아니라 이번 편지에 적힌 것만 본다.
  const heard = source.threadId && source.threadId === thread.id ? saidConditions(thread.subject+'\n'+thread.evidence, facts) : thread.said || [];
  const told = key => heard.includes(key) || heard.includes('rest');
  let fields = null, needsRevisionMinutes = false, needsAllocation = false;
  const needsTitleConfirmation = titleNeedsConfirmation(facts);
  if (!facts || facts.version !== REQUEST_VERSION || facts.review) {
    notes.push('원문에서 모든 견적 조건을 확인하기 어려워요. 메일을 확인하고 견적 작성에서 조건을 정해 주세요.');
    if (facts?.version === REQUEST_VERSION) {
      if (facts.conditionConflict) notes.push(facts.conditionConflict);
      const details = [];
      if (Number.isInteger(facts.revisions)) details.push('수정 ' + facts.revisions + '회');
      if (facts.deadline) details.push(facts.deadlineIsLimit ? '납품 기한 '+facts.deadline+'까지' : '희망 납품일 ' + facts.deadline);
      if (details.length) notes.push('이번 메일에는 ' + details.join(', ') + ' 조건이 적혀 있어요.');
    }
  } else {
    const matches = facts.scope && normalize(source.scope) === facts.scope && facts.unit === method.unit;
    // 앞선 편지나 첨부에 적힌 조건은 손님에게 되묻지 않고, 값을 계산하지 못한 까닭으로 대표에게 알린다.
    const unread = [], ask = (key, name, question) => told(key) ? unread.push(name) : questions.push(question);
    if (!facts.scope) ask('scope', '납품물', '필요한 납품물을 알려주실 수 있을까요?');
    if (!facts.quantity) ask('quantity', '수량', '필요한 수량을 알려주실 수 있을까요?');
    if (facts.revisions === null && heard.includes('nodraft')) notes.push('문의에 수정 횟수가 없어 금액을 바로 계산하지 못했어요. 견적 작성에서 정해 주세요.');
    else if (facts.revisions === null) ask('revisions', '수정 횟수', '필요한 수정 횟수를 알려주실 수 있을까요?');
    else lines.push('요청하신 수정 횟수는 ' + facts.revisions + '회입니다.');
    if (unread.length) notes.push('새 메일만으로는 정하지 못했어요. 원문에서 ' + unread.join(', ') + ' 조건을 확인하고 견적 작성에서 정해 주세요.');
    if (needsTitleConfirmation && options.confirmedTitle !== true) notes.push('제목에 별도 조건이 있는지 이번 문의와 대조해 주세요. 다른 요청이 있으면 일반 견적 작성에서 반영해 주세요.');
    if (!matches) notes.push('이번 품목과 단위에 적용할 가격표를 확인해 주세요.');
    needsRevisionMinutes = !!matches && facts.revisions !== null && facts.revisions > 0 && facts.revisions !== method.includedRevisions;
    needsAllocation = !!matches && source.allocation !== 0;
    if (needsRevisionMinutes && options.revisionMinutes == null) notes.push('기억한 가격은 수정 ' + method.includedRevisions + '회 기준이에요. 이번 ' + facts.revisions + '회에 필요한 ' + facts.unit + '당 수정 시간을 확인해 주세요.');
    if (needsAllocation && options.allocation == null) notes.push('구독료는 일감마다 달라요. 이번 견적에 배분할 금액을 확인해 주세요.');
    if (!notes.length && matches && facts.quantity && facts.revisions !== null) {
      fields = quoteFields({
        title: thread.subject.slice(0,200), scope: facts.scope, quantity: facts.quantity,
        buildMinutes: source.buildMinutes,
        revisionMinutes: facts.revisions === 0 ? 0 : (needsRevisionMinutes ? options.revisionMinutes : source.revisionMinutes),
        directCost: source.directCost, subcontractCost: source.subcontractCost, hourlyRate: source.hourlyRate,
        allocation: needsAllocation ? options.allocation : 0, taxMode: source.taxMode,
        deadline: facts.deadline + (facts.deadline && facts.deadlineIsLimit ? '까지' : ''), terms: '수정 ' + facts.revisions + '회 기준', replyFormat: format,
      });
      const won = n => n.toLocaleString('ko-KR') + '원';
      if (fields.taxMode === 'add10') lines.push('공급가액 ' + won(fields.subtotal) + ', 부가세 포함 예상 금액 ' + won(fields.total) + '입니다.');
      else lines.push('예상 공급가액은 ' + won(fields.subtotal) + '입니다. ' + (fields.tax === null ? '부가세 조건은 확인 후 안내드리겠습니다.' : '이 견적에는 부가세를 더하지 않았습니다.'));
    }
    if (facts.scope) lines.unshift('요청하신 ' + facts.scope + (facts.quantity ? ' ' + facts.quantity + facts.unit : '') +
      (fields ? ' 기준으로 계산했습니다.' : '의 견적을 준비하고 있습니다.'));
    if (facts.deadline) lines.push((facts.deadlineIsLimit ? '요청하신 납품 기한은 ' + facts.deadline + '까지입니다.' : '희망 납품일은 ' + facts.deadline + '입니다.')+' 가능한 일정을 확인해 안내드리겠습니다.');
    else if (told('deadline')) lines.push('납품 일정은 확인해 안내드리겠습니다.');
    else questions.push('희망 납품일을 알려주실 수 있을까요?');
  }
  const parts = [...lines, ...questions];
  if (!parts.length) parts.push('보내주신 문의를 확인했습니다. 요청 조건을 확인한 뒤 견적을 안내드리겠습니다.');
  const replyDraft = format === 'items'
    ? '안녕하세요.\n' + parts.map(part => '• ' + part).join('\n')
    : '안녕하세요. ' + parts.join(' ');
  return { fields: fields && { ...fields, replyDraft }, replyDraft, notes, needsRevisionMinutes, needsAllocation, needsTitleConfirmation };
}

module.exports = { UNITS, readQuoteRequest, saidConditions, namesWork, repeatProposal, titleNeedsConfirmation, portfolioReference, referenceDisplay, hasOrderQuantity:value=>embeddedOrder.test(value) };
