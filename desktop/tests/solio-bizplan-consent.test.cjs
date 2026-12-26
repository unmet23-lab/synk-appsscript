'use strict';
/* 사업계획서 동의의 구현 선행 조건(사람 멘토 설계 2.2 1번): 동의는 함께 보내는 회사 자료 목록 지문(dataSignature)에 묶인다.
   지난 동의 때와 회사 자료가 다르면(더함 · 바꿈 · 지문 없는 옛 동의에 자료를 붙임) 바로 심사하지 않고 목록 전부를 다시 보이고 다시 묻는다 */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {createSolioBizplan,dataSignature,consentCovers}=require('../src/solio-bizplan.cjs');

const PLAN=['# 지금까지 한 일','2025년 9월부터 온라인으로 팔아 왔습니다. 단골 손님 300명이 매달 다시 삽니다.','# 3년 뒤','3년 뒤 매출 5억 원을 목표로 합니다.'].join('\n');
const scoreAnswer=schema=>({scores:schema.properties.scores.items.properties.crit.enum.map(crit=>({crit,score:2,strong:false,why:'근거가 있습니다.',para:0,quote:''})),line:'좋습니다.',reacts:[]});
const answerFor=schema=>schema.properties.scores?scoreAnswer(schema):schema.properties.notes?{notes:[]}:{items:[{item:'문제 인식',secs:[1],thin:false,why:'',asks:[]}]};

// 가짜 서버는 차례마다 실제로 받은 글(prompt)을 남긴다. 미리보기만 맞고 심사 요청에는 옛 자료가 들어가는 경우를 잡는다(검수 GD2)
function fakeServer(){
  const calls=[],prompts=[];let used=0;
  const free=()=>({limit:3,used,left:3-used});
  return {calls,prompts,
    status:async()=>({free:free(),ready:true,maxChars:50000}),
    start:async chars=>{calls.push(['start',chars]);return {ticket:'t-'+calls.length,free:free()};},
    turn:async(ticket,prompt,schema)=>{calls.push(['turn']);prompts.push({ticket,prompt:typeof prompt==='string'?prompt:JSON.stringify(prompt)});return {value:answerFor(schema),model:'claude-opus-5-5'};},
    finish:async(ticket,ok)=>{calls.push(['finish',ok]);if(ok)used++;return {counted:ok,free:free()};}};
}
const roots=[];
test.after(async()=>{for(const r of roots)await fs.rm(r,{recursive:true,force:true});});
async function setup(opts={}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'solio-consent-'));roots.push(root);
  const docs=path.join(root,'docs'),userData=path.join(root,'ud');
  await fs.mkdir(docs,{recursive:true});
  const plan=path.join(docs,'계획서.md'),ledger=path.join(docs,'매출장부.csv'),extra=path.join(docs,'고객명단.csv');
  await fs.writeFile(plan,PLAN);
  await fs.writeFile(ledger,'월,매출\n10월,300만 원\n');
  await fs.writeFile(extra,'구분,수\n단골손님,112명\n');
  const server=fakeServer();
  const a={synk_user_id:'11111111-1111-4111-8111-111111111111'};
  const s=createSolioBizplan({userData,server,current:()=>a,...(opts.io?{io:opts.io}:{})});
  const idle=async()=>{const end=Date.now()+60000;while(Date.now()<end){const v=await s.snapshot(a);if(!v.busy)return v;await new Promise(r=>setTimeout(r,20));}throw new Error('심사가 끝나지 않음');};
  const consentFile=async()=>{
    const found=[];
    const walk=async d=>{for(const e of await fs.readdir(d,{withFileTypes:true}).catch(()=>[])){const p=path.join(d,e.name);if(e.isDirectory())await walk(p);else if(e.name==='consent.json')found.push(p);}};
    await walk(userData);return found[0]||null;
  };
  // 동의는 방이 화면에 띄운 목록의 지문을 함께 보낸다. 시험도 지금 판의 지문을 읽어 보낸다(2차 검수 GB1)
  const consent=async()=>s.act(a,'consent',{dataSignature:(await s.snapshot(a)).pending?.dataSignature});
  return {root,docs,plan,ledger,extra,server,a,s,idle,consent,consentFile};
}
const starts=t=>t.server.calls.filter(c=>c[0]==='start').length;
const turns=t=>t.server.calls.filter(c=>c[0]==='turn').length;
// 지금까지 서버로 간 글 전부(어느 표든)
const allPrompts=t=>t.server.prompts.map(p=>p.prompt).join('\n');
// 마지막으로 연 표(ticket)에서 서버로 간 글 전부
const lastPrompts=t=>{const tickets=t.server.prompts.map(p=>p.ticket);const last=tickets[tickets.length-1];return t.server.prompts.filter(p=>p.ticket===last).map(p=>p.prompt).join('\n');};
const sha=s=>createHash('sha256').update(s).digest('hex');

test('지문: 자료가 없으면 none, 있으면 [이름, 크기, 내용 SHA-256] 정렬 JSON의 SHA-256이고 차례와 상관없다', () => {
  assert.equal(dataSignature([]),'none');
  assert.equal(dataSignature(null),'none');
  const ha=sha('월,매출\n10월,300만 원\n'),hb=sha('구분,수\n단골손님,112명\n');
  const a={name:'매출장부.csv',size:30,contentSha256:ha},b={name:'고객명단.csv',size:20,contentSha256:hb};
  const sig=dataSignature([a,b]);
  assert.match(sig,/^[0-9a-f]{64}$/);
  assert.equal(dataSignature([b,a]),sig,'놓은 차례와 상관없다');
  assert.equal(sig,createHash('sha256').update(JSON.stringify([['고객명단.csv',20,hb],['매출장부.csv',30,ha]]),'utf8').digest('hex'));
  assert.notEqual(dataSignature([a]),sig,'자료를 빼거나 더하면 다르다');
  assert.notEqual(dataSignature([{...a,size:31},b]),sig,'같은 이름이라도 크기가 바뀌면 다르다');
  assert.notEqual(dataSignature([{...a,name:'매출장부2.csv'},b]),sig,'이름이 바뀌면 다르다');
  assert.notEqual(dataSignature([{...a,contentSha256:sha('월,매출\n10월,900만 원\n')},b]),sig,'이름과 크기가 같아도 내용이 다르면 다르다(검수 GD3)');
  assert.notEqual(dataSignature([{name:a.name,size:a.size},b]),sig,'내용 해시를 모르는 항목은 아는 항목과 같은 지문이 되지 않는다');
  assert.equal(dataSignature([{...a,contentSha256:'../../evil'},b]),dataSignature([{name:a.name,size:a.size},b]),'깨진 해시 값은 없는 것으로 본다');
});

