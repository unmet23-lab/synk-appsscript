import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {scout} from '../tools/그록마케팅/발주탐색.mjs';
import {crew,crewPost,specialist} from '../tools/그록마케팅/전문게시판.mjs';
import {observe,economy,buyerId,recent} from '../tools/그록마케팅/반복발주.mjs';

const day='2026-12-20',url=crew+'/1567',title='광고 숏폼 영상 편집자 외주 모집';
const post='<h1>'+title+'</h1> 2026.12.03 10:12 제작 예시스튜디오 담당자 가명 페이 건당 35만원 계약서 작성 모집 마감일 ~1월 2일 (토) D-13 '+
  '<!--BeforeDocument(1567,123)-->저희는 광고 대행사입니다. 매월 숏폼 편집자 모집. 원본 제공. 지원 방법은 포트폴리오 제출. '+
  '채용은 적합한 분을 선정하면 조기 마감할 수 있습니다.<!--AfterDocument(1567,123)--> 채용 정규직';
const doc=(끝주소,글)=>({됨:true,형식:'text/html',끝주소,글});
const details={url,date:'2026-12-03',deadline:'2027-01-02',body:'정기 숏폼 편당 35만원',evidence:title,org:'예시스튜디오'};
test('연도를 넘는 마감과 남은 일수가 일치하는 본문만 읽고 다른 글과 개인정보는 분리한다',()=>{
  const x=crewPost(url,doc(url,post),day);
  assert.equal(x.deadline,'2027-01-02');
  assert.doesNotMatch(x.body,/가명|정규직|채용/);
  assert.equal(crewPost(url,doc(url,post.replace('D-13','D-12')),day).deadline,'');
  assert.equal(crewPost(url,doc(url,post.replace('D-13','이미 마감된 구인글입니다')),day).closed,true);
  assert.equal(crewPost(url,doc(url,post.replace('AfterDocument(1567','AfterDocument(1568')),day),null);
  assert.equal(crewPost(url,doc(crew+'/123',post),day),null);
});
test('단가 하한과 작업 시간, 총액, 수정, 월급, 항목 혼합, 협업 후보를 구분한다',()=>{
  const a=economy('숏폼 1편당 10,000~20,000원 수정 2회');
  assert.deepEqual([a.low,a.high,a.cost,a.net],[10000,20000,130000,-120000]);
  assert.equal(economy('숏폼 건당 30~40만원').grade,'우선 검토');
  assert.equal(economy('본편 건당 30만원 수정 4회 익일 납품').grade,'손익 보류');
  for(const x of ['총액 60만원','건당 30만원 이하','시급 1만원','건당 3만원','패키지','무제한','수수료 별도','분당 4만원']){
    assert.equal(economy('편당 30만원 '+x).low,undefined);
  }
  assert.equal(economy('릴스 편당 제작비 30만원 수정 횟수 제한 없음').low,undefined);
  assert.equal(economy('릴스 편당 제작비 30만원 수정 3~5회').changes,5);
  const partner='협업 후보 발주가 확정된 건은 아닙니다. 별도의 무급 테스트는 요청하지 않습니다. 건당 35만원';
  assert.equal(observe({...details,body:partner},[]).status,'협업 후보');
  assert.equal(observe({...details,body:'무료 테스트 필수 '+partner},[]).status,'제외');
});
test('과거 마감 공고와 새 의뢰의 간격을 표시하고 개인, 같은 글, 재모집을 구분한다',()=>{
  const old=observe({...details,closed:true},[]);
  assert.equal(old.status,'마감');
  assert.equal(buyerId('개인'), '');
  assert.equal(buyerId('예시미디어 (sample media)'),buyerId('예시미디어'));
  const item={...details,url:crew+'/1568',date:'2026-12-19',evidence:'정기 커머스 광고 후반 작업자 모집'};
  assert.equal(observe(item,[old]).gap,16);
  assert.equal(observe({...item,evidence:title},[{...old,deadline:'2026-12-15'}]).sameTitle,true);
  assert.equal(observe({...item,org:'개인'},[old]).previous,undefined);
  assert.equal(observe({...item,evidence:title},[old]).status,'재게시 확인');
  assert.equal(observe({...item,evidence:'중도하차 재모집 편집자'},[old]).previous,undefined);
});
test('전문 게시판에서 선별한 의뢰는 비식별 분류로만 그록에 넘겨 검토와 다음날 기록에 잇는다',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agency-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const fixture='<a href="/crewRecruitingPro/1567?category=1">'+title+'</a> 제작 예시스튜디오 제목 광고 마감 2027-01-02';
  const read=async u=>doc(u,u===url?post:u.startsWith(crew+'/category/')?fixture:'');
  const save=(f,s)=>fs.writeFileSync(f,s,{flag:'wx'});
  let sent;
  const result=await scout({day,dir,read,find:async()=>[],seen:new Set(),save,index:{entries:[],missing:[]},
    choose:async data=>{sent=data;return [{n:0,edge:'원본에서 짧은 편집본 제작',reason:'정기 영상 소재 제작',question:'첫 편 희망 납기일은 언제인가요?'}];}});
  assert.equal(result.checked,1);
  assert.equal(result.stats.대행사.matched,1,JSON.stringify(result.excluded));
  assert.equal(result.rows[0].estimate.grade,'우선 검토');
  assert.doesNotMatch(JSON.stringify(sent),/예시|가명|350000|35만|1567|https/);
  assert.ok(sent[0].tags.includes('정기 협업 언급'));
  const history=recent(dir,'2026-12-21',[]);
  assert.equal(history.length,1);
  assert.doesNotMatch(JSON.stringify(history),/예시|가명/);
  assert.equal((await specialist(read,'2026-12-21',history,[])).length,0);
  const pre=await scout({day:'2026-12-24',dir,read:async u=>doc(u,u===url?post.replace('D-13','D-9').replace('매월','협업 후보 매월'):fixture),
    find:async()=>[],seen:new Set(),save,index:{entries:[],missing:[]},choose:async data=>{
      sent=data;return [{n:0,reason:'협업 준비 필요',edge:'포트폴리오를 유형별로 정리',question:'의뢰 범위가 확정됐나요?'}];}});
  assert.equal(pre.rows.length,0);
  assert.equal(pre.excluded['협업 후보'],1);
  assert.ok(sent[0].flags.includes('발주 미확정'));
  assert.match(fs.readFileSync(path.join(dir,'2026-12-24.발주관찰.md'),'utf8'),/유형별로 정리/);
});
