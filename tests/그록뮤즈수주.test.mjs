import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import radar from '../tools/레이더후속처리.js';
import {key} from '../tools/그록마케팅/선별.mjs';
import {collaboration,fit} from '../tools/그록마케팅/협업.mjs';
import {pipeline,appendOutcome} from '../tools/그록마케팅/기회분석.mjs';
import {measure,digest,direction,yesterday,focusFromResults} from '../tools/그록마케팅/전환.mjs';
import {feedback} from '../tools/그록마케팅/성과.mjs';
import {daily,reportUsage} from '../tools/그록마케팅/업무분담.mjs';
import {assess} from '../tools/그록마케팅/제안점검.mjs';
import morning from '../tools/그록마케팅/아침요약.cjs';

const day='2026-12-22',before='2026-12-18',deadline='2026-12-31';
const url=n=>'https://example.org/rfp/'+n;
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-order-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function save(f,value){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(value));}
function card(n,overrides={}){
  const sourceUrl=url(n);
  return {url:sourceUrl,title:'Video production RFP',deadline,eligibility:'Worldwide studios',
    summary:'Project-based production of two product ads',aiClause:'allowed',
    facts:Object.entries({'예산':'USD 1400','형식':'광고','조건':'Deliver two 30 second videos in January','마감':deadline})
      .map(([name,value])=>({name,value,sourceUrl,quote:value})),...overrides};
}
function batch(dir,cards,at=day){
  const job='pulse-briefs-grok';
  save(path.join(dir,'.tmp','레이더',at,'서버_'+job+'-0540.json'),
    {schema:'synk-collect-radar/v1',finder:'grok',job,answer:{cards}});
}
const proof=(c,d=day)=>({day:d,stamp:fit(c,d,true).stamp,original:true,eligible:true,capacity:true,budget:true,
  application:true,currency:'USD',minutes:240,hourly:80,other:120,revenue:1234});
function read(dir,at=day,missing=false){
  const events=feedback(dir,at);
  const flow=pipeline({dir,repo:dir,root:path.join(dir,'web'),day:at,events});
  return {flow,joint:collaboration({dir,day:at,ranked:[],flow,trials:{events},missing})};
}

test('채용은 초안에서 제외하고 납품물이 있는 월 단위 계약과 기업 발주는 구분한다',()=>{
  const denied=['Full-time staff editor','Salary USD 90000 per year','No agencies','직원 채용','Part-time, 20 hours per week'];
  for(const title of denied){
    const c=card(0,{title});
    assert.equal(radar.브리프판정(c,{오늘:day}).까닭,'STAFF_ROLE');
    assert.ok(fit(c,day,true).issues.includes('인력 채용 조건'));
  }
  const staff=card(2,{title:'Contract artist, Mon-Fri 9am-6pm EST'});
  assert.equal(radar.브리프판정(staff,{오늘:day}).까닭,'STAFF_ROLE');
  const project=card(3,{summary:'Vendor needed to produce a film, fixed total fee billed in monthly installments.'});
  assert.equal(fit(project,day,true).recurring,false);
  const c=card(1,{title:'[Hiring] Video editor',summary:'Monthly retainer, deliverables: 5 ads per month'});
  c.facts[0].value='$1500/month';
  assert.ok(radar.브리프유효(c,{오늘:day}));assert.equal(fit(c,day,true).recurring,true);
  assert.deepEqual(fit(c,day,true).issues,[]);
  c.summary='The equipment costs $5000';c.facts[0].value='TBD';
  assert.ok(fit(c,day,true).issues.includes('예산 미확인'));
  c.facts[0].value='USD 180/hour';
  assert.ok(fit(c,day,true).issues.includes('예산 미확인'));
});

