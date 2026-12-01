'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const ck=require('../src/office-bizplan-check.cjs');
const {createSolioBizplan,classify}=require('../src/solio-bizplan.cjs');
const {createBizplanServer,fit}=require('../src/solio-bizplan-server.cjs');

const PLAN=['# 지금까지 한 일','2025년 9월부터 온라인으로 팔아 왔습니다. 단골 손님 300명이 매달 다시 삽니다.','홈페이지에서 주문합니다. 휴대폰에서 바로 주문할 수 있습니다.','# 3년 뒤','3년 뒤 매출 5억 원을 목표로 합니다.'].join('\n');
const answers={
  notes:{notes:[
    {kind:'mismatch',para:1,quote:'단골 손님 300명이 매달 다시 삽니다.',why:'영수증의 다시 산 손님과 다릅니다.',evidence:'10월,112명',source:1,fix:'10월에 다시 산 손님은 112명입니다.'},
    {kind:'unsupported',para:2,quote:'휴대폰에서 바로 주문할 수 있습니다.',why:'근거가 없습니다.',evidence:'',source:0,fix:''},
  ]},
  items:{items:[
    {item:'성장 전략',secs:[2],thin:true,why:'새 손님을 어디서 만날지가 빠졌습니다.',asks:[{q:'첫해에 새 손님을 어디서 만나나요?',opts:[{label:'인스타그램',sentence:'첫해에는 인스타그램에서 새 손님을 만납니다.'},{label:'지인 소개',sentence:'첫해에는 지인 소개로 새 손님을 만납니다.'}]}]},
    {item:'문제 인식',secs:[1],thin:false,why:'',asks:[]},
  ]},
};
const scoreAnswer=schema=>({scores:schema.properties.scores.items.properties.crit.enum.map((crit,i)=>({crit,score:i%3===0?1:2,strong:false,why:'근거가 있습니다.',para:0,quote:''})),line:'좋습니다.',reacts:[]});
const answerFor=(prompt,schema)=>schema.properties.scores?scoreAnswer(schema):schema.properties.notes?answers.notes:answers.items;
const code=c=>Object.assign(new Error(c),{code:c});

function fakeServer({left=3,failTurns=false}={}){
  const calls=[];let used=3-left;
  const free=()=>({limit:3,used,left:3-used});
  return {calls,used:()=>used,
    status:async()=>({free:free(),ready:true,maxChars:50000}),
    start:async chars=>{calls.push(['start',chars]);if(used>=3)throw code('FREE_USED_UP');return {ticket:'ticket-1',free:free()};},
    turn:async(ticket,prompt,schema)=>{calls.push(['turn',schema.properties.scores?'judge':schema.properties.notes?'notes':'items']);if(failTurns)throw code('PROVIDER');return {value:answerFor(prompt,schema),model:'claude-opus-5-5'};},
    finish:async(ticket,ok)=>{calls.push(['finish',ok]);if(ok)used++;return {counted:ok,free:free()};},
  };
}
const roots=[];
test.after(async()=>{for(const r of roots)await fs.rm(r,{recursive:true,force:true});});
async function setup(opts={}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'solio-bizplan-'));roots.push(root);
  const docs=path.join(root,'docs'),userData=path.join(root,'ud');
  await fs.mkdir(docs,{recursive:true});
  const plan=path.join(docs,'그래놀라_사업계획서.md'),data=path.join(docs,'영수증.csv'),hwp=path.join(docs,'계획서.hwp');
  await fs.writeFile(plan,opts.plan||PLAN);
  await fs.writeFile(data,'월,다시 산 손님\n10월,112명\n누적 손님,300명\n2025년 매출,3억 2천만 원\n');
  await fs.writeFile(hwp,'HWP');
  const server=fakeServer(opts);
  const a={synk_user_id:'11111111-1111-4111-8111-111111111111'};
  let picked=[plan,data];const changes=[],opened=[],revealed=[];
  const s=createSolioBizplan({userData,server,current:()=>a,changed:()=>changes.push(1),pick:async()=>picked,openPath:async p=>{opened.push(p);return '';},reveal:async p=>{revealed.push(p);return {ok:true};}});
  // 일꾼 서버가 바쁘면 심사 한 번(가짜 차례 넷)도 몇 초 걸린다. 1분까지 기다린다
  const idle=async()=>{const end=Date.now()+60000;while(Date.now()<end){const v=await s.snapshot(a);if(!v.busy)return v;await new Promise(r=>setTimeout(r,20));}throw new Error('심사가 끝나지 않음');};
  return {root,docs,plan,data,hwp,server,a,s,idle,setPick:p=>{picked=p;},opened,revealed};
}

