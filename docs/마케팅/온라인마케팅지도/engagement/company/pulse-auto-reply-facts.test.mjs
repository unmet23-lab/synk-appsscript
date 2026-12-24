// PULSE 운영 조각 5(2026-11-12, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/소통_정원_현황_운영판_설계_20261111.md S3 「24시간 — 자동 안내」 · 8절 P1 「자동 안내를 풀기만 함」):
// 자동 안내의 사실 묶음이 의뢰 흐름을 안다 — 프로젝트 단계(「접수」 · 「협의」) 대신 고객 방과 같은 규칙으로 만든 지금 차례, 결제 상태(요청 취소와 확인한 결제의 취소를 가름),
// 받으실 날(고객 방 의뢰서 칸과 같은 글), 남은 수정, 올린 작업 소식. 재료는 손님 보기뿐 — 결제 이력 · 취소 까닭 · 주문 번호 · 실수령 · 소식 초안 · 거둔 소식은 들지 않는다.
// 서버는 화면 파일을 가져오지 않으므로(정적 묶음 정책) 서버 쪽 규칙(pulse-room-facts.mjs)이 고객 방 함수 · 실제로 그린 글과 상태마다 같은지 여기서 견준다.
// 시각은 한국 시간. 키가 없어 운영에서는 꺼진 채 올라간다(켜는 것은 키를 붙여 넣은 뒤).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {pulseAutoReplyFacts,PULSE_AUTO_REPLY_SYSTEM,PULSE_AUTO_REPLY_FALLBACK,PULSE_AUTO_REPLY_KIND,hideNumbers} from './pulse-auto-reply.mjs';
import {customerRoomFacts,roomPayHow,ROOM_PACKAGES} from './pulse-room-facts.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {previewApprovalState} from './public/pulse-app/production-context.mjs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {roomModel,roomState,ROOM_STAGES}=await import('./public/pulse-app/room-view.mjs');
const {roomView,roomRail}=await import('./public/pulse-app/film-views.mjs');
const {emptyAnswers,PACKAGES,pkgOf}=await import('./public/pulse-app/request-data.mjs');

const KEY='sk-ant-api03-'+'f'.repeat(40);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
// 결제 안내(12-03 결제 카드): 결제 요청에는 손님 방 결제 안내에 보일 글(payment.guide)이 함께 간다. 계좌는 시험용 가짜 글이다.
const GUIDE='받는 계좌: 합성은행(시험용)\n입금하실 때 메모에 접수 번호를 적어 주세요.';
const ANSWERS={name:'오미톡 오미자 스파클링',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 캔에 맛이 다섯 번 바뀐다',action:'buy',screenText:'다섯 가지 맛, 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};
const factsOf=call=>{const block=call.body.messages[0].content[0].text;assert.match(block,/^프로젝트 사실\(JSON\):\n/);return JSON.parse(block.slice(block.indexOf('\n')+1));};
const kst=iso=>new Date(Date.parse(iso)+9*3600000).toISOString().slice(0,16).replace('T',' ');

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-auto-reply-facts-'));let offset=0;const calls=[];
  const clock=()=>new Date(Date.now()+offset).toISOString();
  let hold=null;const fakeFetch=async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});if(hold){const run=hold;hold=null;await run();}return {ok:true,status:200,text:async()=>JSON.stringify({model:'claude-opus-5-6',stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify({decision:'answer',reply:'지금 화면에 보이는 대로 진행하고 있어요.',handoffReason:'none'})}],usage:{input_tokens:2000,output_tokens:300}})};};
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,clock,pulseAutoReplyFetch:fakeFetch};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const admin=app.store.createUser({name:'관리자',email:'founder@pulse-synthetic.test',role:'admin'});
  const token=app.store.mint('session',admin.id,{csrfToken:'staff-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  const parse=async response=>{let data=null;try{data=JSON.parse(await response.text());}catch{}return {status:response.status,data};};
  const call=async(path,{body,csrf=''}={})=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
  const staff=async(path,{body,raw,headers={}}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}));
  const draft=(await call('/pulse/api/request/start',{body:{}})).data.draft;
  const sent=await call('/pulse/api/request/submit',{body:{answers:ANSWERS},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
  const id=sent.data.projectId;let row=null;
  const act=async(body,expected=200)=>{row=(await staff('/api/client-projects/'+id+'/studio')).data.project;const result=await staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,expected,JSON.stringify(result.data));if(expected===200)row=result.data.project;return result;};
  const room=async()=>(await call('/pulse/api/project')).data;
  const customerAct=async body=>{const state=await room();const result=await call('/pulse/api/studio',{body:{revision:state.project.revision,...body},csrf:state.csrf});assert.equal(result.status,200,JSON.stringify(result.data));return result.data;};
  const upload=async(name,purpose='')=>{row=(await staff('/api/client-projects/'+id+'/studio')).data.project;const result=await staff(`/api/client-projects/${id}/studio/media`,{raw:png,headers:{'Content-Type':'image/png','X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision),...(purpose?{'X-Studio-Purpose':purpose}:{})}});assert.equal(result.status,201,JSON.stringify(result.data));row=result.data.project;return result.data.asset.id;};
  // 손님이 묻고, 자동 안내가 한 번 돈다. 그때 모델에 간 사실과 그 순간 손님 화면(고객 방)이 보인 차례를 함께 돌려준다.
  const ask=async text=>{
    offset+=60000;const state=await room();
    const asked=await call('/pulse/api/action',{body:{action:'support',text},csrf:state.csrf});assert.equal(asked.status,200,JSON.stringify(asked.data));
    offset+=1000;const before=calls.length;assert.deepEqual(await app.pulseAutoReply.tick(),{handled:1});assert.equal(calls.length,before+1,'문의 하나에 호출 하나');
    const screen=(await room()).project;
    return {facts:factsOf(calls.at(-1)),raw:calls.at(-1).body.messages[0].content[0].text,question:calls.at(-1).body.messages[0].content[1]?.text||'',screen,model:roomModel(screen),shown:screenOf(screen),html:unescape(roomView(roomModel(screen),{bar:false}))};
  };
  const enable=async()=>{const saved=await staff('/api/settings/pulse-auto-reply',{body:{apiKey:KEY,enabled:true}});assert.equal(saved.status,200,JSON.stringify(saved.data));assert.equal(saved.data.enabled,true);};
  return {app,staff,act,room,customerAct,upload,ask,enable,clock,advance:ms=>{offset+=ms;},hold:fn=>{hold=fn;},get row(){return row;}};
}
const scene=(extra={})=>({action:'save_scene',title:'컷 1',description:'벤치 위 캔',narration:'',screenText:'',duration:3,visibility:'customer',...extra});
// 고객 방이 실제로 그리는 것(roomModel → roomView): 차례 표시 · 제목 · 왼쪽 글 · 단계 · 의뢰서 칸의 받으실 날 · 정한 수정 횟수(feedback-rounds-view.mjs와 같은 셈).
const unescape=html=>html.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
function screenOf(p){
  const m=roomModel(p),html=roomView(m,{bar:false}),stage=ROOM_STAGES.find(item=>item.id===m.stage),r=p.studio?.request||{},proposed=r.directionProposal?.revisions;
  const pick=re=>{const found=html.match(re);assert.ok(found,'고객 방에 '+re);return unescape(found[1]);};
  // 단계 이름은 머리 단계 줄(roomRail)이 실제로 그린 지금 단계 단추 글(사진 상품은 「사진 · 납품」), 번호는 ROOM_STAGES.
  const now=roomRail(m,{tab:'overview'}).match(/class="sx-step is-now"[^>]*>([^<]*)<\/button>/);assert.ok(now,'머리 단계 줄의 지금 단계');
  return {state:roomState(p),stage:`${stage.no} ${unescape(now[1])}`,turn:{'is-you':'you','is-done':'done','':'us'}[pick(/<p class="sx-kicker sx-turn"><i class="([^"]*)"/)],
    title:pick(/<h1 class="sx-display" data-room-title>([\s\S]*?)<\/h1>/),text:pick(/<p class="sx-body sx-room-lead" data-room-in>([\s\S]*?)<\/p>/),
    due:m.brief.find(([key])=>key==='받으실 날')?.[1]||'',revisions:Number.isSafeInteger(proposed)?proposed:pkgOf(r.answers||{})?.revisions??null};
}
const TURNS={you:'고객 차례',us:'제작팀 차례',done:'끝남 — 고객이 완성본을 받았다고 확인함'};
// 손님 화면이 보이는 차례 · 받으실 날과 사실이 같은 글인지(근거가 하나).
function sameAsScreen(got){
  const {facts,shown}=got;
  assert.equal(facts.의뢰.지금.화면제목,shown.title);assert.equal(facts.의뢰.지금.화면안내,shown.text);assert.equal(facts.의뢰.지금.단계,shown.stage);
  assert.equal(facts.의뢰.지금.차례,TURNS[shown.turn]);
  assert.ok(shown.due,'고객 방 의뢰서 칸에 받으실 날이 있다');assert.equal(facts.의뢰.받으실날,shown.due);
  // 의뢰 흐름에는 프로젝트 단계 · 프로젝트 전달일 · 맨 위 다음 할 일이 없다(근거가 둘이 되지 않게).
  for(const key of ['단계','합의한전달일','고객이지금확인할일'])assert.equal(Object.hasOwn(facts.프로젝트,key),false,key);
}

test('실제 회사 서버 길: 방향을 고른 뒤 → 결제 차례 → 결제 요청 → 요청 취소 → 다시 요청 · 확인 → 작업 소식까지, 자동 안내 사실이 고객 방과 같은 차례 · 결제 · 받으실 날 · 수정 · 소식을 안다',async t=>{
  const f=await fixture(t);
  await f.act({action:'request_confirm'});
  const a=await f.upload('a.png'),b=await f.upload('b.png'),day=new Date(Date.parse(f.clock())+9*3600000);day.setUTCDate(day.getUTCDate()+10);
  const option=(assetId,name)=>({name,sentence:'맛을 설명하려다 말을 다섯 번 바꿔요.',flow:[{at:'0:00',text:'경기가 끝나고'}],why:'대사로 풀려요.',assetId,recommended:name==='아니, 잠깐'});
  await f.act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a,'아니, 잠깐'),option(b,'톡')],modelId:'M11',price:290000,dueDate:day.toISOString().slice(0,10),revisions:2});
  await f.customerAct({action:'answer_direction',optionId:(await f.room()).project.studio.request.directionProposal.options[0].id});
  await f.enable();

  // ① 방향을 고른 뒤(1차안 준비): 제작팀 차례 · 결제 전 · 방향 제안에 적힌 날 · 정한 수정 2회.
  const chosen=await f.ask('다음엔 뭐가 와요?');
  assert.equal(chosen.model.state,'prepare');sameAsScreen(chosen);
  assert.equal(chosen.facts.의뢰.지금.화면제목,'이 방향으로 정했어요');assert.equal(chosen.facts.의뢰.지금.단계,'03 영상 전 확인');assert.equal(chosen.facts.의뢰.지금.차례,'제작팀 차례');
  assert.match(chosen.facts.의뢰.받으실날,/방향 제안에 적힌 날/);
  assert.equal(chosen.facts.의뢰.결제.상태,'아직 결제 전이에요. 글 콘티를 확인하신 뒤 결제를 안내해 드려요.');
  assert.deepEqual([chosen.facts.의뢰.수정.약정수정횟수,chosen.facts.의뢰.수정.보낸의견묶음,chosen.facts.의뢰.수정.남은횟수],[2,0,undefined]);
  assert.equal(chosen.facts.의뢰.상품,'15초 영상 · 한 편');
  assert.match(chosen.facts.오늘,/^\d{4}-\d{2}-\d{2} \([일월화수목금토]\)$/);assert.equal(chosen.facts.오늘.slice(0,10),kst(f.clock()).slice(0,10),'오늘은 서버 시계의 한국 날짜');
  assert.doesNotMatch(chosen.raw,/"단계":"(접수|협의)"/,'프로젝트 단계를 근거로 넘기지 않는다');

  // ② 글 콘티를 확인 → 결제 차례(요청 전) → 결제 요청.
  await f.act(scene());await f.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',kind:'script'});await f.customerAct({action:'approve_draft',round:1});
  const paying=await f.ask('결제는 어떻게 해요?');
  assert.equal(paying.model.state,'pay');sameAsScreen(paying);
  // 결제 안내가 아직 없으면 손님이 할 일이 없다 — 제작팀 차례(12-03 결제 카드).
  assert.equal(paying.facts.의뢰.지금.화면제목,'글 콘티를 확인해 주셨어요');assert.equal(paying.facts.의뢰.지금.차례,'제작팀 차례');
  assert.match(paying.facts.의뢰.결제.상태,/^결제할 차례예요/);assert.equal(paying.facts.의뢰.받으실날,'결제한 날부터 10일');
  // 결제하는 법 · 접수 번호(조각 5 보강): 고객 방 결제 카드에 보이는 글 · 번호 그대로.
  assert.ok(paying.html.includes(paying.facts.의뢰.결제.방법),'결제 방법 = 결제 카드 「결제 · 취소 · 증빙」 글');assert.match(paying.facts.의뢰.결제.방법,/결제 안내를 이 방에 적어 드려요/);
  assert.equal(paying.facts.의뢰.접수번호,paying.screen.studio.request.number);assert.match(paying.facts.의뢰.접수번호,/^P-[0-9]{4}-[0-9A-F]{4}$/);assert.ok(paying.html.includes(paying.facts.의뢰.접수번호),'결제 카드에 보이는 번호');
  await f.act({action:'payment_request',guide:GUIDE,amount:290000});
  const requested=await f.ask('결제 요청 받았어요. 입금자 확인은 010-1234-5678로 해 주세요');
  sameAsScreen(requested);
  assert.equal(requested.facts.의뢰.지금.화면제목,'결제해 주세요');assert.equal(requested.facts.의뢰.지금.차례,'고객 차례');
  assert.equal(requested.facts.의뢰.결제.상태,'방의 결제 안내에 담당자가 적은 금액과 받는 계좌가 있고, 아직 결제 확인 전이에요.');assert.equal(requested.facts.의뢰.결제.금액,'290,000원');
  // 받는 계좌는 손님 방 결제 안내에만 보이고, 모델에 가는 사실과 문의 블록에는 없다(긴 숫자는 가린다).
  assert.ok(requested.html.includes('받는 계좌: 합성은행(시험용)'),'손님 방 결제 안내에 보인다');
  assert.doesNotMatch(requested.raw,/합성은행/);assert.match(requested.question,/입금자 확인은 \[숫자 가림\]로 해 주세요/);assert.doesNotMatch(requested.question,/010-1234-5678/);
  assert.equal(requested.facts.의뢰.결제.요청한때,kst(f.row.studio.request.payment.requestedAt));
  // 앞 문의(이번에 답하는 문의가 아닌 것)는 대화 기록에 한국 시간으로.
  const earlier=(await f.room()).project.messages.find(m=>m.text==='결제는 어떻게 해요?');
  assert.equal(requested.facts.최근대화.find(m=>m.text==='결제는 어떻게 해요?').at,kst(earlier.at));

  // 카드 결제 주소를 더해 고쳐 보내면 자동 안내도 카드 단추가 있다고 안다(12-24). 계좌와 주소는 여전히 모델에 가지 않고, 주소를 거두면 앞의 말로 돌아온다.
  await f.act({action:'payment_request',guide:`${GUIDE}\n카드 결제: https://pay.example.com/l/SECRET-PAY-LINK`,amount:290000});
  const byCard=await f.ask('카드로 내도 되나요?');
  sameAsScreen(byCard);
  assert.equal(byCard.facts.의뢰.결제.상태,'방의 결제 안내에 담당자가 적은 금액과 받는 계좌, 「카드로 결제하기」 단추가 있고, 아직 결제 확인 전이에요.');
  assert.ok(byCard.html.includes('data-pay-card href="https://pay.example.com/l/SECRET-PAY-LINK"'),'손님 방에 카드 단추가 있다');
  assert.doesNotMatch(byCard.raw,/합성은행|pay\.example\.com|SECRET-PAY-LINK/);
  await f.act({action:'payment_request',guide:GUIDE,amount:290000});
  const bankAgain=await f.ask('카드는 이제 안 되나요?');
  assert.equal(bankAgain.facts.의뢰.결제.상태,requested.facts.의뢰.결제.상태);assert.ok(!bankAgain.html.includes('data-pay-card'));

  // ③ 요청 취소(낸 돈 없음) — 취소 까닭은 사실에 없다.
  await f.act({action:'payment_cancel',note:'크몽 요청이 24시간 지나 닫힘 SECRET-CANCEL-NOTE'});
  const cancelled=await f.ask('결제가 취소됐다고 떠요');
  sameAsScreen(cancelled);
  assert.equal(cancelled.facts.의뢰.지금.화면제목,'결제가 취소됐어요');
  assert.equal(cancelled.facts.의뢰.결제.상태,'결제 요청을 거뒀어요. 이미 입금하셨다면 담당자가 확인해 따로 안내해 드려요.');assert.equal(cancelled.facts.의뢰.결제.금액,undefined);
  // 거둔 안내는 손님 방에서 내려가고, 앞 문의의 긴 숫자도 대화 기록에서 가린 채다.
  assert.ok(!cancelled.html.includes('합성은행'),'거둔 결제 안내는 손님 방에 없다');assert.doesNotMatch(cancelled.raw,/합성은행|010-1234-5678/);

  // ④ 다시 요청 · 확인(주문 번호 · 실수령) → 장면 이미지 준비, 결제 확인 때 정한 날.
  await f.act({action:'payment_request',guide:GUIDE,amount:300000});
  // 요청 사이에 금액이 29만 원에서 30만 원으로 바뀌어, 직원 창처럼 받은 금액을 함께 보낸다(넷째 서버 검수 GA2 — 비우면 400).
  await f.act({action:'payment_confirm',ref:'KM-SECRET-REF',amount:300000,net:240000});
  // 작업 소식: 올린 것 하나 · 초안 하나 · 올렸다 거둔 것 하나.
  const shot=await f.upload('비공개-작업화면.png','progress');
  await f.act({action:'progress_save',text:'장면 이미지를 그리고 있어요. POSTED-NEWS',stage:'draft',assets:[shot]});
  await f.act({action:'progress_post',id:f.row.studio.request.progress[0].id});
  await f.act({action:'progress_save',text:'다음 컷 손 모양 SECRET-DRAFT-TEXT'});
  await f.act({action:'progress_save',text:'곧 거둘 소식 WITHDRAWN-NEWS'});
  const gone=f.row.studio.request.progress.find(item=>item.text.includes('WITHDRAWN-NEWS')).id;
  await f.act({action:'progress_post',id:gone});await f.act({action:'progress_withdraw',id:gone});
  const paid=await f.ask('결제했는데 언제 받을 수 있어요?');
  assert.equal(paid.model.state,'prepare-images');sameAsScreen(paid);
  assert.equal(paid.facts.의뢰.지금.화면제목,'결제를 확인했어요');assert.equal(paid.facts.의뢰.지금.차례,'제작팀 차례');
  assert.equal(paid.facts.의뢰.결제.상태,'결제를 확인했어요.');assert.equal(paid.facts.의뢰.결제.금액,'300,000원');
  assert.match(paid.facts.의뢰.받으실날,/결제 확인 때 정한 날/);
  assert.equal(paid.facts.의뢰.결제.확인한때,kst(f.row.studio.request.payment.confirmedAt));assert.equal(paid.facts.의뢰.결제.방법,undefined,'결제를 확인한 뒤에는 결제하는 법을 넣지 않는다');
  assert.deepEqual(paid.facts.의뢰.작업소식.map(item=>[item.단계,item.그림,item.글]),[['영상 전 확인','1장','장면 이미지를 그리고 있어요. POSTED-NEWS']]);
  // 손님 보기 밖의 것은 어디에도 없다: 결제 이력 · 취소 까닭 · 주문 번호 · 실수령 · 소식 초안 · 거둔 소식 · 직원이 올린 파일 이름.
  const leak=paid.raw.match(/SECRET-CANCEL-NOTE|KM-SECRET-REF|240,?000|SECRET-DRAFT-TEXT|WITHDRAWN-NEWS|비공개-작업화면|합성은행|paymentLog|"net"|"ref"|requestedBy|confirmedBy|cancelledBy/);
  assert.equal(leak,null,leak?paid.raw.slice(Math.max(0,leak.index-120),leak.index+120):'');

  // ⑤ 확인한 결제를 취소(환불)하면 요청 취소와 다른 말.
  await f.act({action:'payment_cancel',note:'전액 환불 SECRET-REFUND-NOTE'});
  const refunded=await f.ask('환불됐나요?');
  assert.equal(refunded.facts.의뢰.결제.상태,'확인했던 결제를 취소했어요. 환불과 다시 진행은 담당자가 안내해요.');assert.equal(refunded.facts.의뢰.결제.금액,'300,000원');
  assert.doesNotMatch(refunded.raw,/SECRET-REFUND-NOTE/);
});

