import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {createServer} from 'node:http';
import {Worker} from 'node:worker_threads';
import {Store} from './store.mjs';
import {FIXED_RECEIPT_TEMPLATES,FAQ_DRAFTS,buildFixedReceipt,dispatchFixedReceipt,classifyCsTriage,inferDepartment,formatUrgentTelegramAlert,buildWebsiteTriageEvent,createCsTriageService} from './cs-triage.mjs';
import {createCustomerHandoffService,canonicalSnapshotHash} from './customer-handoff.mjs';
import {createCompanyApp} from './server.mjs';

const EMAIL='private-customer@example.test',NAME='합성고객이름',MESSAGE_SECRET='SECRET-ORIGINAL-TEXT';
function storeFixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-cs-triage-')),store=new Store(directory);
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  let time='2026-12-07T01:00:00.000Z';
  return {store,clock:()=>time,set time(value){time=value;},advanceHours:h=>time=new Date(Date.parse(time)+h*3600000).toISOString()};
}
const rawDocuments=store=>store.db.prepare('SELECT body FROM documents').all().map(row=>row.body).join('\n');

// ---------- 0단계 고정 접수 확인 ----------
test('0단계: 고정 접수 문구 3개 언어가 확정 원문과 글자 그대로 같고 접수 번호와 KST 시각만 채운다',()=>{
  const at='2026-12-07T01:05:00.000Z';
  const expected={
    ko:['[SYNK] 문의가 정상 접수되었습니다 (접수번호: CS-TEST-1)','안녕하세요, SYNK입니다.\n문의가 정상적으로 접수되었습니다.\n\n접수번호: CS-TEST-1\n접수시각: 2026-12-07 10:05 (KST)\n응대 안내: 평일 오전 10시부터 오후 7시 사이에 순차 확인 후 답변드립니다.\n\n접수하신 문의의 확인 및 삭제 요청은 아래 경로에서 진행하실 수 있습니다.\nhttps://synk.im/data-deletion/'],
    en:['[SYNK] Your inquiry has been received (Ref: CS-TEST-1)','Hello from SYNK.\nYour inquiry has been received.\n\nReference number: CS-TEST-1\nReceived at: 2026-12-07 10:05 (KST)\nResponse hours: Weekdays 10:00-19:00 KST. Our team will review your inquiry and follow up.\n\nTo check or request deletion of your inquiry data, please visit:\nhttps://synk.im/data-deletion/'],
    mn:['[SYNK] Таны хүсэлт амжилттай бүртгэгдлээ (Дугаар: CS-TEST-1)','Сайн байна уу, SYNK байна.\nТаны хүсэлт амжилттай бүртгэгдлээ.\n\nБүртгэлийн дугаар: CS-TEST-1\nБүртгэсэн цаг: 2026-12-07 10:05 (KST)\nХариу өгөх цаг: Ажлын өдрүүдэд 10:00-19:00 (KST) дарааллаар шалгаж хариу өгнө.\n\nБүртгүүлсэн мэдээллээ шалгах эсвэл устгуулах бол доорх хаягаар хандана уу.\nhttps://synk.im/data-deletion/'],
  };
  for(const [locale,[subject,body]]of Object.entries(expected)){
    const receipt=buildFixedReceipt({receiptNo:'CS-TEST-1',receivedAt:at,locale});
    assert.equal(receipt.subject,subject);assert.equal(receipt.body,body);
    assert.equal(receipt.fixedTemplateVersion,'cs-receipt-v1');assert.equal(receipt.receivedAtKst,'2026-12-07 10:05');assert.equal(receipt.locale,locale);
  }
  assert.equal(buildFixedReceipt({receiptNo:'CS-TEST-1',receivedAt:at,locale:'fr'}).locale,'ko','미지원 언어는 한국어로 돌아간다');
  assert.equal(Object.isFrozen(FIXED_RECEIPT_TEMPLATES.ko),true);
  assert.deepEqual(Object.keys(buildFixedReceipt({receiptNo:'CS-TEST-1',receivedAt:at})).sort(),['body','fixedTemplateVersion','locale','receiptNo','receivedAtKst','subject']);
});

test('0단계: 같은 멱등 키로는 한 번만 보내고 메일 실패 · 메일 없음도 접수를 막지 않으며 받는 주소를 저장하지 않는다',async t=>{
  const f=storeFixture(t),sent=[];
  const sendMail=mail=>{sent.push(mail);return {ok:true};};
  const first=dispatchFixedReceipt({store:f.store,inquiryId:'inq-1',receiptNo:'CS-1',receivedAt:f.clock(),idempotencyKey:'key-1',sendMail,recipientEmail:EMAIL,clock:f.clock});
  const again=dispatchFixedReceipt({store:f.store,inquiryId:'inq-1',receiptNo:'CS-1',receivedAt:f.clock(),idempotencyKey:'key-1',sendMail,recipientEmail:EMAIL,clock:f.clock});
  assert.equal(first.duplicate,false);assert.equal(first.record.mailStatus,'sent');
  assert.equal(again.duplicate,true);assert.equal(sent.length,1,'중복 발송 0건');
  assert.equal(sent[0].to,EMAIL);assert.equal(sent[0].subject,first.receipt.subject);
  assert.equal(again.receipt.body,first.receipt.body);
  const failed=dispatchFixedReceipt({store:f.store,inquiryId:'inq-2',receiptNo:'CS-2',receivedAt:f.clock(),idempotencyKey:'key-2',sendMail:()=>{throw new Error('smtp down');},recipientEmail:EMAIL,clock:f.clock});
  assert.equal(failed.record.mailStatus,'failed');
  const asyncFailed=dispatchFixedReceipt({store:f.store,inquiryId:'inq-4',receiptNo:'CS-4',receivedAt:f.clock(),idempotencyKey:'key-4',sendMail:async()=>{throw new Error('later');},recipientEmail:EMAIL,clock:f.clock});
  assert.equal(asyncFailed.record.mailStatus,'queued');await new Promise(r=>setImmediate(r));
  assert.equal(f.store.all('csReceiptDispatches').find(row=>row.inquiryId==='inq-4').mailStatus,'failed');
  const templateOnly=dispatchFixedReceipt({store:f.store,inquiryId:'inq-3',receiptNo:'CS-3',receivedAt:f.clock(),idempotencyKey:'key-3',clock:f.clock});
  assert.equal(templateOnly.record.mailStatus,'template_only');
  assert.ok(!rawDocuments(f.store).includes(EMAIL),'받는 주소는 원장에 남지 않는다');
});

// ---------- 1단계 3갈래 분류 ----------
test('1단계: 긴급 4대 사유가 FAQ보다 먼저 잡히고 2시간 SLA와 텔레그램 대상이 된다',()=>{
  const createdAt='2026-12-07T01:00:00.000Z';
  const cases=[
    ['결제가 두 번 됐어요. 환불 부탁드립니다','payment_refund'],
    ['I need a refund for a double charge','payment_refund'],
    ['솔리오 앱이 접속 불가 상태예요','outage'],
    ['The service down since morning, cannot login','outage'],
    ['제 개인정보를 삭제해 주세요','privacy_rights'],
    ['Please delete my data (GDPR)','privacy_rights'],
    ['기업 워크숍 의뢰 드립니다. 견적 요청합니다','paid_request'],
    ['We have a quote request for enterprise training','paid_request'],
  ];
  for(const [message,reason]of cases){
    const triage=classifyCsTriage({message,createdAt});
    assert.equal(triage.tier,'urgent',message);assert.ok(triage.urgentReasons.includes(reason),message+' → '+triage.urgentReasons);
    assert.equal(triage.slaHours,2);assert.equal(triage.slaDueAt,'2026-12-07T03:00:00.000Z');assert.equal(triage.shouldNotifyTelegram,true);assert.equal(triage.draftOnly,true);
  }
  assert.deepEqual(classifyCsTriage({message:'아무 내용',confirmedPrivacy:true,createdAt}).urgentReasons,['privacy_rights']);
  // 긴급 최우선: FAQ 낱말(출시일)과 결제 오류가 함께 있으면 긴급이다.
  const both=classifyCsTriage({message:'출시일이 궁금한데 사전예약 결제 오류가 났어요',createdAt});
  assert.equal(both.tier,'urgent');assert.equal(both.faqId,null);
  // 500만원 같은 금액은 장애로 보지 않는다.
  assert.equal(classifyCsTriage({message:'예산은 500만원 정도 생각하고 있어요',createdAt}).tier,'normal');
  assert.equal(classifyCsTriage({message:'화면에 500 에러가 떠요',createdAt}).urgentReasons[0],'outage');
});

test('1단계: FAQ 5종은 확정 답변 초안만 만들고(외부 발송 없음) 일반은 부서 초안과 24시간 SLA를 받는다',()=>{
  const createdAt='2026-12-07T01:00:00.000Z';
  const faq=[
    ['교육 앱 출시일이 언제인가요?','faq_launch_schedule'],
    ['솔리오 설치하는데 윈도우 보호 화면이 떠요','faq_solio_install'],
    ['광고 가격이 궁금합니다','faq_ad_pricing'],
    ['영상 하나 만들면 얼마인가요?','faq_ad_pricing'],
    ['유학 비용과 수속비가 궁금해요','faq_study_fee'],
    ['AI 강의 커리큘럼을 알고 싶어요','faq_ai_training'],
  ];
  for(const [message,id]of faq){
    const triage=classifyCsTriage({message,createdAt});
    assert.equal(triage.tier,'faq',message);assert.equal(triage.faqId,id);assert.equal(triage.draft,FAQ_DRAFTS[id]);assert.equal(triage.draftOnly,true);
    assert.equal(triage.shouldNotifyTelegram,false);assert.equal(triage.slaHours,24);assert.equal(triage.slaDueAt,'2026-12-08T01:00:00.000Z');
  }
  assert.equal(FAQ_DRAFTS.faq_launch_schedule,'SYNK 교육 앱과 유학·취업 전용 SYNK PATH는 2027년 2월 정식 출시를 목표로 준비 중입니다. 사전예약은 교육 앱(https://synk.im/reserve/)과 유학·취업 전용(https://synk.im/reserve/path/)에서 무료로 신청하실 수 있습니다.');
  const normal=classifyCsTriage({message:'협업 가능한지 여쭤봅니다',category:'artist',createdAt});
  assert.equal(normal.tier,'normal');assert.equal(normal.dept,'ARTIST');assert.equal(normal.slaHours,24);assert.equal(normal.slaDueAt,'2026-12-08T01:00:00.000Z');
  assert.equal(normal.shouldNotifyTelegram,false);assert.equal(normal.draftOnly,true);assert.ok(normal.draft.length>0);
  assert.deepEqual(classifyCsTriage({message:'결제 환불',isTest:true}),{tier:'ignored',dept:'ALL',urgentReasons:[],faqId:null,slaHours:null,slaDueAt:null,shouldNotifyTelegram:false,draft:''});
});

test('1단계: 가게 한 장에 적힌 환불 규정, 견적 받는 법, 가격은 그 가게의 이야기라 긴급이나 FAQ로 읽지 않는다',()=>{
  const sheet=lines=>'[오늘 세 가지]\n가게 이름: 시험 가게\n'+lines+'\n들어온 곳: sheet · 화면 언어 한국어 · 한국어로 답장',form={type:'SHIFT · AI 업무 자동화',category:'shift-automation'};
  for(const lines of ['운영 조건: 이틀 전 저녁 6시 마감, 사흘 전까지 환불','손님의 걱정: 접속이 안 될까 봐, 결제 오류','값: 얼마인지는 견적 요청 뒤 알려 드림\n파는 것: 영상 제작, 사진 촬영','운영 조건: 예약 때 받은 연락처는 한 달 뒤 삭제합니다','파는 것: 한국 유학 상담, TOPIK 수업, 유학 비용 안내']){
    const triage=classifyCsTriage({message:sheet(lines),...form});
    assert.equal(triage.tier,'normal',lines);assert.deepEqual(triage.urgentReasons,[],lines);assert.equal(triage.faqId,null,lines);assert.equal(triage.shouldNotifyTelegram,false,lines);assert.equal(triage.dept,'SHIFT',lines);
    // 표시가 없으면 지금까지처럼 읽는다
    if(/환불|결제|견적/.test(lines))assert.equal(classifyCsTriage({message:lines,...form}).tier,'urgent',lines);
  }
  assert.deepEqual(classifyCsTriage({message:sheet('운영 조건: 답장을 보낸 뒤 제 이메일은 지워 주세요'),...form}).urgentReasons,['privacy_rights']);
  assert.deepEqual(classifyCsTriage({message:sheet('파는 것: 케이크'),...form,confirmedPrivacy:true}).urgentReasons,['privacy_rights']);
});

test('1단계: 6부서 매핑은 분류 칸의 영문 키와 원문 낱말을 따른다',()=>{
  const cases=[
    [{category:'artist'},'ARTIST'],[{message:'버추얼 아이돌 협업'},'ARTIST'],[{message:'몽글 굿즈 문의'},'ARTIST'],
    [{category:'contents'},'CONTENTS'],[{message:'웹드라마 제작 협업'},'CONTENTS'],
    [{category:'lab'},'ACADEMY'],[{category:'shift-lecture'},'ACADEMY'],[{type:'SHIFT · 학교·기업·기관 AI 강의'},'ACADEMY'],[{message:'TOPIK 준비'},'ACADEMY'],
    [{category:'path-career'},'LIFE'],[{message:'한국 유학 상담'},'LIFE'],
    [{category:'pulse'},'MARKETING'],[{message:'브랜딩 영상'},'MARKETING'],
    [{category:'shift-automation'},'SHIFT'],[{source:'solio-app'},'SHIFT'],[{message:'모티프 사용법'},'SHIFT'],
    [{message:'안녕하세요'},'ALL'],[{message:'my life is busy'},'ALL'],
  ];
  for(const [input,dept]of cases)assert.equal(inferDepartment(input),dept,JSON.stringify(input));
});

test('긴급 텔레그램 경보와 작업실 알림에는 고객 이름 · 이메일 · 전화 · 원문이 없다',async t=>{
  const f=storeFixture(t),alerts=[],owner=[];
  const text=formatUrgentTelegramAlert({receiptNo:'CS-261207-ABC123',urgentReasons:['payment_refund','outage'],dept:'SHIFT',receivedAt:'2026-12-07T01:00:00Z',origin:'https://workspace.example.test',inquiryId:'web-a b'});
  assert.equal(text,'[SYNK 긴급 CS] 접수번호 CS-261207-ABC123\n구분: 결제 또는 환불, 서비스 장애 (SHIFT)\n접수: 2026-12-07 10:00 KST\n확인: https://workspace.example.test/?tab=crm&section=inquiries&inquiryId=web-a%20b');
  const service=createCsTriageService({store:f.store,origin:'https://workspace.example.test',clock:f.clock,ownerAlerts:{record:row=>owner.push(row)},
    onUrgentAlert:event=>{alerts.push(event);throw new Error('telegram down');}});
  const message=`${NAME} 입니다. 010-1234-5678 / ${EMAIL} 결제 환불 요청 ${MESSAGE_SECRET}`;
  const result=service.onInquiryReceived({inquiryId:'web-1',source:'website-inquiry',message,createdAt:f.clock(),recipientEmail:EMAIL});
  assert.equal(result.urgentAlerted,true);assert.equal(result.triage.tier,'urgent');
  assert.equal(alerts.length,1);assert.equal(owner.length,1);assert.equal(owner[0].action,'cs-urgent');
  for(const value of [JSON.stringify(alerts),JSON.stringify(owner),rawDocuments(f.store),JSON.stringify(result)])
    for(const secret of [EMAIL,NAME,'010-1234-5678',MESSAGE_SECRET])assert.ok(!value.includes(secret),secret);
  // 텔레그램만 실패했으므로 다음 재호출에서 텔레그램만 다시 보내고, 성공한 작업실 알림은 다시 적지 않는다.
  const again=service.onInquiryReceived({inquiryId:'web-1',source:'website-inquiry',message,createdAt:f.clock(),recipientEmail:EMAIL});
  assert.equal(again.urgentAlerted,true);assert.equal(alerts.length,2,'실패한 텔레그램만 다시');assert.equal(owner.length,1,'작업실 알림은 한 번만');
  assert.equal(again.receipt.duplicate,true);
  const meta=f.store.get('csTriageMeta','web-1');assert.ok(meta.ownerAlertNotifiedAt);assert.equal(meta.telegramNotifiedAt,null);assert.equal(meta.urgentNotifiedAt,null);
});

// ---------- 2단계 24시간 미응답 ----------
test('2단계: listOverdue는 기한 넘긴 미응답만 오래된 순으로, 고객 정보 없이 돌려준다',async t=>{
  const f=storeFixture(t),service=createCsTriageService({store:f.store,origin:'https://workspace.example.test',clock:f.clock});
  const put=(id,createdAt,status='open')=>f.store.put('socialInbox',id,{id,source:'website-inquiry',status,createdAt,text:'홈페이지 문의'});
  put('web-old','2026-12-05T00:00:00.000Z');put('web-new','2026-12-06T12:00:00.000Z');put('web-done','2026-12-01T00:00:00.000Z','done');
  f.store.put('socialInbox','dm-1',{id:'dm-1',source:'instagram',status:'open',createdAt:'2026-12-01T00:00:00.000Z'});
  service.onInquiryReceived({inquiryId:'web-urgent',source:'website-inquiry',message:'로그인 불가',createdAt:'2026-12-06T22:00:00.000Z'});
  put('web-urgent','2026-12-06T22:00:00.000Z');
  f.store.put('websiteInquiries','form-1',{id:'form-1',status:'new',classification:{category:'lab',isTest:false},payload:f.store.encrypt({email:EMAIL,message:MESSAGE_SECRET,type:'LAB · 한국어 교육',createdAt:'2026-12-04T00:00:00.000Z'}),importedAt:'2026-12-04T00:01:00.000Z'});
  f.store.put('websiteInquiries','form-test',{id:'form-test',status:'new',classification:{category:'test',isTest:true},payload:f.store.encrypt({email:EMAIL,message:'x',createdAt:'2026-12-01T00:00:00.000Z'})});
  f.store.put('websiteInquiries','form-replied',{id:'form-replied',status:'replied',classification:{category:'lab'},payload:f.store.encrypt({email:EMAIL,message:'x',createdAt:'2026-12-01T00:00:00.000Z'})});
  const result=service.listOverdue({nowIso:'2026-12-07T01:00:00.000Z'});
  // 접수 3시간 된 긴급 건은 2시간 응대 목표는 넘겼어도 24시간 미응답 승격 목록에는 없다(summary.urgentSlaBreached로 따로 센다).
  assert.deepEqual(result.items.map(row=>row.id),['form-1','web-old']);
  assert.equal(result.count,2);
  assert.equal(result.items[0].overdueHours,49);assert.equal(result.items[0].href,'https://workspace.example.test/?tab=crm&section=inquiries&inquiryId=form-1');
  assert.deepEqual(Object.keys(result.items[0]).sort(),['createdAt','dept','escalationDueAt','href','id','overdueHours','slaDueAt','source','tier','urgentReasons']);
  const later=service.listOverdue({nowIso:'2026-12-08T01:00:00.000Z'}),urgent=later.items.find(row=>row.id==='web-urgent');
  assert.equal(urgent.tier,'urgent');assert.equal(urgent.slaDueAt,'2026-12-07T00:00:00.000Z');assert.equal(urgent.escalationDueAt,'2026-12-07T22:00:00.000Z');assert.equal(urgent.overdueHours,3);
  assert.ok(!JSON.stringify(result).includes(EMAIL)&&!JSON.stringify(result).includes(MESSAGE_SECRET));
  const admin=f.store.createUser({email:'admin@cs.example.test',name:'admin',role:'admin'}),member=f.store.createUser({email:'member@cs.example.test',name:'member',role:'member'});
  assert.throws(()=>service.summary(member),{status:403});assert.throws(()=>service.summary(null),{status:401});
  const summary=service.summary(admin,{nowIso:'2026-12-07T01:00:00.000Z'});
  assert.equal(summary.open,4);assert.equal(summary.tiers.urgent,1);assert.equal(summary.tiers.normal,3);assert.equal(summary.departments.ACADEMY,1);assert.equal(summary.overdue.count,2);
  assert.equal(summary.urgentSlaBreached,1);
});

// ---------- 동의 핸드오프 ----------
function handoffFixture(t){
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock});
  const input=(extra={})=>({sourceService:'studio-fit',targetService:'marketing',purpose:'quote-prefill',locale:'ko',allowedFields:['industry','goal','budget.range'],
    payload:{industry:'카페',goal:'15초 광고',budget:{range:'30-60',note:'내부 메모'},email:EMAIL},consentAccepted:true,consentVersion:'handoff-v1',idempotencyKey:'idem-key-0001',...extra});
  return {...f,service,input};
}
test('핸드오프: 생성 → 미리보기 → 1회 소비 → 재소비 409, 동의한 칸만 암호화해 넘긴다',t=>{
  const f=handoffFixture(t),ctx={client:'c1'};
  const filtered={industry:'카페',goal:'15초 광고',budget:{range:'30-60'}};
  const created=f.service.create(f.input({snapshotHash:canonicalSnapshotHash(filtered).toUpperCase()}),ctx);
  assert.equal(created.duplicate,false);assert.match(created.handoffCode,/^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);assert.match(created.withdrawToken,/^[a-f0-9]{64}$/);
  assert.equal(created.snapshotHash,canonicalSnapshotHash(filtered));
  const raw=rawDocuments(f.store);assert.ok(!raw.includes('카페')&&!raw.includes(EMAIL)&&!raw.includes('내부 메모'),'원문은 암호화돼 있다');
  const ledger=f.store.all('customerConsentLedger');assert.equal(ledger.length,1);assert.equal(ledger[0].status,'active');assert.equal(ledger[0].withdrawnAt,null);
  const duplicate=f.service.create(f.input(),ctx);assert.equal(duplicate.duplicate,true);assert.equal(duplicate.handoffCode,created.handoffCode);
  assert.throws(()=>f.service.create(f.input({purpose:'inquiry-prefill'}),ctx),{status:409,code:'HANDOFF_IDEMPOTENCY_CONFLICT'});
  const preview=f.service.preview({handoffCode:created.handoffCode},ctx);
  assert.deepEqual(Object.keys(preview).sort(),['allowedFields','consentVersion','expiresAt','locale','minorSafeTrack','ok','purpose','sourceService','status','targetService']);
  assert.equal(preview.status,'active');
  assert.throws(()=>f.service.redeem({handoffCode:created.handoffCode,targetService:'academy'},ctx),{status:403,code:'HANDOFF_TARGET_MISMATCH'});
  const redeemed=f.service.redeem({handoffCode:created.handoffCode,targetService:'marketing'},ctx);
  assert.deepEqual(redeemed.payload,filtered);assert.equal(redeemed.status,'consumed');
  assert.throws(()=>f.service.redeem({handoffCode:created.handoffCode,targetService:'marketing'},ctx),{status:409,code:'HANDOFF_ALREADY_CONSUMED'});
  assert.equal(f.service.preview({handoffCode:created.handoffCode},ctx).status,'consumed');
  assert.throws(()=>f.service.redeem({handoffCode:'SYNK-AAAA-AAAA',targetService:'marketing'},ctx),{status:404,code:'HANDOFF_NOT_FOUND'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-key-0002',snapshotHash:'0'.repeat(64)}),ctx),{status:400,code:'SNAPSHOT_HASH_MISMATCH'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-key-0003',consentAccepted:false}),ctx),{status:400,code:'CONSENT_REQUIRED'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-key-0004',consentVersion:undefined}),ctx),{status:400,code:'CONSENT_REQUIRED'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'short'}),ctx),{status:400});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-key-0005',expiresAt:new Date(Date.parse(f.clock())+60000).toISOString()}),ctx),{status:400});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-key-0006',expiresAt:new Date(Date.parse(f.clock())+31*86400000).toISOString()}),ctx),{status:400});
});

test('핸드오프: 만료는 410, 철회는 410이고 철회 즉시 원문을 지우고 장부에 묘비를 남긴다',t=>{
  const f=handoffFixture(t),ctx={client:'c2'};
  const expiring=f.service.create(f.input({idempotencyKey:'idem-expire-01',expiresAt:new Date(Date.parse(f.clock())+10*60000).toISOString()}),ctx);
  f.advanceHours(1);
  assert.equal(f.service.preview({handoffCode:expiring.handoffCode},ctx).status,'expired');
  assert.throws(()=>f.service.redeem({handoffCode:expiring.handoffCode,targetService:'marketing'},ctx),{status:410,code:'HANDOFF_EXPIRED'});
  const live=f.service.create(f.input({idempotencyKey:'idem-withdraw-01',customerKey:'customer-key-01'}),ctx);
  const sibling=f.service.create(f.input({idempotencyKey:'idem-withdraw-02',customerKey:'customer-key-01'}),ctx);
  assert.throws(()=>f.service.withdraw({handoffCode:live.handoffCode,withdrawToken:'0'.repeat(64)},ctx),{status:403});
  const withdrawn=f.service.withdraw({handoffCode:live.handoffCode,withdrawToken:live.withdrawToken},ctx);
  assert.equal(withdrawn.withdrawn,true);
  const row=f.store.all('customerHandoffs').find(item=>item.handoffCode===live.handoffCode);
  assert.equal(row.encryptedPayload,null);assert.equal(row.status,'withdrawn');assert.ok(row.withdrawnAt);
  const ledger=f.store.get('customerConsentLedger',live.consentId);assert.equal(ledger.status,'withdrawn');assert.equal(ledger.withdrawReason,'customer');
  assert.throws(()=>f.service.redeem({handoffCode:live.handoffCode,targetService:'marketing'},ctx),{status:410,code:'CONSENT_WITHDRAWN'});
  // 공개 요청의 고객 값은 확인되지 않았으므로 공개 철회는 그 코드 한 건만 지운다(같은 값을 가진 다른 코드는 그대로).
  assert.equal(f.service.preview({handoffCode:sibling.handoffCode},ctx).status,'active');
  assert.equal(f.store.db.prepare('PRAGMA secure_delete').get().secure_delete,1);
  assert.equal(f.service.withdraw({handoffCode:live.handoffCode,withdrawToken:live.withdrawToken},ctx).already,true);
  const admin=f.store.createUser({email:'admin@handoff.example.test',name:'admin',role:'admin'}),member=f.store.createUser({email:'m@handoff.example.test',name:'m',role:'member'});
  assert.throws(()=>f.service.listLedger(member),{status:403});
  const other=f.service.create(f.input({idempotencyKey:'idem-staff-001'}),ctx);
  const staff=f.service.withdrawByStaff(admin,other.consentId,'고객 전화 요청');assert.equal(staff.withdrawn,true);
  const list=f.service.listLedger(admin);
  assert.equal(list.counts.total,4);assert.equal(list.counts.withdrawn,2);assert.equal(list.counts.expired,1);assert.equal(list.counts.active,1);
  assert.ok(!JSON.stringify(list).includes('카페')&&!JSON.stringify(list).includes(EMAIL)&&!JSON.stringify(list).includes('customer-key-01'));
});

