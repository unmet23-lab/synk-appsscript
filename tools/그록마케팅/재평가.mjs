// 조사 전용은 12:30부터, 제출한 제안은 첫 제출부터 48시간을 관찰한다.
import fs from 'node:fs';
import path from 'node:path';
import {feedback,readJson} from './성과.mjs';
import {key,publicUrl,seoul,DAY} from './선별.mjs';
import {offset} from './인계자료.mjs';

const stamp=day=>Date.parse(day+'T12:30:00+09:00');
// 제출 전체를 관찰하기 시작한 날. 이 날부터 만료되는 건은 PC가 꺼져 있어도 첫 점검에서 보고한다.
const submissionTrackingFrom=Date.parse('2026-12-16T00:00:00+09:00');
const countable=['제출','문의','회신','상담','계약','거절','제외','보류'];
const evidence=stage=>['문의','회신','상담','계약'].includes(stage);
const safeEvent=(x,a,b)=>countable.includes(x.stage)&&Date.parse(x.time)>=a&&Date.parse(x.time)<=b;
const clock=ms=>new Date(ms+9*3600000).toISOString().slice(0,16).replace('T',' ');

// 조사 기간은 고정하되 실제 제안의 관찰 시계는 첫 제출 기록에서 시작한다.
// 늦게 제출되거나 같은 제출이 두 번 기록되어도 관찰 기간은 한 번만 잡는다.
export function observation(trial,events,now){
  if(trial.research)return {from:trial.start,end:trial.end};
  const submitted=events.filter(e=>e.id===trial.id&&e.stage==='제출'&&safeEvent(e,trial.start,now))
    .reduce((m,e)=>Math.min(m,Date.parse(e.time)),Infinity);
  const first=Math.min(submitted,Number.isFinite(trial.submittedAt)?trial.submittedAt:Infinity);
  return Number.isFinite(first)?{from:first,end:first+2*DAY,submittedAt:first}:{from:trial.start,end:trial.end};
}

export function eventCounts(events,day){
  const sets=new Map();
  for(const e of events){
    if(e.at<offset(day,13)||e.at>day||!countable.includes(e.stage))continue;
    if(!sets.has(e.stage))sets.set(e.stage,new Set());
    sets.get(e.stage).add(e.id);
  }
  return Object.fromEntries([...sets].map(([k,v])=>[k,v.size]));
}

export function decide(trial,events,records,now){
  const span=observation(trial,events,now);
  if(now<span.end)return null;
  const response=events.filter(x=>x.id===trial.id&&x.stage!=='제출'&&safeEvent(x,span.from,span.end))
    .sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  const stage=response.find(x=>['거절','보류','제외'].includes(x.stage))?.stage||response[0]?.stage;
  if(stage&&['거절','보류','제외'].includes(stage))return {판정:'중단',근거:'해당 후보 '+stage};
  if(!trial.research&&stage&&evidence(stage))return {판정:'후속 검토',근거:'해당 후보 '+stage+' 기록'};
  if(!trial.research){
    if(!span.submittedAt)return {판정:'판단 보류',근거:'제출 시각이나 직접 반응 기록 없음. 제출 확인 후 다시 관찰'};
    return {판정:'중단',근거:'제출 후 48시간 관찰 구간에 확인된 회신 없음'};
  }
  if(!records||records.length!==2||records.some(r=>!r?.complete))
    return {판정:'판단 보류',근거:'이틀간 웹봇 자료 일부 누락'};
  const sites=new Set(records.flatMap(x=>x.sites).filter(x=>!trial.known.includes(x)));
  if(sites.size)return {판정:'추가 조사',근거:'같은 제품과 방식의 다른 출처 '+sites.size+'곳. 고객 반응은 미확인'};
  if(records.some(x=>x.unverified))return {판정:'판단 보류',근거:'같은 제품과 방식의 원문이나 기획 장부를 확인하지 못함'};
  return {판정:'중단',근거:'같은 제품과 방식에 새 출처가 없음. 구매 의향으로 해석하지 않음'};
}

function followup(root,trial,category,index){
  return [1,2].map(n=>{
    const day=offset(trial.day,-n),file=path.join(root,day,'결과.json');
    if(!fs.existsSync(file))return null;
    const x=readJson(file);
    if(x.day!==day||x.run!=='daily'||!Array.isArray(x.cards)||!['lead','promo','partner','market'].every(k=>Number.isInteger(x.received?.[k])))return null;
    // 늦게 도착한 보고서를 과거 성과로 소급하지 않는다.
    const at=Date.parse(x.checkedAt)||fs.statSync(file).mtimeMs;
    if(at>trial.end||at<trial.start)return null;
    const sites=[];
    let unverified=false;
    for(const c of x.cards){
      if(c.recoveredAt&&Date.parse(c.recoveredAt)>trial.end)continue;
      if(c.older||c.product!==trial.product||category(c.idea)!==trial.method)continue;
      const u=publicUrl(c.url);
      if(!u||key(u)!==c.id||c.status==='원문 미확인'){unverified=true;continue;}
      const plan=index(c)||c.plan;
      if(plan?.level==='원문 미확인')unverified=true;
      if(c.status!=='근거 일치'||plan)continue;
      sites.push(key(new URL(u).hostname.replace(/^www\./,'')));
    }
    return {complete:true,sites,unverified};
  });
}

