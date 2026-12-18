import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {Store} from './store.mjs';
import {PULSE_UNSUBSCRIBE_LINE,createPulseMailService,pulseMailActed,pulseMailCompose,pulseMailMoment,pulseMailRecipient,pulseMailRelayKey,staffReplyPick,pulseFollowupReceiptAt,pulseFollowupReason,PULSE_MAIL_MOMENTS,PULSE_MAIL_OUTBOX,PULSE_MAIL_SECRET,PULSE_MAIL_SETTINGS,PULSE_FOLLOWUP_SENT} from './pulse-mail.mjs';
import {clientDeliveryIdentity} from './client-closeout.mjs';
import {PULSE_NOTICE_SENT,pulseReceiptNudgeReason,pulseNumbersDayDue,pulseNoticeReason} from './pulse-mail.mjs';

const RELAY='https://script.google.com/macros/s/AKfycbTESTrelay0123456789abcdef/exec';
const relaySource=await readFile(new URL('./pulse-mail-relay/relay.gs',import.meta.url),'utf8');
const answer=json=>({status:200,headers:{get:()=>null},body:{cancel:async()=>{}},text:async()=>JSON.stringify(json)});
const signed=bytes=>[...bytes].map(b=>b>127?b-256:b);

// 실제 relay.gs를 vm에서 돌리는 가짜 Apps Script 웹 앱 — POST는 302로 답 주소를 주고, GET이 그 답을 돌려준다.
function appsScript(getNow){
  const props=new Map(),sent=[];let pending=null;
  const ctx={BigInt,JSON,Math,Number,String,Date:class extends Date{static now(){return getNow();}},isFinite,parseInt,
    Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},
      newBlob:(v,type,name)=>({type,name,data:Buffer.from(v).toString('base64')}),base64Encode:v=>Buffer.from(v).toString('base64'),
      base64Decode:v=>signed(Buffer.from(v,'base64')),computeDigest:(_,v)=>signed(createHash('sha256').update(typeof v==='string'?v:Buffer.from(v),'utf8').digest()),formatDate:d=>new Date(d.getTime()+9*3600000).toISOString().slice(0,10).replaceAll('-','')},
    PropertiesService:{getScriptProperties:()=>({getProperty:n=>props.has(n)?props.get(n):null,setProperty:(n,v)=>props.set(n,String(v)),deleteProperty:n=>props.delete(n),getProperties:()=>Object.fromEntries(props)})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(JSON.parse(JSON.stringify(m)))},
    ContentService:{MimeType:{JSON:1},createTextOutput:text=>({text,setMimeType(){return this;}})}};
  vm.createContext(ctx);vm.runInContext(relaySource,ctx);
  const respond=(status,body,headers={})=>({status,headers:{get:name=>headers[name.toLowerCase()]??null},body:{cancel:async()=>{}},text:async()=>body});
  return {props,sent,
    async fetch(url,init){
      const href=String(url);
      if(init.method==='POST'){assert.equal(href,RELAY);assert.equal(init.redirect,'manual');pending=ctx.doPost({postData:{contents:init.body}}).text;return respond(302,'',{location:'https://script.googleusercontent.com/macros/echo?user_content_key=abc'});}
      assert.match(href,/^https:\/\/script\.googleusercontent\.com\/macros\/echo/);const body=pending;pending=null;return respond(200,body);
    }};
}

async function fixture(t,{stop=false,localeOf}={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-mail-'));const store=new Store(directory);
  let now='2026-11-08T03:00:00.000Z',service,override=null;const events=new Map(),calls=[];
  const clock=()=>now,ms=()=>Date.parse(now);
  const relay=appsScript(ms);
  t.after(async()=>{await service?.stop();store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  /* GD2(v3): 광고 메일에 적을 회사 전화 · 주소(합성 값). */ store.put('settings','company',{...store.get('settings','company'),contactPhone:'02-0000-0000',businessAddress:'서울시 합성구 시험로 1'});
  const admin=store.createUser({name:'관리자',email:'founder@synk.im',role:'admin'}),member=store.createUser({name:'담당',email:'staff@pulse-mail.example',role:'member'});
  const fetchImpl=async(url,init)=>{calls.push({url:String(url),method:init.method,body:init.body?JSON.parse(init.body):null});if(override){const next=override(url,init,calls.length);if(next)return next;}return relay.fetch(url,init);};
  const logs=[];
  const make=()=>createPulseMailService({store,clock,fetchImpl,notificationsFor:row=>(events.get(row.id)||[]).filter(item=>!item.hidden).map(({hidden,...item})=>item),emergencyStop:()=>stop,log:entry=>logs.push(entry),...(localeOf?{localeOf}:{})});
  service=make();
  const project=(patch={})=>{const id=randomUUID(),row={id,title:'합성 프로젝트',stage:'planning',inviteHash:'hash',inviteRevision:1,updatedAt:now,studio:{request:{answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'standard'},rounds:[],directionProposal:{status:'open'}}},...patch};store.put('clientProjects',id,row);events.set(id,[]);return row;};
  const event=(row,type,extra={})=>{const item={id:`client:${row.id}:${events.get(row.id).length+1}:${type}:${extra.resource??'r'}`,type,createdAt:now,readAt:null,...extra};delete item.resource;events.get(row.id).push(item);return item;};
  const advance=minutes=>{now=new Date(ms()+minutes*60000).toISOString();};
  const connect=async()=>{service.configure(admin,{relayUrl:RELAY});relay.props.set('SERVER_KEY_N',store.secret(PULSE_MAIL_SECRET).n);await service.ping(admin);return service.configure(admin,{enabled:true});};
  const outbox=()=>store.all(PULSE_MAIL_OUTBOX).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
  // redeploy: 같은 저장소에 서비스를 새로 띄운다(새 판이 오른 서버 — 메일 설정 · 함 · 알림 사건은 그대로).
  const redeploy=async()=>{await service.stop();service=make();return service;};
  return {store,admin,member,relay,calls,logs,project,event,advance,connect,outbox,redeploy,get service(){return service},set override(fn){override=fn;},get now(){return now;}};
}

test('메일 글: 제목 · 본문에 프로젝트 이름과 순간 줄, 줄바꿈 · 제어 문자 걷기, 열쇠 · 내부 번호 · 도구 이름 없음',()=>{
  const row={id:'p',inviteHash:'secret-hash',studio:{request:{answers:{name:'오미톡\r\nBcc: x@evil.test',contactName:'김\u0007손님',package:'standard'}}}};
  const {subject,body}=pulseMailCompose(row,'direction_proposed');
  assert.equal(subject,'〔SYNK PULSE〕 오미톡 Bcc: x@evil.test 광고, 방향을 골라 주세요');
  assert.doesNotMatch(subject+body,/[\r\u0007]|secret-hash|client:|Claude|GPT|Gemini|AI/);
  assert.match(body,/^김 손님님, SYNK PULSE입니다\.\n\n요청하신 내용은 그대로 두고/);
  // 판 4: 메일의 앱 주소는 다시 열기 판을 연다(주소창에 메일 주소는 없다).
  assert.match(body,/https:\/\/workspace\.synk\.im\/pulse-app\/\?open=mail\n/);assert.match(body,/「메일로 다시 열기」/);
  assert.match(body,/\n다음 할 일: 마음에 드는 방향 하나를 골라 주세요/);
  assert.match(pulseMailCompose({studio:{request:{answers:{package:'photo'}}}},'preview_ready').subject,/요청하신 광고 사진을 확인해 주세요$/);
  assert.match(pulseMailCompose({studio:{request:{answers:{}}}},'final_ready').body,/^안녕하세요, SYNK PULSE입니다/);
  const testSender={phone:'02-0000-0000',address:'서울시 합성구 시험로 1'};
  for(const moment of PULSE_MAIL_MOMENTS)assert.ok(pulseMailCompose(row,moment,'ko',null,testSender).subject.startsWith(moment.startsWith('followup_')?'(광고) 〔SYNK PULSE〕 ':'〔SYNK PULSE〕 '),moment);
  assert.throws(()=>pulseMailCompose(row,'followup_3d'),/전화번호와 주소/,'광고성 메일은 보낸 곳 전화 · 주소 없으면 조립 단계에서 차단(fail-closed)');
  // 접수 확인은 손님이 적은 글을 넣지 않는다(공개 의뢰서로 남의 주소에 임의 문장을 보내는 길이 되지 않게 — 판 4 Fable 설계 검토 2).
  const receipt=pulseMailCompose({...row,studio:{request:{...row.studio.request,number:'P-1110-AD6B'}}},'request_received');
  assert.equal(receipt.subject,'〔SYNK PULSE〕 의뢰를 받았어요 · P-1110-AD6B');assert.doesNotMatch(receipt.subject+receipt.body,/오미톡|Bcc|손님님|evil/);
  assert.match(receipt.body,/\n접수 번호: P-1110-AD6B\n/);assert.doesNotMatch(receipt.body,/[0-9A-F]예요/,'번호 끝 글자에 따라 받침이 갈리니 「예요」를 붙이지 않는다(11-10 운영 시험 주문)');assert.match(receipt.body,/의뢰하신 적이 없으면 이 메일은 지우셔도 돼요/);
  assert.equal(pulseMailCompose({studio:{request:{number:'P-1110-AD6B\nBcc',answers:{}}}},'request_received').subject,'〔SYNK PULSE〕 의뢰를 받았어요','꼴이 아닌 번호는 싣지 않는다');
  // 판 순간: 같은 종류의 앞 판이 있으면 「고친」, 결제 안내는 값 · 받으실 날 줄, 사진 첫 장은 사진 말.
  const rounds={studio:{request:{answers:{name:'오미톡'},rounds:[{round:1,kind:'script'},{round:2,kind:'script'},{round:3,kind:'images'}],directionProposal:{dueDate:'2026-11-20'}}}};
  assert.equal(pulseMailCompose(rounds,'draft_ready','ko',{id:'client:p:1:draft_ready:1'}).subject,'〔SYNK PULSE〕 오미톡 광고 글 콘티가 왔어요');
  assert.equal(pulseMailCompose(rounds,'draft_ready','ko',{id:'client:p:2:draft_ready:2'}).subject,'〔SYNK PULSE〕 오미톡 광고 고친 글 콘티가 왔어요');
  const images=pulseMailCompose(rounds,'images_ready','ko',{id:'client:p:3:draft_ready:3'});
  assert.equal(images.subject,'〔SYNK PULSE〕 오미톡 광고 장면 이미지가 왔어요');assert.match(images.body,/받으실 날\(11월 20일\)은 확인을 기다리는 날만큼 늦어져요\./);
  // 결제 안내(12-03 결제 카드): 메일은 앱의 「내 광고 방」으로 부르기만 하고 받는 계좌는 적지 않는다(금액과 계좌는 방에 적힌 안내가 기준).
  const paid={studio:{request:{answers:{name:'오미톡'},payment:{status:'requested',amount:290000,guide:'받는 계좌: 합성은행 123-456-7890123(시험용)'},directionProposal:{dueDate:'2026-11-20'}}}};
  const paidMail=pulseMailCompose(paid,'payment_requested');
  assert.match(paidMail.body,/결제 안내\(29만 원\)를 앱의 「내 광고 방」에 적어 두었어요\. 금액과 받는 계좌는 방에 적힌 안내가 기준이에요\./);
  assert.match(paidMail.body,/다음 할 일: 방의 결제 안내대로 결제해 주세요\. 결제하실 때 접수 번호를 함께 적어 주세요\./);
  assert.doesNotMatch(paidMail.subject+paidMail.body,/합성은행|7890123|받는 계좌:|나눈 말/,'메일에는 받는 계좌를 적지 않는다');
  const paidEn=pulseMailCompose(paid,'payment_requested','en');
  assert.match(paidEn.body,/We put the payment details \(KRW 290,000\) in “My ad room” in the app\. Always use the amount and account shown there\./);
  assert.match(paidEn.body,/Next: pay as described in the payment details in your room, and add your reference number when you pay\./);assert.doesNotMatch(paidEn.body,/합성은행|7890123|[가-힣]/);
  const confirmed={studio:{request:{answers:{name:'오미톡'},payment:{status:'confirmed',dueDate:'2026-11-24'},directionProposal:{dueDate:'2026-11-20'}}}};
  assert.match(pulseMailCompose(confirmed,'images_ready').body,/받으실 날\(11월 24일\)/,'결제 확인 때 정한 날이 방향 제안의 날을 대신한다');
  assert.equal(pulseMailCompose({studio:{request:{answers:{package:'photo'},rounds:[{round:1,kind:'images'}]}}},'images_ready','ko',{id:'client:p:1:draft_ready:1'}).subject,'〔SYNK PULSE〕 요청하신 광고 첫 장이 왔어요');
  assert.doesNotMatch(pulseMailCompose({studio:{request:{answers:{}}}},'final_ready').body,/받으실 날/,'납품 메일에는 기다림 줄이 없다');
});

test('메일 순간 · 받는 사람: 판은 글 콘티 · 장면 이미지 순간으로 나뉘고(판 4), 담당자 주소가 앞서고 끄면 없음',()=>{
  const row={studio:{request:{answers:{email:'a@example.com'},rounds:[{round:1,kind:'images'},{round:2,kind:'images'},{round:3,kind:'script'}]}}};
  const draft=round=>pulseMailMoment(row,{type:'draft_ready',id:`client:p:9:draft_ready:${round}`});
  assert.deepEqual([draft(1),draft(2),draft(3),draft(4)],['images_ready','images_ready','draft_ready',null]);
  // 운영 조각 2-B: 담당자 답은 메일 순간이고, 자동 안내는 아니다.
  assert.equal(pulseMailMoment(row,{type:'staff_reply',id:'x'}),'staff_reply');assert.equal(pulseMailMoment(row,{type:'auto_reply',id:'x'}),null);
  assert.equal(pulseMailMoment(row,{type:'request_asked',id:'x'}),'request_asked');assert.equal(pulseMailMoment(row,{type:'payment_requested',id:'x'}),'payment_requested');
  assert.equal(pulseMailMoment(row,{type:'request_received',id:'x'}),null,'접수 확인은 알림 사건으로 넣지 않는다(접수 때 함에 바로)');
  // P2-8: 결제 확인도 손님 메일로 알린다. 추가 서비스는 견적 · 시작 · 마침으로 상태가 바뀐 사건만 메일이 된다(검토 중 · 메모만 고침은 앱 알림만).
  assert.equal(pulseMailMoment(row,{type:'payment_confirmed',id:'x'}),'payment_confirmed','결제 확인도 메일로');
  for(const status of ['quoted','active','done'])assert.equal(pulseMailMoment(row,{type:'addon_updated',id:'x',addonId:'a',addonStatus:status}),'addon_updated',status);
  for(const status of ['reviewing','closed',undefined])assert.equal(pulseMailMoment(row,{type:'addon_updated',id:'x',addonId:'a',...(status?{addonStatus:status}:{})}),null,String(status));
  assert.equal(pulseMailMoment(row,{type:'final_ready',id:'x'}),'final_ready');
  assert.deepEqual(pulseMailRecipient(row),{email:'a@example.com',reason:null});
  row.studio.request.contact={email:'b@example.com'};assert.equal(pulseMailRecipient(row).email,'b@example.com');
  row.studio.request.contact={email:'b@example.com',basedOn:'a@example.com'};assert.equal(pulseMailRecipient(row).email,'b@example.com');
  row.studio.request.answers.email='c@example.com';assert.equal(pulseMailRecipient(row).email,'c@example.com','손님이 그 뒤 고친 주소가 이긴다');row.studio.request.answers.email='a@example.com';
  row.studio.request.contact={email:'b@example.com',mailOff:true};assert.deepEqual(pulseMailRecipient(row),{email:null,reason:'mail_off'});
  assert.equal(pulseMailRecipient({studio:{request:{answers:{email:'Name <a@example.com>'}}}}).reason,'no_email');
  assert.equal(pulseMailRecipient({studio:{}}).reason,'not_request');
});

test('설정: 관리자만 · 중계 주소 꼴 · 연결 확인 뒤에만 켜짐 · 주소를 바꾸면 다시 끔',async t=>{
  const f=await fixture(t);
  assert.throws(()=>f.service.settings(f.member),error=>error.status===403);
  assert.throws(()=>f.service.configure(f.admin,{relayUrl:'https://evil.test/exec'}),/Apps Script 웹 앱 주소/);
  assert.throws(()=>f.service.configure(f.admin,{secret:'x'}),/입력 내용/);
  f.service.configure(f.admin,{relayUrl:RELAY});
  assert.throws(()=>f.service.configure(f.admin,{enabled:true}),error=>error.status===409);
  const state=f.service.settings(f.admin);
  assert.match(state.publicKeyN,/^[0-9a-f]{512}$/);assert.equal(state.enabled,false);assert.equal(JSON.stringify(state).includes('PRIVATE KEY'),false);
  const on=await f.connect();
  assert.equal(on.enabled,true);assert.equal(on.enabledAt,f.now);assert.equal(on.connection.state,'ok');
  const moved=f.service.configure(f.admin,{relayUrl:RELAY.replace('TEST','MOVE')});
  assert.equal(moved.enabled,false);assert.equal(moved.connection.state,'unknown');
});

test('보내기: 중계까지 서명 · 302 · 한 번만, 함에는 주소 · 제목이 없다',async t=>{
  const f=await fixture(t),row=f.project();
  f.event(row,'direction_proposed');                 // 켜기 전 사건은 보내지 않는다(물금)
  f.advance(1);await f.connect();f.advance(1);
  f.event(row,'direction_proposed');f.event(row,'auto_reply');
  assert.deepEqual(await f.service.tick(),{added:1,sent:0,removed:0});   // 3분 묶기 전 · 자동 안내는 순간이 아니다
  f.advance(3);
  assert.equal((await f.service.tick()).sent,1);
  assert.equal(f.relay.sent.length,1);
  assert.equal(f.relay.sent[0].to,'client@example.com');assert.equal(f.relay.sent[0].subject,'〔SYNK PULSE〕 오미톡 광고, 방향을 골라 주세요');assert.equal(f.relay.sent[0].replyTo,'hello@synk.im');
  const [item]=f.outbox();
  assert.equal(item.state,'sent');assert.match(item.recipientHash,/^[0-9a-f]{32}$/);
  assert.equal(JSON.stringify(f.outbox()).includes('client@example.com'),false);assert.equal(JSON.stringify(f.outbox()).includes('방향을 골라'),false);
  assert.equal(JSON.stringify(f.logs).includes('client@example.com'),false);
  f.advance(5);await f.service.tick();assert.equal(f.relay.sent.length,1);
  assert.deepEqual(f.service.customerState(row),{mailOn:true,mailTo:'c***@example.com',moments:[...PULSE_MAIL_MOMENTS]});
  assert.equal(f.service.staffState(row).moments.direction_proposed.state,'sent');
});

test('묶기: 3분 안의 고친 제안 · 파일 여러 개는 한 통, 15분 상한, 보내 본 줄에는 더하지 않는다',async t=>{
  const f=await fixture(t),row=f.project();await f.connect();f.advance(1);
  f.event(row,'final_ready');f.advance(2);f.event(row,'final_ready');f.advance(2);f.event(row,'final_ready');await f.service.tick();
  assert.equal(f.outbox().length,1);assert.equal(f.outbox()[0].eventIds.length,3);assert.equal(f.relay.sent.length,0);
  for(let i=0;i<6;i++){f.advance(2);f.event(row,'final_ready');await f.service.tick();}
  assert.equal(f.relay.sent.length,1,'처음 사건 + 15분에 보냄');
  f.override=()=>{throw new Error('offline');};
  f.advance(1);f.event(row,'preview_ready');f.advance(3);await f.service.tick();
  const retrying=f.outbox().find(item=>item.moment==='preview_ready');assert.equal(retrying.state,'pending');assert.equal(retrying.attempts,1);
  f.event(row,'preview_ready');await f.service.tick();
  const previews=f.outbox().filter(item=>item.moment==='preview_ready');
  assert.equal(previews.length,2);assert.equal(previews[0].eventIds.length,1);
});

test('다시 보내기: 응답을 못 받아도 같은 열쇠라 한 통, 429 · 500은 1 · 5 · 15분 뒤, 네 번째 실패',async t=>{
  const f=await fixture(t),row=f.project();await f.connect();f.advance(1);
  // 중계에는 닿았는데 답 주소(GET)를 못 받음 → 다시 보내면 「이미 보냄」
  f.override=(url,init)=>init.method==='GET'?(()=>{throw new Error('reset');})():null;
  f.event(row,'preview_ready');f.advance(3);await f.service.tick();
  assert.equal(f.relay.sent.length,1);assert.equal(f.outbox()[0].state,'pending');assert.equal(f.outbox()[0].reason,'network');
  f.override=null;f.advance(1);await f.service.tick();
  assert.equal(f.outbox()[0].state,'sent');assert.equal(f.relay.sent.length,1,'중계가 같은 열쇠를 두 번 보내지 않음');
  const other=f.project();f.override=()=>({status:503,headers:{get:()=>null},body:{cancel:async()=>{}},text:async()=>'busy'});
  f.event(other,'final_ready');f.advance(3);await f.service.tick();
  const waits=[];for(const minutes of [1,5,15]){const before=f.outbox().find(item=>item.projectId===other.id);waits.push(Date.parse(before.nextAttemptAt)-Date.parse(f.now));f.advance(minutes);await f.service.tick();}
  assert.deepEqual(waits,[60000,300000,900000]);
  const done=f.outbox().find(item=>item.projectId===other.id);assert.equal(done.state,'failed');assert.equal(done.attempts,4);assert.equal(done.reason,'http_503');
});

test('연결 끊김: 로그인 화면 · 403 · 판 번호 다름이면 시도 안 태우고 함이 멈추고, 연결 확인으로 풀린다',async t=>{
  const f=await fixture(t),row=f.project();await f.connect();f.advance(1);
  f.override=()=>({status:200,headers:{get:()=>null},body:{cancel:async()=>{}},text:async()=>'<!doctype html><title>Sign in</title>'});
  f.event(row,'preview_ready');f.event(f.project(),'final_ready');f.advance(3);await f.service.tick();
  assert.equal(f.service.settings(f.admin).connection.state,'broken');assert.equal(f.service.settings(f.admin).connection.code,'not_json');
  assert.equal(f.outbox().filter(item=>item.attempts>0).length,0);assert.equal(f.calls.filter(call=>call.method==='POST').length,2,'ping 하나 + 첫 통 하나에서 멈춤');
  assert.equal(f.service.customerState(row).mailOn,false);assert.equal(f.service.staffState(row).connection,'broken');
  f.override=null;await f.service.ping(f.admin);f.advance(1);await f.service.tick();
  assert.equal(f.outbox().filter(item=>item.state==='sent').length,2);
  f.override=(url,init)=>init.method==='GET'?{status:200,headers:{get:()=>null},body:{cancel:async()=>{}},text:async()=>JSON.stringify({ok:true,status:'sent',version:3})}:null;
  f.event(row,'final_ready');f.advance(3);await f.service.tick();
  assert.equal(f.service.settings(f.admin).connection.code,'version');
  f.relay.props.set('SERVER_KEY_N','0'.repeat(512));f.override=null;
  assert.equal((await f.service.ping(f.admin)).connection.code,'signature');
});

test('건너뛰기: 앱에서 읽음 · 투영에서 사라짐 · 방향 이미 답함 · 주소 지움 · 담당자가 끔 · 보관',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const read=f.project(),gone=f.project(),answered=f.project(),noMail=f.project(),off=f.project(),archived=f.project();
  f.event(read,'preview_ready').readAt=f.now;const hidden=f.event(gone,'preview_ready');f.event(answered,'direction_proposed');f.event(noMail,'final_ready');f.event(off,'final_ready');f.event(archived,'final_ready');
  await f.service.tick();
  hidden.hidden=true;
  f.store.put('clientProjects',answered.id,{...answered,studio:{request:{...answered.studio.request,directionProposal:{status:'chosen'}}}});
  f.store.put('clientProjects',noMail.id,{...noMail,studio:{request:{...noMail.studio.request,answers:{...noMail.studio.request.answers,email:''}}}});
  f.store.put('clientProjects',off.id,{...off,studio:{request:{...off.studio.request,contact:{mailOff:true}}}});
  f.store.put('clientProjects',archived.id,{...archived,stage:'archived'});
  f.advance(3);await f.service.tick();await f.service.tick();
  const reason=row=>f.outbox().find(item=>item.projectId===row.id);
  assert.deepEqual([read,gone,answered,noMail,off,archived].map(row=>[reason(row).state,reason(row).reason]),[['skipped','read'],['skipped','stale'],['skipped','acted'],['skipped','no_email'],['skipped','mail_off'],['skipped','archived']]);
  assert.equal(f.relay.sent.length,0);
  // 담당자가 주소를 고치면 보낼 때 새 주소로
  const moved=f.project({studio:{request:{answers:{name:'톡',email:'old@example.com'},rounds:[],contact:{email:'new@example.com'}}}});
  f.event(moved,'final_ready');f.advance(3);await f.service.tick();
  assert.equal(f.relay.sent.at(-1).to,'new@example.com');
});

test('중계 답: rejected(주소)는 실패, unknown은 다시 안 보냄, 하루 상한은 1시간 뒤',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const bad=f.project({studio:{request:{answers:{email:'ok@example.com'},rounds:[],contact:{email:'ok@example.com'}}}});
  f.override=()=>answer({ok:false,status:'rejected',code:'to',version:1});
  f.event(bad,'final_ready');f.advance(3);await f.service.tick();
  assert.deepEqual([f.outbox()[0].state,f.outbox()[0].reason],['failed','to']);
  const maybe=f.project();f.override=()=>answer({ok:false,status:'unknown',code:'interrupted',version:1});
  f.event(maybe,'final_ready');f.advance(3);await f.service.tick();f.advance(30);f.override=null;await f.service.tick();
  const unknown=f.outbox().find(item=>item.projectId===maybe.id);assert.equal(unknown.state,'unknown');assert.equal(f.relay.sent.length,0);
  const capped=f.project();f.override=()=>answer({ok:false,status:'busy',code:'cap',version:1});
  f.event(capped,'final_ready');f.advance(3);await f.service.tick();
  const row=f.outbox().find(item=>item.projectId===capped.id);assert.equal(row.state,'pending');assert.equal(row.attempts,0);assert.equal(Date.parse(row.nextAttemptAt)-Date.parse(f.now),3600000);
});

