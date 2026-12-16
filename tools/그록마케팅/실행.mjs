#!/usr/bin/env node
// 홍보팀은 제안과 출처를 비공개 파일로만 남긴다. 발송, 승인함, 계정 설정, 영업 원장 쓰기 경로는 없다.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import shared from '../lib/공용작업본.js';
import {desks,research,request} from './역할.mjs';
import {prepare,verify,radar,dedupe,key,seoul,publicUrl,eligibleDraft} from './선별.mjs';
import {review,shortlist,draftTargets,writeDrafts,strategy,supplement} from './검토.mjs';
import {previous,feedback,record,learn,ledger,readJson} from './성과.mjs';
import {render} from './보고.mjs';
import {plans,screen} from './기획대조.mjs';

export const base=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅');
const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
const radarRoot=process.env.SYNK_RADAR_ROOT||path.join(repo,'.tmp','레이더');
function save(file,data){
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,typeof data==='string'?data:JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  fs.renameSync(tmp,file);
}
const issue=e=>/billing|payment|credit|balance/i.test(e.message)?'구독 확인':
  ({RATE_LIMIT:'사용량 한도',NEEDS_LOGIN:'로그인 확인',TIMEOUT:'시간 초과',NOT_INSTALLED:'설치 확인'})[e.code]||'응답 미확인';

export async function run({root=base,day=seoul(),source=radarRoot,find=research,check=verify,rank=review,
  write=writeDrafts,plan=strategy,counts=ledger,backup=find===research?supplement:null,offline=false}={}) {
  const folder=path.join(root,day), report=path.join(folder,'결과.json'), cache=path.join(folder,'역할별');
  fs.mkdirSync(cache,{recursive:true});
  if(fs.existsSync(report)&&readJson(report).done)return readJson(report);
  const history=previous(root,day), events=feedback(root,day),stats=counts(day);
  const {blocked,results}=learn(history,events,day);
  const older=history.flatMap(x=>x.cards.filter(c=>c.status==='근거 일치'));
  const angle=history.at(-1)?.brief||'';
  const notes=[],inputs={},collected=[],checked=new Set();
  const addChecked=value=>{const url=publicUrl(value);if(url)checked.add(url);};
  let paused=false,failed=false;
  const missing={};
  try{
    const server=radar(source,day);
    inputs.기존서버=server.length+'건 재검토';
    server.forEach(x=>addChecked(x.url));
    collected.push(...server);
  }catch{notes.push('기존 서버 파일 확인 필요');failed=true;}
  function collect(role,data,origin){
    if(!Array.isArray(data?.items)||!Array.isArray(data?.checked))throw Error('구조');
    const rows=data.items.slice(0,60).map(x=>prepare(x,role,day,origin)).filter(Boolean).slice(0,desks[role][1]);
    const urls=[...new Set([...data.checked,...rows.map(x=>x.url)].map(publicUrl).filter(Boolean))].slice(0,role==='사냥꾼'?30:10);
    if(!urls.length)return false;
    if(role==='사냥꾼')urls.forEach(addChecked);
    save(path.join(cache,role+'.json'),{origin,checked:urls,items:rows});
    inputs[role]=origin+' 조사, '+urls.length+'개 주소 검토, 후보 '+rows.length+'건';
    collected.push(...rows);
    return true;
  }
  for(const role of Object.keys(desks)){
    const file=path.join(cache,role+'.json'),exclude=older.filter(x=>x.role===role).map(x=>x.url);
    try{
      let data;
      if(fs.existsSync(file))data=readJson(file);
      else {
        if(paused||offline)throw Error('미실행');
        data=await find(role,day,exclude,angle);
      }
      if(!collect(role,data,data.origin==='GPT 보완'?'GPT 보완':'그록'))throw Error('근거 없음');
    }catch(e){
      const reason=issue(e);
      if(/구독|한도|로그인|설치/.test(reason))paused=true;
      inputs[role]=reason;missing[role]=request(role,day,exclude,angle);
    }
  }
  if(Object.keys(missing).length){
    let answers;
    if(backup&&!offline)try{answers=await backup(missing);}catch{notes.push('GPT 보완 조사 미확인');}
    for(const role of Object.keys(missing)){
      const reason=inputs[role];
      try{
        if(collect(role,answers?.[role],'GPT 보완')){
          notes.push(role+' 그록 '+reason+' 후 GPT로 보완');continue;
        }
      }catch{}
      notes.push(role+' '+reason);failed=true;
    }
  }
  const extra=path.join(folder,'수동보강.json');
  if(fs.existsSync(extra)){
    const rows=readJson(extra).slice(0,12).map(x=>prepare(x,x.role,day,'직접 확인')).filter(Boolean);
    for(const x of rows)if(x.role==='사냥꾼')addChecked(x.url);
    inputs.직접확인=rows.length+'건 추가 대조';
    collected.push(...rows);
  }
  const possible=collected.filter(c=>!blocked.has(c.id)&&!older.some(x=>x.id===c.id));
  const examined=[];
  for(const c of possible)examined.push({...c,status:await check(c)});
  // 같은 기관의 다른 URL 가운데 근거가 확인된 쪽을 먼저 남긴다.
  const cards=screen(dedupe(examined.sort((a,b)=>Number(b.status==='근거 일치')-Number(a.status==='근거 일치')),older),root===base?plans(repo):null);
  if(cards.some(c=>c.plan))notes.push('기획 장부 대조로 '+cards.filter(c=>c.plan).length+'건의 초안을 보류했습니다.');
  const verified=cards.filter(c=>c.status==='근거 일치');
  const candidates=verified.filter(c=>!c.watch&&!/조사 전용|연락 제외|접수 불가/.test(c.channel)&&['사냥꾼','협상가'].includes(c.role));
  let top=[],drafts=[],brief='';
  async function cached(label,input,task,usable=()=>true){
    const f=path.join(cache,label+'-'+key(JSON.stringify(input))+'.json');
    if(fs.existsSync(f)){
      const known=readJson(f);
      if(usable(known))return known;
    }
    if(offline)throw Error('미실행');
    const data=await task();if(usable(data))save(f,data);return data;
  }
  if(candidates.length){
    try{
      top=shortlist(candidates,await cached('검토',candidates,()=>rank(candidates,day)));
      inputs.GPT='원문 일치 후보 '+candidates.length+'건 중 '+top.length+'건 선별';
    }catch{notes.push('GPT 검토 대기');failed=true;}
    if(top.length)try{
      const first=draftTargets(top);
      const valid=await cached('초안',first,()=>write(first),list=>Array.isArray(list)&&first.every(c=>list.some(d=>d.id===c.id&&eligibleDraft(d))));
      drafts=first.map(c=>valid.find(d=>d.id===c.id&&eligibleDraft(d))).filter(Boolean);
      if(drafts.length!==first.length){notes.push('일부 초안 형식 확인 필요');failed=true;}
      inputs.카본='초안 '+drafts.length+'건';
    }catch{notes.push('카본 초안 대기');failed=true;}
  }
  const facts={day,stats,results,signals:verified.slice(0,8).map(c=>[c.role,c.product,c.signal.slice(0,50)]),proposals:top.length,drafts:drafts.length};
  if(!paused)try{brief=await cached('참모',facts,()=>plan(facts));}catch{notes.push('참모 의견 대기');failed=true;}
  if(!brief)failed=true;
  if(Object.values(results).reduce((n,x)=>n+(x.제출||0),0)<10&&brief){
    if(/회신|응답률|답장|전환율|수주율/.test(brief))brief='';
    brief='확인된 제출이 10건 미만이므로 채널 비교는 보류합니다. '+(brief||'이번에는 한 가지 시연에서 작업 전후 차이가 바로 보이는지 확인합니다.');
  }
  inputs.참모=brief?'다음 조사 방향 기록':'미확인';
  if(!stats)notes.push('영업 원장 활동 미확인');
  const result={day,checked:checked.size,inputs,cards,top,drafts,brief,stats,results,notes,done:!failed&&!offline};
  const body=render(result);
  save(path.join(folder,'홍보 기회.md'),body);
  if(!fs.existsSync(path.join(root,'오늘.md'))||day===seoul())save(path.join(root,'오늘.md'),body);
  if(new Date(day+'T00:00:00Z').getUTCDay()===1||!history.length){
    save(path.join(folder,'다음 실험.md'),'# '+day+' 홍보 실험\n\n'+body.split('## 다음 조사\n\n')[1].split('## 조사 기록')[0]);
  }
  save(report,result);
  return result;
}