test('T2 경계: 라이프 출처나 여권 · 비자 · 체류 낌새는 SHIFT · 솔리오로 403이고 아무것도 쓰지 않는다',t=>{
  const f=handoffFixture(t),ctx={client:'c3'};let n=0;
  const attempt=extra=>assert.throws(()=>f.service.create(f.input({targetService:'shift',purpose:'solio-setup',idempotencyKey:'idem-t2-'+String(++n).padStart(4,'0'),...extra}),ctx),{status:403,code:'T2_BOUNDARY_BLOCKED'});
  attempt({sourceService:'life'});
  attempt({sourceService:'study-cost-check',targetService:'solio'});
  attempt({allowedFields:['industry','passportNo'],payload:{industry:'x',passportNo:'M123'}});
  attempt({payload:{industry:'x',docs:{visa_type:'D-2'}}});
  attempt({payload:{industry:'외국인등록증 사본 있음'}});
  attempt({targetService:'solio',payload:{goal:'체류자격 변경'}});
  assert.equal(f.store.count('customerHandoffs'),0);assert.equal(f.store.count('customerConsentLedger'),0);
  // 같은 내용이라도 SHIFT가 아닌 대상은 경계 밖이다.
  assert.equal(f.service.create(f.input({sourceService:'life',targetService:'life',purpose:'diagnosis-handoff',idempotencyKey:'idem-t2-life'}),ctx).duplicate,false);
});

test('미성년자 안전 트랙: 연락처 · 광고 · 민감 항목은 400으로 막는다',t=>{
  const f=handoffFixture(t),ctx={client:'c4'};
  for(const [field,payload]of [['email',{email:EMAIL}],['phone',{phone:'010'}],['marketingOptIn',{marketingOptIn:true}],['adTracking',{adTracking:true}],['birthDate',{birthDate:'2012-01-01'}]])
    assert.throws(()=>f.service.create(f.input({minorSafeTrack:true,allowedFields:['industry',field],payload:{industry:'x',...payload},idempotencyKey:'idem-minor-'+field.slice(0,6)}),ctx),{status:400,code:'MINOR_SAFE_FIELD_BLOCKED'});
  assert.throws(()=>f.service.create(f.input({minorSafeTrack:true,allowedFields:['industry'],payload:{industry:'x',contact:{phone:'1'}},idempotencyKey:'idem-minor-nest'}),ctx),{status:400,code:'MINOR_SAFE_FIELD_BLOCKED'});
  const ok=f.service.create(f.input({minorSafeTrack:true,allowedFields:['industry'],payload:{industry:'x'},idempotencyKey:'idem-minor-okay'}),ctx);
  assert.equal(ok.minorSafeTrack,true);
});

test('핸드오프 레이트 리밋: 같은 출처는 분당 30회',t=>{
  const f=handoffFixture(t),ctx={client:'flood'};
  for(let i=0;i<30;i++)assert.throws(()=>f.service.preview({handoffCode:'SYNK-AAAA-AAAA'},ctx),{status:404});
  assert.throws(()=>f.service.preview({handoffCode:'SYNK-AAAA-AAAA'},ctx),{status:429});
  f.advanceHours(0.02);
  assert.throws(()=>f.service.preview({handoffCode:'SYNK-AAAA-AAAA'},ctx),{status:404});
});

