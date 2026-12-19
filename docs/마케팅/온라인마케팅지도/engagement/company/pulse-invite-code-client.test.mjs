// 짧은 초대코드와 크몽 주문 직통 입구(12-18)의 화면 쪽: 손님 칸이 코드를 읽고, 직원 데스크가 코드와 크몽 안내를 그리며, 코드를 모르면 빈 안내를 복사하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {parseInvite}=await import('./public/pulse-app/api.mjs');
const {renderKakaoMessage,recommendedKakaoStage,KAKAO_STAGES,DEFAULT_KAKAO_TEMPLATES}=await import('./public/pulse-app/staff-helpers.mjs');
const {deskModel}=await import('./public/pulse-app/room-view.mjs');
const {deskView}=await import('./public/pulse-app/desk-view.mjs');
const {roomView}=await import('./public/pulse-app/film-views.mjs');
const {roomModel}=await import('./public/pulse-app/room-view.mjs');
const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const {KAKAO_TEMPLATE_KEYS}=await import('./pulse-ops-settings.mjs');

const unescape=html=>html.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");

test('손님 칸: 초대코드는 친 그대로의 꼴을 서버와 같은 규칙으로 읽고, 링크 토큰과 링크 전체는 지금처럼 받는다',()=>{
  assert.equal(parseInvite('k7m3-q9x2-ht4p'),'K7M3-Q9X2-HT4P');
  assert.equal(parseInvite(' K7M3 Q9X2 HT4P '),'K7M3-Q9X2-HT4P');
  assert.equal(parseInvite('K7M3Q9X2HT4P'),'K7M3-Q9X2-HT4P');
  assert.equal(parseInvite('https://workspace.synk.im/pulse-app/#invite=k7m3%20q9x2%20ht4p'),'K7M3-Q9X2-HT4P','입구가 친 그대로 옮긴 주소');
  const token='a'.repeat(43);
  assert.equal(parseInvite(token),token);
  assert.equal(parseInvite('https://workspace.synk.im/pulse-app/#invite='+token),token);
  for(const bad of ['K7M3-Q9X2-HT4U','K7M3','javascript:alert(1)','ftp://x/#invite='+token])assert.equal(parseInvite(bad),'',bad);
});

test('손님 첫 화면: 「초대코드로 열기」 칸이 코드와 링크를 함께 받는다',()=>{
  const home=readFileSync(new URL('./public/pulse-app/film-home.mjs',import.meta.url),'utf8');
  assert.match(home,/t\('초대코드로 열기'\)/);
  assert.match(home,/t\('담당자에게 받은 초대코드나 링크'\)/);
  assert.match(home,/placeholder="\$\{esc\(t\('예\) K7M3-Q9X2-HT4P'\)\)\}"[^>]*autocapitalize="characters"/,'자리 표시는 진짜 코드로 읽히지 않게 「예)」를 붙인다');
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.match(app,/title:k\('초대코드를 읽지 못했어요'\),text:k\('담당자에게 받은 열두 자리 초대코드나 링크 전체를 넣어 주세요\.'\)/);
  const en=readFileSync(new URL('./public/pulse-app/i18n/en.mjs',import.meta.url),'utf8');
  for(const ko of ['초대코드로 열기','담당자에게 받은 초대코드나 링크','초대코드를 읽지 못했어요','크몽 결제를 확인했어요'])assert.ok(en.includes(`"${ko}":`),ko+' 영어');
});

