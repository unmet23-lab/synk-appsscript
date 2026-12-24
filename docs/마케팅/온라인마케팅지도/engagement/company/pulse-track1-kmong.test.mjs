// 12-07 Track 1(PULSE 크몽 판매 직전 보완): 크몽 선결제 입구 · 이중 결제 안내 차단, 수정 경계선 · 모델 권리 · 응답 시간, 크몽 메시지 한 줄 · 동의 분리 · 납품 완료 카드, 진단서 카드.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {applyRequestAction,requestView,normalizeRequestAnswers,emptyRequestAnswers} from './pulse-requests.mjs';
import {customerRoomFacts} from './pulse-room-facts.mjs';
import {AUDIT_DISCLAIMER,auditCoreHash} from './pulse-audit.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {PULSE_AUTO_REPLY_FALLBACK} from './pulse-auto-reply.mjs';
import {pulseFollowupReason,pulseMailCompose} from './pulse-mail.mjs';
import {requestClock} from './pulse-personas.mjs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {roomModel,roomState,payState,deskModel,directionModel}=await import('./public/pulse-app/room-view.mjs');
const {doneGuideLines}=await import('./public/pulse-app/film-views.mjs');
const {roomView}=await import('./public/pulse-app/film-views.mjs');
const {deskView,kmongLines}=await import('./public/pulse-app/desk-view.mjs');
const {dialogContent}=await import('./public/pulse-app/views.mjs');
const {stepView}=await import('./public/pulse-app/request-flow.mjs');
const {STEPS,emptyAnswers,answersForServer,TRUST_GUIDE,REVISION_BOUNDARY,MODEL_USE,RESPONSE_TIME}=await import('./public/pulse-app/request-data.mjs');
const en=(await import('./public/pulse-app/i18n/en.mjs')).default,{setLocale}=await import('./public/pulse-app/i18n.mjs');

const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-07T01:00:00.000Z'};
const answers=(extra={})=>({...emptyRequestAnswers(),name:'바삭칩',kind:'food',channels:['shorts'],package:'s15',oneThing:'한 봉지 30g이라 가볍게',contactName:'김합성',email:'buyer@pulse-synthetic.test',...extra});
const studioOf=(request={})=>({...emptyPulseStudio(),request:{schemaVersion:1,number:'P-1207-ABCD',status:'submitted',submittedAt:'2026-12-07T00:00:00.000Z',answers:answers(),files:[],asks:[],notes:[],rounds:[],...request}});
const act=(studio,input,{staff=true,row={stage:'received'}}={})=>applyRequestAction({studio,row,input,staff,stamp});
const unescape=html=>html.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");

// 줄 끝에서 갈라지지 않게 묶은 조각(12-24)은 걷어 내고 글만 견준다.
const whole=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replaceAll('\u00a0· ',' · ');

