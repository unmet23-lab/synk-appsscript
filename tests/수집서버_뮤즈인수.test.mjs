import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {목록읽기,회차들,회차담당,뮤즈만료} from '../tools/수집서버/lib/목록.mjs';
import {줄돌리기,상태읽기,줄상태파일} from '../tools/수집서버/lib/줄.mjs';
import {선별돌리기} from '../tools/수집서버/lib/선별.mjs';
import {상태문서,선별상태읽기} from '../tools/수집서버/lib/상태.mjs';
import {묶음쓰기,묶음읽기} from '../tools/수집서버/lib/판정.mjs';
import {맡기기,수신} from '../tools/수집서버/lib/예비판정.mjs';

const 모든일=목록읽기(),목록=모든일.filter(x=>x.lane==='muse');
const 시작=Date.parse('2026-12-22T00:00:00+09:00'),하루=86400000;
const iso=n=>new Date(n).toISOString();
const 회차=목록.flatMap(job=>회차들(job,시작,시작+하루-1).map(slot=>({job,slot}))).sort((a,b)=>a.slot-b.slot);
const 임시=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gm-server-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
};
test('같은 예약의 시각으로 담당을 고정하고 GPT, Gemini와 기존 그록의 예약을 보존한다',()=>{
  assert.equal(시작,뮤즈만료);
  assert.equal(목록.length,8);assert.equal(회차.length,8);
  for(const job of 모든일){
    assert.equal(회차담당(job,시작-1),job);
    const after=회차담당(job,시작);
    if(job.lane!=='muse'){assert.equal(after,job);continue;}
    assert.deepEqual(after,{...job,who:'grok',lane:'grok',takeover:시작});
  }
});
test('만료 뒤 첫날 8개를 정확히 한 번씩 실행하고 실제 발굴 담당으로 선별한다',async t=>{
  const 뿌리=임시(t);
  let now=시작,calls=0,muse=0;
  const 옵션={뿌리,홈:뿌리,목록,설정:{},지금:()=>now,몫읽기:()=>{muse++;},무스부르기:()=>{muse++;},
    그록부르기:async({프롬프트})=>{
      calls++;assert.ok(프롬프트.length>100);
      return {됨:true,답:{report:'',cards:[],unavailable:[]}};
    }};
  const run=lane=>줄돌리기(lane,옵션);
  assert.equal((await run('grok')).한일,'none');
  for(const {job,slot} of 회차){
    now=slot;
    assert.equal((await run('muse')).한일,'none');
    const r=await run('grok');
    assert.equal(r.job,job.id);
    assert.equal(r.result,'empty');
    assert.equal((await run('grok')).한일,'none');
  }
  assert.deepEqual([calls,muse],[8,0]);
  const inbox=path.join(뿌리,'inbox','grok');
  const files=fs.readdirSync(inbox);
  assert.equal(files.length,8);
  const first=JSON.parse(fs.readFileSync(path.join(inbox,files[0]),'utf8'));
  assert.equal(first.who,'grok');
  const box=path.join(뿌리,'inbox','muse');
  fs.mkdirSync(box,{recursive:true});
  fs.writeFileSync(path.join(box,files[0]),JSON.stringify({...first,who:'muse'}));
  const old={...first,who:'muse',slot:iso(Date.parse(first.slot)-하루)};
  fs.writeFileSync(path.join(box,'old-'+files[0]),JSON.stringify(old));
  await 선별돌리기(옵션);
  const runs=선별상태읽기(뿌리).runs;
  assert.equal(runs.filter(r=>r.who==='grok').length,8);
  assert.deepEqual(runs.filter(r=>r.who==='muse').map(r=>r.slot),[old.slot]);
  const s=상태읽기(뿌리,'muse');
  s.startedAt=iso(시작-하루);
  s.history=[{job:old.job,slot:old.slot,result:'empty',code:null}];
  fs.writeFileSync(줄상태파일(뿌리,'muse'),JSON.stringify(s));
  const doc=상태문서(뿌리,{목록,now});
  assert.equal(doc.jobs.filter(r=>r.who==='grok'&&r.result==='empty').length,8);
  assert.equal(doc.jobs.filter(r=>r.who==='muse'&&r.result==='empty').length,1);
  assert.ok(doc.jobs.every(r=>r.who===(Date.parse(r.scheduledAt)<시작?'muse':'grok')));
});
test('과거 그록 회차와 자정을 넘긴 예비 판정을 중복 없이 인계한다',async t=>{
  const 뿌리=임시(t),job=목록.find(x=>x.id==='engine-news-grok'),slot=회차.find(x=>x.job===job).slot;
  fs.mkdirSync(path.join(뿌리,'state'));
  const old=상태읽기(뿌리,'grok');
  old.runs[job.id]={lastSlot:iso(slot-하루*7),result:'failed',attempts:2};
  fs.writeFileSync(줄상태파일(뿌리,'grok'),JSON.stringify(old));
  const options={뿌리,목록:[job],설정:{},지금:()=>slot,
    그록부르기:async()=>({됨:true,답:{report:'',cards:[],unavailable:[]}})};
  assert.equal((await 줄돌리기('grok',options)).job,job.id);
  assert.deepEqual(상태읽기(뿌리,'grok').history.map(r=>r.slot),[iso(slot)]);
  const id=묶음쓰기(뿌리,{section:'contest',criteria:'조건',cards:[{id:'a',title:'a'}],cases:[],live:[],now:시작-1000});
  const batch=묶음읽기(뿌리,id);
  const peer=lane=>({lane,state:'idle',judge:{}});
  const s={judge:{}};
  맡기기(s,batch,시작-1000,peer);
  assert.equal(s.judge.request.lane,'muse');
  assert.equal(수신(s,뿌리,시작,peer).status,'waiting');
  assert.equal(s.judge.request.lane,'grok');
  const complete={judge:{}};
  맡기기(complete,batch,시작-1000,peer);
  const reply={nonce:complete.judge.request.nonce,batchId:id,at:iso(시작-1),results:[{id:'a',verdict:'pass',reason:'확인',dupOf:null}]};
  assert.equal(수신(complete,뿌리,시작,()=>({judge:{reply}})).status,'ok');
});
test('그록이 이튿날 처음 깨어나면 누락한 인수 회차만 남기고 멈췄던 뮤즈는 휴면으로 복귀한다',async t=>{
  const 뿌리=임시(t),{slot,job}=회차[0];
  fs.mkdirSync(path.join(뿌리,'state'));
  const s=상태읽기(뿌리,'muse');
  Object.assign(s,{state:'stopped',stopReason:'LOGIN_EXPIRED'});
  fs.writeFileSync(줄상태파일(뿌리,'muse'),JSON.stringify(s));
  const options={뿌리,목록:[job],설정:{},지금:()=>slot+하루,
    그록부르기:async()=>({됨:true,답:{report:'',cards:[],unavailable:[]}})};
  await 줄돌리기('muse',options);
  assert.equal(상태읽기(뿌리,'muse').state,'idle');
  assert.equal(상태읽기(뿌리,'muse').stopReason,null);
  await 줄돌리기('grok',options);
  assert.deepEqual(상태읽기(뿌리,'grok').history.map(r=>[r.slot,r.result,r.code]),
    [[iso(slot),'skipped','SUPERSEDED'],[iso(slot+하루),'empty',null]]);
});
test('당일 첫 회차가 이미 지난 뒤 처음 깨어도 빠뜨리지 않고 예비 판정도 만료된 계정에 보내지 않는다',async t=>{
  const 뿌리=임시(t),{job,slot}=회차[0];
  const options={뿌리,목록:[job],설정:{},지금:()=>slot+60000,
    그록부르기:async()=>({됨:true,답:{report:'',cards:[],unavailable:[]}})};
  assert.equal((await 줄돌리기('grok',options)).job,job.id);
  const batch={batchId:'trial',section:'info',cards:[{id:'a'}],criteria:[]};
  for(const [now,owner] of [[시작-1,'muse'],[시작,'grok']]){
    const s={judge:{}};
    assert.ok(맡기기(s,batch,now,lane=>({lane,state:'idle',judge:{}})));
    assert.equal(s.judge.request.lane,owner);
  }
});
