import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {createCompanyApp} from './server.mjs';
import {PULSE_MAIL_SECRET} from './pulse-mail.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';

// 판 2 메일 알림을 실제 회사 서버 길로: 관리자 설정 · 연결 확인 · 방향 제안 → 함 → 중계(relay.gs를 vm으로) · 담당자 주소 고치기 · 손님 보기 가림.
const RELAY='https://script.google.com/macros/s/AKfycbSERVERtest0123456789ab/exec';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const answers={name:'오미톡 오미자 스파클링',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 캔에 맛이 다섯 번 바뀐다',action:'buy',screenText:'다섯 가지 맛, 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};
const relaySource=await readFile(new URL('./pulse-mail-relay/relay.gs',import.meta.url),'utf8');
const signed=bytes=>[...bytes].map(b=>b>127?b-256:b);

function relay(getNow){
  const props=new Map(),sent=[];let answer=null;
  const ctx={BigInt,JSON,Math,Number,String,isFinite,parseInt,Date:class extends Date{static now(){return getNow();}},
    Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},base64Decode:v=>signed(Buffer.from(v,'base64')),computeDigest:(_,v)=>signed(createHash('sha256').update(v,'utf8').digest()),formatDate:d=>new Date(d.getTime()+9*3600000).toISOString().slice(0,10).replaceAll('-','')},
    PropertiesService:{getScriptProperties:()=>({getProperty:n=>props.has(n)?props.get(n):null,setProperty:(n,v)=>props.set(n,String(v)),deleteProperty:n=>props.delete(n),getProperties:()=>Object.fromEntries(props)})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(JSON.parse(JSON.stringify(m)))},
    ContentService:{MimeType:{JSON:1},createTextOutput:text=>({text,setMimeType(){return this;}})}};
  vm.createContext(ctx);vm.runInContext(relaySource,ctx);
  const respond=(status,body,headers={})=>({status,headers:{get:name=>headers[name.toLowerCase()]??null},body:{cancel:async()=>{}},text:async()=>body});
  return {props,sent,fetch:async(url,init)=>{if(init.method==='POST'){assert.equal(String(url),RELAY);answer=ctx.doPost({postData:{contents:init.body}}).text;return respond(302,'',{location:'https://script.googleusercontent.com/macros/echo?user_content_key=k'});}const body=answer;answer=null;return respond(200,body);}};
}

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-mail-server-'));let offset=0;
  const clock=()=>new Date(Date.now()+offset).toISOString(),fake=relay(()=>Date.now()+offset);
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,clock,pulseMailFetch:fake.fetch};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  /* GD2(v3): 광고 메일에 적을 회사 전화 · 주소(합성 값). */ app.store.put('settings','company',{...app.store.get('settings','company'),contactPhone:'02-0000-0000',businessAddress:'서울시 합성구 시험로 1'});
  const admin=app.store.createUser({name:'관리자',email:'founder@pulse-synthetic.test',role:'admin'}),member=app.store.createUser({name:'담당',email:'member@pulse-synthetic.test',role:'member'});
  const tokens={admin:app.store.mint('session',admin.id,{csrfToken:'staff-csrf'},120),member:app.store.mint('session',member.id,{csrfToken:'staff-csrf'},120)};
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  const parse=async response=>{let data=null;try{data=JSON.parse(await response.text());}catch{}return {status:response.status,data};};
  const call=async(path,{body,csrf=''}={})=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
  const staff=async(path,{body,raw,headers={},as='admin'}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+tokens[as],'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}));
  return {app,call,staff,fake,base,admin,advance:minutes=>{offset+=minutes*60000;}};
}

