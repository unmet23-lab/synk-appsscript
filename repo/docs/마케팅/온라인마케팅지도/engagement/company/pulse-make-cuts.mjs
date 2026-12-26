// 컷별 진행(12-24 손끝과 선물 설계 5-1): 손님이 확인한 장면 그림이 방 안에서 하나씩 움직이기 시작한다. 영상 상품만.
//
// 자리: studio.makeCuts — {for(붙은 장면 이미지 승인 때 = request.approvedAt), items:[{sceneId, state:'making'|'done'|'wait', at, doneAt?, clip, shownClip, shownAt, heldClip?}], movedAt, updatedAt, updatedBy}.
// heldClip: 보여 드렸다가 사람이 거둔 파일. 새 파일이 붙거나 다시 보여 드리면 지워진다. 작업실은 이 파일을 새 컷으로 세지 않고, 골라진 채로 세우지도 않는다(이상해서 거둔 컷이 다음 보내기에 말없이 따라가지 않게).
// studio.request 밖에 둔다 — 서버를 앞 판으로 되돌려도 앞 판의 손님 보기가 이 칸을 몰라 확인 전 클립이 새지 않는다(작업 소식과 같은 까닭).
// 보인 사실은 컷이 아니라 파일에 붙는다: clip은 도구가 올린 확인 전 파일, shownClip은 사람이 보고 보여 드린 파일이다. 컷을 다시 구워 새 파일이 붙어도 다음 「보여 드리기」까지 손님은 앞 파일을 본다.
// for가 지금 승인 때와 다르면 없는 기록이다. 새 판을 승인하면 앞 클립은 손님 보기와 손님 주소에서 함께 닫힌다.
// 동작은 직원만: make_cuts(도구 — 상태와 확인 전 파일) · make_cuts_show(사람 — 보여 드리기) · make_cuts_hide(거두기. undo면 방금 누른 보내기를 되돌린 것이라 누르기 전처럼 새 컷으로 남긴다).
import {roomStateOf,makeStepOf} from './pulse-room-facts.mjs';
import {sentSceneCards} from './pulse-requests.mjs';
import {moveMake,steppedBackFrom} from './pulse-make-progress.mjs';

// files: 보여 드린 컷과 고쳐 구운 컷을 함께 센다. 60초 광고는 스무 컷이라 스물넷이면 다섯 컷만 다시 구워도 막혔다(12-25 검수). 스무 컷을 모두 고쳐 구워도 남게 둔다.
export const MAKE_CUT_LIMITS=Object.freeze({files:48,clipBytes:8*1024*1024,graceMs:3600000,cuts:60});
const FIELDS=Object.freeze({make_cuts:['for','cuts'],make_cuts_show:['for','cuts'],make_cuts_hide:['sceneIds','undo']});
export const makeCutActions=action=>typeof action==='string'&&Object.hasOwn(FIELDS,action)?FIELDS[action]:undefined;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const STATES=['wait','making','done'];
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const readable=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const uuid=value=>typeof value==='string'&&UUID.test(value);
export const cutPurpose=asset=>asset?.purpose==='cut';
const isClip=asset=>cutPurpose(asset)&&asset.mimeType==='video/mp4'&&Number.isSafeInteger(asset.byteSize)&&asset.byteSize<=MAKE_CUT_LIMITS.clipBytes;
const assetOf=(studio,value)=>value?(studio?.assets||[]).find(asset=>asset.id===value)||null:null;
const photo=studio=>studio?.request?.answers?.package==='photo';

