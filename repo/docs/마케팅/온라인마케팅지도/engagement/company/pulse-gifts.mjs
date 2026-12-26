// 선물(12-24 손끝과 선물 설계 4절 · 5-2): 납품과 함께 문 안에 넣어 드리는 것. 매장 화면용 반복 영상(loop) · 제작 과정 영상(making) · 캐릭터 시트(sheet) · 프로필 그림(profile).
//
// 자리: studio.gifts — [{kind, assets:[id…], builtFor, personaId?, at, by, shown?:{assets, builtFor, personaId?, at, by}, withdrawnAt?, withdrawnBy?}].
// 보인 사실은 종류가 아니라 파일에 붙는다(컷 진행의 clip · shownClip과 같다): assets는 가장 나중에 붙인 파일, shown은 손님에게 올린 파일이다. 올린 뒤 파일을 갈아도 다시 올리기 전까지 손님은 앞 파일을 본다.
// studio.request 밖에 둔다 — 서버를 앞 판으로 되돌려도 앞 판의 손님 보기가 이 칸을 몰라 올리지 않은 선물이 새지 않는다.
// builtFor: 영상 선물을 만들 때의 승인 시안 id. 납품한 시안과 같을 때만 손님에게 선다. 시트와 프로필은 시안과 상관없고 personaId(그 인물)에 묶인다 — 인물을 지우면 함께 지운다.
// 동작은 직원만: gift_save(붙이고 떼기) · gift_post(손님에게 올리기) · gift_withdraw(거두기). 납품을 올릴 때 함께 올리는 길은 postWithDelivery다(client-delivery.mjs publish withGift).
import {GIFT_KINDS,GIFT_LIMITS,giftPlanOf} from './public/pulse-app/bonus-plan.mjs';
import {personaRefOf} from './public/pulse-app/casting-choice.mjs';
import {clientDeliveryIdentity} from './client-closeout.mjs';
import {bonusPlanForStudio,liveBonus,bonusHold,bonusGaps,postHeldBonus,madeForPreview,giftFileName} from './pulse-bonus.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const readable=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const uuid=value=>typeof value==='string'&&UUID.test(value);
const FIELDS=Object.freeze({gift_save:['gifts'],gift_post:['kinds'],gift_withdraw:['kinds']});
export const giftActions=action=>typeof action==='string'&&Object.hasOwn(FIELDS,action)?FIELDS[action]:undefined;
export const giftPurpose=asset=>asset?.purpose==='gift';
// 종류마다 담는 파일 수와 형식. film이면 MP4이고 시안에 묶인다.
const SHAPE=Object.freeze({loop:{min:1,max:1,film:true},making:{min:1,max:1,film:true},sheet:{min:2,max:2},profile:{min:1,max:2}});
const NAME=Object.freeze({loop:'매장 화면용 반복 영상',making:'제작 과정 영상',sheet:'캐릭터 시트',profile:'프로필 그림'});
const EXT={'video/mp4':'mp4','image/png':'png','image/jpeg':'jpg'};
const film=kind=>SHAPE[kind].film===true;
const assetOf=(studio,value)=>(studio?.assets||[]).find(asset=>asset.id===value)||null;
const fits=(kind,asset)=>giftPurpose(asset)&&(film(kind)?asset.mimeType==='video/mp4':/^image\/(?:png|jpeg)$/.test(String(asset.mimeType||'')));