// ── 손님 보기 꼴 그대로의 단위 시험(고객 방 시험 pulse-progress-screen.test.mjs의 project() 꼴) ──
const T=(hour,minute=0)=>new Date(Date.UTC(2026,10,12,hour,minute)).toISOString();
const N=n=>`bbbbbbbb-0000-4000-8000-${String(n).padStart(12,'0')}`;
const project=(request={},extra={})=>({id:'p1',title:'오미톡',customerName:'합성 음료',ownerName:'김하늘',stage:'planning',stageLabel:'협의',dueDate:'2026-12-01',nextStep:'',revision:3,versions:[],messages:[],
  studio:{assets:[],scenes:[],comments:[],feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:false,maxItems:20,nextNumber:1},
    request:{status:'confirmed',number:'P-2026-ABCD',submittedAt:T(0),confirmedAt:T(1),confirmedBy:'김하늘',answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],rounds:[],paymentGuide:true,...request}},...extra});
const facts=(p,now=T(5))=>JSON.parse(pulseAutoReplyFacts(p,'',{now}));

test('사진 상품 · 결제 상태 · 끝난 의뢰: 고객 방 글 그대로, 결제 기록 없는 옛 제작 의뢰는 결제를 말하지 않는다',()=>{
  const photo=answers=>({...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'photo',...answers});
  // 사진 상품 결제 요청: 「나머지 장」 글(영상의 「장면 이미지」가 아니다).
  const sheet={round:1,kind:'images',sentAt:T(2),approvedAt:T(3)};
  const paying=facts(project({answers:photo(),rounds:[sheet],payment:{status:'requested',requestedAt:T(4),amount:99000,guide:GUIDE}}));
  assert.equal(paying.의뢰.지금.화면안내,'결제 안내에 금액과 받는 계좌를 적어 두었어요. 안내대로 결제해 주시면 확인한 뒤 나머지 장을 만들어요.');
  assert.equal(paying.의뢰.상품,'사진 · 모델이 제품을 든 사진 5장');assert.equal(paying.의뢰.결제.금액,'99,000원');
  assert.equal(paying.의뢰.지금.화면안내,screenOf(project({answers:photo(),rounds:[{...sheet,scenes:[]}],payment:{status:'requested',requestedAt:T(4),amount:99000,guide:GUIDE}})).text);
  // 받는 계좌 없이 열린 요청(크몽 때 열린 것)은 담당자가 안내를 준비하는 중이다 — 제작팀 차례, 「결제해 주세요」가 아니다.
  const preparing=facts(project({answers:photo(),rounds:[sheet],payment:{status:'requested',requestedAt:T(4),amount:99000}}));
  assert.equal(preparing.의뢰.지금.화면제목,'결제 안내를 준비하고 있어요');assert.equal(preparing.의뢰.지금.차례,'제작팀 차례');assert.match(preparing.의뢰.결제.상태,/^담당자가 결제 안내\(받는 계좌\)를 준비하고 있어요/);
  // 사진 상품 결제 전: 「첫 장을 확인하신 뒤」.
  assert.match(facts(project({answers:photo()})).의뢰.결제.상태,/첫 장을 확인하신 뒤/);
  // 영상 결제 전은 글 콘티를 확인하기 전까지만(글 콘티 판이 와서 보는 중 · 고치는 중) — 결제 기록 없이 그 뒤로 간 옛 의뢰는 결제를 말하지 않는다(조각 5 끝 판 카본 A1).
  const script=(extra={})=>({round:1,kind:'script',sentAt:T(2),...extra}),images=(extra={})=>({round:2,kind:'images',sentAt:T(3),...extra});
  assert.match(facts(project({rounds:[script()]})).의뢰.결제.상태,/^아직 결제 전이에요/,'글 콘티를 보는 중');
  assert.match(facts(project({rounds:[script({feedbackAt:T(3)})]})).의뢰.결제.상태,/^아직 결제 전이에요/,'글 콘티를 고치는 중');
  for(const [name,request] of [['장면 이미지 판이 옴',{rounds:[script({approvedAt:T(3)}),images()],scriptApprovedAt:T(3)}],['장면 이미지를 고치는 중',{rounds:[script({approvedAt:T(3)}),images({feedbackAt:T(4)})],scriptApprovedAt:T(3)}],['글 콘티 확인 기록이 판에만 남은 옛 의뢰',{rounds:[script({approvedAt:T(3)})]}]]){
    const got=facts(project(request));assert.equal(got.의뢰.결제,undefined,name);assert.doesNotMatch(JSON.stringify(got),/아직 결제 전/,name);
  }
  // 결제 기록 없이 제작 중인 옛 의뢰: 결제 칸 없음(「결제 전」으로 짐작하지 않는다).
  const making=facts(project({approvedAt:T(3)},{stage:'producing'}));
  assert.equal(making.의뢰.지금.화면제목,'확인하신 컷으로 만들고 있어요');assert.equal(making.의뢰.결제,undefined);
  // 수령 확인까지 끝난 의뢰: 끝남.
  const done=facts(project({approvedAt:T(2)},{stage:'delivered',versions:[{id:'v9',kind:'final',label:'최종본',createdAt:T(3)}],closeout:{receipt:{confirmedAt:T(4)}}}));
  assert.equal(done.의뢰.지금.차례,'끝남 — 고객이 완성본을 받았다고 확인함');assert.equal(done.의뢰.지금.단계,'05 영상 · 납품');
  // 의뢰서가 없는 옛 프로젝트는 앞 판 그대로(프로젝트 단계 · 전달일 · 다음 할 일).
  const legacy=facts({title:'옛 프로젝트',stageLabel:'제작',dueDate:'2026-10-24',nextStep:'첫 시안을 보고 의견을 남겨 주세요.',versions:[],messages:[],studio:{}});
  assert.equal(legacy.프로젝트.단계,'제작');assert.equal(legacy.프로젝트.합의한전달일,'2026-10-24');assert.equal(legacy.의뢰,undefined);
});

test('수정 횟수는 약정 횟수(방향 제안 → 없으면 패키지)와 보낸 의견 묶음만 — 제작상 오류는 무차감이라 남은 횟수를 단정하지 않는다(GB5)',()=>{
  const rounds=n=>Array.from({length:n},(_,i)=>({id:'f'+i,number:i+1,submittedAt:T(2+i),items:[]}));
  const withRounds=(n,request={})=>{const p=project(request);p.studio.feedbackRounds.rounds=rounds(n);return facts(p);};
  const one=withRounds(1).의뢰.수정;
  assert.deepEqual([one.약정수정횟수,one.보낸의견묶음,one.남은횟수],[2,1,undefined],'패키지 15초는 2회 · 남은 횟수 칸은 없다');
  assert.match(one.세는법,/제품 형태 · 로고 · 글자 왜곡/);assert.match(one.세는법,/횟수에서 빼지 않아요/);assert.match(one.세는법,/담당자가 확인해 안내해요/);
  const used=withRounds(3,{directionProposal:{status:'chosen',revisions:3,options:[]}}).의뢰.수정;
  assert.equal(used.약정수정횟수,3,'방향 제안에 적힌 횟수가 먼저');assert.equal(used.보낸의견묶음,3);assert.match(used.세는법,/약정 횟수에 닿았어요/);assert.match(used.세는법,/합의와 다르게 만든 부분은 횟수와 상관없이 바로잡아요/);
  assert.equal(withRounds(5).의뢰.수정.보낸의견묶음,5);
  assert.match(PULSE_AUTO_REPLY_SYSTEM,/남은 수정 횟수를 단정하지 말고 제작 오류였는지는 담당자가 확인해 안내한다고 답합니다/);
  // 정한 횟수가 없는 상품(기업)은 수정 칸이 없다.
  assert.equal(facts(project({answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'corp'}})).의뢰.수정,undefined);
});

test('작업 소식은 손님 보기의 올린 소식 최근 다섯(오래된 것부터), 단계 이름 · 그림은 장 수만 · 시각은 한국 시간 · 오늘은 한국 날짜와 요일',()=>{
  const progress=Array.from({length:7},(_,i)=>({id:N(i+1),at:T(1+i,30),...(i===6?{stage:'make'}:{}),text:'소식 '+(i+1),assets:i===6?[N(20),N(21),N(22),N(23),N(24)]:[]}));
  progress.push({id:N(9),at:'깨진 때',text:'읽을 수 없는 소식'},{id:N(10),at:T(9),text:'   '});
  // 그림 수는 손님 보기 자산에서 찾은 것만 센다(12-18 제작 과정 공유 — 그림과 클립을 나눠 센다).
  const shown=project({progress:[...progress].reverse()});shown.studio.assets=[20,21,22,23,24].map(n=>({id:N(n),fileName:'progress.png',mimeType:'image/png',byteSize:68,url:'/pulse/api/studio/media/'+N(n)}));
  const got=facts(shown,T(16)).의뢰.작업소식;
  assert.deepEqual(got.map(item=>item.글),['소식 3','소식 4','소식 5','소식 6','소식 7']);
  assert.equal(got.at(-1).단계,'제작');assert.equal(got.at(-1).그림,'4장','그림은 넷까지');assert.equal(got[0].그림,undefined);
  // 소식 단계 이름: 다섯째는 영상 「영상 · 납품」 · 사진 상품 「사진 · 납품」(머리 단계 줄과 같다 — 조각 5 끝 판 카본 A1), 모르는 단계는 이름 없음.
  const last=[{id:N(30),at:T(9),stage:'review',text:'납품 파일을 정리하고 있어요.',assets:[]},{id:N(31),at:T(10),stage:'request',text:'의뢰서 단계 소식',assets:[]},{id:N(32),at:T(11),stage:'모름',text:'모르는 단계',assets:[]}];
  assert.deepEqual(facts(project({progress:last}),T(12)).의뢰.작업소식.map(item=>item.단계),['영상 · 납품','의뢰서',undefined]);
  assert.equal(facts(project({progress:last,answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'photo'}}),T(12)).의뢰.작업소식[0].단계,'사진 · 납품');
  assert.equal(got.at(-1).올린때,'2026-11-12 16:30','UTC 07:30 → 한국 16:30');
  assert.ok(got.every(item=>!Object.hasOwn(item,'id')&&!Object.hasOwn(item,'assets')));
  // 한국 날짜가 넘어가는 때: UTC 16:00 = 한국 다음 날 01:00(금요일).
  const late=facts(project({},{messages:[{id:'m1',author:'customer',action:'support',text:'앞 문의',at:T(15,40)}]}),T(16));
  assert.equal(late.오늘,'2026-11-13 (금)');assert.equal(late.최근대화[0].at,'2026-11-13 00:40');
  // 안쪽 칸의 시각도 한국 시간(조각 5 서버 검수 GA1) — 날짜만 있는 값은 그대로.
  const nested=project({},{closeout:{receipt:{confirmedAt:T(16)}},previewApproval:{dueDate:'2026-11-20'}});nested.studio.feedbackRounds.rounds=[{id:'f1',number:1,submittedAt:T(15,30),items:[]}];
  const nestedFacts=facts(nested,T(16));
  assert.equal(nestedFacts.수정의견정리.rounds[0].submittedAt,'2026-11-13 00:30');assert.equal(nestedFacts.마무리.receipt.confirmedAt,'2026-11-13 01:00');assert.equal(nestedFacts.시안확인.dueDate,'2026-11-20');
  assert.doesNotMatch(JSON.stringify(nestedFacts),/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}/,'UTC 시각 글자가 남지 않는다');
  // 담당자 안내(고객 방 일지 머리에 고정된 글)는 「의뢰」 안으로.
  assert.equal(facts(project({},{nextStep:'로고 파일을 보내 주세요.'})).의뢰.담당자안내,'로고 파일을 보내 주세요.');
});

