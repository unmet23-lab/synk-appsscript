'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {day,date,aggregate}=require('./성과.cjs'),{examples,decide,recentFile}=require('./편성.cjs');
const yt=require('../유튜브편성확인.cjs'),sns=require('../SNS편성확인.cjs');
const groups={...yt.groupOf,...sns.groupOf};
const get=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function save(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(value,null,2),{flag:'wx'});
 fs.renameSync(tmp,file);
}
async function sheet(){
 const g=require('../사이트방문/구글.js'),v=require('../사이트방문/방문셈.js'),cfg=require('../사이트방문/설정.json').방문기록;
 const token=await g.접근토큰(g.열쇠읽기(),{fetch기:(...a)=>fetch(...a)});
 const table=await g.시트읽기({시트:cfg.시트,탭:cfg.탭,토큰:token});
 if(!table[0]?.includes('기록'))throw Error('sheet');
 const raw=v.줄들읽기(table);
 return {raw,visits:v.방문줄들(raw,cfg.시간대분).줄들};
}
async function admin(){
 const ws=await require('../작업실예약.js').connect();
 try{
  const w=await ws.get('/api/social/workspace');
  const i=await ws.get('/api/website-inquiries');
  const b=await ws.get('/api/admin/book-orders');
  if(!Array.isArray(i.items)||!Array.isArray(b.orders)||!Array.isArray(w.jobs)||b.orders.length!==b.totals.orders)throw Error('ledgers');
  return {w,items:i.items,orders:b.orders,mode:b.mode};
 }finally{await ws.post('/api/logout',{}).catch(()=>{})}
}
async function run(dir,{check,report}){
 const read=name=>get(path.join(dir,name+'.json'));
 const attr=require(path.join(dir,'유입구분.cjs'));
 const profiles=read('프로필기준');
 if(Object.keys(groups).length!==52||Object.keys(groups).some(k=>!profiles[k]))throw Error('accounts');
 const now=Date.now(),end=report?Math.min(now,yt.end):now;
 const launched=check?now-1:Date.parse(read('전환공개').when);
 const start=Math.max(launched,report?yt.start:end-14*day);
 if(!(start<end))throw Error('date');
 const privateKey=crypto.createPrivateKey(fs.readFileSync(path.join(dir,'전환대조.pem')));
 const [{raw,visits},{w,items,orders,mode},data]=await Promise.all([sheet(),admin(),require('../lib/게시성과읽기.cjs').읽기({days:30,perChannel:130})]);
 const videoStarts=attr.publishedStarts(attr.assignedLinks(w),w.jobs);
 const {placements}=attr.summarize(visits,{start,end,available:true,videoStarts});
 const result=aggregate({start,end,privateKey,items,orders,raw,groups,tags:attr.tags,placements});
 const ytId=new Map(Object.entries(profiles).filter(([k])=>k.endsWith('-youtube')).map(([k,r])=>[r.id,k]));
 const channels=new Map(read('시작점').base.filter(r=>r.channelId).map(r=>[r.channelId,r.key]));
 for(const c of data.channels)if(c.platform==='youtube'&&ytId.has(c.externalId))channels.set(c.id,ytId.get(c.externalId));
 const samples=examples(data,channels,end);
 const lastVisit=visits.reduce((a,r)=>r.시각<=end?Math.max(a,r.시각):a,0);
 const healthy=lastVisit>=end-day&&Date.parse(data.checkedAt)>=end-day&&
  !result.excluded.unmatchedOrders&&!result.excluded.conflicts&&!check;
 const history=path.join(dir,'전환일지'),yesterday=path.join(history,date(end-day)+'.json');
 const previous=fs.existsSync(yesterday)?get(yesterday).plan:null;
 const plan=decide(result,samples,previous,healthy);
 const snapshot={...result,mode,launched,lastVisit,checkedAt:data.checkedAt,plan};
 if(!check){
  if(report)save(path.join(dir,'전환비교.json'),snapshot);
  else{
   const today=path.join(history,date(end)+'.json');
   if(fs.existsSync(today)){
    const prior=get(today).plan;
    if(prior.transfers.some(t=>t.at===prior.at)){
     plan.transfers=prior.transfers;
     for(const a of plan.accounts)a.delta=prior.accounts.find(x=>x.key===a.key)?.delta||0;
    }
   }
   save(today,snapshot);save(path.join(dir,'전환성과.json'),snapshot);
   save(recentFile(),plan);
  }
 }
 return {check,report,mode,healthy,accounts:placements.length,profile:placements.filter(p=>p.profile!==null).length,
  video:placements.filter(p=>p.video!==null).length,latestVisit:lastVisit?new Date(lastVisit).toISOString():null,
  total:result.total,excluded:result.excluded,decisions:plan.accounts.map(a=>[a.key,a.n,a.similar,a.delta])};
}
if(require.main===module){
 const [dir,...args]=process.argv.slice(2);
 if(!dir||!path.isAbsolute(dir))throw Error('개인 보관함의 실험 폴더 지정');
 run(dir,{check:args.includes('--점검'),report:args.includes('--보고')}).then(x=>console.log(JSON.stringify(x))).catch(e=>{
  console.error('전환 갱신 중단. 기존 예약을 보존합니다.',e.name,e.code||'',e.stack?.split('\n').find(l=>l.includes('갱신.cjs'))?.match(/갱신.cjs:\d+/)?.[0]);process.exitCode=1;
 });
}
module.exports={run};
