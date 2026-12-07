// 운영 승인함(2026-12-07, docs/설계_워크스페이스_운영승인함_20261207.md). 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인 네 가지
// 자동화의 승인 대기를 관리자 워크스페이스 한 화면에서 보고 결정한다. 회사 서버는 PC의 실행기에 직접 닿지 않는다.
// PC 도구(tools/워크스페이스승인동기.js)가 마스킹한 판(snapshot)을 sync로 올리고, 같은 응답으로 아직 가져가지 않은 결정(pendingDecisions)을 받는다.
// PC가 결정을 로컬에 멱등 기록하면 그 decisionId를 다음 sync의 ackIds로 돌려주고, 서버는 그때서야 대기 결정을 지운다(2단계 확정).
// 저장은 documents 표의 세 종류(opsApprovals, opsApprovalDecisions, opsApprovalMeta)뿐이라 스키마가 바뀌지 않는다.
import {randomUUID} from 'node:crypto';

export const OPS_APPROVAL_KINDS=Object.freeze({snapshot:'opsApprovals',decisions:'opsApprovalDecisions',meta:'opsApprovalMeta'});
export const OPS_APPROVAL_LIMITS=Object.freeze({bytes:900*1024,items:200,ackIds:200,handoff:20,id:80,title:200,summary:500,detail:4500,
  label:40,url:1000,fingerprint:128,metaText:200,patchFiles:30,patchFile:300,choices:6,choiceName:120,choiceDescription:500,
  resultSummary:300,errorSummary:300,feedback:600,ackKeep:500,futureSkewMs:5*60000,count:1000000});
export const OPS_APPROVAL_ITEM_KINDS=Object.freeze(['reels-dm','auto-patch','sales-followup','preview-approval']);
export const OPS_APPROVAL_STATUSES=Object.freeze(['pending','approved','rejected','executing','executing_reject','done','done_rejected','failed','needs_reconciliation','superseded']);
export const OPS_APPROVAL_CHANNELS=Object.freeze(['workspace','telegram','both']);
export const OPS_APPROVAL_DECISIONS=Object.freeze(['approve','reject','choose']);
// 화면의 네 묶음. 결정을 기다리는 줄(pending)은 결정이 있는지에 따라 「승인 대기」나 「PC 반영 대기」가 된다.
export const OPS_APPROVAL_ACTIVE=Object.freeze(['approved','rejected','executing','executing_reject']);
export const OPS_APPROVAL_DONE=Object.freeze(['done','done_rejected','failed','needs_reconciliation','superseded']);

const SNAPSHOT_ID='latest';
const META_ID='meta';
const ROOT_KEYS=['version','generatedAt','channel','ackIds','invalidAckIds','serverHandoff','items','pullDecisions'];
const ITEM_KEYS=['id','kind','title','summary','detail','status','fingerprint','createdAt','updatedAt','okLabel','noLabel','url','meta'];
const META_KEYS=['account','episode','keyword','brand','stage','daysSinceSent','patchFiles','checksPassed','choices','recommended','resultSummary','errorSummary','decidedSource'];
const HANDOFF_KEYS=['job','applied24h','applied7d','already7d','conflict7d','rejected7d','pending','verdict','canDisableApp'];
const HANDOFF_COUNTS=['applied24h','applied7d','already7d','conflict7d','rejected7d','pending'];
const DECIDE_KEYS=['id','fingerprint','decision','choiceIndex','feedback'];
// 줄바꿈과 탭만 허용하고 다른 제어 문자와 글 방향 뒤집기 문자는 받지 않는다.
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const ID_RE=/^[A-Za-z0-9._:/-]{1,80}$/;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_RE=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:\d\d)$/;

