// PULSE 직원 통합 작업실(2026-12-07): 3탭 머리 · 프로젝트 3탭 · 카톡 1클릭 · 방향 자동 채우기 · 휴면 안부 · CRM · 운영 설정 · 추가 서비스 · CSV 적용 테스트.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

globalThis.location??=new URL('http://localhost/pulse-app/?mode=staff');
const {renderKakaoMessage,autoDraftDirection,autoDraftAskItems,applySalesUploadToDraft,recommendedKakaoStage,KAKAO_STAGES,DEFAULT_KAKAO_TEMPLATES}=await import('./public/pulse-app/staff-helpers.mjs');
const {staffCrmView}=await import('./public/pulse-app/staff-crm-view.mjs');
const {staffAdminView}=await import('./public/pulse-app/staff-admin-view.mjs');
const {deskView,resultsDeskView,newSalesDraft}=await import('./public/pulse-app/desk-view.mjs');
const {picker,projectView,dialogContent}=await import('./public/pulse-app/views.mjs');
const {staffBoard,deskModel}=await import('./public/pulse-app/room-view.mjs');

const NOW=Date.parse('2026-12-07T03:00:00Z');
const ago=hours=>new Date(NOW-hours*3600000).toISOString();
const reqProject=(extra={})=>({
  id:'p-unify-1',
  title:'봄 로스팅 15초 광고',
  customerName:'합성 로스터리',
  stage:'planning',
  updatedAt:ago(96),
  createdAt:ago(120),
  pendingSalesUploads:1,
  versions:[],
  messages:[],
  studio:{
    assets:[],
    scenes:[],
    request:{
      number:'P-2026-077',
      status:'confirmed',
      submittedAt:ago(120),
      paymentFlow:true,
      paymentGuide:true,
      answers:{kind:'food',package:'s15',channels:['shorts'],product:'콜드브루 캔',oneThing:'3초 만에 꺼내는 진짜 원두 향',proof:'당일 로스팅 100%',bold:'twist',contactName:'김사장'},
      files:[],
      asks:[],
      rounds:[],
      notes:[{by:'네온',at:ago(110),summary:'제품 포커스 좋음',lines:['아침 3초, 로스터리 원두 한 캔']}],
    },
    addons:{
      requests:[
        {id:'11111111-1111-4111-8111-111111111111',addonId:'sales-tracking',name:'무료 판매 추적 세팅',status:'sent',note:'스마트스토어 링크 부탁해요',storeUrl:'https://smartstore.naver.com/synth',at:ago(2)},
      ],
    },
  },
  ...extra,
});