test('덮기 규칙: 본문만 보내면 어느 동의든 덮고, 자료가 붙으면 지문이 같아야 하며 지문 없는 옛 동의는 덮지 않는다', () => {
  const sig=dataSignature([{name:'x.csv',size:1}]);
  assert.equal(consentCovers(null,'none'),false,'동의가 없으면 늘 묻는다');
  assert.equal(consentCovers({at:1},'none'),true);
  assert.equal(consentCovers({at:1},sig),false,'옛 동의(지문 없음)에 회사 자료가 붙으면 다시 묻는다');
  assert.equal(consentCovers({at:1,dataSignature:'none'},sig),false,'본문만 동의했는데 자료가 붙으면 다시 묻는다');
  assert.equal(consentCovers({at:1,dataSignature:sig},sig),true);
  assert.equal(consentCovers({at:1,dataSignature:sig},dataSignature([{name:'x.csv',size:2}])),false);
});

test('첫 놓기는 묻고, 동의하면 consent.json에 그때 보낸 자료 목록 지문을 남기며, 같은 자료면 다음에는 묻지 않는다', async () => {
  const t=await setup();
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  let v=await t.s.snapshot(t.a);
  assert.equal(v.consent,null);
  assert.equal(v.pending.reconsent,false);
  assert.equal(starts(t),0,'동의 전에는 아무것도 보내지 않는다');
  const expected=dataSignature(v.pending.data);
  assert.match(v.pending.dataSignature,/^[0-9a-f]{64}$/,'창에 띄운 계획서와 자료를 함께 묶은 지문이다');
  assert.deepEqual(await t.consent(),{ok:true});
  v=await t.idle();
  const stored=JSON.parse(await fs.readFile(await t.consentFile(),'utf8'));
  assert.ok(Number.isFinite(stored.at));
  assert.equal(stored.dataSignature,expected,'동의한 자료 목록 지문을 남긴다');
  assert.equal(v.consent.dataSignature,expected);
  assert.equal(starts(t),1);
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true},'같은 자료면 묻지 않고 바로 심사');
  await t.idle();
  assert.equal(starts(t),2);
});

test('새 회사 자료를 더하면 바로 심사하지 않고 목록 전부와 함께 다시 묻는다. 다시 동의하면 새 지문으로 바뀐다', async () => {
  const t=await setup();
  await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]});await t.consent();await t.idle();
  const before=starts(t),beforeTurns=turns(t);
  const r=await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger,t.extra]});
  assert.deepEqual(r,{ok:true,ask:'consent',reconsent:true});
  assert.equal(starts(t),before,'새 자료는 동의 없이 나가지 않는다');
  // 표만 세지 않고 실제로 간 차례와 글을 본다(2차 검수 GC2)
  assert.equal(turns(t),beforeTurns,'다시 동의하기 전에는 차례를 하나도 부르지 않는다');
  assert.doesNotMatch(allPrompts(t),/단골손님/,'동의하지 않은 자료 내용은 어느 요청에도 없다');
  const v=await t.s.snapshot(t.a);
  assert.equal(v.pending.reconsent,true);
  assert.deepEqual(v.pending.data.map(d=>d.name).sort(),['고객명단.csv','매출장부.csv'],'목록 전부를 다시 보인다');
  assert.ok(v.pending.data.every(d=>/^[0-9a-f]{64}$/.test(d.contentSha256)),'각 자료에 실제 내용 해시가 붙는다');
  // 화면도 동의 창을 다시 띄우고, 파일 목록 전부와 다시 묻는 까닭을 보인다
  const {solioBizplanScene}=await import('../renderer/solio-bizplan-room.mjs');
  const sc=solioBizplanScene(v,{});
  assert.ok(sc.consent,'동의가 있어도 자료가 바뀌면 동의 창을 다시 띄운다');
  assert.deepEqual(sc.consent.files.map(f=>f.name),['계획서.md',...v.pending.data.map(d=>d.name)]);
  assert.match(sc.consent.again,/다시 여쭙니다/);
  await t.consent();await t.idle();
  // 다시 동의한 뒤의 심사 요청에는 새로 더한 자료(고객명단.csv)의 내용이 실제로 들어간다(검수 GD2)
  const sent=lastPrompts(t);
  assert.match(sent,/단골손님/,'새 자료 내용이 심사 요청에 들어간다');
  assert.match(sent,/300만 원/,'원래 자료도 함께 들어간다');
  const stored=JSON.parse(await fs.readFile(await t.consentFile(),'utf8'));
  assert.equal(stored.dataSignature,dataSignature(v.pending.data));
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.extra,t.ledger]}),{ok:true},'새 목록으로 동의한 뒤에는 같은 목록이면 바로 심사');
  await t.idle();
});

test('같은 이름의 회사 자료라도 내용(크기)이 바뀌면 다시 묻는다', async () => {
  const t=await setup();
  await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]});await t.consent();await t.idle();
  await fs.writeFile(t.ledger,'월,매출\n10월,300만 원\n11월,420만 원\n');
  const before=starts(t),beforeTurns=turns(t);
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent',reconsent:true});
  assert.equal(starts(t),before);
  assert.equal(turns(t),beforeTurns,'바뀐 장부로 차례를 부르지 않는다(2차 검수 GC2)');
  assert.doesNotMatch(allPrompts(t),/420만 원/,'동의하지 않은 새 장부 줄은 어느 요청에도 없다');
});

test('다른 폴더의 이름 · 바이트 수가 같은 다른 매출장부.csv로 바꾸면 지문이 달라지고 다시 묻는다(검수 GC1 · GD3)', async () => {
  const t=await setup();
  const other=path.join(t.root,'다른폴더');await fs.mkdir(other,{recursive:true});
  const ledger2=path.join(other,'매출장부.csv');
  await fs.writeFile(ledger2,'월,매출\n10월,900만 원\n');
  const [s1,s2]=await Promise.all([fs.stat(t.ledger),fs.stat(ledger2)]);
  assert.equal(s1.size,s2.size,'바이트 수가 같은 두 장부다');
  await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]});
  const first=(await t.s.snapshot(t.a)).pending;
  await t.consent();await t.idle();
  assert.match(lastPrompts(t),/300만 원/);
  const before=starts(t),beforeTurns=turns(t);
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,ledger2]}),{ok:true,ask:'consent',reconsent:true},'내용이 다른 장부는 동의 없이 나가지 않는다');
  assert.equal(starts(t),before);
  assert.equal(turns(t),beforeTurns,'다시 동의하기 전에는 차례를 부르지 않는다(2차 검수 GC2)');
  assert.doesNotMatch(allPrompts(t),/900만 원/,'동의하지 않은 장부 내용은 어느 요청에도 없다');
  const v=await t.s.snapshot(t.a);
  assert.deepEqual(v.pending.data.map(d=>[d.name,d.size]),first.data.map(d=>[d.name,d.size]),'이름과 크기는 그대로다');
  assert.notEqual(v.pending.dataSignature,first.dataSignature,'내용 해시 때문에 지문이 다르다');
  assert.equal(v.pending.data[0].contentSha256,sha('월,매출\n10월,900만 원\n'));
  assert.equal(v.pending.reconsent,true);
  await t.consent();await t.idle();
  assert.ok(turns(t)>beforeTurns,'다시 동의한 뒤에야 차례를 부른다');
  const sent=lastPrompts(t);
  assert.match(sent,/900만 원/,'다시 동의한 뒤에는 새 장부 내용을 보낸다');
  assert.doesNotMatch(sent,/300만 원/,'옛 장부 내용은 보내지 않는다');
});

