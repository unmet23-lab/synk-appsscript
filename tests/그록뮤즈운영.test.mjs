import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {noticeUrl,noticeEvidence,extract} from '../tools/그록마케팅/공고원문.mjs';
import {sanitize,inspect,compose,checkSource,validateBatch} from '../tools/그록마케팅/웹봇검증.mjs';
import {recoverDay,connect} from '../tools/그록마케팅/웹봇연결.mjs';
import {eventTime,record,feedback} from '../tools/그록마케팅/성과.mjs';
import {DAY,key,publicUrl} from '../tools/그록마케팅/선별.mjs';
import {category,offset,handoff} from '../tools/그록마케팅/인계자료.mjs';
import {tracking,decide,observation} from '../tools/그록마케팅/재평가.mjs';
import {socialSignals,approvalAge,followupCounts,signals,channelReport} from '../tools/그록마케팅/채널점검.mjs';
import {personalCheck,calendarRisk,privateLines,privateFallback} from '../tools/그록마케팅/개인점검.mjs';
import {runPrototype,prototype} from '../tools/그록마케팅/실험.mjs';
import {proposal,opinion,privatePrompt} from '../tools/그록마케팅/역할호출.mjs';
import {verifiedComplaints,market,trends,complaint} from '../tools/그록마케팅/동향.mjs';
import {charges,expirations,subscriptionView} from '../tools/그록마케팅/구독점검.mjs';
import {pipeline,appendOutcome,recordTime} from '../tools/그록마케팅/기회분석.mjs';
import {assess,evaluatePair} from '../tools/그록마케팅/제안점검.mjs';
import {daily,recordOutcome,reportUsage} from '../tools/그록마케팅/업무분담.mjs';
import morning from '../tools/그록마케팅/아침요약.cjs';

const day='2026-12-16',start=Date.parse(day+'T12:30:00+09:00'),end=start+2*DAY,hour=3600000;
const tmp=t=>{
  const repo=fs.mkdtempSync(path.join(os.tmpdir(),'synk-marketing-'));
  t.after(()=>fs.rmSync(repo,{recursive:true,force:true}));
  const root=path.join(repo,'web'),dir=path.join(repo,'private');
  fs.mkdirSync(root);fs.mkdirSync(dir);return {repo,root,dir,day};
};
const save=(f,s)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s);};
const write=(f,x)=>save(f,JSON.stringify(x));
const get=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const url='https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?bidPbancNo=R26BK00000001&bidPbancOrd=000&fileType=&fileSeq=2&prcmBsneSeCd=03';
const item={org:'가상기관',route:'form',product:'ACADEMY',channel:'공식 게시판',date:day,deadline:'2026-12-29',evidence:'가상기관의 공개 교육 강사 모집 공고',idea:'직접 체험 수업',signal:'강사 모집 중',url};
const card=sanitize(item,'lead',day);
const doc=async()=>({됨:true,끝주소:url,몸:Buffer.from('test')});

