'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {briefPlan,buildReport}=require('../src/office-mail-brief.cjs');
const {originals}=require('../src/office-mail-original.cjs');
const at=+new Date(2026,11,15,10),plan=briefPlan('',at);
const time=n=>new Date(at+n*60000).toISOString();
const msg=(original,i=-3,folder='inbox')=>({original,folder,subject:'Review',date:time(i),thread:'123',provider:'gmail',
  id:'row'+i,sourceId:String(1000+i),from:folder==='sent'?'Kim <office@example.test>':'Park <shop@example.test>',
  to:'Park <shop@example.test>',snippet:'미리보기에는 요청이 없습니다.',canOpen:true});
const build=(rows,p=plan)=>buildReport(p,[{items:rows,originals:true}],at);
const one=(...rows)=>build(rows).items[0];
const labels=r=>[r.status,...r.tags];
const sig='Kim\nFounder & CEO | Studio\nteam@example.test\n--\nKim\nFounder & CEO | Studio';
for(const [name,body,expected] of [
  ['미리보기 뒤 질문','안내입니다. '.repeat(300)+'시제품 100개 월요일까지 제작 가능할까요?','답장 필요'],
  ['영문 견적','Thanks for your help. Could you send a quote for 50 pieces?','답장 필요'],
  ['기사 제안','I would like to cover your product in an article. Interested?','회신 선택'],
  ['언론사','If you would like me to put something together on this, just let me know.','회신 선택'],
  ['담당자 질문','Are you the right person to talk to about the app?','회신 선택'],
  ['무료 등재','An invitation to list your product for free. Would you be interested in joining?','회신 선택'],
  ['홍보','Launch day upvotes. Just reply if you prefer to opt out.','참고'],
  ['심사 대기','In the standard editorial queue. Paid review with founder interview optional. Nothing else you need to send.','참고'],
  ['보안','New sign-in on Windows.','직접 처리'],
  ['콘솔','Action advised before January 12, 2027. Please review and configure controls in your Admin console.','직접 처리'],
  ['약관 안내','Usage Policy update. No action is required.','참고'],
  ['메일 제출 불가','Do not send product updates over email. Please use the management page to add missing details before approving.','직접 처리'],
  ['직접 제출','이메일로 보내지 마시고 홈페이지에서 자료를 제출해 주세요.','직접 처리'],
  ['실행과 회신','포털에 서류를 업로드하고 회신해 주세요.','직접 처리,답장 필요'],
  ['영문 복합','Please upload the form in the portal and reply to confirm.','직접 처리,답장 필요'],
  ['제출 후 회신','신청서 제출 후 이메일로 회신 부탁드립니다.','직접 처리,답장 필요'],
  ['서명과 회신','최종 계약서에 서명 후 이메일로 회신 부탁드립니다.','직접 처리,답장 필요'],
  ['영문 처리 완료 통지','Please log in to the dashboard to confirm the details and let us know once done.','직접 처리,답장 필요'],
  ['양식과 회신','Please fill out the form. Reply by email once done.','직접 처리,답장 필요'],
  ['참고 주소','상세 내용은 홈페이지에서 확인할 수 있습니다. 가격표를 보내주세요.','답장 필요'],
  ['계정 활성화','아래 링크를 눌러 계정을 활성화해 주세요.','직접 처리'],
  ['긴급 회신','오늘 오후 2시까지 결과를 회신해 주세요.','긴급,답장 필요'],
  ['구독 안내','구독이 내일 종료됩니다. 유지하시겠어요?','참고'],
  ['영수증 인용','감사합니다.\nOn Friday, Kim wrote:\n> Could you send a quote?','확인']
])test('원문 분류 '+name,()=>{
  const item=one(msg(body),{...msg(sig,-1,'sent'),autoReply:true});
  assert.equal(labels(item).join(','),expected);
  assert.equal(item.id,'row-3');
  assert.ok(!JSON.stringify(item).includes(body));
});
test('실제 답변, 서명, 자동 회신, 재문의와 직접 할 일은 구별한다',()=>{
  const request=msg('Please reply to confirm.'),answer=msg('I sent the requested documents.',-2,'sent');
  for(const body of [sig,'Bill Smith.','김하은 과장','영업팀 김하음.','--\nKim','Kim\nOn Friday, Lee wrote:\n> Please reply.'])
    assert.equal(one(request,msg(body,-1,'sent')).status,'답장 필요',body);
  assert.equal(one(request,answer).status,'확인');
  assert.equal(one(request,answer,msg('추가 문의입니다. 가능할까요?',-1)).status,'답장 필요');
  assert.equal(one(request,{...answer,autoReply:true}).status,'답장 필요');
  assert.deepEqual(labels(one(msg('Please upload the files and reply to confirm.'),answer)),['직접 처리']);
  assert.equal(one(request,{...answer,date:request.date}).status,'판단 보류');
  assert.equal(one(request,{...answer,original:null}).status,'판단 보류');
  assert.equal(build([request,{...answer,original:null}]).partial,true);
  assert.equal(build([msg('Please upload the form and reply to confirm.')],briefPlan('답장 필요한 메일',at)).items.length,1);
});
const response=data=>new Response(JSON.stringify(data),{status:200});
const part=(s,type='text/plain')=>({mimeType:type,body:{size:Buffer.byteLength(s),data:Buffer.from(s).toString('base64url')}});
const stamp=(n,labels=[])=>({id:String(1000+n),threadId:'123',internalDate:String(+new Date(time(n))),labelIds:labels});
async function load(fetch,items=[msg(undefined,-1,'sent')],provider='gmail',signal,check=()=>{}){
  const groups=['inbox','sent'].map(folder=>({folder,provider,items:items.filter(m=>m.folder===folder)}));
  await originals({groups,provider,plan,access:'fixture',signal,check,fetch});
  return buildReport(plan,groups,at);
}
test('Gmail에서 보관된 원문을 찾아 최신 발신과 대조하고 기간 밖, 휴지통, 초안, 스팸, 첨부 파일 제외',async()=>{
  const calls=[];
  const received=stamp(-3),sent=stamp(-1,['SENT']);
  const data='기밀숫자000111222\n'+'안내문입니다. '.repeat(145)+'홈페이지에서 신청서를 제출해 주세요.';
  const result=await load(async(url,options)=>{
    assert.equal(options.method,'GET');assert.equal(url.hostname,'gmail.googleapis.com');
    calls.push(url.pathname);
    if(url.pathname.endsWith('/threads/123'))return response({id:'123',messages:[sent,received,
      stamp(-5,['DRAFT']),stamp(-7,['TRASH']),stamp(-8,['SPAM']),{...stamp(-20000),id:'aabbcc'},stamp(1)]});
    if(url.pathname.endsWith('/messages/999'))return response({...sent,payload:part(sig)});
    if(url.pathname.endsWith('/messages/997'))return response({...received,payload:{mimeType:'multipart/mixed',
      headers:[{name:'From',value:'Lee <shop@example.test>'},{name:'Subject',value:'신청서 제출'}],
      parts:[{mimeType:'multipart/alternative',parts:[part(data),part('<div>대체</div>','text/html')]},
      {...part('Please reply now'),filename:'evidence.txt'},{filename:'doc.pdf',body:{attachmentId:'no'}}]}});
    throw Error('not allowed');
  });
  assert.equal(calls.length,3);assert.deepEqual(labels(result.items[0]),['직접 처리']);assert.equal(result.items[0].source.sourceId,'997');
  assert.equal(result.received,1);assert.equal(result.sent,1);assert.deepEqual(result.originals,{read:2,total:2});
  assert.doesNotMatch(JSON.stringify(result),/기밀숫자|000111222|안내문입니다|대체|Founder/);
});
test('Gmail HTML 전용 메일은 텍스트로만, 중복 없는 원문 수',async()=>{
  const received=stamp(-3,['INBOX']);
  const html='<html><body><script>please reply</script><p>Please submit the file in our portal.</p></body></html>';
  const result=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload:part(html,'text/html')}),[msg(undefined)]);
  assert.deepEqual(labels(result.items[0]),['직접 처리']);assert.deepEqual(result.originals,{read:1,total:1});
});
test('Gmail 일부 누락, 원문 잘림, 조회 실패, 연결 변경 시 완료 유추 금지',async()=>{
  const sent=stamp(-1,['SENT']);
  for(const bad of [{...sent,payload:{mimeType:'text/plain',body:{attachmentId:'no'}}},
    {...sent,payload:part('x'.repeat(98000))},{...sent,payload:part('sent'),id:'a'},{...sent,payload:{mimeType:'text/plain',body:{size:999,data:'YQ'}}},null]){
    const report=await load(async url=>{
      if(url.pathname.includes('threads/'))return response({id:'123',messages:[sent]});
      if(!bad)throw Error('failure');
      return response(bad);
    });
    assert.equal(report.partial,true);assert.equal(report.items[0].status,'판단 보류');assert.equal(report.originals.read,0);
  }
  let changed=false;
  await assert.rejects(load(async()=>{changed=true;return response({id:'123',messages:[sent]});},undefined,'gmail',undefined,()=>{if(changed)throw Error('changed');}),/changed/);
});
test('Outlook 원문은 본문 텍스트 요청과 동일 메일 확인을 거치며 값은 저장하지 않는다',async()=>{
  const row={...msg(undefined),graphId:'id+/=',provider:'outlook'};
  const body={id:'id+/=',isDraft:false,conversationId:'123',receivedDateTime:row.date,body:{contentType:'text',content:'비공개토큰\nPlease reply to us.'}};
  const report=await load(async(url,{headers})=>{
    assert.equal(url.hostname,'graph.microsoft.com');assert.match(headers.Prefer,/body-content-type="text"/);
    return response(body);
  },[row],'outlook');
  assert.equal(report.items[0].status,'답장 필요');assert.doesNotMatch(JSON.stringify(report),/비공개토큰/);
  assert.equal((await load(async()=>response({...body,id:'different'}),[row],'outlook')).partial,true);
});