export const opsApprovalError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw opsApprovalError(`운영 승인 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_OPS_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function exactKeys(value,keys,required,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
function text(value,max,field,{lines=true,required=false}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!lines&&/[\r\n\t]/.test(value))invalid(field);
  if(required&&!value.trim())invalid(field);
  return value;
}
const optionalText=(value,max,field,options)=>value===undefined?'':text(value,max,field,options);
function count(value,field){if(!Number.isSafeInteger(value)||value<0||value>OPS_APPROVAL_LIMITS.count)invalid(field);return value;}
// 시각은 ISO 꼴만 받는다(Z나 +09:00). 없는 날과 시각은 Date.parse가 NaN이라 걸러진다.
export function opsApprovalInstant(value){
  if(typeof value!=='string'||value.length>40||!ISO_RE.test(value))return null;
  // Date.parse는 2월 30일 같은 없는 날을 다음 달로 넘겨 읽으므로 날짜 부분을 한 번 더 맞춰 본다.
  const day=value.slice(0,10),check=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(check)||new Date(check).toISOString().slice(0,10)!==day)return null;
  const ms=Date.parse(value);
  return Number.isFinite(ms)?ms:null;
}
function isoOrEmpty(value,field){
  if(value===undefined||value==='')return '';
  if(opsApprovalInstant(value)===null)invalid(field);
  return value;
}
// 링크는 http와 https만, 아이디와 비밀번호가 붙은 주소는 받지 않는다. 서버는 이 주소를 열지 않는다(화면이 새 탭으로만 연다).
export function opsApprovalLink(value,field='url'){
  if(value===undefined||value==='')return '';
  text(value,OPS_APPROVAL_LIMITS.url,field,{lines:false});
  let parsed;try{parsed=new URL(value);}catch{invalid(field);}
  // 쿼리와 조각(#)에는 접근 토큰이 실려 오기 쉬워 저장하지 않는다. 순수한 주소와 경로만 받는다.
  if(!['http:','https:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password||parsed.search||parsed.hash)invalid(field);
  return parsed.href;
}
function itemId(value,field){if(typeof value!=='string'||!ID_RE.test(value))invalid(field);return value;}
function fingerprintOf(value,field){text(value,OPS_APPROVAL_LIMITS.fingerprint,field,{lines:false,required:true});return value;}

function itemMeta(raw,field){
  if(raw===undefined)return {};
  exactKeys(raw,META_KEYS,[],field);
  const out={};
  for(const key of ['account','episode','keyword','brand','stage','recommended','decidedSource'])
    if(raw[key]!==undefined)out[key]=text(raw[key],OPS_APPROVAL_LIMITS.metaText,`${field}.${key}`,{lines:false});
  if(raw.daysSinceSent!==undefined)out.daysSinceSent=count(raw.daysSinceSent,`${field}.daysSinceSent`);
  if(raw.checksPassed!==undefined){if(typeof raw.checksPassed!=='boolean')invalid(`${field}.checksPassed`);out.checksPassed=raw.checksPassed;}
  if(raw.resultSummary!==undefined)out.resultSummary=text(raw.resultSummary,OPS_APPROVAL_LIMITS.resultSummary,`${field}.resultSummary`);
  if(raw.errorSummary!==undefined)out.errorSummary=text(raw.errorSummary,OPS_APPROVAL_LIMITS.errorSummary,`${field}.errorSummary`);
  if(raw.patchFiles!==undefined){
    if(!Array.isArray(raw.patchFiles)||raw.patchFiles.length>OPS_APPROVAL_LIMITS.patchFiles)invalid(`${field}.patchFiles`);
    out.patchFiles=raw.patchFiles.map((file,i)=>text(file,OPS_APPROVAL_LIMITS.patchFile,`${field}.patchFiles[${i}]`,{lines:false,required:true}));
  }
  if(raw.choices!==undefined){
    if(!Array.isArray(raw.choices)||raw.choices.length>OPS_APPROVAL_LIMITS.choices)invalid(`${field}.choices`);
    const seen=new Set();
    out.choices=raw.choices.map((choice,i)=>{
      const at=`${field}.choices[${i}]`;
      exactKeys(choice,['index','name','description'],['index','name'],at);
      if(!Number.isSafeInteger(choice.index)||choice.index<0||choice.index>99||seen.has(choice.index))invalid(`${at}.index`);
      seen.add(choice.index);
      return {index:choice.index,name:text(choice.name,OPS_APPROVAL_LIMITS.choiceName,`${at}.name`,{lines:false,required:true}),
        description:optionalText(choice.description,OPS_APPROVAL_LIMITS.choiceDescription,`${at}.description`)};
    });
  }
  return out;
}

export function opsApprovalItem(raw,index=0){
  const field=`items[${index}]`;
  exactKeys(raw,ITEM_KEYS,['id','kind','title','status','fingerprint'],field);
  if(!OPS_APPROVAL_ITEM_KINDS.includes(raw.kind))invalid(field+'.kind');
  if(!OPS_APPROVAL_STATUSES.includes(raw.status))invalid(field+'.status');
  const okLabel=optionalText(raw.okLabel,OPS_APPROVAL_LIMITS.label,field+'.okLabel',{lines:false}).trim();
  const noLabel=optionalText(raw.noLabel,OPS_APPROVAL_LIMITS.label,field+'.noLabel',{lines:false}).trim();
  return {id:itemId(raw.id,field+'.id'),kind:raw.kind,
    title:text(raw.title,OPS_APPROVAL_LIMITS.title,field+'.title',{lines:false,required:true}),
    summary:optionalText(raw.summary,OPS_APPROVAL_LIMITS.summary,field+'.summary'),
    detail:optionalText(raw.detail,OPS_APPROVAL_LIMITS.detail,field+'.detail'),
    status:raw.status,fingerprint:fingerprintOf(raw.fingerprint,field+'.fingerprint'),
    createdAt:isoOrEmpty(raw.createdAt,field+'.createdAt'),updatedAt:isoOrEmpty(raw.updatedAt,field+'.updatedAt'),
    okLabel:okLabel||'승인',noLabel:noLabel||'건너뛰기',url:opsApprovalLink(raw.url,field+'.url'),meta:itemMeta(raw.meta,field+'.meta')};
}

function handoffRow(raw,index){
  const field=`serverHandoff[${index}]`;
  exactKeys(raw,HANDOFF_KEYS,['job'],field);
  const out={job:text(raw.job,OPS_APPROVAL_LIMITS.id,field+'.job',{lines:false,required:true})};
  for(const key of HANDOFF_COUNTS)out[key]=raw[key]===undefined?0:count(raw[key],`${field}.${key}`);
  out.verdict=optionalText(raw.verdict,OPS_APPROVAL_LIMITS.metaText,field+'.verdict',{lines:false});
  if(raw.canDisableApp!==undefined&&typeof raw.canDisableApp!=='boolean')invalid(field+'.canDisableApp');
  out.canDisableApp=raw.canDisableApp===true;
  return out;
}

// PC가 올린 판을 읽는다. 모르는 열쇠, 길이, 제어 문자, 링크, 상태를 모두 엄격하게 본다. 하나라도 틀리면 판 전체를 받지 않는다.
export function normalizeOpsApprovalSnapshot(input,{now=Date.now()}={}){
  if(!plain(input))invalid('body');
  let bytes;try{bytes=Buffer.byteLength(JSON.stringify(input),'utf8');}catch{invalid('body');}
  if(bytes>OPS_APPROVAL_LIMITS.bytes)throw opsApprovalError('운영 승인 자료가 너무 커요. 항목 수를 줄여 다시 올려 주세요.',413,'SYNK_OPS_TOO_LARGE');
  exactKeys(input,ROOT_KEYS,['version','generatedAt','channel','items'],'body');
  if(input.version!==1)invalid('version');
  const generatedMs=opsApprovalInstant(input.generatedAt);
  if(generatedMs===null||generatedMs>now+OPS_APPROVAL_LIMITS.futureSkewMs)invalid('generatedAt');
  if(!OPS_APPROVAL_CHANNELS.includes(input.channel))invalid('channel');
  // pullDecisions:false는 ACK 확인 전용 요청이다. 생략하면 true(결정을 받아 간다).
  if(input.pullDecisions!==undefined&&typeof input.pullDecisions!=='boolean')invalid('pullDecisions');
  const pullDecisions=input.pullDecisions!==false;
  // ackIds는 PC가 실제로 반영한 결정, invalidAckIds는 PC가 로컬에서 이미 끝났거나 없거나 지문이 달라 무효로 확정한 결정이다.
  const uuidList=key=>{
    if(input[key]===undefined)return [];
    if(!Array.isArray(input[key])||input[key].length>OPS_APPROVAL_LIMITS.ackIds)invalid(key);
    return [...new Set(input[key].map((id,i)=>{if(typeof id!=='string'||!UUID_RE.test(id))invalid(`${key}[${i}]`);return id.toLowerCase();}))];
  };
  const ackIds=uuidList('ackIds'),invalidAckIds=uuidList('invalidAckIds');
  let serverHandoff=[];
  if(input.serverHandoff!==undefined){
    if(!Array.isArray(input.serverHandoff)||input.serverHandoff.length>OPS_APPROVAL_LIMITS.handoff)invalid('serverHandoff');
    serverHandoff=input.serverHandoff.map(handoffRow);
  }
  if(!Array.isArray(input.items)||input.items.length>OPS_APPROVAL_LIMITS.items)invalid('items');
  const ids=new Set();
  const items=input.items.map((raw,i)=>{const item=opsApprovalItem(raw,i);if(ids.has(item.id))invalid(`items[${i}].id`);ids.add(item.id);return item;});
  return {generatedAt:new Date(generatedMs).toISOString(),generatedMs,channel:input.channel,pullDecisions,ackIds,invalidAckIds,serverHandoff,items};
}

function decideInput(input){
  exactKeys(input,DECIDE_KEYS,['id','fingerprint','decision'],'body');
  const id=itemId(input.id,'id'),fingerprint=fingerprintOf(input.fingerprint,'fingerprint');
  if(!OPS_APPROVAL_DECISIONS.includes(input.decision))invalid('decision');
  let choiceIndex=null;
  if(input.decision==='choose'){if(!Number.isSafeInteger(input.choiceIndex))invalid('choiceIndex');choiceIndex=input.choiceIndex;}
  else if(input.choiceIndex!==undefined&&input.choiceIndex!==null)invalid('choiceIndex');
  const feedback=input.feedback===undefined||input.feedback===null?'':text(input.feedback,OPS_APPROVAL_LIMITS.feedback,'feedback').trim();
  return {id,fingerprint,decision:input.decision,choiceIndex,feedback};
}

export function createOpsApprovalsService({store,clock=()=>Date.now()}){
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw opsApprovalError('서버 시각을 읽지 못했어요.',500,'SYNK_OPS_CLOCK');return ms;};
  function admin(user){
    if(!user)throw opsApprovalError('먼저 로그인해 주세요.',401,'SYNK_OPS_LOGIN');
    if(user.role!=='admin')throw opsApprovalError('관리자만 볼 수 있어요.',403,'SYNK_OPS_ADMIN');
    return user;
  }
  const snapshotDoc=()=>{const doc=store.get(OPS_APPROVAL_KINDS.snapshot,SNAPSHOT_ID);return plain(doc)&&Array.isArray(doc.items)?doc:null;};
  const decisions=()=>store.all(OPS_APPROVAL_KINDS.decisions).filter(plain);
  const metaDoc=()=>{
    const doc=store.get(OPS_APPROVAL_KINDS.meta,META_ID);
    const acked=Array.isArray(doc?.acked)?doc.acked.filter(entry=>plain(entry)&&typeof entry.decisionId==='string'):[];
    return {ackIds:acked.map(entry=>entry.decisionId),acked};
  };
  const revisionOf=doc=>Number.isSafeInteger(doc?.revision)&&doc.revision>0?doc.revision:null;

  // 한 줄을 화면 꼴로 만든다. 아직 PC가 가져가지 않은 결정이 있으면 붙이고, PC가 받아 간 결정이 있으면 받았다고 표시한다.
  function viewItem(item,pending,acked){
    const out={...item,pendingDecision:null,pcReceived:false};
    if(pending)out.pendingDecision={decisionId:pending.decisionId,decision:pending.decision,choiceIndex:pending.choiceIndex??null,
      feedback:pending.feedback||'',decidedAt:pending.decidedAt,decidedBy:pending.decidedBy,canCancel:!pending.dispatchedAt};
    else if(item.status==='pending'&&acked.some(entry=>entry.id===item.id&&entry.fingerprint===item.fingerprint))out.pcReceived=true;
    return out;
  }
  function viewItems(doc){
    if(!doc)return [];
    const open=new Map(decisions().map(entry=>[entry.id,entry])),{acked}=metaDoc();
    return doc.items.map(item=>{const pending=open.get(item.id);return viewItem(item,pending&&pending.fingerprint===item.fingerprint?pending:null,acked);});
  }
  function countsOf(items){
    const byKind=Object.fromEntries(OPS_APPROVAL_ITEM_KINDS.map(kind=>[kind,0]));
    const counts={total:items.length,pending:0,waitingPc:0,active:0,done:0,byKind};
    for(const item of items){
      byKind[item.kind]=(byKind[item.kind]||0)+1;
      if(item.status==='pending'){if(item.pendingDecision||item.pcReceived)counts.waitingPc++;else counts.pending++;}
      else if(OPS_APPROVAL_ACTIVE.includes(item.status))counts.active++;
      else counts.done++;
    }
    return counts;
  }
  const decisionOut=entry=>({decisionId:entry.decisionId,id:entry.id,kind:entry.kind,fingerprint:entry.fingerprint,decision:entry.decision,
    choiceIndex:entry.choiceIndex??null,feedback:entry.feedback||'',decidedAt:entry.decidedAt,decidedBy:entry.decidedBy,decidedSource:'workspace'});

  // 판 밖에 남은 결정(고아). 시간만으로 지우지 않고, 관리자가 되돌리거나 PC가 무효를 확정해 돌려줄 때만 정리한다.
  const orphansOf=doc=>{const ids=new Set((doc?.items||[]).filter(plain).map(item=>item.id));return decisions().filter(entry=>!ids.has(entry.id));};

  function workspace(user){
    admin(user);
    const doc=snapshotDoc(),items=viewItems(doc);
    const orphanedDecisions=orphansOf(doc).sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt)))
      .map(entry=>({decisionId:entry.decisionId,id:entry.id,kind:entry.kind,title:entry.title||entry.id,decidedAt:entry.decidedAt,canCancel:!entry.dispatchedAt}));
    if(!doc)return {hasSnapshot:false,revision:null,syncedAt:null,generatedAt:null,channel:null,serverHandoff:[],counts:countsOf([]),items:[],orphanedDecisions};
    return {hasSnapshot:true,revision:revisionOf(doc),syncedAt:doc.syncedAt||null,generatedAt:doc.generatedAt||null,channel:doc.channel||null,
      serverHandoff:Array.isArray(doc.serverHandoff)?doc.serverHandoff:[],counts:countsOf(items),items,orphanedDecisions};
  }

  // PC가 부른다. 한 거래 안에서 1) 받은 ackIds를 기록하고 invalidAckIds와 함께 그 결정을 대기에서 지운다(older 요청도 늘 처리한다)
  // 2) 판이 더 이르면 판은 그대로 두고 3) 판을 저장할 때는 끝났거나 내용이 바뀐 줄의 결정만 정리한다(시간만으로는 지우지 않는다).
  // 응답은 저장된 판과 이번 요청 판 양쪽에서 같은 지문의 pending인 줄의 결정, 그리고 최신 판 밖에 남은 고아 결정 목록이다.
  function sync(user,input){
    admin(user);
    const now=nowMs(),snap=normalizeOpsApprovalSnapshot(input,{now}),syncedAt=new Date(now).toISOString();
    return store.transaction(()=>{
      const open=decisions(),meta=metaDoc();
      if(snap.ackIds.length){
        const ack=new Set(snap.ackIds),known=new Set(meta.ackIds);
        const acked=[...meta.acked];
        for(const decisionId of snap.ackIds){
          if(known.has(decisionId))continue;
          const found=open.find(entry=>entry.decisionId===decisionId);
          acked.push({decisionId,id:found?.id||null,fingerprint:found?.fingerprint||null,at:syncedAt});known.add(decisionId);
        }
        for(const entry of open)if(ack.has(entry.decisionId))store.remove(OPS_APPROVAL_KINDS.decisions,entry.id);
        store.put(OPS_APPROVAL_KINDS.meta,META_ID,{acked:acked.slice(-OPS_APPROVAL_LIMITS.ackKeep),updatedAt:syncedAt});
      }
      // 무효 확정 결정은 대기에서만 지운다. meta.acked에 넣지 않으므로 화면에 「PC가 받음」으로 뜨지 않고, 줄이 돌아오면 다시 결정할 수 있다.
      if(snap.invalidAckIds.length){
        const gone=new Set(snap.invalidAckIds),reqItems=new Map(snap.items.map(item=>[item.id,item]));
        // 이번 요청 판에 같은 지문의 pending 줄로 돌아와 있는 결정은 지난 회차의 무효 회신이 함께 올라와도 지우지 않는다(복원된 줄의 결정 보존).
        const restored=entry=>{const item=reqItems.get(entry.id);return !!item&&item.status==='pending'&&item.fingerprint===entry.fingerprint;};
        for(const entry of open)if(gone.has(entry.decisionId)&&!snap.ackIds.includes(entry.decisionId)&&!restored(entry))store.remove(OPS_APPROVAL_KINDS.decisions,entry.id);
      }
      const prev=snapshotDoc(),prevMs=opsApprovalInstant(prev?.generatedAt||'');
      let stored=false,reason='',revision=revisionOf(prev),at=prev?.syncedAt||null;
      // 같은 시각의 판도 덮어쓰지 않는다(엄격 단조 증가). PC는 직전 전송보다 최소 1ms 늦은 generatedAt을 보낸다.
      // older 판은 저장하지 않을 뿐 아니라 결정을 지우는 근거로도 쓰지 않는다.
      if(prev&&prevMs!==null&&prevMs>=snap.generatedMs)reason='older';
      else{
        revision=(revision||0)+1;at=syncedAt;stored=true;
        store.put(OPS_APPROVAL_KINDS.snapshot,SNAPSHOT_ID,{version:1,revision,generatedAt:snap.generatedAt,syncedAt,syncedBy:user.id,
          channel:snap.channel,serverHandoff:snap.serverHandoff,items:snap.items});
        const byId=new Map(snap.items.map(item=>[item.id,item]));
        // 판에 있는 줄이 끝났거나 내용이 바뀐 경우에만 결정을 지운다. 판에서 빠진 줄의 결정은 기간과 관계없이 보존한다
        // (PC가 상태 파일을 일시적으로 못 읽은 회차 등).
        for(const entry of decisions()){
          const item=byId.get(entry.id);
          if(item&&(item.status!=='pending'||item.fingerprint!==entry.fingerprint))store.remove(OPS_APPROVAL_KINDS.decisions,entry.id);
        }
      }
      // 내려보낼 결정은 지금 저장된 판과 이번 요청 판 양쪽에 같은 지문의 pending 줄로 있는 것뿐이다(older 요청도 같다).
      // 어느 한쪽에서라도 빠졌거나 다르면 보존만 하고 보내지 않는다(PC가 NOT_FOUND로 잘못 처리하거나 실행 안 된 결정이 잠기지 않게).
      // ACK 확인 전용 요청(pullDecisions:false)에는 아무 결정도 내려보내지 않고 dispatchedAt도 찍지 않는다(그 사이 새 결정은 되돌릴 수 있게 둔다).
      const saved=snapshotDoc(),savedById=new Map((saved?.items||[]).filter(plain).map(item=>[item.id,item]));
      const reqById=new Map(snap.items.map(item=>[item.id,item]));
      const deliverable=entry=>{
        const s=savedById.get(entry.id),r=reqById.get(entry.id);
        return !!s&&!!r&&s.status==='pending'&&r.status==='pending'&&s.fingerprint===entry.fingerprint&&r.fingerprint===entry.fingerprint;
      };
      let outgoing=[],orphanedDecisions=[];
      if(snap.pullDecisions){
        outgoing=decisions().filter(deliverable);
        // 이번 응답으로 내려가는 결정은 「PC에 전달됨」으로 표시한다. 그 뒤로는 되돌리기를 받지 않는다(PC가 이미 실행했을 수 있다).
        // ACK가 오기 전까지는 같은 결정을 계속 내려보낸다(응답 유실 대비 재전송).
        outgoing=outgoing.map(entry=>{
          if(entry.dispatchedAt)return entry;
          const marked={...entry,dispatchedAt:syncedAt};store.put(OPS_APPROVAL_KINDS.decisions,entry.id,marked);return marked;
        });
        // 최신 판을 저장한 회차에만 판 밖의 고아 결정을 알려 준다. PC는 로컬에서 무효를 확정한 것만 invalidAckIds로 돌려준다.
        // 고아 결정은 실어 보내지 않고 dispatchedAt도 찍지 않으므로 관리자는 여전히 되돌릴 수 있다.
        if(stored)orphanedDecisions=orphansOf(saved).sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt)))
          .map(entry=>({decisionId:entry.decisionId,id:entry.id,kind:entry.kind,fingerprint:entry.fingerprint,decidedAt:entry.decidedAt}));
      }
      const items=viewItems(saved);
      return {ok:true,stored,reason,revision,syncedAt:at,counts:countsOf(items),
        pendingDecisions:outgoing.sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt))).map(decisionOut),orphanedDecisions};
    });
  }

  function decide(user,input){
    admin(user);
    const want=decideInput(input);
    return store.transaction(()=>{
      const doc=snapshotDoc();
      if(!doc)throw opsApprovalError('아직 PC에서 올라온 승인 목록이 없어요.',409,'SYNK_OPS_NO_SNAPSHOT');
      const item=doc.items.find(entry=>entry.id===want.id);
      if(!item||item.fingerprint!==want.fingerprint)throw opsApprovalError('그 사이 내용이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.',409,'SYNK_OPS_ITEM_CHANGED');
      if(item.status!=='pending')throw opsApprovalError('이미 처리 중이거나 끝난 항목이에요.',409,'SYNK_OPS_NOT_PENDING');
      if(store.get(OPS_APPROVAL_KINDS.decisions,item.id))throw opsApprovalError('이미 결정한 항목이에요. 되돌린 뒤 다시 골라 주세요.',409,'SYNK_OPS_ALREADY_DECIDED');
      if(metaDoc().acked.some(entry=>entry.id===item.id&&entry.fingerprint===item.fingerprint))throw opsApprovalError('PC가 이미 결정을 받아 처리하고 있어요.',409,'SYNK_OPS_ALREADY_DECIDED');
      if(want.decision==='choose'){
        if(item.kind!=='preview-approval')invalid('decision');
        const choices=Array.isArray(item.meta?.choices)?item.meta.choices:[];
        if(!choices.some(choice=>choice.index===want.choiceIndex))invalid('choiceIndex');
      }
      if(want.decision==='approve'&&item.kind==='preview-approval'&&Array.isArray(item.meta?.choices)&&item.meta.choices.length>1)
        throw opsApprovalError('후보가 여럿인 시안은 후보를 직접 골라 주세요.',400,'SYNK_OPS_CHOICE_REQUIRED');
      // 줄이 판에서 빠져도 화면이 어떤 항목의 결정인지 알 수 있게 결정 당시 제목을 함께 둔다.
      const entry={decisionId:randomUUID(),id:item.id,kind:item.kind,title:item.title,fingerprint:item.fingerprint,decision:want.decision,choiceIndex:want.choiceIndex,
        feedback:want.feedback,decidedAt:new Date(nowMs()).toISOString(),decidedBy:user.id};
      store.put(OPS_APPROVAL_KINDS.decisions,item.id,entry);
      const view=viewItem(item,entry,[]);
      return {ok:true,decision:{...view.pendingDecision,id:item.id,fingerprint:item.fingerprint}};
    });
  }

  function cancel(user,input){
    admin(user);
    exactKeys(input,['id','decisionId'],['id','decisionId'],'body');
    const id=itemId(input.id,'id');
    if(typeof input.decisionId!=='string'||!UUID_RE.test(input.decisionId))invalid('decisionId');
    const decisionId=input.decisionId.toLowerCase();
    return store.transaction(()=>{
      if(metaDoc().ackIds.includes(decisionId))throw opsApprovalError('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.',409,'SYNK_OPS_RECEIVED');
      const found=store.get(OPS_APPROVAL_KINDS.decisions,id);
      if(found&&found.decisionId===decisionId&&found.dispatchedAt)throw opsApprovalError('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.',409,'SYNK_OPS_RECEIVED');
      if(!found||found.decisionId!==decisionId)throw opsApprovalError('되돌릴 결정이 없어요. 새로고침해 주세요.',409,'SYNK_OPS_NO_DECISION');
      store.remove(OPS_APPROVAL_KINDS.decisions,id);
      return {ok:true,cancelled:true};
    });
  }

  function badgeCount(user){
    admin(user);
    const doc=snapshotDoc();
    if(!doc)return {pending:0};
    return {pending:countsOf(viewItems(doc)).pending};
  }

  return {workspace,badgeCount,sync,decide,cancel};
}
