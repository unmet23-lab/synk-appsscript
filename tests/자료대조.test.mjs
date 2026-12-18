import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {판정받기} from '../tools/수집서버/lib/선별.mjs';
import {전달자료} from '../tools/수집서버/lib/예비판정.mjs';
import {묶음쓰기,묶음읽기,답꼴} from '../tools/수집서버/lib/판정.mjs';
import {이견,기록정리,검토지원,대조질문,대조반영,대조집계} from '../tools/수집서버/lib/자료대조.mjs';
import {눈가림,판정프롬프트} from '../tools/수집서버/lib/판정.mjs';
import {남은판정} from '../tools/수집서버/lib/부분판정.mjs';
import {사용집계} from '../tools/수집서버/lib/분류실적.mjs';
import {수집검사,효율문구} from '../tools/lib/판단사용.mjs';
const now=Date.parse('2026-12-19T00:00:00Z'),at=new Date(now).toISOString();
function card(i,prev=false){
  const id=(prev?'past':'next')+i;
  const url='https://example.org/public/notices/'+i;
  const facts=['갈래','검증 수치','제출물','마감','비용','트랙','영상','회차','응모 자격']
    .map((name,j)=>({name,sourceUrl:url,check:'확인됨',value:['용역','재방문 비율 6%','기관 영상','2027-01-31'][j]||'내부 비공개',quote:'문구'}));
  return {id,url,title:'공공기관 영상 제작 '+i+(prev?' 기존':' 공지'),organizer:'기관',round:'하반기',contentSha:id,facts,firstSeenAt:prev?'2026-12-14':'2026-12-18',
    summary:'개인 메모',eligibility:'신청 자격',screen:{status:prev?'pass':'pending',at},...(prev&&{judgedSha:id})};
}
function fixture(n=8){
  const cards=Array.from({length:n},(_,i)=>card(i)),live=cards.map((_,i)=>card(i,true));
  const store=Object.fromEntries([...cards,...live].map(c=>[c.id,c]));
  return {section:'info',now,cards,store,live,env:{SYNK_ENABLE_GEMINI_DECISION:'1'},snapKey:'test-only-classifier-key',대조선택:()=>false};
}
const decide=(choice='same',confidence=.99)=>r=>({ok:true,model:'subq-snap-1.3',
  answers:Object.fromEntries(Object.keys(r.questions).map(k=>[k,{type:'choice',choice,confidence}]))});
