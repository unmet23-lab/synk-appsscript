'use strict';
// 가게 업무에서 빠뜨리면 안 되는 것. 낱낱의 사례 대신 있을 수 있는 처지를 모두 만들어 보고, 어느 처지에서도 지켜야 할 약속만 본다.
// 규칙을 하나 고칠 때 다른 처지가 조용히 어긋나는 일을 여기서 막는다
const test=require('node:test');
const assert=require('node:assert/strict');
const service=require('../src/solio-studio-service.cjs');
const sales=require('../src/solio-ops-sales.cjs');
const flow=require('../src/solio-studio-flow.cjs');
const {makeLink,readLink}=require('../src/solio-studio-confirm.cjs');
const {addMail}=require('../src/solio-ops-sources.cjs');
const day=86400000,now=Date.UTC(2026,11,22,3),today='2026-12-22';
const cross=(...lists)=>lists.reduce((all,list)=>all.flatMap(row=>list.map(x=>[...row,x])),[[]]);
const base={version:1,item:'촬영',count:1,price:1000000,amount:1000000,date:'2026-12-28',time:'14:00',terms:'',image:'',rate:0,issuedAt:now-9*day,expires:now+day};
const X='a1234567890abcde',Y='b1234567890abcde';
const lineOf=c=>c.id.split('-')[1];
// 어긋난 처지를 몇 개만 모아 한 번에 보인다
async function sweep(rows,look){
  const bad=[];
  let seen=0;
  for(const row of rows){const said=await look(...row);if(said===null)continue;seen++;if(said)bad.push(said+' :: '+JSON.stringify(row));}
  assert.equal(bad.length,0,bad.length+'가지 처지가 어긋남\n'+bad.slice(0,8).join('\n'));
  return seen;
}

test('확정한 주문은 어떤 처지에서도 오늘 받을 돈과 오늘 건넬 일이 오늘 줄에서 빠지지 않고, 받을 돈의 합도 맞다',async()=>{
  const pending={none:undefined,wait:{},change:{change:'하루만 늦춰 주세요.'},over:{expires:now-1}},days=['2026-12-21',today,'2026-12-23'];
  // 나눠 받기는 계약금 30만 원이 오늘, 잔금 70만 원이 26일이다
  const plan=[{rate:30,date:today},{rate:70,date:'2026-12-26'}];
  const seen=await sweep(cross([null,0,300000,1000000],['',...days],days,Object.keys(pending),[false,true],[false,true]),(paid,due,date,amend,delivered,split)=>{
    // 있을 수 없는 처지: 건넨 주문에는 바꾸는 조건이 없고, 다 받았거나 아직 적지 않았거나 나눠 받기로 했으면 따로 적은 받을 날이 없다
    if(delivered&&amend!=='none'||due&&(paid===null||paid===1000000||split))return null;
    const order={...base,id:X,date,confirmed:true,...(amend==='none'?{}:{pending:{...base,id:X,version:2,amount:1200000,...pending[amend]}})};
    const record={version:1,...(paid===null?{}:{paid,due}),...(split?{plan}:{}),...(delivered?{delivered:true,done:'2026-12-20'}:{})};
    const doc={studio:{version:2,lessons:[],shops:{unlinked:{orders:[order],rules:[],daily:{records:{[X]:record}}}}}},ctx={today,nowHHmm:'12:00',tables:{},state:{},canon:{}};
    const cards=service.brief(ctx,doc,now).cards,on=new Set(cards.map(lineOf));
    // 오늘까지 받을 돈을 따로 센다. 받을 날을 정하지 않은 채 건넸으면 바로 받을 돈이고, 받을 날이 아직이면 그날까지 기다린다
    const left=1000000-(paid??0),owe=paid===null?0:split?Math.max(0,300000-paid):due?due<=today?left:0:delivered?left:0;
    if(owe&&!on.has('money')&&!on.has('hand'))return '받을 날이 된 돈이 보이지 않음';
    if(paid===null&&!on.has('money')&&!on.has('hand'))return '받은 돈을 적으라는 말이 없음';
    if(!delivered&&date<=today&&!on.has('hand')&&!on.has('change'))return '받는 날이 된 주문이 보이지 않음';
    if((amend==='change'||amend==='over')&&!on.has('change'))return '정해야 할 조건이 보이지 않음';
    if(on.has('money')&&on.has('hand'))return '한 주문의 돈이 두 줄에 섬';
    const money=cards.find(c=>lineOf(c)==='money')?.detail.match(/지금 받을 돈이 ([\d,]+)원/);
    return money&&Number(money[1].replaceAll(',',''))!==owe?'오늘까지 받을 '+owe+'원 대신 '+money[1]+'원이라고 함':'';
  });
  assert.ok(seen>100,'본 처지 '+seen);
});

