// 납품 보너스 꾸러미(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 2절).
// 납품 파일 옆에 직원이 채워 올리는 짧은 판 · 캡션 세 안과 해시태그 · 썸네일 세 장. 칸은 상품이 정한다(public/pulse-app/bonus-plan.mjs BONUS_PLAN — 화면과 같은 표).
//
// 자리: studio.bonus — {state:'draft'|'posted'|'withdrawn', reel(assetId|''), thumbnails[≤3], captions[≤3, 400자], hashtags(200자), replies?[≤10, {ask 120자, answer 400자}], revision, updatedAt, updatedBy, postedAt?, postedBy?, postedFor?, withdrawnAt?, withdrawnBy?}.
// postedFor: 올릴 때의 납품 묶음 열쇠(client-closeout.mjs clientDeliveryIdentity().deliveryKey). 그 뒤 최종본을 숨기거나 다른 시안으로 다시 납품해 묶음이 바뀌면
// 꾸러미는 손님 보기 · 손님 미디어 · 알림 · 전체 받기 어디에도 서지 않는다(설계 검토 CA7 — 옛 시안으로 만든 짧은 판이 새 묶음 옆에 서지 않게). 직원 화면은 「거두고 고쳐 올리기」를 띄운다.
// studio.request 밖에 두는 까닭은 작업 소식(pulse-progress.mjs)과 같다: 이 판 전 서버의 손님 보기는 request를 거의 통째로 내리고 studio는 칸마다 골라 담는다 —
// 서버를 앞 판으로 되돌려도 초안 · 거둔 꾸러미가 손님에게 새지 않는다.
// 동작은 직원만: bonus_save(초안 쓰기 · 고치기 — 올린 꾸러미는 거둔 뒤 고친다) · bonus_post(지금 납품 묶음이 있고 칸이 다 찼을 때) · bonus_withdraw(거두기 — 파일과 글은 남긴다).
// builtFor(12-24 손끝과 선물 설계 5-2): 꾸러미를 만들 때의 승인 시안 id. 납품과 함께 저절로 올리는 길(pulse-gifts.mjs postWithDelivery)은 이것이 지금 승인 시안과 같을 때만 올린다.
// bonus_save는 builtFor와 expect(보고 있던 꾸러미의 판 번호)를 받을 수 있다. expect가 다르면 409 — 도구가 사람이 고친 글을 덮지 않게. 둘 다 없이 보내는 앞 판 도구와 화면도 지금처럼 된다.
// replies(12-25): 광고를 올리면 댓글과 메시지로 자주 오는 물음과 바로 보낼 답변. 채울 칸으로 세지 않는다 — 없어도 꾸러미는 올라가고, 받는 서버인지는 직원 보기의 plan.replies로 안다.
// 올렸지만 납품 묶음이 바뀌어 손님에게 서지 않는 꾸러미는 거두지 않고 바로 새 초안을 쓸 수 있다.
// 파일은 직원 올리기 길에서 purpose:'bonus'로 올린다(server.mjs x-studio-purpose — MP4 · PNG · JPG, studio-media 상한 100MB). 꾸러미 전용 파일은 프로젝트당 12개이고,
// 프로젝트 자산 상한 160 안에서 센다(작업 소식 그림 · 손님 자료와 나눠 쓴다). 칸에는 꾸러미 전용 파일만 붙인다(설계 검토 CA8 — 다른 칸의 정리가 꾸러미 파일을 지우지 않게).
// 이번 저장에서 떨어진 꾸러미 전용 파일과, 어느 칸에도 붙지 않은 채 한 시간이 지난 꾸러미 전용 파일은 다른 참조가 없을 때만 자산 기록에서 빼고
// 파일 이름을 돌려준다(removed) — 부른 쪽(pulse-studio.mjs → server.mjs)이 커밋 뒤에 지운다. 다른 참조가 있으면 기록과 파일을 그대로 둔다.
import {BONUS_LIMITS,bonusPlanOf,bonusMissing} from './public/pulse-app/bonus-plan.mjs';
import {clientDeliveryIdentity} from './client-closeout.mjs';
import {customerFileName} from './pulse-translations.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const filledText=value=>typeof value==='string'&&!!value.trim();
const readableAt=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const FIELDS=Object.freeze({bonus_save:['reel','thumbnails','captions','hashtags','replies','builtFor','expect'],bonus_post:[],bonus_withdraw:[]});
export const bonusActions=action=>typeof action==='string'&&Object.hasOwn(FIELDS,action)?FIELDS[action]:undefined;
export const BONUS_ACTIONS=Object.freeze(Object.keys(FIELDS));
export const bonusPurpose=asset=>asset?.purpose==='bonus';
const isReel=asset=>!!asset&&asset.mimeType==='video/mp4';
const isPicture=asset=>!!asset&&/^image\/(?:png|jpeg)$/.test(String(asset.mimeType||''));
// 꾸러미가 있는 상품인가(의뢰서 프로젝트의 구성). 구성이 없는 옛 프로젝트는 null.
export const bonusPlanForStudio=studio=>studio?.request?bonusPlanOf(studio.request.answers?.package):null;
export function bonusOf(studio){
  const b=studio?.bonus;if(!object(b)||!['draft','posted','withdrawn'].includes(b.state))return null;
  return {...b,reel:typeof b.reel==='string'&&UUID.test(b.reel)?b.reel:'',thumbnails:Array.isArray(b.thumbnails)?b.thumbnails.filter(value=>typeof value==='string'&&UUID.test(value)).slice(0,BONUS_LIMITS.thumbnails):[],captions:Array.isArray(b.captions)?b.captions.filter(value=>typeof value==='string').slice(0,BONUS_LIMITS.captions):[],hashtags:typeof b.hashtags==='string'?b.hashtags:'',replies:Array.isArray(b.replies)?b.replies.filter(item=>object(item)&&filledText(item.ask)&&filledText(item.answer)).slice(0,BONUS_LIMITS.replies).map(({ask,answer})=>({ask,answer})):[]};
}
const attachedIds=b=>b?[...(b.reel?[b.reel]:[]),...b.thumbnails]:[];
// 손님에게 서는 꾸러미인가: 꾸러미가 있는 상품이고, 올렸고, 올린 때를 읽을 수 있고, 올릴 때의 납품 묶음이 지금 묶음과 같다. row가 없으면(묶음을 볼 수 없으면) 서지 않는다.
// 손님 보기 · 손님 미디어 주소 · 알림 · 전체 받기 · 3일 메일이 모두 이 한 조건을 쓴다(4회차 아스트라 GC1 · Fable CC1 — 보기에서 빠진 꾸러미의 파일이 주소로 열리지 않게).
// 상품에 짧은 판 칸이 없으면(올린 뒤 구성을 사진으로 잠갔으면) 짧은 판은 서지 않는다(구현 검수 카본 B2).
export function liveBonus(studio,row){
  const b=bonusOf(studio);if(b?.state!=='posted'||!row||!readableAt(b.postedAt))return null;
  const planned=bonusPlanForStudio(studio);if(!planned)return null;
  const key=clientDeliveryIdentity(row).deliveryKey;if(!key||b.postedFor!==key)return null;
  return b.reel&&!planned.reel?{...b,reel:''}:b;
}
// 손님에게 보이는 꾸러미 파일. pulse-studio.mjs visibleAssetIds가 이것을 더한다.
export const postedBonusAssetIds=(studio,row)=>attachedIds(liveBonus(studio,row));
// 손님이 받는 선물 파일의 이름(직원 원본 이름 대신). 앱의 문 안과 저장한 파일이 부르는 이름과 글자까지 같고(room-door.mjs GIFT · room-view.mjs giftBox, pulse-bonus-screen 시험이 견준다), 꼴은 완성본과 같은 「프로젝트_이름」이다.
// 앱 안 브라우저에서 하나씩 받을 때(studio-media 머리글)와 한 번에 받는 묶음(client-delivery-archive.mjs)이 이 이름을 쓴다.
const GIFT_LABELS={
  ko:{main:'첫 3초를 바꾼 영상',reel:'{seconds}초 영상',short:'짧은 영상',feed:'피드 사진',cover:'영상 표지',sheet:'캐릭터 시트',profile:'프로필 그림',loop:'매장 화면용 영상',making:'제작 과정 영상'},
  en:{main:'Alternate opening',reel:'{seconds}-second cut',short:'Short cut',feed:'Feed photos',cover:'Cover images',sheet:'Character sheet',profile:'Profile picture',loop:'Store screen loop',making:'Making-of film'},
};
export function giftFileName(row,asset,name,{locale='ko',seconds=0,index=0,count=1}={}){
  const label=(GIFT_LABELS[locale]||GIFT_LABELS.en)[name].replace('{seconds}',String(seconds));
  return customerFileName(row,{label:count>1?`${label} ${index+1}`:label,media:{mimeType:asset?.mimeType}},locale);
}
export function postedBonusNames(studio,row,locale='ko'){
  const b=liveBonus(studio,row),names=new Map();if(!b)return names;
  const planned=bonusPlanForStudio(studio),count=b.thumbnails.length,find=value=>(studio.assets||[]).find(asset=>asset.id===value);
  if(b.reel)names.set(b.reel,giftFileName(row,find(b.reel),planned.main?'main':planned.seconds?'reel':'short',{locale,seconds:planned.seconds}));
  b.thumbnails.forEach((value,index)=>{if(!names.has(value))names.set(value,giftFileName(row,find(value),planned.feed?'feed':'cover',{locale,index,count}));});
  return names;
}
// 직원 올리기 길의 상한(꾸러미 전용 파일 12개). 꾸러미가 없는 상품에는 올릴 수 없다. 한 시간 넘게 어느 칸에도 붙지 않은 파일은 세지 않는다(다음 꾸러미 동작 — 저장 · 올리기 · 거두기 — 이 지운다).
export function assertBonusUpload(studio,{now='',mimeType=''}={}){
  const planned=bonusPlanForStudio(studio);if(!planned)throw fail('이 상품에는 보너스 꾸러미가 없어요.',409);
  if(mimeType==='video/mp4'&&!planned.reel)throw fail('사진 상품의 꾸러미에는 짧은 판이 없어요. 사진(PNG · JPG)만 올려 주세요.',415);
  const nowMs=Date.parse(now),attached=new Set(attachedIds(bonusOf(studio)));
  // 한 시간 안에 올린 파일은 저장해도 바로 지우지 않는다(다른 직원이 올리는 중일 수 있다) — 안내도 그대로 말한다(구현 검수 GB2).
  if((studio.assets||[]).filter(asset=>bonusPurpose(asset)&&!stale(asset,attached,nowMs)).length>=BONUS_LIMITS.files)throw fail('꾸러미 파일은 프로젝트당 12개까지예요. 칸에 붙이지 않은 파일은 올린 지 한 시간이 지난 뒤 꾸러미를 저장하면 정리돼요.',409);
}
function stale(asset,attached,nowMs){return !attached.has(asset.id)&&Number.isFinite(nowMs)&&readableAt(asset.at)&&nowMs-Date.parse(asset.at)>=BONUS_LIMITS.graceMs;}