// 제작을 시작한 판의 손님 장면(판에 담긴 차례 그대로). 지금 studio.scenes에만 있는 장면은 들지 않는다.
export function approvedScenes(studio){
  const request=studio?.request,round=(Array.isArray(request?.rounds)?request.rounds:[]).find(item=>item?.round===request.approvedRound);
  return round?sentSceneCards({...studio,request:{...request,rounds:[round]}}):[];
}
// 컷 진행을 받을 수 있는 방: 영상 상품이고 제작을 시작한 판이 있다.
export const makeCutsOn=studio=>!!studio?.request&&!photo(studio)&&readable(studio.request.approvedAt)&&approvedScenes(studio).length>0;
// 지금 승인한 판의 진행. 다른 판의 것이거나 없으면 null. 줄은 아는 칸만 남긴다.
export function makeCutsOf(studio){
  const kept=object(studio?.makeCuts)?studio.makeCuts:null;
  if(!kept||!makeCutsOn(studio)||kept.for!==studio.request.approvedAt)return null;
  const known=new Set(approvedScenes(studio).map(scene=>scene.id)),seen=new Set(),items=[];
  for(const item of Array.isArray(kept.items)?kept.items:[]){
    if(!object(item)||!known.has(item.sceneId)||seen.has(item.sceneId)||!STATES.includes(item.state))continue;
    const shownClip=uuid(item.shownClip)&&readable(item.shownAt)?item.shownClip:'',clip=uuid(item.clip)?item.clip:'';
    seen.add(item.sceneId);items.push({sceneId:item.sceneId,state:item.state,at:readable(item.at)?item.at:'',...(readable(item.doneAt)?{doneAt:item.doneAt}:{}),clip,shownClip,shownAt:shownClip?item.shownAt:'',...(clip&&!shownClip&&item.heldClip===clip?{heldClip:clip}:{})});
  }
  return {for:kept.for,items,movedAt:readable(kept.movedAt)?kept.movedAt:'',updatedAt:readable(kept.updatedAt)?kept.updatedAt:'',updatedBy:typeof kept.updatedBy==='string'?kept.updatedBy:''};
}
const attachedIds=live=>new Set((live?.items||[]).flatMap(item=>[item.clip,item.shownClip]).filter(Boolean));

// 손님에게 보이는 컷: 보여 드린 것(shown) · 만드는 중(making) · 아직(wait). 다 구웠지만 사람이 보지 않은 컷도 making이고, 숨은 파일이 있다는 낌새(파일 · 다 된 때 · 개수)는 싣지 않는다.
export function customerMakeCuts(studio){
  const live=makeCutsOf(studio);if(!live)return null;
  const items=new Map(live.items.map(item=>[item.sceneId,item]));
  const cuts=approvedScenes(studio).map(({id})=>{
    const item=items.get(id);
    if(item?.shownClip&&isClip(assetOf(studio,item.shownClip)))return {sceneId:id,state:'shown',at:item.shownAt,clip:item.shownClip};
    return item&&item.state!=='wait'?{sceneId:id,state:'making',...(item.at?{at:item.at}:{})}:{sceneId:id,state:'wait'};
  });
  return {cuts,...(live.movedAt?{movedAt:live.movedAt}:{})};
}
// 손님에게 열린 클립과 손님에게 내리는 이름(cut-1.mp4 — 확인한 판의 차례 번호). visibleAssetIds와 미디어 이름이 함께 쓴다.
export function shownCutNames(studio){
  const names=new Map();
  (customerMakeCuts(studio)?.cuts||[]).forEach((cut,index)=>{if(cut.clip&&!names.has(cut.clip))names.set(cut.clip,`cut-${index+1}.mp4`);});
  return names;
}
// 그때(shownAt) 보여 드린 컷이 아직 서 있는가 — 거두었거나 새 판을 승인했으면 그 알림도 빠진다(pulse-live.mjs).
export const cutShownStands=(studio,at)=>!!at&&(makeCutsOf(studio)?.items||[]).some(item=>item.shownClip&&item.shownAt===at);
// 이번 저장에서 새로 보여 드린 때(알림 하나 — client-notifications.mjs). 없으면 빈 글.
export function newlyShownAt(before,studio){
  const was=new Map((makeCutsOf(before)?.items||[]).map(item=>[item.sceneId,item.shownClip]));
  return (makeCutsOf(studio)?.items||[]).find(item=>item.shownClip&&was.get(item.sceneId)!==item.shownClip)?.shownAt||'';
}

