// SYNK SHIFT 강사 명부(2026-12-18). 설계는 docs/SHIFT/강사관리와_모집공고_설계_20261218.md 3절이다.
// 유호님 「우리 synk workspace에 우리 synk shift 강사 리스트랑 강사 정보를 상세하게 적는 회사 관리체계의 기능이 있어야할것같아」.
// 저장은 범용 표 documents의 종류 shiftTrainers, 한 사람이 문서 하나다(최소 자료 모양 ④: 한 사람을 통째로 지울 수 있게).
// 강사 정보는 수집 서버나 외부 AI로 보내지 않는다. 읽고 쓰는 사람은 회사 관리자뿐이고, 관문은 trainerReader 하나다(다음 판에 ACADEMY 책임자를 더한다).
import {randomBytes,createHash} from 'node:crypto';

export const TRAINER_KIND='shiftTrainers';
export const TRAINER_CREATE_KIND='shiftTrainerCreates';
export const TRAINER_STAGES=Object.freeze(['lead','active','assignable','training','candidate','resting','ended']);
export const TRAINER_KINDS=Object.freeze(['staff','freelance','trainee']);
export const TRAINER_SUBJECTS=Object.freeze(['ai-basics','docs','automation','nocode','video','marketing','literacy','startup','digital']);
export const TRAINER_LEVELS=Object.freeze(['can','assignable','certified']);
export const TRAINER_AUDIENCES=Object.freeze(['office','public','owner','senior','youth','college']);
export const TRAINER_REGIONS=Object.freeze(['seoul','busan','daegu','incheon','gwangju','daejeon','ulsan','sejong','gyeonggi','gangwon','chungbuk','chungnam','jeonbuk','jeonnam','gyeongbuk','gyeongnam','jeju','online']);
export const TRAINER_EVAL_KINDS=Object.freeze(['demo','class','review']);
export const TRAINER_CONSENTS=Object.freeze(['unknown','agreed','withdrawn']);
export const TRAINER_LIMITS=Object.freeze({trainers:300,docBytes:64*1024,links:6,history:200,evaluations:100,subjects:TRAINER_SUBJECTS.length});
// 편집 칸: 화면이 고치는 칸 전부. PUT은 이 칸이 모두 있어야 한다(일부만 보내 나머지가 비는 일을 막는다).
// 비울 때 null을 보내는 칸. 그 밖의 칸은 고칠 때(PUT) null이면 400이다.
export const TRAINER_NULLABLE_FIELDS=Object.freeze(['feeWish','nextAction']);
export const TRAINER_EDIT_FIELDS=Object.freeze(['name','stage','kind','cohort','phone','email','homeRegion','regions','subjects','audiences','feeWish','feeNote','availability','career','credentials','links','history','evaluations','nextAction','consent','consentAt','note']);
// 서버 칸: 본문에 있어도 읽지 않는다(400도 아니다). 화면은 가진 문서를 그대로 보내도 된다.
export const TRAINER_SERVER_FIELDS=Object.freeze(['id','revision','archived','createdAt','updatedAt','createdBy','updatedBy']);
const ID=/^tr_[a-z0-9]{16}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
// 막는 문자: 제어 문자(여러 줄 칸은 줄바꿈만 받는다 — 탭도 막는다), C1 제어 문자, 줄 · 문단 구분자, 방향 덮어쓰기(pulse-people.mjs와 같다).
const ranges=[[0x00,0x09],[0x0b,0x0c],[0x0e,0x1f],[0x7f,0x9f],[0x2028,0x2029],[0x202a,0x202e],[0x2066,0x2069]];
const charClass=list=>new RegExp('['+list.map(([a,b])=>String.fromCharCode(a)+'-'+String.fromCharCode(b)).join('')+']');
const BLOCKED_LINE=charClass([[0x00,0x1f],...ranges.slice(3)]);
const BLOCKED_MULTI=charClass(ranges);