test('한 번에 하나 · 5분 넘은 sending 되돌림 · 비상 정지 · 90일 정리',async t=>{
  const f=await fixture(t),row=f.project();await f.connect();f.advance(1);
  let release;const gate=new Promise(r=>{release=r;});
  f.override=(url,init)=>init.method==='POST'?gate.then(()=>f.relay.fetch(url,init)):null;
  f.event(row,'final_ready');f.advance(3);
  const first=f.service.tick();assert.deepEqual(await Promise.race([f.service.tick(),new Promise(r=>setTimeout(()=>r('waiting'),50))]),'waiting');
  release();await first;assert.equal(f.relay.sent.length,1);
  const stuck=f.project();f.event(stuck,'final_ready');f.advance(3);await f.service.fill(f.now);
  const item=f.outbox().find(entry=>entry.projectId===stuck.id);f.store.put(PULSE_MAIL_OUTBOX,item.id,{...item,state:'sending',sendingAt:f.now,attempts:1});
  f.advance(4);await f.service.tick();assert.equal(f.outbox().find(entry=>entry.projectId===stuck.id).state,'sending');
  f.advance(2);await f.service.tick();assert.equal(f.outbox().find(entry=>entry.projectId===stuck.id).state,'sent');
  f.advance(91*24*60);await f.service.tick();assert.equal(f.outbox().length,0);
  const halted=await fixture(t,{stop:true});const p=halted.project();await halted.connect();halted.advance(1);halted.event(p,'final_ready');halted.advance(3);
  assert.deepEqual(await halted.service.tick(),{added:0,sent:0,removed:0});assert.equal(halted.service.settings(halted.admin).emergencyStop,true);
});

test('이미 행동함: 글 콘티 의견 · 확인, 영상 승인 · 의견, 수령 확인, 방향 답',()=>{
  const row={studio:{request:{rounds:[{round:1,kind:'script',feedbackAt:'x'},{round:2,kind:'script'},{round:3,kind:'script',approvedAt:'y'}],directionProposal:{status:'open'}}},versions:[{id:'v1',approvedAt:'z'},{id:'v2'},{id:'v3'}],messages:[{author:'customer',versionId:'v3'}]};
  const draft=round=>pulseMailActed(row,'draft_ready',{id:'client:p:1:draft_ready:'+round});
  assert.deepEqual([draft(1),draft(2),draft(3)],[true,false,true]);
  assert.deepEqual(['v1','v2','v3'].map(versionId=>pulseMailActed(row,'preview_ready',{versionId})),[true,false,true]);
  // 최종본: 받으신 파일의 알림은 닫고, 그사이 새 시안이 올라와 지금 납품 묶음이 아니게 된 파일의 알림도 닫는다(195 핵심 검수 GC1).
  const delivery={versions:[{id:'p1',kind:'preview',approvedAt:'z'},{id:'f1',kind:'final',approvedPreviewId:'p1'},{id:'f2',kind:'final',approvedPreviewId:'p1'}],deliveryReceipts:[{versionIds:['f1']}]},finals=value=>['f1','f2'].map(versionId=>pulseMailActed(value,'final_ready',{versionId}));
  assert.deepEqual(finals(delivery),[true,false]);
  for(const extra of [{id:'p2',kind:'preview'},{id:'p2',kind:'preview',approvedAt:'z'}])assert.deepEqual(finals({...delivery,versions:[...delivery.versions,extra]}),[true,true],extra.approvedAt?'새 시안을 승인한 때':'새 시안이 막 올라온 때');
  assert.equal(pulseMailActed(row,'direction_proposed',{}),false);row.studio.request.directionProposal.status='chosen';assert.equal(pulseMailActed(row,'direction_proposed',{}),true);
});

test('48시간 지난 줄은 expired, 끊긴 연결은 10분 뒤 스스로 다시 확인, unknown은 10분 뒤 한 번 되묻는다',async t=>{
  const f=await fixture(t),row=f.project();await f.connect();f.advance(1);
  f.override=()=>{throw new Error('offline');};
  f.event(row,'final_ready');f.advance(3);await f.service.tick();
  f.override=null;f.advance(49*60);await f.service.tick();
  assert.deepEqual([f.outbox()[0].state,f.outbox()[0].reason],['skipped','expired']);assert.equal(f.relay.sent.length,0);
  // 끊김 → 관리자 손 없이 10분 뒤 ping이 통과하면 풀림
  f.override=()=>({status:404,headers:{get:()=>null},body:{cancel:async()=>{}},text:async()=>'<html>not found</html>'});
  const two=f.project();f.event(two,'final_ready');f.advance(3);await f.service.tick();
  assert.equal(f.service.settings(f.admin).connection.state,'broken');
  f.override=null;f.advance(5);await f.service.tick();assert.equal(f.service.settings(f.admin).connection.state,'broken','10분 전에는 다시 안 봄');
  f.advance(6);await f.service.tick();
  assert.equal(f.service.settings(f.admin).connection.state,'ok');assert.equal(f.outbox().find(item=>item.projectId===two.id).state,'sent');
  // unknown: 중계는 보냈는데 끝 기록 전에 실행이 죽은 것처럼 — 10분 뒤 status가 sent면 닫음
  const three=f.project();f.event(three,'final_ready');f.advance(3);
  f.override=(url,init)=>{if(init.method!=='POST')return null;const body=JSON.parse(init.body);if(body.op!=='send')return null;return f.relay.fetch(url,init).then(()=>answer({ok:false,status:'unknown',code:'interrupted',version:1}));};
  await f.service.tick();const pending=f.outbox().find(item=>item.projectId===three.id);
  assert.equal(pending.state,'unknown');assert.equal(f.relay.props.get('k:'+pulseMailRelayKey(pending.id)).startsWith('sent:'),true);
  f.override=null;f.advance(5);await f.service.tick();assert.equal(f.outbox().find(item=>item.projectId===three.id).state,'unknown');
  f.advance(6);await f.service.tick();
  const closed=f.outbox().find(item=>item.projectId===three.id);assert.deepEqual([closed.state,closed.reason],['sent','confirmed_later']);
  f.advance(20);await f.service.tick();assert.equal(f.relay.sent.filter(m=>m.subject.includes('최종 파일')).length,2,'되묻기는 보내지 않음');
});

test('GPT GA1: 담당자가 B로 고친 뒤 손님이 C로 바꾸면, 메일 끄기만 바꿔도 B가 되살아나지 않는다 · 의뢰서 주소 그대로면 고친 주소가 아니다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const studio={request:{status:'submitted',answers:{contactName:'김',email:'a@example.com',phone:''},files:[],asks:[],notes:[],rounds:[]}},row={contact:''},stamp={at:'2026-11-08T00:00:00.000Z',authorName:'담당'};
  const act=input=>applyRequestAction({studio,row,input:{action:'request_contact',...input},staff:true,stamp});
  act({email:'b@example.com'});assert.equal(pulseMailRecipient({studio}).email,'b@example.com');assert.match(row.contact,/b@example\.com/);
  studio.request={...studio.request,answers:{...studio.request.answers,email:'c@example.com'}};
  assert.equal(pulseMailRecipient({studio}).email,'c@example.com');
  act({mailOff:false});
  assert.equal(pulseMailRecipient({studio}).email,'c@example.com','옛 보정 주소가 되살아나지 않는다');assert.equal(studio.request.contact.email,'');
  act({email:'C@example.com',mailOff:true});assert.equal(studio.request.contact.email,'','의뢰서 주소와 같으면 고친 주소로 치지 않는다');assert.equal(pulseMailRecipient({studio}).reason,'mail_off');
  assert.throws(()=>act({email:'not-mail'}),/이메일/);
  assert.throws(()=>applyRequestAction({studio,row,input:{action:'request_contact',mailOff:true},staff:false,stamp}),error=>error.status===403);
});