// 붙지 않은 클립을 아직 두는가: 올린 지 한 시간이 안 됐고, 지금 판을 승인한 뒤에 올린 것.
function fresh(studio,asset,nowMs){
  if(!readable(asset.at)||!Number.isFinite(nowMs))return true;
  const at=Date.parse(asset.at),since=Date.parse(studio?.request?.approvedAt||'');
  return nowMs-at<MAKE_CUT_LIMITS.graceMs&&!(at<since);
}
const heldClips=(studio,nowMs,attached=attachedIds(makeCutsOf(studio)))=>(studio?.assets||[]).filter(asset=>cutPurpose(asset)&&(attached.has(asset.id)||fresh(studio,asset,nowMs)));
const FULL=`컷 클립은 프로젝트당 ${MAKE_CUT_LIMITS.files}개까지예요. 어느 컷에도 붙지 않은 파일은 올린 지 한 시간이 지난 뒤 저장하면 정리돼요.`;
// 직원 올리기 길의 상한(용도 cut). 정리 대상은 세지 않는다.
export function assertCutUpload(studio,{row=null,now='',mimeType='video/mp4'}={}){
  if(photo(studio))throw fail('사진 상품에는 컷별 진행이 없어요.',409);
  if(!makeCutsOn(studio)||roomStateOf({...(row||{}),studio})!=='make')throw fail('장면 이미지를 확인받고 만드는 중인 영상에만 컷 클립을 올릴 수 있어요.',409);
  if(mimeType!=='video/mp4')throw fail('컷 클립은 MP4 영상만 올릴 수 있어요.',415);
  if(heldClips(studio,Date.parse(now)).length>=MAKE_CUT_LIMITS.files)throw fail(FULL,409);
}
// 클립이 자료 목록과 컷 진행 밖 어디에라도 적혀 있으면 지우지 않는다(잘못 남기기는 해도 잘못 지우지는 않는다).
function usedElsewhere(row,studio,ids){
  const {assets,makeCuts,...rest}=studio,{studio:old,...outside}=object(row)?row:{};
  const blob=JSON.stringify([outside,rest]);
  return new Set(ids.filter(value=>blob.includes(value)));
}
// 이번에 떨어진 클립과, 붙지 않은 채 한 시간이 지났거나 앞 회차에 올린 클립을 자료 기록에서 빼고 파일 이름을 돌려준다(부른 쪽이 커밋 뒤에 지운다).
function sweep(row,studio,{detached=[],now}){
  const nowMs=Date.parse(now),attached=attachedIds(makeCutsOf(studio));
  const candidates=(studio.assets||[]).filter(asset=>cutPurpose(asset)&&!attached.has(asset.id)&&(detached.includes(asset.id)||!fresh(studio,asset,nowMs)));
  if(!candidates.length)return {removed:[],from:'cut'};
  const used=usedElsewhere(row,studio,candidates.map(asset=>asset.id)),removed=candidates.filter(asset=>!used.has(asset.id)),gone=new Set(removed.map(asset=>asset.id));
  if(gone.size)studio.assets=studio.assets.filter(asset=>!gone.has(asset.id));
  return {removed:removed.map(asset=>({id:asset.id,diskName:asset.diskName})),from:'cut'};
}
// 제작을 새로 시작할 때(pulse-requests.mjs startMake) 앞 회차의 진행을 비운다. 손님이 승인하는 길은 지울 파일을 돌려받을 곳이 없어 기록만 비우고(files:false),
// 파일은 다음 직원 저장의 정리가 맡는다 — 자료 기록에서 먼저 빼면 디스크에 주인 없는 파일이 남는다.
export function clearMakeCuts(row,studio,{now,files=false}){
  delete studio.makeCuts;
  return files?sweep(row,studio,{now}):{removed:[],from:'cut'};
}