// 서버 규칙(pulse-room-facts.mjs)과 고객 방이 상태마다 같은가 — 화면 글 · 차례 규칙 · 받으실 날 · 패키지를 바꾸면 여기서 떨어진다(서버 쪽도 함께 고친다).
test('고객 방 일치: 상태 · 단계 · 차례 표시 · 제목 · 왼쪽 글 · 받으실 날 · 정한 수정 횟수가 고객 방이 실제로 그리는 것과 같다(모든 상태 · 사진 · 결제 갈래)',()=>{
  const photo={...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'photo'};
  const option=(id,name)=>({id,name,sentence:'맛을 설명하려다 말을 다섯 번 바꿔요.',flow:[{at:'0:00',text:'경기가 끝나고'}],why:'대사로 풀려요.',assetId:'',recommended:false});
  const direction=(extra={})=>({round:1,at:T(1,30),status:'open',lead:'두 방향으로 나눴어요.',options:[option('o1','아니, 잠깐'),option('o2','톡')],modelId:'M11',price:290000,dueDate:'2026-11-24',revisions:3,...extra});   // 패키지(15초 2회)와 다른 횟수 — 방향 제안 것이 먼저
  const round=(kind,extra={})=>({round:1,kind,sentAt:T(2),scenes:[],...extra});
  // 제작을 승인한 뒤(2판) 고쳐 보낸 3판(12-19): 시안 앞 · 뒤, 글 콘티 · 장면 이미지, 의견 · 다시 승인.
  const made=(third,extra={},project_={})=>project({rounds:[round('script',{approvedAt:T(3)}),round('images',{round:2,sentAt:T(5),approvedAt:T(6)}),...(third?[round(third.kind||'images',{round:3,sentAt:T(8),...third})]:[])],scriptApprovedAt:T(3),approvedRound:2,approvedAt:T(6),payment:{status:'confirmed',confirmedAt:T(4),dueDate:'2026-11-22'},...extra},{stage:'producing',...project_});
  const preview=(id,at,extra={})=>({id,kind:'preview',label:id+' 시안',createdAt:at,...extra});
  const cases={
    '쓰는 중':project({status:'writing'}),
    '확인 중':project({status:'submitted',confirmedAt:undefined}),
    '확인 중 · 사진':project({status:'submitted',confirmedAt:undefined,answers:photo}),
    '되묻기':project({asks:[{id:'a1',label:'로고',status:'open',at:T(2)}]}),
    '방향 둘':project({directionProposal:direction()}),
    '방향 셋':project({directionProposal:direction({options:[option('o1','가'),option('o2','나'),option('o3','다')]})}),
    '방향 다시':project({directionProposal:direction({status:'declined',answeredAt:T(2)})}),
    '방향 둘째 판도 아님':project({directionProposal:direction({round:2,status:'declined',answeredAt:T(2)})}),
    '모델 제안':project({modelProposal:{modelId:'M11',status:'open',at:T(2)}}),
    '모델 제안 · 사진':project({answers:photo,modelProposal:{modelId:'M11',status:'open',at:T(2)}}),
    '1차안 준비':project({}),
    '방향 고른 뒤':project({directionProposal:direction({status:'chosen',chosenId:'o1',answeredAt:T(2)})}),
    '첫 장 준비 · 사진':project({answers:photo}),
    '글 콘티 옴':project({directionProposal:direction({status:'chosen',chosenId:'o1'}),rounds:[round('script')]}),
    '장면 이미지 옴':project({rounds:[round('script',{approvedAt:T(3)}),round('images',{round:2})],scriptApprovedAt:T(3),payment:{status:'confirmed',confirmedAt:T(3,30),dueDate:'2026-11-22'}}),
    '고치는 중':project({rounds:[round('script',{feedbackAt:T(3)})]}),
    '결제 차례(요청 전)':project({directionProposal:direction({status:'chosen',chosenId:'o1'}),rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3)}),
    '결제 요청':project({rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'requested',requestedAt:T(4),amount:290000,guide:GUIDE}}),
    '결제 요청 · 사진':project({answers:photo,rounds:[round('images',{approvedAt:T(3)})],payment:{status:'requested',requestedAt:T(4),amount:99000,guide:GUIDE}}),
    // 받는 계좌 없이 열린 요청(12-03 결제 카드 preparing): 담당자가 안내를 다시 적을 차례.
    '결제 요청 · 안내 없음':project({rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'requested',requestedAt:T(4),amount:290000}}),
    '결제 요청 · 사진 · 안내 없음':project({answers:photo,rounds:[round('images',{approvedAt:T(3)})],payment:{status:'requested',requestedAt:T(4),amount:99000}}),
    '결제 차례 · 사진':project({answers:photo,rounds:[round('images',{approvedAt:T(3)})]}),
    '결제 요청 취소':project({rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'cancelled',requestedAt:T(4),cancelledAt:T(5),amount:290000}}),
    '결제 요청 취소 · 사진':project({answers:photo,rounds:[round('images',{approvedAt:T(3)})],payment:{status:'cancelled',requestedAt:T(4),cancelledAt:T(5),amount:99000}}),
    // 운영 조각 6-B: 이 건이 제작 자리 차례를 기다림(손님 보기 project.seat) — 결제 차례 글이 「이제 결제해 주세요」가 아니다(서버 검수 GA2).
    '결제 차례 · 자리 대기':project({directionProposal:direction({status:'chosen',chosenId:'o1'}),rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3)},{seat:{state:'queue',noticeDate:'2026-11-20'}}),
    '결제 차례 · 사진 · 자리 대기':project({answers:photo,rounds:[round('images',{approvedAt:T(3)})]},{seat:{state:'queue',noticeDate:''}}),
    '결제 요청 · 자리 대기':project({rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'requested',requestedAt:T(4),amount:290000,guide:GUIDE}},{seat:{state:'queue',noticeDate:''}}),
    '결제 요청 취소 · 자리 대기':project({rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'cancelled',requestedAt:T(4),cancelledAt:T(5),amount:290000}},{seat:{state:'queue',noticeDate:''}}),
    '날짜 없이 굳힌 방향 제안':project({directionProposal:direction({dueDate:'',seat:'queue'})},{seat:{state:'queue',noticeDate:''}}),
    '날짜 없이 굳힌 방향 제안 · 그 뒤 자리가 남':project({directionProposal:direction({dueDate:'',seat:'queue'})}),   // 6-B 카본 A1 — 기간만
    '날짜 없이 굳힌 방향 고른 뒤 · 자리가 남':project({directionProposal:direction({dueDate:'',seat:'queue',status:'chosen',chosenId:'o1'})}),
    '결제 확인':project({directionProposal:direction({status:'chosen',chosenId:'o1'}),rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'confirmed',requestedAt:T(4),confirmedAt:T(5),amount:290000,dueDate:'2026-11-22'}}),
    '제작':project({approvedAt:T(6),payment:{status:'confirmed',confirmedAt:T(5),dueDate:'2026-11-22'}},{stage:'producing'}),
    '제작 · 받으실 날 고침':project({approvedAt:T(6),payment:{status:'confirmed',confirmedAt:T(5),dueDate:'2026-11-29',dueChangedAt:T(7)}},{stage:'producing'}),   // 운영 조각 6-A
    '제작 · 사진':project({answers:photo,approvedAt:T(6)},{stage:'producing'}),
    '첫 장 옴 · 사진':project({answers:photo,rounds:[round('images')]}),
    '첫 장 고치는 중 · 사진':project({answers:photo,rounds:[round('images',{feedbackAt:T(3)})]}),
    '사진 옴':project({answers:photo,approvedAt:T(6)},{stage:'review',versions:[{id:'v1',kind:'preview',label:'1차 시안',createdAt:T(7)}]}),
    '납품 · 사진':project({answers:photo,approvedAt:T(6)},{stage:'delivered',versions:[{id:'v9',kind:'final',label:'최종본',createdAt:T(8),guide:'안내'}]}),
    '영상 옴':project({approvedAt:T(6)},{stage:'review',versions:[{id:'v1',kind:'preview',label:'1차 시안',createdAt:T(7)}]}),
    '제작 · 승인한 2판 그대로':made(null),
    '제작 뒤 고친 판 옴':made({}),
    '제작 뒤 고친 판에 의견 보냄':made({feedbackAt:T(9),changes:1}),
    '제작 뒤 고친 판 다시 승인':made({approvedAt:T(9)},{approvedRound:3,approvedAt:T(9)}),
    '제작 뒤 고친 글 콘티 옴':made({kind:'script'}),
    '제작 뒤 고친 글 콘티 확인':made({kind:'script',approvedAt:T(9)}),
    '제작 뒤 고친 글 콘티 확인 · 크몽 선결제':made({kind:'script',approvedAt:T(9)},{payment:{status:'confirmed',confirmedAt:T(0,30),dueDate:'2026-11-22',channel:'kmong',prepaid:true}}),
    '제작 뒤 고친 첫 장 옴 · 사진':project({answers:photo,rounds:[round('images',{approvedAt:T(3)}),round('images',{round:2,sentAt:T(7)})],approvedRound:1,approvedAt:T(6),payment:{status:'confirmed',confirmedAt:T(6),dueDate:'2026-11-22'}},{stage:'producing'}),
    '시안 뒤 고친 판 옴':made({},{},{stage:'review',versions:[preview('v1',T(7))]}),
    '시안 뒤 고친 판 다시 승인':made({approvedAt:T(9)},{approvedRound:3,approvedAt:T(9)},{stage:'review',versions:[preview('v1',T(7))]}),
    '시안 뒤 고친 판대로 새 시안 옴':made({approvedAt:T(9)},{approvedRound:3,approvedAt:T(9)},{stage:'review',versions:[preview('v1',T(7)),preview('v2',T(10))]}),
    '시안 승인 뒤 고친 판 다시 승인':made({approvedAt:T(9)},{approvedRound:3,approvedAt:T(9)},{stage:'review',versions:[preview('v1',T(7),{approvedAt:T(7,30)})]}),
    '고친 판을 확인하기 전에 새 시안 옴':made({},{},{stage:'review',versions:[preview('v1',T(7)),preview('v2',T(9))]}),
    '고친 판을 확인하기 전에 시안 승인':made({},{},{stage:'review',versions:[preview('v1',T(7),{approvedAt:T(9)})]}),
    '시안 승인 뒤 고친 판 옴':made({},{},{stage:'review',versions:[preview('v1',T(7),{approvedAt:T(7,30)})]}),
    '제작 뒤 고친 판 옴 · 결제 취소':made({},{payment:{status:'cancelled',cancelledAt:T(9)}}),
    '제작 뒤 고친 첫 장 승인 · 결제 취소 · 사진':project({answers:photo,rounds:[round('images',{approvedAt:T(3)}),round('images',{round:2,sentAt:T(7),approvedAt:T(9)})],approvedRound:1,approvedAt:T(6),payment:{status:'cancelled',cancelledAt:T(8)}},{stage:'producing'}),
    '시안 뒤 고친 판 다시 승인 · 결제 취소':made({approvedAt:T(9)},{approvedRound:3,approvedAt:T(9),payment:{status:'cancelled',cancelledAt:T(10)}},{stage:'review',versions:[preview('v1',T(7))]}),
    '시안 뒤 고친 판 다시 승인 · 결제 다시 요청':made({approvedAt:T(9)},{approvedRound:3,approvedAt:T(9),payment:{status:'requested',requestedAt:T(11),amount:390000,guide:'신한 000-000 양유호'}},{stage:'review',versions:[preview('v1',T(7))]}),
    '제작 중 결제 취소':made(null,{payment:{status:'cancelled',cancelledAt:T(9)}}),
    '납품 뒤 남은 고친 판':made({},{},{stage:'delivered',versions:[preview('v1',T(7),{approvedAt:T(7,30)}),{id:'f1',kind:'final',label:'최종본',createdAt:T(9),approvedPreviewId:'v1',guide:'안내'}]}),
    '납품':project({approvedAt:T(6)},{stage:'delivered',versions:[{id:'v9',kind:'final',label:'최종본',createdAt:T(8),guide:'올릴 곳마다 파일이 있어요.'}]}),
    '수령 끝':project({approvedAt:T(6)},{stage:'delivered',versions:[{id:'v9',kind:'final',label:'최종본',createdAt:T(8),guide:'안내'}],closeout:{receipt:{confirmedAt:T(9)}}}),
    // 납품한 뒤 고친 시안을 새로 보낸 판: 그 시안의 최종본이 올 때까지 다시 영상 확인이다(앞 납품을 받으라고 하지 않는다). 묶음 표시가 없는 옛 기록도 같다.
    '납품 뒤 고친 시안 옴':project({approvedAt:T(6)},{stage:'review',versions:[{id:'v1',kind:'preview',label:'1차 시안',createdAt:T(7),approvedAt:T(7,30)},{id:'f1',kind:'final',label:'최종본',createdAt:T(8),approvedPreviewId:'v1'},{id:'v2',kind:'preview',label:'고친 시안',createdAt:T(9)}]}),
    '납품 뒤 고친 시안 승인':project({approvedAt:T(6)},{stage:'producing',versions:[{id:'v1',kind:'preview',label:'1차 시안',createdAt:T(7),approvedAt:T(7,30)},{id:'f1',kind:'final',label:'최종본',createdAt:T(8)},{id:'v2',kind:'preview',label:'고친 시안',createdAt:T(9),approvedAt:T(10)}]}),
    '고친 시안까지 납품':project({approvedAt:T(6)},{stage:'delivered',versions:[{id:'v1',kind:'preview',label:'1차 시안',createdAt:T(7),approvedAt:T(7,30)},{id:'f1',kind:'final',label:'최종본',createdAt:T(8),approvedPreviewId:'v1'},{id:'v2',kind:'preview',label:'고친 시안',createdAt:T(9),approvedAt:T(10)},{id:'f2',kind:'final',label:'새 최종본',createdAt:T(11),approvedPreviewId:'v2'}]}),
    '기업 · 기간 협의':project({answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'corp'}}),
    '추천해 주세요':project({answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'ask'}}),
    '구성 안 고름':project({answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:''}}),
    '보내기 전':project({status:'writing',submittedAt:undefined}),
    // 12-07 Track 1 크몽 선결제: 접수 직후 크몽 결제를 확인해 두면 확인 중 · 방향을 고른 뒤 · 글 콘티를 승인한 뒤 모두 결제 차례가 다시 뜨지 않는다.
    '크몽 선결제 · 확인 중':project({status:'submitted',confirmedAt:undefined,payment:{status:'confirmed',confirmedAt:T(0,30),dueDate:'2026-11-22',channel:'kmong',prepaid:true}}),
    '크몽 선결제 · 방향 고른 뒤':project({directionProposal:direction({status:'chosen',chosenId:'o1',answeredAt:T(2)}),payment:{status:'confirmed',confirmedAt:T(0,30),dueDate:'2026-11-22',channel:'kmong',prepaid:true}}),
    '크몽 선결제 · 글 콘티 승인 뒤':project({directionProposal:direction({status:'chosen',chosenId:'o1'}),rounds:[round('script',{approvedAt:T(3)})],scriptApprovedAt:T(3),payment:{status:'confirmed',confirmedAt:T(0,30),dueDate:'2026-11-22',channel:'kmong',prepaid:true}}),
  };
  const states=new Set();
  for(const [name,p] of Object.entries(cases)){
    const server=customerRoomFacts(p),shown=screenOf(p);states.add(shown.state);
    assert.deepEqual({state:server.state,stage:server.stage,turn:server.turn,title:server.title,text:server.text,due:server.due,revisions:server.revisions},shown,name);
  }
  for(const state of ['write','check','ask','direction','redirect','model','prepare','prepare-images','script','images','revise','pay','make','review','deliver','done'])assert.ok(states.has(state),'다룬 상태: '+state);
  assert.deepEqual(['납품 뒤 고친 시안 옴','납품 뒤 고친 시안 승인','고친 시안까지 납품'].map(name=>customerRoomFacts(cases[name]).state),['review','review','deliver']);
  assert.equal(customerRoomFacts(cases['납품 뒤 고친 시안 승인']).title,'시안 승인을 마쳤어요');assert.equal(customerRoomFacts(cases['납품 뒤 고친 시안 승인']).turn,'us');
  // 제작을 승인한 뒤 고쳐 보낸 판(12-19): 손님이 다시 확인할 때까지 「제작 중」 · 「영상 확인」이 아니라 그 판의 차례다. 처음 온 판과 다른 글로 말한다.
  const now=name=>{const got=customerRoomFacts(cases[name]);return [got.state,got.turn,got.title];};
  assert.deepEqual(now('제작 · 승인한 2판 그대로'),['make','us','확인하신 컷으로 만들고 있어요']);
  assert.deepEqual(now('제작 뒤 고친 판 옴'),['images','you','고친 장면 이미지가 도착했어요']);
  assert.deepEqual(now('제작 뒤 고친 판에 의견 보냄'),['revise','us','의견을 반영하고 있어요']);
  assert.deepEqual(now('제작 뒤 고친 판 다시 승인'),['make','us','확인하신 컷으로 만들고 있어요']);
  assert.deepEqual(now('제작 뒤 고친 글 콘티 옴'),['script','you','고친 글 콘티가 도착했어요']);
  for(const name of ['제작 뒤 고친 글 콘티 확인','제작 뒤 고친 글 콘티 확인 · 크몽 선결제'])assert.deepEqual(now(name),['prepare-images','us','장면 이미지를 고치고 있어요'],name);
  assert.deepEqual(now('제작 뒤 고친 첫 장 옴 · 사진'),['images','you','고친 첫 장이 도착했어요']);
  assert.deepEqual(now('시안 뒤 고친 판 옴'),['images','you','고친 장면 이미지가 도착했어요']);
  assert.deepEqual(['고친 판을 확인하기 전에 새 시안 옴','납품 뒤 남은 고친 판'].map(name=>now(name)[0]),['review','deliver']);
  // 시안 뒤 고친 판을 다시 승인하면 새 시안이 올 때까지 「만들고 있어요」다 — 앞 시안을 두고 「영상이 도착했어요」나 「시안 승인을 마쳤어요」라고 하지 않는다.
  for(const name of ['시안 뒤 고친 판 다시 승인','시안 승인 뒤 고친 판 다시 승인'])assert.deepEqual(now(name),['make','us','확인하신 컷으로 만들고 있어요'],name);
  assert.deepEqual(now('시안 뒤 고친 판대로 새 시안 옴').slice(0,2),['review','you']);
  // 손님이 고친 판을 확인하지 않고 시안을 바로 승인했으면 그 승인이 더 새 일이다 — 「고친 판이 도착했어요」에 머물지 않는다. 승인한 뒤에 보낸 고친 판은 다시 확인받는다.
  assert.deepEqual(now('고친 판을 확인하기 전에 시안 승인'),['review','us','시안 승인을 마쳤어요']);assert.deepEqual(now('시안 승인 뒤 고친 판 옴').slice(0,2),['images','you']);
  // 결제를 거둔 동안은 그 판을 승인할 수 없으니(서버 409) 확인해 달라고 하지 않고 결제 취소를 말한다 — 제작을 승인하기 전과 같다.
  // 다시 승인한 뒤에 결제를 거두거나 다시 요청해도 같다: 만들고 있다고 하지 않고 결제 차례를 말한다(서버는 그동안 시안을 받지 않는다).
  for(const name of ['시안 뒤 고친 판 다시 승인 · 결제 취소','제작 중 결제 취소'])assert.deepEqual(now(name),['pay','you','결제가 취소됐어요'],name);
  assert.deepEqual(now('시안 뒤 고친 판 다시 승인 · 결제 다시 요청'),['pay','you','결제해 주세요']);
  // 고치기 전 시안은 화면과 서버가 똑같이 승인을 받지 않는다. 새 시안이 왔거나 납품을 마쳤으면 그대로다.
  for(const [name,p] of Object.entries(cases)){const server=buildCustomerPreviewApproval(p),screen=previewApprovalState(p);assert.deepEqual([screen.status,screen.reason,screen.canApprove,screen.waitingFor],[server.status,server.reason,server.canApprove,server.waitingFor],name);}
  const past=name=>buildCustomerPreviewApproval(cases[name]);
  for(const name of ['시안 뒤 고친 판 옴','시안 승인 뒤 고친 판 옴','시안 뒤 고친 판 다시 승인','시안 승인 뒤 고친 판 다시 승인'])assert.deepEqual([past(name).status,past(name).canApprove],['superseded',false],name);
  assert.deepEqual(['시안 뒤 고친 판대로 새 시안 옴','고친 판을 확인하기 전에 새 시안 옴','고친 판을 확인하기 전에 시안 승인','납품 뒤 남은 고친 판'].map(name=>past(name).status),['ready','ready','approved','approved']);
  for(const name of ['제작 뒤 고친 판 옴 · 결제 취소','제작 뒤 고친 첫 장 승인 · 결제 취소 · 사진'])assert.equal(now(name)[0],'pay',name);assert.match(now('제작 뒤 고친 판 옴 · 결제 취소')[2],/취소/);
  // 크몽 선결제 세 갈래는 결제 차례(pay)가 아니고, 글 콘티 승인 뒤에는 바로 장면 이미지(prepare-images)로 간다.
  assert.equal(customerRoomFacts(cases['크몽 선결제 · 글 콘티 승인 뒤']).state,'prepare-images');
  assert.match(customerRoomFacts(cases['크몽 선결제 · 글 콘티 승인 뒤']).text,/^크몽에서 먼저 결제하신 주문이라/);
  assert.match(customerRoomFacts(cases['크몽 선결제 · 확인 중']).text,/^크몽 결제를 확인했어요/);
  assert.match(customerRoomFacts(cases['크몽 선결제 · 방향 고른 뒤']).text,/결제는 이미 확인했으니/);
  for(const name of ['크몽 선결제 · 확인 중','크몽 선결제 · 방향 고른 뒤','크몽 선결제 · 글 콘티 승인 뒤'])assert.equal(customerRoomFacts(cases[name]).payPhase,'confirmed',name);
  // 패키지: 서버 표 = 화면 표(이름 · 기간 · 수정 횟수 · 사진).
  assert.deepEqual(Object.keys(ROOM_PACKAGES).sort(),PACKAGES.map(item=>item.id).sort());
  for(const item of PACKAGES)assert.deepEqual(ROOM_PACKAGES[item.id],{label:item.label,title:item.title,...(item.days?{days:item.days}:{}),...(item.revisions?{revisions:item.revisions}:{}),...(item.photo?{photo:true}:{})},item.id);
  // 결제하는 법: 영상은 결제 카드 「결제 · 취소 · 증빙」의 결제 글 그대로, 사진은 결제 카드 세 걸음(사진 글)을 이은 것.
  assert.ok(unescape(roomView(roomModel(cases['결제 차례(요청 전)']),{bar:false})).includes(roomPayHow(false)));
  const photoPay=unescape(roomView(roomModel(cases['결제 차례 · 사진']),{bar:false}));
  for(const step of ['담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요','안내대로 결제하실 때 접수 번호를 함께 적어 주세요','결제하시면 확인한 뒤 나머지 장을 만들어요']){assert.ok(photoPay.includes(step),step);assert.ok(roomPayHow(true).includes(step),step);}
  assert.doesNotMatch(roomPayHow(true),/글 콘티|장면 이미지/,'사진 상품 결제 글에 영상 낱말이 없다');
  // 접수 번호: 고객 방 머리 · 결제 카드의 번호, 꼴이 다르면 넣지 않는다.
  assert.equal(customerRoomFacts(cases['결제 요청']).number,'P-2026-ABCD');assert.equal(customerRoomFacts(project({number:'<b>x</b>'})).number,'');
  // 의뢰서가 없는 프로젝트는 null.
  assert.equal(customerRoomFacts({studio:{}}),null);assert.equal(customerRoomFacts(null),null);
  // 패키지 표는 자기 칸만 읽는다(끝 판 카본 P2 A1 — 「constructor」 같은 이름이 함수 객체를 패키지로 잡지 않게).
  for(const name of ['constructor','toString','__proto__']){const got=customerRoomFacts(project({answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:name}}));assert.equal(got.pkg,null,name);assert.equal(got.revisions,null,name);}
});