test('동의 창을 띄운 사이 다른 놓기로 목록이 바뀌면 옛 지문의 동의는 STALE_CONSENT로 막고 consent.json을 남기지 않는다(2차 검수 GB1 · GC7)', async () => {
  const t=await setup();
  // 화면은 본문만 놓은 목록을 띄웠다
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true,ask:'consent'});
  const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
  // 동의를 누르기 전에 다른 놓기가 장부를 붙였다
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  const now=(await t.s.snapshot(t.a)).pending.dataSignature;
  assert.notEqual(now,shown);
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:false,code:'STALE_CONSENT'});
  assert.equal(await t.consentFile(),null,'보지 못한 목록에 동의를 남기지 않는다');
  assert.equal(starts(t),0);
  assert.equal(turns(t),0);
  assert.doesNotMatch(allPrompts(t),/300만 원/);
  // 지문 없이 온 동의도 같은 까닭으로 막는다
  assert.deepEqual(await t.s.act(t.a,'consent'),{ok:false,code:'STALE_CONSENT'});
  assert.equal(await t.consentFile(),null);
  // 기다리는 목록은 그대로라 새 목록을 다시 보이고, 그 지문으로 동의하면 심사한다
  const v=await t.s.snapshot(t.a);
  assert.deepEqual(v.pending.data.map(d=>d.name),['매출장부.csv']);
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:now}),{ok:true});
  await t.idle();
  assert.equal(JSON.parse(await fs.readFile(await t.consentFile(),'utf8')).dataSignature,dataSignature(v.pending.data));
  assert.match(lastPrompts(t),/300만 원/);
});

// 본체의 거름(main.cjs solioBizplanArgs). 함수 본문을 중괄호 깊이로 끝까지 잘라 그대로 돌린다(본뜬 사본이 아니라 실제 배선을 시험한다)
function argsOfMain(){
  const src=require('node:fs').readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  const from=src.indexOf('const SOLIO_BIZPLAN_ACTIONS='),fnAt=src.indexOf('function solioBizplanArgs(',from);
  assert.ok(from>=0&&fnAt>from,'main.cjs에서 solioBizplanArgs를 찾았다');
  let depth=0,i=src.indexOf('{',fnAt);
  for(;i<src.length;i++){if(src[i]==='{')depth++;else if(src[i]==='}'&&--depth===0)break;}
  return new Function('path',src.slice(from,i+1)+'\nreturn solioBizplanArgs;')(path);
}
/* 화면이 쥐는 진짜 다리(preload.cjs)를 진짜 거름을 거쳐 이 시험의 본체에 잇는다. contextBridge는 배열과 평범한 객체, 파일만 그대로 건네고
   FileList 같은 다른 것은 빈 객체로 만든다(Electron 44.10.0에서 잰 것). 시험의 다리도 똑같이 한다 */
class DroppedFile{constructor(p){this.at=p;this.name=path.basename(p);}}
class FileList{constructor(files){this.length=files.length;files.forEach((f,i)=>{this[i]=f;});}item(i){return this[i]||null;}[Symbol.iterator](){return Array.prototype[Symbol.iterator].call(this);}}
const across=v=>Array.isArray(v)?v.map(across):v instanceof DroppedFile||!v||typeof v!=='object'?v:Object.getPrototypeOf(v)===Object.prototype?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,across(x)])):{};
function bridgeOf(t){
  const solioBizplanArgs=argsOfMain(),out={},heard=new Set();
  const invoke=async(ch,action,args)=>{
    if(ch==='synk:solio-bizplan-snapshot')return t.s.snapshot(t.a);
    if(ch!=='synk:solio-bizplan-action')return null;
    const value=solioBizplanArgs(action,args===undefined?undefined:JSON.parse(JSON.stringify(args)));
    return value?t.s.act(t.a,action,value):{ok:false,code:'VALUE'};
  };
  require('node:vm').runInNewContext(require('node:fs').readFileSync(path.join(__dirname,'../src/preload.cjs'),'utf8'),{process:{argv:[]},require:()=>({contextBridge:{exposeInMainWorld:(k,v)=>{out[k]=v;}},
    ipcRenderer:{invoke,send(){},on(){},removeListener(){}},webUtils:{getPathForFile:f=>{if(!(f instanceof DroppedFile))throw new TypeError('파일이 아니다');return f.at;}}})});
  const real=out.synkDesktop.solioBizplan;
  return {snapshot:()=>real.snapshot(),act:(...a)=>real.act(...a.map(across)),dropFiles:files=>real.dropFiles(across(files)),onChanged:fn=>{heard.add(fn);return()=>heard.delete(fn);}};
}
test('실제 길: 계획서를 끌어 놓고 「동의하고 심사받기」를 누르면 방과 다리, 본체를 거쳐 심사가 시작된다(2026-12-26)', async () => {
  const {createSolioBizplanRoom}=await import('../renderer/solio-bizplan-room.mjs');
  const t=await setup(),room=createSolioBizplanRoom({api:bridgeOf(t),setTimer:()=>0,clearTimer:()=>{}});
  room.open();await room.refresh();
  // 화면이 놓은 파일을 받는 꼴은 배열이 아니라 FileList다
  await room.drop(new FileList([new DroppedFile(t.plan),new DroppedFile(t.ledger)]));
  assert.deepEqual(room.scene().consent?.files.map(f=>f.name),['계획서.md','매출장부.csv'],'놓은 파일이 본체까지 간다');
  await room.act('consent');
  await t.idle();await room.refresh();
  assert.equal(starts(t),1,'심사가 시작된다');
  assert.equal(room.scene().kind,'result');
  assert.equal(JSON.parse(await fs.readFile(await t.consentFile(),'utf8')).dataSignature.length,64);
  room.close();
});

/* 「동의하고 심사받기」를 누른 뒤 본체가 원본을 다시 읽고 동의를 적는 사이에도 창에는 「그만두기」가 떠 있다. 어느 때에 눌러도 계획서는 나가지 않고,
   방금 누른 동의도 남지 않는다(남으면 다음에 놓을 때 묻지 않고 보낸다). 그 앞에 하신 동의는 그대로다(2026-12-26) */
