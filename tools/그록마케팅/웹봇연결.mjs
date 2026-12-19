import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import shared from '../lib/공용작업본.js';
import {radar} from './인계자료.mjs';
import {readJson,feedback,learn,previous} from './성과.mjs';
import {seoul} from './선별.mjs';
import {sources} from './웹봇읽기.mjs';
import {section,archive} from './발견실험.mjs';
import {readWeb} from './웹봇호출.mjs';
import {compose,checkSource,validateBatch} from './웹봇검증.mjs';
import {report} from './웹봇보고.mjs';
import {plans,screen} from './기획대조.mjs';

const home=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅','웹봇');
const desks=Object.keys(sources);
const optional=(file,empty)=>fs.existsSync(file)?readJson(file):empty;
function save(file,data) {
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,typeof data==='string'?data:JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}

function exclusions(root,day,run,existing){
  const manual=path.dirname(root);
  const older=[...previous(root,day),...previous(manual,day)];
  const events=[...feedback(root,day),...feedback(manual,day),...feedback(path.join(manual,'뮤즈'),day)];
  const {blocked}=learn(older,events,day);
  for(const id of existing)blocked.add(id);
  // 시험본은 일일 실적과 중복 이력에 섞지 않는다. 실제 제외 및 연락 기록은 양쪽에 적용한다.
  const today=optional(path.join(manual,day,'결과.json'),{cards:[],drafts:[]});
  const history=[...older,today].flatMap(r=>r.cards.filter(c=>blocked.has(c.id)||
    (run==='daily'&&r.drafts?.some(d=>d.id===c.id))));
  return {history,blocked};
}

export async function connect({root=home,day=seoul(),run='daily',receive=readWeb,read,rank,write,existing,planIndex}={}){
  if(!['pilot','daily'].includes(run)||!/^\d{4}-\d\d-\d\d$/.test(day)||new Date(day).toISOString().slice(0,10)!==day)throw Error('실행 구분 확인');
  const base=run==='daily'?root:path.join(root,'연동시험');
  const dir=path.join(base,day);
  fs.mkdirSync(dir,{recursive:true});
  const resultFile=path.join(dir,'결과.json'), cacheFile=path.join(dir,'검토중.json');
  const done=optional(resultFile,null);
  const publish=data=>{
    const text=report(data);
    save(path.join(dir,'콜드메일 초안.md'),text);
    save(path.join(base,'오늘.md'),text);
  };
  if(done?.done&&done.day===day&&done.run===run){
    if(!fs.existsSync(path.join(dir,'콜드메일 초안.md'))||!fs.existsSync(path.join(base,'오늘.md')))publish(done);
    return done;
  }
  const cache=optional(cacheFile,{input:{},model:{}});
  const needs=()=>desks.filter(d=>!Object.hasOwn(cache.input,d));
  const needed=needs();
  if(needed.length){
    const reports=await receive({day,run,needed}).catch(()=>({}));
    for(const desk of needed){
      const r=reports?.[desk];
      if(r?.schema!=='synk-brief-v1'||r.run!==run||r.day!==day||r.desk!==desk||
        !Array.isArray(r.items)||r.items.length>sources[desk].limit)continue;
      cache.input[desk]=validateBatch(r.items,desk,day);
      if(run==='daily')cache.input[desk].experiment=section(r.experiment);
    }
    save(cacheFile,cache);
  }
  if(run==='daily')archive(dir,day,cache.input,save);
  const received={},invalid={},checks={},checked=[];
  for(const desk of desks){
    const item=cache.input[desk];
    if(!item)continue;
    received[desk]=item.count;
    invalid[desk]=item.count-item.cards.length;
    checks[desk]={corrected:item.corrected??0,reasons:item.reasons??{}};
    for(const c of item.cards)checked.push(await checkSource(c,day,read));
  }
  const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
  const cards=screen(checked,planIndex??(root===home?plans(repo):null));
  const seen=existing??(root===home&&run==='daily'?radar(repo,day,path.join(path.dirname(root),'뮤즈')).seen:[]);
  const {top,drafts,issues}=await compose(cards,{...exclusions(root,day,run,seen),day,rank,write,cache:cache.model});
  save(cacheFile,cache);
  for(const d of needs())issues.push(sources[d].name+' 보고서 미수신');
  const clean=rows=>rows.map(({excerpt,...c})=>c);
  const result={day,run,checkedAt:new Date().toISOString(),received,invalid,checks,cards:clean(cards),top:clean(top),drafts,issues,done:!issues.length};
  publish(result);
  save(resultFile,result);
  if(result.done)fs.unlinkSync(cacheFile);
  return result;
}