test('건별 납품은 Hiring 제목만으로 버리지 않고 같은 주소의 요약 차이와 실제 원문 변경을 구분한다',t=>{
  const dir=temp(t),c=card(7,{title:'[Hiring] AI video editor for one 30-second product ad',summary:'Budget $600, deliver by Jan 10'});
  c.facts[0].value=c.facts[0].quote='$600';
  c.facts[2].value=c.facts[2].quote='One 30s spot';
  for(const role of ['video editor','video producer','video editing specialist','film director']){
    const vacancy={...c,title:'[Hiring] We are looking for a '+role+', $2,500/month remote',summary:'Join our team'};
    assert.equal(radar.브리프판정(vacancy,{오늘:day}).까닭,'STAFF_ROLE');
  }
  assert.ok(radar.브리프유효(c,{오늘:day}));
  const again={...c,summary:'One promotional clip',facts:[...c.facts].reverse()};
  save(path.join(dir,'검토근거.json'),{[key(c.url)]:proof(c)});
  batch(dir,[c,again]);
  assert.equal(read(dir).joint.order.shortlist.length,1);
  for(const change of [{summary:'Full time'},{eligibility:'Residents only'},{deadline:'2027-01-02'}]){
    batch(dir,[c,{...again,...change}]);
    assert.equal(read(dir).joint.order.shortlist.length,0);
  }
});
test('발주처 공용 주소로 별개 의뢰를 묶지 않고 아침에는 선정 보류와 0건을 구별한다',t=>{
  const dir=temp(t),data={해외조사:{}};
  for(const officialUrl of ['https://example.org/','https://example.org/en/tenders?page=1','https://example.org/en/','https://example.org/jobs.php','https://example.org/en-US/careers.html','https://example.org/%E0%A4']){
    const cards=[card(2,{officialUrl}),card(3,{officialUrl})];
    batch(dir,cards);
    save(path.join(dir,'검토근거.json'),Object.fromEntries(cards.map(c=>[key(c.url),proof(c)])));
    assert.equal(read(dir).joint.order.shortlist.length,2);
  }
  batch(dir,[]);
  const message=missing=>{
    const {joint}=read(dir,day,missing);
    save(path.join(dir,day+'.요약.json'),morning.snapshot(day,{data,joint,ranked:[]},true,missing));
    return morning.morning('2026-12-23',dir);
  };
  assert.match(message(false),/수주 우선 검토 0건/);
  assert.match(message(true),/수주 선정 보류/);
  fs.writeFileSync(path.join(dir,'검토근거.json'),'{');
  assert.match(message(false),/수주 선정 보류/);
});

test('선정은 원문과 당일 지문, 자격, 비용 근거를 모두 확인한 경우만 최대 세 건이다',t=>{
  const dir=temp(t),list=[1,2,3,4,5].map(n=>card(n));
  batch(dir,list);
  const {joint:first}=read(dir);
  assert.equal(first.order.shortlist.length,0);
  assert.equal(first.order.need.length,3);
  const book=Object.fromEntries(list.map(c=>[key(c.url),proof(c)]));
  for(const [id,x] of Object.entries(book))assert.equal(first.form[id].stamp,x.stamp);
  const file=path.join(dir,'검토근거.json');save(file,book);
  const result=read(dir).joint.order;
  assert.equal(result.shortlist.length,3);
  assert.equal(read(dir,day,true).joint.order.shortlist.length,0);
  assert.deepEqual(read(dir).joint.order,result);
  const firstId=result.shortlist[0].id;
  for(const patch of [{original:false},{day:before},{stamp:'old'},{eligible:false},{revenue:1},{capacity:null}]){
    save(file,{...book,[firstId]:{...book[firstId],...patch}});
    assert.ok(!read(dir).joint.order.shortlist.some(x=>x.id===firstId));
  }
  save(file,book);
  list[0].facts[0].sourceUrl=url('changed');list[1].facts[1].value='기업';
  list[2].facts[0].quote='';list[3].facts[0].value='USD 10';list[4].deadline=null;
  batch(dir,list);
  assert.equal(read(dir).joint.order.shortlist.length,0);
});

test('겹치는 원문과 기존 제출, 거절은 재접촉하지 않고 같은 단계의 중복 결과를 한 번만 집계한다',t=>{
  const dir=temp(t),list=[card(1,{officialUrl:url(100)}),card(2,{officialUrl:url(100)})];
  batch(dir,list,before);
  save(path.join(dir,'검토근거.json'),Object.fromEntries(list.map(c=>[key(c.url),proof(c,before)])));
  const {flow,joint}=read(dir,before);
  assert.equal(joint.order.shortlist.length,1);
  const id=joint.order.shortlist[0].id;
  for(const stage of ['제출','제출','문의','상담','거절'])appendOutcome(dir,before,id,stage,flow,Date.parse(before+'T12:00:00+09:00'),stage==='거절'?'일정':undefined);
  const x=read(dir,before);
  assert.equal(x.joint.order.shortlist.length,0);
  assert.equal(x.flow.lanes.해외영상.제출,1);assert.equal(x.flow.lanes.해외영상.상담,1);
  assert.equal(x.flow.lanes.해외영상.계약,0);
  const memo=digest({},null,null,null,focusFromResults(x.flow.lanes));
  assert.match(direction(memo),/해외영상에서 상담/);
  const other=card(3,{officialUrl:url(100)});
  batch(dir,[other]);
  save(path.join(dir,'검토근거.json'),{[key(other.url)]:proof(other)});
  assert.equal(read(dir).joint.order.shortlist.length,0);
  assert.deepEqual(x.flow.lost,{일정:1});
});

