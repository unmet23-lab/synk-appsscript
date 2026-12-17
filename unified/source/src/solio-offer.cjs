'use strict';
// Local matching only. Never store the query, guessed dates or payment status.
const T=require('./solio-offer-text.cjs');
const normalized=s=>require('./solio-rate-sheet.cjs').normalized(s);
const fmt=(s,value)=>s.replace(/\{\w+\}/,()=>String(value));
// 빠졌, 나갔, 찍혔은 돈이 나간 말이기도 하지만 자막이 빠졌다, 광고가 나갔다, 사진이 찍혔다는 말이기도 하다.
// 이런 동사는 같은 문장에 돈 낱말이 있을 때만 결제 증거로 본다(12-16 독립 검수 core6 CA1).
// 카드뉴스는 돈이 아니라 흔한 납품물 이름이다. 「35만 원」처럼 수 뒤에 띄어 쓴 금액도 돈이다. 「로고만 원본」의 「만 원」은 돈이 아니다(12-17 재개 핵심 검수 CA1).
const MONEY=/(?:카드(?!\s*뉴스)|결제|입금|출금|송금|이체|청구|승인|납부|돈|금액|대금|비용|요금|전액|잔금|잔액|선금|선입금|계약금|예약금|통장|계좌|(?:수강|수업|강습|교육|학원|등록|참가|입장|이용|사용|구독|대여|대관|숙박|배송|택배|제작|촬영|출장)(?:료|비)|레슨비|회비|관리비|수수료|등록금|보증금|위약금|환불금|할부금|\d\s*(?:만|천)?\s*원|(?:만|천)원|₩)/u;
const LOOSE=/^(?:빠졌|빠져|나갔|찍혀|찍혔)$/u;
function proof(re,s){
  for(const m of s.matchAll(re))if(!LOOSE.test(m.groups.v)||MONEY.test(s))return true;
  return false;
}
// 같은 문장에 돈 낱말이 있어도 「자막이 빠졌어요」, 「광고는 나갔어요」처럼 느슨한 동사 바로 앞의 주어가 돈이 아닌 낱말이면
// 그 동사는 돈 이야기가 아니다. 앞 물음과 쉼표나 띄어쓰기로만 이어 붙어도 같다(12-17 재개 검수 CA2).
// 주어 바로 앞 낱말까지 주어로 읽고(「카드 값이」, 「통장 사본 파일이」), 주어와 동사 사이에는 「또」, 「두 번」 같은 꾸밈말만 둔다.
// 이 모양이 아니면(주어가 없거나 「카드에서」처럼 돈이 나온 자리만 있으면) 지금처럼 같은 문장의 돈 낱말로 가린다.
const WORD='[가-힣A-Za-z0-9]+',PARTICLE='(?:이|가|은|는|도|만)';
const ADVERB=/^(?:많이|같이|굳이|없이|똑같이|일일이|깨끗이|고스란히)$/u;
const SUBJECT=new RegExp('(?<![가-힣A-Za-z0-9])(?:(?<prev>'+WORD+')(?<gap>\\s+))?(?<subj>'+WORD+'?'+PARTICLE+')(?<sp>\\s+)'+
  '(?<mid>(?:(?:많이|같이|굳이|없이|똑같이|일일이|깨끗이|고스란히|[가-힣A-Za-z0-9]*[가-힣A-Za-z0-9](?<![이가은는도만요까죠데고면]))\\s+){0,3}?)'+
  '(?<v>빠졌|빠져(?!나)|나갔|찍혀|찍혔)','gu');
