import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fit,estimate,review,collaboration,nextAction} from '../tools/그록마케팅/협업.mjs';
import {socialSignals,channelReport,followupCounts} from '../tools/그록마케팅/채널점검.mjs';
import {preparation,eveningCheck,personalCheck} from '../tools/그록마케팅/개인점검.mjs';
import {handoff} from '../tools/그록마케팅/인계자료.mjs';
import {validateBatch,compose} from '../tools/그록마케팅/웹봇검증.mjs';
import {complaint} from '../tools/그록마케팅/동향.mjs';
import {tracking,lessons} from '../tools/그록마케팅/재평가.mjs';
import {daily} from '../tools/그록마케팅/업무분담.mjs';
import {compact,proposal} from '../tools/그록마케팅/역할호출.mjs';
import {pipeline} from '../tools/그록마케팅/기회분석.mjs';
import morning from '../tools/그록마케팅/아침요약.cjs';
import {DAY,key} from '../tools/그록마케팅/선별.mjs';

const day='2026-12-18',now=Date.parse(day+'T14:10:00+09:00');
const url='https://example.org/posts/102',id=key(url);
const card={url,id,date:day,deadline:'2026-12-29',product:'PULSE',desk:'lead',org:'시험기관',route:'form',channel:'공개 접수',
  status:'근거 일치',signal:'제품 영상 제작 의뢰',evidence:'기관 홍보 영상 제작사 모집 공고',idea:'시연 영상'};
