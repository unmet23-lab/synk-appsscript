// 「내 4급」 칸(keep4Room)의 꼴과 규칙(내 4급 장 만들 것 2와 3). 저장소, 진도 기록, 화면은 모두 인자로 받는다.
// 계정 학생은 진도 기록의 keep4Room(life-progress.mjs의 keep4Room/setKeep4Room), 손님은 이 기기의 SCHOOL_KEEP4_KEY+'guest'.
// 옛 판 손님 기록(SCHOOL_TOPIK4_KEY+'guest')에는 옛 판이 읽을 announced만 함께 적는다.
export const SCHOOL_KEEP4_KEY='synk.world.keep4.v1:';
export const SCHOOL_KEEP4_GUEST=SCHOOL_KEEP4_KEY+'guest';
export const LEGACY_TOPIK4_KEY='synk.world.school.topik4.v1:';   // world-school-entry.mjs의 SCHOOL_TOPIK4_KEY와 같다
export const KEEP4_ROOM_MAX_BYTES=8192;
export const KEEP4_CHECK_ROUNDS=Object.freeze([1,2,3,4,5,6]);
export const KEEP4_CHECK_ROUNDS_KEEP=24;
export const KEEP4_TYPO_DAYS=7;
const FIELDS=['version','announced','announcedUpdatedAt','cycleId','needDates','plannedRound','monthlyChecks','checkRounds','legacyAnnounced'];
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const DATE=/^(\d{4})-(\d{2})-(\d{2})$/;
export const isDate=v=>{const m=typeof v==='string'&&DATE.exec(v);if(!m)return false;const d=new Date(Date.UTC(+m[1],m[2]-1,+m[3]));return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===m[2]-1&&d.getUTCDate()===+m[3];};
export const isCycleId=v=>typeof v==='string'&&/^cy-[A-Za-z0-9_-]{1,64}$/.test(v);
const itemId=v=>typeof v==='string'&&v.length>0&&v.length<=80;
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
export const slotKey=(cycleId,slot)=>`${cycleId}:${slot}`;
const SLOT_RE=/^(cy-[A-Za-z0-9_-]{1,64}):(\d{4}-\d{2}-\d{2})$/;