// 「카드에서」, 「통장에서」처럼 돈이 나간 자리를 같은 문장 앞에 적었으면 주어가 무엇이든 돈이 나간 말이다(12-17 재개 핵심 다시 검수 CA8).
const SOURCE=/(?:카드(?!\s*뉴스)|통장|계좌)\s*에서/u;
function moneyless(raw){
  return raw.replace(SUBJECT,(m,...rest)=>{
    const g=rest.at(-1),stem=g.subj.replace(new RegExp(PARTICLE+'$','u'),'');
    const before=String(rest.at(-2)).slice(0,rest.at(-3)),cut=before.search(/[.!?。！？\r\n][^.!?。！？\r\n]*$/u);
    if(SOURCE.test(cut<0?before:before.slice(cut)))return m;
    if(ADVERB.test(g.subj)||/(?:에|에서|께|한테|에게|로|부터|까지|하고|랑|와|과|다|때)$/u.test(stem))return m;
    const prev=/[요까죠다]$/u.test(g.prev||'')?'':g.prev||'';
    if(MONEY.test(prev+' '+stem+' '+g.mid))return m;
    // 「또 자막이 빠졌고」의 「또」도 그 동사를 꾸미니 함께 걷는다. 뒤의 「카드 결제」와 이어 「또 결제」로 읽히지 않게 한다(12-17 재개 검수 A6).
    const lead=/^(?:또|재차|다시|또다시)$/u.test(g.prev||'')?'':(g.prev||'')+(g.gap||'');
    return lead+g.subj+g.sp+'누락';
  });
}
// 돈 낱말과 횟수나 동사 사이의 틈은 「되나요」, 「할까」, 「합니다」처럼 끝난 앞 물음을 건너지 않는다(12-17 재개 검수 CA2).
// 「요금」, 「요청」, 「까지」는 끝말이 아니다.
function payment(text){
  // Payment evidence always wins, even in a sentence that also requests installments.
  // 「또」는 홀로 쓰거나 「또다시」일 때만 다시 결제됐다는 말이다. 「또한」, 「또는」은 이음말이다(12-17 재개 핵심 검수 CA2).
  // 띄어쓰기를 지우기 전에 홀로 쓴 「또」만 「재차」로 바꿔 둔다.
  const raw=moneyless(text.normalize('NFKC')).replace(/(?<![가-힣])또(?=\s|다시)/gu,'재차')
    // 「완료 시」, 「완료 전에」는 아직 끝나지 않은 일이다. 띄어쓰기를 지우면 「완료, 시작 부탁드려요」, 「완료 전달드립니다」와 구별되지 않으니 지우기 전에 「완료후」로 바꿔 둔다(12-17 재개 핵심 다시 검수 카본 A4).
    .replace(/완료\s*(?:시|전)(?=에|엔|까지|부터|이나|이면|이라|\s|$|[^가-힣])/gu,'완료후');
  if(/(?<![가-힣])기\s*결제/u.test(raw))return true;
  // One sentence at a time. A request in one sentence and a complaint in the next are not one payment story.
  const sentences=raw.split(/[.!?。！？\r\n]+/u).map(p=>normalized(p).replace(/[\p{P}\p{S}]/gu,'')).filter(Boolean);
  // 「넣어」, 「보내드」, 「완료」는 끝난 일일 때만 증거다. 「넣어야 하나요」, 「보내드리면」, 「완료되면」, 「완료 후」는 앞으로 할 결제를 묻는 말이다(12-17 재개 핵심 검수 Fable CA3).
  for(const all of sentences){
    if(/(?:카드|결제)(?:가|이|는|은|로|으로|를|도|만)?승인(?:이|은|을)?(?:됐|되었|완료(?!되면|하면|후|되는|하는|되어야|해야|돼야|되나|될|되기|하기|되고나|하고나)|났|받았)/u.test(all))return true;
    if(proof(/(?:두번|2번|두차례|나눠|나누어|분할|한번에|한꺼번에).{0,40}?(?<v>빠져나갔|빠졌|나갔|출금됐|긁혔|청구됐|청구되었)/gu,all))return true;
    if(proof(/(?:중복|이중|2중|재차).{0,9}?(?<v>청구|결제|출금|승인|빠져나|빠져|긁|나갔|빠졌|찍혀|찍혔)/gu,all))return true;
    if(/(?:결제|승인|청구|카드|출금|송금|이체)(?:(?!요(?![금청일약])|까(?!지)|죠|니다).){0,10}(?:중복|이중|2중)|(?:선입금|선금|예약금|계약금|입금|대금|비용|금액|돈|잔금)(?:은|을|만|도)?(?:어제|이미|먼저|분명히)?(?:냈|내었|넣었|넣어(?=드렸|드린|놨|놓았|놓은|뒀|두었|둔|(?:놓|두)고(?=있|기다리는|기다리고|왔)|버렸|줬|주었)|보냈|보내드(?=렸|린)|송금했|부쳤|치렀|이체했)|(?:송금|이체|입금|결제|납부|청구|출금|카드승인|결제승인)(?:을|를|가|이)?(?:해드렸|드렸|했|됐|되었|완료(?!되면|하면|후|되는|하는|되어야|해야|돼야|되나|될|되기|하기|되고나|하고나)|한거|한건|내역)|(?:카드|전액|통장|계좌)(?:(?!요(?![금청일약])|까(?!지)|죠|니다).){0,12}(?:빠졌|빠져나|출금됐|나갔|긁혔)|돈이?빠져/u.test(all))return true;
  }
  // Keep punctuation and line breaks as boundaries. Suppress only the local
  // installment count, never other payment evidence in the same message.
  const prefix='(?:결제|납부)(?:는|를|가|이|도|만)?';
  const count='(?:2번|두번|두차례)(?:으로|에)?';
  const split='(?:나눠서?|나누어서?|분할(?:해서|하여|로)?)';
  const future='(?:할게|하려|할수|가능|할예정|예정|하고싶|해도(?:되|될)|하면|되나요|될까요|할까요)';
  const proposed=new RegExp('(?:'+prefix+count+'(?:'+split+')?|'+count+split+prefix+')'+future,'gu');
  const rest=raw.split(/[\p{P}\p{S}\r\n]+/u).map(part=>normalized(part)
    .replace(proposed,(m,i,s)=>/^(?:고|는데|다가|이었|있었|하다고|했더니|했는데|했지만)?(?:했|됐|었|고했|했었|실패|안됐|나갔|빠졌|무산|취소했|취소됐|도안됐|는데안됐|다가취소|는데취소)/u.test(s.slice(i+m.length))?m:m.replace(/2번|두번|두차례/u,''))
    .replace(/(?:수정|보완|검수)(?:은|을)?(?:2번|두번|두차례)(?!청구|출금|승인|결제|납부|빠져|긁|나갔|빠졌|찍혀|찍혔)/gu,''))
    .join('\n');
  return rest.split('\n').some(part=>proof(/(?:두번|두차례|2번).{0,9}?(?<v>청구|결제|납부|출금|승인|빠져나|빠져|긁|나갔|빠졌|찍혀|찍혔)/gu,part)||
    /(?:결제|납부|승인|청구|카드|출금|송금|이체)(?:(?!요(?![금청일약])|까(?!지)|죠|니다).){0,10}(?:두번|2번|두차례)/u.test(part));
}
// 결제가 아닌 곁말 둘. 지난 작업에서 빠진 것(작업 누락)과 파일을 주고받는 방법(파일 전달)은 원래 거래를 보고 사람이 답한다.
// 「빠졌으면」, 「빠져 있어도」처럼 바라는 말은 누락이 아니다.
// 「일행 한 명이 빠졌어요」처럼 사람이 빠진 말은 인원이 바뀐 것이지 작업 누락이 아니다(12-17 재개 검수 A3).
const OMISSION=/(?<!(?:사람|인원|일행|친구|가족|멤버|직원|학생|손님|참석자|참가자|동료|아이|애들|[0-9]+명|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|몇)(?:명|분))(?:이|가|은|는|도|만)?)(?:빠졌(?:어요|네요|습니다|어|는데|더라|고|던데)|빠져(?:있|서있)(?:었|네|더|어요|습니다)|누락(?:됐|되었|돼|되어|이에요|입니다|이네요))/u;
const HANDOFF=/(?:파일|원본|자료|결과물|완성본|최종본|시안|영상|사진)(?:들)?(?:은|는|을|를|도|만)?\s*(?:한\s*번에|한꺼번에|따로|각각|나눠서?|나누어서?|메일로|이메일로|링크로|드라이브로|구글\s*드라이브로|USB로|압축해서|압축\s*파일로|카톡으로|카카오톡으로)?\s*(?:보내|전달|공유|넘겨|올려)/u;
function asides(text){
  const raw=String(text||'').normalize('NFKC'),s=normalized(raw);
  const omission=OMISSION.test(s),handoff=HANDOFF.test(raw);
  return {omission,handoff,
    flags:[omission&&T.omission,handoff&&T.handoff].filter(Boolean),
    replies:[omission&&T.omissionReply,handoff&&T.handoffReply].filter(Boolean)};
}
function rateOK(rates,cmd,unit){
  if(!rates?.length)return true;
  const match=rates.find(r=>r.product===cmd.product.trim().normalize('NFC'));
  if(!match||match.price!==cmd.price||unit!==match.unit)return false;
  const s=normalized(cmd.inquiry);
  // Ignore nested aliases only at the same occurrence. A second separate
  // mention of a shorter product still blocks calculation.
  const names=rates.map(r=>({r,key:normalized(r.product)})).sort((a,b)=>b.key.length-a.key.length);
  const found=[];
  let rest=s;
  for(const {key,r} of names){
    if(!rest.includes(key))continue;
    found.push(r);rest=rest.replaceAll(key,'\u0000');
  }
  return found.length===1?found[0]===match:!found.length&&rates.length===1;
}
// Look for a conflicting noun at the count, even if a saved default exists.
// 「포함해서」, 「관련해서」, 「싶은데요」처럼 동사나 어미가 붙은 말은 품목 이름이 아니다(12-17 재개 핵심 검수에서 바탕 판보다 보류가 늘어난 말투).
const VERB=/(?:해서|하고|하면|하며|하게|한데|은데|는데|해요|세요|니다|니까|싶|포함|관련|빼고|말고|제외)/u;
// 품목 뒤에 쉼표나 이음말로 붙인 말이 통째로 수량 이름표(「수량」, 「총」), 때(「이번 주까지」), 같은 것(「같은 걸로」)이면 다른 품목이 아니다(12-17 재개 핵심 다시 검수 CA1).
// 「함께」, 「같이」는 품목을 더하는 말이라 넣지 않고, 「다음 달 쇼츠」처럼 다른 낱말이 섞이면 통째가 아니라 그대로 본다.
const SIDE=new RegExp('^(?:'+[
  '(?:수량|총|총수량|개수|갯수|분량|횟수|편수|건수|합계|전체|모두|각|각각|약|대략|최소|최대)(?:은|는|이|가|도|만|으로|로)?[:：=]?',
  '(?:이번|다음|지난|올해|내년|매주|매월|매달|매일|오늘|내일|모레|주말|평일|주|달|월|일|년|안|내|중|까지|부터|이내|내로|에|로|으로|는|은|도|만|정도|쯤)+',
  '(?:같은|동일한|비슷한|똑같은)(?:걸|것|거|구성|형식)?(?:으로|로)?',
].join('|')+')$','u');
// 앞에 쓴 말이 물음 주제(「취소 규정과」, 「배송과」)이면 다른 품목이 아니다.
// 일 낱말. 「쇼츠 편집해서」의 「편집」처럼 동사 꼴의 줄기가 일 낱말로 끝나면 그 앞에 붙여 쓴 이름이 무엇을 만들려는지다.
const WORK=/(?:제작|촬영|작업|편집|디자인|의뢰|발주|납품|진행|준비|주문|구매|구입|예약|신청)$/u;
// 품목을 목적어로 받는 동사다. 일 낱말에 붙은 동사(「제작해서」, 「주문하고」, 「주문드려요」), 「만들다」, 「필요하다」, 「포함」. 「받고 싶은데」, 「픽업하고 싶은데」는 품목을 받지 않는다.
const TAKES=/^(?:(?:제작|촬영|작업|편집|디자인|의뢰|발주|납품|주문|구매|구입|예약|신청)(?:해|하|한|할|했|드)|만들|필요|포함)/u;
// 「쇼츠 제작 문의드리는데」의 「제작」처럼 홀로 쓴 일 낱말, 「쇼츠 관련해서」의 「관련」, 「쿠키 맞추고 싶은데」의 「맞추다」도 앞 이름을 목적어로 받는다.
// 「제작해 보고 싶은데」의 「보고」처럼 동사 뒤에 붙는 도움 동사는 건너뛴다. 둘 다 품목을 받는 동사를 아직 못 찾았을 때만 쓴다(12-18 재검수 카본 A1).
const TAKES2=/^(?:(?:제작|촬영|작업|편집|디자인|의뢰|발주|납품|주문|구매|구입|예약|신청)$|관련|맞추|맞춰)/u;
const AUX=/^(?:보|봐|드리|드려|주|줘)(?:고|서|도|요|면|려고|려는데|는데|니까)$/u;
// 동사 꼴(「편집해서」, 「싶은데」, 「포함」)에서 품목 자리에 쓴 앞말을 낸다. 일 낱말 앞에 붙인 이름(「쇼츠편집해서」의 「쇼츠」)과
// 「포함」이나 이음말 「하고」 바로 앞의 이름(「초코쿠키포함」, 「쿠키하고」)만 품목 자리다. 그 밖의 동사 꼴(「필요한데」, 「급하게」)은 빈 말을, 동사 꼴이 아니면 null을 낸다.
function verbObject(noun){
  const v=VERB.exec(noun);
  if(!v)return null;
  const stem=noun.slice(0,v.index);
  if(WORK.test(stem))return stem.replace(WORK,'');
  return /^(?:포함|하고)$/u.test(v[0])?stem:'';
}
// 「자막 포함해서」의 「자막」처럼 낱말 전체가 품목에 딸린 사양(포함인지 별도인지 묻는 것)이면 다른 품목이 아니다. 「땅콩쿠키」처럼 사양 낱말을 품은 이름은 품목이다.
const feature=word=>{const w=word.replace(/(?:만|을|를|은|는|로|도|이|가)$/u,'').toLowerCase();return Object.values(topics).some(re=>{const m=re.exec(w);return !!m&&m[0].length===w.length;});};
const TOPIC=/(?:규정|정책|일정|방법|절차|조건|안내|문의|가격|비용|견적|기간|시간|날짜|위치|주소|주차|환불|취소|변경|예약|결제|입금|계좌|할인|배송|택배|포장|수정|납기|마감|후기|리뷰|자료|샘플|시안|상담|계약|진행|과정|순서|방식|요금|단가|금액|옵션|구성|사이즈|크기|색상)$/u;
// 「친구와 함께」, 「아이들과 함께」처럼 사람을 함께 적은 말은 품목이 아니다.
const PERSON=/^(?:사람|사람들|인원|일행|친구|친구들|가족|가족들|멤버|직원|직원들|학생|학생들|손님|손님들|참석자|참가자|동료|동료들|아이|아이들|애들|아기|자녀|부모|부모님|엄마|아빠|어머니|아버지|남편|아내|와이프|신랑|신부|남친|여친|남자친구|여자친구|연인|동생|언니|오빠|형|누나|지인|팀|팀원|회원|커플|강아지|반려견|저|제|우리|저희)$/u;
// 「저희 팀과」, 「친구들이랑」처럼 앞에 「저희, 우리」를 붙이거나 이음말 「이랑」의 「이」가 붙어 잡혀도 사람으로 본다.
const person=word=>{const w=word.replace(/^(?:저희|우리)/u,'');return [word,w,w.replace(/이$/u,'')].some(x=>PERSON.test(x));};
const sideWord=word=>SIDE.test(word.replace(/(?:만|을|를|은|는|로|도)$/u,'').toLowerCase());
function conflicts(raw,product,unit){
  const text=raw.normalize('NFKC');
  const direct=text.replace(/(?:견과류?|땅콩|우유|버터|치즈|양파|재료|어린이|아이|아동)(?:\s*[1-9]\d{0,3}\s*(?:명|인))?(?:는|은|은요|만|을|를)?\s*제외하고/gu,' ');
  if(/(?:말고|대신(?!에?해)|아니고|안\s*하고|제외하고|아니라)/u.test(direct))return true;
  const name=normalized(product),s=normalized(text);
  if(!name)return false;
  // 기준 품목 바로 뒤에 「와, 과, 하고, 랑, 및, 또는, 쉼표」로 다른 말을 이어 쓰면 품목이 둘일 수 있다. 품목 앞에 이어 쓴 말은 「취소 규정과 강의 2회」처럼 물음일 수 있어 보지 않는다.
  // 이어 쓴 말이 몇 낱말이든(「초코 쿠키」, 「쇼츠 편집」) 수량이 누구 것인지 모르니 금액을 내지 않는다(12-17 재개 핵심 검수 CA4, A1).
  const join='(?:와|과|하고(?!싶)|랑|이랑|및|또는|그리고|,|\\+|/|&)',esc=v=>v.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
  // 이어 쓴 말이 「자막 포함해서」, 「관련해서」처럼 동사 꼴이면 다른 품목이 아니다.
  const tail=s.includes(name)?new RegExp(esc(name)+join+'([가-힣a-z][^0-9]{0,30}?)(?=[0-9])','u').exec(s):null;
  // 이어 쓴 말이 동사 꼴이어도 품목 자리에 이름을 쓰면(「초코 쿠키 포함」, 「쇼츠 편집해서」, 「쿠키하고」) 다른 품목일 수 있다(12-17 재개 핵심 다시 검수 카본 A1).
  if(tail&&!SIDE.test(tail[1])){const object=verbObject(tail[1]);if(object===null||object&&!feature(object)&&other(object,name,s,text))return true;}
  // 다른 품목을 수량과 함께 앞에 쓰고 이음말로 기준 품목을 바로 이으면(「쿠키 2개와 기념일 케이크」, 「쿠키와 케이크 2개」) 그 수량은 기준 품목 것이 아닐 수 있다(12-17 재개 핵심 다시 검수 CA7).
  // 앞쪽의 쉼표는 「안녕하세요, 케이크 2개」처럼 인사나 부름말 뒤에도 오니 보지 않는다.
  // 띄어쓰기를 지운 글에서는 「안녕하세요 쿠키 2개와」가 「안녕하세요쿠키」 한 낱말로 붙어 동사 꼴로 읽히니, 띄어 쓴 글에서도 이음말 바로 앞 낱말만 잡아 한 번 더 본다(12-18 재검수 Claude CA4).
  if(s.includes(name)){
    const BACK=new RegExp('([가-힣a-z]{1,12})\\s*(?:[0-9]+\\s*[가-힣a-z]{0,3}\\s*)?(?:와|과|하고(?!\\s*싶)|랑|이랑|및|또는|그리고|\\+|/|&)\\s*'+[...name].map(esc).join('\\s*'),'u');
    for(const src of [s,text.toLowerCase()]){const back=BACK.exec(src);if(back&&!TOPIC.test(back[1])&&other(back[1],name,s,text))return true;}
    // 「쇼츠와 함께 홍보 영상 2편」처럼 이음말과 기준 품목 사이에 「함께, 같이」나 때 낱말을 끼워도 앞의 다른 품목을 본다. 「친구와 함께」처럼 사람이면 품목이 아니다(12-18 재검수 카본 A2).
    const WITH=new RegExp('([가-힣a-z]{1,12})\\s*(?:[0-9]+\\s*[가-힣a-z]{0,3}\\s*)?(?:와|과|하고|랑|이랑|및|또는|그리고)\\s*(?:(?:함께|같이|이번\\s*(?:주|달)|다음\\s*(?:주|달)|이번에|다음에)\\s*)+'+[...name].map(esc).join('\\s*'),'u');
    for(const src of [s,text.toLowerCase()]){const w=WITH.exec(src);if(w&&!TOPIC.test(w[1])&&!person(w[1])&&other(w[1],name,s,text))return true;}
  }
  // 기준 품목 바로 뒤에 이음말을 쓰면 그 뒤의 다른 품목이 동사 꼴(「로고 영상 필요한데」, 「쇼츠 만들고 싶은데」)이나 동사 꼴 뒤(「관련해서 쇼츠」)에 숨을 수 있다.
  // 그때는 여기서 끝내지 않고 아래 수량 앞 낱말 검사까지 본다(12-18 재검수 Claude CA2).
  // 다른 낱말과 수량을 기준 품목보다 앞에 쓰면(「쿠키 2개, 기념일 케이크」, 「쇼츠 2편과 다음 달 홍보 영상」) 이음말이 없어도 그 수량이 누구 것인지 아래에서 본다(12-18 재검수 카본 A2).
  const baseAt=s.includes(name)?new RegExp([...name].map(esc).join('\\s*'),'u').exec(direct.toLowerCase()):null;
  const before=Boolean(baseAt&&unit&&new RegExp('\\d\\s*'+esc(unit),'u').test(direct.toLowerCase().slice(0,baseAt.index)));
  if(s.includes(name)&&!before&&!new RegExp(esc(name)+join,'u').test(s)&&!/(?:와|과|하고(?!\s*싶)|랑|또는|및|,|\+|\/)\s*[가-힣]{2,12}\s*\d/u.test(text))return false;
  // 기준 품목 이름이 있어도 「와 · 하고 · ,」로 다른 품목을 수량과 함께 적었으면 충돌이다. 뺀다고 한 것(「아이 1명은 제외하고」)을 걷어 낸 글에서 수량 앞 낱말을 모두 본다(12-17 재개 검수 A4).
  const hits=unit?[...direct.matchAll(new RegExp('([가-힣A-Za-z]{2,30})\\s*(?=\\d+\\s*'+unit+')','gu'))]:[];
  // 수량 바로 앞 말이 동사 꼴이면 그 앞의 동사 꼴을 거꾸로 건너며 품목을 받는 동사(TAKES)가 있는지 본다. 있으면 그 목적어 자리, 곧 바로 앞의 이름 낱말들
  // (「으로, 에, 까지」 같은 토씨가 붙은 낱말이나 다른 동사 꼴에서 멈춘다)에 기준 품목이 아닌 이름이 있을 때 충돌이다. 기준 품목 이름이 있으면 그 뒤만 본다.
  // 「쇼츠 편집해서 2편」, 「로고 영상 필요한데 2편」, 「초코 쿠키 주문하고 싶은데 2개」는 보류하고 「영상이 필요한데 2편」, 「견적 받고 싶은데 2편」은 금액을 낸다(12-17 재개 핵심 다시 검수 카본 A1).
  return hits.some(hit=>{
    if(other(hit[1],name,s,text))return true;
    if(verbObject(hit[1].toLowerCase())===null)return false;
    const head=direct.slice(0,hit.index),cut=head.search(/[.!?。！？\r\n,，、0-9][^.!?。！？\r\n,，、0-9]*$/u);
    const words=[...(cut<0?head:head.slice(cut+1)).split(/[^가-힣A-Za-z]+/u).filter(Boolean),hit[1]].map(w=>w.toLowerCase());
    let i=words.length-1,takes=false,related=true;
    for(;i>=0;i--){
      const w=words[i];
      if(TAKES.test(w)||!takes&&TAKES2.test(w)){takes=true;if(!/^관련/u.test(w))related=false;continue;}
      if(verbObject(w)!==null||!takes&&AUX.test(w))continue;
      break;
    }
    if(!takes)return false;
    const np=[];
    for(;i>=0&&verbObject(words[i])===null&&!/(?:으로|로|에서|에게|에|께|한테|부터|까지|처럼|보다)$/u.test(words[i]);i--)np.unshift(words[i]);
    const joined=normalized(np.join('')),at=joined.lastIndexOf(name);
    let from=0;
    if(at>=0){let len=0;const end=at+name.length;while(from<np.length&&len<end)len+=normalized(np[from++]).length;}
    // 목적어 낱말의 토씨(「영상이」, 「쿠키와」)는 떼고 본다. 뗀 말이 한 글자면 그대로 둔다. 일 낱말만인 말(「제작 의뢰」의 「제작」)과 딸린 사양은 품목이 아니다
    return np.slice(from).some(w=>{const bare=w.replace(/(?:이랑|이|가|은|는|을|를|도|만|와|과|랑)$/u,''),word=bare.length>=2?bare:w;return word.replace(WORK,'')!==''&&!feature(word)&&!sideWord(word)&&!(related&&TOPIC.test(word))&&other(word,name,s,text);});
  });
}
function other(word,name,s,text){
  let noun=word.replace(/(?:만|을|를|은|는|로|도)$/u,'').toLowerCase();
  // 딸림말(「모두」, 「이번 주까지」)은 기준 품목이 문의에 있을 때만 품목이 아니라고 본다. 기준 품목 없이 「쇼츠 모두 2편」이라 쓰면 딸림말이 앞의 다른 품목을 가리니 바탕 판처럼 그대로 본다(12-18 재검수 Claude CA1).
  const side=w=>s.includes(name)&&SIDE.test(w);
  if(side(noun))return false;
  // 동사 꼴은 품목 자리에 쓴 앞말만 품목으로 본다. 앞말이 없거나 딸린 사양이면 품목이 아니고, 따로 띄어 쓴 앞 낱말은 부르는 쪽이 본다(12-17 재개 핵심 다시 검수 카본 A1).
  const object=verbObject(noun);
  if(object!==null){if(!object||side(object)||feature(object))return false;noun=object;}
  // 「홍보 영상 제작 2편」처럼 기준 품목 바로 뒤에 붙인 일 낱말은 같은 품목이다. 품목 이름 없이 「로고 제작 2편」이면 다른 품목일 수 있어 그대로 본다(12-17 재개 핵심 다시 검수 CA7).
  if(/^(?:제작|촬영|작업|편집|디자인|의뢰|발주|납품|진행|준비)$/u.test(noun)&&s.includes(name+noun))return false;
  if(/^(?:희망일|납기|마감|예정일|마감일|희망|수정|일정|수량|구매|견적|주문|예약|신청|하루|하루에|매주|매월|매달|매일|오늘|우선|이번에|먼저|이번|내일|성인|어른|어린이|인원|저희|원하는|원합니다|합니다|안녕하세요|문의드립니다|주세요|부탁드립니다|각각|개당|추가|버전|변경|수정요청|교체|바꿔서|일단|요청|최종|기준|정도|고객|인치|시간|가능|구독자|팔로워|평점|리뷰|별점|조회수)$/u.test(noun))return false;
  if(name.includes(noun)||noun.includes(name)){
    if(noun==='사진'&&/(?:가족|증명|상품|제품|졸업|웨딩|인물|프로필|여권|풍경)\s*사진/u.test(text)&&!s.includes(name))return true;
    return false;
  }
  if(/(?:광고|영상|촬영|편집)/u.test(name)&&/^(?:홍보영상|광고영상|영상제작|동영상)$/u.test(noun))return false;
  if(/(?:공간|세미나실|대관)/u.test(name)&&noun==='대관')return false;
  if(/숙소|숙박/u.test(name)&&/숙박|숙소/u.test(noun))return false;
  return noun.length>=2;
}
const integer='([1-9][0-9]{0,3})';
function repeat(text,unit,product=''){
  if(!unit||!/(?:씩|각각|성인만|어른만)/u.test(text))return null;
  let m,qty,formula='';
  if(/(?:격주|또는|아니면|내외|~|〜|～|[-–]\s*\d|적어도|최소|최대|이상|이하|정도|가량|쯤|할인|예산|추가로)/u.test(text))return null;
  // Ignore ordinary nouns only. A counter still counts with a Korean particle.
  const context=value=>value.replace(/네일|세일|일정|주소/gu,' ');
  // 「네다섯 편」, 「세네 편」처럼 붙여 쓰는 어림 수도 다른 수량이다(12-16 독립 검수 core6 CA2). 긴 말을 먼저 본다
  const extraCount=/(?<![가-힣])(?!(?:이번|구매|사장|세부|이\s*부분|이건|이쪽|이달|구분|일부))(?:(?:두서너|세네|세너|네다섯|네댓|다섯여섯|대엿|여섯일곱|일고여덟|일여덟|일곱여덟|아홉열|열두세|열서너|열댓|한두|두세|서너|너댓|대여섯|예닐곱|여덟아홉|(?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)?(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)|열|스무|서른|마흔|쉰|예순|일흔|여든|아흔)|(?:일|이|삼|사|오|육|칠|팔|구|십|백|천)(?=\s|개월|시간|인분|차례|박|회|분|일|주))\s*(?:개월|시간|인분|개|편|건|장|명|달|주|일|번|회|대|부|박|분|종|병|세트|인|팀|마리|상자|팩|봉|통|박스|벌|매|권|쪽|분량|곡|차례)(?=$|[^가-힣]|은|는|을|를|이|가|로|으로|의|에|도|만|과|와|더|씩|마다|당|간|부터|까지|추가|빼|제외|부탁|입니다|입니까|일(?=까|지|걸)|주세요|했|하고|인|요|예요|밖에|뿐|짜리)/u;
  // 계산에 쓴 수량 밖에서 상품 단위가 붙은 수가 하나라도 보이면 곱하지 않는다. 뒤에 오는 조사나 어미는 보지 않는다.
  // 수는 고유어 수 낱말을 이어 붙인 한 덩어리(「다섯」, 「네다섯」, 「예닐곱」, 「두서너」, 「몇」, 「여러」)로 보고, 덩어리는 낱말이 시작되는 자리에서만 센다.
  // 그래서 「총 네다섯 편」의 「다섯」처럼 덩어리 안쪽에서 시작하는 수를 놓치지 않고, 「급한 편」의 「한」처럼 다른 낱말의 끝은 수로 보지 않는다(12-17 재개 핵심 검수 카본 A3).
  // 「대」, 「서」, 「너」, 「예」, 「일고」는 「대여섯」, 「서너」, 「너덧」, 「예닐곱」, 「일고여덟」처럼 짝과 붙을 때만 수다. 「대회」, 「서명」, 「대개」는 수가 아니다(12-17 재개 핵심 다시 검수 CA2).
  const NUM='(?:하나|한|둘|두|셋|세|석|넷|네|다섯|여섯|일곱|여덟|아홉|열|스물|스무|서른|마흔|쉰|예순|일흔|여든|아흔|몇|여러|댓|대(?=여섯|엿)|(?<=대)엿|서(?=너|넛)|(?<=서)(?:너|넛)|너(?=덧|댓)|(?<=너)덧|예(?=닐곱)|(?<=예)닐곱|일고(?=여덟))';
  const counted=new RegExp('(?<![가-힣A-Za-z0-9])'+NUM+'+\\s*'+unit.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&'),'u');
  const each=new RegExp('(?<![0-9.,])'+integer+'\\s*'+unit+'\\s*씩\\s*(매주|매일|매월|매달)?\\s*'+integer+'\\s*(개월|주|일|달)(?=$|[^가-힣]|간(?!격)|동안|입니다|이면|씩|부탁|총|이요)','u');
  if((m=text.match(each))){
    if(/일주일|평일|주말|주중|격일|격월|이틀에|하루\s*건너|주\s*단위|요일|공휴일|영업일|월말|월초|분기|달마다|하루\s*걸러|(?<![가-힣])(?:한|두|세|네)\s*(?:주|달|개월|시간|일)(?=$|[^가-힣]|에|당|마다|간)|(?<![가-힣0-9])(?:주|일|월|달)(?=$|[^가-힣]|에|당|간|별|마다|기준|평균)/u.test(context(text.slice(0,m.index)+' '+text.slice(m.index+m[0].length))))return null;
    const period=m[4],freq=period==='주'?1:period==='일'?2:3;
    const cadence=[...text.matchAll(/매주|매일|하루|매월|매달|주당|일당|월별|월마다|주마다|날마다/gu)];
    if(cadence.some(([word])=>(word.includes('주')?1:/일|하루|날/u.test(word)?2:3)!==freq))return null;
    // 「2주 간격」, 「2주 주기」, 「2주 만에」, 「3주 내」의 기간은 반복한 길이가 아니다(12-17 재개 핵심 검수 CA9).
    if(/^\s*(?:이내|내로|내에|내(?![가-힣])|간격|주기|만에|후|전|뒤|부터|까지|마다|당|안에|에|로|째|씩)/u.test(text.slice(m.index+m[0].length)))return null;
    qty=+m[1]*+m[3];formula=m[1]+unit+' × '+m[3]+period;
  }else if(unit==='장'&&(m=text.match(/(?:제품|상품|물건|품목|모델)\s*([1-9]\d{0,3})\s*(개|종|종류)(?:를|을|에)?\s*(?:각각|각|한\s*개당)\s*([1-9]\d{0,3})\s*장씩/u))){
    qty=+m[1]*+m[3];formula=m[1]+m[2]+' × '+m[3]+unit;
  }else if(['명','인'].includes(unit)&&(m=text.match(/(성인|어른)\s*([1-9]\d{0,3})\s*(명|인)\s*[,와과]?\s*(?:어린이|아이|아동)\s*[1-9]\d{0,3}\s*(?:명|인)[^0-9]{0,30}?(?:체험\s*안\s*해|참여하지\s*않|제외)[^0-9]{0,16}?(?:성인|어른)만/u))&&m[3]===unit){
    qty=+m[2];formula=m[1]+' '+qty+unit;
  }else return null;
  // Context must contain no other numbers, dates, ranges, costs or repetitions.
  const rest=text.slice(0,m.index)+' '+text.slice(m.index+m[0].length);
  const outside=context(rest);
  // A verified title may itself be a homograph of a counter (행사 사회).
  // Skip just that exact prefix when checking for a second written count.
  const prefix=text.slice(0,m.index).trim();
  const countScope=product&&prefix===product?context(text.slice(m.index+m[0].length)):outside;
  if(qty>1000||extraCount.test(countScope)||counted.test(countScope)||/[\d₩]|씩|내일|모레|다음\s*주|추가|빼|뺀|빼고|제외|취소|변경|늘려|줄여|쉬[어고는면]|쉽니다|휴무|생략|감소|증가|더\s*(?:원|부탁|해|필요)/u.test(outside))return null;
  // 손님이 따로 적은 합계(「총 다섯」, 「합쳐서 네다섯」)는 반복 계산과 다를 수 있다. 수량을 확인할 때까지 계산하지 않는다
  // 합계 낱말 뒤의 수는 고유어 수 덩어리 모두로 본다(「합쳐서 예닐곱」, 「총 예순」). 단위 없이 수 낱말로 끝맺은 말(「예닐곱이에요」, 「네다섯인가요」, 「예순일까요」)도 손님이 따로 센 수다(12-17 재개 핵심 다시 검수 카본 A2, A7).
  if(new RegExp('(?:총|합계|합쳐서?|통틀어|전체|모두|다\\s*해서|도합)\\s*'+NUM,'u').test(outside))return null;
  if(new RegExp('(?<![가-힣A-Za-z0-9])'+NUM+'+\\s*(?:이에요|이예요|이요|인가요|인가|인지|인데|일까요|일까|일지|입니다|입니까|이라)','u').test(outside))return null;
  return {qty,formula:fmt(T.basis,formula+' = '+qty+unit)};
}
const topics={
  subtitle:/자막/u,raw:/원본|원자료/u,park:/주차/u,dog:/반려동물|반려견|강아지|애견|고양이/u,
  bg:/배경(?!음악)/u,cut:/누끼|배경\s*제거/u,ingredient:/견과|알레르|알러지|우유|땅콩|재료\s*제외/u,
  saying:/문구|레터링/u,send:/배송|택배/u,extra:/추가\s*요금|별도\s*비용|추가\s*비용/u,vat:/부가세|세금\s*포함/u
};
function terms(text,existing){
  const keys=Object.keys(topics).filter(k=>topics[k].test(text));
  if(!keys.length)return {flag:'',question:'',evidence:''};
  const unknown=keys.filter(k=>k==='ingredient'||!existing.split(/[,.\n]/u).some(p=>
    topics[k].test(p)&&!/[?？]|미정|협의|추후|문의|확인|모름|미확정/u.test(p)&&/포함|별도|가능|불가|무료|유료|제공|제외|금지|없음|지원/u.test(p)));
  const list=unknown.map(k=>T.topics[k]).join(', ');
  return {flag:list?fmt(T.missing,list):'',question:list?fmt(T.ask,list):'',
    evidence:existing&&unknown.length<keys.length?fmt(T.known,existing):''};
}
module.exports={T,fmt,payment,rateOK,conflicts,repeat,terms,asides,OMISSION};