// ---------- HTTP 전체 흐름 ----------
const SITE='https://site.example.test',OVERDUE_TOKEN='synthetic-overdue-token-0123456789';
async function httpFixture(t){
  const root=await mkdtemp(join(tmpdir(),'synk-cs-http-'));
  let time='2026-12-07T01:00:00.000Z';
  const alerts=[],mails=[];
  const app=createCompanyApp({dataDir:root,port:0,allowTestHost:true,schedule:false,clock:()=>time,websiteInquiryReader:{configured:()=>false},
    onCsUrgentAlert:event=>alerts.push(event),sendCsReceiptMail:mail=>{mails.push(mail);return {ok:true};},csOverdueToken:OVERDUE_TOKEN});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(root)),resolve(tmpdir()));await rm(root,{recursive:true,force:true});});
  const admin=app.store.createUser({name:'합성 관리자',email:'admin@cs-http.example.test',role:'admin'});
  const member=app.store.createUser({name:'합성 멤버',email:'member@cs-http.example.test',role:'member'});
  const tokens={admin:app.store.mint('session',admin.id,{csrfToken:'synthetic-csrf'},30),member:app.store.mint('session',member.id,{csrfToken:'synthetic-csrf'},30)};
  app.store.put('settings','workspaceOwner',{userId:admin.id});
  app.store.put('channels','general',{id:'general',active:true,platform:'instagram',ownerIds:[admin.id]});
  app.socialTracking.configure(admin,{enabled:true,allowedOrigins:[SITE]});
  app.socialInquiries.configure(admin,{revision:0,enabled:true,channelId:'general'});
  const publicPost=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{Origin:SITE,'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
    .then(async response=>({status:response.status,data:await response.json(),headers:response.headers}));
  const staff=(path,{user='admin',body,headers={}}={})=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(user?{Cookie:'synk_company_session='+tokens[user]}:{}),
    ...(body===undefined?{}:{Origin:app.origin,'X-CSRF-Token':'synthetic-csrf','Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})})
    .then(async response=>({status:response.status,data:await response.json()}));
  return {app,base,alerts,mails,publicPost,staff,set time(value){time=value;}};
}

test('HTTP: 문의 접수 → 0단계 고정 문구 + 긴급 알림 → 핸드오프 → 소비 → 철회 → 관리자 요약 · 미응답 · 장부',async t=>{
  const f=await httpFixture(t);
  const submitted=await f.publicPost('/social-inquiry/submit',{requestId:'12345678-1234-4234-8234-123456789012',name:NAME,email:EMAIL,
    message:`결제 오류로 환불 부탁드립니다 ${MESSAGE_SECRET}`,consent:true,website:'',locale:'en',type:'SHIFT · 솔리오·모티프·AI 도구'});
  assert.equal(submitted.status,200);
  assert.equal(submitted.data.accepted,true);
  assert.equal(submitted.data.fixedReceipt.fixedTemplateVersion,'cs-receipt-v1');assert.equal(submitted.data.fixedReceipt.locale,'en');
  assert.match(submitted.data.fixedReceipt.subject,/^\[SYNK\] Your inquiry has been received \(Ref: CS-261207-[0-9A-F]{6}\)$/);
  assert.deepEqual(submitted.data.triage,{tier:'urgent',dept:'SHIFT',slaDueAt:'2026-12-07T03:00:00.000Z'});
  assert.equal(f.mails.length,1);assert.equal(f.mails[0].to,EMAIL);
  assert.equal(f.alerts.length,1);assert.match(f.alerts[0].text,/^\[SYNK 긴급 CS\] 접수번호 CS-261207-/);
  for(const secret of [EMAIL,NAME,MESSAGE_SECRET])assert.ok(!f.alerts[0].text.includes(secret)&&!JSON.stringify(submitted.data).includes(secret));
  assert.equal(f.app.store.all('ownerAlerts').filter(row=>row.action==='cs-urgent').length,1);
  // 같은 접수를 다시 보내도 메일 · 알림은 늘지 않고 같은 고정 문구를 돌려준다.
  const retry=await f.publicPost('/social-inquiry/submit',{requestId:'12345678-1234-4234-8234-123456789012',name:NAME,email:EMAIL,
    message:`결제 오류로 환불 부탁드립니다 ${MESSAGE_SECRET}`,consent:true,website:'',locale:'en',type:'SHIFT · 솔리오·모티프·AI 도구'});
  assert.equal(retry.data.duplicate,true);assert.equal(retry.data.fixedReceipt.subject,submitted.data.fixedReceipt.subject);
  assert.equal(f.mails.length,1);assert.equal(f.alerts.length,1);

  // 공개 핸드오프
  const options=await fetch(f.base+'/api/public/handoff',{method:'OPTIONS',headers:{Origin:SITE}});assert.equal(options.status,204);
  assert.equal((await f.publicPost('/api/public/handoff',{},{Origin:'https://evil.example.test'})).status,403);
  assert.equal((await fetch(f.base+'/api/public/handoff',{method:'POST',headers:{Origin:SITE,'Content-Type':'text/plain'},body:'{}'})).status,415);
  assert.equal((await f.publicPost('/api/public/handoff?demo=1',{})).status,403);
  const input={sourceService:'boss-diagnosis',targetService:'marketing',purpose:'quote-prefill',allowedFields:['industry','goal'],payload:{industry:'카페',goal:'매장 홍보',email:EMAIL},
    consentAccepted:true,consentVersion:'handoff-v1',idempotencyKey:'http-idem-0001'};
  const created=await f.publicPost('/api/public/handoff',input);
  assert.equal(created.status,201);assert.equal(created.headers.get('access-control-allow-origin'),SITE);
  assert.equal((await f.publicPost('/api/public/handoff',input)).status,200);
  const blocked=await f.publicPost('/api/public/handoff',{...input,sourceService:'life',targetService:'solio',purpose:'solio-setup',idempotencyKey:'http-idem-0002'});
  assert.equal(blocked.status,403);assert.equal(blocked.data.code,'T2_BOUNDARY_BLOCKED');
  const preview=await f.publicPost('/api/public/handoff/preview',{handoffCode:created.data.handoffCode});
  assert.equal(preview.status,200);assert.equal(preview.data.status,'active');assert.ok(!JSON.stringify(preview.data).includes('카페'));
  const redeemed=await f.publicPost('/api/public/handoff/redeem',{handoffCode:created.data.handoffCode,targetService:'marketing'});
  assert.equal(redeemed.status,200);assert.deepEqual(redeemed.data.payload,{industry:'카페',goal:'매장 홍보'});
  const again=await f.publicPost('/api/public/handoff/redeem',{handoffCode:created.data.handoffCode,targetService:'marketing'});assert.equal(again.status,409);assert.equal(again.data.code,'HANDOFF_ALREADY_CONSUMED');
  const second=await f.publicPost('/api/public/handoff',{...input,idempotencyKey:'http-idem-0003'});
  const withdrawn=await f.publicPost('/api/public/handoff/withdraw',{handoffCode:second.data.handoffCode,withdrawToken:second.data.withdrawToken});
  assert.equal(withdrawn.status,200);assert.equal(withdrawn.data.withdrawn,true);
  const gone=await f.publicPost('/api/public/handoff/redeem',{handoffCode:second.data.handoffCode,targetService:'marketing'});assert.equal(gone.status,410);assert.equal(gone.data.code,'CONSENT_WITHDRAWN');

  // 관리자 요약 · 장부
  assert.equal((await f.staff('/api/cs-triage/summary',{user:'member'})).status,403);
  assert.equal((await f.staff('/api/cs-triage/summary',{user:null})).status,401);
  const summary=await f.staff('/api/cs-triage/summary');
  assert.equal(summary.status,200);assert.equal(summary.data.open,1);assert.equal(summary.data.tiers.urgent,1);assert.equal(summary.data.departments.SHIFT,1);assert.equal(summary.data.overdue.count,0);
  const ledger=await f.staff('/api/consent-ledger');assert.equal(ledger.status,200);assert.equal(ledger.data.counts.total,2);assert.equal(ledger.data.counts.withdrawn,1);
  const third=await f.publicPost('/api/public/handoff',{...input,idempotencyKey:'http-idem-0004'});
  assert.equal((await f.staff('/api/consent-ledger/withdraw',{body:{consentId:third.data.consentId},headers:{'X-CSRF-Token':'wrong'}})).status,403);
  assert.equal((await f.staff('/api/consent-ledger/withdraw',{user:'member',body:{consentId:third.data.consentId}})).status,403);
  const staffWithdraw=await f.staff('/api/consent-ledger/withdraw',{body:{consentId:third.data.consentId,reason:'전화 요청'}});
  assert.equal(staffWithdraw.status,200);assert.equal(staffWithdraw.data.withdrawn,true);
  for(const value of [summary.data,ledger.data])for(const secret of [EMAIL,NAME,MESSAGE_SECRET,'카페'])assert.ok(!JSON.stringify(value).includes(secret));

  // 2단계 24시간 미응답: 관리자 세션 또는 운영 Bearer 값
  f.time='2026-12-08T03:00:00.000Z';
  assert.equal((await f.staff('/api/cs-triage/overdue',{user:null})).status,401);
  assert.equal((await f.staff('/api/cs-triage/overdue',{user:null,headers:{Authorization:'Bearer wrong-token-value-000000'}})).status,401);
  assert.equal((await f.staff('/api/cs-triage/overdue',{user:'member'})).status,403);
  const byToken=await f.staff('/api/cs-triage/overdue',{user:null,headers:{Authorization:'Bearer '+OVERDUE_TOKEN}});
  assert.equal(byToken.status,200);assert.equal(byToken.data.count,1);assert.equal(byToken.data.items[0].tier,'urgent');assert.equal(byToken.data.items[0].overdueHours,2,'24시간 승격 기준(접수+24h)에서 센다');
  assert.match(byToken.data.items[0].href,/\/\?tab=social&section=inbox&inboxId=web-/);
  const bySession=await f.staff('/api/cs-triage/overdue');assert.equal(bySession.status,200);assert.equal(bySession.data.count,1);
  for(const secret of [EMAIL,NAME,MESSAGE_SECRET])assert.ok(!JSON.stringify(byToken.data).includes(secret));
});

// =====================================================================
// Wave 3C 교차 검수(아스트라 P0 2 · P1 17 · P2 4 + 페이블 P1 6 · P2 10 · P3) 재현 고정
// =====================================================================
import {readFileSync,statSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {createCsHandoffRoutes} from './cs-handoff-routes.mjs';
import {createSocialInquiries} from './social-inquiries.mjs';
import {createWebsiteInquiryService} from './website-inquiry-service.mjs';
import {WEBSITE_INQUIRY_FORM_ID} from './website-inquiry-google.mjs';
import {createSocialPublishingService} from './social-publishing.mjs';
import {createSocialTracking} from './social-tracking.mjs';
import {defaultCsReceiptMail,defaultCsUrgentAlert} from './server.mjs';
import {urgentReasonsFor,faqFor,privacyRightsRequested} from './cs-triage.mjs';
import {t2Blocked,SHIFT_ALLOWED_FIELDS} from './customer-handoff.mjs';

const BOSS_PAYLOAD={role:'owner',bottleneck:'repeat-work',mode:'self',budget:'under-30',path:'shift',nextStep:'solio-setup'};
const shiftInput=(extra={})=>({sourceService:'boss-diagnosis',targetService:'shift',purpose:'solio-setup',locale:'ko',allowedFields:Object.keys(BOSS_PAYLOAD),payload:{...BOSS_PAYLOAD},
  consentAccepted:true,consentVersion:'handoff-v1',idempotencyKey:'idem-shift-0001',...extra});
const rowByCode=(store,code)=>store.all('customerHandoffs').find(row=>row.handoffCode===code);

// ---------- A1. T2 경계 2중 잠금 · 오탐 제거 · 프로토타입 오염 ----------
test('A1 [P0 #1 · 페이블 P1 #7 · P2 #83]: SHIFT · 솔리오는 업무 칸 화이트리스트 + 정규화 낱말 검사로 2중 잠그고, 오탐은 통과시킨다',t=>{
  const f=handoffFixture(t);let n=0;const key=()=>'idem-a1-'+String(++n).padStart(4,'0');
  // 시도마다 다른 출처(분당 30회 제한과 섞이지 않게)
  const clients={get client(){return 'a1-'+n;}},ctx=clients;
  // boss-diagnosis가 보내는 6칸은 100% 통과한다.
  const ok=f.service.create(shiftInput({idempotencyKey:key()}),ctx);assert.equal(ok.targetService,'shift');assert.equal(ok.duplicate,false);
  for(const field of ['role','bottleneck','mode','budget','path','nextStep','industry','goal','companySize','diagnosisVersion'])assert.ok(SHIFT_ALLOWED_FIELDS.has(field),field);
  const blocked=extra=>assert.throws(()=>f.service.create(shiftInput({idempotencyKey:key(),...extra}),ctx),{status:403,code:'T2_BOUNDARY_BLOCKED'},JSON.stringify(extra));
  // 1차: 출처 · 화이트리스트 밖 칸(파일 · 문서 · 신분증 성격 포함)
  blocked({sourceService:'life'});blocked({sourceService:'study-cost-check',targetService:'solio'});
  blocked({allowedFields:['role','idCardScan'],payload:{role:'owner',idCardScan:'x'}});
  blocked({allowedFields:['role','attachment'],payload:{role:'owner',attachment:'file.pdf'}});
  blocked({allowedFields:['role','document.url'],payload:{role:'owner',document:{url:'x'}}});
  blocked({allowedFields:['budget'],payload:{budget:{range:'x',scanFile:'y'}}});
  // 2차: 퍼센트 인코딩 · 전각 · 제로폭 · camelCase · 구분자 변형 · 몽골어 · 체류자격 코드
  for(const value of ['ｐａｓｓｐｏｒｔ 사본','pass%2520port','pa​ss­port','여​권 번호','arcNumber 123','arc_no','arc-id','ARC no','alien_reg','residence-card','stay permit',
    'residence permit','immigration office','사증 발급','외국인 등록','체류기간 연장','거소증','영주권','출입국 사무소','D-2 학생','e-7 취업','F-6','паспорт','гадаад паспорт','визийн хүсэлт','оршин суух','visa 연장','My Visa'])
    blocked({payload:{...BOSS_PAYLOAD,summary:value},allowedFields:[...Object.keys(BOSS_PAYLOAD),'summary']});
  blocked({payload:{...BOSS_PAYLOAD,note:{arcNumber:'1'}}});
  blocked({payload:{...BOSS_PAYLOAD,['visa%5Ftype']:'x'}});
  // 오탐 방지: advisable · 소비자 · 가성비 자랑 · 텔레비전(телевиз) · arcade
  for(const value of ['It is advisable to automate','주 고객은 일반 소비자입니다','가성비 자랑하는 카페','телевиз сурталчилгаа','arcade 매장'])
    assert.equal(f.service.create(shiftInput({idempotencyKey:key(),allowedFields:[...Object.keys(BOSS_PAYLOAD),'summary'],payload:{...BOSS_PAYLOAD,summary:value}}),ctx).duplicate,false,value);
  for(const value of ['advisable','소비자','supervisor','arcade'])assert.equal(t2Blocked(value),false,value);
  // 막힌 시도는 하나도 쓰지 않는다(위의 성공 6건만 남는다).
  assert.equal(f.store.count('customerHandoffs'),6);assert.equal(f.store.count('customerConsentLedger'),6);
});

test('A1 [P0 #1]: __proto__ · constructor · prototype 칸 이름은 400 HANDOFF_INVALID',t=>{
  const f=handoffFixture(t),ctx={client:'a1p'};let n=0;const key=()=>'idem-proto-'+String(++n).padStart(4,'0');
  assert.throws(()=>f.service.create(f.input({idempotencyKey:key(),allowedFields:['industry','constructor']}),ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:key(),allowedFields:['budget.prototype']}),ctx),{status:400,code:'HANDOFF_INVALID'});
  const polluted=JSON.parse('{"industry":"x","nested":{"__proto__":{"admin":true}}}');
  assert.throws(()=>f.service.create(f.input({idempotencyKey:key(),payload:polluted}),ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.throws(()=>f.service.create(shiftInput({idempotencyKey:key(),payload:JSON.parse('{"role":"x","__proto__":{"a":1}}')}),ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.equal(({}).admin,undefined);assert.equal(f.store.count('customerHandoffs'),0);
});

// ---------- A2. redeem 대상 필수 · 수신 경계 재검증 · 소비 즉시 원문 파기 ----------
test('A2 [P0 #2 · 페이블 P1 #14 · P2 #79]: redeem은 targetService 필수 · 불일치는 소비하지 않음 · 꺼낼 때 경계 재검증 · 소비 즉시 원문 null',t=>{
  const f=handoffFixture(t),ctx={client:'a2'};
  const created=f.service.create(f.input({idempotencyKey:'idem-a2-0001'}),ctx);
  assert.throws(()=>f.service.redeem({handoffCode:created.handoffCode},ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.throws(()=>f.service.redeem({handoffCode:created.handoffCode,targetService:'nope'},ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.throws(()=>f.service.redeem({handoffCode:created.handoffCode,targetService:'shift'},ctx),{status:403,code:'HANDOFF_TARGET_MISMATCH'});
  assert.throws(()=>f.service.redeem({handoffCode:created.handoffCode,targetService:'marketing'},{...ctx,verifiedTargetService:'academy'}),{status:403,code:'HANDOFF_TARGET_MISMATCH'});
  assert.equal(rowByCode(f.store,created.handoffCode).status,'active','불일치는 소비하지 않는다');
  const beforeCipher=rowByCode(f.store,created.handoffCode).encryptedPayload;
  assert.ok(typeof beforeCipher==='string'&&beforeCipher.length>20);
  const redeemed=f.service.redeem({handoffCode:created.handoffCode,targetService:'marketing'},{...ctx,verifiedTargetService:'marketing'});
  assert.equal(redeemed.payload.industry,'카페');
  const row=rowByCode(f.store,created.handoffCode);assert.equal(row.status,'consumed');assert.equal(row.encryptedPayload,null,'소비한 원문은 남지 않는다');
  assert.ok(!rawDocuments(f.store).includes(beforeCipher),'소비 전 저장된 암호문 자체가 문서 테이블 전체에서 사라져야 한다');
  // 옛 행(규칙 전 저장)이 SHIFT로 체류 서류를 들고 있으면 꺼낼 때 403으로 막고 소비하지 않는다.
  const legacy=f.service.create(shiftInput({idempotencyKey:'idem-a2-0002'}),ctx),legacyRow=rowByCode(f.store,legacy.handoffCode);
  const leaked={...BOSS_PAYLOAD,nextStep:'passport 사본 첨부'};
  f.store.put('customerHandoffs',legacyRow.id,{...legacyRow,encryptedPayload:f.store.encrypt(leaked),snapshotHash:canonicalSnapshotHash(leaked)});
  assert.throws(()=>f.service.redeem({handoffCode:legacy.handoffCode,targetService:'shift'},ctx),{status:403,code:'T2_BOUNDARY_BLOCKED'});
  assert.equal(rowByCode(f.store,legacy.handoffCode).status,'active');
  const lifeRow=f.service.create(f.input({idempotencyKey:'idem-a2-0003',sourceService:'life',targetService:'life',purpose:'diagnosis-handoff'}),ctx),lr=rowByCode(f.store,lifeRow.handoffCode);
  f.store.put('customerHandoffs',lr.id,{...lr,targetService:'solio'});
  assert.throws(()=>f.service.redeem({handoffCode:lifeRow.handoffCode,targetService:'solio'},ctx),{status:403,code:'T2_BOUNDARY_BLOCKED'});
});

// ---------- A3. 미성년자 안전 트랙 ----------
test('A3 [P1 #3 · 페이블 P1 #19]: 미성년자 트랙은 정규화한 칸 이름과 값의 연락처 패턴을 막고, 서버 강제(forceMinorSafeTrack)를 따른다',t=>{
  const f=handoffFixture(t),ctx={client:'a3'};let n=0;const key=()=>'idem-a3-'+String(++n).padStart(4,'0');
  const blocked=(extra,context=ctx)=>assert.throws(()=>f.service.create(f.input({minorSafeTrack:true,idempotencyKey:key(),...extra}),context),{status:400,code:'MINOR_SAFE_FIELD_BLOCKED'},JSON.stringify(extra));
  for(const field of ['Email','phoneNumber','parentPhone','mobile','tel','emailAddress','marketingConsent','birthday','home_addr','guardian-contact','Ｅｍａｉｌ'])
    blocked({allowedFields:['industry'],payload:{industry:'x',[field]:'v'}});
  blocked({allowedFields:['industry'],payload:{industry:'x',보호자:{전화번호:'v'}}});
  blocked({allowedFields:['industry'],payload:{industry:'x',memo:{생년월일:'v'}}});
  for(const value of ['연락은 kid@example.test 로','010-1234-5678','01012345678','+976 9911 2233','02-123-4567','０１０-１２３４-５６７８'])
    blocked({allowedFields:['industry','goal'],payload:{industry:'x',goal:value}});
  // 본문이 false여도 서버가 미성년자로 확인했으면 보호 과정이다.
  assert.throws(()=>f.service.create(f.input({minorSafeTrack:false,idempotencyKey:key()}),{...ctx,forceMinorSafeTrack:true}),{status:400,code:'MINOR_SAFE_FIELD_BLOCKED'});
  const forced=f.service.create(f.input({minorSafeTrack:false,idempotencyKey:key(),allowedFields:['industry'],payload:{industry:'카페'}}),{...ctx,forceMinorSafeTrack:true});
  assert.equal(forced.minorSafeTrack,true);
  assert.equal(f.service.create(f.input({minorSafeTrack:true,idempotencyKey:key(),allowedFields:['industry','goal'],payload:{industry:'카페',goal:'15초 광고 2편'}}),ctx).minorSafeTrack,true);
});

// ---------- A4. 고객 키 철회 격리 · 연쇄 원문 파기 · 지문 ----------
test('A4 [P1 #4 · #5 · 페이블 P1 #26 · P2 #86]: 인증된 고객 키 철회는 같은 고객 · 목적의 앞선 행 원문과 장부를 한 거래로 모두 거둔다',t=>{
  const f=handoffFixture(t),ctx={client:'a4'},verified={...ctx,verifiedCustomerKey:'verified-customer-01'};
  const a=f.service.create(f.input({idempotencyKey:'idem-a4-0001'}),verified);
  const b=f.service.create(f.input({idempotencyKey:'idem-a4-0002'}),verified);
  const other=f.service.create(f.input({idempotencyKey:'idem-a4-0003',purpose:'inquiry-prefill'}),verified);
  // 같은 키 값을 공개 요청으로 보낸 행은 확인 안 됨이다 — 그 행의 공개 철회는 연쇄하지 않는다.
  const spoof=f.service.create(f.input({idempotencyKey:'idem-a4-0004',customerKey:'verified-customer-01'}),ctx);
  assert.equal(f.store.get('customerConsentLedger',a.consentId).customerKeyVerified,true);
  assert.equal(f.store.get('customerConsentLedger',spoof.consentId).customerKeyVerified,false);
  const spoofOut=f.service.withdraw({handoffCode:spoof.handoffCode,withdrawToken:spoof.withdrawToken},ctx);
  assert.equal(spoofOut.cascaded,0);assert.equal(f.service.preview({handoffCode:a.handoffCode},ctx).status,'active','남의 키로 연쇄 철회를 일으킬 수 없다');
  f.advanceHours(1);
  const out=f.service.withdraw({handoffCode:b.handoffCode,withdrawToken:b.withdrawToken},ctx);
  assert.ok(['truncated','pending'].includes(out.wal));assert.equal(out.cascaded,1);
  for(const code of [a.handoffCode,b.handoffCode]){
    const row=rowByCode(f.store,code);assert.equal(row.encryptedPayload,null);assert.equal(row.status,'withdrawn');
    const ledger=f.store.get('customerConsentLedger',row.consentId);assert.equal(ledger.status,'withdrawn');assert.ok(ledger.withdrawnAt);assert.equal(ledger.withdrawReason,'customer');
  }
  assert.equal(rowByCode(f.store,other.handoffCode).status,'active','다른 목적은 그대로');assert.ok(rowByCode(f.store,other.handoffCode).encryptedPayload);
  // 철회 뒤 새로 만든 동의는 살아 있다.
  f.advanceHours(1);
  const after=f.service.create(f.input({idempotencyKey:'idem-a4-0005'}),verified);
  assert.equal(f.service.preview({handoffCode:after.handoffCode},ctx).status,'active');
  // 원문이 남은 철회 행 · active로 남은 철회 장부 = 0건
  const handoffs=f.store.all('customerHandoffs'),ledgers=new Map(f.store.all('customerConsentLedger').map(row=>[row.consentId,row]));
  assert.equal(handoffs.filter(row=>row.status==='withdrawn'&&row.encryptedPayload).length,0);
  assert.equal(handoffs.filter(row=>row.status==='withdrawn'&&ledgers.get(row.consentId)?.status!=='withdrawn').length,0);
});

test('A4 [P1 #5 · 아스트라 P0 #2]: 관리자 일괄 철회(cascadeCustomer)는 서버가 확인한 같은 고객 · 목적의 앞선 행만 한 거래로 거둔다',t=>{
  const f=handoffFixture(t),ctx={client:'a4s'},verified={...ctx,verifiedCustomerKey:'phone-confirmed-01'};
  const admin=f.store.createUser({email:'admin@a4.example.test',name:'admin',role:'admin'});
  // 공개(미확인) 행: cascadeCustomer를 줘도 그 한 건만 거둔다.
  const publicA=f.service.create(f.input({idempotencyKey:'idem-a4s-p01',customerKey:'phone-confirmed-01'}),ctx);
  const publicB=f.service.create(f.input({idempotencyKey:'idem-a4s-p02',customerKey:'phone-confirmed-01'}),ctx);
  const single=f.service.withdrawByStaff(admin,publicB.consentId,'전화 요청',{cascadeCustomer:true});assert.equal(single.cascaded,0);
  assert.equal(f.service.preview({handoffCode:publicA.handoffCode},ctx).status,'active');
  // 확인된 행 단건 철회(cascadeCustomer:false): 지정한 동의만 철회되고 앞선 동의의 원문과 장부 상태는 active로 유지된다.
  const keepFirst=f.service.create(f.input({idempotencyKey:'idem-a4s-single-1'}),verified);
  const dropSecond=f.service.create(f.input({idempotencyKey:'idem-a4s-single-2'}),verified);
  const oneOnly=f.service.withdrawByStaff(admin,dropSecond.consentId,'단건 철회',{cascadeCustomer:false});
  assert.equal(oneOnly.cascaded,0);
  assert.equal(rowByCode(f.store,dropSecond.handoffCode).encryptedPayload,null);
  assert.equal(rowByCode(f.store,keepFirst.handoffCode).status,'active');
  assert.ok(rowByCode(f.store,keepFirst.handoffCode).encryptedPayload,'단건 철회는 앞선 동의 원문을 지우지 않는다');
  const ledgerAfterSingle=f.service.listLedger(admin).items;
  assert.equal(ledgerAfterSingle.find(item=>item.consentId===dropSecond.consentId)?.status,'withdrawn');
  assert.equal(ledgerAfterSingle.find(item=>item.consentId===keepFirst.consentId)?.status,'active');
  // 확인된 행 일괄 철회(cascadeCustomer:true): 같은 고객 값의 확인된 앞선 행만 거두고, 같은 고객 값을 흉내 낸 공개 행(publicA)은 건드리지 않는다.
  const first=f.service.create(f.input({idempotencyKey:'idem-a4s-001'}),verified);
  const second=f.service.create(f.input({idempotencyKey:'idem-a4s-002'}),verified);
  const all=f.service.withdrawByStaff(admin,second.consentId,'본인 확인 후 전체 철회',{cascadeCustomer:true});
  assert.equal(all.cascaded,2,'앞선 keepFirst와 first 두 건이 함께 거둬진다');
  for(const code of [first.handoffCode,second.handoffCode]){const row=rowByCode(f.store,code);assert.equal(row.encryptedPayload,null);assert.equal(f.store.get('customerConsentLedger',row.consentId).status,'withdrawn');}
  assert.equal(f.store.get('customerConsentLedger',first.consentId).withdrawReason,'staff:본인 확인 후 전체 철회');
  assert.equal(f.service.preview({handoffCode:publicA.handoffCode},ctx).status,'active','미확인 공개 행은 그대로');
  assert.ok(rowByCode(f.store,publicA.handoffCode).encryptedPayload);
  // 미확인 행을 대상으로 cascadeCustomer를 줘도 확인된 형제 행을 건드리지 않는다.
  const third=f.service.create(f.input({idempotencyKey:'idem-a4s-003'}),verified);
  assert.equal(f.service.withdrawByStaff(admin,publicA.consentId,'',{cascadeCustomer:true}).cascaded,0);
  assert.equal(f.service.preview({handoffCode:third.handoffCode},ctx).status,'active');
});

test('A4 [P1 #6 · 페이블 P3 #102]: 같은 요청 번호로 고객 키 · 만료 시각을 바꾸면 409',t=>{
  const f=handoffFixture(t),ctx={client:'a4f'};
  const explicit=new Date(Date.parse(f.clock())+2*86400000).toISOString();
  f.service.create(f.input({idempotencyKey:'idem-a4f-001',customerKey:'customer-key-a'}),ctx);
  assert.equal(f.service.create(f.input({idempotencyKey:'idem-a4f-001',customerKey:'customer-key-a'}),ctx).duplicate,true);
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-a4f-001',customerKey:'customer-key-b'}),ctx),{status:409,code:'HANDOFF_IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-a4f-001'}),ctx),{status:409,code:'HANDOFF_IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-a4f-001',customerKey:'customer-key-a',expiresAt:explicit}),ctx),{status:409,code:'HANDOFF_IDEMPOTENCY_CONFLICT'});
  f.service.create(f.input({idempotencyKey:'idem-a4f-002',expiresAt:explicit}),ctx);
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-a4f-002',expiresAt:new Date(Date.parse(explicit)+3600000).toISOString()}),ctx),{status:409});
  assert.throws(()=>f.service.create(f.input({idempotencyKey:'idem-a4f-002',customerKey:'customer-key-a',expiresAt:explicit}),{...ctx}),{status:409});
});

test('A4 [P1 #7]: 읽는 쪽이 -wal을 잡고 있으면 철회 응답은 wal pending이고, 놓이면 재시도 타이머가 비운다',async t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock,walRetryMs:[20,20,20]});
  t.after(()=>service.stop());
  const input={sourceService:'studio-fit',targetService:'marketing',purpose:'quote-prefill',allowedFields:['industry'],payload:{industry:'카페'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-wal-0001'};
  const created=service.create(input,{client:'w'});
  const reader=new DatabaseSync(join(f.store.directory,'company.sqlite'));
  t.after(()=>{try{reader.close();}catch{}});
  reader.exec('BEGIN');reader.prepare('SELECT COUNT(*) FROM documents').get();
  const out=service.withdraw({handoffCode:created.handoffCode,withdrawToken:created.withdrawToken},{client:'w'});
  assert.equal(out.wal,'pending');
  reader.exec('COMMIT');reader.close();
  const wal=join(f.store.directory,'company.sqlite-wal');
  for(let i=0;i<50&&existsSync(wal)&&statSync(wal).size>0;i++)await new Promise(r=>setTimeout(r,20));
  assert.equal(existsSync(wal)?statSync(wal).size:0,0,'재시도 타이머가 -wal을 비웠다');
});

// ---------- A5. 코드 색인 · 건수 상한 · 만료 정리 · O(N) 장부 ----------
test('A5 [페이블 P1 #31 · 아스트라 P2 #23]: 코드 색인 O(1) 조회 · 옛 자료 색인 채움 · 만료 원문 정리 · 90일 정리 · 활성 상한 503',t=>{
  const f=storeFixture(t);
  const make=(options={})=>createCustomerHandoffService({store:f.store,clock:f.clock,...options});
  let service=make({maxActiveHandoffs:3});const ctx={client:'a5'};
  const input=(key,extra={})=>({sourceService:'studio-fit',targetService:'marketing',purpose:'quote-prefill',allowedFields:['industry'],payload:{industry:'카페'},consentAccepted:true,consentVersion:'v1',idempotencyKey:key,...extra});
  const short=service.create(input('idem-a5-0001',{expiresAt:new Date(Date.parse(f.clock())+10*60000).toISOString()}),ctx);
  const keep=service.create(input('idem-a5-0002'),ctx);
  assert.equal(f.store.count('customerHandoffCodes'),2);
  assert.equal(f.store.get('customerHandoffCodes',keep.handoffCode).handoffId,keep.handoffId);
  // byCode가 전체를 훑지 않는다: 색인이 다 찼을 때 store.all('customerHandoffs')를 부르지 않는다.
  const all=f.store.all.bind(f.store);let scans=0;f.store.all=kind=>{if(kind==='customerHandoffs')scans++;return all(kind);};
  try{service.preview({handoffCode:keep.handoffCode},ctx);service.preview({handoffCode:short.handoffCode},ctx);assert.throws(()=>service.preview({handoffCode:'SYNK-ZZZZ-ZZZZ'},ctx),{status:404});}
  finally{f.store.all=all;}
  assert.equal(scans,0);
  service.create(input('idem-a5-0003'),ctx);
  assert.throws(()=>service.create(input('idem-a5-0004'),ctx),{status:503,code:'HANDOFF_CAPACITY_EXCEEDED'});
  assert.equal(service.create(input('idem-a5-0003'),ctx).duplicate,true,'같은 요청 재시도는 상한과 무관');
  // 만료 → 원문 파기(장부 유지) → 자리가 난다
  f.advanceHours(1);service.maintain();
  const expired=rowByCode(f.store,short.handoffCode);assert.equal(expired.encryptedPayload,null);assert.equal(expired.status,'expired');
  assert.ok(f.store.get('customerConsentLedger',short.consentId));
  assert.equal(service.create(input('idem-a5-0004'),ctx).duplicate,false);
  // 90일이 지나면 끝난 행과 색인을 지우고 장부는 남긴다.
  f.advanceHours(91*24);const result=service.maintain();
  assert.equal(rowByCode(f.store,short.handoffCode),undefined);assert.equal(f.store.get('customerHandoffCodes',short.handoffCode),null);assert.ok(result.removed>=1);
  const admin=f.store.createUser({email:'admin@a5.example.test',name:'admin',role:'admin'});
  const ledger=service.listLedger(admin);assert.equal(ledger.items.find(item=>item.consentId===short.consentId).status,'expired');
  // 옛 자료(색인 없음)는 새 서비스가 한 번 채운다.
  for(const row of f.store.all('customerHandoffCodes'))f.store.remove('customerHandoffCodes',row.id);
  service=make();
  assert.equal(f.store.count('customerHandoffCodes'),f.store.count('customerHandoffs'));
  assert.equal(service.preview({handoffCode:keep.handoffCode},ctx).status,'expired');
});

test('A5 [아스트라 P2 #23]: 장부 900건 목록은 O(N)으로 즉시 돌아온다',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock});
  const admin=f.store.createUser({email:'admin@a5n.example.test',name:'admin',role:'admin'});
  f.store.transaction(()=>{for(let i=0;i<900;i++){
    const id='ho-'+String(i).padStart(40,'0'),consentId='consent-'+String(i).padStart(40,'0'),code='SYNK-'+'ABCD'+'-'+String(2000+i).replace(/[01]/g,'2').slice(-4);
    const customerKey=i%3===0?'k'+(i%30):null;
    f.store.put('customerHandoffs',id,{id,handoffCode:code+i,consentId,sourceService:'studio-fit',targetService:'marketing',purpose:'quote-prefill',allowedFields:['industry'],customerKey,customerKeyVerified:!!customerKey,
      encryptedPayload:null,status:i%5===0?'withdrawn':'active',createdAt:f.clock(),expiresAt:'2026-12-14T01:00:00.000Z',withdrawnAt:i%5===0?f.clock():null});
    f.store.put('customerConsentLedger',consentId,{id:consentId,consentId,handoffId:id,customerKey,customerKeyVerified:!!customerKey,sourceService:'studio-fit',targetService:'marketing',purpose:'quote-prefill',allowedFields:['industry'],
      consentVersion:'v1',locale:'ko',minorSafeTrack:false,status:i%5===0?'withdrawn':'active',consentedAt:f.clock(),expiresAt:'2026-12-14T01:00:00.000Z',consumedAt:null,withdrawnAt:i%5===0?f.clock():null,withdrawReason:null});
  }});
  const all=f.store.all.bind(f.store),get=f.store.get.bind(f.store);let reads=0;
  f.store.all=kind=>{reads++;return all(kind);};f.store.get=(kind,id)=>{if(kind!=='users')reads++;return get(kind,id);};
  let list;const started=performance.now();
  try{list=service.listLedger(admin);}finally{f.store.all=all;f.store.get=get;}
  const elapsed=performance.now()-started;
  assert.equal(list.counts.total,900);assert.equal(reads,2,'두 종류를 한 번씩만 읽는다');
  assert.ok(elapsed<250,'900건 '+elapsed.toFixed(1)+'ms');
});

// ---------- B6. 라우트 ----------
function fakeRoutes({tracking={allowOrigin:()=>false},session=null,handoff={},bodyImpl}={}){
  const sent=[],bodyCalls=[];
  const routes=createCsHandoffRoutes({handoff:{checkRate:()=>{},...handoff},csTriage:{listOverdue:()=>({count:0,items:[]}),summary:()=>({open:0})},tracking,
    body:async(req,limits)=>{bodyCalls.push(limits);return bodyImpl?bodyImpl(req):req.body;},send:(res,status,data)=>sent.push({status,data}),origin:'https://workspace.example.test',
    clientAddress:()=>'1.2.3.4',overdueToken:()=>'synthetic-overdue-token-0123456789',session});
  const res={setHeader(){},writeHead(status){sent.push({status});},end(){}};
  return {routes,sent,bodyCalls,res};
}
const fakeReq=({method='POST',origin,headers={},body}={})=>({method,headers:{origin,'content-type':'application/json',...headers},body});

test('B6 [P1 #9]: 데모 요청은 4개 관리 주소 모두 가장 먼저 403 DEMO_FORBIDDEN(운영 Bearer · 관리자여도)',async()=>{
  const admin={id:'admin',role:'admin',active:true},bearer={authorization:'Bearer synthetic-overdue-token-0123456789'};
  for(const path of ['/api/cs-triage/overdue','/api/cs-triage/summary','/api/consent-ledger','/api/consent-ledger/withdraw']){
    for(const variant of ['flag','header','query']){
      const {routes,sent,res}=fakeRoutes();
      const url=new URL('https://workspace.example.test'+path+(variant==='query'?'?demo=1':''));
      await routes.staffRoutes(fakeReq({method:'GET',headers:{...bearer,...(variant==='header'?{'x-synk-demo':'1'}:{})}}),res,{url,auth:{user:admin},demoRequest:variant==='flag'});
      assert.equal(sent[0].status,403,path+variant);assert.equal(sent[0].data.code,'DEMO_FORBIDDEN');
    }
  }
});

test('B6 [P1 #8]: 관리자 철회는 본문을 읽은 뒤 세션을 다시 확인한다(로그아웃 · 역할 강등 · 다른 세션이면 멈춤)',async()=>{
  const admin={id:'admin',role:'admin',active:true};let latest={hash:'h1',user:admin};const calls=[];
  const handoff={withdrawByStaff:(...args)=>{calls.push(args);return {ok:true};}};
  const run=async()=>{const f=fakeRoutes({session:()=>latest,handoff});
    await f.routes.staffRoutes(fakeReq({origin:'https://workspace.example.test',headers:{'x-csrf-token':'csrf'},body:{consentId:'consent-'+'a'.repeat(40)}}),f.res,
      {url:new URL('https://workspace.example.test/api/consent-ledger/withdraw'),auth:{hash:'h1',user:admin,body:{csrfToken:'csrf'}}});return f.sent[0];};
  latest=null;assert.equal((await run()).status,401);
  latest={hash:'other',user:admin};assert.equal((await run()).status,401);
  latest={hash:'h1',user:{...admin,role:'member'}};assert.equal((await run()).status,403);
  assert.equal(calls.length,0);
  latest={hash:'h1',user:admin};assert.equal((await run()).status,200);assert.equal(calls.length,1);assert.deepEqual(calls[0][3],{cascadeCustomer:false});
});

test('B6 [P2 #22]: 공개 핸드오프 요청 제한은 본문을 읽기 전에 센다(깨진 JSON 도배도 429)',async t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock});
  const {routes,sent,bodyCalls,res}=fakeRoutes({tracking:{allowOrigin:()=>true},handoff:service,bodyImpl:()=>{throw Object.assign(new Error('JSON을 확인해 주세요.'),{status:400});}});
  // 같은 라우트 객체로 31번
  for(let i=0;i<31;i++)await routes.publicRoutes(fakeReq({origin:'https://site.example.test'}),res,{url:new URL('https://workspace.example.test/api/public/handoff')});
  assert.deepEqual(sent.slice(0,30).map(row=>row.status),Array(30).fill(400));
  assert.equal(sent[30].status,429);assert.equal(bodyCalls.length,30,'제한에 걸린 요청은 본문을 읽지 않는다');
  // 라우트가 센 요청은 서비스에서 다시 세지 않는다.
  assert.throws(()=>service.preview({handoffCode:'SYNK-AAAA-AAAA'},{client:'1.2.3.4'}),{status:429});
  assert.throws(()=>service.preview({handoffCode:'SYNK-AAAA-AAAA'},{client:'1.2.3.4',rateChecked:true}),{status:404});
});

test('B6 [페이블 P3 #107]: 마케팅 추적이 꺼져 있어도 공식 SYNK 출처 · 서버 자신의 출처는 받고, 외부 출처는 403',async()=>{
  for(const [origin,ok]of [['https://synk.im',true],['https://www.synk.im',true],['https://workspace.example.test',true],['https://evil.example.test',false],[undefined,false]]){
    const {routes,sent,res}=fakeRoutes({tracking:{allowOrigin:()=>false},handoff:{create:()=>({ok:true,duplicate:false})}});
    await routes.publicRoutes(fakeReq({origin,body:{}}),res,{url:new URL('https://workspace.example.test/api/public/handoff')});
    assert.equal(sent[0].status,ok?201:403,String(origin));if(!ok)assert.equal(sent[0].data.code,'ORIGIN_FORBIDDEN');
  }
});

// ---------- C7. 접수 확인 메일 기본 어댑터 · 중계 [SYNK] 머리 ----------
test('C7 [P1 #10 · 페이블 P2 #69]: 기본 접수 확인 메일은 중계 꺼짐 · 구판 중계 · 시험 실행에서 보내지 않고, cs-receipt 중계면 sendDirect로 한 번 보낸다',async()=>{
  const calls=[];let active=true,caps=['ad-kr','en','ad-en'],verdict={kind:'sent'};
  const pulseMail={active:()=>active,sendDirect:async input=>{calls.push(input);return verdict;}};
  const store={get:(kind,id)=>kind==='pulseMailSettings'&&id==='main'?{connection:{state:'ok',capabilities:caps}}:null};
  const mail={to:EMAIL,subject:'[SYNK] 문의가 정상 접수되었습니다 (접수번호: CS-1)',text:'본문',receiptNo:'CS-1',inquiryId:'web-'+'a'.repeat(64)};
  assert.deepEqual(await defaultCsReceiptMail(pulseMail,{store,env:{NODE_TEST_CONTEXT:'1'}})(mail),{ok:false,mailStatus:'test_disabled'});
  const send=defaultCsReceiptMail(pulseMail,{store,env:{}});
  active=false;assert.deepEqual(await send(mail),{ok:false,mailStatus:'relay_off'});assert.equal(send.state().reason,'relay_off');
  active=true;assert.deepEqual(await send(mail),{ok:false,mailStatus:'relay_upgrade_needed'});assert.equal(calls.length,0,'구판 중계에는 보내지 않는다');
  caps=[...caps,'cs-receipt'];assert.deepEqual(send.state(),{mode:'pulse-mail-relay',ready:true,reason:null});
  assert.deepEqual(await send(mail),{ok:true,mailStatus:'sent'});
  // 중계 키는 짧은 접수 번호가 아니라 문의 id 전체다(아스트라 P1 #5).
  assert.deepEqual(calls[0],{key:'cs-receipt:web-'+'a'.repeat(64),to:EMAIL,subject:mail.subject,body:'본문'});
  verdict={kind:'retry',code:'network'};assert.deepEqual(await send({...mail,to:'other@example.test'}),{ok:false,mailStatus:'failed'});
});

test('C7 [P1 #10]: 중계는 「[SYNK] 」 머리를 받고 기존 머리 · 판 번호(1)를 그대로 둔다',()=>{
  const source=readFileSync(new URL('./pulse-mail-relay/relay.gs',import.meta.url),'utf8'),context={};
  vm.createContext(context);vm.runInContext(source,context);
  assert.equal(context.RELAY_VERSION,1);
  for(const head of ['〔SYNK PULSE〕','(광고) 〔SYNK PULSE〕','[SYNK PULSE]','(광고) [SYNK PULSE]','[Ad] [SYNK PULSE]','[SYNK] '])assert.ok(context.SUBJECT_HEADS.includes(head),head);
  const receipt=buildFixedReceipt({receiptNo:'CS-261207-ABC123',receivedAt:'2026-12-07T01:00:00Z'});
  assert.equal(context.relayCheck_('cs-receipt:abcdef0123',EMAIL,receipt.subject,receipt.body),'');
  assert.equal(context.relayCheck_('cs-receipt:abcdef0123',EMAIL,'[SYNK]붙임',receipt.body),'subject');
  assert.equal(context.relayCheck_('cs-receipt:abcdef0123',EMAIL,'SYNK 문의',receipt.body),'subject');
});

// ---------- C8. 발송권 원자적 선점 · 실패 재시도 ----------
test('C8 [P1 #11]: 발송권은 거래 안에서 먼저 잡은 호출만 갖고, 실패 줄은 retryFailed일 때만 다시 보낸다',async t=>{
  const f=storeFixture(t),sent=[];
  // 보내는 도중 같은 열쇠로 들어온 호출은 선점된 줄을 보고 보내지 않는다.
  let inner=null;
  const reentrant=mail=>{sent.push(mail);inner=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8',receiptNo:'CS-8',receivedAt:f.clock(),idempotencyKey:'c8',sendMail:m=>{sent.push(m);return {ok:true};},recipientEmail:EMAIL,clock:f.clock});return {ok:true};};
  const first=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8',receiptNo:'CS-8',receivedAt:f.clock(),idempotencyKey:'c8',sendMail:reentrant,recipientEmail:EMAIL,clock:f.clock});
  assert.equal(first.record.mailStatus,'sent');assert.equal(inner.duplicate,true);assert.equal(inner.record.mailStatus,'sending');assert.equal(sent.length,1);
  // 실패 → retryFailed 없으면 그대로, 있으면 한 번 더
  const fails=[];const failing=mail=>{fails.push(mail);return {ok:false,mailStatus:'relay_off'};};
  const a=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8b',receiptNo:'CS-8B',receivedAt:f.clock(),idempotencyKey:'c8b',sendMail:failing,recipientEmail:EMAIL,clock:f.clock});
  assert.equal(a.record.mailStatus,'relay_off');
  const b=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8b',receiptNo:'CS-8B',receivedAt:f.clock(),idempotencyKey:'c8b',sendMail:failing,recipientEmail:EMAIL,clock:f.clock});
  assert.equal(b.duplicate,true);assert.equal(fails.length,1);
  const c=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8b',receiptNo:'CS-8B',receivedAt:f.clock(),idempotencyKey:'c8b',sendMail:()=>({ok:false,mailStatus:'relay_upgrade_needed'}),recipientEmail:EMAIL,retryFailed:true,clock:f.clock});
  assert.equal(c.duplicate,false);assert.equal(c.retried,true);assert.equal(c.record.mailStatus,'relay_upgrade_needed');assert.equal(c.receipt.receiptNo,'CS-8B');
  const d=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8b',receiptNo:'CS-8B',receivedAt:f.clock(),idempotencyKey:'c8b',sendMail:()=>({ok:true}),recipientEmail:EMAIL,retryFailed:true,clock:f.clock});
  assert.equal(d.record.mailStatus,'sent');assert.equal(d.record.attempts,3);
  const e=dispatchFixedReceipt({store:f.store,inquiryId:'inq-c8b',receiptNo:'CS-8B',receivedAt:f.clock(),idempotencyKey:'c8b',sendMail:()=>{throw new Error('x');},recipientEmail:EMAIL,retryFailed:true,clock:f.clock});
  assert.equal(e.duplicate,true,'보낸 줄은 다시 보내지 않는다');
  // 고객응대관 재호출(같은 문의)은 실패한 메일만 다시 보낸다.
  const mails=[];let ok=false;
  const service=createCsTriageService({store:f.store,clock:f.clock,sendReceiptMail:mail=>{mails.push(mail);return ok?{ok:true}:{ok:false};}});
  assert.equal(service.onInquiryReceived({inquiryId:'web-c8',message:'안녕하세요',recipientEmail:EMAIL}).receipt.mailStatus,'failed');
  ok=true;assert.equal(service.onInquiryReceived({inquiryId:'web-c8',message:'안녕하세요',recipientEmail:EMAIL}).receipt.mailStatus,'sent');
  assert.equal(service.onInquiryReceived({inquiryId:'web-c8',message:'안녕하세요',recipientEmail:EMAIL}).receipt.duplicate,true);
  assert.equal(mails.length,2);assert.ok(!rawDocuments(f.store).includes(EMAIL));
});

// ---------- C9. 긴급 알림 2채널 ----------
test('C9 [P1 #12 · 페이블 P2 #65]: 작업실 · 텔레그램 알림을 따로 적고 실패한 갈래만 다시 보낸다(동기 · 비동기 결과 모두)',async t=>{
  const f=storeFixture(t);let ownerFails=true,telegram={ok:true};const owner=[],alerts=[];
  const service=createCsTriageService({store:f.store,clock:f.clock,ownerAlerts:{record:row=>{if(ownerFails)throw new Error('down');owner.push(row);return row;}},onUrgentAlert:event=>{alerts.push(event);return telegram;}});
  service.onInquiryReceived({inquiryId:'web-c9',message:'환불 부탁드립니다'});
  let meta=f.store.get('csTriageMeta','web-c9');assert.equal(meta.ownerAlertNotifiedAt,null);assert.ok(meta.telegramNotifiedAt);assert.equal(meta.urgentNotifiedAt,null);
  ownerFails=false;service.onInquiryReceived({inquiryId:'web-c9',message:'환불 부탁드립니다'});
  meta=f.store.get('csTriageMeta','web-c9');assert.ok(meta.ownerAlertNotifiedAt);assert.ok(meta.urgentNotifiedAt);assert.equal(alerts.length,1,'성공한 텔레그램은 다시 안 보낸다');assert.equal(owner.length,1);
  assert.equal(service.onInquiryReceived({inquiryId:'web-c9',message:'환불 부탁드립니다'}).urgentAlerted,false);
  // 비동기: {ok:false}로 끝나면 적지 않고, 다음에 텔레그램만 다시
  telegram=Promise.resolve({ok:false,status:429});
  service.onInquiryReceived({inquiryId:'web-c9b',message:'서비스 장애로 접속 불가'});await new Promise(r=>setImmediate(r));
  assert.equal(f.store.get('csTriageMeta','web-c9b').telegramNotifiedAt,null);
  telegram=Promise.resolve({ok:true});
  service.onInquiryReceived({inquiryId:'web-c9b',message:'서비스 장애로 접속 불가'});await new Promise(r=>setImmediate(r));
  meta=f.store.get('csTriageMeta','web-c9b');assert.ok(meta.telegramNotifiedAt);assert.ok(meta.urgentNotifiedAt);assert.equal(owner.filter(row=>row.text.includes('접수번호')).length,2);
  telegram=Promise.reject(new Error('net'));
  service.onInquiryReceived({inquiryId:'web-c9c',message:'환불'});await new Promise(r=>setImmediate(r));
  assert.equal(f.store.get('csTriageMeta','web-c9c').telegramNotifiedAt,null);
});

test('C9 [페이블 P3 #106]: 24시간 지난 옛 응답(suppressExternalAlerts)은 텔레그램을 보내지도 다시 시도하지도 않는다',t=>{
  const f=storeFixture(t),alerts=[],owner=[];
  const service=createCsTriageService({store:f.store,clock:f.clock,ownerAlerts:{record:row=>owner.push(row)},onUrgentAlert:event=>{alerts.push(event);return {ok:true};}});
  service.onInquiryReceived({inquiryId:'form-old',message:'환불 요청',createdAt:'2026-11-01T00:00:00Z',suppressExternalAlerts:true});
  service.onInquiryReceived({inquiryId:'form-old',message:'환불 요청',createdAt:'2026-11-01T00:00:00Z'});
  assert.equal(alerts.length,0);assert.equal(owner.length,1);
  const meta=f.store.get('csTriageMeta','form-old');assert.ok(meta.telegramSuppressedAt);assert.ok(meta.urgentNotifiedAt);assert.equal(meta.telegramNotifiedAt,null);
});

test('C9 [P1 #12]: 기본 텔레그램 발송은 HTTP 상태와 본문 ok를 확인한다',async()=>{
  const env={SYNK_TELEGRAM_BOT_TOKEN:'synthetic-bot',SYNK_CS_TELEGRAM_CHAT_ID:'-100'};
  const reply=(status,body)=>async()=>({ok:status>=200&&status<300,status,json:async()=>body});
  assert.equal(defaultCsUrgentAlert(undefined,{...env,NODE_TEST_CONTEXT:'1'}),null,'시험 실행은 실제로 보내지 않는다');
  assert.equal(defaultCsUrgentAlert(reply(200,{ok:true}),{SYNK_TELEGRAM_BOT_TOKEN:'x'}),null,'받을 방이 없으면 끈다');
  assert.deepEqual(await defaultCsUrgentAlert(reply(200,{ok:true}),env)({text:'a'}),{ok:true});
  assert.deepEqual(await defaultCsUrgentAlert(reply(200,{ok:false}),env)({text:'a'}),{ok:false,status:200});
  // 급하지 않은 줄(silent)만 소리 없이 보낸다
  const quiet=[],spy=async(_url,init)=>{quiet.push(JSON.parse(init.body).disable_notification);return {ok:true,status:200,json:async()=>({ok:true})};};
  await defaultCsUrgentAlert(spy,env)({text:'a'});await defaultCsUrgentAlert(spy,env)({text:'a',silent:true});assert.deepEqual(quiet,[undefined,true]);
  for(const status of [401,429,500,502])assert.deepEqual(await defaultCsUrgentAlert(reply(status,{ok:false}),env)({text:'a'}),{ok:false,status});
  assert.deepEqual(await defaultCsUrgentAlert(async()=>{throw new Error('offline');},env)({text:'a'}),{ok:false,status:0});
});

// ---------- C10 · C12. 직접 문의 · 홈페이지 문의 연결 ----------
function socialFixture(t,{withTriage=true,handoff=null}={}){
  const f=storeFixture(t);
  const admin=f.store.createUser({email:'admin@social-cs.example.test',name:'admin',role:'admin'});
  f.store.put('channels','general',{id:'general',active:true,platform:'instagram',ownerIds:[admin.id]});
  const publishing=createSocialPublishingService({store:f.store,clock:f.clock}),tracking=createSocialTracking({store:f.store,publishing,clock:f.clock,origin:'https://workspace.example.test'});
  t.after(()=>publishing.close());
  tracking.configure(admin,{enabled:true,allowedOrigins:[SITE]});
  const mails=[];let triage=null;
  const inquiries=createSocialInquiries({store:f.store,tracking,clock:f.clock,onSubmitted:withTriage?event=>triage.onInquiryReceived(event):null,
    onErased:id=>triage?.onInquiryErased(id),handoffCheck:handoff?code=>handoff.lookupCode(code):null});
  triage=createCsTriageService({store:f.store,clock:f.clock,handoff,sendReceiptMail:mail=>{mails.push(mail);return {ok:true};}});
  inquiries.configure(admin,{revision:0,enabled:true,channelId:'general'});
  let n=0;const request=()=>'12345678-1234-4234-8234-'+String(++n).padStart(12,'0');
  return {...f,admin,inquiries,triage,mails,request,ctx:{origin:SITE,client:'social-'+Math.random()}};
}

test('C10 [P1 #13]: 직접 문의의 FAQ · 부서 초안을 빈 문의함 초안에 채우고, 사람이 쓴 초안은 덮지 않는다',t=>{
  const f=socialFixture(t);
  const id1=f.request(),r1=f.inquiries.submit({requestId:id1,name:'a',email:EMAIL,message:'교육 앱 출시일이 언제인가요?',consent:true},f.ctx);
  assert.equal(f.store.get('socialInbox',r1.receiptId).replyDraft,FAQ_DRAFTS.faq_launch_schedule);
  const id2=f.request(),r2=f.inquiries.submit({requestId:id2,name:'a',email:EMAIL,message:'협업 문의 드립니다',consent:true},f.ctx);
  const row=f.store.get('socialInbox',r2.receiptId);assert.ok(row.replyDraft.length>0);
  f.store.put('socialInbox',row.id,{...row,replyDraft:'담당자가 고친 초안'});
  f.inquiries.submit({requestId:id2,name:'a',email:EMAIL,message:'협업 문의 드립니다',consent:true},f.ctx);
  assert.equal(f.store.get('socialInbox',row.id).replyDraft,'담당자가 고친 초안');
});

test('C12 [P1 #16]: 기본 한국어(locale 없음)와 ko 명시 재시도는 409가 아니라 같은 접수다',t=>{
  const f=socialFixture(t),id=f.request();
  const first=f.inquiries.submit({requestId:id,name:'a',email:EMAIL,message:'문의',consent:true},f.ctx);
  const again=f.inquiries.submit({requestId:id,name:'a',email:EMAIL,message:'문의',consent:true,locale:'ko'},f.ctx);
  assert.equal(again.duplicate,true);assert.equal(again.receiptId,first.receiptId);
  const id2=f.request();f.inquiries.submit({requestId:id2,name:'a',email:EMAIL,message:'문의',consent:true,locale:'ko'},f.ctx);
  assert.equal(f.inquiries.submit({requestId:id2,name:'a',email:EMAIL,message:'문의',consent:true},f.ctx).duplicate,true);
  assert.throws(()=>f.inquiries.submit({requestId:id2,name:'a',email:EMAIL,message:'문의',consent:true,locale:'en'},f.ctx),{status:409});
});

test('C12 [P1 #17 · 페이블 P2 #93]: 문의 삭제 · 보관 만료 때 분류 메타 · 접수 확인 기록을 같은 거래에서 지워 옛 접수 번호가 되살아나지 않는다',t=>{
  const f=socialFixture(t),id=f.request();
  const first=f.inquiries.submit({requestId:id,name:'a',email:EMAIL,message:'환불 부탁드립니다',consent:true},f.ctx);
  assert.ok(f.store.get('csTriageMeta',first.receiptId));assert.equal(f.store.all('csReceiptDispatches').filter(row=>row.inquiryId===first.receiptId).length,1);
  f.inquiries.remove({receiptId:first.receiptId,deleteToken:first.deleteToken},f.ctx);
  assert.equal(f.store.get('csTriageMeta',first.receiptId),null);assert.equal(f.store.all('csReceiptDispatches').filter(row=>row.inquiryId===first.receiptId).length,0);
  // 보관 기간(90일) 만료 정리도 같다.
  const id2=f.request(),second=f.inquiries.submit({requestId:id2,name:'a',email:EMAIL,message:'문의',consent:true},f.ctx);
  f.advanceHours(91*24);f.inquiries.maintain();
  assert.equal(f.store.get('csTriageMeta',second.receiptId),null);assert.equal(f.store.all('csReceiptDispatches').length,0);
});

test('C12 [P2 #21]: 직접 문의의 handoffCode는 실제 코드인지 확인해 잇고, 가짜 · 철회 코드는 400으로 받지 않는다',t=>{
  const g=storeFixtureWithHandoff(t);
  const created=g.handoff.create({sourceService:'boss-diagnosis',targetService:'inquiry',purpose:'inquiry-prefill',allowedFields:['role'],payload:{role:'owner'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-c12-0001'},{client:'c12'});
  const ok=g.social.inquiries.submit({requestId:g.social.request(),name:'a',email:EMAIL,message:'진단 결과로 문의합니다',consent:true,handoffCode:created.handoffCode},g.social.ctx);
  assert.equal(ok.handoffLinked,true);assert.equal(g.social.store.get('csTriageMeta',ok.receiptId).handoffCode,created.handoffCode);
  assert.throws(()=>g.social.inquiries.submit({requestId:g.social.request(),name:'a',email:EMAIL,message:'x',consent:true,handoffCode:'SYNK-ZZZZ-ZZZZ'},g.social.ctx),{status:400,code:'HANDOFF_NOT_LINKABLE'});
  g.handoff.withdraw({handoffCode:created.handoffCode,withdrawToken:created.withdrawToken},{client:'c12'});
  assert.throws(()=>g.social.inquiries.submit({requestId:g.social.request(),name:'a',email:EMAIL,message:'x',consent:true,handoffCode:created.handoffCode},g.social.ctx),{status:400});
  assert.equal(g.social.store.count('socialInbox'),1,'거절한 문의는 저장하지 않는다');
});
function storeFixtureWithHandoff(t){
  const holder={};
  const lazy={lookupCode:code=>holder.handoff.lookupCode(code)};
  const social=socialFixture(t,{handoff:lazy});
  holder.handoff=createCustomerHandoffService({store:social.store,clock:social.clock});
  return {social,handoff:holder.handoff};
}

// 홈페이지 양식(Google) 수집: 서버와 같은 onImported 규칙으로 잇는다.
async function websiteFixture(t,{items}){
  const f=storeFixture(t),mails=[],alerts=[];
  f.store.put('users','admin',{id:'admin',role:'admin',name:'관리자',active:true});
  let list=items;
  const tasks={options:u=>({channels:[{id:'room',kind:'self',companyUserIds:[u.id],taskAssignees:[{companyUserId:u.id,id:'tu'}]}]}),
    create:(u,input)=>({task:{id:'task-'+input.requestId,channelId:input.channelId,messageId:'m-'+input.requestId},message:{id:'m-'+input.requestId}}),
    find:()=>null,get:()=>null,remove:()=>({removed:true})};
  const reader={configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:f.clock()}),
    readPage:async({after}={})=>{const cutoff=after?Date.parse(after):NaN;const filtered=Number.isFinite(cutoff)?list.filter(item=>Date.parse(item.submittedAt||item.createdAt)>=cutoff):list;return {items:structuredClone(filtered),nextPageToken:null,questionMap:{}};},responseState:async()=>'present'};
  let triage=null;
  const service=createWebsiteInquiryService({store:f.store,reader,tasks,origin:'https://workspace.example.test',clock:f.clock,walRetryMs:[20],
    onImported:event=>triage.onInquiryReceived(buildWebsiteTriageEvent({...event,now:f.clock})),
    onErased:id=>triage.onInquiryErased(id)});
  triage=createCsTriageService({store:f.store,clock:f.clock,sendReceiptMail:mail=>{mails.push(mail);return {ok:true};},onUrgentAlert:event=>{alerts.push(event);return {ok:true};}});
  t.after(()=>service.close());
  await service.configure({id:'admin'},{enabled:true,revision:0});
  return {...f,service,triage,tasks,mails,alerts,set items(value){list=value;}};
}
const consentText='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
const formItem=(patch={})=>({responseId:'resp-1',email:EMAIL,type:'아카데미 · 한국어·AI 실무 교육',message:'안녕하세요 문의 드립니다',consent:consentText,createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z',...patch});

test('C10 [P1 #14]: Google 양식 원문 수정은 메일 없이 다시 분류해 일반 → 긴급 승격 알림을 보내고 FAQ 초안을 갱신한다',async t=>{
  const f=await websiteFixture(t,{items:[formItem()]});
  await f.service.tick({force:true});
  const id=f.store.all('websiteInquiries')[0].id;
  assert.equal(f.store.get('csTriageMeta',id).tier,'normal');assert.equal(f.mails.length,1);assert.equal(f.alerts.length,0);
  assert.equal(f.store.get('websiteInquiries',id).csTriaged,true);
  // 원문을 고쳐 환불 요청이 되면 긴급으로 올리고 텔레그램을 보낸다(접수 확인 메일은 다시 보내지 않는다).
  f.items=[formItem({message:'결제 오류로 환불 부탁드립니다',submittedAt:'2026-12-07T00:40:00.000Z'})];f.advanceHours(0.1);
  await f.service.tick({force:true});
  const meta=f.store.get('csTriageMeta',id);assert.equal(meta.tier,'urgent');assert.ok(meta.reclassifiedAt);assert.equal(f.alerts.length,1);assert.equal(f.mails.length,1);
  // 사람이 손대지 않은 초안은 FAQ 확정 초안으로 바뀐다.
  f.items=[formItem({message:'AI 강의 커리큘럼이 궁금합니다',submittedAt:'2026-12-07T00:50:00.000Z'})];f.advanceHours(0.1);
  await f.service.tick({force:true});
  assert.equal(f.store.get('csTriageMeta',id).tier,'faq');assert.equal(f.store.get('websiteInquiries',id).replyDraft,FAQ_DRAFTS.faq_ai_training);
  // 사람이 고친 초안은 덮지 않는다.
  const row=f.store.get('websiteInquiries',id);f.store.put('websiteInquiries',id,{...row,replyDraft:'직접 쓴 답',draftEdited:true});
  f.items=[formItem({message:'광고 가격이 궁금합니다',submittedAt:'2026-12-07T01:00:00.000Z'})];f.advanceHours(0.1);
  await f.service.tick({force:true});
  assert.equal(f.store.get('websiteInquiries',id).replyDraft,'직접 쓴 답');assert.equal(f.mails.length,1);
});

test('C9 [페이블 P3 #106] · C12: 처음 연결해 옛 응답을 읽어도 메일 · 텔레그램을 몰아 보내지 않고, 삭제하면 분류 메타 · 발송 기록이 사라진다',async t=>{
  const f=await websiteFixture(t,{items:[formItem({responseId:'old-1',message:'환불해 주세요',createdAt:'2026-11-01T00:00:00.000Z',submittedAt:'2026-11-01T00:00:00.000Z'})]});
  await f.service.tick({force:true});
  const id=f.store.all('websiteInquiries')[0].id;
  assert.equal(f.store.get('csTriageMeta',id).tier,'urgent');assert.equal(f.alerts.length,0);assert.equal(f.mails.length,0);
  const current=f.service.workspace({id:'admin'}).items[0];
  const {erasure}=await f.service.checkErase({id:'admin'},id,{revision:current.revision});
  f.service.erase({id:'admin'},id,{revision:current.revision,token:erasure.token});
  assert.equal(f.store.get('csTriageMeta',id),null);assert.equal(f.store.all('csReceiptDispatches').filter(row=>row.inquiryId===id).length,0);
});

// ---------- C11. 분류 정밀화 ----------
test('C11 [P1 #15 · P2 #20 · 페이블 P2 #56]: 권리 요청 · 장애 · 결제 오탐을 없애고 영문 · 몽골어를 잡으며 FAQ는 본문에서만 찾는다',()=>{
  const reasons=message=>urgentReasonsFor({message});
  // 오탐이 아니어야 하는 글(긴급 아님)
  for(const message of ['이메일로 답변 주세요. 행사가 중단된 건가요?','발달장애 아동 대상 수업이 있나요?','장애인 접근성 안내가 궁금해요','로그인 안내 메일을 못 받았어요','접속 안내 부탁드립니다',
    '예산은 500달러 정도입니다','500 USD budget','500 정도 생각해요','We have 500 employees','We need a crash course in AI','사전예약은 결제가 필요한가요?','결제 방법이 궁금해요','이름이 뭐예요? 삭제 버튼은 어디 있나요'])
    assert.deepEqual(reasons(message),[],message);
  assert.equal(privacyRightsRequested('이메일로 답변 주세요. 행사가 중단된 건가요?'),false);
  // 잡아야 하는 글
  const expect=[
    ['제 이름과 이메일을 삭제해 주세요','privacy_rights'],['내 정보 열람을 요청합니다','privacy_rights'],['마케팅 수신 동의 철회합니다','privacy_rights'],['개인정보 수집 중단해 주세요','privacy_rights'],
    ['Please remove my personal information','privacy_rights'],['I want to withdraw consent','privacy_rights'],['erase my email please','privacy_rights'],
    ['Миний хувийн мэдээллийг устгана уу','privacy_rights'],['мэдээллээ устгуулмаар байна','privacy_rights'],['зөвшөөрөл цуцлах','privacy_rights'],
    ['서비스 장애가 있어요','outage'],['로그인 안돼요','outage'],['접속 안 됩니다','outage'],['HTTP 500 에러가 납니다','outage'],['서버 500 떠요','outage'],['error 500 on checkout','outage'],
    ['The app crashed twice','outage'],['нэвтэрч чадахгүй байна','outage'],['апп ажиллахгүй байна','outage'],['алдаа 500 гарлаа','outage'],
    ['결제 오류가 났어요','payment_refund'],['이중 결제됐어요','payment_refund'],['카드 승인 취소 부탁','payment_refund'],['영수증 재발급 요청','payment_refund'],['I was charged twice','payment_refund'],
    ['payment did not go through','payment_refund'],['буцаалт хийнэ үү','payment_refund'],['давхар төлбөр','payment_refund'],
  ];
  for(const [message,reason]of expect)assert.ok(reasons(message).includes(reason),message+' → '+reasons(message));
  // FAQ는 고객 본문에서만(유형 제목으로는 고르지 않는다)
  assert.equal(faqFor({message:'협업 관련 문의',type:'SHIFT · 학교·기업·기관 AI 강의'}),null);
  const triage=classifyCsTriage({message:'일정 조율 부탁드립니다',type:'SHIFT · 학교·기업·기관 AI 강의',createdAt:'2026-12-07T00:00:00Z'});
  assert.equal(triage.tier,'normal');assert.equal(triage.dept,'ACADEMY');
  assert.equal(classifyCsTriage({message:'AI 강의 커리큘럼 알려주세요',createdAt:'2026-12-07T00:00:00Z'}).faqId,'faq_ai_training');
  assert.equal(inferDepartment({message:'주 고객은 일반 소비자예요'}),'ALL');
});

// ---------- C13. 24시간 승격 · 읽기 전용 · 대상 정확화 ----------
test('C13 [P1 #18 · #19 · 페이블 P1 #44 · P2 #51]: 미응답은 접수+24h 기준 · 읽기 전용 · 솔리오 글 제외 · 못 읽는 원문 따로 · assigned 포함 · 점검 표식 제외',t=>{
  const f=storeFixture(t),service=createCsTriageService({store:f.store,origin:'https://ws.example.test',clock:f.clock});
  service.onInquiryReceived({inquiryId:'web-urgent3h',source:'website-inquiry',message:'로그인 불가',createdAt:'2026-12-06T22:00:00.000Z'});
  f.store.put('socialInbox','web-urgent3h',{id:'web-urgent3h',source:'website-inquiry',status:'open',createdAt:'2026-12-06T22:00:00.000Z'});
  f.store.put('socialInbox','web-assigned',{id:'web-assigned',source:'website-inquiry',status:'assigned',createdAt:'2026-12-05T00:00:00.000Z'});
  f.store.put('socialInbox','web-resolved',{id:'web-resolved',source:'website-inquiry',status:'resolved',createdAt:'2026-12-01T00:00:00.000Z'});
  f.store.put('socialInbox','web-test',{id:'web-test',source:'website-inquiry',status:'open',createdAt:'2026-12-01T00:00:00.000Z'});
  f.store.setSecret('social-inquiry:web-test',{name:'점검',email:EMAIL,message:'[SYNK 기능 점검 · 실제 문의 아님] 접수 시험'});
  f.store.put('websiteInquiries','solio-1',{id:'solio-1',source:'solio-app',status:'new',classification:{category:'other'},payload:f.store.encrypt({email:EMAIL,message:'x',createdAt:'2026-12-01T00:00:00.000Z'})});
  f.store.put('websiteInquiries','broken-1',{id:'broken-1',status:'new',classification:{category:'lab'},payload:'not-a-valid-ciphertext',importedAt:'2026-12-01T00:00:00.000Z'});
  const result=service.listOverdue({nowIso:'2026-12-07T01:00:00.000Z'});
  assert.deepEqual(result.items.map(row=>row.id),['web-assigned']);assert.equal(result.unreadableCount,1);
  assert.equal(result.items[0].overdueHours,25);
  const admin=f.store.createUser({email:'admin@c13.example.test',name:'admin',role:'admin'});
  const afterUser=rawDocuments(f.store);
  const summary=service.summary(admin,{nowIso:'2026-12-07T01:00:00.000Z'});
  assert.equal(summary.urgentSlaBreached,1);assert.equal(summary.overdue.count,1);assert.equal(summary.open,2);assert.equal(summary.unreadableCount,1);
  assert.deepEqual(summary.deliveryHealth,{receiptMail:{mode:'off',ready:false,reason:'not_configured'},urgentTelegram:{configured:false}});
  assert.equal(rawDocuments(f.store),afterUser,'summary · listOverdue는 아무것도 쓰지 않는다');
  assert.equal(f.store.get('csTriageMeta','web-urgent3h').escalatedAt,null);
  // recordEscalation일 때만 처음 넘긴 시각을 남긴다.
  service.listOverdue({nowIso:'2026-12-08T00:00:00.000Z',recordEscalation:true});
  assert.equal(f.store.get('csTriageMeta','web-urgent3h').escalatedAt,'2026-12-08T00:00:00.000Z');
});

test('C7 · C13 HTTP: 관리자 요약에 접수 확인 메일 · 텔레그램 준비 상태가 있고, 데모 요청은 실제 장부를 읽지 못한다',async t=>{
  const f=await httpFixture(t);
  const summary=await f.staff('/api/cs-triage/summary');
  assert.equal(summary.status,200);assert.deepEqual(summary.data.deliveryHealth,{receiptMail:{mode:'custom',ready:true,reason:null},urgentTelegram:{configured:true}});
  for(const path of ['/api/cs-triage/summary','/api/consent-ledger','/api/cs-triage/overdue?demo=1']){
    const demo=await f.staff(path,{headers:{'X-SYNK-Demo':'1',Authorization:'Bearer '+OVERDUE_TOKEN}});
    assert.equal(demo.status,403,path);assert.equal(demo.data.code,'DEMO_FORBIDDEN');
  }
});

// ======================================================================
// Wave 3C 2차 교차 검수(아스트라 P0 3 · P1 15 · P2 6 + 페이블 P1 2 · P2) 마감 보완 재현
// ======================================================================
import {createOwnerAlertsService} from './owner-alerts.mjs';
import {createReceiptMailLimiter,crmInquiryHref} from './cs-triage.mjs';

const academyInput=(extra={})=>({sourceService:'studio-fit',targetService:'academy',purpose:'training-match',allowedFields:['goal'],payload:{goal:'AI 실무'},
  consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-r2-0001',...extra});

test('R2 A1 [아스트라 P0 #1 · 페이블 P2]: T2 차단은 부분 퍼센트 인코딩 · 복수형 · 체류자격 코드를 잡고 소비자 · 참여 권한 · 오픈 D-2 같은 말은 통과시킨다',t=>{
  for(const text of ['p%61ssport 할인 50%','%70assport%','%2570assport','visas','student visa','studentVisa','work visas','alien reg','residence permit','stay permit','immigration','arc_no','arcNumber','ARC-ID',
    'E-7','E7','F-2','f4','F-5','F-6','D-2','D-4','D-10','d2','D-2 비자 연장','오픈 D-2 비자 변경','비자','유학 비자','학생 비자','유학비자','여권','여 권','여권번호',
    '체류허가서','체류증','체류 자격','체류기간','체류 연장','외국인 등록','외국인등록증','사증','거소증','영주권','출입국','паспорт','виз','оршин суух'])assert.equal(t2Blocked(text),true,text);
  for(const text of ['advisable','소비자','주 고객은 일반 소비자예요','경비자동화','설비자동화','준비자료','참여 권한','참여권한','체류 증가','체류 인원 증가','오픈 D-2','행사 D-10','런칭 D-2','출시 D-4','공연 D-2',
    '할인 50%','100%','search','archive','f2f 미팅','e7e7e7 색상','가성비 자랑'])assert.equal(t2Blocked(text),false,text);
  // 실제 SHIFT 경계에서도 부분 인코딩된 서류 낱말은 403, 카운트다운은 통과.
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock});
  assert.throws(()=>service.create(shiftInput({idempotencyKey:'idem-r2-t2-01',payload:{...BOSS_PAYLOAD,bottleneck:'p%61ssport 할인 50%'}}),{client:'r2t2'}),{status:403,code:'T2_BOUNDARY_BLOCKED'});
  assert.equal(service.create(shiftInput({idempotencyKey:'idem-r2-t2-02',payload:{...BOSS_PAYLOAD,bottleneck:'오픈 D-2 준비자료 정리 · 참여 권한'}}),{client:'r2t2'}).ok,true);
});

test('R2 A3 [아스트라 P0 #3]: 90일 정리로 행이 지워져도 같은 요청 번호로 장부(감사 기록)를 덮어쓰지 않고 409',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock}),ctx={client:'r2p03'};
  const created=service.create(academyInput({idempotencyKey:'idem-r2-p03-01'}),ctx);
  service.withdraw({handoffCode:created.handoffCode,withdrawToken:created.withdrawToken},ctx);
  const before=f.store.get('customerConsentLedger',created.consentId);assert.equal(before.status,'withdrawn');
  f.advanceHours(98*24);service.maintain();
  assert.equal(f.store.get('customerHandoffs',created.handoffId),null,'끝난 행은 90일 뒤 지워진다');
  assert.throws(()=>service.create(academyInput({idempotencyKey:'idem-r2-p03-01'}),ctx),{status:409,code:'HANDOFF_IDEMPOTENCY_CONFLICT'});
  assert.deepEqual(f.store.get('customerConsentLedger',created.consentId),before,'과거 동의 · 철회 기록은 그대로');
  assert.equal(f.store.get('customerHandoffs',created.handoffId),null);
});

test('R2 A4 [아스트라 P1 #1 · 페이블 P3]: 미성년자 보호 과정은 숫자형 · 몽골 번호를 막고 hotel · excel · thumbnail 같은 칸 이름은 막지 않는다',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock}),ctx={client:'r2minor',rateChecked:true};let n=0;
  const minor=(payload,allowedFields=Object.keys(payload))=>service.create(academyInput({idempotencyKey:'idem-r2-minor-'+String(++n).padStart(3,'0'),minorSafeTrack:true,allowedFields,payload}),ctx);
  for(const payload of [{goal:99112233},{goal:1012345678},{goal:'9911-2233'},{goal:'몽골 번호 8811 2233'},{goal:'01012345678'},{goal:'010-1234-5678'},{goal:[{level:99112233}]}])
    assert.throws(()=>minor(payload,['goal']),{code:'MINOR_SAFE_FIELD_BLOCKED'},JSON.stringify(payload));
  for(const key of ['telNo','homeTel','tel','TEL','cellPhone','cell','mobile','phoneNumber','email','eMail','mailAddr','contact','birthDate','dob','address','marketingOptIn','adTracking','thirdPartyShare','ssn']){
    assert.throws(()=>minor({[key]:'x'}),{code:'MINOR_SAFE_FIELD_BLOCKED'},key);
    assert.throws(()=>minor({goal:'ok',nested:{[key]:'x'}},['goal']),{code:'MINOR_SAFE_FIELD_BLOCKED'},'내용 안 '+key);
  }
  for(const key of ['연락처','이메일','휴대폰'])assert.throws(()=>minor({goal:'ok',[key]:'x'},['goal']),{code:'MINOR_SAFE_FIELD_BLOCKED'},key);
  for(const key of ['hotel','excel','excelFile','thumbnail','thumbnailUrl','level','telescope','cellar'])assert.equal(minor({[key]:'ok'}).ok,true,key);
  assert.equal(minor({goal:'AI 기초 30시간',level:3,score:2026}).ok,true,'짧은 숫자 · 연도는 막지 않는다');
});