function pick(studio,value,{kind,attached=new Set(),nowMs=NaN}){
  if(typeof value!=='string'||!UUID.test(value))throw fail(kind==='reel'?'짧은 판 파일을 골라 주세요.':'썸네일 그림을 골라 주세요.');
  const found=(studio.assets||[]).find(asset=>asset.id===value);
  // 꾸러미 전용으로 올린 파일만 붙인다(손님 자료 · 작업 소식 그림 · 장면 그림은 붙이지 않는다).
  if(!found||!bonusPurpose(found))throw fail('꾸러미 칸에 올린 파일만 붙일 수 있어요.',404);
  // 한 시간 넘게 어느 칸에도 붙지 않은 파일(올리기 상한에서 빠진 정리 대상)은 다시 붙이지 않는다 — 붙이면 상한을 넘겨 남는다(구현 검수 GB1).
  if(stale(found,attached,nowMs))throw fail('한 시간 넘게 칸에 붙지 않아 정리할 파일이에요. 다시 올려 주세요.',409);
  if(kind==='reel'?!isReel(found):!isPicture(found))throw fail(kind==='reel'?'짧은 판은 MP4 영상만 붙일 수 있어요.':'썸네일은 PNG · JPG 그림만 붙일 수 있어요.',415);
  return value;
}
function captionsOf(value){
  if(!Array.isArray(value)||value.length>BONUS_LIMITS.captions)throw fail('캡션은 세 안까지 적어 주세요.');
  return value.map(item=>{if(typeof item!=='string'||item.length>BONUS_LIMITS.caption||CONTROL.test(item))throw fail('캡션은 한 안에 400자까지 적어 주세요.');return item.trim();}).filter(Boolean);
}
function hashtagsOf(value){
  if(typeof value!=='string'||value.length>BONUS_LIMITS.hashtags||CONTROL.test(value))throw fail('해시태그는 200자까지 적어 주세요.');
  return value.replace(/\s+/g,' ').trim();
}
// 물음과 답변은 짝이다. 둘 다 빈 줄은 버리고, 한쪽만 적은 것은 받지 않는다(손님에게 물음만 있거나 답만 있는 칸이 서지 않게).
function repliesOf(value){
  if(!Array.isArray(value)||value.length>BONUS_LIMITS.replies)throw fail(`손님 물음과 답변은 ${BONUS_LIMITS.replies}개까지 적어 주세요.`);
  return value.map(item=>{
    if(!object(item)||Object.keys(item).some(key=>!['ask','answer'].includes(key))||[item.ask,item.answer].some(text=>typeof text!=='string'||CONTROL.test(text)))throw fail('손님 물음과 답변을 확인해 주세요.');
    const ask=item.ask.replace(/\s+/g,' ').trim(),answer=item.answer.trim();
    if(ask.length>BONUS_LIMITS.ask||answer.length>BONUS_LIMITS.answer)throw fail(`물음은 ${BONUS_LIMITS.ask}자, 답변은 ${BONUS_LIMITS.answer}자까지 적어 주세요.`);
    if(!ask!==!answer)throw fail('물음과 답변을 함께 적어 주세요.');
    return {ask,answer};
  }).filter(item=>item.ask);
}
// 꾸러미 전용 파일을 기록 밖 어디(작업 소식 · 장면 · 시안 · 프로젝트 칸 …)에서라도 가리키는가. 자산 목록과 꾸러미 칸을 뺀 프로젝트 문서 전체에서 찾는다(잘못 남기기는 해도 잘못 지우지는 않는다).
function usedElsewhere(row,studio,ids){
  const {assets,bonus,...rest}=studio,{studio:old,...outside}=object(row)?row:{};
  const blob=JSON.stringify([outside,rest]);
  return new Set(ids.filter(value=>blob.includes(value)));
}
function sweep(row,studio,{detached=[],now}){
  const nowMs=Date.parse(now),attached=new Set(attachedIds(bonusOf(studio)));
  const candidates=(studio.assets||[]).filter(asset=>bonusPurpose(asset)&&!attached.has(asset.id)&&(detached.includes(asset.id)||stale(asset,attached,nowMs)));
  if(!candidates.length)return {removed:[]};
  const used=usedElsewhere(row,studio,candidates.map(asset=>asset.id)),removed=candidates.filter(asset=>!used.has(asset.id));
  if(!removed.length)return {removed:[]};
  const gone=new Set(removed.map(asset=>asset.id));
  studio.assets=studio.assets.filter(asset=>!gone.has(asset.id));
  return {removed:removed.map(asset=>({id:asset.id,diskName:asset.diskName}))};
}