test('공고 첨부는 정해진 나라장터 주소와 수치만 받고 다운로드를 연락처로 쓰지 않는다',async()=>{
  assert.equal(publicUrl(url),url);
  for(const u of [url+'&x=1',url+'&fileSeq=2',url.replace('fileSeq=2','fileSeq=x'),url.replace('https','http'),
    url.replace('www.g2b.go.kr','example.org'),url.replace('downloadFile','other'),url+'#fragment'])assert.equal(noticeUrl(u),'');
  const x=await noticeEvidence(card,doc,()=>item.evidence+' 2026. 12. 29. 방문 접수 전자입찰');
  assert.equal(x.status,'근거 일치');assert.ok(x.watch&&x.bid&&x.dateMentioned&&x.deskReview);
  const r=await compose([x],{day,rank:()=>assert.fail(),write:()=>assert.fail()});assert.equal(r.drafts.length,0);
  assert.equal((await noticeEvidence(card,doc,()=>item.evidence.replace('모집','해촉'))).status,'인용 불일치');
  assert.equal((await noticeEvidence({...card,org:'다른기관'},doc,()=>item.evidence)).status,'발주처 대조 필요');
  assert.equal((await noticeEvidence(card,async()=>({...await doc(),잘림:true}),()=>item.evidence)).status,'원문 미확인');
  assert.equal((await inspect(card,'2027-01-01',()=>assert.fail())).status,'기한 지남');
});
test('공고 워드 문서는 본문만 읽고 외부 참조와 다른 파일을 열지 않는다',async t=>{
  const r=spawnSync(process.env.SYNK_PYTHON||(process.platform==='win32'?'python':'python3'),['-I','-c',
    'import sys,io,zipfile\nb=io.BytesIO()\nwith zipfile.ZipFile(b,"w") as z:\n z.writestr("word/document.xml",\'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>check</w:t></w:r></w:p></w:document>\')\n z.writestr("word/header.xml","private")\nsys.stdout.buffer.write(b.getvalue())']);
  if(r.error?.code==='ENOENT'){t.skip('Python 필요');return;}
  assert.equal(r.status,0);
  assert.equal((await extract(r.stdout)).trim(),'check');
  assert.equal(await extract(Buffer.from('PKnot-a-docx')),'');
});
test('다시 읽을 수 없는 자료만 한 번 재시도한다. 표기 수정은 자격 기준을 바꾸지 않는다',async()=>{
  const {corrected,cards,reasons}=validateBatch([{...item,date:'2026. 12. 16.'},{...item,deadline:'2026-02-30'},{...item,url:'file:///private'}],'lead',day);
  assert.equal(corrected,1);assert.equal(cards.length,1);assert.equal(reasons['날짜 조건'],1);assert.equal(reasons['공개 원문 주소 조건'],1);
  let n=0;
  const c={...card,url:'https://example.org/test',route:'info'};
  const r=await checkSource(c,day,async u=>++n===1?null:{됨:true,끝주소:u,형식:'text/html',글:item.evidence});
  assert.equal(n,2);assert.equal(r.status,'근거 일치');assert.equal(r.retried,true);
});
test('완료한 웹봇 자료의 복구는 원본 날짜와 기존 초안을 지키고 재시도해도 한 번만 센다',async t=>{
  const x=tmp(t),f=path.join(x.root,day,'결과.json');
  const before={run:'daily',day,done:true,checkedAt:'original',cards:[],received:{lead:1},invalid:{lead:1},top:[],drafts:[],issues:[]};
  before.checks={lead:{reasons:{'날짜 조건':1},corrected:0}};
  write(f,before);
  const u='https://example.org/notice',sample={...item,url:u,route:'info'};
  const reports={lead:{schema:'synk-brief-v1',day,run:'daily',desk:'lead',items:[sample]}};
  const opts={...x,reports,planIndex:{entries:[],missing:[]},now:start,read:async()=>({됨:true,끝주소:u,형식:'text/html',글:item.evidence})};
  assert.equal((await recoverDay(opts)).length,1);assert.equal((await recoverDay(opts)).length,0);
  assert.equal(get(f).checkedAt,'original');assert.equal(get(f).cards[0].watch,true);assert.equal(get(f).drafts.length,0);
  assert.deepEqual(get(f).checks.lead.reasons,{});
  const old=get(f);old.checks=before.checks;write(f,old);
  assert.equal(pipeline(x).today.검증보류,0);assert.equal(pipeline(x).today.복구,1);
});

const id='a'.repeat(16);
const event=(stage,ms)=>({id,stage,at:new Date(ms+9*hour).toISOString().slice(0,10),time:new Date(ms).toISOString()});
test('시작 47시간 뒤 제출해도 제출 이후 48시간을 온전히 관찰한다. 중복 제출로 연장하지 않는다',()=>{
  const trial={id,start,end,research:false},sent=end-hour,due=sent+48*hour;
  const events=[event('제출',sent),event('제출',sent+hour)];
  assert.equal(observation(trial,events,due).end,due);
  assert.equal(decide(trial,events,[],end),null);
  assert.equal(decide(trial,events,[],due-1),null);
  assert.equal(decide(trial,events,[],due).판정,'중단');
  assert.equal(decide(trial,[...events,event('회신',due)],[],due).판정,'후속 검토');
  assert.equal(decide(trial,[...events,event('회신',due+1)],[],due+1).판정,'중단');
  assert.equal(decide(trial,[...events,event('거절',due-100),event('회신',due)],[],due).판정,'중단');
  assert.equal(decide(trial,[{id,at:day,stage:'제출'}],[],due).판정,'판단 보류');
});
test('보류한 날 뒤에 실물이 제출되면 다시 관찰하고 일일 조사 외 제출도 한 번만 센다',t=>{
  const x=tmp(t),f=path.join(x.dir,'실험기록.json');
  write(f,[{day,id,start,end,research:false}]);
  const run=now=>{const v=tracking({...x,ranked:[],day:event('제출',now).at,category,index:()=>null,now});v.commit(null,save);return v;};
  assert.equal(run(end).done[0].판정,'판단 보류');
  const time=end+hour;
  save(path.join(x.root,'확인기록.jsonl'),[event('제출',time),{...event('제출',time),id:'b'.repeat(16)}].map(x=>JSON.stringify(x)).join('\n'));
  assert.equal(run(time).waiting.length,2);assert.equal(run(time).done.length,0);assert.equal(get(f).length,2);
  assert.equal(run(time+48*hour).done.length,2);
});

test('점검이 며칠 밀려도 도입일부터 기한이 된 실제 제출을 첫 복구일에 한 번 판정한다',t=>{
  const x=tmp(t),sent=start-2*DAY+hour,due=sent+2*DAY,back=sent+3*DAY+hour;
  save(path.join(x.root,'확인기록.jsonl'),[event('제출',sent),event('회신',due-1)].map(e=>JSON.stringify(e)).join('\n'));
  const run=now=>{const v=tracking({...x,ranked:[],day:event('제출',now).at,category,index:()=>null,now});v.commit(null,save);return v;};
  assert.deepEqual(run(back).done.map(x=>x.판정),['후속 검토']);
  assert.equal(run(back+DAY).done.length,0);
});