function part(value){
  if(!object(value))return null;
  const assets=Array.isArray(value.assets)?[...new Set(value.assets.filter(uuid))].slice(0,2):[];
  return {assets,builtFor:uuid(value.builtFor)?value.builtFor:'',...(uuid(value.personaId)?{personaId:value.personaId}:{}),at:readable(value.at)?value.at:'',by:typeof value.by==='string'?value.by:''};
}
// 저장된 선물을 아는 칸만 읽는다. 종류마다 하나.
export function giftsOf(studio){
  const seen=new Set(),out=[];
  for(const item of Array.isArray(studio?.gifts)?studio.gifts:[]){
    if(!object(item)||!GIFT_KINDS.includes(item.kind)||seen.has(item.kind))continue;
    const draft=part(item),shown=part(item.shown),posted=shown?.assets.length&&shown.at?shown:null;
    if(!draft.assets.length&&!posted)continue;
    seen.add(item.kind);out.push({kind:item.kind,...draft,...(posted?{shown:posted}:{}),...(readable(item.withdrawnAt)?{withdrawnAt:item.withdrawnAt,withdrawnBy:typeof item.withdrawnBy==='string'?item.withdrawnBy:''}:{})});
  }
  return out.sort((a,b)=>GIFT_KINDS.indexOf(a.kind)-GIFT_KINDS.indexOf(b.kind));
}
const attachedIds=studio=>new Set(giftsOf(studio).flatMap(gift=>[...gift.assets,...(gift.shown?.assets||[])]));
const whole=(studio,kind,assets)=>assets.length>=SHAPE[kind].min&&assets.length<=SHAPE[kind].max&&assets.every(value=>fits(kind,assetOf(studio,value)));
const same=(a,b)=>a.length===b.length&&a.every((value,index)=>value===b[index]);

// 이 방의 인물: 제작 설계에 붙은 인물 → 다시 쓰기로 고른 인물 → 이 방에서 처음 만든 인물. wanted: 인물을 맡긴 방인가(시트와 프로필을 넣을 방).
// 거두었거나 지운 인물만 있으면 맡긴 방으로 보지 않는다.
export function giftPersonaOf(store,row){
  const studio=row?.studio,asked=['custom','persona'].includes(studio?.request?.answers?.modelChoice);
  const linked=personaRefOf(studio?.strategy?.data?.castingSelection?.personaRef)?.personaId||(uuid(row?.workspaceRequest?.personaId)?row.workspaceRequest.personaId:'');
  if(!linked&&!asked)return {id:'',wanted:false};
  const gone=persona=>!persona||!!persona.deletedAt||['deleting','deleted','withdrawn'].includes(persona.status);
  if(linked&&!gone(store.get('pulsePersonas',linked)))return {id:linked,wanted:true};
  const made=store.all('pulsePersonas').filter(persona=>persona?.originProjectId===row.id),live=made.filter(persona=>!gone(persona)).sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))).at(-1);
  return live?{id:live.id,wanted:true}:{id:'',wanted:asked&&!made.length&&!linked};
}
// 이 방에 넣을 선물 종류. 인물을 맡겼다는 기록이 없어도(마스코트처럼 따로 약속한 방) 담당자가 시트나 프로필을 붙였으면 그 종류도 든다.
export function giftPlanFor(studio,persona=null){
  if(!studio?.request)return [];
  const pkg=studio.request.answers?.package,plan=giftPlanOf(pkg,{persona:persona?.wanted===true}),made=giftsOf(studio).map(gift=>gift.kind);
  return giftPlanOf(pkg,{persona:true}).filter(kind=>plan.includes(kind)||made.includes(kind));
}

// 손님에게 서는 선물: 납품했고(단계와 최종 파일), 올렸고, 파일이 온전하고, 영상이면 납품한 시안으로 만든 것. 손님 보기 · 손님 주소 · 알림 · 메일 · 전체 받기가 모두 이 한 조건을 쓴다.
export function liveGifts(studio,row){
  if(row?.stage!=='delivered'||!studio?.request)return [];
  const delivery=clientDeliveryIdentity(row);if(!delivery.deliveryKey)return [];
  const allowed=giftPlanOf(studio.request.answers?.package,{persona:true});
  return giftsOf(studio).filter(({kind,shown})=>shown&&allowed.includes(kind)&&(!film(kind)||shown.builtFor===delivery.approvedPreviewId)&&whole(studio,kind,shown.assets)).map(({kind,shown})=>({kind,assets:shown.assets,at:shown.at}));
}
// 손님에게 내리는 파일 이름(직원 원본 이름 대신): 「오미톡_매장 화면용 영상.mp4」 · 「오미톡_캐릭터 시트 1.png」 …(pulse-bonus.mjs giftFileName).
export function liveGiftNames(studio,row,locale='ko'){
  const names=new Map();
  for(const {kind,assets} of liveGifts(studio,row))assets.forEach((value,index)=>{if(!names.has(value))names.set(value,giftFileName(row,assetOf(studio,value),kind,{locale,index,count:assets.length}));});
  return names;
}
// 그때 올린 선물이 아직 서 있는가 — 거두었거나 갈아 올렸거나 납품한 시안이 바뀌었으면 그 알림과 메일도 빠진다.
export const giftStands=(studio,row,at)=>!!at&&liveGifts(studio,row).some(gift=>gift.at===at);