test('홍보, 로그인, 수신거부와 서명의 사이트 문구보다 실제 문의를 먼저 찾는다',()=>{
  for(const [subject,text] of [
    ['광고 시안 수정 요청','시안 수정본을 내일까지 보내 주세요.'],
    ['SEO Newsletter','Could you send the new file? Unsubscribe here.'],
    ['인증 코드','인증 코드가 오지 않는데 확인 부탁드립니다.'],
    ['회신 누락','지난번 메일에 회신하지 않으셔서 다시 연락드립니다. 견적 가능할까요?'],
    ['문의','답장하지 못해 죄송합니다. 견적서 다시 보내주실 수 있을까요?'],
    ['문의','메일을 아직 보내지 않으셨는데 언제 보내주실 수 있을까요?'],
    ['재고','A4 전단 1000부 재고 확인 부탁드립니다.\n\n테스트 드림\n홈페이지: www.example.test'],
    ['Estimate','Please review the new schedule. Could you confirm?\nWebsite: www.example.test']
  ])assert.deepEqual(labels(one({...msg(text),subject})),['답장 필요'],subject);
});
test('긴 답변과 전날 긴급 요청을 반영한다',()=>{
  const req=msg('Urgent. Please reply.',-950);
  assert.deepEqual(labels(one(req)),['긴급','답장 필요']);
  assert.equal(one(req,msg('항목별 작업 자료입니다. '.repeat(500)+'요청하신 자료를 보냈습니다.',-1,'sent')).status,'확인');
});
test('같은 메일 양쪽 노출과 빈 본문은 조회 실패가 아니다',async()=>{
  const self=stamp(-1,['INBOX','SENT']);
  const report=await load(async url=>response(url.pathname.includes('threads/')?
    {id:'123',messages:[self]}:{...self,payload:part('')}),[msg(undefined,-1),msg(undefined,-1,'sent')]);
  assert.deepEqual(report.originals,{read:1,total:1});assert.equal(report.sent,1);assert.equal(report.received,0);
  assert.equal(report.partial,false);
});

