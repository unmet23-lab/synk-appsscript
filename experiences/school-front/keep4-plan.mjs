// 「내 4급」 계산(내 4급 장 만들 것 5와 7). computeKeepLevel4는 고치지 않고 그 결과 위에 목표일, 구간,
// 다음 접수 줄, 권하는 회차를 얹는다. 순수 함수라 화면(홈 칸, 장면 물건의 자세히)이 같은 값을 읽는다.
// 날짜는 모두 'YYYY-MM-DD'이고, 오늘은 한국 시각 날짜(kstToday)로 센다. 예상 급수와 합격 가능성은 세지 않는다.
import {computeKeepLevel4} from './school-topik4.mjs';
import {isCalendarDate,TOPIK_HOME} from '../play-common/topik-calendar.mjs';

export const KEEP4_NEED_MAX=3;          // 필요한 날은 세 개까지
export const KEEP4_NEED_YEARS=6;        // 오늘부터 6년 안의 날만
export const KEEP4_REGISTER_SOON_DAYS=56; // 접수가 8주 안에 열리면 다음 접수 줄을 보인다
const DAY=86400000;
const parse=key=>{if(!isCalendarDate(key))return null;const [y,m,d]=key.split('-').map(Number);return new Date(Date.UTC(y,m-1,d));};
const iso=date=>date.toISOString().slice(0,10);
// school-topik4.mjs와 같은 셈(달 끝을 넘지 않는다). 그 파일의 셈은 내보내지 않아 같은 식을 둔다.
const shiftMonths=(date,months)=>{const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+months+1,0)).getUTCDate();return new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+months,Math.min(date.getUTCDate(),last)));};
export const addDays=(key,days)=>iso(new Date(parse(key).getTime()+days*DAY));
export const addMonths=(key,months)=>iso(shiftMonths(parse(key),months));
export const daysBetween=(from,to)=>Math.round((parse(to)-parse(from))/DAY);
/** 한국 시각의 오늘 날짜. */
export function kstToday(now=Date.now()){return new Date(now+9*3600000).toISOString().slice(0,10);}

/** 필요한 날 하나의 검사: 'ok' | 'empty' | 'date' | 'past' | 'far'. keepInput은 오늘 뒤의 날을 거절하므로 쓰지 않는다. */
export function needDateInput(value,today){
 if(value===''||value==null)return 'empty';
 if(!isCalendarDate(value)||!isCalendarDate(today))return 'date';
 if(value<today)return 'past';
 if(value>addMonths(today,KEEP4_NEED_YEARS*12))return 'far';
 return 'ok';
}
/** 저장할 필요한 날 목록: 맞는 날만, 같은 날은 하나로, 차례대로, 세 개까지. */
export function cleanNeedDates(list,today){
 const rows=Array.isArray(list)?list:[];
 return [...new Set(rows.filter(v=>needDateInput(v,today)==='ok'))].sort().slice(0,KEEP4_NEED_MAX);
}

/** 목표일(만들 것 5). 저장된 필요한 날은 오늘이 지나 지난 날이 될 수 있어 여기서는 꼴만 보고 지난 날을 뺀다. */
export function keep4Target(expires,needDates,today){
 const written=[...new Set((Array.isArray(needDates)?needDates:[]).filter(isCalendarDate))].sort();
 const left=written.filter(d=>d>=today);
 if(!written.length)return {target:expires,from:'expires',enough:false,allPast:false,needLeft:[]};
 if(!left.length)return {target:expires,from:'expires',enough:false,allPast:true,needLeft:[]};
 const after=left.filter(d=>d>expires);
 if(!after.length)return {target:expires,from:'expires',enough:true,allPast:false,needLeft:left};
 return {target:after[0],from:'need',enough:false,allPast:false,needLeft:left};
}

const registerState=(row,today)=>today<row.registerStart?'before':today<=row.registerEnd?'open':'closed';
const registerSoon=(row,today)=>{const s=registerState(row,today);return s==='open'||s==='before'&&daysBetween(today,row.registerStart)<=KEEP4_REGISTER_SOON_DAYS;};
const line=(row,today)=>row&&({round:row.round,registerStart:row.registerStart,registerEnd:row.registerEnd,exam:row.exam,announce:row.announce,register:registerState(row,today),source:row.source});

