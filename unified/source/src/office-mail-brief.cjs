'use strict';
// 정기 보고와 현재 메일 정리는 원문으로 분류한다. 본문을 실행하거나 AI에 전송하지 않는다.
const {sender}=require('./office-mail-insights.cjs');
const {assessed}=require('./office-mail-actions.cjs');
const {day} = require('./office-mail-calendar.cjs');
const {fail} = require('./office-mail-http.cjs');
const dateOf = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate()+n);
const quote = /견적|quotation|\bquote\b/i;
const request = /문의|요청|부탁|가능한가|가능할까|알려\s*주|주세요|바랍니다|회신|답변|답장|[?？]|please|inquiry|could you|(?:need|require|request|could (?:we|i) (?:get|have))\b.{0,28}\b(?:details|information|clarification)|(?:information|details) (?:needed|required)|(?:just|only|nothing but) (?:the |your |a )?signature|서명만.{0,12}(?:왔|보여|도착)/i;
const priority = ['긴급','답장 필요','직접 처리','회신 선택','회신 대기','판단 보류','확인','참고','처리'];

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

// 보낸 편지의 제목은 받은 문의에서 그대로 넘어올 수 있다. 본문 미리보기에서만 회신 근거를 찾는다.
// 단순한 서명 구분선과 기기 발신 꼬리말만 잘라 낸다. 주소, 직책, 공백이나 인사말 뒤에도 답이 올 수 있다.
function authoredText(row) {
  const original=String(row.snippet||'').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu,'');
  const body=original.split(/(?:^|\n)\s*>|(?:^|\s)(?:On [^\n]{1,180} wrote:|[- ]{2,}(?:Original Message|전달된 메시지|원본 메시지)|보낸 사람\s*:|From:\s|\d{4}(?:년|[./-])[^:\n]{1,65}(?::\d\d)?[^\n]{0,100}(?:님이 작성|작성|쓴 글)\s*:)/i,1)[0]
    .split(/(?:^|\s)(?:--+(?:\s|$)|get outlook for\b)/i,1)[0].trim()
    // 발송 수단이나 발송지를 설명하는 문장과 구분해 기기 또는 앱을 밝힌 꼬리말에서만 자른다.
    .split(/(?:^|\s)sent (?:from|via|with|using)\s+(?:(?:my|an?)\s+)?(?:(?:[\w+-]+\s+){0,3}(?:iphone|ipad|galaxy|android|outlook|gmail|smartphone|tablet|mobile device)|(?:samsung|my)\s+mobile|my\s+phone|(?:yahoo|proton|apple|samsung|aol|windows) ?mail|bluemail|mail for (?:windows|ios|android))\b/i,1)[0]
    .split(/(?:^|\s)(?:나의 |내 )?(?:[\w가-힣+-]+용\s*(?:메일|Outlook|Gmail)|Yahoo 메일|iPhone|iPad|Mac|Galaxy|갤럭시|Android|안드로이드|Outlook|모바일|스마트폰|휴대폰|네이버 메일|Gmail|메일 앱)(?:\s*(?:[a-z]?\d+|pro|max|ultra|mini|앱)){0,3}에서\s*(?:보냄|보냈습니다|발송(?:했습니다)?)/i,1)[0].trim();
  // 한 줄이 된 인용은 서명 바로 뒤에서만 자른다. 메뉴 경로나 부등호는 남긴다.
  const split=body.search(/\s+>\s+/);
  return split>0 && /(?:드림|배상|올림|regards|sincerely)[.,! ]*$/iu.test(body.slice(0,split)) ? body.slice(0,split) : body;
}

