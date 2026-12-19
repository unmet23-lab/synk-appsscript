import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {salesDesk,addOffers} from '../tools/그록마케팅/수주인계.mjs';
import {salesPage} from '../tools/그록마케팅/제안시연.mjs';
import {followSales,searchFocus,remember,margins} from '../tools/그록마케팅/영업후속.mjs';
import {validateLead} from '../tools/그록마케팅/발주탐색.mjs';
import {key} from '../tools/그록마케팅/선별.mjs';
import {collaboration} from '../tools/그록마케팅/협업.mjs';
import {daily,reportUsage,recordOutcome} from '../tools/그록마케팅/업무분담.mjs';
import {feedback} from '../tools/그록마케팅/성과.mjs';
import {proposal} from '../tools/그록마케팅/역할호출.mjs';
const day='2026-12-22',next='2026-12-23',now=Date.parse(day+'T14:00:00+09:00');
const url='https://example.org/brief/new-product',id=key(url),index={entries:[],missing:[]};
const signal={url,date:day,deadline:'',evidence:'해외 진출과 수출을 위해 첫 전시장을 열었습니다',reason:'현지 시연이 필요할 수 있음',edge:'자막의 언어별 교체 비교',question:'국가별 사용 언어는 어떤가요?'};
const terms={accept:true,deadline:'2026-12-30',original:'주관 기관 공식 발주 게시판',eligible:'한국 소재 법인 신청 가능',
  budget:'총 제작 예산 700000원',delivery:'세로 영상 한 편을 제작',permission:'생성형 AI 영상 제작 허용',application:'2026-12-30까지 지정 양식으로 접수'};