// 같은 제출을 이후에 다시 기록해도 첫 제출부터 48시간만 비교한다.
export function lessons(trials,events,now){
  const rows=new Map(),seen=new Set();
  for(const t of trials){
    if(t.research||seen.has(t.id))continue;
    const {submittedAt,end}=observation(t,events,now);
    if(!submittedAt||end>now||end<now-30*DAY)continue;
    seen.add(t.id);
    const k=t.product+'|'+t.method;
    const s=rows.get(k)??{제품:t.product,방식:t.method,제출:0,응답:0,거절:0,상담:0,계약:0};
    const stages=new Set(events.filter(x=>x.id===t.id&&safeEvent(x,submittedAt,end)).map(x=>x.stage));
    s.제출++;
    if([...stages].some(evidence))s.응답++;
    for(const stage of ['거절','상담','계약'])if(stages.has(stage))s[stage]++;
    rows.set(k,s);
  }
  return [...rows.values()];
}

export function tracking({dir,root,day,ranked,category,index,now=Date.now(),missing=false}){
  const file=path.join(dir,'실험기록.json');
  const trials=fs.existsSync(file)?readJson(file):[];
  const events=[...feedback(root,day),...feedback(path.dirname(root),day),...feedback(dir,day)];
  // 일일 조사 후보가 아니어도 실제 제출 사실이 확인된 각 건은 따로 관찰한다.
  for(const e of events.filter(x=>x.stage==='제출'&&safeEvent(x,0,now)).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))){
    if(trials.some(t=>t.id===e.id&&!t.research))continue;
    const row=ranked.find(x=>x.id===e.id)?.row;
    const start=Date.parse(e.time);
    trials.push({id:e.id,day:seoul(start),product:row?.제품||'제출 기록',method:row?.방식||'직접 제출',
      start,end:start+2*DAY,submittedAt:start,research:false,submittedOnly:true});
  }
  const done=[];
  for(const t of trials){
    const span=observation(t,events,now);
    if(span.submittedAt&&t.submittedAt!==span.submittedAt){
      t.submittedAt=span.submittedAt;
      t.end=span.end;
      if(t.result?.판정==='판단 보류'||t.result?.근거?.startsWith('제출 후 48시간')){
        delete t.result;delete t.reviewed;
      }
    }
    if(!t.result&&t.end<=now){
      t.result=decide(t,events,t.research?followup(root,t,category,index):[],now);
      t.reviewed=t.submittedOnly&&t.end<submissionTrackingFrom?seoul(t.end):day;
    }
    if(t.reviewed===day)done.push({기준일:t.day,제품:t.product,방식:t.method,구분:t.research?'조사':t.submittedAt?'제출':'제출 미확인',...t.result});
  }
  const prior=new Set(trials.map(x=>x.id));
  const fresh=ranked.find(x=>!prior.has(x.id)&&!x.row.서버와중복&&!x.row.장부대조&&!x.row.근거변경&&!x.row.최근원문미확인&&
    !x.fit?.issues.some(s=>s!=='발주 전 신호'||x.row.상태!=='조사 전용')&&
    !trials.some(t=>t.product===x.row.제품&&t.method===x.row.방식&&(!t.result||(t.result.판정==='중단'&&t.reviewed>=offset(day,6))))&&
    ['조건 확인','초안 검토','조사 전용'].includes(x.row.상태)&&x.row.방식!=='기타');
  let slot=trials.find(x=>x.day===day&&!x.submittedOnly);
  if(!missing&&!slot&&fresh&&stamp(day)<=now){
    slot={day,id:fresh.id,product:fresh.row.제품,method:fresh.row.방식,start:stamp(day),end:stamp(day)+2*DAY,
      research:fresh.row.상태==='조사 전용',stamp:fresh.fit?.stamp,known:[...new Set(ranked.map(x=>x.site))]};
  }
  // 재실행 사이에 거절, 제외, 원문 변경, 중복이 확인되면 오래된 안에 새 의견을 붙이지 않는다.
  const stillCurrent=!missing&&slot&&ranked.some(x=>x.id===slot.id&&!x.row.서버와중복&&!x.row.장부대조&&!x.row.최근원문미확인&&!x.row.근거변경&&
    x.row.제품===slot.product&&x.row.방식===slot.method&&(slot.stamp?slot.stamp===x.fit?.stamp:!x.revised));
  const active=stillCurrent?{제품:slot.product,방식:slot.method,기한:slot.research||slot.submittedAt?clock(slot.end):'첫 제출 확인 후 48시간 뒤',
    기준:slot.research?'이틀간 같은 제품과 방식의 새 출처가 한 곳 이상 확인되면 추가 조사. 없으면 중단. 판매 반응과 구분':
    '첫 제출 시각부터 48시간 동안 해당 후보에 직접 문의, 회신, 상담 또는 계약이 생기면 후속 검토. 거절은 중단. 제출 근거가 없으면 판단 보류'}:null;
  const waiting=trials.filter(t=>t.submittedAt&&!t.result).map(t=>({제품:t.product,방식:t.method,기한:clock(t.end)}));
  return {file,activeId:active?slot.id:null,active,done,waiting,events,lessons:lessons(trials,events,now),recent:trials.filter(t=>t.result&&t.reviewed>=offset(day,6)).map(t=>({
    제품:t.product,방식:t.method,판정:t.result.판정,근거:t.result.근거
  })),counts:eventCounts(events,day),commit(result,save){
    if(active&&result&&!trials.some(x=>x.day===day&&!x.submittedOnly)){
      slot.analysis=result.analysis;slot.owner=result.local?'PC':'그록';trials.push(slot);
    }else if(active&&slot?.owner==='PC'&&result&&!result.local){
      slot.analysis=result.analysis;slot.owner='그록';
    }
    save(file,JSON.stringify(trials,null,2)+'\n');
  }};
}