// 손님의 마지막 말이 그만두겠다는 것이고 그 뒤에 견적을 새로 보내지 않았다. 답을 재촉하지 않는다
const quits=talk=>{const at=talk.findLastIndex(k=>guest[k]);return talk[at]==='stop'&&!talk.slice(at).some(k=>['x','y','both'].includes(k));};
// 메일 폴더를 짓고 오늘 줄을 읽는다. 날마다 한 통씩 오갔고 마지막 글은 사흘 전이다(fresh면 오늘)
// days를 주면 글마다 그날에 쓴 것으로 놓는다
function mailbox({talk,orders,records={},table,promise,consent,handled,hand,fresh,muted,days,file=()=>'',refs=['A'],mark=i=>i}){
  const at=i=>days?now-(days.at(-1)-days[i]+3)*day+i*60000:now-(talk.length-i+2)*day+(fresh&&i===talk.length-1?3*day-3600000:0);
  const files=talk.map(([way,text,who],i)=>({name:'메일/'+way+'/'+(refs[i]||refs[0])+'/'+i+'.eml',bytes:Buffer.from(['Message-ID: <A'+mark(i)+'@example.org>','From: '+(who||(way==='발신'?'shop':'guest'))+'@example.org','Date: '+new Date(at(mark(i))).toUTCString(),'Content-Type: text/plain; charset=utf-8',file(i),'Content-Transfer-Encoding: 8bit','',text].filter((l,n)=>l||n>4).join('\r\n'))}));
  if(hand)for(const o of orders)records[o.id]={version:o.version,...records[o.id],sentAt:hand};
  const notices=[],doc={state:{},studio:{version:2,lessons:[],shops:{unlinked:{orders,rules:[],daily:{records}}}}},make=()=>{
    const ctx={today,nowHHmm:'12:00',tables:table?{문의:table.map(r=>({...r}))}:{},state:doc.state,canon:{},files};
    addMail(ctx,notices,[]);
    if(muted)ctx.muted=new Set(refs);
    if(promise&&ctx.tables.문의)ctx.tables.후속=[{건번호:'A',고객:ctx.tables.문의.find(r=>r.건번호==='A')?.고객,상태:'진행',약속일:today,재주문일:'',안내자료:''}];
    return {ctx,leads:sales.build(ctx).filter(c=>c.id.startsWith('sales-lead-')&&!c.blocked&&c.ref)};
  };
  let {ctx,leads}=make();
  // 재연락해도 되는 손님이라고 사장님이 확인한 것
  if(consent){
    const ask=leads.flatMap(c=>c.choices||[]).find(c=>c.id==='consent');
    if(ask){doc.state={[ask.key]:ask.value};({ctx,leads}=make());}
  }
  if(handled){
    const {key,value}=leads.flatMap(c=>c.choices||[]).find(c=>c.id==='handled');
    doc.state={...doc.state,[key]:value};({ctx,leads}=make());
  }
  const brief=service.brief(ctx,doc,now),{rows}=service.view(ctx,doc,now).daily.ledger;
  return {rows,leads,notices,cards:brief.cards,shown:leads.filter(c=>!brief.takes(c)),on:kind=>brief.cards.find(c=>lineOf(c)===kind)};
}
const guest={ask:['수신','주차가 되나요?'],yes:['수신','네, 그대로 할게요.'],bye:['수신','네, 감사합니다!'],stop:['수신','죄송한데 취소할게요.']};