test('제작 자리 대기(운영 조각 6-B · 서버 검수 GA2): 결제 차례여도 결제 요청이 자리가 나는 대로 간다는 사실 — 결제 카드 줄 그대로, 요청을 보낸 뒤 · 자리가 있으면 없다',()=>{
  const queue=noticeDate=>({seat:{state:'queue',noticeDate}});
  const req={directionProposal:{round:1,status:'chosen',chosenId:'o1',options:[{id:'o1',name:'가'}],price:290000,dueDate:'2026-11-24',revisions:2},rounds:[{round:1,kind:'script',sentAt:T(2),approvedAt:T(3),scenes:[]}],scriptApprovedAt:T(3)};
  const dated=facts(project(req,queue('2026-11-20')));
  assert.equal(dated.의뢰.지금.화면안내,'지금은 제작 자리가 차 있어 결제 안내는 자리가 나는 대로 남겨 드려요.');
  assert.match(dated.의뢰.결제.상태,/^결제할 차례지만 지금은 제작 자리가 차 있어, 담당자의 결제 안내는 자리가 나는 대로 가요\./);
  assert.equal(dated.의뢰.결제.제작자리,'지금은 제작 자리가 차 있어요. 결제 안내는 11월 20일쯤 드려요.');
  assert.ok(unescape(roomView(roomModel(project(req,queue('2026-11-20'))),{bar:false})).includes(dated.의뢰.결제.제작자리),'결제 카드에 보이는 줄 그대로');
  assert.equal(dated.의뢰.결제.방법,roomPayHow(false),'접수 번호를 먼저 보내 두는 법은 그대로');
  assert.equal(facts(project(req,queue(''))).의뢰.결제.제작자리,'지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.');
  assert.equal(facts(project(req,queue('11월쯤'))).의뢰.결제.제작자리,'지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.','날짜 꼴이 아니면 날짜를 말하지 않는다');
  // 결제 차례 앞(방향을 고른 뒤)에도 결제 칸에 같은 줄.
  const before=facts(project({directionProposal:req.directionProposal},queue('')));
  assert.match(before.의뢰.결제.상태,/^아직 결제 전이에요/);assert.equal(before.의뢰.결제.제작자리,'지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.');
  // 결제 요청을 보낸 뒤 · 자리가 있으면(seat 없음 · queue 아님) 줄도 대기 글도 없다.
  const requested=facts(project({...req,payment:{status:'requested',requestedAt:T(4),amount:290000,guide:GUIDE}},queue('')));
  assert.equal(requested.의뢰.결제.제작자리,undefined);assert.equal(requested.의뢰.지금.화면제목,'결제해 주세요');
  for(const extra of [{},{seat:{state:'open'}},{seat:null}]){const got=facts(project(req,extra));assert.equal(got.의뢰.결제.제작자리,undefined);assert.match(got.의뢰.결제.상태,/^결제할 차례예요/);}
  assert.match(PULSE_AUTO_REPLY_SYSTEM,/「의뢰\.결제\.제작자리」가 있으면 제작 자리가 찬 동안 결제 요청이 미뤄진다는 뜻입니다\. 결제 안내가 언제 가는지는 그 줄 그대로 말하고, 더 이른 때를 약속하지 않습니다\./);
});

test('실제 회사 서버 길(운영 조각 6-B · 서버 검수 GA2): 영상 제작 자리가 없으면 자동 안내의 근거(손님 보기)에도 자리 대기가 실려 결제 차례 글 · 결제 칸이 고객 방과 같다',async t=>{
  const f=await fixture(t);
  await f.act({action:'request_confirm'});
  const seats=await f.staff('/api/settings/pulse-capacity/seats',{body:{video:0,photo:5,queue:6}});assert.equal(seats.status,200,JSON.stringify(seats.data));
  const a=await f.upload('a.png'),b=await f.upload('b.png');
  const option=(assetId,name)=>({name,sentence:'맛을 설명하려다 말을 다섯 번 바꿔요.',flow:[{at:'0:00',text:'경기가 끝나고'}],why:'대사로 풀려요.',assetId,recommended:name==='아니, 잠깐'});
  await f.act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a,'아니, 잠깐'),option(b,'톡')],modelId:'M11',price:290000,revisions:2});
  assert.equal(f.row.studio.request.directionProposal.seat,'queue');
  await f.customerAct({action:'answer_direction',optionId:(await f.room()).project.studio.request.directionProposal.options[0].id});
  await f.enable();
  await f.act(scene());await f.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',kind:'script'});await f.customerAct({action:'approve_draft',round:1});
  const waiting=await f.ask('결제는 어떻게 해요?');
  assert.equal(waiting.model.state,'pay');assert.deepEqual(waiting.screen.seat,{state:'queue',noticeDate:''});sameAsScreen(waiting);
  assert.equal(waiting.facts.의뢰.지금.화면안내,'지금은 제작 자리가 차 있어 결제 안내는 자리가 나는 대로 남겨 드려요.');
  assert.doesNotMatch(waiting.raw,/결제 안내를 곧 이 방에 적어 드려요/);
  assert.equal(waiting.facts.의뢰.결제.제작자리,'지금은 제작 자리가 차 있어요. 결제 안내는 자리가 나는 대로 드려요.');assert.ok(waiting.html.includes(waiting.facts.의뢰.결제.제작자리));
  // 담당자가 자리 경고를 보고 결제 요청을 보내면(막지 않는다 — 설계 S2, 확인 overSeat는 GA1) 자리 줄 없이 「결제해 주세요」.
  await f.act({action:'payment_request',guide:GUIDE,amount:290000},409);
  await f.act({action:'payment_request',guide:GUIDE,amount:290000,overSeat:true});
  const requested=await f.ask('결제 요청 받았어요');
  sameAsScreen(requested);assert.equal(requested.facts.의뢰.지금.화면제목,'결제해 주세요');assert.equal(requested.facts.의뢰.결제.제작자리,undefined);
});

