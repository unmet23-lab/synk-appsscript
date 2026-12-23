'use strict';
// Company operator only. Use the existing Tistory owner profile and static
// read-only steps. Never enter credentials or click through account dialogs.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const article=/^https:\/\/throneandliberty\.tistory\.com\/([1-9]\d{0,11})$/;
function step(ids){
  if(!ids.length||ids.length>8||ids.some(x=>typeof x!=='string'||!/^[1-9]\d{0,11}$/.test(x)))throw Error('게시물 번호');
  return '{\nconst ids='+JSON.stringify(ids)+';\n'+String.raw`
const expected='https://throneandliberty.tistory.com/manage/statistics/entry/'+ids[0];
const p=await openTab(expected);
try{
  // 통계 화면이 「누적 조회수」를 그릴 때 부르는 자료를 같은 탭에서 글마다 받는다.
  const output=await p.evaluate(async({ids,expected})=>{
    if(location.href!==expected)return null;
    const rows=await Promise.all(ids.map(async id=>{
      try{
        const res=await fetch('/manage/v2/statistics/entry/base?metric=pv&entryId='+id,{signal:AbortSignal.timeout(20000)});
        const {data}=await res.json();
        return data.permalink.endsWith('/'+id)&&Number.isSafeInteger(data.count)?[id,data.count]:null;
      }catch{return null;}
    }));
    return rows.filter(Boolean);
  },{ids,expected});
  console.log(output?'SOLIO_VIEWS '+JSON.stringify(output):'SOLIO_STOP');
}finally{await closeTab(p).catch(()=>{});}
}`;
}
function parse(raw,ids){
  const rows=JSON.parse(raw.match(/SOLIO_VIEWS (\[[\d",\[\]]*\])/)?.[1]||'[]');
  const out=new Map();
  for(const [id,count] of rows){
    if(!ids.includes(id)||out.has(id)||!Number.isSafeInteger(count)||count<0)throw Error('조회수 형식');
    out.set(id,count);
  }
  return out;
}
async function stopHelper(child,ended,pause=wait){
  for(let i=0;i<40&&!ended();i++)await pause(250);
  if(!ended()){
    child.kill('SIGKILL');
    for(let i=0;i<20&&!ended();i++)await pause(100);
  }
  if(!ended())throw Error('조회 도구 종료 확인 필요');
}
async function readViews(records){
  const rows=records.filter(x=>article.test(x.url)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);
  const ids=[...new Set(rows.map(r=>article.exec(r.url)[1]))];
  if(!ids.length)return [];
  const helper=path.join(os.homedir(),'aside','tistory-twoblogs-20261119','mcpd.cjs');
  if(!fs.existsSync(helper))throw Error('티스토리 조회 도구 확인');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'solio-stats-'));
  const env={...process.env};delete env.ACCT;
  const child=spawn(process.execPath,[helper,root],{windowsHide:true,stdio:'ignore',env});
  let ended=false;
  child.on('error',()=>{ended=true;});child.on('exit',()=>{ended=true;});
  const until=async file=>{
    const end=Date.now()+155000;
    while(!fs.existsSync(file)){
      if(ended||Date.now()>end)throw Error('티스토리 조회 시간 확인');
      await wait(400);
    }
  };
  try{
    await until(path.join(root,'mcpd.ready'));
    // 붐비는 PC에서는 탭 하나를 여는 데만 90초까지 걸리고 Aside는 한 단계를 120초에 끊는다. 그래서 탭을 하나만 열고,
    // 못 읽은 글이 있으면 한 번 더 연다. 로그인 화면으로 넘어가면 다시 열지 않는다.
    const counts=new Map();
    for(let n=1;n<=2&&counts.size<ids.length;n++){
      const left=ids.filter(id=>!counts.has(id));
      const file=path.join(root,'inbox','views-'+n+'.js');
      fs.writeFileSync(file+'.tmp',step(left),{flag:'wx'});
      fs.renameSync(file+'.tmp',file);
      const report=path.join(root,'outbox','views-'+n+'.txt');
      try{await until(report);}catch{break;}
      const raw=fs.readFileSync(report,'utf8');
      for(const [id,count] of parse(raw,left))counts.set(id,count);
      if(/^SOLIO_STOP$/m.test(raw))break;
    }
    return rows.filter(x=>counts.has(article.exec(x.url)[1])).map(x=>({url:x.url,views:counts.get(article.exec(x.url)[1])}));
  }finally{
    try{if(fs.existsSync(path.join(root,'inbox')))fs.writeFileSync(path.join(root,'inbox','quit'),'');}
    finally{
      await stopHelper(child,()=>ended);
      fs.rmSync(root,{recursive:true,force:true,maxRetries:2});
    }
  }
}
module.exports={step,parse,readViews,stopHelper};
