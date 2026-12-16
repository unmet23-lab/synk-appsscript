'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const notes=require('../src/office-mail-notes.cjs');
const at=Date.parse('2026-12-16T00:00:00Z');
function sample(){
  const source={provider:'gmail',sourceId:'do-not-expose'},subject='견적 부탁드립니다.';
  const state={member:'owner',department:'sales',key:'gmail-one',
    report:{at,items:[{id:randomUUID(),subject,source}]},work:[{id:randomUUID(),source}],
    desk:{longWait:{items:[{id:randomUUID(),source:{...source,sourceId:'older'}}]}}};
  const ctx={items:[{id:state.report.items[0].id,subject,suggestion:'기본',personal:'맞춤',handoff:{target:'quote',draft:'견적'}}],
    followups:[{id:state.work[0].id,suggestion:'기본'}],
    longWait:{items:[{id:state.desk.longWait.items[0].id,suggestion:'장기 미회신'}]}};
  const capture=body=>notes.capture(state,[{items:[{...source,subject,original:body}]}]);
  capture('원래 요청');
  return {state,ctx,capture,list:()=>notes.view(state,ctx,at),set:(slot,text)=>notes.save(state,ctx,{...slot,text},at)};
}
test('같은 원문과 같은 추천은 편집본을 공유하고 다른 종류는 구별한다',()=>{
  const {state,ctx,list,set}=sample();
  assert.deepEqual(list().map(n=>n.kind),['suggestion','personal','handoff:quote','suggestion','longwait']);
  const old=list();
  assert.equal(set(old[0],'답장 초안').version,1);
  assert.equal(list()[3].text,'답장 초안');
  assert.throws(()=>set(old[3],'과거 편집'),{code:'MAIL_CHANGED'});
  set(old[1],'');set(old[2],'새 견적');set(old[4],'연락');
  assert.deepEqual(list().map(n=>n.text),['답장 초안','','새 견적','답장 초안','연락']);
  assert.doesNotMatch(JSON.stringify(list()),/do-not-expose|gmail-one|owner/);
  ctx.items[0].handoff.target='order';
  assert.equal(list()[2].text,undefined);
  set(list()[2],'주문');
  assert.equal(list()[2].text,'주문');
  assert.equal(state.work[0].done,undefined);
});
test('재조회와 앱 재시작 뒤에는 원본, 제안, 부서, 계정이 모두 같아야 복구한다',()=>{
  const {state,ctx,capture,list,set}=sample();
  const old=list()[0];
  set(old,'수정');
  ctx.items[0].id=state.report.items[0].id=randomUUID();
  state.report.at+=60000;
  assert.equal(notes.view(JSON.parse(JSON.stringify(state)),ctx,at+86400000)[0].text,'수정');
  assert.notEqual(list()[0].token,old.token);
  for(const prop of ['key','member','department']){
    const keep=state[prop];state[prop]='other';assert.equal(list()[0].text,undefined);state[prop]=keep;
  }
  ctx.items[0].suggestion='새 제안';
  assert.equal(list()[0].text,undefined);
  capture('변경');
  assert.equal(list()[3].text,undefined);
});
test('삭제와 완료, 만료된 초안은 자동 복원하지 않는다',()=>{
  const {state,ctx,list,set}=sample();
  const empty=list()[0];
  set(empty,'초안');
  const saved=list()[0];
  assert.equal(set(saved,null).version,2);
  for(const stale of [empty,saved])assert.throws(()=>set(stale,'늦음'),{code:'MAIL_CHANGED'});
  set(list()[0],'새 초안');set(list()[4],'연락');
  state.work[0].done=true;
  notes.prune(state,at);
  assert.equal(list()[0].text,undefined);
  assert.equal(list()[4].text,'연락');
  assert.equal(notes.view(state,ctx,at+30*86400000)[4].text,undefined);
  notes.prune(state,at+31*86400000);
  assert.deepEqual(state.edits,[]);
});
test('토큰 위조와 인증정보, 용량 초과 저장을 거절하고 기존 초안을 지킨다',()=>{
  const {state,ctx,list,set}=sample();
  for(const value of ['password: sample','sk-'+'x'.repeat(24),'인증번호: 123456'])
    assert.throws(()=>set(list()[0],value),{code:'SECRET_DETECTED'});
  assert.throws(()=>set({...list()[0],token:'0'.repeat(64)},'x'),{code:'MAIL_CHANGED'});
  assert.throws(()=>set(list()[0],'a'.repeat(4001)),{code:'VALUE'});
  for(let i=0;i<100;i++){
    ctx.items[0].suggestion='추천 '+i;
    set(list()[0],'작성 '+i);
  }
  const snapshot=JSON.stringify(state);
  assert.throws(()=>set(list()[4],'초과'),{code:'MAIL_LIMIT'});
  assert.equal(JSON.stringify(state),snapshot);
  set(list()[0],null);
  set(list()[4],'새 초안');
  assert.equal(list()[4].text,'새 초안');
});

