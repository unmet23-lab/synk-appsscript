// PULSE 사장님/고객사 미니 CRM과 브랜드 킷(2026-12-07).
// 직원이 열람 권한을 가진 프로젝트만 고객 키(clientKey)별로 묶고, 누적 결제 · 판매 성과 · 브랜드 킷 · 다음 제안 리마인드를 관리한다.
import {PULSE_SALES_INDEX,PULSE_MARKETING_REPORTS} from './pulse-marketing.mjs';

export const PULSE_CLIENT_CRM_KIND='pulseClientCrm';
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
  const raw=clean(value,300,'가게 주소');
  if(!raw)return '';
  let parsed;
  try{parsed=new URL(raw);}catch{throw fail('가게 주소는 https://로 시작해야 해요.');}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||!parsed.hostname.includes('.')||parsed.href.length>300)throw fail('가게 주소는 https://로 시작해야 해요.');
  return parsed.href;
}

export function clientKeyOf(row){
  if(typeof row?.crmKey==='string'&&row.crmKey.trim())return row.crmKey.trim().toLowerCase().slice(0,120);
  const raw=String(row?.studio?.request?.answers?.company||row?.customerName||'').trim().toLowerCase().replace(/\s+/g,' ');
  return raw?raw.slice(0,120):`project:${row?.id||'unknown'}`;
}

function projectMinBuyers(store,projectId){
  const index=store.get(PULSE_SALES_INDEX,projectId);
  if(!object(index)||!Array.isArray(index.heads))return 0;
  let total=0;
  for(const head of index.heads){
    if(head?.kind!=='sales'||typeof head.runId!=='string')continue;
    const doc=store.get(PULSE_MARKETING_REPORTS,`${projectId}:sales:${head.runId}`);
    const buyers=doc?.report?.total?.buyers;
    if(Number.isSafeInteger(buyers)&&buyers>0)total+=buyers;
  }
  return total;
}

function projectPaidAmount(row){
  const pay=row?.studio?.request?.payment;
  if(pay?.status==='confirmed'&&Number.isSafeInteger(pay.amount)&&pay.amount>0)return pay.amount;
  return 0;
}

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

  function list(user){
    const live=liveUser(user);
    const rows=clientProjects.readableSources(live);
    const canEditSet=editableIds(live,rows);
    const groups=new Map();

    for(const row of rows){
      const key=clientKeyOf(row);
      const entry=groups.get(key)||{key,rows:[]};
      entry.rows.push(row);
      groups.set(key,entry);
    }

    const clients=[];
    for(const [clientKey,{rows:groupRows}] of groups){
      groupRows.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
      const latest=groupRows[0];
      const latestReq=latest?.studio?.request?.answers||{};
      const stored=store.get(PULSE_CLIENT_CRM_KIND,clientKey)||null;

      let activeCount=0,deliveredCount=0,totalPaidAmount=0,totalMinBuyers=0;
      const projects=groupRows.map(row=>{
        const paidAmount=projectPaidAmount(row);
        const minBuyers=projectMinBuyers(store,row.id);
        totalPaidAmount+=paidAmount;
        totalMinBuyers+=minBuyers;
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
      const savedKit=object(stored?.brandKit)?stored.brandKit:{};
      const brandKit={
        tone:savedKit.tone||autoBrandKit.tone,
        avoidWords:savedKit.avoidWords||autoBrandKit.avoidWords,
        mustInclude:savedKit.mustInclude||autoBrandKit.mustInclude,
        logoNote:savedKit.logoNote||'',
        visualNote:savedKit.visualNote||'',
      };
      const canEdit=live.role==='admin'||groupRows.some(row=>canEditSet.has(row.id));

      clients.push({
        clientKey,
        name:stored?.name||latest.customerName||latestReq.company||'',
        company:stored?.company||latestReq.company||latest.customerName||'',
        contactName:stored?.contactName||latestReq.contactName||'',
        phone:stored?.phone||latestReq.phone||'',
        email:stored?.email||latestReq.email||'',
        storeUrl:stored?.storeUrl||latestReq.pageUrl||'',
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
      clients:clients.slice(0,200),
      canWrite:live.role!=='viewer',
    };
  }

  function save(user,input){
    const live=liveUser(user);
    if(live.role==='viewer')throw fail('보기 전용 계정은 고객 메모를 저장할 수 없어요.',403);
    const ALLOWED=['clientKey','name','company','contactName','phone','email','storeUrl','brandKit','nextFollowUp','staffNote'];
    if(!object(input)||Object.keys(input).some(key=>!ALLOWED.includes(key)))throw fail('고객 CRM 입력 항목을 확인해 주세요.');

    const clientKey=clean(input.clientKey,120,'고객 키').toLowerCase();
    if(!clientKey)throw fail('고객을 찾을 수 없어요.');

    const rows=clientProjects.readableSources(live).filter(row=>clientKeyOf(row)===clientKey);
    const canEditSet=editableIds(live,rows);
    const hasEdit=live.role==='admin'||rows.some(row=>canEditSet.has(row.id));
    if(!hasEdit)throw fail('이 고객 정보를 고칠 권한이 없어요.',403);

    const existing=store.get(PULSE_CLIENT_CRM_KIND,clientKey)||{};
    const kitIn=input.brandKit===undefined?existing.brandKit||{}:input.brandKit;
    if(!object(kitIn)||Object.keys(kitIn).some(key=>!['tone','avoidWords','mustInclude','logoNote','visualNote'].includes(key)))throw fail('브랜드 킷 항목을 확인해 주세요.');
    const followIn=input.nextFollowUp===undefined?existing.nextFollowUp||{}:input.nextFollowUp;
    if(!object(followIn)||Object.keys(followIn).some(key=>!['date','note'].includes(key)))throw fail('다음 제안 일정 항목을 확인해 주세요.');

    const followDate=clean(followIn.date,10,'다음 제안 날짜');
    if(followDate&&!realDay(followDate))throw fail('다음 제안 날짜를 확인해 주세요.');

    const doc={
      clientKey,
      name:clean(input.name??existing.name,100,'고객 이름'),
      company:clean(input.company??existing.company,100,'브랜드명'),
      contactName:clean(input.contactName??existing.contactName,100,'담당자 이름'),
      phone:clean(input.phone??existing.phone,40,'연락처'),
      email:clean(input.email??existing.email,254,'이메일'),
      storeUrl:input.storeUrl!==undefined?cleanUrl(input.storeUrl):(existing.storeUrl||''),
      brandKit:{
        tone:clean(kitIn.tone,200,'브랜드 톤'),
        avoidWords:clean(kitIn.avoidWords,400,'금지어와 피할 표현',{lines:true}),
        mustInclude:clean(kitIn.mustInclude,400,'꼭 넣을 문구',{lines:true}),
        logoNote:clean(kitIn.logoNote,300,'로고 안내',{lines:true}),
        visualNote:clean(kitIn.visualNote,400,'화면과 스타일 메모',{lines:true}),
      },
      nextFollowUp:{
        date:followDate,
        note:clean(followIn.note,300,'다음 제안 메모',{lines:true}),
      },
      staffNote:clean(input.staffNote??existing.staffNote,1000,'내부 메모',{lines:true}),
      updatedAt:clock(),
      updatedBy:live.id,
    };

    store.put(PULSE_CLIENT_CRM_KIND,clientKey,doc);
    const updated=list(live).clients.find(item=>item.clientKey===clientKey)||null;
    return {client:updated};
  }

  return {list,save};
}
