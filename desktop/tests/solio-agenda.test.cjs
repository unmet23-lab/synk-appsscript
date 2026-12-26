'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createAgenda}=require('../src/solio-agenda.cjs');
const {createAgendaStorage,owned}=require('../src/solio-agenda-store.cjs');
const {createChiefStore,memberHashOf}=require('../src/solio-chief-store.cjs');
const {dayKey,wallTime,parse,options,prepare}=require('../src/solio-agenda-clock.cjs');
const zone='Asia/Seoul',start=wallTime('2027-01-22','15:00',zone),now=wallTime('2027-01-13','10:00',zone);
const base={start,minutes:60,before:30,after:30,now,zone,busy:[],preference:'am'};
const event={title:'가상 거래처',start,minutes:60,before:30,after:30,notes:'시안은 두 편'};
const auth=id=>({signedIn:true,account:{synk_user_id:id},sessionGeneration:1});
const safeStorage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v),decryptString:v=>v.toString()};
const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-agenda-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
function fixture(t,opts={}){
  const userData=temp(t),notes=[];
  let time=now,state=auth('alice'),service;
  const args={userData,safeStorage,getAuthState:()=>state,zone,now:()=>time,canNotify:()=>true,
    notify:n=>{notes.push(n);return {close:()=>{n.closed=true;}};},...opts};
  const reboot=()=>{service?.close();service=createAgenda(args);};reboot();
  const run=(action,data={},snap={},compartment='company')=>service.invoke({action,compartment,session:snap.session,revision:snap.revision,...data});
  t.after(()=>service.close());
  return {run,notes,reboot,userData,setTime:x=>{time=x;},switchTo:x=>{state=auth(x);service.accountChanged();},tick:()=>service.tick(),service:()=>service};
}
test('calendar dates, Korean spoken date and hour, minute and relative time',()=>{
  const cmd=t=>parse(t,{now,zone});
  for(const text of ['다음 주 금요일 오후 세 시에 거래처 미팅 잡아 줘','다음주 금요일 오후 3시에 거래처 미팅 잡아줘','2027년 1월 22일 15:00 거래처 미팅']){
    assert.equal(cmd(text).start,start);
    assert.equal(cmd(text).title,'거래처 미팅');
  }
  assert.equal(cmd('내일 오전 열 시 반에 외근').start,wallTime('2027-01-14','10:30',zone));
  assert.equal(cmd('30분 후 점검').start,now+30*60000);
  assert.equal(cmd('금요일 세 시에 외근').start,null);
  assert.equal(cmd('2월 31일 오후 2시').start,null);
});
test('rejects gaps and ambiguous times, weekday in owner time zone',()=>{
  assert.throws(()=>wallTime('2026-03-08','02:30','America/New_York'));
  assert.throws(()=>wallTime('2026-11-01','01:30','America/New_York'));
  assert.equal(dayKey(now,'America/New_York'),'2027-01-12');
});
test('busy buffers, morning/afternoon, preparation days and lunch',()=>{
  const busy=[{start:start-3600000,end:start+3600000}];
  const want=['10:00','16:30'].map(s=>wallTime('2027-01-22',s,zone));
  assert.deepEqual(options({...base,busy}),{conflict:true,slots:want});
  assert.deepEqual(options({...base,busy,preference:'pm'}).slots,want.reverse());
  assert.deepEqual(prepare(base).map(x=>dayKey(x.start,zone)),['2027-01-18','2027-01-20','2027-01-21']);
  assert.ok(prepare({...base,now:start-1800000}).every(x=>x.start===null));
});
test('personal details stay out of company rows while blocking time; two simultaneous saves only commit once',async t=>{
  const f=fixture(t);
  const list=await f.run('list',{},{},'personal');
  const p=await f.run('save',{...event,title:'개인 약속 비공개',before:0,after:0},list,'personal');
  assert.equal(p.ok,true,JSON.stringify(p));assert.equal(p.events[0].steps.length,0);
  assert.equal((await f.run('today')).row,null);
  const s=await f.run('list');
  const preview=await f.run('preview',event,s);
  assert.equal(preview.preview.conflict,true);
  assert.doesNotMatch(JSON.stringify(preview),/개인 약속 비공개/);
  assert.equal((await f.run('save',event,s)).code,'CONFLICT');
  const next={...event,start:preview.preview.slots[0]};
  const pair=await Promise.all([f.run('save',next,s),f.run('save',next,s)]);
  assert.deepEqual(pair.map(x=>x.ok),[true,false]);assert.equal(pair[1].code,'STALE');
  f.reboot();
  assert.equal((await f.run('list')).events[0].start,next.start);
  f.switchTo('bob');assert.equal((await f.run('list')).events.length,0);
  assert.equal((await f.run('save',event,s)).code,'STALE');
});
test('restore retains refusal across changes, explicit fresh consent unlocks draft',async t=>{
  const f=fixture(t);let s=await f.run('save',event,await f.run('list'));assert.ok(s.ok);
  const id=s.id;
  const doIt=async(a,p={})=>{s=await f.run(a,{id,...p},s);assert.ok(s.ok,JSON.stringify(s));return s.events[0];};
  assert.equal((await doIt('step',{key:'brief',done:true})).steps[0].done,true);
  assert.match((await doIt('result',{result:'requested'})).draft,/^안녕하세요\. 1월 22일 미팅에서 요청하신 자료를/);
  assert.equal((await doIt('result',{result:'declined'})).draft,'');
  await doIt('cancel');await doIt('restore');
  await doIt('save',{...event,start:start+3600000});
  assert.equal((await f.run('result',{id,result:'requested'},s)).code,'DECLINED');
  await doIt('allow');assert.ok((await doIt('result',{result:'requested'})).draft);
});
test('alarms survive restart; quit, cancellation and quiet hours suppress duplicate or stale alerts',async t=>{
  const f=fixture(t);let s=await f.run('save',event,await f.run('list'));const id=s.id;
  f.setTime(wallTime('2027-01-22','07:55',zone));await f.tick();assert.equal(f.notes.length,0);
  f.setTime(wallTime('2027-01-22','09:01',zone));await Promise.all([f.tick(),f.tick()]);assert.equal(f.notes.length,1);assert.equal(f.notes[0].kind,'morning');
  f.reboot();await f.tick();assert.equal(f.notes.length,1);
  f.setTime(start-1800000);await f.tick();assert.equal(f.notes[1].kind,'departure');
  assert.doesNotMatch(JSON.stringify(f.notes),/거래처|두 편/);
  s=await f.run('cancel',{id},await f.run('list'));assert.equal(s.ok,true);assert.equal(f.notes[1].closed,true);
  f.reboot();await f.tick();assert.equal(f.notes.length,2);
  assert.equal((await f.run('today')).row,null);
});
test('in-flight voice result is dropped on account change',async t=>{
  let release;
  const voice={listen:()=>new Promise(resolve=>{release=resolve;}),stop:()=>{}};
  const f=fixture(t,{voice});const s=await f.run('list'),pending=f.run('voice',{},s);
  f.switchTo('bob');release('내일 오후 두 시에 회의');
  assert.deepEqual(await pending,{ok:false,code:'AUTH_CHANGED'});
});
test('private plaintext is not written, file shares the chief deletion boundary',async t=>{
  const f=fixture(t);const s=await f.run('save',event,await f.run('list'));
  assert.equal(s.ok,true);
  const folder=path.join(f.userData,'SolioChief','m-'+memberHashOf('alice'),'company');
  const [file]=fs.readdirSync(folder);assert.ok(owned(file));
  assert.doesNotMatch(fs.readFileSync(path.join(folder,file),'utf8'),/가상 거래처/);
  const store=createChiefStore({userData:f.userData,getAuthState:()=>auth('alice')});
  await store.wipeCompartment(memberHashOf('alice'),'company');
  assert.equal((await f.run('list')).events.length,0);
});
test('failed freebusy prevents save, no result goes to a different login',async t=>{
  const calendar={status:async()=>({connected:true}),busy:async()=>{throw Object.assign(Error(),{code:'CAL_NETWORK'});},close(){}};
  const f=fixture(t,{calendar});
  assert.equal((await f.run('save',event,await f.run('list'))).code,'CAL_NETWORK');
  assert.equal((await f.run('list')).events.length,0);
});
test('unknown or corrupt data fails closed',async t=>{
  const f=fixture(t);assert.equal((await f.run('list',{},{} ,'other')).ok,false);
  const store=createAgendaStorage(f.userData,safeStorage);
  await store.write('alice','company',{v:7},()=>true);
  assert.equal((await f.run('list')).code,'BROKEN');
});