/** 후보 회차(만들 것 7): 접수가 닫히지 않았고, 발표일 ≤ 목표일, 시험일 ≥ 점검이 열리는 날(목표일 6개월 전). */
export function keep4Candidates(calendar,{target,checkFrom,today}){
 if(!calendar?.pbt)return [];
 return calendar.pbt.filter(r=>today<=r.registerEnd&&r.announce<=target&&r.exam>=checkFrom);
}
/** 권하는 회차: 시험일 ≤ 목표일 2개월 전인 가장 늦은 후보, 없으면 가장 이른 후보. */
export function keep4Recommend(candidates,target){
 if(!candidates.length)return null;
 const cut=addMonths(target,-2),early=candidates.filter(r=>r.exam<=cut);
 return early.length?early[early.length-1]:candidates[0];
}

/**
 * keep4Plan({announced, needDates, plannedRound, calendar, today, cycleId})
 * - announced: 발표일 'YYYY-MM-DD' 또는 ''(아직 적지 않음, 지움)
 * - needDates: 저장된 필요한 날 목록, plannedRound: keep4Room.plannedRound({cycleId, round, exam, announce, at}) 또는 null
 * - calendar: readTopikCalendar 결과. null이면 「읽지 못함」으로 회차를 권하지 않는다.
 * - cycleId: 지금 주기. 주면 다른 주기의 고른 회차는 읽지 않는다(plannedStale:true → 다음 쓰기에서 지운다).
 * 돌려주는 값은 HOST.md 「내 4급」 절에 적었다.
 */
