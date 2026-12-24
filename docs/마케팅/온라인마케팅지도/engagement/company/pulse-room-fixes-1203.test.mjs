import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 12-03 PULSE 고객 앱 깨진 곳 고침: 없는 크몽 상품 링크 대신 손님 방 결제 칸의 결제 안내, 결제한 날부터 세는 받으실 날,
// 「더 알려 주실 것」 접기, 휴대폰 첫 화면의 「광고 의뢰하기」, 오늘 기준으로 세는 예시 날짜.
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const code=text=>text.split(/\r?\n/).filter(line=>!line.trimStart().startsWith('//')).join('\n');
// 줄 끝에서 갈라지지 않게 묶은 조각(12-24)은 걷어 내고 글만 견준다.
const whole=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replaceAll('\u00a0· ',' · ');
const between=(text,from,to)=>{const a=text.indexOf(from),b=text.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,`${from} … ${to}`);return text.slice(a,b);};

test('결제 카드와 끝맺음은 없는 크몽 상품으로 보내지 않고, 담당자의 결제 안내를 결제 칸에 그린다',()=>{
  const views=read('film-views.mjs');
  assert.doesNotMatch(views,/KMONG_GIG|kmong\.com/,'404가 난 크몽 상품 주소가 없다');
  const cards=code(between(views,'function payCard(','function chosenCard('));
  // 12-07 Track 1: 끝맺음의 크몽 구매확정 · 크몽 재주문 안내는 크몽 결제를 확인한 주문(kmong)에만 — 그 갈래를 빼면 결제 카드 · 끝맺음 글에 크몽이 없다.
  assert.doesNotMatch(cards.replace(/kmong\?`[^`]*`/g,'').replace(/kmong\?t\('[^']*'\)/g,''),/크몽/,'결제 카드 · 끝맺음 글에 크몽이 없다(크몽 주문 갈래 밖)');
  assert.match(cards,/data-pay-guide/,'열린 결제 안내는 결제 칸에');
  assert.ok(cards.includes('${legacy?`<div class="sx-pay-act"><button type="button" class="sx-go is-solid" data-room-do="journal">'),'「나눈 말」로 가는 단추는 안내를 결제 상태로 받지 않는 앞 판 서버일 때만');
  assert.match(cards,/안내대로 결제하실 때 접수 번호를 함께 적어 주세요/);
});

test('받으실 날은 서버처럼 결제한 날부터 세고, 보내기 전 날짜는 어림(쯤)으로만 말한다',()=>{
  const flow=read('request-flow.mjs');
  assert.doesNotMatch(code(flow),/자료가 다 모인 날부터|오늘 다 모이면/,'서버가 쓰지 않는 셈(자료가 다 모인 날)을 약속하지 않는다');
  assert.doesNotMatch(read('i18n/en.mjs'),/자료가 다 모인 날부터|오늘 다 모이면/,'옛 글의 번역 줄도 남지 않는다');
  assert.match(flow,/받으실 날은 결제한 날부터 \{days\}일이에요/);
  assert.match(flow,/오늘 보내시면 \{day\}쯤 받으실 수 있어요/);
  assert.match(read('room-view.mjs'),/결제한 날부터 \{days\}일/);
});

test('「더 알려 주실 것」 접기는 방 머리 「더 보기」 차림(.sx-more)과 이름이 겹치지 않는다',()=>{
  const flow=read('request-flow.mjs'),css=read('film.css');
  assert.match(flow,/<details class="sx-q-more" data-in>/);
  assert.doesNotMatch(flow,/<details class="sx-more"/);
  assert.match(css,/\.sx-q-more\[open\]\{display:flex;flex-direction:column;gap:12px\}/);
});

test('달력 머리는 다섯 주가 걸친 달의 처음과 끝(「11월 ~ 1월」)이고, 첫 칸과 달이 바뀌는 칸에 달을 적는다(화면 검수 A4)',()=>{
  const flow=read('request-flow.mjs');
  assert.ok(flow.includes("const head=typeof months.formatRange==='function'?months.formatRange(new Date(first),new Date(last)):"),'머리는 처음 달 ~ 끝 달');
  assert.ok(flow.includes('last=first+34*DAY_MS'),'끝 달은 다섯째 주 토요일의 달');
  assert.ok(flow.includes('${d===1||i===0?`${new Date(time).getUTCMonth()+1}.${d}`:d}'),'첫 칸(지난달일 수 있다)과 1일 칸은 「11.29」 「12.1」처럼');
  const months=new Intl.DateTimeFormat('ko-KR',{month:'long',timeZone:'UTC'});
  assert.equal(months.formatRange(new Date(Date.UTC(2026,10,29)),new Date(Date.UTC(2027,0,2))),'11월 ~ 1월','이 노드의 Intl도 범위를 쓴다');
});

test('사진 의뢰의 결제 · 환불 글은 첫 장 기준이고, 받으실 날 설명은 결제한 날부터 센다(화면 검수 A1 · A2 · A3)',()=>{
  const views=read('film-views.mjs'),flow=read('request-flow.mjs'),en=read('i18n/en.mjs');
  assert.doesNotMatch(code(views),/다 모였을 때 기준/);assert.doesNotMatch(en,/다 모였을 때 기준/);
  assert.ok(views.includes("t('결제한 날부터 세요. 주말과 공휴일을 포함한 날이고, 확인이 늦어지면 그만큼 함께 미뤄요')"),'받으실 날 설명(A1)');
  assert.ok(flow.includes(`:a.package==='photo'?t('결제는 첫 장을 보신 뒤에 해요.`),'의뢰서 약관 줄의 사진 갈래(A2)');
  const card=code(between(views,'function payCard(','function doneCard('));
  assert.ok(card.includes("p.photo?t('첫 장을 보시고 승인하시면 "),'결제 접기의 결제 글(A3)');
  assert.ok(card.includes("p.photo?t('첫 장까지는 값을 받지 않아 그만두셔도 비용이 없어요."),'결제 접기의 취소 · 환불 글(A3)');
  for(const key of ['"결제는 첫 장을 보신 뒤에 해요.','"첫 장을 보시고 승인하시면 ','"첫 장까지는 값을 받지 않아 그만두셔도','"결제한 날부터 세요. 주말과'])assert.ok(en.includes(key),key);
});

test('12-03 결제 카드(서버 검수 GA1 · GB3): 결제 안내는 결제 상태의 칸이고 「나눈 말」에 글을 남기지 않는다 — 같은 안내는 막고, 고치면 요청한 날과 사람은 그대로, 고침은 스무 번까지',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const {freshTranslation}=await import('./pulse-translations.mjs');
  const fresh=()=>({status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentLog:[]});
  const studio={request:fresh()},row={messages:[]};
  const ask=(input,{target=row,store=studio,locale='ko',by='김하늘',at='2026-12-03T03:00:00.000Z'}={})=>applyRequestAction({studio:store,row:target,input:{action:'payment_request',amount:290000,...input},staff:true,stamp:{at,authorName:by},locale});
  assert.throws(()=>ask({}),error=>error.status===409,'안내 칸을 모르는 앞 판 창은 새로 고치게');
  for(const guide of ['','   '])assert.throws(()=>ask({guide}),error=>error.status===400,JSON.stringify(guide));
  assert.equal(studio.request.payment,undefined,'안내 없이 결제 요청이 서지 않는다');
  ask({guide:'받는 계좌: 합성은행(시험용)'});
  assert.deepEqual(studio.request.payment,{status:'requested',requestedAt:'2026-12-03T03:00:00.000Z',requestedBy:'김하늘',amount:290000,guide:'받는 계좌: 합성은행(시험용)',guideAt:'2026-12-03T03:00:00.000Z'});
  assert.equal(row.messages.length,0,'「나눈 말」에 결제 글이 없다');
  // 같은 안내 · 같은 금액은 다시 받지 않는다(알림과 메일이 또 가지 않게).
  assert.throws(()=>ask({guide:' 받는 계좌: 합성은행(시험용) '},{at:'2026-12-03T04:00:00.000Z'}),error=>error.status===409);
  // 고쳐 보내면 처음 요청한 때와 사람은 그대로, 안내와 고친 때만 바뀐다. 금액만 고쳐도 받는다.
  ask({guide:'받는 계좌: 합성은행 새 계좌(시험용)'},{by:'박다른',at:'2026-12-03T05:00:00.000Z'});
  assert.deepEqual(studio.request.payment,{status:'requested',requestedAt:'2026-12-03T03:00:00.000Z',requestedBy:'김하늘',amount:290000,guide:'받는 계좌: 합성은행 새 계좌(시험용)',guideAt:'2026-12-03T05:00:00.000Z',revised:1});
  ask({guide:'받는 계좌: 합성은행 새 계좌(시험용)',amount:300000},{at:'2026-12-03T06:00:00.000Z'});
  assert.deepEqual([studio.request.payment.amount,studio.request.payment.revised],[300000,2]);
  assert.deepEqual(studio.request.paymentLog.map(line=>[line.kind,line.amount,!!line.revised]),[['requested',290000,false],['requested',290000,true],['requested',300000,true]]);
  for(let i=3;i<=20;i++)ask({guide:`받는 계좌: 합성은행 ${i}번(시험용)`});
  assert.equal(studio.request.payment.revised,20);
  assert.throws(()=>ask({guide:'받는 계좌: 합성은행 21번(시험용)'}),error=>error.status===409&&/스무 번/.test(error.message));
  assert.equal(studio.request.payment.guide,'받는 계좌: 합성은행 20번(시험용)','넘친 고침은 쓰지 않는다');
  // 글이 가득 찬 방도 결제 안내를 받는다(「나눈 말」 글 상한과 얽히지 않는다).
  const crowded={request:fresh()},full={messages:Array.from({length:300},(_,i)=>({id:'m'+i,text:'x',visibility:'customer',author:'customer'}))};
  ask({guide:'받는 계좌: 합성은행(시험용)'},{store:crowded,target:full});
  assert.equal(crowded.request.payment.status,'requested');assert.equal(full.messages.length,300);
  // 영어 프로젝트: 손님에게 보일 영어 안내가 함께 있어야 받고, 번역만 고쳐도 받는다.
  const english={request:fresh()},englishRow={messages:[]},en=(input,at)=>ask(input,{store:english,target:englishRow,locale:'en',...(at?{at}:{})});
  assert.throws(()=>en({guide:'받는 계좌: 합성은행(시험용)'}),error=>error.status===409&&/영어 프로젝트예요/.test(error.message));
  assert.equal(english.request.payment,undefined);
  en({guide:'받는 계좌: 합성은행(시험용)',translation:{guide:'Account: Test Bank (test only)'}});
  assert.equal(freshTranslation(english.translations,'payment:guide','받는 계좌: 합성은행(시험용)','en'),'Account: Test Bank (test only)');
  assert.throws(()=>en({guide:'받는 계좌: 합성은행(시험용)',translation:{guide:'Account: Test Bank (test only)'}},'2026-12-03T04:00:00.000Z'),error=>error.status===409,'같은 안내 · 같은 번역');
  en({guide:'받는 계좌: 합성은행(시험용)',translation:{guide:'Account: Test Bank, test only'}},'2026-12-03T05:00:00.000Z');
  assert.equal(english.request.payment.revised,1);assert.equal(freshTranslation(english.translations,'payment:guide','받는 계좌: 합성은행(시험용)','en'),'Account: Test Bank, test only');
  assert.equal(englishRow.messages.length,0);
});