// GA2 · GA1(merge3): app.js의 settings 제출에서 요청 본문을 만드는 부분만 떼어 가짜 폼으로 돌린다.
// initial은 연락처 칸의 data-initial, formInitial은 <form>의 data-initial-company · data-initial-enabled · data-initial-hours(없으면 속성 없는 옛 폼).
function settingsPayload(appSrc,values,initial,{via='querySelector',formInitial}={}){
  const start=appSrc.indexOf("case 'settings': { const hoursKst = settingsHoursPayload(values);"),end=appSrc.indexOf("const saved = await api('/api/settings', payload);",start);
  assert.ok(start>0&&end>start,'settings 요청 본문 식');
  const hoursStart=appSrc.indexOf('function settingsHoursPayload('),hoursEnd=appSrc.indexOf('\n',hoursStart);
  assert.ok(hoursStart>0&&hoursEnd>hoursStart,'settingsHoursPayload 식');
  const input=name=>({name,dataset:{initial:initial[name]??''}});
  const form=via==='querySelector'?{querySelector:selector=>{const name=selector.match(/^\[name="([^"]+)"\]$/)?.[1];return name in initial?input(name):null;}}:{elements:Object.fromEntries(Object.keys(initial).map(name=>[name,input(name)]))};
  if(formInitial){form.dataset={};if(formInitial.company!==undefined)form.dataset.initialCompany=formInitial.company;if(formInitial.enabled!==undefined)form.dataset.initialEnabled=formInitial.enabled;if(formInitial.hours!==undefined)form.dataset.initialHours=formInitial.hours;}
  const body=appSrc.slice(start+"case 'settings': {".length,end);
  return new Function('values','form',`${appSrc.slice(hoursStart,hoursEnd)}\n${body}return payload;`)({hourKst:'9',hourKst2:'',...values},form);
}

test('메일 알림 · 회사 서버 길: 관리자만 켜고, 방향 제안 한 통이 중계로 나가고, 담당자 주소 고치기는 손님 보기에 안 보인다',async t=>{
  const f=await fixture(t);
  assert.equal((await f.staff('/api/settings/pulse-mail',{as:'member'})).status,403);
  const first=await f.staff('/api/settings/pulse-mail');assert.equal(first.status,200);assert.match(first.data.publicKeyN,/^[0-9a-f]{512}$/);assert.equal(first.data.enabled,false);
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:'https://evil.test/exec'}})).status,400);
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:RELAY}})).status,200);
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{enabled:true}})).status,409,'연결 확인 전에는 못 켬');
  f.fake.props.set('SERVER_KEY_N',f.app.store.secret(PULSE_MAIL_SECRET).n);
  assert.equal((await f.staff('/api/settings/pulse-mail/ping',{body:{}})).data.connection.state,'ok');
  const on=await f.staff('/api/settings/pulse-mail',{body:{enabled:true}});assert.equal(on.status,200);assert.equal(on.data.enabled,true);
  assert.deepEqual(f.app.store.all('audit').filter(row=>row.subject==='pulse-mail').map(row=>row.action).sort(),['pulse-mail-ping','pulse-mail-settings','pulse-mail-settings']);
  f.advance(1);

  // 의뢰 → 확인 → 방향 제안
  const draft=(await f.call('/pulse/api/request/start',{body:{}})).data.draft;
  const sent=await f.call('/pulse/api/request/submit',{body:{answers},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
  // 판 4 접수 확인: 접수 뒤 30초에 한 통, 번호만 — 손님이 적은 제품 이름 · 성함은 넣지 않는다.
  f.advance(1);await f.app.pulseMail.tick();
  assert.equal(f.fake.sent.length,1);assert.equal(f.fake.sent[0].subject,`〔SYNK PULSE〕 의뢰를 받았어요 · ${sent.data.number}`);assert.doesNotMatch(f.fake.sent[0].body,/오미톡|김합성/);
  assert.match(f.fake.sent[0].body,/https:\/\/workspace\.synk\.im\/pulse-app\/\?open=mail/);
  const id=sent.data.projectId;let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async body=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,200,JSON.stringify(result.data));row=result.data.project;return result;};
  const upload=async name=>{const result=await f.staff(`/api/client-projects/${id}/studio/media`,{raw:png,headers:{'Content-Type':'image/png','X-File-Name':name,'X-Project-Revision':String(row.revision)}});assert.equal(result.status,201,JSON.stringify(result.data));row=result.data.project;return result.data.asset?.id||row.studio.assets.at(-1).id;};
  await act({action:'request_confirm'});
  const a=await upload('a.png'),b=await upload('b.png');
  const kst=new Date(Date.now()+9*3600000);kst.setUTCDate(kst.getUTCDate()+10);
  const option=(assetId,extra={})=>({name:'아니, 잠깐',sentence:'맛을 설명하려다 말을 다섯 번 바꿔요.',flow:[{at:'0:00',text:'경기가 끝나고 친구 폰 앞'},{at:'0:03',text:'한 모금마다 말이 바뀌어요'},{at:'0:11',text:'친구가 뺏어 마셔요'}],why:'「다섯 가지 맛」이 대사로 풀려요.',assetId,recommended:true,...extra});
  await act({action:'propose_direction',lead:'요청하신 대로 두고 두 방향으로 나눴어요.',options:[option(a),option(b,{name:'톡',sentence:'캔 따는 소리 한 번에 코트 전체가 멈춰요.',recommended:false})],modelId:'M11',price:390000,dueDate:kst.toISOString().slice(0,10),revisions:2});
  f.advance(1);assert.equal((await f.app.pulseMail.tick()).added,1);assert.equal(f.fake.sent.length,1,'3분 묶기 전');
  f.advance(3);await f.app.pulseMail.tick();
  assert.equal(f.fake.sent.length,2);assert.equal(f.fake.sent[1].to,'buyer@pulse-synthetic.test');
  assert.equal(f.fake.sent[1].subject,'〔SYNK PULSE〕 오미톡 오미자 스파클링 광고, 방향을 골라 주세요');assert.match(f.fake.sent[1].body,/^김합성님, SYNK PULSE입니다\./);
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  assert.equal(row.mail.moments.direction_proposed.state,'sent');assert.equal(row.mail.connection,'on');

  // 손님 보기: 켜짐 · 가린 주소, 담당자 연락 칸 없음
  let room=(await f.call('/pulse/api/project')).data;
  assert.deepEqual(room.project.mail,{mailOn:true,mailTo:'b***@pulse-synthetic.test',moments:['request_received','request_asked','direction_proposed','draft_ready','payment_requested','images_ready','preview_ready','final_ready','staff_reply','due_changed','people_quoted','people_posted','followup_3d','followup_14d','payment_confirmed','addon_updated','receipt_nudge','numbers_day']});
  // 담당자 주소 고치기: 직원만 · 주소 꼴 · 연락처 줄 함께, 손님 보기에는 contact 없음
  assert.equal((await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,action:'request_contact',email:'not-mail'}})).status,400);
  assert.equal((await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'request_contact',email:'x@pulse-synthetic.test'},csrf:room.csrf})).status,403);
  await act({action:'request_contact',email:'new@pulse-synthetic.test'});
  assert.equal(row.studio.request.contact.email,'new@pulse-synthetic.test');assert.equal(row.studio.request.contact.basedOn,'buyer@pulse-synthetic.test');
  assert.match(row.contact,/new@pulse-synthetic\.test/);assert.equal(row.mail.override,true);
  room=(await f.call('/pulse/api/project')).data;
  assert.equal(Object.hasOwn(room.project.studio.request,'contact'),false);assert.equal(JSON.stringify(room).includes('new@pulse-synthetic.test'),false);
  assert.equal(room.project.mail.mailTo,'n***@pulse-synthetic.test');
  await act({action:'request_contact',mailOff:true});
  room=(await f.call('/pulse/api/project')).data;assert.equal(room.project.mail.mailOn,false);
  // 담당자 주소 고치기는 손님 알림 사건을 만들지 않는다
  const events=f.app.store.get('clientProjects',id).notificationEvents.filter(event=>event.audiences?.includes('customer'));
  assert.deepEqual(events.map(event=>event.type),['direction_proposed']);
});

