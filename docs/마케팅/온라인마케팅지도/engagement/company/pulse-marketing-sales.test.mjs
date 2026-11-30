// PULSE 「마케팅 성과」의 판매 결과 리포트(sales, 2026-11-29). 설계는 docs/디자인/PULSE결과화면_20261128/설계.md.
// 꼴 검사와 숫자가 서로 맞는지, 한 줄 요약, 저장과 고객 읽기를 본다. 견본은 모두 이 파일에서 지은 합성 자료다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReport,summaryLineOf,createPulseMarketing,MARKETING_KINDS,PULSE_MARKETING_INDEX,PULSE_SALES_INDEX,PULSE_SALES_LINKS,normalizeSalesLinks,salesRunId} from './pulse-marketing.mjs';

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

test('판매 결과: 영상은 잰 기간이 끝나기 전에 올라가 있어야 한다(참고 숫자가 없어도)',()=>{
  // 잰 기간의 끝날은 한국 날짜 11월 27일이다. 그날 올린 영상까지 받는다(카본 끝 판 11-30).
  rejects(edit(r=>{r.film.postedAt='2026-12-20';r.brandSearch=null;}),'film.postedAt');
  rejects(edit(r=>{r.film.postedAt='2026-11-28';}),'film.postedAt');
  assert.equal(normalizeReport(edit(r=>{r.film.postedAt='2026-11-27';r.brandSearch=null;})).film.postedAt,'2026-11-27');
});

test('판매 결과: 직원이 올리면 고객이 자기 프로젝트의 목록과 리포트로 읽는다',()=>{
  const docs=new Map(),key=(kind,id)=>kind+'\u0000'+id;
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn(),all:kind=>[...docs].filter(([k])=>k.startsWith(kind+'\u0000')).map(([,body])=>clone(body))};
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
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn(),all:kind=>[...docs].filter(([k])=>k.startsWith(kind+'\u0000')).map(([,body])=>clone(body))};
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
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn(),all:kind=>[...docs].filter(([k])=>k.startsWith(kind+'\u0000')).map(([,body])=>clone(body))};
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

// ── 담당자 「결과」 칸(11-30): 머리의 영상 이름 · 전용 주소 묶음 · 직원 목록의 판매 결과 본문 ──
function staffService(){
  const docs=new Map(),key=(kind,id)=>kind+'\u0000'+id;
  const store={get:(kind,id)=>docs.has(key(kind,id))?clone(docs.get(key(kind,id))):null,put:(kind,id,body)=>{docs.set(key(kind,id),clone(body));},remove:(kind,id)=>{docs.delete(key(kind,id));},transaction:fn=>fn(),all:kind=>[...docs].filter(([k])=>k.startsWith(kind+'\u0000')).map(([,body])=>clone(body))};
  const row={id:'p1',title:'합성 프로젝트',customerName:'합성상점'};
  const clientProjects={project:()=>row,session:token=>{if(token!=='ok')throw Object.assign(new Error('없음'),{status:404});return {row};}};
  return {store,service:createPulseMarketing({store,clientProjects,features:{read:()=>({marketing:true})},clock:()=>'2026-11-30T01:00:00.000Z'})};
}
const links=()=>({store:{name:'합성상점',url:'https://shop.example.test/synthetic'},films:[{title:'합성 영상',source:'synthetic-film',postedAt:'2026-10-20',places:[{name:'프로필 링크',medium:'profile'},{name:'스토리 링크',medium:'story'}]}]});
const october=()=>edit(r=>{r.runId='2026-10-synthetic-film';r.title='10월 결과';r.measuredAt={from:'2026-10-19T15:00:00Z',to:'2026-10-30T14:59:59Z'};r.checkedAt='2026-10-31T00:30:00Z';r.brandSearch=null;});
const second=()=>edit(r=>{r.film={title:'둘째 영상',source:'second-film',postedAt:'2026-10-25'};r.runId='2026-11-second-film';r.brandSearch=null;});

