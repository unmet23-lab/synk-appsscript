import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from './store.mjs';
import {createCrmHubService} from './crm-hub.mjs';
import {createOpsApprovalsService,opsApprovalItem} from './ops-approvals.mjs';
import {quoteBodyEnd,quoteBinding,quoteFingerprint,quoteData,checkBaseReply,editedMailHash,quoteGrants} from './inquiry-quote.mjs';
import {answerQuote,listQuoteAcceptances} from './inquiry-acceptance.mjs';
import {customerCopy} from './inquiry-acceptance-copy.mjs';
import {quoteHash} from './inquiry-quote.mjs';
import {quoteOutput} from './inquiry-quote-pdf.mjs';

const subject='[SYNK] 요청하신 견적',body='안녕하세요.\n문의하신 내용을 확인했습니다.',email='inquiry@example.test';
const lines=[{kind:'name',qty:2,minutes:0,people:0,amount:1234},{kind:'hotel',qty:0,minutes:75,people:8,amount:56780}];
const base='iq3:'+'e'.repeat(40);
function fixture(t,{lang='ko',onSend,only=false,existing=null,sentState}={}){
  const folder=existing?null:mkdtempSync(join(tmpdir(),'synk-quote-approval-'));
  const store=existing||new Store(folder);
  if(!existing)t.after(()=>{store.close();rmSync(folder,{recursive:true,force:true});});
  const user=store.createUser({email:'owner@example.test',role:'admin',name:'Owner'});
  const pc=store.createUser({email:'automation@example.test',role:'admin',name:'Automation'});
  store.put('settings','workspaceOwner',{userId:user.id});
  let offset=0;
  const scope={store,clock:()=>new Date(Date.now()+offset).toISOString()};
  const board=createOpsApprovalsService({store,quoteAcceptances:u=>listQuoteAcceptances(scope,u)});
  const rows=[{id:'a',email,revision:1,consent:true,status:'new',message:'[한글 이름 선물 견적]\nBudget (with currency): USD 98765'},
    {id:'b',email,revision:4,status:'reviewing',consent:true,message:'[Hotel front desk training quote]'}].slice(0,only?1:2);
  const q=quoteData({v:1,number:'SQ-123456789012',date:'2026-12-15',lang,binding:quoteBinding(email,subject,body,rows),lines:lines.slice(0,rows.length)});
  const fingerprint=quoteFingerprint(base,q),id='inquiry-reply:xyz';
  const item={id,fingerprint,kind:'inquiry-reply',title:'견적',detail:'보낼 제목\n'+subject+'\n\n보낼 본문\n'+body+'\n'+quoteBodyEnd,status:'pending',meta:{quote:q}};
  // PC처럼 직전 판보다 적어도 1ms 늦은 시각을 보낸다. 빠른 기계가 같은 ms에 두 번 보내면 서버는 앞의 판으로 보고 정리를 건너뛴다
  let stamped=0;
  const sync=(over={})=>board.sync(pc,{version:1,generatedAt:new Date(stamped=Math.max(Date.now(),stamped+1)).toISOString(),channel:'workspace',items:[item],...over});
  sync();
  const preview=(amounts,actor=user)=>board.quotePreview(actor,{id,fingerprint,quoteAmounts:amounts});
  const decide=(out,actor=user)=>board.decide(actor,{id,fingerprint,decision:'approve',quoteAmounts:out.quoteAmounts,quoteProof:out.quoteProof}).decision;
  const sent=[];
  const inquiries={workspace:()=>({items:rows}),get:(_,id)=>({item:rows.find(r=>r.id===id)}),
    update:(_,id,update)=>{const row=rows.find(r=>r.id===id);Object.assign(row,update);row.revision++;return {item:row};}};
  scope.websiteInquiries=inquiries;
  const crm=createCrmHubService({store,websiteInquiries:inquiries,pulseMail:{active:()=>true,sendDirect:async mail=>{
    sent.push(mail);return onSend?onSend(mail):{kind:'sent'};
  },...(sentState?{sentState}:{})}});
  const make=decisionId=>({subject,body,revision:1,confirmSend:true,
    expectRevisions:Object.fromEntries(rows.map(r=>[r.id,r.revision])),expectSent:Object.fromEntries(rows.map(r=>[r.id,null])),
    quoteApproval:{decisionId,fingerprint,rowIds:rows.map(r=>r.id)}});
  const send=(input,quoteReply=true,authorize)=>crm.sendInquiryReply(pc,'a',input,{quoteReply,authorize});
  const prepare=async amounts=>{
    const out=await preview(amounts),{decisionId}=decide(out);
    assert.equal(sync().pendingDecisions[0].decisionId,decisionId);
    sync({ackIds:[decisionId],pullDecisions:false});
    return {out,input:make(decisionId)};
  };
  return {scope,crm,tick:ms=>{offset+=ms;},board,store,user,pc,rows,q,item,id,fingerprint,preview,decide,sync,sent,make,send,prepare};
}

