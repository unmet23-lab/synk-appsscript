import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {Store} from './store.mjs';
import {WEBSITE_INQUIRY_FORM_ID} from './website-inquiry-google.mjs';
import {createWebsiteInquiryService} from './website-inquiry-service.mjs';
import {buildWebsiteTriageEvent,createCsTriageService,crmInquiryHref,formatInquiryAlert,inquiryAwaitsReply} from './cs-triage.mjs';
import {createCompanyApp} from './server.mjs';
import {NATIVE_ENTRY_IDENTITY} from './entry-destinations.mjs';
import {SOLIO_FEEDBACK_PATH,solioFeedbackRowId} from './solio-feedback.mjs';

// 답을 기다리는 손님 글 알림(2026-12-25): 상품 문의와 솔리오 앱의 고장, 문의도 텔레그램으로 한 건에 한 줄. 자료는 모두 지어낸 것이다.
const ORIGIN='https://workspace.example.test',EMAIL='made-up-visitor@example.test';
const CONSENT='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
const START='2026-12-24T01:00:00.000Z',HOUR=3600000;
const ACCOUNT='11111111-1111-4111-8111-111111111111',requestId=n=>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa'+n;
const at=hours=>new Date(Date.parse(START)+hours*HOUR).toISOString();
const settled=()=>new Promise(done=>setImmediate(done));
let seq=0;
const form=(type,message,patch={})=>({responseId:'made-up-'+(++seq),email:EMAIL,type,message,consent:CONSENT,createdAt:START,submittedAt:START,...patch});

