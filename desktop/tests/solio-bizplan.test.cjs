'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const ck=require('../src/office-bizplan-check.cjs');
const {createSolioBizplan,classify}=require('../src/solio-bizplan.cjs');
const {createBizplanServer,fit}=require('../src/solio-bizplan-server.cjs');
const bizplan=require('../src/office-feature-bizplan.cjs');
const {makeHwpx}=require('./fixtures/bizplan-hwpx.cjs');
const {makeHwp}=require('./fixtures/bizplan-hwp.cjs');
const {koreanPlan,makePdf,line,ambiguousPlan}=require('./fixtures/bizplan-pdf.cjs');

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

/* 회사 서버(ee2a860f58)처럼 센다: 표가 첫 답을 돌려줄 때 무료 1번을 쓰고, 공급자 쪽 실패를 겪은 표를 앱이 실패로 닫을 때만 되돌린다.
   hold: 그 차례(0부터)부터는 답하지 않고 멈춤(abort)을 기다린다 */
function fakeServer({left=3,failTurns=false,hold=null,holdStart=false,netAfter=null,failAfter=null,dropFinish=0}={}){
  // failAfter: 그만큼 답한 뒤 공급자 쪽 실패(서버가 겪어 되돌릴 실패). dropFinish: 처음 그만큼의 닫기가 닿지 않는다(회사 판 교체)
  const calls=[];let used=3-left,answered=0,provider=false,counted=false;
  const free=()=>({limit:3,used,left:3-used});
  let hangFinish=false;
  return {calls,used:()=>used,setHold:v=>{hold=v;},setHangFinish:v=>{hangFinish=v;},
    status:async()=>({free:free(),ready:true,maxChars:50000}),
    start:async(chars,opts={})=>{
      calls.push(['start',chars]);
      // holdStart: 표를 여는 답이 오지 않는다. 멈추면(신호) 끊긴다
      if(holdStart)await new Promise((_,reject)=>{const stop=()=>reject(code('CANCELLED'));if(opts.signal?.aborted)stop();else opts.signal?.addEventListener('abort',stop,{once:true});});
      if(used>=3)throw code('FREE_USED_UP');answered=0;provider=false;counted=false;return {ticket:'ticket-1',free:free()};},
    turn:async(ticket,prompt,schema,opts={})=>{
      calls.push(['turn',schema.properties.scores?'judge':schema.properties.notes?'notes':'items']);
      if(failTurns){provider=true;throw code('PROVIDER');}
      // netAfter: 그만큼 답한 뒤 앱과 서버 사이가 끊긴다. 서버가 겪은 공급자 실패가 아니라 되돌리지 않는다
      if(netAfter!=null&&answered>=netAfter)throw code('NETWORK');
      if(failAfter!=null&&answered>=failAfter){provider=true;throw code('PROVIDER');}
      if(hold!=null&&answered>=hold)return new Promise((_,reject)=>{const stop=()=>reject(code('CANCELLED'));if(opts.signal?.aborted)stop();else opts.signal?.addEventListener('abort',stop,{once:true});});
      answered++;if(!counted){counted=true;used++;}
      return {value:answerFor(prompt,schema),model:'claude-opus-5-5'};
    },
    // 같은 표로 다시 불러도 처음 결과를 돌려준다(닫힌 표 8개까지, 회사 판 99)
    finish:async(ticket,ok)=>{calls.push(['finish',ok]);if(hangFinish)return new Promise(()=>{});if(dropFinish>0){dropFinish--;throw code('NETWORK');}if(!ok&&provider&&counted){counted=false;used--;}return {counted,free:free()};},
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
  let picked=[plan,data],who=a;const changes=[],opened=[],revealed=[];
  const s=createSolioBizplan({userData,server,current:()=>who,...(opts.now?{now:opts.now}:{}),changed:()=>changes.push(1),pick:async()=>picked,openPath:async p=>{opened.push(p);return '';},reveal:async p=>{revealed.push(p);return {ok:true};}});
  // 일꾼 서버가 바쁘면 심사 한 번(가짜 차례 넷)도 몇 초 걸린다. 1분까지 기다린다
  const idle=async()=>{const end=Date.now()+60000;while(Date.now()<end){const v=await s.snapshot(a);if(!v.busy)return v;await new Promise(r=>setTimeout(r,20));}throw new Error('심사가 끝나지 않음');};
  return {root,docs,plan,data,hwp,server,a,s,idle,userData,setPick:p=>{picked=p;},setWho:x=>{who=x;},opened,revealed};
}

test('원클릭은 계획서 한 개와 지원하는 회사 자료만 선택한다', () => {
  // 절대 경로만 받는다. Windows와 Linux 모두에서 절대인 자리로 시험한다
  const d=path.resolve(os.tmpdir(),'a'),at=n=>path.join(d,n);
  const c=classify([at('장부.xlsx'),at('계획.md'),at('계획.docx'),at('옛.hwp'),at('소개.pdf'),at('그림.png'),'상대경로.docx']);
  assert.equal(c.plan,at('계획.docx'));
  assert.deepEqual(c.data,[at('장부.xlsx'),at('계획.md')]);
  assert.deepEqual(c.locked,[]);
  assert.deepEqual(c.other,[at('옛.hwp'),at('소개.pdf'),at('그림.png')]);
  for(const ext of ['hwp','hwpx','pdf','PDF'])assert.equal(classify([at('계획.'+ext)]).plan,at('계획.'+ext));
  assert.deepEqual(classify([at('옛.docm')]).locked,[at('옛.docm')]);
});

test('깨진 HWP 파일은 로컬에서 판별하고 무료 심사를 시작하지 않는다', async () => {
  const t=await setup();
  const r=await t.s.act(t.a,'drop',{paths:[t.hwp]});
  assert.deepEqual(r,{ok:false,code:'HWP_INVALID'});
  const v=await t.s.snapshot(t.a);
  assert.deepEqual(v.notice,{code:'HWP_INVALID',names:['계획서.hwp']});
  assert.equal(v.pending,null);
  assert.equal(t.server.calls.length,0);
  assert.equal(t.server.used(),0);
});

test('HWPX 원클릭 선택, 동의, 추천 고침 저장과 재열기', async () => {
  const t=await setup(),file=path.join(t.docs,'사업계획서.HWPX');
  const original=makeHwpx(PLAN.split('\n'));
  await fs.writeFile(file,original);
  t.setPick([file,t.data]);
  assert.deepEqual(await t.s.act(t.a,'pick'),{ok:true,ask:'consent'});
  assert.equal(t.server.calls.length,0);
  await t.s.act(t.a,'consent');
  const v=await t.idle(),n=v.view.read.notes.find(note=>note.kind==='mismatch');
  assert.ok(n.canReplace);
  assert.equal(v.view.read.plan.canSaveCopy,true);
  const turns=t.server.calls.length;
  const saved=await t.s.act(t.a,'save');
  assert.equal(saved.ok,true);
  assert.equal(path.extname(saved.name),'.HWPX');
  assert.deepEqual(await fs.readFile(file),original);
  const result=await bizplan.readPlan(fs,path.join(t.docs,saved.name));
  const expected=PLAN.replace(n.quote,n.fix).split('\n');
  assert.deepEqual(result.paragraphs.map(p=>p.text),expected);
  assert.equal(t.server.calls.length,turns);
});

for(const [kind,build] of [['hwp',()=>makeHwp({paragraphs:PLAN.split('\n')})],['pdf',koreanPlan]]){
  test(kind+' 원클릭 읽기 및 원본 형식의 사본 저장 제한',async()=>{
    const t=await setup(),file=path.join(t.docs,'사업계획서.'+kind),original=build();
    await fs.writeFile(file,original);
    assert.deepEqual(await t.s.act(t.a,'drop',{paths:[file,t.data]}),{ok:true,ask:'consent'});
    assert.equal((await t.s.snapshot(t.a)).pending.plan.canSaveCopy,false);
    await t.s.act(t.a,'consent');
    const v=await t.idle();
    assert.equal(v.view.read.plan.kind,kind);
    assert.ok(['ok','partial'].includes(v.view.read.status));
    assert.equal(v.view.read.plan.canSaveCopy,false);
    assert.ok(v.view.read.notes.every(n=>!n.canReplace));
    assert.deepEqual(await t.s.act(t.a,'save'),{ok:false,code:'PLAN_READ_ONLY'});
    assert.deepEqual(await fs.readFile(file),original);
  });
}

test('새 파일을 확인하다 실패하면 이전 파일의 동의 대기도 취소한다',async()=>{
  const t=await setup(),scan=path.join(t.docs,'스캔.pdf');
  await fs.writeFile(scan,makePdf([[]],{scan:true}));
  await t.s.act(t.a,'pick');
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[scan]}),{ok:false,code:'PDF_SCANNED'});
  assert.deepEqual(await t.s.act(t.a,'consent'),{ok:false,code:'PLAN_MISSING'});
  assert.equal(t.server.calls.length,0);
});

