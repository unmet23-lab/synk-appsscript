import {randomUUID} from 'node:crypto';
import {emptyStrategy,strategyOf,strategyView,applyStrategyAction,sceneStrategy} from './pulse-strategy.mjs';
import {buildClientKickoff,referenceOpensAsset} from './client-kickoff.mjs';
import {buildClientChanges} from './client-changes.mjs';
import {buildSceneRequests,recordSceneReview} from './client-scene-requests.mjs';
import {buildClientSchedule} from './client-schedule.mjs';
import {deliverableActions,applyDeliverableAction,deliverableView} from './pulse-deliverables.mjs';
import {feedbackRoundActions,applyFeedbackRoundAction,feedbackRoundsView} from './pulse-feedback-rounds.mjs';
import {previewActions,applyPreviewAction,previewsView,visiblePreviewAssetIds} from './pulse-previews.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {pagePhotoSlot} from './public/pulse-app/request-data.mjs';
import {requestActions,applyRequestAction,requestView,usesRequestFlow,kmongRefTokens,sentSceneCards,isSceneSnapshot,draftReturnsOf,cameFromOf} from './pulse-requests.mjs';
import {draftApproverId} from './workspace-owner.mjs';
import {peopleActions,applyPeopleAction,peopleRequestsView} from './pulse-people-requests.mjs';
import {addonActions,applyAddonAction,addonRequestsView} from './pulse-addons.mjs';
import {bumpCrmRevIfContactChanged} from './pulse-crm.mjs';
import {createPersonaGuard,requestClock} from './pulse-personas.mjs';
import {withTranslation,staffSources,translationStaffView,localizeCustomerProject,inlineObject} from './pulse-translations.mjs';
import {serverText,staffDisplayName,createStaffNames} from './pulse-locale.mjs';
import {postedProgressAssetIds,progressPurpose,assertProgressUpload} from './pulse-progress.mjs';
import {bonusActions,applyBonusAction,bonusView,postedBonusAssetIds,postedBonusNames,bonusPurpose,assertBonusUpload} from './pulse-bonus.mjs';
import {makeCutActions,applyMakeCutsAction,assertCutUpload,cutPurpose,customerMakeCuts,staffMakeCuts,shownCutNames} from './pulse-make-cuts.mjs';
import {payNoticesOf} from './pulse-pay-notices.mjs';
import {giftActions,applyGiftAction,assertGiftUpload,giftPurpose,giftPersonaOf,giftPlanFor,giftReady,liveGiftNames,customerGifts,staffGifts} from './pulse-gifts.mjs';
import {STUDIO_ASSET_LIMIT,privatePurpose} from './pulse-asset-purposes.mjs';
import {MESSAGE_PHOTOS,isMessagePhoto,attachedPhotoIds,messageUploadsOf,sweepUnsentPhotos} from './pulse-message-photos.mjs';
import {draftKitActions,applyDraftKitAction,sentKitAssetIds,kitStaffView} from './pulse-draft-kit.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const PREFS=['brand','goal','audience','mood','mustHave','avoid','notes'];
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function keys(value,allowed){if(!object(value)||Object.keys(value).some(key=>!allowed.includes(key)))throw fail('제작 기획 입력 항목을 확인해 주세요.');}
function text(value,max=3000,required=false){if(value===undefined&&!required)return '';if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))throw fail('입력 내용과 길이를 확인해 주세요.');const clean=value.trim();if(required&&!clean)throw fail('필수 내용을 입력해 주세요.');return clean;}
function url(value){const raw=text(value,2000);if(!raw)return '';let parsed;try{parsed=new URL(raw);}catch{throw fail('https://로 시작하는 주소를 넣어 주세요.');}if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw fail('https://로 시작하는 주소를 넣어 주세요.');return parsed.href;}
function id(value){if(typeof value!=='string'||!UUID.test(value))throw fail('기획 항목을 확인해 주세요.');return value;}
function capacity(list,max){if(list.length>=max)throw fail('이 프로젝트의 기록이 가득 찼어요. 새 프로젝트로 이어 가 주세요.',409);}
function empty(){return {schemaVersion:1,preferences:Object.fromEntries(PREFS.map(key=>[key,''])),strategy:emptyStrategy(),assets:[],references:[],concepts:[],scenes:[],selectedConcept:null,conceptSelections:[],sceneReviews:[],comments:[],history:[]};}
export {empty as emptyPulseStudio};
function studioOf(row){if(!row.studio)return empty();if(row.studio.schemaVersion!==1)throw fail('프로젝트 기획 버전을 확인해 주세요.',409);const studio=structuredClone(row.studio);studio.strategy=strategyOf(studio.strategy);return studio;}