test('서버 규칙 모듈은 화면 파일을 가져오지 않는다(정적 묶음 교체로 서버 동작이 바뀌지 않게)',async()=>{
  for(const file of ['pulse-room-facts.mjs','pulse-auto-reply.mjs']){
    const source=await readFile(new URL('./'+file,import.meta.url),'utf8');
    assert.doesNotMatch(source,/from\s*['"]\.\/public\//,file);
  }
});

test('지시문: 「의뢰.…」 규칙은 「의뢰」가 있는 프로젝트 아래에만 — 의뢰서가 없는 옛 프로젝트는 프로젝트 단계 · 합의한 전달일 · 범위로 답한다(조각 5 끝 판 카본 A1)',()=>{
  const lines=PULSE_AUTO_REPLY_SYSTEM.split('\n'),start=lines.findIndex(line=>line.startsWith('- 「의뢰」가 있는 프로젝트'));
  assert.ok(start>0,'「의뢰」가 있는 프로젝트 줄');
  assert.ok(lines.some(line=>line.startsWith('- 「의뢰」가 없는 프로젝트')&&line.includes('합의한전달일')&&line.includes('제작범위와수정조건')),'옛 프로젝트 줄');
  lines.forEach((line,i)=>{if(line.includes('「의뢰.')&&!line.startsWith('5. '))assert.ok(i>start&&line.startsWith('  - '),'「의뢰」 아래가 아닌 줄: '+line);});
});

test('12-03 결제 카드(서버 검수 GA3 · GA4): 받는 계좌(payment.guide)는 자동 안내 사실에 넣지 않고, 손님 · 담당자가 쓴 글의 열 자리 넘는 숫자는 가린다 — 날짜 · 시각 · 금액은 그대로',()=>{
  const guide='받는 계좌: 합성은행 123-456-7890123\n예금주: 합성상사(시험용)';
  const p=project({payment:{status:'requested',requestedAt:T(2),amount:290000,guide}},{messages:[
    {id:N(1),author:'staff',authorName:'김하늘',visibility:'customer',at:T(2),text:'입금 확인용 번호 9 8 7 6 5 4 3 2 1 0 을 메모에 적어 주세요',resolved:false},
    {id:N(2),author:'customer',authorName:'김합성',visibility:'customer',at:T(3),text:'제 계좌 110-123-456789로 환불해 주세요. 주문은 2026-11-30 14:05에 했고 연락처는 010 1234 5678이에요',action:'support',resolved:false},
    {id:N(3),author:'staff',authorName:'김하늘',visibility:'customer',at:T(4),text:'사업자 번호 123.45.67890 확인했어요. 금액은 290,000원이에요.',resolved:false}],
    title:'오미톡 3333-01-2345678',nextStep:'계좌 3333—01—2345678로 보내 주세요',summary:'담당 연락처 02-1234-5678',terms:'카드 1234 5678 9012 3456'});
  const all=facts(p),sent=JSON.stringify(all);
  for(const secret of ['합성은행','합성상사','7890123','110-123-456789','010 1234 5678','9 8 7 6 5 4 3 2 1 0','123.45.67890','2345678','02-1234-5678','9012 3456'])assert.equal(sent.includes(secret),false,secret);
  assert.equal(all.의뢰.결제.금액,'290,000원');assert.equal(Object.hasOwn(all.의뢰.결제,'guide'),false);assert.equal(Object.hasOwn(all.의뢰.결제,'안내'),false);
  const log=all.최근대화;
  // 결제 글이 대화 기록에 따로 갈래를 갖지 않는다(안내는 결제 상태의 칸이라 「나눈 말」에 없다).
  assert.deepEqual(log.map(m=>m.kind),['답변','문의','답변']);assert.doesNotMatch(sent,/결제 안내 거둠/);
  assert.match(log[0].text,/입금 확인용 번호 \[숫자 가림\] 을/);
  assert.match(log[1].text,/제 계좌 \[숫자 가림\]로 환불해 주세요/);assert.match(log[1].text,/주문은 2026-11-30 14:05에 했고/,'날짜와 시각은 가리지 않는다');assert.match(log[1].text,/연락처는 \[숫자 가림\]이에요/);
  assert.match(log[2].text,/사업자 번호 \[숫자 가림\] 확인했어요\. 금액은 290,000원이에요\./,'금액은 그대로');
  assert.equal(all.프로젝트.제목,'오미톡 [숫자 가림]');assert.equal(all.의뢰.담당자안내,'계좌 [숫자 가림]로 보내 주세요');
  assert.equal(all.프로젝트.요약,'담당 연락처 [숫자 가림]');assert.equal(all.프로젝트.제작범위와수정조건,'카드 [숫자 가림]');
  // 가림 규칙 자체: 일곱 자리부터 가리고(아홉 자리 전화 포함, 결제 확인 설계 검토 ③-3), 날짜 · 시각 · 여섯 자리 이하는 둔다.
  assert.equal(hideNumbers('123456'),'123456');assert.equal(hideNumbers('1234567'),'[숫자 가림]');assert.equal(hideNumbers('02-345-6789'),'[숫자 가림]');
  assert.equal(hideNumbers('2026-12-03 16:00 01012345678'),'2026-12-03 16:00 [숫자 가림]');
  assert.equal(hideNumbers('2026.12.10 14'),'2026.12.10 14');assert.equal(hideNumbers(null),'');
  // 셋째 서버 검수 GA1: 분 없이 시만 붙은 날짜 뒤에 숫자가 이어지면 그 시는 전화의 앞자리로 보고 날짜만 남긴다. 분까지 적은 시각과 「14시」는 그대로.
  assert.equal(hideNumbers('2026-12-03 02-1234-5678'),'2026-12-03 [숫자 가림]');assert.equal(hideNumbers('2026-12-03 0212345678'),'2026-12-03 [숫자 가림]');
  assert.equal(hideNumbers('2026-12-03 14:00 3명'),'2026-12-03 14:00 3명');assert.equal(hideNumbers('2026. 12. 30. 14시 회의'),'2026. 12. 30. 14시 회의');
  // GA2: 복사한 글의 줄바꿈 없는 빈칸 · 줄바꿈 · 폭 없는 빈칸 · 여러 줄표 꼴 · 전각 숫자도 숫자 사이로 본다.
  for(const phone of ['010 1234 5678','010\n1234\n5678','010\r\n1234\r\n5678','010​1234​5678','010‐1234‐5678','010−1234−5678','０１０-１２３４-５６７８'])assert.equal(hideNumbers(phone),'[숫자 가림]',JSON.stringify(phone));
  assert.equal(hideNumbers('2026-12-03\n02-1234-5678'),'2026-12-03\n[숫자 가림]');
  // 넷째 서버 검수 GA1: 날짜 앞뒤에 붙임 글자로 숫자가 바로 붙으면 날짜가 아니라 번호로 보고 통째로 가린다. 빈칸이나 물결로 떨어진 날짜는 남긴다.
  for(const id of ['2026- 12- 03-123456','2026-12-03-123456','123-2026-12-03','2026.12.03.123456','2026/12/03/1234567'])assert.equal(hideNumbers(id),'[숫자 가림]',id);
  assert.equal(hideNumbers('2026-12-03 ~ 2026-12-10'),'2026-12-03 ~ 2026-12-10');assert.equal(hideNumbers('2026-12-03(수) 14:00'),'2026-12-03(수) 14:00');
  // GA4: 번호 다음 줄의 금액 · 시각과, 같은 줄 빈칸 뒤 금액 · 시각 · 수량은 남긴다. 단위 없는 네 자리 넘는 묶음, 조사로 붙은 만 · 일, 떼고 남은 숫자가 가려지지
  // 않는 꼴은 떼지 않는다(번호 일부가 남지 않게). 단위 없이 줄만 바꾼 숫자는 번호와 함께 가린다(설계 검토 M2).
  assert.equal(hideNumbers('010-1234-5678\n290,000원을 보냈어요'),'[숫자 가림]\n290,000원을 보냈어요');
  assert.equal(hideNumbers('010-1234-5678\n14시 이후에 연락 주세요'),'[숫자 가림]\n14시 이후에 연락 주세요');
  assert.equal(hideNumbers('010-1234-5678 290,000원'),'[숫자 가림] 290,000원');assert.equal(hideNumbers('010-1234-5678 3시에 전화 주세요'),'[숫자 가림] 3시에 전화 주세요');
  assert.equal(hideNumbers('주문 수량 3\n010 1234 5678'),'주문 수량 [숫자 가림]');assert.equal(hideNumbers('계좌 110 123 456789\n14시'),'계좌 [숫자 가림]\n14시');
  assert.equal(hideNumbers('010-1234-5678 5만 원'),'[숫자 가림] 5만 원');assert.equal(hideNumbers('010-1234-5678\n12월 3일'),'[숫자 가림]\n12월 3일');
  for(const [whole,part] of [['1234 5678 9012 3456','3456'],['1234 5678 9012\n3456','3456'],['이 번호 010 1234 5678만 써요','5678'],['번호가 010 1234 5678일 거예요','5678'],['110 123\n456789','456789'],['2026-12-03 02\n1234 5678','5678'],['8804688466\n668844 290,000원','668844'],['8228666868\n062600일 거예요','062600']])assert.ok(!hideNumbers(whole).includes(part),whole);
  // GA5: 시는 시각 칸을 실제로 읽었을 때만 뗀다(「2026. 12. 03」의 일을 시로 읽지 않는다).
  assert.equal(hideNumbers('2026. 12. 03\n010-1234-5678'),'2026. 12. 03\n[숫자 가림]');assert.equal(hideNumbers('2026-12-03 14\n010-1234-5678'),'2026-12-03 14\n[숫자 가림]');
  assert.equal(hideNumbers('2026-12-03 02 1234 5678'),'2026-12-03 [숫자 가림]');
  // GA3: 고객 이름 · 담당자 이름 · 시안 이름 칸도 가린다.
  const named=facts(project({},{customerName:'합성 음료 010-2222-3333',ownerName:'김하늘 01044445555',versions:[{id:'v1',label:'1차 시안 010 5555 6666',kind:'preview',createdAt:T(3)}]}));
  assert.equal(named.프로젝트.고객,'합성 음료 [숫자 가림]');assert.equal(named.프로젝트.담당자,'김하늘 [숫자 가림]');assert.equal(named.시안[0].이름,'1차 시안 [숫자 가림]');
});

test('결제 확인 설계 검토 M2 · ③-2 · ③-3: 숫자 가림은 남길 꼴을 먼저 떼고, 글자가 아닌 것이면 무엇으로 이어 적은 번호도 아홉 자리 전화도 가린다',()=>{
  for(const phone of ['(010) 1234-5678','010)1234-5678','+82 (10) 1234-5678','010~1234~5678','010,1234,5678','010ㅡ1234ㅡ5678','010ㆍ1234ㆍ5678','010*1234*5678','010 | 1234 | 5678','010• 1234 • 5678','010ー1234ー5678','010﹣1234﹣5678','010  -  1234  -  5678','02-345-6789','(02) 345-6789','٠١٠١٢٣٤٥٦٧٨'])assert.equal(hideNumbers(phone).replace(/\D/g,''),'',phone);
  assert.equal(hideNumbers('2026-12-03 12:34 5678 9012'),'2026-12-03 12:34 [숫자 가림]');assert.equal(hideNumbers('9:16 010-1234-5678'),'9:16 [숫자 가림]');
  // 남길 꼴: 기간, 여러 날, 목록 번호 옆 날짜, 쉼표 금액, 원 앞 금액, 화면 비율, 해상도. 쉼표 둘인 금액은 돈 표시가 있어야 남는다.
  for(const kept of ['14:00~18:00','12/3, 12/4, 12/5 중에 가능해요','1. 2026-12-03 촬영','견적 1,200,000원','예산 1200000원','2026-12-03 3명','세로 1080*1920, 9:16으로 부탁드려요','12/03/2026 10:00','1. 12/3 14:00\n2. 12/4 15:00'])assert.equal(hideNumbers(kept),kept,kept);
  assert.equal(hideNumbers('견적 1,200,000 맞나요'),'견적 [숫자 가림] 맞나요');
  // 단위가 붙은 세 자리 이하 양은 앞 숫자와 빈칸으로 떨어져 있으면 남기고, 약한 남길 꼴(시각 등)이나 다른 양과 맞닿으면 함께 가린다(남는 숫자가 이어지지 않게).
  assert.equal(hideNumbers('02 3456 789일'),'[숫자 가림] 789일');assert.equal(hideNumbers('010 1234 12:34 567일'),'[숫자 가림] 12:34 [숫자 가림]일');
  // 무작위: 9~16자리 번호를 글자가 아닌 유니코드 기호 · 빈칸 전체(와 줄표로 쓰는 글자)에서 뽑은 사이 글자로 아무 데나 나눠 적어도, 번호의 일곱 자리가 차례대로 남지 않는다.
  // 앞뒤 글이 그대로 남았으면 떼고 잰다(앞 글 「2026-12-03」의 끝 숫자가 번호 숫자와 우연히 이어 보이는 것은 번호가 샌 것이 아니다).
  let seed=20261203;const rnd=n=>{seed=(seed+0x6D2B79F5)|0;let x=Math.imul(seed^(seed>>>15),1|seed);x=(x+Math.imul(x^(x>>>7),61|x))^x;return ((x^(x>>>14))>>>0)%n;};
  const pool=[];for(let c=0x20;c<0x10000;c++){if(c>=0xD800&&c<=0xDFFF)continue;const ch=String.fromCharCode(c);if(!/[\p{L}\p{Nd}]/u.test(ch))pool.push(ch);}
  const common=[...' -.,/:;~*|()[]+_#=·•…‐‑–—―−－﹣～、。\n\r\t',String.fromCharCode(0xa0),String.fromCharCode(0x3000),String.fromCharCode(0x200b),'ㅡ','ㆍ','ー','ᅳ','ㅣ','×','$','₩'];
  const sep=()=>{let s='';for(let i=1+rnd(3);i>0;i--)s+=rnd(2)?common[rnd(common.length)]:pool[rnd(pool.length)];return s;};
  const before=['','연락처는 ','계좌 ','2026-12-03 ','2026. 12. 03\n','14:00 ','290,000원을 보냈어요\n','주문 수량 3\n','(','9:16 '];
  const after=['','이에요','로 보내 주세요','\n290,000원을 보냈어요',' 290,000원','\n14시 이후에 연락 주세요',' 3시에','만 써요','일 거예요',')','원',' 감사합니다','\n2026-12-04',' 3명'];
  const leaked=[];
  for(let n=0;n<3000&&leaked.length<3;n++){
    const len=9+rnd(8),num=Array.from({length:len},()=>rnd(10)).join('');
    let typed='';for(let i=0;i<len;i++){typed+=num[i];if(i<len-1&&rnd(3)===0)typed+=sep();}
    const head=before[rnd(before.length)],tail=after[rnd(after.length)],input=head+typed+tail;
    let core=hideNumbers(input);if(core.startsWith(head))core=core.slice(head.length);if(tail&&core.endsWith(tail))core=core.slice(0,-tail.length);
    const flat=core.replace(/\D/g,'');
    for(let s=0;s+7<=len;s++)if(flat.includes(num.slice(s,s+7))){leaked.push(input);break;}
  }
  assert.deepEqual(leaked,[]);
});

test('다섯째 서버 검수 GA1 · GA4 · GA5 · GA6 · GA7: 남길 꼴끼리 기호로 이은 번호는 가리고, 번호 뒤 줄의 시각 · 날짜 뒤 금액 · 소수점 금액은 남긴다',()=>{
  // GA1: 월/일 꼴을 점 · 빗금 · 줄표로 이어 적은 번호. 둘을 물결 · 줄표로 이은 기간과 쉼표 목록만 남길 꼴 사슬로 본다.
  for(const id of ['환불 계좌 01.23.04.05.06.07입니다','01/23/04/05/06/07','01.23-04.05-06.07','01.23.04.05','14:00~15:00~16:00~17:00'])assert.equal(hideNumbers(id).replace(/\D/g,''),'',id);
  // GA4 · GA7: 괄호를 닫고 줄을 바꾼 뒤의 시각.
  assert.equal(hideNumbers('연락처(010-1234-5678)\n14시 이후에 연락 주세요'),'연락처([숫자 가림])\n14시 이후에 연락 주세요');
  // GA5 · GA6: 날짜 뒤 원 앞 금액, 돈 표시가 붙은 소수점 금액.
  for(const kept of ['2026-12-03 1200000원을 보냈어요','출연료는 $12,000.00입니다.','₩1,200,000.50','12,000.50달러','조회수 1,200,000회','2026-12-03~12-05, 3명','2026-12-03 120만원','2026-12-03 - 14~18시',
    '2026-12-03~2026-12-05 14:00~18:00','12/3,12/4,12/5','50% 290000원','12/3 14:00\n120만원','2026-12-03 1080p','2026-12-03~12-05: 1. 인트로'])assert.equal(hideNumbers(kept),kept,kept);
  // 번호는 가리고 그 옆의 양은 남긴다.
  for(const [whole,shown] of [['010-1234-5678 14~18시','[숫자 가림] 14~18시'],['010-1234-5678 $300','[숫자 가림] $300'],['010-1234-5678, 1. 인트로','[숫자 가림], 1. 인트로'],['0101 234일','[숫자 가림] 234일'],['010-1234-5678 2026년','[숫자 가림] 2026년']])assert.equal(hideNumbers(whole),shown,whole);
  // 양끼리 기호로 맞붙거나 돈 표시를 숫자에 바로 붙인 꼴은 양으로 보지 않는다(무작위 시험에서 찾은 꼴).
  for(const [whole,digits] of [['9:16 1,909₩ 83ㅣ234원','190983234'],['32-079҈ 1+$957、₩392\n7만 써요','3207919573927'],['계좌 86⪷…9⸴$127$067᛭˵3일 거예요','8691270673']]){
    const flat=hideNumbers(whole).replace(/\D/g,'');
    for(let s=0;s+7<=digits.length;s++)assert.ok(!flat.includes(digits.slice(s,s+7)),whole);
  }
});
test('여섯째 서버 검수 GA2 ~ GA6: 단위는 같은 줄의 조사 앞에서만, 줄표를 붙인 날짜 기간은 번호로, 날짜도 덩이의 수에 들고, 날짜 뒤 괄호 시각 · 돈 표시 기간 · 연도가 뒤에 온 날짜는 남긴다',()=>{
  // GA2: 다음 줄 낱말의 첫 글자나 단위처럼 시작하는 낱말은 단위가 아니다.
  for(const [whole,shown] of [['연락처는 12345678\n회신 부탁드립니다.','연락처는 [숫자 가림]\n회신 부탁드립니다.'],['연락처 12345678 원래 번호예요','연락처 [숫자 가림] 원래 번호예요'],
    ['12345678 회의 끝나고 연락 주세요','[숫자 가림] 회의 끝나고 연락 주세요'],['연락처 12345678\n원하시면 전화 주세요','연락처 [숫자 가림]\n원하시면 전화 주세요']])assert.equal(hideNumbers(whole),shown,whole);
  // GA3 · GA4: 줄표를 붙여 이은 꼬리와, 날짜 옆에 떨어져 있어도 함께 세면 일곱 자리가 넘는 숫자.
  assert.equal(hideNumbers('환불 계좌 2026-12-03-01입니다'),'환불 계좌 [숫자 가림]입니다');
  assert.equal(hideNumbers('환불 계좌 2026-12-03 123456입니다'),'환불 계좌 2026-12-03 [숫자 가림]입니다');
  // GA5 · GA6와 단위 뒤 조사 · 어미: 그대로 남는다.
  for(const kept of ['촬영은 2026-12-03(14:00) 시작이에요','예산은 $12,000~$18,000입니다','촬영일은 03. 12. 2026입니다','2026-12-03(14:00~18:00)','2026-12-03(14:00)~2026-12-04(18:00)',
    '₩1,200,000~₩1,800,000','$12,000-$18,000','03.12.2026','03/12/2026','2026-12-03~05','2026-12-03 ~ 12-05','2026-12-03 - 12-05','2026.12.03-12.05',
    '1200000원이에요','1200000원인데요','1200000원짜리','1200000원씩','1200000원입금했어요','1200000원으로','1200000원의 예산','1200000원대','1200000 원','조회수 1200000회','12345678명이','2026-12-03 3컷','1. 2026-12-03 촬영'])assert.equal(hideNumbers(kept),kept,kept);
});
test('일곱째 서버 검수 앞 점검: 날짜 꼴이 옆 날짜나 해상도의 숫자를 먹지 않고, 영문 통화 낱말 앞의 번호는 가리고, 영상 의뢰에 흔한 해상도 · 프레임 · 금액은 남긴다',()=>{
  for(const [whole,shown] of [['12345678 USD 12,000','[숫자 가림] USD 12,000'],['연락처 1234567 KRW 12,000원','연락처 [숫자 가림] KRW 12,000원'],['01.23.04.05.06.07. 1920x1080','[숫자 가림]. 1920x1080'],
    ['연락처 010,123$45,678 입니다','연락처 [숫자 가림] 입니다'],['계좌 110,123$456,789 입니다','계좌 [숫자 가림] 입니다'],['2026-12-03(12:34)5,678','[숫자 가림]'],
    ['이 번호 5551234엔 문자만 주세요','이 번호 [숫자 가림]엔 문자만 주세요'],['2026-12-03 12345','2026-12-03 [숫자 가림]'],['2026-12-03\n123456','2026-12-03\n[숫자 가림]']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of ['12.3. 2026.12.03','03. 12. 2026 03.12.2026','2026-12-03 - 03. 12. 2026','기간: 2026-12-03~12-05. 2026년 마지막 촬영','2026-12-03~05. 14시',
    '조회수 1,200,000회입니다','1,200,000원로 부탁드려요','1200000달러를 보냈어요','1200000원으로 부탁드려요','1200000회입니다',
    '해상도 1920x1080, 30fps로 부탁드려요','16:9 1920x1080 30초','4K 3840x2160 60fps','인스타 1080x1350 유튜브 1920x1080','총 1,200,000원 (VAT 120,000원 별도)',
    '납기 2026-12-20 / 1200만원 / 3편','촬영일 2026-12-10\n1500만원 예산으로 부탁드립니다','1080p 23.976fps로 납품해주세요','1080p 120프레임으로 촬영해주세요','해상도 2160p 4:2:2 10bit로 부탁드립니다',
    '촬영일은 03.12.2026. 2편입니다','촬영 기간 12/03/2026-12/05/2026','예산 1,200,000 KRW 3편','총 1200000원인가요?','조회수가 1200000회인데 더 늘릴 수 있나요','생년월일 03.12.1998',
    '예산 1000000불입니다','12/3 1200만원'])assert.equal(hideNumbers(kept),kept,kept);
  // 기호로 이은 긴 꼴도 글 길이에 비례해 끝난다(앞 판은 이 글에 몇 초가 걸렸다).
  const started=performance.now();hideNumbers('9-'+'1:1,'.repeat(1500));assert.ok(performance.now()-started<1000,'긴 글도 바로 끝낸다');
});
test('일곱째 서버 검수 GA2 ~ GA7: 닫는 괄호 없는 괄호 속 시각, 낱말 첫 글자를 단위로 읽은 양, 비율 꼴 사이의 번호, 원으로 시작하는 낱말 앞의 번호는 가리고, 곱하기가 붙은 날짜와 구분자 뒤를 띄운 날짜는 남긴다',()=>{
  for(const [whole,shown] of [['연락처 2026-12-03(12:34입니다','연락처 [숫자 가림]입니다'],['연락처 2026-12-03(12:34~13:45입니다','연락처 [숫자 가림]입니다'],
    ['연락처 12:34 567.890확인 부탁드립니다','연락처 12:34 [숫자 가림]확인 부탁드립니다'],['연락처 12:34 56.78확인','연락처 12:34 [숫자 가림]확인'],['연락처 12:34 567확인','연락처 12:34 [숫자 가림]확인'],
    ['연락처 12:34 567~890프레임','연락처 12:34 [숫자 가림]프레임'],['연락처 12:34 5678만원','연락처 12:34 [숫자 가림]만원'],['연락처 12:34 567.890시간','연락처 12:34 [숫자 가림]시간'],
    ['연락처 02 3:4 5:9 4:2:2입니다','연락처 [숫자 가림] 3:4 5:9 [숫자 가림]입니다'],['연락처 12345678 원인을 확인해 주세요','연락처 [숫자 가림] 원인을 확인해 주세요'],
    ['연락처 12345678 원가 계산','연락처 [숫자 가림] 원가 계산'],['12345678 원로님','[숫자 가림] 원로님'],['연락처 12345678 원대한 계획','연락처 [숫자 가림] 원대한 계획'],
    ['1200000원로 부탁드려요','[숫자 가림]원로 부탁드려요']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of ['촬영일 03.12.2026 × 2회 진행합니다','촬영일 03.12.2026x2회','03/ 12/ 2026','03- 12- 2026','촬영일은 03/ 12/ 2026입니다','2026-12-03(14:00~18:00)',
    '2026-12-03(12:34)입니다','1080p 100~120프레임','1080p 29.97fps','2026-12-03 1.5배속','예산 1200000원대예요','1200000원인지 확인 부탁드려요','예산 1200000원예요',
    '4:2:2 10bit로 부탁드립니다','4K 4:2:2 10bit 23.976fps','연락처 12:34 567시간'])assert.equal(hideNumbers(kept),kept,kept);
});

test('여덟째 서버 검수 앞 점검: 괄호 속 시각 뒤 말, 원 뒤 이다의 활용, 영상 단위와 초당 프레임은 남기고, 쉼표 금액 · 띄어 쓴 단위 · 대 · 일 · 불로 시작하는 낱말 앞의 번호는 가린다',()=>{
  for(const [whole,shown] of [['연락처 123,456,789 원인을 확인해 주세요','연락처 [숫자 가림] 원인을 확인해 주세요'],['연락처 5,551,234엔 문자만 주세요','연락처 [숫자 가림]엔 문자만 주세요'],
    ['연락처 1,234,567 회신 부탁드립니다','연락처 [숫자 가림] 회신 부탁드립니다'],['연락처 12:34 567 부탁드립니다','연락처 12:34 [숫자 가림] 부탁드립니다'],
    ['연락처 12:34 567 개인번호','연락처 12:34 [숫자 가림] 개인번호'],['연락처 12:34 567평가 부탁','연락처 12:34 [숫자 가림]평가 부탁'],['연락처 12/3 456-789 부탁','연락처 12/3 [숫자 가림] 부탁'],
    ['연락처 03.12.2026x456789','연락처 [숫자 가림]x456789'],['연락처 5551234 원대리님','연락처 [숫자 가림] 원대리님'],['연락처 5551234 불만 접수','연락처 [숫자 가림] 불만 접수'],
    ['계좌 12345678 불일치합니다','계좌 [숫자 가림] 불일치합니다'],['My number is 5551234 like I said','My number is [숫자 가림] like I said'],
    ["call 12345678 won't change","call [숫자 가림] won't change"]])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of ['촬영은 2026-12-20(14:00 ~ 18:00)에 가능합니다','납기는 2026-12-20(18:00까지)로 부탁드립니다','미팅 2026-12-20(14:00 예정) 괜찮으세요?',
    '견적이 1500000원인 걸로 아는데 맞나요?','예산이 1200000원인 경우 어디까지 가능한가요?','1500000원하고 부가세 별도인가요','1200000원일까요?','500불만 주세요',
    '16:9 23.976p로 납품 부탁드립니다','16:9 1080i 방송 납품','12/20 100석 규모 행사 촬영','12/20 1000장 납품','촬영 12/24 1500컷 분량','1920x1080 5600K로 맞춰주세요',
    '12/20 1000자예요','12/20 14:00 120프레임의 영상','2026-12-20 1000부 인쇄','12/5까지 선금 1800000원인 걸로 압니다'])assert.equal(hideNumbers(kept),kept,kept);
});
test('여덟째 서버 검수 GA2 ~ GA13: 낱말 첫머리의 프레임, 곱하기 뒤 단위 없는 숫자, 월이 없는 날짜, 짝이 다른 괄호, 원만한 앞의 번호는 가리고, 긴 괄호 속 일정 · 색 표본 비율 · 띄어 쓴 셈 단위 뒤 입니다 · 랑 · 곱하기 뒤 수량 · 기간 뒤 날짜는 남긴다',()=>{
  for(const [whole,shown] of [
    // GA2 · GA10: 초당 프레임의 프레임도 낱말 첫머리면 단위가 아니다.
    ['연락처 02:34 56.789 프레임워크 문의','연락처 02:34 [숫자 가림] 프레임워크 문의'],['연락처 02:34 56.789프레임워크','연락처 02:34 [숫자 가림]프레임워크'],
    // GA3: 연도가 뒤에 온 날짜 뒤 곱하기에 단위 없는 숫자(내선)가 오면 날짜가 아니다.
    ['연락처 03.12.2026 x123','연락처 [숫자 가림] x123'],['연락처 03/12/2026 × 4567','연락처 [숫자 가림]'],
    // GA4: 연도가 뒤에 온 날짜는 앞 두 칸 가운데 하나가 월이어야 한다.
    ['연락처 22- 15- 2026','연락처 [숫자 가림]'],['연락처 22/15/2026','연락처 [숫자 가림]'],['연락처 31.13.2026','연락처 [숫자 가림]'],
    // GA9: 괄호는 같은 짝으로 닫혀야 닫힌 것이다.
    ['연락처 2026-12-03(12:34]입니다','연락처 [숫자 가림]]입니다'],['연락처 2026-12-03[12:34)입니다','연락처 [숫자 가림])입니다'],
    // GA12: 원 뒤의 만이 원만하다의 첫머리면 금액이 아니다.
    ['연락처 12345678 원만한 해결을 위해','연락처 [숫자 가림] 원만한 해결을 위해'],['연락처 12345678 원만히 해결해 주세요','연락처 [숫자 가림] 원만히 해결해 주세요'],
    ['12345678원만한 해결','[숫자 가림]원만한 해결']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // GA5: 괄호 속 말이 길어도 같은 줄에서 숫자 없이 닫히면 닫힌 것이다.
    '촬영은 2026-12-20(14:00 현장 도착 후 로비에서 담당자에게 연락하시면 촬영 장소로 안내해 드립니다)입니다.',
    '촬영은 2026-12-20(14:00 ~ 18:00, 현장 도착 후 로비에서 담당자에게 연락하시면 촬영 장소로 안내해 드립니다)입니다.','2026-12-03[14:00]','2026-12-03（14:00）','2026-12-03(14:00）',
    // GA6: 색 표본 비율은 번호 숫자나 다른 약한 꼴과 섞이지 않으면 남는다.
    '해상도 2160p 4:2:2 / 4:2:0 중 어떤 형식으로 납품하나요?','2160p 4:2:2/4:2:0로 부탁드려요','2160p ProRes 4:4:4:4 마스터',
    // GA7 · GA8: 띄어 쓴 셈 단위 뒤의 입니다 · 예요, 받침 없는 단위 뒤의 랑.
    '총 조회수는 1,200,000 회입니다.','누적 1,234,567 건이에요','12/20 1000자랑 2000자 두 버전 부탁드립니다','12/20 300컷이랑 500컷',
    // GA11: 곱하기 뒤 숫자에 단위가 붙으면 날짜다.
    '촬영일 03.12.2026 × 480장 납품','촬영일 03.12.2026 x 3컷',
    // GA13: 기간 꼬리는 뒤에 이어진 날짜의 숫자를 먹지 않는다.
    '2026-12-03 - 03/ 12/ 2026','2026-12-03 ~ 03-12-2026','2026-12-03 - 12/ 03/ 2026',
    // 고친 꼴 옆의 흔한 글은 그대로다.
    '22-12-2026','12-22-2026','1200000원만 보내 주세요','예산 1200000원만으로 가능할까요','1080p 23.976프레임으로 촬영','1080p 23.976 프레임'])assert.equal(hideNumbers(kept),kept,kept);
  // 곱하기 뒤 한두 자리 배수와 쉼표 금액은 앞 판처럼 날짜를 남긴다. 곱하기 뒤 네 자리 넘는 수는 앞 판처럼 날짜와 함께 가리고, 곱하기 뒤 숫자는 앞 판처럼 양으로 가르지 않아 시각 옆 양도 가린다.
  // 색 표본 비율은 강한 꼴하고만 있을 때 남고, 약한 꼴 · 양 옆이나 색 표본 비율만 일곱 자리가 넘으면 앞 판처럼 가린다. 모음 뒤 랑 · 나는 두 양을 이을 때만 조사다.
  for(const [whole,shown] of [['촬영일 03.12.2026 × 2','촬영일 03.12.2026 × 2'],['23-01-2026 × 290,000 KRW','23-01-2026 × 290,000 KRW'],['촬영일 03.12.2026 × 1500장','촬영일 [숫자 가림]장'],
    ['연락처 12:34 × 567명','연락처 12:34 × [숫자 가림]명'],['번호 1/5 × 334115원 확인','번호 1/5 × [숫자 가림]원 확인'],
    ['해상도 16:9 4:2:2 10bit','해상도 16:9 [숫자 가림] 10bit'],['연락처 3:4 5:9 4:2:2','연락처 3:4 5:9 [숫자 가림]'],['연락처 4:2:2 4:2:0 4:4:4','연락처 [숫자 가림]'],
    ['연락처 4:4:4 937~58 월','연락처 [숫자 가림] 937~58 월'],['연락처 4:2:2, 867738불만','연락처 [숫자 가림]불만'],['연락처 4:4:4\n3191 유로','연락처 [숫자 가림] 유로'],['계좌 4:2:2 1234567명이에요','계좌 [숫자 가림]명이에요'],
    ['연락처 12:34 567시나리오','연락처 12:34 [숫자 가림]시나리오'],['연락처 12:34 567자랑스럽게','연락처 12:34 [숫자 가림]자랑스럽게'],['연락처 03.12.2026 x123번','연락처 [숫자 가림] x123번'],['12/20 1000자나 2000자','12/20 1000자나 2000자']])assert.equal(hideNumbers(whole),shown,whole);
});
test('여덟째 서버 검수 GA2 ~ GA13 무작위: 날짜 · 시각 · 괄호 · 곱하기 · 단위의 경계를 여러 꼴로 바꿔 적어도 번호는 가리고 흔한 날짜 · 수량은 남긴다',()=>{
  let seed=20261204;const rnd=n=>{seed=(seed+0x6D2B79F5)|0;let x=Math.imul(seed^(seed>>>15),1|seed);x=(x+Math.imul(x^(x>>>7),61|x))^x;return ((x^(x>>>14))>>>0)%n;};
  const pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join('');
  const words='현장 도착 후 로비에서 담당자에게 연락하시면 촬영 장소로 안내해 드립니다';
  const leaked=[],lost=[];
  for(let n=0;n<3000;n++){
    const m=1+rnd(12),d=1+rnd(28),y=pick(['2025','2026','2027']),sep=pick(['-','/','.']),sp=pick(['',' ']),hh=two(rnd(24)),mm=pick(['00','15','30','45']);
    const late=rnd(2)?`${two(d)}${sep}${sp}${two(m)}${sep}${sp}${y}`:`${two(m)}${sep}${sp}${two(d)}${sep}${sp}${y}`;
    // 남길 글: 곱하기 뒤 수량, 긴 괄호 속 일정, 기간 뒤 날짜, 색 표본 비율, 띄어 쓴 셈 단위 뒤 이다, 받침에 맞는 이음 조사.
    const kept=pick([
      ()=>`촬영일 ${late} ${pick(['×','x','*'])} ${1+rnd(999)}${pick(['장','회','컷','명','부'])} 납품`,
      ()=>`촬영은 2026-${two(m)}-${two(d)}(${hh}:${mm} ${words.slice(0,8+rnd(30))})입니다`,
      ()=>`2026-${two(m)}-${two(d)} ${pick(['~','-'])} ${late}`,
      ()=>`해상도 ${pick(['1080p','2160p','3840x2160'])} ${pick(['4:2:2','4:2:0','4:4:4'])}${pick([' / ','/',', '])}${pick(['4:2:2','4:2:0','4:4:4'])}`,
      ()=>`누적 ${1+rnd(9)},${digits(3)},${digits(3)} ${pick(['회','건'])}${pick(['입니다','예요','였어요'])}`,
      ()=>`${m}/${d} ${pick(['1000','1500','2000'])}${pick(['자랑','장이랑','컷이랑','자나'])} 2000자`,
    ])();
    if(hideNumbers(kept)!==kept)lost.push(kept);
    // 가릴 번호: 월이 없는 날짜 꼴, 짝이 다른 괄호, 낱말 첫머리의 프레임, 곱하기 뒤 단위 없는 내선(영문 x 뒤 세 자리 넘는 수, 곱하기 기호 뒤 네 자리 수), 원만한 앞의 번호.
    const a=13+rnd(19),b=13+rnd(19),secret=pick([
      ()=>[`연락처 ${a}${sep}${sp}${b}${sep}${sp}${y}`,`${a}${b}${y}`],
      ()=>[`연락처 ${y}-${two(m)}-${two(d)}(${hh}:${mm}${pick([']','］'])}입니다`,`${y}${two(m)}${two(d)}${hh}${mm}`],
      ()=>{const x=digits(2),z=digits(3);return [`연락처 ${hh}:${mm} ${x}.${z}${pick([' ',''])}프레임워크 문의`,`${hh}${mm}${x}${z}`];},
      ()=>{const letter=rnd(2),ext=digits(letter?3+rnd(2):4);return [`연락처 ${late} ${letter?pick(['x','X']):pick(['×','*'])}${pick(['',' '])}${ext}`,`${late.replace(/\D/g,'')}${ext}`];},
      ()=>{const num=digits(8);return [`연락처 ${num} 원만${pick(['한','히','하게'])} 해결 부탁드립니다`,num];},
    ])();
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let s=0;s+7<=secret[1].length;s++)if(flat.includes(secret[1].slice(s,s+7))){leaked.push(secret[0]);break;}
  }
  assert.deepEqual(lost.slice(0,5),[]);assert.deepEqual(leaked.slice(0,5),[]);
});
test('아홉째 서버 검수 GA1 ~ GA6: 맨 숫자로 돌린 색 표본 비율 · 쉼표 금액이 아닌 쉼표 · 영문 x 뒤 「개인」 · 양을 잇지 않는 「시나」 앞의 번호는 가리고, 띄어 쓴 프레임 · 곱하기 뒤 띄어 쓴 셈과 영문 셈은 남긴다',()=>{
  for(const [whole,shown] of [
    // GA1: 맨 숫자로 돌린 색 표본 비율은 단위가 붙어도 양이 되지 않는다.
    ['계좌 12:34:56 4:2:2번으로 보내 주세요','계좌 12:34:56 [숫자 가림]번으로 보내 주세요'],
    // GA2: 곱하기 뒤 쉼표는 쉼표 금액 꼴일 때만 날짜를 남긴다.
    ['연락처 03.12.2026 x480,12','연락처 [숫자 가림] x480,12'],
    // GA3: 곱하기 뒤 네 자리 넘는 수는 앞 판처럼 셈으로 보지 않고, 영문 x 뒤 세 자리 수는 셈 단위를 바로 붙여야 셈이다(개인 · 부탁 · 대면 · 회의는 내선 번호 뒤의 낱말).
    ['연락처 03.12.2026 x1080개인 연락처','연락처 [숫자 가림] x1080개인 연락처'],['연락처 03.12.2026 x1080 개인 연락처','연락처 [숫자 가림] x1080 개인 연락처'],
    ['연락처 03.12.2026 x 1234 부가세 별도','연락처 [숫자 가림] x 1234 부가세 별도'],['촬영일 03.12.2026 x 1500장이면 얼마예요','촬영일 [숫자 가림] x 1500장이면 얼마예요'],
    ['연락처 03.12.2026 x123 부탁드려요','연락처 [숫자 가림] x123 부탁드려요'],['연락처 03.12.2026 x123 대면 미팅','연락처 [숫자 가림] x123 대면 미팅'],['연락처 03.12.2026 x123개인 연락처','연락처 [숫자 가림] x123개인 연락처'],
    ['연락처 03.12.2026 x123 회의 중이면 문자 주세요','연락처 [숫자 가림] x123 회의 중이면 문자 주세요'],['연락처 03.12.2026 x123 매일 가능','연락처 [숫자 가림] x123 매일 가능'],
    // GA4: 랑 · 나는 뒤에 숫자와 같은 단위가 이어질 때만 두 양을 잇는다.
    ['연락처 12:34:56 789시나 010-0000-0000','연락처 12:34:56 [숫자 가림]시나 [숫자 가림]'],['연락처 12:34 567자랑 010-0000-0000','연락처 12:34 [숫자 가림]자랑 [숫자 가림]']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // GA5: 띄어 쓴 프레임 뒤의 격조사는 받는다.
    '1080p 23.976 프레임으로 촬영 부탁드립니다','1080p 23.976 프레임을 기준으로',
    // GA6: 곱하기 뒤 띄어 쓴 셈 단위의 격조사와 영문 셈 낱말.
    '촬영일 03.12.2026 × 250 장을 기준으로 견적 부탁드립니다','촬영일 03.12.2026 × 250 people','촬영일 03.12.2026 × 300부 인쇄','촬영일 03.12.2026 × 250 컷이 필요해요',
    // 곱하기 기호 뒤 세 자리 셈은 뒤에 이다 활용 · 어미 · 조사가 와도 앞 판처럼 날짜를 남긴다.
    '촬영일 03.12.2026 × 250장인데 가능할까요','촬영일 03.12.2026 × 250장이면 얼마예요','촬영일 03.12.2026 × 250개면 얼마','촬영일 03.12.2026 × 250장요','촬영일 03.12.2026 × 250장인 경우',
    '촬영일 03.12.2026 × 250장에는 얼마','촬영일 03.12.2026 × 250장만으로 될까요','촬영일 03.12.2026 × 250개라서요',
    '12/20 1000자나 2,000자','23-01-2026 × 290,000 KRW'])assert.equal(hideNumbers(kept),kept,kept);
  let seed=1204,leaked=[],lost=[];const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;},pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join(''),nonSize=()=>{let v;do v=String(100+rnd(900));while(['480','540','576','600','640','720','768','800'].includes(v));return v;};
  for(let n=0;n<2000;n++){
    const late=`${two(1+rnd(12))}.${two(1+rnd(28))}.${pick(['2025','2026','2027'])}`,hh=two(rnd(24)),mm=two(rnd(60)),ss=two(rnd(60)),c=pick(['4:2:2','4:2:0','4:4:4']),q=digits(3);
    const secret=pick([[`계좌 ${hh}:${mm}:${ss} ${c}${pick(['번으로','장','회'])} 보내 주세요`,`${hh}${mm}${ss}${c.replace(/:/g,'')}`],
      [`연락처 ${late} x${q},${digits(2)}`,late.replace(/\D/g,'')+q],[`연락처 ${late} x${digits(4)}${pick(['개인',' 개인','명인','장인','장',' 장을',' 부가세'])} 연락처`,late.replace(/\D/g,'')],[`연락처 ${late} x${digits(3)} ${pick(['부탁드려요','대면 미팅','주세요','연락 주세요','회의 중','매일 가능','주의 바랍니다','강의 문의'])}`,late.replace(/\D/g,'')],
      [`연락처 ${hh}:${mm}:${ss} ${q}${pick(['시나','자나','자랑'])} 010-${digits(4)}-${digits(4)}`,`${hh}${mm}${ss}${q}`]]);
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let i=0;i+7<=secret[1].length;i++)if(flat.includes(secret[1].slice(i,i+7))){leaked.push(secret[0]);break;}
    const kept=pick([`1080p ${pick(['23.976','29.970','47.952'])} 프레임${pick(['으로','을','이','의'])} 부탁드립니다`,`촬영일 ${late} × ${nonSize()}${pick(['',' '])}${pick(['장을','컷이','명의','회를','장인데','개면','장이면','장요','장인 경우','개라서'])} 기준으로`,`촬영일 ${late} × ${nonSize()} ${pick(['people','photos','clips','copies'])}`]);
    if(hideNumbers(kept)!==kept)lost.push(kept);
  }
  assert.deepEqual(leaked.slice(0,5),[]);assert.deepEqual(lost.slice(0,5),[]);
});
test('열째 서버 검수 GA1 ~ GA10: 영문 x 뒤 「개인 상황」 · 메일 주소 · 단위 없는 쉼표 수, 날짜 꼴과 이은 랑 · 나, 프레임가이드 앞의 번호는 가리고, 띄어 쓴 둘째 양 · 곱하기 기호 뒤 셈 · 영문 반응 수는 남긴다',()=>{
  for(const [whole,shown] of [
    // GA1 · GA8: 영문 x 뒤 세 자리 수는 셈 단위를 바로 붙여야 셈이다(곱하기 기호 뒤 「개인 경우」는 셈).
    ['연락처 03.12.2026 x123 개인 상황상 문자로 부탁드립니다','연락처 [숫자 가림] x123 개인 상황상 문자로 부탁드립니다'],['연락처 03.12.2026 x123 개인 번호','연락처 [숫자 가림] x123 개인 번호'],
    // GA2 · GA9: 랑 · 나 뒤의 날짜 꼴은 둘째 양으로 잇지 않는다(앞 판처럼 가린다).
    ['연락처 12:34:56 789자나 2026-12-03자 견적서에 있는 번호로 연락 주세요','연락처 12:34:56 [숫자 가림]자나 2026-12-03자 견적서에 있는 번호로 연락 주세요'],
    // GA3: 프레임가이드의 프레임은 낱말의 첫머리다.
    ['연락처 12:34 56.789 프레임가이드도 보내 주세요','연락처 12:34 [숫자 가림] 프레임가이드도 보내 주세요'],['연락처 12:34 56.789프레임가이드도 보내 주세요','연락처 12:34 [숫자 가림]프레임가이드도 보내 주세요'],
    // GA4: 메일 주소의 photos는 셈 낱말이 아니다.
    ['Contact 03.12.2026 x123 photos@example.com','Contact [숫자 가림] x123 photos@example.com'],['Contact 03.12.2026 x123 views.example.com','Contact [숫자 가림] x123 views.example.com'],
    // GA7: 영문 x 뒤 단위 없는 쉼표 수는 내선 번호처럼 보고 날짜를 남기지 않는다.
    ['연락처 03.12.2026 x480,123.456','연락처 [숫자 가림] x[숫자 가림]'],['연락처 03.12.2026 x480,123.45','연락처 [숫자 가림] x480,123.45'],['연락처 03.12.2026 x290,123.456','연락처 [숫자 가림] x[숫자 가림]']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // GA5: 둘째 양의 숫자와 단위 사이에 빈칸 하나는 둘 수 있다.
    '12/20 1000자나 2000 자 정도로 부탁드립니다','12/20 1000자랑 2000 자',
    // GA6: 곱하기 기호 뒤 세 자리 셈은 뒤에 조사가 겹쳐도 남고, 강한 꼴하고만 쓴 초당 프레임 뒤 겹친 조사도 남는다.
    '촬영일 03.12.2026 × 250 장씩만 부탁드려요','촬영일 03.12.2026 × 250장만이 가능','촬영일 03.12.2026 × 250개나 필요해요','촬영일 03.12.2026 × 250개랑 300개','촬영일 03.12.2026 × 250개인 경우',
    '촬영일 03.12.2026 × 250장에서는','촬영일 03.12.2026 × 250장에는요','1080p 23.976 프레임에서는','1080p 23.976프레임으로요',
    // GA10: 영문 반응 수(views · likes …).
    '촬영일 03.12.2026 × 250 views','촬영일 03.12.2026 × 250 likes','촬영일 03.12.2026 × 250 views/likes','촬영일 03.12.2026 × 250 followers.','23-01-2026 × 290,000.50 KRW'])assert.equal(hideNumbers(kept),kept,kept);
  let seed=1210,leaked=[],lost=[];const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;},pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join(''),nonSize=()=>{let v;do v=String(100+rnd(900));while(['480','540','576','600','640','720','768','800'].includes(v));return v;};
  for(let n=0;n<2000;n++){
    // 흔한 초당 프레임 값(23.976 · 24.000 …)은 앞에 시각이 있어도 앞 판처럼 프레임 뒤를 보지 않으므로 「프레임워크」 앞 번호의 소수로 쓰지 않는다(설계 검토).
    const late=`${two(1+rnd(12))}.${two(1+rnd(28))}.${pick(['2025','2026','2027'])}`,hh=two(rnd(24)),mm=two(rnd(60)),ss=two(rnd(60)),q=String(100+rnd(900)),q2=String(300+rnd(700)),ff=two(rnd(100)),fff=(v=>['23.976','29.970','47.952','59.940','24.000','25.000','30.000','48.000','50.000','60.000'].includes(`${ff}.${v}`)?String((+v+1)%1000).padStart(3,'0'):v)(digits(3)),lateDigits=late.replace(/\D/g,'');
    const secret=pick([[`연락처 ${late} x${q}${pick(['',' '])}개인 ${pick(['상황상','번호','사정으로','정보'])} 문자 주세요`,lateDigits],
      [`연락처 ${hh}:${mm}:${ss} ${q2}${pick(['자나','자랑','시나'])} ${pick(['2026-12-03','2026. 12. 3','12/3'])}자 견적서`,`${hh}${mm}${ss}${q2}`],
      [`연락처 ${hh}:${mm} ${ff}.${fff}${pick(['',' '])}프레임${pick(['가이드','워크','레이트표'])}도 보내 주세요`,`${hh}${mm}${ff}${fff}`],
      [`Contact ${late} x${q} ${pick(['photos','views','clips','likes'])}${pick(['@example.com','.example.com','-team'])}`,lateDigits],
      [`연락처 ${late} x${pick(['480','540','576','600','640','720','768','800'])},${digits(3)}${pick(['','.45','.456'])}`,lateDigits],[`연락처 ${late} x${q},${digits(3)}.${digits(3)}`,lateDigits]]);
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let i=0;i+7<=secret[1].length;i++)if(flat.includes(secret[1].slice(i,i+7))){leaked.push(secret[0]);break;}
    const kept=pick([`${pick(['12/20','2026-12-20'])} ${100+rnd(9900)}자${pick(['나','랑'])} ${100+rnd(9900)}${pick(['',' '])}자 정도로`,
      `촬영일 ${late} × ${nonSize()}${pick(['',' '])}${pick(['장씩만','장만이','개나','개랑','장씩이요','장에서는','개인 경우','장까지만','장에는요'])} 부탁드려요`,
      `촬영일 ${late} × ${nonSize()} ${pick(['views','likes','views/likes','followers','comments','photos.'])}`]);
    if(hideNumbers(kept)!==kept)lost.push(kept);
  }
  assert.deepEqual(leaked.slice(0,5),[]);assert.deepEqual(lost.slice(0,5),[]);
});
test('열한째 서버 검수 GA1 ~ GA12: 영문 x 뒤 내선 번호와 긴 둘째 숫자 앞의 번호는 가리고, 곱하기 뒤 단위 붙은 쉼표 금액 · 곱하기 기호 뒤 셈 · 쉼표 금액으로 적은 둘째 양 · 강한 꼴 옆 프레임 뒤 겹친 조사는 남긴다',()=>{
  for(const [whole,shown] of [
    // GA1 · GA12: 랑 · 나 뒤 둘째 양은 네 자리 이하 숫자이고, 같은 단위 뒤에 낱말을 닫는 말이 와야 한다.
    ['연락처 12:34:56 789시나 01000000000 시안 확인 후 연락 주세요','연락처 12:34:56 [숫자 가림]시나 [숫자 가림] 시안 확인 후 연락 주세요'],
    ['연락처 12:34:56 789시나 0100 시안 확인 후 연락 주세요','연락처 12:34:56 [숫자 가림]시나 0100 시안 확인 후 연락 주세요'],
    // GA2 · GA3 · GA4 · GA9 · GA11: 영문 x 뒤 세 자리 수는 셈 단위를 바로 붙여야 셈이고, 아니면 내선 번호로 보고 날짜까지 가린다.
    ['Contact 03.12.2026 x123 views+sales@example.com','Contact [숫자 가림] x123 views+sales@example.com'],['Contact 03.12.2026 x123 photos+sales@example.com','Contact [숫자 가림] x123 photos+sales@example.com'],
    ['연락처 03.12.2026 x123 개나 고양이 사료 광고 문의드립니다','연락처 [숫자 가림] x123 개나 고양이 사료 광고 문의드립니다'],
    ['기존 번호는 03.12.2026 x123 차이나요? 새 번호로 변경 부탁드려요','기존 번호는 [숫자 가림] x123 차이나요? 새 번호로 변경 부탁드려요'],
    ['연락처 03.12.2026 x123 개인 거래라 문자만 부탁드려요','연락처 [숫자 가림] x123 개인 거래라 문자만 부탁드려요'],
    ['연락처 03.12.2026 x123회의 중이면 문자 주세요','연락처 [숫자 가림] x123회의 중이면 문자 주세요'],['연락처 03.12.2026 X 123명의 변경','연락처 [숫자 가림] X 123명의 변경'],
    // GA10: 영문 x 뒤 쉼표 수는 돈이나 셈 단위가 붙어야 금액이다.
    ['연락처 03.12.2026 x290,123번으로 문자 주세요','연락처 [숫자 가림] x290,123번으로 문자 주세요'],
    // 해상도 값인 세 자리 수 뒤에 셈 단위가 바로 붙지 않으면 앞 판처럼 날짜로 보지 않는다.
    ['번호 25.12.2026 × 540','번호 [숫자 가림]'],['계좌 06.05.2026 × 720 - 000)0000 호출 부탁드립니다','계좌 [숫자 가림] 호출 부탁드립니다']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // GA5: 곱하기 뒤 돈 단위가 붙은 쉼표 금액은 해상도 값으로 시작해도 금액이다.
    '회차별 촬영비 03.12.2026 × 720,000원, 04.12.2026 × 720,000원','촬영일 03.12.2026 x480,000원',
    // GA6: 쉼표 금액으로 적은 둘째 양.
    '12/20 1000자나 2,000자 중 선택해 주세요','2026-12-20 1000자랑 1,500자',
    // GA7: 강한 꼴하고만 쓴 초당 프레임은 앞 판처럼 프레임 뒤를 보지 않는다.
    '1080p 23.976 프레임뿐만 아니라 29.970fps도 지원해요','2160p 59.940 프레임과도 맞춰 주세요',
    // GA8: 곱하기 기호 뒤 세 자리 셈은 앞 판처럼 뒤 말과 상관없이 날짜를 남긴다(해상도 값이면 앞 판처럼 셈 단위를 바로 붙여야 셈이다).
    '촬영일 03.12.2026 × 250개인 상황에서 견적 부탁드립니다','촬영일 03.12.2026 × 480장을 부탁드려요',
    // 영문 x 뒤에 셈 단위를 바로 붙인 수량.
    '촬영일 03.12.2026x250장 납품','촬영일 03.12.2026 x250장을 부탁드려요','촬영일 03.12.2026 X 120컷씩 나눠서','납기 14.08.2025 x 811만원','03.06.2026 x 300자 분량'])assert.equal(hideNumbers(kept),kept,kept);
  let seed=1211,leaked=[],lost=[];const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;},pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join(''),nonSize=()=>{let v;do v=String(100+rnd(900));while(['480','540','576','600','640','720','768','800'].includes(v));return v;};
  for(let n=0;n<2000;n++){
    const late=`${two(1+rnd(12))}.${two(1+rnd(28))}.${pick(['2025','2026','2027'])}`,hh=two(rnd(24)),mm=two(rnd(60)),ss=two(rnd(60)),q=String(100+rnd(900)),q2=String(300+rnd(700)),lateDigits=late.replace(/\D/g,''),x=pick(['x','X']),gap=()=>pick(['',' ']);
    const secret=pick([[`연락처 ${hh}:${mm}:${ss} ${q2}${pick(['시나','자나','자랑'])} 0${digits(pick([7,9,10]))} ${pick(['시안','자료','시간표','자 확인'])} 확인 후 연락 주세요`,`${hh}${mm}${ss}${q2}`],
      [`Contact ${late} ${x}${gap()}${q} ${pick(['views','photos','likes','clips'])}+${pick(['sales','team'])}@example.com`,lateDigits],
      [`연락처 ${late} ${x}${gap()}${q}${gap()}${pick(['개나 고양이','차이나요?','개인 거래라','개인 사정상','회의 중이면','명의 변경','건의 사항','편이 좋아요','부도 처리'])} 문자 주세요`,lateDigits],
      [`연락처 ${late} ${x}${q},${digits(3)}${pick(['번으로','호로',' 번'])} 문자 주세요`,lateDigits]]);
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let i=0;i+7<=secret[1].length;i++)if(flat.includes(secret[1].slice(i,i+7))){leaked.push(secret[0]);break;}
    const kept=pick([`회차별 촬영비 ${late} ${pick(['×','x','X','*'])}${gap()}${pick(['720,000원','480,000원,','1,200,000원이에요','290,000.50원','290,000.50 KRW','1,200,000 KRW'])}`,
      `${pick(['12/20','2026-12-20','12/3'])} ${100+rnd(9900)}자${pick(['나','랑'])} ${pick(['2,000','1,500','3,000','10,000'])}자 ${pick(['중','정도로','안팎으로','두 버전'])} 부탁드립니다`,
      `${pick(['1080p','2160p','3840x2160','1920x1080'])} ${pick(['23.976','29.970','59.940','47.952'])}${gap()}프레임${pick(['뿐만 아니라','과도 맞춰 주세요','까지만 부탁드려요','처럼요','이라서요','조차 괜찮아요'])}`,
      `촬영일 ${late} ${pick(['×','*'])} ${nonSize()}${gap()}${pick(['개인 상황에서','장씩만','개나 필요해요','장인데요','명이 와요','부도 인쇄','개의 컷'])} 견적 부탁드립니다`,
      `촬영일 ${late}${gap()}${x}${gap()}${nonSize()}${pick(['장','컷','명','권'])}${pick(['',' 납품','을 부탁드려요','씩 나눠서','까지 가능할까요','으로 부탁해요'])}`]);
    if(hideNumbers(kept)!==kept)lost.push(kept);
  }
  assert.deepEqual(leaked.slice(0,5),[]);assert.deepEqual(lost.slice(0,5),[]);
});

