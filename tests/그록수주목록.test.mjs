import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import {board} from '../tools/그록마케팅/수주목록.mjs';
import {key,DAY} from '../tools/그록마케팅/선별.mjs';
import {morning} from '../tools/그록마케팅/아침요약.cjs';
const day='2026-12-20',now=Date.parse(day+'T20:00:00+09:00');
function setup(t,rolling=false){
  const repo=fs.mkdtempSync(path.join(os.tmpdir(),'synk-queue-')),root=path.join(repo,'웹봇'),dir=path.join(repo,'뮤즈');
  t.after(()=>fs.rmSync(repo,{recursive:true,force:true}));
  const url='https://example.org/jobs/123',id=key(url),paths={repo,dir,root};
  const put=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,typeof v==='string'?v:JSON.stringify(v));return p;};
  const row={id,url,deadline:rolling?'':'2026-12-21',lane:'중소기업',evidence:'제품 원본 편집',flags:[],tags:['편집'],
    signal:rolling?'수시 접수 확인 필요':'공개 모집 확인 필요',sourceVersion:'abc'};
  const store=()=>put(path.join(dir,day+'.영상의뢰.json'),{day,rows:[row]});
  store();
  const run=(args=[],ms=now)=>board(paths,args,ms);
  const show=(args,ms)=>run(args,ms).rows.find(x=>x.id===id);
  const proof={day,stamp:show().f.stamp,eligible:true,capacity:true,budget:true,application:true,original:true,permission:true,
    remote:true,credentials:true,revenue:300000,hourly:30000,minutes:180,other:50000,currency:'KRW'};
  const verify=()=>put(path.join(dir,'검토근거.json'),{[id]:proof});
  const doc=put(path.join(repo,'brief.md'),'draft'),receipt=path.join(repo,'receipt.png');
  fs.writeFileSync(receipt,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
  const approve=()=>{
    verify();
    assert.equal(show(['제안서',id,doc]).step,'검수 대기');
    assert.equal(show(['검수완료',id,doc]).step,'승인 대기');
    assert.equal(show(['제출승인',id,doc]).step,'제출 대기');
  };
  const submit=['접수증',id,'제출',day+'T20:00:00+09:00',receipt];
  return {id,run,show,doc,verify,approve,receipt,submit,proof,put,repo,dir,row,store};
}
test('수시 모집은 하루가 지나도 남고 당일 접수 여부, 조건과 양수 원가 차액을 확인한다',t=>{
  const {id,show,proof,verify,approve,doc}=setup(t,true);
  verify();assert.equal(show().step,'수시 모집 확인');
  proof.open=true;proof.other=500000;verify();assert.match(show().action,/이익 없음/);
  proof.other=0;approve();
  assert.equal(show([],now+DAY).step,'수시 모집 확인');
  assert.throws(()=>show(['제출승인',id,doc],now+DAY));
});
test('초안 변경, 승인 누락, 접수증 중복을 막고 실제 접수부터 48시간을 센다',t=>{
  const {show,approve,submit,receipt,doc,id,put,dir}=setup(t);
  assert.throws(()=>show(submit));
  approve();
  put(doc,'different');assert.throws(()=>show(submit));assert.equal(show().step,'근거 보완');
  put(doc,'draft');assert.throws(()=>show([...submit.slice(0,4),doc]));
  assert.equal(show(submit,now+DAY).step,'반응 대기');
  assert.throws(()=>show(submit,now+DAY));
  assert.equal(show([],now+2*DAY-1).step,'반응 대기');
  assert.equal(show([],now+2*DAY).step,'48시간 경과');
  const f=path.join(dir,'확인기록.jsonl');
  assert.equal(fs.readFileSync(f,'utf8').trim().split('\n').length,1);
  show(['후속',id,'회신'],now+DAY);
  assert.equal(show([],now+2*DAY).step,'회신');
  show(['후속',id,'계약'],now+35*DAY);
  assert.equal(show([],now+40*DAY).step,'계약');
});
test('마감 뒤 종료와 증빙 누락, 출처 변경에 따른 재검수',t=>{
  const {id,submit,row,store,show,approve,put,dir}=setup(t);
  approve();row.sourceVersion='new';store();assert.equal(show().step,'근거 보완');
  assert.equal(show([],now+40*DAY).step,'마감');
  put(path.join(dir,'확인기록.jsonl'),JSON.stringify({at:day,id,stage:'제출',time:new Date(now).toISOString()})+'\n');
  assert.equal(show([],now+4*DAY).step,'증빙 확인');
  row.sourceVersion='abc';store();show(submit);
  const f=path.join(dir,'수주자료',id);
  put(path.join(f,fs.readdirSync(f).find(x=>x.endsWith('.png'))),'changed');
  assert.equal(show([],now+2*DAY).step,'증빙 확인');
});
test('채용, 무급, 출시 소식과 유료 모집은 알림 상태와 무관하게 분리한다',t=>{
  const {run,repo,put,dir}=setup(t,true);
  const folder=path.join(repo,'.tmp','레이더',day);
  for(const [job,cards] of [['pulse-briefs-grok',[{title:'Video Editor',eligibility:'원격 풀타임',url:'https://example.org/a'},{title:'무급 테스트',url:'https://example.org/b'}]],
    ['shift-b2b-leads-grok',[{title:'launch',url:'https://example.org/c'}]]]){
    put(path.join(folder,'서버_'+job+'-1234.json'),{schema:'synk-collect-radar/v1',job,finder:'muse',answer:{cards}});
  }
  const {rows,summary}=run();
  assert.equal(summary.open,1);
  assert.deepEqual(rows.map(x=>x.kind).sort(),['hold','rolling','signal','staff']);
  put(path.join(dir,day+'.요약.json'),{date:day,owner:'뮤즈',received:4,newItems:0,research:0,held:0,reviews:0,positive:0,stopped:0,sources:0});
  assert.match(morning('2026-12-21',dir),/수시 모집 확인 1건/);
});