const real=require('node:fs/promises');
const roomOf=async(t,api=bridgeOf(t))=>{const {createSolioBizplanRoom}=await import('../renderer/solio-bizplan-room.mjs');const room=createSolioBizplanRoom({api,setTimer:()=>0,clearTimer:()=>{}});room.open();await room.refresh();return room;};
const savedConsent=async t=>{const f=await t.consentFile();return f?JSON.parse(await fs.readFile(f,'utf8')):null;};
test('그만두기: 동의를 누른 뒤 어느 때에 눌러도 계획서를 보내지 않고, 방금 한 동의는 거두고 앞서 한 동의는 그대로 둔다', async () => {
  // 원본을 다시 읽을 때, 동의를 적을 때, 적은 뒤 한 번 더 읽을 때
  for(const [when,nth] of [['계획서.md',1],['.consent.json',1],['계획서.md',2]])for(const before of [false,true]){
    let hook=null,seen=0;
    const io={...real,open:async(p,...rest)=>{if(hook&&path.basename(p).startsWith(when)&&++seen===nth){const h=hook;hook=null;h();await new Promise(r=>setTimeout(r,30));}return real.open(p,...rest);}};
    const t=await setup({io}),room=await roomOf(t),name=`${when} ${nth}번째${before?', 앞서 한 동의가 있다':''}`;
    if(before){await t.s.act(t.a,'drop',{paths:[t.plan]});await t.consent();await t.idle();}
    const had=await savedConsent(t),sent=starts(t);
    await room.drop([new DroppedFile(t.plan),new DroppedFile(t.ledger)]);
    assert.ok(room.scene().consent,name);
    let cancel=null;
    hook=()=>{cancel=room.act('cancel');assert.equal(room.scene().consent,undefined,name+': 누르는 순간 창이 닫힌다');};
    await room.act('consent');await cancel;await t.idle();await room.refresh();
    assert.equal(hook,null,name+': 그 사이에 눌렀다');
    assert.equal(starts(t),sent,name+': 심사를 열지 않는다');
    assert.doesNotMatch(allPrompts(t),/300만 원/,name);
    assert.deepEqual(await savedConsent(t),had,name);
    const sc=room.scene();
    assert.deepEqual([sc.consent,sc.notice,sc.live],[undefined,'',''],name+': 조용히 돌아간다');
    // 같은 파일을 다시 놓으면 다시 여쭙는다
    await room.drop([new DroppedFile(t.plan),new DroppedFile(t.ledger)]);
    assert.ok(room.scene().consent,name);
    assert.equal(starts(t),sent,name);
    room.close();
  }
});
test('그만두기: 심사가 막 시작된 뒤에 눌렸으면 멈추기로 듣고, 방금 한 동의도 거둔다', async () => {
  const t=await setup();let open=null;
  t.server.start=(chars,{signal}={})=>{t.server.calls.push(['start',chars]);return new Promise((resolve,reject)=>{open=resolve;signal.addEventListener('abort',()=>reject(Object.assign(new Error('x'),{code:'CANCELLED'})),{once:true});});};
  await t.s.act(t.a,'drop',{paths:[t.plan]});
  const going=t.consent();
  while(!open)await new Promise(r=>setTimeout(r,5));
  assert.deepEqual(await t.s.act(t.a,'cancel'),{ok:true});
  assert.deepEqual(await Promise.race([going,new Promise(r=>setTimeout(r,3000,'멈추지 않았다'))]),{ok:false,code:'CANCELLED'});
  const v=await t.idle();
  assert.deepEqual([turns(t),v.pending,v.consent,v.notice],[0,null,null,{code:'CANCELLED',counted:false}]);
});

test('그만두셨는데 동의 기록을 지우지 못해도, 다음에 놓으시면 다시 여쭙는다. 다시 동의하시면 그때부터는 여쭙지 않는다', async () => {
  let locked=false;
  const io={...real,rm:async(p,...rest)=>{if(locked&&path.basename(p)==='consent.json')throw Object.assign(new Error('EBUSY'),{code:'EBUSY'});return real.rm(p,...rest);}};
  const t=await setup({io}),open=t.server.start;
  t.server.start=async()=>{throw Object.assign(new Error('NETWORK'),{code:'NETWORK'});};
  await t.s.act(t.a,'drop',{paths:[t.plan]});await t.consent();
  locked=true;await t.s.act(t.a,'cancel');
  t.server.start=open;
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true,ask:'consent'});
  assert.ok(await savedConsent(t),'지우지 못한 기록이 정말 남아 있다');
  assert.equal(starts(t),0);
  assert.deepEqual(await t.consent(),{ok:true});await t.idle();
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true});await t.idle();
  assert.equal(starts(t),2);
});
/* 새로 놓은 계획서의 창이 뜨기 전에 앞 창의 단추가 눌린다. 함께 보내는 자료가 없거나 같으면 자료 목록만으로는 두 창이 갈리지 않는다(2026-12-26) */
test('동의는 창에 뜬 계획서에만 걸린다. 다른 계획서를 놓은 바로 뒤 앞 창에서 누르셨으면 보내지 않고 새 창에서 다시 여쭙는다', async () => {
  for(const kinds of [[],['ledger']]){
    const t=await setup(),other=path.join(t.docs,'다른계획서.md'),data=kinds.map(k=>t[k]);
    await fs.writeFile(other,PLAN+'\n# 따로 둔 투자 조건\n아직 아무에게도 보이지 않은 글입니다.');
    await t.s.act(t.a,'drop',{paths:[t.plan,...data]});
    const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
    await t.s.act(t.a,'drop',{paths:[other,...data]});
    assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:false,code:'STALE_CONSENT'});
    assert.deepEqual([starts(t),turns(t),await savedConsent(t)],[0,0,null]);
    assert.equal((await t.s.snapshot(t.a)).pending.plan.name,'다른계획서.md');
    assert.deepEqual(await t.consent(),{ok:true},'새 창을 보고 누르시면 그 계획서를 심사한다');await t.idle();
    assert.match(lastPrompts(t),/투자 조건/);
  }
});

