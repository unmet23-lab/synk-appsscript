import {deliverableSubmission,addDeliverableRow,removeDeliverableRow} from './deliverables-view.mjs';
import {feedbackRoundSubmission,roundSent} from './feedback-rounds-view.mjs';
import {previewSubmission} from './preview-view.mjs';
import {mountAnimatic} from './animatic-player.mjs';

// ── 보내기 전 1차안 의견의 기기 보관(12-19) ── 컷 · 룩 보드 · 가편집의 「좋아요 · 고칠 곳」은 보내기 전까지 화면 기억에만 있어, 브라우저를 닫으면 모두 사라졌다.
// 칸마다 열쇠 하나(프로젝트 : 판 : 칸)로 따로 둔다 — 앞 판을 열어 둔 탭은 뒤 판의 글에 닿지 않는다. 같은 판을 탭 둘에서 열면 칸마다 이렇게 정한다:
//   내 값이 이 탭이 마지막으로 본 값과 같으면 저장소의 것을 두고, 다르면 내 값이 이긴다. 같은데 저장소에서 사라졌으면 다시 쓴다(화면에 보이는 글은 남아 있어야 한다).
// 두 탭의 화면을 서로 맞추지는 않는다: 한 탭에서 보내거나 확인하면 그 화면의 의견만 가고, 그 판의 보관은 모두 지워진다.
// 답을 보냈거나 확인한 판, 지난 판, 30일(「이 기기 기억하기」와 같은 기간)이 지난 것, 깨진 값은 읽는 자리에서 지운다.
// 저장소를 못 쓰면 모두 조용히 빈손으로 돌아와 화면 기억만으로 움직인다. 시안(영상) 의견은 서버 초안이 따로 있어 여기 두지 않는다.
const NOTES_KEY='synk-pulse-draft-notes:',NOTES_AGE=30*86400000;
// 이 탭이 마지막으로 읽거나 쓴 칸(프로젝트 → {round, cells}). 칸의 값은 글로 굳혀 둔다 — 화면이 되살린 값을 그 자리에서 고쳐도 견줄 값은 그대로다.
const NOTES_SEEN=new Map();
const noteOf=value=>({react:['ok','fix'].includes(value?.react)?value.react:'',note:typeof value?.note==='string'?value.note.slice(0,4000):''}); // 화면에서 짚은 것이 한 컷에 여럿이면 1,000자를 넘을 수 있다(보낼 때 나눈다)
const cellText=value=>{const item=noteOf(value);return item.react||item.note.trim()?JSON.stringify(item):'';};
const cellsOf=(model,state,parts)=>new Map([...model.cuts.map((cut,i)=>['cut:'+cut.id,cellText(state[i])]),...Object.entries(parts).map(([part,item])=>['part:'+part,cellText(item)])].filter(([,text])=>text));
const noteKeys=projectId=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key?.startsWith(NOTES_KEY+projectId+':'));
// round를 주면 그 판까지만 지운다(뒤 판에 쓰던 글은 둔다). 주지 않으면 이 프로젝트의 것을 모두 지운다.
export function forgetDraftNotes(projectId,round=Infinity){
  if(!projectId)return;
  if(!(NOTES_SEEN.get(projectId)?.round>round))NOTES_SEEN.delete(projectId);
  try{for(const key of noteKeys(projectId))if(!(parseInt(key.slice((NOTES_KEY+projectId+':').length),10)>round))localStorage.removeItem(key);}catch{}
}
// 이 탭의 글이 모두 이 기기에 남았으면 true. 바뀌지 않은 칸도 그사이 사라졌으면 다시 쓴다(다른 탭이 거뒀어도 이 화면에는 남아 있는 글이다). 보던 자리는 글과 따로 둔다 — 마지막에 쓴 칸을 거둬도 자리는 남게.
export function saveDraftNotes(projectId,model,{state=[],parts={},at=0},now=Date.now()){
  const mine=cellsOf(model,state,parts),last=NOTES_SEEN.get(projectId),seen=last?.round===model.round?last.cells:new Map(),prefix=`${NOTES_KEY}${projectId}:${model.round}:`;
  try{
    for(const cell of new Set([...seen.keys(),...mine.keys()])){
      const text=mine.get(cell);if(text===seen.get(cell)&&localStorage.getItem(prefix+cell)!==null)continue;
      if(text)localStorage.setItem(prefix+cell,JSON.stringify({...JSON.parse(text),savedAt:now}));else localStorage.removeItem(prefix+cell);
    }
    if(mine.size)localStorage.setItem(prefix+'at',String(at));else if(noteKeys(projectId).every(key=>!key.startsWith(prefix)||key===prefix+'at'))localStorage.removeItem(prefix+'at');
  }catch{return false;}
  NOTES_SEEN.set(projectId,{round:model.round,cells:mine});return true;
}
// getModel: 지금 판(room-view draftModel). 보관한 것이 있을 때만 부른다 — 그릴 때마다 판을 다시 짜지 않게. 읽은 값은 이 탭의 화면 기억에 그대로 얹을 때만 부른다(그 뒤의 저장이 이 값과 견준다).
export function readDraftNotes(projectId,getModel,now=Date.now()){
  let keys=[];try{keys=noteKeys(projectId);}catch{}
  if(!keys.length){NOTES_SEEN.delete(projectId);return null;}
  const model=getModel();if(!model)return null;
  const closed=model.approved||!!model.feedbackAt;forgetDraftNotes(projectId,closed?model.round:model.round-1);if(closed)return null;
  const prefix=`${NOTES_KEY}${projectId}:${model.round}:`,cells=new Map(),known=new Set([...model.cuts.map(cut=>'cut:'+cut.id),'part:look','part:sound']);let at=0;try{at=Number(localStorage.getItem(prefix+'at'));}catch{}
  for(const key of keys.filter(key=>key.startsWith(prefix)&&key!==prefix+'at')){
    let item=null;try{item=JSON.parse(localStorage.getItem(key));}catch{}
    const age=now-Number(item?.savedAt),text=cellText(item),cell=key.slice(prefix.length);
    if(!known.has(cell)||!text||!(age>-86400000&&age<NOTES_AGE)){try{localStorage.removeItem(key);}catch{}continue;}
    cells.set(cell,text);
  }
  if(!cells.size){forgetDraftNotes(projectId,model.round);return null;}
  NOTES_SEEN.set(projectId,{round:model.round,cells});
  const item=cell=>noteOf(cells.has(cell)?JSON.parse(cells.get(cell)):null);
  return {state:model.cuts.map(cut=>item('cut:'+cut.id)),parts:Object.fromEntries(['look','sound'].filter(part=>cells.has('part:'+part)).map(part=>[part,item('part:'+part)])),at:Number.isInteger(at)&&at>0&&at<model.cuts.length?at:0};
}

