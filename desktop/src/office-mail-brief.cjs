'use strict';
// 받은편지함과 보낸편지함의 미리보기만으로 계산한다. 본문을 실행하거나 AI에 전송하지 않는다.
const {day} = require('./office-mail-calendar.cjs');
const {fail} = require('./office-mail-http.cjs');
const dateOf = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate()+n);
const quote = /견적|quotation|\bquote\b/i;
const request = /문의|요청|부탁|가능한가|가능할까|알려\s*주|주세요|바랍니다|회신|답변|답장|[?？]|please|inquiry|could you/i;
const priority = ['긴급','답장 필요','회신 대기','판단 보류','확인','참고','처리'];

// 기간이나 필터를 버린 채 더 넓은 조회를 하지 않도록 지원 문장을 끝까지 검사한다.
function briefPlan(query, at) {
  if (typeof query !== 'string' || query.length > 120) throw fail('MAIL_QUERY');
  const now = new Date(at), month = now.getMonth(), year = now.getFullYear();
  const q = query.replace(/\s+/gu,'').replace(/[.?!]+$/u,'').replace(/^메일비서(?:에게|야)?/u,'');
  if (query.trim() && !q) throw fail('MAIL_QUERY');
  const parts = /^(오늘|어제|이번달|지난달|최근7일|최근30일)?(거래처별|업체별)?(문의(?:메일)?|(?:받은)?메일(?:함)?|긴급(?:메일)?|답장(?:이)?필요한(?:메일)?|회신대기(?:중인)?(?:메일)?|견적(?:서)?(?:을|를)?보내고(?:아직)?(?:답변|답장|회신|답)이?없는(?:업체|거래처|메일)?|미회신견적)?(?:내용)?(?:을|를)?(?:정리|요약|보고|찾아|보여|알려|확인|묶어)?(?:해)?(?:줘|주세요)?$/u.exec(q);
  if (!parts || (q && !parts[1] && !parts[2] && !parts[3])) throw fail('MAIL_QUERY');
  const [,period,byParty,kind=''] = parts;
  const mode = /견적/.test(kind)?'quotes':kind.startsWith('문의')?'inquiries':kind.startsWith('긴급')?'urgent':
    kind.startsWith('답장')?'reply':kind.startsWith('회신')?'waiting':'all';
  const range = period || (mode==='quotes'||mode==='waiting'?'최근30일':'최근7일');
  const [from,end] = ({
    오늘:[now], 어제:[shift(now,-1),now], 이번달:[new Date(year,month,1)],
    지난달:[new Date(year,month-1,1),new Date(year,month,1)],
    최근7일:[shift(now,-6)], 최근30일:[shift(now,-29)]
  })[range];
  const after = dateOf(from), before = end ? dateOf(end) : '';
  return {after,before,asOf:now.toISOString(),mode,grouped:!!byParty || mode==='quotes',
    period:after+' ~ '+dateOf(end?shift(end,-1):now),title:({all:'메일 보고',quotes:'견적 회신 대기',inquiries:'고객 문의',urgent:'긴급 메일',reply:'답장 필요',waiting:'회신 대기'})[mode]};
}