test('카톡 「크몽 주문 확인」: 코드와 https 없는 앱 주소를 넣고, 코드를 모르면 빈칸 대신 빈 문구를 돌려준다',()=>{
  assert.equal(KAKAO_STAGES[0].key,'kmong');
  assert.ok(KAKAO_TEMPLATE_KEYS.includes('kmong'),'운영 설정이 문구를 받는다');
  assert.doesNotMatch(DEFAULT_KAKAO_TEMPLATES.kmong,/https?:\/\/|\{link\}/,'크몽 메시지에 링크를 넣지 않는다');
  const project={title:'바삭칩',customerName:'김합성',studio:{request:{number:''}}};
  const text=renderKakaoMessage('kmong',project,{inviteCode:'K7M3-Q9X2-HT4P'});
  assert.match(text,/초대코드 K7M3-Q9X2-HT4P를/);assert.match(text,/workspace\.synk\.im\/pulse-app/);assert.match(text,/김합성님/);
  assert.equal(renderKakaoMessage('kmong',project,{}),'','코드를 모르면 복사할 문구가 없다');
  assert.equal(renderKakaoMessage('kmong',project,{templates:{kmong:'코드는 {code}예요'}}),'','고친 문구도 같다');
  assert.doesNotMatch(renderKakaoMessage('received',project,{}),/\{code\}/);
  // 이름에 든 {code} · {link} 같은 글은 다시 풀지 않는다: 틀에 없는 초대코드 · 링크가 문구에 실리지 않는다(12-19 검수 GA2).
  const curly={title:'신작 {code} {link}',customerName:'{title}',studio:{request:{number:''}}};
  const progress=renderKakaoMessage('progress',curly,{inviteCode:'K7M3-Q9X2-HT4P',inviteUrl:'https://workspace.synk.im/pulse-app/#invite=abc'});
  assert.doesNotMatch(progress,/K7M3/,progress);
  assert.equal(progress.split('#invite=abc').length-1,1,'링크는 틀이 부른 자리에만 한 번');
  assert.match(progress,/신작 \{code\} \{link\}/,'이름은 글 그대로 남는다');
  // 빈 링크를 지운 자리에서 이어진 글이 코드 자리가 되지 않는다 — 바꾼 결과는 다시 읽지 않는다(12-19 검수 1219b GA1).
  assert.equal(renderKakaoMessage('nudge',{title:'합성',studio:{request:{}}},{templates:{nudge:'안내 {co{link}de}'},inviteCode:'K7M3-Q9X2-HT4P'}),'안내 {code}');
  // 번호 · 링크가 있고 없을 때의 말 바꿈은 그대로다.
  const tpl={nudge:'접수 번호 ({number}) · 접수 번호 {number}을 적어 주세요\n아래 전용 링크에서\n{link}'},withNumber=number=>({title:'합성',studio:{request:{number}}});
  assert.equal(renderKakaoMessage('nudge',withNumber('P-1'),{templates:tpl,inviteUrl:'https://x.test/a'}),'접수 번호 (P-1) · 접수 번호 P-1을 적어 주세요\n아래 전용 링크에서\nhttps://x.test/a');
  assert.equal(renderKakaoMessage('nudge',withNumber(''),{templates:tpl}),'접수 번호 · 접수 번호를 적어 주세요\n받으신 전용 링크에서');
  const kmong=renderKakaoMessage('kmong',curly,{inviteCode:'K7M3-Q9X2-HT4P'});
  assert.equal(kmong.split('K7M3-Q9X2-HT4P').length-1,1,'틀이 부른 자리에만 한 번');
  assert.equal(recommendedKakaoStage('write',{prepaid:true}),'kmong');
  assert.equal(recommendedKakaoStage('write',{}),'nudge','크몽이 아닌 쓰는 중 방은 그대로');
});

const at='2026-12-18T05:00:00.000Z';
const kmongRoom=(request={})=>({id:'p1',title:'바삭칩',customerName:'김합성',stage:'received',revision:3,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{schemaVersion:1,number:'',status:'writing',answers:{...emptyAnswers(),package:'s30'},files:[],asks:[],notes:[],rounds:[],paymentFlow:true,kmongPrepaid:true,payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'KM-1',paidOn:'2026-12-17',confirmedAt:at},...request}}});

