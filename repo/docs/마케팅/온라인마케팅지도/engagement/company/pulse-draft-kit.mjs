// 1차안 꾸러미 — 룩 보드와 가편집 소리(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md).
// 꾸러미(studio.draftKit)는 직원만 보는 준비본이다. request 밖에 둔다 — 서버를 앞 판으로 되돌려도 앞 판의 requestView가 손님에게 싣지 않게(검수 대기 판과 같은 까닭).
// 대표 검수 요청(draft_submit)과 대표가 바로 보내기(send_draft)가 그 순간의 꾸러미를 사본(kitSnapshot)으로 굳혀 대기 판과 손님 판에 싣는다.
// 보낸 판의 룩 보드와 소리는 뒤에 꾸러미를 고쳐도 바뀌지 않는다. 꾸러미 저장은 손님에게 아무것도 보내지 않고 알림도 없다.
import {randomUUID} from 'node:crypto';
import {progressPurpose} from './pulse-progress.mjs';
import {isMessagePhoto} from './pulse-message-photos.mjs';
import {sourceHash} from './pulse-translations.mjs';
import {privatePurpose} from './pulse-asset-purposes.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const LOOK_ASPECTS=['texture','color','light','mood'];
export const KIT_PARTS=['look','sound'];
export const LOOK_MAX=8;
const LOOK_NOTE=120,SOUND_NOTE=200,SEEN_MAX=240,LOOK_TYPES=['image/png','image/jpeg'],SOUND_TYPES=['audio/mpeg','audio/wav'];
const photoPackage=request=>request?.answers?.package==='photo';
function clean(value,max,label){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw fail(`${label} 길이를 확인해 주세요.`);
  return value.trim();
}
// 작업 소식 전용 그림과 손님 문의 사진은 꾸러미에 넣지 않는다(소식은 따로 올라가고, 문의 사진은 손님이 담당자에게만 보낸 것이다).
// 가편집 소리는 소리 파일(MP3 · WAV)만 받는다 — 영상 파일은 대표 검수 창이 소리만 들려주는데 승인하면 화면까지 손님에게 열리기 때문이다(Fable 설계 검토 CA2).
// 컷 클립 · 보너스 · 선물 전용 파일도 제 칸에서만 쓴다(12-24).
const usable=asset=>!!asset&&!progressPurpose(asset)&&!isMessagePhoto(asset)&&!privatePurpose(asset);
const fits=(asset,part)=>usable(asset)&&(part==='look'?LOOK_TYPES:SOUND_TYPES).includes(asset.mimeType);
function kitAsset(studio,id,part){
  const found=typeof id==='string'?(studio.assets||[]).find(asset=>asset.id===id):null;
  if(!found)throw fail('이 프로젝트의 자료를 찾지 못했어요. 최신 내용을 불러와 주세요.',404);
  if(!fits(found,part))throw fail(part==='look'?'룩 보드에는 이 프로젝트에 올린 PNG · JPEG 그림만 넣어요.':'가편집 소리는 이 프로젝트에 올린 MP3 · WAV 소리 파일로 골라 주세요.',409);
  return found;
}
// 손님 언어 번역(tr): {locale, note, source} — source는 번역할 때의 한국어 설명 지문이다. 한국어 설명을 고치고 번역을 그대로 두면 낡은 번역이 된다(Fable 설계 검토 CA7).
const trFresh=(value,locale)=>object(value?.tr)&&value.tr.locale===locale&&typeof value.tr.note==='string'&&!!value.tr.note.trim()&&value.tr.source===sourceHash(value.note||'');
function trOf(value,{locale,max,note,prev}){
  if(value===undefined||value===null)return null;
  if(!object(value)||Object.keys(value).some(key=>key!=='note'&&key!=='confirm')||(value.confirm!==undefined&&value.confirm!==true))throw fail('번역 칸을 확인해 주세요.');
  if(!locale||locale==='ko'||!note)return null;
  const said=clean(value.note,max*2,'번역');
  if(!said)return null;
  // 앞 저장과 같은 번역 글이면 그때의 원문 지문을 그대로 둔다 — 한국어만 고친 저장이 번역을 새것으로 만들지 않게.
  // 다만 직원이 꾸러미 칸에서 「영어가 지금 설명에 맞아요」에 표시하면(confirm) 지금 설명의 번역으로 친다(Claude 구현 검수 CB3 — 같은 글로 다시 저장해도 풀리지 않던 일).
  // 앞 판 후보가 여럿이면(장 id로 찾은 장과 같은 자료의 장) 어느 쪽의 옛 번역 글과 같아도 그 원문 지문을 잇는다 — 다른 장의 id를 붙여 와도 낡은 번역이 새것이 되지 않게(구현 검수 GA9 · CA7).
  const same=value.confirm!==true?(Array.isArray(prev)?prev:[prev]).find(item=>object(item?.tr)&&item.tr.locale===locale&&item.tr.note===said&&typeof item.tr.source==='string'):null;
  return {locale,note:said,source:same?same.tr.source:sourceHash(note)};
}
export function kitOf(studio){
  const kit=object(studio?.draftKit)?studio.draftKit:{};
  return {revision:Number.isSafeInteger(kit.revision)?kit.revision:0,look:Array.isArray(kit.look)?kit.look.filter(object):[],sound:object(kit.sound)?kit.sound:null,seen:Array.isArray(kit.seen)?kit.seen.filter(value=>typeof value==='string'):[],...(kit.at?{at:kit.at}:{}),...(kit.by?{by:kit.by}:{})};
}
// 직원 보기: 손님 언어 프로젝트면 번역이 빠졌거나 낡은 칸에 trMissing을 붙인다(꾸러미 칸 · 보내기 창이 알린다).
export function kitStaffView(studio,locale){
  const kit=kitOf(studio),mark=value=>value&&locale&&locale!=='ko'&&typeof value.note==='string'&&value.note.trim()&&!trFresh(value,locale)?{...value,trMissing:true}:value;
  return {...kit,look:kit.look.map(mark),sound:mark(kit.sound)};
}
const remember=(seen,ids)=>[...new Set([...seen,...ids.filter(Boolean)])].slice(-SEEN_MAX);
export const draftKitActions=action=>action==='draft_kit_save'||action==='draft_kit_add'?['look','sound']:null;
// draft_kit_save(직원 화면): 꾸러미를 통째로 바꾼다. draft_kit_add(드라이브 가져오기): 아직 꾸러미에 넣어 본 적 없는 자료만 더한다.
// seen: 한 번이라도 꾸러미에 넣은 자료 — 직원이 뺀 그림이나 바꾼 소리를 가져오기가 다음 회차에 되돌리지 않게 서버에 기억한다(Fable 설계 검토 CA3).
export function applyDraftKitAction({studio,input,staff,stamp,locale='ko'}){
  if(!staff)throw fail('담당자 화면에서만 할 수 있어요.',403);
  const request=studio.request;
  if(!object(request))throw fail('의뢰서가 있는 프로젝트에서만 1차안 꾸러미를 준비해요.',409);
  const before=kitOf(studio);
  if(input.action==='draft_kit_add')return addFromDrive(studio,request,before,input,stamp);
  if(!Array.isArray(input.look))throw fail('룩 보드 칸을 확인해 주세요.');
  if(input.look.length>LOOK_MAX)throw fail(`룩 보드는 ${LOOK_MAX}장까지 넣어요.`,409);
  const seen=new Set(),ids=new Set();
  const look=input.look.map(item=>{
    if(!object(item)||Object.keys(item).some(key=>!['id','assetId','aspect','note','translation'].includes(key)))throw fail('룩 보드 칸을 확인해 주세요.');
    const asset=kitAsset(studio,item.assetId,'look');
    if(seen.has(asset.id))throw fail('같은 그림을 룩 보드에 두 번 넣었어요.',409);
    seen.add(asset.id);
    if(!LOOK_ASPECTS.includes(item.aspect))throw fail('룩 보드 그림의 갈래(질감 · 색감 · 조명 · 분위기)를 골라 주세요.');
    // id가 없거나 비었거나 모르는 id인 장은 같은 자료의 앞 장을 앞 판으로 본다 — 앞 번역을 지금 설명의 새 번역으로 잘못 인정하지 않게(구현 검수 GB4 · GA9).
    // 같은 장 id를 두 장에 주면 막는다(CA7).
    const byId=typeof item.id==='string'&&item.id?before.look.find(value=>value.id===item.id)||null:null,byAsset=before.look.find(value=>value.assetId===asset.id)||null;
    if(byId&&ids.has(byId.id))throw fail('룩 보드 칸을 확인해 주세요.');
    const prev=byId||(byAsset&&!ids.has(byAsset.id)?byAsset:null);
    if(prev)ids.add(prev.id);
    const note=clean(item.note,LOOK_NOTE,'룩 보드 설명'),tr=trOf(item.translation,{locale,max:LOOK_NOTE,note,prev:[byId,byAsset]});
    return {id:prev?.id||randomUUID(),assetId:asset.id,aspect:item.aspect,note,...(tr?{tr}:{})};
  });
  let sound=null;
  if(input.sound!==undefined&&input.sound!==null){
    if(!object(input.sound)||Object.keys(input.sound).some(key=>!['assetId','note','translation'].includes(key)))throw fail('가편집 소리 칸을 확인해 주세요.');
    if(photoPackage(request))throw fail('사진 상품에는 가편집 소리를 싣지 않아요.',409);
    const asset=kitAsset(studio,input.sound.assetId,'sound'),note=clean(input.sound.note,SOUND_NOTE,'가편집 설명'),tr=trOf(input.sound.translation,{locale,max:SOUND_NOTE,note,prev:before.sound});
    sound={assetId:asset.id,note,...(tr?{tr}:{})};
  }
  studio.draftKit={revision:before.revision+1,look,sound,seen:remember(before.seen,[...look.map(item=>item.assetId),sound?.assetId]),at:stamp.at,by:stamp.authorName};
}
// 드라이브 가져오기의 더하기: 룩 보드 장은 넣어 본 적 없는 그림만 끝에 더하고(여덟 장까지), replaces가 지금 꾸러미의 그림이면 그 장의 그림만 갈아 끼운다
// (같은 이름의 파일을 고쳐 넣은 때 — 갈래 · 설명 · 번역은 그대로, 설명이 빈 장만 새 설명을 받는다). 소리는 넣어 본 적 없는 파일일 때만 바꾸고,
// 지금 소리에 설명이 있으면 그 설명과 번역을 그대로 둔다. 직원이 앱에서 적은 글은 드라이브가 어떤 길로도 바꾸지 않는다(Fable 설계 검토 1218c).
// 꾸러미를 읽은 때와 쓰는 때가 한 트랜잭션이라, 그사이 직원이 고친 설명 · 번역을 덮지 않는다(Fable 설계 검토 CA6).
function addFromDrive(studio,request,before,input,stamp){
  if(!Array.isArray(input.look)||input.look.length>20)throw fail('더할 룩 보드 칸을 확인해 주세요.');
  const look=before.look.map(item=>({...item})),seen=new Set(before.seen);
  let changed=false;
  for(const item of input.look){
    if(!object(item)||Object.keys(item).some(key=>!['assetId','aspect','note','replaces'].includes(key)))throw fail('더할 룩 보드 칸을 확인해 주세요.');
    const asset=kitAsset(studio,item.assetId,'look');
    if(!LOOK_ASPECTS.includes(item.aspect))throw fail('룩 보드 그림의 갈래를 확인해 주세요.');
    const note=clean(item.note,LOOK_NOTE,'룩 보드 설명');
    if(look.some(value=>value.assetId===asset.id)||seen.has(asset.id))continue;
    const old=typeof item.replaces==='string'?look.find(value=>value.assetId===item.replaces):null;
    // 갈아 끼울 때는 그림만 바꾸고 직원이 적은 설명과 번역은 지킨다. 설명이 빈 장만 새 설명을 받는다(구현 검수 GA2 · GA6 · GA9).
    if(old){old.assetId=asset.id;if(note&&!old.note){old.note=note;delete old.tr;}seen.add(asset.id);changed=true;continue;}
    if(look.length>=LOOK_MAX)continue;
    look.push({id:randomUUID(),assetId:asset.id,aspect:item.aspect,note});seen.add(asset.id);changed=true;
  }
  let sound=before.sound;
  if(input.sound!==undefined&&input.sound!==null){
    if(!object(input.sound)||Object.keys(input.sound).some(key=>!['assetId','note'].includes(key)))throw fail('가편집 소리 칸을 확인해 주세요.');
    const asset=kitAsset(studio,input.sound.assetId,'sound');
    // 고친 가편집을 새 파일로 넣은 때: 지금 소리에 설명이 있으면 그 설명과 번역을 그대로 둔다(Claude 구현 검수 CB1, Fable 설계 검토 1218c).
    // 소리가 없었거나 설명이 비어 있을 때만 새 설명을 받는다 — PC 기억을 잃어도 옛 설명 파일이 직원 글을 덮지 않게.
    const note=clean(input.sound.note,SOUND_NOTE,'가편집 설명');
    if(!photoPackage(request)&&before.sound?.assetId!==asset.id&&!seen.has(asset.id)){const kept=before.sound?.note?{note:before.sound.note,...(before.sound.tr?{tr:before.sound.tr}:{})}:{note};sound={assetId:asset.id,...kept};seen.add(asset.id);changed=true;}
  }
  if(!changed)return;
  studio.draftKit={revision:before.revision+1,look,sound,seen:remember([],[...seen]),at:stamp.at,by:stamp.authorName};
}
// 손님 언어 프로젝트: 설명이 있는 룩 보드 장과 소리에 지금 손님 언어의 새 번역이 있어야 보낸다(장면 사본의 번역 검사와 같은 409).
// 한국어 프로젝트는 번역을 보지 않는다(굳힌 번역은 손님 보기에서 뗀다).
export function assertKitTranslations(part,locale){
  if(!locale||locale==='ko')return;
  const missing=value=>object(value)&&typeof value.note==='string'&&!!value.note.trim()&&!trFresh(value,locale);
  if((Array.isArray(part?.look)?part.look:[]).some(missing)||missing(part?.sound))throw fail('손님 언어 번역이 빠졌거나 한국어 설명을 고친 뒤 번역을 다시 넣지 않은 룩 보드나 가편집 칸이 있어요. 1차안 꾸러미에서 번역을 넣은 뒤 다시 보내 주세요.',409);
}
// 룩 보드에 지금 컷 그림이 들었는지: 같은 자료이거나, 같은 그림을 다시 올려 자료 번호만 다른 것(같은 sha256)도 컷 그림으로 본다(아스트라 GB1).
// 글 콘티 판은 검수 요청 때와 대표 승인 때 모두 본다 — 요청한 뒤 대기 판의 룩 보드 그림을 컷에 붙일 수 있다(아스트라 GB2).
export function lookHasCut(studio,look){
  const assets=studio?.assets||[],sha=id=>{const value=assets.find(asset=>asset.id===id)?.sha256;return typeof value==='string'?value:'';};
  const cuts=(studio?.scenes||[]).map(scene=>scene?.assetId).filter(Boolean),ids=new Set(cuts),shas=new Set(cuts.map(sha).filter(Boolean));
  return (Array.isArray(look)?look:[]).some(item=>ids.has(item?.assetId)||shas.has(sha(item?.assetId)));
}
export function assertNoCutInLook(studio,look){
  if(lookHasCut(studio,look))throw fail('룩 보드에 컷 그림이 들어 있어요. 글 콘티 판에는 컷 그림을 싣지 않아요. 룩 보드에서 빼거나 다른 그림으로 바꿔 주세요.',409);
}
// 검수 요청 · 바로 보내기 때의 사본: 지금 꾸러미에서 자료가 그대로 있는 장만, 사진 상품은 소리 없이. 빈 칸은 싣지 않는다.
// 글 콘티 판(kind script)은 장면 그림을 굳히지 않는다 — 룩 보드에 컷 그림이 들어 있으면 결제 전에 그 그림이 열리므로 막는다(Fable 설계 검토 CA9).
export function kitSnapshot(studio,request,locale,kind){
  const kit=kitOf(studio),assets=studio.assets||[],alive=(id,part)=>fits(assets.find(asset=>asset.id===id),part);
  const look=kit.look.filter(item=>alive(item.assetId,'look')).map(({trMissing:_t,...item})=>structuredClone(item));
  const sound=kit.sound&&!photoPackage(request)&&alive(kit.sound.assetId,'sound')?structuredClone(kit.sound):null;
  if(kind==='script')assertNoCutInLook(studio,look);
  assertKitTranslations({look,sound},locale);
  return {...(look.length?{look}:{}),...(sound?{sound}:{}),kitRevision:kit.revision};
}
// 손님 판에 싣는 칸(대기 판의 kitRevision은 싣지 않는다). 사진 상품이면 소리를 싣지 않는다 — 요청한 뒤 결제 확인이 상품을 사진으로 바꿀 수 있다(Fable 설계 검토 CA8).
export const kitOfRound=(draft,request=null)=>({...(Array.isArray(draft?.look)&&draft.look.length?{look:draft.look}:{}),...(object(draft?.sound)&&!photoPackage(request)?{sound:draft.sound}:{})});
// 보낸 모든 판의 룩 보드 그림과 소리 — 손님이 이미 본 것이라 앞 판의 것도 계속 연다.
export function sentKitAssetIds(studio){
  const ids=new Set();
  for(const round of studio?.request?.rounds||[]){
    if(!object(round))continue;
    for(const item of Array.isArray(round.look)?round.look:[])if(typeof item?.assetId==='string')ids.add(item.assetId);
    if(typeof round.sound?.assetId==='string')ids.add(round.sound.assetId);
  }
  return ids;
}
// 손님 판의 칸 의견: 그 판에 그 칸이 있을 때만, 칸마다 한 번까지, 고칠 곳이면 글이 있어야 한다.
// 손님 길의 오류라 문장은 고정이고 영어 사전에 있다(pulse-i18n-server-errors.test.mjs가 센다). 글 검사는 컷 의견과 같은 문장을 쓴다.
const said=value=>{if(value===undefined||value===null)return '';if(typeof value!=='string'||value.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw fail('입력 내용과 길이를 확인해 주세요.');return value.trim();};
export function readPartReviews(round,items){
  const parts=items.map(item=>{
    if(Object.keys(item).some(key=>!['part','status','text'].includes(key))||!KIT_PARTS.includes(item.part)||!['confirmed','changes'].includes(item.status))throw fail('의견을 확인해 주세요.');
    const has=item.part==='look'?Array.isArray(round.look)&&round.look.length>0:object(round.sound);
    if(!has)throw fail('이 판에 없는 칸이에요.',404);
    const text=said(item.text);
    if(item.status==='changes'&&!text)throw fail('고칠 내용을 적어 주세요.');
    return {part:item.part,status:item.status,text:item.status==='changes'?text:''};
  });
  if(new Set(parts.map(part=>part.part)).size!==parts.length)throw fail('같은 칸의 의견을 두 번 보냈어요.',409);
  return parts;
}
export const isPartReview=item=>object(item)&&Object.hasOwn(item,'part');