test('국내와 해외가 같은 기한이면 실제 상담이 연결된 유형을 먼저 본다. 거짓 시각과 다른 식별자는 배제한다',t=>{
  const dir=temp(t),c=card(1),d={url:url(2),signal:'제작 의뢰',deadline,product:'PULSE'};
  const id=key(d.url),vid=key(c.url);
  const ranked=[{id,fit:fit(d,day),row:{상태:'조건 확인',구분:'lead',마감까지:9}}];
  save(path.join(dir,'검토근거.json'),{[id]:{...proof(d),stamp:ranked[0].fit.stamp},[vid]:proof(c)});
  batch(dir,[c]);
  const {flow}=read(dir);
  const leads=new Map([['a',{owner:'그록',date:before,lane:'국내수주'}],['b',{owner:'뮤즈',date:before,lane:'해외영상'}]]);
  flow.sources.set(id,{url:d.url});
  for(const [winner,top] of [['a',id],['b',vid]]){
    flow.lanes=measure(leads,[{id:winner,stage:'상담',at:before},{id:'c',stage:'계약',at:before},{id:'a',stage:'계약',at:before,time:'invalid'}],day).lanes;
    const output=collaboration({day,ranked,flow,trials:{events:[]},dir});
    assert.equal(output.order.shortlist[0].id,top);
  }
});

test('뮤즈 만료 후 PC가 내린 보류 사유를 다음날 그록에 분리해서 넘긴다. 외부 전송과 재시도는 없다',async t=>{
  const dir=temp(t),c=card(1),id=key(c.url);
  batch(dir,[c]);save(path.join(dir,'검토근거.json'),{[id]:proof(c)});
  const {flow,joint}=read(dir);
  let muse=0,grok=0;
  const diagnosis={};
  const data={오늘웹봇수:4,해외조사:{},채널별24시간성과:{},댓글7일:{유형:{체험:2},채널:{},주의:{},사람확인:0,미처리주의:0,반복요청:{체험:2},수집댓글:2,구매질문:2,미처리질문:0},실제전환:flow.conversion,유형별실적:flow.lanes};
  const book=path.join(dir,'구독장부.md');
  fs.writeFileSync(book,'| Muse Code(Meta) Power Usage 구독 | **2026-12-22 만료** 확인 |');
  const ready=()=>!!reportUsage(dir,day,{diagnosis,book,read:()=>{muse++;},now:()=>Date.parse(day+'T12:30:00+09:00')})?.available;
  const args={dir,day,kind:'회사',mode:'예약',diagnosis,ready,load:()=>({ranked:[],data,flow,joint,followup:{}}),
    ask:()=>{muse++;},challenge:x=>{grok++;assert.ok(!JSON.stringify(x).includes(id));return {choice:'점검',analysis:'가상',result:'가상',idea:{실험안:'무단 게시'}};}};
  assert.equal((await daily(args)).까닭,'구독 만료');
  assert.equal((await daily({...args,mode:'자동'})).까닭,'복구 대상 없음');
  assert.equal(muse,0);assert.equal(grok,1);
  const next=yesterday(dir,day);
  assert.equal(next.뮤즈검토,null);assert.equal(next.PC재검토.local,'보류');
  assert.match(direction(next),/표현과 사용 권한/);assert.match(direction(next),/체험/);
  assert.match(morning.morning('2026-12-23',dir),/수주 우선 검토 1건/);
  const msg=fs.readFileSync(path.join(dir,day+'.md'),'utf8');
  assert.match(msg,/오리진 수주 우선순위/);assert.match(msg,new RegExp(id));
  const local=assess({data:{실험대상:{제품:'SOLIO'}}},{idea:{실험안:'PULSE 영상'}},null);
  assert.match(direction(digest({일정:1},{},null,local)),/담당 채널/);
  assert.ok(!digest({},null,null,{hold:'고객 원문',local:'보류'}).PC재검토);
});
