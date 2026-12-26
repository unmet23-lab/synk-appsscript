// Read-only interpretation of the published interest-registration forms.
// No customer text or email is retained in the returned metadata or summary.
const PRODUCTS=[
  {id:'topik4',label:'TOPIK 4급 온라인 반',marker:'[TOPIK 4급 온라인 반 관심 등록]',types:['LAB · 한국어 교육'],fields:['이름','지금 급수','4급이 필요한 때','토요일 시간'],optional:['값 의향'],note:'쓰기에서 어려운 점'},
  {id:'ub-academy',label:'울란바토르 한국어 학원',marker:'[울란바토르 관심 등록 · 학원]',types:['LAB · 한국어 교육'],fields:['이름','누가 적었나','학생 한국어','한국에 가려는 때','다니기 좋은 때'],note:'궁금한 점'},
  {id:'ub-consult',label:'한국 유학 상담',marker:'[울란바토르 관심 등록 · 유학 상담]',types:['PATH · 유학·취업 연계','SHIFT · 유학·취업 연계'],fields:['이름','누가 적었나','학생 한국어','한국에 가려는 때','생각하는 유학'],note:'궁금한 점'},
  // synk.im/reserve/ 앱 출시(2027년 2월) 사전예약. 관심 값은 화면의 고르기 칸에서만 오므로 다른 값이면 사람이 읽는다.
  // 솔리오는 11-30에 더했다(사전예약 쪽의 넷째 관심 칸과 솔리오 전용 쪽 /reserve/solio/ — 유호님 「솔리오 관심칸도 만들면 좋지않을까」).
  // 12-07 두 칸 판부터 사전예약 쪽은 앱을 고른다(「몽글 앱」 · 「SYNK WORLD」 · 둘 다는 두 앱). 앞서 들어온 한국어 · 유학 · 취업 등록도 계속 읽는다.
  // tally: 집계에서 관심 값마다 따로 센다(둘 다 고른 등록은 두 앱에 각각). always는 아직 등록이 없어도 0으로 보이는 값이다.
  // resubmit: 사전예약은 이메일만 모으고 답장하지 않는다(12-14 유호님 「단순한 사전예약 이메일 수집만 하고 따로 답변은 하지마」).
  // 그래서 화면(synk-reserve app.js buildBody)이 쓰는 꼴 그대로의 「다시 등록」 줄 하나는 대기로 둔다. 꼴이 다르거나 두 줄이면 사람이 읽는다.
  // 앞 이메일 자리는 화면의 validEmail과 같은 꼴만 받는다(덧붙인 글이 끼면 사람이 읽는다). 꼴만 보고 값은 어디에도 남기지 않는다.
  {id:'app-reserve',label:'SYNK 사전예약',marker:'[SYNK 사전예약]',types:['출시 소식 문의'],fields:['관심'],note:'궁금한 점',languages:['한국어','몽골어','영어'],
    values:{관심:/^(?:\(안 고름\)|(?:몽글 앱|SYNK WORLD|솔리오|한국어|유학|취업)(?: · (?:몽글 앱|SYNK WORLD|솔리오|한국어|유학|취업))*)$/},
    resubmit:/^다시 등록: 앞서 (?:같은 이메일|(?!\.)(?!.*\.\.)[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}(?<!\.)@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})로 보낸 사전예약을 고쳐 다시 보냄\(앞 등록은 버림\)$/i,
    tally:{field:'관심',always:['몽글 앱','SYNK WORLD','솔리오']}},
  // synk.im/ai/manual/ 사전예약 판(12-07). 본문은 preorder.js buildBody의 세 줄(표시 · 동의 줄 · 들어온 곳)이고 화면은 한국어뿐이다.
  // 동의 줄은 copy.js PRE_FORM.consentLine과 한 글자도 다르면 사람이 읽는다. 적는 칸이 없으므로 note도 없다.
  // strictBody: 맨 끝 빈 줄만 빼고 정확히 세 줄(표시 · 「동의: 」 줄 · 들어온 곳)이 이 순서일 때만 대기로 둔다. 빈 줄이 끼거나 순서가 바뀌면 사람이 읽는다.
  {id:'ai-manual-season1',label:'AI 매뉴얼 시즌 1 사전예약',marker:'[AI 매뉴얼 시즌 1 사전예약]',types:['출시 소식 문의'],fields:['동의'],languages:['한국어'],strictBody:true,
    values:{동의:/^출시와 시즌 1 시작 안내 회신\(사전예약 안내 v1\)$/}},
];
const LANGUAGES={한국어:'ko',몽골어:'mn',영어:'en'};
// 사전예약 화면이 보내는 관심 값은 옛 앱 이름(「몽글 앱」 · 「SYNK WORLD」) 그대로다. 그 값은 폼과 집계의 열쇠라 두고,
// 사람이 보는 화면(관리자 계기판 · 홈페이지 문의의 관심별 등록)만 이 표의 지금 이름으로 보인다(12-19). 표에 없는 값(한국어 · 유학 · 취업)은 그대로 보인다.
export const INTEREST_NAMES=Object.freeze({
  '몽글 앱':Object.freeze({key:'mongle',name:'SYNK HANGUL 365'}),
  'SYNK WORLD':Object.freeze({key:'world',name:'SYNK LEVEL'}),
  '솔리오':Object.freeze({key:'solio',name:'SYNK SOLIO'}),
});
export const interestName=label=>Object.hasOwn(INTEREST_NAMES,label)?INTEREST_NAMES[label].name:label;