test('판매 결과 머리: 영상 이름을 실어 같은 달의 두 영상을 가르고, 영상 이름이 없는 옛 머리도 그대로 읽는다',()=>{
  const {store,service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  service.save({id:'u1'},'p1',{report:second()});
  const heads=service.customerList('ok').reports;
  assert.deepEqual(heads.map(head=>head.film).sort(),['둘째 영상','합성 영상']);
  assert.equal(service.staffList({id:'u1'},'p1').reports.every(head=>typeof head.film==='string'),true);
  // 11-30 전에 올린 머리(영상 이름 없음)도 깨진 색인으로 보지 않는다. 영상 이름이 글자가 아니면 깨진 색인이다.
  const doc=store.get(PULSE_SALES_INDEX,'p1');
  store.put(PULSE_SALES_INDEX,'p1',{...doc,heads:doc.heads.map(({film,...head})=>head)});
  assert.equal(service.customerList('ok').reports.length,2);
  assert.equal('film' in service.customerList('ok').reports[0],false);
  store.put(PULSE_SALES_INDEX,'p1',{...doc,heads:doc.heads.map(head=>({...head,film:7}))});
  assert.equal(service.staffList({id:'u1'},'p1').broken,true);
});

test('전용 주소 묶음: 직원이 저장하면 직원 목록에 실리고, 고객 목록에는 없으며, 통째로 덮는다',()=>{
  const {store,service}=staffService();
  assert.equal(service.staffList({id:'u1'},'p1').links,null);
  const saved=service.saveLinks({id:'u1'},'p1',{base:null,...links()});
  assert.equal(saved.links.store.url,'https://shop.example.test/synthetic');
  assert.equal(saved.links.updatedBy,'u1');
  const listed=service.staffList({id:'u1'},'p1');
  assert.deepEqual(listed.links.films,links().films);
  assert.equal(listed.linksBroken,false);
  service.save({id:'u1'},'p1',{report:sample()});
  assert.equal('links' in service.customerList('ok'),false);
  // 다시 저장하면 덮는다(영상을 지운 묶음도 받는다).
  assert.equal(listed.linksRevision,1);assert.equal(listed.links.revision,1);
  service.saveLinks({id:'u1'},'p1',{base:listed.linksRevision,...links(),films:[]});
  assert.deepEqual(service.staffList({id:'u1'},'p1').links.films,[]);
  // 저장된 문서가 깨져 있으면 null로 읽고 알린다.
  store.put(PULSE_SALES_LINKS,'p1',{projectId:'p1',store:{name:'x'},films:[]});
  assert.deepEqual([service.staffList({id:'u1'},'p1').links,service.staffList({id:'u1'},'p1').linksBroken],[null,true]);
});

test('전용 주소 묶음: 가게 주소는 https만, 꼬리표가 이미 붙었거나 겹친 꼬리표 · 자리는 받지 않는다',()=>{
  const no=(change,field)=>{const input=links();change(input);assert.throws(()=>normalizeSalesLinks(input),error=>error.status===400&&error.field===field&&error.message.startsWith('전용 주소의'),field);};
  no(x=>{x.store.url='http://shop.example.test/a';},'store.url');
  no(x=>{x.store.url='https://shop.example.test/a?nt_source=old';},'store.url');
  no(x=>{x.store.url='https://user:pw@shop.example.test/a';},'store.url');
  no(x=>{x.store.url='https://shop.example.test/a#top';},'store.url');
  no(x=>{x.store.url='이건 주소가 아님';},'store.url');
  no(x=>{x.films.push(clone(x.films[0]));},'films[1]');
  no(x=>{x.films[0].places[1].medium='profile';},'films[0].places[1]');
  no(x=>{x.films[0].places[1].name='프로필 링크';},'films[0].places[1]');
  no(x=>{x.films[0].source='Bad Tag';},'films[0].source');
  no(x=>{x.films[0].places=[];},'films[0].places');
  no(x=>{x.films[0].extra=1;},'films[0].extra');
  no(x=>{x.films[0].postedAt='2026-02-30';},'films[0].postedAt');
  assert.throws(()=>normalizeSalesLinks(null),error=>error.status===400&&error.message==='전용 주소를 확인해 주세요.');
  // 다른 질의가 붙은 가게 주소는 받는다(상품 주소). 올린 날을 모르면 null이다.
  const ok=links();ok.store.url='https://shop.example.test/a?item=3';ok.films[0].postedAt=null;
  assert.equal(normalizeSalesLinks(ok).store.url,'https://shop.example.test/a?item=3');
});

test('직원 목록: 판매 결과는 본문까지 주고, 본문 문서가 없는 회차는 뺀다',()=>{
  const {store,service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  service.save({id:'u1'},'p1',{report:second()});
  const listed=service.staffList({id:'u1'},'p1');
  assert.deepEqual(listed.sales.map(item=>item.runId).sort(),['2026-11-second-film','2026-11-synthetic-film']);
  assert.deepEqual(listed.sales.find(item=>item.runId==='2026-11-synthetic-film').report,sample());
  store.remove('pulseMarketingReports','p1:sales:2026-11-second-film');
  assert.deepEqual(service.staffList({id:'u1'},'p1').sales.map(item=>item.runId),['2026-11-synthetic-film']);
});

test('전용 주소 묶음: 그사이 다른 창이 저장했으면 409로 막고(같은 시각이어도 판 번호로 가른다), 깨진 문서도 그 판으로 고쳐 저장한다(GPT 검수 11-30)',()=>{
  const {store,service}=staffService();
  service.saveLinks({id:'u1'},'p1',{base:null,...links()});
  const at=service.staffList({id:'u1'},'p1').linksRevision;
  // 두 창이 같은 판(at)에서 시작해 차례로 저장하면 둘째는 409다. 첫 저장이 남는다.
  const first=links();first.films[0].places.push({name:'채널 링크',medium:'channel'});
  service.saveLinks({id:'u2'},'p1',{base:at,...first});
  assert.throws(()=>service.saveLinks({id:'u3'},'p1',{base:at,...links()}),error=>error.status===409&&error.code==='SYNK_PULSE_LINKS_STALE'&&/그사이 다른 창에서/.test(error.message));
  assert.equal(service.staffList({id:'u1'},'p1').links.films[0].places.length,3);
  // 처음 저장(문서 없음)에 판을 주거나, 판 칸이 없으면 받지 않는다.
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',links()),error=>error.status===400);
  store.remove(PULSE_SALES_LINKS,'p1');
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:1,...links()}),error=>error.status===409);
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:'1',...links()}),error=>error.status===400);
  // 깨진 문서는 links null로 읽히지만 linksAt으로 대조해 다시 저장할 수 있다.
  store.put(PULSE_SALES_LINKS,'p1',{projectId:'p1',store:{name:'x'},films:[],updatedAt:'2026-11-29T00:00:00.000Z'});
  const broken=service.staffList({id:'u1'},'p1');
  assert.deepEqual([broken.links,broken.linksBroken,broken.linksRevision],[null,true,0]);
  const fixed=service.saveLinks({id:'u1'},'p1',{base:broken.linksRevision,...links()}).links;
  assert.deepEqual([fixed.films.length,fixed.revision],[1,1]);
});