test('긴급한 직접 처리와 회신이 겹치면 발신 뒤에도 직접 처리와 긴급은 남는다',()=>{
  const before=msg('긴급: 오늘 오후 2시까지 포털에 서류를 업로드하고 회신해 주세요.');
  assert.match(one(before).deadline,/오늘 오후 2시/);
  assert.match(one(msg('내일 오전 9시 30분까지 회신 바랍니다.')).deadline,/내일 오전 9시 30분/);
  const answer=msg('확인했습니다.',-1,'sent');
  assert.deepEqual(labels(one(before,answer)),['긴급','직접 처리']);
  assert.equal(build([before,answer],briefPlan('긴급 메일',at)).items.length,1);
  assert.deepEqual(labels(one(msg('시안 확인 후 의견 답장 주세요.\n---\n수신거부'))),['답장 필요']);
  assert.deepEqual(labels(one(msg('전자계약 사이트에서 계약서에 서명해 주세요.\n---\n수신거부'))),['직접 처리']);
});
test('제목만 있는 요청과 첨부만 있는 메일, HTML 뒤 일정 초대',async()=>{
  const received=stamp(-3,['INBOX']);
  for(const payload of [part(''),part('<br>','text/html'),{mimeType:'multipart/mixed',parts:[{mimeType:'application/pdf',filename:'a.pdf'}]}]){
    const row={...msg(undefined),subject:'긴급: 오늘 오후까지 견적 회신 부탁드립니다'};
    const report=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload}),[row]);
    assert.equal(report.partial,false);
    assert.deepEqual(labels(report.items[0]),['긴급','답장 필요']);
  }
  const payload={mimeType:'multipart/alternative',parts:[part(''),part('<p>Please reply.</p>','text/html'),part('text','text/calendar')]};
  const result=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload}),[msg(undefined)]);
  assert.equal(result.partial,false);assert.deepEqual(labels(result.items[0]),['답장 필요']);
});

