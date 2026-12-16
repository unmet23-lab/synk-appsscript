// 제품 등록기와 분리한 실행형 예시. PC, 달력, 알림에는 쓰지 않는다.
// 서울 한 주의 시계 계산만 검증한다. 반복 일정이나 일반 자연어를 처리하지 않는다.
import {evaluateVoiceUtterance} from '../../../packages/motif/src/voice-vessel.mjs';
import {meeting, project} from './가상자료.mjs';

const pad = x => String(x).padStart(2, '0');
const clock = m => pad(Math.floor(m/60)) + ':' + pad(m%60);
const minute = s => typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)
  ? Number(s.slice(0,2))*60 + Number(s.slice(3)) : NaN;
const dateOf = (d, zone) => new Intl.DateTimeFormat('sv-SE', {
  year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone
}).format(d);
const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();
function shift(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}

export function workday(date, offset, closed=[]) {
  const step = Math.sign(offset);
  for(let todo=Math.abs(offset);todo>0;){
    date=shift(date,step);
    if(![0,6].includes(weekday(date)) && !closed.includes(date)) todo--;
  }
  return date;
}

export function transcript({said, spokenAt, zone, confidence, backgroundNoise}) {
  if (!Number.isFinite(confidence) || confidence<=0 || confidence>1 ||
      typeof backgroundNoise!=='boolean' || typeof said!=='string') return null;
  const turn = evaluateVoiceUtterance({text:said,inputMode:'voice',confidence,backgroundNoise});
  if (turn.action!=='proceed' || !turn.store_allowed) return null;
  // 명확한 다음 주 요일, 오전/오후와 한 시각만 허용해 나머지는 사람이 확인하게 한다.
  const match = /^다음\s*주\s*([월화수목금토일])요일\s*(오전|오후)\s*(한|두|세|네|1[0-2]|[1-9])\s*시(?:\s*([0-5]?\d)분)?(?:에)?\s+(?:[가-힣]+\s+)?(?:미팅|상담)(?:\s*잡아\s*줘)?$/u.exec(said.trim());
  if (!match || !zone || !/(?:Z|[+-]\d\d:\d\d)$/.test(spokenAt)) return null;
  const [,day,period,h,m] = match;
  const hour = ({한:1,두:2,세:3,네:4}[h] || Number(h))%12 + (period==='오후'?12:0);
  let today;
  try {today=dateOf(new Date(spokenAt),zone);} catch {return null;}
  const next = 7-(weekday(today)+6)%7+'월화수목금토일'.indexOf(day);
  return {date:shift(today,next),time:clock(hour*60+Number(m||0))};
}

function interval({start,end,before=0,after=0}) {
  const stop=end==='24:00'?1440:minute(end);
  if (![before,after].every(n=>Number.isInteger(n)&&n>=0) || !(minute(start)<stop)) return null;
  return [minute(start)-before,stop+after];
}

export function options(input) {
  const wanted = transcript(input);
  if (!wanted || !Array.isArray(input.busy)) return [];
  const {before,after,minutes,preferred,pause,open,close}=input;
  const hours=interval({start:open,end:close});
  if (!Array.isArray(pause) || input.busy.some(o=>!o || typeof o!=='object')) return [];
  const blocked=[...input.busy,{start:pause[0],end:pause[1]}].map(interval);
  if (!hours || blocked.includes(null) || ![before,after,minutes].every(n=>Number.isInteger(n)&&n>=0) || !minutes) return [];
  const target=minute(wanted.time), morning=minute(input.morning), afternoon=minute(input.afternoon);
  if (!(morning<720 && afternoon>=720)) return [];
  const preferredHalf=preferred==='afternoon'?1:0;
  const score=t=>Math.abs(t-(t<720 ? morning : afternoon)) + (Number(t>=720)===preferredHalf ? 0 : 1440);
  const free=t=> t-before>=hours[0] && t+minutes+after<=hours[1] &&
    blocked.every(([lo,hi])=>t+minutes+after<=lo || t-before>=hi);
  const pool=[];
  for(let t=0;t<1440;t+=30) if(free(t)) pool.push(t);
  pool.sort((a,b)=>score(a)-score(b) || a-b);
  const first=free(target)?target:pool[0];
  if(first===undefined)return [];
  const other=pool.find(t=>(t<720)!==(first<720)) ?? pool.find(t=>t!==first);
  return [first,other].filter(t=>t!==undefined).map(clock);
}