// 붙인 파일이 모두 지금 승인한 시안이 올라온 뒤에 올린 것인가 — builtFor를 보내지 않은 저장이 어느 시안의 것인지 이것으로 짐작한다(앞 시안의 파일이 하나라도 섞이면 짐작하지 않는다).
export function madeForPreview(studio,row,ids){
  const since=Date.parse(clientDeliveryIdentity(row).approvedPreview?.createdAt||'');
  return Number.isFinite(since)&&ids.length>0&&ids.every(value=>Date.parse((studio?.assets||[]).find(asset=>asset.id===value)?.at||'')>=since);
}
const builtForOf=(studio,row,b)=>b.builtFor||(madeForPreview(studio,row,attachedIds(b))?clientDeliveryIdentity(row).approvedPreviewId:'')||'';
const gapNames=planned=>({reel:'짧은 판',thumbnails:planned.feed?'피드 사진 세 장':'썸네일 세 장',captions:'캡션 세 안',hashtags:'해시태그'});
// 붙인 파일이 그사이 사라졌으면 빈 칸으로 본다. 짧은 판 칸이 없는 상품(초안을 저장한 뒤 구성을 사진으로 잠근 경우 포함)은 짧은 판을 떼고 본다(카본 B2).
function postable(studio,b,planned){
  const find=value=>(studio.assets||[]).find(asset=>asset.id===value);
  return {...b,reel:planned.reel&&isReel(find(b.reel))?b.reel:'',thumbnails:b.thumbnails.filter(value=>isPicture(find(value)))};
}
// 납품과 함께 올릴 수 없는 까닭(빈 글이면 올릴 수 있다). 담당자가 읽는 글이다.
export function bonusHold(studio,row){
  const planned=bonusPlanForStudio(studio),b=bonusOf(studio);if(!planned||!b)return '아직 채우지 않았어요.';
  if(b.state==='withdrawn')return '한 번 거둔 꾸러미예요. 다시 저장한 뒤 올려 주세요.';
  const missing=bonusMissing(planned,postable(studio,b,planned)),names=gapNames(planned);
  if(missing.length)return `빈 칸이 있어요(${missing.map(key=>names[key]).join(', ')}).`;
  const approved=clientDeliveryIdentity(row).approvedPreviewId;
  return approved&&builtForOf(studio,row,b)===approved?'':'지금 승인한 시안으로 만든 것이 아니에요. 새 시안에 맞게 다시 채워 주세요.';
}
// 모자란 칸의 짧은 이름(납품 창의 한 줄 요약). old는 앞 시안으로 만든 것에 붙이는 꼬리다.
export function bonusGaps(studio,row,{old=''}={}){
  const planned=bonusPlanForStudio(studio),b=bonusOf(studio);if(!planned)return [];
  const names=gapNames(planned),missing=bonusMissing(planned,b?postable(studio,b,planned):null).map(key=>names[key]);if(missing.length)return missing;
  if(b.state==='withdrawn')return ['보너스 꾸러미 (거둔 것)'];
  const approved=clientDeliveryIdentity(row).approvedPreviewId;
  return !approved||builtForOf(studio,row,b)===approved?[]:['보너스 꾸러미'+old];
}
// 지금 납품 묶음에 꾸러미를 세운다. 올릴 수 있는지는 부른 쪽이 먼저 본다(bonus_post의 검사 · bonusHold).
// 뗀 파일과 한 시간 넘게 붙지 않은 파일은 올리면서 정리한다 — 올린 꾸러미는 저장이 막혀 있어 여기서 치우지 않으면 올라가 있는 동안 남는다(3회차 Fable). 다른 칸이 가리키면 남긴다.
export function postHeldBonus({studio,row,stamp}){
  const {postedAt,postedBy,postedFor,withdrawnAt,withdrawnBy,...current}=bonusOf(studio),live=postable(studio,current,bonusPlanForStudio(studio)),builtFor=builtForOf(studio,row,live);
  studio.bonus={...current,reel:live.reel,thumbnails:live.thumbnails,...(builtFor?{builtFor}:{}),state:'posted',postedAt:stamp.at,postedBy:stamp.authorName,postedFor:clientDeliveryIdentity(row).deliveryKey,updatedAt:stamp.at};
  return sweep(row,studio,{detached:attachedIds(current).filter(value=>value!==live.reel&&!live.thumbnails.includes(value)),now:stamp.at});
}