test('전용 주소 묶음: 판매 결과가 올라간 영상 이름표를 다른 영상 이름으로 쓰면 409다(같은 달 결과를 덮지 않게, GPT 검수 11-30)',()=>{
  const {service}=staffService();
  service.saveLinks({id:'u1'},'p1',{base:null,...links()});
  service.save({id:'u1'},'p1',{report:sample()});
  const at=()=>service.staffList({id:'u1'},'p1').linksRevision;
  // 영상을 빼고 같은 이름표로 다른 영상을 넣는다.
  const reused=links();reused.films[0].title='다른 영상';
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:at(),...reused}),error=>error.status===409&&!error.code&&/「synthetic-film」 이름표는 「합성 영상」\(2026-10-20 올림\) 영상의 결과에 이미 쓰였어요/.test(error.message));
  // 이름이 같아도 올린 날이 다르면 다른 영상이다(GPT 검수 11-30 -b GA5).
  const redated=links();redated.films[0].postedAt='2026-11-02';
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:at(),...redated}),error=>error.status===409&&/「합성 영상」\(2026-10-20 올림\) 영상의 결과에 이미 쓰였어요/.test(error.message));
  const undated=links();undated.films[0].postedAt=null;
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:at(),...undated}),error=>error.status===409);
  // 같은 영상(같은 이름 · 같은 올린 날)이면 자리를 바꿔도 된다. 결과가 없는 새 이름표도 된다.
  const same=links();same.films[0].places.pop();same.films.push({title:'새 영상',source:'new-film',postedAt:null,places:[{name:'프로필 링크',medium:'profile'}]});
  assert.equal(service.saveLinks({id:'u1'},'p1',{base:at(),...same}).links.films.length,2);
});

