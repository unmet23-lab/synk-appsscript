import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteInquiryRegistration,summarizeWebsiteRegistrations,INTEREST_NAMES,interestName} from './website-inquiry-registration.mjs';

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
  assert.deepEqual(summarizeWebsiteRegistrations([]).products.map(p=>p.records),[0,0,0,0,0]);
});

const reserve=(patch={},lines=['관심: 한국어 · 취업','들어온 곳: fb-test · 화면 언어 몽골어'])=>({email:'reserve@example.com',type:'출시 소식 문의',status:'new',message:['[SYNK 사전예약]',...lines].join('\n'),...patch});

test('a plain app pre-reservation waits in the list without a reply review, in all three screen languages',()=>{
  assert.deepEqual(websiteInquiryRegistration(reserve()),{productId:'app-reserve',label:'SYNK 사전예약',source:'fb-test',language:'mn',hasNote:false,resubmitted:false,waitlistOnly:true,manualReviewRequired:false});
  for(const [screen,language]of[['한국어','ko'],['몽골어','mn'],['영어','en']]){
    const parsed=websiteInquiryRegistration(reserve({},['관심: 유학',`들어온 곳: direct · 화면 언어 ${screen}`]));
    assert.equal(parsed.language,language,screen);assert.equal(parsed.waitlistOnly,true,screen);assert.equal(parsed.source,'direct',screen);
  }
  for(const value of ['(안 고름)','한국어','한국어 · 유학 · 취업','취업 · 한국어','솔리오','한국어 · 유학 · 취업 · 솔리오','몽글 앱','SYNK WORLD','몽글 앱 · SYNK WORLD','몽글 앱 · SYNK WORLD · 솔리오']){
    const parsed=websiteInquiryRegistration(reserve({},['관심: '+value,'들어온 곳: direct · 화면 언어 영어']));
    assert.equal(parsed.waitlistOnly,true,value);assert.equal(parsed.manualReviewRequired,false,value);
  }
});

test('a pre-reservation corrected on the page itself still only waits in the list, because pre-reservations get no reply',()=>{
  const origin='들어온 곳: ig-synkmn · 화면 언어 몽골어';
  for(const line of ['다시 등록: 앞서 같은 이메일로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)','다시 등록: 앞서 old.name@example.com로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)']){
    for(const lines of [['관심: 한국어',origin,line],['관심: 몽글 앱',origin,line],[`관심: 몽글 앱 · SYNK WORLD`,origin,line]]){
      const parsed=websiteInquiryRegistration(reserve({},lines));
      assert.equal(parsed.resubmitted,true,line);assert.equal(parsed.waitlistOnly,true,line);assert.equal(parsed.manualReviewRequired,false,line);
      assert.doesNotMatch(JSON.stringify(parsed),/old\.name|example/,'metadata contains no applicant identifiers');
    }
  }
  const plain='다시 등록: 앞서 같은 이메일로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)';
  for(const [label,lines]of[['twice',['관심: 한국어',origin,plain,plain]],['off-format wording',['관심: 한국어',origin,'다시 등록: 앞서 old@example.com으로 보낸 등록을 고쳐 다시 보냄(앞 등록은 버림)']],
    ['trailing text',['관심: 한국어',origin,plain+' 빨리 알려 주세요']],
    ['text inside the email slot',['관심: 몽글 앱',origin,'다시 등록: 앞서 old@example.com(문의)로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)']],
    ['a sentence in the email slot',['관심: 몽글 앱',origin,'다시 등록: 앞서 언제 나오나요 old@example.com로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)']],
    ...['.old@example.com','old..name@example.com','old.@example.com','old@example','old@-example.com','old name@example.com'].map(address=>['an address the page would refuse: '+address,['관심: 몽글 앱',origin,`다시 등록: 앞서 ${address}로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)`]]),
    ['a line after the correction',['관심: 몽글 앱',origin,plain,'들어온 곳: direct · 화면 언어 한국어']],
    ['the correction placed first',[plain,'관심: 몽글 앱','들어온 곳: direct · 화면 언어 한국어']],
    ['the correction in the middle',['관심: 몽글 앱',plain,origin]],['with a note',['관심: 한국어',origin,plain,'궁금한 점: 값은 얼마인가요']],['missing origin',['관심: 한국어',plain]]]){
    const parsed=websiteInquiryRegistration(reserve({},lines));assert.equal(parsed.waitlistOnly,false,label);assert.equal(parsed.manualReviewRequired,true,label);
  }
  // 다른 관심 등록(울란바토르 학원 · 상담 · TOPIK 반)의 다시 등록은 사전예약 문구 그대로여도 여전히 사람이 읽는다.
  for(const correction of [plain,'다시 등록: 앞서 old.name@example.com로 보낸 사전예약을 고쳐 다시 보냄(앞 등록은 버림)','다시 등록: 앞서 같은 이메일로 보낸 등록을 고쳐 다시 보냄(앞 등록은 버림)']){
    for(const [label,row]of[['ub academy',ub()],['ub consult',ub(true)],['topik',topik()]]){
      const base=websiteInquiryRegistration(row);assert.equal(base.waitlistOnly,true,label+' is a plain registration before the correction');
      const parsed=websiteInquiryRegistration({...row,message:row.message+'\n'+correction});
      assert.equal(parsed.resubmitted,true,label);assert.equal(parsed.waitlistOnly,false,label);assert.equal(parsed.manualReviewRequired,true,label);
    }
  }
  const sum=summarizeWebsiteRegistrations([reserve({},['관심: 몽글 앱',origin]),reserve({},['관심: 몽글 앱',origin,plain])]).products.find(p=>p.id==='app-reserve');
  assert.equal(sum.waitlistRecords,2);assert.equal(sum.needsReviewRecords,0);assert.equal(sum.resubmittedRecords,1);assert.equal(sum.duplicateRecords,1);
});