// 납품보다 10분 넘게 늦게 올렸는가. 그 안에 올린 것은 납품 소식 하나로 충분하다(함께 온 선물은 문 안에서 만난다).
export function lateForDelivery(row,at){
  const delivered=Date.parse(clientDeliveryIdentity(row||{}).deliveredAt||''),posted=Date.parse(at||'');
  return Number.isFinite(delivered)&&Number.isFinite(posted)&&posted-delivered>GIFT_LIMITS.lateMs;
}
// 이번 저장에서 새로 올린 때(알림 하나 — client-notifications.mjs). 없으면 빈 글.
export function newlyPostedAt(before,studio){
  const was=new Map(giftsOf(before).map(gift=>[gift.kind,gift.shown?.at]));
  return giftsOf(studio).find(gift=>gift.shown&&was.get(gift.kind)!==gift.shown.at)?.shown.at||'';
}

const stale=(asset,attached,nowMs)=>!attached.has(asset.id)&&Number.isFinite(nowMs)&&readable(asset.at)&&nowMs-Date.parse(asset.at)>=GIFT_LIMITS.graceMs;
const held=(studio,nowMs,attached=attachedIds(studio))=>(studio?.assets||[]).filter(asset=>giftPurpose(asset)&&!stale(asset,attached,nowMs)).length;
const FULL=`선물 파일은 프로젝트당 ${GIFT_LIMITS.files}개까지예요. 붙이지 않은 파일은 올린 지 한 시간이 지난 뒤 선물을 저장하면 정리돼요.`;
// 직원 올리기 길의 상한(용도 gift). 한 시간 넘게 어디에도 붙지 않은 파일은 세지 않는다.
export function assertGiftUpload(studio,{now='',mimeType=''}={}){
  if(!bonusPlanForStudio(studio))throw fail('이 상품에는 선물 칸이 없어요.',409);
  if(!Object.hasOwn(EXT,mimeType))throw fail('선물은 MP4 영상과 PNG, JPG 그림만 올릴 수 있어요.',415);
  if(held(studio,Date.parse(now))>=GIFT_LIMITS.files)throw fail(FULL,409);
}
// 자료 목록과 선물 칸 밖 어디에라도 적혀 있으면 지우지 않는다(잘못 남기기는 해도 잘못 지우지는 않는다).
function usedElsewhere(row,studio,ids){
  const {assets,gifts,...rest}=studio,{studio:old,...outside}=object(row)?row:{};
  const blob=JSON.stringify([outside,rest]);
  return new Set(ids.filter(value=>blob.includes(value)));
}
function drop(row,studio,candidates){
  if(!candidates.length)return [];
  const used=usedElsewhere(row,studio,candidates.map(asset=>asset.id)),removed=candidates.filter(asset=>!used.has(asset.id)),gone=new Set(removed.map(asset=>asset.id));
  if(gone.size)studio.assets=studio.assets.filter(asset=>!gone.has(asset.id));
  return removed.map(asset=>({id:asset.id,diskName:asset.diskName}));
}
function sweep(row,studio,{detached=[],now}){
  const nowMs=Date.parse(now),attached=attachedIds(studio);
  return {removed:drop(row,studio,(studio.assets||[]).filter(asset=>giftPurpose(asset)&&!attached.has(asset.id)&&(detached.includes(asset.id)||stale(asset,attached,nowMs)))),from:'gift'};
}
const put=(studio,gifts)=>{const list=[...gifts.values()].filter(gift=>gift.assets.length||gift.shown).sort((a,b)=>GIFT_KINDS.indexOf(a.kind)-GIFT_KINDS.indexOf(b.kind));if(list.length)studio.gifts=list;else delete studio.gifts;};

