'use strict';
// 확정한 주문의 조건 바꾸기(변경안), 나눠 받기, 접어 둔 가게의 되돌리기와 오늘 줄(2026-12-23).
// 돈과 이력을 지키는지는 tests/solio-flow.test.cjs가 본다. 여기서는 지금 할 일, 되돌리기, 메일 답, 오늘 줄이 어긋나지 않는지 본다
const test=require('node:test');
const assert=require('node:assert/strict');
const service=require('../src/solio-studio-service.cjs');
const flow=require('../src/solio-studio-flow.cjs');
const ledger=require('../src/solio-daily-ledger.cjs');
const {brief}=require('../src/solio-daily-brief.cjs');
const {makeLink}=require('../src/solio-studio-confirm.cjs');
const {shop,mail,FOLDER,replyText}=require('./fixtures/solio-work-shop.cjs');
const now=+new Date(2026,11,22,9),today='2026-12-22',day=86400000;
const input={item:'촬영',price:1000000,count:1,date:'2026-12-26',time:'14:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'직접 접수',approved:true};
function desk(){
  const doc={},ctx={today,nowHHmm:'09:00',tables:{},state:{},canon:{pricing:'영업시간: 09:00~20:00;최소 준비시간: 1시간;하루 제작 한도: 4개'}};
  const run=(cmd,value={},at=now)=>service.handle({current:{ctx},doc,now:at,payload:{cmd,value},guard(){},verify:async()=>{},save:async()=>{}});
  const data=()=>flow.unpack(doc.studio.shops.unlinked,doc.studio.version),row=(at=now)=>ledger.view(ctx,data(),at).rows[0];
  const act=(op,v={})=>{const r=row();return run('daily',{section:'ledger',input:{op,id:r.id,version:r.version,approved:true,...v}});};
  const undo=()=>run('daily',{section:'ledger',input:{op:'undo',token:data().daily.undo?.token}});
  const book=async(v={})=>{await run('issue',{...input,...v});const {id,version}=row();await run('accept',{id,version,manual:true,approved:true});return id;};
  const change=(v={})=>{const r=row();return run('issue',{...input,id:r.id,version:r.version,amend:true,replace:true,...v});};
  const agree=(v={})=>{const r=row();return run('accept',{id:r.id,version:r.amend.version,manual:true,approved:true,...v});};
  return {doc,ctx,run,data,row,act,undo,book,change,agree,drop:()=>{const r=row();return run('remove',{id:r.id,version:r.amend.version,discard:true,approved:true});}};
}
// 되돌리기 표시를 뺀 자료. 빈 칸은 없는 것과 같다
const plain=v=>Array.isArray(v)?v.map(plain):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().filter(k=>k!=='undo').map(k=>[k,plain(v[k])]).filter(([,x])=>x!==undefined&&!(x&&typeof x==='object'&&!Object.keys(x).length))):v;
const shape=s=>plain(JSON.parse(JSON.stringify(s.data())));

test('조건을 바꾸는 중에도 앞 약속의 할 일이 그대로 서고, 정할 때가 되면 먼저 정하게 한다',async()=>{
  const s=desk();
  await s.book();
  await s.change({price:1200000});
  assert.equal(s.row().step,'paid','받은 돈을 아직 적지 않은 것이 먼저다');
  await s.act('payment',{paid:300000,due:'2026-12-22'});
  assert.equal(s.row().step,'due','오늘 받기로 한 돈은 조건을 바꾸는 중에도 챙긴다');
  await s.act('payment',{paid:300000,due:''});
  const r=s.row();
  assert.deepEqual([r.step,r.amount,r.amend.amount,r.amend.version],['hold',1000000,1200000,2],'답을 받기 전에는 앞 약속 그대로다');
  for(const k of ['copy','answer','edit','drop','deposit','plan','delay'])assert.ok(r.can.includes(k),k);
  for(const k of ['deliver','cancel','remove','revision','sent','follow'])assert.ok(!r.can.includes(k),k);
  s.ctx.today='2026-12-26';
  assert.equal(s.row().step,'amend','앞서 약속한 날이 됐으면 어느 조건으로 건넬지부터 정한다');
  s.ctx.today=today;
  assert.equal(s.row(now+8*day).step,'amend','답할 기한이 지나면 정할 일이다');
  assert.equal(s.row(now+8*day).can.includes('answer'),false);
  const {id,amend}=s.row(),{link}=await s.run('link',{id,version:amend.version});
  await s.run('accept',{id,version:amend.version,reply:replyText({id,version:amend.version},link,'하루만 늦춰 주세요.'),approved:true});
  assert.deepEqual([s.row().step,s.row().amend.change,s.row().hears],['amend',true,''],'또 바꿔 달라고 하셨으면 다시 정할 일이다');
});