test('놓은 파일 가르기: .docx가 계획서, 읽는 나머지는 회사 자료, 한글 · PDF는 따로', () => {
  // 절대 경로만 받는다. Windows와 Linux 모두에서 절대인 자리로 시험한다
  const d=path.resolve(os.tmpdir(),'a'),at=n=>path.join(d,n);
  const c=classify([at('장부.xlsx'),at('계획.md'),at('계획.docx'),at('옛.hwp'),at('소개.pdf'),at('그림.png'),'상대경로.docx']);
  assert.equal(c.plan,at('계획.docx'));
  assert.deepEqual(c.data,[at('장부.xlsx'),at('계획.md')]);
  assert.deepEqual(c.locked,[at('옛.hwp'),at('소개.pdf')]);
  assert.deepEqual(c.other,[at('그림.png')]);
  assert.equal(classify([at('옛.hwp')]).plan,null);
});

test('한글 파일만 놓으면 보내지 않고 알리며 무료 횟수도 쓰지 않는다', async () => {
  const t=await setup();
  const r=await t.s.act(t.a,'drop',{paths:[t.hwp]});
  assert.deepEqual(r,{ok:false,code:'PLAN_LOCKED'});
  const v=await t.s.snapshot(t.a);
  assert.deepEqual(v.notice,{code:'PLAN_LOCKED',names:['계획서.hwp']});
  assert.equal(v.pending,null);
  assert.equal(t.server.calls.length,0);
  assert.equal(t.server.used(),0);
});

test('동의는 처음 한 번: 첫 놓기는 묻고, 동의하면 심사하고, 다음 놓기는 묻지 않고 바로 심사한다', async () => {
  const t=await setup();
  const first=await t.s.act(t.a,'pick');
  assert.deepEqual(first,{ok:true,ask:'consent'});
  let v=await t.s.snapshot(t.a);
  assert.equal(v.consent,null);
  assert.equal(v.pending.plan.name,'그래놀라_사업계획서.md');
  assert.equal(v.pending.plan.chars,PLAN.split('\n').join('').length);
  assert.deepEqual(v.pending.data.map(d=>d.name),['영수증.csv']);
  assert.equal(t.server.calls.length,0,'동의 전에는 아무것도 보내지 않는다');
  assert.deepEqual(await t.s.act(t.a,'consent'),{ok:true});
  v=await t.idle();
  assert.ok(Number.isFinite(v.consent.at));
  assert.equal(v.notice,null);
  assert.equal(v.view.read.status,'ok');
  assert.ok(v.view.scores.judges.length===2&&v.view.scores.judges.every(j=>j.status==='ok'),'Claude 심사위원 둘');
  assert.deepEqual(v.view.scores.judges.map(j=>j.id),['opus','sonnet'],'다른 회사 심사위원(Sol)은 앉지 않는다');
  assert.deepEqual(t.server.calls.filter(c=>c[0]!=='turn'),[['start',v.pending?0:PLAN.split('\n').join('').length],['finish',true]]);
  assert.deepEqual(v.free,{limit:3,used:1,left:2});
  // 다음 놓기는 묻지 않는다
  t.server.calls.length=0;
  const again=await t.s.act(t.a,'drop',{paths:[t.plan]});
  assert.deepEqual(again,{ok:true});
  await t.idle();
  assert.equal(t.server.calls[0][0],'start');
  assert.equal(t.server.used(),2);
  // 동의를 거두면 다시 묻는다
  assert.deepEqual(await t.s.act(t.a,'revoke'),{ok:true});
  assert.equal((await t.s.snapshot(t.a)).consent,null);
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true,ask:'consent'});
});

test('심사가 실패하면 서버에 실패로 닫아 횟수를 쓰지 않는다', async () => {
  const t=await setup({failTurns:true});
  await t.s.act(t.a,'pick');
  await t.s.act(t.a,'consent');
  const v=await t.idle();
  assert.equal(v.view.read.status,'failed');
  assert.deepEqual(t.server.calls.at(-1),['finish',false]);
  assert.equal(t.server.used(),0);
  assert.ok(v.notice&&v.notice.code);
});

test('5만 자를 넘는 계획서는 서버에 묻지 않고 알린다', async () => {
  const long=['# 긴 계획서',...Array.from({length:30},(_,i)=>'가'.repeat(1800)+i)].join('\n');
  const t=await setup({plan:long});
  await t.s.act(t.a,'revoke');
  const r=await t.s.act(t.a,'drop',{paths:[t.plan]});
  assert.deepEqual(r,{ok:false,code:'FREE_TOO_LONG'});
  const v=await t.s.snapshot(t.a);
  assert.ok(v.notice.chars>50000);
  assert.equal(t.server.calls.length,0);
});

