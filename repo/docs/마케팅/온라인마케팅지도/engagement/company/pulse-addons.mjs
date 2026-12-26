// PULSE 납품 후 마케팅 추가 서비스 요청 및 진행 관리(2026-12-07).
// pulse-people-requests.mjs와 같은 확장 액션 구조로 프로젝트 문서(studio.addons)에 저장한다.
// 고객은 영상 시안/납품/제작 확정 단계에서 원클릭으로 추가 서비스를 요청하거나 진행 전 취소할 수 있고,
// 직원은 검토 · 견적 · 진행 · 완료 · 닫힘 상태와 안내 메모, 금액을 갱신한다.
import {randomUUID} from 'node:crypto';
import {applyInlineTranslations,inlineObject} from './pulse-translations.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

export const ADDON_CATALOG=Object.freeze([
  Object.freeze({
    id:'sales-tracking',
    name:'무료 판매 추적 세팅',
    badge:'판매 추적',
    summary:'스마트스토어와 자사몰 전용 링크를 만들어 한 달 뒤 판매 숫자를 함께 봐 드려요.',
    priceHint:'무료 포함',
  }),
  Object.freeze({
    id:'detail-boost',
    name:'상세페이지 상단 전환 보강',
    badge:'전환 보강',
    summary:'영상을 보고 들어온 손님이 바로 구매하도록 핵심 장면 GIF와 첫 문구를 맞춰 드려요.',
    priceHint:'협의 안내',
  }),
  Object.freeze({
    id:'influencer-spread',
    name:'인플루언서 채널 확산',
    badge:'채널 확산',
    summary:'완성된 영상을 업종에 잘 맞는 크리에이터 채널에 실어 더 많은 분께 보여 드려요.',
    priceHint:'채널별 안내',
  }),
  Object.freeze({
    id:'monthly-hooks',
    name:'월간 숏폼 훅 변형과 성과 점검',
    badge:'월간 관리',
    summary:'반응 좋은 영상의 앞 3초 변형본을 매달 만들고 판매 숫자를 함께 점검해요.',
    priceHint:'월간 협의',
  }),
  Object.freeze({
    id:'goods-print-kit',
    name:'실물 굿즈와 패키지 마스터 키트',
    badge:'굿즈 인쇄',
    summary:'컵홀더, 택배 박스, 스티커 인쇄소에서 반려되지 않도록 1도 단색 스탬프 실루엣, 칼선 SVG와 300DPI 인쇄판을 함께 드려요.',
    priceHint:'협의 안내',
  }),
  Object.freeze({
    id:'cs-sticker-pack',
    name:'CS와 SNS 전용 브랜드 스티커 12종 팩',
    badge:'고객 접점',
    summary:'카카오톡 채널, 네이버 톡톡, 채널톡과 인스타 스토리에 바로 쓰는 12가지 상황 투명 스티커와 움직이는 GIF를 제작해 드려요.',
    priceHint:'협의 안내',
  }),
  Object.freeze({
    id:'ai-compliance-kit',
    name:'가상인물 광고 표시 가이드',
    badge:'광고 표시',
    summary:'인물이 나오는 동안 곁에 두는 「AI 가상인물」 표시 디자인, 바로 붙여 넣는 표시 문구, 메타와 유튜브, 네이버, 쿠팡 점검표를 함께 드려요.',
    priceHint:'협의 안내',
  }),
  Object.freeze({
    id:'global-localization-pack',
    name:'영, 일, 중 다국어 현지화 캠페인 팩',
    badge:'해외 진출',
    summary:'승인된 전속 모델이나 대표님 얼굴 그대로 영어, 일본어, 중국어 원어민 음성과 현지 문구, 해외몰 상세 카피까지 한 번에 확장해 드려요.',
    priceHint:'언어별 안내',
  }),
  Object.freeze({
    id:'brand-rulebook-tuning',
    name:'브랜드 모델 운영 룰북과 30일 튜닝 보장',
    badge:'품질 관리',
    summary:'외주와 새 담당자에게 10초 만에 넘기는 Do와 Don\'t 룰북 한 장과 첫 집행 30일 안 실제 반응 반영 1회 무료 튜닝을 묶어 드려요.',
    priceHint:'협의 안내',
  }),
]);
export const ADDON_IDS=Object.freeze(ADDON_CATALOG.map(item=>item.id));
export const ADDON_STATUSES=Object.freeze(['sent','reviewing','quoted','active','done','closed']);
export const ADDON_OPEN=Object.freeze(['sent','reviewing','quoted','active']);
const CUSTOMER_CANCEL=['sent','reviewing','quoted'];
const STAFF_NEXT=['reviewing','quoted','active','done','closed'];
export const ADDON_LIMITS=Object.freeze({requests:20,open:4,trail:20});
// 다음에 숫자 볼 날(P1-3): 판매 추적과 월간 점검은 진행을 시작하면 한 달 뒤(한국 날짜)로 날을 잡고 담당자가 고칠 수 있다.
// 그날이 되면 담당자 일감(client-workflow)과 손님 메일(pulse-mail numbers_day)이 저절로 선다. 손님 방에도 그 날을 보인다.
export const ADDON_CHECKED=Object.freeze(['sales-tracking','monthly-hooks']);
export const ADDON_CHECK_DAYS=30;
export const addonDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(Date.parse(value+'T00:00:00Z')).toISOString().slice(0,10)===value?value:'';
export const addonToday=at=>new Date(Date.parse(at)+9*3600000).toISOString().slice(0,10);
const laterDay=(day,days)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
// 「오늘부터 1년 안」의 끝 날(195 검수 GB5): 날 수가 아니라 달력으로 다음 해 같은 날을 센다. 2월 29일의 1년 뒤는 2월 28일이다.
const yearLater=day=>{const [y,m,d]=day.split('-').map(Number),next=new Date(Date.UTC(y+1,m-1,d));return (next.getUTCMonth()===m-1?next:new Date(Date.UTC(y+1,m,0))).toISOString().slice(0,10);};
// 이 요청의 숫자 볼 날: 잡아 둔 날이 있으면 그 날이고, 이 칸이 생기기 전에 시작한 요청은 시작한 날(없으면 기록의 첫 진행 줄)부터 한 달 뒤다(재검수 GC4).
// 담당자 일감, 손님 메일, 손님 방, 담당자 칸이 모두 이 값을 읽는다. 메모만 고쳐 저장해도 오늘부터 다시 세지 않는다.
// 시작한 때: 적어 둔 시각이 먼저이고, 없으면 기록의 첫 진행 줄이다. 옛 기록은 그 줄의 kind나 status 가운데 한쪽에만 적혀 있다(195 핵심 검수 GB1).
const startedFrom=item=>item?.startedAt||(Array.isArray(item?.trail)?item.trail:[]).find(entry=>(entry?.kind==='active'||entry?.status==='active')&&Number.isFinite(Date.parse(entry.at)))?.at||'';
export function addonCheckDate(item){
  const day=addonDay(item?.checkDate);if(day||item?.status!=='active'||!ADDON_CHECKED.includes(item.addonId))return day;
  const from=startedFrom(item);
  return typeof from==='string'&&Number.isFinite(Date.parse(from))?laterDay(addonToday(from),ADDON_CHECK_DAYS):'';
}
// 지금 숫자 볼 날이 된 진행 중 요청(날이 지났어도 담당자가 새 날을 잡거나 끝낼 때까지 남는다).
// 지금 상태로 바뀐 때: 기록 끝에서 거슬러 같은 상태가 이어진 첫 줄이다(메모만 고친 저장도 같은 상태의 줄을 남긴다). 그 앞에 다른 상태의 줄이 없으면 모르는 것으로 본다.
export const addonStatusSince=item=>{let since='';for(const entry of [...(Array.isArray(item?.trail)?item.trail:[])].reverse()){if((entry?.kind||entry?.status)!==item.status)return since;since=String(entry?.at||'');}return '';};
export const addonCheckDue=(item,today)=>{const day=item?.status==='active'&&ADDON_CHECKED.includes(item.addonId)?addonCheckDate(item):'';return !!day&&day<=today;};