test('메일로 온 말은 주문이 어떤 처지여도 오늘 줄 어딘가에 하나로 서고, 답을 기다리는 견적은 말없이 잊히지 않는다',async()=>{
  const next={...base,id:X,version:2,count:2,amount:2000000},own=o=>[{...base,id:X,...o}],paid={version:1,paid:1000000,due:''},old={...base,id:X,expires:now-1};
  // wait는 답을 기다리는 견적, todo는 다시 보내거나 정할 것이 있는 주문, set은 이미 정해진 주문이다
  const states={
    open:{is:'wait',orders:own()},amend:{is:'wait',link:next,orders:own({confirmed:true,pending:next}),record:paid},
    amendNoCash:{is:'wait',link:next,orders:own({confirmed:true,pending:next})},amendOwed:{is:'wait',link:next,orders:own({confirmed:true,pending:next}),record:{version:1,paid:0,due:today}},
    amendOver:{is:'todo',link:{...next,expires:now-1},orders:own({confirmed:true,pending:{...next,expires:now-1}}),record:paid},amendAgain:{is:'todo',link:next,orders:own({confirmed:true,pending:{...next,change:'더 크게요'}}),record:paid},
    change:{is:'todo',orders:own({change:'더 크게요'})},newer:{is:'todo',orders:own({version:2,serial:2,issuedAt:now})},over:{is:'todo',link:old,orders:[old]},
    booked:{is:'set',orders:own({confirmed:true}),record:paid},unpaid:{is:'set',orders:own({confirmed:true})},
    done:{is:'set',orders:own({confirmed:true}),record:{...paid,delivered:true,done:'2026-12-21'}},off:{is:'set',orders:own({cancelled:true,cancelledAt:now-day})},gone:{is:'set',orders:[]}};
  // 마지막에 온 글이 torn은 첨부가 있어서, empty는 앞사람 글 아래에만 적어서 앱이 읽지 못한 것이고, other는 다른 주소에서 온 것이다.
  // table은 손으로 적은 문의표의 다른 손님이 같은 건번호를 쓰는 것, muted는 같은 메일을 견적 비서가 맡은 것이다
  const row=(방향,날짜,내용,동의)=>({문의번호:날짜,고객:'다른 손님',날짜,방향,내용,동의,건번호:'A'}),asked=['수신','2026-12-10','단체로도 되나요?'];
  const twists={plain:{},promise:{promise:true},fresh:{fresh:true},consent:{consent:true},hand:{hand:now-5*day},torn:{},empty:{},other:{},muted:{muted:true},
    table:{table:[row('발신','2026-12-09','안내해 드렸습니다.',''),row(...asked,'')]},tableYes:{table:[row(...asked,'예'),row('발신','2026-12-11','견적을 보내 드렸습니다.','예')]}};
  const kinds=['x','note',...Object.keys(guest)],talks=[1,2,3].flatMap(n=>cross(...Array(n).fill(kinds))).filter(t=>t.includes('x')&&t.some(k=>guest[k]));
  const odds=['torn','empty','other','table','tableYes','muted'],seen=await sweep(cross(talks,Object.keys(states),Object.keys(twists)),(talk,state,twist)=>{
    if(odds.includes(twist)&&talk.length>2&&talk.some(k=>k==='yes'||k==='stop'))return null;
    const {is,link=base,orders,record}=states[state],at=talk.findLastIndex(k=>guest[k]),theirs=!!guest[talk.at(-1)];
    // 있을 수 없는 처지: 다른 주소는 앞에 온 글이 있을 때만 둘째 주소이고, 새로 만든 견적을 만들기 전에 보냈다고 적을 수 없다
    if(twist==='other'&&talk.filter(k=>guest[k]).length<2||twist==='hand'&&state==='newer')return null;
    const mails=talk.map((k,i)=>k==='x'?['발신','견적입니다. '+makeLink({...link,id:X})]:k==='note'?['발신','확인해서 알려 드리겠습니다.']:
      [guest[k][0],twist==='empty'&&i===at?'\n\n보낸 사람: 가게\n견적입니다.\n'+guest[k][1]:guest[k][1],twist==='other'&&i===at?'second':'']);
    const s=mailbox({talk:mails,orders,records:record?{[X]:{...record}}:{},...twists[twist],file:i=>twist==='torn'&&i===at?'Content-Disposition: attachment; filename="a.jpg"':''});
    // 문의 줄이 서지 않는 대화(odd)는 기다리는 주문이 있으면 그 주문이, 없으면 자료의 안내가 말한다. 견적 비서가 맡은 대화는 그쪽 줄이 있다
    const odd=odds.includes(twist),other=c=>c.title.includes('다른 손님'),mine=s.shown.filter(c=>!other(c)&&twist!=='muted');
    const r=s.rows[0],heard=s.on('reply'),quiet=s.on('quiet'),thanks=theirs&&talk.slice(talk.findLastIndex(k=>!guest[k])+1).every(k=>k==='bye');
    if(twists[twist].table&&!s.shown.some(other))return '문의표의 다른 손님이 사라짐';
    if(is==='wait'&&s.on('send'))return '메일로 보낸 견적을 아직 안 보냈다고 함';
    if(is==='wait'&&theirs&&!heard)return '기다리던 답이 왔는데 주문이 말하지 않음';
    if(is!=='wait'&&heard)return '기다리지 않는 주문에 답이 왔다고 함';
    if(heard&&!theirs)return '우리가 이미 답한 말을 온 답이라고 함';
    // 끝난 주문에 끝나기 전 온 글은 이미 지나간 말이다
    if(theirs&&!heard&&!mine.length&&!(thanks&&is==='set')&&!(['done','off'].includes(state)&&twist!=='fresh')&&!(odd&&(twist==='muted'||s.notices.length)))return '온 말이 오늘 줄에 없음';
    if(mine.length>1||heard&&mine.length&&twist!=='promise')return '온 말 하나가 두 줄로 섬';
    if(thanks&&is==='set'&&twist!=='promise'&&mine.length)return '인사 한마디로 줄이 섬';
    // 답을 기다리는 견적은 사흘이 지나면 다시 연락하거나, 연락해도 되는지 묻는다. 바꾼 조건은 문의 줄이 없으면 답할 기한이 지날 때 다시 묻는다
    if(!theirs&&is==='wait'&&twist!=='fresh'&&!quiet&&!mine.some(c=>c.remind)&&!(twist==='promise'&&mine.length)&&!(odd&&state!=='open')&&!(quits(talk)&&!odd))return '답을 기다리는 견적이 말없이 잊힘';
    if(quiet&&mine.some(c=>c.remind))return '같은 견적을 두 줄에서 재촉함';
    if(quiet&&r.draft&&twist!=='consent')return '동의를 확인하지 않은 손님에게 재촉할 글을 냄';
    return twist==='promise'&&!quits(talk)&&!mine.some(c=>c.detail.includes('약속한 연락일'))?'약속한 연락이 보이지 않음':'';
  });
  assert.ok(seen>9000,'본 처지 '+seen);
});