test('GPT GA2 · GA3 · GA4: 옛 주소 ping 답은 새 주소를 통과시키지 않고, 다시 켜면 그 전 줄은 안 보내고, 묶기 상한 뒤 사건은 새 줄',async t=>{
  const f=await fixture(t);
  // GA2
  f.service.configure(f.admin,{relayUrl:RELAY});f.relay.props.set('SERVER_KEY_N',f.store.secret(PULSE_MAIL_SECRET).n);
  let release;const gate=new Promise(r=>{release=r;});
  f.override=(url,init)=>init.method==='POST'?gate.then(()=>f.relay.fetch(url,init)):null;
  const pending=f.service.ping(f.admin);
  f.service.configure(f.admin,{relayUrl:RELAY.replace('TEST','OTHER')});
  release();await pending;
  assert.equal(f.service.settings(f.admin).connection.state,'unknown');
  assert.throws(()=>f.service.configure(f.admin,{enabled:true}),error=>error.status===409);
  // A → B → A로 돌아와도 옛 확인의 늦은 성공은 버리고, 같은 세대의 앞선 확인도 마지막 확인을 덮지 않는다(GPT 다시 검수)
  let releaseOld;const oldGate=new Promise(r=>{releaseOld=r;});
  f.service.configure(f.admin,{relayUrl:RELAY});
  f.override=(url,init)=>init.method==='POST'?oldGate.then(()=>answer({ok:true,status:'ok',version:1})):null;
  const old=f.service.ping(f.admin);
  f.service.configure(f.admin,{relayUrl:RELAY.replace('TEST','OTHER')});f.service.configure(f.admin,{relayUrl:RELAY});
  f.override=()=>answer({ok:false,status:'rejected',code:'no_key',version:1});
  assert.equal((await f.service.ping(f.admin)).connection.code,'no_key');
  releaseOld();await old;
  assert.equal(f.service.settings(f.admin).connection.state,'broken');
  assert.throws(()=>f.service.configure(f.admin,{enabled:true}),error=>error.status===409);
  let releaseFirst;const firstGate=new Promise(r=>{releaseFirst=r;});
  f.override=(url,init)=>init.method==='POST'?firstGate.then(()=>answer({ok:true,status:'ok',version:1})):null;
  const first=f.service.ping(f.admin);
  f.override=()=>answer({ok:false,status:'rejected',code:'signature',version:1});
  assert.equal((await f.service.ping(f.admin)).connection.code,'signature');
  releaseFirst();await first;
  assert.equal(f.service.settings(f.admin).connection.code,'signature','먼저 시작한 확인의 늦은 성공이 마지막 확인을 덮지 않는다');
  f.override=null;f.service.configure(f.admin,{relayUrl:RELAY});await f.connect();f.advance(1);
  // GA3
  const row=f.project();f.event(row,'final_ready');await f.service.fill(f.now);
  f.service.configure(f.admin,{enabled:false});f.advance(60);f.service.configure(f.admin,{enabled:true});f.advance(1);
  await f.service.tick();
  assert.deepEqual([f.outbox()[0].state,f.outbox()[0].reason],['skipped','before_on']);assert.equal(f.relay.sent.length,0);
  f.event(row,'final_ready');f.advance(3);await f.service.tick();assert.equal(f.relay.sent.length,1,'다시 켠 뒤 사건은 보낸다');
  // GA4
  const late=f.project();f.event(late,'preview_ready');await f.service.fill(f.now);
  f.advance(49*60);f.event(late,'preview_ready');f.advance(3);await f.service.tick();
  const rows=f.outbox().filter(item=>item.projectId===late.id);
  assert.equal(rows.length,2);assert.deepEqual(rows.map(item=>[item.state,item.reason]),[['skipped','expired'],['sent',null]]);
});
test('판 4 · 접수 확인: 함에 바로 들어가 30초 뒤 한 통, 손님이 적은 글 없음, 주소마다 하루 한 통 · 전체 하루 스무 통',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const make=(number,email,extra={})=>f.project({studio:{request:{number,answers:{name:'오미톡',contactName:'김손님',email,package:'s15'},rounds:[],...extra}}});
  const row=make('P-1110-AAAA','client@example.com');
  const item=f.service.receipt(row.id);assert.equal(item.moment,'request_received');assert.equal(item.state,'pending');
  assert.equal(f.service.receipt(row.id),null,'같은 프로젝트는 한 줄');
  assert.equal(f.service.receipt(make('P-1110-BBBB','CLIENT@example.com').id),null,'같은 주소(대소문자 무시)는 하루 한 통');
  await f.service.tick();assert.equal(f.relay.sent.length,0,'30초 전');
  f.advance(1);await f.service.tick();
  assert.equal(f.relay.sent.length,1);assert.equal(f.relay.sent[0].subject,'〔SYNK PULSE〕 의뢰를 받았어요 · P-1110-AAAA');
  assert.doesNotMatch(f.relay.sent[0].body,/오미톡|김손님/);assert.equal(f.outbox()[0].state,'sent');
  for(let i=0;i<19;i++)assert.ok(f.service.receipt(make('P-1110-C'+String(i).padStart(3,'0'),`c${i}@example.com`).id),String(i));
  const late=make('P-1110-DDDD','late@example.com');
  assert.equal(f.service.receipt(late.id),null,'하루 스무 통을 넘으면 넣지 않는다(접수증이 같은 안내를 한다)');
  f.advance(24*60+1);assert.ok(f.service.receipt(late.id),'하루가 지나면 다시');
  // 보관 · 방 닫힘 · 주소 없음은 넣지 않는다
  assert.equal(f.service.receipt(f.project({stage:'archived'}).id),null);
  assert.equal(f.service.receipt(make('P-1110-EEEE','').id),null);
});
test('판 4 · 이미 함: 되묻기를 다 답함 · 결제 요청 뒤 확인 · 장면 이미지 판에 의견',()=>{
  const row={studio:{request:{asks:[{status:'answered'}],payment:{status:'requested',guide:'받는 계좌: 합성은행(시험용)'},rounds:[{round:1,kind:'images',feedbackAt:'2026-11-10T00:00:00.000Z'}]}}};
  assert.equal(pulseMailActed(row,'request_asked'),true);
  row.studio.request.asks.push({status:'open'});assert.equal(pulseMailActed(row,'request_asked'),false);
  assert.equal(pulseMailActed(row,'payment_requested'),false);
  // 받는 계좌 없이 열린 요청(12-03 결제 카드 preparing)은 손님이 할 일이 없다 — 「결제해 주세요」 메일을 보내지 않는다.
  assert.equal(pulseMailActed({studio:{request:{payment:{status:'requested'}}}},'payment_requested'),true);
  assert.equal(pulseMailActed({studio:{request:{payment:{status:'requested',guide:'   '}}}},'payment_requested'),true);
  row.studio.request.payment.status='confirmed';assert.equal(pulseMailActed(row,'payment_requested'),true);
  assert.equal(pulseMailActed(row,'images_ready',{id:'client:p:1:draft_ready:1'}),true);
  assert.equal(pulseMailActed({studio:{request:{rounds:[{round:1,kind:'images'}]}}},'images_ready',{id:'client:p:1:draft_ready:1'}),false);
});
test('고객 견적 전용 sendDirect는 실제 중계 코드에서 PDF와 본문 한 통으로만 처리한다',async t=>{
  const f=await fixture(t);
  await f.connect();
  const mail={key:'inquiry-quote:01',to:'client@example.com',subject:'[SYNK] Quote',body:'KRW 4455'};
  for(const q of [{},{quotePdf:undefined},{quotePdf:Buffer.alloc(525000)},{quotePdf:Buffer.from('not-pdf')}]){
    assert.equal((await f.service.sendDirect({...mail,...q})).kind,'failed');
  }
  assert.equal(f.relay.sent.length,0);
  const quotePdf=Buffer.from('%PDF-1.4\n금액\n%%EOF\n');
  const send=()=>f.service.sendDirect({...mail,quotePdf});
  assert.equal((await send()).kind,'sent');
  assert.equal((await send()).kind,'unknown');
  assert.equal(f.relay.sent.length,1);
  assert.deepEqual(f.relay.sent[0].attachments,[{name:'SYNK-Quote.pdf',type:'application/pdf',data:quotePdf.toString('base64')}]);
  assert.equal(f.relay.sent[0].body,mail.body);
  assert.equal(f.outbox().length,0);
});

test('판 4 · 함 밖 한 통(sendDirect · 다시 열기 코드): 꺼져 있으면 안 보내고, 켜지면 중계로, 같은 열쇠는 한 통, 함에 안 남음',async t=>{
  const f=await fixture(t),mail={key:'open:1',to:'client@example.com',subject:'〔SYNK PULSE〕 프로젝트 열기 코드 123456',body:'코드는 123456예요.'};
  assert.equal((await f.service.sendDirect(mail)).kind,'off');assert.equal(f.relay.sent.length,0);
  await f.connect();
  assert.equal((await f.service.sendDirect(mail)).kind,'sent');
  assert.equal((await f.service.sendDirect(mail)).kind,'sent','중계가 같은 열쇠를 duplicate로 답한다');
  assert.equal(f.relay.sent.length,1);assert.equal(f.outbox().length,0);
  assert.equal((await f.service.sendDirect({...mail,key:'open:2',to:'a, b@example.com'})).kind,'failed');
  assert.match(f.service.secretHash('x'),/^[0-9a-f]{64}$/);assert.notEqual(f.service.secretHash('x'),f.service.secretHash('y'));
  assert.equal(f.service.addressKey('Client@Example.com'),f.service.addressKey('client@example.com'));
});
test('판 4 GPT GA3: 접수 확인은 넣을 때의 주소로만 — 그사이 주소를 바꾸면 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({studio:{request:{number:'P-1110-AAAA',answers:{email:'first@example.com'},rounds:[]}}});
  assert.ok(f.service.receipt(row.id));
  const live=f.store.get('clientProjects',row.id);f.store.put('clientProjects',row.id,{...live,studio:{...live.studio,request:{...live.studio.request,answers:{email:'other@example.com'}}}});
  f.advance(1);await f.service.tick();
  assert.equal(f.relay.sent.length,0);assert.equal(f.outbox()[0].state,'skipped');assert.equal(f.outbox()[0].reason,'changed');
});

// 2026-11-11 운영 설계 조각 1: 새 메일 순간을 더한 판을 한 판 되돌리면, 함에 남은 그 순간의 줄을 옛 조립기가 모른다.
// 그 줄이 던져도 failed로 닫고 뒤의 줄은 그대로 나가야 한다(닫지 않으면 그 줄이 만료되는 48시간 동안 모든 손님 메일이 선다).
test('함에 이 서버가 모르는 순간의 줄이 남아 있어도 그 줄만 failed(compose)로 닫고 뒤의 메일은 나간다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const a=f.project(),b=f.project({studio:{request:{answers:{name:'둘째',contactName:'이손님',email:'second@example.com',package:'standard'},rounds:[],directionProposal:{status:'open'}}}});
  const stray=f.event(a,'reply_from_a_newer_server'),at=f.now,id=`${a.id}:moment_from_a_newer_server:000000000000`;
  f.event(b,'direction_proposed');
  await f.service.tick();f.advance(3);
  // 둘째 프로젝트의 줄보다 먼저 집히게(보낼 때가 1초 이르게) 모르는 순간의 줄을 함에 넣는다.
  const early=new Date(Date.parse(f.outbox()[0].dueAt)-1000).toISOString();
  f.store.put(PULSE_MAIL_OUTBOX,id,{id,projectId:a.id,moment:'moment_from_a_newer_server',eventIds:[stray.id],firstEventAt:at,lastEventAt:at,dueAt:early,nextAttemptAt:early,state:'pending',reason:null,attempts:0,sendingAt:null,sentAt:null,recipientHash:null,createdAt:at,updatedAt:at});
  const result=await f.service.tick();
  assert.equal(result.sent,2,'두 줄을 모두 집는다(앞 줄이 던져 회차가 끝나지 않는다)');
  const rows=Object.fromEntries(f.outbox().map(item=>[item.projectId,item]));
  assert.equal(rows[a.id].state,'failed');assert.equal(rows[a.id].reason,'compose');assert.equal(rows[a.id].attempts,0,'보내 보지 않았다');
  assert.equal(rows[b.id].state,'sent');
  assert.deepEqual(f.relay.sent.map(mail=>mail.to),['second@example.com']);
  f.advance(5);await f.service.tick();assert.equal(f.relay.sent.length,1,'닫힌 줄은 다시 집지 않는다');
});

test('한 줄을 다루다 뜻밖에 던져도 그 줄만 failed(error)로 닫고 다음 줄로 간다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const a=f.project(),b=f.project({studio:{request:{answers:{name:'둘째',contactName:'이손님',email:'second@example.com',package:'standard'},rounds:[],directionProposal:{status:'open'}}}});
  const items=new Map([[a.id,[{id:`client:${a.id}:1:direction_proposed:r`,type:'direction_proposed',createdAt:f.now,readAt:null}]]]);
  f.advance(1);items.set(b.id,[{id:`client:${b.id}:1:direction_proposed:r`,type:'direction_proposed',createdAt:f.now,readAt:null}]);
  // 같은 저장소 · 같은 중계를 쓰는 둘째 서비스: a의 줄을 「보내는 중」으로 적는 순간에만 기록 함수가 던진다.
  const second=createPulseMailService({store:f.store,clock:()=>f.now,fetchImpl:f.relay.fetch,notificationsFor:row=>items.get(row.id)||[],emergencyStop:()=>false,log:entry=>{if(entry.projectId===a.id&&entry.state==='sending')throw new Error('boom');}});
  t.after(()=>second.stop());
  await second.tick();f.advance(3);
  const result=await second.tick();
  assert.equal(result.sent,2);
  const rows=Object.fromEntries(f.outbox().map(item=>[item.projectId,item]));
  assert.equal(rows[a.id].state,'failed');assert.equal(rows[a.id].reason,'error');assert.equal(rows[a.id].sendingAt,null);
  assert.equal(rows[b.id].state,'sent');
  assert.deepEqual(f.relay.sent.map(mail=>mail.to),['second@example.com']);
});

// ── 운영 조각 2-B(2026-11-11 설계 S1 「함께 메우는 빈칸」 ③): 담당자 답이 오면 메일 한 통 ──
// 지금 메일 규칙 그대로 — 3분 묶음, 앱에서 이미 읽었으면 안 보냄, 꼬리는 「앱에서 답해 주세요」. 자동 안내(auto_reply)에는 안 나간다.
test('담당자 답 메일: 앱으로 부르고 답 글 · 받으실 날 줄은 넣지 않으며, 꼬리는 「앱에서 답해 주세요」(한국어 · 영어)',()=>{
  const row={id:'p',inviteHash:'secret-hash',messages:[{id:'m1',author:'staff',visibility:'customer',text:'SECRET-REPLY-TEXT',at:'2026-11-12T01:00:00.000Z'}],
    studio:{request:{answers:{name:'오미톡',contactName:'김손님',package:'s15'},directionProposal:{status:'chosen',dueDate:'2026-11-22'},payment:{status:'confirmed',dueDate:'2026-11-22'}}}};
  const latest={id:'client:p:1:staff_reply:m1',type:'staff_reply',messageId:'m1',createdAt:'2026-11-12T01:00:00.000Z'};
  const ko=pulseMailCompose(row,'staff_reply','ko',latest);
  assert.equal(ko.subject,'〔SYNK PULSE〕 오미톡 광고, 담당자가 답을 남겼어요');
  assert.match(ko.body,/^김손님님, SYNK PULSE입니다\.\n\n보내 주신 말씀에 담당자가 답을 남겼어요\. 앱의 「담당자와 나눈 말」에서 보실 수 있어요\.\n다음 할 일: 답을 읽어 보시고, 더 궁금한 점이 있으면 앱에서 답해 주세요\.\n\n/);
  assert.match(ko.body,/https:\/\/workspace\.synk\.im\/pulse-app\/\?open=mail\n/);
  assert.match(ko.body,/\n이 메일은 담당자 답 알림이에요\. 대화가 한곳에 남도록 답은 앱에서 해 주세요\.$/);
  assert.doesNotMatch(ko.body,/이 메일에 답장|SECRET-REPLY-TEXT|secret-hash|받으실 날|client:/,'메일 답장 안내 · 답 글 · 기다림 줄 · 내부 번호 없음');
  const en=pulseMailCompose(row,'staff_reply','en',latest);
  assert.equal(en.subject,'[SYNK PULSE] Your 오미톡 ad: your producer replied');
  assert.match(en.body,/^Hi 김손님, this is SYNK PULSE\.\n\nYour producer has replied to your message\./);
  assert.match(en.body,/You’ll find the reply in the app under “Messages with your producer”\./);
  assert.match(en.body,/\nThis is a notification that your producer has replied\. Please reply in the app so the whole conversation stays in one place\.$/);
  assert.doesNotMatch(en.body.replaceAll('오미톡','').replaceAll('김손님',''),/[가-힣]|reply to this email/i);
  // 다른 순간의 꼬리는 그대로(메일 답장 안내).
  assert.match(pulseMailCompose(row,'final_ready').body,/궁금한 점은 이 메일에 답장해 주세요\.$/);
});