function cutList(value,keys){
  if(!Array.isArray(value)||!value.length||value.length>MAKE_CUT_LIMITS.cuts||value.some(item=>!object(item)||Object.keys(item).some(key=>!keys.includes(key))||typeof item.sceneId!=='string'))throw fail('컷 목록을 확인해 주세요.');
  if(new Set(value.map(item=>item.sceneId)).size!==value.length)throw fail('같은 컷이 두 번 들었어요.');
  return value;
}
// 도구가 붙이는 파일. 지문이 같은 파일이 이미 그 컷에 붙어 있으면 앞 파일을 그대로 쓴다 — 같은 컷을 다시 올려도 손님이 보던 주소가 바뀌지 않게.
function pickClip(studio,value,prev){
  if(!uuid(value))throw fail('컷 파일을 골라 주세요.');
  const found=assetOf(studio,value);if(!isClip(found))throw fail('컷 진행에 올린 8MB 이하 MP4만 붙일 수 있어요.',404);
  const same=[prev.clip,prev.shownClip].find(id=>id&&(id===value||typeof found.sha256==='string'&&assetOf(studio,id)?.sha256===found.sha256));
  return same||value;
}
const visibleSign=studio=>{const view=customerMakeCuts(studio);return view?JSON.stringify(view.cuts.map(cut=>[cut.sceneId,cut.state,cut.clip||''])):'';};

