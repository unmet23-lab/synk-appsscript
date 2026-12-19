import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {summarize,checkMail} from '../tools/그록마케팅/개인메일.mjs';
import {personalCheck,mailLines} from '../tools/그록마케팅/개인점검.mjs';
import {daily} from '../tools/그록마케팅/업무분담.mjs';
import {privatePrompt} from '../tools/그록마케팅/역할호출.mjs';

const day='2026-12-19',now=Date.parse(day+'T19:30:00+09:00'),hour=3600000;
const ask={thread:'a:1',mid:'<q@example.org>',subject:'제작 견적',text:'견적 부탁드립니다.',at:now-24*hour,
  labels:[],from:'buyer@example.org',target:'reply@example.org',direct:[],refs:[],to:[]};
const sent={...ask,mid:'<a@example.org>',subject:'Re: 제작 견적',text:'회신입니다.',at:now-hour,labels:['SENT'],direct:[ask.mid],to:[ask.target]};
const run=(...rows)=>summarize(rows,now);
test('다른 계정의 실제 회신, 원본과 전달 사본, 후속 질문을 구분한다',()=>{
  const copy={...ask,thread:'b:1'};
  assert.deepEqual(run(ask,copy,{...sent,thread:'c:2'}),{counts:{},waiting24h:0,complete:true,answered:1,uncertain:0});
  assert.equal(run(ask,{...sent,direct:[],refs:[ask.mid]}).answered,1);
  assert.equal(run(ask,{...sent,direct:[]}).answered,1);
  const follow={...ask,mid:'<new@example.org>',at:now-100};
  assert.deepEqual(run(ask,sent,follow).counts,{견적:1});
  assert.equal(run(ask,sent,follow).waiting24h,0);
  assert.equal(run(ask,copy).waiting24h,1);
  assert.equal(run({...ask,at:ask.at+1}).waiting24h,0);
  assert.deepEqual(run(ask,{...follow,text:'요청을 철회합니다.'}).counts,{});
});
test('초안, 예약, 전달, 자동 회신, 다른 수신자와 요청 전 발송은 답장이 아니다',()=>{
  for(const delta of [{labels:['DRAFT']},{labels:['SENT','DRAFT']},{labels:['SCHEDULED']},
    {auto:'auto-replied'},{subject:'Fwd: 제작 견적'},{at:ask.at-1},{to:[ask.from]}]){
    assert.equal(run(ask,{...sent,...delta}).waiting24h,1);
  }
  for(const x of [run(ask,{...sent,thread:'x',direct:[]}),run({...ask,mid:''}),summarize([ask],now,false)]){
    assert.equal(x.waiting24h,null);assert.deepEqual(x.counts,{});
  }
});
test('광고, 단순 접수, 내부 시험과 인용문을 빼고 구체적 요청만 남긴다',()=>{
  for(const delta of [
    {text:'Subscribe to our newsletter. Please reply.'},{subject:'[SYNK 사전예약] 새로운 응답',text:'견적 부탁드립니다.'},
    {text:'참석이 어려우실 경우 메일로 회신 부탁드립니다.'},{text:'발신전용 메일로 회신되지 않습니다.'},
    {text:'감사합니다.\n> 견적 부탁드립니다.'},{text:'기한을 연장해 드립니다.'},
    {text:'상담이 가능할까요?',subject:'시험 문의',internal:true},{list:'list'},
    {subject:'Re: saw your launch',text:'Could you share this?'},{text:'Your first call worked.'}
  ])assert.deepEqual(run({...ask,...delta}).counts,{});
  assert.deepEqual(run({...ask,subject:'참여 요청',text:'참여 희망 여부를 회신 부탁드립니다.'}).counts,{참여:1});
  assert.deepEqual(run({...ask,subject:'결제 실패',text:'결제 실패'}).counts,{결제:1});
  assert.deepEqual(run({...ask,subject:'접수',text:'서류 보완 요청드립니다.'}).counts,{서류:1});
  assert.deepEqual(run({...ask,subject:'Question',text:'Can you share pricing?'}).counts,{견적:1});
});
test('Gmail 조회는 페이지를 끝까지 읽고 프로필과 Reply-To를 확인한다. 권한 실패를 0으로 바꾸지 않는다',async()=>{
  let wrong=false,timeout=true,blank=false;
  const accounts=()=>({client:{id:'app',secret:'test'},accounts:[{email:'me@example.org',refreshToken:'test'}]});
  const fetcher=async (url,o)=>{
    const u=new URL(url),send=x=>Response.json(x);
    assert.equal(o.redirect,'error');
    if(u.host==='oauth2.googleapis.com'){assert.equal(o.method,'POST');return send({access_token:'sample'});}
    assert.equal(u.host,'gmail.googleapis.com');assert.equal(o.method,undefined);
    if(timeout){timeout=false;throw new DOMException('timeout','TimeoutError');}
    if(u.pathname.endsWith('/profile'))return send({emailAddress:wrong?'other@example.org':'me@example.org'});
    if(u.pathname.endsWith('/messages')){
      if(u.searchParams.has('pageToken'))return send({messages:[{id:'b'}]});
      if(u.searchParams.get('q').includes(' in:sent'))return send({resultSizeEstimate:1,nextPageToken:'more'});
      return send({messages:[{id:'a'},{id:'c'}]});
    }
    if(u.searchParams.get('format')==='full'){
      assert.ok(u.pathname.endsWith('/a'));
      return send({payload:{mimeType:'text/plain',body:{data:Buffer.from(ask.text).toString('base64url')}}});
    }
    if(blank&&u.pathname.endsWith('/c'))return send({threadId:'3',internalDate:ask.at,labelIds:['CATEGORY_PROMOTIONS'],payload:{}});
    if(u.pathname.endsWith('/c'))return send({threadId:'3',internalDate:ask.at,labelIds:['CATEGORY_PROMOTIONS'],
      payload:{headers:[{name:'From',value:'no-reply@example.org'},{name:'Subject',value:'Newsletter'}]}});
    const x=u.pathname.endsWith('/a')?ask:sent;
    const h={Subject:x.subject,From:x.from,'Message-Id':x.mid,'Reply-To':x.target,'In-Reply-To':x.direct.join(' '),To:x.to.join(',')};
    return send({threadId:'1',internalDate:x.at,labelIds:x.labels.length?x.labels:undefined,payload:{headers:Object.entries(h).map(([name,value])=>({name,value}))}});
  };
  const data=await checkMail({accounts,fetcher,now});
  assert.equal(data.complete,true);assert.equal(data.answered,1);
  assert.doesNotMatch(JSON.stringify(data),/example|제작|sample/);
  const partial=await checkMail({accounts:()=>({...accounts(),accounts:[...accounts().accounts,{email:'other@example.org',refreshToken:'other'}]}),
    fetcher:(url,o)=>o.body?.get('refresh_token')==='other'?new Response(null,{status:401}):fetcher(url,o),now});
  assert.equal(partial.accounts,1);assert.equal(partial.complete,false);
  assert.equal(partial.waiting24h,null);assert.deepEqual(partial.counts,{});
  blank=true;
  const incomplete=await checkMail({accounts,fetcher,now});
  assert.equal(incomplete.complete,true);assert.equal(incomplete.uncertain,1);assert.equal(incomplete.waiting24h,null);
  wrong=true;
  assert.equal((await checkMail({accounts,fetcher,now})).waiting24h,null);
  assert.equal((await checkMail({accounts:()=>null})).complete,false);
});
test('뮤즈와 PC는 실제 조치만 싣고 이전 초안, 제목, 미발송 추정치를 전하지 않는다',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mail-action-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const base=personalCheck(dir,day,{today:0,tomorrow:0},{busy:[],waiting24h:99},now,true);
  for(const ready of [true,false])for(const check of [run(ask),run(ask,sent),summarize([ask],now,false)]){
    const data={...base,메일대조:check};
    assert.doesNotMatch(privatePrompt(data),/견적|메일|초안|99|answered/);
    const result=await daily({kind:'개인',dir,day,ready:()=>ready,load:()=>({data}),ask:()=> '일정을 정리했습니다.'});
    const page=fs.readFileSync(path.join(dir,'오늘.md'),'utf8');
    assert.doesNotMatch(page,/초안|중요 알림|99건|example|제작|원문/);
    assert.equal(page.includes('견적 회신 1건'),check.waiting24h===1);
    assert.equal(result.결과,check.complete?'받음':'미완료');
    if(!check.complete)assert.match(page,/대조 미완료/);
    if(check.answered)assert.deepEqual(mailLines(check),[]);
  }
});
test('안내와 확인 문구, 인용 뒤의 새 요청을 놓치지 않는다',()=>{
  for(const text of ['견적 부탁드립니다.\n문의사항 있으시면 연락 주세요.','파일 잘 받았습니다. 검토 부탁드립니다.',
    '지난 문제는 해결되었습니다. 수정본 견적 부탁드립니다.','환불 요청 취소 가능할까요?',
    '> 납기는 언제까지 가능한가요?\n다음 주까지 가능합니다. 수량 확정 회신 부탁드립니다.',
    'On Sunday someone wrote:\n> 알겠습니다.\n견적서 보내주세요.','자료 보내주시기 바랍니다.']){
    assert.deepEqual(run({...ask,text}).counts,{견적:1},text);
  }
});
test('같은 요청의 첨부 보충 메일에 답하면 원래 요청도 처리된다',()=>{
  const attachment={...ask,mid:'<extra@example.org>',text:'추가 첨부 드립니다.',at:now-2*hour};
  const reply={...sent,direct:[attachment.mid],refs:[ask.mid,attachment.mid]};
  assert.equal(run(ask,attachment,reply).answered,1);
  assert.equal(run(ask,{...attachment,from:'else@example.org'},reply).answered,0);
});
test('여러 요청자와 중복 사본, 회신 전 재촉의 최초 대기 시점을 나눈다',()=>{
  const follow={...ask,mid:'<more@example.org>',text:'확인 부탁드립니다.',at:now-2*hour};
  const copy={...ask,thread:'b:copy'};
  assert.equal(run(ask,copy,follow).waiting24h,1);
  assert.deepEqual(run(ask,copy,follow).counts,{견적:1});
  const other={...follow,from:'other@example.org',target:'other@example.org'};
  assert.equal(run(ask,other,{...sent,direct:[other.mid],to:[other.target]}).waiting24h,1);
  assert.deepEqual(run(ask,other,{...sent,direct:[other.mid],to:[other.target]}).counts,{견적:1});
});
test('자동 발신 서류 요청은 포함하고 단순 전달, 감사 답장은 뺀다',()=>{
  const m={...ask,from:'no-reply@example.org',text:'서류 보완 제출 바랍니다. 본 메일은 회신하지 마십시오.'};
  assert.deepEqual(run(m).counts,{서류:1});
  assert.deepEqual(run({...m,subject:'Fwd: 결제 실패'}).counts,{});
  assert.deepEqual(run({...m,subject:'Re: 결제 실패',text:'감사합니다.'}).counts,{});
});
test('기한 연장과 접수 안내에 들어 있는 단순 확인은 답장이 아니다',()=>{
  for(const text of ['제출 기한을 연장해 드립니다. 일정 확인 부탁드립니다.',
    '신청이 접수되었습니다. 준비물 확인 부탁드립니다. 참석이 어려우실 경우 회신 부탁드립니다.',
    '결제 정보 확인 부탁드립니다. 이 메일은 발신 전용입니다.']){
    assert.deepEqual(run({...ask,text}).counts,{});
  }
  assert.deepEqual(run({...ask,text:'신청이 접수되었습니다. 수량을 회신 부탁드립니다.'}).counts,{견적:1});
});
test('실제 요청에 붙은 조건부 맺음말과 회신 불필요 안내를 구분한다',()=>{
  for(const text of ['첨부 자료 확인 부탁드립니다.\n문의사항 있으시면 연락 주세요.','견적 부탁드립니다\n문의사항 있으시면 연락 주세요.',
    '보내주신 서류 잘 받았습니다. 언제쯤 진행하면 좋을까요? 일정 확인 부탁드립니다.',
    '보내주신 파일 잘 받았습니다. 3페이지 견적 단가 확인 부탁드립니다.',
    '신청이 접수되었습니다. 첨부 자료 확인 부탁드립니다.','파일 잘 받았습니다. 오후에 연락 부탁드립니다.']){
    assert.equal(run({...ask,text}).waiting24h,1);
  }
  assert.deepEqual(run({...ask,text:'자료 공유드립니다. 확인 부탁드립니다. 회신 불필요합니다.'}).counts,{});
  const docs=run({...ask,text:'제출 기한을 연장해 드립니다. 필요 서류를 제출해 주시면 진행합니다.'});
  assert.deepEqual(docs.counts,{서류:1});assert.equal(docs.waiting24h,0);
});
test('서로 다른 계정에 먼저 도착한 요청과 첨부도 같은 대화에서 대조한다',()=>{
  const copy={...ask,thread:'b:1',at:ask.at+1};
  const attachment={...copy,mid:'<more@example.org>',text:'첨부합니다.',at:now-3*hour};
  const reply={...sent,direct:[attachment.mid],refs:[ask.mid,attachment.mid]};
  assert.equal(run(ask,copy,attachment,{...attachment,thread:ask.thread,at:now-2*hour},reply).answered,1);
  assert.equal(run(ask,copy,{...sent,thread:copy.thread,direct:[]}).answered,1);
});
test('불참할 때만 회신하는 행사 공지의 확인 문구와 문의처를 답장으로 세지 않는다',()=>{
  const text='참석이 어려우시면 회신 부탁드립니다. 아래 내용을 꼭 확인해 주세요. 도움이 필요하시면 연락 주시면 안내해 드립니다.';
  assert.deepEqual(run({...ask,text}).counts,{});
  assert.equal(run({...ask,text:'견적 금액 확인 부탁드립니다. '+text}).waiting24h,1);
});