test('감사, 약속, 요청을 구분하며 뒤에 남은 요청은 숨기지 않는다',()=>{
  for(const body of ['확인해 주셔서 감사합니다.','빠른 회신 주셔서 감사합니다.','답변 주셔서 감사합니다.',
    '서류를 제출해 주셔서 감사합니다.','시안 수정 후 다시 보내드리겠습니다.','입금 후 연락드릴게요.',
    '처리 완료 후 알려드리겠습니다.','서류 제출 후 회신드리겠습니다.','요청하신 견적은 이메일로 보내드리겠습니다.']){
    assert.deepEqual(labels(one(msg(body))),['확인'],body);
  }
  for(const body of ['확인해 주셔서 감사합니다. 가격을 알려주세요.','수정 후 다시 보내드리겠습니다. 견적을 부탁드려도 될까요?',
    "If you don't respond by Friday, we will cancel the order. Can you confirm the delivery date?",
    'Please reply no later than Friday.', 'If you do not reply in time, we lose the spot. Please respond.']){
    assert.deepEqual(labels(one(msg(body))),['답장 필요'],body);
  }
  assert.deepEqual(labels(one(msg('시안 수정 후 다시 보내주세요.'))),['직접 처리','답장 필요']);
  assert.deepEqual(labels(one(msg('Please do not reply to this email.'))),['참고']);
  assert.equal(one(msg('URGENT: 금요일까지 서류 제출 바랍니다.')).deadline,'');
});
test('이전 직접 작업과 최근 선택 회신, 확인 대상을 한 대화에 함께 남긴다',()=>{
  const action=msg('오늘까지 포털에 서명하고 회신해 주세요.');
  const answer=msg('확인했습니다.',-2,'sent');
  for(const [body,status] of [['Are you the right person to speak to?','회신 선택'],['전달하신 파일을 확인했습니다.','확인']]){
    const item=one(action,answer,msg(body,-1));
    assert.equal(item.id,'row-1');assert.equal(item.status,status);
    assert.deepEqual(item.tags,['직접 처리','긴급']);
  }
});
test('긴 서명 및 기밀 고지는 실질 발신으로 보지 않는다',()=>{
  for(const sign of ['Kind regards,\nKim\n','Kim 드림\n','Kim\nConfidentiality Notice\n','Kim\n본 메일은 지정된 수신자만을 위한 것입니다.\n']){
    const answer=msg(sign+'This message is intended only for the named recipient. '.repeat(100),-1,'sent');
    assert.deepEqual(labels(one(msg('자료를 보내주세요.'),answer)),['답장 필요']);
  }
});
test('반송 고지는 설명만 읽고 원본 요청과 전송 상태는 읽지 않는다',async()=>{
  const received=stamp(-3,['INBOX']);
  const payload={mimeType:'multipart/report',parts:[part('Delivery failed.'),part('status','message/delivery-status'),
    part('Please reply now','message/rfc822')]};
  const report=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload}),[msg(undefined)]);
  assert.equal(report.partial,false);assert.equal(report.items[0].status,'확인');
});

