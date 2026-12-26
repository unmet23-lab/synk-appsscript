'use strict';

// 같은 규칙을 PC 본체와 로컬 예시 우편함에서 사용한다.
const textValue = (value, limit = 1000) => typeof value === 'string'
  ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, limit) : '';
const EXCERPT_INDEX_VERSION = 48;
const { UNITS, readQuoteRequest, saidConditions, namesWork, repeatProposal, titleNeedsConfirmation, portfolioReference, referenceDisplay, hasOrderQuantity } = require('./estimate-repeat.cjs');

// Gmail and IMAP supply a From header. Only a single, complete, unambiguous mailbox has a usable display name.
// Read recipient addresses only. Quoted display names, RFC comments and group names are not recipients.
function headerAddresses(value) {
  const result=[];
  let token='', quoted=false, commentDepth=0, escaped=false, angled=false;
  function finish(){
    const field=token.trim();
    const angle=field.match(/<([^<>]+)>\s*$/u);
    const address=(angle ? angle[1].trim() : field).toLowerCase();
    if(/^(?:"(?:[^"\\]|\\.)+"|[^\s<>()@,;:"\\]+)@[^\s<>()@,;:"\\]+$/u.test(address))result.push(address);
    token='';
  }
  for(const ch of String(value || '')){
    if(escaped){if(!commentDepth)token+=ch;escaped=false;continue;}
    if((quoted||commentDepth) && ch==='\\'){if(!commentDepth)token+=ch;escaped=true;continue;}
    if(!quoted && ch==='('){if(!commentDepth)token+=' ';commentDepth++;continue;}
    if(commentDepth){if(ch===')')commentDepth--;continue;}
    if(ch==='"')quoted=!quoted;
    if(!quoted){
      if(ch==='<')angled=true;
      if(ch==='>')angled=false;
      if(!angled && ch===':'){token='';continue;}
      if(!angled && (ch===','||ch===';')){finish();continue;}
    }
    token+=ch;
  }
  if(!quoted && !commentDepth && !angled)finish();
  return result;
}

function headerDisplayName(value) {
  if (typeof value !== 'string' || value.length > 600 || /[\r\n\u0000]/u.test(value)) return '';
  const match = /^(?:"([^"<>\\]+)"|([^"<>\\@,;:()]+?))\s*<([^<>\s@]+)@([^<>\s@]+)>$/u.exec(value.trim());
  if (!match) return '';
  const [, quotedName, plainName, local, domain] = match;
  // Conservative ASCII dot-atom and DNS forms. An unknown header never supplies a partial display name.
  if (local.length > 64 || local.length+domain.length+1 > 254 ||
      !/^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*$/iu.test(local)) return '';
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))) return '';
  return (quotedName || plainName).replace(/\t/gu,' ').trim();
}

function fault(code, message) {
  return Object.assign(new Error(message), { code });
}

// 이름 끝 글자에 받침이 있으면 을, 없으면 를을 붙인다.
const objectOf = name => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '을' : '를');

function whole(value, name, max, min = 0) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d+$/.test(String(value).trim())) {
    throw fault('VALUE', objectOf(name) + ' 숫자로 입력해 주세요.');
  }
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < min || result > max) throw fault('VALUE', name + ' 입력 범위를 확인해 주세요.');
  return result;
}

function needed(value, label, limit = 500) {
  if (typeof value !== 'string' || value.trim().length > limit || !textValue(value, limit)) {
    throw fault('VALUE', objectOf(label) + ' 확인해 주세요.');
  }
  return textValue(value, limit);
}

function jobFields(input) {
  return {
    title: needed(input.title, '작업 이름', 200),
    scope: needed(input.scope, '납품 범위'),
    quantity: whole(input.quantity, '수량', 100000, 1),
    buildMinutes: whole(input.buildMinutes, '개당 제작 시간', 1000000),
    revisionMinutes: whole(input.revisionMinutes, '개당 수정 시간', 1000000),
    directCost: whole(input.directCost, '개당 생성비', 1e10),
    subcontractCost: whole(input.subcontractCost, '개당 외주비', 1e10),
  };
}

function quoteFields(input, request, said = []) {
  const base = jobFields(input);
  const hourlyRate = whole(input.hourlyRate, '시간당 목표 금액', 1e9, 1);
  const allocation = whole(input.allocation, '구독료 배분액', 1e10);
  const taxMode = input.taxMode;
  if (!['undecided', 'add10', 'none'].includes(taxMode)) throw fault('VALUE', '부가세 표시 방법을 선택해 주세요.');
  const quantity = BigInt(base.quantity);
  const minutes = BigInt(base.buildMinutes + base.revisionMinutes);
  const timeWon = (quantity * minutes * BigInt(hourlyRate) + 30n) / 60n;
  const supply = timeWon + quantity * BigInt(base.directCost + base.subcontractCost) + BigInt(allocation);
  const vat = taxMode === 'add10' ? (supply + 5n) / 10n : 0n;
  if (supply + vat > BigInt(Number.MAX_SAFE_INTEGER)) throw fault('VALUE', '계산할 수 있는 금액 범위를 넘었어요.');
  const subtotal = Number(supply), tax = taxMode === 'undecided' ? null : Number(vat);
  const total = tax === null ? null : subtotal + tax;
  const scope = base.scope, deadline = textValue(input.deadline, 120), terms = textValue(input.terms, 500);
  const formatted = subtotal.toLocaleString('ko-KR');
  const pricing = taxMode === 'undecided' ? '예상 공급가액은 ' + formatted + '원이며, 부가세 조건은 확인 후 안내드리겠습니다.'
    : taxMode === 'add10' ? '예상 금액은 부가세를 포함해 ' + total.toLocaleString('ko-KR') + '원입니다.'
    : '예상 금액은 ' + formatted + '원입니다. 부가세는 이 견적에 더하지 않았습니다.';
  const replyFormat = input.replyFormat ?? 'paragraph';
  if (!['paragraph', 'items'].includes(replyFormat)) throw fault('VALUE', '답장 형식을 확인해 주세요.');
  const sameScope = request && scope.normalize('NFKC').replace(/\s+/gu,' ') === request.scope;
  const sameItem = sameScope && base.quantity === request.quantity;
  const measure = sameScope && UNITS.includes(request.unit) ? request.unit : '건';
  // 손님이 메일에서 말한 조건은 되묻지 않는다. 읽은 날짜는 그대로 짚고, 값을 읽지 못한 일정은 확인해 알리겠다고 적는다.
  const told = key => said.includes(key) || said.includes('rest');
  const schedule = deadline ? '제안드리는 납품 일정은 ' + deadline + '입니다.'
    : request?.deadline ? (request.deadlineIsLimit ? '요청하신 납품 기한 ' + request.deadline + '까지' : '희망하신 납품일 ' + request.deadline + '에') + ' 맞출 수 있는지 확인해 안내드리겠습니다.'
    : told('deadline') ? '납품 일정은 확인해 안내드리겠습니다.' : '희망 납품일을 알려주실 수 있을까요?';
  const sections = [(sameItem ? '요청하신 ' : '제안드리는 ') + scope + ' ' + base.quantity + measure + ' 기준으로 계산했습니다.', pricing, schedule];
  if (sameItem && Number.isInteger(request.revisions)) sections.push('메일에서 요청하신 수정 횟수는 ' + request.revisions + '회입니다.');
  if (terms) sections.push('진행 조건은 다음과 같습니다. ' + terms);
  else if (!Number.isInteger(request?.revisions) && !told('revisions')) sections.push('필요한 수정 횟수도 알려주시면 반영하겠습니다.');
  return {
    ...base, replyFormat, hourlyRate, allocation, taxMode, subtotal, tax, total, deadline, terms,
    replyDraft: replyFormat === 'items' ? '안녕하세요.\n' + sections.map(line => '• ' + line).join('\n') : '안녕하세요. ' + sections.join(' '),
  };
}