test('숫자 가림 구조 설계 검토(12-04): 날짜하고만 쓴 색 표본 비율 · 영문 x 뒤 단위 없는 쉼표 수 · 이다의 일 · 0으로 시작하는 양 앞의 번호는 가리고, 쉼표 금액 뒤 원만해도 · 흔한 초당 프레임 값 · 곱하기 뒤 셈의 이다 활용 · 셋째 양은 남긴다',()=>{
  for(const [whole,shown] of [
    // 색 표본 비율은 덩이에 해상도가 있을 때만 강한 꼴이다.
    ['연락처 07.21.2006 4:2:2 4:2:0','연락처 07.21.2006 [숫자 가림]'],
    // 영문 x 뒤 쉼표 수는 돈이나 셈 단위가 붙어야 셈이고, 이다의 일로도 읽히는 일은 셈 단위가 아니다.
    ['연락처 03.12.2026 x12,345번으로 문자 주세요','연락처 [숫자 가림] x12,345번으로 문자 주세요'],['연락처 03.12.2026 x123일 때 연락 주세요','연락처 [숫자 가림] x123일 때 연락 주세요'],
    // 랑 · 나는 0으로 시작하는 양을 잇지 않는다.
    ['연락처 12:34 567자랑 0123자','연락처 12:34 [숫자 가림]자랑 0123자'],['연락처 12/20 0567자랑 1234자','연락처 12/20 [숫자 가림]자랑 1234자']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // 쉼표 금액은 꼴부터 금액이라 원 뒤의 만을 늘 조사로 본다(쉼표 없는 「12345678 원만한」은 위 여덟째 시험처럼 가린다).
    '예산 1,200,000원만해도 충분해요','예산 1,200,000 원만해도 돼요','예산 12,000,000원만이라도 괜찮을까요',
    // 흔한 초당 프레임 값은 앞에 무엇이 있어도 프레임 뒤를 보지 않고, 이다의 활용 이어야 · 이네요도 낱말을 닫는다.
    '12:34 23.976프레임이어야 해요','12:34 29.970프레임이네요','12:34 56.789프레임이어야 해요','규격: 3840x2160, 16:9, 23.976프레임이어야 합니다',
    // 곱하기 뒤 셈 단위에는 이다의 활용이 붙어도 되고, 분 · 대 · %도 셈 단위다. 단위 붙은 쉼표 수는 영문 x 뒤에서도 셈이다.
    '촬영일 03.12.2026 x 250장입니다','촬영일 03.12.2026 x 250장이에요','촬영일 03.12.2026 x 120분 촬영','촬영일 03.12.2026 x 120대 배송','촬영일 03.12.2026 x 1,200장 납품','촬영일 03.12.2026 × 720,000장',
    // 둘째 양 뒤에 다시 랑 · 나 · 면이 와도 된다.
    '12/20 1000자랑 2000자랑 3000자 세 버전','12/20 1000자나 2000자면 충분해요'])assert.equal(hideNumbers(kept),kept,kept);
  let seed=1212,leaked=[],lost=[];const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;},pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join(''),nonSize=()=>{let v;do v=String(100+rnd(900));while(['480','540','576','600','640','720','768','800'].includes(v));return v;};
  for(let n=0;n<2000;n++){
    const late=`${two(1+rnd(12))}.${two(1+rnd(28))}.${pick(['2025','2026','2027'])}`,hh=two(rnd(24)),mm=two(rnd(60)),md=`${two(1+rnd(12))}/${two(1+rnd(28))}`,q=String(100+rnd(900)),q2=String(300+rnd(700)),lateDigits=late.replace(/\D/g,''),x=pick(['x','X']),gap=()=>pick(['',' ']);
    const secret=pick([[`연락처 ${hh}:${mm} ${q2}자${pick(['랑','나'])} 0${digits(3)}자 확인 부탁드려요`,`${hh}${mm}${q2}`],
      [`연락처 ${md} 0${digits(3)}자${pick(['랑','나'])} ${1000+rnd(9000)}자 확인 부탁드려요`,null],
      [`연락처 ${late} ${x}${gap()}${q}일 ${pick(['때','경우'])} 연락 주세요`,lateDigits],
      [`연락처 ${late} ${x}${1+rnd(99)},${digits(3)}${pick(['번으로','호로',' 번'])} 문자 주세요`,lateDigits]]);
    const target=secret[1]??secret[0].match(/(\d\d)\/(\d\d) (0\d{3})/).slice(1).join('');
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let i=0;i+7<=target.length;i++)if(flat.includes(target.slice(i,i+7))){leaked.push(secret[0]);break;}
    const kept=pick([`예산 ${pick(['1,200,000','2,500,000','12,000,000','1,500,000.50'])}${pick(['원만해도','원만 해도',' 원만해도','원만이라도'])} ${pick(['충분해요','될까요?','괜찮아요'])}`,
      `${pick([`${hh}:${mm}`,md])} ${pick(['23.976','29.970','59.940','47.952','24.000','30.000'])}${gap()}프레임${pick(['이어야 해요','이네요','이어서요','으로요','이라서요'])}`,
      `촬영일 ${late} ${x}${gap()}${nonSize()}${pick(['장입니다','장이에요','장이요','분','분 촬영','대 배송','컷입니다'])}`,
      `촬영일 ${late} ${x}${gap()}${pick(['1,200','2,500','12,000'])}${pick(['장','컷','개','명','원'])} ${pick(['납품','부탁드려요'])}`,
      `${pick(['12/20','2026-12-20'])} ${1000+rnd(9000)}자${pick(['랑','나'])} ${1000+rnd(9000)}자${pick(['랑','나'])} ${1000+rnd(9000)}자 ${pick(['세 버전','중 골라 주세요'])}`]);
    if(hideNumbers(kept)!==kept)lost.push(kept);
  }
  assert.deepEqual(leaked.slice(0,5),[]);assert.deepEqual(lost.slice(0,5),[]);
});