test('바꾼 조건을 정할 때와 돈 받을 날이 겹치면 오늘 줄에 둘 다 서고, 정하기 전에도 들어온 돈을 적는다',async()=>{
  const s=desk(),lines=()=>Object.fromEntries(service.brief(s.ctx,s.doc,now).cards.map(c=>[c.id.split('-')[1],[c.title,c.detail.split('\n')[0]]]));
  const again=async()=>{const {id,amend}=s.row(),{link}=await s.run('link',{id,version:amend.version});
    await s.run('accept',{id,version:amend.version,reply:replyText({id,version:amend.version},link,'하루만 늦춰 주세요.'),approved:true});};
  await s.book();
  await s.change({price:1200000});
  await again();
  assert.deepEqual([s.row().step,s.row().money,lines().money],['amend','paid',['촬영 받은 돈 적기','받은 돈을 아직 적지 않은 주문입니다.']]);
  await s.act('payment',{paid:300000,due:today});
  assert.deepEqual([s.row().step,s.row().money],['amend','due']);
  assert.deepEqual(lines(),{change:['촬영 조건 바꿔 답하기','손님이 다른 조건을 원합니다. 조건을 바꿔 견적을 다시 보내 주세요.'],money:['촬영 남은 돈 확인하기','지금 받을 돈이 700,000원 있습니다.']},'조건을 정하는 동안에도 오늘 받을 돈을 빠뜨리지 않는다');
  await s.act('deposit',{amount:700000,due:''});
  assert.deepEqual([s.row().step,s.row().money,Object.keys(lines())],['amend','',['change']],'들어온 돈을 적으면 돈 줄만 내려간다');
});

test('바꾼 조건으로 확정한 것도, 바꾸지 않기로 한 것도 그날 안에 앞 모습 그대로 되돌린다',async()=>{
  const s=desk();
  await s.book();
  await s.act('deposit',{amount:300000,due:'2026-12-24'});
  await s.change({price:1200000,date:'2026-12-27'});
  const waiting=shape(s);
  await s.agree();
  assert.deepEqual([s.row().version,s.row().amount,s.row().date,s.row().paid,s.row().amend],[2,1200000,'2026-12-27',300000,null]);
  await s.undo();
  assert.deepEqual(shape(s),waiting,'앞 주문과 변경안, 받은 돈까지 그대로 돌아온다');
  await s.drop();
  assert.deepEqual([s.row().version,s.row().amount,s.row().amend],[1,1000000,null]);
  await s.undo();
  assert.deepEqual(shape(s),waiting);
  await assert.rejects(s.undo(),/되돌릴/);
  // 답을 정하는 것과 앞 조건은 다른 일이다. 확정한 뒤에는 앞 판의 번호로 적지 않는다
  await s.agree();
  await assert.rejects(s.run('daily',{section:'ledger',input:{op:'deposit',id:s.row().id,version:1,amount:1000,due:'',approved:true}}));
});

test('답을 기다리던 변경안은 새 변경안이 끝까지 만들어졌을 때만 바뀐다',async()=>{
  const s=desk();
  await s.book();
  const first=(await s.change({price:1200000})).link,before=shape(s),{id}=s.row();
  await assert.rejects(s.change({price:1300000}),/변경안/,'앞의 변경안이 있는 줄 모르고 덮지 않는다');
  await assert.rejects(s.change({price:1300000,over:2,count:5}),/./,'만들 수 없는 조건이면');
  assert.deepEqual(shape(s),before,'앞의 변경안이 그대로 남는다');
  await s.change({price:1300000,over:2});
  assert.deepEqual([s.row().amend.version,s.row().amend.amount],[3,1300000]);
  await assert.rejects(s.run('accept',{id,version:2,reply:replyText({id,version:2},first),approved:true}),/./,'앞 변경안의 답으로는 확정하지 않는다');
  await s.drop();
  await s.change({price:1100000});
  assert.equal(s.row().amend.version,4,'한 번 쓴 판 번호는 다시 쓰지 않는다');
});