test('크몽 선결제: 의뢰서 확인 전에도 크몽 주문 번호로 결제를 확인하고, 손님 보기에는 크몽 결제 사실만 내린다',()=>{
  const studio=studioOf();
  assert.throws(()=>act(studio,{action:'payment_confirm'}),error=>error.status===409&&/의뢰서 확인을 먼저/.test(error.message),'선결제가 아니면 확인 전에는 받지 않는다');
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true,channel:'direct'}),/크몽에서 받은 결제만/);
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:'yes'}),/선결제 값/);
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true,kmongOrderNo:'<script>'}),/4~40자/);
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true},{staff:false}),error=>error.status===403);
  // 12-18 크몽 직통 입구: 손님이 쓰는 중(writing)인 의뢰서에도 선결제를 적는다. 보내기 전이라 받으실 날은 비워 두고, 끝난 의뢰(취소)는 그대로 막는다.
  // 쓰는 중인 의뢰서의 구성 칸은 손님이 고르는 중인 값이라 결제 구성으로 삼지 않는다 — 산 구성을 함께 받아야 한다(구현 검수 CB1).
  assert.throws(()=>act(studioOf({status:'writing'}),{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-4321'}),error=>error.status===400&&/쓰는 중이에요/.test(error.message));
  const writing=studioOf({status:'writing'});act(writing,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-4321',package:'s30'});assert.deepEqual([writing.request.status,writing.request.payment.status,writing.request.payment.prepaid,writing.request.payment.dueDate,writing.request.answers.package],['writing','confirmed',true,undefined,'s30']);
  // 쓰는 중에 결제가 확인된 뒤 옛 화면이 앞 구성을 실어 와도 결제한 구성으로 받는다 — 정규화 전에 맞춰 사진 · 영상 칸이 결제 구성을 따른다(구현 검수 CB2).
  act(writing,{action:'request_save',answers:answers({package:'s15',oneThing:'두 번 톡'})},{staff:false});assert.deepEqual([writing.request.answers.package,writing.request.answers.oneThing],['s30','두 번 톡']);
  // 보내기는 바꿔치지 않는다: 옛 화면이 앞 구성으로 보내면 409로 돌려보내고 의뢰서는 쓰는 중 그대로 둔다 — 결제 구성으로 맞춘 확인 화면을 본 뒤 다시 보낸다(구현 검수 B1).
  assert.throws(()=>act(writing,{action:'request_submit',answers:answers({package:'s15',consent:true,rights:true})},{staff:false}),error=>error.status===409&&/결제하신 구성으로 맞췄어요/.test(error.message));assert.deepEqual([writing.request.status,writing.request.answers.package],['writing','s30']);
  act(writing,{action:'request_submit',answers:answers({package:'s30',consent:true,rights:true})},{staff:false});assert.deepEqual([writing.request.status,writing.request.answers.package],['submitted','s30']);
  // 보낸 뒤에도 쓰는 중에 적은 선결제(상태 · 선결제 · 크몽 주문 번호)가 그대로 남는다(12-19 검수 GA5).
  assert.deepEqual([writing.request.payment.status,writing.request.payment.prepaid,writing.request.payment.kmongOrderNo],['confirmed',true,'2026-4321']);
  assert.throws(()=>act(studioOf({status:'cancelled'}),{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-4321'}),error=>error.status===409);
  // 크몽 선결제는 주문 번호가 있어야 한다(GC5).
  assert.throws(()=>act(studioOf(),{action:'payment_confirm',prepaid:true}),error=>error.status===400&&/크몽 주문 번호를 함께/.test(error.message));
  assert.throws(()=>act(studioOf(),{action:'payment_confirm',prepaid:true,kmongOrderNo:''}),/크몽 주문 번호를 함께/);
  // 머리말 「no」는 구분자가 있을 때만 걷는다 — NO-1234는 그대로, 하이픈으로 시작하거나 끝나는 번호는 받지 않는다(GC6).
  for(const bad of ['-1234','1234-','NO-','no -1234'])assert.throws(()=>act(studioOf(),{action:'payment_confirm',prepaid:true,kmongOrderNo:bad}),/4~40자/,bad);
  for(const [typed,kept] of [['크몽 주문번호: 2026-12345','2026-12345'],['AB-NO12','AB-NO12'],['No. 778899','778899'],['NO-1234','NO-1234'],['no-5678','no-5678'],['주문번호 #2026-777','2026-777'],['NOTE1234','NOTE1234']]){const one=studioOf();act(one,{action:'payment_confirm',prepaid:true,kmongOrderNo:typed});assert.equal(one.request.payment.kmongOrderNo,kept,typed);}
  act(studio,{action:'payment_confirm',prepaid:true,kmongOrderNo:'주문번호 #2026-12345',amount:290000,net:250000,ref:'메모'});
  const pay=studio.request.payment;
  // 의뢰서 확인(필수 자료 확인) 전의 선결제는 받으실 날을 미리 정하지 않는다 — 자료가 다 모인 날(의뢰서 확인)부터 센다(GC4).
  assert.deepEqual([pay.status,pay.channel,pay.prepaid,pay.kmongOrderNo,pay.amount,pay.dueDate],['confirmed','kmong',true,'2026-12345',290000,undefined],'의뢰서 확인 전에는 받으실 날이 비어 있다');
  // 담당자가 날을 직접 고르면 그 날을 쓴다.
  const picked=studioOf();act(picked,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-55555',dueDate:'2026-12-24'});assert.equal(picked.request.payment.dueDate,'2026-12-24');
  assert.equal(studio.request.status,'submitted','의뢰서 확인은 그대로 담당자 몫');assert.equal(studio.request.confirmedAt,undefined);
  assert.equal(studio.request.paymentLog.at(-1).prepaid,true);
  const view=requestView(studio);
  assert.deepEqual(view.payment,{status:'confirmed',confirmedAt:stamp.at,amount:290000,channel:'kmong',prepaid:true,kmongOrderNo:'2026-12345'});
  assert.equal(view.paymentLog,undefined);assert.doesNotMatch(JSON.stringify(view),/250000|"net"|"ref"|메모|담당자/,'실수령 · 입금 메모 · 담당자 이름은 내리지 않는다');
  assert.equal(requestView(studio,{staff:true}).kmongPrepaid,true);assert.equal(requestView(studio,{staff:true}).auditCards,true);
  // 이중 결제 안내 차단: 결제 요청 · 두 번째 확인은 받지 않는다.
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true}),/이미 확인/);
  act(studio,{action:'request_confirm'});
  assert.equal(studio.request.payment.dueDate,'2026-12-17','의뢰서를 확인한 날(KST)부터 패키지 기간으로 받으실 날을 정한다');
  act(picked,{action:'request_confirm'});assert.equal(picked.request.payment.dueDate,'2026-12-24','담당자가 고른 날은 그대로');
  assert.throws(()=>act(studio,{action:'payment_request',amount:290000,guide:'계좌'}),/이미 확인/);
  // 크몽이 아닌 결제는 받은 곳을 내리지 않는다(옛 손님 보기 그대로).
  const direct=studioOf({status:'confirmed',confirmedAt:stamp.at,payment:{status:'confirmed',channel:'direct',confirmedAt:stamp.at,net:1,ref:'x'}});
  assert.deepEqual(requestView(direct).payment,{status:'confirmed',confirmedAt:stamp.at});
  // 12-03 전에 받은 곳만 크몽으로 적힌 직접 결제(선결제 · 주문 번호 없음)는 손님 보기에서 크몽으로 보이지 않는다(CC6).
  const legacy=studioOf({status:'confirmed',confirmedAt:stamp.at,payment:{status:'confirmed',channel:'kmong',confirmedAt:stamp.at}});
  assert.deepEqual(requestView(legacy).payment,{status:'confirmed',confirmedAt:stamp.at});
});

test('크몽 선결제 뒤 글 콘티를 승인하면 결제 차례 없이 장면 이미지로 가고, 방 · 방향 카드 · 요약에 「크몽 결제 확인됨」만 보인다',()=>{
  const kmong={status:'confirmed',confirmedAt:'2026-12-07T01:00:00.000Z',dueDate:'2026-12-17',channel:'kmong',prepaid:true,kmongOrderNo:'2026-12345'};
  const option=(id,name)=>({id,name,sentence:'한 문장',flow:[{at:'0:00',text:'시작'}],why:'',assetId:'',recommended:false});
  const direction={round:1,at:'2026-12-07T02:00:00.000Z',status:'chosen',chosenId:'o1',lead:'두 방향',options:[option('o1','가'),option('o2','나')],modelId:'M11',price:390000,dueDate:'2026-12-20',revisions:2};
  const project=request=>({id:'p1',title:'바삭칩',ownerName:'김하늘',stage:'planning',revision:3,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{status:'confirmed',number:'P-1207-ABCD',submittedAt:'2026-12-07T00:00:00.000Z',confirmedAt:'2026-12-07T00:30:00.000Z',answers:{...emptyAnswers(),name:'바삭칩',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],rounds:[],paymentGuide:true,payment:kmong,...request}}});
  const approved=project({directionProposal:direction,rounds:[{round:1,kind:'script',sentAt:'2026-12-07T03:00:00.000Z',approvedAt:'2026-12-07T04:00:00.000Z',scenes:[]}],scriptApprovedAt:'2026-12-07T04:00:00.000Z'});
  const r=approved.studio.request;
  assert.equal(payState(r),false);assert.equal(roomState(approved),'prepare-images');assert.notEqual(customerRoomFacts(approved).state,'pay');
  const html=unescape(roomView(roomModel(approved),{bar:false}));
  assert.match(html,/크몽에서 먼저 결제하신 주문이라 바로 컷마다 장면 이미지를 만들어요/);
  assert.match(html,/<small>결제<\/small><span>크몽 결제 확인됨<\/span>/,'지난 결정 줄의 결제 칩');
  assert.doesNotMatch(html,/sx-pay"|받는 계좌|결제해 주세요|39만원/,'결제 카드 · 계좌 · 다른 금액 안내가 없다');
  assert.ok(roomModel(approved).brief.some(([key,value])=>key==='결제'&&value==='크몽 결제 확인됨'),'방 요약(의뢰서 서랍)');
  // 방향을 고른 뒤 펼친 방향 카드: 값 칸 대신 결제 · 크몽 결제 확인됨.
  const chosen=project({directionProposal:direction});
  const chosenHtml=unescape(roomView(roomModel(chosen),{bar:false}));
  assert.match(chosenHtml,/<dt class="sx-small">결제<\/dt><dd class="sx-serif">크몽 결제 확인됨<\/dd>/);assert.doesNotMatch(chosenHtml,/39만원/);
  assert.match(chosenHtml,/결제는 이미 확인했으니 보시고 맞으면 바로 장면 이미지를 만들어요/);
});

test('수정 경계선 · 모델 권리 분리 · 응답 시간이 화면 · 자동 안내 · 크몽 글에서 같다',()=>{
  const refund=TRUST_GUIDE.find(item=>item.id==='process-refund').a,model=TRUST_GUIDE.find(item=>item.id==='model-rights').a;
  assert.ok(refund.includes(REVISION_BOUNDARY),'권리와 안전 안내에 수정 경계선');
  assert.ok(refund.startsWith(RESPONSE_TIME),'권리와 안전 안내에 응답 시간');
  // 12-10 호칭 통일: 기본 출연 모델은 「한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델」, 브랜드 몫은 「브랜드 전용 모델 · 별도 맞춤 인물 계약」이다.
  assert.match(model,/한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델/);assert.match(model,/브랜드 전용 모델을 별도 맞춤 인물 계약으로/);assert.match(MODEL_USE,/한 브랜드 전용이 아니라 여러 브랜드가 함께 쓰는 가상 모델/);assert.match(MODEL_USE,/브랜드 전용 모델은 별도 맞춤 인물 계약으로/);
  for(const text of [model,MODEL_USE])assert.doesNotMatch(text,/비전속|전속 모델|전용 인물 계약/,'화면 권리 안내에 전속 · 비전속 호칭이 섞이지 않는다');
  assert.equal(PULSE_AUTO_REPLY_FALLBACK,'문의 잘 받았어요. 담당자에게 바로 전달했고, 평일 오전 10시부터 저녁 7시 사이 두 시간 안에 이 화면에서 답을 드릴게요.');
  for(const key of [REVISION_BOUNDARY,MODEL_USE,RESPONSE_TIME,refund,model])assert.ok(Object.hasOwn(en,key),'영어 사전: '+key.slice(0,20));
  const kmongUrl=new URL('../../../크몽_상품글_20261029/ad_video.json',import.meta.url);
  if(existsSync(kmongUrl)){
    const kmong=JSON.parse(readFileSync(kmongUrl,'utf8'));
    const text=[kmong.serviceDescription,kmong.revisionPolicy,...kmong.faq.map(item=>item.question+' '+item.answer)].join('\n');
    assert.match(text,/주문 결제와 필수 자료가 다 모인 날부터 주말·공휴일을 포함한 달력 기준으로 STANDARD 10일 · DELUXE 14일 · PREMIUM 21일/);
    assert.match(text,/제작상 오류는 수정 횟수에서 빼지 않고 끝까지 바로잡아 드립니다/);assert.match(text,/기획 방향이나 대본 자체를 바꾸실 때는 추가 주문으로 진행합니다/);
    assert.match(text,/평일 오전 10시부터 저녁 7시 사이 두 시간 안에/);
    // GD1: 크몽 원고는 구 호칭(비전속 가상 모델 · 전용 인물 계약)과 새 호칭(여러 브랜드가 함께 쓰는 가상 모델 · 브랜드 전용 모델) 모두 받는다.
    // 호칭과 상관없이 상업 이용 범위(온라인 광고 · SNS · 자사몰 · 상세페이지)와 별도 브랜드 전용 계약 조건은 반드시 있어야 한다.
    assert.match(text,/비전속 가상 모델|여러 브랜드가 함께 쓰는 (?:비전속 )?가상 모델/,'공용 가상 모델 안내');
    assert.match(text,/(?:비전속 가상 모델|여러 브랜드가 함께 쓰는 (?:비전속 )?가상 모델)이라,? 온라인 광고\s*[·,]\s*SNS\s*[·,]\s*자사몰\s*[·,]\s*상세페이지에 상업적으로 쓰실 수 있습니다/,'상업 이용 범위');
    assert.match(text,/브랜드 (?:전속|전용) 모델을 별도 (?:전용 인물|맞춤 인물|브랜드 전용) 계약으로 만들어 드립니다/,'별도 브랜드 전용 계약 조건');
    assert.deepEqual(kmong.packages.map(item=>item.price),[290000,590000,1290000]);assert.match(text,/기업 캠페인은 250만원부터/);
    assert.doesNotMatch(text,/https?:\/\/|synk\.im|할인|정가|취소선|→\s*\d/,'notToClaim: 외부 주소 · 취소선 정가 비교 없음');
    assert.doesNotMatch(text,/Seedance|Higgsfield|Kling|Sora|Veo|Claude|GPT|Gemini|Suno/i,'도구 이름 없음');
  }
});

test('후속 안내 메일 동의는 선택이고 기본 꺼짐이며 접수와 따로다',()=>{
  assert.equal(normalizeRequestAnswers({}).marketingConsent,false);assert.equal(normalizeRequestAnswers({marketingConsent:true}).marketingConsent,true);
  assert.equal(normalizeRequestAnswers({marketingConsent:'yes'}).marketingConsent,false);
  assert.equal(emptyAnswers().marketingConsent,false);
  assert.equal('marketingConsent' in answersForServer(emptyAnswers()),false,'끈 값은 보내지 않는다(옛 서버 호환)');
  assert.equal(answersForServer({...emptyAnswers(),marketingConsent:true}).marketingConsent,true);
  const html=stepView('review',{...emptyAnswers(),name:'바삭칩',package:'s15'},STEPS.find(step=>step.id==='review'),0,STEPS.length,{});
  const box=html.match(/<label class="sx-tick is-optional"[^>]*><input type="checkbox" data-bind="marketingConsent" ?>/);
  assert.ok(box,'선택 칸, 기본 꺼짐');assert.match(whole(html),/제작 완료 후 후속 활용 안내와 새 소식을 메일로 받아 볼게요 \(선택\)/);assert.match(html,/고르지 않으셔도 접수와 제작은 똑같이 진행돼요/);
  assert.ok(html.indexOf('data-bind="rights"')<html.indexOf('data-bind="marketingConsent"'),'필수 동의 둘 뒤에 따로 선다');
});

test('진단서: 접수하면 1차판이 생기고, 담당자 정밀판(request_audit)으로 바뀌며, 손님 방에 접힌 카드로 보인다',()=>{
  const studio=studioOf({status:'writing',number:'',submittedAt:undefined});
  applyRequestAction({studio,row:{stage:'received'},input:{action:'request_submit',answers:{...answers({facts:'다이어트에 최고'}),consent:true,rights:true}},staff:false,stamp});
  const auto=studio.request.auditCard;assert.equal(auto.source,'auto');assert.equal(auto.disclaimer,AUDIT_DISCLAIMER);assert.ok(auto.risks.some(item=>item.word==='다이어트 효과'));
  assert.throws(()=>act(studio,{action:'request_audit',auditCard:{strengths:['a']}},{staff:false}),error=>error.status===403);
  act(studio,{action:'request_audit',manual:true,auditCard:{strengths:['바삭한 소리','30g 한 봉지'],risks:[{word:'다이어트',why:'일반 식품',suggest:'가볍게 한 끼'}],hooks:[{type:'visual',line:'봉지를 여는 소리로 시작'}]}});
  assert.equal(studio.request.auditCard.source,'ai');assert.equal(studio.request.auditCard.by,'담당자');
  assert.equal(requestView(studio).auditCard.by,undefined,'담당자 이름은 손님 보기에 내리지 않는다(CC5)');assert.equal(requestView(studio,{staff:true}).auditCard.by,'담당자');
  // 손님이 핵심 진단 입력을 그대로 두고 다시 제출하면 정밀판은 덮지 않는다.
  applyRequestAction({studio,row:{stage:'received'},input:{action:'request_submit',answers:{...answers({facts:'다이어트에 최고'}),consent:true,rights:true}},staff:false,stamp});
  assert.equal(studio.request.auditCard.source,'ai');
  assert.deepEqual(requestView(studio).auditCard.strengths,['바삭한 소리','30g 한 봉지']);
  const p={id:'p1',title:'바삭칩',stage:'received',revision:1,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:requestView(studio)}};
  const html=unescape(roomView(roomModel(p),{bar:false}));
  assert.match(html,/<details class="sx-audit" data-room-in data-audit><summary><span class="sx-small">내 제품 광고 진단서 · 담당자 확인판<\/span><b class="sx-body">살릴 강점 2가지 · 조심할 표현 1가지 · 첫 3초 1가지<\/b><\/summary>/);
  assert.match(html,/시각 임팩트형<\/span> 봉지를 여는 소리로 시작/);assert.match(html,/법률 자문이 아닙니다/);
  assert.equal(roomModel({...p,studio:{...p.studio,request:{...p.studio.request,auditCard:{strengths:'x'}}}}).audit,null,'꼴이 어긋나면 그리지 않는다');
});

test('납품 완료 카드: 크몽 주문은 구매확정 안내가 맨 앞, 매체별 세 줄, 다음 주문, 무료 1분 실습(새 탭 · noopener), 작품 소개 동의는 따로',()=>{
  const at='2026-12-07T05:00:00.000Z';
  const done=(payment,closeout={})=>({id:'p1',title:'바삭칩',stage:'delivered',revision:9,messages:[],versions:[{id:'v1',kind:'preview',label:'1차',createdAt:at,approvedAt:at},{id:'f1',kind:'final',label:'최종',createdAt:at,approvedPreviewId:'v1'}],closeout:{deliveryKey:'k1',receipt:{confirmedAt:at},files:[],...closeout},studio:{assets:[],scenes:[],comments:[],request:{status:'confirmed',number:'P-1207-ABCD',submittedAt:at,approvedAt:at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15'},files:[],asks:[],rounds:[],payment}}});
  const kmongHtml=unescape(roomView(roomModel(done({status:'confirmed',channel:'kmong',prepaid:true},{portfolioConsent:''})),{bar:false}));
  const card=kmongHtml.slice(kmongHtml.indexOf('<section class="sx-done"'),kmongHtml.indexOf('</section>',kmongHtml.indexOf('<section class="sx-done"')));
  assert.ok(card.startsWith('<section class="sx-done" data-room-in><p class="sx-body sx-done-kmong" data-done-kmong>크몽에서 작업물 확인 후 구매확정을 눌러 주세요. 사용해 보신 솔직한 후기는 다음 개선에 큰 도움이 돼요.</p>'),'구매확정 안내가 맨 앞');
  assert.doesNotMatch(card,/별점|5점|리뷰 이벤트|적립|쿠폰|사은품|할인/,'대가성 후기 유도 표현 없음');
  // 15초 패키지에 최종 파일 하나(이름에 비율 없음): 비율을 미루어 9:16이라 하지 않고(GA17 v4-r2) 일반 안내로 — 받지 않은 가로 · 클린본을 올리라고 하지 않는다(GA5).
  assert.doesNotMatch(card,/릴스 · 쇼츠: 9:16 세로/);assert.match(card,/받으신 파일의 화면 비율에 맞춰/);assert.doesNotMatch(card,/유튜브: 16:9 가로/);assert.doesNotMatch(card,/상세페이지: 자막 없는 판/);
  assert.match(card,/이미 만든 모델과 제품 자료 그대로 첫 3초를 바꾸거나, 구매 전 자주 묻는 질문에 답하는 후속편을 이어 만들 수 있어요\./);
  assert.match(card,/크몽에서 안전결제로 다시 주문해 주시면/);
  const links=[...card.matchAll(/<a [^>]*>/g)].map(match=>match[0]);
  assert.deepEqual(links,['<a class="sx-link" href="https://synk.im/shift/ai-one-task/?role=shop&task=adCopy" target="_blank" rel="noopener noreferrer">'],'바깥 링크는 무료 실습 하나');
  assert.ok(card.indexOf('무료 1분 실습 열기')>card.indexOf('후속편을 이어 만들 수 있어요'),'실습 다리는 다음 주문 뒤(2순위)');
  assert.match(card,/data-action="portfolio-consent" data-value="allow">공개하신 뒤에 소개해도 좋아요/);assert.match(card,/data-value="decline">소개하지 말아 주세요/);
  const directHtml=unescape(roomView(roomModel(done({status:'confirmed',channel:'direct'},{portfolioConsent:'allow'})),{bar:false}));
  const direct=directHtml.slice(directHtml.indexOf('<section class="sx-done"'),directHtml.indexOf('</section>',directHtml.indexOf('<section class="sx-done"')));
  assert.doesNotMatch(direct,/크몽/,'직접 건은 크몽 말이 없다');assert.match(direct,/아래 <span class="sx-nw">「다음<\/span> 편 <span class="sx-nw">묻기」로<\/span> 담당자에게/);assert.match(direct,/작품 소개: 공개하신 뒤에 소개해도 좋다고 하셨어요/);
  const legacy=unescape(roomView(roomModel(done({status:'confirmed'})),{bar:false}));assert.doesNotMatch(legacy,/data-done-portfolio/,'작품 소개 칸을 모르는 서버에는 단추가 없다');
  // 수령 확인 창: 작품 소개 동의는 수령 확인 칸과 다른 선택 칸(기본 아무것도 고르지 않음).
  const dialog=dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[],portfolio:true});
  assert.match(whole(dialog),/<fieldset class="receipt-portfolio"><legend>완성한 광고를 SYNK PULSE 작품으로 소개해도 될까요\? \(선택\)<\/legend>/);
  assert.doesNotMatch(dialog,/name="portfolioConsent"[^>]*checked/);assert.match(dialog,/name="confirmed" value="yes" required/);
  assert.doesNotMatch(dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[]}),/receipt-portfolio/);
  // 아직 고르지 않은 동의(빈 글자 '')에도 고르는 칸이 보인다(CB9). 옛 서버(null)에는 없다.
  assert.match(dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[],portfolio:''}),/<fieldset class="receipt-portfolio">/);
  assert.doesNotMatch(dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[],portfolio:null}),/receipt-portfolio/);
  // 받은 파일 · 패키지에 맞는 매체별 안내(GA5).
  const guide=(pkg,labels,payment={status:'confirmed',channel:'direct'},ids=[])=>{const p=done(payment,{portfolioConsent:''});p.studio.request.answers.package=pkg;p.versions=[p.versions[0],...labels.map((label,i)=>({id:'f'+i,kind:'final',label,createdAt:at,approvedPreviewId:'v1',...(ids[i]?{requirementId:ids[i]}:{})}))];const html=unescape(roomView(roomModel(p),{bar:false}));const start=html.indexOf('<section class="sx-done"');return html.slice(start,html.indexOf('</section>',start));};
  const all=guide('s30',['세로 9:16','가로 16:9','편집용'],undefined,['video','cut15','video-clean']);
  assert.match(whole(all),/릴스 · 쇼츠: 9:16 세로/);assert.match(whole(all),/유튜브: 16:9 가로/);assert.match(all,/상세페이지: 자막 없는 판/);
  // 이름에 클린본이라고 적혀 있어도 납품 준비가 남긴 종류가 아니면 말하지 않는다(195 셋째 검수 GA6).
  assert.doesNotMatch(guide('s30',['세로 9:16','가로 16:9','클린본(자막 없음)']),/상세페이지: 자막 없는 판/);
  const plain=guide('s30',['최종본']);
  assert.doesNotMatch(plain,/9:16 세로 파일을 그대로|16:9 가로 파일을 올리고|자막 없는 판을 넣고/);
  // 자막 없는 판은 이번 납품에 실제로 담긴 때만 말한다(195 검수 GC6: 상품 이름만으로 단정하지 않는다). 「있다면」으로 미루지도 않는다(195판 P2-7).
  assert.match(plain,/받으신 파일의 화면 비율에 맞춰 릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\.<\/p>/);assert.doesNotMatch(plain,/자막 없는 판은|있다면/);
  const pair=guide('s30',['최종본','최종본 둘째'],undefined,['video','video-clean']);
  assert.match(pair,/받으신 파일의 화면 비율에 맞춰 릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\. 자막 없는 판은 상세페이지에 넣거나 다시 편집할 때 쓰실 수 있어요\./);assert.doesNotMatch(pair,/있다면/);
  const corp=guide('corp',['최종 영상']);assert.match(corp,/받으신 파일의 화면 비율에 맞춰 릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\.<\/p>/);assert.doesNotMatch(corp,/자막 없는 판은/);
  const wide=guide('s15',['유튜브용 가로']);assert.match(whole(wide),/유튜브: 16:9 가로/);assert.doesNotMatch(wide,/릴스 · 쇼츠: 9:16/);
  assert.doesNotMatch(guide('photo',['최종 사진']),/data-done-guide/,'사진은 매체별 영상 안내가 없다');
  // 받은 곳만 크몽인 옛 직접 결제(선결제 · 주문 번호 없음)는 크몽 구매확정 안내를 띄우지 않는다(CC6).
  assert.doesNotMatch(guide('s15',['최종본'],{status:'confirmed',channel:'kmong'}),/data-done-kmong/);
  assert.match(guide('s15',['최종본'],{status:'confirmed',channel:'kmong',kmongOrderNo:'2026-1'}),/data-done-kmong/);
});