// 서명과 짧은 회신은 미리보기에서 구분되지 않을 수 있다. 그 경우에 처리나 서명으로 단정하지 않는다.
const compact=s=>s.replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
const card=/(?:대표이사|공동대표|주식회사|(?:^|[\s,])(?:영업팀|고객지원팀|팀장|과장|부장|차장|대리|실장|사원|이사|매니저)(?=$|[\s,.])|\b(?:CEO|CTO|COO|CFO|Founder|Director|Manager|President|Inc|Ltd|Corp|Tel|Mobile|Fax|Phone|Studio|Team|Lead|VP)\b|[\w.+-]+@[\w.-]+|www\.|\d{2,3}-\d{3,4}-\d{4})/i;
const shortAnswer=/^(?:네네?|예|아니요|넵|확인|가능|불가|동의|수락|승인|좋아(?:요)?|알겠어(?:요)?|좋습니다|ok(?:ay)?|yes|no|perfect|sure|all set|sounds good|approved|confirmed|agreed|done)(?:\s|[!.,~]|$)/i;
// 과거형 어간은 '받았어', '올렸음'처럼 받침이 ㅆ이다. 인명 끝의 '은', '을'은 근거로 쓰지 않는다.
function pastTense(words){
  return [...words.matchAll(/([가-힣])(?:음|어|지|네|다|는데|으니|습니다|어요)(?=[.!~,\s]|$)/gu)]
    .some(m=>(m[1].charCodeAt(0)-0xac00)%28===20);
}
// 고유명사와 명함부터 걷어 낸 뒤 글쓴이가 직접 쓴 문장 안에서만 답변 근거를 찾는다.
function identityLine(line){
  const part=line.trim().replace(/[!.,~:\s]+$/u,'');
  if(!part||/^(?:Hello|Hi|Hey|Dear|We|You|I|Our|They|Their|My|Your|Please|It|All Set|Sounds Good|Looks Good|Thank You|Yes|No|Got It)(?=\s|[,.!]|$)/i.test(part))return false;
  if(/[가-힣]/u.test(part))return false;
  if(/^(?:bill|payment|order|invoice|quote|request|shipment|application)\s+(?:attached|paid|accepted|received|approved|confirmed|sent|shipped|declined|delivered|cancelled|processed|completed)$/i.test(part))return false;
  if(/^will\s+(?:be|do|send|call|reply|check|confirm|update|contact|return|respond|review|follow|try|pay|ship|help|go|ask|provide|look|share|wait|see|attend|work|revert|fix|arrange|handle|deliver|prepare|resend|forward|notify|join|proceed|discuss|advise|accept|submit|approve|cancel|correct|book|visit|decide|explain|verify|investigate|consider|complete|start|finish|change|process|schedule|transfer|refund|pass|keep|answer|support|make|meet|come|take)$/i.test(part))return false;
  if(/^(?:will|ping|bill|miss|chase)\s+[a-z'’-]+(?:,\s+[\w -]+)?$/i.test(part))return true;
  // 직함에 of, at 등이 들어가거나 연락처를 여러 개 나열한 한 줄 서명도 이름 묶음으로 본다.
  const names=part.replace(/[,;:/&()\s]+/g,' ').trim().split(/\s+/);
  if(names.length>1 && (!actionFirst(part)||/^(?:Bill|Ping|Miss|Chase|Will|May)\s+[A-Z]/.test(part)) && names.every(w=>/^(?:[A-Z][\w'’.-]*|of|for|at|to|the|in|and|de|van|von|der|da|di|del)$/.test(w)))return true;
  const afterName=/^(?:[A-Z][\w'’-]*\s+)+[A-Z][\w'’-]*,\s+([A-Za-z &.'’-]+)$/.exec(part)?.[1];
  if(afterName && (!actionFirst(part)||/^(?:Bill|Ping|Miss|Chase|Will|May)\s+[A-Z]/.test(part)) && !statement(afterName) && !/\b(?:we|our|I|you|your|is|are|will|can|please|thanks|it|they|look|send|call|the)\b/i.test(afterName))return true;
  return /^(?:Will|May|Bill|Chase|Call|See|Need|Can|Have|Looks)$/.test(part);
}
function statement(words){
  return /(?:^|\s)(?:(?:입금|발송|배송|접수|제출|검토|작업|수정|처리|회신|송금|결제|예약|전달|출고|요청)(?:완료|예정)|재(?:발송|전송|제출|송부)|(?:내일|오늘|모레|[월화수목금토일]요일)(?:까지|에|부터|로|도|은|는))(?=[\s,.!]|$)/u.test(words)
    || deliversQuote(words) || pastTense(words) || /[?？]|(?:니다|요|죠|하오니|주셔서|드리니|드리오니|알겠어|가능해|[가-힣](?:함|됨|끝남|중임))(?:[.!~,\s]|$)/u.test(words)
    || /(?:^|[\s,.!])(?:첨부|회신|발송|전달|가능|불가|동의|승인|확정|확인|거절|취소|예약|수령|완료|수정|입금|발송함|보냈음|보냄|지급|확인함|전달함|끝남|없음|있음|넵|네네)(?:[!\s.]|$)|(?:^|[\s,.!])(?:내일|다음\s*주|오늘|모레|[월화수목금토일]요일)(?=[.!~,\s]|$)|(?:\d+\s*(?:시|일|개|원|만원|달러|명|분)(?=$|[\s,.!~]|까지|부터|입니다|이에요|에(?:\s|$)|으로|만큼|당(?=\s|$)|씩|까지요|\d)|[$€₩]\s*\d)/u.test(words)
    || /\b(?:we|i|you|understood|looks|sounds|should|won['’]t|don['’]t|didn['’]t|were|agree|sure|checked|ready|perfect|please|attached|let['’]s|would|can|will|could|sent|see|here|available|works|agreed|confirmed|approved|received|done|accepted|declined|paid|shipped|delivered|resolved|noted|scheduled|updated|reviewed|is|are|was|have|has|need|cannot|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(words);
}
// 직함 낱말 하나가 본문 전체를 가리지 않게, 그 줄이 직함으로 끝나거나 소속을 덧붙인 명함인지만 확인한다.
function companyLine(part){
  return /^(?:[A-Z][\w'’&-]*[.,]?\s+)+(?:Desk|Center|Services|Holdings|Software|Systems|Solutions|Technologies|Partners|Ventures|Enterprises|Laboratories|Group|Media|Company|Inc|LLC|Corp|Ltd|Studios?)\.?$/.test(part);
}
function roleLine(part){
  if(/(?:^|,\s*)editor in chief[.]?$/i.test(part))return true;
  if(companyLine(part))return true;
  if(/^the\s+[\w &.'’-]+\s+(?:team|studio|group|company|inc|corp|llc|ltd)\.?$/i.test(part)
    && !/\s(?:the|a|an|[a-z]+ed|knows?|knew|met|told|rang|trusts?|chose|brought|gave|his|her|my|their|our|your|sends?|visits?|joins?|helps?|calls?|contacts?|went|helped|took|tried|saw|called|heard|sought|spoke|asked|paid|joined|left|led)\b|['’]s\b/i.test(part))return true;
  const job=/\b(?:chief|staff|engineer|specialist|executive|analyst|designer|developer|consultant|assistant|coordinator|associate|representative|head|team|director|manager|president|lead|officer|founder|studio|ceo|cto|sales|counsel|partner|accountant|attorney|department|chairman|vp|support)\b(?:\s+(?:of|for|at|with|to)\s+[\w &.'’-]+)?[.,]*$/i.exec(part);
  if(!job)return false;
  const prefix=part.slice(0,job.index).trim();
  if(/^(?:the\s+)?(?:managing|general|executive|operations|editor in|legal|chief|senior|founding|marketing|sales)$/i.test(prefix))return true;
  if(/^the\s/i.test(prefix)||/\b(?:know[s]?|knew|trust[s]?|heard|rang)\b|['’]s\b/i.test(prefix))return false;
  if(/^(?:the\s+)?(?:editor in|managing|general|marketing|consulting|customer service|executive|engineering|founding|senior|chief|legal|sales|technical|customer success|operations|business development)$/i.test(prefix))return true;
  if(actionFirst(prefix)||/\b(?:saw|left|wrote|sent|took|spoke|told|chose|had|sought|hired|went|helped|met|invited|found|gave|made|called|asked|led)\b/i.test(prefix))return false;
  // "The client contacted support"에서 직함 앞의 절이 사라지지 않게 한다.
  if(/\b[a-z]{2,}ed\b/i.test(prefix) && !/^(?:certified|registered|licensed|chartered|accredited|qualified|retired|distinguished)\b/i.test(prefix))return false;
  if(/^[a-z]{2,}ing\b/i.test(prefix) && /\s(?:of|for|at|with|to)\s/i.test(job[0]) && !/^(?:marketing|managing|operating|engineering|consulting|accounting|founding|acting|training|recruiting)\b/i.test(prefix))return false;
  return !prefix || (/^[\p{L} &.,'’-]+$/u.test(prefix)
    && !/\b(?:to|with|from|by|about|on|for|in|at|via|into|through|my|our|your|his|her|a|an|this|that|their|they|us|it)\b/i.test(prefix)
    && !/\bthe\b/i.test(prefix) && !/\b(?:contact|calling|asking|brought|came|found|gave|contacted|notified|asked|told|emailed|talked|visited|called|spoke|met|reached|messaged|informed)\b/i.test(prefix));
}
// 이름의 길이나 첫 글자만으로 대답을 추정하지 않는다. 용언의 형태가 불분명하면 확인 목록에 남긴다.
const businessVerbs=new Set([
  '충분 확실 정확 중요 간단 급 편 필요 유용 깔끔 편안 유리 적절 저렴 비슷 가능 개통 거절 검증 검토 결론 결재 결정 결제 공개 공유 교체 교환 구매',
  '기대 납품 답변 답장 대기 대응 도입 도착 동의 등록 마감 마무리 모두완료 미팅',
  '반영 반품 반환 발급 발송 발주 발행 방문 배달 배송 배정 배포 변경 보고',
  '보관 보류 보완 복구 부족 부탁 비교 상담 생각 생산 선불 선적 선택 설치',
  '송금 송부 수금 수락 수령 수리 수정 승인 시작 신고 신청 실행 안내 약속',
  '연결 연락 연장 예약 완료 요청 운반 운송 유지 유효 의뢰 이해 인쇄 일정',
  '입고 입금 입력 입장 작성 작업 재개 재고 재발송 재전송 재확인 저장 적용 전달',
  '전송 전화 전환 접수 정리 정산 정정 제안 제외 제작 제출 조율 조정 조치',
  '주문 준비 중단 증명 지급 지불 지연 지원 진행 처리 철회 첨부 청구 초대',
  '추가 출고 출발 취소 통화 판단 판매 필요 할당 할인 합의 해제 허락 허용',
  '협상 협업 협의 확인 확정 환불 회수 회신 회의'
].join(' ').split(' '));
function koreanClause(part){
  const tokens=part.split(/\s+/),end=tokens.at(-1);
  if(tokens.length<2||!/^[가-힣]{2,}$/u.test(end))return false;
  // 끝말에서 실제 서술어를 확인한다. 앞에 직함이 있어도 뒤의 회신은 남긴다.
  const base=end.slice(0,-1),final=(base.charCodeAt(base.length-1)-0xac00)%28;
  if(end.endsWith('게') && final===8)return true;
  // 흔한 종결형만 인정한다. 회사 뒤의 김민다 같은 이름도 종성 ㄴ으로 끝날 수 있다.
  if(end.endsWith('다') && final===4 && /(?:간|온|낸|된|한|본|준|쓴|친|둔|건|는)$/u.test(base))return true;
  if(/[줘봐돼]$/u.test(end))return true;
  if(/[해돼]$/u.test(end))return businessVerbs.has(base) || (base.length>2 && businessVerbs.has(base.slice(-2)));
  return /^(?:같|좋|많|맞|있|없|받|못받|안닿|괜찮|않|닿|싶|늦|끝났|알았|모르|다르|빠르|나쁘|하|되|가|오|보내|나오|나가|지나|기다리|보이|맞추|도착하|원하|들어가|부탁하|가능하|필요하|어렵|쉬웠|힘들|크|작|조금남|안되|보냈|해주|걸리|밀리|남)(?:지|다|아|어|네|음)$/u.test(end);
}
// 연락처를 걷어 낸 다음 문장마다 본다. 뒤에 붙은 명함은 앞에 쓴 답의 증거를 바꾸지 않는다.
const actionVerbs=new Set([
  'accept add address advise alert answer approach approve ask assign assist attach bill book',
  'brief call cc check coach collect confirm congratulate consult contact copy deliver email endorse',
  'find fix forward give greet help hire include inform instruct interview introduce invite invoice',
  'issue join leave mail meet message notify offer order pass pay phone ping provide',
  'reach receive refer refund reimburse remind reply request reschedule resolve respond review schedule select',
  'send show sign speak submit talk teach tell text thank train transfer update visit',
  'welcome wire miss chase credit onboard ring install restart restore review match clear expire grow increase decrease arrive'
].join(' ').split(' '));
function actionFirst(part){
  const first=part.split(/\s+/,1)[0].toLowerCase();
  if(/^(?:miss|ping|bill|chase|coach|book|welcome|select|read|mail|phone|order|address|offer|will|may)$/.test(first)
      && (/^[A-Z][a-z'’-]+(?:\s+[A-Z][\w'’-]*[.,]?)*[,.]?$/.test(part)||/^[a-z'’-]+\s+[a-z'’-]+[.,]?$/.test(part)))return false;
  if(/^(?:rang|found|told|sent|paid|made|met|saw|spoke|gave|took|wrote|let|left|taught|bought|brought|sought|helped|ran|drove|read|heard)$/.test(first))return true;
  const base=first.replace(/(?:ing|ed|s)$/,'');
  return actionVerbs.has(first)||actionVerbs.has(base)||actionVerbs.has(base+'e')
    || (first.endsWith('ied') && actionVerbs.has(first.slice(0,-3)+'y'));
}
function hasClause(text){
  for(const piece of text.split(/(?<=[.!?。~])\s+|[\r\n|]+/u)){
    const part=piece.trim().replace(/[.!?。~]+$/u,'');
    if(!/\s/.test(part)||/(?:드림|올림|배상)$/u.test(part))continue;
    const ended=/[.!?。~]$/u.test(piece.trim());
    if(/[가-힣]/u.test(part)){
      if(ended && koreanClause(part))return true;
      if(/(?:^|\s)(?:통해|관련|대기|처리|진행|예정|검토|준비|취소|보류|완료|요청|필요|중)(?:\s|$)/u.test(part))return true;
      continue;
    }
    if(companyLine(part)||identityLine(part))continue;
    if(/^(?:\p{Lu}[\p{L}'-]*[.,]?\s+)*(?:ph\.?d|m\.?d|inc|ltd|corp|co)$/iu.test(part))continue;
    if(/\b(?:our|this|that|their|they|them)\b/i.test(part)||/\b(?:us|it)\b/.test(part))return true;
    if(/\b(?:go ahead|got|makes?|made|went|took|spoke|send|call|agree|expect|proceed|called|handled|replied|all set)\b/i.test(part))return true;
    // 전치사, 관사, -ing, -ed만으로는 마침표 없는 직함이나 소속을 본문으로 확정하지 않는다.
    if(/^(?:emailed|called|visited|contacted|messaged|notified|asked|informed|told|updated|reached|phoned|texted|assigned|invited|paid|briefed|talked|forwarded|spoke|met|reminded|helped|pinged)\s+/i.test(part))return true;
    if(ended && /^[a-z'’-]+(?:ed|ing)\s+(?:for|in|via|at|into|through|to|with|from|by|about|on)\b/i.test(part))return true;
    if(roleLine(part)||/^(?:[A-Z][a-z'-]+[,.]?\s+){2,4}(?:at|with|from)\s+[A-Z]/.test(part))continue;
    if(!ended)continue;
    if(/\b(?:his|her|your|my|these|those|its)\b/i.test(part)||/\b(?:an|the)\b/.test(part))return true;
    if(/\s(?:to|with|via|from|into|about|at|on|until|after|before|by|through)\b/i.test(part))return true;
    // 인명과 조직명에도 -ed가 쓰인다. 고유명사가 이어지면 동사라는 근거가 있어야 한다.
    if(actionFirst(part))return true;
    if(/^(?:[A-Z][\w'’-]*[.,]?\s+)+[A-Z][\w'’-]*$/.test(part))continue;
    // 문장 부호가 있는 짧은 응답도 검사한다. 맺음 인사 뒤의 이름은 앞에서 이미 분리했다.
    // 두 단어가 모두 소문자라면 표시명이 다를 수 있어 문법 단서가 없는 경우 보류한다.
    if(/^(?:payments?|figures?|leases?|costs?|links?|fees?|bills|quotes?|rates?|sales|terms|prices?|order|shipment|invoice|budget|delivery|so)\s+[a-z'’-]+$/.test(part))return true;
    if(/\b(?:told|brought|knows?|knew|trusts?|rang|met|reached|heard|chose|took|left|hired|gave)\b/i.test(part))return true;
    if(/\b[a-z]+(?:ed|ing|ly)\b/.test(part)||/\b(?:much|far|way|even|slightly)\s+\w+er$|\b(?:terms|budget|permits|apply|pretty|grew|seems|allows|gone|fell|better|faster|later|longer|stronger|earlier|stands|remains|works|fits|arrives|starts|ends|comes|stays|holds|applies|came|left|went|took|did|got|saw|gave|made|sent|met|put|won|lost|paid|heard|found|read|wrote|not|of course|still|already|just|no|all|very|too|almost|never|quite|absolutely|definitely|soon|enough|yet|well|away|fine|good|point|right|fair|talk|later|now|back|again|great)\b/i.test(part))return true;
  }
  return false;
}
function evidence(row) {
  if(row.folder!=='sent')return 'body';
  if(row.autoReply)return 'signature';
  const body=authoredText(row);
  const name=compact(String(row.from||'').replace(/<?[^\s<>@]+@[^\s<>@]+>?/g,''));
  if(!compact(body) || (name && name===compact(body)))return 'signature';
  // 인사와 맺음말 자체는 서술어가 아니다. 중간의 빈 줄이나 감사 인사 뒤의 답도 남긴다.
  const text=body.replace(/^(?:(?:문의(?:해)?(?:\s*주셔서)?\s*)?감사합니다|고맙습니다|(?:many\s+)?(?:thanks|thank you)(?:\s+(?:again|kindly|so much|very much|so very much|a lot|a ton))*)(?=[!,.~\s]|$)[!,.~\s]*/i,'')
    .split(/(?:^|\s)(?:(?:best |kind |warm |warmest )?regards\b|sincerely\b|best wishes\b|best\s*[,!])/i,1)[0].trim();
  if(!text || (name && name===compact(text)))return 'signature';
  // 직함과 조직이 여러 줄인 경우에도 한 묶음으로 본다. 문장으로 시작하는 답변은 아래에서 따로 검사한다.
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const proper=/^(?:[A-Z][\w'’-]*[,.]?\s+){1,5}[A-Z][\w'’-]*\.?$/;
  if(lines.length>1 && proper.test(lines[0]) && identityLine(lines[0])
      && lines.slice(1).every(line=>(proper.test(line)&&identityLine(line))||roleLine(line)||/^(?:(?:e-?mail|tel|mobile|phone|fax|web)\s*:\s*)?(?:[^\s@]+@[^\s@]+|https?:\/\/\S+|www\.\S+|\+?[\d(). -]+)$/i.test(line)))return 'signature';
  if(shortAnswer.test(text)||/^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}시(?:\s*\d+분)?)$/.test(text))return 'body';

  // 서명 앞의 실질적인 답이 직함이나 연락처 때문에 잘리지 않도록 연락처 양옆의 문장을 함께 본다.
  const parts=text.split(/\s*\|\s*/);
  const first=parts[0].trim();
  const clean=s=>s.replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d{1,3}[ ().-]*\d{3,4}[ .-]*\d{4}\b)/gi,' ')
    .replace(/\b(?:inc|ltd|corp|co|ph\.d|m\.d|tel|fax)\./gi,' ').trim();
  const words=s=>clean(s).replace(/[,;.!~]+$/,'');
  const lead=words(first);
  const nameLike=/^(?:[가-힣]{2,4}|[A-Z][A-Za-z'-]*\.?(?:[\s,]+[A-Z][A-Za-z'-]*\.?){0,5})$/;
  // 호칭·첫 이니셜은 바로 뒤의 이름 후보에 붙은 접두부만 걷는다.
  // 뒤에 이어진 서술문은 이름과 별개로 기존 판정에 통째로 넘긴다.
  const prose=s=>clean(s).replace(/\b(?:e-?mail|tel|mobile|phone|web|work|fax|cell|office|direct|website)\s*:\s*/gi,' ')
    .split(/(?<!\b[A-Z]\.)(?<=[.!?。~])\s+|[\r\n|]+/u)
    .map(line=>line.trim().replace(/^(?:Mr|Mrs|Ms|Dr|Miss)\.?\s+(?=[A-Z])/,'')
      .replace(/^[A-Z]\.\s+(?=[A-Z])/,'')
      .replace(/^miss\s+(?=[a-z])/,'')
      // 직함의 수식어로 쓰인 업무 명사만 가린다. 같은 줄의 날짜, 완료 표현과 문장은 그대로 둔다.
      .replace(/(^|\s)(?:예약|취소|수정|발송|접수|입금|환불|주문|결제|배송|신청|고객|회신|전송|계약|영업)(?=\s+(?:[가-힣]*팀|담당[가-힣]*|상담사|주임|과장|팀장|대리|매니저|직원|이사|대표|대표이사|본부장|실장|부장|차장|상무|전무|선임|책임|사원|센터장|지점장|사장|회장|수석)(?:[\s,.]|$))/gu,'$1'))
    .filter(line=>!identityLine(line)).join('\n').trim();
  const written=s=>{
    const line=prose(s);
    return statement(words(line))||hasClause(line);
  };
  if(written(first))return 'body';
  if(parts.length>1&&(card.test(first)||nameLike.test(lead)||name&&compact(lead)===name))return 'signature';
  const plain=words(text);
  if(!compact(plain))return 'unknown';
  if(parts.length>1 && written(text))return 'body';
  if(card.test(text)||/(?:드림|배상|올림)$/.test(plain)
    || plain.split(/\r?\n/).some(line=>roleLine(line.trim()))
    || /^(?:[A-Z][a-z'-]+[,.]?\s+){2,4}(?:at|with|from)\s+[A-Z]/.test(plain))return 'signature';
  // 서술어나 회신 근거가 없으면 답장을 확인할 수 없다. 이름과 직함의 길이만으로 결론을 내리지 않는다.
  return 'unknown';
}

// Gmail may flatten the reply and quoted headers onto one line. Keep the
// underlying category, deadline and handling decision independent of this excerpt.
function incomingExcerpt(snippet) {
  const withoutHeaders=snippet.replace(/(?:^|\s)(?:On [^\n]{1,180} wrote:|\d{4}(?:년|[./-])[^\n]{1,180}(?:님이 작성|쓴 글)\s*:)\s*>[^\n]*/giu,'');
  // Inline answers can follow individual quoted lines.
  return withoutHeaders.split(/\r?\n/).filter(line=>!/^[ \t]*>/.test(line)).join('\n').trim() || snippet;
}

function describe(row, thread, at, incomplete) {
  if(row.folder==='sent')row={...row,snippet:authoredText(row)};
  const text = [row.subject,row.snippet].filter(Boolean).join(' ');
  const category = categoryOf(text);
  const excerpt=row.folder==='inbox'?incomingExcerpt(row.snippet||''):row.snippet||'';
  const summary = (excerpt.split(/(?<=[.?!。])\s+/u).find(s=>request.test(s)||/까지|마감|기한|deadline/i.test(s))
    || excerpt || row.subject || '미리보기 없음').slice(0,180);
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

const {trial}=require('./solio-chief-mail.cjs');
function progressKey(row,sender,category){
  const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
  // A single thread cannot vote repeatedly. A recipient never sees these keys.
  return {group:digest([sender,category]),thread:digest([row.provider,row.thread]),at:Date.parse(row.date)};
}
function buildReport(plan, groups, at, captured, classify) {
  const attachments={total:0,read:0,review:0};
  const issues=[], incomplete=new Set(), conversations=new Map(), seen=new Set();
  const originals=groups.some(g=>g.originals)?{read:0,total:0}:null;
  let received=0, sent=0, missedThreads=0;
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
      const id=JSON.stringify([row.provider,row.thread?'thread':'single',row.thread||key,trial(row.subject)]);
      if (!conversations.has(id)) conversations.set(id,[]);
      conversations.get(id).push(row);
    }
  }
  const items=[];
  for (const thread of conversations.values()) {
    thread.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    if(originals){
      originals.total+=thread.length;
      originals.read+=thread.filter(m=>typeof m.original==='string').length;
      if(thread.some(m=>m.missingContext||!m.thread))missedThreads++;
      if((plan.mode==='urgent'||plan.mode==='reply')&&trial(thread[0].subject))continue;
      const {row,info,tasks,closed,solved,eligible,incomingRequest,pendingQuote}=assessed(thread,at,{evidence,authoredText,awaitsResponse,categoryOf,incomplete:incomplete.has(thread[0].provider),classify});
      for(const m of thread)if(m.files)for(const k of ['read','review','total'])attachments[k]+=m.files[k];
      if(!trial(row.subject)){
        const senderKey=sender(row);
        if(senderKey)info.senderKey=senderKey;
        if(senderKey&&eligible)info.learning=progressKey(row,senderKey,info.category);
        if(captured&&solved.length)(captured.solved??=[]).push(...solved);
        if(incomingRequest)info.incomingRequest=true;
        if(pendingQuote)info.pendingQuote=true;
        captured?.set(row.id,tasks);
        if(captured&&closed.length)(captured.closed??=[]).push(...closed);
      }else{for(const key of ['suggestion','sales','client','chase'])delete info[key];}
      const labels=[info.status,...info.tags];
      if(plan.mode==='urgent'&&!labels.includes('긴급')||plan.mode==='reply'&&!labels.includes('답장 필요'))continue;
      const {id,provider,subject,date,canOpen,sourceId,graphId,webLink}=row;
      const party=row.folder==='inbox'?row.from:row.to;
      items.push({id,provider,subject:subject||'제목 없음',date,party:party||'상대방 미상',canOpen,...info,
        source:{sourceId,graphId,webLink,provider},
        inquiry:info.status!=='판단 보류'&&labels.includes('답장 필요')?row.inquiry:null});
      continue;
    }
    const confidence=new Map(thread.map(m=>[m,evidence(m)]));
    const substantive=thread.filter(m=>confidence.get(m)==='body');
    const latest=substantive[0]||thread[0];
    const skipped=latest!==thread[0];
    const tied=thread.some(m=>m.folder!==thread[0].folder && Date.parse(m.date)===Date.parse(thread[0].date));
    const inquiry=thread.find(m=>m.folder==='inbox' && request.test(m.subject+' '+m.snippet) && !['광고','뉴스레터'].includes(categoryOf(m.subject+' '+m.snippet)));
    if (plan.mode==='inquiries'&&!inquiry) continue;
    // 같은 시각에 오간 견적은 보낸 편지를 표시하되 회신 여부는 보류한다.
    const sentQuote=plan.mode==='quotes' && (tied?thread.filter(m=>confidence.get(m)==='body'||(!m.autoReply&&!m.snippet)):substantive.length?substantive:thread).find(m=>m.folder==='sent' && Date.parse(m.date)===Date.parse(latest.date) && quote.test(m.subject+' '+m.snippet));
    const row=plan.mode==='inquiries'?inquiry:sentQuote||latest;
    const info=describe(latest,thread,at,incomplete.has(latest.provider));
    const ambiguous=thread.some(m=>confidence.get(m)==='unknown'&&Date.parse(m.date)>=Date.parse(latest.date));
    if(!tied&&!substantive.length){
      info.status='판단 보류';
      info.reason=ambiguous?'짧은 발신의 본문만으로는 답변 여부를 알 수 없습니다. 원문을 확인해 주세요.':'자동 회신이나 서명 외의 본문이 확인되지 않아 원문 확인이 필요합니다.';
    }else if(tied&&skipped){
      info.status='판단 보류';info.reason='발신과 수신 시각이 같아 순서를 확인할 수 없습니다.';
    }else if(ambiguous){
      info.reason='뒤에 보낸 짧은 본문이 답변인지 원문을 확인해 주세요. '+info.reason;
    }else if(skipped){
      info.reason='후속 발신에서 자동 회신이나 서명 외에 답변을 확인할 수 없습니다. 원문을 확인해 주세요. '+info.reason;
    }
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
  if(originals&&originals.read<originals.total)issues.push('원문을 모두 읽지 못한 메일이 '+(originals.total-originals.read)+'건 있습니다.');
  if(missedThreads)issues.push('연결된 메일을 모두 대조하지 못한 대화가 '+missedThreads+'건 있습니다.');
  return {at,...(originals?{originals}:{}),...(attachments.total?{attachments}:{}),period:plan.period,title:plan.title+(plan.before?' (해당 기간 기준)':''),grouped:plan.grouped,partial:issues.length>0,issues,received,sent,items};
}

// PC 현지 시각을 기준으로 가장 최근 한 차례만 따라잡는다. 켜기 전의 차례는 돌리지 않는다.
function latestSlot(ms) {
  const now=new Date(ms), slot=shift(now,now.getHours()<9?-1:0);
  slot.setHours(now.getHours()>=9&&now.getHours()<17?9:17);
  return +slot;
}
module.exports={briefPlan,buildReport,latestSlot};