test('승인액은 소유자가 미리 본 명세와 같은 경우에만 저장한다. 취소와 거절에는 발송 권한이 없다',async t=>{
  const f=fixture(t),{board,user,pc,item,id,fingerprint}=f;
  for(const a of [undefined,[],[10],[-1,4],[0,50],['10',50],[20.5,1],[1e9,3],[45,2,1]])await assert.rejects(f.preview(a));
  await assert.rejects(f.preview([150,450],pc),{status:403});
  assert.throws(()=>opsApprovalItem({...item,meta:{}}));
  assert.throws(()=>opsApprovalItem({...item,meta:{quote:{...f.q,budget:'private'}}}));
  assert.throws(()=>opsApprovalItem({...item,meta:{quote:{...f.q,lines:[...lines].reverse()}}}));
  assert.throws(()=>opsApprovalItem({...item,meta:{...item.meta,test:true}}));
  assert.throws(()=>opsApprovalItem({...item,fingerprint:base}));
  const out=await f.preview([150,450]);
  assert.equal(f.sent.length,0);
  assert.throws(()=>board.decide(user,{id,fingerprint,decision:'approve'}));
  assert.throws(()=>f.decide(out,pc),{status:403});
  assert.throws(()=>f.decide({...out,quoteAmounts:[160,450]}));
  const {decisionId}=f.decide(out);
  assert.throws(()=>f.decide(out));
  await assert.rejects(f.send(f.make(decisionId)));
  board.cancel(user,{id,decisionId});
  assert.throws(()=>f.decide(out));
  const no=board.decide(user,{id,fingerprint,decision:'reject'}).decision;
  f.sync();
  await assert.rejects(f.send(f.make(no.decisionId)));
  assert.equal(f.sent.length,0);
});
test('수정한 두 상품과 원본 답장, 미리 본 PDF 한 부가 정확히 한 번만 나간다',async t=>{
  const f=fixture(t),{out,input}=await f.prepare([4234,50001]);
  const id=input.quoteApproval.decisionId;
  assert.ok(f.store.get(quoteGrants,id).dispatchedAt);
  assert.throws(()=>f.board.cancel(f.user,{id:f.id,decisionId:id}));
  await assert.rejects(f.send(input,false));
  await assert.rejects(f.send({...input,quotePdf:'data'}));
  await assert.rejects(f.send({...input,quoteAmounts:[1,2]}));
  await assert.rejects(f.send({...input,quoteApproval:{...input.quoteApproval,rowIds:['b']}}));
  await assert.rejects(f.send({...input,body:'바꾼 글'}));
  await assert.rejects(f.send({...input,subject:'[SYNK] 다른 제목'}));
  assert.equal(f.sent.length,0);
  const results=await Promise.allSettled([f.send(input),f.send(input)]);
  assert.equal(results.filter(x=>x.value?.ok).length,1,results[0].reason?.stack);
  assert.equal(f.sent.length,1);
  const mail=f.sent[0];
  assert.equal(mail.to,email);
  const expected=body+'\n\n'+out.appendix;
  assert.equal(mail.body,expected.replace('[고객 전용 링크]','https://workspace.synk.im/quote/#'+invitation(mail)));
  assert.match(mail.body,/4,234[\s\S]*50,001[\s\S]*54,235/);
  assert.doesNotMatch(mail.body,/98,?765|1,234|56,780|budget|hourly|추천|내부/i);
  assert.equal(mail.quotePdf.toString('base64'),out.pdfBase64);
  assert.equal(mail.quotePdf.subarray(0,5).toString(),'%PDF-');
  assert.ok(f.store.get(quoteGrants,id).sentAt);
  assert.equal(f.rows[0].replyDraft,expected);
  assert.equal(f.rows[1].replyDraft,expected);
  assert.equal(f.rows[1].status,'replied');
  assert.equal(f.store.get('crmInquiryMeta','b').replySentAt,f.store.get('crmInquiryMeta','a').replySentAt);
  assert.deepEqual(results.find(x=>x.value?.ok).value.quoteMoved,[{id:'b',revision:5}]);
});
test('승인함에서 고친 답장 글은 미리 본 그대로 견적 명세 앞에 나가고, 처음 초안과 견적의 증명은 그대로이며, PC에는 승인만 알린다',async t=>{
  const f=fixture(t),edited='안녕하세요.\n문의하신 두 상품의 견적과 일정을 함께 보내 드려요.';
  const ask=replyBody=>f.board.quotePreview(f.user,{id:f.id,fingerprint:f.fingerprint,quoteAmounts:[4234,50001],...(replyBody===undefined?{}:{replyBody})});
  const plain=await ask();
  // 빈칸과 줄바꿈 꼴만 다르면 고치지 않은 글이다
  for(const same of [body,'  '+body.replaceAll('\n','\r\n')+'\n']){const got=await ask(same);assert.deepEqual([got.appendix,'replyBody' in got,'replyProof' in got],[plain.appendix,false,false]);}
  const out=await ask('\n'+edited.replaceAll('\n','\r\n')+'  ');
  assert.equal(out.replyBody,edited);
  assert.equal(out.appendix,plain.appendix,'견적 명세는 바뀌지 않는다');
  const decide=over=>f.board.decide(f.user,{id:f.id,fingerprint:f.fingerprint,decision:'approve',quoteAmounts:out.quoteAmounts,quoteProof:out.quoteProof,...over});
  for(const over of [{},{replyProof:'f'.repeat(64)}])assert.throws(()=>decide(over),{status:409},'미리 본 글과 다른 승인');
  const {decision}=decide({replyProof:out.replyProof});
  assert.equal(decision.quoteReply,edited);
  const told=f.sync();
  assert.equal(told.pendingDecisions[0].decisionId,decision.decisionId);
  assert.doesNotMatch(JSON.stringify(told),/일정을 함께/,'고친 글은 PC로 보내는 결정에 싣지 않는다');
  f.sync({ackIds:[decision.decisionId],pullDecisions:false});
  const input=f.make(decision.decisionId);
  assert.equal(input.body,body,'PC는 처음 초안으로 보내기를 부른다');
  const sent=await f.send(input);
  assert.equal(sent.quoteReplyText,edited);
  assert.equal(sent.quoteReplyBody,edited+'\n\n'+out.appendix);
  assert.equal(f.sent.length,1);
  assert.ok(f.sent[0].body.startsWith(edited+'\n\n'));assert.ok(!f.sent[0].body.includes(body));
  assert.deepEqual(f.rows.map(row=>[row.status,row.replyDraft]),[['replied',sent.quoteReplyBody],['replied',sent.quoteReplyBody]]);
  // 고치지 않은 견적의 응답에는 고친 글 칸이 없다
  const g=fixture(t),{input:usual}=await g.prepare([4234,50001]);
  assert.equal('quoteReplyText' in await g.send(usual),false);
});
test('고친 답장 글에 금액이 있거나 말이 다르거나 비었거나 길면 까닭을 말하고 받지 않는다. 처음 글의 미리보기로 고친 글을 승인할 수 없다',async t=>{
  const f=fixture(t),ask=(replyBody,actor=f.user)=>f.board.quotePreview(actor,{id:f.id,fingerprint:f.fingerprint,quoteAmounts:[4234,50001],replyBody});
  for(const [text,why] of [['안녕하세요.\n모두 3만 원이에요.',/금액이 적혀 있어요/],['안녕하세요.\n모두 ₩30,000이에요.',/금액이 적혀 있어요/],[' \n ',/보낼 답장 글을 적어 주세요/],['가'.repeat(4000),/4,000자 안에/],
    ['Hello, here is the quote you asked for. Please let me know if you need anything else.',/견적서와 같은 말로/]])
    await assert.rejects(ask(text),error=>{assert.deepEqual([error.status,error.code],[400,'SYNK_QUOTE_REPLY'],text.slice(0,20));assert.match(error.message,why);return true;});
  await assert.rejects(ask(30),{status:400});
  await assert.rejects(ask('안녕하세요.\n고친 글이에요.',f.pc),{status:403});
  const out=await f.preview([4234,50001]);
  assert.throws(()=>f.board.decide(f.user,{id:f.id,fingerprint:f.fingerprint,decision:'approve',quoteAmounts:out.quoteAmounts,quoteProof:out.quoteProof,replyProof:'f'.repeat(64)}),{status:409});
  assert.throws(()=>f.board.decide(f.user,{id:f.id,fingerprint:f.fingerprint,decision:'reject',replyProof:'f'.repeat(64)}),{status:400});
  assert.equal(f.decide(out).quoteReply,undefined);
  assert.equal(f.sent.length,0);
});
test('고쳐 승인한 견적은 고친 글이 빠지면 멈추고 처음 초안을 대신 보내지 않으며, 보낸 뒤와 보내지 못한 채 두 주가 지난 뒤에는 그 글을 지운다',async t=>{
  const edited='안녕하세요.\n문의하신 두 상품의 견적과 일정을 함께 보내 드려요.',first=quoteHash([subject,body]);
  const approved=async()=>{
    const f=fixture(t),out=await f.board.quotePreview(f.user,{id:f.id,fingerprint:f.fingerprint,quoteAmounts:[4234,50001],replyBody:edited});
    const {decisionId}=f.board.decide(f.user,{id:f.id,fingerprint:f.fingerprint,decision:'approve',quoteAmounts:out.quoteAmounts,quoteProof:out.quoteProof,replyProof:out.replyProof}).decision;
    f.sync();f.sync({ackIds:[decisionId],pullDecisions:false});
    return {f,input:f.make(decisionId),grant:()=>f.store.get(quoteGrants,decisionId),put:grant=>f.store.put(quoteGrants,decisionId,grant)};
  };
  const {f,input,grant,put}=await approved(),{reply,...lost}=grant();
  assert.equal(reply,edited);
  assert.equal(lost.mailHash,editedMailHash(first,edited));
  assert.notEqual(lost.mailHash,first,'고친 글을 모르는 앞 판 서버도 처음 글의 해시와 달라 멈춘다');
  put(lost);
  await assert.rejects(f.send(input),{code:'SYNK_QUOTE_CHANGED'});
  assert.equal(f.sent.length,0);
  put({...lost,reply});
  assert.equal((await f.send(input)).ok,true);
  assert.equal(f.sent.length,1);
  assert.equal('reply' in grant(),false,'나간 글은 문의의 답변 칸에만 남는다');
  // PC가 받아 간 뒤 보내지 못한 승인
  const late=await approved(),aged=days=>{late.put({...late.grant(),dispatchedAt:new Date(Date.now()-days*86400000).toISOString()});late.f.sync();return late.grant().reply;};
  assert.equal(aged(13),edited);
  assert.equal(aged(15),undefined);
  await assert.rejects(late.f.send(late.input),{code:'SYNK_QUOTE_CHANGED'});
  assert.equal(late.f.sent.length,0);
});
test('고친 견적 답장은 견적서와 같은 말이어야 하고, 어느 말인지 가리지 못하면 무엇을 고칠지 말해 준다',async t=>{
  const other=/견적서와 같은 말로/,mixed=/다른 말이 섞였거나 짧아/;
  for(const [lang,cases] of Object.entries({
    ko:[['안녕하세요.\n수업은 Zoom으로 진행하고 링크는 메일로 보내 드릴게요.'],['네, 가능합니다.'],['Hello,\nWe can start next Monday. Please reply with your team size.',other],
      ['안녕하세요.\n「How can I help you?」 같은 프런트 표현을 함께 연습합니다. 편하신 날짜를 알려 주세요.',mixed]],
    en:[['Hello,\nThe poster will show the name 민지 in Hangul. Please confirm the spelling.'],['안녕하세요.\n다음 주 월요일에 시작할게요.',other]],
    // 견적 명세까지 합쳐서만 재면 러시아어 답장이 몽골어 명세에 묻혀 지나간다
    mn:[['Сайн байна уу.\nБид дараа долоо хоногт эхэлж болно. Хариугаа бичээрэй.'],['Здравствуйте.\nМы можем начать на следующей неделе. Подтвердите, пожалуйста, время.',other]],
    ru:[['Здравствуйте.\nМы можем начать на следующей неделе. Подтвердите, пожалуйста, время.'],['Сайн байна уу.\nБид дараа долоо хоногт эхэлж болно. Хариугаа бичээрэй.',other]],
  })){
    const f=fixture(t,{lang,only:true});
    for(const [replyBody,why] of cases){
      const asked=f.board.quotePreview(f.user,{id:f.id,fingerprint:f.fingerprint,quoteAmounts:[4234],replyBody});
      if(why)await assert.rejects(asked,error=>error.code==='SYNK_QUOTE_REPLY'&&why.test(error.message),lang+': '+replyBody);
      else assert.equal((await asked).replyBody,replyBody,lang);
    }
  }
});
test('답장 글에서 돈을 적은 말만 막고, 돈이 아닌 「만」과 「원」, 숫자, 전화번호는 지나간다',()=>{
  for(const money of ['1억 원','천 원만 더 내시면 됩니다','10만여 원','3만 원 할인해 드려요','오천 원','10,000엔','100위안','30 thousand won','100 US dollars','£100','50USD','KRW15000',
    '30 000 вон','30 тысяч вон','100 долларов','30 мянган төгрөг','10만원하고 5만원','8만원하는 상품','30만원할부','80만원고정','수십만 원','몇십만 원','일금오십만원정','10만 원하고 5만 원','1:1 수업은 80만 원','1:1 80만 원','세트2:80000원','금액:80만 원','500원하는',
    '10여만 원','백여만 원','합계오십만원이에요','인당오만원이에요','세트2:80000원','1.2 million won','800K won','1.5 сая вон','300 тыс. вон','1,2 млн вон'])assert.throws(()=>checkBaseReply(subject,body+'\n'+money),undefined,money);
  for(const plain of ['교육만 원하시면 말씀해 주세요.','TOPIK 4만 원하시면 말씀해 주세요.','고객 응대 3원칙을 함께 익혀요.','토요일만 원하셔도 괜찮아요.','1:1 원어민 수업이에요.','1:1 원격 수업이에요.','1:1 원포인트 레슨으로 도와 드려요.','1:1 원스톱 상담이에요.','오전 10:30 원형 탁자에서 만나요.','1대1 원포인트 레슨이에요.','2명 원장님이 함께 들으세요.','10시 원래 시간에 시작해요.','이천 원장님께 전해 주세요.','1:1 원장님 면담이에요.','1:1 원데이 수업이에요.','2027 원서 접수예요.','1:1만 원하시면 말씀해 주세요.','오후 3:30만 원하시면 말씀해 주세요.','회사만 원활하게 돌아가면 돼요.','불만 원인을 적어 주세요.',
    '010-1234-5678 원하시는 시간에 전화 주세요.',"The team of 8 won't need extra time.",'3 рубрики'])assert.doesNotThrow(()=>checkBaseReply(subject,body+'\n'+plain),plain);
});
test('기본값 그대로 승인한 영어 단일 견적과 중계 대기 후 재개',async t=>{
  let attempt=0;
  const f=fixture(t,{lang:'en',only:true,onSend:()=>++attempt===1?{kind:'deferred'}:{kind:'sent'}});
  const {input,out}=await f.prepare([1234]);
  assert.match(out.appendix,/2 names.*KRW 1,234/);
  assert.equal((await f.send(input)).relayOff,true);
  assert.equal((await f.send(input)).ok,true);
  await assert.rejects(f.send(input));
  assert.equal(attempt,2);
});
test('수신 주소, 권한, 동의, 문의 판, 새 문의, 승인 명세가 달라지면 전송 금지',async t=>{
  const f=fixture(t),{input}=await f.prepare([200,400]);
  const reset=structuredClone(f.rows);
  for(const update of [{revision:6},{email:'other@example.test'},{consent:false},{status:'closed'},{classification:{isTest:true}},{salesPurpose:{decision:'privacy'}},{message:'일반 문의'}]){
    Object.assign(f.rows[1],update);
    await assert.rejects(f.send(input));
    f.rows[1]=structuredClone(reset[1]);
  }
  await assert.rejects(f.send(input,true,()=>{throw Error('session');}));
  f.rows.push({...f.rows[0],id:'extra'});await assert.rejects(f.send(input));
  await assert.rejects(f.send({...input,expectSent:{...input.expectSent,extra:null},expectRevisions:{...input.expectRevisions,extra:1}}));
  f.rows.pop();
  const id=input.quoteApproval.decisionId,grant=f.store.get(quoteGrants,id);
  f.store.put(quoteGrants,id,{...grant,amounts:[300,500]});
  await assert.rejects(f.send(input));
  assert.equal(f.sent.length,0);
});
test('혼합 문의도 모든 수신 동의가 필요하며 직원이 적은 다른 초안은 보존한다',async t=>{
  const f=fixture(t),{input}=await f.prepare([123,456]);
  f.rows[1].draftEdited=true;f.rows[1].replyDraft='별도 작성 중';
  f.rows[0].consent=false;f.rows[0].message='일반 상담';
  await assert.rejects(f.send(input));
  assert.equal(f.sent.length,0);
  f.rows[0].message='[한글 이름 선물 견적]';f.rows[0].consent=true;
  assert.equal((await f.send(input)).ok,true);
  assert.equal(f.rows[1].replyDraft,'별도 작성 중');
  assert.ok(f.store.get('crmInquiryMeta','b').replySentAt);
});
test('전송 결과 불명은 재실행하지 않는다',async t=>{
  const f=fixture(t,{onSend:()=>({kind:'unknown'})}),{input}=await f.prepare([1,2]);
  await assert.rejects(f.send(input));
  await assert.rejects(f.send(input));
  assert.equal(f.sent.length,1);
});
test('견적이 나갔는지 모르는 문의에 직접 답하면 중계에 먼저 묻고, 이미 나갔으면 그 견적이 답한 문의를 모두 답변 완료로 적는다',async t=>{
  for(const [state,mails,statuses] of [['sent',1,['replied','replied']],['sending',1,['new','reviewing']],['',1,['new','reviewing']],['none',2,['replied','reviewing']]]){
    const asked=[],f=fixture(t,{onSend:mail=>({kind:mail.quotePdf?'unknown':'sent'}),sentState:async key=>{asked.push(key);return state;}}),{input}=await f.prepare([1,2]);
    await assert.rejects(f.send(input),{code:'SYNK_QUOTE_UNCONFIRMED'});
    const direct=f.crm.sendInquiryReply(f.user,'a',{subject:'[SYNK] 문의 답변드립니다',body:'안녕하세요. 이름 선물은 이번 주에 준비해 드릴게요.',revision:f.rows[0].revision,confirmSend:true});
    if(state==='none')assert.equal((await direct).ok,true);else await assert.rejects(direct,{status:409});
    assert.deepEqual([f.sent.length,asked.length,...f.rows.map(r=>r.status)],[mails,1,...statuses],state||'묻지 못한 때');
  }
});
test('확정 미발송 외에는 겹친 시도가 새 전송을 시작할 수 없다',async t=>{
  for(const [v,retry] of [[{kind:'failed'},true],[{kind:'off'},true],[{kind:'duplicate'},false],[{kind:'sent',code:'duplicate'},false],[null,false]]){
    const f=fixture(t,{onSend:()=>{if(!v)throw Error('dropped');return v;}}),{input}=await f.prepare([123,456]);
    await Promise.allSettled([f.send(input)]);await Promise.allSettled([f.send(input)]);
    assert.equal(f.sent.length,retry?2:1);
  }
});
test('직접 답장이 먼저 발송되면 대기하던 견적은 주소별 잠금에서 다시 검사한다',async t=>{
  let release;
  const f=fixture(t,{onSend:()=>new Promise(resolve=>{release=()=>resolve({kind:'sent'});})});
  const {input}=await f.prepare([1,2]),{quoteApproval,...regular}=input;
  const one=f.send(regular,false);
  await new Promise(resolve=>setImmediate(resolve));
  const two=f.send(input);
  await new Promise(resolve=>setTimeout(resolve,40));release();
  assert.equal((await one).ok,true);
  await assert.rejects(two);
  assert.equal(f.sent.length,1);
});
test('고객 원문과 가격 혼입 방지, PDF 한 부 안에서 항목이 여러 쪽이어도 합계가 같다',async t=>{
  assert.doesNotThrow(()=>checkBaseReply(subject,"This request won't place an order."));
  assert.doesNotThrow(()=>checkBaseReply(subject,'1. 원하시는 일정을 알려 주세요.'));
  for(const money of ['100 dollars','50 euros','50 000 тугриков','5,500 won','10만원','7,500 원','₩34','KRW 22','MNT 3500','$12','34 USD'])assert.throws(()=>checkBaseReply(subject,body+money));
  const f=fixture(t);
  for(const lang of ['ko','en','mn','ru']){
    const data={...f.q,lang,lines:Array(8).fill(lines[1])};
    const out=await quoteOutput(quoteFingerprint(base,data),data,Array(8).fill(999999999));
    assert.match(out.appendix,/7,999,999,992/);
    assert.ok(out.pdf.length<524288);
  }
});

