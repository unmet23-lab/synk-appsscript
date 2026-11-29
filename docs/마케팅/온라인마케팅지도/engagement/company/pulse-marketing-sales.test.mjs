// PULSE 「마케팅 성과」의 판매 결과 리포트(sales, 2026-11-29). 설계는 docs/디자인/PULSE결과화면_20261128/설계.md.
// 꼴 검사와 숫자가 서로 맞는지, 한 줄 요약, 저장과 고객 읽기를 본다. 견본은 모두 이 파일에서 지은 합성 자료다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReport,summaryLineOf,createPulseMarketing,MARKETING_KINDS,PULSE_MARKETING_INDEX,PULSE_SALES_INDEX,salesRunId} from './pulse-marketing.mjs';

const clone=value=>structuredClone(value);
const edit=change=>{const copy=sample();change(copy);return copy;};
function sample(){
  return {kind:'sales',version:1,runId:'2026-11-synthetic-film',title:'11월 결과',measuredAt:{from:'2026-10-31T15:00:00Z',to:'2026-11-27T14:59:59Z'},notes:[],
    store:{platform:'smartstore',name:'합성상점',path:'데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의',hours:24},film:{title:'합성 영상',source:'synthetic-film',postedAt:'2026-10-20'},
    total:{buyers:37,items:41,amount:1230000},
    channels:[{name:'인스타그램 프로필 링크',buyers:26,items:29,amount:870000},{name:'인스타그램 스토리 링크',buyers:9,items:10,amount:300000},{name:'유튜브 채널 링크',buyers:2,items:2,amount:60000}],
    // 잰 기간은 한국 날짜로 11월 1일~27일(27일)이고, 참고 숫자의 앞 기간은 영상을 올린 10월 20일 전의 같은 27일이다.
    brandSearch:{before:{from:'2026-09-23',to:'2026-10-19',buyers:12},after:{buyers:29}},checkedAt:'2026-11-28T00:30:00Z'};
}
const rejects=(report,field)=>assert.throws(()=>normalizeReport(report),error=>error.status===400&&error.field===field,field);

test('판매 결과: 종류에 들어 있고, 맞는 리포트는 아는 칸만 남아 그대로 통과한다',()=>{
  assert.ok(MARKETING_KINDS.includes('sales'));
  const out=normalizeReport(sample());
  assert.deepEqual(out,sample());
  assert.equal(summaryLineOf(out),'저희 영상 링크로 들어와서 산 분, 최소 37명');
  // 참고 숫자는 없어도 된다.
  assert.equal(normalizeReport(edit(r=>{r.brandSearch=null;})).brandSearch,null);
  // 올린 날짜를 모르면 null이다.
  assert.equal(normalizeReport(edit(r=>{r.film.postedAt=null;})).film.postedAt,null);
});

test('판매 결과: 한 분이 두 자리로 들어와 살 수 있어 산 분의 합계는 가장 큰 자리와 자리들의 합 사이다',()=>{
  // 합(37)과 같아도, 가장 큰 자리(26)와 같아도 된다.
  assert.equal(normalizeReport(edit(r=>{r.total.buyers=26;})).total.buyers,26);
  rejects(edit(r=>{r.total.buyers=25;}),'total.buyers');
  rejects(edit(r=>{r.total.buyers=38;}),'total.buyers');
});

test('판매 결과: 결제된 상품 수와 금액은 자리들의 합과 같아야 한다',()=>{
  rejects(edit(r=>{r.total.items=42;}),'total.items');
  rejects(edit(r=>{r.total.amount=1230001;}),'total.amount');
});