// pulse-studio.mjs 확장 목록이 부른다. 돌려주는 removed는 커밋 뒤에 지울 파일이다.
export function applyBonusAction({studio,row,input,staff,stamp}){
  if(!staff)throw fail('담당자 화면에서만 할 수 있어요.',403);
  const planned=bonusPlanForStudio(studio);if(!planned)throw fail('이 상품에는 보너스 꾸러미가 없어요.',409);
  const action=input.action,now=stamp.at,current=bonusOf(studio),pickAt={attached:new Set(attachedIds(current)),nowMs:Date.parse(now)};
  if(action==='bonus_save'){
    if(input.expect!==undefined&&(!Number.isSafeInteger(input.expect)||input.expect<0))throw fail('꾸러미의 판 번호를 확인해 주세요.');
    if(input.expect!==undefined&&input.expect!==(Number.isSafeInteger(current?.revision)?current.revision:0))throw fail('그사이 꾸러미가 바뀌었어요. 새로 불러와 지금 글과 파일을 본 뒤 다시 저장해 주세요.',409);
    if(current?.state==='posted'&&liveBonus(studio,row))throw fail('손님에게 올린 꾸러미는 고칠 수 없어요. 거둔 뒤 고쳐 주세요.',409);
    const approvedId=clientDeliveryIdentity(row).approvedPreviewId;
    if(input.builtFor!==undefined&&(typeof input.builtFor!=='string'||!UUID.test(input.builtFor)))throw fail('어느 시안으로 만든 꾸러미인지 확인해 주세요.');
    if(input.builtFor!==undefined&&input.builtFor!==approvedId)throw fail('손님이 승인한 시안이 바뀌었어요. 새로 불러온 뒤 새 시안에 맞게 채워 주세요.',409);
    const keep=(key,read)=>input[key]===undefined?(current?current[key]:read.empty):read(input[key]);
    if(input.reel!==undefined&&input.reel!==''&&!planned.reel)throw fail('사진 상품의 꾸러미에는 짧은 판이 없어요.',409);
    // 짧은 판을 보내지 않은 저장은 붙어 있던 짧은 판을 그대로 둔다 — 구성을 사진으로 잠가 칸이 숨어도 캡션만 고친 저장이 영상을 지우지 않는다
    // (2회차 아스트라 P1). 숨은 짧은 판은 올릴 때 떼고(아래 bonus_post) 손님에게도 서지 않으며(liveBonus), 빈 글자로 보내야 뗀다.
    const reel=input.reel===undefined?current?.reel||'':input.reel===''?'':pick(studio,input.reel,{kind:'reel',...pickAt});
    const thumbnails=keep('thumbnails',Object.assign(value=>{
      if(!Array.isArray(value)||value.length>BONUS_LIMITS.thumbnails)throw fail('썸네일은 세 장까지 붙일 수 있어요.');
      if(new Set(value).size!==value.length)throw fail('같은 그림을 두 번 붙였어요.');
      return value.map(item=>pick(studio,item,{kind:'thumbnail',...pickAt}));
    },{empty:[]}));
    const captions=keep('captions',Object.assign(captionsOf,{empty:[]})),hashtags=keep('hashtags',Object.assign(hashtagsOf,{empty:''})),replies=keep('replies',Object.assign(repliesOf,{empty:[]}));
    const detached=attachedIds(current).filter(value=>value!==reel&&!thumbnails.includes(value));
    const files=attachedIds({reel,thumbnails}),builtFor=input.builtFor||(madeForPreview(studio,row,files)?approvedId:'')||current?.builtFor||'';
    studio.bonus={state:'draft',reel,thumbnails,captions,hashtags,...(replies.length?{replies}:{}),...(builtFor?{builtFor}:{}),revision:(Number.isSafeInteger(current?.revision)?current.revision:0)+1,updatedAt:now,updatedBy:stamp.authorName};
    return sweep(row,studio,{detached,now});
  }
  if(!current)throw fail('아직 꾸러미가 없어요. 먼저 채워 주세요.',404);
  if(action==='bonus_post'){
    if(current.state!=='draft')throw fail(current.state==='posted'?'이미 손님에게 올린 꾸러미예요.':'거둔 꾸러미예요. 한 번 저장한 뒤 올려 주세요.',409);
    const missing=bonusMissing(planned,postable(studio,current,planned)),names=gapNames(planned);
    if(missing.length)throw fail(`꾸러미의 빈 칸을 채운 뒤 올려 주세요(${missing.map(key=>names[key]).join(', ')}).`,409);
    // 보너스는 납품 파일 옆에 선다. 납품 묶음이 없으면(최종본을 올리기 전) 손님이 본편보다 보너스를 먼저 받는다.
    const {deliveryKey,approvedPreviewId}=clientDeliveryIdentity(row);
    if(!deliveryKey)throw fail('납품 파일을 손님에게 올린 뒤에 꾸러미를 올려 주세요.',409);
    // 앞 시안으로 만들었다고 적힌 꾸러미는 손으로도 올리지 않는다(12-25 검수) — 새 완성본 옆에 앞 시안의 짧은 판과 표지가 섰다. 새 시안에도 맞는 것을 사람이 확인하면 저장할 때 builtFor를 함께 보내 푼다.
    // 적힌 것이 없으면(시안을 승인하기 전에 손으로 붙인 파일) 보고 누른 사람의 뜻대로 올린다.
    const builtFor=builtForOf(studio,row,postable(studio,current,planned));
    if(builtFor&&builtFor!==approvedPreviewId)throw fail('앞 시안으로 만든 꾸러미예요. 「꾸러미 채우기」에서 새 시안에도 맞는지 확인하고 저장한 뒤 올려 주세요.',409);
    return postHeldBonus({studio,row,stamp});
  }
  if(action!=='bonus_withdraw')throw fail('꾸러미 요청을 확인해 주세요.');
  if(current.state!=='posted')throw fail('손님에게 올린 꾸러미만 거둘 수 있어요.',409);
  studio.bonus={...current,state:'withdrawn',withdrawnAt:now,withdrawnBy:stamp.authorName,updatedAt:now};
  // 거둔 꾸러미가 붙들고 있는 파일은 그대로 두고, 한 시간 넘게 붙지 않은 파일만 정리한다.
  return sweep(row,studio,{now});
}