test('전용 주소 묶음: 이름표 재사용 검사는 회차가 머리와 어긋난 결과 본문을 세지 않는다(직원 목록과 같은 검사, GPT 검수 11-30 -b)',()=>{
  const {store,service}=staffService();
  service.saveLinks({id:'u1'},'p1',{base:null,...links()});
  service.save({id:'u1'},'p1',{report:second()});
  // 둘째 영상 결과의 본문만 첫 영상 리포트로 바뀐 깨진 상태: 직원 목록은 이 회차를 빼고, 이름표 검사도 세지 않는다.
  const key='p1:sales:2026-11-second-film',doc=store.get('pulseMarketingReports',key);
  store.put('pulseMarketingReports',key,{...doc,report:sample()});
  assert.deepEqual(service.staffList({id:'u1'},'p1').sales,[]);
  const fresh=links();fresh.films[0].title='새로 단 영상';
  assert.equal(service.saveLinks({id:'u1'},'p1',{base:service.staffList({id:'u1'},'p1').linksRevision,...fresh}).links.films[0].title,'새로 단 영상');
});

test('전용 주소 묶음: 가게 주소의 길이는 저장되는 꼴로 재고, 빈 조각(#)도 막는다(GPT 검수 11-30)',()=>{
  const input=links();input.store.url='https://shop.example.test/'+'가'.repeat(32);
  assert.ok([...input.store.url].length<=300&&new URL(input.store.url).href.length>300);
  assert.throws(()=>normalizeSalesLinks(input),error=>error.field==='store.url');
  const hash=links();hash.store.url='https://shop.example.test/item#';
  assert.throws(()=>normalizeSalesLinks(hash),error=>error.field==='store.url');
  const ok=links();ok.store.url='https://shop.example.test/'+'가'.repeat(10);
  assert.ok(normalizeSalesLinks(ok).store.url.length<=300);
});