test('문의 안내와 같은 줄의 실제 업무, 수신 거부에 대한 문의와 광고 구별',()=>{
  const cases=[
    ['Urgent: please upload the signed contract in the portal today and let me know if you have any questions.','긴급,직접 처리'],
    ['Could you send the updated quote today, and let me know if you have any questions?','답장 필요'],
    ['Could you confirm the 10% discount, and let me know if you have any questions?','답장 필요'],
    ['광고 메일 수신거부가 되지 않아 확인 부탁드립니다.','답장 필요'],
    ['[광고] 홈페이지에서 신규 상품 소개를 확인하세요.\n---\n수신거부','참고'],
    ['Urgent sale! Newsletter: Please visit our website to save $50 on SEO tools.\nUnsubscribe','참고'],
    ['신규 발주 관련 담당자 연결 부탁드립니다. 견적서 보내주실 수 있을까요?','답장 필요'],
    ['취재용 장비 예약 및 견적 문의드립니다.','답장 필요']
  ];
  for(const [body,want] of cases)assert.equal(labels(one(msg(body))).join(','),want,body);
});
test('이전 요청에 답변을 보낸 뒤의 별도 작업 기한은 새 요청을 따른다',()=>{
  const item=one(msg('긴급: 포털에서 1차 정보를 입력해 주세요.'),msg('1차 정보 입력 완료했습니다.',-2,'sent'),
    msg('2026-12-20까지 전자계약 사이트에서 최종 계약서에 서명해 주세요.',-1));
  assert.equal(item.id,'row-1');assert.equal(item.deadline,'메일에 적힌 날짜 2026-12-20');
  assert.doesNotMatch(item.reason,/이후 발신/);assert.ok(labels(item).includes('직접 처리'));
});
test('일정 초대, 배달 및 확인 상태는 안내 본문을 가리지 않는다',async()=>{
  const received=stamp(-3,['INBOX']);
  for(const type of ['text/calendar','message/disposition-notification','message/delivery-status','text/rfc822-headers']){
    const payload={mimeType:'multipart/mixed',parts:[part('Please reply.'),part('Please upload this in the dashboard.',type)]};
    const report=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload}),[msg(undefined)]);
    assert.equal(report.partial,false,type);assert.deepEqual(labels(report.items[0]),['답장 필요'],type);
  }
});