test('직원 화면: 크몽 선결제 확인 단추, 크몽 메시지 네 매듭 한 줄과 복사 단추(외부 링크 · 계좌 없음)',()=>{
  const at='2026-12-07T05:00:00.000Z';
  const base=request=>({id:'p1',title:'바삭칩',stage:'planning',revision:3,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{schemaVersion:1,number:'P-1207-ABCD',status:'submitted',submittedAt:at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentFlow:true,kmongPrepaid:true,...request}}});
  const desk=p=>deskView({...deskModel(p),queue:[],canEdit:true},{bar:false});
  assert.match(desk(base()),/data-kmong-prepaid[\s\S]*data-action="desk-kmong-prepaid"/);
  assert.doesNotMatch(desk(base({kmongPrepaid:undefined})),/data-kmong-prepaid/,'이 서버가 모르면 단추가 없다');
  const paid=base({status:'confirmed',confirmedAt:at,payment:{status:'confirmed',channel:'kmong',prepaid:true,confirmedAt:at},directionProposal:{round:1,status:'chosen',options:[],revisions:2},rounds:[{round:1,kind:'script',approvedAt:at,scenes:[]}]});
  const html=desk(paid);
  assert.doesNotMatch(html,/data-kmong-prepaid/,'확인한 뒤에는 선결제 단추가 없다');
  // 매듭 전 줄(최종본 납품 전)은 복사 단추가 꺼져 있고 글도 싣지 않는다(GA4).
  assert.match(html,/data-kmong-lines/);assert.equal((html.match(/data-action="desk-kmong-copy"/g)||[]).length,3);
  assert.match(html,/최종본 납품 완료<\/b> <span class="desk-at">\(아직 이 매듭 전\)<\/span><button type="button" class="btn-line" disabled>복사<\/button>/);
  assert.doesNotMatch(html,/data-text="[^"]*구매확정/,'납품 전 구매확정 안내는 복사되지 않는다');
  // 약정 횟수를 모르면 수정 횟수 줄도 꺼진다(「정한회」 같은 깨진 문장 없음).
  const noRevisions=desk(base({status:'confirmed',confirmedAt:at,payment:{status:'confirmed',channel:'kmong',prepaid:true,confirmedAt:at},answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'corp'}}));
  assert.doesNotMatch(noRevisions,/정한회|null회/);
  // 사진 상품은 글 콘티 · 영상 대신 첫 장 · 사진으로 말한다.
  const photoLines=kmongLines({...deskModel(paid),photo:true,rounds:[{round:1,kind:'images',approvedAt:at}],delivered:true});
  assert.deepEqual(photoLines.map(item=>[item.label,item.ready]),[['방향 제안',true],['첫 장 승인 확인',true],['수정 횟수 안내',true],['최종 사진 납품 완료',true]]);
  assert.doesNotMatch(photoLines.map(item=>item.text).join(' '),/글 콘티|영상/);assert.match(photoLines[2].text,/사진이 나온 뒤 수정은 2회예요/);
  // 의뢰서 확인 전 크몽 선결제도 결제 상태 · 크몽 주문 번호 · 취소 길이 보인다(CA3).
  const early=desk(base({payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'2026-12345',confirmedAt:at}}));
  assert.match(early,/결제 확인 · [^<]*크몽 선결제 주문 2026-12345/);assert.match(early,/data-action="desk-pay-cancel"/);
  const lines=kmongLines(deskModel(paid));
  assert.deepEqual(lines.map(item=>[item.id,item.ready]),[['direction',true],['script',true],['revisions',true],['final',false]]);
  assert.match(lines[2].text,/수정은 2회예요/);assert.ok(lines.every(item=>item.text.startsWith('[SYNK PULSE (접수 P-1207-ABCD)]')));
  assert.doesNotMatch(lines.map(item=>item.text).join('\n'),/https?:|synk\.im|계좌|입금/);
  assert.doesNotMatch(desk(base({status:'confirmed',payment:{status:'confirmed',channel:'direct',confirmedAt:at}})),/data-kmong-lines/,'직접 결제 건에는 없다');
  const dialog=dialogContent('desk-kmong-prepaid',{});assert.match(dialog,/data-form="desk-kmong-prepaid"/);assert.match(dialog,/name="kmongOrderNo"[^>]*required/);
});

// GC3 · CC3: 담당자는 진행 메일(mailOff)은 켜 둔 채 후속 안내 수신 동의만 거둘 수 있다. 손님이 하지 않은 동의를 켜지는 못한다.
test('담당자 연락처 고치기: 후속 안내 동의만 거두고 진행 메일은 그대로, 거둔 동의로는 후속 메일을 보내지 않는다',()=>{
  const studio=studioOf({status:'confirmed',answers:answers({marketingConsent:true})});
  assert.throws(()=>act(studio,{action:'request_contact',marketingConsent:true}),/거두기만/);
  assert.throws(()=>act(studio,{action:'request_contact',marketingConsent:'no'}),/거두기만/);
  act(studio,{action:'request_contact',marketingConsent:false});
  const contact=studio.request.contact;assert.equal(contact.marketingWithdrawn,true);assert.equal(contact.mailOff,false,'진행 메일은 그대로');assert.equal(typeof contact.marketingWithdrawnAt,'string');
  act(studio,{action:'request_contact',mailOff:true});assert.equal(studio.request.contact.marketingWithdrawn,true,'다른 칸을 고쳐도 거둔 동의는 그대로');
  assert.equal(requestView(studio).contact,undefined,'손님 보기에는 내리지 않는다');
  const row={stage:'delivered',studio:{request:{...studio.request,contact:{...studio.request.contact,mailOff:false}}}};
  assert.equal(pulseFollowupReason(row,'followup_3d','2026-12-20T00:00:00.000Z'),'no_consent');
});

