// 프로젝트 제안과 인재풀 접수는 같은 주소를 쓰더라도 별도 단계다. 실제 입금은 입금 증빙을 확인한 뒤에만 다룬다.
import {key,publicUrl} from './선별.mjs';
import {postSite} from './공개외주글.mjs';
import {officialPage,partnerSite} from './발주경로.mjs';
export function partners(data,day){
  return (data?.rows||[]).filter(x=>x?.url&&publicUrl(x.url)===x.url&&
    (partnerSite(x.url)||postSite(x.url)&&x.channel===postSite(x.url)||x.channel==='공식 사이트'&&(x.host===new URL(x.url).hostname.replace(/^www\./,'')||officialPage(x.url,x)))&&x.id===key(x.url)&&x.first<=day&&x.day<=day&&
    (x.state==='인재풀'||x.state==='대행사 조건 확인'||x.wasLead)).map(x=>{
    const pool=x.state==='인재풀',open=x.day===day&&(pool||x.state==='대행사 조건 확인')&&(!x.deadline||x.deadline>=day);
    return {id:x.id,url:x.url,date:x.day,first:x.first,deadline:x.deadline||'',type:'외주 파트너',kind:'partner',
      product:'PULSE',priority:0,estimate:x.rate,tags:[...(x.agency?['대행사 발주 근거']:[]),...(x.repeat?['정기 협업 언급']:[])],
      flags:[],f:{stamp:x.stamp||'unknown'},pool,open,project:x.state==='대행사 조건 확인',projectDays:x.projectDays,scope:x.scope};
  });
}
export function quote(hours,expenses,units=1){
  if(!Number.isFinite(hours)||hours<=0||hours>100000||!Number.isSafeInteger(expenses)||expenses<0||!Number.isSafeInteger(units)||units<=0)throw Error('편수, 실제 작업 시간과 비용 확인');
  const cost=Math.ceil(Number((hours*30000).toFixed(6)))+expenses;
  if(!Number.isSafeInteger(cost)||units>100000)throw Error('입력 범위 확인');
  const unit=Math.ceil(cost/(7000*units))*10000;
  return {unit,cost,total:unit*units};
}
export function plan(x){
  const won=n=>n.toLocaleString('ko-KR')+'원';
  const time=x.estimate?.hours||4,overhead=10000;
  const first=quote(time,overhead);
  const count=x.estimate?.monthly?.fixed?x.estimate.monthly.count:4;
  const next=quote(time*count,overhead*count,count);
  const unit=Math.max(first.unit,x.estimate?.low||0);
  return ['## 유료 첫 작업과 다음 발주','',
    x.pool?'인재풀 등록 단계입니다. 실제 의뢰가 오기 전에는 단가나 물량을 약속하지 않습니다.':'발주처가 제공하는 원본과 최종 승인자를 확인합니다.',
    '첫 유료 1편은 원본 분량, 러닝타임, 세로형 규격, 자막, 음향, 수정 횟수와 지급일을 합의합니다. 광고주와 대행사의 수정 요청은 취합해서 받습니다.',
    '다른 첫 장면과 문구, 화면비별 파생본, 기획, 성과 보고, 원본 파일 인도와 대행사 명의 납품은 범위와 사용권을 별도 협의합니다.',
    '내부 가정으로 시간당 3만 원, 편당 기타 비용 1만 원, 조율과 수정 포함 '+time+'시간이면 편당 원가는 '+won(first.cost)+'입니다. 세전 잔액률 30%와 공고 하한을 함께 반영한 검토액은 '+won(unit)+'입니다.',
    '한 편 납품 후 실제 작업 시간과 지급액을 기록합니다. 같은 조건으로 월 '+count+'편을 맡는 예시는 '+time*count+'시간, 총 '+won(unit*count)+', 세전 잔액 '+won(unit*count-next.cost)+'입니다. 일정, 수수료, 권리 비용과 보장 편수를 확인하기 전에는 매출로 계산하지 않습니다.',
    '두 번째 의뢰를 받으면 추가 발주 증빙을 따로 기록합니다. 정기계약에는 월 최소 편수, 이월 여부, 초과 단가, 피드백 기한과 정산일을 명시합니다.',
    '','포트폴리오는 두 자체 제작물의 실제 담당 범위를 명시합니다.','[잠깐](https://synk.im/studio/#work-jamkkan)  [NOCTIN 데뷔 필름](https://synk.im/studio/#work-noctin)',''];
}
export function balanceOf(x,events,verified,actual){
  if(!actual?.receipt||!Array.isArray(events)||!Number.isSafeInteger(actual.units))return '';
  const payment=events.find(e=>e.id===x.id&&e.stage==='입금'&&e.at>=x.first&&e.receipt===actual.receipt&&verified(e));
  if(!payment||payment.amount!=null&&payment.amount!==actual.paid||payment.currency&&payment.currency!=='KRW')return '';
  const {hours,expenses,units,paid}=actual;
  if(!Number.isSafeInteger(paid)||paid<=0)return '';
  let q;try{q=quote(hours,expenses,units);}catch{return '';}
  const balance=paid-q.cost;
  return {balance,q,paid,units,hours};
}
export function realized(x,events,verified,actual){
  const result=balanceOf(x,events,verified,actual);
  if(!result)return '';
  const {balance,q,paid,units,hours}=result;
  return '입금 증빙에 연결해 기록한 금액 '+paid.toLocaleString('ko-KR')+'원, '+units+'편의 실제 투입 '+hours+'시간, 시간당 3만 원을 가정한 세전 잔액 '+balance.toLocaleString('ko-KR')+'원. 다음 편은 '+q.unit.toLocaleString('ko-KR')+'원 이상으로 검토합니다.';
}