test('요청에 조건이나 보낸 사람의 다른 약속이 붙더라도 두 일을 나눈다',()=>{
  const cases=[
    ['긴급: 오늘 오후 2시까지 포털에 서류를 업로드해 주시면 확인 후 승인하겠습니다.','긴급,직접 처리'],
    ['오늘까지 회신 부탁드리며 확인 즉시 처리하겠습니다.','긴급,답장 필요'],
    ['견적서를 보내주시면 검토 후 연락드리겠습니다.','답장 필요'],
    ['빠른 회신 주시면 감사하겠습니다.','답장 필요'],
    ['견적서 보내주시면 검토 후 회신드리겠습니다.','답장 필요'],
    ['계좌번호를 알려주시면 바로 입금하겠습니다.','답장 필요'],
    ['아래 링크에서 서류를 제출해 주시면 확인 후 연락드리겠습니다.','직접 처리'],
    ['금일 내 회신해 주시면 제가 발주하겠습니다.','답장 필요'],
    ['제출해 주시면 감사하겠습니다.','직접 처리'],
    ['업로드 후 회신해 주시면 감사하겠습니다.','직접 처리,답장 필요'],
    ['처리해 주셔서 감사합니다. 다음 도면도 보내주시겠어요?','답장 필요'],
    ['알려 주셔서 감사합니다. 제가 수정 후 다시 연락드릴게요.','확인'],
    ['요청하신 자료를 업로드하고 회신드리겠습니다.','확인'],
    ['입금 후 연락드리겠습니다.','확인'],
    ['서류는 제 쪽에서 제출하겠습니다.','확인']
  ];
  for(const [body,want] of cases)assert.equal(labels(one(msg(body))).join(','),want,body);
});
test('날짜와 시각 사이의 요일을 허용하고 다른 기한을 하나로 붙이지 않는다',()=>{
  for(const [when,want] of [
    ['12월 20일(금) 오후 6시까지 서류 제출 바랍니다.','12월 20일 오후 6시'],
    ['12월 20일 금요일 18:00까지 제출해 주세요.','12월 20일 18:00'],
    ['2026-12-20 (일요일) 17시까지 제출하세요.','2026-12-20 17시'],
    ['12월 20일까지 제출, 문의는 오후 6시까지','메일에 적힌 날짜 12월 20일'],
    ['12월 20일까지 제출 바랍니다. 상담은 오늘 오후 6시까지입니다.','메일에 적힌 날짜 12월 20일']
  ])assert.equal(one(msg(when)).deadline,want,when);
});
test('거부를 위한 회신만 제외하고 같은 광고에 있는 실제 요청은 보존한다',()=>{
  for(const clause of [
    'If you would prefer not to receive these emails, please reply with "unsubscribe".',
    'To opt out, please reply to this email.',
    'If you would like to unsubscribe, please let me know.',
    'Please reply with STOP to opt out.',
    'If you are not interested, please reply no.',
    'Please let me know if you want to unsubscribe.',
    'Reply to this email to unsubscribe.',
    'Reply STOP if you do not want to receive future emails.'
  ]){
    const body='Grow your traffic with our SEO package.\n'+clause;
    assert.equal(one(msg(body)).status,'참고',clause);
    assert.equal(one(msg('Could you send the revised quote? '+body)).status,'답장 필요',clause);
  }
  assert.equal(one(msg('Please confirm the invoice and reply with STOP to unsubscribe.')).status,'답장 필요');
  assert.equal(one(msg('Could you help me unsubscribe?')).status,'답장 필요');
});

test('제목과 이전 회의의 날짜가 실제 기한보다 앞서도 명시된 기한을 쓴다',()=>{
  const row=original=>one({...msg(original),subject:'12월 9일 회의'});
  assert.equal(row('12월 10일 회의 자료를 12월 18일 오후 6시까지 보내 주세요.').deadline,'12월 18일 오후 6시');
  assert.equal(row('12월 10일 미팅 감사했습니다. 내일 오전 10시까지 견적서 보내주세요.').deadline,'12월 15일 수신 기준 내일 오전 10시');
  assert.equal(row('12월 10일 자료를 12월 20일(일)까지 제출 바랍니다. 문의는 오후 6시까지.').deadline,'메일에 적힌 날짜 12월 20일');
  assert.equal(row('New policy. Please review in your admin console before January 12, 2027.').deadline,'메일에 적힌 날짜 January 12, 2027');
  assert.equal(row('계약서는 오늘 오후 2시까지 서명하고 12월 22일까지 회신해 주세요.').deadline,'12월 15일 수신 기준 오늘 오후 2시');
  assert.equal(row('회의 자료를 오후 5시까지 보내 주세요.').deadline,'오후 5시');
  assert.equal(row('기한: 12월 15일부터 12월 20일(금) 오후 6시까지 서류 제출 바랍니다.').deadline,'12월 20일 오후 6시');
  assert.equal(row('12월 10일 요청드린 자료를 오늘 오후 2시까지 회신해 주세요.').deadline,'12월 15일 수신 기준 오늘 오후 2시');
  assert.equal(row('12월 10일 발송드린 견적서 관련하여 오후 4시까지 회신 바랍니다.').deadline,'오후 4시');
});