test('원클릭은 심사 동의 전과 심사 후에 스캔 부록의 쪽 번호를 알려준다',async()=>{
  const t=await setup(),file=path.join(t.docs,'부록.pdf');
  await fs.writeFile(file,makePdf([[line('지역 서점의 주문을 받고 다음 날 배송하는 계획입니다.',40,440)],[]],{scan:1}));
  await t.s.act(t.a,'drop',{paths:[file]});
  const warnings=[{code:'PDF_PARTIAL_TEXT',pages:[2]}];
  const before=await t.s.snapshot(t.a);
  assert.deepEqual(before.pending.plan.warnings,warnings);
  assert.equal(before.view.list.plan,null);
  await t.s.act(t.a,'consent');
  const after=await t.idle();
  assert.deepEqual(after.view.list.plan.warnings,warnings);
  assert.deepEqual(after.view.read.plan.warnings,warnings);
});

test('표와 단이 모호한 PDF에서 안내한 쪽과 실제 글 조각의 위치를 심사 뒤에도 보존한다',async()=>{
  const t=await setup(),file=path.join(t.docs,'표 또는 단.pdf');
  await fs.writeFile(file,ambiguousPlan());
  assert.equal((await t.s.act(t.a,'drop',{paths:[file]})).ok,true);
  const warning=[{code:'PDF_LAYOUT_UNCERTAIN',pages:[1]}];
  assert.deepEqual((await t.s.snapshot(t.a)).pending.plan.warnings,warning);
  await t.s.act(t.a,'consent');
  const result=(await t.idle()).view.read;
  assert.deepEqual(result.plan.warnings,warning);
  const row=result.paragraphs.find(p=>p.pdfRow);
  assert.equal(row.pdfRow.page,1);
  assert.equal(row.inTable,false);
  assert.ok(Number.isFinite(row.pdfRow.y));
  assert.equal(row.text,row.pdfRow.cells.map(c=>c.text).join('\t'));
  assert.ok(row.pdfRow.cells.every(c=>Number.isFinite(c.x)));
});