test('바꿔 달라는 말은 묻는 꼴이어도 또렷한 값을 읽고 대조하라고 알린다. 여럿 가운데 고르라거나 값을 묻는 말은 읽지 않는다',async()=>{
  const s=desk();
  await s.book();
  s.ctx.nowHHmm='16:00';
  const read=async text=>{const r=s.row(),{fields,unsure}=await s.run('parse',{text,id:r.id,version:r.version});return [fields,unsure];};
  for(const [text,fields,unsure] of [
    ['2개로 늘려 주세요. 주차 되나요?',{count:2},false],['2개로 늘릴 수 있을까요?',{count:2},true],['두 개로 늘려주세요',{count:2},false],
    ['하나 더 추가할게요',{count:2},false],['혹시 두 개 더 될까요?',{count:3},true],['1개로 줄여 주세요',{count:1},false],
    ['12월 27일로 바꿀 수 있을까요?',{date:'2026-12-27'},true],['오후 4시로 바꿔 주세요',{time:'16:00'},false],
    ['2개면 얼마인가요?',{},true],['2개로 늘리면 가격이 어떻게 되나요?',{},true],['오후 3시나 4시에 될까요?',{},true],
    ['1개 더 빼 주세요',{},true],['2개 덜어 주세요',{},true],['2개로 줄일게요',{count:2},false],['두 개 중에 하나만 할게요',{},true],
    ['단가 90만원으로 해 주세요',{price:900000},false],['단가 90만원 맞나요',{},true],['단가 90만원이나 80만원 중 골라 주세요',{},true],['단가 90만원에서 80만원으로 바꿔 주세요',{},true],
    // 한 가지를 읽었어도 읽지 못한 것이 함께 있으면 알린다
    ['90만원으로 깎아 주시고 2개로 해 주세요',{count:2},true],['2개로 늘리고 26일로 미뤄 주세요',{count:2},true],['2개로 늘리고 금요일로 바꿔 주세요',{count:2},true],['2개로 늘리고 3시 반으로 바꿔 주세요',{count:2},true],
    ['2개로 늘리고 한 시간 늦춰 주세요',{count:2},true],['2개로 늘리고 10% 할인해 주세요',{count:2},true],['2개로 늘리고 저녁 7시로 미뤄 주세요',{count:2,time:'19:00'},false],['1월 3일로 미뤄 주세요',{date:'2027-01-03'},false],
    ['3개로 해 주세요 아니면 2개도 괜찮아요',{},true],['토퍼 하나 더 추가해 주세요',{},true],['1개 빼 주세요',{},true],['초 두 개도 넣어 주세요',{},true],
    // 앞 값과 새 값을 함께 적으면 새 값만 읽는다. 날짜만 옮기자는 말과 다른 것의 수, 다른 일의 날짜와 시각은 이 주문의 값으로 넣지 않는다
    ['오후 1시에서 3시로 바꿔 주세요',{time:'15:00'},true],['오후 3시였는데 5시로 해 주세요',{time:'17:00'},true],['저녁 7시 말고 8시로 해 주세요',{time:'20:00'},true],['오후 2시에서 오후 4시로 바꿔 주세요',{time:'16:00'},false],
    ['12월 26일 말고 12월 28일로 해 주세요',{date:'2026-12-28'},true],['12월 26일 예약인데 하루만 늦춰 주세요',{},true],['크리스마스 이브로 바꿔 주세요',{},true],['12월 28일 토요일로 바꿀게요',{},true],['잔금은 12월 30일로 할게요',{},true],['오후 4시에 전화 주세요',{},true],
    ['12월 28일로 바꿔 주세요. 4명이 갑니다',{date:'2026-12-28'},true],['2개 추가해서 총 3개로 해 주세요',{count:3},false],['초는 3개로 부탁드려요',{},true],['참고 사진 3장 보내요',{},true],['1.5개로 해 주세요',{},true],
    // 카카오톡과 문자에서 함께 복사된 보낸 시각은 손님이 바라는 시각이 아니다
    ['[김하나] [오후 3:25] 2개로 늘려 주세요',{count:2},false],['2026년 12월 22일 오후 3:25, 김하나 : 2개로 늘려 주세요',{count:2},false],['2개로 늘려 주세요\n오후 3:25',{count:2},true],
  ])assert.deepEqual(await read(text),[fields,unsure],text);
  await s.change({count:4});
  assert.deepEqual(await read('하나 더 추가할게요'),[{count:5},false],'답을 기다리는 바꾼 조건이 있으면 그것에서 더한다');
});