test('담당자 답 메일: 답이 사라졌거나 손님에게 안 보이게 바뀌었거나, 답 뒤 손님이 앱에서 글을 남겼으면 이미 본 것으로 본다',()=>{
  const at='2026-11-12T01:00:00.000Z',before='2026-11-12T00:55:00.000Z',after='2026-11-12T01:05:00.000Z';
  const row=()=>({messages:[{id:'m0',author:'customer',action:'support',text:'물음',at:before},{id:'m1',author:'staff',visibility:'customer',text:'답',at}],studio:{request:{},comments:[{id:'c1',author:'staff',visibility:'customer',text:'댓글 답',at,targetType:'project'}]}});
  const seen=(r,extra)=>pulseMailActed(r,'staff_reply',{id:'e',type:'staff_reply',createdAt:at,...extra});
  assert.equal(seen(row(),{messageId:'m1'}),false,'물음 뒤에 온 답 — 보낸다');
  assert.equal(seen(row(),{commentId:'c1'}),false,'프로젝트 댓글로 단 답');
  const asked=row();asked.messages.push({id:'m2',author:'customer',action:'support',text:'고마워요',at:after});assert.equal(seen(asked,{messageId:'m1'}),true,'답 뒤 손님 문의');
  const noted=row();noted.messages.push({id:'m3',author:'customer',action:'feedback',text:'0:03 더 밝게',at:after});assert.equal(seen(noted,{messageId:'m1'}),true,'답 뒤 영상 의견');
  const commented=row();commented.studio.comments.push({id:'c2',author:'customer',text:'네',at:after});assert.equal(seen(commented,{commentId:'c1'}),true,'답 뒤 손님 댓글');
  const hidden=row();hidden.messages[1].visibility='internal';assert.equal(seen(hidden,{messageId:'m1'}),true,'손님에게 안 보이게 바꿈');
  const gone=row();gone.messages.splice(1,1);assert.equal(seen(gone,{messageId:'m1'}),true,'지움');
  const automated=row();automated.messages[1].automated=true;assert.equal(seen(automated,{messageId:'m1'}),true,'자동 안내 글');
  const internal=row();internal.studio.comments[0].visibility='internal';assert.equal(seen(internal,{commentId:'c1'}),true);
  // 카드에 단 댓글은 그 카드가 손님에게 보일 때만 산 답이다(손님 알림 투영과 같은 거름 — 카본 끝판 A2).
  const card=row();card.studio.scenes=[{id:'s1',visibility:'internal'}];card.studio.comments.push({id:'c3',author:'staff',visibility:'customer',targetType:'scene',targetId:'s1',at});
  assert.equal(seen(card,{commentId:'c3'}),true);card.studio.scenes[0].visibility='customer';assert.equal(seen(card,{commentId:'c3'}),false);
  const bare=row();bare.studio.comments.push({id:'c4',author:'staff',visibility:'customer',targetType:'scene',targetId:'s9',at});assert.equal(seen(bare,{commentId:'c4'}),true,'카드 목록이 아예 없어도 산 답이 아니다(카본 끝판 A2)');
  assert.equal(seen(row(),{}),true,'가리키는 글이 없는 사건은 보내지 않는다');
  assert.equal(seen({studio:{}},{messageId:'m1'}),true,'메시지 목록이 없는 꼴');
});

// 답을 하나 단다: 프로젝트 글에 담당자 답을 넣고 그 답의 손님 알림 사건을 만든다(회사 서버의 client-notifications가 하는 일).
const replyOn=(f,row,id,extra={})=>{const live=f.store.get('clientProjects',row.id),message={id,author:'staff',visibility:'customer',authorName:'김하늘',text:'답이에요',at:f.now,...extra};f.store.put('clientProjects',row.id,{...live,messages:[...(live.messages||[]),message]});return f.event(row,message.automated?'auto_reply':'staff_reply',{messageId:id,resource:id});};

test('담당자 답 메일: 3분 안에 이어 단 답은 한 통으로 묶고, 직원 화면에 「담당자 답」 줄이 선다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project();
  replyOn(f,row,'m1');f.advance(1);replyOn(f,row,'m2');
  assert.equal((await f.service.tick()).added,1,'둘째 답은 첫 줄에 묶인다');
  f.advance(2);await f.service.tick();assert.equal(f.relay.sent.length,0,'마지막 답 뒤 3분이 지나기 전');
  f.advance(1);await f.service.tick();
  assert.equal(f.relay.sent.length,1);assert.equal(f.relay.sent[0].subject,'〔SYNK PULSE〕 오미톡 광고, 담당자가 답을 남겼어요');assert.equal(f.relay.sent[0].to,'client@example.com');
  const [item]=f.outbox();assert.equal(item.moment,'staff_reply');assert.equal(item.eventIds.length,2);assert.equal(item.state,'sent');
  assert.equal(f.service.staffState(row).moments.staff_reply.state,'sent');
  assert.ok(f.service.customerState(row).moments.includes('staff_reply'));
  // 그 뒤 새 답은 새 줄(앞 줄은 닫혔다).
  f.advance(10);replyOn(f,row,'m3');await f.service.tick();f.advance(3);await f.service.tick();
  assert.equal(f.relay.sent.length,2);
});

test('담당자 답 메일: 앱에서 읽었으면 · 답 뒤 손님이 앱에서 글을 남겼으면 · 자동 안내면 메일이 나가지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const read=f.project(),wrote=f.project(),auto=f.project();
  const seenItem=replyOn(f,read,'r1');
  replyOn(f,wrote,'w1');
  replyOn(f,auto,'a1',{automated:true,authorName:'자동 안내'});
  await f.service.tick();
  assert.deepEqual(f.outbox().map(item=>item.projectId).sort(),[read.id,wrote.id].sort(),'자동 안내는 함에 넣지도 않는다');
  f.advance(1);
  seenItem.readAt=f.now;   // 손님이 앱 알림을 읽었다
  const live=f.store.get('clientProjects',wrote.id);f.store.put('clientProjects',wrote.id,{...live,messages:[...live.messages,{id:'w2',author:'customer',action:'support',text:'확인했어요',at:f.now}]});
  f.advance(3);await f.service.tick();
  assert.equal(f.relay.sent.length,0);
  const by=Object.fromEntries(f.outbox().map(item=>[item.projectId,item]));
  assert.deepEqual([by[read.id].state,by[read.id].reason],['skipped','read']);
  assert.deepEqual([by[wrote.id].state,by[wrote.id].reason],['skipped','acted']);
});

// 카본 끝판 검수 A1(P1): 3분 묶음에 든 답 여럿 가운데 마지막 하나만 보면, 마지막 답만 지우거나 그 알림만 읽어도 앞의 못 본 답 메일이 영영 빠진다.
test('담당자 답 메일: 묶인 답 여럿은 하나씩 본다 — 보이고 · 안 읽었고 · 그 뒤 손님 글이 없는 답이 하나라도 있으면 보내고, 까닭은 stale · read · acted로 가른다',()=>{
  const at1='2026-11-12T01:00:00.000Z',at2='2026-11-12T01:01:00.000Z',later='2026-11-12T01:02:00.000Z';
  const row=()=>({messages:[{id:'m1',author:'staff',visibility:'customer',at:at1},{id:'m2',author:'staff',visibility:'customer',at:at2}],studio:{comments:[]}});
  const e1={id:'e1',type:'staff_reply',messageId:'m1',createdAt:at1,readAt:null},e2={id:'e2',type:'staff_reply',messageId:'m2',createdAt:at2,readAt:null};
  assert.equal(staffReplyPick(row(),[e1,e2]).latest,e2,'둘 다 살아 있으면 마지막 답이 근거');
  const gone=row();gone.messages.pop();assert.equal(staffReplyPick(gone,[e1,e2]).latest,e1,'마지막 답만 지워도 앞 답으로 보낸다');
  assert.equal(staffReplyPick(row(),[e1,{...e2,readAt:later}]).latest,e1,'마지막 알림만 읽어도 앞 답으로 보낸다');
  const between=row();between.messages.splice(1,0,{id:'q',author:'customer',action:'support',at:'2026-11-12T01:00:30.000Z'});
  assert.equal(staffReplyPick(between,[e1,e2]).latest,e2,'두 답 사이에 손님 글 — 뒤 답은 아직 못 봤다');
  const after=row();after.messages.push({id:'q',author:'customer',action:'support',at:later});
  assert.deepEqual(staffReplyPick(after,[e1,e2]),{latest:null,reason:'acted'});
  assert.deepEqual(staffReplyPick(row(),[{...e1,readAt:later},{...e2,readAt:later}]),{latest:null,reason:'read'});
  const none=row();none.messages=[];assert.deepEqual(staffReplyPick(none,[e1,e2]),{latest:null,reason:'stale'},'지운 · 숨긴 답은 「앱에서 먼저 보셨어요」(acted)가 아니다');
  assert.deepEqual(staffReplyPick(row(),[]),{latest:null,reason:'stale'});
});

test('담당자 답 메일 · 함: 묶인 두 답 가운데 마지막을 지워도 한 통이 나가고, 둘 다 지우면 stale로 닫힌다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const kept=f.project(),wiped=f.project();
  replyOn(f,kept,'k1');replyOn(f,wiped,'w1');f.advance(1);replyOn(f,kept,'k2');replyOn(f,wiped,'w2');
  await f.service.tick();
  const drop=(row,ids)=>{const live=f.store.get('clientProjects',row.id);f.store.put('clientProjects',row.id,{...live,messages:live.messages.filter(message=>!ids.includes(message.id))});};
  drop(kept,['k2']);drop(wiped,['w1','w2']);
  f.advance(3);await f.service.tick();
  const by=Object.fromEntries(f.outbox().map(item=>[item.projectId,item]));
  assert.deepEqual([by[kept.id].state,by[kept.id].eventIds.length],['sent',2]);
  assert.deepEqual([by[wiped.id].state,by[wiped.id].reason],['skipped','stale']);
  assert.equal(f.relay.sent.length,1);
});

// 카본 끝판 검수 A1(P1): 메일이 켜진 서버에 이 판이 오르면, 옛 판이 순간이 아니라 함에 안 넣던 지난 답(켠 뒤 ~ 이 판 전)이 한꺼번에 들어 몰려 나가면 안 된다.
test('담당자 답 메일 · 새 판이 오를 때: 그 전에 단 답은 함에 들지 않고(처음 여덟 순간은 그대로), 뒤에 단 답만 나가며, 처음 안 때는 한 번만 적힌다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project();
  replyOn(f,row,'old1');f.event(row,'direction_proposed');          // 옛 판이 돌던 때의 사건 — 옛 판은 담당자 답을 함에 넣지 않았다
  f.advance(5);const deployedAt=f.now;await f.redeploy();             // 새 판이 오른다
  await f.service.tick();
  assert.deepEqual(f.outbox().map(item=>item.moment),['direction_proposed'],'지난 답은 함에 들지 않는다');
  assert.equal(f.store.get(PULSE_MAIL_SETTINGS,'main').momentSince.staff_reply,deployedAt);
  assert.equal(f.store.get(PULSE_MAIL_SETTINGS,'main').momentSince.direction_proposed,undefined,'처음 여덟 순간에는 적지 않는다');
  f.advance(1);replyOn(f,row,'new1');await f.service.tick();f.advance(3);await f.service.tick();
  assert.deepEqual(f.relay.sent.map(mail=>mail.subject),['〔SYNK PULSE〕 오미톡 광고, 방향을 골라 주세요','〔SYNK PULSE〕 오미톡 광고, 담당자가 답을 남겼어요']);
  // 다시 띄워도(재시작 · 다음 판) 처음 안 때는 그대로다 — 그사이 답이 빠지지 않는다.
  f.advance(1);replyOn(f,row,'new2');f.advance(1);await f.redeploy();await f.service.tick();
  assert.equal(f.store.get(PULSE_MAIL_SETTINGS,'main').momentSince.staff_reply,deployedAt);
  assert.equal(f.outbox().filter(item=>item.moment==='staff_reply').length,2,'재시작 전에 단 답도 함에 든다');
});

test('인플루언서 광고 의뢰: 다른 의뢰의 값 안내는 따로 묶어 둘 다 보낸다(GPT 검수 GA2)',async t=>{
  const first='11111111-1111-4111-8111-111111111111',second='22222222-2222-4222-8222-222222222222';
  const quote=(id,name)=>({id,status:'quoted',channel:{id:'ch_'+id.slice(0,6),name},quote:{amount:300000,includes:'',postBy:'',at:'2026-11-08T03:00:00.000Z'}});
  const f=await fixture(t);f.advance(1);await f.connect();f.advance(1);
  const row=f.project({studio:{request:{answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'standard'},rounds:[]},people:{schemaVersion:1,requests:[quote(first,'합성 첫 채널'),quote(second,'합성 둘째 채널')]}}});
  f.event(row,'people_quoted',{peopleId:first,resource:first});f.advance(1);f.event(row,'people_quoted',{peopleId:second,resource:second});
  assert.equal((await f.service.tick()).added,2,'의뢰마다 한 통');
  f.advance(3);assert.equal((await f.service.tick()).sent,2);
  assert.deepEqual(f.relay.sent.map(mail=>/합성 (첫|둘째) 채널/.exec(mail.body)?.[0]).sort(),['합성 둘째 채널','합성 첫 채널']);
  assert.deepEqual(f.outbox().map(item=>item.peopleId).sort(),[first,second]);
});

test('12-03 서버 검수 GA5 · GA6: 결제 안내 메일의 받으실 날은 방처럼 「결제한 날부터 N일」, 사진 접수 메일은 첫 장 뒤 결제',()=>{
  const asked={studio:{request:{answers:{name:'오미톡',package:'s15'},payment:{status:'requested',amount:290000},directionProposal:{dueDate:'2026-11-20'}}}};
  const body=pulseMailCompose(asked,'payment_requested').body;
  assert.match(body,/\n받으실 날은 결제한 날부터 10일이에요\.\n/);assert.doesNotMatch(body,/11월 20일|확인을 기다리는 날만큼/,'결제 확인 때 다시 세는 방향 제안의 날을 싣지 않는다');
  assert.match(pulseMailCompose(asked,'payment_requested','en').body,/You will receive it 10 days after the day you pay\./);
  const corp={studio:{request:{answers:{name:'오미톡',package:'corp'},payment:{status:'requested',amount:2900000},directionProposal:{dueDate:'2026-11-20'}}}};
  assert.match(pulseMailCompose(corp,'payment_requested').body,/받으실 날\(11월 20일\)은 확인을 기다리는 날만큼 늦어져요/,'기간이 협의인 구성은 정한 날 그대로');
  const received=pkg=>pulseMailCompose({studio:{request:{number:'P-1203-AB12',answers:{package:pkg}}}},'request_received');
  assert.match(received('photo').body,/아직 결제 전이시라면 첫 장을 보신 뒤에 안내해 드리고/);assert.doesNotMatch(received('photo').body,/글 콘티/);
  assert.match(received('s15').body,/아직 결제 전이시라면 글 콘티를 보신 뒤에 안내해 드리고, 크몽에서 먼저 결제하신 주문은 확인 뒤 별도 결제 없이 바로 이어서 진행해요\./,'GD3(v3)');
  assert.match(pulseMailCompose({studio:{request:{number:'P-1203-AB12',answers:{package:'photo'}}}},'request_received','en').body,/after you’ve seen the first photo/);
});

// 지금 납품 묶음(승인한 시안 + 최종 파일)과 그 묶음의 수령 확인(deliveryKey) — 마감 · 손님 화면과 같은 판정(GC2).
const deliveredVersions=at=>[{id:randomUUID(),kind:'preview',label:'시안',url:'https://example.test/p.mp4',createdAt:at,approvedAt:at},{id:randomUUID(),kind:'final',label:'최종본',url:'https://example.test/f.mp4',createdAt:at}].map((version,index,list)=>index?{...version,approvedPreviewId:list[0].id}:version);
function receipted(f,patch,at=f.now){const row=f.project(patch),key=clientDeliveryIdentity(row).deliveryKey;const next={...row,deliveryReceipts:[{id:randomUUID(),actor:'customer',deliveryKey:key,confirmedAt:at}]};f.store.put('clientProjects',row.id,next);return next;}