const ASK = /[?？]|부탁|요청|문\s*의|궁금|주시(?:기|면|겠)|주실|주세요|보내\s*주|알려\s*주|(?:확인|회신|답변|회답)(?:을|를)?\s*바랍니다|필요합니다|해주세|please|could you|can you|would you|let me know|looking for|request/i;
const QUOTE = /견적|단가|제작비|비용|가격|요금|시세|예산|quote\b|quotat(?:ion|ions)|estimat(?:e|es)|pric(?:e|ing)|how much|budget/i;
const PROMISE = /(?:보내|전달|회신|회답|확인|정리|공유|안내|답변|답장|연락|송부|발송|확정|알려|보여)(?:을|를)?\s*(?:해\s*)?(?:하겠|할게|할 예정|드리겠|드릴게|드릴 예정|드리기로|겠습니다)|(?:i|we)(?:'ll| will)\s+(?:send|reply|confirm|share|check|follow up|get back)/i;
const THANKS = /^(?:(?:네|예)[,.\s]+)?(?:네[ ,.!]*|감사합니다|고맙습니다|감사드려요|알겠습니다|잘\s*받았습니다|확인했습니다|thank(?:s| you)|got it|noted|received)[\s.,!~🙏]*(?:감사합니다|고맙습니다|thank you)?[\s.,!~🙏]*$/i;
const RECEIPT = /^(?:(?:네|예)[,.\s]+)?(?:(?:보내\s*주신\s*)?(?:견적서?|자료|파일|메일|답변|수정본)(?:을|를|도)?\s+)(?:잘\s*)?(?:받았습니다|확인했습니다)[\s.,!]*(?:감사합니다|고맙습니다)?[\s.,!]*$/;
// Preserve an earlier unanswered request only for a complete attachment notice.
const SUPPORTING = /^(?:(?:참고(?:용(?:으로(?:만)?)?)?|추가(?:로)?)\s*)?(?:자료|파일)(?:를|을)?\s*(?:추가로\s*)?(?:첨부(?:합니다|했습니다|드립니다|해\s*드립니다)|보냅니다|보내드립니다)[.!\s]*(?:(?:감사합니다|고맙습니다)[.!\s]*)?$/u;
const AUTOMATIC = /^(?:out of office|automatic reply|자동\s*회신|부재중\s*안내|배송\s*알림|로그인\s*알림|verification code|인증\s*코드)(?:\s*[.!。！])?$/i;
const AUTO_REFERRAL = /^(?:(?:안녕하세요|부재중입니다|휴가 중입니다)[,.\s]+)*(?:(?:급한|긴급한|일반)\s*(?:문의|용무)(?:가\s*있으면|는|의\s*경우)\s*[^.!?。\n]{1,70}(?:에|에게|으로|로)\s*(?:연락|문의)(?:해|하여)\s*주세요|(?:for (?:urgent matters|assistance)[, ]+)?please contact [^.!?\n]{1,80})[.!。\s]*$/iu;
const ORDER_CHANGE = /(?:주문|발주|요청|작업|제작|납기|일정|진행|계약|결제)(?:을|를|은|는|이|가)?\s*(?:취소|철회|보류|변경|연기|중단)|(?:cancel|withdraw|postpone|reschedule)\b/iu;
// 견적이라는 말 없이 일을 맡기거나 값을 묻는 손님 편지도 견적 문의로 본다(「키링 300개 제작 문의드립니다」, 「얼마예요?」,
// 「혹시 통역도 하시나요?」). 잘못 보면 엉뚱한 견적 초안이 나가니, 증거는 한 문장 안에서 손님이 지금 일을 맡기거나 값을 묻는 말로만 찾는다.
// 이미 맡긴 일을 가리키거나 때와 진행을 묻는 문장, 주문한 뒤의 문의, 진행 중인 수정, 영업 제안, 구직, 예약, 우리가 맡긴 일에 온 답장은 빼고,
// 꼴을 모르는 편지는 예전처럼 일반 메일로 둔다. 놓치면 예전처럼 일반 메일로 남을 뿐이라 잘못 잡지 않는 쪽을 먼저 지킨다.
const WORK_SERVICE = String.raw`(?:주문\s*제작|맞춤\s*제작|제작|촬영|번역|통역|인쇄|출력|디자인|편집|시공|공사|수선|수리|보수|청소|출강|강의|강연|특강|교육|레슨|과외|섭외|이사|설치|각인|케이터링|리모델링|인테리어|철거|도배|컨설팅|제본|보정|녹음|더빙|작곡|외주|개발|장식|사회|축가|공연|연주)`;
const WORK_THING = String.raw`(?:영상|동영상|사진|스냅|로고|명함|현수막|배너|포스터|전단지?|리플릿|브로슈어|책자|카탈로그|도록|초대장|청첩장|스티커|라벨|굿즈|키링|열쇠고리|에코백|텀블러|단체티|단체복|티셔츠|후드티|유니폼|앞치마|간판|입간판|네온사인|홈페이지|웹사이트|쇼핑몰|앱|상세\s*페이지|썸네일|PPT|피피티|케이크|떡|도시락|꽃다발|꽃바구니|화환|답례품|기념품|판촉물|가구|책상|식탁|선반|책장|캐리커처|일러스트|삽화|캘리그라피|캔들|메뉴판|앨범|액자|식권|자막|교안)`;
const WORK_COUNT = String.raw`(?:\s*(?:\d[\d,.]*\s*[가-힣a-zA-Z]{0,3}|하나|한\s*[가-힣]{1,2}|두\s*[가-힣]{1,2}|세\s*[가-힣]{1,2})(?:\s*(?:정도|쯤|가량|만|씩))?)?(?:\s*더)?`;
const WORK_PARTICLE = String.raw`(?:을|를|이|가|도|은|는|만|까지)?`;
// 본문의 문의, 의뢰, 요청, 부탁은 손님이 지금 하는 말로 끝맺을 때만 맡기는 말이다(「제작 문의드립니다」, 「인쇄 부탁해요」, 「촬영 문의요」).
// 「제작 의뢰 건 접수되었습니다」, 「디자인 의뢰서 양식」, 「문의하시면」, 「의뢰 주셔서 감사합니다」처럼 이름씨나 상대에게 하는 말로 쓰이면
// 업체의 안내일 수 있다. 업체 안내(「가능합니다」, 「진행 가능합니다」)를 하나씩 빼는 대신 손님 쪽 끝맺음이 있어야 받는다.
// 뜻과 되묻는 꼴도 끝맺은 꼴만 받는다(「문의하려고 합니다」, 「의뢰해도 될까요」, 「의뢰할 수 있나요」). 「문의하려면」, 「문의하면 답해 드립니다」,
// 「문의해 보세요」, 「의뢰할 수 있습니다」, 「의뢰하고 싶으시면」은 업체가 손님에게 하는 말이다.
// 알려 달라, 말해 달라는 부탁은 끝맺은 꼴만 받는다(알려 주세요, 알려 주시겠어요, 알려 주실 수 있나요, 알려 주시면 감사하겠습니다, 알려줘요).
// 「알려 주시면 바로 진행하겠습니다」, 「알려 주실 때 사진도 보내 주세요」는 업체가 손님에게 하는 말이기도 하다.
const WORK_PLEASE = String.raw`(?:주(?:세요|십시오|시겠(?:어요|습니까|나요)|실\s*수\s*(?:있(?:나요|을까요|으신가요|으실까요|습니까|으십니까|겠습니까|어요\s*[?？])|없(?:나요|을까요|습니까))|실래요|시(?:길|기)\s*(?:바랍|부탁)|시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:감사|좋겠|고맙))|줘(?:요)?(?![가-힣])|줄래)`;
const WORK_ASKING_CORE = String.raw`궁금(?:합|해|한데|하네|하여)|알고\s*싶(?:습|어|은데|네)|여쭙(?:니다|고|습니다|자)|여쭤\s*(?:요|봅|보고|봐도|봐요)|알려\s*`+WORK_PLEASE;
const WORK_ASK_SAID = String.raw`\s*(?:좀\s*)?(?:드(?:리|립|려|릴)|합|해요|해\s*(?:봅니다|봐요|보려(?:고|구|는데)|보고\s*싶(?!으시|으신)|보겠)|해도\s*(?:될까요|되나요|되죠|괜찮(?:을까요|나요|은가요))|하고\s*싶(?!으시|으신)|하고자(?!\s*하시)|하려(?:고(?!\s*하시)|구|는데|\s*(?:합니다|해요|하는데))|하겠|하면\s*[^.!?\n]{0,25}?(?:나요|까요|가요|[?？])|할(?:게|까|\s*수\s*있(?:나요|을까요|으신가요|으실까요|습니까|으십니까|겠습니까|어요\s*[?？]|는지\s*(?:좀\s*)?(?:`+WORK_ASKING_CORE+String.raw`))|\s*예정(?:입니다|이에요|인데)|\s*생각(?:입니다|이에요|인데))|입니|이에요|이요|예요|요(?![가-힣]))`;
const WORK_ASK_END = String.raw`(?:`+WORK_ASK_SAID+String.raw`|\s*[.!?。？！~]*$)`;
// 「드는지」, 「별도인지」, 「있는지」 같은 묻는 마디는 「궁금합니다」, 「알려 주세요」처럼 손님이 묻는 말로 끝맺을 때만 받는다.
// 「출장비가 드는지 확인해 드리겠습니다」, 「알려 주셔서 감사합니다」, 「궁금하시면 연락 주세요」는 업체도 쓰는 말이다.
const WORK_WONDER_WORDS = String.raw`\s*(?:좀\s*|혹시\s*|꼭\s*)?(?:`+WORK_ASKING_CORE+String.raw`|(?:문의|요청)`+WORK_ASK_END+String.raw`|(?:안내|확인|회신|답변|연락)\s*(?:부탁(?:드|합|해)|해\s*`+WORK_PLEASE+String.raw`)|(?:회신|답변|말씀|연락)\s*(?:해\s*)?`+WORK_PLEASE+')';
// 얼마나 값 이름에서 사이를 두고 이어지는 묻는 말은 말하는 사람이 스스로 묻는 꼴만 받는다(얼마인지 궁금합니다, 출장비 좀 알려줘요, 촬영비 말씀해 주세요).
// 「연락 주세요」, 「문의 부탁드립니다」, 「확인 부탁드립니다」는 업체가 손님에게 거는 말이기도 해서 묻는 마디 바로 뒤(WORK_WONDER)에서만 받는다.
const WORK_ASKING_WORDS = String.raw`\s*(?:좀\s*|혹시\s*|꼭\s*)?(?:`+WORK_ASKING_CORE+String.raw`|(?:문의|요청)`+WORK_ASK_SAID+String.raw`|(?:안내|회신|답변)\s*(?:부탁(?:드|합|해)|해\s*`+WORK_PLEASE+String.raw`)|(?:회신|답변|말씀)\s*(?:해\s*)?`+WORK_PLEASE+')';
// 업체가 손님에게 거는 말: 손님의 궁금함, 필요, 바람을 높여 가리키는 말(궁금하시면, 필요하신, 원하시는, 알고 싶으시면, 문의하시면)과
// 해 드리겠다는 말(알려 드릴까요, 확인해 드릴게요, 알아봐 드릴까요), 어디로 언제 말해 달라는 길 안내(담당자에게, 팀장님께, 현장에서, 상담 때, 예약하실 때, 결제 전에, 문의는).
// 얼마나 값 이름 뒤 사이에 이 말이 끼면 묻는 말로 받지 않는다. 「얼마 드릴까요」, 「출장비 카톡으로 알려 주세요」는 손님의 말이다.
const WORK_TO_YOU = String.raw`(?:궁금하|필요하|원하|희망하|관심\s*(?:이\s*)?있으|의향\s*(?:이\s*)?있으|생각\s*(?:이\s*)?있으|알고\s*싶으|(?:문의|주문|의뢰|상담|예약|신청)\s*하)(?:시|신)|(?:[아어여해봐와줘워려내]|러|게)\s*드(?:릴까|릴게|릴\s*수|리겠|립니다|려요|리죠|릴지|리는|렸)|(?:에게|한테|(?:님|자|장)께)(?![가-힣])|현장에서|(?:현장|상담|방문|예약|결제|주문|계약|입금|접수)\s*(?:하실\s*)?(?:때|시|전에|후에|당일)(?![가-힣])|(?:문의|질문|궁금한\s*(?:점|사항))\s*(?:사항)?(?:은|는)(?![가-힣])`;
// 묻는 마디가 문장 끝에서 끝나면(「통역도 되는지..」, 「얼마쯤 하는지…」) 그 자체로 묻는 말이다.
const WORK_WONDER = String.raw`(?:요(?![가-힣])|(?=\s*(?:\.{2,}|…|~|[?？]|\.?\s*$))|`+WORK_WONDER_WORDS+')';
// 있느냐, 되느냐고 묻는 끝맺음은 높임과 예사 높임을 함께 받는다(있나요, 있습니까, 있으신가요, 있어요?, 되나요, 됩니까, 돼요?).
const WORK_HAVE_Q = String.raw`있(?:나요|을까요|으신가요|으실까요|습니까|으십니까|겠습니까|을는지요|으세요\s*[?？]|어요\s*[?？]|겠어요\s*[?？]|(?:는지|을지)`+WORK_WONDER+')';
const WORK_GOES = String.raw`(?:되나요|될까요|됩니까|되겠습니까|되겠어요\s*[?？]|돼요\s*[?？]|되는지`+WORK_WONDER+')';
// 뜻과 바람은 끝맺은 꼴만 받는다. 「하려고 합니다」, 「하고 싶어요」, 「알아보고 있어요」는 손님의 말이고, 「하려면 파일이 필요합니다」,
// 「하고 싶으시면 연락 주세요」, 「알아보시는 분께」, 「해 주실 때」는 업체가 손님에게 하는 말이다.
const WORK_INTENT = String.raw`려(?:고(?!\s*하시)|구|는데|\s*(?:합니다|해요|하는데))`;
const WORK_LOOKING = String.raw`알아보(?:고\s*(?:있|싶(?!으시|으신)|자)|는\s*(?:중|데))`;
// 「해 주실 수 있나요」, 「만들어 줄 분을 찾고 있어요」처럼 되묻거나 찾는 말로 끝맺어야 손님의 말이다. 「직접 만들어 주실 수도 있습니다」,
// 「파일을 만들어 주실 분은 아래 규격을 보세요」, 「믿고 맡길 곳」, 「로고 만들어 주는 곳」은 업체도 쓰는 말이다.
const WORK_CAN_YOU = String.raw`수\s*(?:`+WORK_HAVE_Q+String.raw`|없(?:을까요|나요|습니까|겠습니까|으신가요))`;
const WORK_SEEK = String.raw`(?:을|를|이|가|은|는)?\s*(?:찾(?:고\s*있(?!으시|으신)|습니다|아요|는\s*중|는데)|구(?:합니다|해요|하고\s*있(?!으시|으신)|하는\s*중|하는데)|`+WORK_HAVE_Q+String.raw`|계(?:신가요|실까요|시나요|십니까|신지`+WORK_WONDER+String.raw`)|없(?:나요|을까요|습니까|으신가요)|추천(?:해\s*`+WORK_PLEASE+String.raw`|\s*부탁(?:드|합|해)))`;
// 「분, 곳, 업체」는 「있나요」, 「계신가요」로 물어도 손님의 말이고, 다른 이름씨(「스튜디오를 찾고 있습니다」)는 찾거나 구하는 말일 때만 받는다.
// 「찍어 주실 사진이 있나요」, 「맡길 짐이 있으신가요」는 업체가 묻는 말이다.
const WORK_LOOK_FOR = String.raw`(?:을|를|이|가|은|는)?\s*(?:찾(?:고\s*있(?!으시|으신)|습니다|아요|는\s*중|는데)|구(?:합니다|해요|하고\s*있(?!으시|으신)|하는\s*중|하는데)|추천(?:해\s*`+WORK_PLEASE+String.raw`|\s*부탁(?:드|합|해)))`;
const WORK_WHO_SEEK = String.raw`(?:(?:분|곳|업체|사람)`+WORK_SEEK+String.raw`|[가-힣]{1,8}(?=을|를|이|가|은|는)`+WORK_LOOK_FOR+')';
const WORK_DO_FOR = String.raw`해\s*(?:주(?:실(?:\s*`+WORK_CAN_YOU+String.raw`|래|\s*`+WORK_WHO_SEEK+String.raw`|지`+WORK_WONDER+String.raw`)|시나요|세요|십시오|시는지`+WORK_WONDER+String.raw`|셨으면|시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:좋|감사|고맙)|시겠)|줘요|줘(?![가-힣])|줄\s*`+WORK_CAN_YOU+String.raw`|줄래)`;
// 「소량 제작 가능합니다」 같은 안내문은 빼고, 되는지 묻는 꼴만 본다. 「제작 가능한 날짜는 화요일입니다」, 「가능 여부 문의 주셔서 감사합니다」처럼
// 업체도 쓰는 이름씨 꼴은 「있나요」, 「알려 주세요」, 「문의드립니다」처럼 손님이 묻는 말이 뒤따를 때만 받는다.
const WORK_CAN = String.raw`가능(?:할까요|한가요|하신가요|합니까|하십니까|하겠습니까|하겠어요\s*[?？]|할는지요|(?:하신지|한지|할지|하실지)(?:`+WORK_WONDER+String.raw`|\s*[?？])|하실까요|하세요|해요\s*[?？]|(?:하신|한)\s*`+WORK_WHO_SEEK+String.raw`|(?:(?:하신|한)\s*(?:날|날짜|일정|시간|때)|\s*여부)(?:가|를|이|은|는|도)?\s*(?:`+WORK_HAVE_Q+'|확인\\s*(?:부탁'+WORK_ASK_END+String.raw`|해\s*`+WORK_PLEASE+String.raw`)|`+WORK_WONDER+String.raw`)|할\s*까|할\s*지`+WORK_WONDER+String.raw`|할\s*`+WORK_CAN_YOU+String.raw`|\s*[?？])`;
const WORK_FEE = String.raw`(?:강사|강의|강연|출강|촬영|디자인|번역|통역|출장|인쇄|시공|설치|대관|작업|외주|편집|제작|레슨|수강|과외|교육|공연|섭외|철거|수선|수리|청소|이사|용역|자문|컨설팅|대여|렌탈|보정|교정|감수|녹음|공사|인건)(?:료|비)`;
// 한 문장 안에 이미 맡긴 일을 가리키는 말(「의뢰드린」, 「주문한」, 「맡긴」)이나 때와 진행을 묻는 말(「언제 발송」, 「언제쯤 입금」, 「아직 안 들어온」)이
// 있으면 그 문장은 어느 갈래에서도 새 일을 맡기는 증거가 되지 못한다. 막음을 갈래마다 따로 달면 다른 갈래로 같은 편지가 지나가서 이 한 자리에 모은다.
// 「지난번처럼」, 「배송비 포함」, 「방문 수령」 같은 홑낱말은 재주문과 새 주문에도 흔해서 막지 않는다.
const WORK_EVENT = String.raw`(?:발송|출고|배송|도착|입금|지급|정산|송금|이체|들어(?:오|왔|온)|나오|나와|받을|받나|완성|마무리|끝나|되어\s*가|돼\s*가)`;
const WORK_WHEN = new RegExp(String.raw`(?:언제|며칠|몇\s*일|어디쯤|아직)[^.!?\n]{0,30}`+WORK_EVENT+'|'+WORK_EVENT+String.raw`[^.!?\n]{0,14}(?:언제|아직|안\s*(?:됐|되|왔|들어)|됐나|되었나|확인)|(?:료|비|금|값|돈)(?:이|가|은|는|도)?\s*(?:아직\s*)?(?:안\s*)?들어(?:왔|온|오)|언제까지\s*(?:드리|드려|보내|입금|결제|송금|이체)|(?<![가-힣])왜(?![가-힣])`,'u');
const WORK_DONE = /(?:주문|의뢰|부탁|요청|문의|발주|예약|신청)(?:(?:을|를)?\s*(?:했던|했었|했는데|했습니다만|드린|드렸|해\s*(?:둔|놓은|놨))|(?:을|를)?한(?![가-힣])|(?:을|를)\s+한(?![가-힣]))|맡긴|맡겼/u;
// 얼마 뒤에는 값을 묻는 끝맺음이 와야 한다(「얼마예요」, 「얼마 정도 드나요」, 「얼마면 될까요」, 「얼마인지 궁금합니다」).
// 「얼마 정도인지 확인해 드릴게요」, 「얼마나 드는지는 파일을 보고 말씀드릴게요」, 「얼마에 가능한지 연락드리겠습니다」는 업체의 말이다.
const WORK_HOW_MUCH_NOW = String.raw`(?:예요|에요|인가요|일까요|입니까|이에요|이죠|죠|요(?![가-힣])|야|냐|하나요|해요|합니까|할까요|받으세요|받으시나요|드나요|들까요|들어요|인데요|이요)`;
const WORK_HOW_MUCH = new RegExp(String.raw`얼마(?:\s*(?:정도|쯤|가량|부터|씩))?\s*`+WORK_HOW_MUCH_NOW+String.raw`|얼마(?:\s*(?:정도|쯤|가량|부터|씩))?\s*(?:인지|일지)`+WORK_WONDER+String.raw`|얼마(?:\s*(?:정도|쯤|가량|부터|씩))?(?:\s*(?:인지|일지|인데|이면|면|에)|나\s*(?=들|드|하|할|나오|받)|\s+(?=[가-힣]))(?:(?!`+WORK_TO_YOU+String.raw`)[^.!?\n]){0,25}?(?:는|은|인|일|한|할|될|된|올|들|날|걸|갈|칠|줄|낼|볼)지`+WORK_WONDER+String.raw`|얼마(?:\s*(?:정도|쯤|가량|부터|씩))?(?:\s*(?:인지|일지|인데|이면|면|에)|나\s*(?=들|드|하|할|나오|받)|\s+(?=[가-힣]))(?:(?!`+WORK_TO_YOU+String.raw`)[^.!?\n]){0,25}?(?:나요|까요|가요|[입됩합듭습]니까|지요(?![가-힣])|지(?=\s*(?:\.{2,}|…|~|\.?\s*$))|(?:들어|나와|돼)요(?![가-힣])|되죠(?![가-힣])|죠\s*[?？]|요\s*[?？]|[?？]|`+WORK_ASKING_WORDS+')','u');
// 값 이름 뒤에는 값을 묻는 말이 와야 한다. 「번역료 아직인가요?」, 「통역료 받으셨나요?」, 「디자인비는 다음 주에 보내도 될까요?」는 값이 아니라
// 때나 사정을 묻고, 「출장비를 별도로 받습니다」, 「촬영비 문의 주셔서 감사합니다」는 업체의 안내라서 묻는 꼴로 끝맺는 말만 받는다.
// 「출장비가 들어가나요?」는 값이 따로 드는지 묻는 말이고, 「촬영비는요?」 꼴은 값 이름 바로 뒤에서만 받는다. 「얼마예요」 꼴은 WORK_HOW_MUCH가 본다.
const WORK_FEE_ASK = new RegExp(WORK_FEE+String.raw`(?:(?:은|는)요\s*[?？]|\s*(?:관련\s*)?(?:문의|요청)\s*[.!?。？！~]*$|(?:(?!`+WORK_EVENT+'|'+WORK_TO_YOU+String.raw`)[^.!?\n]){0,40}?(?:얼마\s*[?？]|어느\s*정도(?:인가요|일까요|(?:예요|이에요)\s*[?？]|인지`+WORK_WONDER+String.raw`|\s*(?:되나요|될까요|드나요|들까요|나오나요|나올까요|하나요|할까요|받으시나요|받으세요\s*[?？]))|어떻게\s*(?:(?:책정|정해지|정하)\s*)?(?:되나요|될까요|됩니까|(?:돼요|되죠|되세요)\s*[?？]|되시나요|되는지`+WORK_WONDER+String.raw`|하나요|하시나요|하시는지`+WORK_WONDER+String.raw`|나요|는지`+WORK_WONDER+String.raw`)|어떻게\s*받으(?:세요\s*[?？]|시나요|시는지`+WORK_WONDER+String.raw`)|`+WORK_ASKING_WORDS+String.raw`|(?:따로|별도|추가)(?:로)?\s*(?:있(?:나요|을까요|습니까|으신가요|어요\s*[?？]|는지`+WORK_WONDER+String.raw`)|인가요|인지`+WORK_WONDER+String.raw`|(?:예요|이에요|이죠|죠)\s*[?？])|드나요|들까요|듭니까|드는지`+WORK_WONDER+String.raw`|들어가나요|들어갈까요|들어가는지`+WORK_WONDER+String.raw`|붙나요|붙을까요|붙는지`+WORK_WONDER+String.raw`|받나요|받으시나요|받으세요\s*[?？]|받는지`+WORK_WONDER+String.raw`|받으시는지`+WORK_WONDER+String.raw`|포함(?:인가요|이에요\s*[?？]|되나요|될까요|된\s*건가요|인지`+WORK_WONDER+String.raw`|(?:이죠|돼요)\s*[?？]|되어\s*있나요|돼\s*있나요)))`,'u');
// 「얼마나 걸리나요」, 「얼마쯤 더 기다려야」, 「작업 기간은 얼마 정도로」, 「얼마 전에」는 값을 묻지 않는다. 「2시간 얼마예요」, 「1시간은 얼마예요」, 「열두 시간은 얼마예요」는 값을 묻는다.
const WORK_TIME = /얼마(?:나|\s*정도|\s*쯤)?\s*(?:더\s*)?(?:걸|소요|기다|남|지나|전에|전부터|후에|동안|간|만에|든지|안\s*(?:됐|된|되었)|오래|빨리|늦|자주|되)|(?<![0-9]\s*)(?<!(?<![가-힣])(?:(?:열|스물|서른|마흔|쉰)\s*(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|스물|서른|마흔|쉰)\s*)(?:기간|시간|일정|며칠|기일|일수)(?:은|는|이|가)\s*(?:보통\s*|대략\s*|대충\s*)?얼마(?:나|\s*정도|\s*쯤)?/gu;
// 이름씨 뒤에 붙는 손님 쪽 술어: 부탁, 요청, 문의, 의뢰의 지금 꼴 끝맺음, 되는지 묻는 꼴(「주문 제작하고 방문 수령 가능할까요?」), 바람.
const WORK_AND_CAN = String.raw`(?:하고|하면|해서)\s*[^.!?\n]{0,20}?가능(?:할까요|한가요|하신가요|하실까요|(?:할지|한지|하신지)(?:`+WORK_WONDER+String.raw`|\s*[?？]))`;
const WORK_WANT = String.raw`(?:으로|을|를|이|가|도|은|는)?\s*(?:(?:문의|의뢰|요청|부탁)`+WORK_ASK_END+'|'+WORK_CAN+'|'+WORK_AND_CAN+String.raw`|`+WORK_GOES+String.raw`|하고\s*싶(?!으시|으신)|하`+WORK_INTENT+String.raw`|하고자(?!\s*하시)|원(?:합|해|하는데)|희망(?:합|해|하는데)|`+WORK_LOOKING+'|'+WORK_DO_FOR+')';
const WORK_CONSULT = String.raw`상담(?:을|를|이)?\s*(?:받고\s*싶(?!으시|으신)|받으`+WORK_INTENT+String.raw`|받을\s*`+WORK_CAN_YOU+String.raw`|받아\s*(?:보고\s*싶(?!으시|으신)|볼\s*`+WORK_CAN_YOU+String.raw`)|원(?:합|해)|희망(?:합|해|하는데|드립)|신청(?:합|드|하고\s*싶(?!으시|으신)|하`+WORK_INTENT+String.raw`)|(?:문의|부탁|요청)`+WORK_ASK_END+'|'+WORK_CAN+')';
// 「현수막 만들 때 해상도는」, 「키링 만들려면 파일이 필요합니다」처럼 업체가 일을 설명하는 말과 가르려고, 물건 뒤 움직씨도 바람이나 부탁으로 끝맺을 때만 본다.
const WORK_VERB_END = String.raw`(?:고\s*싶(?!으시|으신)|고자(?!\s*하시)|`+WORK_INTENT+String.raw`|(?:을)?\s*`+WORK_CAN_YOU+String.raw`|(?:어|아|여)?\s*(?:주실(?:\s*`+WORK_CAN_YOU+String.raw`|래|\s*`+WORK_WHO_SEEK+String.raw`|지`+WORK_WONDER+String.raw`)|주시나요|주시는지`+WORK_WONDER+String.raw`|주시겠|주세요|주십시오|줘요|줘(?![가-힣])|주셨으면|주시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:좋|감사|고맙)|줄\s*`+WORK_CAN_YOU+String.raw`|주시길|주시기|줄래))`;
// 대화를 여는 받은 편지의 제목은 이름씨만으로도 맡기는 말로 본다(「키링 300개 주문 제작」, 「현수막 제작 의뢰 건」, 「가구 문의 급합니다」).
// 이름씨 뒤에는 수량, 「건」, 괄호, 문장 부호, 「 - 가게 이름」 같은 나눔표, 「급합니다」만 오고, 문의, 의뢰, 요청, 부탁, 상담 뒤에는 「드립니다」,
// 「부탁드립니다」, 「있습니다」 같은 손님의 끝맺음도 온다. 「가능합니다」, 「의뢰 받습니다」, 「상담해 드립니다」, 「문의 주셔서 감사합니다」,
// 「주문 제작합니다」처럼 업체도 쓰는 말이 이어지면 이름씨 제목이 아니고, 그때는 본문과 같은 규칙(WORK_ASKS)으로 본다.
// 머리에 [문의], (의뢰) 같은 표시를 단 제목도 뒤에는 일 이름과 이 제목 끝만 와야 한다(「[문의] 돌잔치 스냅 촬영」, 「[의뢰] 로고 디자인」).
const WORK_TITLE_END = String.raw`(?:\s*\d[\d,.]*\s*[가-힣a-zA-Z]{0,3})?(?:\s*(?:의\s*)?(?:건|관련)(?:\s*(?:입니다|이에요|이요|요(?![가-힣])|으로\s*(?:연락|메일|글)\s*(?:드립니다|드려요|드림|드립)))?)?(?:\s*[(\[【<（［][^)\]】>）］\n]{0,30}[)\]】>）］])*\s*(?:[.!?。？！~]*\s*$|[-–—_/|:·](?![^\n]*(?:답변|답장|회신|안내|공지|접수|완료|발송|처리\s*결과|견적서))|(?:급|긴급)(?:합니다|해요|함|히|하게|요)?(?![가-힣]))`;
const WORK_TITLE = new RegExp(String.raw`^\s*[(\[【<（［]\s*(?:문의|의뢰|요청|상담|주문)\s*[)\]】>）］]\s*(?:(?!(?:지난|저번|이전|기존|예전))[가-힣A-Za-z0-9]{1,8}\s+){0,2}(?:`+WORK_SERVICE+'|'+WORK_THING+String.raw`)(?:\s*(?:`+WORK_SERVICE+'|'+WORK_THING+String.raw`))*`+WORK_COUNT+String.raw`(?:\s*`+WORK_SERVICE+String.raw`)?(?:\s*가능(?:\s*여부)?)?`+WORK_TITLE_END+'|'+String.raw`(?:`+WORK_SERVICE+'|'+WORK_THING+String.raw`)`+WORK_PARTICLE+WORK_COUNT+String.raw`(?:\s*관련)?\s*(?:(?:문의|의뢰|요청|부탁|상담)\s*(?:좀\s*)?(?:드(?:리|립|려|릴|림)|합니다|해요|요(?![가-힣])|입니다|이요|있(?:습니다|어요|어서|는데)|(?:부탁|요청)\s*(?:드(?:리|립|려|릴|림)|합니다|해요))|(?:문의|의뢰|요청|부탁|상담|(?:주문|맞춤)\s*제작)`+WORK_TITLE_END+')','u');
const WORK_ASKS = [
  new RegExp(String.raw`맡기(?:고\s*싶(?!으시|으신)|`+WORK_INTENT+String.raw`)|맡길\s*`+WORK_CAN_YOU+String.raw`|맡길\s*(?:(?:곳|업체|분|데|사람|만한\s*(?:곳|업체|분|데|사람))`+WORK_SEEK+String.raw`|[가-힣]{1,6}(?=을|를|이|가|은|는)`+WORK_LOOK_FOR+String.raw`)|(?:편집자|디자이너|작가|강사|번역가|통역사|사진사|촬영\s*기사|사회자|업체)(?:를|을)?\s*(?:구합니다|구해요|구하고\s*있(?!으시|으신)|찾습니다|찾아요|찾고\s*있(?!으시|으신))|맡아\s*(?:주(?:세요|십시오|실(?:\s*`+WORK_CAN_YOU+String.raw`|래|\s*`+WORK_WHO_SEEK+String.raw`)|시겠|시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:좋|감사|고맙)|셨으면|시길|시기|시나요)|줄\s*(?:`+WORK_CAN_YOU+String.raw`|`+WORK_WHO_SEEK+String.raw`))|맡겨\s*(?:보고\s*싶(?!으시|으신)|볼\s*`+WORK_CAN_YOU+')','u'),
  new RegExp(String.raw`의뢰(?:를|을|도)?(?:`+WORK_ASK_END+String.raw`|\s*(?:(?:문의|부탁|요청)`+WORK_ASK_END+'|'+WORK_CAN+'))','u'),
  new RegExp(String.raw`(?:(?:주문|맞춤)\s*제작|맞춤\s*주문)`+WORK_WANT+String.raw`|맞춤\s*으로\s*(?:만들|제작하|짜|맞추|주문하)`+WORK_VERB_END,'u'),
  new RegExp(String.raw`(?:만들어|찍어|그려|짜|제작해|인쇄해|촬영해|번역해|통역해|편집해|디자인(?:을|도|까지)?\s*해|시공해|수선해|수리해|보수해|청소해|각인해|출력해|강의해|사회(?:를|도)?\s*(?:봐|맡아))\s*(?:주실\s*(?:`+WORK_CAN_YOU+String.raw`|`+WORK_WHO_SEEK+String.raw`)|주시나요|(?:주시는지|주실지)`+WORK_WONDER+String.raw`|주실래요|주시겠|주세요|주십시오|주셨으면|주시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:좋겠|감사|고맙)|(?:주시는|주는|줄)\s*`+WORK_WHO_SEEK+String.raw`|(?:주시는|주는)\s*(?:것|거)[^.!?\n]{0,15}?(?:나요|까요|가요|죠\s*[?？]|[?？])|줄\s*`+WORK_CAN_YOU+String.raw`|주시기\s*(?:를\s*)?(?:바랍|부탁)|주시길|줘요)`,'u'),
  new RegExp(String.raw`(?:만들|제작하|인쇄하|촬영하|짜|주문하|번역하|편집하|시공하|수선하|수리하|보수하|디자인하|새로\s*(?:하|달|만들|파|맞추|짜))(?:고\s*싶(?!으시|으신)|`+WORK_INTENT+String.raw`)|찍(?:고\s*싶(?!으시|으신)|으`+WORK_INTENT+')','u'),
  new RegExp(WORK_SERVICE+WORK_PARTICLE+WORK_COUNT+String.raw`(?:\s*관련(?:하여|해서)?)?\s*(?:좀\s*)?(?:(?:문의|의뢰|요청|부탁)`+WORK_ASK_END+'|'+WORK_CONSULT+'|'+WORK_CAN+'|'+WORK_AND_CAN+String.raw`|진행(?:하`+WORK_INTENT+String.raw`|하고\s*싶(?!으시|으신)|`+WORK_DO_FOR+String.raw`|을\s*부탁`+WORK_ASK_END+String.raw`)|`+WORK_DO_FOR+String.raw`|하고\s*싶(?!으시|으신)|`+WORK_LOOKING+String.raw`|원(?:합|해)|희망(?:합|해|하는데|드립)|`+WORK_GOES+String.raw`|하`+WORK_INTENT+String.raw`|필요(?:합니다|해요|한데|해서|하고|하여))`,'u'),
  new RegExp(WORK_THING+WORK_PARTICLE+WORK_COUNT+String.raw`(?:\s*관련(?:하여|해서)?)?\s*(?:좀\s*)?(?:(?:의뢰|문의|요청)`+WORK_ASK_END+String.raw`|(?:의뢰|(?:주문|맞춤)\s*제작)`+WORK_WANT+String.raw`|(?:만들|맞추|짜|찍|달|고치|바꾸|새로\s*(?:하|달|만들|파|맞추|짜)|맞춰|고쳐|바꿔)`+WORK_VERB_END+String.raw`|주문\s*(?:`+WORK_CAN+String.raw`|하고\s*싶(?!으시|으신)|하`+WORK_INTENT+String.raw`|할\s*`+WORK_CAN_YOU+String.raw`|드립니다|드려요|합니다|할게요|(?:문의|부탁)`+WORK_ASK_END+String.raw`)|부탁`+WORK_ASK_END+String.raw`|필요(?:합니다|해요|한데|해서|하고)|`+WORK_CAN+String.raw`|해\s*주(?:실\s*`+WORK_CAN_YOU+String.raw`|시나요|시는지`+WORK_WONDER+String.raw`)|`+WORK_GOES+String.raw`|하고\s*싶(?!으시|으신)|원합|원해|구합|찾고\s*있(?!으시|으신)|찾습니다|`+WORK_LOOKING+')','u'),
  new RegExp(String.raw`(?:`+WORK_SERVICE+'|'+WORK_THING+String.raw`|수업|클래스|행사|작업|단체\s*주문|대량\s*주문|소량|대량|출장|대행)(?:도|까지)\s*(?:하시나요|하세요\s*[?？]|(?:하시는지|되는지)`+WORK_WONDER+String.raw`|하나요|해\s*주시나요|해주시나요|진행해\s*주시나요|되나요|가능한가요|가능하신가요|가능하실까요|받으세요\s*[?？]|받으시나요|만드시나요|제작하시나요|수선하시나요|수리하시나요|그려\s*주시나요|그리시나요|찍으시나요|시공하시나요|맞추시나요)|도\s*(?:수선|수리|제작|인쇄|촬영|번역|통역|시공|각인|보수|청소|코팅|주문\s*제작)(?:하시나요|하세요\s*[?？]|하시는지`+WORK_WONDER+String.raw`|해\s*주시나요|해주시나요)|도\s*(?:만드|그리|찍으|맞추|고치)(?:시나요|세요\s*[?？]|시는지`+WORK_WONDER+')','u'),
  // 「올해도 같은 양으로 부탁드려요」처럼 지난 일을 다시 맡기는 말. 「이번에도 잘 부탁드립니다」 같은 인사와 「한 번 더 확인 부탁」은 뺀다.
  new RegExp(String.raw`(?:이번에도|올해도|이번\s*(?:학기|달|해|주)\s*에?도|이번엔|이번에는|다음\s*(?:주|달|번)\s*에도|하나\s*더|한\s*(?:번|개|장|편|권|벌|대|부)\s*더|같은\s*(?:사양|구성|방식|양|분|곳|분께|마감|범위|콘셉트|날짜|조건|디자인|크기|모양|내용))[^.!?\n]{0,25}?(?<!(?:확인|검토|회신|연락|답변|수정|안내|발행|전달|변경|교환|환불|취소|처리|협조|양해|이해|잘)\s?)(?:(?:부탁|주문|의뢰)`+WORK_ASK_END+String.raw`|맡기(?:고\s*싶(?!으시|으신)|`+WORK_INTENT+String.raw`|겠습니다)|맡길(?:게요|까\s*합니다|까요|\s*`+WORK_CAN_YOU+String.raw`)|(?:(?:`+WORK_SERVICE+String.raw`|진행|똑같이|같게|그대로|동일하게|같이|으로|로)\s*(?:을|를)?\s*|(?<=(?:이번에도|올해도|이번엔|이번에는|하나\s*더|한\s*(?:번|개|장|편|권|벌|대|부)\s*더)\s*))하고\s*싶(?!으시|으신)|(?:만들|찍)(?:고\s*싶(?!으시|으신)|어\s*주(?:세요|십시오|실(?:\s*`+WORK_CAN_YOU+String.raw`|래)|시겠|시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:좋|감사|고맙)|셨으면|시길|시기))|만들`+WORK_INTENT+String.raw`|찍으`+WORK_INTENT+String.raw`|(?:(?:`+WORK_SERVICE+String.raw`|진행|똑같이|같게|그대로|동일하게|같이|으로|로)\s*(?:을|를)?\s*|(?<=(?:이번에도|올해도|이번엔|이번에는|하나\s*더|한\s*(?:번|개|장|편|권|벌|대|부)\s*더)\s*))해\s*주(?:세요|십시오|실(?:\s*`+WORK_CAN_YOU+String.raw`|래)|시겠|시면\s*(?:(?:정말|너무|진짜|참|매우|대단히|무척|더욱|많이)\s*)?(?:좋|감사|고맙)|셨으면|시길|시기)|가능(?:할까요|한가요|하신가요|하신지(?:`+WORK_WONDER+String.raw`|\s*[?？])))`,'u'),
];
// 거래가 끝난 뒤의 문의, 영업 제안, 구직, 우리가 맡긴 일에 온 답장, 취재와 안내문은 값을 물어도 견적 문의가 아니다.
const WORK_BLOCKS = [
  /(?:주문|구매|구입|예약)(?:한(?![가-힣])|했|하고\s*(?:입금|결제)|드린|드렸|해\s*(?:놓|둔))|(?<![가-힣])받은\s|납품\s*받|잘\s*받았|받았(?:는데|어요|습니다)|도착(?:한|했)|안\s*(?:와|왔|옵)|배송(?:지|\s*조회|\s*상태|\s*지연|\s*중|\s*완료|됐|되었|이\s*(?:안|아직|늦))|송장|환불|반품|교환(?!학생)|불량|파손|하자(?:가|\s*보수|\s*있|\s*발생)|A\/?S|취소|위약금|현금\s*영수증|세금\s*계산서|계산서|영수증|정산|잔금|통장\s*사본|원천\s*징수|사업자\s*번호|날인(?:본|해|한(?![가-힣])|된|\s*후)|입금(?:했|한|드렸|완료|됐|되었|\s*확인|자|해|하실|(?:일|날)?(?:은|는|이)?\s*(?:언제|예정|날짜|일정|기한))|언제\s*입금|결제(?:했|한(?![가-힣])|드렸|완료|됐|되었)|송금|이체|지급|지불(?:했|한|일)/u,
  /(?:(?:제작|인쇄|촬영|디자인|번역|설치|관리|운영|연결|소개|대행|작성|제공|할인|계약)(?:해|을\s*해|를\s*해)?|도와|대신|만들어|늘려|(?:을|를)\s*해)\s*드(?:립니다|려요|리고\s*있|리는|릴게요|리며|리오니)|제안(?:드립니다|드려요|합니다|을\s*드|드리고|드리려|서를?\s*(?:보내|첨부|드리|드립))|\[(?:제안|광고|홍보|협력\s*제안|안내)\]|\((?:광고|홍보)\)|협업\s*제안|제휴|입점|대행\s*(?:사|업체)|수수료|체험단|(?:작가|회원|판매자|파트너|강사|업체)(?:를|을)?\s*모집|문의\s*환영|주문\s*받습니다|주문받습니다|카탈로그를?\s*(?:첨부|보내)|샘플북|단가표|구독료|수신\s*거부|무료\s*(?:상담|체험|이벤트|제작|디자인|설치)|할인해\s*드/u,
  /지원(?:합니다|하고|해\s*봅|하려|서|자|드립니다)|이력서(?:를|와)?\s*(?:첨부|보내|드립|제출)|이력서와|경력\s*(?:기술서|직)|공고를?\s*보고|면접|알바|아르바이트|(?<![가-힣])일하고\s*싶|일해\s*보고|저를\s*(?:써|떠올)|저\s*써\s*주|일감|인력\s*풀|인력풀|구인|(?:사람|직원|일손|팀원|인력)(?:을|를|이)?\s*(?:구하시|필요하시)/u,
  /(?:문의|요청|의뢰|주문|말씀|부탁)하신/u,
  /인터뷰(?:에|를)?\s*(?:응해|요청|해\s*주실|하고\s*싶|부탁)|모시고\s*싶|취재|설문|출연(?!료)|심사\s*위원|위촉|별세|부고|약관|보안\s*확인|로그인\s*시도|본인\s*확인|(?:결과|일정|변경|정책|개정)\s*안내|안내\s*(?:드립니다|해\s*드립니다)|선정되(?:었|셨)|공지|납부/u,
];
// 진행 중인 일의 수정과 예약은 일을 맡기는 말과 꼴이 같다. 값을 묻는 말만 견적으로 본다.
const WORK_STAGES = [
  /(?:보내|전달해|주)\s*(?:주신|신)\s*(?:시안|파일|원고|영상|사진|자료|초안|디자인)|시안(?:에서|\s*중|을\s*(?:보|확인)|\s*확인|\s*잘|은\s*(?:좋|괜찮)|\s*(?:하나|한\s*개|\d\s*개)?\s*더)|\d\s*번\s*(?:시안|안으로)|수정\s*(?:본|사항)|교정(?:지|\s*본)|원고(?:를)?\s*(?:보내|전달|드립|첨부)|(?:제작|진행|작업)\s*중인|오타|피드백|컨펌|최종\s*(?:본|파일)|확정(?:입니다|했|됐)|(?:바꿔|넓혀|줄여|늘려|빼|고쳐)\s*(?:주세요|줘|주시면\s*(?:됩|돼|좋겠))/u,
  /예약(?!\s*(?:페이지|기능|시스템|앱|프로그램|사이트|버튼|관리))|영업\s*시간|휴무|쉬는\s*날|문\s*(?:여|열)(?:시|었|나|어)|수강\s*신청|수강권|준비물/u,
];
// 마침표, 물음표, 느낌표(숫자 사이의 점은 빼고)와 빈 줄에서 문장을 나누고 홑줄바꿈은 빈칸으로 잇는다. 메일은 70자쯤에서 줄을 꺾으니
// 「키링 300개 제작⏎문의드립니다」도 한 문장이다. 나눔이 틀리면 막는 범위가 넓어지는 쪽(놓침)으로만 틀린다.
const workSentences = text => String(text || '').split(/\n[^\S\n]*\n/u)
  .flatMap(block => block.replace(/\s*\n\s*/gu, ' ').split(/(?<=[!?。？！]|(?<!\d)\.|\.(?!\d))/u))
  .map(sentence => sentence.trim()).filter(Boolean);
const workMarked = sentence => WORK_DONE.test(sentence) || WORK_WHEN.test(sentence);
const workBlocked = text => WORK_BLOCKS.some(rule => rule.test(String(text || '').normalize('NFKC')));
function workRequest(subject, text) {
  const title=String(subject || '').normalize('NFKC').trim(), body=String(text || '').normalize('NFKC'), value=title+'\n'+body;
  if (workBlocked(value)) return false;
  const sentences=[...(title ? [title] : []), ...workSentences(body)];
  const clean=sentences.filter(sentence => !workMarked(sentence));
  if (clean.some(sentence => WORK_HOW_MUCH.test(sentence.replace(WORK_TIME,' ')))) return true;
  // 값 이름 길은 증거가 가장 약해서 편지 어느 문장에든 막는 표시가 있으면 쓰지 않는다.
  if (clean.length===sentences.length && clean.some(sentence => WORK_FEE_ASK.test(sentence.replace(WORK_TIME,' ')))) return true;
  if (WORK_STAGES.some(rule => rule.test(value))) return false;
  return clean.some(sentence => WORK_ASKS.some(rule => rule.test(sentence))) || Boolean(title) && !workMarked(title) && WORK_TITLE.test(title);
}

function submissionFlags(value, replyHeader=false) {
  const token=String(value || '').split(';')[0].trim().toLowerCase();
  return {automatic:replyHeader || token==='auto-replied',generated:token==='auto-generated'};
}

const SENDER_HEADERS = new Set(['from','보낸사람','보낸이','발신','발신자']);
const TIME_HEADERS = new Set(['sent','date','날짜','보낸날짜','보낸시간','보낸일시','발신일시','발송일시']);
const RECIPIENT_HEADERS = new Set(['to','받는사람','수신','수신자','받는이']);
const MAIL_DATE = /(?:\b(?:19|20)\d{2}[-./년]\s*\d{1,2}[-./월]\s*\d{1,2}|\b\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*[\s,-]+\d{1,2}(?:st|nd|rd|th)?[\s,.-]+(?:19|20)\d{2}|\b\d{1,2}[\s-]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*[\s,-]+(?:19|20)\d{2})/i;
const KOREAN_REPLY_DATE=/^\s*(?:19|20)\d{2}\s*(?:년|\.)\s*\d{1,2}\s*(?:월|\.)\s*\d{1,2}\s*(?:일|\.)/u;
const KOREAN_REPLY_HEADER=/^\s*(?:19|20)\d{2}\s*(?:년|\.)\s*\d{1,2}\s*(?:월|\.)\s*\d{1,2}\s*(?:일|\.)\s*(?:\([월화수목금토일](?:요일)?\)\s*)?(?:(?:오전|오후)\s*)?\d{1,2}:\d{2}(?::\d{2})?\s*,\s*[^<>\n]{0,100}<[^<>\s@]+@[^<>\s@]+>\s*(?:님이\s*)?작성\s*[:：]\s*$/u;
function latestBody(value,senderName='',incoming=false,keepSignature=false) {
  const lines=textValue(value,16000).split(/\r?\n/);
  const kept=[];
  const header=line=>(/^\s*([^:：]{1,48})\s*[:：]/.exec(line)?.[1]||'').replace(/\s+|\([^)]*\)/g,'').toLowerCase();
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(/^\s*-{2,}\s*(?:Original Message|Forwarded message|원본 메일|전달된 메일)/i.test(line))break;
    let replyHeader=/^\s*On .{1,300} wrote:\s*$/i.test(line)&&!ASK.test(requestText(line));
    if(!replyHeader && line.length<360 && KOREAN_REPLY_DATE.test(line)){
      replyHeader=KOREAN_REPLY_HEADER.test(line);
      if(!replyHeader && lines[i+1]?.length<160 && KOREAN_REPLY_HEADER.test(line+' '+lines[i+1])){
        replyHeader=true;
        i++;
      }
    }
    if(replyHeader){
      const next=lines.slice(i+1).find(s=>s.trim());
      if(!next||!/^\s*>/.test(next))break;
      continue;
    }
    if(SENDER_HEADERS.has(header(line))){
      const senderDetails = line.replace(/[^\s<>]*@[^\s<>]+/g, '');
      const dateWithSender = MAIL_DATE.test(senderDetails);
      let datedHeader = false, recipient = false, replySubject = false;
      for(const other of lines.slice(i+1,i+13)){
        if(!other.trim())continue;
        const key=header(other);
        if(!TIME_HEADERS.has(key)&&!RECIPIENT_HEADERS.has(key)&&!['subject','제목','cc','참조','bcc','숨은참조'].includes(key))break;
        datedHeader ||= TIME_HEADERS.has(key) && MAIL_DATE.test(other);
        recipient ||= RECIPIENT_HEADERS.has(key);
        replySubject ||= (key === 'subject' || key === '제목') && /[:：]\s*(?:re|fw|fwd|회신|답장|전달)(?:\[\d+\])?\s*[:：]/i.test(other);
      }
      if (((dateWithSender || datedHeader) && recipient) || (datedHeader && replySubject)) break;
    }
    if(!/^\s*>/.test(line))kept.push(line);
  }
  if(keepSignature)return kept.join('\n').trim();
  const separator=kept.findLastIndex(line=>/^\s*--\s*$/u.test(line));
  const tail=separator>=0 ? kept.slice(separator+1) : [];
  const loose=tail.map(line=>line.trim()).filter(Boolean);
  const closing=loose.length===1 ? signoffLine.exec('\n'+loose[0]) : null;
  const signedAttachmentNotice=incoming && closing?.[1].length===3 && !offeredClosing(closing[1]) &&
    SUPPORTING.test(kept.slice(0,separator).join('\n').trim());
  const current=separator>=0 && (signatureOnly(tail,senderName)||signedAttachmentNotice) ? kept.slice(0,separator) : kept;
  return current.filter(line=>!/^\s*--\s*$/u.test(line)).join('\n').trim();
}