/* 동의는 적었는데 심사를 시작하지 못했다. 창을 닫으면 까닭이 뒤쪽 화면에만 남고 파일도 다시 놓아야 한다. 창을 그대로 두고 그 안에서 말한다 */
test('시작하지 못한 심사: 동의 창이 그대로 서서 까닭을 말하고, 거기서 다시 누르면 시작한다. 그만두면 방금 한 동의도 거둔다', async () => {
  for(const [code,say] of [['NETWORK',/인터넷 연결을 본 뒤 다시 눌러 주세요/],['LOGIN',/로그인이 풀려/],['DAILY_LIMIT',/내일 다시 놓아 주세요/],['NOT_CONFIGURED',/아직 열지 못했습니다/]]){
    const t=await setup(),room=await roomOf(t),open=t.server.start;
    t.server.start=async()=>{throw Object.assign(new Error(code),{code});};
    await room.drop([new DroppedFile(t.plan)]);await room.act('consent');await room.refresh();
    assert.match(room.scene().consent?.why||'',say,code);
    assert.equal(turns(t),0);
    if(code==='LOGIN'){
      await room.act('cancel');await room.refresh();
      assert.deepEqual([room.scene().consent,room.scene().notice,await savedConsent(t)],[undefined,'',null]);
    }else{
      t.server.start=open;
      await room.act('consent');await t.idle();await room.refresh();
      assert.deepEqual([starts(t),room.scene().kind],[1,'result'],code);
    }
    room.close();
  }
  // 지난 동의로 묻지 않고 시작한 심사가 막히면 창을 새로 띄우지 않고 놓는 자리에서 말한다
  const t=await setup(),room=await roomOf(t),open=t.server.start;
  await room.drop([new DroppedFile(t.plan)]);await room.act('consent');await t.idle();await room.refresh();
  t.server.start=async()=>{throw Object.assign(new Error('NETWORK'),{code:'NETWORK'});};
  await room.drop([new DroppedFile(t.plan)]);await room.refresh();
  assert.deepEqual([room.scene().consent,/다시 놓아 주세요/.test(room.scene().notice)],[undefined,true]);
  room.close();
});
test('시작하지 못한 심사: 무료를 다 썼거나 사장님이 멈추셨으면 동의 창을 다시 띄우지 않는다', async () => {
  const used=await setup(),a=await roomOf(used);
  used.server.start=async()=>{throw Object.assign(new Error('x'),{code:'FREE_USED_UP'});};
  await a.drop([new DroppedFile(used.plan)]);await a.act('consent');await a.refresh();
  assert.deepEqual([a.scene().kind,a.scene().consent],['used-up',undefined]);
  a.close();
  const t=await setup(),b=await roomOf(t);let open=false;
  t.server.start=(chars,{signal}={})=>new Promise((resolve,reject)=>{open=true;signal.addEventListener('abort',()=>reject(Object.assign(new Error('x'),{code:'CANCELLED'})),{once:true});});
  await b.drop([new DroppedFile(t.plan)]);
  const going=b.act('consent');
  while(!open)await new Promise(r=>setTimeout(r,5));
  await b.act('stop');await going;await b.refresh();
  assert.deepEqual([b.scene().kind,b.scene().consent,b.scene().notice],['empty',undefined,'심사를 멈췄습니다. 무료 심사는 쓰지 않았습니다.']);
  b.close();
});
test('동의를 이 PC에 적지 못하면 저장하지 못했다고 말하고 심사를 시작하지 않는다', async () => {
  for(const code of ['ENOSPC','EACCES','EPERM','EROFS','EIO','EBUSY']){
    const io={...real,open:async(p,...rest)=>{if(path.basename(p).startsWith('.consent.json'))throw Object.assign(new Error(code),{code});return real.open(p,...rest);}};
    const t=await setup({io}),room=await roomOf(t);
    await room.drop([new DroppedFile(t.plan)]);await room.act('consent');
    assert.equal(room.scene().consent?.why,'동의하신 것을 이 PC에 저장하지 못해 심사를 시작하지 않았습니다. 저장 공간이 남아 있는지 보시고 다시 눌러 주세요. 보낸 것은 없습니다.',code);
    assert.equal(starts(t),0);
    room.close();
  }
});

test('실제 IPC 길: main.cjs의 solioBizplanArgs가 동의 지문(dataSignature)을 건네고, 틀린 꼴은 막는다(3차 검수 CB2)', () => {
  const solioBizplanArgs=argsOfMain();
  const sig='a'.repeat(64);
  assert.deepEqual(solioBizplanArgs('consent',{dataSignature:sig}),{dataSignature:sig},'지문이 본체까지 건너간다');
  assert.deepEqual(solioBizplanArgs('consent',{dataSignature:'none',extra:1}),{dataSignature:'none'},'다른 칸은 떨어진다');
  for(const bad of [undefined,{},{dataSignature:'../x'},{dataSignature:'A'.repeat(64)},{dataSignature:['none']},{dataSignature:'a'.repeat(63)}])
    assert.equal(solioBizplanArgs('consent',bad),null,'틀린 지문은 건너가지 않는다: '+JSON.stringify(bad));
  assert.deepEqual(solioBizplanArgs('cancel',{dataSignature:sig}),{},'다른 동작은 그대로 빈 인자');
});

test('동의 창을 띄운 뒤 같은 경로의 회사 자료 내용이 바뀌면 옛 지문의 동의는 STALE_CONSENT로 막고 새 지문으로 다시 보인다(3차 검수 GB1)', async () => {
  const t=await setup();
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
  // 같은 경로의 장부를 바꾼다(이름은 같고 내용만 다르다)
  await fs.writeFile(t.ledger,'월,매출\n10월,999만 원\n');
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:false,code:'STALE_CONSENT'});
  assert.equal(await t.consentFile(),null,'보지 못한 내용에 동의를 남기지 않는다');
  assert.equal(starts(t),0);assert.equal(turns(t),0);
  assert.doesNotMatch(allPrompts(t),/999만 원/);
  const v=await t.s.snapshot(t.a);
  assert.notEqual(v.pending.dataSignature,shown,'기다리는 목록이 디스크의 새 지문으로 바뀐다');
  assert.equal(v.pending.data[0].contentSha256,sha('월,매출\n10월,999만 원\n'));
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:false,code:'STALE_CONSENT'},'옛 지문으로는 다시 해도 막힌다');
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:v.pending.dataSignature}),{ok:true},'새 목록을 보고 동의하면 심사한다');
  await t.idle();
  assert.equal(JSON.parse(await fs.readFile(await t.consentFile(),'utf8')).dataSignature,dataSignature(v.pending.data));
  assert.match(lastPrompts(t),/999만 원/);
});

test('consent.json을 쓰는 사이 다른 놓기가 기다리는 목록을 바꾸면 그 새 목록으로 심사를 시작하지 않는다(3차 검수 GB2 · CB1)', async () => {
  const real=require('node:fs/promises');let hook=null;
  const io={...real,open:async(p,...rest)=>{if(hook&&path.basename(p).startsWith('.consent.json')){const h=hook;hook=null;await h();}return real.open(p,...rest);}};
  const t=await setup({io});
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true,ask:'consent'});
  const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
  // 본문만 띄운 동의를 쓰는 동안 장부를 붙인 새 놓기가 들어온다
  hook=async()=>{assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});};
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:false,code:'STALE_CONSENT'});
  assert.equal(hook,null,'쓰는 도중에 새 놓기가 실제로 들어왔다');
  assert.equal(starts(t),0,'보지 못한 장부가 든 목록으로 표를 열지 않는다');
  assert.equal(turns(t),0);
  assert.doesNotMatch(allPrompts(t),/300만 원/);
  const v=await t.s.snapshot(t.a);
  assert.deepEqual(v.pending.data.map(d=>d.name),['매출장부.csv'],'새 목록은 다시 동의를 기다린다');
  assert.equal(v.pending.reconsent,true,'본문만의 동의는 장부를 덮지 않는다');
  // 쓰는 도중 취소로 목록이 사라져도 시작하지 않는다
  await t.s.act(t.a,'cancel');
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent',reconsent:true});
  const sig=(await t.s.snapshot(t.a)).pending.dataSignature;
  hook=async()=>{await t.s.act(t.a,'cancel');};
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:sig}),{ok:false,code:'CANCELLED'},'그만둔 것을 목록이 바뀌었다고 하지 않는다');
  assert.equal(starts(t),0);
});