// 등록 한 건을 읽는다. picked는 집계용 관심 값으로, 폼이 보내는 꼴(values)과 맞는 첫 관심 줄을 「 · 」로 나눈 것이다.
// 궁금한 점 아래에 적힌 줄은 그 사람이 쓴 글이라 고른 값으로 세지 않는다. 「(안 고름)」은 그대로 한 값이다.
function readRegistration(input){
  const message=typeof input?.message==='string'?input.message:'';
  if(input?.classification?.isTest||['test','privacy'].includes(input?.classification?.category)||
    /\[SYNK 기능 점검\s*[·-]\s*실제 문의 아님\]/.test(message)||/개인정보.{0,12}(삭제|열람|철회)|동의.{0,8}철회/.test(message))return null;
  const lines=message.split(/\r?\n/),product=PRODUCTS.find(p=>p.marker===lines[0]&&p.types.includes(input.type));
  if(!product)return null;
  const seen=new Set();let source='direct',language=null,hasNote=false,resubmitted=false,resubmitLines=0,resubmitPlain=true,unrecognized=false,inNote=false,sourceSeen=false,picked=[];
  for(const line of lines.slice(1)){
    if(!line.trim())continue;
    // 화면은 다시 등록 줄을 맨 끝에만 붙인다. 그 뒤에 다른 줄이 오면 화면이 만든 꼴이 아니다.
    if(resubmitLines&&!line.startsWith('다시 등록:'))resubmitPlain=false;
    const origin=/^들어온 곳: ([a-z0-9][a-z0-9-]{0,39}) · 화면 언어 (한국어|몽골어|영어)$/.exec(line);
    if(origin&&(product.languages||['한국어','몽골어']).includes(origin[2])){if(sourceSeen)unrecognized=true;sourceSeen=true;source=origin[1];language=LANGUAGES[origin[2]];inNote=false;continue;}
    if(line.startsWith('다시 등록:')){resubmitted=true;resubmitLines++;resubmitPlain&&=!!product.resubmit?.test(line);inNote=false;continue;}
    // note가 없는 상품은 「undefined:」 줄을 메모로 읽지 않는다.
    if(product.note&&line.startsWith(product.note+':')){hasNote||=!!line.slice(product.note.length+1).trim();inNote=true;continue;}
    if(inNote){hasNote=true;continue;}
    const field=[...product.fields,...(product.optional||[])].find(name=>line.startsWith(name+':'));
    if(field){const value=line.slice(field.length+1).trim();
      if(seen.has(field)||!value||product.values?.[field]&&!product.values[field].test(value))unrecognized=true;else if(field===product.tally?.field)picked=value.split(' · ');
      seen.add(field);continue;}
    if(product.id.startsWith('ub-')&&line.startsWith('함께 등록:')&&line.slice(6).trim())continue;
    unrecognized=true;
  }
  if(product.strictBody){
    const body=[...lines];while(body.length&&body[body.length-1]==='')body.pop();
    const field=product.fields[0],consent=body[1]?.startsWith(field+': ')?body[1].slice(field.length+2):null;
    const origin=/^들어온 곳: ([a-z0-9][a-z0-9-]{0,39}) · 화면 언어 (한국어|몽골어|영어)$/.exec(body[2]||'');
    if(body.length!==3||consent===null||!product.values[field].test(consent)||!origin||!product.languages.includes(origin[2]))unrecognized=true;
  }
  const resubmitWaits=resubmitLines===1&&resubmitPlain;
  const malformed=resubmitted&&!resubmitWaits||unrecognized||!sourceSeen||product.fields.some(field=>!seen.has(field));
  const manualReviewRequired=hasNote||malformed;
  return {registration:{productId:product.id,label:product.label,source,language,hasNote,resubmitted,waitlistOnly:!manualReviewRequired,manualReviewRequired},picked,malformed};
}