const FIELDS={
  addon_request:['addonId','note','storeUrl'],
  addon_cancel:['requestId','why'],
  addon_update:['requestId','status','staffNote','amount','translation','checkDate'],
};
const CUSTOMER_ONLY=['addon_request','addon_cancel'];
export const addonActions=action=>Object.hasOwn(FIELDS,action)?FIELDS[action]:undefined;

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const BLOCKED=new RegExp('['+[[0x00,0x09],[0x0b,0x1f],[0x7f,0x9f],[0x2028,0x2029],[0x202a,0x202e],[0x2066,0x2069]].map(([from,to])=>String.fromCharCode(from)+'-'+String.fromCharCode(to)).join('')+']');

function text(value,max,message,{lines=false}={}){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string'||!value.isWellFormed()||BLOCKED.test(value)||(!lines&&value.includes('\n'))||[...value.trim()].length>max)throw fail(message);
  return value.trim();
}
function storeUrlOf(value){
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||!value.isWellFormed()||BLOCKED.test(value)||value.includes('\n'))throw fail('가게 주소는 https://로 시작해야 해요.');
  const raw=value.trim();
  if(!raw)return '';
  if(raw.length>1000)throw fail('가게 주소는 1000자 아래로 적어 주세요.');
  let parsed;
  try{parsed=new URL(raw);}catch{throw fail('가게 주소는 https://로 시작해야 해요.');}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||!parsed.hostname.includes('.'))throw fail('가게 주소는 https://로 시작해야 해요.');
  if(parsed.href.length>1000)throw fail('가게 주소는 1000자 아래로 적어 주세요.');
  return parsed.href;
}
function amountOf(value){
  if(value===undefined)return undefined;
  if(value===null||value==='')return null;
  if(!Number.isSafeInteger(value)||(value!==0&&(value<10000||value>100000000)))throw fail('금액은 0원 또는 1만 원에서 1억 원 사이의 원 단위 숫자로 적어 주세요.');
  return value;
}