test('한 대화에 견적이 둘이어도 온 말은 하나로 서고, 어느 견적의 답인지 모르면 모른다고 말한다',async()=>{
  const x={...base,id:X},y={...base,id:Y,item:'편집'},over={expires:now-1},link=(o,s)=>makeLink({...o,...(s==='over'?over:{})}),paid={version:1,paid:1000000,due:''};
  const say=(xs,ys)=>({x:['발신','견적입니다. '+link(x,xs)],y:['발신','견적입니다. '+link(y,ys)],both:['발신','1안 '+link(x,xs)+'\n2안 '+link(y,ys)],note:['발신','확인해서 알려 드리겠습니다.'],...guest}),plain=say();
  const states={open:{},over,booked:{confirmed:true},off:{cancelled:true,cancelledAt:now-day},gone:null},talks=[2,3].flatMap(n=>cross(...Array(n).fill(Object.keys(plain)))).filter(t=>t.some(k=>guest[k])&&['x','y'].every(k=>t.includes(k)||t.includes('both')));
  const seen=await sweep(cross(talks,Object.keys(states),Object.keys(states)),(talk,xs,ys)=>{
    const put=(o,s)=>states[s]?[{...o,...states[s]}]:[],orders=[...put(x,xs),...put(y,ys)],theirs=!!guest[talk.at(-1)];
    const s=mailbox({talk:talk.map(k=>say(xs,ys)[k]),orders,records:Object.fromEntries(orders.filter(o=>o.confirmed).map(o=>[o.id,{...paid}]))}),live=[xs,ys].filter(k=>k==='open').length,heard=s.rows.filter(r=>r.shared);
    if(theirs&&live&&heard.length!==live)return '답을 기다리는 견적 '+live+'건 가운데 '+heard.length+'건만 답이 왔다고 함';
    if(theirs&&heard.length&&s.shown.length)return '온 말 하나가 두 줄로 섬';
    const thanks=talk.slice(talk.findLastIndex(k=>!guest[k])+1).every(k=>k==='bye')&&![xs,ys].includes('over');
    if(theirs&&!live&&!thanks&&!(xs==='off'&&ys==='off')&&!s.shown.length)return '온 말이 오늘 줄에 없음';
    if(!theirs&&heard.length)return '우리가 이미 답한 말을 온 답이라고 함';
    if(heard.some(r=>r.shared!==2))return '어느 견적의 답인지 모른다는 말이 틀림';
    return !theirs&&live&&!quits(talk)&&!s.shown.some(c=>c.remind)?'답을 기다리는 견적이 말없이 잊힘':'';
  });
  assert.ok(seen>1000,'본 처지 '+seen);
});