export function websiteInquiryRegistration(input){
  return readRegistration(input)?.registration??null;
}

// 출시 전에만 쓰는 준비 명단이다. 운영 응답은 집계만 반환한다. 주소는 이 호출 안에서만 비교한다.
// 기존 등록에 보낸 기록이 있어도 출시 안내인지 불명확하면 다시 보내지 않고 보류한다.
export function launchPlan(items,history=()=>null){
  const groups=new Map([...Object.values(INTEREST_NAMES).map(x=>x.key),'ai-manual-season1'].map(product=>[product,new Map()]));
  const withheld=new Set(),uncertain=new Set(),known=new Set();
  const address=s=>String(s||'').trim().toLowerCase();
  const isMail=s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  let review=0,corrected=0;
  const relevant=items.filter(r=>r.source!=='solio-app'&&!r.classification?.isTest&&r.classification?.category!=='test');
  const withdraws=r=>r.classification?.category==='privacy'||r.classification?.reviewNeeded||r.salesPurpose?.decision==='privacy'||
      /수신\s*거부|동의.{0,12}철회|등록.{0,8}취소|개인정보.{0,10}삭제|unsubscribe|do not (?:email|contact)|remove me|бүртгэл.{0,10}цуц/iu.test(r.message);
  const appGroups=Object.values(INTEREST_NAMES).map(x=>groups.get(x.key));
  const correctionAddress=r=>{
    const old=address(/^다시 등록: 앞서 (.+)로 보낸 사전예약을 고쳐 다시 보냄/mu.exec(r.message)?.[1]);
    return old==='같은 이메일'?address(r.email):old;
  };
  const ordered=relevant.filter(r=>Number.isFinite(Date.parse(r.submittedAt||r.createdAt))).sort((a,b)=>
    Date.parse(a.submittedAt||a.createdAt)-Date.parse(b.submittedAt||b.createdAt)||String(a.id).localeCompare(String(b.id)));
  for(const r of relevant)if(!Number.isFinite(Date.parse(r.submittedAt||r.createdAt))&&
    (/^\[(?:SYNK 사전예약|AI 매뉴얼 시즌 1 사전예약)\]/u.test(r.message)||withdraws(r))){
    uncertain.add(address(r.email));
    const old=correctionAddress(r);
    if(old)uncertain.add(old);
    review++;
  }
  for(const r of ordered){
    if(r.source==='solio-app'||r.classification?.isTest||r.classification?.category==='test')continue;
    const email=address(r.email);
    const old=correctionAddress(r);
    if(withdraws(r)){
      withheld.add(email);
      if(old)withheld.add(old);
      continue;
    }
    if(!/^\[(?:SYNK 사전예약|AI 매뉴얼 시즌 1 사전예약)\]/u.test(r.message))continue;
    const parsed=readRegistration(r),reg=parsed?.registration;
    const products=reg?.productId==='ai-manual-season1'?[reg.productId]:
      [...new Set((parsed?.picked||[]).map(label=>INTEREST_NAMES[label]?.key).filter(Boolean))];
    const at=Date.parse(r.submittedAt||r.createdAt);
    const noted=reg?.hasNote&&!parsed.malformed&&reg.productId==='app-reserve';
    if(!(reg?.waitlistOnly||noted)||!products.length||!isMail(email)||!Number.isFinite(at)||!r.id||
      r.consent!=='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'){
      if(old)uncertain.add(old);
      if(reg?.resubmitted)uncertain.add(email);
      review++;continue;
    }
    if(reg.resubmitted&&old){
      // 정정은 앱 신청 전체를 대체한다. 같은 주소라면 앞 선택만 보류하고, 아래에서 새 선택을 복원한다.
      const previous=appGroups.map(g=>g.get(old)).filter(Boolean);
      if(old!==email)withheld.add(old);
      if((old!==email&&!previous.length)||previous.some(p=>p.at>=at)){uncertain.add(email);review++;}
      else{
        if(old===email)for(const p of previous)p.hold=true;
        corrected++;
      }
    }
    for(const product of products){
      const group=groups.get(product);
      const prev=group.get(email);
      const record=history(r.id,product);
      if(record==='sent')known.add(product+'\0'+email);
      // 앞선 상담의 종료는 새 등록까지 취소하지 않는다. 출시 발송 기록과 철회는 중복 등록 뒤에도 유지한다.
      const dispatched=!!prev?.dispatched||!!record;
      const hold=dispatched||!['new','reviewing','replied'].includes(r.status);
      group.set(email,{rowId:r.id,language:reg.language,at,count:(prev?.count||0)+1,hold,dispatched});
    }
  }
  const candidates=[],products=[];
  for(const [product,group] of groups){
    const stat={product,unique:group.size,duplicates:0,ready:0,blocked:0,sent:0,languages:{}};
    for(const [email,entry] of group){
      stat.duplicates+=entry.count-1;
      if(known.has(product+'\0'+email)){stat.sent++;continue;}
      if(entry.hold||withheld.has(email)||uncertain.has(email)){stat.blocked++;continue;}
      candidates.push({product,rowId:entry.rowId,language:entry.language});
      stat.ready++;
      stat.languages[entry.language]=(stat.languages[entry.language]||0)+1;
    }
    products.push(stat);
  }
  return {summary:{products,review,corrected},candidates};
}

