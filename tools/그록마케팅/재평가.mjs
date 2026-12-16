// 12:30부터 이틀 뒤 같은 시각까지 한 회차를 관찰한다. PC가 늦게 돌아도 관찰 구간을 늘리지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {feedback,readJson} from './성과.mjs';
import {key,publicUrl,seoul,DAY} from './선별.mjs';
import {offset} from './인계자료.mjs';

const stamp=day=>Date.parse(day+'T12:30:00+09:00');
const countable=['제출','회신','상담','계약','거절','제외','보류'];
const evidence=stage=>['회신','상담','계약'].includes(stage);
const safeEvent=(x,a,b)=>countable.includes(x.stage)&&Date.parse(x.time)>=a&&Date.parse(x.time)<=b;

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
  if(now<trial.end)return null;
  const stage=events.filter(x=>x.id===trial.id&&safeEvent(x,trial.start,trial.end))
    .sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))[0]?.stage;
  if(stage&&['거절','보류','제외'].includes(stage))return {판정:'중단',근거:'해당 후보 '+stage};
  if(stage&&evidence(stage))return {판정:'후속 검토',근거:'해당 후보 '+stage+' 기록'};
  if(!trial.research){
    if(!stage)return {판정:'판단 보류',근거:'48시간 안에 제출이나 직접 반응 기록 없음'};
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
      if(c.product!==trial.product||category(c.idea)!==trial.method)continue;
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

export function tracking({dir,root,day,ranked,category,index,now=Date.now()}){
  const file=path.join(dir,'실험기록.json');
  const trials=fs.existsSync(file)?readJson(file):[];
  const events=[...feedback(root,day),...feedback(path.dirname(root),day)];
  const done=[];
  for(const t of trials){
    if(!t.result&&t.end<=now){
      t.result=decide(t,events,t.research?followup(root,t,category,index):[],now);
      t.reviewed=day;
    }
    if(t.reviewed===day)done.push({기준일:t.day,제품:t.product,방식:t.method,...t.result});
  }
  const prior=new Set(trials.map(x=>x.id));
  const fresh=ranked.find(x=>!prior.has(x.id)&&!x.row.서버와중복&&!x.row.장부대조&&
    !trials.some(t=>t.product===x.row.제품&&t.method===x.row.방식&&(!t.result||(t.result.판정==='중단'&&t.reviewed>=offset(day,6))))&&
    ['조건 확인','초안 검토','조사 전용'].includes(x.row.상태)&&x.row.방식!=='기타');
  let slot=trials.find(x=>x.day===day);
  if(!slot&&fresh&&stamp(day)<=now){
    slot={day,id:fresh.id,product:fresh.row.제품,method:fresh.row.방식,start:stamp(day),end:stamp(day)+2*DAY,
      research:fresh.row.상태==='조사 전용',known:[...new Set(ranked.map(x=>x.site))]};
  }
  const active=slot?{제품:slot.product,방식:slot.method,기한:seoul(slot.end)+' 12:30',
    기준:slot.research?'이틀간 같은 제품과 방식의 새 출처가 한 곳 이상 확인되면 추가 조사. 없으면 중단. 판매 반응과 구분':
    '해당 후보 확인 기록에 직접 회신, 상담 또는 계약이 생기면 후속 검토. 거절은 중단. 제출 근거가 없으면 판단 보류'}:null;
  return {file,active,done,recent:trials.filter(t=>t.result&&t.reviewed>=offset(day,6)).map(t=>({
    제품:t.product,방식:t.method,판정:t.result.판정,근거:t.result.근거
  })),counts:eventCounts(events,day),commit(result,save){
    if(slot&&result&&!trials.some(x=>x.day===day)){
      slot.analysis=result.analysis;slot.owner=result.local?'PC':'그록';trials.push(slot);
    }else if(slot?.owner==='PC'&&result&&!result.local){
      slot.analysis=result.analysis;slot.owner='그록';
    }
    save(file,JSON.stringify(trials,null,2)+'\n');
  }};
}
