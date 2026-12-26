import {randomUUID} from 'node:crypto';
import {sourceHash} from './pulse-translations.mjs';
import {giftPersonaOf,giftNowFor,postWithDelivery} from './pulse-gifts.mjs';
import {buildDeliveryCheck,deliveryCheckFingerprint,deliveryCheckMedia,deliveryItemConfirmationKey,deliveryItemConfirmed} from './client-delivery-check.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const DOCUMENT_KIND='clientDeliveryDrafts',ITEM_LIMIT=40,HISTORY_LIMIT=200;
const MIME_KINDS={'video/mp4':'video','video/webm':'video','image/png':'image','image/jpeg':'image','application/x-subrip':'subtitle','text/vtt':'subtitle'};
const MIME_EXTENSIONS={'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg','application/x-subrip':'srt','text/vtt':'vtt'};
const STATUS={no_preview:'시안 없음',waiting_approval:'고객 승인 전',feedback_pending:'남은 수정 요청 있음',archived:'보관됨',delivered:'고객에게 보임',preparing:'준비 중',ready:'보일 수 있음'};
// 줄 파일 종류의 처음 값: 손님이 고른 상품이 약속한 파일(request-data.mjs PACKAGES[].gets)을 꼭 주는 파일로 둔다.
// 영상은 자막 있는 판과 없는 판을 따로, 30초 상품은 15초 · 6초 편집본도, 사진 상품은 다섯 장(count). 기업과 상품이 없는 옛 프로젝트는 전과 같은 셋.
const need=(id,kind,label,required,note='',count=0)=>({id,kind,label,required,note,...(count>1?{count}:{})});
const LEGACY_FILES=()=>[need('video','video','최종 영상',true),need('subtitle','subtitle','자막',false),need('thumbnail','image','썸네일',false)];
const EXTRA_FILES=()=>[need('subtitle','subtitle','자막 파일',false),need('thumbnail','image','썸네일',false)];
const FILM_PAIR=(id,name,note='')=>[need(id,'video',`${name}(자막 있는 판)`,true,note),need(id+'-clean','video',`${name}(자막 없는 판)`,true,note)];
// 60초 상품은 60초 한 편이거나 시리즈 세 편이다(195 검수 GA3). 어느 쪽인지 적힌 기록이 없어 세 편을 모두 꼭 주는 파일로 두고, 한 편이면 담당자가 시리즈 칸을 빼서 정한다.
const SERIES_NOTE='60초 한 편이면 「어떤 파일을 줄지 정하기」에서 시리즈 칸 넷을 모두 빼 주세요.';
const isSeries=entry=>/^series[23](?:-clean)?$/.test(entry.id);
const PACKAGE_FILES={
  s15:()=>[...FILM_PAIR('video','15초 본편'),...EXTRA_FILES()],
  s30:()=>[...FILM_PAIR('video','30초 본편'),...FILM_PAIR('cut15','15초 편집본'),...FILM_PAIR('cut6','6초 편집본'),...EXTRA_FILES()],
  s60:()=>[...FILM_PAIR('video','본편','시리즈 세 편이면 첫 편을 담아 주세요.'),...FILM_PAIR('series2','시리즈 2편',SERIES_NOTE),...FILM_PAIR('series3','시리즈 3편',SERIES_NOTE),...EXTRA_FILES()],
  corp:()=>[need('video','video','최종 영상',true,'협의한 구성의 영상과 기획서를 모두 담아 주세요.'),need('subtitle','subtitle','자막',false),need('thumbnail','image','썸네일',false)],
  photo:()=>[need('photos','image','완성 사진',true,'다섯 장, 긴 변 2048px',5)],
};
const packageOf=row=>row?.studio?.request?.answers?.package;
const defaults=row=>(Object.hasOwn(PACKAGE_FILES,packageOf(row)||'')?PACKAGE_FILES[packageOf(row)]:LEGACY_FILES)();
// 한 종류에 몇 개를 담아야 하는지(사진 다섯 장). 없으면 하나.
const needCount=requirement=>Number.isSafeInteger(requirement?.count)&&requirement.count>1?requirement.count:1;
// 상품이 약속한 꼭 주는 파일(195 검수 GA4): 종류 저장으로 빼거나, 꼭 주지 않음으로 바꾸거나, 형식을 바꾸거나, 약속한 수보다 줄이지 못한다.
// 초안에 이미 있는 약속만 지킨다. 상품 약속 전에 만든 옛 초안(그 종류가 아직 없는 초안)은 예전처럼 저장된다.
// 60초 상품의 시리즈 칸 넷은 모두 두거나 모두 뺀다(한 편으로 정함). 몇 칸만 빼면 세 편 가운데 하나가 조용히 빠진다.
const promised=row=>Object.hasOwn(PACKAGE_FILES,packageOf(row)||'')?PACKAGE_FILES[packageOf(row)]().filter(entry=>entry.required):[];
// 그 목록이 이 약속 가운데 몇 개를 보장하는지(같은 형식이고 꼭 줌일 때만, 약속한 수까지만 센다).
const promisedCount=(list,entry)=>{const item=list.find(value=>value.id===entry.id);return item&&item.kind===entry.kind&&item.required===true?Math.min(needCount(item),needCount(entry)):0;};
function promiseError(row,before,next){
  const list=promised(row),series=list.filter(isSeries);
  // 지금 초안이 보장하던 수를 줄이는 저장만 막는다(재검수 GA4, 셋째 검수 GA1): 예전에 약속보다 적게 저장해 둔 칸은 그대로 두거나 늘릴 수 있고, 더 줄이지는 못한다.
  if(list.some(entry=>!isSeries(entry)&&promisedCount(next,entry)<promisedCount(before,entry)))return '손님이 고른 상품이 약속한 파일은 빼거나 줄일 수 없어요.';
  // 시리즈 칸은 직전 초안이 아니라 저장하려는 목록으로 본다(재검수 GA3): 넷을 모두 뺀 뒤 한 칸만 되살리면 나머지 세 칸이 조용히 빠진 채 공개된다. 시리즈 칸을 건드리지 않은 저장은 그대로 둔다.
  const seats=source=>JSON.stringify(series.map(entry=>{const item=source.find(value=>value.id===entry.id);return item?[item.kind,item.required,needCount(item)]:null;}));
  return series.length&&next.some(isSeries)&&!series.every(entry=>promisedCount(next,entry)===needCount(entry))&&seats(before)!==seats(next)?'시리즈 세 편이면 시리즈 칸을 모두 두고, 60초 한 편이면 넷을 모두 빼 주세요.':'';
}
// 약속한 파일이 둘 이상인 상품인지(195 검수 GA5): 승인한 시안마다 첫 최종본은 하나씩 바로 올리지 않고 이 납품 준비에서 모두 담아 한 번에 보낸다(client-projects addVersion).
export const promisesBundle=row=>promised(row).reduce((sum,entry)=>sum+needCount(entry),0)>1;
const object=value=>{if(!value||typeof value!=='object'||Array.isArray(value))throw fail('입력 내용을 다시 봐 주세요.');return value;};
const exact=(value,keys)=>{object(value);if(Object.keys(value).some(key=>!keys.includes(key)))throw fail('입력 내용을 다시 봐 주세요.');};
const text=(value,max,label,required=false)=>{if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw fail(`${label}을 확인해 주세요.`);const result=value.trim();if(required&&!result)throw fail(`${label}을 입력해 주세요.`);return result;};
const https=value=>{const raw=text(value,2000,'링크',true);let url;try{url=new URL(raw);}catch{throw fail('https로 시작하는 링크를 적어 주세요.');}if(url.protocol!=='https:'||url.username||url.password)throw fail('https로 시작하는 링크를 적어 주세요.');return url.href;};
const latestPreview=row=>row.versions.filter(version=>version.kind==='preview').at(-1);
const key=(projectId,previewId)=>projectId+':'+previewId;
const mediaUrl=(projectId,mediaId)=>`/api/client-projects/${encodeURIComponent(projectId)}/delivery/media/${encodeURIComponent(mediaId)}`;
const publicMedia=(projectId,media)=>({id:media.id,fileName:media.fileName,mimeType:media.mimeType,byteSize:media.byteSize,url:mediaUrl(projectId,media.id)});
const activeItems=draft=>draft.items.filter(item=>!item.removed);
const typeMatches=(item,requirement)=>!item.media||MIME_KINDS[item.media.mimeType]===requirement.kind;
const validRevision=value=>Number.isSafeInteger(value)&&value>=0;