test('업무만 남거나 같은 메일이 검색 결과에 나타나도 같은 원문에 쓴 내용이 보인다',()=>{
  const {state,ctx,capture,list,set}=sample();
  set(list()[3],'화면 전환');
  const [mail]=state.report.items;
  ctx.items=[];state.report.items=[];
  assert.equal(list()[0].text,'화면 전환');
  state.report.items=[{source:mail.source,id:randomUUID(),subject:mail.subject}];
  ctx.items=[{id:state.report.items[0].id,suggestion:'기본'}];
  state.report.weekScope=false;
  capture('원래 요청');
  assert.equal(list()[0].text,'화면 전환');
  capture('수정된 요청');
  assert.equal(list()[1].text,undefined);
});

test('이전 보고의 삭제 기록이 많아도 새 글을 쓸 수 있고 잘못된 자료로 보고가 깨지지 않는다',()=>{
  const {state,ctx,list,set}=sample();
  state.edits=Array.from({length:2000},(_,i)=>({key:String(i),version:2,at,stamp:'old'}));
  const slot=list()[0];
  set(slot,'새 문구');
  assert.equal(state.edits.length,1);
  set(list()[0],null);
  set(list()[4],'별도 글');
  assert.throws(()=>set(slot,'늦은 글'),{code:'MAIL_CHANGED'});
  for(const bad of [undefined,{},null,{items:[null]},{items:[],followups:3}])assert.deepEqual(notes.view(state,bad,at),[]);
  assert.deepEqual(notes.view({edits:[null],report:{}},ctx,at),[]);
  assert.deepEqual(notes.view(null,null,at),[]);
});
test('장기 미회신 원문은 조회 기간이 겹쳐도 같은 문구를 복원한다',()=>{
  const {state,list,set}=sample();
  set(list()[4],'미회신 초안');
  const row=state.desk.longWait.items[0];
  state.report.items.push({...row,editHash:'same-source-in-another-query'});
  assert.equal(list()[4].text,'미회신 초안');
});

test('지운 초안을 새 보고에서 다시 쓸 때 다른 글을 먼저 저장해도 충돌하지 않는다',()=>{
  const {state,ctx,capture,list,set}=sample();
  set(list()[0],'먼저 작성');set(list()[0],null);
  state.report.at+=90000;ctx.items[0].id=state.report.items[0].id=randomUUID();
  capture('원래 요청');
  const empty=list()[0];
  assert.equal(empty.text,undefined);
  set(list()[4],'다른 초안');
  set(empty,'다시 작성');
  assert.equal(list()[0].text,'다시 작성');
});
test('원문을 생략하는 부분 검색은 같은 편집본을 복구하되 원문이 달라진 후에는 예전 글이 돌아오지 않는다',()=>{
  const {state,ctx,capture,list,set}=sample();
  set(list()[0],'수정한 글');
  const replace=body=>{
    const {editHash,...row}=state.report.items[0];row.id=ctx.items[0].id=randomUUID();
    state.report={...state.report,at:state.report.at+1000,items:[row],partial:!body};
    state.work=state.work.map(({editHash,...w})=>w);
    capture(body);
  };
  replace('');
  assert.equal(list()[0].text,'수정한 글');
  assert.equal(list()[3].text,'수정한 글');
  replace('변경된 요청');
  replace('');
  assert.equal(list()[0].text,undefined);
  assert.equal(list()[3].text,undefined);
});

