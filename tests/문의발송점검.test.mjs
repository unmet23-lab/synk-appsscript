import test from 'node:test';
import assert from 'node:assert/strict';
import {초안쓰기} from '../tools/문의답장/초안.mjs';
import {대조,반송신호,출시집계} from '../tools/문의발송점검.mjs';
import {답할행인가,답장언어문제,언어짐작,카드지문,행글지문,묶음열쇠} from '../tools/문의답장/핵심.mjs';
import morning from '../tools/아침점검.js';

const now=Date.parse('2026-12-23T02:30:00Z'),at=n=>new Date(now-n*3600000).toISOString();
const m='Сайн байна уу? Хичээл хэзээ эхлэх вэ?',body='Сайн байна уу? Хүсэлт илгээсэн танд баярлалаа.';
const r={id:'a',responseId:'form',createdAt:at(10),status:'new',message:m,email:'fake@example.test',routing:{receipt:{language:'mn',status:'sent'}}};
const second={...r,id:'b'};
const c={refId:묶음열쇠(r.email),n:1,test:false,createdAt:at(9),rowIds:['a','b'],rowTexts:{a:행글지문(r),b:행글지문(second)},
  draft:{subject:'Сайн байна уу?',body,language:'mn'},state:'pending'};
const fp=카드지문({...c,...c.draft});
const audit=(patch={})=>대조({now,rows:[r],book:{groups:{[c.refId]:{fingerprint:fp}},cards:{[fp]:c}},bus:new Map([[fp,{status:'pending'}]]),sent:new Map(),...patch});
test('approval, draft, prior receipt and reply are distinct and counts contain no addresses',()=>{
  assert.deepEqual(audit().replies,{pending:1});
  assert.deepEqual(audit({bus:null}).replies,{draft:1});
  assert.deepEqual(audit({bus:new Map([[fp,{status:'approved'}]])}).replies,{approved:1});
  assert.deepEqual(audit({rows:[{...r,status:'replied'}]}).replies,{missingEvidence:1});
  assert.doesNotMatch(JSON.stringify(audit()),/@|Хичээл/);
});
test('one sent message only covers an additional row with matching evidence',()=>{
  const rows=[{...r,status:'replied',replyDraft:body},{...second,status:'replied'}];
  const sent=new Map([['a',{at:now-10000}]]);
  assert.deepEqual(audit({rows,sent}).replies,{sent:1,missingEvidence:1});
  const book={groups:{},cards:{[fp]:{...c,state:'sent',sendRowId:'a'}}};
  assert.deepEqual(audit({rows,sent,book}).replies,{sent:1,combined:1});
  assert.equal(audit({rows:[rows[0],{...rows[1],message:'Changed'}],sent,book}).replies.missingEvidence,1);
});
test('reply uses authored language, accepts a question outside the form and blocks internal probes',()=>{
  const ask={...r,message:'[SYNK 사전예약]\n관심: 몽글 앱\n'+m+'\n들어온 곳: web · 화면 언어 영어'};
  assert.equal(답할행인가(ask),true);
  assert.equal(언어짐작({rows:[ask]}),'mn');
  assert.equal(답장언어문제({rows:[ask]},c.draft),false);
  assert.equal(답장언어문제({rows:[ask]},{language:'mn',body:'We will contact you.'}),true);
  assert.equal(답할행인가({...r,message:'[시스템 점검 테스트 - 확인 후 즉시 삭제 예정] 확인'}),false);
});
test('no model call for an unresolved preference, no extra launch data in logs',async()=>{
  let calls=0;
  const draft=await 초안쓰기({문의언어확인:true,답장말짐작:'review'},{부르기:async()=>{calls++;}});
  assert.equal(calls,0);assert.equal(draft.ok,false);
  assert.doesNotMatch(JSON.stringify(출시집계({email:r.email,products:[{product:'world',ready:r.email,email:r.email}]})),/@/);
  assert.equal(언어짐작({rows:[{...r,message:'I want to learn Korean, please tell me the price.'}]}),'en');
  assert.equal(언어짐작({rows:[{...r,message:'Olá, qual o preço do curso?'}]}),'pt');
  for(const [message,lang] of [['starter video 패키지 문의합니다','ko'],['안녕하세요. YouTube Shorts video 제작 price 문의합니다','ko'],
    ['Starter Video Package 사용 가능합니까?','ko'],['I want to register. 지금 바로 수강 신청합니다.','review'],
    ['Здравствуйте! Сколько стоит курс? Можно записаться на занятие в воскресенье?','ru'],
    ['Цагийн хуваарь харъя.','mn'],['Захиалгыг шалгаад эргэн мэдэгдье.','mn']]){
    const group={rows:[{...r,message}]};
    assert.equal(언어짐작(group),lang);
    assert.equal(답장언어문제(group,{body:message,language:lang}),lang==='review');
  }
  assert.equal(언어짐작({rows:[{...r,message:'???',routing:{reviewedLanguage:'mn'}}]}),'mn');
  const malformed={...r,message:'[SYNK 사전예약]\u2028궁금한 점: 3명 단체 수강 희망합니다.'};
  assert.equal(답할행인가(malformed),true);
  assert.equal(답장언어문제({rows:[malformed]},{language:'ko',body:'수업 안내를 보내드립니다.'}),false);
  assert.equal(답장언어문제({rows:[malformed]},{language:'en',body:'Please let us know.'}),true);
});
test('bounce probe reads counts without opening mail or claiming delivery, failed lookup is visible',async()=>{
  const account={email:'founder@synk.im'},config={accounts:[account],client:{},since:now-300000};
  const result=await 반송신호({...config,fetchImpl:async url=>{
    assert.doesNotMatch(url,/messages\/|example\.test/);
    return {ok:true,json:async()=>url.includes('oauth2.')?{access_token:'fixture'}:url.includes('profile')?
      {emailAddress:account.email}:{messages:[{id:'mock'}],nextPageToken:'more'}};
  }});
  assert.deepEqual(result,{checked:1,failed:0,suspected:1,truncated:true});
  assert.equal((await 반송신호({...config,fetchImpl:async()=>{throw Error('offline');}})).failed,1);
});
test('temporary overdue failures retry once, authorization errors stop',async()=>{
  let n=0;
  const call=status=>morning.cs미응답점검({url:'https://example.test/',token:'demo',fetchImpl:async()=>++n===1?{ok:false,status}:{ok:true,json:async()=>({count:1,items:[{id:'a'}]})}});
  assert.equal((await call(503)).count,1);
  n=0;assert.equal((await call(401)).failed,true);assert.equal(n,1);
});