test('pre-reservations with a wrong type, an off-format correction or text outside the form go to a person',()=>{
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
  assert.deepEqual({...app,sources:null,interests:null},{id:'app-reserve',label:'SYNK 사전예약',records:3,uniqueEmails:2,duplicateRecords:1,waitlistRecords:3,needsReviewRecords:0,resubmittedRecords:0,sources:null,interests:null});
  assert.deepEqual(app.sources,[{source:'fb-test',records:2,uniqueEmails:2},{source:'ig-test',records:1,uniqueEmails:1}]);
  assert.deepEqual(app.interests,[{label:'몽글 앱',name:'SYNK HANGUL 365',records:0,uniqueEmails:0},{label:'SYNK WORLD',name:'SYNK LEVEL',records:0,uniqueEmails:0},{label:'솔리오',name:'SYNK SOLIO',records:0,uniqueEmails:0},
    {label:'한국어',name:'한국어',records:2,uniqueEmails:1},{label:'취업',name:'취업',records:2,uniqueEmails:1},{label:'(안 고름)',name:'(안 고름)',records:1,uniqueEmails:1}],'older interest values stay readable');
  assert.equal('interests' in result.products[0],false,'class products have no interest tally');
  assert.equal(result.products[0].records,1,'the TOPIK row stays in its own product');
  assert.doesNotMatch(JSON.stringify(result),/@|한국어 · 취업/);
});

test('the two-app page (12-07) counts Mongle and SYNK WORLD apart, a both-apps registration in each, and unknown values only as review',()=>{
  const pick=(email,value,patch={})=>reserve({email,...patch},['관심: '+value,'들어온 곳: ig-synkmn · 화면 언어 몽골어']);
  const rows=[pick('a@example.com','몽글 앱'),pick('b@example.com','SYNK WORLD'),pick('c@example.com','몽글 앱 · SYNK WORLD'),pick('A@EXAMPLE.COM','몽글 앱'),
    pick('d@example.com','몽글 앱',{status:'closed'}),pick('e@example.com','몽글앱'),pick('f@example.com','SYNK WORLD · SYNK WORLD')];
  for(const row of rows.slice(0,4))assert.equal(websiteInquiryRegistration(row).waitlistOnly,true,row.message);
  assert.equal(websiteInquiryRegistration(rows[5]).manualReviewRequired,true,'a value the page never sends goes to a person');
  const app=summarizeWebsiteRegistrations(rows).products.find(p=>p.id==='app-reserve');
  assert.equal(app.records,6);
  assert.deepEqual(app.interests.map(({name,...row})=>row),[{label:'몽글 앱',records:3,uniqueEmails:2},{label:'SYNK WORLD',records:3,uniqueEmails:3},{label:'솔리오',records:0,uniqueEmails:0}],'a repeated value in one line counts once, an unreadable value not at all');
  assert.doesNotMatch(JSON.stringify(app),/@/);
  const noted=summarizeWebsiteRegistrations([reserve({email:'g@example.com'},['궁금한 점: 출시 시기가 궁금해요','관심: SYNK WORLD','들어온 곳: direct · 화면 언어 한국어'])]).products.find(p=>p.id==='app-reserve');
  assert.equal(noted.records,1);assert.equal(noted.needsReviewRecords,1);
  assert.deepEqual(noted.interests.map(row=>row.records),[0,0,0],'a 관심 line written under the question is the writer’s own text, not a pick');
});