function pickFiles(studio,kind,value,prev,nowMs,attached){
  const shape=SHAPE[kind];
  if(!Array.isArray(value)||value.some(item=>!uuid(item)))throw fail(`${NAME[kind]} 파일을 골라 주세요.`);
  if(value.length<shape.min||value.length>shape.max)throw fail(kind==='sheet'?'캐릭터 시트는 그림 두 장을 함께 붙여 주세요.':kind==='profile'?'프로필 그림은 한 장이나 두 장을 붙여 주세요.':`${NAME[kind]}은 파일 하나만 붙일 수 있어요.`);
  const known=[...(prev?.assets||[]),...(prev?.shown?.assets||[])],ids=value.map(item=>{
    const found=assetOf(studio,item);
    if(!giftPurpose(found))throw fail('선물 칸에 올린 파일만 붙일 수 있어요.',404);
    if(!fits(kind,found))throw fail(film(kind)?`${NAME[kind]}은 MP4 영상만 붙일 수 있어요.`:`${NAME[kind]}에는 PNG나 JPG 그림만 붙일 수 있어요.`,415);
    if(stale(found,attached,nowMs))throw fail('한 시간 넘게 붙지 않아 정리할 파일이에요. 다시 올려 주세요.',409);
    // 지문이 같은 파일이 이미 이 칸에 있으면 앞 파일을 그대로 쓴다 — 같은 것을 다시 올려도 손님이 보던 주소가 바뀌지 않게.
    return known.find(id=>id===item||typeof found.sha256==='string'&&assetOf(studio,id)?.sha256===found.sha256)||item;
  });
  if(new Set(ids).size!==ids.length)throw fail('같은 파일을 두 번 붙였어요.');
  return ids;
}
function kindList(value,message){
  if(!Array.isArray(value)||!value.length||value.some(kind=>!GIFT_KINDS.includes(kind)))throw fail(message);
  return [...new Set(value)];
}
// 앞 인물의 시트와 프로필인가(12-25 검수): 손님이 인물을 거두었거나 새 인물을 맡긴 방에 앞 인물의 그림이 완성본과 함께 나갔다. persona는 지금 이 방의 인물(giftPersonaOf)이고, 모르거나(null) 파일에 인물이 적혀 있지 않으면 견주지 않는다.
const otherPersona=(gift,kind,persona)=>!!persona&&!film(kind)&&!!gift?.personaId&&gift.personaId!==persona.id;
// 이 종류를 지금 손님에게 올릴 수 없는 까닭(빈 글이면 올릴 수 있다). 이미 손님에게 선 그 파일은 인물을 다시 견주지 않는다(드린 그림을 거두는 일은 사람이 한다).
function giftHold(studio,gift,kind,approvedId,persona=null){
  if(!gift||!gift.assets.length)return '아직 만들지 않았어요.';
  if(!whole(studio,kind,gift.assets))return '붙인 파일이 모자라요. 다시 붙여 주세요.';
  if(film(kind)&&(!approvedId||gift.builtFor!==approvedId))return '지금 승인한 시안으로 만든 것이 아니에요. 새 시안으로 다시 만들어 주세요.';
  if(otherPersona(gift,kind,persona)&&!standing(gift,kind))return '지금 이 방의 인물로 만든 것이 아니에요. 인물을 확인하고 다시 만들어 주세요.';
  return '';
}
const standing=(gift,kind)=>!!gift?.shown&&same(gift.shown.assets,gift.assets)&&(!film(kind)||gift.shown.builtFor===gift.builtFor);
// 올리기: 지금 파일이 손님에게 보이는 파일이 된다. 갈아 올린 앞 파일은 떨어진 것으로 돌려준다.
function show(gifts,kind,stamp){
  const {withdrawnAt,withdrawnBy,...gift}=gifts.get(kind),old=gift.shown?.assets||[];
  gifts.set(kind,{...gift,shown:{assets:gift.assets,builtFor:gift.builtFor,...(gift.personaId?{personaId:gift.personaId}:{}),at:stamp.at,by:stamp.authorName}});
  return old.filter(value=>!gift.assets.includes(value));
}

