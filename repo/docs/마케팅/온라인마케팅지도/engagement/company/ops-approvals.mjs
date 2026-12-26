// 운영 승인함(2026-12-07, docs/설계_워크스페이스_운영승인함_20261207.md). 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인 네 가지
// 자동화의 승인 대기를 관리자 워크스페이스 한 화면에서 보고 결정한다. 회사 서버는 PC의 실행기에 직접 닿지 않는다.
// 12-12부터 홈페이지 문의 답장 초안(inquiry-reply, PC tools/문의답장)도 같은 판으로 온다. 승인하면 PC가 문의 접수의 직접 메일 보내기 경로로 보낸다.
// 12-14부터 영업 첫 연락 메일(sales-outreach, PC tools/영업자동화/lib/첫연락.mjs)도 온다(docs/마케팅/마케팅봇_첫연락_구현설계_20261214.md).
//   승인 결정을 만들 때 같은 거래에서 승인 기록(opsOutreachApprovals)을 남기고, PC가 보내 달라고 하면(sendOutreach) 그 기록의 지문 ·
//   받는 주소 해시 · 글 해시와 하루 상한을 모두 맞춘 요청만 회사 메일 중계(pulseMail.sendDirect)로 보낸다. 「모두 승인」은 decideBatch다.
// PC 도구(tools/워크스페이스승인동기.js)가 마스킹한 판(snapshot)을 sync로 올리고, 같은 응답으로 아직 가져가지 않은 결정(pendingDecisions)을 받는다.
// PC가 결정을 로컬에 멱등 기록하면 그 decisionId를 다음 sync의 ackIds로 돌려주고, 서버는 그때서야 대기 결정을 지운다(2단계 확정).
// 저장은 documents 표의 세 종류(opsApprovals, opsApprovalDecisions, opsApprovalMeta)뿐이라 스키마가 바뀌지 않는다.
// 5대 생산성(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md 기능 1 · 4) 확장:
//   - 시안 미리보기 파일 문서(opsApprovalMedia): { id, diskName, mimeType, byteSize, sha256, uploadedAt, uploadedBy, referencedAt, orphanedAt, deletedAt? }.
//     원본 로컬 파일 이름은 저장하지 않는다. 판의 meta.media[](최대 4건)와 choices[].mediaId가 이 id를 가리킨다.
//     파일은 백업 · 복원과 mediaCloud가 다루는 studio-media가 아니라 전용 캐시 폴더 <dataDir>/ops-approval-cache/studio-media에 둔다(GB2).
//     PC가 원본을 갖고 있어 언제든 다시 올릴 수 있는 캐시이므로 백업 목록(workspace-media.mjs)에 넣지 않는다.
//     판이 가리키지 않게 된 때 orphanedAt을 한 번 찍고, 그로부터 14일이 지나면 deletedAt을 찍고, 표식 24시간 뒤 문서와 파일을 지운다(GA5 · GB3).
//     sync 응답의 missingMediaIds[]는 이번 판이 가리키지만 서버에 없거나 표식이 찍혔거나 캐시 파일이 사라진 id다. PC는 캐시를 버리고 다시 올린다(GA4 · CA6).
//   - 상위 25% 후속 제안(hit-followup.mjs)을 주입하면 workspace는 그 후보를 순수 읽기로 합쳐 보여 주고(CA7),
//     decide · cancel은 hit:* 항목을 그 서비스로 넘기며, sync는 같은 ackIds로 확정하고 pendingDecisions에 함께 싣는다.
import {createHash,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

import {isWorkspaceOwner} from './workspace-owner.mjs';
import {checkQuote,editedMailHash,editedReply,quoteAmounts,quoteData,quoteGrants,quoteHash,sentByHand,shownMailHash} from './inquiry-quote.mjs';
import {textLanguage} from './inquiry-routing.mjs';
import {mailOutcome} from './pulse-mail.mjs';
import {quoteOutput,withQuoteLink} from './inquiry-quote-pdf.mjs';

export const OPS_APPROVAL_KINDS=Object.freeze({snapshot:'opsApprovals',decisions:'opsApprovalDecisions',meta:'opsApprovalMeta',media:'opsApprovalMedia',
  outreachApprovals:'opsOutreachApprovals',outreachSends:'opsOutreachSends'});
export const OPS_APPROVAL_LIMITS=Object.freeze({bytes:900*1024,items:200,ackIds:200,handoff:20,id:80,title:200,summary:500,detail:4500,
  label:40,url:1000,fingerprint:128,metaText:200,patchFiles:30,patchFile:300,choices:6,choiceName:120,choiceDescription:500,
  resultSummary:300,errorSummary:300,feedback:600,ackKeep:500,futureSkewMs:5*60000,count:1000000,
  media:4,mediaLabel:80,mediaBytes:25*1024*1024,mediaDocs:2000,mediaOrphanMs:14*86400000,mediaPurgeMs:24*3600000,mediaTouchMs:86400000});
export const OPS_APPROVAL_ITEM_KINDS=Object.freeze(['reels-dm','auto-patch','sales-followup','preview-approval','hit-followup','inquiry-reply','sales-outreach']);
// 항목이 있을 때만 세는 종류(예전 화면과 PC가 읽는 네 칸 꼴 byKind를 그대로 둔다).
const OPS_APPROVAL_COUNT_WHEN_PRESENT=Object.freeze(['hit-followup','inquiry-reply','sales-outreach']);
// 영업 첫 연락(12-14): 한 번에 승인하는 묶음 크기, 하루 상한(한국 날짜), 승인 기록 보관 기간
export const OPS_OUTREACH_LIMITS=Object.freeze({batch:50,dailyInitial:10,dailyTotal:30,approvalKeepMs:60*86400000,sendKeepMs:30*86400000,
  subject:150,body:4000,key:160,inFlightMs:10*60000});
export const OPS_OUTREACH_STAGES=Object.freeze(['initial','followup1','followup2']);
const OUTREACH_APPLIED=Object.freeze(['approved','executing','done','needs_reconciliation']);
const OUTREACH_KEY_RE=/^sales-outreach:[a-z0-9-]{1,40}:(initial|followup1|followup2):e\d{1,6}:([0-9a-f]{12})$/;
// 시안 미리보기 파일 형식. 영상 둘, 그림 둘(studio-media.mjs receiveStudioMedia가 매직 바이트와 확장자를 맞춰 본다).
export const OPS_APPROVAL_MEDIA_TYPES=Object.freeze({'image/png':'image','image/jpeg':'image','video/mp4':'video','video/webm':'video'});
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
const META_KEYS=['account','episode','keyword','brand','stage','daysSinceSent','patchFiles','checksPassed','choices','recommended','resultSummary','errorSummary','decidedSource','media','test','quote',
  'batch','nextOn','outreachStage','toHash','mailHash'];
const MEDIA_KEYS=['id','kind','mimeType','byteSize','label'];
const HANDOFF_KEYS=['job','applied24h','applied7d','already7d','conflict7d','rejected7d','pending','verdict','canDisableApp'];
const HANDOFF_COUNTS=['applied24h','applied7d','already7d','conflict7d','rejected7d','pending'];
const DECIDE_KEYS=['id','fingerprint','decision','choiceIndex','feedback','quoteAmounts','quoteProof','replyProof'];
// 줄바꿈과 탭만 허용하고 다른 제어 문자와 글 방향 뒤집기 문자는 받지 않는다.
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const ID_RE=/^[A-Za-z0-9._:/-]{1,80}$/;
// 전용 캐시 폴더(GB2). server.mjs가 opsApprovalRoutes에 넘기는 storeDirectory도 이 폴더다.
export const OPS_APPROVAL_MEDIA_ROOT='ops-approval-cache';
export const opsApprovalMediaRoot=dataDirectory=>join(dataDirectory,OPS_APPROVAL_MEDIA_ROOT);
export const opsApprovalMediaDirectory=dataDirectory=>join(opsApprovalMediaRoot(dataDirectory),'studio-media');
const DISK_NAME_RE=/^[a-f0-9-]{36}\.(?:mp4|webm|png|jpg)$/;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const OPS_APPROVAL_MEDIA_ID_RE=UUID_RE;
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
  if(raw.quote!==undefined)out.quote=quoteData(raw.quote);
  if(raw.daysSinceSent!==undefined)out.daysSinceSent=count(raw.daysSinceSent,`${field}.daysSinceSent`);
  if(raw.checksPassed!==undefined){if(typeof raw.checksPassed!=='boolean')invalid(`${field}.checksPassed`);out.checksPassed=raw.checksPassed;}
  // 12-12 문의 답장 시험 카드(기능 점검 문의로 만든 것): 승인해도 메일이 나가지 않는다는 표시
  if(raw.test!==undefined){if(typeof raw.test!=='boolean')invalid(`${field}.test`);out.test=raw.test;}
  // 12-14 영업 첫 연락: 묶음 날 · 다음 따라갈 날(YYYY-MM-DD), 단계 코드, 받는 주소 해시(16자), 보낼 글 해시(64자)
  for(const key of ['batch','nextOn'])if(raw[key]!==undefined){if(typeof raw[key]!=='string'||!/^\d{4}-\d\d-\d\d$/.test(raw[key]))invalid(`${field}.${key}`);out[key]=raw[key];}
  if(raw.outreachStage!==undefined){if(!OPS_OUTREACH_STAGES.includes(raw.outreachStage))invalid(`${field}.outreachStage`);out.outreachStage=raw.outreachStage;}
  if(raw.toHash!==undefined){if(typeof raw.toHash!=='string'||!/^[0-9a-f]{16}$/.test(raw.toHash))invalid(`${field}.toHash`);out.toHash=raw.toHash;}
  if(raw.mailHash!==undefined){if(typeof raw.mailHash!=='string'||!/^[0-9a-f]{64}$/.test(raw.mailHash))invalid(`${field}.mailHash`);out.mailHash=raw.mailHash;}
  if(raw.resultSummary!==undefined)out.resultSummary=text(raw.resultSummary,OPS_APPROVAL_LIMITS.resultSummary,`${field}.resultSummary`);
  if(raw.errorSummary!==undefined)out.errorSummary=text(raw.errorSummary,OPS_APPROVAL_LIMITS.errorSummary,`${field}.errorSummary`);
  if(raw.patchFiles!==undefined){
    if(!Array.isArray(raw.patchFiles)||raw.patchFiles.length>OPS_APPROVAL_LIMITS.patchFiles)invalid(`${field}.patchFiles`);
    out.patchFiles=raw.patchFiles.map((file,i)=>text(file,OPS_APPROVAL_LIMITS.patchFile,`${field}.patchFiles[${i}]`,{lines:false,required:true}));
  }
  if(raw.media!==undefined){
    if(!Array.isArray(raw.media)||raw.media.length>OPS_APPROVAL_LIMITS.media)invalid(`${field}.media`);
    const seen=new Set();
    out.media=raw.media.map((media,i)=>{
      const at=`${field}.media[${i}]`;
      exactKeys(media,MEDIA_KEYS,['id','kind','mimeType'],at);
      if(typeof media.id!=='string'||!UUID_RE.test(media.id))invalid(`${at}.id`);
      const id=media.id.toLowerCase();
      if(seen.has(id))invalid(`${at}.id`);
      seen.add(id);
      if(!Object.hasOwn(OPS_APPROVAL_MEDIA_TYPES,media.mimeType))invalid(`${at}.mimeType`);
      if(OPS_APPROVAL_MEDIA_TYPES[media.mimeType]!==media.kind)invalid(`${at}.kind`);
      const row={id,kind:media.kind,mimeType:media.mimeType};
      if(media.byteSize!==undefined){if(!Number.isSafeInteger(media.byteSize)||media.byteSize<1||media.byteSize>OPS_APPROVAL_LIMITS.mediaBytes)invalid(`${at}.byteSize`);row.byteSize=media.byteSize;}
      // 이름표는 PC가 보낸 글을 꼴(80자 이하, 제어 문자 · 줄바꿈 없음)만 보고, 저장 · 응답에는 늘 서버가 만든 중립 이름표를 싣는다(r4, GA2 · GA8).
      // 파일 이름 · 인명 같은 자유 글은 어디에도 남지 않고, 확장자처럼 보이는 글 때문에 판 전체가 거절되지도 않는다.
      if(media.label!==undefined)text(media.label,OPS_APPROVAL_LIMITS.mediaLabel,`${at}.label`,{lines:false});
      row.label=`시안 ${i+1}`;
      return row;
    });
  }
  if(raw.choices!==undefined){
    if(!Array.isArray(raw.choices)||raw.choices.length>OPS_APPROVAL_LIMITS.choices)invalid(`${field}.choices`);
    const seen=new Set(),mediaIds=new Set((out.media||[]).map(media=>media.id));
    out.choices=raw.choices.map((choice,i)=>{
      const at=`${field}.choices[${i}]`;
      exactKeys(choice,['index','name','description','mediaId'],['index','name'],at);
      if(!Number.isSafeInteger(choice.index)||choice.index<0||choice.index>99||seen.has(choice.index))invalid(`${at}.index`);
      seen.add(choice.index);
      const row={index:choice.index,name:text(choice.name,OPS_APPROVAL_LIMITS.choiceName,`${at}.name`,{lines:false,required:true}),
        description:optionalText(choice.description,OPS_APPROVAL_LIMITS.choiceDescription,`${at}.description`)};
      // 후보별 미리보기는 같은 줄의 meta.media 가운데 하나를 가리켜야 한다.
      if(choice.mediaId!==undefined){
        if(typeof choice.mediaId!=='string'||!UUID_RE.test(choice.mediaId)||!mediaIds.has(choice.mediaId.toLowerCase()))invalid(`${at}.mediaId`);
        row.mediaId=choice.mediaId.toLowerCase();
      }
      return row;
    });
  }
  return out;
}

