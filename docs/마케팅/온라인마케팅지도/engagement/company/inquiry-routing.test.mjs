import test from 'node:test';
import assert from 'node:assert/strict';
import {inquiryLanguage,replyProblem,inquiryKind,isShopSheet,sheetRightsRequest} from './inquiry-routing.mjs';
import {buildWebsiteTriageEvent,createCsTriageService,websiteReceiptStatus} from './cs-triage.mjs';
import {inquirySendIssue} from './pulse-mail.mjs';
import {launchPlan,websiteInquiryRegistration} from './website-inquiry-registration.mjs';

const start=Date.parse('2026-12-01T00:00:00Z'),at=hours=>new Date(start+hours*3600000).toISOString();
const consent='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
const row=(message,props={})=>({message,id:'demo',responseId:'form',email:'demo@example.test',createdAt:at(0),status:'new',consent,type:'출시 소식 문의',...props});
const reserve=(props={},extra='',choice='몽글 앱')=>row('[SYNK 사전예약]\n관심: '+choice+'\n들어온 곳: web · 화면 언어 몽골어'+extra,props);
const event=data=>buildWebsiteTriageEvent({id:data.id,row:{classification:{}},now:at(1),data});
const ko='안녕하세요. 요청해 주신 내용을 확인했습니다.',mn='Сайн байна уу? Хичээл хэзээ эхлэх вэ?',en='Hello, can you send pricing?';
function fixture(data){
  const map=new Map();
  const store={get:(k,id)=>map.get(k+':'+id),put:(k,id,v)=>map.set(k+':'+id,v),transaction:fn=>fn(),
    view:()=>[],all:k=>[...map].filter(([key])=>key.startsWith(k+':')).map(([,v])=>v),decrypt:x=>x};
  store.put('websiteInquiries',data.id,{id:data.id,payload:data,status:data.status,revision:1});
  return store;
}
test('explicit preference wins across scripts, quoted requests are ignored, conflicting requests are held',()=>{
  for(const [request,body,lang] of [
    ['TOPIK I 대비반 문의합니다','TOPIK I 대비반은 3월에 개강합니다.','ko'],
    ['토요일 10:00 AM 수업 신청 가능한가요?','I. 과정 안내\n매주 토요일 오전(10:00 AM)에 수업이 진행됩니다.','ko'],
    ['안녕하세요. IT 기업 홍보 영상 제작 문의합니다.','안녕하세요. 요청하신 IT 기업 홍보 영상 제작 견적을 안내드립니다.','ko'],
    ['IT 회사입니다. 기업 교육 견적 문의드립니다.','IT 분야 기업 교육을 안내드립니다.','ko'],
    ['Солонгос хэлний курс хэзээ эхлэх вэ?','Сайн байна уу? Манай онлайн курс 3 сарын 5-нд эхэлнэ. Баярлалаа.','mn']
  ]){
    assert.equal(inquiryLanguage(row(request)).language,lang);
    assert.equal(replyProblem(row(request),body,lang),'');
  }
  for(const [message,lang] of [['Цагийн хуваарь харъя.','mn'],['Захиалгыг шалгаад эргэн мэдэгдье.','mn'],['Partnership opportunity?','en'],
    ['영어로 답변은 하지 마세요.','review'],['영어로 답장 말고 전화 주세요.','review'],
    ['Starter Video Package 사용 가능합니까?','ko'],['Starter Video Package 제작 문의','ko'],
    ['안녕하세요. Starter Video 패키지 문의합니다.\nThanks, Kim Minjun','ko'],
    ['您好，我想咨询企业培训合作的价格和课程安排。감사합니다.','zh'],['Hola, necesito información sobre el precio del curso. 감사합니다.','es'],
    ['I want to register. 지금 바로 수강 신청합니다.','review'],
    ['안녕하세요! I want to join the TOPIK class. Is there a seat?','en'],['I cannot write in Korean well','en'],
    ['Солонгос хэлээр бичихэд хэцүү байна','mn'],['Сургалтын мэдээлэл авъя.','mn'],['영어 말고 한국어로 답장해 주세요','ko'],
    ['Starter Video 패키지 문의합니다','ko'],['Instagram DM 자동화 되나요?','ko'],['Xylophone Pro 사용이 가능한가요?','ko'],
    ['I want to learn Korean, please tell me the price.','en'],['Hicheel hezee ehleh ve','mn'],
    ['Olá, qual o preço do curso?','pt'],['Could you reply in detail?','en'],['Please reply in the next two days.','en'],['수업은 영어로 안내해 주시나요?','ko'],
    [ko+' Please reply in English.','en'],[en+' 몽골어로 답장 부탁합니다.','mn'],
    ['アクセスできません。韓国語で返信してください。','ko'],[en+' Please answer in German.','de'],
    [mn+'\n> Please reply in English.','mn'],['Reply in English. Respond in Korean.','review'],
    ['Do not answer in English.','review'],['Reply in Finnish.','review'],['مرحبا','review']]){
    assert.equal(inquiryLanguage(row(message)).language,lang,message);
  }
});
test('a shop sheet is answered in the language of the screen, menus and house rules in other languages do not count',()=>{
  const sheet=(lines,end='들어온 곳: sheet · 화면 언어 한국어 · 한국어로 답장')=>'[오늘 세 가지]\n가게 이름: MOMENT COFFEE\n'+lines+'\n'+end;
  for(const lines of ['파는 것: Americano, Flat white, Basque cheesecake','운영 조건: 영어로 답장 가능, 예약제','말투: Please reply in English when you visit us','파는 것: хуушуур, бууз, 김치찌개']){
    for(const head of ['','[SYNK 기능 점검 · 실제 문의 아님]\n'])assert.equal(inquiryLanguage(row(head+sheet(lines))).language,'ko',head+lines);
  }
  assert.equal(replyProblem(row(sheet('운영 조건: 영어로 답장 가능')),ko,'ko'),'');
  // 표시가 첫 줄이 아니면 손님이 쓴 말을 그대로 읽는다
  assert.equal(inquiryLanguage(row('영어로 답장해 주세요.\n[오늘 세 가지]\n들어온 곳: sheet · 한국어로 답장')).language,'review');
  // 인용한 줄을 걷은 뒤에 표시가 첫 줄이 된 글도 한 장이 아니다. 손님이 부탁한 말로 답한다
  assert.equal(inquiryLanguage({...row('> 이전 안내\n[오늘 세 가지]\n영어로 답장해 주세요.'),routing:{reviewedLanguage:'ko'}}).language,'en');
});
test('a shop sheet is recognised by its first line only, and only the sender speaking about their own data is a rights request',()=>{
  const sheet=lines=>'[오늘 세 가지]\n가게 이름: 연두지붕 케이크 공방\n'+lines+'\n들어온 곳: sheet · 화면 언어 한국어 · 한국어로 답장';
  for(const message of [sheet('값: 1호 43,000원'),'[SYNK 기능 점검 · 실제 문의 아님]\r\n'+sheet('값: 1호 43,000원'),'\n[오늘 세 가지] \n가게 이름: 가','[오늘 세 가지]'])assert.equal(isShopSheet(message),true,message);
  for(const message of ['안녕하세요.\n[오늘 세 가지]\n가게 이름: 가','[오늘 세 가지] 받고 싶어요','오늘 세 가지','',null])assert.equal(isShopSheet(message),false,String(message));
  // 가게가 제 손님께 두는 규정과 파는 일은 우리에게 하는 요청이 아니다
  for(const house of ['운영 조건: 예약 때 받은 이름과 연락처는 한 달 뒤 삭제합니다','운영 조건: 당일 취소 안 됨, 문구 수정 2회','운영 조건: 늦은 밤 연락은 사절','운영 조건: 광고 문자 수신 거부는 매장으로 연락 주세요',
    '운영 조건: 단체 문자, 무료수신거부 080-123-4567','운영 조건: 문자 수신 거부 손님께는 알림을 보내지 않습니다','피할 것: 수신 거부감이 드는 문구','운영 조건: 개인정보 삭제를 원하시면 매장으로 연락 주세요',
    '운영 조건: 개인정보 열람은 요청하시면 해 드립니다','운영 조건: 광고가 싫으시면 수신 거부해 주세요','운영 조건: 메일로 사진을 보내지 마시고 카톡으로 주세요','운영 조건: 밤 9시 이후에는 연락하지 말아 주세요',
    '하는 일: 저희 사진관은 배경을 지워 주는 사진을 찍습니다','하는 일: 개인정보 파기 대행, 문서 폐기','피할 것: 광고 같은 말투로 보내지 말 것','운영 조건: 메일 문의는 받지 않습니다'])assert.equal(sheetRightsRequest(sheet(house)),false,house);
  // 대상과 부탁 사이에 때나 다른 말이 끼거나, 여럿을 함께 적거나, 철회와 거부로 적어도 우리에게 하는 요청이다
  for(const own of ['운영 조건: 답장을 보낸 뒤 제 이메일은 지워 주세요','피할 것: 메일은 그만 보내 주세요','하는 일: 보낸 한 장을 모두 삭제해 주세요','제 이메일은 답장 후 삭제해 주세요','제 이메일은 답장을 보낸 뒤 지워 주세요',
    '보낸 한 장은 확인 후 삭제해 주세요','제 연락처와 이메일을 지워 주세요','제 이름과 전화번호 삭제해 주세요','개인정보 수집·이용 동의를 철회해 주세요','개인정보 삭제를 원합니다','제 정보 삭제하고 싶습니다',
    '이메일 수신을 거부합니다','메일은 앞으로 보내지 마세요','마케팅 수신 동의 철회합니다','운영 조건: 당일 취소 안 됨 / 제 이메일 owner@example.com 은 일이 끝나면 지워 주세요','다 쓰셨으면 제 정보는 삭제해 주세요','Please delete my data'])assert.equal(sheetRightsRequest(sheet(own)),true,own);
  // 가게가 「회사에 납품해 드립니다」라고 적어도 우리에게 하는 공급 제안이 아니다
  assert.equal(inquiryKind(row('회사 간식을 납품해 드립니다')),'vendor');
  assert.equal(inquiryKind(row(sheet('파는 것: 회사 간식을 납품해 드립니다'))),'consultation');
  assert.equal(inquiryKind(row('[SYNK 기능 점검 · 실제 문의 아님]\n'+sheet('파는 것: 케이크'))),'test');
  // 접수 확인 메일은 다른 한국어 문의와 똑같이 나간다
  const received=event(row(sheet('운영 조건: 사흘 전까지 환불'),{type:'SHIFT · AI 업무 자동화'}));
  assert.equal(received.locale,'ko');assert.equal(received.recipientEmail,'demo@example.test');assert.equal(received.isTest,false);
});
test('direct text outranks screen, unsupported templates never send Korean by default',()=>{
  for(const [s,lang] of [[mn,'mn'],[en,'en'],[ko,'ko'],['Sain baina uu','mn'],['Xin chào','vi'],
    ['Здравствуйте!','ru'],['こんにちは','ja'],['请问价格是多少','zh'],['Hola, gracias','es']]){
    const data=reserve({},'\n궁금한 점: '+s),e=event(data);
    assert.equal(e.locale,lang,s);assert.equal(!!e.recipientEmail,['ko','en','mn'].includes(lang));
  }
  for(const [s,language] of [['starter video 패키지 문의합니다','ko'],['안녕하세요. YouTube Shorts video 제작 price 문의합니다','ko'],
    ['Здравствуйте! Сколько стоит курс? Можно записаться на занятие в воскресенье?','ru'],['Здоровье','ru'],
    ['Здравствуйте. Сайн байна уу?','review'],['Цагийн хуваарь харъя.','mn'],['Захиалгыг шалгаад эргэн мэдэгдье.','mn']]){
    assert.equal(inquiryLanguage(row(s)).language,language,s);
    assert.equal(!!event(row(s)).recipientEmail,['en','mn','ko'].includes(language),s);
    if(language!=='review')assert.equal(replyProblem(row(s),s,language),'');
    assert.ok(replyProblem(row(s),en,'en'));
  }
  assert.equal(event(reserve()).recipientEmail,undefined);
  assert.equal(inquiryKind(row('[SYNK 사전예약]\u2028궁금한 점: 3명 단체 수강 희망합니다.')),'consultation');
  assert.equal(inquiryKind(row('저희는 의류를 판매합니다. 영상 제작 견적 문의드립니다.')),'consultation');
  assert.equal(event(reserve({},'\n'+mn)).recipientEmail,'demo@example.test');
});
test('fixed receipt is sent once in the correct language and failure cannot replay a changed language',()=>{
  const data=row(en),store=fixture(data),seen=[];
  const service=createCsTriageService({store,clock:()=>at(1),sendReceiptMail:m=>{seen.push(m);return {ok:false};}});
  service.onInquiryReceived(event(data));service.onInquiryReceived(event({...data,message:ko}));
  assert.equal(seen.length,1);assert.match(seen[0].subject,/inquiry/);
  assert.equal(websiteReceiptStatus(store,data.id).status,'failed');
});
test('internal form checks cannot trigger a receipt or a pending reply, genuine test questions remain',()=>{
  for(const message of ['[시스템 점검 테스트 - 확인 후 즉시 삭제 예정] 연결 시험','[SYNK 기능 점검 · 실제 문의 아님] 확인']){
    const data=row(message);assert.equal(event(data).recipientEmail,undefined);
    assert.equal(createCsTriageService({store:fixture(data)}).listOverdue({nowIso:at(48)}).count,0);
    assert.equal(replyProblem(data,ko),'excluded');
  }
  assert.equal(inquiryKind(row('테스트 버전을 신청할 수 있나요?')),'consultation');
  assert.equal(inquiryKind(row('We supply discounted API access.')),'vendor');
  assert.equal(inquiryKind(row('What does this mean?\n> [SYNK 기능 점검 · 실제 문의 아님]')),'consultation');
});
test('the relay rechecks both the stored request and the address, no client language claim is trusted',()=>{
  const data=row(mn),store=fixture(data),mail={key:'inquiry-reply:demo:abc',to:data.email,body:mn};
  assert.equal(inquirySendIssue(store,mail),'');
  assert.equal(inquirySendIssue(store,{...mail,body:ko}),'language-mismatch');
  assert.equal(inquirySendIssue(store,{...mail,to:'else@example.test'}),'inquiry_changed');
  assert.equal(inquirySendIssue(fixture(reserve()),mail),'excluded');
  assert.equal(replyProblem(data,mn,'ko'),'language-mismatch');
  assert.equal(replyProblem(data,'Сургалтын мэдээллийг хавсаргалаа. Та шалгаад холбогдоорой.'),'');
  const held=fixture(row('???')),pending=held.get('websiteInquiries','demo');
  assert.equal(inquirySendIssue(held,mail),'language-review');
  held.put('websiteInquiries','demo',{...pending,status:'reviewing',draftEdited:true,replyDraft:mn,checkedReplyRevision:1});
  assert.equal(inquirySendIssue(held,mail),'');
  assert.equal(inquirySendIssue(held,{...mail,body:ko}),'language-review');
  held.put('websiteInquiries','demo',{...pending,salesPurpose:'privacy'});
  assert.equal(inquirySendIssue(held,mail),'language-review');
  const privacy=fixture(row(mn));privacy.put('websiteInquiries',data.id,{...privacy.get('websiteInquiries',data.id),salesPurpose:'privacy'});
  assert.equal(inquirySendIssue(privacy,mail),'');
});
test('follow-up stages use original receipt time, retry failed writes and stop at reply',()=>{
  const data=row(mn),store=fixture(data),notices=[];
  let tick,now=at(1),ready=false;
  const service=createCsTriageService({store,clock:()=>now,websiteInquiries:{setFollowUp:f=>{tick=f;}},
    ownerAlerts:{record:msg=>{if(!ready)return null;msg.afterWrite();notices.push(msg.text);return true;}}});
  tick();now=at(2);tick();assert.equal(notices.length,0);ready=true;
  for(const h of [2,20,24]){
    assert.equal(service.notifyDue(start+h*3600000-1),0);
    assert.equal(service.notifyDue(start+h*3600000),1);
    assert.equal(service.notifyDue(start+h*3600000+1),0);
  }
  assert.equal(notices.length,3);assert.ok(!notices.join().includes(data.email)&&!notices.join().includes(mn));
  store.put('websiteInquiries',data.id,{...store.get('websiteInquiries',data.id),status:'replied',followUpStage:0});
  now=at(26);tick();assert.equal(notices.length,3);
  for(const id of ['bad','good'])store.put('websiteInquiries',id,{id,payload:data,status:'new',revision:1});
  createCsTriageService({store,clock:()=>now,websiteInquiries:{setFollowUp:f=>{tick=f;}},ownerAlerts:{
    record:msg=>{if(msg.href.includes('bad'))throw Error('test');msg.afterWrite();return true;}}});
  assert.equal(tick(),1);assert.equal(store.get('websiteInquiries','good').followUpStage,24);
});
test('a product/address pair occurs once, different products remain independent, old addresses are removed',()=>{
  const old=reserve(),second=reserve({id:'two',createdAt:at(1),email:'DEMO@example.test'},'','몽글 앱 · SYNK WORLD');
  const updated=reserve({id:'three',createdAt:at(2),email:'new@example.test'},'\n다시 등록: 앞서 demo@example.test로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)');
  assert.equal(websiteInquiryRegistration(updated).waitlistOnly,true);
  const result=launchPlan([updated,second,old]);
  assert.deepEqual(launchPlan([second,old]).candidates.map(r=>r.product),['mongle','world']);
  assert.deepEqual(result.candidates.map(r=>[r.product,r.rowId]),[['mongle','three']]);
  assert.equal(result.summary.products[0].duplicates,1);assert.equal(result.summary.corrected,1);
  assert.doesNotMatch(JSON.stringify(result),/@/);
  for(const who of ['같은 이메일','demo@example.test']){
    const reduce=reserve({id:'reduce',createdAt:at(2)},'\n다시 등록: 앞서 '+who+'로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)');
    assert.equal(launchPlan([reserve({},'','(안 고름)'),reduce]).candidates[0].rowId,'reduce');
    assert.deepEqual(launchPlan([reduce,second]).candidates.map(r=>[r.product,r.rowId]),[['mongle','reduce']]);
    assert.equal(launchPlan([second,reduce],id=>id==='two'?'sending':null).candidates.length,0);
    assert.equal(launchPlan([second,{...reduce,consent:''}]).candidates.length,0);
  }
  for(const withdraw of [row('수신 거부합니다'),row('please',{salesPurpose:{decision:'privacy'}})]){
    assert.equal(launchPlan([old,{...withdraw,id:'noDate',createdAt:null}]).candidates.length,0);
  }
});
test('launch eligibility excludes missing consent, withdrawals, sent, uncertain and malformed rows',()=>{
  const r=reserve();
  const question={...r,message:r.message.replace('들어온 곳:', '궁금한 점: When?\n들어온 곳:')};
  assert.equal(launchPlan([question]).candidates.length,1);
  const replied={...question,status:'replied',message:question.message.replace('When?', 'When?\nHow much?')};
  assert.equal(launchPlan([replied]).candidates.length,1);
  assert.equal(launchPlan([replied],()=> 'unconfirmed').candidates.length,0);
  assert.equal(replyProblem(row('???',{routing:{reviewedLanguage:'en'}}),en,'en'),'');
  assert.equal(launchPlan([r,reserve({id:'two',status:'closed'},'','SYNK WORLD')]).candidates.length,1);
  for(const cases of [[reserve({consent:''})],[r,row('unsubscribe',{id:'b'})],[reserve({status:'closed'})],[reserve({},'','(안 고름)')]]){
    assert.equal(launchPlan(cases).candidates.length,0);
  }
  const closed=reserve({status:'closed'}),again=reserve({id:'new',createdAt:at(2)});
  assert.equal(launchPlan([again,closed]).candidates[0].rowId,'new');
  assert.equal(launchPlan([closed,again],id=>id===closed.id?'sending':null).candidates.length,0);
  assert.equal(launchPlan([closed,row('unsubscribe',{id:'withdraw'}),again]).candidates.length,0);
  for(const history of ['sent','unconfirmed','sending'])assert.equal(launchPlan([r,reserve({id:'second'})],id=>id===r.id?history:null).candidates.length,0);
});