test('한 PDF 셀 안에서 줄바꿈된 금액의 원래 조각과 좌표는 저장한 심사 기록에서도 유지한다',async()=>{
  const t=await setup(),file=path.join(t.docs,'금액.pdf');
  const lines=[line('예산 항목',35,745),line('금액',205,745),
    line('조사비',35,712),line('12,345,',205,712),line('678원',205,698)];
  await fs.writeFile(file,makePdf([lines],{grid:{xs:[20,190,400],ys:[765,730,685]}}));
  assert.equal((await t.s.act(t.a,'drop',{paths:[file]})).ok,true);
  await t.s.act(t.a,'consent');
  const read=(await t.idle()).view.read;
  const row=read.paragraphs.find(p=>p.text==='조사비\t12,345,678원');
  assert.ok(row?.inTable);
  assert.deepEqual(row.pdfRows,[
    {page:1,y:-712,cells:[{x:35,text:'조사비'},{x:205,text:'12,345,'}]},
    {page:1,y:-698,cells:[{x:205,text:'678원'}]},
  ]);
  assert.equal(row.pdfRow,undefined);
  assert.deepEqual(read.plan.warnings,[]);
});

test('동의 전 파일이 바뀌면 새 본문을 심사에 보내지 않는다',async()=>{
  const t=await setup(),file=path.join(t.docs,'계획.hwpx');
  await fs.writeFile(file,makeHwpx(['처음 본 계획입니다.']));
  await t.s.act(t.a,'drop',{paths:[file]});
  await fs.writeFile(file,makeHwpx(['다른 계획입니다.']));
  await t.s.act(t.a,'consent');
  const v=await t.idle();
  assert.equal(v.notice.code,'PLAN_CHANGED');
  assert.equal(t.server.used(),0);
  assert.equal(t.server.calls.filter(c=>c[0]==='turn').length,0);
});

