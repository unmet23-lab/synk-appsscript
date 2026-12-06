// 12-07 Track 1(PULSE 크몽 판매 직전 보완): 크몽 선결제 입구 · 이중 결제 안내 차단, 수정 경계선 · 모델 권리 · 응답 시간, 크몽 메시지 한 줄 · 동의 분리 · 납품 완료 카드, 진단서 카드.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyRequestAction,requestView,normalizeRequestAnswers,emptyRequestAnswers} from './pulse-requests.mjs';
import {customerRoomFacts} from './pulse-room-facts.mjs';
import {AUDIT_DISCLAIMER} from './pulse-audit.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {PULSE_AUTO_REPLY_FALLBACK} from './pulse-auto-reply.mjs';
import {pulseFollowupReason} from './pulse-mail.mjs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {roomModel,roomState,payState,deskModel}=await import('./public/pulse-app/room-view.mjs');
const {roomView}=await import('./public/pulse-app/film-views.mjs');
const {deskView,kmongLines}=await import('./public/pulse-app/desk-view.mjs');
const {dialogContent}=await import('./public/pulse-app/views.mjs');
const {stepView}=await import('./public/pulse-app/request-flow.mjs');
const {STEPS,emptyAnswers,answersForServer,TRUST_GUIDE,REVISION_BOUNDARY,MODEL_USE,RESPONSE_TIME}=await import('./public/pulse-app/request-data.mjs');
const en=(await import('./public/pulse-app/i18n/en.mjs')).default;

const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-07T01:00:00.000Z'};
const answers=(extra={})=>({...emptyRequestAnswers(),name:'바삭칩',kind:'food',channels:['shorts'],package:'s15',oneThing:'한 봉지 30g이라 가볍게',contactName:'김합성',email:'buyer@pulse-synthetic.test',...extra});
const studioOf=(request={})=>({...emptyPulseStudio(),request:{schemaVersion:1,number:'P-1207-ABCD',status:'submitted',submittedAt:'2026-12-07T00:00:00.000Z',answers:answers(),files:[],asks:[],notes:[],rounds:[],...request}});
const act=(studio,input,{staff=true,row={stage:'received'}}={})=>applyRequestAction({studio,row,input,staff,stamp});
const unescape=html=>html.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");

test('크몽 선결제: 의뢰서 확인 전에도 크몽 주문 번호로 결제를 확인하고, 손님 보기에는 크몽 결제 사실만 내린다',()=>{
  const studio=studioOf();
  assert.throws(()=>act(studio,{action:'payment_confirm'}),error=>error.status===409&&/의뢰서 확인을 먼저/.test(error.message),'선결제가 아니면 확인 전에는 받지 않는다');
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true,channel:'direct'}),/크몽에서 받은 결제만/);
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:'yes'}),/선결제 값/);
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true,kmongOrderNo:'<script>'}),/4~40자/);
  assert.throws(()=>act(studio,{action:'payment_confirm',prepaid:true},{staff:false}),error=>error.status===403);
  assert.throws(()=>act(studioOf({status:'writing'}),{action:'payment_confirm',prepaid:true}),error=>error.status===409);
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
  const direction={round:1,at:'2026-12-07T02:00:00.000Z',status:'chosen',chosenId:'o1',lead:'두 방향',options:[option('o1','가'),option('o2','나')],modelId:'M06',price:390000,dueDate:'2026-12-20',revisions:2};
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
  assert.match(model,/비전속 가상 모델/);assert.match(model,/브랜드 전속 모델을 별도 전용 인물 계약으로/);assert.match(MODEL_USE,/비전속 가상 모델/);
  assert.equal(PULSE_AUTO_REPLY_FALLBACK,'문의 잘 받았어요. 담당자에게 바로 전달했고, 평일 오전 10시부터 저녁 7시 사이 두 시간 안에 이 화면에서 답을 드릴게요.');
  for(const key of [REVISION_BOUNDARY,MODEL_USE,RESPONSE_TIME,refund,model])assert.ok(Object.hasOwn(en,key),'영어 사전: '+key.slice(0,20));
  const kmong=JSON.parse(readFileSync(new URL('../../../크몽_상품글_20261029/ad_video.json',import.meta.url),'utf8'));
  const text=[kmong.serviceDescription,kmong.revisionPolicy,...kmong.faq.map(item=>item.question+' '+item.answer)].join('\n');
  assert.match(text,/주문 결제와 필수 자료가 다 모인 날부터 주말·공휴일을 포함한 달력 기준으로 STANDARD 10일 · DELUXE 14일 · PREMIUM 21일/);
  assert.match(text,/제작상 오류는 수정 횟수에서 빼지 않고 끝까지 바로잡아 드립니다/);assert.match(text,/기획 방향이나 대본 자체를 바꾸실 때는 추가 주문으로 진행합니다/);
  assert.match(text,/평일 오전 10시부터 저녁 7시 사이 두 시간 안에/);assert.match(text,/비전속 가상 모델/);assert.match(text,/별도 전용 인물 계약/);
  assert.deepEqual(kmong.packages.map(item=>item.price),[290000,590000,1490000]);assert.match(text,/기업 캠페인은 250만원부터/);
  assert.doesNotMatch(text,/https?:\/\/|synk\.im|할인|정가|취소선|→\s*\d/,'notToClaim: 외부 주소 · 취소선 정가 비교 없음');
  assert.doesNotMatch(text,/Seedance|Higgsfield|Kling|Sora|Veo|Claude|GPT|Gemini|Suno/i,'도구 이름 없음');
});