export const addonsOf=studio=>object(studio?.addons)&&Array.isArray(studio.addons.requests)?studio.addons.requests:[];
const catalogById=id=>ADDON_CATALOG.find(item=>item.id===id)||null;
// 요청에는 보낸 날의 상품 이름이 남는다. 지금 파는 상품이면 지금 이름으로 보여 주고, 목록에서 빠진 상품만 남은 이름을 쓴다(저장된 기록은 고치지 않는다).
const namedNow=item=>{const name=catalogById(item?.addonId)?.name;return name&&name!==item.name?{...item,name}:item;};
export const openAddonRequests=studio=>addonsOf(studio).filter(item=>ADDON_OPEN.includes(item?.status)).map(namedNow);
const trail=(item,kind,by,at)=>[...(Array.isArray(item.trail)?item.trail:[]),{kind,at,by}].slice(-ADDON_LIMITS.trail);

function find(studio,requestId){
  if(typeof requestId!=='string'||!UUID.test(requestId))throw fail('추가 서비스 요청을 찾지 못했어요. 새로 불러와 주세요.',404);
  const list=addonsOf(studio),at=list.findIndex(item=>item?.id===requestId);
  if(at<0)throw fail('추가 서비스 요청을 찾지 못했어요. 새로 불러와 주세요.',404);
  return {list,at,item:list[at]};
}
function canRequestAddon(studio,row){
  if(row.stage==='archived')return false;
  if((row.versions||[]).length>0)return true;
  if(['delivered','producing'].includes(row.stage))return true;
  if(studio?.request?.payment?.status==='confirmed')return true;
  return false;
}