// 12-07 Track 1 아이디어 ②: 수령 확인 3일 · 14일 뒤 후속 제안. 동의(answers.marketingConsent)한 프로젝트에만, 보관 · 환불 · 메일 끔 · 이 판이 오르기 전의 수령 확인은 빼고, 프로젝트마다 순간 하나에 한 통.
test('후속 제안 메일: 동의한 프로젝트만 수령 확인 3일 · 14일 뒤 한 통씩, 보관 · 환불 · 끈 메일 · 오래된 수령 확인은 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();
  const base=(answers={},extra={})=>({studio:{request:{status:'confirmed',number:'P-1208-ABCD',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true,...answers},rounds:[],payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'2026-1234',confirmedAt:f.now},...extra}},stage:'delivered',versions:deliveredVersions(f.now)});
  const old=receipted(f,base(),'2026-11-01T00:00:00.000Z');   // 메일을 켜기 전(이 판 전)의 수령 확인
  f.advance(1);
  const yes=receipted(f,base());
  const no=receipted(f,base({marketingConsent:false}));
  const archived=receipted(f,{...base(),stage:'archived'});
  const refunded=receipted(f,base({},{payment:{status:'cancelled',confirmedAt:f.now,cancelledAt:f.now}}));
  const off=receipted(f,base({},{contact:{mailOff:true}}));
  const noReceipt=f.project(base());
  // 담당자가 다른 사람 주소로 바꾼 프로젝트 · 담당자가 후속 안내 동의를 거둔 프로젝트에는 보내지 않는다(GC3).
  const other=receipted(f,base({},{contact:{email:'someone-else@example.com',basedOn:'client@example.com'}}));
  const withdrawn=receipted(f,base({},{contact:{marketingWithdrawn:true}}));
  f.advance(60*24*2);await f.service.tick();
  assert.equal(f.outbox().filter(item=>item.moment.startsWith('followup')).length,0,'3일 전에는 넣지 않는다');
  f.advance(60*24+1);await f.service.tick();await f.service.tick();
  const three=f.outbox().filter(item=>item.moment==='followup_3d');
  assert.deepEqual(three.map(item=>item.projectId),[yes.id],'동의 · 수령 확인 · 보관 아님 · 환불 아님 · 메일 켬인 프로젝트 하나만');
  assert.equal(three[0].state,'sent');
  for(const row of [old,no,archived,refunded,off,noReceipt,other,withdrawn])assert.ok(!f.outbox().some(item=>item.projectId===row.id&&item.moment.startsWith('followup')),row.id);
  // 수령 확인이 없는 noReceipt에는 같은 때 수령 확인 안내가 한 통 나간다(195판 P2-8). 보내는 순서는 프로젝트마다 달라 그 안내를 빼고 본다.
  assert.deepEqual(f.outbox().filter(item=>item.moment==='receipt_nudge').map(item=>[item.projectId,item.state]),[[noReceipt.id,'sent']]);
  const sent3=f.relay.sent.filter(mail=>!/받으신 파일을 확인해 주세요/.test(mail.subject)).at(-1);assert.match(sent3.subject,/광고는 잘 올리셨나요/);assert.match(sent3.body,/첫 반응/);assert.doesNotMatch(sent3.body,/가장 자주 물어본 질문 하나|후속편|후속 편집팩|부담 없는 구성|재주문|안전결제|이어 만들고 싶으시면/,'3일 메일은 팔지 않는다 — 14일 메일의 판매 문장도 섞이지 않는다(12-18 보너스 · 전체 받기 설계 4절, 꾸러미 줄의 갈래는 pulse-bonus-server.test.mjs)');assert.match(sent3.body,/후속 활용 안내 수신에 동의하신 분께/);assert.match(sent3.body,/보낸 곳: 싱크\(SYNK\) · hello@synk\.im/);assert.ok(sent3.body.includes(PULSE_UNSUBSCRIBE_LINE),'GD2(v3): 수신 거부 두 언어');assert.match(sent3.body,/전화: 02-0000-0000\n주소: 서울시 합성구 시험로 1/,'보낸 곳 전화 · 주소');assert.match(sent3.subject,/^\(광고\) 〔SYNK PULSE〕 /);
  // 다시 돌아도 같은 순간을 두 번 넣지 않는다.
  f.advance(60);await f.service.tick();assert.equal(f.outbox().filter(item=>item.moment==='followup_3d').length,1);
  f.advance(60*24*11);await f.service.tick();await f.service.tick();
  const fourteen=f.outbox().filter(item=>item.moment==='followup_14d');
  assert.deepEqual(fourteen.map(item=>[item.projectId,item.state]),[[yes.id,'sent']]);
  const sent14=f.relay.sent.at(-1);assert.match(sent14.subject,/첫 3초를 바꿔 새로 보여 줄 때예요/);assert.ok(sent14.subject.startsWith('(광고) 〔SYNK PULSE〕 '),'광고성 메일은 제목 맨 앞에 (광고) — 중계도 받는다');assert.match(sent14.body,/크몽에서 안전결제로 편하게 재주문하실 수 있어요/);
  f.advance(60*24*30);await f.service.tick();assert.equal(f.outbox().filter(item=>item.moment.startsWith('followup')).length,2,'한 프로젝트에 두 통뿐');
});

test('후속 제안 메일: 넣은 뒤 보내기 전에 동의를 거두거나 보관하면 보내지 않는다 · 직접 건은 작업방으로 부른다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=receipted(f,{stage:'delivered',versions:deliveredVersions(f.now),studio:{request:{status:'confirmed',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now}}}});
  f.advance(60*24*3+1);
  // 함에 넣기만 하고(fill) 보내기 전에 동의를 거둔다.
  f.service.fill();assert.equal(f.outbox().filter(item=>item.moment==='followup_3d').length,1);
  const stored=f.store.get('clientProjects',row.id);f.store.put('clientProjects',row.id,{...stored,studio:{...stored.studio,request:{...stored.studio.request,answers:{...stored.studio.request.answers,marketingConsent:false}}}});
  await f.service.tick();
  const item=f.outbox().find(entry=>entry.moment==='followup_3d');assert.equal(item.state,'skipped');assert.equal(item.reason,'no_consent');
  const testSender={phone:'02-0000-0000',address:'서울시 합성구 시험로 1'};
  assert.match(pulseMailCompose(row,'followup_14d','ko',null,testSender).body,/앱의 「내 광고 방」에서 담당자에게 한 줄 남겨 주세요/);
  assert.doesNotMatch(pulseMailCompose(row,'followup_14d','ko',null,testSender).body,/크몽/);
});

test('결제 요청 메일: 확인한 결제 · 크몽 선결제에는 어떤 경우에도 보내지 않는다',()=>{
  const row=payment=>({studio:{request:{answers:{},payment}}});
  assert.equal(pulseMailActed(row({status:'requested',guide:'계좌',amount:290000}),'payment_requested'),false,'안내가 있는 열린 요청만 보낸다');
  assert.equal(pulseMailActed(row({status:'confirmed',channel:'kmong',prepaid:true}),'payment_requested'),true);
  assert.equal(pulseMailActed(row({status:'confirmed'}),'payment_requested'),true);
  assert.equal(pulseMailActed(row({status:'requested',guide:'계좌',prepaid:true}),'payment_requested'),true,'선결제로 적힌 결제는 늘 건너뛴다');
});

test('납품 메일: 영상은 받은 파일의 비율에 맞춰 올리라는 한 줄, 사진은 원본 사진 파일 안내(한국어 · 영어, GC7)',()=>{
  // 이번 납품에 자막 없는 판(납품 준비의 -clean 종류)이 실제로 담긴 15초 주문(195 검수 GC6: 상품 이름만으로 단정하지 않는다).
  const row={studio:{request:{answers:{name:'오미톡',package:'s15'}}},versions:[{id:'v1',kind:'preview',approvedAt:'2026-12-01T00:00:00.000Z'},{id:'f1',kind:'final',label:'15초 본편',approvedPreviewId:'v1',requirementId:'video'},{id:'f2',kind:'final',label:'15초 본편 클린',approvedPreviewId:'v1',requirementId:'video-clean'}]};
  const video=pulseMailCompose(row,'final_ready','ko',{versionId:'f1'}).body;
  // P2-7: 자막 없는 판은 실제로 함께 준 납품에만 있다고 말하고, 「있다면」 같은 조건문은 내보내지 않는다.
  assert.match(video,/각 매체의 화면 비율에 맞춰 바로 올리실 수 있어요\. 자막 없는 판도 함께 드렸으니 상세페이지에 넣거나 다시 편집할 때 써 보세요\./);
  assert.doesNotMatch(video,/있다면/);
  const corp=pulseMailCompose({studio:{request:{answers:{name:'오미톡',package:'corp'}}}},'final_ready').body;
  assert.match(corp,/각 매체의 화면 비율에 맞춰 바로 올리실 수 있어요\.\n/);assert.doesNotMatch(corp,/자막 없는|있다면/);
  assert.doesNotMatch(video,/9:16 세로 파일을, 유튜브에 16:9/,'패키지에 없는 비율 파일을 지칭하지 않는다');
  const photo=pulseMailCompose({studio:{request:{answers:{name:'오미톡',package:'photo'}}}},'final_ready').body;
  assert.match(photo,/상세페이지와 배너에 바로 쓰실 수 있는 원본 사진 파일이에요\. 받아 보시고 따로 보관해 주세요\./);assert.doesNotMatch(photo,/클린본|화면 비율/);
  assert.match(pulseMailCompose(row,'final_ready','en').body,/aspect ratio/);assert.match(pulseMailCompose({studio:{request:{answers:{package:'photo'}}}},'final_ready','en').body,/original photo files/);
  assert.equal(pulseMailCompose(row,'followup_14d','en',null,{phone:'02-0000-0000',address:'1 Test-ro, Seoul'}).subject.startsWith('(광고) [SYNK PULSE] '),true,'GD2(v3): 영어 광고 메일도 (광고)');
  assert.ok(PULSE_MAIL_MOMENTS.includes('followup_3d')&&PULSE_MAIL_MOMENTS.includes('followup_14d'));
});

// GC1 · GC2 · CC2 · CC4: 보낸 기록은 함이 지워져도 남고, 창 밖(10일 · 35일 뒤)이나 새 최종 파일이 붙은 묶음에는 보내지 않는다.
test('후속 제안 메일: 영구 발송 기록 · 발송 창 · 지금 묶음의 수령 확인만(95일 뒤 · 메일 끔을 몇 달 뒤 풀어도 다시 나가지 않는다)',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const base=(extra={})=>({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:{status:'confirmed',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now},...extra}}});
  const row=receipted(f,base());
  const muted=receipted(f,base({contact:{mailOff:true}}));
  f.advance(60*24*3+1);await f.service.tick();await f.service.tick();
  assert.deepEqual(f.outbox().filter(item=>item.moment==='followup_3d').map(item=>[item.projectId,item.state]),[[row.id,'sent']]);
  assert.ok(f.store.get(PULSE_FOLLOWUP_SENT,row.id+'|followup_3d'),'프로젝트 · 순간마다 영구 기록');
  // 함을 지워도(90일 정리) 같은 순간을 다시 넣지 않는다.
  for(const item of f.outbox())f.store.remove(PULSE_MAIL_OUTBOX,item.id);
  f.advance(60);await f.service.tick();assert.equal(f.outbox().filter(item=>item.moment==='followup_3d').length,0,'영구 기록이 막는다');
  // 95일 뒤 함이 비어 있어도 어떤 후속 메일도 다시 나가지 않는다(14일 제안은 35일 창이 지나 보내지 않는다).
  const sentBefore=f.relay.sent.length;
  f.advance(60*24*11);await f.service.tick();await f.service.tick();
  const fourteen=f.outbox().filter(item=>item.moment==='followup_14d'&&item.projectId===row.id);assert.equal(fourteen.length,1);assert.equal(fourteen[0].state,'sent');
  for(const item of f.outbox())f.store.remove(PULSE_MAIL_OUTBOX,item.id);
  f.advance(60*24*81);await f.service.tick();await f.service.tick();
  assert.equal(f.outbox().filter(item=>item.moment.startsWith('followup')).length,0,'95일 뒤에도 다시 넣지 않는다');assert.equal(f.relay.sent.length,sentBefore+1);
  // 메일 끔을 몇 달 뒤 풀어도 창이 지난 안부 · 제안은 한꺼번에 나가지 않는다.
  const stored=f.store.get('clientProjects',muted.id);f.store.put('clientProjects',muted.id,{...stored,studio:{...stored.studio,request:{...stored.studio.request,contact:{mailOff:false}}}});
  await f.service.tick();await f.service.tick();
  assert.ok(!f.outbox().some(item=>item.projectId===muted.id),'창 밖');
  assert.equal(pulseFollowupReason(f.store.get('clientProjects',muted.id),'followup_14d',f.now),'late');
});

test('후속 제안 메일: 새 최종 파일이 붙어 수령 대기가 되면 앞 확인으로는 보내지 않는다(넣은 뒤 보내기 전에도)',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=receipted(f,{stage:'delivered',versions:deliveredVersions(f.now),studio:{request:{status:'confirmed',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now}}}});
  assert.equal(pulseFollowupReceiptAt(row),f.now);
  f.advance(60*24*3+1);f.service.fill();
  const queued=f.outbox().find(item=>item.moment==='followup_3d');assert.equal(queued.state,'pending');
  // 보내기 전에 새 최종 파일을 붙인다 — 묶음 열쇠가 바뀌어 앞 수령 확인은 지금 묶음의 것이 아니다.
  const stored=f.store.get('clientProjects',row.id),preview=stored.versions[0];
  const next={...stored,versions:[...stored.versions,{id:randomUUID(),kind:'final',label:'추가 최종본',url:'https://example.test/g.mp4',createdAt:f.now,approvedPreviewId:preview.id}]};
  f.store.put('clientProjects',row.id,next);
  assert.equal(pulseFollowupReceiptAt(next),null,'새 묶음은 수령 대기');
  await f.service.tick();
  assert.deepEqual([f.outbox().find(item=>item.id===queued.id).state,f.outbox().find(item=>item.id===queued.id).reason],['skipped','no_receipt']);
  // 수령 확인 기록이 배열이 아닌 깨진 저장본도 던지지 않는다.
  assert.equal(pulseFollowupReceiptAt({...next,deliveryReceipts:{bad:true}}),null);
});

// 12-07 Track 1 v2 교차 검수(GC2 · GC4): 판 1 중계 동안 진행 메일은 그대로, 광고 메일은 버리지 않고 판 2를 기다린다. 영구 기록은 실제로 보낸 때만, 새 묶음은 다시 넣는다.
test('v2 후속 안내: 판 1 중계에서는 광고 메일을 미뤘다가 판 2로 다시 배포하면 보내고, 새 묶음 수령 뒤에는 다시 넣는다',async t=>{
  const f=await fixture(t);
  const asV1=(url,init)=>init.method==='GET'?f.relay.fetch(url,init).then(async response=>answer({...JSON.parse(await response.text()),version:1,protocol:undefined,capabilities:undefined})):null;
  f.override=asV1;await f.connect();f.advance(1);
  assert.deepEqual([f.service.settings(f.admin).connection.state,f.service.settings(f.admin).connection.version],['ok',1],'판 1 중계도 유효한 연결이다');
  const consented={stage:'delivered',versions:deliveredVersions(f.now),studio:{request:{status:'confirmed',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now}}}};
  const row=receipted(f,consented);
  const progress=f.project();f.event(progress,'preview_ready');f.advance(4);await f.service.tick();
  assert.equal(f.outbox().find(item=>item.projectId===progress.id).state,'sent','진행 메일은 판 1에서도 간다');
  f.advance(60*24*3);await f.service.tick();
  assert.equal(f.outbox().filter(item=>item.moment.startsWith('followup')).length,0,'판 1 동안 광고 메일은 넣지 않는다');
  assert.equal(f.store.get(PULSE_FOLLOWUP_SENT,row.id+'|followup_3d'),null);
  // 판 2로 다시 배포하면(한 시간마다 판을 다시 본다) 그 창 안에서 보낸다.
  f.override=null;f.advance(61);await f.service.tick();
  assert.deepEqual([f.service.settings(f.admin).connection.version,f.service.settings(f.admin).connection.protocol],[1,2],'GD1(v3): 판 번호 1 그대로 · protocol 2로 새 기능을 연다');
  const sent=f.outbox().find(item=>item.moment==='followup_3d');assert.equal(sent.state,'sent');
  assert.ok(f.relay.sent.at(-1).subject.startsWith('(광고) 〔SYNK PULSE〕 '));
  assert.ok(f.store.get(PULSE_FOLLOWUP_SENT,row.id+'|followup_3d'),'보낸 뒤에 영구 기록');
  // 이미 함에 든 광고 메일은 판 1로 되돌아가면 실패로 버리지 않고 미룬다.
  const second=receipted(f,consented);f.advance(60*24*3+1);f.service.fill();
  const held=f.outbox().find(item=>item.projectId===second.id&&item.moment==='followup_3d');assert.equal(held.state,'pending');
  assert.equal(f.store.get(PULSE_FOLLOWUP_SENT,second.id+'|followup_3d'),null,'넣을 때는 영구 기록을 적지 않는다');
  f.override=asV1;await f.service.ping(f.admin);await f.service.tick();
  assert.deepEqual([f.outbox().find(item=>item.id===held.id).state,f.outbox().find(item=>item.id===held.id).reason],['pending','relay_upgrade_needed']);
  f.override=null;await f.service.ping(f.admin);f.advance(61);await f.service.tick();
  assert.equal(f.outbox().find(item=>item.id===held.id).state,'sent');
});

