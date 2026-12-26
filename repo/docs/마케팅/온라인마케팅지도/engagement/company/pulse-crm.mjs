// PULSE 사장님/고객사 미니 CRM과 브랜드 킷(2026-12-07).
// 각 프로젝트마다 독립된 CRM 기록(project:<id>)을 관리해 담당자 이관·의뢰 확정·동명이인·90일 정리 시
// 고객 정보 섞임이나 메모 유실을 원천 차단한다(2026-12-07 유호님 승인).
// 선택 기능(pulse-marketing.mjs) 파일이 빠진 배포에서도 서버가 정상 기동하도록 저장소 kind 상수만 로컬에 둔다.
import {createHash,randomUUID} from 'node:crypto';
const PULSE_SALES_INDEX='pulseSalesIndex';
const PULSE_MARKETING_REPORTS='pulseMarketingReports';

export const PULSE_CLIENT_CRM_KIND='pulseClientCrm';
export const PULSE_CLIENT_CRM_REV_KIND='pulseClientCrmRev';
export const crmRevKeyOf=clientKey=>createHash('sha256').update(String(clientKey||''),'utf8').digest('hex');

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const realDay=day=>{if(typeof day!=='string'||!DAY.test(day))return false;const ms=Date.parse(day+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===day;};
const BLOCKED=new RegExp('['+[[0x00,0x09],[0x0b,0x1f],[0x7f,0x9f],[0x2028,0x2029],[0x202a,0x202e],[0x2066,0x2069]].map(([from,to])=>String.fromCharCode(from)+'-'+String.fromCharCode(to)).join('')+']');

function clean(value,max,label,{lines=false}={}){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string'||!value.isWellFormed()||BLOCKED.test(value)||(!lines&&value.includes('\n'))||[...value.trim()].length>max)throw fail(`${label} 값을 확인해 주세요.`);
  return value.trim();
}
function cleanUrl(value){
  const raw=clean(value,1000,'가게 주소');
  if(!raw)return '';
  let parsed;
  try{parsed=new URL(raw);}catch{throw fail('가게 주소는 https:// 또는 http://로 시작해야 해요.');}
  if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password||!parsed.hostname.includes('.')||parsed.href.length>1000)throw fail('가게 주소는 https:// 또는 http://로 시작해야 해요.');
  return parsed.href;
}

// 프로젝트마다 불변 고유 키(project:<id>)를 사용해 담당자 이관·상태 변경·동명 상호에서도 CRM이 절대 흔들리거나 섞이지 않는다.
export function clientKeyOf(row){
  return `project:${String(row?.id||'unknown').trim().toLowerCase()}`.slice(0,160);
}

// 같은 프로젝트의 여러 판매 리포트(월별 · 영상별) 사이에는 중복 구매자를 식별할 정보가 없으므로,
// "최소 구매자" 하한이 과대 계상되지 않도록 각 리포트의 구매자 수 가운데 최댓값을 취한다.
function projectMinBuyers(store,projectId){
  const index=store.get(PULSE_SALES_INDEX,projectId);
  if(!object(index)||index.projectId!==projectId||!Array.isArray(index.heads))return 0;
  let best=0;
  for(const head of index.heads){
    if(head?.kind!=='sales'||typeof head.runId!=='string')continue;
    const doc=store.get(PULSE_MARKETING_REPORTS,`${projectId}:sales:${head.runId}`);
    const report=doc?.report;
    const buyers=report?.total?.buyers;
    if(Number.isSafeInteger(buyers)&&buyers>best)best=buyers;
  }
  return best;
}

