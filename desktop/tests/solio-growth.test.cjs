'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ledger=require('../src/solio-daily-ledger.cjs');
const finance=require('../src/solio-daily-finance.cjs');
const {makeLink}=require('../src/solio-studio-confirm.cjs');
const {addMail}=require('../src/solio-ops-sources.cjs');

const now=Date.UTC(2026,11,23),day=86400000;
const order=(id='a1234567890abcde')=>({id,version:1,confirmed:true,amount:1000000,date:'2026-12-23',time:'13:00',item:'디자인',count:1,terms:'',image:'',price:1000000,rate:0,issuedAt:now-4*day,expires:now+day});
function fixture(){
 const ctx={tables:{},state:{},canon:{},today:'2026-12-23',nowHHmm:'09:00'},o=order();
 const data={orders:[o],daily:{finance:{base:{balance:0,date:'2026-12-01'},events:[],tests:[]}}};
 const act=(op,values={})=>ledger.modify(ctx,data,{id:o.id,version:1,op,approved:true,...values},now);
 const row=()=>ledger.view(ctx,data,now).rows[0];
 return {ctx,data,act,row,o};
}
test('12월 납품, 1월 잔금, 누적 정정은 날짜와 잔액이 섞이지 않는다',()=>{
 const {ctx,data,act,row,o}=fixture();
 act('deposit',{amount:300000,due:'2027-01-10'});
 act('deliver',{date:ctx.today});
 assert.equal(row().balance,700000);
 assert.equal(row().done,'2026-12-23');
 assert.throws(()=>ledger.before(data,'remove',o));
 assert.deepEqual(finance.view(ctx,data).flow.map(e=>e.balance),[300000,1000000]);
 ctx.today='2027-01-10';act('deposit',{amount:700000,due:''});
 assert.equal(row().balance,0);
 assert.throws(()=>act('deposit',{amount:700000,due:''}));
 assert.equal(row().done,'2026-12-23');
 assert.throws(()=>act('correct',{paid:970000,due:''}));
 act('correct',{paid:970000,due:'2027-01-12',reason:'입력 실수'});
 assert.equal(row().balance,30000);
 assert.equal(row().history.at(-1).reason,'입력 실수');
 assert.deepEqual(finance.view(ctx,data).flow.map(e=>e.balance),[300000,970000,1000000]);
 act('correctDate',{date:'2026-12-24',reason:'전표 확인'});
 assert.equal(row().done,'2026-12-24');
 assert.equal(row().history.at(-1).before,'2026-12-23');
});
test('미확인 상태로 납품하고, 미수와 정정 이력은 삭제와 재발급으로 유실되지 않는다',()=>{
 const {act,row,data,o}=fixture();
 act('deliver',{date:'2026-12-23'});
 assert.equal(row().balance,null);
 assert.throws(()=>ledger.before(data,'remove',o));
 act('deposit',{amount:1000000,due:''});
 assert.throws(()=>act('correctDate',{date:'2026-12-24',reason:'미래'}));
 assert.throws(()=>act('correct',{paid:-1,reason:'정정',due:''}));
 assert.throws(()=>ledger.before(data,'issue',o));
});
test('입금을 0원으로 바로잡은 뒤에도 사유와 이전 금액을 재발급으로 지울 수 없다',()=>{
 const {act,row,data,o}=fixture();
 act('deposit',{amount:10000,due:''});
 act('correct',{paid:0,due:'',reason:'다른 주문'});
 assert.equal(row().history[1].before,10000);
 assert.throws(()=>ledger.before(data,'issue',o));
});
test('발신 원문에서 확인한 견적만 후속에 넣고 연결 이후 답장과 원문 제거도 반영한다',()=>{
 const {act,row,ctx,o,data}=fixture();o.confirmed=false;
 const link=makeLink(o);
 const mail=(id,body,direction='발신',job='R1')=>({name:'메일/'+direction+'/'+job+'/'+id+'.eml',
  bytes:Buffer.from('From: Store <store@example.com>\r\nSubject: Booking\r\nDate: '+new Date(now-(direction==='발신'?3:1)*day).toUTCString()+'\r\nMessage-ID: <'+id+'@example.com>\r\n\r\n'+body+'\r\n')});
 const scan=(...files)=>{ctx.tables={};ctx.files=files;addMail(ctx,[],[]);};
 for(const invalid of ['Text\r\n> '+link,link+'x',makeLink({...o,version:2}),link+' '+makeLink({...o,version:2})]){
  scan(mail('a',invalid));assert.ok(!row().pending);
 }
 scan(mail('a',link+' <'+link+'>'));assert.ok(row().pending,'메일 앱이 같은 주소를 글자와 연결로 두 번 적어도 견적 하나를 보낸 것이다');
 const sent=mail('a',link);
 scan(sent,mail('b',link,'발신','R2'));assert.ok(row().pending,'같은 견적을 두 대화에 보냈어도 보낸 것이다. 아직 안 보냈다며 또 보내게 하지 않고, 나중에 보낸 때부터 답을 기다린다');
 scan(sent);assert.ok(row().pending);
 data.daily.customers=[{code:'K1'}];act('link',{code:'K1'});
 assert.equal(data.daily.records[o.id].sentAt,undefined);
 scan(sent,mail('c','Thanks','수신'));assert.ok(row().answered);assert.ok(!row().pending);
 scan();assert.ok(!row().sentAt);
 act('sent');
 scan(sent);assert.equal(row().sentAt,now-3*day);assert.ok(row().pending);
 scan();assert.equal(row().sentAt,now);assert.ok(!row().pending);
});
test('이력 한도 뒤에도 납품과 완납을 기록하고, 완납 후 무의미한 잔금 예정일은 거절한다',()=>{
 const {act,row}=fixture();
 for(let i=0;i<80;i++)act('deposit',{amount:100,due:''});
 assert.throws(()=>act('deposit',{amount:100,due:''}));
 act('payment',{paid:1000000,due:'2027-01-10'});
 assert.throws(()=>act('payment',{paid:1000000,due:'2027-01-10'}));
 act('deliver',{date:'2026-12-23'});
 assert.equal(row().balance,0);assert.equal(row().history.length,82);
});