export function opsApprovalItem(raw,index=0){
  const field=`items[${index}]`;
  exactKeys(raw,ITEM_KEYS,['id','kind','title','status','fingerprint'],field);
  if(!OPS_APPROVAL_ITEM_KINDS.includes(raw.kind))invalid(field+'.kind');
  if(!OPS_APPROVAL_STATUSES.includes(raw.status))invalid(field+'.status');
  if(raw.meta?.quote!==undefined||String(raw.fingerprint).startsWith('iq4:')){
    if(raw.kind!=='inquiry-reply'||raw.meta?.test)invalid(field+'.quote');
    checkQuote(raw.fingerprint,raw.meta?.quote);
  }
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
  const items=input.items.map((raw,i)=>{
    const item=opsApprovalItem(raw,i);
    if(ids.has(item.id))invalid(`items[${i}].id`);
    // 상위 25% 후속 제안(hit:*)은 회사 서버(hit-followup.mjs)가 가진다. PC 판에는 싣지 않는다(소유권 충돌 차단, A3).
    if(item.kind==='hit-followup')invalid(`items[${i}].kind`);
    if(item.id.startsWith('hit:'))invalid(`items[${i}].id`);
    ids.add(item.id);return item;
  });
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
  if(['quoteProof','quoteAmounts','replyProof'].some(key=>input[key]!==undefined)&&(!fingerprint.startsWith('iq4:')||input.decision!=='approve'))invalid('quoteAmounts');
  return {id,fingerprint,decision:input.decision,choiceIndex,feedback};
}