function fixture(t,{inquiryAlert=null}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-inquiry-alert-')),store=new Store(directory);
  const f={store,now:at(0.1),items:[],urgent:[],lines:[],owner:[],mails:[]};
  const clock=()=>f.now;
  store.put('users','admin',{id:'admin',role:'admin',name:'합성 관리자',active:true});
  const tasks={options:u=>({channels:[{id:'room',kind:'self',companyUserIds:[u.id],taskAssignees:[{companyUserId:u.id,id:'tu'}]}]}),
    create:(u,input)=>({task:{id:'task-'+input.requestId,channelId:input.channelId,messageId:'m-'+input.requestId},message:{id:'m-'+input.requestId}}),
    find:()=>null,get:()=>null,remove:()=>({removed:true})};
  const reader={configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:f.now}),
    readPage:async()=>({items:structuredClone(f.items),nextPageToken:null,questionMap:{}}),responseState:async()=>'present'};
  // 서버(server-services.mjs)와 같은 꼴로 잇는다
  f.website=createWebsiteInquiryService({store,reader,tasks,origin:ORIGIN,clock,walRetryMs:[],
    onImported:event=>f.triage.onInquiryReceived(buildWebsiteTriageEvent({...event,now:clock})),onErased:id=>f.triage.onInquiryErased(id),
    onSolioReceived:id=>f.triage.onSolioReceived(id)});
  f.triage=createCsTriageService({store,clock,origin:ORIGIN,websiteInquiries:f.website,sendReceiptMail:mail=>{f.mails.push(mail);return {ok:true};},
    ownerAlerts:{record:row=>{row.afterWrite?.();f.owner.push(row);return row;}},
    onUrgentAlert:event=>{f.urgent.push(event);return {ok:true};},
    onInquiryAlert:event=>{f.lines.push(event);return inquiryAlert?inquiryAlert(event):{ok:true};}});
  f.scan=()=>f.website.tick({force:true});
  f.rowOf=id=>store.get('websiteInquiries',id);
  f.meta=id=>store.get('csTriageMeta',id);
  f.receive=async item=>{f.items=[item];await f.scan();return store.all('websiteInquiries').find(row=>row.source!=='solio-app'&&store.decrypt(row.payload).responseId===item.responseId);};
  f.ready=()=>f.website.configure({id:'admin'},{enabled:true,revision:0});
  f.solio=(patch={})=>f.website.receiveSolio({account:ACCOUNT,requestId:requestId(1),kind:'bug',text:'지어낸 고장 글입니다',appVersion:'0.5.23',...patch});
  t.after(async()=>{await f.website.close();store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return f;
}
const lineOf=event=>event.text.split('\n')[0];

const ACADEMY='아카데미 · 한국어·AI 실무 교육',MARKETING='마케팅 · 광고·브랜딩·자동화',SHIFT='SHIFT · 솔리오·모티프·AI 도구',LAB='LAB · 한국어 교육',LECTURE='SHIFT · 학교·기업·기관 AI 강의',
  AUTOMATION='SHIFT · AI 업무 자동화',PULSE='PULSE · 제작 협업·작품 이용·광고',CONTENTS='콘텐츠 · 패러디 숏폼·웹드라마·채널 협업',CAREER='PATH · 유학·취업 연계',RELEASE='출시 소식 문의';

// 지어낸 글 서른셋: 앞 스물셋은 답을 기다리는 손님이고 뒤 열은 바로 울리지 않을 글이다
const CUSTOMERS=[
  [SHIFT,'솔리오를 우리 가게에 맞게 설정해 주는 상담을 받고 싶어요.','솔리오 상담 문의가 왔어요.'],
  [SHIFT,'[오늘 세 가지]\n가게: 지어낸 사진관\n파는 것: 증명사진 15,000원, 가게 팔로워를 늘려 드리는 촬영 세트 90,000원\n들어온 곳: sheet · 한국어로 답장','오늘 세 가지 답장 문의가 왔어요.'],
  [AUTOMATION,'[솔리오 맞춤 설정 상담]\n맡길 주문 업무: 가격 묻는 글에 답하기\n함께 보낸 견적: 딸기 케이크 1호 1개 43,000원\n들어온 곳: solio · 화면 언어 한국어','솔리오 맞춤 설정 상담 문의가 왔어요.'],
  [ACADEMY,'직원 열 명이 들을 교육 비용이 궁금합니다.','한국어와 AI 교육 비용 문의가 왔어요.'],
  [ACADEMY,'임직원 대상 AI 워크숍 견적 부탁드립니다. 교육 기간도 알려 주세요.','AI 교육 견적과 일정 문의가 왔어요.'],
  [MARKETING,'견적 부탁드립니다.','광고와 브랜딩 견적 문의가 왔어요.'],
  [MARKETING,'30초 광고 영상 얼마인가요?','광고 영상 비용 문의가 왔어요.'],
  [ACADEMY,'책 구성이 어떻게 되나요?','책 구성 문의가 왔어요.'],
  [ACADEMY,'한국어 수업 책임자와 이야기하고 싶어요.','한국어 교육 문의가 왔어요.'],
  [SHIFT,'솔리오가 안 켜져요. 언제 고쳐지나요?','솔리오 고장 문의가 왔어요.'],
  [LAB,'토요일 수업은 언제 시작하고 얼마인가요?','한국어 교육 비용과 일정 문의가 왔어요.'],
  [LAB,'한 과정은 얼마나 걸리나요? 토요일은 안 되나요?','한국어 교육 일정 문의가 왔어요.'],
  [LECTURE,'저희 학교로 출강이 가능한가요?','AI 강의 출강 문의가 왔어요.'],
  [LAB,'How much is the Korean course?','한국어 교육 비용 문의가 왔어요.'],
  [LAB,'Сургалт хэзээ эхлэх вэ? Үнэ нь хэд вэ?','한국어 교육 비용과 일정 문의가 왔어요.'],
  [CONTENTS,'웹드라마 협업을 제안드리고 싶습니다.','콘텐츠 협업 문의가 왔어요.'],
  [PULSE,'저희는 의류를 판매하는 곳인데 제품 촬영을 맡기고 싶습니다.','제작과 작품 이용 문의가 왔어요.'],
  [MARKETING,'We sell handmade bags and want pricing for a promo video.','광고 영상 비용 문의가 왔어요.'],
  [LECTURE,'[호텔 프런트 교육 견적]\n프런트팀 유료 교육에 대한 무료 견적을 요청합니다.\n\n예산(통화 포함): 정하지 않음\n희망 구매 시기: 3월','호텔 프런트 교육 견적 문의가 왔어요.'],
  [RELEASE,'[SYNK 사전예약]\n관심: 솔리오\n궁금한 점: 맥에서도 언제 되나요?\n들어온 곳: solio · 화면 언어 한국어','SYNK 사전예약 일정 문의가 왔어요.'],
  [CAREER,'한국 유학 신청은 어떻게 하나요?','유학과 취업 신청 문의가 왔어요.'],
  [CAREER,'[Байгууллагадаа туршилтын хичээл авах хүсэлт]\nБайгууллагын нэр: зохиомол их сургууль','기관 시범 수업 문의가 왔어요.'],
  [CAREER,'[Trial class and info request for institutions]\nInstitution: made-up college\nPreferred dates: March','기관 시범 수업 문의가 왔어요.'],
];
// 자기 장사를 파는 말로 소개했지만 우리 상품을 묻는 손님
const SHOPKEEPERS=[
  [ACADEMY,'저희는 마케팅 대행을 해 드리는 회사입니다. 직원 열두 명 AI 교육 비용이 얼마인가요?'],
  [ACADEMY,'광고 대행 해드리는 회사인데 직원들 AI 강의 가격표 보내 주세요.'],
  [SHIFT,'저희 가게는 떡을 납품해 드립니다. 솔리오 가격이 얼마예요?'],
  [SHIFT,'도시락을 사무실에 납품해 드립니다. 솔리오 무료로 써 볼 수 있나요?'],
  [SHIFT,'We provide repair services. Is Solio free?'],
];
const QUIET=[
  [LAB,'[SYNK 기능 점검 · 실제 문의 아님] 접수 시험'],
  [LAB,'[시스템 점검 테스트 - 확인 후 즉시 삭제 예정] 연결 시험'],
  [RELEASE,'[SYNK 사전예약]\n관심: 솔리오 · 몽글 앱\n들어온 곳: web · 화면 언어 몽골어'],
  [LAB,'[TOPIK 4급 온라인 반 관심 등록]\n이름: 지어낸 이름\n지금 급수: 2급\n4급이 필요한 때: 여름\n토요일 시간: 오전\n들어온 곳: web · 화면 언어 몽골어'],
  [PULSE,'We supply discounted video API access for studios.'],
  [MARKETING,'블로그 상위 노출을 한 달 안에 도와드립니다. 연락 주세요.'],
  [MARKETING,'Hi, we can help increase traffic to your website within 30 days.'],
  [MARKETING,'Our agency has affordable SEO packages. Are you interested?'],
  [PULSE,'저희는 광고 대행사입니다. 구독자를 늘려 드립니다. 필요하시면 연락 주세요.'],
  [MARKETING,'포장재 납품 제안드립니다.'],
];

test('F08: 답을 기다리는 상품 문의는 어느 상품인지와 무엇을 묻는지 한 줄로 바로 알리고, 시험 글과 사전예약만 남긴 글과 판매 제안은 울리지 않는다',async t=>{
  const f=fixture(t);await f.ready();
  assert.equal(CUSTOMERS.length+QUIET.length,33);
  for(const [type,message,line] of CUSTOMERS){
    f.lines.length=0;f.urgent.length=0;
    const row=await f.receive(form(type,message));
    assert.deepEqual(f.lines.map(event=>event.text),['[SYNK 문의] '+line+'\n확인: '+crmInquiryHref(ORIGIN,row.id)],message);
    assert.equal(f.urgent.length,0,'긴급 알림은 지금 규칙 그대로다: '+message);
    assert.doesNotMatch(line,/[·—]/);
  }
  for(const [type,message] of SHOPKEEPERS){f.lines.length=0;await f.receive(form(type,message));assert.equal(f.lines.length,1,message);}
  assert.ok(f.lines.every(event=>event.silent===true),'급하지 않은 한 줄은 소리 없이 보낸다');
  for(const [type,message] of QUIET){
    f.lines.length=0;f.urgent.length=0;
    await f.receive(form(type,message));
    assert.deepEqual(f.lines,[],message);assert.deepEqual(f.urgent,[],message);
  }
});

// 자기 장사를 소개하거나 파는 말이 섞였지만 우리에게 묻고 맡기는 손님
const ASKERS=[
  [MARKETING,'인스타 팔로워 늘려 드리는 서비스 하시나요? 비용은요?'],[MARKETING,'저희 식당 방문자 늘리는 홍보 진행해 드리나요'],[MARKETING,'유튜브 구독자 늘려 주실 수 있나요? 채널 운영 대행해 드리는 상품 있나요'],
  [MARKETING,'매출 올려 드린다고 해서 연락드렸어요. 저희 카페 홍보 영상 얼마예요?'],[MARKETING,'저희는 병원 마케팅 대행해 드리는 회사입니다. 로고 브랜딩 비용이 얼마인가요?'],
  [MARKETING,'매출을 올려 드리는 광고를 하고 싶은데 가능할까요'],[MARKETING,'소상공인 정책자금 신청을 도와드리는 행정사 사무실입니다. 사무실 로고 제작 가능할까요?'],
  [MARKETING,'저희 매장은 고객님 팔로워를 늘려 드리는 이벤트를 하는데요, 이벤트 포스터 만들어 주실 수 있나요?'],[MARKETING,'방문자 리뷰를 관리해 드리는 스타트업입니다. 서비스 소개서 디자인 얼마예요?'],
  [MARKETING,'매출 관리 프로그램을 제작해 드리는 회사인데 저희 회사 소개 브로셔 만들 수 있나요'],[ACADEMY,'저희는 구독자 관리 대행해 드리는 회사고요 신입 대상으로 글쓰기 수업 얼마인가요'],
  [MARKETING,'간판을 제작해 드리는 작은 가게입니다. 가게 소개 영상 문의드립니다.'],[SHIFT,'저희는 배달 대행을 해 드리는 업체입니다. 주문 문의 답장을 자동으로 할 수 있나요?'],
  [MARKETING,'체험단 모집 대행도 하시는지 궁금합니다'],[MARKETING,'구독자 만 명 채널인데 협업 제안드려도 될까요'],
  [MARKETING,'Do your web design services include pricing page?'],[MARKETING,'I saw you can help grow your business with video ads. Can I get details?'],[SHIFT,'We provide repair services. Is Solio free?'],
  [MARKETING,'입주청소 해드려요 지금 예약하시면 베란다 무료! 저희 인스타에 올릴 영상 좀 만들고 싶어서요 연락 부탁드려요'],[MARKETING,'해충방제 정기관리 해드려요~ 식당 카페 할인해드림. 영업용 소개서 한부 만들어주세요'],
  [MARKETING,'카페 원두 로스팅해서 납품해 드립니다. 샘플도 보내드려요. 패키지에 들어갈 로고 손보고 싶은데 연락 주세요'],[MARKETING,'산후도우미 파견해 드리고 있습니다. 어머님들이 안심하실 만한 분위기의 소개 영상을 생각하고 있어요.'],
  [MARKETING,"We're a house cleaning service, first visit 20% off. Need flyers redesigned asap"],[ACADEMY,'We provide IT support for schools in our district. Our own technicians need some hands-on AI training, preferably on site.'],
];
// 우리에게 파는 글. 물음이나 부탁으로 끝나도 우리 상품은 묻지 않는다
const SELLERS=[
  [MARKETING,'네이버 상위노출 해드립니다. 월 30만원'],[MARKETING,'유튜브 구독자 늘려드립니다'],[MARKETING,'홍보 대행 제안드립니다. 저희가 체험단 진행해 드립니다.'],[MARKETING,'정책자금 컨설팅 해 드립니다. 궁금하시면 연락주세요'],
  [MARKETING,'안녕하세요 블로그 체험단 진행해 드립니다. 상위 노출 보장해 드립니다'],[MARKETING,'대표님, 매출을 두 배로 올려 드리겠습니다. 잠시 통화 가능하실까요?'],
  [MARKETING,'저희는 네이버 플레이스 상위 노출을 도와드리는 마케팅 회사입니다. 관심 있으시면 회신 부탁드립니다.'],[MARKETING,'인스타 팔로워 늘려 드려요. 무료 체험 원하시면 답장 주세요!'],
  [MARKETING,'구독자 1만 명 보장해 드릴 수 있습니다. 제안서 보내 드려도 될까요?'],[MARKETING,'홈페이지 제작 대행해 드립니다. 견적은 무료입니다.'],[MARKETING,'영상 제작 대행해 드립니다. 혹시 홍보 고민 있으신가요?'],
  [MARKETING,'We offer SEO backlinks package. Are you interested in our service?'],[MARKETING,'We help businesses improve your website traffic with SEO packages.'],
  [MARKETING,'We noticed your website is not ranking well. We can boost your website rankings. Would you like a free audit?'],[MARKETING,'I can redesign your website at an affordable price. Can we schedule a quick call?'],
  [MARKETING,'Our team helps companies like yours drive sales to your store. Do you have 10 minutes this week?'],[MARKETING,'Need more customers? Our lead generation services bring 50 leads a month.'],
];
test('F08: 자기 장사를 소개하거나 파는 말이 섞여도 우리에게 묻는 손님은 알리고, 파는 글은 물음으로 끝나도 알리지 않는다',()=>{
  const rings=([type,message])=>inquiryAwaitsReply({type,message}),words=([,message])=>message;
  assert.deepEqual({놓친손님:ASKERS.filter(row=>!rings(row)).map(words),울린판매:SELLERS.filter(rings).map(words)},{놓친손님:[],울린판매:[]});
});
// 앱이나 화면 이야기와 안 된다는 말이 한 글에 있지만 고장이 아닌 글. 셋째 칸은 알림 줄에 실릴 주제
const NOT_BROKEN=[
  [LAB,'홈페이지에 수강료가 안 나와 있어서 문의드립니다. 한국어 수업 얼마인가요?','비용'],[ACADEMY,'교육 프로그램 일정이 홈페이지에 안 보여서 문의드립니다.','일정'],[ACADEMY,'AI 교육 프로그램 비용이 얼마나 되나요? 안내가 안 나와 있네요','비용'],
  [LAB,'홈페이지에 개강 일정이 안 보이는데 언제 개강하나요?','일정'],[ACADEMY,'링크로 받은 커리큘럼에 가격이 안 나와 있습니다. 견적 부탁드립니다.','견적'],[MARKETING,'홈페이지를 봤는데 포트폴리오가 안 보여요. 광고 영상 견적 받고 싶습니다','견적'],
  [SHIFT,'솔리오 앱 가격표가 안 보입니다. 구매하고 싶어요','구매'],[LAB,'사이트에 가격이 안 나와요. 얼마예요?','비용'],[ACADEMY,'강의 화면 공유는 되나요? 줌으로 안 되나요',''],[ACADEMY,'앱 개발 교육도 되나요? 오류 없이 만드는 법',''],
  [LAB,'링크가 안 보여서요 신청 링크 보내주세요','신청'],[LAB,'교육 프로그램이 토요일에는 안 되나요? 비용도 알려 주세요','비용'],[LAB,'앱에서 문법 오류를 고쳐 주나요?',''],[LAB,'프로그램 신청이 아직 안 열렸나요?','신청'],
  [SHIFT,'솔리오는 맥에서 안 되나요?',''],[SHIFT,'설치 안 해도 되나요?','설치'],[SHIFT,'앱이 안 켜지면 도와주시나요?',''],[LAB,'쓰기 점수가 안 나와요. 앱으로 공부하면 될까요?',''],
  [LAB,'The class time does not work for me. Is there a weekend class on the site?',''],[SHIFT,'What happens if the app does not work on my old laptop?',''],
  [ACADEMY,'저희 기관은 보안 때문에 외부 프로그램 설치가 안 됩니다. 설치 없이 할 수 있는 AI 강의도 있을까요?',''],[MARKETING,'세탁기 고장 수리하는 가게입니다. 15초 광고 만들 수 있나요?',''],
  [SHIFT,'솔리오 깔면 느려지거나 멈추지는 않나요?',''],[ACADEMY,'Our staff panic every time they see an error message. Would a half-day AI workshop still work for them?',''],
];
const BROKEN=[
  [LAB,'홈페이지에서 수업 신청 버튼이 안 눌려요'],[SHIFT,'솔리오가 안 켜져요. 언제 고쳐지나요?'],[LAB,'수업 링크가 안 열려요'],[SHIFT,'설치가 안 돼요'],[SHIFT,'솔리오 설치하다가 오류가 나요'],[SHIFT,'로그인이 왜 안 되나요?'],[SHIFT,'앱이 자꾸 멈춰요'],
  [LAB,'영상 소리가 안 나와요'],[LAB,'화면이 하얗게만 나오고 아무것도 안 보여요'],[SHIFT,'업데이트하고 나서 앱이 먹통이에요'],[SHIFT,'솔리오에서 저장이 안 돼요'],[LAB,'홈페이지가 열리지 않아요'],[SHIFT,'버튼을 눌러도 작동하지 않습니다'],
  [SHIFT,'Solio is not working on my PC'],[SHIFT,'The app crashes when I open it'],[SHIFT,'I get an error when I log in'],[LAB,'апп ажиллахгүй байна'],
  [SHIFT,'솔리오 켜면 로고만 나오고 더 안 넘어가요'],[ACADEMY,'전자책 다운로드 링크를 누르면 만료됐다고 나와요'],[SHIFT,'솔리오에 넣어둔 예약이 오늘 아침에 보니까 싹 사라졌어요'],[LAB,'가입하려는데 인증번호가 안 와요'],
  [LAB,'The lesson video keeps buffering'],[MARKETING,'None of the photos on your models page are loading'],[LAB,'Апп нээх болгонд шууд хаагдаад байна'],
];
test('F08: 앱이나 화면이 안 된다는 글만 고장이라 하고, 값이나 일정이 안 적혀 있거나 되는지 미리 묻는 글은 그 주제로 알린다',()=>{
  const line=([type,message])=>formatInquiryAlert({type,message});
  assert.deepEqual(NOT_BROKEN.filter(row=>line(row).includes('고장')||!line(row).includes(row[2])).map(row=>[row[1],line(row)]),[]);
  assert.deepEqual(BROKEN.filter(row=>!line(row).includes('고장')).map(row=>[row[1],line(row)]),[]);
});

test('F08: 긴급 문의는 지금처럼 긴급 알림만 가고, 알림과 기록 어디에도 이름, 연락처, 원문이 없다',async t=>{
  const f=fixture(t);await f.ready();
  await f.receive(form(MARKETING,'결제 오류로 환불 부탁드립니다'));
  assert.equal(f.urgent.length,1);assert.equal(f.lines.length,0,'같은 문의로 두 번 울리지 않는다');
  const row=await f.receive(form(LAB,'지어낸이름 010-0000-0000 수업 비용이 궁금해요. 비밀원문'));
  assert.equal(f.lines.length,1);
  const kept=JSON.stringify(f.meta(row.id))+JSON.stringify(f.lines);
  for(const secret of ['지어낸이름','010-0000-0000','비밀원문',EMAIL])assert.ok(!kept.includes(secret),secret);
});

test('F08: 같은 문의는 다시 읽거나 글을 고쳐도 한 번만 울리고, 긴급으로 바뀌면 긴급 규칙대로 알린다',async t=>{
  const f=fixture(t);await f.ready();
  const item=form(LAB,'수업 비용이 궁금해요');
  await f.receive(item);await f.scan();f.now=at(0.3);await f.scan();f.triage.notifyDue();
  assert.equal(f.lines.length,1);
  f.now=at(0.4);await f.receive({...item,message:'수업 비용과 일정이 궁금해요',submittedAt:at(0.35)});
  assert.equal(f.lines.length,1,'고친 글로 다시 울리지 않는다');
  f.now=at(0.6);await f.receive({...item,message:'결제 오류로 환불해 주세요',submittedAt:at(0.55)});
  assert.equal(f.lines.length,1);assert.equal(f.urgent.length,1);
  f.now=at(0.8);await f.receive({...item,message:'수업 일정만 알려 주세요',submittedAt:at(0.75)});
  assert.equal(f.lines.length,1);assert.equal(f.urgent.length,1);
  // 처음부터 긴급으로 알린 문의가 일반으로 바뀌어도 상품 문의 알림을 더하지 않는다
  const urgent=form(LAB,'결제 오류로 환불해 주세요');await f.receive(urgent);assert.equal(f.urgent.length,2);
  f.now=at(1);await f.receive({...urgent,message:'수업 일정만 알려 주세요',submittedAt:at(0.95)});
  assert.equal(f.lines.length,1);assert.equal(f.urgent.length,2);
});

test('F08: 사전예약만 남겼던 글에 질문이 붙으면 그때 한 번 울린다',async t=>{
  const f=fixture(t);await f.ready();
  const item=form(RELEASE,'[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: web · 화면 언어 한국어');
  await f.receive(item);assert.equal(f.lines.length,0);
  f.now=at(0.5);await f.receive({...item,message:'[SYNK 사전예약]\n관심: 솔리오\n궁금한 점: 값이 얼마예요?\n들어온 곳: web · 화면 언어 한국어',submittedAt:at(0.45)});
  assert.deepEqual(f.lines.map(lineOf),['[SYNK 문의] SYNK 사전예약 비용 문의가 왔어요.']);
});

test('F08: 하루가 지난 옛 글을 처음 모으거나, 이 알림이 생기기 전에 분류해 둔 문의를 다시 읽을 때 몰아 울리지 않는다',async t=>{
  const f=fixture(t);await f.ready();
  const old=form(LAB,'수업 비용이 궁금해요',{createdAt:at(-72),submittedAt:at(-72)});
  await f.receive(old);
  assert.equal(f.lines.length,0);
  f.now=at(0.3);f.triage.notifyDue();assert.equal(f.lines.length,0,'눌러 둔 알림은 나중에도 나가지 않는다');
  // 옛 글이라도 손님이 지금 고쳐 다시 물으면 한 번 울린다
  f.now=at(0.5);await f.receive({...old,message:'수업 비용과 일정이 궁금해요',submittedAt:at(0.45)});
  assert.equal(f.lines.length,1);
  // 이 판 전에 분류해 둔 문의(notice 칸이 없다)는 다시 읽고 미응답 확인이 돌아도 울리지 않는다
  const before=await f.receive(form(LAB,'토요일 수업이 궁금해요'));f.lines.length=0;
  const {notice,...legacy}=f.meta(before.id);assert.ok(notice.sentAt);f.store.put('csTriageMeta',before.id,legacy);
  await f.scan();f.now=at(1);f.triage.notifyDue();assert.equal(f.lines.length,0);
});

test('F08: 텔레그램이 실패하면 5분, 15분, 1시간, 4시간 간격으로 다시 보내고, 보냈거나 답한 뒤에는 보내지 않는다',async t=>{
  let reply=()=>({ok:false,status:502});
  const f=fixture(t,{inquiryAlert:event=>reply(event)});await f.ready();
  const row=await f.receive(form(LAB,'수업 비용이 궁금해요'));
  assert.equal(f.lines.length,1);assert.equal(f.rowOf(row.id).csTriaged,true,'알리지 못해도 접수와 분류는 끝난다');
  f.now=at(0.15);f.triage.notifyDue();assert.equal(f.lines.length,1,'5분이 지나기 전');
  reply=()=>Promise.resolve({ok:true});
  f.now=at(0.2);f.triage.notifyDue();await settled();assert.equal(f.lines.length,2);assert.equal(f.lines[1].text,f.lines[0].text);
  f.now=at(0.3);f.triage.notifyDue();await settled();assert.equal(f.lines.length,2);
  // 답한 문의에는 밀린 알림을 보내지 않는다
  reply=()=>{throw new Error('down');};
  const second=await f.receive(form(LAB,'토요일 수업이 궁금해요'));assert.equal(f.lines.length,3);
  f.store.put('websiteInquiries',second.id,{...f.rowOf(second.id),status:'replied'});
  reply=()=>({ok:true});f.now=at(0.5);f.triage.notifyDue();assert.equal(f.lines.length,3);
  // 보내는 중에 겹쳐 불려도 하나만 보내고, 계속 실패하면 다섯 번에서 멈춘다
  let settle;reply=()=>new Promise(done=>{settle=done;});
  const third=await f.receive(form(LAB,'평일 수업이 궁금해요'));assert.equal(f.lines.length,4);
  f.triage.notifyDue();assert.equal(f.lines.length,4);
  settle({ok:false,status:0});await settled();
  reply=()=>({ok:false,status:0});
  const counts=[0.6,0.7,0.9,2,7,9,20].map(hours=>{f.now=at(hours);f.triage.notifyDue();return f.lines.length;});
  assert.deepEqual(counts,[5,5,6,7,8,8,8]);assert.equal(f.meta(third.id).notice.sentAt,undefined);
});

test('F08: 보내는 중에 서버가 멈춘 건은 이미 갔을 수 있어 다시 보내지 않는다',async t=>{
  const f=fixture(t,{inquiryAlert:()=>new Promise(()=>{})});await f.ready();
  await f.receive(form(LAB,'수업 비용이 궁금해요'));assert.equal(f.lines.length,1);
  for(const hours of [0.3,1,5,20]){f.now=at(hours);await f.scan();f.triage.notifyDue();}
  assert.equal(f.lines.length,1);
});

test('F08: 회사 서버로 바로 온 문의도 같은 규칙으로 울리고 그 문의함으로 잇는다',t=>{
  const f=fixture(t);
  const send=(id,message,type='')=>f.triage.onInquiryReceived({inquiryId:id,source:'website-inquiry',message,type,createdAt:f.now,recipientEmail:EMAIL});
  send('web-1','광고 영상 견적 부탁드립니다',MARKETING);send('web-1','광고 영상 견적 부탁드립니다',MARKETING);
  assert.deepEqual(f.lines.map(event=>event.text),['[SYNK 문의] 광고 영상 견적 문의가 왔어요.\n확인: '+crmInquiryHref(ORIGIN,'web-1','website-inquiry')]);
  send('web-2','[SYNK 기능 점검 · 실제 문의 아님] 접수 시험');send('web-3','We offer discounted API access.');
  assert.equal(f.lines.length,1);
  // 파는 글로 보여 울리지 않은 것은 두 시간 뒤 작업실에 한 번만 알린다(규칙이 손님을 잘못 걸렀을 수 있다). 시험 글과 이미 알린 글은 뺀다
  for(const id of ['web-1','web-2','web-3'])f.store.put('socialInbox',id,{id,source:'website-inquiry',status:'open',createdAt:f.now,text:''});
  const received=Date.parse(f.now),after=hours=>f.triage.notifyDue(received+hours*HOUR);
  assert.deepEqual([after(1.9),after(2),after(3),after(30)],[0,1,0,0]);
  assert.deepEqual(f.owner.map(row=>[row.action,row.href]),[['cs-follow-up',crmInquiryHref('','web-3','website-inquiry')]]);assert.match(f.owner[0].text,/파는 글로 보여/);
  // 이 알림이 생기기 전에 분류해 둔 직접 문의에는 표시가 없다. 새 판을 켠 날 「파는 글로 보여」 확인이 뜨지 않는다
  send('web-5','We offer discounted API access.');f.store.put('socialInbox','web-5',{id:'web-5',source:'website-inquiry',status:'open',createdAt:f.now,text:''});
  const {quietAt,...before}=f.meta('web-5');assert.ok(quietAt);f.store.put('csTriageMeta','web-5',before);
  assert.equal(after(2),0);assert.equal(f.owner.length,1);
  send('web-4','안녕하세요','손님이 적은 유형');assert.equal(lineOf(f.lines[1]),'[SYNK 문의] 홈페이지에서 문의가 왔어요.');
});

test('F08: 개인정보 이야기가 섞여 사람이 읽어야 하는 글은 원문부터 읽으라고 알린다',async t=>{
  const f=fixture(t);await f.ready();
  await f.receive(form(LAB,'이름을 잘못 적었는데 신청을 취소해야 하나요?'));
  assert.deepEqual(f.lines.map(lineOf),['[SYNK 문의] 한국어와 AI 교육 신청 문의가 왔어요. 개인정보에 관한 말이 있으니 원문을 먼저 읽어 주세요.']);
});

test('F09: 솔리오 앱의 고장과 문의는 한 줄로 바로 알리고, 의견은 울리지 않는다. 같은 글은 한 번뿐이고 알리지 못해도 접수는 그대로다',t=>{
  const f=fixture(t);
  const first=f.solio(),id=solioFeedbackRowId(ACCOUNT,requestId(1));
  assert.deepEqual(Object.keys(first).sort(),['duplicate','receipt']);assert.equal(first.duplicate,false);
  assert.deepEqual(f.lines.map(event=>event.text),['[SYNK 솔리오] 앱에서 고장 신고가 왔어요.\n확인: '+crmInquiryHref(ORIGIN,id)]);
  assert.equal(f.solio().duplicate,true);
  assert.equal(f.solio({requestId:requestId(2)}).duplicate,true,'같은 글을 새 번호로 보낸 것');
  assert.equal(f.lines.length,1);
  f.solio({requestId:requestId(3),kind:'question',text:'사무실은 언제 열리나요? 지어낸 물음'});
  assert.equal(lineOf(f.lines[1]),'[SYNK 솔리오] 앱에서 일정 문의가 왔어요.');
  f.solio({requestId:requestId(4),kind:'question',text:'지어낸 물음이에요'});
  assert.equal(lineOf(f.lines[2]),'[SYNK 솔리오] 앱에서 문의가 왔어요.');
  f.solio({requestId:requestId(5),kind:'idea',text:'몽글이 옷이 더 많으면 좋겠어요'});
  assert.equal(f.lines.length,3,'답을 기다리지 않는 의견');
  f.solio({requestId:requestId(6),kind:'idea',text:'잘못 결제했어요. 환불해 주세요'});
  assert.equal(lineOf(f.lines[3]),'[SYNK 솔리오] 앱 의견에 결제 또는 환불 이야기가 있어요.');
  f.solio({requestId:requestId(8),kind:'idea',text:'견적 요청 기능이 있으면 좋겠어요'});
  assert.equal(f.lines.length,4,'기능을 바라는 의견은 의뢰가 아니다');
  for(const event of f.lines)assert.doesNotMatch(event.text,/지어낸|몽글이 옷|잘못 결제|11111111/);
  assert.equal(f.mails.length,0);assert.equal(f.urgent.length,0);
  // 알리다 멈춰도 글은 받는다
  const bare=createWebsiteInquiryService({store:f.store,reader:{configured:()=>false,readPage:async()=>({items:[]})},tasks:{options:()=>({channels:[]}),create(){},find(){},get(){},remove(){}},clock:()=>f.now,walRetryMs:[],
    onSolioReceived:()=>{throw new Error('down');}});
  assert.equal(bare.receiveSolio({account:ACCOUNT,requestId:requestId(7),kind:'bug',text:'다른 합성 글',appVersion:'0.5.23'}).duplicate,false);
});

test('F09: 두 시간, 스무 시간, 하루가 지나도 처리하지 않은 솔리오 고장과 문의는 다시 알리는 목록에 들고, 처리 상태를 바꾸면 빠진다',t=>{
  const f=fixture(t);
  f.solio();f.solio({requestId:requestId(3),kind:'question',text:'값이 궁금해요'});
  f.solio({requestId:requestId(4),kind:'idea',text:'몽글이 옷이 더 많으면 좋겠어요'});
  const received=Date.parse(f.now),after=hours=>f.triage.notifyDue(received+hours*HOUR);
  assert.equal(f.triage.notifyDue(received+2*HOUR-1),0);
  assert.equal(after(2),2);
  assert.deepEqual(f.owner.map(row=>row.text).sort(),['솔리오 고장 1건. 접수 후 2시간이 지났어요. 글을 읽고 처리 상태를 바꿔 주세요.','솔리오 문의 1건. 접수 후 2시간이 지났어요. 글을 읽고 처리 상태를 바꿔 주세요.']);
  assert.ok(f.owner.every(row=>row.action==='cs-follow-up'&&/^\/\?tab=crm&section=inquiries&inquiryId=[a-f0-9]{64}$/.test(row.href)));
  assert.equal(after(2.1),0,'같은 단계는 한 번');
  assert.equal(after(20),2);assert.equal(after(24),2);
  const nowIso=new Date(received+24*HOUR).toISOString(),late=f.triage.listOverdue({nowIso});
  assert.equal(late.count,2,'하루 넘긴 미응답(아침 점검이 읽는 목록)');assert.ok(late.items.every(row=>row.source==='solio-app'&&row.dept==='SHIFT'));
  const summary=f.triage.summary({id:'admin'},{nowIso});assert.equal(summary.open,2);assert.equal(summary.departments.SHIFT,2);
  for(const row of f.store.all('websiteInquiries'))f.store.put('websiteInquiries',row.id,{...row,status:'closed',followUpStage:0});
  assert.equal(after(30),0);assert.equal(f.triage.listOverdue({nowIso:new Date(received+30*HOUR).toISOString()}).count,0);
});

test('F09: 이 알림이 생기기 전에 와서 하루가 지난 솔리오 글은 처음 켤 때 한꺼번에 뜨지 않고, 미응답 수에는 그대로 잡힌다',t=>{
  const f=fixture(t);
  for(const n of [1,2,3])f.solio({requestId:requestId(n),text:'지어낸 옛 고장 '+n});
  for(const row of f.store.all('websiteInquiries'))f.store.remove('csTriageMeta',row.id);
  const later=Date.parse(f.now)+30*HOUR;
  assert.equal(f.triage.notifyDue(later),0);assert.equal(f.owner.length,0);
  assert.equal(f.triage.notifyDue(later+HOUR),0);
  assert.equal(f.triage.listOverdue({nowIso:new Date(later).toISOString()}).count,3);
});

test('F09: 솔리오 알림이 실패하면 다시 보내고, 관리자가 글을 지우면 알림 기록도 함께 사라진다',async t=>{
  let ok=false;const f=fixture(t,{inquiryAlert:()=>({ok})});
  f.solio();assert.equal(f.lines.length,1);
  ok=true;f.now=at(0.3);f.triage.notifyDue();f.now=at(0.4);f.triage.notifyDue();assert.equal(f.lines.length,2);
  const row=f.store.all('websiteInquiries')[0];assert.ok(f.meta(row.id).notice.sentAt);
  const {erasure}=await f.website.checkErase({id:'admin'},row.id,{revision:row.revision});
  f.website.erase({id:'admin'},row.id,{revision:row.revision,token:erasure.token});
  assert.equal(f.meta(row.id),null);
});

test('F08 · F09: 실제 회사 서버에서 홈페이지 문의와 솔리오 앱 글이 같은 텔레그램 길로 한 줄씩 간다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-inquiry-alert-http-')),stamp=Date.now(),sent=[];
  const origin='https://company.example.test',issuer=NATIVE_ENTRY_IDENTITY.issuer,sessionId='33333333-3333-4333-8333-333333333333';
  const token='synthetic.'+Buffer.from(JSON.stringify({iss:issuer+'/auth/v1',client_id:NATIVE_ENTRY_IDENTITY.clientId,sub:'44444444-4444-4444-8444-444444444444',session_id:sessionId,
    iat:Math.floor(stamp/1000)-1,exp:Math.floor(stamp/1000)+3600})).toString('base64url')+'.fixture';
  const identityFetch=async()=>Response.json({ok:true,account:{synk_user_id:ACCOUNT,status:'active'},sessions:[{id:sessionId,current:true,revoked:false,product:'platform'}]});
  const created=new Date(stamp-60000).toISOString();
  const app=createCompanyApp({dataDir:directory,messengerDataDir:join(directory,'messenger'),port:0,host:'127.0.0.1',origin,allowTestHost:true,platformUrl:origin+'/platform/',schedule:false,
    workNotificationsEnabled:false,deviceNotificationsEnabled:false,synkIdentityConfig:null,
    synkCustomerIdentityConfig:{issuer,accountApiUrl:issuer+'/functions/v1/synk-account',publishableKey:'sb_publishable_synthetic_fixture',clientId:'customer-browser-fixture',redirectUri:origin+'/api/customer/synk-id/callback'},
    synkCustomerIdentityFetch:identityFetch,synkEntryIdentityFetch:identityFetch,messengerIdentityLinks:[],messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})},
    websiteInquiryReader:{configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:new Date().toISOString()}),
      readPage:async()=>({items:[form(ACADEMY,'직원 교육 비용이 궁금합니다.',{createdAt:created,submittedAt:created})],nextPageToken:null,questionMap:{}}),responseState:async()=>'present'},
    sendCsReceiptMail:()=>({ok:true}),onCsUrgentAlert:event=>{sent.push(event.text);return Promise.resolve({ok:true});}});
  t.after(async()=>{await app.stop();assert.ok(basename(directory).startsWith('synk-inquiry-alert-http-'));await rm(directory,{recursive:true,force:true});});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  const admin=app.store.createUser({name:'합성 관리자',email:'admin@alert.example.test',role:'admin'}),cookie=app.store.mint('session',admin.id,{csrfToken:'synthetic-csrf'},30);
  const post=(path,body)=>fetch(base+path,{method:'POST',headers:{Cookie:'synk_company_session='+cookie,Origin:origin,'X-CSRF-Token':'synthetic-csrf','Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post('/api/website-inquiries/configure',{enabled:true,revision:0})).status,200);
  assert.equal((await post('/api/website-inquiries/collect',{})).status,200);
  assert.deepEqual(sent.map(text=>text.split('\n')[0]),['[SYNK 문의] 한국어와 AI 교육 비용 문의가 왔어요.']);
  const feedback=()=>fetch(base+SOLIO_FEEDBACK_PATH,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({requestId:requestId(1),kind:'bug',text:'지어낸 고장 글',appVersion:'0.5.23'})});
  const [first,again]=[await feedback(),await feedback()];
  assert.deepEqual([first.status,again.status],[200,200]);
  assert.deepEqual(sent.slice(1),['[SYNK 솔리오] 앱에서 고장 신고가 왔어요.\n확인: '+crmInquiryHref(origin,solioFeedbackRowId(ACCOUNT,requestId(1)))]);
});