// pulse-studio.mjs 확장 목록이 부른다. persona는 giftPersonaOf의 값. 돌려주는 removed는 커밋 뒤에 지울 파일이다.
export function applyGiftAction({studio,row,input,staff,stamp,persona=null}){
  if(!staff)throw fail('담당자 화면에서만 할 수 있어요.',403);
  if(!bonusPlanForStudio(studio))throw fail('이 상품에는 선물 칸이 없어요.',409);
  const now=stamp.at,nowMs=Date.parse(now),gifts=new Map(giftsOf(studio).map(gift=>[gift.kind,gift])),detached=new Set(),approvedId=clientDeliveryIdentity(row).approvedPreviewId;
  const save=()=>{
    put(studio,gifts);
    const kept=attachedIds(studio);
    if(held(studio,nowMs,kept)>GIFT_LIMITS.files)throw fail(FULL,409);
    return sweep(row,studio,{detached:[...detached].filter(value=>!kept.has(value)),now});
  };
  if(input.action==='gift_save'){
    const list=input.gifts,plan=giftPlanOf(studio.request.answers?.package,{persona:true});
    if(!Array.isArray(list)||!list.length||list.length>GIFT_KINDS.length||list.some(item=>!object(item)||Object.keys(item).some(key=>!['kind','assets','builtFor'].includes(key))||!GIFT_KINDS.includes(item.kind)||!Array.isArray(item.assets)))throw fail('선물 목록을 확인해 주세요.');
    if(new Set(list.map(item=>item.kind)).size!==list.length)throw fail('같은 선물이 두 번 들었어요.');
    const attached=attachedIds(studio);let changed=false;
    for(const item of list){
      const {kind}=item,prev=gifts.get(kind);
      if(item.builtFor!==undefined&&!uuid(item.builtFor))throw fail('어느 시안으로 만든 것인지 확인해 주세요.');
      if(!item.assets.length){
        if(!prev?.assets.length)continue;
        changed=true;prev.assets.forEach(value=>detached.add(value));
        gifts.set(kind,{kind,assets:[],builtFor:'',at:now,by:stamp.authorName,...(prev.shown?{shown:prev.shown}:{})});continue;
      }
      if(!plan.includes(kind))throw fail('사진 상품에는 영상 선물이 없어요.',409);
      const assets=pickFiles(studio,kind,item.assets,prev,nowMs,attached);
      let builtFor='';
      if(film(kind)){
        if(!approvedId)throw fail('손님이 시안을 승인한 뒤에 만든 영상을 붙여 주세요.',409);
        if(item.builtFor!==undefined&&item.builtFor!==approvedId)throw fail('손님이 승인한 시안이 바뀌었어요. 새로 불러온 뒤 새 시안으로 만들어 주세요.',409);
        builtFor=item.builtFor||(madeForPreview(studio,row,assets)?approvedId:prev&&same(prev.assets,assets)?prev.builtFor:'');
      }
      const personaId=film(kind)?'':persona?.id||'';
      item.assets.filter(value=>!assets.includes(value)).forEach(value=>detached.add(value));
      if(prev&&same(prev.assets,assets)&&prev.builtFor===builtFor&&(prev.personaId||'')===personaId)continue;
      changed=true;(prev?.assets||[]).filter(value=>!assets.includes(value)).forEach(value=>detached.add(value));
      gifts.set(kind,{kind,assets,builtFor,...(personaId?{personaId}:{}),at:now,by:stamp.authorName,...(prev?.shown?{shown:prev.shown}:{})});
    }
    if(!changed)throw fail('바뀐 선물이 없어요.',409);
    return save();
  }
  const kinds=kindList(input.kinds,input.action==='gift_post'?'올릴 선물을 골라 주세요.':'거둘 선물을 골라 주세요.');
  if(input.action==='gift_post'){
    if(row.stage!=='delivered'||!clientDeliveryIdentity(row).deliveryKey)throw fail('납품 파일을 손님에게 올린 뒤에 선물을 올려 주세요.',409);
    const plan=giftPlanFor(studio,persona);
    for(const kind of kinds){
      if(!plan.includes(kind))throw fail(`이 방에는 ${NAME[kind]} 칸이 없어요.`,409);
      const why=giftHold(studio,gifts.get(kind),kind,approvedId,persona);if(why)throw fail(`${NAME[kind]}: ${why}`,409);
    }
    const waiting=kinds.filter(kind=>!standing(gifts.get(kind),kind));
    if(!waiting.length)throw fail('이미 손님에게 올린 선물이에요.',409);
    for(const kind of waiting)show(gifts,kind,stamp).forEach(value=>detached.add(value));
    return save();
  }
  if(input.action!=='gift_withdraw')throw fail('선물 요청을 확인해 주세요.');
  const shown=kinds.filter(kind=>gifts.get(kind)?.shown);
  if(!shown.length)throw fail('손님에게 올린 선물만 거둘 수 있어요.',409);
  for(const kind of shown){
    const {shown:old,...gift}=gifts.get(kind);old.assets.filter(value=>!gift.assets.includes(value)).forEach(value=>detached.add(value));
    // 붙어 있는 파일이 거둔 그 파일이면 거둔 사실을 남긴다 — 다음 납품에 저절로 다시 올라가지 않게. 그사이 갈아 둔 새 파일이면 남기지 않는다.
    gifts.set(kind,{...gift,...(same(gift.assets,old.assets)?{withdrawnAt:now,withdrawnBy:stamp.authorName}:{})});
  }
  return save();
}