// 손님 보기: 지금 묶음에 올린 꾸러미만 칸 허용 목록으로. 파일은 id만 — pulse-studio.mjs view가 손님 미디어(주소 · 숨긴 이름)로 바꾼다.
// 직원 보기: 늘 전부와 상품 칸(plan) · 빈 칸(missing) · 지금 납품 묶음이 있는지(delivered) · 올린 뒤 묶음이 바뀌었는지(stale).
// 꾸러미가 없는 상품이면 null(직원 화면은 이 칸이 있을 때만 꾸러미 칸을 그린다 — 앞 판 서버에는 없다).
export function bonusView(studio,{staff=false,row=null,now=''}={}){
  const planned=bonusPlanForStudio(studio);if(!planned)return null;
  const b=bonusOf(studio),plan={reel:planned.reel,seconds:planned.seconds,main:planned.main,thumbnails:planned.thumbnails,captions:planned.captions,...(staff?{replies:planned.replies}:{}),feed:planned.feed};
  if(!staff){
    const live=liveBonus(studio,row);if(!live)return null;
    return {state:'posted',postedAt:live.postedAt,plan,reel:live.reel,thumbnails:live.thumbnails,captions:live.captions.filter(value=>value.trim()),hashtags:live.hashtags,...(live.replies.length?{replies:live.replies}:{})};
  }
  // 사용 수는 올리기 검사(assertBonusUpload)와 같은 셈이다 — 한 시간 넘게 칸에 붙지 않은 정리 대상은 세지 않는다(2회차 아스트라).
  const attached=new Set(attachedIds(b)),nowMs=Date.parse(now),used=(studio.assets||[]).filter(asset=>bonusPurpose(asset)&&!stale(asset,attached,nowMs)).length,delivered=!!(row&&clientDeliveryIdentity(row).deliveryKey);
  if(!b)return {state:'none',plan,reel:'',thumbnails:[],captions:[],hashtags:'',replies:[],missing:bonusMissing(planned,null),used,delivered};
  const {updatedBy,postedBy,withdrawnBy,postedFor,...rest}=b;
  return {...rest,plan,missing:bonusMissing(planned,b),used,delivered,...(b.state==='posted'&&!liveBonus(studio,row)?{stale:true}:{}),...(updatedBy?{updatedBy}:{}),...(postedBy?{postedBy}:{}),...(withdrawnBy?{withdrawnBy}:{})};
}