// 12-07 Track 1 v2 교차 검수(GPT 6.2 + Claude Fable 5.2) 보완.
test('v2 납품 완료 카드: 지금 납품 묶음 파일만 · 쇼츠 9:16은 세로만 · 사진은 실습 다리 없음 · 크몽 도우미의 납품 판정 · 동의 단추 포커스',()=>{
  const at='2026-12-07T05:00:00.000Z';
  const project=(versions,extra={})=>({id:'p1',title:'바삭칩',stage:'delivered',revision:9,messages:[],versions,closeout:{deliveryKey:'k1',receipt:{confirmedAt:at},files:[],portfolioConsent:''},studio:{assets:[],scenes:[],comments:[],request:{status:'confirmed',number:'P-1207-ABCD',submittedAt:at,approvedAt:at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s30'},files:[],asks:[],rounds:[],payment:{status:'confirmed',channel:'direct'}}},...extra});
  // GA4 · CA3: 앞 시안의 가로 최종본은 지금 묶음이 아니다.
  const old=[{id:'v1',kind:'preview',label:'1차',createdAt:at,approvedAt:at},{id:'f0',kind:'final',label:'가로 16:9',createdAt:at,approvedPreviewId:'v1'},{id:'v2',kind:'preview',label:'2차',createdAt:at,approvedAt:at},{id:'f1',kind:'final',label:'세로 9:16',createdAt:at,approvedPreviewId:'v2'}];
  assert.deepEqual(roomModel(project(old)).finals,['세로 9:16']);
  // GB5: 「유튜브 쇼츠 9:16」 하나면 가로 안내가 없다. 가로는 세로가 아닌 파일에서만.
  assert.deepEqual(doneGuideLines({finals:['유튜브 쇼츠 9:16'],pkg:'s30'}),['릴스 · 쇼츠: 9:16 세로 파일을 그대로 올려 주세요']);
  assert.equal(doneGuideLines({finals:['유튜브 쇼츠 9:16','유튜브 16:9'],pkg:'s30'}).length,2);
  assert.deepEqual(doneGuideLines({finals:['유튜브용'],pkg:'s30'}),[],'「유튜브」만으로는 가로라 하지 않는다');
  // CA4 · GA6: 사진 상품에는 홍보 문구 실습 다리가 없다.
  const photo=project([{id:'v1',kind:'preview',label:'1차',createdAt:at,approvedAt:at},{id:'f1',kind:'final',label:'사진',createdAt:at,approvedPreviewId:'v1'}]);photo.studio.request.answers.package='photo';
  assert.doesNotMatch(unescape(roomView(roomModel(photo),{bar:false})),/data-done-practice/);
  // GB2: 크몽 도우미는 지금 납품 묶음이 있을 때만 납품으로 본다(앞 시안의 최종본만 있고 새 시안이 마지막이면 아니다).
  const staff=(versions,closeout)=>({...project(versions),stage:'producing',closeout,studio:{...project(versions).studio,request:{...project(versions).studio.request,schemaVersion:1,notes:[]}}});
  const stale=[...old.slice(0,2),{id:'v3',kind:'preview',label:'3차',createdAt:at}];
  assert.equal(deskModel(staff(stale)).delivered,false);
  assert.equal(deskModel(staff(stale,{status:'no_delivery'})).delivered,false);
  assert.equal(deskModel(staff(old,{status:'waiting_receipt',deliveryKey:'k1'})).delivered,true);
  assert.equal(deskModel({...staff(old,{status:'no_delivery'}),stage:'archived'}).delivered,false,'GB4(v3): 납품 없이 보관한 건은 납품이 아니다');
  assert.equal(deskModel(staff(old)).delivered,true);
  // GA2: 실시간 갱신 포커스 복원은 data-value까지 맞춰 「소개하지 말아 주세요」에서 「소개해도 좋아요」로 튀지 않는다.
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.ok(app.includes("action:previousFocus.dataset.action,value:previousFocus.dataset.value,"));
  assert.ok(app.includes("node.dataset.action===focusKey.action&&node.dataset.value===focusKey.value&&"));
  // GA1: 동의 요청에는 지금 납품 묶음 열쇠를 함께 싣는다.
  assert.ok(app.includes("body:{action:'portfolio_consent',value,deliveryKey:s.project.closeout.deliveryKey,...(Number.isInteger(s.project.revision)?{revision:s.project.revision}:{})}"));
  // GB1: 보내는 동안 후속 안내 동의 칸을 잠근다.
  const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
  assert.match(flow,/lock=on=>\{view\.sending=on;const marketing=form\.querySelector\('\[data-bind="marketingConsent"\]'\);if\(marketing\)marketing\.disabled=on;const email=form\.querySelector\('\[data-bind="email"\]'\);if\(email\)email\.disabled=on;\};button\.disabled=true;lock\(true\);/);
});

test('v2 크몽 결제: 선결제 단추 · 명시 크몽 결제 · 주문 번호 중복 · 받으실 날 하나 · 방향 카드 날',()=>{
  const at='2026-12-07T05:00:00.000Z';
  const base=request=>({id:'p1',title:'바삭칩',stage:'planning',revision:3,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{schemaVersion:1,number:'P-1207-ABCD',status:'submitted',submittedAt:at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentFlow:true,kmongPrepaid:true,...request}}});
  const desk=p=>deskView({...deskModel(p),queue:[],canEdit:true},{bar:false});
  // GA3 · CA5: 의뢰서를 먼저 확인했거나 결제를 취소한 뒤에도 선결제 단추가 보인다. 확인한 결제가 있으면 없다.
  assert.match(desk(base({status:'confirmed',confirmedAt:at})),/data-kmong-prepaid/);
  assert.match(desk(base({status:'confirmed',confirmedAt:at,payment:{status:'cancelled',cancelledAt:at}})),/data-kmong-prepaid/);
  assert.doesNotMatch(desk(base({status:'confirmed',confirmedAt:at,payment:{status:'confirmed',channel:'kmong',confirmedAt:at}})),/data-kmong-prepaid/);
  // GB3 · GD3: 일반 결제 확인에서 담당자가 크몽을 골랐으면 주문 번호가 없어도 손님 보기에 크몽 결제로 내린다(받은 곳이 비어 굳은 옛 건은 그대로 제외).
  const explicit=studioOf({status:'confirmed',confirmedAt:stamp.at});act(explicit,{action:'payment_confirm',channel:'kmong',amount:290000});
  assert.equal(explicit.request.payment.kmongExplicit,true);
  assert.deepEqual(requestView(explicit).payment,{status:'confirmed',confirmedAt:stamp.at,amount:290000,dueDate:explicit.request.payment.dueDate,channel:'kmong',kmongExplicit:true});
  assert.match(unescape(roomView(roomModel(base({status:'confirmed',payment:requestView(explicit).payment})),{bar:false})),/크몽 결제 확인됨/);
  const blank=studioOf({status:'confirmed',confirmedAt:stamp.at});act(blank,{action:'payment_confirm',amount:290000});
  assert.equal(blank.request.payment.channel,'kmong');assert.equal(requestView(blank).payment.channel,undefined,'받은 곳을 비운 확인은 크몽으로 내리지 않는다');
  // GD2: 다른 의뢰의 확인 결제에 같은 크몽 주문 번호(대소문자 무시)가 있으면 409.
  const taken=new Set(['ab-1234']);
  const dup=studioOf();
  assert.throws(()=>applyRequestAction({studio:dup,row:{id:'p2',stage:'received'},input:{action:'payment_confirm',prepaid:true,kmongOrderNo:'AB-1234'},staff:true,stamp,hasKmongOrderNo:(no,id)=>id!=='p1'&&taken.has(no.toLowerCase())}),error=>error.status===409&&/이미 다른 의뢰에 등록된 크몽 주문 번호예요/.test(error.message));
  assert.equal(dup.request.payment,undefined,'저장하지 않는다');
  applyRequestAction({studio:dup,row:{id:'p2',stage:'received'},input:{action:'payment_confirm',prepaid:true,kmongOrderNo:'AB-9999'},staff:true,stamp,hasKmongOrderNo:(no)=>taken.has(no.toLowerCase())});
  assert.equal(dup.request.payment.kmongOrderNo,'AB-9999');
  // GB4 · GD4 · GD5: 받으실 날은 결제일과 의뢰서 확인일 중 늦은 날 + 패키지 기간 — 어느 쪽을 먼저 적어도 같다.
  const payFirst=studioOf();act(payFirst,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-1',paidOn:'2026-12-05'});
  act(payFirst,{action:'request_confirm'},{});assert.equal(payFirst.request.payment.dueDate,'2026-12-17','결제 12-05 · 확인 12-07 → 12-07 + 10일');
  const confirmFirst=studioOf({status:'confirmed',confirmedAt:'2026-12-07T01:00:00.000Z'});act(confirmFirst,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-2',paidOn:'2026-12-05'});
  assert.equal(confirmFirst.request.payment.dueDate,'2026-12-17','의뢰서를 먼저 확인해도 같은 날');
  const latePay=studioOf({status:'confirmed',confirmedAt:'2026-12-03T01:00:00.000Z'});act(latePay,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-3',paidOn:'2026-12-05'});
  assert.equal(latePay.request.payment.dueDate,'2026-12-15','결제일이 늦으면 결제일부터');
  // 방향 제안에 날을 비우면 결제 때 정한 날을 쓴다.
  const option=(name)=>({name,sentence:'한 문장이에요.',flow:[{at:'0:00',text:'시작'}],why:'까닭',assetId:'img1',recommended:false});
  confirmFirst.assets=[{id:'img1',mimeType:'image/png',fileName:'a.png'}];
  act(confirmFirst,{action:'propose_direction',lead:'두 방향',options:[option('가'),option('나')],modelId:'M11',price:290000,revisions:2});
  assert.equal(confirmFirst.request.directionProposal.dueDate,'2026-12-17');
  // GC2(v4): 선결제 받으실 날은 결제 때 정한 날 하나뿐이다 — 옛 방향 제안에 다른 날이 남아 있어도 방향 카드는 결제 때 정한 날을 보인다(요약 · 서버 사실과 같은 날).
  const card=directionModel(base({status:'confirmed',payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'2026-1',dueDate:'2026-12-17'},directionProposal:{round:1,status:'open',options:[{id:'o1',name:'가',sentence:'',flow:[]},{id:'o2',name:'나',sentence:'',flow:[]}],price:290000,dueDate:'2026-12-20',revisions:2}}));
  assert.equal(card.dueDate,'2026-12-17');assert.equal(card.queued,false);
  // 선결제 창 도움말.
  assert.match(dialogContent('desk-kmong-prepaid',{}),/결제일과 필수 자료 확인일 중 늦은 날부터 패키지 기간을 세요\./);
  // CD4: 결제를 확인한 의뢰는 멈춤 안내 · 자동 삭제 시계에 들지 않는다.
  const store={all:()=>[]};
  const row=(payment)=>({id:'p9',updatedAt:'2026-01-01T00:00:00.000Z',stage:'received',studio:{request:{status:'submitted',consentAt:'2026-01-01T00:00:00.000Z',...(payment?{payment}:{})}}});
  assert.ok(requestClock(store,row(null),'2026-12-07T00:00:00.000Z'));
  assert.equal(requestClock(store,row({status:'confirmed',channel:'kmong',prepaid:true}),'2026-12-07T00:00:00.000Z'),null);
});

test('v2 접수 메일 · 의뢰서 다시 보내기 · 후속 안내 끄기 · 진단서 판 · 사진 후속 메일',async()=>{
  // GD6: 크몽에서 먼저 결제한 주문의 접수 메일은 「결제는 글 콘티를 보신 뒤」가 아니다.
  const paid={studio:{request:{number:'P-1207-ABCD',answers:{package:'s15'},payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'2026-1'}}}};
  const mail=pulseMailCompose(paid,'request_received').body;
  assert.match(mail,/크몽에서 먼저 결제하신 주문이라 글 콘티를 확인하신 뒤 바로 장면 이미지를 만들어요\./);assert.doesNotMatch(mail,/결제는 글 콘티를 보신 뒤에 해요/);
  assert.match(pulseMailCompose(paid,'request_received','en').body,/You already paid on Kmong/);
  assert.match(pulseMailCompose({studio:{request:{answers:{package:'s15'}}}},'request_received').body,/아직 결제 전이시라면 글 콘티를 보신 뒤에/);
  // GD7: 핵심 진단 입력이 바뀐 다시 보내기는 정밀판을 새 1차판으로 바꾼다.
  const studio=studioOf({status:'writing',number:'',submittedAt:undefined});
  applyRequestAction({studio,row:{stage:'received'},input:{action:'request_submit',answers:{...answers(),consent:true,rights:true}},staff:false,stamp});
  act(studio,{action:'request_audit',auditCard:{strengths:['바삭한 소리']}});assert.equal(studio.request.auditCard.source,'ai');
  applyRequestAction({studio,row:{stage:'received'},input:{action:'request_submit',answers:{...answers({name:'촉촉칩'}),consent:true,rights:true}},staff:false,stamp});
  assert.equal(studio.request.auditCard.source,'auto');assert.equal(studio.request.auditCard.productName,'촉촉칩');
  // GE2: 자동화(ifUnset)는 이미 있는 정밀판을 덮지 않는다. 담당자가 직접 올린 판(manual)만 「담당자 확인판」이다(GE1).
  /* GA25(v4-r2): 자동화는 기준 지문 없이 올리지 못한다. */ assert.throws(()=>act(studio,{action:'request_audit',auditCard:{strengths:['자동 0']},ifUnset:true}),error=>error.status===400&&/기준 지문이 필요해요/.test(error.message));assert.equal(studio.request.auditCard.source,'auto');
  act(studio,{action:'request_audit',auditCard:{strengths:['자동 1']},ifUnset:true,expectedCoreHash:auditCoreHash(studio.request.answers)});assert.equal(studio.request.auditCard.source,'ai');
  assert.throws(()=>act(studio,{action:'request_audit',auditCard:{strengths:['자동 2']},ifUnset:true,expectedCoreHash:auditCoreHash(studio.request.answers)}),error=>error.status===409);
  assert.deepEqual(studio.request.auditCard.strengths,['자동 1']);
  const room=card=>unescape(roomView(roomModel({id:'p1',title:'바삭칩',stage:'received',revision:1,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{...requestView(studio),auditCard:card}}}),{bar:false}));
  assert.match(room(requestView(studio).auditCard),/내 제품 광고 진단서 · 1차 분석판/);
  act(studio,{action:'request_audit',auditCard:{strengths:['담당자 판']},manual:true});
  assert.match(room(requestView(studio).auditCard),/내 제품 광고 진단서 · 담당자 확인판/);
  assert.equal(en['내 제품 광고 진단서 · 1차 분석판'],'My product ad check · first analysis');
  // 영어 방: 접수 직후 서버가 만든 한국어 판은 그리지 않고, 손님 언어로 올린 분석판부터 보인다. 한국어 방은 처음부터 보인다.
  const instant={strengths:['먹는 순간의 소리'],risks:[],hooks:[],source:'auto'},analysed={strengths:['The crunch you can hear'],risks:[],hooks:[],source:'ai'};
  assert.match(room(instant),/data-audit/);
  try{await setLocale('en');assert.doesNotMatch(room(instant),/data-audit|먹는 순간/);const shown=room(analysed);assert.match(shown,/My product ad check · first analysis/);assert.match(shown,/The crunch you can hear/,'제목만 남고 분석 글이 사라지지 않는다');
    // 담당자가 한국어로 확인한 판은 영어 손님이 읽을 수 없으니 그리지 않는다. 영어 분석에 한국어 낱말이 하나 든 것은 보인다(195 핵심 검수 GB10).
    const korean={strengths:['바삭한 소리가 살아 있어요'],risks:[{word:'다이어트',why:'일반 식품이라 조심해요',suggest:'가볍게 한 끼'}],hooks:[],source:'ai'};for(const source of ['ai','staff'])assert.doesNotMatch(room({...korean,source}),/data-audit|바삭한/,source);
    assert.match(room({...analysed,risks:[{word:'다이어트',why:'Weight loss claims need approval',suggest:'A light snack'}]}),/data-audit/);}finally{await setLocale('ko');}
  assert.match(room({strengths:['바삭한 소리가 살아 있어요'],risks:[],hooks:[],source:'ai'}),/바삭한 소리가 살아 있어요/,'한국어 방에는 그대로 보인다');
  // GD8: 담당자 화면의 후속 안내만 끄기(동의했고 거두지 않았을 때) · 꺼짐 표시.
  const at='2026-12-07T05:00:00.000Z';
  const p=contact=>({id:'p1',title:'바삭칩',stage:'planning',revision:3,versions:[],messages:[],mail:{connection:'on',recipient:'set',moments:{}},studio:{assets:[],scenes:[],comments:[],request:{schemaVersion:1,number:'P-1207-ABCD',status:'confirmed',submittedAt:at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15',marketingConsent:true},files:[],asks:[],notes:[],rounds:[],...(contact?{contact}:{})}}});
  const desk=row=>deskView({...deskModel(row),queue:[],canEdit:true},{bar:false});
  assert.match(desk(p()),/data-action="desk-marketing-off"/);
  assert.match(desk(p({marketingWithdrawn:true})),/후속 안내 꺼짐/);assert.doesNotMatch(desk(p({marketingWithdrawn:true})),/desk-marketing-off/);
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  assert.ok(app.includes("studioAction('request_contact',{marketingConsent:false})"));
  // GC11 · CC5: 사진 상품은 영상 후속 안내 대상이 아니다.
  assert.equal(pulseFollowupReason({stage:'delivered',studio:{request:{answers:{package:'photo',marketingConsent:true}}}},'followup_3d','2026-12-20T00:00:00.000Z'),'not_video');
});

// v3(GPT 6.2 P1): 크몽 결제 공용 판정 · 선결제 정정 · 패키지 잠금 · 진단 지문 · 가로 판별 · 받으실 날 문구 · 크몽 FAQ 길이 · 중계 판 · 광고 메일 보낸 곳.
test('v3 크몽 결제 판정 · 선결제 정정 · 패키지 잠금 · 진단 지문',async()=>{
  const {kmongPaidRequest}=await import('./pulse-requests.mjs');
  const {kmongPaid}=await import('./public/pulse-app/room-view.mjs');
  const paid=(payment,log)=>({status:'confirmed',payment:{status:'confirmed',confirmedAt:stamp.at,...payment},...(log?{paymentLog:log}:{})});
  // GA6: 옛 방식으로 「나눈 말」에 계좌를 안내한 뒤 받은 곳을 비워 크몽으로 적힌 결제는 크몽이 아니다.
  const legacyDirect=paid({channel:'kmong',ref:'2026-1207'},[{kind:'requested',at:stamp.at,amount:290000}]);
  assert.equal(kmongPaidRequest(legacyDirect),false);assert.equal(kmongPaid(legacyDirect),false);
  // GB3: 이전 판이 받은 곳 크몽과 입금 메모(주문 번호 꼴)로 적은 크몽 결제는 크몽이다 — 손님 보기는 서버가 판정해 kmongExplicit로 싣는다.
  const legacyKmong=paid({channel:'kmong',ref:'크몽 주문 20261207'},[{kind:'confirmed',at:stamp.at}]);
  assert.equal(kmongPaidRequest(legacyKmong),true);assert.equal(kmongPaid(legacyKmong),true,'직원 화면도 같은 판정');
  const view=requestView({...emptyPulseStudio(),request:{...studioOf().request,...legacyKmong}});
  assert.equal(view.payment.kmongExplicit,true);assert.equal(kmongPaid(view),true);assert.equal(view.payment.ref,undefined,'입금 메모는 내리지 않는다');
  assert.equal(kmongPaidRequest(paid({channel:'kmong',ref:'국민은행 계좌이체 1234'})),false,'계좌 메모는 크몽이 아니다');
  // GA4 · GD4: 계좌 안내를 보냈다 취소한 뒤에도 그보다 앞선 결제일로 크몽 선결제를 적고, 앞 안내 금액은 물려받지 않는다.
  const fixed=studioOf({status:'confirmed',confirmedAt:stamp.at,payment:{status:'cancelled',requestedAt:'2026-12-06T01:00:00.000Z',cancelledAt:stamp.at,amount:290000},paymentLog:[{kind:'requested',at:'2026-12-06T01:00:00.000Z',amount:290000,guide:'계좌'},{kind:'cancelled',at:stamp.at,was:'requested',amount:290000}]});
  act(fixed,{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-7001',paidOn:'2026-12-01',dueDate:'2026-12-20'});
  assert.equal(fixed.request.payment.paidOn,'2026-12-01');assert.equal(fixed.request.payment.amount,undefined,'금액을 물려받지 않는다');assert.equal(fixed.request.payment.dueDate,'2026-12-20','GA3: 담당자가 적은 받으실 날');
  // 계좌 안내 대기 · 의뢰서 확인 전 취소 상태의 직원 화면: 선결제 단추는 보이고, 확인 전 취소 상태에 일반 결제 단추는 없다(GA10).
  const base=request=>({id:'p1',title:'바삭칩',stage:'planning',revision:3,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{schemaVersion:1,number:'P-1207-ABCD',status:'submitted',submittedAt:stamp.at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15'},files:[],asks:[],notes:[],rounds:[],kmongPrepaid:true,paymentFlow:true,...request}}});
  const desk=p=>deskView({...deskModel(p),queue:[],canEdit:true},{bar:false});
  assert.match(desk(base({status:'confirmed',confirmedAt:stamp.at,payment:{status:'requested',requestedAt:stamp.at,amount:290000}})),/data-kmong-prepaid/);
  const early=desk(base({payment:{status:'cancelled',cancelledAt:stamp.at,prepaid:true}}));
  assert.match(early,/data-kmong-prepaid/);assert.doesNotMatch(early,/data-action="desk-pay-confirm"/);
  assert.match(dialogContent('desk-kmong-prepaid',{}),/name="dueDate"/);
  // GD5: 결제를 확인한 의뢰는 확인 전이라도 패키지를 바꾸지 않는다.
  const locked=studioOf({payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'KM-7002',confirmedAt:stamp.at}});
  assert.throws(()=>act(locked,{action:'request_save',answers:answers({package:'s30'})},{staff:false}),error=>error.status===409&&/패키지를 바꿀 수 없어요/.test(error.message));
  act(locked,{action:'request_save',answers:answers({oneThing:'더 가볍게'})},{staff:false});assert.equal(locked.request.answers.oneThing,'더 가볍게','패키지가 같으면 저장');
  // GD6: 자동 저장(request_save)으로 답이 먼저 바뀐 뒤 보내도, 진단서 지문이 다르면 옛 정밀판을 새 1차판으로 바꾼다.
  const studio=studioOf({status:'writing',number:'',submittedAt:undefined});
  act(studio,{action:'request_submit',answers:{...answers(),consent:true,rights:true}},{staff:false});
  act(studio,{action:'request_audit',auditCard:{strengths:['바삭한 소리']}});assert.equal(studio.request.auditCard.source,'ai');assert.match(studio.request.auditCard.coreHash,/^[0-9a-f]{16}$/);
  assert.equal(requestView(studio).auditCard.coreHash,undefined,'지문은 손님 보기에 내리지 않는다');
  act(studio,{action:'request_save',answers:answers({name:'촉촉쿠키'})},{staff:false});
  act(studio,{action:'request_submit',answers:{...answers({name:'촉촉쿠키'}),consent:true,rights:true}},{staff:false});
  assert.equal(studio.request.auditCard.source,'auto','새 입력의 1차판');assert.equal(studio.request.auditCard.productName,'촉촉쿠키');
  // GE1: 분석을 시작할 때의 지문과 지금 답이 다르면 자동화의 정밀판은 409, 같으면 올린다.
  const {auditCoreHash}=await import('./pulse-audit.mjs');
  assert.throws(()=>act(studio,{action:'request_audit',ifUnset:true,expectedCoreHash:auditCoreHash(answers()),auditCard:{strengths:['옛 제품']}}),error=>error.status===409);
  assert.equal(studio.request.auditCard.source,'auto');
  act(studio,{action:'request_audit',ifUnset:true,expectedCoreHash:auditCoreHash(studio.request.answers),auditCard:{strengths:['새 제품']}});assert.equal(studio.request.auditCard.source,'ai');
});

test('v3 가로 판별 · 받으실 날 문구 · 크몽 FAQ 길이 · 중계 판 · 광고 메일 보낸 곳',async()=>{
  // GA8: 「최종본 16x9」는 가로 — 15초 패키지라도 세로 안내를 내지 않는다. 「19:16」은 세로가 아니다.
  assert.deepEqual(doneGuideLines({finals:['최종본 16x9'],pkg:'s15'}),['유튜브: 16:9 가로 파일을 올리고, 첫 3초 장면을 썸네일로 써 보세요']);
  assert.deepEqual(doneGuideLines({finals:['최종본 9×16'],pkg:'s30'}),['릴스 · 쇼츠: 9:16 세로 파일을 그대로 올려 주세요']);
  assert.deepEqual(doneGuideLines({finals:['컷 19:16'],pkg:'s30'}),[]);
  // GD8: 필수 자료 확인 전의 크몽 선결제는 「결제와 필수 자료 확인이 모두 끝난 날부터」.
  const p={id:'p1',title:'바삭칩',stage:'received',revision:1,versions:[],messages:[],studio:{assets:[],scenes:[],comments:[],request:{status:'submitted',number:'P-1207-ABCD',submittedAt:stamp.at,answers:{...emptyAnswers(),name:'바삭칩',kind:'food',package:'s15'},files:[],asks:[],rounds:[],payment:{status:'confirmed',channel:'kmong',prepaid:true,confirmedAt:stamp.at}}}};
  assert.match(JSON.stringify(customerRoomFacts(p)),/결제와 필수 자료 확인이 모두 끝난 날부터 10일/);
  assert.match(JSON.stringify(roomModel(p)),/결제와 필수 자료 확인이 모두 끝난 날부터 10일/);
  // GE4: 크몽 FAQ 답은 모두 255자 이내(저장소 밖 격리 컨테이너에 크몽 JSON이 없을 때는 건너뜀).
  const kmongUrl=new URL('../../../크몽_상품글_20261029/ad_video.json',import.meta.url);
  if(existsSync(kmongUrl)){
    const kmong=JSON.parse(readFileSync(kmongUrl,'utf8'));
    for(const item of kmong.faq)assert.ok(item.answer.length<=255,item.question+' '+item.answer.length);
  }
  // GD1: 회사 서버의 중계 판 번호는 1 — 구판 서버로 되돌려도 같은 중계와 이어진다.
  const mail=await import('./pulse-mail.mjs');assert.equal(mail.PULSE_MAIL_RELAY_VERSION,1);
  // GD2: 회사 전화 · 주소가 없으면 후속 광고 메일을 보내지 않는다.
  const row={stage:'delivered',studio:{request:{answers:{package:'s15',marketingConsent:true,email:'buyer@pulse-synthetic.test'},status:'confirmed'}}};
  assert.equal(pulseFollowupReason(row,'followup_3d','2026-12-20T00:00:00.000Z',{sender:{phone:'',address:''}}),'sender_info_missing');
  const ad=pulseMailCompose({studio:{request:{answers:{name:'바삭칩',package:'s15'}}}},'followup_3d','ko',null,{phone:'02-0000-0000',address:'서울시 합성구 시험로 1'});
  assert.ok(ad.subject.startsWith('(광고) '));assert.match(ad.body,/전화: 02-0000-0000/);assert.match(ad.body,/주소: 서울시 합성구 시험로 1/);assert.ok(ad.body.includes(mail.PULSE_UNSUBSCRIBE_LINE));
  assert.ok(pulseMailCompose({studio:{request:{answers:{name:'바삭칩',package:'s15'}}}},'followup_3d','en',null,{phone:'02-0000-0000',address:'1 Test-ro, Seoul'}).subject.startsWith('(광고) [SYNK PULSE]'));
});

test('v3 GA2: 의뢰서 없는 옛 직원 생성 방도 수령 확인 뒤 작품 소개 동의를 고르고 바꾼다',async()=>{
  const {portfolioLine}=await import('./public/pulse-app/views.mjs');
  const legacy=consent=>({mode:'customer',project:{id:'p1',stage:'delivered',revision:3,versions:[],studio:{assets:[],scenes:[],comments:[]},closeout:{deliveryKey:'k1',receipt:{confirmedAt:stamp.at},files:[],portfolioConsent:consent}}});
  assert.match(portfolioLine(legacy('')),/data-action="portfolio-consent" data-value="allow"/);
  assert.match(portfolioLine(legacy('allow')),/data-value="decline"/);
  assert.equal(portfolioLine({...legacy(''),mode:'staff'}),'');
  const room=legacy('');room.project.studio.request={status:'confirmed',answers:{}};
  assert.equal(portfolioLine(room),'','의뢰 흐름 방은 끝맺음 카드가 맡는다');
});

// v4(GPT 교차 검수 P1): 연락처 보존 · 선결제 받으실 날 하나 · 크몽 메모 번호 중복(실제 저장소) · 이메일 바뀐 동의 · 옛 크몽 판정 · 미정 구성 채우기 · 의뢰서 선결제 문구 · 올리기 안내 · 크몽 한 줄.
test('v4 연락처 보존 · 선결제 날 하나 · 이메일 동의 · 옛 크몽 판정 · 미정 구성 채우기',async()=>{
  // GA3: 후속 안내만 거두면 담당자가 프로젝트에 따로 적은 직통 번호를 덮지 않는다. 주소를 고치면 다시 쓴다.
  const row={stage:'received',contact:'김합성 · 010-0000-1111 직통'},studio=studioOf({status:'confirmed',confirmedAt:stamp.at,answers:answers({marketingConsent:true})});
  act(studio,{action:'request_contact',marketingConsent:false},{row});assert.equal(row.contact,'김합성 · 010-0000-1111 직통');assert.equal(studio.request.contact.marketingWithdrawn,true);
  act(studio,{action:'request_contact',mailOff:true},{row});assert.equal(row.contact,'김합성 · 010-0000-1111 직통');
  act(studio,{action:'request_contact',email:'new@pulse-synthetic.test'},{row});assert.match(row.contact,/new@pulse-synthetic\.test/);
  // GC2: 선결제 받으실 날이 정해졌으면 방향 제안에 다른 날을 적지 못하고(409), 같은 날 · 빈 날은 받는다. 방향 카드도 결제 때 정한 날을 보인다.
  const paid=studioOf({status:'confirmed',confirmedAt:'2026-12-07T01:00:00.000Z'});act(paid,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-4',paidOn:'2026-12-05'});
  paid.assets=[{id:'img1',mimeType:'image/png',fileName:'a.png'}];
  const option=(name)=>({name,sentence:'한 문장이에요.',flow:[{at:'0:00',text:'시작'}],why:'까닭',assetId:'img1',recommended:false}),direction=dueDate=>({action:'propose_direction',lead:'두 방향',options:[option('가'),option('나')],modelId:'M11',price:290000,revisions:2,...(dueDate?{dueDate}:{})});
  assert.throws(()=>act(paid,direction('2026-12-20')),error=>error.status===409&&/받으실 날 고치기/.test(error.message));assert.equal(paid.request.directionProposal,undefined);
  act(paid,direction('2026-12-17'));assert.equal(paid.request.directionProposal.dueDate,'2026-12-17');
  // GE2: 저장 중 이메일이 바뀌면 앞 주소의 후속 안내 동의는 꺼진다. 같은 주소(대소문자 · 공백 차이)면 그대로.
  const mailStudio=studioOf({status:'writing',answers:answers({marketingConsent:true})});
  act(mailStudio,{action:'request_save',answers:answers({email:' BUYER@pulse-synthetic.test ',marketingConsent:true})},{staff:false});assert.equal(mailStudio.request.answers.marketingConsent,true);
  act(mailStudio,{action:'request_save',answers:answers({email:'other@pulse-synthetic.test',marketingConsent:true})},{staff:false});assert.equal(mailStudio.request.answers.marketingConsent,false,'새 주소에 앞 동의가 묻어가지 않는다');
  act(mailStudio,{action:'request_save',answers:answers({email:'other@pulse-synthetic.test',marketingConsent:true})},{staff:false});assert.equal(mailStudio.request.answers.marketingConsent,false,'다음 자동 저장에서도 새 주소 동의가 되살아나지 않는다');
  act(mailStudio,{action:'request_submit',answers:{...answers({email:'other@pulse-synthetic.test',marketingConsent:true}),consent:true,rights:true}},{staff:false});assert.equal(mailStudio.request.answers.marketingConsent,true,'보낼 때 다시 체크하면 선다');
  // GE4: 안내를 거친 옛 크몽 결제도 메모에 크몽과 주문 번호가 함께 있으면 크몽이다. 은행 낱말이 있으면 아니다.
  const {kmongPaidRequest}=await import('./pulse-room-facts.mjs');
  const guided=ref=>({payment:{status:'confirmed',channel:'kmong',ref,requestedAt:stamp.at},paymentLog:[{kind:'requested',at:stamp.at}]});
  assert.equal(kmongPaidRequest(guided('크몽 주문 20261207')),true);assert.equal(kmongPaidRequest(guided('kmong KM-1234567')),true);
  assert.equal(kmongPaidRequest(guided('크몽 국민은행 1234567')),false);assert.equal(kmongPaidRequest(guided('2026-1207')),false);
  // GE6: 구성이 미정('' · ask)일 때 결제가 확인됐으면 실제 구성으로 채울 수 있고, 한 번 정해지면 잠근다.
  for(const open of ['','ask']){
    const free=studioOf({answers:answers({package:open}),payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'KM-8001',confirmedAt:stamp.at}});
    act(free,{action:'request_save',answers:answers({package:'s30'})},{staff:false});assert.equal(free.request.answers.package,'s30');
    assert.throws(()=>act(free,{action:'request_save',answers:answers({package:'s15'})},{staff:false}),error=>error.status===409);
  }
});

test('v4 크몽 메모 번호 중복: 실제 저장소에서 일반 크몽 메모와 선결제 주문 번호가 서로 막는다',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  const {Store}=await import('./store.mjs'),{createClientProjectsService}=await import('./client-projects.mjs'),{createPulseStudioService}=await import('./pulse-studio.mjs');
  const directory=await mkdtemp(join(tmpdir(),'synk-kmong-')),store=new Store(directory);t.after(async()=>{store.close();await rm(directory,{recursive:true,force:true});});
  const owner=store.createUser({name:'owner',email:'owner@kmong.test',role:'member',teamId:'team-a'});
  const service=createClientProjectsService({store}),studio=createPulseStudioService({store,clientProjects:service});
  const make=status=>{const project=service.save(owner,{title:'합성 크몽',customerName:'테스트 고객',terms:'영상 1편',dueDate:'2026-12-30',stage:'received'}).project;store.put('clientProjects',project.id,{...store.get('clientProjects',project.id),studio:studioOf({status,...(status==='confirmed'?{confirmedAt:new Date().toISOString()}:{})})});return project.id;};
  const pay=(id,input)=>()=>studio.staffMutate(owner,id,{action:'payment_confirm',revision:store.get('clientProjects',id).revision,...input});
  // 일반 크몽 결제의 메모(ref)에 적은 번호 → 다른 의뢰의 선결제 주문 번호로 쓰면 409.
  const a=make('confirmed'),b=make('submitted');
  pay(a,{channel:'kmong',amount:290000,ref:'크몽 KM-20261207'})();assert.equal(store.get('clientProjects',a).studio.request.payment.ref,'크몽 KM-20261207');
  assert.throws(pay(b,{prepaid:true,kmongOrderNo:'km-20261207'}),error=>error.status===409&&/이미 다른 의뢰에 등록된 크몽 주문 번호예요/.test(error.message));
  assert.equal(store.get('clientProjects',b).studio.request.payment,undefined);
  // 역방향: 선결제 주문 번호 → 다른 의뢰의 일반 크몽 메모에 같은 번호가 있으면 409.
  const c=make('submitted'),d=make('confirmed');
  pay(c,{prepaid:true,kmongOrderNo:'2026-12345'})();
  assert.throws(pay(d,{channel:'kmong',amount:290000,ref:'크몽 주문 2026-12345'}),error=>error.status===409);
  assert.equal(store.get('clientProjects',d).studio.request.payment,undefined);
  // 겹치지 않는 번호는 받는다.
  pay(d,{channel:'kmong',amount:290000,ref:'크몽 주문 2026-99999'})();assert.equal(store.get('clientProjects',d).studio.request.payment.status,'confirmed');
});

test('v4 의뢰서 선결제 문구 · 올리기 안내 · 크몽 한 줄 · 화면 연결',()=>{
  // GB3: 크몽 선결제 의뢰서는 「결제는 … 뒤에」와 오늘 기준 날을 보이지 않고 결제 때 정한 날을 보인다.
  const review=(a,ctx)=>unescape(stepView('review',{...emptyAnswers(),name:'바삭칩',...a},STEPS.find(step=>step.id==='review'),0,STEPS.length,ctx));
  const dated=review({package:'s15'},{prepaid:true,paidDue:'2026-12-17'});
  assert.match(dated,/크몽 결제가 확인됐어요\. 받으실 날은 .*12.*17.*이에요\./);assert.doesNotMatch(dated,/결제는 (방향과 글 콘티|첫 장)를 보신 뒤에/);assert.match(dated,/수정은 /);
  const undated=review({package:'s15'},{prepaid:true});
  assert.match(undated,/결제와 필수 자료 확인이 모두 끝난 날부터 <span class="sx-nw">10일이에요\(주말\u00a0·<\/span>/);assert.doesNotMatch(undated,/오늘 보내시면/);
  assert.match(review({package:''},{prepaid:true}),/받으실 날과 수정 횟수는 구성에 맞춰 함께 정해요/);
  const photo=review({package:'photo'},{prepaid:true,paidDue:'2026-12-17'});
  assert.match(photo,/크몽에서 먼저 결제하신 주문이라 첫 장을 확인하신 뒤 나머지 사진을 만들어요\./);assert.doesNotMatch(photo,/결제는 첫 장을 보신 뒤에 해요/);
  assert.match(review({package:'s15'},{}),/결제는 방향과 글 콘티를 보신 뒤에 해서/,'선결제가 아니면 그대로');
  for(const key of ['크몽 결제가 확인됐어요. 받으실 날은 {day}이에요.','크몽 결제가 확인됐어요. 받으실 날은 결제와 필수 자료 확인이 모두 끝난 날부터 {days}일이에요(주말 · 공휴일 포함).','크몽 결제가 확인됐어요. 받으실 날과 수정 횟수는 구성에 맞춰 함께 정해요.','크몽에서 먼저 결제하신 주문이라 첫 장을 확인하신 뒤 나머지 사진을 만들어요.','이미 수령 확인이 끝나 작품 소개 고름은 바뀌지 않았어요. 방에서 다시 골라 주세요.'])assert.ok(en[key],key);
  // GB5: 1:1만 받은 15초 상품에는 세로 안내가 없다.
  assert.deepEqual(doneGuideLines({finals:['최종본 1:1'],pkg:'s15'}),[]);
  // CB1 · 195 셋째 검수 GA6: 자막 없는 판은 이름으로 짐작하지 않는다. 이름에 무엇이 적혀 있든 실제로 드렸을 때(방 모델의 clean)만 한 줄을 더한다.
  const upright='릴스 · 쇼츠: 9:16 세로 파일을 그대로 올려 주세요',cleanLine='상세페이지: 자막 없는 판을 넣고, 꼭 남길 문구는 페이지 글로 적어 주세요';
  for(const label of ['본편 9:16','클린뷰티 세럼 9:16','Deep Clean 샴푸 9:16','ad_clean 9:16','최종본 클린본 9:16','9:16 본편 (클린본 제외)','9:16 본편 (클린본 미제공)','최종본 9:16 자막 없는 판 없음','본편 9:16 (무자막은 별도)','Main film 9:16, no captions']){
    for(const clean of [false,undefined])assert.deepEqual(doneGuideLines({finals:[label],clean,pkg:'s30'}),[upright],label);
    assert.deepEqual(doneGuideLines({finals:[label],clean:true,pkg:'s30'}),[upright,cleanLine],label);
  }
  for(const clean of [false,true])assert.deepEqual(doneGuideLines({finals:['최종본 클린본'],clean,pkg:'s30'}),[],'비율을 모르면 줄을 내지 않고 한 문장으로 말한다');
  // GA5: 거절된 방향 제안은 크몽 한 줄을 복사할 수 없다.
  const ready=(d,photo=false)=>kmongLines({number:'P-1',direction:d,rounds:[],photo}).find(line=>line.id==='direction').ready;
  assert.equal(ready({status:'open'}),true);assert.equal(ready({status:'declined'}),false);assert.equal(ready({status:'declined'},true),false);
  // GA2 · GB1 · GB2 · GC1: 화면 연결(긴 한 줄 파일이라 원문으로 확인).
  const src=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
  assert.ok(src('app.mjs').includes("s.receiptMismatch=Boolean(want&&c?.portfolioConsent!==want);if(s.receiptMismatch){closeDialog();return;}"));
  assert.ok(src('app.mjs').includes("prepaidDue=r.payment?.status==='confirmed'&&r.payment.prepaid===true&&r.payment.dueDate?r.payment.dueDate:''")&&src('app.mjs').includes("dueDate:prepaidDue||(s.project.seat&&pkg?.days?'':today.toISOString().slice(0,10))")&&src('app.mjs').includes("dueDate:prepaidDue||d.dueDate,"),'GC2 · GA22(v4-r2): 방향 제안 창의 기본 날은 새 제안이든 열린 제안 고치기든 결제 때 정한 날');
  const flow=src('request-flow.mjs');
  assert.ok(flow.includes("const state=(!error?.status||error.status===409)&&backend.sentState?await backend.sentState():'draft';"));
  assert.ok(flow.includes("sent=receipt;view.sending=false;rememberSent"));
  assert.ok(flow.includes("if(!ctx.paidPackage&&!ctx.paid)a.package=group.package;"));assert.ok(flow.includes("package(el){if(ctx.paidPackage&&el.dataset.id!==ctx.paidPackage)"));
  assert.ok(src('views.mjs').includes("파일은 여기서 언제든 다시 받을 수 있어요.</p>${portfolioLine(s)}${reviewOpen(s)}"));
});

// v4-r2(GPT 교차 검수 28건): 크몽 번호 정규화 · 선결제 날 · 구매 구성 · 옛 크몽 판정 · 수령 확인 알림 · 올리기 안내.
test('v4-r2 크몽 메모 번호: 날짜는 번호가 아니고, 「#KM-…」과 「KM-…」은 같은 번호로 막는다',async t=>{
  const {kmongRefTokens}=await import('./pulse-requests.mjs');
  assert.deepEqual(kmongRefTokens('크몽 주문 #KM-20261207'),['km-20261207']);assert.deepEqual(kmongRefTokens('2026-12345'),['2026-12345']);
  assert.deepEqual(kmongRefTokens('결제 2026-12-07'),[]);assert.deepEqual(kmongRefTokens('결제 20261207 (2026.12.07)'),[]);
  const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  const {Store}=await import('./store.mjs'),{createClientProjectsService}=await import('./client-projects.mjs'),{createPulseStudioService}=await import('./pulse-studio.mjs');
  const directory=await mkdtemp(join(tmpdir(),'synk-kmong-r2-')),store=new Store(directory);t.after(async()=>{store.close();await rm(directory,{recursive:true,force:true});});
  const owner=store.createUser({name:'owner',email:'owner@kmong-r2.test',role:'member',teamId:'team-a'});
  const service=createClientProjectsService({store}),studio=createPulseStudioService({store,clientProjects:service});
  const make=status=>{const project=service.save(owner,{title:'합성 크몽',customerName:'테스트 고객',terms:'영상 1편',dueDate:'2026-12-30',stage:'received'}).project;store.put('clientProjects',project.id,{...store.get('clientProjects',project.id),studio:studioOf({status,...(status==='confirmed'?{confirmedAt:new Date().toISOString()}:{})})});return project.id;};
  const pay=(id,input)=>()=>studio.staffMutate(owner,id,{action:'payment_confirm',revision:store.get('clientProjects',id).revision,...input});
  // GA1: 날짜만 같은 두 크몽 결제는 둘 다 저장된다.
  const a=make('confirmed'),b=make('confirmed');
  pay(a,{channel:'kmong',amount:290000,ref:'결제 2026-12-07'})();pay(b,{channel:'kmong',amount:290000,ref:'결제 2026-12-07'})();
  assert.equal(store.get('clientProjects',b).studio.request.payment.status,'confirmed');
  // GA21: 메모의 「#KM-20261207」 뒤 다른 의뢰의 선결제 「KM-20261207」은 409.
  const c=make('confirmed'),d=make('submitted');
  pay(c,{channel:'kmong',amount:290000,ref:'크몽 주문 #KM-20261207'})();
  assert.throws(pay(d,{prepaid:true,kmongOrderNo:'KM-20261207'}),error=>error.status===409);assert.equal(store.get('clientProjects',d).studio.request.payment,undefined);
  // 역방향: 선결제 번호 뒤 「(#km-7777)」 메모도 409.
  const e=make('submitted'),f=make('confirmed');
  pay(e,{prepaid:true,kmongOrderNo:'KM-7777'})();
  assert.throws(pay(f,{channel:'kmong',amount:290000,ref:'크몽 (#km-7777)'}),error=>error.status===409);
});

test('v4-r2 선결제 받으실 날 · 구매 구성 · 옛 크몽 판정',async()=>{
  const option=(name)=>({name,sentence:'한 문장이에요.',flow:[{at:'0:00',text:'시작'}],why:'까닭',assetId:'img1',recommended:false});
  // GA6: 결제 때 정한 날(12-17)이 지난 다음 날에도 같은 날로 보낸 방향 제안은 받는다.
  const paid=studioOf({status:'confirmed',confirmedAt:'2026-12-07T01:00:00.000Z'});act(paid,{action:'payment_confirm',prepaid:true,kmongOrderNo:'2026-5',paidOn:'2026-12-05'});
  assert.equal(paid.request.payment.dueDate,'2026-12-17');paid.assets=[{id:'img1',mimeType:'image/png',fileName:'a.png'}];
  const late={...stamp,at:'2026-12-18T02:00:00.000Z'},direction=dueDate=>({action:'propose_direction',lead:'두 방향',options:[option('가'),option('나')],modelId:'M11',price:290000,revisions:2,dueDate});
  assert.throws(()=>applyRequestAction({studio:paid,row:{stage:'received'},input:direction('2026-12-24'),staff:true,stamp:late}),error=>error.status===409);
  applyRequestAction({studio:paid,row:{stage:'received'},input:direction('2026-12-17'),staff:true,stamp:late});assert.equal(paid.request.directionProposal.dueDate,'2026-12-17');
  // GA24: 미정 의뢰의 크몽 선결제에 실제 구매 구성을 적으면 그 구성으로 잠그고 납기도 그 구성(30초 14일)으로 센다.
  for(const open of ['','ask']){
    const free=studioOf({answers:answers({package:open})});
    assert.throws(()=>act(free,{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-9001',package:'s99'}),/구매 구성을 확인해 주세요/);
    act(free,{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-9001',package:'s30'});assert.equal(free.request.answers.package,'s30');
    act(free,{action:'request_confirm'});assert.equal(free.request.payment.dueDate,'2026-12-21','12-07 + 14일');
  }
  assert.throws(()=>act(studioOf({status:'confirmed',confirmedAt:stamp.at}),{action:'payment_confirm',channel:'kmong',package:'s30'}),/구매 구성을 확인해 주세요/,'선결제가 아니면 받지 않는다');
  // GA7 · GA23: 받는 계좌 안내가 있는 결제는 메모에 크몽 낱말이 있어도 크몽이 아니고, 요청만 거친 옛 「크몽 주문 …」은 크몽이다. 「크몽 상담」은 아니다.
  const {kmongPaidRequest}=await import('./pulse-room-facts.mjs');
  assert.equal(kmongPaidRequest({payment:{status:'confirmed',channel:'kmong',ref:'크몽 상담 20261207',guide:'국민은행 123-456'}}),false);
  assert.equal(kmongPaidRequest({payment:{status:'confirmed',channel:'kmong',ref:'크몽 주문 20261207',requestedAt:stamp.at}}),true);
  assert.equal(kmongPaidRequest({payment:{status:'confirmed',channel:'kmong',ref:'크몽 상담 20261207',requestedAt:stamp.at}}),false);
  assert.equal(kmongPaidRequest({payment:{status:'confirmed',channel:'kmong',ref:'크몽 주문 20261207',requestedAt:stamp.at},paymentLog:[{kind:'requested',at:stamp.at,guide:'신한 110-000'}]}),false);
});

test('v4-r2 화면: 수령 확인 알림 · 올리기 안내 · 의뢰서 저장 잠금 · 접수증 날 · 선결제 구성 칸',async()=>{
  const vm=await import('node:vm');
  const src=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8'),app=src('app.mjs');
  // GA13: afterReceipt 뒤에 서는 mutate 알림이 고름 불일치를 덮지 않는다 — message 함수가 afterReceipt의 판정을 읽는다.
  const slice=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a,start);return app.slice(a,b);};
  const snippet=['function afterReceipt(){'+slice('function afterReceipt(){','\n').slice('function afterReceipt(){'.length),'async function submit(type,form,values){',slice("  if(type==='confirm-delivery'){","\n  if(type==='delivery-review'){"),'}','({afterReceipt,submit});'].join('\n');
  const run=async saved=>{const said=[];const ctx={s:{mode:'customer',project:{revision:4,closeout:{canConfirm:true,deliveryKey:'bundle',portfolioConsent:'',canReview:false,review:null}}},drafts:new Map(),draftKey:()=>'k',t:x=>x,notice(){},closeDialog(){},openDeliveryReview(){},options:()=>({}),
    request:async()=>({}),mutate:async(op,opts)=>{await op();ctx.s.project={...ctx.s.project,closeout:{...ctx.s.project.closeout,portfolioConsent:saved}};await opts.after();said.push(typeof opts.message==='function'?opts.message({}):opts.message);return true;}};
    const api=vm.runInNewContext(snippet,ctx);await api.submit('confirm-delivery',{dataset:{id:'bundle',revision:'4'}},{confirmed:'yes',portfolioConsent:'allow'});return said[0];};
  assert.equal(await run(''),'이미 수령 확인이 끝나 작품 소개 고름은 바뀌지 않았어요. 방에서 다시 골라 주세요.');
  assert.equal(await run('allow'),'수령 확인을 남겼어요.');
  // GA17: 비율을 모르는 파일 이름에는 9:16을 미루어 말하지 않고, 「Cleanser」는 클린본이 아니다.
  assert.deepEqual(doneGuideLines({finals:['최종본'],pkg:'s15'}),[]);assert.deepEqual(doneGuideLines({finals:['최종본 2:3'],pkg:'s15'}),[]);
  assert.deepEqual(doneGuideLines({pkg:'s15'}),['릴스 · 쇼츠: 9:16 세로 파일을 그대로 올려 주세요']);assert.deepEqual(doneGuideLines({finals:['최종본 9:16'],pkg:'s15'}),['릴스 · 쇼츠: 9:16 세로 파일을 그대로 올려 주세요']);
  assert.ok(!doneGuideLines({finals:['제품 (Cleanser) 16x9'],pkg:'s30'}).some(line=>/자막 없는 판/.test(line)));
  // GA2 · GA3 · GA15 · GA16 · GA24: 의뢰서 화면(긴 한 줄 파일이라 원문으로 확인).
  const flow=src('request-flow.mjs');
  assert.ok(flow.includes("const savedPkg=a.package;await backend.save?.(a,step().id);if(ctx.paid&&!ctx.paidPackage&&savedPkg&&savedPkg!=='ask'){ctx.paidPackage=savedPkg;if(a.package!==savedPkg){const prevPkg=a.package;a.package=savedPkg;"));
  assert.ok(flow.includes("if(bind==='email'){if(!view.sending)a.marketingConsent=false;"));assert.ok(flow.includes("if(!(bind==='marketingConsent'&&view.sending))a[bind]=el.checked;"));
  assert.ok(flow.includes("if(a.email!==el.dataset.id&&!view.sending)a.marketingConsent=false;"));
  assert.ok(flow.includes("due?dayLabel(due):isPrepaid&&pkg?.days?t('결제와 필수 자료 확인이 모두 끝난 날부터 {days}일',{days:pkg.days}):"));
  assert.equal(typeof en['결제와 필수 자료 확인이 모두 끝난 날부터 {days}일'],'string');
  assert.ok(app.includes("kmongOrderNo:order,...(values.package?{package:values.package}:{}),"));
  const dialog=unescape(dialogContent('desk-kmong-prepaid',{},{mode:'staff'})||'');
  assert.match(dialog,/<select name="package"><option value="">현재 의뢰서 구성 유지<\/option><option value="s15">s15<\/option>/);
});

test('v4-r3 실전 경계: 구성 변경 차단 · 미정 구성 선결제 · 보내는 중 이메일 잠금 · 잠긴 구성 재렌더 · 접수증 최신 날 · 설정 보류 안내',async()=>{
  const vm=await import('node:vm');
  // GA1 · GA2 · GA5(v4-r5): 방향 제안이나 시안이 이미 나간 의뢰는 크몽 선결제(prepaid)를 막고 일반 결제 확인을 쓴다.
  const proposed=()=>studioOf({directionProposal:{round:1,status:'sent',options:[],price:290000,revisions:2,dueDate:'2026-12-24'}});
  assert.throws(()=>act(proposed(),{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-4041',package:'photo'}),error=>error.status===409&&/일반 결제 확인/.test(error.message));
  assert.throws(()=>act(proposed(),{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-4041',package:'s15'}),error=>error.status===409&&/일반 결제 확인/.test(error.message));
  assert.throws(()=>act(studioOf({rounds:[{round:1,kind:'images'}]}),{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-4042',package:'s30'}),error=>error.status===409,'시안이 나간 의뢰도 같다');
  const openProposed=studioOf({status:'confirmed',answers:answers({package:'ask'}),directionProposal:{round:1,status:'sent',options:[],price:590000,revisions:3,dueDate:'2026-12-24'}});
  assert.throws(()=>act(openProposed,{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-4043',package:'s30'}),error=>error.status===409);
  act(openProposed,{action:'payment_confirm',channel:'kmong',kmongOrderNo:'KM-4043',amount:590000});assert.equal(openProposed.request.payment.status,'confirmed','방향 제안 뒤에는 일반 크몽 결제 확인을 쓴다');
  // GA26: 구성이 미정인 의뢰의 크몽 선결제는 실제 구매 구성을 함께 받아야 한다 — 30초를 적으면 잠그고 확인 뒤 14일로 센다.
  for(const open of ['','ask']){
    const free=studioOf({answers:answers({package:open})});
    assert.throws(()=>act(free,{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-5051'}),error=>error.status===400&&/의뢰서 구성이 미정이에요/.test(error.message));
    assert.equal(free.request.payment,undefined);
    act(free,{action:'payment_confirm',prepaid:true,kmongOrderNo:'KM-5051',package:'s30'});assert.equal(free.request.answers.package,'s30');
    act(free,{action:'request_confirm'});assert.equal(free.request.payment.dueDate,'2026-12-21');
  }
  const src=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8'),app=src('app.mjs'),flow=src('request-flow.mjs');
  assert.ok(app.includes("openDialog('desk-kmong-prepaid',{needPackage:s.project?.studio?.request?.status==='writing'||!s.project?.studio?.request?.answers?.package||s.project.studio.request.answers.package==='ask'})"),'쓰는 중이거나 구성 미정이면 산 구성을 반드시 고른다(구현 검수 CB1)');
  assert.match(unescape(dialogContent('desk-kmong-prepaid',{needPackage:true})),/<select name="package" required><option value="">구매한 구성을 골라 주세요<\/option><option value="s15">s15<\/option>/);
  assert.doesNotMatch(unescape(dialogContent('desk-kmong-prepaid',{needPackage:true})),/현재 의뢰서 구성 유지/);
  // GA2 · GA14 · GA18: 보내는 중(응답 미확정 포함)에는 이메일 칸이 잠기고, 오타 수정 단추 · 입력 이벤트가 이메일 · 동의 값을 바꾸지 않는다.
  const who=stepView('who',{...emptyAnswers(),email:'buyer@pulse-synthetic.test'},STEPS.find(step=>step.id==='who'),0,STEPS.length,{sending:true});
  assert.match(who,/data-bind="email"[^>]*disabled/);
  assert.doesNotMatch(stepView('who',{...emptyAnswers(),email:'buyer@pulse-synthetic.test'},STEPS.find(step=>step.id==='who'),0,STEPS.length,{}),/data-bind="email"[^>]*disabled/);
  const line=(start,end)=>{const a=flow.indexOf(start),b=flow.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return flow.slice(a,b);};
  const fixmailSrc=line('fixmail(el){','\n').trim().replace(/,$/,'');
  const listenerSrc=line("host.addEventListener('input',event=>{",'\n  let slateTimer');
  const harness=sending=>{
    const a={...emptyAnswers(),email:'buyer@pulse-synthetic.test',marketingConsent:true};const view={sending};let handler=null;
    const ctx={a,view,form:{querySelector:()=>null},mailFix(){},renderSlate(){},saved(){},$:()=>null,step:()=>({id:'who'}),updateCopy(){},updateNoticeLine(){},redrawNeeds(){},updateNext(){},renderSlateSoon(){},host:{addEventListener:(type,fn)=>{handler=fn;}}};
    const actions=vm.runInNewContext(`({${fixmailSrc}})`,ctx);vm.runInNewContext(listenerSrc,ctx);
    return {a,actions,input:target=>handler({target})};
  };
  const locked=harness(true);
  locked.actions.fixmail({dataset:{id:'buyer@pulse-synthetic.com'}});
  const typed={dataset:{bind:'email'},type:'email',value:'other@pulse-synthetic.test'};locked.input(typed);
  const box={dataset:{bind:'marketingConsent'},type:'checkbox',checked:false};locked.input(box);
  assert.equal(locked.a.email,'buyer@pulse-synthetic.test');assert.equal(locked.a.marketingConsent,true);
  assert.equal(typed.value,'buyer@pulse-synthetic.test','화면 값도 보낸 값으로 되돌린다');assert.equal(box.checked,true);
  const open=harness(false);open.input({dataset:{bind:'email'},type:'email',value:'other@pulse-synthetic.test'});
  assert.equal(open.a.email,'other@pulse-synthetic.test');assert.equal(open.a.marketingConsent,false,'잠금이 아니면 예전처럼 동의를 다시 받는다');
  // 상태 조회가 「아직 안 보냄」으로 확인될 때만 잠금을 푼다(알 수 없으면 그대로 잠근 채 같은 값으로만 다시 보낸다).
  assert.ok(flow.includes("const state=(!error?.status||error.status===409)&&backend.sentState?await backend.sentState():'draft';"));
  assert.ok(flow.includes("if(state==='draft')lock(false);"));
  // GA4(v4-r5): 저장 응답으로 구성이 잠겨 되돌리면 확인 화면과 사진↔영상 전환(files)만 본문을 다시 그리고, 같은 슬롯 입력 단계는 포커스를 지킨다.
  assert.ok(flow.includes("const slotChanged=Boolean(pkgOf({package:prevPkg})?.photo)!==Boolean(pkgOf(a)?.photo);if(step().id==='where')setRows('package',a.package);else if((step().id==='review'||step().id==='files'&&slotChanged)&&!busy)render(0,{focus:false});renderSlate();"));
  // GA3 · GA6 · GA7(v4-r5): sending 잠금 시 제출본 answers 보존 · 재입장 시 consent/rights 복원 · missing() 우회, 제출 응답의 최신 paidDue/prepaid 우선 반영.
  assert.ok(src('request-backend.mjs').includes("if(draft?.status==='sending')answers.consent=answers.rights=true;"));
  assert.ok(src('request-backend.mjs').includes("sending:draft?.status==='sending'"));
  assert.ok(flow.includes('sending:!!backend.sending'));
  assert.ok(flow.includes('const missing=()=>view.sending?null:'));
  assert.ok(flow.includes("due=receipt&&Object.hasOwn(receipt,'paidDue')?receipt.paidDue:ctx.paidDue,isPrepaid=receipt&&Object.hasOwn(receipt,'prepaid')?receipt.prepaid:ctx.prepaid;"));
  const {projectBackend}=await import('./public/pulse-app/request-backend.mjs');
  const project=(due,status='confirmed')=>({revision:3,updatedAt:'2026-12-07T02:00:00.000Z',studio:{request:{number:'P-1207-ABCD',answers:answers(),files:[],payment:{status,dueDate:due}}}});
  const realFetch=globalThis.fetch;
  try{
    for(const [reply,want] of [[project('2026-12-23'),'2026-12-23'],[project('2026-12-23','requested'),''],[project(''),'']]){
      globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({project:reply})});
      const backend=projectBackend({project:()=>project('2026-12-17'),csrf:()=>'c',accept(){}});
      const receipt=await backend.submit(emptyAnswers());assert.equal(receipt.paidDue,want);assert.equal(receipt.number,'P-1207-ABCD');
    }
  }finally{globalThis.fetch=realFetch;}
});
