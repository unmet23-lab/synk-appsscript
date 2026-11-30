import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteInquiryRegistration,summarizeWebsiteRegistrations} from './website-inquiry-registration.mjs';

const topik=(patch={})=>({email:'first@example.test',type:'LAB · 한국어 교육',status:'new',message:'[TOPIK 4급 온라인 반 관심 등록]\n이름: 시험\n지금 급수: 3급\n4급이 필요한 때: 다음 학기\n토요일 시간: 오후\n들어온 곳: univ-test · 화면 언어 몽골어',...patch});
const ub=(consult=false,patch={})=>({email:'first@example.test',type:consult?'PATH · 유학·취업 연계':'LAB · 한국어 교육',status:'new',message:`[울란바토르 관심 등록 · ${consult?'유학 상담':'학원'}]\n이름: 시험\n누가 적었나: 학생 본인\n학생 한국어: 처음\n한국에 가려는 때: 내년\n${consult?'생각하는 유학: 학사':'다니기 좋은 때: 오후'}\n함께 등록: ${consult?'학원':'유학 상담'}\n들어온 곳: club-test · 화면 언어 한국어`,...patch});

test('three published registration formats keep distinct products and only plain registrations skip review',()=>{
  assert.deepEqual(websiteInquiryRegistration(topik()),{productId:'topik4',label:'TOPIK 4급 온라인 반',source:'univ-test',language:'mn',hasNote:false,resubmitted:false,waitlistOnly:true,manualReviewRequired:false});
  assert.equal(websiteInquiryRegistration(ub()).productId,'ub-academy');
  assert.equal(websiteInquiryRegistration(ub(true)).productId,'ub-consult');
  assert.equal(websiteInquiryRegistration(ub(true,{type:'SHIFT · 유학·취업 연계'})).waitlistOnly,true,'historical PATH label remains readable');
  for(const row of [topik({type:'PATH · 유학·취업 연계'}),topik({message:'일반 문의\n'+topik().message}),topik({message:'[TOPIK 4급 온라인 반 관심 등록 안내]\n이름: 시험'})])assert.equal(websiteInquiryRegistration(row),null);
});

test('free notes without question marks, resubmissions and unexpected content always need human review',()=>{
  for(const [label,addition]of[['concern','쓰기에서 어려운 점: 단어가 잘 떠오르지 않아요'],['question','쓰기에서 어려운 점: 언제 시작하나요?'],['resubmission','다시 등록: 앞서 보낸 등록의 이메일을 고쳐 다시 보냄(앞 등록은 버림)'],['unexpected','그 외: 연락해 주세요']]){
    const row=topik({message:topik().message+'\n'+addition}),parsed=websiteInquiryRegistration(row);
    assert.equal(parsed.waitlistOnly,false,label);assert.equal(parsed.manualReviewRequired,true,label);
  }
  const resubmitted=websiteInquiryRegistration(ub(true,{message:ub(true).message+'\n다시 등록: 앞서 old@example.test로 보낸 등록을 고쳐 다시 보냄(앞 등록은 버림)'}));
  assert.equal(resubmitted.resubmitted,true);assert.doesNotMatch(JSON.stringify(resubmitted),/old@example|시험/,'metadata contains no applicant identifiers');
  assert.equal(websiteInquiryRegistration(topik({message:topik().message.replace('토요일 시간: 오후\n','')})).manualReviewRequired,true);
  assert.equal(websiteInquiryRegistration(topik({message:topik().message.replace('univ-test','../../unsafe@example.test')})).source,'direct');
  assert.equal(websiteInquiryRegistration(ub(true,{message:ub(true).message+'\n궁금한 점: 한국 대학 입학 준비'})).hasNote,true);
});

