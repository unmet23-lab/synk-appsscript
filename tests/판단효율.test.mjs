import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import 운영 from '../tools/lib/판단운영.js';
import 연결 from '../tools/lib/판단모델연결.js';
import hf from '../tools/lib/허깅페이스추론.js';
import {선별돌리기} from '../tools/수집서버/lib/선별.mjs';
import {답꼴} from '../tools/수집서버/lib/판정.mjs';
import assert from 'node:assert/strict';
import {분류,기준기록,기회검사} from '../tools/수집서버/lib/공개분류.mjs';
import {검증필요,사용집계} from '../tools/수집서버/lib/분류실적.mjs';
import {수집검사,효율문구,경로집계} from '../tools/lib/판단사용.mjs';
import 효율 from '../tools/lib/판단효율.js';
import 주제 from '../tools/업종브리핑/공개주제.js';
import 나누기 from '../tools/업종브리핑/나누기.js';

const now=Date.parse('2026-12-18T03:00:00Z'),at=new Date(now).toISOString();
function card(id,lock=false){
  const url='https://example.org/'+id;
  return {id,title:'공연'+String(id).padStart(3,'0'),url,contentSha:'h'+id,summary:'분장 공연 관람객 분석',
    facts:[{name:'관심',value:'반응 12개',sourceUrl:url,check:'확인됨'}],screen:{status:'pending',at},
    ...(lock?{deadline:'2027-03-10'}:{})};
}
const env={SYNK_ENABLE_GEMINI_DECISION:'1',SYNK_GEMINI_FREE_API_KEY:'test-key-gemini'};
const go=(cards,decide,opts={})=>분류({now,env,section:'content',cards,all:cards,criteria:'반응 필요',
  decide,snapKey:'test-key-snap-for-classification',효율우선:true,대조선택:()=>false,...opts});
const yes=({questions})=>({ok:true,model:'subq-snap-1.3',meter:{input:123,usd:0.0002},
  answers:Object.fromEntries(Object.keys(questions).map(k=>[k,{type:'choice',choice:'pass',confidence:.99}]))});