test('Gmail 보고 목록에서 허용한 메타데이터로 충분하면 요약을 다시 요청하지 않는다',async()=>{
  const {searchMailbox}=require('../src/office-mail-api.cjs');
  for(const enough of [true,false]){
    let count=0;
    const fetch=async url=>{
      count++;
      if(url.pathname.endsWith('/messages'))return response({messages:[{id:'abc'}]});
      const detail={id:'abc',threadId:'123',internalDate:String(at-1000),snippet:'요약'};
      if(url.searchParams.get('format')==='metadata'){
        assert.deepEqual(url.searchParams.getAll('metadataHeaders'),['Subject','From']);
        assert.doesNotMatch(url.searchParams.get('fields'),/body|parts/);
        return response({id:'abc',...enough?detail:{},payload:{headers:[{name:'From',value:'a@example.test'}]}});
      }
      return response(detail);
    };
    const data=await searchMailbox({provider:'gmail',fetch,brief:true,access:'fixture',address:'f@example.test',
      plan:{terms:[],from:'',folder:'inbox',attachment:'',after:plan.after,before:''},asOf:plan.asOf});
    assert.equal(data.items[0].thread,'123');assert.equal(data.items[0].snippet,'요약');
    assert.equal(count,enough?2:3);
  }
});
test('기한과 라벨만 필요한 대화는 메타데이터로 먼저 보고 시각이 없을 때만 같은 필드를 재확인한다',async()=>{
  const sent=stamp(-1,['SENT']);
  for(const enough of [true,false]){
    const formats=[];
    const report=await load(async url=>{
      if(url.pathname.includes('threads/')){
        const format=url.searchParams.get('format');formats.push(format);
        assert.equal(url.searchParams.get('fields'),'id,messages(id,threadId,labelIds,internalDate)');
        return response({id:'123',messages:[!enough&&format==='metadata'?{...sent,internalDate:undefined}:sent]});
      }
      return response({...sent,payload:part('Confirmed.')});
    });
    assert.deepEqual(formats,enough?['metadata']:['metadata','full']);
    assert.deepEqual(report.originals,{read:1,total:1});assert.equal(report.partial,false);
  }
});
test('Gmail 원문 한도에 걸린 네 작업은 대기를 공유하고 성공한 메일은 다시 읽지 않는다',async()=>{
  for(const scenario of ['ok','again','abort','changed','permission']){
    const messages=Array.from({length:8},(_,i)=>stamp(-i-1,['INBOX']));
    const groups=[{provider:'gmail',folder:'inbox',items:messages.map((_,i)=>msg(undefined,-i-1))}];
    const ac=new AbortController(),counts=new Map();
    let waits=0,rechecked=0,changed=false;
    const check=()=>{if(changed)throw Object.assign(Error('MAIL_CHANGED'),{code:'MAIL_CHANGED'});};
    const waitForQuota=async(ms,_,{signal})=>{
      waits++;assert.equal(ms,65000);assert.equal(signal,ac.signal);
      await new Promise(r=>setImmediate(r));
      if(scenario==='changed')changed=true;
      if(scenario==='abort')ac.abort();
    };
    const fetch=async url=>{
      if(url.pathname.includes('threads/'))return response({id:'123',messages});
      const id=url.pathname.split('/').at(-1),n=(counts.get(id)||0)+1;counts.set(id,n);
      if(id!=='999'&&(n===1&&Number(id)>=996||scenario==='again'||scenario==='permission'))
        return new Response('{}',{status:scenario==='permission'?403:429});
      return response({...messages.find(m=>m.id===id),payload:part('Please reply.')});
    };
    const job=originals({groups,provider:'gmail',access:'fixture',fetch,signal:ac.signal,plan,check,waitForQuota,recheck:()=>{rechecked++;}});
    if(scenario==='changed'){await assert.rejects(job,{code:'MAIL_CHANGED'});assert.equal(rechecked,0);continue;}
    await job;
    const report=buildReport(plan,groups,at);
    assert.equal(waits,scenario==='permission'?0:1);
    assert.equal(counts.get('999'),1);assert.ok(Math.max(...counts.values())<=2);
    if(scenario==='ok'){
      assert.equal(rechecked,1);assert.equal(report.partial,false);
      assert.deepEqual(report.originals,{read:8,total:8});
    }else{
      assert.equal(report.partial,true);assert.equal(report.items[0].status,'판단 보류');
      if(scenario!=='again')assert.equal(Math.max(...counts.values()),1);
    }
  }
});
test('본문에 로고나 추적용 그림이 있어도 작업 요청은 읽고 그림의 대체 문구와 인용은 배제',async()=>{
  const received=stamp(-3,['INBOX']);
  const html='<div>포털에서 신청서를 제출해 주세요.</div><img src="https://invalid.test/a" alt="Please reply"><blockquote type="cite">답장 부탁드립니다.</blockquote>';
  const calls=[];
  const r=await load(async url=>{
    calls.push(url.hostname);
    return response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload:part(html,'text/html')});
  },[msg(undefined)]);
  assert.deepEqual(calls,['gmail.googleapis.com','gmail.googleapis.com']);
  assert.deepEqual(labels(r.items[0]),['직접 처리']);assert.deepEqual(r.originals,{read:1,total:1});
  assert.doesNotMatch(JSON.stringify(r),/invalid.test|신청서를|Please reply/);
});
test('그림 서명과 자동 회신, 표시 여부가 불명확한 발신은 수신 요청을 닫지 않는다',async()=>{
  const received=stamp(-3),sent=stamp(-1,['SENT']);
  for(const [html,auto,check] of [
    ['<p>Kim</p><img alt="I have sent the documents today.">',false,false],
    ['<p>등록했습니다.</p><img src="cid:logo">',true,false],
    ['<style>.old{display:none}</style><div class="old">첨부 서류 모두 전달했습니다.</div>',false,true]
  ]){
    const r=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received,sent]}:
      url.pathname.endsWith('/999')?{...sent,payload:{...part(html,'text/html'),headers:auto?[{name:'Auto-Submitted',value:'auto-replied'}]:[]}}:
      {...received,payload:part('Please reply with the quote.')}));
    assert.deepEqual(r.originals,{read:2,total:2});assert.equal(r.items[0].status,'답장 필요');
    assert.equal(r.items[0].tags.includes('확인'),check);
  }
});
test('표시가 불확실한 HTML의 요청은 본문을 버리지 않고 원문 확인도 안내',async()=>{
  const received=stamp(-3,['INBOX']);
  const html='<style>.a{color:blue}</style><div>신청서를 포털에서 제출해 주세요. 제출 후 답장해 주세요.</div><img alt="logo">';
  const r=await load(async url=>response(url.pathname.includes('threads/')?{id:'123',messages:[received]}:{...received,payload:part(html,'text/html')}),[msg(undefined)]);
  assert.deepEqual(r.originals,{read:1,total:1});assert.deepEqual(labels(r.items[0]),['직접 처리','답장 필요','확인']);
  assert.match(r.items[0].reason,/서식/);
});
test('수신 거부용 질문과 거래 요청을 한 줄 안에서도 구별',()=>{
  for(const footer of ['Stop these emails?','이런 메일을 더 이상 받고 싶지 않으세요?']){
    assert.equal(one(msg('Listing a product is free. '+footer)).status,'참고');
    assert.equal(one(msg('구독이 곧 끝나요. '+footer)).status,'참고');
    assert.equal(one(msg('구독이 곧 끝나요. '+footer+' Please reply to unsubscribe.')).status,'참고');
    assert.equal(one(msg('구독이 곧 끝나요. '+footer+' Please reply with the address.')).status,'답장 필요');
    assert.equal(one(msg('납기가 언제인지 알려주세요. '+footer)).status,'답장 필요');
    assert.equal(one(msg(footer+' Please send a quote for 10 units.')).status,'답장 필요');
    assert.equal(one(msg('To opt-out: '+footer+' Please reply by tomorrow.')).status,'답장 필요');
    assert.equal(one(msg(footer+' Reply soon to stop. Please reply by tomorrow.')).status,'답장 필요');
  }
});