// 운영 조각 2-B(2026-11-11 설계 S1 ③): 담당자 답이 오면 메일 한 통 — 실제 회사 서버 길(손님 문의 → 담당자 답 → 알림 사건 → 함 → 중계).
test('담당자 답 메일 · 회사 서버 길: 손님 문의에 담당자가 답하면 3분 뒤 한 통, 내부 메모 · 앱에서 읽은 답은 메일이 없다',async t=>{
  const f=await fixture(t);
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:RELAY}})).status,200);
  f.fake.props.set('SERVER_KEY_N',f.app.store.secret(PULSE_MAIL_SECRET).n);
  assert.equal((await f.staff('/api/settings/pulse-mail/ping',{body:{}})).data.connection.state,'ok');
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{enabled:true}})).status,200);
  f.advance(1);
  const draft=(await f.call('/pulse/api/request/start',{body:{}})).data.draft;
  const sent=await f.call('/pulse/api/request/submit',{body:{answers},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
  const id=sent.data.projectId;
  f.advance(1);await f.app.pulseMail.tick();const receipts=f.fake.sent.length;   // 접수 확인
  const ask=async text=>{const room=(await f.call('/pulse/api/project')).data;const result=await f.call('/pulse/api/action',{body:{action:'support',revision:room.project.revision,text},csrf:room.csrf});assert.equal(result.status,200,JSON.stringify(result.data));};
  const reply=async(text,visibility='customer')=>{const result=await f.staff(`/api/client-projects/${id}/messages`,{body:{text,visibility}});assert.equal(result.status,200,JSON.stringify(result.data));};
  await ask('로고 원본은 언제까지 보내면 돼요?');f.advance(1);
  await reply('내일까지 보내 주시면 돼요. SECRET-REPLY-BODY');await reply('담당자끼리 메모 SECRET-MEMO','internal');
  f.advance(1);await f.app.pulseMail.tick();
  const replies=()=>f.app.store.all('pulseMailOutbox').filter(item=>item.moment==='staff_reply');
  assert.equal(replies().length,1,'내부 메모는 손님 알림이 아니라 함에 들지 않는다');assert.equal(replies()[0].eventIds.length,1);
  f.advance(1);await f.app.pulseMail.tick();assert.equal(f.fake.sent.length,receipts,'답 뒤 3분 전(2분)');
  f.advance(1);await f.app.pulseMail.tick();
  const mails=f.fake.sent.slice(receipts);
  assert.equal(mails.length,1);assert.equal(mails[0].to,'buyer@pulse-synthetic.test');
  assert.equal(mails[0].subject,'〔SYNK PULSE〕 오미톡 오미자 스파클링 광고, 담당자가 답을 남겼어요');
  assert.doesNotMatch(mails[0].body,/SECRET-REPLY-BODY|SECRET-MEMO|이 메일에 답장/);assert.match(mails[0].body,/답은 앱에서 해 주세요\.$/);
  assert.equal((await f.staff('/api/client-projects/'+id+'/studio')).data.project.mail.moments.staff_reply.state,'sent');
  // 앱에서 읽은 답은 메일이 없다.
  await ask('하나만 더요. 세로 판도 되나요?');f.advance(1);await reply('네, 세로 판도 함께 드려요.');
  const room=(await f.call('/pulse/api/project')).data;
  assert.equal((await f.call('/pulse/api/notifications/read',{body:{all:true},csrf:room.csrf})).status,200);
  f.advance(1);await f.app.pulseMail.tick();f.advance(3);await f.app.pulseMail.tick();
  assert.equal(f.fake.sent.length,receipts+1,'읽은 답은 보내지 않는다');
  const last=f.app.store.all('pulseMailOutbox').filter(item=>item.moment==='staff_reply').sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1);
  assert.deepEqual([last.state,last.reason],['skipped','read']);
  // 답 뒤 손님이 앱에서 글을 남기면 메일이 없다 — 실제 서버가 쓰는 글 꼴(author · at)과 사건 때(createdAt)로 가른다(카본 끝판 A3).
  await reply('파일은 이 대화에 올려 주셔도 돼요.');f.advance(1);await ask('네, 방금 올렸어요.');
  f.advance(1);await f.app.pulseMail.tick();f.advance(3);await f.app.pulseMail.tick();
  assert.equal(f.fake.sent.length,receipts+1,'답 뒤 손님이 앱에서 글을 남겼으면 보내지 않는다');
  const acted=f.app.store.all('pulseMailOutbox').filter(item=>item.moment==='staff_reply').sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1);
  assert.deepEqual([acted.state,acted.reason],['skipped','acted']);
});