test('PDF 심사가 조회 도중 끝나도 완료 상태와 같은 읽기 결과를 돌려준다',async testContext=>{
  const t=await setup(),file=path.join(t.docs,'계획.pdf');
  await fs.writeFile(file,koreanPlan());
  await t.s.act(t.a,'drop',{paths:[file]});
  const atTurn=Promise.withResolvers(),resumeTurn=Promise.withResolvers();
  const oldRead=Promise.withResolvers(),resumeRead=Promise.withResolvers();
  const turn=t.server.turn;
  testContext.mock.method(t.server,'turn',async(...args)=>{
    atTurn.resolve();await resumeTurn.promise;return turn(...args);
  });
  await t.s.act(t.a,'consent');
  await atTurn.promise;
  const view=bizplan.snapshot;
  let first=true;
  testContext.mock.method(bizplan,'snapshot',async args=>{
    const result=await view(args);
    if(first){first=false;oldRead.resolve();await resumeRead.promise;}
    return result;
  });
  const pending=t.s.snapshot(t.a);
  try{
    await oldRead.promise;
    resumeTurn.resolve();
    await t.idle();
  }finally{resumeTurn.resolve();resumeRead.resolve();}
  const done=await pending;
  assert.equal(done.busy,null);
  assert.equal(done.view.read.plan.kind,'pdf');
});

test('조회 도중 동의하고 심사를 열면 진행 정보와 최신 동의 시각을 함께 돌려준다',async testContext=>{
  const t=await setup();
  await t.s.act(t.a,'pick');
  await t.s.snapshot(t.a);
  const entered=Promise.withResolvers(),release=Promise.withResolvers(),hold=Promise.withResolvers();
  const view=bizplan.snapshot;
  let first=true;
  testContext.mock.method(bizplan,'snapshot',async args=>{
    const result=await view(args);
    if(first){first=false;entered.resolve();await release.promise;}
    return result;
  });
  const turn=t.server.turn;
  testContext.mock.method(t.server,'turn',async(...args)=>{await hold.promise;return turn(...args);});
  const old=t.s.snapshot(t.a);
  let result;
  try{
    await entered.promise;
    await t.s.act(t.a,'consent');
    release.resolve();
    result=await old;
  }finally{release.resolve();hold.resolve();await t.idle();}
  assert.ok(result.busy);
  assert.ok(result.consent?.at);
});

test('진행 알림이나 무료 횟수 갱신은 원클릭 조회의 파일 읽기를 반복하지 않는다',async t=>{
  const ctx=await setup();
  const running=Promise.withResolvers(),finish=Promise.withResolvers();
  t.mock.method(bizplan,'run',async(spec,hooks)=>{running.resolve(hooks);await finish.promise;});
  await ctx.s.act(ctx.a,'pick');
  await ctx.s.act(ctx.a,'consent');
  const hooks=await running.promise;
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  const read=bizplan.snapshot;
  let reads=0;
  t.mock.method(bizplan,'snapshot',async args=>{
    reads++;
    const view=await read(args);
    entered.resolve();await release.promise;
    return view;
  });
  const pending=ctx.s.snapshot(ctx.a);
  try{
    await entered.promise;
    for(let part=1;part<=4;part++)hooks.progress({part,total:5,title:'본문 확인'});
    await ctx.s.act(ctx.a,'refresh');
    release.resolve();
    assert.equal((await pending).busy.part,4);
    assert.equal(reads,1);
  }finally{release.resolve();finish.resolve();await ctx.idle();}
});

test('원클릭 5만 자 상한은 한 문단에 긴 글이 들어 있어도 적용한다',async()=>{
  const t=await setup(),file=path.join(t.docs,'긴 문단.hwpx');
  await fs.writeFile(file,makeHwpx(['가'.repeat(50001)]));
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[file]}),{ok:false,code:'FREE_TOO_LONG'});
  assert.equal(t.server.calls.length,0);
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
  assert.equal(v.notice.counted,false,'첫 답을 받지 못한 심사는 쓰지 않았다고 알린다');
});