test('v2 후속 안내: 보내기 전에 새 최종본이 붙어 앞 줄이 닫혀도, 새 묶음 수령 확인 뒤 창 안에서 다시 넣어 보낸다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=receipted(f,{stage:'delivered',versions:deliveredVersions(f.now),studio:{request:{status:'confirmed',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now}}}});
  f.advance(60*24*3+1);f.service.fill();
  const first=f.outbox().find(item=>item.moment==='followup_3d');
  const stored=f.store.get('clientProjects',row.id),preview=stored.versions[0];
  const next={...stored,versions:[...stored.versions,{id:randomUUID(),kind:'final',label:'추가 최종본',url:'https://example.test/g.mp4',createdAt:f.now,approvedPreviewId:preview.id}]};
  f.store.put('clientProjects',row.id,next);await f.service.tick();
  assert.equal(f.outbox().find(item=>item.id===first.id).reason,'no_receipt');
  assert.equal(f.store.get(PULSE_FOLLOWUP_SENT,row.id+'|followup_3d'),null,'보내지 않았으니 영구 기록이 없다');
  // 새 묶음을 받았다고 하면 3일 뒤 다시 넣어 보낸다.
  const key=clientDeliveryIdentity(next).deliveryKey;f.store.put('clientProjects',row.id,{...next,deliveryReceipts:[...next.deliveryReceipts,{id:randomUUID(),actor:'customer',deliveryKey:key,confirmedAt:f.now}]});
  f.advance(60*24*3+1);await f.service.tick();
  const again=f.outbox().filter(item=>item.moment==='followup_3d'&&item.id!==first.id);
  assert.deepEqual(again.map(item=>item.state),['sent']);
  assert.ok(f.store.get(PULSE_FOLLOWUP_SENT,row.id+'|followup_3d'));
  // 한 번 보낸 뒤에는 다른 묶음이 와도 다시 보내지 않는다.
  const third={...f.store.get('clientProjects',row.id)};third.versions=[...third.versions,{id:randomUUID(),kind:'final',label:'셋째',url:'https://example.test/h.mp4',createdAt:f.now,approvedPreviewId:preview.id}];
  third.deliveryReceipts=[...third.deliveryReceipts,{id:randomUUID(),actor:'customer',deliveryKey:clientDeliveryIdentity(third).deliveryKey,confirmedAt:f.now}];f.store.put('clientProjects',row.id,third);
  f.advance(60*24*3+1);await f.service.tick();
  assert.equal(f.outbox().filter(item=>item.moment==='followup_3d'&&item.state==='sent').length,1);
});
// 12-07 Track 1 v4 교차 검수(GD2 · CD1 · GD3 · GD4).
const v4Consented=f=>({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:{status:'confirmed',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',marketingConsent:true},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now}}}});
test('v4 GD2 · CD1: ad-en을 알리지 않는 중계면 영어 광고 메일만 보류하고, 판 재확인의 일시 오류로 잘 되던 연결을 끊지 않는다',async t=>{
  const english=new Set();const f=await fixture(t,{localeOf:row=>english.has(row.id)?'en':'ko'});
  const asOld=(url,init)=>init.method==='GET'?f.relay.fetch(url,init).then(async response=>answer({...JSON.parse(await response.text()),protocol:2,capabilities:['ad-kr','en']})):null;
  f.override=asOld;await f.connect();f.advance(1);
  assert.deepEqual(f.service.settings(f.admin).connection.capabilities,['ad-kr','en']);
  const ko=receipted(f,v4Consented(f)),en=receipted(f,v4Consented(f));english.add(en.id);
  f.advance(60*24*3+1);await f.service.tick();
  const koItem=f.outbox().find(item=>item.projectId===ko.id),enItem=f.outbox().find(item=>item.projectId===en.id);
  assert.equal(koItem.state,'sent','한국어 광고 메일은 ad-kr로 간다');assert.ok(f.relay.sent.at(-1).subject.startsWith('(광고) 〔SYNK PULSE〕 '));
  assert.deepEqual([enItem.state,enItem.reason],['pending','relay_upgrade_needed'],'영어 광고 메일은 ad-en 중계를 기다린다');
  // 한 시간 뒤 판 재확인 ping이 네트워크 오류여도 ok 연결과 기능 목록을 지킨다(확인 시각만 바뀐다).
  const before=f.service.settings(f.admin).connection.checkedAt;
  f.override=(url,init)=>{if(init.method==='POST'&&JSON.parse(init.body).op==='ping')throw new Error('network');return asOld(url,init);};
  f.advance(61);await f.service.tick();
  const kept=f.service.settings(f.admin).connection;
  assert.deepEqual([kept.state,kept.capabilities],['ok',['ad-kr','en']]);assert.notEqual(kept.checkedAt,before);
  // 새 중계(ad-en)를 배포하면 한 시간 재확인으로 풀려 보낸다.
  f.override=null;f.advance(61);await f.service.tick();await f.service.tick();
  assert.equal(f.outbox().find(item=>item.id===enItem.id).state,'sent');assert.ok(f.relay.sent.at(-1).subject.startsWith('(광고) [SYNK PULSE] '));
});

test('v4 GD3: 중계가 구판으로 내려가 광고 제목 머리를 거부하면 실패로 닫지 않고 보류하며, 한국어 진행 메일은 계속 간다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=receipted(f,v4Consented(f));
  f.override=(url,init)=>init.method==='POST'&&String(JSON.parse(init.body).subject||'').startsWith('(광고)')?answer({ok:false,status:'rejected',code:'subject'}):null;
  f.advance(60*24*3+1);await f.service.tick();
  const held=f.outbox().find(item=>item.projectId===row.id);
  assert.deepEqual([held.state,held.reason,held.attempts],['pending','relay_upgrade_needed',0]);
  /* GA5(v4-r2): 거부된 ad-kr만 내리고 en · ad-en · cs-receipt는 남긴다. */ const c=f.service.settings(f.admin).connection;assert.deepEqual([c.state,c.protocol,c.capabilities],['ok',2,['en','ad-en','cs-receipt','quote-pdf']]);
  const progress=f.project();f.event(progress,'preview_ready');f.advance(4);await f.service.tick();
  assert.equal(f.outbox().find(item=>item.projectId===progress.id).state,'sent','진행 메일은 그대로');
  f.override=null;await f.service.ping(f.admin);f.advance(61);await f.service.tick();
  assert.equal(f.outbox().find(item=>item.id===held.id).state,'sent','중계가 다시 올라오면 저절로 보낸다');
});

// GA5(v4-r2): 영어 광고 머리(ad-en)만 거부한 중계에서도 같은 회차의 한국어 광고 후속 메일(ad-kr)은 그대로 간다.
test('v4-r2 GA5: ad-en만 거부되면 그 기능만 내리고 같은 회차의 한국어 후속 메일은 보낸다',async t=>{
  const english=new Set();const f=await fixture(t,{localeOf:row=>english.has(row.id)?'en':'ko'});await f.connect();f.advance(1);
  const en=receipted(f,v4Consented(f));english.add(en.id);const ko=receipted(f,v4Consented(f));
  f.override=(url,init)=>init.method==='POST'&&String(JSON.parse(init.body).subject||'').startsWith('(광고) [SYNK PULSE]')?answer({ok:false,status:'rejected',code:'subject'}):null;
  f.advance(60*24*3+1);await f.service.tick();
  const enItem=f.outbox().find(item=>item.projectId===en.id),koItem=f.outbox().find(item=>item.projectId===ko.id);
  assert.deepEqual([enItem.state,enItem.reason],['pending','relay_upgrade_needed']);
  assert.equal(koItem.state,'sent','한국어 광고 후속 메일은 ad-kr로 간다');assert.ok(f.relay.sent.some(mail=>mail.subject.startsWith('(광고) 〔SYNK PULSE〕 ')));
  const c=f.service.settings(f.admin).connection;assert.deepEqual([c.state,c.protocol,c.capabilities],['ok',2,['ad-kr','en','cs-receipt','quote-pdf']]);
});

test('v4 GD4: 후속 안내는 48시간 만료가 아니라 발송 창을 따른다 — 3일째 보류된 줄이 6일째 중계 복구에 나간다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=receipted(f,v4Consented(f));
  f.advance(60*24*3+1);f.service.fill();
  const queued=f.outbox().find(item=>item.projectId===row.id&&item.moment==='followup_3d');assert.equal(queued.state,'pending');
  const asV1=(url,init)=>init.method==='GET'?f.relay.fetch(url,init).then(async response=>answer({...JSON.parse(await response.text()),version:1,protocol:undefined,capabilities:undefined})):null;
  f.override=asV1;await f.service.ping(f.admin);await f.service.tick();
  assert.equal(f.outbox().find(item=>item.id===queued.id).reason,'relay_upgrade_needed');
  f.advance(60*24*3);f.override=null;await f.service.ping(f.admin);await f.service.tick();
  const done=f.outbox().find(item=>item.id===queued.id);assert.deepEqual([done.state,done.reason],['sent',null]);
});
// 195판(P2-7 · P2-8 · P1-3): 고친 영상 메일, 결제 확인 · 추가 서비스 진행 메일, 수령 확인 안내, 숫자 볼 날.
const paidRequest=(f,extra={})=>({status:'confirmed',number:'P-1108-ABCD',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15'},rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:f.now,dueDate:'2026-11-20'},...extra});
const addonItem=(id,addonId,status,extra={})=>({id,addonId,name:addonId==='sales-tracking'?'무료 판매 추적 세팅':'월간 숏폼 훅 변형과 성과 점검',status,note:'',storeUrl:'',amount:addonId==='sales-tracking'?0:390000,staffNote:'',at:'2026-11-08T00:00:00.000Z',updatedAt:'2026-11-08T00:00:00.000Z',trail:[],...extra});
const sendAll=async f=>{for(let i=0;i<4;i++)await f.service.tick();};

test('고친 영상 메일(P2-7): 앞 시안에 손님 의견이 있으면 「고친 영상」으로 쓰고, 첫 시안 · 의견 없는 둘째 판 · 사진은 그에 맞게 쓴다',()=>{
  const first={id:'p1',kind:'preview',label:'1차 영상'},second={id:'p2',kind:'preview',label:'2차 영상'};
  const row=(messages=[],pack='s15')=>({studio:{request:{answers:{name:'오미톡',package:pack}}},versions:[first,second],messages});
  const asked=[{id:'m1',author:'customer',action:'feedback',versionId:'p1',text:'손등을 더 가까이'}];
  const revised=pulseMailCompose(row(asked),'preview_ready','ko',{versionId:'p2'});
  assert.equal(revised.subject,'〔SYNK PULSE〕 오미톡 광고, 고친 영상을 확인해 주세요');assert.match(revised.body,/보내 주신 의견을 반영해 영상을 고쳤어요\./);
  const firstMail=pulseMailCompose(row(asked),'preview_ready','ko',{versionId:'p1'});
  assert.equal(firstMail.subject,'〔SYNK PULSE〕 오미톡 광고 영상을 확인해 주세요');assert.notEqual(firstMail.body,revised.body);
  assert.equal(pulseMailCompose(row(),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고 영상을 확인해 주세요','의견 없이 함께 올린 두 파일은 고친 것이 아니다');
  assert.equal(pulseMailCompose(row(asked,'photo'),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고, 고친 사진을 확인해 주세요');
  const en=pulseMailCompose(row(asked),'preview_ready','en',{versionId:'p2'});assert.match(en.subject,/your revised film is ready for review/);assert.doesNotMatch((en.subject+en.body).replace(/오미톡/g,''),/[가-힣]/u);
  // 195 재검수 GE3: 세로 · 가로 두 파일을 올린 뒤 첫 파일에 의견을 남겨도, 이미 올라가 있던 둘째 파일은 고친 영상이 아니다. 그 의견 뒤에 올린 파일만 고친 것이다.
  const timed=askedAt=>({studio:{request:{answers:{name:'오미톡',package:'s15'}}},versions:[{...first,createdAt:'2026-11-08T03:00:00.000Z'},{...second,createdAt:'2026-11-08T03:00:20.000Z'}],messages:[{...asked[0],at:askedAt}]});
  assert.equal(pulseMailCompose(timed('2026-11-08T03:01:00.000Z'),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고 영상을 확인해 주세요');
  assert.equal(pulseMailCompose(timed('2026-11-08T03:00:10.000Z'),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고, 고친 영상을 확인해 주세요');
  // 195 셋째 검수 GA10: 올린 시각과 같은 때의 의견도 이 파일에 들어갔을 수 없다. 1밀리초라도 먼저면 센다.
  assert.equal(pulseMailCompose(timed('2026-11-08T03:00:20.000Z'),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고 영상을 확인해 주세요');
  assert.equal(pulseMailCompose(timed('2026-11-08T03:00:19.999Z'),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고, 고친 영상을 확인해 주세요');
  // 앞 시안을 승인만 하셨거나 물어보기만 하셨으면 다음 파일은 고친 영상이 아니다(시리즈 둘째 편 등).
  for(const action of ['approve','support'])assert.equal(pulseMailCompose(row([{...asked[0],action}]),'preview_ready','ko',{versionId:'p2'}).subject,'〔SYNK PULSE〕 오미톡 광고 영상을 확인해 주세요',action);
});

test('결제 확인 · 추가 서비스 메일(P2-8): 결제 확인과 견적 · 시작 · 마침은 한 통씩, 메모만 고친 저장과 그사이 바뀐 상태는 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const paid=f.project({studio:{request:paidRequest(f)}});
  f.event(paid,'payment_confirmed');await f.service.tick();f.advance(4);await sendAll(f);
  assert.equal(f.outbox().find(item=>item.projectId===paid.id&&item.moment==='payment_confirmed')?.state,'sent');
  const pay=f.relay.sent.find(mail=>/결제를 확인했어요$/.test(mail.subject));
  assert.equal(pay.subject,'〔SYNK PULSE〕 오미톡 광고, 결제를 확인했어요');assert.match(pay.body,/결제가 확인되어 바로 이어서 제작을 진행할게요\. 결과물은 11월 20일에 받아 보실 수 있어요\./);assert.doesNotMatch(pay.subject,/\(광고\)/,'거래 안내라 광고 표시가 없다');
  // 함에 들어간 뒤 3분 안에 환불했으면 결제 확인 메일은 나가지 않는다(195 핵심 검수 GD3: 처음부터 취소된 결제로는 이 길을 지나지 않는다).
  const line=(row,addonId)=>f.outbox().find(item=>item.projectId===row.id&&(!addonId||item.addonId===addonId)),change=(row,edit)=>{const stored=f.store.get('clientProjects',row.id);f.store.put('clientProjects',row.id,{...stored,studio:edit(structuredClone(stored.studio))});},turn=(row,id,status)=>change(row,studio=>({...studio,addons:{schemaVersion:1,requests:studio.addons.requests.map(item=>item.id===id?{...item,status}:item)}}));
  const cancelled=f.project({studio:{request:paidRequest(f)}}),soFar=f.relay.sent.length;
  f.event(cancelled,'payment_confirmed');await f.service.tick();assert.equal(line(cancelled)?.state,'pending','먼저 함에 들어간다');
  change(cancelled,studio=>({...studio,request:{...studio.request,payment:{...studio.request.payment,status:'cancelled',cancelledAt:f.now}}}));f.advance(4);await sendAll(f);
  assert.deepEqual([line(cancelled).state,line(cancelled).reason],['skipped','acted']);assert.equal(f.relay.sent.length,soFar);

  const shop=f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{checkDate:'2026-12-08'}),addonItem('ad-2','monthly-hooks','quoted'),addonItem('ad-3','monthly-hooks','quoted')]}}});
  f.event(shop,'addon_updated',{resource:'ad-1:2',addonId:'ad-1',addonStatus:'active'});
  f.event(shop,'addon_updated',{resource:'ad-2:2',addonId:'ad-2',addonStatus:'quoted'});
  f.event(shop,'addon_updated',{resource:'ad-1:3',addonId:'ad-1'});   // 메모나 날만 고친 저장: 앱 알림만
  f.event(shop,'addon_updated',{resource:'ad-3:2',addonId:'ad-3',addonStatus:'quoted'});
  await f.service.tick();assert.equal(line(shop,'ad-3')?.state,'pending');turn(shop,'ad-3','active');   // 견적 뒤 바로 진행으로 바뀜: 함에 든 견적 메일은 늦은 소식
  f.advance(4);await sendAll(f);
  const rows=f.outbox().filter(item=>item.projectId===shop.id&&item.moment==='addon_updated');
  assert.deepEqual(rows.filter(item=>item.state==='sent').map(item=>item.addonId).sort(),['ad-1','ad-2']);
  assert.deepEqual([line(shop,'ad-3').state,line(shop,'ad-3').reason],['skipped','acted'],'지금 상태와 다른 사건은 보내지 않는다');
  const started=f.relay.sent.find(mail=>/추가 서비스를 시작했어요$/.test(mail.subject)),quoted=f.relay.sent.find(mail=>/추가 서비스 안내를 확인해 주세요$/.test(mail.subject));
  assert.equal(started.subject,'〔SYNK PULSE〕 오미톡 광고, 추가 서비스를 시작했어요');assert.match(started.body,/요청하신 추가 서비스를 시작했어요\. 판매 숫자는 12월 8일에 함께 살펴볼게요\./);
  assert.match(quoted.body,/요청하신 추가 서비스의 견적\(39만 원\)과 진행 안내를 보내 드렸어요\./);
  const done=pulseMailCompose({studio:{request:paidRequest(f),addons:{requests:[addonItem('ad-1','sales-tracking','done')]}}},'addon_updated','ko',{addonId:'ad-1',addonStatus:'done'});
  assert.equal(done.subject,'〔SYNK PULSE〕 오미톡 광고, 추가 서비스를 마쳤어요');
  // 마침도 실제 사건으로 한 통만 나간다(195 핵심 검수 GD4).
  turn(shop,'ad-1','done');f.event(shop,'addon_updated',{resource:'ad-1:4',addonId:'ad-1',addonStatus:'done'});await f.service.tick();f.advance(4);await sendAll(f);f.advance(60);await sendAll(f);
  assert.equal(f.relay.sent.filter(mail=>/추가 서비스를 마쳤어요$/.test(mail.subject)).length,1);
  const en=pulseMailCompose({studio:{request:paidRequest(f),addons:{requests:[addonItem('ad-1','sales-tracking','active',{checkDate:'2026-12-08'})]}}},'addon_updated','en',{addonId:'ad-1',addonStatus:'active'});
  assert.doesNotMatch((en.subject+en.body).replace(/오미톡|김손님/g,''),/[가-힣]/u,'영어 메일에 한국어가 새지 않는다');assert.match(en.body,/December 8/);
});

test('수령 확인 안내(P2-8): 기다리기로 한 날이 지나도 수령 확인이 없으면 손님에게 한 통, 동의와 상관없고 다시 넣지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const delivered=(answers={},extra={})=>({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:paidRequest(f,{answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15',...answers}})},...extra});
  const waiting=f.project(delivered({marketingConsent:false}));
  const got=receipted(f,delivered());
  const off=f.project(delivered({},{deliveryReminderDays:0}));
  const mailOff=f.project({...delivered(),studio:{request:paidRequest(f,{contact:{mailOff:true}})}});
  assert.equal(pulseReceiptNudgeReason(f.store.get('clientProjects',waiting.id),f.now),'early');
  assert.equal(pulseReceiptNudgeReason(f.store.get('clientProjects',got.id),f.now),'received');
  assert.equal(pulseReceiptNudgeReason(f.store.get('clientProjects',off.id),f.now),'off');
  assert.equal(pulseReceiptNudgeReason({studio:{request:{}},stage:'producing'},f.now),'not_delivered');
  f.advance(60*24*2);await sendAll(f);
  assert.equal(f.outbox().filter(item=>item.moment==='receipt_nudge').length,0,'기다리기로 한 3일 전에는 넣지 않는다');
  f.advance(60*24+1);await sendAll(f);
  const nudges=f.outbox().filter(item=>item.moment==='receipt_nudge');
  assert.deepEqual(nudges.map(item=>[item.projectId,item.state]),[[waiting.id,'sent']],'받았다고 한 · 기다리지 않기로 한 · 메일을 끈 프로젝트에는 보내지 않는다');
  const mail=f.relay.sent.at(-1);
  assert.equal(mail.subject,'〔SYNK PULSE〕 오미톡 광고, 받으신 파일을 확인해 주세요');assert.match(mail.body,/아직 수령 확인이 남지 않아/);assert.doesNotMatch(mail.body,/후속 활용 안내 수신에 동의/);
  const key=`${waiting.id}|receipt_nudge|${clientDeliveryIdentity(f.store.get('clientProjects',waiting.id)).deliveryKey}`;
  assert.equal(f.store.get(PULSE_NOTICE_SENT,key)?.outboxId,nudges[0].id,'보낸 기록은 따로 남는다');
  f.advance(60*24);await sendAll(f);assert.equal(f.outbox().filter(item=>item.moment==='receipt_nudge').length,1,'같은 납품 묶음에는 한 통');
  assert.ok(!f.outbox().some(item=>item.projectId===mailOff.id),'메일을 끈 손님');
});

test('수령 확인 안내(P2-8): 넣은 뒤 보내기 전에 손님이 받았다고 하면 보내지 않고, 이 서버가 알기 전의 납품에는 넣지 않는다',async t=>{
  const f=await fixture(t);await f.connect();
  const old=f.project({stage:'delivered',versions:deliveredVersions('2026-11-01T00:00:00.000Z'),studio:{request:paidRequest(f)}});
  f.advance(1);
  const row=f.project({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:paidRequest(f)}});
  // 한국 시각 새벽에 날이 바뀌면 아침 10시 뒤에 보낸다.
  f.advance(60*24*3-60*12);f.service.fill();
  const item=f.outbox().find(entry=>entry.projectId===row.id&&entry.moment==='receipt_nudge');
  assert.ok(item,'기다리기로 한 날이 되면 넣는다');assert.ok(Date.parse(item.dueAt)>Date.parse(f.now),'아침 10시 전이면 10시에');
  assert.equal(new Date(Date.parse(item.dueAt)+9*3600000).toISOString().slice(11,16),'10:00');
  assert.ok(!f.outbox().some(entry=>entry.projectId===old.id),'켜기 전에 보낸 납품');
  const key=clientDeliveryIdentity(f.store.get('clientProjects',row.id)).deliveryKey,stored=f.store.get('clientProjects',row.id);
  f.store.put('clientProjects',row.id,{...stored,deliveryReceipts:[{id:randomUUID(),actor:'customer',deliveryKey:key,confirmedAt:f.now}]});
  f.advance(60*12);await sendAll(f);
  const closed=f.outbox().find(entry=>entry.id===item.id);assert.equal(closed.state,'skipped');assert.equal(closed.reason,'received');
  assert.equal(f.relay.sent.length,0);
});