test('판매 결과: 산 분이 없는데 상품이나 금액이 있거나, 상품이 산 분보다 적으면 받지 않는다',()=>{
  rejects(edit(r=>{r.channels[2]={name:'유튜브 채널 링크',buyers:0,items:2,amount:60000};}),'channels[2].items');
  // 상품 수는 맞고 금액만 남은 줄은 금액 칸을 가리킨다(고칠 칸을 바로 알게).
  rejects(edit(r=>{r.channels[2]={name:'유튜브 채널 링크',buyers:0,items:0,amount:60000};}),'channels[2].amount');
  rejects(edit(r=>{r.channels[1].items=8;}),'channels[1].items');
  // 산 분이 0인 자리는 그대로 둘 수 있다(링크를 걸었지만 아직 산 분이 없는 자리).
  const zero=edit(r=>{r.channels[2]={name:'유튜브 채널 링크',buyers:0,items:0,amount:0};r.total={buyers:35,items:39,amount:1170000};});
  assert.equal(normalizeReport(zero).channels[2].buyers,0);
});

test('판매 결과: 모르는 칸, 빠진 칸, 다른 판매처, 소수와 음수, 겹친 자리 이름은 400이다',()=>{
  rejects(edit(r=>{r.store.platform='coupang';}),'store.platform');
  rejects(edit(r=>{r.total.roas=3.2;}),'total.roas');
  rejects(edit(r=>{r.store.hours=0;}),'store.hours');
  // 스마트스토어는 24시간으로 센다. 다른 값은 화면이 틀린 기준을 안내하게 된다.
  rejects(edit(r=>{r.store.hours=48;}),'store.hours');
  rejects(edit(r=>{delete r.store.path;}),'store.path');
  rejects(edit(r=>{delete r.checkedAt;}),'checkedAt');
  rejects(edit(r=>{r.total.buyers=36.5;}),'total.buyers');
  rejects(edit(r=>{r.channels[0].amount=-1;}),'channels[0].amount');
  rejects(edit(r=>{r.channels[1].name=r.channels[0].name;}),'channels[1]');
  rejects(edit(r=>{r.channels=[];}),'channels');
  rejects(edit(r=>{r.film.postedAt='2026-02-30';}),'film.postedAt');
  rejects(edit(r=>{r.brandSearch.before.from='2026-10-20';}),'brandSearch.before');
  rejects(edit(r=>{r.brandSearch.after.share=0.4;}),'brandSearch.after.share');
});

test('판매 결과: 참고 숫자의 앞 기간은 영상 전이고 이번 기간과 같은 날수다',()=>{
  // 영상을 올린 날이나 그 뒤로 끝나면 영상 전 숫자가 아니다.
  rejects(edit(r=>{r.brandSearch.before={from:'2026-09-24',to:'2026-10-20',buyers:12};}),'brandSearch.before.to');
  // 올린 날을 모르면 잰 기간의 첫날(한국 날짜 11월 1일) 전이어야 한다.
  rejects(edit(r=>{r.film.postedAt=null;r.brandSearch.before={from:'2026-10-06',to:'2026-11-01',buyers:12};}),'brandSearch.before.to');
  assert.equal(normalizeReport(edit(r=>{r.film.postedAt=null;r.brandSearch.before={from:'2026-10-05',to:'2026-10-31',buyers:12};})).brandSearch.before.to,'2026-10-31');
  // 날수가 다르면(30일 대 27일) 받지 않는다.
  rejects(edit(r=>{r.brandSearch.before.from='2026-09-20';}),'brandSearch.before');
});

test('판매 결과: 확인한 때는 잰 기간이 끝난 뒤여야 한다',()=>{
  rejects(edit(r=>{r.checkedAt='2026-11-27T14:59:58Z';}),'checkedAt');
  assert.equal(normalizeReport(edit(r=>{r.checkedAt='2026-11-27T14:59:59Z';})).checkedAt,'2026-11-27T14:59:59Z');
});