// synk.im/ai/manual/ 사전예약 판(12-07): experiences/synk-ai-manual/src/preorder.js buildBody가 보내는 세 줄.
const manualConsent='동의: 출시와 시즌 1 시작 안내 회신(사전예약 안내 v1)',manualOrigin='들어온 곳: ai-manual · 화면 언어 한국어';
const manual=(patch={},lines=[manualConsent,manualOrigin])=>({email:'reader@example.com',type:'출시 소식 문의',status:'new',message:['[AI 매뉴얼 시즌 1 사전예약]',...lines].join('\n'),...patch});

test('a plain AI manual season 1 pre-order waits in the list as its own product',()=>{
  assert.deepEqual(websiteInquiryRegistration(manual()),{productId:'ai-manual-season1',label:'AI 매뉴얼 시즌 1 사전예약',source:'ai-manual',language:'ko',hasNote:false,resubmitted:false,waitlistOnly:true,manualReviewRequired:false});
  assert.equal(websiteInquiryRegistration(manual({},[manualConsent,'들어온 곳: direct · 화면 언어 한국어'])).source,'direct');
  assert.equal(websiteInquiryRegistration(manual({message:manual().message.replaceAll('\n','\r\n')})).waitlistOnly,true,'CRLF bodies read the same');
});

test('an AI manual pre-order with the wrong type or marker is not a registration',()=>{
  for(const row of [manual({type:'LAB · 한국어 교육'}),manual({type:'PATH · 유학·취업 연계'}),
    manual({message:manual().message.replace('[AI 매뉴얼 시즌 1 사전예약]','[AI 매뉴얼 시즌 1 사전예약 안내]')}),
    manual({message:manual().message.replace('[AI 매뉴얼 시즌 1 사전예약]','AI 매뉴얼 시즌 1 사전예약')}),
    manual({message:'일반 문의\n'+manual().message})])assert.equal(websiteInquiryRegistration(row),null);
  assert.equal(websiteInquiryRegistration(manual({message:manual().message.replace('[AI 매뉴얼 시즌 1 사전예약]','[SYNK 사전예약]')})).productId,'app-reserve','the app marker stays with the app product, never the book');
});

test('AI manual pre-orders outside the exact three lines go to a person',()=>{
  for(const [label,lines]of[
    ['changed consent',['동의: 출시와 시즌 1 시작 안내 회신(사전예약 안내 v2)',manualOrigin]],
    ['weekly-mail consent from the webbook form',['동의: 주간 요약 메일 수신(웹북 안내 v1)',manualOrigin]],
    ['empty consent',['동의:',manualOrigin]],['missing consent',[manualOrigin]],['repeated consent',[manualConsent,manualConsent,manualOrigin]],
    ['missing origin',[manualConsent]],['English screen',[manualConsent,'들어온 곳: ai-manual · 화면 언어 영어']],['Mongolian screen',[manualConsent,'들어온 곳: ai-manual · 화면 언어 몽골어']],
    ['repeated origin',[manualConsent,manualOrigin,manualOrigin]],['literal undefined line',[manualConsent,manualOrigin,'undefined: test']],
    ['question line',[manualConsent,manualOrigin,'궁금한 점: 언제 나오나요?']],['free text',[manualConsent,manualOrigin,'잘 부탁드립니다']],['interest line',[manualConsent,manualOrigin,'관심: 한국어']],
    ['resubmission',[manualConsent,manualOrigin,'다시 등록: 앞서 old@example.com으로 보낸 등록을 고쳐 다시 보냄(앞 등록은 버림)']]]){
    const parsed=websiteInquiryRegistration(manual({},lines));
    assert.equal(parsed.productId,'ai-manual-season1',label);assert.equal(parsed.waitlistOnly,false,label);assert.equal(parsed.manualReviewRequired,true,label);
  }
  assert.equal(websiteInquiryRegistration(manual({},[manualConsent,manualOrigin,'undefined: test'])).hasNote,false,'a product without a note never reads “undefined:” as a note');
  assert.equal(websiteInquiryRegistration(manual({},[manualConsent,'들어온 곳: ../unsafe · 화면 언어 한국어'])).source,'direct');
  assert.doesNotMatch(JSON.stringify(websiteInquiryRegistration(manual({},[manualConsent,manualOrigin,'다시 등록: old@example.com']))),/old@example/);
});