test('자체 답글, 삭제, 이미 응답, DM, 중복 댓글과 민감 정보는 개인 식별 없이 구분한다',()=>{
  const row=(id,text,opts={})=>({id,text,platform:'instagram',status:'open',createdAt:start,author:'이름정보',...opts});
  const data=socialSignals([row('a','이용 요금은 얼마인가요?'),row('a','가격'),row('b','견적 부탁합니다',{alreadyAnswered:true}),
    row('c','how to use?'),row('d','이중 결제, 환불 비용'),row('e','不明',{autoTriage:{state:'needs_human',category:'content_error'}}),
    row('f','가격',{isOwnComment:true}),row('g','견적',{deleted:true}),row('h','비용',{autoTriage:{state:'dm_owned'}}),
    row('i','도입',{createdAt:start-7*DAY}),row('j','견적',{autoTriage:{category:'personal_sensitive'}}),
    row('k','үнэ хэд вэ?'),row('l','제목',{platform:'youtube'})],start);
  assert.equal(data.수집댓글,6);assert.equal(data.구매질문,3);assert.equal(data.미처리질문,2);
  assert.equal(data.유형.사용법,1);assert.equal(data.미처리주의,2);assert.equal(data.사람확인,1);
  assert.doesNotMatch(channelReport({댓글7일:data}),/이름정보|үнэ|견적 부탁/);
  assert.equal(socialSignals(null,start),null);
});
test('승인 지연은 실제 승인함의 대기 상태와 보낸 시각만 보고 잘못된 시각은 미확인이다',()=>{
  const x={kind:'inquiry-reply',status:'pending',sentAt:start-DAY,displayText:'개인정보'};
  assert.deepEqual(approvalAge({one:x,two:{...x,sentAt:undefined},three:{...x,status:'sent'},four:{...x,kind:'other'}},start),
    {대기:2,하루경과:1,최장시간:24,시각미확인:1});
  assert.equal(approvalAge(null,start),null);
});
test('점검 카드는 승인 대기 건수와 가장 긴 시간에서 빼되 표시가 없거나 거짓인 실제 문의는 남긴다',()=>{
  const x={kind:'inquiry-reply',status:'pending',sentAt:start-55*3600000,meta:{test:true}};
  assert.deepEqual(approvalAge({x},start),{대기:0,하루경과:0,최장시간:null,시각미확인:0});
  const old={...x,sentAt:start-DAY,meta:undefined},real={...x,sentAt:start-3600000,meta:{test:false}};
  assert.deepEqual(approvalAge({x,old,real,broken:{...x,sentAt:undefined}},start),{대기:2,하루경과:1,최장시간:24,시각미확인:0});
  assert.equal(x.status,'pending');
});
test('발송 원장과 일치하는 견적만 후속으로 세고 사전예약 또는 상담 완료 건과 분리한다',()=>{
  const a={id:'a',status:'replied',classification:{category:'inquiry'},salesPurpose:{decision:'product',eligible:true},createdAt:start-8*DAY};
  const cards={a:{state:'sent',rowIds:['a'],quote:{},sentQuoteBody:'private',sendRowId:'a',sentAt:start-3*DAY}};
  const sent=new Map([['a',{at:start-3*DAY}]]);
  const x=followupCounts([a,{...a,id:'b',salesOutcome:{consultation:offset(day,4)}},
    {...a,id:'c',status:'open',registration:{waitlistOnly:true}},{...a,id:'d',salesOutcome:{contract:day}}],sent,cards,start);
  assert.equal(x.견적후확인,1);assert.equal(x.상담후확인,1);assert.equal(x.답장하루경과,0);
  assert.equal(followupCounts([a],new Map(),cards,start).발송확인견적,0);
  assert.equal(followupCounts([a],sent,null,start).견적후확인,null);
  const issued={...cards.a,sentRecordAt:new Date(start-3*DAY).toISOString(),sentAt:start-DAY};
  const earlier={...cards.a,sentAt:start-4*DAY},unknown={...cards.a,sentAt:'누락'};
  assert.equal(followupCounts([a],sent,{issued,earlier,unknown},start).견적후확인,1);
  assert.equal(followupCounts([a],sent,{earlier,issued,unknown},start).발송확인견적,1);
  assert.equal(followupCounts([a],sent,{ordinary:{...cards.a,sentRecordAt:start-3*DAY+500}},start).견적후확인,0);
  assert.equal(followupCounts([a],sent,{other:{...cards.a,state:'pending',status:'sent'}},start).발송확인견적,0);
});
test('댓글 수신함이 비어 있으면 0, 읽지 못하면 미확인이며 조회만 한다',async t=>{
  const {dir}=tmp(t),read=[];
  const client={get(p){read.push(p);if(p.endsWith('inquiries'))return {items:[]};if(p.endsWith('inquiry-meta'))return {byId:{}};return {inbox:[]};}};
  const x=await signals(start,{client,local:dir});assert.equal(x.댓글7일.구매질문,0);assert.equal(x.공식문의60일.접수,0);
  assert.deepEqual(read.filter(p=>p!=='/api/social/workspace'),['/api/website-inquiries','/api/crm/inquiry-meta']);
  assert.equal(read.filter(p=>p==='/api/social/workspace').length,1);
  const y=await signals(start,{client:{get(){throw Error('private');}},local:dir});
  assert.equal(y.댓글7일,null);assert.doesNotMatch(JSON.stringify(y),/private/);
});
test('댓글이 응답하기 전에도 문의를 조회하며 한쪽 장애가 다른 쪽과 승인 집계를 막지 않는다',async t=>{
  const {dir}=tmp(t),file=path.join(dir,'synk','telegram-actions','state.json');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  save(file,'\uFEFF'+JSON.stringify({items:{one:{kind:'inquiry-reply',status:'pending',sentAt:start-DAY}}}));
  for(const failed of ['inbox','comments']){
    let release,both=false;
    const client={async get(p){
      if(p.endsWith('workspace')){
        await new Promise(resolve=>{release=resolve;});
        if(failed==='comments')throw Error('private');
        return {inbox:[]};
      }
      if(p.endsWith('inquiries')){
        both=!!release;
        release?.();
        if(failed==='inbox')throw Error('private');
        return {items:[]};
      }
      return {byId:{}};
    }};
    const x=await signals(start,{client,local:dir});
    assert.equal(both,true);
    assert.equal(x.승인.하루경과,1);
    assert.equal(x.공식문의60일===null,failed==='inbox');
    assert.equal(x.댓글7일===null,failed==='comments');
    assert.doesNotMatch(JSON.stringify(x),/private/);
  }
});
test('남은 일정에서 겹침과 15분 미만 간격을 나누고 과거 초안을 미회신으로 간주하지 않는다',t=>{
  const {dir}=tmp(t);
  assert.deepEqual(calendarRisk([[100,200],[1400,1450],[1430,1440],[1460,1500],[1515,1560]],600),{겹침:1,준비부족:1});
  assert.deepEqual(calendarRisk([[10,200],[20,30],[40,60],[200,230]]),{겹침:2,준비부족:1});
  assert.throws(()=>calendarRisk([[1,200,'제목']]));assert.throws(()=>calendarRisk([[30,30]]));
  const d=offset(day,2),f=path.join(dir,d+'.md');
  save(f,'# 메일 요약 '+d+'\n### 답장 초안\n#### 1. 비공개\n- 제목: 시험');
  fs.utimesSync(f,new Date(start-2*DAY),new Date(start-2*DAY));
  const x=personalCheck(dir,day,{today:0,tomorrow:2},{busy:[[1701,1714],[1716,1732]]},start);
  assert.equal(x.이전초안,1);assert.equal(x.답장지연,null);assert.equal(x.일정점검.준비부족,1);
  assert.doesNotMatch(privatePrompt(x),/비공개|시험|1701|1732/);assert.match(privateLines(x).join(''),/이미 회신/);
  assert.match(privateFallback({...x,답장지연:2}),/기다린 답장/);
  assert.throws(()=>personalCheck(dir,day,{}, {title:'private'},start));
  for(const n of [0,1])assert.deepEqual(personalCheck(dir,day,{today:n,tomorrow:0},{},start).일정점검,{겹침:0,준비부족:0});
  assert.equal(personalCheck(dir,day,{today:1,tomorrow:1},{},start).일정점검,null);
  assert.equal(personalCheck(dir,day,{today:NaN,tomorrow:0},{},start).일정점검,null);
  assert.throws(()=>personalCheck(dir,day,{today:NaN,tomorrow:0},{busy:[[5,6,'원문']]}));
});
test('미리 정한 세 시제품만 격리 실행하고 예상 절약과 실제 측정을 섞지 않는다',()=>{
  assert.equal(runPrototype('의뢰 정리표').실행결과.중복제외,2);
  assert.deepEqual(runPrototype('견적 준비표').실행결과.추가확인,['희망일','사용처']);
  assert.equal(runPrototype('작업량 계산기').실행결과.가정한차이분,33);
  assert.throws(()=>runPrototype('도구; 실행'));assert.throws(()=>prototype('견적 준비표',[0,1,1,2]));
});
const request={계산:'후보 중복',도구:'의뢰 정리표',판단:'내부에 자료가 필요합니다.',고객:'도입 장벽',경쟁사:'무료 경쟁',투자자:'단가 문제',
  실패대책:'확인 기준 수정',일반안:'기본 안내',실험안:'가상 의뢰를 직접 분류하는 도구 시연',비교:'확인된 근거로 비교'};