// 담당자 할 일 「보너스 꾸러미 채우기」(설계 2-5 · 설계 검토 CA5): 꾸러미가 있는 상품이고, 지금 납품 묶음이 있고, 방을 보관하거나 마감하지 않았고,
// 꾸러미가 없거나 초안이거나 묶음이 바뀐 채 올라가 있거나, 묶음이 바뀌어 거둔 뒤 아직 고치지 않았을 때(redo) 선다(구현 검수 CB1 — 거두기가 고치기의 첫 걸음이라 거둔 순간 할 일이 사라지지 않게).
// 지금 묶음에서 일부러 거둔 꾸러미 · 구성 없는 옛 방 · 마감한 방에는 서지 않는다(배포하는 날 지난 방마다 할 일이 한꺼번에 서지 않게).
// row.closeout은 작업 흐름이 붙인 직원 마감 보기(status 'closed'가 마감)다. plan은 할 일 안내 글이 상품 칸대로 말하게 싣는다(GA6).
export function bonusTodo(row){
  if(!row||row.stage==='archived'||row.closeout?.status==='closed'||row.studio?.request?.status==='retired')return null;
  if(!bonusPlanForStudio(row.studio))return null;
  const key=clientDeliveryIdentity(row).deliveryKey;if(!key)return null;
  const b=bonusOf(row.studio),planned=bonusPlanForStudio(row.studio);
  if(b?.state==='withdrawn'&&(!b.postedFor||b.postedFor===key)||b?.state==='posted'&&b.postedFor===key)return null;
  return {deliveryKey:key,state:!b?'none':b.state==='posted'?'stale':b.state==='withdrawn'?'redo':'draft',since:b?.updatedAt||clientDeliveryIdentity(row).deliveredAt||'',plan:{reel:planned.reel,feed:planned.feed}};
}
