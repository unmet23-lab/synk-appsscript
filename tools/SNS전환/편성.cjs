'use strict';
const {day,date}=require('./성과.cjs');
const fs=require('node:fs'),path=require('node:path');
const recentFile=()=>path.join(process.env.LOCALAPPDATA,'synk','marketing','전환편성.json');
function readPlan(now=Date.now()){
 try{
  const p=JSON.parse(fs.readFileSync(recentFile(),'utf8'));
  if(p.version===1&&p.at<=now&&now-p.at<26*3600000&&Array.isArray(p.accounts))return p;
 }catch{}
 return {hold:'신선한 성과표가 없어 기존 편수를 유지합니다',accounts:[]};
}
function examples(data,channels,now){
 const posts=new Map(),seen=new Set(),result={};
 for(const p of data.posts){
  for(const id of [p.url,p.externalId])if(id)posts.set(p.channelId+'|'+id,p);
 }
 for(const e of data.entries){
  const k=channels.get(e.channelId);
  if(!k)continue;
  const id=e.postIdentity?.split(':').at(-1);
  const p=posts.get(e.channelId+'|'+id)||posts.get(e.channelId+'|'+e.url);
  const t=Date.parse(p?.publishedAt||e.publishedAt);
  const pk=k+'|'+(p?.externalId||id||e.url);
  if(!Number.isFinite(t)||t>now-day||t<now-15*day||seen.has(pk))continue;
  const c=e.checkpoints?.find(c=>c.hours===24&&c.status==='recorded'&&c.timing==='on-time'&&!c.measurementWindowMissed&&Number.isFinite(c.metrics?.views)&&c.metrics.views>=0);
  if(!c)continue;
  seen.add(pk);
  const title=String(p?.title||e.title||'').replace(/[\r\n\t]/g,' ').slice(0,85);
  (result[k]??=[]).push({t,title,views:c.metrics.views,format:p?.publicationFormat||e.publicationFormat||'unknown'});
 }
 return result;
}
function decide(summary,samples,previous,healthy=true){
 const at=summary.end;
 const plan={version:1,at,healthy,accounts:[],transfers:[]};
 for(const row of summary.rows){
  if(!['주력','시험'].includes(row.group))continue;
  const v=row.total,all=samples[row.key]||[];
  const since=Math.min(row.profile?.since??Infinity,row.video?.since??Infinity);
  const n=all.filter(p=>p.t>=since).length;
  const formats=Map.groupBy(all,p=>p.format);
  const series=[...formats.values()].filter(a=>a.length>=4).sort((a,b)=>b.length-a.length)[0]||[];
  series.sort((a,b)=>b.views-a.views);
  const best=series.find(s=>s.views>0&&s.title);
  let brief='기존 기획에서 시청자가 해결할 질문 하나를 먼저 보여 준다.';
  if(v?.visits>=10){
   if(v.payments)brief='구매자가 이용할 결과를 먼저 시연하고 주문 전 자주 묻는 조건 한 가지를 설명한다.';
   else if(v.consultations)brief='상담으로 이어질 구체적인 사용 사례를 보여 주고 다음 단계와 준비물을 설명한다.';
   else if(v.signup||v.prereg)brief='가입 또는 신청 직후 해 볼 첫 과제를 실제 예시로 보여 준다.';
   else if(!v.received)brief='첫 장면에서 약속한 결과와 방문 페이지의 첫 안내를 맞추고 마지막 안내 문구 한 가지만 바꾼다.';
  }
  const valid=healthy&&row.group==='주력'&&v&&n>=3&&at-since>=7*day&&v.visits>=20&&
   !v.pendingConsult&&!v.unverifiedPaid&&[row.profile,row.video].filter(Boolean).every(x=>
    Math.max(x.payments,x.signup,x.consultations,x.received,x.prereg)<=x.visits);
  const score=valid?(5*v.payments+2*v.consultations+Math.min(2,v.signup*.1))/(v.visits+20):null;
  plan.accounts.push({key:row.key,group:row.group,n,similar:series.length,reference:best?{title:best.title,views24:best.views,format:best.format}:null,
    brief,eligible:Boolean(valid),score,confirmed:v?v.payments+v.consultations:0,delta:0});
 }
 // 기존 요일과 예약은 그대로 둔다. 일주일에 한 번만 아직 만들지 않은 원작 한 편의 담당을 바꾼다.
 for(const network of ['youtube','social']){
  const same=a=>a.group==='주력'&&a.key.endsWith('-youtube')===(network==='youtube');
  const prior=previous?.transfers?.find(x=>x.network===network&&at>=x.at&&at-x.at<7*day);
  let move=prior;
  if(!prior){
   const ranked=plan.accounts.filter(a=>same(a)&&a.eligible).sort((a,b)=>b.score-a.score);
   const high=ranked[0],low=ranked.at(-1);
   if(ranked.length<2||high.confirmed<2||high.score<2*low.score||high.score<=low.score)continue;
   const candidate={from:low.key,to:high.key};
   (plan.candidates??=[]).push(candidate);
   if(!previous?.candidates?.some(x=>x.to===candidate.to&&x.from===candidate.from)||
     !(at-previous.at>=18*3600000&&at-previous.at<=36*3600000))continue;
   move={...candidate,at,network,productionDay:date(at),targetDay:date(at+4*day)};
  }
  if(!plan.accounts.some(a=>same(a)&&a.key===move.to)||!plan.accounts.some(a=>same(a)&&a.key===move.from))continue;
  plan.transfers.push(move);
  for(const a of plan.accounts)if(date(at)<=move.targetDay)a.delta=a.key===move.from?-1:a.key===move.to?1:a.delta;
 }
 return plan;
}
function forNetwork(network){
 const p=readPlan();
 if(p.hold)return p;
 return {...p,accounts:p.accounts.filter(a=>a.key.endsWith('-youtube')===(network==='youtube')),
  transfers:p.transfers.filter(m=>m.network===network)};
}
module.exports={readPlan,recentFile,examples,decide,forNetwork};