test('an optional price-intent line stays a plain registration, but only on TOPIK and only once',()=>{
  const withLine=(line,row=topik())=>({...row,message:row.message.replace('\n들어온 곳',`\n${line}\n들어온 곳`)});
  for(const line of ['값 의향: 이 값이면 듣겠다','값 의향: 더 낮으면 듣겠다 · 얼마면 25만원','값 의향: 값보다 다른 게 고민']){
    const parsed=websiteInquiryRegistration(withLine(line));
    assert.equal(parsed.waitlistOnly,true,line);assert.equal(parsed.manualReviewRequired,false,line);assert.equal(parsed.hasNote,false,line);
  }
  assert.equal(websiteInquiryRegistration(topik()).waitlistOnly,true,'the line is optional, registrations without it stay plain');
  assert.equal(websiteInquiryRegistration(withLine('값 의향:')).manualReviewRequired,true,'an empty line is unexpected');
  assert.equal(websiteInquiryRegistration(withLine('값 의향: 이 값이면 듣겠다\n값 의향: 더 낮으면 듣겠다')).manualReviewRequired,true,'a repeated line is unexpected');
  assert.equal(websiteInquiryRegistration(withLine('값 의향: 이 값이면 듣겠다\n쓰기에서 어려운 점: 54번')).hasNote,true,'a note still needs review');
  assert.equal(websiteInquiryRegistration(withLine('값 의향: 이 값이면 듣겠다',ub())).manualReviewRequired,true,'other products do not accept the line');
});

test('test and privacy responses never enter registration summaries even with a valid product marker',()=>{
  for(const row of [topik({message:topik().message+'\n[SYNK 기능 점검 · 실제 문의 아님]'}),topik({message:topik().message+'\n개인정보 삭제 요청'}),topik({classification:{isTest:true}}),topik({classification:{category:'privacy'}})]){
    assert.equal(websiteInquiryRegistration(row),null);assert.equal(summarizeWebsiteRegistrations([row]).products[0].records,0);
  }
});

test('summaries deduplicate email within products, omit closed rows, retain source overlap and expose no addresses',()=>{
  const rows=[topik(),topik({email:' FIRST@EXAMPLE.TEST ',message:topik().message.replace('univ-test','friend')}),
    topik({email:'second@example.test',message:topik().message+'\n다시 등록: 이메일을 고쳐 보냄'}),
    topik({email:'third@example.test',message:topik().message+'\n쓰기에서 어려운 점: 쓰기가 어려워요'}),
    topik({email:'closed@example.test',status:'closed'}),topik({email:'first+extra@example.test'}),ub(),ub(true)];
  const result=summarizeWebsiteRegistrations(rows),a=result.products[0];
  assert.deepEqual({...a,sources:null},{id:'topik4',label:'TOPIK 4급 온라인 반',records:5,uniqueEmails:4,duplicateRecords:1,waitlistRecords:3,needsReviewRecords:2,resubmittedRecords:1,sources:null});
  assert.deepEqual(a.sources,[{source:'friend',records:1,uniqueEmails:1},{source:'univ-test',records:4,uniqueEmails:4}]);
  assert.equal(result.products[1].uniqueEmails,1);assert.equal(result.products[2].uniqueEmails,1);
  assert.doesNotMatch(JSON.stringify(result),/@|시험|쓰기에서 어려운/);
  assert.deepEqual(summarizeWebsiteRegistrations([]).products.map(p=>p.records),[0,0,0,0]);
});

const reserve=(patch={},lines=['관심: 한국어 · 취업','들어온 곳: fb-test · 화면 언어 몽골어'])=>({email:'reserve@example.com',type:'출시 소식 문의',status:'new',message:['[SYNK 사전예약]',...lines].join('\n'),...patch});