const row={구분:'lead',제품:'PULSE',방식:'시연 영상',상태:'조건 확인',마감까지:11};
const item={id,row,day,fit:fit(card,day),site:'sample'};
const evidence={stamp:item.fit.stamp,day,eligible:true,capacity:true,budget:true,application:true,
  currency:'KRW',minutes:65,hourly:10000,other:100,revenue:987654};
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-pair-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function save(f,s){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s);}
test('사업 신호 네 종류와 실제 모집을 구별하고 조사 자료는 초안에서 제외한다',async()=>{
  for(const [s,k] of [['신제품 출시','제품 출시'],['신규 매장','개점'],['투자 유치','사업 확장'],['갈아타고 싶다','전환 수요']]){
    const c={...card,evidence:s,signal:s};
    const f=fit(c,day);
    assert.equal(f.signal,k);assert.ok(f.issues.includes('발주 전 신호'));assert.ok(f.sample);
    assert.deepEqual((await compose([c],{day,rank:()=>assert.fail()})).drafts,[]);
  }
  assert.deepEqual(fit({...card,signal:'신제품 출시'},day).issues,[]);
  assert.ok(fit({...card,signal:'상시 모집'},day).issues.includes('상시 등록'));
  for(const signal of ['제작사상시모집','협력업체 연중상시 모집'])assert.ok(fit({...card,signal},day).issues.includes('상시 등록'));
  for(const title of ['Video vendor must be located in Canada','Agencies based in Canada'])
    assert.ok(fit({title},day).issues.includes('지역 제한 확인'));
  for(const signal of ['비상시 대응 홍보영상 제작 용역 입찰','평상시 훈련','A studio based in London will focus only on video'])
    assert.deepEqual(fit({...card,signal},day).issues,[]);
});
test('해외 공고의 지원 조건과 예산 누락을 모두 보여 주며 통화 단위를 구별한다',()=>{
  const c={title:'Video editing, UK only, full-time. No AI.'};
  for(const k of ['인력 채용 조건','지역 제한 확인','AI 제한','참가 자격 미확인','마감 미확인','예산 미확인'])
    assert.ok(fit(c,day,true).issues.includes(k),k);
  for(const budget of ['12만원','USD 900','1,250원']){
    assert.deepEqual(fit({...card,eligibility:'worldwide',aiClause:'allowed',budget},day,true).issues,[]);
  }
  assert.ok(fit({deadline:'2026-02-30'},day,true).issues.includes('마감 미확인'));
});
test('근거가 확인된 동일 공고만 시간과 직접 원가를 계산하며 손해나 누락은 보류한다',()=>{
  assert.deepEqual(estimate(evidence),{cost:10934,minutes:65,currency:'KRW',contribution:976720});
  assert.equal(review(item,{[id]:evidence},day).ready,true);
  for(const patch of [{capacity:false},{budget:null},{application:1},{eligible:undefined},{minutes:0},{other:-1},{day:'2026-12-17'},
    {hourly:Number.MAX_SAFE_INTEGER},{currency:'?'},{revenue:10934},{stamp:'wrong'}]){
    assert.equal(review(item,{[id]:{...evidence,...patch}},day).ready,false);
  }
  for(const changes of [{deadline:'2026-12-30'},{signal:'새 자격 요건'},{idea:'다른 시연'}]){
    assert.equal(review({...item,fit:fit({...card,...changes},day)},{[id]:evidence},day).model,null);
  }
  for(const change of [{서버와중복:true},{마감까지:0},{상태:'조사 전용'},{장부대조:'중복'}])
    assert.equal(review({...item,row:{...row,...change}},{[id]:evidence},day).ready,false);
});
test('동일 출처로 연결하되 모델에는 비공개 원가, 주소, 지문과 식별자를 보내지 않는다',async t=>{
  const dir=temp(t),file=path.join(dir,'검토근거.json');
  save(file,JSON.stringify({[id]:{...evidence,secret:'비공개증빙'}}));
  const input={day,ranked:[item],flow:{video:[{id,issues:['AI 제한']}]},dir,trials:{activeId:id}};
  const joint=collaboration(input);
  assert.equal(joint.summary.근거충족,1);assert.equal(joint.summary.해외영상.조건보류,1);
  assert.equal(joint.form[id].revenue,null);assert.equal(joint.form[id].stamp,evidence.stamp);
  assert.equal(collaboration({...input,missing:true}).summary.근거충족,0);
  const sent=[];
  await daily({day,dir,kind:'회사',load:()=>({joint,ranked:[item],data:{오늘웹봇수:4,채널별24시간성과:{},해외조사:{},수주검토:joint.summary,실험가설:joint.focus}}),
    challenge:x=>{sent.push(x);return null;},ask:x=>{sent.push(x);return '내부 확인';}});
  assert.equal(sent.length,2);
  for(const value of [id,evidence.stamp,'987654','비공개증빙',url])assert.ok(!JSON.stringify(sent).includes(value));
  const action=(check,missing=false)=>nextAction(joint,{assessment:{check,verdict:'검토'},pair:{current:{used:true}}},{idea:{}},missing).at(-2);
  assert.match(action(true),/오리진/);assert.match(action(false),/응답 미확인/);assert.match(action(true,true),/자료 보완/);
  save(file,'{');assert.equal(collaboration(input).error,true);
});
test('다국어 신청과 제작 의뢰, 짧은 가격 질문, 불만, 중복 답변과 단순 감상을 구별한다',()=>{
  const comment=(id,text,x={})=>({id,text,externalId:id,platform:'instagram',createdAt:now,status:'open',...x});
  const r=socialSignals([comment('a','얼마?'),comment('b','Үнэ?'),comment('c','어디에서 신청해요?'),
    comment('d','Where can I sign up?'),comment('e','動画制作を依頼'),comment('f','Can you edit my video?'),
    comment('g','가격이 마음에 들어요'),comment('h','환불 비용은 얼마예요?'),comment('i','체험판 있나요?'),
    comment('z','비공개원본',{externalId:'b',status:'closed'})],now);
  assert.equal(r.구매질문,7);assert.equal(r.미처리질문,6);assert.equal(r.미처리주의,1);
  assert.equal(r.반복요청.신청,2);assert.equal(r.반복요청.제작의뢰,2);
  const report=channelReport({댓글7일:r});assert.match(report,/교육 체험/);assert.doesNotMatch(report,/비공개원본/);
  const price=['가격 디엠 주세요','가격표 보내주세요','수강료 안내 좀요','가격 안내 좀요','가격표 있나요','수강료 알고 싶어요','가격 공유 좀요','send price please','料金を教えてください'];
  assert.equal(socialSignals(price.map((s,i)=>comment('q'+i,s)),now).미처리질문,price.length);
  for(const patch of [{deleted:true},{autoTriage:{state:'dm_owned'}},{autoTriage:{category:'personal_sensitive'}}]){
    const pair=[comment('first','얼마?'),comment('later','가격',{...patch,externalId:'first'})];
    assert.equal(socialSignals(pair,now).수집댓글,0);assert.equal(socialSignals(pair.reverse(),now).미처리질문,0);
  }
});
test('견적과 상담이 같이 있을 때 같은 문의를 두 번 재촉하지 않는다',()=>{
  const at=now-6*DAY;
  const x={createdAt:now-8*DAY,id,salesPurpose:{eligible:true,decision:'product'},salesOutcome:{consultation:'2026-12-12'}};
  const r=followupCounts([x],new Map([[id,{at}]]),{a:{state:'sent',sendRowId:id,quote:true,sentQuoteBody:true,sentRecordAt:at}},now);
  assert.equal(r.우선확인,1);assert.equal(r.견적후확인,0);assert.equal(r.상담후확인,1);
});
test('전환 의향은 사용자 발언에서만 찾고 사라진 항목별로 재검증 사유를 남긴다',()=>{
  const u='https://community.make.com/t/alternative/1234';
  assert.equal(complaint({url:u,evidence:'I am looking for an alternative after the price hike'}).topic,'전환 의향');
  assert.equal(complaint({url:u,evidence:'We announced a pricing change today'}),null);
  assert.equal(complaint({url:u,evidence:'Looking for an alternative, hard to make it work'}).topic,'전환 의향');
  assert.equal(complaint({url:u,evidence:'I am looking for an alternative to this tool after the price hike'}).topic,'전환 의향');
  assert.equal(complaint({url:'https://community.n8n.io/t/migrating-workflows/12345',evidence:'I am migrating from Make to n8n and need to import'}),null);
  const r=validateBatch([{...card,date:'2026.12.18.'},{...card,idea:''},{...card,channel:''},{...card,org:''},{...card,date:'2026-12-01',deadline:''}],'lead',day);
  assert.equal(r.corrected,1);assert.deepEqual(r.reasons,{'시연 아이디어 확인':1,'접수 창구 확인':1,'발주처 확인':1,'게시 후 3일 경과':1});
});
test('마감 전 이전 공고는 원문 대조만 되살리고 연락처와 발송 경로를 되살리지 않는다',async()=>{
  const c={...card,date:'2026-12-07',idea:'',route:'email'};
  const r=validateBatch([c,{...c,channel:'sample@example.org'},{...c,deadline:day}],'lead',day);
  assert.equal(r.cards.length,1);assert.equal(r.cards[0].route,'info');assert.equal(r.cards[0].older,true);
  const x=await compose([{...r.cards[0],watch:false,status:'근거 일치'}],{day,rank:()=>assert.fail()});
  assert.deepEqual(x.drafts,[]);
});
test('유효한 모집 중 예외와 기존 초안 링크를 보존하고 기한만 남은 자료는 새 후보와 분리한다',t=>{
  const valid={...card,route:'email',date:'2026-12-10',evidence:'촬영 전문 업체 및 영상 제작사 모집 중입니다'};
  const [normal]=validateBatch([valid],'lead',day).cards;
  assert.equal(normal.idea,card.idea);assert.equal(normal.route,'email');
  const dir=temp(t),previous='2026-12-14';
  for(const date of [previous,day])save(path.join(dir,date,'결과.json'),JSON.stringify({
    day:date,run:'daily',received:{lead:1},drafts:date===previous?[{id}]:[],cards:[{...card,older:date===day}]}));
  const v=handoff(dir,day);
  assert.equal(v.counts['초안 검토'],1);assert.equal(v.ranked[0].day,previous);
  save(path.join(dir,day,'결과.json'),JSON.stringify({day,run:'daily',received:{lead:1},drafts:[],cards:[{...card,older:true,deadline:'2026-12-30'}]}));
  const changed=handoff(dir,day);
  assert.equal(changed.counts['기존 공고 재확인'],1);assert.equal(changed.ranked[0].draftDay,previous);
  save(path.join(dir,'확인기록.jsonl'),JSON.stringify({id,stage:'문의',at:previous}));
  const followup=handoff(dir,day);
  assert.equal(followup.ranked[0].row.상태,'문의');
  assert.equal(morning.snapshot(day,{data:{해외조사:{}},ranked:followup.ranked}).newItems,0);
});
test('같은 공고의 최신 확인이 실패하면 과거 성공 판정을 되살리지 않는다',t=>{
  const dir=temp(t);
  for(const date of ['2026-12-17',day])save(path.join(dir,date,'결과.json'),JSON.stringify({day:date,run:'daily',received:{lead:1},drafts:[],
    cards:[{...card,status:date===day?'원문 미확인':'근거 일치'}]}));
  assert.deepEqual(handoff(dir,day).ranked,[]);
  save(path.join(dir,'확인기록.jsonl'),JSON.stringify({id,stage:'상담',at:'2026-12-17'}));
  const [kept]=handoff(dir,day).ranked;
  assert.equal(kept.row.상태,'상담');assert.equal(kept.row.최근원문미확인,true);
  assert.equal(review(kept,{[id]:evidence},day).model,null);
});
test('세 날짜를 대조해 최근 원문 상태, 기존 초안과 실제 문의 방식을 각각 보존한다',t=>{
  const dir=temp(t),first='2026-12-14',middle='2026-12-17';
  const write=(date,c)=>save(path.join(dir,date,'결과.json'),JSON.stringify({
    day:date,run:'daily',received:{lead:1},drafts:date===first?[{id}]:[],cards:[c]}));
  const normal={...card,date:'2026-12-10',idea:'사용법 튜토리얼'};
  const [check]=validateBatch([normal],'lead',day).cards;
  assert.equal(check.older,true);
  const recovered={...check,status:'근거 일치'};
  const failed={...check,status:'원문 미확인'};
  write(first,normal);write(middle,failed);write(day,recovered);
  const one=()=>handoff(dir,day).ranked[0];
  assert.equal(one().row.상태,'초안 검토');assert.equal(one().day,first);
  assert.equal(one().row.최근원문미확인,undefined);
  const oldProof={...evidence,stamp:one().fit.stamp};
  const params={dir,day,root:dir,now,index:()=>null,category:()=>one().row.방식};
  const proposed=tracking({...params,ranked:[one()]});
  assert.equal(proposed.activeId,id);
  write(day,{...recovered,evidence:'기관 홍보 영상 제작사의 제안 요청',sourceVersion:'수정'});
  assert.equal(one().row.상태,'초안 검토');assert.equal(one().day,first);
  assert.equal(one().row.근거변경,undefined);
  assert.notEqual(one().fit.stamp,oldProof.stamp);
  assert.equal(tracking({...params,ranked:[one()]}).activeId,id);
  proposed.commit({analysis:'시연'},save);
  assert.equal(tracking({...params,ranked:[one()]}).activeId,null);
  assert.equal(review(one(),{[id]:oldProof},day).ready,false);
  const renewed={...evidence,stamp:one().fit.stamp};
  assert.equal(review(one(),{[id]:renewed},day).ready,true);
  assert.ok(review(one(),{[id]:{...renewed,eligible:false}},day).notes.includes('참가 자격 불충족'));
  write(middle,recovered);write(day,failed);
  assert.equal(one(),undefined);
  for(const stage of ['문의','제출','회신','상담']){
    save(path.join(dir,'확인기록.jsonl'),JSON.stringify({id,stage,at:first}));
    const kept=one();
    assert.equal(kept.row.상태,stage);assert.equal(kept.row.최근원문미확인,true);
    assert.equal(kept.day,first);assert.equal(kept.row.방식,'사용법 공개');
    assert.equal(review(kept,{[id]:{...oldProof,stamp:kept.fit.stamp}},day).model,null);
  }
  write(day,{...recovered,deadline:'2026-12-30'});
  const current=one();
  assert.equal(current.row.상태,'상담');assert.equal(current.day,first);
  assert.equal(current.row.방식,'사용법 공개');assert.equal(current.row.경과일,4);
  assert.equal(current.row.마감까지,12);assert.equal(current.row.최근원문미확인,undefined);
  assert.equal(current.row.근거변경,true);
  const denied=review(current,{[id]:{...evidence,stamp:current.fit.stamp,eligible:false}},day);
  assert.ok(denied.notes.includes('참가 자격 불충족'));
  assert.ok(!denied.notes.includes('원문 또는 기준일 변경'));
});
test('실제 해외 보고 형식과 그록의 내부 제안을 뮤즈 검토까지 연결하며 다른 공고에 의견을 재사용하지 않는다',async t=>{
  const repo=temp(t),dir=path.join(repo,'뮤즈'),root=path.join(repo,'웹봇');
  const job='pulse-briefs-grok';
  save(path.join(repo,'.tmp','레이더',day,'서버_'+job+'-0540.json'),JSON.stringify({schema:'synk-collect-radar/v1',finder:'muse',job,
    answer:{cards:[{url,eligibility:'UK only',deadline:null,aiClause:'allowed',facts:[{name:'Budget',value:'USD 900'}]}]}}));
  const flow=pipeline({repo,dir,root,day});
  assert.deepEqual(flow.video[0].issues,['지역 제한 확인','마감 미확인']);
  const joint=collaboration({day,dir,ranked:[item],trials:{activeId:id},flow});
  const data={후보:[row],해외조사:{},오늘웹봇수:4,채널별24시간성과:{},실험대상:row,실험가설:joint.focus,수주검토:joint.summary};
  let calls=0;
  const run=()=>daily({kind:'회사',dir,day,load:()=>({data,ranked:[item],joint,flow}),
    challenge:d=>{calls++;assert.deepEqual(compact(d).실험가설,joint.focus);
      return proposal({계산:'후보 중복',도구:'의뢰 정리표',판단:'확인 필요',고객:'도입 장벽',경쟁사:'가격 경쟁',투자자:'단가 문제',
        실패대책:'기준 수정',일반안:'기본 안내',실험안:'둘을 비교하는 시연',비교:'발생 건수 대조'},d);},
    ask:p=>{assert.match(p,/둘을 비교하는 시연/);assert.match(p,/조건보류/);return '고객 반응을 확인하세요.\n수정 | 시연 범위를 바꾸세요.\n자료가 부족합니다.';}});
  assert.equal((await run()).담당,'뮤즈');assert.match(fs.readFileSync(path.join(dir,'오늘.md'),'utf8'),/그록이 다음 기획/);
  joint.stamp='changed';await run();assert.equal(calls,2);
});
test('실제 제출 48시간 뒤 동일 후보의 반응만 한 번 센다',()=>{
  const start=now-3*DAY,trial={id,product:'PULSE',method:'시연',start,end:start+2*DAY};
  const event=(stage,n=0)=>({id,stage,time:new Date(start+n).toISOString()});
  const events=[event('제출'),event('회신',50),event('회신',60),event('상담',500),event('계약',2*DAY+1)];
  assert.deepEqual(lessons([trial,trial,{...trial,research:true}],events,now),[{제품:'PULSE',방식:'시연',제출:1,응답:1,거절:0,상담:1,계약:0}]);
  assert.deepEqual(lessons([trial],events,now-2*DAY),[]);
  assert.deepEqual(lessons([trial],events.slice(1),now),[]);
});
test('의견을 받은 뒤 같은 주소의 실험 조건이 바뀌면 다음 실행에서 연결을 보류한다',t=>{
  const dir=temp(t),params={dir,day,root:path.join(dir,'web'),now,ranked:[item],index:()=>null,category:()=>row.방식};
  const partial=tracking({...params,missing:true});partial.commit({analysis:'자료 누락'},save);
  assert.deepEqual(JSON.parse(fs.readFileSync(partial.file)),[]);
  const first=tracking(params);assert.equal(first.activeId,id);first.commit({analysis:'첫 의견',local:true},save);
  assert.equal(tracking({...params,missing:true}).activeId,null);
  const next=tracking({...params,ranked:[{...item,fit:fit({...card,deadline:'2026-12-30'},day)}]});
  assert.equal(next.activeId,null);next.commit({analysis:'나중 의견'},save);
  assert.equal(JSON.parse(fs.readFileSync(next.file))[0].analysis,'첫 의견');
});
test('개인 일정 일부 누락과 낮 수동 실행은 저녁 완료로 집계하지 않는다',t=>{
  const dir=temp(t),book=path.join(dir,'book.md');save(book,'');
  const risk=personalCheck(dir,day,{today:2,tomorrow:0},{busy:[]},now);
  assert.equal(risk.일정점검,null);
  assert.match(preparation(dir,day,book).join(' '),/전날 개인 메모/);
  save(path.join(dir,'오늘.md'),'# '+day+' 개인 비서 메모\n개인내용');
  assert.equal(eveningCheck(dir,day).결과,'미완료');
  save(path.join(dir,day+'.저녁확인'),day);
  assert.deepEqual(eveningCheck(dir,day),{결과:'받음'});
  save(path.join(dir,'오늘.md'),'# 2026-12-17 개인 비서 메모');
  assert.equal(eveningCheck(dir,day).결과,'미완료');
  const jobs=JSON.parse(fs.readFileSync(new URL('../tools/수집/목록.json',import.meta.url))).수집;
  assert.deepEqual(jobs.filter(x=>x.id==='개인비서실행확인').map(x=>x.명령.at(-1)),['--저녁확인']);
});