test('판매 결과: 직원이 올리면 고객이 자기 프로젝트의 목록과 리포트로 읽는다',()=>{
  const docs=new Map(),key=(kind,id)=>kind+'\u0000'+id;
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn()};
  const row={id:'p1',title:'합성 프로젝트',customerName:'합성상점'};
  const clientProjects={project:()=>row,session:token=>{if(token!=='ok')throw Object.assign(new Error('없음'),{status:404});return {row};}};
  const service=createPulseMarketing({store,clientProjects,features:{read:()=>({marketing:true})},clock:()=>'2026-11-28T01:00:00.000Z'});
  const saved=service.save({id:'u1'},'p1',{report:sample()});
  assert.equal(saved.replaced,false);assert.equal(saved.visible,true);
  assert.equal(saved.head.summaryLine,'저희 영상 링크로 들어와서 산 분, 최소 37명');
  const heads=service.customerList('ok').reports;
  assert.deepEqual(heads.map(head=>[head.kind,head.runId]),[['sales','2026-11-synthetic-film']]);
  // 고객 머리에는 올린 사람과 올린 때가 없다.
  assert.equal('uploadedBy' in heads[0],false);
  assert.deepEqual(service.customerReport('ok',new URLSearchParams('kind=sales&run=2026-11-synthetic-film')),sample());
  // 같은 영상의 같은 달을 고쳐 올리면 덮는다.
  const fixed=edit(r=>{r.total.buyers=36;});
  assert.equal(service.save({id:'u1'},'p1',{report:fixed}).replaced,true);
  assert.equal(service.customerReport('ok',new URLSearchParams('kind=sales&run=2026-11-synthetic-film')).total.buyers,36);
  // 같은 달의 다른 영상은 따로 남는다.
  const other=edit(r=>{r.film={title:'둘째 영상',source:'second-film',postedAt:'2026-10-25'};r.runId='2026-11-second-film';r.brandSearch=null;});
  assert.equal(service.save({id:'u1'},'p1',{report:other}).replaced,false);
  assert.deepEqual(service.customerList('ok').reports.map(head=>head.runId).sort(),['2026-11-second-film','2026-11-synthetic-film']);
  // 판매 결과의 머리는 따로 둔 색인에만 있다. 이 종류를 모르는 옛 판이 읽는 색인에는 들지 않는다.
  assert.equal(store.get(PULSE_MARKETING_INDEX,'p1'),null);
  assert.equal(store.get(PULSE_SALES_INDEX,'p1').heads.length,2);
  service.remove({id:'u1'},'p1',{kind:'sales',runId:'2026-11-second-film'});
  service.remove({id:'u1'},'p1',{kind:'sales',runId:'2026-11-synthetic-film'});
  assert.equal(service.visible('p1'),false);
  assert.equal(store.get(PULSE_SALES_INDEX,'p1'),null);
});

test('판매 결과: 다른 리포트와 함께 있어도 옛 판의 색인에는 옛 종류만 남고, 한 색인이 깨져도 다른 색인은 보인다',()=>{
  const docs=new Map(),key=(kind,id)=>kind+'\u0000'+id;
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn()};
  const row={id:'p1',title:'합성 프로젝트',customerName:'합성상점'};
  const clientProjects={project:()=>row,session:()=>({row})};
  const service=createPulseMarketing({store,clientProjects,features:{read:()=>({marketing:true})},clock:()=>'2026-11-28T01:00:00.000Z'});
  const memo={kind:'memo',version:1,runId:'2026-11',title:'11월 한 장',measuredAt:{from:'2026-10-31T15:00:00Z',to:'2026-11-27T14:59:59Z'},notes:[],headline:'결론',body:['문단'],nextActions:[]};
  service.save({id:'u1'},'p1',{report:memo});service.save({id:'u1'},'p1',{report:sample()});
  assert.deepEqual(store.get(PULSE_MARKETING_INDEX,'p1').heads.map(head=>head.kind),['memo']);
  assert.deepEqual(service.customerList('t').reports.map(head=>head.kind).sort(),['memo','sales']);
  // 판매 결과 색인이 깨져도 이번 달 한 장은 보이고, 판매 결과 쓰기만 409로 막힌다.
  store.put(PULSE_SALES_INDEX,'p1',{projectId:'p1',heads:[{kind:'memo'}]});
  assert.deepEqual(service.customerList('t').reports.map(head=>head.kind),['memo']);
  assert.equal(service.staffList({id:'u1'},'p1').broken,true);
  assert.throws(()=>service.save({id:'u1'},'p1',{report:sample()}),error=>error.status===409);
  assert.equal(service.save({id:'u1'},'p1',{report:{...memo,headline:'고친 결론'}}).replaced,true);
  // 판매 결과 색인을 지운 뒤에는 깨진 것이 없다.
  store.remove(PULSE_SALES_INDEX,'p1');
  assert.equal(service.staffList({id:'u1'},'p1').broken,false);
  // 옛 색인에 판매 결과 머리가 섞여 있으면 그 색인을 깨진 것으로 본다(옛 판이 읽지 못할 꼴로 두지 않는다).
  store.put(PULSE_MARKETING_INDEX,'p1',{projectId:'p1',heads:[{...store.get(PULSE_MARKETING_INDEX,'p1').heads[0],kind:'sales',runId:'2026-11-synthetic-film'}]});
  assert.equal(service.staffList({id:'u1'},'p1').broken,true);
});

