'use strict';
// Company operator only. Use the existing Tistory owner profile and static
// read-only steps. Never enter credentials or click through account dialogs.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// 조회수에 쓰는 시간. 통계와 검색은 그 뒤에 하므로 바깥 한도(매일등록.ps1)는 이보다 넉넉해야 한다. 한도에 걸리면 그날 보고서가 통째로 없다.
const limitMs=600000;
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
// 데몬이 답해도 이 프로필의 연결은 끊겨 있을 수 있다(12-25 아침 회차). 붙은 것을 보고 나서 연다.
async function connect(waitMs){
  const {account}=require('../티스토리세션유지.js').resolveStaticAsideConfig();
  if(!account)throw Error('Aside 계정 설정 확인');
  try{await require('../네이버클립/lib/설정.js').waitAsideProfile(account,{waitMs});}
  catch(e){throw Error(e.code==='ASIDE_PROFILE_OFFLINE'?'Aside 브라우저 연결 끊김':'Aside 브라우저가 켜지지 않음');}
  return account;
}
async function readViews(records,{ready=connect,say=()=>{}}={}){
  const rows=records.filter(x=>article.test(x.url)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);
  const ids=[...new Set(rows.map(r=>article.exec(r.url)[1]))];
  if(!ids.length)return [];
  const helper=path.join(os.homedir(),'aside','tistory-twoblogs-20261119','mcpd.cjs');
  if(!fs.existsSync(helper))throw Error('티스토리 조회 도구 확인');
  const stop=Date.now()+limitMs;
  // PC를 막 켠 뒤에는 Aside가 뜨는 데 211초까지 걸렸다(12-23).
  const link=()=>ready(Math.max(0,Math.min(240000,stop-Date.now())));
  const env={...process.env,ACCT:await link()};
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'solio-stats-'));
  const child=spawn(process.execPath,[helper,root],{windowsHide:true,stdio:'ignore',env});
  let ended=false;
  child.on('error',()=>{ended=true;});child.on('exit',()=>{ended=true;});
  const until=async file=>{
    const end=Math.min(Date.now()+155000,stop);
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
      // 앞에서 읽은 글은 연결이 끊겨도 그대로 돌려준다.
      if(n>1)try{await link();}catch(e){say(e.message);break;}
      const left=ids.filter(id=>!counts.has(id));
      const file=path.join(root,'inbox','views-'+n+'.js');
      fs.writeFileSync(file+'.tmp',step(left),{flag:'wx'});
      fs.renameSync(file+'.tmp',file);
      const report=path.join(root,'outbox','views-'+n+'.txt');
      try{await until(report);}catch{say('화면이 제때 열리지 않음');break;}
      const raw=fs.readFileSync(report,'utf8');
      for(const [id,count] of parse(raw,left))counts.set(id,count);
      if(/^SOLIO_STOP$/m.test(raw)){say('티스토리 로그인 화면으로 넘어감');break;}
      say(/not connected to the daemon/i.test(raw)?'Aside 브라우저 연결 끊김':/SOLIO_VIEWS/.test(raw)?'일부 글의 자료가 오지 않음':'화면이 제때 열리지 않음');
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
module.exports={step,parse,readViews,stopHelper,limitMs};
