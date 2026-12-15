// 「휴대폰 달력에 넣기」 파일(내 4급 장 만들 것 7). PATH의 settle-shape.mjs처럼 기기에서 만들고 서버로 보내지 않는다.
// 넣는 일정: 아직 오지 않은 날만. 다시 준비를 시작하는 날(「지금 성적으로 충분해요」나 기간 끝남이 아닐 때)과 고른 회차(없으면 권한 회차)의 접수 첫날과 마지막 날.
// 종일 일정이고 그날 아침 9시 알림을 단다. 넣을 일정이 없으면 빈 목록과 빈 글('')을 돌려주고 화면은 단추를 두지 않는다.
const TITLES=Object.freeze({
 check:{ko:'TOPIK 4급 준비를 다시 시작하는 날',en:'Start preparing for TOPIK level 4 again',mn:'TOPIK-ийн 4-р түвшинд дахин бэлдэж эхлэх өдөр'},
 registerStart:{ko:n=>`TOPIK ${n}회 접수 시작`,en:n=>`TOPIK test ${n}: registration opens`,mn:n=>`TOPIK ${n}-р шалгалтын бүртгэл эхэлнэ`},
 registerEnd:{ko:n=>`TOPIK ${n}회 접수 마지막 날`,en:n=>`TOPIK test ${n}: last day to register`,mn:n=>`TOPIK ${n}-р шалгалтын бүртгэлийн сүүлийн өдөр`},
});
const NOTE={ko:'나의 서울 드라마 「내 4급」에서 넣은 일정이에요. 접수는 TOPIK 누리집에서 해요',en:'Added from My Seoul Drama, My Level 4. Register on the TOPIK site',mn:'«Миний 4-р түвшин»-ээс нэмсэн. Бүртгэлийг TOPIK сайтаас хийнэ'};
/** plan(keep4Plan 결과) → [{id, date, kind, round?}]. */
export function keep4CalendarEvents(plan,today){
 if(!plan?.ok||!today)return [];
 const out=[];
 if(!plan.enough&&!plan.ended&&plan.checkFrom>today)out.push({id:'check',date:plan.checkFrom,kind:'check'});
 // 회차를 골라 준비하는 동안에는 그 회차의 접수일만 넣는다(접수가 끝났으면 없다). 고르지 않은 회차의 접수일은 넣지 않는다.
 const pl=plan.planned,r=pl&&pl.state!=='after'?(pl.registerStart?pl:null):plan.recommended;
 if(r){
  if(r.registerStart>today)out.push({id:`r${r.round}-start`,date:r.registerStart,kind:'registerStart',round:r.round});
  if(r.registerEnd>today)out.push({id:`r${r.round}-end`,date:r.registerEnd,kind:'registerEnd',round:r.round});
 }
 return out.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
const compact=d=>d.replace(/-/g,'');
const next=d=>new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10);
export const icsEscape=s=>String(s).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
// 75바이트 줄 접기(RFC 5545). 한글을 바이트 중간에서 자르지 않는다.
export function icsFold(text){
 const enc=new TextEncoder(),out=[];let cur='',size=0;
 for(const ch of text){const n=enc.encode(ch).length;if(size+n>(out.length?74:75)){out.push(cur);cur='';size=0;}cur+=ch;size+=n;}
 out.push(cur);return out.join('\r\n ');
}
/** plan → .ics 글. 넣을 일정이 없으면 ''. stamp: 만든 때(ms 또는 Date), cycleId: 같은 주기의 일정이 휴대폰 달력에서 겹치지 않게 UID에 쓴다(날짜는 싣지 않는다). */
export function keep4Ics(plan,{today,lang='ko',stamp=Date.now(),cycleId='cy'}={}){
 const events=keep4CalendarEvents(plan,today);if(!events.length)return '';
 const L=['ko','en','mn'].includes(lang)?lang:'ko';
 const dt=new Date(stamp).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
 const home=typeof plan.home==='string'&&/^https:\/\/\S+$/.test(plan.home)?plan.home:'https://www.topik.go.kr/';
 const id=String(cycleId).replace(/[^A-Za-z0-9_-]/g,'').slice(0,60)||'cy';
 const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SYNK//WORLD keep4//'+L.toUpperCase(),'CALSCALE:GREGORIAN'];
 for(const e of events){
  const t=TITLES[e.kind][L],summary=typeof t==='function'?t(e.round):t;
  rows.push('BEGIN:VEVENT',`UID:keep4-${id}-${e.id}@world.synk.im`,`DTSTAMP:${dt}`,`DTSTART;VALUE=DATE:${compact(e.date)}`,`DTEND;VALUE=DATE:${compact(next(e.date))}`,
   `SUMMARY:${icsEscape(summary)}`,`DESCRIPTION:${icsEscape(NOTE[L]+': '+home)}`,'TRANSP:TRANSPARENT',
   // 종일 일정의 시작(0시)에서 9시간 뒤 = 그날 아침 9시.
   'BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${icsEscape(summary)}`,'TRIGGER:PT9H','END:VALARM','END:VEVENT');
 }
 rows.push('END:VCALENDAR');
 return rows.map(icsFold).join('\r\n')+'\r\n';
}