// 납품을 올리는 같은 저장 안에서 꾸러미와 선물을 함께 올린다. row는 최종 파일을 붙인 뒤의 기록이다(client-projects.mjs addFinals의 finish).
// 꾸러미가 문을 열면 바로 도는 것과 글을 담으므로, 꾸러미가 덜 됐거나 앞 시안 것이면 선물도 올리지 않고 까닭을 남긴다.
// posted와 left의 kind는 'bonus'나 선물 종류다. removed는 커밋 뒤에 지울 파일이다.
export function postWithDelivery({row,persona=null,stamp}){
  if(!bonusPlanForStudio(row?.studio))return {row,posted:[],left:[],removed:[]};
  const studio=structuredClone(row.studio),gifts=new Map(giftsOf(studio).map(gift=>[gift.kind,gift])),plan=giftPlanFor(studio,persona),approvedId=clientDeliveryIdentity(row).approvedPreviewId,posted=[],left=[],removed=[],detached=[];
  const why=liveBonus(studio,row)?'':bonusHold(studio,row);
  if(why){
    left.push({kind:'bonus',why});
    for(const kind of plan){const gift=gifts.get(kind);const hold=giftHold(studio,gift,kind,approvedId,persona);if(hold||!standing(gift,kind))left.push({kind,why:hold||'보너스 꾸러미가 아직 안 돼서 함께 기다려요.'});}
    return {row,posted,left,removed};
  }
  if(!liveBonus(studio,row)){removed.push(...postHeldBonus({studio,row,stamp}).removed);posted.push('bonus');}
  for(const kind of plan){
    const gift=gifts.get(kind),hold=giftHold(studio,gift,kind,approvedId,persona)||(gift.withdrawnAt?'한 번 거둔 선물이에요. 보고 따로 올려 주세요.':'');
    if(hold){left.push({kind,why:hold});continue;}
    if(standing(gift,kind))continue;
    detached.push(...show(gifts,kind,stamp));posted.push(kind);
  }
  put(studio,gifts);removed.push(...sweep(row,studio,{detached,now:stamp.at}).removed);
  return {row:{...row,studio},posted,left,removed};
}
// 납품 창이 보내기 전에 보여 줄 것: 지금 올리면 무엇이 함께 가고 무엇이 왜 빠지는가. 최종 파일이 붙은 셈 치고 같은 함수를 돌려, 말한 것과 올라간 것이 어긋나지 않는다.
export function giftNowFor({row,persona=null,at}){
  const {approvedPreviewId}=clientDeliveryIdentity(row);if(!approvedPreviewId||!bonusPlanForStudio(row.studio))return null;
  const {posted,left}=postWithDelivery({row:{...row,stage:'delivered',versions:[...row.versions,{id:'next',kind:'final',approvedPreviewId,createdAt:at}]},persona,stamp:{at,authorName:''}});
  return {posted,left};
}

