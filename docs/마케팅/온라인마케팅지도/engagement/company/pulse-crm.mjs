// PULSE 사장님/고객사 미니 CRM과 브랜드 킷(2026-12-07).
// 직원이 열람 권한을 가진 프로젝트만 팀/담당 범위와 고객 키(clientKey)별로 묶고, 누적 결제 · 판매 성과 · 브랜드 킷 · 다음 제안 리마인드를 관리한다.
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

function scopeOf(row){
  // 같은 팀 일반 직원도 서로의 프로젝트를 볼 수 없으므로(client-projects.mjs allowed),
  // CRM 문서 키를 담당자(ownerId) 단위로 격리해 동명 고객 혼입과 타인 연락처 덮어쓰기를 원천 차단한다.
  // 담당자·팀 변경 시에는 client-projects.mjs save()가 단일 프로젝트 고객의 CRM 문서를 새 키로 이관한다.
  if(typeof row?.ownerId==='string'&&row.ownerId.trim()){
    return `owner:${row.ownerId.trim().toLowerCase()}`;
  }
  if(typeof row?.teamId==='string'&&row.teamId.trim())return `team:${row.teamId.trim().toLowerCase()}`;
  return `project:${row?.id||'unknown'}`;
}

const GENERIC_COMPANY_RE=/^(없음|개인|개인사업자|프리랜서|미정|기타|해당없음|해당 없음|무|none|n\/a|na|personal|individual|-)$/i;

export function legacyClientKeyOf(row,store=null){
  const scope=scopeOf(row,store);
  if(typeof row?.crmKey==='string'&&row.crmKey.trim()){
    const k=row.crmKey.trim().toLowerCase();
    return (k.includes('::')?k:`${scope}::${k}`).slice(0,160);
  }
  const raw=String(row?.studio?.request?.answers?.company||row?.customerName||'').trim().toLowerCase().replace(/\s+/g,' ');
  return `${scope}::${raw||`project:${row?.id||'unknown'}`}`.slice(0,160);
}