test('R2 A5 [아스트라 P1 #3]: 구판에서 원문이 남은 소비 행은 maintain()이 바로 원문을 파기한다',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock});
  const created=service.create(academyInput({idempotencyKey:'idem-r2-legacy1'}),{client:'r2l'});
  const row=f.store.get('customerHandoffs',created.handoffId);
  f.store.put('customerHandoffs',row.id,{...row,status:'consumed',consumedAt:f.clock()});
  assert.ok(f.store.get('customerHandoffs',row.id).encryptedPayload);
  const result=service.maintain();
  assert.equal(f.store.get('customerHandoffs',row.id).encryptedPayload,null);assert.equal(result.purged,1);
  assert.equal(f.store.get('customerHandoffs',row.id).status,'consumed');
});

test('R2 A5 [아스트라 P1 #4]: 5분 미만 남은 같은 요청 재시도도 중복으로 돌려주고, 새 요청의 5분 하한은 그대로다',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock}),ctx={client:'r2exp'};
  const expiresAt=new Date(Date.parse(f.clock())+6*60000).toISOString();
  const first=service.create(academyInput({idempotencyKey:'idem-r2-exp-01',expiresAt}),ctx);
  f.advanceHours(3/60);
  const again=service.create(academyInput({idempotencyKey:'idem-r2-exp-01',expiresAt}),ctx);
  assert.equal(again.duplicate,true);assert.equal(again.handoffCode,first.handoffCode);
  assert.throws(()=>service.create(academyInput({idempotencyKey:'idem-r2-exp-02',expiresAt}),ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.throws(()=>service.create(academyInput({idempotencyKey:'idem-r2-exp-03',expiresAt:'not-a-date'}),ctx),{status:400,code:'HANDOFF_INVALID'});
  assert.throws(()=>service.create(academyInput({idempotencyKey:'idem-r2-exp-04',expiresAt:new Date(Date.parse(f.clock())+31*86400000).toISOString()}),ctx),{status:400});
});

