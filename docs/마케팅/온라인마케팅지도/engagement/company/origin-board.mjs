// 오리진 직통 지시창과 진행 현황판(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md 기능 3).
// 관리자가 워크스페이스에서 남긴 대표 지시와 「유호님께」 카드 결정을 회사 서버에 두고, PC 동기화(tools/오리진워크스페이스동기.js)가
// sync로 docs/오리진/판 스냅샷을 올리면서 같은 응답으로 아직 받지 않은 지시 · 카드 결정을 받아 간다(dispatchedAt을 찍는 2단계 확정).
// 저장은 documents 표의 세 종류(originBoardSnapshot, originDirectives, originCardActions)뿐이라 스키마가 바뀌지 않는다.
//
// sync 본문(PC → 서버):
//   { version:1, generatedAt:ISO, cards:[Card], ackDirectiveIds?:[UUID], directiveUpdates?:[{ id, status?, linkedCardId?, resultNote? }],
//     actionResults?:[{ actionId, status:'applied'|'stale_fingerprint'|'failed', resultNote? }], pullPending?:boolean }
//   Card = { id, title, status(오리진판 9상태), dept?, size?, order?, priority?, designFingerprint?, summary?, ownerNote?, updatedAt?, who? }
//   PC(tools/lib/오리진워크스페이스동기.js 카드요약)는 장 차례를 priority(숫자 또는 null)로, 「유호님」 머리 줄을 ownerNote로 싣는다.
//   서버는 차례를 order 하나로 맞춰 저장한다(order와 priority가 함께 오면 order가 이긴다). 값이 없는 칸은 null로 와도 받는다.
//   상태를 읽지 못한 장(status:null)은 화면에 둘 단계가 없어 스냅샷에서 뺀다(전체를 거절하지 않는다).
// 응답: { ok, stored, reason, revision, syncedAt, acked, updated, results, pendingDirectives, pendingCardActions, counts }
import {randomUUID} from 'node:crypto';

export const ORIGIN_BOARD_KINDS=Object.freeze({snapshot:'originBoardSnapshot',directives:'originDirectives',cardActions:'originCardActions'});
export const ORIGIN_DEPARTMENTS=Object.freeze(['전체','LAB','SHIFT','PULSE','PATH','ARTIST','CONTENTS','ACADEMY','LIFE','MARKETING']);
export const ORIGIN_PRIORITIES=Object.freeze(['보통','높음','긴급']);
export const ORIGIN_DIRECTIVE_STATUSES=Object.freeze(['queued','synced','planned','building','reviewing','done','cancelled']);
export const ORIGIN_CARD_DECISIONS=Object.freeze(['approve','hold','revise']);
// docs/오리진/판 장의 상태(tools/오리진판.js 상태목록).
export const ORIGIN_CARD_STATUSES=Object.freeze(['설계중','유호님께','기획됨','만드는중','검수중','반영됨','닫음','보류','버림']);
export const ORIGIN_ACTION_RESULTS=Object.freeze(['applied','stale_fingerprint','failed']);
// 현황판 다섯 칸(내 지시는 지시 목록, 나머지는 카드 상태 묶음).
export const ORIGIN_STAGES=Object.freeze({waiting:['유호님께'],planning:['설계중','기획됨'],building:['만드는중','검수중'],done:['반영됨']});
export const ORIGIN_BOARD_LIMITS=Object.freeze({bytes:900*1024,cards:500,cardId:120,cardTitle:200,summary:600,ownerNote:300,who:80,fingerprint:128,size:20,
  title:140,body:2000,note:600,resultNote:600,activeDirectives:100,directivesShown:200,keepClosed:500,ackIds:200,updates:200,results:200,
  futureSkewMs:5*60000,staleMs:3600000});