test('12-03 결제 카드 번역: 열린 결제 요청의 안내만 결제 안내 창의 직원 보기에 서고(일반 번역 고치기 목록에는 없다), 영어 손님 보기는 검토한 번역을 그린다',async()=>{
  const {staffSources,withTranslation,localizeCustomerProject,translationStaffView}=await import('./pulse-translations.mjs');
  const {deskView}=await import('./public/pulse-app/desk-view.mjs');
  const guide='받는 계좌: 합성은행(시험용)',studio=(status,extra={})=>({request:{status:'confirmed',payment:{status,amount:290000,guide,...extra}}});
  // 셋째 서버 검수 GC1: 결제 안내의 번역은 결제 안내 창(payment_request)에서만 적는다 — 일반 번역 고치기(save_translation)가 찾는 기본 목록에는 없다.
  assert.equal(staffSources(studio('requested')).has('payment:guide'),false,'일반 번역 고치기 목록');
  assert.deepEqual(staffSources(studio('requested'),null,{inline:true}).get('payment:guide'),{text:guide,max:1500});
  for(const status of ['cancelled','confirmed'])assert.equal(staffSources(studio(status),null,{inline:true}).has('payment:guide'),false,status);
  assert.equal(staffSources(studio('requested',{guide:undefined}),null,{inline:true}).has('payment:guide'),false,'안내 없는 요청');
  // 직원 보기는 결제 안내 창이 지금 영어를 채우도록 inline 표시와 함께 싣고, 데스크의 번역 목록은 그 칸을 그리지 않는다.
  const view=translationStaffView({...studio('requested'),translations:withTranslation({},{key:'payment:guide',source:guide,max:1500,text:'Account: Test Bank (test only)',locale:'en'})},null,'en');
  assert.deepEqual(view.entries['payment:guide'],{source:guide,max:3000,text:'Account: Test Bank (test only)',status:'reviewed',fresh:true,inline:true});
  const model={id:'p',number:'P-001',at:'12/03',title:'합성 탄산수',contact:'',brief:[],files:[],attachments:[],checks:[],note:null,confirmed:true,canDirect:true,rounds:[],queue:[],canEdit:true};
  const desk=deskView({...model,translation:{locale:'en',entries:{...view.entries,'project:title':{source:'탄산수 15초 광고',max:320,text:'',status:'',fresh:false}}}},{bar:false});
  assert.doesNotMatch(desk,/data-id="payment:guide"|payment · /);assert.match(desk,/data-id="project:title"/);assert.match(desk,/손님에게 보일 영어 <span class="mono">0\/1<\/span>/);
  const map=withTranslation({},{key:'payment:guide',source:guide,max:1500,text:'Account: Test Bank (test only)',locale:'en'}),tx=value=>value;
  const project=g=>({studio:{request:{payment:{status:'requested',amount:290000,guide:g}}}});
  assert.equal(localizeCustomerProject(project(guide),{map,locale:'en',text:tx,producer:'Haneul'}).studio.request.payment.guide,'Account: Test Bank (test only)');
  assert.equal(localizeCustomerProject(project(guide+' 고침'),{map,locale:'en',text:tx,producer:'Haneul'}).studio.request.payment.guide,guide+' 고침','원문이 바뀌면 옛 번역을 쓰지 않는다');
  const korean=project(guide);assert.equal(localizeCustomerProject(korean,{map,locale:'ko',text:tx,producer:'김하늘'}),korean,'한국어 손님은 그대로');
});

test('12-03 결제 카드 화면: 열린 안내만 결제 칸에 그리고(거두거나 확인하면 내려간다), 「나눈 말」 단추는 앞 판 서버일 때만, 안내 없이 열린 요청과 요청 전은 담당자 차례',async()=>{
  const {roomModel,turnOf,staffBoard,payPhase}=await import('./public/pulse-app/room-view.mjs');
  const {roomView}=await import('./public/pulse-app/film-views.mjs');
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const at='2026-12-03T03:00:00.000Z',guide='받는 계좌: 합성은행(시험용)\n예금주: 합성상사';
  const project=(payment,{flag=true,id='p1'}={})=>({id,title:'오미톡',customerName:'합성 음료',ownerName:'김하늘',stage:'planning',revision:3,versions:[],messages:[],updatedAt:at,
    studio:{assets:[],scenes:[],comments:[],feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:false,maxItems:20,nextNumber:1},
      request:{status:'confirmed',number:'P-1203-AB12',submittedAt:at,confirmedAt:at,answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],
        rounds:[{round:1,kind:'script',sentAt:at,approvedAt:at,scenes:[]}],scriptApprovedAt:at,paymentFlow:true,...(flag?{paymentGuide:true}:{}),...(payment?{payment}:{})}}});
  const view=p=>roomView(roomModel(p),{bar:false});
  const open=project({status:'requested',requestedAt:at,amount:290000,guide});
  assert.deepEqual([payPhase(open.studio.request),turnOf(open)],['open','you']);
  const shown=view(open);
  assert.ok(whole(shown).includes('<div class="sx-pay-guide" data-pay-guide><p class="sx-small">담당자의 결제 안내</p><p class="sx-body sx-pay-guide-text">받는 계좌: 합성은행(시험용)\n예금주: 합성상사</p></div>'),'열린 안내를 결제 칸에');
  assert.doesNotMatch(shown,/data-room-do="journal"/,'안내가 결제 칸에 있으면 「나눈 말」로 보내지 않는다');assert.match(shown,/결제해 주세요/);
  // 받는 계좌 없이 열린 요청(크몽 때 열린 것): 담당자가 다시 적을 차례.
  const preparing=project({status:'requested',requestedAt:at,amount:290000},{id:'p2'});
  assert.deepEqual([payPhase(preparing.studio.request),turnOf(preparing)],['preparing','us']);
  const prepView=view(preparing);
  assert.match(prepView,/결제 안내를 준비하고 있어요/);assert.match(prepView,/담당자가 받는 계좌를 곧 이 방에 적어 드려요/);assert.doesNotMatch(prepView,/data-pay-guide|data-room-do="journal"/);
  // 결제 차례(요청 전)도 담당자 차례.
  const waiting=project(null,{id:'p3'});
  assert.deepEqual([payPhase(waiting.studio.request),turnOf(waiting)],['waiting','us']);
  // 앞 판 서버(안내를 결제 상태로 받지 않음): 앞 판 그대로 「나눈 말」 단추.
  const legacy=project({status:'requested',requestedAt:at,amount:290000},{flag:false,id:'p4'});
  assert.deepEqual([payPhase(legacy.studio.request),turnOf(legacy)],['legacy','you']);
  assert.match(view(legacy),/data-room-do="journal"/);assert.doesNotMatch(view(legacy),/data-pay-guide/);
  // 거두거나 확인하면 안내가 내려간다(서버도 손님 보기에서 뺀다 — 화면은 남은 칸이 있어도 그리지 않는다).
  for(const payment of [{status:'cancelled',requestedAt:at,cancelledAt:at,amount:290000,guide},{status:'confirmed',requestedAt:at,confirmedAt:at,amount:290000,dueDate:'2026-12-13',guide}])
    assert.doesNotMatch(view(project(payment)),/data-pay-guide|합성은행/,payment.status);
  // 직원 결제 칸: 열린 안내는 손님 방에 보이는 그대로 한 줄, 받는 계좌 없이 열린 요청은 다시 적으라는 줄, 앞 판 서버면 앞 판 칸 그대로.
  const {deskModel}=await import('./public/pulse-app/room-view.mjs'),{deskView}=await import('./public/pulse-app/desk-view.mjs');
  const desk=p=>deskView({...deskModel(p),queue:[],canEdit:true},{bar:false});
  assert.ok(desk(open).includes('<p class="desk-at">손님 방 결제 안내: 받는 계좌: 합성은행(시험용) / 예금주: 합성상사</p>'));
  assert.ok(desk(preparing).includes('<p class="desk-at desk-pay-warn"><b>받는 계좌가 아직 손님 방에 없어요.</b> 「결제 안내 다시 적기」로 받는 계좌를 적어 보내 주세요.</p>'));
  assert.doesNotMatch(desk(legacy),/손님 방 결제 안내|desk-pay-warn/);
  // 직원 목록의 차례도 같은 판정.
  const board=staffBoard([open,preparing,waiting,legacy],Date.parse(at));
  assert.deepEqual(Object.fromEntries([...board.ours,...board.theirs].map(item=>[item.id,item.turn]).sort()),{p1:'them',p2:'us',p3:'us',p4:'them'});
});