export function keep4Plan({announced='',needDates=[],plannedRound=null,calendar=null,today,cycleId=null}={}){
 if(!isCalendarDate(today))return {ok:false,error:'today'};
 if(!announced)return {ok:false,error:'empty',home:calendar?.home||TOPIK_HOME};
 const keep=computeKeepLevel4(announced,today);
 if(!keep.ok)return {ok:false,error:keep.error,home:calendar?.home||TOPIK_HOME};
 const {target,from,enough,allPast,needLeft}=keep4Target(keep.expires,needDates,today);
 const checkFrom=addMonths(target,-6);
 const ended=today>target;
 const scoreEndedOn=!ended&&today>keep.expires?keep.expires:null;
 const home=calendar?.home||TOPIK_HOME;
 // 고른 회차: 같은 주기만 읽는다.
 const plannedOk=plannedRound&&typeof plannedRound==='object'&&Number.isInteger(plannedRound.round)&&isCalendarDate(plannedRound.exam)&&isCalendarDate(plannedRound.announce);
 const plannedStale=!!plannedOk&&cycleId!=null&&plannedRound.cycleId!==cycleId;
 let planned=null;
 // 지금 성적으로 충분하거나 기간이 끝났으면 고른 회차를 말하지 않는다(칸은 남아 필요한 날을 고치면 다시 보인다).
 if(plannedOk&&!plannedStale&&!enough&&!ended){
  const after=today>plannedRound.announce;
  const outside=plannedRound.announce>target||plannedRound.exam<checkFrom;
  // 접수가 끝나기 전까지는 고른 회차의 접수 기간도 싣는다. 「이 회차로 준비하기」만 누르고 아직 접수하지 않은 학생이 접수 주를 놓치지 않게.
  const row=calendar?.pbt?.find(r=>r.round===plannedRound.round),reg=row?registerState(row,today):'closed';
  planned={round:plannedRound.round,exam:plannedRound.exam,announce:plannedRound.announce,...(reg==='closed'?{}:{registerStart:row.registerStart,registerEnd:row.registerEnd,register:reg}),
   state:after?'after':today>plannedRound.exam?'waiting':'ahead',     // after: 발표일이 지났다 → 「새 발표일 적기」와 「이번에는 4급을 받지 못했어요」
   weeksLeft:today<=plannedRound.exam?Math.ceil(daysBetween(today,plannedRound.exam)/7):0,
   outside:!after&&outside};                                           // 필요한 날을 고쳐 후보 조건에서 벗어남 → 「다른 회차로 바꾸기」
 }
 const plannedActive=!!planned&&planned.state!=='after';
 // 회차 셈은 「지금 성적으로 충분해요」와 기간 끝남에서는 하지 않는다.
 const counting=!enough&&!ended;
 const calendarOk=!!calendar?.pbt;
 const candidates=counting&&calendarOk?keep4Candidates(calendar,{target,checkFrom,today}):[];
 const recommended=keep4Recommend(candidates,target);
 const covered=calendarOk&&target<=calendar.coveredUntil;
 const ifMissed=recommended?candidates.filter(r=>r.exam>recommended.exam):[];
 // 권한 회차가 마지막 기회인데 그보다 이른 후보가 있으면 함께 보인다(한 번 더 볼 기회가 있다는 뜻).
 const earlier=recommended&&!ifMissed.length?candidates.filter(r=>r.exam<recommended.exam):[];
 // 접수가 닫혔는데 고른 회차가 없으면, 시험일까지 「접수했다면 이 회차로 준비하기」. 권고는 접수가 열린 동안의 후보에서 나오므로
 // 닫힌 회차를 하나로 다시 고르지 않고, 조건에 맞는 닫힌 회차를 접수 마감이 늦은 차례로 모두 낸다(권한 대로 접수한 학생이 늘 제 회차를 찾는다).
 let closedOffers=[];
 if(counting&&calendarOk&&!plannedActive){
  const all=calendar.pbt.filter(r=>r.announce<=target&&r.exam>=checkFrom&&today<=r.exam);
  closedOffers=all.filter(r=>registerState(r,today)==='closed').sort((a,b)=>a.registerEnd<b.registerEnd?1:-1).map(r=>line(r,today));
 }
 // 다음 접수 줄: 고른 회차가 없을 때 권한 회차의 접수가 8주 안에 열리거나 열려 있으면.
 const nextRegister=!plannedActive&&recommended&&registerSoon(recommended,today)?line(recommended,today):null;
 // 고른 회차가 있을 때: 그 발표 전에 접수가 끝나는 다음 후보. 이번에 4급을 받지 못했을 때 볼 시험이라, 고른 시험보다 뒤에 치르는 회차만 센다.
 const beforeResult=plannedActive?candidates.filter(r=>r.exam>planned.exam&&r.registerEnd<planned.announce&&registerSoon(r,today)).map(r=>line(r,today)):[];
 // 안내 한 줄: 회차가 없을 때와 범위 밖일 때만 말한다. 짐작한 날짜는 만들지 않는다.
 let notice=null;
 if(counting){
  if(!calendarOk)notice='calendarMissing';                    // TOPIK 누리집으로만
  else if(plannedActive)notice=null;                         // 고른 회차로 준비하는 동안에는 다른 회차가 없다는 말이 필요 없다
  else if(!candidates.length)notice=covered?'noneLeft':'notAnnounced';
  else if(!covered)notice='laterUnknown';                    // 아는 후보는 권하되 그 뒤 회차는 공고 전
 }
 const lastChance=!!recommended&&covered&&!ifMissed.length;   // 「놓치면 목표일 전에 나오는 성적이 없어요」
 // 구간
 const prepareFrom=plannedActive?addDays(planned.exam,-56):addDays(addMonths(target,-2),-56);
 const phase=enough?'enough':ended?'ended':today>=prepareFrom&&(!plannedActive||today<=planned.announce)?'prepare':today>=checkFrom?'check':'usual';
 return {ok:true,announced:keep.announced,expires:keep.expires,keep,
  target,targetFrom:from,needLeft,needAllPast:allPast,enough,ended,scoreEndedOn,
  checkFrom,prepareFrom,phase,
  calendar:calendarOk?'ok':'missing',coveredUntil:calendarOk?calendar.coveredUntil:null,home,
  candidates:candidates.map(r=>line(r,today)),recommended:line(recommended,today),ifMissed:ifMissed.map(r=>line(r,today)),lastChance,
  nextRegister,closedOffers,earlier:earlier.map(r=>line(r,today)),planned,plannedStale,beforeResult,notice,
  ibt:calendarOk?(calendar.ibt||[]).filter(r=>r.exam>=today).map(r=>({round:r.round,exam:r.exam})):[]};
}