function cleanPlanned(v){
 if(!object(v)||!isCycleId(v.cycleId)||!Number.isInteger(v.round)||v.round<1||v.round>999||!isDate(v.exam)||!isDate(v.announce)||!time(v.at))return null;
 return {cycleId:v.cycleId,round:v.round,exam:v.exam,announce:v.announce,at:v.at};
}
function cleanCheck(v){
 if(!object(v)||!isCycleId(v.cycleId)||!isDate(v.slot)||!time(v.at))return null;
 const out={...v};
 out.itemIds=Array.isArray(v.itemIds)?v.itemIds.filter(itemId).slice(0,186):[];
 out.wrongItemIds=Array.isArray(v.wrongItemIds)?v.wrongItemIds.filter(itemId).slice(0,186):[];
 return out;
}
function cleanRounds(v){
 if(!object(v))return {};
 const rows=Object.entries(v).filter(([k,r])=>SLOT_RE.test(k)&&isDate(k.slice(k.indexOf(':')+1))&&object(r)&&KEEP4_CHECK_ROUNDS.includes(r.round)&&time(r.at))
  .map(([k,r])=>[k,{round:r.round,at:r.at,done:r.done===true,...(r.reused===true?{reused:true}:{})}]);
 // at이 늦은 24개만 남긴다.
 rows.sort((a,b)=>b[1].at-a[1].at||(a[0]<b[0]?-1:1));
 return Object.fromEntries(rows.slice(0,KEEP4_CHECK_ROUNDS_KEEP));
}
/** 칸을 정리한다. 모르는 칸과 roomDailyState는 읽지도 고치지도 않고 그대로 넘긴다. 없거나 깨졌으면 null. */
export function normalizeKeep4Room(raw){
 if(!object(raw))return null;
 const rest=Object.fromEntries(Object.entries(raw).filter(([k])=>!FIELDS.includes(k)&&!['__proto__','constructor','prototype'].includes(k)));
 const room={...rest,version:1,
  announced:isDate(raw.announced)?raw.announced:'',
  cycleId:isCycleId(raw.cycleId)?raw.cycleId:'',
  needDates:[...new Set(Array.isArray(raw.needDates)?raw.needDates.filter(isDate):[])].sort().slice(0,3),
  plannedRound:cleanPlanned(raw.plannedRound),
  monthlyChecks:(Array.isArray(raw.monthlyChecks)?raw.monthlyChecks.map(cleanCheck).filter(Boolean):[]).slice(-24),
  checkRounds:cleanRounds(raw.checkRounds)};
 if(time(raw.announcedUpdatedAt))room.announcedUpdatedAt=raw.announcedUpdatedAt;
 if(raw.legacyAnnounced!==undefined)room.legacyAnnounced=isDate(raw.legacyAnnounced)?raw.legacyAnnounced:'';
 return room;
}
/** 이 장의 칸(모르는 칸과 roomDailyState를 뺀 것)의 바이트. */
export function keep4ChapterBytes(room){return bytes(Object.fromEntries(FIELDS.filter(k=>room?.[k]!==undefined).map(k=>[k,room[k]])));}
/** 8KB 한도: 가장 오래된 점검 기록의 문항 목록부터 비우고, 그래도 넘으면 가장 오래된 점검 기록을 뺀다. 날짜, 주기, 고른 회차, 회차 배정은 줄이지 않는다. */
export function fitKeep4Room(room,max=KEEP4_ROOM_MAX_BYTES){
 const next=normalizeKeep4Room(room);if(!next)return null;
 const order=()=>next.monthlyChecks.map((c,i)=>[c.at,i]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(([,i])=>i);
 for(const i of order()){if(keep4ChapterBytes(next)<=max)break;next.monthlyChecks[i]={...next.monthlyChecks[i],itemIds:[],wrongItemIds:[]};}
 while(keep4ChapterBytes(next)>max&&next.monthlyChecks.length){const oldest=order()[0];next.monthlyChecks.splice(oldest,1);}
 if(keep4ChapterBytes(next)>max)throw Object.assign(new Error('KEEP4_TOO_LARGE'),{code:'KEEP4_TOO_LARGE'});
 return next;
}
export const emptyKeep4Room=()=>normalizeKeep4Room({});
export function newCycleId(uuid=()=>crypto.randomUUID()){return 'cy-'+String(uuid()).replace(/[^A-Za-z0-9_-]/g,'').slice(0,40);}
const dayGap=(a,b)=>Math.abs(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
const lastValid=a=>{const [y,m,d]=a.split('-').map(Number);const same=new Date(Date.UTC(y+2,m-1,d));return same.getUTCDate()===d?new Date(same.getTime()-86400000).toISOString().slice(0,10):new Date(Date.UTC(y+2,m,0)).toISOString().slice(0,10);};

/**
 * 발표일 저장(4급 지키기 설계 5-1의 cycleId 규칙). choice: 'auto'(|Δ| ≤ 7일이면 오타 고치기) | 'fix'(오타 고치기) | 'new'(새 성적) | 'resume'(지운 뒤 같은 주기 이어 가기, resumeCycleId).
 * → {patch, newCycle, action, renew}. action은 새 주기일 때만 'world_keep4_date', renew는 앞 성적이 아직 유효할 때 새 주기가 생겼는지(world_keep4_renew).
 * 지우기(date '')는 빈 announced와 지운 시각을 남기고 고른 회차를 비운다.
 */
export function announcedPatch(room,date,{choice='auto',resumeCycleId=null,now=Date.now(),today,uuid}={}){
 const cur=normalizeKeep4Room(room)||emptyKeep4Room();
 if(date===''||date==null)return {patch:{announced:'',announcedUpdatedAt:now,plannedRound:null},newCycle:false,action:null,renew:false};
 if(!isDate(date))throw TypeError('announced date');
 if(cur.announced===date&&cur.cycleId)return {patch:null,newCycle:false,action:null,renew:false};
 let cycleId=cur.cycleId,newCycle=false;
 if(choice==='resume'&&isCycleId(resumeCycleId))cycleId=resumeCycleId;
 else if(!cur.announced||!cur.cycleId||choice==='new'||choice==='auto'&&dayGap(cur.announced,date)>KEEP4_TYPO_DAYS){cycleId=newCycleId(uuid);newCycle=true;}
 const patch={announced:date,announcedUpdatedAt:now,cycleId};
 // 새 주기면 다른 주기의 고른 회차는 지운다. 오타 고치기는 같은 주기라 그대로 둔다.
 if(newCycle&&cur.plannedRound)patch.plannedRound=null;
 const renew=newCycle&&!!cur.announced&&isDate(today)&&lastValid(cur.announced)>=today;
 return {patch,newCycle,action:newCycle?'world_keep4_date':null,renew};
}
/** 다음 쓰기에서 다른 주기의 고른 회차를 지운다. */
export function dropStalePlanned(room){const r=normalizeKeep4Room(room);return r?.plannedRound&&r.plannedRound.cycleId!==r.cycleId?{plannedRound:null}:null;}
/** 「이 회차로 준비하기」 → 고른 회차 patch. row는 keep4Plan의 회차 줄. */
export function plannedPatch(room,row,{now=Date.now()}={}){
 const r=normalizeKeep4Room(room);if(!r?.cycleId||!r.announced)throw TypeError('announced first');
 const planned=cleanPlanned({cycleId:r.cycleId,round:row?.round,exam:row?.exam,announce:row?.announce,at:now});if(!planned)throw TypeError('round');
 return {plannedRound:planned};
}
/** 고른 회차를 비우는 넷 가운데 화면이 부르는 둘: 'change'(다른 회차로 바꾸기), 'notThisTime'(이번에는 4급을 받지 못했어요). 지우기와 새 주기는 announcedPatch가 비운다. */
export function clearPlannedPatch(reason){if(!['change','notThisTime'].includes(reason))throw TypeError('reason');return {plannedRound:null};}
/** 필요한 날 patch(검사한 목록). */
export function needDatesPatch(list){return {needDates:[...new Set((Array.isArray(list)?list:[]).filter(isDate))].sort().slice(0,3)};}

/**
 * 점검 회차 배정(만들 것 3). 열쇠는 "<cycleId>:<슬롯 시작일>". 끝내지 않은 슬롯은 같은 회차를 다시 열고, 끝낸 슬롯은 새로 열지 않는다.
 * 새 슬롯은 1~6 가운데 이 주기의 배정 기록에 없는 가장 작은 번호, 다 썼으면 가장 오래 전에 쓴 번호를 reused로.
 * → {round, reused, reopened, done, patch(null이면 쓸 것 없음)}
 */
export function pickCheckRound(room,{cycleId,slot,now=Date.now()}){
 if(!isCycleId(cycleId)||!isDate(slot))throw TypeError('cycle slot');
 const r=normalizeKeep4Room(room)||emptyKeep4Room(),key=slotKey(cycleId,slot),had=r.checkRounds[key];
 if(had)return {round:had.round,reused:!!had.reused,reopened:!had.done,done:had.done,patch:null};
 const mine=Object.entries(r.checkRounds).filter(([k])=>k.startsWith(cycleId+':')).map(([,v])=>v);
 for(const c of r.monthlyChecks)if(c.cycleId===cycleId&&KEEP4_CHECK_ROUNDS.includes(c.round))mine.push({round:c.round,at:c.at});
 const used=new Set(mine.map(v=>v.round));
 let round=KEEP4_CHECK_ROUNDS.find(n=>!used.has(n)),reused=false;
 if(!round){const last=n=>Math.max(...mine.filter(v=>v.round===n).map(v=>v.at));round=[...KEEP4_CHECK_ROUNDS].sort((a,b)=>last(a)-last(b)||a-b)[0];reused=true;}
 const checkRounds={...r.checkRounds,[key]:{round,at:now,done:false,...(reused?{reused:true}:{})}};
 return {round,reused,reopened:false,done:false,patch:{checkRounds:cleanRounds(checkRounds)}};
}
/** 슬롯의 점검을 끝냈다는 표시. */
export function finishCheckRound(room,{cycleId,slot}){
 const r=normalizeKeep4Room(room),key=slotKey(cycleId,slot),had=r?.checkRounds[key];if(!had)return null;
 return {checkRounds:{...r.checkRounds,[key]:{...had,done:true}}};
}
/** 「내 기록 지우기」: 점검 기록만 지운다. 날짜, 필요한 날, 주기, 고른 회차, checkRounds(끝낸 표시 포함)는 남는다. */
export const clearRecordsPatch=()=>({monthlyChecks:[]});

/* ── 손님 칸: 새 열쇠와 옛 열쇠 맞추기 ── */
const readJson=(storage,key)=>{try{return JSON.parse(storage?.getItem(key)||'null');}catch{return null;}};
const writeJson=(storage,key,value)=>{try{storage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
const legacyDate=raw=>object(raw)&&isDate(raw.announced)?raw.announced:'';
/**
 * 손님 칸을 읽는다(쓰기가 필요한 맞추기는 여기서 한다).
 * 새 열쇠가 없으면 처음 읽기로 보고 옛 열쇠의 날짜를 옮긴다. 있으면 옛 열쇠 날짜가 legacyAnnounced와 다를 때만 옛 판 탭이 고친 것으로 보고 따른다(빈 값은 지움).
 * → {room, wrote, from: 'new'|'legacy'|'legacyEdit'|'empty'}
 */
export function readGuestKeep4(storage,{now=Date.now(),uuid}={}){
 const raw=readJson(storage,SCHOOL_KEEP4_GUEST),legacy=legacyDate(readJson(storage,LEGACY_TOPIK4_KEY+'guest'));
 if(!object(raw)){
  if(!legacy)return {room:emptyKeep4Room(),wrote:false,from:'empty'};
  const room=normalizeKeep4Room({announced:legacy,announcedUpdatedAt:now,cycleId:newCycleId(uuid),legacyAnnounced:legacy});
  return {room,wrote:writeJson(storage,SCHOOL_KEEP4_GUEST,room),from:'legacy'};
 }
 const room=normalizeKeep4Room(raw);room.legacyAnnounced??='';
 if(legacy===room.legacyAnnounced)return {room,wrote:false,from:'new'};
 const {patch}=announcedPatch(room,legacy,{now,uuid,choice:'auto'});
 const next=normalizeKeep4Room({...room,...(patch||{}),legacyAnnounced:legacy});
 return {room:next,wrote:writeJson(storage,SCHOOL_KEEP4_GUEST,next),from:'legacyEdit'};
}
/** 손님 칸 쓰기: 새 열쇠에 칸 전체, 옛 열쇠에는 옛 판이 읽을 announced만(답은 그대로). 새 열쇠를 못 쓰면 옛 열쇠도 앞 값으로 되돌린다. */
export function writeGuestKeep4(storage,room){
 const next=fitKeep4Room(room);if(!next)return {ok:false,error:true};
 const key=LEGACY_TOPIK4_KEY+'guest';let before=null;try{before=storage.getItem(key);}catch{}
 const legacyRaw=readJson(storage,key),legacy=object(legacyRaw)?legacyRaw:{answers:[]},moved=legacyDate(legacy)!==next.announced;
 if(moved&&!writeJson(storage,key,{...legacy,announced:next.announced}))return {ok:false,error:true};
 next.legacyAnnounced=next.announced;
 if(writeJson(storage,SCHOOL_KEEP4_GUEST,next))return {ok:true,room:next};
 // 그대로 두면 다음 읽기가 저장하지 못한 날짜를 옛 판 탭이 고친 것으로 알고 따라간다(readGuestKeep4).
 if(moved)try{if(before===null)storage.removeItem(key);else storage.setItem(key,before);}catch{}
 return {ok:false,error:true};
}
/** 손님 날짜 비우기: 두 열쇠의 날짜를 함께 비우고, 새 열쇠는 빈 칸으로 남겨 다시 옮기지 않는다. */
export function clearGuestAnnounced(storage,{now=Date.now()}={}){
 const {room}=readGuestKeep4(storage,{now});
 return writeGuestKeep4(storage,{...room,announced:'',announcedUpdatedAt:now,plannedRound:null});
}
/** 손님 사본을 계정으로 옮긴 뒤: 두 열쇠의 날짜를 비우고 칸을 빈 칸으로(다시 묻지 않게). 옛 열쇠의 답은 기기 것이라 남긴다. */
export function emptyGuestAfterImport(storage,{now=Date.now()}={}){
 return writeGuestKeep4(storage,{...emptyKeep4Room(),announced:'',announcedUpdatedAt:now});
}
/** 손님 「내 기록 지우기」: 옛 열쇠의 답과 새 열쇠의 monthlyChecks만. */
export function clearGuestRecords(storage,{now=Date.now()}={}){
 const {room}=readGuestKeep4(storage,{now});
 const legacyRaw=readJson(storage,LEGACY_TOPIK4_KEY+'guest');
 if(object(legacyRaw)&&!writeJson(storage,LEGACY_TOPIK4_KEY+'guest',{...legacyRaw,answers:[]}))return {ok:false,error:true};
 return writeGuestKeep4(storage,{...room,...clearRecordsPatch()});
}

/* ── 계정으로 옮기기와 물음 ── */
/**
 * 무엇을 할지 고른다(읽기 상태가 'ready'일 때만). 계정의 기기 사본을 손님 사본보다 먼저 본다.
 * → {kind:'wait'} | {kind:'none'} | {kind:'moveDevice',date} | {kind:'askDevice',device,account} | {kind:'clearDevice'} | {kind:'askGuest',date}
 */
export function keep4MoveDecision({readState,accountRoom,deviceAnnounced='',guestRoom=null}){
 if(readState!=='ready')return {kind:'wait'};
 const acc=normalizeKeep4Room(accountRoom)||emptyKeep4Room(),history=time(acc.announcedUpdatedAt);
 if(isDate(deviceAnnounced)){
  if(!history)return {kind:'moveDevice',date:deviceAnnounced};
  if(deviceAnnounced!==acc.announced)return {kind:'askDevice',device:deviceAnnounced,account:acc.announced};
  return {kind:'clearDevice'};
 }
 const guest=normalizeKeep4Room(guestRoom);
 if(guest?.announced&&!history)return {kind:'askGuest',date:guest.announced};
 return {kind:'none'};
}
/** 기기 사본 옮기기(묻지 않음) 또는 「이 기기 날짜가 맞아요」의 patch. 「계정 날짜가 맞아요」는 null(쓸 것 없음). 어느 쪽이든 부른 쪽이 기기 사본을 비운다. */
export function deviceMovePatch(accountRoom,date,{now=Date.now(),uuid,today}={}){
 return announcedPatch(accountRoom,date,{now,uuid,today,choice:'auto'});
}
/** 손님 사본 「네」: 날짜, 필요한 날, 고른 회차, 점검 기록, 회차 배정을 함께. 「아니요」: 날짜 없는 이력만. */
export function guestImportPatch(guestRoom,answer,{now=Date.now()}={}){
 if(answer!=='yes')return {announced:'',announcedUpdatedAt:now};
 const g=normalizeKeep4Room(guestRoom);if(!g?.announced)return null;
 return {announced:g.announced,announcedUpdatedAt:now,cycleId:g.cycleId||newCycleId(),needDates:g.needDates,plannedRound:g.plannedRound,monthlyChecks:g.monthlyChecks,checkRounds:g.checkRounds};
}
/** 계정의 기기 사본(SCHOOL_TOPIK4_KEY+accountId)의 날짜를 비운다. 4급 문형 답은 기기에 남긴다. */
export function clearDeviceAnnounced(storage,accountId){
 const key=LEGACY_TOPIK4_KEY+accountId,raw=readJson(storage,key);
 if(!object(raw)||!raw.announced)return true;
 return writeJson(storage,key,{...raw,announced:''});
}
export const deviceAnnouncedOf=(storage,accountId)=>legacyDate(readJson(storage,LEGACY_TOPIK4_KEY+accountId));

/* ── 주간 계획에 쓸 학습 설정 바뀜 ── */
export const KEEP4_WEEKLY_MINUTES=60;
/**
 * 고른 회차에 맞출 학습 설정 값과 바뀜(만들 것 3 「주간 계획」). values: 학습 설정 값(learningProfileValues).
 * → {next, changes:[{field, before, after}], aligned, reasonsFull, weeklyAsk, current:{examDate}|null}
 * aligned면 묻지 않고 「이미 맞춰져 있어요」. reasonsFull이면 이유 하나를 바꾸거나 건너뛴다. weeklyAsk면 지금 값(30·120·180)을 두고 60분으로 바꿀지 묻는다.
 */
export function keep4ProfileChange(values,planned,{keepWeekly=false,swapReason=null}={}){
 const v=object(values)?values:{},reasons=Array.isArray(v.reasons)?v.reasons:[];
 const next={};
 const hasExam=reasons.includes('exam')||v.primaryReason==='exam';
 const reasonsFull=!hasExam&&reasons.length>=3;
 if(!hasExam){if(!reasonsFull)next.reasons=[...reasons,'exam'];else if(swapReason&&reasons.includes(swapReason))next.reasons=reasons.map(r=>r===swapReason?'exam':r);}
 if(v.examType!=='topik2')next.examType='topik2';
 if(v.examMode!=='pbt')next.examMode='pbt';
 if(v.examDate!==planned.exam)next.examDate=planned.exam;
 const grade=Number(v.targetGrade);
 if(v.examType!=='topik2'||!Number.isInteger(grade)||grade<4)next.targetGrade=Number.isInteger(grade)&&grade>=4&&grade<=6&&v.examType==='topik2'?grade:4;
 if(next.targetGrade===v.targetGrade)delete next.targetGrade;
 const weekly=v.weeklyMinutes,weeklyAsk=[30,120,180].includes(weekly);
 if(weekly==null||weekly===''||![30,60,120,180].includes(weekly))next.weeklyMinutes=KEEP4_WEEKLY_MINUTES;
 else if(weeklyAsk&&!keepWeekly)next.weeklyMinutes=KEEP4_WEEKLY_MINUTES;
 const changes=Object.keys(next).map(field=>({field,before:v[field]??null,after:next[field]}));
 const aligned=!changes.length&&hasExam;
 return {next,changes,aligned,reasonsFull:reasonsFull&&!next.reasons,weeklyAsk,current:v.examDate?{examDate:v.examDate}:null};
}
/** 건너뛴 학생의 한 줄: 'aligned'(이미 이 회차) | 'otherDate'(다른 시험일, examDate) | 'none'(주간 계획 없음). 알림 기준 날짜는 학습 설정의 시험일이다. */
export function keep4SkipLine(values,planned){
 const v=object(values)?values:{},reasons=Array.isArray(v.reasons)?v.reasons:[];
 const exam=(reasons.includes('exam')||v.primaryReason==='exam')&&typeof v.examDate==='string'&&v.examDate?v.examDate:null;
 if(!exam)return {kind:'none'};
 return exam===planned.exam?{kind:'aligned',examDate:exam}:{kind:'otherDate',examDate:exam};
}