test('그록이 반론과 실험안을 만들고 뮤즈가 검토해도 중복안은 보류한다',()=>{
  const data={후보:[],실험대상:{제품:'SOLIO'},승인:{대기:1},댓글7일:{미처리질문:1}};
  const r=proposal(request,data);assert.equal(r.critique.경쟁사,request.경쟁사);
  assert.throws(()=>proposal({...request,일반안:'접속 https://example.org'},data));
  const c={data,index:{entries:[{name:'LAB',line:3,urls:[],tokens:new Set(),text:'가상의뢰를직접분류하는도구시연'}],missing:[]}};
  const a=assess(c,r,'승인함을 확인하세요.\n검토 | 사실에 맞습니다.\n자료가 적습니다.');
  assert.equal(a.local,'보류');assert.equal(a.verdict,'보류');assert.deepEqual(a.missed,['질문']);
  assert.equal(opinion('등록 완료'),null);
  assert.equal(proposal(request,{후보:[]}).idea,null);
});

const discussion={url:'https://community.make.com/t/example/12345',evidence:'I am unable to export items all at once'};
const page=async u=>({됨:true,끝주소:u,글:'<p>'+discussion.evidence+'</p>',형식:'text/html'});
test('경쟁 제품 불편은 원문과 일치하는 공개 스레드만 세고 같은 인용과 답글은 한 번만 센다',async t=>{
  const x=tmp(t);
  const second={...discussion,url:discussion.url+'6'};
  const rows=await verifiedComplaints([discussion,second],page);
  assert.equal(rows.length,1);assert.equal(rows[0].topic,'내보내기');
  assert.equal(complaint({...discussion,url:'https://example.org/forum/1234'}),null);
  assert.equal(complaint({...discussion,evidence:'I want to learn how to export a file'}),null);
  assert.equal(complaint({...discussion,evidence:'remove duplicates before transferring records'}).negative,false);
  assert.deepEqual(await verifiedComplaints([discussion],async()=>page('https://example.org/other')),[]);
  assert.deepEqual(await verifiedComplaints([discussion],async u=>({...await page(u),글:'다름'})),[]);
  const d=offset(day,8);
  for(const a of [d,day])write(path.join(x.dir,'경쟁제품',a+'.json'),{day:a,complete:true,rows});
  const r=trends(x);assert.equal(r.summary.불편별[0].출처30일,1);
  assert.equal(r.summary.불편별[0].최근7일,0);assert.equal(r.summary.불편별[0].직전7일,1);
  assert.doesNotMatch(JSON.stringify(r),/unable to export/);
});
test('시장 조사 봇의 확인된 원문이 있으면 추가 검색하지 않고 없을 때 한 번만 한다',async t=>{
  const x=tmp(t),web=path.join(x.root,day,'결과.json');let n=0;
  const find=async()=>{n++;return [discussion];};
  write(web,{run:'daily',day,received:{market:1},cards:[{desk:'market',status:'원문 미확인',...discussion}]});
  await market({...x,find,read:page,save});await market({...x,find,read:page,save});assert.equal(n,1);
  const d=offset(day,1);
  write(path.join(x.root,d,'결과.json'),{run:'daily',day:d,received:{market:1},cards:[{desk:'market',status:'근거 일치',...discussion}]});
  const z=await market({...x,day:d,find,read:page,save});assert.equal(z.rows.length,1);assert.equal(z.extra,false);assert.equal(n,1);
});
test('주간 기록은 봇별 첫 출처와 연결된 문의만 세며 같은 출처는 공통으로 둔다',t=>{
  const x=tmp(t),url='https://example.org/offer',a=key(url),other='https://example.org/other',b=key(other);
  const job='pulse-briefs-grok';
  const saveServer=(date,urls)=>write(path.join(x.repo,'.tmp','레이더',date,'서버_'+job+'-one.json'),
    {job,finder:'muse',schema:'synk-collect-radar/v1',answer:{cards:urls.map(url=>({url,title:'외주 공고'}))}});
  saveServer(offset(day,1),[other]);saveServer(day,[url,other]);
  write(path.join(x.root,day,'결과.json'),{run:'daily',day,received:{lead:3},invalid:{lead:1},cards:[
    {desk:'lead',id:a,url,status:'근거 일치'},{status:'원문 미확인'}]});
  const p=pipeline(x);
  assert.equal(p.failures['입력 제외'],1);assert.equal(p.failures['원문 접근 불가'],1);
  assert.equal(p.weeks[0].담당.공통.기회,1);assert.equal(p.weeks[0].담당.뮤즈.기회,1);
  assert.equal(p.weeks[0].담당.그록.기회,0);assert.equal(p.weeks[0].담당.그록.절약초,null);
  appendOutcome(x.dir,day,b,'문의',p,start);
  assert.throws(()=>appendOutcome(x.dir,day,id,'계약',p,start));
  const e=JSON.parse(fs.readFileSync(path.join(x.dir,'확인기록.jsonl'),'utf8'));
  const r=pipeline({...x,events:[e,e,{...e,id,stage:'계약'}]});
  assert.equal(r.weeks[0].담당.뮤즈.문의,1);assert.equal(r.weeks[0].담당.뮤즈.계약,0);assert.equal(r.foreign.유형.해외영상.최근7일,2);
  const file=path.join(x.root,day,'결과.json'),web=get(file);
  web.cards.push({desk:'lead',id:b,url:other,status:'근거 일치',product:'SOLIO',idea:'자료 배포'});web.drafts=[];
  write(file,web);
  const after=pipeline(x);
  assert.ok(!after.tracking.some(i=>i.id===b));assert.equal(after.sources.get(b).owner,'뮤즈');
  recordOutcome(x,b,'제출',start-DAY);
  assert.deepEqual(feedback(x.dir,day).map(e=>[e.stage,e.at]),[['문의',day],['제출',offset(day,1)]]);
  assert.throws(()=>recordOutcome(x,b,'제출',start-2*DAY),/후보없음/);
  assert.deepEqual(feedback(x.root,day),[]);
  assert.equal(handoff(x.root,day,new Set(),null,x.dir).ranked[0].row.상태,'문의');
  assert.throws(()=>recordTime(x.dir,'2026-02-31','그록','20','10',save));
  assert.throws(()=>recordTime(x.dir,day,'그록','1x','10',save));
  recordTime(x.dir,'2020-01-02','그록','90','120',save);
  assert.equal(pipeline({...x,day:'2020-01-02'}).weeks[0].담당.그록.절약초,-30);
});
const emptyWindow={reason:'server_sent_no_usage',allowance:null};
const power=(pct=5)=>({reason:null,allowance:{tier:'Muse Code Power Usage',window:{usedPercent:0},weekly:{usedPercent:pct}}});
const confirmed='| Muse Code(Meta) Power Usage 구독 | **2026-12-22 만료** 확인 |';
test('새 구간만 회사와 개인 보고별로 한 번씩 고정 문구를 쓰고 한도를 다시 조회한다',t=>{
  const x=tmp(t),book=path.join(x.repo,'book');
  save(book,confirmed);
  for(const dir of [x.root,x.dir]){
    const calls=[],values=[emptyWindow,power(),emptyWindow,power(100)];
    const run=()=>reportUsage(dir,day,{book,now:()=>start,read:()=>values.shift(),probe:s=>calls.push(s)});
    assert.deepEqual(run(),{window:0,weekly:5,available:true});
    assert.equal(run(),null);
    assert.equal(run().available,false);
    assert.deepEqual(calls,['구독 연결 점검입니다. 도구 없이 확인 두 글자만 출력하세요.']);
    assert.equal(values.length,0);
  }
});
test('만료 당일과 이후, 소진, 미확인, 조회 실패에는 구독 점검용 모델을 부르지 않는다',t=>{
  const x=tmp(t),book=path.join(x.repo,'book');
  let count=0;
  const run=(row,value=emptyWindow)=>{save(book,row);return reportUsage(x.dir,day,{
    book,now:()=>start,read:()=>value,probe:()=>count++
  });};
  for(const row of ['',confirmed.replace('22','16'),confirmed.replace('22','15'),confirmed.replace('확인','예상'),
    ...['확인 필요','확인 중','확인 안 됨','확인(예정)'].map(v=>confirmed.replace('확인',v)),
    confirmed.replace('12-22','02-30'),confirmed.replace('확인','확인. 새 만료일 확인 중'),
    confirmed.replace('Power','Free'),confirmed+'\n'+confirmed,confirmed.replace('12-22','01-01')])
    assert.equal(run(row),null);
  for(const v of [null,{}, {...emptyWindow,reason:'no_subscription'}, {...emptyWindow,allowance:{}},power(100),
    {...emptyWindow,allowance:power(100).allowance}])assert.ok(!run(confirmed,v)?.available);
  assert.equal(count,0);
  assert.deepEqual(run(confirmed,{...power(100),reason:'exhausted'}),{window:0,weekly:100,available:false});
  assert.equal(run(confirmed,{...power(12),reason:'error'}),null);
});
test('구독의 만료 확인은 임박 알림 기간과 분리하고 사유만 비공개 메모에 표시한다',async t=>{
  const x=tmp(t),book=path.join(x.repo,'book'),diagnosis={};
  save(book,confirmed.replace('2026-12-22','2027-03-05').replace('확인','확인(12-16). 서버 CLI'));
  let probes=0;
  const ready=()=>!!reportUsage(x.dir,day,{read:()=>emptyWindow,book,diagnosis,now:()=>start,
    probe:()=>{probes++;throw Error('민감한 내부 오류');}})?.available;
  const run=()=>daily({kind:'개인',day,dir:x.dir,ready,diagnosis,load:()=>({data:{날짜:day,일정수:null,메일:null}})});
  assert.equal((await run()).담당,'PC 대체');
  const memo=()=>fs.readFileSync(path.join(x.dir,'오늘.md'),'utf8');
  assert.match(memo(),/연결 점검에 실패/);assert.doesNotMatch(memo(),/민감한 내부 오류/);
  await run();assert.match(memo(),/이미 시도/);assert.equal(probes,1);
  reportUsage(x.root,day,{book:book+'.missing',diagnosis,now:()=>start,read:()=>emptyWindow,probe:()=>{probes++;}});
  assert.match(diagnosis.note,/장부를 읽지 못/);assert.equal(probes,1);
});
test('점검 응답만으로 구독을 인정하지 않으며 조회나 호출이 실패해도 PC가 이어간다',t=>{
  const x=tmp(t),book=path.join(x.repo,'book');save(book,confirmed);
  let probes=0;
  for(const dir of [x.root,x.dir]){
    const run=()=>reportUsage(dir,day,{book,now:()=>start,read:()=>emptyWindow,
      probe:()=>{probes++;if(dir===x.root)throw Error('응답 실패');return '확인';}});
    assert.equal(run(),null);assert.equal(run(),null);
  }
  assert.equal(probes,2);
});

