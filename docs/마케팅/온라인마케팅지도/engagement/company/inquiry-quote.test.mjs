import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from './store.mjs';
import {createCrmHubService} from './crm-hub.mjs';
import {createOpsApprovalsService,opsApprovalItem} from './ops-approvals.mjs';
import {quoteBodyEnd,quoteBinding,quoteFingerprint,quoteData,checkBaseReply,quoteGrants} from './inquiry-quote.mjs';
import {quoteOutput} from './inquiry-quote-pdf.mjs';

const subject='[SYNK] 요청하신 견적',body='안녕하세요.\n문의하신 내용을 확인했습니다.',email='inquiry@example.test';
const lines=[{kind:'name',qty:2,minutes:0,people:0,amount:1234},{kind:'hotel',qty:0,minutes:75,people:8,amount:56780}];
const base='iq3:'+'e'.repeat(40);
function fixture(t,{lang='ko',onSend,only=false}={}){
  const folder=mkdtempSync(join(tmpdir(),'synk-quote-approval-')),store=new Store(folder);
  t.after(()=>{store.close();rmSync(folder,{recursive:true,force:true});});
  const user=store.createUser({email:'owner@example.test',role:'admin',name:'Owner'});
  const pc=store.createUser({email:'automation@example.test',role:'admin',name:'Automation'});
  store.put('settings','workspaceOwner',{userId:user.id});
  const board=createOpsApprovalsService({store});
  const rows=[{id:'a',email,revision:1,consent:true,status:'new',message:'[한글 이름 선물 견적]\nBudget (with currency): USD 98765'},
    {id:'b',email,revision:4,status:'reviewing',consent:true,message:'[Hotel front desk training quote]'}].slice(0,only?1:2);
  const q=quoteData({v:1,number:'SQ-123456789012',date:'2026-12-15',lang,binding:quoteBinding(email,subject,body,rows),lines:lines.slice(0,rows.length)});
  const fingerprint=quoteFingerprint(base,q),id='inquiry-reply:xyz';
  const item={id,fingerprint,kind:'inquiry-reply',title:'견적',detail:'보낼 제목\n'+subject+'\n\n보낼 본문\n'+body+'\n'+quoteBodyEnd,status:'pending',meta:{quote:q}};
  const sync=(over={})=>board.sync(pc,{version:1,generatedAt:new Date().toISOString(),channel:'workspace',items:[item],...over});
  sync();
  const preview=(amounts,actor=user)=>board.quotePreview(actor,{id,fingerprint,quoteAmounts:amounts});
  const decide=(out,actor=user)=>board.decide(actor,{id,fingerprint,decision:'approve',quoteAmounts:out.quoteAmounts,quoteProof:out.quoteProof}).decision;
  const sent=[];
  const inquiries={workspace:()=>({items:rows}),get:(_,id)=>({item:rows.find(r=>r.id===id)}),
    update:(_,id,update)=>{const row=rows.find(r=>r.id===id);Object.assign(row,update);row.revision++;return {item:row};}};
  const crm=createCrmHubService({store,websiteInquiries:inquiries,pulseMail:{active:()=>true,sendDirect:async mail=>{
    sent.push(mail);return onSend?onSend(mail):{kind:'sent'};
  }}});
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
  return {board,store,user,pc,rows,q,item,id,fingerprint,preview,decide,sync,sent,make,send,prepare};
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
  assert.equal(mail.body,body+'\n\n'+out.appendix);
  assert.match(mail.body,/4,234[\s\S]*50,001[\s\S]*54,235/);
  assert.doesNotMatch(mail.body,/98,?765|1,234|56,780|budget|hourly|추천|내부/i);
  assert.equal(mail.quotePdf.toString('base64'),out.pdfBase64);
  assert.equal(mail.quotePdf.subarray(0,5).toString(),'%PDF-');
  assert.ok(f.store.get(quoteGrants,id).sentAt);
  assert.equal(f.rows[0].replyDraft,mail.body);
  assert.equal(f.rows[1].replyDraft,mail.body);
  assert.equal(f.rows[1].status,'replied');
  assert.equal(f.store.get('crmInquiryMeta','b').replySentAt,f.store.get('crmInquiryMeta','a').replySentAt);
  assert.deepEqual(results.find(x=>x.value?.ok).value.quoteMoved,[{id:'b',revision:5}]);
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