test('R2 A5 [아스트라 P2 #1]: 색인 미스는 store.count · 전체 훑기 없이 한 번의 조회로 끝난다',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock}),ctx={client:'r2o1'};
  service.create(academyInput({idempotencyKey:'idem-r2-o1-001'}),ctx);
  const count=f.store.count.bind(f.store),all=f.store.all.bind(f.store),get=f.store.get.bind(f.store);let counts=0,scans=0,gets=0;
  f.store.count=kind=>{counts++;return count(kind);};f.store.all=kind=>{if(kind==='customerHandoffs')scans++;return all(kind);};f.store.get=(kind,id)=>{gets++;return get(kind,id);};
  try{for(let i=0;i<5;i++)assert.throws(()=>service.preview({handoffCode:'SYNK-ZZZZ-ZZZ'+'ABCDE'[i]},ctx),{status:404});}
  finally{f.store.count=count;f.store.all=all;f.store.get=get;}
  assert.equal(counts,0);assert.equal(scans,0);assert.equal(gets,5,'미스 1건 = 색인 조회 1회');
});

test('R2 A5 [아스트라 P2 #3 · 페이블 P2]: 활성 상한은 DB 기준(여러 서버 인스턴스 공유)이고, 한 접속 주소는 활성 코드를 상한까지만 쥔다',t=>{
  const f=storeFixture(t);
  const a=createCustomerHandoffService({store:f.store,clock:f.clock,maxActiveHandoffs:4,maxActivePerClient:2});
  const b=createCustomerHandoffService({store:f.store,clock:f.clock,maxActiveHandoffs:4,maxActivePerClient:2});
  a.create(academyInput({idempotencyKey:'idem-r2-cap-01'}),{client:'x1'});
  b.create(academyInput({idempotencyKey:'idem-r2-cap-02'}),{client:'x2'});
  // 같은 주소의 세 번째 활성 코드는 인스턴스가 달라도 429
  a.create(academyInput({idempotencyKey:'idem-r2-cap-03'}),{client:'x1'});
  assert.throws(()=>b.create(academyInput({idempotencyKey:'idem-r2-cap-04'}),{client:'x1'}),{status:429,code:'HANDOFF_CAPACITY_EXCEEDED'});
  b.create(academyInput({idempotencyKey:'idem-r2-cap-05'}),{client:'x3'});
  // 전체 4건이 찼으면 어느 인스턴스든 메모리 캐시와 무관하게 503
  assert.throws(()=>a.create(academyInput({idempotencyKey:'idem-r2-cap-06'}),{client:'x4'}),{status:503,code:'HANDOFF_CAPACITY_EXCEEDED'});
  assert.throws(()=>b.create(academyInput({idempotencyKey:'idem-r2-cap-07'}),{client:'x5'}),{status:503});
  assert.equal(f.store.count('customerHandoffs'),4);
  // 하나를 쓰면(소비) 자리가 난다.
  a.redeem({handoffCode:f.store.all('customerHandoffs')[0].handoffCode,targetService:'academy'},{client:'x9'});
  assert.equal(b.create(academyInput({idempotencyKey:'idem-r2-cap-08'}),{client:'x6'}).ok,true);
  assert.ok(f.store.all('customerHandoffs').every(row=>{
    const nonCipher={...row,encryptedPayload:null};
    return /^[a-f0-9]{64}$/.test(row.clientKey)&&!Object.hasOwn(row,'client')&&!Object.hasOwn(row,'clientIp')&&!Object.hasOwn(row,'ip')&&!JSON.stringify(nonCipher).includes('x1');
  }),'접속 주소는 원문 필드 없이 64자 HMAC으로만 남는다');
});

test('R2 A5 [아스트라 P2 #4]: 사용 기한이 지난 코드는 소비했더라도 새 문의에 잇지 않는다',t=>{
  const f=storeFixture(t),service=createCustomerHandoffService({store:f.store,clock:f.clock}),ctx={client:'r2link'};
  const created=service.create(academyInput({idempotencyKey:'idem-r2-link-1',expiresAt:new Date(Date.parse(f.clock())+10*60000).toISOString()}),ctx);
  service.redeem({handoffCode:created.handoffCode,targetService:'academy'},ctx);
  assert.equal(service.lookupCode(created.handoffCode).linkable,true);assert.equal(service.isLinkable(created.handoffCode),true);
  f.advanceHours(1);
  assert.deepEqual([service.lookupCode(created.handoffCode).status,service.lookupCode(created.handoffCode).linkable,service.isLinkable(created.handoffCode)],['expired',false,false]);
  assert.equal(service.preview({handoffCode:created.handoffCode},ctx).status,'expired');
  const triage=createCsTriageService({store:f.store,clock:f.clock,handoff:service});
  const result=triage.onInquiryReceived({inquiryId:'web-r2-link',message:'문의',handoffCode:created.handoffCode});
  assert.equal(result.handoffLinked,false);assert.equal(result.handoffStatus,'expired');
});

test('R2 B6 [아스트라 P1 #2]: 공개 핸드오프 라우트는 로그인 고객 세션이 있을 때만 verifiedCustomerKey를 넘긴다',async()=>{
  for(const [resolver,expected]of [[async()=>'synk_11111111-1111-4111-8111-111111111111','synk_11111111-1111-4111-8111-111111111111'],[async()=>null,undefined],
    [async()=>{throw new Error('identity down');},undefined],[()=>'bad key with spaces',undefined],[undefined,undefined]]){
    const contexts=[],sent=[];
    const routes=createCsHandoffRoutes({handoff:{checkRate:()=>{},create:(input,context)=>{contexts.push(context);return {ok:true,duplicate:false};}},csTriage:{},tracking:{allowOrigin:()=>false},
      body:async req=>req.body,send:(res,status,data)=>sent.push({status,data}),origin:'https://workspace.example.test',clientAddress:()=>'1.2.3.4',resolveCustomerKey:resolver});
    await routes.publicRoutes(fakeReq({origin:'https://synk.im',body:{x:1}}),{setHeader(){},writeHead(){},end(){}},{url:new URL('https://workspace.example.test/api/public/handoff')});
    assert.equal(sent[0].status,201);assert.equal(contexts[0].verifiedCustomerKey,expected);
  }
  // 실제 서비스: 로그인 고객 값으로 만든 행은 확인된 행이 되고, 비로그인(공개) 요청은 확인 안 됨으로 남는다.
  const root=await mkdtemp(join(tmpdir(),'synk-r2-route-'));
  try{
    const store=new Store(root),service=createCustomerHandoffService({store});
    let key=null;const sent=[];
    const routes=createCsHandoffRoutes({handoff:service,csTriage:{},tracking:{allowOrigin:()=>false},body:async req=>req.body,send:(res,status,data)=>sent.push({status,data}),
      origin:'https://workspace.example.test',clientAddress:()=>'1.2.3.4',resolveCustomerKey:async()=>key});
    const post=body=>routes.publicRoutes(fakeReq({origin:'https://synk.im',body}),{setHeader(){},writeHead(){},end(){}},{url:new URL('https://workspace.example.test/api/public/handoff')});
    await post(academyInput({idempotencyKey:'idem-r2-route-1'}));key='synk_customer_0001';await post(academyInput({idempotencyKey:'idem-r2-route-2'}));
    const rows=store.all('customerHandoffs').sort((x,y)=>x.createdAt.localeCompare(y.createdAt)||0);
    assert.deepEqual(sent.map(row=>row.status),[201,201]);
    assert.deepEqual(store.all('customerHandoffs').map(row=>row.customerKeyVerified).sort(),[false,true]);
    void rows;service.stop();store.close();
  }finally{await rm(root,{recursive:true,force:true});}
});

test('R2 B7 [아스트라 P1 #5 · 페이블 P2]: 접수 확인 메일은 문의 id 전체로 중계 키를 만들고, 주소당 24시간 1통 · 하루 40통을 넘으면 rate_limited(접수는 그대로)',async t=>{
  const f=storeFixture(t),calls=[];let verdict={kind:'sent'};
  const pulseMail={active:()=>true,sendDirect:async input=>{calls.push(input);return verdict;}};
  f.store.put('pulseMailSettings','main',{id:'main',connection:{state:'ok',capabilities:['cs-receipt']}});
  const send=defaultCsReceiptMail(pulseMail,{store:f.store,env:{},clock:f.clock});
  const mail=(to,inquiryId)=>({to,subject:'[SYNK] 문의가 정상 접수되었습니다',text:'본문',receiptNo:'CS-261207-ABC123',inquiryId});
  // 접수 번호(6자리)가 같아도 문의 id가 다르면 키가 다르다.
  assert.deepEqual(await send(mail('a@example.test','web-'+'1'.repeat(64))),{ok:true,mailStatus:'sent'});
  assert.deepEqual(await send(mail('b@example.test','web-'+'2'.repeat(64))),{ok:true,mailStatus:'sent'});
  assert.deepEqual(calls.map(row=>row.key),['cs-receipt:web-'+'1'.repeat(64),'cs-receipt:web-'+'2'.repeat(64)]);
  assert.ok(calls.every(row=>row.key.length<=160));
  // 같은 주소는 24시간에 1통(대소문자 · 공백 무시)
  assert.deepEqual(await send(mail(' A@Example.test ','web-'+'3'.repeat(64))),{ok:false,mailStatus:'rate_limited'});assert.equal(calls.length,2);
  // 보내지 못한 몫은 돌려놓는다(실패 뒤 재시도는 다시 보낼 수 있다).
  verdict={kind:'retry'};assert.deepEqual(await send(mail('c@example.test','web-'+'4'.repeat(64))),{ok:false,mailStatus:'failed'});
  verdict={kind:'sent'};assert.deepEqual(await send(mail('c@example.test','web-'+'4'.repeat(64))),{ok:true,mailStatus:'sent'});
  f.advanceHours(24.1);
  assert.deepEqual(await send(mail('a@example.test','web-'+'5'.repeat(64))),{ok:true,mailStatus:'sent'},'24시간 뒤에는 다시 보낸다');
  assert.ok(!rawDocuments(f.store).includes('a@example.test')&&!rawDocuments(f.store).toLowerCase().includes('a@example.test'),'주소 원문은 남지 않는다');
  // 전체 하루 40통
  const limiter=createReceiptMailLimiter({store:f.store,clock:f.clock});
  f.advanceHours(48);
  for(let i=0;i<40;i++)assert.equal(limiter.reserve(`user${i}@example.test`).ok,true,String(i));
  assert.deepEqual(limiter.reserve('user40@example.test'),{ok:false,reason:'daily'});
  // 고정 접수 확인 기록에는 rate_limited로 남고, 다시 보내지 않으며 접수 자체는 정상이다.
  const sendMail=async()=>({ok:false,mailStatus:'rate_limited'});
  const first=dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-rl',receiptNo:'CS-RL',receivedAt:f.clock(),idempotencyKey:'key-r2-rl',sendMail,recipientEmail:EMAIL,clock:f.clock});
  await new Promise(r=>setImmediate(r));
  assert.equal(first.duplicate,false);assert.equal(f.store.all('csReceiptDispatches').find(row=>row.inquiryId==='inq-r2-rl').mailStatus,'rate_limited');
  assert.equal(dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-rl',receiptNo:'CS-RL',receivedAt:f.clock(),idempotencyKey:'key-r2-rl',sendMail,recipientEmail:EMAIL,retryFailed:true,clock:f.clock}).duplicate,true);
});

test('R2 B8 [아스트라 P1 #15 · 페이블 P2]: 긴급 알림 · 미응답 링크는 CRM 문의함의 그 문의를 바로 열고, 작업실 알림은 「긴급 고객 문의」 제목 · 문의함 링크다',t=>{
  assert.equal(crmInquiryHref('https://ws.example.test/','web-a b'),'https://ws.example.test/?tab=crm&section=inquiries&inquiryId=web-a%20b');
  assert.match(formatUrgentTelegramAlert({receiptNo:'CS-1',urgentReasons:['outage'],dept:'ALL',receivedAt:'2026-12-07T01:00:00Z',origin:'https://ws.example.test',inquiryId:'web-1'}),
    /확인: https:\/\/ws\.example\.test\/\?tab=crm&section=inquiries&inquiryId=web-1$/);
  const f=storeFixture(t);
  const admin=f.store.createUser({email:'owner@r2.example.test',name:'owner',role:'admin'});
  f.store.put('settings','workspaceOwner',{userId:admin.id});
  const ownerAlerts=createOwnerAlertsService({store:f.store,clock:f.clock});
  const service=createCsTriageService({store:f.store,origin:'https://ws.example.test',clock:f.clock,ownerAlerts});
  service.onInquiryReceived({inquiryId:'web-r2-owner',message:'환불 요청합니다'});
  const notice=ownerAlerts.list(admin).notifications.find(row=>row.text.includes('긴급 CS'));
  assert.equal(notice.title,'긴급 고객 문의');assert.equal(notice.href,'/?tab=crm&section=inquiries&inquiryId=web-r2-owner');
  ownerAlerts.record({actorId:null,action:'synk-grant',text:'다른 알림'});
  assert.equal(ownerAlerts.list(admin).notifications.find(row=>row.text==='다른 알림').href,'/?tab=admin','다른 알림은 그대로');
});

test('R2 C9 [페이블 P1 #1 · #2 · 아스트라 P1 #14 · 페이블 P2]: 조사 붙은 결제 · 장애 · 권리 요청을 잡고 장애 · 500 · 멈춤 · 중단 · 정가 · 비자 오탐을 없앤다',()=>{
  const reasons=message=>urgentReasonsFor({message});
  const expect=[
    ['결제가 안 돼요','payment_refund'],['결제가 두 번 됐어요','payment_refund'],['결제를 취소하고 싶어요','payment_refund'],['결제에 문제가 있어요','payment_refund'],['결제가 안되네요','payment_refund'],
    ['카드 승인이 실패했어요','payment_refund'],['refund please','payment_refund'],['chargeback 요청','payment_refund'],['payment failed','payment_refund'],['төлбөр буцаах','payment_refund'],['төлбөрийн алдаа','payment_refund'],
    ['로그인이 안 돼요','outage'],['접속이 안 됩니다','outage'],['접속이 불가합니다','outage'],['로그인도 안돼요','outage'],['서비스에 장애가 있어요','outage'],['HTTP 500 에러','outage'],['서버 에러 500','outage'],
    ['앱이 멈춤','outage'],['결제 화면 먹통','outage'],['The site is down','outage'],['app down','outage'],['cannot log in','outage'],['the app crashed','outage'],['500 error on save','outage'],
    ['нэвтэрч чадахгүй','outage'],['холбогдохгүй байна','outage'],['алдаа 500','outage'],
    ['제 정보를 삭제해 주세요','privacy_rights'],['저의 정보 삭제 요청','privacy_rights'],['회원 정보 열람 요청','privacy_rights'],['계정 탈퇴하고 싶어요','privacy_rights'],['계정을 지워 주세요','privacy_rights'],
    ['전화번호 파기 부탁','privacy_rights'],['마케팅 수신 거부합니다','privacy_rights'],['광고 수신 동의 철회','privacy_rights'],['안내 메일 중단해 주세요','privacy_rights'],['연락 거부합니다','privacy_rights'],['동의 철회','privacy_rights'],
    ['Please access my personal data','privacy_rights'],['export my data','privacy_rights'],['copy my information','privacy_rights'],['access to my personal information','privacy_rights'],['delete my account','privacy_rights'],
    ['Миний нэрийг устгана уу','privacy_rights'],['Миний мэдээллийг устгана уу','privacy_rights'],['хувийн мэдээлэл устгах','privacy_rights'],['зөвшөөрлөө цуцлах','privacy_rights'],
  ];
  for(const [message,reason]of expect)assert.ok(reasons(message).includes(reason),message+' → '+reasons(message));
  for(const message of ['접속 안내 부탁드립니다','로그인 안내 메일','발달 장애 아동 수업','시각 장애 접근성','청각 장애','지체 장애','정신 장애','학습 장애','언어 장애','장애 인식 개선 교육','장애인 고용',
    '설문 응답 500건 분석','500명 규모 행사','화면 멈춤 효과 영상','마케팅 캠페인을 잠시 중단하고 싶어요','결제 방법이 궁금해요','사전예약은 결제가 필요한가요?','crash course 문의','We are 500 people'])
    assert.deepEqual(reasons(message),[],message);
  assert.equal(privacyRightsRequested('마케팅 캠페인을 잠시 중단하고 싶어요'),false);
  // FAQ · 부서 오탐
  for(const message of ['수정가능한가요?','일정가능한 날 알려주세요','측정가능한 지표가 있나요'])assert.equal(faqFor({message}),null,message);
  assert.equal(faqFor({message:'광고 정가가 얼마인가요'}),'faq_ad_pricing');
  for(const message of ['경비자동화 문의','설비자동화 견적이 궁금해요','준비자료 공유'])assert.notEqual(inferDepartment({message}),'LIFE',message);
  assert.equal(inferDepartment({message:'학생 비자 문의'}),'LIFE');
});

test('R2 C10 [아스트라 P1 #6]: 보내는 중(sending · queued)으로 5분 넘게 멈춘 접수 확인은 retryFailed로 다시 잡아 보낸다',async t=>{
  const f=storeFixture(t),sent=[];
  const stuck=()=>{sent.push('stuck');return new Promise(()=>{});};
  const first=dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-stale',receiptNo:'CS-ST',receivedAt:f.clock(),idempotencyKey:'key-r2-stale',sendMail:stuck,recipientEmail:EMAIL,clock:f.clock});
  assert.equal(first.record.mailStatus,'queued');
  const ok=mail=>{sent.push(mail.subject);return {ok:true};};
  assert.equal(dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-stale',receiptNo:'CS-ST',receivedAt:f.clock(),idempotencyKey:'key-r2-stale',sendMail:ok,recipientEmail:EMAIL,retryFailed:true,clock:f.clock}).duplicate,true,'5분 안은 그대로');
  f.advanceHours(6/60);
  assert.equal(dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-stale',receiptNo:'CS-ST',receivedAt:f.clock(),idempotencyKey:'key-r2-stale',sendMail:ok,recipientEmail:EMAIL,clock:f.clock}).duplicate,true,'retryFailed 없이는 다시 안 보낸다');
  const again=dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-stale',receiptNo:'CS-ST',receivedAt:f.clock(),idempotencyKey:'key-r2-stale',sendMail:ok,recipientEmail:EMAIL,retryFailed:true,clock:f.clock});
  assert.equal(again.duplicate,false);assert.equal(again.retried,true);assert.equal(again.record.mailStatus,'sent');assert.equal(sent.length,2);
  // sending으로 멈춘 줄도 같다.
  const row=f.store.all('csReceiptDispatches')[0];f.store.put('csReceiptDispatches',row.id,{...row,mailStatus:'sending',dispatchedAt:new Date(Date.parse(f.clock())-10*60000).toISOString()});
  assert.equal(dispatchFixedReceipt({store:f.store,inquiryId:'inq-r2-stale',receiptNo:'CS-ST',receivedAt:f.clock(),idempotencyKey:'key-r2-stale',sendMail:ok,recipientEmail:EMAIL,retryFailed:true,clock:f.clock}).duplicate,false);
});

test('R2 C10 [아스트라 P1 #7 · #8]: 첫 분류가 실패한 같은 응답은 다시 분류하고, 유형만 바뀐 수정도 다시 분류하며, 손대지 않은 FAQ 초안은 덮지 않는다',async t=>{
  const f=await websiteFixture(t,{items:[formItem({message:'교육 앱 출시일이 언제인가요?'})]});
  const real=f.triage.onInquiryReceived;f.triage.onInquiryReceived=()=>{throw new Error('triage down');};
  await f.service.tick({force:true});
  const id=f.store.all('websiteInquiries')[0].id;
  assert.notEqual(f.store.get('websiteInquiries',id).csTriaged,true);assert.equal(f.store.get('csTriageMeta',id),null);
  // 같은 응답(지문 같음)을 다시 읽으면 분류를 되살린다.
  f.triage.onInquiryReceived=real;f.advanceHours(0.1);await f.service.tick({force:true});
  assert.equal(f.store.get('websiteInquiries',id).csTriaged,true);assert.equal(f.store.get('csTriageMeta',id).tier,'faq');assert.equal(f.mails.length,1);
  assert.equal(f.store.get('websiteInquiries',id).replyDraft,FAQ_DRAFTS.faq_launch_schedule);
  // 본문은 같고 유형만 바뀐 수정: 다시 분류해 부서가 바뀐다(메일은 다시 보내지 않는다).
  assert.equal(f.store.get('csTriageMeta',id).dept,'ACADEMY');
  f.items=[formItem({message:'교육 앱 출시일이 언제인가요?',type:'마케팅 · 광고·브랜딩·자동화',submittedAt:'2026-12-07T00:40:00.000Z'})];f.advanceHours(0.1);
  await f.service.tick({force:true});
  assert.equal(f.store.get('csTriageMeta',id).dept,'MARKETING');assert.equal(f.mails.length,1);
  assert.equal(f.store.get('websiteInquiries',id).replyDraft,FAQ_DRAFTS.faq_launch_schedule,'FAQ 초안은 일반 부서 초안으로 덮이지 않는다');
  // 분류와 무관한 칸(이메일)만 바뀌어도 FAQ 초안은 그대로다.
  f.items=[formItem({message:'교육 앱 출시일이 언제인가요?',type:'마케팅 · 광고·브랜딩·자동화',email:'changed@example.test',submittedAt:'2026-12-07T00:50:00.000Z'})];f.advanceHours(0.1);
  await f.service.tick({force:true});
  assert.equal(f.store.get('websiteInquiries',id).replyDraft,FAQ_DRAFTS.faq_launch_schedule);
});

test('R2 C10 [아스트라 P1 #10]: 환불 → 일반 → 접속 불가처럼 다시 긴급이 되거나 새 긴급 사유가 붙으면 새 경보를 보낸다',t=>{
  const f=storeFixture(t),alerts=[],owner=[];
  const service=createCsTriageService({store:f.store,clock:f.clock,ownerAlerts:{record:row=>{owner.push(row);return row;}},onUrgentAlert:event=>{alerts.push(event);return {ok:true};}});
  service.onInquiryReceived({inquiryId:'web-r2-re',message:'환불 부탁드립니다'});
  assert.equal(alerts.length,1);
  service.onInquiryReceived({inquiryId:'web-r2-re',message:'일정 문의입니다',reclassifyOnly:true});assert.equal(alerts.length,1);
  service.onInquiryReceived({inquiryId:'web-r2-re',message:'로그인이 안 돼요',reclassifyOnly:true});
  assert.equal(alerts.length,2);assert.deepEqual(alerts[1].urgentReasons,['outage']);assert.equal(owner.length,2);
  // 같은 사유로 다시 분류되면 다시 보내지 않는다. 사유가 새로 붙으면 보낸다.
  service.onInquiryReceived({inquiryId:'web-r2-re',message:'로그인이 안 돼요!',reclassifyOnly:true});assert.equal(alerts.length,2);
  service.onInquiryReceived({inquiryId:'web-r2-re',message:'로그인이 안 돼요. 환불도 해 주세요',reclassifyOnly:true});assert.equal(alerts.length,3);
  service.onInquiryReceived({inquiryId:'web-r2-re',message:'로그인이 안 돼요. 환불도 해 주세요'});assert.equal(alerts.length,3,'재호출은 다시 안 보낸다');
});

test('R2 C10 [아스트라 P1 #9]: 24시간 지난 양식 응답을 지금 고쳐 긴급이 되면 서버는 텔레그램을 억제하지 않는다',async t=>{
  const root=await mkdtemp(join(tmpdir(),'synk-r2-form-'));
  let time='2026-12-07T01:00:00.000Z',items=[formItem({responseId:'r2-old',message:'일정 문의드립니다',createdAt:'2026-12-01T00:00:00.000Z',submittedAt:'2026-12-01T00:00:00.000Z'})];
  const alerts=[],mails=[];
  const reader={configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:time}),readPage:async()=>({items:structuredClone(items),nextPageToken:null,questionMap:{}}),responseState:async()=>'present'};
  const app=createCompanyApp({dataDir:root,port:0,allowTestHost:true,schedule:false,clock:()=>time,websiteInquiryReader:reader,
    onCsUrgentAlert:event=>{alerts.push(event);return {ok:true};},sendCsReceiptMail:mail=>{mails.push(mail);return {ok:true};}});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();await rm(root,{recursive:true,force:true});});
  const admin=app.store.createUser({name:'합성 관리자',email:'admin@r2-form.example.test',role:'admin'}),token=app.store.mint('session',admin.id,{csrfToken:'synthetic-csrf'},30);
  const post=(path,body)=>fetch(base+path,{method:'POST',headers:{Cookie:'synk_company_session='+token,Origin:app.origin,'X-CSRF-Token':'synthetic-csrf','Content-Type':'application/json'},body:JSON.stringify(body)})
    .then(async response=>({status:response.status,data:await response.json()}));
  assert.equal((await post('/api/website-inquiries/configure',{enabled:true,revision:0})).status,200);
  await post('/api/website-inquiries/collect',{});
  const id=app.store.all('websiteInquiries')[0].id;
  assert.equal(app.store.get('csTriageMeta',id).tier,'normal');assert.equal(mails.length,0,'옛 응답에는 접수 확인 메일을 보내지 않는다');
  items=[formItem({responseId:'r2-old',message:'결제 오류로 환불 부탁드립니다',createdAt:'2026-12-01T00:00:00.000Z',submittedAt:'2026-12-07T00:59:00.000Z'})];
  time='2026-12-07T01:10:00.000Z';
  await post('/api/website-inquiries/collect',{});
  const meta=app.store.get('csTriageMeta',id);
  assert.equal(meta.tier,'urgent');assert.equal(meta.telegramSuppressedAt??null,null);assert.ok(meta.telegramNotifiedAt);
  assert.equal(alerts.length,1);assert.equal(mails.length,0);
});