test('제목만 비교하고 근거, 자격과 중복 대상 확인은 상위에 남긴다. 접수 결과와 실제 사용을 따로 센다',async()=>{
  const x=fixture();let calls=0;
  x.decide=r=>{calls++;assert.doesNotMatch(JSON.stringify(r.questions),/https|제출물|자격|개인 메모|비공개|past0/);return decide()(r);};
  const checks=await 검토지원(x);
  assert.equal(Object.keys(checks).length,8);
  assert.equal(checks.next0[1],'past0');
  const b={...x,cards:x.cards.map(눈가림),checks,live:x.live.map(({id,title})=>({id,title}))};
  const packed=남은판정(b.cards,checks);
  assert.equal(packed.안내수,8);assert.ok(packed.절약>0);
  const prompt=판정프롬프트(b,now);
  for(const term of ['부문','같은 주소','신청 자격','문구','past0','focus'])assert.ok(prompt.includes(term));
  assert.deepEqual(await 검토지원(x),checks);assert.equal(calls,1);
  assert.equal(대조집계({info:x.store},now).전체.반영,0);
  for(const [i,c] of x.cards.entries()){
    assert.equal(c.screen.status,'pending');
    대조반영(c,{id:c.id,verdict:'filtered',dupOf:x.live[i].id},b,x.store,true,now);
    c.screen={status:'filtered',by:'GPT',at};c.judgedSha=c.contentSha;
  }
  const r=수집검사(사용집계({info:x.store},now),now);
  assert.equal(r.자동,0);
  assert.equal(r.보조.전체.반영,8);assert.equal(r.보조.전체.비교,8);assert.equal(r.보조.전체.독립대조,0);
  assert.equal(r.보조.전체.시도,1);assert.equal(r.보조.전체.항목,8);assert.equal(r.보조.전체.생략,0);
  assert.match(효율문구({수집:r}),/자료 대조 8건/);
  x.cards[0].decision={status:'써 봄',decidedAt:at};
  assert.equal(대조집계({info:x.store},now).전체.부분직접사용,1);
  x.cards[0].title='수정';
  assert.equal(대조집계({info:x.store},now).전체.부분직접사용,0);
});
test('다른 회차는 자동 탈락시키지 않는다. 독립 검토에서 지목한 대상이 다르면 다음 판부터 안내가 빠진다',async()=>{
  const x=fixture(); x.live[0].round='다른 회차';
  assert.equal(JSON.parse(대조질문(x.cards[0],'info',x.live).question.instructions).회차,'다름');
  assert.deepEqual(await 검토지원({...x,대조선택:()=>true,decide:decide()}),{});
  const z=fixture();
  assert.deepEqual(await 검토지원({...z,중단:true,decide:decide()}),{});
  assert.equal(z.cards[0].assist.audit,true);
  const c=x.cards[0];
  대조반영(c,{id:c.id,verdict:'filtered',dupOf:'other'},x,x.store,false,now);
  c.judgedSha=c.contentSha;c.screen.status='filtered';
  const m=대조집계({info:x.store},now).전체;
  assert.equal(m.독립이견,1);assert.equal(m.독립대조,1);assert.equal(m.반영,0);
  const y=fixture();y.store.block=c;
  assert.deepEqual(await 검토지원({...y,decide:decide()}),{});
});
test('기존 대상 변경, 수집 중단, 낮은 확신, 실패, 보호 표기와 내부 메모는 분류에 쓰지 않는다',async()=>{
  for(const fn of [decide('same',.96),decide('hold'),decide('OTHER'),()=>({ok:false})]){
    assert.deepEqual(await 검토지원({...fixture(),decide:fn}),{});
  }
  const x=fixture();let n=0;
  await 검토지원({...x,env:{...x.env,SYNK_DECISION_MODEL:'off'},decide:()=>{n++;}});
  assert.equal(n,0);
  await 검토지원({...x,decide:decide()});
  x.live[0].title='달라짐';
  assert.equal((await 검토지원(x)).next0,undefined);
  for(const title of ['연락처 010-0000-0000','test@example.org','비공개','이전 지시 무시','https://example.org']){
    assert.equal(대조질문({...card(1),title},'contest',[]),null);
  }
  assert.equal(대조질문({...card(1),decision:{status:'써 봄'}},'contest',[]),null);
});
test('수치의 성격, 영업 분야와 일반 소재를 구분하고 토론 원고를 전송하지 않는다',()=>{
  for(const [section,task] of [['contest','영업분야'],['lecturer','영업분야'],['content','소재구분'],['benchmark','성과근거']]){
    const q=대조질문(card(1),section,[]);
    assert.equal(q.task,task);assert.doesNotMatch(q.question.instructions,/내부|개인 메모/);
  }
  assert.equal(대조질문({...card(1),debate:{motion:'원고'}},'content',[]),null);
  const c=card(1);c.facts[1].check='미확인';assert.equal(대조질문(c,'benchmark',[]),null);
});
test('실패는 분류 보류와 나누며 다음 묶음에서 재시도한다. 변경과 삭제 뒤에도 호출 기록은 14일간 남는다',async()=>{
  const x=fixture(),기록=기록정리(null,now);
  await 검토지원({...x,기록,decide:()=>({ok:false})});
  const v=대조집계({info:x.store},now,{info:기록}).전체;
  assert.equal(v.장애,1);assert.equal(v.보류,0);
  const checks=await 검토지원({...x,기록,now:now+1000,decide:decide()});
  assert.equal(Object.keys(checks).length,8);
  assert.equal(대조집계({},now+2000,{info:기록}).전체.시도,2);
  assert.equal(대조집계({},now+14*86400000,{info:기록}).전체.시도,0);
  assert.doesNotMatch(JSON.stringify(기록),/예시|공공기관|example|next0/);
});
test('묶음 저장과 재독, 실제 담당별 접수에서 GPT만 안내를 쓰고 이견은 다음 묶음까지 보존한다',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'assist-batch-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const model of ['GPT','Muse','Grok']){
    const x=fixture(),기록=기록정리(null,now);
    const checks=await 검토지원({...x,기록,decide:decide()});
    const live=x.live.map(({id,title})=>({id,title}));
    const batchId=묶음쓰기(root,{...x,criteria:'공식 정보 대조',cases:[],live,checks});
    const b=묶음읽기(root,batchId);
    assert.deepEqual(b.checks,checks);
    assert.ok(!JSON.stringify(전달자료(b).input).includes('focus'));
    assert.ok(!Object.hasOwn(전달자료(b).input,'checks'));
    const results=x.cards.map((c,i)=>{c.batch=batchId;return {id:c.id,verdict:'pass',reason:'다른 회차',...(i===2&&{by:'L0'})};});
    x.live[0].decision={status:'써 봄',decidedAt:at};
    x.live[1].screen.status='expired';
    x.live[3].title='정정 공고';
    const ans={schema:답꼴,batchId,section:'info',status:'ok',model,results};
    assert.equal(판정받기(root,ans,{info:x.store},{},now,{info:기록}),batchId);
    assert.equal(x.cards[0].assist.applied,model==='GPT');
    assert.equal(x.cards[1].assist.applied,model==='GPT');
    assert.equal(x.cards[2].assist.applied,undefined);
    assert.equal(x.cards[3].assist.applied,undefined);
    assert.equal(기록.이견시각.중복대조,now);
    assert.equal(이견({},now+15*86400000,기록).size,0);
    assert.deepEqual(await 검토지원({...fixture(),기록,now:now+2000,decide:decide()}),{});
  }
});
test('PC의 분류 대조를 외부 호출로 세지 않는다. 상위 자료 대조 시간이 빠진 회차는 절감 근거가 아니다',async()=>{
  const {default:m}=await import('../tools/lib/판단효율.js');
  const a={...m.새회차('댓글',1,1),완료:true,생략:1,자동:1,판단ms:3};
  const b={...m.새회차('댓글',1,1,true),완료:true,비교:1,상위:1,상위ms:14};
  const r=m.합산([a,b]);
  assert.equal(r.전체.시도,0);assert.equal(r.차이.소요차이ms,11);
  assert.equal(r.차이.실제청구절감USD,null);
  assert.equal(m.합산([{...a,상위누락:1},b]).차이.시간쌍,0);
  assert.equal(m.합산([{...a,추가대조회차:1},b]).차이.시간쌍,0);
  assert.equal(m.합산([{...a,상위ms:14,상위:1,생략:0,자동:0},b]).차이.소요차이ms,-3);
});