// mediaDirectory: 시안 캐시 파일 폴더(<dataDir>/ops-approval-cache/studio-media). 주면 sync가 파일이 실제로 있는지 보고(없으면 missingMediaIds),
// 정리한 문서의 파일을 지운다(purgeMediaFiles). 주지 않으면 store.directory 기준 같은 자리를 쓰되, 그 폴더가 있을 때만 파일을 본다
// (파일 없이 saveMedia만 부르는 단위 시험이 깨지지 않게).
// pulseMail: 회사 메일 중계(pulse-mail.mjs). 영업 첫 연락 보내기(sendOutreach)만 쓴다. 없으면 보내기는 꺼진 것으로 답한다.
export function createOpsApprovalsService({store,clock=()=>Date.now(),hitFollowup=null,mediaDirectory=null,quoteAcceptances=null,pulseMail=null}){
  const explicitMediaDir=typeof mediaDirectory==='string'&&mediaDirectory?mediaDirectory:null;
  const fallbackMediaDir=typeof store?.directory==='string'&&store.directory?opsApprovalMediaDirectory(store.directory):null;
  // 파일 존재를 볼 폴더. 명시했거나 기본 폴더가 실제로 있을 때만 본다.
  const mediaDirForCheck=()=>explicitMediaDir||(fallbackMediaDir&&existsSync(fallbackMediaDir)?fallbackMediaDir:null);
  const mediaDir=explicitMediaDir||fallbackMediaDir;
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
    const out={...item,pendingDecision:null,pcReceived:false},got=acked.find(entry=>entry.id===item.id&&entry.fingerprint===item.fingerprint);
    if(pending)out.pendingDecision={decisionId:pending.decisionId,decision:pending.decision,choiceIndex:pending.choiceIndex??null,
      ...(pending.quoteAmounts?{quoteAmounts:pending.quoteAmounts}:{}),...(pending.quoteReply?{quoteReply:pending.quoteReply}:{}),
      feedback:pending.feedback||'',decidedAt:pending.decidedAt,decidedBy:pending.decidedBy,canCancel:!pending.dispatchedAt&&!pending.byHand};
    else if(item.status==='pending'&&got)out.pcReceived=true;
    // 사람이 직접 보낸 답장의 카드는 PC가 정리한 뒤에도 「건너뜀」과 갈라 보인다
    if((pending||got)?.byHand)out.sentByHand=true;
    return out;
  }
  function viewItems(doc){
    if(!doc)return [];
    const open=new Map(decisions().map(entry=>[entry.id,entry])),{acked}=metaDoc();
    return doc.items.map(item=>{const pending=open.get(item.id);return viewItem(item,pending&&pending.fingerprint===item.fingerprint?pending:null,acked);});
  }
  function countsOf(items){
    // 상위 25% 후속 제안(hit-followup)과 문의 답장(inquiry-reply)은 항목이 있을 때만 센다(예전 화면과 PC가 읽는 네 칸 꼴을 그대로 둔다).
    const byKind=Object.fromEntries(OPS_APPROVAL_ITEM_KINDS.filter(kind=>!OPS_APPROVAL_COUNT_WHEN_PRESENT.includes(kind)).map(kind=>[kind,0]));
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

  // ── 영업 첫 연락(12-14) 승인 기록과 보낸 열쇠 ──
  // 승인 기록은 승인 결정을 만든 거래에서 생기고(decide · decideBatch), 결정을 되돌리거나 PC가 무효로 돌려주거나 판의 줄이 바뀌면 지운다.
  // PC가 받아 간 뒤에도 남아 보내기(sendOutreach)의 근거가 되고, 60일이 지나면 sync가 정리한다.
  const outreachRecord=id=>{const doc=typeof id==='string'?store.get(OPS_APPROVAL_KINDS.outreachApprovals,id):null;return plain(doc)&&typeof doc.decisionId==='string'?doc:null;};
  const dropOutreachRecord=(id,decisionId)=>{const doc=outreachRecord(id);if(doc&&doc.decisionId===decisionId)store.remove(OPS_APPROVAL_KINDS.outreachApprovals,id);};
  // 카드 상세에서 보낼 글을 꺼낸다. PC 실행기의 카드글 꼴은 「…\n\n제목\n<제목 한 줄>\n\n본문\n<본문 끝까지>」다.
  // 승인하는 사람이 읽은 제목 칸과 본문 칸 전체가 곧 보낼 글이다(일부만 보내는 요청을 막는다, 12-14 GPT GA1).
  function outreachLetter(detail){
    if(typeof detail!=='string')return null;
    const head='\n\n제목\n',mid='\n\n본문\n',at=detail.indexOf(head);
    if(at<0)return null;
    const start=at+head.length,end=detail.indexOf('\n',start);
    if(end<0||detail.slice(end,end+mid.length)!==mid)return null;
    const subject=detail.slice(start,end),body=detail.slice(end+mid.length);
    return subject&&body?{subject,body}:null;
  }
  const letterHash=letter=>createHash('sha256').update(`${letter.subject}\u0000${letter.body}`,'utf8').digest('hex');
  function outreachReady(item){
    const m=item.meta||{};
    if(!OPS_OUTREACH_STAGES.includes(m.outreachStage)||!/^[0-9a-f]{16}$/.test(m.toHash||'')||!/^[0-9a-f]{64}$/.test(m.mailHash||'')||!item.detail)
      throw opsApprovalError('보낼 메일 정보가 빠진 카드예요. PC가 다시 올린 뒤 승인해 주세요.',409,'SYNK_OPS_OUTREACH_INCOMPLETE');
    // 카드에 보인 제목과 본문 전체의 해시가 카드가 말하는 글 해시와 같아야 승인한다
    const letter=outreachLetter(item.detail);
    if(!letter||letterHash(letter)!==m.mailHash)
      throw opsApprovalError('카드에 보인 글과 보낼 글이 맞지 않아요. PC가 다시 올린 뒤 승인해 주세요.',409,'SYNK_OPS_OUTREACH_INCOMPLETE');
  }
  const putOutreachRecord=(item,entry)=>store.put(OPS_APPROVAL_KINDS.outreachApprovals,item.id,{id:item.id,decisionId:entry.decisionId,fingerprint:item.fingerprint,
    toHash:item.meta.toHash,mailHash:item.meta.mailHash,stage:item.meta.outreachStage,detail:item.detail,decidedAt:entry.decidedAt,decidedBy:entry.decidedBy,usedKey:null});
  function pruneOutreach(now){
    for(const doc of store.all(OPS_APPROVAL_KINDS.outreachApprovals)){
      if(!plain(doc)||typeof doc.id!=='string')continue;
      const at=opsApprovalInstant(doc.decidedAt||'');
      if(at===null||now-at>OPS_OUTREACH_LIMITS.approvalKeepMs)store.remove(OPS_APPROVAL_KINDS.outreachApprovals,doc.id);
    }
    for(const row of store.all(OPS_APPROVAL_KINDS.outreachSends)){
      if(!plain(row)||typeof row.key!=='string')continue;
      const at=opsApprovalInstant(row.calledAt||'');
      if(at===null||now-at>OPS_OUTREACH_LIMITS.sendKeepMs)store.remove(OPS_APPROVAL_KINDS.outreachSends,row.key);
    }
  }

  // 판 밖에 남은 결정(고아). 시간만으로 지우지 않고, 관리자가 되돌리거나 PC가 무효를 확정해 돌려줄 때만 정리한다.
  const orphansOf=doc=>{const ids=new Set((doc?.items||[]).filter(plain).map(item=>item.id));return decisions().filter(entry=>!ids.has(entry.id));};

  // 상위 25% 후속 제안 항목(순수 읽기, CA7). 판에 같은 id가 있으면 판을 따른다. 성과 학습이 실패해도 운영 승인함은 열린다.
  const ownsHit=id=>!!hitFollowup&&typeof hitFollowup.owns==='function'&&hitFollowup.owns(id);
  // 성과 계산이 실패해 저장본으로만 보여 준 경우도 error:true로 알린다(GA12 · A2, workspaceResult).
  function hitItems(user,doc){
    if(!hitFollowup)return {items:[],error:false};
    const taken=new Set((doc?.items||[]).filter(plain).map(item=>item.id));
    try{
      const result=typeof hitFollowup.workspaceResult==='function'?hitFollowup.workspaceResult(user):{items:hitFollowup.workspaceItems(user),error:false};
      return {items:(Array.isArray(result?.items)?result.items:[]).filter(item=>plain(item)&&!taken.has(item.id)),error:result?.error===true};
    }catch(error){if(error?.status===401||error?.status===403)throw error;return {items:[],error:true};}
  }

  function workspace(user){
    admin(user);
    const doc=snapshotDoc(),hits=hitItems(user,doc),items=[...viewItems(doc),...hits.items];
    // 사람이 직접 보내 닫은 결정은 되돌릴 것도 기다릴 것도 없어 이 목록에 싣지 않는다
    const orphanedDecisions=orphansOf(doc).filter(entry=>!entry.byHand).sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt)))
      .map(entry=>({decisionId:entry.decisionId,id:entry.id,kind:entry.kind,title:entry.title||entry.id,decidedAt:entry.decidedAt,canCancel:!entry.dispatchedAt}));
    const extra={hitFollowup:{enabled:!!hitFollowup,error:hits.error}};
    if(quoteAcceptances&&isWorkspaceOwner(store,user)){
      try{extra.quoteAcceptances=quoteAcceptances(user);}
      catch{extra.quoteAcceptances={items:[],total:0,error:true};}
    }
    if(!doc)return {hasSnapshot:false,revision:null,syncedAt:null,generatedAt:null,channel:null,serverHandoff:[],counts:countsOf(items),items,orphanedDecisions,...extra};
    return {hasSnapshot:true,revision:revisionOf(doc),syncedAt:doc.syncedAt||null,generatedAt:doc.generatedAt||null,channel:doc.channel||null,
      serverHandoff:Array.isArray(doc.serverHandoff)?doc.serverHandoff:[],counts:countsOf(items),items,orphanedDecisions,...extra};
  }

  // ── 시안 미리보기 파일(opsApprovalMedia) ──
  const mediaDocs=()=>store.all(OPS_APPROVAL_KINDS.media).filter(doc=>plain(doc)&&typeof doc.id==='string');
  const mediaOut=doc=>({id:doc.id,kind:OPS_APPROVAL_MEDIA_TYPES[doc.mimeType]||'image',mimeType:doc.mimeType,byteSize:doc.byteSize,url:`/api/ops-approvals/media/${doc.id}`});
  // 올린 파일을 문서로 남긴다(쓰기 경로: POST /api/ops-approvals/media, 파일을 studio-media에 옮긴 뒤).
  function saveMedia(user,metadata){
    admin(user);
    if(!plain(metadata)||typeof metadata.id!=='string'||!UUID_RE.test(metadata.id))invalid('media.id');
    if(!Object.hasOwn(OPS_APPROVAL_MEDIA_TYPES,metadata.mimeType))invalid('media.mimeType');
    if(!Number.isSafeInteger(metadata.byteSize)||metadata.byteSize<1||metadata.byteSize>OPS_APPROVAL_LIMITS.mediaBytes)
      throw opsApprovalError('시안 파일은 25MB 이하만 올릴 수 있어요.',413,'SYNK_OPS_MEDIA_TOO_LARGE');
    if(typeof metadata.diskName!=='string'||!/^[a-f0-9-]{36}\.(?:mp4|webm|png|jpg)$/.test(metadata.diskName))invalid('media.diskName');
    if(metadata.sha256!==undefined&&(typeof metadata.sha256!=='string'||!/^[0-9a-f]{64}$/.test(metadata.sha256)))invalid('media.sha256');
    return store.transaction(()=>{
      if(mediaDocs().filter(doc=>!doc.deletedAt).length>=OPS_APPROVAL_LIMITS.mediaDocs)
        throw opsApprovalError('보관 중인 시안 파일이 너무 많아요. 오래된 승인 항목을 정리한 뒤 다시 올려 주세요.',409,'SYNK_OPS_MEDIA_FULL');
      const id=metadata.id.toLowerCase(),at=new Date(nowMs()).toISOString();
      const doc={id,diskName:metadata.diskName,mimeType:metadata.mimeType,byteSize:metadata.byteSize,...(metadata.sha256?{sha256:metadata.sha256}:{}),
        uploadedAt:at,uploadedBy:user.id,referencedAt:null,orphanedAt:null};
      store.put(OPS_APPROVAL_KINDS.media,id,doc);
      return {ok:true,media:mediaOut(doc)};
    });
  }
  // 내려줄 파일 문서(표식이 찍힌 파일은 없는 것으로 본다). 순수 읽기.
  function getMedia(user,id){
    admin(user);
    if(typeof id!=='string'||!UUID_RE.test(id))return null;
    const doc=store.get(OPS_APPROVAL_KINDS.media,id.toLowerCase());
    return plain(doc)&&!doc.deletedAt&&typeof doc.diskName==='string'&&Object.hasOwn(OPS_APPROVAL_MEDIA_TYPES,doc.mimeType)?doc:null;
  }
  const mediaIdsOf=items=>{
    const ids=new Set();
    for(const item of items||[]){
      if(!plain(item?.meta))continue;
      for(const media of Array.isArray(item.meta.media)?item.meta.media:[])if(typeof media?.id==='string')ids.add(media.id.toLowerCase());
    }
    return ids;
  };
  // 3단계 고아 정리(GA5). 거래 안에서만 부른다.
  //   1) 지금 판이 가리키는 파일은 referencedAt을 하루에 한 번만 새로 찍고 orphanedAt을 비운다.
  //   2) 가리키지 않는 파일은 orphanedAt이 비어 있으면 그때(at)를 찍기만 한다(아직 deletedAt을 찍지 않는다).
  //   3) orphanedAt에서 14일이 지나면 deletedAt을 찍는다. 표식 24시간이 지난 문서는 지울 대상({ id, diskName })으로 돌려준다(GB3 · GA11).
  // 문서는 여기서 지우지 않는다. 거래가 끝난 뒤 purgeMedia가 파일을 지우고(ENOENT는 성공), 지운 것만 confirmMediaPurged로 문서를 정리한다.
  // 파일 삭제가 잠깐 실패하면 문서가 남아 다음 sync에서 다시 시도한다. 꼴이 틀린 diskName(지울 파일이 없음)은 문서만 정리한다.
  // 표식 뒤 판이 다시 가리켜도 되살리지 않는다(missingMediaIds로 PC가 새로 올린다).
  const purgeDue=(doc,now)=>{const gone=Date.parse(doc?.deletedAt||'');return Number.isFinite(gone)&&now-gone>=OPS_APPROVAL_LIMITS.mediaPurgeMs;};
  function pruneOrphanMedia(referenced,now=nowMs()){
    const at=new Date(now).toISOString(),orphaned=[],marked=[],purged=[],purgedDiskNames=[],purgeQueue=[];
    for(const doc of mediaDocs()){
      if(doc.deletedAt){
        if(purgeDue(doc,now)){
          if(typeof doc.diskName==='string'&&DISK_NAME_RE.test(doc.diskName)){purgeQueue.push({id:doc.id,diskName:doc.diskName});purgedDiskNames.push(doc.diskName);}
          else{store.remove(OPS_APPROVAL_KINDS.media,doc.id);purged.push(doc.id);}
        }
        continue;
      }
      if(referenced.has(doc.id)){
        const seen=Date.parse(doc.referencedAt||'');
        if(!Number.isFinite(seen)||now-seen>=OPS_APPROVAL_LIMITS.mediaTouchMs||doc.orphanedAt)store.put(OPS_APPROVAL_KINDS.media,doc.id,{...doc,referencedAt:at,orphanedAt:null});
        continue;
      }
      const since=Date.parse(doc.orphanedAt||'');
      if(!Number.isFinite(since)){store.put(OPS_APPROVAL_KINDS.media,doc.id,{...doc,orphanedAt:at});orphaned.push(doc.id);continue;}
      if(now-since>=OPS_APPROVAL_LIMITS.mediaOrphanMs){store.put(OPS_APPROVAL_KINDS.media,doc.id,{...doc,deletedAt:at});marked.push(doc.id);}
    }
    return {orphaned,marked,purged,purgedDiskNames,purgeQueue};
  }
  // 파일을 지운(또는 이미 없던) 시안 문서만 정리한다(GA11). 그 사이 표식이 풀렸거나 아직 24시간이 안 된 문서는 건드리지 않는다.
  function confirmMediaPurged(ids){
    const list=(Array.isArray(ids)?ids:[]).filter(id=>typeof id==='string'&&UUID_RE.test(id)).map(id=>id.toLowerCase());
    if(!list.length)return {removed:[]};
    return store.transaction(()=>{
      const now=nowMs(),removed=[];
      for(const id of new Set(list)){
        const doc=store.get(OPS_APPROVAL_KINDS.media,id);
        if(!plain(doc)||!doc.deletedAt||!purgeDue(doc,now))continue;
        store.remove(OPS_APPROVAL_KINDS.media,id);removed.push(id);
      }
      return {removed};
    });
  }
  // sync가 돌려준 지울 대상({ id, diskName })의 파일을 지우고, 지운 것(ENOENT 포함)만 문서를 정리한다(GA11).
  // 실패한 파일의 문서는 남아 다음 sync에서 다시 시도한다. unlink는 시험에서 실패를 흉내 내려고 바꿔 끼울 수 있다.
  async function purgeMedia(entries,{unlink=null}={}){
    const remove=unlink||(await import('node:fs/promises')).unlink;
    const done=[];let removed=0,failed=0;
    for(const entry of Array.isArray(entries)?entries:[]){
      if(!plain(entry)||typeof entry.id!=='string'||typeof entry.diskName!=='string'||!DISK_NAME_RE.test(entry.diskName))continue;
      // 캐시 폴더가 없는 서비스(파일 없이 문서만 쓰는 구성)는 지울 파일이 없으니 문서만 정리한다.
      if(!mediaDir){done.push(entry.id);continue;}
      try{await remove(join(mediaDir,entry.diskName));removed++;done.push(entry.id);}
      catch(error){if(error?.code==='ENOENT')done.push(entry.id);else failed++;}
    }
    const confirmed=done.length?confirmMediaPurged(done).removed:[];
    return {removed,failed,purged:confirmed};
  }
  // 거래가 커밋된 뒤 정리한 문서의 캐시 파일을 지운다(GB3). 없는 파일(ENOENT)은 넘긴다. 다른 오류도 응답을 막지 않고 개수만 센다.
  async function purgeMediaFiles(diskNames){
    const {unlink}=await import('node:fs/promises');
    let removed=0,failed=0;
    if(!mediaDir)return {removed,failed};
    for(const name of Array.isArray(diskNames)?diskNames:[]){
      if(typeof name!=='string'||!DISK_NAME_RE.test(name))continue;
      try{await unlink(join(mediaDir,name));removed++;}
      catch(error){if(error?.code!=='ENOENT')failed++;}
    }
    return {removed,failed};
  }

  // 지금 성과에서 상위 25% 후보를 찾아 문서로 굳힌다(쓰기 경로: POST /api/ops-approvals/scan-hits).
  function scanHits(user,input){
    admin(user);
    if(input!==undefined&&input!==null)exactKeys(input,[],[],'body');
    if(!hitFollowup)throw opsApprovalError('상위 25% 후속 제안이 꺼져 있어요.',404,'SYNK_OPS_HIT_OFF');
    const result=hitFollowup.scan(user);
    return {ok:true,created:result.created,pending:result.pending};
  }

  // PC가 부른다. 한 거래 안에서 1) 받은 ackIds를 기록하고 invalidAckIds와 함께 그 결정을 대기에서 지운다(older 요청도 늘 처리한다)
  // 2) 판이 더 이르면 판은 그대로 두고 3) 판을 저장할 때는 끝났거나 내용이 바뀐 줄의 결정만 정리한다(시간만으로는 지우지 않는다).
  // 응답은 저장된 판과 이번 요청 판 양쪽에서 같은 지문의 pending인 줄의 결정, 그리고 최신 판 밖에 남은 고아 결정 목록이다.
  function sync(user,input){
    admin(user);
    const now=nowMs(),snap=normalizeOpsApprovalSnapshot(input,{now}),syncedAt=new Date(now).toISOString();
    let purgedDiskNames=[],purgeQueue=[];
    const result=store.transaction(()=>{
      const open=decisions(),meta=metaDoc();
      // 상위 25% 후속 제안 결정도 같은 ackIds · invalidAckIds로 확정한다(모르는 id는 그 서비스가 넘긴다).
      if(hitFollowup&&(snap.ackIds.length||snap.invalidAckIds.length))hitFollowup.applyAck(user,snap.ackIds,snap.invalidAckIds);
      if(snap.ackIds.length){
        const ack=new Set(snap.ackIds),known=new Set(meta.ackIds);
        const acked=[...meta.acked];
        for(const decisionId of snap.ackIds){
          if(known.has(decisionId))continue;
          const found=open.find(entry=>entry.decisionId===decisionId);
          acked.push({decisionId,id:found?.id||null,fingerprint:found?.fingerprint||null,at:syncedAt,...(found?.byHand?{byHand:true}:{})});known.add(decisionId);
        }
        for(const entry of open)if(ack.has(entry.decisionId))store.remove(OPS_APPROVAL_KINDS.decisions,entry.id);
        store.put(OPS_APPROVAL_KINDS.meta,META_ID,{acked:acked.slice(-OPS_APPROVAL_LIMITS.ackKeep),updatedAt:syncedAt});
      }
      // 무효 확정 결정은 대기에서만 지운다. meta.acked에 넣지 않으므로 화면에 「PC가 받음」으로 뜨지 않고, 줄이 돌아오면 다시 결정할 수 있다.
      if(snap.invalidAckIds.length){
        const gone=new Set(snap.invalidAckIds),reqItems=new Map(snap.items.map(item=>[item.id,item]));
        // 이번 요청 판에 같은 지문의 pending 줄로 돌아와 있는 결정은 지난 회차의 무효 회신이 함께 올라와도 지우지 않는다(복원된 줄의 결정 보존).
        const restored=entry=>{const item=reqItems.get(entry.id);return !!item&&item.status==='pending'&&item.fingerprint===entry.fingerprint;};
        for(const entry of open)if(gone.has(entry.decisionId)&&!snap.ackIds.includes(entry.decisionId)&&!restored(entry)){store.remove(OPS_APPROVAL_KINDS.decisions,entry.id);dropOutreachRecord(entry.id,entry.decisionId);}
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
          if(item&&(item.status!=='pending'||item.fingerprint!==entry.fingerprint)){
            store.remove(OPS_APPROVAL_KINDS.decisions,entry.id);
            // 같은 지문의 줄이 승인 뒤 상태로 넘어갔으면 PC가 이 승인을 이미 적은 것이다(받음 표시만 늦은 회차, 12-14 GPT GA2).
            // 보내기의 근거인 승인 기록은 남긴다. 지문이 바뀌었거나 거절 쪽으로 끝난 줄만 기록을 함께 지운다.
            const applied=entry.decision==='approve'&&item.fingerprint===entry.fingerprint&&OUTREACH_APPLIED.includes(item.status);
            if(!applied)dropOutreachRecord(entry.id,entry.decisionId);
          }
        }
        pruneOutreach(now);
        // 고쳐 승인한 견적 글은 보낼 때만 쓴다. 보내지 못한 채 두 주가 지난 승인에서는 그 글을 지운다(보낸 견적은 inquiry-acceptance.mjs가 보낼 때 지운다)
        for(const {reply,...grant} of store.all(quoteGrants))if(reply&&now-Date.parse(grant.dispatchedAt)>14*86400000)store.put(quoteGrants,grant.decisionId,grant);
        ({purgedDiskNames,purgeQueue}=pruneOrphanMedia(mediaIdsOf(snap.items),now));
      }
      // 이번 요청 판이 가리키지만 서버에 없거나 표식이 찍힌 파일(older 판이어도 알려 준다, GA4 · CA6).
      // 문서가 있어도 캐시 파일이 사라졌으면(복원 · 캐시 유실) 함께 알려 PC가 다시 올리게 한다(GB2).
      const checkDir=mediaDirForCheck();
      const missingMediaIds=[...mediaIdsOf(snap.items)].filter(id=>{
        const doc=store.get(OPS_APPROVAL_KINDS.media,id);
        if(!plain(doc)||!!doc.deletedAt)return true;
        return !!checkDir&&(typeof doc.diskName!=='string'||!DISK_NAME_RE.test(doc.diskName)||!existsSync(join(checkDir,doc.diskName)));
      }).sort();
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
          if(entry.quote&&entry.decision==='approve'){
            checkQuote(entry.fingerprint,entry.quote);
            quoteAmounts(entry.quote,entry.quoteAmounts);
            if(!entry.quoteProof||!entry.quoteMailHash||store.get(quoteGrants,entry.decisionId))invalid('quoteProof');
            // PC 수신 확인이 끝나면 원래 결정은 지워진다. 발송에 필요한 고정값은 결정 번호로 별도 보관한다.
            store.put(quoteGrants,entry.decisionId,{decisionId:entry.decisionId,decidedBy:entry.decidedBy,
              dispatchedAt:syncedAt,fingerprint:entry.fingerprint,quote:entry.quote,
              amounts:entry.quoteAmounts,proof:entry.quoteProof,mailHash:entry.quoteMailHash,...(entry.quoteReply?{reply:entry.quoteReply}:{})});
          }
          const marked={...entry,dispatchedAt:syncedAt};store.put(OPS_APPROVAL_KINDS.decisions,entry.id,marked);return marked;
        });
        // 최신 판을 저장한 회차에만 판 밖의 고아 결정을 알려 준다. PC는 로컬에서 무효를 확정한 것만 invalidAckIds로 돌려준다.
        // 고아 결정은 실어 보내지 않고 dispatchedAt도 찍지 않으므로 관리자는 여전히 되돌릴 수 있다.
        if(stored)orphanedDecisions=orphansOf(saved).sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt)))
          .map(entry=>({decisionId:entry.decisionId,id:entry.id,kind:entry.kind,fingerprint:entry.fingerprint,decidedAt:entry.decidedAt}));
      }
      // 상위 25% 후속 제안 결정은 판과 상관없이 ACK 전까지 계속 내려보낸다(PC가 entryId로 멱등 기록, 설계 기능 4).
      const hitOutgoing=snap.pullDecisions&&hitFollowup?hitFollowup.pendingDecisions(user,{markDispatched:true}):[];
      const items=viewItems(saved);
      return {ok:true,stored,reason,revision,syncedAt:at,counts:countsOf(items),
        pendingDecisions:[...outgoing.map(decisionOut),...hitOutgoing].sort((a,b)=>String(a.decidedAt).localeCompare(String(b.decidedAt))),orphanedDecisions,missingMediaIds};
    });
    // 지울 파일 이름은 응답에 싣지 않는다. 부른 쪽(라우트)이 커밋 뒤 purgeMedia로 지우도록 열거 불가 속성으로만 붙인다(GA11).
    Object.defineProperty(result,'purgedDiskNames',{value:purgedDiskNames,enumerable:false});
    Object.defineProperty(result,'purgeMedia',{value:purgeQueue,enumerable:false});
    return result;
  }

  const previews=new Map();
  function requireOwner(user){
    if(!isWorkspaceOwner(store,user))throw opsApprovalError('작업실 소유자만 견적을 확인하고 승인할 수 있어요.',403,'SYNK_QUOTE_OWNER');
  }
  const changedQuote=()=>opsApprovalError('최종 견적서와 답장을 다시 확인해 주세요.',409,'SYNK_QUOTE_CHANGED');
  async function quotePreview(user,input){
    admin(user);requireOwner(user);
    const keys=['id','fingerprint','quoteAmounts'];
    exactKeys(input,[...keys,'replyBody'],keys,'body');
    const id=itemId(input.id,'id'),fp=fingerprintOf(input.fingerprint,'fingerprint');
    const current=()=>{
      const item=snapshotDoc()?.items.find(r=>r.id===id&&r.fingerprint===fp);
      if(!item?.meta?.quote||item.kind!=='inquiry-reply'||item.status!=='pending'||item.meta.test||
        store.get(OPS_APPROVAL_KINDS.decisions,id)||metaDoc().acked.some(r=>r.id===id&&r.fingerprint===fp))throw changedQuote();
      return item;
    };
    const item=current(),out=await quoteOutput(fp,item.meta.quote,input.quoteAmounts);
    // 전용 주소가 실제로 들어가는 길이까지 승인 전에 검사한다. 답장 글을 고쳤으면 실제로 나갈 고친 글로 본다.
    const tail=withQuoteLink(out.appendix,'0'.repeat(64)),reply=editedReply(item.detail,input.replyBody,tail);
    const mailHash=shownMailHash(item.detail,reply===null?tail:'');
    if(reply!==null){
      // 명세까지 합쳐서만 재면 다른 말로 적은 짧은 글도 명세의 말로 읽히므로 답장 글을 먼저 따로 잰다
      const lang=item.meta.quote.lang,whole=textLanguage(reply+'\n\n'+out.appendix);
      if(!['','review',lang].includes(textLanguage(reply))||!['review',lang].includes(whole))
        throw opsApprovalError('답장 글을 견적서와 같은 말로 적어 주세요.',400,'SYNK_QUOTE_REPLY');
      if(whole==='review')throw opsApprovalError('글에 다른 말이 섞였거나 짧아 어느 말인지 가리지 못했어요. 다른 말로 적은 문장을 빼거나 조금 더 풀어 적어 주세요.',400,'SYNK_QUOTE_REPLY');
    }
    requireOwner(user);current();
    if(previews.size>=100)previews.delete(previews.keys().next().value);
    previews.set(out.quoteProof,{id,fp,mailHash,reply,user:user.id,amounts:out.quoteAmounts,expires:nowMs()+1800000});
    return {ok:true,pdfBase64:out.pdf.toString('base64'),filename:'SYNK-Quote.pdf',appendix:out.appendix,
      quoteAmounts:out.quoteAmounts,quoteProof:out.quoteProof,...(reply===null?{}:{replyBody:reply,replyProof:quoteHash(reply)})};
  }

  function decide(user,input){
    admin(user);
    const want=decideInput(input);
    if(ownsHit(want.id)){
      if(want.decision==='choose')invalid('decision');
      return hitFollowup.recordDecision(user,{id:want.id,fingerprint:want.fingerprint},{decision:want.decision,feedback:want.feedback});
    }
    return store.transaction(()=>{
      const doc=snapshotDoc();
      if(!doc)throw opsApprovalError('아직 PC에서 올라온 승인 목록이 없어요.',409,'SYNK_OPS_NO_SNAPSHOT');
      const item=doc.items.find(entry=>entry.id===want.id);
      if(!item||item.fingerprint!==want.fingerprint)throw opsApprovalError('그 사이 내용이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.',409,'SYNK_OPS_ITEM_CHANGED');
      if(item.status!=='pending')throw opsApprovalError('이미 처리 중이거나 끝난 항목이에요.',409,'SYNK_OPS_NOT_PENDING');
      if(store.get(OPS_APPROVAL_KINDS.decisions,item.id))throw opsApprovalError('이미 결정한 항목이에요. 되돌린 뒤 다시 골라 주세요.',409,'SYNK_OPS_ALREADY_DECIDED');
      if(metaDoc().acked.some(entry=>entry.id===item.id&&entry.fingerprint===item.fingerprint))throw opsApprovalError('PC가 이미 결정을 받아 처리하고 있어요.',409,'SYNK_OPS_ALREADY_DECIDED');
      // 「직접 보냄」은 메일이 실제로 나간 뒤 서버만 적는다(closeByHand)
      if(item.kind==='inquiry-reply'&&want.feedback===sentByHand)invalid('feedback');
      if(want.decision==='choose'){
        if(item.kind!=='preview-approval')invalid('decision');
        const choices=Array.isArray(item.meta?.choices)?item.meta.choices:[];
        if(!choices.some(choice=>choice.index===want.choiceIndex))invalid('choiceIndex');
      }
      if(want.decision==='approve'&&item.kind==='preview-approval'&&Array.isArray(item.meta?.choices)&&item.meta.choices.length>1)
        throw opsApprovalError('후보가 여럿인 시안은 후보를 직접 골라 주세요.',400,'SYNK_OPS_CHOICE_REQUIRED');
      const outreachApprove=want.decision==='approve'&&item.kind==='sales-outreach';
      if(outreachApprove)outreachReady(item);
      // 줄이 판에서 빠져도 화면이 어떤 항목의 결정인지 알 수 있게 결정 당시 제목을 함께 둔다.
      const entry={decisionId:randomUUID(),id:item.id,kind:item.kind,title:item.title,fingerprint:item.fingerprint,decision:want.decision,choiceIndex:want.choiceIndex,
        feedback:want.feedback,decidedAt:new Date(nowMs()).toISOString(),decidedBy:user.id};
      if(item.meta?.quote||item.fingerprint.startsWith('iq4:')){
        requireOwner(user);
        if(want.decision==='approve'){
          entry.quote=checkQuote(item.fingerprint,item.meta.quote);
          entry.quoteAmounts=quoteAmounts(entry.quote,input.quoteAmounts);
          entry.quoteMailHash=shownMailHash(item.detail);
          const view=previews.get(input.quoteProof);
          if(!view||view.mailHash!==entry.quoteMailHash||view.id!==item.id||view.fp!==item.fingerprint||view.user!==user.id||view.expires<=nowMs()||
            view.amounts.some((amount,i)=>amount!==entry.quoteAmounts[i])||
            input.replyProof!==(view.reply===null?undefined:quoteHash(view.reply)))throw changedQuote();
          entry.quoteProof=input.quoteProof;
          // 미리보기에서 본 고친 답장 글. 견적의 지문과 증명은 처음 글로 재고, 보낼 때 이 글을 쓴다(crm-hub-actions.mjs prepareQuote)
          if(view.reply!==null){entry.quoteReply=view.reply;entry.quoteMailHash=editedMailHash(entry.quoteMailHash,view.reply);}
          previews.delete(input.quoteProof);
        }
      }else if(input.quoteAmounts!==undefined||input.quoteProof!==undefined)invalid('quoteAmounts');
      store.put(OPS_APPROVAL_KINDS.decisions,item.id,entry);
      if(outreachApprove)putOutreachRecord(item,entry);
      const view=viewItem(item,entry,[]);
      return {ok:true,decision:{...view.pendingDecision,id:item.id,fingerprint:item.fingerprint}};
    });
  }

  // 사람이 직접 보낸 답장(2026-12-25): 메일이 나간 뒤 문의 답장 보내기(crm-hub-actions.mjs)가 부른다. 화면이나 PC가 부르는 길은 없다.
  // 그 카드를 「보내지 않기」로 닫되 까닭을 남겨, 같은 초안이 또 나가지 않고 PC가 처음 초안 곁에 실제로 나간 글을 적게 한다.
  // 승인했지만 PC가 아직 받아 가지 않은 결정은 이 결정으로 바꾼다. PC가 이미 받아 간 결정은 PC가 발송 기록을 보고 스스로 멈춘다.
  function closeByHand(user,{id,fingerprint}){
    admin(user);
    return store.transaction(()=>{
      const item=snapshotDoc()?.items.find(entry=>entry.id===id&&entry.fingerprint===fingerprint);
      if(!item||item.kind!=='inquiry-reply'||item.status!=='pending'||item.meta?.quote||item.meta?.test)return false;
      const open=store.get(OPS_APPROVAL_KINDS.decisions,id);
      if(open?.dispatchedAt||metaDoc().acked.some(entry=>entry.id===id&&entry.fingerprint===fingerprint))return false;
      store.put(OPS_APPROVAL_KINDS.decisions,id,{decisionId:randomUUID(),id,kind:item.kind,title:item.title,fingerprint,decision:'reject',choiceIndex:null,
        feedback:sentByHand,byHand:true,decidedAt:new Date(nowMs()).toISOString(),decidedBy:user.id});
      return true;
    });
  }

  // 「모두 승인」(12-14): 영업 첫 연락 카드 여럿을 한 거래로 승인한다. 지문이 바뀌었거나 대기가 아니거나 이미 결정했거나
  // PC가 받아 간 카드는 건너뛰고(까닭 코드와 함께 돌려준다) 나머지만 승인한다. 묶음 날이 달라도 함께 받는다.
  function decideBatch(user,input){
    admin(user);
    exactKeys(input,['kind','items'],['kind','items'],'body');
    if(input.kind!=='sales-outreach')invalid('kind');
    if(!Array.isArray(input.items)||!input.items.length||input.items.length>OPS_OUTREACH_LIMITS.batch)invalid('items');
    const wants=input.items.map((raw,i)=>{exactKeys(raw,['id','fingerprint'],['id','fingerprint'],`items[${i}]`);
      return {id:itemId(raw.id,`items[${i}].id`),fingerprint:fingerprintOf(raw.fingerprint,`items[${i}].fingerprint`)};});
    if(new Set(wants.map(want=>want.id)).size!==wants.length)invalid('items');
    return store.transaction(()=>{
      const doc=snapshotDoc();
      if(!doc)throw opsApprovalError('아직 PC에서 올라온 승인 목록이 없어요.',409,'SYNK_OPS_NO_SNAPSHOT');
      const byId=new Map(doc.items.map(item=>[item.id,item])),{acked}=metaDoc(),at=new Date(nowMs()).toISOString();
      const approved=[],skipped=[];
      for(const want of wants){
        const item=byId.get(want.id);
        let code='';
        if(!item||item.kind!=='sales-outreach'||item.fingerprint!==want.fingerprint)code='SYNK_OPS_ITEM_CHANGED';
        else if(item.status!=='pending')code='SYNK_OPS_NOT_PENDING';
        else if(store.get(OPS_APPROVAL_KINDS.decisions,item.id)||acked.some(entry=>entry.id===item.id&&entry.fingerprint===item.fingerprint))code='SYNK_OPS_ALREADY_DECIDED';
        else{try{outreachReady(item);}catch(error){code=error.code||'SYNK_OPS_OUTREACH_INCOMPLETE';}}
        if(code){skipped.push({id:want.id,code});continue;}
        const entry={decisionId:randomUUID(),id:item.id,kind:item.kind,title:item.title,fingerprint:item.fingerprint,decision:'approve',choiceIndex:null,
          feedback:'',decidedAt:at,decidedBy:user.id};
        store.put(OPS_APPROVAL_KINDS.decisions,item.id,entry);
        putOutreachRecord(item,entry);
        approved.push({...viewItem(item,entry,[]).pendingDecision,id:item.id,fingerprint:item.fingerprint});
      }
      return {ok:true,approved,skipped};
    });
  }

  // 영업 첫 연락 보내기(12-14, PC 실행기가 부른다). 승인 기록 · 지문 · 글 해시 · 받는 주소 해시 · 열쇠 · 하루 상한을 모두 맞춘 요청만
  // 회사 메일 중계로 보낸다. 결과 outcome: sent(보냄, 이미 보냄 포함) · not_sent(확실히 안 나감) · maybe(나갔는지 모름) · rejected(중계가 이 글을 거절).
  const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
  const kstDay=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
  const OUTREACH_SEND_KEYS=['approvalId','fingerprint','key','to','subject','body','confirmSend'];
  async function sendOutreach(user,input){
    admin(user);
    exactKeys(input,OUTREACH_SEND_KEYS,OUTREACH_SEND_KEYS,'body');
    if(input.confirmSend!==true)invalid('confirmSend');
    const approvalId=itemId(input.approvalId,'approvalId'),fingerprint=fingerprintOf(input.fingerprint,'fingerprint');
    if(typeof input.key!=='string'||input.key.length>OPS_OUTREACH_LIMITS.key)invalid('key');
    const keyMatch=OUTREACH_KEY_RE.exec(input.key);
    if(!keyMatch)invalid('key');
    const to=text(input.to,254,'to',{lines:false,required:true});
    if(!/^[^\s@,;<>"'()]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/.test(to))invalid('to');
    const subject=text(input.subject,OPS_OUTREACH_LIMITS.subject,'subject',{lines:false,required:true});
    if(!subject.startsWith('[SYNK] '))invalid('subject');
    const body=text(input.body,OPS_OUTREACH_LIMITS.body,'body',{required:true});
    const mailHash=sha(`${subject}\u0000${body}`),toHash=sha(to.toLowerCase()).slice(0,16);
    if(keyMatch[2]!==mailHash.slice(0,12))invalid('key');
    const now=nowMs(),day=kstDay(now),at=new Date(now).toISOString();
    const gate=store.transaction(()=>{
      const rec=outreachRecord(approvalId);
      if(!rec)throw opsApprovalError('승인 기록이 없는 메일이에요. 승인함에서 승인한 카드만 보낼 수 있어요.',409,'SYNK_OPS_OUTREACH_NOT_APPROVED');
      if(rec.fingerprint!==fingerprint||rec.stage!==keyMatch[1])throw opsApprovalError('승인한 카드와 보낼 메일이 달라요.',409,'SYNK_OPS_OUTREACH_MISMATCH');
      const shown=outreachLetter(rec.detail);
      if(rec.mailHash!==mailHash||!shown||shown.subject!==subject||shown.body!==body)
        throw opsApprovalError('승인한 글과 보낼 글이 달라요.',409,'SYNK_OPS_OUTREACH_MISMATCH');
      if(rec.toHash!==toHash)throw opsApprovalError('받는 주소가 승인한 카드와 달라요.',409,'SYNK_OPS_OUTREACH_MISMATCH');
      if(rec.usedKey&&rec.usedKey!==input.key)throw opsApprovalError('이 승인으로는 이미 다른 메일을 보냈어요.',409,'SYNK_OPS_OUTREACH_USED');
      // 보낸 표시는 승인 기록에도 남아 보내기 줄(30일)이 지워진 뒤에도 다시 보내지 않는다(12-14 카본 CA4)
      if(rec.sentAt&&rec.usedKey===input.key)return {already:true,sentAt:rec.sentAt};
      const rows=store.all(OPS_APPROVAL_KINDS.outreachSends).filter(row=>plain(row)&&typeof row.key==='string');
      const existing=rows.find(row=>row.key===input.key)||null;
      if(existing&&existing.approvalId!==approvalId)throw opsApprovalError('이 메일 열쇠는 다른 승인으로 쓰였어요.',409,'SYNK_OPS_OUTREACH_USED');
      if(existing?.outcome==='sent')return {already:true,sentAt:existing.sentAt||existing.calledAt};
      // 같은 열쇠를 지금 부르고 있으면(10분 안) 중계를 다시 부르지 않는다. 앞 호출이 나갔을 수도 있다(12-14 GPT GA3)
      const wasCalling=existing?.outcome==='calling';
      const calledMs=wasCalling?opsApprovalInstant(existing.calledAt||''):null;
      if(wasCalling&&calledMs!==null&&now-calledMs<OPS_OUTREACH_LIMITS.inFlightMs)return {inFlight:true};
      // 오늘(한국 날짜) 보냄 · 호출 중 · 나갔는지 모름으로 남은 열쇠를 센다. 오늘 이미 센 열쇠를 다시 부르면 새로 세지 않는다.
      const counted=row=>row.day===day&&(row.outcome==='sent'||row.outcome==='calling'||row.everMaybe===true);
      // 오늘 자리를 아직 쓰지 않은 열쇠는 처음 부르든, 전날 나갔는지 모른다고 남았든 오늘 상한을 본다. 다시 부른 호출이 오늘 새로 나갈 수 있다(12-14 GPT 다시 1)
      if(!existing||!counted(existing)){
        const today=rows.filter(counted),initial=today.filter(row=>row.stage==='initial').length;
        if(today.length>=OPS_OUTREACH_LIMITS.dailyTotal||(rec.stage==='initial'&&initial>=OPS_OUTREACH_LIMITS.dailyInitial))return {cap:true};
      }
      // 앞 호출이 응답 없이 끊겼으면(calling으로 남음) 나갔을 수도 있는 것으로 본다.
      const everMaybe=existing?.everMaybe===true||wasCalling;
      const callId=randomUUID();
      // 부르는 동안은 오늘 자리를 하나 잡는다. 답이 「이미 보냄」이면 처음 나갔을 수 있던 날로, 「나가지 않음」이면 앞서 나갔을 수 있던 날로 자리를 옮긴다
      store.put(OPS_APPROVAL_KINDS.outreachSends,input.key,{key:input.key,approvalId,stage:rec.stage,day,outcome:'calling',code:'',callId,
        firstCalledAt:existing?.firstCalledAt||at,calledAt:at,attempts:(existing?.attempts||0)+1,everMaybe,
        firstMaybeAt:existing?.firstMaybeAt||(wasCalling?existing.calledAt:null),
        lastMaybeAt:wasCalling?existing.calledAt:(existing?.lastMaybeAt||existing?.firstMaybeAt||null),sentAt:null});
      if(!rec.usedKey)store.put(OPS_APPROVAL_KINDS.outreachApprovals,approvalId,{...rec,usedKey:input.key});
      return {go:true,callId};
    });
    if(gate.already)return {ok:true,outcome:'sent',code:'already',sentAt:gate.sentAt};
    if(gate.cap)return {ok:false,outcome:'not_sent',code:'server_cap',retryNextDay:true};
    if(gate.inFlight)return {ok:false,outcome:'maybe',code:'in_flight',sentAt:null};
    let verdict;
    if(!pulseMail||typeof pulseMail.sendDirect!=='function')verdict={kind:'off',code:'off'};
    else{try{verdict=await pulseMail.sendDirect({key:input.key,to,subject,body});}catch{verdict={kind:'retry',code:'network'};}}
    const outcome=mailOutcome(verdict),code=String(verdict?.code||'').slice(0,40),answeredAt=new Date(nowMs()).toISOString();
    return store.transaction(()=>{
      const row=store.get(OPS_APPROVAL_KINDS.outreachSends,input.key)||{key:input.key,approvalId,stage:keyMatch[1],day,calledAt:at,attempts:1};
      // 이미 「보냄」으로 확정된 열쇠는 늦게 온 다른 응답이 덮지 않는다
      if(row.outcome==='sent')return {ok:true,outcome:'sent',code:'already',sentAt:row.sentAt||row.calledAt};
      // 뒤 호출이 이 열쇠를 넘겨받았으면 그 호출의 결과가 기록을 정한다. 이 호출이 나갔다고 들었을 때만 적는다
      if(row.callId&&row.callId!==gate.callId&&outcome!=='sent')
        return {ok:false,outcome:outcome==='not_sent'?'maybe':outcome,code,sentAt:null};
      const next={...row,code,answeredAt};
      if(outcome==='sent'){
        // 「이미 보냄(duplicate)」이면 앞선 호출 가운데 나갔는지 모른다고 남은 가장 이른 호출의 때가 보낸 때다.
        next.outcome='sent';next.sentAt=code==='duplicate'?(row.firstMaybeAt||at):at;
        // 하루 상한은 실제로 나간 날에 센다(어제 나간 메일의 「이미 보냄」이 오늘 자리를 차지하지 않는다, 12-14 GPT GA5)
        const sentMs=opsApprovalInstant(next.sentAt);
        if(sentMs!==null)next.day=kstDay(sentMs);
        const rec=outreachRecord(approvalId);
        if(rec&&rec.usedKey===input.key&&!rec.sentAt)store.put(OPS_APPROVAL_KINDS.outreachApprovals,approvalId,{...rec,sentAt:next.sentAt});
      }else if(outcome==='maybe'){next.outcome='maybe';next.everMaybe=true;next.firstMaybeAt=row.firstMaybeAt||at;next.lastMaybeAt=at;}
      else{
        next.outcome=outcome;
        // 이 호출은 나가지 않았다. 앞 호출이 나갔을 수 있으면 그 날로 자리를 되돌려 오늘 자리를 비운다(12-14 GPT 다시 1)
        const back=row.everMaybe===true?opsApprovalInstant(row.lastMaybeAt||row.firstMaybeAt||''):null;
        if(back!==null)next.day=kstDay(back);
      }
      store.put(OPS_APPROVAL_KINDS.outreachSends,input.key,next);
      return {ok:outcome==='sent',outcome,code,sentAt:outcome==='sent'?next.sentAt:null};
    });
  }

  function cancel(user,input){
    admin(user);
    exactKeys(input,['id','decisionId'],['id','decisionId'],'body');
    const id=itemId(input.id,'id');
    if(typeof input.decisionId!=='string'||!UUID_RE.test(input.decisionId))invalid('decisionId');
    const decisionId=input.decisionId.toLowerCase();
    if(ownsHit(id))return hitFollowup.cancelDecision(user,id,decisionId);
    return store.transaction(()=>{
      if(metaDoc().ackIds.includes(decisionId))throw opsApprovalError('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.',409,'SYNK_OPS_RECEIVED');
      const found=store.get(OPS_APPROVAL_KINDS.decisions,id);
      if(found?.fingerprint?.startsWith('iq4:'))requireOwner(user);
      if(found&&found.decisionId===decisionId&&found.dispatchedAt)throw opsApprovalError('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.',409,'SYNK_OPS_RECEIVED');
      if(!found||found.decisionId!==decisionId)throw opsApprovalError('되돌릴 결정이 없어요. 새로고침해 주세요.',409,'SYNK_OPS_NO_DECISION');
      if(found.byHand)throw opsApprovalError('이미 보낸 답장이라 되돌릴 수 없어요.',409,'SYNK_OPS_SENT_BY_HAND');
      // 이 승인으로 보내기를 시작한 메일은 나갔을 수 있어 되돌리지 않는다(12-14 GPT GA4)
      const rec=outreachRecord(id);
      if(rec&&rec.decisionId===decisionId&&rec.usedKey)throw opsApprovalError('이미 보내기를 시작한 메일이라 되돌릴 수 없어요.',409,'SYNK_OPS_OUTREACH_SENDING');
      store.remove(OPS_APPROVAL_KINDS.decisions,id);
      dropOutreachRecord(id,decisionId);
      return {ok:true,cancelled:true};
    });
  }

  function badgeCount(user){
    admin(user);
    const doc=snapshotDoc(),items=[...viewItems(doc),...hitItems(user,doc).items];
    return {pending:countsOf(items).pending};
  }

  return {workspace,badgeCount,sync,decide,decideBatch,sendOutreach,cancel,closeByHand,quotePreview,saveMedia,getMedia,pruneOrphanMedia,purgeMediaFiles,purgeMedia,confirmMediaPurged,scanHits,mediaDirectory:mediaDir};
}