test('재조회 없이 저장해 둔 지문으로 동의해도, 그사이 계획서 본문이 바뀌었으면 PLAN_CHANGED로 멈추고 아무것도 보내지 않는다(3차 검수 GD1)', async () => {
  const t=await setup();
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  // 화면이 띄울 때 받아 둔 지문(다시 읽지 않는다)
  const stored=(await t.s.snapshot(t.a)).pending.dataSignature;
  await fs.writeFile(t.plan,PLAN+'\n# 비밀 메모\n아직 공개하지 않은 투자 조건입니다.');
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:stored}),{ok:false,code:'PLAN_CHANGED'});
  assert.equal(await t.consentFile(),null,'바뀐 계획서에 동의를 남기지 않는다');
  assert.equal(starts(t),0);assert.equal(turns(t),0);
  assert.doesNotMatch(allPrompts(t),/투자 조건/);
  const v=await t.s.snapshot(t.a);
  assert.equal(v.pending,null,'옛 목록은 걷는다');
  assert.equal(v.notice.code,'PLAN_CHANGED');
  // 바뀐 파일을 다시 놓으면 새 판으로 묻는다
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  assert.deepEqual(await t.consent(),{ok:true});
  await t.idle();
  assert.match(lastPrompts(t),/투자 조건/);
});

test('지문이 없는 옛 consent.json: 본문만 놓으면 바로 심사하고, 회사 자료를 붙이면 다시 묻는다', async () => {
  const t=await setup();
  await t.s.act(t.a,'drop',{paths:[t.plan]});await t.consent();await t.idle();
  const file=await t.consentFile();
  await fs.writeFile(file,JSON.stringify({at:Date.UTC(2026,10,30)}));
  assert.deepEqual((await t.s.snapshot(t.a)).consent,{at:Date.UTC(2026,10,30)});
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true},'회사 자료가 없으면 옛 동의로 심사');
  await t.idle();
  const before=starts(t);
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent',reconsent:true});
  assert.equal(starts(t),before,'옛 동의는 회사 자료를 덮지 않는다');
});

test('본문만 동의한 뒤 회사 자료를 붙이면 다시 묻고, 자료를 빼고 본문만 놓으면 묻지 않는다', async () => {
  const t=await setup();
  await t.s.act(t.a,'drop',{paths:[t.plan]});await t.consent();await t.idle();
  assert.equal(JSON.parse(await fs.readFile(await t.consentFile(),'utf8')).dataSignature,'none');
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent',reconsent:true});
  await t.s.act(t.a,'cancel');
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan]}),{ok:true});
  await t.idle();
});

test('깨진 지문 값이 든 consent.json은 지문 없는 옛 동의로 읽는다', async () => {
  const t=await setup();
  await t.s.act(t.a,'drop',{paths:[t.plan]});await t.consent();await t.idle();
  await fs.writeFile(await t.consentFile(),JSON.stringify({at:5,dataSignature:'../../evil'}));
  assert.deepEqual((await t.s.snapshot(t.a)).consent,{at:5});
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent',reconsent:true});
});

/* 사업계획서 방 화면과 사람 멘토 화면의 오가기(검수 GA7 · GA8). 실제 DOM 대신 이 시험에 필요한 만큼만 흉내 낸 작은 문서를 쓴다 */
function fakeDocument(){
  const doc={activeElement:null};
  const kebab=k=>k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase());
  const parsePart=part=>{const m=part.match(/^([a-z0-9]*)/i);const tag=m[1]||null;const classes=[...part.matchAll(/\.([\w-]+)/g)].map(x=>x[1]);const attrs=[...part.matchAll(/\[([\w-]+)\]/g)].map(x=>x[1]);return {tag,classes,attrs};};
  const matchPart=(el,p)=>el.nodeType===1&&(!p.tag||el.tagName===p.tag.toUpperCase())&&p.classes.every(c=>el.classList.contains(c))&&p.attrs.every(a=>el.hasAttribute(a));
  const matches=(el,sel)=>{
    const parts=sel.trim().split(/\s+/).map(parsePart);
    if(!matchPart(el,parts[parts.length-1]))return false;
    let i=parts.length-2,cur=el.parentNode;
    while(i>=0&&cur){if(matchPart(cur,parts[i]))i--;cur=cur.parentNode;}
    return i<0;
  };
  class Node_{constructor(){this.parentNode=null;}}
  class Text_ extends Node_{constructor(t){super();this.nodeType=3;this.textContent=String(t);}}
  class El extends Node_{
    constructor(tag){
      super();this.nodeType=1;this.tagName=String(tag).toUpperCase();this.attrs=new Map();this.kids=[];this.listeners=new Map();this.scrollTop=0;this.clientHeight=600;
      const self=this;
      this.classList={add:(...c)=>{const s=new Set(self.className.split(/\s+/).filter(Boolean));c.forEach(x=>s.add(x));self.className=[...s].join(' ');},
        remove:(...c)=>{self.className=self.className.split(/\s+/).filter(x=>x&&!c.includes(x)).join(' ');},
        contains:c=>self.className.split(/\s+/).includes(c)};
      this.dataset=new Proxy({},{get:(_,k)=>typeof k==='string'&&self.attrs.has('data-'+kebab(k))?self.attrs.get('data-'+kebab(k)):undefined,
        set:(_,k,v)=>{self.attrs.set('data-'+kebab(k),String(v));return true;}});
    }
    get className(){return this.attrs.get('class')||'';}
    set className(v){this.attrs.set('class',String(v));}
    set textContent(v){this.replaceChildren(new Text_(v));}
    get textContent(){return this.kids.map(k=>k.textContent).join('');}
    setAttribute(k,v){this.attrs.set(k,String(v));}
    getAttribute(k){return this.attrs.has(k)?this.attrs.get(k):null;}
    hasAttribute(k){return this.attrs.has(k);}
    removeAttribute(k){this.attrs.delete(k);}
    append(...n){for(const x of n){const c=typeof x==='string'?new Text_(x):x;if(c.parentNode)c.parentNode.kids=c.parentNode.kids.filter(k=>k!==c);c.parentNode=this;this.kids.push(c);}}
    replaceChildren(...n){for(const k of this.kids)k.parentNode=null;this.kids=[];this.append(...n);}
    get firstChild(){return this.kids[0]||null;}
    get childNodes(){return this.kids;}
    contains(n){for(let c=n;c;c=c.parentNode)if(c===this)return true;return false;}
    *walk(){for(const k of this.kids)if(k.nodeType===1){yield k;yield* k.walk();}}
    querySelectorAll(sel){return [...this.walk()].filter(e=>matches(e,sel));}
    querySelector(sel){return this.querySelectorAll(sel)[0]||null;}
    closest(sel){for(let c=this;c&&c.nodeType===1;c=c.parentNode)if(matches(c,sel))return c;return null;}
    // 브라우저처럼, 초점을 받은 것이 보이게 그것이 든 창을 내린다
    focus(o){doc.activeElement=this;const d=o?.preventScroll?null:this.closest('.sbz-dialog');if(d&&d!==this)d.scrollTop=900;}
    getBoundingClientRect(){return {top:0,left:0,width:0,height:0};}
    addEventListener(t,f){if(!this.listeners.has(t))this.listeners.set(t,new Set());this.listeners.get(t).add(f);}
    removeEventListener(t,f){this.listeners.get(t)?.delete(f);}
    fire(t,e={}){for(const f of [...(this.listeners.get(t)||[])])f({target:this,preventDefault(){},...e});}
  }
  doc.createElement=t=>new El(t);
  doc.createElementNS=(ns,t)=>new El(t);
  doc.createTextNode=t=>new Text_(t);
  return doc;
}
const tick=async(n=5)=>{for(let i=0;i<n;i++)await new Promise(r=>setTimeout(r,0));};
const filesDrag=()=>({dataTransfer:{types:['Files'],files:[],dropEffect:''}});
async function mountRoom(){
  const {mountSolioBizplan}=await import('../renderer/solio-bizplan-view.mjs');
  const doc=fakeDocument(),host=doc.createElement('div');
  const api={snapshot:async()=>({ok:true,consent:null,free:{limit:3,used:0,left:3},ready:true,view:{}})};
  const mentorApi={snapshot:async()=>({ok:false,code:'SIGN_IN_REQUIRED'}),act:async()=>({ok:false,code:'VALUE'})};
  const v=mountSolioBizplan(host,{api,mentorApi,doc});
  v.open();await tick();
  const openMentor=async()=>{const b=host.querySelector('[data-act]')&&host.querySelectorAll('[data-act]').find(x=>x.dataset.act==='mentor-open');assert.ok(b,'사람 멘토 입구가 보인다');host.fire('click',{target:b});await tick();assert.ok(host.querySelector('.smt'),'멘토 화면이 섰다');};
  const bizplanShown=()=>!host.querySelector('.smt')&&!!host.querySelector('main.sbz-col');
  return {host,v,openMentor,bizplanShown};
}