const DIRECTIVE_UPDATE_STATUSES=['planned','building','reviewing','done'];
const OPEN_DIRECTIVE=status=>!['done','cancelled'].includes(status);
const SNAPSHOT_ID='latest';
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 장 id는 「261202-전체-collect-nightly」처럼 한글 부서가 섞인다. 글자 · 숫자 · ._- 만 받는다.
const CARD_ID_RE=/^[\p{L}\p{N}._-]{1,120}$/u;
const ISO_RE=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/;
const SYNC_KEYS=['version','generatedAt','cards','ackDirectiveIds','directiveUpdates','actionResults','pullPending'];
const CARD_KEYS=['id','title','status','dept','size','order','priority','designFingerprint','summary','ownerNote','updatedAt','who'];

export const originBoardError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw originBoardError(`오리진 현황판 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_ORIGIN_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function exactKeys(value,keys,required,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
function text(value,max,field,{lines=true,required=false,min=0}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!lines&&/[\r\n\t]/.test(value))invalid(field);
  const trimmed=value.trim();
  if((required||min>0)&&trimmed.length<Math.max(1,min))invalid(field);
  return trimmed;
}
const optionalText=(value,max,field,options)=>value===undefined||value===null?'':text(value,max,field,options);
function instantOf(value){
  if(typeof value!=='string'||value.length>40||!ISO_RE.test(value))return null;
  const day=value.slice(0,10),check=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(check)||new Date(check).toISOString().slice(0,10)!==day)return null;
  const ms=Date.parse(value);return Number.isFinite(ms)?ms:null;
}
function uuid(value,field){if(typeof value!=='string'||!UUID_RE.test(value))invalid(field);return value.toLowerCase();}
function cardId(value,field){if(typeof value!=='string'||!CARD_ID_RE.test(value))invalid(field);return value;}

const orderOf=(value,field)=>{
  if(value===undefined||value===null)return null;
  if(!Number.isSafeInteger(value)||value<0||value>100000)invalid(field);
  return value;
};
function cardOf(raw,index){
  const field=`cards[${index}]`;
  exactKeys(raw,CARD_KEYS,['id','title','status'],field);
  // 상태를 읽지 못한 장(PC가 null로 보냄)은 뺀다. 그 밖의 모르는 상태 글은 거절한다.
  if(raw.status===null){cardId(raw.id,field+'.id');return null;}
  if(!ORIGIN_CARD_STATUSES.includes(raw.status))invalid(field+'.status');
  if(raw.dept!==undefined&&raw.dept!==null&&raw.dept!==''&&!ORIGIN_DEPARTMENTS.includes(raw.dept))invalid(field+'.dept');
  const order=orderOf(raw.order,field+'.order'),priority=orderOf(raw.priority,field+'.priority');
  const updatedAt=raw.updatedAt===undefined||raw.updatedAt===null||raw.updatedAt===''?'':(instantOf(raw.updatedAt)===null?invalid(field+'.updatedAt'):raw.updatedAt);
  return {id:cardId(raw.id,field+'.id'),title:text(raw.title,ORIGIN_BOARD_LIMITS.cardTitle,field+'.title',{lines:false,required:true}),status:raw.status,
    dept:raw.dept||'',size:optionalText(raw.size,ORIGIN_BOARD_LIMITS.size,field+'.size',{lines:false}),order:order??priority,
    designFingerprint:optionalText(raw.designFingerprint,ORIGIN_BOARD_LIMITS.fingerprint,field+'.designFingerprint',{lines:false}),
    summary:optionalText(raw.summary,ORIGIN_BOARD_LIMITS.summary,field+'.summary'),
    ownerNote:optionalText(raw.ownerNote,ORIGIN_BOARD_LIMITS.ownerNote,field+'.ownerNote',{lines:false}),updatedAt,
    who:optionalText(raw.who,ORIGIN_BOARD_LIMITS.who,field+'.who',{lines:false})};
}

// PC가 올린 sync 본문을 엄격하게 읽는다. 하나라도 틀리면 전체를 받지 않는다.
export function normalizeOriginBoardSync(input,{now=Date.now()}={}){
  if(!plain(input))invalid('body');
  let bytes;try{bytes=Buffer.byteLength(JSON.stringify(input),'utf8');}catch{invalid('body');}
  if(bytes>ORIGIN_BOARD_LIMITS.bytes)throw originBoardError('오리진 현황판 자료가 너무 커요.',413,'SYNK_ORIGIN_TOO_LARGE');
  exactKeys(input,SYNC_KEYS,['version','generatedAt','cards'],'body');
  if(input.version!==1)invalid('version');
  const generatedMs=instantOf(input.generatedAt);
  if(generatedMs===null||generatedMs>now+ORIGIN_BOARD_LIMITS.futureSkewMs)invalid('generatedAt');
  if(input.pullPending!==undefined&&typeof input.pullPending!=='boolean')invalid('pullPending');
  if(!Array.isArray(input.cards)||input.cards.length>ORIGIN_BOARD_LIMITS.cards)invalid('cards');
  const seen=new Set();
  const cards=[];
  input.cards.forEach((raw,i)=>{const card=cardOf(raw,i);const id=card?.id??raw.id;if(seen.has(id))invalid(`cards[${i}].id`);seen.add(id);if(card)cards.push(card);});
  const listOf=(key,max)=>{if(input[key]===undefined)return [];if(!Array.isArray(input[key])||input[key].length>max)invalid(key);return input[key];};
  const ackDirectiveIds=[...new Set(listOf('ackDirectiveIds',ORIGIN_BOARD_LIMITS.ackIds).map((id,i)=>uuid(id,`ackDirectiveIds[${i}]`)))];
  const directiveUpdates=listOf('directiveUpdates',ORIGIN_BOARD_LIMITS.updates).map((raw,i)=>{
    const field=`directiveUpdates[${i}]`;
    exactKeys(raw,['id','status','linkedCardId','resultNote'],['id'],field);
    // PC는 지시 상태 7종 가운데 하나를 보낼 수 있다. 진행 4종(planned · building · reviewing · done)만 반영하고
    // queued · synced · cancelled는 서버가 정하는 상태라 무시한다. linkedCardId:null은 「바꾸지 않음」이다.
    if(raw.status!==undefined&&raw.status!==null&&!ORIGIN_DIRECTIVE_STATUSES.includes(raw.status))invalid(field+'.status');
    const out={id:uuid(raw.id,field+'.id')};
    if(DIRECTIVE_UPDATE_STATUSES.includes(raw.status))out.status=raw.status;
    if(raw.linkedCardId!==undefined&&raw.linkedCardId!==null)out.linkedCardId=raw.linkedCardId===''?'':cardId(raw.linkedCardId,field+'.linkedCardId');
    if(raw.resultNote!==undefined&&raw.resultNote!==null)out.resultNote=text(raw.resultNote,ORIGIN_BOARD_LIMITS.resultNote,field+'.resultNote');
    return out;
  });
  // 한 요청 안에 같은 actionId가 두 번 오면 어느 결과가 맞는지 알 수 없어 전체를 거절한다(GA4).
  const actionIds=new Set();
  const actionResults=listOf('actionResults',ORIGIN_BOARD_LIMITS.results).map((raw,i)=>{
    const field=`actionResults[${i}]`;
    exactKeys(raw,['actionId','status','resultNote'],['actionId','status'],field);
    if(!ORIGIN_ACTION_RESULTS.includes(raw.status))invalid(field+'.status');
    const actionId=uuid(raw.actionId,field+'.actionId');
    if(actionIds.has(actionId))invalid(field+'.actionId');
    actionIds.add(actionId);
    return {actionId,status:raw.status,resultNote:optionalText(raw.resultNote,ORIGIN_BOARD_LIMITS.resultNote,field+'.resultNote')};
  });
  return {generatedAt:new Date(generatedMs).toISOString(),generatedMs,cards,ackDirectiveIds,directiveUpdates,actionResults,pullPending:input.pullPending!==false};
}

export function createOriginBoardService({store,clock=()=>Date.now()}){
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw originBoardError('서버 시각을 읽지 못했어요.',500,'SYNK_ORIGIN_CLOCK');return ms;};
  const iso=ms=>new Date(ms).toISOString();
  function admin(user){
    if(!user)throw originBoardError('먼저 로그인해 주세요.',401,'SYNK_ORIGIN_LOGIN');
    if(user.role!=='admin')throw originBoardError('관리자만 볼 수 있어요.',403,'SYNK_ORIGIN_ADMIN');
    return user;
  }
  const snapshotDoc=()=>{const doc=store.get(ORIGIN_BOARD_KINDS.snapshot,SNAPSHOT_ID);return plain(doc)&&Array.isArray(doc.cards)?doc:null;};
  const directives=()=>store.all(ORIGIN_BOARD_KINDS.directives).filter(doc=>plain(doc)&&typeof doc.id==='string'&&ORIGIN_DIRECTIVE_STATUSES.includes(doc.status));
  const actions=()=>store.all(ORIGIN_BOARD_KINDS.cardActions).filter(doc=>plain(doc)&&typeof doc.cardId==='string'&&typeof doc.actionId==='string');
  const revisionOf=doc=>Number.isSafeInteger(doc?.revision)&&doc.revision>0?doc.revision:null;
  const pendingAction=doc=>!!doc&&!doc.appliedStatus;
  // 카드에서 결정을 받을 수 있는 단계(approve는 「유호님께」만, 「설계중」은 hold · revise만).
  const allowedDecisions=card=>card?.status==='유호님께'?[...ORIGIN_CARD_DECISIONS]:card?.status==='설계중'?['hold','revise']:[];
  // 지금 카드에 유효한 대기 결정(A4): 아직 결과가 없고, 결정 당시 설계 지문이 지금 카드 지문과 같을 때만 그 카드의 결정으로 본다.
  // 새 설계가 올라오면 낡은 결정이 결재 단추를 잠그지 않는다.
  const liveFor=(card,doc)=>!!card&&pendingAction(doc)&&doc.designFingerprint===card.designFingerprint;
  const liveCardIds=(cards,acts)=>{const byCard=new Map(cards.map(card=>[card.id,card]));return new Set(acts.filter(doc=>liveFor(byCard.get(doc.cardId),doc)).map(doc=>doc.cardId));};
  // 진행 중 지시를 먼저 모두(최신순) 싣고, 남은 자리를 최신 종료 기록으로 채운다(GA9).
  const shownDirectives=dirs=>{
    const open=dirs.filter(doc=>OPEN_DIRECTIVE(doc.status)),closed=dirs.filter(doc=>!OPEN_DIRECTIVE(doc.status));
    return [...open,...closed.slice(0,Math.max(0,ORIGIN_BOARD_LIMITS.directivesShown-open.length))];
  };
  const newestFirst=(a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''));

  const directiveView=doc=>({id:doc.id,dept:doc.dept,title:doc.title,body:doc.body||'',priority:doc.priority,status:doc.status,
    linkedCardId:doc.linkedCardId||'',resultNote:doc.resultNote||'',createdAt:doc.createdAt,createdBy:doc.createdBy,updatedAt:doc.updatedAt||doc.createdAt,
    dispatchedAt:doc.dispatchedAt||null,syncedAt:doc.syncedAt||null,canCancel:doc.status==='queued'&&!doc.dispatchedAt});
  const actionView=doc=>({actionId:doc.actionId,cardId:doc.cardId,designFingerprint:doc.designFingerprint,decision:doc.decision,note:doc.note||'',
    decidedAt:doc.decidedAt,decidedBy:doc.decidedBy,dispatchedAt:doc.dispatchedAt||null,appliedStatus:doc.appliedStatus||null,
    appliedAt:doc.appliedAt||null,resultNote:doc.resultNote||'',pending:pendingAction(doc),canCancel:pendingAction(doc)&&!doc.dispatchedAt});

  function countsOf(cards,dirs,acts){
    const byStatus=Object.fromEntries(ORIGIN_CARD_STATUSES.map(status=>[status,0]));
    for(const card of cards)byStatus[card.status]=(byStatus[card.status]||0)+1;
    const sum=list=>list.reduce((total,status)=>total+(byStatus[status]||0),0);
    const decided=liveCardIds(cards,acts);
    return {mine:dirs.filter(doc=>OPEN_DIRECTIVE(doc.status)).length,waiting:sum(ORIGIN_STAGES.waiting),
      waitingUndecided:cards.filter(card=>card.status==='유호님께'&&!decided.has(card.id)).length,
      planning:sum(ORIGIN_STAGES.planning),building:sum(ORIGIN_STAGES.building),done:sum(ORIGIN_STAGES.done),
      held:byStatus['보류']||0,closed:(byStatus['닫음']||0)+(byStatus['버림']||0),total:cards.length,byStatus,
      directives:Object.fromEntries(ORIGIN_DIRECTIVE_STATUSES.map(status=>[status,dirs.filter(doc=>doc.status===status).length])),
      pendingCardActions:acts.filter(pendingAction).length};
  }

  // 관리자 화면. 순수 읽기 전용(store.readScope 안전).
  function workspace(user){
    admin(user);
    const snap=snapshotDoc(),cards=snap?.cards||[],dirs=directives().sort(newestFirst),acts=actions();
    const byCard=new Map(acts.map(doc=>[doc.cardId,doc]));
    const now=nowMs(),syncedMs=snap?Date.parse(snap.syncedAt||''):NaN;
    return {hasSnapshot:!!snap,revision:revisionOf(snap),generatedAt:snap?.generatedAt||null,syncedAt:snap?.syncedAt||null,
      stale:!snap||!Number.isFinite(syncedMs)||now-syncedMs>ORIGIN_BOARD_LIMITS.staleMs,
      cards:cards.map(card=>{
        const action=byCard.get(card.id);
        // 지문이 다른(낡은) 대기 결정은 이 카드의 결정으로 보지 않는다(A4). 지난 결과(appliedStatus)는 그대로 보여 준다.
        const shown=action&&(!pendingAction(action)||liveFor(card,action))?action:null;
        return {...card,action:shown?actionView(shown):null,decisions:shown&&pendingAction(shown)?[]:allowedDecisions(card)};
      }),
      directives:shownDirectives(dirs).map(directiveView),
      cardActions:acts.sort((a,b)=>String(b.decidedAt||'').localeCompare(String(a.decidedAt||''))).map(actionView),
      counts:countsOf(cards,dirs,acts),
      departments:ORIGIN_DEPARTMENTS,priorities:ORIGIN_PRIORITIES};
  }

  function createDirective(user,input){
    admin(user);
    exactKeys(input,['dept','title','body','priority'],['dept','title'],'body');
    if(!ORIGIN_DEPARTMENTS.includes(input.dept))invalid('dept');
    const priority=input.priority===undefined?'보통':input.priority;
    if(!ORIGIN_PRIORITIES.includes(priority))invalid('priority');
    const title=text(input.title,ORIGIN_BOARD_LIMITS.title,'title',{lines:false,required:true});
    const body=optionalText(input.body,ORIGIN_BOARD_LIMITS.body,'body');
    return store.transaction(()=>{
      if(directives().filter(doc=>OPEN_DIRECTIVE(doc.status)).length>=ORIGIN_BOARD_LIMITS.activeDirectives)
        throw originBoardError('진행 중인 지시가 100건이에요. 끝났거나 필요 없는 지시를 정리한 뒤 다시 올려 주세요.',409,'SYNK_ORIGIN_DIRECTIVES_FULL');
      const at=iso(nowMs()),id=randomUUID();
      const doc={id,dept:input.dept,title,body,priority,status:'queued',linkedCardId:'',createdAt:at,createdBy:user.id,updatedAt:at,
        dispatchedAt:null,syncedAt:null,resultNote:''};
      store.put(ORIGIN_BOARD_KINDS.directives,id,doc);
      pruneClosed();
      return {ok:true,directive:directiveView(doc)};
    });
  }

  // PC가 아직 받아 가지 않은 queued 지시만 취소한다(CA3). 받아 간 뒤에는 409.
  function cancelDirective(user,input){
    admin(user);
    exactKeys(input,['id'],['id'],'body');
    const id=uuid(input.id,'id');
    return store.transaction(()=>{
      const doc=store.get(ORIGIN_BOARD_KINDS.directives,id);
      if(!plain(doc))throw originBoardError('취소할 지시가 없어요. 새로고침해 주세요.',404,'SYNK_ORIGIN_NO_DIRECTIVE');
      if(doc.status!=='queued'||doc.dispatchedAt)throw originBoardError('PC가 이미 지시를 받아 가서 취소할 수 없어요.',409,'SYNK_ORIGIN_RECEIVED');
      const at=iso(nowMs()),next={...doc,status:'cancelled',updatedAt:at,cancelledAt:at,cancelledBy:user.id};
      store.put(ORIGIN_BOARD_KINDS.directives,id,next);
      return {ok:true,directive:directiveView(next)};
    });
  }

  // 카드 결정. approve는 「유호님께」 카드만, 「설계중」 카드는 hold · revise만(GA9). 설계 지문이 지금 스냅샷과 같아야 한다.
  function decideCard(user,input){
    admin(user);
    exactKeys(input,['cardId','designFingerprint','decision','note'],['cardId','designFingerprint','decision'],'body');
    const id=cardId(input.cardId,'cardId');
    const fingerprint=text(input.designFingerprint,ORIGIN_BOARD_LIMITS.fingerprint,'designFingerprint',{lines:false,required:true});
    if(!ORIGIN_CARD_DECISIONS.includes(input.decision))invalid('decision');
    const note=optionalText(input.note,ORIGIN_BOARD_LIMITS.note,'note');
    if(input.decision==='revise'&&!note)invalid('note');
    return store.transaction(()=>{
      const snap=snapshotDoc();
      if(!snap)throw originBoardError('아직 PC에서 올라온 오리진 현황이 없어요.',409,'SYNK_ORIGIN_NO_SNAPSHOT');
      const card=snap.cards.find(row=>row.id===id);
      if(!card||!card.designFingerprint||card.designFingerprint!==fingerprint)throw originBoardError('그 사이 설계가 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.',409,'SYNK_ORIGIN_CARD_CHANGED');
      if(input.decision==='approve'&&card.status!=='유호님께')throw originBoardError('설계 승인은 「유호님께」 단계 카드에서만 할 수 있어요.',409,'SYNK_ORIGIN_STAGE');
      if(!['유호님께','설계중'].includes(card.status))throw originBoardError('지금 단계에서는 결정할 수 없는 카드예요.',409,'SYNK_ORIGIN_STAGE');
      const prev=store.get(ORIGIN_BOARD_KINDS.cardActions,id);
      // 같은 설계에 남긴 대기 결정이 있으면 409. 지문이 다른 낡은 결정은 새 결정이 덮는다(A4). PC가 이미 받아 간 낡은 결정은
      // PC가 지문을 대조해 stale_fingerprint로 끝내고, 그 결과는 새 actionId와 달라 받아 적지 않는다.
      if(plain(prev)&&pendingAction(prev)&&liveFor(card,prev))throw originBoardError('이미 결정을 남긴 카드예요. 되돌린 뒤 다시 골라 주세요.',409,'SYNK_ORIGIN_ALREADY_DECIDED');
      const doc={actionId:randomUUID(),cardId:id,cardTitle:card.title,cardStatus:card.status,designFingerprint:fingerprint,decision:input.decision,note,
        decidedAt:iso(nowMs()),decidedBy:user.id,dispatchedAt:null,appliedStatus:null,appliedAt:null,resultNote:''};
      store.put(ORIGIN_BOARD_KINDS.cardActions,id,doc);
      return {ok:true,action:actionView(doc)};
    });
  }

  function cancelCardAction(user,input){
    admin(user);
    exactKeys(input,['cardId','actionId'],['cardId'],'body');
    const id=cardId(input.cardId,'cardId');
    // 화면이 본 결정(actionId)을 함께 보내면 그 결정일 때만 되돌린다(그 사이 다시 결정한 경우를 잘못 지우지 않게).
    const actionId=input.actionId===undefined?null:uuid(input.actionId,'actionId');
    return store.transaction(()=>{
      const doc=store.get(ORIGIN_BOARD_KINDS.cardActions,id);
      if(!plain(doc)||!pendingAction(doc)||actionId&&String(doc.actionId).toLowerCase()!==actionId)throw originBoardError('되돌릴 결정이 없어요. 새로고침해 주세요.',404,'SYNK_ORIGIN_NO_ACTION');
      if(doc.dispatchedAt)throw originBoardError('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.',409,'SYNK_ORIGIN_RECEIVED');
      store.remove(ORIGIN_BOARD_KINDS.cardActions,id);
      return {ok:true,cancelled:true};
    });
  }

  // 끝난(done · cancelled) 지시가 너무 많이 쌓이지 않게 오래된 것부터 정리한다(거래 안에서만 부른다).
  function pruneClosed(){
    const closed=directives().filter(doc=>!OPEN_DIRECTIVE(doc.status)).sort(newestFirst);
    for(const doc of closed.slice(ORIGIN_BOARD_LIMITS.keepClosed))store.remove(ORIGIN_BOARD_KINDS.directives,doc.id);
  }

  // PC 동기화. 한 거래 안에서 1) ack 반영 2) 지시 진행 갱신 3) 카드 결정 결과 반영 4) 더 새 스냅샷이면 저장 5) 미수령 지시 · 결정에 dispatchedAt을 찍어 돌려준다.
  function sync(user,input){
    admin(user);
    const now=nowMs(),snap=normalizeOriginBoardSync(input,{now}),at=iso(now);
    return store.transaction(()=>{
      const acked=[],updated=[],results=[];
      for(const id of snap.ackDirectiveIds){
        const doc=store.get(ORIGIN_BOARD_KINDS.directives,id);
        if(!plain(doc))continue;
        // 받아 간(dispatchedAt) queued 지시만 synced로. 이미 더 나아간 지시는 syncedAt만 채운다.
        if(doc.status==='queued'){
          store.put(ORIGIN_BOARD_KINDS.directives,id,{...doc,status:'synced',syncedAt:at,dispatchedAt:doc.dispatchedAt||at,updatedAt:at});acked.push(id);
        }else if(doc.status!=='cancelled'&&!doc.syncedAt){store.put(ORIGIN_BOARD_KINDS.directives,id,{...doc,syncedAt:at,updatedAt:at});acked.push(id);}
      }
      const prev=snapshotDoc(),prevMs=instantOf(prev?.generatedAt||'');
      // 같은 시각의 스냅샷도 덮어쓰지 않는다(엄격 단조 증가).
      const older=!!prev&&prevMs!==null&&prevMs>=snap.generatedMs;
      // 늦게 도착한 판(older)의 진행 갱신은 반영하지 않는다(done 지시가 building으로 되돌아가지 않게, GA3).
      // 지시마다 마지막으로 반영한 판 시각(statusUpdatedMs)보다 이른 판도 건너뛴다. 바뀐 값이 하나도 없으면 쓰지 않는다(A5).
      if(!older)for(const update of snap.directiveUpdates){
        const doc=store.get(ORIGIN_BOARD_KINDS.directives,update.id);
        if(!plain(doc)||doc.status==='cancelled')continue;
        // PC가 아직 받지 않은 지시(dispatchedAt 없음)는 PC가 갱신할 수 없다.
        if(!doc.dispatchedAt)continue;
        if(Number.isFinite(doc.statusUpdatedMs)&&doc.statusUpdatedMs>=snap.generatedMs)continue;
        const next={...doc};
        if(update.status)next.status=update.status;
        if(next.status!=='queued'&&!next.syncedAt)next.syncedAt=at;
        if(update.linkedCardId!==undefined)next.linkedCardId=update.linkedCardId;
        if(update.resultNote!==undefined)next.resultNote=update.resultNote;
        const changed=['status','linkedCardId','resultNote','syncedAt'].some(key=>(next[key]??'')!==(doc[key]??''));
        if(!changed)continue;
        store.put(ORIGIN_BOARD_KINDS.directives,update.id,{...next,updatedAt:at,statusUpdatedAt:snap.generatedAt,statusUpdatedMs:snap.generatedMs});updated.push(update.id);
      }
      if(snap.actionResults.length){
        const byAction=new Map(actions().map(doc=>[doc.actionId.toLowerCase(),doc]));
        for(const result of snap.actionResults){
          const doc=byAction.get(result.actionId);
          if(!doc||doc.appliedStatus){results.push({actionId:result.actionId,accepted:false});continue;}
          const next={...doc,dispatchedAt:doc.dispatchedAt||at,appliedStatus:result.status,appliedAt:at,resultNote:result.resultNote};
          store.put(ORIGIN_BOARD_KINDS.cardActions,doc.cardId,next);
          // 같은 거래 안에서 다시 확정하지 않게 맵을 바로 갱신한다(GA4).
          byAction.set(result.actionId,next);
          results.push({actionId:result.actionId,accepted:true});
        }
      }
      let stored=false,reason='',revision=revisionOf(prev),syncedAt=prev?.syncedAt||null;
      if(older)reason='older';
      else{
        revision=(revision||0)+1;syncedAt=at;stored=true;
        store.put(ORIGIN_BOARD_KINDS.snapshot,SNAPSHOT_ID,{version:1,revision,generatedAt:snap.generatedAt,syncedAt:at,syncedBy:user.id,cards:snap.cards});
        // 새 판에서 카드가 사라졌거나, 결정할 수 있는 단계를 벗어났거나, 설계 지문이 바뀐 미전달 결정은 정리한다(A4).
        // PC가 이미 받아 간 결정(dispatchedAt)은 결과(actionResults)가 올 때까지 둔다.
        const byCard=new Map(snap.cards.map(card=>[card.id,card]));
        for(const doc of actions()){
          if(!pendingAction(doc)||doc.dispatchedAt)continue;
          const card=byCard.get(doc.cardId);
          const stale=!card||!allowedDecisions(card).includes(doc.decision)||doc.designFingerprint!==card.designFingerprint;
          if(stale)store.remove(ORIGIN_BOARD_KINDS.cardActions,doc.cardId);
        }
      }
      let pendingDirectives=[],pendingCardActions=[];
      if(snap.pullPending){
        // ack가 오기 전까지는 같은 지시를 계속 내려보낸다(응답 유실 대비). PC는 directiveId로 멱등 기록한다(GA8).
        pendingDirectives=directives().filter(doc=>doc.status==='queued').sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))).map(doc=>{
          if(!doc.dispatchedAt){doc={...doc,dispatchedAt:at,updatedAt:at};store.put(ORIGIN_BOARD_KINDS.directives,doc.id,doc);}
          return {id:doc.id,dept:doc.dept,title:doc.title,body:doc.body||'',priority:doc.priority,createdAt:doc.createdAt,createdBy:doc.createdBy,dispatchedAt:doc.dispatchedAt};
        });
        // 결과(actionResults)가 오기 전까지는 같은 결정을 계속 내려보낸다. PC는 actionId로 멱등 처리한다.
        pendingCardActions=actions().filter(pendingAction).sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt))).map(doc=>{
          if(!doc.dispatchedAt){doc={...doc,dispatchedAt:at};store.put(ORIGIN_BOARD_KINDS.cardActions,doc.cardId,doc);}
          return {actionId:doc.actionId,cardId:doc.cardId,designFingerprint:doc.designFingerprint,decision:doc.decision,note:doc.note||'',
            decidedAt:doc.decidedAt,decidedBy:doc.decidedBy,dispatchedAt:doc.dispatchedAt};
        });
      }
      pruneClosed();
      const saved=snapshotDoc();
      return {ok:true,stored,reason,revision,syncedAt,acked,updated,results,pendingDirectives,pendingCardActions,
        counts:countsOf(saved?.cards||[],directives(),actions())};
    });
  }

  function badgeCount(user){
    admin(user);
    const snap=snapshotDoc(),decided=liveCardIds(snap?.cards||[],actions());
    return {pending:(snap?.cards||[]).filter(card=>card.status==='유호님께'&&!decided.has(card.id)).length,
      activeDirectives:directives().filter(doc=>OPEN_DIRECTIVE(doc.status)).length};
  }

  return {workspace,createDirective,cancelDirective,decideCard,cancelCardAction,sync,badgeCount};
}