// Only meaningful edits for the current preview block collecting or approving
// that preview. Empty new forms and values restored to their saved state do not.
export function feedbackDraftChanged(project,entry){
  const bound=entry?.boundData,latest=(project?.versions||[]).filter(version=>version.kind==='preview').at(-1);
  if(!bound||bound.versionId!==latest?.id)return false;
  const values=entry.values||{},itemId=bound.itemId??(bound.id==='new'||bound.id?.startsWith('new:')?'':bound.id||'');
  const draft=(project.studio?.feedbackRounds?.drafts||[]).find(value=>value.versionId===bound.versionId&&(!bound.draftId||value.id===bound.draftId));
  const item=itemId&&draft?.items.find(value=>value.id===itemId);
  if(itemId&&!item)return false;
  const body=String(Object.hasOwn(values,'text')?values.text:item?.text||'').trim();
  if(!itemId)return !!body;
  const normalizeTime=value=>value===null||value===undefined||value===''?null:Number(value);
  const time=normalizeTime(Object.hasOwn(values,'seconds')?values.seconds:item.seconds);
  return body!==String(item.text||'').trim()||!Object.is(time,normalizeTime(item.seconds));
}

export function addProductionDraftReset(form){
  if(!form||form.querySelector('[data-action="reset-production-draft"]'))return;
  const button=document.createElement('button');button.type='button';button.className='button quiet small-button';button.dataset.action='reset-production-draft';button.textContent='쓰던 내용 지우고 새로 보기';button.title='이 양식에 쓰던 내용만 지우고 저장된 최신 내용을 다시 보여 줘요.';form.append(button);
}