test('GA2: only the exact three-line AI manual body waits; a missing space, swapped lines or a blank line between go to a person',()=>{
  for(const [label,lines]of[
    ['no space after 동의:',['동의:출시와 시즌 1 시작 안내 회신(사전예약 안내 v1)',manualOrigin]],
    ['origin before consent',[manualOrigin,manualConsent]],
    ['blank line between consent and origin',[manualConsent,'',manualOrigin]]]){
    const parsed=websiteInquiryRegistration(manual({},lines));
    assert.equal(parsed.productId,'ai-manual-season1',label);assert.equal(parsed.manualReviewRequired,true,label);assert.equal(parsed.waitlistOnly,false,label);
  }
  assert.equal(websiteInquiryRegistration(manual({},[manualConsent,manualOrigin,''])).waitlistOnly,true,'a single trailing newline from the form still waits');
  assert.equal(websiteInquiryRegistration(manual({message:manual().message+'\r\n'})).waitlistOnly,true,'a CRLF trailing newline still waits');
});

test('test and privacy AI manual responses never enter the summary',()=>{
  for(const row of [manual({message:manual().message+'\n[SYNK 기능 점검 · 실제 문의 아님]'}),manual({message:manual().message+'\n개인정보 삭제 요청'}),
    manual({message:manual().message+'\n동의 철회합니다'}),manual({classification:{isTest:true}}),manual({classification:{category:'test'}}),manual({classification:{category:'privacy'}})]){
    assert.equal(websiteInquiryRegistration(row),null);
    assert.deepEqual(summarizeWebsiteRegistrations([row]).products.map(p=>p.records),[0,0,0,0,0]);
  }
});

test('the AI manual summary stays apart from the app pre-reservation and exposes no addresses or consent text',()=>{
  const at=(email,from,patch={})=>manual({email,...patch},[manualConsent,'들어온 곳: '+from+' · 화면 언어 한국어']);
  const rows=[at('reader@example.com','ai-manual'),at(' READER@EXAMPLE.COM ','ig-test'),at('second@example.com','ai-manual'),
    at('third@example.com','direct',{status:'closed'}),at('not-an-email','ai-manual'),
    manual({email:'fourth@example.com'},['동의: 다른 동의',manualOrigin]),
    reserve(),reserve({email:'reader@example.com'})];
  const result=summarizeWebsiteRegistrations(rows);
  assert.deepEqual(result.products.map(p=>p.id),['topik4','ub-academy','ub-consult','app-reserve','ai-manual-season1'],'existing order kept, new product last');
  const book=result.products.find(p=>p.id==='ai-manual-season1'),app=result.products.find(p=>p.id==='app-reserve');
  assert.deepEqual({...book,sources:null},{id:'ai-manual-season1',label:'AI 매뉴얼 시즌 1 사전예약',records:4,uniqueEmails:3,duplicateRecords:1,waitlistRecords:3,needsReviewRecords:1,resubmittedRecords:0,sources:null});
  assert.equal('interests' in book,false,'the pre-order has no interest tally');
  assert.deepEqual(book.sources,[{source:'ai-manual',records:3,uniqueEmails:3},{source:'ig-test',records:1,uniqueEmails:1}]);
  assert.equal(app.records,2);assert.equal(app.uniqueEmails,2,'the same email in another product is counted there on its own');
  assert.doesNotMatch(JSON.stringify(result),/@|동의|사전예약 안내 v1/);
});

test('12-19 관심 값은 열쇠로 두고 사람이 보는 이름만 지금 앱 이름으로 바꾼다',()=>{
  // 사전예약 화면이 보내는 앱 값(tally.always)은 모두 이름표에 있어야 한다. 빠지면 그 앱만 옛 이름으로 보인다.
  const app=summarizeWebsiteRegistrations([]).products.find(p=>p.id==='app-reserve');
  for(const row of app.interests)assert.ok(Object.hasOwn(INTEREST_NAMES,row.label),row.label);
  assert.deepEqual(Object.fromEntries(Object.entries(INTEREST_NAMES).map(([k,v])=>[k,v.key])),{'몽글 앱':'mongle','SYNK WORLD':'world','솔리오':'solio'});
  assert.deepEqual(app.interests.map(row=>row.name),['SYNK HANGUL 365','SYNK LEVEL','SYNK SOLIO']);
  for(const old of ['몽글 앱','SYNK WORLD'])assert.ok(!app.interests.some(row=>row.name===old),old);
  assert.equal(interestName('한국어'),'한국어');assert.equal(interestName('toString'),'toString');assert.equal(interestName('__proto__'),'__proto__');
  assert.ok(Object.isFrozen(INTEREST_NAMES)&&Object.isFrozen(INTEREST_NAMES['몽글 앱']));
});