test('직원 목록: 본문 리포트의 회차가 머리와 다르면 그 회차를 뺀다(GPT 검수 11-30)',()=>{
  const {store,service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  service.save({id:'u1'},'p1',{report:second()});
  const key='p1:sales:2026-11-second-film',doc=store.get('pulseMarketingReports',key);
  store.put('pulseMarketingReports',key,{...doc,report:sample()});
  assert.deepEqual(service.staffList({id:'u1'},'p1').sales.map(item=>item.runId),['2026-11-synthetic-film']);
});

test('판매 결과 덮어 올리기: 같은 회차의 지금 결과가 다른 영상(이름이나 올린 날이 다름)이면 409로 막고, 같은 영상이면 고쳐 덮는다(11-30 설계 다시 보기)',()=>{
  const {store,service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  const other=edit(r=>{r.film={...r.film,title:'다른 영상'};});
  assert.throws(()=>service.save({id:'u1'},'p1',{report:other}),error=>error.status===409&&error.field==='film'&&/「synthetic-film」 이름표에는 다른 영상 「합성 영상」\(2026-10-20 올림\)의 결과가 있어요/.test(error.message));
  const redated=edit(r=>{r.film={...r.film,postedAt:'2026-10-21'};});
  assert.throws(()=>service.save({id:'u1'},'p1',{report:redated}),error=>error.status===409);
  assert.equal(service.staffList({id:'u1'},'p1').sales[0].report.total.buyers,37,'막힌 올리기는 지금 결과를 건드리지 않는다');
  // 같은 영상이면 고친 숫자로 덮는다.
  const fixed=edit(r=>{r.total={...r.total,buyers:36};});
  assert.equal(service.save({id:'u1'},'p1',{report:fixed}).replaced,true);
  assert.equal(service.staffList({id:'u1'},'p1').sales[0].report.total.buyers,36);
  // 본문을 읽지 못하는 회차는 고쳐 올릴 수 있게 덮는다.
  const key='p1:sales:2026-11-synthetic-film';store.put('pulseMarketingReports',key,{...store.get('pulseMarketingReports',key),report:null});
  assert.equal(service.save({id:'u1'},'p1',{report:other}).replaced,true);
});

test('판매 결과 한 이름표 한 영상: 다른 달이어도 다른 영상이 같은 이름표로 올리면 409다(GPT 검수 11-30 -d GA1)',()=>{
  const {service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  // 10월 회차를 다른 영상이 같은 이름표로 올린다: 회차는 다르지만 이름표가 같다.
  const october=edit(r=>{r.runId='2026-10-synthetic-film';r.title='10월 결과';r.measuredAt={from:'2026-09-30T15:00:00Z',to:'2026-10-30T14:59:59Z'};r.checkedAt='2026-10-31T00:30:00Z';r.film={...r.film,title:'다른 영상',postedAt:'2026-09-20'};r.brandSearch=null;});
  assert.throws(()=>service.save({id:'u1'},'p1',{report:october}),error=>error.status===409&&error.field==='film'&&/「synthetic-film」 이름표에는 다른 영상 「합성 영상」\(2026-10-20 올림\)의 결과가 있어요/.test(error.message));
  // 같은 영상의 다른 달은 된다.
  const sameOctober=edit(r=>{r.runId='2026-10-synthetic-film';r.title='10월 결과';r.measuredAt={from:'2026-10-19T15:00:00Z',to:'2026-10-30T14:59:59Z'};r.checkedAt='2026-10-31T00:30:00Z';r.brandSearch=null;});
  assert.equal(service.save({id:'u1'},'p1',{report:sameOctober}).replaced,false);
});

test('판매 결과 한 이름표 한 영상: 한 이름표에 두 영상의 결과가 이미 섞여 있으면 어느 영상으로도 주소를 달지 못하고, 영상 칸이 깨지거나 이름표가 회차와 다른 본문은 세지 않는다(GPT 검수 11-30 -d · Fable 설계 검토)',()=>{
  const {store,service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  service.save({id:'u1'},'p1',{report:october()});
  // 10월 결과의 본문만 다른 영상으로 바뀐 섞인 상태(옛 판이나 손으로 고친 자료). 회차 이름과 이름표는 맞는다.
  const key='p1:sales:2026-10-synthetic-film',doc=store.get('pulseMarketingReports',key);
  store.put('pulseMarketingReports',key,{...doc,report:{...doc.report,film:{...doc.report.film,title:'둘째 영상',postedAt:'2026-10-25'}}});
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:null,...links()}),error=>error.status===409&&/「둘째 영상」\(2026-10-25 올림\) 영상의 결과에 이미 쓰였어요/.test(error.message));
  const asSecond=links();asSecond.films[0].title='둘째 영상';asSecond.films[0].postedAt='2026-10-25';
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:null,...asSecond}),error=>error.status===409&&/「합성 영상」\(2026-10-20 올림\)/.test(error.message));
  // 영상 이름표가 회차 이름과 다른 본문은 깨진 본문이다: 목록에서 빠지고 묶임에도 세지 않는다(Fable 설계 검토 지적 2).
  store.put('pulseMarketingReports',key,{...doc,report:{...doc.report,film:{...doc.report.film,source:'zzz'}}});
  assert.deepEqual(service.staffList({id:'u1'},'p1').sales.map(item=>item.runId),['2026-11-synthetic-film']);
  assert.equal(service.saveLinks({id:'u1'},'p1',{base:null,...links()}).links.revision,1);
  // 영상 칸이 깨진 본문(올린 날 칸이 없다)은 세지 않는다: 그 회차를 고쳐 올릴 수 있다(GPT 검수 11-30 -d GA2).
  const first='p1:sales:2026-11-synthetic-film',firstDoc=store.get('pulseMarketingReports',first);
  store.put('pulseMarketingReports',first,{...firstDoc,report:{...firstDoc.report,film:{title:'합성 영상',source:'synthetic-film'}}});
  assert.equal(service.save({id:'u1'},'p1',{report:sample()}).replaced,true);
});