test('staff-helpers: 카톡 1클릭 치환 · 방향 2안 자동 채우기 · CSV 초안 표 채우기',()=>{
  const p=reqProject();
  const msg=renderKakaoMessage('payment',p,{inviteUrl:'https://workspace.synk.im/pulse-app/#invite=tok123'});
  assert.match(msg,/김사장님/);
  assert.match(msg,/P-2026-077/);
  assert.match(msg,/https:\/\/workspace\.synk\.im\/pulse-app\/#invite=tok123/);
  assert.equal(recommendedKakaoStage('review'),'preview');assert.equal(recommendedKakaoStage('review',{reviewPhase:'open'}),'preview');
  // 고객이 의견을 보냈거나 승인한 뒤에는 시안을 다시 봐 달라고 하지 않는다.
  for(const reviewPhase of ['revising','checking','approved'])assert.equal(recommendedKakaoStage('review',{reviewPhase}),'progress',reviewPhase);
  assert.equal(recommendedKakaoStage('pay',{payPhase:'open'}),'payment');
  // 계좌가 아직 비었거나(preparing) 안내를 보내기 전이면 결제도 1차안도 권하지 않는다. 고객은 이미 1차안을 확인했고, 할 일이 없다.
  for(const payPhase of ['preparing','waiting','seat',''])assert.equal(recommendedKakaoStage('pay',{payPhase}),'progress',payPhase);
  assert.equal(recommendedKakaoStage('pay',{payPhase:'legacy'}),'payment');assert.equal(recommendedKakaoStage('pay',{payPhase:'cancelled'}),'nudge');

  const dir=autoDraftDirection(p);
  assert.equal(dir.options.length,2);
  assert.ok(dir.lead.includes('콜드브루 캔'));
  assert.ok(dir.options[0].sentence.includes('아침 3초'));
  assert.ok(dir.options[0].flow.length>=3);

  const askText=autoDraftAskItems([{ok:false,label:'제품 정면 사진이 없어요',note:'배경이 깔끔한 사진이 필요해요.'},{ok:true,label:'올릴 곳 있음'}]);
  assert.match(askText,/제품 정면 사진 — 배경이 깔끔한 사진이 필요해요\./);

  const film={title:'봄 영상',source:'spring-ad',postedAt:'2026-11-01',places:[{name:'인스타 릴스',medium:'reels'},{name:'유튜브 쇼츠',medium:'shorts'}]};
  const draft=newSalesDraft(film,NOW);
  const applied=applySalesUploadToDraft(draft,{
    parsedDraft:{
      ok:true,
      total:{buyers:25,items:30,amount:900000},
      channels:[{name:'인스타 릴스',medium:'reels',buyers:15,items:18,amount:540000},{name:'유튜브 쇼츠',medium:'shorts',buyers:12,items:12,amount:360000}],
    },
  },film);
  assert.deepEqual(applied.total,['25','30','900000']);
  assert.deepEqual(applied.rows,[['15','18','540000'],['12','12','360000']]);
  // r3 GA8: 선택한 영상에 없는 매체의 양수 매출(yt 9000)이 버려지는 CSV는 적용 차단(null)
  const dropped=applySalesUploadToDraft(
    {names:['인스타'],rows:[['0','0','0']],total:['0','0','0']},
    {parsedDraft:{ok:true,matchedFilm:false,hasExplicitSource:false,explicitSources:[],total:{buyers:2,items:2,amount:10000},channels:[{name:'ig',medium:'ig',buyers:1,items:1,amount:1000},{name:'yt',medium:'yt',buyers:1,items:1,amount:9000}]}},
    {title:'F',source:'f',places:[{name:'인스타',medium:'ig'}]},
  );
  assert.equal(dropped,null,'배정되지 않은 매체 매출이 버려지는 CSV는 차단(GA8)');
  // r3 GA10: 영상 등록 전 올라온 CSV라도 명시된 소스가 현재 영상(f)과 정확히 일치하면 적용 허용, 타 영상(all)은 차단
  const sameSrcApplied=applySalesUploadToDraft(
    {names:['인스타'],rows:[['0','0','0']],total:['0','0','0']},
    {parsedDraft:{ok:true,matchedFilm:false,hasExplicitSource:true,explicitSources:['f'],total:{buyers:1,items:1,amount:4100},channels:[{name:'f / ig',medium:'ig',buyers:1,items:1,amount:4100}]}},
    {title:'F',source:'f',places:[{name:'인스타',medium:'ig'}]},
  );
  assert.equal(sameSrcApplied?.total?.[2],'4100','같은 명시적 소스(f)의 사전 업로드 CSV는 정상 적용(GA10)');
  const allSrcBlocked=applySalesUploadToDraft(
    {names:['인스타'],rows:[['0','0','0']],total:['0','0','0']},
    {parsedDraft:{ok:true,matchedFilm:false,hasExplicitSource:true,explicitSources:['all'],total:{buyers:1,items:1,amount:4100},channels:[{name:'all / ig',medium:'ig',buyers:1,items:1,amount:4100}]}},
    {title:'B',source:'b',places:[{name:'인스타',medium:'ig'}]},
  );
  assert.equal(allSrcBlocked,null,'nt_source=all 사전 업로드 CSV는 타 영상(B) 적용 차단(GA7/GA15/GA22)');
});

test('제작 보드 휴면 감지 · 안부 톡 복사 · 추가 서비스 및 통계 도착 배지',t=>{
  t.mock.timers.enable({apis:['Date'],now:NOW});
  const dormantProj=reqProject({
    id:'p-dormant',
    updatedAt:ago(100), // 4일 대기
    studio:{
      ...reqProject().studio,
      request:{
        ...reqProject().studio.request,
        rounds:[{round:1,kind:'script',oneLine:'한 문장',sentAt:ago(100),scenes:[]}],
      },
    },
  });
  const board=staffBoard([dormantProj],NOW);
  assert.equal(board.dormant.length,1);
  assert.equal(board.theirs[0].dormant,true);
  assert.equal(board.theirs[0].addons,1);
  assert.equal(board.theirs[0].uploads,1);

  const html=picker({mode:'staff',user:{id:'u1',name:'담당자'},workspace:{projects:[dormantProj],canWrite:true}});
  assert.match(html,/확인 대기 3일\+ 1건/);
  assert.match(html,/추가 서비스 1/);
  assert.match(html,/통계 도착 1/);
  assert.match(html,/data-action="board-nudge" data-id="p-dormant">안부 톡 복사/);
});

test('의뢰 흐름 직원 프로젝트 통합 3탭(진행·소통 / 컷·영상 / 마케팅·결과) 및 기본 계좌 자동 채움',()=>{
  const p=reqProject();
  const stateBase={mode:'staff',user:{id:'u1',name:'담당자'},project:p,canEdit:true,workspace:{projects:[p]},deskView,resultsView:resultsDeskView,opsSettings:{bankGuide:{formatted:'기업은행 111-222-333 (예금주: 싱크)'}}};

  const deskHtml=projectView({...stateBase,tab:'desk'});
  assert.match(deskHtml,/class="staff-proj-nav"/);
  assert.match(deskHtml,/진행 · 소통/);
  assert.match(deskHtml,/컷 · 영상/);
  assert.match(deskHtml,/마케팅 · 결과/);
  assert.match(deskHtml,/data-desk-kakao/);
  assert.match(deskHtml,/data-desk-access/);
  assert.match(deskHtml,/data-desk-addons-banner/);
  assert.match(deskHtml,/고급 · 프로젝트 설정과 제작 설계/);

  const studioHtml=projectView({...stateBase,tab:'studio'});
  assert.match(studioHtml,/class="staff-studio"/);
  assert.match(studioHtml,/id="studio-scenes"/);
  assert.match(studioHtml,/id="studio-review"/);
  assert.match(studioHtml,/id="studio-history"/);

  const resultsHtml=projectView({...stateBase,tab:'results',salesDesk:{projectId:p.id,status:'ready',links:null,sales:[],uploads:[{id:'u1',kind:'csv',fileName:'11월.csv',status:'pending',at:ago(1),parsedSummary:{buyers:14,items:16,amount:480000,matchedFilm:true},parsedDraft:{ok:true}}],editing:false}});
  assert.match(resultsHtml,/data-form="desk-addon-update"/);
  assert.match(resultsHtml,/무료 판매 추적 세팅/);
  assert.match(resultsHtml,/11월\.csv/);

  const payDialog=dialogContent('desk-pay-request',{guided:true,amount:290000,defaultGuide:'기업은행 111-222-333 (예금주: 싱크)'});
  assert.match(payDialog,/받는 계좌: 기업은행 111-222-333 \(예금주: 싱크\)/);
  const dirDialog=dialogContent('desk-direction',{round:1,models:[],price:290000,dueDate:'2026-12-20',revisions:2});
  assert.match(dirDialog,/data-action="desk-direction-autofill"/);
});

test('고객 CRM · 브랜드 킷 및 통합 관리 허브 화면이 XSS 없이 렌더링된다',()=>{
  const crmHtml=staffCrmView({
    status:'ready',
    query:'',
    filter:'all',
    selected:'합성 로스터리',
    clients:[{
      clientKey:'합성 로스터리',
      company:'합성 로스터리 <script>',
      contactName:'김사장',
      phone:'010-0000-0000',
      email:'owner@synth.test',
      storeUrl:'https://smartstore.naver.com/synth',
      brandKit:{tone:'따뜻한 아침 톤',avoidWords:'과장 금지',mustInclude:'당일 로스팅',logoNote:'우상단',visualNote:'자연광'},
      nextFollowUp:{date:'2026-12-01',note:'연말 훅 제안'},
      staffNote:'답장 빠름',
      stats:{projectCount:2,activeCount:1,deliveredCount:1,totalPaidAmount:880000,totalMinBuyers:42},
      projects:[{id:'p1',title:'봄 영상',stage:'delivered',number:'P-1',paidAmount:290000,minBuyers:42}],
      canEdit:true,
    }],
  });
  assert.match(crmHtml,/합성 로스터리 &lt;script&gt;/);
  assert.doesNotMatch(crmHtml,/<script>/);
  assert.match(crmHtml,/제안일 도래/);
  assert.match(crmHtml,/data-form="crm-save"/);
  assert.match(crmHtml,/88만원/);

  const adminHtml=staffAdminView({
    user:{id:'u1',name:'관리자',role:'admin'},
    staffIntake:{canEdit:true,seats:{video:3,photo:2,queue:5},held:[],seatsNow:{video:{state:'open',used:1,total:3},photo:{state:'open',used:0,total:2},queue:{used:0,total:5}}},
    admin:{tab:'ops',ops:{status:'ready',data:{canEdit:true,bankGuide:{bank:'기업은행',account:'111-222',holder:'싱크',formatted:'기업은행 111-222 (예금주: 싱크)'},kakaoTemplates:{},features:{marketing:true,people:true,myModels:false,personaRequest:false,personaReal:false}}}},
  });
  assert.match(adminHtml,/data-form="ops-bank"/);
  assert.match(adminHtml,/data-form="ops-features"/);
  assert.match(adminHtml,/data-form="ops-kakao"/);
  assert.match(adminHtml,/data-form="pulse-seats"/);

  // FE GC3: CRM 검색으로 기존 선택 고객이 목록에서 제외되면 상세도 필터 결과로 전환된다
  const crmFiltered=staffCrmView({
    status:'ready',query:'마바사',filter:'all',selected:'k1',
    clients:[
      {clientKey:'k1',company:'가나다',brandKit:{},nextFollowUp:{},stats:{},projects:[],canEdit:true},
      {clientKey:'k2',company:'마바사',brandKit:{},nextFollowUp:{},stats:{},projects:[],canEdit:true},
    ],
  });
  assert.match(crmFiltered,/value="k2"/);
  assert.doesNotMatch(crmFiltered,/value="k1"/);

  // FE GC4: 일반 직원도 고객 기능 스위치 상태를 읽기 전용으로 볼 수 있다
  const staffAdminRo=staffAdminView({
    user:{id:'u2',name:'직원',role:'member'},
    admin:{tab:'ops',ops:{status:'ready',data:{canEdit:false,bankGuide:{},kakaoTemplates:{},features:{marketing:true,people:false,myModels:false,personaRequest:false,personaReal:false}}}},
  });
  assert.match(staffAdminRo,/data-form="ops-features"/);
  assert.match(staffAdminRo,/스위치 변경 권한은 관리자만 있어요/);

  // FE GB2: 다른 영상(filmSource 불일치) CSV는 자동 채우기가 거절한다
  const filmA={title:'영상 A',source:'film-a',postedAt:'2026-11-01',places:[{name:'릴스',medium:'reels'}]};
  const mismatch=applySalesUploadToDraft(newSalesDraft(filmA,NOW),{
    parsedDraft:{ok:true,matchedFilm:true,filmSource:'film-b',byFilm:{'film-b':{ok:true,total:{buyers:7,items:7,amount:70000},channels:[{name:'릴스',medium:'reels',buyers:7,items:7,amount:70000}]}},total:{buyers:7,items:7,amount:70000},channels:[{name:'릴스',medium:'reels',buyers:7,items:7,amount:70000}]},
  },filmA);
  assert.equal(mismatch,null,'다른 영상으로 확정된 CSV는 영상 A 표에 채워지지 않는다(GB2)');

  // r2 GA9 / r3 GA6: 금액 없는 크몽 선결제 건이 상단 요약, 개별 목록 카드, 상세 KPI, 프로젝트 카드 각각에서 구분 표시된다
  const unpricedHtml=staffCrmView({
    status:'ready',query:'',filter:'all',selected:'project:km1',
    clients:[
      {
        clientKey:'project:paid1',company:'일반 상점',contactName:'박사장',phone:'010-2222-3333',email:'paid@synth.test',
        brandKit:{},nextFollowUp:{},staffNote:'',
        stats:{projectCount:1,activeCount:1,deliveredCount:0,totalPaidAmount:290000,unpricedPaidCount:0,totalMinBuyers:0},
        projects:[{id:'paid1',title:'일반 15초',stage:'producing',number:'P-100',paidAmount:290000,paidUnpriced:false,paidLabel:'290,000원',minBuyers:0}],
        canEdit:true,
      },
      {
        clientKey:'project:km1',company:'크몽 상점',contactName:'이사장',phone:'010-1111-2222',email:'km@synth.test',
        brandKit:{},nextFollowUp:{},staffNote:'',
        stats:{projectCount:1,activeCount:1,deliveredCount:0,totalPaidAmount:0,unpricedPaidCount:1,totalMinBuyers:0},
        projects:[{id:'km1',title:'크몽 15초',stage:'producing',number:'P-KM1',paidAmount:0,paidUnpriced:true,paidLabel:'금액 없음',minBuyers:0}],
        canEdit:true,
      },
    ],
  });
  const summaryBlock=(unpricedHtml.match(/<div class="crm-summary">[\s\S]*?<\/div>/)||[])[0]||'';
  const paidRowBlock=(unpricedHtml.match(/data-crm-pick="project:paid1"[\s\S]*?<\/button>/)||[])[0]||'';
  const kmRowBlock=(unpricedHtml.match(/data-crm-pick="project:km1"[\s\S]*?<\/button>/)||[])[0]||'';
  const detailKpiBlock=(unpricedHtml.match(/<div class="crm-detail-kpis">[\s\S]*?<\/div>/)||[])[0]||'';
  const projCardBlock=(unpricedHtml.match(/<ul class="crm-projs">[\s\S]*?<\/ul>/)||[])[0]||'';
  assert.match(summaryBlock,/29만원 \(\+금액 없음 1건\)/,'상단 합계에 확정 금액과 금액 없음 건수가 분리 표시된다');
  assert.match(summaryBlock,/금액 없음 1건 별도/,'상단 합계 보조 설명에 금액 없음 1건 별도 표시된다');
  assert.match(paidRowBlock,/확정 결제 29만원/,'금액 있는 고객 행은 29만원으로 표시된다');
  assert.doesNotMatch(paidRowBlock,/금액 없음/,'금액 있는 고객 행에는 금액 없음이 섞이지 않는다');
  assert.match(kmRowBlock,/확정 결제 금액 없음 \(결제 확인\)/,'금액 없는 고객 행에 금액 없음 (결제 확인)이 표시된다');
  assert.doesNotMatch(kmRowBlock,/확정 결제 0원/,'금액 없는 고객 행이 확정 결제 0원으로 표시되지 않는다');
  assert.match(detailKpiBlock,/<b>금액 없음<\/b><small>확정 결제<\/small>/,'상세 KPI에 금액 없음이 표시된다');
  assert.match(projCardBlock,/금액 없음\(결제 확인\)/,'상세 프로젝트 카드에 금액 없음(결제 확인)이 표시된다');

  // FE Fable P1 #2 / P2 #3: package:'ask'이면 금액·수정 횟수를 빈 값으로 두고 a.name·a.facts를 읽는다
  const askDraft=autoDraftDirection({title:'제목 폴백',studio:{request:{answers:{package:'ask',name:'수제 그릭요거트',facts:'무첨가 48시간 유청 분리',oneThing:'꾸덕한 식감'}}}});
  assert.equal(askDraft.price,'','미정 구성(ask)은 금액을 임의로 채우지 않는다');
  assert.equal(askDraft.revisions,'','미정 구성(ask)은 수정 횟수를 임의로 채우지 않는다');
  assert.equal(askDraft.priceBlank,true);
  assert.match(askDraft.lead,/수제 그릭요거트/,'의뢰서 a.name을 제품명으로 사용한다');
  assert.match(askDraft.options[0].flow[1].text,/48시간 유청 분리/,'의뢰서 a.facts를 신뢰 근거로 사용한다');
});

// 195판 연동 점검: 새 의뢰와 제작 중인 방에 「안부 리마인드」(확인하실 시간이 있으실까요)가 먼저 떠 있던 것을 막는다.
test('카톡 안내는 지금 방의 차례에 맞는 문구를 권한다: 받았을 때 접수 확인, 우리가 만드는 동안 진행 소식, 고객 차례에만 확인을 청한다',()=>{
  assert.equal(recommendedKakaoStage('check'),'received');
  for(const state of ['redirect','prepare','prepare-images','revise','make'])assert.equal(recommendedKakaoStage(state),'progress',state);
  assert.equal(recommendedKakaoStage('direction'),'direction');for(const state of ['script','images'])assert.equal(recommendedKakaoStage(state),'draft',state);
  for(const state of ['write','ask','model',''])assert.equal(recommendedKakaoStage(state),'nudge',state);
  for(const state of ['deliver','done'])assert.equal(recommendedKakaoStage(state),'final',state);
  for(const stage of ['received','progress']){
    const message=renderKakaoMessage(stage,reqProject(),{inviteUrl:'https://workspace.synk.im/pulse-app/#invite=tok123'});
    assert.match(message,/^안녕하세요 김사장님/);assert.match(message,/\nhttps:\/\/workspace\.synk\.im\/pulse-app\/#invite=tok123$/);assert.doesNotMatch(message,/[{}·—!]|도착했|확인하실 시간/,stage);
  }
});

test('카톡 안내 단계는 서버 · 화면 · 관리자 저장 목록이 같다',async()=>{
  const server=await import('./pulse-ops-settings.mjs'),keys=KAKAO_STAGES.map(stage=>stage.key);
  assert.deepEqual(keys,[...server.KAKAO_TEMPLATE_KEYS]);assert.deepEqual(Object.keys(DEFAULT_KAKAO_TEMPLATES),keys);
  assert.deepEqual({...DEFAULT_KAKAO_TEMPLATES},{...server.DEFAULT_KAKAO_TEMPLATES},'기본 문구도 한 글자까지 같다');
  const source=await readFile(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8'),saved=source.match(/kakaoTemplates:Object\.fromEntries\(\[([^\]]+)\]/);
  assert.ok(saved);assert.deepEqual(saved[1].split(',').map(key=>key.trim().slice(1,-1)),keys,'관리자 화면이 저장할 때 보내는 칸');
  // 크몽 주문 확인(12-18)은 크몽 메시지로 보내므로 링크 대신 https 없는 앱 주소와 초대코드를 쓴다. 나머지는 전용 링크로 끝난다.
  for(const [key,text] of Object.entries(DEFAULT_KAKAO_TEMPLATES))assert.ok(text.length<=500&&(key==='kmong'?text.includes('{code}')&&!/\{link\}|https?:/.test(text):text.endsWith('\n{link}')),key);
  // 같은 문구를 영상 주문과 사진 주문에 함께 쓴다. 글 콘티 이야기는 방향 두 안을 고르는 영상 주문에만 나간다.
  for(const [key,text] of Object.entries(DEFAULT_KAKAO_TEMPLATES))if(key!=='direction')assert.doesNotMatch(text,/영상|재생|콘티|장면|컷/,key);
});