test('직원 데스크: 크몽 주문 방은 「크몽 주문 확인」을 먼저 고르고, 코드를 알면 크게 보이고 복사하며, 모르면 복사를 끄고 「초대코드 만들기」를 둔다',()=>{
  const desk=(p,extra={})=>unescape(deskView({...deskModel(p),queue:[],canEdit:true,showHelpers:true,...extra},{bar:false}));
  const blind=desk(kmongRoom(),{inviteActive:true});
  assert.match(blind,/data-stage="kmong" aria-pressed="true"/,'쓰는 중 크몽 방은 크몽 안내부터');
  assert.match(blind,/data-kakao-need/);assert.doesNotMatch(blind,/data-kakao-text/,'코드를 모르면 글 상자가 없다');
  assert.match(blind,/data-action="desk-kakao-copy" disabled/);
  assert.match(blind,/data-action="invite">새 초대코드로 교체</);
  const known=desk(kmongRoom(),{inviteActive:true,inviteCode:'K7M3-Q9X2-HT4P',inviteUrl:'http://localhost/pulse-app/#invite=x'});
  assert.match(known,/data-invite-code[\s\S]*K7M3-Q9X2-HT4P[\s\S]*data-action="copy-invite-code"/);
  assert.match(known,/<textarea class="desk-kakao-text"[^>]*>[^<]*초대코드 K7M3-Q9X2-HT4P를/);
  assert.doesNotMatch(known,/data-action="desk-kakao-copy" disabled/);
  const plain=desk({...kmongRoom({payment:undefined})});
  assert.doesNotMatch(plain,/data-stage="kmong"/,'크몽이 아닌 방에는 크몽 안내 단계가 없다');
});

test('직원 데스크: 손님이 의뢰서를 쓰는 중에도 크몽 선결제 칸이 선다(결제 기록이 없을 때)',()=>{
  const desk=p=>deskView({...deskModel(p),queue:[],canEdit:true},{bar:false});
  assert.match(desk(kmongRoom({payment:undefined})),/data-kmong-prepaid[\s\S]*data-action="desk-kmong-prepaid"/);
  assert.doesNotMatch(desk(kmongRoom()),/data-kmong-prepaid/,'확인한 결제가 있으면 없다');
});

test('손님 방: 크몽 주문으로 연 방은 결제 차례 없이 「크몽 결제를 확인했어요」와 의뢰서 쓰기를 보인다',()=>{
  const html=unescape(roomView(roomModel(kmongRoom())));
  assert.match(html,/크몽 결제를 확인했어요/);
  assert.match(html,/주문하신 구성 그대로 만들어요/);assert.doesNotMatch(html,/길이와 구성/,'사진 주문에도 맞게 길이를 말하지 않는다(구현 검수 CA6)');
  assert.doesNotMatch(html,/결제 안내/);
});