test('멘토 화면을 연 뒤 방을 닫았다 다시 열거나 첫 화면 카드로 오면 멘토 화면을 내리고 사업계획서 화면을 바로 보인다(검수 GA7)', async () => {
  const r=await mountRoom();
  assert.ok(r.bizplanShown());
  await r.openMentor();
  r.v.close();
  assert.ok(!r.host.querySelector('.smt'),'닫으면 멘토 화면도 함께 내린다');
  r.v.open();await tick();
  assert.ok(r.bizplanShown(),'다시 열면 사업계획서 본 화면이다');
  await r.openMentor();
  r.v.open();await tick();
  assert.ok(r.bizplanShown(),'열린 채로 open()을 불러도 멘토 화면을 내린다');
  await r.openMentor();
  r.v.focus('k1');await tick();
  assert.ok(r.bizplanShown(),'첫 화면 카드에서 온 줄은 멘토 화면에 막히지 않는다');
  assert.equal(r.v.room.ui.focus,'k1');
  r.v.dispose();
});

test('멘토 화면이 열린 동안 끌어 온 파일은 방에 dragging 자국을 남기지 않고, 멘토 화면을 열 때 남은 자국도 지운다(검수 GA8)', async () => {
  const r=await mountRoom();
  r.host.fire('dragenter',filesDrag());
  assert.ok(r.host.classList.contains('dragging'));
  await r.openMentor();
  assert.ok(!r.host.classList.contains('dragging'),'멘토 화면을 열면 남은 자국을 지운다');
  r.host.fire('dragenter',filesDrag());r.host.fire('dragenter',filesDrag());r.host.fire('dragover',filesDrag());
  assert.ok(!r.host.classList.contains('dragging'),'멘토 화면 위로 끌어 와도 자국을 붙이지 않는다');
  r.host.fire('drop',filesDrag());
  r.v.open();await tick();
  assert.ok(r.bizplanShown());
  assert.ok(!r.host.classList.contains('dragging'),'멘토 화면을 닫아도 자국이 남지 않는다');
  // 세던 깊이도 남지 않았다: 닫은 뒤 한 번 들어오면 실제로 자국이 붙고, 한 번 나가면 사라진다(2차 검수 GC3)
  r.host.fire('dragenter',filesDrag());
  assert.ok(r.host.classList.contains('dragging'),'멘토 화면을 닫은 뒤에는 끌어 온 파일에 자국이 다시 붙는다');
  r.host.fire('dragleave',filesDrag());
  assert.ok(!r.host.classList.contains('dragging'),'남은 dragDepth가 없다');
  r.v.dispose();
});

test('판이 늦게 와 장면이 바뀌어도 사무실 하위 탭 안의 초점은 뺏지 않고, 찾기 단추 · 방 안 · 빈 곳의 초점은 맨 위 문장으로 옮긴다(GPT 검수 GA2 · Fable CA4)', async () => {
  const viewSrc=require('./fixtures/orb-face-source.mjs').readFileSync(path.join(__dirname,'../renderer/orb-face-view.mjs'),'utf8');
  assert.match(viewSrc,/class="office-subnav"[^>]*data-office-subnav/,'실제 화면의 사무실 하위 탭 줄에 data-office-subnav 속성이 있다');
  const {mountSolioBizplan}=await import('../renderer/solio-bizplan-view.mjs');
  for(const where of ['subnav','palette','inside','none']){
    const doc=fakeDocument(),host=doc.createElement('div'),nav=doc.createElement('nav'),tab=doc.createElement('button'),pal=doc.createElement('button');
    nav.setAttribute('data-office-subnav','');nav.append(tab);
    let answer;const late=new Promise(r=>{answer=r;});
    const api={snapshot:()=>late};
    const v=mountSolioBizplan(host,{api,doc});
    v.open();await tick();
    if(where==='subnav')tab.focus();else if(where==='palette')pal.focus();else if(where==='inside')host.focus();else doc.activeElement=null;
    answer({ok:true,consent:null,free:{limit:3,used:0,left:3},ready:true,view:{}});await tick();
    const head=host.querySelector('.sbz-h');
    assert.ok(head,'판이 와서 맨 위 문장이 선다');
    if(where==='subnav')assert.equal(doc.activeElement,tab,'하위 탭의 초점이 남는다');
    else assert.equal(doc.activeElement,head,where+': 맨 위 문장으로 옮긴다');
    v.dispose();
  }
});