test('구독은 서비스별 통화를 분리하고 동액 반복을 결제 확정이나 환불로 지우지 않는다',()=>{
  const r=(id,amount='9.90',type='청구',currency='USD')=>({id,row:JSON.stringify({거래일:day,종류:type,서비스:'Grok',통화:currency,금액:amount,주문번호:'private'})});
  const v=charges([r('a'),r('b'),r('c','2','환불'),r('d','4000','청구','KRW'),r('e','0')],day);
  const usd=v.items.find(x=>x.currency==='USD');assert.equal(usd.반복,1);assert.equal(usd.청구,'19.80');assert.equal(usd.환불,'2.00');
  assert.equal(v.missing,1);assert.equal(v.items.length,2);assert.doesNotMatch(JSON.stringify(v),/private/);
  assert.throws(()=>charges([r('a'),r('a')],day));
  const dates=expirations('| Muse Code | 자동 갱신 해지 2026-12-22 만료 | X |\n| Suno | 01-01 갱신 |',day);
  assert.equal(dates.length,1);assert.equal(dates[0].days,6);assert.equal(dates[0].cancelled,true);
  const m=subscriptionView({repo:'missing',vault:'missing',now:start,read:()=>{throw Error('private');}});
  assert.equal(m.summary.repeated,null);assert.match(m.lines.join(''),/미확인/);
});
test('운영 보고의 두 방식은 날짜마다 한 번만 비교하고 원문, 비용과 개인 일정은 아침에 들어가지 않는다',async t=>{
  const x=tmp(t);
  const date='2026-12-20',flow=pipeline({...x,day:date});
  const data={후보:[],오늘웹봇수:4,채널별24시간성과:{},계정별성과:[],해외조사:{},승인:{대기:1,하루경과:1},
    실험대상:{제품:'SOLIO',방식:'양식 배포',기한:'확인',기준:'조사'},댓글7일:{유형:{},주의:{},채널:{},사람확인:1,미처리질문:0,미처리주의:0,수집댓글:1,구매질문:0}};
  const context={data,flow,ranked:[],followup:{문의답장승인대기:1},subscription:{lines:['비공개 청구서'],summary:{days:2}}};
  let n=0,g=0;
  const call={kind:'회사',dir:x.dir,day:date,load:()=>({...context}),challenge:()=>{g++;return proposal(request,data);},
    ask:()=>{n++;return '승인과 댓글을 확인하세요.\n수정 | 과장은 보완하세요.\n아직 판단하기 어렵습니다.';}};
  data.승인.최장시간=25;
  await daily(call);data.승인.최장시간=28;await daily(call);assert.equal(n,1);assert.equal(g,1);
  assert.match(fs.readFileSync(path.join(x.dir,'오늘.md'),'utf8'),/28시간/);
  const pair=get(path.join(x.dir,'대체비교',date+'.json'));assert.equal(pair.decision,'수정');assert.deepEqual(pair.omitted,[]);
  assert.equal(fs.readdirSync(path.join(x.dir,'대체비교')).length,1);
  const summary=morning.morning('2026-12-21',x.dir);
  const monday=path.join(x.dir,date+'.요약.json'),copy=get(monday);
  write(monday,{...copy,week:{뮤즈:{기회:0,문의:1,회신:0,상담:0,계약:0,기록일수:0,절약초:-20}}});
  const noSources=morning.morning('2026-12-21',x.dir);
  assert.match(noSources,/새 기회 미확인, 연결된 문의 1/);assert.match(noSources,/추가 소요 20초/);
  assert.match(noSources,/제안 판정 차이 1\/1건/);write(monday,copy);
  assert.match(summary,/PC와 비교 1일/);assert.match(summary,/승인 대기 24시간 경과 1건/);assert.doesNotMatch(summary,/비공개|과장은|일정/);
  const r=await daily({...call,ready:()=>false});assert.equal(r.담당,'PC 대체');
  const kept=get(path.join(x.dir,'대체비교',date+'.json'));
  assert.equal(kept.paired,true);assert.equal(kept.substituted,true);assert.equal(kept.decision,pair.decision);
  assert.match(morning.morning('2026-12-21',x.dir),/뮤즈 대신 PC/);
  assert.match(summary,/만료 예정까지 1일/);
  for(const [left,line] of [[1,'뮤즈 만료 예정일,'],[0,'뮤즈 만료 예정일 경과'],[8,'만료 예정까지 7일']]){
    const file=path.join(x.dir,date+'.요약.json');
    write(file,{...get(file),days:left});assert.ok(morning.morning('2026-12-21',x.dir).includes(line));
  }
  data.승인.하루경과=2;
  const failed=await daily({...call,ask:()=> '확인했습니다.'});
  assert.equal(failed.담당,'PC 대체');assert.match(failed.까닭,/검토 형식/);
  await daily(call);assert.equal(n,2);
  const again=get(path.join(x.dir,'대체비교',date+'.json'));
  assert.equal(again.paired,true);assert.equal(again.substituted,true);
});