test('숫자 볼 날(P1-3): 진행 중인 판매 추적 · 월간 점검의 그 날에 한 통, 날을 바꾸면 새 날에 다시, 끝낸 요청과 지난 날은 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const today=new Date(Date.parse(f.now)+9*3600000).toISOString().slice(0,10),later=days=>new Date(Date.parse(today+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
  const shop=f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{checkDate:later(1)}),addonItem('ad-2','detail-boost','active',{checkDate:later(1)}),addonItem('ad-3','monthly-hooks','done',{checkDate:later(1)}),addonItem('ad-4','monthly-hooks','active',{checkDate:later(-10)})]}}});
  assert.deepEqual(pulseNumbersDayDue(f.store.get('clientProjects',shop.id),f.now),[]);
  await sendAll(f);assert.equal(f.outbox().filter(item=>item.moment==='numbers_day').length,0,'그 날 전에는 넣지 않는다');
  f.advance(60*24);await sendAll(f);
  const sent=f.outbox().filter(item=>item.moment==='numbers_day');
  assert.deepEqual(sent.map(item=>[item.addonId,item.checkDate,item.state]),[['ad-1',later(1),'sent']],'판매 추적 · 월간 점검만, 진행 중인 것만, 7일 넘게 지난 날은 빼고');
  const mail=f.relay.sent.at(-1);assert.equal(mail.subject,'〔SYNK PULSE〕 오미톡 광고, 판매 숫자를 함께 볼 날이에요');assert.doesNotMatch(mail.subject,/\(광고\)/);
  f.advance(60*24);await sendAll(f);assert.equal(f.outbox().filter(item=>item.moment==='numbers_day').length,1,'같은 날에는 한 통');
  // 담당자가 다음 날을 새로 잡으면 그 날에 다시 한 통.
  const stored=f.store.get('clientProjects',shop.id),next=later(9);
  f.store.put('clientProjects',shop.id,{...stored,studio:{...stored.studio,addons:{schemaVersion:1,requests:stored.studio.addons.requests.map(item=>item.id==='ad-1'?{...item,checkDate:next}:item)}}});
  f.advance(60*24*7);f.service.fill();
  const again=f.outbox().filter(item=>item.moment==='numbers_day'&&item.checkDate===next);assert.equal(again.length,1);
  // 넣은 뒤 보내기 전에 요청을 끝내면 보내지 않는다.
  const now=f.store.get('clientProjects',shop.id);
  f.store.put('clientProjects',shop.id,{...now,studio:{...now.studio,addons:{schemaVersion:1,requests:now.studio.addons.requests.map(item=>item.id==='ad-1'?{...item,status:'done'}:item)}}});
  await sendAll(f);const closed=f.outbox().find(item=>item.id===again[0].id);assert.equal(closed.state,'skipped');assert.equal(closed.reason,'acted');
  assert.equal(pulseNoticeReason(f.store.get('clientProjects',shop.id),{moment:'numbers_day',addonId:'ad-1',checkDate:next},f.now),'acted');
});

// 195 검수 GC5: 크몽 선결제는 열린 되묻기가 남은 asking 상태에서도 확인된다. 그때 결제 확인 메일의 다음 할 일은 되묻기에 답하는 것이다(되묻기 메일의 문장을 그대로 쓴다).
test('결제 확인 메일(GC5): 열린 되묻기가 남아 있으면 「따로 하실 일은 없어요」 대신 되묻기에 답해 달라고 한다',()=>{
  const asking={status:'asking',number:'P-1108-ABCD',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s15'},rounds:[],asks:[{id:'k1',label:'로고 파일',status:'open'}],payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'K-1',confirmedAt:'2026-11-08T03:00:00.000Z'}};
  const ko=pulseMailCompose({studio:{request:asking}},'payment_confirmed');
  assert.match(ko.body,/\n다음 할 일: 앱의 「이것만 더 알려 주세요」 칸에 글이나 파일로 답해 주세요\.\n/);
  assert.doesNotMatch(ko.body,/따로 하실 일은 없어요/);
  const en=pulseMailCompose({studio:{request:asking}},'payment_confirmed','en');
  assert.match(en.body,/\nNext: answer the questions in the app, with text or a file\.\n/);
  assert.doesNotMatch((en.subject+en.body).replace(/오미톡|김손님/g,''),/[가-힣]/u);
  // 되묻기에 다 답한 뒤에는 그대로 「따로 하실 일은 없어요」.
  const answered={...asking,status:'submitted',asks:[{...asking.asks[0],status:'answered'}]};
  assert.match(pulseMailCompose({studio:{request:answered}},'payment_confirmed').body,/\n다음 할 일: 따로 하실 일은 없어요\. 진행 소식은/);
});

// 195 검수 GC2: 판매 추적과 월간 점검을 함께 진행하며 같은 날을 잡으면 그날 메일은 한 통이다(메일에 서비스 이름이 없어 두 통이면 같은 메일이 겹친다).
test('숫자 볼 날(GC2): 같은 날을 잡은 판매 추적과 월간 점검은 그날 한 통으로 보내고, 한쪽을 끝내도 남은 쪽이 있으면 보낸다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const today=new Date(Date.parse(f.now)+9*3600000).toISOString().slice(0,10),later=days=>new Date(Date.parse(today+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
  const both=f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{checkDate:later(1)}),addonItem('ad-2','monthly-hooks','active',{checkDate:later(1)})]}}});
  f.advance(60*24);await sendAll(f);f.advance(60);await sendAll(f);
  const rows=f.outbox().filter(item=>item.projectId===both.id&&item.moment==='numbers_day');
  assert.deepEqual(rows.map(item=>[item.checkDate,item.state]),[[later(1),'sent']],'같은 날은 함에 한 줄');
  assert.equal(f.relay.sent.filter(mail=>/판매 숫자를 함께 볼 날이에요$/.test(mail.subject)).length,1,'손님은 한 통을 받는다');
  assert.equal(f.store.all(PULSE_NOTICE_SENT).filter(entry=>entry.projectId===both.id&&entry.moment==='numbers_day').length,1);
  // 함에 넣은 뒤 보내기 전에 한쪽을 끝내도 같은 날인 다른 쪽이 진행 중이면 그대로 한 통 나간다.
  const other=f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-3','sales-tracking','active',{checkDate:later(2)}),addonItem('ad-4','monthly-hooks','active',{checkDate:later(2)})]}}});
  f.advance(60*24);f.service.fill();
  const stored=f.store.get('clientProjects',other.id);
  f.store.put('clientProjects',other.id,{...stored,studio:{...stored.studio,addons:{schemaVersion:1,requests:stored.studio.addons.requests.map(item=>item.id==='ad-3'?{...item,status:'done'}:item)}}});
  await sendAll(f);
  assert.deepEqual(f.outbox().filter(item=>item.projectId===other.id&&item.moment==='numbers_day').map(item=>item.state),['sent']);
});

// 195 검수 GC3: 「오늘은 … 살펴보는 날이에요」는 그날에만 보낸다. 메일을 꺼 두었다가 며칠 뒤 다시 켜도 지난 날 안내는 나가지 않는다.
test('숫자 볼 날(GC3): 지난 날은 메일을 다시 켜도 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const today=new Date(Date.parse(f.now)+9*3600000).toISOString().slice(0,10),later=days=>new Date(Date.parse(today+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
  const shop=f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{checkDate:later(1)})]}}});
  f.service.configure(f.admin,{enabled:false});
  f.advance(60*24);await sendAll(f);
  f.advance(60*24*2);f.service.configure(f.admin,{enabled:true});f.advance(1);await sendAll(f);
  assert.equal(f.outbox().filter(item=>item.moment==='numbers_day').length,0,'지난 날 안내는 넣지 않는다');
  assert.ok(!f.relay.sent.some(mail=>/판매 숫자를 함께 볼 날이에요$/.test(mail.subject)));
  const row=f.store.get('clientProjects',shop.id);
  assert.deepEqual(pulseNumbersDayDue(row,f.now),[]);
  assert.equal(pulseNoticeReason(row,{moment:'numbers_day',addonId:'ad-1',checkDate:later(1)},f.now),'late');
});

// 195 검수 GC4: 수령 확인 안내를 함에 넣은 뒤 담당자가 기다리는 기간을 늘려 보내지 않고 닫았으면(early), 바뀐 날이 되면 그 안내를 다시 넣어 보낸다.
test('수령 확인 안내(GC4): 기다리는 기간을 늘려 닫힌 안내는 바뀐 날에 다시 넣어 한 통 보낸다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:paidRequest(f)}});
  f.advance(60*24*3-60*12);f.service.fill();
  const queued=f.outbox().find(entry=>entry.projectId===row.id&&entry.moment==='receipt_nudge');assert.equal(queued?.state,'pending');
  const stored=f.store.get('clientProjects',row.id);f.store.put('clientProjects',row.id,{...stored,deliveryReminderDays:5});
  f.advance(60*12);await sendAll(f);
  assert.deepEqual(['state','reason'].map(name=>f.outbox().find(entry=>entry.id===queued.id)[name]),['skipped','early']);
  f.advance(60*24);await sendAll(f);
  assert.equal(f.outbox().find(entry=>entry.id===queued.id).state,'skipped','바뀐 날 전에는 다시 넣지 않는다');
  f.advance(60*24);await sendAll(f);
  const nudges=f.outbox().filter(entry=>entry.projectId===row.id&&entry.moment==='receipt_nudge');
  assert.deepEqual(nudges.map(entry=>[entry.id,entry.state]),[[queued.id,'sent']],'같은 줄을 다시 넣어 보낸다');
  assert.equal(f.relay.sent.filter(mail=>/받으신 파일을 확인해 주세요$/.test(mail.subject)).length,1);
  f.advance(60*24);await sendAll(f);
  assert.equal(f.relay.sent.filter(mail=>/받으신 파일을 확인해 주세요$/.test(mail.subject)).length,1,'보낸 뒤에는 다시 넣지 않는다');
});

test('납품 메일(GC6): 자막 없는 판은 이번 납품에 실제로 담겼을 때만 함께 드렸다고 한다',()=>{
  const approved={id:'v1',kind:'preview',approvedAt:'2026-12-01T00:00:00.000Z'};
  const order=(pkg,versions)=>({studio:{request:{answers:{name:'오미톡',package:pkg}}},versions});
  // 옛 납품 초안처럼 자막 있는 최종 영상 하나만 담은 30초 주문.
  const one=pulseMailCompose(order('s30',[approved,{id:'f1',kind:'final',label:'최종 영상',approvedPreviewId:'v1',requirementId:'video'}]),'final_ready','ko',{versionId:'f1'}).body;
  assert.doesNotMatch(one,/자막 없는 판/);assert.match(one,/각 매체의 화면 비율에 맞춰 바로 올리실 수 있어요\.\n/);
  // 담당자 화면에서 바로 올린 최종본(종류 표시 없음)도 단정하지 않는다.
  assert.doesNotMatch(pulseMailCompose(order('s15',[approved,{id:'f1',kind:'final',label:'최종본',approvedPreviewId:'v1'}]),'final_ready','ko',{versionId:'f1'}).body,/자막 없는 판/);
  // 앞 납품에만 자막 없는 판이 있었으면 새 시안의 납품 메일은 그 말을 하지 않는다.
  const later=order('s15',[approved,{id:'f1',kind:'final',label:'본편',approvedPreviewId:'v1',requirementId:'video'},{id:'f2',kind:'final',label:'클린',approvedPreviewId:'v1',requirementId:'video-clean'},{id:'v2',kind:'preview',approvedAt:'2026-12-05T00:00:00.000Z'},{id:'g1',kind:'final',label:'새 본편',approvedPreviewId:'v2',requirementId:'video'}]);
  assert.doesNotMatch(pulseMailCompose(later,'final_ready','ko',{versionId:'g1'}).body,/자막 없는 판/);
  assert.match(pulseMailCompose(later,'final_ready','ko',{versionId:'f1'}).body,/자막 없는 판도 함께 드렸으니/,'그 앞 납품의 메일은 그대로');
  // 영어도 같은 판정이다.
  assert.doesNotMatch(pulseMailCompose(order('s30',[approved,{id:'f1',kind:'final',label:'Final',approvedPreviewId:'v1',requirementId:'video'}]),'final_ready','en',{versionId:'f1'}).body,/without captions|clean/i);
});

