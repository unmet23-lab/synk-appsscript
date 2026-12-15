'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {randomUUID,randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {createOfficeMail}=require('../src/office-mail.cjs');
const {createOfficeFeatures}=require('../src/office-features.cjs');
const {briefPlan,buildReport,latestSlot}=require('../src/office-mail-brief.cjs');
const {searchMailbox}=require('../src/office-mail-api.cjs');
const at=(d=14,h=12)=>+new Date(2026,11,d,h);
const msg=(folder,thread,subject,stamp=at(14,8),provider='gmail')=>({
  id:randomUUID(),provider,folder,thread,sourceId:randomUUID().replaceAll('-','').slice(0,12),
  date:new Date(stamp).toISOString(),subject,snippet:'',from:'고객 <buyer@example.test>',to:'sales@example.test'
});
const report=(rows,q='',error)=>buildReport(briefPlan(q,at()),[{provider:'gmail',folder:'inbox',items:rows,error}],at());
test('받은 메일의 짧은 답 뒤에 인용한 옛 질문을 요약으로 고르지 않는다',()=>{
  const summary=snippet=>report([{...msg('inbox','Q','Re: 케이크 주문 문의'),snippet}]).items[0].summary;
  const quoted='On Mon, 14 Dec 2026 16:57:41 +0000, Shop <b@example.test> wrote: > 케이크 주문 가능할까요?';
  assert.equal(summary('오후 세 시, 1호요. '+quoted),'오후 세 시, 1호요.');
  assert.equal(summary('내일 오전입니다. 2026년 12월 14일 (월) 오후 2:00, 공방 <b@example.test>님이 작성: > 언제 수령하실까요?'),'내일 오전입니다.');
  assert.equal(summary('오후 세 시요.\n> 이전 주문을 확인해 주세요.'),'오후 세 시요.');
  assert.equal(summary('안녕하세요,\n> 수령일이 언제인가요?\n내일 오전입니다.\n> 몇 호인가요?\n1호요.'),'안녕하세요,\n내일 오전입니다.\n1호요.');
  assert.equal(summary('수령일입니다.\nOn Monday, Shop wrote:\n> 어느 날인가요?\n다음 주입니다.'),'수령일입니다.\n다음 주입니다.');
  assert.equal(summary('첫 줄입니다. 2개 > 1개일 때 알려 주세요.'),'2개 > 1개일 때 알려 주세요.');
  assert.equal(summary('첫 줄입니다. On a card I wrote: 주문 가능할까요?'),'On a card I wrote: 주문 가능할까요?');
  assert.equal(summary(quoted),quoted);
});
test('PC 달력과 조회 범위, 지원하지 않는 조건 거절',()=>{
  const p=briefPlan('지난달 거래처별 문의 내용 정리해 줘',at());
  assert.deepEqual([p.after,p.before,p.grouped,p.mode],['2026-11-01','2026-12-01',true,'inquiries']);
  assert.equal(briefPlan('지난달',+new Date(2026,0,1)).after,'2025-12-01');
  assert.equal(briefPlan('견적을 보내고 아직 답변이 없는 업체 찾아줘',at()).mode,'quotes');
  for(const q of ['지난달 보낸 편지 지워줘','이번 달 빼고 문의','A사에서 받은 메일','읽지 않은 메일','긴급 메일 보내줘'])assert.throws(()=>briefPlan(q,at()),{code:'MAIL_QUERY'});
  for (const q of ['오늘 메일을 정리해 줘','긴급 메일을 보여줘','지난달 문의를 정리해 줘','지난달 거래처별 문의 내용을 묶어 줘','견적을 보내고 아직 답이 없는 업체를 찾아줘']) assert.doesNotThrow(()=>briefPlan(q,at()));
  assert.equal(latestSlot(at(14,8)),at(13,17));
  assert.equal(latestSlot(at(14,9)),at(14,9));
  assert.equal(latestSlot(at(14,17)),at(14,17));
});
test('같은 대화의 최신 방향만 추적하고 같은 제목과 다른 메일함은 분리한다',()=>{
  const rows=[msg('sent','1','견적서'),msg('inbox','1','Re: 견적서 확인했습니다',at(14,9)),
    {...msg('sent','2','견적서'),snippet:'견적서를 전달합니다.'},msg('inbox','2','견적서 문의',at(14,10),'outlook'),
    msg('inbox','3','가격 문의'),{...msg('sent','3','안내드립니다',at(14,10)),snippet:'가격은 10만원입니다.'},
    msg('inbox','4','계약 서명 오늘 오후 3시까지 부탁'),msg('inbox','5','(광고) 긴급 할인'),
    msg('inbox','6','뉴스레터'),msg('inbox','7','입금 완료')];
  const r=report([...rows,rows[0]]);
  assert.deepEqual([r.received,r.sent,r.items.length],[7,3,8]);
  assert.equal(r.items[0].status,'긴급');assert.match(r.items[0].deadline,/오늘 오후 3시까지/);
  assert.deepEqual(r.items.filter(i=>i.status==='참고').map(i=>i.category).sort(),['광고','뉴스레터']);
  assert.equal(r.items.find(i=>i.category==='결제').status,'확인');
  assert.equal(r.items.find(i=>i.id===rows[5].id).status,'처리');
  assert.deepEqual(report(rows,'미회신 견적').items.map(i=>i.id),[rows[2].id]);
  assert.equal(report(rows,'미회신 견적','MAIL_LIMIT').items[0].status,'판단 보류');
  assert.equal(report([msg('sent','','견적')]).items[0].status,'판단 보류');
  for(const same of [[msg('sent','1','견적'),msg('inbox','1','답변')],[msg('inbox','1','긴급 답변 부탁'),msg('sent','1','견적')]])
    assert.equal(report(same).items[0].status,'판단 보류');
});
test('같은 시각의 견적과 받은 메일은 수집 순서와 관계없이 견적 조회에서 보류한다',()=>{
  const rows=[msg('inbox','1','가격 문의'),msg('sent','1','견적서 전달')];
  const id=rows[1].id;
  for(const list of [rows,[...rows].reverse()])assert.deepEqual(report(list,'미회신 견적').items.map(i=>[i.id,i.status]),[[id,'판단 보류']]);
  assert.match(report([msg('inbox','1','긴급',at(13,9))],'어제 긴급 메일').items[0].reason,/“긴급”입니다/);
});
test('견적서를 전달한 답장과 일반적인 맺음말의 회신 상태를 나눈다',()=>{
  const rows=[msg('inbox','1','견적 요청드립니다'),{...msg('sent','1','Re: 견적 요청',at(14,9)),snippet:'안녕하세요. 문의 주신 품목의 견적서를 첨부해 보내드립니다. 감사합니다.'}];
  assert.equal(report(rows,'미회신 견적').items[0].status,'회신 대기');
  for(const snippet of ['안녕하세요. 요청하신 견적서를 첨부하였습니다. 감사합니다.','견적서 첨부하여 송부드립니다. 감사합니다.','견적서를 메일로 보내드립니다. 감사합니다.','문의해 주셔서 감사합니다. 견적서 보냈습니다.',
    '문의 주신 품목의 견적서를 첨부하였습니다. 감사합니다.','메일 잘 받았습니다. 견적서 첨부하였습니다.','문의 주신 견적서를 보냅니다.','문의 주신 제품의 견적서입니다.']){
    const reply={...rows[1],snippet};
    assert.equal(report([rows[0],reply],'미회신 견적').items[0].status,'회신 대기');
  }
  const greetings=[['',''],['문의 주신 ',''],['메일 잘 받았습니다. ',''],['',' 감사합니다.']];
  const deliveries=['문의 주신 품목의 견적서를 첨부하여 회신드립니다.','문의 주신 품목의 견적서를 첨부했으니 참고 바랍니다.'];
  for(const action of ['첨부','송부','전달','발송','보내']){
    const endings=action==='보내'?['드립니다','드렸습니다','니 참고 바랍니다','어 드립니다','겠습니다']:['드립니다','드렸습니다','합니다','했습니다','하였습니다','하오니','했으니','하여 회신드립니다'];
    for(const end of endings)deliveries.push('견적서를 '+action+end+'.');
  }
  for(const [prefix,suffix] of greetings)for(const phrase of deliveries){
    const snippet=prefix+phrase+suffix;
    assert.equal(report([rows[0],{...rows[1],snippet}],'미회신 견적').items[0]?.status,'회신 대기',snippet);
  }
  for(const action of ['첨부','송부','전달','발송'])for(const join of ['해','하여','해서',''])for(const end of ['드립니다','드리니','드렸습니다','드리오니']){
    const snippet='보내 주신 문의 확인했습니다. 문의 주신 견적서를 '+action+join+' '+end+'. 감사합니다.';
    assert.equal(report([rows[0],{...rows[1],snippet}],'미회신 견적').items[0]?.status,'회신 대기',snippet);
  }
  assert.equal(report([rows[0],{...rows[1],snippet:'문의 주신 견적서를 다시 드립니다.'}],'미회신 견적').items[0]?.status,'회신 대기');
  for(const [prefix,suffix] of greetings)for(const phrase of ['견적서 보내주셔서 감사합니다.','견적서 잘 받았습니다 감사드립니다','견적 문의에 답변 드립니다. 해당 품목은 취급하지 않습니다.','보내 주신 견적서 확인했습니다.','견적서 첨부해 주셔서 감사합니다.',
    '견적서 잘 전달받았습니다. 감사합니다.','견적서 첨부파일 확인했습니다.','견적서 발송이 어렵습니다.',
    '보내 주신 견적서 잘 전달받았습니다. 감사합니다.','견적서를 보내드리기 어렵습니다.','견적서를 보내드릴 수 없습니다.','견적서를 보내드리지 못했습니다.']){
    const reply={...rows[1],snippet:prefix+phrase+suffix};
    assert.deepEqual(report([rows[0],reply],'미회신 견적').items,[]);
    assert.equal(report([rows[0],reply]).items[0].status,'처리');
  }
  assert.equal(report([{...rows[1],subject:'확인',snippet:null}]).items[0].status,'판단 보류');
  assert.equal(report([{...rows[1],subject:'첨부',snippet:'첨부 자료 확인 부탁드립니다.'}],'회신 대기').items.length,1);
  for(const snippet of ['문의 주신 내용 답변드리오니 참고 바랍니다.','문의 주신 내용 답변드립니다. 추가 문의 사항은 연락 주세요.','문의 주신 내용 답변드립니다. 언제든지 연락 주시기 바랍니다.'])
    assert.equal(report([rows[0],{...rows[1],subject:'답장',snippet}]).items[0].status,'처리');
});
test('지난달 문의와 요약은 기한 경계와 보낸 답장을 구분한다',()=>{
  const rows=[msg('inbox','1','문의',at(0,23)),{...msg('sent','1','안내드립니다',at(0,23)+1000),snippet:'재고는 10개입니다.'},msg('inbox','2','문의',at(1,0))];
  rows[0].snippet='안녕하세요. 수량 확인 부탁드립니다.';
  const r=report(rows,'지난달 거래처별 문의 내용 정리해 줘');
  assert.equal(r.items.length,1);assert.equal(r.items[0].status,'처리');assert.equal(r.items[0].summary,'수량 확인 부탁드립니다.');
});
test('기간 밖 회신 상태를 단정하지 않고 문의에 대한 일반 답변은 회신 요청으로 세지 않는다',()=>{
  const inbound=msg('inbox','a','상품 문의',at(13,10));
  const outbound={...msg('sent','a','Re: 상품 문의',at(14,9)),snippet:'문의 주신 내용 답변드립니다. 재고는 100개입니다.'};
  const rows=[inbound,outbound,{...msg('sent','b','견적서',at(13,14)),snippet:'견적서입니다.'},msg('inbox','b','견적 받았습니다',at(14,9))];
  const past=report(rows,'어제 메일을 정리해 줘');
  assert.deepEqual(past.items.map(i=>i.status),['판단 보류','판단 보류']);
  assert.ok(past.items.every(i=>i.reason.includes('이후의 답장')&&!i.inquiry));
  assert.equal(report(rows,'회신 대기').items.length,0);
  assert.equal(report([inbound,{...outbound,snippet:'문의 주신 내용 답변드립니다. 참고 바랍니다.'}]).items[0].status,'처리');
  assert.equal(report([inbound,{...outbound,snippet:'선택한 색상을 알려 주세요.'}]).items[0].status,'회신 대기');
  assert.equal(report(rows).items.find(i=>i.id===outbound.id).status,'처리');
});