test('같은 견적을 두 대화에 보냈으면 안 보냈다고 하지 않고, 어느 쪽에서 답이 와도 놓치지 않는다',async()=>{
  const x={...base,id:X},send=['발신','견적입니다. '+makeLink(x)];
  await sweep(cross(['',...Object.keys(guest)],['',...Object.keys(guest)],[false,true]),(a,b,fresh)=>{
    const talk=[send,send,...(a?[guest[a]]:[]),...(b?[guest[b]]:[])],refs=['A','B',...(a?['A']:[]),...(b?['B']:[])];
    const s=mailbox({talk,refs,orders:[x],fresh}),r=s.rows[0];
    if(r.step==='unsent')return '두 번이나 보낸 견적을 아직 안 보냈다고 함';
    if((a||b)&&r.step!=='heard')return '온 답이 오늘 줄에 없음';
    return !a&&!b&&r.step!==(fresh?'wait':'quiet')?'답을 기다리는 견적이 말없이 잊힘':'';
  });
  // 어느 대화에서든 연락을 마다했으면, 다른 대화에 나중에 보낸 같은 견적으로도 재촉하지 않는다
  for(const refs of [['A','A','B'],['B','B','A']]){
    const [r]=mailbox({talk:[['수신','앞으로 연락하지 마세요.'],send,send],refs,orders:[x]}).rows;
    assert.deepEqual([r.step,r.pending,r.draft],['wait',false,''],refs.join());
  }
  // 마다한 대화에 자동 회신이 섞여 문의 줄이 서지 않아도 그 말은 안다
  const stop=['수신','앞으로 연락하지 마세요.'],one=o=>mailbox({orders:[x],...o}).rows[0],quiet=o=>{const r=one(o);return [r.step,r.pending,r.draft];};
  assert.deepEqual(quiet({talk:[send,stop,['발신','알겠습니다.'],['수신','부재 중입니다.'],send],refs:['A','A','A','A','B'],file:i=>i===3?'Auto-Submitted: auto-replied':''}),['wait',false,'']);
  // 문의표에 재연락 동의를 「아니오」로 적은 손님이면, 같은 견적을 메일로 보낸 다른 대화에서도 재촉하지 않는다
  const sheet=동의=>[{문의번호:'1',고객:'g',날짜:'2026-12-12',방향:'수신',내용:'견적 부탁드립니다.',동의,건번호:'A'}];
  assert.deepEqual(['아니오',''].map(x=>quiet({talk:[send,['수신','견적 부탁드립니다.'],send],refs:['A','B','B'],table:sheet(x),consent:true})[0]),['wait','quiet']);
  // 앞서 보낸 대화에 오늘 다시 보냈으면 오늘부터 기다린다. 다른 대화에 보낸 때로 재촉하지 않는다
  assert.deepEqual(quiet({talk:[send,send,send],refs:['A','B','A'],fresh:true}),['wait',false,'']);
});
test('주고받은 글이 길게 딸려 온 메일도 읽고, 끝내 읽지 못한 메일이 섞인 대화는 남은 글만 보고 판단하지 않는다',()=>{
  const long='\n\n보낸 사람 : 손님\n'+'> 앞서 주고받은 글입니다.\n'.repeat(1500),ask=['수신','케이크 가능할까요?'],said=(talk,orders=[])=>mailbox({talk,orders}).leads.map(c=>c.title);
  assert.ok(long.length>16000);
  assert.deepEqual(said([ask,['발신','네, 가능합니다.'+long],['수신','그럼 예약은 어떻게 하나요?'+long]]).length,1,'딸려 온 글이 길어도 손님이 새로 물은 것을 안다');
  assert.deepEqual(said([ask,['발신','네, 가능합니다. '+'안내 드립니다. '.repeat(2200)]]),[],'답장을 읽지 못했는데 답하지 않았다고 하지 않는다');
  const x={...base,id:X},send=['발신','견적입니다. '+makeLink(x)];
  assert.equal(mailbox({talk:[ask,send,['수신','네, 이대로 할게요. '+'잘 부탁드립니다. '.repeat(2200)]],orders:[x]}).rows[0].step,'heard','읽지 못한 답도 답이 온 것이다');
});
test('나에게도 함께 보낸 우리 메일은 손님의 답으로 세지 않고, 보낸 편지함에 잘못 넣은 손님의 답은 놓치지 않는다',()=>{
  const x={...base,id:X},send=['발신','견적입니다. '+makeLink(x)],step=(talk,mark)=>mailbox({talk,orders:[x],mark}).rows[0].step;
  assert.equal(step([send,['수신',send[1],'shop']],()=>0),'quiet','견적을 보낸 메일의 사본');
  assert.equal(step([send,['발신','시안도 보내 드립니다.'],['수신','시안도 보내 드립니다.','shop']],i=>Math.min(i,1)),'quiet','뒤에 이어 보낸 메일의 사본');
  assert.equal(step([send,['수신',guest.yes[1]],['발신',guest.yes[1],'guest']],i=>Math.min(i,1)),'heard','손님의 답을 두 폴더에 모두 넣은 것');
  // 손님이 답에 견적 주소를 붙여 넣어도 손님이 쓴 글이다. 견적 주소를 먼저 보낸 쪽이 우리다
  const paste='이 견적 취소해 주세요. '+makeLink(x);
  assert.equal(step([send,['수신',paste],['발신',paste,'guest']],i=>Math.min(i,1)),'heard','견적 주소를 붙인 답을 두 폴더에 모두 넣은 것');
  assert.equal(step([send,['수신',send[1],'shop'],['수신',paste],['발신',paste,'guest']],i=>i<2?0:2),'heard','견적과 답을 모두 두 폴더에 넣은 것');
  assert.equal(step([send,guest.yes],i=>i),'heard');
});