test('후속 안내 메일 동의는 선택이고 기본 꺼짐이며 접수와 따로다',()=>{
  assert.equal(normalizeRequestAnswers({}).marketingConsent,false);assert.equal(normalizeRequestAnswers({marketingConsent:true}).marketingConsent,true);
  assert.equal(normalizeRequestAnswers({marketingConsent:'yes'}).marketingConsent,false);
  assert.equal(emptyAnswers().marketingConsent,false);
  assert.equal('marketingConsent' in answersForServer(emptyAnswers()),false,'끈 값은 보내지 않는다(옛 서버 호환)');
  assert.equal(answersForServer({...emptyAnswers(),marketingConsent:true}).marketingConsent,true);
  const html=stepView('review',{...emptyAnswers(),name:'바삭칩',package:'s15'},STEPS.find(step=>step.id==='review'),0,STEPS.length,{});
  const box=html.match(/<label class="sx-tick is-optional"[^>]*><input type="checkbox" data-bind="marketingConsent" ?>/);
  assert.ok(box,'선택 칸, 기본 꺼짐');assert.match(html,/제작 완료 후 후속 활용 안내와 새 소식을 메일로 받아 볼게요 \(선택\)/);assert.match(html,/고르지 않으셔도 접수와 제작은 똑같이 진행돼요/);
  assert.ok(html.indexOf('data-bind="rights"')<html.indexOf('data-bind="marketingConsent"'),'필수 동의 둘 뒤에 따로 선다');
});