// 직접 의뢰한 손님의 결제는 계좌 이체와 카드다(12-24 유호님 「계좌와 카드로」). 카드 결제 주소는 결제 안내의 끝 줄로 함께 저장하고, 손님 결제 카드는 그 줄을 단추로 그린다.
test('계좌와 카드: 결제 안내에 카드 결제 주소가 있으면 손님 방에 카드 단추가 함께 서고, 없으면 계좌만 보인다',async()=>{
  const {roomModel,payModel,payGuideParts,payGuideJoin,payCardUrl}=await import('./public/pulse-app/room-view.mjs');
  const {roomView}=await import('./public/pulse-app/film-views.mjs');
  const {dialogContent}=await import('./public/pulse-app/views.mjs');
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const {roomPayCard}=await import('./pulse-room-facts.mjs');
  const at='2026-12-24T03:00:00.000Z',bank='받는 계좌: 합성은행(시험용)\n예금주: 합성상사',url='https://pay.example.com/l/abc?x=1&y=2';
  // 묶기와 떼기는 서로 되돌린다. 줄 끝이 CRLF여도, 영어 안내여도 같다.
  const both=payGuideJoin(bank,url);
  assert.equal(both,`${bank}\n카드 결제: ${url}`);assert.deepEqual(payGuideParts(both),{text:bank,card:url});
  assert.deepEqual(payGuideParts(both.replaceAll('\n','\r\n')),{text:bank.replaceAll('\n','\r\n'),card:url});
  assert.deepEqual(payGuideParts(payGuideJoin('Account: Test Bank',url,'Card payment')),{text:'Account: Test Bank',card:url});
  assert.deepEqual(payGuideParts(`받는 계좌: 합성은행\n카드 결제: ${url}\n예금주: 합성상사`),{text:'받는 계좌: 합성은행\n예금주: 합성상사',card:url},'가운데 줄이어도 뗀다');
  assert.equal(payGuideJoin(bank,''),bank);assert.deepEqual(payGuideParts(undefined),{text:'',card:''});
  // https가 아니거나 계정 이름이 섞인 주소는 단추로 그리지 않고 글로 남긴다.
  for(const bad of ['http://pay.example.com/a','javascript:alert(1)','https://user:pw@pay.example.com/a','https://localhost/a','https://123/pay','https://203.0.113.5/pay','https://pay.example.com/a (합성음료)','https://pay.example.com/a https://pay.example.com/b','결제 주소']){
    assert.equal(payCardUrl(bad),'',bad);const text=`${bank}\n카드 결제: ${bad}`;assert.deepEqual(payGuideParts(text),{text,card:''},bad);
  }
  const project=guide=>({id:'p1',title:'합성 탄산수',customerName:'합성 음료',ownerName:'김하늘',stage:'planning',revision:3,versions:[],messages:[],updatedAt:at,
    studio:{assets:[],scenes:[],comments:[],feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:false,maxItems:20,nextNumber:1},
      request:{status:'confirmed',number:'P-1224-AB12',submittedAt:at,confirmedAt:at,answers:{...emptyAnswers(),name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],
        rounds:[{round:1,kind:'script',sentAt:at,approvedAt:at,scenes:[]}],scriptApprovedAt:at,paymentFlow:true,paymentGuide:true,payment:{status:'requested',requestedAt:at,amount:290000,guide}}}});
  const view=guide=>roomView(roomModel(project(guide)),{bar:false});
  const withCard=view(both);
  assert.deepEqual([payModel(project(both)).guide,payModel(project(both)).card],[bank,url]);
  assert.ok(withCard.includes('<a class="sx-go is-solid sx-pay-card" data-pay-card href="https://pay.example.com/l/abc?x=1&amp;y=2" target="_blank" rel="noopener noreferrer"><span>카드로 결제하기</span>'));
  assert.ok(whole(withCard).includes(`<p class="sx-body sx-pay-guide-text">${bank}</p>`)&&withCard.includes(`data-guide="${bank}"`),'계좌 칸과 복사에는 카드 주소가 섞이지 않는다');
  assert.match(withCard,/계좌로 보내실 때는 접수 번호를 함께 적어 주세요/);assert.doesNotMatch(withCard,/카드 결제: https/);
  const bankOnly=view(bank);
  assert.doesNotMatch(bankOnly,/data-pay-card|카드로 결제하기/);assert.match(bankOnly,/안내대로 결제하실 때 접수 번호를 함께 적어 주세요/);
  // 자동 안내의 사실도 같은 판정이다(카드 단추가 있을 때만 카드로 결제할 수 있다고 말한다).
  for(const guide of [both,both.replaceAll('\n','\r\n'),bank,`${bank}\n카드 결제: http://pay.example.com/a`,`${bank}\n카드 결제: https://user:pw@pay.example.com/a`,`${bank}\n카드 결제: https://123/pay`,`${bank}\n카드 결제: https://결제.example.com/a`,`${bank}\n카드 결제: https://pay.example.com./a`])
    assert.equal(roomPayCard(project(guide).studio.request),!!payGuideParts(guide).card,guide);
  assert.equal(roomPayCard({...project(both).studio.request,payment:{status:'confirmed',guide:both}}),false,'확인한 뒤에는 단추가 없다');
  // 직원 창: 안내 칸에는 계좌만, 카드 결제 주소는 제 칸에. 영어 칸도 마찬가지다.
  const again=dialogContent('desk-pay-request',{guided:true,amount:290000,guide:both});
  assert.ok(again.includes(`>${bank}</textarea>`)&&again.includes('name="cardUrl" type="text" value="https://pay.example.com/l/abc?x=1&amp;y=2"'));
  assert.match(dialogContent('desk-pay-request',{guided:true,amount:290000}),/name="cardUrl" type="text" value=""/);
  const english=dialogContent('desk-pay-request',{guided:true,amount:290000,guide:both,tr:{locale:'en',entries:{'payment:guide':{text:payGuideJoin('Account: Test Bank',url,'Card payment'),fresh:true}}}});
  assert.match(english,/name="guideTr"[^>]*>Account: Test Bank<\/textarea>/);
  // 보내는 쪽: 창의 실제 코드를 돌려 본다. 틀린 주소와 안내 글에 섞인 카드 주소는 보내지 않고, 칸의 주소만 두 언어 안내에 함께 싣는다.
  const {payCardInText}=await import('./public/pulse-app/room-view.mjs');
  const app=read('app.mjs'),from=app.indexOf("  if(type==='desk-pay-request'){"),handler=app.slice(from,app.indexOf('\n',from));
  assert.equal(payCardUrl('https://pay.example.com/a\t290000'),'');assert.equal(payCardUrl('https://pay.example.com/a\nhttps://pay.example.com/b'),'');assert.equal(payCardUrl(` ${url}\n`),url,'앞뒤 빈칸은 떼고 받는다');assert.equal(payCardUrl('https://pay.example.com./a'),'https://pay.example.com./a');
  // 영어 안내를 비우면 카드 줄이 붙기 전에 막는 것까지 보려고 앱의 needEnglish를 그대로 쓴다.
  const line=app.slice(app.indexOf('function needEnglish('));const needEnglish=new Function('trText','PulseError',`${line.slice(0,line.indexOf('\n'))}\nreturn needEnglish;`)(value=>String(value||'').trim(),Error);
  const send=async(values,{tr='',open=null}={})=>{
    const out={sent:[],said:'',focus:''},form={querySelector:pick=>{const name=/name=(\w+)/.exec(pick)[1];return name in values?{focus(){out.focus=name;}}:null;}};
    await new Function('type','values','form','s','payCardUrl','payCardInText','payGuideJoin','staffLocale','needEnglish','studioAction','mutate','showMutationError','loadProject','closeDialog',`return (async()=>{${handler}\n})()`)(
      'desk-pay-request',{amount:'290,000',...values},form,{project:{id:'p1',studio:{request:{payment:open}}}},payCardUrl,payCardInText,payGuideJoin,()=>tr,needEnglish,async(action,input)=>{out.sent.push({action,...input});},async run=>{try{await run();}catch(error){out.said=error.message;}},text=>{out.said=text;},async()=>{},()=>{});
    return out;
  };
  const old='https://pay.example.com/old',en='Account: Test Bank';
  assert.deepEqual((await send({guide:bank,cardUrl:url})).sent,[{action:'payment_request',amount:290000,guide:both}]);
  assert.deepEqual((await send({guide:bank,cardUrl:''},{open:{status:'requested',guide:both}})).sent,[{action:'payment_request',amount:290000,guide:bank}],'칸을 비우면 앞에 보낸 주소도 사라진다');
  assert.deepEqual((await send({guide:bank,guideTr:en,cardUrl:url},{tr:'en'})).sent,[{action:'payment_request',amount:290000,guide:both,translation:{guide:`${en}\nCard payment: ${url}`}}]);
  assert.deepEqual((await send({guide:bank,guideTr:en,cardUrl:''},{tr:'en'})).sent,[{action:'payment_request',amount:290000,guide:bank,translation:{guide:en}}]);
  for(const [values,focus] of [[{guide:bank,cardUrl:'http://pay.example.com/a'},'cardUrl'],[{guide:bank,cardUrl:'https://localhost/a'},'cardUrl'],
    [{guide:`${bank}\n카드 결제: ${old}`,cardUrl:''},'guide'],[{guide:`${bank}\n카드 결제: https://localhost/a`,cardUrl:url},'guide'],[{guide:`카드 결제: ${old}`,cardUrl:''},'guide'],
    [{guide:bank,guideTr:`${en}\nCard payment: ${old}`,cardUrl:url},'guideTr'],[{guide:'받는 계좌: ',cardUrl:url},'guide'],[{guide:'',cardUrl:url},'guide']]){
    const out=await send(values,{tr:'guideTr' in values?'en':''});assert.deepEqual(out.sent,[],JSON.stringify(values));assert.ok(out.said);assert.equal(out.focus,focus,JSON.stringify(values));
  }
  const noEnglish=await send({guide:bank,guideTr:' ',cardUrl:url},{tr:'en'});assert.deepEqual(noEnglish.sent,[]);assert.match(noEnglish.said,/「결제 안내」의 영어도 함께 적어 주세요/);
  for(const pasted of ['카드 결제:\u00a0'+old,'\u00a0카드 결제 : '+old,'카드 결제：'+old,'카드결제 주소 '+old,'CARD PAYMENT: http://pay.example.com/a','카드 결제: https:/pay.example.com/old'])assert.equal(payCardInText(`${bank}\n${pasted}`),true,pasted);
  assert.equal(payCardInText('카드 결제: 아직 준비하고 있어요'),false,'주소가 아닌 말은 막지 않는다');assert.equal(payCardInText(bank),false);
  assert.ok(app.includes('{amount,guide:payGuideJoin(guide,card),')&&app.includes("payGuideJoin(english,card,'Card payment')")&&app.includes('if(cardText&&!card){showMutationError('));
});