// 12-07 GC1 · GC2 · CC4: 실제 고객 수령 확인(confirm_delivery API) 뒤 3일 · 14일 후속 메일이 함에 들어가 나가고, 새 최종 파일이 붙어 수령 대기가 되면 멈춘다.
test('후속 제안 메일 · 회사 서버 길: confirm_delivery 뒤 3일 · 14일 한 통씩, 새 최종 파일이 붙으면 앞 확인으로는 보내지 않는다',async t=>{
  const f=await fixture(t);
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:RELAY}})).status,200);
  f.fake.props.set('SERVER_KEY_N',f.app.store.secret(PULSE_MAIL_SECRET).n);
  assert.equal((await f.staff('/api/settings/pulse-mail/ping',{body:{}})).data.connection.state,'ok');
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{enabled:true}})).status,200);
  f.advance(1);
  const projects=f.app.clientProjects,owner=f.admin;
  const make=title=>{
    let row=projects.save(owner,{title,customerName:'합성 고객'}).project;
    row=projects.addVersion(owner,row.id,{revision:row.revision,kind:'preview',label:'승인 시안',url:'https://example.test/approved.mp4'}).project;
    const invite=projects.invite(owner,row.id,{revision:row.revision}),customer=projects.open(invite.invite);
    projects.customerAction(customer.session,customer.csrf,{revision:customer.project.revision,action:'approve',versionId:customer.project.versions.at(-1).id});
    row=projects.project(owner,row.id);
    row=projects.addVersion(owner,row.id,{revision:row.revision,kind:'final',label:'최종본',url:'https://example.test/final.mp4',guide:'사용 안내'}).project;
    // 의뢰서 흐름 프로젝트(후속 안내 동의 · 의뢰서 주소)로 만든다.
    const stored=f.app.store.get('clientProjects',row.id);
    f.app.store.put('clientProjects',row.id,{...stored,studio:{...emptyPulseStudio(),...(stored.studio||{}),request:{schemaVersion:1,number:'P-1207-ABCD',status:'confirmed',answers:{...answers,marketingConsent:true},files:[],asks:[],notes:[],rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:new Date().toISOString()}}}});
    return {id:row.id,customer};
  };
  const customerCall=async(customer,path,body)=>{const response=await fetch(f.base+path,{method:body===undefined?'GET':'POST',headers:{Cookie:'synk_pulse_session='+customer.session,Origin:f.app.origin,...(body===undefined?{}:{'X-Pulse-CSRF':customer.csrf,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json().catch(()=>null)};};
  const confirm=async one=>{const got=await customerCall(one.customer,'/pulse/api/project');assert.equal(got.status,200,JSON.stringify(got.data));const view=got.data.project;const result=await customerCall(one.customer,'/pulse/api/action',{action:'confirm_delivery',revision:view.revision,deliveryKey:view.closeout.deliveryKey,confirmed:true});assert.equal(result.status,200,JSON.stringify(result.data));return result;};
  const kept=make('합성 후속 · 그대로'),changed=make('합성 후속 · 새 최종본');
  await confirm(kept);await confirm(changed);
  const followups=()=>f.app.store.all('pulseMailOutbox').filter(item=>item.moment.startsWith('followup'));
  f.advance(60*24*2);await f.app.pulseMail.tick();assert.equal(followups().length,0,'3일 전');
  // 수령 확인 뒤 담당자가 새 최종 파일을 붙인다 — 손님은 아직 받았다고 하지 않았다.
  let row=projects.project(owner,changed.id);
  projects.addVersion(owner,row.id,{revision:row.revision,kind:'final',label:'추가 최종본',url:'https://example.test/extra.mp4',guide:'추가 안내'});
  f.advance(60*24+5);await f.app.pulseMail.tick();await f.app.pulseMail.tick();
  assert.deepEqual(followups().map(item=>[item.projectId,item.moment,item.state]),[[kept.id,'followup_3d','sent']],'새 최종 파일이 붙은 프로젝트는 멈춘다');
  const three=f.fake.sent.at(-1);assert.equal(three.to,'buyer@pulse-synthetic.test');assert.match(three.subject,/^\(광고\) 〔SYNK PULSE〕 .*광고는 잘 올리셨나요/);
  f.advance(60*24*11);await f.app.pulseMail.tick();await f.app.pulseMail.tick();
  const fourteen=followups().filter(item=>item.moment==='followup_14d');
  assert.deepEqual(fourteen.map(item=>[item.projectId,item.state]),[[kept.id,'sent']]);
  const ad=f.fake.sent.at(-1);assert.ok(ad.subject.startsWith('(광고) 〔SYNK PULSE〕 '),ad.subject);
  assert.ok(!followups().some(item=>item.projectId===changed.id),'앞 수령 확인으로는 어떤 후속 메일도 넣지 않는다');
});
// 12-07 Track 1 v4 GD1: 광고 메일의 보낸 곳 전화 · 주소를 관리자가 회사 설정 API로 넣고, 그 값으로 후속 메일이 나간다.
test('회사 설정 API: contactPhone · businessAddress를 저장(꼴 · 길이 검사, 안 넘기면 그대로)하고 그 값으로 후속 메일이 나간다',async t=>{
  const f=await fixture(t);
  const {contactPhone,businessAddress,...rest}=f.app.store.get('settings','company');f.app.store.put('settings','company',rest);
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02-1111-2222'},as:'member'})).status,403);
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:1234}})).status,400);
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'0'.repeat(41)}})).status,400);
  assert.equal((await f.staff('/api/settings',{body:{businessAddress:'가'.repeat(201)}})).status,400);
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 설정로 2'}})).status,200);
  assert.equal((await f.staff('/api/settings',{body:{enabled:false}})).status,200);
  assert.deepEqual([f.app.store.get('settings','company').contactPhone,f.app.store.get('settings','company').businessAddress],['02-1111-2222','서울시 합성구 설정로 2'],'넘기지 않으면 그대로');
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:RELAY}})).status,200);
  f.fake.props.set('SERVER_KEY_N',f.app.store.secret(PULSE_MAIL_SECRET).n);
  assert.equal((await f.staff('/api/settings/pulse-mail/ping',{body:{}})).data.connection.state,'ok');
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{enabled:true}})).status,200);
  f.advance(1);
  const projects=f.app.clientProjects,owner=f.admin;
  let row=projects.save(owner,{title:'합성 설정 후속',customerName:'합성 고객'}).project;
  row=projects.addVersion(owner,row.id,{revision:row.revision,kind:'preview',label:'승인 시안',url:'https://example.test/approved.mp4'}).project;
  const invite=projects.invite(owner,row.id,{revision:row.revision}),customer=projects.open(invite.invite);
  projects.customerAction(customer.session,customer.csrf,{revision:customer.project.revision,action:'approve',versionId:customer.project.versions.at(-1).id});
  row=projects.project(owner,row.id);
  row=projects.addVersion(owner,row.id,{revision:row.revision,kind:'final',label:'최종본',url:'https://example.test/final.mp4',guide:'사용 안내'}).project;
  const stored=f.app.store.get('clientProjects',row.id);
  f.app.store.put('clientProjects',row.id,{...stored,studio:{...emptyPulseStudio(),...(stored.studio||{}),request:{schemaVersion:1,number:'P-1207-SETS',status:'confirmed',answers:{...answers,marketingConsent:true},files:[],asks:[],notes:[],rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:new Date().toISOString()}}}});
  const customerCall=async body=>{const response=await fetch(f.base+'/pulse/api/'+(body?'action':'project'),{method:body?'POST':'GET',headers:{Cookie:'synk_pulse_session='+customer.session,Origin:f.app.origin,...(body?{'X-Pulse-CSRF':customer.csrf,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()};};
  const view=(await customerCall()).data.project;
  assert.equal((await customerCall({action:'confirm_delivery',revision:view.revision,deliveryKey:view.closeout.deliveryKey,confirmed:true})).status,200);
  f.advance(60*24*3+5);await f.app.pulseMail.tick();await f.app.pulseMail.tick();
  const item=f.app.store.all('pulseMailOutbox').find(entry=>entry.moment==='followup_3d');assert.equal(item?.state,'sent');
  const mail=f.fake.sent.at(-1);assert.match(mail.subject,/^\(광고\) 〔SYNK PULSE〕 /);assert.match(mail.body,/전화: 02-1111-2222\n주소: 서울시 합성구 설정로 2/);
});

// GA19(v4-r2): 메일 설정 응답이 광고 메일 법정 표시(보낸 곳 전화 · 주소)가 갖춰졌는지 알리고, 회사 설정 화면이 두 칸을 저장한다.
test('v4-r2 GA19: 메일 설정의 sender.ready는 회사 설정에 전화 · 주소를 넣으면 선다 · 설정 화면이 두 칸을 함께 보낸다',async t=>{
  const f=await fixture(t);
  const {contactPhone,businessAddress,...rest}=f.app.store.get('settings','company');f.app.store.put('settings','company',rest);
  const before=await f.staff('/api/settings/pulse-mail');assert.equal(before.status,200);assert.deepEqual(before.data.sender,{phone:'',address:'',ready:false});
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 설정로 2'}})).status,200);
  assert.deepEqual((await f.staff('/api/settings/pulse-mail')).data.sender,{phone:'02-1111-2222',address:'서울시 합성구 설정로 2',ready:true});
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  assert.ok(appSrc.includes(`<input name="contactPhone" value="$`+`{escape(schedule.contactPhone || '')}" maxlength="40"`));
  assert.ok(appSrc.includes(`<input name="businessAddress" value="$`+`{escape(schedule.businessAddress || '')}" maxlength="200"`));
  assert.ok(appSrc.includes(`maxlength="40" data-initial="$`+`{escape(schedule.contactPhone || '')}"`));
  assert.ok(appSrc.includes(`maxlength="200" data-initial="$`+`{escape(schedule.businessAddress || '')}"`));
  // GA2: 두 칸은 처음 값과 다를 때만 보낸다 — 고친 값은 그대로 저장된다.
  const payload=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',contactPhone:' 02-3333-4444 ',businessAddress:'서울시 합성구 설정로 2'},{contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 설정로 2'});
  assert.deepEqual(payload,{companyName:'SYNK',hourKst:9,hoursKst:[9],enabled:true,contactPhone:'02-3333-4444'});
});

