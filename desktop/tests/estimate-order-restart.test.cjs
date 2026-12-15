'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {createEstimateWindow}=require('../src/estimate-window.cjs');
const {deviceStore,signature,parseClient}=require('../src/estimate-device.cjs');
const {fromThread}=require('../src/estimate-gmail.cjs');
const {tally,stats,linkReceipts,copy}=require('../src/estimate-order-events.cjs');
const {fromApp}=require('../src/solio-ops-sources.cjs');
const owner='test-synthetic',shop={industry:'주문제작 레터링 케이크',products:'피스타치오 케이크',pricing:'피스타치오 케이크 1호 42,000원'};
const safe={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v).reverse(),decryptString:v=>Buffer.from(v).reverse().toString()};
const client={installed:{client_id:'100000-example.apps.googleusercontent.com',client_secret:'example-only'}};
const tick=()=>new Promise(r=>setImmediate(r));
const realDelay=require('node:timers/promises').setTimeout;
const box={id:'box',label:'shop@example.org',provider:'gmail',phase:'complete'};
function setup(t){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-test-'));
  const prior={...process.env};
  process.env.LOCALAPPDATA=userData;
  delete process.env.SYNK_ESTIMATE_MAIL_CONFIG;
  t.after(()=>{
    for(const k of ['LOCALAPPDATA','SYNK_ESTIMATE_MAIL_CONFIG']){
      if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];
    }
    fs.rmSync(userData,{recursive:true,force:true});
  });
  const file=path.join(userData,'example.json');
  fs.writeFileSync(file,JSON.stringify(client));
  return {userData,file,store:deviceStore({userData,safe,owner})};
}
function launch(root,opts={}){
  const ignore=()=>{},actions=[],notes=[],boxes=[{...box}],state={rows:[],shop,binding:{owner,generation:1}};
  let panel,changed=ignore;
  class BrowserWindow extends EventEmitter{
    webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:ignore,getURL:()=>'',send:ignore});
    async loadURL(url){panel=this;this.webContents.mainFrame={url};}
    show(){} focus(){} isDestroyed(){return false;} destroy(){this.emit('closed');}
  }
  const snapshot=()=>({ok:true,data:{threads:state.rows,boxes}});
  const app=createEstimateWindow({BrowserWindow,ipcMain:{handle:ignore},session:{fromPartition:()=>({setPermissionRequestHandler:ignore,setPermissionCheckHandler:ignore,webRequest:{onBeforeRequest:ignore}})},
    userData:root.userData,getBinding:()=>state.binding,getParent:ignore,readPlan:async()=>({ok:true,canon:{identity:state.shop}}),
    chooseFile:async()=>root.file,safeStorage:safe,deviceEnabled:true,notify:n=>notes.push(n),
    serviceFactory:args=>{changed=args.onChange;return {opened:()=>actions.push('opened'),close:ignore,snapshot,action:name=>{actions.push(name);changed();return snapshot();}};},...opts});
  return {app,boxes,actions,notes,state,hide:()=>panel.destroy(),changed:()=>changed()};
}
async function agree(root){
  const f=launch(root);
  if((await f.app.available()).setup)assert.equal(await f.app.install(),copy.setupOk);
  assert.equal((await f.app.open()).ok,true);
  const {watch}= (await f.app.opsSnapshot()).data;
  assert.equal(await f.app.setWatch(true,watch.key,true),true);
  f.hide();f.app.close();
  assert.ok(root.store.consent());
}
function mail(text,id,at,from='client@example.org'){
  return {id,internalDate:String(at),labelIds:['INBOX'],payload:{mimeType:'text/plain',headers:[
    {name:'Subject',value:'케이크 예약 문의'},{name:'Message-ID',value:'<'+id+'@example.org>'},{name:'From',value:from},{name:'To',value:box.label}
  ],body:{data:Buffer.from(text).toString('base64url')}}};
}
const first='피스타치오 케이크 한 개, 12월 27일에 레터링 없이 주문 가능할까요?';
function row(text,from){
  const now=Date.now();
  return {...fromThread(box,{id:'t1',messages:text?[mail(first,'m1',now-1000),mail(text,'m2',now,from)]:[mail(first,'m1',now)]}),id:'t1',boxId:box.id};
}
test('새 기기에서 직접 고른 설정만 보호하고 원본, 다른 회원, 명시한 경로를 보존한다',async t=>{
  const root=setup(t),{store,file,userData}=root;
  assert.equal(await store.canInstall(),true);
  for(const value of [{web:client.installed},{...client,refresh_token:'no'},[],{installed:{...client.installed,client_id:'bad'}}])
    assert.throws(()=>parseClient(JSON.stringify(value)));
  assert.equal(await store.install(file,()=>false),false);
  assert.equal(await store.install(file,()=>true),true);
  assert.equal(await store.install(file,()=>true),false);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),client);
  assert.equal((await store.config()).gmail.clientId,client.installed.client_id);
  assert.equal((await deviceStore({userData,safe,owner:'other-user'}).config()).gmail,undefined);
  assert.equal(await deviceStore({userData,safe:{},owner}).canInstall(),false);
  process.env.SYNK_ESTIMATE_MAIL_CONFIG=file+'.absent';
  assert.equal((await store.config()).gmail,undefined);
  assert.equal(await store.canInstall(),false);
  assert.equal(signature(owner,[box],shop,{} )===signature(owner,[box],shop,{gmail:parseClient(JSON.stringify(client))}),false);
});
test('재시작 시 한 번만 확인하고 새 주문과 변경은 한 번씩만 알린다. 중지 후 창이 열려도 멈춘다',async t=>{
  const root=setup(t);await agree(root);
  t.mock.timers.enable({apis:['setTimeout']});
  const f=launch(root);
  f.state.rows=[row()];
  f.app.sync();f.app.sync();
  await Promise.all([f.app.open(),f.app.opsSnapshot()]);
  assert.deepEqual(f.actions,['scan']);
  const inquiry=(await f.app.opsSnapshot()).data.threads[0];
  assert.match(inquiry.replyDraft,/크기/);assert.match(inquiry.replyDraft,/시각/);
  assert.doesNotMatch(inquiry.replyDraft,/수령일|케이크 종류/);
  const observe=async expected=>{
    f.changed();t.mock.timers.tick(400);
    for(let i=0;i<100&&(!expected||f.notes.length<expected);i++)await realDelay(2);
  };
  await observe(1);await observe();
  assert.equal(f.notes.length,1);
  assert.doesNotMatch(JSON.stringify(f.notes),/@|피스타치오|42,000/);
  f.state.rows=[row('오후 네 시, 1호요.')];
  assert.doesNotMatch((await f.app.opsSnapshot()).data.threads[0].replyDraft,/알려 주/);
  f.state.rows=[row('주문을 취소해 주세요.')];await observe(2);
  const value=await f.app.opsSnapshot(),changed=value.data.threads[0];
  assert.equal(changed.status,'review');assert.equal(changed.replyDraft,'');
  assert.equal(changed.orderAlert?.kind,'cancel');
  const model=fromApp({estimate:value},[]);
  assert.ok(model.cards.some(c=>c.blocked&&!c.draft));
  assert.match(stats(model).detail,/확인 대기 1건/);
  assert.equal(f.notes.length,2);
  await f.app.setWatch(false);
  t.mock.timers.tick(300001);await tick();
  assert.deepEqual(f.actions,['scan']);
  f.app.close();const after=launch(root);
  after.app.sync();await after.app.opsSnapshot();assert.deepEqual(after.actions,[]);after.app.close();
});
test('로그인, 가게, 메일함, 연결 상태가 달라졌을 때 저장한 동의로 조회하지 않는다',async t=>{
  const root=setup(t);
  for(const kind of ['member','shop','box','partial','generation']){
    await agree(root);
    const hold=Promise.withResolvers();
    const f=launch(root,kind==='generation'?{readPlan:()=>hold.promise}:{});
    if(kind==='member')f.state.binding={owner:'other-user',generation:1};
    if(kind==='shop')f.state.shop={...shop,pricing:''};
    if(kind==='box')f.boxes[0].id='another';
    if(kind==='partial')f.boxes[0].phase='ready';
    f.app.sync();
    if(kind==='generation'){await tick();f.state.binding=null;f.app.sync();hold.resolve({ok:true,canon:{identity:shop}});}
    await f.app.opsSnapshot();assert.deepEqual(f.actions,[],kind);
    f.app.close();root.store.revoke();
  }
});
test('취소와 변경, 환불은 검토하고 다른 사람이나 이전 인용문을 변경으로 확정하지 않는다',()=>{
  const changed=row('픽업 시간을 오후 5시로 변경할게요.').orderAlert;
  assert.equal(changed.kind,'change');assert.deepEqual(changed.keys,['time']);
  assert.equal(row('예약 환불해 주세요.').orderAlert?.kind,'refund');
  assert.equal(row('주문을 취소해 주세요.','other@example.org').orderAlert?.kind,'ambiguous');
  assert.equal(row('오후 네 시, 1호요.\n> 주문 취소합니다.').orderAlert,undefined);
});
test('같은 발신자의 다른 대화라도 정확한 활성 접수번호 하나만 대조한다',()=>{
  const id='ABCDEF0123456789',make=()=>({id:'web-order-'+id,detail:'',draft:'초안'});
  const item=(ref,text)=>({ref,cardId:ref,t:{status:'reply',orderMail:{identity:'same'},reading:{complete:true},evidence:text}});
  const a=item('m1','접수번호 '+id+'입니다.'),b=item('m2','다른 요청');
  for(const [inbox,ok] of [[[a,b],true],[[item('m1',id+'랑 0123456789ABCDEF입니다')],false],[[a,{...b,t:a.t}],false],[[a,{...b,t:a.t,paused:true}],false],[[item('m1','접수번호'+id+'로 받았어요')],true],[[item('m1',id+' 0123456789ABCDEF')],false],[[{...a,closed:1}],false]]){
    const web=make(),cards=[{id:'m1',detail:''},{id:'m2',detail:''}];
    linkReceipts({inbox},[web],cards);
    assert.equal(cards[0].detail.includes(id),ok);
    assert.equal(cards[1].detail,'');
  }
});
test('이전 200건과 1시간 미처리 알림은 다시 알리지 않는다',()=>{
  const threads=Array.from({length:200},(_,i)=>({id:i,status:'reply',evidenceId:'current',lastAt:1,cakeOrder:{}}));
  assert.equal(tally({threads},{seen:[],since:2},3600001).event.missing,0);
  const initial=tally({threads},{seen:[],since:1},1,true);
  const late=tally({threads},initial.next,3600001);
  assert.deepEqual(late.event,{n:0,review:0,missing:200});
  assert.deepEqual(tally({threads},late.next,3600010).event,{n:0,review:0,missing:0});
});