const paid={...signal,evidence:'신제품 동영상 제작 용역 제안요청 공고',deadline:terms.deadline};
const save=(f,s)=>fs.writeFileSync(f,s);
const read=async u=>({끝주소:u,됨:true,형식:'text/html',글:[signal.evidence,paid.evidence,'접수 마감 '+terms.deadline,...Object.values(terms)].join(' ')});
function init(t,x=paid){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-sales-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,'web');fs.mkdirSync(root);
  const o={dir,root,day,now,repo:dir,index,ranked:[],trials:{events:[]},save,read,find:async(_day,_focus,lane)=>lane.name===(x.deadline?'중소기업':'관찰')?[x,x]:[],check:async()=>terms};
  return {...o,run:opts=>salesDesk({...o,...opts})};
}
test('원문에서 신호를 확인하고 의뢰나 유료 성과로 올리지 않는다',async t=>{
  const a=init(t,signal);
  const {desk,joint,flow}=await a.run({check:()=>assert.fail()});
  assert.equal(desk.excluded['기존 원문 중복'],1);
  const later=await a.run({day:next,find:async()=>[]});
  assert.match(later.desk.brief.조사방향,/다른 업종/);
  assert.equal(desk.pick.signal,'해외 진출');assert.equal(desk.brief.원문일치,1);
  assert.equal(joint.order.shortlist.length,0);assert.equal(flow.sources.size,0);
  const bad=await validateLead({...signal,evidence:'채용으로 시작하는 신규 매장 오픈 행사 발표'},day,index,read);
  assert.equal(bad,null);
  assert.equal(await validateLead(signal,day,index,async()=>({...await read(url),끝주소:url+'/other'})),null);
  assert.equal(await validateLead(signal,day,index,async()=>({...await read(url),글:'채용 공고 '+signal.evidence})),null);
  assert.equal(await validateLead({...signal,date:next},day,index,read),null);
  assert.equal(await validateLead(signal,day,{entries:[],missing:['장부']},read),null);
  const html=salesPage({...desk.pick,signal:'</h1><script>bad'},[{seconds:15,값:1,일:10,컷:5,수정:2}],null,'');
  assert.ok(!html.includes('<script>bad'));
});
test('한 곳의 발주 원문 대조를 한 번만 하고 원가와 납품 가능 근거가 있어야 승격한다',async t=>{
  const a=init(t);
  const {desk,joint,flow}=await a.run();
  assert.equal(desk.pick.status,'근거 보완');assert.equal(joint.order.need.length,1);
  assert.equal(Object.keys(desk.quotes).length,6);
  assert.ok(desk.pick.notes.includes('참가 자격 미확인'));
  const termsFile=path.join(a.dir,'검토근거.json');
  const proof={day,stamp:joint.form[id].stamp,original:true,permission:true,remote:true,credentials:true,eligible:true,application:true,budget:true,capacity:true,currency:'KRW',minutes:150,hourly:30000,other:20000,revenue:290000};
  const update=extra=>save(termsFile,JSON.stringify({[id]:{...proof,...extra}}));
  update({});
  const check=()=>collaboration({dir:a.dir,day,flow,ranked:addOffers(a.dir,day,[]),trials:{events:[]}}).order.shortlist.length;
  update({eligible:null});assert.equal(check(),0);update({});assert.equal(check(),1);
  const again=await a.run({check:()=>assert.fail(),find:()=>assert.fail()});
  assert.equal(again.desk.pick.model.contribution,195000);
  for(const v of [url,id,proof.stamp,'290000','195000'])assert.ok(!JSON.stringify(again.desk.brief).includes(v));
  for(const x of [{eligible:false},{original:null},{permission:null},{remote:false},{credentials:false},{stamp:'변경'},{day:next},{revenue:1000}]){update(x);assert.equal(check(),0);}
  update({});
  const held=await a.run({missing:true});
  assert.equal(held.desk.pick,null);
  recordOutcome(a,id,'견적',now);
  const events=feedback(a.dir,day);
  assert.equal(events[0].stage,'견적');
  const seen=await a.run({trials:{events}});
  assert.equal(seen.desk.pick,null);assert.equal(seen.desk.follow.counts.견적,1);
});
test('인용 누락, 근거 오류, 접속 장애와 보완 검색 실패가 다른 영업 업무를 중단시키지 않는다',async t=>{
  const a=init(t);
  const x=await a.run({check:async()=>({...terms,budget:'원문에 없는 99999원'})});
  assert.ok(x.desk.pick.notes.includes('예산 근거 미확인'));
  const b=init(t);
  const y=await b.run({find:()=>{throw Error('일시 장애');}});
  assert.equal(y.desk.pick,null);assert.equal(y.desk.errors.length,1);
  assert.equal((await b.run({readOnly:true,find:()=>assert.fail()})).desk.brief.조사수신,null);
});
test('제출 뒤 48시간부터 미회신을 대조한다. 중복 출처와 미래 이벤트는 제외하고 계약과 거절 후 재접촉을 막는다',()=>{
  const alias=key(url+'/apply');
  const flow={sources:new Map([[id,{id,lane:'국내수주',date:'2026-12-16'}]]),references:new Map([[alias,id]]),video:[{issues:['인력 채용 조건']}]};
  const events=[];
  const add=(stage,at,extra={})=>events.push({stage,at,id,...extra});
  const run=()=>followSales(flow,events,day,now);
  add('제출','2026-12-20',{time:'2026-12-20T05:00:01.000Z'});
  assert.equal(run().rows[0].due,false);
  events[0].time='2026-12-20T05:00:00.000Z';
  assert.equal(run().rows[0].due,true);
  add('견적','2026-12-21');add('견적','2026-12-21',{id:alias});add('가격부담',day);
  assert.equal(run().metrics.국내수주.견적,1);assert.equal(run().counts.가격부담,1);
  assert.match(searchFocus(flow,run()),/예산/);assert.match(searchFocus(flow,run()),/채용/);
  add('거절',day,{reason:'가격'});add('회신',day);add('계약',next);
  assert.equal(run().counts.거절,1);
  add('계약',day);add('관심',day);
  assert.equal(run().counts.계약,1);
});
test('22일 회사 보고는 그록 전략과 PC 시연을 남기고 뮤즈에 조회하거나 중복 요청하지 않는다',async t=>{
  const a=init(t,signal),{desk,flow,joint}=await a.run();
  const book=path.join(a.dir,'구독.md');save(book,'| Muse Code(Meta) Power Usage 구독 | **2026-12-22 만료** 확인 |');
  const data={오늘웹봇수:4,수주전략:desk.brief,계정별성과:[],후보:[],해외조사:{},채널별24시간성과:{}};
  let calls=0,muse=0;
  const diagnosis={};
  const args={day,dir:a.dir,kind:'회사',mode:'예약',diagnosis,
    ready:()=>!!reportUsage(a.dir,day,{book,diagnosis,now:()=>now,read:()=>{muse++;}})?.available,ask:()=>{muse++;},
    load:()=>({desk,flow,joint,ranked:[],data,followup:{}}),
    challenge:d=>{calls++;return proposal({계산:'후보 중복',도구:'견적 준비표',고객:'관심',판단:'확인',경쟁사:'추정',투자자:'비용',실패대책:'점검',
      구매이유:'현지 도입',차별점:'언어별 자막 시험',첫질문:'첫 시장은 어디인가요?',후속전략:'회신 대조'},d);}};
  await daily(args);await daily(args);await daily({...args,mode:'자동'});
  assert.equal(muse,0);assert.equal(calls,1);
  assert.match(fs.readFileSync(path.join(a.dir,day+'.수주전략.md'),'utf8'),/언어별 자막 시험/);
  assert.match(fs.readFileSync(path.join(a.dir,day+'.md'),'utf8'),/수주 전략/);
  assert.ok(fs.existsSync(path.join(a.dir,day+'.제안시연.html')));
});