test('두 번이나 세 번에 나눠 받고, 지금 말할 돈은 날이 된 회차만이다',async()=>{
  const s=desk(),plan=[{rate:30,date:'2026-12-23'},{rate:70,date:'2026-12-26'}],claim=()=>{const c=s.row().claim;return c&&[c.label,c.amount,c.date];};
  await s.book();
  assert.equal(claim(),null,'받은 돈을 아직 적지 않았으면 얼마가 남았는지 말하지 않는다');
  await assert.rejects(s.act('plan',{plan:[{rate:100,date:'2026-12-23'}]}),/100%/);
  await assert.rejects(s.act('plan',{plan}),/앞서 받은 돈이 있으면/,'받은 돈을 아직 적지 않은 주문에 0원을 몰래 적지 않는다');
  assert.equal(s.row().paid,null);
  await s.act('plan',{plan,verifiedEmpty:true});
  const r=s.row();
  assert.deepEqual([r.paid,r.due,r.step,r.payments.map(p=>[p.label,p.amount])],[0,'2026-12-23','booked',[['계약금',300000],['잔금',700000]]]);
  assert.deepEqual(claim(),['계약금',300000,'2026-12-23']);
  s.ctx.today='2026-12-23';
  assert.deepEqual([s.row().step,...claim()],['due','계약금',300000,'2026-12-23']);
  await s.act('deposit',{amount:300000,due:''});
  assert.deepEqual([s.row().step,...claim()],['booked','잔금',700000,'2026-12-26']);
  s.ctx.today='2026-12-26';
  assert.deepEqual(claim(),['잔금',700000,'2026-12-26']);
  await s.act('correct',{paid:0,due:'',reason:'다른 주문의 돈'});
  assert.deepEqual(claim(),['남은 금액',1000000,'2026-12-26'],'모두 날이 지났으면 나눠 부르지 않는다');
  await s.act('deposit',{amount:1000000,due:''});
  assert.equal(claim(),null);
  await assert.rejects(s.act('plan',{plan}),/다 받은/);
  // 건넨 뒤에도 남은 회차의 날은 손님과 다시 정할 수 있다. 다 받으면 고칠 것이 없다
  const g=desk();
  await g.book();
  await g.act('plan',{plan:[{rate:30,date:'2026-12-22'},{rate:70,date:'2026-12-26'}],verifiedEmpty:true});
  await g.act('deposit',{amount:300000,due:''});
  await g.act('deliver',{date:today});
  assert.deepEqual([g.row().step,g.row().due],['owing','2026-12-26']);
  await g.act('plan',{plan:[{rate:30,date:'2026-12-22'},{rate:70,date:'2026-12-30'}]});
  assert.deepEqual([g.row().step,g.row().due,g.row().paid],['owing','2026-12-30',300000]);
  await g.act('deposit',{amount:700000,due:''});
  assert.deepEqual([g.row().step,g.row().can.includes('plan')],['done',false]);
  // 나눠 받기로 한 일도 되돌리면 받은 돈을 안 적은 때로 돌아간다
  const f=desk();
  await f.book();
  const bare=shape(f);
  await f.act('plan',{plan,verifiedEmpty:true});
  await f.undo();
  assert.deepEqual([shape(f),f.row().step],[bare,'paid']);
  // 앞 판은 받은 돈을 적지 않은 채 회차를 정하게 했다. 그 자료도 첫 회차의 날과 받을 돈을 말하고, 받은 돈부터 적게 한다
  const old={date:today,time:'14:00',amount:1000000,confirmed:true},r0={plan:[{rate:30,date:'2026-12-23'},{rate:20,date:'2026-12-24'},{rate:50,date:'2026-12-26'}]};
  assert.deepEqual([flow.dueOf(old,r0),flow.installments(old,r0).map(p=>p.left)],['2026-12-23',[300000,200000,500000]]);
});