const LANGUAGE_NAMES={en:'영어',ja:'일본어'};
// deferMedia: 기록에서 뗀 파일을 지금 지울지 늦춰 지울지(studio-media-trash.mjs defer). 기본은 모두 돌려주기다.
export function createClientDeliveryService({store,clientProjects,clock=()=>new Date().toISOString(),fileInspector=null,localeOf=()=>'ko',deferMedia=names=>[...names]}){
  const CHECK_KIND='clientDeliveryChecks';let scanning=null;
  function current(user){const live=store.get('users',user?.id);if(!live?.active)throw fail('먼저 로그인해 주세요.',401);return live;}
  function readState(user,projectId){
    user=current(user);const row=clientProjects.project(user,projectId),preview=latestPreview(row),approved=preview?.approvedAt?preview:null;
    const stored=approved?store.get(DOCUMENT_KIND,key(row.id,approved.id)):null;
    const draft=stored||{schema:1,projectId:row.id,approvedPreviewId:approved?.id||null,draftRevision:0,requirements:defaults(row),items:[],guide:null,guideEdited:false,deliveredVersionIds:[]};
    const delivered=approved?row.versions.filter(version=>version.kind==='final'&&version.approvedPreviewId===approved.id).map(version=>version.id):[];
    let status=row.stage==='archived'?'archived':!preview?'no_preview':!approved?'waiting_approval':row.messages.some(message=>message.author==='customer'&&message.action==='feedback'&&!message.resolved)?'feedback_pending':delivered.length||draft.deliveredVersionIds.length?'delivered':'preparing';
    let writable=false;try{clientProjects.project(user,projectId,true);writable=true;}catch(error){if(![403,409].includes(error.status))throw error;}
    return {user,row,preview,approved,draft,status,canEdit:writable&&status==='preparing',delivered};
  }
  // 직원이 고치지 않으면 이 글이 그대로 손님 방에 보인다. 손님에게 하는 말로 쓴다. 공유 화면과 메신저에도 나가는 글이라 손님 방에만 있는 단추 이름은 부르지 않는다.
  function generatedGuide(row,approved,draft){
    if(!approved)return '';
    const items=activeItems(draft),purposes=draft.requirements.filter(requirement=>items.some(item=>item.requirementId===requirement.id)).map(requirement=>`${requirement.label} ${items.filter(item=>item.requirementId===requirement.id).length}개`).join('\n');
    return `확정해 주신 「${approved.label}」의 완성본이에요.\n\n${purposes?`받으실 파일\n${purposes}\n\n`:''}파일을 받아 잘 열리는지 확인해 주세요. 궁금한 점은 담당자에게 물어봐 주세요.`;
  }
  // 이미 보낸 납품은 손님이 받은 글을 그대로 보여 준다. 새로 지으면 기본 글을 고친 뒤 직원 기록과 손님 방의 글이 달라진다.
  const sentGuide=(row,delivered)=>[...new Set(row.versions.filter(version=>delivered.includes(version.id)&&version.guide).map(version=>version.guide))].join('\n\n');
  function inspect(state){
    const {row,approved,draft,status,canEdit,delivered}=state,items=activeItems(draft),guide=sentGuide(row,delivered)||(draft.guideEdited?draft.guide:generatedGuide(row,approved,draft));
    const inspection=approved?store.get(CHECK_KIND,key(row.id,approved.id)):null,deliveryCheck=buildDeliveryCheck(row,draft,{inspection,now:clock(),canInspect:canEdit&&!!fileInspector});
    if(status==='delivered'&&deliveryCheck.status!=='existing_delivery')deliveryCheck.inspectReason='고객에게 보인 납품 기록이에요. 새로 불러오면 파일 상태를 다시 봐요.';
    const checks=[{id:'approval',label:'최신 시안 고객 승인',status:approved?'ready':'missing',text:approved?'고객이 최신 시안을 승인했어요.':'고객이 최신 시안을 아직 승인하지 않았어요.'},
      {id:'project',label:'보낼 수 있는 상태',status:status==='preparing'?'ready':'missing',text:status==='preparing'?'남은 수정 요청이 없고, 이 시안으로 보낸 적이 없어요.':STATUS[status]},
      {id:'files',label:'줄 파일',status:items.length?'ready':'missing',text:items.length?`${items.length}개를 담았어요.`:'파일이나 링크를 하나 이상 담아 주세요.'}];
    // 꼭 주는 종류는 맞는 형식의 파일이 약속한 수(사진 다섯 장 등)만큼 있어야 보일 수 있다 — 상품이 약속한 파일이 빠진 채 공개되지 않게.
    // 같은 파일 하나로 꼭 주는 종류 둘을 채우지 않는다(재검수 GA2): 승인한 시안이나 같은 링크를 자막 있는 판과 없는 판에 함께 담으면, 한 판만 주고 두 판을 준 것으로 남는다. 앞 종류가 그 파일을 갖고 뒤 종류는 따로 담아야 하며, 잘못 담은 줄은 빼야 보일 수 있다(빼지 않으면 손님이 같은 파일을 다른 이름으로 받는다).
    const used=new Set(),twice=new Set(),fileKey=item=>item.media?'media:'+item.media.id:item.url?'url:'+item.url:'';
    for(const requirement of draft.requirements.filter(entry=>entry.required))for(const item of items.filter(entry=>entry.requirementId===requirement.id&&typeMatches(entry,requirement))){const key=fileKey(item);if(key&&used.has(key))twice.add(item.id);else if(key)used.add(key);}
    for(const requirement of draft.requirements){const selected=items.filter(item=>item.requirementId===requirement.id),matched=selected.filter(item=>typeMatches(item,requirement)),fit=matched.filter(item=>!twice.has(item.id)).length,count=needCount(requirement),valid=fit>=count;checks.push({id:'requirement:'+requirement.id,label:requirement.label,status:!requirement.required||valid?'ready':'missing',text:!selected.length?(requirement.required?(count>1?`꼭 주는 파일이에요. ${count}개를 담아 주세요.`:'꼭 주는 파일을 담아 주세요.'):'안 줘도 되는 파일이에요.'):valid?'담았어요.':matched.length>fit?'이미 담은 것과 같은 파일이에요. 이 종류의 파일을 따로 담아 주세요.':fit&&count>1?`${count}개 가운데 ${fit}개를 담았어요. 나머지도 담아 주세요.`:'파일 형식이 이 항목과 달라요.'});}
    for(const item of items){const requirement=draft.requirements.find(entry=>entry.id===item.requirementId),matches=!!requirement&&typeMatches(item,requirement),confirmed=deliveryItemConfirmed(row,draft,item,inspection);checks.push({id:'item:'+item.id,label:item.label,status:!matches||twice.has(item.id)?'missing':confirmed?'ready':'manual',text:!matches?'파일 형식과 항목을 맞춰 주세요.':twice.has(item.id)?'이미 담은 것과 같은 파일이에요. 빼고 다른 파일을 담아 주세요.':confirmed?'담당자가 열어 보고 확인했어요.':item.media?'파일을 열어 승인한 시안과 맞는지 봐 주세요.':'링크가 열리는지, 내용이 맞는지 직접 봐 주세요.'});}
    checks.push({id:'capacity',label:'파일 자리',status:row.versions.length+items.length<=100?'ready':'missing',text:row.versions.length+items.length<=100?'담을 자리가 있어요.':'한 프로젝트에 파일은 100개까지예요. 줄 파일 수를 줄여 주세요.'});
    checks.push({id:'guide',label:'사용 안내',status:guide?.trim()?'ready':'missing',text:guide?.trim()?'사용 안내를 적었어요.':'사용 안내를 적어 주세요.'});
    // 영어 프로젝트(다국어 판 2): 손님에게는 사용 안내의 번역이 보인다. 지금 안내와 같은 원문으로 저장한 번역이 있어야 보일 수 있다(최종본도 이 번역을 받아야 올라간다).
    const locale=localeOf(row)||'ko',translated=locale!=='ko'&&!!draft.guideTranslation?.text&&draft.guideTranslation.sourceHash===sourceHash(guide||''),language=LANGUAGE_NAMES[locale]||locale;
    if(locale!=='ko')checks.push({id:'guideTranslation',label:`사용 안내 ${language}`,status:translated?'ready':'missing',text:translated?`손님에게 보일 ${language} 안내를 적었어요.`:draft.guideTranslation?`한국어 안내가 바뀌었어요. ${language} 안내도 다시 저장해 주세요.`:`${language} 프로젝트예요. 손님에게 보일 ${language} 안내를 적어 주세요.`});
    const ready=checks.every(check=>check.status==='ready')&&deliveryCheck.canPublish,viewStatus=status==='preparing'&&ready?'ready':status;
    const candidate=approved&&(approved.media||approved.url)?[{versionId:approved.id,label:approved.label,kind:approved.media?MIME_KINDS[approved.media.mimeType]||'unknown':'link',...(approved.media?{media:publicMedia(row.id,approved.media)}:{}),...(approved.url?{url:approved.url}:{})}]:[];
    // 선물도 함께 보내기 칸(public/client-delivery.js)은 이 값이 있을 때만 선다. 고칠 수 있는, 보내기 전의 납품에만 싣는다.
    const giftNow=canEdit?giftNowFor({row,persona:giftPersonaOf(store,row),at:clock()}):null;
    const safeItems=items.map(item=>({id:item.id,requirementId:item.requirementId,deliverableItemId:item.deliverableItemId||'',label:item.label,kind:item.media?MIME_KINDS[item.media.mimeType]||'unknown':draft.requirements.find(requirement=>requirement.id===item.requirementId)?.kind||'unknown',confirmed:deliveryItemConfirmed(row,draft,item,inspection),confirmationToken:deliveryItemConfirmationKey(row,draft,item,inspection),source:item.source,...(item.media?{media:publicMedia(row.id,item.media)}:{}),...(item.url?{url:item.url}:{})}));
    return {projectId:row.id,projectRevision:row.revision,draftRevision:draft.draftRevision,approvedPreview:approved?{id:approved.id,label:approved.label,approvedAt:approved.approvedAt}:null,status:viewStatus,statusLabel:STATUS[viewStatus],canEdit,requirements:draft.requirements,items:safeItems,candidates:candidate,guide,...(localeOf(row)&&localeOf(row)!=='ko'?{customerLocale:localeOf(row)}:{}),...(draft.guideTranslation?{guideTranslation:{text:draft.guideTranslation.text,fresh:draft.guideTranslation.sourceHash===sourceHash(guide||'')}}:{}),transferText:approved?`${row.title} 완성본을 보내 드려요.\n${items.length?'보내는 파일\n'+items.map(item=>'- '+item.label).join('\n')+'\n\n':''}${guide}`:'',checks,deliveryCheck,...(giftNow?{giftNow}:{}),canPublish:canEdit&&ready,deliveredVersionIds:[...new Set([...delivered,...draft.deliveredVersionIds])]};
  }
  function get(user,projectId){return inspect(readState(user,projectId));}
  function changing(user,projectId,input,fields){
    exact(input,['action','projectRevision','draftRevision','approvedPreviewId',...fields]);
    const state=readState(user,projectId);clientProjects.project(state.user,projectId,true);
    if(!validRevision(input.projectRevision)||!validRevision(input.draftRevision)||input.projectRevision!==state.row.revision||input.draftRevision!==state.draft.draftRevision||!state.approved||input.approvedPreviewId!==state.approved.id)throw fail('그사이 바뀐 게 있어요. 새로 불러온 뒤 다시 해 주세요.',409);
    if(!state.canEdit)throw fail(STATUS[state.status]+' 상태에서는 납품 준비를 바꿀 수 없어요.',409);
    return state;
  }
  function requirement(draft,id){const found=draft.requirements.find(entry=>entry.id===id);if(!found)throw fail('어떤 파일인지 골라 주세요.');return found;}
  function deliverable(row,value){if(value===undefined||value==='')return '';if(typeof value!=='string'||!row.studio?.deliverables?.items?.some(item=>item.id===value))throw fail('납품 규격에 있는 항목을 골라 주세요.',400);return value;}
  // 뺀 파일은 기록에만 남으므로 세지 않는다(195 핵심 검수 GA4).
  function capacity(draft){
    if(activeItems(draft).length>=ITEM_LIMIT)throw fail('담을 수 있는 파일은 40개까지예요.',409);
    // 뺀 파일의 기록은 원본을 지우지 않으려고 남겨 둔다. 담고 빼기를 되풀이해도 끝없이 늘지는 않게 한다.
    if(draft.items.length>=HISTORY_LIMIT)throw fail(`이 납품에서 담고 뺀 파일이 ${HISTORY_LIMIT}개예요. 시안을 새로 올려 승인받으면 새로 담을 수 있어요.`,409);
  }
  function persist(state,draft){const at=clock(),updated={...draft,draftRevision:state.draft.draftRevision+1,createdAt:draft.createdAt||at,updatedAt:at,updatedBy:state.user.id};store.put(DOCUMENT_KIND,key(state.row.id,state.approved.id),updated);return get(state.user,state.row.id);}
  // count(한 종류에 담을 수)는 담당자 화면이 보내지 않아도 같은 id의 앞 값을 이어 쓴다.
  function requirements(value,before=[]){if(!Array.isArray(value)||!value.length||value.length>12)throw fail('줄 파일 종류는 1~12개로 적어 주세요.');const ids=new Set();return value.map(entry=>{exact(entry,['id','kind','label','required','note','count']);if(typeof entry.id!=='string'||!/^[a-z][a-z0-9_-]{0,39}$/.test(entry.id)||ids.has(entry.id))throw fail('파일 종류 정보가 이상해요.');ids.add(entry.id);if(!['video','subtitle','image'].includes(entry.kind)||typeof entry.required!=='boolean')throw fail('파일 종류와 꼭 주는지 여부를 다시 봐 주세요.');if(entry.count!==undefined&&!(Number.isSafeInteger(entry.count)&&entry.count>=1&&entry.count<=ITEM_LIMIT))throw fail('담을 수를 다시 봐 주세요.');const count=entry.count??before.find(item=>item.id===entry.id)?.count;return {id:entry.id,kind:entry.kind,label:text(entry.label,80,'파일 종류',true),required:entry.required,note:text(entry.note??'',500,'규격 메모'),...(count>1?{count}:{})};});}
  function mutate(user,projectId,input){
    object(input);const fields={save_requirements:['requirements'],use_approved:['requirementId','label','deliverableItemId'],add_link:['requirementId','label','url','deliverableItemId'],update_item:['itemId','label','confirmed','deliverableItemId','confirmationToken'],remove_item:['itemId'],save_guide:['guide','translation'],publish:['confirmed','withGift']}[input.action];
    if(!fields)throw fail('요청 내용이 비어 있어요.');
    return store.transaction(()=>{
      const state=changing(user,projectId,input,fields),draft=structuredClone(state.draft);
      if(input.action==='save_requirements'){
        const next=requirements(input.requirements,draft.requirements),broken=promiseError(state.row,draft.requirements,next);if(broken)throw fail(broken);
        // 꼭 주는 수를 모두 더한 값이 담을 수 있는 수를 넘으면 그 목록은 끝내 채울 수 없다(재검수 GA5).
        if(next.reduce((sum,entry)=>sum+(entry.required?needCount(entry):0),0)>ITEM_LIMIT)throw fail(`꼭 주는 파일은 모두 더해 ${ITEM_LIMIT}개까지예요.`);
        if(activeItems(draft).some(item=>!next.some(entry=>entry.id===item.requirementId)))throw fail('이 종류에 담은 파일을 먼저 빼 주세요.',409);
        draft.items=draft.items.map(item=>{const before=draft.requirements.find(entry=>entry.id===item.requirementId),after=next.find(entry=>entry.id===item.requirementId);return !item.removed&&JSON.stringify(before)!==JSON.stringify(after)?{...item,confirmed:false}:item;});draft.requirements=next;
      }else if(input.action==='use_approved'||input.action==='add_link'){
        requirement(draft,input.requirementId);capacity(draft);const label=text(input.label,120,'파일 이름',true);
        const item={id:randomUUID(),requirementId:input.requirementId,deliverableItemId:deliverable(state.row,input.deliverableItemId),label,confirmed:false,source:input.action==='use_approved'?'approved':'link',createdAt:clock()};
        if(input.action==='use_approved'){
          if(!state.approved.media&&!state.approved.url)throw fail('승인한 시안에 파일이나 링크가 없어요.',409);
          if(state.approved.media&&!MIME_KINDS[state.approved.media.mimeType])throw fail('승인한 시안의 파일 형식이 맞지 않아요.',415);
          if(activeItems(draft).some(entry=>entry.source==='approved'&&entry.requirementId===item.requirementId))throw fail('이 종류에 승인한 시안을 이미 담았어요.',409);
          item.versionId=state.approved.id;if(state.approved.media)item.media=structuredClone(state.approved.media);if(state.approved.url)item.url=https(state.approved.url);
        }else{item.url=https(input.url);if(activeItems(draft).some(entry=>entry.requirementId===item.requirementId&&entry.url===item.url))throw fail('이 종류에 같은 링크를 이미 담았어요.',409);}
        draft.items.push(item);
      }else if(input.action==='update_item'||input.action==='remove_item'){
        const item=activeItems(draft).find(entry=>entry.id===input.itemId);if(!item)throw fail('그 파일을 찾지 못했어요.',404);
        if(input.action==='remove_item'){item.removed=true;item.removedAt=clock();item.confirmed=false;}
        else{if(input.label===undefined&&input.confirmed===undefined&&input.deliverableItemId===undefined)throw fail('바꿀 내용(이름·규격 연결·확인)이 비어 있어요.');if(input.label!==undefined){item.label=text(input.label,120,'파일 이름',true);item.confirmed=false;}if(input.deliverableItemId!==undefined){const next=deliverable(state.row,input.deliverableItemId);if(next!==(item.deliverableItemId||'')){item.deliverableItemId=next;item.confirmed=false;}}if(input.confirmed!==undefined){if(typeof input.confirmed!=='boolean')throw fail('확인 여부가 이상해요.');if(input.confirmed&&!typeMatches(item,requirement(draft,item.requirementId)))throw fail('파일 형식과 종류를 먼저 맞춰 주세요.',409);const inspection=store.get(CHECK_KIND,key(state.row.id,state.approved.id)),report=buildDeliveryCheck(state.row,draft,{inspection}),token=deliveryItemConfirmationKey(state.row,draft,item,inspection);if(input.confirmed&&report.confirmed&&input.confirmationToken!==token)throw fail('납품 규격이나 검사 결과가 바뀌었어요. 다시 본 뒤에 표시해 주세요.',409);item.confirmed=input.confirmed;if(input.confirmed)item.confirmationToken=token;else delete item.confirmationToken;}}
      }else if(input.action==='save_guide'){draft.guide=text(input.guide,3000,'사용 안내');draft.guideEdited=true;
        // 영어 프로젝트의 사용 안내 번역(다국어 판 2): 원문과 함께 둔다. 원문이 바뀌면 낡은 번역이라 납품 때 다시 받는다.
        if(input.translation!==undefined){const said=text(input.translation,6000,'사용 안내 번역');draft.guideTranslation=said?{text:said,sourceHash:sourceHash(draft.guide)}:null;}}
      else if(input.action==='publish'){
        if(input.confirmed!==true)throw fail('고객에게 보일지 확인 표시가 비어 있어요.');
        if(input.withGift!==undefined&&typeof input.withGift!=='boolean')throw fail('선물을 함께 올릴지 확인해 주세요.');
        const view=inspect(state);if(!view.canPublish)throw fail('꼭 주는 파일을 담고 열어 본 뒤, 사용 안내를 적어 주세요.',409);
        const currentRow=clientProjects.project(state.user,projectId,true);if(latestPreview(currentRow)?.id!==state.approved.id||!latestPreview(currentRow)?.approvedAt)throw fail('승인한 시안이 바뀌었어요. 다시 봐 주세요.',409);
        const said=draft.guideTranslation&&draft.guideTranslation.sourceHash===sourceHash(view.guide)?{translation:{guide:draft.guideTranslation.text}}:{};
        // 본편부터 올린다(줄 파일 종류 순서, 같은 종류는 담은 순서) — 손님 방은 묶음의 첫 영상을 본편으로 연다. 한 번에 저장해 알림도 한 번이다.
        const order=new Map(draft.requirements.map((entry,i)=>[entry.id,i])),files=activeItems(draft).map((item,i)=>({item,i})).sort((a,b)=>(order.get(a.item.requirementId)??ITEM_LIMIT)-(order.get(b.item.requirementId)??ITEM_LIMIT)||a.i-b.i).map(({item})=>item);
        // 선물을 함께 올리면 최종 파일을 붙인 기록에 꾸러미와 선물을 얹어 한 번에 저장한다 — 하나라도 실패하면 이 트랜잭션이 통째로 돌아간다. 떨어진 파일(removed)은 부른 쪽이 커밋 뒤에 지운다.
        let extra=null;const finish=next=>{extra=postWithDelivery({row:next,persona:giftPersonaOf(store,next),stamp:{at:clock(),authorName:state.user.name||'담당자'}});return extra.row;};
        const result=clientProjects.addFinals(state.user,projectId,{revision:currentRow.revision,...(input.withGift===true?{finish}:{}),files:files.map(item=>({label:item.label,url:item.url||'',guide:view.guide,...said,media:item.media||null,requirementId:item.requirementId}))});
        const ids=result.project.versions.slice(-files.length).map(version=>version.id);
        draft.deliveredVersionIds=ids;draft.publishedAt=clock();draft.publishedBy=state.user.id;
        if(extra){
          const removed=extra.removed.length?deferMedia(extra.removed.map(file=>file.diskName),{from:'gift',at:clock(),owner:'project:'+projectId}):[];
          return {...persist(state,draft),gift:{posted:extra.posted,left:extra.left},...(removed.length?{removed:removed.map(diskName=>({diskName}))}:{})};
        }
      }
      return persist(state,draft);
    });
  }
  function assertUpload(user,projectId,input){if(input?.action!==undefined&&input.action!=='add_upload')throw fail('올리기 요청이 이상해요.');const state=changing(user,projectId,input,['requirementId','label','deliverableItemId']);requirement(state.draft,input.requirementId);deliverable(state.row,input.deliverableItemId);capacity(state.draft);text(input.label,120,'파일 이름',true);return get(state.user,projectId);}
  function trustedMedia(metadata){
    object(metadata);const {id,diskName,mimeType,fileName,byteSize}=metadata,extension=MIME_EXTENSIONS[mimeType];
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)||!extension||diskName!==id+'.'+extension||!Number.isSafeInteger(byteSize)||byteSize<=0||byteSize>(MIME_KINDS[mimeType]==='subtitle'?256*1024:100*1024*1024))throw fail('저장한 파일 정보가 이상해요.',415);
    return {id,diskName,mimeType,fileName:text(fileName,200,'원본 파일 이름',true),byteSize};
  }
  function addUpload(user,projectId,input,metadata){return store.transaction(()=>{assertUpload(user,projectId,input);const state=changing(user,projectId,input,['requirementId','label','deliverableItemId']),draft=structuredClone(state.draft),media=trustedMedia(metadata);if(store.all(DOCUMENT_KIND).some(row=>row.items.some(item=>item.media?.id===media.id))||store.all('clientProjects').some(row=>row.versions.some(version=>version.media?.id===media.id)))throw fail('이미 담은 파일이에요.',409);draft.items.push({id:randomUUID(),requirementId:input.requirementId,deliverableItemId:deliverable(state.row,input.deliverableItemId),label:text(input.label,120,'파일 이름',true),confirmed:false,source:'upload',media,createdAt:clock()});return persist(state,draft);});}
  function mediaFor(user,projectId,mediaId){const state=readState(user,projectId);const media=state.approved?.media?.id===mediaId?state.approved.media:activeItems(state.draft).find(item=>item.media?.id===mediaId)?.media;if(!media)throw fail('그 파일을 찾지 못했어요.',404);return media;}
  async function refreshChecks(user,projectId,{authorize=()=>{}}={}){
    await authorize();const state=readState(user,projectId),spec=state.row.studio?.deliverables;
    if(!state.approved||!spec?.items?.length||spec.confirmation?.deliverableRevision!==spec.revision||state.row.stage==='archived'||state.delivered.length&&!activeItems(state.draft).length)return inspect(state);
    const fingerprint=deliveryCheckFingerprint(state.row,state.draft),results={};
    for(const media of deliveryCheckMedia(state.draft))results[media.id]=fileInspector?await fileInspector.inspect(media):{status:'unavailable',code:'probe_unavailable',message:'검사 도구를 쓸 수 없어요. 파일을 열어 직접 봐 주세요.'};
    await authorize();return store.transaction(()=>{const latest=readState(user,projectId);if(state.row.revision!==latest.row.revision||state.draft.draftRevision!==latest.draft.draftRevision||fingerprint!==deliveryCheckFingerprint(latest.row,latest.draft))throw fail('검사하는 사이 바뀐 게 있어요. 새로 불러온 뒤 다시 해 주세요.',409);store.put(CHECK_KIND,key(latest.row.id,latest.approved.id),{schema:1,projectId:latest.row.id,approvedPreviewId:latest.approved.id,fingerprint,checkedAt:clock(),results});return inspect(latest);});
  }
  async function check(user,projectId,input,options={}){
    exact(input,['projectRevision','draftRevision','approvedPreviewId']);const state=readState(user,projectId);clientProjects.project(state.user,projectId,true);
    if(!state.approved||!validRevision(input.projectRevision)||!validRevision(input.draftRevision)||input.projectRevision!==state.row.revision||input.draftRevision!==state.draft.draftRevision||input.approvedPreviewId!==state.approved.id)throw fail('그사이 바뀐 게 있어요. 새로 불러온 뒤 다시 해 주세요.',409);
    if(state.row.stage==='archived')throw fail('보관한 프로젝트는 검사를 다시 돌릴 수 없어요.',409);
    return refreshChecks(user,projectId,{...options,authorize:async()=>{await options.authorize?.();clientProjects.project(current(user),projectId,true);}});
  }
  function scanChecks({onProject=()=>{}}={}){
    if(scanning)return scanning;
    scanning=(async()=>{
      let checked=0,failed=0;
      for(const row of store.all('clientProjects')){
        const spec=row.studio?.deliverables,approved=latestPreview(row);
        if(row.stage==='archived'||!spec?.items?.length||spec.confirmation?.deliverableRevision!==spec.revision||!approved?.approvedAt)continue;
        const owner=store.get('users',row.ownerId);if(!owner?.active||owner.role==='viewer')continue;
        const draft=store.get(DOCUMENT_KIND,key(row.id,approved.id));
        if(row.versions.some(version=>version.kind==='final'&&version.approvedPreviewId===approved.id)&&!draft?.items?.some(item=>!item.removed))continue;
        const fingerprint=deliveryCheckFingerprint(row,draft||{approvedPreviewId:approved.id,requirements:defaults(row),items:[]});
        const report=status=>onProject({projectId:row.id,status,at:clock(),fingerprint});
        report('running');
        try{
          const authorize=()=>{const currentOwner=current(owner),currentRow=clientProjects.project(currentOwner,row.id);if(currentOwner.role==='viewer'||currentRow.ownerId!==owner.id||currentRow.stage==='archived')throw fail('검사 대상이 바뀌었어요.',403);};
          await refreshChecks(owner,row.id,{authorize});checked++;report('success');
        }catch(error){if([401,403,404,409].includes(error.status))report('skipped');else{failed++;report('error');}}
      }
      return {checked,failed};
    })().finally(()=>{scanning=null;});
    return scanning;
  }
  return {get,mutate,assertUpload,addUpload,mediaFor,refreshChecks,check,scanChecks};
}