test('심사를 시작하지 못해 동의 창이 다시 서면, 초점은 단추에 두고 창은 까닭이 있는 맨 위부터 보인다(2026-12-26)', async () => {
  const {mountSolioBizplan}=await import('../renderer/solio-bizplan-view.mjs');
  const doc=fakeDocument(),host=doc.createElement('div'),plan={name:'계획서.md',size:1,chars:10};
  let snap={ok:true,consent:null,free:{limit:3,used:0,left:3},ready:true,view:{},busy:{at:1,stage:'open',part:0,total:0,title:'',plan,data:[]}};
  const v=mountSolioBizplan(host,{api:{snapshot:async()=>snap},doc});
  v.open();await tick();
  assert.equal(host.querySelector('.sbz-dialog'),null);
  snap={...snap,busy:null,pending:{plan,data:[],dataSignature:'a'.repeat(64),reconsent:false,agreed:true},notice:{code:'NETWORK'}};await v.room.refresh();
  const dialog=host.querySelector('.sbz-dialog');
  assert.ok(dialog.querySelector('.sbz-notice'));
  assert.deepEqual([doc.activeElement.dataset.act,dialog.scrollTop],['consent',0]);
  v.dispose();
});

// ── r4 본체(desktop/src/solio-bizplan.cjs) 회귀: GA18 · GA19 ──
test('r4 GA19: consent.json을 쓰는 사이 같은 경로의 회사 자료 내용이 바뀌면 CONSENT_CHANGED로 멈추고, 동의하지 않은 내용으로 심사를 시작하지 않는다', async () => {
  const real=require('node:fs/promises');let hook=null;
  const io={...real,open:async(p,...rest)=>{if(hook&&path.basename(p).startsWith('.consent.json')){const h=hook;hook=null;await h();}return real.open(p,...rest);}};
  const t=await setup({io});
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
  // 쓰기 직전 확인은 지났고, consent.json을 쓰는 그 사이에 장부가 바뀐다
  hook=async()=>{await fs.writeFile(t.ledger,'월,매출\n10월,777만 원\n');};
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:false,code:'CONSENT_CHANGED'});
  assert.equal(hook,null,'쓰는 도중에 장부가 실제로 바뀌었다');
  assert.equal(starts(t),0,'동의하지 않은 내용으로 표를 열지 않는다');
  assert.equal(turns(t),0);
  assert.doesNotMatch(allPrompts(t),/777만 원/);
  const v=await t.s.snapshot(t.a);
  assert.notEqual(v.pending.dataSignature,shown,'기다리는 목록이 디스크의 새 지문으로 바뀐다');
  assert.equal(v.pending.data[0].contentSha256,sha('월,매출\n10월,777만 원\n'));
  assert.equal(v.pending.reconsent,true,'옛 지문으로 남은 동의는 새 내용을 덮지 않는다');
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:v.pending.dataSignature}),{ok:true},'새 목록을 보고 동의하면 심사한다');
  await t.idle();
  assert.match(lastPrompts(t),/777만 원/);
});

test('r4 GA18: 겹친 두 동의는 한 줄로 돌고, 앞 동의가 바꿔 끼운 목록을 뒤 동의가 제자리 수정으로 덮어 보지 못한 내용으로 심사하지 않는다', async () => {
  const real=require('node:fs/promises');let hook=null;
  const io={...real,open:async(p,...rest)=>{if(hook&&path.basename(p).startsWith('.consent.json')){const h=hook;hook=null;await h();}return real.open(p,...rest);}};
  const t=await setup({io});
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
  // 첫 동의가 consent.json을 쓰는 사이 장부가 바뀌고 같은 지문의 두 번째 동의가 들어온다(두 번 누름 · 두 창).
  // 예전에는 두 번째 동의가 기다리는 목록을 제자리에서 새 내용으로 고쳐, 첫 동의가 같은 객체로 여기고 보지 못한 내용으로 심사했다
  let second=null;
  hook=async()=>{
    await fs.writeFile(t.ledger,'월,매출\n10월,888만 원\n');
    second=t.s.act(t.a,'consent',{dataSignature:shown});
    await Promise.race([second,new Promise(r=>setTimeout(r,300))]);
  };
  const first=await t.s.act(t.a,'consent',{dataSignature:shown});
  assert.equal(first.ok,false,'첫 동의는 바뀐 내용을 심사하지 않는다');
  assert.ok(['CONSENT_CHANGED','STALE_CONSENT'].includes(first.code),first.code);
  assert.deepEqual(await second,{ok:false,code:'STALE_CONSENT'},'두 번째 동의도 바뀐 목록에 동의를 남기지 않는다');
  assert.equal(starts(t),0);
  assert.equal(turns(t),0);
  assert.doesNotMatch(allPrompts(t),/888만 원/);
  const v=await t.s.snapshot(t.a);
  assert.equal(v.pending.data[0].contentSha256,sha('월,매출\n10월,888만 원\n'),'새 목록으로 다시 묻는다');
  assert.equal(v.pending.reconsent,true);
});

// ── 5차 본체(desktop/src/solio-bizplan.cjs) 회귀: GA17 ──
test('5차 GA17: 동의 뒤 심사가 회사 자료를 읽기 전에 같은 경로의 파일이 바뀌어도, 동의 때 확인한 내용으로 심사하고 바뀐 내용은 보내지 않는다', async () => {
  const real=require('node:fs/promises');let hook=null;
  // 심사 본체가 list.json을 쓰는(=동의 확인이 다 끝나고 심사가 자료를 읽기 직전) 그 사이에 장부가 바뀐다
  const io={...real,open:async(p,...rest)=>{if(hook&&path.basename(p).startsWith('.list.json')){const h=hook;hook=null;await h();}return real.open(p,...rest);}};
  const t=await setup({io});
  assert.deepEqual(await t.s.act(t.a,'drop',{paths:[t.plan,t.ledger]}),{ok:true,ask:'consent'});
  const shown=(await t.s.snapshot(t.a)).pending.dataSignature;
  hook=async()=>{await fs.writeFile(t.ledger,'월,매출\n10월,999만 원\n');};
  assert.deepEqual(await t.s.act(t.a,'consent',{dataSignature:shown}),{ok:true});
  await t.idle();
  assert.equal(hook,null,'심사 시작 뒤 장부가 실제로 바뀌었다');
  assert.match(lastPrompts(t),/300만 원/,'동의한 내용으로 심사한다');
  assert.doesNotMatch(allPrompts(t),/999만 원/,'동의하지 않은 새 내용은 보내지 않는다');
});