test('돈을 돌려드리거나 주문 금액이 바뀌어도 다 받은 계약금은 다시 받을 돈이 되지 않는다',async()=>{
  const plan=[{rate:30,date:today},{rate:70,date:'2026-12-26'}],sums=s=>s.row().payments.map(p=>[p.amount,p.left]);
  // 계약금 30만 원을 다 받은 100만 원짜리 주문
  const open=async(v={})=>{const s=desk();await s.book(v);await s.act('plan',{plan,verifiedEmpty:true});await s.act('deposit',{amount:300000,due:''});return s;};
  const four={count:4,price:250000},half={date:today,qty:[2],nextDate:'2026-12-26',nextTime:'14:00'};
  // 먼저 건넨 것 가운데 하나를 돌려받아 10만 원을 돌려드렸다. 손님께 말할 돈은 잔금뿐이다
  const back=await open(four);
  await back.act('part',half);
  await back.act('refundPart',{item:'촬영',qty:1,amount:100000,date:today,ref:'R-1',reason:'파손'});
  assert.deepEqual([sums(back),back.row().balance,back.row().claim.label,back.row().due],[[[300000,0],[700000,700000]],700000,'잔금','2026-12-26']);
  // 남은 것을 하지 않기로 하고 닫아도 받은 계약금은 받은 그대로다
  const end=await open(four);
  await end.act('part',half);
  await end.act('closeRest',{amount:500000,refund:0,reason:'일정 취소'});
  assert.deepEqual([sums(end),end.row().balance],[[[300000,0],[200000,200000]],200000]);
  // 조건을 바꿔 금액이 오르거나 내리면 달라진 만큼은 잔금에서 받는다
  for(const [price,rest] of [[1200000,900000],[500000,200000]]){
    const s=await open();
    await s.change({price});await s.agree();
    assert.deepEqual(sums(s),[[300000,0],[rest,rest]],String(price));
    // 나눠 받기를 새로 정하면 새 비율대로 나눈다
    await s.act('plan',{plan:[{rate:50,date:today},{rate:50,date:'2026-12-26'}]});
    assert.deepEqual(sums(s),[[price/2,Math.max(0,price/2-300000)],[price/2,price>600000?price/2:price-300000]]);
  }
  // 받을 날만 옮기거나 잔금을 둘로 나눠도, 비율이 그대로인 앞의 계약금은 받은 채로 남는다
  const move=await open();
  await move.change({price:1200000});await move.agree();
  await move.act('plan',{plan:[{rate:30,date:today},{rate:70,date:'2026-12-28'}]});
  assert.deepEqual([sums(move),move.row().claim.label,move.row().claim.amount,move.row().due],[[[300000,0],[900000,900000]],'잔금',900000,'2026-12-28']);
  await move.act('plan',{plan:[30,30,40].map((rate,i)=>({rate,date:'2026-12-2'+(5+i)}))});
  assert.deepEqual(sums(move),[[300000,0],[360000,360000],[540000,540000]]);
  // 받은 계약금보다 낮게 내리면 더 받은 돈을 돌려드리고, 남은 돈이 그대로 다 받은 계약금이다
  const cut=await open();
  await cut.change({price:200000,reviewExcess:100000});await cut.agree({excess:100000,ref:'EX1',refundChecked:true});
  assert.deepEqual([sums(cut),cut.row().balance],[[[200000,0],[0,0]],0]);
  // 아직 다 받지 않은 회차는 닫지 않는다. 중도금은 바뀐 금액의 30%로 다시 서고, 계약금에서 덜 받은 만큼은 잔금에 얹힌다
  const o={amount:1000000,confirmed:true},r={paid:400000,plan:[30,30,40].map((rate,i)=>({rate,date:'2026-12-2'+(4+i)}))},shut=flow.closed(o,r);
  assert.deepEqual(shut.map(p=>p.amount),[300000,undefined,undefined]);
  assert.deepEqual(flow.installments({...o,amount:1200000},{...r,plan:shut}).map(p=>[p.amount,p.left]),[[300000,0],[360000,260000],[540000,540000]]);
  // 받은 돈보다 적은 금액으로 바뀌면 남은 회차는 0원이다. 어떤 때에도 회차의 합은 주문 금액이다
  assert.deepEqual(flow.installments({...o,amount:200000},{paid:200000,plan:shut}).map(p=>[p.amount,p.left]),[[200000,0],[0,0],[0,0]]);
  // 그 금액을 다시 올리면 0원이던 중도금은 받은 것으로 닫히지 않고 새 금액의 30%로 다시 선다
  const low={...o,amount:200000},again=flow.closed(low,{paid:200000,plan:shut});
  assert.deepEqual(flow.installments({...o,amount:1200000},{paid:200000,plan:again}).map(p=>[p.amount,p.left]),[[200000,0],[360000,360000],[640000,640000]]);
  // 받은 돈을 바로잡아 계약금이 덜 받은 것이 되면, 다음에 금액이 바뀔 때는 닫힌 것이 풀려 새 금액의 비율로 선다
  assert.deepEqual(flow.closed({...o,amount:1200000},{paid:100000,plan:shut}).map(p=>p.amount),[undefined,undefined,undefined]);
  assert.equal(flow.closed(o,{paid:0}),undefined,'나눠 받지 않는 주문에는 아무것도 적지 않는다');
});

test('받을 수 없는 까닭이 숫자로 시작해도 뭉뚱그리지 않고 그대로 알린다',async()=>{
  const s=desk();
  await s.run('issue',{...input,count:2});
  s.ctx.canon.pricing='영업시간: 09:00~20:00;하루 제작 한도: 1개';
  const {id,version}=s.row();
  await assert.rejects(s.run('accept',{id,version,manual:true,approved:true}),/^\S*:? ?2개는 하루 제작 한도 1개를 넘습니다/);
});