/* 멈추기(12-02 서버 결정): 첫 답을 받기 전에 멈추면 쓰지 않고, 받은 뒤에 멈추면 무료 1번을 쓴다. 판의 busy.answered와 알림의 counted가 그 사실을 화면에 알린다 */
const waitBusy=async(t,ok)=>{const end=Date.now()+30000;while(Date.now()<end){const v=await t.s.snapshot(t.a);if(v.busy&&ok(v.busy))return v;await new Promise(r=>setTimeout(r,10));}throw new Error('심사 중 판이 오지 않음');};
test('첫 답을 받기 전에 멈추면 무료 심사를 쓰지 않았다고 알린다', async () => {
  const t=await setup({hold:0});
  await t.s.act(t.a,'pick');
  await t.s.act(t.a,'consent');
  const busy=await waitBusy(t,b=>b.stage==='reading');
  assert.notEqual(busy.busy.answered,true);
  assert.deepEqual(await t.s.act(t.a,'stop'),{ok:true});
  const v=await t.idle();
  assert.deepEqual(v.notice,{code:'CANCELLED',counted:false});
  assert.equal(t.server.used(),0);
  assert.deepEqual(v.free,{limit:3,used:0,left:3});
});
test('첫 답을 받은 뒤에 멈추면 무료 1번을 썼다고 알리고 남은 수가 판에 선다', async () => {
  const t=await setup({hold:1});
  await t.s.act(t.a,'pick');
  await t.s.act(t.a,'consent');
  await waitBusy(t,b=>b.answered===true);
  assert.deepEqual(await t.s.act(t.a,'stop'),{ok:true});
  const v=await t.idle();
  assert.deepEqual(t.server.calls.at(-1),['finish',false]);
  assert.deepEqual(v.notice,{code:'CANCELLED',counted:true});
  assert.equal(t.server.used(),1);
  assert.deepEqual(v.free,{limit:3,used:1,left:2});
});

test('표를 여는 동안 멈춰도 멈춤이 듣고 심사는 돌지 않는다(검수 C1)', async () => {
  const t=await setup({holdStart:true});
  await t.s.act(t.a,'pick');
  const going=t.s.act(t.a,'consent');
  await waitBusy(t,b=>b.stage==='open');
  assert.deepEqual(await t.s.act(t.a,'stop'),{ok:true});
  assert.deepEqual(await going,{ok:false,code:'CANCELLED'});
  const v=await t.idle();
  assert.deepEqual(v.notice,{code:'CANCELLED',counted:false});
  assert.equal(t.server.calls.filter(c=>c[0]==='turn').length,0,'차례를 하나도 부르지 않는다');
  assert.equal(t.server.used(),0);
});
test('첫 답 뒤 서버와 끊기면 「연결이 끊겨」 알림과 무료 1번을 쓴 사실이 선다(검수 C2)', async () => {
  const t=await setup({netAfter:1});
  await t.s.act(t.a,'pick');
  await t.s.act(t.a,'consent');
  const v=await t.idle();
  assert.deepEqual(v.notice,{code:'NETWORK',counted:true});
  assert.equal(t.server.used(),1);
  assert.deepEqual(v.free,{limit:3,used:1,left:2});
});

test('20만 자를 넘는 한글 계획서는 「0자」 대신 넘은 선을 알리고 서버에 묻지 않는다', async () => {
  const {makeHwpx}=require('./fixtures/bizplan-hwpx.cjs');
  const t=await setup();
  const big=path.join(t.docs,'긴_계획서.hwpx');
  await fs.writeFile(big,makeHwpx(Array.from({length:45},(_,i)=>'가'.repeat(4800)+i)));
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[big]}),{ok:false,code:'FREE_TOO_LONG'});
  const v=await t.s.snapshot(t.a);
  assert.deepEqual(v.notice,{code:'FREE_TOO_LONG',names:['긴_계획서.hwpx'],over:200000});
  assert.equal(t.server.calls.filter(c=>c[0]==='start').length,0);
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

test('무료를 다 쓴 뒤 다른 계획서를 놓아도 지난 결과의 받기는 그대로 된다(검수 F2)', async () => {
  const t=await setup({left:1});
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  const other=path.join(t.docs,'다른_계획서.md');
  await fs.writeFile(other,'# 다른 계획서\n\n## 사업 개요\n새 가게를 엽니다.\n');
  t.setPick([other]);
  assert.deepEqual(await t.s.act(t.a,'pick'),{ok:false,code:'FREE_USED_UP'});
  const r=await t.s.act(t.a,'save');
  assert.equal(r.ok,true,'표를 열지 못한 놓기는 목록을 바꾸지 않는다');
  assert.match(r.name,/^그래놀라_사업계획서_솔리오고침_/);
});