test('문의 줄이 서지 않는 대화로 보낸 견적도, 이미 한 번 더 연락했거나 처리했다고 적었으면 또 재촉하지 않는다',()=>{
  // 손으로 적은 문의표가 메일과 같은 건번호를 쓰면 문의를 메일로 판단하지 않는다. 견적은 19일에 보냈다
  const x={...base,id:X},send=['발신','견적입니다. '+makeLink(x)],nudge='보내드린 견적을 확인하셨을까요?',said=(n,날짜,방향,내용)=>({문의번호:'T'+n,고객:'김하나',날짜,방향,내용,동의:'예',건번호:'A'});
  const ask=said(1,'2026-12-15','수신','촬영 되나요?'),step=(table,more={})=>mailbox({talk:[send],orders:[x],table,...more}).rows[0].step;
  assert.equal(step([ask,said(2,'2026-12-19','발신','견적을 보냈습니다.')]),'quiet');
  assert.equal(step([ask,said(2,'2026-12-20','발신',nudge)]),'wait','표에 한 번 더 연락했다고 적은 것');
  assert.equal(step([ask,said(2,'2026-12-18','발신',nudge)]),'quiet','견적을 보내기 전의 연락은 이 견적을 재촉한 것이 아니다');
  assert.equal(step([ask,said(2,'2026-12-19','발신','다시 연락드립니다. 말씀하신 견적을 보냈습니다.')]),'quiet','견적을 보낸 날의 연락은 견적을 알리는 말일 수 있다');
  assert.equal(step([ask,said(2,'2026-12-19','발신','견적을 보냈습니다.')],{handled:true}),'wait','다시 연락할 일을 처리했다고 적은 것');
  assert.equal(step([ask],{talk:[send,['발신',nudge]]}),'wait','메일로 한 번 더 연락한 것');
  assert.equal(step([ask],{talk:[['발신',nudge],send]}),'quiet');
});
test('「다시 연락드립니다」로 시작한 첫 견적은 재촉으로 세지 않고, 같은 견적을 다시 적어 보낸 글은 재촉으로 센다',()=>{
  const x={...base,id:X},y={...base,id:Y},open=o=>['발신','다시 연락드립니다. 말씀하신 견적 보내드려요. '+makeLink(o)],asked=['수신','촬영 되나요?'];
  const step=(talk,orders,more={})=>mailbox({talk,orders,consent:true,...more}).rows.map(r=>r.step);
  for(const more of [{},{hand:true}]){
    assert.deepEqual(step([asked,open(x)],[x],more),['quiet']);
    assert.deepEqual(step([asked,open(x),open(x)],[x],more),['wait'],'같은 견적을 다시 보내며 한 번 더 연락한 것');
    assert.deepEqual(step([asked,open(x),open(y)],[x,y],more),['quiet','quiet'],'다른 견적을 보낸 글이 앞 견적의 재촉은 아니다');
    // 재촉한 뒤에 조건을 바꿔 새로 보냈거나 다른 견적을 더 보냈으면, 새 견적은 아직 재촉하지 않은 것이다
    const again=['발신','보내드린 견적을 확인하셨을까요?'],next={...x,version:2,price:900000,amount:900000};
    assert.deepEqual(step([asked,open(x),again,['발신','조건을 바꿔 보내드려요. '+makeLink(next)]],[next],more),['quiet']);
    assert.deepEqual(step([asked,open(x),again,['발신','조건을 바꿔 보내드려요. '+makeLink(next)],again],[next],more),['wait']);
    assert.deepEqual(step([asked,open(x),again,open(y)],[x,y],more),['wait','quiet']);
  }
});

test('재촉한 적 없는 견적은 우리 글이 「다시 연락드립니다」로 시작해도 잊히지 않고, 정말 한 번 더 연락한 뒤에는 조용하다',async()=>{
  const x={...base,id:X,issuedAt:now-30*day,expires:now+9*day},say={quote:['발신','다시 연락드립니다. 말씀하신 견적입니다. '+makeLink(x)],ask:['수신','혹시 할인도 가능할까요?'],tell:['수신','네, 4명이에요.'],thanks:['수신','네, 감사합니다!'],think:['수신','검토해 보고 연락드릴게요.'],
    hold:['발신','확인하고 다시 연락드리겠습니다.'],reply:['발신','다시 연락드립니다. 네, 가능합니다.'],more:['발신','참고하실 사진이 있어 한 번 더 연락드려요.'],fix:['발신','날짜가 잘못 적혀 다시 연락드립니다.'],nudge:['발신','견적 건으로 다시 연락드립니다.'],check:['발신','보내드린 견적을 확인하셨을까요?']};
  // 앞 글 다음에 며칠 만에 무엇을 쓰는가. 손님의 답을 기다리다가 다른 날에 쓴 nudge와 check만 재촉이다
  const free=[['more',0],['fix',0],['fix',1],['nudge',1],['check',2],['ask',0],['tell',1],['thanks',0],['think',1]],answer=[['hold',0],['reply',0],['reply',1]],push=[['nudge',1],['check',2]];
  const next={ask:answer,tell:answer,hold:[['reply',1],['reply',2]],thanks:push,think:push},all=[];
  const grow=row=>{all.push(row);if(row.length<5)for(const [k,gap] of next[row.at(-1)[0]]||free)grow([...row,[k,row.at(-1)[1]+gap]]);};
  grow([['quote',0]]);grow([['ask',0],['quote',1]]);
  const seen=await sweep(cross(all.map(row=>[row]),[false,true]).map(([[row],consent])=>[row,consent]),(row,consent)=>{
    // 같은 날 똑같은 글은 한 통을 두 번 가져온 것으로 보므로, 물은 말은 저마다 다르게 적는다
    const s=mailbox({talk:row.map(([k],i)=>k==='ask'?['수신','혹시 '+['할인','주차','배송','포장','예약 변경'][i]+'도 가능할까요?']:say[k]),days:row.map(([,d])=>d),orders:[x],consent}),kinds=row.map(([k])=>k),theirs=kinds.findLastIndex(k=>say[k][0]==='수신');
    const shown=s.cards.length+s.shown.length>0;
    if(theirs===kinds.length-1)return s.rows[0].step==='heard'?'':'온 답을 모름';
    const nudged=kinds.slice(theirs+1).some(k=>k==='nudge'||k==='check');
    return nudged&&shown?'이미 재촉했는데 또 재촉하라고 함':!nudged&&!shown?'재촉한 적 없는 견적이 말없이 잊힘':'';
  });
  assert.ok(seen>3000,'본 처지 '+seen);
});