test('접어 둔 가게도 폴더를 잇거나 끊거나 옮기면 되돌리기를 버리고, 주문은 하나도 잃지 않는다',async()=>{
  const id=i=>i.toString(16).padStart(16,'0'),orders=Array.from({length:125},(_,i)=>({...input,id:id(i),version:1,amount:1000000,confirmed:true}));
  const daily={records:Object.fromEntries(orders.map(o=>[o.id,{version:1,paid:1000000,delivered:true,done:today}])),undo:{token:'t',id:id(0),version:1,op:'deliver',at:now,before:{order:{},record:null,date:''},after:'x'}};
  const packed=flow.pack({orders,daily,rules:[]}),make=over=>({folder:null,studio:{version:3,lessons:[],shops:{unlinked:packed},...over}});
  const open=(doc,k)=>flow.unpack(doc.studio.shops[k],doc.studio.version);
  assert.ok(packed.packed,'접힌 자료로 본다');
  const doc=make();
  assert.equal(service.adopt(doc,{stamp:'A'}),0);
  assert.deepEqual([open(doc,'A').orders.length,open(doc,'A').daily.undo],[125,undefined],'처음 연결한 폴더로 따라오고, 앞 일은 되돌리지 않는다');
  assert.ok(doc.studio.shops.A.packed);
  service.leave(doc);
  assert.equal(open(doc,'A').orders.length,125);
  // 접힌 가게는 빈 가게가 아니다. 다른 폴더의 주문이 그 위로 옮겨 오지 않는다
  const two=make({shops:{A:packed,B:{orders:[orders[0]],rules:[],daily:{}}}});
  two.folder={stamp:'A'};
  const ctx={today,nowHHmm:'09:00',tables:{},state:{},canon:{}},seen=service.view(ctx,two,now).elsewhere;
  assert.deepEqual(seen.map(x=>[x.count,x.bring]),[[1,false]]);
  two.folder={stamp:'C'};
  const [big]=service.view(ctx,two,now).elsewhere.filter(x=>x.count===125);
  assert.equal(big.bring,true);
  const bring=(doc,key,shop)=>service.handle({current:{ctx},doc,now,payload:{cmd:'bring',value:{key,approved:true},shop},guard(){},verify:async()=>{},save:async()=>{}});
  await assert.rejects(bring(two,big.key),/다시 확인/,'누른 사람이 보던 폴더를 모르면 옮기지 않는다');
  await bring(two,big.key,service.view(ctx,two,now).shop);
  assert.deepEqual([open(two,'C').orders.length,open(two,'C').daily.undo,two.studio.shops.A],[125,undefined,undefined]);
  // 아직 접지 않는 옛 판의 자료를 잇다가 접어 버리면 다시 읽지 못한다
  const old={folder:null,studio:{version:2,lessons:[],shops:{unlinked:{orders,rules:[],daily}}}};
  service.adopt(old,{stamp:'A'});
  assert.equal(service.view(ctx,old,now).orders.length,125);
  // 펴지 못하는 자료는 건드리지 않고 그대로 둔다
  const broken=make({shops:{A:{rules:[],packed:'깨짐'},unlinked:{orders:[orders[0]],rules:[],daily:{}}}});
  service.adopt(broken,{stamp:'B'});
  assert.equal(broken.studio.shops.A.packed,'깨짐');
  assert.deepEqual(service.view(ctx,broken,now).elsewhere,[]);
  // 폴더 없이 적은 자료가 펴지지 않으면 처음 이은 폴더로 끌고 가지 않는다. 그 폴더에서는 새로 적을 수 있다
  const torn=make({shops:{unlinked:{rules:[],packed:'깨짐'}}});
  service.adopt(torn,{stamp:'B'});
  assert.deepEqual([torn.studio.shops.unlinked.packed,service.view(ctx,torn,now).orders],['깨짐',[]]);
  // 주문 없이 재료나 손님만 적어 둔 폴더도 있다고 알리고 옮겨 올 수 있다. 다 지워서 빈 폴더는 세지 않는다
  const few=make({shops:{A:{orders:[],rules:[],daily:{purchases:[{ref:'PO-1',item:'밀가루',unit:'kg',qty:'2',eta:today,date:today,state:'ordered'}]}},B:{orders:[],rules:[],daily:{records:{},undo:daily.undo}}}});
  few.folder={stamp:'C'};
  const at=service.view(ctx,few,now);
  assert.deepEqual(at.elsewhere.map(x=>[x.count,x.bring]),[[0,true]]);
  await bring(few,at.elsewhere[0].key,at.shop);
  assert.deepEqual([service.view(ctx,few,now).daily.growth.stock.purchases.map(x=>x.ref),few.studio.shops.A],[['PO-1'],undefined]);
});

