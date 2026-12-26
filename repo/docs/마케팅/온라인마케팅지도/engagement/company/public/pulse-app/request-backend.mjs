import {request as send,PulseError,serverError} from './api.mjs';
import {t,k,locale} from './i18n.mjs';
import {emptyAnswers,answersFromServer,answersForServer,DRAFT_FILES_GONE,applyFitPrefill} from './request-data.mjs';
import {photoReady} from './photo-ready.mjs';
import {cameFrom} from './came-from.mjs';
import {countLines,unpackSheet} from './shop-sheet.mjs';

// 방이 쥔 알림 주소는 앞 글자와 도메인만 내려온다(pulse-mail.mjs mask). 방금 적은 주소가 그것인지 같은 꼴로 견준다.
const keepsMail=(mail,email)=>mail?.mailOn===true&&String(mail.mailTo||'').toLowerCase()===email.replace(/^(.)[^@]*@/,'$1***@').toLowerCase();

// 방금 보낸 의뢰의 방(receipt: 접수증). 접수증을 보는 사이 다른 창에서 다른 방을 열면 이 브라우저가 쥔 방이 바뀐다(12-25 검수: 여기서 적은 메일이 그 방의 알림 주소를 덮었다).
// 그 방이 아니거나 연결이 끝났으면 접수증의 링크로 다시 연다. 그래도 그 방이 아니면 던진다.
export async function sentRoom(receipt){
  const {projectId='',invite=''}=receipt||{},live=await send('/pulse/api/project',{limit:15000}).catch(error=>{if(error.status===401&&invite)return null;throw error;});
  if(live&&(!projectId||live.project?.id===projectId))return live;
  const own=invite?await send('/pulse/api/open',{body:{invite},limit:15000}):null;
  if(!own||projectId&&own.project?.id!==projectId)throw new PulseError('',409);
  return own;
}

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
// 그만두면 곧바로 돌아온다(12-26): 읽기는 초안을 만드는 일(ensure)부터 기다려서, 그 답이 늦으면 뒤로 가도 읽는 중에 갇혀 있었다. 만들던 초안은 뒤에서 마저 만들어지고 다음 저장이 그 초안을 쓴다.
const orStop=(work,signal)=>!signal?work:Promise.race([work,new Promise((_,stop)=>{const quit=()=>stop(signal.reason||new DOMException('aborted','AbortError'));if(signal.aborted)quit();else signal.addEventListener('abort',quit,{once:true});})]);
// 초안 만들기는 이 창에서 한 번에 하나다(12-26 검수). 읽기를 멈추고 나갔다가 의뢰서를 곧바로 다시 여시면, 늦게 온 앞 요청의 답이 빈 초안의 쿠키로 방금 쓰신 초안을 덮었다. 다시 연 의뢰서도 앞 요청의 답을 함께 기다려 그 초안에 쓴다.
let making=null;
const makeDraft=()=>making||=send('/pulse/api/request/start',{body:{},limit:20000}).then(result=>result.draft).finally(()=>{making=null;});
// 창이 가려지거나 닫히는 순간의 저장은 쪽이 사라져도 끝까지 보낸다(keepalive).
const pageHidden=()=>!!globalThis.document?.hidden;
// 이 기기에서 보낸 초안의 번호(12-26 검수). 보낸 뒤 열두 시간이 지나면 방의 출입증도 끝나, 남은 창이 그 초안을 기한 지난 것으로 알고 새로 만들어 또 접수했다.
const SENT_DRAFTS='synk-pulse-sent-drafts',SENT='SYNK_PULSE_REQUEST_SENT';
const sentDrafts=()=>{try{const ids=JSON.parse(localStorage.getItem(SENT_DRAFTS)||'[]');return Array.isArray(ids)?ids:[];}catch{return [];}};
const noteSent=id=>{try{localStorage.setItem(SENT_DRAFTS,JSON.stringify([id,...sentDrafts().filter(item=>item!==id)].slice(0,10)));}catch{}};
// 상세페이지에서 읽어 온 파일(사진, 로고). 손님이 올리신 파일은 읽기가 바꾸지 않는다.
const fromPage=files=>(files||[]).filter(file=>file?.source==='page');
// 공개 의뢰서: 처음 저장할 때 초안을 만들어 그냥 둘러보기만 한 사람은 서버에 아무것도 남기지 않는다.
// personaPick(판 4): 「내 모델」에서 「이 모델로 의뢰」로 열 때 그 인물의 이름 · 그림(화면에만 쓴다 — 붙임은 서버가 이미 초안에 적었다).
// customExclusive(12-08): 첫 화면 「맞춤 전속 제작으로 의뢰하기」로 열었다 — 의뢰서가 출연진 단계를 세우고, 스위치가 켜져 있으면 브랜드 맞춤 전속 제작을 고른 채 시작한다(화면에만).
// castPick(12-15): 첫 화면 출연진에서 얼굴을 눌러 열었다 — 그 모델의 ID다. 새 의뢰서가 그 모델을 고른 채 시작하고, 쓰던 초안이면 모델 칸만 바꾼다(화면에만).
// startUrl · startNoUrl(12-16): 첫 화면의 주소 칸에 적은 상세페이지 주소, 또는 「주소가 없어요」로 열었다. 새 의뢰서가 묻는 화면에 있을 때만 그 주소로 바로 읽거나 이름 적기부터 연다(화면에만).
// sheetCode(12-25): 주소의 #sheet=에 실려 온 우리 가게 한 장의 코드(없으면 null). 푼 글은 sheetIn으로 화면에만 건네고, 서버에는 손님이 「초안 만들기」를 누를 때 처음 간다. 읽지 못한 코드면 sheetBad다.
export async function publicBackend({personaPick=null,fitPrefill=null,customExclusive=false,castPick='',startUrl='',startNoUrl=false,sheetCode=null}={}){
  // features: 서버가 허락한 공개 메뉴 언어 · 전용 인물 스위치(판 1). 화면은 이 값만 믿는다.
  // takesFrom(12-25): 서버가 어디서 오셨는지(from)를 받는다고 할 때만 의뢰와 함께 보낸다.
  let {draft,features=null,takesFrom=false}=await send('/pulse/api/request');
  // 저장과 파일 올리기가 동시에 시작해도 초안은 하나만 만든다.
  const ensure=()=>draft?Promise.resolve(draft):makeDraft().then(made=>draft||=made);
  const answers=draft?answersFromServer(draft.answers,draft.files,draftPreview):emptyAnswers();
  const sheet=sheetCode==null?null:await unpackSheet(sheetCode).catch(()=>null),sheetIn=countLines(sheet)?sheet:null;
  if(draft?.status==='sending')answers.consent=answers.rights=true;
  const fitApplied=!(!!draft&&(draft.status!=='draft'||resumableDraft(draft)))&&!!fitPrefill&&applyFitPrefill(answers,fitPrefill);
  // 초안이 기한으로 사라지면(401) 쓰던 글은 새 초안에 담아 잇는다. 올린 파일은 초안과 함께 지워졌으니 화면도 그 파일을 뺀다(onExpired는 뺀 개수를 돌려준다).
  // 함께 돌던 요청이 이미 새 초안으로 옮겼으면 그 초안을 다시 버리지 않는다.
  // 접수됐는지 모르는 초안(held)은 버리지 않는다. 버리면 쓰던 글의 자동 저장이 새 초안을 만들고, 다시 보내실 때 두 번 접수된다(12-26 검수).
  let held='';
  const expired=(used,error)=>{if(draft?.id!==used?.id)return 0;if(held&&used?.id===held)throw error;draft=null;return backend.onExpired?.()||0;};
  let receipt=null; // 이 화면에서 보낸 의뢰의 접수증
  // 같은 초안을 두 창에 열어 두고 한 창에서 먼저 보내시면 초안 쿠키가 지워져, 남은 창의 보내기는 401을 받는다. 새 초안으로 또 접수하지 않고, 열린 방이 그 초안의 것이면 그 접수증을 쓴다(12-26 검수). 방을 못 읽었으면(끊김, 서버 오류) 받았는지 모르는 것(unsure)이라, 새 초안을 만들지도 저장하지도 않고 그대로 알려 다시 누르실 때 한 번 더 본다.
  const sentElsewhere=async id=>{const room=(await send('/pulse/api/project').catch(error=>{if(error.status>=400&&error.status<500)return null;throw Object.assign(error,{unsure:true});}))?.project,sent=room?.studio?.request;return id&&sent?.draftId===id?{number:sent.number,at:sent.submittedAt,projectId:room.id,duplicate:true,answers:answersFromServer(sent.answers,sent.files,assetPreview)}:null;}; // answers: 서버가 받은 값과 파일. 이 창에서 나중에 고치신 것은 보내지지 않았으니 접수증이 말하면 안 된다
  // 확인하지 못하고 던지면 held가 남는다. 방으로는 알 수 없어도 서버나 이 기기가 보낸 초안이라고 하면, 새 초안을 만들지 않고 이미 보내셨다고 알린다.
  const already=async(id,error)=>{held=id;const sent=await sentElsewhere(id);if(!sent&&(error?.code===SENT||sentDrafts().includes(id)))throw new PulseError(t('이미 보낸 의뢰서예요. 받은 링크로 열어 주세요.'),401,SENT);if(!sent)held='';return sent;};
  // 저장과 읽기와 파일도 보내기와 같다(12-26 검수): 서버가 이 초안을 모른다고 하면(401) 다른 창에서 먼저 보내셨는지부터 본다. 보지 않고 새 초안을 만들면, 남은 창의 자동 저장 뒤에 누르신 보내기가 같은 의뢰를 또 접수했다. 보내셨으면 그 접수증을 오류(sent)에 싣는다.
  const lost=async(used,error)=>{if(used&&draft?.id===used.id){const sent=await already(used.id,error);if(sent){receipt=sent;throw Object.assign(new PulseError(t('이미 보낸 의뢰서예요.'),409),{sent});}}return expired(used,error);};
  const again=async write=>{const used=draft;try{return await write();}catch(error){if(error.status!==401)throw error;await lost(used,error);return write();}};
  // ── 서버의 지금 초안과 견주기(12-26 검수) ──
  // 읽기를 멈추셨거나 답이 끊겼어도 서버는 이미 읽기를 마쳤을 수 있고, 다른 창에서 다시 읽으셨을 수도 있다. 그러면 화면에 남은 앞 사진은 서버에 없고 새 사진이 들어와 있어, 그대로 보내면 보신 것과 다른 내용이 접수된다.
  // 그래서 멈추신 바로 뒤(pageMoved)와 보내기 바로 앞(submit)에 서버의 지금 초안을 본다(look). 보는 일은 화면의 값을 바꾸지 않는다. 보면서 값까지 바꾸던 때는, 늦게 온 앞 답이 보내시는 사이에 제품을 바꿔 놓았다.
  const look=async()=>{const now=(await send('/pulse/api/request',{limit:15000})).draft;return now?.status==='draft'&&now.id===draft?.id?{read:now.read||null,files:(now.files||[]).map(file=>({...file,preview:draftPreview(file)}))}:null;};
  // met: 이 창이 보여 드린 쪽 사진(화면에서 뺐는데 서버에 남은 것은 새 사진으로 치지 않는다). turn: 읽기를 시작하거나 서버의 초안을 화면에 받아들일 때마다 오른다. 그보다 먼저 떠난 확인의 답은 옛것이라 버린다.
  const met=new Set(),meet=files=>{for(const file of fromPage(files))met.add(file.id);};meet(draft?.files);
  let turn=0,posted=false; // posted: 접수를 한 번이라도 서버에 보냈나
  const tookPage=now=>{turn++;meet(now.files);backend.pageRead=now.read;}; // 화면에 보여 드리는 자리에서 부른다
  const wordsOf=read=>JSON.stringify(read&&{...read,images:0,logo:0});
  // 서버는 읽은 주소와 답의 주소가 같을 때만 쪽 사진을 싣고, 다르면 버린다(pulse-requests.mjs carried). 답의 주소는 서버가 다듬는 꼴(link)로 견준다.
  const linkOf=value=>{const raw=String(value||'').trim();try{return raw&&new URL(/^[a-z][a-z0-9+-]*:/i.test(raw)?raw:'https://'+raw).href;}catch{return raw;}};
  const samePage=(now,values)=>!!now.read&&linkOf(now.read.url)===linkOf(values.pageUrl); // 세로줄 같은 글자는 서버와 브라우저가 다르게 다듬는다. 같은 자로 다듬어 견준다
  // 화면에 보인 쪽 사진과 서버가 실을 쪽 사진이 다르면, 화면의 칸을 서버가 실을 것으로 맞추고 참을 돌려준다. 그러면 보내지 않고 바뀐 칸부터 보여 드린다.
  const unseen=(now,values)=>{
    const slots=values.slots||={},here=samePage(now,values)?fromPage(now.files):[],ids=new Set(here.map(file=>file.id)),shown=new Set(Object.values(slots).flatMap(slot=>fromPage(slot?.files)).map(file=>file.id));
    if([...shown].every(id=>ids.has(id))&&here.every(file=>shown.has(file.id)||met.has(file.id)))return false;
    turn++;met.clear();meet(here);backend.pageRead=now.read;
    for(const slot of Object.values(slots))if(slot?.files)slot.files=slot.files.filter(file=>file.source!=='page');
    for(const file of here){const slot=slots[file.slot]||={files:[]};slot.files=[...(slot.files||[]),file];}
    return true;
  };
  const backend={
    answers,step:draft?.step||'',alreadySent:draft?.status==='submitted',sending:draft?.status==='sending',onExpired:null,features,
    // 지운 모델만 있던 초안을 저장해 모델 칸이 비었을 때 서버가 주는 표시(GA4) — 다시 열어도 모델 단계를 그대로 세운다.
    modelStepOpen:draft?.modelStepOpen===true,
    // 접수를 쉬는 동안에도 쓰던 초안은 이어 쓰고 보낼 수 있다(운영 조각 3) — 앱이 이 값으로 의뢰서를 열지 정한다.
    // 보낸 직후 응답을 못 받은 초안(다시 보내기) · 보내는 중인 초안은 그대로 잇고, 아무것도 적지 않은 빈 초안은 쓰던 것으로 치지 않는다.
    hasDraft:!!draft&&(draft.status!=='draft'||resumableDraft(draft)),fitApplied,fitGroup:fitApplied?(fitPrefill?.group||''):'',
    // 인물 사진은 초안 길로만 받는다(접수 뒤에는 고객 방의 인물 카드에서).
    personaPhotos:true,personaFlags:()=>personaFlagsOf(features),personaPick,customExclusive:customExclusive===true,castPick:typeof castPick==='string'?castPick:'',startUrl:typeof startUrl==='string'?startUrl.slice(0,1000):'',startNoUrl:startNoUrl===true,
    sheetIn,sheetBad:sheetCode!=null&&!sheetIn,
    // 새 의뢰서(12-14, request-draft.mjs): 상세페이지를 먼저 읽은 결과(초안 줄의 read — 답 칸이 아니다). 다시 열어도 같은 초안이 선다.
    pageRead:draft?.read||null,
    // 주소({url}) 또는 이름과 한 줄({name, note})로 읽는다. 들고 온 가게 한 장이 있으면 함께 보낸다(sheet). 서버가 쪽 사진 · 로고를 받아 초안 파일(front · logo)로 두고, 화면은 그 파일 목록을 다시 받는다.
    // capture:true는 상세페이지 캡처로 읽기({captures:[{type, data}], url?})다(12-15). 서버가 캡처를 그림으로 읽고, 캡처는 초안 파일로 남기지 않는다.
    read(body,{signal,capture=false}={}){turn++;return orStop(again(async()=>{const current=await ensure(),result=await send(capture?'/pulse/api/request/read-capture':'/pulse/api/request/read',{csrf:current.csrf,body,signal});draft={...result.draft,csrf:current.csrf};if(!signal?.aborted)tookPage({read:draft.read||null,files:draft.files});return {read:result.read||null,files:(result.draft?.files||[]).map(file=>({...file,preview:draftPreview(file)}))};}),signal);},
    // 이 창이 아직 보여 드리지 않은 읽기가 서버에 있으면 그 초안을, 없으면 null을 준다.
    async pageMoved(){const at=turn,now=await look();return now&&at===turn&&(wordsOf(now.read)!==wordsOf(backend.pageRead)||fromPage(now.files).some(file=>!met.has(file.id)))?now:null;},
    tookPage,
    save(values,step){return again(async()=>{const current=await ensure(),result=await send('/pulse/api/request/save',{csrf:current.csrf,body:{answers:answersForServer(values,{draft:true}),step},keepalive:pageHidden()});draft={...result.draft,csrf:current.csrf};});},
    async upload(slot,file,onProgress){const ready=await photoReady(file);return again(async()=>{const current=await ensure(),result=await uploadWithProgress('/pulse/api/request/media',ready,{csrf:current.csrf,slot,onProgress});return {...result.file,picked:pickedOf(file),preview:draftPreview(result.file)};});},
    // 지우려던 파일이 초안과 함께 이미 사라졌으면 더 할 일이 없다.
    async remove(id){const current=await ensure();try{await send(`/pulse/api/request/media/${encodeURIComponent(id)}`,{method:'DELETE',csrf:current.csrf});}catch(error){if(error.status===404)return;if(error.status!==401)throw error;await lost(current,error);}}, // 404: 지우다 답만 끊겨 서버에는 이미 없다(12-26 검수: 그 줄이 끝내 지워지지 않았다)
    // 보내다 응답이 끊겼을 때(GB2 v3): 서버가 이미 받았는지 본다 — 'sent'(받음) · 'draft'(아직) · ''(알 수 없음). 보내기 앞의 확인에서 끊겨 아직 내보내지 않았으면 물을 것 없이 아직이다.
    async sentState(){if(!posted)return 'draft';try{const result=await send('/pulse/api/request');return result.draft?.status==='submitted'?'sent':result.draft?.status==='draft'?'draft':'';}catch{return '';}},
    // 자료가 사라진 채 조용히 접수하지 않는다. 글을 새 초안에 담아 두고, 손님이 알고 나서 다시 보내게 한다. 사라진 자료가 없으면 그대로 잇는다.
    async submit(values){
      // 답이 끊긴 뒤 고쳐 다시 보내셨으면(duplicate) 서버에 있는 것은 처음 보내신 값이다. 접수증이 고친 값을 말하지 않게, 열린 방에서 받은 값을 읽어 함께 준다(12-26 검수). 읽지 못하면 지금까지처럼 화면의 값이다.
      const write=async()=>{const current=await ensure();posted=true;receipt=await send('/pulse/api/request/submit',{csrf:current.csrf,body:{answers:answersForServer(values),...(takesFrom===true&&cameFrom()?{from:cameFrom()}:{})}});noteSent(current.id);if(receipt.duplicate){const kept=await sentElsewhere(current.id).catch(()=>null);if(kept)receipt={...receipt,answers:kept.answers};}return receipt;};
      const used=await ensure(),now=await look();
      if(now&&unseen(now,values))throw Object.assign(new PulseError(samePage(now,values)?t('사진과 특징이 새로 읽은 내용으로 바뀌었어요. 보내기 전에 살펴봐 주세요.'):t('주소가 바뀌어 이전 주소에서 가져온 사진만 뺐어요. 사진을 확인하고 다시 보내 주세요.'),409),{fresh:now}); // 이 글은 단계 의뢰서가 보인다. 새 의뢰서는 제 말투로 알린다(matchPage)
      try{return await write();}
      catch(error){
        if(error.status!==401)throw error;
        const sent=await already(used.id,error);if(sent)return receipt=sent;
        if(!expired(used))return write();
        await backend.save(values,'review');
        throw new PulseError(t(DRAFT_FILES_GONE),401);
      }
    },
    // 보낸 직후 완료 화면에서 적는 메일(12-25). 보내기가 이미 방을 열어 두었으니 그 방의 지금 판에 적는다.
    async leaveMail(email){const live=await sentRoom(receipt);const saved=await send('/pulse/api/studio',{csrf:live.csrf,body:{revision:live.project.revision,action:'request_mail',email}});return {receipt:saved.mailReceipt===true};},
    async mailKept(email){try{const room=(await send('/pulse/api/project')).project;return (!receipt?.projectId||room?.id===receipt.projectId)&&keepsMail(room?.mail,email);}catch{return false;}},
  };
  return backend;
}
// 이미 프로젝트가 있는 손님(담당자가 만든 프로젝트 · 보낸 의뢰서 고치기): 답은 프로젝트에, 파일은 접수 뒤 파일 길로 간다.
// 판 번호는 앱이 쥔 최신 값을 쓴다. 그사이 담당자가 고쳐 판이 어긋나면 새로 읽어 한 번 더 시도한다.
// features(판 3): 앱이 쥔 그 프로젝트 응답의 features(맞춤 인물 스위치). 이 길에서는 인물 사진 칸을 두지 않는다 — 프로젝트 자료 길(request-file)은 인물 칸을 받지 않는다.
// 방 안 의뢰서는 어느 장까지 쓰셨는지 서버가 적지 않는다. 이 기기에만 적어 두고, 아직 보내지 않은 같은 방의 의뢰서를 다시 여실 때 그 장부터 세운다(12-26 검수: 「여기부터 이어서 쓸 수 있어요」라고 하고 늘 첫 장이 섰다).
const STEP_KEY='synk-pulse-step';
const keptStep=id=>{try{const kept=JSON.parse(localStorage.getItem(STEP_KEY)||'null');return kept?.project===id&&typeof kept.step==='string'?kept.step:'';}catch{return '';}};
const keepStep=(id,step)=>{try{localStorage.setItem(STEP_KEY,JSON.stringify({project:id,step}));}catch{}};
export function projectBackend({project,csrf,accept,step='',features=()=>null}){
  const current=project(),request=current.studio?.request,firstSend=!request||request.status==='writing';
  const answers=answersFromServer(request?.answers,request?.files,assetPreview);
  answers.consent=answers.rights=!!request?.consentAt;
  const readNow=()=>{const request=project()?.studio?.request;return {read:request?.read&&typeof request.read==='object'?request.read:null,files:(request?.files||[]).filter(file=>file?.source==='page').map(file=>({...file,preview:assetPreview(file)}))};};
  const live=()=>project()?.studio?.request,J=JSON.stringify;
  const receiptOf=now=>{const pay=now.studio.request?.payment;return {number:now.studio.request?.number||'',at:now.updatedAt,link:'',paidDue:pay?.status==='confirmed'&&pay.dueDate?pay.dueDate:'',prepaid:pay?.status==='confirmed'&&pay.channel==='kmong'&&pay.prepaid===true,...(now.mail?.ask===true?{mailAsk:true}:{})};};
  // 다른 기기나 창에서 고치신 칸을 이 창의 앞 값으로 되돌리지 않는다(12-26 검수: 받은 링크를 휴대폰에서 열어 조금 쓰다 둔 창이, 컴퓨터에서 마저 써서 보내신 의뢰서의 이름과 연락처를 빈칸으로 덮었다).
  // theirs: 이 창이 마지막으로 본 서버의 답, mine: 그때 이 창의 답. 그 뒤 서버에서 바뀌었고 이 창에서는 손대지 않으신 칸만 서버 값으로 받아들이고, 이 창에서 고치신 칸은 그대로 보낸다. 이미 보내신 의뢰서면 저장하지 않고 접수증으로 간다. 받아들인 칸이 있으면 참을 돌려준다.
  let theirs=request?.answers||{},mine=answersForServer(answers);
  function catchUp(values){
    const now=live();if(!now)return false;
    if(firstSend&&now.status!=='writing')throw Object.assign(new PulseError(t('이미 보낸 의뢰서예요.'),409),{sent:{...receiptOf(project()),at:now.submittedAt||project().updatedAt,answers:answersFromServer(now.answers,now.files,assetPreview)}});
    const out=answersForServer(answers),keys=Object.keys(emptyAnswers()).filter(key=>J(now.answers?.[key])!==J(theirs[key])&&J(out[key])===J(mine[key])&&!(key==='package'&&now.payment?.status==='confirmed')); // 결제를 확인한 구성은 서버가 그 말로 알리고 화면(syncPaid)이 맞춘다
    // 소식 받기는 그 메일 주소에 동의하신 것이다(12-27 검수). 주소를 서버 것으로 받으면 동의도 서버 것으로 받고, 주소가 이 창의 것이면 다른 기기가 앞 주소에 한 동의를 붙이지 않는다.
    const agree=keys.indexOf('marketingConsent');
    if(keys.includes('email')){if(agree<0&&!!out.marketingConsent!==!!now.answers?.marketingConsent)keys.push('marketingConsent');}
    else if(agree>=0&&J(out.email)!==J(now.answers?.email))keys.splice(agree,1);
    theirs=now.answers||{};if(!keys.length)return false;
    const fresh=answersFromServer(now.answers,now.files,assetPreview);
    for(const [id,slot]of Object.entries(answers.slots||{}))for(const file of slot?.files||[])if(!file.id)((fresh.slots[id]||={files:[]}).files||=[]).push(file); // 이 창에서 올리는 중인 파일
    for(const key of keys)values[key]=answers[key]=fresh[key];
    // 받아들인 칸만 견줄 값을 옮긴다. 아직 보내지 못한 이 창의 고침까지 옮기면, 다음에 어긋날 때 손대지 않은 칸으로 보인다.
    const next=answersForServer(answers);mine={...mine,...Object.fromEntries(keys.map(key=>[key,next[key]]))};backend.onMoved?.(keys);return true;
  }
  const act=async(action,body)=>{
    const call=()=>send('/pulse/api/studio',{csrf:csrf(),body:{revision:project().revision,action,...(typeof body==='function'?body():body)}}); // 판이 어긋나 다시 보낼 때는 몸통도 그때 다시 만든다
    try{const result=await call();accept(result);return result;}
    catch(error){if(error.status!==409||error.sent||error.fresh)throw error;accept(await send('/pulse/api/project'));const result=await call();accept(result);return result;}
  };
  const backend={
    // firstSend: 아직 보내지 않은 의뢰서다. 비어 있는 보고 나서 할 일을 갈래 기본값으로 보낸다(보낸 뒤 고칠 때는 풀지 않는다).
    answers,step:step||(firstSend?keptStep(current.id):''),firstSend,personaPhotos:false,personaFlags:()=>personaFlagsOf(features()),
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
    async save(values,at){let out;await act('request_save',()=>{catchUp(values);return {answers:out=answersForServer(values)};});mine=out;theirs=live()?.answers||{};if(at&&firstSend)keepStep(current.id,at);},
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
    async remove(id){accept(await send(`/pulse/api/studio/request-file/${encodeURIComponent(id)}`,{method:'DELETE',csrf:csrf()}).catch(error=>{if(error.status!==404)throw error;return send('/pulse/api/project');}));}, // 404: 이미 없다. 방을 새로 읽는다
    // 다른 기기에서 바뀐 칸을 받아들였으면 보내지 않고 바뀐 화면부터 보인다(fresh). 한 번 더 누르시면 간다.
    async submit(values){try{return receiptOf((await act('request_submit',()=>{if(catchUp(values))throw Object.assign(new PulseError(t('바뀐 내용을 보고 다시 확인해 주세요.'),409),{fresh:true});return {answers:answersForServer(values)};})).project);}catch(error){if(error.sent)return error.sent;throw error;}},
    async leaveMail(email){const saved=await act('request_mail',{email});return {receipt:saved?.mailReceipt===true};},
    async mailKept(email){try{const live=await send('/pulse/api/project');accept(live);return keepsMail(live.project?.mail,email);}catch{return false;}},
  };
  return backend;
}