// GA22(v4-r3) · GA3(merge2) · GA4(merge3): 회사 설정 화면은 전화번호 · 주소가 비어 있으면 새 발송을 만들지 않고, 발송 시점에 비어 있으면 대기 중이던 메일은 건너뛴다고 실제 동작대로 안내한다.
test('v4-r3 GA22 · GA3 · merge3 GA4: 설정 화면이 전화 · 주소가 빈 동안의 발송 기준과 건너뜀을 안내한다',async()=>{
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  const start=appSrc.indexOf('${schedule.contactPhone && schedule.businessAddress && '),end=appSrc.indexOf('}',appSrc.indexOf('이미 대기 중이던 메일은 발송 시점에 비어 있으면 건너뛰어요.',start));
  assert.ok(start>0&&end>start,'안내 식');assert.ok(start>appSrc.indexOf('<input name="businessAddress"'),'주소 칸 아래');
  const notice=new Function('schedule',`return ${appSrc.slice(start+2,end)};`);
  for(const schedule of [{},{contactPhone:'02-1111-2222'},{businessAddress:'서울시 합성구 설정로 2'}])assert.equal(notice(schedule),'<small class="warn">전화번호와 주소를 모두 저장해야 후속 안내(광고) 메일이 나가요. 비어 있는 동안은 새 발송을 만들지 않고, 이미 대기 중이던 메일은 발송 시점에 비어 있으면 건너뛰어요.</small>',JSON.stringify(schedule));
  // merge3-r2 GA3: 서버와 같은 전화 규칙 — DB에 남은 잘못된 번호는 「준비 안 됨」으로 보인다.
  for(const contactPhone of ['준비 중','010+1234+5678','02--1234-5678','() 02-1234-5678','123456'])assert.match(notice({contactPhone,businessAddress:'서울시 합성구 설정로 2'}),/^<small class="warn">전화번호와 주소를 모두 저장해야/,contactPhone);
  for(const contactPhone of ['02-1111-2222','02.1234.5678','(02) 123-4567','+82 (02) 1234-5678','01012345678'])assert.equal(notice({contactPhone,businessAddress:'서울시 합성구 설정로 2'}),'<small>후속 안내(광고) 메일 발송에 필요한 보낸 곳 정보가 준비됐어요. 발송 시점에 비어 있으면 대기 중이던 메일은 건너뛰고 다시 보내지 않아요.</small>',contactPhone);
});

// GA1: 보낸 곳 전화 · 사업장 주소는 관리자 전용 — 비관리자 /api/state의 schedule에는 두 칸이 없다.
test('GA1: /api/state의 schedule은 관리자에게만 contactPhone · businessAddress를 싣는다',async t=>{
  const f=await fixture(t);
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 설정로 2'}})).status,200);
  const admin=await f.staff('/api/state');assert.equal(admin.status,200);
  assert.equal(admin.data.schedule.contactPhone,'02-1111-2222');assert.equal(admin.data.schedule.businessAddress,'서울시 합성구 설정로 2');
  const member=await f.staff('/api/state',{as:'member'});assert.equal(member.status,200);
  assert.equal(Object.hasOwn(member.data.schedule,'contactPhone'),false);assert.equal(Object.hasOwn(member.data.schedule,'businessAddress'),false);
  assert.equal(member.data.schedule.hourKst,admin.data.schedule.hourKst,'수집 시각 등 나머지는 그대로');
  assert.doesNotMatch(JSON.stringify(member.data),/02-1111-2222|설정로 2/);
});

// GA2: 두 탭 동시 편집 — 안 건드린 연락처 칸은 보내지 않아 다른 탭이 저장한 값을 지우지 않는다.
test('GA2: 설정 제출은 data-initial과 같은 연락처 칸을 빼고, 고치거나 일부러 비운 칸만 보낸다',async t=>{
  const f=await fixture(t);
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  const {contactPhone,businessAddress,...rest}=f.app.store.get('settings','company');f.app.store.put('settings','company',rest);
  // 두 탭 모두 빈 연락처로 열림. 첫 탭이 두 칸을 저장한다.
  const first=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 설정로 2'},{contactPhone:'',businessAddress:''});
  assert.deepEqual([first.contactPhone,first.businessAddress],['02-1111-2222','서울시 합성구 설정로 2']);
  assert.equal((await f.staff('/api/settings',{body:first})).status,200);
  // 둘째 탭은 수집 시각만 바꾼다 — 연락처 칸(빈 값)은 처음 값과 같아 본문에서 빠진다.
  const second=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',contactPhone:'',businessAddress:''},{contactPhone:'',businessAddress:''},{via:'elements'});
  assert.equal(Object.hasOwn(second,'contactPhone'),false);assert.equal(Object.hasOwn(second,'businessAddress'),false);
  assert.equal((await f.staff('/api/settings',{body:second})).status,200);
  assert.deepEqual([f.app.store.get('settings','company').contactPhone,f.app.store.get('settings','company').businessAddress],['02-1111-2222','서울시 합성구 설정로 2'],'다른 탭이 저장한 연락처가 남는다');
  // 일부러 비우면 보낸다(빈 글 → 서버가 지운다).
  const cleared=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',contactPhone:'  ',businessAddress:'서울시 합성구 설정로 2'},{contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 설정로 2'});
  assert.equal(cleared.contactPhone,'');assert.equal(Object.hasOwn(cleared,'businessAddress'),false);
  assert.equal((await f.staff('/api/settings',{body:cleared})).status,200);
  assert.deepEqual([f.app.store.get('settings','company').contactPhone,f.app.store.get('settings','company').businessAddress],['','서울시 합성구 설정로 2']);
});