test('a plain app pre-reservation waits in the list without a reply review, in all three screen languages',()=>{
  assert.deepEqual(websiteInquiryRegistration(reserve()),{productId:'app-reserve',label:'SYNK 사전예약',source:'fb-test',language:'mn',hasNote:false,resubmitted:false,waitlistOnly:true,manualReviewRequired:false});
  for(const [screen,language]of[['한국어','ko'],['몽골어','mn'],['영어','en']]){
    const parsed=websiteInquiryRegistration(reserve({},['관심: 유학',`들어온 곳: direct · 화면 언어 ${screen}`]));
    assert.equal(parsed.language,language,screen);assert.equal(parsed.waitlistOnly,true,screen);assert.equal(parsed.source,'direct',screen);
  }
  for(const value of ['(안 고름)','한국어','한국어 · 유학 · 취업','취업 · 한국어','솔리오','한국어 · 유학 · 취업 · 솔리오']){
    const parsed=websiteInquiryRegistration(reserve({},['관심: '+value,'들어온 곳: direct · 화면 언어 영어']));
    assert.equal(parsed.waitlistOnly,true,value);assert.equal(parsed.manualReviewRequired,false,value);
  }
});

test('pre-reservations with a wrong type, a correction or text outside the form go to a person',()=>{
  for(const row of [reserve({type:'LAB · 한국어 교육'}),reserve({type:'PATH · 유학·취업 연계'}),reserve({message:'[SYNK 사전예약 안내]\n관심: 한국어\n들어온 곳: direct · 화면 언어 한국어'})])assert.equal(websiteInquiryRegistration(row),null);
  const resubmitted=websiteInquiryRegistration(reserve({},['관심: 한국어','들어온 곳: direct · 화면 언어 한국어','다시 등록: 앞서 old@example.com으로 보낸 등록을 고쳐 다시 보냄(앞 등록은 버림)']));
  assert.equal(resubmitted.resubmitted,true);assert.equal(resubmitted.manualReviewRequired,true);assert.doesNotMatch(JSON.stringify(resubmitted),/old@example/);
  for(const [label,lines]of[['missing interest',['들어온 곳: direct · 화면 언어 한국어']],['missing origin',['관심: 한국어']],['free interest',['관심: 언제 나오나요?','들어온 곳: direct · 화면 언어 한국어']],
    ['empty interest',['관심:','들어온 곳: direct · 화면 언어 한국어']],['note',['관심: 한국어','들어온 곳: direct · 화면 언어 한국어','궁금한 점: 값은 얼마인가요']],['extra line',['관심: 한국어','들어온 곳: direct · 화면 언어 한국어','함께 등록: 유학 상담']]]){
    const parsed=websiteInquiryRegistration(reserve({},lines));assert.equal(parsed.waitlistOnly,false,label);assert.equal(parsed.manualReviewRequired,true,label);
  }
  assert.equal(websiteInquiryRegistration(reserve({},['관심: 한국어','들어온 곳: ../unsafe · 화면 언어 한국어'])).source,'direct');
  assert.equal(websiteInquiryRegistration(topik({message:topik().message.replace('화면 언어 몽골어','화면 언어 영어')})).manualReviewRequired,true,'older pages never sent English, so it stays unexpected there');
  assert.equal(websiteInquiryRegistration(ub()).waitlistOnly,true,'the academy page still lists its companion registration');
});

test('the pre-reservation summary counts unique emails apart from the class products and exposes no addresses',()=>{
  const rows=[reserve(),reserve({email:' RESERVE@EXAMPLE.COM ',message:reserve().message.replace('fb-test','ig-test')}),reserve({email:'second@example.com',message:reserve().message.replace('관심: 한국어 · 취업','관심: (안 고름)')}),
    reserve({email:'third@example.com',status:'closed'}),reserve({email:'not-an-email'}),topik()];
  const result=summarizeWebsiteRegistrations(rows),app=result.products.find(p=>p.id==='app-reserve');
  assert.deepEqual({...app,sources:null},{id:'app-reserve',label:'SYNK 사전예약',records:3,uniqueEmails:2,duplicateRecords:1,waitlistRecords:3,needsReviewRecords:0,resubmittedRecords:0,sources:null});
  assert.deepEqual(app.sources,[{source:'fb-test',records:2,uniqueEmails:2},{source:'ig-test',records:1,uniqueEmails:1}]);
  assert.equal(result.products[0].records,1,'the TOPIK row stays in its own product');
  assert.doesNotMatch(JSON.stringify(result),/@|한국어 · 취업/);
});
