// 개인 일정은 오늘 자정부터의 분 단위로 PC 메모리에서만 계산한다.
// 제목, 상세 시각, 참석자, 계정, 메일 제목, 수신자는 결과에 넣지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {mailStats,offset,scheduleCounts} from './인계자료.mjs';
import {DAY} from './선별.mjs';
import {expirations} from './구독점검.mjs';

export function eveningCheck(dir,day){
  try{
    const stamp=fs.readFileSync(path.join(dir,day+'.저녁확인'),'utf8').trim();
    const first=fs.readFileSync(path.join(dir,'오늘.md'),'utf8').split(/\r?\n/,1)[0];
    if(first==='# '+day+' 개인 비서 메모'&&stamp===day)return {결과:'받음'};
  }catch{}
  return {결과:'미완료',까닭:'저녁 개인 비서 점검 누락 또는 자료 미확인'};
}

// 이 정보는 개인 메모에만 붙인다. 회사 보고, 모델 요청과 캐시에 섞지 않는다.
export function preparation(dir,day,book){
  const lines=[],yesterday=offset(day,1);
  let present=false;
  try{
    const first=fs.readFileSync(path.join(dir,yesterday+'.md'),'utf8').split(/\r?\n/,1)[0];
    present=first==='# '+yesterday+' 개인 비서 메모';
  }catch{}
  if(!present)lines.push('전날 개인 메모가 없습니다. 저녁 예약과 PC 실행 여부를 확인하세요.');
  try{
    const dates=expirations(fs.readFileSync(book,'utf8'),day).filter(x=>x.days>=0&&x.days<=7);
    for(const d of dates)lines.push(d.name+' '+d.date+' '+d.kind+(d.cancelled?' (자동 갱신 해지 기록)':'')+'. 구독 장부 기준입니다.');
  }catch{lines.push('구독 만료 일정을 읽지 못했습니다.');}
  return lines;
}

const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999;
export function calendarRisk(values,after=0){
  if(values==null)return null;
  if(!Array.isArray(values)||values.length>2000||values.some(x=>!Array.isArray(x)||x.length!==2||
    !x.every(count)||x[0]>=x[1]||x[1]>2880))throw Error('일정 구간 확인');
  let end=null,conflicts=0,short=0;
  for(const [a,b] of values.filter(x=>x[1]>after).sort((a,b)=>a[0]-b[0])){
    if(end!==null&&a<end)conflicts++;
    else if(end!==null&&a-end<15)short++;
    end=Math.max(b,end??0);
  }
  return {겹침:conflicts,준비부족:short};
}

export function personalCheck(dir,day,calendar,extra,now=Date.now(),checked=false){
  if(!extra||typeof extra!=='object'||Array.isArray(extra)||Object.keys(extra).some(k=>!['busy','waiting24h'].includes(k)))throw Error('개인 입력 확인');
  if(extra.waiting24h!=null&&!count(extra.waiting24h))throw Error('답장 수 확인');
  const start=Date.parse(day+'T00:00:00+09:00');
  const counts=scheduleCounts(calendar);
  const known=counts?.오늘!=null&&counts.내일!=null;
  const total=known?counts.오늘+counts.내일:null;
  const intervals=calendarRisk(extra.busy,Math.max(0,(now-start)/60000));
  if(intervals&&known&&extra.busy.length>total)throw Error('일정 수 확인');
  // 기존 건수 입력도 유지한다. 두 날을 모두 확인해 일정이 한 건 이하라면 서로 겹칠 두 일정이 없다.
  const risk=!known?null:total<=1?{겹침:0,준비부족:0}:extra.busy?.length===total?intervals:null;
  if(checked)return {일정점검:risk,일정수:counts,날짜:day};
  // 과거 초안은 보낸 편지함과 대조하지 않았으므로 답장 지연으로 분류하지 않는다.
  let old=0,seen=0;
  for(let i=1;i<=3;i++){
    const d=offset(day,i),f=path.join(dir,d+'.md');
    try{
      const st=fs.statSync(f);
      if(!st.isFile()||st.size>1024*1024||now-st.mtimeMs<DAY)continue;
      const data=mailStats(fs.readFileSync(f,'utf8'),d);if(!data)continue;
      seen++;old+=data.답장초안;
    }catch{}
  }
  return {일정점검:risk,답장지연:extra.waiting24h??null,이전초안:seen?old:null};
}

export function privateLines(data){
  const r=data.일정점검;
  return [
    r?'남은 일정 중 겹치는 일정 '+r.겹침+'건, 다음 일정까지 준비 시간이 15분 미만인 경우 '+r.준비부족+'건입니다.':
      data.일정수?.오늘!=null&&data.일정수.내일!=null?'일정 건수만 확인했습니다. 시작과 종료 시각이 없어 겹침과 준비 간격은 미확인입니다.':'일정 간격을 확인하지 못했습니다.',
    ...(data.메일대조?mailLines(data.메일대조):[data.답장지연==null?'24시간 이상 답장을 기다리는 메일 수는 확인하지 못했습니다.':'확인된 24시간 이상 답장 대기 '+data.답장지연+'건입니다.']),
    ...(data.이전초안?['지난 사흘 요약 중 24시간이 지난 초안이 '+data.이전초안+'건입니다. 이미 회신했을 수 있으니 발송 여부를 확인하세요.']:[])
  ];
}

const actions={반송:'반송 원인 확인',보안:'계정 보안 확인',결제:'결제 실패 확인',서류:'서류 요청 확인',계약:'계약 회신',견적:'견적 회신',일정:'일정 조율',참여:'참가 의사 회신',회신:'기타 답장'};
export function mailLines(check){
  if(!check.complete)return ['메일 대조 미완료. 모든 수신함과 보낸편지함을 확인하지 못했습니다.'];
  const lines=[];
  for(const [key,label] of Object.entries(actions)){
    const n=check.counts[key];
    if(count(n)&&n)lines.push(label+' '+n+'건');
  }
  const result=lines.length?['최근 7일간 조치할 메일은 '+lines.join(', ')+'입니다.']:[];
  if(check.waiting24h)result.push('이 중 24시간 이상 지난 답장 요청은 '+check.waiting24h+'건입니다.');
  if(check.uncertain)result.push('발송 여부가 불명확한 메일은 조치 건수에서 제외했습니다.');
  return result;
}

export function privateFallback(d){
  const items=[];
  if(d.일정점검?.겹침)items.push('겹치는 일정 먼저 확인');
  if(d.일정점검?.준비부족)items.push('연달아 있는 일정의 준비 자료 확인');
  if(d.답장지연)items.push('오래 기다린 답장 확인');
  if(d.메일?.중요알림)items.push('중요 메일 확인');
  if(d.메일?.답장초안||d.이전초안)items.push('초안과 실제 발송 여부 대조');
  if(d.메일대조&&!d.메일대조.complete)items.push('메일 대조가 끝나지 않아 회신 필요 여부는 미확인입니다.');
  if(!d.일정점검||(!d.메일&&!d.메일대조))items.push('조회하지 못한 항목 확인');
  return items.join(' → ')||'내일 일정을 확인하고 준비 자료를 챙기세요.';
}