test('20건 단위 경계를 넘길 수 없는 회차는 건너뛰고 21건에서는 하나만 묻는다',async()=>{
  let calls=0;
  const fn=r=>{calls++;return yes(r)};
  for(const n of [19,20,22]){
    const rows=Array.from({length:n},(_,i)=>card(i,i!==0));
    assert.equal((await go(rows,fn)).length,n);
    assert.equal(rows[0].triage.reason,'no_gain');
    assert.equal(calls,0);
  }
  const rows=Array.from({length:21},(_,i)=>card(i,i!==0));
  const rest=await go(rows,fn);
  assert.equal(calls,1);assert.equal(rest.length,20);
  const read=()=>수집검사(사용집계({content:rows},now),now);
  assert.equal(read().효율.전체.생략,0);
  for(const c of rest){
    c.triage.upper={id:'batch',ms:2000};
    c.screen={status:'pass',at,by:'GPT'};c.judgedSha=c.contentSha;
  }
  const b=read();assert.equal(b.효율.전체.상위,1);assert.equal(b.효율.전체.상위ms,2000);
  assert.equal(b.효율.전체.생략,1);assert.equal(b.효율.전체.시도,1);
  assert.equal(b.자동,1);assert.equal(b.직접사용,0);
  assert.equal(b.효율.전체.입력토큰,123);
  assert.doesNotMatch(JSON.stringify(b),/example.org|공연|test-key|원본/);
  rows[0].decision={status:'써 봄',decidedAt:at};assert.equal(read().직접사용,1);
  rows[0].summary='변경됨';assert.equal(read().자동,0);assert.equal(read().효율.전체.생략,0);
});
test('비교를 위해 남긴 표본은 상위 판정이 끝나야 비교하고 불일치 시 자동 판정을 보류한다',async()=>{
  const a=card(22);
  assert.equal((await go([a],yes,{대조선택:()=>true})).length,1);
  assert.equal(a.triage.reason,'audit');
  assert.equal(a.screen.status,'pending');
  a.triage.match=false;a.triage.upper={id:'batch',ms:120};
  a.screen={at,by:'GPT',status:'filtered'};a.judgedSha=a.contentSha;
  assert.equal(검증필요({a},now),true);
  assert.equal(검증필요({a},now+15*86400000),false);
  const v=사용집계({content:[a]},now);
  assert.equal(v.효율.전체.불일치,1);assert.equal(v.전체.자동,0);
  const b=card(23);await go([b],yes,{검증중:true});assert.equal(b.triage.reason,'audit');
  const c=card(24);await go([c],r=>{const z=yes(r);z.answers.c0.choice='filtered';return z;});
  assert.equal(c.triage.reason,'audit');assert.equal(c.screen.status,'pending');
});
test('사례에는 성과 근거를 요구하고 정보는 Gemini 경로를 유지한다',async()=>{
  const a=card(33);
  a.facts[0].name='검증 수치';a.facts[0].value='전환율 18%';
  let req;
  await go([a],r=>{req=r;return yes(r);},{section:'benchmark'});
  assert.equal(req?.provider,'snap');assert.match(req.state,/처리|보유량/);
  const b=card(40);b.officialUrl=b.url;
  await go([b],r=>{req=r;return {...yes(r),model:'gemini-decision-2'};},{section:'info'});
  assert.equal(req.provider,'gemini-decision');assert.equal(b.screen.by,'L1');
});
test('동일한 업무와 물량만 짝지으며 음수도 보존하고 누락한 청구액은 0으로 취급하지 않는다',()=>{
  const a={...효율.새회차('영상',2,2),시도:1,판단ms:55,상위:1,상위ms:110,판단단가USD:.2,완료:true};
  const b={...a,대조:true,상위ms:120,상위단가USD:.4};
  assert.equal(효율.합산([a,{...b,후보:1}]).차이.시간쌍,0);
  const m=효율.합산([a,b]);
  assert.equal(m.차이.소요차이ms,-45);assert.equal(m.차이.단가차이USD,.2);
  assert.equal(m.차이.실제청구절감USD,null);
  const paid={...b,상위청구USD:.04};
  assert.equal(효율.합산([{...a,판단청구USD:.02},paid]).차이.실제청구절감USD,null);
  assert.equal(효율.합산([{...a,판단청구USD:.01,상위청구USD:.01},paid]).차이.청구쌍,1);
  assert.equal(효율.합산([{...a,판단청구USD:.02,상위:0,상위ms:0},paid]).차이.실제청구절감USD,.02);
  assert.equal(효율.합산([a,{...b,원가누락:1}]).차이.원가쌍,0);
  assert.match(효율문구({PC:m}),/증가/);
  assert.doesNotMatch(JSON.stringify(효율.보고검사({...m,원문:'hello',업무:{'unknown':'hello'}})),/hello/);
});
test('업종 영상과 광고는 주제별 점수와 규칙이 모두 맞을 때만 확정하며 민감 글과 댓글은 제외한다',async()=>{
  for(const 종류 of ['광고','영상']){
    const 목록=나누기.주제목록(종류,{});
    const 글=종류==='영상'?'브랜드 비교':'코트 할인';
    const 낱말=x=>나누기.낱말나누기(목록,x);
    const config={종류,주제:목록,낱말,캐시:{},업종:'패션',키:'test-key-public',크기:100,대조선택:()=>false,항목:[{키:1,지문:'test',글}]};
    let n=0;
    const 호출=async({questions,state})=>{
      n++;assert.doesNotMatch(state,/010|example/);
      return {ok:true,model:'subq-snap-1.3',dataClass:'public_non_pii',answers:Object.fromEntries(Object.keys(questions).map((k,i)=>[k,{type:'noul',noul:i===0?.99:.01}]))};
    };
    const 판=await 주제.분류({...config,호출});
    assert.deepEqual(판.확정.get(1),낱말(글));
    assert.equal((await 주제.분류({...config,호출})).m.재사용,1);
    await 주제.분류({...config,캐시:{},종류:'댓글',호출});
    await 주제.분류({...config,캐시:{},항목:[{글:'010-1234-5678 할인 비교'}],호출});
    assert.equal(n,1);
    const audit=await 주제.분류({...config,캐시:{},대조선택:()=>true,호출});assert.equal(audit.확정.size,0);assert.equal(audit.비교.size,1);
    const weak=await 주제.분류({...config,캐시:{},호출:async r=>{const v=await 호출(r);v.answers.p0_0.noul=.6;return v;}});
    assert.equal(weak.확정.size,0);
  }
});