async function main(args) {
  if(args[0]==='결과'&&args.length===3){record(base,args[1],args[2]);return;}
  if(args.length!==1||!['--실행','--상태'].includes(args[0]))throw Error('사용법');
  const day=seoul(),file=path.join(base,day,'결과.json');
  let r;
  if(args[0]==='--상태')r=fs.existsSync(file)?readJson(file):null;
  else{
    fs.mkdirSync(base,{recursive:true});
    const lock=path.join(base,'조사.lock');
    if(fs.existsSync(lock)&&Date.now()-fs.statSync(lock).mtimeMs>70*60000)fs.renameSync(lock,lock+'.'+Date.now());
    fs.writeFileSync(lock,String(process.pid),{flag:'wx'});
    try{r=await run({day});}finally{fs.unlinkSync(lock);}
  }
  console.log(JSON.stringify({날짜:day,결과:r?.done?'받음':r?'부분 완료':'시작 전',조사:r?.checked,
    찾음:r?.cards.filter(c=>c.status==='근거 일치').length,제안:r?.top.length,초안:r?.drafts.length,까닭:r?.notes.join(', ')}));
  if(args[0]==='--실행'&&!r?.done)process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main(process.argv.slice(2)).catch(e=>{
  console.error(e.code==='EEXIST'?'이미 조사 중입니다.':'홍보마케팅 실행이나 입력 자료를 확인해 주세요.');process.exitCode=1;
});