// Keeps all production additions on the existing project, revision and draft lifecycle.
export function productionUI(ctx){
  const {s,mutate,studioAction,notice,remember,request,options,staffPath,accept,current,projectStamp}=ctx;
  let stopPlayer=null;
  const save=(body,form,message,landed)=>mutate(()=>studioAction(body.action,Object.fromEntries(Object.entries(body).filter(([key])=>key!=='action'))),{form,message,...(landed?{landed}:{})});
  const changed=form=>{const input=form?.querySelector('input,textarea,select');if(input)input.dispatchEvent(new Event('input',{bubbles:true}));};
  async function submit(form){
    const type=form.dataset.form;
    if(!['deliverables','deliverable-link','round-draft','round-submit','round-classify','preview-upload'].includes(type)&&!type.startsWith('preview-'))return false;
    try{
      if(type==='preview-upload'){
        const file=new FormData(form).get('file');
        if(!file?.size)throw Error('올릴 파일을 골라 주세요.');
        if(file.size>100*1024*1024)throw Error('파일은 100MB까지 올릴 수 있어요.');
        if(!['image/png','image/jpeg','video/mp4','video/webm','audio/mpeg','audio/wav','audio/x-wav'].includes(file.type))throw Error('PNG·JPEG·MP4·WebM·MP3·WAV 파일을 골라 주세요.');
        await mutate(async()=>{const stamp=projectStamp(),result=await request(s.mode==='staff'?staffPath('/studio/media'):'/pulse/api/studio/media',{...options(),file,headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name),'X-Project-Revision':String(s.project.revision)}});if(!current(stamp))throw Error('프로젝트가 바뀌었어요.');accept(result);return result;},{form,message:'파일을 올렸어요. 비교 예시나 움직이는 콘티에서 골라 주세요.'});
      }else{
        if(type==='round-submit'&&ctx.hasDraft?.('round-draft'))throw Error('쓰던 수정 의견을 먼저 초안에 넣은 뒤 보내 주세요.');
        const body=type.startsWith('round-')?feedbackRoundSubmission(form):type.startsWith('preview-')?previewSubmission(form):deliverableSubmission(form);
        // 답만 끊긴 「남기기」는 다시 누르면 같은 의견이 둘이 된다(12-25 검수). 새로 받은 초안에 방금 쓴 그대로가 생겼으면 담긴 것이다.
        const drafted=()=>(s.project?.studio?.feedbackRounds?.drafts||[]).find(draft=>draft.versionId===body.versionId)?.items||[],had=new Set(drafted().map(item=>item.id));
        const kept=()=>drafted().some(item=>(body.itemId?item.id===body.itemId:!had.has(item.id))&&item.text===String(body.text||'').trim()&&(item.seconds??null)===(body.seconds??null));
        const ids=type==='round-submit'?new Set((s.project?.studio?.feedbackRounds?.drafts||[]).find(draft=>draft.id===body.draftId)?.items?.map(item=>item.id)):null;
        await save(body,form,type==='round-submit'?'모은 수정 의견을 보냈어요.':type==='round-draft'?'초안에 넣었어요. 다 모으면 한 번에 보내 주세요.':'저장했어요.',type==='round-draft'?kept:ids&&(()=>roundSent(s.project,ids)));
      }
    }catch(error){notice(error.message);}
    return true;
  }
  async function click(button){
    const action=button.dataset.action;
    if(!action.startsWith('deliverable-')&&!action.startsWith('round-'))return false;
    try{
      if(action==='deliverable-add'){const form=button.closest('form');addDeliverableRow(form);changed(form);}
      else if(action==='deliverable-remove'){const form=button.closest('form');removeDeliverableRow(button);changed(form);}
      else if(action==='deliverable-request'||action==='deliverable-confirm'){
        if(ctx.hasDraft?.('deliverables'))throw Error('쓰던 납품 규격을 먼저 저장한 뒤 확인해 주세요.');
        await save({action:action==='deliverable-request'?'request_deliverable_review':'confirm_deliverables',deliverableRevision:Number(button.dataset.revision)},null,action==='deliverable-confirm'?'납품 규격을 확인했어요.':'고객에게 납품 규격 확인을 요청했어요.');
      }else if(action==='round-remove-item')await save({action:'remove_feedback_draft_item',draftId:button.dataset.draftId,itemId:button.dataset.id},button.closest('form'),'초안에서 뺐어요.',()=>!(s.project?.studio?.feedbackRounds?.drafts||[]).some(draft=>draft.items?.some(item=>item.id===button.dataset.id)));
      else if(action==='round-use-time'){
        const video=document.querySelector('#review-video'),form=button.closest('form')||document.querySelector('[data-form="round-draft"][data-item-id=""]'),field=form?.elements.seconds;
        if(video&&field){video.pause();field.value=String(Math.round(video.currentTime*10)/10);field.dispatchEvent(new Event('input',{bubbles:true}));form.elements.text?.focus();}
      }
    }catch(error){notice(error.message);}
    return true;
  }
  function render(){
    stopPlayer?.();stopPlayer=null;
    const el=document.querySelector('[data-animatic-player]'),animatic=s.project?.studio?.previews?.animatic;
    if(el&&animatic)stopPlayer=mountAnimatic(el,{...animatic,scenes:animatic.scenes||[],audioUrl:animatic.audio?.url||''});
  }
  function reset(){stopPlayer?.();stopPlayer=null;}
  return {submit,click,render,reset};
}
