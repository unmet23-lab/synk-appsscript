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
import {분류} from '../tools/수집서버/lib/공개분류.mjs';
import {검증필요,사용집계} from '../tools/수집서버/lib/분류실적.mjs';
import {수집검사,효율문구} from '../tools/lib/판단사용.mjs';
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
test('선별기가 대조용 제안을 숨겨 보낸 뒤 실제 답에서 불일치와 대기 시간을 읽는다',async t=>{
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
  assert.equal(m.전체.상위,1);assert.equal(m.전체.비교,1);assert.equal(m.전체.불일치,1);
  assert.ok(m.전체.상위ms>=100);assert.equal(m.미완료,0);
});
function 공개PC(t){
  t.mock.method(운영,'운영자리',()=> 'pc');
  t.mock.method(운영,'무료사용',()=>true);
  t.mock.method(운영,'공개키',()=> 'test-key-pc-decision-only');
  t.mock.method(효율,'대조차례',()=>false);
}
test('운영 브리핑이 확정한 광고는 바로 쓰고 대조 표본은 상위 응답의 토큰과 비용을 남긴다',async t=>{
  공개PC(t);
  let sent=0;
  t.mock.method(연결,'tryDecideYesNoBatch',async({questions})=>({ok:true,model:'subq-snap-1.3',dataClass:연결.PUBLIC,
    answers:Object.fromEntries(Object.keys(questions).map((k,i)=>[k,{type:'noul',noul:i===0?.99:.01}]))}));
  const opt={효율우선:true,종류:'광고',설정:{업종:'패션'},항목:[{글:'코트 할인',키:'a'}],보내기:async()=>{
    sent++;return {응답:{content:[{type:'text',text:JSON.stringify({결과:[{번호:0,주제:['기타']}]})}],usage:{input_tokens:500,output_tokens:30}}};
  }};
  const a=await 나누기.나누기(opt);
  assert.equal(sent,0);assert.deepEqual(a.표.a,['할인·쿠폰']);assert.equal(a.측정.생략,1);
  assert.equal(효율.검증필요('광고',now,()=>({업무:{광고:{불일치:1}}})),true);
  assert.equal(효율.검증필요('영상',now,()=>({업무:{광고:{불일치:1}}})),false);
  assert.equal(효율.검증필요('영상',now,()=>({업무:{},누락:1})),true);
  const key=나누기.지문('광고',나누기.주제목록('광고',opt.설정),'코트 할인');
  const 캐시={['topic2_'+key]:['할인·쿠폰']};
  t.mock.method(효율,'검증필요',종류=>종류==='광고');
  const b=await 나누기.나누기({...opt,캐시});
  assert.equal(sent,1);assert.equal(b.측정.불일치,1);assert.equal(b.측정.상위입력토큰,500);assert.ok(b.측정.상위단가USD>0);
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
test('같은 홍보 문구는 한 번만 물어 같은 지문의 모든 행에 적용한다',async t=>{
  공개PC(t);
  const 설정={업종:'패션'},목록=나누기.주제목록('광고',설정);
  let count=0;
  t.mock.method(연결,'tryDecideYesNoBatch',async({questions})=>{
    count+=Object.keys(questions).length;
    return {ok:true,model:'subq-snap-1.3',dataClass:연결.PUBLIC,answers:Object.fromEntries(
      Object.keys(questions).map((k,i)=>[k,{type:'noul',noul:i===0?.99:.01}]))};
  });
  const b=await 나누기.나누기({효율우선:true,종류:'광고',설정,항목:Array.from({length:10},(_,키)=>({키,글:'코트 할인'})),
    보내기:async()=>{throw Error('상위 호출 불필요')}});
  assert.equal(count,목록.length);assert.equal(b.측정.항목,1);assert.equal(b.측정.자동,10);assert.equal(b.부름,0);
  assert.deepEqual(b.표[9],['할인·쿠폰']);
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