test('주문이 많아 접어 둔 가게에서도 메일로 온 답을 적으면 그 메일이 끝나고, 되돌리면 함께 돌아온다',async()=>{
  const s=desk(),many=Array.from({length:125},(_,i)=>({...input,id:'f'+i.toString(16).padStart(15,'0'),version:1,amount:1000000,confirmed:true}));
  await s.run('issue',input);
  const shopOf=s.doc.studio.shops.unlinked,o=shopOf.orders[0];
  s.doc.studio={...s.doc.studio,version:3,shops:{unlinked:flow.pack({...shopOf,orders:[o,...many],daily:{records:Object.fromEntries(many.map(x=>[x.id,{version:1,paid:1000000,delivered:true,done:today}]))}})}};
  assert.ok(s.doc.studio.shops.unlinked.packed);
  s.ctx.sentLinks=new Map([[makeLink(o),{time:now-1000,last:now-1000,answered:true,reply:'네, 할게요.',job:'A',jobs:['A'],all:['A'],shared:1}]]);
  o.issuedAt=now-2000;
  s.doc.studio.shops.unlinked=flow.pack({...s.data(),orders:[o,...many]});
  s.ctx.dailyLeads=new Map([['A',{answer:'',promised:false,choices:[{id:'handled',key:'sales_lead_A',value:'처리함'}]}]]);
  const mine=()=>ledger.view(s.ctx,s.data(),now).rows.find(r=>r.id===o.id);
  assert.deepEqual([mine().step,mine().hears],['heard','A']);
  await s.run('accept',{id:o.id,version:1,manual:true,approved:true});
  assert.deepEqual([mine().confirmed,Object.keys(s.doc.state||{})],[true,['sales_lead_A']]);
  await s.undo();
  assert.deepEqual([mine().step,Object.keys(s.doc.state||{})],['heard',[]]);
});