test('compound Korean nouns and meeting names survive dictation, 밤 12시 is midnight',()=>{
  const cmd=text=>parse(text,{now,zone});
  assert.deepEqual(cmd('요청한 시안 검토 내일 오후 세 시'),{title:'요청한 시안 검토',start:wallTime('2027-01-14','15:00',zone),minutes:60});
  assert.deepEqual(cmd('내일 오후 2시 30분 간담회'),{title:'간담회',start:wallTime('2027-01-14','14:30',zone),minutes:60});
  assert.equal(cmd('내일 밤 12시 회의').start,wallTime('2027-01-14','00:00',zone));
  assert.equal(cmd('내일 밤 1시 회의').start,wallTime('2027-01-14','01:00',zone));
  assert.equal(cmd('내일 낮 12시 회의 45분').minutes,45);
  assert.equal(options({...base,now:start-60000}).conflict,false);
});
test('connecting does not hold the agenda queue and uses the member primary address',async t=>{
  const started=Promise.withResolvers(),done=Promise.withResolvers();
  const calendar={status:async()=>({connected:false}),close:()=>done.resolve(),
    connect:async a=>{started.resolve(a.email);await done.promise;}};
  const f=fixture(t,{calendar,identity:async()=>({ok:true,accountId:'alice',identities:[{provider:'google',email:'old@example.test'}],email:'main@example.test'})});
  const state=await f.run('list'),req=f.run('connect',{write:true},state);
  assert.equal(await started.promise,'main@example.test');
  const s=await f.run('save',event,state);
  assert.equal(s.ok,true);
  f.setTime(start-1800000);await f.tick();assert.ok(f.notes.length);
  done.resolve();assert.equal((await req).revision,s.revision);
});
test('restore with an exported copy, offline patch recovery, user-confirmed removal of changed copy',async t=>{
  let remote,removed;
  const calendar={status:async()=>({connected:true,write:true,binding:'bound'}),busy:async()=>[],close(){},
    put:async(a,p)=>{if(remote)throw Object.assign(Error(),{code:'CAL_NETWORK'});return remote={id:p.id,start:p.start,end:p.end,etag:'1'};},
    inspect:async()=>remote,remove:async(a,p)=>{removed=p.etag;remote=null;}};
  const f=fixture(t,{calendar});let s=await f.run('save',event,await f.run('list'));const id=s.id;
  async function change(action,data={}){s=await f.run(action,{id,...data},s);assert.ok(s.ok,JSON.stringify(s));return s.events[0];}
  await change('export');await change('cancel');assert.ok((await f.run('today')).row);
  assert.equal((await change('restore')).sync,'synced');
  await change('save',{...event,start:start+3600000});
  assert.equal((await f.run('export',{id},s)).code,'CAL_NETWORK');
  s=await f.run('list');
  assert.equal((await change('refresh')).sync,'error');
  remote={...remote,start:start+7200000,end:start+10800000,etag:'2'};
  assert.equal((await change('refresh')).sync,'conflict');
  assert.equal((await change('removeCopy')).sync,'local');assert.equal(removed,'2');
});
test('only Google freebusy conflicts can be acknowledged, local appointments stay reserved',async t=>{
  const calendar={status:async()=>({connected:true}),busy:async()=>[{start:start+86400000,end:start+90000000}],close(){}};
  const f=fixture(t,{calendar}),s=await f.run('save',event,await f.run('list'));
  const earlier={...event,start:s.events[0].steps[0].start,before:0,after:0};
  earlier.start=start+86400000;
  assert.equal((await f.run('preview',earlier,s)).preview.allowOverlap,true);
  assert.equal((await f.run('save',earlier,s)).code,'CONFLICT');
  assert.equal((await f.run('save',{...event,allowOverlap:true},s)).code,'CONFLICT');
  assert.ok((await f.run('save',{...earlier,allowOverlap:true},s)).ok);
});
test('a confirmed meeting or private errand displaces preparation, including on restore',async t=>{
  for(const c of ['company','personal']){
    const f=fixture(t),s=await f.run('save',event,await f.run('list'));
    const earlier={...event,start:s.events[0].steps[0].start,before:0,after:0};
    const list=await f.run('list',{},{},c);
    assert.equal((await f.run('preview',earlier,list,c)).preview.conflict,false);
    const saved=await f.run('save',earlier,list,c);assert.ok(saved.ok);
    const first=(await f.run('list')).events.find(x=>x.id===s.id).steps[0];
    assert.ok(first.start>=earlier.start+3600000);
    const cancelled=await f.run('cancel',{id:saved.id},saved,c);
    assert.equal((await f.run('list')).events.find(x=>x.id===s.id).steps[0].start,earlier.start);
    assert.ok((await f.run('restore',{id:saved.id},cancelled,c)).ok);
  }
});
test('Google PKCE and state, email mismatch, scope, duplicate response and etag checks',async t=>{
  const {createCalendar}=require('../src/solio-agenda-google.cjs');
  const acct={synk_user_id:'alice',sessionGeneration:1,email:'alice@example.test'};
  let grant=null,params,match=false,remote=null,failBusy=false,deleted=false,creates=0;
  const reply=(data,status=200)=>({ok:status<300,status,json:async()=>data});
  const cal=createCalendar({
    getAuthState:()=>auth('alice'),readClients:()=>({gmail:{id:'test'}}),
    store:{read:async()=>grant,write:async(_id,_c,g)=>{grant=g;}},
    openExternal:async url=>{
      params=new URL(url).searchParams;
      assert.equal(params.get('code_challenge_method'),'S256');
      assert.equal(params.get('login_hint'),acct.email);
      const dest=params.get('redirect_uri');
      assert.equal((await fetch(dest+'?state=bad&code=test')).status,400);
      await fetch(dest+'?state='+params.get('state')+'&code=ok');
    },
    fetch:async(url,req)=>{
      if(url.endsWith('/token')){
        if(req.body.has('code'))assert.equal(require('node:crypto').createHash('sha256').update(req.body.get('code_verifier')).digest('base64url'),params.get('code_challenge'));
        return reply({scope:params.get('scope'),access_token:'fake',refresh_token:'fake',expires_in:3600});
      }
      if(url.endsWith('userinfo'))return reply({sub:'subject',email_verified:true,email:match?acct.email:'bob@example.test'});
      if(url.endsWith('freeBusy'))return reply({calendars:{primary:failBusy?{errors:[{}]}:{busy:[]}}});
      if(url.endsWith('/calendars'))return reply({id:'ours'+(++creates)});
      if(url.endsWith('/calendars/ours1'))return deleted?reply({},404):reply({id:'ours1'});
      assert.match(url,/calendars\/ours1\/events/);
      if(req.method==='POST'){
        if(remote)return reply({},409);
        remote={...JSON.parse(req.body),etag:'"v1"'};
        assert.equal(remote.summary,'솔리오 업무 일정');
        return reply(remote);
      }
      if(req.method==='DELETE'){assert.equal(req.headers['If-Match'],'"v1"');remote=null;return reply({},204);}
      return remote?reply(remote):reply({},404);
    }
  });
  t.after(()=>cal.close());
  await assert.rejects(cal.connect(acct,{write:true}),{code:'CAL_ACCOUNT'});assert.equal(grant,null);assert.equal(creates,0);
  match=true;const info=await cal.connect(acct,{write:true});assert.ok(info.write);
  const p={binding:info.binding,id:'a'.repeat(32),start,end:start+60000};
  const first=await cal.put(acct,p);assert.deepEqual(await cal.put(acct,p),first);
  await assert.rejects(cal.remove(acct,{...p,etag:'"v0"'}),{code:'CAL_CONFLICT'});
  assert.ok(remote);await cal.remove(acct,{...p,etag:first.etag});assert.equal(remote,null);
  failBusy=true;await assert.rejects(cal.busy(acct,{from:now,to:start}),{code:'CAL_BUSY'});
  deleted=true;await cal.connect(acct,{write:true});assert.equal(creates,2);
  await assert.rejects(cal.put(acct,p),{code:'CAL_ACCOUNT'});
});