// pulse-studio.mjs 확장 목록이 부른다. 돌려주는 removed는 커밋 뒤에 지울 파일이다.
export function applyMakeCutsAction({studio,row,input,staff,stamp}){
  if(!staff)throw fail('담당자 화면에서만 할 수 있어요.',403);
  const action=input.action,now=stamp.at,live=makeCutsOf(studio),before=visibleSign(studio);
  const items=new Map((live?.items||[]).map(item=>[item.sceneId,item])),detached=new Set();
  // 손님에게 보이는 것이 달라진 저장에서만 movedAt을 옮긴다 — 확인 전 파일이 붙은 저장을 손님이 때로 알아채지 않게.
  const save=()=>{
    studio.makeCuts={for:studio.request.approvedAt,items:[...items.values()],movedAt:live?.movedAt||now,updatedAt:now,updatedBy:stamp.authorName};
    if(visibleSign(studio)!==before)studio.makeCuts.movedAt=now;
    const kept=attachedIds(makeCutsOf(studio));
    if(heldClips(studio,Date.parse(now),kept).length>MAKE_CUT_LIMITS.files)throw fail(FULL,409);
    return sweep(row,studio,{detached:[...detached].filter(id=>id&&!kept.has(id)),now});
  };
  if(action==='make_cuts_hide'){
    if(!Array.isArray(input.sceneIds)||!input.sceneIds.length||input.sceneIds.length>MAKE_CUT_LIMITS.cuts||input.sceneIds.some(value=>typeof value!=='string'))throw fail('거둘 컷을 골라 주세요.');
    const shown=[...new Set(input.sceneIds)].map(id=>items.get(id)).filter(item=>item?.shownClip);
    if(!shown.length)throw fail('손님에게 보인 컷이 아니에요. 새로 불러와 주세요.',409);
    for(const item of shown){
      detached.add(item.shownClip);
      if(item.state==='wait')items.delete(item.sceneId);else items.set(item.sceneId,{...item,at:now,shownClip:'',shownAt:'',...(input.undo!==true&&item.clip===item.shownClip?{heldClip:item.clip}:{})});
    }
    return save();
  }
  if(photo(studio))throw fail('사진 상품에는 컷별 진행이 없어요.',409);
  if(!makeCutsOn(studio)||roomStateOf({...row,studio})!=='make')throw fail('장면 이미지를 확인받고 만드는 중인 영상에서만 컷 진행을 바꿀 수 있어요.',409);
  if(typeof input.for!=='string'||!input.for)throw fail('어느 판의 컷인지 확인해 주세요.');
  if(input.for!==studio.request.approvedAt)throw fail('손님이 그사이 새 장면 이미지를 확인했어요. 새로 불러와 주세요.',409);
  const scenes=new Set(approvedScenes(studio).map(scene=>scene.id));
  if(action==='make_cuts'){
    let changed=false;
    for(const cut of cutList(input.cuts,['sceneId','state','clip'])){
      if(!STATES.includes(cut.state))throw fail('컷의 상태를 골라 주세요.');
      if(!scenes.has(cut.sceneId))throw fail('손님이 확인한 판에 없는 컷이에요. 새로 불러와 주세요.',409);
      if(cut.state==='wait'&&cut.clip)throw fail('아직 시작하지 않은 컷에는 파일을 붙이지 않아요.');
      const prev=items.get(cut.sceneId)||{sceneId:cut.sceneId,state:'wait',at:'',clip:'',shownClip:'',shownAt:''};
      const clip=cut.state==='wait'||cut.clip===''?'':cut.clip===undefined?prev.clip:pickClip(studio,cut.clip,prev);
      if(cut.clip&&cut.clip!==clip)detached.add(cut.clip);
      if(cut.state===prev.state&&clip===prev.clip)continue;
      changed=true;if(prev.clip!==clip)detached.add(prev.clip);
      if(cut.state==='wait'&&!prev.shownClip){items.delete(cut.sceneId);continue;}
      // at은 만들기 시작한 때다. 다 됐다고 해서 옮기지 않는다(손님 보기의 때가 움직이면 숨은 파일이 드러난다) — 다 된 때는 doneAt에 따로 둔다.
      const {doneAt,...rest}=prev;
      items.set(cut.sceneId,{...rest,state:cut.state,at:prev.state==='wait'||cut.state==='wait'||!prev.at?now:prev.at,...(cut.state==='done'?{doneAt:prev.state==='done'&&prev.clip===clip&&doneAt?doneAt:now}:{}),clip});
    }
    if(!changed)throw fail('바뀐 컷이 없어요.',409);
    return save();
  }
  if(action!=='make_cuts_show')throw fail('컷 진행 요청을 확인해 주세요.');
  const cuts=cutList(input.cuts,['sceneId','clip']).filter(cut=>{
    if(!uuid(cut.clip))throw fail('보여 드릴 컷 파일을 골라 주세요.');
    return items.get(cut.sceneId)?.shownClip!==cut.clip;
  });
  if(!cuts.length)throw fail('이미 손님에게 보인 컷이에요.',409);
  for(const cut of cuts){
    const item=items.get(cut.sceneId);
    // 사람이 본 바로 그 파일만 연다. 그사이 도구가 새 파일을 붙였으면 다시 보고 누르게 한다.
    if(item?.state!=='done'||item.clip!==cut.clip||!isClip(assetOf(studio,cut.clip)))throw fail('그사이 컷 파일이 바뀌었어요. 새로 불러와 다시 본 뒤 보여 주세요.',409);
  }
  for(const cut of cuts){const {heldClip,...item}=items.get(cut.sceneId);detached.add(item.shownClip);items.set(cut.sceneId,{...item,shownClip:cut.clip,shownAt:now});}
  // 첫 컷을 보여 드리면 「컷 만들기」로 함께 넘어간다. 사람이 그 칸에서 되돌렸으면 저절로 넘기지 않는다.
  if(makeStepOf(studio.request).index===0&&!steppedBackFrom(studio.request,'cuts'))studio.request=moveMake(studio.request,'cuts',now);
  return save();
}

// 직원 보기: 확인 전 클립까지 전부(클립은 id — pulse-studio.mjs view가 직원 미디어로 바꾼다). makeCutsOn은 이 방이 컷 진행을 받을 수 있을 때만 참이다.
export function staffMakeCuts(studio){
  if(!makeCutsOn(studio))return null;
  return {makeCutsOn:true,makeCutsFor:studio.request.approvedAt,makeCuts:makeCutsOf(studio)};
}