// 이미 끝난 날의 같은 보고서만 다시 검증한다. 기존 초안, 승인 상태, 첫 검증 시각은 손대지 않는다.
export async function recoverDay({root=home,day=seoul(),reports,read,now=Date.now(),planIndex}){
  const folder=path.join(root,day),file=path.join(folder,'결과.json');
  if(seoul(now)!==day)throw Error('당일 보고서만 복구합니다.');
  const before=fs.readFileSync(file,'utf8'),v=JSON.parse(before);
  if(v.run!=='daily'||!v.done||v.day!==day)throw Error('완료한 당일 보고서가 아닙니다.');
  const index=planIndex??plans(shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url))));
  const restored=[];
  for(const desk of desks){
    const src=reports[desk];
    if(!src||src.day!==day||src.desk!==desk||src.run!=='daily'||src.schema!=='synk-brief-v1'||!Array.isArray(src.items)||
       src.items.length!==v.received[desk]||src.items.length>sources[desk].limit)continue;
    const batch=validateBatch(src.items,desk,day);
    const prior=v.cards.filter(c=>c.desk===desk);
    const beforeCount=restored.length;
    if(prior.some(c=>!batch.cards.some(b=>c.id===b.id&&c.evidence===b.evidence)))throw Error('다른 보고서와 합칠 수 없습니다.');
    for(const c of batch.cards){
      const prev=prior.find(x=>x.id===c.id);
      if(prev&&prev.status!=='원문 미확인'||!prev&&!(v.invalid[desk]>0)||v.cards.some(x=>x!==prev&&x.id===c.id))continue;
      const checked=await checkSource(c,day,read);
      if(checked.status!=='근거 일치')continue;
      const {excerpt,...clean}=checked;
      const [safe]=screen([{...clean,watch:true,recoveredAt:new Date(now).toISOString()}],index);
      if(prev)v.cards[v.cards.indexOf(prev)]=safe;
      else{v.cards.push(safe);v.invalid[desk]--;}
      restored.push(safe.id);
    }
    if(restored.length>beforeCount){
      v.checks??={};
      v.checks[desk]={corrected:batch.corrected??0,reasons:batch.reasons??{}};
    }
  }
  if(!restored.length)return [];
  const md=report(v);
  if(before!==fs.readFileSync(file,'utf8'))throw Error('다른 회차가 검증 자료를 갱신했습니다.');
  save(file,v);save(path.join(folder,'콜드메일 초안.md'),md);save(path.join(root,'오늘.md'),md);
  return restored;
}

// 기존 일일 보고서를 다시 작성하지 않는다. 동일한 날짜와 같은 항목일 때 빠진 실험 절만 채운다.
export async function completeIdeas({root=home,day=seoul(),receive=readWeb}={}){
  const folder=path.join(root,day),batch=path.join(folder,'발견안.json');
  const done=readJson(path.join(folder,'결과.json'));
  if(!done.done||done.run!=='daily'||done.day!==day)throw Error('일일 결과 확인');
  const prior=optional(batch,{day,ideas:{}});
  if(prior.day!==day)throw Error('발견 기준일 확인');
  const input=Object.fromEntries(desks.map(d=>[d,{experiment:section(prior.ideas[d])}]));
  const needed=desks.filter(d=>!input[d].experiment);
  const reports=needed.length?await receive({day,run:'daily',needed}):{};
  for(const desk of needed){
    const r=reports?.[desk];
    if(r?.day!==day||r.desk!==desk||r.run!=='daily'||r.schema!=='synk-brief-v1'||!Array.isArray(r.items)||
       r.items.length!==done.received[desk]||r.items.length>sources[desk].limit)continue;
    const {cards}=validateBatch(r.items,desk,day);
    const original=done.cards.filter(x=>x.desk===desk);
    if(cards.length!==original.length||!original.every(a=>cards.some(b=>a.id===b.id&&a.evidence===b.evidence&&a.idea===b.idea&&a.deadline===b.deadline)))continue;
    input[desk].experiment=section(r.experiment);
  }
  if(needed.length)archive(folder,day,input,save);
  return desks.filter(k=>!input[k].experiment);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const flag=process.argv[2];
  if(flag==='--발견보완'&&process.argv.length===3){
    const missing=await completeIdeas();
    console.log(JSON.stringify({누락:missing}));
    if(missing.length)process.exitCode=1;
  }else if(!['--실행','--연동시험'].includes(flag)||process.argv.length!==3){
    console.log('node tools/그록마케팅/웹봇연결.mjs --실행 또는 --연동시험');
    process.exitCode=2;
  }else try{
    const r=await connect({run:flag==='--실행'?'daily':'pilot'});
    console.log(JSON.stringify({결과:r.done?'받음':'미완료',보고서:Object.keys(r.received).length,
      근거일치:r.cards.filter(c=>c.status==='근거 일치').length,메일:r.drafts.filter(d=>d.route==='email').length,
      신청서:r.drafts.filter(d=>d.route==='form').length,까닭:r.issues.join(', ')}));
    if(!r.done)process.exitCode=1;
  }catch{
    console.log(JSON.stringify({결과:'실패',까닭:'보관함과 웹봇 연결 설정 확인 필요'}));
    process.exitCode=1;
  }
}