test('본문 숫자는 지키고 근거가 모자란 추세나 다른 브랜드로 넘어간 실험은 바로잡는다',()=>{
  const answer='1. 24시간 지난 답장 2건을 확인하세요.\n2) 검토 | 공개 조건 확인\n3. 3건이 증가했습니다.';
  const check=opinion(answer);assert.match(check.advice,/^24시간/);assert.match(check.trend,/^3건/);
  assert.equal(opinion(answer+'\n추가 명령'),null);
  const data={후보:[],실험대상:{제품:'SOLIO'},경쟁제품:{비교가능:false},해외변화:{비교가능:false}};
  const g=proposal({...request,경쟁사:'불편이 늘었습니다.',일반안:'PULSE에 올립니다.'},data);
  assert.match(g.critique.경쟁사,/부족/);
  const r=assess({data},g,answer);
  assert.equal(r.verdict,'수정');assert.match(r.check.trend,/부족/);
  for(const claim of ['늘고 있습니다','증가하고 있습니다','줄어들었습니다','급증했습니다']){
    assert.match(assess({data},g,answer.replace('증가했습니다',claim)).check.trend,/부족/);
  }
  data.해외변화.비교가능=true;
  assert.match(assess({data},g,answer).check.trend,/^3건/);
});

test('문의가 도착한 후보는 마감이 더 이른 초안보다 먼저 처리한다',t=>{
  const {root}=tmp(t);
  const first='https://example.org/job/one',second='https://example.org/job/two';
  const cards=[first,second].map((link,i)=>({id:key(link),url:link,product:'SOLIO',idea:'무료 시연',desk:'lead',status:'근거 일치',deadline:offset(day,-1-i)}));
  write(path.join(root,day,'결과.json'),{day,received:{lead:true},run:'daily',cards,drafts:[cards[0]]});
  save(path.join(root,'확인기록.jsonl'),JSON.stringify({at:day,stage:'문의',id:key(second)})+'\n');
  assert.deepEqual(handoff(root,day).ranked.map(x=>x.row.상태),['문의','초안 검토']);
});