test('본문을 못 읽은 보고에서 처음 저장한 초안은 같은 메일의 첫 원문만 이어받는다',()=>{
  const {state,ctx,list,set,capture}=sample();
  const scan=body=>{
    const {editHash,...orig}=state.report.items[0];
    orig.id=ctx.items[0].id=randomUUID();
    state.report={...state.report,at:state.report.at+1000,items:[orig],partial:!body};
    state.work=state.work.map(({editHash,...task})=>task);
    capture(body);
  };
  scan('');
  const n=list()[0];
  set(n,'원문 없이 편집');
  scan('이 요청의 첫 원문');
  assert.equal(list()[0].text,'원문 없이 편집');
  assert.equal(list()[3].text,'원문 없이 편집');
  assert.throws(()=>set(n,'다른 보고'),{code:'MAIL_CHANGED'});
  scan('다른 본문');
  assert.equal(list()[0].text,undefined);
  scan('');
  assert.equal(list()[0].text,undefined);
});
test('새로 읽은 원문이 비어 있으면 예전 업무와 새 메일 항목의 키가 같다',()=>{
  const {state,ctx,list,set,capture}=sample();
  const {editHash,...item}=state.report.items[0];
  state.report={at:at+500,items:[item]};
  capture('');
  assert.equal(list()[0].token,list()[3].token);
  set(list()[3],'같은 보고의 업무에서 수정');
  assert.equal(list()[0].text,'같은 보고의 업무에서 수정');
  capture('원래 요청');
  assert.equal(list()[0].text,'같은 보고의 업무에서 수정');
});
test('원문 대조는 버전과 보존 기간을 바꾸지 않고 바뀐 본문에 새 문구를 쓸 수 있다',()=>{
  const {state,ctx,list,capture,set}=sample();
  set(list()[0],'원문 1');
  const stale=list()[0];capture('두 번째 요청');
  assert.equal(list()[0].text,undefined);
  assert.equal(list()[0].version,1);
  assert.throws(()=>set(stale,'늦음'),{code:'MAIL_CHANGED'});
  capture('원래 요청');
  assert.equal(list()[0].text,'원문 1');
  capture('두 번째 요청');set(list()[0],'원문 2');
  const saved=JSON.parse(JSON.stringify(state));
  assert.equal(notes.view(saved,ctx,at)[0].text,'원문 2');
  capture('원래 요청');assert.equal(list()[0].text,undefined);
  capture('두 번째 요청');assert.equal(list()[0].text,'원문 2');
  assert.equal(notes.view(state,ctx,at+30*86400000)[0].text,undefined);
});
test('본문이 없는 첫 저장 뒤 재시작, 잘린 원문과 제안 변경을 구분하고 기존 계정만 복원한다',()=>{
  const {state,ctx}=sample();
  delete state.report.items[0].editHash;delete state.work[0].editHash;
  const slot=notes.view(state,ctx,at)[0];
  notes.save(state,ctx,{...slot,text:'부분 저장'},at);
  const reload=JSON.parse(JSON.stringify(state));
  const read=()=>notes.view(reload,ctx,at)[0];
  const scan=(original,extra)=>notes.capture(reload,[{items:[{...state.work[0].source,subject:'첫 요청',original,...extra}]}]);
  scan('잘린 부분',{truncated:true});assert.equal(reload.edits[0].base,undefined);
  scan('첫 본문');
  assert.equal(read().text,'부분 저장');assert.equal(read().version,1);assert.equal(reload.edits[0].at,at);
  for(const prop of ['member','department','key']){
    const previous=reload[prop];reload[prop]='other';assert.equal(read().text,undefined);reload[prop]=previous;
  }
  ctx.items[0].suggestion='다른 문구';assert.equal(read().text,undefined);
  ctx.items[0].suggestion='기본';
  scan('다른 본문');assert.equal(read().text,undefined);scan('');assert.equal(read().text,undefined);
  scan('첫 본문');assert.equal(read().text,'부분 저장');
});