export function applyAddonAction({studio,row,input,staff,stamp,locale='ko'}){
  const action=input.action,now=stamp.at,by=staff?'staff':'customer';
  if(CUSTOMER_ONLY.includes(action)&&staff)throw fail('고객 화면에서만 할 수 있어요.',403);
  if(!CUSTOMER_ONLY.includes(action)&&!staff)throw fail('담당자 화면에서만 할 수 있어요.',403);
  const save=list=>{studio.addons={schemaVersion:1,requests:list};};

  if(action==='addon_request'){
    if(!canRequestAddon(studio,row))throw fail('제작이 시작되거나 시안이 나온 뒤에 추가 서비스를 요청할 수 있어요.',409);
    const meta=catalogById(input.addonId);
    if(!meta)throw fail('요청할 추가 서비스를 다시 골라 주세요.');
    const list=addonsOf(studio),open=list.filter(item=>ADDON_OPEN.includes(item?.status));
    if(open.some(item=>item.addonId===meta.id))throw fail('이미 요청해 둔 추가 서비스예요. 담당자 안내를 기다려 주세요.',409);
    if(open.length>=ADDON_LIMITS.open)throw fail('진행 중인 추가 서비스 요청이 가득 찼어요. 담당자에게 알려 주세요.',409);
    if(list.length>=ADDON_LIMITS.requests)throw fail('이 프로젝트의 추가 서비스 기록이 가득 찼어요. 담당자에게 알려 주세요.',409);
    const note=text(input.note,500,'요청 메모를 확인해 주세요.',{lines:true});
    const storeUrl=storeUrlOf(input.storeUrl);
    save([...list,{
      id:randomUUID(),
      addonId:meta.id,
      name:meta.name,
      status:'sent',
      note,
      storeUrl,
      amount:meta.id==='sales-tracking'?0:null,
      staffNote:'',
      at:now,
      updatedAt:now,
      updatedBy:null,
      closed:null,
      trail:[{kind:'sent',at:now,by}],
    }]);
    return;
  }

  const {list,at,item}=find(studio,input.requestId);
  const put=next=>{const copy=[...list];copy[at]={...next,updatedAt:now};save(copy);};

  const hasStarted=entry=>!!(entry?.startedAt||entry?.status==='active'||(Array.isArray(entry?.trail)&&entry.trail.some(tr=>tr?.kind==='active'||tr?.status==='active')));

  if(action==='addon_cancel'){
    if(!CUSTOMER_CANCEL.includes(item.status)||hasStarted(item))throw fail('이미 진행 중이거나 끝난 요청은 직접 취소할 수 없어요. 담당자에게 알려 주세요.',409);
    const why=text(input.why,300,'취소 이유를 확인해 주세요.');
    put({...item,status:'closed',closed:{by,why,at:now,from:item.status},trail:trail(item,'closed',by,now)});
    return;
  }

  if(action==='addon_update'){
    if(['done','closed'].includes(item.status))throw fail('이미 끝났거나 닫힌 추가 서비스 요청이에요.',409);
    if(!STAFF_NEXT.includes(input.status))throw fail('바꿀 진행 상태를 확인해 주세요.');
    if(hasStarted(item)&&['reviewing','quoted'].includes(input.status))throw fail('이미 진행 중인 요청은 검토 · 견적 단계로 되돌릴 수 없어요.',409);
    const staffNote=input.staffNote===undefined?item.staffNote||'':text(input.staffNote,500,'안내 메모를 확인해 주세요.',{lines:true});
    const parsedAmount=amountOf(input.amount);
    if(item.addonId==='sales-tracking'&&parsedAmount!==undefined&&parsedAmount!==null&&parsedAmount!==0)throw fail('무료 판매 추적 세팅은 금액을 0원으로만 둘 수 있어요.');
    const amount=item.addonId==='sales-tracking'?0:(parsedAmount===undefined?(item.amount??null):parsedAmount);
    // 숫자 볼 날: 적어 보냈으면 그 날(바꾼 날은 오늘부터 1년 안), 판매 추적 · 월간 점검을 진행으로 바꿀 때 날이 없으면 한 달 뒤.
    let checkDate=addonCheckDate(item);
    if(input.checkDate!==undefined&&input.checkDate!==null&&input.checkDate!==''){
      if(!ADDON_CHECKED.includes(item.addonId))throw fail('숫자 볼 날은 판매 추적과 월간 점검에만 잡을 수 있어요.');
      const day=addonDay(input.checkDate),today=addonToday(now);
      if(!day)throw fail('숫자 볼 날을 달력에 있는 날로 골라 주세요.');
      if(day!==checkDate&&(day<today||day>yearLater(today)))throw fail('숫자 볼 날은 오늘부터 1년 안으로 골라 주세요.');
      checkDate=day;
    }
    // 처음 진행으로 바꿀 때(GB3): 검토 · 견적 중에 잡아 둔 날이 이미 지났으면 굳히지 않고 날이 없을 때처럼 시작한 날부터 한 달 뒤로 잡는다(직원 칸은 잡아 둔 날을 그대로 다시 보낸다).
    if(ADDON_CHECKED.includes(item.addonId)&&input.status==='active'&&!hasStarted(item)&&checkDate&&checkDate<addonToday(now))checkDate='';
    if(ADDON_CHECKED.includes(item.addonId)&&input.status==='active'&&!checkDate)checkDate=laterDay(addonToday(now),ADDON_CHECK_DAYS);
    applyInlineTranslations(studio,[{key:`addon:${item.id}:staffNote`,source:staffNote,max:500,text:inlineObject(input.translation,['staffNote']).staffNote}],{locale,stamp});
    const next={
      ...item,
      status:input.status,
      ...(input.status==='active'&&!item.startedAt?{startedAt:startedFrom(item)||now}:{}),
      staffNote,
      amount,
      ...(checkDate?{checkDate}:{}),
      updatedBy:stamp.authorName||'담당자',
      closed:input.status==='closed'?{by,why:staffNote,at:now,from:item.status}:item.closed,
      trail:trail(item,input.status,by,now),
    };
    put(next);
    return;
  }
  throw fail('추가 서비스 요청을 확인해 주세요.');
}