// merge3 GA1: 두 탭 동시 편집 — 둘째 탭이 전화번호만 저장해도 첫 탭이 바꾼 수집 시각 · 회사 이름 · 자동 수집을 옛 값으로 되돌리지 않는다.
test('merge3 GA1: 설정 제출은 회사 이름 · 자동 수집 · 수집 시각도 처음 값과 다를 때만 보낸다',async t=>{
  const f=await fixture(t);
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  assert.ok(appSrc.includes(`<form class="form-stack" data-form="settings" data-initial-company="$`+`{escape(state.data.companyName || 'SYNK')}" data-initial-enabled="$`+`{schedule.enabled ? '1' : '0'}" data-initial-hours="$`+`{escape(settingsHours(schedule).filter(h => h !== null).join(','))}">`),'폼에 처음 값');
  const {contactPhone,businessAddress,...rest}=f.app.store.get('settings','company');
  f.app.store.put('settings','company',{...rest,companyName:'SYNK',enabled:true,hourKst:9,hoursKst:[9]});
  const formInitial={company:'SYNK',enabled:'1',hours:'9'},contacts={contactPhone:'',businessAddress:''};
  // 첫 탭: 수집 시각만 11:00으로.
  const first=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',hourKst:'11',contactPhone:'',businessAddress:''},contacts,{formInitial});
  assert.deepEqual(first,{hourKst:11,hoursKst:[11]});
  const saved=await f.staff('/api/settings',{body:first});assert.equal(saved.status,200);assert.deepEqual(saved.data.hoursKst,[11]);
  // 둘째 탭(09:00으로 열림): 전화번호만 넣는다 — 이름 · 자동 수집 · 시각은 본문에 없다.
  const second=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',hourKst:'9',contactPhone:'02-1111-2222',businessAddress:''},contacts,{formInitial,via:'elements'});
  assert.deepEqual(second,{contactPhone:'02-1111-2222'});
  const again=await f.staff('/api/settings',{body:second});assert.equal(again.status,200);assert.deepEqual(again.data.hoursKst,[11],'응답도 11:00');
  const company=f.app.store.get('settings','company');
  assert.deepEqual([company.hourKst,company.hoursKst,company.enabled,company.companyName,company.contactPhone],[11,[11],true,'SYNK','02-1111-2222'],'09:00으로 되돌아가지 않는다');
  // 두 시각([9, 21])도 시각 칸을 안 보내면 그대로 남는다.
  f.app.store.put('settings','company',{...f.app.store.get('settings','company'),hourKst:9,hoursKst:[9,21]});
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02-3333-4444'}})).status,200);
  assert.deepEqual(f.app.store.get('settings','company').hoursKst,[9,21]);
  // 실제로 바꾼 칸은 보낸다: 이름 · 자동 수집 끄기 · 둘째 시각.
  const changed=settingsPayload(appSrc,{companyName:'합성 회사',hourKst:'9',hourKst2:'21'},contacts,{formInitial});
  assert.deepEqual(changed,{companyName:'합성 회사',enabled:false,hourKst:9,hoursKst:[9,21]});
});

// merge3 GA2: 여러 줄 주소는 한 줄로 정리해 저장하고, 옛 레코드의 줄바꿈 때문에 안 건드린 주소를 고친 것으로 보지 않는다.
test('merge3 GA2: 주소 줄바꿈은 공백 하나로 저장되고, 줄바꿈이 남은 옛 주소도 수집 시각만 바꿀 때 본문에서 빠진다',async t=>{
  const f=await fixture(t);
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  assert.equal((await f.staff('/api/settings',{body:{businessAddress:'서울시 종로구 시험로 1\n2층'}})).status,200);
  assert.equal(f.app.store.get('settings','company').businessAddress,'서울시 종로구 시험로 1 2층');
  assert.equal((await f.staff('/api/settings',{body:{businessAddress:'  서울시\r\n종로구\t\t시험로   1  '}})).status,200);
  assert.equal(f.app.store.get('settings','company').businessAddress,'서울시 종로구 시험로 1');
  // 옛 레코드: DB에 줄바꿈이 그대로 남아 있다. 한 줄 <input>은 줄바꿈을 지운 값을 보여 주고 data-initial에는 줄바꿈이 남는다.
  const legacy='서울시 종로구 시험로 1\n2층';
  f.app.store.put('settings','company',{...f.app.store.get('settings','company'),businessAddress:legacy,contactPhone:'02-1111-2222',hourKst:9,hoursKst:[9],enabled:true,companyName:'SYNK'});
  const payload=settingsPayload(appSrc,{companyName:'SYNK',enabled:'on',hourKst:'10',contactPhone:'02-1111-2222',businessAddress:legacy.replace(/[\r\n]+/g,'')},{contactPhone:'02-1111-2222',businessAddress:legacy},{formInitial:{company:'SYNK',enabled:'1',hours:'9'}});
  assert.deepEqual(payload,{hourKst:10,hoursKst:[10]},'주소 · 전화는 본문에 없다');
  assert.equal((await f.staff('/api/settings',{body:payload})).status,200);
  const company=f.app.store.get('settings','company');
  assert.deepEqual([company.businessAddress,company.hoursKst],[legacy,[10]],'주소는 덮어쓰지 않는다');
});

