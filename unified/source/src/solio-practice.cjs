'use strict';
// Pure, local interpretation of a first job. Only the seller supplies a rate.
const C=require('./solio-design-common.cjs');
const Offer=require('./solio-offer.cjs');
const {types,topics,text:t}=require('./solio-practice-text.cjs');
function check(ok,code='VALUE'){if(!ok)throw C.fail(code)}
function exact(value,names){
  check(value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===names.length&&names.every(n=>Object.hasOwn(value,n)));
}
function line(v,size,multi=false){
  if(multi&&typeof v==='string')v=v.replace(/[\p{Zl}\p{Zp}]/gu,'\n').replace(/\p{Cf}/gu,'');
  check(typeof v==='string'&&v.length<=size&&v.isWellFormed()&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(multi?v.replace(/[\t\r\n]/g,''):v));
  C.assertNoSecret(v);
  return v.trim().normalize('NFC');
}
const aliases={
  unit:['단위','계산 단위','unit'],
  brand:['상호','회사명','상호명','업체명','브랜드','브랜드명','가게명','brand','company','business name'],
  industry:['업종','분야','업태','업종명','industry','sector'],
  product:['상품','품목','상품명','주요 상품','서비스명','서비스','제품','제품명','product','service'],
  price:['단가','기준 단가','판매가','금액','단가(원)','가격','요금','price','unit price'],
  target:['고객','대상','주요 고객','주요 고객층','고객층','대상 고객','타깃','target','audience']
};
const names=new Map(Object.entries(aliases).flatMap(([k,all])=>all.map(s=>[s.replace(/\s/g,''),k])));
const nameOf=s=>names.get(s.replace(/[\s*#-]/g,'').toLowerCase());
const cleanPrice=s=>{
  const m=s.match(/^(?:₩\s*)?([1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3})+)\s*(만)?\s*원?$/u);
  if(!m)return null;
  const price=Number(m[1].replace(/,/g,''))*(m[2]?10000:1);
  return price>0&&price<=1e9?price:null;
};
function csv(row){
  const cells=[];let q=false,value='';
  for(let i=0;i<row.length;i++){
    const c=row[i];
    if(c==='"'){
      if(q&&row[i+1]==='"'){value+='"';i++}else q=!q;
    }else if((c===','||c==='\t')&&!q){cells.push(value.trim());value=''}
    else value+=c;
  }
  if(q)return [];
  return [...cells,value.trim()];
}
function parse(cmd){
  exact(cmd,['op','text']);
  const text=line(cmd.text,8000,true);
  check(text);
  const entries={unit:new Set(),brand:new Set(),industry:new Set(),product:new Set(),price:new Set(),target:new Set()};
  const conflicts=new Set();
  function apply(k,v){
    if(!k||!v)return;
    if(k==='price')v=cleanPrice(v);
    if(!v||String(v).length>64||typeof v==='string'&&/^[=+@]|https?:\/\/|\S+@\S+\.\S+|01[016789][- .]?\d{3,4}[- .]?\d{4}/iu.test(v)){conflicts.add(k);return}
    entries[k].add(v);
    if(entries[k].size>1)conflicts.add(k);
  }
  const rows=text.split(/[\r\n]+/).filter(s=>s.trim());
  const keys=csv(rows[0]).map(nameOf);
  if(keys.filter(Boolean).length>=2){
    for(const row of rows.slice(1)){
      const values=csv(row);
      if(keys.length!==values.length){keys.filter(Boolean).forEach(k=>conflicts.add(k));continue}
      keys.forEach((k,i)=>apply(k,values[i]));
    }
  }else{
    for(const row of rows){
      const fields=row.replace(/[|;·,/](?=\s*([^|;·,/:\n=：\t]{1,28})[:=：\t])/gu,(sep,label)=>nameOf(label)?'\n':sep);
      for(const field of fields.split('\n')){
        const pair=field.match(/^\s*([^:=：\t]{1,28})[:=：\t]\s*(.*)$/);
        if(pair){apply(nameOf(pair[1]),pair[2].trim());continue}
        const parts=csv(field);
        if(parts.length===2&&nameOf(parts[0]))apply(nameOf(parts[0]),parts[1]);
      }
    }
  }

  const profile={},missing=[];
  const unit=!conflicts.has('unit')&&entries.unit.size===1?[...entries.unit][0]:'';
  delete entries.unit;conflicts.delete('unit');
  for(const k of Object.keys(entries)){
    profile[k]=!conflicts.has(k)&&entries[k].size===1?[...entries[k]][0]:k==='price'?null:'';
    if(!profile[k])missing.push(k);
  }
  return {profile,missing,conflicts:[...conflicts],...(unit&&measure(unit)?{unit}:{})};
}
function day(s){
  return typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
}
const one=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
const measure=u=>/^[가-힣a-zA-Z]{1,8}$/u.test(u)&&!['원','만원','년','월','시','분'].includes(u);
const toneOK=s=>['plain','polite','warm'].includes(s);
function category(industry,product){
  const direct=types.find(x=>x.industry===industry);
  if(direct)return direct;
  // Only explicit industry names and specific, unambiguous aliases infer a rate unit.
  const hits=types.filter(x=>x.aliases.split('|').some(term=>{
    if(industry)return industry.toLowerCase()===term.toLowerCase();
    return product===term||['케이크','꽃다발','도시락','영상','번역','통역','사진','영어 회화'].includes(term)&&product.endsWith(' '+term);
  }));
  return hits.length===1?hits[0]:null;
}
const commonUnits=new Set([...types.map(x=>x.unit),'건','회차','세션','마리','부','인','팀','분량','개월','달','대','통','상자','팩','봉','평','박스','시간','장','인분','시간대','분','일','회']);
// Classify spans on the original string. No deletion may turn a second
// quantity into the only quantity. A typed total is an explicit choice.
function interpret(text,unit,manual,product=''){
  const repeated=Offer.repeat(text,unit,product);
  if(repeated)return {...repeated,qty:manual===null||manual===repeated.qty?repeated.qty:null,dates:new Set(),changes:new Set(),ambiguous:true};
  if(unit!=='대')text=text.replace(/주차\s*(?:가능\s*)?몇\s*대/gu,' ');
  const dates=new Set(),changes=new Set(),amounts=[];
  const used=Array(text.length);
  let partialDate=false,uncertain=false,budget=false;
  const scan=(re,kind,visit)=>{
    for(const m of text.matchAll(re)){
      const start=m.index,end=start+m[0].length;
      if(used.slice(start,end).some(Boolean))continue;
      if(visit&&visit(m,start,end)===false)continue;
      used.fill(kind,start,end);
    }
  };
  const until=()=>{partialDate=true};
  scan(/(?<!\d)(?:0\d{1,2}[ .-]\d{3,4}[ .-]\d{4}|1[568]\d{2}-\d{4})(?!\d)/gu,'contact');
  const dateToken=m=>{dates.add([m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-'))};
  scan(/(?<!\d)(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/gu,'date',dateToken);
  scan(/(?<!\d)(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/gu,'date',dateToken);
  // A calendar month may refer to an earlier purchase. Never infer a day
  // from the next count. With a typed total, ask about timing separately.
  let monthOnly=false;
  scan(/(?<!\d)\d{4}\s*년\s*\d{1,2}\s*월/gu,'month',()=>{
    monthOnly=true;if(manual===null)uncertain=true;
  });
  scan(/(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d/gu,'clock');
  scan(/[가-힣]+(?:동|로|길|리|동\d+가|로\d+길)\s+\d{1,5}-\d+(?=$|[,.\s]|번지|에서|으로|로|에)/gu,'address',(m,i,end)=>
    !/^\s*(?:개|편|회|시간|장|박|대|명|건|인분|권|벌|종|쪽|세트|점)/u.test(text.slice(end)));
  scan(/(?:평점|리뷰|별점|만족도)\s*\d+(?:\.\d+)?\s*점|(?:평점|리뷰|별점|만족도|버전|배속|배율|규격|윈도우|모델명|모델|[A-Za-z]+)(?:은|는|이|가)?\s*(?:v\s*)?\d+\.\d+(?=\s|이고|인\s|$)/giu,'spec');
  scan(/(?:구독자|조회수|팔로워)(?:은|는|이|가)?\s*\d+(?:\.\d+)?(?:만|천|억)(?:명|회)?(?!원)/gu,'audience');
  scan(/(?<![\d.])\d+(?:\.\d+)?\s*(?:인치|배속|배율|cm|mm|GB|TB|kg|센티미터|해상도|픽셀)/giu,'spec');
  scan(/(?:[A-Za-z]+|아이폰|갤럭시)\d+(?:만)?(?=$|\s|[.,])/gu,'model');
  scan(/(?:₩\s*)?\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*(?:만|천|억)(?=에|이|으|까|이하|미만|\s|$)/gu,'budget',()=>{budget=true});
  scan(/\d{1,2}\s*월\s*\d{1,2}\s*일|(?<![\d.,])\d{1,2}\s*\/\s*\d{1,2}(?!\d)|(?<![\d.,])\d{1,2}\s*\.\s*\d{1,2}(?=\s*(?:마감|까지|납기|배송|촬영|예정|부터|에|로))/gu,'partial',until);
  scan(/(?:\d+\s*(?:일|주|시간)|하루|이틀|사흘)\s*(?:이내|내로|내|안에|뒤|후|까지)|\d+\s*일(?:에|자|날|부터|로\s*예약)|(?<![가-힣])(?:(?:금주|차주)\s*(?=까지|마감|희망|중|안에|납기|납품|로|에|월요일|화요일|수요일|목요일|금요일|토요일|일요일|가능|예정)|(?:다음\s*주|내일|모레|이번\s*주)(?=$|[^가-힣]|까지|마감|희망|에|로|중|안에))|\d+\s*주(?:간|동안)/gu,'deadline',until);
  scan(/(?:수정 횟수|수정|시안 변경)(?:은|는|을|를)?\s*[:：]?\s*(\d{1,5})\s*(?:회|번)|(\d{1,5})\s*(?:회|번)\s*(?:까지\s*)?수정/gu,'change',m=>{changes.add(Number(m[1]||m[2]))});
  scan(/(\d+)\s*박\s*(\d+)\s*일/gu,'length',(m,start)=>{
    if(Number(m[1])+1!==Number(m[2]))return false;
    if(['박','일'].includes(unit))amounts.push({n:Number(m[unit==='박'?1:2]),u:unit,start});
  });
  if(!['분','명','인','인분'].includes(unit))scan(/\d+\s*분(?=$|[\s,.?!]|짜리|으로|으로만|만|로|정도|길이|분량|영상|내외)/gu,'duration');
  // A self-introduction can distinguish an age from equipment when billed in another unit.
  if(unit!=='대')scan(/(?<!\d)[1-9]0\s*대\s*(?:대상|(?:직장인|학생|주부|회사원|자영업자|프리랜서)(?:입니다|인데|이고|예요))(?=\s|[.,!?]|$)/gu,'age');
  const units=[...new Set([...commonUnits,unit].filter(Boolean))].sort((a,b)=>b.length-a.length).join('|');
  const suffix=/^(?:$|[^가-힣]|씩|만|도|의|에|당|과|와|은|는|이|가|을|를|로|으로|부터|까지|에서|정도|짜리|분량|기준|하고|또는|더|견적|가격|신청|요청|부탁|주문|가능|필요|원해|입니다|인데|예요|이요|요|나|랑|이나|이랑|쯤)/u;
  const recurrent=/(?:일주일|하루|(?<![가-힣])(?:주|월|달|개월|매주|매일|매달|매월|격주|주당|한달))\s*(?:에|마다|당)?\s*$/u;
  scan(new RegExp('([0-9][0-9,.]*)\\s*('+units+')','gu'),'quantity',(m,start,end)=>{
    const n=/^(?:[1-9]\d{0,3}|1,000)$/.test(m[1])?Number(m[1].replace(',','')):0;
    const prev=text.slice(0,start),next=text.slice(end);
    if(!suffix.test(next)||!n||m[2]==='대'&&n%10===0&&n>=10&&n<100&&
        !(unit==='대'&&product&&(prev.trimEnd().endsWith(product)||/수량\s*변경\s*$/u.test(prev))&&
          !/^\s*(?:대상|학생|청소년|아이|미만|이상|이하|분들|인데|입니다|직장인|고객|남성|여성)/u.test(next))||
      /[-−~〜～–—]\s*$/u.test(prev)||recurrent.test(prev)||/^씩/u.test(next)){
      uncertain=true;return;
    }
    amounts.push({n,u:m[2],start});
  });
  // A bare number, an unknown unit or a second count cannot silently disappear.
  scan(/\d+/gu,'unclassified',()=>{uncertain=true});
  if(new RegExp('(?:^|[^가-힣])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|서너|몇)\\s*(?:'+units+'|판|묶음|팩|켤레)(?:$|[^가-힣]|랑|나|와|과|만|도|을|를|이|로|씩|에)','u').test(text))uncertain=true;
  const periodic=/(?<![가-힣])(?:매주|매일|매달|매월|격주|주당|달마다|월마다|주마다|날마다|월별|주별|월간)/u;
  if(amounts.length&&periodic.test(text.replace(/(?:매일|매주)\s*(?:쓰는|사용하는|쓰던|사용하던)\s/gu,' ')))uncertain=true;
  const typed=manual!==null;
  const single=amounts.length===1&&!uncertain;
  const mismatch=amounts.some(a=>a.u!==unit)&&(!typed||single);
  const conflict=typed&&single&&amounts[0].n!==manual;
  const qty=conflict||mismatch?null:typed?manual:single?amounts[0].n:null;
  return {dates,changes,partialDate,monthOnly,budget,qty,mismatch,explicit:single,ambiguous:uncertain||amounts.length>0};
}
// Resolve the purpose before letting a count become a new offer. Keep policy
// questions and an explicitly separate order distinct from a pending request.
function intent(raw,unit=''){
  // Keep the boundary of the numeral 한. Quantity changes still need 한개,
  // but 주문 한 개 alone must not turn into the past participle 주문한.
  let s=raw.normalize('NFKC')
    .replace(/(결제|예약|구매|주문|의뢰|신청|입금|접수)\s+한\s*(?=번|달|개|건|회|명|시간|주|분|장|편)/gu,'$1#한')
    .replace(/\s+/gu,'');
  s=s.replace(/(?:지난번|이전|예전|저번)(?:건|주문)(?:은|을)?(?:취소|환불)(?:했고|됐고|완료했고)[,.]?(?=(?:이번에)?새로)/gu,'');
  const policy=/(?:취소|환불)(?:및|와|과|\/|·)?(?:취소|환불)?(?:가능기한|수수료|규정|정책|기준|약관|위약금|규칙|(?:하면|할경우)(?=[^.!?]{0,20}(?:규정|기한|얼마|위약금|수수료|비용|공제|기간|어떻게|언제|불이익|전액|패널티|페널티)))/gu;
  const previousOffer=/(?:기존|지난번|이전|보내주|받은|발급한|주셨)[^?!.]{0,28}견적|견적(?:의|을)?(?:취소|환불)(?:수수료|위약금)/u.test(s);
  const freshQuote=/견적|새로주문|신규주문/u.test(s)&&!previousOffer&&!/이미|지난번|받은|기존|발급한|보내주/u.test(s);
  let asksPolicy=false;
  s=s.replace(policy,(phrase,start,full)=>{
    const rest=full.slice(start+phrase.length);
    // Capture the speaker's request before dropping the policy phrase.
    // "처리되나요" asks about the rule, "처리해 주실 수 있나요" asks the seller to act.
    const action=rest.match(/^(?:대로|에?따라(?:서)?|에?맞게|에?맞춰(?:서)?|기준으로|(?:을|를)?(?:적용해(?:서)?|빼고|제외하고|공제하고|확인(?:했고|했으니|했습니다[,.]?|했어요[,.]?|하고)))(?:바로|지금|우선|그대로|즉시)?((?:결제|카드|입금)?취소|환불)?(?:처리|진행)?(?:해주|해주세요|해줘|부탁|요청|바랍니다|바랄게요)/u);
    if(action)return action[1]||phrase.slice(0,2);
    asksPolicy=true;
    return '';
  });
  // With -게, tense belongs to the following verb. Only suppress the
  // discrepancy signal for prospective terms, never a completed charge.
  const termsQuestion=/(?:총액|수량|상품|가격|금액|내용)(?:이|가)?(?:달라지(?:면|나요|나|는지|는건가|는거(?:예요|에요|죠|지요|야|니|냐|겠)|죠|겠)|달라집니까|달라질|달라진다면|달라져(?:도|서도)|다르(?:면|다면|죠|나요|나|겠|거나)|다릅니까|다를|다른가|틀리(?:면|다면|나요)|틀릴|(?:다르게|달라지게)(?=(?:(?:책정|적용|산정|계산|결정|변경)?(?:되(?:나요|는지|는건가요|죠)|될까요|됩니까)|나오(?:나요|는지|는건가요|죠)|나올까요|나옵니까)))/gu;
  const whyDifference=/(?:왜|어째서)(?:총액|수량|상품|가격|금액|내용)(?:이|가)?(?:다르|다릅|달라|틀)|(?:총액|수량|상품|가격|금액|내용)(?:이|가)?(?:왜|어째서)(?:다르|다릅|달라|틀)/u.test(s);
  // Even a conditional price question about a previous transaction isn't
  // permission to issue a new quote. Never preempt an explicit request.
  const repair=/수리(?:문의|견적|의뢰|비용|가격|가능)/u.test(s)&&!/(?:수리|접수|결제|구매)(?:후|완료|했|받|맡)|다시|또고장/u.test(s);
  const priorTerms=previousOffer||(!repair&&/구매한(?!도)/u.test(s))||/받은|이미|청구된|(?:주문|의뢰|예약|접수|신청|결제|입금)한(?!도)|기존|지난번|저번|보내주|발급한|주셨|주문했던|구매했던/u.test(s);
  const priorQuestion=priorTerms&&termsQuestion.test(s);
  s=s.replace(termsQuestion,'');
  s=s.replace(/부품(?:을)?바꾸기전에|(?:작업|제작|납품)(?:후에?|뒤에?)(?:문구|내용|사진|글)(?:를|을)?(?:직접)?바꿀수있/gu,'');
  const hits=[];
  const add=(tag,re)=>{if(re.test(s)&&!hits.includes(tag))hits.push(tag)};
  add('refund',/환불|환급|카드취소|결제취소|돈돌려|입금취소/u);
  add('cancel',/취소|철회|해지|예약빼|그만둘|주문안할|없던걸로/u);
  add('receipt',/영수증|거래명세|세금계산서|증빙|재발급|현금영수/u);
  add('status',/진행상|진척|진행률|어디까지|현황|언제오|언제도착|언제쯤되|아직안|배송조회|배송(?:이)?(?:됐|되었|완료|시작|중|언제|출발|보내)|언제받|도착했|보내셨|이미신청|(?:주문|의뢰|예약|접수|신청|결제|입금)(?:한(?!도)|해놓|드렸|해뒀|내역)|송장|입금확인|결제했|결제완료|주문했|발송됐|왔나요|예약했|접수됐/u);
  if(!repair)add('status',/구매한/u);
  add('balance',/잔금|잔액|정산해|미수금|나머지금|남은(?:결제|대금|금액|돈)|(?:선입금|선금|예약금|계약금|입금)(?:은|을|만)?(?:이미|먼저)?(?:보냈|드렸|했|완료|송금)/u);
  if(whyDifference)hits.push('issue');
  if(!repair)add('issue',/파손|망가|불량|찌그러|깨졌|깨져|훼손|불만|불편했|문제있|오배송|누락|잘못왔|잘못됐|항의|분실|고장났|못받았|반품|교환해|(?:배송|응답|답장|발송|처리)(?:이|가)?(?:늦|지연)|(?:연락|답변|답장)(?:이|을)?(?:없|안)|(?:주문|제품|상품|수량|옵션)(?:이|가)?빠졌|(?:총액|수량|상품|가격|금액|내용)(?:이|가)?(?:다르|다릅|틀|잘못|달라)|문제가있|이상해요|불편해|불쾌|실망했|받지못/u);
  // 「지난번 영상은 자막이 빠졌어요」처럼 지난 작업에서 빠진 것을 말하면 불편 사항이다(12-16 독립 검수 core6 CA1)
  if(!repair)add('issue',Offer.OMISSION);
  // 「2편이 아니라 3편으로」처럼 거래 단위가 붙은 수만 바꾼 말은 품목 교체가 아니라 수량 변경이다. 조사(이, 가, 은, 는)가 붙어도 같다.
  // 단위가 다른 수(「납기 10일 말고 15일로」)는 보지 않는다(12-17 재개 핵심 검수 카본 A2, Fable CA8). 앞뒤 수는 editMatches()가 맞춰 본다.
  if(unit){
    const u=unit.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
    const swap=new RegExp('[0-9]+'+u+'(?:이|가|은|는)?(?:말고|아니라|아니고)[0-9]+'+u,'u');
    if(swap.test(s)){if(!hits.includes('quantity'))hits.push('quantity');s=s.replace(swap,' ');}
  }
  add('product',/말고|아니라|다른(?:상|제|품|것|종류|메뉴|서비스)|다른걸로|교체해|필요없|빼고대신|대신에|(?:품목|상품|제품|메뉴)(?:을|를)?(?:바꾸|변경|교체)/u);
  add('quantity',/(?:수량|개수|갯수|분량)(?:을|를|만)?(?:추가|변경|바꾸|늘|줄|수정)|(?:하나|한개|한번|둘|두개|[0-9]+[가-힣]{0,3})더추가|하나더|(?:하나|한개|한장|한건|한편)(?:만)?(?:빼|더|덜)|줄이고|추가요(?!금|청)|줄일|줄여|늘려|늘릴|추가할게/u);
  if(!hits.includes('product')&&!hits.includes('quantity'))add('change',/변경|바꾸|바꿔|바꿀|바꾼|(?:일정|기한|납기|예약|날짜|시간)(?:을|를)?(?:옮|미루|조정|당기|늦추)|미뤄|연기해|재견적|정정|고쳐|추가주문/u);
  // A policy question and a change of terms together require review.
  // A separate price request may include a general policy question.
  if(asksPolicy)return hits.length||previousOffer||priorQuestion?'other':freshQuote?'new':'policy';
  if(!hits.length)return priorQuestion?'other':'new';
  const needsStatus=/진행상|진척|진행률|어디까지|현황|언제|도착|배송조회|배송됐|발송됐|송장|입금확인|보내셨|(?<!다르게나)(?<!달라지게나)왔나요|접수됐/u.test(s);
  const keys=hits.filter(k=>!(k==='status'&&(hits.length>1||priorQuestion)&&!needsStatus||k==='cancel'&&hits.includes('refund')&&/(?:카드|결제|입금)취소/u.test(s)));
  return keys.length===1?keys[0]:'other';
}
const uncertainEdits=/수정\s*(?:\d{1,3}\s*[~–-]\s*\d{1,3}\s*(?:회|번)|무제한)/u;
function quote(cmd,rates=[]){
  exact(cmd,['op','brand','industry','product','price','qty','unit','tone','terms','inquiry']);
  const brand=line(cmd.brand,64),product=line(cmd.product,64),industry=line(cmd.industry,64);
  const terms=line(cmd.terms,240),inquiry=line(cmd.inquiry,1200,true);
  check(![terms,brand,industry,product].some(x=>/(?:01[016789][- .]?\d{3,4}[- .]?\d{4}|\S+@\S+\.\S+|https?:\/\/)/iu.test(x)));
  const chosen=line(cmd.unit,8);
  const {tone,price}=cmd;
  check((!chosen||measure(chosen))&&toneOK(tone)&&(price===null||one(price,1e9))&&(cmd.qty===null||one(cmd.qty,1000)));
  const type=category(industry,product);
  const fill=(s,data)=>s.replace(/\{(\w+)\}/g,(_,k)=>data[k]);
  const flags=[],questions=[];
  const warn=(message,prompt)=>{flags.push(message);if(prompt&&!questions.includes(prompt))questions.push(prompt)};
  const unit=chosen||type?.unit||'';
  const billing=Offer.payment(inquiry);
  let kind=intent(inquiry,unit);
  if(billing&&kind==='new')kind='issue';
  const copy=require('./solio-journey-text.cjs');
  const label=copy[kind];
  // 결제 문의가 아니면 작업 누락과 파일 전달을 따로 짚는다. 결제 문의면 원래 내역 확인이 먼저다
  const notes=billing?{flags:[],replies:[]}:Offer.asides(inquiry);
  if(kind!=='new'){
    const reply=[billing&&!['cancel','refund','receipt'].includes(kind)?Offer.T.contract:copy.reply[kind],...notes.replies].join('\n');
    let date='',revisions=null,formula='',ambiguousRequest=false;
    if(!billing&&['change','product','quantity'].includes(kind)){
      const x=interpret(inquiry,unit,null,product);
      if(!x.partialDate&&x.dates.size===1&&day([...x.dates][0]))date=[...x.dates][0];
      if(x.changes.size===1&&[...x.changes][0]<=100)revisions=[...x.changes][0];
      formula=x.formula||'';
      ambiguousRequest=Boolean(x.partialDate||x.dates.size&&!date||x.changes.size&&revisions===null||
        uncertainEdits.test(inquiry));
    }
    return {kind,label,industry:industry||type?.industry||'',unit,qty:null,price,total:null,date,revisions,formula,ambiguousRequest,
      flags:[kind==='policy'?copy.policyNote:copy.guard,...notes.flags],questions:[reply],ready:false,quote:reply,reply,intro:''};
  }
  const {dates,changes,partialDate,monthOnly,budget,qty,mismatch,ambiguous,explicit,formula}=interpret(inquiry,unit,cmd.qty,product);
  const date=!partialDate&&dates.size===1&&day([...dates][0])?[...dates][0]:'';
  const revisions=changes.size===1&&[...changes][0]<=100?[...changes][0]:null;
  if(!product)warn(t.missingProduct);
  else if(!Offer.rateOK(rates,cmd,unit))warn(Offer.T.checkRate,Offer.T.product);
  else if((explicit||cmd.qty===null||rates.length||formula)&&Offer.conflicts(inquiry,product,unit)&&!(unit==='대'&&/수리/u.test(inquiry)&&/노트북|컴퓨터|아이폰/u.test(inquiry))&&(rates.length||!type||type.unit===unit||!['대','인분'].includes(unit)))warn(Offer.T.product,Offer.T.product);
  if(!unit)warn(t.unknownUnit,t.askUnit);
  if(mismatch)warn(t.unitMismatch,t.askUnit);
  if(!one(qty,1000))warn(ambiguous?t.quantityConflict:t.qtyMissing,unit?fill(t.askQty,{unit}):t.askUnit);
  if(!price)warn(t.amountMissing,t.noRate);
  if(budget||/₩|할인|부가세\s*(?:포함|별도)|예산|단가\s*[:=]?\s*\d/u.test(inquiry))warn(t.uncertainPrice,t.amountCheck);
  if(dates.size&&!date||partialDate)warn(t.invalidDate,t.askSchedule);
  else if(monthOnly&&!date)questions.push(t.askSchedule);
  if(changes.size&&revisions===null||uncertainEdits.test(inquiry))warn(t.revisionConflict,t.askRevision);
  const ready=flags.length===0,total=ready?price*qty:null;
  const data={brand,product,qty,unit,terms,date,count:revisions,price:price?.toLocaleString('ko-KR')+'원',total:total?.toLocaleString('ko-KR')+'원'};
  // Specific replies are prewritten. Never echo the inquiry or infer the seller's approval.
  const topic=type&&topics[type.industry];
  const addressed=topic&&topic.tokens.split('|').some(group=>group.split('&').every(word=>inquiry.includes(word)));
  const extra=Offer.terms(inquiry,terms);
  if(extra.question)questions.push(extra.question);
  if(addressed&&!extra.evidence&&(!extra.question||topic.tokens.split('|')[0].split('&').every(w=>inquiry.includes(w))))questions.push(topic.reply);
  else if(!extra.question&&!extra.evidence&&(type||!questions.length))questions.push(type?.question||t.generic);
  if(!ready&&!questions.length)questions.push(product?t.generic:Offer.T.product);
  if(extra.flag)flags.push(extra.flag);
  // 곁말은 견적을 막지 않는다. 판매자가 볼 표시와 답장 끝의 한 줄로만 남긴다
  flags.push(...notes.flags);questions.push(...notes.replies);
  const conditions=[ready&&formula,date?fill(t.date,data):'',revisions!==null?fill(t.revisions,data):'',ready&&terms?fill(t.neutralTerms,data):''].filter(Boolean);
  const clarification=questions.join(' ');
  const answer=ready?fill(brand?t[tone==='plain'?'reply':tone]:t.noReply,data):'';
  return {kind,label,industry:industry||type?.industry||'',unit,qty,price,total,date,revisions,questions,flags,ready,formula:formula||'',
    quote:ready?[fill(brand?t.quote:t.unbranded,data),...conditions].join('\n'):clarification,
    reply:[answer,...conditions,clarification].filter(Boolean).join('\n'),
    intro:ready?fill(brand?t.intro:t.noIntro,data):clarification};
}
// A manual replacement is allowed only when an explicit count in the
// inquiry agrees. The plain quote path still supports confirmed totals.
function editMatches(cmd,unit,prior=null){
  let raw=line(cmd.inquiry,1200,true);
  if(prior&&prior.product===cmd.product&&unit===prior.unit){
    const rename=new RegExp('(?<![0-9.,~-])([1-9][0-9]{0,3})\\s*'+unit+'(?:이|가|은|는)?\\s*(?:말고|아니고|아니라)\\s*(?=[1-9][0-9]{0,3}\\s*'+unit+')','u');
    const change=raw.match(rename);
    if(change){
      if(+change[1]!==prior.qty)return false;
      raw=raw.replace(rename,' ');
    }
  }
  const auto=interpret(raw,unit,null,cmd.product);
  return !Offer.conflicts(raw,cmd.product,unit)&&(!auto.ambiguous||auto.qty===cmd.qty)&&!auto.mismatch&&!auto.budget;
}
module.exports={parse,quote,check,exact,line,measure,one,toneOK,day,editMatches};