test('판매 결과 한 이름표 한 영상: 판매 색인이 깨져 있으면 주소 저장도 409다(Fable 설계 검토 11-30 지적 1)',()=>{
  const {store,service}=staffService();
  service.save({id:'u1'},'p1',{report:sample()});
  const index=store.get('pulseSalesIndex','p1');store.put('pulseSalesIndex','p1',{...index,heads:[...index.heads,{kind:'sales'}]});
  const other=links();other.films[0].title='다른 영상';other.films[0].postedAt='2026-11-10';
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:null,...other}),error=>error.status===409&&/저장된 리포트 목록을 읽지 못했어요/.test(error.message));
});

test('판매 결과 한 이름표 한 영상: 낡은 창에서 옛 영상 이름으로 올리면 지금 주소 묶음과 달라 409다(Fable 설계 검토 11-30 지적 3)',()=>{
  const {service}=staffService();
  service.saveLinks({id:'u1'},'p1',{base:null,...links()});
  const renamed=links();renamed.films[0].title='합성 영상 최종';
  service.saveLinks({id:'u1'},'p1',{base:1,...renamed});
  assert.throws(()=>service.save({id:'u1'},'p1',{report:sample()}),error=>error.status===409&&error.field==='film'&&/그사이 전용 주소 묶음이 바뀌었어요/.test(error.message));
  assert.deepEqual(service.staffList({id:'u1'},'p1').sales,[]);
  // 지금 묶음의 영상으로 지은 결과는 올라간다. 묶음에 없는 이름표는 견주지 않는다.
  assert.equal(service.save({id:'u1'},'p1',{report:edit(r=>{r.film={...r.film,title:'합성 영상 최종'};})}).replaced,false);
  assert.equal(service.save({id:'u1'},'p1',{report:second()}).replaced,false);
});