// All creative state belongs to the authoritative clientProjects document.
// Existing project revisions, invite revocation, ACL and backup transactions
// therefore remain authoritative; this module creates no second customer login.
// localeOf(row): 프로젝트의 소통 언어(pulse-locale.mjs createProjectLocale). 손님 보기에 언어를 입히고, 영어 프로젝트의 직원 글은 번역을 함께 받는다.
// personaService(판 3): 고객 전용 인물 서비스(pulse-personas.mjs createPersonaService). 손님 보기에 인물 카드(project.persona), 직원 보기에 인물 목록(project.personas)을 싣고,
// 프로젝트 길 의뢰서를 보낼 때(request_submit) 같은 트랜잭션에서 인물을 만들거나 거둔다. 인물 문서가 없으면 두 보기 모두 키가 없다(판 3 전과 같은 모양).
// seats(운영 조각 6-B): 제작 정원(pulse-capacity.mjs createPulseCapacity — seatFor · seatsNow). 손님 · 직원 보기에 그 프로젝트의 자리(project.seat — 결제 전이고 자리가 모자랄 때만),
// 직원 보기에 종류별 자리 수(project.seats)를 싣고, 의뢰서 동작(방향 제안)에 seat를 넘긴다. 없으면(옛 조립 · 시험) 싣지 않는다.
// people(조각 ② · 11-23): 인플루언서 채널 명단(pulse-people.mjs createPulsePeople — visible · read). 새 의뢰를 보낼 때 같은 트랜잭션에서 스위치 · 칸 · 명단 판을 본다. 없으면 새 의뢰만 막힌다.
// deferMedia(names,{from,at,owner}): 기록에서 뗀 파일을 지금 지울지 늦춰 지울지 정한다(studio-media-trash.mjs createMediaTrash().defer — server.mjs가 넣어 준다).
// 돌려준 이름만 부른 쪽(server.mjs)이 커밋 뒤 바로 지운다. 기본값은 모두 돌려주기(바탕 동작 — 서비스를 직접 짓는 시험).
// deliveryArchive: 손님 전체 받기의 요약 함수(token → 요약, client-delivery-archive.mjs prepare). 손님 보기에 같은 기록 순간의 받기 요약을 싣는다.
export function createPulseStudioService({store,clientProjects,clock=()=>new Date().toISOString(),mailState=null,localeOf=()=>'ko',personaService=null,seats=null,people=null,deferMedia=names=>[...names],deliveryArchive=null}){
  // 의뢰서 액션이 전용 인물로 가는 프로젝트의 인물 판을 다시 볼 때 쓴다(방향 제안 · 제작 시작, pulse-requests.mjs).
  const personas=createPersonaGuard(store,{clock});
  function customer(token){return clientProjects.session(token);}
  function customerWrite(token,csrf){const context=customer(token);if(typeof csrf!=='string'||context.auth.body.csrf!==csrf)throw fail('고객 화면을 다시 열어 주세요.',403);return context;}
  function revision(row,value){if(!Number.isSafeInteger(value)||value!==row.revision)throw fail('그사이 프로젝트가 바뀌었어요. 최신 내용을 불러온 뒤 다시 저장해 주세요.',409);}
  function actor(row,user){return user?{author:'staff',authorId:user.id,authorName:store.get('users',user.id)?.name||'담당자'}:{author:'customer',authorId:'customer',authorName:row.customerName};}
  // 1차안 대표 검수(12-18): 의뢰서 프로젝트의 손님 장면은 보낸 판의 사본(sentSceneCards)뿐이고, 장면의 옛 판 기록(history의 장면 칸)도 손님에게 열지 않는다.
  // 대표 검수 전 장면 그림이 손님 자산 목록 · 손님 미디어 주소로 나가지 않게. 의뢰서가 없는 옛 프로젝트는 그대로다.
  const customerScenes=studio=>studio.request?sentSceneCards(studio):studio.scenes.filter(card=>card.visibility==='customer');
  const customerHistory=studio=>studio.history.filter(card=>card.visibility==='customer'&&!(studio.request&&card.type==='scene'));
  // 대표: 회사 주인 한 명(주인이 없으면 하나뿐인 활성 관리자 — workspace-owner.mjs draftApproverId). 여럿이거나 없으면 아무도 승인하지 못한다.
  function draftReviewer(user){return !!user?.id&&draftApproverId(store)===user.id;}
  // 참고자료가 여는 자산: 손님이 저장한 참고자료는 직원 자산을 새로 열지 않는다(손님 자산은 이미 열려 있다 — 직원 자산은 장면 · 소식 같은 제 길로만 열린다).
  // 소식 전용 파일은 누구의 참고자료로도 열리지 않는다(올린 소식으로만). 12-18 구현 검수 B2 · B3 · 2회차 C1 · C2.
  // 손님이 저장한 참고자료라도 직원이 그림을 직원 그림으로 바꿨으면(assetBy staff) 직원이 연 것이다(구현 검수 3회차 GA1).
  function referenceOpens(studio,ref){return referenceOpensAsset(ref,studio.assets);}
  // news:false — 올린 작업 소식 말고 다른 길(손님 자료 · 장면 · 콘셉트 · 지난 카드 · 시안 · 방향 안 · 직원 참고자료)로 열린 자산만.
  // row를 주면 지금 납품 묶음에 올린 보너스 꾸러미의 파일도 더한다(pulse-bonus.mjs). row 없이 부르는 검사(참고 자료 고르기)는 꾸러미 파일을 고르지 못한다.
  function visibleAssetIds(studio,{news=true,row=null}={}){
    const ids=new Set(studio.assets.filter(asset=>asset.author==='customer').map(asset=>asset.id));
    for(const value of [...studio.references.filter(ref=>referenceOpens(studio,ref)),...studio.concepts.filter(card=>card.visibility==='customer'),...customerScenes(studio),...customerHistory(studio)])if(value.assetId)ids.add(value.assetId);
    // 앞서 보낸 판(승인한 판 · 의견을 단 판)의 사본 그림도 손님이 이미 본 것이라 계속 연다(Fable 구현 검수 CB3 — 같은 장면을 새 그림으로 다시 보내도 앞 판의 컷이 비지 않게).
    for(const round of studio.request?.rounds||[])for(const ref of Array.isArray(round?.scenes)?round.scenes:[])if(isSceneSnapshot(ref)&&ref.assetId)ids.add(ref.assetId);
    for(const value of visiblePreviewAssetIds(studio))ids.add(value);
    // 보낸 방향 제안(지금 회차)의 그림 · 움직임 견본. 갈아 끼운 옛 안의 자산은 다시 숨는다.
    for(const option of studio.request?.directionProposal?.options||[]){ids.add(option.assetId);if(option.filmAssetId)ids.add(option.filmAssetId);}
    // 올린 작업 소식의 그림(운영 조각 4). 초안 · 거둔 소식의 그림은 다른 칸이 가리키지 않으면 숨는다.
    if(news)for(const value of postedProgressAssetIds(studio))ids.add(value);
    // 보너스 꾸러미(12-18): 지금 납품 묶음에 올린 꾸러미의 파일만. 초안 · 거둔 꾸러미와 묶음이 바뀐 뒤의 꾸러미 파일은 다른 칸이 가리키지 않으면 숨는다.
    if(row)for(const value of postedBonusAssetIds(studio,row))ids.add(value);
    // 컷 진행(12-24): 사람이 보고 보여 드린 클립만. 확인 전 클립과 앞 회차의 클립은 주소로도 열리지 않는다(pulse-make-cuts.mjs).
    if(row)for(const value of shownCutNames(studio).keys())ids.add(value);
    // 선물(12-24): 납품한 시안에 맞는, 손님에게 올린 파일만. 갈아 둔 새 파일과 거둔 선물은 주소로도 열리지 않는다(pulse-gifts.mjs).
    if(row)for(const value of liveGiftNames(studio,row).keys())ids.add(value);
    // 보낸 판의 룩 보드 그림과 가편집 소리(12-18). 꾸러미(draftKit)와 검수 대기 판에만 있는 것은 대표가 승인하기 전이라 열지 않는다.
    for(const value of sentKitAssetIds(studio))ids.add(value);
    return ids;
  }
  // 작업 소식 그림은 손님에게 직원이 올린 파일 이름을 내리지 않는다(설계 S1) — 형식만 남긴 이름. 소식 전용(purpose progress)이 아니어도 올린 소식이 가리키는 직원 그림이면 같다(GPT 서버 검수 GA1).
  // 직원 보기에는 purpose를 함께 싣는다(작업 소식 그림 progress · 손님 문의 사진 message — 직원 화면이 대표 그림 · 고르기 목록에서 문의 사진을 뺀다).
  // 직원 보기에는 올린 내용의 지문(sha256 — 12-18 드라이브 가져오기가 같은 파일을 견준다)도 싣는다. 손님 보기에는 없다.
  // 직원 보기에는 누가 올린 자료인지(author)와 의뢰서 칸(slot)을 함께 싣는다 — 손님 로고가 「저희가 올린 그림」에 서지 않고, 자동 점검이 칸을 본다(P1-2). 손님 보기에는 싣지 않는다.
  // 납품과 함께 드린 선물 파일은 손님에게 앱이 부르는 이름(「오미톡_6초 영상.mp4」 · 「오미톡_영상 표지 1.png」)으로 내린다. 직원 보기에는 purpose bonus를 싣는다(직원 그림 고르기 목록에서 뺀다).
  // 꾸러미 전용 파일이 칸 이름 없이 손님 보기에 걸리면(다른 길로 열린 옛 기록) 원본 이름 대신 형식만 남긴 이름을 내린다(GC1).
  // hideName이 글자면 그 이름에 형식만 붙인다(보낸 판의 룩 보드 'look' · 가편집 소리 'sound' — 12-18). 참이면 작업 소식과 같은 'progress'.
  const SHOWN_EXT={'image/png':'png','image/jpeg':'jpg','audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/wave':'wav','video/mp4':'mp4','video/webm':'webm'};
  const hiddenName=(asset,hideName)=>`${progressPurpose(asset)||typeof hideName!=='string'?'progress':hideName}.${SHOWN_EXT[asset.mimeType]||(asset.mimeType?.startsWith('image/')?'jpg':'bin')}`;
  // 컷 클립(cut)과 선물(gift)도 같은 규칙이다: 칸 이름(cut-1.mp4)이 있으면 그것, 없으면 용도와 형식만 남긴 이름(12-24).
  function media(row,asset,staff,hideName=false,ownName=''){const progress=progressPurpose(asset);return {id:asset.id,fileName:!staff&&ownName?ownName:!staff&&privatePurpose(asset)?`${asset.purpose}.${SHOWN_EXT[asset.mimeType]||'jpg'}`:!staff&&(progress||hideName)?hiddenName(asset,hideName):asset.fileName,mimeType:asset.mimeType,byteSize:asset.byteSize,url:staff?`/api/client-projects/${row.id}/studio/media/${asset.id}`:`/pulse/api/studio/media/${asset.id}`,...(staff&&progress?{purpose:'progress'}:staff&&privatePurpose(asset)?{purpose:asset.purpose}:staff&&isMessagePhoto(asset)?{purpose:'message'}:{}),...(staff&&asset.author?{author:asset.author==='customer'?'customer':'staff'}:{}),...(staff&&typeof asset.slot==='string'&&asset.slot?{slot:asset.slot}:{}),...(staff&&typeof asset.sha256==='string'?{sha256:asset.sha256}:{})};}
  // 이 보기에서 파일마다 무엇을 내릴지. 손님 화면의 목록과 「파일 받기」 머리글(customerMedia)이 같은 이름을 쓰게 한 곳에서 짓는다(12-23).
  function mediaMaker(row,studio,staff){
    const posted=new Set(postedProgressAssetIds(studio)),kitIds=staff?new Set():sentKitAssetIds(studio),ownNames=staff?new Map():new Map([...postedBonusNames(studio,row,localeOf(row)),...shownCutNames(studio),...liveGiftNames(studio,row,localeOf(row))]);
    // 보낸 판의 룩 보드 · 가편집 소리에 쓴 직원 파일도 손님에게 직원 파일 이름을 내리지 않는다(12-18 — 작업 소식 그림과 같은 결).
    const hide=asset=>asset.author==='customer'?false:posted.has(asset.id)?true:kitIds.has(asset.id)?(asset.mimeType?.startsWith('image/')?'look':'sound'):false;
    return asset=>media(row,asset,staff,hide(asset),ownNames.get(asset.id)||'');
  }
  function view(row,staff=false){
    const studio=studioOf(row),visible=visibleAssetIds(studio,{row}),make=mediaMaker(row,studio,staff);
    const assetMap=new Map(studio.assets.filter(asset=>staff||visible.has(asset.id)).map(asset=>[asset.id,make(asset)]));
    const card=value=>{const {authorId,...safe}=value;return {...safe,...(value.assetId&&assetMap.has(value.assetId)?{media:assetMap.get(value.assetId)}:{})};};
    const concepts=studio.concepts.filter(value=>staff||value.visibility==='customer'),scenes=staff?studio.scenes:customerScenes(studio);
    const publicTarget=(type,target)=>type==='project'||(type==='concept'?concepts:scenes).some(value=>value.id===target);
    const selection=value=>value?{...card(value),current:concepts.some(item=>item.id===value.conceptId&&item.revision===value.conceptRevision&&item.visibility==='customer')}:null;
    const peopleView=peopleRequestsView(studio,{staff});
    const addonsView=addonRequestsView(studio,{staff});
    // 보너스 꾸러미(12-18): 파일 id를 이 보기의 미디어(손님 주소 · 숨긴 이름 / 직원 주소)로 바꿔 싣는다. 사라진 파일은 빠진다.
    const bonusRaw=bonusView(studio,{staff,row,now:clock()}),mediaOf=value=>value&&assetMap.has(value)?assetMap.get(value):null;
    const bonus=bonusRaw?{...bonusRaw,reel:mediaOf(bonusRaw.reel),thumbnails:bonusRaw.thumbnails.map(mediaOf).filter(Boolean)}:null;
    // 컷 진행(12-24): 손님에게는 보인 클립의 미디어만, 직원에게는 확인 전 클립까지. 입금 알림 목록은 직원만 본다(손님에게는 request.payment.notice 하나).
    const cutsRaw=staff?staffMakeCuts(studio):customerMakeCuts(studio);
    const cuts=!cutsRaw?{}:staff?{makeCutsOn:cutsRaw.makeCutsOn,makeCutsFor:cutsRaw.makeCutsFor,...(cutsRaw.makeCuts?{makeCuts:{...cutsRaw.makeCuts,items:cutsRaw.makeCuts.items.map(item=>({...item,clip:mediaOf(item.clip),shownClip:mediaOf(item.shownClip)}))}}:{})}
      :{makeCuts:{...cutsRaw,cuts:cutsRaw.cuts.map(cut=>cut.clip?{...cut,clip:mediaOf(cut.clip)}:cut)}};
    // 선물(12-24): 손님에게는 서 있는 것만 싣고, 없으면 칸 자체가 없다(올라가지 않은 선물이 있다는 낌새를 내리지 않는다).
    // 직원에게는 전부와 넣을 종류(giftPlan) · 지금 납품을 올리면 함께 올라갈 것이 다 됐는지(giftReady) · 이 서버가 선물과 함께 올리기를 안다는 표시(giftsOn · publishWithGift)를 싣는다.
    const medias=ids=>ids.map(mediaOf).filter(Boolean),persona=staff&&studio.request?giftPersonaOf(store,{...row,studio}):null;
    const sent=staff?[]:customerGifts(studio,row).map(gift=>({kind:gift.kind,assets:medias(gift.assets).map(({id,url,fileName,mimeType,byteSize})=>({id,url,fileName,mimeType,byteSize})),at:gift.at}));
    const gifts=!staff?(sent.length?{gifts:sent}:{}):!studio.request?{}:{gifts:staffGifts(studio,row,persona).map(gift=>({...gift,assets:medias(gift.assets),...(gift.shown?{shown:{...gift.shown,assets:medias(gift.shown.assets)}}:{})})),giftsOn:true,publishWithGift:true,giftPlan:giftPlanFor(studio,persona),giftReady:giftReady(studio,row,persona)};
    // 1차안 꾸러미(12-18)는 직원 보기에만 싣는다. 손님은 대표가 승인한 판(request.rounds의 look · sound)만 본다.
    const kit=staff&&studio.request?kitStaffView(studio,localeOf(row)):null;
    return {schemaVersion:1,request:requestView(studio,{staff}),...(kit?{draftKit:kit}:{}),...(peopleView?{people:peopleView}:{}),...(addonsView?{addons:addonsView}:{}),...(bonus?{bonus}:{}),...cuts,...gifts,...(staff&&studio.request?{payNotices:payNoticesOf(studio),draftReturns:draftReturnsOf(studio),...(cameFromOf(studio.cameFrom)?{cameFrom:cameFromOf(studio.cameFrom)}:{})}:{}),preferences:studio.preferences,strategy:strategyView(studio.strategy),deliverables:deliverableView(studio,row,staff),feedbackRounds:feedbackRoundsView(studio,row,staff),previews:previewsView(studio,row,staff),assets:[...assetMap.values()],references:studio.references.map(card),concepts:concepts.map(card),scenes:scenes.map(card),selectedConcept:selection(studio.selectedConcept),conceptSelections:studio.conceptSelections.map(selection),sceneReviews:studio.sceneReviews.filter(value=>staff||scenes.some(scene=>scene.id===value.sceneId)).map(value=>({...card(value),current:scenes.some(item=>item.id===value.sceneId&&item.revision===value.sceneRevision&&item.visibility==='customer')})),comments:studio.comments.filter(value=>staff||value.visibility==='customer'&&publicTarget(value.targetType,value.targetId)).map(card),cardRevisions:(staff?studio.history:customerHistory(studio)).map(card)};
  }
  // 메일 알림(판 2): 손님 보기에는 켜졌는지와 가린 주소만, 직원 보기에는 연결 · 순간별 상태.
  const customerMail=row=>{try{return mailState?.customer?.(row)||null;}catch{return null;}};
  const staffMail=row=>{try{return mailState?.staff?.(row)||null;}catch{return null;}};
  // 손님 보기의 언어(판 2): 단계 이름 · 직원 글 번역 · 담당자 영문 표시 이름을 보기 때 입힌다(저장값은 그대로).
  // 담당자 이름(머리)은 지금 담당자의 표시 이름, 직원 글의 작성자는 글마다 그 직원의 표시 이름(createStaffNames — GPT GA1).
  function localized(row,project){const locale=localeOf(row);if(locale==='ko')return project;const owner=store.get('users',row.ownerId);return localizeCustomerProject(project,{map:row.studio?.translations,locale,text:value=>serverText(locale,value),producer:staffDisplayName(locale,owner,project.ownerName),staffName:createStaffNames(locale,{owner,users:store.all?.('users')||[]})});}
  const seatOf=row=>seats&&row?.studio?.request?seats.seatFor(row):null;
  // 손님 전체 받기(12-18 · 설계 3절): 프로젝트 보기와 같은 기록 순간에 받기 요약을 계산해 싣는다 — 화면이 그린 묶음과 보내는 지문이 같은 순간에서 온다
  // (3회차 설계 검토 B). 화면에 필요한 것만(지문 · 파일 수 · 크기 · 보너스 포함). 413이면 {many:true}, 그 밖의 거절(납품 전 · 숨긴 최종본 ·
  // 꾸러미 파일 없음 · 닫힌 방)은 칸을 싣지 않는다. 방 읽기는 깨지 않는다.
  function archiveOf(token){if(!deliveryArchive)return null;try{const sum=deliveryArchive(token);return /^[a-f0-9]{64}$/.test(sum?.fingerprint||'')?{fingerprint:sum.fingerprint,counts:{files:sum.counts.files,finals:sum.counts.finals},totalBytes:sum.totalBytes,bonus:!!sum.bonus}:null;}catch(error){if(error?.status===413)return {many:true};
    // 뜻한 거절(납품 전 · 숨긴 최종본 409 등)은 조용히 줄을 빼고, 뜻밖의 오류는 서버 기록에 남긴다 — 단추만 사라지고 까닭을 못 찾는 일이 없게(4회차 Fable CC2).
    if(!error?.status)console.error('[pulse-delivery-archive] summary failed:',String(error?.message||error).slice(0,160));return null;}}
  function customerState(token){const {row}=customer(token),result=clientProjects.read(token),mail=customerMail(row),seat=seatOf(row),persona=personaService?.customerView(row,localeOf(row)),removed=persona?null:personaService?.removedView?.(row),archive=archiveOf(token);return {...result,project:{...localized(row,{...result.project,studio:view(row),requestFlow:usesRequestFlow(row,studioOf(row)),...(mail?{mail}:{}),...(seat?{seat}:{})}),...(persona?{persona}:{}),...(removed?{personaRemoved:removed}:{}),...(archive?{deliveryArchive:archive}:{})}};}
  function staffState(user,projectId){
    const row=clientProjects.project(user,projectId),{inviteHash,inviteRevision,inviteCodeHash,inviteCodeRevision,notificationEvents,studio,requestRetentionNotice,retirePendingUnlink,...safe}=row;
    let canEdit=true;try{clientProjects.project(user,projectId,true);}catch{canEdit=false;}
    // Staff media must use staff routes. A staff session cannot impersonate
    // a customer's capability merely to render an image or video.
    const versions=row.versions.map(version=>({...version,...(version.media?{media:{...media(row,version.media,true),url:'/api/client-media/'+version.media.id}}:{})}));
    const mail=staffMail(row),translation=translationStaffView(studioOf(row),row,localeOf(row)),listed=personaService?personaService.staffList(user,projectId):null,personaList=listed?.personas||[];
    const seat=seatOf(row),seatsNow=seats&&row.studio?.request?seats.seatsNow():null;
    // 의뢰 기록 90일 시계(판 4 설계 11-7): 예고가 나갔거나 날짜를 못 읽을 때만 데스크가 한 줄로 보인다. requestRetentionNotice(저장된 예고)는 낡을 수 있어 싣지 않는다.
    const clock90=requestClock(store,row,clock()),requestRetention=clock90&&(clock90.unclear||clock90.noticed)?clock90:null;
    return {project:{...safe,requestFlow:usesRequestFlow(row,studioOf(row)),draftReviewer:draftReviewer(user),draftApproverSet:draftApproverId(store)!==null,...(requestRetention?{requestRetention}:{}),...(mail?{mail}:{}),...(seat?{seat}:{}),...(seatsNow?{seats:seatsNow}:{}),...(translation?{translation}:{}),...(personaList.length?{personas:personaList}:{}),...(listed?.removed?{personaRemoved:listed.removed}:{}),versions,kickoff:buildClientKickoff(row,{now:clock(),canEdit}),changes:buildClientChanges(row,{now:clock(),canEdit}),sceneRequests:buildSceneRequests(row,clientProjects.sceneRequestContext(row,user)),schedule:buildClientSchedule(row,{now:clock(),canEdit,reviewerId:clientProjects.sceneRequestContext(row,user).reviewerId}),ownerName:store.get('users',row.ownerId)?.name||'담당자',reviewerName:store.get('users',row.reviewerId)?.name||'',inviteActive:!!inviteHash&&Date.parse(row.inviteExpiresAt)>Date.parse(clock()),studio:view(row,true)},canEdit};
  }
  // 보너스 꾸러미 전용 파일은 꾸러미 칸에만 붙는다(컷 클립 · 선물 파일도 같다 — 12-24) — 참고 자료 · 기획 카드에 붙여 손님에게 다른 이름 · 다른 때에 열리지 않게(12-18 구현 검수 GC1).
  function asset(studio,assetId,{image=false}={}){if(!assetId)return null;const found=studio.assets.find(value=>value.id===id(assetId));if(!found||privatePurpose(found)||image&&!found.mimeType.startsWith('image/'))throw fail(image?'프로젝트의 이미지 자료를 선택해 주세요.':'이 프로젝트의 자료를 선택해 주세요.',404);return found;}
  function pointer(studio,input,{image=false}={}){const found=asset(studio,input.assetId,{image});return {assetId:found?.id||null,imageUrl:image?url(input.imageUrl):undefined};}
  // 손님 쓰기의 장면은 손님이 보는 장면(의뢰서 프로젝트는 보낸 판 사본)에서 찾는다 — 승인 뒤 직원이 장면을 고쳐도 손님이 본 판에 의견을 남길 수 있다(Fable 구현 검수 CB1).
  function published(studio,type,targetId,targetRevision,customerSide=false){const found=(customerSide&&type==='scenes'?customerScenes(studio):studio[type]).find(value=>value.id===id(targetId));if(!found||found.visibility!=='customer')throw fail('이 카드를 찾지 못했어요. 최신 내용을 불러와 주세요.',404);if(found.revision!==targetRevision)throw fail('카드 내용이 바뀌었어요. 최신 내용을 불러와 주세요.',409);return found;}
  function commit(row,studio,event,who){
    if(Buffer.byteLength(JSON.stringify(studio),'utf8')>1500000)throw fail('이 프로젝트의 기록이 가득 찼어요. 새 프로젝트로 이어 가 주세요.',409);
    const at=clock();clientProjects.commitWorkflow({...row,studio,revision:row.revision+1,updatedAt:at,history:[...row.history,{id:randomUUID(),action:event,actor:who.authorId,at}].slice(-300)});
  }
  /* 크몽 주문 번호 중복(GD2): 다른 프로젝트의 확인 결제(보관 여부와 상관없이)에 같은 번호(대소문자 무시)가 있는지. */ /* GE1(v4): 크몽 확인 결제의 메모(ref)에 적힌 번호도 견준다. */ /* GA21(v4-r2): 번호와 메모를 kmongRefTokens 한 기준(앞뒤 기호 벗김 · 소문자 · 날짜 제외)으로 견준다. */ const hasKmongOrderNo=(no,id)=>{const norm=v=>String(v||'').trim().replace(/^[#([{"']+|[\])}"'.,:;]+$/g,'').toLowerCase(),target=norm(no);return !!target&&store.all('clientProjects').some(other=>{const otherPay=other?.studio?.request?.payment;return other?.id!==id&&otherPay?.status==='confirmed'&&(norm(otherPay.kmongOrderNo)===target||otherPay.channel==='kmong'&&kmongRefTokens(otherPay.ref).includes(target));});}; function mutate(row,input,user=null){
    const base=['action','revision'],studio=studioOf(row),who=actor(row,user),at=clock(),stamp={...who,at};revision(row,input?.revision);
    const fields={save_translation:['key','text','status'],save_strategy:['strategy'],request_strategy_review:[],confirm_strategy:['strategyRevision'],save_preferences:['preferences'],save_reference:['id','label','url','assetId','preference','reason'],remove_reference:['id'],select_concept:['conceptId','conceptRevision','text'],review_scene:['sceneId','sceneRevision','status','text'],comment:['targetType','targetId','targetRevision','text'],save_concept:['id','title','description','tagline','imageUrl','assetId','visibility'],save_scene:['id','title','description','narration','screenText','duration','imageUrl','assetId','visibility','purpose','valueNumbers','translation'],reorder_scenes:['ids']};
    const extensions=[{fields:deliverableActions,apply:applyDeliverableAction},{fields:feedbackRoundActions,apply:applyFeedbackRoundAction},{fields:previewActions,apply:applyPreviewAction},{fields:requestActions,apply:applyRequestAction},{fields:draftKitActions,apply:applyDraftKitAction},{fields:peopleActions,apply:applyPeopleAction},{fields:addonActions,apply:applyAddonAction},{fields:bonusActions,apply:applyBonusAction},{fields:makeCutActions,apply:applyMakeCutsAction},{fields:giftActions,apply:input=>applyGiftAction({...input,persona:giftPersonaOf(store,input.row)})}];
    const extension=object(input)?extensions.find(value=>value.fields(input.action)):null;
    if(!object(input)||!Object.hasOwn(fields,input.action)&&!extension)throw fail('기획 요청을 확인해 주세요.');keys(input,[...base,...(extension?extension.fields(input.action):fields[input.action])]);
    const action=input.action;
    // 확장 동작이 돌려준 removed(작업 소식에서 거둔 그림의 파일 이름)는 deferMedia에 넘기고, 돌려받은 이름만 커밋 뒤에 지우도록 부른 쪽으로 넘긴다
    // (쓰기가 켜졌으면 같은 트랜잭션에서 늦춘 지우기에 적혀 하루 뒤 지워진다 — studio-media-trash.mjs).
    if(extension){const prevRow=structuredClone(row);const outcome=extension.apply({studio,row,input,staff:!!user,reviewer:draftReviewer(user),stamp,personas,locale:localeOf(row),seat:seats?seatRow=>seats.seatFor(seatRow):null,people,hasKmongOrderNo});if(action==='request_submit'&&personaService)personaService.afterProjectSubmit(row,studio.request.answers);bumpCrmRevIfContactChanged(store,prevRow,{...row,studio},at);commit(row,studio,'PULSE 제작 '+action,who);const now=Array.isArray(outcome?.removed)&&outcome.removed.length?deferMedia(outcome.removed.map(file=>file.diskName),{from:outcome.from||(/^bonus_/.test(action)?'bonus':'progress'),at,owner:'project:'+row.id}):[];return now.length?{removed:now.map(diskName=>({diskName}))}:undefined;}
    // 담당자 글 번역 하나 넣기 · 고치기(다국어 판 2). 키는 지금 손님에게 보이는 직원 글 칸이어야 하고, 빈 글자면 그 번역을 지운다.
    if(action==='save_translation'){
      if(!user)throw fail('담당자 화면에서만 할 수 있어요.',403);
      const locale=localeOf(row),source=typeof input.key==='string'?staffSources(studio,row).get(input.key):null;
      if(locale==='ko')throw fail('한국어 프로젝트는 번역을 따로 두지 않아요.',409);
      if(!source)throw fail('번역할 글을 찾지 못했어요. 최신 내용을 불러와 주세요.',404);
      studio.translations=withTranslation(studio.translations,{key:input.key,source:source.text,max:source.max,text:input.text,status:input.status===undefined?'reviewed':input.status,locale,by:who.authorId,at});
      commit(row,studio,'PULSE 번역 저장',who);return;
    }
    if(['save_concept','save_scene','reorder_scenes'].includes(action)&&!user)throw fail('기획안은 담당자만 고칠 수 있어요.',403);
    if(['select_concept','review_scene'].includes(action)&&user)throw fail('고객의 선택과 확인은 고객 화면에서만 남길 수 있어요.',403);
    if(['save_strategy','request_strategy_review','confirm_strategy'].includes(action)){
      const next=applyStrategyAction(studio.strategy,input,stamp);
      // 바뀐 칸이 없는 저장은 기록·버전·알림을 만들지 않는다.
      if(action==='save_strategy'&&next===studio.strategy)return;
      studio.strategy=next;
    }else if(action==='save_preferences'){
      keys(input.preferences,PREFS);studio.preferences=Object.fromEntries(PREFS.map(key=>[key,text(input.preferences[key],key==='notes'?3000:1500)]));
    }else if(action==='save_reference'){
      const found=input.id?studio.references.find(value=>value.id===id(input.id)):null;if(input.id&&!found)throw fail('참고자료를 찾지 못했어요.',404);
      if(!['like','avoid','neutral'].includes(input.preference))throw fail('이 자료가 좋은지, 피하고 싶은지 골라 주세요.');
      const referenceAsset=asset(studio,input.assetId),referenceUrl=url(input.url);if(!referenceAsset&&!referenceUrl)throw fail('이미지를 올리거나 https://로 시작하는 주소를 넣어 주세요.');
      if(!user&&referenceAsset&&!visibleAssetIds(studio).has(referenceAsset.id))throw fail('공개된 프로젝트 자료를 선택해 주세요.',404);
      if(!user&&referenceAsset&&referenceAsset.author!=='customer'&&(!found||found.assetId!==referenceAsset.id)&&(progressPurpose(referenceAsset)||!visibleAssetIds(studio,{news:false}).has(referenceAsset.id)))throw fail('작업 소식의 자료는 참고자료로 저장할 수 없어요. 소식에서 크게 보며 확인해 주세요.',409);
      if(user&&referenceAsset&&progressPurpose(referenceAsset))throw fail('작업 소식 전용 파일은 참고자료로 쓸 수 없어요. 손님에게 보이려면 소식으로 올려 주세요.',409);
      if(found&&!user&&found.author!=='customer'&&(found.label!==text(input.label,160,true)||found.url!==referenceUrl||found.assetId!==(referenceAsset?.id||null)))throw fail('제작팀이 올린 자료는 바꿀 수 없어요. 어떤 쪽인지와 이유만 남겨 주세요.',403);
      if(!found)capacity(studio.references,60);
      // 직원이 손님 참고자료의 그림을 직원 그림으로 바꾸면 그 그림은 직원이 연 것으로 적는다. 그림이 그대로면 앞 표시를 잇고, 손님이 그림을 바꾸면 지운다.
      const staffPick=!!user&&!!referenceAsset&&referenceAsset.author!=='customer'&&found?.author==='customer'&&found.assetId!==referenceAsset.id,keepPick=found?.assetBy==='staff'&&!!referenceAsset&&found.assetId===referenceAsset.id;
      const value={id:found?.id||randomUUID(),label:text(input.label,160,true),url:referenceUrl,assetId:referenceAsset?.id||null,preference:input.preference,reason:text(input.reason),...stamp,...(found?{author:found.author,authorId:found.authorId,authorName:found.authorName}:{}),...(staffPick||keepPick?{assetBy:'staff'}:{}),updatedAt:at};
      if(found)studio.references[studio.references.indexOf(found)]=value;else studio.references.push(value);
    }else if(action==='remove_reference'){
      const found=studio.references.find(value=>value.id===id(input.id));if(!found)throw fail('참고자료를 찾지 못했어요.',404);if(!user&&found.author!=='customer')throw fail('제작팀이 올린 자료를 지우거나 바꾸려면 담당자에게 말해 주세요.',403);studio.references=studio.references.filter(value=>value.id!==found.id);
    }else if(action==='save_concept'||action==='save_scene'){
      const isConcept=action==='save_concept',list=isConcept?studio.concepts:studio.scenes,found=input.id?list.find(value=>value.id===id(input.id)):null;
      if(input.id&&!found)throw fail('이 카드를 찾지 못했어요.',404);if(!['internal','customer'].includes(input.visibility))throw fail('기획 공개 범위를 선택해 주세요.');
      if(found){capacity(studio.history,200);studio.history.push({...found,type:isConcept?'concept':'scene'});}else capacity(list,isConcept?12:60);
      const value={id:found?.id||randomUUID(),title:text(input.title,160,true),description:text(input.description),...pointer(studio,input,{image:true}),visibility:input.visibility,revision:(found?.revision||0)+1,...stamp};
      if(isConcept)value.tagline=text(input.tagline,500);
      else{if(typeof input.duration!=='number'||!Number.isFinite(input.duration)||input.duration<0.1||input.duration>600)throw fail('장면 길이는 0.1초에서 600초 사이로 입력해 주세요.');Object.assign(value,{narration:text(input.narration,1500),screenText:text(input.screenText,1500),duration:input.duration},sceneStrategy(input,found,studio.strategy));}
      if(found)list[list.indexOf(found)]=value;else list.push(value);
      // 장면 제목 · 설명의 손님 언어 번역을 함께 받을 수 있다(영어 프로젝트에서 글 콘티를 보내려면 손님에게 보이는 장면마다 있어야 한다 — pulse-requests send_draft).
      if(!isConcept&&input.translation!==undefined){const said=inlineObject(input.translation,['title','description']),locale=localeOf(row);if(locale!=='ko'){let map=studio.translations;for(const [field,max]of [['title',160],['description',3000]])if(said[field]!==undefined)map=withTranslation(map,{key:`scene:${value.id}:${field}`,source:value[field],max,text:said[field],status:'reviewed',locale,by:who.authorId,at});studio.translations=map;}}
    }else if(action==='reorder_scenes'){
      if(!Array.isArray(input.ids)||input.ids.length!==studio.scenes.length||new Set(input.ids).size!==input.ids.length||input.ids.some(value=>!studio.scenes.some(scene=>scene.id===value)))throw fail('모든 장면을 한 번씩 포함해 주세요.');
      studio.scenes=input.ids.map(value=>studio.scenes.find(scene=>scene.id===value));
    }else if(action==='select_concept'){
      const concept=published(studio,'concepts',input.conceptId,input.conceptRevision);if(!concept.assetId&&!concept.imageUrl)throw fail('그림이 준비된 콘셉트만 고를 수 있어요.',409);capacity(studio.conceptSelections,120);
      studio.selectedConcept={id:randomUUID(),conceptId:concept.id,conceptRevision:concept.revision,title:concept.title,text:text(input.text),...stamp};studio.conceptSelections.push(studio.selectedConcept);
    }else if(action==='review_scene'){
      const scene=published(studio,'scenes',input.sceneId,input.sceneRevision,!user);if(!['confirmed','changes','comment'].includes(input.status))throw fail('장면 의견 종류를 골라 주세요.');
      const review={id:randomUUID(),sceneId:scene.id,sceneRevision:scene.revision,title:scene.title,status:input.status,text:text(input.text,3000,input.status!=='confirmed'),...stamp},context={...clientProjects.sceneRequestContext(row),at};
      // 이 장면 판의 마지막 기록이 이미 확인이고 이 확인을 기다리는 수정 요청도 없으면, 같은 확인은 기록·버전·알림을 만들지 않는다(11-02 — 누를 때마다 같은 확인이 쌓였다).
      // 담당자 제출 전에 미리 확인해 둔 판이라도, 제출 뒤의 확인은 수정 요청을 끝내는 새 확인이다(client-scene-requests).
      if(input.status==='confirmed'&&studio.sceneReviews.filter(value=>value.sceneId===scene.id&&value.sceneRevision===scene.revision).at(-1)?.status==='confirmed'&&recordSceneReview({...row,studio},review,context)===row.sceneRequestWorkflows)return;
      capacity(studio.sceneReviews,240);studio.sceneReviews.push(review);
      const sceneRequestWorkflows=recordSceneReview({...row,studio},review,context);if(sceneRequestWorkflows)row={...row,sceneRequestWorkflows};
    }else if(action==='comment'){
      if(!['project','concept','scene'].includes(input.targetType))throw fail('의견을 남길 곳을 찾지 못했어요.');
      let target=null;if(input.targetType!=='project'){
        const list=input.targetType==='concept'?'concepts':'scenes';target=(list==='scenes'&&!user?customerScenes(studio):studio[list]).find(value=>value.id===id(input.targetId));
        if(!target||!user&&target.visibility!=='customer')throw fail('이 카드를 찾지 못했어요.',404);if(target.revision!==input.targetRevision)throw fail('카드 내용이 바뀌었어요. 최신 내용을 불러와 주세요.',409);
      }else if(input.targetId!=null||input.targetRevision!=null)throw fail('프로젝트 의견에는 별도 장면을 지정하지 마세요.');
      capacity(studio.comments,200);studio.comments.push({id:randomUUID(),targetType:input.targetType,targetId:target?.id||null,targetRevision:target?.revision||null,visibility:target?.visibility==='internal'?'internal':'customer',text:text(input.text,3000,true),...stamp});
    }
    commit(row,studio,'PULSE 기획 '+action,who);
  }
  function customerMutate(token,csrf,input){return store.transaction(()=>{const {row}=customerWrite(token,csrf);mutate(row,input);return customerState(token);});}
  // removed: 작업 소식에서 거둬 기록을 뺀 그림 파일(운영 조각 4) — 이 트랜잭션이 커밋된 뒤 부른 쪽(server.mjs)이 디스크에서 지운다. 없으면 키가 없다.
  function staffMutate(user,projectId,input){return store.transaction(()=>{const row=clientProjects.project(user,projectId,true),outcome=mutate(row,input,user),state=staffState(user,projectId);return outcome?.removed?{...state,removed:outcome.removed}:state;});}
  // 크몽 주문으로 방 열기(12-18 설계 3절 · 설계 검토 CA1): 새 프로젝트와 크몽 선결제를 한 트랜잭션에 적는다 — 결제 확인이 막히면(겹치는 주문 번호 등) 프로젝트도 만들지 않아
  // 의뢰서 틀 없는 빈 방이 남지 않는다. 초대는 그다음 요청이고, 실패해도 데스크의 「초대 링크 만들기」로 이어 한다.
  function createKmongProject(user,input){
    if(!object(input)||!object(input.kmong))throw fail('크몽 주문 칸을 확인해 주세요.');
    const {kmong,...fields}=input;keys(kmong,['orderNo','package','paidOn']);
    if(typeof kmong.orderNo!=='string'||!kmong.orderNo.trim())throw fail('크몽 주문 번호를 적어 주세요.');
    if(typeof kmong.package!=='string'||!kmong.package)throw fail('크몽에서 산 구성을 골라 주세요.');
    if(kmong.paidOn!==undefined&&typeof kmong.paidOn!=='string')throw fail('결제한 날을 확인해 주세요.');
    return store.transaction(()=>{
      const created=clientProjects.save(user,fields),row=clientProjects.project(user,created.project.id,true);
      mutate(row,{action:'payment_confirm',revision:row.revision,prepaid:true,channel:'kmong',kmongOrderNo:kmong.orderNo,package:kmong.package,...(kmong.paidOn?{paidOn:kmong.paidOn}:{})},user);
      return {project:staffState(user,row.id).project};
    });
  }
  function assertCustomerUpload(token,csrf,value){const {row}=customerWrite(token,csrf);revision(row,value);capacity(studioOf(row).assets,STUDIO_ASSET_LIMIT);return row;}
  // purpose 'progress': 작업 소식 그림과 클립 — 의뢰서가 있는 프로젝트에서 소식 전용 파일 40개, 그 가운데 클립 12개까지(pulse-progress.mjs). mimeType: 올리는 형식(클립이면 클립 상한도 본다).
  // purpose 'bonus': 보너스 꾸러미 파일 — 꾸러미가 있는 상품에서 12개까지(pulse-bonus.mjs). mimeType은 올리는 형식(사진 상품에 영상을 막는다).
  // purpose 'cut': 컷 클립 — 제작 중인 영상 상품에서 MAKE_CUT_LIMITS.files개까지, MP4만(pulse-make-cuts.mjs).
  // purpose 'gift': 선물 파일 — 꾸러미가 있는 상품에서 14개까지, MP4 · PNG · JPG(pulse-gifts.mjs).
  function assertStaffUpload(user,projectId,value,{purpose='',mimeType=''}={}){const row=clientProjects.project(user,projectId,true);revision(row,value);const studio=studioOf(row);capacity(studio.assets,STUDIO_ASSET_LIMIT);if(purpose==='progress')assertProgressUpload(studio,{now:clock(),clip:/^video\//.test(mimeType)});if(purpose==='bonus')assertBonusUpload(studio,{now:clock(),mimeType});if(purpose==='cut')assertCutUpload(studio,{row,now:clock(),mimeType});if(purpose==='gift')assertGiftUpload(studio,{now:clock(),mimeType});return row;}
  function addAsset(row,metadata,user){const studio=studioOf(row);capacity(studio.assets,STUDIO_ASSET_LIMIT);if(metadata?.purpose==='progress')assertProgressUpload(studio,{now:clock(),clip:/^video\//.test(String(metadata.mimeType||''))});if(metadata?.purpose==='bonus')assertBonusUpload(studio,{now:clock(),mimeType:metadata.mimeType});if(cutPurpose(metadata))assertCutUpload(studio,{row,now:clock(),mimeType:metadata.mimeType});if(giftPurpose(metadata))assertGiftUpload(studio,{now:clock(),mimeType:metadata.mimeType});const who=actor(row,user);studio.assets.push({...metadata,...who,at:clock()});commit(row,studio,'PULSE 기획 자료 등록',who);}
  function customerUpload(token,csrf,value,metadata){return store.transaction(()=>{const row=assertCustomerUpload(token,csrf,value);addAsset(row,metadata);const result=customerState(token);return {...result,asset:result.project.studio.assets.find(asset=>asset.id===metadata.id)};});}
  function staffUpload(user,projectId,value,metadata){return store.transaction(()=>{const row=assertStaffUpload(user,projectId,value,{purpose:metadata?.purpose||'',mimeType:metadata?.mimeType||''});addAsset(row,metadata,user);const result=staffState(user,projectId);return {...result,asset:result.project.studio.assets.find(asset=>asset.id===metadata.id)};});}
  function customerMedia(token,assetId){const {row}=customer(token),studio=studioOf(row),found=studio.assets.find(value=>value.id===id(assetId));if(!found||!visibleAssetIds(studio,{row}).has(found.id))throw fail('자료를 찾지 못했어요.',404);return {...found,fileName:mediaMaker(row,studio,false)(found).fileName};}
  function staffMedia(user,projectId,assetId){const row=clientProjects.project(user,projectId),found=studioOf(row).assets.find(value=>value.id===id(assetId));if(!found)throw fail('자료를 찾지 못했어요.',404);return found;}
  // 접수 뒤 손님이 보낸 파일을 프로젝트에 붙인다. 화면에 띄울 수 있는 형식은 자료함으로, 나머지는 내려받기 전용(intake)으로 간다.
  // 방 안 의뢰서 읽기(12-18 초대 손님, pulse-requests.mjs readProjectPage)의 세 고리. 쓰는 중(writing)인 의뢰서에만 열고, 번호표로 앞뒤를 가린다.
  // 번호표(readSeq)와 시작 표시(readId)는 서버 안 칸이라 리비전을 올리지 않고 행에 바로 적는다(문의 사진 거두기와 같은 길). 의뢰서 틀이 없으면 커밋으로 만든다.
  const READ_LATE='화면을 새로 고친 뒤 다시 시도해 주세요.';
  // 읽은 사진을 붙일 칸: 그 갈래의 자료 장에 보이는 사진 칸(설계 검토 CA13). 매장 · 앱 · 브랜드에는 정면 사진 칸이 없다.
  // 종류는 화면의 채우기 규칙과 같이 고른다: 손님이 정한 종류가 있으면 그것, 앞 읽기가 넣은 종류 그대로이거나 비었으면 이번 읽기의 추천.
  const readPhotoSlot=(request,read)=>{
    const mine=request?.answers?.kind,was=request?.read?.rec?.kind;
    return pagePhotoSlot(request?.answers?.pendingProduct?'':mine&&mine!==was?mine:read?.rec?.kind||mine);
  };
  function readableRequest(row){
    if(row.stage==='archived')throw fail('보관된 프로젝트예요.',409);
    const request=row.studio?.request;
    if(request&&request.status!=='writing')throw fail('이미 보낸 의뢰서예요.',409);
    return request;
  }
  function startRequestRead(token,csrf){return store.transaction(()=>{
    const {row}=customerWrite(token,csrf),request=readableRequest(row);
    if(!request){const studio=studioOf(row);studio.request={schemaVersion:1,number:'',status:'writing',answers:{},files:[],asks:[],notes:[],rounds:[],readSeq:1};commit(row,studio,'PULSE 제작 request_read_start',actor(row));return {room:row.id,turn:1};}
    const turn=(Number(request.readSeq)||0)+1;
    store.put('clientProjects',row.id,{...row,studio:{...row.studio,request:{...request,readSeq:turn}}});
    return {room:row.id,turn};
  });}
  function beginRequestRead(token,csrf,ticket,aborted){store.transaction(()=>{
    const {row}=customerWrite(token,csrf),request=readableRequest(row);
    if(!request||row.id!==ticket?.room||aborted()||Number(request.readId)>ticket.turn)throw fail(READ_LATE,409);
    store.put('clientProjects',row.id,{...row,studio:{...row.studio,request:{...request,readId:ticket.turn}}});
  });}
  // 적기: 다시 상태 · 번호 · 연결을 본다. 주소만 넣은 읽기가 실패했으면(keepOld) 앞서 읽은 것을 그대로 둔다.
  // 성공하면 앞선 읽기가 붙인 파일(source 'page'이고 손님 자산이며 장면 · 되묻기 · 문의 사진에 쓰이지 않는 것)을 떼고 새 파일을 붙인다. 뗀 파일은 늦춘 지우기에 맡긴다.
  function finishRequestRead(token,csrf,ticket,{read,written=[],keepOld=false,aborted=()=>false,maxFiles=60}){return store.transaction(()=>{
    const {row}=customerWrite(token,csrf);readableRequest(row);
    const studio=studioOf(row),who=actor(row),request=studio.request;
    if(!request||row.id!==ticket?.room||aborted()||request.readId!==ticket.turn)throw fail(READ_LATE,409);
    if(keepOld)return {state:{...customerState(token),read:{...read,images:[],logo:''},files:[],dropped:[]},kept:[],removed:[]};
    const inUse=id=>studio.scenes.some(scene=>scene.assetId===id)||(request.asks||[]).some(ask=>ask.fileId===id)||attachedPhotoIds(row).has(id);
    const old=(request.files||[]).filter(file=>file.source==='page'&&!inUse(file.id)&&studio.assets.some(asset=>asset.id===file.id&&asset.author==='customer'));
    const oldIds=new Set(old.map(file=>file.id)),oldDisk=studio.assets.filter(asset=>oldIds.has(asset.id)).map(asset=>asset.diskName).filter(Boolean);
    const files=(request.files||[]).filter(file=>!oldIds.has(file.id));
    studio.assets=studio.assets.filter(asset=>!oldIds.has(asset.id));
    const kept=[],shown=[],photoSlot=readPhotoSlot(request,read);
    for(const file of written){
      if(files.length>=maxFiles||studio.assets.length>=STUDIO_ASSET_LIMIT)continue;
      const slot=file.slot==='logo'?'logo':photoSlot,view={id:file.id,slot,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,inline:true,source:'page'};
      files.push(view);studio.assets.push({id:file.id,diskName:file.diskName,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,slot,...who,at:file.at});
      kept.push(file.id);shown.push(view);
    }
    const pageRead={...read,images:shown.filter(file=>file.slot!=='logo').map(file=>file.id),logo:shown.find(file=>file.slot==='logo')?.id||''};
    studio.request={...request,files,read:pageRead};
    commit(row,studio,'PULSE 제작 request_read',who);
    const removed=oldDisk.length?deferMedia(oldDisk,{from:'request-read',at:clock(),owner:'project:'+row.id}):[];
    return {state:{...customerState(token),read:pageRead,files:shown,dropped:[...oldIds]},kept,removed};
  });}
  function addRequestFile(token,csrf,file){return store.transaction(()=>{
    const {row}=customerWrite(token,csrf),studio=studioOf(row),who=actor(row),request=studio.request||{schemaVersion:1,number:'',status:'writing',answers:{},files:[],asks:[],notes:[],rounds:[]};
    const shown={id:file.id,slot:file.slot,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,inline:file.inline};
    studio.request={...request,files:[...(request.files||[]),shown]};
    if(file.inline){capacity(studio.assets,STUDIO_ASSET_LIMIT);studio.assets.push({id:file.id,diskName:file.diskName,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,slot:file.slot,...who,at:file.at});}
    const intake=file.inline?row.intake:{...(row.intake||{receivedAt:file.at}),files:[...(row.intake?.files||[]),{id:file.id,diskName:file.diskName,fileName:file.fileName,byteSize:file.byteSize,mimeType:file.mimeType,sha256:file.sha256,kind:'attachment',slot:file.slot}]};
    commit(intake?{...row,intake}:row,studio,'PULSE 제작 request_file',who);
    return {...customerState(token),file:shown};
  });}
  // 손님이 잘못 올린 파일을 지운다. 확인이 끝난 뒤에는 저희가 쓰고 있을 수 있어 막는다. 돌려준 이름(늦춰 지우면 null)의 실제 파일은 부른 쪽이 트랜잭션 밖에서 지운다.
  function removeRequestFile(token,csrf,fileId){return store.transaction(()=>{
    const {row}=customerWrite(token,csrf),studio=studioOf(row),who=actor(row),request=studio.request;
    if(!request?.files?.some(item=>item.id===fileId))throw fail('파일을 찾지 못했어요.',404);
    if(request.status==='confirmed'||request.confirmedAt)throw fail('확인이 끝난 자료예요. 바꿀 내용은 담당자에게 알려 주세요.',409);
    if(studio.scenes.some(scene=>scene.assetId===fileId)||(request.asks||[]).some(ask=>ask.fileId===fileId)||attachedPhotoIds(row).has(fileId))throw fail('이미 쓰고 있는 파일이에요. 담당자에게 알려 주세요.',409);
    const asset=studio.assets.find(item=>item.id===fileId),attached=row.intake?.files?.find(item=>item.id===fileId),diskName=asset?.diskName||attached?.diskName;
    if((asset&&asset.author!=='customer')||!diskName)throw fail('파일을 찾지 못했어요.',404);
    studio.assets=studio.assets.filter(item=>item.id!==fileId);studio.request={...request,files:request.files.filter(item=>item.id!==fileId)};
    commit(attached?{...row,intake:{...row.intake,files:row.intake.files.filter(item=>item.id!==fileId)}}:row,studio,'PULSE 제작 request_file_remove',who);
    const [now]=deferMedia([diskName],{from:'request-file',at:clock(),owner:'project:'+row.id});
    return {...customerState(token),removed:now?{diskName:now}:null};
  });}
  // 문의 사진 한 장을 올려 둔다(운영 조각 8-B — pulse-message-photos.mjs). 자산이 아니라 손님만의 올려 둔 목록(studio.messageUploads)에 두고,
  // 글에 붙이는 것(자산으로 옮김)은 문의 보내기(support의 photos)가 한다. 붙지 않은 채 한 시간 지난 사진은 먼저 거두고(removed — 부른 쪽이 커밋 뒤 지움),
  // 자산 + 올려 둔 사진 160 · 문의 사진(보낸 것 + 올려 둔 것) 40 · 올려 둔 사진 8을 넘지 않게 한다.
  function addMessagePhoto(token,csrf,file){return store.transaction(()=>{
    const {row}=customerWrite(token,csrf),studio=studioOf(row),who=actor(row);
    const swept=sweepUnsentPhotos(messageUploadsOf(studio),Date.parse(clock()));
    capacity([...studio.assets,...swept.uploads],MESSAGE_PHOTOS.assets);
    if(studio.assets.filter(isMessagePhoto).length+swept.uploads.length>=MESSAGE_PHOTOS.perProject)throw fail('문의 사진은 한 프로젝트에 40장까지 붙일 수 있어요. 더 보낼 사진은 드라이브 링크로 알려 주세요.',409);
    if(swept.uploads.length>=MESSAGE_PHOTOS.pending)throw fail('아직 보내지 않은 사진이 많아요. 문의를 먼저 보내 주세요.',409);
    studio.messageUploads=[...swept.uploads,{id:file.id,diskName:file.diskName,fileName:file.fileName,mimeType:file.mimeType,byteSize:file.byteSize,...who,at:file.at}];
    commit(row,studio,'PULSE 문의 사진',who);
    return {...customerState(token),photo:{id:file.id},removed:deferMedia(swept.removed.map(item=>item.diskName),{from:'message-photo',at:clock(),owner:'project:'+row.id}).map(diskName=>({diskName}))};
  });}
  // 정리 예약(6시간마다 — 서버 끝판 카본 A2): 모든 프로젝트에서 붙지 않은 채 한 시간 지난 올려 둔 사진을 뺀다. 지울 파일 이름을 돌려준다(부른 쪽이 커밋 뒤 지움).
  // 손님 · 직원이 한 일이 아니므로 판 번호 · 마지막 움직임(90일 정리의 시계)은 건드리지 않는다.
  function sweepMessageUploads(){
    const now=Date.parse(clock()),removed=[];if(!Number.isFinite(now))return removed;
    for(const {id} of store.all('clientProjects'))store.transaction(()=>{
      const row=store.get('clientProjects',id),uploads=messageUploadsOf(row?.studio);if(!uploads.length)return;
      const swept=sweepUnsentPhotos(uploads,now);if(swept.uploads.length===uploads.length)return;
      store.put('clientProjects',id,{...row,studio:{...row.studio,messageUploads:swept.uploads}});removed.push(...deferMedia(swept.removed.map(item=>item.diskName),{from:'message-photo',at:new Date(now).toISOString(),owner:'project:'+id}).map(diskName=>({diskName})));
    });
    return removed;
  }
  function customerAction(token,csrf,input){
    if(['confirm_delivery','portfolio_consent','submit_delivery_review','submit_kickoff_source'].includes(input?.action)){customerWrite(token,csrf);clientProjects.customerAction(token,csrf,input);return customerState(token);}
    return store.transaction(()=>{
      const {row}=customerWrite(token,csrf);
      if(input?.action==='approve'){
        const approval=buildCustomerPreviewApproval(row);
        if(!approval.canApprove)throw fail(approval.reason,409);
      }
      clientProjects.customerAction(token,csrf,input);return customerState(token);
    });
  }
  // 서버 안에서만 부른다: 자동 안내가 읽는 고객 화면 사실(고객용 프로젝트 보기 + 고객에게 공개된 스튜디오).
  // 자동 안내의 근거(손님 보기). 이 건의 제작 자리(seat)도 손님 방과 같이 싣는다(6-B 서버 검수 GA2).
  function customerSnapshot(projectId){const row=store.get('clientProjects',projectId);if(!row)throw fail('그 프로젝트를 찾지 못했어요.',404);const seat=seatOf(row);return {...clientProjects.customerSnapshot(projectId),studio:view(row),...(seat?{seat}:{})};}
  return {startRequestRead,beginRequestRead,finishRequestRead,addRequestFile,removeRequestFile,addMessagePhoto,sweepMessageUploads,customerState,staffState,customerMutate,staffMutate,createKmongProject,assertCustomerUpload,assertStaffUpload,customerUpload,staffUpload,customerMedia,staffMedia,customerAction,customerSnapshot};
}