const fail=(message,status=400,code='SYNK_TRAINERS_INVALID')=>Object.assign(new Error(message),{status,code});
const isObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const notFound=()=>fail('강사를 찾지 못했어요. 명부를 새로 불러와 주세요.',404,'SYNK_TRAINERS_NOT_FOUND');
function text(value,what,max,{multi=false,required=false}={}){
  if(value===undefined||value===null)value='';
  if(typeof value!=='string'||!value.isWellFormed()||(multi?BLOCKED_MULTI:BLOCKED_LINE).test(value))throw fail(`${what}에 쓸 수 없는 글자가 있어요.`);
  const out=(multi?value.replace(/\r\n?/g,'\n'):value).trim(),size=[...out].length;
  if(required&&!size)throw fail(`${what}을(를) 적어 주세요.`);
  if(size>max)throw fail(`${what}은(는) ${max}자까지 적을 수 있어요.`);
  return out;
}
function day(value,what){
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||!DATE.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)throw fail(`${what} 날짜를 확인해 주세요.`);
  return value;
}
function number(value,what,max,{integer=true}={}){
  if(value===undefined||value===null||value==='')return null;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>max||integer&&!Number.isSafeInteger(value))throw fail(`${what}을(를) 확인해 주세요.`);
  // 소수는 한 자리까지만 받는다. 더 긴 소수를 반올림해 몰래 바꾸지 않고 꼴 오류로 돌려준다.
  if(!integer&&Math.round(value*10)/10!==value)throw fail(`${what}은(는) 소수 한 자리까지 적어 주세요.`);
  return value;
}
function subset(value,allowed,what){
  if(value===undefined||value===null)return [];
  if(!Array.isArray(value)||value.some(item=>!allowed.includes(item))||new Set(value).size!==value.length)throw fail(`${what}을(를) 확인해 주세요.`);
  return allowed.filter(item=>value.includes(item)); // 정해진 차례로
}
function only(value,keys,message){if(!isObject(value)||Object.keys(value).some(key=>!keys.includes(key)))throw fail(message);}
function link(value){
  only(value,['label','url'],'링크를 확인해 주세요.');
  const label=text(value.label,'링크 이름',30),raw=text(value.url,'링크 주소',500,{required:true});
  let parsed;try{parsed=new URL(raw);}catch{throw fail('링크 주소를 확인해 주세요.');}
  if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password||!parsed.hostname||parsed.href.length>500)throw fail('링크 주소를 확인해 주세요. http나 https 주소만 받고, 아이디와 비밀번호가 든 주소는 받지 않아요.');
  return {label,url:parsed.href};
}
function subject(value){
  only(value,['key','level','certifiedAt','expiresAt'],'강의 과목을 확인해 주세요.');
  if(!TRAINER_SUBJECTS.includes(value.key))throw fail('강의 과목을 확인해 주세요.');
  const level=value.level===undefined?'can':value.level;
  if(!TRAINER_LEVELS.includes(level))throw fail('과목 단계를 확인해 주세요.');
  const certifiedAt=day(value.certifiedAt,'인정 받은'),expiresAt=day(value.expiresAt,'인정 끝나는');
  if(level==='certified'&&(!certifiedAt||!expiresAt))throw fail('인정 강사 과목에는 인정 받은 날과 끝나는 날을 모두 적어 주세요.');
  if(certifiedAt&&expiresAt&&expiresAt<certifiedAt)throw fail('인정 끝나는 날이 받은 날보다 앞서요.');
  return {key:value.key,level,certifiedAt,expiresAt};
}
function historyRow(value){
  only(value,['date','org','subject','hours','learners','note'],'강의 이력을 확인해 주세요.');
  const row={date:day(value.date,'강의'),org:text(value.org,'강의한 곳',80),subject:text(value.subject,'강의 주제',80),hours:number(value.hours,'강의 시간',1000,{integer:false}),learners:number(value.learners,'수강 인원',100000),note:text(value.note,'강의 메모',300)};
  if(!row.org&&!row.subject)throw fail('강의 이력에는 강의한 곳이나 주제를 적어 주세요.');
  return row;
}
function evaluationRow(value){
  only(value,['date','kind','score','note'],'평가 기록을 확인해 주세요.');
  if(!TRAINER_EVAL_KINDS.includes(value.kind))throw fail('평가 갈래를 확인해 주세요.');
  return {date:day(value.date,'평가'),kind:value.kind,score:number(value.score,'점수',10,{integer:false}),note:text(value.note,'평가 메모',500,{multi:true})};
}
/**
 * 받은 강사 칸을 저장할 꼴로 맞춘다. 서버 칸(id · 판 · 보관 · 때 · 만든 사람)은 읽지 않고, 그 밖의 모르는 칸은 400이다.
 * full이면 편집 칸이 모두 있어야 한다(PUT). 새 강사(POST)는 빠진 칸을 기본값으로 채운다.
 */