test('진단서: 접수하면 1차판이 생기고, 담당자 정밀판(request_audit)으로 바뀌며, 손님 방에 접힌 카드로 보인다',()=>{
  const studio=studioOf({status:'writing',number:'',submittedAt:undefined});
  applyRequestAction({studio,row:{stage:'received'},input:{action:'request_submit',answers:{...answers({facts:'다이어트에 최고'}),consent:true,rights:true}},staff:false,stamp});
  const auto=studio.request.auditCard;assert.equal(auto.source,'auto');assert.equal(auto.disclaimer,AUDIT_DISCLAIMER);assert.ok(auto.risks.some(item=>item.word==='다이어트 효과'));
  assert.throws(()=>act(studio,{action:'request_audit',auditCard:{strengths:['a']}},{staff:false}),error=>error.status===403);
  act(studio,{action:'request_audit',auditCard:{strengths:['바삭한 소리','30g 한 봉지'],risks:[{word:'다이어트',why:'일반 식품',suggest:'가볍게 한 끼'}],hooks:[{type:'visual',line:'봉지를 여는 소리로 시작'}]}});
  assert.equal(studio.request.auditCard.source,'ai');assert.equal(studio.request.auditCard.by,'담당자');
  assert.equal(requestView(studio).auditCard.by,undefined,'담당자 이름은 손님 보기에 내리지 않는다(CC5)');assert.equal(requestView(studio,{staff:true}).auditCard.by,'담당자');
  // 손님이 다시 저장 · 제출해도 정밀판은 덮지 않는다.
  applyRequestAction({studio,row:{stage:'received'},input:{action:'request_submit',answers:{...answers(),consent:true,rights:true}},staff:false,stamp});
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
  // 15초 패키지에 최종 파일 하나(이름에 비율 없음): 세로 9:16 한 줄만 — 받지 않은 가로 · 클린본을 올리라고 하지 않는다(GA5).
  assert.match(card,/릴스 · 쇼츠: 9:16 세로/);assert.doesNotMatch(card,/유튜브: 16:9 가로/);assert.doesNotMatch(card,/상세페이지: 자막 없는 클린본/);
  assert.match(card,/이미 만들어 둔 모델과 제품 자료 그대로, 첫 3초 도입부 교체나 단골 구매 질문에 답하는 후속편을 이어 만들 수 있어요\./);
  assert.match(card,/크몽에서 안전결제로 다시 주문해 주시면/);
  const links=[...card.matchAll(/<a [^>]*>/g)].map(match=>match[0]);
  assert.deepEqual(links,['<a class="sx-link" href="https://synk.im/shift/ai-one-task/?role=shop&task=adCopy" target="_blank" rel="noopener noreferrer">'],'바깥 링크는 무료 실습 하나');
  assert.ok(card.indexOf('무료 1분 실습 열기')>card.indexOf('후속편을 이어 만들 수 있어요'),'실습 다리는 다음 주문 뒤(2순위)');
  assert.match(card,/data-action="portfolio-consent" data-value="allow">공개하신 뒤에 소개해도 좋아요/);assert.match(card,/data-value="decline">소개하지 말아 주세요/);
  const directHtml=unescape(roomView(roomModel(done({status:'confirmed',channel:'direct'},{portfolioConsent:'allow'})),{bar:false}));
  const direct=directHtml.slice(directHtml.indexOf('<section class="sx-done"'),directHtml.indexOf('</section>',directHtml.indexOf('<section class="sx-done"')));
  assert.doesNotMatch(direct,/크몽/,'직접 건은 크몽 말이 없다');assert.match(direct,/아래 「다음 편 묻기」로 담당자에게/);assert.match(direct,/작품 소개: 공개하신 뒤에 소개해도 좋다고 하셨어요/);
  const legacy=unescape(roomView(roomModel(done({status:'confirmed'})),{bar:false}));assert.doesNotMatch(legacy,/data-done-portfolio/,'작품 소개 칸을 모르는 서버에는 단추가 없다');
  // 수령 확인 창: 작품 소개 동의는 수령 확인 칸과 다른 선택 칸(기본 아무것도 고르지 않음).
  const dialog=dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[],portfolio:true});
  assert.match(dialog,/<fieldset class="receipt-portfolio"><legend>완성한 광고를 SYNK PULSE 작품으로 소개해도 될까요\? \(선택\)<\/legend>/);
  assert.doesNotMatch(dialog,/name="portfolioConsent"[^>]*checked/);assert.match(dialog,/name="confirmed" value="yes" required/);
  assert.doesNotMatch(dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[]}),/receipt-portfolio/);
  // 아직 고르지 않은 동의(빈 글자 '')에도 고르는 칸이 보인다(CB9). 옛 서버(null)에는 없다.
  assert.match(dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[],portfolio:''}),/<fieldset class="receipt-portfolio">/);
  assert.doesNotMatch(dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[],portfolio:null}),/receipt-portfolio/);
  // 받은 파일 · 패키지에 맞는 매체별 안내(GA5).
  const guide=(pkg,labels,payment={status:'confirmed',channel:'direct'})=>{const p=done(payment,{portfolioConsent:''});p.studio.request.answers.package=pkg;p.versions=[p.versions[0],...labels.map((label,i)=>({id:'f'+i,kind:'final',label,createdAt:at,approvedPreviewId:'v1'}))];const html=unescape(roomView(roomModel(p),{bar:false}));const start=html.indexOf('<section class="sx-done"');return html.slice(start,html.indexOf('</section>',start));};
  const all=guide('s30',['세로 9:16','가로 16:9','클린본(자막 없음)']);
  assert.match(all,/릴스 · 쇼츠: 9:16 세로/);assert.match(all,/유튜브: 16:9 가로/);assert.match(all,/상세페이지: 자막 없는 클린본/);
  const plain=guide('s30',['최종본']);
  assert.doesNotMatch(plain,/9:16 세로 파일을 그대로|16:9 가로 파일을 올리고|자막 없는 클린본을 넣고/);
  assert.match(plain,/받으신 파일의 화면 비율에 맞춰 릴스 · 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\. 자막이 없는 클린본이 함께 있다면 상세페이지나 편집 소스로 활용하실 수 있어요\./);
  const wide=guide('s15',['유튜브용 가로']);assert.match(wide,/유튜브: 16:9 가로/);assert.doesNotMatch(wide,/릴스 · 쇼츠: 9:16/);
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
