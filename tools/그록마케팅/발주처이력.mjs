// 공개된 업체의 서로 다른 의뢰만 비교한다. 동일 회사 추정은 발주 보장이나 거래 실적이 아니다.
import {DAY,key,publicUrl} from './선별.mjs';
import {recent} from './반복발주.mjs';
import {loadBook,readFile} from './속보장부.mjs';
import path from 'node:path';

const eligible=r=>r&&/^[a-f0-9]{16}$/.test(r.buyer)&&r.work&&publicUrl(r.url)===r.url&&
  !['제외','재게시 확인','협업 후보','원문 조건 미충족'].includes(r.status);
export function buyerStats(records,day,events=[]){
  const groups=new Map(),urls=new Set();
  for(const r of records){
    if(!r?.url||urls.has(r.url))continue;
    urls.add(r.url);
    const age=Date.parse(day)-Date.parse(r.date);
    if(!eligible(r)||!/^20\d\d-\d\d-\d\d$/.test(r.date)||!Number.isFinite(age)||age<0||age>180*DAY)continue;
    if(!groups.has(r.buyer))groups.set(r.buyer,[]);
    groups.get(r.buyer).push(r);
  }
  const result=[];
  for(const [buyer,all] of groups){
    const unique=[],titles=new Set();
    for(const r of all.sort((a,b)=>b.date.localeCompare(a.date))){
      if(titles.has(r.work))continue;
      titles.add(r.work);unique.push(r);
    }
    if(!unique.length)continue;
    const dates=[...new Set(unique.map(r=>r.date))];
    const gaps=dates.slice(1).map((d,i)=>(Date.parse(dates[i])-Date.parse(d))/DAY).sort((a,b)=>a-b);
    const low=unique.map(r=>r.rate?.low).filter(Number.isSafeInteger);
    const agency=unique.some(r=>r.agency===true),repeat=unique.some(r=>r.repeat);
    const won=new Set(events.filter(e=>['계약','정기계약'].includes(e.stage)&&e.at<=day&&all.some(r=>key(r.url)===e.id&&r.date<=e.at)).map(e=>e.id));
    const regular=gaps.length>=2&&gaps.at(-1)<=gaps[0]*2;
    const middle=Math.floor(gaps.length/2);
    const median=regular?Math.round((gaps[middle]+gaps[Math.floor((gaps.length-1)/2)])/2):0;
    const watch=regular?new Date(Date.parse(dates[0])+DAY*median).toISOString().slice(0,10):'';
    const profitable=unique.some(r=>r.rate?.grade==='우선 검토'&&r.rate?.net>0);
    result.push({buyer,unique,agency,repeat,won:won.size,gaps,watch,low,
      score:Number(agency)*4+Number(repeat)*2+Number(unique.length>1)*4+Number(profitable)*4+Number(won.size>0)*3});
  }
  return result.sort((a,b)=>b.score-a.score||b.unique[0].date.localeCompare(a.unique[0].date));
}
export function buyerReport(dir,day,events){
  const errors=[],today=loadBook(dir,day);
  const past=recent(dir,day,errors);
  const data=[...Object.values(today?.changes||{}).map(x=>x.record),
    ...(readFile(path.join(dir,day+'.발주관찰.json'))?.records||[]),...past];
  const stats=buyerStats(data,day,events).filter(r=>r.agency||r.repeat||r.unique.length>1||r.won);
  const md=['# 발주처별 의뢰 이력','',day+' 기준 최근 180일 공개 의뢰입니다. 이름이 일치해도 같은 발주처인지 원문에서 확인합니다.',
    '같은 제목과 재게시, 후보 등록은 새 발주로 세지 않습니다. 서로 다른 게시일 세 번 이상과 일정한 간격이 있을 때만 다음 확인일을 표시합니다.',
    '신규 공고를 확인할 때만 참고합니다. 연락하거나 발주를 예측해 매출로 잡지 않습니다.','',...errors];
  const archive=readFile(path.join(dir,'과거발주.json'))?.rows||[];
  const pools=archive.filter(x=>x.checked<=day&&x.record?.pool&&x.record.date<=day&&Date.parse(day)-Date.parse(x.record.date)<=180*DAY&&publicUrl(x.url)===x.url);
  if(pools.length)md.push('## 과거 파트너 모집','발주 주기와 계약 건수에서 제외합니다.',...pools.map(x=>'- ['+x.record.date+' 원문]('+x.url+')'),'');
  for(const r of stats){
    md.push('## '+(r.agency?'대행사 또는 제작사 단서':'반복 협업 단서')+'  '+r.buyer.slice(0,8),
      '서로 다른 공고 '+r.unique.length+'건, 계약 기록 '+r.won+'건. '+(r.repeat?'정기 의뢰 언급이 있습니다.':''),
      r.low.length?'확인한 편당 하한 '+Math.min(...r.low)+'원부터 '+Math.max(...r.low)+'원까지.':'편당 단가 미확인.',
      '게시 간격 '+(r.gaps.length?r.gaps.join(', ')+'일':'자료 부족')+'. '+(r.watch?'다음 확인 기준일 '+r.watch:'다음 확인일 추정 보류.'));
    for(const x of r.unique.slice(0,6))md.push('- ['+x.date+' 원문]('+x.url+')  '+x.type+'  '+(x.deadline&&x.deadline<day?'마감':x.status));
    md.push('');
  }
  if(!stats.length)md.push('업체명과 발주 근거가 확인된 이력이 없습니다.');
  return md.join('\n')+'\n';
}
