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
import {readWeb} from './웹봇호출.mjs';
import {compose,inspect,sanitize} from './웹봇검증.mjs';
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
  const events=[...feedback(root,day),...feedback(manual,day)];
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
      const cards=r.items.map(x=>sanitize(x,desk,day)).filter(Boolean);
      cache.input[desk]={count:r.items.length,cards};
    }
    save(cacheFile,cache);
  }
  const received={},invalid={},checked=[];
  for(const desk of desks){
    const item=cache.input[desk];
    if(!item)continue;
    received[desk]=item.count;
    invalid[desk]=item.count-item.cards.length;
    for(const c of item.cards)checked.push(await inspect(c,day,read));
  }
  const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
  const cards=screen(checked,planIndex??(root===home?plans(repo):null));
  const seen=existing??(root===home&&run==='daily'?radar(repo,day,path.join(path.dirname(root),'뮤즈')).seen:[]);
  const {top,drafts,issues}=await compose(cards,{...exclusions(root,day,run,seen),day,rank,write,cache:cache.model});
  save(cacheFile,cache);
  for(const d of needs())issues.push(sources[d].name+' 보고서 미수신');
  const clean=rows=>rows.map(({excerpt,...c})=>c);
  const result={day,run,checkedAt:new Date().toISOString(),received,invalid,cards:clean(cards),top:clean(top),drafts,issues,done:!issues.length};
  publish(result);
  save(resultFile,result);
  if(result.done)fs.unlinkSync(cacheFile);
  return result;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const flag=process.argv[2];
  if(!['--실행','--연동시험'].includes(flag)||process.argv.length!==3){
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