test('Gmail, Outlook 공급자 상세 조회에서 보고에만 대화와 수신자를 포함한다',async()=>{
  for(const provider of ['gmail','outlook'])for(const brief of [true,false]){
    const fetch=async(url,opts)=>{
      assert.equal(opts.method,'GET');const u=new URL(url);
      let data;
      if(provider==='outlook'){
        assert.equal(u.searchParams.get('$select').includes('conversationId'),brief);
        data={value:[{id:'abc',conversationId:'fed',sentDateTime:new Date(at()).toISOString(),toRecipients:[{emailAddress:{address:'r@example.test'}}]}]};
      }else if(u.searchParams.get('format')==='metadata'){
        assert.equal(u.searchParams.getAll('metadataHeaders').includes('To'),brief);
        data={id:'abc',payload:{headers:[{name:'To',value:'r@example.test'}]}};
      }else if(u.searchParams.get('format')==='full')data={id:'abc',internalDate:String(at()),threadId:'fed'};
      else data={messages:[{id:'abc'}]};
      return Response.json(data);
    };
    const res=await searchMailbox({provider,fetch,brief,access:'test',address:'from@example.test',plan:{terms:[],from:'',folder:'sent',attachment:'',after:'',before:''}});
    assert.equal(res.items[0].thread,brief?'fed':undefined);assert.equal(res.items[0].to,brief?'r@example.test':undefined);
  }
});