const input={item:'촬영',price:1000000,count:1,date:'2026-12-26',time:'14:00',terms:'',image:'',rush:false,rate:0,leadMinutes:null,source:'카톡',approved:true,checkedDifference:'',replace:false};
const runner=(doc,ctx)=>(cmd,value)=>service.handle({current:{ctx},doc,now,payload:{cmd,value,shop:service.view(ctx,doc,now).shop},guard(){},verify:async()=>{},save:async()=>{}});

test('바꿔 달라는 글에서 값을 틀리게 읽지 않고, 읽지 못한 값이 있으면 반드시 어느 칸인지 알린다',async()=>{
  const part={count:[['2개로 늘리고',2],['하나 더 추가하고',2],['1개 빼고'],['두 개 중에 하나만 하고'],['2개나 3개로 하고']],date:[['12월 27일로','2026-12-27'],['1월 3일로','2027-01-03'],['27일로'],['금요일로'],['다음 주로'],['내일로']],
    time:[['오후 4시로','16:00'],['저녁 7시로','19:00'],['4시로'],['3시 반으로'],['정오로'],['한 시간 늦게']],price:[['단가 90만원으로',900000],['단가 90만원이나 80만원으로'],['90만원으로'],['10% 할인해서'],['5만원 깎아서']]};
  const doc={},ctx={today,nowHHmm:'09:00',tables:{},state:{},canon:{pricing:'촬영 1,000,000원;편집 300,000원'}},run=runner(doc,ctx);
  await run('issue',input);
  const {id,version}=service.view(ctx,doc,now).orders[0],keys=Object.keys(part),read=text=>run('parse',{text,id,version});
  await sweep(cross(...keys.map(k=>[null,...part[k]]),['바꿔 주세요.','바꿔 주실 수 있나요?']).filter(r=>r.slice(0,4).some(Boolean)),async(...row)=>{
    const text=row.map(p=>Array.isArray(p)?p[0]:p).filter(Boolean).join(' '),{fields,unsure,unread}=await read(text);
    for(const [i,k] of keys.entries()){
      const [,value]=row[i]||[],got=fields[k];
      if(got!==undefined&&got!==value)return k+' 값을 '+got+'로 틀리게 읽음 「'+text+'」';
      if(row[i]&&got===undefined&&!(unsure&&unread.includes(k)))return k+' 값을 빠뜨리고 알리지 않음 「'+text+'」';
    }
    return Object.keys(fields).some(k=>!keys.includes(k))?'말하지 않은 것을 바꿈 「'+text+'」':'';
  });
  // 이 주문의 값이 아닌 말을 앞이나 뒤에 섞는다. 값을 못 넣을 수는 있어도 틀린 값을 넣지 않고, 못 넣었으면 견주어 보게 한다
  const real=[['2개로 늘려 주세요',{count:2}],['하나 더 추가할게요',{count:2}],['총 3개로 해 주세요',{count:3}],['12월 28일로 바꿔 주세요',{date:'2026-12-28'}],['오후 5시로 바꿔 주세요',{time:'17:00'}],['12월 28일 오후 5시로 옮겨 주세요',{date:'2026-12-28',time:'17:00'}],
    ['오후 2시에서 4시로 바꿔 주세요',{time:'16:00'}],['12월 26일에서 28일로 옮겨 주세요',{date:'2026-12-28'}],['단가 90만원으로 해 주세요',{price:900000}],['편집으로 바꿔 주세요',{item:'편집',price:300000}],['주차 되나요?',{}]];
  const noise=['포크 2개 챙겨 주세요','초는 3개로 부탁드려요','참고 사진 3장 보내요','4명이 갑니다','오후 4시에 전화 주세요','12월 20일에 입금했어요','12월 24일은 안 돼요','잔금은 12월 30일로 할게요','단가 3만원 넘으면 안 돼요','5만원 입금했어요',
    '편집본은 메일로 보내 주세요','토퍼 하나 더 추가해 주세요','1.5배로 크게 해 주세요','오후 3시로 예약했는데요','12월 25일로 알고 있어요','3개로는 어려울까요','오후 1시부터 3시까지 자리에 없어요','2~3개쯤 생각 중이에요','010 2345 6789로 연락 주세요','풍선은 총 4개로 해 주세요','아이 생일이 12월 27일이라서요','오후 3:25'];
  await sweep(cross(real,noise,['. ',' ','\n',', '],[false,true]),async([said,want],other,gap,first)=>{
    // 보낸 시각은 제 줄에 홀로 적힌다. 말끝에 이어 적은 시각은 손님이 바라는 시각일 수 있다
    if(other==='오후 3:25'&&gap!=='\n')return null;
    const {fields,unsure}=await read(first?other+gap+said:said+gap+other),keys=Object.keys(want);
    if(Object.keys(fields).some(k=>fields[k]!==want[k]))return '손님이 말하지 않은 값을 넣음';
    return !unsure&&(keys.some(k=>!(k in fields))||!keys.length)?'읽지 못하고 알리지 않음':'';
  });
});