// FreeBusy 시험 대역. 실데이터 조회와 토큰 처리는 하지 않는다.
// 서울 자정부터 다음 자정까지 한 범위에서, 일부 실패를 빈 시간으로 바꾸지 않는다.
export function googleBusy(data,span) {
  const start=Date.parse(span.timeMin), end=Date.parse(span.timeMax);
  const primary=data?.calendars?.primary;
  if (end-start!==86400000 || start%86400000!==15*3600000 ||
      Date.parse(data?.timeMin)!==start || Date.parse(data?.timeMax)!==end ||
      !Array.isArray(primary?.busy) || (primary.errors!==undefined && (!Array.isArray(primary.errors) || primary.errors.length)) || data.error) return null;
  const result=[];
  for(const slot of primary.busy) {
    const a=Date.parse(slot?.start), b=Date.parse(slot?.end);
    if (!(b>a && a<end && b>start) ||
        ![slot.start,slot.end].every(s=>typeof s==='string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(s))) return null;
    const from=Math.max(0,Math.floor((a-start)/60000));
    const to=Math.min(1440,Math.ceil((b-start)/60000));
    result.push({start:clock(from),end:clock(to)});
  }
  return result;
}

export function trip(start,travel,setup,online) {
  const depart=minute(start)-travel-setup;
  return online || !(depart>=0) ? null : clock(depart);
}

export function notify(seen,item,now,pausedUntil=0) {
  if (!item.active || seen.has(item.key) || !(now>=pausedUntil && now>=item.from && now<item.until)) return false;
  seen.add(item.key);
  return true;
}

export function followUp(status, job) {
  if (status.outcome!=='requested' || status.consent!==true || status.replied!==false ||
      status.fresh!==true || status.cancelled!==false) return null;
  return job.client+' 담당자님, 금요일에 요청하신 '+job.product+' 구성안과 견적을 준비했습니다. 두 편 중 먼저 공개할 제품과 사진 사용 가능 여부를 알려 주시면 촬영 순서를 맞추겠습니다.';
}

const won = n => n.toLocaleString('ko-KR')+'원';
const task = (time,title,body) => ({time,title,body});
function day(date,title,summary,...items){
  const [,month,d]=date.split('-');
  return {date:Number(month)+'월 '+Number(d)+'일',weekday:'일월화수목금토'[weekday(date)],title,summary,items};
}

export function preview() {
  const {date}=transcript(meeting);
  const {client,format,count,unit,revisions}=project;
  const ok={outcome:'requested',consent:true,replied:false,cancelled:false,fresh:true};
  const slots=options(meeting).map(time=>{
    const leave=trip(time,meeting.before,0,false), end=clock(minute(time)+meeting.minutes);
    return {time,leave,end,days:[
      day(workday(date,-4),'상담 내용 정리',client+'이 첫 신제품을 알릴 영상 두 편을 문의했습니다.',
        task('09:00','지난 상담에서 확인한 내용',format+' '+count+'편입니다. 첫 편은 제품을 꺼내는 순간, 두 번째 편은 실제로 사용하는 모습을 보여 주기로 했습니다.'),
        task('09:20','사진 사용 확인','공개해도 되는 제품 사진이 있는지 미팅에서 확인하세요. 승인 전까지는 사진을 넣지 않았습니다.')),
      day(workday(date,-2),'제안서와 견적','가격표 기준 예상 금액은 '+won(unit*count)+'입니다.',
        task('10:00','영상 구성안','첫 편은 포장을 여는 손에서 시작해 제품의 크기와 색을 보여 줍니다.\n두 번째 편은 같은 제품을 쓰기 전과 후를 같은 각도로 촬영합니다.'),
        task('10:30','견적 검토본',format+' '+count+'편\n'+won(unit)+' × '+count+'편 = '+won(unit*count)+'\n기본 수정 '+revisions+'회 포함. 촬영 장소와 추가 비용은 협의 전입니다.')),
      day(workday(date,-1),'최종 검토','금요일 '+time+' 미팅 전에 한 가지만 더 확인하세요.',
        task('11:00','내일 가져갈 자료','영상 두 편의 구성안과 견적 검토본을 대조했습니다.\n제품 사진 사용 승인은 아직 받지 못했습니다. 승인 전에는 글로 만든 구성안만 보여 주세요.')),
      day(date,'거래처 미팅',leave+' 출발, '+time+' '+client+' 미팅입니다.',
        task(leave,'출발 준비','이동 시간은 30분으로 잡았습니다. 검토한 견적과 두 편의 구성안을 챙기세요.'),
        task(time,client+' 미팅',end+' 종료 예정입니다. 첫 공개 제품과 촬영 장소, 사진 사용 여부를 확인하세요.')),
      day(workday(date,1),'후속 연락','요청받은 자료를 확인하고 답장을 검토하세요.',
        task('10:00','답장 초안',followUp(ok,project)),
        task('10:15','보내기 전 확인','승인한 파일을 직접 첨부하세요. 계약과 입금은 아직 확인되지 않았습니다. 답장을 받으면 추가 연락은 보류합니다.'))
    ]};
  });
  return {said:meeting.said,conflict:'오후 2시부터 4시까지 개인 일정이 있습니다. 미팅 앞뒤로 이동 시간 30분씩을 비워 뒀습니다.',options:slots};
}