test('무료를 다 썼으면 서버의 정해진 실패를 알리고 심사하지 않는다', async () => {
  const t=await setup({left:0});
  await t.s.act(t.a,'pick');
  const r=await t.s.act(t.a,'consent');
  assert.deepEqual(r,{ok:false,code:'FREE_USED_UP'});
  const v=await t.s.snapshot(t.a);
  assert.equal(v.busy,null);
  assert.deepEqual(v.notice,{code:'FREE_USED_UP'});
  assert.equal(v.view.read,null);
});

test('받기: 추천대로 고친 새 파일을 원본 옆에 만들고 원본은 그대로, AI는 다시 부르지 않는다', async () => {
  const t=await setup();
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  const before=await fs.readFile(t.plan,'utf8'),calls=t.server.calls.length;
  const r=await t.s.act(t.a,'save');
  assert.equal(r.ok,true);
  assert.match(r.name,/^그래놀라_사업계획서_솔리오고침_\d{8}-\d{4}\.md$/);
  assert.equal(await fs.readFile(t.plan,'utf8'),before);
  const out=await fs.readFile(path.join(t.docs,r.name),'utf8');
  assert.match(out,/10월에 다시 산 손님은 112명입니다\./);
  assert.doesNotMatch(out,/단골 손님 300명이 매달 다시 삽니다\./);
  assert.match(out,/휴대폰에서 바로 주문할 수 있습니다\./,'고칠 문장이 없는 메모는 사람이 정한다');
  assert.equal(t.server.calls.length,calls);
  const v=await t.s.snapshot(t.a);
  assert.equal(v.saved.name,r.name);
  assert.ok(v.saved.size>0);
  assert.equal(v.view.saved.name,r.name);
  assert.deepEqual(await t.s.act(t.a,'open'),{ok:true});
  assert.deepEqual(t.opened,[path.join(t.docs,r.name)]);
  // 고친 판으로 다시 심사받기는 받은 새 파일을 같은 길로 보낸다
  // 읽기 기록 이름은 초 단위다. 가짜 차례는 1초 안에 끝나므로 다음 초를 기다린다(실제 심사는 몇 분 걸린다)
  await new Promise(r=>setTimeout(r,1100));
  assert.deepEqual(await t.s.act(t.a,'rescore'),{ok:true});
  await t.idle();
  assert.equal((await t.s.snapshot(t.a)).view.read.plan.name,r.name);
});

test('서버 길 꼴: 받은 답에 글 길이와 개수를 다시 걸고, 서버 실패를 앱 code로 옮기며 토큰은 Bearer로만 보낸다', async () => {
  const schema={type:'object',properties:{notes:{type:'array',maxItems:1,items:{type:'object',properties:{why:{type:'string',maxLength:3}}}}}};
  assert.deepEqual(fit({notes:[{why:'abcdef',extra:1},{why:'x'}],junk:true},schema),{notes:[{why:'abc'}]});
  const seen=[];
  const respond=(status,body)=>async(url,init)=>{seen.push({url,init});return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});};
  let api=createBizplanServer({getAccessToken:async()=>'tok',fetcher:respond(403,{error:{code:'FREE_USED_UP',retryable:false}})});
  await assert.rejects(api.start(100),{code:'FREE_USED_UP'});
  assert.equal(seen[0].url,'https://workspace.synk.im/api/native/solio/bizplan-review');
  assert.equal(seen[0].init.headers.Authorization,'Bearer tok');
  assert.equal(seen[0].init.credentials,'omit');
  assert.equal(seen[0].init.redirect,'error');
  api=createBizplanServer({getAccessToken:async()=>'tok',fetcher:respond(401,{error:{code:'AUTH_REQUIRED',retryable:false}})});
  await assert.rejects(api.status(),{code:'LOGIN'});
  api=createBizplanServer({getAccessToken:async()=>null,fetcher:respond(200,{})});
  await assert.rejects(api.status(),{code:'LOGIN'});
  api=createBizplanServer({getAccessToken:async()=>'tok',fetcher:respond(200,{version:1,value:{notes:[{why:'abcdef'}]},model:'claude-opus-5-5'})});
  assert.deepEqual(await api.turn('t','prompt',schema),{value:{notes:[{why:'abc'}]},model:'claude-opus-5-5'});
  api=createBizplanServer({getAccessToken:async()=>'tok',fetcher:respond(502,{error:{code:'PROVIDER',retryable:true}})});
  await assert.rejects(api.turn('t','p',schema),{code:'PROVIDER'});
});