test('업무 폴더를 어떤 차례로 잇고 끊고 옮겨도 주문은 적은 가게에 그대로 있고, 안 보이는 것은 있다고 알린다',async()=>{
  const ctx={today,nowHHmm:'09:00',tables:{},state:{},canon:{}},order=n=>({...base,id:n.toString(16).padStart(16,'0')}),shop=(...orders)=>({orders,rules:[],daily:{}});
  const past=Array.from({length:125},(_,i)=>({...order(i+10),confirmed:true})),full=flow.pack({...shop(...past),daily:{records:Object.fromEntries(past.map(o=>[o.id,{version:1,paid:1000000,delivered:true,done:'2026-12-20'}]))}});
  assert.ok(full.packed,'주문이 많은 가게는 접어 둔다');
  // 새로 시작한 것, 옛 판이 폴더 없이 적은 주문과 폴더에 적은 주문을 함께 남긴 것, 주문이 많아 접어 둔 것
  const starts={새로:()=>({studio:{version:2,lessons:[],shops:{}}}),옛판:()=>({folder:{stamp:'A'},studio:{version:2,lessons:[],shops:{unlinked:shop(order(1)),A:shop(order(2))}}}),
    많음:()=>({folder:{stamp:'A'},studio:{version:3,lessons:[],shops:{A:full}}})},homes={새로:[],옛판:[[order(1).id,'unlinked'],[order(2).id,'A']],많음:past.map(o=>[o.id,'A'])};
  const moves=['issue','A','B','off','bring'];
  const seen=await sweep(cross(Object.keys(starts),moves,moves,moves,[...moves,'']),async(start,...steps)=>{
    // 접어 둔 가게는 펴고 접는 데 오래 걸려 세 걸음까지만 본다
    if((start==='많음')!==!steps[3])return null;
    // 있어야 할 자리: 폴더 없이 쓰다가 처음 이은 빈 폴더로만 저절로 옮겨 가고, 끊으면 쓰던 가게를 그대로 본다. 빈 가게에서는 다른 자리의 것을 옮겨 올 수 있다
    const doc=starts[start](),run=runner(doc,ctx),home=new Map(homes[start]),at=place=>[...home].filter(([,p])=>p===place).map(([id])=>id),move=(from,to)=>{for(const id of at(from))home.set(id,to);};
    let folder=!!doc.folder,place=folder?'A':'unlinked';
    for(const step of steps.filter(Boolean)){
      if(step==='issue')home.set(readLink((await run('issue',{...input,date:'2026-12-28'})).link).id,place);
      else if(step==='off'){
        service.leave(doc);doc.folder=null;
        if(folder&&at('unlinked').length)place='unlinked';
        folder=false;
      }else if(step==='bring'){
        const [other]=service.view(ctx,doc,now).elsewhere,here=at(place).length,from=other&&['unlinked','A','B'].find(p=>p!==place&&at(p).length===other.count);
        if(!other)continue;
        if(other.bring!==!here)return '옮겨 올 수 있다는 말이 틀림';
        const moved=await run('bring',{key:other.key,approved:true}).then(()=>true,()=>false);
        if(moved!==!here)return here?'적던 주문이 있는데 다른 자리의 것을 덮어씀':'빈 가게로 옮기지 못함';
        if(moved)move(from,place);
      }else{
        const left=at(place).length,stay=place!==step&&!(place==='unlinked'&&!at(step).length),said=service.adopt(doc,{stamp:step});
        if(place==='unlinked'&&!at(step).length)move('unlinked',step);
        if(said!==(stay?left:0))return '두고 온 주문이 '+(stay?left:0)+'건인데 '+said+'건이라고 함';
        place=step;folder=true;
      }
    }
    const {orders,elsewhere}=service.view(ctx,doc,now),away=elsewhere.reduce((n,s)=>n+s.count,0),shown=orders.map(o=>o.id).sort().join();
    if(shown!==at(place).sort().join())return '보일 주문 '+at(place).length+'건 대신 '+orders.length+'건이 보임';
    return orders.length+away!==home.size?home.size+'건을 적었는데 보이는 것 '+orders.length+'건, 다른 자리 '+away+'건':'';
  });
  assert.equal(seen,1375);
});