test('표를 연 뒤 첫 답 전에 멈춰도 지난 결과의 받기는 그대로 된다(다시 검수 P1)', async () => {
  const t=await setup();
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  const other=path.join(t.docs,'다른_계획서.md');
  await fs.writeFile(other,'# 다른 계획서\n\n## 사업 개요\n새 가게를 엽니다.\n');
  t.setPick([other]);t.server.setHold(0);
  assert.deepEqual(await t.s.act(t.a,'pick'),{ok:true});
  await waitBusy(t,b=>b.stage==='reading');
  assert.deepEqual(await t.s.act(t.a,'stop'),{ok:true});
  const v=await t.idle();
  assert.deepEqual(v.notice,{code:'CANCELLED',counted:false});
  const r=await t.s.act(t.a,'save');
  assert.equal(r.ok,true,'기록 없이 끝난 표는 앞 목록으로 되돌린다');
  assert.match(r.name,/^그래놀라_사업계획서_솔리오고침_/);
});

/* 늦은 닫기(12-02 회사 판 99): 닫기가 떨어지면 표와 ok를 계정 폴더에 남겨 두었다가, 서버가 돌아오면(앱을 다시 켜도) 다시 보낸다 */
const findFile=async(dir,name)=>{for(const f of await fs.readdir(dir,{recursive:true}))if(path.basename(String(f))===name)return path.join(dir,String(f));return null;};
const until=async(fn,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,20));}throw new Error('기다린 일이 오지 않음');};
test('닫기가 떨어지면 남겨 두었다가 다시 보내고, 받은 결과로 알림과 남은 수를 맞춘다(앱을 다시 켜도)', async () => {
  let clock=Date.now();
  const t=await setup({failAfter:1,dropFinish:1,now:()=>clock});
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');
  let v=await t.idle();
  assert.equal(v.notice.counted,true,'닫기가 닿지 못하면 첫 답을 받았는지로 짐작한다');
  const file=await findFile(t.userData,'finish.json');
  assert.ok(file,'닫지 못한 표를 계정 폴더에 남긴다');
  assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')).list.map(x=>[x.ticket,x.ok]),[['ticket-1',false]]);
  // 30초 안에는 다시 보내지 않는다. 지나면 판 읽기가 다시 보낸다
  await t.s.snapshot(t.a);
  assert.equal(t.server.calls.filter(c=>c[0]==='finish').length,1);
  clock+=31000;
  v=await until(async()=>{const x=await t.s.snapshot(t.a);return x.notice?.counted===false?x:null;});
  assert.deepEqual(v.free,{limit:3,used:0,left:3},'서버가 되돌린 결과(공급자 실패)를 따른다');
  assert.equal(await findFile(t.userData,'finish.json'),null,'보낸 표는 장부에서 지운다');
  // 앱을 다시 켠 뒤에도 남은 표를 보낸다
  const t2=await setup({failAfter:1,dropFinish:1});
  await t2.s.act(t2.a,'pick');await t2.s.act(t2.a,'consent');await t2.idle();
  assert.ok(await findFile(t2.userData,'finish.json'));
  const again=createSolioBizplan({userData:t2.userData,server:t2.server,current:()=>t2.a});
  await until(async()=>{await again.snapshot(t2.a);return !(await findFile(t2.userData,'finish.json'));});
  assert.equal(t2.server.used(),0);
  assert.equal(t2.server.calls.filter(c=>c[0]==='finish').length,2);
  again.dispose();
});

test('되돌려 받을 닫기가 남아 있으면 다음 심사를 열기 전에 먼저 보낸다(마지막 무료 심사, 카본 A1)', async () => {
  const t=await setup({left:1,failAfter:1,dropFinish:1});
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  assert.equal(t.server.used(),3,'닫기가 떨어져 아직 되돌려 받지 못했다');
  const r=await t.s.act(t.a,'pick');
  assert.notDeepEqual(r,{ok:false,code:'FREE_USED_UP'},'남은 닫기를 먼저 보내 되돌려 받은 뒤 표를 연다');
  const order=t.server.calls.filter(c=>c[0]==='start'||c[0]==='finish').map(c=>c[0]+':'+c[1]);
  assert.deepEqual(order.slice(0,4),['start:'+order[0].split(':')[1],'finish:false','finish:false','start:'+order[0].split(':')[1]]);
  await t.idle();
});