export function summarizeWebsiteRegistrations(items){
  const products=PRODUCTS.map(({id,label,tally})=>({id,label,records:0,uniqueEmails:0,duplicateRecords:0,waitlistRecords:0,needsReviewRecords:0,resubmittedRecords:0,sources:[],...(tally?{interests:[]}:{})}));
  const emails=new Map(PRODUCTS.map(({id})=>[id,new Set()])),sources=new Map(PRODUCTS.map(({id})=>[id,new Map()]));
  const tallies=new Map(PRODUCTS.filter(p=>p.tally).map(({id,tally})=>[id,new Map(tally.always.map(label=>[label,{label,records:0,emails:new Set()}]))]));
  for(const item of items||[]){
    if(item.status==='closed')continue;
    const read=readRegistration(item);if(!read)continue;
    const registration=read.registration;
    const product=products.find(p=>p.id===registration.productId),email=String(item.email||'').trim().toLowerCase();
    // A source without a usable address is not an identified registration.
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))continue;
    product.records++;emails.get(product.id).add(email);
    if(registration.waitlistOnly)product.waitlistRecords++;
    if(registration.manualReviewRequired)product.needsReviewRecords++;
    if(registration.resubmitted)product.resubmittedRecords++;
    const bySource=sources.get(product.id),entry=bySource.get(registration.source)||{source:registration.source,records:0,emails:new Set()};
    entry.records++;entry.emails.add(email);bySource.set(entry.source,entry);
    const byValue=tallies.get(product.id);
    if(byValue)for(const label of new Set(read.picked)){
      const row=byValue.get(label)||{label,records:0,emails:new Set()};row.records++;row.emails.add(email);byValue.set(label,row);
    }
  }
  for(const product of products){
    product.uniqueEmails=emails.get(product.id).size;product.duplicateRecords=product.records-product.uniqueEmails;
    product.sources=[...sources.get(product.id).values()].sort((a,b)=>a.source.localeCompare(b.source)).map(({source,records,emails})=>({source,records,uniqueEmails:emails.size}));
    if(tallies.has(product.id))product.interests=[...tallies.get(product.id).values()].map(({label,records,emails})=>({label,name:interestName(label),records,uniqueEmails:emails.size}));
  }
  return {products};
}