async function fixture(t){
  const userData=await fs.mkdtemp(path.join(os.tmpdir(),'brief-test-'));
  t.after(()=>fs.rm(userData,{recursive:true,force:true}));
  const a={synk_user_id:'brief_test_1',sessionGeneration:1},dept={name:'영업부',id:'dept01'};
  const state={user:a,ms:at(14,8),reads:0,opened:[],ready:[],drafts:0};
  const key=randomBytes(32);
  const secrets={available:()=>true,encrypt:v=>{
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    const body=Buffer.concat([cipher.update(v,'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),body]);
  },decrypt:b=>{
    const cipher=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
    cipher.setAuthTag(b.subarray(12,28));
    return Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString('utf8');
  }};
  const mail=createOfficeMail({userData,secrets,current:()=>state.user,authorized:async()=>true,openExternal:url=>state.opened.push(url),
    clients:async()=>({gmail:{id:'app'},outlook:{id:'app2'}}),
    authorize:async({provider})=>({subject:'fixture',address:provider+'@example.test',refreshToken:'test',scope:'test'}),
    refresh:async()=>({access:'test',refreshToken:'test',scope:'test'}),
    // 이 모의 검색은 기존 미리보기 저장 형식과의 호환을 시험한다.
    readOriginals:async()=>{},
    search:async({brief,plan,provider})=>{
      assert.ok(brief);state.reads++;
      if(state.wait)await state.wait;
      if(state.fail===provider || state.fail==='all')throw Error('network');
      const urgent={...msg('inbox','a','긴급 계약 문의',at(14,7),provider),sourceId:'1234',snippet:'보고서에만 남기는 문장입니다.'};
      const notice={...msg('inbox','b','결제 완료',at(14,7),provider),from:'no-reply@example.test'};
      return {items:plan.folder==='sent'?[]:[urgent,notice],more:false};
    }});
  const base={feature:'auto-reply',departmentId:dept.id};
  const app=()=>createOfficeFeatures({userData,now:()=>state.ms,departments:async()=>[dept],isCurrent:b=>b===state.user,
    mailBrief:async account=>({...await mail.briefScope(account),secrets:state.box||secrets,ready:partial=>state.ready.push(partial)}),
    replyTurn:async()=>{state.drafts++;return {reply:'확인 후 안내해 드리겠습니다.'};}});
  let features=app();
  const act=(action='mail-brief',args={})=>features.act(a,{...base,action,args});
  const view=async()=> (await features.snapshot(a,base)).brief;
  const tick=()=>features.tick(a);
  assert.ok((await mail.connect(a,'gmail')).ok);
  return {state,dept,mail,a,act,view,tick,secrets,restart:()=>{features=app();},userData};
}
test('보고, 원문, 초안, 재시작, 중복 방지와 저장 기록 지우기',async t=>{
  const {state,act,view,restart,userData}=await fixture(t);
  assert.equal((await act('mail-brief',{query:'일부 업체만'})).code,'MAIL_QUERY');assert.equal(state.reads,0);
  assert.deepEqual(await act(),{ok:true,total:2,urgent:1,replies:0,partial:false});
  restart();
  const b=await view();assert.equal(b.on,false);
  const [r,n]=b.report.items;assert.equal(r.canDraft,true);assert.equal(n.canDraft,false);
  assert.ok(!JSON.stringify(b).includes('sourceId'));
  assert.doesNotMatch(await fs.readFile(path.join(userData,'Office','brief_test_1','features','auto-reply','dept01','list.json'),'utf8'),/보고서에만/);
  assert.ok((await act('mail-brief-open',{id:r.id})).ok);assert.match(state.opened[0],/^https:\/\/mail.google.com\//);
  assert.equal((await act('mail-brief-open',{id:r.id,url:'https://example.test'})).code,'VALUE');
  assert.equal((await act('mail-brief-draft',{id:n.id})).ok,false);
  assert.equal((await act('mail-brief-draft',{id:r.id})).draft.status,'pending');
  assert.equal((await act('mail-brief-draft',{id:r.id})).code,'DUPLICATE');assert.equal(state.drafts,1);
  assert.equal((await view()).report.items[0].canDraft,false);
  assert.ok((await act('mail-brief-clear')).ok);assert.equal((await view()).report,null);
  assert.equal((await act('mail-brief-open',{id:r.id})).code,'MAIL_NOT_FOUND');
});
test('봉인이 불가능하거나 깨지면 보고 없이 멈추고 일반 답장 설정은 유지한다',async t=>{
  const {state,act,view,userData,secrets}=await fixture(t);
  state.box={...secrets,available:()=>false};
  assert.equal((await act()).code,'MAIL_STORAGE');
  state.box=secrets;
  assert.ok((await act()).ok);
  const bytes=Buffer.from(JSON.parse(await fs.readFile(path.join(userData,'Office','brief_test_1','features','auto-reply','dept01','list.json'),'utf8')).brief,'base64');
  assert.doesNotMatch(bytes.toString(),/보고서에만/);
  assert.match(secrets.decrypt(bytes),/보고서에만/);
  state.box={...secrets,decrypt(){throw Error('broken');}};
  assert.equal((await view()).error,'MAIL_STORAGE');assert.equal((await view()).report,null);
  assert.equal((await act()).code,'MAIL_STORAGE');
  assert.ok((await act('mail-brief-clear')).ok);
});

test('예약 동의 전에는 읽지 않는다. 9시와 17시 각 한 번만 돌고 연결 변경과 해제를 따른다',async t=>{
  const {state,act,view,tick,restart,mail,a}=await fixture(t);
  await tick();assert.equal(state.reads,0);
  assert.ok((await act('mail-brief-schedule',{on:true})).ok);
  await tick();assert.equal(state.reads,0);
  state.ms=at(14,9);await Promise.all([tick(),tick()]);restart();await tick();assert.equal(state.reads,2);
  state.ms=at(14,17);await tick();assert.deepEqual(state.ready,[false,false]);
  await mail.disconnect(a,'gmail');assert.equal((await view()).report,null);
  await mail.connect(a,'gmail');state.ms=at(15,9);await tick();assert.equal(state.reads,4);
  assert.equal((await view()).on,false);
});
test('일부 계정 실패와 전체 실패를 구별한다. 전체 실패는 직전 보고를 덮지 않는다',async t=>{
  const {state,mail,a,act,view}=await fixture(t);
  await mail.connect(a,'outlook');state.fail='outlook';
  assert.equal((await act()).partial,true);const b=await view();
  assert.equal(b.report.items.length,2);assert.match(b.report.issues[0],/Outlook/);
  state.fail='all';assert.equal((await act()).code,'MAIL_NETWORK');
  const next=await view();assert.equal(next.error,'MAIL_NETWORK');assert.deepEqual(next.report,b.report);
});
test('부서 금지, 개인 칸, 조회 도중 연결 변경과 로그인 변경을 막는다',async t=>{
  const {state,mail,a,act,view,dept}=await fixture(t);
  dept.prohibitions=['금지: auto-reply/mail-brief'];assert.equal((await act()).code,'NOT_ALLOWED');
  dept.prohibitions=[];dept.compartment='personal';assert.equal(await view(),undefined);
  dept.compartment='company';assert.equal(state.reads,0);
  let release;state.wait=new Promise(r=>{release=r;});
  const p=act();while(!state.reads)await new Promise(r=>setTimeout(r,5));
  assert.equal((await act()).code,'BUSY');await mail.disconnect(a,'gmail');release();
  assert.equal((await p).ok,false);assert.equal((await view()).report,null);
  state.user=null;assert.equal((await act()).code,'NOT_ALLOWED');
});
test('메일 보고 다리는 정해진 행동과 인자만 받아서 전달한다',async()=>{
  const vm=require('node:vm'),calls=[],exposed=[];
  vm.runInNewContext(await fs.readFile(path.resolve(__dirname,'../src/preload.cjs'),'utf8'),{process:{argv:[]},
    require:()=>({contextBridge:{exposeInMainWorld:(n,v)=>exposed.push(v)},webUtils:{},
      ipcRenderer:{invoke:async(...a)=>{calls.push(a);return {ok:true};},send(){},on(){},removeListener(){}}})});
  const go=async(action,args)=>{
    const n=calls.length;
    await exposed[0].office.featureAction('auto-reply','dops01',action,args);
    return calls.length>n;
  };
  const id=randomUUID();
  const task=id.slice(0,14)+'8'+id.slice(15,19)+'a'+id.slice(20);
  for(const action of ['mail-brief-done','mail-brief-reopen','mail-brief-open'])assert.ok(await go(action,{id:task}),action);
  for(const [action,args] of [['mail-brief',{}],['mail-brief',{query:'오늘 메일'}],['mail-brief-schedule',{on:true}],
    ['mail-brief-draft',{id}],['mail-brief-open',{id}],['mail-brief-done',{id}],['mail-brief-reopen',{id}],['mail-brief-clear',{}]]) assert.ok(await go(action,args),action);
  for(const [action,args] of [['mail-brief',{query:undefined}],['mail-brief',{query:5}],['mail-brief',{query:'a'.repeat(121)}],['mail-brief-schedule',{on:1}],
    ['mail-brief-draft',{id,to:'user@example.test'}],['mail-brief-open',{url:'https://example.test'}],['mail-brief-send',{id}],
    ['mail-brief-clear',{on:true}]])assert.equal(await go(action,args),false,action);
});
test('예약 조회 실패는 재시도하고 끄면 멈춘다',async t=>{
  const {state,act,tick,view}=await fixture(t);
  await act('mail-brief-schedule',{on:true});
  state.fail='all';state.ms=at(14,9);await tick();
  assert.equal((await view()).error,'MAIL_NETWORK');
  assert.deepEqual(state.ready,[]);
  state.fail=null;state.ms+=14*60_000;await tick();assert.equal(state.reads,2);
  state.ms+=60_000;await tick();assert.equal(state.reads,4);
  assert.deepEqual(state.ready,[false]);
  await act('mail-brief-schedule',{on:false});
  state.ms=at(14,18);await tick();assert.equal(state.reads,4);
});