function invitation(mail){
  const match=/https:\/\/workspace\.synk\.im\/quote\/#([0-9a-f]{64})$/.exec(mail.body);
  assert.ok(match&&match[1].length===64);
  return match[1];
}
async function invited(t,options={}){
  const f=fixture(t,options),{input,out}=await f.prepare(options.only?[4234]:[4234,50001]);
  assert.equal((await f.send(input)).ok,true);
  const token=invitation(f.sent[0]),{decisionId}=input.quoteApproval;
  const view=(payload={token})=>answerQuote(f.scope,payload,false);
  const {proof}=view();
  const accept=(over={})=>answerQuote(f.scope,{token,proof,agree:true,...over},true);
  return {...f,token,out,view,accept,decisionId,proof};
}
test('수락은 두 항목 전체에 한 번이다. 같은 금액을 본 소유자만 안내 초안을 보고 결제 상태는 없다',async t=>{
  const f=await invited(t);
  f.store.put('settings','bankGuide',{account:'not-a-real-transfer-account'});
  const read=f.view(),owner=()=>f.board.workspace(f.user).quoteAcceptances;
  assert.equal(read.quote.total,'KRW 54,235');
  assert.deepEqual(read.quote.lines.map(l=>l.price),['KRW 4,234','KRW 50,001']);
  assert.equal(read.quote.acceptedAt,null);
  assert.equal(owner().total,0);
  const first=f.accept();
  const numeric={...f.scope,clock:()=>Date.now()};
  assert.equal(answerQuote(numeric,{token:f.token},false).quote.acceptedAt,first.quote.acceptedAt);
  assert.equal(listQuoteAcceptances(numeric,f.user).total,1);
  assert.throws(()=>listQuoteAcceptances({...f.scope,clock:()=>NaN},f.user));
  f.tick(1000);
  assert.deepEqual(f.accept(),first);
  assert.deepEqual(f.view(),first);
  assert.equal(first.proof,null);
  assert.ok(first.quote.acceptedAt);
  assert.equal(owner().total,1);
  const [entry]=owner().items;
  assert.match(entry.notice,/SQ-123456789012.+KRW 54,235.*송금하지/);
  assert.ok(entry.guidance.includes('별도로 안내'));
  assert.ok(entry.lines.every(l=>entry.notice.includes(l.title)));
  const metadata=JSON.stringify([first,entry]);
  assert.doesNotMatch(metadata,/98765|56,?780|1,?234\b|inquiry@|amount|budget|binding|decisionId|proofHash|account|paid|transfer-account/i);
  const copies=JSON.stringify([f.rows,f.out,owner(),f.store.all(quoteGrants),f.store.all('inquiryQuoteLinks'),f.sync()]);
  assert.equal(copies.includes(f.token),false);
  assert.equal(f.board.workspace(f.pc).quoteAcceptances,undefined);
  assert.equal(listQuoteAcceptances(f.scope,f.pc),undefined);
  assert.throws(()=>f.board.workspace({...f.pc,role:'viewer'}));
  assert.equal(f.sync().quoteAcceptances,undefined);
  assert.equal(f.sent.length,1);
  assert.equal(f.store.all('inquiryQuoteLinks').length,1);
});
test('발송 직전 거절 후 새 키만 유효하며 중복, 전송 불명, 응답 유실에는 링크가 활성화되지 않는다',async t=>{
  let count=0;
  const f=fixture(t,{onSend:()=>({kind:++count===1?'deferred':'sent'})}),{input}=await f.prepare([1,2]);
  await f.send(input);await f.send(input);
  const [a,b]=f.sent.map(invitation);
  assert.notEqual(a,b);
  assert.equal(answerQuote(f.scope,{token:a},false),null);
  assert.equal(answerQuote(f.scope,{token:b},false).ok,true);
  for(const reply of [{kind:'unknown'},{kind:'sent',code:'duplicate'},{kind:'duplicate'},null]){
    const g=fixture(t,{onSend:()=>{if(!reply)throw Error('disconnected');return reply;}});
    const p=await g.prepare([3,4]);
    await assert.rejects(g.send(p.input));
    assert.equal(answerQuote(g.scope,{token:invitation(g.sent[0])},false),null);
    assert.equal(g.store.all('inquiryQuoteLinks').length,0);
  }
});
test('수락 버튼에는 유효한 조회 증거와 명시적 동의가 필요하다. 금액 입력과 다른 링크의 증거를 거부한다',async t=>{
  const a=await invited(t),b=await invited(t);
  for(const bad of [{agree:false},{agree:'true'},{agree:1},{amount:1},{proof:b.proof},{token:b.token},{proof:undefined},
    {number:'SQ-123456789012'},{proof:a.proof.slice(0,-1)+'x'},{paid:true},{token:[a.token]}])assert.equal(a.accept(bad),null);
  assert.equal(a.view({token:a.token,agree:true}),null);
  assert.equal(a.view({token:'1'.repeat(64)}),null);
  a.tick(15*60000);
  assert.equal(a.accept(),null);
  assert.equal(a.view().quote.acceptedAt,null);
  assert.ok(a.accept({proof:a.view().proof}).quote.acceptedAt);
});
test('30일은 접속 기한이다. 수락한 건과 안내 초안은 이후에도 소유자에게 남는다',async t=>{
  const f=await invited(t);
  f.tick(29*86400000);
  assert.ok(f.accept({proof:f.view().proof}).quote.acceptedAt);
  f.tick(2*86400000);
  assert.equal(f.view(),null);
  assert.equal(f.accept(),null);
  assert.ok(f.board.workspace(f.user).quoteAcceptances.items[0].notice);
});
test('수락 전후에 각각 종결, 원문 변경, 동의 철회, 삭제 요청, 발송과 승인 변경, 권한 변경 시 차단한다',async t=>{
  for(const after of [false,true]){
    const f=await invited(t),{store,rows,decisionId}=f;
    if(after)f.accept();
    const verify=()=>{
      assert.equal(f.view(),null);
      assert.equal(f.accept(),null);
      assert.equal(f.board.workspace(f.user).quoteAcceptances?.total??0,0);
    };
    for(const patch of [{consent:false},{email:'other@example.test'},{message:'changed'},{status:'closed'},
      {classification:{isTest:true}},{salesPurpose:{decision:'other'}},{source:'solio-app'}]){
      const old=rows[1];rows[1]={...old,...patch};verify();rows[1]=old;
    }
    rows.push({id:'c',email:email.toUpperCase(),classification:{category:'privacy'}});verify();rows.pop();
    const r=rows.pop();verify();rows.push(r);
    for(const [kind,id,patch] of [
      ['websiteInquiryErasures','b',{erasedAt:new Date().toISOString()}],
      ['websiteInquiries','b',{salesFinalized:true}],['crmInquiryMeta','b',{replySentAt:'later'}],
      ['inquiryQuoteClaims',quoteHash(['v1','a']),{decisionId:'new'}],
      [quoteGrants,decisionId,{amounts:[4,5]}],[quoteGrants,decisionId,{proof:'changed'}],
      [quoteGrants,decisionId,{sentAt:null}],['settings','workspaceOwner',{userId:f.pc.id}],
      ['users',f.user.id,{active:false}],['inquiryQuoteLinks',store.all('inquiryQuoteLinks')[0].id,{acceptedAt:'2026-01-01T00:00:00.000Z'}]]){
      const old=store.get(kind,id);
      store.put(kind,id,{...old,...patch});verify();
      if(old)store.put(kind,id,old);else store.remove(kind,id);
    }
    assert.ok(f.view());
  }
});
test('옛 승인 증명을 쓰거나 미리보기와 다른 명세로 전용 메일을 발송할 수 없다',async t=>{
  const f=fixture(t),{input}=await f.prepare([3,4]),id=input.quoteApproval.decisionId;
  const g=f.store.get(quoteGrants,id);
  f.store.put(quoteGrants,id,{...g,proof:'0'.repeat(64)});
  await assert.rejects(f.send(input));
  assert.equal(f.sent.length,0);
  assert.equal(f.store.all('inquiryQuoteLinks').length,0);
});
test('네 언어 고객 화면과 초안은 실제 보낸 상품과 원화 금액만 사용한다',async t=>{
  for(const lang of ['ko','en','mn','ru']){
    const f=await invited(t,{lang,only:true}),c=customerCopy[lang];
    assert.ok(f.sent[0].body.includes(c.invitation));
    assert.ok(f.out.appendix.endsWith('['+c.linkLabel+']'));
    const {quote}=f.accept();
    assert.equal(quote.lang,lang);
    assert.equal(quote.total,'KRW 4,234');
    assert.ok(f.out.appendix.includes(quote.lines[0].title));
    const entry=f.board.workspace(f.user).quoteAcceptances.items[0];
    assert.ok(entry.notice.startsWith(c.notice.replace('{amount}',quote.total).replace('{number}',quote.number)));
    assert.equal(entry.guidance,c.guidance);
    assert.ok(c.invalid&&c.reply&&c.agree&&c.waiting&&c.accepted);
    // 수락 뒤의 제목은 손님의 계좌를 기다린다는 말로 읽히지 않게 SYNK가 계좌를 알려 준다고 적고,
    // 아직 돈을 보내지 말라는 말은 메일과 화면에서 같은 세기로 적는다(12-25)
    assert.equal(c.waiting,{ko:'은행 계좌 안내 대기 중',en:'SYNK will send you its bank details',mn:'SYNK төлбөр хүлээн авах дансаа танд мэдэгдэнэ',ru:'SYNK сообщит вам реквизиты для оплаты'}[lang]);
    for(const k of ['invitation','before','guidance','notice'])assert.match(c[k],{ko:/송금하지 마/,en:/do not transfer money/i,mn:/мөнгө бүү шилжүүлээрэй/i,ru:/не переводите деньги/i}[lang]);
  }
});