function 임시(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-decision-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
for(const 모드 of ['대조','운영','기본폴더'])test(모드==='대조'?'선별기가 대조용 제안을 숨겨 보낸 뒤 실제 답에서 불일치와 대기 시간을 읽는다':
  모드+' 선별은 추가 호출 없이 1회 처리한 정밀 답만 기록한다',async t=>{
  const 기준=모드!=='대조';
  const 뿌리=임시(t);
  const write=(lane,name,data)=>{
    const dir=path.join(뿌리,'inbox',lane);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,name),JSON.stringify(data));
  };
  const quote='온라인 공연 좋아요 84개', url='https://social.synk-qa.kr/p/3';
  const slot=new Date('2026-12-18T06:30:00+09:00').toISOString();
  const cards=[{title:'온라인 공연',url,officialUrl:null,organizer:'lab-en',round:null,deadline:null,aiClause:null,
    summary:'오늘 공개된 공연',eligibility:null,whyUs:'새 영상 소재',facts:[{name:'반응',value:quote,sourceUrl:url,quote}]}];
  write('grok','content-grok-0630-20261218T0630-abcd.json',{schema:'synk-collect-raw/v1',job:'content-grok-0630',
    section:'content',who:'grok',model:'grok',slot,startedAt:slot,finishedAt:at,promptSha:null,status:'ok',code:null,
    text:'공개 공연',cards,redacted:0,usage:null});
  t.mock.method(효율,'대조차례',()=>true);
  const opt={뿌리,지금:()=>now,설정:{},근거읽기:async url=>({됨:true,끝주소:url,글:'<html><body><p>'+quote+'</p><p>'+'신작 공연 영상 '.repeat(50)+'</p></body></html>'}),
    공개분류:{env,효율우선:true,decide:r=>({...yes(r),model:'gemini-decision-2'})}};
  let extra=0;
  if(기준){
    if(모드==='기본폴더'){
      const old=process.env.SYNK_COLLECT_ROOT;
      t.after(()=>{if(old==null)delete process.env.SYNK_COLLECT_ROOT;else process.env.SYNK_COLLECT_ROOT=old;});
      process.env.SYNK_COLLECT_ROOT=뿌리;
      opt.공개분류.decide=()=>{extra++;return {ok:false};};
    }else delete opt.공개분류.decide;
    t.mock.method(연결,'tryDecideChoice',async()=>{extra++;return {ok:false};});
  }
  const r=await 선별돌리기(opt);
  assert.equal(r.묶음.length,1);
  const pending=path.join(뿌리,'judge','pending');
  const batch=JSON.parse(fs.readFileSync(path.join(pending,fs.readdirSync(pending)[0])));
  assert.equal(batch.triaged,true);
  assert.doesNotMatch(JSON.stringify(batch.cards),/suggestion|triage|queuedAt/);
  write('gpt','judge-'+batch.batchId+'-0a0b.json',{schema:답꼴,batchId:batch.batchId,section:'content',
    model:'gpt',account:'test',status:'ok',code:null,finishedAt:new Date(Date.now()+100).toISOString(),
    results:[{id:batch.cards[0].id,verdict:'filtered',reason:'근거 부족'}]});
  await 선별돌리기({...opt,지금:()=>now+60000});
  const m=JSON.parse(fs.readFileSync(path.join(뿌리,'decision-usage.json'))).효율;
  assert.equal(extra,0);
  assert.equal(m.전체.상위,1);assert.equal(m.전체.비교,기준?0:1);assert.equal(m.전체.불일치,기준?0:1);
  if(기준){assert.equal(m.전체.검토회차,1);assert.equal(m.전체.시도,0);assert.equal(m.전체.자동,0);}
  assert.ok(m.전체.상위ms>=100);assert.equal(m.미완료,0);
});
function 공개PC(t){
  t.mock.method(운영,'운영자리',()=> 'pc');
  t.mock.method(운영,'무료사용',()=>true);
  t.mock.method(운영,'공개키',()=> 'test-key-pc-decision-only');
  t.mock.method(효율,'대조차례',()=>false);
}
test('운영 브리핑은 미검증 분류와 이전 분류 캐시를 사용하지 않고 원래 비용을 측정한다',async t=>{
  공개PC(t);
  let sent=0,extra=0;
  t.mock.method(연결,'tryDecideYesNoBatch',async()=>{extra++;});
  const 설정={업종:'패션'},key=나누기.지문('광고',나누기.주제목록('광고',설정),'코트 할인');
  const a=await 나누기.나누기({효율우선:true,종류:'광고',설정,캐시:{['topic2_'+key]:['할인·쿠폰']},
    항목:[{글:'코트 할인',키:'a'}],보내기:async()=>{
      sent++;return {응답:{content:[{type:'text',text:JSON.stringify({결과:[{번호:0,주제:['기타']}]})}],usage:{input_tokens:500,output_tokens:30}}};
    }});
  assert.equal(sent,1);assert.equal(extra,0);assert.deepEqual(a.표.a,['기타']);
  assert.equal(a.측정.생략,0);assert.equal(a.측정.상위입력토큰,500);assert.ok(a.측정.상위단가USD>0);
  assert.equal(효율.검증필요('광고',now,()=>({업무:{광고:{불일치:1}}})),true);
  assert.equal(효율.검증필요('영상',now,()=>({업무:{광고:{불일치:1}}})),false);
  assert.equal(효율.검증필요('영상',now,()=>({업무:{},누락:1})),true);
});
test('일반 공개 분류에서 상위 한도에 막혀도 선분류 비용이 남고 중단 지시를 지킨다',async t=>{
  공개PC(t);
  const old={...process.env};
  t.after(()=>{process.env=old;});
  process.env.SYNK_HF_STATE=임시(t);process.env.SYNK_HF_INFER_MONTHLY_CAP_USD='0';
  const rows=[];
  t.mock.method(효율,'기록',m=>rows.push(효율.정리(m)));
  t.mock.method(hf._내부,'토큰읽기',()=>{throw Error('시험키 없음');});
  let n=0;
  t.mock.method(연결,'tryDecideChoice',async()=>({ok:true,model:'subq-snap-1.3',dataClass:연결.PUBLIC,
    meter:{input:200,usd:.0001},answers:{tag:{type:'choice',choice:'v0',confidence:++n===1?.99:.8}}}));
  const classify=()=>hf.분류하기('새 상품 할인',['판촉','교육'],{공개:true});
  await assert.rejects(classify);assert.equal(n,0);
  t.mock.method(효율,'운영분류',()=>true);
  assert.equal((await classify()).분류,'판촉');
  await assert.rejects(classify);
  assert.equal(rows.length,2);assert.equal(rows[1].상위누락,1);assert.equal(rows[1].판단단가USD,.0001);
  assert.equal(rows[1].완료,false);
  process.env.SYNK_DECISION_MODEL='off';await assert.rejects(classify);assert.equal(n,2);
});