test('바꾼 조건을 보낸 메일에 답이 오면 주문의 줄 하나로 서고, 정하면 같은 메일로 또 묻지 않는다',async t=>{
  const s=shop('amend-mail',FOLDER);
  t.after(s.done);
  s.on('2026-12-18',10);
  await s.run({action:'connect'});
  const quote={item:'딸기 케이크 1호',price:42000,count:1,date:'2026-12-31',time:'11:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'메일',approved:true,checkedDifference:'',replace:false};
  const o=(await s.studio('issue',quote)).model.orders[0],key={id:o.id,version:1,approved:true};
  await s.studio('accept',{...key,manual:true});
  await s.daily('ledger',{...key,op:'payment',paid:0,due:''});
  await s.studio('issue',{...quote,...key,count:2,amend:true,replace:true});
  const row=async()=>(await s.studio('open')).model.daily.ledger.rows[0],lines=async()=>(await s.api.snapshot()).data.cards.filter(c=>c.kind==='lead'&&!c.blocked).map(c=>c.title);
  const {link}=(await s.studio('link',{id:o.id,version:2})).response;
  mail(s,'T1','수신',new Date(2026,11,18,9),'한 개 더 될까요?');
  mail(s,'T1','발신',new Date(2026,11,18,11),link);
  s.on('2026-12-19',9);
  assert.deepEqual([(await row()).step,(await row()).amend.mail,await lines()],['hold',true,[]],'보낸 지 이틀이 안 됐으면 기다린다');
  s.on('2026-12-22',9);
  assert.deepEqual(await lines(),['Guest님 재연락 동의 확인'],'확정한 주문은 스스로 재촉하지 않으니 문의 줄이 챙긴다');
  mail(s,'T1','수신',new Date(2026,11,22,8),'네, 두 개로 부탁드립니다.');
  const r=await row();
  assert.deepEqual([r.step,r.hears,r.amend.reply,await lines()],['amend','T1','네, 두 개로 부탁드립니다.',['딸기 케이크 1호 견적에 온 답 보기']]);
  const {model}=await s.studio('accept',{id:o.id,version:2,manual:true,approved:true});
  assert.deepEqual([model.daily.ledger.rows[0].count,await lines()],[2,[]],'답을 적었으면 그 메일은 끝난 것이다');
  await s.daily('ledger',{op:'undo',token:model.daily.ledger.undo.token});
  assert.deepEqual(await lines(),['딸기 케이크 1호 견적에 온 답 보기'],'되돌리면 답을 다시 본다');
});

test('바꾼 조건과 나눠 받을 돈은 오늘 줄이 이름과 금액으로 말한다',()=>{
  const row=(step,over={})=>({id:step+(over.id||''),step,item:'머그컵',date:'2026-12-24',time:'14:00',amount:30000,paid:0,source:'직접 접수',shared:0,...over});
  const make=(...rows)=>brief({ledger:{rows,external:[],today},finance:{shortage:null,overdue:0},routine:{jobs:[]},growth:{people:[]}}),amend=(change=false)=>({change,item:'머그컵',amount:40000});
  const [one]=make(row('amend',{amend:amend()}));
  assert.deepEqual([one.id,one.title,one.open.id],['day-change-20261222','머그컵 바꾼 조건 정하기','amend']);
  assert.match(one.detail,/바꾼 대로 할지, 앞 약속 그대로 둘지/);
  const [again]=make(row('amend',{amend:amend(true)}));
  assert.deepEqual([again.title,/다른 조건을 원합니다/.test(again.detail)],['머그컵 조건 바꿔 답하기',true]);
  const [both]=make(row('amend',{amend:amend()}),row('change'));
  assert.deepEqual([both.title,/원하거나, 바꾼 조건/.test(both.detail)],['조건이 바뀌는 주문 2건 정하기',true]);
  const [told]=make(row('amend',{amend:amend(),shared:1}));
  assert.deepEqual([told.id,/바꾼 조건을 보낸 메일/.test(told.detail)],['day-reply-20261222',true]);
  assert.deepEqual(make(row('hold',{amend:amend()})),[],'답을 기다리는 동안은 재촉하지 않는다');
  const [due]=make(row('due',{claim:{label:'계약금',amount:9000,date:today}}));
  assert.deepEqual([due.title,due.detail],['머그컵 계약금 확인하기','지금 받을 돈이 9,000원 있습니다.\n머그컵  계약금 9,000원']);
  const [rest]=make(row('due',{paid:10000,claim:{label:'남은 금액',amount:20000,date:''}}));
  assert.deepEqual([rest.title,rest.detail],['머그컵 남은 돈 확인하기','지금 받을 돈이 20,000원 있습니다.\n머그컵  남은 돈 20,000원']);
  for(const c of [one,again,both,told,due,rest])assert.doesNotMatch(c.title+c.detail,/[·—]/);
});

test('여러 품목에 같은 재료가 들면 준비할 재료를 한 번에 합쳐 말한다',async()=>{
  const s=desk();
  s.ctx.tables.원가=[{메뉴:'촬영',재료:'배터리',사용수량:'2',단위:'개'},{메뉴:'편집',재료:'배터리',사용수량:'1',단위:'개'},{메뉴:'편집',재료:'저장 장치',사용수량:'1',단위:'개'}];
  await s.book({extras:[{item:'편집',price:200000,count:2,fee:false}]});
  const [job]=service.view(s.ctx,s.doc,now).daily.growth.jobs;
  assert.deepEqual([job.materials,job.missing],[['배터리 4 개','저장 장치 2 개'],false]);
  // 품목마다 단위를 다르게 적었어도 같은 재료는 한 줄이다
  s.ctx.tables.원가=[{메뉴:'촬영',재료:'버터',사용수량:'200',단위:'g'},{메뉴:'편집',재료:'버터',사용수량:'0.3',단위:'kg'}];
  assert.deepEqual(service.view(s.ctx,s.doc,now).daily.growth.jobs[0].materials,['버터 800 g']);
  s.ctx.tables.원가=[{메뉴:'촬영',재료:'버터',사용수량:'0.2',단위:'kg'},{메뉴:'편집',재료:'버터',사용수량:'0.3',단위:'kg'}];
  assert.deepEqual(service.view(s.ctx,s.doc,now).daily.growth.jobs[0].materials,['버터 0.8 kg'],'같은 단위로 적었으면 적은 대로 말한다');
});

test('조건을 바꿔 확정해도 처음 해낸 날은 그대로이고, 되돌리면 따로 챙겨 둔 것도 함께 걷힌다',async()=>{
  const s=desk(),firsts=()=>service.brief(s.ctx,s.doc,now).marks.firsts,both={quote:today,paid:today};
  await s.run('issue',input);
  await s.act('sent');
  {const {id,version}=s.row();await s.run('accept',{id,version,manual:true,approved:true});}
  await s.act('payment',{paid:300000,due:''});
  assert.deepEqual(firsts(),both);
  await s.change({price:1200000});
  assert.equal(s.data().daily.firsts,undefined,'답을 받기 전에는 앞 주문이 그대로라 챙길 것이 없다');
  await s.agree();
  assert.deepEqual(firsts(),both,'견적을 보낸 날이 앞 주문의 기록과 함께 사라지지 않는다');
  await s.undo();
  assert.deepEqual([s.data().daily.firsts,firsts()],[undefined,both]);
});