/* 저녁달에 말한 약속(2026-12-26): 치과에 「제안과 견적 준비」가 붙고, 다녀온 뒤에도 「미팅이 어떻게 끝났나요?」가 며칠씩 남았다 */
const said={minutes:60,before:0,after:0,notes:''},on=(d,h)=>wallTime(d,h,zone);
const rowsAt=async(f,d,h)=>{f.setTime(on(d,h));return (await f.run('today')).rows;};
test('만나서 이야기하는 약속에만 상담 준비를 붙이고 끝난 뒤를 묻는다',async t=>{
  for(const [title,talk] of [['치과',false],['치과 상담',false],['크림 발주',false],['한빛 유치원 배달',false],['월세 입금',false],['이지은 전화',false],['회의실 청소',false],
    ['다온상점 미팅','미팅'],['가온 상담','상담'],['국내과제 회의','회의']]){
    const f=fixture(t),s=await f.run('save',{...said,title,start:on('2027-01-15','14:00')},await f.run('list'));
    assert.equal(s.ok,true,title);assert.equal(s.events[0].steps.length,talk?3:0,title);
    const [go,...more]=await rowsAt(f,'2027-01-15','08:10');
    assert.deepEqual([go.kind,go.title,go.start,more.length],['go',title,on('2027-01-15','14:00'),0]);
    assert.match(go.detail,talk?/^오늘 오후 2시입니다\. 그 전에 .+ 됩니다\.$/:/^오늘 오후 2시입니다\.$/,title);
    assert.deepEqual((await rowsAt(f,'2027-01-15','16:30')).map(r=>[r.kind,r.detail]),talk?[['result','오늘 오후 2시 약속이었습니다. 어떻게 끝났나요?']]:[],title);
    assert.deepEqual(await rowsAt(f,'2027-01-19','09:00'),[],title+': 사흘이 지나면 더 묻지 않는다');
    if(!talk)continue;
    const l=await f.run('list'),r=await f.run('result',{id:l.events[0].id,result:'requested'},l);
    assert.ok(r.events[0].draft.startsWith('안녕하세요. 1월 15일 '+talk+'에서 요청하신 자료를 전달드립니다.'),r.events[0].draft);
  }
});
test('메모를 적은 약속은 이름과 상관없이 준비를 챙기고, 앞서 치과에 붙어 저장된 준비는 읽을 때 뗀다',async t=>{
  const f=fixture(t),s=await f.run('save',{...said,title:'꽃시장',notes:'수국 두 단 값 묻기',start:on('2027-01-15','14:00')},await f.run('list'));
  assert.equal(s.events[0].steps.length,3);
  const store=createAgendaStorage(f.userData,safeStorage),d=await store.read('alice','company');
  Object.assign(d.events[0],{title:'치과',notes:''});await store.write('alice','company',d,()=>true);f.reboot();
  assert.equal((await f.run('list')).events[0].steps.length,0);
  assert.equal((await f.run('today')).row,null);
});
test('오늘 약속은 한 줄에 모이고, 이미 시작한 약속이 곧 올 약속을 가리지 않는다',async t=>{
  const f=fixture(t);let s=await f.run('list');
  for(const [title,h,before=0] of [['크림 발주','10:00'],['한빛 유치원 배달','11:30',30],['다온상점 미팅','15:00']]){
    s=await f.run('save',{...said,title,before,start:on('2027-01-14',h)},s);assert.equal(s.ok,true,title);
  }
  const see=async h=>(await rowsAt(f,'2027-01-14',h)).map(r=>[r.kind,r.title,r.detail,r.urgent,(r.then||[]).map(x=>x.title)]);
  const prep=['prep','다온상점 미팅','오늘 오후 3시 약속입니다. 그 전에 상담 내용을 정리해 두면 됩니다.',false,[]];
  assert.deepEqual(await see('08:00'),[['go','크림 발주','오늘 오전 10시입니다.',false,['한빛 유치원 배달','다온상점 미팅']],prep]);
  assert.deepEqual(await see('09:35'),[['go','크림 발주','오늘 오전 10시입니다.',true,['한빛 유치원 배달','다온상점 미팅']],prep]);
  assert.deepEqual(await see('10:05'),[['go','한빛 유치원 배달','오늘 오전 11시 30분입니다. 오전 11시에 나서면 됩니다.',false,['다온상점 미팅']],prep]);
  assert.match((await f.run('list')).briefing,/^오늘 남은 약속은 2건이고, 다음은 오전 11시 30분 한빛 유치원 배달입니다\.\n다온상점 미팅, 오늘 오후 3시 약속입니다\./);
  assert.deepEqual((await see('15:20')).map(r=>r.slice(0,3)),[['go','다온상점 미팅','오후 3시에 시작했습니다.']]);
});
test('나설 시각을 적지 않은 약속은 30분 앞에 한 번 먼저 알리고, 이름은 알림에 싣지 않는다',async t=>{
  const f=fixture(t),s=await f.run('save',{...said,title:'치과',start:on('2027-01-14','10:00')},await f.run('list'));assert.equal(s.ok,true);
  const kinds=async h=>{f.setTime(on('2027-01-14',h));await f.tick();return f.notes.map(n=>n.kind);};
  assert.deepEqual(await kinds('09:01'),['morning']);
  assert.deepEqual(await kinds('09:29'),['morning']);
  assert.deepEqual(await kinds('09:31'),['morning','soon']);
  assert.deepEqual(await kinds('09:40'),['morning','soon']);
  assert.deepEqual(await kinds('10:00'),['morning','soon','start']);
  assert.doesNotMatch(JSON.stringify(f.notes),/치과/);
});
test('거절하셨거나 이미 마쳤다고 적은 약속은 울리지 않는다',async t=>{
  for(const result of ['declined','completed']){
    const f=fixture(t),start=on('2027-01-14','10:00');
    assert.equal((await f.run('save',{...said,title:'다온상점 미팅',start},await f.run('list'))).ok,true);
    const l=await f.run('list');assert.equal((await f.run('result',{id:l.events[0].id,result},l)).ok,true);
    for(const h of ['09:31','10:00']){f.setTime(on('2027-01-14',h));await f.tick();}
    assert.deepEqual(f.notes.map(n=>n.kind),[],result);
  }
});
/* 2026-12-26 다른 눈의 검수: 안과와 정신과 상담, 상담료 입금, 회의록 정리에도 견적 준비가 붙었고, 거꾸로 구의원 면담과 해외과정 상담은 병원으로 읽혔다 */
test('이름에 든 진료과와 뒤에 붙은 심부름을 가려, 만나서 이야기하는 약속만 고른다',()=>{
  const {talks}=require('../src/solio-agenda-model.cjs'),said=titles=>titles.filter(title=>talks({title,notes:''}));
  const talk=['다온상점 미팅','가온 상담','가온 상담 2차','상담(온라인)','가온 상담 예약','다온치과 견적 미팅','다온치과 견적 상담','병원 납품 회의','구의원 면담','시의원 간담회','국회의원 면담','해외과정 상담','국내과정 회의','제안과 견적 상담','세무사 만나기','다온상점 사장님 뵙기','케이크 주문 상담','주간회의','직원회의 참석',
    '다온상점 미팅 겸 납품','다온상점 미팅과 정산','거래처 미팅하고 정산','나래 회의, 촬영','미팅 후 식사','상담 이지은 님','미팅 다온상점 사장님','회의: 다온상점','다온상점 미팅 강남역','도안과 색상 상담','박대리 만나기'];
  assert.deepEqual(said(talk),talk);
  assert.deepEqual(said(['안과 상담','밝은안과 상담','이비인후과 상담','산부인과 상담','정신과 상담','비뇨기과 상담','신경과 상담','재활의학과 상담','정형외과 상담','내과 상담','한의원 상담','건강검진 상담','치과',
    '통증의학과 상담','가정의학과 상담','주치의 상담','임플란트 상담','라식 상담','시술 상담','입원 상담',
    '회의 자료','회의 간식','회의 안건','미팅 선물','상담 결과','컨설팅 비용','컨설팅 보고서','인터뷰 원고','회의 자료 만들어야 해','상담 취소','미팅 전 자료 확인','상담 후기 작성',
    '상담료 입금','컨설팅비 입금','컨설팅 비용 입금','회의비 입금','회의록 정리','회의록 보내기','회의 자료 발주','인터뷰 영상 발주','미팅룸 청소','회의실 예약','미팅 장소 예약','미팅 자료 보내기','미팅 일정 잡기','상담 준비','상담센터 방문','친구 만나기','엄마 만나기','이지은 전화','교회의 결혼식','동창회의 모임']),[]);
});
test('오늘로 가는 줄은 넉넉히 보낸다. 몇 줄을 세울지는 넘긴 것을 아는 화면이 정한다',async t=>{
  const f=fixture(t);let s=await f.run('list');f.setTime(on('2027-01-11','09:00'));
  for(const [title,d,h] of [['가온 상담','2027-01-12','10:00'],['나래 미팅','2027-01-12','14:00'],['크림 발주','2027-01-13','17:00'],['다온상점 미팅','2027-01-14','15:00']]){
    s=await f.run('save',{...said,title,start:on(d,h)},s);assert.equal(s.ok,true,title);
  }
  assert.deepEqual((await rowsAt(f,'2027-01-13','10:00')).map(r=>[r.kind,r.title]),[['go','크림 발주'],['result','나래 미팅'],['result','가온 상담'],['prep','다온상점 미팅']]);
});