test('회차가 있는 한도 밖 카드는 재전송 때 유지하고 미호출 신규 후보는 다음에 다시 살핀다',async()=>{
  const a=card(52),b=card(53),c=card(54);
  await go([a,b],yes,{limit:1,묶음크기:1});
  assert.equal(b.triage.reason,'limit');
  const id=b.triage.run;assert.ok(id);
  await go([b,c],yes,{now:now+1000});
  assert.equal(b.triage.run,id);assert.equal(c.triage.reason,'no_gain');assert.ok(!c.triage.run);
  assert.equal((await go([c],yes,{now:now+2000})).length,0);
  assert.equal(c.triage.reason,'applied');
});
test('묶음마다 같은 글은 한 번만 처리하되 글자 하나가 다르거나 실패한 경우를 구별한다',async t=>{
  공개PC(t);
  const 항목=Array.from({length:101},(_,키)=>({키,글:키?'코트 할인':'코트 할인!'}));
  const opt={효율우선:true,종류:'광고',항목,설정:{업종:'패션'}};
  let req;
  const b=await 나누기.나누기({...opt,보내기:async body=>{
    req=body;return {응답:{content:[{type:'text',text:JSON.stringify({결과:[{번호:0,주제:['기타']},{번호:1,주제:['할인·쿠폰']}]})}]}};
  }});
  assert.match(req.messages[0].content,/글 2개/);
  assert.equal(b.측정.반복재사용,99);assert.equal(b.측정.자동,0);assert.equal(b.측정.생략,0);
  assert.equal(b.측정.중복묶음감소,1);assert.equal(b.부름,1);
  assert.deepEqual(b.표[0],['기타']);assert.deepEqual(b.표[100],['할인·쿠폰']);
  const c=await 나누기.나누기({...opt,보내기:async()=>{throw Error('HTTP 400')}});
  assert.equal(c.낱말로.length,101);assert.equal(c.측정.중복묶음감소,0);assert.equal(c.측정.반복재사용,0);
});
test('분류 채택은 독립 정확도, 호출 감소, 소요 시간과 원가까지 모두 확인한다',()=>{
  const good={독립확정:30,오답:0,자동제외:0,요청감소:1,절감USD:.01,절감ms:12};
  assert.equal(효율.채택판정(good),'적용');
  for(const change of [{독립확정:29},{자동제외:1},{오답:1},{요청감소:0},{절감USD:null},{절감ms:-1}]){
    assert.notEqual(효율.채택판정({...good,...change}),'적용');
  }
  for(const tag of ['content','contest','benchmark','info','공개분류'])
    for(const provider of ['snap','gemini-decision'])assert.equal(효율.운영분류(tag,provider),false);
});
test('업무별 보고에서 누락한 시간과 과거 기록, 재사용, 미확인 비용을 구분한다',()=>{
  const PC=효율.합산([{업무:'영상',대상:2,상위:1,상위누락:1},{업무:'영상',반복재사용:1,중복묶음감소:1},
    {업무:'공개분류',Snap:1,판단ms:1200},{업무:'광고',Gemini:2,생략:1},{업무:'댓글',Gemini:1,불일치:1}]);
  const v={PC,자동화:{상태:'정상',메일:{처리:2,규칙:1,자동:0},공유팁:{비교:1}}};
  const routes=경로집계(v);
  assert.equal(routes[0].상위처리ms,null);
  assert.deepEqual(routes.map(r=>r.결과),['추가 호출 없음','생략 미확인','요청 감소','불일치']);
  const cost=m=>경로집계({PC:{업무:{공개분류:{Snap:1,...m}}}})[0].판단단가USD;
  for(const m of [{},{판단단가USD:-1},{판단단가USD:NaN},{판단단가USD:.01,원가누락:1}])assert.equal(cost(m),null);
  assert.equal(cost({판단단가USD:.01}),.01);
  const msg=효율문구(v);
  for(const part of ['같은 문구 1건','1.2초','메일 2건 중 규칙 1건','실제 청구 차이는 미확인'])assert.ok(msg.includes(part),msg);
});
test('같은 후보도 전체 묶음이 줄어들 수 있을 때만 가능 회차로 본다',()=>{
  const a=card(1),b=card(2,true);
  assert.equal(기회검사('content',[a,b],[],[],20).가능회차,0);
  assert.equal(기회검사('content',[a,b],[],[],1).가능회차,1);
  assert.equal(기회검사('contest',[a],[],[],20),null);
  assert.equal(기회검사('content',[{...a,batch:'retry'}],[],[],20),null);
  assert.equal(기회검사('content',[a],[{...a}],[],20).가능회차,0);
});
test('새 수집 회차는 별도 모델도 자동 통과도 없이 상위 처리량만 추적한다',()=>{
  const rows=[card('x'),card('y')];
  기준기록('content',rows,now);
  for(const c of rows){
    c.judgedSha=c.contentSha;c.screen={status:'pass',by:'GPT',at};
    c.triage.upper={id:'same',ms:584,by:'GPT'};
  }
  const m=사용집계({content:rows},now);
  assert.equal(m.전체.자동,0);assert.equal(m.전체.정밀,2);
  assert.equal(m.효율.전체.상위,1);assert.equal(m.효율.전체.상위ms,584);
  assert.equal(m.효율.전체.항목,0);assert.equal(m.효율.차이.시간쌍,0);
});
test('14일 기록에서 동일 업무 재집계만 한 번으로 세고 새 요청 비용은 합친다',t=>{
  const dir=임시(t);
  const v={...효율.새회차('업무추천',4,4),now,시도:1,id:'a'.repeat(64),판단ms:20,입력토큰:12};
  const file=path.join(dir,'2026-12-18.jsonl');
  fs.writeFileSync(file,[v,{...v,반영:1},{...v,id:'b'.repeat(64)}].map(r=>JSON.stringify(r)).join('\n')+'\n{');
  const r=효율.최근(now,dir);
  assert.equal(r.전체.시도,2);assert.equal(r.전체.반영,1);assert.equal(r.전체.판단ms,40);
  assert.equal(r.전체.입력토큰,24);assert.equal(r.누락,1);
});
test('같은 업무의 대조 비용과 짝 밖의 시도 및 별도 검증비를 한 번만 차감한다',()=>{
  const a={...효율.새회차('content',2,2),Gemini:1,시도:1,판단ms:40,생략:1,완료:true,판단청구USD:.01};
  const b={...a,생략:0,대조:true,상위:1,상위ms:180,상위청구USD:.04};
  const c={...a,대상:5,생략:0,판단ms:80};
  const get=(rows,opt={})=>경로집계({수집:{효율:효율.보고검사(효율.합산(rows)),일반소재:opt}})[0];
  const r=get([a,b,c,{...c,업무:'contest',판단ms:500}]);
  assert.equal(r.순시간ms,20); assert.ok(Math.abs(r.순청구USD-.01)<1e-8);
  const more=get([a,b,c],{검증횟수:1,검증시간ms:40,검증청구USD:.02});
  assert.equal(more.순시간ms,-20);assert.equal(more.순효과,'절감 미달');
  assert.equal(get([a,b,{...c,판단청구USD:null}]).순청구USD,null);
  assert.equal(get([a,b],{검증횟수:1,검증시간ms:10}).순청구USD,null);
  assert.equal(get([a]).순시간ms,null);
  const scaled=get([a,a,a,a,a,b]);
  assert.equal(scaled.대조쌍,1);assert.equal(scaled.비교적용,5);assert.equal(scaled.비교대조,1);
  assert.equal(scaled.비율추정,1);assert.equal(scaled.순시간ms,660);
  assert.ok(Math.abs(scaled.순청구USD-.14)<1e-8);
  assert.equal(get([a,b,{...b,상위ms:220}]).순시간ms,80);
  assert.equal(get([a,a,b,{...b,상위청구USD:null}]).순청구USD,null);
  const unpaired=get([a,b,{...a,대상:5}]);
  assert.equal(unpaired.대조쌍,1);assert.equal(unpaired.순시간ms,null);
  assert.equal(unpaired.순청구USD,null);assert.equal(unpaired.순효과,'미확인');
});