test('판매 결과 한 이름표 한 영상: 올린 날 없는 판매 결과는 받지 않고, 날짜 없이 묶인 옛 결과에 날짜를 채우거나 날짜를 바꾸거나 지우면 다른 영상이다(GPT 검수 11-30 -e · Fable 설계 검토 기록-2)',()=>{
  const {service}=staffService();
  const undated=links();undated.films[0].postedAt=null;
  service.saveLinks({id:'u1'},'p1',{base:null,...undated});
  // 올린 날 없는 판매 결과는 400이다(기록-2 지적 1).
  assert.throws(()=>service.save({id:'u1'},'p1',{report:edit(r=>{r.film={...r.film,postedAt:null};r.brandSearch=null;})}),error=>error.status===400&&error.field==='film.postedAt');
  // 주소 묶음이 날짜 없는 영상인데 날짜 단 결과를 올리면 낡은 창으로 본다.
  assert.throws(()=>service.save({id:'u1'},'p1',{report:sample()}),error=>error.status===409&&/그사이 전용 주소 묶음이 바뀌었어요/.test(error.message));
  // 옛 길로 날짜 없이 묶인 결과(본문을 손으로 만든다)에 날짜를 채우면 같은 이름의 다른 영상과 가를 수 없어 막는다(-e GA1).
  const {store:oldStore,service:legacy}=staffService();
  legacy.save({id:'u1'},'p1',{report:sample()});
  const key='p1:sales:2026-11-synthetic-film',doc=oldStore.get('pulseMarketingReports',key);
  oldStore.put('pulseMarketingReports',key,{...doc,report:{...doc.report,film:{...doc.report.film,postedAt:null}}});
  assert.throws(()=>legacy.saveLinks({id:'u1'},'p1',{base:null,...links()}),error=>error.status===409&&/「합성 영상」 영상의 결과에 이미 쓰였어요/.test(error.message));
  // 날짜를 단 영상은 날짜를 바꾸거나 지우면 다른 영상이다.
  const {service:dated}=staffService();
  dated.saveLinks({id:'u1'},'p1',{base:null,...links()});dated.save({id:'u1'},'p1',{report:sample()});
  const moved=links();moved.films[0].postedAt='2026-10-22';
  assert.throws(()=>dated.saveLinks({id:'u1'},'p1',{base:1,...moved}),error=>error.status===409);
  assert.throws(()=>dated.saveLinks({id:'u1'},'p1',{base:1,...undated}),error=>error.status===409);
  // 이름은 한글 조합 꼴이 달라도 같은 이름이다.
  const nfd=links();nfd.films[0].title='합성 영상'.normalize('NFD');
  assert.equal(dated.saveLinks({id:'u1'},'p1',{base:1,...nfd}).links.revision,2);
  // 저장된 본문의 올린 날이 빈 글이면 깨진 본문이라 세지 않아, 같은 회차를 고쳐 올릴 수 있다(-e GA2).
  oldStore.put('pulseMarketingReports',key,{...doc,report:{...doc.report,film:{...doc.report.film,postedAt:''}}});
  assert.equal(legacy.save({id:'u1'},'p1',{report:sample()}).replaced,true);
});

test('판매 결과 한 이름표 한 영상: 그 이름표의 결과를 모두 지우면 풀리고, 일부만 지우면 남은 결과가 묶는다(Fable 설계 검토 11-30 지적 6)',()=>{
  const {service}=staffService();
  service.saveLinks({id:'u1'},'p1',{base:null,...links()});
  service.save({id:'u1'},'p1',{report:sample()});service.save({id:'u1'},'p1',{report:october()});
  // 영상을 묶음에서 빼고 저장한 뒤, 같은 이름표로 다른 영상을 넣는 두 단계도 막힌다.
  service.saveLinks({id:'u1'},'p1',{base:1,store:links().store,films:[]});
  const other=links();other.films[0].title='다른 영상';other.films[0].postedAt='2026-11-10';
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:2,...other}),error=>error.status===409);
  service.remove({id:'u1'},'p1',{kind:'sales',runId:'2026-11-synthetic-film'});
  assert.throws(()=>service.saveLinks({id:'u1'},'p1',{base:2,...other}),error=>error.status===409,'10월 결과가 남아 묶는다');
  service.remove({id:'u1'},'p1',{kind:'sales',runId:'2026-10-synthetic-film'});
  assert.equal(service.saveLinks({id:'u1'},'p1',{base:2,...other}).links.films[0].title,'다른 영상');
});