export function clientKeyOf(row,store=null){
  const scope=scopeOf(row,store);
  if(typeof row?.crmKey==='string'&&row.crmKey.trim()){
    const k=row.crmKey.trim().toLowerCase();
    return (k.includes('::')?k:`${scope}::${k}`).slice(0,160);
  }
  // 미검증 공개 의뢰서 초안(draft)과 회사명 없음·일반 placeholder('개인'·'없음' 등)는
  // 동명이인·타 고객사 혼입을 막기 위해 프로젝트 단위로 격리하고,
  // 확정된 회사 고객사는 기존 키 형식(scope::회사명)을 유지해 기존 저장소 데이터와 호환한다.
  const req=row?.studio?.request;
  const unverifiedDraft=Boolean(req&&req.status&&req.status!=='confirmed');
  const company=String(req?.answers?.company||'').trim().toLowerCase().replace(/\s+/g,' ');
  const validCompany=Boolean(company&&!unverifiedDraft&&!GENERIC_COMPANY_RE.test(company)&&!company.startsWith('project:'));
  return `${scope}::${validCompany?company:`project:${row?.id||'unknown'}`}`.slice(0,160);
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

function projectPaidAmount(row){
  const pay=row?.studio?.request?.payment;
  if(pay?.status==='confirmed'&&Number.isSafeInteger(pay.amount)&&pay.amount>0)return pay.amount;
  return 0;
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

  function allActiveKeyCounts(){
    const counts=new Map();
    const legacyCounts=new Map();
    for(const row of store.all('clientProjects')){
      if(!row||row?.studio?.request?.retiredAt)continue;
      const key=clientKeyOf(row,store);
      counts.set(key,(counts.get(key)||0)+1);
      const lKey=legacyClientKeyOf(row,store);
      legacyCounts.set(lKey,(legacyCounts.get(lKey)||0)+1);
    }
    return {counts,legacyCounts};
  }

  function floorRevOf(clientKey){
    const rec=store.get(PULSE_CLIENT_CRM_REV_KIND,crmRevKeyOf(clientKey));
    return Number.isSafeInteger(rec?.revision)&&rec.revision>0?rec.revision:0;
  }

  // 기존 키 형식(scope::고객명)으로 저장돼 있던 단독 고객 CRM 문서를 동명이인 충돌 없을 때만 안전하게 이어 읽는다(GA1).
  function resolveStored(clientKey,groupRows,legacyCounts){
    const direct=store.get(PULSE_CLIENT_CRM_KIND,clientKey)||null;
    if(direct)return {stored:direct,legacyKey:null};
    if(groupRows.length===1){
      const lKey=legacyClientKeyOf(groupRows[0],store);
      if(lKey&&lKey!==clientKey&&(legacyCounts.get(lKey)||0)===1){
        const legacy=store.get(PULSE_CLIENT_CRM_KIND,lKey)||null;
        if(legacy)return {stored:legacy,legacyKey:lKey};
      }
    }
    return {stored:null,legacyKey:null};
  }

  function list(user){
    const live=liveUser(user);
    const rows=readableActiveRows(live);
    const canEditSet=editableIds(live,rows);
    const {counts:keyTotals,legacyCounts}=allActiveKeyCounts();
    const groups=new Map();

    for(const row of rows){
      const key=clientKeyOf(row,store);
      const entry=groups.get(key)||{key,rows:[]};
      entry.rows.push(row);
      groups.set(key,entry);
    }

    const clients=[];
    for(const [clientKey,{rows:groupRows}] of groups){
      groupRows.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
      const latest=groupRows[0];
      const latestReq=latest?.studio?.request?.answers||{};
      // 같은 CRM 키의 모든 활성 프로젝트를 열람할 수 있는 사용자만 공유 CRM 문서를 읽고 고칠 수 있다(일부 프로젝트만 보는 검토자에게 타 고객 연락처 노출 방지).
      const hasFullScope=groupRows.length>=(keyTotals.get(clientKey)||0);
      const resolved=hasFullScope?resolveStored(clientKey,groupRows,legacyCounts):{stored:null,legacyKey:null};
      const stored=resolved.stored;

      let activeCount=0,deliveredCount=0,totalPaidAmount=0,totalMinBuyers=0;
      const projects=groupRows.map(row=>{
        const paidAmount=projectPaidAmount(row);
        const minBuyers=projectMinBuyers(store,row.id);
        totalPaidAmount+=paidAmount;
        if(minBuyers>totalMinBuyers)totalMinBuyers=minBuyers;
        if(row.stage==='delivered')deliveredCount++;
        else if(row.stage!=='archived')activeCount++;
        return {
          id:row.id,
          title:row.title||'',
          stage:row.stage||'',
          number:row.studio?.request?.number||'',
          updatedAt:row.updatedAt||row.createdAt||'',
          paidAmount,
          minBuyers,
          packageId:row.studio?.request?.answers?.package||'',
        };
      });

      const autoAvoid=[...(Array.isArray(latestReq.avoid)?latestReq.avoid:[]),latestReq.avoidNote||''].filter(Boolean).join(', ');
      const autoBrandKit={
        tone:latestReq.win||'',
        avoidWords:autoAvoid.slice(0,300),
        mustInclude:String(latestReq.screenText||'').trim().slice(0,300),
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
      const canEdit=hasFullScope&&(live.role==='admin'||groupRows.some(row=>canEditSet.has(row.id)));

      const revFloor=hasFullScope?Math.max(floorRevOf(clientKey),resolved.legacyKey?floorRevOf(resolved.legacyKey):0):0;
      const effectiveRev=Math.max(Number.isSafeInteger(stored?.revision)?stored.revision:0,revFloor);
      clients.push({
        clientKey,
        revision:effectiveRev,
        name:pickStored(stored,'name',latest.customerName||latestReq.company||''),
        company:pickStored(stored,'company',latestReq.company||latest.customerName||''),
        contactName:pickStored(stored,'contactName',latestReq.contactName||''),
        phone:pickStored(stored,'phone',latestReq.phone||''),
        email:pickStored(stored,'email',latestReq.email||''),
        storeUrl:pickStored(stored,'storeUrl',latestReq.pageUrl||''),
        brandKit,
        nextFollowUp:{
          date:stored?.nextFollowUp?.date||'',
          note:stored?.nextFollowUp?.note||'',
        },
        staffNote:stored?.staffNote||'',
        stats:{
          projectCount:groupRows.length,
          activeCount,
          deliveredCount,
          totalPaidAmount,
          totalMinBuyers,
        },
        projects,
        canEdit,
        updatedAt:stored?.updatedAt||latest.updatedAt||latest.createdAt||'',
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
    const ALLOWED=['clientKey','revision','name','company','contactName','phone','email','storeUrl','brandKit','nextFollowUp','staffNote'];
    if(!object(input)||Object.keys(input).some(key=>!ALLOWED.includes(key)))throw fail('고객 CRM 입력 항목을 확인해 주세요.');

    const clientKey=clean(input.clientKey,160,'고객 키').toLowerCase();
    if(!clientKey)throw fail('고객을 찾을 수 없어요.');

    return store.transaction(()=>{
      const rows=readableActiveRows(live).filter(row=>clientKeyOf(row,store)===clientKey);
      if(!rows.length)throw fail('이 고객 정보를 고칠 권한이 없어요.',403);
      const {counts:keyTotals,legacyCounts}=allActiveKeyCounts();
      const totalOnKey=keyTotals.get(clientKey)||0;
      if(rows.length<totalOnKey)throw fail('이 고객 정보를 고칠 권한이 없어요.',403);
      const canEditSet=editableIds(live,rows);
      const hasEdit=live.role==='admin'||rows.some(row=>canEditSet.has(row.id));
      if(!hasEdit)throw fail('이 고객 정보를 고칠 권한이 없어요.',403);

      const {stored:existing,legacyKey}=resolveStored(clientKey,rows,legacyCounts);
      const revFloor=Math.max(floorRevOf(clientKey),legacyKey?floorRevOf(legacyKey):0);
      const currentRev=Math.max(Number.isSafeInteger(existing?.revision)?existing.revision:0,revFloor);
      if(!Number.isSafeInteger(input.revision)||input.revision<0)throw fail('고객 CRM 판 번호를 확인해 주세요.');
      if(input.revision!==currentRev)throw fail('그사이 다른 창에서 고객 정보를 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.',409);

      rows.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
      const latestReq=rows[0]?.studio?.request?.answers||{};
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
        const autoUrl=typeof latestReq.pageUrl==='string'?latestReq.pageUrl.trim():'';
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
        ...(input.contactName!==undefined?persistIfEdited('contactName',clean(input.contactName,100,'담당자 이름'),latestReq.contactName):(Object.hasOwn(prev,'contactName')?{contactName:prev.contactName}:{})),
        ...(input.phone!==undefined?persistIfEdited('phone',clean(input.phone,40,'연락처'),latestReq.phone):(Object.hasOwn(prev,'phone')?{phone:prev.phone}:{})),
        ...(input.email!==undefined?persistIfEdited('email',clean(input.email,254,'이메일'),latestReq.email):(Object.hasOwn(prev,'email')?{email:prev.email}:{})),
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
      if(legacyKey&&legacyKey!==clientKey){
        store.remove(PULSE_CLIENT_CRM_KIND,legacyKey);
        const lRevKey=crmRevKeyOf(legacyKey);
        const lFloor=store.get(PULSE_CLIENT_CRM_REV_KIND,lRevKey)?.revision||0;
        store.put(PULSE_CLIENT_CRM_REV_KIND,lRevKey,{revision:Math.max(currentRev,Number.isSafeInteger(lFloor)?lFloor:0)+1,updatedAt:nextDoc.updatedAt});
      }
      const updated=list(live).clients.find(item=>item.clientKey===clientKey)||null;
      if(typeof onCommit==='function')onCommit({client:updated,auditId});
      return {client:updated};
    });
  }

  return {list,save};
}