export function normalizeTrainer(input,{full=false}={}){
  if(!isObject(input)||Object.keys(input).some(key=>!TRAINER_EDIT_FIELDS.includes(key)&&!TRAINER_SERVER_FIELDS.includes(key)))throw fail('강사 정보의 꼴을 확인해 주세요.');
  if(full){
    const missing=TRAINER_EDIT_FIELDS.filter(key=>!Object.hasOwn(input,key));if(missing.length)throw fail('고칠 때는 강사 정보 전체를 보내야 해요. 화면을 새로 불러와 주세요.');
    // null로 목록 · 동의 상태 · 글을 비워 이력이나 동의 철회 같은 운영 기록을 덮지 않게, 비울 수 있는 칸(희망 강사료 · 다음 할 일)만 null을 받는다.
    if(TRAINER_EDIT_FIELDS.some(key=>input[key]===null&&!TRAINER_NULLABLE_FIELDS.includes(key)))throw fail('강사 정보의 꼴을 확인해 주세요. 화면을 새로 불러와 주세요.');
  }
  const stage=input.stage===undefined?'candidate':input.stage,kind=input.kind===undefined?'freelance':input.kind,consent=input.consent===undefined||input.consent===null?'unknown':input.consent;
  if(!TRAINER_STAGES.includes(stage))throw fail('단계를 확인해 주세요.');
  if(!TRAINER_KINDS.includes(kind))throw fail('소속 갈래를 확인해 주세요.');
  if(!TRAINER_CONSENTS.includes(consent))throw fail('동의 상태를 확인해 주세요.');
  const phone=text(input.phone,'전화번호',40);
  if(phone&&!/^[0-9+().\- ]{3,40}$/.test(phone))throw fail('전화번호는 숫자와 + ( ) - . 빈칸만 적어 주세요.');
  const email=text(input.email,'메일',120);
  if(email&&!/^[^\s@]+@[^\s@]+$/.test(email))throw fail('메일 주소를 확인해 주세요.');
  const subjects=input.subjects===undefined||input.subjects===null?[]:input.subjects;
  if(!Array.isArray(subjects)||subjects.length>TRAINER_LIMITS.subjects)throw fail('강의 과목을 확인해 주세요.');
  const normalizedSubjects=subjects.map(subject);
  if(new Set(normalizedSubjects.map(item=>item.key)).size!==normalizedSubjects.length)throw fail('같은 과목이 두 번 있어요.');
  normalizedSubjects.sort((a,b)=>TRAINER_SUBJECTS.indexOf(a.key)-TRAINER_SUBJECTS.indexOf(b.key));
  const list=(value,max,what,fn)=>{if(value===undefined||value===null)return [];if(!Array.isArray(value)||value.length>max)throw fail(`${what}은(는) ${max}개까지예요.`);return value.map(fn);};
  let nextAction=null;
  if(input.nextAction!==undefined&&input.nextAction!==null){
    only(input.nextAction,['date','text'],'다음 할 일을 확인해 주세요.');
    const actionText=text(input.nextAction.text,'다음 할 일',120),date=day(input.nextAction.date,'다음 할 일');
    nextAction=actionText||date?{date,text:actionText}:null;
  }
  return {
    name:text(input.name,'이름',40,{required:true}),stage,kind,cohort:text(input.cohort,'기수',20),phone,email,homeRegion:text(input.homeRegion,'사는 지역',40),
    regions:subset(input.regions,TRAINER_REGIONS,'출강 지역'),subjects:normalizedSubjects,audiences:subset(input.audiences,TRAINER_AUDIENCES,'가르쳐 본 대상'),
    feeWish:number(input.feeWish,'희망 강사료',10000000),feeNote:text(input.feeNote,'강사료 메모',200),availability:text(input.availability,'가능한 시간',300,{multi:true}),
    career:text(input.career,'경력',3000,{multi:true}),credentials:text(input.credentials,'자격과 인증',1000,{multi:true}),
    links:list(input.links,TRAINER_LIMITS.links,'링크',link),history:list(input.history,TRAINER_LIMITS.history,'강의 이력',historyRow),
    evaluations:list(input.evaluations,TRAINER_LIMITS.evaluations,'평가 기록',evaluationRow),nextAction,
    consent,consentAt:day(input.consentAt,'동의 확인'),note:text(input.note,'메모',3000,{multi:true}),
  };
}
const newId=()=>{const bytes=randomBytes(16);let out='tr_';for(const b of bytes)out+='abcdefghijklmnopqrstuvwxyz0123456789'[b%36];return out;};
const fingerprintOf=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const byteSize=value=>Buffer.byteLength(JSON.stringify(value));
const revisionOf=value=>Number.isSafeInteger(value)&&value>0?value:null;

