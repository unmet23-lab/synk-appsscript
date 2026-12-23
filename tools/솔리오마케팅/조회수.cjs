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
const host='throneandliberty.tistory.com';
const output=[];
for(const id of ids){
  const expected='https://'+host+'/manage/statistics/entry/'+id;
  const p=await openTab(expected);
  try{
    await sleep(2300);
    if(p.url()!==expected){console.log('SOLIO_STOP');break;}
    const count=await p.evaluate(id=>{
      if(!document.title.includes('솔리오')||!document.querySelector('a[href="https://throneandliberty.tistory.com/'+id+'"],a[href="/'+id+'"]'))return null;
      const lines=document.body.innerText.split('\n').map(x=>x.trim());
      const i=lines.indexOf('누적 조회수');
      if(i<0||!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(lines[i+1]))return null;
      return Number(lines[i+1].replaceAll(',',''));
    },id);
    if(Number.isSafeInteger(count))output.push([id,count]);
  }finally{await closeTab(p).catch(()=>{});}
}
console.log('SOLIO_VIEWS '+JSON.stringify(output));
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
  const stopAt=Date.now()+300000;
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
    // 붐비는 PC에서는 탭 하나를 여는 데 40초까지 걸린다. Aside는 한 번에 보낸 단계를 120초에 끊고 값은 단계 끝에서
    // 한 번만 찍으므로, 여러 글을 함께 보내면 먼저 읽은 값까지 버려진다. 글마다 따로 보내고 로그인 화면이면 멈춘다.
    const counts=new Map();
    for(const id of ids){
      if(Date.now()>stopAt)break;
      const file=path.join(root,'inbox','views-'+id+'.js');
      fs.writeFileSync(file+'.tmp',step([id]),{flag:'wx'});
      fs.renameSync(file+'.tmp',file);
      const report=path.join(root,'outbox','views-'+id+'.txt');
      try{await until(report);}catch{break;}
      const raw=fs.readFileSync(report,'utf8');
      for(const [key,count] of parse(raw,[id]))counts.set(key,count);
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