function categoryOf(text) {
  if (/^\s*[\[(（]광고|광고성|프로모션|할인\s*쿠폰|세일\s*안내|special offer/i.test(text)) return '광고';
  if (/뉴스레터|newsletter|주간\s*소식/i.test(text)) return '뉴스레터';
  if (quote.test(text)) return '견적';
  if (/계약|서명|날인|contract|signature/i.test(text)) return '계약';
  if (/결제|입금|청구|송금|세금계산서|영수증|payment|invoice|receipt/i.test(text)) return '결제';
  if (/일정|미팅|회의|약속|meeting|schedule/i.test(text)) return '일정';
  return request.test(text)?'고객 문의':'일반';
}

// 같은 문장에서 견적 뒤에 오는 전달 동사의 방향을 본다. 어미(했습니다/했으니 등)는 제한하지 않는다.
const refusesQuote = /(?:어렵|불가|취급하지|드릴\s*수\s*없|드리지\s*못|발송할\s*수\s*없)/;
const receiptDirection = /(?:첨부|송부|전달|보내|발송)\s*(?:해|하여|해서)?\s*주(?:신|셔서|셨|심)/;
function deliversQuote(snippet) {
  return snippet.split(/[.!?。]/u).some(sentence=>{
    const start=sentence.indexOf('견적');
    if(start<0)return false;
    const clause=sentence.slice(start);
    if(/견적서입니다|견적(?:서)?(?:을|를)?\s*(?:다시\s*)?(?:드립니다|드리니|드렸|드리오니)/.test(clause))return true;
    for(const match of clause.matchAll(/첨부|송부|전달|발송|보내|보냈|보냅니다/g)){
      const rest=clause.slice(match.index+match[0].length);
      // ‘전달받았습니다’의 전달과 ‘첨부파일’의 첨부는 보내는 동사가 아니다.
      if(/^\s*(?:(?:해|하여|해서)?\s*주(?:신|셔서|셨|심)|받|파일|문서|자료|하신|하셨)/.test(rest))continue;
      if(/^\s*(?:하지\s*않|하지\s*못|할\s*수\s*없|지\s*않|지\s*못)/.test(rest))continue;
      if(refusesQuote.test(rest))continue;
      return true;
    }
    return false;
  });
}
function awaitsResponse(text, preview) {
  const snippet = preview || '';
  // 상대가 보낸 견적에 대한 인사와 우리가 새 견적을 송부한 경우를 나눈다.
  if (quote.test(text)) {
    const receipt = receiptDirection.test(text) || /받았|확인했|확인하였|수령했|수령하였|thank you for (?:your|the) (?:quote|quotation)/i.test(text);
    // 감사 인사는 보낸 메일의 맺음말에도 쓰므로 그 자체로 수령을 뜻하지 않는다.
    const delivery = deliversQuote(snippet);
    if (delivery || (!receipt && !refusesQuote.test(snippet) && !/답변\s*드|문의\s*주신/.test(snippet))) return true;
  }
  // 답변 안내와 조건부 맺음 인사 자체는 다음 회신을 요구하지 않는다.
  const ask = snippet.replace(/답변\s*드(?:립니다|리오니|리니|리며)/g,'')
    .replace(/(?:추가\s*문의|문의\s*사항이\s*있|언제든지)[^.!?。]{0,26}연락\s*(?:주|부탁)/g,'');
  return /(?:회신|답변|답장|회답|알려|송부|보내|전달|연락|예약|서명|선택|결정|승인|검토|확인|제출)[^.!?。]{0,10}(?:부탁|주세요|바랍니다|주시|요청)|가능할까|[?？]|please (?:send|reply|respond|confirm)|could you/i.test(ask);
}

function describe(row, thread, at, incomplete) {
  const text = [row.subject,row.snippet].filter(Boolean).join(' ');
  const category = categoryOf(text);
  const summary = ((row.snippet||'').split(/(?<=[.?!。])\s+/u).find(s=>request.test(s)||/까지|마감|기한|deadline/i.test(s))
    || row.snippet || row.subject || '미리보기 없음').slice(0,180);
  const clue = /(?:오늘|내일|금일|당일|\d{1,2}월\s*\d{1,2}일|\d{4}-\d{2}-\d{2})\s*(?:(?:오전|오후)?\s*\d{1,2}(?::\d{2}|시(?:\s*\d{1,2}분)?)|중|저녁|오후|오전)?\s*(?:까지|마감|기한)|(?:마감|기한|deadline)\s*[:은는]?\s*[^.!?]{1,24}/i.exec(text);
  const deadline = clue ? dateOf(new Date(row.date))+' 메일의 표현 “'+clue[0].trim()+'”' : '';
  const sent = row.folder==='sent', low = ['광고','뉴스레터'].includes(category);
  const tied = thread.some(m=>m.folder!==row.folder && Date.parse(m.date)===Date.parse(row.date));
  const uncertain = incomplete || !row.thread || tied;
  const date = new Date(row.date);
  const due = clue && (/오늘|금일|당일/.test(clue[0]) && dateOf(date)===dateOf(new Date(at)) ||
    /내일/.test(clue[0]) && dateOf(shift(date,1))===dateOf(new Date(at)) || clue[0].includes(dateOf(new Date(at))));
  let status='확인', reason='새로 받은 내용입니다.';
  if (tied) {
    status='판단 보류'; reason='받은 편지와 보낸 편지의 시각이 같아 순서를 알 수 없습니다.';
  } else if (sent) {
    if (uncertain) { status='판단 보류'; reason='답장이 왔는지 원문 확인이 필요합니다.'; }
    else if (awaitsResponse(text,row.snippet)) { status='회신 대기'; reason='조회 기간에 보낸 뒤 받은 답장이 보이지 않습니다.'; }
    else if (thread.some(m=>m.folder==='inbox')) { status='처리'; reason='같은 대화에서 나중에 보낸 메일이 있습니다.'; }
    else { status='참고'; reason='보낸 메일입니다.'; }
  } else if (low) { status='참고'; reason=category+'로 보입니다.'; }
  else if (due || /긴급|시급|즉시|urgent|asap/i.test(text)) { status='긴급'; reason=due?'오늘 기한을 나타내는 표현이 있습니다.':'긴급한 표현이 있습니다.'; }
  else if (request.test(text) && !/답장\s*불가|회신\s*불필요|답장하지|do not reply/i.test(text)) {
    status='답장 필요'; reason='질문이나 요청이 있습니다.';
  }
  if (uncertain && !sent && !low) reason+=' 회신 여부는 원문을 확인하세요.';
  return {status,category,reason,deadline,summary};
}

function buildReport(plan, groups, at) {
  const issues=[], incomplete=new Set(), conversations=new Map(), seen=new Set();
  let received=0, sent=0;
  const after=+day(plan.after), before=plan.before?+day(plan.before):Infinity;
  for (const g of groups) {
    if (g.error) {
      incomplete.add(g.provider);
      const box={inbox:'받은편지함',sent:'보낸편지함',all:'메일함'}[g.folder];
      issues.push((g.provider==='gmail'?'Gmail':'Outlook')+' '+box+(g.error==='MAIL_LIMIT'?'에 더 확인할 메일이 있습니다.':'을 모두 읽지 못했습니다.'));
    }
    for (const row of g.items) {
      const stamp=Date.parse(row.date);
      if (!(stamp>=after && stamp<before && stamp<=at)) continue;
      const key=JSON.stringify([row.provider,row.sourceId||row.graphId||row.id]);
      if (seen.has(key)) continue;
      seen.add(key);
      if (row.folder==='inbox') received++; else sent++;
      const id=JSON.stringify([row.provider,row.thread?'thread':'single',row.thread||key]);
      if (!conversations.has(id)) conversations.set(id,[]);
      conversations.get(id).push(row);
    }
  }
  const items=[];
  for (const thread of conversations.values()) {
    thread.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    const latest=thread[0];
    const inquiry=thread.find(m=>m.folder==='inbox' && request.test(m.subject+' '+m.snippet) && !['광고','뉴스레터'].includes(categoryOf(m.subject+' '+m.snippet)));
    if (plan.mode==='inquiries'&&!inquiry) continue;
    // 같은 시각에 오간 견적은 보낸 편지를 표시하되 회신 여부는 보류한다.
    const sentQuote=plan.mode==='quotes' && thread.find(m=>m.folder==='sent' && Date.parse(m.date)===Date.parse(latest.date) && quote.test(m.subject+' '+m.snippet));
    const row=plan.mode==='inquiries'?inquiry:sentQuote||latest;
    const info=describe(latest,thread,at,incomplete.has(latest.provider));
    if (plan.mode==='quotes' && !(sentQuote&&['회신 대기','판단 보류'].includes(info.status))) continue;
    if (plan.mode==='urgent' && info.status!=='긴급' || plan.mode==='reply' && !['긴급','답장 필요'].includes(info.status) ||
        plan.mode==='waiting' && !['회신 대기','판단 보류'].includes(info.status)) continue;
    const party=row.folder==='inbox'?row.from:row.to;
    const {id,provider,subject,date,canOpen,sourceId,graphId,webLink}=row;
    const detail=row===latest?info:describe(row,thread,at,incomplete.has(row.provider));
    // 지난달이나 어제 밖의 메일은 읽지 않는다. 기간이 끝났다면 현재 회신 여부를 추정하지 않는다.
    const past=!!plan.before && ['회신 대기','답장 필요','긴급','판단 보류'].includes(info.status);
    items.push({id,provider,subject:subject||'제목 없음',date,party:party||'상대방 미상',canOpen,...detail,
      ...(row!==latest?{status:info.status,reason:info.reason}:{}),
      ...(past?{status:'판단 보류',reason:'해당 기간의 분류는 “'+info.status+'”입니다. '+plan.before+' 이후의 답장은 확인하지 않았습니다.'}:{}),
      source:{sourceId,graphId,webLink,provider},inquiry:!past && row===latest && !thread.some(m=>m.folder==='sent' && Date.parse(m.date)===Date.parse(row.date)) &&
        !['광고','뉴스레터'].includes(info.category)?row.inquiry:null});
  }
  items.sort((a,b)=>priority.indexOf(a.status)-priority.indexOf(b.status)||Date.parse(b.date)-Date.parse(a.date));
  return {at,period:plan.period,title:plan.title+(plan.before?' (해당 기간 기준)':''),grouped:plan.grouped,partial:issues.length>0,issues,received,sent,items};
}

// PC 현지 시각을 기준으로 가장 최근 한 차례만 따라잡는다. 켜기 전의 차례는 돌리지 않는다.
function latestSlot(ms) {
  const now=new Date(ms), slot=shift(now,now.getHours()<9?-1:0);
  slot.setHours(now.getHours()>=9&&now.getHours()<17?9:17);
  return +slot;
}
module.exports={briefPlan,buildReport,latestSlot};