test('직원 새 프로젝트 창: 크몽 주문 칸 셋과 한 번에 만들기 · 이어서 초대코드',()=>{
  const views=readFileSync(new URL('./public/pulse-app/views.mjs',import.meta.url),'utf8');
  assert.match(views,/<fieldset class="staff-kmong" data-kmong-new><legend>크몽에서 결제한 주문이면<\/legend>/);
  for(const name of ['kmongOrderNo','kmongPackage','kmongPaidOn'])assert.match(views,new RegExp(`name="${name}"|'${name}'`),name);
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.match(app,/if\(Boolean\(order\)!==Boolean\(pkg\)\|\|!order&&kmongPaidOn\)\{notice\(order\?'크몽에서 산 구성을 골라 주세요\.':'크몽 주문 번호를 적어 주세요\.'\);form\?\.querySelector/,'칸 하나만 채우면(결제한 날만 고른 것도) 보내기 전에 알리고 빈 칸으로 간다(구현 검수 A2)');
  assert.match(app,/kmong:\{orderNo:order,package:pkg/);
  assert.match(app,/await issueKmongInvite\(\)/);
  assert.match(app,/s\.inviteCode=typeof result\.code==='string'\?result\.code:''/);
});

// 구현 검수 CA5: 결제가 확인된 의뢰서는 첫 장 갈래 카드에 값을 보이지 않고, 길이 장은 결제한 구성 하나만 값 없이 보인다.
// ctx.paid · ctx.paidPackage는 의뢰서가 연 방의 결제 기록에서 채운다(request-backend.mjs paid · paidPackage → request-flow.mjs ctx).
test('결제가 확인된 의뢰서: 갈래 카드에 값이 없고, 길이 장에는 결제한 구성 하나만 값 없이 선다',async()=>{
  const {stepView}=await import('./public/pulse-app/request-flow.mjs'),{STEPS}=await import('./public/pulse-app/request-data.mjs');
  const draw=(id,a,ctx)=>unescape(stepView(id,{...emptyAnswers(),kind:'food',...a},STEPS.find(step=>step.id===id),0,STEPS.length,ctx));
  const what=draw('what',{},{}),paidWhat=draw('what',{},{paid:true,paidPackage:'s30'});
  assert.match(what,/만원부터/,'결제 전에는 갈래 카드에 값이 선다');
  assert.doesNotMatch(paidWhat,/만원부터/,'결제 뒤에는 값이 없다');
  const where=draw('where',{package:'s15'},{}),paidWhere=draw('where',{package:'s30'},{paid:true,paidPackage:'s30'});
  assert.match(where,/얼마나 길게 할까요/);assert.ok((where.match(/data-do="package"/g)||[]).length>1,'결제 전에는 여러 구성');
  assert.match(paidWhere,/어디에 올릴까요\?/);assert.match(paidWhere,/결제하신 구성 그대로 만들어요/);
  assert.deepEqual([...paidWhere.matchAll(/data-do="package" data-id="([^"]+)"/g)].map(m=>m[1]),['s30'],'결제한 구성 하나만');
  assert.doesNotMatch(paidWhere,/만원부터/,'값 없이');assert.match(paidWhere,/수정\s\d회/,'일수와 수정 횟수는 그대로');
  const photo=draw('where',{package:'photo'},{paid:true,paidPackage:'photo'});
  assert.deepEqual([...photo.matchAll(/data-do="package" data-id="([^"]+)"/g)].map(m=>m[1]),['photo'],'사진 주문도 그 구성 하나');assert.doesNotMatch(photo,/길이와 구성/,'사진 주문에 길이를 말하지 않는다');
  // 확인 장과 보낸 뒤 방의 의뢰서 요약도 결제한 손님에게는 「…부터」 시작가를 보이지 않는다(아스트라 초대코드 GA6).
  const ready={name:'바삭칩',package:'s30',channels:['shorts']};
  assert.match(draw('review',ready,{}),/만원부터/,'결제 전 확인 장에는 시작가');
  const paidReview=draw('review',ready,{paid:true,paidPackage:'s30'});assert.doesNotMatch(paidReview,/만원부터/,'결제 뒤 확인 장에는 시작가가 없다');assert.match(paidReview,/수정\s\d회/,'조건은 그대로');
  const sentRoom=paid=>roomModel(kmongRoom({status:'submitted',number:'P-1',submittedAt:'2026-12-18T00:00:00.000Z',answers:{...emptyAnswers(),...ready},...(paid?{}:{paymentFlow:false,kmongPrepaid:false,payment:null})})).brief.find(([key])=>key==='길이 · 구성')?.[1]||'';
  assert.match(sentRoom(false),/만원부터/,'결제 전 방 요약에는 시작가');assert.ok(sentRoom(true));assert.doesNotMatch(sentRoom(true),/만원부터/,'결제한 방 요약에는 시작가가 없다');
});

// 구현 검수 B1: 쓰는 중에 담당자가 크몽 결제를 적으면 방 의뢰서는 저장 뒤 · 돌아온 보내기 뒤 앱이 새로 쥔 프로젝트에서 결제 구성을 다시 읽어 화면을 맞춘다.
test('방 의뢰서: 결제 구성은 앱이 지금 쥔 프로젝트에서 읽고, 화면은 저장 뒤와 돌아온 보내기 뒤 그 구성으로 맞춘다',async()=>{
  const {projectBackend}=await import('./public/pulse-app/request-backend.mjs');
  let current={id:'p1',revision:1,studio:{request:{status:'writing',answers:{...emptyAnswers(),package:'s15'},files:[]}}};
  const backend=projectBackend({project:()=>current,csrf:()=>'c',accept:()=>{}});
  assert.equal(backend.paidPackage,'','결제 전');assert.equal(backend.paidNow(),'');
  current={...current,revision:2,studio:{request:{status:'writing',answers:{...emptyAnswers(),package:'s30'},files:[],payment:{status:'confirmed',channel:'kmong',prepaid:true}}}};
  assert.equal(backend.paidNow(),'s30','담당자가 결제를 적은 뒤 새로 쥔 프로젝트의 구성');
  current.studio.request.answers.package='ask';assert.equal(backend.paidNow(),'','미정은 잠그지 않는다');
  const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
  assert.match(flow,/function syncPaid\(\)\{if\(ctx\.paid&&backend\.paidLive&&!backend\.paidLive\(\)\)\{ctx\.paid=false;[^}]*return true;\}const live=backend\.paidNow\?\.\(\)/);
  assert.match(flow,/if\(syncPaid\(\)\)\{if\(!busy&&\['what','where','review','files','more'\]\.includes\(step\(\)\.id\)\)renderKeep\(\);renderSlate\(\);\}/,'저장 뒤 맞춤: 적는 중이어도 장을 다시 그린다(12-19 검수 GA2)');
  assert.match(flow,/state==='draft'&&error\?\.status===409&&syncPaid\(\)\)\{lock\(false\);/,'돌아온 보내기 뒤 맞춤');
});

// 2차 구현 검수 CB1: 보내기 고리를 실제로 돌린다 — 앞 구성으로 보내면 서버가 409를 주고, 백엔드는 프로젝트를 새로 읽어 한 번 더 보낸 뒤 그 409를 그대로 올린다.
// 그때 앱이 새로 쥔 프로젝트에서 결제 구성 · 크몽 선결제를 읽을 수 있어야 화면(syncPaid)이 산 구성으로 맞추고, 맞춘 구성으로 다시 보내면 받는다.
test('방 의뢰서 보내기 고리: 409 → 새로 읽고 한 번 더 → 409를 올리고, 새로 쥔 결제 구성으로 다시 보내면 접수된다',async t=>{
  const {projectBackend}=await import('./public/pulse-app/request-backend.mjs');
  const unpaid={id:'p1',revision:1,studio:{request:{status:'writing',answers:{...emptyAnswers(),package:'s15'},files:[]}}};
  const paid={id:'p1',revision:2,studio:{request:{status:'writing',answers:{...emptyAnswers(),package:'s30'},files:[],payment:{status:'confirmed',channel:'kmong',prepaid:true}}}};
  let current=unpaid,server=paid;const calls=[];
  const reply=(status,body)=>({ok:status<300,status,json:async()=>body});
  const realFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=realFetch;});
  globalThis.fetch=async(path,init={})=>{const body=init.body?JSON.parse(init.body):undefined;calls.push([path,body?.action||'',body?.revision,body?.answers?.package]);
    if(path==='/pulse/api/project')return reply(200,{project:server});
    if(body.revision!==server.revision)return reply(409,{error:'그사이 다른 창이나 고객이 내용을 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.'});
    if(body.answers.package!==server.studio.request.answers.package)return reply(409,{error:'결제하신 구성으로 맞췄어요. 확인한 뒤 다시 보내 주세요.'});
    server={...server,revision:server.revision+1,studio:{request:{...server.studio.request,status:'submitted',number:'P-1218-ABCD'}}};return reply(200,{project:server});};
  const backend=projectBackend({project:()=>current,csrf:()=>'c',accept:result=>{current=result.project;}});
  assert.equal(backend.paidNow(),'');assert.equal(backend.prepaidNow(),false);
  await assert.rejects(backend.submit({...emptyAnswers(),package:'s15'}),error=>error.status===409&&/결제하신 구성으로 맞췄어요/.test(error.message));
  assert.deepEqual(calls.map(c=>c.slice(0,3)),[['/pulse/api/studio','request_submit',1],['/pulse/api/project','',undefined],['/pulse/api/studio','request_submit',2]],'판이 어긋나면 새로 읽고 한 번만 더 보낸다');
  assert.equal(backend.paidNow(),'s30','돌아온 뒤 앱이 새로 쥔 프로젝트의 결제 구성');assert.equal(backend.prepaidNow(),true,'크몽 선결제도 함께(2차 구현 검수 CA1)');
  const receipt=await backend.submit({...emptyAnswers(),package:backend.paidNow()});
  assert.equal(receipt.number,'P-1218-ABCD');assert.equal(receipt.prepaid,true);assert.equal(calls.at(-1)[3],'s30','맞춘 구성으로 보낸다');
  const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
  assert.match(flow,/prepaid=!!backend\.prepaidNow\?\.\(\)/,'맞출 때 크몽 선결제 표시도 함께');
  assert.match(flow,/const again=\$\('\[data-do="next"\]'\);if\(again\)again\.disabled=false;\$\('\[data-next-label\]'\)\.textContent=t\('다시 보내기'\);showError\(t\(error\.message\)\);return;\}/,'다시 그리지 못해도 단추를 되살린다(2차 구현 검수 CA4)');
});

// 직원 화면의 초대코드(아스트라 초대코드 GA4 · GA7): 다른 직원 창이 초대를 새로 만들거나 끊으면 이 창의 낡은 코드를 비우고,
// 보드의 안부 복사는 코드를 몰라 빈 글이 되면 복사하지 않고 알린다.
test('직원 화면: 코드를 받은 초대가 바뀌면 낡은 코드를 비우고, 빈 안부 문구는 복사하지 않는다',async()=>{
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.equal((app.match(/s\.inviteFor=typeof result\.project\?\.inviteExpiresAt==='string'\?result\.project\.inviteExpiresAt:'';/g)||[]).length,2,'코드를 받는 두 자리(크몽 주문 방 · 데스크)가 그 초대의 기한을 적는다');
  assert.match(app,/s\.project=result\.project;\/\*[^*]*\*\/if\(s\.mode==='staff'&&s\.inviteFor&&\(s\.project\.inviteExpiresAt\|\|''\)!==s\.inviteFor\)\{s\.inviteUrl='';s\.inviteCode='';s\.inviteFor='';\}/,'새로 받은 프로젝트의 초대가 다르면 비운다');
  assert.match(app,/after:async\(\)=>\{s\.inviteUrl='';s\.inviteCode='';s\.inviteFor='';closeDialog\(\);/,'끊을 때도 함께 비운다');
  assert.match(app,/const msg=h\.renderKakaoMessage\('nudge',proj,\{templates:s\.opsSettings\?\.kakaoTemplates\}\);\s*\/\/[^\n]*\n\s*if\(!msg\)\{notice\('이 안부 문구에는 초대코드가 들어가요\.[^']*'\);return;\}\s*return copyText\(msg\)/,'빈 안부 문구는 복사하지 않는다');
  // 코드 자리가 든 틀에 코드가 없으면 빈 글이 된다(보드가 기대는 규칙).
  assert.equal(renderKakaoMessage('nudge',kmongRoom(),{templates:{nudge:'{customer}님, 초대코드 {code}로 들어와 주세요.'}}),'');
});
