import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {key} from '../tools/그록마케팅/선별.mjs';
import {economy,observe,recent} from '../tools/그록마케팅/반복발주.mjs';
import {crew,crewPost} from '../tools/그록마케팅/전문게시판.mjs';
import {archived,backfill} from '../tools/그록마케팅/과거발주.mjs';
import {board,research} from '../tools/그록마케팅/수주목록.mjs';
import {focusFor} from '../tools/그록마케팅/대행사추적.mjs';
import {buyerStats} from '../tools/그록마케팅/발주처이력.mjs';
import {budget} from '../tools/그록마케팅/속보장부.mjs';
import {screen} from '../tools/그록마케팅/영상게시판.mjs';

const url=crew+'/8729',id=key(url),day='2026-12-22',now=Date.parse(day+'T14:00:00+09:00');
const seed={url,name:'예시스튜디오',date:'2026-07-15',kind:'제작사'};
const save=(p,v)=>fs.writeFileSync(p,v);
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sales22-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,root:path.join(dir,'root'),repo:dir};
}
function proof(dir,i){
  const file=path.join(dir,i+'.png');
  save(file,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(128,i)]));
  return file;
}
const doc={됨:true,형식:'text/html',끝주소:url,글:'<h1>광고 숏폼 편집자 모집</h1> 2026.07.15 10:00 제작 예시스튜디오 담당자 가명 모집 마감일 7월 20일 <!--BeforeDocument(8729,1)-->원본 제공 건당 45만원 영상 편집 의뢰<!--AfterDocument(8729,1)-->'};
test('제작비 지급 괄호와 범위 단위, 총액이나 제한 조건은 승격하지 않음',()=>{
  const r=economy('숏폼 건당 제작비 지급 (10,000~15,000원 협의)');
  assert.deepEqual([r.low,r.high,r.grade,r.net],[10000,15000,'손익 보류',-120000]);
  assert.equal(economy('건당 편집비 지급： （35~40만원）').low,350000);
  for(const v of ['총액 건당 50만원','건당 50만원 이하','건당 (50만원) 이하','편당 제작비 지급 (협의)','편당 50만원 수정 무제한'])assert.equal(economy(v).low,undefined);
  const body='촬영 및 영상 편집 업무 제외. 프리랜서 작가 모집. 건당 최저 50만원 장기 협업';
  assert.equal(screen(body).error,'편집 제외');
  assert.equal(observe({url,date:day,body,evidence:'작가'},[]).status,'제외');
});
test('180일 원문은 실시간 모집에 들어가지 않고 이름, 날짜, 재게시와 인재풀을 분리',async t=>{
  const {dir}=temp(t);
  assert.equal(crewPost(url,doc,day),null);
  assert.equal(archived({...seed,name:'다른스튜디오'},doc,day),null);
  assert.equal(archived({...seed,date:day},doc,day),null);
  assert.equal(archived(seed,{...doc,글:doc.글.replace('원본','인재풀 원본')},day).pool,true);
  assert.equal(archived(seed,{...doc,글:doc.글.replace('원본','재공고 원본').replace('광고','재공고 광고')},day),null);
  let reads=0;
  for(let i=0;i<2;i++)await backfill(dir,day,[seed],async()=>{reads++;return doc;},save);
  assert.equal(reads,1);
  const [r]=recent(dir,day,[]);
  assert.equal(r.status,'마감');
  assert.equal(recent(dir,'2027-03-01',[]).length,0);
  const s=buyerStats([r,{...r,url:crew+'/111',work:'new'},{...r,url:crew+'/222'}],day)[0];
  assert.equal(s.unique.length,2);assert.equal(s.watch,'');
});
test('일일 장부만 있는 협업 지원과 회신 확인, 모집종료, 새 회신을 독립 기록',t=>{
  const paths=temp(t),{dir}=paths;
  save(path.join(dir,day+'.발주관찰.json'),JSON.stringify({day,records:[{url,date:day,deadline:'2026-12-28',status:'협업 후보',stamp:'one'}]}));
  const add=(stage,i)=>board(paths,['후속',id,stage,day+'T12:0'+i+':00+09:00',proof(dir,i)],now);
  const a=add('협업지원',1);
  assert.equal(a.summary.funnel.협업지원,1);assert.equal(a.summary.funnel.제출,0);
  assert.throws(()=>add('협업지원',2));
  assert.equal(add('회신점검',3).rows[0].step,'협업지원');
  const closed=add('모집종료',4);
  assert.equal(closed.rows[0].step,'모집종료');assert.equal(closed.summary.funnel.회신,0);
  assert.equal(board(paths,['후속',id,'회신',day+'T12:05:00+09:00'],now).rows[0].step,'회신');
});
test('속보에도 남은 지원, 증빙 손실과 다른 영업 결과를 구별',t=>{
  const paths=temp(t),{dir}=paths;
  const a=budget(dir,day,save);
  a.book.changes[id]={url,at:now,record:{url,status:'협업 후보',stamp:'one'}};a.flush();
  board(paths,['후속',id,'협업지원',day+'T12:00:00+09:00',proof(dir,1)],now);
  const folder=path.join(dir,'수주자료',id);
  save(path.join(folder,fs.readdirSync(folder).find(f=>f.endsWith('.png'))),'bad');
  const result=board(paths,[],now);
  assert.equal(result.rows[0].step,'후속 증빙 확인');assert.equal(result.summary.funnel.협업지원,0);
  const items=[{id,first:day,agency:true}],event={id,stage:'거절',at:day,reason:'가격'};
  const strategy=research(items,[event,event,{id,at:day,stage:'입금'}],dir,day,now);
  assert.deepEqual(strategy.counts,{가격:1});
  save(path.join(dir,'수주요약.json'),JSON.stringify({day,strategy}));
  assert.equal(focusFor(dir,day),'수정 상한과 편당 예산 명시');
  save(path.join(dir,'수주요약.json'),JSON.stringify({day,strategy:{focus:'내부 원문'}}));
  assert.equal(focusFor(dir,day),'편당 단가와 반복 물량 명시');
});
test('유료 테스트, 정기 전환, 실제 원가가 다음 조사 기준을 바꾸며 입금액 불일치는 보류',t=>{
  const {dir}=temp(t),folder=path.join(dir,'수주자료',id);
  fs.mkdirSync(folder,{recursive:true});
  const items=[{id,first:day,agency:true}],events=[];
  const add=stage=>{
    const receipt=createHash('sha256').update(stage).digest('hex');
    save(path.join(folder,receipt+'.txt'),stage);
    events.push({id,at:day,time:new Date(now).toISOString(),stage,receipt});
    return receipt;
  };
  const calc=()=>research(items,events,dir,day,now);
  add('유료테스트');assert.equal(calc().focus,'유료 첫 편 후 정기 전환');
  add('정기계약');assert.equal(calc().focus,'월 최소 편수와 정산일 명시');
  const receipt=add('입금'),actual={receipt,paid:200000,units:1,expenses:10000,hours:6};
  save(path.join(folder,'실제작업.json'),JSON.stringify(actual));
  assert.equal(calc().focus,'수정 상한과 편당 예산 명시');
  events.at(-1).amount=300000;
  assert.equal(calc().counts.원가주의,undefined);
  save(path.join(folder,'실제작업.json'),JSON.stringify({...actual,paid:300000}));
  assert.equal(calc().counts.목표충족,1);
});