test('열두째 서버 검수 GA1 ~ GA8: 곱하기 뒤 쉼표 수에 띄어 쓴 「원만한」 · 붙여 쓴 「개인」 · 「views+」, 셋째 양으로 이은 번호, 띄어 쓴 둘째 단위 뒤 「시일」, 메일 주소 앞 fps · frames의 번호는 가리고, 셈 단위 뒤 받침에 맞는 조사는 남긴다',()=>{
  for(const [whole,shown] of [
    // GA1 · GA6 · GA7: 곱하기 뒤 쉼표 수는 셈 단위를 바로 붙이거나 통화 부호를 써야 셈이다(곱하기 기호 × 뒤 해상도 값으로 시작하는 쉼표 수도 같다).
    ['연락처 03.12.2026 x720,123 원만한 해결 부탁드립니다','연락처 [숫자 가림] x720,123 원만한 해결 부탁드립니다'],['연락처 03.12.2026 × 720,123 원만한 해결 부탁드립니다','연락처 [숫자 가림] × 720,123 원만한 해결 부탁드립니다'],
    ['연락처 03.12.2026 x480,123 views+sales@example.com','연락처 [숫자 가림] x480,123 views+sales@example.com'],
    ['연락처 03.12.2026 x480,123개인 거래라 문자만 부탁드려요','연락처 [숫자 가림] x480,123개인 거래라 문자만 부탁드려요'],['연락처 03.12.2026 × 480,123개인 거래라','연락처 [숫자 가림] × 480,123개인 거래라'],
    // GA2 · GA8: 셋째 양도 같은 잣대로 본다. GA5: 띄어 쓴 둘째 단위 뒤에는 한글 아닌 글자나 셈 뒷말만, 붙여 쓴 둘째 단위 뒤의 이다의 일은 받지 않는다.
    ['연락처 12:34:56 789시나 1,200시나 01000000000 시안 확인 후 연락 주세요','연락처 12:34:56 [숫자 가림]시나 1,200시나 [숫자 가림] 시안 확인 후 연락 주세요'],
    ['연락처 12:34:56 789자나 1,200자나 2026-12-03자 견적서에 있는 번호로 연락 주세요','연락처 12:34:56 [숫자 가림]자나 1,200자나 2026-12-03자 견적서에 있는 번호로 연락 주세요'],
    ['연락처 12:34:56 789시나 1,234 시일 걸려도 문자 먼저 주세요','연락처 12:34:56 [숫자 가림]시나 1,234 시일 걸려도 문자 먼저 주세요'],['연락처 12:34:56 789시나 1,234시일 걸려도','연락처 12:34:56 [숫자 가림]시나 1,234시일 걸려도'],
    // GA3: 메일 주소의 첫머리인 영문 낱말은 단위가 아니다.
    ['연락처 12:34 29.97 frames+sales@example.com','연락처 12:34 [숫자 가림] frames+sales@example.com'],['연락처 12:34 29.97 fps+sales@example.com','연락처 12:34 [숫자 가림] fps+sales@example.com'],
    ['연락처 12:34 23.976 frames+sales@example.com','연락처 12:34 [숫자 가림] frames+sales@example.com'],
    // 단위 글자와 조사가 합쳐 흔한 낱말이 되는 꼴은 셈이 아니다(받침 없는 단위 뒤 나도 「개나 고양이」와 겹쳐 받지 않는다).
    ['연락처 03.12.2026 x123주로 문자 주세요','연락처 [숫자 가림] x123주로 문자 주세요'],['연락처 03.12.2026 x123부가 서비스 문의드려요','연락처 [숫자 가림] x123부가 서비스 문의드려요'],
    ['연락처 03.12.2026 x123개나 고양이 사료 광고 문의드립니다','연락처 [숫자 가림] x123개나 고양이 사료 광고 문의드립니다']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // GA4: 셈 단위 뒤 받침에 맞는 조사 하나(장 · 컷만이 아니라 개 · 명 · 분 · 곡 …)와 이다의 활용.
    '촬영일 03.12.2026 x250장이 필요해요','촬영일 03.12.2026 x250장의 사진','촬영일 03.12.2026 x 120컷은 다음 주에','촬영일 03.12.2026 x 120컷이나 150컷',
    '촬영일 03.12.2026 x 300개가 필요해요','촬영일 03.12.2026 x 250명이 와요','촬영일 03.12.2026 x 120분이 걸려요','촬영일 03.12.2026 x 300개로 부탁드려요','촬영일 03.12.2026 x 300개와 200개',
    '촬영일 03.12.2026 x 250장이라서 부족해요','촬영일 03.12.2026 x 250장이며 납기는 다음 주','촬영일 03.12.2026 x 250명이었어요','촬영일 03.12.2026 x 300개였어요',
    '회차별 촬영비 03.12.2026 × 720,000원이 들어요',
    // 셈 단위를 바로 붙이거나 통화 부호를 쓴 쉼표 수, 띄어 쓴 둘째 단위 뒤의 셈 뒷말, 메일 주소가 아닌 초당 프레임.
    '23-01-2026 x 290,000 KRW','촬영일 03.12.2026 x480,000원','12/20 1000자나 2000 자 정도로 부탁드립니다','1080p 29.97fps로 부탁드려요','12:34 29.97fps.'])assert.equal(hideNumbers(kept),kept,kept);
  let seed=1213,leaked=[],lost=[];const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;},pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join(''),nonSize=()=>{let v;do v=String(100+rnd(900));while(['480','540','576','600','640','720','768','800'].includes(v));return v;};
  for(let n=0;n<2000;n++){
    const late=`${two(1+rnd(12))}.${two(1+rnd(28))}.${pick(['2025','2026','2027'])}`,hh=two(rnd(24)),mm=two(rnd(60)),ss=two(rnd(60)),q=String(100+rnd(900)),q2=String(300+rnd(700)),lateDigits=late.replace(/\D/g,''),x=pick(['x','X','×','*']),gap=()=>pick(['',' ']);
    // 둘째 양(1,200 · 2,500 · 1,500)은 첫 숫자를 가린 셋째 자리 수(300 ~ 999)와 달리 둬, 숫자만 이어 보는 검사가 남긴 시각과 둘째 양을 번호로 잘못 읽지 않게 한다.
    const secret=pick([[`연락처 ${late} ${x}${gap()}${pick(['480','540','576','720'])},${digits(3)}${pick([' 원만한 해결',' 원만히 부탁','개인 거래라','개인 사정상',' views+sales@example.com',' likes+team@example.com'])} 부탁드려요`,lateDigits],
      [`연락처 ${hh}:${mm}:${ss} ${q2}${pick(['시나','자나'])} ${pick(['1,200','2,500','1,500'])}${pick(['시나','자나'])} ${pick(['0'+digits(10),'2026-12-03자','12/3자','010-'+digits(4)+'-'+digits(4)])} 확인 후 연락 주세요`,`${hh}${mm}${ss}${q2}`],
      [`연락처 ${hh}:${mm}:${ss} ${q2}시나 ${pick(['1,234','2,500'])}${gap()}시${pick(['일 걸려도','안 확인','간표'])} 문자 주세요`,`${hh}${mm}${ss}${q2}`],
      [`연락처 ${hh}:${mm} ${pick(['29.97','59.94','23.976','29.970'])} ${pick(['frames','fps','frame'])}+${pick(['sales','team'])}@example.com`,null],
      [`연락처 ${late} ${pick(['x','X'])}${q}${pick(['주로 문자','부가 서비스','주의 사항','편도 요금','회의 중이면','명의 변경'])} 부탁드려요`,lateDigits]]);
    const target=secret[1]??secret[0].match(/(\d\d):(\d\d) (\d\d)\.(\d+)/).slice(1).join('');
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let i=0;i+7<=target.length;i++)if(flat.includes(target.slice(i,i+7))){leaked.push(secret[0]);break;}
    const kept=pick([`촬영일 ${late} ${pick(['x','X'])}${gap()}${nonSize()}${pick(['장이','장은','장도','컷이','컷은','장의','컷의','장이나 ','컷에는','개가','개는','개로','개와','명이','명은','분이','곡이','개였어요','장이라서'])} ${pick(['필요해요','부족해요','다음 주에'])}`,
      `회차별 촬영비 ${late} ${pick(['×','x','X','*'])}${gap()}${pick(['720,000원','480,000원이에요','1,200,000원','1,200,000 KRW','290,000KRW'])}`,
      `촬영일 ${late} ${pick(['×','x','X','*'])}${gap()}${pick(['720,000','480,000','1,200'])}${pick(['장','컷이 필요해요','장입니다'])}`,
      `${pick(['2026-12-20','12/20'])} ${1000+rnd(9000)}자${pick(['랑','나'])} ${1000+rnd(9000)}${gap()}자 ${pick(['중','정도로','두 버전'])}`,
      `${pick(['1080p','2160p'])} ${pick(['29.97fps로','59.94 fps로','29.97프레임으로','23.976fps로','23.976 프레임으로'])} ${pick(['부탁드려요','촬영'])}`]);
    if(hideNumbers(kept)!==kept)lost.push(kept);
  }
  assert.deepEqual(leaked.slice(0,5),[]);assert.deepEqual(lost.slice(0,5),[]);
});

