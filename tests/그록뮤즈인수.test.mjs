import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {daily,reportUsage,recordOutcome,businessReport} from '../tools/그록마케팅/업무분담.mjs';
import {measure,digest,yesterday,direction} from '../tools/그록마케팅/전환.mjs';
import {record,feedback} from '../tools/그록마케팅/성과.mjs';
import {tracking} from '../tools/그록마케팅/재평가.mjs';
import {key,publicUrl} from '../tools/그록마케팅/선별.mjs';
import {appendOutcome,pipeline} from '../tools/그록마케팅/기회분석.mjs';
import {market} from '../tools/그록마케팅/동향.mjs';
import morning from '../tools/그록마케팅/아침요약.cjs';

const day='2026-12-22',next='2026-12-23';
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gm-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function company(dir){
  return {dir,day,kind:'회사',mode:'예약',challenge:()=>({analysis:'반론',result:'비교',choice:'선택'}),
    load:()=>({data:{오늘웹봇수:4,해외조사:{},채널별24시간성과:{},댓글7일:{반복요청:{체험:2}}},
      ranked:[],joint:{lines:[],id:'abc',stamp:'v1'}})};
}
test('22일 0시부터 잔여 한도가 좋아도 조회와 모델 호출 없이 회사와 개인 메모를 각각 만든다',async t=>{
  const base=temp(t),book=path.join(base,'book');
  fs.writeFileSync(book,'| Muse Code(Meta) Power Usage 구독 | **2026-12-22 만료** 확인 |');
  let reads=0,calls=0;
  const read=()=>{reads++;return {allowance:{tier:'Muse Code Power Usage',window:{usedPercent:1},weekly:{usedPercent:5}}};};
  assert.ok(reportUsage(base,'2026-12-21',{book,read,now:()=>Date.parse('2026-12-21T23:59:59+09:00')}).available);
  for(const kind of ['회사','개인']){
    const dir=path.join(base,kind),diagnosis={};
    const ready=()=>!!reportUsage(dir,day,{book,read,diagnosis,now:()=>Date.parse(day+'T00:00:00+09:00')})?.available;
    const params=kind==='회사'?company(dir):{dir,day,kind,load:()=>({data:{메일기준일:day,메일:{중요알림:3,답장초안:1},일정수:{오늘:1,내일:1}}})};
    const r=await daily({...params,diagnosis,ready,ask:()=>{calls++;}});
    assert.equal(r.결과,'받음');assert.equal(r.대체사유,'구독 만료');
    assert.equal((await daily({...params,mode:'자동',ready})).까닭,'복구 대상 없음');
    const page=fs.readFileSync(path.join(dir,'오늘.md'),'utf8');
    assert.match(page,/PC 대체/);
    if(kind==='회사'){assert.doesNotMatch(page,/중요 메일/);assert.match(morning.morning(next,dir),/구독 만료/);}
    else {assert.match(page,/중요 알림 3건/);assert.doesNotMatch(page,/반론/);assert.equal(fs.existsSync(path.join(dir,day+'.요약.json')),false);}
  }
  assert.equal(reads,1);assert.equal(calls,0);
});
test('예약 실패와 자동 복구 모두 남기고 그록과 뮤즈의 중복 호출을 막는다',async t=>{
  const dir=temp(t),p=company(dir);
  let red=0,ask=0;
  const run=(mode)=>daily({...p,mode,challenge:()=>{red++;return p.challenge();},ask:()=>{
    if(++ask===1)throw Error('시간 초과');
    return '확인';
  }});
  assert.equal((await run('예약')).대체사유,'시간 초과');
  assert.equal((await run('자동')).담당,'뮤즈');
  assert.equal((await run('자동')).까닭,'복구 대상 없음');
  assert.deepEqual([red,ask],[1,2]);
  assert.match(morning.morning(next,dir),/최초 PC 대체 \(시간 초과\), 자동 복구 완료/);
  assert.deepEqual(yesterday(dir,day).반복요청7일,{체험:2});
  await daily({...p,mode:'수동',ready:()=>false});
  assert.match(morning.morning(next,dir),/자동 복구 완료, 이후 PC 대체/);
  assert.doesNotMatch(morning.morning(next,dir),/자동 복구 보류/);
  assert.equal((await run('자동')).까닭,'복구 대상 없음');
});
test('수동 복구 후 다시 PC가 맡았다면 오후 보류 이유까지 표시한다',async t=>{
  const dir=temp(t),p=company(dir);
  await daily({...p,ready:()=>false});
  await daily({...p,mode:'수동',ask:()=>'확인'});
  await daily({...p,mode:'수동',ready:()=>false});
  await daily({...p,mode:'자동',ready:()=>false,diagnosis:{code:'한도 소진'}});
  assert.match(morning.morning(next,dir),/수동 복구 완료, 이후 PC 대체 .*자동 복구 보류 \(한도 소진\)/);
});
test('조건 변경, 거절과 재실패에는 원래 보고를 보존하고 한 번만 복구를 시도한다',async t=>{
  for(const cause of ['조건','거절','실패']){
    const dir=temp(t),p=company(dir);
    await daily({...p,ready:()=>false});
    const report=()=>fs.readFileSync(path.join(dir,'오늘.md'),'utf8'),old=report();
    let calls=0;
    const run=()=>daily({...p,mode:'자동',load:()=>{
      const c=p.load();
      if(cause==='조건')c.joint.stamp='v2';
      if(cause==='거절')c.trials={events:[{id:'abc',stage:'거절'}]};
      return c;
    },ask:()=>{calls++;throw Error('개인 정보');}});
    await run();await run();
    assert.equal(calls,cause==='실패'?1:0);assert.equal(report(),old);
    assert.doesNotMatch(fs.readFileSync(path.join(dir,day+'.운영.json'),'utf8'),/개인 정보/);
    assert.match(morning.morning(next,dir),/자동 복구 보류/);
    fs.mkdirSync(path.join(dir,day));
    fs.writeFileSync(path.join(dir,day,'결과.json'),JSON.stringify({day,run:'daily',cards:[],received:{market:0}}));
    let searched=false;
    await market({root:dir,dir,day,readOnly:true,find:()=>{searched=true;}});
    assert.equal(searched,false);
    await market({root:dir,dir,day,find:async()=>{searched=true;return [];},save:()=>{}});
    assert.equal(searched,true);
  }
});
test('발굴 이후 확인한 후보별 단계만 집계한다. 중복 회신과 사유, 오래된 기록, 미래, 조작된 값은 제외한다',()=>{
  const leads=new Map(['그록','그록','뮤즈','공통'].map((owner,i)=>[i,{date:'2026-12-20',owner}]));
  const e=(id,stage,reason)=>({id,at:day,stage,reason});
  const events=[e(0,'문의'),e(0,'문의'),e(0,'상담'),e(0,'회신'),e(1,'거절','가격'),e(1,'거절','가격'),
    e(2,'계약'),e(3,'문의'),e(5,'계약'),{...e(3,'계약'),at:'2026-12-19'},{...e(3,'계약'),time:'invalid'},
    {...e(3,'계약'),time:'2026-12-22T10:00:00.000Z'}];
  const result=measure(leads,events,day,Date.parse(day+'T09:00:00Z'));
  assert.deepEqual(result.conversion,{그록:{후보:2,문의:1,상담:1,계약:0},뮤즈:{후보:1,문의:0,상담:0,계약:1},공통:{후보:1,문의:1,상담:0,계약:0}});
  assert.deepEqual(result.rejection,{가격:1});
});
test('국내외 원장에 각각 기록한 거절과 전환을 한 번씩만 연결하고 뮤즈의 보류를 다음 조사에 반영한다',t=>{
  const repo=temp(t),dir=path.join(repo,'회사'),root=path.join(repo,'웹봇');
  const at='2026-09-15',ms=Date.parse(at+'T05:00Z'),job='shift-b2b-leads-grok';
  const radar=path.join(repo,'.tmp','레이더',at);
  for(const folder of [dir,path.join(root,at),radar])fs.mkdirSync(folder,{recursive:true});
  const url=publicUrl('https://example.com/domestic'),foreign=publicUrl('https://example.org/foreign');
  fs.writeFileSync(path.join(root,at,'결과.json'),JSON.stringify({run:'daily',day:at,cards:[{id:key(url),url,status:'근거 일치'}]}));
  fs.writeFileSync(path.join(radar,'서버_'+job+'-0700.json'),JSON.stringify({job,finder:'muse',schema:'synk-collect-radar/v1',answer:{cards:[{url:foreign}]}}));
  const paths={repo,dir,root};
  recordOutcome(paths,key(url),'문의',ms);
  recordOutcome(paths,key(url),'거절',ms,'일정');
  recordOutcome(paths,key(foreign),'상담',ms);
  recordOutcome(paths,key(foreign),'거절',ms,'가격');
  assert.deepEqual(feedback(dir,at).map(e=>e.id),[key(foreign),key(foreign)]);
  assert.deepEqual(feedback(root,at).map(e=>e.id),[key(url),key(url)]);
  const {events}=tracking({...paths,day:at,ranked:[],now:ms});
  const flow=pipeline({...paths,day:at,events});
  assert.deepEqual(flow.lost,{일정:1,가격:1});
  assert.equal(flow.conversion.그록.문의,1);
  assert.equal(flow.conversion.뮤즈.상담,1);
  const c=company(dir).load();
  c.data.고객반응=digest(flow.lost,{});
  c.feedback=digest(flow.lost,{},'보류');
  assert.ok(businessReport(at,c,null,'검토').includes(direction(c.feedback)));
});
test('국내외 거절 사유는 분류만 받고 그록에는 검증한 가설만 인계한다',t=>{
  const dir=temp(t),at='2026-09-15',id='a'.repeat(16),now=Date.parse(at+'T05:00Z');
  fs.mkdirSync(path.join(dir,at));
  fs.writeFileSync(path.join(dir,at,'결과.json'),JSON.stringify({cards:[{id}]}));
  const analysis={tracking:[{id,date:at}]};
  assert.throws(()=>record(dir,id,'계약',at,now,'가격'));
  assert.throws(()=>appendOutcome(dir,at,id,'거절',analysis,now,'개인 사유'));
  record(dir,id,'거절',at,now,'일정');
  appendOutcome(dir,at,id,'거절',analysis,now,'일정');
  assert.deepEqual(feedback(dir,at).map(e=>e.reason),['일정','일정']);
  const val=digest({일정:1,고객이름:42},{가격:2,신청:1,주소:22},'수정');
  const file=path.join(dir,day+'.요약.json');
  fs.writeFileSync(file,JSON.stringify({date:day,owner:'PC',feedback:{...val,원문:'금액',거절30일:{일정:1,고객이름:42}}}));
  const f=yesterday(dir,day);
  assert.deepEqual(f,{거절30일:{일정:1},반복요청7일:{가격:2},뮤즈검토:null});
  assert.match(direction(f),/일정.*가격/);
});
