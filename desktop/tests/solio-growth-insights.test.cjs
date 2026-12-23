'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const growth=require('../src/solio-daily-growth.cjs');
const {view}=require('../src/solio-studio-service.cjs');
const {addMail}=require('../src/solio-ops-sources.cjs');
const {makeLink}=require('../src/solio-studio-confirm.cjs');
const now=Date.UTC(2026,11,23),day=86400000;
function fixture(){
  const ctx={today:'2026-12-23',nowHHmm:'09:00',tables:{},state:{},canon:{pricing:'영업시간: 09:00~18:00;최소 준비시간: 2시간;시간당 제작 한도: 2개;하루 제작 한도: 3개;휴무일: 목요일'}};
  const daily={records:{},customers:[{code:'단골'}],receipts:[]};
  const data={orders:[],rules:[],daily};
  const doc={studio:{shops:{unlinked:data},version:2,lessons:[]}};
  function insert(date,details={},fields={}){
    const id=data.orders.length.toString(16).padStart(16,'0');
    const o={id,item:'쿠키',count:1,amount:50000,price:50000,rate:0,date,time:'12:00',confirmed:true,
      version:1,leadMinutes:120,issuedAt:now-5*day,expires:now+day,terms:'',image:'',...fields};
    data.orders.push(o);
    daily.records[id]={version:1,code:'단골',...details};
    return {id,version:1};
  }
  return {ctx,data,daily,insert,read:()=>view(ctx,doc,now).daily,act:v=>growth.modify(ctx,data,v)};
}
test('재주문 간격은 납품일을 중복 제거하고 주문 중에는 추천을 보류한다',()=>{
  const {insert,read,act,ctx,data}=fixture();
  for(const done of ['2026-11-01','2026-11-01','2026-11-11','2026-11-21'])insert(done,{done,delivered:true,paid:50000});
  act({op:'retention',code:'단골',issues:2,renewal:'2026-12-15'});
  require('../src/solio-daily-ledger.cjs').modify(ctx,data,{op:'customer',edit:true,code:'단골',memo:'케이크 선호'},now);
  const p=read().growth.people[0];
  assert.equal(p.next,'2026-12-01');assert.equal(p.cycle,10);assert.equal(p.days,3);
  assert.equal(p.alerts.length,4);assert.equal(p.profit,null);assert.equal(p.missing,4);
  assert.equal(read().growth.week.actions.filter(a=>a.section==='고객').length,1);
  insert('2026-12-25');assert.equal(read().growth.people[0].next,null);
});
test('하루에 여러 건을 맡긴 손님은 주문이 줄었다고 하지 않는다',()=>{
  const {insert,read}=fixture(),done=d=>insert(d,{done:d,delivered:true,paid:50000});
  for(const d of ['2026-11-02','2026-11-12','2026-12-20'])done(d);
  const p=()=>read().growth.people[0];
  assert.deepEqual([p().slow,p().alerts],[{was:2,now:1},['최근 30일 주문이 2건에서 1건으로 줄어듦']]);
  assert.match(p().call.why,/그 앞 30일보다 줄었습니다/);
  done('2026-12-20');done('2026-12-20');
  assert.deepEqual([p().count,p().slow,p().alerts,p().call],[5,null,[],null]);
});
test('뜸해졌다는 말은 주문한 날과 건수가 모두 절반 아래로 줄었을 때만, 실제 건수로 한다',()=>{
  // 앞 30일과 최근 30일에 주문한 날(0~4일, 두 기간의 양 끝 날도 넣는다)과 하루 건수(1~3건)를 모두 곱해 본다
  const before=['2026-10-25','2026-11-23','2026-11-05','2026-11-14'],lately=['2026-11-24','2026-12-23','2026-12-05','2026-12-14'];
  let told=0;
  for(let a=0;a<=4;a++)for(let x=1;x<=3;x++)for(let b=0;b<=4;b++)for(let y=1;y<=3;y++){
    if(!a&&x>1||!b&&y>1||!a&&!b)continue;
    const {insert,read}=fixture();
    for(const d of before.slice(0,a))for(let i=0;i<x;i++)insert(d,{done:d,delivered:true,paid:50000});
    for(const d of lately.slice(0,b))for(let i=0;i<y;i++)insert(d,{done:d,delivered:true,paid:50000});
    const said=read().growth.people[0].alerts.filter(t=>t.startsWith('최근 30일')),less=a>=2&&b*2<=a&&b*y*2<=a*x;
    assert.deepEqual(said,less?['최근 30일 주문이 '+a*x+'건에서 '+b*y+'건으로 줄어듦']:[],[a,x,b,y].join());
    told+=less;
  }
  assert.ok(told>20);
});
test('줄어든 만큼은 주문한 날이 아니라 주문 건수로 적는다',()=>{
  const {insert,read}=fixture();
  for(const d of ['2026-11-02','2026-11-02','2026-11-02','2026-11-12','2026-11-12','2026-11-12','2026-12-20'])insert(d,{done:d,delivered:true,paid:50000});
  assert.deepEqual(read().growth.people[0].alerts,['최근 30일 주문이 6건에서 1건으로 줄어듦']);
});
test('작업비와 수정 시간, 월 고정비를 중복 계산하지 않고 목표 건수를 올림한다',()=>{
  const {insert,read,act}=fixture();
  const done='2026-12-17',key=insert(done,{done,delivered:true,paid:50000});
  act({op:'goal',fixed:15000,net:50000,unit:null});assert.equal(read().growth.goal.needed,null);
  act({...key,op:'cost',material:5000,minutes:60,revision:30,hour:12000,extra:3000});
  const {finance,growth:g}=read();
  assert.equal(finance.rows[0].cost,26000);assert.equal(g.people[0].profit,24000);
  assert.equal(g.goal.profit,9000);assert.equal(g.goal.needed,2);assert.equal(g.week.last.sales,50000);
  assert.equal(g.goal.explicit,null);assert.equal(g.goal.unit,24000);
  assert.throws(()=>act({...key,op:'cost',material:0,minutes:0,revision:0,hour:null,extra:0}));
  act({op:'goal',fixed:0,net:10000,unit:null});assert.equal(read().growth.goal.needed,0);
});
test('목표는 달마다 새로 정하고, 달이 바뀌면 지난번에 적은 값을 함께 준다',()=>{
  const {read,act,ctx}=fixture();
  assert.deepEqual([read().growth.goal,read().growth.before],[null,null]);
  act({op:'goal',fixed:300000,net:900000,unit:null});
  assert.equal(read().growth.goal.net,900000);assert.equal(read().growth.before,null);
  ctx.today='2027-01-02';
  assert.equal(read().growth.goal,null);
  assert.deepEqual(read().growth.before,{net:900000,fixed:300000,unit:null});
});
test('제작 한도와 휴무일을 반영하고 예약 확정한 작업에 재료와 잔금을 연결한다',()=>{
  const {data,ctx,insert,act,read}=fixture();
  const key=insert(ctx.today,{paid:30000,due:'2026-12-23'},{count:2});
  ctx.tables.원가=[{메뉴:'쿠키',재료:'밀가루',사용수량:'0.2',단위:'kg'}];
  const offer=growth.slots(ctx,data,2);
  assert.equal(offer.list[0].date,'2026-12-25');
  assert.equal(growth.slots(ctx,data,1).list[0].time,'13:00');
  assert.deepEqual(growth.slots(ctx,data,3).list,[]);
  assert.equal(data.orders.length,1);
  act({...key,op:'step',step:'제작',checked:true});
  const j=read().growth.jobs[0];
  assert.deepEqual(j.checked,['제작']);assert.deepEqual(j.materials,['밀가루 0.4 kg']);
  assert.match(j.draft,/20,000원/);assert.equal(j.start,ctx.today+' 10:00');
  assert.equal(read().growth.week.actions[0].id,key.id);
});
test('수주율, 대기, 경로와 조건 추천은 실제 전달 판만 세며 소표본과 동률을 거른다',()=>{
  const {insert,read,act,daily}=fixture();
  for(let i=0;i<10;i++){
    const key=insert('2026-12-24',{sentAt:now-4*day},{confirmed:i<6,expires:now-day,rate:i<5?0:10});
    act({...key,op:'tag',channel:i<5?'추천':'광고'});
    if(i===6)assert.equal(read().growth.bestChannel,null);
  }
  insert('2026-12-26',{sentAt:now-day},{confirmed:false});
  insert('2026-12-27',{}, {confirmed:false});
  const g=read().growth;
  assert.equal(g.bands[0].total,11);assert.equal(g.bands[0].rate,60);assert.equal(g.bands[0].waiting,1);
  assert.equal(g.bestChannel.name,'추천');assert.match(g.bestOffer.name,/기본/);
  Object.values(daily.records).forEach(r=>{delete r.sentAt;});assert.equal(read().growth.bands.length,0);
});
test('반복 지출과 중복 결제 후보는 처리한 지출만 보고 주간 수금은 정정과 이전 기록 정리를 구별한다',()=>{
  const {daily,read,act}=fixture();
  daily.finance={events:['2026-11-05','2026-12-05','2026-12-06','2026-12-07'].map((date,i)=>({date,id:'p'+i,amount:12000,kind:'지출',title:'디자인 도구',actual:i<3})),tests:[]};
  daily.receipts=[{date:'2026-12-18',delta:32000},{date:'2026-12-19',delta:-3000}];
  const g=read().growth;
  assert.equal(g.plans[0].series,2);assert.equal(g.plans[0].count,3);
  assert.deepEqual(g.plans[0].duplicate,['2026-12']);assert.equal(g.week.last.received,29000);
  // 다달이 나간다는 말은 잇달아 두 달 넘게 낸 것에만 쓴다
  const say=dates=>{daily.finance.events=dates.map((date,i)=>({date,id:'q'+i,amount:12000,kind:'지출',title:'재료비',actual:true}));return read().growth.week.actions.filter(a=>a.section==='고정비').map(a=>a.text);},before=daily.finance.events;
  assert.deepEqual([['2026-11-05','2026-12-05'],['2026-12-02','2026-12-19'],['2025-12-02','2025-12-19'],['2026-10-05','2026-12-05']].map(say),[['다달이 나가는 재료비 아직 필요한지 보기'],['12월에 두 번 이상 나간 재료비 확인하기'],['2025년 12월에 두 번 이상 나간 재료비 확인하기'],[]]);
  daily.finance.events=before;
  act({op:'usage',id:'p2',usage:'미사용'});assert.equal(read().growth.plans[0].usage,'미사용');
  daily.finance.events[3].actual=true;
  assert.equal(read().growth.plans[0].usage,'미사용');
  daily.finance.lockedFrom='2026-12-18';assert.equal(read().growth.week.last.received,null);
});
test('견적 링크를 실제 발신 원본에서 찾아 이틀 뒤 후속 대상으로 올리고 회신과 구판을 뺀다',()=>{
  const {ctx,data,insert,read}=fixture();
  insert(ctx.today,{}, {confirmed:false});
  const link=makeLink(data.orders[0]);
  assert.equal(read().ledger.rows[0].sentAt,undefined);
  const file=(folder,n,text)=>({name:'메일/'+folder+'/A/'+n+'.eml',bytes:Buffer.from('Message-ID: <'+n+'@example.org>\r\nFrom: hello@example.org\r\nTo: other@example.org\r\nDate: '+new Date(now-(4-n)*day).toUTCString()+'\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+text)});
  ctx.files=[file('발신',1,link)];addMail(ctx,[],[]);
  assert.equal(read().ledger.rows[0].pending,true);
  require('../src/solio-daily-ledger.cjs').modify(ctx,data,{op:'link',code:'단골',id:data.orders[0].id,version:1},now);
  assert.equal(data.daily.records[data.orders[0].id].sentAt,undefined);
  ctx.files.push(file('수신',2,'Thanks'));addMail(ctx,[],[]);
  assert.equal(read().ledger.rows[0].pending,false);
  data.orders[0].version++;assert.equal(read().ledger.rows[0].sentAt,undefined);
});