test('열셋째 서버 검수 GA1 ~ GA6: 시각 뒤 「시차」, 해상도 값 뒤 통화 낱말 · 쪽으로, 메일 주소 앞 frames의 번호는 앞 판처럼 가리고, fps+자막 · px-wide · 영문 x 뒤 원인데 · 뷰를은 앞 판처럼 남긴다',()=>{
  for(const [whole,shown] of [
    // GA1 · GA6: 랑 · 나는 날짜 바로 뒤에 쓴 분량만 잇는다. 앞에 시각이 있으면 둘째 양이 무엇이든 앞 판처럼 가린다.
    ['연락처 12:34:56 789시나 1,234 시차 때문에 문자 먼저 주세요','연락처 12:34:56 [숫자 가림]시나 1,234 시차 때문에 문자 먼저 주세요'],
    ['연락처 12:34:56 789자나 1,200자예요','연락처 12:34:56 [숫자 가림]자나 1,200자예요'],['연락처 12:34 567자랑 8자','연락처 12:34 [숫자 가림]자랑 8자'],
    // GA2: 해상도 값으로 시작하는 수는 셈 단위를 바로 붙이고 조사로 닫아야 셈이다. 통화 낱말은 뒤 금액의 것일 수 있다.
    ['연락처 03.12.2026 x480,123 USD 12,000 입금 안내 부탁드려요','연락처 [숫자 가림] x480,123 USD 12,000 입금 안내 부탁드려요'],['연락처 03.12.2026 x480,123 USD 입금','연락처 [숫자 가림] x480,123 USD 입금'],
    ['연락처 03.12.2026 x480쪽으로 연락 주세요','연락처 [숫자 가림] x480쪽으로 연락 주세요'],['연락처 03.12.2026 x720원가 문의','연락처 [숫자 가림] x720원가 문의'],
    ['연락처 03.12.2026 x600개요 문의','연락처 [숫자 가림] x600개요 문의'],['연락처 03.12.2026 x800명의로 된 번호','연락처 [숫자 가림] x800명의로 된 번호'],
    // GA5: 소수 두 자리 뒤의 영문 낱말은 앞 판처럼 본다.
    ['연락처 12:34 29.97 frames._sales@example.com','연락처 12:34 [숫자 가림] frames._sales@example.com'],['연락처 12:34 29.97 frames','연락처 12:34 [숫자 가림] frames'],
    // 영문 x 뒤 세 자리 수에 내선 번호 뒤의 말을 붙인 글(여덟째 GA3).
    ['연락처 03.12.2026 x123으로 문자 주세요','연락처 [숫자 가림] x123으로 문자 주세요'],['연락처 03.12.2026 x123문자 주세요','연락처 [숫자 가림] x123문자 주세요']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of [
    // GA3: 영문 단위 뒤의 + · - · @는 메일 주소일 때만 막는다.
    '납품 사양 1080p 23.976fps+자막으로 부탁드려요','12/20 1000px-wide 배너로 부탁드려요','12/20 1000px@2x 배너로 부탁드려요','12:34 29.97fps-자막 포함',
    // 초당 프레임을 작은따옴표로 감싼 글(앞 점검).
    "규격은 1080p '23.976fps'로 부탁드려요",'규격은 16:9 ‘23.976 fps’로 부탁드려요',"납품은 '1080p 23.976p'로 해 주세요",
    // GA4: 영문 x 뒤 쉼표 수는 번 · 호가 올 때만, 세 자리 수에 한글을 붙인 글은 내선 번호 뒤에 오는 말일 때만 내선 번호로 본다.
    '회차별 촬영비 03.12.2026 x 250,000원인데 부가세는 별도예요','캠페인 일정 03.12.2026 x250,000뷰를 목표로 잡아 주세요','회차별 촬영비 03.12.2026 x 250,000 부가세 별도','촬영일 03.12.2026 x 1,200 장',
    '촬영일 03.12.2026 x 250명인데 괜찮을까요','촬영일 03.12.2026 x 300개면 얼마예요','촬영일 03.12.2026 x 300박스 납품','촬영일 03.12.2026 x 120분간 진행','촬영일 03.12.2026 x 365일','촬영일 03.12.2026 x 250cuts',
    // 해상도 값에 셈 단위를 바로 붙인 글, 연도 뒤에 점이 있는 날짜 뒤 곱하기.
    '촬영일 03.12.2026 x 480장이 필요해요','촬영일 03.12.2026 × 600부 인쇄','회차별 촬영비 03.12.2026 x 720,000원이고 부가세 별도','촬영은 03. 12. 2026. x 480p로 납품',
    // 쉼표 없는 금액 뒤의 만해도는 금액이다.
    '예산 1200000원만해도 충분해요'])assert.equal(hideNumbers(kept),kept,kept);
  let seed=1214,leaked=[],lost=[];const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return (seed>>>8)%n;},pick=a=>a[rnd(a.length)],two=n=>String(n).padStart(2,'0'),digits=n=>Array.from({length:n},()=>rnd(10)).join('');
  const sizes=['480','540','576','600','640','720','768','800'],nonSize=()=>{let v;do v=String(100+rnd(900));while(sizes.includes(v));return v;};
  for(let n=0;n<2000;n++){
    const late=`${two(1+rnd(12))}.${two(1+rnd(28))}.${pick(['2025','2026','2027'])}`,hh=two(rnd(24)),mm=two(rnd(60)),ss=two(rnd(60)),q2=String(300+rnd(700)),lateDigits=late.replace(/\D/g,''),x=pick(['x','X']),gap=()=>pick(['',' ']);
    const secret=pick([[`연락처 ${hh}:${mm}:${ss} ${q2}${pick(['시나','자나','개나','회랑','자랑'])} ${pick(['1,200','2,500','1500'])}${gap()}${pick(['시','자','개','회'])}${pick(['차 때문에','예요','',' 정도','로'])} 문자 주세요`,`${hh}${mm}${ss}${q2}`],
      [`연락처 ${late} ${x}${pick(sizes)}${pick(['',`,${digits(3)}`])}${pick([' USD 12,000',' KRW 입금',' 원만한 해결',' 장 대리','쪽으로','대로','개요','원가','명의로',' 문자'])} 부탁드려요`,lateDigits],
      [`연락처 ${hh}:${mm} ${pick(['29.97','59.94','23.976'])} ${pick(['frames._sales','frames.sales','fps_team','frames-team'])}@example.com`,null]]);
    const target=secret[1]??secret[0].match(/(\d\d):(\d\d) (\d\d)\.(\d+)/).slice(1).join('');
    const flat=hideNumbers(secret[0]).replace(/\D/g,'');
    for(let i=0;i+7<=target.length;i++)if(flat.includes(target.slice(i,i+7))){leaked.push(secret[0]);break;}
    const kept=pick([`회차별 촬영비 ${late} ${x}${gap()}${1+rnd(99)}${pick(['0,000','5,000'])}${pick(['원인데','원이면','원짜리','원이고',' 부가세',' 원','뷰를','회가','장씩만'])} 확인 부탁드려요`.replace(/(?<=[xX] ?)(?:480|540|600|720|800|640)(?=,)/,'250'),
      `촬영일 ${late} ${x}${gap()}${nonSize()}${pick(['장','컷','명','개','부','매','권','회','박스','세트'])}${pick(['인데','이면','라서','면','씩만','짜리로','정도로','까지만',' 납품'])} 부탁드려요`,
      `촬영일 ${late} ${pick(['×','x','X','*'])}${gap()}${pick(sizes)}${pick(['장','컷','명','건','원','만원','개','회','부'])}${pick(['',' 납품','씩','입니다','까지'])}`,
      `${pick(['12/20','2026-12-20'])} ${1000+rnd(9000)}${pick(['px-wide','px+여백','px@2x'])} 배너`,
      `예산 ${pick(['1200000','2500000','900000'])}원만해도 ${pick(['충분해요','될까요?'])}`]);
    if(hideNumbers(kept)!==kept)lost.push(kept);
  }
  assert.deepEqual(leaked.slice(0,5),[]);assert.deepEqual(lost.slice(0,5),[]);
});
test('열넷째 서버 검수 앞 점검: 날짜로 남기지 않은 날짜 꼴 앞의 통화 낱말은 번호의 단위가 아니고, 원만하면 · 기간 뒤 해상도 · 쉼표로 이은 색 표본 비율 · 띄어 쓴 영문 셈은 앞 판처럼 남긴다',()=>{
  for(const [whole,shown] of [
    ['담당 12345678 Won 12.03.2026 x 250 장','담당 [숫자 가림] Won [숫자 가림] x 250 장'],['12345678 Won 22/15/2026 촬영','[숫자 가림] Won [숫자 가림] 촬영'],['12345678 Won 12/10/2026(14:00]','[숫자 가림] Won [숫자 가림]]'],
    ['12345678 USD 03.12.2026 x480','[숫자 가림] USD 03.[숫자 가림] x480']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of ['계약금은 1000000원만하면 되나요?','12/20 500000원만하고 나머지는 1/10에 낼게요',
    '촬영 기간 2026. 12. 18.~12. 20. 1920x1080 30fps로 부탁드립니다','촬영 2026. 12. 18. ~ 12. 20. 2026. 12. 28. 납품','12. 20. 1920x900 메인 영상 납품했습니다',
    'MP4 1080p,4:2:0으로 납품해 주세요','1. 2160p,4:2:2 ProRes','마스터는 1080p,4:2:2 10-bit로 부탁드려요','예산 1200000 KRW 4:2:2로 납품',
    '20.12.2026 x 250 pcs','촬영일 03.12.2026 x 250 people','촬영일 03.12.2026 x 250.5만원',
    '예산 1200000 KRW, 촬영 03.12.2026','예산은 1,200,000 KRW 03.12.2026 촬영'])assert.equal(hideNumbers(kept),kept,kept);
});
test('열넷째 서버 검수: 연도 뒤에 점을 찍은 날짜와 해상도 값 같은 연도 뒤의 내선 번호 꼴도 가리고, 기간 끝 날짜 뒤의 셈 · 발주 번호 앞의 금액 · 해상도에 붙인 색 표본 비율은 남긴다',()=>{
  for(const [whole,shown] of [
    // 연도 뒤에 점을 찍은 날짜(GA1 · GA8), 메일 주소의 첫머리(GA2 · GA9), 띄어 쓴 번으로(GA3), 해상도 값 같은 연도(GA4), 숫자가 이어진 발주 번호 앞의 금액(GA5).
    ['연락처 03.12.2026. x123번으로 문자 주세요','연락처 [숫자 가림]. x123번으로 문자 주세요'],['연락처 03.12.2026. x1234번으로 문자 주세요','연락처 [숫자 가림]. x1234번으로 문자 주세요'],['연락처 03.12.2026. x123','연락처 [숫자 가림]. x123'],['연락처 03.12.2026. x123, 문자 주세요','연락처 [숫자 가림]. x123, 문자 주세요'],
    ['연락처 03.12.2026. x480,123 USD 12,000 입금 안내','연락처 [숫자 가림]. x480,123 USD 12,000 입금 안내'],
    ['연락처 12:34 29.97 fps+order=team@example.com','연락처 12:34 [숫자 가림] fps+order=team@example.com'],
    ['연락처 03.12.2026 x290,123 번으로 문자 주세요','연락처 [숫자 가림] x290,123 번으로 문자 주세요'],
    ['연락처 03.12.2000x123번으로 문자 주세요','연락처 [숫자 가림]x123번으로 문자 주세요'],['연락처 03. 12. 2000x123번으로 문자 주세요','연락처 [숫자 가림]x123번으로 문자 주세요'],['연락처 03.12.2000x123으로 문자 주세요','연락처 [숫자 가림]x123으로 문자 주세요'],['연락처 03.12.2000 x123 주세요','연락처 [숫자 가림] x123 주세요'],
    ['견적 1200000 KRW 12-03-20260007번 발주서 기준입니다','견적 1200000 KRW 12-[숫자 가림]번 발주서 기준입니다'],['견적 1200000 KRW 03.12.2026 x 1500장 납품','견적 1200000 KRW 03.[숫자 가림] x 1500장 납품'],
    ['담당 5551234 won 06/06/2027596','담당 [숫자 가림] won [숫자 가림]']])assert.equal(hideNumbers(whole),shown,whole);
  for(const kept of ['촬영은 03. 12. 2026. x 480p로 납품해 주세요','촬영은 03. 12. 2026. x 1500장 납품','촬영은 03. 12. 2026. x 480 장 납품','촬영은 03. 12. 2026. x 3컷','촬영은 03. 12. 2026. x 250.5만원',
    '촬영은 03. 12. 2026. x 250,000원','촬영은 03. 12. 2026. x 250 people','촬영일은 12. 25. 2026. X100 카메라로 찍어요','행사 12/20/2026 x 300 guests, 16:9 screen','Order 12-03-2026 x 250 prints, pay USD 1,200','촬영일 03.12.2026 x 290,123 번역 작업','12. 20. 1920x500으로 부탁드려요',
    '촬영 기간 2026-12-03 ~ 05/ 12/ 2026 × 480장 납품','촬영 기간 2026-12-03 ~ 05/ 12/ 2026 × 720,000원이 들어요',
    '납품 사양은 3840x2160,4:2:2로 부탁드려요','납품은 3840x2160(4:2:2)로 부탁드려요','납품은 1920x1080/4:2:0으로 부탁드려요','납품은 MP4 3840x2160,4:2:0으로 해 주세요','12/20/1920x900 영상 납품','12. 20. 1920 x 900 영상 납품'])assert.equal(hideNumbers(kept),kept,kept);
});
test('셋째 서버 검수 GA4: 자동 안내를 부르는 사이 담당자가 결제 안내를 고치면, 부를 때의 금액으로 쓴 답을 붙이지 않고 고정 안내로 끝낸다',async t=>{
  const f=await fixture(t);
  await f.act({action:'request_confirm'});
  const a=await f.upload('a.png'),b=await f.upload('b.png'),day=new Date(Date.parse(f.clock())+9*3600000);day.setUTCDate(day.getUTCDate()+10);
  const option=(assetId,name)=>({name,sentence:'맛을 설명하려다 말을 다섯 번 바꿔요.',flow:[{at:'0:00',text:'경기가 끝나고'}],why:'대사로 풀려요.',assetId,recommended:name==='아니, 잠깐'});
  await f.act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a,'아니, 잠깐'),option(b,'톡')],modelId:'M11',price:290000,dueDate:day.toISOString().slice(0,10),revisions:2});
  await f.customerAct({action:'answer_direction',optionId:(await f.room()).project.studio.request.directionProposal.options[0].id});
  await f.act(scene());await f.act({action:'send_draft',oneLine:'운동 끝 첫 모금',note:'',kind:'script'});await f.customerAct({action:'approve_draft',round:1});
  await f.act({action:'payment_request',guide:GUIDE,amount:290000});
  await f.enable();
  // 모델이 답을 쓰는 사이(호출 중) 담당자가 금액을 고쳐 다시 보낸다.
  f.hold(()=>f.act({action:'payment_request',guide:GUIDE,amount:390000}));
  const raced=await f.ask('얼마를 보내면 돼요?');
  assert.equal(raced.facts.의뢰.결제.금액,'290,000원','모델은 부를 때의 금액을 받았다');
  assert.equal(raced.screen.studio.request.payment.amount,390000);
  const last=raced.screen.messages.at(-1);
  assert.equal(last.automated,true);assert.equal(last.text,PULSE_AUTO_REPLY_FALLBACK,'고친 뒤에는 옛 금액으로 쓴 답을 붙이지 않는다');
  const asked=raced.screen.messages.findLast(m=>m.text==='얼마를 보내면 돼요?');
  assert.equal(f.app.store.all(PULSE_AUTO_REPLY_KIND).find(item=>item.messageId===asked.id)?.reason,'payment-changed');
  // 고친 뒤의 문의는 고친 금액을 근거로 답한다.
  const fresh=await f.ask('고친 금액으로 보내면 되나요?');
  assert.equal(fresh.facts.의뢰.결제.금액,'390,000원');assert.notEqual(fresh.screen.messages.at(-1).text,PULSE_AUTO_REPLY_FALLBACK);
});