test('R2 C10 [아스트라 P1 #11 · #12]: 텔레그램은 거래로 먼저 잡은 호출만 보내고(5분 뒤 풀림), 작업실 알림은 record()가 줄을 돌려줄 때만 적는다',async t=>{
  const f=storeFixture(t),alerts=[];let resolveFirst,ownerResult=null;
  const service=createCsTriageService({store:f.store,clock:f.clock,ownerAlerts:{record:()=>ownerResult},
    onUrgentAlert:event=>{alerts.push(event);return alerts.length===1?new Promise(r=>{resolveFirst=r;}):{ok:true};}});
  service.onInquiryReceived({inquiryId:'web-r2-tg',message:'환불 부탁드립니다'});
  assert.ok(f.store.get('csTriageMeta','web-r2-tg').telegramInFlightAt);
  // 첫 발송이 끝나기 전에 같은 문의가 다시 와도 두 번 보내지 않는다.
  service.onInquiryReceived({inquiryId:'web-r2-tg',message:'환불 부탁드립니다'});
  service.onInquiryReceived({inquiryId:'web-r2-tg',message:'환불 부탁드립니다'});
  assert.equal(alerts.length,1);
  // 회사 주인이 없어 record()가 null이면 작업실 알림은 보냈다고 적지 않는다.
  assert.equal(f.store.get('csTriageMeta','web-r2-tg').ownerAlertNotifiedAt,null);
  resolveFirst({ok:true});await new Promise(r=>setImmediate(r));
  let meta=f.store.get('csTriageMeta','web-r2-tg');assert.ok(meta.telegramNotifiedAt);assert.equal(meta.telegramInFlightAt,null);assert.equal(meta.urgentNotifiedAt,null);
  ownerResult={id:'row'};service.onInquiryReceived({inquiryId:'web-r2-tg',message:'환불 부탁드립니다'});
  meta=f.store.get('csTriageMeta','web-r2-tg');assert.ok(meta.ownerAlertNotifiedAt);assert.ok(meta.urgentNotifiedAt);assert.equal(alerts.length,1);
  // 비동기 실패면 잡은 표시를 풀어 다음 호출이 다시 보낸다. 끝나지 않은 채 5분이 지나도 풀린다.
  const g=storeFixture(t),sent=[];let mode='fail';
  const other=createCsTriageService({store:g.store,clock:g.clock,onUrgentAlert:event=>{sent.push(event);return mode==='fail'?Promise.resolve({ok:false}):mode==='hang'?new Promise(()=>{}):{ok:true};}});
  other.onInquiryReceived({inquiryId:'web-r2-tg2',message:'환불'});await new Promise(r=>setImmediate(r));
  assert.equal(g.store.get('csTriageMeta','web-r2-tg2').telegramInFlightAt,null);
  mode='hang';other.onInquiryReceived({inquiryId:'web-r2-tg2',message:'환불'});assert.equal(sent.length,2);
  other.onInquiryReceived({inquiryId:'web-r2-tg2',message:'환불'});assert.equal(sent.length,2,'보내는 중이면 기다린다');
  g.advanceHours(6/60);mode='ok';other.onInquiryReceived({inquiryId:'web-r2-tg2',message:'환불'});
  assert.equal(sent.length,3);assert.ok(g.store.get('csTriageMeta','web-r2-tg2').telegramNotifiedAt);
  // 동기 예외도 잡은 표시를 남기지 않는다.
  const h=storeFixture(t);let calls=0;
  const thrower=createCsTriageService({store:h.store,clock:h.clock,onUrgentAlert:()=>{calls++;if(calls===1)throw new Error('down');return {ok:true};}});
  thrower.onInquiryReceived({inquiryId:'web-r2-tg3',message:'환불'});assert.equal(h.store.get('csTriageMeta','web-r2-tg3').telegramInFlightAt,null);
  thrower.onInquiryReceived({inquiryId:'web-r2-tg3',message:'환불'});assert.equal(calls,2);assert.ok(h.store.get('csTriageMeta','web-r2-tg3').telegramNotifiedAt);
});