test('서버 검수 GA4: 받으실 날은 확인한 날이 아니라 입금한 날부터 패키지 일수, 입금한 날은 결제 안내를 남긴 날부터 오늘 사이',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const confirm=(input,at='2026-12-03T03:00:00.000Z')=>{
    const studio={request:{status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:290000},paymentLog:[]}};
    applyRequestAction({studio,row:{messages:[]},input:{action:'payment_confirm',...input},staff:true,stamp:{at,authorName:'김하늘'}});return studio.request.payment;
  };
  const late=confirm({paidOn:'2026-11-30'});
  assert.deepEqual([late.paidOn,late.dueDate],['2026-11-30','2026-12-10'],'사흘 늦게 확인해도 손님의 날은 밀리지 않는다');
  assert.deepEqual([confirm({}).paidOn,confirm({}).dueDate],['2026-12-03','2026-12-13'],'입금한 날을 비우면 오늘(KST)');
  assert.equal(confirm({},'2026-12-03T16:30:00.000Z').paidOn,'2026-12-04','KST 자정이 지나면 다음 날');
  for(const paidOn of ['2026-11-29','2026-12-04','2026-02-30','어제',20261130])assert.throws(()=>confirm({paidOn}),error=>error.status===400,String(paidOn));
  assert.equal(confirm({paidOn:'2026-11-30',dueDate:'2026-12-20'}).dueDate,'2026-12-20','담당자가 적은 날은 그대로');
  // 고쳐 다시 보낸 안내(12-03 결제 카드 GB3): 결제 요청한 날이 처음 그대로라 그 사이에 입금한 날도 받는다.
  const resent={request:{status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentLog:[]}};
  const send=(guide,at)=>applyRequestAction({studio:resent,row:{messages:[]},input:{action:'payment_request',amount:290000,guide},staff:true,stamp:{at,authorName:'김하늘'}});
  send('받는 계좌: 합성은행(시험용)','2026-11-30T01:00:00.000Z');send('받는 계좌: 합성은행 새 계좌(시험용)','2026-12-02T01:00:00.000Z');
  applyRequestAction({studio:resent,row:{messages:[]},input:{action:'payment_confirm',paidOn:'2026-12-01'},staff:true,stamp:{at:'2026-12-03T03:00:00.000Z',authorName:'김하늘'}});
  assert.deepEqual([resent.request.payment.paidOn,resent.request.payment.dueDate],['2026-12-01','2026-12-11']);
});