// 195 재검수 GE2: 크몽 선결제는 방향 제안이나 글 콘티가 손님을 기다리는 채로도 확인된다. 다음 할 일은 손님 방의 차례와 같아야 하고, 문장은 그 일의 메일과 같다.
test('결제 확인 메일(재검수 GE2): 손님이 할 일이 남아 있으면 그 일을, 저희 차례면 따로 하실 일이 없다고 적는다',()=>{
  const at='2026-11-08T03:00:00.000Z',base={status:'confirmed',confirmedAt:at,number:'P-1108-ABCD',answers:{name:'오미톡',contactName:'김손님',email:'client@example.com',package:'s30'},rounds:[],asks:[],payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'K-1',confirmedAt:at}};
  const mail=(request={},row={},loc='ko')=>pulseMailCompose({id:'p1',stage:'planning',versions:[],messages:[],...row,studio:{request:{...base,...request,answers:{...base.answers,...(request.answers||{})}}}},'payment_confirmed',loc),next=(...args)=>mail(...args).body.split('\n').find(line=>/^(?:다음 할 일|Next)/.test(line))||'';
  const script={round:1,kind:'script',oneLine:'한 문장',sentAt:at},images={round:2,kind:'images',oneLine:'한 문장',sentAt:at};
  const preview={id:'v1',kind:'preview',label:'1차 시안',createdAt:at},approved={...preview,approvedAt:at},final={id:'f1',kind:'final',label:'최종본',createdAt:at,approvedPreviewId:'v1',guide:'안내'},made={approvedAt:at,rounds:[{...script,approvedAt:at},{...images,approvedAt:at}]};
  const open={directionProposal:{status:'open',round:1,options:[{id:'a'},{id:'b'}]}};
  for(const [name,line,want] of [
    ['방향',next(open),/마음에 드는 방향 하나를 골라 주세요/],
    ['모델',next({modelProposal:{status:'open'}}),/앱의 「내 광고 방」에서 안내를 확인해 주세요/],
    ['글 콘티',next({rounds:[script]}),/「이대로 장면 이미지 만들기」를 눌러 주세요/],
    ['장면 이미지',next({rounds:[{...script,approvedAt:at},images]}),/「이대로 제작 시작」/],
    ['첫 장',next({answers:{package:'photo'},rounds:[{...images,round:1}]}),/첫 장을 보시고 괜찮으면 승인을/],
    ['시안',next(made,{stage:'review',versions:[preview]}),/영상을 보시고 「이 시안 최종 승인」/],
    ['최종본',next(made,{stage:'delivered',versions:[approved,final]}),/「파일과 안내 확인했어요」를 눌러 주세요/],
  ]){assert.match(line,want,name);assert.doesNotMatch(line,/따로 하실 일은 없어요/,name);}
  const received={id:'p1',stage:'delivered',versions:[approved,final],messages:[]};received.deliveryReceipts=[{id:'r1',actor:'customer',deliveryKey:clientDeliveryIdentity(received).deliveryKey,confirmedAt:at}];
  for(const [name,line] of [
    ['방향 제안 전',next()],['의견 반영 중',next({rounds:[{...script,feedbackAt:at}]})],['제작 중',next(made)],
    ['시안 고치는 중',next(made,{stage:'review',versions:[preview],messages:[{id:'m1',author:'customer',action:'feedback',versionId:'v1',text:'더 밝게',at,resolved:false}]})],
    ['승인 뒤 최종본 준비',next(made,{versions:[approved]})],['받으신 뒤',next(made,received)],
  ])assert.match(line,/^다음 할 일: 따로 하실 일은 없어요\. 진행 소식은/,name);
  // 영어 프로젝트도 같은 판정이고 한국어가 새지 않는다.
  for(const request of [open,{modelProposal:{status:'open'}},{rounds:[script]},made]){const en=mail(request,{},'en');assert.match(en.body,/\nNext: /);assert.doesNotMatch((en.subject+en.body).replace(/오미톡|김손님/g,''),/[가-힣]/u);}
});

// 195 재검수 GE5: 중계 한도에 걸려 미뤄진 사이 환불하고 다시 확인하면, 앞 결제의 줄과 새 줄이 같은 메일을 두 번 보낸다.
test('결제 확인 메일(재검수 GE5): 미뤄진 사이 다시 확인한 결제는 지금 결제의 메일 한 통만 나간다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({studio:{request:paidRequest(f)}});f.event(row,'payment_confirmed');f.advance(4);
  f.override=()=>answer({ok:false,status:'busy',code:'cap',version:1});await f.service.tick();
  const held=f.outbox().find(item=>item.projectId===row.id);assert.deepEqual([held.state,held.reason],['pending','cap']);
  f.advance(20);const stored=f.store.get('clientProjects',row.id);
  f.store.put('clientProjects',row.id,{...stored,studio:{request:{...stored.studio.request,payment:{...stored.studio.request.payment,confirmedAt:f.now}}}});f.event(row,'payment_confirmed');
  f.override=null;f.advance(60);await sendAll(f);
  const lines=f.outbox().filter(item=>item.projectId===row.id);assert.equal(lines.length,2);
  assert.deepEqual(lines.map(item=>[item.id===held.id,item.state,item.reason]),[[true,'skipped','acted'],[false,'sent',null]]);
  assert.equal(f.relay.sent.filter(mail=>/결제를 확인했어요$/.test(mail.subject)).length,1);
});

// 195 재검수 GE4: 다시 보내는 때도 한국 시각 아침 10시 뒤다.
test('수령 확인 안내(재검수 GE4): 밤에 하루 한도에 걸려 자정을 넘긴 안내는 새벽이 아니라 아침 10시에 나간다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:paidRequest(f)}}),line=()=>f.outbox().find(item=>item.projectId===row.id&&item.moment==='receipt_nudge'),korea=value=>new Date(Date.parse(value)+9*3600000).toISOString().slice(0,16);
  f.advance(60*24*3+60*11+20);assert.equal(korea(f.now),'2026-11-11T23:21');
  f.override=()=>answer({ok:false,status:'busy',code:'cap',version:1});await f.service.tick();assert.deepEqual([line().state,line().reason],['pending','cap']);
  f.override=null;f.advance(61);assert.equal(korea(f.now),'2026-11-12T00:22');await sendAll(f);
  assert.equal(f.relay.sent.length,0,'새벽에는 보내지 않는다');assert.equal(line().state,'pending');assert.equal(korea(line().nextAttemptAt),'2026-11-12T10:00');
  f.advance(60*9+38);await sendAll(f);assert.equal(line().state,'sent');assert.equal(f.relay.sent.filter(mail=>/받으신 파일을 확인해 주세요$/.test(mail.subject)).length,1);
});

// 195 재검수 GC4: 숫자 볼 날이라는 칸이 생기기 전에 시작한 요청도 시작한 날부터 한 달 뒤 그날에 한 통 나간다.
test('숫자 볼 날(재검수 GC4): 날이 없는 옛 진행 요청도 시작한 날부터 한 달 뒤에 한 통, 지난 날은 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const ago=days=>new Date(Date.parse(f.now)-days*86400000).toISOString(),shop=startedAt=>f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{startedAt})]}}});
  const tomorrow=shop(ago(29)),past=shop(ago(40)),of=row=>f.outbox().filter(item=>item.projectId===row.id&&item.moment==='numbers_day');
  await sendAll(f);assert.deepEqual([of(tomorrow).length,of(past).length],[0,0]);
  f.advance(60*24);await sendAll(f);f.advance(60);await sendAll(f);
  assert.deepEqual(of(tomorrow).map(item=>[item.checkDate,item.state]),[['2026-11-09','sent']]);assert.equal(of(past).length,0);
});

// 195 핵심 검수 GC1: 최종본을 올린 뒤 3분 안에 고친 시안을 올리면, 앞 납품의 「최종 파일이 준비됐어요」는 나가지 않는다.
test('최종 파일 메일(핵심 검수 GC1): 기다리는 사이 새 시안이 올라온 납품의 메일은 보내지 않고, 그대로인 납품은 한 통 보낸다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const make=()=>{const versions=deliveredVersions(f.now),row=f.project({stage:'delivered',versions,studio:{request:paidRequest(f)}});f.event(row,'final_ready',{versionId:versions[1].id});return row;},replaced=make(),kept=make(),line=row=>f.outbox().find(item=>item.projectId===row.id);
  await f.service.tick();assert.deepEqual([line(replaced).state,line(kept).state],['pending','pending']);
  f.advance(1);f.store.put('clientProjects',replaced.id,{...replaced,stage:'review',versions:[...replaced.versions,{id:randomUUID(),kind:'preview',label:'고친 시안',url:'https://example.test/p2.mp4',createdAt:f.now}]});
  f.advance(4);await sendAll(f);
  assert.deepEqual([line(replaced).state,line(replaced).reason],['skipped','acted']);assert.equal(line(kept).state,'sent');assert.equal(f.relay.sent.length,1);
});

// 195 핵심 검수 GC2: 중계가 이틀 동안 끊겨 만료로 닫힌 안내를 다시 넣으면, 같은 줄이 이틀마다 되살아난다.
test('수령 확인 안내(핵심 검수 GC2): 이틀이 지나 만료로 닫힌 안내는 다시 넣지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:paidRequest(f)}}),line=()=>f.outbox().find(item=>item.projectId===row.id&&item.moment==='receipt_nudge');
  f.advance(60*24*3);f.override=()=>{throw new Error('offline');};await f.service.tick();assert.equal(line()?.state,'pending');
  f.override=null;f.advance(60*49);await f.service.tick();assert.deepEqual([line().state,line().reason],['skipped','expired']);
  for(let i=0;i<3;i++){f.advance(60*24);await sendAll(f);assert.deepEqual([line().state,line().reason],['skipped','expired']);}
  assert.equal(f.relay.sent.length,0);
});

// 다시 검수 GA1: 만료로 닫힌 뒤 담당자가 기다리는 기간을 바꾸면 받을 날이 바뀐 것이다. 같은 줄 id(납품 묶음)라도 바뀐 날의 안내는 넣어 한 통 보낸다.
test('수령 확인 안내(다시 검수 GA1): 만료로 닫힌 뒤 기다리는 기간을 바꾸면 바뀐 날에 한 통 보낸다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({stage:'delivered',versions:deliveredVersions(f.now),studio:{request:paidRequest(f)}}),line=()=>f.outbox().find(item=>item.projectId===row.id&&item.moment==='receipt_nudge');
  f.advance(60*24*3);f.override=()=>{throw new Error('offline');};await f.service.tick();assert.equal(line()?.state,'pending');
  f.override=null;f.advance(60*49);await f.service.tick();assert.deepEqual([line().state,line().reason],['skipped','expired']);
  const before=line().dueDate,stored=f.store.get('clientProjects',row.id);f.store.put('clientProjects',row.id,{...stored,deliveryReminderDays:7});
  const nudged=()=>f.relay.sent.filter(mail=>/받으신 파일을 확인해 주세요$/.test(mail.subject)).length;
  for(let i=0;i<4;i++){f.advance(60*24);await sendAll(f);}
  assert.equal(line().state,'sent','바뀐 날의 안내는 나간다');assert.notEqual(line().dueDate,before);assert.equal(nudged(),1);
  f.advance(60*24);await sendAll(f);assert.equal(nudged(),1,'보낸 뒤에는 다시 넣지 않는다');
});

// 195 핵심 검수 GC4: 한도에 걸려 미뤄진 시작 메일이 숫자 볼 날을 지나 나가면, 지난 날을 앞으로의 약속처럼 말하지 않는다.
test('추가 서비스 시작 메일(핵심 검수 GC4): 보내는 때 이미 지난 숫자 볼 날은 적지 않는다',async t=>{
  const started=(sentAt,loc='ko')=>pulseMailCompose({studio:{request:{answers:{name:'오미톡',package:'s15'}},addons:{requests:[addonItem('ad-1','sales-tracking','active',{checkDate:'2026-12-08'})]}}},'addon_updated',loc,{addonId:'ad-1',addonStatus:'active'},null,sentAt).body;
  for(const sentAt of [null,'2026-12-01T03:00:00.000Z','2026-12-08T14:59:00.000Z'])assert.match(started(sentAt),/판매 숫자는 12월 8일에 함께 살펴볼게요\./,String(sentAt));
  for(const loc of ['ko','en'])assert.doesNotMatch(started('2026-12-08T15:00:00.000Z',loc),/12월 8일|December 8/,'한국 시각으로 다음 날');
  const f=await fixture(t);await f.connect();f.advance(1);
  const row=f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{checkDate:'2026-11-09'})]}}});f.event(row,'addon_updated',{resource:'ad-1:2',addonId:'ad-1',addonStatus:'active'});f.advance(4);
  f.override=()=>answer({ok:false,status:'busy',code:'cap',version:1});await f.service.tick();f.override=null;f.advance(60*40);await sendAll(f);
  const mail=f.relay.sent.find(entry=>/추가 서비스를 시작했어요$/.test(entry.subject));assert.ok(mail,'미뤄진 메일은 나간다');assert.doesNotMatch(mail.body,/11월 9일|함께 살펴볼게요/);
});

// 195 핵심 검수: 견적을 보낸 메일이 하루 한도에 걸려 미뤄진 사이 검토로 되돌렸다가 다시 견적을 보내면, 앞 줄과 새 줄이 같은 메일을 두 번 보냈다.
test('추가 서비스 메일(핵심 검수): 같은 상태로 되돌아온 요청은 새 사건으로 한 통만 보내고, 메모만 고친 저장은 앞 메일을 막지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const step=(row,status,event=true)=>{const stored=f.store.get('clientProjects',row.id),item=stored.studio.addons.requests[0],next={...item,status,amount:390000,trail:[...item.trail,{kind:status,at:f.now,by:'staff'}]};f.store.put('clientProjects',row.id,{...stored,studio:{...stored.studio,addons:{schemaVersion:1,requests:[next]}}});if(event)f.event(row,'addon_updated',{resource:'ad-1:'+next.trail.length,addonId:'ad-1',addonStatus:status});};
  const make=()=>f.project({stage:'delivered',studio:{request:paidRequest(f),addons:{schemaVersion:1,requests:[addonItem('ad-1','monthly-hooks','sent',{trail:[{kind:'sent',at:f.now,by:'customer'}]})]}}}),lines=row=>f.outbox().filter(item=>item.projectId===row.id).sort((a,b)=>a.firstEventAt.localeCompare(b.firstEventAt)).map(item=>[item.state,item.reason]);
  const back=make(),noted=make();f.advance(1);step(back,'quoted');step(noted,'quoted');f.advance(4);
  f.override=()=>answer({ok:false,status:'busy',code:'cap',version:1});await f.service.tick();f.override=null;assert.deepEqual([lines(back),lines(noted)],[[['pending','cap']],[['pending','cap']]]);
  // 하나는 검토로 되돌렸다가 다시 견적을 보냈고, 하나는 안내 메모만 고쳤다.
  f.advance(15);step(back,'reviewing',false);step(noted,'quoted',false);f.advance(1);step(back,'quoted');f.advance(90);await sendAll(f);
  assert.deepEqual(lines(back),[['skipped','acted'],['sent',null]]);assert.deepEqual(lines(noted),[['sent',null]]);
  assert.equal(f.relay.sent.filter(mail=>/추가 서비스/.test(mail.subject)).length,2,'프로젝트마다 한 통');
});

// 195 핵심 검수: 환불한 프로젝트에 「오늘은 판매 숫자를 함께 살펴보는 날이에요」가 나가지 않는다.
test('숫자 볼 날(핵심 검수): 결제를 취소한 프로젝트에는 넣지 않고, 넣은 뒤 취소해도 보내지 않는다',async t=>{
  const f=await fixture(t);await f.connect();f.advance(1);
  const day=new Date(Date.parse(f.now)+9*3600000+86400000).toISOString().slice(0,10),make=payment=>f.project({stage:'delivered',studio:{request:paidRequest(f,payment?{payment}:{}),addons:{schemaVersion:1,requests:[addonItem('ad-1','sales-tracking','active',{checkDate:day})]}}}),refund={status:'cancelled',confirmedAt:f.now,cancelledAt:f.now};
  const gone=make(refund),later=make(),kept=make(),line=row=>f.outbox().find(item=>item.projectId===row.id&&item.moment==='numbers_day');
  f.advance(60*24);assert.deepEqual([gone,later,kept].map(row=>pulseNumbersDayDue(f.store.get('clientProjects',row.id),f.now).length),[0,1,1]);
  f.service.fill();assert.deepEqual([line(gone),line(later).state,line(kept).state],[undefined,'pending','pending']);
  const stored=f.store.get('clientProjects',later.id);f.store.put('clientProjects',later.id,{...stored,studio:{...stored.studio,request:{...stored.studio.request,payment:refund}}});await sendAll(f);
  assert.deepEqual([line(later).state,line(later).reason,line(kept).state],['skipped','cancelled','sent']);assert.equal(line(gone),undefined);
  assert.equal(f.relay.sent.length,1);
});
