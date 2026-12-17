// TOPIK 시험 달력 읽기(내 4급 장 만들 것 7, 한국어 앱 체계 설계 6절). 파일은 topik-calendar.json 하나다.
// 꼴을 검사해 깨진 회차는 버리고, 파일 자체가 깨졌으면 null을 돌려준다(그때 화면은 회차를 권하지 않고 TOPIK 누리집으로만 돌린다).
// 날짜를 짐작해 채우지 않는다. 실린 날짜만 돌려준다.
export const TOPIK_HOME='https://www.topik.go.kr/';
export const TOPIK_CALENDAR_URL=new URL('./topik-calendar.json',import.meta.url).href;
const DATE=/^(\d{4})-(\d{2})-(\d{2})$/;
export function isCalendarDate(value){
 const m=typeof value==='string'&&DATE.exec(value);if(!m)return false;
 const d=new Date(Date.UTC(+m[1],m[2]-1,+m[3]));
 return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===m[2]-1&&d.getUTCDate()===+m[3];
}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const https=v=>typeof v==='string'&&v.length<=500&&/^https:\/\/[^\s]+$/.test(v);
const round=v=>Number.isInteger(v)&&v>0&&v<1000;
// 몽골 시험장 날짜(선택 칸 abroad.MN). 꼴이 틀리면 이 칸만 버리고 국내 회차는 그대로 읽는다.
function abroadRow(row,announce){
 if(!object(row)||![row.receiptStart,row.receiptEnd,row.exam,row.checked].every(isCalendarDate)||!https(row.source))return null;
 if(!(row.receiptStart<=row.receiptEnd&&row.receiptEnd<row.exam&&row.exam<=announce))return null;
 return Object.freeze({receiptStart:row.receiptStart,receiptEnd:row.receiptEnd,exam:row.exam,source:row.source,checked:row.checked});
}
function pbtRow(row){
 if(!object(row)||!round(row.round))return null;
 const {registerStart,registerEnd,exam,announce}=row;
 if(![registerStart,registerEnd,exam,announce,row.checkedAt].every(isCalendarDate)||!https(row.source))return null;
 // 접수 시작 ≤ 접수 끝 < 시험일 ≤ 발표일. 어긋나면 그 회차만 버린다.
 if(!(registerStart<=registerEnd&&registerEnd<exam&&exam<=announce))return null;
 const abroadMN=abroadRow(row.abroad?.MN,announce);
 return Object.freeze({kind:'pbt',round:row.round,registerStart,registerEnd,exam,announce,source:row.source,checkedAt:row.checkedAt,...(abroadMN?{abroadMN}:{})});
}
function ibtRow(row){
 if(!object(row)||!round(row.round)||!isCalendarDate(row.exam)||!isCalendarDate(row.checkedAt)||!https(row.source))return null;
 return Object.freeze({kind:'ibt',round:row.round,exam:row.exam,source:row.source,checkedAt:row.checkedAt});
}
const uniq=rows=>{const seen=new Set();return rows.filter(r=>r&&!seen.has(r.round)&&seen.add(r.round)).sort((a,b)=>a.exam<b.exam?-1:a.exam>b.exam?1:a.round-b.round);};
/** 달력 원문(객체)을 검사한다. → {coveredUntil, home, pbt:[…], ibt:[…], dropped} 또는 null(읽을 수 없음). */
export function readTopikCalendar(raw){
 if(!object(raw)||raw.version!==1||!isCalendarDate(raw.coveredUntil)||!Array.isArray(raw.pbt)||raw.ibt!==undefined&&!Array.isArray(raw.ibt))return null;
 const pbtIn=raw.pbt.slice(0,200),ibtIn=(raw.ibt||[]).slice(0,200);
 const pbt=uniq(pbtIn.map(pbtRow)),ibt=uniq(ibtIn.map(ibtRow));
 // coveredUntil 뒤의 회차는 「모두 실었다」의 범위 밖이라 싣지 않는다.
 const inside=pbt.filter(r=>r.exam<=raw.coveredUntil);
 return Object.freeze({coveredUntil:raw.coveredUntil,home:https(raw.home)?raw.home:TOPIK_HOME,pbt:Object.freeze(inside),ibt:Object.freeze(ibt.filter(r=>r.exam<=raw.coveredUntil)),
  dropped:pbtIn.length-inside.length+ibtIn.length-ibt.filter(r=>r.exam<=raw.coveredUntil).length});
}
/** 파일을 받아 읽는다. 못 받거나 깨졌으면 null. */
export async function loadTopikCalendar(url=TOPIK_CALENDAR_URL,{fetch:get=globalThis.fetch}={}){
 try{const res=await get(url,{cache:'no-cache'});if(!res?.ok)return null;return readTopikCalendar(await res.json());}catch{return null;}
}