export function createShiftTrainers({store,clock=()=>new Date().toISOString()}){
  // 관문 하나: 지금 판은 회사 관리자만이다. 세션의 사용자를 저장소에서 다시 읽어 꺼진 계정과 바뀐 역할을 바로 따른다.
  // ACADEMY 책임자에게 열 때는 이 함수만 바꾸고, 그때 목록 응답에서 연락처 · 강사료 · 평가를 나눈다(설계 2절).
  function trainerReader(actor){
    const user=actor&&store.get('users',actor.id);
    if(!user||user.active===false)throw fail('먼저 회사 계정으로 로그인해 주세요.',401,'SYNK_TRAINERS_LOGIN');
    if(user.role!=='admin')throw fail('관리자만 볼 수 있어요.',403,'SYNK_TRAINERS_ADMIN');
    return user;
  }
  const writer=actor=>trainerReader(actor);
  const sorted=rows=>rows.sort((a,b)=>TRAINER_STAGES.indexOf(a.stage)-TRAINER_STAGES.indexOf(b.stage)||String(a.name).localeCompare(String(b.name),'ko')||a.id.localeCompare(b.id));
  function list(actor,{archived=false}={}){
    trainerReader(actor);
    const all=store.all(TRAINER_KIND);
    const items=sorted(all.filter(row=>Boolean(row.archived)===Boolean(archived)));
    return {items,archivedCount:all.filter(row=>row.archived).length,total:all.length,limit:TRAINER_LIMITS.trainers,
      options:{stages:TRAINER_STAGES,kinds:TRAINER_KINDS,subjects:TRAINER_SUBJECTS,levels:TRAINER_LEVELS,audiences:TRAINER_AUDIENCES,regions:TRAINER_REGIONS,evaluationKinds:TRAINER_EVAL_KINDS,consents:TRAINER_CONSENTS}};
  }
  function conflict(current){return Object.assign(fail('그사이 다른 곳에서 이 강사 정보가 바뀌었어요. 최신 내용을 함께 보여 드릴게요.',409,'SYNK_TRAINERS_CONFLICT'),{current});}
  function sizeCheck(row){if(byteSize(row)>TRAINER_LIMITS.docBytes)throw fail('한 강사의 정보가 너무 길어요. 강의 이력이나 메모를 줄여 주세요.',400,'SYNK_TRAINERS_TOO_BIG');}
  function existing(id){
    if(typeof id!=='string'||!ID.test(id))throw notFound();
    const row=store.get(TRAINER_KIND,id);
    if(!row)throw notFound();
    return row;
  }
  function create(actor,input){
    return store.transaction(()=>{
      const user=writer(actor);
      if(!isObject(input)||Object.keys(input).some(key=>!['requestId','trainer'].includes(key)))throw fail('새 강사 요청을 확인해 주세요.');
      if(typeof input.requestId!=='string'||!UUID.test(input.requestId))throw fail('저장 요청을 확인할 수 없어요. 화면을 새로 불러와 주세요.');
      const trainer=normalizeTrainer(input.trainer);
      const requestKey=user.id+':'+input.requestId.toLowerCase(),fingerprint=fingerprintOf(trainer);
      const prior=store.get(TRAINER_CREATE_KIND,requestKey);
      if(prior){
        const saved=prior.deleted?null:store.get(TRAINER_KIND,prior.itemId);
        if(!saved)throw fail('이 요청으로 만든 강사는 이미 아주 지웠어요. 명부를 새로 불러와 주세요.',410,'SYNK_TRAINERS_GONE');
        if(prior.fingerprint!==fingerprint)throw fail('이미 처리한 저장 요청의 내용이 달라요. 명부를 새로 불러와 주세요.',409,'SYNK_TRAINERS_REQUEST_REUSED');
        return {item:saved,created:false};
      }
      // 보관한 강사도 자리를 차지한다(아주 지워야 빈다). 되살리기는 수가 바뀌지 않아 여기 걸리지 않는다.
      if(store.count(TRAINER_KIND)>=TRAINER_LIMITS.trainers)throw fail(`강사는 보관한 사람까지 ${TRAINER_LIMITS.trainers}명까지 둘 수 있어요. 끝난 강사를 보관함에서 아주 지운 뒤 더해 주세요.`,400,'SYNK_TRAINERS_LIMIT');
      let id=newId();while(store.get(TRAINER_KIND,id))id=newId();
      const at=clock(),row={id,revision:1,...trainer,archived:false,createdAt:at,updatedAt:at,createdBy:user.id,updatedBy:user.id};
      sizeCheck(row);
      store.put(TRAINER_KIND,id,row);
      store.put(TRAINER_CREATE_KIND,requestKey,{key:requestKey,itemId:id,fingerprint,createdAt:at});
      return {item:row,created:true};
    });
  }
  function update(actor,id,input){
    return store.transaction(()=>{
      const user=writer(actor);
      if(!isObject(input)||Object.keys(input).some(key=>!['revision','trainer'].includes(key))||!revisionOf(input.revision))throw fail('고칠 내용을 확인해 주세요.');
      const before=existing(id);
      if(input.revision!==before.revision)throw conflict(before);
      const trainer=normalizeTrainer(input.trainer,{full:true});
      const row={...before,...trainer,revision:before.revision+1,updatedAt:clock(),updatedBy:user.id};
      sizeCheck(row);
      store.put(TRAINER_KIND,id,row);
      return {item:row};
    });
  }
  // 보관과 되살리기도 판을 하나 올린다. 이미 그 상태면 그대로 돌려주고 changed:false로 알린다(되돌리기를 두 번 눌러도 판과 감사 기록이 헛돌지 않게).
  function setArchived(actor,id,input,archived){
    return store.transaction(()=>{
      const user=writer(actor);
      if(!isObject(input)||Object.keys(input).some(key=>key!=='revision')||!revisionOf(input.revision))throw fail('보관할 강사의 판을 확인해 주세요.');
      const before=existing(id);
      if(input.revision!==before.revision)throw conflict(before);
      if(Boolean(before.archived)===archived)return {item:before,changed:false};
      const row={...before,archived,revision:before.revision+1,updatedAt:clock(),updatedBy:user.id};
      sizeCheck(row);
      store.put(TRAINER_KIND,id,row);
      return {item:row,changed:true};
    });
  }
  // 아주 지우기: 보던 판과 같을 때만(먼저 본다 — 어긋나면 최신 판을 함께 준다), 보관한 강사만. 그 사람의 문서는 통째로 사라지고(최소 자료 모양 ④),
  // 그 사람을 만든 요청 기록은 개인 정보 없는 표시(요청 키와 지운 때)로 바꿔 같은 요청이 다시 와도 되살아나지 않게 한다(410).
  function remove(actor,id,revision){
    return store.transaction(()=>{
      writer(actor);
      const before=existing(id);
      if(revision!==before.revision)throw conflict(before);
      if(!before.archived)throw fail('보관한 강사만 아주 지울 수 있어요. 먼저 보관해 주세요.',409,'SYNK_TRAINERS_NOT_ARCHIVED');
      const at=clock();
      store.remove(TRAINER_KIND,id);
      for(const record of store.all(TRAINER_CREATE_KIND))if(record?.itemId===id&&typeof record.key==='string')store.put(TRAINER_CREATE_KIND,record.key,{key:record.key,deleted:true,deletedAt:at});
      return {removed:id};
    });
  }
  return {list,create,update,archive:(actor,id,input)=>setArchived(actor,id,input,true),restore:(actor,id,input)=>setArchived(actor,id,input,false),remove,reader:trainerReader,trainerReader};
}