export function addonRequestsView(studio,{staff=false}={}){
  // 카탈로그 밖 저장 요청(GA1·GA3)도 직원·고객 보기 모두 유지해 서버의 동시 4건·누적 20건 집계와 고객 화면 카운트가 어긋나지 않게 한다(고객 화면 카드는 ADDON_CATALOG 9종만 렌더).
  const list=addonsOf(studio).filter(item=>object(item)&&typeof item.id==='string'&&typeof item.addonId==='string'&&ADDON_STATUSES.includes(item.status));
  if(!list.length)return undefined;
  const shown=item=>{const day=addonCheckDate(item);return {...structuredClone(namedNow(item)),...(day?{checkDate:day}:{})};};
  if(staff)return {requests:list.map(shown)};
  return {requests:list.map(item=>{
    const {updatedBy,...safe}=shown(item);
    return safe;
  })};
}

export function addonEvents(before,after){
  const old=new Map(addonsOf(before).map(item=>[item?.id,item])),out=[];
  for(const item of addonsOf(after)){
    if(!object(item))continue;
    const prev=old.get(item.id);
    if(!prev){if(item.status==='sent')out.push({kind:'sent',item});continue;}
    if(prev.status===item.status&&prev.staffNote===item.staffNote&&prev.amount===item.amount&&addonCheckDate(prev)===addonCheckDate(item))continue;
    // statusChanged: 진행 상태가 바뀐 때만 손님 메일(견적 · 시작 · 마침)의 근거가 된다 — 안내 메모나 날만 고친 저장은 앱 알림만.
    out.push({kind:item.status,item,statusChanged:prev.status!==item.status});
  }
  return out;
}