// merge3 GA3: 연락처 전화는 숫자 · + · - · 공백 · 괄호만, 숫자 7자리 이상 — 빈 글은 지우기로 받는다.
test('merge3 GA3: /api/settings는 전화번호 형식이 아닌 contactPhone을 400으로 거절한다',async t=>{
  const f=await fixture(t);
  for(const contactPhone of ['준비 중','1234','abc-1234-5678','02-123-456a']){
    const result=await f.staff('/api/settings',{body:{contactPhone}});
    assert.equal(result.status,400,contactPhone);
    assert.equal(f.app.store.get('settings','company').contactPhone,'02-0000-0000','거절하면 그대로');
  }
  for(const [contactPhone,stored] of [['1588-0000','1588-0000'],['02-1234-5678','02-1234-5678'],['+82-2-1234-5678','+82-2-1234-5678'],[' (02) 123-4567 ','(02) 123-4567'],['','']]){
    const result=await f.staff('/api/settings',{body:{contactPhone}});
    assert.equal(result.status,200,contactPhone);
    assert.equal(f.app.store.get('settings','company').contactPhone,stored,contactPhone);
  }
  assert.deepEqual((await f.staff('/api/settings/pulse-mail')).data.sender.ready,false,'비우면 발송 준비가 풀린다');
});

// merge3-r2 GA1: 점 구분자 전화번호(02.1234.5678)도 저장되고 발송 준비가 선다.
test('merge3-r2 GA1: /api/settings는 점 구분 전화번호를 받아 sender.ready가 선다',async t=>{
  const f=await fixture(t);
  const {contactPhone,businessAddress,...rest}=f.app.store.get('settings','company');f.app.store.put('settings','company',rest);
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02.1234.5678',businessAddress:'서울시 합성구 설정로 2'}})).status,200);
  assert.equal(f.app.store.get('settings','company').contactPhone,'02.1234.5678');
  assert.deepEqual((await f.staff('/api/settings/pulse-mail')).data.sender,{phone:'02.1234.5678',address:'서울시 합성구 설정로 2',ready:true});
  for(const contactPhone of ['02-1234-5678','(02) 123-4567','1588-0000','+82-2-1234-5678','+82 (02) 1234-5678','01012345678'])assert.equal((await f.staff('/api/settings',{body:{contactPhone}})).status,200,contactPhone);
});

// merge3-r2 GA2: 회사 이름도 줄바꿈을 한 줄로 정리해 저장하고, 줄바꿈이 남은 옛 이름 때문에 안 건드린 이름을 고친 것으로 보지 않는다.
test('merge3-r2 GA2: 두 줄 회사 이름이 남아 있어도 둘째 탭은 이름을 보내지 않고, 새로 저장하면 한 줄로 정리된다',async t=>{
  const f=await fixture(t);
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  const legacy='싱크\n스튜디오';
  f.app.store.put('settings','company',{...f.app.store.get('settings','company'),companyName:legacy,enabled:true,hourKst:9,hoursKst:[9]});
  // 두 탭 모두 같은 옛 이름으로 열림: <input>은 줄바꿈을 지운 값, data-initial-company에는 줄바꿈이 남는다.
  const formInitial={company:legacy,enabled:'1',hours:'9'},contacts={contactPhone:'02-0000-0000',businessAddress:'서울시 합성구 시험로 1'};
  const first=settingsPayload(appSrc,{companyName:'새 회사',enabled:'on',contactPhone:'02-0000-0000',businessAddress:'서울시 합성구 시험로 1'},contacts,{formInitial});
  assert.deepEqual(first,{companyName:'새 회사'});
  assert.equal((await f.staff('/api/settings',{body:first})).status,200);
  assert.equal(f.app.store.get('settings','company').companyName,'새 회사');
  const second=settingsPayload(appSrc,{companyName:legacy.replace(/[\r\n]+/g,''),enabled:'on',contactPhone:'02-1111-2222',businessAddress:'서울시 합성구 시험로 1'},contacts,{formInitial,via:'elements'});
  assert.deepEqual(second,{contactPhone:'02-1111-2222'},'회사 이름은 본문에 없다');
  assert.equal((await f.staff('/api/settings',{body:second})).status,200);
  assert.deepEqual([f.app.store.get('settings','company').companyName,f.app.store.get('settings','company').contactPhone],['새 회사','02-1111-2222'],'첫 탭이 바꾼 이름이 남는다');
  // API로 두 줄 이름을 넣으면 한 줄로 정리된다.
  assert.equal((await f.staff('/api/settings',{body:{companyName:'싱크\n스튜디오'}})).status,200);
  assert.equal(f.app.store.get('settings','company').companyName,'싱크 스튜디오');
  assert.equal((await f.staff('/api/settings',{body:{companyName:'  싱크\r\n\t스튜디오  '}})).status,200);
  assert.equal(f.app.store.get('settings','company').companyName,'싱크 스튜디오');
});