export function derivedCrmFields(row){
  const reqObj=row?.studio?.request||{};
  const req=reqObj.answers||{};
  const reqContact=object(reqObj.contact)?reqObj.contact:{};
  const answeredEmail=typeof req.email==='string'?req.email.trim():'';
  const contactEmailRaw=typeof reqContact.email==='string'?reqContact.email.trim():'';
  const contactStale=Boolean(contactEmailRaw&&reqContact.basedOn!==undefined&&reqContact.basedOn!==answeredEmail);
  const rawContact=typeof row?.contact==='string'?row.contact.trim():'';
  const emailFromRow=(rawContact.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)||[])[0]||'';
  const contactNoEmail=emailFromRow?rawContact.replace(emailFromRow,''):rawContact;
  // 국제번호(+국가코드) 후보 전체를 순회해 유효한 번호(8~15자리)를 찾고, UTC+09 같은 짧은 '+' 표기는 건너뛴다(r4 GA1/GA7).
  // 6자리 이상 '+'로 시작한 숫자 덩어리만 국내·fallback 탐색과 이름 정리에서 제외해 '+82'·'+44' 잘림과 과장 번호 이름 유입을 막는다.
  const validPhoneDigits=s=>{const n=s.replace(/\D/g,'').length;return n>=8&&n<=15;};
  const intlRe=/(?<![+\d])(?:\(\+\d{1,3}\)|\+\d{1,3})(?:[\s.-]*(?:\(\d{1,4}\)|\d{1,7})){1,6}(?![\s.-]*\d)/g;
  const phoneIntl=[...contactNoEmail.matchAll(intlRe)].map(m=>m[0].trim()).find(validPhoneDigits)||'';
  const stripLongPlusRuns=s=>s.replace(/(?:\(\+\d{1,3}\)|\+\d{1,3})(?:[\s().-]*\d+)+/g,m=>m.replace(/\D/g,'').length>=6?' ':m);
  const noPlusRuns=stripLongPlusRuns(contactNoEmail);
  const domesticRaw=(noPlusRuns.match(/(?<![+\d])(?:\d{1,3}[\s.-]+)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)/)||[])[0]?.trim()||'';
  const fallbackRaw=(noPlusRuns.match(/(?<![+\d])[\d(][\d\s().-]{7,18}\d(?!\d)/)||[])[0]?.trim()||'';
  const phoneFromRow=phoneIntl||(validPhoneDigits(domesticRaw)?domesticRaw:'')||(validPhoneDigits(fallbackRaw)?fallbackRaw:'');
  let nameFromRow='';
  if(!req.contactName&&rawContact){
    const cleaned=stripLongPlusRuns(rawContact
      .replace(emailFromRow,'')
      .replace(phoneFromRow,''))
      .replace(/(?<![A-Za-z0-9])\(\+\d{1,3}\)/g,' ')
      .replace(/(?<![가-힣a-z])[\d(][\d\s().-]{5,}\d/gi,' ')
      .replace(/[·|/,()]+/g,' ')
      .replace(/\s+/g,' ')
      .trim();
    if(cleaned&&cleaned.length<=40)nameFromRow=cleaned;
  }
  const email=(!contactStale&&contactEmailRaw)||answeredEmail||emailFromRow;
  const phone=(typeof req.phone==='string'?req.phone.trim():'')||phoneFromRow;
  const contactName=(typeof req.contactName==='string'?req.contactName.trim():'')||nameFromRow;
  const name=typeof row?.customerName==='string'&&row.customerName.trim()?row.customerName.trim():(typeof req.company==='string'?req.company.trim():'');
  const company=(typeof req.company==='string'&&req.company.trim()?req.company.trim():'')||name;
  const storeUrl=typeof req.pageUrl==='string'?req.pageUrl.trim():'';
  const autoAvoid=[...(Array.isArray(req.avoid)?req.avoid:[]),req.avoidNote||''].filter(Boolean).join(', ');
  const clip=(s,n)=>[...String(s||'').trim()].slice(0,n).join('');
  const tone=clip(String(req.win||'').replace(/[\r\n]+/g,' '),200);
  const avoidWords=clip(autoAvoid,300);
  const mustInclude=clip(String(req.screenText||''),300);
  return {name,company,contactName,phone,email,storeUrl,tone,avoidWords,mustInclude};
}

export function crmSourceTag(row){
  return createHash('sha256').update(JSON.stringify(derivedCrmFields(row)),'utf8').digest('hex').slice(0,16);
}

export function bumpCrmRevIfContactChanged(store,prevRow,nextRow,at){
  if(!store||!prevRow||!nextRow)return false;
  if(crmSourceTag(prevRow)===crmSourceTag(nextRow))return false;
  const key=clientKeyOf(nextRow);
  const revId=crmRevKeyOf(key);
  const existingCrm=store.get(PULSE_CLIENT_CRM_KIND,key);
  const floorRec=store.get(PULSE_CLIENT_CRM_REV_KIND,revId);
  const current=Math.max(
    Number.isSafeInteger(existingCrm?.revision)?existingCrm.revision:0,
    Number.isSafeInteger(floorRec?.revision)?floorRec.revision:0,
  );
  store.put(PULSE_CLIENT_CRM_REV_KIND,revId,{revision:current+1,updatedAt:at||new Date().toISOString()});
  return true;
}

function projectPaidInfo(row){
  const pay=row?.studio?.request?.payment;
  if(pay?.status!=='confirmed')return {amount:0,unpriced:false};
  if(Number.isSafeInteger(pay.amount)&&pay.amount>0)return {amount:pay.amount,unpriced:false};
  return {amount:0,unpriced:true};
}

const pickStored=(obj,key,fallback)=>obj&&Object.hasOwn(obj,key)&&typeof obj[key]==='string'?obj[key]:fallback;

export function createPulseCrm({store,clientProjects,clock=()=>new Date().toISOString()}){
  if(!store||!clientProjects)throw new TypeError('CRM 저장소와 프로젝트 서비스가 필요해요.');

  function liveUser(user){
    const live=store.get('users',user?.id);
    if(!live?.active)throw fail('먼저 로그인해 주세요.',401);
    return live;
  }

  function editableIds(user,rows){
    const set=new Set();
    for(const row of rows){
      try{clientProjects.project(user,row.id,true);set.add(row.id);}catch{}
    }
    return set;
  }

  function readableActiveRows(live){
    return clientProjects.readableSources(live).filter(row=>!row?.studio?.request?.retiredAt);
  }

  function floorRevOf(clientKey){
    const rec=store.get(PULSE_CLIENT_CRM_REV_KIND,crmRevKeyOf(clientKey));
    return Number.isSafeInteger(rec?.revision)&&rec.revision>0?rec.revision:0;
  }

  function list(user){
    const live=liveUser(user);
    const rows=readableActiveRows(live);
    const canEditSet=editableIds(live,rows);

    const clients=[];
    for(const row of rows){
      const clientKey=clientKeyOf(row);
      const req=row?.studio?.request?.answers||{};
      const derived=derivedCrmFields(row);
      const sourceTag=crmSourceTag(row);
      const stored=store.get(PULSE_CLIENT_CRM_KIND,clientKey)||null;
      const paidInfo=projectPaidInfo(row);
      const paidAmount=paidInfo.amount;
      const paidUnpriced=paidInfo.unpriced;
      const minBuyers=projectMinBuyers(store,row.id);
      const deliveredCount=row.stage==='delivered'?1:0;
      const activeCount=row.stage!=='delivered'&&row.stage!=='archived'?1:0;
      const paidLabel=paidAmount>0?`${paidAmount.toLocaleString('ko-KR')}원`:paidUnpriced?'금액 없음':'0원';
      const projectEntry={
        id:row.id,
        title:row.title||'',
        stage:row.stage||'',
        number:row.studio?.request?.number||'',
        updatedAt:row.updatedAt||row.createdAt||'',
        paidAmount,
        paidUnpriced,
        paidLabel,
        minBuyers,
        packageId:req.package||'',
      };

      const autoBrandKit={
        tone:derived.tone,
        avoidWords:derived.avoidWords,
        mustInclude:derived.mustInclude,
        logoNote:'',
        visualNote:'',
      };
      const savedKit=object(stored?.brandKit)?stored.brandKit:null;
      const brandKit={
        tone:pickStored(savedKit,'tone',autoBrandKit.tone),
        avoidWords:pickStored(savedKit,'avoidWords',autoBrandKit.avoidWords),
        mustInclude:pickStored(savedKit,'mustInclude',autoBrandKit.mustInclude),
        logoNote:pickStored(savedKit,'logoNote',''),
        visualNote:pickStored(savedKit,'visualNote',''),
      };
      const canEdit=canEditSet.has(row.id);
      const effectiveRev=Math.max(Number.isSafeInteger(stored?.revision)?stored.revision:0,floorRevOf(clientKey));

      clients.push({
        clientKey,
        revision:effectiveRev,
        sourceTag,
        name:pickStored(stored,'name',derived.name),
        company:pickStored(stored,'company',derived.company),
        contactName:pickStored(stored,'contactName',derived.contactName),
        phone:pickStored(stored,'phone',derived.phone),
        email:pickStored(stored,'email',derived.email),
        storeUrl:pickStored(stored,'storeUrl',derived.storeUrl),
        brandKit,
        nextFollowUp:{
          date:stored?.nextFollowUp?.date||'',
          note:stored?.nextFollowUp?.note||'',
        },
        staffNote:stored?.staffNote||'',
        stats:{
          projectCount:1,
          activeCount,
          deliveredCount,
          totalPaidAmount:paidAmount,
          unpricedPaidCount:paidUnpriced?1:0,
          totalMinBuyers:minBuyers,
        },
        projects:[projectEntry],
        canEdit,
        updatedAt:stored?.updatedAt||row.updatedAt||row.createdAt||'',
      });
    }

    clients.sort((a,b)=>{
      const followA=a.nextFollowUp.date?1:0,followB=b.nextFollowUp.date?1:0;
      return (b.stats.activeCount>0)-(a.stats.activeCount>0)
        ||(followB-followA)
        ||String(b.updatedAt||'').localeCompare(String(a.updatedAt||''));
    });

    return {
      clients,
      canWrite:live.role!=='viewer',
    };
  }

  function save(user,input,{onCommit=null}={}){
    const live=liveUser(user);
    if(live.role==='viewer')throw fail('보기 전용 계정은 고객 메모를 저장할 수 없어요.',403);
    const ALLOWED=['clientKey','revision','expectedSourceTag','name','company','contactName','phone','email','storeUrl','brandKit','nextFollowUp','staffNote'];
    if(!object(input)||Object.keys(input).some(key=>!ALLOWED.includes(key)))throw fail('고객 CRM 입력 항목을 확인해 주세요.');

    const clientKey=clean(input.clientKey,160,'고객 키').toLowerCase();
    if(!clientKey)throw fail('고객을 찾을 수 없어요.');
    if(input.expectedSourceTag!==undefined&&(typeof input.expectedSourceTag!=='string'||!/^[a-f0-9]{16}$/i.test(input.expectedSourceTag)))throw fail('고객 원본 확인 값을 확인해 주세요.');

    return store.transaction(()=>{
      const row=readableActiveRows(live).find(item=>clientKeyOf(item)===clientKey);
      if(!row)throw fail('이 고객 정보를 고칠 권한이 없어요.',403);
      try{clientProjects.project(live,row.id,true);}catch(err){if(err?.status===409)throw err;throw fail('이 고객 정보를 고칠 권한이 없어요.',403);}

      const existing=store.get(PULSE_CLIENT_CRM_KIND,clientKey)||null;
      const currentRev=Math.max(Number.isSafeInteger(existing?.revision)?existing.revision:0,floorRevOf(clientKey));
      if(!Number.isSafeInteger(input.revision)||input.revision<0)throw fail('고객 CRM 판 번호를 확인해 주세요.');
      if(input.revision!==currentRev)throw fail('그사이 다른 창에서 고객 정보를 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.',409);
      const liveSourceTag=crmSourceTag(row);
      if(input.expectedSourceTag!==undefined&&input.expectedSourceTag.toLowerCase()!==liveSourceTag){
        throw fail('그사이 프로젝트 연락처나 의뢰서 정보가 바뀌었어요. 새로 불러온 뒤 다시 저장해 주세요.',409);
      }

      const derived=derivedCrmFields(row);
      const prev=existing||{};
      const kitIn=input.brandKit===undefined?prev.brandKit||{}:input.brandKit;
      if(!object(kitIn)||Object.keys(kitIn).some(key=>!['tone','avoidWords','mustInclude','logoNote','visualNote'].includes(key)))throw fail('브랜드 킷 항목을 확인해 주세요.');
      const followIn=input.nextFollowUp===undefined?{}:input.nextFollowUp;
      if(!object(followIn)||Object.keys(followIn).some(key=>!['date','note'].includes(key)))throw fail('다음 제안 일정 항목을 확인해 주세요.');

      const followDate=Object.hasOwn(followIn,'date')?clean(followIn.date,10,'다음 제안 날짜'):(prev.nextFollowUp?.date||'');
      if(followDate&&!realDay(followDate))throw fail('다음 제안 날짜를 확인해 주세요.');
      const followNote=Object.hasOwn(followIn,'note')?clean(followIn.note,300,'다음 제안 메모',{lines:true}):(prev.nextFollowUp?.note||'');

      // 의뢰서에서 자동 채워진 연락처·이메일·담당자·가게 주소를 직원이 직접 고치지 않고 리마인드만 저장한 경우,
      // CRM 문서에 사본을 복제하지 않는다(제작 전 의뢰 90일 정리 시 연락처가 CRM에 남는 것을 방지).
      const persistIfEdited=(fieldKey,cleanedVal,reqDefault)=>{
        if(Object.hasOwn(prev,fieldKey))return {[fieldKey]:cleanedVal};
        const autoVal=typeof reqDefault==='string'?reqDefault.trim():'';
        if(cleanedVal===autoVal)return {};
        return {[fieldKey]:cleanedVal};
      };

      const persistStoreUrl=()=>{
        if(input.storeUrl===undefined)return Object.hasOwn(prev,'storeUrl')?{storeUrl:prev.storeUrl}:{};
        const rawUrl=typeof input.storeUrl==='string'?input.storeUrl.trim():'';
        const autoUrl=derived.storeUrl;
        if(!Object.hasOwn(prev,'storeUrl')&&rawUrl===autoUrl)return {};
        return {storeUrl:cleanUrl(input.storeUrl)};
      };

      const auditId=typeof prev.auditId==='string'&&prev.auditId?prev.auditId:randomUUID();
      const nextDoc={
        clientKey,
        auditId,
        revision:currentRev+1,
        ...(input.name!==undefined?{name:clean(input.name,100,'고객 이름')}:(Object.hasOwn(prev,'name')?{name:prev.name}:{})),
        ...(input.company!==undefined?{company:clean(input.company,100,'브랜드명')}:(Object.hasOwn(prev,'company')?{company:prev.company}:{})),
        ...(input.contactName!==undefined?persistIfEdited('contactName',clean(input.contactName,100,'담당자 이름'),derived.contactName):(Object.hasOwn(prev,'contactName')?{contactName:prev.contactName}:{})),
        ...(input.phone!==undefined?persistIfEdited('phone',clean(input.phone,40,'연락처'),derived.phone):(Object.hasOwn(prev,'phone')?{phone:prev.phone}:{})),
        ...(input.email!==undefined?persistIfEdited('email',clean(input.email,254,'이메일'),derived.email):(Object.hasOwn(prev,'email')?{email:prev.email}:{})),
        ...persistStoreUrl(),
        brandKit:{
          ...(kitIn.tone!==undefined?{tone:clean(kitIn.tone,200,'브랜드 톤')}:(Object.hasOwn(prev.brandKit||{},'tone')?{tone:prev.brandKit.tone}:{})),
          ...(kitIn.avoidWords!==undefined?{avoidWords:clean(kitIn.avoidWords,400,'금지어와 피할 표현',{lines:true})}:(Object.hasOwn(prev.brandKit||{},'avoidWords')?{avoidWords:prev.brandKit.avoidWords}:{})),
          ...(kitIn.mustInclude!==undefined?{mustInclude:clean(kitIn.mustInclude,400,'꼭 넣을 문구',{lines:true})}:(Object.hasOwn(prev.brandKit||{},'mustInclude')?{mustInclude:prev.brandKit.mustInclude}:{})),
          ...(kitIn.logoNote!==undefined?{logoNote:clean(kitIn.logoNote,300,'로고 안내',{lines:true})}:(Object.hasOwn(prev.brandKit||{},'logoNote')?{logoNote:prev.brandKit.logoNote}:{})),
          ...(kitIn.visualNote!==undefined?{visualNote:clean(kitIn.visualNote,400,'화면과 스타일 메모',{lines:true})}:(Object.hasOwn(prev.brandKit||{},'visualNote')?{visualNote:prev.brandKit.visualNote}:{})),
        },
        nextFollowUp:{
          date:followDate,
          note:followNote,
        },
        staffNote:clean(input.staffNote??prev.staffNote,1000,'내부 메모',{lines:true}),
        updatedAt:clock(),
        updatedBy:live.id,
      };

      store.put(PULSE_CLIENT_CRM_KIND,clientKey,nextDoc);
      const updated=list(live).clients.find(item=>item.clientKey===clientKey)||null;
      if(typeof onCommit==='function')onCommit({client:updated,auditId});
      return {client:updated};
    });
  }

  return {list,save};
}