test('판매 결과: 상한은 두 색인을 합쳐 세고, 다른 색인이 깨져 있어도 그 안의 머리 수를 센다',()=>{
  const docs=new Map(),key=(kind,id)=>kind+'\u0000'+id;
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn()};
  const row={id:'p1',title:'합성 프로젝트',customerName:'합성상점'};
  const service=createPulseMarketing({store,clientProjects:{project:()=>row,session:()=>({row})},features:{read:()=>({marketing:true})},clock:()=>'2026-11-28T01:00:00.000Z'});
  // 판매 결과 머리 119개(하나는 깨짐)와 이번 달 한 장 하나가 있으면 상한 120에 닿아 새 회차를 받지 않는다.
  const head={kind:'sales',runId:'2026-11-a',title:'t',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-02T00:00:00Z'},summaryLine:'s',uploadedAt:'2026-11-28T00:00:00Z',uploadedBy:'u1'};
  store.put(PULSE_SALES_INDEX,'p1',{projectId:'p1',heads:[...Array.from({length:118},(_,i)=>({...head,runId:`2026-11-f${i}`})),{kind:'sales'}]});
  const memo={kind:'memo',version:1,runId:'2026-11',title:'11월 한 장',measuredAt:{from:'2026-10-31T15:00:00Z',to:'2026-11-27T14:59:59Z'},notes:[],headline:'결론',body:['문단'],nextActions:[]};
  service.save({id:'u1'},'p1',{report:memo});
  assert.throws(()=>service.save({id:'u1'},'p1',{report:{...memo,runId:'2026-12'}}),error=>error.status===409);
  // 같은 회차를 고쳐 올리는 것은 상한에 세지 않는다.
  assert.equal(service.save({id:'u1'},'p1',{report:{...memo,headline:'고친 결론'}}).replaced,true);
});

test('판매 결과: 회차 이름은 잰 기간이 끝난 달(한국 날짜)과 영상 꼬리표로 정해진다',()=>{
  assert.equal(salesRunId(sample()),'2026-11-synthetic-film');
  rejects(edit(r=>{r.runId='2026-11';}),'runId');
  rejects(edit(r=>{r.runId='2026-11-a';}),'runId');
  // 끝 시각이 UTC로 11월 30일 15시면 한국 날짜로 12월이다.
  assert.equal(salesRunId(edit(r=>{r.measuredAt.to='2026-11-30T15:00:00Z';})),'2026-12-synthetic-film');
  rejects(edit(r=>{r.film.source='Bad_Source';}),'film.source');
  rejects(edit(r=>{delete r.film.source;}),'film.source');
});