test('주문을 바꿀 때 쓰는 말과 취소 뒤의 인사를 놓치지 않는다',()=>{
  for(const text of ['픽업 시간을 오후 5시로 바꿀 수 있을까요?','2호로 바꿀게요','하루만 미뤄 주세요','미룰 수 있을까요?','픽업을 토요일로 옮길 수 있을까요?','5시로 옮겨 주세요'])
    assert.equal(row(text).orderAlert?.kind,'change',text);
  assert.equal(row('오후 4시, 1호요. 추가 변경사항 없습니다.').orderAlert,undefined);
  const result=fromThread(box,{id:'t2',messages:[mail(first,'a',1),mail('취소합니다.','b',2),mail('감사합니다','c',3)]});
  assert.equal(result.orderAlert?.kind,'cancel');
  assert.equal(fromThread(box,{id:'t0',messages:[mail('딸기 말고 초코 케이크로 주문 가능할까요?','a',1)]}).orderAlert,undefined);
});
test('재개 직후의 일시 실패는 동의와 중지 기능을 유지한다. 중지 중 도착하는 알림은 버린다',async t=>{
  const root=setup(t);await agree(root);
  t.mock.timers.enable({apis:['setTimeout']});
  let scans=0;
  const wait=Promise.withResolvers();
  const f=launch(root,{serviceFactory:({onChange})=>({
    close:()=>{},snapshot:()=>({ok:true,data:{boxes:[box],threads:[row()]}}),
    action:async()=>{scans++;if(scans===1)return wait.promise;onChange();return {ok:true};}
  })});
  f.app.sync();
  assert.ok((await f.app.opsSnapshot()).data.watch.enabled);
  wait.resolve({ok:false});await tick();
  assert.ok(root.store.consent());
  assert.ok((await f.app.opsSnapshot()).data.watch.retrying);
  t.mock.timers.tick(300000);
  for(let n=0;n<200&&scans<2;n++)await tick();
  assert.equal(scans,2);
  const count=f.notes.length;
  await f.app.setWatch(false);
  t.mock.timers.tick(500);await tick();
  assert.equal(f.notes.length,count);
  assert.equal(root.store.consent(),null);
  f.app.close();
});
test('보호 저장소가 잠기면 메일을 읽지 않고 동의를 보존한다. 손상된 설정은 직접 선택해 복구한다',async t=>{
  const root=setup(t);await agree(root);
  const f=launch(root,{safeStorage:{}});
  f.app.sync();await f.app.opsSnapshot();
  assert.equal(f.actions.length,0);assert.ok(root.store.consent());f.app.close();
  const base=path.join(root.userData,'Estimate'),folder=path.join(base,fs.readdirSync(base)[0]);
  fs.writeFileSync(path.join(folder,'device-client.enc'),'invalid');
  assert.equal(root.store.damaged(),true);
  assert.equal(await root.store.install(root.file,()=>true),true);
  assert.equal(root.store.damaged(),false);assert.equal(root.store.consent(),null);
  assert.ok(fs.readdirSync(folder).some(f=>f.endsWith('.unreadable')));
});
test('동의를 지울 수 없을 때 대체 중지 기록을 남기고 양쪽 실패 시 성공으로 표시하지 않는다',async t=>{
  const root=setup(t);await agree(root);
  const base=path.join(root.userData,'Estimate'),folder=path.join(base,fs.readdirSync(base)[0]);
  const watch=path.join(folder,'device-watch.enc');
  fs.unlinkSync(watch);fs.mkdirSync(watch);
  assert.equal(root.store.revoke(),true);assert.equal(root.store.consent(),null);
  const f=launch(root);
  assert.equal(await f.app.setWatch(false),true);
  fs.unlinkSync(path.join(folder,'device-stop.enc'));
  const io=require('../src/write-guard.cjs').fs;
  const write=io.writeFileSync;
  t.mock.method(io,'writeFileSync',(file,...args)=>{
    if(file===path.join(folder,'device-stop.enc'))throw Error('FULL');
    return write(file,...args);
  });
  assert.equal(await f.app.setWatch(false),'disk');
  f.app.close();
});
test('가게 정보를 일시적으로 못 읽으면 재개 동의를 보존하고 다음 5분에 다시 검사한다',async t=>{
  const root=setup(t);await agree(root);let available=true;
  t.mock.timers.enable({apis:['setTimeout']});
  const f=launch(root,{readPlan:async()=>available?{ok:true,canon:{identity:shop}}:{ok:false}});
  await f.app.opsSnapshot();available=false;
  t.mock.timers.tick(300000);await tick();
  assert.ok((await f.app.opsSnapshot()).data.watch.retrying);
  assert.ok(root.store.consent());assert.equal(f.actions.length,1);
  available=true;t.mock.timers.tick(300000);
  for(let n=0;n<300&&f.actions.length<2;n++)await tick();
  assert.equal(f.actions.length,2);f.app.close();
});
test('재개 전에 중지하면 진행 중인 검사에서 동의가 되살아나지 않는다',async t=>{
  const root=setup(t);await agree(root);const wait=Promise.withResolvers();
  const f=launch(root,{readPlan:()=>wait.promise});
  f.app.sync();await tick();assert.equal(await f.app.setWatch(false),true);
  wait.resolve({ok:true,canon:{identity:shop}});await f.app.opsSnapshot();
  assert.equal(root.store.consent(),null);assert.deepEqual(f.actions,[]);f.app.close();
});
test('재개를 보류한 때도 저장한 동의를 해제할 수 있다',async t=>{
  const root=setup(t);await agree(root);
  const f=launch(root,{readPlan:async()=>null});await f.app.opsSnapshot();
  assert.ok((await f.app.available()).pending);
  assert.equal(await f.app.setWatch(false),true);
  assert.equal(root.store.consent(),null);f.app.close();
});
test('본체가 창 확인 전 재개해도 일반 화면 요청은 계속 거절한다',async t=>{
  const root=setup(t);await agree(root);
  const vm=require('node:vm');
  const {createLifecycle}=require('../src/lifecycle.cjs');
  const {handWiredScope}=require('../src/hand-wired-scopes.cjs');
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').replaceAll('\r\n','\n');
  const block=start=>{
    const i=main.indexOf(start);assert.ok(i>=0);
    const line=main.slice(i,main.indexOf('\n',i));
    return line.endsWith('{')?main.slice(i,main.indexOf('\n}',i)+2):line;
  };
  const state={signedIn:true,sessionGeneration:1,account:{synk_user_id:owner}};
  const lifecycle=createLifecycle({readAuth:()=>state,readRenewing:()=>null,deliver(){},log(){}});
  const ctx={runtime:{clientId:'platform'},smoke:false,quitSequence:{accepting:()=>true},lifecycle,handWiredScope,
    writeGuard:require('../src/write-guard.cjs'),Promise,Set,BrowserWindow:{},ipcMain:{},session:{},safeStorage:safe,shell:{},
    app:{getPath:()=>root.userData},estimateBinding:()=>({owner,generation:1}),createEstimateWindow:opts=>opts,
    solioCanon:()=>({snapshot:()=>({ok:true,canon:{identity:shop}})})};
  vm.runInNewContext(['let estimateWindow;',...['async function handWiredCall(','const SELF_WIPE=','const wipeBlocked=','function ensureEstimate('].map(block)].join('\n'),ctx);
  lifecycle.publish(state);
  const {protectedRun,readPlan}=ctx.ensureEstimate();
  const f=launch(root,{protectedRun,readPlan});f.app.sync();
  const status=await f.app.opsSnapshot();
  assert.ok(status?.data?.watch?.remembered);
  assert.deepEqual(f.actions,['scan']);
  assert.equal((await ctx.handWiredCall('synk:open-estimate',[],()=>({ok:true}))).code,'AUTH_CHANGED');
  assert.equal((await readPlan(false)).code,'AUTH_CHANGED');
  f.app.close();
});
test('갱신 중 조회를 보류하고 같은 회원이 돌아오면 닫힌 서비스를 다시 시작한다',async t=>{
  const root=setup(t);await agree(root);
  t.mock.timers.enable({apis:['setTimeout']});
  const b={owner,generation:1},f=launch(root,{getRenewingBinding:()=>b});
  await f.app.opsSnapshot();f.state.binding=null;
  t.mock.timers.tick(300000);await tick();f.app.sync();
  assert.deepEqual(f.actions,['scan']);
  f.state.binding=b;f.app.sync();await f.app.opsSnapshot();
  assert.deepEqual(f.actions,['scan','scan']);f.app.close();
});
test('마지막 부정 문장이 앞의 취소를 지우지 않으며 같은 대화의 새 문의를 한 번 더 알린다',()=>{
  assert.equal(row('주문 취소해 주세요. 추가 변경사항은 없습니다.').orderAlert.kind,'cancel');
  assert.equal(row('픽업 시간을 오후 5시로 변경해 주세요. 추가 변경사항 없습니다.').orderAlert.kind,'change');
  const initial=tally({threads:[row()]},{seen:[],since:1},Date.now(),true);
  assert.equal(tally({threads:[row('오후 네 시, 1호요.')]},initial.next,Date.now()).event.n,1);
  const notified=tally({threads:[row()]},{seen:[],since:1},Date.now());
  assert.equal(notified.event.n,1);
  assert.equal(tally({threads:[row('오후 네 시, 1호요.')]},notified.next,Date.now()).event.n,0);
  const now=Date.now();
  const outgoing={...mail('픽업 시각과 크기가 어떻게 되시나요?','m3',now-500,box.label),labelIds:['SENT']};
  const answered=fromThread(box,{id:'t1',messages:[mail(first,'m1',now-1000),outgoing,mail('오후 네 시, 1호요.','m4',now)]});
  assert.notEqual(answered.cakeOrder.fillOnly,true);
  const follow=tally({threads:[{...answered,id:'t1',boxId:box.id}]},notified.next,now);
  assert.equal(follow.event.n,1);
  const combined=row('오후 네 시, 1호요.');
  assert.equal(combined.cakeOrder.fillOnly,true);
  for(const prefix of ['On Tue, Dec 15, 2026, 5:45 PM Customer <customer@example.org> wrote:',
    '2026년 12월 15일 오후 5:45, 고객님이 작성:','']){
    const quoted='오후 네 시, 1호요.\r\n\r\n'+prefix+'\r\n> '+first+'\r\n>\r\n> 확인 부탁합니다.';
    const answer=row(quoted);
    assert.equal(answer.cakeOrder.fillOnly,true);
    assert.notEqual(row('> '+first).cakeOrder?.fillOnly,true);
    assert.equal(tally({threads:[answer]},notified.next,Date.now()).event.n,0);
    assert.equal(tally({threads:[answer]},initial.next,Date.now()).event.n,1);
    assert.notEqual(row(quoted+'\r\n추가 포장도 가능한가요?').cakeOrder?.fillOnly,true);
    assert.notEqual(row('추가 포장도 가능한가요?\r\n'+quoted).cakeOrder?.fillOnly,true);
  }
  const beforePoll=tally({threads:[combined]},{seen:[],since:1},Date.now());
  assert.equal(beforePoll.event.n,1);
  assert.equal(tally({threads:[combined]},beforePoll.next,Date.now()).event.n,0);
  const another={...row(),evidenceId:'new-request'};
  const next=tally({threads:[another]},initial.next,Date.now());
  assert.equal(next.event.n,1);assert.equal(tally({threads:[another]},next.next,Date.now()).event.n,0);
});
test('Gmail 원문에만 있는 번호와 서로 다른 줄의 두 번호를 발췌문과 분리한다',()=>{
  const number='ABCDEF0123456789';
  for(const other of ['','접수번호 0123456789ABCDEF입니다.\n']){
    const t=fromThread(box,{id:'t9',messages:[mail('접수번호 '+number+'입니다.\n'+other+'레터링 추가 가능할까요?','receipt1',10)]});
    assert.ok(t.orderMail?.receiptKeys?.length);assert.ok(!JSON.stringify(t.orderMail).includes(number));
    const cards=[{id:'m1',detail:''}];
    linkReceipts({inbox:[{t:{...t,status:'reply',evidence:'레터링 추가 가능할까요?'},ref:'M',cardId:'m1'}]},[{id:'web-order-'+number,detail:''}],cards);
    assert.equal(cards[0].detail.includes(number),!other);
  }
});
