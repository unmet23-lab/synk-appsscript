import {request as send,PulseError,serverError} from './api.mjs';
import {t,k,locale} from './i18n.mjs';
import {emptyAnswers,answersFromServer,answersForServer,DRAFT_FILES_GONE,applyFitPrefill} from './request-data.mjs';
import {photoReady} from './photo-ready.mjs';

// 의뢰서 화면과 서버 사이. 파일 목록은 서버가 쥐고, 화면은 그 목록을 칸마다 묶어 보여 줄 뿐이다.
const isImage=file=>String(file.mimeType||'').startsWith('image/');
const draftPreview=file=>file.inline&&isImage(file)?`/pulse/api/request/media/${encodeURIComponent(file.id)}`:'';
const assetPreview=file=>file.inline&&isImage(file)?`/pulse/api/studio/media/${encodeURIComponent(file.id)}`:'';
function uploadWithProgress(path,file,{csrf,slot,onProgress}){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST',path);xhr.withCredentials=true;xhr.responseType='json';
    xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream');xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));xhr.setRequestHeader('X-Pulse-CSRF',csrf);xhr.setRequestHeader('X-Request-Slot',slot);
    xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress?.(event.loaded/event.total);};
    xhr.onerror=()=>reject(new PulseError(t('올리지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.')));
    // 서버 문장이 없을 때의 한국어 문장 — serverError가 화면 언어로 옮긴다(api.mjs errorText).
    xhr.onload=()=>{const body=xhr.response||{};if(xhr.status>=200&&xhr.status<300)resolve(body);else reject(serverError(body,xhr.status,k('올리지 못했어요. 다시 시도해 주세요.')));};
    xhr.send(file);
  });
}
// 손님이 고른 파일의 이름과 크기(12-23). 올리기 전에 형식을 바꾼 사진은 서버가 주는 이름과 크기가 달라져, 화면이 같은 사진을 두 번 받지 않으려면 고른 것으로도 견줘야 한다.
const pickedOf=file=>({name:file.name,size:file.size});
// 맞춤 인물 스위치(판 3): 서버 응답의 features만 믿는다. 실제 인물은 인물 접수가 켜져 있을 때만이다.
// models(판 4): 내 모델 다시 쓰기 스위치(myModels) — 꺼져 있으면 공개 초안의 「내 모델」 고름을 비운다.
const personaFlagsOf=features=>({request:features?.personaRequest===true,real:features?.personaRequest===true&&features?.personaReal===true,models:features?.myModels===true});
// 쓰던 의뢰서: 초안에 무엇이라도 적혀 있을 때다(빈 초안은 쓰던 것이 아니다). 첫 화면의 「이어 쓰기」 단추(app.mjs checkResume)와
// 접수를 쉬는 동안 의뢰서를 열지 정하는 자리(hasDraft)가 같은 식을 쓴다 — 첫 화면은 쉰다고 하는데 바로 의뢰 주소로는 열리는 일이 없게.
export const resumableDraft=draft=>!!(draft?.status==='draft'&&(draft.step||draft.answers?.name||draft.files?.length));
// 공개 의뢰서: 처음 저장할 때 초안을 만들어 그냥 둘러보기만 한 사람은 서버에 아무것도 남기지 않는다.
// personaPick(판 4): 「내 모델」에서 「이 모델로 의뢰」로 열 때 그 인물의 이름 · 그림(화면에만 쓴다 — 붙임은 서버가 이미 초안에 적었다).
// customExclusive(12-08): 첫 화면 「맞춤 전속 제작으로 의뢰하기」로 열었다 — 의뢰서가 출연진 단계를 세우고, 스위치가 켜져 있으면 브랜드 맞춤 전속 제작을 고른 채 시작한다(화면에만).
// castPick(12-15): 첫 화면 출연진에서 얼굴을 눌러 열었다 — 그 모델의 ID다. 새 의뢰서가 그 모델을 고른 채 시작하고, 쓰던 초안이면 모델 칸만 바꾼다(화면에만).
// startUrl · startNoUrl(12-16): 첫 화면의 주소 칸에 적은 상세페이지 주소, 또는 「주소가 없어요」로 열었다. 새 의뢰서가 묻는 화면에 있을 때만 그 주소로 바로 읽거나 이름 적기부터 연다(화면에만).
export async function publicBackend({personaPick=null,fitPrefill=null,customExclusive=false,castPick='',startUrl='',startNoUrl=false}={}){
  // features: 서버가 허락한 공개 메뉴 언어 · 전용 인물 스위치(판 1). 화면은 이 값만 믿는다.
  let {draft,features=null}=await send('/pulse/api/request'),starting=null;
  // 저장과 파일 올리기가 동시에 시작해도 초안은 하나만 만든다.
  const ensure=()=>draft?Promise.resolve(draft):starting||=send('/pulse/api/request/start',{body:{}}).then(result=>{draft=result.draft;return draft;}).finally(()=>{starting=null;});
  const answers=draft?answersFromServer(draft.answers,draft.files,draftPreview):emptyAnswers();
  if(draft?.status==='sending')answers.consent=answers.rights=true;
  const fitApplied=!(!!draft&&(draft.status!=='draft'||resumableDraft(draft)))&&!!fitPrefill&&applyFitPrefill(answers,fitPrefill);
  // 초안이 기한으로 사라지면(401) 쓰던 글은 새 초안에 담아 잇는다. 올린 파일은 초안과 함께 지워졌으니 화면도 그 파일을 뺀다(onExpired는 뺀 개수를 돌려준다).
  // 함께 돌던 요청이 이미 새 초안으로 옮겼으면 그 초안을 다시 버리지 않는다.
  const expired=used=>{if(draft?.id!==used?.id)return 0;draft=null;return backend.onExpired?.()||0;};
  const again=async write=>{const used=draft;try{return await write();}catch(error){if(error.status!==401)throw error;expired(used);return write();}};
  const backend={
    answers,step:draft?.step||'',alreadySent:draft?.status==='submitted',sending:draft?.status==='sending',onExpired:null,features,
    // 지운 모델만 있던 초안을 저장해 모델 칸이 비었을 때 서버가 주는 표시(GA4) — 다시 열어도 모델 단계를 그대로 세운다.
    modelStepOpen:draft?.modelStepOpen===true,
    // 접수를 쉬는 동안에도 쓰던 초안은 이어 쓰고 보낼 수 있다(운영 조각 3) — 앱이 이 값으로 의뢰서를 열지 정한다.
    // 보낸 직후 응답을 못 받은 초안(10분 재전송) · 보내는 중인 초안은 그대로 잇고, 아무것도 적지 않은 빈 초안은 쓰던 것으로 치지 않는다.
    hasDraft:!!draft&&(draft.status!=='draft'||resumableDraft(draft)),fitApplied,fitGroup:fitApplied?(fitPrefill?.group||''):'',
    // 인물 사진은 초안 길로만 받는다(접수 뒤에는 고객 방의 인물 카드에서).
    personaPhotos:true,personaFlags:()=>personaFlagsOf(features),personaPick,customExclusive:customExclusive===true,castPick:typeof castPick==='string'?castPick:'',startUrl:typeof startUrl==='string'?startUrl.slice(0,1000):'',startNoUrl:startNoUrl===true,
    // 새 의뢰서(12-14, request-draft.mjs): 상세페이지를 먼저 읽은 결과(초안 줄의 read — 답 칸이 아니다). 다시 열어도 같은 초안이 선다.
    pageRead:draft?.read||null,
    // 주소({url}) 또는 이름과 한 줄({name, note})로 읽는다. 서버가 쪽 사진 · 로고를 받아 초안 파일(front · logo)로 두고, 화면은 그 파일 목록을 다시 받는다.
    // capture:true는 상세페이지 캡처로 읽기({captures:[{type, data}], url?})다(12-15). 서버가 캡처를 그림으로 읽고, 캡처는 초안 파일로 남기지 않는다.
    read(body,{signal,capture=false}={}){return again(async()=>{const current=await ensure(),result=await send(capture?'/pulse/api/request/read-capture':'/pulse/api/request/read',{csrf:current.csrf,body,signal});draft={...result.draft,csrf:current.csrf};backend.pageRead=result.draft?.read||null;return {read:result.read||null,files:(result.draft?.files||[]).map(file=>({...file,preview:draftPreview(file)}))};});},
    save(values,step){return again(async()=>{const current=await ensure(),result=await send('/pulse/api/request/save',{csrf:current.csrf,body:{answers:answersForServer(values,{draft:true}),step}});draft={...result.draft,csrf:current.csrf};});},
    async upload(slot,file,onProgress){const ready=await photoReady(file);return again(async()=>{const current=await ensure(),result=await uploadWithProgress('/pulse/api/request/media',ready,{csrf:current.csrf,slot,onProgress});return {...result.file,picked:pickedOf(file),preview:draftPreview(result.file)};});},
    // 지우려던 파일이 초안과 함께 이미 사라졌으면 더 할 일이 없다.
    async remove(id){const current=await ensure();try{await send(`/pulse/api/request/media/${encodeURIComponent(id)}`,{method:'DELETE',csrf:current.csrf});}catch(error){if(error.status!==401)throw error;expired(current);}},
    // 보내다 응답이 끊겼을 때(GB2 v3): 서버가 이미 받았는지 본다 — 'sent'(받음) · 'draft'(아직) · ''(알 수 없음).
    async sentState(){try{const result=await send('/pulse/api/request');return result.draft?.status==='submitted'?'sent':result.draft?.status==='draft'?'draft':'';}catch{return '';}},
    // 자료가 사라진 채 조용히 접수하지 않는다. 글을 새 초안에 담아 두고, 손님이 알고 나서 다시 보내게 한다. 사라진 자료가 없으면 그대로 잇는다.
    async submit(values){
      const write=async()=>{const current=await ensure();return send('/pulse/api/request/submit',{csrf:current.csrf,body:{answers:answersForServer(values)}});};
      const used=await ensure();
      try{return await write();}
      catch(error){
        if(error.status!==401)throw error;
        if(!expired(used))return write();
        await backend.save(values,'review');
        throw new PulseError(t(DRAFT_FILES_GONE),401);
      }
    },
  };
  return backend;
}
// 이미 프로젝트가 있는 손님(담당자가 만든 프로젝트 · 보낸 의뢰서 고치기): 답은 프로젝트에, 파일은 접수 뒤 파일 길로 간다.
// 판 번호는 앱이 쥔 최신 값을 쓴다. 그사이 담당자가 고쳐 판이 어긋나면 새로 읽어 한 번 더 시도한다.
// features(판 3): 앱이 쥔 그 프로젝트 응답의 features(맞춤 인물 스위치). 이 길에서는 인물 사진 칸을 두지 않는다 — 프로젝트 자료 길(request-file)은 인물 칸을 받지 않는다.
export function projectBackend({project,csrf,accept,step='',features=()=>null}){
  const current=project(),request=current.studio?.request;
  const answers=answersFromServer(request?.answers,request?.files,assetPreview);
  answers.consent=answers.rights=!!request?.consentAt;
  const readNow=()=>{const request=project()?.studio?.request;return {read:request?.read&&typeof request.read==='object'?request.read:null,files:(request?.files||[]).filter(file=>file?.source==='page').map(file=>({...file,preview:assetPreview(file)}))};};
  const act=async(action,body)=>{
    const call=()=>send('/pulse/api/studio',{csrf:csrf(),body:{revision:project().revision,action,...body}});
    try{const result=await call();accept(result);return result;}
    catch(error){if(error.status!==409)throw error;accept(await send('/pulse/api/project'));const result=await call();accept(result);return result;}
  };
  return {
    // firstSend: 아직 보내지 않은 의뢰서다. 비어 있는 보고 나서 할 일을 갈래 기본값으로 보낸다(보낸 뒤 고칠 때는 풀지 않는다).
    answers,step,firstSend:!request||request.status==='writing',personaPhotos:false,personaFlags:()=>personaFlagsOf(features()),
    // 지운 모델만 있던 의뢰서를 저장해 모델 칸이 비었을 때 서버가 주는 표시(GA4) — 방을 다시 열어도 모델 단계를 그대로 세운다.
    modelStepOpen:request?.modelStepOpen===true,
    // 크몽 선결제를 이미 확인한 의뢰서(GB6 v3): 확인 전 의뢰서를 다시 열어도 결제 안내 대신 크몽 결제 안내를 보인다.
    prepaid:request?.payment?.status==='confirmed'&&request.payment.channel==='kmong'&&request.payment.prepaid===true,
    // GB3(v4): 결제 확인 때 정한 받으실 날과 구성 — 의뢰서가 오늘 기준 날을 새로 세거나 구성을 바꾸지 않게.
    paid:request?.payment?.status==='confirmed',
    paidDue:request?.payment?.status==='confirmed'&&request.payment.dueDate?request.payment.dueDate:'',
    paidPackage:request?.payment?.status==='confirmed'&&request.answers?.package&&request.answers.package!=='ask'?request.answers.package:'',
    // 쓰는 중에 담당자가 결제를 적으면(크몽 주문 확인) 저장이나 보내기 뒤 앱이 새로 쥔 프로젝트에서 결제 구성을 다시 읽는다.
    paidNow(){const live=project()?.studio?.request;return live?.payment?.status==='confirmed'&&live.answers?.package&&live.answers.package!=='ask'?live.answers.package:'';},
    prepaidNow(){const pay=project()?.studio?.request?.payment;return pay?.status==='confirmed'&&pay.channel==='kmong'&&pay.prepaid===true;},
    // 결제가 지금도 확인 상태인지(쓰는 중에 담당자가 결제를 취소하면 거짓). 미정 구성(ask) 결제와 가르려고 구성 말고 상태로 본다.
    paidLive(){return project()?.studio?.request?.payment?.status==='confirmed';},
    // 방 안 저장은 담당자가 보는 답에 바로 적히므로 보내기와 같은 규칙을 쓴다(사진 주문에 목소리 · 소리 · 끝 화면을 남기지 않음, 11-14 결정과 12-14 최종 검수 참고).
    async save(values){await act('request_save',{answers:answersForServer(values)});},
    // 상세페이지 읽기(12-18 초대 손님): 서버가 읽기를 알고(features.requestRead) 의뢰서를 아직 쓰는 중일 때만 첫 장을 연다.
    // pageRead는 앞서 읽은 결과(다시 열었을 때 「읽어 온 것」을 다시 보인다). read는 읽은 사진을 칸 파일로 돌려준다(files는 붙인 것, dropped는 뗀 앞 읽기 사진).
    canRead(){const live=project()?.studio?.request;return features()?.requestRead===true&&(!live||live.status==='writing');},
    pageRead:request?.read&&typeof request.read==='object'?request.read:null,
    async read(input,{signal}={}){const result=await send('/pulse/api/studio/request-read',{csrf:csrf(),body:{...input,locale:locale()},signal});accept(result);return {read:result.read||null,files:(result.files||[]).map(file=>({...file,preview:assetPreview(file)})),dropped:Array.isArray(result.dropped)?result.dropped:[]};},
    // 지금 쥔 프로젝트에 선 읽기와 그 쪽 사진(저장 응답 뒤 화면이 서버와 읽기를 맞출 때). readState는 프로젝트를 새로 읽은 뒤 같은 값을 돌려준다(응답 없이 끝난 읽기 뒤).
    readNow,
    // 끊긴 읽기 뒤 화면이 기다리는 한도가 지나거나 손님이 멈추면 signal로 이 요청도 끊는다. 끊긴 응답은 받아들이지 않는다.
    async readState({signal}={}){accept(await send('/pulse/api/project',{signal}));return readNow();},
    async upload(slot,file,onProgress){const ready=await photoReady(file),result=await uploadWithProgress('/pulse/api/studio/request-file',ready,{csrf:csrf(),slot,onProgress});accept(result);return {...result.file,picked:pickedOf(file),preview:assetPreview(result.file)};},
    async remove(id){accept(await send(`/pulse/api/studio/request-file/${encodeURIComponent(id)}`,{method:'DELETE',csrf:csrf()}));},
    async submit(values){const result=await act('request_submit',{answers:answersForServer(values)}),pay=result.project.studio.request?.payment;return {number:result.project.studio.request?.number||'',at:result.project.updatedAt,link:'',paidDue:pay?.status==='confirmed'&&pay.dueDate?pay.dueDate:'',prepaid:pay?.status==='confirmed'&&pay.channel==='kmong'&&pay.prepaid===true};},
  };
}