test('비로그인 수락 경로의 출처, 본문 크기, 중복 요청, 호출 제한, 문의 종결을 실제 서버에서 확인한다',async t=>{
  const {createCompanyApp}=await import('./server.mjs');
  const dir=mkdtempSync(join(tmpdir(),'synk-quote-http-'));
  const app=createCompanyApp({dataDir:dir,port:0,allowTestHost:true,schedule:false,synkIdentityConfig:null});
  t.after(async()=>{await app.stop();rmSync(dir,{recursive:true,force:true});});
  const addr=await app.start(),base='http://127.0.0.1:'+addr.port;
  const f=await invited(t,{existing:app.store});
  const at=new Date().toISOString();
  for(const row of f.rows){
    const {id,status,revision,replyDraft,...data}=row;
    app.store.put('websiteInquiries',id,{id,status,revision,replyDraft,salesPurpose:'product',updatedAt:at,payload:app.store.encrypt({...data,createdAt:at,submittedAt:at})});
  }
  for(const name of ['','response.css','response.js','copy.mjs']){
    const r=await fetch(base+'/quote/'+name);
    assert.equal(r.status,200);
    assert.equal(r.headers.get('referrer-policy'),'no-referrer');
    assert.equal(r.headers.get('cache-control'),'no-store');
    assert.equal(r.headers.get('set-cookie'),null);
    assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.ok((await r.text()).length>50);
  }
  const post=async(action,body,extra={})=>{
    const res=await fetch(base+'/api/quote/'+action,{method:'POST',body:JSON.stringify(body),
      headers:{origin:app.origin,'content-type':'application/json',...extra}});
    const data=await res.json();
    if(res.status!==200)assert.deepEqual(data,{ok:false});
    return {status:res.status,data};
  };
  const open={token:f.token};
  assert.equal((await fetch(base+'/api/quote/accept')).status,405);
  assert.equal((await post('view',open,{origin:'https://unrelated.invalid'})).status,403);
  assert.equal((await post('view?token=x',open)).status,400);
  assert.equal((await post('view',{token:'0'.repeat(64)})).status,404);
  assert.equal((await post('view',open,{'x-synk-demo':'1'})).status,403);
  assert.equal((await post('view',open,{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await post('view',open,{'content-type':'text/plain'})).status,400);
  assert.equal((await post('view',{token:'a'.repeat(769)})).status,413);
  const view=await post('view',open);
  assert.equal(view.status,200);
  const accept={...open,proof:view.data.proof,agree:true};
  assert.equal((await post('accept',accept,{origin:'null'})).status,403);
  assert.equal((await post('accept',{...accept,amount:1000})).status,404);
  assert.equal((await post('view',open)).data.quote.acceptedAt,null);
  const [a,b]=await Promise.all([post('accept',accept),post('accept',accept)]);
  assert.equal(a.status,200);
  assert.ok(a.data.quote.acceptedAt);
  assert.deepEqual(a,b);
  assert.deepEqual(await post('view',open),a);
  const before=app.websiteInquiries.get(f.user,'a');
  const closed=app.websiteInquiries.update(f.user,'a',{revision:before.revision,status:'closed'});
  assert.equal((await post('view',open)).status,404);
  app.websiteInquiries.update(f.user,'a',{revision:closed.item.revision,status:'reviewing'});
  assert.equal((await post('view',open)).status,404);
  assert.equal(f.board.workspace(f.user).quoteAcceptances.total,0);
  for(let i=0;i<45;i++)await post('view',open);
  assert.equal((await post('view',open)).status,429);
});