// merge3-r2 GA3: 중간 + · 연속 구분자 · 빈 괄호는 거절하고, DB에 이미 남은 잘못된 번호로는 발송 준비가 서지 않고 광고 메일도 나가지 않는다.
test('merge3-r2 GA3: 잘못된 전화번호는 400, DB에 남은 잘못된 번호는 sender.ready false · 후속 광고 메일 없음',async t=>{
  const f=await fixture(t);
  for(const contactPhone of ['010+1234+5678','02--1234-5678','() 02-1234-5678','++82-2-1234-5678','02..1234.5678','-02-1234-5678','02-1234-5678-','(02 1234-5678','(02)(03) 1234','준비 중','123456']){
    const result=await f.staff('/api/settings',{body:{contactPhone}});
    assert.equal(result.status,400,contactPhone);
    assert.equal(f.app.store.get('settings','company').contactPhone,'02-0000-0000','거절하면 그대로');
  }
  // DB에 직접 잘못된 번호가 남은 옛 레코드.
  for(const bad of ['준비 중','010+1234+5678']){
    f.app.store.put('settings','company',{...f.app.store.get('settings','company'),contactPhone:bad,businessAddress:'서울시 합성구 시험로 1'});
    assert.deepEqual((await f.staff('/api/settings/pulse-mail')).data.sender,{phone:'',address:'서울시 합성구 시험로 1',ready:false},bad);
    assert.equal(f.app.store.get('settings','company').contactPhone,bad,'저장값 자체는 건드리지 않는다');
  }
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:RELAY}})).status,200);
  f.fake.props.set('SERVER_KEY_N',f.app.store.secret(PULSE_MAIL_SECRET).n);
  assert.equal((await f.staff('/api/settings/pulse-mail/ping',{body:{}})).data.connection.state,'ok');
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{enabled:true}})).status,200);
  f.advance(1);
  const projects=f.app.clientProjects,owner=f.admin;
  let row=projects.save(owner,{title:'합성 잘못된 전화 후속',customerName:'합성 고객'}).project;
  row=projects.addVersion(owner,row.id,{revision:row.revision,kind:'preview',label:'승인 시안',url:'https://example.test/approved.mp4'}).project;
  const invite=projects.invite(owner,row.id,{revision:row.revision}),customer=projects.open(invite.invite);
  projects.customerAction(customer.session,customer.csrf,{revision:customer.project.revision,action:'approve',versionId:customer.project.versions.at(-1).id});
  row=projects.project(owner,row.id);
  row=projects.addVersion(owner,row.id,{revision:row.revision,kind:'final',label:'최종본',url:'https://example.test/final.mp4',guide:'사용 안내'}).project;
  const stored=f.app.store.get('clientProjects',row.id);
  f.app.store.put('clientProjects',row.id,{...stored,studio:{...emptyPulseStudio(),...(stored.studio||{}),request:{schemaVersion:1,number:'P-1207-BADP',status:'confirmed',answers:{...answers,marketingConsent:true},files:[],asks:[],notes:[],rounds:[],payment:{status:'confirmed',channel:'direct',confirmedAt:new Date().toISOString()}}}});
  const customerCall=async body=>{const response=await fetch(f.base+'/pulse/api/'+(body?'action':'project'),{method:body?'POST':'GET',headers:{Cookie:'synk_pulse_session='+customer.session,Origin:f.app.origin,...(body?{'X-Pulse-CSRF':customer.csrf,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()};};
  const view=(await customerCall()).data.project;
  assert.equal((await customerCall({action:'confirm_delivery',revision:view.revision,deliveryKey:view.closeout.deliveryKey,confirmed:true})).status,200);
  f.advance(60*24*3+5);await f.app.pulseMail.tick();await f.app.pulseMail.tick();
  assert.ok(!f.app.store.all('pulseMailOutbox').some(entry=>entry.moment.startsWith('followup')&&entry.state==='sent'),'후속 광고 메일은 나가지 않는다');
  assert.ok(!f.fake.sent.some(mail=>/^\(광고\)/.test(mail.subject)),'중계로 광고 메일이 나가지 않는다');
  assert.ok(!f.fake.sent.some(mail=>/010\+1234\+5678|준비 중/.test(mail.body)),'잘못된 번호가 메일에 실리지 않는다');
  // 올바른 번호로 고치면 다시 준비된다.
  assert.equal((await f.staff('/api/settings',{body:{contactPhone:'02.1234.5678'}})).status,200);
  assert.equal((await f.staff('/api/settings/pulse-mail')).data.sender.ready,true);
});

// 195 검수 GC7: 결제 확인과 추가 서비스 메일을 실제 회사 서버 길로 — 담당자 · 손님 동작이 저장한 알림 사건(추가 서비스는 addonStatus까지) → 함 → 중계.
// 사건을 손으로 넣지 않으므로 저장에서 사건이 빠지거나 상태가 잘못 실리면 여기서 깨진다.
test('결제 확인 · 추가 서비스 메일 · 회사 서버 길: 실제 저장이 만든 사건으로 견적 · 시작 · 마침마다 한 통',async t=>{
  const f=await fixture(t);
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{relayUrl:RELAY}})).status,200);
  f.fake.props.set('SERVER_KEY_N',f.app.store.secret(PULSE_MAIL_SECRET).n);
  assert.equal((await f.staff('/api/settings/pulse-mail/ping',{body:{}})).data.connection.state,'ok');
  assert.equal((await f.staff('/api/settings/pulse-mail',{body:{enabled:true}})).status,200);
  f.advance(1);
  const draft=(await f.call('/pulse/api/request/start',{body:{}})).data.draft;
  const submitted=await f.call('/pulse/api/request/submit',{body:{answers},csrf:draft.csrf});assert.equal(submitted.status,201,JSON.stringify(submitted.data));
  const id=submitted.data.projectId;let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async body=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,200,JSON.stringify(result.data));row=result.data.project;return result;};
  const flush=async()=>{f.advance(1);await f.app.pulseMail.tick();f.advance(4);await f.app.pulseMail.tick();};
  await flush();const before=f.fake.sent.length;
  const mails=()=>f.fake.sent.slice(before).map(mail=>({subject:mail.subject,body:mail.body}));
  await act({action:'request_confirm'});
  await act({action:'payment_request',guide:'합성 은행 000-0000-0000',amount:390000});await flush();
  await act({action:'payment_confirm',ref:'합성 입금'});await flush();
  const paid=mails().filter(mail=>mail.subject==='〔SYNK PULSE〕 오미톡 오미자 스파클링 광고, 결제를 확인했어요');
  assert.equal(paid.length,1,'결제 확인 메일 한 통');assert.match(paid[0].body,/결제가 확인되어 바로 이어서 제작을 진행할게요\./);assert.match(paid[0].body,/다음 할 일: 따로 하실 일은 없어요\./);
  // 손님이 추가 서비스를 요청하고, 담당자가 견적 · 시작 · 마침으로 바꾼다.
  let room=(await f.call('/pulse/api/project')).data;
  const asked=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,action:'addon_request',addonId:'detail-boost',note:'',storeUrl:''},csrf:room.csrf});assert.equal(asked.status,200,JSON.stringify(asked.data));
  row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const requestId=row.studio.addons.requests[0].id;
  for(const [status,extra] of [['quoted',{amount:150000}],['active',{}],['done',{}]]){await act({action:'addon_update',requestId,status,staffNote:'',...extra});await flush();}
  const events=f.app.store.get('clientProjects',id).notificationEvents.filter(event=>event.type==='addon_updated');
  assert.deepEqual(events.map(event=>event.addonStatus),['quoted','active','done'],'상태가 바뀐 저장마다 그 상태를 실은 사건');
  const addon=mails().filter(mail=>/추가 서비스/.test(mail.subject)).map(mail=>mail.subject.replace('〔SYNK PULSE〕 오미톡 오미자 스파클링 광고, ',''));
  assert.deepEqual(addon,['추가 서비스 안내를 확인해 주세요','추가 서비스를 시작했어요','추가 서비스를 마쳤어요']);
  assert.match(mails().find(mail=>/안내를 확인해 주세요$/.test(mail.subject)).body,/요청하신 추가 서비스의 견적\(15만 원\)과 진행 안내를 보내 드렸어요\./);
  // 손님 요청(sent) 자체는 손님 메일이 아니다.
  assert.equal(f.app.store.all('pulseMailOutbox').filter(item=>item.moment==='addon_updated').length,3);
});