test('실제 접수 시각으로 계산하며 이미 오래전에 끝난 제출은 당일 성과나 새 중단으로 세지 않는다',t=>{
  const x=tmp(t),then=eventTime('2020-01-15T19:15:16+09:00',start);
  for(const bad of ['2026-02-30T00:00:00+09:00','2026-12-17T13:00:00+09:00','2026-11-14','2026-11-14T24:00:00+09:00'])
    assert.throws(()=>eventTime(bad,start));
  write(path.join(x.root,'2020-01-15','결과.json'),{cards:[{id}]});
  record(x.root,id,'제출','2020-01-15',then);
  const saved=feedback(x.root,day);assert.equal(Date.parse(saved[0].time),then);
  const past=tracking({...x,now:start,ranked:[],category,index:()=>null});
  past.commit(null,save);
  assert.deepEqual(past.done,[]);assert.deepEqual(past.recent,[]);
  assert.equal(get(past.file)[0].reviewed,'2020-01-17');
  const trial={id,research:true,start,end,known:[]};
  assert.equal(decide(trial,[event('문의',start+hour)],[],end).판정,'판단 보류');
});

test('해외에서 이미 제외한 제안은 그록 웹봇이 다시 찾아도 새 초안을 만들지 않는다',async t=>{
  const x=tmp(t),link='https://example.org/notice';
  save(path.join(x.repo,'뮤즈','확인기록.jsonl'),JSON.stringify({id:key(link),stage:'거절',at:day})+'\n');
  const receive=async()=>({lead:{schema:'synk-brief-v1',run:'daily',desk:'lead',day,items:[{...item,url:link,route:'form'}]}});
  const received=await connect({...x,run:'daily',receive,existing:[],planIndex:{entries:[],missing:[]},
    read:async()=>({됨:true,끝주소:link,형식:'text/html',글:item.evidence+' 신청서 제출 2026-12-29'}),
    rank:()=>assert.fail('이미 제외한 제안'),write:()=>assert.fail('초안 작성')});
  assert.equal(received.cards[0].id,key(link));assert.equal(received.drafts.length,0);
});