// 끝까지 읽었지만 묻는 말이 없는 손님 글과, 파일을 붙여 이어 보낸 글. 주문이나 답일 수 있어 답장 장부(estimate-store.cjs)가 이 까닭을 본다
const UNASKED='직접 답할 내용인지 확인해 주세요.',ATTACHED='새 참고 자료를 받았어요. 메일의 첨부 내용을 확인해 주세요.';
function requestText(value){
  return value.replace(/https?:\/\/[^\s<>]+|[^\s<>()@,;:"?]+@[a-z0-9.-]+\.[a-z]{2,}|please (?:consider the environment|do not print|do not reply)[^\n]*/gi,s=>' '.repeat(s.length));
}

function normalizeLinkToken(token) {
      const start=token.search(/https?:\/\//iu);
      if(start<0)return token.normalize('NFKC');
      const prefix=token.slice(0,start),address=token.slice(start);
      const opener=prefix.at(-1);
      if(opener && ['(','<','〈'].includes(opener.normalize('NFKC'))){
        const wrapped=referenceDisplay(opener+address);
        if(wrapped)return prefix.slice(0,-1).normalize('NFKC')+wrapped;
      }
      const display=referenceDisplay(address);
      return display ? prefix.normalize('NFKC')+display : token;
}
function normalizeLinkDisplay(value) {
  return value.split('\n').map(line=>{
    // Angle-enclosed targets stay whole even if the actual href contains a list separator.
    const label=portfolioReference(line);
    if(label && !/[,，;；][(<（＜]?(?:https?):\/\//iu.test(line))return label;
    return line.replace(/\S+/gu,word=>{
      const pieces=[];
      let start=0;
      for(const boundary of word.matchAll(/[,，;；](?=[(<（＜]?(?:https?):\/\/)/giu)){
        const left=word.slice(start,boundary.index);
        if(!/https?:\/\//iu.test(left) || /[<＜]https?:\/\/[^>＞]*$/iu.test(left) ||
            /https?:\/\/[^\s<>]*[?#]/iu.test(left) && !/[)）>＞]$/u.test(left))continue;
        pieces.push(normalizeLinkToken(left+boundary[0]));
        start=boundary.index+1;
      }
      pieces.push(normalizeLinkToken(word.slice(start)));
      return pieces.join('');
    });
  }).join('\n');
}
function sameCurrentBody(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  if (left === right) return true;
  if (left.length >= 16000 || right.length >= 16000) return false;
  const display = body => normalizeLinkDisplay(latestBody(body))
    .replace(/^\s*[-*•]\s+/gmu,'').replace(/\s+/gu,' ').trim();
  return display(left) === display(right);
}

// Compare full MIME renditions, including quoted correspondence. Keep the first actual text for display.
function originalBodyVersions(texts) {
  const distinct=new Map();
  for (const value of texts) {
    const text=value.trim();
    if (!text) continue;
    const sections=[];
    for(const line of text.split(/\r\n?|\n/u)){
      const prefix=line.match(/^(?:[ \t]*>[ \t]?)+/u)?.[0] || '';
      const depth=prefix.split('>').length-1;
      const words=normalizeLinkDisplay(line.slice(prefix.length)).replace(/^[ \t]*[-*•][ \t]+/u,'• ').replace(/\s+/gu,' ').trim();
      if(!words)continue;
      if(sections.at(-1)?.[0]===depth)sections.at(-1)[1]+=' '+words;
      else sections.push([depth,words]);
    }
    const key=JSON.stringify(sections);
    if (!distinct.has(key)) distinct.set(key,text);
  }
  return [...distinct.values()];
}

function evidenceOf(body, fallback) {
  const lines = body.split(/\n+/).map(line => line.trim()).filter(line => requestText(line).trim());
  const requested = lines.filter(line => ASK.test(requestText(line)) || /(?:수량|수정|납품일|납기|납품\s*일정)/u.test(line));
  const line = requested.join(' ') || lines[0] || fallback;
  const at = requestText(line).search(ASK);
  return textValue(at > 200 ? '…' + line.slice(at - 110) : line, 280);
}

// Incremental sync keeps one excerpt and the facts needed for threading, without retaining full bodies.
// A closing line can name a person or actually offer a price or deliverable.
const offeredItem=/^(?:(?:제작비|가격|단가|비용|요금|예산|시세|무료|유료|유상|무상|공짜|정가|저가|특가|할인(?:가)?|추가|별도|서비스|사은품|견적서?|조건|자료|제안서?|첨부|파일|서류|수정본?|납품|일정|답장|회신|계약서?|결과|금액|작업|답변|결제|보너스|샘플|시안)(?:으?로|에|을|를|만|까지|도|은|는)?)$/u;
const signoffLine=/\n[ \t]*([가-힣]{2,8})[ \t]+(?:드림|올림|배상)[.!。]?[ \t]*$/u;
const companyLabel=/^[가-힣A-Za-z0-9 .&()-]{1,40}(?:스튜디오|연구소|주식회사|전시|문구|출판사|사무소|협회|미디어|컴퍼니|프로덕션|기획|상사|그룹|파트너스|디자인팀|제작팀|사업팀|지원팀|운영팀|studio|ltd\.?|inc\.?)$/iu;
const commercialLine=/무료|유료|무상|유상|가격|요금|금액|견적|제작비|납품|납기|할인|까지|파일|확정|전달|보냅|드립|입니다|합니다|\d{4}[-.]\d{1,2}[-.]\d{1,2}|[0-9]\s*(?:원|월|일|회)/u;
const timeWord=/(?:[월화수목금토일]요일|오늘|내일|모레|이번\s*(?:주|달)|다음\s*(?:주|달)|오전|오후|이번\s*달|주말|평일|\d+\s*(?:시|분|일|월))/u;
const workWord=/(?:촬영|작업|공연|녹음|방문|예약|미팅|회의|장소|현장|예정|마감|출고|배송|납기|납품|편집|제작|설치)/u;
function offeredClosing(name){
  const stem=name.replace(/(?:으로|까지|에서|에게|만큼|로|에|을|를|만|도|은|는)$/u,'');
  return offeredItem.test(name) || /(?:파일|서류|자료|제품|상품|결과물|납품물|완성품|한정판|원본|서식|샘플|청구서|계약서|제안서|견적서|내역서|계산서|확인서|발주서|의뢰서|명세서|수정본|완성본)$/u.test(stem) ||
    stem.length>=4 && /시안$/u.test(stem) || /값|할인|무상|무료|금액|단가|요금|비용/u.test(stem) ||
    /(?:송장|(?:최[저고]|공급|입찰|현금|현찰|카드|구매|소매|도매|원|정상|행사|특별|판매|세일|세금포함|회원|우대|반액|특|할인)가|정산서|영수증|청구액|최종[안본]|(?:최종|편집|수정|완성)(?:파일|안|본|물)|(?:신|신규|완성)(?:제품|상품))$/u.test(stem);
}
function personalSignoff(line,senderName,verifiedCard=false){
  const closing=signoffLine.exec(line);
  if(!closing || offeredClosing(closing[1]))return null;
  const display=typeof senderName==='string' ? senderName.normalize('NFKC').trim() : '';
  if(display)return display.split(/[^\p{L}\p{N}]+/u).includes(closing[1]) ? closing : null;
  // An address alone does not identify the author of a loose closing line.
  return verifiedCard && conventionalSignatureName(closing[1]) ? closing : null;
}
function incomingCompanySignoff(body,senderName){
  const closing=/\n[ \t]*([가-힣A-Za-z0-9&.()-]{2,36})[ \t]+([가-힣]{2,5})[ \t]+(?:드림|올림|배상)[.!。]?[ \t]*$/u.exec(body);
  if (typeof senderName!=='string' || !closing || offeredClosing(closing[2])) return null;
  const [,company,name]=closing;
  const display=senderName.normalize('NFKC').trim();
  if (display===company+' '+name) return closing;
  if (!companyLabel.test(company) || commercialLine.test(company)) return null;
  const identity=display.split(/[^\p{L}\p{N}]+/u);
  return identity.includes(name) || display===company && conventionalSignatureName(name) ? closing : null;
}
function conventionalSignatureName(name){
  return /^(?:[김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구라민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제탁국어은편용]|남궁|황보|제갈|선우|독고|사공|서문|동방|어금|망절)[가-힣]{1,2}$/u.test(name);
}
function generalReceiptName(name){
  const conventional=name.length>=3 && conventionalSignatureName(name);
  const deliverable=/(?:파일|서류|자료|제품|상품|결과물|납품물|완성품|한정판|송장|영수증|청구액|원본|시안|서식|샘플|청구서|계약서|제안서|견적서|명세서|가격|단가|차액|할인|비용|제작비|납기|일정|수정본|완성본|최종[안본]|(?:으)?로|까지)$/u.test(name);
  return conventional && !deliverable;
}
function signaturePhone(line){
  const phone=line.replace(/^(?:전화|휴대폰|휴대전화|연락처|팩스|tel|phone|mobile|fax)\s*[:：.]?\s*/iu,'');
  if(!/^\+?[\d(][\d\s().-]*$/u.test(phone))return false;
  const digits=phone.replace(/[\s().-]/gu,'');
  if(/^\+\d{8,15}$/u.test(digits))return true;
  if(/^0(?:2\d{7,8}|(?:1[016789]|[3-6][1-5]|70|80)\d{7,8}|50\d{8,9})$/u.test(digits))return true;
  return /^(?:15|16|18)\d{2}[-. ]\d{4}$|^\(?[2-9]\d{2}\)?[- .]\d{3}[- .]\d{4}$/u.test(phone);
}
function signatureEmail(line){
  return /^(?:(?:이메일|메일|e-?mail)\s*[:：]?\s*)?[\w.!#$%&'*+/=?^_{|}~-]+@[\w.-]+\.[a-z]{2,}$/iu.test(line);
}
function signatureHomepage(line){
  const home=/^(?:홈페이지|웹사이트|website)\s*[:：]?\s*(https?:\/\/\S+)$/iu.exec(line);
  if(!home)return false;
  try{
    const link=new URL(home[1]);
    if(link.username || link.password || link.search || link.hash ||
       /(?:^|\.)(?:drive\.google\.com|docs\.google\.com|sharepoint\.com|dropbox\.com|1drv\.ms|onedrive\.live\.com)$/iu.test(link.hostname))return false;
    if(link.pathname==='/')return true;
    const segment=/^\/([a-z]{2,3}(?:-[a-z0-9]{2,8})*)\/?$/iu.exec(link.pathname);
    return Boolean(segment && Intl.DateTimeFormat.supportedLocalesOf([segment[1]]).length);
  }catch{return false;}
}
function signatureCompany(line,senderName){
  if(commercialLine.test(line) || timeWord.test(line) && workWord.test(line))return false;
  if(companyLabel.test(line))return true;
  const fields=line.split(/\s*(?:[|｜·ㆍ/]|[–—]|\s-\s)\s*/u);
  if(fields.length!==2)return false;
  const role=/^(?:대표(?:이사)?|공동대표|이사|팀장|실장|본부장|부장|과장|차장|대리|주임|사원|담당자?|매니저|디자이너|프로듀서|감독|작가|CEO|CTO|CFO|COO|Founder|Director|Manager|Designer)$/iu;
  const company=role.test(fields[0]) ? fields[1] : role.test(fields[1]) ? fields[0] : '';
  return Boolean(company) && (companyLabel.test(company) || /^[가-힣]{2,14}$/u.test(company) || /^[A-Z][A-Z0-9&.-]{1,29}$/u.test(company) ||
    typeof senderName==='string' && senderName.split(/[|｜·/()[\]]/u).some(part=>part.trim()===company));
}
function signatureOnly(lines,senderName){
  const tail=lines.map(line=>line.trim()).filter(Boolean);
  if(!tail.length)return true;
  const contact=tail.some(line=>signaturePhone(line)||signatureEmail(line));
  const company=tail.some(line=>signatureCompany(line,senderName));
  const verifiedCard=company && contact;
  let identity=false;
  for(const line of tail){
    if(personalSignoff('\n'+line,senderName,verifiedCard) ||
       /^[가-힣]{2,5}$/u.test(line) && personalSignoff('\n'+line+' 드림',senderName,verifiedCard)){
      identity=true;continue;
    }
    if(signaturePhone(line)||signatureEmail(line)||signatureCompany(line,senderName)||signatureHomepage(line)||
       /^(?:드림|올림|배상|감사합니다|고맙습니다)[.!。]?$/u.test(line))continue;
    return false;
  }
  return (identity || verifiedCard) && (!company || contact || Boolean(senderName) && tail.some(signatureHomepage));
}

// 「지난번처럼 해줘」는 최신 고객 견적 요청 뒤에 고객이 받았을 수 있는 답장이 하나도 없을 때만 연다(11-23 Fable 설계 검토).
// 접수 인사도 예외로 두지 않는다. 문장 판별로 여는 예외는 검수할 때마다 새 빈틈이 나왔다(0.5.8 검수 GPT-F).
const REPEAT_REPLIED='이 문의에는 이미 답장을 보냈어요. 보낸 답장과 맞게 견적 작성에서 정해 주세요.';

// A newly observed footer never establishes that a quote is still unanswered. The operator can
// classify the actual sent message after reading it. Keep the exact footer for a keyed local digest.
function outgoingReceipt(text,senderName){
  const raw=latestBody(text,senderName,false,true).replace(/^(?:안녕하세요|안녕하십니까)[,.!。\s]+/u,'');
  if(THANKS.test(raw)||RECEIPT.test(raw))return {kind:'plain'};
  const lines=raw.split('\n');
  let offset=0;
  while(offset<lines.length){
    const part=lines[offset].trim();
    if(part && !THANKS.test(part) && !RECEIPT.test(part))break;
    offset++;
  }
  if(!offset || !raw.trim())return {kind:'sent'};
  if(offset===lines.length)return {kind:'plain'};
  const tail=lines.slice(offset).join('\n').trim();
  const divider=/^--[ \t]*(?:\n|$)/u.test(tail);
  const fields=(divider?tail.replace(/^--[ \t]*(?:\n|$)/u,''):tail).split('\n').map(line=>line.trim()).filter(Boolean);
  if(!fields.length)return {kind:'plain'};
  const named=fields.some(line=>signoffLine.test('\n'+line));
  const card=fields.some(line=>signaturePhone(line)||signatureEmail(line)||signatureHomepage(line));
  if(!divider && !named && !card)return {kind:'sent'};
  const clearReply=fields.some(line=>{
    if(THANKS.test(line)||RECEIPT.test(line)||signaturePhone(line)||signatureEmail(line)||signatureHomepage(line))return false;
    const part=line.replace(/^(?:대표(?:이사)?|감독|팀장|매니저|담당자?|작가|프로듀서|대표자|CEO|Director)\s*[|｜·/]\s*/iu,'').normalize('NFKC');
    const companyMarker=/^(?:(?:주식|유한(?:책임)?)회사|\((?:주|유)\))\s*\S/u.test(part);
    const concreteDate=/(?:\d{1,4}[-./]\d{1,2}|\d{1,2}\s*[월일시]|[월화수목금토일]요일(?:에|까지)?(?:\s|$)|\([월화수목금토일]\))/u.test(part);
    const action=/(?:촬영|공연|제작|작업|편집|미팅|방문|회의|배송|수정|전달|납품|녹음|예약)\s*(?:일정|기한|장소|취소|변경|연기|보류|확정|요청|완료|예정|마감)|(?:장소|일정|기한)\s*[:：]/u.test(part);
    const closing=signoffLine.exec('\n'+line);
    if(closing && offeredClosing(closing[1]))return true;
    if(/https?:\/\//iu.test(line))return true;
    const dateLine=/^(?:\d{4}[-./]?\d{2}[-./]?\d{2}|\d{1,2}[-./]\d{1,2}[-./]\d{4})(?:\s*\([월화수목금토일]\))?$/u.test(part);
    if(dateLine || action || concreteDate && workWord.test(part))return true;
    if(companyMarker)return false;
    return commercialLine.test(part) || /현금가|할인가|도매가|소매가|반값|(?:\d[\d,.]*)\s*(?:원|만원|달러)|가격을|부탁|입금/u.test(part) ||
      /(?:오늘|내일|모레|이번\s*주|다음\s*주|오전|오후|주말|[월화수목금토일]요일)(?:에|부터|까지)?(?:\s+|\d)/u.test(part) && workWord.test(part) || PROMISE.test(part);
  });
  return clearReply ? {kind:'sent'} : {kind:'verify',footer:tail};
}

const moneyAmount = /(?:[₩￦$€£]|\b(?:KRW|USD|EUR|GBP)\s*)\s*\d[\d,.]*|(?:\d[\d,.]*(?:\s*[백천만억]\s*\d*)*|[일이삼사오육칠팔구십백천만억]*[십백천만억])\s*(?:원(?!본)|달러|유로|엔|파운드|KRW\b|USD\b|EUR\b|GBP\b)/giu;
const taxAside = new RegExp('(?<=원|달러|유로|엔|파운드|KRW|USD|EUR|GBP|\\d)\\s*\\(\\s*(?:부가(?:가치)?세|세금|VAT)\\s*[:：]?\\s*(?:별도|포함|제외|'+moneyAmount.source+')\\s*\\)','giu');
const sentDocument = /(?:확정|최종)\s*(?:견적서|계약서|산출내역)(?:입니다|예요|를\s*보|를\s*전달)|(?:견적서?|산출내역|계약서|결과물|최종본|원본|파일)(?:[을를은는이가]\s*|\s+)(?:(?:첨부|발송|전달)(?:했|하였|합니다|드립니다|드렸|완료)|보냈|보냅|보내드렸|보내드립니다)/u;
const workDecision = /(?:촬영|작업|제작|편집|납품|예약|배송|주문|계약)(?:을|를|은|는|이|가)?\s*(?:취소|변경|보류|중단|장소\s+\S)|(?:납기|납품일|마감일|촬영일|일정)[^.!?\n]{0,45}(?:변경했|로\s*정했)/u;
const confirmedWork = /(?:(?:촬영|작업|제작|편집|납품|예약|배송|주문|계약)(?:을|를|은|는|이|가)?\s*|(?:납기|납품일|마감일|촬영일|일정)[^.!?\n]{0,45})확정(?:합니다|했|하였|됐|되었|되었습니다|입니다|이에요|해요|하되|$)/u;
const tentative = /미확정|(?<![가-힣])(?:미정|가정)(?=$|[\s.,]|(?:입니다|으로|이며|이라|이나|이므로|인\s))|확정(?:할|될|하기|되기|하기로|하기\s*전)|확정(?:된|한)?\s*(?:금액|가격|단가|일정)?(?:이|가|은|는)?\s*아(?:니|닙|닌|닐|님)|(?:확정|합의|결정|제안|취소|전달|보내)(?:하|되|되었|하지|되지|드리지|지)?\s*(?:않|못)|아직.{0,32}(?:아니|아닙|아닌|않|못)|not\s+(?:yet\s+)?(?:final|confirmed|agreed)/iu;
const customerBudget = /예산|희망(?:가|한\s*금액)|요청가|(?:고객(?:님)?(?:이|께서)?\s*)?(?:제시|말씀|요청)하신\s*(?:금액|가격|단가)|your budget/iu;
const actualOffer = /(?:당사|저희|이번)\s*(?:의\s*)?(?:확정\s*)?(?:견적|단가|금액|제안가)|(?:확정|제안|최종|공급)\s*(?:견적|금액|가격|단가|가액)|견적\s*(?:금액|합계)/u;

// Protect complete URLs before breaking the prose into clauses. Resolve labels for each address independently.
const referenceMedia = /(?:(?:행사장|촬영장|현장|스튜디오|행사|촬영)\s*)?(?:약도|오시는\s*길|위치\s*안내)|(?:촬영\s*장소|행사\s*현장|현장|제품)\s*(?:의\s*)?(?:사진|이미지|참고\s*영상)/u;
const referenceLabel = /(?:(?:행사장|촬영장|현장|스튜디오|행사|촬영)\s*)?(?:약도|오시는\s*길|위치\s*안내)|(?:촬영\s*장소|행사\s*현장|현장|제품)\s*(?:의\s*)?(?:사진|이미지|참고\s*영상)|참고용|참고\s*(?:자료|예시|링크)|포트폴리오|작업\s*사례|제작\s*예시|견적서?\s*(?:예시|샘플)|도움말|이용\s*방법|사용\s*(?:방법|가이드)|예전\s*예시|\b(?:help|guide|portfolio|example)\b/iu;
const deliveredQuoteLabel = /(?:보내드린|전달드린|발송한|공유한|보낸|첨부한)\s*(?:이번\s*)?(?:견적|계약|산출내역)|(?:견적(?:서)?|계약서|산출내역)(?:의|을|를|은|는)?\s*(?:링크|주소|문서|파일|입니다|예요|아래에서\s*확인)|(?:확정|최종)\s*(?:견적|계약서)|(?:이번|고객(?:님)?의?)\s*(?:고객\s*)?견적(?:입니다|이에요|$)|\b(?:your|final|attached)\s+(?:quote|estimate|invoice)\b/iu;
const unclearLinkLabel = /(?:어느|어떤)\s*(?:쪽|것|링크|주소)|(?:둘|두\s*링크)\s*중|(?:견적서?|계약서)인지/u;
const pointsBack = /^(?:이쪽|위쪽|앞쪽|여기(?:도|는)|먼저\s|(?:앞|첫|두)\s*번째(?:는|가)|(?:이|위|앞|방금|해당)\s*(?:주소|링크|자료|문서|파일)(?:[은는이가를을]|입니다|예요)|(?:은|는|이|가)\s)/u;
const quoteRoute = /^(?:quotes?|quotations?|estimates?|invoices?|견적서?|계약서)(?:\.(?:pdf|xlsx?|docx?))?$/iu;
const referenceRoute = /^(?:help|guides?|manuals?|docs|faq|support|tutorials?|samples?|examples?|portfolio|도움말|가이드|사용법|예시|참고자료)(?:[.-].*)?$/iu;
const linkMarker = '\uFFFC';

function captionParts(text) {
  return text.normalize('NFKC').split(/[.!?。;|,·]+/u)
    .map(part => part.replace(/^[\s()[\]<>,:·-]+|[\s()[\]<>,:·-]+$/gu, '')).filter(Boolean);
}

function parseLinkLine(raw) {
  const urls = [];
  if (signatureHomepage(raw.trim())) return {text:raw,urls};
  const text = normalizeLinkDisplay(raw).replace(/<(https?:\/\/[^\s<>]+)>|(https?:\/\/[^\s<>"']+)/giu,
    (match, explicit, bare, at, line) => {
      let address = explicit || bare;
      if (line[at-1] === '[' && address.endsWith(']')) address = address.slice(0,-1);
      urls.push(address);
      return linkMarker;
    });
  return {text,urls};
}

function captionsForLink(lines, lineNumber, index, parts) {
  const labels = [];
  const count = parts.length-1;
  const left = captionParts(parts[index]);
  const right = captionParts(parts[index+1]);
  // Between two URLs, "이쪽은…" refers to the preceding one. A new label before the next URL belongs to that next link.
  if (left.length && (index===0 || left.length>1 || !pointsBack.test(left.at(-1)))) labels.push(left.at(-1));
  if (right.length && (pointsBack.test(right[0]) || index===count-1 &&
      (!/^[\s()[\]<>]*[.!?。;,·|]/u.test(parts[index+1]) || /^\s*,\s*(?:참고용|예전\s*예시|사용\s*예시)/u.test(parts[index+1])))) labels.push(right[0]);
  if (labels.length || count!==1) return labels;
  const preceding = lines[lineNumber-1], following = lines[lineNumber+1];
  const previous = preceding && !preceding.urls.length && captionParts(preceding.text).at(-1);
  const next = following && !following.urls.length && captionParts(following.text)[0];
  if (previous && !(lines[lineNumber-2]?.urls.length && pointsBack.test(previous))) labels.push(previous);
  if (next && (pointsBack.test(next) || !lines[lineNumber+2]?.urls.length && !labels.some(label=>deliveredQuoteLabel.test(label)||referenceLabel.test(label)))) labels.push(next);
  return labels;
}

function quoteLinkKind(address, labels) {
  let link, segments;
  try {
    link = new URL(address);
    segments = link.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part));
  } catch { return 'verify'; }
  if (link.username || link.password) return 'verify';
  // The most specific route wins: /support/quotes/Q-504 is a quote, /quotes/help is a guide.
  const quoteIndex = segments.findLastIndex(part => quoteRoute.test(part));
  const guideIndex = segments.findLastIndex(part => referenceRoute.test(part));
  const guide = guideIndex>quoteIndex;
  const current = labels.filter(label => !tentative.test(label) && !PROMISE.test(label));
  const delivered = current.some(label => deliveredQuoteLabel.test(label));
  // A promise about a future estimate can follow the label of a reference already shared.
  const reference = labels.some(label => !tentative.test(label) && referenceLabel.test(label));
  if (current.some(label => unclearLinkLabel.test(label)) || delivered && (reference || guide)) return 'verify';
  if (reference || guide) return 'none';
  if (delivered) return 'sent';
  const last = segments.at(-1) || '', parent = segments.at(-2) || '';
  if (quoteRoute.test(last) || quoteRoute.test(parent) && /^(?=[\p{L}\d_.-]*\d)[\p{L}\d_.-]+$/u.test(last)) return 'sent';
  const {hostname, pathname} = link;
  const sharedDocument = hostname === 'drive.google.com' && /^\/file\/d\/[^/]+/u.test(pathname) ||
    hostname === 'docs.google.com' && /^\/(?:document|spreadsheets|presentation)\/d\/[^/]+/u.test(pathname) ||
    hostname === '1drv.ms' && segments.length>0 || hostname.endsWith('.sharepoint.com') && /^\/:/u.test(pathname) ||
    /^(?:www\.)?dropbox\.com$/u.test(hostname) && /^\/s(?:cl)?\//u.test(pathname);
  // A shared file presented as a homepage is a delivered document, not an ordinary contact link.
  // Its contents do not establish that the operator sent a price.
  if (sharedDocument && labels.some(label => /홈페이지|website|homepage/iu.test(label))) return 'terms';
  return 'verify';
}

function outgoingLinkEvidence(body) {
  const lines = body.replaceAll(linkMarker,' ').split('\n').map(parseLinkLine);
  let decision = 'none';
  for (const [lineNumber,line] of lines.entries()) {
    const parts = line.text.split(linkMarker);
    for (const [index,address] of line.urls.entries()) {
      const kind = quoteLinkKind(address,captionsForLink(lines,lineNumber,index,parts));
      if (kind==='sent') return {decision:'sent'};
      if (kind==='terms') decision='terms';
      else if (kind==='verify' && decision==='none') decision='verify';
    }
  }
  return {decision,prose:lines.map(line=>line.text.replaceAll(linkMarker,' ')).join('\n')};
}

const deliveryDate = /(?:\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?|[월화수목금토일]요일|오늘|내일|모레|(?:이번|다음)\s*주)/u;
const committedDelivery = /(?:까지|에)\s*(?:최종(?:본| 결과물)(?:을|를)?\s*)?(?:납품|배송|출고)(?:하겠습니다|합니다|해\s*드리겠습니다|할게요)|(?:확정|최종)\s*(?:납기(?:일)?|납품일|배송일)(?:은|는|이|가)?\s*.+(?:입니다|예요|이에요|로\s*정했)/u;
const previousTerms = /(?:지난(?:번|해|달|주)?|이전|예전|종전|과거|당시)(?:\s*(?:의|에|의\s*)?\s*(?:프로젝트|작업|건|주문|계약|견적|금액|가격|단가|납기|납품일|제안))/u;
const currentTerms = /이번|현재|지금|오늘|새\s*견적/u;
const offerAtAmount = /^(?:으로|로|에)\s*(?:(?:제작|진행|제공)(?:하겠습니다|합니다|해\s*드리겠습니다|해\s*드립니다)|확정(?:합니다|했습니다))/u;
const futureDecision = /(?:확인|검토|협의|조율)(?:한)?\s*(?:후|뒤|다음에)\s*(?:일정을?\s*)?(?:확정|결정|조율)(?:하겠|할게|할\s*예정)/u;
function historicalOnly(clause) {
  const previous=clause.search(previousTerms);
  if(previous<0)return false;
  const terms=clause.slice(previous);
  const appliedAgain=/(?:과|와)\s*(?:똑?같|동일|마찬가지)|(?:처럼|때처럼|때와\s*같이|그대로|동일하게|기준으로)/u;
  return !currentTerms.test(terms) && !appliedAgain.test(terms);
}

function outgoingQuoteDecision(body) {
  // The plain-text view labels withdrawn text. An unresolved withdrawal always requires reading this reply.
  let depth=0,withdrawn=false;
  const current=[];
  for(const part of body.split(/(〔\/?취소선〕)/u)){
    if(part==='〔취소선〕'){depth++;withdrawn=true;}
    else if(part==='〔/취소선〕'){depth=Math.max(0,depth-1);withdrawn=true;}
    else if(!depth)current.push(part);
  }
  const links = outgoingLinkEvidence(current.join(' '));
  let decision = links.decision==='none' && withdrawn ? 'verify' : links.decision;
  if (decision === 'sent') return 'quote';
  const clauses = links.prose.normalize('NFKC')
    .split(/(?<=[?？])|[\n。!！;]+|(?<!\d)\.(?=\s|$)|[,，](?=\s)|(?<=지만|으나|이며|이었고|이고|이고요|했으며|됐으며|였으며|했고|됐고|였고|아니라|아니고)\s+|(?<=인데|이나|는데|하되|이라|라서|어서)\s+(?=(?:[가-힣]+\s+){0,3}[가-힣]+[은는이가만]\s)/u);
  for (const clause of clauses) {
    const text = clause.trim();
    if (!text || signaturePhone(text) || signatureEmail(text) || signatureHomepage(text)) continue;
    // A range, a subtotal and its tax, or a unit price and total share the clause's subject and predicate.
    if (historicalOnly(text) || tentative.test(text) || /[?？]$/u.test(text)) continue;
    const pricing=text.replace(taxAside,'');
    const budget=customerBudget.exec(pricing);
    const amounts=Array.from(pricing.matchAll(moneyAmount));
    const last=amounts.at(-1);
    if (last && /^(?:이|가|은|는)?\s*아(?:니|닌|닙|닐|님)/u.test(pricing.slice(last.index+last[0].length).trim())) continue;
    const priceSubject = /(?:총액|합계|견적(?:가|금액)?|제작비|공급가(?:액)?|단가|가격|금액|부가세|총)\s*[:：은는이가를]?\s*$/u;
    for (const [i, match] of amounts.entries()) {
      const left = pricing.slice(i ? amounts[i-1].index + amounts[i-1][0].length : 0, match.index);
      const right = pricing.slice(match.index + match[0].length, amounts[i+1]?.index ?? pricing.length);
      const offered = offerAtAmount.test(right.trim());
      const budgetApplied = /(?:예산|희망가|요청가)[^.!?\n]{0,30}(?:맞춘|맞춰|맞추어|맞게|반영한|고려한|기준으로)\s*/u.test(left);
      if (budget && !offered && !(budgetApplied && priceSubject.test(left))) {
        const ourOffer=match.index<budget.index ? left : pricing.slice(budget.index+budget[0].length,match.index);
        if (!actualOffer.test(ourOffer)) continue;
      }
      if (offered || actualOffer.test(left) || priceSubject.test(left) ||
          /^(?:입니다|이에요|예요|으로\s*(?:확정|진행)|에\s*(?:진행|제공)|(?:으로|로)?\s*(?:제안|드림|드립니다|제공))/u.test(right.trim())) return 'quote';
      if (decision !== 'terms') decision='verify';
    }
    const considering = /(?:가능\s*(?:여부|한지)|취소|변경|일정|조건)[^.!?\n]{0,55}(?:검토|협의|조율|논의)\s*(?:중|예정|하겠|할\s*예정)/u;
    const futureChoice = /(?:확정|결정|조율)(?:드리|하|해\s*드리)?(?:겠|할게|할\s*예정|할\s*계획|할\s*것)/u;
    if (futureDecision.test(text) || considering.test(text) || futureChoice.test(text)) continue;
    const dateSubject = /(?:납품(?:일|일자|일정)|납기(?:일)?|배송일|(?:최종본|결과물|완성본)\s*(?:전달|인도|발송|제출|납품)(?:일|일자|일정))\s*(?:은|는|이|가|[:：])?\s*/u;
    const namedDate = dateSubject.test(text) && deliveryDate.test(text) && /(?:입니다|이에요|예요|확정|합의|정했|예정입니다)/u.test(text);
    const changedDate = /(?:납품\s*일정|납기|납품일|배송일)[^.!?\n]{0,55}(?:연기|변경|조정|앞당)(?:합니다|했습니다|겼습니다|하겠습니다)/u;
    const policy = /(?:취소|변경|환불|위약|예약|결제|착수)\s*(?:수수료|비용|위약금|기한|마감|조건|금)[^.!?\n]{0,55}(?:\d+\s*(?:%|퍼센트|영업일|일|시간)|무료|불가|가능|없(?:습니다|어요|음$))|(?:취소|환불|변경)(?:은|는|이|가)?\s*(?:불가|불가능|가능)(?:합니다|입니다|해요|이에요|$)/u;
    const conditionWindow = /(?:일정\s*변경|취소|환불|변경)[^.!?\n]{0,65}(?:\d+\s*(?:영업일|일|시간)\s*(?:전|후)|전날|당일)[^.!?\n]{0,28}(?:가능|불가|까지|어렵)/u;
    if (namedDate || deliveryDate.test(text) && (committedDelivery.test(text) || changedDate.test(text)) || policy.test(text) || conditionWindow.test(text)) decision='terms';
    const closing=signoffLine.exec('\n'+text);
    if (closing && offeredClosing(closing[1]) ||
        /(?:반값|무료|무상|할인(?:가)?|현금가)(?:으로|로|에|를|을|은|는)?\s*(?:진행|확정|제공|적용|드림|드립니다|입니다)/u.test(text)) return 'quote';
    if (!referenceLabel.test(text) && sentDocument.test(text)) {
      if (/(?:견적서?|산출내역|청구서)/u.test(text)) return 'quote';
      decision='terms';
    }
    if (!referenceMedia.test(text) && (workDecision.test(text) || confirmedWork.test(text))) decision='terms';
    if (decision!=='terms' && !referenceLabel.test(text) && /(?:견적서|납기|납품일|계약서|단가|할인)/u.test(text) && !PROMISE.test(text) && !customerBudget.test(text) &&
        !/(?:받았습니다|확인했습니다|희망|검토|문의|참고용)/u.test(text)) decision='verify';
  }
  return decision;
}

function compactMessage(message, digest) {
  const body=latestBody(message.text,message.senderName,!message.outgoing&&!message.draft), subject=textValue(message.subject,240);
  const envelope=message.outgoing ? outgoingReceipt(message.text,message.senderName) : null;
  const current=message.outgoing ? latestBody(message.text,message.senderName,false,true) : body;
  const meaningful=requestText(body);
  const complete = !message.partialBody && !message.unreadable && !message.uncertain &&
    typeof message.text === 'string' && message.text.length < 16000 &&
    textValue(message.subject,241).length <= 240;
  const reading = {source:body ? message.bodySource || 'body' : 'subject',complete,
    reason:message.readingReason || message.uncertain || (complete ? '' : '본문을 끝까지 확인하기 어려워요.'),
    stamp:digest ? digest(current) : ''};
  const quoteRequest=complete && !message.outgoing && !message.draft ? readQuoteRequest(body, subject, message.senderName) : null;
  const said=message.outgoing || message.draft ? [] : heardIn(subject, meaningful, quoteRequest, complete && !message.hasAttachments);
  const hasTerms=Boolean(quoteRequest && (quoteRequest.quantity || quoteRequest.revisions!==null || quoteRequest.deadline)) ||
    hasOrderQuantity(meaningful) || /수정\s*\d+\s*회|희망\s*납품|납품일|납기일|납품\s*일정/u.test(meaningful);
  const politeBody=body.replace(/^(?:안녕하세요|안녕하십니까)[,.!。\s]+/u,'');
  let receiptBody=politeBody;
  if(message.outgoing || message.senderName){
    // Only omit a final, standalone personal sign-off when recognizing a receipt.
    // The original text still supplies the evidence, terms, and promise signals.
    const closing=personalSignoff(politeBody,message.senderName) || (!message.outgoing && incomingCompanySignoff(politeBody,message.senderName));
    if(closing)receiptBody=politeBody.slice(0,closing.index).trimEnd();
  }
  const receiptLines=receiptBody.split('\n').map(line=>line.trim()).filter(Boolean);
  const courtesies=receiptBody.split(/[.!?。！？\n]+/u).map(line=>line.trim()).filter(Boolean);
  const goodwill=/^(?:(?:오늘도|남은\s*(?:하루|시간))\s*)?(?:좋은|즐거운|편안한|행복한)\s*(?:하루|저녁|주말|연휴)(?:를|을)?\s*(?:보내세요|되세요|보내시기\s*바랍니다)$/u;
  const onlyCourtesy=courtesies.length>0 && courtesies.every(line=>THANKS.test(line)||RECEIPT.test(line)||goodwill.test(line));
  const acknowledgement=onlyCourtesy||THANKS.test(receiptBody)||RECEIPT.test(receiptBody)||
    receiptLines.length>0 && receiptLines.every(line=>THANKS.test(line)||RECEIPT.test(line));
  let looseName='';
  if(complete && message.outgoing && !message.senderName && !acknowledgement){
    const lines=politeBody.split('\n').map(line=>line.trim()).filter(Boolean);
    const at=lines.findIndex(line=>signoffLine.test('\n'+line));
    if(at>=1){
      const name=signoffLine.exec('\n'+lines[at])[1];
      const signatureField=line=>signaturePhone(line)||signatureEmail(line)||signatureCompany(line,'')||signatureHomepage(line);
      const rest=lines.slice(at+1);
      let prefix=at;
      while(prefix>0 && signatureField(lines[prefix-1]))prefix--;
      const opening=lines.slice(0,prefix).join('\n');
      if(!offeredClosing(name) && rest.every(signatureField) && (THANKS.test(opening)||RECEIPT.test(opening)))looseName=name;
    }
  }
  const quoteDecision=complete && envelope && envelope.kind!=='plain' ? outgoingQuoteDecision(current) : 'none';
  const statedQuoteTerms=quoteDecision==='quote' || quoteDecision==='terms';
  const termReview=quoteDecision==='verify';
  const checkReceipt=Boolean(complete && !statedQuoteTerms && (envelope?.kind==='verify' || termReview));
  const incompleteBody=Boolean(message.partialBody || message.unreadable || typeof message.text!=='string' || message.text.length>=16000);
  return {subject, originalRef:message.originalRef || null, originalUrl:message.originalUrl || '', text:evidenceOf(current,subject), signals:{complete,incompleteBody,reading,hasTerms,quoteRequest,said,
    receiptKind:complete ? envelope?.kind : null,
    statedQuoteTerms, sentPriceOrQuote:quoteDecision==='quote', termReview,
    thanks:complete&&(message.outgoing ? envelope?.kind==='plain' : acknowledgement),checkReceipt,
    generalReceipt:Boolean(complete && message.outgoing && (acknowledgement || looseName && generalReceiptName(looseName))),
    supporting:complete&&SUPPORTING.test(politeBody),
    referenceOnly:complete&&/^참고용(?:으로(?:만)?)?\s*(?:자료|파일)/u.test(politeBody), asks:ASK.test(meaningful), quote:QUOTE.test(meaningful),
    work:!message.outgoing&&!message.draft&&workRequest('',meaningful), workTitled:!message.outgoing&&!message.draft&&workRequest(subject,meaningful),
    askedWork:Boolean(message.outgoing)&&!message.draft&&workRequest('',meaningful),
    promise:PROMISE.test(meaningful), empty:!body,
    referral:AUTO_REFERRAL.test(meaningful.trim()), orderChange:ORDER_CHANGE.test(meaningful)
  }};
}

// 편지 한 통에서 손님이 말한 조건. 끝까지 읽지 못했거나 파일이 붙은 편지에는 조건이 더 있을 수 있어 'rest'를 함께 남긴다.
// 'work'는 맡길 일을 적었다는 표시로, 우리 물음에 답한 편지인지 아는 hear에서만 쓴다.
function heardIn(subject, text, facts, whole) {
  return [...saidConditions(subject+'\n'+text, facts), ...(namesWork(text) ? ['work'] : []), ...(whole ? [] : ['rest'])];
}
// 예전에 읽어 둔 대화에는 모아 둔 조건이 없다. 그때는 화면에 함께 보이는 발췌와 읽은 값으로 본다.
const saidIn = thread => thread.said || heardIn(thread.subject, thread.evidence || '', thread.quoteRequest, thread.reading?.complete !== false);

// 손님에게 물을 조건. 결과물 이름만 적은 손님도 있어 「무엇을」 대신 자세한 내용을 묻는다.
const WANTED = [['scope','자세한 작업 내용'],['quantity','수량'],['deadline','희망 납품일'],['revisions','원하시는 수정 횟수']];
// 아직 말하지 않은 조건만 묻는다. 파일이 붙었거나 덜 읽은 편지가 있으면 빠졌다고 단정하지 않는다.
const askedOf = said => said.includes('rest') ? [] : WANTED.filter(([key]) => !said.includes(key));
function draftFor(kind, said) {
  if (kind !== 'quote') return '안녕하세요. 보내주신 요청을 확인했습니다. 요청하신 내용을 살펴보고 회신드리겠습니다.';
  const [first,...rest] = askedOf(said).map(([,name]) => name);
  // 이름 셋은 받침으로 끝나고 마지막 수정 횟수만 모음으로 끝난다.
  const opening = first ? first+(rest.length ? '과 '+rest.join(', ') : '')+(said.includes('revisions') ? '을' : '를')+' 알려주시면' : '보내주신 내용을 확인하고';
  return '안녕하세요. 견적을 준비하고 있습니다. '+opening+' 금액과 함께 회신드리겠습니다.';
}

// messages are ordered by the provider timestamp, not the untrusted Date header.
function inspectThread(messages, digest, compareTied, continuation = {}) {
  const ordered = [...messages].sort((a, b) => a.at - b.at || compareTied?.(a,b) || String(a.id).localeCompare(String(b.id)));
  let {active = null, customer = null, hasQuote = false, draftAt = null,
    customerAddresses = [], customerOrigin = null, passive = null, directionReview = '',
    lastSubject = '', answeredRequestId = null, sentPriceOrQuote = false, replied = false, repliedAt = 0, said = [], weAsked = false} = continuation;
  // 손님이 말한 조건을 여러 통에 걸쳐 모으고, 한 번 들은 조건은 버리지 않는다. 같은 대화에서 다른 일을 맡기는 말은 이 일에 덧붙이는 말과 꼴이 같아
  // 가리기 어렵고(「명함도 같이 해 주세요」), 이미 적어 준 것을 되묻는 쪽이 새 일의 조건을 덜 묻는 쪽보다 나쁘다.
  function hear(m, facts, part) {
    const now=facts.said || heardIn(part.subject, part.evidence, facts.quoteRequest, facts.complete && !m.hasAttachments);
    // 우리가 답장한 뒤에 맡길 일을 적은 편지라면, 작업 내용을 같은 말로 또 묻지 않는다.
    const answered=replied && now.includes('work');
    said=[...new Set([...said, ...now.filter(key => key !== 'work'), ...(answered ? ['scope'] : [])])];
  }
  function recordSentConditions(messageId, facts) {
    if (answeredRequestId !== messageId) sentPriceOrQuote=false;
    answeredRequestId=messageId;
    sentPriceOrQuote ||= facts.sentPriceOrQuote===true;
  }
  // 최신 고객 견적 요청 뒤에 고객이 받았을 수 있는 답장이 있으면 「지난번처럼 해줘」를 닫는다(11-23 Fable 설계 검토).
  // 받는 사람 필터 · 휴지통 · 방향 불확실 · 끝까지 못 읽음 · 첨부 분기보다 앞에서 세우고, 새 견적 요청 한 곳에서만 푼다.
  // 같은 시각에 고객에게 보냈을 수 있는 편지(휴지통 · 스팸 · 방향 불확실 포함)와 받은 편지가 함께 있으면 둘의 순서를 믿지 않는다.
  // 그 시각의 고객 편지는 잠금을 풀지 못한다(0.5.8 검수 카본 G1 · G2 — Gmail은 같은 밀리초 안의 순서를 보장하지 않는다).
  const moments = new Map();
  for (const m of ordered) {
    if (m.draft) continue;
    const moment = moments.get(m.at) || { sent: false, received: false };
    if (m.outgoing || m.directionUncertain || m.possibleSelf) moment.sent = true;
    if (!m.outgoing) moment.received = true;
    moments.set(m.at, moment);
  }
  const mixedMoment = at => Boolean(moments.get(at)?.sent && moments.get(at)?.received);
  for (const m of ordered) {
    const subject = textValue(m.subject, 240) || '(제목 없음)';
    const facts = m.signals || compactMessage(m,digest).signals;
    const plainSubject = subject.normalize('NFKC').trim()
      .replace(/^(?:(?:re|fw|fwd|답장|회신|전달|aw|wg|sv|tr)\s*(?:\[\d+\]|\(\d+\))?\s*:\s*|\[(?:외부(?:\s*메일)?|external)(?:\s+email)?\]\s*)+/i,'').trim();
    const comparison = plainSubject.replace(/\s+/g,' ').toLowerCase();
    // 휴지통 · 다른 수신자 · 방향 불확실 · 끝까지 못 읽음 · 첨부와 상관없이 고객이 받았을 수 있는 편지는 모두 잠근다.
    // 보낸 편지함 밖으로 옮긴 내 주소의 편지(possibleSelf)도 보낸 답장일 수 있다(0.5.8 검수).
    if ((m.outgoing || m.directionUncertain || m.possibleSelf) && !m.draft) replied = true;
    if((m.outgoing||m.draft) && customer && Array.isArray(m.recipients) &&
        !m.recipients.some(address=>customerAddresses.includes(address)))continue;
    if (m.draft) { if(!m.excluded)draftAt = m.at; continue; }
    // 손님이 받았을 수 있는 우리 편지의 마지막 때. 이보다 나중에 온 손님 글은 아직 답하지 않은 것이다(estimate-outbox.cjs)
    if ((m.outgoing || m.directionUncertain || m.possibleSelf) && !m.excluded) repliedAt = m.at;
    const excerpt = m.signals ? m.text : evidenceOf(latestBody(m.text,m.senderName,!m.outgoing&&!m.draft),subject);
    const part = { subject, originalRef:m.originalRef || null, originalUrl:m.originalUrl || '', reading:facts.reading, quoteRequest: facts.quoteRequest || null, request:excerpt, evidence:excerpt,
      evidenceId: String(m.id), lastAt: m.at, due: '', kind: 'general' };
    if (m.excluded) {
      passive ||= { ...part, status: 'excluded', reason: '스팸 또는 휴지통에 있는 편지예요.' };
      continue;
    }
    if (m.directionUncertain) {
      customerOrigin=null;
      hasQuote ||= QUOTE.test(subject) || facts.quote;
      directionReview=m.uncertain || '이 메일의 발신자를 확인해 주세요.';
      customer={...part,kind:hasQuote?'quote':'general',quoteRequest:null};
      customerAddresses=m.customerAddresses||[];
      lastSubject=comparison;
      active={...customer,status:'review',reason:directionReview};
      continue;
    }
    // A later outgoing promise cannot finish a partial read of an earlier sent reply.
    // Keep that exact original in view until the provider supplies its full body or a new customer request arrives.
    if(m.outgoing && active?.incompleteSent && !directionReview){
      if(!m.uncertain && facts.complete && (m.hasAttachments || facts.statedQuoteTerms)) recordSentConditions(customer?.evidenceId ?? null,facts);
      active={...active,lastAt:m.at,activityId:String(m.id)};
      continue;
    }
    if(m.outgoing && customer && facts.incompleteBody && !directionReview){
      const kind=hasQuote || QUOTE.test(subject) || facts.quote ? 'quote' : 'general';
      active={...part,kind,status:'review',incompleteSent:true,quoteRequest:null,reason:'보낸 답장을 끝까지 읽지 못했어요. 원문에서 회신 내용을 확인해 주세요.'};
      continue;
    }
    const genericSubject = /^(?:(?:견적\s*)?(?:문의|요청)|inquiry|참고\s*(?:자료|파일)|(?:자료|파일)\s*첨부|첨부\s*(?:자료|파일))$/iu.test(comparison);
    const changedSubject = Boolean(!m.outgoing && lastSubject && comparison !== lastSubject &&
      (ASK.test(plainSubject.replace(/문\s*의|inquiry/gi,'')) || hasQuote && !genericSubject));
    const supportingOnly=!m.uncertain&&!m.outgoing&&facts.supporting&&!facts.asks&&!changedSubject;
    if(active && supportingOnly && (!m.hasAttachments || facts.referenceOnly))continue;
    // 견적 낱말 없이 일을 맡기거나 값을 묻는 받은 편지. 여러 사람에게 보낸 편지는 영업 안내일 수 있어 보지 않는다.
    // 제목은 대화를 여는 편지에서만 본다. 우리가 「현수막 제작 문의」로 먼저 보낸 대화에 업체가 단 답장은 사이에 다른 제목이 끼어도
    // 일을 맡기는 편지가 아니다. 그 뒤의 편지는 본문으로 보되, 제목에 「배송 지연」 같은 주문 뒤 문의나 영업 표시가 있으면 뺀다.
    // 우리가 일을 맡기려고 먼저 연 대화(「현수막 2개 제작 가능할까요?」)에 온 편지는 업체의 답이라 맡기는 편지로 보지 않는다.
    // 우리 편지는 본문으로만 가른다. 제목은 손님 문의 제목(「현수막 제작 문의」)을 그대로 쓰는 일이 많다.
    // 예전에 읽어 둔 편지에는 이 표시가 없어 함께 둔 발췌로 다시 본다.
    const work = !m.outgoing && !m.bulk && !weAsked && (!lastSubject
      ? facts.workTitled ?? workRequest(subject, part.evidence)
      : (facts.work ?? workRequest('', part.evidence)) && !workBlocked(subject));
    // A real incoming file may change what the customer wants, even when a mailing system sent it.
    if ((active || (QUOTE.test(subject) || facts.quote || work) && (facts.thanks || facts.empty)) && !m.outgoing && !m.uncertain && m.hasAttachments) {
      hasQuote ||= QUOTE.test(subject) || facts.quote || work;
      part.kind = hasQuote ? 'quote' : 'general';
      const terms=facts.quoteRequest;
      part.quoteRequest = facts.complete && terms && (terms.deadline || Number.isInteger(terms.revisions))
        ? {...terms,scope:'',quantity:null,unit:'',review:true} : null;
      customer = part;
      hear(m, facts, part);
      customerOrigin=null;
      customerAddresses=m.customerAddresses||[];
      directionReview = '';
      lastSubject = comparison;
      active = { ...part, status:'review', reason:ATTACHED };
      continue;
    }
    const automaticNotice = facts.complete && !facts.hasTerms && !facts.quote && !facts.orderChange && (!facts.asks || facts.referral) &&
      (m.automatic || AUTOMATIC.test(subject.trim()) || m.generated && !facts.asks && !ASK.test(subject) && !QUOTE.test(subject));
    if (automaticNotice) {
      passive = { ...part, status: 'excluded', reason: '자동으로 보낸 안내예요.' };
      continue;
    }
    const subjectRequest = changedSubject || (!active && ASK.test(plainSubject));
    const sameAnsweredRequest=customer && answeredRequestId===customer.evidenceId;
    if (!m.outgoing && !subjectRequest && facts.thanks) {
      if (active) active={...active,lastAt:m.at};
      passive ||= { ...part, status: 'done', reason: '확인 인사를 받았어요.' };
      continue;
    }
    if (!m.outgoing && m.bulk && facts.complete && !m.uncertain && !facts.orderChange && !facts.asks && !facts.quote && !facts.hasTerms && !ASK.test(subject)) {
      passive ||= { ...part, status: 'excluded', reason: '별도 요청이 없는 일괄 안내예요.' };
      continue;
    }
    if(m.outgoing && !m.hasAttachments && (facts.termReview || !facts.promise && !facts.hasTerms) && facts.checkReceipt && active?.kind==='quote' &&
       ['reply','review','promise','waiting'].includes(active.status) && customer?.reading?.complete && !directionReview && !m.uncertain){
      // A closing courtesy cannot reopen a completed quote. An outstanding promise keeps its own original.
      // 금액이나 조건을 이미 보낸 요청에는 원문 확인으로 풀 보류를 새로 만들지 않는다(0.5.7 r4 D1). 남은 약속은 그대로 둔다.
      if (sameAnsweredRequest && ['waiting','promise'].includes(active.status)) {
        const promised=active.status==='promise' || facts.promise;
        active={...active, ...part, kind:active.kind, quoteRequest:null, activityId:String(m.id), status:promised ? 'promise' : 'waiting',
          reason:promised ? (sentPriceOrQuote ? '이 견적은 이미 보냈어요. 후속 회신의 원문과 남은 약속을 확인해 주세요.' : '진행 조건을 이미 안내했어요. 후속 회신의 원문과 남은 약속을 확인해 주세요.')
            : sentPriceOrQuote ? '견적을 보낸 뒤 후속 회신이 있었어요. 해당 회신의 원문을 볼 수 있어요.'
            : '진행 조건을 안내한 뒤 후속 회신이 있었어요. 해당 회신의 원문을 볼 수 있어요.'};
        continue;
      }
      // Each open receipt needs its own original. A later courtesy reply cannot resolve an earlier promise or partial read.
      const history=active.receiptHistory || [];
      if(active.receiptReply){
        const {receiptReply,receiptHistory,...earlier}=active;
        history.push(earlier);
      }
      const pending=active.receiptReply || active;
      const prior=facts.termReview && facts.promise && ['reply','waiting'].includes(pending.status)
        ? {...pending,status:'promise',reason:'보낸 편지에 아직 챙길 약속이 있어요.'} : pending;
      active={...part,kind:'quote',status:'review',quoteRequest:null,receiptReply:prior,
        needsTermsReview:Boolean(facts.termReview),
        receiptHistory:history,activityId:String(m.id),
        reason:facts.termReview ? '보낸 메일에서 조건을 제안했는지 확인해 주세요. 원문을 확인할 때까지 금액을 보류해요.' :
          '보낸 메일의 끝말이 서명인지 확인해 주세요. 원문을 확인할 때까지 금액을 보류해요.'};
      continue;
    }
    if (m.outgoing && !m.hasAttachments && active && (active.kind==='quote' ? facts.receiptKind==='plain' : (facts.thanks || facts.generalReceipt)) &&
        ['reply','review','promise'].includes(active.status)) {
      const next=active.status==='review' ? active.reason.replace(/^확인 답장을 보냈어요\. /u,'') : active.status==='promise' ? '먼저 약속한 회신이 남아 있어요.'
        : active.kind==='quote' ? '견적 회신이 남아 있어요.' : '요청 내용에 대한 답변이 남아 있어요.';
      active={...active,lastAt:m.at,activityId:String(m.id),reason:'확인 답장을 보냈어요. '+next};
      continue;
    }
    if (m.outgoing && active?.receiptReply && !m.hasAttachments && !facts.statedQuoteTerms && !m.uncertain) {
      const prior = active.receiptReply;
      const next = facts.promise && ['reply','waiting'].includes(prior.status) ? {...prior,status:'promise',reason:'보낸 편지에 아직 챙길 약속이 있어요.'} : prior;
      active = {...active,receiptReply:next,lastAt:m.at,activityId:String(m.id)};
      continue;
    }
    const asks = facts.asks || subjectRequest;
    if((changedSubject || subjectRequest && facts.thanks) && !facts.asks){
      part.request = part.evidence = textValue(plainSubject+(!facts.empty?' — '+part.evidence:''),280);
    }
    if (QUOTE.test(subject) || facts.quote || work) hasQuote = true;
    part.kind = hasQuote ? 'quote' : 'general';
    if (!hasQuote) part.quoteRequest = null;
    if (!customer || !m.outgoing) lastSubject=comparison;
    if (m.outgoing && !customer && (facts.askedWork ?? workRequest('', part.evidence))) weAsked = true;
    if (!m.outgoing) {
      // Only a new customer request releases the existing duplicate guard.
      if (sameAnsweredRequest && (!asks || !facts.complete || m.uncertain || m.bulk || m.copied)) answeredRequestId=part.evidenceId;
      hear(m, facts, part);
      // 본문에 묻는 말과 견적 낱말이 함께 든, 끝까지 읽은 고객 편지만 「지난번처럼 해줘」 잠금을 푼다. 바뀐 제목만으로는
      // 풀지 않는다(답장에 「Re:」로 단 인사도 제목이 달라 보인다 — 0.5.8 검수 c 카본 F2 · GPT F2). 내 주소 편지는 풀지 못한다.
      if (facts.asks && facts.quote && facts.complete && !m.uncertain && !m.bulk && !m.copied && !m.possibleSelf && !mixedMoment(m.at)) replied=false;
      customer = part;
      customerAddresses=m.customerAddresses||[];
      directionReview = '';
      customerOrigin = part.kind==='quote' && asks && !m.uncertain && !m.bulk && !m.copied &&
        facts.reading?.complete && facts.reading.stamp && Number.isFinite(m.at)
        ? {id:part.evidenceId, messageKey:m.customerStableId===undefined ? part.evidenceId : m.customerStableId, at:m.at, stamp:facts.reading.stamp, subject, terms:part.quoteRequest} : null;
    }
    const current = m.outgoing && customer ? {...customer,lastAt:m.at,activityId:String(m.id)} : part;
    if (m.outgoing && hasQuote && !directionReview && !m.uncertain && (m.hasAttachments || facts.statedQuoteTerms)) {
      recordSentConditions(current.evidenceId,facts);
    }
    if (m.outgoing && directionReview) {
      active = { ...current, status:'review', reason:directionReview };
    } else if (m.uncertain) {
      active = { ...current, status: 'review', reason: textValue(m.uncertain,240) };
    } else if (m.outgoing && facts.promise) {
      active = { ...current, status: 'promise', reason: '보낸 편지에 아직 챙길 약속이 있어요.' };
    } else if (m.outgoing) {
      active = { ...current, status: 'waiting', reason: '내가 보낸 답장 뒤에 새 요청이 없어요.' };
    } else if (m.bulk || m.copied || !asks || (facts.empty&&!changedSubject&&!ASK.test(plainSubject))) {
      active = { ...part, status: 'review', reason: m.copied ? '참조로 받은 편지라 담당자를 확인해 주세요.'
        : m.bulk ? '여러 사람에게 보낸 편지라 내 답이 필요한지 확인해 주세요.' : UNASKED };
    } else {
      active = { ...part, status: 'reply', reason: '손님 요청 뒤에 보낸 답장이 없어요.' };
    }
  }
  // A later batch starts before the display-only draft and promise adjustments below.
  Object.assign(continuation,{active,customer,hasQuote,draftAt,customerAddresses,customerOrigin,
    passive,directionReview,lastSubject,answeredRequestId,sentPriceOrQuote,replied,repliedAt,said,weAsked});
  // 보낸 사람을 확인하지 못한 편지가 마지막이면, 손님이 그 안에 조건을 적었을 수 있다.
  if (directionReview) said=[...new Set([...said,'rest'])];
  if (!active && !passive) return null;
  const result = {...(active || passive)};
  if (draftAt !== null && draftAt >= result.lastAt && ['reply','review','promise'].includes(result.status)) {
    if(result.status==='review')result.reason+=' 작성 중인 메일도 있어요.';
    else {
      result.status = 'draft';
      result.reason = '작성 중인 메일이 있고 아직 보내지 않았어요.';
    }
  }
  const sentQuoteReply = answeredRequestId !== null && answeredRequestId === (customer || result).evidenceId;
  const followupPromise=sentQuoteReply && result.receiptReply?.status==='promise';
  return { ...result, ...(followupPromise ? {status:'promise',
    reason:sentPriceOrQuote ? '이 견적은 이미 보냈어요. 후속 회신의 원문과 남은 약속을 확인해 주세요.' : '진행 조건을 이미 안내했어요. 후속 회신의 원문과 남은 약속을 확인해 주세요.'} : {}),
    customerOrigin, sentQuoteReply, repliedAt, repliedSinceRequest:replied, ...(sentQuoteReply ? {sentReplyKind:sentPriceOrQuote ? 'quote' : 'terms'} : {}), said, replyDraft: draftFor(result.kind, said) };
}

const WORK = new Set(['reply','promise','draft']);
function choiceApplies(thread, choice = thread.manual) {
  return Boolean(choice && choice.for === thread.evidenceId && (choice.activity || '') === (thread.activityId || ''));
}
const ROLES = ['견적 담당', '디자인 담당', '고객지원 담당'];
function emptyState() { return { version: 1, boxes: [], threads: [], jobs: [], quotes: [], handoffs: [] }; }

function canRepeatSource(source, thread) {
  if (!source || !thread) return false;
  if (source.threadId !== thread.id) return true;
  return Boolean(source.boxId === thread.boxId && source.customerMessageKey && thread.customerMessageKey &&
    source.customerMessageKey !== thread.customerMessageKey && Number.isFinite(source.customerMessageAt) &&
    Number.isFinite(thread.customerMessageAt) && thread.customerMessageAt > source.customerMessageAt);
}

function handoffEvidenceMatches(handoff, thread) {
  if (!thread?.evidenceId || !handoff.evidenceId) return false;
  if (handoff.status === 'accepted' && (handoff.customerRequestId || thread.customerRequestId)) {
    return Boolean(handoff.boxId === thread.boxId && thread.customerRequestId &&
      (handoff.customerRequestId || handoff.evidenceId) === thread.customerRequestId);
  }
  return handoff.evidenceId === thread.evidenceId;
}

function appendQuote(state, thread, fields, makeId, now) {
  const previous = state.quotes.find(quote => quote.threadId === thread.id && quote.evidenceId === thread.evidenceId);
  const same = previous && Object.entries(fields).every(([key,value]) =>
    (key === 'replyFormat' ? previous.replyFormat ?? 'paragraph' : previous[key]) === value);
  if (same && previous.evidenceId === thread.evidenceId) return;
  const version = 1 + state.quotes.reduce((n,q) => q.threadId === thread.id ? Math.max(n,q.version) : n, 0);
  state.quotes.unshift({ ...fields, id: makeId(), threadId: thread.id, boxId: thread.boxId, evidenceId: thread.evidenceId,
    ...(thread.customerMessageKey ? {customerMessageKey:thread.customerMessageKey, customerMessageAt:thread.customerMessageAt} : {}),
    subject: thread.subject, version, createdAt: now });
}

function repeatAction(state, name, input, thread, makeId, now, bindInputs) {
  if (!input.evidenceId || input.evidenceId !== thread.evidenceId) throw fault('STALE', '이번 문의를 다시 열어 주세요.');
  if(thread.repliedSinceRequest!==false && name!=='rememberQuote')throw fault('VALUE',REPEAT_REPLIED);
  if(thread.sentQuoteReply && name!=='rememberQuote')throw fault('VALUE','이미 조건을 보낸 문의예요. 새 손님 요청이 오면 이전 견적을 다시 쓸 수 있어요.');
  const source = state.quotes.find(q => q.repeatMethod);
  const activeId = source?.repeatMethod.id || '';
  const latest = state.quotes.find(q => q.threadId === thread.id && q.evidenceId === thread.evidenceId);
  if (name === 'rememberQuote') {
    if (!latest || latest.id !== input.quoteId || latest.evidenceId !== thread.evidenceId) {
      throw fault('STALE', '현재 문의에서 견적 초안을 다시 저장한 뒤 방식을 기억해 주세요.');
    }
    const includedRevisions = whole(input.includedRevisions, '기준 수정 횟수', 1000);
    if (!UNITS.includes(input.unit)) throw fault('VALUE', '가격표의 수량 단위를 골라 주세요.');
    if (!latest.customerMessageKey && thread.customerMessageKey) {
      latest.customerMessageKey=thread.customerMessageKey;
      latest.customerMessageAt=thread.customerMessageAt;
    }
    if (source === latest && source.repeatMethod.unit === input.unit && source.repeatMethod.includedRevisions === includedRevisions) return;
    if (activeId !== input.expectedMethodId) throw fault('STALE', '기억한 가격표가 바뀌었어요. 다시 확인해 주세요.');
    if (source) delete source.repeatMethod;
    latest.repeatMethod = { id: makeId(), unit: input.unit, includedRevisions };
    return;
  }
  if (!source || input.methodId !== activeId) throw fault('STALE', '기억한 방식이 바뀌었어요. 다시 확인해 주세요.');
  const status = choiceApplies(thread) ? thread.manual.status : thread.status;
  if (thread.incompleteSent || !canRepeatSource(source,thread) || thread.kind !== 'quote' || !['reply','draft','promise'].includes(status)) {
    throw fault('VALUE', '새로 받은 견적 문의에서 이 방식을 사용할 수 있어요.');
  }
  const options = {};
  const titleConfirmationKey = titleNeedsConfirmation(thread.quoteRequest)
    ? JSON.stringify([EXCERPT_INDEX_VERSION, thread.id, thread.evidenceId, activeId, thread.subject, thread.quoteRequest])
    : '';
  if (input.confirmedTitle === true) {
    if (!titleConfirmationKey || input.titleConfirmationKey !== titleConfirmationKey) throw fault('STALE', '이번 메일 제목과 조건을 다시 확인해 주세요.');
    options.confirmedTitle = true;
  }
  if (input.revisionMinutes != null) options.revisionMinutes = whole(input.revisionMinutes, '이번 개당 수정 시간', 1000000);
  if (input.allocation != null) options.allocation = whole(input.allocation, '이번 구독료 배분액', 1e10);
  const { fields, ...proposal } = repeatProposal(source, thread, options, quoteFields);
  const previewKey = bindInputs([EXCERPT_INDEX_VERSION,thread.id,thread.evidenceId,source.id,activeId,
    options.confirmedTitle===true,options.revisionMinutes??null,options.allocation??null]);
  if (name === 'repeatPreview') return { ...proposal, ...options, titleConfirmationKey, previewKey, canSave: !!fields,
    threadId: thread.id, evidenceId: thread.evidenceId, methodId: activeId, expectedQuoteId: latest?.id || '' };
  if (!fields || input.previewKey !== previewKey || input.expectedDraft !== fields.replyDraft) throw fault('STALE', '현재 조건으로 초안을 다시 확인해 주세요.');
  const clean = { ...fields, referenceId: '', referenceTitle: '', repeatedMethodId: activeId, sourceQuoteId: source.id,
    confirmedTitle: options.confirmedTitle === true, sourceIncludedRevisions: source.repeatMethod.includedRevisions, sourceRevisionMinutes: source.revisionMinutes, quantityUnit: source.repeatMethod.unit };
  if ((latest?.id || '') !== input.expectedQuoteId && !(latest?.evidenceId === thread.evidenceId &&
      Object.entries(clean).every(([key,value]) => latest[key] === value))) {
    throw fault('STALE', '이 문의에 새 견적이 저장됐어요. 현재 견적을 확인해 주세요.');
  }
  appendQuote(state, thread, clean, makeId, now);
}

function updateJob(state, name, input, makeId, now, bindInputs=JSON.stringify) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fault('VALUE', '입력한 내용을 확인해 주세요.');
  if (name === 'job') {
    const fields = jobFields(input);
    state.jobs.unshift({ ...fields, deadline: textValue(input.deadline, 120), terms: textValue(input.terms, 700), id: makeId(), createdAt: now });
    return;
  }
  if (name === 'accept' || name === 'finish') {
    const handoff = state.handoffs.find(item => item.id === input.id);
    if (!handoff) throw fault('MISSING', '인계할 일을 찾지 못했어요.');
    const expected = name === 'accept' ? 'pending' : 'accepted', target = name === 'accept' ? 'accepted' : 'done';
    if (target === 'done' && handoff.status === target) return;
    const latest = state.threads.find(thread => thread.id === handoff.threadId);
    if (!handoffEvidenceMatches(handoff,latest)) {
      throw fault('STALE', '인계 후 문의가 바뀌었어요. 최신 메일을 확인해 주세요.');
    }
    if (handoff.status === target) return;
    if (handoff.status !== expected) throw fault('STALE', '인계 상태가 바뀌었어요. 다시 확인해 주세요.');
    if (name==='accept' && latest.customerRequestId) handoff.customerRequestId=latest.customerRequestId;
    handoff.status = target;
    handoff.updatedAt = now;
    return;
  }
  const thread = state.threads.find(item => item.id === input.threadId);
  if (!thread) throw fault('MISSING', '메일 대화를 찾지 못했어요.');
  if (typeof input.evidenceId !== 'string' || !input.evidenceId || input.evidenceId !== thread.evidenceId) {
    throw fault('STALE', '새 메일이 왔어요. 대화를 다시 열어 내용을 확인해 주세요.');
  }
  if (['rememberQuote','repeatPreview','saveRepeatedQuote'].includes(name)) {
    return repeatAction(state, name, input, thread, makeId, now, bindInputs);
  }
  if (name === 'mark' || name === 'reopen') {
    thread.manual = { for: thread.evidenceId, activity: thread.activityId || '', status: name === 'mark' ? 'done' : 'reply' };
    return;
  }
  if (name === 'quote') {
    if (thread.incompleteSent) throw fault('VALUE','보낸 견적과 현재 문의의 원문을 확인해 주세요.');
    const fields = quoteFields(input,thread.reading?.complete ? thread.quoteRequest : null,saidIn(thread));
    const reference = input.referenceId ? state.jobs.find(job => job.id === input.referenceId) : null;
    if (input.referenceId && !reference) throw fault('MISSING', '근거로 고른 완료 작업을 찾지 못했어요.');
    appendQuote(state, thread, { ...fields, referenceId: reference?.id || '', referenceTitle: reference?.title || '' }, makeId, now);
    return;
  }
  if (name === 'handoff') {
    if (!ROLES.includes(input.to)) throw fault('VALUE', '받을 담당자를 골라 주세요.');
    const next = needed(input.next, '다음 할 일');
    const conditions = textValue(input.conditions, 700), due = textValue(input.due, 120), reference = textValue(input.reference, 500);
    const quoteId = state.quotes.find(item => item.threadId === thread.id && item.evidenceId && item.evidenceId === thread.evidenceId)?.id || '';
    const same = state.handoffs.find(item => item.threadId === thread.id && item.evidenceId === thread.evidenceId &&
      item.quoteId === quoteId && item.to === input.to && item.next === next &&
      item.conditions === conditions && item.due === due && item.reference === reference);
    if (same) return;
    state.handoffs.unshift({ id: makeId(), threadId: thread.id, boxId: thread.boxId, subject: thread.subject,
      request:thread.request, evidence:thread.evidence,evidenceId:thread.evidenceId, quoteId,
      to: input.to, next, conditions, due, reference, status: 'pending', createdAt: now, updatedAt: now });
    return;
  }
  throw fault('VALUE', '지원하지 않는 동작이에요.');
}

function publicView(state, capabilities) {
  const source=state.quotes.find(quote=>quote.repeatMethod);
  const threads = state.threads.map(thread => {
    const { manual, originalUrl, originalRef, tiedOriginals,receiptReply,receiptConfirmed,receiptHistory,receiptReadCount,customerOrigin,customerRequestId,customerFingerprint,customerMessageKey,customerMessageAt,said,replyTo,repliedAt,...visible } = thread;
    // 초안 문장은 보여 줄 때 다시 쓴다. 예전에 저장한 문장은 이미 읽은 조건까지 모두 물었다.
    if (visible.replyDraft) visible.replyDraft=draftFor(thread.kind, saidIn(thread));
    // 화면의 조건 칸도 초안이 묻는 것과 같은 목록을 쓴다. 시안이 없는 일에는 수정 줄과 요약의 수정 횟수를 두지 않는다.
    if (thread.kind==='quote') Object.assign(visible,{asked:askedOf(saidIn(thread)).map(([key]) => key), withoutDrafts:saidIn(thread).includes('nodraft')});
    visible.canRepeatSameThread=Boolean(source?.threadId===thread.id && thread.evidenceId && !thread.awaitingEvidence &&
      !thread.orderUncertain && !thread.sentQuoteReply && thread.repliedSinceRequest===false && (!receiptReply || receiptConfirmed) && canRepeatSource(source,thread));
    if(receiptReply && !receiptConfirmed)visible.needsReceiptReview=true;
    visible.directOriginal=Boolean(originalUrl);
    visible.canReadOriginal=Boolean(originalRef);
    const facts=visible.quoteRequest;
    if (visible.kind==='quote' && visible.reading?.complete && !facts?.review && !facts?.checkTitle && facts?.scope && facts.quantity && facts.unit) {
      const revisions=Number.isInteger(facts.revisions) ? '수정 '+facts.revisions+'회' : visible.withoutDrafts ? '' : '수정 횟수 확인 필요';
      const deadline=facts.deadline ? (facts.deadlineIsLimit ? facts.deadline+'까지 납품' : '희망 납품일 '+facts.deadline) : '희망 납품일 확인 필요';
      visible.request=[facts.scope+' '+facts.quantity+facts.unit,revisions,deadline].filter(Boolean).join(', ');
    }
    if (visible.reading) {
      const {source,complete,reason}=visible.reading;
      visible.reading={source,complete,reason};
    }
    if (choiceApplies(thread,manual)) return { ...visible, status: manual.status, reason: '직접 처리 상태를 표시했어요.' };
    return visible;
  }).sort((a,b) => Number(WORK.has(b.status)) - Number(WORK.has(a.status)) || b.lastAt - a.lastAt);
  // cut: 로그인이 두 번 넘게 거절된 메일함. 다시 이을 때까지 새 문의를 읽지 못한다
  return { boxes: state.boxes.map(({ id,label,provider,phase,settled,problem,refused,checked,detail,startedAt,completedAt }) => ({id,label,provider,phase,settled,problem,cut:problem==='MAIL_AUTH'&&refused?.n>1,checked,detail,startedAt,completedAt})),
    threads, jobs: state.jobs, quotes: state.quotes.map(({customerMessageKey,customerMessageAt,...quote})=>quote),
    handoffs: state.handoffs.map(({customerRequestId,...item}) => ({ ...item, excerpt: item.evidence || item.excerpt || '' })), capabilities };
}

module.exports = { EXCERPT_INDEX_VERSION, REPEAT_REPLIED, UNASKED, ATTACHED, asksSomething: text => ASK.test(requestText(text)), latestBody, headerDisplayName, headerAddresses, submissionFlags, sameCurrentBody, originalBodyVersions, fault, textValue, jobFields, quoteFields, inspectThread, compactMessage, emptyState, updateJob, publicView, choiceApplies, handoffEvidenceMatches };
