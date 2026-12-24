// PC 내부 추정치만 기록한다. 발주처의 단가와 계약·입금 장부를 변경하지 않는다.
import {noEditing} from './영상게시판.mjs';
import {monthly,monthlyNote} from './월간손익.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {key,DAY} from './선별.mjs';

export function buyerId(name='',declared=false){
  if((!declared&&!/(?:주식회사|\(주\)|㈜|프로덕션|스튜디오|미디어|에이전시|커뮤니케이션|컴퍼니|studio|production)/i.test(name))||
    /미정|비공개|가칭|익명|개인|프리랜서|@|https|회원|공개불가|협의/.test(name))return '';
  const id=name.normalize('NFKC').toLowerCase().replace(/\s*\([a-z ]{3,}\)$/,'').replace(/주식회사|\(주\)|[\s._-]/g,'');
  return id.length>=3&&!/^(?:스튜디오|미디어|프로덕션|studio|production|에이전시|컴퍼니)$/.test(id)?key('org/'+id):'';
}
export function recent(dir,day,errors){
  const rows=[];
  for(const file of fs.readdirSync(dir).sort().reverse()){
    const d=file.slice(0,10);
    if(!/^\d{4}-\d\d-\d\d\.(발주관찰|외주속보)\.json$/.test(file)||d>=day||Date.parse(day)-Date.parse(d)>180*DAY)continue;
    try{
      const data=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
      if(file.endsWith(".외주속보.json"))data.records=Object.values(data.changes).map(x=>x.record).filter(Boolean);
      if(data.day!==d||!Array.isArray(data.records))throw Error();
      for(const r of data.records)if(r?.url&&!rows.some(x=>x.url===r.url))rows.push({...r,day:d});
    }catch{errors.push('과거 발주 관찰 기록 확인 필요');}
  }
  try{
    const file=path.join(dir,'과거발주.json');
    if(fs.existsSync(file))for(const {record:r,checked} of JSON.parse(fs.readFileSync(file,'utf8')).rows){
      if(!r?.archive||checked>day||r.date>day||Date.parse(day)-Date.parse(r.date)>180*DAY||rows.some(x=>x.url===r.url))continue;
      rows.push({...r,day:checked});
    }
  }catch{errors.push('발주처 과거 원문 기록 확인 필요');}
  return rows;
}
export function economy(body){
  const rush=/당일|24\s*시간|익일|긴급/.test(body);
  const counts=[...body.matchAll(/수정(?:은|이|을)?\s*(?:횟수\s*)?[:：]?\s*(?:최대|기본)?\s*(?:\d{1,2}\s*[~\-]\s*)?(\d{1,2})\s*(?:회|번|차)/g)];
  const changes=counts.length?Math.max(...counts.map(x=>Number(x[1]))):2;
  const complex=/촬영\s*(?:포함|필수)|3D|모션그래픽|본편|롱폼|색보정/i.test(body);
  const hours=(complex?8:/숏폼|쇼츠|릴스/.test(body)?2:5)+1+changes*0.5+Number(rush);
  const cost=hours*30000+10000;
  const terms={hours,cost,changes,rush};
  // 게시판의 프로젝트 총예산은 편당 금액으로 나누거나 계약액으로 확정하지 않는다.
  const total=body.match(/예산\s+(\d+)만?\s*[~～-]\s*(\d+)만원\s*(?:·\s*금액 조정 가능\s*)?희망 납품일/);
  if(total&&Number(total[1])>0&&Number(total[1])<=Number(total[2])&&Number(total[2])<=10000){
    return {...terms,projectMin:Number(total[1])*10000,projectMax:Number(total[2])*10000,grade:'총예산과 범위 확인'};
  }
  const separate=body.match(/편집만\s*(?:진행할 경우|진행 시|의뢰 시)\s*[:：]?\s*편당\s*(\d{1,4})만\s*원\s*(?:~|부터|이상)/);
  if(separate&&Number(separate[1])>0&&!/수정 무제한|상한|최대|이하|수수료|성과급만|무상/.test(body)){
    const effort=Math.max(10,hours);
    return {...terms,hours:effort,cost:effort*30000+10000,editFloor:Number(separate[1])*10000,grade:'편집 단독 범위 확인'};
  }
  const prices=[];
  for(const m of body.matchAll(/(?:편당|건당|건별|작품당|편\s*기준|편\s*당)\s*(?:제작비|편집비|비용|단가)?\s*(?:지급)?\s*[:：]?\s*[(（]?\s*(?:최저\s*|최소\s*)?([\d,]+(?:\.\d+)?)\s*(만|천)?\s*원?(?:\s*[~～〜-]\s*([\d,]+(?:\.\d+)?)\s*(만|천)?)?\s*원/g)){
    const won=(v,u)=>Math.round(Number(v.replaceAll(',',''))*(u==='만'?10000:u==='천'?1000:1));
    const low=won(m[1],m[2]||m[4]),high=m[3]?won(m[3],m[4]||m[2]):low;
    if(low>0&&high>=low&&high<=100000000)prices.push([low,high]);
  }
  const ambiguous=/원\s*[)）]?\s*(?:이하|미만|한도)|시급|월급|총액|총\s*예산|패키지|묶음|일급|월\s*\d+\s*만|무제한|수정.{0,10}제한\s*(?:없|없이|하지\s*않)|수정.{0,8}\d+회\s*이상|수수료|별도\s*차감|상한|원\s*(?:이하|미만|한도)|최대\s*\d+만|분당|추가\s*요금|월정액|시간당|일당|무상\s*요구|기본료|협의비|무상\s*옵션/.test(body);
  if(!prices.length||ambiguous||new Set(prices.map(x=>x[0])).size>1)return {...terms,grade:'단가와 범위 확인'};
  const low=Math.min(...prices.map(p=>p[0])),high=Math.max(...prices.map(p=>p[1]));
  const net=low-cost;
  const grade=net<=0?'손익 보류':low>=300000&&net>=low*0.3?'우선 검토':'조건 확인';
  return {...terms,low,high,net,grade};
}
// 최소 금액은 계약 상한이 아니다. 협의할 근거가 있는 경우에도 보류 상태와 원가를 유지한다.
function canNegotiate(body,rate){
  if(!rate.low||rate.low!==rate.high||rate.monthly||rate.grade!=='손익 보류')return false;
  const floor=/(?:편당|건당|건별|작품당)\s*(?:최저|최소)\s*[\d,.]+|원\s*(?:부터|이상)/;
  const terms=/(?:편집비|비용|제작비|단가|페이|금액|예산)\s*(?:은|는)?\s*[:：]?\s*(?:별도|추후|상호|조정|면접\s*후)?\s*협의(?:\s*가능)?/;
  return floor.test(body)&&terms.test(body)&&
    !/협의.{0,8}(?:불가|불가능|없|안\s*됨|어렵|하지\s*않)|조정\s*불가|고정\s*(?:단가|금액|페이)|(?:단가|금액|비용|페이|원)\s*고정|최대|상한|재외주\s*(?:금지|불가)|무료|무상|제공\s*불가|무급|원\s*[~～-]\s*\d/.test(body);
}
export function observe({url,date,deadline,body,evidence,org,closed,stamp,agency},history){
  const declared=body.match(/(?:콘텐츠 제작사|영상 제작사|광고대행사|마케팅 대행사)\s+([가-힣a-z0-9]{3,18})입니다/i)?.[1];
  const buyer=buyerId(org,!!declared&&declared===org)||buyerId(body.match(/제작하는\s+([가-힣a-z0-9]{2,15}\s*스튜디오)입니다/i)?.[1]);
  const work=key(evidence.replace(/재공고|재모집|끌올|재등록|재업|[^\p{L}\p{N}]/gu,''));
  const previous=buyer?history.filter(h=>h.buyer===buyer&&h.url!==url&&h.date<date&&!['제외','재게시 확인','협업 후보','원문 조건 미충족'].includes(h.status)):[];
  const repost=/재공고|재모집|끌올|재등록|재업|중도하차/.test(evidence)||previous.some(h=>h.work===work&&!(h.deadline&&h.deadline<date&&Date.parse(date)-Date.parse(h.date)>=14*DAY));
  const prior=repost?null:previous.sort((a,b)=>b.date.localeCompare(a.date))[0];
  const repeat=/향후 프로젝트도 계속|정기|꾸준|반복|장기|매월|매달|매주|지속적|월\s*(?:최소|고정|평균)?\s*\d+\s*(?:[~\-]\s*\d+)?\s*(?:편|건|개)|주\s*\d+\s*편|시즌\s*2/.test(body);
  const pre=/협업\s*후보|발주.{0,15}(?:미확정|확정.{0,8}아닙|확정.{0,8}아닌|확정되지)|향후\s*프로젝트(?:를\s*위한|에서만)|견적.{0,6}검토.{0,6}단계|사전\s*등록/.test(body);
  const terms=body.replace(/(?:정규직|시급)이\s*아닌\s*(?=건별|건당|편당)/g,'').replace(/(?:무급|무료|무상)\s*테스트(?:는|를)?\s*(?:요청하지\s*않습니다|없습니다|없음)/g,'');
  const block=noEditing.test(terms)||/무급|무료\s*(?:테스트|시안|샘플)|무상\s*(?:테스트|시안|편집)|알바|정규직|계약직|상근|시급|월급|성과급만|개인만|업체\s*(?:불가|사절)/.test(terms);
  let rate=economy(terms);
  const monthlyEstimate=monthly(terms,rate);
  if(monthlyEstimate?.state==='단가 분리'&&!rate.editFloor&&!rate.projectMin){
    const {low,high,net,...base}=rate;
    rate={...base,grade:'단가 분리 확인'};
  }
  if(monthlyEstimate&&!pre&&!block&&!closed&&!repost){
    rate.monthly=monthlyEstimate;
    if(monthlyEstimate.note&&rate.grade==='우선 검토')rate.grade='조건 확인';
    if(monthlyEstimate.profitable&&monthlyEstimate.fixed&&monthlyEstimate.count>=2)rate.grade='우선 검토';
  }
  if(pre)rate.grade='예정 단가 확인';
  const status=closed?'마감':block?'제외':pre?'협업 후보':repost?'재게시 확인':rate.grade==='손익 보류'?'손익 보류':'검증 대기';
  if(status==='손익 보류'&&deadline){
    rate.priceChecked=true;
    if(canNegotiate(terms,rate))rate.ask=Math.ceil(rate.cost/7000)*10000;
  }
  const type=/숏폼|릴스|쇼츠/.test(body)?'숏폼':/후반|2D|색보정/.test(body)?'후반 작업':'영상 편집';
  return {url,date,deadline,stamp,buyer,work,type,repeat,agency,status,rate,
    ...(prior?{sameTitle:prior.work===work,previous:prior.url,gap:(Date.parse(date)-Date.parse(prior.date))/DAY,priorType:prior.type,priorRate:prior.rate?.low}:{} )};
}
export function prioritize(c,r){
  const m=r.rate.monthly;
  if(m?.note)c.flags.push('단가와 물량 분리 확인');
  if(m?.count){
    c.tags.push(m.fixed?'공고상 고정 물량':'월 물량 언급');
    c.flags.push(m.fixed?'월 작업 시간과 정산일 확인':'월 최소 보장 편수 확인');
    if(m.profitable&&m.fixed)c.priority+=r.agency?14:8;
  }
  if(r.repeat)c.tags.push('정기 협업 언급');
  if(r.agency&&r.repeat)c.tags.push('대행사 반복 협업 단서');
  if(r.previous)c.tags.push('동일 업체의 후속 공고 단서');
  if(r.sameTitle)c.flags.push('동일 제목의 신규 발주 여부 확인');
  if(r.rate.rush)c.flags.push('긴급 납기 확인');
  if(r.rate.editFloor)c.flags.push('단독 편집 계약과 보장액 확인');
  else if(r.rate.projectMin)c.flags.push('총예산 내 작업 분량과 납품 범위 확인');
  else if(!r.rate.low)c.flags.push('작업 단위와 단가 확인');
  c.priority+=Number(r.agency)*3+Number(r.repeat)*2+Number(!!r.previous)*3+Number(r.rate.grade==='우선 검토')*8-Number(r.rate.rush);
  c.estimate=r.rate;
  return c;
}
export function report(day,records){
  const out=['# '+day+' 영상 외주와 반복 의뢰','',
    '발주처와 공고 일치 여부는 공개된 회사명과 제목을 대조한 추정입니다. 재게시와 계약 이력은 따로 확인합니다.',
    '숏폼 편집 2시간, 일반 영상 5시간, 본편과 복잡한 작업 8시간에 조율 1시간, 수정당 30분(미상은 2회), 급행 1시간을 더합니다. 시간당 3만 원과 건별 비용 1만 원을 가정했습니다. 세금과 실제 경비를 확인하기 전 추정치입니다.',
    '비용을 빼고 30% 이상 남는다는 가정에서 편당 30만 원 이상이거나 월 2편 이상 고정이 명시된 의뢰를 우선 검토합니다. 접수 여부와 작업 허용 범위는 별도로 확인합니다.',''];
  for(const r of records){
    const a=r.rate;
    out.push('## '+r.status+'  '+r.type+(r.agency?'  대행사 또는 제작사 발주 단서':'')+(r.repeat?'  정기 협업 언급':''),
      '['+r.date+' 원문]('+r.url+')  마감 '+(r.deadline||'확인 필요'),
      r.previous?(r.sameTitle?'동일 제목으로 신규 발주 확인 필요. ':'')+'[이전 '+r.priorType+']('+r.previous+') 이후 '+r.gap+'일, 이전 표시 단가 '+(r.priorRate?r.priorRate+'원':'미상'):'서로 다른 과거 의뢰 미확인',
      a.projectMin?'게시 총예산 '+a.projectMin+'원부터 '+a.projectMax+'원까지':a.low?'표시 단가 '+a.low+'원'+(a.high>a.low?'부터 '+a.high+'원까지':''):'편당 단가 미확인');
    if(a.monthly)out.push(monthlyNote(a));
    if(!a.projectMin&&['선별','손익 보류','그록 보류'].includes(r.status))out.push(a.grade+'  '+a.hours+'시간, 수정 '+a.changes+'회 가정, 비용 '+a.cost+'원'+(a.low?' 예상 잔액 '+a.net+'원':''));
    out.push(r.status==='마감'?'다음 공개 모집 확인':r.status==='협업 후보'?'발주 미확정. '+(r.preparation||'실적과 범위별 단가를 준비하고 실제 의뢰 시 재확인합니다.'):
      r.status==='선별'?'지원 자격, 원본 분량, 수정 상한과 접수 상태 확인':'제안 보류','');
  }
  return out.join('\n')+'\n';
}