test('30일보다 오래 걸린 건의 견적과 계약을 연결하고 금액은 PC에만 남긴다',t=>{
  const a=init(t),at='2026-10-08',m={sources:new Map([[id,{id,date:at,lane:'국내수주'}]]),references:new Map()};
  const events=[{id,at:'2026-10-10',stage:'견적'},{id,at:'2026-12-20',stage:'계약'}];
  remember(a.dir,m,[],at,save,{id,status:'제안 준비 검토',model:{contribution:187654,currency:'KRW'}});
  const empty={sources:new Map(),references:new Map()};
  const book=remember(a.dir,empty,events,day);
  const follow=margins(followSales(empty,events,day,now),book);
  assert.equal(follow.metrics.국내수주.견적후계약률,100);
  assert.equal(follow.metrics.국내수주.이익근거,1);
  assert.ok(!JSON.stringify(follow.metrics).includes('187654'));
  assert.match(searchFocus(empty,follow),/국내수주/);
});

test('GPT는 마감 답을 보지 않는다. 다른 날짜 인용을 채택하지 않고 메뉴와 날짜 시각을 구분한다',async t=>{
  const a=init(t);
  const application='2026-12-29 18:00까지 지정 양식으로 접수';
  let content,expected;
  const text=paid.evidence+' 총 제작 예산 700000원 접수 마감 '+paid.deadline+' 지정 양식 제출 '+application;
  const {desk}=await a.run({read:async u=>({...await read(u),글:'<nav>채용공고</nav>'+text}),
    check:input=>{content=input.body;expected=input.deadline;return {...terms,application};}});
  assert.equal(expected,undefined);assert.equal(content,text);
  assert.equal(desk.quotes.application,undefined);
  assert.ok(desk.pick.notes.includes('접수 방법과 마감 미확인'));
});
test('진행 중인 영업 파일에 오류가 있어도 독립적인 웹봇 결과는 기록한다',t=>{
  const a=init(t);
  const date='2026-12-15';
  fs.mkdirSync(path.join(a.root,date));
  save(path.join(a.root,date,'결과.json'),JSON.stringify({cards:[{id}]}));
  save(path.join(a.dir,'진행영업.json'),'{');
  recordOutcome(a,id,'회신',Date.parse(date+'T14:00:00+09:00'));
  assert.equal(feedback(a.root,day)[0].stage,'회신');
});
test('48시간 기준을 넘어도 그록 인계 내용은 동일하고 PC만 후속 시기를 표시한다',async t=>{
  const a=init(t);
  const date='2026-12-20';
  fs.mkdirSync(path.join(a.root,date));
  save(path.join(a.root,date,'결과.json'),JSON.stringify({day:date,run:'daily',cards:[{id,url,status:'근거 일치',desk:'lead'}]}));
  const trials={events:[{id,at:date,stage:'견적',time:date+'T05:00:00.000Z'}]};
  const x=await a.run({trials,now:now-1}),y=await a.run({trials});
  assert.deepEqual(x.desk.brief,y.desk.brief);
  assert.equal(x.desk.follow.rows[0].due,false);assert.equal(y.desk.follow.rows[0].due,true);
});