test('남은 닫기를 기다리는 동안 누른 멈춤도 바로 듣는다(검수 F2)', async () => {
  const t=await setup({failAfter:1,dropFinish:1});
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  assert.ok(await findFile(t.userData,'finish.json'));
  t.server.setHangFinish(true);
  const going=t.s.act(t.a,'pick');
  await waitBusy(t,b=>b.stage==='open');
  const at=Date.now();
  assert.deepEqual(await t.s.act(t.a,'stop'),{ok:true});
  assert.deepEqual(await going,{ok:false,code:'CANCELLED'});
  assert.ok(Date.now()-at<3000,'8초를 다 기다리지 않는다');
  const v=await t.idle();
  assert.deepEqual(v.notice,{code:'CANCELLED',counted:false});
});

test('한 달 넘게 못 보낸 닫기는 버려 장부가 영영 막히지 않는다(검수 F3, -b P3)', async () => {
  const t=await setup();
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  const dir=path.dirname(await findFile(t.userData,'list.json'));
  await fs.writeFile(path.join(dir,'finish.json'),JSON.stringify({list:[{ticket:'old-1',ok:false,at:Date.now()-31*24*60*60*1000}]}));
  const again=createSolioBizplan({userData:t.userData,server:t.server,current:()=>t.a});
  const before=t.server.calls.filter(c=>c[0]==='finish').length;
  await until(async()=>{await again.snapshot(t.a);return !(await findFile(t.userData,'finish.json'));});
  assert.equal(t.server.calls.filter(c=>c[0]==='finish').length,before);
  again.dispose();
});

test('심사 도중 계정이 바뀌면 다른 계정으로 닫지 않고 남겨 두었다가, 돌아오면 보내고 목록도 앞 판으로 맞춘다(-c P2)', async () => {
  const t=await setup();
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  const other=path.join(t.docs,'다른_계획서.md');
  await fs.writeFile(other,'# 다른 계획서\n\n## 사업 개요\n새 가게를 엽니다.\n');
  t.setPick([other]);t.server.setHold(1);
  assert.deepEqual(await t.s.act(t.a,'pick'),{ok:true});
  await waitBusy(t,b=>b.answered===true);
  const finishes=()=>t.server.calls.filter(c=>c[0]==='finish').length;
  const before=finishes();
  const b={synk_user_id:'22222222-2222-4222-8222-222222222222'};
  t.setWho(b);t.s.accountChanged(b);
  await until(async()=>!!(await findFile(t.userData,'finish.json')));
  assert.equal(finishes(),before,'다른 계정의 토큰으로 닫지 않는다');
  t.setWho(t.a);
  await until(async()=>{await t.s.snapshot(t.a);return !(await findFile(t.userData,'finish.json'));});
  assert.equal(finishes(),before+1);
  assert.equal(await findFile(t.userData,'run.json'),null);
  const r=await t.s.act(t.a,'save');
  assert.equal(r.ok,true,'끝맺지 못한 표의 목록은 앞 판으로 돌아가 지난 결과의 받기가 된다');
});

test('앱이 심사 도중 꺼졌으면 다시 켠 뒤 판 읽기가 목록을 앞 판으로 맞춘다(-c P2)', async () => {
  const t=await setup();
  await t.s.act(t.a,'pick');await t.s.act(t.a,'consent');await t.idle();
  const listFile=await findFile(t.userData,'list.json'),dir=path.dirname(listFile);
  const prev=JSON.parse(await fs.readFile(listFile,'utf8'));
  // 꺼지기 직전 그대로: 새 목록이 쓰였고 끝맺지 못한 표가 남았다
  await fs.writeFile(listFile,JSON.stringify({...prev,plan:{path:path.join(t.docs,'다른_계획서.md'),outline:[]}}));
  await fs.writeFile(path.join(dir,'run.json'),JSON.stringify({id:'00000000-0000-4000-8000-000000000000',prev}));
  const again=createSolioBizplan({userData:t.userData,server:t.server,current:()=>t.a});
  await again.snapshot(t.a);
  assert.deepEqual(JSON.parse(await fs.readFile(listFile,'utf8')),prev);
  assert.equal(await findFile(t.userData,'run.json'),null);
  const r=await again.act(t.a,'save');
  assert.equal(r.ok,true);
  again.dispose();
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