test('R2 C10 [아스트라 P1 #13]: 직접 문의 중복 재시도는 그사이 철회 · 만료된 연결 코드를 이어졌다고 하지 않는다',t=>{
  const g=storeFixtureWithHandoff(t);
  const created=g.handoff.create({sourceService:'boss-diagnosis',targetService:'inquiry',purpose:'inquiry-prefill',allowedFields:['role'],payload:{role:'owner'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-r2-p13-01'},{client:'r2p13'});
  const requestId=g.social.request(),input={requestId,name:'a',email:EMAIL,message:'진단 결과로 문의합니다',consent:true,handoffCode:created.handoffCode};
  assert.equal(g.social.inquiries.submit(input,g.social.ctx).handoffLinked,true);
  assert.equal(g.social.inquiries.submit(input,g.social.ctx).handoffLinked,true,'유효한 동안의 재시도는 그대로 이어짐');
  g.handoff.withdraw({handoffCode:created.handoffCode,withdrawToken:created.withdrawToken},{client:'r2p13'});
  const retry=g.social.inquiries.submit(input,g.social.ctx);
  assert.equal(retry.duplicate,true);assert.equal(retry.handoffLinked,false);
  // 고객응대관도 지금 상태로 답한다.
  assert.equal(g.social.triage.onInquiryReceived({inquiryId:retry.receiptId,message:'x'}).handoffLinked,false);
});

// ---------- R3 공식 GPT 교차 검수(GA1~GA6 · GB1~GB12) 회귀 검증 ----------
test('R3 GA1: 로그인 고객 생성(/api/customer/handoff)은 Path=/api/customer 쿠키와 CSRF를 검증하고 같은 고객 2건 연쇄 철회가 동작한다',async t=>{
  const f=storeFixture(t),handoff=createCustomerHandoffService({store:f.store,clock:f.clock});
  const origin='http://127.0.0.1';
  const sessionCookie='synk_customer_session='+'a'.repeat(43),csrf='c'.repeat(43);
  const customerIdentity={
    authenticate:async req=>{
      const cookie=String(req.headers.cookie||'');
      if(!cookie.includes(sessionCookie))throw Object.assign(new Error('login required'),{status:401,code:'CUSTOMER_IDENTITY_REJECTED'});
      return {user:{id:'synk:11111111-1111-4111-8111-111111111111',kind:'customer'},csrfToken:csrf};
    },
    requireCsrf:(req,auth)=>{
      if(req.headers.origin!==origin||req.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('csrf'),{status:403,code:'CUSTOMER_CSRF'});
    },
    isCurrent:()=>true,
  };
  const bodyJson=async req=>{const chunks=[];for await(const c of req)chunks.push(c);return JSON.parse(Buffer.concat(chunks).toString('utf8'));};
  const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  let serverOrigin=origin;
  let routes=null;
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,serverOrigin);
    if(await routes.customerRoutes(req,res,{url}))return;
    if(await routes.publicRoutes(req,res,{url}))return;
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  serverOrigin='http://127.0.0.1:'+server.address().port;
  customerIdentity.requireCsrf=(req,auth)=>{if(req.headers.origin!==serverOrigin||req.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('csrf'),{status:403,code:'CUSTOMER_CSRF'});};
  routes=createCsHandoffRoutes({handoff,csTriage:{},tracking:{allowOrigin:()=>false},body:bodyJson,send,origin:serverOrigin,clientAddress:()=>'127.0.0.1',customerIdentity});
  // 브라우저 Path=/api/customer 쿠키 전송 규칙 시뮬레이션
  const cookieForPath=pathname=>pathname==='/api/customer'||pathname.startsWith('/api/customer/')?sessionCookie:'';
  const call=(pathname,payload,extraHeaders={})=>fetch(serverOrigin+pathname,{method:'POST',headers:{'Content-Type':'application/json',Origin:serverOrigin,...(cookieForPath(pathname)?{Cookie:cookieForPath(pathname)}:{}),...extraHeaders},body:JSON.stringify(payload)}).then(async r=>({status:r.status,data:await r.json()}));
  // CSRF 없으면 403, 쿠키 없으면 401
  assert.equal((await call('/api/customer/handoff',academyInput({idempotencyKey:'idem-r3-ga1-01'}))).status,403);
  assert.equal((await fetch(serverOrigin+'/api/customer/handoff',{method:'POST',headers:{'Content-Type':'application/json',Origin:serverOrigin,'X-CSRF-Token':csrf},body:JSON.stringify(academyInput({idempotencyKey:'idem-r3-ga1-01'}))})).status,401);
  // 로그인 고객으로 같은 목적 코드 2건 생성 → 둘 다 customerKeyVerified:true → 2번째 철회 시 1번째 암호문까지 연쇄 파기
  const first=await call('/api/customer/handoff',academyInput({idempotencyKey:'idem-r3-ga1-02'}),{'X-CSRF-Token':csrf});
  const second=await call('/api/customer/handoff',academyInput({idempotencyKey:'idem-r3-ga1-03'}),{'X-CSRF-Token':csrf});
  assert.deepEqual([first.status,second.status],[201,201]);
  assert.equal(f.store.get('customerHandoffs',first.data.handoffId).customerKeyVerified,true);
  assert.equal(f.store.get('customerHandoffs',second.data.handoffId).customerKeyVerified,true);
  const withdrawn=await call('/api/public/handoff/withdraw',{handoffCode:second.data.handoffCode,withdrawToken:second.data.withdrawToken});
  assert.equal(withdrawn.status,200);assert.equal(withdrawn.data.cascaded,1);
  assert.equal(f.store.get('customerHandoffs',first.data.handoffId).encryptedPayload,null);
  assert.equal(f.store.get('customerHandoffs',first.data.handoffId).status,'withdrawn');
});

test('R3 GA5 · R4 GA6: 독립된 두 워커 스레드의 SQLite 연결이 마지막 한 자리를 동시에 경합해도 전역 · 주소별 상한이 지켜진다',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-cs-dual-conn-'));
  const storeA=new Store(directory);
  t.after(()=>{storeA.close();rmSync(directory,{recursive:true,force:true});});
  const storeUrl=new URL('./store.mjs',import.meta.url).href;
  const handoffUrl=new URL('./customer-handoff.mjs',import.meta.url).href;
  const runRace=(clients,maxActive,maxPerClient)=>new Promise((resolveRace,rejectRace)=>{
    const sab=new SharedArrayBuffer(8),gate=new Int32Array(sab);
    const code=`
      import {workerData,parentPort} from 'node:worker_threads';
      import {Store} from ${JSON.stringify(storeUrl)};
      import {createCustomerHandoffService} from ${JSON.stringify(handoffUrl)};
      const gate=new Int32Array(workerData.sab);
      const store=new Store(workerData.directory);
      const svc=createCustomerHandoffService({store,clock:()=>'2026-12-07T01:00:00.000Z',maxActiveHandoffs:workerData.maxActive,maxActivePerClient:workerData.maxPerClient});
      Atomics.add(gate,0,1);
      Atomics.notify(gate,0);
      Atomics.wait(gate,1,0);
      let res;
      try{
        const out=svc.create(workerData.input,{client:workerData.client});
        res={ok:true,handoffId:out.handoffId};
      }catch(err){
        res={ok:false,status:err.status,code:err.code,message:err.message};
      }finally{store.close();}
      parentPort.postMessage(res);
    `;
    const workers=clients.map((client,idx)=>new Worker(code,{eval:true,workerData:{sab,directory,client,input:academyInput({idempotencyKey:`idem-race-${maxActive}-${maxPerClient}-${idx}-${Date.now()}`}),maxActive,maxPerClient}}));
    const results=[];
    let settled=false;
    const timer=setInterval(()=>{if(Atomics.load(gate,0)>=workers.length){clearInterval(timer);Atomics.store(gate,1,1);Atomics.notify(gate,1);}},5);
    const abortAll=async err=>{
      if(settled)return;
      settled=true;
      clearInterval(timer);
      Atomics.store(gate,1,1);
      Atomics.notify(gate,1);
      await Promise.allSettled(workers.map(wk=>wk.terminate()));
      rejectRace(err);
    };
    let done=0;
    workers.forEach((w,i)=>{
      w.on('message',msg=>{results[i]=msg;if(!settled&&++done===workers.length){settled=true;clearInterval(timer);resolveRace(results);}});
      w.on('error',err=>{void abortAll(err);});
      w.on('exit',code=>{if(!settled&&results[i]===undefined)void abortAll(new Error('worker exited before result: '+code));});
    });
  });
  // 주소별 상한 1: 같은 IP의 두 독립 워커가 동시에 요청 → 정확히 1건만 성공, 1건은 429
  const rPerClient=await runRace(['same-ip','same-ip'],5,1);
  assert.equal(rPerClient.filter(x=>x.ok).length,1,'같은 주소 동시 경합은 정확히 1건만 성공');
  assert.equal(rPerClient.filter(x=>!x.ok&&x.status===429&&x.code==='HANDOFF_CAPACITY_EXCEEDED').length,1);
  // 전역 상한 2 (이미 1건 점유): 서로 다른 IP의 두 독립 워커가 마지막 1자리를 동시 요청 → 정확히 1건만 성공, 1건은 503
  const rGlobal=await runRace(['other-ip-a','other-ip-b'],2,2);
  assert.equal(rGlobal.filter(x=>x.ok).length,1,'전역 마지막 1자리 동시 경합은 정확히 1건만 성공');
  assert.equal(rGlobal.filter(x=>!x.ok&&x.status===503&&x.code==='HANDOFF_CAPACITY_EXCEEDED').length,1);
  assert.equal(storeA.count('customerHandoffs'),2);
});

test('R3 GB2: 직접 문의 중복 재시도에서 handoffCode만 바꾸면 409 충돌이고 기존 연결이 덮이지 않는다',t=>{
  const g=storeFixtureWithHandoff(t);
  const first=g.handoff.create({sourceService:'boss-diagnosis',targetService:'inquiry',purpose:'inquiry-prefill',allowedFields:['role'],payload:{role:'owner'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-r3-gb2-01'},{client:'gb2'});
  const second=g.handoff.create({sourceService:'boss-diagnosis',targetService:'inquiry',purpose:'inquiry-prefill',allowedFields:['role'],payload:{role:'owner'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-r3-gb2-02'},{client:'gb2'});
  const requestId=g.social.request();
  const base={requestId,name:'a',email:EMAIL,message:'문의',consent:true,handoffCode:first.handoffCode};
  const created=g.social.inquiries.submit(base,g.social.ctx);
  assert.equal(created.handoffLinked,true);
  assert.throws(()=>g.social.inquiries.submit({...base,handoffCode:second.handoffCode},g.social.ctx),{status:409});
  assert.throws(()=>g.social.inquiries.submit({requestId,name:'a',email:EMAIL,message:'문의',consent:true},g.social.ctx),{status:409});
  assert.equal(g.social.store.get('csTriageMeta',created.receiptId).handoffCode,first.handoffCode);
});

test('R3 GB3 · GB4 · GB7 · GB10: 양식 콜백 경합 보존 · 삭제 부활 차단 · 관리자 privacy 재분류 · 워터마크 밖 미분류 복구',async t=>{
  // GB3: 분류 콜백 도중 관리자 초안 수정 보존 & 삭제된 문의 미부활
  const dir=mkdtempSync(join(tmpdir(),'synk-r3-gb3-'));
  const store1=new Store(dir),store2=new Store(dir);
  t.after(()=>{store1.close();store2.close();rmSync(dir,{recursive:true,force:true});});
  let time='2026-12-07T01:00:00.000Z';const clock=()=>time;
  store1.put('users','admin',{id:'admin',role:'admin',name:'관리자',active:true});
  let list=[formItem({responseId:'gb3-edit',message:'AI 강의 커리큘럼이 궁금합니다',submittedAt:'2026-12-07T00:30:00.000Z'}),formItem({responseId:'gb3-erase',message:'AI 강의 문의',submittedAt:'2026-12-07T00:31:00.000Z'})];
  const tasks={options:u=>({channels:[{id:'room',kind:'self',companyUserIds:[u.id],taskAssignees:[{companyUserId:u.id,id:'tu'}]}]}),create:(u,input)=>({task:{id:'t-'+input.requestId,channelId:input.channelId,messageId:'m-'+input.requestId},message:{id:'m-'+input.requestId}}),find:()=>null,get:()=>null,remove:()=>({removed:true})};
  const reader={configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:clock()}),readPage:async({after}={})=>{const cutoff=after?Date.parse(after):NaN;return {items:structuredClone(Number.isFinite(cutoff)?list.filter(i=>Date.parse(i.submittedAt)>=cutoff):list),nextPageToken:null,questionMap:{}};},responseState:async()=>'present'};
  const svc=createWebsiteInquiryService({store:store1,reader,tasks,origin:'https://workspace.example.test',clock,walRetryMs:[20],onImported:({id,data})=>{
    const cur=store2.get('websiteInquiries',id);
    if(data.responseId==='gb3-edit'&&cur)store2.put('websiteInquiries',id,{...cur,replyDraft:'관리자 수동 초안',draftEdited:true,revision:cur.revision+1});
    if(data.responseId==='gb3-erase'&&cur){store2.remove('websiteInquiries',id);store2.put('websiteInquiryErasures',id,{id,erasedAt:clock()});}
    return {triage:{tier:'faq',draft:FAQ_DRAFTS.faq_ai_training}};
  }});
  t.after(()=>svc.close());
  await svc.configure({id:'admin'},{enabled:true,revision:0});
  await svc.tick({force:true});
  const editedRow=store1.all('websiteInquiries').find(r=>store1.decrypt(r.payload).responseId==='gb3-edit');
  assert.equal(editedRow.replyDraft,'관리자 수동 초안','다른 연결의 관리자 수정 초안을 덮지 않는다');
  assert.equal(editedRow.revision,2);assert.equal(editedRow.csTriaged,true);
  assert.equal(store1.all('websiteInquiries').some(r=>store1.decrypt(r.payload).responseId==='gb3-erase'),false,'삭제된 행을 부활시키지 않는다');

  // GB4: 긴급 알림 도중 다른 연결이 메타를 삭제하면 부활시키지 않고 알림도 중단한다
  const d4=mkdtempSync(join(tmpdir(),'synk-r3-gb4-'));
  const s4a=new Store(d4),s4b=new Store(d4);
  t.after(()=>{s4a.close();s4b.close();rmSync(d4,{recursive:true,force:true});});
  let tgSent=0;
  const triage4=createCsTriageService({store:s4a,clock,ownerAlerts:{record:()=>{s4b.remove('csTriageMeta','web-gb4');return {id:'oa1'};}},onUrgentAlert:()=>{tgSent++;return {ok:true};}});
  triage4.onInquiryReceived({inquiryId:'web-gb4',message:'환불 부탁드립니다'});
  assert.equal(tgSent,0,'삭제된 문의는 텔레그램 알림을 보내지 않는다');
  assert.equal(s4a.get('csTriageMeta','web-gb4'),null,'삭제된 분류 메타가 되살아나지 않는다');

  // GB7 + GB10: 관리자 privacy 확정 재분류 + 워터마크 전진 후에도 미분류 응답 복구
  const f=await websiteFixture(t,{items:[formItem({responseId:'gb10-fail',message:'AI 강의 커리큘럼이 궁금합니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'}),formItem({responseId:'gb10-ok',message:'안녕하세요 문의드립니다',createdAt:'2026-12-07T00:35:00.000Z',submittedAt:'2026-12-07T00:35:00.000Z'})]});
  const realOn=f.triage.onInquiryReceived;
  let down=true;
  f.triage.onInquiryReceived=arg=>{if(down&&arg.message.includes('커리큘럼'))throw new Error('transient');return realOn(arg);};
  await f.service.tick({force:true});
  const rows1=f.store.all('websiteInquiries');
  const failedRow=rows1.find(r=>f.store.decrypt(r.payload).responseId==='gb10-fail');
  assert.notEqual(failedRow.csTriaged,true);
  // 다음 수집: after=00:34이라 00:30 응답은 Google 조회에서 빠지지만 복구 루프가 다시 분류한다.
  down=false;
  f.advanceHours(0.1);
  await f.service.tick({force:true});
  assert.equal(f.store.get('websiteInquiries',failedRow.id).csTriaged,true);
  assert.equal(f.store.get('csTriageMeta',failedRow.id).tier,'faq');
  // GB7: 관리자가 일반 문의를 privacy로 확정하면 메일 없이 긴급으로 재분류되고, 해제하면 일반으로 돌아간다.
  const normalRow=f.store.all('websiteInquiries').find(r=>f.store.decrypt(r.payload).responseId==='gb10-ok');
  const mailsBefore=f.mails.length;
  assert.equal(f.store.get('csTriageMeta',normalRow.id).tier,'normal');
  f.service.sales({id:'admin'},normalRow.id,{revision:normalRow.revision,decision:'privacy'},{},true);
  assert.equal(f.store.get('csTriageMeta',normalRow.id).tier,'urgent');
  assert.equal(f.mails.length,mailsBefore,'관리자 용도 변경은 접수 확인 메일을 보내지 않는다');
  const revAfter=f.store.get('websiteInquiries',normalRow.id).revision;
  f.service.sales({id:'admin'},normalRow.id,{revision:revAfter,decision:'product'},{},true);
  assert.equal(f.store.get('csTriageMeta',normalRow.id).tier,'normal');
});

test('R3 GB5 · GB6 · GB8 · GB9 · GB11 · GB12: 괄호 전화번호 · 이메일 포함 권리요청 · 딥링크 · 분류전용 · 비동기 토큰 · 자정 상한',async t=>{
  // GB5: 괄호 지역번호 전화번호 저장 및 반환 2중 차단
  const f=handoffFixture(t),ctx={client:'gb5'};
  for(const phone of ['연락처 (212) 555-1234','+1 (212) 555-1234','전화 (02) 1234-5678'])
    assert.throws(()=>f.service.create(f.input({minorSafeTrack:true,idempotencyKey:'idem-gb5-'+phone.length,allowedFields:['industry','goal'],payload:{industry:'카페',goal:phone}}),ctx),{status:400,code:'MINOR_SAFE_FIELD_BLOCKED'});
  const clean=f.service.create(f.input({minorSafeTrack:true,idempotencyKey:'idem-gb5-redeem',allowedFields:['industry','goal'],payload:{industry:'카페',goal:'홍보'}}),ctx);
  const rawRow=rowByCode(f.store,clean.handoffCode);
  const badPayload={industry:'카페',goal:'+1 (212) 555-1234'};
  f.store.put('customerHandoffs',rawRow.id,{...rawRow,encryptedPayload:f.store.encrypt(badPayload),snapshotHash:canonicalSnapshotHash(badPayload)});
  assert.throws(()=>f.service.redeem({handoffCode:clean.handoffCode,targetService:'marketing'},ctx),{status:400,code:'MINOR_SAFE_FIELD_BLOCKED'});

  // GB6: 이메일 내부 마침표로 절이 갈리지 않아 긴급 권리 요청을 잡는다
  const c6=classifyCsTriage({message:'제 이메일 주소 user@example.com을 삭제해 주세요'});
  assert.equal(c6.tier,'urgent');assert.ok(c6.urgentReasons.includes('privacy_rights'));

  // GB8: ownerAlerts에 출처 · 문의 번호 딥링크가 저장된다
  const f8=storeFixture(t);
  const owner=f8.store.createUser({name:'대표',email:'owner@gb8.test',role:'admin'});
  f8.store.put('settings','workspaceOwner',{id:'workspaceOwner',userId:owner.id});
  const ownerAlerts=createOwnerAlertsService({store:f8.store,clock:f8.clock});
  const t8=createCsTriageService({store:f8.store,clock:f8.clock,origin:'https://workspace.synk.im',ownerAlerts});
  t8.onInquiryReceived({inquiryId:'web-gb8-1',source:'website-inquiry',message:'환불 부탁드립니다'});
  t8.onInquiryReceived({inquiryId:'form-gb8-2',source:'website-form',message:'환불 부탁드립니다'});
  const notes=ownerAlerts.list(owner).notifications;
  assert.equal(notes.find(n=>n.href.includes('web-gb8-1'))?.href,'/?tab=social&section=inbox&inboxId=web-gb8-1');
  assert.equal(notes.find(n=>n.href.includes('form-gb8-2'))?.href,'/?tab=crm&section=inquiries&inquiryId=form-gb8-2');

  // GB9: 메타가 없는 기존 문의에 reclassifyOnly:true 호출 시 메일 발송 없음
  let mailCount=0;
  const t9=createCsTriageService({store:f8.store,clock:f8.clock,sendReceiptMail:()=>{mailCount++;return {ok:true};}});
  const r9=t9.onInquiryReceived({inquiryId:'legacy-gb9',source:'website-form',message:'문의드립니다',recipientEmail:EMAIL,reclassifyOnly:true});
  assert.equal(mailCount,0);assert.equal(r9.receipt,null);assert.equal(f8.store.get('csTriageMeta','legacy-gb9').tier,'normal');

  // GB11: 오래된 1차 발송의 늦은 실패 콜백이 2차 sent를 덮지 못한다
  const f11=storeFixture(t);
  let resolveFirst;
  dispatchFixedReceipt({store:f11.store,inquiryId:'inq-gb11',receiptNo:'CS-11',receivedAt:f11.clock(),idempotencyKey:'key-gb11',recipientEmail:EMAIL,clock:f11.clock,sendMail:()=>new Promise(r=>{resolveFirst=r;})});
  f11.advanceHours(6/60);
  dispatchFixedReceipt({store:f11.store,inquiryId:'inq-gb11',receiptNo:'CS-11',receivedAt:f11.clock(),idempotencyKey:'key-gb11',recipientEmail:EMAIL,retryFailed:true,clock:f11.clock,sendMail:()=>({ok:true})});
  assert.equal(f11.store.all('csReceiptDispatches')[0].mailStatus,'sent');
  resolveFirst({ok:false,mailStatus:'failed'});await new Promise(r=>setImmediate(r));
  assert.equal(f11.store.all('csReceiptDispatches')[0].mailStatus,'sent','오래된 1차 실패 콜백이 2차 sent를 덮지 않는다');

  // GB12: 자정 전 예약한 미완료 발송을 다음 KST 날짜에 재시도하면 새 날짜 상한을 다시 확인한다
  const f12=storeFixture(t);
  f12.time='2026-12-07T14:55:00.000Z'; // 23:55 KST
  const lim=createReceiptMailLimiter({store:f12.store,clock:f12.clock,dailyMax:1});
  assert.equal(lim.reserve('u1@example.test','inq-midnight').ok,true);
  f12.time='2026-12-07T15:05:00.000Z'; // 00:05 KST 다음 날
  assert.equal(lim.reserve('u2@example.test','inq-day2').ok,true,'새 날짜 1건 소진');
  assert.deepEqual(lim.reserve('u1@example.test','inq-midnight'),{ok:false,reason:'daily'},'새 날짜 상한이 찼으면 자정 전 문의 재시도도 막는다');
});

// ---------- R4 공식 GPT 2차 교차 검수(GA1~GA5 · GA8~GA11) 회귀 검증 ----------
test('R4 · R5 · R6: 삭제 후 linkTask 복원 차단, 거래 내부 검사, 최초 메일 계승, 재분류 버전·구판 완료 차단',async t=>{
  // 1) 최초 수집에서 분류 콜백 직후 삭제 + triage 반환 직후 linkTask 직전 삭제 모두 원문 복원 0건 · 실제 tasks.create 0건 (R5 GA1 · R6 GA2 · GA6)
  const fInit=await websiteFixture(t,{items:[formItem({responseId:'r5-ga1-init',message:'AI 강의 문의드립니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  assert.equal(typeof fInit.tasks.create,'function','websiteFixture가 주입된 tasks를 반환한다');
  let createdTaskCount=0;
  const origTaskCreate=fInit.tasks.create;
  fInit.tasks.create=(...a)=>{createdTaskCount++;return origTaskCreate(...a);};
  const realInitOn=fInit.triage.onInquiryReceived;
  fInit.triage.onInquiryReceived=arg=>{
    fInit.store.transaction(()=>{fInit.store.remove('websiteInquiries',arg.inquiryId);fInit.store.put('websiteInquiryErasures',arg.inquiryId,{id:arg.inquiryId,erasedAt:fInit.clock()});fInit.triage.onInquiryErased(arg.inquiryId);});
    return realInitOn(arg);
  };
  await fInit.service.tick({force:true});
  assert.equal(fInit.store.all('websiteInquiries').length,0,'삭제 표식이 있으면 linkTask가 삭제 전 원문을 복원하지 않는다');
  assert.equal(fInit.store.all('csTriageMeta').length,0);
  assert.equal(fInit.store.all('csReceiptDispatches').length,0);
  assert.equal(fInit.mails.length,0);
  assert.equal(createdTaskCount,0,'삭제된 문의에 후속 할 일을 만들지 않는다');

  // R6 GA6 · R7 GA4: (a) 예약 전 삭제, (b) 예약 완료 뒤 2차 대상 조회 중 실제 erase() 삭제 모두 tasks.create 0건 · 원문 0건
  const fLink=await websiteFixture(t,{items:[formItem({responseId:'r6-ga6-link',message:'안녕하세요 문의드립니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  let linkTaskCreated=0;
  const origLinkCreate=fLink.tasks.create;
  fLink.tasks.create=(...a)=>{linkTaskCreated++;return origLinkCreate(...a);};
  const origOptions=fLink.tasks.options;
  let erasedBeforeLink=false;
  fLink.tasks.options=u=>{
    // scan()의 최초 personalTarget(actor) 통과 뒤, linkTask() 예약 전 personalTarget 시점 삭제 재현
    const rows=fLink.store.all('websiteInquiries');
    if(!erasedBeforeLink&&rows.length===1&&rows[0].csTriaged===true){
      erasedBeforeLink=true;
      const targetId=rows[0].id;
      fLink.store.transaction(()=>{fLink.store.remove('websiteInquiries',targetId);fLink.store.put('websiteInquiryErasures',targetId,{id:targetId,erasedAt:fLink.clock()});fLink.triage.onInquiryErased(targetId);});
    }
    return origOptions(u);
  };
  await fLink.service.tick({force:true});
  assert.equal(erasedBeforeLink,true);
  assert.equal(fLink.store.all('websiteInquiries').length,0,'linkTask 예약 거래에서 삭제 표식을 확인해 원문을 복원하지 않는다');
  assert.equal(linkTaskCreated,0,'삭제된 문의에 tasks.create를 호출하지 않는다');

  // R7 GA4: pending 예약 완료 뒤 tasks.create 직전 대상 조회 중 삭제 완료 시 tasks.create 0건 · 원문 0건
  const fLinkPost=await websiteFixture(t,{items:[formItem({responseId:'r7-ga4-post-reserve',message:'안녕하세요 문의드립니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  let postCreated=0,postRemoved=0;
  const origPostCreate=fLinkPost.tasks.create,origPostRemove=fLinkPost.tasks.remove,origPostOptions=fLinkPost.tasks.options;
  fLinkPost.tasks.create=(...a)=>{postCreated++;return origPostCreate(...a);};
  fLinkPost.tasks.remove=(...a)=>{postRemoved++;return origPostRemove(...a);};
  let erasedAfterReserve=false;
  fLinkPost.tasks.options=u=>{
    const rows=fLinkPost.store.all('websiteInquiries');
    if(!erasedAfterReserve&&rows.length===1&&rows[0].task?.state==='pending'){
      erasedAfterReserve=true;
      const cur=rows[0];
      // 실제 삭제 경로와 동일하게 대기 할 일 회수 + 원문 삭제 + 삭제 표식 기록
      fLinkPost.tasks.remove(u,{requestId:cur.task.requestId});
      fLinkPost.store.transaction(()=>{fLinkPost.store.remove('websiteInquiries',cur.id);fLinkPost.store.put('websiteInquiryErasures',cur.id,{id:cur.id,erasedAt:fLinkPost.clock()});fLinkPost.triage.onInquiryErased(cur.id);});
    }
    return origPostOptions(u);
  };
  await fLinkPost.service.tick({force:true});
  assert.equal(erasedAfterReserve,true);
  assert.equal(fLinkPost.store.all('websiteInquiries').length,0,'예약 뒤 삭제된 문의 원문이 복원되지 않는다');
  assert.equal(fLinkPost.store.all('websiteInquiryErasures').length,1);
  assert.equal(postCreated,0,'예약 뒤 2차 대상 조회 중 삭제가 완료되면 tasks.create를 호출하지 않는다');
  assert.equal(postRemoved,1);

  // R7 GA4 보강: tasks.create 호출 직후 삭제가 끼어들어도 연결을 버리고 방금 만든 고아 할 일을 즉시 회수한다
  const fOrphan=await websiteFixture(t,{items:[formItem({responseId:'r7-ga4-orphan',message:'안녕하세요 문의드립니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  let orphanRemoved=0;
  const origOrphanCreate=fOrphan.tasks.create,origOrphanRemove=fOrphan.tasks.remove;
  fOrphan.tasks.remove=(...a)=>{orphanRemoved++;return origOrphanRemove(...a);};
  fOrphan.tasks.create=(u,input)=>{
    const res=origOrphanCreate(u,input);
    const cur=fOrphan.store.all('websiteInquiries')[0];
    if(cur)fOrphan.store.transaction(()=>{fOrphan.store.remove('websiteInquiries',cur.id);fOrphan.store.put('websiteInquiryErasures',cur.id,{id:cur.id,erasedAt:fOrphan.clock()});fOrphan.triage.onInquiryErased(cur.id);});
    return res;
  };
  await fOrphan.service.tick({force:true});
  assert.equal(fOrphan.store.all('websiteInquiries').length,0,'tasks.create 직후 삭제된 원문을 복원하지 않는다');
  assert.equal(orphanRemoved,1,'연결을 버린 고아 할 일을 즉시 회수한다');

  // 2) 실제 tick 복구 루프 직후 삭제 + 발송 예약 거래 내부(isTransaction===true) 삭제 검사 검증 (R4 GA1 · R5 GA3 · R6 GA3)
  const f1=await websiteFixture(t,{items:[formItem({responseId:'r4-ga1',message:'AI 강의 문의드립니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'}),formItem({responseId:'r4-ga1-wm',message:'안녕하세요 일반 문의입니다',createdAt:'2026-12-07T00:35:00.000Z',submittedAt:'2026-12-07T00:35:00.000Z'})]});
  const realOn=f1.triage.onInquiryReceived;
  let blockFirst=true;
  f1.triage.onInquiryReceived=arg=>{if(blockFirst&&arg.message.includes('강의'))throw new Error('transient');return realOn(arg);};
  await f1.service.tick({force:true});
  const row=f1.store.all('websiteInquiries').find(r=>f1.store.decrypt(r.payload).responseId==='r4-ga1');
  assert.ok(row.csTriagePending);
  const mailsBeforeErase=f1.mails.length;
  blockFirst=false;
  const origAll=f1.store.all.bind(f1.store);
  let erasedMidScan=false;
  f1.store.all=kind=>{
    const rows=origAll(kind);
    if(kind==='websiteInquiries'&&!erasedMidScan&&rows.some(r=>r.id===row.id)){
      erasedMidScan=true;
      f1.store.transaction(()=>{f1.store.remove('websiteInquiries',row.id);f1.store.put('websiteInquiryErasures',row.id,{id:row.id,erasedAt:f1.clock()});f1.triage.onInquiryErased(row.id);});
    }
    return rows;
  };
  f1.advanceHours(0.1);
  await f1.service.tick({force:true});
  f1.store.all=origAll;
  assert.equal(erasedMidScan,true);
  assert.equal(f1.store.get('websiteInquiries',row.id),null);
  assert.equal(f1.store.get('csTriageMeta',row.id),null);
  assert.equal(f1.store.all('csReceiptDispatches').filter(r=>r.inquiryId===row.id).length,0);
  assert.equal(f1.mails.length,mailsBeforeErase);

  const fTx=storeFixture(t);
  let txMailCalls=0,aliveChecks=0,secondCheckedInTx=false;
  const txTriage=createCsTriageService({store:fTx.store,clock:fTx.clock,sendReceiptMail:()=>{txMailCalls++;return {ok:true};}});
  const txRes=txTriage.onInquiryReceived({inquiryId:'web-tx-erase',source:'website-form',message:'AI 강의 문의',recipientEmail:EMAIL,isAlive:()=>{
    aliveChecks++;
    if(aliveChecks===1)return true;
    secondCheckedInTx=fTx.store.db.isTransaction===true;
    fTx.store.put('websiteInquiryErasures','web-tx-erase',{id:'web-tx-erase',erasedAt:fTx.clock()});
    return false;
  }});
  assert.equal(txRes,null);
  assert.equal(secondCheckedInTx,true,'두 번째 isAlive 검사가 발송 예약 SQLite 거래 내부에서 실행됐다');
  assert.equal(fTx.store.get('csTriageMeta','web-tx-erase'),null);
  assert.equal(fTx.store.all('csReceiptDispatches').length,0);
  assert.equal(txMailCalls,0);

  // 3) R6 GA1 · R7 GA1 · R7 GA2: (a) 최근 문의 최초 메일 전 privacy 확정 → urgent + 메일 1건 + 경보 1건,
  //    (b) 옛(12-01) 문의 최초 분류 도중 12-07 privacy 확정 → urgent + 텔레그램 경보 1건(telegramSuppressedAt 없음),
  //    (c) privacy 재분류 뒤 isAlive 없는 일반 접수 중복 재시도 → duplicate:true · urgent 유지
  const fMail=await websiteFixture(t,{items:[formItem({responseId:'r6-ga1-mail',message:'안녕하세요 일반 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  const realMailOn=fMail.triage.onInquiryReceived;
  let injectedPrivacy=false;
  fMail.triage.onInquiryReceived=arg=>{
    if(!injectedPrivacy){
      injectedPrivacy=true;
      const cur=fMail.store.get('websiteInquiries',arg.inquiryId);
      // 최초 접수 메일 예약 직전에 관리자가 privacy를 확정한다
      fMail.service.sales({id:'admin'},cur.id,{revision:cur.revision,decision:'privacy'},{},true);
    }
    return realMailOn(arg);
  };
  await fMail.service.tick({force:true});
  const mailRow=fMail.store.all('websiteInquiries')[0];
  assert.equal(mailRow.salesPurpose,'privacy');
  assert.equal(mailRow.csTriaged,true);
  assert.equal(fMail.store.get('csTriageMeta',mailRow.id).tier,'urgent');
  assert.equal(fMail.mails.length,1,'최초 접수 메일 전 privacy 확정 시에도 접수 메일이 누락되지 않고 1건 발송된다');
  assert.equal(fMail.alerts.length,1,'최초 메일 전 privacy 확정 시에도 긴급 경보가 발송된다');
  assert.equal(fMail.store.all('csReceiptDispatches').length,1);

  // R7 GA1: 12-01 옛 문의의 최초 분류 도중 12-07 관리자가 privacy를 확정해도 수정 시각 기준으로 텔레그램 경보 1건이 발송된다
  const fOldPriv=await websiteFixture(t,{items:[formItem({responseId:'r7-ga1-old-priv',message:'안녕하세요 옛 문의입니다',createdAt:'2026-12-01T00:30:00.000Z',submittedAt:'2026-12-01T00:30:00.000Z'})]});
  const realOldOn=fOldPriv.triage.onInquiryReceived;
  let injectedOldPriv=false;
  fOldPriv.triage.onInquiryReceived=arg=>{
    if(!injectedOldPriv){
      injectedOldPriv=true;
      const cur=fOldPriv.store.get('websiteInquiries',arg.inquiryId);
      fOldPriv.service.sales({id:'admin'},cur.id,{revision:cur.revision,decision:'privacy'},{},true);
    }
    return realOldOn(arg);
  };
  await fOldPriv.service.tick({force:true});
  const oldRow=fOldPriv.store.all('websiteInquiries')[0];
  const oldMeta=fOldPriv.store.get('csTriageMeta',oldRow.id);
  assert.equal(oldMeta.tier,'urgent');
  assert.equal(fOldPriv.alerts.length,1,'옛 응답의 최초 분류 중 관리자가 오늘 privacy를 확정하면 텔레그램 경보를 보낸다');
  assert.equal(oldMeta.telegramSuppressedAt??null,null,'수정 시각 기준 최근성이므로 억제 표식을 찍지 않는다');
  assert.ok(oldMeta.telegramNotifiedAt);

  // R7 GA2: 일반 접수 → privacy 재분류(urgent) → isAlive 없는 호출자의 동일 멱등 키 일반 접수 재시도 시 urgent를 normal로 되돌리지 않는다
  const fDup=storeFixture(t);
  const dupSvc=createCsTriageService({store:fDup.store,clock:fDup.clock});
  dupSvc.onInquiryReceived({inquiryId:'inq-r7-ga2',source:'website-form',message:'안녕하세요 일반 문의입니다',idempotencyKey:'website-form:inq-r7-ga2'});
  assert.equal(fDup.store.get('csTriageMeta','inq-r7-ga2').tier,'normal');
  dupSvc.onInquiryReceived({inquiryId:'inq-r7-ga2',source:'website-form',message:'안녕하세요 일반 문의입니다',confirmedPrivacy:true,reclassifyOnly:true});
  assert.equal(fDup.store.get('csTriageMeta','inq-r7-ga2').tier,'urgent');
  const dupRetry=dupSvc.onInquiryReceived({inquiryId:'inq-r7-ga2',source:'website-form',message:'안녕하세요 일반 문의입니다',idempotencyKey:'website-form:inq-r7-ga2'});
  assert.equal(dupRetry.receipt.duplicate,true);
  assert.equal(fDup.store.get('csTriageMeta','inq-r7-ga2').tier,'urgent','일반 접수 중복 재시도가 확정된 urgent 분류를 normal로 되돌리지 않는다');

  // 4) R6 GA4: 기존 문의의 일반 재분류(reclassifyOnly:true) 도중 관리자 privacy 재분류가 urgent로 완료돼도 이전 콜백이 메타를 덮지 못한다
  const dir=mkdtempSync(join(tmpdir(),'synk-r4-ga3-'));
  const s1=new Store(dir),s2=new Store(dir);
  t.after(()=>{s1.close();s2.close();rmSync(dir,{recursive:true,force:true});});
  let time='2026-12-07T01:00:00.000Z';const clock=()=>time;
  s1.put('users','admin',{id:'admin',role:'admin',name:'관리자',active:true});
  const triageMetaSvc=createCsTriageService({store:s1,clock});
  let items=[formItem({responseId:'r4-ga3',message:'처음 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})];
  const tasks={options:u=>({channels:[{id:'room',kind:'self',companyUserIds:[u.id],taskAssignees:[{companyUserId:u.id,id:'tu'}]}]}),create:(u,input)=>({task:{id:'t-'+input.requestId,channelId:input.channelId,messageId:'m-'+input.requestId},message:{id:'m-'+input.requestId}}),find:()=>null,get:()=>null,remove:()=>({removed:true})};
  const reader={configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:clock()}),readPage:async({after}={})=>{const cutoff=after?Date.parse(after):NaN;return {items:structuredClone(Number.isFinite(cutoff)?items.filter(i=>Date.parse(i.submittedAt)>=cutoff):items),nextPageToken:null,questionMap:{}};},responseState:async()=>'present'};
  let calls=0,observedStaleAlive=null;
  const svc=createWebsiteInquiryService({store:s1,reader,tasks,origin:'https://workspace.example.test',clock,walRetryMs:[20],onImported:({id,row:r,data,isUpdate,isAlive})=>{
    calls++;
    if(calls===2){
      // 기존 문의 원문 수정 재분류(isUpdate===true) 도중 관리자가 privacy 확정 → urgent 메타 저장 완료!
      assert.equal(isUpdate,true);
      const cur=s2.get('websiteInquiries',id);
      s2.put('websiteInquiries',id,{...cur,salesPurpose:'privacy',csTriaged:true,csTriagePending:undefined,revision:cur.revision+1});
      triageMetaSvc.onInquiryReceived({inquiryId:id,source:'website-form',message:data.message,confirmedPrivacy:true,reclassifyOnly:true});
      observedStaleAlive=isAlive();
      return triageMetaSvc.onInquiryReceived({inquiryId:id,source:'website-form',message:data.message,confirmedPrivacy:false,reclassifyOnly:true,isAlive});
    }
    return triageMetaSvc.onInquiryReceived({inquiryId:id,source:'website-form',message:data.message,confirmedPrivacy:r.salesPurpose==='privacy',reclassifyOnly:isUpdate,isAlive});
  }});
  t.after(()=>svc.close());
  await svc.configure({id:'admin'},{enabled:true,revision:0});
  await svc.tick({force:true}); // calls===1 최초 수집
  const rowId=s1.all('websiteInquiries')[0].id;
  items=[formItem({responseId:'r4-ga3',message:'수정된 일반 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:35:00.000Z'})];
  time='2026-12-07T01:05:00.000Z';
  await svc.tick({force:true}); // calls===2 재분류 경합
  assert.equal(observedStaleAlive,false,'재분류 경합 중 이전 일반 콜백의 isAlive가 false다');
  assert.equal(s1.get('csTriageMeta',rowId).tier,'urgent','reclassifyOnly:true 이전 일반 콜백이 최신 urgent 메타를 normal로 덮지 않는다');

  // 5a) R7 GA3: 구판 대기 행(token 없음) 분류 도중 새 분류가 실패해 새 토큰이 대기 중이면 이전 콜백이 새 대기 표식을 지우지 못한다
  const legacyPendingBase=s1.get('websiteInquiries',rowId);
  s1.put('websiteInquiries',rowId,{...legacyPendingBase,salesPurpose:'product',csTriaged:false,csTriagePending:{isUpdate:true},replyDraft:'기본 초안',draftEdited:false});
  let observedPendingAlive=null;
  const svcLegacyPending=createWebsiteInquiryService({store:s1,reader:{...reader,readPage:async()=>({items:[],nextPageToken:null,questionMap:{}})},tasks,origin:'https://workspace.example.test',clock,walRetryMs:[20],onImported:({id,isAlive})=>{
    const cur=s2.get('websiteInquiries',id);
    s2.put('websiteInquiries',id,{...cur,salesPurpose:'product',csTriaged:false,csTriagePending:{isUpdate:true,updated:true,needsReceipt:false,token:'new-token-after-legacy'},revision:cur.revision+1});
    observedPendingAlive=isAlive();
    return {triage:{tier:'normal',draft:''}};
  }});
  t.after(()=>svcLegacyPending.close());
  time='2026-12-07T01:10:00.000Z';
  await svcLegacyPending.tick({force:true});
  assert.equal(observedPendingAlive,false,'구판(null 토큰) 대비 새 토큰이 대기 중이면 isAlive는 false다');
  assert.equal(s1.get('websiteInquiries',rowId).csTriaged,false,'구판 콜백이 새 대기 행을 완료로 덮지 않는다');
  assert.equal(s1.get('websiteInquiries',rowId).csTriagePending?.token,'new-token-after-legacy','새 대기 토큰이 보존돼 다음 복구 루프가 실행된다');

  // 5b) R6 GA5 · GA7: 구판 대기 행(token 없음) 분류 도중 새 분류가 완료(FAQ 초안 저장, csTriagePending 삭제)돼도 이전 콜백이 초안을 덮지 않는다
  const legacyBase=s1.get('websiteInquiries',rowId);
  s1.put('websiteInquiries',rowId,{...legacyBase,salesPurpose:'product',csTriaged:false,csTriagePending:{isUpdate:true},replyDraft:'기본 초안',draftEdited:false});
  let observedLegacyAlive=null;
  const svcLegacy=createWebsiteInquiryService({store:s1,reader:{...reader,readPage:async()=>({items:[],nextPageToken:null,questionMap:{}})},tasks,origin:'https://workspace.example.test',clock,walRetryMs:[20],onImported:({id,isAlive})=>{
    // 구판 대기 행(token===null)을 잡은 상태에서 새 product 재분류가 FAQ 초안 저장 + csTriaged:true 완료(csTriagePending 제거)!
    const cur=s2.get('websiteInquiries',id);
    const done={...cur,salesPurpose:'product',csTriaged:true,replyDraft:FAQ_DRAFTS.faq_ai_training,draftEdited:false,revision:cur.revision+1};
    delete done.csTriagePending;
    s2.put('websiteInquiries',id,done);
    observedLegacyAlive=isAlive();
    return {triage:{tier:'normal',draft:'옛 일반 초안'}};
  }});
  t.after(()=>svcLegacy.close());
  time='2026-12-07T01:15:00.000Z';
  await svcLegacy.tick({force:true});
  assert.equal(observedLegacyAlive,false,'새 분류가 완료되어 대기 표식이 사라졌으면 구판(null 토큰) 콜백의 isAlive는 false다');
  assert.equal(s1.get('websiteInquiries',rowId).replyDraft,FAQ_DRAFTS.faq_ai_training,'구판 콜백이 최신 FAQ 초안을 기본 초안으로 덮지 않는다');

  // 6) Fable 설계 검토 + R7/R8 아스트라(GA1~GA10) 전량 회귀 검증:
  //    (a) R8 GA6: importOne() 정상 저장 경로에서 삭제 표식 조회와 원문 저장이 정확히 같은 transaction 호출(동일 txSeq) 안에서 실행됨을 단언
  const fImpOk=await websiteFixture(t,{items:[formItem({responseId:'fable-p1-import-ok',message:'안녕하세요 정상 저장입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  let txSeq=0,activeTxSeq=0,eraseCheckTxSeq=0,importPutTxSeq=0;
  const origTxOk=fImpOk.store.transaction.bind(fImpOk.store),origGetOk=fImpOk.store.get.bind(fImpOk.store),origPutOk=fImpOk.store.put.bind(fImpOk.store);
  fImpOk.store.transaction=fn=>{const id=++txSeq,prev=activeTxSeq;activeTxSeq=id;try{return origTxOk(fn);}finally{activeTxSeq=prev;}};
  fImpOk.store.get=(kind,id)=>{if(kind==='websiteInquiryErasures'&&activeTxSeq&&!eraseCheckTxSeq)eraseCheckTxSeq=activeTxSeq;return origGetOk(kind,id);};
  fImpOk.store.put=(kind,id,val)=>{if(kind==='websiteInquiries'&&activeTxSeq&&!importPutTxSeq)importPutTxSeq=activeTxSeq;return origPutOk(kind,id,val);};
  await fImpOk.service.tick({force:true});
  fImpOk.store.transaction=origTxOk;fImpOk.store.get=origGetOk;fImpOk.store.put=origPutOk;
  assert.ok(eraseCheckTxSeq>0,'importOne() 삭제 표식 확인이 거래 안에서 실행된다');
  assert.equal(importPutTxSeq,eraseCheckTxSeq,'importOne()의 삭제 표식 확인과 최초 원문 저장이 동일한 단일 SQLite 거래 안에서 실행된다');

  const fImp=await websiteFixture(t,{items:[formItem({responseId:'fable-p1-import-tx',message:'안녕하세요 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  const origGet=fImp.store.get.bind(fImp.store);
  fImp.store.get=(kind,id)=>{
    if(kind==='websiteInquiryErasures'&&fImp.store.db.isTransaction===true)fImp.store.put('websiteInquiryErasures',id,{id,erasedAt:fImp.clock()});
    return origGet(kind,id);
  };
  await fImp.service.tick({force:true});
  fImp.store.get=origGet;
  assert.equal(fImp.store.all('websiteInquiries').length,0,'거래 안에서 삭제 표식이 확인되면 원문을 저장하지 않는다');

  //    (b) R7 GA1: 구판 최초 분류 실패(csTriagePending 없음 · csTriaged 미완료) 동일 응답을 30분 뒤 재수집해도 최초 접수로 메일 1건 발송된다
  const fLegacyNoPend=await websiteFixture(t,{items:[formItem({responseId:'r7-ga1-nopend',message:'구판 최초 분류 실패 문의',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  await fLegacyNoPend.service.tick({force:true});
  const noPendRow=fLegacyNoPend.store.all('websiteInquiries')[0];
  const strippedRow={...noPendRow};
  delete strippedRow.csTriaged;delete strippedRow.csTriagePending;
  fLegacyNoPend.store.put('websiteInquiries',noPendRow.id,strippedRow);
  fLegacyNoPend.store.remove('csTriageMeta',noPendRow.id);
  for(const d of fLegacyNoPend.store.all('csReceiptDispatches'))fLegacyNoPend.store.remove('csReceiptDispatches',d.id);
  fLegacyNoPend.mails.length=0;
  fLegacyNoPend.advanceHours(0.5);
  await fLegacyNoPend.service.tick({force:true});
  assert.equal(fLegacyNoPend.store.get('websiteInquiries',noPendRow.id).csTriaged,true);
  assert.equal(fLegacyNoPend.mails.length,1,'구판 대기 표식 없는 미분류 응답 재수집 시 최초 접수 메일 1건이 발송된다');
  assert.equal(fLegacyNoPend.store.all('csReceiptDispatches').length,1);

  //    (c) R8 GA4 · GA8: (1) 12-01 문의 12-07 privacy 확정 후 텔레그램 대기 중 최초 요청(suppressExternalAlerts:true) 재시도 시 억제 안 찍고,
  //        1차 실패 뒤 같은 일반 요청(suppressExternalAlerts:true) 재시도만으로도 2회차 텔레그램 발송 성공;
  //        (2) 처음부터 오래된 긴급 문의에서 첫 작업실 알림만 실패한 뒤 같은 일반 요청 재시도 시 작업실 알림 재시도 성공(텔레그램 0건 유지)
  const fSupp=storeFixture(t);
  let suppAlertCalls=0,resolveSuppFirst=null;
  const suppSvc=createCsTriageService({store:fSupp.store,clock:fSupp.clock,onUrgentAlert:()=>{
    suppAlertCalls++;
    if(suppAlertCalls===1)return new Promise(r=>{resolveSuppFirst=r;});
    return {ok:true};
  }});
  suppSvc.onInquiryReceived({inquiryId:'inq-r7-supp',source:'website-form',message:'옛 일반 문의',createdAt:'2026-12-01T00:30:00.000Z',suppressExternalAlerts:true});
  suppSvc.onInquiryReceived({inquiryId:'inq-r7-supp',source:'website-form',message:'옛 일반 문의',createdAt:'2026-12-01T00:30:00.000Z',confirmedPrivacy:true,reclassifyOnly:true,suppressExternalAlerts:false});
  assert.equal(suppAlertCalls,1);
  // 1차 텔레그램 응답 대기 중 최초 요청(suppressExternalAlerts:true · reclassify:false) 재시도
  suppSvc.onInquiryReceived({inquiryId:'inq-r7-supp',source:'website-form',message:'옛 일반 문의',createdAt:'2026-12-01T00:30:00.000Z',suppressExternalAlerts:true});
  const midMeta=fSupp.store.get('csTriageMeta','inq-r7-supp');
  assert.equal(midMeta.telegramSuppressedAt??null,null,'일반 중복 재시도가 진행 중인 최신 urgent 경보에 억제 표식을 찍지 않는다');
  assert.equal(midMeta.urgentNotifiedAt??null,null);
  resolveSuppFirst({ok:false});await new Promise(r=>setImmediate(r));
  // R8 GA8: 실패 뒤 원래의 일반 요청(suppressExternalAlerts:true · reclassify:false) 재시도만으로도 2회차 텔레그램이 발송된다
  suppSvc.onInquiryReceived({inquiryId:'inq-r7-supp',source:'website-form',message:'옛 일반 문의',createdAt:'2026-12-01T00:30:00.000Z',suppressExternalAlerts:true});
  assert.equal(suppAlertCalls,2,'1차 실패 뒤 원래 일반 요청 재시도로도 2회차 텔레그램을 보낸다');
  assert.ok(fSupp.store.get('csTriageMeta','inq-r7-supp').telegramNotifiedAt);

  // R8 GA4: 오래된 긴급 문의(suppressExternalAlerts:true)에서 첫 작업실 알림만 실패한 뒤 같은 일반 요청 재시도 시 작업실 알림은 재시도되고 텔레그램은 억제 유지
  const fOldOwner=storeFixture(t);
  let ownerCalls=0,oldTgCalls=0;
  const oldOwnerSvc=createCsTriageService({store:fOldOwner.store,clock:fOldOwner.clock,
    ownerAlerts:{record:()=>{ownerCalls++;return ownerCalls===1?null:{id:'oa-2'};}},
    onUrgentAlert:()=>{oldTgCalls++;return {ok:true};}});
  oldOwnerSvc.onInquiryReceived({inquiryId:'inq-r8-owner',source:'website-form',message:'결제 환불 요청',createdAt:'2026-12-01T00:30:00.000Z',suppressExternalAlerts:true});
  assert.equal(ownerCalls,1);assert.equal(oldTgCalls,0);
  assert.equal(fOldOwner.store.get('csTriageMeta','inq-r8-owner').ownerAlertNotifiedAt??null,null);
  oldOwnerSvc.onInquiryReceived({inquiryId:'inq-r8-owner',source:'website-form',message:'결제 환불 요청',createdAt:'2026-12-01T00:30:00.000Z',suppressExternalAlerts:true});
  assert.equal(ownerCalls,2,'오래된 긴급 문의의 일반 중복 재시도에서도 실패한 작업실 알림을 재시도한다');
  assert.equal(oldTgCalls,0,'오래된 긴급 문의의 텔레그램 억제는 유지한다');
  assert.ok(fOldOwner.store.get('csTriageMeta','inq-r8-owner').ownerAlertNotifiedAt);

  //    (d) R8 GA5 · GA10: (1) 12-01 privacy 확정 구판 대기 행에서 12-07 초안만 수정 후 수집 → 텔레그램 0건,
  //        (2) 12-01 문의 12-07 환불 원문 수정 구판 {isUpdate:false, token} 행 복구 → 텔레그램 1건,
  //        (3) 12-01 문의 12-07 privacy 확정 구판 {isUpdate:false, token} 행 복구 → 텔레그램 1건
  const fR5Pend=await websiteFixture(t,{items:[formItem({responseId:'r7-ga6-r5pend',message:'옛 문의입니다',createdAt:'2026-12-01T00:30:00.000Z',submittedAt:'2026-12-01T00:30:00.000Z'})]});
  await fR5Pend.service.tick({force:true});
  const r5Row=fR5Pend.store.all('websiteInquiries')[0];
  fR5Pend.store.put('websiteInquiries',r5Row.id,{...r5Row,salesPurpose:'privacy',csTriaged:false,csTriagePending:{isUpdate:false,token:'r5-legacy-tok'},updatedAt:'2026-12-07T01:05:00.000Z'});
  fR5Pend.alerts.length=0;
  fR5Pend.advanceHours(0.1);
  await fR5Pend.service.tick({force:true});
  const r5Meta=fR5Pend.store.get('csTriageMeta',r5Row.id);
  assert.equal(r5Meta.tier,'urgent');
  assert.equal(fR5Pend.alerts.length,1,'구판 {isUpdate:false,token} privacy 대기 행 복구 시에도 수정 시각 기준으로 텔레그램 경보가 발송된다');
  assert.equal(r5Meta.telegramSuppressedAt??null,null);

  // R8 GA5: 12-01에 이미 privacy 확정된 구판 대기 행에서 12-07에 초안만 수정하고 수집해도 텔레그램 0건
  const fDraftOld=await websiteFixture(t,{items:[formItem({responseId:'r8-ga5-draft',message:'옛 문의입니다',createdAt:'2026-12-01T00:30:00.000Z',submittedAt:'2026-12-01T00:30:00.000Z'})]});
  await fDraftOld.service.tick({force:true});
  const dOldRow=fDraftOld.store.all('websiteInquiries')[0];
  fDraftOld.store.put('websiteInquiries',dOldRow.id,{...dOldRow,salesPurpose:'privacy',csTriaged:false,csTriagePending:{isUpdate:false,token:'r5-old-priv'},updatedAt:'2026-12-01T01:00:00.000Z'});
  fDraftOld.store.remove('csTriageMeta',dOldRow.id);
  fDraftOld.alerts.length=0;
  fDraftOld.service.update({id:'admin'},dOldRow.id,{revision:dOldRow.revision,replyDraft:'관리자가 12-07에 초안만 수정'});
  fDraftOld.advanceHours(0.1);
  await fDraftOld.service.tick({force:true});
  assert.equal(fDraftOld.alerts.length,0,'12-01 privacy 구판 대기 행에서 12-07 초안만 고친 경우 텔레그램 경보를 보내지 않는다');
  assert.ok(fDraftOld.store.get('csTriageMeta',dOldRow.id).telegramSuppressedAt);

  // R8 GA10: 12-01 문의를 12-07 환불 요청으로 수정한 구판 {isUpdate:false, token} 행 복구 시 텔레그램 1건 발송
  const fEditOld=await websiteFixture(t,{items:[formItem({responseId:'r8-ga10-edit',message:'결제 오류로 환불 요청합니다',createdAt:'2026-12-01T00:30:00.000Z',submittedAt:'2026-12-07T00:35:00.000Z'})]});
  await fEditOld.service.tick({force:true});
  const eOldRow=fEditOld.store.all('websiteInquiries')[0];
  fEditOld.store.put('websiteInquiries',eOldRow.id,{...eOldRow,revision:2,csTriaged:false,csTriagePending:{isUpdate:false,token:'r5-old-edit'},updatedAt:'2026-12-07T01:05:00.000Z'});
  fEditOld.store.remove('csTriageMeta',eOldRow.id);
  fEditOld.alerts.length=0;
  fEditOld.advanceHours(0.1);
  await fEditOld.service.tick({force:true});
  const eOldMeta=fEditOld.store.get('csTriageMeta',eOldRow.id);
  assert.equal(eOldMeta.tier,'urgent');
  assert.equal(fEditOld.alerts.length,1,'12-01 문의를 12-07 환불 요청으로 수정한 구판 {isUpdate:false,token} 행 복구 시 텔레그램 1건이 발송된다');
  assert.equal(eOldMeta.telegramSuppressedAt??null,null);

  //    (e) R8 GA1 · GA2 · GA3 · GA9: (1) 같은 requestId 2차 회수 성공, (2) 같은 requestId 2차 회수 409 시 원문·linked 보존,
  //        (3) GA2/GA9: A 회수 성공 뒤 새로 붙은 B의 2차 회수 409 시 B를 unavailable로 덮지 않아 재시도에서 B를 다시 회수,
  //        (4) GA1: 삭제 409 catch 직전 최신 버전으로 삭제 완료돼도 catch 거래가 원문을 복원하지 않음,
  //        (5) GA3: linkTask 410 catch에서 다른 requestId(B)의 linked 할 일을 덮지 않음
  const fExtra=await websiteFixture(t,{items:[formItem({responseId:'fable-p2-extra-task',message:'안녕하세요 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  await fExtra.service.tick({force:true});
  const exRow=fExtra.store.all('websiteInquiries')[0];
  const reqId='req-fable-extra';
  fExtra.store.put('websiteInquiries',exRow.id,{...exRow,task:{state:'pending',requestId:reqId,actorId:'admin',roomId:'room',taskUserId:'tu',createdAt:fExtra.clock()}});
  const chk=await fExtra.service.checkErase({id:'admin'},exRow.id,{revision:exRow.revision});
  const removeCalls=[];
  fExtra.tasks.remove=(u,arg)=>{
    removeCalls.push(arg);
    if(removeCalls.length===1){
      const cur=fExtra.store.get('websiteInquiries',exRow.id);
      fExtra.store.put('websiteInquiries',exRow.id,{...cur,task:{...cur.task,state:'linked',taskId:'task-r',messageId:'m-r',linkedAt:fExtra.clock()}});
      return {removed:false};
    }
    return {removed:true};
  };
  const erasedRes=fExtra.service.erase({id:'admin'},exRow.id,{revision:exRow.revision,token:chk.erasure.token});
  assert.equal(fExtra.store.all('websiteInquiries').length,0);
  assert.equal(fExtra.store.all('websiteInquiryErasures').length,1);
  assert.equal(removeCalls.length,2,'첫 remove가 none인 뒤 같은 requestId가 linked로 바뀌면 2차 remove로 회수한다');
  assert.equal(removeCalls[1].requestId,reqId);
  assert.equal(removeCalls[1].messageId,'m-r');
  assert.equal(erasedRes.erased.task,'removed');

  // R8 GA2 · GA9: 기존 A 회수 성공 뒤 새로 연결된 B 회수가 409로 실패하면 B를 unavailable로 덮지 않고 linked 보존
  const fSwap=await websiteFixture(t,{items:[formItem({responseId:'r8-ga2-swap',message:'안녕하세요 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  await fSwap.service.tick({force:true});
  const swRow=fSwap.store.all('websiteInquiries')[0];
  fSwap.store.put('websiteInquiries',swRow.id,{...swRow,task:{state:'linked',requestId:'req-A',actorId:'admin',roomId:'room',taskUserId:'tu',taskId:'t-A',messageId:'m-A',createdAt:fSwap.clock(),linkedAt:fSwap.clock()}});
  const chkSw=await fSwap.service.checkErase({id:'admin'},swRow.id,{revision:swRow.revision});
  let swRm=0;
  fSwap.tasks.remove=(u,arg)=>{
    swRm++;
    if(swRm===1){
      const cur=fSwap.store.get('websiteInquiries',swRow.id);
      fSwap.store.put('websiteInquiries',swRow.id,{...cur,task:{state:'linked',requestId:'req-B',actorId:'admin',roomId:'room',taskUserId:'tu',taskId:'t-B',messageId:'m-B',createdAt:fSwap.clock(),linkedAt:fSwap.clock()}});
      return {removed:true};
    }
    throw Object.assign(new Error('B cannot be removed'),{status:409});
  };
  assert.throws(()=>fSwap.service.erase({id:'admin'},swRow.id,{revision:swRow.revision,token:chkSw.erasure.token}),{status:409});
  assert.equal(fSwap.store.get('websiteInquiries',swRow.id).task.requestId,'req-B');
  assert.equal(fSwap.store.get('websiteInquiries',swRow.id).task.state,'linked','A 회수 성공이 새로 붙은 B를 unavailable로 덮지 않는다');

  // R8 GA1: 대기 할 일 취소 뒤 revision 불일치로 409 예외가 날 때, catch 직전 최신 버전으로 삭제 완료돼도 원문을 복원하지 않는다
  const fCatchErase=await websiteFixture(t,{items:[formItem({responseId:'r8-ga1-catch',message:'안녕하세요 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  await fCatchErase.service.tick({force:true});
  const ceRow=fCatchErase.store.all('websiteInquiries')[0];
  fCatchErase.store.put('websiteInquiries',ceRow.id,{...ceRow,task:{state:'pending',requestId:'req-ce',actorId:'admin',roomId:'room',taskUserId:'tu',createdAt:fCatchErase.clock()}});
  const chkCe=await fCatchErase.service.checkErase({id:'admin'},ceRow.id,{revision:ceRow.revision});
  fCatchErase.tasks.remove=()=>{
    // 삭제 거래 직전 다른 관리자가 최신 버전으로 삭제 완료한 상황 재현
    fCatchErase.store.transaction(()=>{fCatchErase.store.remove('websiteInquiries',ceRow.id);fCatchErase.store.put('websiteInquiryErasures',ceRow.id,{id:ceRow.id,erasedAt:fCatchErase.clock()});fCatchErase.triage.onInquiryErased(ceRow.id);});
    return {removed:false};
  };
  assert.throws(()=>fCatchErase.service.erase({id:'admin'},ceRow.id,{revision:ceRow.revision,token:chkCe.erasure.token}),{status:409});
  assert.equal(fCatchErase.store.all('websiteInquiries').length,0,'erase() catch 거래가 삭제 표식을 확인해 사라진 원문을 복원하지 않는다');
  assert.equal(fCatchErase.store.all('websiteInquiryErasures').length,1);

  // R8 GA3: linkTask tasks.create() 410 catch에서 다른 requestId(B)의 linked 할 일을 덮지 않는다
  const f410=await websiteFixture(t,{items:[formItem({responseId:'r8-ga3-410',message:'안녕하세요 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'})]});
  f410.tasks.create=()=>{
    const cur=f410.store.all('websiteInquiries')[0];
    f410.store.put('websiteInquiries',cur.id,{...cur,task:{state:'linked',requestId:'req-other-B',actorId:'admin',roomId:'room',taskUserId:'tu',taskId:'t-B',messageId:'m-B',createdAt:f410.clock(),linkedAt:f410.clock()}});
    throw Object.assign(new Error('cancelled A'),{status:410});
  };
  await f410.service.tick({force:true});
  const row410=f410.store.all('websiteInquiries')[0];
  assert.equal(row410.task.requestId,'req-other-B');
  assert.equal(row410.task.state,'linked','A의 410 처리가 새로 저장된 B의 linked 할 일을 unavailable로 덮지 않는다');

  //    (f) R8 GA7 · R7 GA5 · GA7: 실제 createCompanyApp(server.mjs) + 실제 메신저(direct-task-service.mjs):
  //        (1) 12-01 옛 문의 수집 후 12-07 privacy 확정 → 접수 시각이 아닌 수정 시각 기준으로 텔레그램 경보 1건 발송(GA7)
  //        (2) 12-07 최근 문의 최초 메일 대기 중 privacy 확정 → urgent + 접수 메일 1건 + 경보 1건 동시 성공(GA5)
  //        (3) 실제 메신저에서 pending requestId 삭제 취소 후 같은 requestId create 시 410 거절(할 일 생성 0건)
  const srvRoot=await mkdtemp(join(tmpdir(),'synk-fable-p2-srv-'));
  let srvTime='2026-12-07T01:00:00.000Z';
  const srvAlerts=[],srvMails=[];
  const srvItems=[
    formItem({responseId:'fable-srv-old',message:'안녕하세요 옛 일반 문의입니다',createdAt:'2026-12-01T00:30:00.000Z',submittedAt:'2026-12-01T00:30:00.000Z'}),
    formItem({responseId:'fable-srv-recent',message:'안녕하세요 최근 일반 문의입니다',createdAt:'2026-12-07T00:30:00.000Z',submittedAt:'2026-12-07T00:30:00.000Z'}),
  ];
  const srvReader={configured:()=>true,verify:async()=>({connected:true,formId:WEBSITE_INQUIRY_FORM_ID,verifiedAt:srvTime}),readPage:async()=>({items:structuredClone(srvItems),nextPageToken:null,questionMap:{}}),responseState:async()=>'present'};
  const srvApp=createCompanyApp({dataDir:srvRoot,port:0,allowTestHost:true,schedule:false,clock:()=>srvTime,websiteInquiryReader:srvReader,
    onCsUrgentAlert:ev=>{srvAlerts.push(ev);return {ok:true};},sendCsReceiptMail:m=>{srvMails.push(m);return {ok:true};}});
  const srvAddr=await srvApp.start(),srvBase='http://127.0.0.1:'+srvAddr.port;
  t.after(async()=>{await srvApp.stop();await rm(srvRoot,{recursive:true,force:true});});
  const srvAdmin=srvApp.store.createUser({name:'합성 관리자',email:'admin@fable-srv.example.test',role:'admin'}),srvTok=srvApp.store.mint('session',srvAdmin.id,{csrfToken:'srv-csrf'},30);
  const srvPost=(p,b)=>fetch(srvBase+p,{method:'POST',headers:{Cookie:'synk_company_session='+srvTok,Origin:srvApp.origin,'X-CSRF-Token':'srv-csrf','Content-Type':'application/json'},body:JSON.stringify(b)}).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal((await srvPost('/api/website-inquiries/configure',{enabled:true,revision:0})).status,200);
  await srvPost('/api/website-inquiries/collect',{});
  const srvOldRow=srvApp.store.all('websiteInquiries').find(r=>srvApp.store.decrypt(r.payload).responseId==='fable-srv-old');
  const srvRecRow=srvApp.store.all('websiteInquiries').find(r=>srvApp.store.decrypt(r.payload).responseId==='fable-srv-recent');
  // (1) 12-01 옛 문의 → 12-07 privacy 확정 → 접수 시각이 6일 전이어도 수정 시각 기준으로 텔레그램 경보 1건 발송
  srvAlerts.length=0;
  srvTime='2026-12-07T01:03:00.000Z';
  assert.equal((await srvPost('/api/website-inquiries/'+encodeURIComponent(srvOldRow.id)+'/purpose',{revision:srvOldRow.revision,decision:'privacy'})).status,200);
  const srvOldMeta=srvApp.store.get('csTriageMeta',srvOldRow.id);
  assert.equal(srvOldMeta.tier,'urgent');
  assert.equal(srvAlerts.length,1,'실제 server.mjs에서 12-01 옛 문의의 12-07 privacy 확정 시 텔레그램 경보 1건이 발송된다');
  assert.equal(srvOldMeta.telegramSuppressedAt??null,null);

  // (2) 12-07 최근 문의 최초 메일 대기(needsReceipt:true) 중 privacy 확정 → urgent + 접수 메일 1건 + 경보 1건 동시 성공
  srvApp.store.put('websiteInquiries',srvRecRow.id,{...srvRecRow,csTriaged:false,csTriagePending:{isUpdate:false,updated:false,needsReceipt:true,alertAt:srvRecRow.importedAt,token:'srv-init-pend'}});
  srvApp.store.remove('csTriageMeta',srvRecRow.id);
  for(const d of srvApp.store.all('csReceiptDispatches'))srvApp.store.remove('csReceiptDispatches',d.id);
  srvMails.length=0;srvAlerts.length=0;
  srvTime='2026-12-07T01:05:00.000Z';
  assert.equal((await srvPost('/api/website-inquiries/'+encodeURIComponent(srvRecRow.id)+'/purpose',{revision:srvRecRow.revision,decision:'privacy'})).status,200);
  const srvRecMeta=srvApp.store.get('csTriageMeta',srvRecRow.id);
  assert.equal(srvRecMeta.tier,'urgent');
  assert.equal(srvMails.length,1,'실제 server.mjs 연결에서 최초 메일 대기 중 privacy 확정 시 접수 메일 1건이 발송된다');
  assert.equal(srvAlerts.length,1,'실제 server.mjs 연결에서 긴급 경보 1건도 함께 발송된다');
  assert.equal(srvRecMeta.telegramSuppressedAt??null,null);

  // (3) 실제 메신저(direct-task-service)에서 pending requestId를 삭제 취소한 뒤 같은 requestId로 create 호출 시 410 거절(할 일 생성 0건)
  const opts=srvApp.messenger.taskOptionsForCompanyUser(srvAdmin.id);
  const selfRoom=opts.channels.find(c=>c.kind==='self');
  const selfAssignee=selfRoom.taskAssignees.find(p=>p.companyUserId===srvAdmin.id);
  const cancelledReqId='55555555-5555-4555-8555-555555555555';
  const cancelRes=srvApp.messenger.removeTaskForCompanyUser(srvAdmin.id,{requestId:cancelledReqId});
  assert.deepEqual(cancelRes,{removed:false},'반환 모양은 기존 계약을 유지한다');
  assert.throws(()=>srvApp.messenger.createTaskForCompanyUser(srvAdmin.id,{requestId:cancelledReqId,channelId:selfRoom.id,title:'취소된 문의 할 일',body:'생성되면 안 됨',assigneeId:selfAssignee.id,reviewerId:null,dueDate:null}),{status:410});
  assert.equal(srvApp.messenger.db.prepare("SELECT COUNT(*) AS n FROM messages WHERE body='생성되면 안 됨'").get().n,0,'취소 영수증이 기록된 requestId는 메신저 DB에 할 일 생성 자체를 0건 차단한다');
});

test('R4 GA2 · GA8: 구판 접수(비밀값에 handoffCode 없음 · 메타에만 코드 있음)는 동일 코드 재시도 통과, 코드 제거·교체는 409',t=>{
  const g=storeFixtureWithHandoff(t);
  const first=g.handoff.create({sourceService:'boss-diagnosis',targetService:'inquiry',purpose:'inquiry-prefill',allowedFields:['role'],payload:{role:'owner'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-r4-ga2-1'},{client:'ga2'});
  const second=g.handoff.create({sourceService:'boss-diagnosis',targetService:'inquiry',purpose:'inquiry-prefill',allowedFields:['role'],payload:{role:'owner'},consentAccepted:true,consentVersion:'v1',idempotencyKey:'idem-r4-ga2-2'},{client:'ga2'});
  const requestId=g.social.request();
  const base={requestId,name:'a',email:EMAIL,message:'문의',consent:true,handoffCode:first.handoffCode};
  const created=g.social.inquiries.submit(base,g.social.ctx);
  // 구판 저장 모양 재현: 비밀값에서 handoffCode만 제거(csTriageMeta에는 남아 있음)
  const secretKey='social-inquiry:'+created.receiptId;
  const legacySecret={...g.social.store.secret(secretKey)};
  delete legacySecret.handoffCode;
  g.social.store.setSecret(secretKey,legacySecret);
  assert.equal(g.social.store.get('csTriageMeta',created.receiptId).handoffCode,first.handoffCode);
  // GA2: 같은 코드로 재시도하면 구판 호환으로 통과한다
  const retried=g.social.inquiries.submit(base,g.social.ctx);
  assert.equal(retried.duplicate,true);assert.equal(retried.handoffLinked,true);
  // GA8: 코드를 빼거나 다른 코드로 바꿔 재시도하면 409 거절
  assert.throws(()=>g.social.inquiries.submit({requestId,name:'a',email:EMAIL,message:'문의',consent:true},g.social.ctx),{status:409});
  assert.throws(()=>g.social.inquiries.submit({...base,handoffCode:second.handoffCode},g.social.ctx),{status:409});
});

test('R4 GA4 · GA10 · GA5: 이전 경보 세대 비동기 완료가 새 세대 재시도를 막지 못하고, 구판 주소 예약(day 없음)은 같은 KST 날 재시도를 허용한다',async t=>{
  // GA4 + GA10: 1세대 발송 예약 직후 2세대 새 긴급 사유가 붙고, 2세대는 실패·1세대만 뒤늦게 성공해도 2세대 telegramNotifiedAt은 비어 있어야 한다
  const f=storeFixture(t);
  let resolveGen1=null;
  let calls=0;
  const svc=createCsTriageService({store:f.store,clock:f.clock,onUrgentAlert:()=>{
    calls++;
    if(calls===1){
      const p=new Promise(r=>{resolveGen1=r;});
      // 1세대 발송이 예약된 직후 동기적으로 2세대 새 긴급 사유(접속 불가)가 도착하고 2세대 발송은 실패
      svc.onInquiryReceived({inquiryId:'inq-gen',source:'website-form',message:'환불 및 로그인 접속 불가 장애',reclassifyOnly:true});
      return p;
    }
    if(calls===2)return {ok:false}; // 2세대 실패
    return {ok:true}; // 2세대 재시도 성공
  }});
  svc.onInquiryReceived({inquiryId:'inq-gen',source:'website-form',message:'환불 부탁드립니다'});
  assert.equal(f.store.get('csTriageMeta','inq-gen').alertGeneration,1);
  assert.equal(f.store.get('csTriageMeta','inq-gen').telegramNotifiedAt,null,'2세대 실패 뒤 미발송 상태');
  // 이제 1세대 비동기 발송이 뒤늦게 성공으로 완료
  resolveGen1({ok:true});
  await new Promise(r=>setImmediate(r));
  assert.equal(f.store.get('csTriageMeta','inq-gen').telegramNotifiedAt,null,'1세대 지연 성공이 2세대 telegramNotifiedAt을 오염시키지 않는다');
  // 2세대 재시도 시 정상 발송된다
  svc.onInquiryReceived({inquiryId:'inq-gen',source:'website-form',message:'환불 및 로그인 접속 불가 장애',reclassifyOnly:true});
  assert.equal(calls,3);
  assert.ok(f.store.get('csTriageMeta','inq-gen').telegramNotifiedAt,'2세대 재시도가 정상 완료된다');

  // GA5: 구판 주소 예약(day 없음, reservedAt만 있음)이 일일 상한을 채워도 같은 KST 날 같은 문의 재시도는 허용한다
  const f5=storeFixture(t);
  f5.time='2026-12-07T02:00:00.000Z'; // 11:00 KST
  const lim=createReceiptMailLimiter({store:f5.store,clock:f5.clock,dailyMax:1});
  const first=lim.reserve('legacy@example.test','inq-legacy-day');
  assert.equal(first.ok,true);
  // 구판 모양 재현: 주소 예약에서 day 필드 삭제
  const addrRow=f5.store.get('csReceiptMailLimits',first.addr);
  delete addrRow.day;
  f5.store.put('csReceiptMailLimits',first.addr,addrRow);
  const retry=lim.reserve('legacy@example.test','inq-legacy-day');
  assert.equal(retry.ok,true,'구판 주소 예약도 같은 KST 날 동일 문의 재시도는 daily 상한에 막히지 않는다');
  assert.equal(retry.counted,false);
});