// 12-04 하늘 한 벌: 12-03의 발판 줄 옮기기(휴대폰에서 「광고 의뢰하기」 줄을 문 판 머리 앞으로)는 문 판과 함께 걷었다.
// 이제 「광고 의뢰하기」는 처음부터 판 첫 칸에 있고, 휴대폰은 보이는 차례가 문서 차례와 같다.
// 12-15 흰 룩북은 제목 → 예시 → 판으로 쌓았고, 12-16부터는 제목 → 주소 칸 판 → 초안 예시로 쌓아 주소 칸이 첫 화면에 선다. 하늘 겉은 제목 → 유리 판 → 예시 그대로다.
test('휴대폰 첫 화면: 의뢰서를 여는 칸이 판 첫 칸에 서고, 보이는 차례가 문서 차례와 같다(흰 룩북 제목 → 판 → 초안 예시, 하늘 겉 제목 → 유리 판 → 예시)',async()=>{
  const css=read('film.css');
  assert.ok(css.includes('\n  .sx-p{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:76px 12px calc(var(--sx-m) + 56px)}'),'휴대폰은 한 줄로 쌓는다');
  assert.doesNotMatch(css,/\.sx-door-foot|\.sx-door[^{]*\{[^}]*\border:/,'1쪽 순서를 CSS로 바꾸지 않는다');
  assert.doesNotMatch(code(read('film-home.mjs')),/placeFoot|narrowDoor/,'자리를 옮기는 스크립트도 없다');
  const {entryView}=await import('./public/pulse-app/film-home.mjs');
  const marks=html=>mark=>{const i=html.indexOf(mark);assert.ok(i>=0,mark);return i;},at=marks(entryView({})),sky=marks(entryView({look:'sky'}));
  assert.ok(at('class="sx-door-hero"')<at('class="sx-door" data-door')&&at('class="sx-door" data-door')<at('class="sx-door-draft"'),'흰 룩북: 제목 → 주소 칸 판 → 초안 예시');
  assert.ok(at('data-entry-start')<at('data-door-url')&&at('data-door-url')<at('data-entry="start"')&&at('data-entry="start"')<at('class="sx-door-checks"'),'판 안은 주소 칸 → 「초안 만들기」 → 약속 세 줄');
  assert.ok(sky('class="sx-door-hero"')<sky('class="sx-door" data-door')&&sky('class="sx-door" data-door')<sky('class="sx-door-film"'),'하늘 겉: 제목 → 유리 판 → 예시');
  assert.ok(sky('data-door-tabs')<sky('data-entry-start')&&sky('data-entry-start')<sky('class="sx-door-checks"'),'하늘 겉 판 안은 두 칸 → 「광고 의뢰하기」 → 약속 세 줄');
});

test('예시 접수 번호도 날짜처럼 오늘 기준이다: 예시 방은 첫째 날, 예시 접수증은 오늘의 월일(Fable F3)',()=>{
  const demo=code(read('demo-film.mjs'));
  assert.doesNotMatch(demo,/P-1104/,'11월 4일 꼴 번호가 없다');
  assert.match(demo,/const demoNumber=offset=>`P-\$\{isoDay\(offset\)\.slice\(5\)\.replace\('-',''\)\}-7F3A`;/);
  assert.match(demo,/const ROOM=\{[^\n]*number:demoNumber\(DAY1\),/);
  assert.match(demo,/submit:async\(\)=>\(\{number:demoNumber\(0\),at:new Date\(\)\.toISOString\(\)/);
});

test('예시 프로젝트의 날짜는 늘 오늘 기준이다: 넷째 날이 어제, 받으실 날은 결제한 둘째 날부터 21일(12-05부터 도담 60초 패키지)',async()=>{
  const demo=read('demo-film.mjs');
  assert.doesNotMatch(code(demo),/2026-11-\d\d/,'11월에 멈춘 날짜가 없다');
  const labelAt=now=>{const want=new Date(now+9*3600000);want.setUTCHours(0,0,0,0);want.setUTCDate(want.getUTCDate()-3+21);return `${want.getUTCMonth()+1}월 ${want.getUTCDate()}일 (${'일월화수목금토'[want.getUTCDay()]})`;};
  // 모듈은 가져오는 순간의 오늘로 날짜를 짓는다 — 가져오기 앞뒤의 날을 모두 받아 KST 자정에 걸려도 흔들리지 않게(서버 검수 GA7).
  const before=labelAt(Date.now()),{DEMO_BRIEF}=await import('./public/pulse-app/demo-film.mjs'),after=labelAt(Date.now());
  const got=DEMO_BRIEF.find(([key])=>key==='받고 싶은 날');
  assert.equal(got?.[0],'받고 싶은 날');assert.ok([before,after].includes(got[1]),`${got?.[1]} ∉ ${before} · ${after}`);
});

test('결제 안내 창은 「받는 계좌:」 줄이 비면 다른 줄이 있어도 막고, 처음 적는 안내를 「고친 안내」라 부르지 않는다(화면 r2 검수)',()=>{
  const app=code(read('app.mjs'));
  // 앱의 검사 식을 그대로 꺼내 돌린다(앱은 앞뒤 빈칸을 다듬은 글을 넣는다).
  const cond=between(app,'if(/^[ \\t]*받는',"){showMutationError('「받는 계좌:」 뒤에 은행과 계좌 번호를 적어 주세요.');").slice(3);
  const blocked=new Function('guide',`return (${cond});`);
  assert.equal(blocked(''),true);
  assert.equal(blocked('받는 계좌:'),true);
  assert.equal(blocked('받는 계좌:\n입금하실 때 메모에 접수 번호를 적어 주세요.'),true,'계좌 줄을 비우고 덧글만 적은 안내');
  assert.equal(blocked('받는 계좌:\n합성은행(시험용) 0000-00-0000000'),true,'계좌는 「받는 계좌:」 뒤 같은 줄에 적게 한다');
  assert.equal(blocked('받는 계좌: 합성은행(시험용) 0000-00-0000000\n예금주: 합성상사'),false);
  assert.equal(blocked('합성은행(시험용) 0000-00-0000000, 예금주 합성상사'),false);
  // 마침 글의 「고친 안내」는 창이 「결제 안내 고치기」로 열리는 조건(열린 요청에 안내 글이 있을 때)과 같다.
  assert.ok(app.includes("pay=s.project?.studio?.request?.payment,again=pay?.status==='requested'&&typeof pay.guide==='string'&&!!pay.guide.trim()"));
  assert.ok(app.includes("model.payment?.status==='requested'&&typeof model.payment.guide==='string'&&model.payment.guide.trim()?{guide:model.payment.guide}:{}"));
  assert.ok(code(read('views.mjs')).includes("if(type==='desk-pay-request'){const again=typeof item.guide==='string';"));
});

test('셋째 서버 검수 GB1 · GB2 · GB3 · GB4: 거두고 다시 보낸 요청도 앞 요청 뒤의 입금한 날을 받고, 확인한 결제에 안내가 남고, 안내를 보낸 결제는 받은 곳을 비우면 직접, 안내 고침도 결제 이력 상한에 걸린다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const fresh=()=>({status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentLog:[]});
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  // GB2: 11-30 안내 → 12-01 입금 → 12-02 거두고 다시 보냄 → 12-03 확인. 실제 입금일(12-01)을 받고 받으실 날은 그날부터 10일.
  const again={request:fresh()};
  act(again,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행(시험용)'},'2026-11-30T01:00:00.000Z');
  act(again,{action:'payment_cancel',note:'금액을 다시 정함'},'2026-12-02T01:00:00.000Z');
  act(again,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행 새 계좌(시험용)'},'2026-12-02T02:00:00.000Z');
  assert.throws(()=>act(structuredClone(again),{action:'payment_confirm',paidOn:'2026-11-29'},'2026-12-03T03:00:00.000Z'),error=>error.status===400,'첫 안내 앞의 날은 여전히 받지 않는다');
  act(again,{action:'payment_confirm',paidOn:'2026-12-01'},'2026-12-03T03:00:00.000Z');
  assert.deepEqual([again.request.payment.paidOn,again.request.payment.dueDate],['2026-12-01','2026-12-11']);
  // GB1 · GB3: 확인한 결제에 보낸 안내가 남고(직원만 본다), 받은 곳을 비우면 직접(계좌이체)으로 적는다. 이 차례는 안내를 둘 보냈으니 한 안내를 단정하지 않고
  // 보낸 안내를 모두 순서대로 적는다(결제 확인 설계 검토 ③-1).
  assert.equal(again.request.payment.guide,undefined);
  assert.deepEqual(again.request.payment.guides,[{at:'2026-11-30T01:00:00.000Z',amount:290000,guide:'받는 계좌: 합성은행(시험용)'},{at:'2026-12-02T02:00:00.000Z',amount:290000,guide:'받는 계좌: 합성은행 새 계좌(시험용)'}]);
  assert.equal(again.request.payment.channel,'direct');assert.equal(again.request.paymentLog.at(-1).channel,'direct');
  // 환불(확인한 결제의 취소) 뒤 새로 요청하면 하한은 새 요청의 날이다.
  act(again,{action:'payment_cancel',note:'전액 환불'},'2026-12-04T01:00:00.000Z');
  act(again,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행(시험용)'},'2026-12-05T01:00:00.000Z');
  assert.throws(()=>act(structuredClone(again),{action:'payment_confirm',paidOn:'2026-12-01'},'2026-12-06T03:00:00.000Z'),error=>error.status===400);
  // 안내 칸 이전에 열린 결제(안내 없음)는 받은 곳을 비우면 앞처럼 크몽.
  const legacy={request:{...fresh(),payment:{status:'requested',requestedAt:'2026-12-02T01:00:00.000Z',requestedBy:'김하늘',amount:290000}}};
  act(legacy,{action:'payment_confirm'},'2026-12-03T03:00:00.000Z');
  assert.equal(legacy.request.payment.channel,'kmong');assert.equal(legacy.request.payment.guide,undefined);
  // GB4: 결제 이력이 가득 찬 열린 요청은 안내를 고쳐 보낼 수 없고(새 요청과 같은 상한), 닫는 줄(확인)은 그래도 적는다.
  const full={request:{...fresh(),payment:{status:'requested',requestedAt:'2026-12-02T01:00:00.000Z',requestedBy:'김하늘',amount:290000,guide:'받는 계좌: 합성은행(시험용)',guideAt:'2026-12-02T01:00:00.000Z'},paymentLog:Array.from({length:100},(_,i)=>({kind:i%2?'cancelled':'requested',at:'2026-12-01T00:00:00.000Z',by:'김하늘',amount:290000}))}};
  assert.throws(()=>act(full,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행 새 계좌(시험용)'},'2026-12-03T01:00:00.000Z'),error=>error.status===409&&/가득/.test(error.message));
  assert.equal(full.request.payment.guide,'받는 계좌: 합성은행(시험용)');
  act(full,{action:'payment_confirm'},'2026-12-03T03:00:00.000Z');
  assert.equal(full.request.payment.status,'confirmed');assert.equal(full.request.paymentLog.length,101);
});
test('넷째 서버 검수 GA2 · GA3 · GA6: 요청 사이에 금액이 바뀐 결제는 받은 금액을 적어야 확인하고, 안내와 받은 곳 기본값은 열린 요청에서만 읽고, 확인 줄에 보낸 안내가 남는다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const fresh=()=>({status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentLog:[]});
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  const moved400=error=>error.status===400&&/금액이 바뀌었어요/.test(error.message);
  // GA2: 11-30 29만 원 안내 → 12-01 입금 → 12-02 거두고 39만 원으로 다시 보냄. 금액을 비운 확인은 받지 않고, 받은 금액을 적으면 그 금액으로 적는다.
  const moved={request:fresh()};
  act(moved,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행(시험용)'},'2026-11-30T01:00:00.000Z');
  act(moved,{action:'payment_cancel',note:'금액을 다시 정함'},'2026-12-02T01:00:00.000Z');
  act(moved,{action:'payment_request',amount:390000,guide:'받는 계좌: 합성은행(시험용)'},'2026-12-02T02:00:00.000Z');
  assert.throws(()=>act(structuredClone(moved),{action:'payment_confirm',paidOn:'2026-12-01'},'2026-12-03T03:00:00.000Z'),moved400);
  act(moved,{action:'payment_confirm',paidOn:'2026-12-01',amount:290000},'2026-12-03T03:00:00.000Z');
  assert.deepEqual([moved.request.payment.amount,moved.request.paymentLog.at(-1).amount],[290000,290000]);
  // 열린 요청을 고쳐 금액만 바꾼 경우도 같다. 한 금액으로만 요청한 결제는 금액을 비워도 요청한 금액으로 확인한다(위 GB 시험).
  const revised={request:fresh()};
  act(revised,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행(시험용)'},'2026-11-30T01:00:00.000Z');
  act(revised,{action:'payment_request',amount:390000,guide:'받는 계좌: 합성은행(시험용)'},'2026-12-01T01:00:00.000Z');
  assert.throws(()=>act(structuredClone(revised),{action:'payment_confirm'},'2026-12-03T03:00:00.000Z'),moved400);
  act(revised,{action:'payment_confirm',amount:390000},'2026-12-03T03:00:00.000Z');assert.equal(revised.request.payment.amount,390000);
  // GA6: 계좌 A 안내로 받은 결제를 확인하고 환불한 뒤 계좌 B로 다시 요청해도, 앞 확인 줄에 계좌 A 안내와 안내 때가 남는다.
  const twice={request:fresh()};
  act(twice,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행 A(시험용)'},'2026-12-01T01:00:00.000Z');
  act(twice,{action:'payment_confirm'},'2026-12-02T01:00:00.000Z');
  act(twice,{action:'payment_cancel',note:'전액 환불'},'2026-12-03T01:00:00.000Z');
  act(twice,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행 B(시험용)'},'2026-12-04T01:00:00.000Z');
  const first=twice.request.paymentLog.find(entry=>entry.kind==='confirmed');
  assert.deepEqual([first.guide,first.guideAt,first.amount],['받는 계좌: 합성은행 A(시험용)','2026-12-01T01:00:00.000Z',290000]);
  assert.equal(twice.request.payment.guide,'받는 계좌: 합성은행 B(시험용)');
  // GA3: 환불한 뒤 새 요청 없이 바로 하는 확인(옛 화면 호환)은 환불한 결제의 안내를 가져가지 않고, 받은 곳은 앞처럼 크몽이다.
  const refunded={request:fresh()};
  act(refunded,{action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행 A(시험용)'},'2026-12-01T01:00:00.000Z');
  act(refunded,{action:'payment_confirm'},'2026-12-02T01:00:00.000Z');
  act(refunded,{action:'payment_cancel',note:'전액 환불'},'2026-12-03T01:00:00.000Z');
  act(refunded,{action:'payment_confirm',amount:290000},'2026-12-04T01:00:00.000Z');
  const last=refunded.request.paymentLog.at(-1);
  assert.deepEqual([refunded.request.payment.channel,refunded.request.payment.guide,refunded.request.payment.guideAt,last.channel,last.guide],['kmong',undefined,undefined,'kmong',undefined]);
});
test('결제 확인 설계 검토 ③-4: 요청 사이에 금액이 바뀐 결제는 직원 보기에 안내한 금액들이 내려가고, 직원 확인 창은 받은 금액 칸을 채우지 않고 그 금액들을 보인다',async()=>{
  const {applyRequestAction,requestView}=await import('./pulse-requests.mjs');
  const {dialogContent}=await import('./public/pulse-app/views.mjs');
  const studio={request:{status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentLog:[]}};
  const act=(input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  act({action:'payment_request',amount:290000,guide:'받는 계좌: 합성은행(시험용)'},'2026-11-30T01:00:00.000Z');
  assert.equal(requestView(studio,{staff:true}).paymentAmounts,undefined,'한 금액이면 싣지 않는다');
  act({action:'payment_request',amount:390000,guide:'받는 계좌: 합성은행(시험용)'},'2026-12-01T01:00:00.000Z');
  assert.deepEqual(requestView(studio,{staff:true}).paymentAmounts,[290000,390000]);
  assert.equal(requestView(studio).paymentAmounts,undefined,'손님 보기에는 없다');
  // 창: 금액이 둘 이상이면 금액 칸을 비워 반드시 적게 하고 안내한 금액들을 보인다. 한 금액이면 앞처럼 요청한 금액으로 채운다.
  const html=dialogContent('desk-pay-confirm',{ledger:true,requested:390000,amounts:[290000,390000],guided:true,paidOn:'2026-12-03',payDays:10,dueDate:''});
  assert.match(html,/<label class="field">받은 금액\(원\) · 이번에 290,000원, 390,000원으로 안내했어요\. 실제로 받은 금액을 적어 주세요<input name="amount" type="number" value=""[^>]* required[^>]*>/);
  assert.doesNotMatch(html,/value="390000"/);
  assert.match(dialogContent('desk-pay-confirm',{ledger:true,requested:290000,amounts:[290000]}),/name="amount" type="number" value="290000"/);
  // 앱은 직원 보기의 금액들이 둘 이상이고 모두 원 단위 정수일 때만 창에 넘긴다.
  assert.ok(code(read('app.mjs')).includes("...(Array.isArray(s.project.studio.request.paymentAmounts)&&s.project.studio.request.paymentAmounts.length>1&&s.project.studio.request.paymentAmounts.every(Number.isSafeInteger)?{amounts:s.project.studio.request.paymentAmounts}:{})"));
  // 확인하면 차례가 끝나 금액들이 더는 내려가지 않는다.
  act({action:'payment_confirm',amount:290000,paidOn:'2026-11-30'},'2026-12-03T03:00:00.000Z');
  assert.equal(requestView(studio,{staff:true}).paymentAmounts,undefined);
});
test('결제 확인 설계 검토 ③-1 · ③-5: 요청 줄마다 보낸 안내가 남고, 한 차례에 안내가 둘 이상이면 모두 적고, 거둔 뒤 바로 하는 확인도 차례의 안내를 알고, 지난 받으실 날은 적지 않는다',async()=>{
  const {applyRequestAction,requestView}=await import('./pulse-requests.mjs');
  const fresh=()=>({status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[],paymentLog:[]});
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  const A='받는 계좌: 합성은행 A(시험용)',B='받는 계좌: 합성은행 B(시험용)';
  // 같은 금액으로 안내만 고쳐 보냄(A → B): 요청 줄마다 그때 보낸 안내가 남고, 확인은 어느 안내대로 입금했는지 정하지 않고 둘 다 적는다.
  const revised={request:fresh()};
  act(revised,{action:'payment_request',amount:290000,guide:A},'2026-11-30T01:00:00.000Z');
  act(revised,{action:'payment_request',amount:290000,guide:B},'2026-12-01T01:00:00.000Z');
  assert.deepEqual(revised.request.paymentLog.filter(entry=>entry.kind==='requested').map(entry=>entry.guide),[A,B]);
  act(revised,{action:'payment_confirm',paidOn:'2026-11-30'},'2026-12-03T03:00:00.000Z');
  const both=[{at:'2026-11-30T01:00:00.000Z',amount:290000,guide:A},{at:'2026-12-01T01:00:00.000Z',amount:290000,guide:B}];
  assert.deepEqual([revised.request.payment.guide,revised.request.payment.guides,revised.request.payment.channel],[undefined,both,'direct']);
  assert.deepEqual(revised.request.paymentLog.at(-1).guides,both);
  // 손님 보기에는 확인한 결제의 안내가 하나도 내려가지 않는다.
  const shown=JSON.stringify(requestView(revised));
  assert.ok(!shown.includes('합성은행'),shown);
  // 같은 안내를 거두고 다시 보낸 차례는 안내 하나와 처음 보낸 때를 적는다.
  const same={request:fresh()};
  act(same,{action:'payment_request',amount:290000,guide:A},'2026-11-30T01:00:00.000Z');
  act(same,{action:'payment_cancel',note:'손님이 다시 보내 달라고 함'},'2026-12-01T01:00:00.000Z');
  act(same,{action:'payment_request',amount:290000,guide:A},'2026-12-01T02:00:00.000Z');
  act(same,{action:'payment_confirm'},'2026-12-03T03:00:00.000Z');
  assert.deepEqual([same.request.payment.guide,same.request.payment.guideAt,same.request.payment.guides],[A,'2026-11-30T01:00:00.000Z',undefined]);
  // 거둔 뒤 새 요청 없이 바로 하는 확인(거두기 전에 손님이 이미 보낸 경우): 차례에 보낸 안내와 금액, 첫 안내 날의 하한을 그대로 쓴다.
  const pulled={request:fresh()};
  act(pulled,{action:'payment_request',amount:290000,guide:A},'2026-11-30T01:00:00.000Z');
  act(pulled,{action:'payment_cancel',note:'손님이 이미 보냈다고 함'},'2026-12-01T01:00:00.000Z');
  assert.throws(()=>act(structuredClone(pulled),{action:'payment_confirm',paidOn:'2026-11-29'},'2026-12-03T03:00:00.000Z'),error=>error.status===400);
  act(pulled,{action:'payment_confirm',paidOn:'2026-11-30'},'2026-12-03T03:00:00.000Z');
  const got=pulled.request.payment;
  assert.deepEqual([got.status,got.guide,got.guideAt,got.channel,got.amount,got.paidOn],['confirmed',A,'2026-11-30T01:00:00.000Z','direct',290000,'2026-11-30']);
  // ③-5: 확인이 늦어 입금한 날부터 센 받으실 날이 이미 지났으면 비운 받으실 날을 받지 않고, 담당자가 고른 날은 받는다.
  const late={request:fresh()};
  act(late,{action:'payment_request',amount:290000,guide:A},'2026-11-01T01:00:00.000Z');
  assert.throws(()=>act(structuredClone(late),{action:'payment_confirm',paidOn:'2026-11-02'},'2026-12-03T03:00:00.000Z'),error=>error.status===400&&/이미 지났어요/.test(error.message));
  act(late,{action:'payment_confirm',paidOn:'2026-11-02',dueDate:'2026-12-20'},'2026-12-03T03:00:00.000Z');
  assert.equal(late.request.payment.dueDate,'2026-12-20');
});
test('다섯째 서버 검수 GA2 · GA3: 때를 읽을 수 없는 요청 줄과 이력에 없는 열린 요청도 차례에 들어 앞 요청 금액을 기본값으로 삼지 않고, 확인한 적 없이 거둔 옛 결제 칸의 안내는 거둔 뒤의 확인이 가져간다',async()=>{
  const {applyRequestAction,requestView}=await import('./pulse-requests.mjs');
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  const A='받는 계좌: 합성은행 A(시험용)',moved400=error=>error.status===400&&/금액이 바뀌었어요/.test(error.message);
  const base={status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[]};
  // GA2: 29만 원 요청 뒤 39만 원으로 고쳐 보낸 줄의 때만 깨진 저장본. 금액을 비운 확인은 받지 않고(29만 원으로 적지 않는다), 직원 보기에 두 금액이 내려간다.
  const shaky={request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:A,guideAt:'2026-12-01T01:00:00.000Z',revised:1},
    paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:290000,guide:A},{kind:'requested',at:'12월 1일',by:'김하늘',amount:390000,guide:A,revised:true}]}};
  assert.deepEqual(requestView(shaky,{staff:true}).paymentAmounts,[290000,390000]);
  assert.throws(()=>act(structuredClone(shaky),{action:'payment_confirm',paidOn:'2026-12-01'},'2026-12-03T03:00:00.000Z'),moved400);
  act(shaky,{action:'payment_confirm',paidOn:'2026-12-01',amount:390000},'2026-12-03T03:00:00.000Z');
  assert.deepEqual([shaky.request.payment.amount,shaky.request.paymentLog.at(-1).amount],[390000,390000]);
  // 고쳐 보낸 요청 줄이 이력에 없는 저장본도 열린 요청의 금액이 차례에 든다.
  const missing={request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:A,guideAt:'2026-12-01T01:00:00.000Z'},
    paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:290000,guide:A}]}};
  assert.throws(()=>act(structuredClone(missing),{action:'payment_confirm',paidOn:'2026-12-01'},'2026-12-03T03:00:00.000Z'),moved400);
  // GA3: 안내를 적지 않던 앞 판의 요청 줄과, 거둔 결제 칸에 남은 안내. 거둔 뒤의 확인은 그 안내와 때를 적고, 받은 곳을 비우면 직접이다.
  const pulled={request:{...base,payment:{status:'cancelled',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:290000,guide:A,guideAt:'2026-11-30T01:00:00.000Z',cancelledAt:'2026-12-01T01:00:00.000Z',cancelledBy:'김하늘',note:'손님이 이미 보냈다고 함'},
    paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:290000},{kind:'cancelled',at:'2026-12-01T01:00:00.000Z',by:'김하늘',was:'requested',amount:290000,note:'손님이 이미 보냈다고 함'}]}};
  act(pulled,{action:'payment_confirm',paidOn:'2026-11-30'},'2026-12-03T03:00:00.000Z');
  const got=pulled.request.payment,line=pulled.request.paymentLog.at(-1);
  assert.deepEqual([got.status,got.guide,got.guideAt,got.channel,got.amount],['confirmed',A,'2026-11-30T01:00:00.000Z','direct',290000]);
  assert.deepEqual([line.guide,line.guideAt,line.channel],[A,'2026-11-30T01:00:00.000Z','direct']);
  // 환불한 결제(확인한 뒤 거둔 결제)의 칸은 가져가지 않는다(넷째 GA3 그대로).
  const refunded={request:{...base,payment:{status:'cancelled',requestedAt:'2026-11-30T01:00:00.000Z',amount:290000,guide:A,guideAt:'2026-11-30T01:00:00.000Z',confirmedAt:'2026-12-01T01:00:00.000Z',cancelledAt:'2026-12-02T01:00:00.000Z',note:'전액 환불'},
    paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:290000},{kind:'confirmed',at:'2026-12-01T01:00:00.000Z',by:'김하늘',amount:290000},{kind:'cancelled',at:'2026-12-02T01:00:00.000Z',by:'김하늘',was:'confirmed',amount:290000,note:'전액 환불'}]}};
  act(refunded,{action:'payment_confirm',amount:290000},'2026-12-03T03:00:00.000Z');
  assert.deepEqual([refunded.request.payment.channel,refunded.request.payment.guide],['kmong',undefined]);
});
test('여섯째 서버 검수 GA1: 요청 줄의 때와 금액을 결제 칸으로 채우지 않는다 — 첫 줄의 때를 읽을 수 없어도 첫 안내대로 입금한 날을 받고, 금액을 모르는 요청이 낀 차례는 받은 금액을 비운 확인을 받지 않는다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  const A='받는 계좌: 합성은행 A(시험용)',B='받는 계좌: 합성은행 B(시험용)',now='2026-12-03T03:00:00.000Z';
  const base={status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[]};
  const open={status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:A,guideAt:'2026-12-01T01:00:00.000Z'};
  // 첫 줄(29만 원)의 때만 깨지고 39만 원으로 고쳐 보낸 줄이 없는 저장본: 고친 안내의 때(12-01)가 하한이 되지 않아, 첫 안내대로 11-30에 받은 29만 원을 확인한다.
  const broken={request:{...base,payment:{...open},paymentLog:[{kind:'requested',at:'11월 30일',by:'김하늘',amount:290000,guide:A}]}};
  act(broken,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  assert.deepEqual([broken.request.payment.status,broken.request.payment.paidOn,broken.request.payment.amount],['confirmed','2026-11-30',290000]);
  // 때를 읽을 수 있으면 하한은 첫 요청 때 그대로다(11-30은 받고, 11-29는 받지 않는다).
  const fine=()=>({request:{...base,payment:{...open},paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:290000,guide:A}]}});
  assert.throws(()=>act(fine(),{action:'payment_confirm',paidOn:'2026-11-29',amount:290000},now),error=>error.status===400&&/입금한 날은/.test(error.message));
  const kept=fine();act(kept,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  assert.equal(kept.request.payment.paidOn,'2026-11-30');
  // 금액을 읽을 수 없는 앞 요청 줄은 지금 금액을 가져가지 않는다. 금액이 하나로 보이지 않아 비운 확인은 받지 않고, 적으면 보낸 안내 둘이 모두 남는다.
  const unknown=()=>({request:{...base,payment:{...open,guide:B},paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:'29만',guide:A}]}});
  assert.throws(()=>act(unknown(),{action:'payment_confirm',paidOn:'2026-12-01'},now),error=>error.status===400&&/금액이 적히지 않은 요청/.test(error.message));
  const named=unknown();act(named,{action:'payment_confirm',paidOn:'2026-12-01',amount:390000},now);
  assert.deepEqual(named.request.payment.guides,[{at:'2026-11-30T01:00:00.000Z',guide:A},{at:'2026-12-01T01:00:00.000Z',amount:390000,guide:B}]);
  // 금액 없이 요청하고 금액 없이 확인하던 옛 결제는 그대로 확인된다.
  const legacy={request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘'}}};
  act(legacy,{action:'payment_confirm',paidOn:'2026-12-01'},now);
  assert.deepEqual([legacy.request.payment.status,legacy.request.payment.amount],['confirmed',undefined]);
});
test('일곱째 서버 검수 앞 점검: 이력에서 빠진 요청 줄의 흔적(고쳐 보낸 줄만 남음, 거둔 줄만 남음)을 때와 금액을 모르는 요청으로 세어, 첫 안내 날의 입금을 거절하지 않고 거둔 결제의 안내를 잃지 않는다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  const A='받는 계좌: 합성은행 A(시험용)',B='받는 계좌: 합성은행 B(시험용)',now='2026-12-03T03:00:00.000Z';
  const base={status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[]};
  // 11-30에 보낸 첫 요청 줄이 빠지고 12-01에 고쳐 보낸 줄만 남은 저장본: 고친 줄의 때가 하한이 되지 않고, 금액을 모르는 첫 요청이 있어 비운 확인을 받지 않는다.
  const revisedOnly=()=>({request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:B,guideAt:'2026-12-01T01:00:00.000Z',revised:1},
    paymentLog:[{kind:'requested',at:'2026-12-01T01:00:00.000Z',by:'김하늘',amount:390000,guide:B,revised:true}]}});
  assert.throws(()=>act(revisedOnly(),{action:'payment_confirm',paidOn:'2026-12-01'},now),error=>error.status===400&&/금액이 적히지 않은 요청/.test(error.message));
  const early=revisedOnly();act(early,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  assert.deepEqual([early.request.payment.paidOn,early.request.payment.amount],['2026-11-30',290000]);
  // 읽을 수 없는 줄 뒤에 고친 줄이 오는 저장본도 같다.
  const junk=revisedOnly();junk.request.paymentLog.unshift(null);
  act(junk,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  assert.equal(junk.request.payment.paidOn,'2026-11-30');
  // 요청 줄이 빠지고 거둔 줄만 남은 거둔 결제: 거둔 뒤의 확인이 결제 칸의 안내와 금액을 가져가고 받은 곳은 직접이다.
  const pulled={request:{...base,payment:{status:'cancelled',requestedAt:'2026-11-20T15:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:A,guideAt:'2026-11-20T15:00:00.000Z',cancelledAt:'2026-11-20T18:00:00.000Z',cancelledBy:'김하늘',note:'거둠'},
    paymentLog:[{kind:'cancelled',at:'2026-11-20T18:00:00.000Z',by:'김하늘',was:'requested',amount:390000,note:'거둠'}]}};
  act(pulled,{action:'payment_confirm',dueDate:'2027-01-20'},'2026-11-20T20:00:00.000Z');
  assert.deepEqual([pulled.request.payment.guide,pulled.request.payment.channel,pulled.request.payment.amount],[A,'direct',390000]);
  // 거둔 줄만 남은 앞 요청(29만 원) 뒤의 새 요청(39만 원): 금액이 둘이라 비운 확인을 받지 않는다.
  const twice={request:{...base,payment:{status:'requested',requestedAt:'2026-12-01T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:B,guideAt:'2026-12-01T01:00:00.000Z'},
    paymentLog:[{kind:'cancelled',at:'2026-11-30T05:00:00.000Z',by:'김하늘',was:'requested',amount:290000,note:'거둠'},{kind:'requested',at:'2026-12-01T01:00:00.000Z',by:'김하늘',amount:390000,guide:B}]}};
  assert.throws(()=>act(structuredClone(twice),{action:'payment_confirm',paidOn:'2026-12-01'},now),error=>error.status===400&&/금액이 바뀌었어요/.test(error.message));
  act(twice,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  assert.equal(twice.request.payment.paidOn,'2026-11-30');
  // 환불 뒤(확인한 결제를 거둔 줄) 새 요청 없이 하는 확인은 그대로 크몽이다.
  const refunded={request:{...base,payment:{status:'cancelled',requestedAt:'2026-11-30T01:00:00.000Z',amount:290000,guide:A,confirmedAt:'2026-12-01T01:00:00.000Z',cancelledAt:'2026-12-02T01:00:00.000Z',note:'전액 환불'},
    paymentLog:[{kind:'confirmed',at:'2026-12-01T01:00:00.000Z',by:'김하늘',amount:290000},{kind:'cancelled',at:'2026-12-02T01:00:00.000Z',by:'김하늘',was:'confirmed',amount:290000,note:'전액 환불'}]}};
  act(refunded,{action:'payment_confirm',amount:290000},now);
  assert.deepEqual([refunded.request.payment.channel,refunded.request.payment.guide],['kmong',undefined]);
  // 「was」가 없는 거둔 줄(손으로 고친 저장본)은 확인 전 요청을 거둔 줄로 보지 않는다. 환불한 금액을 빠진 요청의 금액으로 세어 비운 확인에 적지 않는다.
  const bare=()=>({request:{...base,payment:{status:'cancelled',requestedAt:'2026-11-20T01:00:00.000Z',amount:290000,confirmedAt:'2026-11-21T01:00:00.000Z',cancelledAt:'2026-11-22T01:00:00.000Z',note:'전액 환불'},
    paymentLog:[{kind:'requested',at:'2026-11-20T01:00:00.000Z',by:'김하늘',amount:290000},{kind:'confirmed',at:'2026-11-21T01:00:00.000Z',by:'김하늘',amount:290000},{kind:'cancelled',at:'2026-11-22T01:00:00.000Z',by:'김하늘',amount:290000,note:'전액 환불'}]}});
  const blank=bare();act(blank,{action:'payment_confirm',channel:'direct'},now);
  assert.deepEqual([blank.request.payment.status,blank.request.payment.amount],['confirmed',undefined]);
  // 그 뒤 새 요청(39만 원)의 하한과 금액은 새 요청의 것이다.
  const again=()=>{const studio=bare();studio.request.payment={status:'requested',requestedAt:'2026-12-01T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:B,guideAt:'2026-12-01T01:00:00.000Z'};
    studio.request.paymentLog.push({kind:'requested',at:'2026-12-01T01:00:00.000Z',by:'김하늘',amount:390000,guide:B});return studio;};
  assert.throws(()=>act(again(),{action:'payment_confirm',paidOn:'2026-11-30'},now),error=>error.status===400&&/입금한 날은/.test(error.message));
  const next=again();act(next,{action:'payment_confirm',paidOn:'2026-12-01'},now);
  assert.deepEqual([next.request.payment.amount,next.request.payment.guide,next.request.payment.channel],[390000,B,'direct']);
});
test('일곱째 서버 검수 GA1: 손으로 고친 저장본에서 요청 줄의 때를 읽을 수 없어도 같은 요청인 결제 칸의 안내 보낸 때를 확인한 결제와 확인 줄에 남기고, 입금한 날 하한은 줄의 때로만 센다',async()=>{
  const {applyRequestAction}=await import('./pulse-requests.mjs');
  const act=(studio,input,at)=>applyRequestAction({studio,row:{messages:[]},input,staff:true,stamp:{at,authorName:'김하늘'}});
  const A='받는 계좌: 합성은행 A(시험용)',B='받는 계좌: 합성은행 B(시험용)',now='2026-12-03T03:00:00.000Z';
  const base={status:'confirmed',number:'P-1203-AB12',answers:{package:'s15'},files:[],asks:[],notes:[],rounds:[]};
  // 지적의 저장본: 29만 원 요청 하나에서 이력의 at만 「11월 30일」로 바꿨다. 11-30 입금을 확인하면 결제 칸의 안내 보낸 때가 확인한 결제와 확인 줄에 남는다.
  const one={request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:290000,guide:A,guideAt:'2026-11-30T01:00:00.000Z'},
    paymentLog:[{kind:'requested',at:'11월 30일',by:'김하늘',amount:290000,guide:A}]}};
  act(one,{action:'payment_confirm',paidOn:'2026-11-30'},now);
  const got=one.request.payment,line=one.request.paymentLog.at(-1);
  assert.deepEqual([got.status,got.guide,got.guideAt,got.amount,got.channel,got.paidOn],['confirmed',A,'2026-11-30T01:00:00.000Z',290000,'direct','2026-11-30']);
  assert.deepEqual([line.kind,line.guide,line.guideAt],['confirmed',A,'2026-11-30T01:00:00.000Z']);
  // 고쳐 보낸 줄(39만 원, 안내 B)의 때만 깨진 저장본: 고친 안내의 때(12-01)는 그 안내의 때로만 남고, 하한은 첫 줄의 때(11-30)라 첫 안내대로 11-30에 받은 29만 원을 확인한다.
  const revised={request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:B,guideAt:'2026-12-01T01:00:00.000Z',revised:1},
    paymentLog:[{kind:'requested',at:'2026-11-30T01:00:00.000Z',by:'김하늘',amount:290000,guide:A},{kind:'requested',at:'12월 1일',by:'김하늘',amount:390000,guide:B,revised:true}]}};
  assert.throws(()=>act(structuredClone(revised),{action:'payment_confirm',paidOn:'2026-11-29',amount:290000},now),error=>error.status===400&&/입금한 날은/.test(error.message));
  act(revised,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  const both=[{at:'2026-11-30T01:00:00.000Z',amount:290000,guide:A},{at:'2026-12-01T01:00:00.000Z',amount:390000,guide:B}];
  assert.deepEqual([revised.request.payment.paidOn,revised.request.payment.guides,revised.request.paymentLog.at(-1).guides],['2026-11-30',both,both]);
  // 같은 요청이 아닌 결제 칸(금액이 다르다)의 안내 보낸 때는 깨진 줄의 때로 쓰지 않는다. 안내가 하나면 읽을 수 있는 첫 때(지금 결제 칸의 안내 때)를 적는다.
  const other={request:{...base,payment:{status:'requested',requestedAt:'2026-11-30T01:00:00.000Z',requestedBy:'김하늘',amount:390000,guide:A,guideAt:'2026-12-01T01:00:00.000Z'},
    paymentLog:[{kind:'requested',at:'11월 30일',by:'김하늘',amount:290000,guide:A}]}};
  act(other,{action:'payment_confirm',paidOn:'2026-11-30',amount:290000},now);
  assert.deepEqual([other.request.payment.paidOn,other.request.payment.guide,other.request.payment.guideAt],['2026-11-30',A,'2026-12-01T01:00:00.000Z']);
});