// PULSE 작업실이 쓸 한 줄 요약: 지금 납품을 올리면 함께 올라갈 것이 다 됐는가. missing은 모자란 것의 짧은 이름이다.
export function giftReady(studio,row,persona=null){
  if(!bonusPlanForStudio(studio))return {ok:false,missing:[]};
  const approvedId=clientDeliveryIdentity(row).approvedPreviewId,old=' (앞 시안으로 만든 것)',missing=approvedId?[]:['손님이 승인한 시안'];
  if(!liveBonus(studio,row))missing.push(...bonusGaps(studio,row,{old}));
  for(const gift of giftPlanFor(studio,persona).map(kind=>({kind,...(giftsOf(studio).find(item=>item.kind===kind)||{assets:[]})})))
    if(!gift.assets.length||!whole(studio,gift.kind,gift.assets))missing.push(NAME[gift.kind]+(gift.kind==='sheet'?' 두 장':''));
    else if(film(gift.kind)&&approvedId&&gift.builtFor!==approvedId)missing.push(NAME[gift.kind]+old);
    else if(otherPersona(gift,gift.kind,persona)&&!standing(gift,gift.kind))missing.push(NAME[gift.kind]+' (앞 인물로 만든 것)');
    else if(gift.withdrawnAt)missing.push(NAME[gift.kind]+' (거둔 것)');
  return {ok:!missing.length,missing};
}

// 보기에 실을 값. 파일은 id만 — pulse-studio.mjs view가 이 보기의 미디어(주소와 이름)로 바꾼다.
export const customerGifts=(studio,row)=>liveGifts(studio,row);
// 직원 보기: postedAt은 지금 붙은 파일이 곧 손님에게 올린 파일일 때만 있다. 갈아 둔 파일이 있으면 shown에 손님이 보는 앞 파일이 따로 있다.
// shown.live가 거짓이면 올리기는 했지만 납품한 시안이 바뀌어 손님에게 서지 않는다. otherPersona는 붙어 있는 파일이 지금 이 방의 인물로 만든 것이 아니라는 표시다.
export function staffGifts(studio,row,persona=null){
  const live=new Set(liveGifts(studio,row).map(gift=>gift.kind));
  return giftsOf(studio).map(({shown,...gift})=>({...gift,...(otherPersona(gift,gift.kind,persona)&&!standing({...gift,shown},gift.kind)?{otherPersona:true}:{}),...(shown?{shown:{...shown,live:live.has(gift.kind)},...(standing({...gift,shown},gift.kind)?{postedAt:shown.at,postedBy:shown.by}:{})}:{})}));
}

// 인물을 지울 때 함께 지울 선물: 그 인물의 시트와 프로필(파일을 간 뒤의 앞 파일까지), 그리고 그 인물을 처음 맡긴 방의 인물 칸이 빈 시트와 프로필 · 아직 붙지 않은 선물 그림.
// 문서를 고치지 않고 남길 studio와 지울 파일을 돌려준다. 지울 것이 없으면 null.
export function withoutPersonaGifts(row,persona){
  if(!Array.isArray(row?.studio?.gifts)&&!(row?.studio?.assets||[]).some(giftPurpose))return null;
  const origin=row.id===persona.originProjectId,studio=structuredClone(row.studio),before=giftsOf(studio),mine=(kind,value)=>!!value&&!film(kind)&&(value.personaId===persona.id||origin&&!value.personaId);
  const detached=new Set(),gifts=new Map();
  for(const {shown,...gift} of before){
    const dropDraft=mine(gift.kind,gift),dropShown=mine(gift.kind,shown);
    if(dropDraft)gift.assets.forEach(value=>detached.add(value));
    if(dropShown)shown.assets.forEach(value=>detached.add(value));
    gifts.set(gift.kind,{...(dropDraft?{kind:gift.kind,assets:[],builtFor:'',at:gift.at,by:gift.by}:gift),...(shown&&!dropShown?{shown}:{})});
  }
  const ours=origin||detached.size>0;put(studio,gifts);
  const kept=attachedIds(studio),files=drop(row,studio,(studio.assets||[]).filter(asset=>giftPurpose(asset)&&!kept.has(asset.id)&&(detached.has(asset.id)||ours&&/^image\//.test(String(asset.mimeType||''))))).map(file=>(row.studio.assets||[]).find(asset=>asset.id===file.id));
  return detached.size||files.length?{studio,files}:null;
}
