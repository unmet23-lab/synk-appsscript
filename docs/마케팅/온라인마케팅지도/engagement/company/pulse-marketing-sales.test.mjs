// PULSE 「마케팅 성과」의 판매 결과 리포트(sales, 2026-11-29). 설계는 docs/디자인/PULSE결과화면_20261128/설계.md.
// 꼴 검사와 숫자가 서로 맞는지, 한 줄 요약, 저장과 고객 읽기를 본다. 견본은 모두 이 파일에서 지은 합성 자료다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReport,summaryLineOf,createPulseMarketing,MARKETING_KINDS} from './pulse-marketing.mjs';

const clone=value=>structuredClone(value);
const edit=change=>{const copy=sample();change(copy);return copy;};
function sample(){
  return {kind:'sales',version:1,runId:'2026-11',title:'11월 결과',measuredAt:{from:'2026-10-31T15:00:00Z',to:'2026-11-27T14:59:59Z'},notes:[],
    store:{platform:'smartstore',name:'합성상점',path:'데이터분석 › 방문 분석 › 방문 리포트 › 사용자 정의',hours:24},film:{title:'합성 영상',postedAt:'2026-10-20'},
    total:{buyers:37,items:41,amount:1230000},
    channels:[{name:'인스타그램 프로필 링크',buyers:26,items:29,amount:870000},{name:'인스타그램 스토리 링크',buyers:9,items:10,amount:300000},{name:'유튜브 채널 링크',buyers:2,items:2,amount:60000}],
    brandSearch:{before:{from:'2026-09-20',to:'2026-10-19',buyers:12},after:{buyers:29}},checkedAt:'2026-11-28T00:30:00Z'};
}
const rejects=(report,field)=>assert.throws(()=>normalizeReport(report),error=>error.status===400&&error.field===field,field);

test('판매 결과: 종류에 들어 있고, 맞는 리포트는 아는 칸만 남아 그대로 통과한다',()=>{
  assert.ok(MARKETING_KINDS.includes('sales'));
  const out=normalizeReport(sample());
  assert.deepEqual(out,sample());
  assert.equal(summaryLineOf(out),'저희 영상을 보고 들어와서 산 분, 최소 37명');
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
  rejects(edit(r=>{r.channels[2]={name:'유튜브 채널 링크',buyers:0,items:0,amount:60000};}),'channels[2].items');
  rejects(edit(r=>{r.channels[1].items=8;}),'channels[1].items');
  // 산 분이 0인 자리는 그대로 둘 수 있다(링크를 걸었지만 아직 산 분이 없는 자리).
  const zero=edit(r=>{r.channels[2]={name:'유튜브 채널 링크',buyers:0,items:0,amount:0};r.total={buyers:35,items:39,amount:1170000};});
  assert.equal(normalizeReport(zero).channels[2].buyers,0);
});

test('판매 결과: 모르는 칸, 빠진 칸, 다른 판매처, 소수와 음수, 겹친 자리 이름은 400이다',()=>{
  rejects(edit(r=>{r.store.platform='coupang';}),'store.platform');
  rejects(edit(r=>{r.total.roas=3.2;}),'total.roas');
  rejects(edit(r=>{r.store.hours=0;}),'store.hours');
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
  assert.equal(saved.head.summaryLine,'저희 영상을 보고 들어와서 산 분, 최소 37명');
  const heads=service.customerList('ok').reports;
  assert.deepEqual(heads.map(head=>[head.kind,head.runId]),[['sales','2026-11']]);
  // 고객 머리에는 올린 사람과 올린 때가 없다.
  assert.equal('uploadedBy' in heads[0],false);
  assert.deepEqual(service.customerReport('ok',new URLSearchParams('kind=sales&run=2026-11')),sample());
  // 같은 달을 고쳐 올리면 덮는다.
  const fixed=edit(r=>{r.total.buyers=36;});
  assert.equal(service.save({id:'u1'},'p1',{report:fixed}).replaced,true);
  assert.equal(service.customerReport('ok',new URLSearchParams('kind=sales&run=2026-11')).total.buyers,36);
  service.remove({id:'u1'},'p1',{kind:'sales',runId:'2026-11'});
  assert.equal(service.visible('p1'),false);
});
