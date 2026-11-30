import test from 'node:test';
import assert from 'node:assert/strict';
import {directFunnelFact,formFunnelFact,funnelPeriod,funnelSummary,normalizeSalesOutcome,salesOutcomeView} from './website-inquiry-funnel.mjs';
import {inquiryQuestionMap,normalizeGoogleInquiry,WEBSITE_INQUIRY_FORM_ID} from './website-inquiry-google.mjs';

const at='2026-11-30T03:00:00Z',clock=()=>at;
test('historic form questions and optional channel answers remain compatible',()=>{
  const titles=['문의 유형','문의 내용','개인정보 수집·이용 동의'],form={formId:WEBSITE_INQUIRY_FORM_ID,settings:{emailCollectionType:'RESPONDER_INPUT'},items:[]};
  const add=t=>form.items.push({title:t,questionItem:{question:{questionId:'q'+form.items.length}}});
  titles.forEach(add);const initial=inquiryQuestionMap(form);assert.equal(initial.receivedChannel,undefined);
  add('유입 경로 (선택)');const updated=inquiryQuestionMap(form);assert.equal(updated.receivedChannel,'q3');
  const input={responseId:'synthetic',createTime:at,respondentEmail:'test@example.invalid',answers:{}};
  for(const key of ['q0','q1','q2'])input.answers[key]={textAnswers:{answers:[{value:'합성'}]}};
  assert.equal(normalizeGoogleInquiry(input,updated).receivedChannel,undefined);
  input.answers.q3={textAnswers:{answers:[{value:'유튜브'}]}};
  assert.equal(formFunnelFact(normalizeGoogleInquiry(input,updated),{}),null);
  assert.equal(formFunnelFact(normalizeGoogleInquiry(input,updated),{},'product').observed,'유튜브');
  assert.equal(formFunnelFact({receivedChannel:'private@example.test'},{},'product').observed,null);
  add('유입 경로 (선택)');assert.equal(inquiryQuestionMap(form).receivedChannel,undefined);
});
test('waitlists, privacy requests and test replies do not become real customer inquiries',()=>{
  const sample={type:'출시 소식 문의',message:'[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: youtube · 화면 언어 한국어'};
  assert.equal(formFunnelFact(sample,{}),null);
  assert.equal(formFunnelFact({...sample,message:sample.message+'\n궁금한 점: 합성 질문'},{},'product').observed,'유튜브');
  assert.equal(formFunnelFact(sample,{category:'privacy'}),null);
});
test('cohorts follow Korean days; measured positives and missing facts remain distinct',()=>{
  const p=funnelPeriod(new URLSearchParams('start=2026-11-30&end=2026-11-30'),clock);
  const result=funnelSummary([
    {createdAt:'2026-11-29T14:59:59Z',observed:'유튜브'},
    {createdAt:'2026-11-29T15:00:00Z',observed:'유튜브',outcome:{consultation:false,contract:'2026-11-30'}},
    {createdAt:'2026-11-29T15:01:00Z',observed:'유튜브'}],{...p,at});
  assert.deepEqual(result.채널별,[{채널:'유튜브',문의:2,상담:0,계약:1,상담미확인:1,계약미확인:1}]);
  assert.throws(()=>funnelPeriod(new URLSearchParams('start=2026-02-30&end=2026-11-30'),clock));
  assert.throws(()=>normalizeSalesOutcome({revision:1,channel:'자유 채널명',consultation:false,contract:null},{createdAt:at},at));
});
test('direct receipts use only valid source platforms and current original permissions; tombstones have no outcomes',()=>{
  const id='web-'+'a'.repeat(64),user={id:'s',active:true,role:'admin'},rows={channels:{id:'c',platform:'instagram',active:true},socialInquiryReceipts:{id,createdAt:at}};
  const store={get:k=>rows[k],secret:()=>({message:'합성 직접 문의'})},row={id,source:'website-inquiry',inquiryOrigin:'https://synk.im',channelId:'c'};
  const fact=()=>directFunnelFact(store,user,row,clock);
  assert.equal(fact(),null);
  rows.socialInquiryReceipts.salesPurpose='product';assert.equal(fact().observed,null);row.inquiryClickId='click';row.postId='post';
  const read=store.secret;
  rows.socialInquiryReceipts.salesPurpose=null;
  for(const message of ['개인정보 수집·이용 동의를 철회합니다.','개인정보 수집 이용에 대한 동의를 철회합니다.',
    '개인정보 수집ㆍ이용 동의를 철회합니다.','동의 철회 요청드립니다.','제 연락처 좀 지워 주세요.',
    '제 개인정보 파기해 주세요.','개인정보 처리 중지 요청합니다.','연락처 이용을 중단해 주세요.']){
    store.secret=()=>({message});assert.equal(fact(),null,message);
  }
  store.secret=read;rows.socialInquiryReceipts.salesPurpose='product';
  assert.equal(fact().observed,'인스타그램');assert.equal(salesOutcomeView(fact(),null,3).revision,3);
  assert.equal(directFunnelFact(store,{...user,role:'member'},row,clock),null);
  rows.channels.hidden=true;assert.equal(fact(),null);rows.channels.hidden=false;
  rows.socialInquiryReceipts.createdAt='2026-08-20T00:00:00Z';assert.equal(fact(),null);
  rows.socialInquiryReceipts.createdAt=at;rows.socialInquiryReceipts.deletedAt=at;assert.equal(fact(),null);
});

test('closed and open cohorts combine confirmed negatives and unknowns in either stage',()=>{
  const period={start:'2026-11-30',end:'2026-11-30',at};
  const unknown={채널:'유튜브',문의:1,상담:0,계약:0,상담미확인:1,계약미확인:1};
  const open={createdAt:at,observed:'유튜브',outcome:{consultation:false,contract:false}};
  assert.deepEqual(funnelSummary([],{...period,finalized:[unknown]}).채널별,[{...unknown,상담:null,계약:null}]);
  assert.deepEqual(funnelSummary([open],{...period,finalized:[unknown]}).채널별,[{...unknown,문의:2}]);
});
